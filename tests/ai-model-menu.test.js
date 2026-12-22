// 1.2 cut the model menu to five. The table in waffle-browser-ai.js keeps every
// entry it has ever had — CI, the pre-cache budget, the source reports and a
// dozen tests all read it by id, and deleting an entry breaks them for no
// benefit — so what a visitor can pick is a separate list. These pin that
// nothing renders, honours or pre-caches a model that is not on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TEXT_MODELS,
  OFFERED_TEXT_MODEL_IDS,
  TVBR_OFFERED_TEXT_MODEL_IDS,
  ALL_OFFERED_TEXT_MODEL_IDS,
  offeredTextModels,
  allOfferedTextModels,
  offeredModelIds,
  quantListFor,
  quantRangeOrder,
  DEFAULT_TEXT_MODEL_ID,
  getSelectedTextModel,
  setSelectedTextModel
} from '../waffle-browser-ai.js';

function shimStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  };
  return store;
}

test('the menu is the twelve models Waffle AI offers, cheapest download first', () => {
  // 1.3.1 changes three entries at once: Qwen 3.5 0.8B comes off (it stays in
  // the table as the ONNX vision engine), MiniCPM-V 4.6 and SmolLM3 3B go on.
  // 1.3.2 does not add or remove a model — it corrects two sizes, and a
  // cost-ordered menu reorders itself when a size changes: SmolLM2 360M was
  // budgeted at 720 for an f16 file it no longer leads with, and at its real
  // ceiling of 369 MiB it is cheaper than Qwen 3 0.6B.
  // 1.4 puts the four that were held back on this menu, so both kitchens offer the
  // same twelve. What did not change is that those four carry repo paths nobody has
  // ever checked against Hugging Face, which is asserted below rather than left to a
  // comment in the source.
  assert.deepEqual(OFFERED_TEXT_MODEL_IDS, [
    'qwen2.5-0.5b', 'smollm2-360m', 'qwen3-0.6b', 'falcon3-1b',
    'qwen2.5-1.5b', 'smollm2-1.7b', 'minicpm-2b', 'minicpm-v-4.6',
    'llama3.2-3b', 'qwen2.5-3b', 'gemma2-2b', 'smollm3-3b'
  ]);
  assert.deepEqual(offeredTextModels().map(m => m.id), OFFERED_TEXT_MODEL_IDS);
  // 1.2.6 put every model in the normal kitchen and ordered the menu by what a
  // model costs to fetch, because on a tablet that is the only order a list of
  // models gets read in.
  const ladder = offeredTextModels().map(m => m.ggufMB);
  assert.deepEqual(ladder, [...ladder].sort((a, b) => a - b), 'top to bottom is cheap to expensive');
  for (const m of offeredTextModels()) {
    assert.ok(m.label && m.desc && m.badge, `${m.id} can be shown in the picker`);
    assert.ok(m.hfGgufRepo && m.ggufFile, `${m.id} has a GGUF source`);
  }
});

