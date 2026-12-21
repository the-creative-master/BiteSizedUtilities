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
 * Everything is mounted the way the kitchen mounts it, which since 1.4 is from a button
 * in the header rather than from a tile on a shelf. That is the second thing this file
 * pins, and it is pinned because of what happened before: the studio was staged as the
 * sixteenth tool on Coding & Developing and nobody could find it, so it got a shelf of
 * its own — and a shelf turned out to be the same mistake in a different shape, because
 * a cupboard is an answer to "what kind of utility is this?" and the studio is not a
 * utility at all. It is the place you make one. So it is a button, beside What's New and
 * Settings, and it is in no catalogue.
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
  mountUtilityStudio, STUDIO_TOOL_ID, STUDIO_STORAGE_KEY, PROJECT_EXT, SCRIPT_EXT, STUDIO_MODES,
  STUDIO_BACKGROUNDS, newElement, newProject, serializeProject, parseProject, nameOfElement,
  projectScriptProblems, STUDIO_EXAMPLES, runtimeElements
} = await import('../utility-studio.js');
const { STUDIO_ELEMENT_TYPES, STUDIO_TYPE_COUNT, tableProblems, elementStartValue } = await import('../utility-studio-elements.js');
const { createWaffleRuntime } = await import('../waffle-script.js');
const { AI_MODELS, resolveAiModel } = await import('../utility-studio-ai.js');
const { STUDIO_LIBRARY, buildLibraryProject } = await import('../utility-studio-library.js');
const { projectSlug, PROJECT_VERSION } = await import('../utility-studio.js');
const { OUTPUT_LOG_MAX, WORKBENCH_PANES } = await import('../utility-studio-workbench.js');
const {
  WFS_TRIGGERS, WFS_PREDICATES, WFS_FUNCTIONS, WFS_STATEMENTS, WFS_COLORS, parseWaffleScript
} = await import('../waffle-script.js');
const { toolPropSVG, cupboardIconSVG } = await import('../icons-25d.js');
const {
  allTools, backupToolAdditions, backupCupboards, resolveTools, resolveCupboards, cupboardToolCount
} = await import('../catalog.js');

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
/**
 * Mount the way the kitchen does.
 *
 * `app.js` routes on the tool's cupboard, so this routes on the cupboard too, and the
 * cupboard is read out of the catalogue rather than written down here. Choosing the
 * mount from a hardcoded id would let the studio sit on a shelf the kitchen cannot
 * dispatch, and the test would still pass.
 */
function mountThroughKitchen(id, root) {
  // The studio is in no catalogue, so there is no cupboard to read and no dispatch to
  // choose from: the kitchen reaches it from its own header. What this still refuses to
  // do is take the mount on faith — it reads app.js and checks the button really is
  // wired to the mount, so a studio the header could not reach fails here rather than in
  // somebody's browser.
  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.match(appSrc, /mountUtilityStudio\(STUDIO_TOOL_ID, \$\('#tool-root'\)\)/,
    'the kitchen mounts the studio from its own opener');
  assert.match(appSrc, /\$\('#studio-toggle'\)\?\.addEventListener\('click', \(\) => \{ playSparkle\(\); openUtilityStudio\(\); \}\)/,
    'and the header button is what calls that opener');
  assert.ok(!resolveTools(true).some(t => t.id === id),
    'while the studio is not a utility on any shelf, in either kitchen');
  return mountUtilityStudio(id, root);
}

function bench({ gated = false, storage = null } = {}) {
  window.localStorage.clear();
  if (storage) window.localStorage.setItem(STUDIO_STORAGE_KEY, storage);
  const root = rootOf();
  const dispose = mountThroughKitchen(STUDIO_TOOL_ID, root);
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

/** Fills a field the studio drew, the way a visitor does: value in, then the event. */
function type(field, text) {
  assert.ok(field, 'the studio drew the field');
  field.value = text;
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
}

function drag(b, node, from, to) {
  node.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, clientX: from[0], clientY: from[1] }));
  window.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true, clientX: to[0], clientY: to[1] }));
  window.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, clientX: to[0], clientY: to[1] }));
}

/* ============================ it is behind the door, and it says so ============================ */

test('the studio mounts through the workshop\'s own dispatch, and warns before it shows anything', () => {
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

  area.value = 'OnButtonClick\nDisplay_Hello';
  area.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.match($('.us-ok').textContent, /That parses/, 'and it says so as you type');
  assert.match(b.stored(), /Display_Hello/, 'the project holds the text, and nothing derived from it');
  const saved = JSON.parse(b.stored());
  assert.deepEqual(Object.keys(saved.elements[0]).sort(), ['h', 'id', 'props', 'script', 'type', 'w', 'x', 'y', 'z'],
    'no parsed copy, no handler list, nothing that could disagree with the text');
});

test('a script that does not parse says which line and why, before you ever run it', () => {
  const b = bench();
  add(b, 'Button');
  // Line 1 is a trigger with something glued to it, which the language refuses because
  // a trigger is a line on its own and the lines under it are what runs. Line 2 is not
  // a word at all.
  const area = writeScript(b, 'button', 'OnButtonClick Display_Hello\nDoTheThing');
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
  assert.equal($$('.us-word-tray-h').length, 7, 'seven trays of words for an element that can fire nothing');
  assert.ok(!$$('.us-word-chip').some(c => /^On/.test(c.textContent)),
    'a White Box is offered no trigger at all — a chip is a button, and a button that says "none" would insert the word none');
  assert.match($('.us-word-tray p').textContent, /no trigger of its own/, 'and the tray says why in prose instead');
  click(b.el('button'));
  const chips = $$('.us-word-chip').map(c => c.textContent);
  assert.ok(chips.includes('OnButtonClick'), 'a Button is offered its own trigger');
  assert.ok(!chips.includes('OnUserInput'), 'and not one it cannot fire');
  for (const fn of ['Function.Add', 'Function.Concat']) {
    assert.ok(chips.includes(fn), `${fn} is a word, not a program`);
  }
  // The new language's own vocabulary, which the old one had no word for at all.
  for (const w of ['DefineVariable-Input', 'Var.Input', 'SaveTo_Result', 'FetchAllVariables',
    'WaitUntil - IsCorrect = 1', 'IsQuiz_1', 'ChangeElementColor - Green']) {
    assert.ok(chips.includes(w), `${w} is offered`);
  }
  assert.ok(!chips.some(c => c.split('\n').length > 1),
    'no chip is somebody else\'s whole program: a chip inserts one line');

  const area = b.scriptArea();
  area.value = 'OnButtonClick';
  area.selectionStart = area.value.length;
  click(b.chip('Display_Hello'));
  assert.equal(area.value, 'OnButtonClick\nDisplay_Hello',
    'and it starts a new line, because a line is one act and a word dropped into the middle of another one would not parse');
  assert.equal(b.chip('Hello'), null, 'a chip is a keyword, never a value somebody might want');
});

test('Words lists every keyword the engine has, read out of the engine rather than retyped', () => {
  const b = bench();
  click(b.side('Words'));
  const listed = $$('.us-word-code').map(c => c.textContent);
  for (const t of WFS_TRIGGERS) assert.ok(listed.includes(t), `${t} is listed`);
  for (const p of WFS_PREDICATES) assert.ok(listed.includes(p), `${p} is listed`);
  for (const f of Object.keys(WFS_FUNCTIONS)) assert.ok(listed.includes(`Function.${f}`), `Function.${f} is listed`);
  // The statement table lives in the language's own file, so the panel cannot list a
  // word the parser refuses or omit one it accepts.
  for (const st of WFS_STATEMENTS) assert.ok(listed.includes(st.word), `${st.word} is listed, out of the engine's own table`);
  for (const c of Object.keys(WFS_COLORS)) {
    assert.ok(listed.includes(c[0].toUpperCase() + c.slice(1)), `the colour ${c} is listed`);
  }
  const prose = $('.us-panel').textContent;
  assert.match(prose, /alone on its line/,
    'and the rule that a display cannot share a line with a computation is written down in words');
  assert.match(prose, /all elements at once/,
    'as is the rule the rest of the language follows from');
  assert.match(prose, /whichever one is selected in Settings/,
    'and CurrentModel is explained as a pointer at the present choice rather than a model in the file');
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

// The program the language was specified with, in the grammar it now has. The button
// asks twice, joins the answers, and displays the result onto the box — which needs no
// script of its own any more, because DisplayInElement_ pushes the value to it rather
// than the box having to sit and wait to receive it.
const ASK_JOIN_BUTTON = `OnButtonClick
AskUserForInput
SaveInputAs_Input1
If Input1.IsEmpty
Display_String.Say something first.
Otherwise
AskUserForInput
SaveInputAs_Input2
Function.Concat(Var.Input1, Var.Input2)
SaveOutputAs_Joined
DisplayInElement_ResultBox - Var.Joined`;
const JOIN_RESULT_BOX = '';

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

  // A name is a property of the element now, not a line in its script, so it is set in
  // the inspector — which is the path a builder takes, and the one worth testing.
  click(b.mode('Inspect'));
  click(b.el('box'));
  const nameField = byLabel('.us-panel input', 'What a script calls this element');
  assert.ok(nameField, 'the inspector offers a name a script can use');
  assert.equal(nameField.placeholder, 'White Box', 'and shows the type\u2019s name as the one it has by default');
  nameField.value = 'ResultBox';
  nameField.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.match(b.stored(), /"name": "ResultBox"/, 'the name is saved with the element, not inside its script');
  assert.equal(nameOfElement(JSON.parse(b.stored()).elements.find(e => e.type === 'box')), 'ResultBox',
    'so a script can address it by that name');
  assert.equal(nameOfElement(JSON.parse(b.stored()).elements.find(e => e.type === 'button')), 'Button',
    'while an element nobody renamed is called what it is');
  writeScript(b, 'button', ASK_JOIN_BUTTON);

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
  assert.match($('.us-panel').textContent, /Names saved so far: Input1, Input2, Joined/,
    'and the panel lists what the script saved — not the elements the studio keeps values for');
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
  await answer(b, '');            // nothing typed, so Input1.IsEmpty holds
  await tick(10);
  assert.ok(!b.prompt(), 'the second question was never asked, because the branch that asks it was not taken');
  assert.equal(b.el('button').querySelector('.us-btn-label').textContent, 'Say something first.',
    'and the line under the If ran instead, which is the branch that was true');
  assert.equal(b.el('box').textContent.trim(), '', 'while nothing was concatenated onto the box, because Otherwise was skipped');
  assert.match($('.us-panel').textContent, /Running/, 'the panel still says the utility ran');
});

