/**
 * The second engine: webgllm, beside WLlama, in the backup kitchen only and only when
 * somebody switches it on.
 *
 * Four things are worth pinning here that a reader of the code would not think to check.
 *
 * The first is the list. `WEBGLLM_MODEL_IDS` is a copy of webgllm's own, made because
 * reading the package at runtime means importing two megabytes to decide whether to import
 * two megabytes. A copy is a copy until something checks it against the original, so a
 * test imports the installed package and compares — an upgrade that adds or drops a model
 * then fails here with both lists printed, instead of quietly widening or narrowing what
 * this kitchen offers.
 *
 * The second is the placement of the rung, which is the whole point of the feature and the
 * part that is easiest to get subtly wrong. On a device with no WebGPU the rung has to come
 * *before* the CPU steps, because that device's `gpuPreferred` is false and a step ordered
 * by that flag lands last — which would put a working GPU behind single-threaded WASM on
 * exactly the hardware the rung exists for. On a device that does have WebGPU it has to come
 * after, because llama.cpp compiles kernels for any GGUF and webgllm has shaders for twenty
 * models.
 *
 * The third is absence. The public kitchen must contain no trace of this: no rung in the
 * ladder, no row in Settings, no step in the pinnable list, and no `import('webgllm')` that
 * a page could execute. Each of those is checked separately, because each can be broken
 * without breaking the others.
 *
 * The fourth is what cannot be checked at all, and is written down rather than left to be
 * discovered: there is no browser here, so no WebGL context has ever been created by this
 * code and no token has ever come out of it. The gate, the order, the switch and the bundle
 * boundary are all verified. The inference is written and reviewed and not witnessed.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  WEBGLLM_MODEL_IDS,
  WEBGLLM_COMBINED_RUNTIME_NOTE,
  webgllmShipped,
  webgllmRungAllowed,
  webgllmCanRun,
  webgllmSwitchNote,
  webgllmHeld,
  disposeWebgllm,
  streamWebgllmChat
} from '../waffle-webgllm.js';
import {
  BROWSER_RUNTIME_STEPS,
  RUNTIME_STEP_LABELS,
  rankBrowserAttempts,
  runtimeStepAvailable,
  getWebgllmEnabled,
  setWebgllmEnabled,
  TEXT_MODELS
} from '../waffle-browser-ai.js';

const browserSrc = readFileSync('waffle-browser-ai.js', 'utf8');
const aiSrc = readFileSync('waffle-ai.js', 'utf8');
const appSrc = readFileSync('app.js', 'utf8');

const NO_GPU = { hasWebGPU: false, wllamaGpuSafe: false, webnnUsable: false, gpuPreferred: false };
const GPU = { hasWebGPU: true, wllamaGpuSafe: true, webnnUsable: false, gpuPreferred: true };

/** A localStorage that behaves like one, including throwing when the page is not secure. */
function stubStorage(initial = {}, { throws = false } = {}) {
  const map = new Map(Object.entries(initial));
  globalThis.localStorage = {
    getItem: k => (throws ? (() => { throw new Error('denied'); })() : (map.has(k) ? map.get(k) : null)),
    setItem: (k, v) => (throws ? (() => { throw new Error('denied'); })() : map.set(k, String(v))),
    removeItem: k => map.delete(k)
  };
  return map;
}

/* --------------------------------- the list, checked --------------------------------- */

test("the model list is webgllm's own, and not a copy that has drifted", async () => {
  const { WEBGL_TEXT_MODELS } = await import('webgllm');
  assert.deepEqual(
    [...WEBGLLM_MODEL_IDS].sort(),
    [...WEBGL_TEXT_MODELS].sort(),
    'webgllm changed which models it can run; this copy has to follow it or the gate lies'
  );
  assert.equal(new Set(WEBGLLM_MODEL_IDS).size, WEBGLLM_MODEL_IDS.length, 'and it holds no repeats');
});

test('not one of the models on this kitchen\'s menu is a model webgllm can run', () => {
  // Stated as a test rather than as a comment, because it is the fact that decides what the
  // switch is for. If it ever stops being true, the rung starts firing for menu models and
  // the note beside the switch — which says it does not — becomes a lie.
  const overlap = TEXT_MODELS.filter(m => webgllmCanRun(m));
  assert.deepEqual(overlap.map(m => m.id), [], 'a menu model reached webgllm');
  assert.equal(TEXT_MODELS.length, 19, 'the table this is checked against is still the whole table');
});