test('the table keeps the models the menu stopped offering', () => {
  // This is the part that is easy to get wrong: cutting a menu is not deleting a
  // table. The five that are no longer offered are still here, still readable by
  // id, still priced by the pre-cache budget and still diagnosable by the source
  // report if somebody has one stored.
  const gone = TEXT_MODELS.filter(m => !OFFERED_TEXT_MODEL_IDS.includes(m.id)).map(m => m.id).sort();
  // Six since 1.4, and it was ten before it: the four that were only ever on the test
  // kitchen's menu are on both now, so they left this list without leaving the table.
  assert.deepEqual(gone, [
    'deepseek-r1-1.5b', 'granite-4.0-h-350m', 'llama3.2-1b',
    'qwen2.5-0.8b-placeholder', 'qwen2.5-coder-1.5b', 'qwen3.5-0.8b', 'smollm2-135m'
  ].filter(x => !x.includes('placeholder')), 'off the public menu, and still readable by id');
  assert.equal(TEXT_MODELS.length, 18,
    'the ten 1.2 shipped, plus Falcon 3 1B, the Granite CodeHub waits on, the four the test kitchen grew into, and the two 1.3.1 added');
  // 1.3.5 replaces an entry rather than adding one, and the count is the proof:
  // the reserved "Granite Code 0.5B" became the real Granite 4.0 H-350M. Nothing
  // grew, so no stored preference, no pre-cache budget and no source report had to
  // learn a nineteenth id — the slot the phantom held is the slot the real model
  // took.
  // Coming off a menu is not coming out of the table, and 1.3.1 is the clearest
  // case yet: the model that left is still loadable, still routes photos, and is
  // still what a visitor's stored preference resolves to.
  const leftTheMenu = TEXT_MODELS.find(m => m.id === 'qwen3.5-0.8b');
  assert.ok(leftTheMenu, 'Qwen 3.5 0.8B is still in the table');
  assert.match(leftTheMenu.badge, /Off the menu/, 'and says so where a picker would have shown it');
  assert.match(leftTheMenu.badge, /vision engine/i, 'including what it is still for');
  // SmolLM2 135M is the one 1.2.6 retired: SmolLM2 360M took its place. A
  // visitor who chose it before has it in localStorage, and the source reports
  // still price it by id, so it stays in the table and comes off the menu.
  const retired = TEXT_MODELS.find(m => m.id === 'smollm2-135m');
  assert.ok(retired, 'the retired model is still in the table');
  assert.match(retired.badge, /Off the menu/, 'and it says so where a picker would have shown it');
  assert.match(retired.desc, /retired from the menu in 1\.2\.6/, 'in the line a visitor would read');
  assert.ok(TEXT_MODELS.some(m => m.id === 'smollm2-360m'), 'its replacement is in the table too');

  // 1.3 TVBR 4 opened the seam between the kitchens, and for one release "off the
  // public menu" and "on no menu at all" were different lists: four models were in
  // the test kitchen and nowhere else. 1.4 offers those four everywhere, so the two
  // lists are the same again — and the assertion below is written to say that
  // plainly rather than to keep finding a difference that is no longer there.
  // "On no menu" and "not used" are different things, and 1.3.1 was the first
  // release this list had to say so: Qwen 3.5 0.8B is pickable nowhere, and the
  // kitchen still routes every attached photo to it when the projector path
  // cannot run. 1.3.5 puts a second model in that position, and a more
  // embarrassing one. Granite 4.0 H-350M is on no menu because CodeHub's
  // diagnostics are pinned to it: a picker must not offer it, a stored preference
  // must never resolve to it, and the pre-cache budget must not fetch it for
  // somebody who never opened CodeHub — while the helper that names it by id runs
  // on it every time somebody hits an error. Before this release the model in
  // that slot had no weights at all, so "on no menu" and "unusable" were the same
  // fact. They are not now, and the difference is the whole release. The other
  // four are genuinely dormant.
  const reserved = TEXT_MODELS.filter(m => !ALL_OFFERED_TEXT_MODEL_IDS.includes(m.id)).map(m => m.id).sort();
  assert.deepEqual(reserved, [
    'deepseek-r1-1.5b', 'granite-4.0-h-350m', 'llama3.2-1b', 'qwen2.5-0.8b', 'qwen2.5-coder-1.5b', 'qwen3.5-0.8b', 'smollm2-135m'
  ].filter(x => x !== 'qwen2.5-0.8b'), 'on neither menu');
  assert.deepEqual(reserved.filter(x => x !== 'qwen3.5-0.8b'), [
    'deepseek-r1-1.5b', 'granite-4.0-h-350m', 'llama3.2-1b', 'qwen2.5-coder-1.5b', 'smollm2-135m'
  ], 'on no menu at all, in either kitchen');
  assert.deepEqual(gone.filter(id => !reserved.includes(id)).sort(), [],
    'and nothing is on one menu and not the other, because both kitchens offer the same twelve');
  // The reservation is gone, and these four assertions are the apology in the
  // form a test can hold: the model CodeHub waits on has a repository, a size read
  // off that repository, and nothing left that says "later".
  const granite = TEXT_MODELS.find(m => m.id === 'granite-4.0-h-350m');
  assert.ok(granite, 'the diagnostics model is the real Granite 4.0 H-350M');
  assert.equal(granite.arrivesIn, undefined, 'and it no longer says it is arriving in a later update');
  assert.equal(granite.hfGgufRepo, 'ibm-granite/granite-4.0-h-350m-GGUF',
    'it names IBM\u2019s own repository instead of a path nobody could check');
  assert.equal(granite.ggufMB, 213, 'priced from that tree: under a third of the 700 MB the 1.5B coder cost');
  assert.deepEqual(TEXT_MODELS.filter(m => m.arrivesIn).map(m => m.id), [],
    'nothing in the table is waiting for weights any more — the one entry that was is the mistake 1.3.5 fixes');
  assert.ok(!TEXT_MODELS.some(m => m.id === 'granite-code-0.5b'),
    'and the model IBM never shipped is not left behind under its old id');
});

