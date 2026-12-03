import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_EXPORT_MS, MAX_EXPORT_MS, EXPORT_FPS_OPTIONS, DEFAULT_EXPORT_FPS, CODEC_CANDIDATES,
  EMPTY_TIMELINE_SECONDS, SCRUBBER_MAX_STEPS, TIME_DECIMALS,
  roundTime, clampNumber, isClip, clipLength, clipStart, clipEnd, timelineDuration,
  validateTrim, createClip, updateClip, removeClip, moveClip,
  clipAt, isClipActive, sourceTimeFor, seekPlan, scrubberRange, timelineTracks,
  pickCodec, exportPlan, audioPlan, exportFilename
} from '../studio-timeline.js';

/** A clip the way the Studio makes one: a real file's duration, appended in order. */
function clip(id, duration, start, trimIn, trimOut) {
  return createClip({ id, name: `Clip ${id}`, duration, start, trimIn, trimOut }, []);
}

/* ===================== the three bugs this module replaces ===================== */

test('the shared trim is gone: adding a second clip does not disturb the first', () => {
  // Before 1.4S4, `Add Video Clip` set two globals, trimIn = 0 and
  // trimOut = the new clip's duration. Adding a second clip therefore discarded
  // whatever trim had been set on the first one, and the timeline's out point became
  // the duration of whichever file was added last rather than anything the person
  // had chosen. Each clip owns its trim now, so the first is untouched.
  const first = createClip({ id: 'a', duration: 30, trimIn: 4, trimOut: 9 }, []);
  assert.equal(first.trimIn, 4);
  assert.equal(first.trimOut, 9);
  assert.equal(first.start, 0, 'the first clip starts at the beginning');

  const second = createClip({ id: 'b', duration: 12 }, [first]);
  assert.equal(first.trimIn, 4, 'adding the second clip did not move the first in point');
  assert.equal(first.trimOut, 9, 'nor its out point');
  assert.equal(second.start, 5, 'and the second clip goes after it, at 9 - 4 = 5 seconds in');
  assert.equal(second.trimOut, 12, 'with its own full duration as its out point');
  assert.equal(timelineDuration([first, second]), 17, 'so the timeline is 5 + 12 seconds long');
});

test('two clips are a sequence, not two playbacks starting at the same instant', () => {
  // The old playhead seeked every clip to the same absolute source time, so a second
  // clip did not extend the edit — it covered the first one and both ran from zero.
  const a = createClip({ id: 'a', duration: 20, trimIn: 2, trimOut: 6 }, []);
  const b = createClip({ id: 'b', duration: 20, trimIn: 10, trimOut: 14 }, [a]);
  assert.equal(b.start, 4, 'b starts where a ends');

  assert.equal(clipAt([a, b], 0).id, 'a');
  assert.equal(clipAt([a, b], 3.9).id, 'a');
  assert.equal(clipAt([a, b], 4).id, 'b', 'the handover is at b’s start');
  assert.equal(clipAt([a, b], 7.9).id, 'b');

  // One playhead, two different source times, each inside its own trim window.
  assert.equal(sourceTimeFor(a, 0), 2, 'a is at its in point when the playhead is at zero');
  assert.equal(sourceTimeFor(a, 2), 4);
  assert.equal(sourceTimeFor(b, 4), 10, 'b is at its in point when the playhead reaches it');
  assert.equal(sourceTimeFor(b, 6), 12, 'not at the same source time as a at playhead 6');
  assert.equal(sourceTimeFor(a, 6), null, 'and a is not showing at all by then');
});

