/**
 * The Fidgets & Gimmicks cupboard: that it ships where anybody can reach it, and
 * that fifteen toys actually work when you poke them.
 *
 * Two different kinds of assertion live here on purpose. The catalogue half was
 * written in 1.4S2, when this cupboard existed only in the snapshot kitchen and
 * the interesting question was a boundary the public page must not notice. 1.3.5
 * ships it, so that half has been inverted rather than deleted: a whole new
 * cupboard was the first thing in this repo that could not be expressed as a
 * backup *tool*, because `backupToolAdditions` names a shipped tool to sit beside
 * and a new cupboard has nothing to sit beside. `backupCupboards` was added for
 * it and folded into every place that resolves a shelf, and both the mechanism and
 * the folding are still asserted here — with nothing staged in either list. The
 * reason to keep pinning an empty mechanism is the failure it was built to avoid:
 * if the folding misses a call site the symptom is not an error, it is a door with
 * no name, no trim colour and no star, because `cupboards.find()` answered
 * `undefined` for it. So the invariants are identities, not counts —
 * `resolveTools(false)` has to hand back the *same array*, because anything else
 * means the public kitchen is doing per-render work it never used to do.
 *
 * The toy half is behaviour, mounted in jsdom and driven. These are the bugs a
 * source pin cannot see: a turn counter derived from an angle that is taken
 * modulo 360 (which can never leave zero, and reads perfectly in the source), a
 * frame loop that is never cancelled when the window closes (which every
 * mount-only test passes), and a Newton's cradle whose middle balls move because
 * the momentum transfer was written against the wrong sign. All three were in
 * the first draft of this cupboard.
 *
 * Mounted with no AudioContext anywhere: sfx returns a null bus and every toy has
 * to keep playing silently rather than throw.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import {
  cupboards, allTools, backupCupboards, backupToolAdditions,
  resolveTools, resolveCupboards, cupboardToolCount
} from '../catalog.js';

const CUPBOARD_NAME = 'Fidgets & Gimmicks';

/* ==================== the catalogue boundary ==================== */

test('the cupboard ships in the nine, with fifteen utilities of its own', () => {
  // This used to assert the newer mechanism was empty, which it was from 1.3.5 until
  // 1.4KC2 gave Utility Studio a shelf of its own, and 1.4.7 deleted the studio. What
  // this suite is about is the fidgets, so that is what it asks: nothing is staged onto
  // *this* cupboard by either mechanism, and right now neither mechanism holds anything.
  assert.equal(backupCupboards.filter(c => c.id === 'fidgets').length, 0,
    'the fidgets are not staged anywhere: they shipped');
  const c = cupboards.find(x => x.id === 'fidgets');
  assert.ok(c, 'the cupboard is a shipped one');
  assert.equal(c.name, CUPBOARD_NAME, 'the exact name, ampersand and all');
  assert.equal(c.tools.length, 15, 'fifteen fidgets, each its own utility');
  assert.equal(new Set(c.tools.map(t => t[0])).size, 15, 'and fifteen distinct ids');
  assert.equal(new Set(c.tools.map(t => t[1])).size, 15, 'fifteen distinct names — one toy with fifteen modes is not what was asked for');
  assert.ok(c.tools.every(t => t.length === 3 && t.every(s => typeof s === 'string' && s.length > 3)),
    'every one carries an id, a name and a blurb long enough to be one');
  assert.ok(c.star, 'it names a star, so its door opens onto a plinth like the other eight');
  assert.ok(c.tools.some(t => t[0] === c.star), 'and the star is one of its own tools');
  // Every assertion above this line is word-for-word what 1.4S2 pinned, which is
  // the point: promoting a cupboard means moving one object from `backupCupboards`
  // to `cupboards`. Nothing about the shelf had to be rewritten to ship it — not
  // the name, not the fifteen distinct toys, not the hand-chosen star — and if any
  // of it had, the cupboard was not finished when it was called finished.
  // 1.4.10 added a tenth door of its own (Home & Everyday), so the fidgets
  // are no longer last — but they are still the second-to-last shipped
  // shelf, ahead of the new one and behind nothing staged.
  assert.equal(cupboards.length, 10, 'the shipped list grew by exactly the one door, then by one more in 1.4.10');
  assert.equal(cupboards[cupboards.length - 2].id, 'fidgets',
    'second-to-last now, with Home & Everyday the last shipped door');
});

