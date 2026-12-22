/**
 * Every utility keeps what you had typed into it.
 *
 * The interesting failures here are not "the value did not come back". They are a value
 * coming back into the wrong field because a panel was rebuilt, a tool whose screen says
 * one thing and whose closure says another because the restore never told it, a search
 * box resurrecting last Tuesday's query, and a save that throws on a browser that
 * refuses storage — which is every private window on some phones. So the assertions are
 * as much about what is skipped, what is refused and what is counted as about what is
 * restored.
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  PROGRESS_PREFIX, PROGRESS_VERSION, SAVE_DEBOUNCE, MAX_FIELD_CHARS, MAX_RECORD_CHARS,
  progressKey, readRecord, writeRecord, fieldKey, fieldsOf, captureFields, restoreFields,
  saveToolFields, restoreToolFields, readToolDeep, saveToolDeep, clearToolProgress,
  listToolProgress, attachToolProgress
} from '../tool-progress.js';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', { url: 'https://example.invalid/' });
const { window } = dom;
for (const [name, value] of [['window', window], ['document', window.document], ['localStorage', window.localStorage]]) {
  Object.defineProperty(globalThis, name, { value, configurable: true });
}
const { Event } = window;

const appSrc = fs.readFileSync('app.js', 'utf8');

/** A panel built the way the kitchen's helpers build one: a label beside its control. */
const field = (label, inner) => `<div class="gfield"><span class="gfield-label">${label}</span>${inner}</div>`;

function tool(html) {
  const root = window.document.createElement('div');
  root.className = 'tool-workspace';
  root.innerHTML = html;
  window.document.body.append(root);
  return root;
}

/** A storage that behaves like a browser that has had enough: it refuses one key on
 *  purpose, to stand in for a full quota, and keeps everything else. */
function hostileStorage() {
  const real = new Map();
  return {
    get length() { return real.size; },
    key: i => [...real.keys()][i] ?? null,
    getItem: k => (real.has(k) ? real.get(k) : null),
    setItem(k, v) { if (String(k).includes('quota')) throw new Error('QuotaExceededError'); real.set(k, String(v)); },
    removeItem: k => real.delete(k),
    clear: () => real.clear()
  };
}

/** An injected timer, so a debounce is something a test decides rather than waits for. */
function rig() {
  const pending = [];
  const delays = [];
  // Closed over rather than written as methods: the layer takes these off the object it
  // is handed, and a method reading `this` stops knowing what it is the moment somebody
  // writes `const after = opts.after`. Keeping a list rather than one slot is what lets
  // a test notice a debounce that stopped debouncing.
  return {
    delays,
    after: (fn, ms) => { delays.push(ms); const handle = { fn }; pending.push(handle); return handle; },
    cancel: handle => { const i = pending.indexOf(handle); if (i > -1) pending.splice(i, 1); },
    fire: () => { assert.ok(pending.length, 'a save is waiting'); pending.shift().fn(); },
    waiting: () => pending.length
  };
}

const typed = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };

beforeEach(() => {
  window.localStorage.clear();
  window.document.body.replaceChildren();
});

/* --------------------------------- one round trip -------------------------------- */

test('a panel of every kind of field comes back as it was left', () => {
  const html = [
    field('Title', '<input type="text">'),
    field('Notes', '<textarea></textarea>'),
    field('Copies', '<input type="number" value="3">'),
    field('Speed', '<input type="range" min="0" max="100" value="40">'),
    field('Wrap lines', '<input type="checkbox">'),
    field('Mode', '<select><option value="a">A</option><option value="b">B</option></select>'),
    field('Colours', '<select multiple><option value="r">r</option><option value="g">g</option><option value="b">b</option></select>')
  ].join('');

  const first = tool(html);
  const [title, notes, copies, speed, wrap, mode, colours] = [...first.querySelectorAll('input, textarea, select')];
  typed(title, 'An essay about waffles');
  typed(notes, 'line one\nline two');
  speed.value = '85'; speed.dispatchEvent(new Event('input', { bubbles: true }));
  wrap.checked = true; wrap.dispatchEvent(new Event('change', { bubbles: true }));
  mode.value = 'b'; mode.dispatchEvent(new Event('change', { bubbles: true }));
  colours.options[1].selected = true; colours.options[2].selected = true;

  const saved = saveToolFields('essay-tool', first);
  assert.equal(saved.ok, true, 'it saved');
  assert.equal(saved.count, 7, 'one entry per field, and no others');

  first.remove();
  const second = tool(html);
  const result = restoreToolFields('essay-tool', second);
  assert.ok(result, 'there was something to put back');
  assert.equal(result.restored, 6, 'six of the seven had moved from their defaults');
  assert.equal(result.unchanged, 1, 'and the number that was already 3 was left alone');
  assert.equal(result.mismatched, 0);
  assert.equal(result.told, 6, 'every field that moved was told about it');

  const back = [...second.querySelectorAll('input, textarea, select')];
  assert.equal(back[0].value, 'An essay about waffles');
  assert.equal(back[1].value, 'line one\nline two', 'a newline survives, which is the difference between a note and a line');
  assert.equal(back[2].value, '3', 'and the one nobody touched comes back as it was drawn');
  assert.equal(back[3].value, '85');
  assert.equal(back[4].checked, true);
  assert.equal(back[5].value, 'b');
  assert.deepEqual([...back[6].selectedOptions].map(o => o.value), ['g', 'b'], 'and a multi-select keeps the set it had');
});