test('the export ceiling is not fifteen seconds, and the floor does not over-record', () => {
  // Math.max(1500, Math.min(15000, (trimOut - trimIn) * 1000)) did two quiet things:
  // it cut a long edit to fifteen seconds, and it stretched a short one to 1.5 s,
  // which recorded past the end of the trim and froze the last frame on the tail.
  const long = createClip({ id: 'a', duration: 90 }, []);
  assert.equal(exportPlan({ clips: [long] }).ms, 90000, 'a ninety-second timeline records for ninety seconds');
  assert.equal(exportPlan({ clips: [long] }).coversWholeTimeline, true);

  const short = createClip({ id: 'b', duration: 2, trimIn: 0, trimOut: 0.5 }, []);
  const plan = exportPlan({ clips: [short] });
  assert.equal(plan.ms, 500, 'a half-second trim records for half a second, not 1.5');
  assert.equal(plan.clamped, false, 'and nothing about that was a clamp');
  assert.ok(500 > MIN_EXPORT_MS, 'the floor is below it, which is why it did not move');
});

/* ============================== clip arithmetic ============================== */

test('timeline length is the furthest end, not the sum and not the last clip', () => {
  const a = createClip({ id: 'a', duration: 10, start: 0, trimIn: 0, trimOut: 4 }, []);
  const b = createClip({ id: 'b', duration: 10, start: 2, trimIn: 0, trimOut: 9 }, []);
  assert.equal(clipLength(a), 4);
  assert.equal(clipEnd(a), 4);
  assert.equal(clipEnd(b), 11, 'b overhangs a');
  assert.equal(timelineDuration([a, b]), 11, 'so the timeline reaches the furthest end');
  assert.notEqual(timelineDuration([a, b]), clipLength(a) + clipLength(b), 'which is not the sum');
  assert.equal(timelineDuration([b, a]), 11, 'and does not depend on the order they are held in');
  assert.equal(timelineDuration([]), 0, 'an empty timeline has no length');
  assert.equal(timelineDuration(null), 0, 'and neither does a missing one');
});

test('rounding is one decimal everywhere a time is shown or compared', () => {
  assert.equal(TIME_DECIMALS, 1);
  assert.equal(roundTime(0.1 + 0.2), 0.3, 'so 0.1 + 0.2 does not decide whether a clip is inside its window');
  assert.equal(roundTime(NaN), 0);
  assert.equal(roundTime(Infinity), 0);
  assert.equal(roundTime(-0.04), 0);
  assert.equal(clampNumber(5, 1, 3), 3);
  assert.equal(clampNumber(0, 1, 3), 1);
  assert.equal(clampNumber(NaN, 1, 3), 1, 'a NaN clamps to the low end rather than propagating');
  assert.equal(clampNumber(5, 9, 2), 9, 'and an inverted range answers its low end');
});

test('a clip is only a clip if its out point is after its in point', () => {
  assert.equal(isClip({ trimIn: 0, trimOut: 4 }), true);
  assert.equal(isClip({ trimIn: 4, trimOut: 4 }), false, 'zero length is not a clip');
  assert.equal(isClip({ trimIn: 4, trimOut: 2 }), false, 'nor is a reversed one');
  assert.equal(isClip({ trimIn: 0 }), false);
  assert.equal(isClip(null), false);
  assert.equal(isClip('nope'), false);
  assert.equal(clipLength({ trimIn: 4, trimOut: 2 }), 0);
  assert.equal(clipStart({ start: -3 }), 0, 'a clip cannot start before the timeline does');
  assert.equal(clipStart({}), 0);
});

/* ================================ trimming ================================= */

test('a trim that does not fit its source is corrected, and the correction is reported', () => {
  const over = validateTrim(12.34, 0, 12.4);
  assert.equal(over.trimOut, 12.3, 'rounded to the precision the timeline works at');
  assert.equal(over.ok, false);
  assert.match(over.reason, /past the end of the clip/);

  const reversed = validateTrim(10, 6, 3);
  assert.equal(reversed.ok, false);
  assert.equal(reversed.trimOut, 6.1, 'pushed just past the in point rather than rejected outright');
  assert.match(reversed.reason, /after the in point/);

  const inPastEnd = validateTrim(5, 9, 10);
  assert.equal(inPastEnd.ok, false);
  assert.equal(inPastEnd.trimIn, 4.9, 'the in point moves to just before the end');
  assert.match(inPastEnd.reason, /at or past the end/);

  const negative = validateTrim(8, -2, 4);
  assert.equal(negative.trimIn, 0);
  assert.match(negative.reason, /before the start of the clip/);

  const fine = validateTrim(20, 3, 9);
  assert.equal(fine.ok, true);
  assert.equal(fine.reason, null, 'a valid trim has nothing to explain');
  assert.equal(fine.length, 6);

  const noDuration = validateTrim(0, 0, 5);
  assert.equal(noDuration.ok, false);
  assert.match(noDuration.reason, /no readable duration/, 'which is what a file whose metadata has not loaded looks like');
});

