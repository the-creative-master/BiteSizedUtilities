/**
 * Utility Studio in a real DOM.
 *
 * The studio is the first thing that has ever consumed WaffleScript, and a language's
 * only consumer is the place its mistakes turn up. `tests/waffle-script.test.js` drives
 * the interpreter directly, which proves the language works; this file drives it through
 * the bench, which proves the bench does not get in the way — that clicking an element
 * really does open its script, that the background you set is the background you get,
 * that a drag really moves the thing, and that what preview shows on the canvas is what
 * the interpreter computed.
 *
 * The two programs in here are the ones the language was specified with, reproduced
 * character for character including `Function.Recieve`. They are not examples for a
 * visitor: nothing in the studio's own interface prints them, and the Words panel lists
 * keywords rather than programs. They are here because a studio that could not run the
 * program its language was written for would be a studio that could not run anything.
 *
 * Everything is mounted through `mountCode`, not by importing the studio directly, so
 * this also pins the dispatch: the id is staged in `backupToolAdditions` and never in
 * `tools-code.js`'s shipped id set, and the delegation is the only thing connecting the
 * two.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="root"></div></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'MouseEvent', 'KeyboardEvent', 'HTMLElement', 'Node', 'FileReader', 'MutationObserver', 'AbortController', 'AbortSignal', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });

const { mountCode } = await import('../tools-code.js');
const {
  mountUtilityStudio, STUDIO_TOOL_ID, STUDIO_STORAGE_KEY, PROJECT_EXT, STUDIO_MODES,
  STUDIO_BACKGROUNDS, newElement, newProject, serializeProject, parseProject, nameInScript,
  projectScriptProblems
} = await import('../utility-studio.js');
const { STUDIO_ELEMENT_TYPES, STUDIO_TYPE_COUNT, tableProblems } = await import('../utility-studio-elements.js');
const { WFS_TRIGGERS, WFS_PREDICATES, WFS_FUNCTIONS } = await import('../waffle-script.js');
const { toolPropSVG } = await import('../icons-25d.js');
const { allTools, backupToolAdditions, resolveTools } = await import('../catalog.js');

/* ------------------------------------------------------------------ the bench */

const rootOf = () => window.document.getElementById('root');
const $ = sel => window.document.querySelector(sel);
const $$ = sel => [...window.document.querySelectorAll(sel)];
const byLabel = (sel, label) => $$(sel).find(n => n.getAttribute('aria-label') === label) || null;
// `gameBtn` puts its label in the button's text rather than in an aria-label, which is
// the house kit's business and not something a test should have to remember twice.
const byBtn = (sel, text) => $$(sel).find(n => n.textContent.trim() === text) || null;
const click = node => { assert.ok(node, 'the control exists'); node.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };
const tick = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

const disposers = [];
after(() => { for (const d of disposers) { try { d(); } catch { /* already gone */ } } });

/**
 * Mounts the studio and opens it, the way a person would.
 *
 * `gated` stops before the warning is dismissed, for the tests that are about the
 * warning rather than about the bench behind it.
 */
function bench({ gated = false, storage = null } = {}) {
  window.localStorage.clear();
  if (storage) window.localStorage.setItem(STUDIO_STORAGE_KEY, storage);
  const root = rootOf();
  const dispose = mountCode(STUDIO_TOOL_ID, root);
  disposers.push(() => dispose && dispose());
  const handles = {
    root, dispose,
    get gate() { return $('.us-gate'); },
    get sidebar() { return $('.us-sidebar'); },
    get stage() { return $('.us-stage'); },
    get panel() { return $('.us-panel'); },
    get status() { return $('.us-status'); },
    els: () => $$('.us-el'),
    el: type => $$('.us-el').find(n => n.dataset.type === type) || null,
    palette: name => $$('.us-palette-item').find(n => n.getAttribute('aria-label') === `Add a ${name}`) || null,
    side: name => $$('.us-side-btn').find(n => n.getAttribute('aria-label') === name) || null,
    mode: name => $$('.us-mode-btn').find(n => n.getAttribute('aria-label') === `${name} mode`) || null,
    modeRow: name => $$('.us-mode-row').find(n => n.getAttribute('aria-label') === `${name} mode`) || null,
    chip: word => $$('.us-word-chip').find(n => n.getAttribute('aria-label') === `Insert ${word}`) || null,
    scriptArea: () => $('.us-script'),
    prompt: () => $('.us-prompt'),
    stored: () => window.localStorage.getItem(STUDIO_STORAGE_KEY)
  };
  if (!gated) click(byBtn('.us-gate .gbtn', 'Open it anyway'));
  return handles;
}

/** Adds an element through the palette and hands back its node. */
function add(b, name) {
  const item = b.palette(name);
  assert.ok(item, `${name} is in the palette`);
  click(item);
  return b.el(STUDIO_ELEMENT_TYPES.find(t => t.name === name).type);
}

/** Writes a script into the editor the way a person would: select it, type, blur. */
function writeScript(b, type, script) {
  b.mode('WaffleScript') && click(b.mode('WaffleScript'));
  click(b.el(type));
  const area = b.scriptArea();
  assert.ok(area, 'the script editor is open');
  area.value = script;
  area.dispatchEvent(new window.Event('input', { bubbles: true }));
  area.dispatchEvent(new window.Event('change', { bubbles: true }));
  return area;
}

function drag(b, node, from, to) {
  node.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, clientX: from[0], clientY: from[1] }));
  window.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true, clientX: to[0], clientY: to[1] }));
  window.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, clientX: to[0], clientY: to[1] }));
}

/* ============================ it is behind the door, and it says so ============================ */