test('a tool that keeps its truth in a closure is told, so its screen and its state agree', () => {
  // This is the case the whole design turns on. Half the tools in the kitchen read the
  // DOM when a button is pressed and would be fine with a silent restore; the other half
  // hold the value in a variable and treat the DOM as a rendering of it, and for those a
  // restore that does not fire an event leaves the tool believing something else.
  const root = tool(field('Tempo', '<input type="number" value="120">'));
  const input = root.querySelector('input');
  let state = Number(input.value);
  input.addEventListener('input', () => { state = Number(input.value); });
  input.addEventListener('change', () => { state = Number(input.value); });
  typed(input, '96');
  saveToolFields('tempo-tool', root);
  assert.equal(state, 96, 'the closure followed the typing');

  root.remove();
  const fresh = tool(field('Tempo', '<input type="number" value="120">'));
  let freshState = 120;
  const freshInput = fresh.querySelector('input');
  freshInput.addEventListener('input', () => { freshState = Number(freshInput.value); });
  restoreToolFields('tempo-tool', fresh);
  assert.equal(freshInput.value, '96', 'the screen says 96');
  assert.equal(freshState, 96, 'and so does the tool, because the restore fired the event a hand would have');
});

test('both events fire, in document order, and only for a field that moved', () => {
  const panel = field('One', '<input type="text" value="a">') +
    field('Two', '<input type="text" value="b">') +
    field('Already on', '<input type="checkbox" checked>') +
    field('Still off', '<input type="checkbox">');
  const root = tool(panel);
  const inputs = [...root.querySelectorAll('input')];
  typed(inputs[0], 'changed');
  inputs[3].checked = true;
  saveToolFields('order-tool', root);

  root.remove();
  const fresh = tool(panel);
  const seen = [];
  const names = ['one', 'two', 'already-on', 'still-off'];
  [...fresh.querySelectorAll('input')].forEach((el, i) => {
    for (const type of ['input', 'change']) el.addEventListener(type, () => seen.push(`${names[i]}:${type}`));
  });
  const result = restoreToolFields('order-tool', fresh);
  assert.deepEqual(seen, ['one:input', 'one:change', 'still-off:input', 'still-off:change'],
    'the two that moved get both events, in document order, and the two that did not get none');
  assert.equal(result.restored, 2);
  assert.equal(result.unchanged, 2, 'a checkbox that was already on is not an event anybody needs');
});

test('every value is written before any event fires, so a handler cannot strand the fields after it', () => {
  const root = tool(field('First', '<input type="text">') + field('Last', '<input type="text">'));
  const [first, last] = root.querySelectorAll('input');
  typed(first, 'one'); typed(last, 'two');
  saveToolFields('passes-tool', root);

  root.remove();
  const fresh = tool(field('First', '<input type="text">') + field('Last', '<input type="text">'));
  const [freshFirst, freshLast] = fresh.querySelectorAll('input');
  let lastSeenFromFirstHandler = null;
  freshFirst.addEventListener('input', () => { lastSeenFromFirstHandler = freshLast.value; });
  restoreToolFields('passes-tool', fresh);
  assert.equal(lastSeenFromFirstHandler, 'two',
    'when the first field announces itself, the last one is already right — a panel that redraws itself from a handler cannot lose the fields that come after it');
});

/* ---------------------------------- the keys ------------------------------------- */

