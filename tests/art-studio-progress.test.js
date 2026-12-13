/**
 * The Art Studio keeps the drawing.
 *
 * A painting is not a field, so the layer that keeps every utility's fields cannot see
 * any of it: what is on screen is a stack of offscreen canvases, and the studio already
 * knew how to turn that stack into one string because saving a project to disk is the
 * same job. So the browser keeps the same string a file holds, and reads it back through
 * the same reader, and a drawing that comes back from storage arrives exactly the way one
 * arrives from disk.
 *
 * The pixels are the expensive part and the part that does not fit: a layer travels as a
 * PNG data URL, and a real painting on a real canvas is bigger than a browser's storage
 * has room for. What that means is a ceiling, a sentence said once when the ceiling is
 * hit, and a pointing at the Save project button that was already here — not a promise
 * that everything is kept.
 *
 * Mounted for real in jsdom, with a drawing surface that accepts anything and remembers
 * nothing: the assertions are about what comes back on screen, not about pixels.
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="root"></div></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node', 'Image', 'Blob', 'File', 'FileReader', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });
if (!window.URL.createObjectURL) window.URL.createObjectURL = () => 'blob:stub';
if (!window.URL.revokeObjectURL) window.URL.revokeObjectURL = () => {};
assert.equal(globalThis.localStorage, window.localStorage,
  'the store under test is the page’s, or every assertion below is about nothing');

/* A drawing surface that accepts anything and remembers nothing. The studio composites
   through it on the way in, and returning null would fail the mount for a reason that
   has nothing to do with keeping a drawing. */
window.HTMLCanvasElement.prototype.getContext = () => ({
  fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: '', font: '', textAlign: '',
  filter: '', imageSmoothingEnabled: true, shadowBlur: 0, shadowColor: '', lineCap: '', lineJoin: '', miterLimit: 1,
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, closePath() {}, moveTo() {},
  lineTo() {}, stroke() {}, fill() {}, arc() {}, arcTo() {}, rect() {}, roundRect() {}, ellipse() {},
  quadraticCurveTo() {}, bezierCurveTo() {}, save() {}, restore() {}, setTransform() {},
  translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, drawImage() {},
  putImageData() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  createImageData: () => ({ data: new Uint8ClampedArray(4) }),
  measureText: () => ({ width: 0 }), createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => ({})
});
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,iVBORw0KGgo=';

const {
  createDoc, serializeProject, parseProject, readKeptProject, MAX_KEPT_ART_CHARS, PROJECT_VERSION
} = await import('../art-studio-layers.js');
const { saveToolDeep, readToolDeep, MAX_RECORD_CHARS, progressKey } = await import('../tool-progress.js');
const { mountTextArt } = await import('../tools-text-art.js');
const uiSrc = fs.readFileSync('tools-text-art.js', 'utf8');

const ART_ID = 'art-studio';
const root = () => window.document.querySelector('#root');
const $$ = sel => [...window.document.querySelectorAll(sel)];

/** A project written by hand, the way the studio would have written it. */
function projectOf({ name = 'Kept drawing', width = 512, height = 256, layers, activeId }) {
  return serializeProject({
    version: PROJECT_VERSION, name, width, height, seq: layers.length,
    layers, activeId: activeId ?? layers[layers.length - 1].id
  }, new Map(layers.map(l => [l.id, 'data:image/png;base64,iVBORw0KGgo='])));
}

const layer = (id, name, extra = {}) => ({ id, name, visible: true, locked: false, opacity: 100, blend: 'source-over', ...extra });

function mount() {
  root().replaceChildren();
  const ok = mountTextArt(ART_ID, root());
  assert.equal(ok, true, 'the studio mounts');
  return root();
}

/** The names in the layer panel, top first, which is the order the studio lists them. */
const layerNames = () => $$('[aria-label="Layers"] [role="listitem"]').map(n => n.textContent);
const layerPanelText = () => window.document.querySelector('[aria-label="Layers"]')?.textContent ?? '';
const fieldValue = label => {
  const wrap = $$('.gfield').find(f => f.querySelector(':scope > .gfield-label')?.textContent.trim() === label);
  return wrap?.querySelector('input')?.value ?? null;
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  root().replaceChildren();
});

/* ------------------------------- what the reader trusts ------------------------------ */

