/**
 * Whether a behaviour somebody typed for an agent is the behaviour the agent has.
 *
 * The reported bug was: "when you type a behavior for it it will NEVER get saved.
 * eg I type 'Be calm' and it acts normally." It was not a saving bug. Every part
 * of the saving worked, and was tested — tests/ai-chat-rail.test.js asserts the
 * instructions are kept verbatim, and tests/waffle-agents.test.js asserts the
 * store keeps them through every backend. What was broken was the step after
 * saving, and no test covered it because every one of them clicked "New chat"
 * before looking at the conversation.
 *
 * Who a conversation is with lives on the thread (`chatThread.agentId`), and that
 * is deliberate: selecting a different agent to look at must not retroactively
 * change who answered the chat on screen. But saving an agent only ever moved the
 * rail's filter. So the chat on screen — the one a person was looking at, the one
 * they typed into next — still belonged to Sir Waffle, `promptAgent()` still
 * returned null, and the behaviour they had just written never reached a prompt.
 * Saved on every attempt. Used on none of them. From the chair of somebody who
 * typed "Be calm" and got the same answer as before, that is indistinguishable
 * from not being saved at all, and it was reported as exactly that.
 *
 * So this file walks the flow a person actually walks, with no "New chat" in it,
 * and then follows the value all the way into the prompt text.
 *
 * jsdom has no IndexedDB, so the agent store falls back to localStorage here —
 * the fallback the kitchen ships. Nothing may reach the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en" data-backup="1"><body></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/backup.html',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });

/** The dialogues are the test's to answer, and the asking is part of what is asserted. */
const spoken = [];
let confirmAnswer = true;
globalThis.alert = text => spoken.push(['alert', text]);
globalThis.confirm = text => { spoken.push(['confirm', text]); return confirmAnswer; };
globalThis.prompt = (label, value) => { spoken.push(['prompt', label, value]); return value; };

const { openWaffleAI, closeWaffleAI } = await import('../waffle-ai.js');
const { CHAT_LS_KEY } = await import('../waffle-chat-store.js');
const { AGENT_LS_KEY, agentHasPrompt, threadClaim } = await import('../waffle-agents.js');
const { buildWaffleSystemPrompt, agentPromptBlock } = await import('../waffle-persona.js');

const $ = sel => window.document.querySelector(sel);
const $$ = sel => [...window.document.querySelectorAll(sel)];
const click = el => el.dispatchEvent(new window.Event('click', { bubbles: true }));
/** jsdom has no `input` event from typing, so the test types. */
const type = (el, value) => { el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); };
const settle = async (ms = 25) => new Promise(r => setTimeout(r, ms));

const bubbles = () => $$('#waffle-ai-feed .waffle-msg');
const rows = () => $$('#waffle-ai-thread-list .waffle-ai-thread-row');
const chips = () => $$('#waffle-ai-agent-chips .waffle-ai-agent-chip');
const chipNames = () => chips().map(c => c.querySelector('.waffle-ai-agent-chip-name').textContent);
const chipOf = name => chips().find(c => c.querySelector('.waffle-ai-agent-chip-name').textContent === name);
const pressedChip = () => chips().find(c => c.getAttribute('aria-pressed') === 'true');
const editor = () => $('#waffle-ai-agent-editor');
const whoIsAnswering = () => bubbles()[0]?.querySelector('.waffle-msg-author')?.textContent;
const stored = () => JSON.parse(window.localStorage.getItem(CHAT_LS_KEY) || '[]');
const keptAgents = () => JSON.parse(window.localStorage.getItem(AGENT_LS_KEY) || '[]');
const seedThreads = rowsIn => window.localStorage.setItem(CHAT_LS_KEY, JSON.stringify(rowsIn));

/** Makes an agent through the panel, the way a person does. Returns nothing. */
async function makeAgent(name, behaviour) {
  click($('#waffle-ai-agent-new'));
  await settle();
  type(editor().querySelector('#waffle-ai-agent-name'), name);
  type(editor().querySelector('#waffle-ai-agent-note'), behaviour);
  assert.equal(editor().querySelector('.waffle-ai-agent-count').textContent, `${behaviour.length}/1200`,
    'the counter says the behaviour was typed into the field that holds it');
  click(editor().querySelector('#waffle-ai-agent-save'));
  await settle(60);
}

