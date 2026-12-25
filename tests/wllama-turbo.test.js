// The prompt batch the WLlama loader is asked for. It used to be a switch in the Backup
// Kitchen's settings — "Experimental WLlama Optimizations", off by default, one row of
// markup, one preference, one number — and in 1.4.7 the switch went away and the bigger
// batch became what everybody gets.
//
// The interesting failures here are all silent, and they changed shape with the switch.
// A knob that is on by default changes what every visitor gets without anybody asking
// for it, so the number itself has to be pinned rather than trusted. A knob that touches
// `n_ctx` quietly invalidates every fit check in waffle-browser-ai.js, because those
// checks budget prompt+reply against the window. And a batch that is four times the
// loader's own working set is a batch that a small heap can fail to load at all — which
// is why the retry is pinned as hard as the number: with no button left to turn it down,
// a device that cannot hold it has to be retried instead of failed, and a retry that
// quietly never fires is indistinguishable from a kitchen that stopped loading models.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  wllamaBatch,
  WLLAMA_SHIPPED_BATCH,
  WLLAMA_BATCH_TIMES
} from '../waffle-browser-ai.js';

const appSrc = fs.readFileSync('app.js', 'utf8');
const aiSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');

/* ------------------------- what the number is now ------------------------- */

test('the bigger batch is what everybody gets, and it is four times the loader own', () => {
  assert.deepEqual(WLLAMA_SHIPPED_BATCH, { gpu: 256, cpu: 128 },
    'what llama.cpp ships with, written down once rather than repeated at each call');
  assert.equal(WLLAMA_BATCH_TIMES, 4, 'and the multiple this kitchen asks for');
  assert.equal(wllamaBatch(true), 1024, 'four times 256 on the WebGPU path');
  assert.equal(wllamaBatch(false), 512, 'four times 128 on the single-threaded CPU path');
  assert.equal(wllamaBatch(true), WLLAMA_SHIPPED_BATCH.gpu * WLLAMA_BATCH_TIMES,
    'both read out of the same two numbers, so neither can drift from the other');
});

test('the shipped numbers are reachable, because that is what the retry falls back to', () => {
  assert.equal(wllamaBatch(true, false), WLLAMA_SHIPPED_BATCH.gpu, 'the GPU path, unboosted');
  assert.equal(wllamaBatch(false, false), WLLAMA_SHIPPED_BATCH.cpu, 'and the CPU path');
  assert.ok(wllamaBatch(true, false) < wllamaBatch(true), 'so unboosted really is smaller');
  // Pinned as a default rather than as two call shapes, because the loader passes one
  // argument in the ordinary case and a default that was `false` would silently put the
  // switch back the other way up.
  assert.equal(wllamaBatch.length, 1, 'the second argument has a default, so the loader can ask without it');
});

