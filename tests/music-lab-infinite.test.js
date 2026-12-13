/**
 * The Waffle Music Lab's Song Maker, mounted in a DOM and grown.
 *
 * The grid used to be `const cols = 16` and `const rows = 14`, which is what "16
 * places" meant: not a limit somebody chose, just the size the arrays were
 * allocated at. Both axes grow now, and this suite runs the growth rather than
 * reading the source, because the interesting failures are behaviours:
 *
 *   - a row added in the wrong place re-pitches the whole tune. The degree a row
 *     sings is state anchored to the top row, so a row can go on top or underneath
 *     with every note already written keeping its pitch. Derive that degree from
 *     `rows` instead — as this grid did — and the bottom row is welded to the root,
 *     so a row added underneath transposes the whole tune up a degree. Nothing about
 *     either is visible in the source of the button that adds it, so both directions
 *     are run here and read back off the note names the row chips print.
 *   - steps added out of phase with the beat shading put the bar line in the
 *     wrong place within four clicks.
 *   - rebuilding the buttons from state only works if the notes live in the
 *     arrays underneath, and a grid that lost its tune on every "+ Row" would
 *     still pass every source assertion anyone would think to write.
 *
 * Mounted with no AudioContext, the same state the bench suite uses: a page
 * nobody has interacted with yet has one, and every voice has to return early
 * rather than throw.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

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
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });
assert.equal(typeof window.AudioContext, 'undefined', 'jsdom has no AudioContext, which is the state under test');

const { mountMusic } = await import('../tools-music.js');
const musicSrc = fs.readFileSync('tools-music.js', 'utf8');

const root = () => window.document.querySelector('#root');
const $$ = sel => [...window.document.querySelectorAll(sel)];
const click = el => el.dispatchEvent(new window.Event('click', { bubbles: true }));

let teardown = null;

/** Mount fresh on the Song Maker, which is the mode it opens in. */
function openSongMaker() {
  if (teardown) { teardown(); teardown = null; }
  root().replaceChildren();
  // The Song Maker keeps its song between mounts now, so a fresh mount means an empty
  // store: without this, one test's clicks come back as the next test's opening grid
  // and the starter melody nobody can see the difference in becomes a lie.
  window.localStorage.clear();
  teardown = mountMusic('waffle-music-lab', root());
  const g = grid();
  assert.ok(g.notes.length, 'the Song Maker draws its grid on mount');
  return g;
}

/** The two backgrounds an unlit cell can have: a beat, and an off-beat. */
const OFF = new Set(['#f6ebd5', '#fffdf8', 'rgb(246, 235, 213)', 'rgb(255, 253, 248)']);
const BEAT = new Set(['#f6ebd5', 'rgb(246, 235, 213)']);

function grid() {
  const notes = $$('button[aria-label^="Note row"]');
  // Drum rows are labelled with the drum's own name from the kit, so they are
  // found by being the step buttons that are not note rows rather than by a prefix
  // that used to say "Drum" and now says "Kick", "Snare", "Closed Hat", "Tom Mid".
  const drums = $$('button[aria-label]').filter(b => /^(?!Note row).+ step \d+$/.test(b.getAttribute('aria-label')));
  const drumRow = name => drums.filter(b => b.getAttribute('aria-label').startsWith(`${name} step `));
  // The gutter chip at the head of every row prints the note that row sings, so the
  // pitch of each row is readable straight off the DOM. That is what lets the growth
  // tests assert the *tune* did not move rather than only that the lit cells did not.
  const chips = $$('button[aria-label^="Row "]');
  const pos = b => {
    // A lit cell says which instrument is on it as well as where it is, so the
    // position has to be read off the front of the label rather than the whole of it.
    const m = /^Note row (\d+) step (\d+)(?:, .+)?$/.exec(b.getAttribute('aria-label'));
    return { r: Number(m[1]) - 1, c: Number(m[2]) - 1 };
  };
  const stat = $$('.stat-mid').map(e => e.textContent).find(t => /rows? × \d+ steps?/.test(t));
  return {
    notes,
    drums,
    drumRow,
    stat,
    lit: () => notes.filter(b => !OFF.has(b.style.background)).map(pos),
    cell: (r, c) => notes.find(b => { const p = pos(b); return p.r === r && p.c === c; }),
    rows: () => new Set(notes.map(b => pos(b).r)).size,
    cols: () => new Set(notes.map(b => pos(b).c)).size,
    chips: () => chips.map(b => b.textContent.trim()),
    chipColors: () => chips.map(b => b.style.background),
    btn: label => $$('button').find(b => b.textContent.trim() === label)
  };
}

