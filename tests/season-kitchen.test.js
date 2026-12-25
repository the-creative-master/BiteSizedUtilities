// 1.4.1 dresses the kitchen for the season: snow in the waffle world, frost at its
// edges, a holly-green pill on wherever you are, and a beanie on Sir Waffle.
//
// Three things about this are easy to get wrong in a way that looks right on a
// screenshot. The snow could be laid over the page instead of inside the
// background, which puts decoration on top of the toast, the speech bubble and
// every tool card. It could be a timer, which is a thing that has to be torn down
// and a thing that keeps running behind a dialog. And a shiver on the mascot could
// be written where it overwrites the bounce the wall-tap relies on — a browser
// smoke test waits for that class, so the two animations have to compose.
//
// So these pin where the layer sits, that nothing behind it runs on a clock, and
// that the season layers over the fourteen kitchen themes instead of replacing them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { waffleMascotSVG } from '../icons-25d.js';

const NL = String.fromCharCode(10);
const appSrc = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');

/** The body of a named block, so an assertion is about that rule and not about a
 *  similarly-named selector somewhere else in five thousand lines of stylesheet. */
function rule(selector) {
  const at = css.indexOf(selector + ' {');
  assert.ok(at >= 0, `${selector} has a rule`);
  const body = css.slice(at);
  return body.slice(body.indexOf('{') + 1, body.indexOf('}'));
}

/* -------------------------------- the season -------------------------------- */

test('the season is one attribute on the document, set once at boot', () => {
  assert.match(appSrc, /document\.documentElement\.dataset\.season = 'christmas';/,
    'a literal, decided when the kitchen starts');
  // A separate attribute from the theme, on purpose: the kitchen themes are parsed
  // out of app.js by a test that expects `{ id, label }` and nothing else, and a
  // per-theme CSS contract sits behind each id. Riding along on data-kitchen-theme
  // would have made a season a fifteenth theme with no colours of its own.
  assert.match(appSrc, /document\.documentElement\.dataset\.kitchenTheme = kitchenTheme;\n[\s\S]{0,400}?dataset\.season = 'christmas';/,
    'set beside the theme, not instead of it');
  assert.ok(!/data-kitchen-theme="christmas"/.test(appSrc) && !/data-kitchen-theme="christmas"/.test(css),
    'and it never pretends to be a theme');
});

