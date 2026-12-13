/**
 * The drums in the key the lab is playing in, measured at the oscillator.
 *
 * This file used to test a drum pitch slider, and the slider is gone: it moved all
 * six drums by a multiplier, which left them built around C while the melody was
 * free to be in any scale on offer, so the kit was the one thing out of tune and
 * the remedy was to nudge it until it sounded less wrong. What replaced it is a key
 * the engine holds and the drums are tuned from — the kick is the tonic, the snare's
 * body the fifth, the toms the tonic, third and fifth of the scale.
 *
 * The tests still do not read the source for a formula. They put a fake AudioContext
 * under the engine, play the drums through the real UI, and assert on the
 * frequencies the engine actually asked for, because a key that is set in one place
 * and read in none is exactly the failure this used to have — the control moved, the
 * state updated, and the drum you heard was the drum that had always been there.
 *
 * The fake records every `setValueAtTime`, every exponential ramp and every filter,
 * which is enough to tell a kick from a snare and to check the noise drums too: a
 * noise drum has no oscillator, so its pitch is its filter, and the honest claim
 * about those is that it does *not* move with the key.
 */
import test, { after } from 'node:test';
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

/* --------------------------- the recording AudioContext --------------------------- */

const heard = { freqs: [], ramps: [], filters: [] };

// Anything not handed a sink goes here. Gain envelopes and the little sounds the
// UI makes when a slider is clicked would otherwise land in the same list as the
// drum frequencies, and an `includes(145)` that can be satisfied by a gain value
// is not an assertion about a kick drum.
const DISCARD = [];

class FakeParam {
  constructor(value, sink) { this._v = value; this.sink = sink || DISCARD; }
  // Both paths have to be recorded: an oscillator *schedules* its frequency, a
  // filter just assigns one, and a pitch control that only moved the first would
  // leave every noise drum exactly where it was.
  get value() { return this._v; }
  set value(v) { this._v = v; this.sink.push(v); }
  setValueAtTime(v) { this.value = v; }
  exponentialRampToValueAtTime(v) { this._v = v; if (this.sink !== DISCARD) heard.ramps.push(v); }
  linearRampToValueAtTime(v) { this.value = v; }
  cancelScheduledValues() {}
}

class FakeNode {
  constructor() { this.onended = null; }
  connect(dest) { return dest; }
  disconnect() {}
  start() {}
  stop() {}
}

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.currentTime = 0;
    this.sampleRate = 22050;
    this.destination = new FakeNode();
  }
  resume() { return Promise.resolve(); }
  createGain() { const n = new FakeNode(); n.gain = new FakeParam(1); return n; }
  createAnalyser() {
    const n = new FakeNode();
    n.fftSize = 0; n.smoothingTimeConstant = 0; n.frequencyBinCount = 256;
    n.getFloatFrequencyData = () => {}; n.getByteFrequencyData = () => {};
    return n;
  }
  createOscillator() { const n = new FakeNode(); n.type = 'sine'; n.frequency = new FakeParam(440, heard.freqs); n.detune = new FakeParam(0); return n; }
  createBiquadFilter() {
    const n = new FakeNode();
    n.type = 'lowpass';
    // A filter's own list, so a hi-hat can be told apart from a kick.
    n.frequency = new FakeParam(350, heard.filters);
    n.Q = new FakeParam(1);
    n.gain = new FakeParam(0);
    return n;
  }
  createBuffer(ch, len) { return { length: len, getChannelData: () => new Float32Array(len) }; }
  createBufferSource() { const n = new FakeNode(); n.buffer = null; n.playbackRate = new FakeParam(1); return n; }
  createDynamicsCompressor() {
    const n = new FakeNode();
    for (const p of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[p] = new FakeParam(0);
    return n;
  }
  createWaveShaper() { const n = new FakeNode(); n.curve = null; n.oversample = 'none'; return n; }
  createStereoPanner() { const n = new FakeNode(); n.pan = new FakeParam(0); return n; }
  createDelay() { const n = new FakeNode(); n.delayTime = new FakeParam(0); return n; }
  createConvolver() { const n = new FakeNode(); n.buffer = null; return n; }
}