test('the gate is the repository id, and a model without one is refused here rather than at the engine', () => {
  assert.equal(webgllmCanRun({ hfGgufRepo: 'LiquidAI/LFM2.5-350M-GGUF' }), true);
  assert.equal(webgllmCanRun({ hfId: 'LiquidAI/LFM3-1.7B-GGUF' }), true, 'either field names a repository');
  assert.equal(webgllmCanRun({ hfGgufRepo: ' Qwen/Qwen3-0.6B-GGUF ' }), false);
  assert.equal(webgllmCanRun({ ggufUrl: 'https://example.com/LFM2.5-350M.gguf' }), false,
    'a pasted link is a file, not a repository id, and webgllm takes only the id');
  assert.equal(webgllmCanRun({ ggufFile: 'model.gguf' }), false, 'and neither is a file this host serves');
  assert.equal(webgllmCanRun({}), false);
  assert.equal(webgllmCanRun(null), false);
  assert.equal(webgllmCanRun(undefined), false);
});

test('streamWebgllmChat refuses an unlisted model before it imports the engine', async () => {
  await assert.rejects(
    () => streamWebgllmChat({ model: { hfGgufRepo: 'Qwen/Qwen3-0.6B-GGUF' }, messages: [] }),
    /no shaders for Qwen\/Qwen3-0\.6B-GGUF/,
    'the refusal names the repository, because that is the thing that was asked for'
  );
  await assert.rejects(
    () => streamWebgllmChat({ model: {}, messages: [] }),
    /no shaders for a model with no repository id/
  );
  assert.equal(webgllmHeld(), false, 'and a refusal leaves no engine held');
});

/* ------------------------------ the switch, and who can see it ------------------------------ */

test('the rung needs both the backup build and the switch, and either alone is not enough', () => {
  assert.equal(webgllmRungAllowed({ backup: true, enabled: true }), true);
  assert.equal(webgllmRungAllowed({ backup: true, enabled: false }), false, 'backup alone changes nothing');
  assert.equal(webgllmRungAllowed({ backup: false, enabled: true }), false,
    'a switch stored on a public page cannot turn the rung on there');
  assert.equal(webgllmRungAllowed({ backup: false, enabled: false }), false);
  assert.equal(webgllmRungAllowed(), false, 'and with nothing to go on, it is off');
});

test('webgllmShipped reads the page and not a preference', () => {
  assert.equal(webgllmShipped(), false, 'no document is not a backup kitchen');
  assert.equal(webgllmShipped({ documentElement: { dataset: {} } }), false);
  assert.equal(webgllmShipped({ documentElement: { dataset: { backup: '1' } } }), true);
  assert.equal(webgllmShipped({ documentElement: { dataset: { backup: '0' } } }), false);
});

test('the switch is off until somebody turns it on, and a value this kitchen did not write leaves it off', () => {
  stubStorage();
  assert.equal(getWebgllmEnabled(), false, 'off with nothing stored');

  stubStorage({ 'bite-ai-webgllm': 'true' });
  assert.equal(getWebgllmEnabled(), true);
  setWebgllmEnabled(false);
  assert.equal(getWebgllmEnabled(), false, 'and it round-trips');

  // The difference from the smart-prompt switch, which reads `!== 'false'`. That one is on
  // unless somebody turned it off; this one is off unless somebody turned it on, so a value
  // from an older build or a hand-edited one has to fall on the off side.
  for (const junk of ['1', 'yes', 'TRUE', 'on', '', 'false']) {
    stubStorage({ 'bite-ai-webgllm': junk });
    assert.equal(getWebgllmEnabled(), false, `a stored ${JSON.stringify(junk)} must not turn the engine on`);
  }

  stubStorage({}, { throws: true });
  assert.equal(getWebgllmEnabled(), false, 'a page with no usable storage is off, not an exception');
  assert.doesNotThrow(() => setWebgllmEnabled(true), 'and writing to it is survivable');
  delete globalThis.localStorage;
});

/* ---------------------------------- the rung in the ladder ---------------------------------- */

test('the public kitchen\'s ladder has no webgllm rung in it at all', () => {
  // These are the two orders the existing suites pin exactly, and they have to stay exact:
  // the rung is invisible unless it is asked for.
  assert.deepEqual(rankBrowserAttempts(GPU), ['onnx-webgpu', 'wllama-gpu', 'wllama-cpu', 'onnx-wasm']);
  assert.deepEqual(rankBrowserAttempts(NO_GPU), ['wllama-cpu', 'onnx-wasm']);
  assert.equal(rankBrowserAttempts(GPU).includes('webgllm'), false);
  assert.equal(rankBrowserAttempts(NO_GPU, { webgllm: false }).includes('webgllm'), false);
});

