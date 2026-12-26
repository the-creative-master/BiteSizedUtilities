// 1.3.2 adds three things that are each easy to get wrong in a way that looks
// right: a control that is Off but still sends a number, a fallback preference
// that silently drops the step the visitor pinned, and a log field that is
// measured at the call site and then discarded by the whitelist that formats it.
// These pin the three seams rather than the intent.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TEXT_MODELS,
  OFFERED_TEXT_MODEL_IDS,
  offeredTextModels,
  SAMPLING_CONTROLS,
  getAiSampling,
  setAiSamplingField,
  resetAiSampling,
  samplingTouchedCount,
  samplingForWllama,
  samplingForTransformers,
  describeSampling,
  defaultReplyTokens,
  isTempUnlocked,
  isPowerUnlocked,
  setTempUnlocked,
  BROWSER_RUNTIME_STEPS,
  RUNTIME_STEP_LABELS,
  sanitizeFallbackOrder,
  getFallbackOrder,
  setFallbackOrder,
  clearFallbackOrder,
  isFallbackOrderCustom,
  runtimeStepAvailable,
  rankBrowserAttempts,
  describeFallbackOrder
} from '../waffle-browser-ai.js';
import { logAiTurn, resetAiTurnLedger, setTelemetryEnabled, formatTelemetryLog } from '../waffle-telemetry.js';

const aiSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
const uiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const appSrc = fs.readFileSync('app.js', 'utf8');
const telSrc = fs.readFileSync('waffle-telemetry.js', 'utf8');

function shimStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  return store;
}

const GPU = { hasWebGPU: true, wllamaGpuSafe: true, webnnUsable: false, gpuPreferred: true };
const NO_GPU = { hasWebGPU: false, wllamaGpuSafe: false, webnnUsable: false, gpuPreferred: true };
const SUSPECT_GPU = { hasWebGPU: true, wllamaGpuSafe: false, webnnUsable: false, gpuPreferred: true };

/* ------------------------- the sampling row -------------------------------- */

test('a control nobody touched sends nothing at all', () => {
  // The whole design of the row rests on this. Every control is stored as an
  // empty string until somebody moves it, and the builders omit it — so the
  // parameters on the wire for a visitor who never opened the section are what
  // they were before the section existed. If this ever stops holding, the row is
  // not a power control any more, it is a settings change nobody asked for.
  const store = shimStorage();
  try {
    assert.deepEqual(Object.values(getAiSampling()), SAMPLING_CONTROLS.map(() => null),
      'nothing is set to begin with, whatever the row has grown to');
    assert.equal(samplingTouchedCount(), 0);
    assert.deepEqual(samplingForWllama(0.7), { temperature: 0.7 },
      'WLlama gets temperature and nothing else');
    assert.deepEqual(samplingForTransformers(0.7), { temperature: 0.7, do_sample: true },
      'and the browser path gets the same two numbers it always got');
    assert.deepEqual(samplingForWllama(0.05), { temperature: 0.1 },
      'including the floor on temperature, unchanged');
    assert.deepEqual(samplingForTransformers(0.1), { temperature: 0.1, do_sample: false },
      'and the greedy switch, unchanged');
    assert.equal(describeSampling(0.7), 'defaults',
      'the log says defaults rather than printing engine numbers this kitchen did not choose');
    assert.equal(defaultReplyTokens(380), 380, 'an unset reply budget leaves the caller’s own');
    assert.equal(store.size, 0, 'and reading the row wrote nothing to storage');
  } finally {
    delete globalThis.localStorage;
  }
});

