/**
 * The two surfaces that still kept a key of their own, and the engine key they now use.
 *
 * The lab grew a key in this release and four surfaces were moved onto it — Song
 * Maker, Rhythm, Beat Maker and the bench. Two were left behind, and both were
 * quietly wrong in the same way: a control on the panel that looks like a key, keeps
 * its own number beside the engine's, and agrees with the engine only because both
 * happened to start on C. Chords & Arpeggio called its copy "Root Note" and the
 * Chord Progression Builder called its copy "Key", so the second one was the worse
 * of the two: a strip labelled Key that the engine had never heard of.
 *
 * What is asserted here is what a person would notice. Move the key and the chord
 * that comes out of the speaker moves with it, measured at the oscillator rather
 * than read off a label — a label is the thing most likely to have been updated
 * while the sound was not. Then the same move in the Chord Progression Builder,
 * whose pads are labelled with note names that used to be computed from the local
 * copy. And the Harmonics mode, which is not a chord at all but had the same
 * problem in a different unit: its fundamental started on a hardcoded A3 no matter
 * what key the lab was in.
 *
 * The fake AudioContext records every frequency the engine asked for, in order, so a
 * chord can be asserted as the three notes it actually is rather than as a set that
 * a UI blip could satisfy.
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

/*
  Two of these modes draw. jsdom has no canvas backend, and `getContext('2d')`
  returning null would fail the mode for a reason that has nothing to do with keys,
  so the drawing surface is a stub that accepts anything and remembers nothing —
  the assertions in here are about frequencies, not pixels.
*/
window.HTMLCanvasElement.prototype.getContext = () => ({
  fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', textAlign: '',
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, closePath() {}, moveTo() {},
  lineTo() {}, stroke() {}, fill() {}, arc() {}, rect() {}, save() {}, restore() {},
  translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, drawImage() {},
  putImageData() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  measureText: () => ({ width: 0 }), createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} })
});

/* --------------------------- the recording AudioContext --------------------------- */

const heard = { freqs: [], ramps: [], filters: [] };
const DISCARD = [];

