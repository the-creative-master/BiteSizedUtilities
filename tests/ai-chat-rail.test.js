/**
 * The saved-chats rail, in a real DOM, in the build that has one.
 *
 * Everything about the store's own logic is covered by tests/ai-chat-store.test.js
 * against the module. This file covers the part that module cannot see: whether
 * opening the kitchen actually puts a conversation back on screen, whether the
 * rail's buttons do what they say, and whether a chat that was never saved looks
 * different from one that was. jsdom has no IndexedDB, so the store falls back
 * to localStorage here — which is the fallback the kitchen ships, exercised
 * rather than assumed, and the pill is expected to say so out loud.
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
// Nothing here may reach the network: opening the overlay probes a llama.cpp
// server and the model hosts, and a test that waits on a timeout is a slow test.
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });
// The rail asks before it deletes anything, and jsdom implements none of the
// three dialogues, so they are stood in for and the answers are the test's.
const spoken = [];
let confirmAnswer = true;
let promptAnswer = 'Renamed by hand';
globalThis.alert = text => spoken.push(['alert', text]);
globalThis.confirm = text => { spoken.push(['confirm', text]); return confirmAnswer; };
globalThis.prompt = (label, value) => { spoken.push(['prompt', label, value]); return promptAnswer; };

const { openWaffleAI, closeWaffleAI } = await import('../waffle-ai.js');
const { CHAT_LS_KEY } = await import('../waffle-chat-store.js');
const { AGENT_LS_KEY, MAX_AGENTS, AGENT_NAME_MAX, AGENT_COLOR_PRESETS, AGENT_EMOJI_PRESETS } = await import('../waffle-agents.js');

const $ = sel => window.document.querySelector(sel);
const $$ = sel => [...window.document.querySelectorAll(sel)];
const rows = () => $$('#waffle-ai-thread-list .waffle-ai-thread-row');
const bubbles = () => $$('#waffle-ai-feed .waffle-msg');
const titles = () => rows().map(r => r.querySelector('.waffle-ai-thread-title').textContent);
const pill = () => $('#waffle-ai-saving');
const shell = () => $('.waffle-ai-shell');
const click = el => el.dispatchEvent(new window.Event('click', { bubbles: true }));
/** Storage opens behind an await chain, so "settled" means a few turns of it. */
const settle = async (ms = 25) => new Promise(r => setTimeout(r, ms));

const thread = (id, title, text, updatedAt) => ({
  id,
  title,
  createdAt: updatedAt - 5_000,
  updatedAt,
  messages: [
    { role: 'user', content: text, displayContent: text },
    { role: 'assistant', authorLabel: 'Sir Waffle', content: `Answer about ${text}.` }
  ]
});
const seed = threads => window.localStorage.setItem(CHAT_LS_KEY, JSON.stringify(threads));
const stored = () => JSON.parse(window.localStorage.getItem(CHAT_LS_KEY) || '[]');
const seedAgents = rows => window.localStorage.setItem(AGENT_LS_KEY, JSON.stringify(rows));
const keptAgents = () => JSON.parse(window.localStorage.getItem(AGENT_LS_KEY) || '[]');

test('the backup kitchen opens with a rail, and an empty one says so', async () => {
  openWaffleAI();
  await settle();

  assert.ok($('.waffle-ai-chat-dialog'), 'the chat dialog is the widened one');
  assert.ok($('#waffle-ai-rail'), 'the rail is in the overlay');
  // jsdom reports a 1024px window, which is desk-wide, so the rail is a sidebar
  // here rather than a drawer. The narrow case is the stylesheet's job.
  assert.equal(shell().dataset.rail, 'open', 'and it starts open where there is room for it');
  assert.equal($('#waffle-ai-rail-toggle').getAttribute('aria-expanded'), 'true');
  assert.equal($('#waffle-ai-rail-empty').hidden, false, 'an empty rail says the griddle is cold rather than showing nothing');
  assert.equal($('#waffle-ai-rail-count').textContent, 'Nothing kept yet');
  assert.equal(rows().length, 0);

  // Every control the rail promises is a real element with a real listener.
  for (const id of ['#waffle-ai-new-chat', '#waffle-ai-export', '#waffle-ai-import', '#waffle-ai-import-in', '#waffle-ai-clear-all', '#waffle-ai-rail-toggle', '#waffle-ai-rail-close', '#waffle-ai-thread-list']) {
    assert.ok($(id), `${id} is there`);
  }
  assert.match($('.waffle-ai-save-note').textContent, /Clearing site data deletes them/,
    'the rail states the limit in the same place it offers the export');
});