test('the public kitchen still resolves by identity, and the fidgets are on its shelf now', () => {
  // The identity is the part that did not change, and it is the part worth keeping
  // first: shipping a cupboard by editing a list must not have turned the public
  // path into something that rebuilds per render.
  assert.equal(allTools.length, 151);
  assert.equal(resolveTools(false), allTools, 'the same array object, so nothing per-render is rebuilt');
  assert.equal(resolveCupboards(false), cupboards, 'and the same cupboard list');
  assert.equal(resolveCupboards(false).length, 10);
  assert.equal(resolveTools(false).filter(t => t.backup).length, 0, 'no utility claims to be an experiment');
  // These three were the opposite assertion in 1.4S2 — "no fidget reaches the
  // public shelf" — and inverting them is the whole of the graduation.
  assert.equal(resolveTools(false).filter(t => t.cupboard === 'fidgets').length, 15,
    'all fifteen fidgets reach the public shelf');
  assert.equal(cupboardToolCount('fidgets', false), 15,
    'and asked without the backup flag the door reports fifteen tools a visitor can actually open');
  assert.equal(cupboardToolCount('fidgets'), 15, 'with the flag defaulted, which is how the renderer asks');
});

test('the test kitchen hides nothing on this shelf, and the fifteen fidgets stayed shipped', () => {
  const tools = resolveTools(true);
  // This suite used to assert that the test kitchen gained nothing at all, because
  // nothing was staged anywhere. 1.4KC1 staged Utility Studio in the code cupboard
  // and 1.4KC2 gave it a cupboard of its own; 1.4 emptied both and 1.4.7 deleted the
  // studio, so the two kitchens resolve the same list again. What
  // this test has always been for is
  // that the fidgets shipped and stayed shipped, so that is what it now asks.
  const stagedShelves = backupCupboards.reduce((n, c) => n + c.tools.length, 0);
  assert.equal(tools.length, allTools.length + backupToolAdditions.length + stagedShelves,
    'one utility per thing staged, by either mechanism, and no more than that');
  assert.equal(backupToolAdditions.filter(b => b.cupboard === 'fidgets').length, 0,
    'the older mechanism splices nothing onto this shelf');
  assert.equal(backupCupboards.filter(c => c.id === 'fidgets').length, 0,
    'and the newer one stages no cupboard of fidgets either');
  assert.equal(tools.filter(t => t.backup && t.cupboard === 'fidgets').length, 0,
    'and no fidget is flagged as an experiment: all fifteen shipped in 1.3.5');
  const fidgets = tools.filter(t => t.cupboard === 'fidgets');
  assert.equal(fidgets.length, 15);
  assert.equal(fidgets.filter(t => t.star).length, 1, 'exactly one star on the shelf');
  assert.equal(fidgets.find(t => t.star).id, cupboards.find(c => c.id === 'fidgets').star);

  const cups = resolveCupboards(true);
  assert.equal(cups.length, cupboards.length + backupCupboards.length,
    'the shipped ten, plus whatever shelf is staged behind the door');
  assert.deepEqual(cups.slice(0, cupboards.length), cupboards,
    'and the shipped ten come through untouched and in order, with the staged ones after');
  assert.equal(cups[cupboards.length - 2].id, 'fidgets',
    'so this door is the last of the original doors, with Home & Everyday last shipped and anything staged after both');
  assert.equal(cupboardToolCount('fidgets', true), 15, 'so the door advertises the right number');

  // A cupboard with two stars, or none, is a shelf the layout was never written
  // for — so check all ten rather than trusting the one.
  for (const c of cups) {
    const stars = tools.filter(t => t.cupboard === c.id && t.star);
    assert.equal(stars.length, c.id === 'games' ? 0 : 1, `${c.id} has exactly one star`);
    assert.equal(cupboardToolCount(c.id, true), c.tools.length + backupToolAdditions.filter(b => b.cupboard === c.id).length,
      `${c.id} still counts itself the way it did`);
  }
});

/* ==================== mounting all fifteen, in a DOM ==================== */

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="root"></div></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
assert.equal(typeof window.AudioContext, 'undefined', 'jsdom has no AudioContext, which is the state under test');

const { mountFidgets, FIDGET_IDS } = await import('../tools-fidgets.js');
const appSrc = fs.readFileSync(path.join(process.cwd(), 'app.js'), 'utf8');
const iconsSrc = fs.readFileSync(path.join(process.cwd(), 'icons-25d.js'), 'utf8');