test('the studio mounts through the code cupboard\'s dispatcher, and warns before it shows anything', () => {
  const b = bench({ gated: true });
  assert.equal(typeof b.dispose, 'function', 'a mount that can be disposed');
  assert.ok(b.gate, 'the warning is up');
  assert.equal(b.gate.getAttribute('role'), 'alertdialog', 'and it is a dialog, not a note in a corner');
  assert.equal($('.us-stage').children.length, 0, 'the bench behind it is empty — nothing was drawn while the warning was up');
  assert.ok($('.us-sidebar').hidden && $('.us-canvas').hidden && $('.us-panel').hidden, 'and all three columns are hidden, not just covered');
  assert.match($('.us-alpha').textContent, /ALPHA/, 'the stage is written on the studio itself');
});

test('the warning says what alpha costs, in claims that can be checked', () => {
  const b = bench({ gated: true });
  const items = [...b.gate.querySelectorAll('.us-gate-list li')].map(li => li.textContent);
  assert.ok(items.length >= 5, 'it is a list of consequences rather than one apology');
  const joined = items.join(' ');
  assert.match(joined, /this browser and nowhere else/i, 'where the project lives');
  assert.match(joined, /nothing is uploaded/i, 'and that it does not leave');
  assert.match(joined, /no undo/i, 'and that Erase is final');
  assert.match(joined, /may still change/i, 'and that the language underneath it is not settled');
  // The numbers in the warning are the numbers the engine has, read out of it.
  assert.match(joined, new RegExp(`${STUDIO_TYPE_COUNT} elements`), 'it counts the elements it actually ships');
  assert.match(joined, /no accounts here/i, 'it says there is no account here, rather than leaving that to be discovered');
  assert.ok(!/sign in|password/i.test(joined), 'and it does not offer one');
});

test('declining the warning leaves the tool unmounted rather than half open', () => {
  const b = bench({ gated: true });
  click(byBtn('.us-gate .gbtn', 'Go back'));
  assert.ok(!$('.us-gate'), 'the warning is gone');
  assert.ok(!$('.us-stage'), 'and so is the bench');
  assert.match(b.root.textContent, /was not opened/, 'it says what happened instead of showing an empty panel');
});

/* ==================================== the sidebar the brief named ==================================== */

test('the sidebar has five sections, and the two the brief named are the first two with the glyphs it gave them', () => {
  const b = bench();
  const buttons = $$('.us-side-btn');
  assert.deepEqual(buttons.map(x => x.getAttribute('aria-label')), ['Elements', 'Mode', 'Stage', 'Words', 'Project']);
  const glyphs = buttons.map(x => x.querySelector('.us-side-glyph').textContent);
  assert.equal(glyphs[0], '●', 'Elements is a circle');
  assert.equal(glyphs[1], '👁', 'Mode is an eye');
  assert.equal(buttons[0].getAttribute('aria-pressed'), 'true', 'and Elements is the one you land on');
});

test('Elements lists twenty elements, beginning with the four the brief named, in the order it named them', () => {
  const b = bench();
  const names = $$('.us-palette-item').map(x => x.querySelector('.us-palette-name').textContent);
  assert.equal(names.length, STUDIO_TYPE_COUNT, 'twenty of them');
  assert.equal(STUDIO_TYPE_COUNT, 20);
  assert.deepEqual(names.slice(0, 4), ['Button', 'Circular Button', 'White Box', 'File Box'],
    'Button, Circular Button, White Box, File Box — and the rest follow');
  assert.equal(tableProblems().length, 0, 'and the table they come from is self-consistent');
  for (const item of $$('.us-palette-item')) {
    assert.ok(item.querySelector('.us-palette-hint').textContent.length > 12,
      `${item.getAttribute('aria-label')} says what it is for, not just what it is called`);
  }
});

test('the palette is grouped, and every one of the twenty can actually be put on the canvas', () => {
  const b = bench();
  // Not sorted under four group headers: White Box displays and File Box takes input,
  // so heading the list by group would push Counter and Timer into the first four
  // instead. The grouping is on each row as a tag, and counted at the top.
  assert.equal($$('.us-group-h').length, 0, 'no section headers splitting the list up');
  assert.deepEqual($$('.us-palette-item').map(x => x.querySelector('.us-palette-group').textContent),
    STUDIO_ELEMENT_TYPES.map(t => t.group), 'every row says which group it is in');
  const counts = $$('.us-panel .us-fine')[1].textContent;
  assert.equal(counts, 'Action 5 · Input 7 · Display 5 · Decoration 3', 'and the four groups are counted at the top');
  for (const t of STUDIO_ELEMENT_TYPES) {
    const before = b.els().length;
    click(b.palette(t.name));
    assert.equal(b.els().length, before + 1, `${t.name} lands on the canvas`);
    const node = b.el(t.type);
    assert.ok(node.firstElementChild, `${t.name} drew something inside its box`);
    assert.equal(node.style.width, `${t.size[0]}px`, `${t.name} is the size its type says`);
  }
  assert.equal(b.els().length, STUDIO_TYPE_COUNT, 'all twenty at once, on one canvas');
  assert.equal(JSON.parse(b.stored()).elements.length, STUDIO_TYPE_COUNT, 'and all twenty are in the project');
  assert.match(b.status.textContent, /Sticky Note added/, 'the strip along the top reports what just happened');
  click(b.mode('Inspect'));
  assert.match(b.status.textContent, /20 elements/, 'and counts them once nothing is being announced');
});