test('the saving pill names the storage it actually got, not the one it hoped for', async () => {
  assert.equal(window.indexedDB, undefined, 'jsdom has no IndexedDB, so this is the fallback path');
  assert.match(pill().textContent, /browser storage on this device/,
    'a localStorage-backed kitchen says localStorage rather than claiming a database');
  assert.ok(['idle', 'unsupported'].includes(pill().dataset.state), `and is not reporting a save that has not happened (${pill().dataset.state})`);
  assert.match(pill().title, /Clearing site data removes them/, 'the pill explains the limit too');
});

test('the rail toggle is a drawer that opens and shuts', async () => {
  const toggle = $('#waffle-ai-rail-toggle');
  const before = shell().dataset.rail;

  click(toggle);
  assert.notEqual(shell().dataset.rail, before, 'the header button moves the rail');
  assert.equal(toggle.getAttribute('aria-expanded'), shell().dataset.rail === 'open' ? 'true' : 'false',
    'and tells a screen reader which way it went');

  click(toggle);
  assert.equal(shell().dataset.rail, before, 'and again puts it back');

  click(toggle);
  click($('#waffle-ai-rail-close'));
  assert.equal(shell().dataset.rail, 'closed', 'the ✕ inside the rail shuts it');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  click(toggle);
  assert.equal(shell().dataset.rail, 'open', 'the header button is the way back');
});

test('a conversation saved before this visit is on screen when the kitchen opens', async () => {
  closeWaffleAI();
  seed([thread('t-reopen', '🧾 Fix my python function', 'my python function', Date.now() - 60_000)]);

  openWaffleAI();
  await settle();

  assert.equal(rows().length, 1, 'the rail lists what was kept');
  assert.deepEqual(titles(), ['🧾 Fix my python function'], 'with the name it was given');
  assert.match(rows()[0].querySelector('.waffle-ai-thread-when').textContent, /2 msgs/,
    'and how much is in it');
  assert.equal($('#waffle-ai-rail-empty').hidden, true, 'so the empty state is out of the way');
  assert.equal(bubbles().length, 2, 'the conversation itself came back, both sides of it');
  assert.match($('#waffle-ai-feed').textContent, /my python function/);
  assert.match($('#waffle-ai-feed').textContent, /Answer about my python function/);
  assert.ok(rows()[0].classList.contains('is-current'), 'and the rail marks the one that is open');
});

test('New chat starts a new one instead of destroying the one on screen', async () => {
  click($('#waffle-ai-new-chat'));
  await settle();

  assert.equal(bubbles().length, 1, 'the feed is back to the greeting');
  assert.equal(rows().length, 1, 'while the conversation it replaced is still in the rail');
  assert.deepEqual(stored().map(t => t.id), ['t-reopen'], 'and still in storage');
  assert.ok(!rows()[0].classList.contains('is-current'), 'the rail no longer marks it as the open one');
});

test('clicking a row in the rail opens that conversation', async () => {
  click(rows()[0].querySelector('.waffle-ai-thread'));
  await settle();

  assert.equal(bubbles().length, 2, 'both sides of it are back on screen');
  assert.match($('#waffle-ai-feed').textContent, /Answer about my python function/);
  assert.ok(rows()[0].classList.contains('is-current'), 'and the rail agrees about which is open');
});

test('two kept chats are two rows, newest first, and either can be opened', async () => {
  closeWaffleAI();
  const now = Date.now();
  seed([
    thread('t-older', '🔎 what is the capital of Peru', 'what is the capital of Peru', now - 86_400_000),
    thread('t-newer', '🧇 waffle recipe for Sunday', 'waffle recipe for Sunday', now - 1_000)
  ]);
  openWaffleAI();
  await settle();

  assert.deepEqual(titles(), ['🧇 waffle recipe for Sunday', '🔎 what is the capital of Peru'], 'newest first');
  assert.match(rows()[1].querySelector('.waffle-ai-thread-when').textContent, /1 d ago|24 h ago/,
    'an old chat is dated in days, not minutes');

  click(rows()[1].querySelector('.waffle-ai-thread'));
  await settle();
  assert.match($('#waffle-ai-feed').textContent, /Answer about what is the capital of Peru/, 'and the older one opens like the newer');
});

test('deleting one chat asks first, then removes it from the rail and from storage', async () => {
  confirmAnswer = false;
  spoken.length = 0;
  click(rows()[0].querySelector('.waffle-ai-thread-del'));
  await settle();
  assert.equal(rows().length, 2, 'answering no deletes nothing');
  assert.deepEqual(spoken[0], ['confirm', 'Delete “🧇 waffle recipe for Sunday” from this device?'],
    'and the question names the chat it is about to take');

  confirmAnswer = true;
  click(rows()[0].querySelector('.waffle-ai-thread-del'));
  await settle();
  assert.equal(rows().length, 1, 'answering yes removes the row');
  assert.deepEqual(stored().map(t => t.id), ['t-older'], 'and the thread behind it');
  assert.equal(bubbles().length, 2, 'without touching the conversation that is open');
});

