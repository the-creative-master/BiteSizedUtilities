/**
 * studio-timeline.js — the model under Waffle Studio's timeline, with no DOM in it.
 *
 * 1.4S4. Before this, the Studio had one `trimIn`/`trimOut` pair for the whole
 * timeline, shared by every clip on it, and adding a second clip reset that pair to
 * the new clip's duration — which silently threw away the trim you had just set on
 * the first one. Two clips also played from the same absolute source time at once,
 * so a second clip did not extend the sequence, it covered the first one. And the
 * export was `Math.max(1500, Math.min(15000, …))`: fifteen seconds hard, with a
 * floor that recorded *past* the end of a short trim.
 *
 * So the model moved out here. Every clip carries its own `start`, `trimIn` and
 * `trimOut`; the timeline is a sequence rather than a stack of simultaneous
 * playbacks; and the export length, frame rate and codec are computed from that
 * model and reported back with the reason, rather than being constants.
 *
 * This module is pure on purpose. It has no document, no canvas and no
 * MediaRecorder, so the whole timeline can be driven by `node --test` in an
 * environment that has none of them — the same reason art-studio-layers.js exists.
 * tools-video.js owns the DOM, the canvas and the recorder, and asks this module
 * what to do.
 */

/** Rounding used everywhere a number is shown or compared, so 0.1 + 0.2 does not
 *  decide whether a clip is inside its own window. */
export const TIME_DECIMALS = 1;

/** The shortest recording the UI will offer. MediaRecorder needs a moment to
 *  produce a container with anything in it, and below this the file is a header. */
export const MIN_EXPORT_MS = 250;

/**
 * The longest recording the UI will offer, and it is a real limit rather than an
 * arbitrary one: `MediaRecorder` hands its output to `ondataavailable` as blobs that
 * are held in an array until the recording stops, so the whole export lives in the
 * tab's memory before it is written to a file. Two minutes of 1080p VP9 is already
 * hundreds of megabytes on a tablet. The number is stated in the interface and the
 * export plan says when it clamped, because a ceiling that does not announce itself
 * is the fifteen-second one this replaced.
 */
export const MAX_EXPORT_MS = 120000;

/** Frame rates offered for capture. `captureStream(fps)` takes a number, and these
 *  are the three a person actually chooses between: film, video, and smooth. */
export const EXPORT_FPS_OPTIONS = [
  { fps: 24, label: '24 fps', note: 'film' },
  { fps: 30, label: '30 fps', note: 'video' },
  { fps: 60, label: '60 fps', note: 'smooth, roughly twice the bytes' }
];

/** The default capture rate, which is the one the Studio has always used. */
export const DEFAULT_EXPORT_FPS = 30;

/**
 * Containers and codecs, best first. Each is probed with `MediaRecorder.isTypeSupported`
 * at export time rather than assumed, because support genuinely differs: Chrome and
 * Firefox answer yes to WebM/VP9, Safari answers no to WebM and yes to MP4/H.264,
 * and a browser that supports neither produces no file at all — which the UI has to
 * say rather than hand back a zero-byte download.
 *
 * The audio codec is part of the mime type on purpose. A candidate that names no
 * audio codec cannot carry sound however the tracks are wired, so `audioCapable`
 * below is read off the chosen candidate and the export says so out loud. The Studio
 * used to record `canvas.captureStream(30)` alone, which has no audio track in it at
 * all: every clip played with sound in the browser and every export was silent.
 */