test('the season layers over every kitchen theme rather than replacing one', () => {
  // Fourteen themes still override the waffle base and the grid; the frost is an
  // inset shadow on a pseudo-element, so it reads on any colour underneath it.
  const themes = [...appSrc.matchAll(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)'\s*\}/g)].map(m => m[1]);
  assert.equal(themes.length, 14, 'the theme list is untouched');
  for (const t of ['midnight', 'sesame', 'espresso']) {
    assert.ok(css.includes(`html[data-kitchen-theme="${t}"] .waffle-grid-layer`),
      `${t} still recolours its own world`);
  }
  assert.match(css, /html\[data-season="christmas"\] \.waffle-world::after/,
    'the frost is keyed off the season, so it applies whichever theme is active');
  const frost = rule('html[data-season="christmas"] .waffle-world::after');
  assert.match(frost, /inset: 0/, 'it covers the world');
  assert.match(frost, /pointer-events: none/, 'and clicks pass through it to the wall behind');
  assert.match(frost, /box-shadow: inset/, 'an inset shadow, not a background that would hide the theme');
});

test('the pill that marks where you are goes holly-green for the season', () => {
  assert.match(css, /html\[data-season="christmas"\] \.gnav-btn\.selected \{/,
    'scoped to the season, so a theme that recolours its own selected pill is untouched');
  const pill = rule('html[data-season="christmas"] .gnav-btn.selected');
  assert.match(pill, /background:/, 'it changes the fill');
  assert.match(pill, /box-shadow:/, 'and keeps the 2.5D edge the rest of the kitchen is drawn with');
  assert.match(css, /\.gnav-btn\.selected \{/, 'over a rule that exists in every season');
});

/* --------------------------------- the snow --------------------------------- */

test('the snow is inside the waffle world, and not over the page', () => {
  const world = appSrc.slice(appSrc.indexOf('<div class="waffle-world" id="waffle-bg">'));
  const inside = world.slice(0, world.indexOf('<div class="game-viewport">'));
  assert.ok(inside.includes('<div class="snowfall" id="snowfall" aria-hidden="true"></div>'),
    'the layer is a child of the world, which is fixed, viewport-sized and clips what is in it');
  assert.ok(inside.indexOf('id="waffle-grid"') < inside.indexOf('id="snowfall"'),
    'above the lattice');
  assert.ok(inside.indexOf('id="snowfall"') < inside.indexOf('id="waffle-pops"'),
    'and below the sparkle pops, so a wall tap still lands on top of the weather');

  const z = rule('.snowfall');
  assert.match(z, /position: absolute/, 'absolute inside a fixed parent, not fixed over everything');
  assert.match(z, /z-index: 1/, 'inside the world\u2019s own stacking context');
  assert.match(z, /pointer-events: none/, 'it never takes a click');
  assert.ok(!/z-index: (4[5-9]|[5-9]\d|\d{3,})/.test(z),
    'and it is not lifted above the corner, the toast or the speech bubble');

  // The corner is pinned elsewhere as closing before the toast; a weather layer
  // dropped inside it would have broken that and put snow above the mascot.
  const corner = appSrc.slice(appSrc.indexOf('<aside class="waffle-corner"'), appSrc.indexOf('</aside>'));
  assert.ok(!corner.includes('snowfall'), 'nothing weather-related is inside the mascot\u2019s corner');
  assert.ok(appSrc.indexOf('</aside>') < appSrc.indexOf('id="toast"'),
    'and the corner still closes before the toast');
});

test('the snow is markup on an animation, with no clock behind it', () => {
  assert.match(appSrc, /function startSnowfall\(\) \{/, 'it builds the layer once');
  const fn = appSrc.slice(appSrc.indexOf('function startSnowfall() {'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.ok(!/setInterval|setTimeout|requestAnimationFrame/.test(body),
    'no timer and no frame loop, so there is nothing to cancel and nothing runs behind a dialog');
  assert.match(body, /host\.innerHTML = html;/, 'one write, and then the stylesheet does the rest');

  assert.match(body, /if \(STANDALONE_TOOL\) return;/, 'a utility downloaded as one file gets no weather');
  assert.match(body, /if \(document\.documentElement\.dataset\.season !== 'christmas'\) return;/,
    'and the layer stays empty in any season that is not this one');
  assert.match(body, /const host = \$\('#snowfall'\);\n\s*if \(!host\) return;/,
    'so a page without the layer is not an error');
  assert.match(body, /try \{ if \(window\.matchMedia\?\.\('\(prefers-reduced-motion: reduce\)'\)\.matches\) return; \} catch \{\}/,
    'a visitor who asked for reduced motion gets the dressed kitchen without the falling');
  assert.match(body, /window\.matchMedia\?\./,
    'asked through optional chaining, because a browser without matchMedia is not a reason to lose the kitchen');

  assert.match(appSrc, /if \(!STANDALONE_TOOL\) \{ try \{ startSnowfall\(\); \} catch \{\} \}/,
    'called once at boot, gated the same way, and unable to take the kitchen down with it');
});

test('the field is two layers deep, and every flake is its own flake', () => {
  const fn = appSrc.slice(appSrc.indexOf('function startSnowfall() {'));
  const body = fn.slice(0, fn.indexOf(NL + '}' + NL));
  // The old shape was one count and one set of ranges, which read as a screensaver: every
  // flake the same size falling the same speed. The ask was for a great deal more snow, and
  // more of the same flake is not more snow — so the field is now a far layer and a near
  // layer, and the count is derived from them rather than written twice.
  assert.match(body, /const FLAKE_LAYERS = \[/, 'the layers are said once, in one place');
  assert.match(body, /for \(const layer of FLAKE_LAYERS\) \{/, 'and the whole field is drawn from them');
  const counts = [...body.matchAll(/count: (\d+)/g)].map(m => Number(m[1]));
  assert.equal(counts.length, 2, 'two depths, no more');
  assert.ok(counts.reduce((a, b) => a + b, 0) >= 180,
    `a great deal more than the fifty-four it shipped with, got ${counts.reduce((a, b) => a + b, 0)}`);

  // Randomised per flake, as before, because one flake repeated two hundred times is a strobe.
  assert.match(body, /Math\.random\(\) \* 100/, 'its own place across the sky');
  assert.match(body, /layer\.size\[0\] \+ Math\.random\(\) \* \(layer\.size\[1\] - layer\.size\[0\]\)/,
    'its own size, within its own layer');
  assert.match(body, /layer\.fall\[0\] \+ Math\.random\(\) \* \(layer\.fall\[1\] - layer\.fall\[0\]\)/,
    'its own speed, so the near layer overtakes the far one');
  assert.match(body, /-Math\.random\(\) \* layer\.fall\[1\]/,
    'and its own place in the fall, already under way, scaled to how long that layer takes');
  assert.match(body, /Math\.random\(\) \* layer\.drift \* 2 - layer\.drift/,
    'its own drift, either side of straight down, with the far layer drifting less');
  assert.match(body, /class="snowflake\$\{blur\}" style="left:\$\{left\}%;width:\$\{size\}px;height:\$\{size\}px;opacity:\$\{op\};--fall:\$\{dur\}s;--delay:\$\{delay\}s;--drift:\$\{drift\}px"/,
    'all of it on the element, so the stylesheet stays one rule for the whole field');

  // The depth cue is a class, not a second rule per flake.
  assert.match(body, /' snowflake-near'/, 'a third of the near flakes are marked for blur');
  assert.match(rule('.snowflake-near'), /filter: blur/, 'and that class is what blurs them');
});

test('the snow lies along the floor of the kitchen', () => {
  // More snow is not only more flakes. A field with nothing accumulating at the bottom is
  // flakes, not weather, and the drift had to be hung on the veil itself rather than added
  // as markup: `.snowfall` lives inside the world, so a pseudo-element on it needs no new
  // element in either kitchen and nothing to clean up when the season ends.
  assert.ok(css.includes('.snowfall::after {'), 'the drift is the veil\u2019s own, not a new element');
  const drift = rule('.snowfall::after');
  assert.match(drift, /position: absolute/, 'pinned to the bottom of the world');
  assert.match(drift, /bottom: 0/);
  assert.match(drift, /pointer-events: none/, 'and not something a visitor can click');
  assert.equal((drift.match(/radial-gradient/g) || []).length, 3,
    'three mounds rather than one even bank, so the line it makes is not a rule');
  assert.match(drift, /linear-gradient\(to top/, 'with a soft shoulder where the mounds meet');
  assert.ok(css.indexOf('.snowfall { display: none; }') > css.indexOf('.snowfall::after {'),
    'and the reduced-motion rule that hides the veil comes after it, so the drift goes with the sky');
});

test('the stylesheet animates what the markup hands it', () => {
  const flake = rule('.snowflake');
  assert.match(flake, /animation-name: snowfallFall/, 'the fall is named');
  assert.match(flake, /animation-iteration-count: infinite/, 'and it does not stop after one pass');
  assert.match(flake, /animation-timing-function: linear/, 'constant speed: snow does not accelerate');
  assert.match(flake, /animation-duration: var\(--fall, 12s\)/, 'the duration is the flake\u2019s own');
  assert.match(flake, /animation-delay: var\(--delay, 0s\)/, 'and so is its place in the fall');
  assert.match(flake, /border-radius: 50%/, 'round, because these are flakes and not sprites');

  const at = css.indexOf('@keyframes snowfallFall {');
  assert.ok(at >= 0, 'the keyframes exist');
  const frames = css.slice(at, css.indexOf('}', css.indexOf('100%', at)) + 1);
  assert.match(frames, /0%\s*\{ transform: translate3d\(0, -12vh, 0\); \}/, 'it starts above the top edge');
  assert.match(frames, /100%\s*\{ transform: translate3d\(var\(--drift, 0px\), 112vh, 0\); \}/,
    'and ends below the bottom one, drifting by however much that flake was given');
  assert.ok(!/top:|margin-top:/.test(frames), 'it moves by transform, so it is composited rather than re-laid-out');
});

test('reduced motion is honoured in the stylesheet as well as in the script', () => {
  // The script does not build the flakes at all, which is the real fix. This is the
  // belt: a layer built some other way, or a visitor who changes the setting after
  // loading, still gets a still kitchen.
  const at = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
  const block = css.slice(at, css.indexOf('}', css.indexOf('.waffle-cold', at)) + 1);
  assert.match(block, /\.snowfall \{ display: none; \}/, 'the weather is not drawn');
  assert.match(block, /\.waffle-cold \{ animation: none; \}/, 'and nothing trembles');
});

/* -------------------------------- the mascot -------------------------------- */

test('the drawing is a function of its arguments and nothing else', () => {
  // It used to decide something about the drawing for itself, which made every
  // render of him unpredictable and turned any test that drew him into a flake
  // that could fail with nothing changed. Deciding belongs to the caller; a
  // drawing module hands back the picture it was asked for.
  const iconsSrc = fs.readFileSync('icons-25d.js', 'utf8');
  assert.ok(!/Math\.random/.test(iconsSrc), 'the drawing module rolls no dice');
  assert.equal(waffleMascotSVG(), waffleMascotSVG(), 'the same call gives the same picture');
  assert.equal(waffleMascotSVG(), waffleMascotSVG('waffle-svg', { cold: false }),
    'and the dressed drawing is the default, whichever way anything else is feeling');
  assert.notEqual(waffleMascotSVG(), waffleMascotSVG('waffle-svg', { cold: true }),
    'while asking for the other one really does give the other one');
  for (const cls of ['waffle-header-svg', 'waffle-mini-svg', 'waffle-locked-svg']) {
    assert.equal(waffleMascotSVG(cls), waffleMascotSVG(cls), `${cls} is stable too`);
    assert.match(waffleMascotSVG(cls), new RegExp(`class="${cls}"`), 'and keeps the class it was given');
  }
});

test('Sir Waffle is wearing a beanie, over the butter he has always had', () => {
  const svg = waffleMascotSVG();
  assert.ok(svg.startsWith('<svg'), 'it is still the same drawing, not a replacement for it');
  assert.match(svg, /viewBox="0 0 200 200"/, 'on the canvas it has always been drawn on');
  assert.match(svg, /class="waffle-svg"/, 'with the class the stylesheet sizes');

  // The hat is drawn over the butter rather than instead of it: the pat is the
  // mascot's oldest feature and the electricity tool icon shares its colour, so it
  // stays where it is and the hat goes on top.
  assert.ok(svg.includes('#fff099'), 'the butter is still there');
  assert.ok(svg.includes('#e0574f'), 'and a red crown over it');
  assert.ok(svg.includes('#fff8eb'), 'with a brim and a pom-pom');
  assert.ok(svg.includes('#4f9d63'), 'and a stripe in the middle');
  assert.ok(svg.indexOf('#fff099') < svg.indexOf('#e0574f'), 'painted first, so the hat sits on top of it');

  assert.match(svg, /M30 98 C14 89, 13 111, 29 113/, 'the ears are still ears');
  assert.match(svg, /M89 107 Q100 121 111 107/, 'and he is still smiling');
});

test('the cold variant is the same waffle, drawn differently', () => {
  const cold = waffleMascotSVG('waffle-svg', { cold: true });
  const warm = waffleMascotSVG('waffle-svg', { cold: false });

  assert.match(cold, /class="waffle-svg waffle-cold"/, 'it carries the class the stylesheet animates');
  assert.ok(!warm.includes('waffle-cold'), 'and the dressed one does not');

  assert.ok(!cold.includes('#e0574f'), 'no hat');
  assert.ok(!cold.includes('#fff099'), 'no butter \u2014 nothing on top of the head at all');
  assert.ok(cold.includes('#a9c7e8'), 'a cold flush instead of a warm one');
  assert.ok(cold.includes('#8fb6d9'), 'and the little lines that mean shivering');
  assert.match(cold, /M84 113 Q89\.5 106 95 113/, 'a chattering mouth, not a smile');
  assert.ok(!cold.includes('M89 107 Q100 121 111 107'), 'the smile is gone from it');

  // One pair of eyes, shared. The cold face was written with a flush, brows, a
  // chattering mouth and no eyes at all, which reads as a broken drawing rather than
  // as a cold waffle — so both variants are asserted to have them, in the same place,
  // with the same highlights, and after the blush so nothing paints over them.
  for (const [name, variant] of [['cold', cold], ['dressed', warm]]) {
    assert.equal((variant.match(/r="10\.5"/g) || []).length, 2, `${name}: both eyes`);
    assert.equal((variant.match(/r="3\.8"/g) || []).length, 2, `${name}: and both highlights`);
    assert.ok(variant.indexOf(variant.includes('#a9c7e8') ? '#a9c7e8' : '#ff9e9e') < variant.indexOf('r="10.5"'),
      `${name}: the blush is under the eyes, not over them`);
  }

  // Same waffle underneath: the body, the lattice, the syrup and the ears are not
  // two drawings, they are one drawing with a different face and nothing on top.
  for (const both of [cold, warm]) {
    assert.match(both, /viewBox="0 0 200 200"/);
    assert.match(both, /#cd8133/, 'the crust');
    assert.match(both, /#f7c46c/, 'the batter');
    assert.match(both, /M30 98 C14 89, 13 111, 29 113/, 'and the left ear');
    assert.match(both, /M170 98 C186 89, 187 111, 171 113/, 'and the right one');
  }
});

test('the shiver is on the drawing, so it composes with the bounce on the button', () => {
  // The wall tap puts `.is-bouncing` on the mascot button and a browser smoke test
  // waits for that class. An animation written on the button would have replaced the
  // idle bob or the bounce; written on the SVG inside it, both run.
  const shiver = rule('.waffle-cold');
  assert.match(shiver, /animation: waffleShiver/, 'the cold drawing trembles');
  assert.match(shiver, /transform-origin: 50% 65%/, 'from somewhere near its feet, so it rocks rather than slides');

  assert.ok(css.includes('@keyframes waffleShiver'), 'and the keyframes exist');
  assert.match(css, /\.waffle-mascot-btn \{[\s\S]{0,200}?animation: waffleIdleBob/,
    'the button keeps its idle bob');
  assert.match(css, /mascotBounce/, 'and keeps the bounce a wall tap triggers');
  assert.ok(!/\.waffle-cold[\s\S]{0,120}!important/.test(css),
    'none of which is forced over the other');
});