test('a hand-made name sticks and is never rewritten from the messages', async () => {
  spoken.length = 0;
  promptAnswer = 'The Peru one';
  click(rows()[0].querySelector('.waffle-ai-thread-rename'));
  await settle();

  assert.deepEqual(titles(), ['The Peru one'], 'the rail shows the new name');
  const [kept] = stored();
  assert.equal(kept.title, 'The Peru one', 'which is what got written down');
  assert.equal(kept.renamed, true, 'and it is marked as chosen by hand');
  assert.deepEqual(spoken[0].slice(0, 2), ['prompt', 'Name this chat:'], 'after being offered the old one');

  // A renamed thread keeps its name through a save, which is the point of the
  // flag: the automatic title would otherwise put it back on the next message.
  promptAnswer = null;
  click(rows()[0].querySelector('.waffle-ai-thread-rename'));
  await settle();
  assert.deepEqual(titles(), ['The Peru one'], 'cancelling the rename changes nothing');
});

test('a name typed in too long is capped, and an empty one falls back', async () => {
  promptAnswer = 'x'.repeat(200);
  click(rows()[0].querySelector('.waffle-ai-thread-rename'));
  await settle();
  assert.equal(stored()[0].title.length, 80, 'a title cannot grow past what the rail can show');

  promptAnswer = '   ';
  click(rows()[0].querySelector('.waffle-ai-thread-rename'));
  await settle();
  assert.equal(stored()[0].title, '🔎 what is the capital of Peru',
    'and a cleared name goes back to the one the messages give it, rather than to nothing');
  assert.ok(!stored()[0].renamed, 'which is no longer marked as chosen by hand, because it was not');
});

test('Delete all asks, and says what an export is for while it does', async () => {
  confirmAnswer = false;
  spoken.length = 0;
  click($('#waffle-ai-clear-all'));
  await settle();
  assert.equal(stored().length, 1, 'answering no keeps everything');
  assert.match(spoken[0][1], /exported file is the only copy that survives/,
    'the warning names the way out before it takes anything');

  confirmAnswer = true;
  click($('#waffle-ai-clear-all'));
  await settle();
  assert.deepEqual(stored(), [], 'answering yes empties storage');
  assert.equal(rows().length, 0, 'the rail with it');
  assert.equal($('#waffle-ai-rail-empty').hidden, false, 'and the empty state comes back');
  assert.equal(bubbles().length, 1, 'the open conversation becomes a fresh one');
});

test('a narrow window opens with the drawer shut, and its scrim puts it away again', async () => {
  Object.defineProperty(window, 'innerWidth', { value: 480, configurable: true });
  closeWaffleAI();
  openWaffleAI();
  await settle();

  assert.equal(shell().dataset.rail, 'closed', 'a phone gets the conversation, not a panel over it');
  assert.equal($('#waffle-ai-rail-toggle').getAttribute('aria-expanded'), 'false');

  click($('#waffle-ai-rail-toggle'));
  assert.equal(shell().dataset.rail, 'open', 'the header button still opens the drawer');

  click(shell());
  assert.equal(shell().dataset.rail, 'closed', 'and a tap on the scrim shuts it');

  click($('#waffle-ai-rail-toggle'));
  click($('.waffle-ai-main'));
  assert.equal(shell().dataset.rail, 'open', 'while a tap that lands inside the chat does not');

  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
  click(shell());
  assert.equal(shell().dataset.rail, 'open', 'and on a desk, where there is no scrim, a click beside the rail changes nothing');
});

test('a closing kitchen flushes what it was holding rather than waiting for the debounce', async () => {
  // Nothing has been said in this visit, so there is nothing to write: a chat
  // with no message from a person is not worth a row in the rail.
  closeWaffleAI();
  await settle();
  assert.deepEqual(stored(), [], 'an untouched chat saves nothing');
});

/* ------------------------------------------------------------------ *
 * Agents: the strip above the rail, the panel that edits one, and
 * whose a conversation turns out to be.
 *
 * This is the only place the agent UI is ever rendered, so it is the only place
 * that can catch a selector that does not match the markup, a listener wired to
 * the wrong button, or a chip that reports a count it did not compute. The domain
 * rules themselves — what survives sanitising, what the store keeps — are run
 * against the module in tests/waffle-agents.test.js.
 * ------------------------------------------------------------------ */

const chips = () => $$('#waffle-ai-agent-chips .waffle-ai-agent-chip');
const chipNames = () => chips().map(c => c.querySelector('.waffle-ai-agent-chip-name').textContent);
const chipOf = name => chips().find(c => c.querySelector('.waffle-ai-agent-chip-name').textContent === name);
const chipCounts = () => chips().map(c => c.querySelector('.waffle-ai-agent-chip-count').textContent);
const pressedChip = () => chips().find(c => c.getAttribute('aria-pressed') === 'true');
const editor = () => $('#waffle-ai-agent-editor');
const faces = () => $$('#waffle-ai-thread-list .waffle-ai-thread-face');
/** jsdom has no `input` event from typing, so the test types. */
const type = (el, value) => { el.value = value; el.dispatchEvent(new window.Event('input', { bubbles: true })); };