const root = () => window.document.querySelector('#root');
const $ = sel => window.document.querySelector(sel);
const $$ = sel => [...window.document.querySelectorAll(sel)];
const click = el => { assert.ok(el, 'the control exists'); el.dispatchEvent(new window.Event('click', { bubbles: true })); };
const byText = t => $$('button').find(b => b.textContent.trim() === t) || null;
const wait = () => new Promise(r => realRaf(() => r()));
const waitFrames = async n => { for (let i = 0; i < n; i++) await wait(); };

// A stat box renders its label and its value in two sibling nodes, so its
// textContent is "Flips1" — the value on its own lives in .stat-mid. Reading the
// wrong one of those makes every assertion below pass for the wrong reason.
const stat = i => {
  const b = $$('.stat-box')[i];
  assert.ok(b, `stat box ${i} is on the panel`);
  return b.querySelector('.stat-mid').textContent;
};

const pointer = (type, x, y = 100) => new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
/** Down, move, up — a real drag, which is the only input some of these take. */
const drag = (el, x0, x1) => {
  el.dispatchEvent(pointer('pointerdown', x0));
  el.dispatchEvent(pointer('pointermove', x1));
  el.dispatchEvent(pointer('pointerup', x1));
};

// rAF is counted rather than stubbed: stubbing it to a no-op would hide the one
// failure this cupboard is most likely to have, which is a loop that keeps asking
// for frames after the window has closed.
let framesRequested = 0;
let framesCancelled = 0;
const realRaf = globalThis.requestAnimationFrame.bind(window);
const realCaf = globalThis.cancelAnimationFrame.bind(window);
globalThis.requestAnimationFrame = cb => { framesRequested++; return realRaf(cb); };
globalThis.cancelAnimationFrame = id => { framesCancelled++; return realCaf(id); };

let teardown = null;
function open(id) {
  if (teardown) { teardown(); teardown = null; }
  root().replaceChildren();
  teardown = mountFidgets(id, root());
  return teardown;
}

test('every fidget mounts, uses the shared cozy panel, and cancels the frames it asked for', () => {
  // 1.5.5: a shelf is a classification, a workshop is where the code lives, so
  // the module's list and the shelf's list legitimately differ by the tools
  // the correction filed across the neighbouring borders. The workshop keeps
  // implementing stress-ball, zen-garden, sand-timer and kaleidoscope (shelved
  // in Everyday and in Videography now); the shelf holds storyboard-board and
  // aspect-safe-guide from the video workshop and countdown-timer and stopwatch
  // from Everyday's. mountUtility's fallback is what serves those four from
  // this shelf, and the all-tools sweep drives them.
  const fidgetsShelf = cupboards.find(c => c.id === 'fidgets').tools.map(t => t[0]);
  assert.equal(fidgetsShelf.length, 15, 'the shelf is still fifteen');
  assert.deepEqual(FIDGET_IDS.filter(id => !fidgetsShelf.includes(id)),
    ['stress-ball', 'zen-garden', 'sand-timer', 'kaleidoscope'],
    'the workshop still implements the four crossers filed on neighbouring shelves');
  assert.deepEqual(fidgetsShelf.filter(id => !FIDGET_IDS.includes(id)),
    ['storyboard-board', 'aspect-safe-guide', 'countdown-timer', 'stopwatch'],
    'and the shelf holds four tools served by neighbouring workshops');

  // Ten of the fifteen move on a frame loop and five are grids you click. Naming
  // them is the assertion: a fidget that animates when it should not is a drain,
  // and one that does not animate when it should is broken, and both look exactly
  // the same to a test that only mounts.
  const ANIMATED = new Set([
    'fidget-spinner', 'infinite-bubble', 'stress-ball', 'newtons-cradle', 'satisfying-clicker',
    'gear-train', 'spinner-ring', 'sand-timer', 'magnetic-putty', 'kaleidoscope'
  ]);

  for (const id of FIDGET_IDS) {
    const reqBefore = framesRequested;
    const canBefore = framesCancelled;
    const stop = open(id);
    assert.equal(typeof stop, 'function', `${id} hands back a teardown`);
    assert.equal($$('.game-panel').length, 1, `${id} renders exactly one .game-panel`);
    assert.ok($$('.tool-note').length >= 1, `${id} says what it is for`);
    assert.equal($$('canvas').length, 0,
      `${id} draws with elements rather than a canvas, so it works in a DOM with no 2d context`);

    // The kitchen's UI rule: no native form controls anywhere, because they are
    // the one thing that cannot be made to look like the rest of it.
    for (const banned of ['select', 'input[type="range"]', 'input[type="checkbox"]', 'input[type="color"]']) {
      assert.equal(window.document.querySelectorAll(banned).length, 0, `${id} must NOT use ${banned}`);
    }
    for (const b of $$('button')) {
      assert.ok(b.textContent.trim() || b.getAttribute('aria-label'), `${id}: every button is named for a screen reader`);
    }

    const animated = framesRequested > reqBefore;
    assert.equal(animated, ANIMATED.has(id),
      `${id} ${ANIMATED.has(id) ? 'animates on a frame loop' : 'is a toy you click, and asks for no frames'}`);

    stop();
    teardown = null;
    if (animated) {
      assert.ok(framesCancelled > canBefore,
        `${id} cancelled the frame it had asked for — a loop left running behind a closed window is a battery drain with a cute name`);
    } else {
      assert.equal(framesCancelled, canBefore, `${id} had nothing to cancel`);
    }
  }
});