test('the two kitchens offer the same menu, and the seam between them still works', () => {
  // 1.2 TVAR 1 was the tighter set: a wider menu got compared for reliability in
  // the second kitchen before the public one was asked to live with it. It had
  // been tested, so 1.2.6 made it the only menu. 1.3 TVBR 4 used the seam the way
  // it was built to be used — four models above the 1.7B, with repo paths that
  // could not be checked from where they were written, got tried on one device
  // first. 1.4 puts those four on the public menu and the two lists match again.
  //
  // The seam is kept rather than collapsed into one constant, and this test is why:
  // it still has to switch on the same flag the rest of the build uses, still have
  // to read a separate constant, and still cost a preference the day the lists
  // differ. A mechanism that is only correct while unused is not a mechanism.
  assert.equal(offeredModelIds(), OFFERED_TEXT_MODEL_IDS, 'no page means no test build');

  const store = shimStorage();
  globalThis.document = { documentElement: { dataset: { backup: '1' } } };
  try {
    assert.equal(offeredModelIds(), TVBR_OFFERED_TEXT_MODEL_IDS, 'the backup build reads its own constant');
    assert.deepEqual(TVBR_OFFERED_TEXT_MODEL_IDS, OFFERED_TEXT_MODEL_IDS,
      'the test kitchen offers the same twelve, in the same cost order');
    const tvbrLadder = offeredTextModels().map(m => m.ggufMB);
    assert.deepEqual(tvbrLadder, [...tvbrLadder].sort((a, b) => a - b),
      'and its ladder is still cheapest download first, all twelve of them');
    assert.deepEqual(TVBR_OFFERED_TEXT_MODEL_IDS.filter(id => !OFFERED_TEXT_MODEL_IDS.includes(id)), [],
      'nothing is held back from the public menu any more');
    assert.ok(TVBR_OFFERED_TEXT_MODEL_IDS !== OFFERED_TEXT_MODEL_IDS,
      'and they are still two separate arrays rather than one alias, so the day a model is staged in the second kitchen only, it is staged there only');
    assert.deepEqual(offeredTextModels().map(m => m.id), TVBR_OFFERED_TEXT_MODEL_IDS, 'and the menu renders in that order');
    for (const m of offeredTextModels()) {
      assert.ok(m.label && m.desc && m.badge, `${m.id} can be shown in the picker`);
      assert.ok(m.hfGgufRepo && m.ggufFile, `${m.id} has a GGUF source to load from`);
    }
    assert.ok(!offeredTextModels().some(m => m.arrivesIn), 'nothing on a menu is waiting for weights');

    // Both builds share one localStorage, so a choice made in one kitchen is
    // read in the other. For the seven models both offer, that is continuity.
    setSelectedTextModel('falcon3-1b');
    assert.equal(getSelectedTextModel(), 'falcon3-1b', 'offered here, so it sticks');
    // An id on neither menu is refused rather than stored, and refusing it must
    // not cost the visitor the choice they had already made.
    setSelectedTextModel('deepseek-r1-1.5b');
    assert.equal(getSelectedTextModel(), 'falcon3-1b', 'a model on no menu cannot be chosen, and the last valid choice survives');
  } finally {
    delete globalThis.document;
  }
  assert.equal(getSelectedTextModel(), 'falcon3-1b',
    'and it survives the trip back to the public page, because that page offers it too');

  // The hazard the seam used to cost is gone while the lists match: a model chosen
  // behind the door is offered on the public page too, so it survives the trip.
  // Asserted rather than assumed, because it is the difference between the two lists
  // being equal and one of them being ignored.
  globalThis.document = { documentElement: { dataset: { backup: '1' } } };
  try {
    setSelectedTextModel('qwen2.5-3b');
    assert.equal(getSelectedTextModel(), 'qwen2.5-3b', 'chosen behind the door');
  } finally {
    delete globalThis.document;
  }
  assert.equal(getSelectedTextModel(), 'qwen2.5-3b',
    'and it survives the trip to the public page, which offers it too now');
  // A model on neither menu is still refused, and refusing it still must not cost the
  // visitor the choice they had already made.
  setSelectedTextModel('deepseek-r1-1.5b');
  assert.equal(getSelectedTextModel(), 'qwen2.5-3b',
    'an id on no menu cannot be chosen, and the last valid choice survives the refusal');
  delete globalThis.localStorage;
  store.clear();

  assert.deepEqual(ALL_OFFERED_TEXT_MODEL_IDS, [...TVBR_OFFERED_TEXT_MODEL_IDS],
    'the union of both menus is twelve, which is either of them while they match');
  assert.equal(new Set(ALL_OFFERED_TEXT_MODEL_IDS).size, ALL_OFFERED_TEXT_MODEL_IDS.length, 'and it has no duplicates');
  assert.equal(allOfferedTextModels().length, 12);
  // The invariant the cost-ordered rewrite could have quietly broken: a model
  // must be tryable in the test kitchen before it is served in the public one.
  assert.ok(OFFERED_TEXT_MODEL_IDS.every(id => TVBR_OFFERED_TEXT_MODEL_IDS.includes(id)),
    'everything the public kitchen serves, the test kitchen can serve too');
});