window.AudioContext = FakeAudioContext;

const { mountMusic } = await import('../tools-music.js');
const musicSrc = fs.readFileSync('tools-music.js', 'utf8');

const root = () => window.document.querySelector('#root');
const $ = sel => window.document.querySelector(sel);
const $$ = sel => [...window.document.querySelectorAll(sel)];
const click = el => el.dispatchEvent(new window.Event('click', { bubbles: true }));

let teardown = null;
function open(id = 'waffle-music-lab', modeTab = null) {
  if (teardown) { teardown(); teardown = null; }
  root().replaceChildren();
  heard.freqs.length = 0; heard.ramps.length = 0; heard.filters.length = 0;
  // The Song Maker keeps its song between mounts now, so a fresh mount means an empty
  // store: without this, one test's clicks come back as the next test's opening grid
  // and the starter melody nobody can see the difference in becomes a lie.
  window.localStorage.clear();
  teardown = mountMusic(id, root());
  if (modeTab) {
    const tab = $$('button').find(b => b.textContent.includes(modeTab));
    assert.ok(tab, `the ${modeTab} tab is on the panel`);
    click(tab);
    heard.freqs.length = 0; heard.ramps.length = 0; heard.filters.length = 0;
  }
  const cellAt = (row, step = 1) => {
    const at = new RegExp(`^Note row ${row} step ${step}(?:,|$)`);
    const b = $$('button').find(x => at.test(x.getAttribute('aria-label') || ''));
    assert.ok(b, `row ${row} has a step ${step}`);
    return b;
  };
  return {
    /**
     * Plays one cell of a drum row, which is labelled with the drum's own name.
     *
     * A cell is a toggle, and the grid opens with a starter pattern in it, so the
     * first click on a lit cell turns it *off* and makes no sound at all. These
     * tests ask the same row for the same drum twice — once in one key and once in
     * another — and the second click would otherwise be a silence that looks like a
     * drum that stopped following the key. So a cell that was already lit is clicked
     * twice: off, then on again, which is the click that makes the sound.
     */
    drum: (name, step = 1) => {
      const b = $(`button[aria-label="${name} step ${step}"]`);
      assert.ok(b, `the ${name} row has a step ${step}`);
      const wasLit = !UNLIT.has(b.style.background);
      click(b);
      if (wasLit) click(b);
      return b;
    },
    /**
     * A cell is found by the front of its label, not the whole of it: a lit cell
     * also says which instrument is on it, so `step 1` would otherwise match
     * `step 10` and an unlit `step 1`.
     */
    cell: cellAt,
    note: (row, step = 1) => {
      const b = cellAt(row, step);
      click(b);
      return b;
    },
    /** A tab inside one labelled group, because Scale, Key and Instrument all have a C in them. */
    tab: (group, title) => {
      const field = $$('.gfield').find(f => f.querySelector('.gfield-label')?.textContent === group);
      assert.ok(field, `there is a ${group} control on the panel`);
      const b = [...field.querySelectorAll('button')].find(x => x.textContent.trim() === title);
      assert.ok(b, `the ${group} control offers ${title}`);
      return b;
    },
    play: () => { const b = $$('button').find(x => /Play Song|Play Rhythm|Play/.test(x.textContent)); assert.ok(b, 'there is a play button'); click(b); return b; },
    btn: label => { const b = $$('button').find(x => x.textContent.trim() === label); assert.ok(b, `a ${label} button`); return b; }
  };
}
/** The two backgrounds an unlit cell can have: a beat, and an off-beat. */
const UNLIT = new Set(['#f6ebd5', '#fffdf8', 'rgb(246, 235, 213)', 'rgb(255, 253, 248)']);

/** A frequency in the recorded list, to within a hundredth of a Hz. */
const heardFreq = f => heard.freqs.some(x => Math.abs(x - f) < 0.01);
const heardRamp = f => heard.ramps.some(x => Math.abs(x - f) < 0.01);
const heardFilter = f => heard.filters.some(x => Math.abs(x - f) < 0.01);
const midiToFreq = midi => 440 * Math.pow(2, (midi - 69) / 12);
const clearHeard = () => { heard.freqs.length = 0; heard.ramps.length = 0; heard.filters.length = 0; };

