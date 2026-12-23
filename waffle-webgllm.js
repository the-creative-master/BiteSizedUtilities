/**
 * webgllm, beside WLlama rather than instead of it.
 *
 * What it is for, in one sentence: it is the only browser engine anybody has shipped
 * that runs a language model on **WebGL 2**, which is what a device with no WebGPU has
 * left. This kitchen's ladder today answers such a device with single-threaded WASM on
 * the CPU, because that is all llama.cpp can do without a compute-shader API — WebGL 2
 * is OpenGL ES 3.0, and compute shaders arrived in ES 3.1. webgllm writes fragment
 * shaders per architecture instead, which is why it is fast on a phone with no WebGPU
 * and why it can only run the architectures somebody wrote those shaders for.
 *
 * That trade is the whole reason this module is small, is behind a switch, and ships in
 * the backup kitchen only:
 *
 *  - **It runs a closed list of models.** `WEBGLLM_MODEL_IDS` below is webgllm's own
 *    list, and not one of the eighteen rows in `TEXT_MODELS` is on it. So this rung
 *    never fires for a model from the menu — only for one somebody searched for in the
 *    shop whose repository id is on the list. That is not a gap to paper over; it is the
 *    difference between an engine that compiles kernels for any GGUF and one that ships
 *    hand-written shaders for four model families.
 *  - **It is 0.x, six weeks old, and says its own API may change.**
 *  - **Nothing here has been run.** There is no browser in the sandbox this was written
 *    in, so no WebGL context has ever been created by this code and no token has ever
 *    come out of it. The gate, the list and the switch are testable and tested; the
 *    inference is written and reviewed and not witnessed.
 *
 * In the public kitchen none of this exists: `webgllmShipped()` is false, the rung is
 * never emitted, the switch is never drawn, and the module is never imported at runtime
 * because the only `import('webgllm')` is inside the function that runs a completion.
 */

import { isBackupBuild } from './build-mode.js';

/**
 * The models webgllm can run, as repository ids.
 *
 * Written down here rather than read from the package at runtime, because reading it
 * means importing a two-megabyte module to answer a question that gates whether to
 * import that module. A test imports the package and compares the two lists, so an
 * upgrade that adds or drops a model fails in CI with both lists printed rather than
 * quietly widening or narrowing what this kitchen offers.
 *
 * Read from webgllm 0.4.3's own `WEBGL_TEXT_MODELS`.
 */
export const WEBGLLM_MODEL_IDS = [
  'LiquidAI/LFM3-1.7B-GGUF',
  'onnx-community/LFM3-1.7B-ONNX',
  'LiquidAI/LFM2.5-1.2B-Instruct-ONNX',
  'LiquidAI/LFM2.5-1.2B-Thinking-ONNX',
  'LiquidAI/LFM2.5-350M-ONNX',
  'LiquidAI/LFM2.5-350M-GGUF',
  'LiquidAI/LFM2.5-1.2B-Instruct-GGUF',
  'LiquidAI/LFM2.5-1.2B-Thinking-GGUF',
  'unsloth/Qwen3.5-2B-GGUF',
  'onnx-community/Qwen3.5-2B-ONNX',
  'LiquidAI/LFM2-1.2B-Tool-GGUF',
  'onnx-community/LFM2-1.2B-Tool-ONNX',
  'LiquidAI/LFM3-VL-2B-GGUF',
  'LiquidAI/LFM3-VL-2B-ONNX',
  'LiquidAI/LFM2.5-VL-3B-GGUF',
  'LiquidAI/LFM2.5-VL-3B-ONNX',
  'LiquidAI/LFM2.5-VL-1.6B-GGUF',
  'LiquidAI/LFM2.5-VL-1.6B-ONNX',
  'LiquidAI/LFM2.5-VL-450M-GGUF',
  'LiquidAI/LFM2.5-VL-450M-ONNX'
];

/**
 * Whether this build carries the webgllm rung at all.
 *
 * The backup kitchen only. A switch that is off by default is still a switch somebody
 * can find and turn on, and in the public kitchen the honest answer to "why is there a
 * second AI runtime" is not available in the space a settings row has.
 */
export function webgllmShipped(doc) {
  // Takes a document, not an answer, and hands it straight to `isBackupBuild` — the same
  // contract, so a caller can ask about a page it is holding rather than only about the
  // one it is running on. Taking a boolean here instead looked equivalent and was not:
  // `Boolean(someDocument)` is true for any object at all, so a caller that passed a page
  // got "yes" from a kitchen that had never looked at it.
  return Boolean(isBackupBuild(doc));
}

/**
 * Whether the rung goes into the ladder, given the two facts that decide it.
 *
 * Both are parameters rather than reads, so the ladder can be tested for a device that
 * has the switch on without a DOM, a localStorage or a backup page — the three things a
 * test runner does not have and the three this decision depends on.
 */
export function webgllmRungAllowed({ backup = false, enabled = false } = {}) {
  return Boolean(backup && enabled);
}

/**
 * Whether one model is a model webgllm can run.
 *
 * The check is on the repository id, because that is what webgllm takes: `model` is a
 * `WebGlModelId`, a closed union of the twenty strings above, and anything else is
 * refused before a byte is downloaded. A model this kitchen reached by a pasted `.gguf`
 * link or by a file it serves itself has no repository id to match and is refused here
 * rather than at the engine, which is the cheaper place to be told no.
 */