test('the label is the key, so a field survives being moved around its own panel', () => {
  const root = tool(field('Title', '<input type="text">') + field('Author', '<input type="text">'));
  typed(root.querySelectorAll('input')[0], 'Waffles');
  typed(root.querySelectorAll('input')[1], 'Somebody');
  const { fields } = captureFields(root);
  assert.deepEqual(Object.keys(fields).sort(), ['label:Author', 'label:Title'],
    'named for what is written beside it, which no index is');

  // The same two fields, in the other order, with a third inserted above them: an
  // index-based key would put the title in the author's box and be wrong twice.
  root.remove();
  const rebuilt = tool(field('New', '<input type="text">') + field('Author', '<input type="text">') + field('Title', '<input type="text">'));
  restoreFields(rebuilt, fields);
  const back = [...rebuilt.querySelectorAll('input')].map(el => el.value);
  assert.deepEqual(back, ['', 'Somebody', 'Waffles'], 'each value lands in the field it was written in');
});

test('an id or a name wins, and two fields sharing a label are told apart by order', () => {
  const root = tool(
    '<input id="named-one" type="text">' +
    '<input name="named-two" type="text">' +
    field('Colour', '<input type="text">') + field('Colour', '<input type="text">')
  );
  const keys = fieldsOf(root).map(f => f.key);
  assert.deepEqual(keys, ['id:named-one', 'name:named-two', 'label:Colour', 'label:Colour#2'],
    'the most specific name available, and a second one gets a number rather than overwriting the first');
  assert.equal(fieldKey(root.querySelector('#named-one'), root), 'id:named-one');
  const aria = tool('<input type="text" aria-label="Readable name">');
  assert.equal(fieldKey(aria.querySelector('input'), aria), 'label:Readable name',
    'a field labelled for a screen reader is labelled for this too');
});

test('a field with no label at all is remembered by where it sits', () => {
  const root = tool('<div><div><input type="text"></div></div>');
  const key = fieldsOf(root)[0].key;
  assert.match(key, /^path:div\[0\]\/div\[0\]\/input\[0\]$/, `a path from the tool root, not the page: ${key}`);
  typed(root.querySelector('input'), 'kept anyway');
  saveToolFields('path-tool', root);
  root.remove();
  const fresh = tool('<div><div><input type="text"></div></div>');
  restoreToolFields('path-tool', fresh);
  assert.equal(fresh.querySelector('input').value, 'kept anyway', 'last resort, but it still works');
});

/* ------------------------------ what is refused ---------------------------------- */

test('a file, a password and anything marked do-not-keep are never written down', () => {
  const root = tool(
    '<input type="file">' +
    '<input type="password" value="hunter2">' +
    '<div data-no-progress>' + field('Search the kitchen', '<input type="text" value="waffle">') + '</div>' +
    field('Keep me', '<input type="text" data-no-progress value="nope">') +
    field('And me', '<input type="text" value="yes">')
  );
  const { fields } = captureFields(root);
  assert.deepEqual(Object.keys(fields), ['label:And me'], 'one field out of five');
  assert.equal(fields['label:And me'].v, 'yes');

  saveToolFields('refuse-tool', root);
  const stored = window.localStorage.getItem(progressKey('refuse-tool')) || '';
  assert.ok(stored.length > 0, 'something was written');
  assert.ok(!stored.includes('hunter2'), 'a password is not written to disk in a browser anybody can open');
  assert.ok(!stored.includes('waffle'), 'and a search box does not come back with last Tuesday in it');
  assert.ok(!stored.includes('nope'), 'nor does a field that asked not to be kept');
});

test('a field that changed its kind is skipped rather than filled with something it cannot hold', () => {
  const root = tool(field('Option', '<input type="text">'));
  typed(root.querySelector('input'), 'a paragraph');
  saveToolFields('kind-tool', root);

  root.remove();
  // The tool now draws that label as a checkbox. Writing "a paragraph" into it would
  // either throw or silently mean something else; the count says it was refused.
  const fresh = tool(field('Option', '<input type="checkbox">'));
  const result = restoreFields(fresh, readRecord('kind-tool').fields);
  assert.equal(result.mismatched, 1, 'refused, and counted');
  assert.equal(result.restored, 0);
  assert.equal(fresh.querySelector('input').checked, false, 'the tool keeps its own default');
});

