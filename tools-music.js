import { gEl, gameBtn, gameTabs, gameToggle, gameSlider, gameColorPicker, gameFilePill, gameField, statBox, copyToClipboard } from './ui-kit.js';
import { triggerFileDownload } from './file-tools-client.js';
import { readToolDeep, saveToolDeep } from './tool-progress.js';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/*
 * The key the lab plays in, as a MIDI note, and the scale built on it.

 * Both live on the engine rather than in each mode, because the point of them is
 * that everything agrees: a melody row, a chord and a drum all have to be in the
 * same key for the result to be music rather than three noises at once. Ten call
 * sites in four modes would otherwise each carry their own copy of the answer.
 */
const DEFAULT_KEY = 60;   // C4, which is where the lab has always started

/** The interval of a scale degree, wrapping into higher octaves as it runs out. */
function scaleDegree(intervals, degree) {
  const span = intervals.length;
  return intervals[((degree % span) + span) % span] + 12 * Math.floor(degree / span);
}

/**
 * Where a scale keeps its fifth.
 *
 * Not a hardcoded 7, because a pentatonic and a whole-tone scale do not contain
 * one: the fifth of a voice is the scale degree closest to a perfect fifth, which
 * is what makes a tuned drum land inside the scale instead of next to it.
 */
function scaleFifth(intervals) {
  let best = intervals[0];
  for (const interval of intervals) {
    if (Math.abs(interval - 7) < Math.abs(best - 7)) best = interval;
  }
  return best;
}

/**
 * The one key control, shared by every surface in the lab that has drums in it.
 *
 * One builder rather than three copies, for the reason the drum pitch slider it
 * replaced had one: the range and the wording are exactly the details that drift
 * between copies and then disagree on screen. Twelve notes, C4 up to B4 — every
 * pitch class there is, and all of them inside the engine's clamp.
 */
function keyControl(audio, onChange) {
  return gameTabs(
    NOTE_NAMES.map((name, i) => [String(60 + i), name]),
    String(audio.getKey()),
    value => {
      audio.setKey(Number(value));
      // A surface that draws its notes from the engine has to redraw when the key
      // moves, and it has to redraw *after* the engine has taken the new value, or
      // it reads back the key it just replaced.
      if (onChange) onChange(audio.getKey());
    },
    'Key'
  );
}

const SCALES = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  Pentatonic: [0, 2, 4, 7, 9],
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  Lydian: [0, 2, 4, 6, 7, 9, 11],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  'Harmonic Minor': [0, 2, 3, 5, 7, 8, 11],
  Blues: [0, 3, 5, 6, 7, 10],
  'Whole Tone': [0, 2, 4, 6, 8, 10],
  Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
};
/**
 * The instruments, as recipes rather than as oscillator types.
 *
 * The lab used to offer four of them, and they were four values of one
 * `osc.type`: the difference between a Marimba and a Bell was the difference
 * between a triangle and a sine, which is a timbre nobody would name. A voice
 * here is a set of partials with their own ratios and levels plus an envelope and
 * a filter, which is what makes an organ sound like an organ rather than like a
 * louder sine — and it is also what makes "more instruments" mean something other
 * than a longer dropdown of waveforms.
 *
 * `ratio` multiplies the note being played, so a layer at 2 is the octave and a
 * layer at 0.5 is the sub. `sustain` holds the note for its whole length instead
 * of letting it decay, which is the difference between a string pad and a pluck.
 */
const INSTRUMENTS = {
  Marimba: { layers: [{ type: 'triangle', ratio: 1, gain: 1 }, { type: 'sine', ratio: 4, gain: 0.22 }], attack: 0.006, decay: 0.32, filter: null },
  Bell: { layers: [{ type: 'sine', ratio: 1, gain: 1 }, { type: 'sine', ratio: 2.76, gain: 0.34 }, { type: 'sine', ratio: 5.4, gain: 0.12 }], attack: 0.004, decay: 1.5, filter: null },
  Synth: { layers: [{ type: 'sawtooth', ratio: 1, gain: 0.8 }, { type: 'sawtooth', ratio: 1.005, gain: 0.5 }], attack: 0.01, decay: 0.4, filter: { type: 'lowpass', freq: 2400, q: 6 } },
  '8-Bit': { layers: [{ type: 'square', ratio: 1, gain: 0.55 }], attack: 0.002, decay: 0.22, filter: null },
  Organ: { layers: [{ type: 'sine', ratio: 1, gain: 0.7 }, { type: 'sine', ratio: 2, gain: 0.4 }, { type: 'sine', ratio: 3, gain: 0.22 }], attack: 0.02, decay: 0.5, sustain: true, filter: null },
  Flute: { layers: [{ type: 'sine', ratio: 1, gain: 0.9 }, { type: 'triangle', ratio: 2, gain: 0.14 }], attack: 0.06, decay: 0.4, sustain: true, filter: null },
  Pluck: { layers: [{ type: 'sawtooth', ratio: 1, gain: 0.7 }], attack: 0.002, decay: 0.2, filter: { type: 'lowpass', freq: 3200, q: 3, sweepTo: 500 } },
  Strings: { layers: [{ type: 'sawtooth', ratio: 1, gain: 0.42, detune: -8 }, { type: 'sawtooth', ratio: 1, gain: 0.42, detune: 8 }], attack: 0.14, decay: 0.9, sustain: true, filter: { type: 'lowpass', freq: 1800, q: 1 } },
  Choir: { layers: [{ type: 'triangle', ratio: 1, gain: 0.5, detune: -12 }, { type: 'triangle', ratio: 1, gain: 0.5, detune: 12 }, { type: 'sine', ratio: 2, gain: 0.16 }], attack: 0.22, decay: 1.1, sustain: true, filter: null },
  'Music Box': { layers: [{ type: 'sine', ratio: 1, gain: 0.9 }, { type: 'sine', ratio: 3, gain: 0.2 }], attack: 0.003, decay: 0.7, filter: null },
  'Electric Piano': { layers: [{ type: 'sine', ratio: 1, gain: 0.85 }, { type: 'sine', ratio: 2, gain: 0.2 }, { type: 'triangle', ratio: 1, gain: 0.18 }], attack: 0.008, decay: 0.65, filter: null },
  Bass: { layers: [{ type: 'sine', ratio: 0.5, gain: 1 }, { type: 'sawtooth', ratio: 0.5, gain: 0.22 }], attack: 0.008, decay: 0.36, filter: { type: 'lowpass', freq: 900, q: 2 } }
};
const INSTRUMENT_NAMES = Object.keys(INSTRUMENTS);

/**
 * The drums.
 *
 * `tune` is what makes a drum belong to the key: the tonic, the third or the
 * fifth of whatever scale is selected, so the kit moves with the music instead of
 * sitting in C while everything else leaves. A drum with no `tune` is made of
 * noise and has no pitch to be out of — a hi-hat is not in C major or in F#
 * Phrygian, it is bright — so those keep the filter they were built with, and the
 * table says which is which rather than pretending to tune a cymbal.
 *
 * `bend` is octaves the pitch falls through while the drum sounds, which is what
 * makes a kick a kick rather than a short note.
 */
const DRUMS = {
  kick: { name: 'Kick', tune: 'tonic', octaves: -1, bend: -1, pitched: true, seconds: 0.22, gain: 1.4 },
  bass: { name: '808 Bass', tune: 'tonic', octaves: -2, bend: null, pitched: true, wave: 'sawtooth', seconds: 0.34, gain: 0.7 },
  tomLow: { name: 'Tom Low', tune: 'tonic', octaves: -1, bend: -0.35, pitched: true, seconds: 0.26, gain: 0.9 },
  tomMid: { name: 'Tom Mid', tune: 'third', octaves: -1, bend: -0.35, pitched: true, seconds: 0.24, gain: 0.9 },
  tomHigh: { name: 'Tom High', tune: 'fifth', octaves: -1, bend: -0.35, pitched: true, seconds: 0.22, gain: 0.9 },
  cowbell: { name: 'Cowbell', tune: 'tonic', octaves: 1, withFifth: true, pitched: true, wave: 'square', seconds: 0.28, gain: 0.5 },
  snare: { name: 'Snare', tune: 'fifth', octaves: -1, bend: -1, pitched: true, seconds: 0.16, gain: 0.5, noise: { filter: 'bandpass', freq: 1200, q: 1.1, gain: 0.8, seconds: 0.11 } },
  hihat: { name: 'Closed Hat', pitched: false, noise: { filter: 'highpass', freq: 6800, q: 0.8, gain: 0.45, seconds: 0.11 } },
  openhat: { name: 'Open Hat', pitched: false, noise: { filter: 'highpass', freq: 6800, q: 0.8, gain: 0.8, seconds: 0.24 } },
  clap: { name: 'Clap', pitched: false, noise: { filter: 'bandpass', freq: 1800, q: 1.4, gain: 0.8, seconds: 0.15 } },
  rim: { name: 'Rim', pitched: false, noise: { filter: 'bandpass', freq: 2600, q: 3, gain: 0.6, seconds: 0.05 } },
  shaker: { name: 'Shaker', pitched: false, noise: { filter: 'highpass', freq: 5200, q: 0.7, gain: 0.4, seconds: 0.07 } },
  crash: { name: 'Crash', pitched: false, noise: { filter: 'highpass', freq: 4200, q: 0.6, gain: 0.85, seconds: 0.6 } }
};
const DRUM_NAMES = Object.keys(DRUMS);