// A mounted lab that is playing holds a real interval, and Node waits for the event
// loop to drain before it will exit — so the last thing this file does is take the
// lab down, or the suite passes and then never finishes.
after(() => { if (teardown) { teardown(); teardown = null; } });
/** A Beat Maker cell that has no note in it yet. */
const OFF = { has: b => b.style.background !== 'rgb(0, 0, 0)' && !/^(#e78167|#f09a50|#ffe17d|#9ee09e|#82bbb6|#88b5d8|#b89ad9|#f2a2b4)$/i.test(b.style.background) };

test('drum pitch is gone from every surface that has drums, and a key is what replaced it', () => {
  for (const [id, mode, where] of [['waffle-music-lab', null, 'Song Maker'],
    ['waffle-music-lab', 'Rhythm', 'Rhythm toy'], ['beat-sequencer', null, '808 Beat Maker']]) {
    const h = open(id, mode);
    assert.equal($('[aria-label="Drum Pitch"]'), null, `the ${where} has no drum pitch slider`);
    assert.equal($$('button').find(b => /Increase Drum Pitch/.test(b.getAttribute('aria-label') || '')), undefined,
      `and nothing to bump one up with`);
    assert.ok(h.tab('Key', 'C'), `the ${where} offers a key instead, starting on C`);
    assert.ok(h.tab('Key', 'F#'), 'and every pitch class with it');
  }
  // The source pin, because "the control is not on the panel" is not the same claim
  // as "the idea is not in the code": a multiplier left behind in the engine would
  // still be moving every drum, just with nothing on screen to say so.
  assert.doesNotMatch(musicSrc, /drumPitch/, 'no drum pitch multiplier survives anywhere in the module');
  assert.doesNotMatch(musicSrc, /Drum Pitch/, 'and nothing on a panel is labelled with one');
});

test('a kick is the tonic of the key, and moving the key moves the kick', () => {
  const h = open('waffle-music-lab');
  h.drum('Kick');
  assert.ok(heardFreq(midiToFreq(48)), `a kick in C is the tonic an octave under middle C: heard ${heard.freqs.join(', ')}`);
  assert.ok(heardRamp(midiToFreq(36)), 'and it falls an octave, which is the sound of a kick rather than of a note');

  clearHeard();
  click(h.tab('Key', 'D'));
  h.drum('Kick');
  assert.ok(heardFreq(midiToFreq(50)), `the same kick in D is the D tonic: heard ${heard.freqs.join(', ')}`);
  assert.ok(heardRamp(midiToFreq(38)), 'falling an octave from there');
  assert.ok(!heardFreq(midiToFreq(48)), 'and it is not still the C it was built in');

  clearHeard();
  click(h.tab('Key', 'F#'));
  h.drum('Kick');
  assert.ok(heardFreq(midiToFreq(54)), `and in F# it is F#: heard ${heard.freqs.join(', ')}`);
});

test('the snare body is the fifth of the key, and the melody moves with it', () => {
  const h = open('waffle-music-lab');
  h.drum('Snare');
  assert.ok(heardFreq(midiToFreq(55)), `a snare in C major sounds its body on G: heard ${heard.freqs.join(', ')}`);
  assert.ok(heardFilter(1200), 'with the rattle of a snare around it, which is noise and stays put');

  clearHeard();
  click(h.tab('Key', 'A'));
  h.drum('Snare');
  assert.ok(heardFreq(midiToFreq(64)), `in A it is the A fifth, E: heard ${heard.freqs.join(', ')}`);

  // The melody has to move too, or the kit would be in tune with itself and out of
  // tune with the tune, which is the same complaint pointed the other way.
  clearHeard();
  h.note(1);
  assert.ok(heardFreq(midiToFreq(69 + 12 + 11)),
    `the top row in A is the scale note above it: heard ${heard.freqs.join(', ')}`);
});

test('a tom follows the scale, which is the thing a kit built in C could not do', () => {
  const h = open('waffle-music-lab');
  h.drum('Tom Mid');
  assert.ok(heardFreq(midiToFreq(52)), `the mid tom is the third of C major, E: heard ${heard.freqs.join(', ')}`);

  clearHeard();
  click(h.tab('Scale', 'Minor'));
  h.drum('Tom Mid');
  assert.ok(heardFreq(midiToFreq(51)),
    `and the third of C minor is a semitone lower, so the tom moved with the scale: heard ${heard.freqs.join(', ')}`);
  assert.ok(!heardFreq(midiToFreq(52)), 'it is not still the major third it was built on');
});

test('noise drums keep the filter they were built with, because they are not in a key', () => {
  const h = open('waffle-music-lab');
  h.drum('Closed Hat');
  assert.ok(heardFilter(6800), 'a closed hat is a highpass at 6800 Hz');
  assert.equal(heard.freqs.length, 0, `and it has no pitched voice at all: heard ${heard.freqs.join(', ')}`);

  clearHeard();
  click(h.tab('Key', 'F#'));
  h.drum('Closed Hat');
  assert.ok(heardFilter(6800),
    'the same highpass in F#: moving a cymbal with the key would change how bright it is without putting it in tune, because there is no tune in it');
});

test('the kit is bigger than the six the Beat Maker had, and each row is the drum it names', () => {
  const h = open('beat-sequencer');
  const cells = $$('button.gbtn').filter(b => b.style.height === '28px');
  assert.equal(cells.length, 160, 'ten tracks of sixteen steps, all of them clickable');
  const labels = $$('span').map(s => s.textContent).filter(t => /^(Kick|Snare|Clap|Closed Hat|Open Hat|808 Bass|Tom Low|Tom High|Rim|Shaker)$/.test(t));
  assert.deepEqual(labels, ['Kick', 'Snare', 'Clap', 'Closed Hat', 'Open Hat', '808 Bass', 'Tom Low', 'Tom High', 'Rim', 'Shaker'],
    'every row is named, and the names come from the kit rather than being typed out again beside it');

  // Four of the new ones, played through the real grid: a row that says Tom Low and
  // plays a rim is the failure the naming is there to prevent.
  const rows = { 'Tom Low': 6, 'Tom High': 7, Rim: 8, Shaker: 9 };
  for (const [name, row] of Object.entries(rows)) {
    clearHeard();
    click(cells[row * 16]);
    if (name === 'Shaker' || name === 'Rim') {
      assert.ok(heard.filters.length > 0, `${name} is a noise drum, so it is heard as a filter`);
      assert.equal(heard.freqs.length, 0, `and it has no pitch to be out of: ${heard.freqs.join(', ')}`);
    } else {
      assert.ok(heard.freqs.length > 0, `${name} is pitched, so it asks an oscillator for a frequency`);
    }
  }
  // The two toms are a tonic and a fifth apart, which is what makes a tom run sound
  // like a run rather than like one drum hit twice — and in C major that is C and G.
  // Other cells than the loop above used: these are toggles, and clicking the same
  // one again would turn it off and measure a silence.
  clearHeard();
  click(cells[6 * 16 + 1]);
  const low = heard.freqs.slice();
  clearHeard();
  click(cells[7 * 16 + 1]);
  assert.ok(low.some(f => Math.abs(f - midiToFreq(48)) < 0.01),
    `the low tom is the tonic under middle C: ${low.join(', ')}`);
  assert.ok(heard.freqs.some(f => low.some(l => Math.abs(f / l - 2 ** (7 / 12)) < 0.01)),
    `and the high tom is a fifth over it: ${low.join(', ')} against ${heard.freqs.join(', ')}`);
});

test('the instruments are recipes rather than four oscillator types', () => {
  const h = open('waffle-music-lab');
  const offered = [...h.tab('Instrument', 'Marimba').parentElement.querySelectorAll('button')].map(b => b.textContent.trim());
  assert.equal(offered.length, 12, `twelve voices on offer: ${offered.join(', ')}`);
  for (const name of ['Organ', 'Flute', 'Pluck', 'Strings', 'Choir', 'Music Box', 'Electric Piano', 'Bass']) {
    assert.ok(offered.includes(name), `${name} is one of them`);
  }
  assert.ok(!offered.includes('triangle') && !offered.includes('sawtooth'),
    'and none of them is a bare waveform wearing an instrument\u2019s name');

  // An organ is three partials, which is the difference between it and a sine.
  click(h.tab('Instrument', 'Organ'));
  clearHeard();
  h.note(1);
  const top = midiToFreq(60 + 12 + 11);
  assert.ok(heardFreq(top), 'the note itself');
  assert.ok(heardFreq(top * 2), 'its octave');
  assert.ok(heardFreq(top * 3), 'and its fifth above that, which is what makes it an organ');

  // A bass is the note halved, so a row set to Bass is a bass line rather than a
  // quieter copy of the row above it.
  click(h.tab('Instrument', 'Bass'));
  clearHeard();
  h.note(1, 2);
  assert.ok(heardFreq(top / 2), `the Bass voice sounds an octave under the note it is given: heard ${heard.freqs.join(', ')}`);
});

test('a note is not married to an instrument: the same pitch plays on any voice', () => {
  const h = open('waffle-music-lab');

  // The gutter names the note each row is, which nothing on screen said before, and
  // the names follow the key and the scale instead of being written once at build.
  const chips = $$('button').filter(b => /^Row \d+ is /.test(b.getAttribute('aria-label') || ''));
  assert.equal(chips.length, 14, 'every row has a chip naming its note');
  assert.match(chips[0].getAttribute('aria-label'), /^Row 1 is B5/, 'the top row is the highest note of the key');
  assert.match(chips[13].getAttribute('aria-label'), /^Row 14 is C4/, 'and the bottom row is the key itself');

  // An empty grid, so every frequency heard below belongs to a note drawn here.
  click(h.btn('Clear'));
  const rowOne = midiToFreq(60 + 12 + 11);

  // One row, one pitch, two instruments: the thing a voice per row could not say.
  click(h.tab('Instrument', 'Organ'));
  clearHeard();
  h.note(1);
  assert.equal(h.cell(1).dataset.voice, 'Organ', 'a cell keeps the voice it was drawn with');
  assert.ok(heardFreq(rowOne), 'the note itself');
  assert.ok(heardFreq(rowOne * 3), 'on Organ, which carries a third partial a sine does not');

  click(h.tab('Instrument', 'Bass'));
  clearHeard();
  h.note(1, 2);
  assert.equal(h.cell(1, 2).dataset.voice, 'Bass', 'and the cell beside it is a different voice');
  assert.ok(heardFreq(rowOne / 2), `the same pitch on Bass sounds an octave down: heard ${heard.freqs.join(', ')}`);
  assert.ok(!heardFreq(rowOne * 3), 'and it did not inherit the Organ sitting one step behind it');

  // Two voices in one tick. They have to be in the same column to sound together,
  // and they are on two different rows, so this is the polyphony half of the same
  // fix: a chord across rows is several instruments at once, not one instrument
  // retriggered, and nothing waits for a previous note to stop.
  const rowTwo = midiToFreq(60 + 12 + 9);
  click(h.tab('Instrument', 'Bell'));
  clearHeard();
  h.note(2);
  assert.ok(heardFreq(rowTwo * 2.76), 'Bell, whose partials are inharmonic');
  clearHeard();
  const playBtn = h.play();
  assert.ok(heardFreq(rowOne * 3), 'the Organ note sounded');
  assert.ok(heardFreq(rowTwo * 2.76), 'and the Bell note in the same column sounded in the same tick');
  // Stop before moving on: the button is the same one, now labelled Stop, and
  // leaving it running would keep a timer alive for the rest of the file.
  click(playBtn);
  assert.match(playBtn.textContent, /Play Song/, 'and it says it is stopped');

  // Re-voicing a note is one click on it with a different brush, and the note stays
  // exactly where it was. That is the whole difference from a row owning its voice:
  // before, the only way to change one note was to change the row it was in.
  click(h.tab('Instrument', 'Pluck'));
  clearHeard();
  click(h.cell(1));
  assert.equal(h.cell(1).dataset.voice, 'Pluck', 'the note kept its place and changed its voice');
  assert.ok(heardFreq(rowOne), 'and sounded on the new one');
  assert.ok(!heardFreq(rowOne * 3), 'with none of the Organ partials it had before');

  // A click with the brush it already has is the eraser. There is no other mode to
  // switch into and nothing to drag off the grid.
  clearHeard();
  click(h.cell(1));
  assert.equal(h.cell(1).dataset.voice, '', 'the same brush again takes the note out');
  assert.equal(heard.freqs.length, 0, 'which makes no sound at all');
});

test('the row chip voices a whole row, and one button voices the whole song', () => {
  const h = open('waffle-music-lab');
  click(h.btn('Clear'));
  const chips = $$('button').filter(b => /^Row \d+ is /.test(b.getAttribute('aria-label') || ''));

  click(h.tab('Instrument', 'Flute'));
  h.note(3);
  click(h.tab('Instrument', '8-Bit'));
  h.note(3, 5);
  assert.equal(h.cell(3).dataset.voice, 'Flute', 'two notes in one row');
  assert.equal(h.cell(3, 5).dataset.voice, '8-Bit', 'on two different voices');

  // The chip is the batch edit: everything already in that row takes the brush, and
  // not one note moves. It counts the row first, so it answers before you tap it.
  click(h.tab('Instrument', 'Synth'));
  assert.match(chips[2].getAttribute('aria-label'), /2 notes in it/, 'the chip says how many notes its row holds');
  clearHeard();
  click(chips[2]);
  assert.equal(h.cell(3).dataset.voice, 'Synth', 'one tap voiced the first note');
  assert.equal(h.cell(3, 5).dataset.voice, 'Synth', 'and the second, without moving either');
  assert.equal(h.cell(4).dataset.voice, '', 'leaving the row underneath alone');
  assert.ok(heard.freqs.length > 0, 'and the chip blips the row so you can hear the voice it just chose');

  // The whole song, from a button that says which voice it is holding — because the
  // tabs are a brush now, and no longer reach into the grid behind your back.
  assert.ok(h.btn('🎨 Voice the song: Synth'), 'the button names the brush it has');
  click(h.tab('Instrument', 'Bell'));
  const all = h.btn('🎨 Voice the song: Bell');
  assert.ok(all, 'and follows the brush when it moves');
  click(all);
  assert.equal(h.cell(3).dataset.voice, 'Bell', 'every note in the song is on it now');
  assert.equal(h.cell(3, 5).dataset.voice, 'Bell');
});

test('the exported WAV follows the key, because the export writes its own samples', () => {
  // The one source pin in this file, and it is here because nothing else can catch
  // it: the export does not call playDrum, it synthesises into a buffer itself, so a
  // key that only lived in the engine would export a song whose drums are in C while
  // the notes are in the key chosen on screen.
  assert.match(musicSrc, /const note = audio\.drumNote\(spec\);/, 'the export asks the engine what each drum is tuned to');
  assert.match(musicSrc, /drumRows\.forEach\(\(id, d\) => \{/, 'and it writes every drum row, not the two it used to');
  assert.doesNotMatch(musicSrc, /120 \* dp/, 'with no leftover multiplier from the slider that is gone');
});

test('the exported WAV is the song on screen, instruments and all', async () => {
  const h = open('waffle-music-lab');
  click(h.btn('Clear'));

  /** Runs the export and hands back the bytes it wrote, with no real download. */
  const exported = async () => {
    const made = [];
    const realCreate = URL.createObjectURL;
    const realRevoke = URL.revokeObjectURL;
    const realClick = window.HTMLAnchorElement.prototype.click;
    URL.createObjectURL = blob => { made.push(blob); return 'blob:waffle-test'; };
    URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () {};
    try {
      click(h.btn('⬇ Export WAV'));
    } finally {
      if (realCreate) URL.createObjectURL = realCreate; else delete URL.createObjectURL;
      if (realRevoke) URL.revokeObjectURL = realRevoke; else delete URL.revokeObjectURL;
      window.HTMLAnchorElement.prototype.click = realClick;
    }
    assert.equal(made.length, 1, 'one file was written');
    return made[0].arrayBuffer();
  };

  /** Reads the file the way a player would: the header, then 16-bit mono samples. */
  const read = ab => {
    const buf = new Uint8Array(ab);
    const at = o => String.fromCharCode(...buf.slice(o, o + 4));
    assert.equal(at(0), 'RIFF', 'it is a RIFF file');
    assert.equal(at(8), 'WAVE', 'and a WAVE one');
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    assert.equal(v.getUint16(22, true), 1, 'one channel');
    assert.equal(v.getUint32(24, true), 22050, 'at the rate it was rendered at');
    const count = v.getUint32(40, true) / 2;
    const sample = i => v.getInt16(44 + i * 2, true) / 32768;
    let peak = 0;
    for (let i = 0; i < count; i++) peak = Math.max(peak, Math.abs(sample(i)));
    return { count, sample, peak };
  };

  /** How much of one frequency is in a window of the file: a Goertzel bin. */
  const level = (wav, freq, from, count) => {
    const sr = 22050;
    const k = Math.round(count * freq / sr);
    const coeff = 2 * Math.cos(2 * Math.PI * k / count);
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < count; i++) {
      const next = wav.sample(from + i) + coeff * s1 - s2;
      s2 = s1;
      s1 = next;
    }
    return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2)) / count;
  };

  // One note on the bottom row, which is the key itself: C4 while the lab is in C.
  const f = midiToFreq(60);
  const from = 1200;
  const win = 3000;
  click(h.tab('Instrument', 'Bell'));
  h.note(14);
  const bell = read(await exported());

  // The same note, same place, on a different instrument — one click, because a lit
  // cell takes the brush rather than going out.
  click(h.tab('Instrument', 'Organ'));
  click(h.cell(14));
  assert.equal(h.cell(14).dataset.voice, 'Organ', 'the note stayed where it was and changed voice');
  const organ = read(await exported());

  assert.equal(bell.count, 16 * 0.25 * 22050, 'sixteen steps of eighth notes at 120 BPM, and no more');
  const bellFund = level(bell, f, from, win);
  const organFund = level(organ, f, from, win);
  assert.ok(bellFund > 0.01 && organFund > 0.01, 'the note itself is in both files');

  /*
    Bell is a sine, an inharmonic 2.76 and a 5.4; Organ is 1, 2 and 3. Two exports of
    the same pitch on two instruments have to come out measurably different, or the
    file is a whistle and the instruments never reached it — which is exactly what
    this export used to write, one sine per note, whatever the grid said.
  */
  assert.ok(level(bell, f * 2.76, from, win) > bellFund * 0.2,
    `Bell's inharmonic 2.76 partial is in the file (${level(bell, f * 2.76, from, win).toFixed(5)} against a fundamental of ${bellFund.toFixed(5)})`);
  assert.ok(level(bell, f * 5.4, from, win) > bellFund * 0.05, 'and so is its 5.4');
  assert.ok(level(bell, f * 2.76, from, win) > level(organ, f * 2.76, from, win) * 5,
    'which the Organ export does not carry');
  assert.ok(level(organ, f * 3, from, win) > organFund * 0.2,
    `the Organ export carries its third partial instead (${level(organ, f * 3, from, win).toFixed(5)})`);
  assert.ok(level(organ, f * 3, from, win) > level(bell, f * 3, from, win) * 5,
    'and the Bell one does not: each file is the instrument that was on screen');

  // Fourteen notes in one column, all on Organ: the loudest thing this grid can be
  // asked to write. The writer clips at full scale, so the export turns the whole
  // file down to fit instead of handing back a song that arrived as distortion.
  for (let r = 1; r <= 13; r++) h.note(r);
  const loud = read(await exported());
  assert.ok(loud.peak > 0.6, `a full column is still a loud song: peak ${loud.peak.toFixed(3)}`);
  assert.ok(loud.peak <= 0.951,
    `and it is mixed down to fit rather than clipped at full scale: peak ${loud.peak.toFixed(3)}`);
});