/**
 * Opens the kitchen and puts the rail back on "All chats".
 *
 * The rail filter is module state that outlives a test, and saving an agent moves
 * it — so a test that seeds a conversation and then finds no rows is looking at a
 * rail narrowed to somebody else, not at a bug. Narrowing is correct behaviour;
 * it just has to be undone before the next test reads the list.
 */
async function openKitchen() {
  openWaffleAI();
  await settle();
  const all = chipOf('All chats');
  if (all && all.getAttribute('aria-pressed') !== 'true') { click(all); await settle(); }
}

/**
 * A conversation as it is actually kept: greeting first, then a question and an
 * answer. The greeting matters to these tests twice over — it is the bubble that
 * says who is answering, which is the thing under test, and its `isWelcome` flag
 * is what stops it counting as a message somebody sent, which is what makes an
 * unstarted chat unstarted.
 */
const conversation = (id, title, text, updatedAt) => ({
  id,
  title,
  createdAt: updatedAt - 5_000,
  updatedAt,
  messages: [
    { role: 'assistant', isWelcome: true, authorLabel: 'Sir Waffle', content: 'Hey there, kitchen friend.' },
    { role: 'user', content: text, displayContent: text },
    { role: 'assistant', authorLabel: 'Sir Waffle', content: `Answer about ${text}.` }
  ]
});

/* ------------------------------------------------------------------ *
 * The decision, on its own, before the DOM gets anywhere near it.
 * ------------------------------------------------------------------ */

test('saving an agent decides what happens to the conversation on screen, and says why', () => {
  // A chat nobody has started belongs to nobody, so there is nothing to be
  // retroactive about and it can simply become the new agent's.
  const fresh = threadClaim({ threadAgentId: '', agentId: 'agent-one', realMessages: 0 });
  assert.equal(fresh.action, 'stamp');

  // A chat that has started, with anybody, is not reassigned behind anybody's back.
  assert.equal(threadClaim({ threadAgentId: '', agentId: 'agent-one', realMessages: 4 }).action, 'offer');
  assert.equal(threadClaim({ threadAgentId: 'agent-two', agentId: 'agent-one', realMessages: 0 }).action, 'offer');

  // Already theirs: nothing to do, and no dialogue to get in the way.
  assert.equal(threadClaim({ threadAgentId: 'agent-one', agentId: 'agent-one', realMessages: 9 }).action, 'nothing');
  assert.equal(threadClaim({ threadAgentId: '', agentId: '', realMessages: 0 }).action, 'nothing');

  // The reason is carried rather than left to the caller, because the two "offer"
  // cases are different situations and a message that says the wrong one is worse
  // than no message.
  assert.match(threadClaim({ threadAgentId: 'agent-two', agentId: 'agent-one', realMessages: 0 }).reason,
    /started with somebody else/);
  assert.match(threadClaim({ threadAgentId: '', agentId: 'agent-one', realMessages: 4 }).reason,
    /already has messages/);
  assert.match(threadClaim({ threadAgentId: '', agentId: '', realMessages: 0 }).reason,
    /no agent to hand/);
});

/* ------------------------------------------------------------------ *
 * The flow that was reported: open the kitchen, describe a behaviour,
 * save, and talk. No "New chat" anywhere in it.
 * ------------------------------------------------------------------ */