test('a drawing the studio wrote is a drawing the reader recognises', () => {
  const text = projectOf({ layers: [layer('L1', 'Sky'), layer('L2', 'Ground', { visible: false, opacity: 40, blend: 'multiply' })] });
  assert.equal(readKeptProject({ art: text }), text, 'handed back whole, to be read by the authority on projects');

  const parsed = parseProject(readKeptProject({ art: text }));
  assert.equal(parsed.doc.name, 'Kept drawing');
  assert.equal(parsed.doc.width, 512);
  assert.equal(parsed.doc.height, 256);
  assert.deepEqual(parsed.doc.layers.map(l => l.name), ['Sky', 'Ground']);
  assert.equal(parsed.doc.layers[1].visible, false, 'a hidden layer is still hidden');
  assert.equal(parsed.doc.layers[1].opacity, 40, 'and keeps its opacity');
  assert.equal(parsed.doc.layers[1].blend, 'multiply', 'and its blend mode');
  assert.equal(parsed.doc.activeId, 'L2', 'with the same layer selected');
  assert.equal(parsed.images.size, 2, 'and both layers brought their pixels');
});

test('anything that is not a drawing is refused before it is parsed', () => {
  const refusals = [
    ['nothing kept', null],
    ['not an object', 'a drawing'],
    ['no drawing in it', { fields: {} }],
    ['not a string', { art: 42 }],
    // Over the ceiling with the magic still in its head, so the ceiling is the only thing
    // refusing it: a megabyte of 'x' would be turned away by the magic check instead and
    // the number below would never be the reason.
    ['too big even though it looks like a project', { art: projectOf({ layers: [layer('L1', 'Sky')] }).slice(0, 120) + 'A'.repeat(MAX_KEPT_ART_CHARS) }],
    ['a megabyte of something else', { art: 'x'.repeat(MAX_KEPT_ART_CHARS + 1) }],
    ['json that is not a project', { art: JSON.stringify({ magic: 'something-else', layers: [] }) }]
  ];
  for (const [why, deep] of refusals) assert.equal(readKeptProject(deep), null, `refused: ${why}`);
});

test('the ceiling on a kept drawing is under the ceiling on the record that holds it', () => {
  // Two modules, one promise. A drawing allowed to be bigger than the store can hold is
  // a drawing that is accepted by the reader and then refused by the writer, which is the
  // failure nobody can see: everything looks kept until the next visit.
  assert.ok(MAX_KEPT_ART_CHARS < MAX_RECORD_CHARS,
    `${MAX_KEPT_ART_CHARS} kept art against ${MAX_RECORD_CHARS} for the whole record, which also holds this utility's fields`);
});

test('a drawing too big for the store is refused whole, and nothing half-written is left behind', () => {
  const huge = projectOf({ layers: [layer('L1', 'Sky')] }).replace('iVBORw0KGgo=', 'A'.repeat(MAX_RECORD_CHARS));
  const written = saveToolDeep(ART_ID, { art: huge });
  assert.deepEqual({ ok: written.ok, reason: written.reason }, { ok: false, reason: 'too-big' },
    'refused in words rather than thrown at the studio');
  assert.equal(readToolDeep(ART_ID), null, 'and the store still holds nothing, rather than a drawing with a hole in it');
});

/* --------------------------------- the studio itself -------------------------------- */

test('a drawing kept in the browser is on the screen when the studio opens again', () => {
  saveToolDeep(ART_ID, { art: projectOf({ layers: [layer('L1', 'Sky'), layer('L2', 'Ground', { visible: false, locked: true })] }) });
  mount();

  const panel = layerPanelText();
  assert.ok(panel.includes('Ground'), 'the layer that was on top is named on the panel');
  assert.ok(panel.includes('Sky'), 'and so is the one underneath it');
  assert.equal(fieldValue('Width (px)'), '512', 'the canvas it was painted on');
  assert.equal(fieldValue('Height (px)'), '256');
});

test('a first visit gets a blank studio, and says so', () => {
  mount();
  assert.equal(readToolDeep(ART_ID), null, 'nothing is kept before anything is drawn');
  const panel = layerPanelText();
  assert.ok(!panel.includes('Ground'), 'no drawing from nowhere');
  assert.match(window.document.querySelector('[role="status"]')?.textContent ?? '', /Art Studio \(with layers\) ready/,
    'and the studio introduces itself, which it does not do when it has just handed somebody their drawing back');
});