/**
 * A chip's note name back to a MIDI number, so two rows can be compared by pitch
 * rather than by the spelling of it. The inverse of the lab's own `midiToName`.
 */
const CHIP_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function midiOf(name) {
  const m = /^([A-G]#?)(-?\d+)$/.exec(name);
  assert.ok(m, `"${name}" is a note name — not NaN, not empty`);
  return (Number(m[2]) + 1) * 12 + CHIP_NOTE_NAMES.indexOf(m[1]);
}

const size = g => `${g.rows()} rows × ${g.cols()} steps`;

test('it opens at fourteen rows of sixteen steps, and says so on the panel', () => {
  const g = openSongMaker();
  assert.equal(g.rows(), 14);
  assert.equal(g.cols(), 16);
  assert.equal(g.notes.length, 14 * 16, 'every cell is a button');
  assert.equal(g.drums.length, 4 * 16, 'four drum rows across the same sixteen steps');
  for (const [name, lit] of [['Kick', 4], ['Snare', 4], ['Closed Hat', 7], ['Tom Mid', 0]]) {
    assert.equal(g.drumRow(name).length, 16, `a row of sixteen ${name} cells`);
    assert.equal(g.drumRow(name).filter(b => !OFF.has(b.style.background)).length, lit,
      `and the ${name} pattern it opens with`);
  }
  assert.equal(g.stat, '14 rows × 16 steps', 'the readout is the grid\u2019s real size, not a label');
  // Eight notes in the starter melody. If the OFF set above did not match what
  // jsdom actually stores, this count would be 0 or 224 and nothing below would
  // mean anything — so the suite checks its own detector first.
  assert.equal(g.lit().length, 8, 'the melody it opens with is eight notes');
});

test('a row goes on top, and every note already written keeps its pitch', () => {
  const g = openSongMaker();
  const before = g.lit();
  click(g.btn('+ Row'));
  const after = grid();
  assert.equal(after.rows(), 15, 'the grid grew by one row');
  assert.equal(after.cols(), 16, 'and by nothing else');
  assert.equal(after.notes.length, 15 * 16, 'so fifteen rows of buttons exist');
  assert.equal(after.stat, '15 rows × 16 steps');
  assert.equal(after.lit().length, before.length, 'no note was added or lost');
  // getRowMidi counts up from the bottom row, so a row prepended at the top moves
  // every existing note one index down the array while leaving its pitch exactly
  // where it was. Appended at the bottom instead, the array indices would have
  // stayed and every pitch would have moved down a scale degree.
  const shifted = before.map(p => ({ r: p.r + 1, c: p.c }));
  assert.deepEqual(after.lit(), shifted, 'each note moved down one row index, which is up one pitch slot');
  assert.equal(after.cell(0, 0) && !OFF.has(after.cell(0, 0).style.background), false,
    'and the new top row starts empty');
});

test('a row goes underneath, and every note already written keeps its pitch', () => {
  const g = openSongMaker();
  const before = g.lit();
  const chipsBefore = g.chips();
  assert.equal(chipsBefore.length, 14, 'one chip per row, so the suite really is reading pitches');
  click(g.btn('+ Row Below'));
  const after = grid();
  assert.equal(after.rows(), 15, 'the grid grew by one row');
  assert.equal(after.cols(), 16, 'and by nothing else');
  assert.equal(after.notes.length, 15 * 16, 'so fifteen rows of buttons exist');
  assert.equal(after.stat, '15 rows × 16 steps');
  assert.equal(after.lit().length, before.length, 'no note was added or lost');
  // The mirror image of "+ Row". That one prepends, so every note moves down a row
  // index and keeps its pitch. This one appends, so every note stays in the very cell
  // it was in — and keeps its pitch too, which is only true because the degree a row
  // sings is anchored to the top row instead of being derived from `rows`.
  assert.deepEqual(after.lit(), before, 'not one note moved, because the row went underneath them');
  const chipsAfter = after.chips();
  assert.equal(chipsAfter.length, 15, 'and the new row has a chip of its own');
  assert.deepEqual(chipsAfter.slice(0, 14), chipsBefore,
    'every row that was already there still sings the note it sang');
  assert.equal(midiOf(chipsAfter[14]), midiOf(chipsBefore[13]) - 1,
    'the new bottom row is the next degree down — a semitone under the root, in Major');
  const bottom = after.cell(14, 0);
  assert.ok(bottom && OFF.has(bottom.style.background), 'and it starts empty');
});

test('growing downward has no ceiling, and the rows under the root are still real notes', () => {
  const g = openSongMaker();
  const before = g.lit();
  const chipsBefore = g.chips();
  for (let i = 0; i < 20; i++) click(grid().btn('+ Row Below'));
  const after = grid();
  assert.equal(after.rows(), 34, 'fourteen rows plus twenty underneath');
  assert.equal(after.cols(), 16, 'and no sideways growth at all');
  assert.equal(after.notes.length, 34 * 16, '544 buttons, all of them drawn');
  assert.equal(after.stat, '34 rows × 16 steps');
  assert.deepEqual(after.lit(), before, 'the melody never moved: twenty rows went underneath it');
  const chips = after.chips();
  assert.equal(chips.length, 34, 'one chip for every row, down to the new bottom');
  assert.deepEqual(chips.slice(0, 14), chipsBefore, 'the fourteen rows it opened with kept their notes');
  // Twenty rows below the root is twenty negative scale degrees, and that is where a
  // `%` remainder indexes the scale at -1 and hands back `undefined`: NaN into the
  // pitch, and nothing at all printed on the chip. So the names are the assertion.
  const midi = chips.map(midiOf);
  for (let r = 1; r < midi.length; r++) {
    assert.ok(midi[r] < midi[r - 1], `row ${r + 1} (${chips[r]}) sits below row ${r} (${chips[r - 1]})`);
    const gap = midi[r - 1] - midi[r];
    assert.ok(gap === 1 || gap === 2,
      `and by one scale step, which in Major is a semitone or a tone — row ${r + 1} is ${gap} under row ${r}`);
  }
  // The chip colour is derived from the same degree, so it needs the same floored
  // remainder: a negative index into the palette paints the chip with nothing.
  for (const [r, bg] of after.chipColors().entries()) {
    assert.ok(bg && bg !== 'undefined', `the chip on row ${r + 1} is painted (${bg || 'nothing'})`);
  }
});

test('a bar is eight steps, and the beat shading stays in phase with it', () => {
  const g = openSongMaker();
  const before = g.lit();
  click(g.btn('+ Bar'));
  const after = grid();
  assert.equal(after.cols(), 24, 'sixteen steps became twenty-four');
  assert.equal(after.rows(), 14, 'and the rows did not move');
  assert.equal(after.notes.length, 14 * 24);
  assert.equal(after.stat, '14 rows × 24 steps');
  assert.deepEqual(after.lit(), before, 'the tune is where it was, and the new bar is empty');
  // Every fourth cell is shaded as a beat. Growing by anything other than a
  // multiple of four would slide that shading against the bar line it marks.
  for (const c of [16, 20]) {
    const cell = after.cell(0, c);
    assert.ok(BEAT.has(cell.style.background), `step ${c + 1} is shaded as a beat`);
    assert.ok(!BEAT.has(after.cell(0, c + 1).style.background), `and step ${c + 2} is not`);
  }
});

test('the new cells are live, in both directions', () => {
  const g = openSongMaker();
  click(g.btn('+ Bar'));
  const grown = grid();
  const cell = grown.cell(3, 20);
  assert.ok(OFF.has(cell.style.background), 'a cell in the new bar starts empty');
  click(cell);
  assert.ok(!OFF.has(cell.style.background), 'and clicking it writes a note');
  assert.equal(grid().lit().length, 9, 'which is one more note than the melody it opened with');
  click(grid().cell(3, 20));
  assert.equal(grid().lit().length, 8, 'and clicking it again takes the note back out');
});

test('growth has no ceiling, and a big grid still holds its tune', () => {
  const g = openSongMaker();
  const before = g.lit();
  for (let i = 0; i < 20; i++) click(grid().btn('+ Row'));
  for (let i = 0; i < 10; i++) click(grid().btn('+ Bar'));
  const after = grid();
  assert.equal(after.rows(), 34, 'fourteen rows plus twenty');
  assert.equal(after.cols(), 96, 'sixteen steps plus ten bars of eight');
  assert.equal(after.notes.length, 34 * 96, '3264 buttons, all of them drawn');
  assert.equal(after.stat, '34 rows × 96 steps');
  assert.equal(after.lit().length, before.length, 'and the melody survived both kinds of growth');
  assert.deepEqual(after.lit(), before.map(p => ({ r: p.r + 20, c: p.c })),
    'twenty rows underneath it, and not one step sideways');
  // A click in the far corner of a grid this size is the case a rebuild could
  // quietly break: the button exists, the arrays agree, the paint reaches it.
  const corner = after.cell(33, 95);
  assert.ok(corner, 'the last cell of the last row exists');
  click(corner);
  assert.ok(!OFF.has(grid().cell(33, 95).style.background), 'and it takes a note');
});

test('the row-to-pitch mapping is anchored to the top row, which is what makes both directions safe', () => {
  // The one source pin in this file, and it is here because the behaviour above
  // depends on it in a way no amount of clicking would reveal if it were changed
  // later: growth is only pitch-preserving in *both* directions while the degree a
  // row sings is held as state. Derived from `rows` — as it was — the bottom row is
  // welded to the root, and the grid can only grow upward without transposing itself.
  assert.match(musicSrc, /let topDegree = kept\?\.topDegree \?\? rows - 1;/,
    'the top row\u2019s degree is state, not something recomputed from the row count — and a song that was kept brings its own, because where the top row sits is part of the tune rather than part of the panel');
  assert.match(musicSrc, /const rowDegree = r => topDegree - r;/,
    'and one mapping serves both readers of it: the pitch, and the colour of the chip');
  assert.match(musicSrc, /const idx = rowDegree\(r\);/,
    'getRowMidi reads that mapping rather than keeping its own copy');
  assert.match(musicSrc, /scaleIntervals\[idx - oct \* scaleIntervals\.length\];/,
    'a floored remainder, because degrees below the root are negative and `%` keeps the sign');
  assert.match(musicSrc, /grid\.unshift\(Array\(cols\)\.fill\(null\)\);\s*\n\s*rows \+= 1;\s*\n\s*topDegree \+= 1;/,
    'a row on top raises the top degree with it, so nothing underneath it moves');
  assert.match(musicSrc, /grid\.push\(Array\(cols\)\.fill\(null\)\);\s*\n\s*rows \+= 1;\s*\n\s*buildGrid\(\);/,
    'and a row underneath leaves the top degree alone, which is the whole of the trick');
  assert.ok(!/const cols = 16;\s*\n\s*const rows = 14;/.test(musicSrc),
    'the Song Maker\u2019s size is no longer two constants');
});
