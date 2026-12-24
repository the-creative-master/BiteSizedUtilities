/**
 * A model that thinks, and a kitchen that shows it.
 *
 * Reasoning used to arrive in this building and be thrown away: the GGUF and webgllm
 * readers counted the characters so a log could tell "answered with nothing" from
 * "thought for half a minute", the ONNX path asked its chat template not to produce any,
 * and both browser paths plus the server appended Qwen3's soft no-think switch to whatever
 * the visitor had typed. The counting was honest; the suppression was the only thing that
 * could be done with nowhere to put the thinking — and a reasoning model that is not
 * allowed to show its working is indistinguishable from one that has stalled, which is the
 * wait a visitor least knows how to judge for themselves.
 *
 * What is tested here is the two halves of the change. The splitter, as a pure function,
 * because it is the one piece every text-shaped engine shares and because a tag that
 * arrives in two pieces is the ordinary case rather than an edge case. And the key door,
 * against a stubbed stream, because that is the one wire where nothing is appended to a
 * prompt and where a provider's own field names are the whole contract.
 *
 * Nothing here reaches a network: the fetch is injected, and the engines that decode tokens
 * are asserted on their source instead, since a real turn needs weights.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { splitReasoning } from '../waffle-persona.js';
import { BYOK_WIRE_ANTHROPIC, streamByokChat } from '../waffle-byok.js';

const KEY = 'sk-' + 'a'.repeat(40);
const OPENAI = { baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'o3-mini' };
const ANTHROPIC = {
  baseUrl: 'https://api.anthropic.com/v1',
  apiKey: 'sk-ant-' + 'F'.repeat(40),
  model: 'claude-opus-4-5',
  wire: BYOK_WIRE_ANTHROPIC
};
const asked = [{ role: 'user', content: 'hi' }];

/**
 * The two tag spellings this feature has to know, spelled apart from each other.
 *
 * Written as concatenations on purpose: a test file about reasoning tags that carries the
 * tags as literals gets read back as markup by everything that renders it — the editor, the
 * diff, a chat window — which is exactly what the feature is about. Concatenating keeps the
 * file about the behaviour.
 */
const O = 'think';   // spelled apart, because a test file about reasoning tags that
const OPEN_T = '<' + O + '>';
const CLOSE_T = '</' + O + '>';
const OPEN_LONG = '<' + O + 'ing>';
const CLOSE_LONG = '</' + O + 'ing>';

const NL = '\n';

/** A stream handed over in arbitrary pieces, the way a real one arrives. */
function sseResponse(events) {
  const bytes = events.map(e => new TextEncoder().encode(e));
  let i = 0;
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () => (i < bytes.length
          ? { value: bytes[i++], done: false }
          : { value: undefined, done: true })
      })
    }
  };
}

/** A provider that answers in one go instead of streaming. */
function jsonResponse(doc) {
  return async () => ({ ok: true, status: 200, body: null, json: async () => doc });
}

/* --------------------------------- the splitter --------------------------------- */

test('the thinking and the answer come out of one text stream, in order', () => {
  assert.deepEqual(splitReasoning('Just an answer.'),
    { thought: '', said: 'Just an answer.', open: false },
    'a model that does not think is passed straight through');
  assert.deepEqual(splitReasoning('<think>two</think>one'),
    { thought: 'two', said: 'one', open: false },
    'and one that does is separated, the tags and the newlines they carried');
  assert.deepEqual(splitReasoning('a<think>b</think>c<think>d</think>e'),
    { thought: 'b' + NL + NL + 'd', said: 'ace', open: false },
    'two blocks are kept in order, and so is the answer they were woven into');
});

test('a block that was never closed is still thinking, and says so', () => {
  assert.deepEqual(splitReasoning('<think>still working'),
    { thought: 'still working', said: '', open: true },
    'half a thought is thinking, not an answer');
  assert.deepEqual(splitReasoning('before<think>gone'),
    { thought: 'gone', said: 'before', open: true },
    'and the words before it stay in the answer, where they belong');
  assert.deepEqual(splitReasoning('a<think>b</think>c'),
    { thought: 'b', said: 'ac', open: false },
    'while a closed block is just ordinary text');
});