test('the four 1.3 TVBR 4 grew into price themselves honestly, on the public menu now', () => {
  // None of these sizes could be measured here: this sandbox has no route to
  // huggingface.co, same as every other arithmetic figure in the table. What is
  // pinned is not that the numbers are right — the repo tree prices the real
  // file before anything downloads, and the source report shows the measured
  // size on the device — but that each one says where it came from, that it was
  // rounded in the safe direction, and that the figure a visitor reads in the
  // picker is the figure the fit check weighs.
  const src = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  const four = ['minicpm-2b', 'llama3.2-3b', 'qwen2.5-3b', 'gemma2-2b'];
  const models = four.map(id => TEXT_MODELS.find(m => m.id === id));
  assert.ok(models.every(Boolean), 'all four are in the table');

  // 1.4 promotes them, and promoting them is not the same as vouching for them.
  // Every one of these four carries `evidence: none` and `sizeSource: none`, which
  // is the table's way of saying nobody ran it on real hardware and nobody read its
  // size off a file listing — its Hugging Face repo path has never been checked, and
  // cannot be from here. That is what the badge rules are for, so they are asserted
  // at the point where the promotion happens rather than in a separate file.
  assert.deepEqual(four.filter(id => OFFERED_TEXT_MODEL_IDS.includes(id)), four,
    'all four are on the public menu now');
  assert.deepEqual(
    TVBR_OFFERED_TEXT_MODEL_IDS.filter(id => !OFFERED_TEXT_MODEL_IDS.includes(id)), [],
    'and nothing is held back for the test kitchen to try alone');
  for (const m of models) {
    assert.equal(m.evidence, undefined,
      `${m.id} still carries no evidence of a run on real hardware`);
    assert.equal(m.sizeSource, undefined,
      `${m.id} still carries no measurement of its own file size`);
    assert.ok(!/recommended|reliable|proven|tested on/i.test(`${m.badge} ${m.desc}`),
      `${m.id} may be offered, but nothing in what a visitor reads calls it recommended or tested`);
  }
  // From the doc comment, not from the `export` line: what the menu promises about
  // these four is written above the array, and a slice that starts at the array
  // would pass without reading it.
  const menuAt = src.indexOf('export const OFFERED_TEXT_MODEL_IDS');
  const promoted = src.slice(src.lastIndexOf('/**', menuAt), src.indexOf('export const TVBR_OFFERED_TEXT_MODEL_IDS'));
  assert.match(promoted, /repo path unverified/i,
    'the public menu says in its own source that these four repo paths are unverified');
  assert.match(promoted, /not recommended/i,
    'and that offering them is not recommending them');

  // Each says which sibling it was scaled from, rather than presenting a
  // bytes-per-weight rule of thumb as though it were a measurement.
  assert.match(src, /Scaled from SmolLM2 1\.7B in this table/, 'the 2B MiniCPM names the model it was scaled from');
  assert.match(src, /Scaled from the Llama 3\.2 1B this table has carried since 1\.2/, 'and so does the 3B Llama');
  assert.match(src, /881\.6 MB for the 1\.5B's real 1\.78B parameters/, 'the 3B Qwen is scaled from the one measured figure in the table');
  assert.match(src, /0\.59B at two bytes is/, 'and Gemma is priced from its parts, because a quarter of it is a vocabulary');

  // The direction of the rounding is the part that matters: ggufMB is a ceiling,
  // so a low figure fails a load that would have worked and tells the visitor to
  // raise a number they cannot see.
  assert.match(src, /rounded \*up\*, because ggufMB is a ceiling rather/, 'the block says which way it rounded and why');
  assert.match(src, /arithmetic, not measurements/, 'and that it could not measure any of them');
  for (const m of models) assert.ok(m.ggufMB >= 1500, `${m.id} is above the 1.7B the public menu stops at`);

  // The picker and the budget must not disagree. A badge that says ~1.8 GB over
  // a ggufMB of 1800 is the same number twice; if either is edited alone the
  // visitor reads one size and the fit check weighs another.
  for (const m of models) {
    const gb = `~${String(parseFloat((m.ggufMB / 1000).toFixed(2)))} GB`;
    assert.ok(m.badge.includes(gb), `${m.id}: the badge says ${gb} (${m.badge})`);
    assert.ok(m.desc.includes(gb), `${m.id}: and so does the line under it`);
    assert.ok(m.ggufMB > 400, `${m.id} is over the self-hosting ceiling, so a deploy never ships it inside the site`);
  }
  const script = fs.readFileSync('scripts/fetch-model.mjs', 'utf8');
  assert.match(script, /const MAX_MODEL_MB = 400;/, 'which is the ceiling the pre-cache script selects under');

  // The 1.7B stopped being the biggest thing on any menu in 1.3.1, when a 3B
  // and a 1.3B vision model joined it. Its badge used to claim the title; a
  // superlative the picker repeats on every open is a lie that outlives the
  // edit that made it false, so nothing on a menu claims one now.
  const big = TEXT_MODELS.find(m => m.id === 'smollm2-1.7b');
  assert.ok(!/biggest/i.test(big.badge), 'the 1.7B no longer claims a title it lost');
  assert.ok(!big.desc.includes('the biggest model here'), 'and no longer claims to be the biggest model, full stop');
  for (const m of offeredTextModels()) {
    assert.ok(!/biggest/i.test(m.badge), `${m.id}: no badge on the menu claims to be the biggest`);
  }
  const heaviest = offeredTextModels().reduce((a, b) => (b.ggufMB > a.ggufMB ? b : a));
  assert.equal(heaviest.id, 'smollm3-3b', 'the 3B is what actually tops the public menu');
  // The badge states the table's own numbers, in the unit the app prints. It used
  // to state them as decimal GB computed from a field that fmtMB() fills with MiB,
  // so the picker and the fit check agreed on a number nobody could reproduce
  // from the repository. The four held-back models above still read "~1.5 GB"
  // because their sizes were never measured either — a tilde over an arithmetic
  // figure, rather than a MiB count presented as a decimal one.
  assert.ok(heaviest.badge.includes('2414 MB') && heaviest.badge.includes('1827 MB'),
    `and its badge states the ceiling it is budgeted at and the quant it starts from (${heaviest.badge})`);
});

test('each model is limited to the quantisations it may be fetched at', () => {
  const byId = id => TEXT_MODELS.find(m => m.id === id);
  // Two of these changed in 1.3.2, both after reading the repository tree:
  // Qwen/Qwen2.5-1.5B-Instruct-GGUF publishes no q3_k_l at all, so an entry
  // leading with one paid a resolver fallback on every load; and
  // bartowski/SmolLM2-360M-Instruct-GGUF publishes Q4_K_M at 258 MiB beside the
  // f16 file at 692 MiB, so allowing only F16 was a choice to fetch 2.7x the
  // bytes for a 360M model.
  const ranges = {
    'smollm2-135m': ['F16'],
    'smollm2-360m': ['Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0', 'F16'],
    'qwen2.5-0.5b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'qwen3-0.6b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'qwen3.5-0.8b': ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'falcon3-1b': ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'qwen2.5-1.5b': ['Q3_K_M', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'smollm2-1.7b': ['Q2_K', 'Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'minicpm-2b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'llama3.2-3b': ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'qwen2.5-3b': ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'minicpm-v-4.6': ['Q4_K_M'],
    'smollm3-3b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'gemma2-2b': ['Q4_K_M', 'Q5_K_M', 'Q6_K']
  };
  for (const [id, quants] of Object.entries(ranges)) {
    assert.deepEqual(byId(id).ggufQuants, quants, `${id} carries its range`);
    assert.ok(quants.includes(byId(id).hfGgufQuant), `${id} leads with a quant its own range allows`);
  }
  // What is tried first is the model's own quant, not the bottom of its range:
  // widening a list of what is allowed must never downgrade what is served.
  const leads = {
    'smollm2-135m': ['F16'],
    'smollm2-360m': ['Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0', 'F16'],
    'qwen2.5-0.5b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'qwen3-0.6b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'qwen3.5-0.8b': ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'falcon3-1b': ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'qwen2.5-1.5b': ['Q3_K_M', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'smollm2-1.7b': ['Q4_K_M', 'Q2_K', 'Q3_K_L', 'Q5_K_M', 'Q6_K'],
    'minicpm-2b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'llama3.2-3b': ['Q4_K_M', 'Q3_K_L', 'Q5_K_M', 'Q6_K'],
    'qwen2.5-3b': ['Q4_K_M', 'Q3_K_L', 'Q5_K_M', 'Q6_K'],
    'minicpm-v-4.6': ['Q4_K_M'],
    'smollm3-3b': ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    'gemma2-2b': ['Q4_K_M', 'Q5_K_M', 'Q6_K']
  };

  // The range is a limit, not a preference with the preset chain behind it: a
  // preset must not be able to widen it back to a quant the range excluded.
  const store = shimStorage();
  try {
    for (const id of Object.keys(ranges)) {
      assert.deepEqual(quantListFor(byId(id)), leads[id], `${id} gets its range, lead first and nothing added`);
      assert.deepEqual([...quantListFor(byId(id))].sort(), [...ranges[id]].sort(), `${id} and exactly its range`);
    }
    // A model with no range of its own keeps the old behaviour.
    const legacy = byId('qwen2.5-coder-1.5b');
    assert.equal(legacy.ggufQuants, undefined);
    assert.equal(quantListFor(legacy)[0], legacy.hfGgufQuant, 'declared quant first');
    assert.ok(quantListFor(legacy).length > 1, 'with the preset chain behind it');
  } finally {
    delete globalThis.localStorage;
    store.clear();
  }

  // The browser and the download script have to want the same file, or the
  // weights a deploy ships are not the weights the loader looks for. One
  // exported rule, and a pin that both call it.
  const script = fs.readFileSync('scripts/fetch-model.mjs', 'utf8');
  assert.match(script, /quantRangeOrder\(cfg\)/, 'the download script asks the same rule');
  assert.match(script, /allOfferedTextModels, quantRangeOrder \} from '\.\.\/waffle-browser-ai\.js';/, 'instead of restating it');
  const ai = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  assert.equal(ai.split('quantRangeOrder(').length - 1, 2, 'defined once and called by quantListFor — nowhere else in the browser, and nowhere else in the script');
  assert.deepEqual(quantRangeOrder(byId('smollm2-1.7b')), leads['smollm2-1.7b'], 'the rule is what the table shows');
  assert.equal(quantRangeOrder(byId('qwen2.5-coder-1.5b')), null, 'and a model with no range gets null, not an empty list');
  assert.match(script, /publishes none of \$\{cfg\.id\}'s allowed quants/,
    'and refuses a repo that has none of them, instead of taking the smallest file like it does for a preference');
  assert.match(ai, /\{ strict = false \} = \{\}\)/, 'the resolver can be told a list is a limit');
  assert.match(ai, /which the range excludes/, 'and says what it refused');
  assert.equal(ai.split('{ strict: Boolean(').length - 1, 2, 'both callers that resolve a file pass it');
  assert.match(fs.readFileSync('waffle-browser-ai.js', 'utf8'), /ggufQuants\?\.length \? ggufQuants\.slice\(\)/,
    'and so does the loader that resolves a file at run time');
});

test('a typo in the menu throws instead of quietly shortening it', () => {
  assert.throws(() => offeredTextModels([{ id: 'smollm2-135m' }]), /not in TEXT_MODELS/);
});

test('the picker renders the device and the pre-cache panel renders the offer, and neither renders the archive', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  // One each, and the split is the point: the pre-cache panel renders the *offer*,
  // which is what a deploy can download, while the picker renders the *device*, which
  // is what this browser has plus a model somebody picked or pasted. A repository id
  // from one visitor's localStorage must never reach the list a CI job prices and
  // fetches, and a model nobody has must never reach a list of buttons to press.
  assert.equal(appSrc.split('offeredTextModels()').length - 1, 1, 'the pre-cache rows go through the offer');
  assert.equal(appSrc.split('deviceTextModels()').length - 1, 1, 'and the picker goes through the device');
  assert.equal(appSrc.split('menuTextModels()').length - 1, 0,
    'the picker was the only thing in app.js that drew the menu, and it does not any more');
  assert.match(appSrc, /const rows = offeredTextModels\(\)\.filter\(m => m\.hfGgufRepo\)/, 'the panel still reads the offer');
  assert.match(appSrc, /const pills = onDevice\.map/, 'and the list reads what this browser has');
  assert.match(appSrc, /const onDevice = deviceTextModels\(\);/, 'which is one call, so the two cannot disagree');
  assert.ok(!/textList\.innerHTML = TEXT_MODELS\.map/.test(appSrc), 'the picker no longer renders the whole table');
  assert.ok(!/TEXT_MODELS\.filter\(m => m\.hfGgufRepo\)/.test(appSrc), 'nor does the pre-cache panel');

  const script = fs.readFileSync('scripts/fetch-model.mjs', 'utf8');
  assert.match(script, /selectSmallModels\(allOfferedTextModels\(TEXT_MODELS\)\)/,
    'and a deploy pre-caches what either menu offers, not weights nobody can pick');
});

test('the default is the smallest model a deploy serves from its own origin', () => {
  assert.equal(DEFAULT_TEXT_MODEL_ID, 'qwen2.5-0.5b');
  // It used to be Qwen 2.5 1.5B, a `server` model, which on a static host means
  // the first message falls back through the whole chain before anything runs.
  // Then it was SmolLM2 135M. The rule that picks it has not changed: the
  // smallest model on the menu that a deploy pre-caches, so the first message
  // does not depend on reaching somebody else's server.
  assert.ok(OFFERED_TEXT_MODEL_IDS.includes(DEFAULT_TEXT_MODEL_ID),
    'the default is on the menu — getSelectedTextModel falls back to it, so a default nobody can pick would leave the picker empty');
  assert.equal(OFFERED_TEXT_MODEL_IDS[0], DEFAULT_TEXT_MODEL_ID, 'and first on it, since the menu is a download ladder');
  const def = TEXT_MODELS.find(m => m.id === DEFAULT_TEXT_MODEL_ID);
  assert.ok(def.ggufMB <= 400, `${def.ggufMB} MB is inside the per-model ceiling a deploy self-hosts under`);
  assert.ok(offeredTextModels().every(m => m.ggufMB >= def.ggufMB), 'and nothing on the menu is cheaper to fetch');
  const store = shimStorage();
  try {
    assert.equal(getSelectedTextModel(), DEFAULT_TEXT_MODEL_ID, 'nothing stored means the default');
    assert.equal(def.kind, 'browser');
  } finally {
    delete globalThis.localStorage;
    store.clear();
  }
});

test('a preference for a model that is no longer offered is not honoured', () => {
  const store = shimStorage();
  try {
    setSelectedTextModel('deepseek-r1-1.5b');
    assert.equal(getSelectedTextModel(), DEFAULT_TEXT_MODEL_ID, 'an unoffered id is never stored');

    setSelectedTextModel('smollm2-1.7b');
    assert.equal(getSelectedTextModel(), 'smollm2-1.7b', 'an offered one is');

    // Somebody who picked a model before 1.2 has it in localStorage already, and
    // reading that back must not resurrect a model the menu dropped.
    const key = [...store.keys()].find(k => store.get(k) === 'smollm2-1.7b');
    assert.ok(key, 'the preference is stored under one key');
    store.set(key, 'llama3.2-1b');
    assert.equal(getSelectedTextModel(), DEFAULT_TEXT_MODEL_ID, 'and a stale one falls back to the default');
  } finally {
    delete globalThis.localStorage;
    store.clear();
  }
});

test('the two new decisions about size say where their numbers came from', () => {
  // Neither figure could be measured here: this sandbox has no route to
  // huggingface.co. Both are arithmetic from a parameter count, both say so in
  // the table, and neither is what a download is actually priced by — the fetch
  // script reads real sizes from the repo tree before it takes anything.
  const src = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  assert.equal(src.split('Arithmetic, not a measurement').length - 1, 1, 'the F16 135M says so');
  assert.equal(src.split('Arithmetic again').length - 1, 1, 'and so does the 1.7B');
  // 1.2 TVAR 1 changed five sizes and added a model, and every one of them is a
  // figure nobody could measure from here. Each says so where it is written.
  assert.ok(src.split('Arithmetic').length - 1 >= 5, 'every size that was computed says it was computed');
  // 1.3.2 stops asking a reader to tell a measured size from a computed one by
  // its prose. Four entries were checked against their repositories' own trees in
  // bytes, and they carry `sizeSource` saying so — a field a test can count and a
  // fit check can trust, rather than a comment that goes stale the first time the
  // number under it is edited. 1.3.5 added a fifth, and 1.3.10 took the diagnostics
  // job off it — so 213 MB stopped being the argument for anything and stayed a
  // measured size on a menu, which is the only claim a number here should make.
  assert.equal(src.split("sizeSource: 'measured'").length - 1, 5,
    'and the five that were measured say that in a field');
  assert.deepEqual(
    TEXT_MODELS.filter(m => m.sizeSource === 'measured').map(m => m.id).sort(),
    ['granite-4.0-h-350m', 'minicpm-v-4.6', 'qwen2.5-1.5b', 'smollm2-360m', 'smollm3-3b'],
    'they are the five whose repositories were read');
  // The newest of the five is also the only one whose size was checked against the
  // runtime that has to load it, not just against the repository that serves it —
  // which is why it was the pin, and why moving the pin off it changes nothing here.
  assert.ok(!fs.readFileSync('tools-code.js', 'utf8').includes("'granite-4.0-h-350m'"),
    'and the error helper no longer asks the 350M to explain a stack trace');
  assert.ok(TEXT_MODELS.filter(m => m.sizeSource).every(m => m.sizeSource === 'measured'),
    'and the field has no second value: an unmeasured size says nothing at all');

  const tiny = TEXT_MODELS.find(m => m.id === 'smollm2-135m');
  assert.equal(tiny.hfGgufQuant, 'F16', '1.2 asked for the 135M at full 16-bit');
  const big = TEXT_MODELS.find(m => m.id === 'smollm2-1.7b');
  assert.equal(big.hfGgufQuant, 'Q4_K_M', '1.2 TVAR 1 widened what it may be fetched at, not what it is fetched at');
  assert.equal(big.ggufMB, 1050, 'so the size it is budgeted by is still the quant it leads with');
  // ggufMB is the ceiling the real file is checked against, so it has to cover the
  // lead quant. Budgeting a model by the lightest thing its range allows fails
  // every load of the quant it actually asks for first.
  const budgetMsg = fs.readFileSync('waffle-browser-ai.js', 'utf8')
    .match(/the budget in the table is what the warnings[^`]*`/);
  assert.ok(budgetMsg, 'and the source report says as much when a real file exceeds it');
  for (const m of allOfferedTextModels()) {
    assert.ok(m.ggufMB >= 100, `${m.id} carries a size big enough to be a ceiling for its lead`);
  }
  assert.ok(big.ggufMB > 560, 'the 1.7B is not budgeted by the bottom of its range');
  assert.ok(big.ggufMB > 400, 'over the self-hosting ceiling, so it is never shipped inside the site');

  // The 360M is no longer a 16-bit-only model, and its size was in the wrong unit:
  // 720 was the f16 file in decimal MB. It now leads with Q4_K_M and is budgeted
  // at the ceiling of its range, Q8_0, measured in bytes off the repository tree.
  const small = TEXT_MODELS.find(m => m.id === 'smollm2-360m');
  assert.equal(small.ggufMB, 369);
  assert.equal(small.hfGgufQuant, 'Q4_K_M', 'and it leads with the 4-bit file, not the f16 one');
  // Correcting the size moved it *inside* the per-model ceiling the fetch script
  // applies, so this is no longer the reason it is not self-hosted. The reason is
  // the smaller number a deploy actually budgets, and the two ceilings are read
  // from the two places they live rather than asserted from memory.
  assert.ok(small.ggufMB <= 400, 'it is inside the per-model ceiling now');
  const deployMB = Number(/--max-mb=(\d+)/.exec(
    JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts.precache)[1]);
  assert.ok(small.ggufMB > deployMB,
    `but over the ${deployMB} MB a deploy budgets in total, so it still downloads from Hugging Face`);
  // No "reliable one": what is known about this model is that somebody ran it and
  // it answered, which the entry records as evidence rather than as an adjective.
  assert.equal(TEXT_MODELS.find(m => m.id === 'qwen3-0.6b').ggufMB, 385, 'the 4-bit Qwen 3 0.6B');
  assert.equal(TEXT_MODELS.find(m => m.id === 'qwen3-0.6b').evidence, 'device');
  assert.ok(src.includes('cannot reach Hugging Face') || src.includes('no route to huggingface.co'),
    'and the table says why none of these could be measured');
});

/* --------------------- what the picker may offer, since 1.4.7 --------------------- *
 *
 * The twelve ids above are a catalogue now: what a deploy prices, what the pre-cache
 * panel offers to put on a device, and what the runtime falls back to. What a picker
 * draws is a different question — what this browser has — and the two came apart
 * because a button for a model that is not on the device is a promise the next turn
 * breaks by downloading it first, and nothing in the list said which of the twelve
 * that would be true of.
 */

function shimStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(String(k)) ? store.get(String(k)) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: k => store.delete(String(k))
  };
  return store;
}