test('an unknown id is refused rather than falling through to another cupboard', () => {
  root().replaceChildren();
  assert.equal(mountFidgets('art-studio', root()), false);
  assert.equal(mountFidgets('nope', root()), false);
  assert.equal(root().children.length, 0, 'and it left nothing behind');
});

/* ==================== the toys, driven ==================== */

test('Pop-It pushes a bubble through, counts what is through now, and flips to the other side', () => {
  open('pop-it');
  const cells = $$('button[aria-pressed]');
  assert.equal(cells.length, 30, 'six by five');
  assert.ok(cells.every(c => c.getAttribute('aria-pressed') === 'false'), 'all of them start out');
  assert.equal(stat(0), '0 of 30');

  click(cells[0]);
  assert.equal(cells[0].getAttribute('aria-pressed'), 'true', 'the first one goes through');
  assert.equal(stat(0), '1 of 30', 'and is counted');

  click(cells[0]);
  assert.equal(cells[0].getAttribute('aria-pressed'), 'false', 'it does not stay through');
  assert.equal(stat(0), '0 of 30',
    'and the readout goes back down: it counts what is through now, so pushing one back out and through again is still one bubble, never 31 of 30');

  for (const c of cells) click(c);
  assert.equal(stat(0), '30 of 30', 'the whole side can be done');
  assert.ok(cells.every(c => c.getAttribute('aria-pressed') === 'true'));

  const firstColor = cells[0].style.background;
  click(byText('Flip the side'));
  assert.ok(cells.every(c => c.getAttribute('aria-pressed') === 'false'), 'flipping pushes every bubble back out at once');
  assert.equal(stat(0), '0 of 30');
  assert.notEqual(cells[0].style.background, firstColor, 'and turns a different colour over');
});

test('Bubble Wrap pops once per bubble, refills at the end of a sheet, and remembers the best sheet', () => {
  open('bubble-wrap');
  const cells = () => $$('button[aria-label^="Bubble row"]');
  assert.equal(cells().length, 60, 'ten by six');

  click(cells()[0]);
  click(cells()[0]);
  assert.equal(stat(0), '1', 'the second click lands on a bubble that is already flat');

  for (const c of cells().slice(0, 30)) click(c);
  click(byText('Fresh sheet'));
  assert.equal(stat(2), '30', 'half a sheet is remembered as the best run so far');
  assert.equal(stat(1), '2', 'and a new sheet is out');

  for (const c of cells()) click(c);
  assert.equal(stat(1), '3', 'finishing a sheet draws another one');
  assert.equal(stat(2), '60',
    'a whole sheet beats half a sheet — the best is a per-sheet run, not the lifetime total, which would only ever climb');
  assert.ok(cells().every(c => c.style.transform === 'scale(1)'), 'every bubble on the new sheet is whole again');
});