test('a tag that arrives in pieces is never painted as an answer', () => {
  // Every caller rebuilds the whole display text from the accumulator on each token rather
  // than appending to it, which is what makes holding a half-arrived tag off the screen
  // safe: the characters come back on the next token, as thinking or as text. Feeding the
  // accumulator the way a decoder does is the only way to know that holds, since nothing
  // here can run a model.
  const pieces = ['The answer', '<think>hmm', ' hmm</think>', ' is yes'];
  let acc = '';
  const displays = [];
  const thoughts = [];
  for (const piece of pieces) {
    acc += piece;
    const parts = splitReasoning(acc);
    displays.push(parts.said);
    thoughts.push([parts.thought, parts.open]);
  }
  assert.deepEqual(displays, ['The answer', 'The answer', 'The answer', 'The answer is yes'],
    'the reply never carries a tag, however the pieces land');
  assert.deepEqual(thoughts, [['', false], ['hmm', true], ['hmm hmm', false], ['hmm hmm', false]],
    'and the thinking appears as it arrives, flagged open while the block is unfinished');
  assert.equal(splitReasoning('plain').said, 'plain', 'text with no tags is untouched');
  assert.equal(splitReasoning('ends with a less than: 1 < 2').said, 'ends with a less than: 1 < 2',
    'a bare less-than is not a tag and is not held back');
  assert.equal(splitReasoning('ends with half one: ' + OPEN_T + '<thi').said, 'ends with half one: ',
    'a partial opening tag is held back off the answer');
  assert.equal(splitReasoning('<think>working</thi').thought, 'working',
    'and a partial closing tag off the thinking');
});

test('a model that thinks in the other spelling is read the same way', () => {
  // Qwen3 writes the short tag, Claude and several relays the long one. A splitter that
  // knew only the first would show the second as markup on screen, which is the bug the
  // cleaner above it has always guarded against and this half of the read had not.
  assert.deepEqual(splitReasoning(OPEN_LONG + 'weighed up' + CLOSE_LONG + 'An answer.'),
    { thought: 'weighed up', said: 'An answer.', open: false },
    'the long tag is split, not shown');
  assert.deepEqual(splitReasoning('Hi there ' + OPEN_LONG + 'still'),
    { thought: 'still', said: 'Hi there ', open: true },
    'and an unfinished block of either length is still thinking');
  assert.deepEqual(splitReasoning('lead ' + OPEN_T + 'short' + CLOSE_T + ' tail'),
    { thought: 'short', said: 'lead  tail', open: false },
    'while the short tag is read exactly as it was before the long one was added');
  assert.equal(splitReasoning('half a tag ' + '<' + O).said, 'half a tag ',
    'a partial tag is held back whichever of the two it is growing into');
});

test('splitting is the whole job, and does not clean the rest of the text', () => {
  const fenced = 'It looks like this:' + NL + '```js' + NL + 'const x = 1;' + NL;
  const parts = splitReasoning(fenced);
  assert.equal(parts.thought, '', 'nothing to split, nothing changed');
  assert.equal(parts.said, fenced, 'and the half-formed fence is left for the cleaner to hold back');
  assert.equal(splitReasoning(null).said, '', 'no text is no thinking, not the string "null"');
  assert.equal(splitReasoning('   ').said, '   ',
    'and the answer is returned untrimmed, so the spacing of a real reply survives a rebuild');
});

/* -------------------------------- the key door --------------------------------- */

test('an OpenAI-shaped provider that puts its reasoning on the wire has it shown', async () => {
  const thought = [];
  const said = [];
  const out = await streamByokChat({
    ...OPENAI, messages: asked,
    fetchImpl: async () => sseResponse([
      'data: {"choices":[{"delta":{"reasoning_content":"Let me ' + '"}}]}' + NL + NL,
      'data: {"choices":[{"delta":{"reasoning_content":"think."}}]}' + NL + NL,
      'data: {"choices":[{"delta":{"content":"Yes, it can."}}]}' + NL + NL,
      'data: [DONE]' + NL + NL
    ]),
    onReasoning: (t, meta) => thought.push([t, meta && meta.open]),
    onToken: (piece, acc) => said.push(acc)
  });
  assert.equal(out, 'Yes, it can.', 'the answer is still only the answer');
  assert.deepEqual(thought, [['Let me ', true], ['Let me think.', true]],
    'the thinking is handed over whole each time, and flagged as unfinished while it arrives');
  assert.deepEqual(said, ['Yes, it can.'], 'and none of it is in the text on screen');
});

test("Anthropic's own thinking block is read off its block type", async () => {
  const thought = [];
  const out = await streamByokChat({
    ...ANTHROPIC, messages: asked,
    fetchImpl: async () => sseResponse([
      'event: content_block_delta' + NL + 'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"Hmm, ' + '"}}' + NL + NL,
      'event: content_block_delta' + NL + 'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"two steps."}}' + NL + NL,
      'event: content_block_delta' + NL + 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Two."}}' + NL + NL,
      'event: message_stop' + NL + 'data: {"type":"message_stop"}' + NL + NL
    ]),
    onReasoning: t => thought.push(t)
  });
  assert.equal(out, 'Two.');
  assert.deepEqual(thought, ['Hmm, ', 'Hmm, two steps.'],
    'the thinking accumulates in its own field, not into the reply');
});