test('a select that no longer offers the saved choice keeps its own', () => {
  const root = tool(field('Mode', '<select><option value="a">A</option><option value="b">B</option></select>'));
  root.querySelector('select').value = 'b';
  saveToolFields('select-tool', root);
  root.remove();

  const fresh = tool(field('Mode', '<select><option value="a">A</option><option value="c">C</option></select>'));
  restoreToolFields('select-tool', fresh);
  assert.equal(fresh.querySelector('select').value, 'a',
    'the option is gone, so the tool decides — a blank select is a control that looks broken');
});

test('one enormous field is left out rather than saving half of it', () => {
  const root = tool(field('Essay', '<textarea></textarea>') + field('Title', '<input type="text">'));
  const [essay, title] = root.querySelectorAll('textarea, input');
  essay.value = 'x'.repeat(MAX_FIELD_CHARS + 1);
  typed(title, 'still worth keeping');
  const saved = saveToolFields('big-tool', root);
  assert.equal(saved.ok, true, 'the rest of the panel still saved');
  assert.deepEqual(saved.tooBig, ['label:Essay'], 'and the one that would not fit is named');
  assert.equal(saved.count, 1);
  assert.equal(readRecord('big-tool').tooBig.length, 1, 'the record says so too, so a tool could tell somebody');

  root.remove();
  const fresh = tool(field('Essay', '<textarea></textarea>') + field('Title', '<input type="text">'));
  restoreToolFields('big-tool', fresh);
  assert.equal(fresh.querySelector('textarea').value, '', 'a truncated essay would look like the work was kept');
  assert.equal(fresh.querySelector('input').value, 'still worth keeping');
});

/* --------------------------------- the record ------------------------------------ */

test('the deep half and the fields half share one key without overwriting each other', () => {
  const root = tool(field('Title', '<input type="text">'));
  typed(root.querySelector('input'), 'kept');
  saveToolFields('shared-tool', root);
  saveToolDeep('shared-tool', { grid: [[1, 0], [0, 1]], bpm: 96 });

  const record = readRecord('shared-tool');
  assert.deepEqual(Object.keys(record).sort(), ['deep', 'fields', 'savedAt', 'tooBig', 'v'],
    'one record with both halves in it');
  assert.equal(record.v, PROGRESS_VERSION);
  assert.deepEqual(record.deep, { grid: [[1, 0], [0, 1]], bpm: 96 });
  assert.equal(record.fields['label:Title'].v, 'kept');

  // And the other way round: a tool saving its deep state must not lose the fields.
  typed(root.querySelector('input'), 'kept and edited');
  saveToolFields('shared-tool', root);
  assert.deepEqual(readToolDeep('shared-tool').grid, [[1, 0], [0, 1]],
    'a save from either side keeps what the other side wrote');
  assert.equal(readRecord('shared-tool').fields['label:Title'].v, 'kept and edited');
});

test('a record from another version, or that is not JSON, is treated as nothing kept', () => {
  window.localStorage.setItem(progressKey('old-tool'), JSON.stringify({ v: 99, fields: { 'label:X': { v: 'stale', t: 'text' } } }));
  assert.equal(readRecord('old-tool'), null, 'a shape this file does not recognise is a shape it would write over');
  assert.equal(restoreToolFields('old-tool', tool(field('X', '<input type="text">'))), null, 'and nothing is restored from it');

  window.localStorage.setItem(progressKey('junk-tool'), '{not json');
  assert.equal(readRecord('junk-tool'), null);
  window.localStorage.setItem(progressKey('array-tool'), '[1,2,3]');
  assert.equal(readRecord('array-tool'), null, 'nor from a JSON array, which parses fine and is not a record');
  assert.equal(readRecord('never-saved'), null);
});

test('storage that refuses is reported in words rather than thrown at the kitchen', () => {
  const quota = hostileStorage();
  const root = tool(field('Title', '<input type="text">'));
  typed(root.querySelector('input'), 'x'.repeat(10));

  const normal = saveToolFields('refuses-tool', root, quota);
  assert.equal(normal.ok, true, 'an ordinary save works');

  // The store refuses any key with "quota" in it, so a tool id carrying the word stands
  // in for a browser whose storage is full. The refusal has to come from inside the
  // layer, which is the only place it can be caught and turned into words.
  const forced = writeRecord('quota-full', { fields: {} }, quota);
  assert.deepEqual({ ok: forced.ok, reason: forced.reason }, { ok: false, reason: 'quota' });

  const huge = writeRecord('huge-tool', { deep: 'y'.repeat(MAX_RECORD_CHARS + 10) }, quota);
  assert.deepEqual({ ok: huge.ok, reason: huge.reason }, { ok: false, reason: 'too-big' },
    'over the ceiling is refused before it is attempted');
  assert.ok(huge.chars > MAX_RECORD_CHARS, 'and says how big it was');

  assert.equal(writeRecord('', { fields: {} }, quota).reason, 'no-id');
  assert.equal(saveToolFields('no-root-tool', null, quota).reason, 'no-root');
});