test('Fidget Spinner: a flick spins it up, friction brings it to rest, and the turn counter counts', async () => {
  open('fidget-spinner');
  const disc = $('[aria-label="The spinner"]');
  assert.equal(stat(0), '0 RPM', 'it starts still');
  assert.equal(stat(2), '0', 'and has turned no times');

  click(byText('Flick'));
  await wait();
  assert.match(disc.style.transform, /^rotate\(-?[\d.]+deg\)$/, 'the disc has been given a rotation');
  const rpm = () => Number(stat(0).replace(/\D/g, ''));
  const fast = rpm();
  assert.ok(fast > 100, `a flick gets it up to speed (${stat(0)})`);

  await waitFrames(40);
  const slower = rpm();
  assert.ok(slower > 0 && slower < fast, `friction is taking the speed away (${fast} → ${slower} RPM)`);
  const turns = Number(stat(2));
  assert.ok(turns > 0,
    `a spinning disc accumulates turns (${turns}) — a counter read off an angle taken modulo 360 can never leave zero, and reads perfectly in the source`);
  assert.ok(Number(stat(1).replace(/\D/g, '')) >= slower, 'and the fastest it went was kept');

  // A hard flick would take six seconds of frames to run down, so stop it and
  // give it a small drag instead: the rest of the spin can then be watched to the
  // end, which is the half of this that matters.
  click(byText('Stop it'));
  drag(disc, 200, 201);
  await waitFrames(3);
  assert.notEqual(stat(0), '0 RPM', 'a drag round the bearing spins it, gently');
  await waitFrames(160);
  assert.equal(stat(0), '0 RPM', 'and it comes to rest on its own, because a spinner that cannot stop is not a spinner');
});

test("Newton's Cradle moves only the two end balls, and hands momentum across the middle three", async () => {
  open('newtons-cradle');
  const balls = $$('button[aria-label^="Ball "]');
  assert.equal(balls.length, 5, 'five balls in a row');
  const arms = () => balls.map(b => b.parentElement.style.transform);

  click(balls[2]);
  assert.deepEqual(arms(), ['', '', '', '', ''], 'the middle ball is not liftable, so nothing has moved');
  assert.equal(stat(0), '0', 'and no clack was counted for a ball that cannot swing');

  click(byText('Lift both'));
  let clacks = 0;
  for (let i = 0; i < 220 && clacks < 3; i++) {
    await wait();
    clacks = Number(stat(0));
  }
  assert.ok(clacks >= 2, `the two ends came in and clacked (counted ${clacks})`);

  const moved = arms();
  assert.equal(moved[1], '', 'ball two never moved');
  assert.equal(moved[2], '', 'nor ball three');
  assert.equal(moved[3], '', 'nor ball four: momentum goes through the row, not along it');
  assert.notEqual(moved[0], '', 'and the ends did');
  assert.ok(Number(stat(1)) >= 2, 'each transfer was counted as a swing as well');
});

test('Satisfying Clicker counts, keeps a combo while you are quick, and drops it when you are not', async () => {
  open('satisfying-clicker');
  const big = $('[aria-label="The button"]');

  click(big); click(big); click(big);
  assert.equal(stat(0), '3');
  assert.equal(stat(1), '×3', 'three clicks in quick succession are a combo of three');

  await new Promise(r => setTimeout(r, 1000));
  await wait();
  click(big);
  assert.equal(stat(0), '4', 'the count survives the pause');
  assert.equal(stat(1), '×1', 'the combo does not');
  click(byText('Best combo'));
  assert.equal(stat(1), '×3 best', 'and the best one it saw is remembered');
});

test('Switch Board flips twenty switches, and the patterns really do set every one', () => {
  open('switch-board');
  const switches = $$('button[aria-label^="Switch "]');
  assert.equal(switches.length, 20, 'five by four');
  assert.ok(switches.every(s => s.getAttribute('aria-pressed') === 'false'));

  click(switches[0]);
  assert.equal(stat(1), '1', 'a flip is counted');
  assert.equal(stat(0), '1 of 20');
  click(switches[0]);
  assert.equal(stat(0), '0 of 20', 'on then off is back to off');

  click(byText('All on'));
  assert.equal(stat(0), '20 of 20');
  assert.ok(switches.every(s => s.getAttribute('aria-pressed') === 'true'));
  assert.equal(switches[0].firstChild.style.transform, 'translateY(15px)', 'and the knob travelled down with it');

  click(byText('Every other one'));
  assert.equal(stat(0), '10 of 20', 'a checkerboard is half of them');

  click(byText('All off'));
  assert.equal(stat(0), '0 of 20');
  assert.equal(stat(1), '2',
    'the two switches you flipped yourself are counted; setting the whole board at once is a pattern, not twenty flips');
});

