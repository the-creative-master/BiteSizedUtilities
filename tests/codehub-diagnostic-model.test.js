/**
 * Which model CodeHub's error helper asks for, and why it is not the 350M any more.
 *
 * The change is one function: `codeDiagnosticModelId(profile)` in tools-code.js. It
 * is exported for exactly this reason, because everything downstream of it is
 * unreachable from Node — `streamWaffleChat` walks a ladder of WebGPU, a WASM
 * runtime, ONNX and a local server, and a test that tried to follow it would end up
 * asserting which of those four failed first rather than which model was chosen.
 *
 * So the decision is driven here the way the kitchen drives it in a browser: real
 * device diagnostics in, `aiSpeedProfile` in the middle, a model id out. The device
 * shapes are the awkward ones `detectDeviceDiagnostics()` actually produces — a
 * HarmonyOS browser that reports no memory at all, a GPU that exists but cannot hold
 * f16 weights, a first run before detection has answered.
 *
 * The floor is the part worth a test of its own, because it is the part that would
 * rot silently: no device shape may put this helper back on a model too small to
 * explain an error. A tier that could reach 350M again would be the bug this release
 * fixes, wearing a reason. 1.4.9 lowers the floor's wording from a billion
 * parameters to 0.9B — the size of the model it appoints — and says why beside the
 * assertion, rather than leaving the number to be quietly relaxed later.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { codeDiagnosticModelId } from '../tools-code.js';
import {
  TEXT_MODELS, aiSpeedProfile, estimateWasmBudgetBytes, allOfferedTextModels, DEFAULT_TEXT_MODEL_ID
} from '../waffle-browser-ai.js';

const codeSrc = fs.readFileSync('tools-code.js', 'utf8');
const registrySrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');

const byId = id => TEXT_MODELS.find(m => m.id === id);

/** The profile the kitchen computes for a device reporting these facts, or none. */
const profileFor = diag => (diag
  ? aiSpeedProfile({ ...diag, wasmBudgetBytes: estimateWasmBudgetBytes(diag) })
  // Detection that threw, or has not finished, hands the helper null — and the
  // profile it gets from that says "not tight", which is the right default for a
  // first run: better to try the code model than to decide in advance that the
  // device cannot carry it.
  : aiSpeedProfile(null));

/** Billions of parameters, read off the registry's own label — the only size claim it makes. */
const paramsOf = entry => {
  const m = /(\d+(?:\.\d+)?)B/i.exec(entry.label);
  assert.ok(m, `${entry.id} is labelled with a parameter count: ${entry.label}`);
  return parseFloat(m[1]);
};

/*
  Device shapes, each one a thing this kitchen has already had to handle rather than
  a hypothesis: a desktop whose GPU holds the weights, the same GPU without f16
  support (the "an adapter exists and is useless" case the budget function was
  written for), a HarmonyOS phone reporting no deviceMemory, an ordinary tablet, and
  a phone with 2 GB. `null` is the first run, before detection has answered.
*/
const DEVICES = [
  { name: 'a desktop with a GPU that holds the weights', diag: { hasWebGPU: true, gpuHoldsWeights: true, deviceMemoryGB: 8 } },
  { name: 'a desktop whose GPU cannot hold f16', diag: { hasWebGPU: true, gpuHoldsWeights: false, deviceMemoryGB: 8 } },
  { name: 'a HarmonyOS phone that reports no memory', diag: { hasWebGPU: false, deviceMemoryGB: 0, memoryTightPlatform: true } },
  { name: 'a 4 GB tablet on a memory-tight platform', diag: { hasWebGPU: false, deviceMemoryGB: 4, memoryTightPlatform: true } },
  { name: 'an ordinary 4 GB tablet', diag: { hasWebGPU: false, deviceMemoryGB: 4 } },
  { name: 'an 8 GB laptop with no GPU', diag: { hasWebGPU: false, deviceMemoryGB: 8 } },
  { name: 'a 2 GB phone', diag: { hasWebGPU: false, deviceMemoryGB: 2 } },
  { name: 'a first run, before detection has answered', diag: null }
];