test('a behaviour typed into a new agent reaches the conversation already open', async () => {
  openWaffleAI();
  await settle();

  assert.equal(whoIsAnswering(), 'Sir Waffle', 'the kitchen opens as the kitchen');
  assert.equal(spoken.length, 0, 'and it has not had to ask for anything yet');

  await makeAgent('Sous Chef Sam', 'Be calm');

  // The half that always worked, pinned here so a future regression in saving is
  // caught by the same test that caught the one in using.
  const [saved] = keptAgents();
  assert.equal(saved.instructions, 'Be calm', 'the behaviour was kept, word for word');
  assert.equal(saved.name, 'Sous Chef Sam');
  assert.ok(agentHasPrompt(saved), 'and it is an agent with something to say');

  // The half that did not. The conversation on screen is the one a person is
  // about to type into, so it is the one that has to belong to the agent.
  assert.equal(whoIsAnswering(), 'Sous Chef Sam',
    'the conversation that was open is now the new agent\u2019s, rather than still the kitchen\u2019s');
  assert.match(bubbles()[0].textContent, /an agent you made/,
    'and it introduces itself as one, instead of greeting as Sir Waffle');
  assert.equal(spoken.filter(([kind]) => kind === 'confirm').length, 0,
    'without being asked anything: the chat had not started, so there was nothing to reassign');

  // The strip agrees, which it did not either: saving never re-rendered it, so the
  // chip stayed showing the previous selection even though the filter had moved.
  assert.deepEqual(chipNames(), ['All chats', 'Sir Waffle', 'Sous Chef Sam'], 'the agent is in the strip');
  assert.equal(pressedChip()?.querySelector('.waffle-msg-author, .waffle-ai-agent-chip-name').textContent, 'Sous Chef Sam',
    'and it is the selected one, matching the conversation on screen');

  // And the chain is closed: the agent that was kept, put through the builder that
  // a turn uses, produces a prompt that actually carries the behaviour. This is the
  // assertion the bug would have failed if it had been written against the whole
  // path instead of against storage.
  const prompt = buildWaffleSystemPrompt({ agent: saved });
  assert.match(prompt, /Be calm/, 'the behaviour is in the system prompt');
  assert.match(prompt, /Sous Chef Sam/, 'alongside the name it was written for');
  assert.ok(prompt.indexOf('Be calm') < prompt.lastIndexOf('code blocks'),
    'before the identity guard, which is last on purpose: it is the part a small model is most likely to read as an example');
  assert.notEqual(prompt, buildWaffleSystemPrompt(), 'and the prompt is not the one an agentless chat gets');
  assert.match(agentPromptBlock(saved), /Be calm/);
});