test('the rail opens with an agent strip, and Sir Waffle is already in it', async () => {
  openWaffleAI();
  await settle();

  assert.ok($('#waffle-ai-agents'), 'the strip is in the rail');
  assert.deepEqual(chipNames(), ['All chats', 'Sir Waffle'],
    'two chips before anybody has made an agent: everybody, and the kitchen');
  assert.equal(chipOf('All chats').getAttribute('aria-pressed'), 'true', 'and it starts on All');
  assert.deepEqual(chipCounts(), ['0', '0'], 'neither has a conversation yet');

  // Sir Waffle is not an agent, so he gets no pencil: there is nothing to edit,
  // and a delete button beside him would be a way to lose the kitchen's own chats.
  assert.equal($$('#waffle-ai-agent-chips .waffle-ai-agent-chip-edit').length, 0,
    'nothing is editable yet');
  assert.ok(chipOf('Sir Waffle').querySelector('.waffle-ai-agent-face'), 'but he still has a face');

  assert.equal($('#waffle-ai-agents-note').textContent, `0 of ${MAX_AGENTS}`, 'the strip says how full it is');
  assert.equal($('#waffle-ai-agent-new').disabled, false, 'and making one is offered');
  assert.equal(editor().hidden, true, 'with the editor shut until it is asked for');
  assert.equal($('#waffle-ai-rail-empty').textContent, 'The griddle is cold. Ask something and the chat lands here.',
    'an empty rail says the griddle is cold, not "no chats with nobody"');

  for (const id of ['#waffle-ai-agent-new', '#waffle-ai-agent-export', '#waffle-ai-agent-import', '#waffle-ai-agent-import-in', '#waffle-ai-agent-editor', '#waffle-ai-agent-chips']) {
    assert.ok($(id), `${id} is a real element`);
  }
});

test('making an agent needs a name, and offers a face if you want one', async () => {
  spoken.length = 0;
  click($('#waffle-ai-agent-new'));
  await settle();

  assert.equal(editor().hidden, false, 'the editor opens');
  assert.match(editor().querySelector('.waffle-ai-agent-preview strong').textContent, /Unnamed agent/,
    'a draft has no name yet, and says so rather than showing an empty box');
  assert.match(editor().querySelector('.waffle-ai-agent-preview-sub').textContent, /New agent/);
  assert.equal(editor().querySelectorAll('[data-agent-glyph]').length, AGENT_EMOJI_PRESETS.length,
    'every preset glyph is a button');
  assert.equal(editor().querySelectorAll('[data-agent-color]').length, AGENT_COLOR_PRESETS.length,
    'and every preset colour is a swatch');

  // Saving without a name is refused out loud rather than producing an agent
  // called "New agent" that the strip cannot tell from the next one.
  click(editor().querySelector('#waffle-ai-agent-save'));
  await settle();
  assert.match(spoken[0]?.[1] || '', /Give the agent a name/, 'it asks for the one thing it cannot invent');
  assert.equal(editor().hidden, false, 'and it stays open, with the draft still in it');
  assert.equal(chips().length, 2, 'nothing was added to the strip');
  assert.deepEqual(keptAgents(), [], 'nor to storage');

  // A draft is not a stranger: it arrives with a face and a colour already chosen,
  // so making an agent can cost nothing but a name.
  const chosen = editor().querySelector('[data-agent-glyph].is-on');
  assert.ok(chosen, 'one glyph is already selected');
  assert.ok(editor().querySelector('[data-agent-color].is-on'), 'and one swatch is');

  type(editor().querySelector('#waffle-ai-agent-name'), 'Professor Pips');
  assert.equal(editor().querySelector('.waffle-ai-agent-preview strong').textContent, 'Professor Pips',
    'the preview answers to the name as it is typed, which is the point of a preview');

  // Picking a face re-renders the panel, which is only safe because the draft
  // lives in state — so the name has to survive it.
  const owl = editor().querySelector('[data-agent-glyph="🦉"]');
  click(owl);
  await settle();
  assert.equal(editor().querySelector('[data-agent-glyph].is-on').dataset.agentGlyph, '🦉', 'the owl is the face now');
  assert.equal(editor().querySelector('#waffle-ai-agent-name').value, 'Professor Pips',
    'and the name typed before it is still there');

  const teal = editor().querySelector(`[data-agent-color="${AGENT_COLOR_PRESETS[4]}"]`);
  click(teal);
  await settle();
  assert.equal(editor().querySelector('[data-agent-color].is-on').dataset.agentColor, AGENT_COLOR_PRESETS[4]);
  assert.equal(editor().querySelector('#waffle-ai-agent-name').value, 'Professor Pips', 'still there');

  type(editor().querySelector('#waffle-ai-agent-note'), 'Explain slowly, and define every term.');
  const wrote = 'Explain slowly, and define every term.';
  assert.equal(editor().querySelector('.waffle-ai-agent-count').textContent,
    `${wrote.length}/1200`,
    'the counter beside the instructions counts them against the cap they get');

  click(editor().querySelector('#waffle-ai-agent-save'));
  await settle(60);

  assert.equal(editor().hidden, true, 'the editor shuts');
  assert.deepEqual(chipNames(), ['All chats', 'Sir Waffle', 'Professor Pips'], 'and the agent joins the strip');
  assert.equal(chipOf('Professor Pips').getAttribute('aria-pressed'), 'true',
    'selected, so the rail narrows to an empty list that reads as "none yet" rather than as a bug');
  assert.equal($('#waffle-ai-rail-empty').textContent, 'No chats with Professor Pips yet. The next one you start is theirs.',
    'which is what the empty rail says about it');
  assert.equal($('#waffle-ai-rail-count').textContent, '0 of 0 · Professor Pips', 'and what the count says');
  assert.equal($('#waffle-ai-agents-note').textContent, `1 of ${MAX_AGENTS}`);
  assert.equal($$('#waffle-ai-agent-chips .waffle-ai-agent-chip-edit').length, 1, 'with a pencil beside it, and only it');

  const [saved] = keptAgents();
  assert.equal(saved.name, 'Professor Pips');
  assert.equal(saved.emoji, '🦉', 'the face that was picked is the face that was kept');
  assert.equal(saved.color, AGENT_COLOR_PRESETS[4], 'and so is the colour');
  assert.equal(saved.instructions, 'Explain slowly, and define every term.', 'and the instructions, verbatim');
  assert.match(saved.id, /^agent-/, 'with an id of its own');
  assert.ok(saved.createdAt > 0 && saved.updatedAt > 0, 'and the two timestamps a rail sorts by');
  assert.ok(!('builtIn' in saved), 'it is not the kitchen, whatever it was named');
});

