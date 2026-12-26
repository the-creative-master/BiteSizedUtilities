// 1.3.1 puts a vision model on the public menu, and takes the previous one off
// it. Both halves are easy to get wrong in the same direction: a vision model
// whose projector never loads is a chat model wearing a misleading name, and a
// model removed from a menu must not be removed from the kitchen that still
// routes photos to it. These pin the wiring rather than the intent.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TEXT_MODELS,
  OFFERED_TEXT_MODEL_IDS,
  TVBR_OFFERED_TEXT_MODEL_IDS,
  ALL_OFFERED_TEXT_MODEL_IDS,
  offeredTextModels,
  visionRoutes, modelCanSee, ONNX_VISION_ID
} from '../waffle-browser-ai.js';

const byId = id => TEXT_MODELS.find(m => m.id === id);
const aiSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
const uiSrc = fs.readFileSync('waffle-ai.js', 'utf8');

test('the vision model is priced as two files, because it is two files', () => {
  const vlm = byId('minicpm-v-4.6');
  assert.ok(vlm, 'it is in the table');
  assert.ok(OFFERED_TEXT_MODEL_IDS.includes(vlm.id), 'and on the public menu');
  assert.equal(vlm.hfGgufRepo, 'openbmb/MiniCPM-V-4.6-gguf', 'from the maker, not a mirror');
  assert.equal(vlm.hfGgufQuant, 'Q4_K_M');
  assert.deepEqual(vlm.ggufQuants, ['Q4_K_M'], 'one quant, so the budget is a number and not a range');
  assert.equal(vlm.mmprojFile, 'mmproj-model-f16.gguf', 'and it names the projector it cannot see without');

  // 505 MiB of Q4_K_M plus a 1057 MiB f16 projector. Both were read off the
  // repository's own tree in bytes in 1.3.2 — MiniCPM-V-4_6-Q4_K_M.gguf is
  // 529,101,504 and mmproj-model-f16.gguf is 1,108,746,944 — because 1.3.1
  // carried 529 and 1110, which are those same two files in decimal MB in a field
  // fmtMB() fills with MiB. What the device holds is the total, so the total is
  // what the budget carries: pricing this model as its language file alone would
  // under-state it by more than a phone's whole wasm budget.
  assert.equal(vlm.sizeSource, 'measured', 'and it says the size was measured');
  assert.equal(vlm.mmprojMB, 1057, 'the projector is budgeted');
  assert.equal(vlm.ggufMB, 505 + 1057, 'and the budget is the two files added together');
  // 1.3.1 put "Recommended" on this badge and it was not earned: the model has
  // never loaded in this kitchen, on any device, and the word came from a
  // repository page. What is known is that its source was read, so that is what
  // the badge says — and the three models on this menu that *have* been watched
  // working are the ones marked as such.
  assert.equal(vlm.evidence, 'repo', 'its source was read; the model was never loaded here');
  assert.ok(!/Recommended/i.test(vlm.badge), 'the badge recommends nothing it has not earned');
  assert.ok(!/reliable|best|fastest/i.test(vlm.badge), 'and claims no other title it cannot back');
  assert.match(vlm.badge, /never loaded here/, 'it states what is actually known about it');
  assert.match(vlm.badge, /1562 MB/, 'in the same number the fit check weighs');
  assert.match(vlm.desc, /1562 MB/, 'and the line under it agrees');
  assert.match(vlm.desc, /505 MB/, 'broken down, so nobody has to guess which half is which');
  assert.match(vlm.desc, /1057 MB/, 'including the projector');
  assert.ok(!vlm.hfId, 'no ONNX build is invented for it: its vision goes through the projector path');

  const projectors = TEXT_MODELS.filter(m => m.mmprojFile);
  assert.equal(projectors.length, 1, 'exactly one entry declares a projector');
  assert.equal(projectors[0].id, 'minicpm-v-4.6');
});