test('Sand Timer runs down from whichever half is full, and flipping it is one operation', () => {
  open('sand-timer');
  assert.equal(stat(0), '60 grains', 'it starts full at the top');
  assert.equal(stat(1), '0.0s');

  click(byText('Empty the top'));
  assert.equal(stat(0), '0 grains');
  assert.equal(stat(1), '20.0s');

  click(byText('Flip it'));
  assert.equal(stat(0), '60 grains',
    'whatever had fallen is now at the top — not a fresh sixty from a timer that had only half run');
  assert.equal(stat(1), '0.0s');
  assert.equal(stat(2), '1');

  click(byText('Flip it'));
  assert.equal(stat(0), '0 grains', 'and flipping a full timer empties it, which is what flipping means');
  assert.equal(stat(2), '2');
});

test('Fidget Cube shows six sides, and stops the one you leave', async () => {
  const reqAtOpen = framesRequested;
  open('fidget-cube');
  // Captured after the mount, because `open()` tears the previous fidget down and
  // that teardown cancels a frame of its own.
  const tabs = $$('.gtab');
  assert.equal(tabs.length, 6, 'click, switch, roller, gears, joystick, breathe');
  assert.equal(tabs[0].getAttribute('aria-pressed'), 'true');
  // Compared against the count at open rather than against zero: these counters
  // are global to the file, and every fidget mounted before this one has moved them.
  assert.equal(framesRequested, reqAtOpen, 'the first side is a button, so mounting it animates nothing');
  const canBefore = framesCancelled;
  const reqBefore = framesRequested;
  click(tabs[3]);
  assert.equal(tabs[3].getAttribute('aria-pressed'), 'true', 'the Gears side is showing');
  assert.equal(tabs[0].getAttribute('aria-pressed'), 'false');
  assert.ok(framesRequested > reqBefore, 'and the gears started turning');
  await wait();
  assert.ok(framesCancelled === canBefore, 'nothing needed cancelling yet, because the side before it did not animate');

  click(tabs[1]);
  assert.ok(framesCancelled > canBefore,
    'leaving the gears cancelled their loop rather than leaving two running at once');

  const sw = $('[aria-label="The rocker switch"]');
  assert.equal(sw.getAttribute('aria-pressed'), 'false');
  click(sw);
  assert.equal(sw.getAttribute('aria-pressed'), 'true', 'the rocker flips');
  assert.equal(stat(0), '1', 'and counts on its own side');
  click(sw);
  assert.equal(sw.getAttribute('aria-pressed'), 'false', 'and flips back');
});

test('Kaleidoscope repaints for both of its sliders, and the mirror count is what it says', () => {
  open('kaleidoscope');
  const disc = $('[aria-label="The kaleidoscope"]');
  // jsdom rewrites the hex colours as rgb() but keeps the percentages, and each
  // segment carries exactly two of them.
  const mirrors = () => (disc.style.background.match(/%/g) || []).length / 2;
  assert.equal(mirrors(), 12, 'twelve segments to begin with');
  assert.equal(stat(1), '12', 'and the panel says twelve');

  click($('[aria-label="Increase Mirrors"]'));
  click($('[aria-label="Increase Mirrors"]'));
  assert.equal(mirrors(), 16, 'four more mirrors, actually painted');
  assert.equal(stat(1), '16', 'the readout follows the disc');

  click($('[aria-label="Decrease Mirrors"]'));
  assert.equal(mirrors(), 14);
  assert.equal(stat(1), '14');

  const before = disc.style.background;
  click($$('.gtab').find(b => b.textContent === 'Sea'));
  assert.notEqual(disc.style.background, before, 'a different palette is a different disc');
  assert.equal(mirrors(), 14, 'and it kept the mirror count it had');
});

test('Zen Garden rakes what you click, and smoothing it is complete', () => {
  open('zen-garden');
  const grains = $$('[aria-label^="Sand row "]');
  assert.equal(grains.length, 180, 'eighteen by ten');
  assert.equal(stat(0), '0%');

  click(grains[0]);
  click(grains[1]);
  assert.notEqual(grains[0].style.transform, 'none', 'a raked grain is turned');
  assert.equal(stat(0), '1%', 'two grains of a hundred and eighty is one percent');

  click(byText('Rake a pattern'));
  assert.equal(stat(0), '100%');
  assert.ok(grains.every(g => g.style.transform !== 'none'), 'every grain has been turned');

  click(byText('Smooth it flat'));
  assert.equal(stat(0), '0%');
  assert.ok(grains.every(g => g.style.transform === 'none'), 'and flat means flat');
  assert.equal(stat(1), '1 times');
});