test('a kept drawing this build cannot read opens a blank studio rather than an error', () => {
  // A project with the right magic and the right version, but two layers that share an
  // id: the reader accepts it, and the authority on projects refuses it.
  const bad = projectOf({ layers: [layer('L1', 'Sky'), layer('L1', 'Also Sky')] });
  saveToolDeep(ART_ID, { art: bad });
  mount();
  assert.equal(readToolDeep(ART_ID).art, bad, 'the record is still there');
  assert.ok(!layerPanelText().includes('Also Sky'), 'and none of it is on screen');
  const status = window.document.querySelector('[role="status"]')?.textContent ?? '';
  assert.match(status, /Art Studio \(with layers\) ready/, 'the studio opens, because nobody chose this file');
  assert.ok(!/Error/.test(status), 'and it does not report an error for a drawing it was never told to open');
});

test('leaving the studio keeps the drawing, without waiting for the debounce', () => {
  mount();
  assert.equal(readToolDeep(ART_ID), null, 'nothing kept by mounting alone');

  window.document.querySelector('.tool-form').dispatchEvent(new window.Event('tool-dispose'));
  const kept = readKeptProject(readToolDeep(ART_ID));
  assert.ok(kept, 'the drawing was written down on the way out');
  const parsed = parseProject(kept);
  assert.equal(parsed.doc.layers.length, 1, 'the one layer a new studio has');
  assert.equal(parsed.doc.width, 1024, 'on the canvas it opened with');
});

test('both doors to the studio keep the drawing under one name', () => {
  saveToolDeep(ART_ID, { art: projectOf({ layers: [layer('L1', 'Through the other door')] }) });
  root().replaceChildren();
  assert.equal(mountTextArt('art-studio-layers', root()), true, 'the retired id still opens the same studio');
  assert.ok(layerPanelText().includes('Through the other door'),
    'and finds the drawing kept under the catalogue id, because the two doors are one room');
});

/* ------------------------------ the wiring, and why it is there ----------------------- */

test('one serialization with two destinations, and one adoption with two arrivals', () => {
  assert.match(uiSrc, /function projectText\(\) \{[\s\S]{0,400}?return serializeProject\(doc, images\);/,
    'the drawing is turned into a string in exactly one place');
  const saves = uiSrc.match(/projectText\(\)/g) || [];
  assert.equal(saves.length, 3, 'defined once and used by both the file button and the browser');
  assert.match(uiSrc, /async function saveProject\(\) \{\s*\n\s*const json = projectText\(\);/, 'the file it writes to disk');
  assert.match(uiSrc, /function keepProject\(\) \{[\s\S]{0,200}?text = projectText\(\);/, 'and the copy the browser keeps');

  assert.match(uiSrc, /^ {2}function adoptProject\(parsed\) \{$/m,
    'the document swap is not async, so there is no moment where the studio is half-way between two drawings — anchored to the line, because `async function adoptProject` still contains this substring');
  assert.match(uiSrc, /^ {2}async function paintImages\(images\) \{$/m, 'and only the pixels are awaited');
  assert.equal((uiSrc.match(/adoptProject\(parsed\)/g) || []).length, 3,
    'defined once, and called by the file path and the kept path alike');
});

test('the save is debounced, flushed on the way out, and quiet unless it cannot', () => {
  assert.match(uiSrc, /const ART_KEEP_DEBOUNCE = 1500;/, 'a second and a half after the last stroke');
  assert.match(uiSrc, /for \(const type of \['pointerup', 'click', 'input', 'change'\]\) ctx\.form\.addEventListener\(type, keepSoon\);/,
    'one listener per kind of edit on the studio’s own panel, in the bubble phase, so the save reads the drawing after whichever handler just changed it');
  assert.match(uiSrc, /ctx\.form\.addEventListener\('tool-dispose', \(\) => \{\s*\n\s*if \(keepTimer !== null\) \{ clearTimeout\(keepTimer\); keepTimer = null; \}\s*\n\s*keepProject\(\);/,
    'and the kitchen’s own going-away signal flushes it, because waiting for the debounce would lose the last second and a half of the drawing');
  assert.match(uiSrc, /if \(written\.ok \|\| saidCannotKeep\) return;/, 'said once, not after every stroke');
  assert.match(uiSrc, /too big for the browser to keep between visits — use 💾 Save project/,
    'and the sentence points at the button that was already the right home for a drawing this size');
  assert.match(uiSrc, /try \{ text = projectText\(\); \} catch \{ return; \}/,
    'a page with no canvas has no drawing to keep, and that is not an error worth throwing');
  assert.match(uiSrc, /saveToolDeep\(progressId, \{ art: text \}\)/,
    'written under the same name it is read from, which is the whole of what makes it come back');
});