test('the batch and the window stay separate numbers, whoever is allowed to move them', () => {
  // This test used to read "the context window is not part of this, and never was", because
  // `n_ctx` was the number every fit check budgets against and letting a batch control drift
  // into it would have quietly invalidated the reliability proofs.
  //
  // 1.4.8.5 did make the window movable, so the invariant had to move from "these never mix"
  // to "these never mix *badly*": the window is now resolved once and used by the fit, the
  // reply clamp and the loader alike, and the batch is taken down with it when the window is
  // small, because llama.cpp refuses a batch larger than the context it is processed in.
  assert.match(aiSrc, /n_ctx: loadCtx,/, 'the context window comes from the resolver');
  assert.match(aiSrc, /const fitWindow = contextWindowFor\(WLAMA_CTX_CPU/,
    'and the fit asks the same function, not its own copy of the number');
  assert.match(aiSrc, /n_batch: Math\.min\(wllamaBatch\(gpu, batchBoost\), loadCtx\),/,
    'the batch comes from this function, capped by the window');
  assert.ok(!/wllamaBatch\([^)]*WLAMA_CTX/.test(aiSrc), 'but never by reading a context constant directly');
  const ctxGpu = Number(/const WLAMA_CTX_GPU = (\d+);/.exec(aiSrc)[1]);
  const ctxCpu = Number(/const WLAMA_CTX_CPU = (\d+);/.exec(aiSrc)[1]);
  assert.ok(ctxGpu > wllamaBatch(true), 'a batch is still smaller than the window it is processed inside');
  assert.ok(ctxCpu > wllamaBatch(false), 'on the CPU path too, where both numbers are smallest');
});

/* --------------------- what keeps an always-on batch safe --------------------- */

test('a load the bigger batch broke is retried with the shipped one, in the same turn', () => {
  const loopAt = aiSrc.indexOf('  let loadOutcome = null;');
  assert.ok(loopAt > 0, 'the load loop is where this lives');
  const loop = aiSrc.slice(loopAt, aiSrc.indexOf('if (!loadedHere) throw lastErr', loopAt));

  assert.match(loop, /let batchBoost = true;/, 'every turn starts with the bigger batch');
  assert.match(loop, /for \(let attempt = 0; attempt < 3 && !loadedHere; attempt\+\+\)/,
    'and the loop has room for three attempts: the GPU backend, then the batch');
  assert.match(loop, /if \(batchBoost && looksLikeHeapPressure\(err\)\) \{\n        batchBoost = false;/,
    'a failure that reads as the heap gives the batch up rather than giving up');
  assert.match(loop, /The bigger prompt batch did not fit/, 'and says so, because a slower first token is a thing somebody will notice');
  // The order matters: a GPU backend that died mid-load says "abort", which wants the CPU
  // build and not a smaller batch, and taking the batch branch first would spend the
  // retry on the wrong thing.
  assert.ok(loop.indexOf('looksLikeGpuAbort(err)') < loop.indexOf('looksLikeHeapPressure(err)'),
    'the GPU check comes first');
  assert.match(loop, /throw lastErr;/, 'and a failure that is neither still ends the turn');
});

test('the classifier that decides is broad on purpose, and says why', () => {
  const fn = aiSrc.slice(aiSrc.indexOf('function looksLikeHeapPressure(err) {'));
  const body = fn.slice(0, fn.indexOf('\n}'));
  assert.match(body, /wllamaNativeLog\.slice\(-6\)/,
    'it reads the loader own last lines and not only the thrown message, because the useful words are usually in the log');
  for (const word of ['out of memory', 'bad_alloc', 'heap', 'mmap', 'not enough']) {
    assert.ok(body.includes(word), `and it recognises "${word}", which is one of the shapes this arrives in`);
  }
  const doc = aiSrc.slice(aiSrc.lastIndexOf('/**', aiSrc.indexOf('function looksLikeHeapPressure(err) {')),
    aiSrc.indexOf('function looksLikeHeapPressure(err) {'));
  assert.match(doc, /false positive costs/, 'the trade is written down where the next reader will see it');
  assert.match(doc, /errs towards retrying/, 'and so is which way it errs');
});

test('what actually loaded is recorded, so a slower turn can be explained afterwards', () => {
  assert.match(aiSrc, /wllamaLoadedFile = `\$\{targetKey\}:\$\{useGpu\}\$\{batchBoost \? '' : ':shipped-batch'\}`;/,
    'the slot key says whether the shipped batch was what ran');
});

/* ---------------------- what went away with the switch ---------------------- */

test('the switch is gone from every file that used to carry it', () => {
  for (const name of ['getWllamaTurbo', 'setWllamaTurbo', 'KEY_WLLAMA_TURBO', 'bite-ai-wllama-turbo']) {
    assert.ok(!aiSrc.includes(name), `${name} is not in the module that stored it`);
    assert.ok(!appSrc.includes(name), `and not in the file that drew the button for it`);
  }
  for (const name of ['settings-wllama-turbo', 'settings-wllama-exp', 'Bigger prompt batches']) {
    assert.ok(!appSrc.includes(name), `${name} is not in the settings markup or its drawing code`);
  }
  assert.ok(!css.includes('.settings-exp-wrap'), 'and the class that only ever wrapped it has no rule left');
  // The heading is gone from the markup, and the one surviving mention is a comment
  // saying why the row is not there — which is worth more than silence, because the
  // alternative is somebody re-adding a switch for a number that no longer moves.
  assert.ok(!appSrc.includes('>Experimental WLlama Optimizations</div>'),
    'with no heading drawn for a control that does not exist');
  assert.equal(appSrc.split('Experimental WLlama Optimizations').length - 1, 1,
    'and the only mention left is the comment where the row used to be');
  assert.match(appSrc, /<!-- There was an "Experimental WLlama Optimizations" row here/,
    'which says what went and why');
});

test('the note class stays, because something else still uses it', () => {
  // Deleting a class because its first user went away is how a second user loses its
  // layout. The potato-mode row still says what its switch costs underneath it.
  assert.match(css, /\.settings-sub-note \{/, 'the note is still styled');
  assert.match(appSrc, /class="settings-sub-note"/, 'and still drawn');
  const note = css.slice(css.indexOf('.settings-sub-note {'));
  assert.match(note.slice(0, note.indexOf('}')), /max-width: 46ch/, 'still a reading measure rather than a full-width line');
});

test('nothing else in the kitchen reads a batch preference', () => {
  // The whole point of removing the switch is that there is one number and no way to
  // disagree with it. A second reader of a stored preference would be a second switch.
  assert.equal(aiSrc.split('wllamaBatch(').length - 1, 2, 'the function and its one call in the loader');
  assert.equal(appSrc.split('wllamaBatch').length - 1, 0, 'and the settings file does not touch it at all');
  assert.ok(!/readPref\([^)]*turbo/i.test(aiSrc), 'no preference is read for it');
});
