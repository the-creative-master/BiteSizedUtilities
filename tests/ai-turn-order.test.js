// The shape of the turn that leaves the device, pinned as the shipped functions
// produce it rather than as descriptions of them, because the claim that matters
// is about the messages a model receives.
//
// Until 1.5.1.1 every local turn was folded into one user message \u2014 the newest
// under a heading, the history behind a ruler, a closing sentence naming the new
// one \u2014 meant to stop a small model answering the system prompt or an older
// message. In the field it did the opposite damage: after a couple of exchanges
// the model clung to one old message inside the fold and answered that, and the
// chat felt locked in a single message. The fold is gone: turns go out as
// themselves, in order, newest last and whole. What stays pinned here is the
// fitter's half of the original bug \u2014 the newest message is never dropped, a
// message the visitor typed is never rewritten, and only an old answer is ever
// digested to fit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compressHistoryTurn, fitChatToTokenBudget, estimateTokens } from '../waffle-browser-ai.js';

const NL = String.fromCharCode(10);
const browserSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');

const ROBOT = 'Make a 10 line story about a robot who is supposed to do silly things like dancing but instead does serious things';
const CHAT = [
  { role: 'user', content: 'What is a prime number?' },
  { role: 'assistant', content: 'A number divisible only by 1 and itself.' },
  { role: 'user', content: ROBOT }
];

test('messages go out as messages: separate turns, in order, newest last and whole (1.5.1.1)', () => {
  const f = fitChatToTokenBudget({ systemPrompt: 's', messages: CHAT, promptBudget: 4000 });
  assert.equal(f.messages.length, 3, 'no collapse into one turn');
  assert.deepEqual(f.messages.map(m => m.role), ['user', 'assistant', 'user'], 'roles are roles, as sent');
  assert.equal(f.messages[0].content, 'What is a prime number?', 'the older question is its own turn, word for word');
  assert.equal(f.messages[1].content, 'A number divisible only by 1 and itself.', 'and so is its answer');
  assert.equal(f.messages[2].content, ROBOT, 'and the message just typed is last, whole, with nothing wrapped around it');
});

test('a second message is answered as a second message, not the first one again (1.5.1.1)', () => {
  // The reported failure: send a message, get a reply, send another, and the model
  // answers the FIRST message as though that were the one just sent \u2014 with the
  // fold, both lived inside one user turn and the model picked the wrong one to
  // answer. Sent as turns, there is nothing to pick between: the newest is last.
  const chat = [
    { role: 'user', content: 'FIRST-MESSAGE-TEXT' },
    { role: 'assistant', content: 'Reply here.' },
    { role: 'user', content: 'SECOND-MESSAGE-TEXT' }
  ];
  const f = fitChatToTokenBudget({ systemPrompt: 's', messages: chat, promptBudget: 4000 });
  assert.equal(f.messages.length, 3, 'three turns go out, not one folded turn');
  assert.equal(f.messages[2].content, 'SECOND-MESSAGE-TEXT', 'the message just sent is the last turn, as itself');
  assert.equal(f.messages[0].content, 'FIRST-MESSAGE-TEXT', 'and the first message is history in its own turn, not dressed as the new one');
  assert.ok(!f.messages.some(m => typeof m.content === 'string' && m.content.includes('PREVIOUS MESSAGES')),
    'no rulers, no headings, no fold');
});

test('the fold is gone from the shipped code, not just bypassed', () => {
  assert.ok(!browserSrc.includes('buildTurnMessages'), 'the collapsing function itself is deleted');
  assert.ok(!browserSrc.includes('PREVIOUS MESSAGES'), 'and neither of its rulers survives anywhere in the engine');
  assert.ok(!browserSrc.includes('Current Message:'), 'and no heading wraps the turn either');
});

test('single, empty and continuing turns go out as they came', () => {
  const single = fitChatToTokenBudget({ systemPrompt: 's', messages: [CHAT[2]], promptBudget: 4000 });
  assert.deepEqual(single.messages, [CHAT[2]], 'a single message is already just the message');
  const empty = fitChatToTokenBudget({ systemPrompt: 's', messages: [], promptBudget: 4000 });
  assert.deepEqual(empty.messages, [], 'and an empty turn is empty');

  // A trailing assistant turn is a continuation, not a question: in order, as sent.
  const continuing = [...CHAT, { role: 'assistant', content: 'Once there was a robot\u2026' }];
  const cont = fitChatToTokenBudget({ systemPrompt: 's', messages: continuing, promptBudget: 4000 });
  assert.deepEqual(cont.messages.map(m => m.content), continuing.map(m => m.content),
    'so that shape is sent as it came');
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
  // promptTokens has to describe the messages actually sent \u2014 the kept turns after
  // fitting \u2014 or a caller sizing the reply from it overflows the window by the difference.
  const f = fitChatToTokenBudget({ systemPrompt: 'sys', messages: CHAT, promptBudget: 440 });
  const real = f.messages.reduce((n, m) => n + estimateTokens(m.content), 0);
  assert.equal(f.promptTokens, real, 'promptTokens is measured on what is sent');
  assert.ok(f.promptTokens > estimateTokens(ROBOT), 'history that survived fitting is counted too');
});

