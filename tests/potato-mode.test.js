/**
 * Potato mode: the switch, the attribute it puts on the page, and the rules that
 * read it.
 *
 * Three layers, each with a way to be wrong on its own. The preference can fail to
 * store, and a page that throws over a preference is a page that does not boot. The
 * attribute can disagree with the preference, which is why the readers ask the page
 * rather than the storage. And the stylesheet can take away the wrong things — a mode
 * that removed the shadows and the borders as well as the motion would be a mode
 * nobody left on, and "nobody left on" is the same outcome as not having it.
 *
 * So the assertions are about what is gated and, just as much, about what is not.
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  POTATO_LS_KEY, getPotatoMode, setPotatoMode, isPotatoMode, applyPotatoMode
} from '../potato-mode.js';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', { url: 'https://example.invalid/' });
const { window } = dom;
Object.defineProperty(globalThis, 'localStorage', { value: window.localStorage, configurable: true });
Object.defineProperty(globalThis, 'document', { value: window.document, configurable: true });

const appSrc = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');

/** Everything the stylesheet does under the attribute, as one string. */
const potatoCss = (() => {
  const start = css.indexOf('html[data-potato="1"]');
  assert.ok(start > -1, 'the stylesheet has rules for potato mode at all');
  return css.slice(start);
})();

/** The same thing with the prose out of the way. A comment that names a selector is
 *  not a rule, and every assertion in here about what potato mode does NOT do has to
 *  be made against declarations or it passes on the strength of the explanation
 *  sitting above them. */
const potatoCssLive = potatoCss.replace(/\/\*[\s\S]*?\*\//g, '');

beforeEach(() => {
  window.localStorage.clear();
  delete window.document.documentElement.dataset.potato;
});

test('it is off until somebody asks for it, and it remembers once they do', () => {
  assert.equal(getPotatoMode(), false, 'off by default: nothing is stored, so nothing is taken away');
  assert.equal(isPotatoMode(window.document), false, 'and the page says so too');

  assert.equal(setPotatoMode(true), true, 'setting it hands back what was set');
  assert.equal(window.localStorage.getItem(POTATO_LS_KEY), '1', 'stored as the flag, not as a JSON boolean');
  assert.equal(getPotatoMode(), true);

  assert.equal(setPotatoMode(false), false);
  assert.equal(window.localStorage.getItem(POTATO_LS_KEY), '0', 'and off is stored, not deleted, so a stale "1" cannot survive it');
  assert.equal(getPotatoMode(), false);
});

test('it is a switch and not a sentence, so anything truthy is on', () => {
  for (const [value, want] of [[true, true], ['yes', true], [1, true], [false, false], [0, false], ['', false], [null, false], [undefined, false]]) {
    assert.equal(setPotatoMode(value), want, `${JSON.stringify(value) ?? 'undefined'} is ${want ? 'on' : 'off'}`);
    assert.equal(getPotatoMode(), want, 'and it reads back the same way');
  }
});

test('the page carries an attribute, and off takes it away entirely', () => {
  applyPotatoMode(window.document, true);
  assert.equal(window.document.documentElement.dataset.potato, '1');
  assert.equal(isPotatoMode(window.document), true);

  applyPotatoMode(window.document, false);
  assert.equal(window.document.documentElement.hasAttribute('data-potato'), false,
    'removed rather than set to "0", so html[data-potato="1"] is the only spelling the stylesheet has to know');
  assert.equal(isPotatoMode(window.document), false);

  assert.equal(applyPotatoMode(window.document, true), true, 'and it reports what it applied');
});

test('the readers ask the page, which is the only version of this the CSS can see', () => {
  setPotatoMode(true);
  assert.equal(isPotatoMode(window.document), false,
    'a stored preference with no attribute on the page is not a page in potato mode');

  window.localStorage.clear();
  applyPotatoMode(window.document, true);
  assert.equal(isPotatoMode(window.document), true,
    'and an attribute with nothing stored still is — a preference that will not keep is worth honouring for this page');
});

test('storage that refuses does not take the kitchen with it', () => {
  const real = window.localStorage;
  const hostile = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); }
  };
  Object.defineProperty(globalThis, 'localStorage', { value: hostile, configurable: true });
  try {
    assert.equal(getPotatoMode(), false, 'reading a refused store is off, not a throw');
    assert.equal(setPotatoMode(true), true, 'and setting one still answers, because the page in front of them can still honour it');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true });
  }
});

