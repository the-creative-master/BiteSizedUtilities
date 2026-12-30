// 1.4.8.5 raised the ceiling on how long an answer may be, and made the context window a
// setting instead of two constants read directly by the loader and the fitter.
//
// Both halves were reported from the live kitchen: a reply cut at 520 tokens does not look
// like a limit, it looks like a broken model — it stops inside an unclosed ```python fence
// with the Copy and Save buttons rendered inside it. So the control that already existed for
// sampling now goes to 8192, and the window it shares with the prompt goes with it.
//
// What has to stay true while that happens is the arithmetic the reliability suite proves:
// prompt + reply must fit inside n_ctx. Hence a single resolver, clamped by the device, and
// hence these tests running the shipped function rather than restating it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SAMPLING_CONTROLS,
  CONTEXT_CEILING_TOKENS,
  CONTEXT_UNKNOWN_MEMORY_GB,
  contextWindowFor,
  WLAMA_CTX_CPU,
  WLAMA_CTX_GPU,
  WEBGLLM_CTX,
  CTX_MARGIN_TOKENS,
  setAiSamplingField,
  fitChatToTokenBudget
} from '../waffle-browser-ai.js';

const NL = String.fromCharCode(10);
const browserSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
const byokSrc = fs.readFileSync('waffle-byok.js', 'utf8');
const serverSrc = fs.readFileSync('waffle-ai-server.js', 'utf8');

// The preferences live in localStorage, and a control that cannot be set cannot be tested.
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};

function clearPrefs() {
  for (const c of SAMPLING_CONTROLS) setAiSamplingField(c.field, null);
}

test('the reply budget goes a long way past what it used to stop at', () => {
  const reply = SAMPLING_CONTROLS.find(c => c.field === 'replyTokens');
  assert.equal(reply.max, 8192, 'way higher than the 1024 that was cutting answers in half');
  assert.equal(reply.min, 64, 'and the floor is unchanged, because a 64-token answer is still an answer');

  const ctx = SAMPLING_CONTROLS.find(c => c.field === 'contextTokens');
  assert.ok(ctx, 'and there is now a control for the window the reply shares with the prompt');
  assert.equal(ctx.max, CONTEXT_CEILING_TOKENS, 'its ceiling is the constant the resolver clamps to');
  assert.equal(ctx.wllamaKey, null, 'it is not a sampling field: nothing takes it per request');
  assert.equal(ctx.onnxKey, null, 'and the same on the ONNX path');
  assert.equal(ctx.atLoad, true, 'so the control says out loud that it applies when a model is next loaded');
});

test('the window is asked for in one place, by both GGUF engines', () => {
  clearPrefs();
  // With nothing set, every engine must get exactly the number it shipped with: this is the
  // claim that the change is a ceiling and not a silent reconfiguration of every device.
  assert.equal(contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: 8 }), WLAMA_CTX_CPU);
  assert.equal(contextWindowFor(WLAMA_CTX_GPU, { deviceMemoryGB: 8 }), WLAMA_CTX_GPU);
  assert.equal(contextWindowFor(WEBGLLM_CTX, { deviceMemoryGB: 8 }), WEBGLLM_CTX);

  // Since 1.5.1.5 the ceiling is 32768 and the charge is half a gigabyte per thousand tokens,
  // so asking for the whole ceiling lands on twice what it used to, device for device.
  setAiSamplingField('contextTokens', 32768);
  assert.equal(contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: 8 }), 16384,
    'an 8GB device is charged about half a gigabyte per thousand tokens');
  assert.equal(contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: 4 }), 8192);
  assert.equal(contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: 0 }), 8192,
    'and a device that says nothing is assumed to hold 4GB, not infinity');
  assert.equal(contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: 2 }), 4096,
    'a 2GB phone asking for the ceiling is answered with 4k, not with what it asked for');
  assert.equal(contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: 1 }), 2048,
    'and it is never pushed below the number the engine shipped with, which the device already survived');
  assert.equal(contextWindowFor(WEBGLLM_CTX, { deviceMemoryGB: 1 }), WEBGLLM_CTX,
    'that floor is what keeps a weak device from being made worse by a control it never touched');

  setAiSamplingField('contextTokens', 3000);
  assert.equal(contextWindowFor(WEBGLLM_CTX, { deviceMemoryGB: 8 }), 3000,
    'a request below the shipped window is honoured rather than rounded up to it');
  clearPrefs();
});