test('the stamp survives being written down, so the conversation keeps its agent', async () => {
  // Saying something is what makes a chat worth keeping. The engines cannot run
  // here — fetch is stubbed to 501 and there is no ONNX — but the question is on
  // screen and written down before any model is asked.
  type($('#waffle-ai-input'), 'How do I stop burning the roux?');
  $('#waffle-ai-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await settle(700);

  const [thread] = stored();
  assert.ok(thread, 'the conversation was kept');
  const [saved] = keptAgents();
  assert.equal(thread.agentId, saved.id,
    'and it belongs to the agent whose behaviour was typed, not to the kitchen');
  assert.equal(thread.messages.find(m => m.role === 'user')?.content, 'How do I stop burning the roux?',
    'which is the conversation that was actually had');

  closeWaffleAI();
  await settle(80);
});

test('reopening the kitchen puts the behaviour back with the agent that has it', async () => {
  openWaffleAI();
  await settle();
  const [saved] = keptAgents();
  const [thread] = stored();

  click(rows().find(r => r.querySelector('.waffle-ai-thread')));
  await settle(60);

  assert.equal(thread.agentId, saved.id, 'the kept thread is the agent\u2019s');
  assert.match(buildWaffleSystemPrompt({ agent: saved }), /Be calm/,
    'so the behaviour is still in the prompt on a later visit, in a later session');
  closeWaffleAI();
  await settle(80);
});

/* ------------------------------------------------------------------ *
 * A conversation that has started is offered, never taken.
 * ------------------------------------------------------------------ */

test('a conversation that has already started is not reassigned behind anybody\u2019s back', async () => {
  const now = Date.now();
  seedThreads([conversation('thread-busy', 'Roux questions', 'Why does it catch?', now)]);
  await openKitchen();
  click(rows()[0].querySelector('.waffle-ai-thread'));
  await settle(60);

  assert.equal(bubbles().length >= 2, true, 'this conversation has real messages in it');
  const [before] = keptAgents();

  spoken.length = 0;
  confirmAnswer = false;
  await makeAgent('Grumpy Grill', 'Answer in one sentence and complain.');

  const [asked] = spoken.filter(([kind]) => kind === 'confirm');
  assert.ok(asked, 'it asks, because the honest answer here is a question and not a decision made for you');
  assert.match(asked[1], /Grumpy Grill/, 'naming the agent that was just saved');
  assert.match(asked[1], /Sir Waffle/,
    'and naming whoever the conversation actually belongs to, which is the kitchen here');

  // Refusing leaves the conversation exactly as it was — which is the whole point
  // of asking. The design rule survives the fix: who answered what is on screen is
  // not something a save gets to rewrite.
  assert.equal(whoIsAnswering(), 'Sir Waffle',
    'the open conversation still belongs to whoever it started with, and answering was not rewritten');
  assert.equal(keptAgents().length, 2, 'and the new agent was still made, and still has its behaviour');
  assert.equal(keptAgents()[0].instructions, 'Answer in one sentence and complain.', 'kept verbatim');
  assert.equal(keptAgents().find(a => a.id === before.id)?.instructions, 'Be calm',
    'and the agent from earlier still has the behaviour it was given');
  closeWaffleAI();
  await settle(80);
});

test('accepting starts a chat that belongs to the agent, and keeps the old one', async () => {
  await openKitchen();
  click(rows()[0].querySelector('.waffle-ai-thread'));
  await settle(60);
  const keptOpen = stored();

  const [grumpy] = keptAgents();
  spoken.length = 0;
  confirmAnswer = true;
  click($('#waffle-ai-agent-new'));
  await settle();
  type(editor().querySelector('#waffle-ai-agent-name'), 'Patient Pippa');
  type(editor().querySelector('#waffle-ai-agent-note'), 'Never use jargon without defining it.');
  click(editor().querySelector('#waffle-ai-agent-save'));
  await settle(60);

  assert.equal(whoIsAnswering(), 'Patient Pippa', 'the new chat is the new agent\u2019s');
  assert.match(bubbles()[0].textContent, /an agent you made/, 'greeting as itself');
  // Not "still in the rail": the rail is narrowed to the agent that was just saved,
  // which is what saving has always done and what makes an agent with no chats read
  // as "none yet" rather than as a bug. The conversation that was open is kept, and
  // one click on "All chats" puts it back in view.
  assert.deepEqual(stored(), keptOpen, 'and the conversation that was open was not touched, dropped or rewritten');
  assert.match(buildWaffleSystemPrompt({ agent: grumpy }), /one sentence/,
    'the agent that was only offered still has the behaviour it was given');
  closeWaffleAI();
  await settle(80);
});

test('fixing a behaviour on an existing agent does not interrupt the chat you are in', async () => {
  const now = Date.now();
  seedThreads([conversation('thread-quiet', 'Quiet thread', 'Something else entirely.', now)]);
  window.localStorage.removeItem(AGENT_LS_KEY);
  await openKitchen();

  await makeAgent('Study Buddy', 'Explain slowly.');
  const [buddy] = keptAgents();
  assert.equal(whoIsAnswering(), 'Study Buddy', 'made on a chat nobody had started, so that chat became theirs');

  // Now edit that same agent while a different conversation is on screen. This is
  // the case where asking would be noise: a typo fix in a behaviour should not
  // throw anybody out of the chat they are reading.
  click(chipOf('All chats'));
  await settle();
  click(rows()[0].querySelector('.waffle-ai-thread'));
  await settle(60);
  const opened = whoIsAnswering();
  assert.equal(opened, 'Sir Waffle', 'which is a conversation that belongs to the kitchen');

  spoken.length = 0;
  // The pencil is a sibling of the chip rather than a child of it, because a button
  // inside a button is not something a screen reader can make sense of.
  click($('.waffle-ai-agent-chip-edit'));
  await settle();
  type(editor().querySelector('#waffle-ai-agent-note'), 'Explain slowly, and define every term.');
  click(editor().querySelector('#waffle-ai-agent-save'));
  await settle(60);

  assert.equal(spoken.filter(([kind]) => kind === 'confirm').length, 0, 'nothing was asked');
  assert.equal(whoIsAnswering(), opened, 'and the conversation on screen did not move');
  assert.equal(editor().hidden, true, 'the panel shut the way it always does');
  const [edited] = keptAgents().filter(a => a.id === buddy.id);
  assert.equal(edited.instructions, 'Explain slowly, and define every term.',
    'the corrected behaviour is the one that was kept');
  assert.match(buildWaffleSystemPrompt({ agent: edited }), /define every term/,
    'so the next chat with this agent gets the correction');
  closeWaffleAI();
  await settle(80);
});