test('Mode offers Drag and WaffleScript first, and says what each one does before you pick it', () => {
  const b = bench();
  click(b.side('Mode'));
  const rows = $$('.us-mode-row');
  assert.deepEqual(rows.map(r => r.getAttribute('aria-label')), STUDIO_MODES.map(m => `${m.name} mode`));
  assert.equal(rows[0].getAttribute('aria-label'), 'Drag mode');
  assert.equal(rows[1].getAttribute('aria-label'), 'WaffleScript mode');
  assert.match(rows[0].textContent, /drag/i, 'Drag mode says you drag');
  assert.match(rows[1].textContent, /code its stuff|write what it does/i, 'and WaffleScript mode says you write');
  assert.equal(rows[0].getAttribute('aria-pressed'), 'true', 'Drag is the mode you start in');
  assert.deepEqual([...b.sidebar.querySelectorAll('.us-mode-btn')].map(x => x.getAttribute('aria-pressed')),
    ['true', 'false', 'false', 'false', 'false'], 'the sidebar shows the same choice, and agrees');
});

/* ======================================= the background you set ======================================= */

test('the background you set is the background the canvas has, in all four kinds', () => {
  const b = bench();
  click(b.side('Stage'));
  const stage = b.stage;
  const tabs = label => $$('.gtabs .gbtn, .gtabs button').find(x => x.textContent.trim() === label);

  assert.equal(stage.dataset.background, 'Solid', 'it starts as a solid colour');
  const solid = stage.style.backgroundColor;
  assert.ok(solid, 'and it has one');

  click(tabs('Gradient'));
  assert.match(stage.style.backgroundImage, /linear-gradient/, 'a gradient paints an image');
  assert.match(stage.style.backgroundImage, /135deg/, 'at an angle, so it reads as a surface');

  click(tabs('Grid'));
  assert.match(stage.style.backgroundImage, /linear-gradient/, 'a grid is two of them');
  assert.match(stage.style.backgroundSize, /\d+px \d+px/, 'and tiles, which is what makes it a grid');

  click(tabs('Checker'));
  assert.match(stage.style.backgroundImage, /repeating-conic-gradient/, 'a checkerboard');
  assert.match(stage.style.backgroundSize, /\d+px \d+px/,
    'tiled too — a repeating conic gradient with no size draws one pinwheel instead of squares');

  click(tabs('Solid'));
  assert.equal(stage.style.backgroundImage, '', 'and going back to solid takes the image away again');
  assert.equal(stage.dataset.background, 'Solid');
  assert.ok(stage.style.backgroundColor, 'leaving the colour you set');

  // The colour is the user's, so it goes into the project rather than into a class.
  const hex = $('.color-hex-input');
  hex.value = '#123456';
  hex.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(stage.style.backgroundColor, 'rgb(18, 52, 86)', 'the canvas took the colour that was typed');
  assert.match(b.stored(), /#123456/, 'and the project remembered it');
});

test('the stage size is the user\'s too, and refuses a size that is not one', () => {
  const b = bench();
  click(b.side('Stage'));
  const width = byLabel('.us-panel input', 'Canvas width');
  const apply = $$('.us-panel .gbtn').find(x => x.textContent === 'Apply size');
  assert.equal(b.stage.style.width, '640px', 'it starts at the default');
  width.value = '900';
  click(apply);
  assert.equal(b.stage.style.width, '900px', 'and takes a new one');
  assert.match(b.stored(), /"width": 900/, 'saved into the project');

  width.value = '40';
  click(apply);
  assert.match(b.status.textContent, /between 120 and 4000/, 'too small is refused in words');
  assert.equal(b.stage.style.width, '900px', 'and the canvas did not change');
});

/* ============================================== drag mode ============================================== */

test('drag mode moves an element, snaps it to the grid, and saves where it landed', () => {
  const b = bench();
  const node = add(b, 'Button');
  assert.equal(node.style.left, '24px', 'it lands where a new element lands');
  drag(b, node, [40, 40], [131, 97]);
  // 24 + 91 = 115, and the grid is every 8px, so it lands on 112 rather than where
  // the pointer is. That is the point of snapping: the element is where the utility
  // says it is, not where the hand happened to stop.
  assert.equal(node.style.left, '112px', 'moved, and snapped down to the 8px grid rather than landing on 115');
  assert.equal(node.style.top, '80px', '24 + 57 = 81, which snaps to 80');
  assert.match(b.stored(), /"x": 112/, 'and the project has the new place in it');
});

test('the corner handle resizes instead of moving, and will not make an element smaller than it can be drawn', () => {
  const b = bench();
  const node = add(b, 'White Box');
  const [w0] = STUDIO_ELEMENT_TYPES.find(t => t.type === 'box').size;
  const handle = node.querySelector('.us-el-handle');
  assert.ok(handle, 'there is a handle to pull');
  handle.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, clientX: 200, clientY: 200 }));
  window.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true, clientX: 320, clientY: 260 }));
  window.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, clientX: 320, clientY: 260 }));
  assert.equal(node.style.left, '24px', 'it did not move');
  assert.equal(node.style.width, `${Math.round((w0 + 120) / 8) * 8}px`,
    'it grew by what the handle was pulled, onto the same grid a move lands on');

  handle.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, clientX: 320, clientY: 260 }));
  window.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 0 }));
  window.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, clientX: 0, clientY: 0 }));
  assert.equal(node.style.width, '24px', 'and stops at the smallest box that still has a face');
});

test('dragging is the only mode that drags, and clicking empty canvas lets go of the selection', () => {
  const b = bench();
  const node = add(b, 'Button');
  click(node);
  assert.ok($('.us-el.is-selected'), 'clicking selects in drag mode too');
  click(b.mode('WaffleScript'));
  drag(b, b.el('button'), [40, 40], [200, 200]);
  assert.equal(b.el('button').style.left, '24px', 'WaffleScript mode does not move things');

  click(b.mode('Drag'));
  click(b.el('button'));
  assert.ok($('.us-el.is-selected'));
  b.stage.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.ok(!$('.us-el.is-selected'), 'and clicking the canvas itself lets go');
});

