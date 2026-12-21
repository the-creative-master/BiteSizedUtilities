/**
 * The kitchen zooms out as the screen gets smaller.
 *
 * Two different things are asserted here, and it matters that they are both:
 *
 *  - the CSS rule, as text. That is a static pin, and it is worth having because
 *    the rule is one line in a 6,600-line stylesheet where nothing else would
 *    notice it going missing — a zoom that silently stops applying is a kitchen
 *    that is merely large again on a phone, which is not a failure any other test
 *    in this suite would catch.
 *  - the arithmetic of the curve, computed here from the same numbers the CSS
 *    uses. This is the part a static pin cannot reach: that the curve is
 *    continuous, that it has a floor, that it reaches 1 exactly at the breakpoint
 *    and never exceeds it. Those are properties of a formula, and the failure they
 *    guard against is somebody retuning the floor or the divisor and getting a
 *    jump, or a page that keeps shrinking past legible.
 *
 * What is *not* asserted, and cannot be from here: that a browser applies `zoom`
 * the way this expects, and that dragging a note in the music lab at 0.72 lands on
 * the note that was touched. This sandbox has no browser in it — Playwright cannot
 * download one — so those were reasoned from the coordinate system rather than
 * observed. The reasoning is written down where the rule is, in style.css, because
 * a claim that was not tested should at least say how it was reached.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync('style.css', 'utf8');

/** The three numbers the rule is made of, read out of the stylesheet, not restated. */
const rule = css.match(/@media \(max-width: (\d+)px\) \{\s*\n\s*html \{ zoom: max\(([\d.]+), calc\(100vw \/ (\d+)\)\); \}/);
assert.ok(rule, 'the zoom rule is in style.css, in the shape this suite reads it as');
const [, BREAK_STR, FLOOR_STR, DIVISOR_STR] = rule;
const BREAK = Number(BREAK_STR);
const FLOOR = Number(FLOOR_STR);
const DIVISOR = Number(DIVISOR_STR);

/**
 * The zoom the stylesheet asks for at a given viewport width.
 *
 * `max(floor, 100vw / divisor)` inside a media query that stops at the breakpoint:
 * above it there is no zoom at all, below it the viewport decides until the floor
 * does. Written as a function so the properties below can be asked of every width
 * rather than of the four somebody happened to think of.
 */
const zoomAt = w => (w > BREAK ? 1 : Math.max(FLOOR, w / DIVISOR));

test('the zoom is on html, inside a max-width query, and is one continuous calc', () => {
  assert.equal(BREAK, 1200, 'the breakpoint the zoom stops mattering at');
  assert.equal(DIVISOR, 1200, 'and the width the design is drawn for — the same number, because the zoom reaches exactly 1 where it stops applying, which is what makes it continuous');
  assert.ok(FLOOR > 0.5 && FLOOR < 1, 'the floor is a real floor: below a half the kitchen stops being readable before it stops being useful');
  assert.match(css, /html \{ zoom: max\(/, 'applied to html, so fixed overlays and the tree in the corner scale with everything else instead of being left behind at full size');
});

test('a desk is untouched, and the zoom never makes anything bigger', () => {
  for (const w of [1200, 1280, 1440, 1920, 3840]) {
    assert.equal(zoomAt(w), 1, `${w}px: no zoom at all on a screen the design was drawn for`);
  }
  // The one-way nature of this is the point: it buys room, and the way it buys room
  // is by making things smaller. A zoom above 1 would be a different feature with
  // different problems, and it is not this one.
  for (let w = 200; w <= 4000; w += 7) {
    assert.ok(zoomAt(w) <= 1, `${w}px: never scales up`);
    assert.ok(zoomAt(w) >= FLOOR, `${w}px: and never goes below the floor`);
  }
});

test('the smaller the screen, the further out it zooms — monotonically', () => {
  let prev = null;
  for (let w = 200; w <= 1400; w += 1) {
    const z = zoomAt(w);
    // Non-decreasing in width, not strictly increasing: below the knee the floor has
    // taken over and the zoom stops moving at all, which is the floor doing its job.
    // Asserting a strict decrease would fail at exactly the width the floor starts to
    // matter, and "the smaller the screen the further out it zooms" is a claim about
    // the direction, not about every pixel still moving.
    if (prev !== null) assert.ok(z >= prev, `${w}px zooms no further out than ${w - 1}px did`);
    prev = z;
  }
  // And it really does move across the range where the calc is in charge, rather than
  // sitting still. Note which range that is: the floor takes over below FLOOR * DIVISOR,
  // so a phone and a tablet are both *at the floor* and comparing them proves nothing —
  // the ordering has to be asked of widths above the knee, where the viewport decides.
  const knee = FLOOR * DIVISOR;
  const [narrow, middle, wide] = [knee + 40, knee + 200, BREAK - 100];
  assert.ok(narrow > knee && wide <= BREAK, 'the three widths chosen all sit where the calc is doing the work');
  assert.ok(zoomAt(narrow) < zoomAt(middle), `${narrow}px is zoomed further out than ${middle}px`);
  assert.ok(zoomAt(middle) < zoomAt(wide), `and ${middle}px further out than ${wide}px`);
  assert.ok(zoomAt(wide) < 1, 'while even a wide-but-still-zoomed window is not left at full size');
  // Below the knee the floor is what every small screen gets, and that is the trade:
  // a phone and a small tablet are the same size as each other, and both are legible.
  assert.equal(zoomAt(360), zoomAt(320), 'below the knee every phone gets the same floor, so there is nothing to order');
});

test('there is no width at which the zoom jumps', () => {
  // Continuity is the reason this is a calc and not four media queries. A step is
  // felt as a glitch by somebody resizing a window and as a bug by somebody doing it
  // on purpose, and neither of them can say which breakpoint they crossed.
  let worst = 0;
  let at = null;
  for (let w = 200; w <= 1400; w += 1) {
    const step = Math.abs(zoomAt(w) - zoomAt(w - 1));
    if (step > worst) { worst = step; at = w; }
  }
  assert.ok(worst <= 1 / DIVISOR + 1e-9,
    `the largest change between two adjacent widths is one ${DIVISOR}th, at ${at}px — a slope, not a step`);
  // Specifically at the breakpoint, where a discontinuity would be easiest to introduce:
  // just above it there is no rule at all, just below it the calc has to have arrived at 1.
  assert.equal(zoomAt(BREAK), 1, 'at the breakpoint itself the calc reaches 1');
  assert.equal(zoomAt(BREAK + 1), 1, 'and one pixel past it nothing changes, so crossing it is invisible');
});

test('the floor is what a phone gets, and it is a decision rather than an accident', () => {
  assert.equal(zoomAt(360), FLOOR, 'at 360px the floor has taken over from the calc');
  assert.equal(zoomAt(320), FLOOR, 'and at the narrowest phone anybody plans for');
  // Where the floor starts is derivable, and saying so is what stops the two numbers
  // drifting apart: below this width the calc would ask for less than the floor allows.
  const knee = FLOOR * DIVISOR;
  assert.ok(Number.isInteger(knee), `the floor and the divisor meet at a whole width, ${knee}px, rather than somewhere between two of them`);
  assert.equal(zoomAt(knee), FLOOR, 'and they agree exactly there');
  assert.equal(zoomAt(knee + 1), (knee + 1) / DIVISOR, 'one pixel wider and the calc is back in charge');
  // What the floor costs, stated rather than hidden: 14px type at 0.72 is about 10px.
  // That is the trade being made for room, and a test that only said "there is a
  // floor" would let somebody set it to 0.4 and call it an improvement.
  assert.ok(FLOOR >= 0.7, 'the floor keeps 14px type at 10px or above, which is the smallest this kitchen is willing to draw');
});

test('the stylesheet around it is undisturbed', () => {
  // Two invariants that have nothing to do with zoom and everything to do with adding
  // a rule to a file this size: the reduced-motion count is pinned at eight in two
  // suites, and the no-select rule is pinned by the shelf. Both are cheap to break by
  // pasting a block in the wrong place.
  assert.equal((css.match(/prefers-reduced-motion/g) || []).length, 8, 'still eight reduced-motion blocks');
  assert.ok(!/createElement\('select'\)|type="range"/.test(css), 'and no control this project does not use crept in with it');
  assert.match(css, /`zoom` rather than `transform: scale\(\)`/, 'the reason it is zoom and not a transform is written down where the rule is, including what was verified and what was only reasoned');
});
