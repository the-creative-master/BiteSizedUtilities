import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountVideo } from '../tools-video.js';
import {
  MAX_EXPORT_MS, MIN_EXPORT_MS, EMPTY_TIMELINE_SECONDS, CODEC_CANDIDATES, EXPORT_FPS_OPTIONS
} from '../studio-timeline.js';

const STUDIO = 'waffle-studio';
const WEBM_VP9_OPUS = 'video/webm;codecs=vp9,opus';
const MP4_H264 = 'video/mp4;codecs=avc1.42E01E,mp4a.40.2';

/* ================================= harness ================================== */

/**
 * A 2D context that records what it was asked to draw.
 *
 * jsdom has no canvas, and the Studio draws every frame through one. What the tests
 * care about is not the pixels — it is *which layers* were drawn for a given
 * playhead, which is the whole of the timeline question.
 */
function stubCtx() {
  const drawn = [];
  const gradient = { addColorStop() {} };
  const g = {
    canvas: null, filter: 'none', globalAlpha: 1, globalCompositeOperation: 'source-over',
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
    save() { drawn.push({ op: 'save' }); },
    restore() { drawn.push({ op: 'restore' }); },
    clearRect() { drawn.push({ op: 'clearRect' }); },
    fillRect() { drawn.push({ op: 'fillRect' }); },
    fillText(text) { drawn.push({ op: 'fillText', text }); },
    strokeText(text) { drawn.push({ op: 'strokeText', text }); },
    translate() {}, rotate() {}, scale() {}, beginPath() {}, closePath() {},
    createLinearGradient() { return gradient; },
    createRadialGradient() { return gradient; },
    drawImage(source) { drawn.push({ op: 'drawImage', source }); }
  };
  g.drawn = drawn;
  g.images = () => drawn.filter(d => d.op === 'drawImage').map(d => d.source);
  // Cut the log into frames: renderFrame opens with save() and clearRect(), so each
  // clearRect starts a new one. Asserting on the whole log would accumulate every
  // frame of a sweep, and a clip that had already finished would still look drawn.
  g.frames = () => {
    const out = [[]];
    for (const d of drawn) {
      if (d.op === 'clearRect') out.push([]);
      else if (d.op === 'drawImage') out[out.length - 1].push(d.source);
    }
    return out;
  };
  g.lastImages = () => {
    const f = g.frames();
    return f[f.length - 1] || [];
  };
  return g;
}

/**
 * Build a browser-shaped environment.
 *
 * `codecs` decides what `MediaRecorder.isTypeSupported` answers, so the Chrome path
 * and the Safari path are the same test with a different list — which is the point,
 * because the container is probed rather than assumed. `withAudio` decides whether an
 * AudioContext exists at all, and `clipAudio` decides which clips hand over a track.
 */