/* --------------------- compressing the history, every chat --------------------- */

test('a message the visitor typed is never rewritten', () => {
  // The regression this file exists for. The shipped version compressed by position, user turns
  // included, so five lines of code plus the question about them arrived as
  // `user: Here is my function: [compressed]` — the code gone, the question gone.
  const mine = ['Here is my function:', 'function roux(butter, flour) {', '  return butter + flour', '}',
    'Why does it break when butter is cold?'].join(NL);
  const chat = [
    { role: 'user', content: mine },
    { role: 'assistant', content: 'Short answer.' },
    { role: 'user', content: 'and what if I use oil?' },
    { role: 'assistant', content: 'Oil works.' },
    { role: 'user', content: 'back to my original question' }
  ];
  const f = fitChatToTokenBudget({ systemPrompt: 's', messages: chat, promptBudget: 4000 });
  const sent = f.messages.map(m => m.content).join(NL);
  assert.ok(sent.includes('function roux(butter, flour) {'), 'the code is still there');
  assert.ok(sent.includes('Why does it break when butter is cold?'), 'and so is the question');
  assert.ok(!f.messages.some(m => m.role === 'user' && typeof m.content === 'string' && m.content.includes('[compressed]')),
    'no user turn carries a compression marker');
  assert.equal(f.messages[0].content, mine, 'whole, word for word, in its own turn');
  assert.equal(f.dropped, 0, 'and nothing was thrown away to get there');
});

test('compression is what overflow costs, and only answers pay it', () => {
  const rambling = {
    role: 'assistant',
    content: 'Absolutely, let me lay out the utilities.' + NL + 'x'.repeat(6000) + NL + 'Conclusion: that is the set.'
  };
  const chat = [rambling, { role: 'user', content: 'now the robot story' }];
  const textOf = ms => ms.map(m => (typeof m.content === 'string' ? m.content : '')).join(NL);

  const roomy = fitChatToTokenBudget({ systemPrompt: 's', messages: chat, promptBudget: 4000 });
  assert.ok(!textOf(roomy.messages).includes('[compressed]'),
    'with room, nothing is compressed \u2014 the transcript arrives as it was written');

  const tight = fitChatToTokenBudget({ systemPrompt: 's', messages: chat, promptBudget: 400 });
  const tightText = textOf(tight.messages);
  assert.ok(tightText.includes('[compressed]'),
    'when it will not fit, the old answer is digested rather than dropped');
  assert.ok(tightText.includes('Conclusion: that is the set'),
    'and the digest keeps the tail, which is the part carrying the answer');
  assert.ok(tightText.includes('Absolutely, let me lay out'),
    'as well as the opening line, so the model knows what the middle was');
  assert.equal(tight.dropped, 0, 'a turn that earned its place by being short was not lost');

  // Overflow never reaches into a user turn: when the choice is between rewriting what somebody
  // typed and losing it, the honest answer is to lose it and say so in `dropped`.
  const bigUser = { role: 'user', content: 'y'.repeat(6000) };
  const squeezed = fitChatToTokenBudget({
    systemPrompt: 's',
    messages: [bigUser, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'and now?' }],
    promptBudget: 60
  });
  const squeezedText = textOf(squeezed.messages);
  assert.ok(!squeezedText.includes('[compressed]'),
    'no compression marker anywhere near a message they typed');
  assert.ok(squeezedText.includes('and now?'), 'the turn being answered is always there');
});

test('the compression is prompt-side, and the transcript is not touched', async () => {
  // The ask was to compress every chat. What gets compressed is what the model is SHOWN, when it
  // has to be. The thread on screen and in storage keeps every word, because a visitor who asked
  // for a story last week is entitled to read the whole of it, and because quietly rewriting
  // stored history is how a utility loses people's trust in it.
  const store = await import('../waffle-chat-store.js');
  const long = { role: 'assistant', content: 'x'.repeat(5000) };
  assert.equal(store.sanitizeMessage(long).content, long.content, 'the store keeps it verbatim');
  const kept = fitChatToTokenBudget({
    systemPrompt: 's',
    messages: [long, { role: 'user', content: 'more' }, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'hi' }],
    promptBudget: 400
  });
  const shownLong = kept.messages.find(m => m.role === 'assistant' && typeof m.content === 'string' && m.content.includes('xxxx'));
  assert.ok(shownLong && shownLong.content.length < long.content.length,
    'while the prompt does not have to, which is the difference between the two');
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

test('there is no collapse between the fitter and the engine', () => {
  assert.ok(!browserSrc.includes('buildTurnMessages'), 'the collapsing function is deleted, not bypassed');
  assert.ok(!browserSrc.includes('PREVIOUS MESSAGES'), 'and neither of its rulers survives anywhere');
  assert.ok(!browserSrc.includes('Current Message:'), 'and no heading wraps the turn either');
  const at = browserSrc.indexOf('messages: kept,');
  assert.ok(at > browserSrc.indexOf('export function fitChatToTokenBudget('),
    'the fitter hands the engine the kept messages as they are \u2014 separate turns, in order, which is the shape every local runtime already speaks');
});