class FakeParam {
  constructor(value, sink) { this._v = value; this.sink = sink || DISCARD; }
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
const text = () => root().textContent.replace(/\s+/g, ' ');

let teardown = null;
function open(id = 'waffle-music-lab', modeTab = null) {
  if (teardown) { teardown(); teardown = null; }
  root().replaceChildren();
  clearHeard();
  // The Song Maker keeps its song between mounts now, so a fresh mount means an empty
  // store: without this, one test's clicks come back as the next test's opening grid
  // and the starter melody nobody can see the difference in becomes a lie.
  window.localStorage.clear();
  teardown = mountMusic(id, root());
  if (modeTab) mode(modeTab);
  return {
    /** A tab inside one labelled group, because Key, Scale and Voice all have a C in them. */
    tab: (group, title) => {
      const field = $$('.gfield').find(f => f.querySelector('.gfield-label')?.textContent === group);
      assert.ok(field, `there is a ${group} control on the panel`);
      const b = [...field.querySelectorAll('button')].find(x => x.textContent.trim() === title);
      assert.ok(b, `the ${group} control offers ${title}`);
      return b;
    },
    /** Any button whose label contains this, emoji and all. */
    btn: frag => { const b = $$('button').find(x => x.textContent.includes(frag)); assert.ok(b, `a button reading ${frag}`); return b; },
    field: name => $$('.gfield').find(f => f.querySelector('.gfield-label')?.textContent === name)
  };
}
function mode(label) {
  const tab = $$('button').find(b => b.textContent.includes(label));
  assert.ok(tab, `the ${label} mode tab is on the panel`);
  click(tab);
  clearHeard();
}

const midiToFreq = midi => 440 * Math.pow(2, (midi - 69) / 12);
const clearHeard = () => { heard.freqs.length = 0; heard.ramps.length = 0; heard.filters.length = 0; };
/**
 * The last `n` frequencies the engine asked for, rounded to a hundredth of a Hz.
 *
 * Last rather than "somewhere in the list", because clicking a tab makes a little
 * blip of its own and `playSparkle()` — which several buttons in here call — plays
 * 659.25 among its four notes. That is exactly E5, the fifth of A major, so an
 * `includes()` would pass on a chord that never played. Order is what makes the
 * assertion mean something: a strum schedules its three notes one after another.
 */
const lastNotes = n => heard.freqs.slice(-n).map(f => Number(f.toFixed(2)));
const chordOf = (...midi) => midi.map(m => Number(midiToFreq(m).toFixed(2)));

// A mounted lab can hold a real interval if a test starts playback, and Node waits
// for the loop to drain — so the last thing this file does is take it down.
after(() => { if (teardown) { teardown(); teardown = null; } });

test('the Chords mode is built on the lab\u2019s key, and says which chord that is before anything is played', () => {
  const h = open('waffle-music-lab', 'Chords');

  // It opens in C because the lab opens in C, and the label says so immediately —
  // which it did not used to: the box was hardcoded to a chord spelled without
  // octaves, so the first thing it showed disagreed with the first thing it played.
  assert.match(text(), /C Major \(C4 - E4 - G4\)/, 'the chord shown on opening is the one the key implies');
  assert.ok(h.field('Key'), 'and the control that moves it is labelled Key');
  assert.equal(h.field('Root Note'), undefined, 'not Root Note, which was a second name for the same idea');

  click(h.tab('Key', 'A'));
  assert.match(text(), /A Major \(A4 - C#5 - E5\)/, 'moving the key renames the chord without a strum');
  assert.deepEqual(lastNotes(3), chordOf(69, 73, 76), 'and plays it: A major, root then third then fifth');

  click(h.btn('Arpeggiate'));
  assert.deepEqual(lastNotes(3), chordOf(69, 73, 76), 'the arpeggio is the same chord in the same key, spread out');

  click(h.tab('Chord Quality', 'Minor'));
  assert.match(text(), /A Minor \(A4 - C5 - E5\)/, 'and a quality change is still built on the key, not on C');
  assert.deepEqual(lastNotes(3), chordOf(69, 72, 76), 'A minor, which is A major with the third pulled down a semitone');
});

test('the chord follows the key to the oscillator, in both directions', () => {
  const h = open('waffle-music-lab', 'Chords');
  const strum = () => click(h.btn('Strum Chord'));

  strum();
  assert.deepEqual(lastNotes(3), chordOf(60, 64, 67), 'C major in C');

  click(h.tab('Key', 'F#'));
  assert.deepEqual(lastNotes(3), chordOf(66, 70, 73), 'F# major after one move of the key');
  assert.match(text(), /F# Major \(F#4 - A#4 - C#5\)/, 'labelled the way it sounds');

  click(h.tab('Key', 'C'));
  assert.deepEqual(lastNotes(3), chordOf(60, 64, 67), 'and back to C when the key goes back');

  // The whole point of asking the engine instead of keeping a copy: twelve keys, one
  // triad each, and none of them C unless C is what was asked for.
  const roots = { C: 60, 'C#': 61, D: 62, 'D#': 63, E: 64, F: 65, 'F#': 66, G: 67, 'G#': 68, A: 69, 'A#': 70, B: 71 };
  for (const [name, midi] of Object.entries(roots)) {
    click(h.tab('Key', name));
    assert.deepEqual(lastNotes(3), chordOf(midi, midi + 4, midi + 7), `${name} major is built on ${name}`);
  }
});

test('the Harmonics mode starts on the lab\u2019s key rather than on a note of its own', () => {
  const fundamental = () => {
    const el = $('[aria-label="Fundamental Pitch"]');
    assert.ok(el, 'the mode has its fundamental pitch slider');
    return Number(el.getAttribute('aria-valuenow'));
  };

  // Fresh lab, key untouched: C4, an octave down to sit inside the slider's range,
  // and rounded onto its 5 Hz step — 130.81 becomes 130, which is what the slider
  // would have shown after the first nudge anyway.
  let h = open('waffle-music-lab');
  mode('Harmonics');
  assert.equal(fundamental(), 130, 'C4 an octave down, on the step the slider moves in');

  click(h.btn('Play Additive Synth'));
  assert.ok(heard.freqs.some(f => Math.abs(f - 130) < 0.01), 'and the additive synth plays that fundamental');
  assert.ok(heard.freqs.some(f => Math.abs(f - 260) < 0.01), 'with its second harmonic above it');

  // Same lab, key moved first: the mode has to open on the new key, which is the
  // part a hardcoded 220 could never do.
  h = open('waffle-music-lab');
  click(h.tab('Key', 'A'));
  mode('Harmonics');
  assert.equal(fundamental(), 220, 'A4 an octave down is A3, which is where this mode used to start for every key');

  clearHeard();
  click(h.btn('Play Additive Synth'));
  assert.ok(heard.freqs.some(f => Math.abs(f - 220) < 0.01), 'and it plays the key the lab is in');
  assert.ok(!heard.freqs.some(f => Math.abs(f - 130) < 0.01), 'not the one it would have played before');
});

test('the Chord Progression Builder\u2019s Key tab is the engine\u2019s key, and the pads follow it', () => {
  const h = open('chord-progression');
  const pads = () => $$('.game-panel button').filter(b => /^\d\. /.test(b.textContent.trim())).map(b => b.textContent.trim());

  assert.ok(h.field('Key'), 'the control is labelled Key');
  assert.ok(h.tab('Key', 'F#'), 'and it offers all twelve pitch classes, like every other key control in the kitchen');
  assert.equal(pads()[0], '1. C (C4 E4 G4)', 'opening in C, the first pad is C major');

  click(h.tab('Key', 'A'));
  assert.deepEqual(pads(), ['1. A (A4 C#5 E5)', '2. E (E5 G#5 B5)', '3. F#m (F#5 A5 C#6 E6)', '4. D (D5 F#5 A5)'],
    'every pad in the progression is relabelled, not just the one being played');

  click(h.btn('1. A'));
  assert.deepEqual(lastNotes(3), chordOf(69, 73, 76), 'and the first pad plays what its label says');
  click(h.btn('2. E'));
  assert.deepEqual(lastNotes(3), chordOf(76, 80, 83), 'as does the fifth above it');

  // The minor chord in the progression is the one that would show a stale root
  // fastest, because its label carries the key twice over: the name and the notes.
  click(h.tab('Key', 'C'));
  click(h.btn('3. Am'));
  assert.deepEqual(lastNotes(4), chordOf(69, 72, 76, 79),
    'back in C, the vi chord is A minor — and a minor pad is a seventh, so four notes');

  assert.doesNotMatch(musicSrc, /let keyIdx/, 'and there is no second key left in the module to disagree with it');
});

test('every surface that has a key uses the one control, and none of them keeps a copy', () => {
  /*
    This is the check nothing above can make. A surface can pass every behavioural
    test in this file and still be a hand-built strip of twelve buttons that happens
    to write to the engine — which is how the bench came to have one, with a comment
    explaining why it needed its own. It did not: it needed to hear about the change,
    and the shared control now has a callback for exactly that.
  */
  assert.equal(musicSrc.split('keyControl(audio').length - 1, 7,
    'six surfaces build their key control from the shared one, plus the definition itself');
  assert.match(musicSrc, /function keyControl\(audio, onChange\)/, 'which takes a callback for the surfaces that have to redraw');
  assert.match(musicSrc, /audio\.setKey\(Number\(value\)\);\s*\n\s*\/\/[\s\S]{0,400}?if \(onChange\) onChange\(audio\.getKey\(\)\);/,
    'and calls it after the engine has taken the new value, so a redraw reads the key it just set');

  // Anchored to a line start and a semicolon, because the comments above describe
  // what used to be here and quote it: `let root = 60` in prose is the record of the
  // fix, and a scan that cannot tell the two apart would fail the moment the fix was
  // written down.
  for (const gone of [/^\s*let root = 60;/m, /^\s*let keyIdx/m, /60 \+ keyIdx/, /^\s*let baseFreq = 220;/m]) {
    assert.ok(!gone.test(musicSrc), `nothing in the module still keeps its own copy: ${gone}`);
  }
  assert.ok(!musicSrc.includes("'Root Note'"), 'and no control is labelled Root Note any more');
});
