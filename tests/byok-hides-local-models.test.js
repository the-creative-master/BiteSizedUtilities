/**
 * With a key of your own answering, nothing on screen describes a model on this device.
 *
 * 1.3.11 fixed the line that said which model was answering and left everything around
 * it alone, and the result was a Settings page that named the key once at the top of a
 * grid of fourteen open models, each with its size, its quantisation and whether it had
 * been downloaded. One sentence does not undo a page. The complaint that produced this
 * file quoted a badge back — "Vision + Chat · never loaded here · 1562 MB with its
 * projector" — which is a model nobody had asked for, on a key that was answering.
 *
 * So the rule tested here is not "the right model is named" but "no local model is
 * named", and it is tested against every surface that could name one:
 *
 *   - the chat-model pills and their badges            (byok-panel.test.js, in a DOM)
 *   - the pre-cache panel and its fourteen rows        (below, in a DOM)
 *   - the runtime and quantisation pickers             (below, emptied and hidden)
 *   - the fallback-order list                          (below, behind the same button)
 *   - the "Local AI" box, which was not merely stale   (below, rewritten)
 *   - the chat badge and models button                 (ai-overlay-dom.test.js, in a DOM)
 *   - the writing tools' "Powered by" banner           (waffle-lock.test.js)
 *   - the idle download of weights nobody will use     (below, not started)
 *
 * All of them read one function. That is deliberate and it is tested: a key that hides
 * three of these and not the fourth is worse than one that hides none, because the page
 * still reads as being about local models and now also looks broken.
 *
 * The fallbacks are not deleted. They go behind one button, because they are still what
 * runs if the key does not answer, and hiding them so thoroughly that nobody could
 * choose one would be the opposite mistake.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM(
  '<!DOCTYPE html><html lang="en"><body><div id="settings-ai-precache"></div></body></html>',
  { url: 'https://the-creative-master.github.io/BiteSizedUtilities/', pretendToBeVisual: true }
);
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement',
  'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.fetch = async () => ({ ok: false, status: 501, json: async () => ({}), text: async () => '' });

const { byokSnapshot, byokSaveEntry, byokSelectModel, byokIdFor } = await import('../waffle-ai.js');
const { TEXT_MODELS, QUANT_PRESETS, offeredTextModels } = await import('../waffle-browser-ai.js');

const appSrc = fs.readFileSync('app.js', 'utf8');
const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');

const KEY = 'sk-hides-local-models-0123456789abcdef';

/* ------------------------- one answer, four surfaces ------------------------- */

test('one function decides, and every local surface reads it', () => {
  assert.match(appSrc, /function localModelsHidden\(\) \{\n\s*return Boolean\(byokSnapshot\(\)\.selected\) && !showLocalModelsAnyway;\n\}/,
    'a key answering, unless the visitor has pressed the button that asks for the fallbacks');
  assert.match(appSrc, /let showLocalModelsAnyway = false;/, 'and the asking is remembered in one place');
  assert.match(appSrc, /showLocalModelsAnyway = false;\n\s*renderSettingsModal\(\);/,
    'cleared every time the window is opened, so what is answering is the first thing on the page');

  // Counted rather than listed, so adding a fifth local surface without gating it
  // fails here instead of shipping.
  const gates = appSrc.match(/localModelsHidden\(\)/g) || [];
  assert.ok(gates.length >= 6, `every gate reads the same function (${gates.length} call sites)`);
  assert.equal(appSrc.match(/function localModelsHidden/g).length, 1, 'and there is only one of it');
});

/* ------------------------- the pre-cache panel, in a DOM ------------------------- */

/**
 * Lifted out of app.js the way byok-panel.test.js lifts the picker, for the same
 * reason: this is the surface with the most model names on it — one row per model with
 * a repository, each carrying a size in megabytes — and a template literal naming
 * something out of scope parses cleanly and throws on the first open.
 */
