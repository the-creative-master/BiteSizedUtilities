// Image generation is gated on the device, not on the release. These tests hold the
// gate where it is meant to be: one sentence, exported from the image module and read
// by every surface that offers a picture or starts one, so that changing what it says
// is a one-line edit rather than a hunt through two files.
//
// The shape this replaced was a pause — one function returning `true` for everybody,
// read by the run and by the picker, with a notice saying the feature was off in this
// release. That was true about the engine and false about the visitor: the engine does
// need WebGPU and has no fallback, but a switch flipped for everybody told every
// browser that *could* always draw that it could not. What is asserted below is the
// correction, including the half that is easy to lose: the sentence still says there is
// no smaller path behind it, because the honest version of "not on this browser" is not
// the same as the hopeful version, and a visitor who reads hope into it will spend ten
// minutes trying to make it work.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { IMAGE_GEN_NO_WEBGPU, detectImageCapabilities } from '../waffle-image-gen.js';

const engineSrc = fs.readFileSync('waffle-image-gen.js', 'utf8');
const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const appSrc = fs.readFileSync('app.js', 'utf8');

test('the pause is gone from every file that used to read it', () => {
  // Asserted as an absence rather than as a replacement, because the failure mode is a
  // leftover: a surface still asking whether the release has image generation switched
  // off is a surface that hides a working feature from a device that could run it.
  for (const [name, src] of [['waffle-image-gen.js', engineSrc], ['waffle-ai.js', aiSrc], ['app.js', appSrc]]) {
    assert.ok(!src.includes('isImageGenPaused'), `${name} has no release-wide pause to ask about`);
    assert.ok(!src.includes('IMAGE_GEN_PAUSE_MESSAGE'), 'and no notice saying the feature is off in this release');
  }
  assert.ok(!fs.existsSync('tests/image-pause.test.js'), 'the suite that pinned the pause went with it');
});

test('the gate is the device, and it is one function and one sentence', async () => {
  assert.equal(typeof detectImageCapabilities, 'function', 'the question asked is what this browser can do');
  assert.match(engineSrc, /export const IMAGE_GEN_NO_WEBGPU =/, 'and the answer, when it is no, is one exported sentence');
  assert.match(IMAGE_GEN_NO_WEBGPU, /needs WebGPU/, 'it gives the reason');
  assert.match(IMAGE_GEN_NO_WEBGPU, /does not expose it/, 'about this browser rather than about the release');
  assert.match(IMAGE_GEN_NO_WEBGPU, /no smaller or slower path/, 'including the part that makes it a limit and not a setting');
  assert.match(IMAGE_GEN_NO_WEBGPU, /The button stays/, 'so nothing reads as removed, because nothing is');
  assert.ok(!/\b(soon|tomorrow|next week|later update|\d{4}-\d{2}-\d{2})\b/.test(IMAGE_GEN_NO_WEBGPU),
    'and it commits to no date it cannot keep — which the notice it replaced did');
});

test('the run refuses before it creates a progress bubble it cannot fill', () => {
  const run = aiSrc.slice(aiSrc.indexOf('async function runImageGeneration'));
  const gate = run.indexOf('if (caps && !caps.hasWebGPU) {');
  assert.ok(gate > 0, 'runImageGeneration checks what this browser can do');
  // The order is the whole point, and it is the same order the pause had to keep. A run
  // that pushed the "Preparing…" bubble first would announce a picture and then explain
  // itself, which reads as a failure rather than as a limit.
  assert.ok(gate < run.indexOf('const imgCfg = activeImageCfg();'), 'before a model is resolved');
  assert.ok(gate < run.indexOf('imageProgress'), 'before any progress state exists');
  assert.ok(gate < run.indexOf('isGenerating = true'), 'and it never claims to be generating');
  assert.ok(gate < run.indexOf('noteImageRun'), 'and before the run is written to the survival record');

  const gated = run.slice(gate, run.indexOf('const imgCfg = activeImageCfg();'));
  assert.match(gated, /role: 'user'/, 'the visitor’s prompt is still echoed');
  assert.match(gated, /IMAGE_GEN_NO_WEBGPU/, 'and answered with the same sentence Settings shows');
  assert.match(gated, /renderMessages\(\);\n    syncComposerState\(\);\n    return;/,
    'so the thread reads as answered rather than dropped');
  // What the pause could not do: say what this particular browser reported about itself.
  // A refusal that carries the device's own reason is a refusal somebody can act on —
  // "WebGPU is disabled in flags" and "this is a phone browser from 2019" lead to
  // different next steps, and without this line both look like the same dead end.
  assert.match(gated, /caps\.reason/, 'and it carries what this browser said, when it said anything');
});

test('Settings says what this browser cannot do, and still offers the search', () => {
  assert.match(appSrc, /const webgpuNote = settingsImageCaps\.hasWebGPU \? '' : ` \$\{IMAGE_GEN_NO_WEBGPU\}`;/,
    'the note is empty on a browser that can draw, which is the difference from a pause');
  const block = appSrc.slice(appSrc.indexOf("const imgList = $('#settings-ai-image-list');"), appSrc.indexOf('renderByokPanel();', appSrc.indexOf("const imgList = $('#settings-ai-image-list');")));
  assert.match(block, /Drawing with <strong>/, 'it names the model that draws');
  assert.match(block, /id="settings-open-image-search"/, 'and it keeps a way to choose a different repository');
  // A row of greyed-out pills was the old claim about the visitor's hardware, and it is
  // gone: there is no picker here any more, so there is nothing to grey out, and the one
  // fact that decides whether this device can draw is stated as a sentence instead.
  assert.ok(!/data-set-img/.test(block), 'no pill to select, disabled or otherwise');
  assert.ok(!/disabled title="Requires WebGPU browser"/.test(block), 'and nothing greyed out as a substitute for saying so');
});

test('both surfaces read the one sentence, and it lives in the image module', () => {
  for (const [name, src] of [['waffle-ai.js', aiSrc], ['app.js', appSrc]]) {
    assert.match(src, /IMAGE_GEN_NO_WEBGPU\n\} from '\.\/waffle-image-gen\.js';/,
      `${name} imports the sentence from the module that owns the engine`);
    assert.ok(src.split('IMAGE_GEN_NO_WEBGPU').length - 1 >= 2,
      `${name} imports it and uses it, rather than writing its own copy of the wording`);
  }
  assert.equal(engineSrc.split('IMAGE_GEN_NO_WEBGPU =').length - 1, 1, 'defined exactly once');
});