function makeEnv({ codecs = [WEBM_VP9_OPUS], withAudio = false, clipAudio = false } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',
    { url: 'https://example.test/' });
  const { window } = dom;

  // --- a frame loop the test owns. jsdom's pretendToBeVisual would run its own 16 ms
  // loop forever and the test runner would never exit; this one only runs when a test
  // pumps it, and it hands back the timestamps so playback can be asserted exactly.
  const frames = { queue: new Map(), seq: 0, ran: 0 };
  const raf = cb => { frames.seq += 1; frames.queue.set(frames.seq, cb); return frames.seq; };
  const caf = id => { frames.queue.delete(id); };
  function pumpFrames(count, msPerFrame = 100) {
    let ts = frames.ran * msPerFrame;
    for (let i = 0; i < count; i++) {
      ts += msPerFrame;
      frames.ran += 1;
      const due = Array.from(frames.queue.entries());
      frames.queue.clear();
      for (const [, cb] of due) cb(ts);
    }
    return ts;
  }
  window.requestAnimationFrame = raf;
  window.cancelAnimationFrame = caf;
  const defineGlobal = (name, value) => {
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  };
  const defineGlobalEarly = defineGlobal;

  const log = {
    objectUrls: [], revoked: [], seeks: [], plays: [], paused: [], captureFps: [],
    recorders: [], downloads: [], audioRouted: [], audioClosed: [], videos: []
  };
  const durations = new Map();
  let urlSeq = 0;

  // --- object URLs: the module makes one per clip and is supposed to give it back
  const realURL = window.URL;
  const URLShim = function () { throw new Error('not constructible in this test'); };
  URLShim.createObjectURL = thing => {
    urlSeq += 1;
    const url = `blob:studio/${urlSeq}`;
    log.objectUrls.push(url);
    if (thing && typeof thing === 'object' && typeof thing.name === 'string') {
      const parsed = /(\d+(?:\.\d+)?)s?\.[a-z0-9]+$/i.exec(thing.name);
      durations.set(url, parsed ? Number(parsed[1]) : 10);
    }
    return url;
  };
  URLShim.revokeObjectURL = url => { log.revoked.push(url); };
  URLShim.canParse = realURL.canParse ? realURL.canParse.bind(realURL) : () => true;

  // --- media elements. The Studio's <video> elements are never appended to the
  // document: they are drawn straight onto the canvas and held on the layer object,
  // so querySelectorAll('video') finds none of them. They are recorded where they are
  // created, which is also the only way to see one that has been removed again.
  const realCreateElement = window.document.createElement.bind(window.document);
  window.document.createElement = function (tag, options) {
    const el = realCreateElement(tag, options);
    if (String(tag).toLowerCase() === 'video') log.videos.push(el);
    return el;
  };
  defineGlobalEarly('document', window.document);

  const proto = window.HTMLMediaElement.prototype;
  Object.defineProperty(proto, 'duration', { get() { return durations.get(this.src) ?? 0; }, configurable: true });
  Object.defineProperty(proto, 'readyState', { get() { return 4; }, configurable: true });
  Object.defineProperty(proto, 'videoWidth', { get() { return 640; }, configurable: true });
  Object.defineProperty(proto, 'videoHeight', { get() { return 360; }, configurable: true });
  Object.defineProperty(proto, 'currentTime', {
    get() { return this.__t || 0; },
    set(v) { this.__t = Number(v); log.seeks.push({ el: this, t: this.__t }); },
    configurable: true
  });
  Object.defineProperty(proto, 'playbackRate', {
    get() { return this.__rate || 1; },
    set(v) { this.__rate = Number(v); },
    configurable: true
  });
  proto.play = function () { this.__playing = true; log.plays.push(this); return Promise.resolve(); };
  proto.pause = function () { this.__playing = false; log.paused.push(this); };
  proto.captureStream = function () {
    const tracks = clipAudio ? [{ kind: 'audio', stop() {} }] : [];
    return { getAudioTracks: () => tracks.slice(), getVideoTracks: () => [], getTracks: () => tracks.slice() };
  };

  // --- canvas
  window.HTMLCanvasElement.prototype.getContext = function () {
    if (!this.__ctx) { this.__ctx = stubCtx(); this.__ctx.canvas = this; }
    return this.__ctx;
  };
  window.HTMLCanvasElement.prototype.toBlob = function (cb) {
    cb(new Blob([new Uint8Array(16)], { type: 'image/png' }));
  };
  window.HTMLCanvasElement.prototype.captureStream = function (fps) {
    log.captureFps.push(fps);
    return { getVideoTracks: () => [{ kind: 'video', stop() {} }], getAudioTracks: () => [], getTracks: () => [{ kind: 'video' }] };
  };

  // --- MediaRecorder, probed rather than assumed
  class FakeMediaRecorder {
    constructor(stream, opts) {
      this.stream = stream;
      this.mimeType = (opts && opts.mimeType) || 'video/webm';
      this.state = 'inactive';
      this.bytes = 8192;
      log.recorders.push(this);
    }
    start(timeslice) { this.state = 'recording'; this.timeslice = timeslice; }
    stop() {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      if (this.ondataavailable) this.ondataavailable({ data: new Blob([new Uint8Array(this.bytes)]) });
      if (this.onstop) this.onstop();
    }
  }
  FakeMediaRecorder.isTypeSupported = mime => codecs.includes(mime);

  // --- an AudioContext complete enough for both the Studio's graph and sfx.js
  function fakeNode(extra) {
    return Object.assign({ connect() { return this; }, disconnect() {} }, extra || {});
  }
  class FakeAudioContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 48000; this.destination = fakeNode(); log.audioCtx = this; }
    createOscillator() { return fakeNode({ start() {}, stop() {}, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} }, type: 'sine' }); }
    createGain() { return fakeNode({ gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} } }); }
    createMediaStreamDestination() {
      this.dest = { stream: { getAudioTracks: () => [{ kind: 'audio', label: 'mix' }], getVideoTracks: () => [], getTracks: () => [{ kind: 'audio' }] } };
      return this.dest;
    }
    createMediaStreamSource(stream) { log.audioRouted.push(stream); return fakeNode(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; log.audioClosed.push(this); return Promise.resolve(); }
  }

  defineGlobal('window', window);
  defineGlobal('document', window.document);
  defineGlobal('navigator', window.navigator);
  defineGlobal('HTMLElement', window.HTMLElement);
  defineGlobal('Element', window.Element);
  defineGlobal('Node', window.Node);
  defineGlobal('Event', window.Event);
  defineGlobal('MouseEvent', window.MouseEvent);
  defineGlobal('KeyboardEvent', window.KeyboardEvent);
  defineGlobal('getComputedStyle', window.getComputedStyle.bind(window));
  defineGlobal('requestAnimationFrame', raf);
  defineGlobal('cancelAnimationFrame', caf);
  defineGlobal('MutationObserver', window.MutationObserver);
  defineGlobal('DOMParser', window.DOMParser);
  defineGlobal('Image', window.Image);
  defineGlobal('MediaRecorder', FakeMediaRecorder);
  defineGlobal('MediaStream', class FakeMediaStream {
    constructor(tracks) { this.tracks = Array.isArray(tracks) ? tracks.slice() : []; }
    getVideoTracks() { return this.tracks.filter(t2 => t2.kind === 'video'); }
    getAudioTracks() { return this.tracks.filter(t2 => t2.kind === 'audio'); }
    getTracks() { return this.tracks.slice(); }
  });
  defineGlobal('AbortController', window.AbortController);
  defineGlobal('AbortSignal', window.AbortSignal);
  defineGlobal('URL', URLShim);
  if (withAudio) defineGlobal('AudioContext', FakeAudioContext);

  // The download helper writes through the same URL shim, so a download is visible.
  const realCreate = URLShim.createObjectURL;
  URLShim.createObjectURL = thing => {
    if (thing instanceof Blob) { log.downloads.push({ bytes: thing.size, type: thing.type }); return 'blob:download'; }
    return realCreate(thing);
  };

  const root = window.document.getElementById('root');
  return { window, root, log, durations, dom, frames, pumpFrames };
}

