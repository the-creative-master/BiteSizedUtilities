// 1.4.8.5 changes what a model is shown before it answers, because two reported turns
// failed the same way and the thinking fold is what proved it: asked for a story about a
// robot, a small GGUF model opened its reasoning with "The user says: 'You are Sir Waffle,
// a helper in bitesizedutil…'" — it had read the system prompt as the request, answered
// that, and never mentioned the robot.
//
// The cause is not the model. Everything older than the question was sent ahead of it, in
// transcript order, so the live instruction sat at the very end of a wall the model had
// already spent its attention on; and when the prompt budget ran out, the fitter dropped
// the newest message rather than the oldest, so the model was handed a personality and no
// question at all and invented one.
//
// So these pin the shape of the turn that leaves the device: the current message leads,
// history follows a labelled rule, and the question is the one thing that is never dropped.
// Written as the shipped functions rather than as descriptions of them, because the claim
// that matters is about the string a model receives.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildTurnMessages, compressHistoryTurn, fitChatToTokenBudget, estimateTokens } from '../waffle-browser-ai.js';

const NL = String.fromCharCode(10);
const PREVIOUS = '___________PREVIOUS MESSAGES________';
const browserSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');

const ROBOT = 'Make a 10 line story about a robot who is supposed to do silly things like dancing but instead does serious things';
const CHAT = [
  { role: 'user', content: 'What is a prime number?' },
  { role: 'assistant', content: 'A number divisible only by 1 and itself.' },
  { role: 'user', content: ROBOT }
];

test('the message that was just typed leads the turn', () => {
  const [only] = buildTurnMessages(CHAT);
  assert.equal(only.role, 'user', 'one message, still a user turn, so every chat template still works');
  assert.ok(only.content.startsWith('Current Message:' + NL + NL + ROBOT),
    `the request is the first thing in it, got ${JSON.stringify(only.content.slice(0, 60))}`);
  assert.ok(only.content.includes('___________PREVIOUS MESSAGES________'),
    'and history is behind a rule that says what it is');
  assert.ok(only.content.indexOf(ROBOT) < only.content.indexOf('What is a prime number?'),
    'the question comes before the transcript, not after it');
});

test('history is labelled as history, line by line', () => {
  const [only] = buildTurnMessages(CHAT);
  const after = only.content.split('___________PREVIOUS MESSAGES________')[1];
  assert.ok(after.trim().startsWith('user:'), 'the block under the rule begins with the oldest turn');
  assert.ok(after.includes('user: What is a prime number?'), 'the older question is attributed');
  assert.ok(after.includes('assistant: A number divisible only by 1 and itself.'), 'and the older answer');
  assert.ok(!/^system:/m.test(after), 'the system prompt is not in here to be mistaken for a turn');
});

test('what has nothing to lead does not get restructured', () => {
  assert.deepEqual(buildTurnMessages([CHAT[2]]), [CHAT[2]], 'a single message is already just the message');
  assert.deepEqual(buildTurnMessages([]), [], 'and an empty turn is empty');
  assert.equal(buildTurnMessages(null).length, 0, 'and a missing list is not a crash');

  // A trailing assistant turn is a continuation, not a question. Moving the user turn in
  // front of it would hand the template an order it cannot represent.
  const continuing = [...CHAT, { role: 'assistant', content: 'Once there was a robot…' }];
  assert.deepEqual(buildTurnMessages(continuing), continuing, 'so that shape is sent as it came');

  // An image turn carries an array of parts. The label is text; flattening the array to
  // add it would be the same mistake this whole change exists to stop.
  const withImage = [{ role: 'user', content: 'hi' }, { role: 'user', content: [{ type: 'text', text: ROBOT }] }];
  assert.equal(buildTurnMessages(withImage), withImage, 'and it is returned untouched');
});

test('the fit sends the question even when nothing fits', () => {
  // The other half of the bug: `if (!kept.length && room > 40)` meant a budget under forty
  // tokens dropped the visitor's message entirely, and a model with a system prompt and no
  // question answers its system prompt.
  const f = fitChatToTokenBudget({
    systemPrompt: 'You are Sir Waffle.',
    messages: [{ role: 'user', content: 'tell me a story about a robot who dances' }],
    promptBudget: 12
  });
  assert.equal(f.messages.length, 1, 'a message is sent');
  assert.match(f.messages[0].content, /story about a robot/, 'and it is still the question');

  const hist = fitChatToTokenBudget({
    systemPrompt: 'You are Sir Waffle.',
    messages: CHAT,
    promptBudget: 24
  });
  assert.equal(hist.messages.length, 1, 'history is what gets dropped, not the turn');
  // And the heading stays off when there is nothing to separate: a turn that is only the
  // question needs no rule saying where the question ends.
  assert.ok(!hist.messages[0].content.includes('PREVIOUS MESSAGES'),
    'no divider when no history survived to need one');
  assert.match(hist.messages[0].content, /robot/, 'while the clipped question is still the question');
});