test('what has been kept can be listed and cleared', () => {
  window.localStorage.setItem('bite-muted', '0');
  window.localStorage.setItem('bite-recent', '[]');
  saveToolFields('one-tool', tool(field('A', '<input type="text">')));
  saveToolFields('two-tool', tool(field('A', '<input type="text">')));
  assert.deepEqual(listToolProgress().sort(), ['one-tool', 'two-tool'],
    'only the keys this layer wrote, so clearing it cannot take the kitchen’s own settings with it');
  assert.equal(progressKey('one-tool'), PROGRESS_PREFIX + 'one-tool');

  assert.equal(clearToolProgress('one-tool'), true);
  assert.deepEqual(listToolProgress(), ['two-tool']);
  assert.equal(clearToolProgress('never-there'), true, 'and clearing what is not there is not an error');
});

/* -------------------------------- the attachment --------------------------------- */

test('attaching puts the tool back, then watches, and saves once for a burst of typing', () => {
  const root = tool(field('Title', '<input type="text">') + field('Notes', '<textarea></textarea>'));
  typed(root.querySelector('input'), 'first draft');
  saveToolFields('draft-tool', root);
  root.remove();

  const fresh = tool(field('Title', '<input type="text">') + field('Notes', '<textarea></textarea>'));
  const clock = rig();
  const handle = attachToolProgress('draft-tool', fresh, clock);
  assert.equal(fresh.querySelector('input').value, 'first draft', 'it came back on the way in');
  assert.equal(handle.restored.restored, 1);
  assert.equal(clock.waiting(), 0, 'and putting a tool back is not counted as editing it');
  assert.equal(readRecord('draft-tool').fields['label:Notes'].v, '', 'no save was written during the restore');

  const [title, notes] = fresh.querySelectorAll('input, textarea');
  typed(title, 'second'); typed(title, 'second draft'); typed(notes, 'a note');
  assert.equal(clock.waiting(), 1, 'three edits, one save waiting');
  assert.equal(clock.delays.at(-1), SAVE_DEBOUNCE, `debounced by ${SAVE_DEBOUNCE}ms, which is longer than a burst and shorter than a click away`);
  assert.equal(readRecord('draft-tool').fields['label:Title'].v, 'first draft', 'nothing written yet');

  clock.fire();
  const record = readRecord('draft-tool');
  assert.equal(record.fields['label:Title'].v, 'second draft');
  assert.equal(record.fields['label:Notes'].v, 'a note');
  assert.equal(clock.waiting(), 0, 'and the timer is gone once it has run');

  handle.detach();
  typed(title, 'third draft');
  assert.equal(clock.waiting(), 0, 'a detached layer is not listening any more');
  assert.equal(readRecord('draft-tool').fields['label:Title'].v, 'second draft');
});

test('detaching saves what is on screen, which is the whole reason it exists', () => {
  const root = tool(field('Title', '<input type="text">'));
  const clock = rig();
  const handle = attachToolProgress('leaving-tool', root, clock);
  typed(root.querySelector('input'), 'typed and then clicked away');
  assert.equal(clock.waiting(), 1);
  const result = handle.detach();
  assert.equal(result.ok, true);
  assert.equal(clock.waiting(), 0, 'the waiting save is folded into the detach rather than left to fire at nothing');
  assert.equal(readRecord('leaving-tool').fields['label:Title'].v, 'typed and then clicked away');
});

test('flushing saves without stopping, and the timer and the store are both replaceable', () => {
  const writes = [];
  const store = {
    length: 0, key: () => null,
    getItem: () => null,
    setItem: (k, v) => writes.push(k),
    removeItem: () => {}
  };
  const root = tool(field('Title', '<input type="text">'));
  const clock = rig();
  const handle = attachToolProgress('flush-tool', root, { ...clock, storage: store });
  typed(root.querySelector('input'), 'a');
  handle.flush();
  assert.deepEqual(writes, [progressKey('flush-tool')], 'a flush writes under the tool’s own key');
  typed(root.querySelector('input'), 'b');
  assert.equal(clock.waiting(), 1, 'and it is still watching afterwards');
  handle.detach();
  assert.equal(writes.length, 2, 'detaching wrote once more, and stopped there');
  assert.equal(clock.waiting(), 0);
});