/* ==================== the wiring around it ==================== */

test('app.js reaches the cupboard through the list that knows about it, in all four places', () => {
  // app.js imports style.css and cannot be loaded here, so these are source pins.
  // They are worth having because the failure they cover is silent: a lookup
  // against the shipped `cupboards` answers undefined for a backup cupboard, and
  // undefined renders as a door with no name rather than as an error.
  // 1.5 moved the definitions into cupboards.js (catalog.js re-exports them for
  // older importers) and the eight mounters behind utilities.js, so the pins
  // below name the new homes; what they guard is unchanged.
  assert.match(appSrc, /import \{ resolveCupboards, resolveTools, cupboardToolCount \} from '\.\/cupboards\.js';/);
  assert.match(appSrc, /import \{ mountUtility \} from '\.\/utilities\.js';/);
  assert.match(appSrc, /\.\.\.resolveCupboards\(BACKUP_BUILD\),/, 'the wall is built from the resolved list');
  assert.ok(!/\bcupboards\.(find|some|map|filter|flatMap)\(/.test(appSrc),
    'no shelf lookup goes to the shipped list alone — every one of them would answer undefined for the new cupboard');
  assert.match(appSrc, /const BACKUP_BUILD = isBackupBuild\(\);\s*\n[\s\S]{0,600}?const ALL_CUPBOARDS/,
    'and the build is known before the wall is assembled, not after');

  assert.match(appSrc, /fidgets: \{ color: '#e79a6e', trim: '#b5643c', doodles: \['◉', '✧'\], tagline: 'FIFTEEN THINGS FOR YOUR HANDS\.' \}/,
    'the door has a colour, a trim and a signboard of its own');
  assert.match(fs.readFileSync('utilities.js', 'utf8'), /fidgets: mountFidgets,/,
    'the loader registers the fidgets mounter for the fidgets cupboard, ahead of the fall-through to Text & Art');
  assert.match(appSrc, /cupboardToolCount\(c\.id, BACKUP_BUILD\)/, 'the door counts with the same flag everything else uses');
});

test('the cupboard and all fifteen props are drawn, so no door or shelf slot falls back to a generic tile', () => {
  assert.match(iconsSrc, /^\s{4}fidgets: `<svg class="game-svg" viewBox="0 0 96 96" fill="none">$/m,
    'cupboardIconSVG has an entry for the new door');
  for (const id of FIDGET_IDS) {
    const key = /^[a-z]+$/.test(id) ? `${id}:` : `'${id}':`;
    assert.ok(iconsSrc.includes(key + ' wrapTile('), `${id} has its own prop in TOOL_SVGS`);
  }
});

test('the public page reaches the cupboard, and the flag no longer decides who does', async () => {
  const indexSrc = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  assert.ok(!indexSrc.includes('data-backup="1"'), 'index.html still does not raise the backup flag');
  // 1.4S2 pinned the opposite of this test: no route to any of it from the public
  // page. Undoing that is what shipping means, so the assertions below are the old
  // ones read backwards — same page, no flag, and the door is there.
  const { isBackupBuild, isPublicBuild } = await import('../build-mode.js');
  globalThis.document = { documentElement: { dataset: {} } };
  assert.equal(isBackupBuild(), false, 'the public page is not a backup build');
  assert.equal(isPublicBuild(), true);
  assert.equal(resolveTools(isBackupBuild()), allTools, 'so it resolves the shipped array');
  assert.equal(resolveCupboards(isBackupBuild()).length, 10, 'and ten doors, fidgets and the everyday shelf among them');
  assert.ok(resolveCupboards(isBackupBuild()).some(c => c.id === 'fidgets'),
    'the door is on the public page without asking for anything');
  assert.equal(resolveTools(isBackupBuild()).filter(t => t.cupboard === 'fidgets').length, 15,
    'with all fifteen utilities behind it');
  globalThis.document = { documentElement: { dataset: { backup: '1' } } };
  assert.equal(isBackupBuild(), true);
  assert.equal(resolveCupboards(isBackupBuild()).length, cupboards.length + backupCupboards.length,
    'and the test kitchen resolves the shipped ten plus whatever is staged — the flag still works, it just withholds nothing from this shelf');
});