const ROOMY = codeDiagnosticModelId({ tight: false });
const TIGHT = codeDiagnosticModelId({ tight: true });

test('the helper runs on two models now, and both are bigger than the 350M they replace', () => {
  assert.notEqual(ROOMY, TIGHT, 'a tier that named one model twice would not be a tier');

  for (const [which, id] of [['the roomy-device model', ROOMY], ['the tight-device model', TIGHT]]) {
    const entry = byId(id);
    // The mistake being repaired here was a pin aimed at an entry with no weights
    // behind it, so every one of these is the check that would have caught it.
    assert.ok(entry, `${which}, ${id}, is a real entry in the registry`);
    assert.ok(!entry.arrivesIn, `${which} is not reserved behind a release that may not come`);
    assert.ok(entry.hfGgufRepo && entry.hfGgufQuant, `${which} names a repository and a quant to fetch`);
    assert.ok(entry.ggufMB > 0, `${which} has a size written down: ${entry.ggufMB} MB`);
    // Compared by id, and not by identity. `allOfferedTextModels()` returns the
    // model *rows*, so `.includes(id)` with a string was always false and this
    // assertion passed whatever the menu said. That is how the claim below drifted
    // for the tight tier unnoticed: Falcon 3 1B has been an ordinary offered row the
    // whole time. Only the roomy tier is on no menu, and only it needs to be — it is
    // the larger download of the two, and nothing in the kitchen should offer 700 MB
    // to somebody who opened it to chat.
    const onMenu = allOfferedTextModels().some(m => m.id === id);
    // 1.4.9 inverts the arrangement 1.3.10 chose, and says why rather than
    // leaving the old assertion to be deleted in passing. The roomy tier used
    // to be on no menu, because 700 MB is too much to offer somebody who
    // opened the kitchen to chat. K2 Horizon is on the menu now — between the
    // Falcon and the Qwen 2.5 1.5B by cost — because 1.4.9 lists it by name
    // among Recommended Models as well as pinning it here, and a recommendation
    // naming a model the picker cannot pick would be a button that does
    // nothing. Deliberate, both ways; the badge says which job it holds.
    assert.ok(onMenu,
      `${which} is an offered row at ${entry.ggufMB} MB`);
    if (id === ROOMY) {
      assert.match(entry.badge, /coding helper/,
        `${which} says on its badge which tier it is: ${entry.badge}`);
    }

    const params = paramsOf(entry);
    // The floor is 0.9B since 1.4.9 — the size of the model this release
    // appoints — and it is a floor on the tier, not a rounded compliment: the
    // tight tier is held to the same number, so neither tier can drift down
    // to something tiny where a tier test would not look.
    assert.ok(params >= 0.9, `${which} is at least 0.9 billion parameters, and it is ${params}B`);
    assert.ok(params > 0.35, `which is more than the 350M this job used to run on`);
    // A billion parameters at three to four bits a weight is a few hundred MB, so the
    // download is the honest proxy for the capability claim the change is making.
    assert.ok(entry.ggufMB > 213, `${which} is a bigger download than the 213 MB it replaces, which is the point`);
  }

  assert.equal(ROOMY, 'k2-horizon-0.9b', 'a device with room gets K2 Horizon, the reasoning model 1.4.9 appoints');
  assert.equal(TIGHT, 'falcon3-1b',
    'and a device without gets the largest of the three entries here whose evidence is real hardware rather than a repository page');
});

test('every device shape gets one of those two, and the tight ones get the lighter', () => {
  const seen = { tight: 0, roomy: 0 };
  for (const { name, diag } of DEVICES) {
    const profile = profileFor(diag);
    const id = codeDiagnosticModelId(profile);
    assert.ok([ROOMY, TIGHT].includes(id), `${name} gets a model this helper is allowed to use, and got ${id}`);
    if (profile.tight) {
      assert.equal(id, TIGHT, `${name} reports it is tight, so it gets the lighter of the two`);
      seen.tight += 1;
    } else {
      assert.equal(id, ROOMY, `${name} has room, so it gets the code model`);
      seen.roomy += 1;
    }
  }
  // Both branches have to be reached by a real device, or the sweep above proves
  // nothing about the tier and only proves the default.
  assert.ok(seen.tight >= 2, `${seen.tight} of these devices are tight, including the ones that report no memory`);
  assert.ok(seen.roomy >= 3, `and ${seen.roomy} are not`);
});