test('updating a clip answers with a new array and the note explaining any correction', () => {
  const a = createClip({ id: 'a', duration: 20, trimIn: 0, trimOut: 10 }, []);
  const before = [a];

  const moved = updateClip(before, 'a', { start: 3.44 });
  assert.notEqual(moved.clips, before, 'a new array, so the caller cannot mutate the old one by accident');
  assert.equal(moved.clips[0].start, 3.4, 'rounded to the timeline’s precision');
  assert.equal(moved.note, null, 'and nothing needed correcting');
  assert.equal(before[0].start, 0, 'the original is untouched');

  const bad = updateClip(before, 'a', { start: -4 });
  assert.equal(bad.clips[0].start, 0);
  assert.match(bad.note, /cannot start before the beginning/);

  const overTrim = updateClip(before, 'a', { trimOut: 99 });
  assert.equal(overTrim.clips[0].trimOut, 20, 'stopped at the end of the source');
  assert.match(overTrim.note, /past the end of the clip/);

  const untouched = updateClip(before, 'not-there', { start: 5 });
  assert.deepEqual(untouched.clips, before, 'an unknown id changes nothing');
  assert.equal(untouched.note, null);

  const partial = updateClip(before, 'a', { name: 'Sunrise' });
  assert.equal(partial.clips[0].name, 'Sunrise');
  assert.equal(partial.clips[0].trimOut, 10, 'and a rename leaves the timing alone');

  assert.equal(moveClip(before, 'a', 6).clips[0].start, 6, 'moveClip is updateClip with one field');
});

test('trimming a clip in a sequence ripples what came after it', () => {
  const a = createClip({ id: 'a', duration: 30 }, []);
  const b = createClip({ id: 'b', duration: 12 }, [a]);
  const c = createClip({ id: 'c', duration: 5 }, [a, b]);
  assert.deepEqual([a.start, b.start, c.start], [0, 30, 42]);
  assert.equal(timelineDuration([a, b, c]), 47);

  // Without a ripple, shortening the first clip leaves five seconds of nothing on the
  // timeline that nobody asked for, and the strip shows it as an empty stretch.
  const rippled = updateClip([a, b, c], 'a', { trimOut: 25 }, true);
  assert.equal(rippled.clips[0].trimOut, 25);
  assert.deepEqual(rippled.clips.map(x => x.start), [0, 25, 37], 'everything after it moved up by five seconds');
  assert.equal(timelineDuration(rippled.clips), 42, 'so the timeline shortened with it');
  assert.match(rippled.note, /moved up by 5\.0s/);

  const grown = updateClip(rippled.clips, 'a', { trimOut: 30 }, true);
  assert.deepEqual(grown.clips.map(x => x.start), [0, 30, 42], 'and pushed back when it grows again');
  assert.match(grown.note, /moved back by 5\.0s/);

  const plain = updateClip([a, b, c], 'a', { trimOut: 25 }, false);
  assert.deepEqual(plain.clips.map(x => x.start), [0, 30, 42], 'without a ripple the gap is left where it is');
  assert.equal(timelineDuration(plain.clips), 47, 'and the timeline does not shorten');
  assert.equal(plain.note, null, 'with nothing to report');

  const moved = updateClip([a, b, c], 'b', { start: 60 }, true);
  assert.deepEqual(moved.clips.map(x => x.start), [0, 60, 42],
    'moving a clip never ripples, because placing one somewhere is a choice about exactly where it goes');

  const squashed = updateClip([a, b], 'a', { trimOut: 0.5 }, true);
  assert.equal(squashed.clips[1].start, 0.5, 'a big trim closes the next clip right up behind it');
  assert.ok(squashed.clips[1].start >= clipEnd(squashed.clips[0]), 'and a ripple never creates an overlap');
  assert.ok(squashed.clips.every(x => x.start >= 0), 'nor pushes anything below zero');

  const early = createClip({ id: 'e', duration: 8, start: 0, trimIn: 0, trimOut: 4 }, []);
  const late = createClip({ id: 'l', duration: 8, start: 10, trimIn: 0, trimOut: 4 }, []);
  const backwards = updateClip([early, late], 'l', { trimOut: 8 }, true);
  assert.equal(backwards.clips[0].start, 0, 'a clip that starts before the edited one is never moved');
  assert.equal(timelineDuration(backwards.clips), 18);
});