/** Seed the pre-cache index the loader itself writes, by its real key and shape. */
function seedPrecache(store, ids) {
  const index = {};
  for (const id of ids) {
    const m = TEXT_MODELS.find(x => x.id === id);
    index[m.hfGgufRepo] = { url: 'blob:cached', quant: 'Q4_K_M', sizeBytes: 1, preset: 'compact', at: 1 };
  }
  store.set('bite-ai-precached-gguf', JSON.stringify(index));
}

test('a browser with nothing has no models to pick, and says so instead of throwing', async () => {
  const { deviceTextModels } = await import('../waffle-browser-ai.js');
  const store = shimStore();
  try {
    assert.deepEqual(deviceTextModels(), [], 'nothing cached and nothing picked is an empty list');
    seedPrecache(store, ['qwen2.5-0.5b']);
    assert.deepEqual(deviceTextModels().map(m => m.id), ['qwen2.5-0.5b'], 'and one cached model is one row');
  } finally {
    delete globalThis.localStorage;
  }
});

test('the device list is the table in cost order, plus a picked model last', async () => {
  const { deviceTextModels, setCustomTextModel, clearCustomTextModel } = await import('../waffle-browser-ai.js');
  const store = shimStore();
  try {
    // Seeded heaviest-first, so the order can only come from the table.
    seedPrecache(store, ['smollm3-3b', 'qwen2.5-0.5b']);
    assert.deepEqual(deviceTextModels().map(m => m.id), ['qwen2.5-0.5b', 'smollm3-3b'],
      'in the cost order the table keeps, not the order storage happened to hold');

    setCustomTextModel('bartowski/Llama-3.2-1B-Instruct-GGUF');
    const rows = deviceTextModels();
    assert.equal(rows.at(-1).id, 'custom-gguf', 'a picked model is appended, never sorted in');
    assert.equal(rows.length, 3, 'and it does not displace anything on the device');

    clearCustomTextModel();
    assert.equal(deviceTextModels().length, 2, 'clearing it takes the row away and leaves the device alone');
  } finally {
    delete globalThis.localStorage;
  }
});