test('the kitchen reads it before the first paint, not when something asks', () => {
  assert.match(appSrc, /import \{ applyPotatoMode, getPotatoMode, isPotatoMode, setPotatoMode \} from '\.\/potato-mode\.js';/,
    'the four functions it uses are the four the module exports for them');
  const season = appSrc.indexOf("document.documentElement.dataset.season = 'christmas';");
  const applied = appSrc.indexOf('applyPotatoMode(document);');
  assert.ok(season > -1 && applied > season,
    'applied at boot beside the season attribute, so a page that would render its snow never renders it');
  const firstPaint = appSrc.indexOf('app.innerHTML = `');
  assert.ok(applied < firstPaint, 'and before the kitchen is drawn, which is the difference between not paying and paying then hiding it');
});

test('the two things that cost frames are gated where they are built', () => {
  const snow = appSrc.indexOf('function startSnowfall() {');
  const gate = appSrc.indexOf('if (isPotatoMode()) return;', snow);
  const flakes = appSrc.indexOf('const FLAKE_LAYERS = [', snow);
  assert.ok(gate > snow && gate < flakes,
    'the snow returns before its two hundred and eight spans exist, rather than building them and letting the stylesheet hide them');

  assert.match(appSrc, /if \(typeof clientX === 'number' && typeof clientY === 'number' && !isPotatoMode\(\)\) \{/,
    'a tap on Sir Waffle builds no ripple and no sparks');
  assert.ok(appSrc.indexOf("grid.classList.add('is-bouncing')") < appSrc.indexOf('&& !isPotatoMode()'),
    'but the bounce stays: it is one class on one element, and it is the answer to the tap');
});

test('the row is in both kitchens, because a weak device is not a backup-kitchen problem', () => {
  const row = appSrc.indexOf('<span class="gfield-label">Potato Mode</span>');
  assert.ok(row > -1, 'there is a row for it in Settings');
  assert.ok(row < appSrc.indexOf('id="settings-ai-section"'),
    'and it sits above the AI section rather than inside it, so it is neither behind the door nor hidden with the local-model rows when a key is answering');
  for (const [what, needle] of [
    ['a toggle with the state on it', 'id="settings-potato-toggle" aria-pressed="${getPotatoMode()}"'],
    ['the same pressed state as a class', 'class="gtoggle ${getPotatoMode() ? \'is-on\' : \'\'}" id="settings-potato-toggle"'],
    ['a label that says which way it is', 'id="settings-potato-label"'],
    ['and a line saying what it costs and what it keeps', 'class="settings-sub-note">For a device that cannot hold a frame']
  ]) {
    assert.ok(appSrc.includes(needle), what);
  }
  assert.match(appSrc, /function renderSettingsModal\(\) \{\s*\n\s*syncSoundUI\(\);\s*\n\s*syncPotatoUI\(\);/,
    'opened with the settings, next to the row it mirrors');
});

test('flipping it answers at once, and gives back what it took away', () => {
  const handler = appSrc.slice(appSrc.indexOf("$('#settings-potato-toggle')?.addEventListener('click'"));
  const body = handler.slice(0, handler.indexOf('\n});'));
  for (const [what, needle] of [
    ['it stores the choice', 'setPotatoMode(!getPotatoMode())'],
    ['puts it on the page', 'applyPotatoMode(document, on)'],
    ['says the new state out loud on the row', 'syncPotatoUI()'],
    ['takes the built snow out of the document rather than only hiding it', "$('#snowfall')?.replaceChildren()"],
    ['and puts the weather back without a reload', 'startSnowfall()']
  ]) {
    assert.ok(body.includes(needle), what);
  }
  assert.ok(body.indexOf('replaceChildren') < body.indexOf('startSnowfall()'),
    'freeing on the way in, restoring on the way out, in the two branches of one decision');
});

test('the stylesheet takes the motion and the particles, and leaves the drawing', () => {
  assert.ok(potatoCssLive.includes('animation-duration: 0.001s !important'),
    'stripping the comments took the prose and nothing else');
  assert.match(potatoCss, /html\[data-potato="1"\] \*,\s*\nhtml\[data-potato="1"\] \*::before,\s*\nhtml\[data-potato="1"\] \*::after \{/,
    'every element, and the two pseudo-elements that animations hide behind');
  for (const prop of ['animation-duration: 0.001s !important', 'animation-iteration-count: 1 !important', 'transition-duration: 0.001s !important']) {
    assert.ok(potatoCss.includes(prop), `${prop} — a thousandth of a second rather than none, so an animation still reaches the state it was going to`);
  }
  assert.match(potatoCss, /html\[data-potato="1"\] \.snowfall,\s*\nhtml\[data-potato="1"\] \.waffle-pops \{ display: none; \}/,
    'both particle layers are gone, for a page that painted them before the preference was read');
  assert.ok(potatoCss.includes('html[data-potato="1"] .snowflake { will-change: auto; }'),
    'and the promoted layer is released, which is memory and not only frames');

  // The part that matters as much as the part above: what is deliberately kept. These
  // are the assertions that stop potato mode from growing into "make the kitchen
  // plain", which is the failure nobody would report because the switch still works.
  for (const [kept, why] of [
    ['box-shadow', 'a shadow is painted once and cached, while a moving thing is painted every frame'],
    ['background', 'the colours are the kitchen, and none of them cost a frame'],
    ['border', 'the ink outline is what makes it look drawn rather than generated'],
    ['color', 'and so is every colour in it']
  ]) {
    assert.ok(!new RegExp(`${kept}\\s*:`).test(potatoCssLive), `${kept} is left alone: ${why}`);
  }
  assert.equal((potatoCssLive.match(/display: none/g) || []).length, 1,
    'one rule hides anything, and it is the two particle layers sharing it');
});

test('the starred tile keeps its glow without the glow being restated', () => {
  // Three classes beat an element, an attribute and one class, so the star rule still
  // wins and potato mode does not have to carry a second copy of the glow that could
  // drift from the first.
  const potatoRule = /html\[data-potato="1"\] \.object-tile \{ filter: none; \}/;
  assert.match(potatoCss, potatoRule, 'the filter every tile on a shelf of 136 carries is the one static effect given up');
  const starRule = css.indexOf('.shelf-object-slot.is-star .object-tile {');
  assert.ok(starRule > -1, 'and the starred tile has a rule of its own');
  assert.match(css.slice(starRule, css.indexOf('}', starRule)), /filter: drop-shadow/,
    'which still paints its glow');
  assert.ok(!potatoCssLive.includes('is-star'), 'potato mode says nothing about stars, so specificity decides rather than a second copy of the glow that could drift from the first');
  // The load-bearing detail: without !important, three classes beat one class, one
  // attribute and one element. With it, specificity would not get a vote and the
  // starred tile would lose the glow that says it is saved.
  assert.ok(!/filter: none !important/.test(potatoCssLive),
    'and the filter is dropped without !important, so the star rule still outranks it');
});

test('it is a separate question from prefers-reduced-motion, and neither answers the other', () => {
  assert.equal((css.match(/@media \(prefers-reduced-motion: reduce\)/g) || []).length, 8,
    'the eight reduced-motion blocks are all still there: a visitor who told their system they do not want movement is not asked to find a switch — the eighth is the gift tree, whose star breathes and whose newest present bobs, and both stop');
  assert.ok(!potatoCssLive.includes('prefers-reduced-motion'),
    'and potato mode does not hide inside that media query, because a device that cannot afford the snow has not necessarily said so');
  assert.match(appSrc, /matchMedia\?\.\('\(prefers-reduced-motion: reduce\)'\)\.matches/,
    'the snow still respects the system setting on its own');
});