function liftFn(name) {
  const at = appSrc.indexOf(`\nfunction ${name}(`);
  assert.ok(at > -1, `${name} is still a top-level function in app.js`);
  let depth = 0;
  let end = at + 1;
  for (let i = at + 1; i < appSrc.length; i += 1) {
    if (appSrc[i] === '{') depth += 1;
    else if (appSrc[i] === '}') {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  return appSrc.slice(at + 1, end);
}

const escLine = appSrc.split('\n').find(line => line.startsWith('const esc = '));
assert.ok(escLine, 'app.js still defines its own escaper');
const precacheSrc = [liftFn('servedHere'), liftFn('renderPrecachePanel')].join('\n');
assert.ok(precacheSrc.includes('offeredTextModels()'), 'and this really lifted the panel that draws the rows');

const box = () => window.document.querySelector('#settings-ai-precache');
const drawPrecache = (() => {
  let disclosed = false;
  const fn = new Function(
    '$', 'offeredTextModels', 'precacheState', 'playPop', 'refreshPrecacheState', 'startPrecache',
    'stopAutoPrecache', 'clearPrecachedModels', 'removePrecachedModel', 'requestPersistentStorage',
    'localModelsHidden', 'isAutoPrecacheRunning',
    // It has to be called, not just lifted: a box that is empty because nothing ever
    // rendered into it passes an emptiness assertion and proves nothing.
    `${escLine}\nlet deviceFactsCache = null;\n${precacheSrc}\nreturn box => { renderPrecachePanel(); return box ? box.innerHTML : null; };`
  );
  const run = fn(
    sel => window.document.querySelector(sel),
    offeredTextModels,
    { entries: [], storage: null, served: {}, busy: null, busyDetail: '', auto: '', error: '' },
    () => {}, () => Promise.resolve(), () => Promise.resolve(), () => {}, () => Promise.resolve(),
    () => Promise.resolve(), () => Promise.resolve(),
    () => Boolean(byokSnapshot().selected) && !disclosed,
    () => false
  );
  return set => { disclosed = Boolean(set); return run(box()); };
})();

const PRECACHE_NAMES = offeredTextModels().filter(m => m.hfGgufRepo).map(m => m.label);

test('the pre-cache panel is emptied, not just hidden, while a key answers', () => {
  assert.ok(PRECACHE_NAMES.length >= 5, `there really are rows to hide (${PRECACHE_NAMES.length} models with a repository)`);

  // Drawn once with no key first, so the assertion below is against a panel that
  // really was holding rows and had them taken away.
  byokSelectModel('');
  assert.ok(drawPrecache(false).includes(PRECACHE_NAMES[0]), `${PRECACHE_NAMES[0]} is in the panel to begin with`);

  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  assert.equal(byokSelectModel(byokIdFor('openai', 'my-typed-model')).ok, true);

  const html = drawPrecache(false);
  assert.equal(html.trim(), '', 'the box holds nothing at all');
  // Hidden but still full would pass a look and fail the claim: the markup here is
  // built once and rendered into, so a section out of sight but holding fourteen rows
  // of names and sizes has not stopped describing local models.
  for (const name of PRECACHE_NAMES) assert.ok(!html.includes(name), `${name} is not in the panel`);
  assert.ok(!/MB/.test(html), 'and neither is a single download size');
});

test('with no key, the panel draws every row it always did', () => {
  byokSelectModel('');
  const html = drawPrecache(false);
  assert.ok(html.trim().length > 200, `the panel is back (${html.length} characters)`);
  for (const name of PRECACHE_NAMES) assert.ok(html.includes(name), `${name} is offered again`);
});

/* ------------------------- the rest of the section ------------------------- */

test('the runtime, quantisation and pre-cache sections are hidden with their headings', () => {
  // The heading goes with the section. "Quantization / File Size" above an empty box
  // still tells a visitor that this page is about downloading weights, which is the
  // thing the key made irrelevant.
  for (const label of ['Fallback / Runtime Mode', 'Quantization / File Size', 'Pre-cache Models On This Device']) {
    assert.match(appSrc, new RegExp(`<div class="settings-sub-label" data-local-only>${label.replace(/[/]/g, '\\/')}</div>`),
      `"${label}" is marked as being about local models`);
  }
  for (const id of ['settings-ai-exec-list', 'settings-ai-quant-list', 'settings-ai-precache']) {
    assert.match(appSrc, new RegExp(`id="${id}" data-local-only`), `and so is #${id}`);
  }
  assert.match(appSrc, /for \(const n of document\.querySelectorAll\('#settings-ai-section \[data-local-only\]'\)\) n\.hidden = hideLocal;/,
    'one pass hides all of them together');

  // Emptied as well as hidden, so the pills are not built at all.
  assert.match(appSrc, /const execList = \$\('#settings-ai-exec-list'\);\n\s*if \(execList && localModelsHidden\(\)\) \{\n\s*execList\.innerHTML = '';/,
    'no runtime pill is drawn');
  assert.match(appSrc, /const quantList = \$\('#settings-ai-quant-list'\);\n\s*if \(quantList && localModelsHidden\(\)\) \{\n\s*quantList\.innerHTML = '';/,
    'and no quantisation pill either, which is where the sizes and Q4_K_M labels live');
});

test('the fallback order goes behind the same button', () => {
  assert.match(appSrc, /function renderFallbackOrder\(\) \{[\s\S]{0,220}?if \(localModelsHidden\(\)\) return;/,
    'the order is not built while a key answers');
  assert.match(appSrc, /const fbWrap = \$\('#settings-fallback-wrap'\);[\s\S]{0,320}?fbWrap\.hidden = hideLocal;/,
    'and the section is hidden');
  assert.match(appSrc, /if \(fbLabel\?\.classList\.contains\('settings-sub-label'\)\) fbLabel\.hidden = hideLocal;/,
    'with its heading, found as the sibling it is rather than by adding an attribute a test pins against');

  // It names runtimes rather than models, but it is the same question — what happens
  // on this device if the key does not answer — so it is not left out on its own.
  assert.ok(!QUANT_PRESETS.some(q => /WLlama|ONNX/.test(q.label)), 'the runtimes are not quantisations');
});

test('the Local AI box is rewritten, because it stops being true', () => {
  // This one is not a stale label. "Waffle AI runs entirely on this device" and
  // "Nothing you type is uploaded" are both true of the local models and both false of
  // a prompt sent to a provider over the network on a key the visitor pasted in, and a
  // privacy claim that has quietly stopped applying is worse than a wrong file size.
  assert.match(appSrc, /id="settings-ai-box-head">⚠ Local AI</, 'the heading is addressable');
  assert.match(appSrc, /id="settings-ai-box-copy">\$\{esc\(AI_WARNING_SHORT\)\}</, 'and so is the sentence');
  assert.match(appSrc, /boxHead\.textContent = hideLocal \? '\\u\{1F511\} Your key' : '\\u26a0 Local AI';/,
    'it says whose key this is rather than claiming everything stays on the device');
  assert.match(appSrc, /Your prompt and its answer go to that provider over the network/,
    'and it says where the prompt actually goes');
  assert.match(appSrc, /: AI_WARNING_SHORT;/, 'the original sentence is put back when there is no key');
  assert.match(appSrc, /\$\('#settings-device-pill'\)\.hidden = hideLocal;\n\s*\$\('#settings-ai-warning-open'\)\.hidden = hideLocal;/,
    'the WebGPU pill and the button that opens the long local-AI warning go with it');
});

/* ------------------------- the part that is not a label ------------------------- */

test('weights are not downloaded in the background for a key that is answering', () => {
  // Everything above is a sentence on a screen. This one spends a visitor's storage
  // and, on a metered connection, their data: an idle callback that plans and starts
  // fetching open-weight GGUF files for models sitting behind the key in the chain and
  // possibly never reached. "They are the fallback" does not need a gigabyte fetched
  // in advance to stay true.
  assert.match(aiSrc, /export async function warmupWaffleAI\(\)/, 'the warmup is still there for a local run');
  assert.match(appSrc, /const kickAutoPrecache = \(\) => \{\n\s*if \(isAutoPrecacheRunning\(\)\) return;\n(?:[^\n]*\n){0,14}?\s*if \(byokSnapshot\(\)\.selected\) return;/,
    'and the automatic pre-cache does not start while a key answers');
  assert.ok(!/force:\s*true/.test(appSrc.slice(appSrc.indexOf('const kickAutoPrecache'), appSrc.indexOf('const kickAutoPrecache') + 900)),
    'not forced past its own guard either');
});

test('the disclosure is the way back, and it is one button', () => {
  assert.match(appSrc, /id="settings-show-local-models">Show what runs if the key does not answer</,
    'named for what it does');
  assert.match(appSrc, /showLocalModelsAnyway = true;\n\s*playPop\(600\);\n\s*renderSettingsModal\(\);/,
    'pressing it redraws the whole section, so all four surfaces come back at once');
  assert.match(appSrc, /id="settings-hide-local-models">Hide them again</, 'and it can be put away');

  // The image picker is deliberately not in any of this. A key is text: /imagine runs
  // on this device whatever else is answering, so hiding the image models would hide
  // the only thing on the page that is still true.
  assert.ok(!/settings-ai-image-list" data-local-only/.test(appSrc), 'the image models stay visible');
  assert.match(appSrc, /<div class="settings-sub-label">Image AI Model<\/div>/, 'under an unhidden heading');
  assert.ok(TEXT_MODELS.some(m => m.label.includes('MiniCPM')), 'the model this file was written about is still in the table');
});