test('on a device with no WebGPU the rung comes before the CPU path, which is the reason it exists', () => {
  const order = rankBrowserAttempts(NO_GPU, { webgllm: true });
  assert.deepEqual(order, ['webgllm', 'wllama-cpu', 'onnx-wasm']);
  assert.ok(order.indexOf('webgllm') < order.indexOf('wllama-cpu'),
    'a device with no adapter reports gpuPreferred false, so a rung ordered by that flag would land last — behind single-threaded WASM, with a working GPU unused');
});

test('on a device that has WebGPU the rung comes after it, because llama.cpp covers every GGUF', () => {
  const order = rankBrowserAttempts(GPU, { webgllm: true });
  assert.deepEqual(order, ['onnx-webgpu', 'wllama-gpu', 'webgllm', 'wllama-cpu', 'onnx-wasm']);
  assert.ok(order.indexOf('wllama-gpu') < order.indexOf('webgllm'));
  assert.ok(order.indexOf('webgllm') < order.indexOf('wllama-cpu'),
    'and it is still ahead of the CPU, so a GPU attempt that fails falls to the other GPU before WASM');
});

test('an NPU still goes first, with the rung behind it', () => {
  const order = rankBrowserAttempts({ ...GPU, webnnUsable: true }, { webgllm: true });
  assert.equal(order[0], 'onnx-npu');
  assert.ok(order.includes('webgllm'));
});

test('the rung is labelled but is not pinnable, so the fallback-order row cannot offer it publicly', () => {
  assert.equal(BROWSER_RUNTIME_STEPS.includes('webgllm'), false,
    'that row is drawn in both kitchens, and a rung the public one can never reach is a control that lies about what it controls');
  assert.equal(RUNTIME_STEP_LABELS.webgllm, 'webgllm · WebGL 2',
    'but the attempt list and the log name their steps with a label, and a step without one prints as its id');
  for (const step of BROWSER_RUNTIME_STEPS) {
    assert.ok(RUNTIME_STEP_LABELS[step], `${step} still has a label`);
  }
});

test('the rung is reported as forced, because this kitchen never asks a device about WebGL 2', () => {
  assert.equal(runtimeStepAvailable(NO_GPU, 'webgllm'), false);
  assert.equal(runtimeStepAvailable(GPU, 'webgllm'), false,
    'having WebGPU says nothing about float render targets, which is what a WebGL 2 engine needs');
  // `forced` means "somebody put this here, not the hardware" — which is exactly what a rung
  // behind a hand-thrown switch is, and the log saying so is the truth about why it ran.
  assert.equal(runtimeStepAvailable(GPU, 'wllama-gpu'), true, 'the rungs that are measured still read as measured');
});

/* ----------------------------------- the caller, as text ----------------------------------- */