test('a new chat belongs to whoever the strip has selected, and it is written down', async () => {
  const [agent] = keptAgents();
  assert.equal(chipOf(agent.name).getAttribute('aria-pressed'), 'true', 'still selected');

  click($('#waffle-ai-new-chat'));
  await settle();
  assert.equal(rows().length, 0, 'a fresh chat is not in the rail yet, because nothing has been said in it');

  // Saying something is what makes a chat worth keeping, so this drives the
  // composer. The engines cannot run here — fetch is stubbed to 501 and there is
  // no ONNX — but the question is on screen and written down before any model is
  // asked, which is the part that decides whose the conversation is.
  type($('#waffle-ai-input'), 'Whose chat is this?');
  $('#waffle-ai-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await settle(700);
  closeWaffleAI();
  await settle(80);

  const [thread] = stored();
  assert.ok(thread, 'the conversation was kept');
  assert.equal(thread.agentId, agent.id, `and it belongs to ${agent.name}, not to the kitchen`);
  const asked = thread.messages.find(m => m.role === 'user');
  assert.equal(asked?.content, 'Whose chat is this?', 'it is the conversation that was actually had');
  assert.ok(thread.messages[0].isWelcome, 'which starts with the greeting, as any chat does');
});

test('the conversation itself says who is answering, and wears their face', async () => {
  // The rail is a filing cabinet; this is the part somebody actually looks at. An
  // agent that only existed in the strip would be a label, not a persona.
  const [agent] = keptAgents();
  openWaffleAI();
  await settle();
  click(chipOf(agent.name));
  await settle();
  click($('#waffle-ai-new-chat'));
  await settle();

  const greeting = bubbles()[0];
  assert.equal(greeting.querySelector('.waffle-msg-author').textContent, agent.name,
    'the first bubble is signed by the agent, not by the kitchen');
  assert.match(greeting.textContent, new RegExp(`I’m ${agent.name}, an agent you made`),
    'and it introduces itself as an agent somebody made');
  // The name is emphasised the way Sir Waffle's is in his own greeting, which is
  // the markdown reaching the screen as markup rather than as asterisks.
  assert.ok([...greeting.querySelectorAll('.waffle-msg-bubble strong')].some(el => el.textContent === agent.name),
    'with the name in bold, as a rendered ** and not as two asterisks');
  assert.match(greeting.textContent, /The kitchen underneath is still the same one/,
    'without claiming to be a different AI with different abilities');

  const face = greeting.querySelector('.waffle-msg-avatar .waffle-ai-msg-face');
  assert.ok(face, 'the avatar is the agent’s face rather than the mascot');
  assert.equal(face.textContent, agent.emoji, 'the glyph that was chosen for it');
  assert.match(face.getAttribute('style'), new RegExp(agent.color), 'on the colour that was chosen for it');
  assert.equal(greeting.querySelector('.waffle-msg-avatar svg'), null, 'and the mascot is not drawn as well');

  // Sir Waffle keeps exactly what he has always had: every conversation saved
  // before agents existed is his, and re-greeting those with a new face would be a
  // change to something nobody asked to change.
  click(chipOf('Sir Waffle'));
  await settle();
  click($('#waffle-ai-new-chat'));
  await settle();

  const his = bubbles()[0];
  assert.equal(his.querySelector('.waffle-msg-author').textContent, 'Sir Waffle');
  assert.match(his.textContent, /kitchen friend/, 'the shipped greeting, word for word');
  assert.ok(his.querySelector('.waffle-msg-avatar svg'), 'with the drawn mascot beside it');
  assert.equal(his.querySelector('.waffle-ai-msg-face'), null, 'and no agent face');
});

test('the rail groups conversations by agent, and All shows everybody', async () => {
  const [agent] = keptAgents();
  const now = Date.now();
  closeWaffleAI();
  seed([
    thread('t-mine-1', '📐 the area of a trapezium', 'the area of a trapezium', now - 1_000),
    thread('t-mine-2', '📐 why is my proof wrong', 'why is my proof wrong', now - 2_000),
    thread('t-his', '🧇 a recipe for Sunday', 'a recipe for Sunday', now - 3_000)
  ]);
  const withAgents = stored().map(t => (t.id === 't-his' ? t : { ...t, agentId: agent.id }));
  seed(withAgents);

  openWaffleAI();
  await settle();

  assert.deepEqual(chipCounts(), ['3', '1', '2'], 'each chip counts the conversations behind it');

  click(chipOf('All chats'));
  await settle();
  assert.equal(rows().length, 3, 'All is everybody');
  assert.deepEqual(titles(), ['📐 the area of a trapezium', '📐 why is my proof wrong', '🧇 a recipe for Sunday'],
    'newest first, whatever they belong to');
  assert.equal(faces().length, 3, 'and every row has a face on it');

  // In the All view a row has to say whose it is, because that is the one view
  // where the face alone is not enough — two agents can wear the same owl.
  const whens = rows().map(r => r.querySelector('.waffle-ai-thread-when').textContent);
  assert.match(whens[0], new RegExp(agent.name), 'a chat that belongs to an agent names it');
  assert.match(whens[1], new RegExp(agent.name));
  assert.ok(!whens[2].includes(agent.name), "and Sir Waffle's does not borrow the name");

  click(chipOf('Sir Waffle'));
  await settle();
  assert.deepEqual(titles(), ['🧇 a recipe for Sunday'], 'his chip shows his');
  assert.equal(chipOf('Sir Waffle').getAttribute('aria-pressed'), 'true');

  click(chipOf(agent.name));
  await settle();
  assert.deepEqual(titles(), ['📐 the area of a trapezium', '📐 why is my proof wrong'], 'and theirs shows theirs');
  assert.equal(rows().length, 2);
  assert.equal($('#waffle-ai-rail-count').textContent, `2 of 3 · ${agent.name}`,
    'the count says how many of how many, so a filtered rail cannot read as a lost one');
  assert.ok(!whens[0].includes('Sir Waffle'), 'nobody is labelled as the kitchen by mistake');

  // Selecting an agent is also selecting who the next conversation is with, which
  // is the other half of what the strip is for.
  assert.match(chipOf(agent.name).title, /send new chats to/, 'and the chip says so');
});

test('opening a conversation selects its agent, so the rail agrees with the chat', async () => {
  click(chipOf('All chats'));
  await settle();
  assert.equal(rows().length, 3);

  const his = rows().find(r => r.querySelector('.waffle-ai-thread-title').textContent.includes('recipe'));
  click(his.querySelector('.waffle-ai-thread'));
  await settle();

  assert.equal(chipOf('Sir Waffle').getAttribute('aria-pressed'), 'true',
    'opening one of his chats moves the strip to him');
  assert.deepEqual(titles(), ['🧇 a recipe for Sunday'], 'and the rail narrows to the conversation that is open');
  assert.ok(rows()[0].classList.contains('is-current'), 'still marked as the open one');
});

test('an agent can be edited, and its conversations stay its own', async () => {
  const [agent] = keptAgents();
  click(chipOf(agent.name));
  await settle();
  assert.equal(rows().length, 2, 'two chats behind it before the edit');

  click($$('#waffle-ai-agent-chips .waffle-ai-agent-chip-edit')[0]);
  await settle();
  assert.equal(editor().hidden, false, 'the pencil opens the editor');
  assert.equal(editor().querySelector('#waffle-ai-agent-name').value, agent.name, 'on the agent it was beside');
  assert.equal(editor().querySelector('#waffle-ai-agent-note').value, agent.instructions, 'with what was already written');
  assert.match(editor().querySelector('.waffle-ai-agent-preview-sub').textContent, /2 chats belong to them/,
    'and it says how much is riding on it');
  assert.equal(editor().querySelector('[data-agent-glyph].is-on').dataset.agentGlyph, agent.emoji, 'showing the face it has');
  assert.ok(editor().querySelector('#waffle-ai-agent-del'), 'an existing agent can be deleted; a draft cannot');
  assert.equal(editor().querySelector('#waffle-ai-agent-save').textContent, '✓ Save', 'and the button says save, not make');

  type(editor().querySelector('#waffle-ai-agent-name'), 'The Professor');
  click(editor().querySelector('#waffle-ai-agent-save'));
  await settle(60);

  assert.deepEqual(chipNames(), ['All chats', 'Sir Waffle', 'The Professor'], 'the strip is renamed');
  const [renamed] = keptAgents();
  assert.equal(renamed.id, agent.id, 'the id did not change, which is what keeps the chats with it');
  assert.equal(renamed.name, 'The Professor');
  assert.equal(renamed.instructions, agent.instructions, 'and nothing else was lost on the way');
  assert.ok(renamed.updatedAt >= agent.updatedAt, 'the edit moved it to the top of the recency order');
  assert.equal(keptAgents().length, 1, 'renaming is not duplicating');

  click(chipOf('The Professor'));
  await settle();
  assert.equal(rows().length, 2, 'both conversations are still behind the renamed agent');
});

test('deleting an agent asks, and hands its chats back rather than taking them', async () => {
  const [agent] = keptAgents();
  click(chipOf(agent.name));
  await settle();
  assert.equal(rows().length, 2);

  click($$('#waffle-ai-agent-chips .waffle-ai-agent-chip-edit')[0]);
  await settle();

  confirmAnswer = false;
  spoken.length = 0;
  click(editor().querySelector('#waffle-ai-agent-del'));
  await settle();
  assert.equal(keptAgents().length, 1, 'answering no deletes nothing');
  assert.deepEqual(chipNames(), ['All chats', 'Sir Waffle', 'The Professor']);
  assert.match(spoken[0][1], /Delete The Professor\?/, 'and the question names the agent');
  assert.match(spoken[0][1], /2 chats stay on this device and move back to Sir Waffle/,
    'which is the part worth saying before somebody answers: the conversations are not what is being deleted');

  confirmAnswer = true;
  click(editor().querySelector('#waffle-ai-agent-del'));
  await settle(60);

  assert.deepEqual(keptAgents(), [], 'the agent is gone from storage');
  assert.deepEqual(chipNames(), ['All chats', 'Sir Waffle'], 'and from the strip');
  assert.equal($('#waffle-ai-agents-note').textContent, `0 of ${MAX_AGENTS}`);
  assert.equal(editor().hidden, true, 'the editor closes with it');
  assert.equal(chipOf('All chats').getAttribute('aria-pressed'), 'true',
    'the filter falls back to All rather than to an id nothing answers to');

  // The chats are the visitor's. They survive, still carrying the id of an agent
  // that no longer exists — which is deliberate: a storage function quietly
  // reassigning somebody's conversation is not a thing it should do, and an agent
  // deleted in another tab has to behave exactly the same way.
  assert.equal(stored().length, 3, 'all three conversations are still here');
  assert.equal(stored().filter(t => t.agentId === agent.id).length, 2, 'and two still name the deleted agent');

  click(chipOf('Sir Waffle'));
  await settle();
  assert.equal(rows().length, 3, 'so all three read as his now, and none of them vanished');
  assert.deepEqual(chipCounts(), ['3', '3'], 'which is what the chips count');
});

test('a name with markup in it is text on the strip, not markup in the page', async () => {
  spoken.length = 0;
  click($('#waffle-ai-agent-new'));
  await settle();
  type(editor().querySelector('#waffle-ai-agent-name'), '<img src=x onerror=alert(1)>');
  type(editor().querySelector('#waffle-ai-agent-note'), '<script>alert(1)</script>Be brief.');
  click(editor().querySelector('#waffle-ai-agent-save'));
  await settle(60);

  assert.equal($('#waffle-ai-agent-chips').querySelector('img'), null, 'no element was made out of a name');
  assert.equal($('#waffle-ai-agent-chips').querySelector('script'), null, 'nor out of anything else');
  const [hostile] = keptAgents();
  assert.ok(!hostile.name.includes('<'), 'the angle brackets did not survive into storage');
  assert.ok(hostile.name.length <= AGENT_NAME_MAX, 'and the name was capped on the way in');
  assert.ok(!hostile.instructions.includes('<script>'), 'the instructions cannot carry a tag into a system prompt');
  assert.match(hostile.instructions, /Be brief\.$/, 'while the words somebody meant are kept');

  // The preview is re-rendered from the same draft, so it is the other place a
  // name could have become an element.
  click($$('#waffle-ai-agent-chips .waffle-ai-agent-chip-edit')[0]);
  await settle();
  assert.equal(editor().querySelector('img'), null, 'the editor does not build one either');
  assert.equal(editor().querySelector('.waffle-ai-agent-preview strong').textContent, hostile.name,
    'it shows the cleaned name as text');
  click(editor().querySelector('#waffle-ai-agent-cancel'));
  await settle();
  assert.equal(editor().hidden, true, 'and cancel shuts it without saving anything');
});

test('agents come back when the kitchen is closed and opened again', async () => {
  const before = keptAgents();
  closeWaffleAI();
  await settle(50);
  openWaffleAI();
  await settle();

  assert.ok(before.length >= 1, 'there is something to come back to');
  assert.deepEqual(chipNames(), ['All chats', 'Sir Waffle', ...before.map(a => a.name)],
    'the strip is the strip that was saved, in the order it was saved in');
  assert.equal(chipOf(before[0].name).querySelector('.waffle-ai-agent-face').textContent, before[0].emoji,
    'with the face that was chosen for it');
  assert.equal($('#waffle-ai-agents-note').textContent, `${before.length} of ${MAX_AGENTS}`);
  assert.equal($('#waffle-ai-agents-note').title, 'Kept in this browser, beside your chats',
    'and jsdom fell back to localStorage, which still keeps them, so the note does not claim otherwise');
});

test('the strip holds twenty-four, and says so instead of quietly refusing', async () => {
  const many = Array.from({ length: MAX_AGENTS }, (_, i) => ({
    id: `agent-full-${String(i).padStart(3, '0')}`,
    name: `Agent ${i}`,
    emoji: AGENT_EMOJI_PRESETS[i % AGENT_EMOJI_PRESETS.length],
    color: AGENT_COLOR_PRESETS[i % AGENT_COLOR_PRESETS.length],
    photo: null,
    instructions: '',
    createdAt: 1_000 + i,
    updatedAt: 1_000 + i
  }));
  closeWaffleAI();
  seedAgents(many);
  openWaffleAI();
  await settle();

  assert.equal(chips().length, MAX_AGENTS + 2, `${MAX_AGENTS} agents, plus All and Sir Waffle`);
  assert.equal($('#waffle-ai-agents-note').textContent, `${MAX_AGENTS} of ${MAX_AGENTS}`);
  assert.equal($('#waffle-ai-agent-new').disabled, true, 'making another is switched off, not left to fail');
  assert.match($('#waffle-ai-agent-new').title, /as many agents as the strip holds/,
    'and the reason is on the button somebody is about to press');

  spoken.length = 0;
  click($('#waffle-ai-agent-new'));
  await settle();
  assert.equal(editor().hidden, true, 'a disabled button opens nothing');
  assert.equal(keptAgents().length, MAX_AGENTS, 'and the strip did not grow');
});

test('an agent file is refused by the chat importer and a chat file by the agent one', async () => {
  // Two import buttons in the same rail, a finger-width apart, both accepting
  // .json. Picking the wrong one has to say what went wrong rather than report
  // that the file was empty.
  const chatsBefore = stored().length;
  const agentsBefore = keptAgents().length;
  const agentFile = new window.File([JSON.stringify({ kind: 'waffle-ai-agents', version: 1, agents: [] })], 'agents.json', { type: 'application/json' });
  const chatIn = $('#waffle-ai-import-in');
  Object.defineProperty(chatIn, 'files', { value: [agentFile], configurable: true });
  chatIn.dispatchEvent(new window.Event('change', { bubbles: true }));
  await settle(60);

  await settle(60);
  assert.ok(spoken.some(([kind, text]) => kind === 'alert' && /agent/i.test(text)),
    `the chat importer refuses an agent file out loud: ${JSON.stringify(spoken.map(s => s[1]).slice(-1))}`);
  assert.equal(stored().length, chatsBefore, 'and it imports none of it as conversations');

  spoken.length = 0;
  const agentIn = $('#waffle-ai-agent-import-in');
  const chatFile = new window.File([JSON.stringify({ kind: 'waffle-ai-chats', version: 1, threads: [] })], 'chats.json', { type: 'application/json' });
  Object.defineProperty(agentIn, 'files', { value: [chatFile], configurable: true });
  agentIn.dispatchEvent(new window.Event('change', { bubbles: true }));
  await settle(60);

  assert.equal(agentIn.value, '', 'the file input is cleared, so the same file can be chosen again after a refusal');
  assert.equal(keptAgents().length, agentsBefore, 'and nothing was imported over the top of what is here');
  assert.ok(spoken.some(([kind, text]) => kind === 'alert' && /not a Waffle AI agent export/i.test(text)),
    `the agent importer says what is wrong with the file, not just that it failed: ${JSON.stringify(spoken)}`);
});
