// Experimental WLlama Optimizations, 1.4.1: one switch, in one build, moving one
// number in the loader.
//
// The interesting failures here are all silent. A knob that is on by default
// changes what every visitor gets without anybody asking for it. A knob that
// touches `n_ctx` quietly invalidates every fit check in waffle-browser-ai.js,
// because those checks budget prompt+reply against the window. And a switch
// drawn into the public kitchen's settings would advertise a control that build
// does not have, in a section a test already pins as unconditional.
//
// So: what the number is when nobody has touched anything, what it becomes when
// somebody has, what it is not allowed to reach, and where the switch may appear.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  getWllamaTurbo,
  setWllamaTurbo,
  wllamaBatch
} from '../waffle-browser-ai.js';

const appSrc = fs.readFileSync('app.js', 'utf8');
const aiSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');

/** The batch sizes 1.4 shipped, per path. Off must reproduce these exactly. */
const SHIPPED = { gpu: 256, cpu: 128 };

/**
 * Run `fn` against a fresh in-memory localStorage, then put back whatever was
 * there. Node's `localStorage` is a getter-only global when it exists at all, so
 * it is replaced rather than assigned to, and restored in `finally` because a
 * later test in this file reads the real (absent) one on purpose.
 */
function withStore(fn) {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => (store.has(String(k)) ? store.get(String(k)) : null),
      setItem: (k, v) => store.set(String(k), String(v)),
      removeItem: k => store.delete(String(k)),
      clear: () => store.clear(),
      key: i => [...store.keys()][i] ?? null,
      get length() { return store.size; }
    }
  });
  try {
    return fn(store);
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
    else delete globalThis.localStorage;
  }
}

/* ------------------------- what the knob actually is ------------------------- */

test('off is the default, and off is exactly what 1.4 shipped', () => {
  withStore(store => {
    assert.equal(getWllamaTurbo(), false, 'nothing stored means off');
    assert.equal(store.size, 0, 'reading the preference writes nothing');
    assert.equal(wllamaBatch(true), SHIPPED.gpu, 'the WebGPU path keeps its 256');
    assert.equal(wllamaBatch(false), SHIPPED.cpu, 'and the CPU path its 128');
  });
});

test('with no localStorage at all, the answer is still off', () => {
  // A browser in private mode, or a document whose storage throws: `readPref`
  // swallows it and falls back. The fallback has to be the shipped behaviour, not
  // the aggressive one — this is the difference between "off unless asked" and
  // "on unless asked", and only one of those is safe to ship by default.
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }
  });
  try {
    assert.equal(getWllamaTurbo(), false, 'a storage that throws is not a yes');
    assert.equal(wllamaBatch(true), SHIPPED.gpu);
    assert.equal(wllamaBatch(false), SHIPPED.cpu);
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
    else delete globalThis.localStorage;
  }
});

test('on multiplies the batch on both paths, and off puts it back', () => {
  withStore(store => {
    setWllamaTurbo(true);
    assert.equal(getWllamaTurbo(), true, 'the switch reports what was set');
    assert.equal(store.get('bite-ai-wllama-turbo'), 'true', 'and it is the switch that stored it');
    assert.equal(wllamaBatch(true), SHIPPED.gpu * 4, 'WebGPU asks for four times the batch');
    assert.equal(wllamaBatch(false), SHIPPED.cpu * 4, 'and so does the CPU path');

    setWllamaTurbo(false);
    assert.equal(getWllamaTurbo(), false);
    assert.equal(wllamaBatch(true), SHIPPED.gpu, 'switching back is the whole point of a switch');
    assert.equal(wllamaBatch(false), SHIPPED.cpu);
  });
});

test('the loader asks the switch, not a literal', () => {
  assert.match(aiSrc, /n_batch: wllamaBatch\(gpu\),/, 'the load parameters read the preference');
  assert.ok(!/n_batch: gpu \? 256 : 128/.test(aiSrc),
    'the hard-coded pair is gone from the loader, so it cannot disagree with the switch');
  assert.match(aiSrc, /export function wllamaBatch\(gpu\) \{/, 'the function is exported for this file to check');
});

test('it moves the batch and nothing else in the load parameters', () => {
  // `n_ctx` is the window every fit check budgets against; `n_threads` is pinned
  // by the isolation rules. The switch is allowed to reach neither.
  assert.match(aiSrc, /n_ctx: gpu \? WLAMA_CTX_GPU : WLAMA_CTX_CPU,/,
    'the context window still comes from the constants, unchanged');
  assert.ok(!/n_ctx:[^\n]*wllamaBatch/.test(aiSrc), 'and the switch is nowhere near it');
  assert.match(aiSrc, /n_gpu_layers: gpu \? 99 : 0,/, 'the GPU offload is untouched');
  assert.match(aiSrc, /Math\.min\(4, Math\.floor\(\(diag\.cores \|\| 2\) \/ 2\)\)/,
    'so is the thread count');

  const body = aiSrc.slice(aiSrc.indexOf('export function wllamaBatch(gpu) {'));
  const fn = body.slice(0, body.indexOf('\n}'));
  assert.match(fn, /gpu \? 256 : 128/, 'the shipped pair lives here now, as the base');
  assert.match(fn, /shipped \* 4/, 'and on multiplies that base');
  assert.ok(!/WLAMA_CTX|n_ctx|n_threads/.test(fn), 'the function itself only knows about the batch');
});

/* ------------------------------ where it appears ------------------------------ */

test('the switch is Backup Kitchen markup, and the public kitchen gets nothing', () => {
  // The negated class is what makes this mean something: without it a lazy span
  // would happily start at the studio button's gate three hundred lines earlier and
  // the assertion would pass while proving nothing about this row.
  assert.match(appSrc, /\$\{BACKUP_BUILD \? `(?:(?!\$\{BACKUP_BUILD)[\s\S])*?id="settings-wllama-exp"(?:(?!` : ''\})[\s\S])*?` : ''\}/,
    'the row is inside its own backup-build branch, with an empty else');
  const i = appSrc.indexOf('id="settings-wllama-exp"');
  assert.ok(i > 0, 'the container is there at all');
  assert.ok(appSrc.lastIndexOf('${BACKUP_BUILD ? `', i) > appSrc.lastIndexOf('` : \'\'}', i),
    'and the nearest gate before it opened rather than closed');

  // The AI settings section is pinned elsewhere as unconditional — the model menu,
  // the device pill and the pre-cache panel all have to survive the build split.
  // `${BACKUP_BUILD ? ` is the gate the studio button already uses; the one this
  // counts is the other spelling, which must stay at exactly one.
  const section = appSrc.slice(
    appSrc.indexOf('<div class="gfield settings-ai-section"'),
    appSrc.indexOf('<div class="settings-overlay" id="english-warning-overlay"')
  );
  assert.ok(section.includes('settings-wllama-exp'), 'the row lives inside the AI section');
  assert.ok(!section.includes('${isBackupBuild()'), 'and that section still names no build check');
  assert.equal(appSrc.split('${isBackupBuild() ? `').length - 1, 1,
    'the banner is still the only markup gated on the function call');
});