test('the tokens reported are the tokens of the turn that is actually sent', () => {
  // The restructure adds a heading and a rule. A caller that sized the reply from a number
  // measured before them would overflow the window by exactly that much.
  const f = fitChatToTokenBudget({ systemPrompt: 'sys', messages: CHAT, promptBudget: 440 });
  const real = f.messages.reduce((n, m) => n + estimateTokens(m.content), 0);
  assert.equal(f.promptTokens, real, 'promptTokens is measured after the collapse');
  assert.ok(f.promptTokens > estimateTokens(ROBOT), 'including the words around it');
});

/* --------------------- compressing the history, every chat --------------------- */

test('older turns are shortened before they are sent, every time', () => {
  const rambling = 'Absolutely, let us roll up our sleeves and hand you a free set of bite-sized utilities.' + NL
    + '| Category | Function |' + NL + 'x'.repeat(4000);
  const [only] = buildTurnMessages([
    { role: 'assistant', content: rambling },
    { role: 'user', content: 'and what about a dragon' },
    { role: 'assistant', content: 'Dragons are fictional.' },
    { role: 'user', content: 'now write the robot story' }
  ]);
  assert.ok(only.content.includes('[compressed]'), 'the oldest turn is compressed');
  assert.ok(!only.content.includes('x'.repeat(200)), 'and the wall of text is not in the prompt');
  assert.ok(only.content.includes('Absolutely, let us roll up our sleeves'),
    'what survives is the line where the model said what it was doing');
  assert.ok(estimateTokens(only.content) < estimateTokens(rambling) / 4,
    'a four-thousand-token answer does not arrive as four thousand tokens again');
});

test('the newest turns are never compressed', () => {
  const [only] = buildTurnMessages([
    { role: 'user', content: 'one' },
    { role: 'assistant', content: 'two' },
    { role: 'user', content: 'three' },
    { role: 'assistant', content: 'four' },
    { role: 'user', content: 'five' }
  ]);
  const history = only.content.split(PREVIOUS)[1];
  assert.ok(history.includes('assistant: four') && !history.includes('four [compressed]'),
    'the turn immediately before the question is sent whole, because that is the one being followed');
  assert.ok(history.includes('user: three') && !history.includes('three [compressed]'), 'and the one before that');
  assert.ok(history.includes('user: one [compressed]'), 'while the oldest of five is not');
});

test('a compressed turn cannot leave a fence open', () => {
  // The reported failure was an answer cut inside an unclosed ```python fence. Compressing
  // must not manufacture that: a model that reads an open fence starts completing it, which
  // is how a story about a robot becomes a list of utilities.
  const open = 'Here is the code:' + NL + '```python' + NL + 'def ' + 'x'.repeat(3000);
  const closed = 'Here is the code:' + NL + '```python' + NL + 'def f(): return 1' + NL + '```' + NL + 'That is all.';
  assert.ok(!compressHistoryTurn(open).includes('```'), 'an unfinished block is dropped, not truncated');
  assert.ok(!compressHistoryTurn(closed).includes('```'), 'and a finished one is replaced whole');
  assert.match(compressHistoryTurn(closed), /Here is the code/, 'the prose still leads');
  assert.match(compressHistoryTurn(''), /\[compressed\]$/, 'and an empty turn compresses to something inert');
});

test('the compression is prompt-side, and the transcript is not touched', async () => {
  // The ask was to compress every chat always. What is compressed is what the model is SHOWN.
  // The thread on screen and in storage keeps every word, because a visitor who asked for a
  // story last week is entitled to read the whole of it, and because silently rewriting
  // stored history is how a utility loses people's trust in it.
  const store = await import('../waffle-chat-store.js');
  const long = { role: 'assistant', content: 'x'.repeat(5000) };
  assert.equal(store.sanitizeMessage(long).content, long.content, 'the store keeps it verbatim');
  const kept = fitChatToTokenBudget({
    systemPrompt: 's',
    messages: [long, { role: 'user', content: 'more' }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'hi' }],
    promptBudget: 4000
  });
  assert.ok(kept.messages[0].content.length < long.content.length,
    'while the prompt does not have to, which is the difference between the two');
  // And the deliberate half: the turn immediately before the question stays whole, because a
  // model that is asked to continue something needs the thing it is continuing. The window
  // that number cannot fit is what the token ceiling is for, not a reason to mangle history.
  assert.ok(kept.messages[0].content.includes('assistant: ok') && !kept.messages[0].content.includes('ok [compressed]'),
    'the most recent turns are not compressed, only the ones behind them');
});

test('the shape is stated once, and every local engine gets it', () => {
  assert.equal(browserSrc.split('buildTurnMessages(').length - 1, 2,
    'defined once and called once, from inside the fitter every in-browser turn already passes through');
  const at = browserSrc.indexOf('messages: turn,');
  assert.ok(at > browserSrc.indexOf('export function buildTurnMessages('),
    'and the call is in fitChatToTokenBudget, which all three runtimes already import');
});