test('removing a clip can leave the gap or close it up, and says which', () => {
  const a = createClip({ id: 'a', duration: 5 }, []);
  const b = createClip({ id: 'b', duration: 5 }, [a]);
  const c = createClip({ id: 'c', duration: 5 }, [a, b]);
  assert.deepEqual([a.start, b.start, c.start], [0, 5, 10]);

  const kept = removeClip([a, b, c], 'b');
  assert.deepEqual(kept.clips.map(x => x.id), ['a', 'c']);
  assert.deepEqual(kept.clips.map(x => x.start), [0, 10], 'c stays where it was, so the gap is visible');
  assert.equal(kept.removed, null);

  const rippled = removeClip([a, b, c], 'b', true);
  assert.deepEqual(rippled.clips.map(x => x.start), [0, 5], 'and with a ripple c closes up behind a');
  assert.equal(rippled.removed.id, 'b', 'naming what was taken out');
  assert.equal(timelineDuration(rippled.clips), 10);

  const missing = removeClip([a, b, c], 'zzz', true);
  assert.deepEqual(missing.clips.map(x => x.id), ['a', 'b', 'c'], 'an unknown id removes nothing');
  assert.equal(missing.removed, null);
});

/* =============================== the playhead =============================== */

test('the playhead shows one clip, or nothing in a gap, or the last frame at the end', () => {
  const a = createClip({ id: 'a', duration: 5, trimIn: 0, trimOut: 3 }, []);
  const b = createClip({ id: 'b', duration: 5, start: 6, trimIn: 1, trimOut: 4 }, []);
  const timeline = [a, b];
  assert.equal(timelineDuration(timeline), 9);

  assert.equal(clipAt(timeline, 1).id, 'a');
  assert.equal(clipAt(timeline, 4.5), null, 'inside the gap nobody is showing');
  assert.equal(clipAt(timeline, 6).id, 'b');
  assert.equal(clipAt(timeline, 9).id, 'b', 'parked on the final frame, that frame is what shows');
  assert.equal(clipAt(timeline, 99).id, 'b', 'past the end the last clip holds its final frame');
  assert.equal(clipAt([], 1), null);
  assert.equal(clipAt(timeline, NaN).id, 'a', 'a NaN playhead is treated as zero rather than showing nothing');

  assert.equal(isClipActive(a, 1), true);
  assert.equal(isClipActive(a, 5), false);
  assert.equal(isClipActive(b, 5), false);
});

test('when two clips overlap, the one added later is the one on top', () => {
  const a = createClip({ id: 'a', duration: 10, start: 0, trimIn: 0, trimOut: 6 }, []);
  const b = createClip({ id: 'b', duration: 10, start: 3, trimIn: 0, trimOut: 6 }, []);
  assert.equal(clipAt([a, b], 4).id, 'b', 'which is the order the canvas draws layers in');
  assert.equal(clipAt([b, a], 4).id, 'a', 'so holding them the other way round swaps it');
  assert.equal(timelineTracks([a, b])[0].overlaps, true, 'and the strip can show that they overlap');
  assert.equal(timelineTracks([a, b])[1].overlaps, true);
});