test('the projector file can never be picked as the model', () => {
  // A vision repo publishes its projector beside the weights, both ending in
  // .gguf. The candidate filter is what stops a resolver looking for "the
  // smallest Q-whatever in here" from loading 1.11 GB of clip encoder and
  // calling it a language model.
  assert.match(aiSrc, /function ggufCandidates\(files\) \{/, 'the filter exists');
  const fn = aiSrc.slice(aiSrc.indexOf('function ggufCandidates(files) {'));
  assert.match(fn.slice(0, 300), /!\/mmproj\/i\.test\(f\.path\)/,
    'and it excludes anything named mmproj');
});

test('a photo goes to the model on screen when that model can already see it', () => {
  // The bug this exists for. The chain used to name its own vision model and never ask
  // which one the visitor had chosen, so a photo sent beside Qwen 3.5 0.8B — a model that
  // encodes pixels itself — downloaded MiniCPM-V 4.6 first: 505 MB of weights and a
  // 1057 MB projector, on a phone, to answer a question the chosen model was chosen for.
  const chosen = byId(ONNX_VISION_ID);
  assert.equal(modelCanSee(chosen), 'onnx', 'the chosen model can see, by the ONNX route');

  const routes = visionRoutes(chosen);
  assert.equal(routes[0].model.id, chosen.id, 'so it is tried first');
  assert.equal(routes[0].via, 'onnx', 'through the engine that carries its way of seeing');
  assert.ok(routes.findIndex(r => r.model.id === 'minicpm-v-4.6') > 0,
    'and the projector model is still in the chain — behind it, not instead of it');

  // The other vision model, chosen, keeps the order it always had: this is not a swap of
  // one hardcoded model for another.
  const projectorChosen = byId('minicpm-v-4.6');
  const projectorRoutes = visionRoutes(projectorChosen);
  assert.equal(projectorRoutes[0].model.id, 'minicpm-v-4.6');
  assert.equal(projectorRoutes[0].via, 'projector');
  assert.equal(projectorRoutes[1].model.id, ONNX_VISION_ID, 'with the ONNX path behind it, as before');
});

test('a photo is never handed to a model that cannot see it, whichever model is on screen', () => {
  // The invariant the old block stated in a comment and the new one has to keep: images
  // must reach a model that can actually see, never a blind text-only one, because a
  // photo sent to a blind model produces a fluent description of nothing.
  for (const m of [...TEXT_MODELS, null, undefined, { id: 'a-searched-model' }]) {
    const routes = visionRoutes(m);
    const label = m?.id || String(m);
    assert.ok(routes.length >= 2, `${label}: the chain still has both ways of seeing to fall back on`);
    for (const r of routes) {
      assert.equal(modelCanSee(r.model), r.via,
        `${label}: ${r.model.id} is routed by "${r.via}", which is not what the table says it can do`);
    }
    const blind = byId('qwen2.5-1.5b');
    assert.ok(!routes.some(r => r.model.id === blind.id), `${label}: a blind model is never in the chain`);
    // No engine tried twice for the same model: a duplicate is a second download of
    // weights that are already on the device, or a second failure of the same kind.
    const keys = routes.map(r => `${r.model.id}:${r.via}`);
    assert.equal(new Set(keys).size, keys.length, `${label}: ${keys.join(', ')} repeats a route`);
  }

  // A model found by search that carries its own projector is seen as able to look at a
  // photo without anybody adding it to a list first, because the capability is read off
  // the entry rather than off a roster of ids.
  const searched = { id: 'custom-gguf', mmprojFile: 'mmproj-model-f16.gguf', hfGgufRepo: 'someone/vision-GGUF' };
  assert.equal(modelCanSee(searched), 'projector');
  assert.equal(visionRoutes(searched)[0].model.id, 'custom-gguf', 'and it goes first, ahead of both built-ins');
});

test('the projector model is found in the table rather than named beside the routing', () => {
  // Found, not hardcoded: a second list saying "this one is the vision model" is a second
  // chance for the routing and the table to disagree. It moved into the module that owns
  // the table when the order became a function, and the reason travels with it.
  assert.match(aiSrc, /const projector = models\.find\(m => m\.mmprojFile && m\.hfGgufRepo\) \|\| null;/,
    'the route order asks the table which entry declares a projector');
  assert.match(aiSrc, /export const ONNX_VISION_ID = 'qwen3\.5-0\.8b';/,
    'the ONNX vision id lives beside the table it indexes');
  assert.match(aiSrc, /if \(m\.loader === 'qwen3_5'\) return 'onnx';/,
    'and the ONNX way of seeing is read off the loader that encodes pixels, not off a second flag');

  // What the chain does with each route, in the file that builds it.
  assert.match(uiSrc, /for \(const route of visionRoutes\(cfg\)\) \{/,
    'the chain asks the module for an order instead of naming models itself');
  assert.match(uiSrc, /pushWllama\(true, route\.model, true, false, 'wllama-gpu'\);\s*\n\s*pushWllama\(false, route\.model, true, false, 'wllama-cpu'\);/,
    'a projector route is tried on the GPU path and the CPU path, each named so the log can say which one ran');
  assert.match(uiSrc, /pushVisionOnnx\(route\.model\.id\);/,
    'and an ONNX route is tried across the devices this kitchen can reach');
  assert.match(uiSrc, /vision: true, step: 'onnx-npu'/, 'every ONNX vision attempt says it is a vision attempt');
  assert.match(uiSrc, /mmprojFile: m\.mmprojFile \|\| null/, 'the projector name travels with the attempt');
  assert.match(uiSrc, /vision \?\s*imageUrls : \[\]/, 'and only a vision step is handed the photos');
  assert.match(uiSrc, /mmprojFile: step\.mmprojFile \|\| null, imageUrls: step\.vision \? imageUrls : \[\]/,
    'both reach the loader that needs them');
  // The message used to name both vision models in a sentence of its own. It names the
  // attempts now, each by the label it ran under, because a key of your own can be in
  // this chain too and a hardcoded pair of model names would have left it out — the
  // same mistake as a hardcoded projector id, one level up.
  assert.ok(!/MiniCPM-V 4\.6 with its projector/.test(uiSrc),
    'no pair of model names is written into the failure a second time');
  assert.match(uiSrc, /failures\.map\(f => `• \$\{f\.step\} → \$\{f\.message\}`\)/,
    'the message a visitor reads when nothing could run lists what was tried, by its own label');
  assert.ok(!/const onnxVisionId =/.test(uiSrc),
    'the id is not declared a second time in the routing, where it could drift from the table');
});

test('the projector loads for a turn that has a photo, and never for one that does not', () => {
  assert.match(aiSrc, /const wantsVision = Array\.isArray\(imageUrls\) && imageUrls\.length > 0;/);
  assert.match(aiSrc, /wantsVision && mmprojFile && hfRepo \? ggufUrlFor\(hfRepo, mmprojFile\) : null/,
    'the projector URL is built from a repo and a filename that both exist');
  assert.match(aiSrc, /\.\.\.\(mmprojUrl \? \{ mmprojUrl \} : \{\}\)/,
    'and it is only added to the load parameters when there is one');
  // 1.11 GB of weights a text turn would pay for twice — in download and in
  // heap — is the cost this guard exists to avoid.
  assert.ok(!/\.\.\.\(mmprojFile \? \{ mmprojUrl/.test(aiSrc), 'it is not keyed on the config alone');
  assert.match(aiSrc, /if \(wantsVision && !mmprojUrl\) \{/, 'a turn with a photo and no projector');
  assert.match(aiSrc, /throw new Error\(`This model cannot see/,
    'refuses instead of running blind: describing a photo the model was never given produces fluent nonsense');
});

test('images are read as bytes and attached to the turn being answered', () => {
  assert.match(aiSrc, /return await r\.arrayBuffer\(\);/, 'the projector takes bytes, not a URL');
  assert.match(aiSrc, /Could not read attached image \$\{i \+ 1\}/,
    'and a photo that cannot be read is an error, not a turn that quietly loses it');
  assert.match(aiSrc, /i === fittedMsgs\.length - 1 && m\.role === 'user'/,
    'attached to the last user message only');
  assert.match(aiSrc, /\.\.\.imageBytes\.map\(data => \(\{ type: 'image', data \}\)\)/, 'before the text');
  assert.match(aiSrc, /\{ type: 'text', text: m\.content \}/, 'which stays the question being asked');
});

test('SmolLM3 3B states the sizes its repository actually publishes', () => {
  const m = byId('smollm3-3b');
  assert.ok(m && OFFERED_TEXT_MODEL_IDS.includes(m.id), 'it is on the public menu');
  assert.equal(m.hfGgufRepo, 'bartowski/HuggingFaceTB_SmolLM3-3B-GGUF');
  assert.equal(m.hfGgufQuant, 'Q4_K_M');
  assert.deepEqual(m.ggufQuants, ['Q4_K_M', 'Q5_K_M', 'Q6_K'], 'four bit and up: below that a 3B loses the reason to download a 3B');
  // Read off the repository tree in bytes: Q4_K_M 1,915,305,792 (1826.6 MiB),
  // Q5_K_M 2,213,756,736 (2111.1), Q6_K 2,530,860,864 (2413.5). ggufMB is the
  // ceiling the fit check budgets against, so it carries the largest quant the
  // range allows. 1.3.1 had 2530 here, which is Q6_K in decimal MB.
  assert.equal(m.ggufMB, 2414);
  assert.equal(m.sizeSource, 'measured');
  assert.equal(m.evidence, 'repo', 'its source was read; the model was never loaded here');
  assert.match(m.badge, /2414 MB/, 'the badge says the ceiling');
  assert.match(m.badge, /1827 MB/, 'and the quant it starts from');
  assert.match(m.desc, /2414 MB/, 'so does the line under it');
  assert.match(aiSrc, /Q4_K_M 1,915,305,792/, 'and the entry gives the byte count it was converted from');
  assert.ok(!m.hfId, 'GGUF only, like Falcon 3 1B, with no ONNX repo invented for it');
});

test('Qwen 3.5 0.8B came off the menu and stayed in the kitchen', () => {
  const m = byId('qwen3.5-0.8b');
  assert.ok(m, 'still in the table: deleting an entry breaks CI, the source reports and a stored preference');
  assert.ok(!OFFERED_TEXT_MODEL_IDS.includes(m.id), 'off the public menu');
  assert.ok(!TVBR_OFFERED_TEXT_MODEL_IDS.includes(m.id), 'and off the test kitchen’s — it is not being tried, it is being replaced');
  assert.ok(!ALL_OFFERED_TEXT_MODEL_IDS.includes(m.id), 'so no deploy pre-caches it any more');
  assert.match(m.badge, /Off the menu/, 'which the badge would have said if a picker ever showed it');
  assert.match(m.badge, /ONNX vision engine/, 'and what it is still for');
  assert.equal(m.loader, 'qwen3_5', 'the transformers.js vision path is intact');
  assert.match(m.desc, /MiniCPM-V 4\.6 took the vision slot/, 'the reason is written where the entry is');
  assert.match(aiSrc, /Qwen3_5ForConditionalGeneration/, 'the code that loads it is still there');
});

test('both menus still read cheapest first, and no badge claims a title it can lose', () => {
  const ladder = ids => ids.map(id => byId(id).ggufMB);
  const asc = a => a.every((v, i) => i === 0 || a[i - 1] <= v);
  const pub = ladder(OFFERED_TEXT_MODEL_IDS);
  const tvbr = ladder(TVBR_OFFERED_TEXT_MODEL_IDS);
  assert.ok(asc(pub), `the public menu ascends: ${pub.join(' ')}`);
  assert.ok(asc(tvbr), `and so does the test kitchen's: ${tvbr.join(' ')}`);
  // The 1.7B's badge used to say "Biggest on the public menu". A superlative is
  // a claim the picker repeats on every open, and it goes stale the first time
  // something heavier joins — which is exactly what happened.
  for (const m of offeredTextModels()) {
    assert.ok(!/biggest/i.test(m.badge), `${m.id} claims no superlative`);
  }
  assert.equal(pub.at(-1), 2414, 'the heaviest thing on the public menu is the 3B');
  // Thirteen rungs since 1.4.9 added K2 Horizon at a measured 635 MiB, which is the fifth rung and
  // lands exactly where its size says it should. Twelve since 1.4, which put the four held-back
  // models on the public menu.
  // The four it added are 1500, 1800, 1850 and 2400 — the three sizes nobody has
  // measured and the one nobody has run, all table figures. The ladder still ascends
  // with them in it, which is the only thing this test was ever really about: a
  // cost-ordered menu has to stay cost-ordered when a cost-ordered model joins it.
  assert.deepEqual(pub, [320, 369, 385, 460, 635, 882, 1050, 1500, 1562, 1800, 1850, 2400, 2414],
    'and every rung is the corrected MiB figure, cheapest download first');
  assert.deepEqual(pub, tvbr,
    'both kitchens read the same ladder now, because they offer the same thirteen models');
});
