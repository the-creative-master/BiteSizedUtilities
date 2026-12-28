// Kitchen Candidate 1 QA: the Settings surface, clicked for real.
//
// The theme mixer shipped twice with pickers that were never built — every
// source-pattern test over app.js stayed green because none of them pressed
// anything. So this file boots the real app.js in jsdom (as the backup
// build), opens Settings through its own button, and drives the controls
// the way a visitor would: swatch clicks, the save button, reopening the
// modal, the backup-only webgllm switch and the on-screen log's buttons.
//
// app.js pulls in style.css for Vite; the loader registered below stubs
// every .css module so Node can import the app at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { register } from 'node:module';

register('./css-loader.mjs', import.meta.url);

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><head></head><body><div id="app"></div></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
// The backup kitchen, flagged the way backup.html flags it — before app.js
// evaluates, because the build reads it at module scope.
window.document.documentElement.dataset.backup = '1';
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'HTMLCanvasElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
///jsdom has no canvas 2d context and no layout: stand-ins that accept the
// calls and answer nothing, so boot code that paints or scrolls survives.
const fakeCtx = new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : (() => undefined)),
  set: (t, k, v) => { t[k] = v; return true; }
});
window.HTMLCanvasElement.prototype.getContext = () => fakeCtx;
window.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
if (!window.URL.createObjectURL) window.URL.createObjectURL = () => 'blob:stub';
if (!window.URL.revokeObjectURL) window.URL.revokeObjectURL = () => {};
if (typeof globalThis.URL.createObjectURL !== 'function') globalThis.URL.createObjectURL = () => 'blob:stub';
// Nothing here may reach the network: the AI stack probes model hosts on boot.
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });

await import('../app.js');

const $ = sel => window.document.querySelector(sel);
const $$ = sel => [...window.document.querySelectorAll(sel)];
const click = el => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const tick = () => new Promise(r => setTimeout(r, 30));
async function until(fn, what) {
  for (let i = 0; i < 50; i++) { if (fn()) return; await tick(); }
  assert.fail(`timed out waiting for ${what}`);
}

test('settings opens from its button and the mixer builds six real pickers', async () => {
  assert.equal($('#settings-overlay').hidden, true, 'settings starts closed');
  click($('#settings-toggle'));
  await until(() => $('#settings-overlay').hidden === false, 'settings to open');
  const mounts = $$('.custom-theme-picker');
  assert.equal(mounts.length, 6, 'one mount per offered colour');
  for (const m of mounts) {
    assert.ok(m.querySelector('.color-swatch-row'), `${m.dataset.themeVar} has its swatch row built`);
    assert.ok(m.querySelectorAll('.color-swatch-row .swatch-btn').length > 4, `${m.dataset.themeVar} offers swatches`);
    assert.ok(m.querySelector('input.color-hex-input'), `${m.dataset.themeVar} has its hex box`);
  }
  assert.equal(window.document.querySelectorAll('input[type="color"]').length, 0,
    'and no native colour input anywhere in the settings surface');
});

test('picking a swatch, naming and saving persists the choice', async () => {
  const mount = $('.custom-theme-picker');
  assert.equal(mount.dataset.themeVar, '--waffle-base', 'the first field is Background');
  const hexIn = mount.querySelector('input.color-hex-input');
  const before = hexIn.value;
  const swatch = [...mount.querySelectorAll('.swatch-btn')].find(b => b.dataset.color !== before);
  assert.ok(swatch, 'there is a swatch that differs from the current colour');
  click(swatch);
  await tick();
  assert.equal(hexIn.value, swatch.dataset.color, 'the swatch click lands in the picker');

  $('#custom-theme-name').value = 'QA Sunset';
  click($('#custom-theme-save'));
  await tick();
  const stored = JSON.parse(window.localStorage.getItem('bite-custom-theme'));
  assert.equal(stored.name, 'QA Sunset', 'the name persisted');
  assert.equal(stored.colors['--waffle-base'], swatch.dataset.color, 'and so did the colour');
  assert.equal(Object.keys(stored.colors).length, 6, 'all six colours, no fewer');
  assert.match($('#settings-custom-theme .gfield-label').textContent, /editing QA Sunset/,
    'the heading now says this mixer edits the saved theme');
  assert.match($('#custom-theme-save').textContent, /Save changes/, 'and the button says so too');
  test._qaChosen = swatch.dataset.color;
});

test('reopening Settings restores the saved colours and name into the mixer', async () => {
  click($('#settings-close'));
  await until(() => $('#settings-overlay').hidden === true, 'settings to close');
  click($('#settings-toggle'));
  await until(() => $('#settings-overlay').hidden === false, 'settings to reopen');
  const mount = $('.custom-theme-picker');
  assert.equal(mount.querySelector('input.color-hex-input').value, test._qaChosen,
    'the picked colour is back in the picker, not the fallback');
  assert.equal($('#custom-theme-name').value, 'QA Sunset', 'and the name is back too');
});

test('the backup-only webgllm switch flips both ways', async () => {
  const btn = $('#settings-webgllm-toggle');
  assert.ok(btn, 'the switch is drawn in the backup kitchen');
  const before = btn.getAttribute('aria-pressed');
  click(btn);
  await tick();
  assert.notEqual(btn.getAttribute('aria-pressed'), before, 'pressing it flips its pressed state');
  assert.match($('#settings-webgllm-label').textContent, before === 'true' ? /Off/ : /On/,
    'and its label follows');
  click(btn);
  await tick();
  assert.equal(btn.getAttribute('aria-pressed'), before, 'and pressing again flips it back');
});

test('the on-screen log shows and clears from its own buttons', async () => {
  const toggle = $('#settings-tel-toggle');
  assert.ok(toggle, 'the log toggle is drawn in the backup kitchen');
  click(toggle);
  await tick();
  assert.equal($('#settings-tel-log').hidden, false, 'the log panel shows');
  click($('#settings-tel-clear'));
  await tick();
  assert.match($('#settings-tel-log').textContent, /Nothing logged yet/,
    'clear empties the buffer down to its placeholder');
  click($('#settings-tel-copy'));
  await tick();
  assert.ok($('#settings-tel-log'), 'copy answers without taking the panel down');
});

test('potato mode and Sir Waffle personalization flip and say so', async () => {
  for (const id of ['#settings-potato-toggle', '#settings-personalization-toggle']) {
    const btn = $(id);
    assert.ok(btn, `${id} is drawn`);
    const before = btn.getAttribute('aria-pressed');
    click(btn);
    await tick();
    assert.notEqual(btn.getAttribute('aria-pressed'), before, `${id} flips its pressed state`);
    assert.equal(btn.classList.contains('is-on'), before !== 'true', `${id} and its on-class agree`);
    click(btn);
    await tick();
    assert.equal(btn.getAttribute('aria-pressed'), before, `${id} flips back`);
  }
});

// app.js starts timers (snowfall, telemetry, precache polling) that keep a
// Node process alive long after the assertions are done; nothing in the app
// offers a teardown for its own boot. Exit once the tests have reported.
test.after(async () => {
  await new Promise(r => setTimeout(r, 100));
  process.exit(process.exitCode || 0);
});

test('the sound toggle flips and says so', async () => {
  const btn = $('#settings-sound-toggle');
  const before = btn.getAttribute('aria-pressed');
  click(btn);
  await tick();
  assert.notEqual(btn.getAttribute('aria-pressed'), before, 'pressed state flips');
  assert.equal(btn.classList.contains('is-on'), before !== 'true', 'and the on-class follows');
  click(btn);
  await tick();
  assert.equal(btn.getAttribute('aria-pressed'), before, 'and back again');
});