test('source times are clamped inside the clip’s own trim window', () => {
  const a = createClip({ id: 'a', duration: 30, start: 2, trimIn: 5, trimOut: 9 }, []);
  assert.equal(sourceTimeFor(a, 2), 5, 'the in point at the clip’s own start');
  assert.equal(sourceTimeFor(a, 4), 7);
  assert.equal(sourceTimeFor(a, 6), 9, 'the out point at the clip’s end');
  assert.equal(sourceTimeFor(a, 1), null, 'before the clip starts there is no source time');
  assert.equal(sourceTimeFor(a, 7), null, 'nor after it ends');
  assert.equal(sourceTimeFor(a, NaN), null);
  assert.equal(sourceTimeFor({ trimIn: 4, trimOut: 2 }, 1), null, 'and not for something that is not a clip');
});

test('the seek plan answers every clip, so "not showing" is not "not on the timeline"', () => {
  const a = createClip({ id: 'a', duration: 10, trimIn: 0, trimOut: 4 }, []);
  const b = createClip({ id: 'b', duration: 10, start: 4, trimIn: 2, trimOut: 6 }, []);
  const plan = seekPlan([a, b], 5);
  assert.deepEqual(plan, [
    { id: 'a', sourceTime: null },
    { id: 'b', sourceTime: 3 }
  ], 'a is on the timeline and not showing, which the caller has to be able to tell apart');
  assert.equal(seekPlan([a, b], 2)[0].sourceTime, 2);
  assert.equal(seekPlan([], 2).length, 0);
  assert.equal(seekPlan([a, { trimIn: 4, trimOut: 2 }], 2).length, 1, 'and a malformed clip is skipped rather than throwing');
});

/* ================================ the scrubber =============================== */

test('the scrubber range follows the timeline instead of stopping at ten seconds', () => {
  // The old one was built with max: 10 and every write went through Math.min(10, …),
  // so a thirty-second clip could not be scrubbed past ten and the badge read 10.0 s
  // while playback carried on beyond it.
  const long = createClip({ id: 'a', duration: 30 }, []);
  const range = scrubberRange([long]);
  assert.equal(range.max, 30, 'a thirty-second clip can be scrubbed to thirty seconds');
  assert.equal(range.min, 0);
  assert.equal(range.hasClips, true);

  const empty = scrubberRange([]);
  assert.equal(empty.max, EMPTY_TIMELINE_SECONDS, 'an empty timeline still has somewhere to put the playhead');
  assert.equal(empty.hasClips, false);
  assert.equal(scrubberRange([], 4).max, 4, 'and a caller can say what that fallback is');
  assert.equal(scrubberRange([], -3).max, EMPTY_TIMELINE_SECONDS, 'but not a nonsense one');

  const two = createClip({ id: 'b', duration: 4 }, [long]);
  assert.equal(scrubberRange([long, two]).max, 34, 'it is the whole timeline, not the last clip');
});

test('the step widens on a long timeline rather than giving the thumb a thousand targets', () => {
  assert.equal(scrubberRange([createClip({ id: 'a', duration: 10 }, [])]).step, 0.1);
  const twoMinutes = createClip({ id: 'b', duration: 120 }, []);
  const range = scrubberRange([twoMinutes]);
  assert.equal(range.max, 120);
  assert.ok(range.step > 0.1, `a two-minute timeline uses a coarser step than 0.1 s (got ${range.step})`);
  assert.ok(range.max / range.step <= SCRUBBER_MAX_STEPS + 1,
    `and stays near the ${SCRUBBER_MAX_STEPS}-step budget: ${range.max / range.step}`);
  assert.equal(scrubberRange([createClip({ id: 'c', duration: 24 }, [])]).step, 0.1, '24 s still scrubs in tenths');
});

/* ============================= the timeline strip ============================ */