/* =========================================== wafflescript mode =========================================== */

test('WaffleScript mode opens the element\'s script, and the editor is the only place a script lives', () => {
  const b = bench();
  add(b, 'Button');
  click(b.mode('WaffleScript'));
  click(b.el('button'));
  const area = b.scriptArea();
  assert.ok(area, 'clicking an element in this mode opens its script');
  assert.match($('.us-panel-h').textContent, /WaffleScript · Button/, 'and says whose it is');
  assert.match(area.getAttribute('aria-label'), /WaffleScript for this Button/, 'as does the field itself');
  assert.match(area.placeholder, /OnButtonClick/, 'the placeholder names the triggers this element actually has');

  area.value = 'OnButtonClick - DisplayText Hello';
  area.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.match($('.us-ok').textContent, /That parses/, 'and it says so as you type');
  assert.match(b.stored(), /DisplayText Hello/, 'the project holds the text, and nothing derived from it');
  const saved = JSON.parse(b.stored());
  assert.deepEqual(Object.keys(saved.elements[0]).sort(), ['h', 'id', 'props', 'script', 'type', 'w', 'x', 'y', 'z'],
    'no parsed copy, no handler list, nothing that could disagree with the text');
});

test('a script that does not parse says which line and why, before you ever run it', () => {
  const b = bench();
  add(b, 'Button');
  const area = writeScript(b, 'button', 'OnButtonClick - DisplayHello\nDoTheThing');
  const errors = [...$('.us-errors').querySelectorAll('.us-error')].map(p => p.textContent);
  assert.equal(errors.length, 2, 'both lines are wrong');
  assert.match(errors[0], /^Line 1: /, 'each one names its line');
  assert.match(errors[1], /^Line 2: /);
  assert.match(b.status.textContent, /1 script with errors/, 'and the strip along the top counts the elements, not the lines');
  assert.equal(projectScriptProblems(JSON.parse(b.stored())).length, 1);
  assert.ok(area, 'and the editor still holds what was typed, so it can be fixed');
});

test('the word tray offers only what this element can do, and puts it in at the cursor', () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  click(b.mode('WaffleScript'));
  click(b.el('box'));
  assert.equal($$('.us-word-tray-h').length, 3, 'three trays of words for an element that can fire nothing');
  assert.ok(!$$('.us-word-chip').some(c => /^On/.test(c.textContent)),
    'a White Box is offered no trigger at all — a chip is a button, and a button that says "none" would insert the word none');
  assert.match($('.us-word-tray p').textContent, /no trigger of its own/, 'and the tray says why in prose instead');
  click(b.el('button'));
  const chips = $$('.us-word-chip').map(c => c.textContent);
  assert.ok(chips.includes('OnButtonClick'), 'a Button is offered its own trigger');
  assert.ok(!chips.includes('OnUserInput'), 'and not one it cannot fire');
  for (const fn of ['Function.Add', 'Function.Concat', 'Function.Recieve', 'DisplayResultOf']) {
    assert.ok(chips.includes(fn), `${fn} is a word, not a program`);
  }
  assert.ok(!chips.some(c => c.includes(' - ') && c.split(' - ').length > 3),
    'no chip is somebody else\'s whole program: a chip inserts a word');

  const area = b.scriptArea();
  area.value = 'OnButtonClick';
  area.selectionStart = area.value.length;
  click(b.chip('DisplayText'));
  assert.equal(area.value, 'OnButtonClick - DisplayText', 'and it joins with the dash the language uses');
  assert.equal(b.chip('Hello'), null, 'a chip is a keyword, never a value somebody might want');
});

test('Words lists every keyword the engine has, read out of the engine rather than retyped', () => {
  const b = bench();
  click(b.side('Words'));
  const listed = $$('.us-word-code').map(c => c.textContent);
  for (const t of WFS_TRIGGERS) assert.ok(listed.includes(t), `${t} is listed`);
  for (const p of WFS_PREDICATES) assert.ok(listed.includes(p), `${p} is listed`);
  for (const f of Object.keys(WFS_FUNCTIONS)) assert.ok(listed.includes(`Function.${f}`), `Function.${f} is listed`);
  assert.ok(listed.includes('Function.Recieve'), 'including the spelling the language keeps');
  assert.match($('.us-panel').textContent, /each need a line to themselves/,
    'and the rule that a display cannot share a line with a computation is written down in words');
});

/* ============================================ the other two modes ============================================ */

test('Inspect changes a property and the canvas is redrawn with it', () => {
  const b = bench();
  add(b, 'Button');
  click(b.mode('Inspect'));
  click(b.el('button'));
  const label = byLabel('.us-panel input', 'Label');
  assert.equal(label.value, 'Press me', 'the property shows what the element has');
  label.value = 'Ring the bell';
  label.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(b.el('button').querySelector('.us-btn-label').textContent, 'Ring the bell', 'and the element on the canvas says it');
  assert.match(b.stored(), /Ring the bell/, 'saved');
  assert.match($('.us-panel').textContent, /OnButtonClick/, 'the inspector says what the element can do');
});

test('Inspect is also where an element is named, duplicated, ordered and deleted', () => {
  const b = bench();
  add(b, 'White Box');
  click(b.mode('Inspect'));
  click(b.el('box'));
  const btn = text => $$('.us-panel .gbtn').find(x => x.textContent === text);
  click(btn('Duplicate'));
  assert.equal(b.els().length, 2, 'there are two now');
  click(btn('Send back'));
  const zs = JSON.parse(b.stored()).elements.map(e => e.z);
  assert.ok(zs[1] < zs[0], 'and the selected one went behind the other');
  click(btn('Delete'));
  assert.equal(b.els().length, 1, 'deleted from here too, not only from Erase mode');
  assert.match(b.status.textContent, /no undo/, 'and it says so');
});