test('no profile at all can put the helper back on a model too small to explain an error', () => {
  // Junk in, a model out: the helper is called with whatever `aiSpeedProfile` made
  // of whatever `detectDeviceDiagnostics` managed to find out, and on a browser that
  // throws in the middle of detection that is very little.
  const junk = [null, undefined, {}, { tight: false }, { tight: true }, { tight: 0 }, { tight: 1 }, { tight: 'yes' }, NaN, 0];
  for (const profile of junk) {
    const id = codeDiagnosticModelId(profile);
    const entry = byId(id);
    assert.ok(entry, `${JSON.stringify(profile) ?? String(profile)} still resolves to a model in the registry, and got ${id}`);
    assert.ok(paramsOf(entry) >= 0.9, `and never to something under 0.9 billion parameters: ${entry.label}`);
    assert.notEqual(id, 'granite-4.0-h-350m', 'not to the 350M, whatever the device says');
    assert.notEqual(id, DEFAULT_TEXT_MODEL_ID, `and not to the chat's own default either: the helper does not borrow whatever is selected`);
  }
  assert.ok(!codeSrc.includes('getSelectedTextModel'),
    'which is also true in the source: the helper never reads the model the visitor picked for the chat');
});

test('the tier that picks the model is the tier that already sized the prompt and the answer', () => {
  /*
    Three budgets off one fact about the device, rather than three facts that can
    drift apart. If a future edit makes the model tier disagree with the token cap —
    a big model told to answer in 320 tokens, or a small one handed a 3,200 character
    paste on a phone — the two halves of the same decision have come apart and this
    is where it shows.
  */
  for (const { name, diag } of DEVICES) {
    const profile = profileFor(diag);
    const id = codeDiagnosticModelId(profile);
    if (profile.tight) {
      assert.equal(profile.maxTokens, 320, `${name}: the tight tier still caps the answer at 320 tokens`);
      assert.equal(profile.promptChars, 1600, `${name}: and still reads 1,600 characters of the paste`);
      assert.equal(id, TIGHT, `which is the same profile that chose ${id}`);
    } else {
      assert.equal(profile.maxTokens, 520, `${name}: a device with room gets the full 520 tokens`);
      assert.equal(profile.promptChars, 3200, `${name}: and the full 3,200 characters`);
      assert.equal(id, ROOMY, `which is the same profile that chose ${id}`);
    }
  }
});