test('the strip’s bars agree with the clips they stand for', () => {
  const a = createClip({ id: 'a', name: 'Sunrise', duration: 10, trimIn: 0, trimOut: 4 }, []);
  const b = createClip({ id: 'b', name: 'Syrup', duration: 10, start: 4, trimIn: 2, trimOut: 8 }, []);
  const tracks = timelineTracks([a, b]);
  assert.equal(tracks.length, 2);
  assert.deepEqual(tracks.map(t2 => t2.id), ['a', 'b']);
  assert.deepEqual(tracks.map(t2 => t2.label), ['Sunrise', 'Syrup']);

  assert.equal(tracks[0].leftPct, 0);
  assert.equal(tracks[0].widthPct, 40, 'four seconds of a ten-second timeline');
  assert.equal(tracks[1].leftPct, 40, 'starting where the first one ends');
  assert.equal(tracks[1].widthPct, 60);
  const total = tracks.reduce((sum, bar) => sum + bar.widthPct, 0);
  assert.ok(Math.abs(total - 100) < 0.01, `the bars fill the strip exactly (${total})`);
  assert.equal(tracks[0].overlaps, false);
  assert.deepEqual(timelineTracks([]), [], 'and an empty timeline draws nothing');
});

/* ================================== codecs ================================== */

test('the codec is chosen from what the browser supports, not assumed', () => {
  const chrome = mime => mime.startsWith('video/webm');
  const chosen = pickCodec(chrome);
  assert.equal(chosen.mimeType, 'video/webm;codecs=vp9,opus', 'best first');
  assert.equal(chosen.container, 'WebM');
  assert.equal(chosen.videoCodec, 'VP9');
  assert.equal(chosen.audioCodec, 'opus');
  assert.equal(chosen.extension, 'webm');
  assert.equal(chosen.audioCapable, true);
  assert.match(chosen.label, /VP9 \+ opus/);

  // Safari answers no to WebM and yes to MP4, so the same code path has to reach a
  // different container — and a different extension on the file it writes.
  const safari = mime => mime.startsWith('video/mp4');
  const mp4 = pickCodec(safari);
  assert.equal(mp4.container, 'MP4');
  assert.equal(mp4.extension, 'mp4');
  assert.equal(mp4.videoCodec, 'H.264');
  assert.equal(mp4.audioCapable, true);

  const vp9Only = mime => mime === 'video/webm;codecs=vp9';
  const silent = pickCodec(vp9Only);
  assert.equal(silent.mimeType, 'video/webm;codecs=vp9');
  assert.equal(silent.audioCapable, false, 'a mime with no audio codec cannot carry sound however the tracks are wired');
  assert.equal(silent.audioCodec, null);
  assert.ok(!silent.label.includes('+'), 'and its label does not advertise one');

  assert.equal(pickCodec(() => false), null, 'nothing supported means no file, which the caller has to say');
  assert.equal(pickCodec(undefined), null);
  assert.equal(pickCodec(() => { throw new Error('nope'); }), null, 'and a probe that throws is a no, not a crash');
  assert.ok(CODEC_CANDIDATES.length >= 5);
  assert.ok(CODEC_CANDIDATES.every(c2 => c2.mimeType && c2.container && c2.extension));
});

/* ================================== export ================================== */