export function webgllmCanRun(model) {
  const repo = String(model?.hfGgufRepo ?? model?.hfId ?? '').trim();
  if (!repo) return false;
  return WEBGLLM_MODEL_IDS.includes(repo);
}

/**
 * The sentence about where this is going.
 *
 * Asked for explicitly, and worth having in the interface rather than only in a
 * changelog: two runtimes behind a switch reads as a choice somebody has to make, and
 * the reason it reads that way is that this is the first step of one thing rather than
 * two features. One engine that runs whatever either of them can, and picks per device,
 * is the intention — and a visitor who turns the switch on is helping find out what that
 * takes rather than choosing a side.
 */
export const WEBGLLM_COMBINED_RUNTIME_NOTE =
  'One runtime, not two: in a later build this stops being a switch and becomes part of the same ladder, so the kitchen picks whichever engine can run the model you asked for on the device you are holding. Until then it is a second engine beside WLlama, and turning it on is how that gets built.';

/**
 * What the switch does and does not do, for the row that carries it.
 *
 * The limit is stated first because it is the part that would otherwise be discovered by
 * pressing a button and watching nothing happen: the rung only exists for models on
 * webgllm's own list, and none of the models on this kitchen's menu are on it.
 */
export function webgllmSwitchNote({ shipped, enabled, supportedCount = WEBGLLM_MODEL_IDS.length } = {}) {
  if (!shipped) {
    return 'Not in this kitchen. The second runtime ships in the backup build only.';
  }
  return enabled
    ? `On. A model that webgllm can run is tried on it before the CPU path — ${supportedCount} repository ids, none of them on this kitchen's menu, so this reaches a model you searched for rather than one you picked.`
    : `Off. Nothing changes for any model. Turning it on adds one rung to the ladder for the ${supportedCount} models webgllm has shaders for, which is where a device with no WebGPU gets a GPU path it does not have today.`;
}

/**
 * The instance a turn is running on, kept so a wedged one can be let go.
 *
 * `runBrowserInference` discards whichever runtime stopped answering, and before this
 * existed an unknown kind fell through to `disposeBrowserModels()` — so a webgllm attempt
 * that wedged would have evicted the ONNX models, which is the one engine that was still
 * working. Discarding the wrong runtime is worse than discarding none, because the ladder
 * then fails a second time for a reason nobody can see.
 */
let activeLlm = null;

/**
 * Let go of the engine: every model it holds, and the reference to it.
 *
 * webgllm has no `dispose`. `unloadModel()` with no argument releases what is loaded,
 * which is the part that matters — the weights are what occupy the GPU and the memory
 * budget. The worker it started is its own and goes when the instance does; a caller that
 * needs the worker gone too can pass one in through `WebGLLMOptions.worker` and terminate
 * it itself, which this kitchen does not do because there is only ever one engine running
 * a turn at a time.
 */
export async function disposeWebgllm() {
  const llm = activeLlm;
  activeLlm = null;
  if (!llm) return false;
  try {
    await llm.unloadModel();
  } catch {
    // A teardown that throws is a teardown that has already failed at the thing it was
    // called for. Dropping the reference still releases it, so this reports nothing.
  }
  return true;
}

/** Whether an engine is currently held. Read by the log and by nothing that decides. */
export function webgllmHeld() {
  return Boolean(activeLlm);
}

/**
 * Run one streaming completion on webgllm.
 *
 * Shaped to be consumed the way the WLlama stream already is — an async iterable of
 * OpenAI chunks, with the text in `choices[0].delta.content` and reasoning, where a
 * model produces it, in `choices[0].delta.reasoning_content` — so the reader downstream
 * does not have to know which engine produced the chunk.
 *
 * The import is inside the function and nowhere else in the repository. That is what
 * keeps two megabytes of engine out of the public bundle and out of every backup-kitchen
 * load where the switch is off: a module-level import would be fetched by a page that
 * can never call this.
 */
export async function streamWebgllmChat({
  model,
  messages,
  maxTokens = 512,
  temperature = 0.7,
  signal,
  contextLength,
  onProgress,
  webgpu = 'auto'
} = {}) {
  const repo = String(model?.hfGgufRepo ?? model?.hfId ?? '').trim();
  if (!WEBGLLM_MODEL_IDS.includes(repo)) {
    throw new Error(`webgllm has no shaders for ${repo || 'a model with no repository id'}`);
  }
  const { WebGLLM } = await import('webgllm');
  const llm = new WebGLLM({
    // 'auto' is WebGPU where the browser has it and WebGL 2 where it does not, which is
    // the whole reason this rung exists: the devices it is for are the ones with no
    // WebGPU, and the devices that have one get the same engine on the faster API.
    webgpu,
    logLevel: 'warn',
    ...(contextLength ? { contextLength } : {}),
    ...(onProgress ? { onProgress } : {})
  });
  // Held before the support check rather than after the stream starts, so a refusal
  // mid-download still leaves something for disposeWebgllm to let go of.
  activeLlm = llm;
  // Thrown rather than returned: webgllm checks for WebGL 2, float render targets and a
  // worker it can start, and a device missing any of them cannot run this at all. Asking
  // before the download is the difference between a refusal and a wasted 200 MB.
  llm.checkSupport();
  // The signal goes in the request options, not the body — webgllm follows the OpenAI
  // client's shape here, and putting it in the body would be silently ignored, which is
  // the worst way for a Stop button to fail.
  return llm.chat.completions.create(
    {
      model: repo,
      messages,
      max_tokens: maxTokens,
      temperature,
      stream: true
    },
    signal ? { signal } : undefined
  );
}
