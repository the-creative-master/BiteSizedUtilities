/**
 * The Song Maker keeps the song.
 *
 * The grid is the one thing in the Music Lab that is work rather than a setting: rows
 * and bars grown a click at a time, notes placed one at a time on a brush somebody chose,
 * in a scale and a key that give them their pitches. None of it is a field, so the layer
 * that keeps every utility's fields cannot see any of it — the notes live in two arrays
 * in a closure, and the DOM is a rendering of them that is thrown away and rebuilt.
 *
 * So this is run rather than read: write a song by clicking, close the lab, open it
 * again, and look at what is on the grid. The failures that matter are all behaviours —
 * a song that comes back transposed because the key or the top degree was not part of
 * it, a starter melody written over somebody's work, a corrupt record that asks for a
 * billion buttons, and a voice this lab no longer has that would draw a colour and play
 * nothing.
 *
 * Mounted with no AudioContext, the same state the other lab suites use: every voice
 * returns early rather than throwing, and the engine still keeps its key.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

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
assert.equal(globalThis.localStorage, window.localStorage,
  'the store under test is the page’s, or every persistence assertion below is about nothing');

const { mountMusic, readSongState, SONG_ROWS_RANGE, SONG_BPM_RANGE, SONG_KEY_RANGE } = await import('../tools-music.js');
const { progressKey } = await import('../tool-progress.js');
const musicSrc = fs.readFileSync('tools-music.js', 'utf8');

const LAB_ID = 'waffle-music-lab';
const root = () => window.document.querySelector('#root');
const $$ = sel => [...window.document.querySelectorAll(sel)];
const click = el => { assert.ok(el, 'there is something to click'); el.dispatchEvent(new window.Event('click', { bubbles: true })); };

/** The two backgrounds an unlit cell can have: a beat, and an off-beat. */
const OFF = new Set(['#f6ebd5', '#fffdf8', 'rgb(246, 235, 213)', 'rgb(255, 253, 248)']);
const isLit = b => !OFF.has(b.style.background);

let teardown = null;

function grid() {
  const notes = $$('button[aria-label^="Note row"]');
  const drums = $$('button[aria-label]').filter(b => /^(?!Note row).+ step \d+$/.test(b.getAttribute('aria-label')));
  const pos = b => {
    const m = /^Note row (\d+) step (\d+)(?:, .+)?$/.exec(b.getAttribute('aria-label'));
    return { r: Number(m[1]) - 1, c: Number(m[2]) - 1 };
  };
  return {
    notes,
    drumRow: name => drums.filter(b => b.getAttribute('aria-label').startsWith(`${name} step `)),
    stat: $$('.stat-mid').map(e => e.textContent).find(t => /rows? × \d+ steps?/.test(t)),
    lit: () => notes.filter(isLit).map(pos),
    voices: () => notes.filter(isLit).map(b => `${pos(b).r},${pos(b).c}:${b.dataset.voice}`),
    cell: (r, c) => notes.find(b => { const p = pos(b); return p.r === r && p.c === c; }),
    rows: () => new Set(notes.map(b => pos(b).r)).size,
    cols: () => new Set(notes.map(b => pos(b).c)).size,
    chips: () => $$('button[aria-label^="Row "]').map(b => b.textContent.trim()),
    btn: label => $$('button').find(b => b.textContent.trim() === label),
    tab: label => $$('button.is-active').find(b => b.textContent.trim() === label),
    tempo: Number(window.document.querySelector('[aria-label="Tempo"]')?.getAttribute('aria-valuenow')),
    bump: (label, times = 1) => { for (let i = 0; i < times; i++) click($$('button').find(b => b.getAttribute('aria-label') === `Increase ${label}`)); }
  };
}

/** Opens the lab on the Song Maker, which is the mode it opens in. */
function mount() {
  if (teardown) { teardown(); teardown = null; }
  root().replaceChildren();
  teardown = mountMusic(LAB_ID, root());
  const g = grid();
  assert.ok(g.notes.length, 'the Song Maker draws its grid on mount');
  return g;
}

/** Opens it as a first visit: nothing kept, so whatever is on the grid is the default. */
function firstVisit() {
  window.localStorage.clear();
  return mount();
}

/** Closes the lab the way the kitchen does when you click out of it. */
function closeAndReopen() {
  assert.ok(teardown, 'a lab is open');
  teardown();
  teardown = null;
  root().replaceChildren();
  return mount();
}

const storedSong = () => JSON.parse(window.localStorage.getItem(progressKey(LAB_ID)) || 'null')?.deep?.song ?? null;