const LAB_COLORS = ['#e78167', '#f09a50', '#ffe17d', '#9ee09e', '#82bbb6', '#88b5d8', '#b89ad9', '#f2a2b4'];

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function midiToName(midi) {
  const n = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[n]}${oct}`;
}

function createAudioEngine() {
  let ctx = null;
  let bus = null;
  let analyser = null;
  /*
   * The key and scale every pitched voice is measured against.

   * This is what replaced the drum pitch slider. That slider moved all six drums
   * up and down by a multiplier, which is a real control and an honest one, but it
   * left the drums sitting wherever they were built — around C — while the melody
   * rows were free to be played in any scale the lab offered. Change the scale to
   * F# Phrygian and the tune moved and the drums did not, so the kit was the one
   * thing in the room out of tune, and the fix on offer was to nudge it by
   * semitones until it sounded less wrong.

   * Now the key is a fact about the engine and the drums are tuned from it, so
   * there is nothing to nudge: a kick is the tonic, a tom is the third, the snare's
   * body is the fifth, in whatever scale is selected. The control that is left is
   * the one that was always missing, which is the key itself.
   */
  let key = DEFAULT_KEY;
  let scaleName = 'Major';
  const setKey = next => {
    const midi = Math.round(Number(next));
    key = Number.isFinite(midi) ? Math.min(84, Math.max(36, midi)) : DEFAULT_KEY;
    return key;
  };
  const getKey = () => key;
  const setScale = next => {
    scaleName = SCALES[next] ? next : 'Major';
    return scaleName;
  };
  const getScale = () => scaleName;
  const intervals = () => SCALES[scaleName] || SCALES.Major;
  /**
   * The MIDI note a drum voice is tuned to, from the key and the scale.
   *
   * Tonic, third and fifth rather than "scale degree 4", because a degree index
   * means a different interval in every scale: the fifth of a pentatonic is not at
   * index 4, and a drum tuned to an index would be in tune in one scale and out in
   * the next, which is the exact complaint this replaced.
   */
  const drumNote = spec => {
    const steps = intervals();
    const interval = spec.tune === 'third' ? scaleDegree(steps, 2)
      : spec.tune === 'fifth' ? scaleFifth(steps)
        : 0;
    return key + 12 * (spec.octaves || 0) + interval;
  };

  const ensure = () => {
    if (!ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  /**
   * One gain into one analyser into the speakers.
   *
   * Every voice the lab makes goes through here instead of straight to
   * `destination`, which is what lets the experimental bench draw a spectrum of
   * the music it is actually playing. A visualiser wired to the microphone would
   * have drawn the room; one wired to an oscillator it invented itself would have
   * drawn a guess. This one draws the output.
   */
  const out = () => {
    const c = ensure();
    if (!c) return null;
    if (!bus || bus.context !== c) {
      bus = c.createGain();
      bus.gain.value = 0.92;
      analyser = c.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;
      bus.connect(analyser);
      analyser.connect(c.destination);
    }
    return bus;
  };
  /** The analyser, or null on a page with no AudioContext at all. */
  const getAnalyser = () => (out() ? analyser : null);
  const playTone = (freq, { type = 'triangle', duration = 0.28, gain = 0.22, when = 0, attack = 0.01, slideTo = null } = {}) => {
    const c = ensure();
    if (!c) return;
    const dest = out();
    if (!dest) return;
    const t = c.currentTime + when;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.02, duration));
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  };
  /**
   * Plays one note on one of the instruments.
   *
   * Every layer of the recipe gets its own oscillator, its own gain and the same
   * envelope, and they all meet at the bus. That is also what makes the lab
   * polyphonic in the way it was not: nothing here waits for a previous note to
   * stop, so as many notes and as many instruments as a grid can hold sound at the
   * same time, each on its own voice rather than sharing one.
   */
  const playVoice = (name, freq, { when = 0, duration = 0.28, gain = 0.22 } = {}) => {
    const c = ensure();
    if (!c) return;
    const dest = out();
    if (!dest) return;
    const spec = INSTRUMENTS[name] || INSTRUMENTS.Marimba;
    const t = c.currentTime + when;
    const held = spec.sustain ? Math.max(duration, 0.05) : Math.min(duration, spec.decay);
    for (const layer of spec.layers) {
      const osc = c.createOscillator();
      osc.type = layer.type;
      osc.frequency.setValueAtTime(Math.max(20, freq * layer.ratio), t);
      if (layer.detune && osc.detune) osc.detune.setValueAtTime(layer.detune, t);
      const env = c.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gain * layer.gain, t + spec.attack);
      env.gain.exponentialRampToValueAtTime(0.0001, t + held + spec.attack);
      let tail = env;
      if (spec.filter) {
        const filt = c.createBiquadFilter();
        filt.type = spec.filter.type;
        filt.frequency.setValueAtTime(spec.filter.freq, t);
        if (spec.filter.sweepTo) filt.frequency.exponentialRampToValueAtTime(spec.filter.sweepTo, t + held);
        if (filt.Q) filt.Q.setValueAtTime(spec.filter.q || 1, t);
        env.connect(filt);
        tail = filt;
      }
      osc.connect(env);
      tail.connect(dest);
      osc.start(t);
      osc.stop(t + held + spec.attack + 0.05);
    }
  };

  /**
   * Plays one drum.
   *
   * A pitched voice is an oscillator tuned to the key; a noise voice is a buffer of
   * noise through a filter, and the two are not mutually exclusive — a snare is
   * both, which is why it has a body you can hear as a note and a rattle you
   * cannot.
   */
  const playDrum = (kind, when = 0, vol = 0.35) => {
    const c = ensure();
    if (!c) return;
    const dest = out();
    if (!dest) return;
    const spec = DRUMS[kind];
    if (!spec) return;
    const t = c.currentTime + when;
    const seconds = spec.seconds || (spec.noise ? spec.noise.seconds : 0.2);

    if (spec.pitched) {
      const note = drumNote(spec);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = spec.wave || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, midiToFreq(note)), t);
      if (spec.bend) {
        // A fall through part of an octave or all of one, which is the sound of a
        // drum head rather than of a note being played.
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, midiToFreq(note + 12 * spec.bend)), t + seconds * 0.64);
      }
      g.gain.setValueAtTime(vol * (spec.gain || 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + seconds + 0.02);
      if (spec.withFifth) {
        // Two squares, a tonic and a fifth apart: that pair is the whole cowbell,
        // and the fifth comes from the scale for the same reason the tonic does.
        playTone(midiToFreq(key + 12 * (spec.octaves || 0) + scaleFifth(intervals())),
          { type: 'square', duration: seconds, gain: vol * 0.4, when });
      }
    }

    if (spec.noise) {
      const len = Math.floor(c.sampleRate * spec.noise.seconds);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buf;
      const filt = c.createBiquadFilter();
      filt.type = spec.noise.filter;
      // Left where it was built on purpose: a noise drum has no note to be out of,
      // and moving a hi-hat's highpass with the key would change how bright it is
      // without changing what key it is in, because it is not in one.
      filt.frequency.value = spec.noise.freq;
      if (filt.Q) filt.Q.value = spec.noise.q || 1;
      const g = c.createGain();
      g.gain.setValueAtTime(vol * spec.noise.gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + spec.noise.seconds);
      src.connect(filt); filt.connect(g); g.connect(dest);
      src.start(t);
    }
  };
  const close = () => {
    if (ctx && typeof ctx.close === 'function') ctx.close().catch(() => {});
    ctx = null;
    bus = null;
    analyser = null;
  };
  return {
    ensure, playTone, playVoice, playDrum, close, getAnalyser,
    setKey, getKey, setScale, getScale, drumNote
  };
}

function encodeWavFromSamples(samples, sampleRate = 44100) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const wStr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wStr(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  wStr(8, 'WAVE');
  wStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  wStr(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }
  return new Uint8Array(buf);
}

/*
  One sample of one waveform, from a phase that runs 0 to 1. These are the four
  shapes a Web Audio oscillator offers, which is all `INSTRUMENTS` uses, so a voice
  written into a file here is built from the same partials the lab plays: an organ is
  still three partials in the WAV, a bass is still an octave down, and a bell still
  has its inharmonic 2.76. What the file cannot carry is the per-voice filter — that
  is a biquad in the engine and a different piece of maths here — so the shapes and
  their levels are exact and the brightness is approximate.
*/
const WAVE_SHAPE = {
  sine: p => Math.sin(2 * Math.PI * p),
  triangle: p => (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * p)),
  square: p => (p < 0.5 ? 1 : -1),
  sawtooth: p => 2 * p - 1
};

/**
 * Adds one note, on one instrument, into `out` at `start`.
 *
 * The export synthesises rather than records, because a file has to exist before
 * anything is played, and because a recording would capture whatever the browser's
 * audio thread happened to do while the tab was busy. So it reads the same recipe
 * table the engine reads: layers, their ratios, their gains, their detune in cents,
 * and the attack and decay that shape them.
 */
function renderVoiceInto(out, start, total, sr, name, freq, seconds, level) {
  const spec = INSTRUMENTS[name] || INSTRUMENTS.Marimba;
  const held = spec.sustain ? Math.max(seconds, 0.05) : Math.min(seconds, spec.decay);
  const attack = Math.max(spec.attack, 0.0005);
  const n = Math.min(Math.floor((held + 0.02) * sr), total - start);
  for (const layer of spec.layers) {
    const shape = WAVE_SHAPE[layer.type] || WAVE_SHAPE.sine;
    const f = Math.max(20, freq * layer.ratio * (layer.detune ? Math.pow(2, layer.detune / 1200) : 1));
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      // The engine ramps up over the attack and then decays exponentially to silence
      // over the held length; this is the same shape with one time constant.
      const env = t < attack ? t / attack : Math.exp(-(t - attack) / Math.max(0.02, held * 0.5));
      phase += f / sr;
      if (phase >= 1) phase -= Math.floor(phase);
      out[start + i] += shape(phase) * level * (layer.gain || 1) * env;
    }
  }
}

// 1. STAR UTILITY: WAFFLE MUSIC LAB (Chrome Music Lab Knockoff)
/**
 * The envelope a song is allowed to come back in.
 *
 * The lab puts no ceiling on either axis — a row can go on top or underneath and a bar
 * can be added for as long as somebody keeps clicking — so these numbers are not a
 * limit on the music. They are a limit on what a record in localStorage is allowed to
 * ask this panel to build, because that record was written by an older version of this
 * grid, or by nothing at all if the bytes went wrong, and a length of 1e9 read back as
 * `rows` is a request for a billion buttons rather than a song.
 */
export const SONG_ROWS_RANGE = { min: 1, max: 256 };
export const SONG_COLS_RANGE = { min: 1, max: 256 };
export const SONG_BPM_RANGE = { min: 60, max: 180 };
export const SONG_DEGREE_RANGE = { min: -256, max: 256 };
/** A MIDI note, which is the whole of what the engine's key is allowed to be. */
export const SONG_KEY_RANGE = { min: 0, max: 127 };

const within = (value, range) => typeof value === 'number' && Number.isFinite(value) && value >= range.min && value <= range.max;

/**
 * Reads the Song Maker's song back, and refuses the whole of it rather than part of it.
 *
 * All or nothing, because half a song is the confusing kind of broken: a grid that came
 * back with its notes but not its scale plays a different tune than the one that was
 * written, and there is nothing on screen to say so. Two settings are the exception and
 * fall back instead of refusing — a scale the lab no longer has, and an instrument it no
 * longer names — because both have a default the lab itself already uses, and losing
 * somebody's notes over a renamed voice would be the worse trade.
 */
export function readSongState(toolId) {
  const kept = readToolDeep(toolId)?.song;
  if (!kept || typeof kept !== 'object') return null;
  if (!Array.isArray(kept.grid) || !Array.isArray(kept.drums)) return null;

  const rows = kept.rows;
  const cols = kept.cols;
  if (!Number.isInteger(rows) || !within(rows, SONG_ROWS_RANGE)) return null;
  if (!Number.isInteger(cols) || !within(cols, SONG_COLS_RANGE)) return null;
  if (kept.grid.length !== rows) return null;
  if (kept.grid.some(r => !Array.isArray(r) || r.length !== cols)) return null;
  // The kit can grow or shrink between versions, so the drum rows are checked for shape
  // rather than for a count that would be a second copy of the one in the panel.
  if (kept.drums.length < 1 || kept.drums.length > 8) return null;
  if (kept.drums.some(d => !Array.isArray(d) || d.length !== cols)) return null;
  if (!Number.isInteger(kept.topDegree) || !within(kept.topDegree, SONG_DEGREE_RANGE)) return null;
  // A tempo is a number or the record is not a song, but a tempo *outside the slider's
  // range* is only a setting that moved: it is clamped below rather than refused here,
  // because losing somebody's notes over a number is the worse trade.
  if (typeof kept.bpm !== 'number' || !Number.isFinite(kept.bpm)) return null;

  return {
    rows,
    cols,
    topDegree: kept.topDegree,
    // Clamped to the slider's own range rather than refused: a tempo outside it is a
    // setting, and a setting is worth less than the song it is set on.
    bpm: Math.min(SONG_BPM_RANGE.max, Math.max(SONG_BPM_RANGE.min, kept.bpm)),
    // The key the song was written in. It lives on the engine rather than in this mode,
    // so it is restored by telling the engine, and a record without one gets the key the
    // lab has always opened in rather than losing the song over it.
    key: Number.isInteger(kept.key) && within(kept.key, SONG_KEY_RANGE) ? kept.key : DEFAULT_KEY,
    scaleName: Object.prototype.hasOwnProperty.call(SCALES, kept.scaleName) ? kept.scaleName : 'Major',
    inst: INSTRUMENT_NAMES.includes(kept.inst) ? kept.inst : INSTRUMENT_NAMES[0],
    // A note on a voice this lab no longer has is dropped rather than kept: the cell
    // would draw a colour from the fallback and play nothing, which looks like a bug in
    // the grid instead of a fact about the voice.
    grid: kept.grid.map(row => row.map(voice => (INSTRUMENT_NAMES.includes(voice) ? voice : null))),
    drums: kept.drums.map(row => row.map(Boolean))
  };
}

function mountWaffleMusicLab(root, toolId = 'waffle-music-lab') {
  const audio = createAudioEngine();
  let mode = 'song';
  let timer = null;
  let rafId = null;
  let micStream = null;

  /**
   * The experimental bench's setup, kept here rather than inside its own render so
   * that loading somebody else's bench code can rebuild every control around the
   * values it carried. `pattern: null` means "compose one on the way in".
   */
  const bench = {
    scale: 'Major', inst: INSTRUMENT_NAMES[0], key: DEFAULT_KEY, bpm: 104, density: 5,
    swing: 0, humanise: 0, seed: 20260, bass: true, pattern: null
  };

  const panel = gEl('div', { class: 'game-panel' });
  const stage = gEl('div', { style: { marginTop: '12px' } });

  const stopLoops = () => {
    if (timer) { clearInterval(timer); timer = null; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (micStream) { micStream.getTracks?.().forEach(t => t.stop()); micStream = null; }
  };

  // --- Mode 1: Song Maker ---
  const renderSongMaker = () => {
    stopLoops();
    // What this song was the last time it was left, or nothing. Read once, here, before
    // the sizes below are decided, because everything else in this mode is allocated
    // from `rows` and `cols` and a song that arrives after them arrives too late.
    const kept = readSongState(toolId);
    // Before anything is drawn or allocated, because the row chips print their note names
    // from the engine's key and every pitch in the grid is counted up from it: a song
    // restored into the wrong key comes back as a different tune that looks like the one
    // that was written.
    if (kept) audio.setKey(kept.key);
    // Both axes grow, and neither has a ceiling. These were `const`, which is what
    // "16 places" actually meant: a fixed-size grid, where a longer song or a
    // wider range was not something this tool could do at any price. They are the
    // state now, and the buttons are rebuilt from them, so the DOM is a rendering
    // of the grid rather than the grid itself.
    let cols = kept?.cols ?? 16;
    let rows = kept?.rows ?? 14;
    // The scale degree the top row sings, counted up from the key's root. It starts
    // at `rows - 1`, which is what the row-to-pitch mapping used to recompute from
    // `rows` on every call — and recomputing it is what tied the bottom row to the
    // root, so the grid could only grow upward without re-pitching the tune written
    // on it. Held as state, a row can go underneath instead: the top keeps its
    // degree, every note already written keeps its pitch, and the new bottom row is
    // the first degree below the root.
    let topDegree = kept?.topDegree ?? rows - 1;
    let bpm = kept?.bpm ?? 120;
    let scaleName = kept?.scaleName ?? 'Major';
    // The brush: the instrument the next note you draw will sound on. It is not the
    // song's instrument, because the song does not have one any more — each note has
    // its own, and this is only what a new one starts out as.
    let inst = kept?.inst ?? INSTRUMENT_NAMES[0];
    let playing = false;
    let step = 0;
    // A cell is either empty (null) or the name of the instrument that plays it. It
    // used to be a boolean with the voice looked up from the row, which is the weld
    // this whole mode is being rebuilt to remove.
    const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
    // Four drum rows rather than the two this grid had: a kick and a snare is a
    // beat, and a hat and a tom are what make it a part. They are ids into the
    // engine's kit, so adding one here adds it everywhere it can be drawn.
    const drumRows = ['kick', 'snare', 'hihat', 'tomMid'];
    const drums = Array.from({ length: drumRows.length }, () => Array(cols).fill(false));

    // Cell by cell into the arrays that were just sized, rather than replacing them:
    // `grid` and `drums` are const and every painter and player in this mode closes over
    // those two objects, so a restored song has to arrive inside them.
    if (kept) {
      kept.grid.forEach((row, r) => row.forEach((voice, c) => { if (grid[r] && c < cols) grid[r][c] = voice; }));
      kept.drums.forEach((row, d) => row.forEach((on, c) => { if (drums[d] && c < cols) drums[d][c] = !!on; }));
    }

    /*
      The instrument lives on the note, not on the row.

      It used to be dealt out one per row when the grid was built, and a row is a
      pitch — so each note was married to whichever voice its row happened to get.
      "Row three plays Bell" meant Bell owned that pitch and nothing else could have
      it: the same note on a different instrument was not something this grid could
      say at any price, a melody could not change voice halfway through without
      changing every note in its row, and two instruments could never sound the same
      pitch together, which is the one thing a lab with twelve instruments should do.

      A cell now carries the name of the instrument playing it. The tabs are a brush,
      the row chip is a batch edit for that row, and one button re-voices the whole
      song for when one voice really is what you want. Four cells in one column on
      four voices is a four-instrument chord; the same pitch on Marimba in column one
      and on Bass in column two is a melody that changes voice, and both are ordinary
      clicks now.
    */
    /** A colour per instrument, stable across the lab, so a voice is recognisable. */
    const instrumentColor = name => {
      const at = INSTRUMENT_NAMES.indexOf(name);
      return LAB_COLORS[(at < 0 ? 0 : at) % LAB_COLORS.length];
    };
    /** Every lit cell in one row takes `name`. Returns how many notes moved. */
    const revoiceRow = (r, name = inst) => {
      let moved = 0;
      for (let c = 0; c < cols; c++) {
        if (!grid[r][c]) continue;
        grid[r][c] = name;
        moved += 1;
        paintNoteCell(r, c);
      }
      return moved;
    };
    /** And the whole song at once, on purpose, from a button that says which voice. */
    const revoiceAll = (name = inst) => {
      let moved = 0;
      for (let r = 0; r < rows; r++) moved += revoiceRow(r, name);
      return moved;
    };

    // Cute starter melody, on three voices rather than one, so the grid opens
    // showing what it can now do instead of waiting to be told. Only over a fresh grid:
    // a song somebody wrote is worth more than eight notes placed to look inviting, and
    // writing these on top of one would also index `grid` by a `topDegree` that belongs
    // to a differently sized grid than the melody assumes.
    if (!kept) {
      const STARTER_VOICES = ['Marimba', 'Pluck', 'Music Box'];
      [0, 2, 4, 7, 9, 11, 12, 14].forEach((c, i) => {
        grid[topDegree - (i % 7)][c] = STARTER_VOICES[i % STARTER_VOICES.length];
      });
      [0, 4, 8, 12].forEach(c => { drums[0][c] = true; });
      [2, 6, 10, 14].forEach(c => { drums[1][c] = true; });
      for (let c = 2; c < cols; c += 2) drums[2][c] = true;
    }

    /**
     * Which scale degree a row sings, counted up from the key's root. One arithmetic
     * with two readers — the pitch below and the chip colour under it — because the
     * colour used to keep its own copy derived from `rows`, and a second copy of a
     * mapping is a second thing to hold in step every time the grid grows.
     */
    const rowDegree = r => topDegree - r;

    const getRowMidi = r => {
      const scaleIntervals = SCALES[scaleName] || SCALES.Major;
      const idx = rowDegree(r);
      const oct = Math.floor(idx / scaleIntervals.length);
      // A floored remainder, not `%`. Rows below the root are what adding a row
      // underneath produces, and there `idx` is negative, where JS `%` keeps the sign
      // and `scaleIntervals[-1]` is `undefined` — which would make every note under
      // the root play as NaN instead of as the degree a scale actually has there.
      const deg = scaleIntervals[idx - oct * scaleIntervals.length];
      // From the engine's key, not from a 60 written in here. A melody hardcoded to
      // C while the drums are tuned to whatever key is selected is the same bug in
      // the other direction, and the fix has to move both.
      return audio.getKey() + oct * 12 + deg;
    };

    const gridWrap = gEl('div', { style: { overflowX: 'auto', padding: '10px', borderRadius: '16px', background: '#fff9ec', border: '3px solid #4f2f23' } });
    // Rebuilt, not patched. Notes live in the arrays underneath, so throwing the
    // buttons away and making them again from `rows` and `cols` costs nothing but
    // the rebuild and cannot desynchronise a cell from the value it draws.
    let cells = [];
    let drumCells = [];
    let rowChips = [];

    const paintNoteCell = (r, c) => {
      const btn = cells[r]?.[c];
      if (!btn) return;
      const voice = grid[r][c];
      const activeCol = playing && c === step;
      btn.style.background = voice ? instrumentColor(voice) : (c % 4 === 0 ? '#f6ebd5' : '#fffdf8');
      btn.style.transform = activeCol ? 'scale(1.08)' : 'scale(1)';
      btn.style.boxShadow = activeCol ? '0 0 0 2px #4f2f23' : 'none';
      // Colour is not information you can hear, so the label says what is in the
      // cell as well as where the cell is. `data-voice` is the same fact for code.
      const where = `Note row ${r + 1} step ${c + 1}`;
      btn.setAttribute('aria-label', voice ? `${where}, ${voice}` : where);
      btn.dataset.voice = voice || '';
      btn.title = `${midiToName(getRowMidi(r))} · ${voice || 'empty'}`;
    };

    const paintDrumCell = (d, c) => {
      const btn = drumCells[d]?.[c];
      if (!btn) return;
      const on = drums[d][c];
      const activeCol = playing && c === step;
      btn.style.background = on ? LAB_COLORS[(d + 1) % LAB_COLORS.length] : (c % 4 === 0 ? '#f6ebd5' : '#fffdf8');
      btn.style.boxShadow = activeCol ? '0 0 0 2px #4f2f23' : 'none';
    };

    /**
     * The chip at the head of a row: the note that row is, and the button that
     * re-voices every note already in it. It says the pitch rather than an
     * instrument because the row does not have one — and because "which note is this
     * row" was never answered anywhere on screen while the grid was labelled by
     * voice. The name follows the key and the scale, so it is repainted when either
     * moves rather than being written once at build time.
     */
    const paintRowNote = r => {
      const btn = rowChips[r];
      if (!btn) return;
      const name = midiToName(getRowMidi(r));
      const lit = grid[r].filter(Boolean).length;
      btn.textContent = name;
      btn.setAttribute('aria-label',
        `Row ${r + 1} is ${name}${lit ? `, ${lit} note${lit === 1 ? '' : 's'} in it` : ''}. Voice this whole row with ${inst}`);
      btn.title = `Voice every note in this row with ${inst}`;
      // The same floored remainder as the pitch. Degrees below the root are negative
      // now, and a negative index into the palette is `undefined`, which paints the
      // chip with nothing at all. Colour follows the degree, so a row keeps its colour
      // whichever way the grid grows and rows an octave apart share one.
      btn.style.background = LAB_COLORS[((rowDegree(r) % LAB_COLORS.length) + LAB_COLORS.length) % LAB_COLORS.length];
    };

    const paintRowNotes = () => {
      for (let r = 0; r < rows; r++) paintRowNote(r);
    };

    const paintColumn = c => {
      if (c < 0 || c >= cols) return;
      for (let r = 0; r < rows; r++) paintNoteCell(r, c);
      for (let d = 0; d < drumRows.length; d++) paintDrumCell(d, c);
    };

    const paintGrid = () => {
      for (let c = 0; c < cols; c++) paintColumn(c);
    };

    const buildGrid = () => {
      cells = [];
      drumCells = [];
      rowChips = [];
      // A floor that moves with the grid. At 128 columns a fixed 480px would
      // squeeze every cell below the width a finger can hit, and the wrapper
      // already scrolls sideways, so the grid is allowed to be as wide as it
      // needs to be.
      const minWidth = `${Math.max(560, cols * 30)}px`;
      // A gutter column of instrument chips ahead of the notes. It is inside the
      // same grid rather than beside it, so the chips stay lined up with their rows
      // at every size and scroll with them instead of floating over the wrong notes.
      const table = gEl('div', { style: { display: 'grid', gridTemplateColumns: `92px repeat(${cols}, minmax(26px, 1fr))`, gap: '4px', minWidth } });
      for (let r = 0; r < rows; r++) {
        cells[r] = [];
        const chip = gEl('button', {
          type: 'button',
          class: 'gbtn',
          style: { padding: '0 4px', height: '24px', minHeight: '24px', borderRadius: '6px', border: '2px solid #4f2f23', fontSize: '10px', fontWeight: '800', overflow: 'hidden', whiteSpace: 'nowrap' },
          onClick: () => {
            // The row's batch edit: every note already in this row takes the brush,
            // in one tap, without moving a single note. It blips the row's pitch on
            // the brush whether or not there was anything in it to move, so the
            // button always answers.
            revoiceRow(r);
            paintRowNote(r);
            audio.playVoice(inst, midiToFreq(getRowMidi(r)), { duration: 0.3, gain: 0.2 });
          }
        });
        rowChips[r] = chip;
        table.append(chip);
        for (let c = 0; c < cols; c++) {
          const b = gEl('button', {
            type: 'button',
            class: 'gbtn',
            'aria-label': `Note row ${r + 1} step ${c + 1}`,
            style: { padding: '0', height: '24px', minHeight: '24px', borderRadius: '6px', border: '2px solid #d5bfa3' },
            onClick: () => {
              // One button, three outcomes, decided by the brush: an empty cell takes
              // the brush, a lit cell on some other voice is re-voiced where it
              // stands, and a lit cell already on the brush goes out. So drawing a
              // melody is one click per note, changing your mind about a note's
              // instrument is one click on it, and erasing is a click with the voice
              // it already has — no mode to switch into and nothing to drag.
              grid[r][c] = grid[r][c] === inst ? null : inst;
              if (grid[r][c]) audio.playVoice(inst, midiToFreq(getRowMidi(r)), { duration: 0.25 });
              // One cell, not the grid. A click used to repaint every button in
              // the tool, which nobody could feel at 14 × 16 and everybody could
              // at 40 × 128. The row chip is repainted with it because it counts
              // the notes in the row.
              paintNoteCell(r, c);
              paintRowNote(r);
            }
          });
          cells[r][c] = b;
          table.append(b);
        }
      }
      const drumBar = gEl('div', { style: { display: 'grid', gridTemplateColumns: `92px repeat(${cols}, minmax(26px, 1fr))`, gap: '4px', marginTop: '8px', paddingTop: '8px', borderTop: '2.5px dashed #d5bfa3', minWidth } });
      drumRows.forEach((id, d) => {
        drumCells[d] = [];
        // Each row is named after the drum in it, and the name comes from the kit
        // rather than being typed twice, so a row cannot say Kick and play Snare.
        drumBar.append(gEl('span', {
          text: DRUMS[id].name,
          style: { fontSize: '10px', fontWeight: '800', alignSelf: 'center', whiteSpace: 'nowrap' }
        }));
        for (let c = 0; c < cols; c++) {
          const b = gEl('button', {
            type: 'button',
            class: 'gbtn',
            'aria-label': `${DRUMS[id].name} step ${c + 1}`,
            style: { padding: '0', height: '22px', minHeight: '22px', borderRadius: id === 'kick' ? '999px' : '5px', border: '2px solid #c9b091' },
            onClick: () => {
              drums[d][c] = !drums[d][c];
              if (drums[d][c]) audio.playDrum(id);
              paintDrumCell(d, c);
            }
          });
          drumCells[d][c] = b;
          drumBar.append(b);
        }
      });
      gridWrap.replaceChildren(table, drumBar);
      paintGrid();
      paintRowNotes();
    };

    buildGrid();

    const tick = () => {
      for (let r = 0; r < rows; r++) {
        // Each note on its own voice, straight off the cell, so a step with three
        // notes in it is three instruments sounding together — and a step with the
        // same pitch twice on two voices is two instruments sounding together, which
        // is the thing a per-row instrument could never do.
        const voice = grid[r][step];
        if (voice) audio.playVoice(voice, midiToFreq(getRowMidi(r)), { duration: (60 / bpm) * 0.65, gain: 0.16 });
      }
      drumRows.forEach((id, d) => { if (drums[d][step]) audio.playDrum(id); });
      // The column being played and the one just left, not the whole grid. A full
      // repaint is rows × cols style writes every half-beat, which is invisible at
      // 14 × 16 and is the reason a big grid would stutter — and a big grid is a
      // legal size now.
      const prev = (step - 1 + cols) % cols;
      paintColumn(step);
      if (prev !== step) paintColumn(prev);
      step = (step + 1) % cols;
    };

    const playBtn = gameBtn('▶ Play Song', 'primary', () => {
      playing = !playing;
      playBtn.textContent = playing ? '⏹ Stop' : '▶ Play Song';
      if (playing) {
        step = 0;
        tick();
        timer = setInterval(tick, (60 / bpm / 2) * 1000);
      } else {
        stopLoops();
        paintGrid();
      }
    });

    // The scale is handed to the engine as well as kept here, because the drums
    // are tuned from it: a fifth in a pentatonic is not the note a scale index
    // would have given, and the kit has to be in the scale the melody is in.
    const scaleTabs = gameTabs(['Major', 'Pentatonic', 'Minor', 'Blues', 'Chromatic'], scaleName, v => {
      scaleName = v;
      audio.setScale(v);
      // The chips name the notes, and a row's note depends on the scale, so the
      // names are repainted rather than left describing the scale you were in.
      paintRowNotes();
    }, 'Scale');
    /*
      The instrument tabs are a brush now. Choosing one used to set every row in the
      song to it, which was one click away from flattening twelve voices' worth of
      choices into one — and it was the reason the tabs felt like they owned the
      grid. They pick up the next note you draw, they re-label the row chips so you
      can see what a chip will do, and they leave the song alone. The button below
      is the deliberate version of what the tabs used to do by accident.
    */
    const instTabs = gameTabs(INSTRUMENT_NAMES.map(name => [name, name]), inst, v => {
      inst = v;
      voiceAllBtn.textContent = `🎨 Voice the song: ${inst}`;
      paintRowNotes();
    }, 'Instrument');
    const voiceAllBtn = gameBtn(`🎨 Voice the song: ${inst}`, '', () => {
      revoiceAll();
      paintRowNotes();
    });
    const bpmSlider = gameSlider({
      label: 'Tempo', min: 60, max: 180, step: 5, value: bpm, unit: ' BPM',
      onChange: v => {
        bpm = v;
        if (playing) { clearInterval(timer); timer = setInterval(tick, (60 / bpm / 2) * 1000); }
      }
    });

    /*
      The key belongs to the engine, not to this mode, so what is set here carries
      into Kandinsky and the Rhythm toy as well. Three modes in this lab have drums
      in them and one key decides all of them, which is either convenient or
      surprising depending on whether the control is on screen — so it is on screen
      in every mode that has drums. This is the control that replaced drum pitch,
      and it is the other way round: rather than nudging the kit until it sits less
      badly against the tune, the kit is tuned from the same key the tune is in.
    */
    const keyCtl = keyControl(audio, () => paintRowNotes());
    audio.setScale(scaleName);

    const exportWavBtn = gameBtn('⬇ Export WAV', '', () => {
      const sr = 22050;
      // The export synthesises its own drums rather than recording the engine's,
      // so it has to ask the engine what they are: the same key and scale the grid
      // is playing in, or the file it writes would be in a different key from the
      // song on screen.
      const stepSec = 60 / bpm / 2;
      const total = Math.floor(cols * stepSec * sr);
      const out = new Float32Array(total);
      for (let c = 0; c < cols; c++) {
        const start = Math.floor(c * stepSec * sr);
        for (let r = 0; r < rows; r++) {
          const voice = grid[r][c];
          if (!voice) continue;
          // The cell's own instrument, so the file is the song that is on screen:
          // the same notes, in the same key, on the same twelve voices. A plain sine
          // per note — which is what this wrote before — exported a tune and threw
          // the instruments away, so a song on Bell, Bass and Choir came out as
          // three whistles at three pitches.
          renderVoiceInto(out, start, total, sr, voice, midiToFreq(getRowMidi(r)), stepSec * 0.9, 0.16);
        }
        drumRows.forEach((id, d) => {
          if (!drums[d][c]) return;
          const spec = DRUMS[id];
          if (spec.pitched) {
            const note = audio.drumNote(spec);
            const from = midiToFreq(note);
            const to = spec.bend ? midiToFreq(note + 12 * spec.bend) : from;
            let phase = 0;
            for (let i = 0; i < Math.floor(spec.seconds * sr) && start + i < total; i++) {
              const t = i / sr;
              const progress = spec.bend ? Math.min(1, t / (spec.seconds * 0.64)) : 0;
              phase += 2 * Math.PI * (from * Math.pow(to / from, progress)) / sr;
              out[start + i] += Math.sin(phase) * 0.2 * (spec.gain || 1) * Math.exp(-t * (spec.bend ? 12 : 9));
            }
          }
          if (spec.noise || !spec.pitched) {
            const seconds = spec.noise ? spec.noise.seconds : 0.1;
            const level = spec.noise ? spec.noise.gain : 0.35;
            // White noise through no filter: the file is a sketch of the kit, and
            // the honest thing about it is that the hats are brighter on screen.
            for (let i = 0; i < Math.floor(seconds * sr) && start + i < total; i++) {
              out[start + i] += (Math.random() * 2 - 1) * level * 0.22 * Math.exp(-(i / sr) * 28);
            }
          }
        });
      }
      // Twelve instruments in one column add up. The writer clips at full scale, so
      // a dense song would arrive as distortion; this turns the whole file down to
      // fit instead, which is the one thing a mixer does that clipping cannot.
      let peak = 0;
      for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(out[i]));
      if (peak > 0.95) {
        const trim = 0.95 / peak;
        for (let i = 0; i < total; i++) out[i] *= trim;
      }
      triggerFileDownload(encodeWavFromSamples(out, sr), 'waffle-song-maker.wav', 'audio/wav');
    });

    const randomBtn = gameBtn('🎲 Randomize', '', () => {
      // Random notes on random voices: a randomize that filled the grid on one
      // instrument would be a demo of the thing this grid stopped doing.
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          grid[r][c] = Math.random() < 0.11 ? INSTRUMENT_NAMES[Math.floor(Math.random() * INSTRUMENT_NAMES.length)] : null;
        }
      }
      for (let c = 0; c < cols; c++) {
        drums[0][c] = c % 4 === 0 || Math.random() < 0.18;   // kick on the beats
        drums[1][c] = c % 4 === 2;                            // snare on the backbeats
        drums[2][c] = c % 2 === 0;                            // hat on the eighths
        drums[3][c] = Math.random() < 0.1;                    // and a tom where it lands
      }
      paintGrid();
    });
    const clearBtn = gameBtn('Clear', '', () => {
      for (let r = 0; r < rows; r++) grid[r].fill(null);
      for (const d of drums) d.fill(false);
      paintGrid();
      paintRowNotes();
    });

    const sizeStat = statBox('Grid', `${rows} rows × ${cols} steps`);

    // A row on top is a higher note, so the top row's degree rises with it: the new
    // row takes the degree above the old top, and every row underneath keeps the
    // degree it had, which is the same thing as keeping its pitch. Nothing else needs
    // holding in step, because the instruments live on the notes rather than on the
    // rows — an empty row prepended leaves every note sounding as it did, on the
    // voice it was drawn with.
    const addRowBtn = gameBtn('+ Row', '', () => {
      grid.unshift(Array(cols).fill(null));
      rows += 1;
      topDegree += 1;
      buildGrid();
      sizeStat.set(`${rows} rows × ${cols} steps`);
    });

    // A row underneath is a lower note, and down is the direction this grid could not
    // grow before. While the top degree was derived from `rows`, the bottom row was
    // pinned to the root, so appending one raised every note already written by a
    // scale degree — growth that quietly rewrites the tune you made, which is exactly
    // why the only button here grew upward. With the degree held as state the top
    // stays where it is, everything written keeps its pitch, and the new bottom row is
    // the first degree below the root: `rowDegree` goes negative there, which is the
    // case the floored remainder in getRowMidi and the chip colour are written for.
    const addRowDownBtn = gameBtn('+ Row Below', '', () => {
      grid.push(Array(cols).fill(null));
      rows += 1;
      buildGrid();
      sizeStat.set(`${rows} rows × ${cols} steps`);
    });

    // Eight steps is a bar: this grid is eighth notes at whatever the tempo slider
    // says, and eight keeps the every-fourth-cell shading lined up with the beats
    // it was already marking. Growing by one step at a time would put the shading
    // out of phase with the bar line within four clicks.
    const addBarBtn = gameBtn('+ Bar', '', () => {
      for (const r of grid) for (let i = 0; i < 8; i++) r.push(null);
      for (const d of drums) for (let i = 0; i < 8; i++) d.push(false);
      cols += 8;
      buildGrid();
      sizeStat.set(`${rows} rows × ${cols} steps`);
    });

    /**
     * Writes the song out.
     *
     * One call site rather than one per button. It hangs on the mode's own element in
     * the bubble phase, so it runs after whichever handler just changed the state and
     * reads what the song is now — including from a control added to this mode later,
     * which a list of call sites would quietly miss. It skips while the sequencer is
     * playing, because the playhead moving is not progress and would write the same
     * song once per step for as long as it ran.
     */
    const keepSong = () => {
      if (playing) return;
      saveToolDeep(toolId, { song: { cols, rows, topDegree, bpm, scaleName, inst, key: audio.getKey(), grid, drums } });
    };

    // Its own wrapper rather than `stage` itself, because `stage` outlives the mode: a
    // listener on it would still be there in Kandinsky, saving a song nobody can see.
    const songRoot = gEl('div');
    for (const type of ['click', 'input', 'change']) songRoot.addEventListener(type, keepSong);

    songRoot.append(
      gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px' } }, playBtn, randomBtn, clearBtn, exportWavBtn),
      gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '8px', alignItems: 'center' } }, addRowBtn, addRowDownBtn, addBarBtn, sizeStat.el),
      gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '10px', marginTop: '8px', alignItems: 'center' } }, scaleTabs.el, instTabs.el, voiceAllBtn),
      bpmSlider.el,
      keyCtl.el,
      gridWrap
    );
    stage.replaceChildren(songRoot);
  };

  // --- Mode 2: Kandinsky (Draw shapes that become music!) ---
  const renderKandinsky = () => {
    stopLoops();
    const canvas = gEl('canvas', { width: 640, height: 320, style: { width: '100%', maxHeight: '320px', borderRadius: '16px', border: '3px solid #4f2f23', background: '#fffdf7', cursor: 'crosshair', touchAction: 'none' } });
    const ctx = canvas.getContext('2d');
    const shapes = [];
    let drawing = null;
    let color = '#e78167';
    let playing = false;
    let playX = 0;

    const redraw = () => {
      ctx.fillStyle = '#fffdf7';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (const s of shapes) {
        ctx.strokeStyle = s.color;
        ctx.fillStyle = s.color;
        ctx.lineWidth = 5;
        if (s.kind === 'circle') {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#4f2f23';
          ctx.lineWidth = 3;
          ctx.stroke();
        } else if (s.pts?.length > 1) {
          ctx.beginPath();
          ctx.moveTo(s.pts[0].x, s.pts[0].y);
          for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i].x, s.pts[i].y);
          ctx.stroke();
        }
      }
      if (playing) {
        ctx.strokeStyle = '#4f2f23';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(playX, 0);
        ctx.lineTo(playX, canvas.height);
        ctx.stroke();
      }
    };
    redraw();

    const getPos = e => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX ?? rect.left) - rect.left) * (canvas.width / Math.max(1, rect.width)),
        y: ((e.clientY ?? rect.top) - rect.top) * (canvas.height / Math.max(1, rect.height))
      };
    };

    canvas.addEventListener('pointerdown', e => {
      const p = getPos(e);
      drawing = { kind: 'line', color, pts: [p], startTime: Date.now() };
      shapes.push(drawing);
      const midi = Math.round(78 - (p.y / canvas.height) * 28);
      audio.playTone(midiToFreq(midi), { type: 'sine', duration: 0.2 });
    });
    canvas.addEventListener('pointermove', e => {
      if (!drawing) return;
      const p = getPos(e);
      drawing.pts.push(p);
      redraw();
    });
    canvas.addEventListener('pointerup', e => {
      if (!drawing) return;
      const p = getPos(e);
      const dist = Math.hypot(p.x - drawing.pts[0].x, p.y - drawing.pts[0].y);
      if (drawing.pts.length < 6 && dist < 18) {
        shapes.pop();
        shapes.push({ kind: 'circle', x: p.x, y: p.y, r: 18 + Math.random() * 14, color });
        audio.playDrum('kick');
      }
      drawing = null;
      redraw();
    });

    const playBtn = gameBtn('▶ Play Drawing', 'primary', () => {
      playing = !playing;
      playBtn.textContent = playing ? '⏹ Stop' : '▶ Play Drawing';
      if (!playing) { stopLoops(); redraw(); return; }
      playX = 0;
      const triggered = new Set();
      timer = setInterval(() => {
        playX += 8;
        if (playX >= canvas.width) { playX = 0; triggered.clear(); }
        shapes.forEach((s, idx) => {
          const sx = s.kind === 'circle' ? s.x : s.pts[0]?.x || 0;
          if (!triggered.has(idx) && Math.abs(sx - playX) < 10) {
            triggered.add(idx);
            if (s.kind === 'circle') audio.playDrum(s.y > 160 ? 'kick' : 'snare');
            else {
              const sy = s.pts[0]?.y || 160;
              audio.playTone(midiToFreq(Math.round(80 - (sy / canvas.height) * 30)), { type: 'triangle', duration: 0.3 });
            }
          }
        });
        redraw();
      }, 30);
    });

    const picker = gameColorPicker(color, c => { color = c; }, 'Brush Color');
    const clr = gameBtn('Clear Canvas', '', () => { shapes.length = 0; redraw(); });
    stage.replaceChildren(
      gEl('p', { class: 'tool-note', text: 'Draw squiggles for pitched melodies or tap anywhere for percussion circles — then hit Play!' }),
      gEl('div', { class: 'tool-row', style: { gap: '8px', flexWrap: 'wrap' } }, playBtn, clr),
      picker.el,
      canvas
    );
  };

  // --- Mode 3: Rhythm (4-Beat Drum Toy) ---
  const renderRhythm = () => {
    stopLoops();
    const tracks = ['kick', 'snare', 'hihat', 'clap'];
    const labels = ['🥁 Kick', '🪘 Snare', '✨ Hi-Hat', '👏 Clap'];
    const steps = 8;
    const pat = Array.from({ length: 4 }, (_, r) => Array.from({ length: steps }, (__, c) => (r === 0 && c % 4 === 0) || (r === 1 && c % 4 === 2) || (r === 2 && c % 2 === 1)));
    let cur = 0;
    let playing = false;
    const wrap = gEl('div', { style: { display: 'grid', gap: '8px', marginTop: '10px' } });
    const btns = [];

    const draw = () => {
      tracks.forEach((_, r) => {
        for (let c = 0; c < steps; c++) {
          const b = btns[r][c];
          b.style.background = pat[r][c] ? LAB_COLORS[r] : '#fff9ec';
          b.style.transform = playing && c === cur ? 'scale(1.1)' : 'scale(1)';
          b.style.boxShadow = playing && c === cur ? '0 0 0 2px #4f2f23' : 'none';
        }
      });
    };
    tracks.forEach((tr, r) => {
      btns[r] = [];
      const row = gEl('div', { style: { display: 'grid', gridTemplateColumns: '95px repeat(8, 1fr)', gap: '6px', alignItems: 'center' } },
        gEl('strong', { text: labels[r], style: { fontSize: '13px' } })
      );
      for (let c = 0; c < steps; c++) {
        const b = gEl('button', {
          type: 'button', class: 'gbtn', style: { height: '38px', borderRadius: '10px', border: '2.5px solid #4f2f23' },
          onClick: () => { pat[r][c] = !pat[r][c]; if (pat[r][c]) audio.playDrum(tr); draw(); }
        });
        btns[r][c] = b;
        row.append(b);
      }
      wrap.append(row);
    });
    draw();

    const playBtn = gameBtn('▶ Play Rhythm', 'primary', () => {
      playing = !playing;
      playBtn.textContent = playing ? '⏹ Stop' : '▶ Play Rhythm';
      if (!playing) { stopLoops(); draw(); return; }
      cur = 0;
      const stepFn = () => {
        tracks.forEach((tr, r) => { if (pat[r][cur]) audio.playDrum(tr); });
        draw();
        cur = (cur + 1) % steps;
      };
      stepFn();
      timer = setInterval(stepFn, 220);
    });
    const keyCtl = keyControl(audio);
    stage.replaceChildren(playBtn, keyCtl.el, wrap);
  };

  // --- Mode 4: Chords & Arpeggio ---
  const renderChords = () => {
    stopLoops();
    let qual = 'Major';
    const formulas = { Major: [0, 4, 7], Minor: [0, 3, 7], '7th': [0, 4, 7, 10], Maj7: [0, 4, 7, 11], Sus4: [0, 5, 7], Dim: [0, 3, 6] };
    /*
      The root is the lab's key, asked for each time rather than kept here.

      It used to be a `let root = 60` of its own, with a tab strip beside it
      labelled "Root Note" — so a lab set to A would open this mode in C, and the
      two controls would both look authoritative while disagreeing. Asking the
      engine means the chord is built on whatever key the rest of the lab is in,
      and the label below is right before anything is played rather than right
      only after the first strum.
    */
    const describe = () => {
      const root = audio.getKey();
      const notes = (formulas[qual] || [0, 4, 7]).map(iv => root + iv);
      return { notes, text: `${NOTE_NAMES[root % 12]} ${qual} (${notes.map(midiToName).join(' - ')})` };
    };
    const info = statBox('Active Chord', describe().text);

    const playChord = (arp = false) => {
      const { notes, text } = describe();
      info.set(text);
      notes.forEach((m, i) => audio.playTone(midiToFreq(m), { type: 'triangle', duration: 0.7, when: arp ? i * 0.11 : 0, gain: 0.18 }));
    };

    const rootTabs = keyControl(audio, () => playChord(false));
    const qualTabs = gameTabs(Object.keys(formulas), qual, v => { qual = v; playChord(false); }, 'Chord Quality');
    stage.replaceChildren(
      rootTabs.el,
      qualTabs.el,
      gEl('div', { class: 'tool-row', style: { gap: '8px', marginTop: '8px' } },
        gameBtn('🎹 Strum Chord', 'primary', () => playChord(false)),
        gameBtn('✨ Arpeggiate', '', () => playChord(true))
      ),
      info.el
    );
  };

  // --- Mode 5: Harmonic Spectrogram ---
  const renderSpectro = () => {
    stopLoops();
    const canvas = gEl('canvas', { width: 600, height: 220, style: { width: '100%', maxHeight: '220px', borderRadius: '14px', border: '3px solid #4f2f23', background: '#241814' } });
    const ctx = canvas.getContext('2d');
    const bars = Array.from({ length: 16 }, (_, i) => (i === 0 ? 1 : 0.45 / (i + 1)));
    // One octave under the lab's key, rounded onto the slider's 5 Hz step and kept
    // inside its range. It used to be a hardcoded 220 — A3 — which is a note the
    // rest of the lab has no opinion about, so the mode opened in a different key
    // from the one the tabs above it were showing. The slider still owns the value
    // from here; this is only where it starts.
    let baseFreq = Math.min(660, Math.max(110, Math.round(midiToFreq(audio.getKey() - 12) / 5) * 5));

    const drawBars = () => {
      ctx.fillStyle = '#241814';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const bw = canvas.width / bars.length;
      bars.forEach((v, i) => {
        const h = Math.max(8, v * (canvas.height - 28));
        ctx.fillStyle = LAB_COLORS[i % LAB_COLORS.length];
        ctx.fillRect(i * bw + 6, canvas.height - h - 10, bw - 12, h);
      });
    };
    drawBars();

    const playHarmonics = () => {
      bars.forEach((amp, i) => {
        if (amp > 0.04) audio.playTone(baseFreq * (i + 1), { type: 'sine', duration: 0.6, gain: amp * 0.16 });
      });
    };

    canvas.addEventListener('pointerdown', e => {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX ?? rect.left) - rect.left) / Math.max(1, rect.width);
      const y = ((e.clientY ?? rect.top) - rect.top) / Math.max(1, rect.height);
      const idx = Math.max(0, Math.min(bars.length - 1, Math.floor(x * bars.length)));
      bars[idx] = Math.max(0.02, Math.min(1, 1 - y));
      drawBars();
      playHarmonics();
    });

    const freqSlider = gameSlider({ label: 'Fundamental Pitch', min: 110, max: 660, step: 5, value: baseFreq, unit: ' Hz', onChange: v => { baseFreq = v; } });
    stage.replaceChildren(
      gEl('p', { class: 'tool-note', text: 'Click or drag harmonic bars to sculpt your own synthesizer timbre!' }),
      freqSlider.el,
      gameBtn('🔊 Play Additive Synth', 'primary', playHarmonics),
      canvas
    );
  };

  // --- Mode 6: The Bench (experimental, new in 1.3 TVBR 3) ---
  /**
   * A bench rather than a finished tool, and labelled that way on screen.
   *
   * The Song Maker is a drawing surface where every cell is a decision somebody
   * made. This is the other idea: a seeded composer that writes a tune through the
   * scale, and four sliders that change how it is *played* rather than what it
   * says — swing, humanise, an automatic bass, and a spectrum of the lab's own
   * output. It does not reuse the Song Maker's grid on purpose; the two are
   * answering different questions and a merged control panel would be worse at
   * both.
   */
  const renderBench = () => {
    stopLoops();
    const steps = 16;
    const rows = 14;
    let scaleName = bench.scale;
    let inst = bench.inst;
    // Applied on the way in, so loading a code that carries a key actually plays in
    // it: a rebuilt panel showing the new key while the engine kept the old one
    // would be the same lie in a new place.
    audio.setKey(bench.key);
    audio.setScale(bench.scale);
    let bpm = bench.bpm;
    let density = bench.density;
    let swing = bench.swing;
    let humanise = bench.humanise;
    let seed = bench.seed;
    let bassOn = bench.bass;
    let playing = false;
    let step = 0;
    let lastRow = Math.floor(rows / 2);

    const getRowMidi = r => {
      const scaleIntervals = SCALES[scaleName] || SCALES.Major;
      const idx = rows - 1 - r;
      const oct = Math.floor(idx / scaleIntervals.length);
      const deg = scaleIntervals[idx % scaleIntervals.length];
      // The engine's key, so the bench moves with the rest of the lab rather than
      // staying in C while everything else leaves.
      return audio.getKey() + oct * 12 + deg;
    };

    /**
     * mulberry32. The composer is seeded on purpose: a bench code hands somebody
     * the same tune, not a similar one.
     *
     * The state has to live in the closure and be *mutated* by each call. Written
     * the obvious-looking way — re-deriving it from the seed inside the returned
     * function — every call returns the same number, and a seed whose one number
     * falls under the rest threshold composes sixteen rests and plays silence.
     */
    const makeRng = seed0 => {
      let s = seed0 >>> 0;
      return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    /**
     * A tune, not a grid full of dice.
     *
     * The Randomize button on the Song Maker is uniform noise, which is why nobody
     * plays it twice. This walks the scale instead: mostly steps with a leap now
     * and then, rests that get more likely as the phrase fills so `density` means
     * something, a slow arch up in the first half and back down in the second, and
     * a last note on the tonic — because an ear reads degree zero as a full stop
     * and a phrase that ends anywhere else sounds like it was cut off.
     */
    const compose = () => {
      const rand = makeRng(seed);
      const want = Math.max(2, Math.round((density / 10) * steps * 0.85));
      const out = Array(steps).fill(null);
      let row = Math.floor(rows / 2);
      let dir = rand() < 0.5 ? 1 : -1;
      let placed = 0;
      for (let c = 0; c < steps; c++) {
        if (placed >= want || rand() < 0.16 + (placed / want) * 0.22) continue;
        // Momentum, not a coin per note. A melody runs in one direction for a
        // couple of steps and then turns; picking the direction afresh every time
        // is what made the first version of this oscillate between two adjacent
        // degrees, which is less a tune than two notes arguing.
        if (rand() < 0.3) dir = -dir;
        const leap = rand() < 0.18 ? (rand() < 0.6 ? 2 : 3) : 1;
        const arch = c < steps / 2 ? 1 : -1;
        const nudge = rand() < 0.25 ? arch : 0;
        let next = row + dir * leap + nudge;
        // Turn round at the top and bottom rather than grinding along the edge.
        if (next < 0 || next > rows - 1) {
          dir = -dir;
          next = Math.max(0, Math.min(rows - 1, row + dir * leap));
        }
        row = next;
        out[c] = row;
        lastRow = row;
        placed += 1;
      }
      if (placed) {
        // Land on the tonic, but on the *nearest* one: degree zero reads as a full
        // stop wherever it sits, and a phrase that leaps two octaves down to find
        // it sounds like it was cut off mid-sentence.
        const perOctave = (SCALES[scaleName] || SCALES.Major).length;
        const last = out[steps - 2] === null || out[steps - 2] === undefined ? lastRow : out[steps - 2];
        const tonics = [rows - 1, rows - 1 - perOctave, rows - 1 - 2 * perOctave].filter(r => r >= 0 && r < rows);
        out[steps - 1] = tonics.reduce((best, r) => (Math.abs(r - last) < Math.abs(best - last) ? r : best), tonics[0]);
      }
      // A bench that composes silence is a bug wearing a seed's clothes. With a
      // real walk this needs about one seed in ten thousand, and it is cheaper to
      // guarantee a phrase than to explain an empty strip.
      if (!placed) {
        out[0] = rows - 1;
        out[4] = Math.max(0, rows - 3);
        out[8] = rows - 1;
        out[steps - 1] = rows - 1;
      }
      return out;
    };

    let pattern = Array.isArray(bench.pattern) && bench.pattern.length === steps
      ? bench.pattern.slice()
      : compose();
    bench.pattern = pattern;

    const describe = () => {
      const notes = pattern.filter(r => r !== null).length;
      return notes + (notes === 1 ? ' note' : ' notes') + ' in ' + scaleName +
        ', seed ' + seed + ' · swing ' + swing + '% · humanise ' + humanise + '%' +
        (bassOn ? ' · auto bass on' : '');
    };

    const readout = gEl('p', { class: 'bench-readout', role: 'status' });

    const strip = gEl('div', {
      class: 'bench-strip', role: 'group',
      'aria-label': 'Generated steps. Tap a step to add or remove its note.'
    });
    const cells = [];
    for (let c = 0; c < steps; c++) {
      const b = gEl('button', {
        type: 'button', class: 'bench-cell',
        onClick: () => {
          if (pattern[c] === null) pattern[c] = lastRow;
          else { lastRow = pattern[c]; pattern[c] = null; }
          bench.pattern = pattern;
          paint();
        }
      });
      cells.push(b);
      strip.append(b);
    }

    const paint = () => {
      for (let c = 0; c < steps; c++) {
        const cell = cells[c];
        const row = pattern[c];
        const name = row === null ? '·' : midiToName(getRowMidi(row));
        cell.textContent = name;
        cell.style.background = row === null ? '#fffdf8' : LAB_COLORS[row % LAB_COLORS.length];
        cell.classList.toggle('is-live', playing && c === step);
        cell.setAttribute('aria-label', 'Step ' + (c + 1) + (row === null ? ', rest' : ', ' + name));
      }
      readout.textContent = describe();
    };

    // The spectrum of the lab's own output, through the bus in createAudioEngine.
    const scope = gEl('canvas', { class: 'bench-scope', width: 640, height: 110, 'aria-hidden': 'true' });
    const drawScope = () => {
      if (typeof requestAnimationFrame !== 'function') return;
      rafId = requestAnimationFrame(drawScope);
      const g = scope.getContext('2d');
      if (!g) return;
      g.fillStyle = '#241814';
      g.fillRect(0, 0, scope.width, scope.height);
      const an = audio.getAnalyser ? audio.getAnalyser() : null;
      if (!an || typeof an.getByteFrequencyData !== 'function') {
        g.fillStyle = '#6b5a4d';
        g.fillRect(0, scope.height / 2, scope.width, 2);
        return;
      }
      const bins = new Uint8Array(an.frequencyBinCount);
      an.getByteFrequencyData(bins);
      const bw = scope.width / bins.length;
      for (let i = 0; i < bins.length; i++) {
        const h = Math.max(2, (bins[i] / 255) * (scope.height - 8));
        g.fillStyle = LAB_COLORS[i % LAB_COLORS.length];
        g.fillRect(i * bw, scope.height - h, Math.max(1, bw - 1), h);
      }
    };

    const tick = () => {
      const eighth = 60 / bpm / 2;
      // Swing pushes every other step late by a percentage of one step: the thing
      // a metronome-locked grid cannot do, and the reason the same notes stop
      // sounding like a typewriter somewhere around 25%.
      let when = step % 2 === 1 ? eighth * (swing / 100) : 0;
      let vel = 1;
      if (humanise > 0) {
        // Deliberately unseeded. This is the difference between two performances
        // of the same tune, so it must not repeat; the seed owns the notes.
        when = Math.max(0, when + (Math.random() - 0.5) * 2 * (humanise / 100) * eighth * 0.4);
        vel = 1 + (Math.random() - 0.5) * 2 * (humanise / 100) * 0.5;
      }
      const row = pattern[step];
      if (row !== null) {
        audio.playVoice(inst, midiToFreq(getRowMidi(row)), { duration: eighth * 0.95, gain: 0.17 * vel, when });
      }
      if (bassOn && (step === 0 || step === 8)) {
        // On the two steps a 16-bar phrase turns on, an octave under the tonic —
        // and the Bass voice halves the note it is given, which puts it two
        // octaves down where this bass has always been.
        audio.playVoice('Bass', midiToFreq(getRowMidi(rows - 1) - 12), { duration: eighth * 1.7, gain: 0.19, when });
      }
      paint();
      step = (step + 1) % steps;
    };

    const playBtn = gameBtn('▶ Play Bench', 'primary', () => {
      playing = !playing;
      playBtn.textContent = playing ? '⏹ Stop' : '▶ Play Bench';
      if (playing) {
        step = 0;
        audio.ensure();
        tick();
        timer = setInterval(tick, (60 / bpm / 2) * 1000);
        drawScope();
      } else {
        stopLoops();
        paint();
        const g = scope.getContext('2d');
        if (g) { g.fillStyle = '#241814'; g.fillRect(0, 0, scope.width, scope.height); }
      }
    });

    const composeBtn = gameBtn('🎼 Compose', '', () => {
      pattern = compose();
      bench.pattern = pattern;
      paint();
    });
    const newSeedBtn = gameBtn('🎲 New seed', '', () => {
      seed = Math.floor(Math.random() * 100000);
      bench.seed = seed;
      pattern = compose();
      bench.pattern = pattern;
      paint();
    });

    /** The whole bench as one short line, so a tune travels without a file. The
     *  melody is not in it — the seed is, and the seed regenerates it exactly. */
    // The key rides along as a tenth part. Codes written before there was a key
    // have nine, and both lengths load, so a tune somebody saved last month still
    // comes back — in C, which is where it was written.
    const benchCode = () => ['WL1', scaleName, inst, String(bpm), String(density),
      String(swing), String(humanise), String(seed), bassOn ? '1' : '0',
      String(audio.getKey() - 60)].join('.');
    const copyBtn = gameBtn('⧉ Copy bench code', '', async () => {
      const code = benchCode();
      try {
        await copyToClipboard(code);
        readout.textContent = 'Copied: ' + code;
      } catch {
        readout.textContent = 'Copy was blocked — here it is: ' + code;
      }
    });

    const clampInt = (v, lo, hi, fall) => {
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fall;
    };
    const codeInput = gEl('input', {
      type: 'text', class: 'bench-code-input', placeholder: 'Paste a bench code (WL1.…)',
      'aria-label': 'Bench code to load', spellcheck: false
    });
    const loadBtn = gameBtn('Load code', '', () => {
      const parts = String(codeInput.value || '').trim().split('.');
      const bad = () => { readout.textContent = 'That is not a bench code. One looks like ' + benchCode(); };
      if ((parts.length !== 9 && parts.length !== 10) || parts[0] !== 'WL1' || !(parts[1] in SCALES)) return bad();
      bench.scale = parts[1];
      // Older codes carried an oscillator type where a voice name now goes. Rather
      // than refusing a code that is otherwise fine, one of those falls back to the
      // first instrument, and says nothing misleading about it.
      bench.inst = INSTRUMENTS[parts[2]] ? parts[2] : INSTRUMENT_NAMES[0];
      bench.bpm = clampInt(parts[3], 40, 240, bpm);
      bench.density = clampInt(parts[4], 1, 10, density);
      bench.swing = clampInt(parts[5], 0, 60, swing);
      bench.humanise = clampInt(parts[6], 0, 40, humanise);
      bench.seed = clampInt(parts[7], 0, 2147483647, seed);
      bench.bass = parts[8] === '1';
      // Nine parts means the code predates the key, and a code that does not say is
      // read as the key it was written in rather than the one on screen.
      bench.key = parts.length === 10 ? 60 + clampInt(parts[9], 0, 11, 0) : DEFAULT_KEY;
      bench.pattern = null;
      // Rebuild rather than poke values into live controls: every slider, tab and
      // toggle would otherwise be showing the previous setup while playing the new
      // one, which is the same class of lie this release is about.
      renderBench();
    });

    const scaleTabs = gameTabs(['Major', 'Pentatonic', 'Minor', 'Blues', 'Chromatic'], scaleName, v => {
      scaleName = v; bench.scale = v; audio.setScale(v); paint();
    }, 'Scale');
    // The shared control, with the bench's one extra need handed to its onChange:
    // the key goes into the code the bench exports, so the bench has to hear about
    // the change as well as the engine. It used to build its own twelve buttons for
    // that, which is how a surface comes to have a key control that looks like every
    // other one and behaves slightly differently.
    const keyCtl = keyControl(audio, next => { bench.key = next; paint(); });
    const instTabs = gameTabs(INSTRUMENT_NAMES.map(name => [name, name]), inst, v => {
      inst = v; bench.inst = v;
    }, 'Voice');
    const bassToggle = gameToggle('Auto bass', bassOn, v => { bassOn = v; bench.bass = v; paint(); });

    const bpmSlider = gameSlider({
      label: 'Tempo', min: 40, max: 200, step: 2, value: bpm, unit: ' BPM',
      onChange: v => {
        bpm = v; bench.bpm = v;
        if (playing) { clearInterval(timer); timer = setInterval(tick, (60 / bpm / 2) * 1000); }
      }
    });
    const densitySlider = gameSlider({
      label: 'Density', min: 1, max: 10, step: 1, value: density, unit: '/10',
      onChange: v => { density = v; bench.density = v; }
    });
    const swingSlider = gameSlider({
      label: 'Swing', min: 0, max: 60, step: 2, value: swing, unit: '%',
      onChange: v => { swing = v; bench.swing = v; paint(); }
    });
    const humaniseSlider = gameSlider({
      label: 'Humanise', min: 0, max: 40, step: 2, value: humanise, unit: '%',
      onChange: v => { humanise = v; bench.humanise = v; paint(); }
    });

    stage.replaceChildren(
      gEl('div', { class: 'bench-banner' },
        gEl('span', { class: 'bench-badge', text: '🧪 EXPERIMENTAL' }),
        gEl('p', {
          class: 'tool-note',
          text: 'A bench, not a finished tool: a seeded composer, swing and humanise on the timing, an automatic bass, and a spectrum of what the lab is actually playing. New, and likely to change. Everything runs on this device and nothing is uploaded.'
        })
      ),
      gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px' } }, playBtn, composeBtn, newSeedBtn, copyBtn),
      gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '10px', marginTop: '8px' } }, scaleTabs.el, keyCtl.el, instTabs.el, bassToggle.el),
      bpmSlider.el,
      densitySlider.el,
      swingSlider.el,
      humaniseSlider.el,
      readout,
      strip,
      scope,
      gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginTop: '10px' } }, codeInput, loadBtn)
    );
    paint();
  };

  const modeTabs = gameTabs([
    ['song', '🎼 Song Maker'],
    ['kandinsky', '🎨 Kandinsky'],
    ['rhythm', '🥁 Rhythm'],
    ['chords', '🎹 Chords'],
    ['spectro', '🌈 Harmonics'],
    ['bench', '🧪 Experimental']
  ], mode, v => {
    mode = v;
    if (v === 'song') renderSongMaker();
    else if (v === 'kandinsky') renderKandinsky();
    else if (v === 'rhythm') renderRhythm();
    else if (v === 'chords') renderChords();
    else if (v === 'bench') renderBench();
    else renderSpectro();
  }, 'Waffle Music Lab Mode');

  panel.append(modeTabs.el, stage);
  root.replaceChildren(panel);
  renderSongMaker();

  return () => { stopLoops(); audio.close(); };
}

// 2. 808 Beat Maker
function mountBeatSequencer(root) {
  const audio = createAudioEngine();
  /*
    Ten tracks, and the labels come from the kit.

    It had six, and each label was typed out again here after already being in the
    engine's table, which is how a row comes to say Snare and play Clap. Reading the
    name from the kit means the row cannot disagree with the drum in it, and adding
    a drum to the table is the only step needed to offer it.
  */
  const tracks = ['kick', 'snare', 'clap', 'hihat', 'openhat', 'bass', 'tomLow', 'tomHigh', 'rim', 'shaker']
    .map(id => [id, DRUMS[id].name]);
  const steps = 16;
  const grid = Array.from({ length: tracks.length }, () => Array(steps).fill(false));
  const loadPreset = name => {
    grid.forEach(r => r.fill(false));
    // Row numbers rather than names, because a preset is a rhythm and the rows are
    // the tracks above in order: 0 kick, 1 snare, 2 clap, 3 closed hat, 4 open hat,
    // 5 808 bass, 6 low tom, 7 high tom, 8 rim, 9 shaker.
    if (name === 'Hip-Hop') {
      [0, 3, 8, 10].forEach(i => { grid[0][i] = true; grid[5][i] = true; });
      [4, 12].forEach(i => { grid[1][i] = true; grid[2][i] = true; });
      for (let i = 0; i < 16; i += 2) grid[3][i] = true;
      [7, 15].forEach(i => { grid[8][i] = true; });
    } else if (name === 'House') {
      [0, 4, 8, 12].forEach(i => { grid[0][i] = true; });
      [4, 12].forEach(i => { grid[2][i] = true; });
      [2, 6, 10, 14].forEach(i => { grid[4][i] = true; });
      [1, 5, 9, 13].forEach(i => { grid[5][i] = true; });
      for (let i = 0; i < 16; i += 4) grid[9][i] = true;
    } else {
      [0, 6, 10].forEach(i => { grid[0][i] = true; });
      [4, 12].forEach(i => { grid[1][i] = true; });
      [0, 2, 4, 6, 8, 10, 12, 14].forEach(i => { grid[3][i] = true; });
      for (let i = 2; i < 16; i += 4) grid[9][i] = true;
      [14].forEach(i => { grid[7][i] = true; });
    }
  };
  loadPreset('Hip-Hop');

  let bpm = 110;
  let playing = false;
  let step = 0;
  let timer = null;
  const cellBtns = [];
  const table = gEl('div', { style: { display: 'grid', gap: '6px', overflowX: 'auto', marginTop: '10px' } });

  const paint = () => {
    tracks.forEach((_, r) => {
      for (let c = 0; c < steps; c++) {
        const b = cellBtns[r][c];
        b.style.background = grid[r][c] ? LAB_COLORS[r % LAB_COLORS.length] : (c % 4 === 0 ? '#f4e6cf' : '#fff9ec');
        b.style.boxShadow = playing && c === step ? '0 0 0 2px #4f2f23' : 'none';
      }
    });
  };

  tracks.forEach(([id, label], r) => {
    cellBtns[r] = [];
    const row = gEl('div', { style: { display: 'grid', gridTemplateColumns: '94px repeat(16, minmax(22px, 1fr))', gap: '4px', alignItems: 'center', minWidth: '520px' } },
      gEl('span', { text: label, style: { fontWeight: '700', fontSize: '12px' } })
    );
    for (let c = 0; c < steps; c++) {
      const b = gEl('button', {
        type: 'button', class: 'gbtn', style: { height: '28px', minHeight: '28px', padding: '0', borderRadius: '7px', border: '2px solid #4f2f23' },
        onClick: () => { grid[r][c] = !grid[r][c]; if (grid[r][c]) audio.playDrum(id); paint(); }
      });
      cellBtns[r][c] = b;
      row.append(b);
    }
    table.append(row);
  });
  paint();

  const playBtn = gameBtn('▶ Play Beat', 'primary', () => {
    playing = !playing;
    playBtn.textContent = playing ? '⏹ Stop' : '▶ Play Beat';
    if (!playing) { clearInterval(timer); timer = null; paint(); return; }
    step = 0;
    const tick = () => {
      tracks.forEach(([id], r) => { if (grid[r][step]) audio.playDrum(id); });
      paint();
      step = (step + 1) % steps;
    };
    tick();
    timer = setInterval(tick, (60 / bpm / 4) * 1000);
  });

  const presetTabs = gameTabs(['Hip-Hop', 'House', 'Lo-Fi'], 'Hip-Hop', v => { loadPreset(v); paint(); }, 'Kit Preset');
  const bpmS = gameSlider({ label: 'BPM', min: 65, max: 170, step: 1, value: bpm, unit: ' BPM', onChange: v => { bpm = v; if (playing) { clearInterval(timer); timer = setInterval(() => { tracks.forEach(([id], r) => { if (grid[r][step]) audio.playDrum(id); }); paint(); step = (step + 1) % steps; }, (60 / bpm / 4) * 1000); } } });

  // A separate utility with its own engine, so its own pitch: six drum tracks
  // that all move together, which is the whole point of it living on the engine
  // rather than being threaded through each track's call.
  const keyS = keyControl(audio);

  const panel = gEl('div', { class: 'game-panel' },
    gEl('div', { class: 'tool-row', style: { gap: '8px', flexWrap: 'wrap' } }, playBtn, gameBtn('Clear', '', () => { grid.forEach(r => r.fill(false)); paint(); })),
    presetTabs.el,
    bpmS.el,
    keyS.el,
    table
  );
  root.replaceChildren(panel);
  return () => { if (timer) clearInterval(timer); audio.close(); };
}

// 3. Chord Progression Builder
function mountChordProgression(root) {
  const audio = createAudioEngine();
  /*
    No `keyIdx` of its own.

    This tool had a tab strip labelled "Key" that wrote to a local variable while
    the engine beside it kept a key nobody ever told it about. The two agreed only
    because both happened to start at C, which is the least reliable reason for two
    things to agree: the first edit to either default would have put the pad labels
    and the sound in different keys, and nothing here would have noticed.
  */
  let style = 'Pop (I–V–vi–IV)';
  const styles = {
    'Pop (I–V–vi–IV)': [0, 7, 9, 5],
    'Jazz (ii–V–I–vi)': [2, 7, 0, 9],
    'Lo-Fi (IV–V–iii–vi)': [5, 7, 4, 9],
    'Epic (vi–IV–I–V)': [9, 5, 0, 7]
  };
  const padsWrap = gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '10px' } });
  let timer = null;

  const chordNotes = semi => {
    const minorish = [2, 4, 9].includes(semi);
    const rootMidi = audio.getKey() + semi;
    return minorish ? [rootMidi, rootMidi + 3, rootMidi + 7, rootMidi + 10] : [rootMidi, rootMidi + 4, rootMidi + 7];
  };

  const renderPads = () => {
    padsWrap.replaceChildren();
    const prog = styles[style] || styles['Pop (I–V–vi–IV)'];
    prog.forEach((semi, idx) => {
      const notes = chordNotes(semi);
      const name = `${NOTE_NAMES[(audio.getKey() - 60 + semi) % 12]}${[2, 4, 9].includes(semi) ? 'm' : ''}`;
      padsWrap.append(gameBtn(`${idx + 1}. ${name} (${notes.map(midiToName).join(' ')})`, 'chip', () => {
        notes.forEach((m, i) => audio.playTone(midiToFreq(m), { type: 'triangle', duration: 0.75, when: i * 0.04, gain: 0.16 }));
      }));
    });
  };

  const playLoop = gameBtn('▶ Play Progression', 'primary', () => {
    if (timer) { clearInterval(timer); timer = null; playLoop.textContent = '▶ Play Progression'; return; }
    playLoop.textContent = '⏹ Stop Loop';
    let idx = 0;
    const prog = styles[style];
    const stepFn = () => {
      const notes = chordNotes(prog[idx]);
      notes.forEach((m, i) => audio.playTone(midiToFreq(m), { type: 'triangle', duration: 0.85, when: i * 0.03, gain: 0.15 }));
      idx = (idx + 1) % prog.length;
    };
    stepFn();
    timer = setInterval(stepFn, 950);
  });

  renderPads();
  const panel = gEl('div', { class: 'game-panel' },
    keyControl(audio, () => renderPads()).el,
    gameTabs(Object.keys(styles), style, v => { style = v; renderPads(); }, 'Progression Formula').el,
    gEl('div', { class: 'tool-row', style: { marginTop: '8px' } }, playLoop),
    padsWrap
  );
  root.replaceChildren(panel);
  return () => { if (timer) clearInterval(timer); audio.close(); };
}

// 4. 2-Octave Poly Synth
function mountPianoSynth(root) {
  const audio = createAudioEngine();
  let wave = 'triangle';
  let decay = 0.45;
  let octave = 4;
  const lastNote = statBox('Last Played', 'Tap any key or press A–L');
  const keysWrap = gEl('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '10px' } });

  const buildKeys = () => {
    keysWrap.replaceChildren();
    const startMidi = (octave + 1) * 12;
    for (let i = 0; i < 25; i++) {
      const midi = startMidi + i;
      const name = midiToName(midi);
      const isSharp = name.includes('#');
      keysWrap.append(gEl('button', {
        type: 'button',
        class: 'gbtn',
        text: name,
        style: {
          minWidth: isSharp ? '36px' : '42px',
          height: isSharp ? '76px' : '104px',
          background: isSharp ? '#4f2f23' : '#fff9ec',
          color: isSharp ? '#fff9ec' : '#4f2f23',
          fontSize: '11px',
          padding: '6px 4px',
          alignSelf: 'flex-start'
        },
        onClick: () => {
          lastNote.set(`${name} (${midiToFreq(midi).toFixed(1)} Hz)`);
          audio.playTone(midiToFreq(midi), { type: wave, duration: decay, gain: 0.2 });
        }
      }));
    }
  };
  buildKeys();

  const keyMap = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14 };
  const onKey = e => {
    const semi = keyMap[e.key?.toLowerCase()];
    if (semi !== undefined && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
      const midi = (octave + 1) * 12 + semi;
      lastNote.set(`${midiToName(midi)} (${midiToFreq(midi).toFixed(1)} Hz)`);
      audio.playTone(midiToFreq(midi), { type: wave, duration: decay, gain: 0.2 });
    }
  };
  window.addEventListener?.('keydown', onKey);

  const panel = gEl('div', { class: 'game-panel' },
    gameTabs([['sine', 'Sine'], ['triangle', 'Triangle'], ['sawtooth', 'Saw'], ['square', 'Square']], wave, v => { wave = v; }, 'Oscillator').el,
    gameTabs([['3', 'Oct 3'], ['4', 'Oct 4'], ['5', 'Oct 5']], String(octave), v => { octave = Number(v); buildKeys(); }, 'Octave').el,
    gameSlider({ label: 'Release Tail', min: 0.1, max: 1.5, step: 0.05, value: decay, unit: 's', onChange: v => { decay = v; } }).el,
    lastNote.el,
    keysWrap
  );
  root.replaceChildren(panel);
  return () => { window.removeEventListener?.('keydown', onKey); audio.close(); };
}

// 5. Tap Tempo & Metronome
function mountMetronomePro(root) {
  const audio = createAudioEngine();
  let bpm = 120;
  let beats = 4;
  let running = false;
  let curBeat = 0;
  let timer = null;
  let taps = [];

  const bpmStat = statBox('Tempo', `${bpm} BPM`);
  const dotsWrap = gEl('div', { class: 'tool-row', style: { gap: '8px', margin: '10px 0' } });
  const renderDots = () => {
    dotsWrap.replaceChildren();
    for (let i = 0; i < beats; i++) {
      const active = running && i === curBeat;
      dotsWrap.append(gEl('div', {
        text: String(i + 1),
        style: {
          width: '38px', height: '38px', borderRadius: '999px', display: 'grid', placeItems: 'center',
          fontWeight: '700', border: '3px solid #4f2f23',
          background: active ? (i === 0 ? '#e78167' : '#ffe17d') : '#fff9ec'
        }
      }));
    }
  };
  renderDots();

  const restartTimer = () => {
    if (timer) clearInterval(timer);
    if (!running) return;
    const stepFn = () => {
      audio.playTone(curBeat === 0 ? 1050 : 740, { type: 'sine', duration: 0.06, gain: curBeat === 0 ? 0.3 : 0.18 });
      renderDots();
      curBeat = (curBeat + 1) % beats;
    };
    stepFn();
    timer = setInterval(stepFn, (60 / bpm) * 1000);
  };

  const toggleBtn = gameBtn('▶ Start Click', 'primary', () => {
    running = !running;
    toggleBtn.textContent = running ? '⏹ Stop Click' : '▶ Start Click';
    curBeat = 0;
    if (running) restartTimer();
    else { clearInterval(timer); timer = null; renderDots(); }
  });

  const bpmSlider = gameSlider({
    label: 'BPM', min: 30, max: 240, step: 1, value: bpm, unit: ' BPM',
    onChange: v => { bpm = v; bpmStat.set(`${bpm} BPM`); if (running) restartTimer(); }
  });

  const tapBtn = gameBtn('👆 Tap Tempo', '', () => {
    const now = Date.now();
    taps = taps.filter(t => now - t < 2500);
    taps.push(now);
    if (taps.length >= 2) {
      const diffs = taps.slice(1).map((t, i) => t - taps[i]);
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      bpm = Math.max(30, Math.min(240, Math.round(60000 / avg)));
      bpmSlider.value = bpm;
      bpmStat.set(`${bpm} BPM`);
      if (running) restartTimer();
    }
  });

  const panel = gEl('div', { class: 'game-panel' },
    gEl('div', { class: 'tool-row', style: { gap: '8px' } }, toggleBtn, tapBtn),
    gameTabs([['2', '2/4'], ['3', '3/4'], ['4', '4/4'], ['5', '5/4'], ['6', '6/8']], '4', v => { beats = Number(v); curBeat = 0; renderDots(); }, 'Time Signature').el,
    bpmSlider.el,
    bpmStat.el,
    dotsWrap
  );
  root.replaceChildren(panel);
  return () => { if (timer) clearInterval(timer); audio.close(); };
}

// 6. Chromatic Tuner & Reference
function mountGuitarTuner(root) {
  const audio = createAudioEngine();
  const tunings = {
    'Guitar Standard': [['E2', 82.41], ['A2', 110], ['D3', 146.83], ['G3', 196], ['B3', 246.94], ['E4', 329.63]],
    'Drop D': [['D2', 73.42], ['A2', 110], ['D3', 146.83], ['G3', 196], ['B3', 246.94], ['E4', 329.63]],
    'Ukulele (GCEA)': [['G4', 392], ['C4', 261.63], ['E4', 329.63], ['A4', 440]],
    'Bass 4-String': [['E1', 41.2], ['A1', 55], ['D2', 73.42], ['G2', 98]]
  };
  let tuning = 'Guitar Standard';
  let micStream = null;
  let rafId = null;
  const noteStat = statBox('Detected Pitch', 'Tap a string or start Mic Tuner');
  const stringsRow = gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '8px' } });

  const renderStrings = () => {
    stringsRow.replaceChildren();
    (tunings[tuning] || []).forEach(([n, hz]) => {
      stringsRow.append(gameBtn(`🔊 ${n} (${hz} Hz)`, 'chip', () => {
        noteStat.set(`Reference: ${n} (${hz} Hz)`);
        audio.playTone(hz, { type: 'triangle', duration: 1.3, gain: 0.24 });
      }));
    });
  };
  renderStrings();

  const autoCorrelate = (buf, sr) => {
    let rms = 0;
    for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
    if (Math.sqrt(rms / buf.length) < 0.015) return -1;
    let bestOff = -1, bestCorr = 0;
    const minOff = Math.floor(sr / 1000), maxOff = Math.floor(sr / 65);
    for (let off = minOff; off <= maxOff; off++) {
      let corr = 0;
      for (let i = 0; i < buf.length - off; i++) corr += buf[i] * buf[i + off];
      if (corr > bestCorr) { bestCorr = corr; bestOff = off; }
    }
    return bestOff > 0 ? sr / bestOff : -1;
  };

  const micBtn = gameBtn('🎙 Start Mic Tuner', 'primary', async () => {
    if (micStream) {
      micStream.getTracks().forEach(t => t.stop());
      micStream = null;
      if (rafId) cancelAnimationFrame(rafId);
      micBtn.textContent = '🎙 Start Mic Tuner';
      return;
    }
    try {
      const c = audio.ensure();
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const src = c.createMediaStreamSource(micStream);
      const analyser = c.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      micBtn.textContent = '⏹ Stop Mic';
      const loop = () => {
        if (!micStream) return;
        analyser.getFloatTimeDomainData(buf);
        const hz = autoCorrelate(buf, c.sampleRate);
        if (hz > 0) {
          const midi = Math.round(69 + 12 * Math.log2(hz / 440));
          const target = midiToFreq(midi);
          const cents = Math.round(1200 * Math.log2(hz / target));
          noteStat.set(`${midiToName(midi)} · ${hz.toFixed(1)} Hz (${cents >= 0 ? '+' : ''}${cents} cents)`);
        }
        rafId = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      noteStat.set('Microphone unavailable — use reference string tones above!');
    }
  });

  const panel = gEl('div', { class: 'game-panel' },
    gameTabs(Object.keys(tunings), tuning, v => { tuning = v; renderStrings(); }, 'Instrument Tuning').el,
    stringsRow,
    gEl('div', { class: 'tool-row', style: { marginTop: '10px' } }, micBtn),
    noteStat.el
  );
  root.replaceChildren(panel);
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (micStream) micStream.getTracks().forEach(t => t.stop());
    audio.close();
  };
}

// 7. Circle of Fifths
function mountCircleOfFifths(root) {
  const audio = createAudioEngine();
  const fifths = [
    ['C', 'Am', '0♯/♭', 60], ['G', 'Em', '1♯', 67], ['D', 'Bm', '2♯', 62],
    ['A', 'F#m', '3♯', 69], ['E', 'C#m', '4♯', 64], ['B', 'G#m', '5♯', 71],
    ['F#', 'D#m', '6♯', 66], ['Db', 'Bbm', '5♭', 61], ['Ab', 'Fm', '4♭', 68],
    ['Eb', 'Cm', '3♭', 63], ['Bb', 'Gm', '2♭', 70], ['F', 'Dm', '1♭', 65]
  ];
  const keyInfo = statBox('Selected Key', 'C Major / A Minor (0♯/♭)');
  const row = gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '8px' } });
  fifths.forEach(([maj, min, sig, midi]) => {
    row.append(gameBtn(`${maj} (${min})`, 'chip', () => {
      keyInfo.set(`${maj} Major / ${min} · Key Signature: ${sig}`);
      [0, 4, 7].forEach((iv, i) => audio.playTone(midiToFreq(midi + iv), { type: 'triangle', duration: 0.7, when: i * 0.05 }));
    }));
  });
  const panel = gEl('div', { class: 'game-panel' },
    gEl('p', { class: 'tool-note', text: 'Tap any key on the Circle of Fifths to hear its Major triad and view its relative minor & key signature.' }),
    keyInfo.el,
    row
  );
  root.replaceChildren(panel);
  return () => audio.close();
}

// 8. Scale & Mode Finder
function mountScaleFinder(root) {
  const audio = createAudioEngine();
  let rootIdx = 0;
  let scale = 'Major';
  const notesBox = statBox('Scale Notes', 'C – D – E – F – G – A – B');
  const keysRow = gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '6px', marginTop: '8px' } });

  const refresh = () => {
    const ivs = SCALES[scale] || SCALES.Major;
    const names = ivs.map(iv => NOTE_NAMES[(rootIdx + iv) % 12]);
    notesBox.set(names.join(' – '));
    keysRow.replaceChildren();
    ivs.forEach(iv => {
      const m = 60 + rootIdx + iv;
      keysRow.append(gameBtn(midiToName(m), 'chip', () => audio.playTone(midiToFreq(m), { type: 'triangle', duration: 0.4 })));
    });
  };
  refresh();

  const panel = gEl('div', { class: 'game-panel' },
    gameTabs(NOTE_NAMES.map((n, i) => [String(i), n]), '0', v => { rootIdx = Number(v); refresh(); }, 'Root').el,
    gameTabs(Object.keys(SCALES), scale, v => { scale = v; refresh(); }, 'Mode / Scale').el,
    gameBtn('▶ Play Ascending Scale', 'primary', () => {
      const ivs = SCALES[scale] || SCALES.Major;
      [...ivs, 12].forEach((iv, idx) => audio.playTone(midiToFreq(60 + rootIdx + iv), { type: 'triangle', duration: 0.25, when: idx * 0.16 }));
    }),
    notesBox.el,
    keysRow
  );
  root.replaceChildren(panel);
  return () => audio.close();
}

// 9. Waveform & Spectrum Lab
function mountAudioVisualizer(root) {
  const audio = createAudioEngine();
  let mode = 'bars';
  let rafId = null;
  let phase = 0;
  let audioEl = null;
  let analyser = null;
  const canvas = gEl('canvas', { width: 640, height: 240, style: { width: '100%', maxHeight: '240px', borderRadius: '14px', border: '3px solid #4f2f23', background: '#261814', marginTop: '10px' } });
  const ctx = canvas.getContext('2d');
  const bins = new Uint8Array(64);

  const draw = () => {
    ctx.fillStyle = '#261814';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (analyser) {
      analyser.getByteFrequencyData(bins);
    } else {
      phase += 0.06;
      for (let i = 0; i < bins.length; i++) {
        bins[i] = Math.round(90 + 80 * Math.sin(phase + i * 0.35) * Math.cos(phase * 0.5 + i * 0.1));
      }
    }
    if (mode === 'bars') {
      const bw = canvas.width / bins.length;
      for (let i = 0; i < bins.length; i++) {
        const h = (bins[i] / 255) * (canvas.height - 20);
        ctx.fillStyle = LAB_COLORS[i % LAB_COLORS.length];
        ctx.fillRect(i * bw + 1, canvas.height - h, bw - 2, h);
      }
    } else if (mode === 'mirror') {
      const bw = canvas.width / bins.length;
      const mid = canvas.height / 2;
      for (let i = 0; i < bins.length; i++) {
        const h = (bins[i] / 255) * (mid - 12);
        ctx.fillStyle = LAB_COLORS[i % LAB_COLORS.length];
        ctx.fillRect(i * bw + 1, mid - h, bw - 2, h * 2);
      }
    } else {
      const cx = canvas.width / 2, cy = canvas.height / 2;
      for (let i = 0; i < bins.length; i++) {
        const ang = (i / bins.length) * Math.PI * 2;
        const r = 34 + (bins[i] / 255) * 76;
        ctx.strokeStyle = LAB_COLORS[i % LAB_COLORS.length];
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 30, cy + Math.sin(ang) * 30);
        ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
        ctx.stroke();
      }
    }
    rafId = requestAnimationFrame(draw);
  };
  draw();

  const filePill = gameFilePill('Load Audio (.mp3/.wav/.ogg)', 'audio/*', false, async files => {
    const file = files?.[0];
    if (!file) return;
    const c = audio.ensure();
    if (!c) return;
    if (audioEl) { audioEl.pause(); audioEl = null; }
    audioEl = new Audio(URL.createObjectURL(file));
    audioEl.crossOrigin = 'anonymous';
    const src = c.createMediaElementSource(audioEl);
    analyser = c.createAnalyser();
    analyser.fftSize = 128;
    src.connect(analyser);
    analyser.connect(c.destination);
    audioEl.play().catch(() => {});
  });

  const panel = gEl('div', { class: 'game-panel' },
    gameTabs([['bars', 'Spectrum Bars'], ['mirror', 'Mirror Wave'], ['radial', 'Radial Burst']], mode, v => { mode = v; }, 'Visualizer Style').el,
    gEl('div', { class: 'tool-row', style: { gap: '8px', marginTop: '8px' } }, filePill.el, gameBtn('⏸ Pause/Play', '', () => { if (audioEl) audioEl.paused ? audioEl.play() : audioEl.pause(); })),
    canvas
  );
  root.replaceChildren(panel);
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (audioEl) audioEl.pause();
    audio.close();
  };
}

// 10. 8-Bit SFX Maker
function mountSfxCreator(root) {
  const audio = createAudioEngine();
  let startHz = 520;
  let endHz = 960;
  let dur = 0.25;
  let wave = 'square';

  const presets = {
    Coin: [987, 1318, 0.22, 'square'],
    Jump: [220, 680, 0.24, 'square'],
    Laser: [1100, 140, 0.2, 'sawtooth'],
    Powerup: [330, 1180, 0.45, 'triangle']
  };
  const s1 = gameSlider({ label: 'Start Pitch', min: 60, max: 1800, step: 10, value: startHz, unit: ' Hz', onChange: v => { startHz = v; } });
  const s2 = gameSlider({ label: 'End Pitch', min: 60, max: 1800, step: 10, value: endHz, unit: ' Hz', onChange: v => { endHz = v; } });
  const s3 = gameSlider({ label: 'Duration', min: 0.08, max: 0.8, step: 0.02, value: dur, unit: 's', onChange: v => { dur = v; } });
  const wTabs = gameTabs([['square', 'Square'], ['sawtooth', 'Saw'], ['triangle', 'Triangle'], ['sine', 'Sine']], wave, v => { wave = v; }, 'Wave');

  const panel = gEl('div', { class: 'game-panel' },
    gameTabs(Object.keys(presets), 'Coin', v => {
      const [a, b, d, w] = presets[v];
      startHz = a; endHz = b; dur = d; wave = w;
      s1.value = a; s2.value = b; s3.value = d; wTabs.value = w;
      audio.playTone(startHz, { type: wave, duration: dur, slideTo: endHz });
    }, 'Retro Preset').el,
    wTabs.el, s1.el, s2.el, s3.el,
    gEl('div', { class: 'tool-row', style: { gap: '8px', marginTop: '8px' } },
      gameBtn('▶ Play SFX', 'primary', () => audio.playTone(startHz, { type: wave, duration: dur, slideTo: endHz })),
      gameBtn('⬇ Export WAV', '', () => {
        const sr = 22050;
        const n = Math.floor(dur * sr);
        const samples = new Float32Array(n);
        let phase = 0;
        for (let i = 0; i < n; i++) {
          const p = i / n;
          const f = startHz * Math.pow(endHz / Math.max(1, startHz), p);
          phase += (2 * Math.PI * f) / sr;
          const raw = wave === 'square' ? (Math.sin(phase) >= 0 ? 1 : -1) : wave === 'sawtooth' ? ((phase / Math.PI) % 2 - 1) : Math.sin(phase);
          samples[i] = raw * 0.35 * (1 - p);
        }
        triggerFileDownload(encodeWavFromSamples(samples, sr), 'waffle-8bit-sfx.wav', 'audio/wav');
      })
    )
  );
  root.replaceChildren(panel);
  return () => audio.close();
}

// 11. BPM Delay & Reverb Calc
function mountBpmDelayCalc(root) {
  let bpm = 120;
  const out = gEl('div', { class: 'tool-grid', style: { marginTop: '10px' } });
  const render = () => {
    const q = 60000 / bpm;
    const rows = [
      ['1/1 Whole', q * 4], ['1/2 Half', q * 2], ['1/4 Quarter', q],
      ['1/8 Eighth', q / 2], ['1/16 Sixteenth', q / 4],
      ['1/4 Dotted', q * 1.5], ['1/8 Dotted', q * 0.75], ['1/8 Triplet', q / 3]
    ];
    out.replaceChildren(...rows.map(([label, ms]) => statBox(label, `${ms.toFixed(1)} ms · ${(1000 / ms).toFixed(2)} Hz`).el));
  };
  render();
  const panel = gEl('div', { class: 'game-panel' },
    gameSlider({ label: 'Track BPM', min: 40, max: 220, step: 1, value: bpm, unit: ' BPM', onChange: v => { bpm = v; render(); } }).el,
    out
  );
  root.replaceChildren(panel);
  return () => {};
}

// 12. Polyrhythm Wheel
function mountPolyrhythm(root) {
  const audio = createAudioEngine();
  let a = 3, b = 4, bpm = 90, running = false, rafId = null, angle = 0;
  const canvas = gEl('canvas', { width: 320, height: 260, style: { width: '100%', maxWidth: '340px', borderRadius: '16px', border: '3px solid #4f2f23', background: '#fff9ec' } });
  const ctx = canvas.getContext('2d');
  let lastA = -1, lastB = -1;

  const draw = () => {
    ctx.fillStyle = '#fff9ec';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const cx = 160, cy = 130;
    const drawRing = (n, r, col, freq, lastIdx, setLast) => {
      ctx.strokeStyle = '#4f2f23'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < n; i++) {
        const th = (i / n) * Math.PI * 2 - Math.PI / 2;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(cx + Math.cos(th) * r, cy + Math.sin(th) * r, 7, 0, Math.PI * 2); ctx.fill();
      }
      const px = cx + Math.cos(angle - Math.PI / 2) * r;
      const py = cy + Math.sin(angle - Math.PI / 2) * r;
      ctx.fillStyle = '#4f2f23';
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
      if (running) {
        const hit = Math.floor(((angle % (Math.PI * 2)) / (Math.PI * 2)) * n);
        if (hit !== lastIdx) { setLast(hit); audio.playTone(freq, { type: 'sine', duration: 0.12, gain: 0.18 }); }
      }
    };
    drawRing(a, 96, '#e78167', 523.25, lastA, v => { lastA = v; });
    drawRing(b, 58, '#82bbb6', 392.0, lastB, v => { lastB = v; });
    if (running) {
      angle += (bpm / 60) * 0.035;
      rafId = requestAnimationFrame(draw);
    }
  };
  draw();

  const btn = gameBtn('▶ Start Polyrhythm', 'primary', () => {
    running = !running;
    btn.textContent = running ? '⏹ Stop' : '▶ Start Polyrhythm';
    if (running) draw();
    else if (rafId) cancelAnimationFrame(rafId);
  });

  const panel = gEl('div', { class: 'game-panel' },
    gEl('div', { class: 'tool-row', style: { gap: '8px', flexWrap: 'wrap' } }, btn),
    gameSlider({ label: 'Outer Ring Beats', min: 2, max: 9, step: 1, value: a, onChange: v => { a = v; draw(); } }).el,
    gameSlider({ label: 'Inner Ring Beats', min: 2, max: 9, step: 1, value: b, onChange: v => { b = v; draw(); } }).el,
    canvas
  );
  root.replaceChildren(panel);
  return () => { if (rafId) cancelAnimationFrame(rafId); audio.close(); };
}

// 13. Interval & Pitch Trainer
function mountEarTrainer(root) {
  const audio = createAudioEngine();
  const intervals = [['Minor 2nd', 1], ['Major 2nd', 2], ['Minor 3rd', 3], ['Major 3rd', 4], ['Perfect 4th', 5], ['Perfect 5th', 7], ['Octave', 12]];
  let target = intervals[4];
  let baseMidi = 60;
  let score = 0;
  const status = statBox('Ear Score', '0 correct · Press Play Interval');

  const playInterval = () => {
    audio.playTone(midiToFreq(baseMidi), { type: 'triangle', duration: 0.4, when: 0 });
    audio.playTone(midiToFreq(baseMidi + target[1]), { type: 'triangle', duration: 0.5, when: 0.42 });
  };
  const nextQ = () => {
    target = intervals[Math.floor(Math.random() * intervals.length)];
    baseMidi = 57 + Math.floor(Math.random() * 10);
    playInterval();
  };

  const btns = gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '10px' } });
  intervals.forEach(([label, semi]) => {
    btns.append(gameBtn(label, 'chip', () => {
      if (semi === target[1]) {
        score++;
        status.set(`✅ Correct (${label})! Streak: ${score}`);
        nextQ();
      } else {
        score = 0;
        status.set(`❌ That was ${target[0]}. Try the next one!`);
        nextQ();
      }
    }));
  });

  const panel = gEl('div', { class: 'game-panel' },
    gEl('div', { class: 'tool-row', style: { gap: '8px' } }, gameBtn('🔊 Play Interval', 'primary', playInterval), gameBtn('🎲 New Question', '', nextQ)),
    status.el,
    btns
  );
  root.replaceChildren(panel);
  return () => audio.close();
}

// 14. Guitar & Uke Chord Chart
function mountChordChart(root) {
  const audio = createAudioEngine();
  const shapes = {
    C: [null, 3, 2, 0, 1, 0],
    G: [3, 2, 0, 0, 0, 3],
    D: [null, null, 0, 2, 3, 2],
    A: [null, 0, 2, 2, 2, 0],
    E: [0, 2, 2, 1, 0, 0],
    Em: [0, 2, 2, 0, 0, 0],
    Am: [null, 0, 2, 2, 1, 0],
    Dm: [null, null, 0, 2, 3, 1]
  };
  const openMidi = [40, 45, 50, 55, 59, 64];
  let chord = 'C';
  const diagram = gEl('div', { style: { marginTop: '10px' } });

  const renderChord = () => {
    const frets = shapes[chord];
    const dots = frets.map((f, s) => {
      if (f === null) return `<text x="${28 + s * 28}" y="22" text-anchor="middle" font-weight="700" font-size="14" fill="#c74338">✕</text>`;
      if (f === 0) return `<circle cx="${28 + s * 28}" cy="18" r="6" fill="none" stroke="#4f2f23" stroke-width="3"/>`;
      return `<circle cx="${28 + s * 28}" cy="${22 + f * 30 - 15}" r="9" fill="#e78167" stroke="#4f2f23" stroke-width="3"/>`;
    }).join('');
    diagram.innerHTML = `<svg viewBox="0 0 196 160" width="220" style="background:#fff9ec;border:3px solid #4f2f23;border-radius:14px">
      <line x1="28" y1="30" x2="168" y2="30" stroke="#4f2f23" stroke-width="6"/>
      ${[60, 90, 120, 150].map(y => `<line x1="28" y1="${y}" x2="168" y2="${y}" stroke="#b89b78" stroke-width="2.5"/>`).join('')}
      ${[0, 1, 2, 3, 4, 5].map(s => `<line x1="${28 + s * 28}" y1="30" x2="${28 + s * 28}" y2="150" stroke="#4f2f23" stroke-width="2.5"/>`).join('')}
      ${dots}
    </svg>`;
  };
  renderChord();

  const strum = () => {
    shapes[chord].forEach((f, s) => {
      if (f !== null) audio.playTone(midiToFreq(openMidi[s] + f), { type: 'triangle', duration: 0.9, when: s * 0.045, gain: 0.14 });
    });
  };

  const panel = gEl('div', { class: 'game-panel' },
    gameTabs(Object.keys(shapes), chord, v => { chord = v; renderChord(); strum(); }, 'Guitar Chord').el,
    gameBtn('🎸 Strum Chord', 'primary', strum),
    diagram
  );
  root.replaceChildren(panel);
  return () => audio.close();
}

// 15. Songwriter Lyric Pad
function mountLyricsRhymePad(root) {
  const area = gEl('textarea', {
    class: 'gfield-textarea',
    rows: 8,
    placeholder: 'Write verses, choruses & bars…',
    value: '[Verse 1]\nLate night glow on the kitchen floor\nCounting beats till we open the door\n\n[Chorus]\nEvery melody feels brand new\nSpinning rhythms in gold and blue'
  });
  const countSyllables = word => {
    const clean = word.toLowerCase().replace(/[^a-z]/g, '');
    if (!clean) return 0;
    const m = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]{1,2}/g);
    return Math.max(1, m ? m.length : 1);
  };
  const breakdown = gEl('div', { style: { display: 'grid', gap: '6px', marginTop: '10px' } });
  const update = () => {
    const lines = String(area.value || '').split('\n');
    breakdown.replaceChildren(...lines.filter(l => l.trim()).map(l => {
      const words = l.trim().split(/\s+/);
      const syl = l.startsWith('[') ? 0 : words.reduce((a, w) => a + countSyllables(w), 0);
      const tail = words[words.length - 1]?.replace(/[^a-zA-Z]/g, '').slice(-3) || '';
      return gEl('div', {
        style: { padding: '6px 10px', borderRadius: '10px', background: '#fff9ec', border: '2px solid #d5bfa3', display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '13px' }
      }, gEl('span', { text: l }), gEl('strong', { text: l.startsWith('[') ? 'Section' : `${syl} syl · -${tail}` }));
    }));
  };
  area.addEventListener('input', update);
  update();

  const panel = gEl('div', { class: 'game-panel' },
    gameField('Lyrics & Song Sections', area),
    gEl('div', { class: 'tool-row', style: { gap: '8px' } },
      gameBtn('📋 Copy Lyrics', '', () => copyToClipboard(area.value)),
      gameBtn('⬇ Save .txt', 'primary', () => triggerFileDownload(area.value, 'song-lyrics.txt'))
    ),
    breakdown
  );
  root.replaceChildren(panel);
  return () => {};
}

const MUSIC_DISPATCH = {
  'waffle-music-lab': mountWaffleMusicLab,
  'beat-sequencer': mountBeatSequencer,
  'chord-progression': mountChordProgression,
  'piano-synth': mountPianoSynth,
  'metronome-pro': mountMetronomePro,
  'guitar-tuner': mountGuitarTuner,
  'circle-of-fifths': mountCircleOfFifths,
  'scale-finder': mountScaleFinder,
  'audio-visualizer': mountAudioVisualizer,
  'sfx-creator': mountSfxCreator,
  'bpm-delay-calc': mountBpmDelayCalc,
  'poly-rhythm': mountPolyrhythm,
  'ear-trainer': mountEarTrainer,
  'chord-chart': mountChordChart,
  'lyrics-rhymepad': mountLyricsRhymePad
};

export function mountMusic(id, root) {
  const fn = MUSIC_DISPATCH[id];
  if (!fn) return false;
  // The id goes with it: a tool that keeps its own state keeps it under its own name,
  // and the ones that do not need one simply do not ask for the argument.
  return fn(root, id) || (() => {});
}