test('the call site asks the function, and the function is fed real diagnostics', () => {
  /*
    This is the one link a unit test cannot see, and the reason it is read out of the
    source rather than driven: asking for a diagnosis means running the runtime
    ladder, which needs a GPU, a WASM runtime or a local server, and in Node it would
    fail at whichever of those came first and report that instead. What has to hold
    is that the id the ladder is handed comes from the decision above, and that the
    decision is fed by the device rather than by a constant.
  */
  // The claim these two were written for is that the id the ladder is handed comes
  // from the device decision rather than from a constant typed at the call. It still
  // does — on the path where the device is what answers. A key of your own is not
  // this device, so on that path the tier is deliberately not consulted: picking the
  // smaller code model because a tablet has 3 GB of RAM is a decision about hardware
  // that is about to be irrelevant, and it was choosing the fallback behind the key.
  assert.match(codeSrc, /modelId: keyAnswering \? CODE_DIAGNOSTIC_MODEL_ID : codeDiagnosticModelId\(profile\),/,
    'the request carries what the tier chose, unless a key is answering');
  assert.match(codeSrc, /const keyAnswering = byokSnapshot\(\)\.selected;/, 'and that is decided by reading the key, not by guessing');

  const at = codeSrc.indexOf('modelId: keyAnswering ? CODE_DIAGNOSTIC_MODEL_ID : codeDiagnosticModelId(profile),');
  assert.ok(at > -1, 'the call is still there to measure backwards from');
  // The window only has to reach the diagnostics the call is fed by. It was
  // 2000 until 1.4.10's model-status lines (the header name plus its comment)
  // lengthened the approach to ~2,150 characters; 3200 leaves the same
  // headroom the 2000 always had over the code as it then stood.
  const before = codeSrc.slice(Math.max(0, at - 3200), at);
  assert.match(before, /const diag = await detectDeviceDiagnostics\(\)\.catch\(\(\) => null\);/,
    'the profile is built from the device, and a detection that throws degrades to no profile rather than to no answer');
  assert.match(before, /const profile = aiSpeedProfile\(diag\);/, 'through the same function that sizes the prompt');
  assert.ok(before.lastIndexOf('const profile = aiSpeedProfile(diag);') > before.lastIndexOf('const diag = await detectDeviceDiagnostics()'),
    'in that order, so the profile is not built from a stale detection');

  assert.match(codeSrc, /const CODE_DIAGNOSTIC_MODEL_ID = 'k2-horizon-0\.9b';/, 'both pins are named constants');
  assert.match(codeSrc, /const CODE_DIAGNOSTIC_MODEL_ID_TIGHT = 'falcon3-1b';/, 'rather than strings at the call');
  assert.ok(!codeSrc.includes("'granite-4.0-h-350m'"), 'and nothing in the helper still asks for the 350M');
});

test('the registry says who holds the job, and only the two that do', () => {
  // Two separate words rather than one phrase, because the fallback says "CodeHub's
  // diagnostics" and a phrase match would have read that as no claim at all.
  // The two words are the two tiers' own vocabularies: the appointed model
  // badges itself the coding helper, the fallback's line still says
  // diagnostics. Either word beside CodeHub is a claim to hold the job.
  const claimsDiagnostics = TEXT_MODELS.filter(m => {
    const shown = `${m.badge} ${m.desc}`;
    return /CodeHub/i.test(shown) && /(diagnostics|coding helper)/i.test(shown);
  });
  assert.deepEqual(claimsDiagnostics.map(m => m.id).sort(), ['falcon3-1b', 'k2-horizon-0.9b'],
    'exactly the two models the helper can run, and no third claiming a job it does not have');

  // A badge is read on every open of the picker, so one that names a role the model
  // lost is a lie with a long life — this is the same reasoning that took "biggest"
  // off the 1.7B.
  assert.doesNotMatch(byId('granite-4.0-h-350m').badge, /diagnostics/i,
    `the 350M no longer claims the job in its badge: ${byId('granite-4.0-h-350m').badge}`);
  assert.doesNotMatch(byId('granite-4.0-h-350m').desc, /CodeHub/i, 'or in the line under it');
  assert.ok(byId(ROOMY).badge.includes('coding helper'), `and the appointed model says it holds the job: ${byId(ROOMY).badge}`);
  assert.ok(byId(TIGHT).desc.includes('CodeHub'), `and the fallback says it is the fallback: ${byId(TIGHT).desc}`);

  // The pin moved; the model did not. Granite is still in the table, still measured,
  // still the cheapest thing here that can read code — deleting it would have been
  // the other way to make the badge honest, and the wrong one.
  assert.ok(byId('granite-4.0-h-350m'), 'Granite is still in the table');
  assert.equal(byId('granite-4.0-h-350m').sizeSource, 'measured', 'and still says its size was read off a repository');
  assert.match(registrySrc, /1\.3\.10 moved the helper off it/, 'with the release that moved the job written down beside it');
  assert.match(byId('granite-4.0-h-350m').badge, /Off the menu/, 'and now says where a picker stands, like the others that are not offered');
  // The model that took the job in 1.3.10 had to start saying "Off the menu";
  // the one that takes it in 1.4.9 says the opposite, because it is on the
  // menu and on Recommended Models beside it. Both badges are read the same
  // way: they say where a picker stands with the row.
  assert.doesNotMatch(byId(ROOMY).badge, /Off the menu/, 'and the model that took the job in 1.4.9 is offered, so its badge must not say otherwise');
  assert.doesNotMatch(`${byId('qwen2.5-coder-1.5b').badge}`, /(diagnostics|coding helper)/i,
    'and the coder it replaced no longer claims the job in its badge either');
});