/** Writes a song worth recognising: three notes on two voices, a kick, and a hat. */
function writeASong() {
  const g = grid();
  click(g.btn('Clear'));
  assert.equal(grid().lit().length, 0, 'cleared first, so nothing below can be the starter melody sneaking through');
  click(grid().btn('Bell'));
  click(grid().cell(0, 0));
  click(grid().cell(3, 5));
  click(grid().btn('Marimba'));
  click(grid().cell(7, 11));
  click(grid().drumRow('Kick')[4]);
  click(grid().drumRow('Closed Hat')[6]);
  return grid();
}

test('a song somebody wrote is on the grid when they come back to it', () => {
  firstVisit();
  const wrote = writeASong();
  const notes = wrote.lit();
  const voices = wrote.voices();
  assert.equal(notes.length, 3, 'three notes were written');
  assert.deepEqual(voices.sort(), ['0,0:Bell', '3,5:Bell', '7,11:Marimba'], 'on two voices, because the brush was changed halfway');
  assert.ok(storedSong(), 'and the song was written down as it was being made, not on the way out');

  const back = closeAndReopen();
  assert.deepEqual(back.lit(), notes, 'the same notes in the same cells');
  assert.deepEqual(back.voices().sort(), voices, 'each one still on the voice it was placed on');
  assert.equal(back.drumRow('Kick').filter(isLit).length, 1, 'the kick');
  assert.equal(back.drumRow('Closed Hat').filter(isLit).length, 1, 'and the hat');
  assert.equal(back.drumRow('Snare').filter(isLit).length, 0, 'with nothing added to it');
});

test('the key, the scale, the tempo and the brush come back with the song, because they are the song', () => {
  const g = firstVisit();
  writeASong();
  click(grid().btn('Blues'));
  click(grid().btn('D'));                     // the key tab
  grid().bump('Tempo', 3);                    // 120 → 135
  click(grid().btn('Flute'));                 // the brush for the next note
  click(grid().cell(1, 1));
  const before = { chips: grid().chips(), tempo: grid().tempo, notes: grid().lit().length };
  assert.equal(before.tempo, 135, 'the tempo moved, which is what the assertions below are about');

  const back = closeAndReopen();
  assert.equal(back.tempo, 135, 'the tempo the song was written at');
  assert.deepEqual(back.chips(), before.chips,
    'every row chip prints the same note name, which is only true if the key and the scale both came back');
  assert.equal(back.lit().length, before.notes, 'and the note written on the new brush is still there');
  assert.equal(back.tab('Blues')?.textContent.trim(), 'Blues', 'the scale tab is the one that was chosen');
  assert.equal(back.tab('D')?.textContent.trim(), 'D', 'and so is the key');
  // The brush is what the next note will sound on, so it is part of what was left.
  click(back.cell(9, 2));
  assert.equal(grid().cell(9, 2).dataset.voice, 'Flute', 'the next note goes down on the voice that was selected');
});

test('a grid that was grown comes back grown, with the tune where it was', () => {
  const g = firstVisit();
  writeASong();
  click(grid().btn('+ Row'));          // on top: every note moves down an index, keeps its pitch
  click(grid().btn('+ Row Below'));    // underneath: nothing moves at all
  click(grid().btn('+ Bar'));          // eight more steps
  const before = { rows: grid().rows(), cols: grid().cols(), stat: grid().stat, chips: grid().chips(), lit: grid().lit() };
  assert.equal(before.stat, '16 rows × 24 steps');

  const back = closeAndReopen();
  assert.equal(back.stat, before.stat, 'the size it was left at, not the size it opens at');
  assert.equal(back.rows(), 16);
  assert.equal(back.cols(), 24);
  assert.deepEqual(back.chips(), before.chips,
    'and the top row still sings the note it sang, which is the anchor the whole growth trick depends on');
  assert.deepEqual(back.lit(), before.lit, 'every note in the cell it was in');
});

test('a song that was cleared stays cleared, rather than opening with the melody again', () => {
  firstVisit();
  writeASong();
  click(grid().btn('Clear'));
  click(grid().cell(4, 4));
  assert.deepEqual(grid().lit(), [{ r: 4, c: 4 }], 'one note, placed after the clear');

  const back = closeAndReopen();
  assert.deepEqual(back.lit(), [{ r: 4, c: 4 }],
    'an empty song is a song, and the starter melody is not written over it — which is also what makes the eight notes below mean something');
});