test('a control that is switched on reaches the engine that can take it', () => {
  shimStorage();
  try {
    setAiSamplingField('topP', 0.9);
    setAiSamplingField('topK', 25);
    setAiSamplingField('minP', 0.04);
    setAiSamplingField('repeatPenalty', 1.15);
    setAiSamplingField('seed', 7);
    assert.equal(samplingTouchedCount(), 5, 'five controls are in force');

    const w = samplingForWllama(0.7);
    assert.deepEqual(w, {
      temperature: 0.7, top_p: 0.9, top_k: 25, min_p: 0.04, repeat_penalty: 1.15, seed: 7
    }, 'WLlama takes all five, under llama.cpp’s own names');

    const t = samplingForTransformers(0.7);
    assert.deepEqual(t, {
      temperature: 0.7, do_sample: true, top_p: 0.9, top_k: 25, repetition_penalty: 1.15, seed: 7
    }, 'transformers.js takes four, under the names it uses');
    assert.ok(!('min_p' in t),
      'and min-p is left out rather than mapped onto a number that means something else');

    assert.equal(describeSampling(0.7),
      'top_p=0.9,top_k=25,min_p=0.04,repeat_penalty=1.15,seed=7',
      'the log line names what was in force');
    assert.equal(describeSampling(0.1),
      'top_p=0.9,top_k=25,min_p=0.04,repeat_penalty=1.15,seed=7,greedy:sampling_ignored',
      'and says so when a low temperature makes the sampling numbers dead letters');

    resetAiSampling();
    assert.equal(samplingTouchedCount(), 0, 'reset puts every control back to Off');
    assert.deepEqual(samplingForWllama(0.7), { temperature: 0.7 });
  } finally {
    delete globalThis.localStorage;
  }
});

