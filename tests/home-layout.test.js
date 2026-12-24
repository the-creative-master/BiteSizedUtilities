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

test('nothing in the pass invented a colour', () => {
  // Every shadow this pass added is the ink shadow the file already uses, and everything
  // else reads a variable. A new hex is how a change stops following the fourteen moods.
  const added = rule('.cupboard-grid') + mediaFor('.cupboard-card:hover .cupboard-frame') +
    rule('.cupboard-door:focus-visible');
  for (const hex of added.match(/#[0-9a-fA-F]{3,6}/g) || []) {
    assert.ok(['#4f2c15', '#4f2f23'].includes(hex), `${hex} is a colour the kitchen already drew with`);
  }
  assert.match(rule('.cupboard-door:focus-visible'), /var\(--ink\)/, 'and the ring reads the mood');
});
