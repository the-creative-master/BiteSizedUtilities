/**
 * The home shelf's geometry, pinned as rules rather than as an opinion.
 *
 * These assertions exist because this stylesheet is 6,100 lines long and the home page is
 * the first thing anybody sees, and because the last attempt to change it — a whole skin,
 * shipped switched on by default — had to be reverted with nobody able to look at the
 * result first. So what is pinned here is only what can be *reasoned* about from the text:
 * that the shelf is measured in a floor per door instead of a fixed column count, that a
 * flex row is allowed to shrink, that a door says what it is when a keyboard reaches it,
 * and that nothing in the pass introduced a second colour system.
 *
 * What is deliberately NOT claimed: that it looks good, or that a phone lays it out the
 * way this file's comment expects. No browser ran in the making of these rules.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync('style.css', 'utf8');
const appSrc = fs.readFileSync('app.js', 'utf8');

/** One rule, by its selector, declarations only. */
function rule(selector) {
  const at = css.indexOf(selector + ' {');
  assert.ok(at > -1, `the stylesheet has a rule for ${selector}`);
  const block = css.slice(at, css.indexOf('}', at) + 1);
  // The prose comes out, because every assertion made here is about what a rule *does*.
  // A comment inside the rule is a note about the file's history and it would otherwise
  // be matched as if it were a declaration — which is a way for a test to pass on the
  // strength of a sentence, the exact failure this suite is written to avoid.
  return block.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** The media query a selector was written inside, found by the selector rather than by
 *  counting blocks: `@media (hover: hover)` appears twice in a stylesheet this size. */
function mediaFor(needle) {
  const at = css.indexOf(needle);
  assert.ok(at > -1, `the stylesheet has a rule for ${needle}`);
  const open = css.lastIndexOf('@media', at);
  return css.slice(open, css.indexOf('}', css.indexOf('{', at)) + 1);
}

test('the shelf is counted in doors, not in columns', () => {
  const grid = rule('.cupboard-grid');
  assert.match(grid, /grid-template-columns: repeat\(auto-fill, minmax\(2\d\dpx, 1fr\)\)/,
    'a floor per door, so ten cupboards fill a wide screen instead of leaving one alone on a fourth line');
  assert.ok(!/repeat\(\d,/.test(grid),
    'and no fixed count, because a count is a decision made for one window width');
  assert.match(grid, /max-width: 1000px/, 'the shelf is capped, so doors do not stretch to banners');
});

test('the search row can shrink, which is what a wrapped button looked like', () => {
  const pill = rule('.kitchen-search-pill');
  assert.match(pill, /min-width: 0/,
    "a flex item's default floor is its content width, so without this the pill held 320px on a 320px phone");
  assert.match(pill, /flex: 1 1 320px/, 'and it still takes the space when there is space');
});

test('a door says what it is to a keyboard, and a cursor gets an answer', () => {
  assert.match(css, /\.cupboard-door:focus-visible \{[^}]*outline: /,
    'the ring is drawn by the kitchen, not left to a browser default in a colour no mood owns');
  assert.match(mediaFor('.cupboard-card:hover .cupboard-frame'), /^@media \(hover: hover\)/,
    'the lift is on the frame, and it is gated on a pointer actually being there');
  assert.ok(!/\.cupboard-card:hover \.cupboard-door/.test(css),
    'and never on the door, which already owns the pressed, opening and release transforms');
});

test('clicking a cupboard door swings it, zooms, then opens (1.5.2)', () => {
  // The swing was styled long before it was wired: `.is-opening` existed in the
  // stylesheet with no way to reach it. The click now adds the class, the zoom
  // plays as the second beat, and navigation waits for both \u2014 unless the
  // visitor asked for calm, has potato mode on, or the transition plainly will
  // not run, in which case the door is a button again and opens at once.
  assert.match(css, /@keyframes cupboard-zoom/, 'the zoom has keyframes to play');
  assert.match(css, /\.cupboard-card\.is-opening \{[^}]*animation: cupboard-zoom/, 'and the zoom is the second beat of opening');
  assert.match(appSrc, /card\.classList\.add\('is-opening'\)/, 'the click handler starts the swing');
  assert.match(appSrc, /cupboardOpenTicket/, 'guarded so a second click supersedes the first wait');
  assert.match(appSrc, /prefers-reduced-motion: no-preference/, 'and skipped entirely for a visitor who asked for calm');
});

test('the pass added motion rules to the block that already answers them', () => {
  // Three suites count these blocks, and the count is the point: a ninth paragraph about
  // the same preference is how a stylesheet ends up with five slightly different answers.
  assert.equal((css.match(/prefers-reduced-motion/g) || []).length, 8, 'still eight');
  const reduce = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce) {'));
  assert.match(reduce.slice(0, 700), /\.cupboard-frame \{ transition: none; \}/,
    'the cupboard lift is taken back inside the existing block');
  assert.match(reduce.slice(0, 700), /\.cupboard-card:hover \.cupboard-frame \{ transform: none; \}/);
});

test('the type is fluid and the old sizes are not restated', () => {
  for (const sel of ['.cupboard-label', '.sign-heading']) {
    assert.match(rule(sel), /font-size: clamp\(/, `${sel} scales instead of stepping`);
  }
  assert.match(rule('.cupboard-label'), /text-wrap: balance/,
    'so the shortest word in a cupboard name does not hang under the longest');
});

/* ------------------------------ the flush column ------------------------------ */

const flush = ['.wood-sign-wrap', '.choose-pill-wrap', '.kitchen-search-row', '.cupboard-grid'];

test('the home column shares one width and one rhythm', () => {
  // Four centred things on four different widths is what made the page look stacked.
  // The fix is arithmetic, not taste: one max-width and one gap, asserted as numbers.
  const at = css.indexOf('.kitchen-home > .wood-sign-wrap');
  const column = css.slice(at, css.indexOf('}', css.indexOf('}', css.indexOf('}', at) + 1) + 1) + 1);
  for (const sel of flush) {
    assert.ok(column.includes(sel), `${sel} is in the shared rule, so the four cannot drift apart later`);
  }
  assert.match(column, /max-width: 1120px/, 'one width for the whole column, written once');
  assert.ok(!/max-width/.test(css.slice(column.length + at, css.indexOf('/* The signboard stops hanging'))),
    'and not restated per child, which is how a column ends up four near-misses wide');
  assert.match(column, /margin-inline: auto/, 'centred by the column, not by each element');
  // The whole file, not `rule()`: `.kitchen-home` is declared twice now, and the gap is in
  // the second one, which is the one that would be missed by a search from the top.
  assert.match(css, /\.kitchen-home \{[^}]*gap: 16px/s, 'and spaced by the container');
});

test('the plank stops hanging on the home page only', () => {
  assert.match(css, /\.kitchen-home \.hanging-ropes \{ display: none; \}/,
    'no strings over the header');
  assert.ok(rule('.hanging-ropes').includes('display:'),
    'while a utility signboard still hangs from its own ropes, because this pass is the home shelf');
});

test('the label is a section heading, not a bubble about nothing', () => {
  const pill = rule('.kitchen-home .choose-pill');
  for (const gone of ['background: none', 'border: 0', 'box-shadow: none']) {
    assert.ok(pill.includes(gone), `${gone} — the pill stops being a card`);
  }
  assert.match(pill, /color: var\(--ink-soft\)/, 'and it reads the mood rather than carrying a colour');
});

test('doors in a row are one object, and a phone keeps its floors', () => {
  assert.match(rule('.kitchen-home .cupboard-grid'), /align-items: stretch/, 'the row stretches');
  assert.match(rule('.kitchen-home .cupboard-frame'), /flex: 1/, 'the frame grows into it');
  assert.match(rule('.kitchen-home .cupboard-door'), /height: 100%/, 'and the door fills the frame');
  // The block that already carries the shelf's mobile step — not the first 640px query in
  // a file that has four of them.
  const doorAt = css.indexOf('.cupboard-door { min-height: 178px;');
  const open = css.lastIndexOf('@media (max-width: 640px) {', doorAt);
  const step = css.slice(open, css.indexOf('\n}', doorAt));
  assert.match(step, /\.kitchen-home \.cupboard-door \{ min-height: 178px; \}/,
    'the phone floor is restated inside the mobile step, because a descendant selector outranks it otherwise');
  assert.match(step, /\.kitchen-home \.door-molding \{ min-height: 146px; \}/);
});

test('the pass added no colour and no second media block', () => {
  const section = css.slice(css.indexOf('HOME SHELF — THE FLUSH COLUMN'), css.indexOf('.kitchen-counter-ledge {'));
  for (const hex of section.match(/#[0-9a-fA-F]{3,6}/g) || []) {
    assert.equal(hex, '#4f2c15', `${hex} is the shelf shadow the file already drew with`);
  }
  assert.ok(!/grid-template-columns/.test(section),
    'no column count in here at all: the shelf counts doors from the rule above, and the mobile step owns the phone');
  assert.equal((section.match(/@media \(max-width: 640px\)/g) || []).length, 0,
    'no mobile block of its own: the phone floors went into the step that already exists');
});

test('the hover pass invented no colour either', () => {
  const added = rule('.cupboard-grid') + mediaFor('.cupboard-card:hover .cupboard-frame') +
    rule('.cupboard-door:focus-visible');
  for (const hex of added.match(/#[0-9a-fA-F]{3,6}/g) || []) {
    assert.ok(['#4f2c15', '#4f2f23'].includes(hex), `${hex} is a colour the kitchen already drew with`);
  }
  assert.match(rule('.cupboard-door:focus-visible'), /var\(--ink\)/, 'and the ring reads the mood');
});