test('the export plan says what it will record, and why when that is not what was asked', () => {
  const a = createClip({ id: 'a', duration: 6 }, []);
  const plain = exportPlan({ clips: [a] });
  assert.equal(plain.ms, 6000);
  assert.equal(plain.seconds, 6);
  assert.equal(plain.fps, DEFAULT_EXPORT_FPS);
  assert.equal(plain.clamped, false);
  assert.equal(plain.note, null, 'an ordinary export has nothing to explain');
  assert.equal(plain.coversWholeTimeline, true);

  const explicit = exportPlan({ clips: [a], requestedMs: 3000 });
  assert.equal(explicit.ms, 3000, 'a length asked for is a length used');
  assert.equal(explicit.coversWholeTimeline, false, 'and the plan knows it does not cover the timeline');

  const over = exportPlan({ clips: [createClip({ id: 'b', duration: 300 }, [])] });
  assert.equal(over.ms, MAX_EXPORT_MS);
  assert.equal(over.clamped, true);
  assert.match(over.note, /held in this tab's memory/, 'the reason is the memory, and it is stated');
  assert.match(over.note, /first 120s/, 'as is exactly what will be recorded');
  assert.equal(over.coversWholeTimeline, false);

  const tiny = exportPlan({ clips: [createClip({ id: 'c', duration: 1, trimIn: 0, trimOut: 0.05 }, [])] });
  assert.equal(tiny.ms, MIN_EXPORT_MS);
  assert.equal(tiny.clamped, true);
  assert.match(tiny.note, /container with nothing in it/);

  const none = exportPlan({ clips: [] });
  assert.equal(none.ms, EMPTY_TIMELINE_SECONDS * 1000, 'a photo edit still records, for the fallback length');
  assert.equal(none.hasClips, false);
  assert.equal(none.naturalSeconds, EMPTY_TIMELINE_SECONDS);

  assert.deepEqual(EXPORT_FPS_OPTIONS.map(o => o.fps), [24, 30, 60]);
  const odd = exportPlan({ clips: [a], fps: 47 });
  assert.equal(odd.fps, DEFAULT_EXPORT_FPS, 'a rate that is not offered falls back');
  assert.match(odd.note, /not one of the rates offered/);
  for (const option of EXPORT_FPS_OPTIONS) {
    assert.equal(exportPlan({ clips: [a], fps: option.fps }).fps, option.fps, `${option.fps} fps is honoured`);
  }
  assert.equal(exportPlan({ clips: [a], maxMs: 2000 }).ms, 2000, 'and the ceiling itself is a parameter, not a constant baked in');
});

test('the audio plan reports what can actually be heard in the file', () => {
  const silentClip = createClip({ id: 'a', duration: 5 }, []);
  const withAudio = Object.assign(createClip({ id: 'b', duration: 5 }, []), { audio: { readyState: 2 } });
  const notLoaded = Object.assign(createClip({ id: 'c', duration: 5 }, []), { audio: { readyState: 0 } });

  assert.equal(audioPlan([]).any, false);
  assert.match(audioPlan([]).note, /no clips on the timeline/);

  const none = audioPlan([silentClip]);
  assert.equal(none.audible, 0);
  assert.equal(none.silent, 1);
  assert.equal(none.any, false);
  assert.match(none.note, /none of the clips on the timeline has an audio track/,
    'which is what recording a canvas stream alone gives you');
  assert.equal(none.silentClips[0].reason, 'no audio track', 'and the per-clip reason is still there');

  const mixed = audioPlan([silentClip, withAudio, notLoaded]);
  assert.equal(mixed.audible, 1);
  assert.equal(mixed.silent, 2);
  assert.equal(mixed.total, 3);
  assert.equal(mixed.any, true);
  assert.equal(mixed.note, 'sound from 1 of 3 clips');
  assert.deepEqual(mixed.silentClips.map(s => s.reason).sort(), ['no audio track', 'not loaded yet']);

  const all = audioPlan([withAudio, Object.assign(createClip({ id: 'd', duration: 2 }, []), { audio: { readyState: 4 } })]);
  assert.equal(all.note, 'sound from 2 clips, all of them');
  const one = audioPlan([withAudio]);
  assert.equal(one.note, 'sound from 1 clip, all of them', 'and it reads as English at one clip');
  const oneOf = audioPlan([withAudio, silentClip]);
  assert.equal(oneOf.note, 'sound from 1 of 2 clips');
});

test('the filename follows the container that was really chosen', () => {
  assert.equal(exportFilename(pickCodec(() => true)), 'waffle-studio-edit.webm');
  assert.equal(exportFilename(pickCodec(mime => mime.startsWith('video/mp4'))), 'waffle-studio-edit.mp4');
  assert.equal(exportFilename(null), 'waffle-studio-edit.webm', 'with no codec it still names a file');
  assert.equal(exportFilename({ extension: 'mp4' }, 'My Edit!'), 'My-Edit.mp4', 'punctuation in a stem becomes a hyphen');
  assert.equal(exportFilename({ extension: 'webm' }, '///'), 'waffle-studio-edit.webm', 'and a stem of only punctuation falls back');
});
