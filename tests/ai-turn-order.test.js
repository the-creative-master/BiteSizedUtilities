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
import { buildTurnMessages, fitChatToTokenBudget, estimateTokens } from '../waffle-browser-ai.js';

const NL = String.fromCharCode(10);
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

test('the shape is stated once, and every local engine gets it', () => {
  assert.equal(browserSrc.split('buildTurnMessages(').length - 1, 2,
    'defined once and called once, from inside the fitter every in-browser turn already passes through');
  const at = browserSrc.indexOf('messages: turn,');
  assert.ok(at > browserSrc.indexOf('export function buildTurnMessages('),
    'and the call is in fitChatToTokenBudget, which all three runtimes already import');
});