test('a model pinned by id still loads, because the ladder reads the table', () => {
  /*
    This is the assumption the whole pin rests on, and it is not obvious from either
    file: the roomy tier is on no menu at all, so if the runtime ladder ever resolved
    an id against the offered list instead of against TEXT_MODELS, the helper would
    stop working the moment somebody tidied that lookup up — and it would not fail
    loudly, because the lookup falls back to TEXT_MODELS[0] and an answer from a
    different model looks exactly like an answer from the pinned one. That silent
    substitution is the same hazard the refusal-to-substitute branch in the helper
    exists for, arriving from the other direction.

    Since 1.4.9 the roomy tier is an offered row as well, so this pin is no
    longer the only thing keeping it loadable — but it is still the behaviour
    the ladder is built on, and a future tidying that resolved ids against
    the offered list would break the tight tier's day-one load and every
    stored preference for a model a later menu stopped offering.

    It is not a hypothetical. 1.4.7.1 shipped the other half of it: a model chosen
    from the search in Waffle AI is not in TEXT_MODELS either, and the same
    `|| TEXT_MODELS[0]` fall-through resolved it to Qwen 2.5 1.5B and downloaded that
    instead, whatever had been picked. So the fix put a rung between the table and row
    zero, and this pin had to stop naming the whole expression. What it asserts now is
    the behaviour it was always about: the table is searched first and nothing in the
    resolution consults the offered list.
  */
  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(aiSrc, /const chosenId = modelId \|\| getSelectedTextModel\(\);/,
    'an explicit modelId wins over whatever the visitor picked for the chat');

  // An order, not one literal: a literal pin on the whole expression broke in 1.4.7.1
  // while the behaviour it protected was untouched, which is the worst way for a pin
  // to fail — it teaches the next person to relax it rather than read it.
  const cfgAt = aiSrc.indexOf('const cfg = TEXT_MODELS.find(m => m.id === chosenId)');
  assert.ok(cfgAt > -1, 'the ladder resolves the id it was handed against the whole table, first');
  const zeroAt = aiSrc.indexOf('|| TEXT_MODELS[0];', cfgAt);
  assert.ok(zeroAt > cfgAt, 'with row zero behind it, as the resort for an id nothing else recognises');
  const resolution = aiSrc.slice(cfgAt, zeroAt);
  assert.ok(!/menuTextModels\(\)|offeredTextModels\(\)|allOfferedTextModels\(\)/.test(resolution),
    'and no offered list appears anywhere in the resolution — that is the substitution this test exists to forbid');

  for (const id of [ROOMY, TIGHT]) {
    assert.ok(byId(id), `${id} is in TEXT_MODELS, so that lookup finds it`);
  }
  // Both tiers are offered rows since 1.4.9. Compared by id — `.includes(id)`
  // against an array of rows was always false, so this assertion used to pass
  // whatever the menu said.
  const offeredIds = allOfferedTextModels().map(m => m.id);
  assert.ok(offeredIds.includes(ROOMY),
    `and ${ROOMY} is offered as well — it is on Recommended Models, so a lookup that only consulted the offered list would still find it today`);
  assert.ok(offeredIds.includes(TIGHT),
    `${TIGHT} is offered too, so the table-first lookup above, not the menu, is what this pin defends`);
  // The fallback is a real model, which is what makes the failure quiet. Pinning the
  // fact here means the day it changes shape, this suite is the one that notices.
  assert.ok(byId(TEXT_MODELS[0].id), `TEXT_MODELS[0] is ${TEXT_MODELS[0].id} at ${TEXT_MODELS[0].ggufMB} MB — the answer the helper would silently get instead`);
  assert.notEqual(TEXT_MODELS[0].id, ROOMY, 'and it is not either tier, so a broken lookup could not look correct');
});