test('a provider that answers in one go still gets its reasoning shown', async () => {
  const thought = [];
  const out = await streamByokChat({
    ...ANTHROPIC, messages: asked,
    fetchImpl: jsonResponse({
      content: [{ type: 'thinking', thinking: 'I looked twice.' }, { type: 'text', text: 'Buffered.' }]
    }),
    onReasoning: (t, meta) => thought.push([t, meta && meta.open])
  });
  assert.equal(out, 'Buffered.');
  assert.deepEqual(thought, [['I looked twice.', false]],
    'a non-streaming response carries thinking in a block of its own type, and it is read');

  const openaiThought = [];
  await streamByokChat({
    ...OPENAI, messages: asked,
    fetchImpl: jsonResponse({
      choices: [{ message: { content: 'Plain.', reasoning_content: 'Because I said so.' } }]
    }),
    onReasoning: t => openaiThought.push(t)
  });
  assert.deepEqual(openaiThought, ['Because I said so.'],
    'and an OpenAI-shaped relay puts it beside the content instead');
});

test('a provider that thought and never answered says so, instead of blaming an empty reply', async () => {
  const thought = [];
  let message = '';
  try {
    await streamByokChat({
      ...OPENAI, messages: asked,
      fetchImpl: async () => sseResponse([
        'data: {"choices":[{"delta":{"reasoning_content":"Thinking, thinking' + '"}}]}' + NL + NL,
        'data: [DONE]' + NL + NL
      ]),
      onReasoning: t => thought.push(t)
    });
  } catch (err) {
    message = err.message;
  }
  assert.equal(thought.length, 1, 'the thinking reached the screen first');
  assert.match(message, /no text came with it/, 'and the throw still names the real problem');
  assert.match(message, /thinking is on screen/,
    'and it says where the reasoning went, rather than claiming this kitchen has nowhere to put it');

  let plainMessage = '';
  try {
    await streamByokChat({
      ...OPENAI, messages: asked,
      fetchImpl: async () => sseResponse(['data: {"choices":[{"delta":{}}]}' + NL + NL]),
      onReasoning: () => { throw new Error('called with nothing to show'); }
    });
  } catch (err) {
    plainMessage = err.message;
  }
  assert.match(plainMessage, /nothing in it was recognisable as reasoning/,
    'while a stream with neither text nor reasoning is still described as what it is');
});

test('the key door still sends the prompt it was handed', async () => {
  let body;
  await streamByokChat({
    ...OPENAI, messages: [{ role: 'user', content: 'Say hello' }],
    fetchImpl: async (url, init) => {
      body = JSON.parse(init.body);
      return sseResponse(['data: {"choices":[{"delta":{"content":"Hi."}}]}' + NL + NL]);
    },
    onReasoning: () => {}
  });
  assert.equal(body.messages.at(-1).content, 'Say hello',
    'somebody else is paying for that model, and the text sent is the text typed');
  assert.equal(body.reasoning_effort, undefined,
    'and no thinking is asked for on a budget that is not ours to spend');
});

/* --------------------------- the thread, and a refresh --------------------------- */

test('a saved thread keeps the thinking, so a refresh brings the fold back', async () => {
  // The first cut of this dropped `reasoning` on the way to the store, on the argument that
  // a thought is not worth the bytes. That was wrong in a way only a reload shows: the fold
  // vanished with the tab, leaving an answer whose working nobody could read again — and the
  // working is the half that explains a long wait to somebody revisiting the chat a week on.
  assert.match(uiSrc, /messages: messages\.map\(keepReasoningForStore\),/,
    'the thread is written with its thinking on it');
  assert.ok(!/delete kept\.reasoning/.test(uiSrc),
    'and the strip that made a refresh forget is gone rather than left behind as dead code');

  // The store is asked, not assumed: a save path that whitelisted message fields would
  // drop the reasoning no matter what this file does on the way in.
  const store = await import('../waffle-chat-store.js');
  const kept = store.sanitizeMessage({ role: 'assistant', content: 'ok', reasoning: 'because' });
  assert.equal(kept.reasoning, 'because', 'sanitizeMessage spreads what it does not know about');
  const thread = store.sanitizeThread({
    id: 't', messages: [{ role: 'assistant', content: 'ok', reasoning: 'because' }]
  });
  assert.equal(thread.messages[0].reasoning, 'because', 'and so does the thread it builds');
});