test('AskUserForInput opens the studio\'s own dialog and never the browser\'s prompt', async () => {
  let prompts = 0;
  const original = window.prompt;
  window.prompt = () => { prompts += 1; return 'from the browser'; };
  try {
    const b = bench();
    add(b, 'Button');
    writeScript(b, 'button', 'OnButtonClick\nAskUserForInput\nSaveInputAs_Asked\nDisplayInput');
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
  writeScript(b, 'button', 'OnButtonClick\nDisplay_String.It works');
  writeScript(b, 'circle-button', 'OnButtonClick\nNotAWord');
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

test('the studio is in no catalogue at all, and both kitchens agree on how many utilities there are', () => {
  // It was staged as an extra tool on Coding & Developing first, and that is the version
  // nobody could find. Then it got a shelf of its own, which is the same mistake in a
  // different shape: a cupboard classifies utilities, and the studio is not one.
  assert.deepEqual(backupToolAdditions, [], 'nothing is spliced onto a shipped shelf');
  assert.deepEqual(backupCupboards, [], 'and there is no shelf of its own either');

  assert.ok(!allTools.some(t => t.id === STUDIO_TOOL_ID), 'the studio is not in the shipped catalogue');
  assert.ok(!resolveTools(true).some(t => t.id === STUDIO_TOOL_ID), 'nor in the backup one');
  assert.equal(resolveTools(true).length, resolveTools(false).length,
    'so behind the door there is one more thing to press, and not one more utility to browse');
  assert.equal(resolveCupboards(true).length, resolveCupboards(false).length,
    'and the same doors, because a button is not a door');
  assert.equal(cupboardToolCount('code', true), 15, 'with Coding & Developing at the fifteen it shipped');
});

test('the studio is a button in the header of the build that has it, and of no other', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');

  // In the header, beside What's New and Settings — the row of things that are not
  // utilities, which is the row it belongs in.
  assert.match(appSrc, /id="studio-toggle" aria-label="Open Utility Studio"/, 'the button is in the header');
  const navAt = appSrc.indexOf('id="studio-toggle"');
  const changelogAt = src_index(appSrc, 'id="changelog-toggle"');
  const settingsAt = src_index(appSrc, 'id="settings-toggle"');
  assert.ok(navAt > 0 && navAt < changelogAt && changelogAt < settingsAt,
    'before What\u2019s New and Settings, in the nav, rather than down among the cupboards');
  assert.match(appSrc, /<span class="gnav-label">Build your own<\/span>/,
    'and it says what it is for rather than only what it is called');

  // Only in the build that has it. A button on the public page that opened nothing would
  // be worse than no button.
  const rendered = appSrc.slice(src_index(appSrc, '${BACKUP_BUILD ? `<button type="button" class="gbtn gnav-btn studio-nav-btn"'), navAt + 40);
  assert.ok(rendered.length > 0, 'the button is inside a backup-build conditional');
  assert.match(appSrc, /\$\{BACKUP_BUILD \? `<button type="button" class="gbtn gnav-btn studio-nav-btn"/,
    'rendered only behind the door');
  assert.match(appSrc, /if \(BACKUP_BUILD\) \$\('#studio-toggle'\)\?\./,
    'and its listener is conditional too, so the public page does not look for a button it never drew');

  // What it opens, and that opening it is not the same act as opening a utility.
  assert.match(appSrc, /function openUtilityStudio\(\) \{/, 'it has an opener of its own');
  assert.match(appSrc, /cupboard: 'studio-button'/,
    'which reports itself as what it is in the mount log, rather than borrowing a cupboard it does not have');
  assert.match(appSrc, /<span class="window-kicker">\$\{esc\('MAKE SOMETHING'\)\}<\/span>/,
    'and the window it opens says what you are doing there, not which shelf you came from');
  assert.ok(!/data-fav="[^"]*utility-studio/.test(appSrc),
    'with nothing to favourite, because favourites are a list of utilities and this is not one');
});

/** Index of a literal in a source string, asserted because a -1 would silently sort. */
function src_index(src, needle) {
  const at = src.indexOf(needle);
  assert.ok(at >= 0, `app.js still contains ${needle.slice(0, 40)}`);
  return at;
}

test('the button has the studio\u2019s own art on it, and a door count that reads properly', () => {
  // The button carries the studio's tile rather than a cupboard's door, because it is
  // not a cupboard: `toolPropSVG` draws the thing itself.
  const art = toolPropSVG(STUDIO_TOOL_ID);
  assert.ok(art.startsWith('<svg'), 'the button has an icon on it');
  assert.notEqual(art, toolPropSVG('codehub'), 'and it is its own, not another tool\u2019s');
  assert.ok(art.includes('viewBox'), 'drawn as a real tile');

  // There is no studio door any more, so asking for one gets the fallback every unknown
  // cupboard gets. Asserted rather than left alone: a door icon that still resolved would
  // mean something in the catalogue still believed the shelf existed.
  assert.equal(cupboardIconSVG('studio'), cupboardIconSVG('not-a-cupboard-either'),
    'no cupboard falls back to the studio, because there is no studio cupboard');

  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.ok(!/t\.cupboard === 'studio'/.test(appSrc),
    'and the mount dispatch has no branch for a cupboard that does not exist');
  assert.match(appSrc, /\$\{toolPropSVG\(STUDIO_TOOL_ID\)\}/,
    'the button is drawn with the studio\u2019s own art, read out of the icon module');
  assert.match(appSrc, /nTools === 1 \? 'UTILITY' : 'UTILITIES'/,
    'a shelf holding one tool still says UTILITY, because "1 UTILITIES" is the small wrong that makes a door look unmade');
});
test('the kitchen disposes the studio before it mounts anything else, timers and all', async () => {
  // The cupboard's own `mounted` map used to do this, back when the studio was a guest
  // on Coding & Developing. It has a shelf now, so its disposer travels the way every
  // other tool's does: the mount hands it back, `app.js` keeps it, and runs it before
  // the next tool draws into the same root. Both halves are asserted, because either
  // one alone proves nothing — the kitchen could keep a disposer it never calls, and
  // a disposer could be called that never stopped the interval.
  const appSrc = fs.readFileSync('app.js', 'utf8');
  const cleanAt = appSrc.indexOf('toolCleanup?.()');
  const mountAt = appSrc.indexOf('traceToolMount({');
  assert.ok(cleanAt > 0 && mountAt > 0 && cleanAt < mountAt,
    'the previous tool is disposed before the next one is mounted');
  assert.match(appSrc, /if \(typeof result === 'function'\) toolCleanup = result;/,
    'and a mount that hands back a disposer is the one that gets kept');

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
    assert.equal(typeof b.dispose, 'function', 'the mount handed a disposer back, which is what the kitchen keeps');
    b.dispose();
    assert.deepEqual(cleared, started, 'and running it stopped the interval instead of leaving it behind the nodes');
    // The disposer stops what the studio started; it does not empty the root, because
    // the kitchen is what replaces the root's children when the next tool mounts and
    // what throws the whole subtree away when it navigates back to the shelf. Where
    // the nodes actually go is the next mount:
    const second = mountThroughKitchen(STUDIO_TOOL_ID, b.root);
    disposers.push(() => second && second());
    assert.equal($$('.us-stage').length, 1, 'one bench in the root, not the old one with a new one drawn over it');
    assert.ok($('.us-gate'), 'and it warns again, because it is a fresh mount and not a resume');
  } finally {
    for (const id of started) realClear(id);
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
});

test('the studio answers to its own id, and the code cupboard has never heard of it', () => {
  const root = rootOf();
  assert.equal(mountUtilityStudio('codehub', root), false, 'it only answers to its own id');
  assert.equal(mountUtilityStudio(STUDIO_TOOL_ID, {}), false, 'or to a root it cannot draw into');
  assert.equal(mountUtilityStudio(STUDIO_TOOL_ID, null), false, 'and not to no root at all');
  // This used to be a delegation, and the refusal below used to mean something else.
  // Now the id is simply not the code cupboard's, so a public page that somehow asked
  // for it gets an honest refusal rather than a tool it was never meant to resolve.
  assert.equal(mountCode(STUDIO_TOOL_ID, root), false, 'Coding & Developing no longer dispatches it');
  assert.equal(mountCode('nope-not-a-tool', root), false, 'and still refuses an unknown id');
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
  // A `us-` token is scraped out of the source and asked whether the stylesheet has
  // a rule for it. The lookbehind keeps that question about classes: `--us-scale`
  // is a custom property the studio sets on the stage, not a class it puts on a
  // node, and counting it as one made the audit fail on a variable that was in
  // fact styled and used. The variable is asserted on separately below, so
  // excluding it here drops no coverage.
  const names = [...new Set(src.match(/(?<!-)\bus-[a-z][a-z0-9-]*/g))];
  assert.ok(names.length > 60, `the studio really has that many classes of its own (${names.length})`);
  const unstyled = names.filter(n => !css.includes('.' + n));
  assert.deepEqual(unstyled, [], 'every class the studio puts on a node has a rule behind it');
  assert.ok(css.includes('.us-stage[data-mode="drag"]'), 'and the mode is styled into the cursor, not only written in the strip');
  assert.ok(css.includes('--us-scale'), 'the fit scale reaches the stylesheet, so the resize handle can grow as the stage shrinks');
  assert.ok(src.includes("'--us-scale'"), 'and the studio is what sets it');
});

/* ============================ it has to work on a touchscreen ============================ */

/* The studio was written against a mouse and a wide window, and the first person to
   open it on a phone could not drag anything at all. These tests are that person. */

/** jsdom lays nothing out, so a canvas width has to be told to the node. */
function narrowCanvas(px) {
  const canvas = $('.us-canvas');
  Object.defineProperty(canvas, 'clientWidth', { value: px, configurable: true });
  window.dispatchEvent(new window.Event('resize'));
}

test('a stage wider than the screen is scaled to fit, box and all', () => {
  const b = bench();
  const fit = $('.us-stage-fit');
  assert.ok(fit, 'the stage sits inside a fit box of its own');
  assert.equal(b.stage.style.transform, '', 'with no width to fit into the stage is left at its own size');
  assert.equal(fit.style.width, '640px', 'and the fit box is the size the stage really is');

  narrowCanvas(320);
  // 12px of canvas padding each side, so a 320px canvas has 296px to give.
  assert.equal(fit.style.width, '296px', 'the fit box takes the scaled size, so the canvas has nothing to scroll sideways to');
  assert.equal(fit.style.height, '194px', 'and its height follows, so no dead gap is left under the stage');
  assert.equal(b.stage.style.transform, 'scale(0.4625)', 'the stage is drawn at that scale');
  assert.equal(b.stage.style.getPropertyValue('--us-scale'), '0.4625',
    'the scale is published to the stylesheet, which is how the resize handle stays finger-sized');
});

test('dragging a scaled stage moves the element in canvas pixels, not screen pixels', () => {
  const b = bench();
  narrowCanvas(320);
  const node = add(b, 'Button');
  assert.equal(node.style.left, '24px', 'a new element starts where the studio puts it');
  drag(b, node, [100, 100], [140, 100]);
  // 40 screen pixels at 0.4625 is 86.5 canvas pixels, and the grid rounds that to 88.
  assert.equal(node.style.left, '112px',
    'a finger that travels 40px across the glass moves the element 88px across the canvas');
});

test('the same drag unscaled moves it by what the finger actually travelled', () => {
  const b = bench();
  const node = add(b, 'Button');
  drag(b, node, [100, 100], [140, 100]);
  assert.equal(node.style.left, '64px', 'at scale 1 the division changes nothing');
});

test('resizing the window refits the stage, and rotating a phone is a resize', () => {
  const b = bench();
  narrowCanvas(320);
  assert.equal($('.us-stage-fit').style.width, '296px', 'narrow first');
  narrowCanvas(900);
  assert.equal($('.us-stage-fit').style.width, '640px', 'then wide: the stage is back to its own size');
  assert.equal(b.stage.style.transform, '', 'and no longer transformed at all');
});

test('a drag the browser cancels lands the element and leaves nothing listening', () => {
  const b = bench();
  const node = add(b, 'Button');
  node.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 }));
  window.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true, clientX: 140, clientY: 100 }));
  // A touch the browser takes for a scroll or a system gesture ends here, and never
  // sends pointerup at all.
  window.dispatchEvent(new window.MouseEvent('pointercancel', { bubbles: true }));
  assert.equal(node.style.left, '64px', 'the element stayed where the finger left it');
  assert.match(b.status.textContent, /interrupted/i, 'and the studio says the drag did not finish');

  const settled = node.style.left;
  window.dispatchEvent(new window.MouseEvent('pointermove', { bubbles: true, clientX: 900, clientY: 900 }));
  assert.equal(node.style.left, settled,
    'a stray move afterwards does not drag it again, which is what a listener the cancel left behind would do');
});

test('a drag that finishes does not report itself interrupted', () => {
  const b = bench();
  const node = add(b, 'Button');
  drag(b, node, [100, 100], [140, 100]);
  assert.equal(node.style.left, '64px', 'it moved');
  assert.ok(!/interrupted/i.test(b.status.textContent),
    'a listener is handed the event, and an event is truthy, so this is the assertion that catches that mistake');
});

test('the stylesheet is what stops a finger drag from scrolling the page instead', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  // Read as rules rather than searched as text. A pattern that only asks for two strings
  // to turn up within a few hundred characters of each other is satisfied by any two
  // rules that happen to be neighbours — which is how this assertion passed with the
  // drag rule deleted and a drawing-box rule two rules down standing in for it.
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1], body: m[2] }));
  const drag = rules.filter(r => /touch-action:\s*none/.test(r.body) && /us-stage\[data-mode="drag"\]/.test(r.sel));
  assert.equal(drag.length, 1, 'exactly one rule says a drag-mode stage is not a scroll');
  assert.match(drag[0].sel, /\.us-el\b/, 'and it covers the elements, which is what a finger lands on');
  assert.match(drag[0].sel, /\.us-el-handle/, 'and the resize handle, the part that has to be hit precisely');
  const drawing = rules.find(r => /\.us-el-drawing\s*$/.test(r.sel.trim()) && /touch-action:\s*none/.test(r.body));
  assert.ok(drawing, 'a drawing box says it whatever the mode, because drawing with a finger is a drag');
  assert.match(css, /@media \(pointer: coarse\)[\s\S]{0,400}?min-height:\s*44px/,
    'tap targets get tall enough for a thumb on a coarse pointer');
  assert.match(css, /max\(15px, calc\(26px \/ var\(--us-scale, 1\)\)\)/,
    'the resize handle grows in canvas units as the stage shrinks, so it is the same size on the glass');
});

test('the Addition Calculator runs in the studio\u2019s own preview, seeded values and all', async () => {
  // Driven through the interface rather than through a runtime this test built itself.
  // A hand-built runtime proves the examples are sound; only this proves the studio
  // hands the interpreter what the examples need. Removing the seeded value from the
  // studio's own load call left the hand-built one working and this one showing
  // nothing at all, which is the difference between an example and a demonstration.
  const b = bench();
  click(b.side('Project'));
  click(byBtn('.us-example .gbtn', 'Addition Calculator'));
  click(b.mode('Preview'));
  await tick();
  assert.equal(b.els().length, 4, 'all four elements are on the canvas');
  assert.match(b.status.textContent, /0 runtime messages/, 'and loading them produced no complaint');

  // Drive the first number to 7 through the control the studio actually drew, which is
  // a slider with a plus on it rather than an input a test could set directly.
  const plus = byLabel('.us-el-number .gbtn-mini', 'Increase First number');
  assert.ok(plus, 'the number box is the kitchen\u2019s own slider, plus button and all');
  for (let i = 0; i < 7; i++) click(plus);

  const answer = b.el('box');
  assert.equal(answer.querySelector('.us-box-text').textContent, '', 'the answer box starts empty');
  click(b.el('button').querySelector('.us-el-button'));
  await tick();
  assert.equal(answer.querySelector('.us-box-text').textContent, '7',
    'seven, plus the zero the second box is still showing — which is only zero because an input starts at what it shows');
  assert.match(b.status.textContent, /0 runtime messages/,
    'and no name was missing a value, which is what an unseeded input reports instead');
});

/* ============================ three utilities that already work ============================ */

test('the studio ships four examples, and every one of them is a project that parses', () => {
  assert.equal(STUDIO_EXAMPLES.length, 4, 'the three that were there, and the one that shows the flags off');
  assert.deepEqual(STUDIO_EXAMPLES.map(e => e.name),
    ['Addition Calculator', 'Name Greeter', 'Ask Sir Waffle', 'Quiz With Flags'],
    'two that compute, one that asks the model, and one that shows elements running at the same time');
  for (const ex of STUDIO_EXAMPLES) {
    const p = ex.build();
    assert.ok(p.elements.length >= 3, `${ex.name} is a utility and not a single element`);
    assert.equal(p.name, ex.name, 'and the project is called what the example is called');
    assert.deepEqual(projectScriptProblems(p), [], `${ex.name}: every script in it parses, which is the least an example can do`);
    const round = parseProject(serializeProject(p));
    assert.ok(round.ok, `${ex.name} survives being written out and read back`);
    assert.equal(round.project.elements.length, p.elements.length, 'with nothing dropped on the way');
    assert.ok(ex.says.length > 30, `${ex.name} says what it is for in a sentence`);
  }
});

test('an example is built fresh each time, so the last person to open one did not edit it', () => {
  const first = STUDIO_EXAMPLES[0].build();
  first.elements[0].props.label = 'changed by somebody';
  first.elements.pop();
  const second = STUDIO_EXAMPLES[0].build();
  assert.equal(second.elements[0].props.label, 'First number', 'the example is a function, not a shared object');
  assert.equal(second.elements.length, 4, 'and nothing was removed from it');
});

test('the examples are in the Project panel, and opening one puts it on the canvas', () => {
  const b = bench();
  assert.equal(b.els().length, 0, 'a fresh studio has nothing on it');
  click(b.side('Project'));
  const buttons = $$('.us-example .gbtn').map(x => x.textContent.trim());
  assert.deepEqual(buttons, ['Addition Calculator', 'Name Greeter', 'Ask Sir Waffle', 'Quiz With Flags'],
    'all four are reachable from the panel, by name');
  assert.equal($$('.us-example').length, STUDIO_EXAMPLES.length, 'each with a line under it saying what it is for');
  click(byBtn('.us-example .gbtn', 'Addition Calculator'));
  assert.equal(b.els().length, 4, 'and opening one draws it');
  assert.deepEqual(b.els().map(n => n.dataset.type), ['number-input', 'number-input', 'button', 'box'],
    'in the order the example puts them down');
  assert.match(b.status.textContent, /every script parsing/, 'the status says so rather than leaving it implied');
  assert.match(JSON.parse(b.stored()).name, /Addition Calculator/, 'and it is what this browser now holds');
});

test('an empty canvas says where the examples are', () => {
  const b = bench();
  assert.match(b.status.textContent, /4 examples that work/, 'before anything has been put on it');
  add(b, 'Button');
  assert.ok(!/examples that work/.test(b.status.textContent), 'and stops saying it once there is something there');
});

/* The point of an example is that it runs, so each one is run — through the real
   interpreter, with the model replaced by a stub, because jsdom has no WebGPU and no
   half a gigabyte of weights to hand. */

/** Loads an example the way the studio's preview does, and hands back the runtime. */
async function runExample(index, { ai, answers = [] } = {}) {
  const p = STUDIO_EXAMPLES[index].build();
  const shown = [];
  const queue = [...answers];
  const rt = createWaffleRuntime({
    aiModels: AI_MODELS,
    askUser: async () => (queue.length ? queue.shift() : ''),
    onDisplay: (id, value) => shown.push([id, value]),
    ...(ai ? { askSirWaffle: ai } : {})
  });
  // Through the studio's own mapping rather than one built here. A test that built its
  // own list would keep passing after the studio stopped passing `name`, and every
  // script that addressed an element by name would quietly stop resolving in preview.
  await rt.load({ elements: runtimeElements(p) });
  const byType = t => p.elements.find(e => e.type === t);
  return { p, rt, shown, byType, text: id => rt.textOf(id) };
}

test('the Addition Calculator adds the two numbers it is showing', async () => {
  const r = await runExample(0);
  assert.deepEqual(r.rt.errors, [], 'nothing complained while it loaded');
  const boxes = r.p.elements.filter(e => e.type === 'number-input');
  r.rt.setValue(boxes[0].id, '7');
  r.rt.setValue(boxes[1].id, '5');
  await r.rt.fire(boxes[0].id, 'OnUserInput');
  await r.rt.fire(boxes[1].id, 'OnUserInput');
  await r.rt.fire(r.byType('button').id, 'OnButtonClick');
  assert.deepEqual(r.shown, [[r.byType('box').id, '12']], 'seven and five, on the box that was named for it');
  assert.deepEqual(r.rt.errors, [], 'and no runtime complaint');
});

test('an untouched Addition Calculator still adds, because an input starts at what it shows', async () => {
  // The gap this closes: the runtime learned an input's value when the input fired, so
  // a freshly opened calculator had two boxes reading 0 on screen and two names with
  // nothing behind them. Pressing Add before touching anything reported "First has no
  // value" — an example that looks broken on the first press.
  const r = await runExample(0);
  await r.rt.fire(r.byType('button').id, 'OnButtonClick');
  assert.deepEqual(r.rt.errors, [], 'no complaint about a name nothing saved');
  assert.deepEqual(r.shown, [[r.byType('box').id, '0']], 'both boxes are showing 0, and 0 is what it adds');
});

test('the Name Greeter greets, with the greeting written in the script itself', async () => {
  const r = await runExample(1);
  const typed = r.byType('text-input');
  r.rt.setValue(typed.id, 'Alice');
  r.rt.fire(typed.id, 'OnUserInput');
  r.rt.fire(r.byType('button').id, 'OnButtonClick');
  const said = r.byType('box');
  assert.deepEqual(r.shown, [[said.id, 'Hello, Alice']],
    'joined, and routed to the box the script addresses by name');
  assert.deepEqual(r.rt.errors, []);
  // The old language had no literal text at all, so the words "Hello, " had to live in
  // an element that held them and the example had to say so apologetically. They are a
  // line in the script now, which is the whole of the difference.
  assert.equal(r.p.elements.filter(e => e.type === 'box').length, 1,
    'and only one box: the greeting is not an element any more');
});

test('the Name Greeter says so rather than greeting nobody, when nothing was typed', async () => {
  const r = await runExample(1);
  r.rt.fire(r.byType('button').id, 'OnButtonClick');
  assert.deepEqual(r.shown, [[r.byType('button').id, 'Type a name first.']],
    'the branch that was true is the one that ran');
  assert.deepEqual(r.rt.errors, [], 'and an empty name is not an error, it is a condition');
});

test('Ask Sir Waffle asks what was typed, and routes the answer where the script says', async () => {
  const asked = [];
  const r = await runExample(2, { ai: async o => { asked.push(o); return 'Hello! I am well, thank you.'; } });
  const typed = r.byType('text-input');
  r.rt.setValue(typed.id, 'Hello! How are you?');
  r.rt.fire(typed.id, 'OnUserInput');
  r.rt.fire(r.byType('button').id, 'OnButtonClick');
  await tick(4);
  assert.equal(asked.length, 1, 'one question');
  assert.equal(asked[0].prompt, 'Hello! How are you?', 'the one that was typed into the box');
  assert.deepEqual(asked[0].model, { kind: 'current' },
    'and CurrentModel, so the example keeps working when somebody changes the model in Settings');
  assert.deepEqual(r.shown, [[r.byType('box').id, 'Hello! I am well, thank you.']],
    'on the box the script routes it to — displaying is explicit now, so it goes where it is sent and nowhere else');
});

test('Ask Sir Waffle with an empty question says so instead of asking nothing', async () => {
  const asked = [];
  const r = await runExample(2, { ai: async o => { asked.push(o); return 'answered'; } });
  r.rt.fire(r.byType('button').id, 'OnButtonClick');
  await tick(4);
  assert.equal(asked.length, 0, 'nothing was asked');
  assert.deepEqual(r.shown, [[r.byType('button').id, 'Type a question in the box first.']],
    'and the guard said why, rather than leaving a builder to wonder');
});

test('Ask Sir Waffle without a host for the AI says so instead of hanging or guessing', async () => {
  const r = await runExample(2);
  const typed = r.byType('text-input');
  r.rt.setValue(typed.id, 'Hello! How are you?');
  r.rt.fire(typed.id, 'OnUserInput');
  r.rt.fire(r.byType('button').id, 'OnButtonClick');
  await tick(4);
  assert.equal(r.shown.filter(([, v]) => v === 'answered').length, 0, 'no answer was invented');
  assert.equal(r.rt.errors.length, 1);
  assert.match(r.rt.errors[0].message, /nothing was sent anywhere/i,
    'and it says the question did not leave the page, which is the fact worth knowing');
});

/* The fourth example is the one that shows what makes the language different, so it is
   run for exactly that: two elements, both live, one parked on a flag the other sets. */

test('the quiz example parks one element on a flag while the other runs, and releases it', async () => {
  const r = await runExample(3, { answers: ['paris'] });
  const box = r.byType('box');
  // The box's own script started when the utility did, not when the button was pressed,
  // and it is parked rather than finished: that is the whole claim on the tin.
  assert.equal(r.rt.running(), 1, 'one body is still live before anything is clicked, and it is the box waiting on its flag');
  assert.deepEqual(r.shown, [], 'and it has shown nothing yet, because the condition does not hold');

  r.rt.fire(r.byType('button').id, 'OnButtonClick');
  await tick(6);
  assert.equal(r.rt.valueOf('IsCorrect'), '1', 'the button set the flag');
  const texts = r.shown.map(([, v]) => v);
  assert.ok(texts.includes('What Is The Capital Of France?'), 'the quiz was put to the visitor');
  assert.ok(texts.includes('Correct!'), 'and the answer was right, case and all');
  assert.ok(texts.includes('The quiz is finished.'),
    'so the box that was parked on the flag woke up — a different element, with nothing calling it');
  assert.deepEqual(r.shown.filter(([id]) => id === box.id).map(([, v]) => v), ['The quiz is finished.'],
    'and the box showed only what its own script told it to');
  assert.deepEqual(r.rt.errors, []);
});

test('a wrong answer leaves the parked element parked, which is the point of a flag', async () => {
  const r = await runExample(3, { answers: ['London'] });
  r.rt.fire(r.byType('button').id, 'OnButtonClick');
  await tick(6);
  assert.equal(r.rt.valueOf('IsCorrect'), '0', 'the flag says the quiz is not settled');
  assert.ok(!r.shown.map(([, v]) => v).includes('The quiz is finished.'),
    'so the element waiting on it is still waiting, rather than having been let through');
  assert.equal(r.rt.running(), 1, 'and it is parked, not finished and not stuck in a spin');
  assert.deepEqual(r.rt.errors, [], 'waiting is not an error');
});

/* ============================ the wire to Sir Waffle ============================ */

test('the AI bridge reaches a model on this device, or a key, and nothing else', () => {
  const src = fs.readFileSync('utility-studio-ai.js', 'utf8');
  const local = src.match(/import \{([\s\S]*?)\} from '\.\/waffle-browser-ai\.js';/);
  assert.ok(local, 'it imports from the kitchen\u2019s AI module');
  assert.deepEqual(local[1].split(',').map(x => x.trim()).filter(Boolean).sort(),
    ['TEXT_MODELS', 'getSelectedTextModel', 'runBrowserInference', 'streamBrowserChat'],
    'the model table, the chosen model, the queue with its watchdog, and the local runtime \u2014 that is all of the device path');

  // Since 1.4 there is a second path, and it is the kitchen's own rather than a new one.
  // [^}] rather than [\s\S]: a lazy span would start at the first import in the file
  // and swallow the device path's list on the way to this one.
  const byok = src.match(/import \{([^}]*?)\} from '\.\/waffle-byok\.js';/);
  assert.ok(byok, 'and from the bring-your-own-key module, which is where the second path comes from');
  const brought = byok[1].split(',').map(x => x.trim()).filter(Boolean);
  for (const fn of ['loadByok', 'resolveByokSelection', 'streamByokChat']) {
    assert.ok(brought.includes(fn), `${fn} is reached through the module that owns it`);
  }
  assert.ok(brought.includes('redactSecrets') && brought.includes('heldKeys'),
    'and so is the redaction, because a provider can echo a key back inside its own error');

  // What the reversal does NOT allow. These were the point of the old refusal and they
  // are still the point: the bridge may use the kitchen's key path, it may not grow one.
  assert.ok(!/\bfetch\s*\(/.test(src), 'it makes no request of its own, so there is one wire and not two');
  assert.ok(!/localStorage/.test(src), 'it does not read storage directly either, so a saved key is parsed in exactly one place');
  assert.ok(!/new Headers|XMLHttpRequest|WebSocket/.test(src), 'and reaches the network by no other route');
});

test('a key answers when one is selected, and a device model answers when one is not', async () => {
  const { resolveStudioModel, studioAiSource } = await import('../utility-studio-ai.js');
  const byok = await import('../waffle-byok.js');

  // No key: the current model is a local one, exactly as it always was.
  window.localStorage.removeItem(byok.BYOK_LS_KEY);
  const local = resolveStudioModel({ kind: 'current' });
  assert.equal(local.path, 'local', 'with nothing saved, the device answers');
  assert.ok(AI_MODELS.some(m => m.id === local.id), 'and it is one of the kitchen\u2019s models');
  assert.equal(studioAiSource().kind, 'local', 'which is what the studio says on screen');

  // A key saved and selected: "the current model" now means that provider.
  const cfg = byok.withEntry(byok.emptyByokConfig(), {
    providerId: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-v1-do-not-leak-this'
  });
  cfg.selectedModel = byok.byokModelId('openrouter', 'some/provider-model');
  byok.saveByok(cfg);
  const keyed = resolveStudioModel({ kind: 'current' });
  assert.equal(keyed.path, 'byok', 'CurrentModel follows the selection in Settings, which is the whole meaning of it');
  assert.equal(keyed.model, 'some/provider-model', 'and it asks the provider\u2019s model, not one of ours');
  assert.match(studioAiSource().label, /some\/provider-model/, 'named on screen, so it is never invisible which one answered');

  // A model named by hand stays local, with or without a key. A shared utility must not
  // be able to spend somebody's credit on a model they never chose.
  const named = resolveStudioModel({ kind: 'named', id: AI_MODELS[1].id, label: AI_MODELS[1].label });
  assert.equal(named.path, 'local', 'a hand-named model is always a device model, even with a key selected');
  assert.equal(resolveStudioModel({ kind: 'named', spec: 'not a model' }), null,
    'and a name that is not one comes back as nothing, which the caller turns into a reason');

  window.localStorage.removeItem(byok.BYOK_LS_KEY);
});

test('a provider\u2019s error reaches the builder with the key taken out of it', async () => {
  const byok = await import('../waffle-byok.js');
  const { describeStudioAiFailure } = await import('../utility-studio-ai.js');
  const cfg = byok.withEntry(byok.emptyByokConfig(), {
    providerId: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-or-v1-do-not-leak-this'
  });
  byok.saveByok(cfg);
  const said = describeStudioAiFailure(new Error('401 Unauthorized, sent with sk-or-v1-do-not-leak-this'));
  assert.ok(!said.includes('sk-or-v1-do-not-leak-this'), 'the key itself is not in what gets shown');
  assert.match(said, /401/, 'while the provider\u2019s own reason survives, because that is the useful part');
  window.localStorage.removeItem(byok.BYOK_LS_KEY);
});

test('the model list the parser checks against is the kitchen\u2019s, not a copy of it', () => {
  assert.ok(AI_MODELS.length >= 10, `the kitchen has this many models (${AI_MODELS.length})`);
  for (const m of AI_MODELS) {
    assert.ok(m.id && m.label, 'each with an id and a label a person can write');
    assert.ok(typeof m.label === 'string' && m.label.length > 1, `and ${m.id} has a readable one`);
  }
  const studio = fs.readFileSync('utility-studio.js', 'utf8');
  assert.match(studio, /const AI_PARSE = \{ aiModels: AI_MODELS \};/,
    'one list, handed to the parser, rather than a second one written down in the studio');
  assert.ok(!/Qwen 2\.5 0\.5B/.test(studio.replace(/Response_[^\n]*/g, '')),
    'and no model name typed into the studio outside the example\u2019s own question');
});

test('Model: Current is resolved when the button is pressed, not when the utility was built', () => {
  const chosen = resolveAiModel({ kind: 'current' });
  assert.ok(chosen && chosen.id && chosen.label, 'it comes back as a real model');
  assert.ok(AI_MODELS.some(m => m.id === chosen.id), 'one of the kitchen\u2019s');
  assert.deepEqual(resolveAiModel({ kind: 'named', id: chosen.id, label: chosen.label }), chosen,
    'naming that model outright gives the same answer');
  assert.deepEqual(resolveAiModel({ kind: 'named', spec: chosen.label }), chosen,
    'and so does a spec the parser had no list to check against');
  assert.equal(resolveAiModel({ kind: 'named', spec: 'not a model' }), null,
    'while something that is not one comes back as nothing, which the caller turns into a reason');
  // deepEqual, not equal: resolving builds a fresh { id, label } each time, and two
  // objects with the same contents are not the same object.
  assert.deepEqual(resolveAiModel(null), chosen, 'no model at all means the current one');
});

test('an input element starts at the value it is showing, and a display element does not need one', () => {
  assert.equal(elementStartValue({ type: 'number-input', props: { min: 3 } }), '3', 'a number box starts at its smallest');
  assert.equal(elementStartValue({ type: 'slider', props: { min: 10 } }), '10', 'so does a slider');
  assert.equal(elementStartValue({ type: 'counter', props: { start: -4 } }), '-4', 'a counter starts where it says it starts');
  assert.equal(elementStartValue({ type: 'toggle', props: { on: true } }), 'on', 'a toggle is the word it shows');
  assert.equal(elementStartValue({ type: 'toggle', props: {} }), 'off', 'off unless it was declared on');
  assert.equal(elementStartValue({ type: 'picker', props: { options: 'red, green' } }), 'red', 'a picker starts on its first pill');
  assert.equal(elementStartValue({ type: 'text-input', props: { placeholder: 'type here' } }), '',
    'and a text box starts empty: a placeholder is a hint, not a value');
  assert.equal(elementStartValue({ type: 'box', props: { text: 'Hello' } }), undefined,
    'a display element has no starting value of its own — the runtime already reads its text');
  assert.equal(elementStartValue({ type: 'number-input', props: { min: 'not a number' } }), '0',
    'and a property that is not a number falls back rather than becoming NaN');
});

test('the studio\u2019s own preview runs a SirWaffle line, answer and all', async () => {
  const asked = [];
  const root = rootOf();
  const dispose = mountUtilityStudio(STUDIO_TOOL_ID, root, {
    askSirWaffle: async o => { asked.push(o); return 'Hello! I am well, thank you.'; }
  });
  disposers.push(() => dispose && dispose());
  click(byBtn('.us-gate .gbtn', 'Open it anyway'));
  const b = { root, dispose, get status() { return $('.us-status'); }, els: () => $$('.us-el'), side: n => $$('.us-side-btn').find(x => x.getAttribute('aria-label') === n) || null, mode: n => $$('.us-mode-btn').find(x => x.getAttribute('aria-label') === `${n} mode`) || null, el: t => $$('.us-el').find(x => x.dataset.type === t) || null };

  click(b.side('Project'));
  click(byBtn('.us-example .gbtn', 'Ask Sir Waffle'));
  click(b.mode('Preview'));
  await tick();
  const answer = b.el('box');
  assert.equal(answer.querySelector('.us-box-text').textContent, '', 'nothing has been asked yet');

  // The example asks whatever is in its question box, so type into it first — through
  // the field the studio drew, which is the only way a visitor can.
  const field = b.el('text-input').querySelector('.us-el-field');
  field.value = 'Hello! How are you?';
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  await tick();

  click(b.el('button').querySelector('.us-el-button'));
  await tick(4);
  assert.equal(asked.length, 1, 'the studio asked once');
  assert.equal(asked[0].prompt, 'Hello! How are you?', 'the question that was typed into the box');
  assert.equal(asked[0].elementId, b.el('button').dataset.id, 'and it said which element asked');
  assert.ok(asked[0].signal && typeof asked[0].signal.aborted === 'boolean',
    'it was handed a signal, so closing the studio can stop a question still being answered');
  assert.equal(answer.querySelector('.us-box-text').textContent, 'Hello! I am well, thank you.',
    'the answer is on the box the script routes it to');
  assert.notEqual(b.el('button').querySelector('.us-btn-label').textContent, 'Hello! I am well, thank you.',
    'and only there: displaying is an explicit act now, so the answer goes where the script sends it and nowhere else');
});

test('closing the studio mid-answer aborts the question instead of leaving a model running', async () => {
  let seen = null;
  let release = null;
  const held = new Promise(resolve => { release = resolve; });
  const root = rootOf();
  const dispose = mountUtilityStudio(STUDIO_TOOL_ID, root, {
    askSirWaffle: o => { seen = o; return held; }
  });
  click(byBtn('.us-gate .gbtn', 'Open it anyway'));
  click($$('.us-side-btn').find(x => x.getAttribute('aria-label') === 'Project'));
  click(byBtn('.us-example .gbtn', 'Ask Sir Waffle'));
  click($$('.us-mode-btn').find(x => x.getAttribute('aria-label') === 'Preview mode'));
  await tick();
  type($('.us-el[data-type="text-input"] .us-el-field'), 'Hello! How are you?');
  await tick();
  click($('.us-el[data-type="button"] .us-el-button'));
  await tick(4);
  assert.ok(seen, 'the question was asked');
  assert.equal(seen.signal.aborted, false, 'and is still being answered');

  dispose();
  assert.equal(seen.signal.aborted, true,
    'closing the tool stops the model rather than leaving it generating into a bench that no longer exists');
  release('too late');
  await tick();
});

test('leaving preview aborts it too, because the preview is what was running', async () => {
  let seen = null;
  let release = null;
  const held = new Promise(resolve => { release = resolve; });
  const root = rootOf();
  const dispose = mountUtilityStudio(STUDIO_TOOL_ID, root, { askSirWaffle: o => { seen = o; return held; } });
  disposers.push(() => dispose && dispose());
  click(byBtn('.us-gate .gbtn', 'Open it anyway'));
  click($$('.us-side-btn').find(x => x.getAttribute('aria-label') === 'Project'));
  click(byBtn('.us-example .gbtn', 'Ask Sir Waffle'));
  click($$('.us-mode-btn').find(x => x.getAttribute('aria-label') === 'Preview mode'));
  await tick();
  type($('.us-el[data-type="text-input"] .us-el-field'), 'Hello! How are you?');
  await tick();
  click($('.us-el[data-type="button"] .us-el-button'));
  await tick(4);
  assert.equal(seen.signal.aborted, false, 'answering');
  click($$('.us-mode-btn').find(x => x.getAttribute('aria-label') === 'Drag mode'));
  await tick();
  assert.equal(seen.signal.aborted, true, 'and going back to Drag stops it');
  release('too late');
  await tick();
});


/* ------------------------------------------------------------- the .bsu shelf */

/**
 * Captures what the kitchen's download was handed, the way the export test does: the blob
 * kept so the bytes can be read, and the anchor's `download` so the filename can be.
 */
async function captureDownloads(fn) {
  const made = [];
  const offered = [];
  const realCreate = globalThis.URL.createObjectURL;
  const realRevoke = globalThis.URL.revokeObjectURL;
  const originalCreate = window.document.createElement.bind(window.document);
  globalThis.URL.createObjectURL = blob => { made.push(blob); return `blob:studio/${made.length}`; };
  globalThis.URL.revokeObjectURL = () => {};
  window.document.createElement = tag => {
    const node = originalCreate(tag);
    if (String(tag).toLowerCase() === 'a') {
      node.click = () => offered.push({ name: node.download, blob: made[made.length - 1] });
    }
    return node;
  };
  try { await fn(); } finally {
    window.document.createElement = originalCreate;
    globalThis.URL.createObjectURL = realCreate;
    globalThis.URL.revokeObjectURL = realRevoke;
  }
  return offered;
}

/** Everything about a project except the element ids, which are random per build. */
const shape = p => ({
  name: p.name,
  version: p.version,
  stage: { ...p.stage },
  background: { ...p.background },
  elements: p.elements.map(e => ({ type: e.type, x: e.x, y: e.y, z: e.z, props: { ...e.props }, script: e.script }))
});

const shelfRow = title => $$('.us-library').find(
  r => r.querySelector('.us-library-name').textContent.trim() === title) || null;
const rowBtns = row => [...row.querySelectorAll('.gbtn')];

test('the .bsu library is a shelf in the Project panel, beside the four examples', () => {
  const b = bench();
  click(b.side('Project'));
  assert.equal($$('.us-example').length, STUDIO_EXAMPLES.length,
    'the examples are still their own list, with their own class, and their pinned length');
  const rows = $$('.us-library');
  assert.equal(rows.length, STUDIO_LIBRARY.length, 'and one row per utility on the shelf');
  const heading = $$('.us-panel .us-group-h').map(n => n.textContent).find(t => t.includes(`${PROJECT_EXT} library`));
  assert.ok(heading, 'there is a heading that calls it a library');
  assert.ok(heading.includes(String(STUDIO_LIBRARY.length)),
    `and it says how many are on it, read off the list rather than typed in: "${heading}"`);
  for (const row of rows) {
    const title = row.querySelector('.us-library-name').textContent.trim();
    const btns = rowBtns(row).map(n => n.textContent.trim());
    assert.equal(btns.length, 2, `${title}: download it, or open it — and those are two acts`);
    assert.ok(btns[0].includes(PROJECT_EXT), `${title}: the button that writes a file says which file it writes`);
    assert.equal(btns[1], 'Open it', `${title}: and the other one says it opens`);
    assert.ok(row.querySelector('.us-library-teaches').textContent.trim().length > 10,
      `${title}: says what it is on the shelf to teach, not only what it does`);
  }
});

test('downloading a library utility writes the .bsu and leaves the canvas alone', async () => {
  const b = bench();
  // Something of the visitor's own is on the canvas first, so "nothing changed" is a claim
  // about their work rather than about an empty stage.
  add(b, 'Button');
  add(b, 'White Box');
  click(b.side('Project'));
  const field = byLabel('.us-panel input', 'What this utility is called');
  field.value = 'Half Finished Thing';
  click(byBtn('.us-panel .gbtn', 'Rename'));
  const before = { els: b.els().length, stored: b.stored(), status: b.status.textContent };
  assert.ok(before.els >= 2, 'two of their own elements are on the canvas');
  assert.match(before.stored, /Half Finished Thing/, 'and it is theirs, by that name');

  const row = shelfRow('Split It Evenly');
  assert.ok(row, 'the row for Split It Evenly is on the shelf');
  const offered = await captureDownloads(() => click(rowBtns(row)[0]));

  assert.equal(offered.length, 1, 'one file was offered');
  assert.equal(offered[0].name, `split-it-evenly${PROJECT_EXT}`,
    'named for the utility, with nothing a filename cannot hold');
  assert.equal(offered[0].name, `${projectSlug('Split It Evenly')}${PROJECT_EXT}`,
    'and by the same rule the canvas export uses');

  const text = await offered[0].blob.text();
  const parsed = parseProject(text);
  assert.ok(parsed.ok, `the bytes are a project this studio can open again: ${parsed.message || ''}`);
  assert.deepEqual(shape(parsed.project), shape(buildLibraryProject('split-bill-evenly')),
    'and it is the same utility, element for element, script for script');
  assert.equal(parsed.project.version, PROJECT_VERSION, 'written at the version this studio writes');

  // The point of downloading without opening: taking a utility must not cost you yours.
  assert.equal(b.els().length, before.els, 'nothing was added to the canvas or taken off it');
  assert.equal(b.stored(), before.stored, 'and what this browser holds did not change either');
  assert.notEqual(b.status.textContent, before.status, 'the status did move, so the click was not silent');
  assert.match(b.status.textContent, /did not change/, 'and it says the canvas was left alone');
});

test('every utility on the shelf downloads as a .bsu that opens again', async () => {
  const b = bench();
  click(b.side('Project'));
  for (const entry of STUDIO_LIBRARY) {
    const row = shelfRow(entry.name);
    assert.ok(row, `${entry.id} has a row`);
    const offered = await captureDownloads(() => click(rowBtns(row)[0]));
    assert.equal(offered.length, 1, `${entry.id}: one file`);
    assert.equal(offered[0].name, `${projectSlug(entry.name)}${PROJECT_EXT}`, `${entry.id}: named for itself`);
    assert.ok(!/[^\x20-\x7e]/.test(offered[0].name), `${entry.id}: and the filename is plain ASCII, so no filesystem objects to it`);
    const parsed = parseProject(await offered[0].blob.text());
    assert.ok(parsed.ok, `${entry.id}: opens again — ${parsed.message || ''}`);
    assert.deepEqual(shape(parsed.project), shape(buildLibraryProject(entry.id)), `${entry.id}: and is the same utility`);
    assert.deepEqual(projectScriptProblems(parsed.project), [], `${entry.id}: with every script still parsing after the round trip`);
  }
});

test('opening a library utility puts it on the canvas', () => {
  const b = bench();
  click(b.side('Project'));
  click(rowBtns(shelfRow('Tip Calculator'))[1]);
  assert.equal(b.els().length, 7, 'and draws every element the utility has');
  assert.deepEqual(b.els().map(n => n.dataset.type), buildLibraryProject('tip-calculator').elements.map(e => e.type),
    'in the order the project puts them down — read off the project, not typed in here');
  assert.match(b.status.textContent, /every script parsing/, 'the status says so rather than leaving it implied');
  assert.match(b.stored(), /Tip Calculator/, 'and it is what this browser now holds');
  // Which is the difference between the two buttons on the row: this one did replace the
  // canvas, and the test above asserts the other one did not.
  assert.ok(!b.stored().includes('Half Finished Thing'), 'whatever was there before is gone, as opening always does');
});

test('an exported utility comes back with its elements still called what they were called', () => {
  // A bug in the shipped studio, found by the library shelf and pinned here on the four
  // examples because it was theirs before it was the shelf's.
  //
  // `serializeProject` writes every prop, and `parseProject` copied back only the ones a
  // type declares — and no type declares `name`, because a name is not a setting, it is
  // what a script calls the thing. So an exported Addition Calculator came back with
  // First, Second and Total renamed to Number Box, Number Box and White Box. The file
  // opened, every script parsed, nothing reported an error, and `DisplayInElement_Total`
  // had stopped resolving: the answer went to whatever element now answered to "White
  // Box". This is the assertion that makes that impossible to reintroduce quietly.
  for (const ex of STUDIO_EXAMPLES) {
    const before = ex.build();
    const round = parseProject(serializeProject(before));
    assert.ok(round.ok, `${ex.name} round-trips`);
    round.project.elements.forEach((el, i) => {
      assert.equal(el.props?.name ?? null, before.elements[i].props?.name ?? null,
        `${ex.name}: element ${i + 1} is still called what it was called`);
      assert.equal(nameOfElement(el), nameOfElement(before.elements[i]),
        `${ex.name}: and a script addresses it by the same name it did`);
    });
    const named = before.elements.filter(e => e.props?.name);
    assert.ok(named.length >= 1, `${ex.name} has at least one named element, so this is not vacuous`);
    // And the name a script uses is one a script can still find: every DisplayInElement_
    // in the project must address something that exists after the round trip.
    const addresses = new Set(
      before.elements.flatMap(e => [...String(e.script || '').matchAll(/DisplayInElement_([A-Za-z0-9_]+)/g)].map(m => m[1])));
    const available = new Set(round.project.elements.map(nameOfElement));
    for (const want of addresses) {
      assert.ok(available.has(want), `${ex.name}: the script addresses "${want}" and after a round trip something still answers to it`);
    }
  }
});

test('the shelf and the examples do not share a row count, because one may grow', () => {
  // Pinned separately from the shelf test above, because the reason is structural: the
  // examples have a length asserted elsewhere in this file and a list that is allowed to
  // grow cannot be counted by the same selector. Sharing a class would make that assertion
  // fail the first time a utility is added to the shelf, and the fix would look like
  // loosening a test rather than like a markup mistake.
  const b = bench();
  click(b.side('Project'));
  assert.ok(STUDIO_LIBRARY.length > STUDIO_EXAMPLES.length, 'the shelf is longer than the examples');
  assert.equal($$('.us-example').length, STUDIO_EXAMPLES.length, 'the examples count themselves');
  assert.equal($$('.us-library').length, STUDIO_LIBRARY.length, 'and the shelf counts itself');
  assert.equal($$('.us-example .us-library').length, 0, 'with neither nested inside the other');
});

/* ---------------------------------------------------------------- the workbench */

const vscTabs = () => $$('.us-vsc-tab');
const tabNamed = t => vscTabs().find(n => n.querySelector('.us-vsc-tab-name').textContent.trim() === t) || null;
const activeTab = () => { const n = $('.us-vsc-tab.is-active'); return n ? n.querySelector('.us-vsc-tab-name').textContent.trim() : null; };
const paneBtn = id => $$('.us-vsc-panebtn').find(n => n.dataset.pane === id) || null;
const openPane = id => click(paneBtn(id));
const statusItems = () => $$('.us-vsc-statusitem').map(n => [
  n.querySelector('.us-vsc-statuslabel').textContent.trim(),
  n.querySelector('.us-vsc-statusvalue').textContent.trim()
]);
const logLines = () => $$('.us-vsc-log-line').map(n => n.querySelector('.us-vsc-log-text').textContent);
const problemRows = () => $$('.us-vsc-problem-btn');
const crumbs = () => $$('.us-vsc-crumb').map(n => n.textContent.trim());

test('the studio is laid out as a workbench, around the four nodes it already had', () => {
  const b = bench();
  assert.ok($('.us-vsc-titlebar'), 'a title bar');
  assert.ok($('.us-vsc-workbench'), 'three columns under it');
  assert.ok($('.us-vsc-statusbar'), 'and a status bar under those');
  assert.equal($$('.us-body').length, 0, 'the old body region is gone rather than left behind unstyled');
  assert.equal($$('.us-head').length, 0, 'and so is the old header');
  // Moved, not replaced. Every draw function in the studio and every other test in this
  // file addresses these four nodes, so a rewrite of them would change what a script panel
  // is and not only where it sits.
  assert.ok($('.us-vsc-rail.us-sidebar'), 'the sidebar became the activity rail');
  assert.ok($('.us-vsc-workbench > .us-panel'), 'the panel is a column of the workbench');
  assert.ok($('.us-vsc-editor > .us-canvas > .us-stage-fit > .us-stage'),
    'and the canvas is still the stage inside its fitting wrapper, now in an editor region');
  assert.ok($('.us-vsc-statusbar > .us-status'), 'with the status line in the status bar');
  // The title bar names the file, and names it the way Export would write it.
  const file = $('.us-vsc-file').textContent;
  assert.match(file, /\.bsu$/, 'with the extension the studio writes');
  assert.equal(file, `${projectSlug(JSON.parse(b.stored()).name)}.bsu`,
    'the same string the export button would put on the file, so what is on screen and what lands in downloads agree');
  assert.equal($('.us-vsc-file').textContent, crumbs()[0], 'and the breadcrumb starts with it');
});

test('the rail hides section names by size, and does not delete them', () => {
  const b = bench();
  const btns = $$('.us-vsc-rail .us-side-btn');
  assert.ok(btns.length >= 5, `every section is on the rail, and there are ${btns.length}`);
  for (const btn of btns) {
    const name = btn.querySelector('.us-side-name');
    assert.ok(name, 'the name node is still in the markup');
    assert.ok(name.textContent.trim().length > 1, 'and still says something');
    assert.equal(btn.getAttribute('aria-label'), name.textContent.trim(),
      'the same words the icon hides, on the button that is actually pressed');
    assert.ok(btn.getAttribute('title'), 'and a tooltip, because five unlabelled icons are a rail only its author can use');
  }
  assert.ok($('.us-vsc-rail .us-side-modes'), 'the modes are pinned into the rail too');
  assert.equal($$('.us-vsc-rail .us-mode-btn').length, STUDIO_MODES.length, 'all five of them');

  // Hidden by size and not by `display: none`, which is a deletion a screen reader cannot
  // see past. Read out of the stylesheet rather than asserted from the markup, because the
  // markup is the same either way and the difference is entirely in the CSS.
  const css = fs.readFileSync('style.css', 'utf8');
  const rule = /\.us-vsc-rail \.us-side-name \{([^}]*)\}/.exec(css);
  assert.ok(rule, 'there is a rule that hides the rail\'s section names');
  assert.match(rule[1], /clip-path/, 'and it hides them by clipping');
  assert.ok(!/display:\s*none/.test(rule[1]), 'never by removing them from the tree');
});

test('a tab is an element whose script is open, and opening one is what selecting it in script mode does', () => {
  const b = bench();
  assert.equal(vscTabs().length, 1, 'one tab to start with: the file itself');
  assert.equal(activeTab(), `${projectSlug(JSON.parse(b.stored()).name)}.bsu`, 'and it is the active one');

  add(b, 'Button');
  add(b, 'White Box');
  assert.equal(vscTabs().length, 1, 'adding elements opens no tabs, because adding is not editing');

  // Dragging things around is not opening documents, and a tab per drag would be a tab
  // strip full of things nobody asked to have open.
  click(b.el('button'));
  assert.equal(vscTabs().length, 1, 'selecting in Drag mode opens nothing either');

  click(b.mode('WaffleScript'));
  click(b.el('button'));
  assert.equal(vscTabs().length, 2, 'selecting in WaffleScript mode opens the script as a document');
  assert.equal(activeTab(), 'Button', 'and makes it the active one');
  assert.match($('.us-panel-h').textContent, /WaffleScript · Button/, 'with the script editor showing it');
  assert.deepEqual(crumbs().slice(-2), ['Button', 'WaffleScript'], 'and the breadcrumb says which Button, in which mode');

  click(b.el('box'));
  assert.equal(vscTabs().length, 3, 'a second document opens beside the first');
  assert.equal(activeTab(), 'White Box', 'and the newest is the active one');

  // Clicking a tab is selecting that element: same act, two places to do it from.
  click(tabNamed('Button'));
  assert.equal(activeTab(), 'Button', 'the tab is now the active document');
  assert.ok(b.el('button').classList.contains('is-selected'), 'and its element is the selected one on the canvas');
  assert.match($('.us-panel-h').textContent, /WaffleScript · Button/, 'with its script in the editor');

  // The file tab is the canvas with nothing selected.
  click(vscTabs()[0]);
  assert.equal(activeTab(), `${projectSlug(JSON.parse(b.stored()).name)}.bsu`, 'back to the file');
  assert.equal($$('.us-el.is-selected').length, 0, 'and nothing is selected');
  assert.equal($('.us-stage').dataset.mode, 'drag', 'in Drag mode, because there is no document open to edit');
  assert.equal(vscTabs().length, 3, 'with both scripts still open, which is what makes them tabs');
});

test('deleting an element closes its tab, and no stale tab survives it', () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  click(b.mode('WaffleScript'));
  click(b.el('button'));
  click(b.el('box'));
  assert.equal(vscTabs().length, 3, 'two scripts open plus the file');

  click(b.mode('Erase'));
  click(b.el('box'));
  assert.equal(vscTabs().length, 2, 'and the deleted one\'s tab went with it');
  assert.equal(tabNamed('White Box'), null, 'not left pointing at an element that is gone');
  // What was active is gone, so the file is what is left active. Falling back to the next
  // open document instead would be a guess about which one somebody meant, and the guess
  // would be wrong often enough to be a surprise; the file tab is always there and always
  // means the canvas.
  assert.equal(activeTab(), `${projectSlug(JSON.parse(b.stored()).name)}.bsu`, 'back to the file');
  assert.ok(tabNamed('Button'), 'with the other script still open, because deleting one element is not closing everything');

  // The keyboard delete is a second route to the same act, and a tab list kept true in one
  // place is a list that is true; kept at each delete site it is a list with a stale tab in
  // it eventually. Erase mode leaves nothing selected — clicking in it deletes and then
  // clears the selection — so the Button has to be selected again first, in a mode where
  // clicking does not delete.
  click(b.mode('Drag'));
  click(b.el('button'));
  assert.ok(b.el('button').classList.contains('is-selected'), 'selected, without a script being opened for it');
  assert.equal(vscTabs().length, 2, 'and selecting in Drag mode still opens no tab');
  // On the canvas region, which is where the studio listens: the stage inside it is the
  // fixed pixel surface, and a key pressed over the padding around it still has to work.
  const canvasRegion = $('.us-canvas');
  canvasRegion.focus();
  canvasRegion.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
  assert.equal(vscTabs().length, 1, 'so deleting it closes the tab that was open for it');
  assert.equal(activeTab(), `${projectSlug(JSON.parse(b.stored()).name)}.bsu`, 'and the file is what is left');
  assert.match(b.status.textContent, /deleted/, 'with the deletion reported, as it always was');
});

test('the bottom panel lists every problem in the project, and clicking one opens the script it came from', () => {
  const b = bench();
  assert.deepEqual(WORKBENCH_PANES.map(p => p.id), ['problems', 'output'], 'two panes, and they are these two');
  assert.ok(paneBtn('problems').classList.contains('is-active'), 'Problems is the one that is open');
  assert.match($('.us-vsc-empty').textContent, /No problems/, 'and an empty project says so in words');

  add(b, 'Button');
  add(b, 'White Box');
  writeScript(b, 'button', 'OnButtonClick\nFunction.NotAWord(1)\nAlsoNotALine');
  const rows = problemRows();
  assert.equal(rows.length, 2, 'one row per error, not one per element that has them');
  assert.match(rows[0].querySelector('.us-vsc-problem-where').textContent, /Button · line 2/,
    'each saying whose it is and which line, which is the two things needed to go and fix it');
  assert.match(rows[1].querySelector('.us-vsc-problem-where').textContent, /line 3/);
  assert.match(rows[0].querySelector('.us-vsc-problem-what').textContent, /not in the library/,
    'and what is wrong with it, in the language\'s own words');
  assert.equal(paneBtn('problems').querySelector('.us-vsc-panecount').textContent, '2', 'with the count on the pane');

  // The tab carries the count rather than a dot: "this one is wrong" and "this one has two
  // things wrong in it" are different amounts of useful.
  const tab = tabNamed('Button');
  assert.ok(tab, 'the broken script is open as a document');
  assert.equal(tab.querySelector('.us-vsc-tab-count').textContent, '2', 'and its tab says how many');
  assert.match(tab.getAttribute('aria-label'), /2 problems/, 'which a screen reader is told as well');

  // Clicking a complaint goes to the line it came from. A list you have to hunt for the
  // source of is a list nobody reads.
  click(b.mode('Drag'));
  click(vscTabs()[0]);
  assert.equal(activeTab(), `${projectSlug(JSON.parse(b.stored()).name)}.bsu`, 'somewhere else first');
  click(rows[0]);
  assert.equal(activeTab(), 'Button', 'and the row opened its script');
  assert.ok(b.el('button').classList.contains('is-selected'), 'selected on the canvas');
  assert.match($('.us-panel-h').textContent, /WaffleScript · Button/, 'with the editor on it');

  // Fixing it clears the pane, which is the only proof the pane is reading the project
  // rather than a list it made once.
  writeScript(b, 'button', 'OnButtonClick\nDisplay_String.Fixed');
  assert.equal(problemRows().length, 0, 'and when the script parses the pane is empty again');
  assert.equal(paneBtn('problems').querySelector('.us-vsc-panecount').textContent, '0', 'with the count following it down');
  assert.equal(tabNamed('Button').querySelector('.us-vsc-tab-count'), null, 'and the tab\'s count going away entirely');
});

test('the Output pane is the history of what the studio has said, and the status line is still one sentence', () => {
  const b = bench();
  openPane('output');
  assert.ok(paneBtn('output').classList.contains('is-active'), 'and switching panes switches the body');

  add(b, 'Button');
  add(b, 'White Box');
  add(b, 'Text Label');
  const lines = logLines();
  assert.ok(lines.length >= 3, `every report is in the log, and there are ${lines.length}`);
  assert.match(lines[lines.length - 1], /Text Label added/, 'newest last, which is the end somebody reads');
  // The log starts when the studio opens, so the oldest line is its first report rather
  // than the first click — which is the useful end of it, because "what did this do when
  // it started" is a question the status line has long since stopped answering.
  assert.match(lines[0], /elements/, 'and the oldest line is the report the studio made when it opened');
  const added = lines.filter(l => /added/.test(l));
  assert.equal(added.length, 3, 'with all three additions in it');
  assert.deepEqual(added.map(l => /Button|White Box|Text Label/.exec(l)[0]), ['Button', 'White Box', 'Text Label'],
    'in the order they happened, which is the only thing a log is for');
  assert.ok($$('.us-vsc-log-time').every(n => /^\d\d:\d\d:\d\d$/.test(n.textContent)),
    'each with a clock on it, because a log without times cannot say which of two things happened first');

  // The point of there being two surfaces: the status line is the newest sentence and
  // nothing else, and the log is all of them. A status line that accumulated would be
  // unreadable by the third click, and a log that showed one line would not be a log.
  assert.match(b.status.textContent, /Text Label added/, 'the status line holds the newest one');
  assert.ok(!b.status.textContent.includes('Button added'), 'and only the newest one');
  assert.ok(lines.some(l => l.includes('Button added')), 'while the log still has the older ones');
});

test('the Output pane is bounded, and the end it drops is the one nobody reads', () => {
  const b = bench();
  openPane('output');
  const initial = logLines();
  assert.ok(initial.length >= 1, `the log starts when the studio opens, and it has ${initial.length} lines`);

  // The markers are the lines that name an element count, because those can never recur:
  // the count only grows, so "0 elements" is said once and by nothing else ever. Every
  // other line in the log repeats — adding a Button says the same sentence each time — and
  // a repeated sentence cannot tell you which end of a list was dropped. That is how a
  // mutant that kept the newest and threw away the oldest survived the first version of
  // this test: 212 clicks on one palette item produced 212 identical lines.
  const markers = initial.filter(l => /\u00b7 \d+ elements/.test(l));
  assert.ok(markers.length >= 1, `the opening report names the canvas, and ${markers.length} lines do`);
  assert.ok(markers.some(l => l.includes('0 elements')), 'starting from an empty one');

  // Three different additions, cycled, so the newest lines are distinguishable from each
  // other and the last one can be identified rather than merely counted.
  const names = ['Button', 'White Box', 'Text Label'];
  for (let i = 0; i < OUTPUT_LOG_MAX + 12; i += 1) click(b.palette(names[i % names.length]));
  const newest = b.status.textContent;
  assert.match(newest, /added/, 'the newest thing said is one of the additions');

  const lines = logLines();
  assert.equal(lines.length, OUTPUT_LOG_MAX,
    `it stops at the ceiling rather than growing for the life of the page: ${lines.length}`);
  assert.equal(paneBtn('output').querySelector('.us-vsc-panecount').textContent, String(OUTPUT_LOG_MAX),
    "and the pane's count is the log's length, not the number of things that were ever said");
  assert.equal(lines[lines.length - 1], newest, 'with the newest sentence last, which is the end somebody reads');
  for (const m of markers) {
    assert.ok(!lines.includes(m), `and the opening report is gone rather than kept: "${m.slice(0, 46)}"`);
  }
  // The survivors are recent, and this is the claim that a log keeping the wrong end
  // fails hardest: every element count still in the window is a large one, because the
  // small counts were said early and the early end is the end that went.
  const counts = lines.map(l => /\u00b7 (\d+) elements/.exec(l)).filter(Boolean).map(m => Number(m[1]));
  assert.ok(counts.length > 50, `the window is full of recent reports, and ${counts.length} of them are`);
  assert.ok(Math.min(...counts) >= 100,
    `and the oldest count still in it is ${Math.min(...counts)}, not one of the small early ones`);
});
test('the status bar reports the same five facts the Project panel does', () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  writeScript(b, 'button', 'OnButtonClick\nDisplay_String.Hello');
  click(b.mode('Drag'));

  const items = Object.fromEntries(statusItems());
  click(b.side('Project'));
  const panelText = $('.us-panel-scroll').textContent;

  assert.equal(items.elements, '2', 'how many elements there are');
  assert.match(panelText, new RegExp(`${items.elements} elements`), 'which is what the Project panel says too');
  assert.equal(items.scripts, '1', 'how many of them have a script');
  assert.match(panelText, new RegExp(`${items.scripts} of them have a script`), 'and the panel agrees');
  assert.equal(items.problems, '0', 'how many scripts do not parse');
  assert.match(panelText, /Every script parses/, 'with the panel saying the same thing in words');
  const bytes = Number(items['as a file'].replace(/[^0-9]/g, ''));
  assert.ok(bytes > 200, `and the file size, which is ${bytes} bytes`);
  assert.match(panelText, new RegExp(`${bytes.toLocaleString('en')} bytes as a file`), 'to the byte');

  // A status bar that invented its own summary would be a second opinion about the utility
  // and the two would drift, so the numbers are the panel's numbers read off the project.
  const project = JSON.parse(b.stored());
  assert.equal(Number(items.elements), project.elements.length, 'counted from the project itself');
  assert.equal(items['as a file'], `${serializeProject(project).length.toLocaleString('en')} B`,
    'and the size is what serialising it actually gives');
  assert.equal($('.us-vsc-statusitem.is-mode .us-vsc-statuslabel').textContent.trim(), 'Drag',
    'with the mode named, because a canvas where clicking sometimes moves a thing is a canvas nobody trusts');
});

test('a script that does not parse puts the count in the status bar and colours it', () => {
  const b = bench();
  add(b, 'Button');
  writeScript(b, 'button', 'OnButtonClick\nNope');
  const item = $$('.us-vsc-statusitem').find(n => n.querySelector('.us-vsc-statuslabel').textContent.trim() === 'problems');
  assert.equal(item.querySelector('.us-vsc-statusvalue').textContent, '1', 'one script is broken');
  assert.ok(item.classList.contains('has-problems'), 'and it is marked as the thing worth looking at');
  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /\.us-vsc-statusitem\.has-problems/, 'with a rule that does the marking, not only a class nothing draws');
});

test('picking a tab while the utility is running is refused, and says why', async () => {
  const b = bench();
  add(b, 'Button');
  add(b, 'White Box');
  click(b.mode('WaffleScript'));
  click(b.el('button'));
  assert.equal(vscTabs().length, 2, 'a script is open');
  click(b.mode('Preview'));
  await tick();
  const before = activeTab();
  click(tabNamed('White Box') || vscTabs()[0]);
  assert.equal(activeTab(), before, 'and the document did not change under a running utility');
  assert.match(b.status.textContent, /Preview is running/, 'which is said out loud rather than being a click that does nothing');
  click(b.mode('Drag'));
  await tick();
});

test('the workbench is not gated on the backup build, because there is no other build it could appear in', () => {
  // The studio's only door is the header button app.js renders under BACKUP_BUILD and binds
  // under the same flag, and another test in this file pins both halves of that. So a gate
  // inside the studio would be a branch nothing can take, and a reader would spend their
  // time working out what the public layout looks like. Asserted rather than left as a
  // comment, because "we decided not to gate this" is exactly the decision a later change
  // would quietly reverse by adding one.
  // What is asserted is that neither module asks the question, not that neither may spell
  // the flag: the workbench's own header names BACKUP_BUILD while explaining why there is
  // no gate on it, and a rule that forbade the explanation would be a rule against writing
  // the reason down. So: no import of build-mode.js, and no call.
  const asks = file => {
    const src = fs.readFileSync(file, 'utf8');
    return /from '\.\/build-mode\.js'/.test(src) || /\b(isBackupBuild|isPublicBuild)\s*\(/.test(src);
  };
  assert.ok(!asks('utility-studio.js'), 'the studio never asks which build it is in, so it has one layout and not two');
  assert.ok(!asks('utility-studio-workbench.js'), 'and neither does the workbench');
  assert.match(fs.readFileSync('utility-studio-workbench.js', 'utf8'),
    /there is no public kitchen this could appear in/,
    'with the reason written where somebody adding a gate would have to read past it');

  // Which is also why the layout is the layout: mount it and the workbench is there, with
  // no flag set on the document by this test.
  const b = bench();
  assert.ok($('.us-vsc-workbench'), 'the workbench is what the studio is');
  assert.equal(window.document.documentElement.dataset.backup, undefined,
    'and this test did not put the kitchen into the backup build to get it');
});

test('every workbench class is drawn by something and ruled by something', () => {
  // Both directions are silent failures. A class in a template with no rule renders
  // unstyled and every test still passes, because a test can find a node by a class that
  // nothing draws. A rule with no class is CSS nobody can delete, because nothing appears
  // to use it and removing it looks safe. Neither reports an error anywhere.
  const drawn = new Set([...fs.readFileSync('utility-studio-workbench.js', 'utf8')
    .matchAll(/us-vsc-[a-z-]+/g)].map(m => m[0]));
  const ruled = new Set([...fs.readFileSync('style.css', 'utf8')
    .matchAll(/\.(us-vsc-[a-z-]+)/g)].map(m => m[1]));
  assert.ok(drawn.size >= 30, `the workbench is a layout and draws ${drawn.size} classes`);
  assert.deepEqual([...drawn].filter(c => !ruled.has(c)), [],
    'nothing is drawn that has no rule, so nothing in it renders unstyled');
  assert.deepEqual([...ruled].filter(c => !drawn.has(c)), [],
    'and no rule is written for a class nothing draws');
  // And the one rule a screen reader depends on is there in the shape it has to be.
  assert.match(fs.readFileSync('style.css', 'utf8'), /\.us-vsc-rail \.us-side-name \{[^}]*clip-path/,
    'the rail hides names by clipping them, which is a hiding that still reads out');
});