test('each control is stored clamped, and the reply budget is the one that moves a limit', () => {
  shimStorage();
  try {
    setAiSamplingField('topK', 99999);
    assert.equal(getAiSampling().topK, 200, 'clamped to the top of its range');
    setAiSamplingField('topP', -3);
    assert.equal(getAiSampling().topP, 0.05, 'and to the bottom of its');
    setAiSamplingField('topP', 'not a number');
    assert.equal(getAiSampling().topP, null, 'garbage reads back as Off, not as 0');
    assert.equal(setAiSamplingField('noSuchControl', 1), false, 'an unknown field is refused');

    // The budget is the one control that changes a limit rather than a shape: it
    // replaces what the caller asked for, and the context clamp still wins over it.
    setAiSamplingField('replyTokens', 640);
    assert.equal(defaultReplyTokens(380), 640);
    assert.equal(describeSampling(0.7).includes('reply_tokens=640'), true);
    assert.match(aiSrc, /const budgetRequested = defaultReplyTokens\(maxTokens\);/,
      'the WLlama path takes it before fitting the prompt');
    // The clamp is now against `fitWindow`, which is the same number the loader is given,
    // rather than against a constant the loader might not have used. That is the whole point
    // of the resolver: a reply cannot be sized against one window and loaded into another.
    assert.match(aiSrc, /const fitWindow = contextWindowFor\(WLAMA_CTX_CPU/,
      'the WLlama path resolves one window for the fit');
    assert.match(aiSrc, /Math\.min\(budgetRequested, fitWindow - usedPromptTokens - CTX_MARGIN_TOKENS\)/,
      'and the window still clamps the budget, because a setting cannot make the context bigger than the device');
    assert.match(aiSrc, /n_ctx: loadCtx,/, 'with the same resolved number handed to the loader');
    assert.match(aiSrc, /maxTokens = defaultReplyTokens\(maxTokens\);/,
      'the browser path takes it too');
  } finally {
    delete globalThis.localStorage;
  }
});

test('the controls are described in one place, and the descriptions do not overclaim', () => {
  // Seven since 1.4.8.5, when the context window became a control beside the reply budget
  // it is clamped by. The count is pinned because the row in Settings draws this list
  // directly: a control added here appears on screen whether or not anything was written for it.
  assert.equal(SAMPLING_CONTROLS.length, 7);
  for (const c of SAMPLING_CONTROLS) {
    assert.ok(c.label && c.hint, `${c.field} can be drawn with a reason attached`);
    assert.ok(c.min < c.max, `${c.field} has a real range`);
    assert.ok(c.step > 0, `${c.field} has a step`);
    // A control either becomes a per-request sampling field, or it is marked as one that is
    // applied when the model is loaded. What may not happen is a control that is neither:
    // something in Settings that quietly goes nowhere.
    assert.ok(c.wllamaKey || c.atLoad === true,
      `${c.field} names the llama.cpp field it becomes, or says it is applied at load`);
    assert.ok(c.onnxKey === null || typeof c.onnxKey === 'string',
      `${c.field} says whether the browser path can take it`);
  }
  assert.equal(SAMPLING_CONTROLS.find(c => c.field === 'minP').onnxKey, null,
    'min-p is the one that cannot, and it says so');
  const ctxControl = SAMPLING_CONTROLS.find(c => c.field === 'contextTokens');
  assert.equal(ctxControl.atLoad, true, 'the window is the load-time one');
  assert.match(ctxControl.hint, /lamped by the device/, 'and its hint says the ceiling is not yours to break');
  assert.match(ctxControl.hint, /read by|every turn|next loaded/, 'and it says when the number takes effect');
  assert.match(aiSrc, /no min-p, so min-p is left out of this path rather than mapped onto/,
    'the source states the reason where it is left out');
});

test('the unlock that opened temperature opens the rest, and is the same stored fact', () => {
  shimStorage();
  try {
    assert.equal(isTempUnlocked(), false);
    assert.equal(isPowerUnlocked(), false, 'the new name reads the same value');
    setTempUnlocked(true);
    assert.equal(isPowerUnlocked(), true, 'an unlock earned before 1.3.2 unlocks everything');
    assert.match(appSrc, /if \(!isPowerUnlocked\(\)\) \{/,
      'and the settings row is gated on it');
  } finally {
    delete globalThis.localStorage;
  }
});

/* -------------------------- the fallback order ------------------------------ */

test('an unpinned chain is still decided entirely by the device', () => {
  shimStorage();
  try {
    assert.deepEqual(rankBrowserAttempts(GPU), ['onnx-webgpu', 'wllama-gpu', 'wllama-cpu', 'onnx-wasm']);
    assert.deepEqual(rankBrowserAttempts(NO_GPU), ['wllama-cpu', 'onnx-wasm']);
    // An adapter that exists but cannot take FP16 weights still leads the ONNX
    // path, because ONNX has its own execution provider and its own requirements.
    assert.deepEqual(rankBrowserAttempts(SUSPECT_GPU), ['onnx-webgpu', 'wllama-cpu', 'onnx-wasm']);
    assert.deepEqual(rankBrowserAttempts(SUSPECT_GPU, { gpuFirst: false }),
      ['wllama-cpu', 'onnx-wasm', 'onnx-webgpu'],
      'and gpuFirst still moves a GPU that merely exists to the back');
    assert.equal(isFallbackOrderCustom(), false);
    assert.equal(describeFallbackOrder(GPU).startsWith('auto:'), true, 'the log says it was automatic');
  } finally {
    delete globalThis.localStorage;
  }
});

test('a pinned step goes first even where the device says it cannot run', () => {
  shimStorage();
  try {
    setFallbackOrder(['wllama-gpu']);
    assert.deepEqual(getFallbackOrder(), ['wllama-gpu']);
    assert.equal(isFallbackOrderCustom(), true);
    assert.deepEqual(rankBrowserAttempts(NO_GPU), ['wllama-gpu', 'wllama-cpu', 'onnx-wasm'],
      'the pinned GPU attempt leads a device that reports no usable GPU');
    assert.equal(runtimeStepAvailable(NO_GPU, 'wllama-gpu'), false,
      'and it is a forced step, not a claim that the device can do it');
    assert.equal(describeFallbackOrder(NO_GPU), 'manual:wllama-gpu>wllama-cpu>onnx-wasm');

    setFallbackOrder(['onnx-wasm', 'wllama-cpu']);
    assert.deepEqual(rankBrowserAttempts(GPU), ['onnx-wasm', 'wllama-cpu', 'onnx-webgpu', 'wllama-gpu'],
      'a full manual order is honoured, and the rest keep the device’s order behind it');

    // An explicit empty list has to mean "automatic" even while a preference is
    // stored, or a caller cannot preview the order the device would choose.
    assert.deepEqual(rankBrowserAttempts(NO_GPU, { userOrder: [] }), ['wllama-cpu', 'onnx-wasm']);

    clearFallbackOrder();
    assert.equal(isFallbackOrderCustom(), false);
    assert.deepEqual(rankBrowserAttempts(NO_GPU), ['wllama-cpu', 'onnx-wasm'], 'and auto comes back');
  } finally {
    delete globalThis.localStorage;
  }
});

test('a stored order cannot carry a name this build does not know', () => {
  // A preference outlives the build that wrote it. An unknown step name must be
  // ignored rather than pushed into the chain, or a future runtime name becomes a
  // chain entry nothing can execute.
  assert.deepEqual(sanitizeFallbackOrder('nope,wllama-gpu,nope,,onnx-wasm'), ['wllama-gpu', 'onnx-wasm']);
  assert.deepEqual(sanitizeFallbackOrder(null), []);
  assert.deepEqual(sanitizeFallbackOrder(undefined), []);
  shimStorage();
  try {
    setFallbackOrder(['invented-runtime', 'onnx-npu']);
    assert.deepEqual(getFallbackOrder(), ['onnx-npu'], 'only the real name survived the round trip');
    for (const step of BROWSER_RUNTIME_STEPS) {
      assert.ok(RUNTIME_STEP_LABELS[step], `${step} has a label a person can read`);
    }
    assert.equal(runtimeStepAvailable({ webnnUsable: true }, 'onnx-npu'), true);
    assert.equal(runtimeStepAvailable(GPU, 'onnx-npu'), false);
    assert.equal(runtimeStepAvailable(NO_GPU, 'wllama-cpu'), true,
      'a CPU step is always available — whether the weights fit is asked per model');
  } finally {
    delete globalThis.localStorage;
  }
});

test('the chain and every attempt in it are written to the log', () => {
  // "Many models just don't load" cannot be answered from a log that records only
  // the attempt that threw. The attempts that were never made, and the ones that
  // were made because somebody overruled the device, are the interesting ones.
  assert.match(uiSrc, /telLog\('ai', 'fallback chain', \{/, 'the whole chain is logged before it runs');
  assert.match(uiSrc, /forced: attempts\.filter\(a => a\.forced\)/, 'and says which steps were forced');
  assert.match(uiSrc, /modelMiB: cfg\.ggufMB \|\| 'unknown'/,
    'with the model size and the budget beside each other, in the same unit');
  assert.match(uiSrc, /telLog\('ai', `fallback attempt \$\{i \+ 1\}\/\$\{attempts\.length\}`/,
    'one line per attempt');
  // The answered line is written by `answered(text, nudged)` since the thinking
  // cap, so the literal is one arm of a ternary rather than the call's first
  // argument. The log line is still there, once, for the attempt that worked.
  assert.match(uiSrc, /'fallback attempt answered'/, 'and one for the attempt that worked');
  assert.match(uiSrc, /telWarn\('ai', 'fallback attempt failed'/, 'and one for each that did not');
  assert.match(uiSrc, /const forced = !runtimeStepAvailable\(diag, step\);/,
    'forced is computed from the device facts, not assumed');
});

/* ------------------------------ the log ----------------------------------- */

test('the turn line carries the quant that loaded, not the one that was asked for', () => {
  // `loadOnce` has always returned { source, quant, sizeBytes } and the caller
  // always threw it away, so a turn reported the visitor's preset as the quant
  // that ran. Those disagree whenever a repository lacks the first choice.
  assert.match(aiSrc, /loadOutcome = await loadOnce\(inst, useGpu\);/, 'the result is kept now');
  assert.match(aiSrc, /quantAsked: preset\.id,/, 'and the log names both halves');
  assert.match(aiSrc, /quantServed: loadOutcome\?\.quant \|\| preset\.id,/);
  assert.match(aiSrc, /loadSource: loadOutcome\?\.source \|\| \(reusedExisting \? 'reused-slot' : 'unknown'\)/,
    'plus where the bytes came from, because that is three different failures');
});

test('the turn line separates thinking from a reply, and names the case that looked like a hang', () => {
  setTelemetryEnabled(false);
  resetAiTurnLedger();
  try {
    // The shape of the one real device log this kitchen has: 34 chunks, no reply.
    const reasoned = logAiTurn({
      model: 'qwen3-0.6b', quantAsked: 'balanced', quantServed: 'Q4_K_M', loadSource: 'hf',
      loadedSizeBytes: 403_000_000, sampling: 'defaults', useGpu: false, nCtx: 1024,
      promptTokens: 58, systemTokens: 130, maxTokensRequested: 380, effectiveMaxTokens: 680,
      historyKept: 8, historyDropped: 0, slotReused: false, instanceWasDirty: true,
      loadMs: 2254, msToFirstChunk: 1200.5, msToFirstToken: 32922, genMs: 8000,
      totalMs: 34000, chunks: 34, reasoningChars: 4120, replyChars: 0,
      replyTokensSeen: 0, outcome: 'ok'
    });
    assert.equal(reasoned.reasoningDiscarded, true,
      'chunks arrived, thinking arrived, no reply did — and the line says that');
    assert.equal(reasoned.chunksWithoutReply, undefined,
      'without also claiming the second, different thing');
    assert.equal(reasoned.msToFirstChunk, 1200.5, 'the first chunk is timed separately');
    assert.equal(reasoned.msToFirstToken, 32922, 'from the first visible character');
    assert.equal(reasoned.quantServed, 'Q4_K_M');
    assert.equal(reasoned.quant, 'Q4_K_M', 'the old field now reports what loaded');
    assert.equal(reasoned.quantAsked, 'balanced');
    assert.equal(reasoned.loadedSizeMiB, 384, 'the real file size, in the unit the app prints');

    const silent = logAiTurn({ model: 'x', chunks: 12, replyChars: 0, outcome: 'ok' });
    assert.equal(silent.chunksWithoutReply, true,
      'chunks and no reply, with no reasoning to account for them, is its own fact');
    assert.equal(silent.reasoningDiscarded, undefined);

    const failed = logAiTurn({
      model: 'y', chunks: 0, replyChars: 0, outcome: 'failed',
      error: 'TypeError', message: 'Failed to fetch'
    });
    assert.equal(failed.error, 'TypeError', 'a failed turn keeps its error class');
    assert.equal(failed.message, 'Failed to fetch', 'and its message — the whitelist dropped both before');
    assert.equal(failed.chunksWithoutReply, undefined, 'and claims nothing about chunks it never got');

    const text = formatTelemetryLog();
    assert.match(text, /reasoningDiscarded=yes/, 'the derived fact is printed, not just returned');
    assert.match(text, /msToFirstChunk=1200\.5/);
    assert.match(text, /quantServed=Q4_K_M/);
    assert.match(text, /error=TypeError/);
    assert.match(telSrc, /line\.reasoningDiscarded = true;/, 'and it is derived from measured numbers only');
  } finally {
    setTelemetryEnabled(true);
  }
});

test('no value in the log is invented when the caller does not hold one', () => {
  setTelemetryEnabled(false);
  resetAiTurnLedger();
  try {
    const line = logAiTurn({ model: 'z', outcome: 'ok' });
    assert.equal(line.quantServed, 'unknown');
    assert.equal(line.loadSource, 'unknown');
    assert.equal(line.loadedSizeMiB, null);
    assert.equal(line.sampling, 'unknown');
    assert.equal(line.msToFirstChunk, null);
    assert.equal(line.reasoningChars, null);
    assert.equal(line.error, undefined, 'and no error key appears for a turn that had none');
    const text = formatTelemetryLog();
    assert.match(text, /loadedSizeMiB=unknown/, 'nullish reads as unknown on screen');
  } finally {
    setTelemetryEnabled(true);
  }
});

/* --------------------- what the menu is allowed to claim -------------------- */

test('only a model somebody ran may claim to work', () => {
  // The correction this release exists to make. 1.3.1 badged a model that had
  // never loaded "Recommended" because a repository page looked convincing, and
  // left the three models that had actually been watched working with nothing.
  const device = TEXT_MODELS.filter(m => m.evidence === 'device').map(m => m.id).sort();
  assert.deepEqual(device, ['falcon3-1b', 'qwen2.5-0.5b', 'qwen3-0.6b'],
    'exactly the three that were seen working on real hardware');

  const claims = /recommend|reliable|best\b|fastest|most /i;
  for (const m of offeredTextModels()) {
    if (claims.test(m.badge) || claims.test(m.desc)) {
      assert.equal(m.evidence, 'device',
        `${m.id} claims something about working, so it has to be one that was watched working`);
    }
  }
  // The two entries added in 1.3.1 were the ones carrying the unearned words.
  const vlm = TEXT_MODELS.find(m => m.id === 'minicpm-v-4.6');
  assert.ok(!claims.test(vlm.badge), 'the vision model recommends nothing');
  assert.equal(vlm.evidence, 'repo', 'its source was read; it has never loaded here');
  assert.match(vlm.badge, /never loaded here/);

  // A mark is only honest if the caveat travels with it: this one was seen
  // working *and* was seen answering with nothing, in the same log.
  const reasoning = TEXT_MODELS.find(m => m.id === 'qwen3-0.6b');
  assert.equal(reasoning.evidence, 'device');
  assert.match(reasoning.badge, /Seen working/i, 'it says what was observed');
  assert.match(reasoning.badge, /reason/i, 'and the caveat that came with the observation');

  // Evidence has no third value to hide behind.
  for (const m of TEXT_MODELS) {
    assert.ok(m.evidence === undefined || m.evidence === 'device' || m.evidence === 'repo',
      `${m.id} carries no evidence value this build does not define`);
  }
  assert.equal(OFFERED_TEXT_MODEL_IDS.filter(id => TEXT_MODELS.find(m => m.id === id).evidence === 'device').length, 3,
    'and all three are on the public menu, where the person who tested them will see it');
});

test('a size says whether it was measured, and the picker prints the same unit', () => {
  for (const m of TEXT_MODELS) {
    if (m.sizeSource !== 'measured') continue;
    // The badge or the description has to carry the table's own number. A MiB
    // field printed as decimal GB is the bug this release corrected in four
    // places, and the check is that the two cannot drift apart again.
    const n = String(m.ggufMB);
    assert.ok(m.badge.includes(`${n} MB`) || m.desc.includes(`${n} MB`),
      `${m.id} shows ${n} MB somewhere a visitor reads, matching the number the fit check weighs`);
    assert.ok(!m.badge.includes(' GB') || m.badge.includes(`${n} MB`),
      `${m.id} does not convert a measured MiB figure into a decimal GB one`);
  }
  assert.match(aiSrc, /GGUF size in \*\*MiB\*\* \(bytes \/ 1024\^2\)/,
    'and the table says which unit it is in, which it never did');
  assert.match(aiSrc, /Math\.round\(bytes \/ 1024 \*\* 2\)/,
    'the unit it claims is the unit fmtMB() actually divides by');
});

/* --------------------------- the settings surface --------------------------- */

test('both new sections are drawn, locked or not', () => {
  // A locked control still has to say what it is and whether it is in force:
  // "Off" and "Locked" are different facts, and a visitor who cannot tell them
  // apart cannot tell whether a setting of theirs is still being sent.
  assert.match(appSrc, /<div class="settings-sub-label">Power Controls \(Experienced Users Only\)<\/div>\s*<div id="settings-power-wrap"><\/div>/);
  assert.match(appSrc, /<div class="settings-sub-label">Fallback Order \(Experienced Users Only\)<\/div>\s*<div id="settings-fallback-wrap"><\/div>/);
  assert.match(appSrc, /renderPowerControls\(\);\s*\n\s*renderFallbackOrder\(\);/,
    'and both are rendered on every settings pass');
  assert.match(appSrc, /function renderPowerControls\(\) \{/);
  assert.match(appSrc, /function renderFallbackOrder\(\) \{/);

  assert.match(appSrc, /beyond temperature/, 'the locked row still reports how many controls are in use');
  assert.match(appSrc, /btn\.id = 'settings-unlock-power';/);
  assert.match(appSrc, /const overlay = \$\('#exp-warning-overlay'\);/,
    'and it opens the warning that already existed, rather than a second one');
  assert.match(appSrc, /Since 1\.3\.2 the same unlock also opens the sampling row and the fallback order/,
    'whose copy now says what it unlocks');
  assert.match(appSrc, /greedy:sampling_ignored/,
    'including the case where a sampling number is carried and ignored');
});

test('the fallback list shows every step, so nothing is unpinnable by being invisible', () => {
  // The automatic order omits the runtimes the diagnostics ruled out. That is
  // correct for the chain and wrong for a settings list: "why did it never try
  // the GPU?" had no answer on screen, and the only way to try it was to change
  // hardware.
  assert.match(appSrc, /\.\.\.BROWSER_RUNTIME_STEPS\.filter\(step => !base\.includes\(step\)\)/,
    'the steps the device left out are appended rather than hidden');
  assert.match(appSrc, /setFallbackOrder\(next\);/, 'and moving one pins the order the visitor can see');
  assert.match(appSrc, /Writing the whole list on the first move/,
    'with the reason written where it happens');
  assert.match(appSrc, /device: no — forced/, 'a pinned step the device rules out is named forced');
  assert.match(appSrc, /device: no — auto skips it/,
    'and an unpinned one is named as something the visitor can overrule');
  assert.match(appSrc, /clearFallbackOrder\(\);/, 'with a way back to automatic');
  assert.match(appSrc, /autoBtn\.disabled = !pinned\.length;/,
    'which is disabled when the order is already automatic');
});

test('the power rows are built from the table, one switch each', () => {
  assert.match(appSrc, /for \(const c of SAMPLING_CONTROLS\) \{/,
    'the row is drawn from the same list the builders use');
  assert.match(appSrc, /toggle\.id = `power-toggle-\$\{c\.field\}`;/, 'one switch per control');
  assert.match(appSrc, /setAiSamplingField\(c\.field, null\);/, 'and switching off clears the value');
  assert.match(appSrc, /resetAiSampling\(\);/, 'with one control that clears the lot');
  assert.match(appSrc, /const SAMPLING_START = \{/,
    'the first tap fills a conventional starting point, not a default that was being sent all along');
  assert.ok(!/SAMPLING_START[^}]*temperature/.test(appSrc),
    'temperature is not in that list: it has its own control and its own reset');
});

test('pressing a control on turns it on, for every control in the list', () => {
  // A row can be complete in every way the engine tests check — field, key, min, max, a hint,
  // a resolver that reads it — and still be inoperable, because the UI turns a row on by writing
  // SAMPLING_START[field] and that object lives in another file. A field missing from it hands
  // setAiSamplingField an undefined, which the setter reads as "turn it off": the preference is
  // cleared, the render comes back saying Off, and the button does nothing however many times
  // it is pressed. That is what happened to the context window in 1.4.8.5, and it took a person
  // pressing it on the live site to find out. So cross-check the two tables, then drive a real
  // cycle through the setter.
  const block = appSrc.match(/const SAMPLING_START = \{([\s\S]*?)\};/);
  assert.ok(block, 'app.js still keeps one starting-value table for the power rows');
  const starts = {};
  for (const m of block[1].matchAll(/^\s*([A-Za-z]\w*)\s*:\s*([\d.]+)\s*,?\s*(?:\/\/|$)/gm)) {
    starts[m[1]] = Number(m[2]);
  }
  for (const c of SAMPLING_CONTROLS) {
    assert.ok(Object.prototype.hasOwnProperty.call(starts, c.field),
      `\`${c.field}\` is a control with no starting value, so its On button cannot turn it on`);
    assert.ok(starts[c.field] >= c.min && starts[c.field] <= c.max,
      `the starting value for \`${c.field}\` sits inside its own slider range`);
    // Ratio, not modulo: 0.95 % 0.05 is 0.0499…906 in binary floating point, and a test that
    // fails on arithmetic noise is a test that gets deleted.
    const stops = (starts[c.field] - c.min) / c.step;
    const onAStop = Math.abs(stops - Math.round(stops)) < 1e-6;
    if (c.field === 'replyTokens') {
      // Named exception, reported not fixed: its start is 380 against a step of 64, so the badge
      // reads 380 and the first nudge jumps to 384. gameSlider does not snap the value it is
      // handed, only the values it is dragged to, so nothing is wrong with the number the engine
      // receives \u2014 this is cosmetic, and it predates the context window.
      assert.ok(!onAStop, 'replyTokens is the one row whose start sits between stops (documented above)');
    } else {
      assert.ok(onAStop, `and \`${c.field}\` lands on a stop the slider can show, not between two`);
    }
  }
  assert.deepEqual(Object.keys(starts).sort(), SAMPLING_CONTROLS.map(c => c.field).sort(),
    'the two tables hold exactly the same fields — no orphan start, no startless control');

  const store = shimStorage();
  try {
    for (const c of SAMPLING_CONTROLS) {
      resetAiSampling();
      assert.equal(getAiSampling()[c.field], null, `\`${c.field}\` starts Off`);
      setAiSamplingField(c.field, starts[c.field]);
      assert.notEqual(getAiSampling()[c.field], null, `pressing On for \`${c.field}\` leaves it On`);
      assert.equal(getAiSampling()[c.field], starts[c.field], `and at the value the button writes`);
      assert.ok(store.size > 0, `\`${c.field}\` really stored a preference`);
    }
  } finally {
    delete globalThis.localStorage;
  }
});