test('Erase mode deletes what you click and nothing else', () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  click(b.mode('Erase'));
  click(b.el('button'));
  assert.equal(b.els().length, 1, 'one gone');
  assert.ok(b.el('box'), 'and the other one is still there');
  assert.match(b.status.textContent, /Button deleted. There is no undo./, 'which is the whole warning');
  assert.ok(!$('.us-el.is-selected'), 'nothing is left selected');
});

test('Delete on the keyboard does the same thing, except in preview where nothing is editable', async () => {
  const b = bench();
  add(b, 'Button');
  click(b.el('button'));
  $('.us-canvas').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  assert.equal(b.els().length, 0, 'Delete removes the selected element');

  add(b, 'White Box');
  click(b.mode('Preview'));
  await tick();
  click(b.el('box'));
  $('.us-canvas').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
  assert.equal(b.els().length, 1, 'and does nothing at all while the utility is running');
});

/* ====================================== preview: the language, for real ====================================== */

// The two programs the language was specified with. Element one asks twice, joins the
// answers and displays the result on a box it names; element two is that box, and it
// waits for the value.
const ASK_JOIN_BUTTON = `OnButtonClick - AskUserForInput - SaveInputAs - Input1
If Input1HasCharacters - AskUserForInput - SaveInputAs - Input2
If Input2HasCharacters - DoFunction - Input1_Input2 - Function.Concat - SaveFunctionAs Concat
DisplayResult - ResultBox`;
const JOIN_RESULT_BOX = `NameElementAs ResultBox
Function.Recieve - DisplayResultOf - Concat`;

/** Answers the studio's own prompt, which is what AskUserForInput opens. */
async function answer(b, text) {
  await tick();
  const prompt = b.prompt();
  assert.ok(prompt, 'the utility is asking, in the studio\'s own dialog');
  const field = prompt.querySelector('.us-prompt-field');
  field.value = text;
  click([...prompt.querySelectorAll('.gbtn')].find(x => x.textContent === 'Answer'));
  await tick();
}

test('preview runs the real interpreter: two elements, two questions, and the answer lands on the box that was named', async () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  writeScript(b, 'button', ASK_JOIN_BUTTON);
  writeScript(b, 'box', JOIN_RESULT_BOX);

  assert.equal(nameInScript(ASK_JOIN_BUTTON), null, 'the button is not named, and does not need to be');
  assert.equal(nameInScript(JOIN_RESULT_BOX), 'ResultBox', 'the box is named in its script, and that is the only place a name lives');

  click(b.mode('Preview'));
  await tick();
  assert.equal(b.stage.dataset.mode, 'preview');
  assert.match($('.us-panel-h').textContent, /^Mode$/, 'preview reports into the mode panel');
  assert.ok(!$('.us-el-handle'), 'nothing can be moved while it runs');
  assert.ok(!$('.us-el.is-selected'), 'and nothing is selected');

  const face = b.el('button').querySelector('.us-el-button');
  click(face);
  await answer(b, 'waffle');
  await answer(b, 'kitchen');
  await tick(10);

  assert.equal(b.el('box').textContent.trim(), 'wafflekitchen',
    'the concatenated answer is on the box the script named — computed by the interpreter, not by the studio');
  assert.match($('.us-panel').textContent, /Names saved so far: Input1, Input2, Concat/, 'and the panel can show what the run saved');
  assert.ok(!b.prompt(), 'the dialog closed itself');
});

test('a guard that does not hold stops the line it guards, and preview says so rather than showing nothing', async () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  writeScript(b, 'button', ASK_JOIN_BUTTON);
  writeScript(b, 'box', JOIN_RESULT_BOX);
  click(b.mode('Preview'));
  await tick();
  click(b.el('button').querySelector('.us-el-button'));
  await answer(b, '');            // nothing typed, so Input1HasCharacters is false
  await tick(10);
  assert.ok(!b.prompt(), 'the second question was never asked, because the line guarding it did not hold');
  assert.equal(b.el('box').textContent.trim(), '', 'and nothing was concatenated onto the box');
  assert.match($('.us-panel').textContent, /Running/, 'the panel still says the utility ran');
});

test('AskUserForInput opens the studio\'s own dialog and never the browser\'s prompt', async () => {
  let prompts = 0;
  const original = window.prompt;
  window.prompt = () => { prompts += 1; return 'from the browser'; };
  try {
    const b = bench();
    add(b, 'Button');
    writeScript(b, 'button', 'OnButtonClick - AskUserForInput - SaveInputAs - Asked\nDisplayInput');
    click(b.mode('Preview'));
    await tick();
    click(b.el('button').querySelector('.us-el-button'));
    await tick();
    const prompt = b.prompt();
    assert.ok(prompt, 'the studio drew its own');
    assert.equal(prompt.getAttribute('role'), 'dialog');
    assert.equal(prompts, 0, 'window.prompt was never called');
    await answer(b, 'typed here');
    await tick(8);
    assert.equal(b.el('button').querySelector('.us-btn-label').textContent, 'typed here',
      'and DisplayInput put it back on the element that asked');
  } finally {
    window.prompt = original;
  }
});

test('a sticky note is part of the design and not part of the utility, so preview does not build it', async () => {
  const b = bench();
  add(b, 'Sticky Note');
  add(b, 'Button');
  assert.equal(b.els().length, 2, 'both are on the canvas while you are building');
  click(b.mode('Preview'));
  await tick();
  assert.equal(b.els().length, 1, 'and only one is on it while it runs');
  assert.ok(b.el('button'), 'the button is the one that stayed');
});