/** Mount the Studio and hand back the handles the tests drive it with. */
async function mount(env) {
  const dispose = mountVideo(STUDIO, env.root);
  assert.equal(typeof dispose, 'function', 'mountVideo hands back the disposer');
  const q = sel => env.root.querySelector(sel);
  const qa = sel => Array.from(env.root.querySelectorAll(sel));

  const videoInput = () => qa('input[type="file"]').find(i => i.accept === 'video/*');

  /** Add a clip the way a person does: choose a file, then let its metadata load. */
  function addClip(name, seconds) {
    const input = videoInput();
    assert.ok(input, 'the add-clip pill is on the panel');
    const file = { name: `${name}-${seconds}s.mp4`, type: 'video/mp4', size: 1024 };
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new env.window.Event('change', { bubbles: true }));
    const video = env.log.videos[env.log.videos.length - 1];
    assert.ok(video, 'a video element was made for the clip');
    assert.ok(env.log.objectUrls.length > 0, 'and an object URL with it');
    assert.ok(typeof video.onloadedmetadata === 'function', 'the clip waits for its metadata');
    video.onloadedmetadata();      // jsdom never loads metadata; this is that moment
    return video;
  }

  const bars = () => qa('.studio-timeline-bar');
  const barsText = () => bars().map(b => b.textContent.trim());
  const statText = () => qa('.stat-mid').map(e => e.textContent);
  const timelineStat = () => statText().find(t2 => /clip|no clips/.test(t2)) || '';
  const canvasStat = () => statText().find(t2 => /Layers/.test(t2)) || '';
  // clipStat is the first stat-box on the panel and is the line export messages are
  // written to; timeStat is the second and only ever describes the timeline.
  const statusLine = () => statText()[0] || '';
  const ctxOf = () => q('canvas').getContext('2d');

  /** The playhead slider is the one labelled Playhead Scrubber. */
  const scrubber = () => qa('[role="slider"]').find(e => e.getAttribute('aria-label') === 'Playhead Scrubber');
  const sliderByLabel = label => qa('[role="slider"]').find(e => e.getAttribute('aria-label') === label);
  const scrubMax = () => Number(scrubber().getAttribute('aria-valuemax'));
  const scrubNow = () => Number(scrubber().getAttribute('aria-valuenow'));

  /** Walk the playhead with the arrow keys, which is the real path: the slider
   *  exposes no value setter from outside, and a test that poked the model directly
   *  would not be testing the widget anybody uses. */
  function setScrubber(seconds) {
    const el = scrubber();
    el.dispatchEvent(new env.window.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    for (let i = 0; i < Math.round(seconds / 0.1); i++) {
      el.dispatchEvent(new env.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    }
    return scrubNow();
  }

  const buttonByText = text => qa('button').find(b => b.textContent.trim().includes(text));
  function click(el) {
    assert.ok(el, 'there is something to click');
    el.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
    return el;
  }

  /** Layer-stack rows, which is where a removed clip should stop appearing. */
  const layerRows = () => qa('button').filter(b => /^[👁🚫]/u.test(b.textContent.trim()));

  return {
    dispose, q, qa, addClip, bars, barsText, statText, timelineStat, canvasStat, statusLine,
    ctxOf, scrubber, sliderByLabel, scrubMax, scrubNow, setScrubber, buttonByText, click,
    videoInput, layerRows, pumpFrames: env.pumpFrames, env
  };
}

/* ================================== tests =================================== */

test('the Studio mounts with a timeline on it, and no clips on that timeline', async t => {
  const env = makeEnv();
  const c = await mount(env);
  await t.test('the timeline block is part of the panel', () => {
    assert.ok(c.q('.studio-timeline'), 'there is a strip');
    assert.ok(c.q('.studio-timeline-empty'), 'and it says it is empty rather than showing nothing');
    assert.match(c.q('.studio-timeline-empty').textContent, /No clips on the timeline yet/);
    assert.ok(c.q('.studio-clip-controls'), 'there is somewhere for a clip’s trim to go');
    assert.match(c.q('.studio-clip-note').textContent, /Select a clip on the timeline/);
  });

  await t.test('an empty timeline still has a scrubber with somewhere to go', () => {
    assert.equal(c.scrubMax(), EMPTY_TIMELINE_SECONDS,
      'so a photo edit can be recorded as a still, and the slider is not zero-width');
    assert.match(c.timelineStat(), /no clips/);
  });

  await t.test('the export limits are stated on the panel, not only in the code', () => {
    const note = c.q('.studio-export-note');
    assert.ok(note, 'there is a note beside the export');
    assert.match(note.textContent, new RegExp(`${Math.round(MAX_EXPORT_MS / 1000)}s`), 'the longest export offered');
    assert.match(note.textContent, new RegExp(`${MIN_EXPORT_MS}ms`), 'and the shortest');
    assert.match(note.textContent, /whatever this browser can actually record/, 'and that the container is probed');
  });

  await t.test('no banned control anywhere on the panel', () => {
    for (const banned of ['select', 'input[type="range"]', 'input[type="checkbox"]', 'input[type="color"]']) {
      assert.equal(c.qa(banned).length, 0, `the Studio must not use <${banned}>`);
    }
    assert.ok(c.qa('[role="slider"]').length >= 4, 'it uses the shared sliders instead');
  });

  await t.test('the frame rate is a choice, and the three offered are the ones in the model', () => {
    const labels = EXPORT_FPS_OPTIONS.map(o => o.label);
    for (const label of labels) {
      assert.ok(c.buttonByText(label), `${label} is on the panel`);
    }
  });

  c.dispose();
});

test('adding a clip puts it on the timeline, and the strip agrees with the model', async t => {
  const env = makeEnv();
  const c = await mount(env);

  await t.test('one clip spans the whole strip', () => {
    c.addClip('sunset', 30);
    assert.equal(c.bars().length, 1);
    const bar = c.bars()[0];
    assert.equal(bar.style.left, '0%');
    assert.equal(bar.style.width, '100%', 'a single clip is the whole timeline');
    assert.match(bar.getAttribute('title'), /0\.0s to 30\.0s/);
    assert.equal(c.scrubMax(), 30, 'and the scrubber reaches the end of it');
  });

  await t.test('the scrubber is no longer capped at ten seconds', () => {
    // The old one was built with max: 10 and every write went through Math.min(10, …),
    // so a thirty-second clip could not be scrubbed past ten and the badge read 10.0 s
    // while playback carried on beyond it.
    assert.ok(c.scrubMax() > 10, `a 30 s clip scrubs past 10 s (max is ${c.scrubMax()})`);
    assert.ok(c.scrubMax() / 0.5 <= 241, 'and the step widened rather than giving 300 thumb targets');
  });

  await t.test('the timeline line reports the length and the clip count', () => {
    assert.match(c.timelineStat(), /30\.0s · 1 clip ·/);
  });

  c.dispose();
});

test('a second clip follows the first instead of covering it, and the first keeps its trim', async t => {
  const env = makeEnv();
  const c = await mount(env);
  c.addClip('sunset', 30);

  await t.test('the second clip starts where the first one ends', () => {
    c.addClip('syrup', 12);
    assert.equal(c.bars().length, 2);
    const [first, second] = c.bars();
    // 30s then 12s is a 42s timeline, so the bars are 30/42 and 12/42 of the strip.
    assert.equal(first.style.left, '0%');
    assert.equal(parseFloat(first.style.width), 71.429, 'thirty seconds of a forty-two second timeline');
    assert.equal(parseFloat(second.style.left), 71.429, 'starting where the first one ends');
    assert.equal(parseFloat(second.style.width), 28.571);
    assert.ok(Math.abs(parseFloat(first.style.width) + parseFloat(second.style.width) - 100) < 0.01,
      'and together they fill the strip');
    assert.match(second.getAttribute('title'), /30\.0s to 42\.0s/, 'which the bar says in seconds too');
    assert.equal(c.scrubMax(), 42, 'the timeline is both clips end to end');
    assert.match(c.timelineStat(), /42\.0s · 2 clips/);
  });

  await t.test('trimming the first clip pulls the second one up behind it', () => {
    // Select the first clip and pull its out point in. This is exactly what the shared
    // trim could not do: adding the second clip used to overwrite the first's trim, so
    // there was nothing left to adjust.
    c.click(c.bars()[0]);
    const outSlider = c.sliderByLabel('Clip Out Point');
    assert.ok(outSlider, 'the selected clip has an out point control');
    for (let i = 0; i < 50; i++) {
      outSlider.dispatchEvent(new env.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    }
    const barsNow = c.bars();
    assert.equal(barsNow.length, 2);
    assert.match(barsNow[0].getAttribute('title'), /0\.0s to 25\.0s/, 'the first bar says what it was trimmed to');
    assert.match(barsNow[1].getAttribute('title'), /25\.0s to 37\.0s/,
      'and the second one moved up behind it rather than leaving five seconds of nothing');
    assert.equal(parseFloat(barsNow[1].style.left), Number(((25 / 37) * 100).toFixed(3)));
    assert.equal(c.scrubMax(), 37, 'the timeline is 25s of the first clip plus 12s of the second');
    // The note reports the last step, not the whole drag: fifty presses of a 0.1 s
    // slider are fifty ripples of 0.1 s, and the positions above are the sum of them.
    assert.match(c.q('.studio-clip-note').textContent, /moved up by 0\.1s to close the gap/,
      'and the panel says the ripple happened rather than doing it quietly');
  });

  await t.test('only one clip is showing at any playhead position', () => {
    assert.equal(env.log.videos.length, 2, 'both clips made an element');
    // Sweep to the end of the timeline, then clear the log and take one more step:
    // counting every seek made during the sweep would include the clips the playhead
    // passed *through*, which is not the question.
    const scrub = c.scrubber();
    const press = key => scrub.dispatchEvent(new env.window.KeyboardEvent('keydown', { key, bubbles: true }));
    press('End');
    assert.equal(c.scrubNow(), 37, 'End reaches the end of the timeline, which is what the key is for');
    assert.ok(c.scrubNow() > 10, 'and past the ten seconds the old scrubber stopped at');

    env.log.seeks.length = 0;
    press('ArrowLeft');
    const stepped = env.log.seeks;
    assert.ok(stepped.length, 'moving the playhead seeks something');
    assert.equal(new Set(stepped.map(x => x.el)).size, 1,
      'and only the clip whose window the playhead is inside');
    assert.equal(stepped[0].el, env.log.videos[1], 'which at 36.8s is the second one');

    env.log.seeks.length = 0;
    press('Home');
    assert.equal(c.scrubNow(), 0, 'Home reaches the beginning');
    assert.equal(new Set(env.log.seeks.map(x => x.el)).size, 1, 'and only one clip shows there either');
    assert.equal(env.log.seeks[0].el, env.log.videos[0], 'the first one');
  });

  c.dispose();
});

test('the canvas draws only the clip the playhead is inside', async t => {
  const env = makeEnv();
  const c = await mount(env);
  const a = c.addClip('sunset', 10);
  const b = c.addClip('syrup', 10);
  assert.equal(c.scrubMax(), 20);

  const ctx = c.ctxOf();

  await t.test('at the start, only the first clip is drawn', () => {
    c.setScrubber(0);
    const images = ctx.lastImages();
    assert.ok(images.includes(a), 'the first clip is on the canvas');
    assert.ok(!images.includes(b), 'and the second one is not, because its window has not been reached');
  });

  await t.test('at the handover, the second clip is the one drawn', () => {
    c.setScrubber(10);
    const images = ctx.lastImages();
    assert.ok(images.includes(b), 'the second clip is on the canvas');
    assert.ok(!images.includes(a),
      'and the first one is gone rather than being composited underneath it — both have a frame at t=10, and only one of them is showing');
  });

  await t.test('past the end of the timeline the last clip holds its final frame', () => {
    c.scrubber().dispatchEvent(new env.window.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    assert.equal(c.scrubNow(), 20);
    const images = ctx.lastImages();
    assert.ok(images.includes(b), 'the last frame of the sequence is on the canvas');
    assert.ok(!images.includes(a), 'and not the first clip’s');
  });

  c.dispose();
});

test('exporting records the timeline, in the container this browser supports', async t => {
  await t.test('a Chrome-shaped browser gets WebM/VP9 with sound, for the whole timeline', async () => {
    const env = makeEnv({ codecs: [WEBM_VP9_OPUS, 'video/webm'], withAudio: true, clipAudio: true });
    const c = await mount(env);
    c.addClip('sunset', 40);

    c.click(c.buttonByText('Export Video'));
    assert.equal(env.log.recorders.length, 1, 'one recorder was made');
    const rec = env.log.recorders[0];
    assert.equal(rec.mimeType, WEBM_VP9_OPUS, 'the best supported candidate was chosen');
    assert.deepEqual(env.log.captureFps, [30], 'and the capture rate is the default');
    assert.equal(rec.state, 'recording', 'it is running');
    assert.match(c.statusLine(), /Recording 40\.0s/, 'for the length of the timeline, not fifteen seconds');
    assert.match(c.statusLine(), /VP9 \+ opus/, 'saying which codec it is using');

    c.click(c.buttonByText('Stop Recording'));
    assert.equal(rec.state, 'inactive');
    assert.equal(env.log.downloads.length, 1, 'a file was written');
    assert.equal(env.log.audioRouted.length, 1, 'and the clip’s audio was routed into the recording');
    assert.match(c.statusLine(), /waffle-studio-edit\.webm/, 'named for the container it really used');
    assert.match(c.statusLine(), /sound from 1 clip, all of them/, 'and saying whether it carried sound');
    c.dispose();
  });

  await t.test('a Safari-shaped browser gets MP4, and the filename follows', async () => {
    const env = makeEnv({ codecs: [MP4_H264], withAudio: false, clipAudio: false });
    const c = await mount(env);
    c.addClip('sunset', 5);
    c.click(c.buttonByText('Export Video'));
    assert.equal(env.log.recorders[0].mimeType, MP4_H264);
    c.click(c.buttonByText('Stop Recording'));
    assert.match(c.statusLine(), /waffle-studio-edit\.mp4/, 'an .mp4, not an .mp4 full of webm');
    c.dispose();
  });

  await t.test('a browser that can record nothing says so instead of writing an empty file', async () => {
    const env = makeEnv({ codecs: [] });
    const c = await mount(env);
    c.addClip('sunset', 5);
    c.click(c.buttonByText('Export Video'));
    assert.equal(env.log.recorders.length, 0, 'no recorder was even made');
    assert.equal(env.log.downloads.length, 0, 'and nothing was written');
    assert.match(c.statusLine(), /supports no recordable container/, 'the reason is on the panel');
    assert.match(c.statusLine(), /Export PNG still works/, 'with the alternative that does');
    c.dispose();
  });

  await t.test('clips with no audio track produce a silent file, and the export says so', async () => {
    const env = makeEnv({ codecs: [WEBM_VP9_OPUS], withAudio: true, clipAudio: false });
    const c = await mount(env);
    c.addClip('sunset', 4);
    c.addClip('syrup', 4);
    assert.match(c.timelineStat(), /none of the clips on the timeline has an audio track/,
      'the timeline line already says it, before anybody exports');
    c.click(c.buttonByText('Export Video'));
    c.click(c.buttonByText('Stop Recording'));
    assert.equal(env.log.audioRouted.length, 0, 'nothing was routed, because there was nothing to route');
    assert.match(c.statusLine(), /silent/, 'and the export line does not claim sound it did not record');
    c.dispose();
  });

  await t.test('the frame rate chosen is the frame rate captured at', async () => {
    const env = makeEnv();
    const c = await mount(env);
    c.addClip('sunset', 4);
    c.click(c.buttonByText('24 fps'));
    c.click(c.buttonByText('Export Video'));
    assert.deepEqual(env.log.captureFps, [24]);
    assert.match(c.statusLine(), /at 24 fps/);
    c.dispose();
  });

  await t.test('a timeline longer than the ceiling is clamped, and the clamp is announced', async () => {
    const env = makeEnv();
    const c = await mount(env);
    c.addClip('feature', 300);
    c.click(c.buttonByText('Export Video'));
    assert.match(c.statusLine(), new RegExp(`Recording ${(MAX_EXPORT_MS / 1000).toFixed(1)}s`),
      'it records the ceiling, not five minutes');
    assert.match(c.statusLine(), /held in this tab/, 'and says why');
    assert.match(c.statusLine(), /first 120s of it/, 'and says exactly what will be in the file');
    c.dispose();
  });
});

test('removing a clip takes it off the timeline and gives back its object URL', async t => {
  const env = makeEnv();
  const c = await mount(env);
  c.addClip('sunset', 10);
  c.addClip('syrup', 10);
  assert.equal(c.bars().length, 2);
  const made = env.log.objectUrls.slice();
  assert.equal(made.length, 2);

  await t.test('the clip controls offer a way off the timeline', () => {
    c.click(c.bars()[1]);
    c.click(c.buttonByText('Remove Clip'));
    assert.equal(c.bars().length, 1, 'one bar left');
    assert.equal(c.scrubMax(), 10, 'and the timeline shortened with it');
    assert.equal(env.log.revoked.length, 1, 'its object URL was given back');
    assert.equal(env.log.revoked[0], made[1], 'the right one');
    assert.equal(c.layerRows().length, 4, 'its row came off the layer stack, leaving backdrop, title, the other clip and paint');
    assert.match(c.timelineStat(), /1 clip/, 'and the timeline line agrees');
  });

  await t.test('the layer stack’s own remove button does the same job', () => {
    // Two ways to remove a clip is two ways to get it wrong, so both go through one
    // helper: the layer row used to splice the layer off and leave the clip on the
    // timeline, which made the strip describe a clip the canvas could not draw.
    // Picking the row by name matters — every removable layer has a ✕, and the first
    // one belongs to the title layer, not to the clip.
    const row = c.qa('div').find(d => {
      const btns = Array.from(d.children).filter(x => x.tagName === 'BUTTON');
      return btns.length >= 2 && btns[0].textContent.includes('sunset')
        && btns[btns.length - 1].textContent.trim() === '✕';
    });
    assert.ok(row, 'the remaining clip has a row in the layer stack');
    const rowButtons = Array.from(row.children).filter(x => x.tagName === 'BUTTON');
    c.click(rowButtons[rowButtons.length - 1]);
    assert.equal(c.bars().length, 0);
    assert.equal(env.log.revoked.length, 2, 'and its URL went back as well');
    assert.match(c.q('.studio-timeline-empty').textContent, /No clips on the timeline yet/);
  });

  c.dispose();
});

test('disposing stops everything the Studio started', async t => {
  const env = makeEnv({ withAudio: true, clipAudio: true });
  const c = await mount(env);
  c.addClip('sunset', 10);
  c.addClip('syrup', 10);
  const made = env.log.objectUrls.slice();

  c.click(c.buttonByText('Export Video'));
  assert.equal(env.log.recorders[0].state, 'recording', 'a recording is running');

  c.dispose();

  assert.equal(env.log.recorders[0].state, 'inactive', 'and disposing stopped it');
  assert.equal(env.log.paused.length >= 2, true, 'both clips were paused');
  assert.deepEqual(env.log.revoked, made, 'every object URL made for a clip was given back');
  assert.equal(env.log.audioClosed.length, 1, 'and the audio graph was closed rather than left humming');
});

test('the timeline model is wired in, not merely imported', () => {
  const src = fs.readFileSync('tools-video.js', 'utf8');
  // No comment-stripping here. The obvious regex for a block comment is defeated by
  // `'video/*'` in the add-clip pill's accept string, which starts a "comment" that
  // runs for 2,690 characters and swallows real code — so the assertions below match
  // the shapes the old code actually had instead, which cannot appear in prose.

  // The shared pair is gone. A grep for the old globals is the cheapest way to keep
  // them from creeping back in, and the reason they had to go is in the module header.
  assert.ok(!/let trimIn\b/.test(src), 'no module-level trimIn');
  assert.ok(!/let trimOut\b/.test(src), 'no module-level trimOut');

  // The old scrubber: built with a ten-second range, and every write clamped to it.
  assert.ok(!/max:\s*10,\s*step:\s*0\.1/.test(src), 'the scrubber is not built with a ten-second range');
  assert.ok(!src.includes('Math.min(10, timelineTime'), 'and the playhead is not clamped to ten seconds');
  assert.match(src, /max: EMPTY_TIMELINE_SECONDS/, 'it is built from the model\u2019s own fallback instead');

  // The old export ceiling, in its exact original form.
  assert.ok(!src.includes('Math.min(15000,'), 'the fifteen-second ceiling is not in the source');
  assert.ok(!src.includes('Math.max(1500,'), 'nor the floor that recorded past the end of a short trim');

  for (const fn of ['createClip', 'updateClip', 'removeClip', 'timelineDuration', 'clipAt',
    'seekPlan', 'scrubberRange', 'timelineTracks', 'pickCodec', 'exportPlan', 'audioPlan', 'exportFilename']) {
    assert.ok(src.includes(fn), `${fn} is actually called, not just imported`);
    const uses = src.split(fn).length - 1;
    assert.ok(uses >= 2, `${fn} appears at least twice — once in the import and once in use`);
  }

  assert.ok(src.includes('setRange'), 'the scrubber is re-ranged rather than rebuilt');
  assert.ok(src.includes('revokeObjectURL'), 'object URLs are given back');
  assert.ok(CODEC_CANDIDATES.length >= 5, 'and there is more than one container to choose between');
});