test('a tool with no host, or no id, is not an error', () => {
  assert.equal(attachToolProgress(null, tool('<input>')), null);
  assert.equal(attachToolProgress('x', null), null);
  assert.equal(saveToolFields('x', null).reason, 'no-root');
  const empty = tool('<p>no fields at all</p>');
  assert.deepEqual(captureFields(empty).fields, {}, 'a panel with nothing to keep keeps nothing, quietly');
  assert.equal(saveToolFields('empty-tool', empty).ok, true);
});

/* ------------------------------ the kitchen’s wiring ------------------------------ */

test('one hook covers every utility, and it is the one that already covers every mount', () => {
  assert.equal((appSrc.match(/attachToolProgress\(/g) || []).length, 1,
    'attached in exactly one place: openTool, which every non-game utility goes through');
  assert.match(appSrc, /import \{ attachToolProgress \} from '\.\/tool-progress\.js';/);
  const attach = appSrc.indexOf('toolProgress = attachToolProgress(id, rootEl);');
  const mount = appSrc.indexOf('const result = traceToolMount({', appSrc.indexOf('function openTool(id) {'));
  assert.ok(attach > mount, 'after the mount, because there is nothing to write a value into until the tool has drawn its fields');
  assert.match(appSrc, /if \(result\) toolProgress = attachToolProgress/,
    'and only when the tool opened, so a window saying "could not be opened" does not start keeping notes');
});

test('leaving a utility keeps it before the DOM that holds it is replaced', () => {
  assert.equal((appSrc.match(/closeActiveTool\(\);/g) || []).length, 4,
    'the four places that tear a tool down \u2014 home, a collection, the next utility and a route \u2014 all go through one function. There were five while the Utility Studio had an opener of its own, and the studio went in 1.4.7.');
  assert.ok(!/^\s*toolCleanup\?\.\(\);$/m.test(appSrc.replace(/function closeActiveTool\(\) \{[\s\S]*?\n\}/, '')),
    'and no site is left calling the cleanup directly, which would save nothing');

  const body = appSrc.slice(appSrc.indexOf('function closeActiveTool() {'));
  const inside = body.slice(0, body.indexOf('\n}'));
  assert.ok(inside.indexOf('toolProgress?.detach()') < inside.indexOf('toolCleanup?.()'),
    'the save runs before the teardown, so a tool that clears its own panel on the way out cannot take the work with it');
  assert.match(inside, /try \{ toolProgress\?\.detach\(\); \} catch/,
    'and a save that throws still lets the utility close');

  const openAt = appSrc.indexOf('function openTool(id) {');
  const closeInOpen = appSrc.indexOf('closeActiveTool();', openAt);
  const render = appSrc.indexOf("$('#main').innerHTML = `", openAt);
  assert.ok(closeInOpen > openAt && closeInOpen < render,
    'opening the next utility keeps the last one while its fields still exist');
});

test('closing the tab is covered too, because it does not go through the kitchen', () => {
  assert.match(appSrc, /window\.addEventListener\('pagehide', \(\) => \{\s*\n\s*try \{ toolProgress\?\.flush\(\); \} catch \{\}\s*\n\}\);/,
    'a flush on pagehide');
  assert.ok(!appSrc.includes("addEventListener('beforeunload'"),
    'and not beforeunload, which a page going into the back/forward cache on a phone never fires');
});

test('the games are left to their own keys, on purpose', () => {
  assert.match(appSrc, /import \{ mountGames \} from '\.\/games\.js';/, 'games still mount through their own path');
  const cupboard = appSrc.indexOf("if (id === 'games') {");
  assert.ok(cupboard > -1, 'and the kitchen still branches to it');
  assert.ok(!appSrc.slice(cupboard, cupboard + 3000).includes('attachToolProgress'),
    'a vendored game in a document of its own is not a utility, and the ones that keep anything already keep a high score under a key of their own');
  assert.ok(!fs.readFileSync('games.js', 'utf8').includes('tool-progress'),
    'nothing in the arcade reaches for this layer either');
});