test('a cache entry that is not a model is not a row', async () => {
  const { deviceTextModels } = await import('../waffle-browser-ai.js');
  const store = shimStore();
  try {
    // An entry with no url is what a download that was interrupted leaves behind, and
    // a repo that is not in the table is what a model picked in the shop leaves behind
    // in the index. Neither is something a pill can promise to load.
    store.set('bite-ai-precached-gguf', JSON.stringify({
      'Qwen/Qwen2.5-0.5B-Instruct-GGUF': { url: '', quant: 'Q4_K_M' },
      'bartowski/somebody-elses-repo-GGUF': { url: 'blob:x', quant: 'Q8_0' }
    }));
    assert.deepEqual(deviceTextModels(), [], 'no url is no model, and a repo outside the table is no row');

    store.set('bite-ai-precached-gguf', '{ not json');
    assert.deepEqual(deviceTextModels(), [], 'and a corrupt index empties the list rather than throwing');
  } finally {
    delete globalThis.localStorage;
  }
});

test('the runtime still honours a choice the picker cannot draw', async () => {
  // The split, pinned from the side that could quietly break: `getSelectedTextModel()`
  // validates against the menu, not the device, so a visitor who picked a model on one
  // browser and cleared its cache is still answered by the model they chose rather than
  // being silently moved to the default. The picker offers less than the runtime accepts
  // on purpose; the other way round would be a pill that loads nothing.
  const { menuTextModels, deviceTextModels, getSelectedTextModel, setSelectedTextModel } = await import('../waffle-browser-ai.js');
  const store = shimStore();
  try {
    assert.equal(menuTextModels().length, 12, 'the menu the runtime validates against is still the twelve');
    setSelectedTextModel('smollm3-3b');
    assert.equal(getSelectedTextModel(), 'smollm3-3b', 'a stored choice is honoured');
    assert.deepEqual(deviceTextModels().map(m => m.id), [], 'with nothing on the device to draw it from');
  } finally {
    delete globalThis.localStorage;
  }
});