test('a first visit still gets the melody the grid opens with', () => {
  const g = firstVisit();
  assert.equal(g.lit().length, 8, 'eight notes, on three voices, so the grid opens showing what it can do');
  assert.equal(g.rows(), 14, 'fourteen rows');
  assert.equal(g.cols(), 16, 'and sixteen steps');
  assert.equal(g.tempo, 120, 'at the tempo it has always opened at');
  assert.equal(storedSong(), null, 'and nothing is written down until somebody touches something');
});

test('leaving the mode and coming back to it does not lose the song', () => {
  firstVisit();
  writeASong();
  const before = grid().lit();
  click(grid().btn('🎹 Chords'));
  assert.equal($$('button[aria-label^="Note row"]').length, 0, 'the grid is gone while another mode is up');
  click(grid().btn('🎼 Song Maker'));
  assert.deepEqual(grid().lit(), before, 'and it is the same song underneath, read back from what was kept');
});

/* ------------------------- records that should not be trusted ------------------------ */

const corrupt = [
  ['nothing at all', null],
  ['not an object', 'a song'],
  ['no grid', { rows: 14, cols: 16, topDegree: 13, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', drums: [] }],
  ['no drums', { rows: 14, cols: 16, topDegree: 13, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [] }],
  ['a row count that is not a number', { rows: 'fourteen', cols: 16, topDegree: 13, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [], drums: [] }],
  ['a billion rows', { rows: 1e9, cols: 16, topDegree: 13, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [], drums: [] }],
  ['a degree that is a whole number and nowhere near a pitch', { rows: 2, cols: 2, topDegree: 99999, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [[null, null], [null, null]], drums: [[false, false]] }],
  ['a degree that is not a whole number', { rows: 2, cols: 2, topDegree: 1.5, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [[null, null], [null, null]], drums: [[false, false]] }],
  ['rows that disagree with the grid', { rows: 3, cols: 2, topDegree: 2, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [[null, null], [null, null]], drums: [[false, false]] }],
  ['a ragged grid', { rows: 2, cols: 2, topDegree: 1, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [[null, null], [null]], drums: [[false, false]] }],
  ['ragged drums', { rows: 2, cols: 2, topDegree: 1, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [[null, null], [null, null]], drums: [[false]] }],
  ['a kit that grew past anything real', { rows: 2, cols: 2, topDegree: 1, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell', grid: [[null, null], [null, null]], drums: Array.from({ length: 9 }, () => [false, false]) }]
];

test('a record this lab cannot trust is refused whole, and the grid opens fresh', () => {
  for (const [why, song] of corrupt) {
    window.localStorage.setItem(progressKey(LAB_ID), JSON.stringify({ v: 1, deep: { song } }));
    assert.equal(readSongState(LAB_ID), null, `refused: ${why}`);
    const g = mount();
    assert.equal(g.lit().length, 8, `and the starter melody comes up instead, because ${why} is not a song`);
    assert.equal(g.rows(), 14, `at the size it opens at, whatever the record claimed: ${why}`);
  }
});

test('a record that asks for more grid than a page can hold never gets to ask', () => {
  // The ceiling is not a limit on the music — both axes grow without one — it is a limit
  // on what a record is allowed to make this panel build. A record with an empty grid is
  // refused by the shape check long before this one matters, so these are perfectly well
  // formed and simply enormous, and each one is over on ONE axis only: with both over at
  // once, either check refuses it and neither is proven to be there.
  const over = SONG_ROWS_RANGE.max + 1;
  const at = SONG_ROWS_RANGE.max;
  const song = (rows, cols) => ({
    rows, cols, topDegree: rows - 1, bpm: 120, key: 60, scaleName: 'Major', inst: 'Bell',
    grid: Array.from({ length: rows }, () => Array(cols).fill(null)),
    drums: Array.from({ length: 4 }, () => Array(cols).fill(false))
  });
  const put = s => window.localStorage.setItem(progressKey(LAB_ID), JSON.stringify({ v: 1, deep: { song: s } }));

  put(song(over, at));
  assert.equal(readSongState(LAB_ID), null,
    `one row over the ceiling of ${at} is refused, with the step count inside it and every array the size it claims`);
  put(song(at, over));
  assert.equal(readSongState(LAB_ID), null,
    'and one step over is refused with the row count inside it, so neither axis is covered by the other');

  put(song(at, at));
  const kept = readSongState(LAB_ID);
  assert.equal(kept?.rows, at, 'while the largest song the lab is allowed to keep is kept');
  assert.equal(kept?.cols, at);

  // And the mount is what the ceiling protects, so the mount is what gets checked last:
  // a record claiming a billion of each opens the panel at fourteen rows, having built
  // nothing, which is the difference between a wrong song and a browser that stops
  // answering.
  put({ ...song(2, 2), rows: 1e9, cols: 1e9 });
  assert.equal(readSongState(LAB_ID), null);
  assert.equal(mount().rows(), 14, 'the lab opens at fourteen rows rather than drawing what the record claimed');
});

test('a setting that moved out of range is put back in range, and a song is not lost over it', () => {
  const song = { rows: 3, cols: 4, topDegree: 2, bpm: 900, key: 60, scaleName: 'Klingon', inst: 'Bagpipes',
    grid: [['Bell', null, 'NoSuchVoice', null], [null, 'Marimba', null, null], [null, null, null, 'Pluck']],
    drums: [[true, false, false, true]] };
  window.localStorage.setItem(progressKey(LAB_ID), JSON.stringify({ v: 1, deep: { song } }));
  const kept = readSongState(LAB_ID);
  assert.ok(kept, 'the song itself is still trusted');
  assert.equal(kept.bpm, SONG_BPM_RANGE.max, 'a tempo outside the slider’s own range is clamped to it, not refused');
  assert.equal(kept.scaleName, 'Major', 'a scale this lab does not have falls back to the one it already falls back to');
  assert.equal(kept.inst, 'Marimba', 'and a brush that no longer exists becomes the first one, rather than a voice nothing plays');
  assert.deepEqual(kept.grid[0], ['Bell', null, null, null],
    'a note on a voice that is gone is dropped: kept, it would draw a colour and play nothing, which looks like a bug in the grid');
  assert.deepEqual(kept.grid[1], [null, 'Marimba', null, null], 'and the notes on voices that are still here are untouched');
  assert.deepEqual(kept.drums, [[true, false, false, true]], 'the drums are read as booleans');
  assert.equal(kept.key, 60);

  window.localStorage.setItem(progressKey(LAB_ID), JSON.stringify({ v: 1, deep: { song: { ...song, bpm: 120, key: 999 } } }));
  assert.equal(readSongState(LAB_ID).key, 60,
    `a key that is not a MIDI note (that one was 999, outside ${SONG_KEY_RANGE.min}..${SONG_KEY_RANGE.max}) falls back to the one the lab has always opened in`);
});

test('the song is filed under the lab’s own name, beside whatever fields it has', () => {
  firstVisit();
  writeASong();
  const record = JSON.parse(window.localStorage.getItem(progressKey(LAB_ID)));
  assert.equal(record.v, 1);
  assert.ok(record.deep.song, 'the song is under `deep`, in a slot of its own');
  assert.deepEqual(Object.keys(record.deep), ['song'],
    'and it is the only thing there, so the lab’s other modes have room to keep their own');
  assert.deepEqual(Object.keys(record.deep.song).sort(),
    ['bpm', 'cols', 'drums', 'grid', 'inst', 'key', 'rows', 'scaleName', 'topDegree'],
    'everything that decides what the song sounds like, and nothing that only decides what the panel looked like');
  assert.equal(readSongState('some-other-utility'), null, 'another tool’s name reads nothing');
});

test('the playhead is not progress, and the save hangs on the mode rather than the lab', () => {
  // Two source pins, both about where the single save site sits. Behaviourally a save
  // during playback writes the same song once per step for as long as it runs, which is
  // waste rather than wrongness — so the reason is written down here instead.
  const keep = musicSrc.slice(musicSrc.indexOf('const keepSong = () => {'));
  const body = keep.slice(0, keep.indexOf('\n    };'));
  assert.match(body, /if \(playing\) return;/, 'a running sequencer does not write the song once per step');
  assert.match(body, /saveToolDeep\(toolId, \{ song: \{/, 'and one call writes all of it');
  assert.ok(musicSrc.includes('for (const type of [\'click\', \'input\', \'change\']) songRoot.addEventListener(type, keepSong);'),
    'one listener on the mode’s own element, in the bubble phase, so it reads the state after whichever handler just changed it — and so a control added to this mode later is covered without anybody remembering to add a call site');
  assert.ok(musicSrc.includes('stage.replaceChildren(songRoot);'),
    'and not on `stage`, which outlives the mode and would still be saving a song nobody can see from Kandinsky');
  assert.match(musicSrc, /return fn\(root, id\) \|\| \(\(\) => \{\}\);/,
    'the dispatcher hands a tool its own name, which is what the record is filed under');
});