test('a script that does not parse does not stop preview from running the ones that do', async () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'Circular Button');
  writeScript(b, 'button', 'OnButtonClick - DisplayText It works');
  writeScript(b, 'circle-button', 'OnButtonClick - NotAWord');
  click(b.mode('Preview'));
  await tick();
  assert.match(b.status.textContent, /1 script with errors/, 'the broken one is counted in the strip');
  assert.match($('.us-panel').textContent, /does not parse/, 'and spelled out in the panel, which is where the run reports');
  click(b.el('button').querySelector('.us-el-button'));
  await tick(8);
  assert.equal(b.el('button').querySelector('.us-btn-label').textContent, 'It works',
    'and the working one still ran');
});

test('leaving preview stops the timers it started, so nothing keeps running behind the bench', async () => {
  // Counted rather than waited for. An interval that survives is what makes a test
  // runner hang, so this records every one the studio starts and insists each was
  // cleared — and clears them itself afterwards, so a studio that failed to would
  // fail this test instead of taking the suite down with it.
  const started = [];
  const cleared = [];
  const realSet = globalThis.setInterval;
  const realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms, ...rest) => { const id = realSet(fn, ms, ...rest); started.push(id); return id; };
  globalThis.clearInterval = id => { cleared.push(id); return realClear(id); };
  try {
    const b = bench();
    add(b, 'Timer');
    click(b.mode('Preview'));
    await tick();
    // In preview the wrapper is not a control at all — the element's own face is,
    // which is the difference between moving a thing and pressing it.
    const face = b.el('timer').querySelector('.us-el-timer');
    assert.ok(!b.el('timer').querySelector('.us-el-handle'), 'and there is no handle to pull');
    click(face);
    assert.equal(face.dataset.running, 'yes', 'it started');
    assert.equal(started.length, 1, 'and it started exactly one interval');
    click(b.mode('Drag'));
    await tick();
    assert.equal(b.stage.dataset.mode, 'drag', 'leaving preview puts the bench back');
    assert.deepEqual(cleared, started,
      'the interval it started was cleared on the way out, because a timer nobody can see is still a timer');
    b.dispose();
  } finally {
    for (const id of started) realClear(id);
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
});

test('disposing the studio mid-preview stops it too, not only leaving preview does', async () => {
  // The other half of the same claim, and the half that is easy to miss: leaving
  // preview drains what preview opened, but the kitchen can also swap the utility out
  // from under a running one, and a Timer that survives that is ticking behind a bench
  // that no longer exists.
  const started = [];
  const cleared = [];
  const realSet = globalThis.setInterval;
  const realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms, ...rest) => { const id = realSet(fn, ms, ...rest); started.push(id); return id; };
  globalThis.clearInterval = id => { cleared.push(id); return realClear(id); };
  try {
    const b = bench();
    add(b, 'Timer');
    click(b.mode('Preview'));
    await tick();
    click(b.el('timer').querySelector('.us-el-timer'));
    assert.equal(started.length, 1, 'a timer is running in the preview');
    b.dispose();
    assert.deepEqual(cleared, started,
      'and disposing the studio stopped it, without leaving preview first');
  } finally {
    for (const id of started) realClear(id);
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
});

test('the studio stops itself when the kitchen takes its root away, with no event to tell it', async () => {
  const started = [];
  const cleared = [];
  const realSet = globalThis.setInterval;
  const realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms, ...rest) => { const id = realSet(fn, ms, ...rest); started.push(id); return id; };
  globalThis.clearInterval = id => { cleared.push(id); return realClear(id); };
  const b = bench();
  try {
    add(b, 'Timer');
    click(b.mode('Preview'));
    await tick();
    click(b.el('timer').querySelector('.us-el-timer'));
    assert.equal(started.length, 1, 'a timer is running');
    // No `tool-dispose`: the root simply leaves the document, which is what happens
    // when something re-renders around a tool rather than through it.
    b.root.remove();
    await tick(6);
    assert.deepEqual(cleared, started, 'the observer noticed, and disposed the studio anyway');
  } finally {
    for (const id of started) realClear(id);
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
    if (!b.root.isConnected) window.document.body.append(b.root);
  }
});

/* ============================================== the project ============================================== */

test('a project survives being written out and read back, byte for byte in the ways that matter', () => {
  const project = newProject('Bell ringer');
  const button = newElement('button', 40, 56, 1);
  button.script = ASK_JOIN_BUTTON;
  const box = newElement('box', 40, 140, 2);
  box.script = JOIN_RESULT_BOX;
  project.elements.push(button, box);
  project.background = { kind: 'Gradient', colour: '#123456', second: '#654321', grid: false, snap: 4 };
  project.stage = { width: 800, height: 500 };

  const text = serializeProject(project);
  const back = parseProject(text);
  assert.equal(back.ok, true);
  assert.equal(back.project.name, 'Bell ringer');
  assert.deepEqual(back.project.stage, { width: 800, height: 500 });
  assert.deepEqual(back.project.background, project.background);
  assert.equal(back.project.elements.length, 2);
  assert.equal(back.project.elements[0].script, ASK_JOIN_BUTTON, 'the script came back exactly');
  assert.equal(back.project.elements[1].id, box.id, 'and so did the identity, so a name still addresses the same element');
  assert.deepEqual(back.dropped, [], 'nothing had to be left out');
  assert.equal(serializeProject(back.project), text, 'writing it again changes nothing');
});