test('the ladder only pushes a webgllm attempt for a model the engine can run', () => {
  assert.match(aiSrc, /const pushWebgllm = \(m = cfg, force = false, step = null\) => \{/);
  assert.match(aiSrc, /if \(!repo \|\| !webgllmCanRun\(\{ hfGgufRepo: repo \}\)\) return;/,
    'the gate is the repository id, checked before an attempt exists rather than before a download');
  assert.match(aiSrc, /attempts\.push\(\{ kind: 'webgllm', id: m\.id \|\| null, hfRepo: repo,/);
  assert.match(aiSrc, /else if \(step === 'webgllm'\) pushWebgllm\(cfg, forced, step\);/);
});

test('a webgllm attempt is dispatched, named, and reported as webgl2 rather than as a server', () => {
  // Sliced rather than matched across the gap, because the branch carries four lines of
  // comment explaining why the prompt is shaped the way it is — and a regex that counts the
  // lines between the brace and the return fails the moment somebody adds one.
  const branchAt = aiSrc.indexOf("if (step.kind === 'webgllm') {");
  assert.ok(branchAt > 0, 'the run loop has a branch for it');
  const branch = aiSrc.slice(branchAt, branchAt + 1200);
  assert.match(branch, /return streamWebgllmTurn\(\{ hfRepo: step\.hfRepo,/, 'and it calls the turn');
  assert.ok(branch.indexOf('streamWebgllmTurn') < branch.indexOf('streamBrowserChat'),
    'before the ONNX fallthrough, which is the branch that would otherwise take it');
  assert.match(aiSrc, /step\.kind === 'webgllm'\s*\n\s*\? `\$\{stepName\} webgllm \(WebGL 2\)`/,
    'and the screen says which engine is answering');
  assert.match(aiSrc, /step\.kind === 'webgllm' \? 'webgllm' : 'ONNX Runtime Web'/, 'the log names the engine');
  // Without this the telemetry field falls through to 'server', which would put a browser
  // engine in a column that means "it left this device".
  const deviceFields = aiSrc.match(/step\.kind === 'webgllm' \? 'webgl2' : 'server'/g) || [];
  assert.equal(deviceFields.length, 2, 'both places that report the device say webgl2');
});

test('webgllm gets the same list and the same place to put its thinking as every other engine', () => {
  // `messages` is the shorthand since runStep wrapped the dispatch (1.4.9):
  // the same list, under the run's own name for it.
  assert.match(aiSrc, /streamWebgllmTurn\(\{ hfRepo: step\.hfRepo, messages,/,
    'handed the prompt exactly as it was typed, like the four other ways of answering');
  assert.match(aiSrc, /streamWebgllmTurn\([^)]*onReasoning: beatReasoning/,
    'and handed somewhere to put the reasoning, because one of the twenty models webgllm runs is a Thinking build');
  // The switch lives in the engine now rather than in the prompt: this rung decides per
  // repository, so a Thinking build picked by hand thinks and shows it, and a model that
  // does not reason is not searched for tags it will never produce.
  // This rung used to ask a name before it looked for reasoning, and the name won:
  // a repository that reasoned without being called Qwen had its working read out of the
  // stream and dropped. There is no question left for it to ask, so the assertion is that
  // the question is not in the file.
  assert.ok(!/showThinking/.test(browserSrc), 'webgllm reads whatever the repository emits');
  assert.equal(browserSrc.split('onReasoning?.(reasoningText(fieldThought, tagThought)').length - 1, 4,
    'the field and the tags, in each of the two in-browser engines, with nothing in front of them');
});

test('a wedged webgllm discards webgllm, and not the ONNX models that were still working', () => {
  assert.match(browserSrc, /if \(kind === 'webgllm'\) \{\s*\n\s*await disposeWebgllm\(\);/,
    'without this branch the fallthrough calls disposeBrowserModels()');
  const fn = browserSrc.slice(browserSrc.indexOf('async function discardWedgedRuntime'));
  const body = fn.slice(0, fn.indexOf('\n}\n'));
  assert.ok(body.indexOf("kind === 'webgllm'") < body.indexOf('disposeBrowserModels()'),
    'and it is checked before the fallthrough, not after it');
});

test('a teardown lets go of the engine, and reports whether there was one', async () => {
  assert.equal(await disposeWebgllm(), false, 'nothing held, nothing to do, and it says so');
  assert.equal(webgllmHeld(), false);
});

/* ---------------------------------- the bundle boundary ---------------------------------- */

test("the only import of webgllm is inside the function that runs a turn", () => {
  // A module-level import would be fetched by every page, including the public kitchen that
  // can never call it. Two megabytes of engine on a phone for a rung that is off.
  //
  // Counted as `await import(...)` rather than as a bare mention, because this module's own
  // doc comment names the import to explain why there is only one — and a check that counts
  // the explanation would fail for the reason the explanation exists.
  const engineSrc = readFileSync('waffle-webgllm.js', 'utf8');
  const codeForm = /await import\('webgllm'\)/g;
  const hits = [...browserSrc.matchAll(codeForm)].length + [...engineSrc.matchAll(codeForm)].length;
  assert.equal(hits, 1, 'one dynamic import of the engine in the whole repository');
  assert.match(engineSrc, /const \{ WebGLLM \} = await import\('webgllm'\);/,
    'and it is inside streamWebgllmChat, after the gate has already refused what it cannot run');
  const gateAt = engineSrc.indexOf('WEBGLLM_MODEL_IDS.includes(repo)');
  const importAt = engineSrc.indexOf("await import('webgllm')");
  assert.ok(gateAt > 0 && importAt > gateAt,
    'the gate is checked before the import, so a refusal costs nothing and is not a 2 MB download');
  for (const file of ['app.js', 'waffle-ai.js', 'games.js']) {
    assert.ok(!readFileSync(file, 'utf8').includes("import('webgllm')"), `${file} must not import the engine`);
  }
});

test('app.js draws the switch in the backup kitchen only, and takes the words from the module', () => {
  assert.match(appSrc, /\$\{webgllmShipped\(\) \? `/, 'the row is gated on the build, not hidden after the fact');
  const gate = appSrc.slice(appSrc.indexOf('${webgllmShipped() ? `'));
  const row = gate.slice(0, gate.indexOf("` : ''}"));
  assert.match(row, /id="settings-webgllm-toggle"/);
  assert.match(row, /aria-pressed="\$\{getWebgllmEnabled\(\)\}"/);
  assert.match(row, /webgllmSwitchNote\(\{ shipped: webgllmShipped\(\), enabled: getWebgllmEnabled\(\) \}\)/,
    'the explanation is read out of the module rather than written into the markup');
  assert.match(row, /WEBGLLM_COMBINED_RUNTIME_NOTE/, 'and so is the sentence about where this is going');
  assert.match(row, /Second Runtime · webgllm/);

  // Where in the modal, which is the part a release got wrong once. The row sat after
  // Fallback Order — the last of the three Experienced Users Only rows — so the second
  // engine read as the final item in a long modal rather than as one of the runtime
  // controls. It belongs under "Fallback / Runtime Mode", because that row answers
  // "which engine runs this model" and this switch adds an engine to the same answer.
  const at = needle => appSrc.indexOf(needle);
  const runtimeMode = at('data-local-only>Fallback / Runtime Mode');
  const webgllmRow = at('Second Runtime · webgllm');
  const temperature = at('Temperature (Experienced Users Only)');
  const fallbackOrder = at('Fallback Order (Experienced Users Only)');
  assert.ok(runtimeMode > 0 && webgllmRow > runtimeMode,
    'under the row that already answers which engine runs');
  assert.ok(webgllmRow < temperature,
    'and above the Experienced Users Only rows, not appended after the last of them');
  assert.ok(webgllmRow < fallbackOrder, 'specifically not below Fallback Order, where it was');
  // The label and the pill grid of that row stay adjacent, which is why the switch sits
  // after the grid rather than between the two: a test in the BYOK suite pins them.
  assert.ok(at('id="settings-ai-exec-list"') < webgllmRow,
    'inserted after the runtime row\'s own two lines, not inside them');
});

test('the switch is patched in place, because the shell template was evaluated at boot', () => {
  assert.match(appSrc, /\$\('#settings-webgllm-toggle'\)\?\.addEventListener\('click'/);
  const handler = appSrc.slice(appSrc.indexOf("$('#settings-webgllm-toggle')?.addEventListener"));
  const body = handler.slice(0, handler.indexOf('\n});'));
  assert.match(body, /setWebgllmEnabled\(on\)/, 'it stores the choice');
  assert.match(body, /classList\.toggle\('is-on', on\)/, 'and moves the toggle');
  assert.match(body, /setAttribute\('aria-pressed', String\(on\)\)/, 'for a screen reader as well as for the eye');
  assert.match(body, /webgllmSwitchNote\(\{ shipped: webgllmShipped\(\), enabled: on \}\)/,
    'the note is rewritten from the module, so the screen and the test read one sentence');
  assert.ok(!body.includes('renderSettingsModal()'),
    're-rendering the settings shell is not a thing this kitchen does; the sub-panels are what it rebuilds');
});

/* ------------------------------------ what the words claim ------------------------------------ */

test('the note says what the switch does and does not do', () => {
  assert.match(webgllmSwitchNote({ shipped: false }), /Not in this kitchen/,
    'a public kitchen is told plainly that it does not have this');
  const off = webgllmSwitchNote({ shipped: true, enabled: false });
  assert.match(off, /^Off\. Nothing changes for any model\./, 'off means off, said first');
  assert.match(off, /20 models webgllm has shaders for/, 'and it names how narrow that is');
  const on = webgllmSwitchNote({ shipped: true, enabled: true });
  assert.match(on, /^On\./);
  assert.match(on, /none of them on this kitchen's menu/,
    'the limit is stated while the switch is on, not only while it is off — that is when somebody is about to try it');
  assert.match(on, /a model you searched for rather than one you picked/);
});

test('the note about the future says one runtime, not two', () => {
  assert.match(WEBGLLM_COMBINED_RUNTIME_NOTE, /^One runtime, not two:/);
  assert.match(WEBGLLM_COMBINED_RUNTIME_NOTE, /stops being a switch/,
    'the switch is described as temporary, which is the only reason to accept one');
  assert.match(WEBGLLM_COMBINED_RUNTIME_NOTE, /whichever engine can run the model you asked for on the device you are holding/,
    'and the combined thing is described as a choice made per device, which is the part that is actually hard');
});