test('the empty picker names the fallback rather than leaving a hole', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.match(appSrc, /const onDevice = deviceTextModels\(\);/, 'the picker reads the device once');
  assert.match(appSrc, /const fallbackRow = TEXT_MODELS\.find\(m => m\.id === curText\)/,
    'and looks up the model the runtime would actually load, rather than naming one here');
  assert.match(appSrc, /Nothing is on this device yet/, 'the empty state is a sentence');
  assert.match(appSrc, /the first turn downloads/, 'that says what happens anyway');
  assert.match(appSrc, /because that is what the kitchen falls back to when nothing has been chosen/,
    'and why it would happen');
  // Two variants, because a key that is answering must not get a grid of local models
  // back one sentence at a time — that is the mistake the hiding in this picker exists
  // to prevent, and naming a model with its size is how it would come back.
  assert.match(appSrc, /const nothingHere = onDevice\.length \? '' : \(keyAnswering/,
    'the sentence has a variant for each half of the key switch');
  const both = appSrc.slice(appSrc.indexOf('const nothingHere = onDevice.length'), appSrc.indexOf('const shopBox ='));
  assert.match(both, /Nothing is behind|nothing behind that key to fall back to/,
    'and the variant drawn while a key answers names no model');
  assert.equal(both.split('${esc(fallbackRow?.label').length - 1, 1,
    'exactly one of the two names the fallback model, and it is the one with no key');
  assert.equal((appSrc.match(/\$\{nothingHere\}\$\{pills\}/g) || []).length, 2,
    'so both branches draw the sentence with the pills, whichever half of the key switch is showing');
  assert.equal(appSrc.split('${pills}').length - 1, 2, 'and there is no third place that draws the pills on their own');
  // The sentence that introduces the list sits above it in both states, so it has to be
  // true of both: "these are the models on this device" next to "nothing is on this
  // device yet" is a page contradicting itself on two adjacent lines.
  assert.ok(!/These are the models on this device/.test(appSrc),
    'and the sentence above the list claims nothing about how many models are there, because the list can be empty');
});