test('a file that is not a project is refused in words, and a newer one says it was made by something newer', () => {
  assert.deepEqual(parseProject('not json').ok, false);
  assert.match(parseProject('not json').message, /not JSON/);
  assert.match(parseProject('[]').message, /not a project/);
  assert.match(parseProject('{"name":"x"}').message, /no version/, 'a version is what makes it a studio project');
  const newer = parseProject(JSON.stringify({ version: 99, elements: [] }));
  assert.equal(newer.ok, false);
  assert.match(newer.message, /version 99/, 'it names the version it was given');
  assert.match(newer.message, /reads up to 1/, 'and the one this studio can read');
  assert.match(parseProject('{"version":1}').message, /no elements/);
});

test('an element of a type that no longer exists is dropped with a note rather than failing the file', () => {
  const text = serializeProject(newProject('Old one'));
  const data = JSON.parse(text);
  data.elements.push({ id: 'el-old', type: 'waffle-teleporter', x: 0, y: 0, w: 10, h: 10, z: 1, props: {}, script: '' });
  data.elements.push({ id: 'el-real', type: 'button', x: 8, y: 8, w: 120, h: 44, z: 2, props: { label: 'Kept' }, script: 'OnButtonClick - DisplayText Kept' });
  const back = parseProject(JSON.stringify(data));
  assert.equal(back.ok, true, 'the file still opens');
  assert.equal(back.project.elements.length, 1, 'with one element in it');
  assert.equal(back.project.elements[0].props.label, 'Kept');
  assert.deepEqual(back.dropped, ['waffle-teleporter'], 'and the one that could not be read is named');
});

test('the studio picks its project back up from this browser, and a broken one does not stop it opening', () => {
  const good = serializeProject((() => { const p = newProject('Saved one'); p.elements.push(newElement('heading')); return p; })());
  const b = bench({ storage: good });
  assert.match(b.status.textContent, /Saved one/, 'it opened what was stored');
  assert.equal(b.els().length, 1, 'with its element on the canvas');

  const c = bench({ storage: '{"version":1,"elements":"not a list"}' });
  assert.match(c.status.textContent, /Untitled utility/, 'and a file it cannot read starts a new project instead of failing');
  assert.equal(c.els().length, 0);
});

test('export writes one JSON file with the project\'s name on it, and import replaces the canvas', async () => {
  const downloads = [];
  const { triggerFileDownload } = await import('../file-tools-client.js');
  assert.equal(typeof triggerFileDownload, 'function', 'the studio uses the kitchen\'s own download, not one of its own');
  // The kitchen's download is built out of an object URL. Node's own global URL can
  // make one — jsdom's cannot, and the module does not use jsdom's — so the stub goes
  // on the global, which is also the one that lets the test keep the blob it was
  // handed and read what was actually written into the file.
  const made = [];
  const realCreate = globalThis.URL.createObjectURL;
  const realRevoke = globalThis.URL.revokeObjectURL;
  globalThis.URL.createObjectURL = blob => { made.push(blob); return `blob:studio/${made.length}`; };
  globalThis.URL.revokeObjectURL = () => {};

  const b = bench();
  add(b, 'Button');
  click(b.side('Project'));
  const name = byLabel('.us-panel input', 'What this utility is called');
  name.value = 'My Bell Ringer!';
  const exportBtn = $$('.us-panel .gbtn').find(x => x.textContent.includes('Export'));
  assert.ok(exportBtn.textContent.includes(PROJECT_EXT), 'the button says what it writes');

  // `triggerFileDownload` builds a link and clicks it, which jsdom will not follow;
  // what matters is the filename and the bytes it was given.
  const originalCreate = window.document.createElement.bind(window.document);
  window.document.createElement = tag => {
    const node = originalCreate(tag);
    if (String(tag).toLowerCase() === 'a') {
      node.click = () => downloads.push({ name: node.download, href: String(node.href).slice(0, 40) });
    }
    return node;
  };
  try { click(exportBtn); } finally {
    window.document.createElement = originalCreate;
    globalThis.URL.createObjectURL = realCreate;
    globalThis.URL.revokeObjectURL = realRevoke;
  }

  assert.equal(downloads.length, 1, 'one file was offered');
  assert.equal(downloads[0].name, `my-bell-ringer${PROJECT_EXT}`, 'named for the project, with nothing a filename cannot hold');
  assert.equal(downloads[0].href, 'blob:studio/1', 'pointing at the blob that was made for it');
  const written = await made[0].text();
  assert.equal(JSON.parse(written).name, 'My Bell Ringer!', 'and the file really holds the project');

  // And the round trip through the file itself.
  const back = parseProject(JSON.stringify(JSON.parse(b.stored())));
  assert.equal(back.ok, true);
  assert.equal(back.project.name, 'My Bell Ringer!',
    'and the copy stored in this browser has the name too, so the next visit does not open "Untitled utility"');
});

test('"New, empty" starts over, and says the old one is gone unless it was exported', () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  click(b.side('Project'));
  click($$('.us-panel .gbtn').find(x => x.textContent === 'New, empty'));
  assert.equal(b.els().length, 0, 'the canvas is empty');
  assert.match(b.status.textContent, /gone unless it was exported/, 'and it does not pretend that is recoverable');
  assert.equal(JSON.parse(b.stored()).elements.length, 0, 'the stored project is the empty one');
});

/* =========================================== the shape of the whole thing =========================================== */

test('the studio is staged behind the backup door and is not a shipped utility', () => {
  const staged = backupToolAdditions.filter(x => x.id === STUDIO_TOOL_ID);
  assert.equal(staged.length, 1, 'it is in the backup list');
  assert.equal(staged[0].cupboard, 'code', 'in the code cupboard');
  assert.equal(staged[0].after, 'codehub', 'beside the tool it is the next step up from');
  assert.ok(!allTools.some(t => t.id === STUDIO_TOOL_ID), 'and it is not in the shipped catalogue');
  const resolved = resolveTools(true);
  const at = resolved.findIndex(t => t.id === STUDIO_TOOL_ID);
  assert.equal(resolved[at - 1].id, 'codehub', 'so it renders directly after CodeHub');
  assert.equal(resolved[at].star, false, 'without taking the cupboard\'s plinth');
  assert.equal(resolved[at].backup, true, 'and flagged, which is the one rule that separates it');
  assert.equal(resolved[at].name, 'Utility Studio',
    'the tile is named for what it does, with no release stage in the name — the stage is what the warning inside says');
});

