/**
 * The thinking cap, driven end to end — and silent.
 *
 * 1.4.10.2 changed what the visitor sees when a model thinks past
 * THINKING_CAP_CHARS without answering. Before, the run was stopped and the
 * bubble was told so: "That model thought for too long without answering, so I
 * nudged it internally to give its answer…" — which read, from the visitor's
 * side, like the kitchen giving up mid-thought and apologising for it. The
 * direction since is plainer: the thinking just stops. The same step is re-run
 * with the internal nudge appended, the cap is off for the rest of this
 * response (a model that thinks again on the nudge is allowed to finish), and
 * it is live again on the next response. Nothing on screen narrates any of it.
 *
 * Driven rather than pinned, against the one wire this file can drive without
 * weights: a saved key, a stubbed fetch, and reasoning deltas past the cap.
 * `streamWaffleChat` runs for real, so what is asserted here is what a visitor's
 * screen is handed — the statuses, the answer, and the requests that left.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement',
  'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.alert = () => {};
globalThis.confirm = () => true;

/** Every chat-completions call, and the canned stream queued for the next one. */
let plan = [];
const chatCalls = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes('/chat/completions')) {
    chatCalls.push({ url: u, body: init?.body });
    const next = plan.shift();
    if (next) return next;
  }
  return { ok: false, status: 501, json: async () => ({}), text: async () => '', headers: new Map() };
};

const { byokSaveEntry, byokSelectModel, byokIdFor, streamWaffleChat } = await import('../waffle-ai.js');
const { BYOK_LS_KEY } = await import('../waffle-byok.js');
const { THINKING_CAP_CHARS, THINKING_NUDGE_TEXT } = await import('../waffle-persona.js');
const { getSelectedTextModel } = await import('../waffle-browser-ai.js');

const KEY = 'sk-cap-test-0123456789abcdef';
const LONG_THOUGHT = 'x'.repeat(THINKING_CAP_CHARS + 500);

function reset() {
  window.localStorage.removeItem(BYOK_LS_KEY);
  plan = [];
  chatCalls.length = 0;
}
function seedKey() {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'my-typed-model'));
}

/** An OpenAI-shaped SSE stream from whole events, the way a provider sends them. */
const sse = events => ({
  ok: true,
  status: 200,
  headers: new Map([['content-type', 'text/event-stream']]),
  body: {
    getReader: () => {
      const chunks = events.map(e => new TextEncoder().encode(e));
      let i = 0;
      return {
        read: async () => (i < chunks.length
          ? { value: chunks[i++], done: false }
          : { value: undefined, done: true })
      };
    }
  },
  json: async () => ({}),
  text: async () => ''
});
const dataLine = obj => `data: ${JSON.stringify(obj)}\n\n`;
const reasoningDelta = text => dataLine({ choices: [{ delta: { reasoning_content: text } }] });
const contentDelta = text => dataLine({ choices: [{ delta: { content: text } }] });
const DONE = 'data: [DONE]\n\n';

/** A turn that thinks past the cap and never answers. */
const overthinking = () => sse([reasoningDelta(LONG_THOUGHT), DONE]);
/** A turn that thinks past the cap and then answers anyway. */
const overthinkingThenAnswer = answer => sse([reasoningDelta(LONG_THOUGHT), contentDelta(answer), DONE]);

const sentMessages = call => JSON.parse(call.body).messages;
const lastUserText = call => {
  const users = sentMessages(call).filter(m => m.role === 'user');
  return users[users.length - 1]?.content;
};

/** Runs one real turn and collects every status line in the order it was said. */
async function drive(messages) {
  const said = [];
  let text = null;
  let threw = null;
  try {
    text = await streamWaffleChat({
      modelId: getSelectedTextModel(),
      messages,
      onStatus: p => said.push(String(p.detail || p.state || '')),
      onToken: () => {},
      onReasoning: () => {}
    });
  } catch (err) {
    threw = String(err?.message || err);
  }
  return { text, threw, said };
}

const NARRATION = /thought for too long|nudged it internally/i;

test('a capped turn continues silently: same step, nudge appended, nothing narrated', async () => {
  seedKey();
  // The first run thinks past the cap and is stopped. The continuation — same
  // step, cap now off — thinks past the cap AGAIN and still answers, which is
  // what "off for this response" has to mean: no third run, no second nudge.
  plan.push(overthinking(), overthinkingThenAnswer('the answer'));

  const { text, threw, said } = await drive([{ role: 'user', content: 'hi' }]);

  assert.equal(threw, null, `the turn answered: ${threw}`);
  assert.equal(text, 'the answer', 'and the answer arrives in the same turn, from the same step');
  assert.ok(said.length > 0, 'statuses flowed, so their silence below is meaningful');
  for (const line of said) {
    assert.ok(!NARRATION.test(line), `nothing on screen narrates the cap: ${line}`);
  }
  assert.equal(chatCalls.length, 2, 'one capped run and one nudged run, and no more');
  assert.equal(lastUserText(chatCalls[0]), 'hi', 'the first run carries the visitor\'s words untouched');
  assert.equal(lastUserText(chatCalls[1]), THINKING_NUDGE_TEXT,
    'the continuation is the same list plus the internal nudge, sent and never shown');
});

test('the cap is live again on the next response', async () => {
  seedKey();
  plan.push(
    overthinking(), overthinkingThenAnswer('first answer'),
    overthinking(), overthinkingThenAnswer('second answer')
  );

  const first = await drive([{ role: 'user', content: 'one' }]);
  const second = await drive([
    { role: 'user', content: 'one' },
    { role: 'assistant', content: 'first answer' },
    { role: 'user', content: 'two' }
  ]);

  assert.equal(first.threw, null, `first turn answered: ${first.threw}`);
  assert.equal(second.threw, null, `second turn answered: ${second.threw}`);
  assert.equal(first.text, 'first answer');
  assert.equal(second.text, 'second answer');
  assert.equal(chatCalls.length, 4,
    'the nudge fired on both responses, so the cap re-armed between them instead of staying off');
  assert.equal(lastUserText(chatCalls[3]), THINKING_NUDGE_TEXT,
    'and the second response\'s continuation carries the nudge the same way');
  for (const line of [...first.said, ...second.said]) {
    assert.ok(!NARRATION.test(line), `still nothing narrated: ${line}`);
  }
});