test('it hides with the rest of the local-model settings', () => {
  // It is a WLlama knob. WLlama is not what answers once a key is, so the row goes
  // behind the same flag as the runtime, quantisation and pre-cache rows instead of
  // staying visible to describe an engine that is no longer in use.
  assert.match(appSrc, /<div class="settings-sub-label" data-local-only>Experimental WLlama Optimizations<\/div>/,
    'the heading is marked as being about local models');
  assert.match(appSrc, /id="settings-wllama-exp" data-local-only/, 'and so is the row under it');
  assert.match(appSrc, /for \(const n of document\.querySelectorAll\('#settings-ai-section \[data-local-only\]'\)\) n\.hidden = hideLocal;/,
    'which the existing pass hides along with the others');
});

test('the row is drawn by renderSettingsModal, so a build without it no-ops', () => {
  assert.match(appSrc, /const expWrap = \$\('#settings-wllama-exp'\);\n\s*if \(expWrap\) \{/,
    'the container is looked up and guarded, because in the public build it does not exist');
  const block = appSrc.slice(appSrc.indexOf('const expWrap = $(\'#settings-wllama-exp\');'));
  const drawn = block.slice(0, block.indexOf('const themeList = $(\'#settings-theme-list\');'));
  assert.match(drawn, /const turboOn = getWllamaTurbo\(\);/, 'it reads the preference it is drawing');
  assert.match(drawn, /class="gtoggle \$\{turboOn \? 'is-on' : ''\}"/, 'using the kitchen switch, not a new control');
  assert.match(drawn, /aria-pressed="\$\{turboOn\}"/, 'which says which way it is set');
  assert.match(drawn, /setWllamaTurbo\(!turboOn\);/, 'and flips it on click');
  assert.match(drawn, /renderSettingsModal\(\);/, 'then redraws, so the label cannot go stale');
  assert.match(drawn, /playPop\(600\);/, 'with the sound the other switches make');
});

test('the pinned Fallback Order pair is still adjacent, with the new row after it', () => {
  assert.match(appSrc, /<div class="settings-sub-label">Fallback Order \(Experienced Users Only\)<\/div>\s*<div id="settings-fallback-wrap"><\/div>/,
    'the label and the wrap nothing is allowed to come between');
  assert.ok(appSrc.indexOf('id="settings-fallback-wrap"') < appSrc.indexOf('Experimental WLlama Optimizations'),
    'so the experimental row went after the pair rather than into it');
});

test('what it costs is written down where the switch is', () => {
  // An experimental switch that does not say what it risks is a switch that gets
  // flipped to see what happens. The cost and the delay are both part of the answer.
  const block = appSrc.slice(appSrc.indexOf('const expWrap = $(\'#settings-wllama-exp\');'));
  const drawn = block.slice(0, block.indexOf('const themeList = $(\'#settings-theme-list\');'));
  assert.match(drawn, /settings-sub-note/, 'there is a note under the switch');
  assert.match(drawn, /WASM heap/, 'and it names the cost');
  assert.match(drawn, /ships off/, 'and that off is the default');
  assert.match(drawn, /next time a model loads/, 'and when the change takes hold');
  assert.match(drawn, /Bigger prompt batches: ON/, 'the label says what the switch is, not just that it is on');
  assert.match(drawn, /Bigger prompt batches: OFF/);
});

test('both new classes have rules, so the row is laid out rather than assumed', () => {
  assert.match(css, /\.settings-exp-wrap \{/, 'the wrapper is styled');
  assert.match(css, /\.settings-sub-note \{/, 'and so is the note');
  const note = css.slice(css.indexOf('.settings-sub-note {'));
  assert.match(note.slice(0, note.indexOf('}')), /max-width/, 'the note wraps instead of running off the card');
  assert.match(css, /\.gtoggle \{/, 'the switch itself reuses the kitchen control');
});