test('the unknown-memory assumption is written down, not buried', () => {
  // navigator.deviceMemory is absent on iOS, Safari and a lot of Huawei devices, which is
  // most of the phones this kitchen runs on. The value of the constant IS the decision.
  assert.equal(CONTEXT_UNKNOWN_MEMORY_GB, 4, 'absent means 4GB, so the default is the cautious one');
  assert.match(browserSrc, /absent entirely on iOS, Safari and a lot of Huawei devices/);
  assert.match(browserSrc, /guessing high costs a WASM heap that dies on load/,
    'and the file says which way the failure mode is asymmetric');
});

test('every engine that can take a window asks the resolver for it', () => {
  // The whole point of one resolver is that "wired" stops being four separate claims. The first
  // cut of this connected two GGUF runtimes and left the ONNX path reading its constant, which
  // is the default engine \u2014 the control on screen did nothing for the model almost everybody
  // starts with. So this counts the call sites rather than trusting that one was added.
  const sites = browserSrc.match(/contextWindowFor\(/g) || [];
  assert.ok(sites.length >= 4, `resolver called by webgllm, wllama's fit, wllama's loader and ONNX, got ${sites.length - 1}`);
  assert.match(browserSrc, /const onnxWindow = contextWindowFor\(ONNX_PROMPT_BUDGET/, 'ONNX');
  assert.match(browserSrc, /const webgllmCtx = contextWindowFor\(WEBGLLM_CTX/, 'webgllm');
  assert.match(browserSrc, /const fitWindow = contextWindowFor\(WLAMA_CTX_CPU/, 'WLlama\u2019s fit');
  assert.match(browserSrc, /const loadCtx = contextWindowFor\(gpu \? WLAMA_CTX_GPU : WLAMA_CTX_CPU/, 'WLlama\u2019s loader');
  assert.ok(!/promptBudget: ONNX_PROMPT_BUDGET/.test(browserSrc),
    'and no engine still fits against a constant the control cannot reach');
});

test('prompt plus reply still cannot exceed the window that was asked for', () => {
  for (const [memGB, asked] of [[0, 32768], [4, 32768], [8, 32768], [8, 1024]]) {
    setAiSamplingField('contextTokens', asked);
    const win = contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: memGB });
    const budget = Math.max(64, win - 4000 - CTX_MARGIN_TOKENS);
    const f = fitChatToTokenBudget({
      systemPrompt: 'You are Sir Waffle, a helper in BiteSizedUtilities.'.repeat(40),
      messages: [{ role: 'user', content: 'write me a long story about a robot' }],
      promptBudget: budget
    });
    const reply = Math.max(48, Math.min(4000, win - f.systemTokens - f.promptTokens - CTX_MARGIN_TOKENS));
    assert.ok(f.systemTokens + f.promptTokens + reply <= win,
      `mem=${memGB}GB asked=${asked}: ${f.systemTokens}+${f.promptTokens}+${reply} must fit ${win}`);
    assert.ok(f.messages.length >= 1, 'and the turn is still there to be answered');
  }
  clearPrefs();
});

test('the ceilings that are not local no longer share one number', () => {
  assert.match(byokSrc, /export const BYOK_MAX_TOKENS = 8192;/,
    'a visitor paying for their own key is not limited by the free hosted path');
  assert.match(serverSrc, /Number\(body\.maxTokens\) \|\| 520, 16\), 4096\)/,
    'the shared hosted model gets its own, higher-than-before but not identical, ceiling');
  assert.match(serverSrc, /A ceiling is not a default/,
    'and the file says so, because the default staying at 520 is the reason the free tier is affordable');
});

test('the log reports the window it was given', () => {
  // A bug report that says "the answer got cut" is unanswerable without this number.
  assert.match(browserSrc, /n_ctx=\$\{s\.contextTokens\}:at_load/,
    'describeSampling carries it, marked as a load-time value so it is not read as a sampling field');
  assert.match(browserSrc, /const loadCtx = contextWindowFor\(gpu \? WLAMA_CTX_GPU : WLAMA_CTX_CPU/,
    'and the loader asks the resolver once, into one name, instead of reading a constant twice');
  assert.match(browserSrc, /n_ctx: loadCtx,/, 'which is what it passes');
  assert.ok(!/n_ctx: gpu \?/.test(browserSrc),
    'and no call site reads the two constants on its own any more');
});
