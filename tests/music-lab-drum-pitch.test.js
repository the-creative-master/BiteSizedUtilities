/**
 * Drum pitch in the Waffle Music Lab, measured at the oscillator.
 *
 * A pitch control is the kind of thing that passes every source check and still
 * does nothing: the slider moves, the state updates, and the drum you hear is the
 * drum that was always there because one call site out of ten was handed the old
 * value. So this suite does not read the source for a multiplier. It puts a fake
 * AudioContext under the engine, plays the drums through the real UI, and asserts
 * on the frequencies the engine actually asked for.
 *
 * The fake records every `setValueAtTime`, every exponential ramp and every
 * filter, which is enough to tell a kick from a snare and to check the noise
 * drums too — a noise drum has no oscillator, so its pitch is its filter, and a
 * control that only moved oscillators would leave the hi-hat exactly where it was.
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
  teardown = mountMusic(id, root());
  if (modeTab) {
    const tab = $$('button').find(b => b.textContent.includes(modeTab));
    assert.ok(tab, `the ${modeTab} tab is on the panel`);
    click(tab);
    heard.freqs.length = 0; heard.ramps.length = 0; heard.filters.length = 0;
  }
  return {
    drum: (kind, step = 1) => {
      const b = $(`button[aria-label="Drum ${kind} step ${step}"]`);
      assert.ok(b, `the ${kind} row has a step ${step}`);
      click(b);
      return b;
    },
    slider: () => $('[aria-label="Drum Pitch"]'),
    up: () => { const b = $$('button').find(x => x.getAttribute('aria-label') === 'Increase Drum Pitch'); assert.ok(b, 'the slider has a + button'); return b; },
    down: () => { const b = $$('button').find(x => x.getAttribute('aria-label') === 'Decrease Drum Pitch'); assert.ok(b, 'and a − button'); return b; }
  };
}
function drumBadge() {
  const track = $('[aria-label="Drum Pitch"]');
  return track.parentElement.parentElement.querySelector('.gslider-badge').textContent;
}
const bump = (h, times) => { for (let i = 0; i < times; i++) click(h.up()); };
/** A Beat Maker cell that has no note in it yet. */
const OFF = { has: b => b.style.background !== 'rgb(0, 0, 0)' && !/^(#e78167|#f09a50|#ffe17d|#9ee09e|#82bbb6|#88b5d8|#b89ad9|#f2a2b4)$/i.test(b.style.background) };

test('the control is on the panel where the drums are, and starts as built', () => {
  const h = open();
  assert.ok(h.slider(), 'the Song Maker has a Drum Pitch slider');
  assert.equal(drumBadge(), 'as built', 'at zero it says the frequencies are the ones the drums were always made from');
  assert.equal(h.slider().getAttribute('aria-valuenow'), '0');
  assert.equal(h.slider().getAttribute('aria-valuemin'), '-12', 'an octave down');
  assert.equal(h.slider().getAttribute('aria-valuemax'), '12', 'and an octave up');
});

test('a kick at zero is the kick that has always been there', () => {
  const h = open();
  h.drum('Kick', 2);
  assert.ok(heard.freqs.includes(145), `the kick still starts at 145 Hz, heard ${heard.freqs.join(', ')}`);
  assert.ok(heard.ramps.includes(38), 'and still falls to 38 Hz');
});

test('twelve semitones up is exactly an octave, at the oscillator', () => {
  const h = open();
  bump(h, 12);
  assert.equal(drumBadge(), '+12 st');
  assert.equal(h.slider().getAttribute('aria-valuenow'), '12');
  h.drum('Kick', 3);
  assert.ok(heard.freqs.includes(290), `145 × 2, not something near it: heard ${heard.freqs.join(', ')}`);
  assert.ok(heard.ramps.includes(76), 'and 38 × 2 on the way down');
});

test('the snare moves too, and its pitch is the filter, because it is made of noise', () => {
  const h = open();
  h.drum('Snare', 5);
  const built = heard.filters.slice();
  assert.ok(built.includes(1200), `the snare's band sits at 1200 Hz as built, heard ${built.join(', ')}`);
  heard.filters.length = 0;
  bump(h, 12);
  // Step 6, not 7: the starter pattern already has a snare on steps 3, 7, 11 and
  // 15, and a cell that is on toggles off without playing anything.
  h.drum('Snare', 6);
  assert.ok(heard.filters.includes(2400), `and at +12 it sits at 2400: heard ${heard.filters.join(', ')}`);
  assert.ok(heard.freqs.includes(370), 'the snare\u2019s body tone doubled from 185 as well');
});

test('down an octave is a halving, and the clamp stops where it says it does', () => {
  const h = open();
  bump(h, 20);
  assert.equal(drumBadge(), '+12 st', 'twenty presses still land on twelve: the slider has ends');
  for (let i = 0; i < 24; i++) click(h.down());
  assert.equal(drumBadge(), '−12 st', 'and the same going down');
  h.drum('Kick', 10);
  assert.ok(heard.freqs.includes(72.5), `145 halved, heard ${heard.freqs.join(', ')}`);
});

test('the Rhythm toy has the same control, because it is all drums', () => {
  const h = open('waffle-music-lab', 'Rhythm');
  assert.ok(h.slider(), 'the Rhythm mode has a Drum Pitch slider');
  assert.equal(drumBadge(), 'as built');
});

test('the 808 Beat Maker has its own, on its own engine', () => {
  const h = open('beat-sequencer');
  assert.ok(h.slider(), 'a separate utility with six drum tracks gets the control too');
  bump(h, 7);
  assert.equal(drumBadge(), '+7 st');
  // A preset cell, clicked through the real grid: this is the path where a
  // per-call-site pitch argument would have been forgotten, because the Beat
  // Maker has three call sites and one of them is inside a timer callback.
  const cells = $$('button.gbtn').filter(b => b.style.height === '28px');
  assert.equal(cells.length, 96, 'six tracks of sixteen steps, all of them clickable');
  const cell = cells[1];
  assert.ok(OFF.has(cell), 'step 2 of the kick row is empty in the Hip-Hop preset, so clicking it makes a sound');
  click(cell);
  const ratio = 2 ** (7 / 12);
  assert.ok(heard.filters.some(f => Math.abs(f - 1200 * ratio) < 0.01) || heard.freqs.some(f => Math.abs(f - 145 * ratio) < 0.01),
    `whichever drum that cell was, it moved by the seventh semitone: freqs ${heard.freqs.join(', ')} filters ${heard.filters.join(', ')}`);
});

test('the exported WAV follows the kick, because the export synthesises its own', () => {
  // The one source pin in this file, and it is here because nothing else can
  // catch it: the export does not call playDrum, it writes samples itself, so a
  // pitch that only lived in the engine would export a song whose drums are the
  // ones you heard before you moved the slider.
  assert.match(musicSrc, /const dp = audio\.getDrumPitch\(\);/, 'the export asks the engine what the pitch is');
  assert.match(musicSrc, /120 \* dp \* Math\.exp\(-t \* 16\) \+ 35 \* dp/, 'and scales both ends of the kick sweep by it');
});