export const CODEC_CANDIDATES = [
  { mimeType: 'video/webm;codecs=vp9,opus', container: 'WebM', videoCodec: 'VP9', audioCodec: 'opus', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp9', container: 'WebM', videoCodec: 'VP9', audioCodec: null, extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', container: 'WebM', videoCodec: 'VP8', audioCodec: 'opus', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', container: 'WebM', videoCodec: 'VP8', audioCodec: null, extension: 'webm' },
  { mimeType: 'video/webm', container: 'WebM', videoCodec: 'browser default', audioCodec: null, extension: 'webm' },
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', container: 'MP4', videoCodec: 'H.264', audioCodec: 'AAC', extension: 'mp4' },
  { mimeType: 'video/mp4', container: 'MP4', videoCodec: 'browser default', audioCodec: 'browser default', extension: 'mp4' }
];

/** A timeline with no clips on it still needs a length, so the scrubber has
 *  somewhere to go and a photo edit can be recorded as a still. */
export const EMPTY_TIMELINE_SECONDS = 10;

/** The most steps the playhead scrubber is given. Past this the step widens rather
 *  than the slider becoming unusable: a two-minute timeline at 0.1 s steps is 1200
 *  positions for a track a thumb has to hit. */
export const SCRUBBER_MAX_STEPS = 240;

/* ------------------------------------------------------------------ clips */

/** Round to the precision the timeline displays and compares at. */
export function roundTime(seconds) {
  const n = Number(seconds);
  if (!Number.isFinite(n)) return 0;
  const r = Number(n.toFixed(TIME_DECIMALS));
  // (-0.04).toFixed(1) is "-0.0", and a timeline that reads -0.0 s is a timeline that
  // has let a rounding artefact reach the screen.
  return r === 0 ? 0 : r;
}

/** Clamp without the NaN-propagating behaviour of Math.min/Math.max. */
export function clampNumber(value, low, high) {
  const n = Number(value);
  if (!Number.isFinite(n)) return low;
  const lo = Number(low);
  const hi = Number(high);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return lo;
  return Math.min(hi, Math.max(lo, n));
}

/** Is this shaped like a clip? Anything else is ignored rather than throwing,
 *  because a timeline is assembled from files whose metadata may not have loaded. */
export function isClip(clip) {
  return !!clip && typeof clip === 'object'
    && Number.isFinite(Number(clip.trimIn))
    && Number.isFinite(Number(clip.trimOut))
    && Number(clip.trimOut) > Number(clip.trimIn);
}

/** Seconds of a clip that the timeline actually uses. */
export function clipLength(clip) {
  if (!isClip(clip)) return 0;
  return Math.max(0, roundTime(Number(clip.trimOut) - Number(clip.trimIn)));
}

/** Where a clip starts on the timeline. */
export function clipStart(clip) {
  if (!clip || typeof clip !== 'object') return 0;
  const s = Number(clip.start);
  return Number.isFinite(s) && s > 0 ? roundTime(s) : 0;
}

/** Where a clip ends on the timeline. */
export function clipEnd(clip) {
  return roundTime(clipStart(clip) + clipLength(clip));
}

function clipList(clips) {
  return Array.isArray(clips) ? clips.filter(isClip) : [];
}

/**
 * Length of the whole timeline: the furthest end of any clip on it.
 *
 * Not the sum, and not the last clip's end — a clip can be moved so that it
 * overhangs the one after it, and the timeline has to be long enough to reach the
 * last frame of whichever clip ends last.
 */
export function timelineDuration(clips) {
  const list = clipList(clips);
  if (!list.length) return 0;
  return list.reduce((furthest, clip) => Math.max(furthest, clipEnd(clip)), 0);
}

/**
 * Check a proposed trim against the source it came from, and answer with the trim
 * that will actually be used plus the reason if it had to move.
 *
 * Returning a reason rather than throwing matters here: video durations are floats
 * read from metadata, and rounding a 12.34-second clip to one decimal can ask for a
 * trimOut a hundredth past the end. That is not an error worth stopping for, and
 * clamping it silently is not honest either, so the answer carries both.
 */
export function validateTrim(duration, trimIn, trimOut) {
  const dur = Number(duration);
  if (!Number.isFinite(dur) || dur <= 0) {
    return { ok: false, trimIn: 0, trimOut: 0, duration: 0, length: 0, reason: 'that clip has no readable duration yet' };
  }
  const wantedIn = Number(trimIn);
  const wantedOut = Number(trimOut);
  const reasons = [];

  let useIn = Number.isFinite(wantedIn) ? Math.max(0, wantedIn) : 0;
  let useOut = Number.isFinite(wantedOut) ? wantedOut : dur;

  if (useIn >= dur) {
    reasons.push('the in point was at or past the end of the clip, so it moved to just before it');
    useIn = Math.max(0, roundTime(dur - 0.1));
  }
  if (useOut > dur) {
    reasons.push('the out point was past the end of the clip, so it stopped at the end');
    useOut = dur;
  }
  if (useOut <= useIn) {
    reasons.push('the out point has to come after the in point');
    useOut = Math.min(dur, useIn + 0.1);
    if (useOut <= useIn) {
      return { ok: false, trimIn: roundTime(useIn), trimOut: roundTime(useIn), duration: roundTime(dur), length: 0, reason: reasons.join('; ') };
    }
  }
  if (wantedIn < 0) reasons.push('the in point cannot be before the start of the clip');

  useIn = roundTime(useIn);
  useOut = roundTime(useOut);
  return {
    ok: reasons.length === 0,
    trimIn: useIn,
    trimOut: useOut,
    duration: roundTime(dur),
    length: Math.max(0, roundTime(useOut - useIn)),
    reason: reasons.join('; ') || null
  };
}

/**
 * Build a clip for the timeline.
 *
 * `start` defaults to the end of the timeline it is being added to, because the
 * Studio is a sequence: a second clip goes after the first one rather than on top of
 * it. A caller can pass an explicit `start` to overlap or to leave a gap, and that is
 * respected — but the default is the one that makes "Add Video Clip" do what it says.
 */
export function createClip({ id = null, name = 'Clip', duration = 0, start = null, trimIn = 0, trimOut = null } = {}, existing = []) {
  const dur = Number(duration);
  const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 0;
  const checked = validateTrim(safeDur, trimIn, trimOut === null ? safeDur : trimOut);
  const list = clipList(existing);
  const wantedStart = start === null ? timelineDuration(list) : Number(start);
  return {
    id: id === null || id === undefined ? null : String(id),
    name: String(name || 'Clip'),
    duration: checked.duration,
    start: Number.isFinite(wantedStart) && wantedStart > 0 ? roundTime(wantedStart) : 0,
    trimIn: checked.trimIn,
    trimOut: checked.trimOut,
    trimNote: checked.reason
  };
}

/**
 * Replace one clip's timing in a timeline, answering with a new array.
 *
 * Every field is optional and every one is checked: a trim that does not fit the
 * source is corrected rather than stored, and the correction comes back in `note` so
 * the interface can say what it did instead of quietly disagreeing with the slider
 * the person just moved.
 */
export function updateClip(clips, clipId, patch = {}, ripple = false) {
  const list = Array.isArray(clips) ? clips.slice() : [];
  const wanted = String(clipId);
  let note = null;
  for (let i = 0; i < list.length; i++) {
    const clip = list[i];
    if (!isClip(clip) || String(clip.id) !== wanted) continue;
    const dur = Number.isFinite(Number(clip.duration)) ? Number(clip.duration) : 0;
    const wasEnd = clipEnd(clip);
    const wasLength = clipLength(clip);
    const nextTrimIn = patch.trimIn === undefined ? Number(clip.trimIn) : Number(patch.trimIn);
    const nextTrimOut = patch.trimOut === undefined ? Number(clip.trimOut) : Number(patch.trimOut);
    const checked = validateTrim(dur, nextTrimIn, nextTrimOut);
    const notes = [];
    if (checked.reason) notes.push(checked.reason);

    let nextStart = patch.start === undefined ? clipStart(clip) : Number(patch.start);
    if (!Number.isFinite(nextStart) || nextStart < 0) {
      nextStart = 0;
      notes.push('a clip cannot start before the beginning of the timeline');
    }
    // Shortening a clip while it is playing must not leave the playhead outside it,
    // and moving one must not push it off the end of what the scrubber can reach.
    list[i] = Object.assign({}, clip, {
      start: roundTime(nextStart),
      trimIn: checked.trimIn,
      trimOut: checked.trimOut,
      duration: checked.duration
    });
    if (patch.name !== undefined) list[i].name = String(patch.name);

    // Ripple: in a sequence, shortening a clip pulls everything that came after it
    // up behind it, and lengthening one pushes it back. Without this a trim leaves a
    // gap of nothing on the timeline that nobody asked for and the strip shows as an
    // empty stretch. Clips that started *before* the edited one are untouched, and
    // nothing is ever rippled into an overlap or below zero.
    if (ripple) {
      const delta = roundTime(clipLength(list[i]) - wasLength);
      if (delta !== 0) {
        const floorAt = clipEnd(list[i]);
        for (let k = 0; k < list.length; k++) {
          if (k === i || !isClip(list[k])) continue;
          if (clipStart(list[k]) < wasEnd) continue;
          const moved = Math.max(floorAt, roundTime(clipStart(list[k]) + delta));
          list[k] = Object.assign({}, list[k], { start: moved });
        }
        notes.push(delta < 0
          ? `everything after it moved up by ${Math.abs(delta).toFixed(1)}s to close the gap`
          : `everything after it moved back by ${delta.toFixed(1)}s to make room`);
      }
    }
    note = notes.join('; ') || null;
    break;
  }
  return { clips: list, note };
}

/** Take a clip off the timeline. The ones after it keep their positions rather than
 *  closing the gap, because a gap somebody placed on purpose is not an accident —
 *  and `rippleAfter` says whether to close it up instead. */
export function removeClip(clips, clipId, rippleAfter = false) {
  const list = Array.isArray(clips) ? clips.filter(c => isClip(c) && String(c.id) !== String(clipId)) : [];
  if (!rippleAfter) return { clips: list, removed: null };
  const original = Array.isArray(clips) ? clips.filter(isClip) : [];
  const gone = original.find(c => String(c.id) === String(clipId)) || null;
  if (!gone) return { clips: list, removed: null };
  const gapStart = clipStart(gone);
  const gap = clipLength(gone);
  const moved = list.map(clip => (clipStart(clip) >= roundTime(gapStart + gap)
    ? Object.assign({}, clip, { start: roundTime(clipStart(clip) - gap) })
    : clip));
  return { clips: moved, removed: gone };
}

/** Move a clip along the timeline, clamped to zero and returned as a new array. */
export function moveClip(clips, clipId, start) {
  return updateClip(clips, clipId, { start });
}

/* ------------------------------------------------------------- playhead */

/**
 * Which clip the playhead is inside, or null when it is in a gap.
 *
 * The end of the timeline is inclusive: parked exactly on the last frame, the
 * timeline shows that frame rather than going blank, which is what a scrubber at
 * 100% looks like and what an export's final frame is.
 */
export function clipAt(clips, seconds) {
  const list = clipList(clips);
  if (!list.length) return null;
  const at = Number(seconds);
  const t = Number.isFinite(at) ? at : 0;
  const end = timelineDuration(list);
  let found = null;
  for (const clip of list) {
    const s = clipStart(clip);
    const e = clipEnd(clip);
    const within = t >= s && t <= e;
    const holdsFinalFrame = e >= end && t > e;
    if (within || holdsFinalFrame) found = clip;
  }
  return found;
}

/**
 * Does this clip have a frame at this playhead position?
 *
 * Not the same question as `clipAt`, and the difference matters at a handover. This
 * one is inclusive at both ends of the clip's own window, because a clip parked
 * exactly on its out point does have a frame there and seeking it there is correct —
 * so at the instant one clip ends and the next begins, *two* clips answer yes. That
 * is the right answer for `seekPlan`, and the wrong one for deciding what to draw:
 * `clipAt` picks a single owner of the playhead, with the incoming clip winning the
 * tie, so the outgoing one is not composited underneath it. Asking this question
 * about a single clip in isolation is also why it does not delegate to `clipAt`,
 * which holds the final frame once the playhead is past the end of *the timeline* —
 * a lone clip would be its own timeline, and every position after it ended would read
 * as still showing.
 */
export function isClipActive(clip, seconds) {
  return sourceTimeFor(clip, seconds) !== null;
}

/**
 * The source time a clip's video element should be seeked to for a playhead
 * position, or null when the clip is not showing at all.
 *
 * This is the mapping the shared trim could not express: the playhead runs over the
 * timeline, and each clip maps the part of the playhead inside its own window onto
 * its own trimmed range. Two clips at different starts therefore read different
 * source times from one playhead, which is what makes it a sequence.
 */
export function sourceTimeFor(clip, seconds) {
  if (!isClip(clip)) return null;
  const at = Number(seconds);
  if (!Number.isFinite(at)) return null;
  const s = clipStart(clip);
  const e = clipEnd(clip);
  if (at < s || at > e) return null;
  const offset = at - s;
  return roundTime(clampNumber(Number(clip.trimIn) + offset, Number(clip.trimIn), Number(clip.trimOut)));
}

/**
 * Every clip's seek position for one playhead value.
 *
 * Clips outside the window are answered with `null` rather than omitted, so the
 * caller can tell "not showing" from "not on the timeline" and hide the layer
 * instead of leaving the previous frame frozen on the canvas.
 */
export function seekPlan(clips, seconds) {
  const list = Array.isArray(clips) ? clips : [];
  const plan = [];
  for (const clip of list) {
    if (!isClip(clip)) continue;
    plan.push({ id: clip.id === undefined || clip.id === null ? null : String(clip.id), sourceTime: sourceTimeFor(clip, seconds) });
  }
  return plan;
}

/**
 * The range the playhead scrubber needs, given the clips on the timeline.
 *
 * The old scrubber was built with `max: 10` and every write to it went through
 * `Math.min(10, …)`, so a thirty-second clip could not be scrubbed past ten seconds
 * and the badge read 10.0 s while playback carried on beyond it. The range follows
 * the timeline now, and the step widens once the timeline is long, because a fixed
 * 0.1 s step over two minutes is twelve hundred positions on a track a thumb hits.
 */
export function scrubberRange(clips, fallbackSeconds = EMPTY_TIMELINE_SECONDS) {
  const span = timelineDuration(clips);
  const fallback = Number(fallbackSeconds);
  const max = span > 0 ? span : (Number.isFinite(fallback) && fallback > 0 ? roundTime(fallback) : EMPTY_TIMELINE_SECONDS);
  // Seconds per step that would keep the position count inside the budget, widened
  // up to a tenth of a second. Below that the finest step the timeline shows is used.
  const perStep = max / SCRUBBER_MAX_STEPS;
  const step = perStep > 0.1 ? roundTime(Math.ceil(perStep * 10) / 10) : 0.1;
  return { min: 0, max: roundTime(max), step, hasClips: span > 0, seconds: roundTime(max) };
}

/**
 * Bars for drawing the timeline strip, as percentages of its own width.
 *
 * The arithmetic is here rather than in the render so that it can be asserted: a bar
 * whose left and width do not agree with the clip's start and length is a timeline
 * that lies about where things are, and that is invisible in a screenshot test.
 */
export function timelineTracks(clips) {
  const list = clipList(clips);
  const span = timelineDuration(list);
  if (!span) return [];
  return list.map(clip => {
    const s = clipStart(clip);
    const len = clipLength(clip);
    return {
      id: clip.id === undefined || clip.id === null ? null : String(clip.id),
      label: String(clip.name || 'Clip'),
      start: s,
      end: clipEnd(clip),
      length: len,
      leftPct: Number(((s / span) * 100).toFixed(3)),
      widthPct: Number(((len / span) * 100).toFixed(3)),
      overlaps: list.some(other => other !== clip && clipStart(other) < clipEnd(clip) && clipEnd(other) > s)
    };
  });
}

/* --------------------------------------------------------------- export */

/**
 * Choose a container and codec from what this browser actually supports.
 *
 * `isTypeSupported` is passed in rather than read off a global, so the choice can be
 * tested against a Safari-shaped answer and a Chrome-shaped one without a browser.
 * The answer says whether the chosen mime can carry audio at all, because a WebM
 * candidate with no `opus` in it produces a silent file however the tracks are
 * wired — and the Studio used to produce silent files without ever saying so.
 */
export function pickCodec(isTypeSupported) {
  const probe = typeof isTypeSupported === 'function' ? isTypeSupported : () => false;
  for (const candidate of CODEC_CANDIDATES) {
    let supported = false;
    try {
      supported = probe(candidate.mimeType) === true;
    } catch {
      supported = false;
    }
    if (!supported) continue;
    return Object.assign({}, candidate, {
      audioCapable: !!candidate.audioCodec,
      label: candidate.audioCodec
        ? `${candidate.container} · ${candidate.videoCodec} + ${candidate.audioCodec}`
        : `${candidate.container} · ${candidate.videoCodec}`
    });
  }
  return null;
}

/**
 * Work out how long to record, and say why if the answer is not what was asked for.
 *
 * Three things this replaces, all of which were quiet:
 *   — a hard 15-second ceiling that cut long edits off mid-sentence;
 *   — a 1500 ms floor that recorded *past* the end of a short trim, so a 0.5-second
 *     edit exported 1.5 seconds with a second of frozen frame on the end;
 *   — a length taken from the shared trim, which was the last clip added rather than
 *     the timeline.
 *
 * The maximum is still a maximum, and `clamped` says so, because the recording is
 * assembled in memory. A ceiling that announces itself is a limit; one that does not
 * is a surprise at the end of somebody's edit.
 */
export function exportPlan({ clips = null, requestedMs = null, fps = DEFAULT_EXPORT_FPS, maxMs = MAX_EXPORT_MS, minMs = MIN_EXPORT_MS } = {}) {
  const span = timelineDuration(clips);
  const naturalMs = span > 0 ? Math.round(span * 1000) : Math.round(EMPTY_TIMELINE_SECONDS * 1000);
  const asked = Number(requestedMs);
  const wants = Number.isFinite(asked) && asked > 0 ? asked : naturalMs;
  const notes = [];

  const cap = Number.isFinite(Number(maxMs)) && Number(maxMs) > 0 ? Number(maxMs) : MAX_EXPORT_MS;
  const floor = Number.isFinite(Number(minMs)) && Number(minMs) > 0 ? Number(minMs) : MIN_EXPORT_MS;

  let ms = wants;
  let clamped = false;
  if (ms > cap) {
    notes.push(`the timeline is ${(wants / 1000).toFixed(1)}s and the longest recording offered is ${(cap / 1000).toFixed(0)}s, because the whole export is held in this tab's memory before it becomes a file — so this records the first ${(cap / 1000).toFixed(0)}s of it`);
    ms = cap;
    clamped = true;
  }
  if (ms < floor) {
    notes.push(`a recording shorter than ${(floor / 1000).toFixed(2)}s is a container with nothing in it, so this one is ${(floor / 1000).toFixed(2)}s`);
    ms = floor;
    clamped = true;
  }

  const rate = EXPORT_FPS_OPTIONS.some(option => option.fps === Number(fps)) ? Number(fps) : DEFAULT_EXPORT_FPS;
  if (rate !== Number(fps)) notes.push(`${fps} fps is not one of the rates offered, so it records at ${rate}`);

  ms = Math.round(ms);
  return {
    ms,
    seconds: Number((ms / 1000).toFixed(2)),
    fps: rate,
    clamped,
    naturalMs,
    naturalSeconds: Number((naturalMs / 1000).toFixed(2)),
    coversWholeTimeline: !clamped && ms >= naturalMs,
    hasClips: span > 0,
    note: notes.length ? notes.join('. ') : null
  };
}

/**
 * Which clips can contribute audio to the recording.
 *
 * A clip with no audio track, or one the browser has not loaded metadata for, is
 * reported rather than assumed, so the export line can say "sound from 2 of 3 clips"
 * instead of implying that everything on the timeline is in the file.
 */
export function audioPlan(clips) {
  const list = clipList(clips);
  const audible = [];
  const silent = [];
  for (const clip of list) {
    const track = clip && typeof clip === 'object' ? clip.audio : null;
    if (track && typeof track === 'object' && track.readyState !== undefined && Number(track.readyState) < 1) {
      silent.push({ id: clip.id === undefined ? null : String(clip.id), reason: 'not loaded yet' });
    } else if (track) {
      audible.push({ id: clip.id === undefined ? null : String(clip.id) });
    } else {
      silent.push({ id: clip.id === undefined ? null : String(clip.id), reason: 'no audio track' });
    }
  }
  // This note reaches the screen verbatim, both on the timeline line and after an
  // export, so it has to read as English at one clip as well as at three.
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return {
    audible: audible.length,
    silent: silent.length,
    silentClips: silent,
    total: list.length,
    any: audible.length > 0,
    note: audible.length === 0
      ? (list.length ? 'none of the clips on the timeline has an audio track to record' : 'there are no clips on the timeline')
      : (silent.length
        ? `sound from ${audible.length} of ${plural(list.length, 'clip')}`
        : `sound from ${plural(audible.length, 'clip')}, all of them`)
  };
}

/** The filename an export should get, from the container that was actually chosen. */
export function exportFilename(codec, base = 'waffle-studio-edit') {
  const chosen = codec && typeof codec === 'object' ? codec : null;
  const stem = String(base || 'waffle-studio-edit').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'waffle-studio-edit';
  return `${stem}.${chosen && chosen.extension ? chosen.extension : 'webm'}`;
}