test('the cap is a ceiling on bytes, not a reason to lose the thread', () => {
  // Run the shipped trimmer rather than describe it.
  const at = uiSrc.indexOf('function keepReasoningForStore(');
  assert.ok(at > 0, 'the trimmer is a top-level function in waffle-ai.js');
  const body = uiSrc.slice(at, uiSrc.indexOf(NL + '}', at) + 2);
  const cap = Number(uiSrc.match(/const REASONING_STORE_MAX = (\d+);/)[1]);
  const trim = new Function(`const REASONING_STORE_MAX = ${cap};${NL}${body}return keepReasoningForStore;`)();

  const short = { role: 'assistant', content: 'ok', reasoning: 'a thought' };
  assert.equal(trim(short), short, 'under the cap the message is handed back untouched, not copied');
  assert.equal(trim({ role: 'user', content: 'hi' }).content, 'hi', 'a message with no thinking is passed through');
  assert.equal(trim(null), null, 'and a hole in an array survives the map');

  const long = { role: 'assistant', content: 'ok', reasoning: 'x'.repeat(cap + 900) };
  const kept = trim(long);
  assert.equal(kept.reasoning.length, cap + 1, 'the saved thinking is capped, with one character to say so');
  assert.ok(kept.reasoning.endsWith('…'), 'and the ellipsis is the marker, so a trimmed thought looks trimmed');
  assert.equal(long.reasoning.length, cap + 900, 'while the live message on screen keeps all of it');
});

/* -------------------------- the engines, pinned in source -------------------------- */

const browserSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
const uiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const cssSrc = fs.readFileSync('style.css', 'utf8');

test('both in-browser engines read the thinking in whichever spelling they get it', () => {
  assert.equal(browserSrc.split('onReasoning?.(reasoningText(fieldThought, tagThought)').length - 1, 4,
    'the field and the tags, in each of the two engines — a fix to one reader used to leave the other silent');
  assert.ok(!/showThinking/.test(browserSrc),
    'and no engine asks a name first: a reasoner this kitchen has never heard of is still read');
  assert.match(browserSrc, /reasoningChars/,
    'the counter stays, because it is what a log reports when a turn comes back with only thinking');
  assert.match(uiSrc, /const parts = splitReasoning\(finalText\);\s*\n\s*if \(parts\.thought && parts\.thought !== thoughtSoFar\) \{\s*\n\s*thoughtSoFar = parts\.thought;\s*\n\s*onReasoning\?\.\(thoughtSoFar, \{ open: parts\.open \}\);/,
    'the server path, which decodes text with the tags still in it, splits the same way');
});

test('a reasoner with a name this kitchen has never heard of is still read', () => {
  // The report: thinking was pinned to Qwen 3 0.6B, so `bartowski/Reasoning-0.5b-GGUF`
  // streamed its working past readers that a regular expression had told not to look. The
  // fix is not a longer list of names — it is that the look is unconditional. That cannot be
  // driven without weights here, so it is pinned as the shape of the file: no reasoning call
  // in any engine sits behind a condition about what the model is called.
  const guarded = (browserSrc.match(/if \([^)]*\)\s*onReasoning\?\.\(/g) || []);
  assert.deepEqual(guarded, [], 'no onReasoning call is conditional on a name, a row or a flag');
  assert.equal((browserSrc.match(/onReasoning\?\.\(/g) || []).length, 5,
    'five emit sites, two per GGUF-shaped engine and one for the ONNX accumulator');
  assert.ok(!/REASONING_MODEL_IDS/.test(browserSrc),
    'and the roster that used to answer "does this model think" is gone by name, not just narrowed');
});

test('the overlay shows what the model thought, as a fold', () => {
  assert.match(uiSrc, /messages\[assistantIdx\]\.reasoning = text;/,
    'the thinking lands on the message that is being written, beside its steps');
  assert.equal(uiSrc.split('reasoningHtml(').length - 1, 3,
    'defined once and drawn in both paint paths, the fast one while streaming and the full one after');
  assert.match(uiSrc, /<details class="waffle-thought"\$?/, 'as a fold, so the answer stays what gets read first');
  assert.match(cssSrc, /\.waffle-thought \{/, 'with its own rules, beside the kitchen steps it is not');
  assert.match(cssSrc, /\.waffle-thought-body \{[^}]*max-height/s,
    'height-capped, because three thousand characters of working must not push the answer off the screen');
});