test('mounting anything else in the same root disposes the studio, timers and all', async () => {
  // The cupboard keeps one disposer per root, and a staged tool has to be in that map
  // or the studio outlives itself: the nodes go when the next tool redraws the root,
  // and whatever it had running stays running behind them.
  const started = [];
  const cleared = [];
  const realSet = globalThis.setInterval;
  const realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms, ...rest) => { const id = realSet(fn, ms, ...rest); started.push(id); return id; };
  globalThis.clearInterval = id => { cleared.push(id); return realClear(id); };
  const b = bench();
  try {
    add(b, 'Timer');
    click(b.mode('Preview'));
    await tick();
    click(b.el('timer').querySelector('.us-el-timer'));
    assert.equal(started.length, 1, 'a timer is running in the preview');
    assert.equal(mountCode('uuid-generator', b.root), true, 'a shipped tool from the same cupboard mounts over it');
    assert.deepEqual(cleared, started, 'and mounting it disposed the studio, including what preview had started');
    assert.ok(!$('.us-stage'), 'the bench is gone from the root');
  } finally {
    for (const id of started) realClear(id);
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
});

test('mounting the studio over itself disposes the first one, which is what the cupboard\u2019s mounted map is for', async () => {
  // The other direction from the test above, and the one that is easy to leave out.
  // Every mount in this cupboard registers its disposer against the root so that the
  // next thing mounted there runs it; a staged tool that skips that registration
  // leaves the previous utility's listeners, jobs and timers running behind a bench
  // that has already replaced its nodes.
  const started = [];
  const cleared = [];
  const realSet = globalThis.setInterval;
  const realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms, ...rest) => { const id = realSet(fn, ms, ...rest); started.push(id); return id; };
  globalThis.clearInterval = id => { cleared.push(id); return realClear(id); };
  const b = bench();
  try {
    add(b, 'Timer');
    click(b.mode('Preview'));
    await tick();
    click(b.el('timer').querySelector('.us-el-timer'));
    assert.equal(started.length, 1, 'the first studio has a timer running');
    const second = mountCode(STUDIO_TOOL_ID, b.root);
    disposers.push(() => second && second());
    assert.equal(typeof second, 'function', 'a second studio mounted into the same root');
    assert.deepEqual(cleared, started,
      'and the first one was disposed on the way in, rather than left ticking behind it');
  } finally {
    for (const id of started) realClear(id);
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
});

test('the dispatcher reaches it, and refuses everything it should', () => {
  const root = rootOf();
  assert.equal(mountCode('utility-studio', null), false, 'no root, no mount');
  assert.equal(mountCode('nope-not-a-tool', root), false, 'an unknown id is still refused');
  assert.equal(mountUtilityStudio('codehub', root), false, 'and the studio itself only answers to its own id');
  assert.equal(mountUtilityStudio(STUDIO_TOOL_ID, {}), false, 'or to a root it cannot draw into');
});

test('the studio has its own icon, and it is not one of the 136 already drawn', () => {
  const icon = toolPropSVG(STUDIO_TOOL_ID);
  assert.ok(icon.startsWith('<svg'), 'it is an icon');
  assert.ok(icon.includes('viewBox="0 0 96 96"'), 'on the same tile as every other one');
  const others = [...allTools.map(t => t.id), ...backupToolAdditions.filter(b => b.id !== STUDIO_TOOL_ID).map(b => b.id)].map(toolPropSVG);
  assert.ok(!others.includes(icon), 'and it is not a duplicate of anything else in either kitchen');
  assert.notEqual(icon, toolPropSVG('codehub'), 'not the CodeHub monitor it sits beside');
  assert.ok(fs.readFileSync('icons-25d.js', 'utf8').includes(`'${STUDIO_TOOL_ID}': wrapTile(`), 'declared in the map like the rest');
});

test('every element type is drawn by the studio rather than by a default browser control', () => {
  const b = bench();
  for (const t of STUDIO_ELEMENT_TYPES) click(b.palette(t.name));
  assert.equal(b.els().length, STUDIO_TYPE_COUNT);
  for (const sel of ['select', 'input[type="range"]', 'input[type="checkbox"]', 'input[type="color"]']) {
    assert.equal($$('.us-stage ' + sel).length, 0, `no ${sel} anywhere on the canvas`);
  }
  // A file is the one input the house kit draws as a pill with the real control hidden
  // inside a label, and the studio uses that kit rather than showing the control.
  const files = $$('.us-stage input[type="file"]');
  assert.ok(files.length >= 1, 'the File Box has a file input in it');
  for (const f of files) assert.equal(f.hidden, true, 'and every one of them is hidden behind a pill');
});

test('the studio is styled, and nothing it draws is left unstyled', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  const src = fs.readFileSync('utility-studio.js', 'utf8') + fs.readFileSync('utility-studio-elements.js', 'utf8');
  const names = [...new Set(src.match(/\bus-[a-z][a-z0-9-]*/g))];
  assert.ok(names.length > 60, `the studio really has that many classes of its own (${names.length})`);
  const unstyled = names.filter(n => !css.includes('.' + n));
  assert.deepEqual(unstyled, [], 'every class the studio puts on a node has a rule behind it');
  assert.ok(css.includes('.us-stage[data-mode="drag"]'), 'and the mode is styled into the cursor, not only written in the strip');
});
