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

test('the menu is the thirteen models Waffle AI offers, cheapest download first', () => {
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
    // 1.4.9: K2 Horizon 0.9B at the Q4_K_M read off IFM's own tree, which puts it between
    // Falcon 3 (460) and Qwen 2.5 1.5B (882). The row carries a measured size rather than a
    // parameter-count estimate precisely because of that: an estimate would decide where the
    // menu puts it by arithmetic instead of by the file a device actually has to hold.
    'k2-horizon-0.9b',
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
  assert.equal(TEXT_MODELS.length, 19,
    'the ten 1.2 shipped, plus Falcon 3 1B, the Granite CodeHub waits on, the four the test kitchen grew into, the two 1.3.1 added, and K2 Horizon 0.9B in 1.4.9');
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
    'and nothing is on one menu and not the other, because both kitchens offer the same thirteen');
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
      'the test kitchen offers the same thirteen, in the same cost order');
    const tvbrLadder = offeredTextModels().map(m => m.ggufMB);
    assert.deepEqual(tvbrLadder, [...tvbrLadder].sort((a, b) => a - b),
      'and its ladder is still cheapest download first, all thirteen of them');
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
    'the union of both menus is thirteen, which is either of them while they match');
  assert.equal(new Set(ALL_OFFERED_TEXT_MODEL_IDS).size, ALL_OFFERED_TEXT_MODEL_IDS.length, 'and it has no duplicates');
  assert.equal(allOfferedTextModels().length, 13);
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
  // Pinned as a shape rather than as the literal line: the claim is that the script
  // imports the rule from the module that owns it, and a pin on the exact import list
  // would fail every time the script needs one more name from the same place — which
  // is what happened when it started importing the default model's id.
  assert.match(script,
    /^import \{[^}]*\ballOfferedTextModels\b[^}]*\bquantRangeOrder\b[^}]*\} from '\.\.\/waffle-browser-ai\.js';$/m,
    'instead of restating it');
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

test('Settings draws no model menu at all, and the search lives in Waffle AI', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  // The catalogue is read in exactly one place in app.js and it is the pre-cache
  // panel: what a deploy can download. Nothing draws it as buttons to choose from,
  // and a repository id from one visitor's localStorage must never reach the list a
  // CI job prices and fetches.
  assert.equal(appSrc.split('offeredTextModels()').length - 1, 1, 'the pre-cache rows go through the offer');
  assert.match(appSrc, /const rows = offeredTextModels\(\)\.filter\(m => m\.hfGgufRepo\)/, 'and the panel still reads it');
  assert.ok(!/TEXT_MODELS\.filter\(m => m\.hfGgufRepo\)/.test(appSrc), 'no other list is built out of the table');
  assert.ok(!/TEXT_MODELS\.map/.test(appSrc), 'and nothing renders the table as rows to press');

  // One read of the catalogue remains, and it is a sentence rather than a menu: the
  // line that says which model is answering right now.
  assert.equal(appSrc.split('menuTextModels()').length - 1, 1, 'the catalogue is read once in app.js');
  assert.match(appSrc, /const currentRow = menuTextModels\(\)\.find\(m => m\.id === curText\)/,
    'and it is the line naming the model that answers, not a list to pick from');
  assert.ok(!/data-set-text/.test(appSrc), 'no button in Settings sets a text model any more');
  assert.ok(!/deviceTextModels/.test(appSrc), 'and the device list went with the picker it was written for');
  assert.ok(!/id="settings-shop-q"/.test(appSrc), 'there is no second search box in Settings either');

  // What replaces the menu is one door, and it opens in the window where a model is
  // used: choosing a model is part of talking to it, and the moment somebody needs a
  // different model is the moment the kitchen failed to answer.
  assert.match(appSrc, /id="settings-open-model-search"/, 'Settings has one door into the search');
  assert.match(appSrc, /id="settings-open-image-search"/, 'and the image section has one too');
  assert.equal(appSrc.split("new CustomEvent('bite-open-model-search'").length - 1, 2,
    'both doors open the same window, and neither carries a copy of it');
  assert.match(aiSrc, /window\.addEventListener\('bite-open-model-search'/, 'which Waffle AI listens for');
  assert.match(aiSrc, /id="waffle-ai-shop-q"/, 'the search box is in the chat window');
  assert.match(aiSrc, /openModelPanel\(imageMode \? 'image' : 'text'\);/,
    'and the header button opens it on the kind the composer is already in');

  const script = fs.readFileSync('scripts/fetch-model.mjs', 'utf8');
  assert.match(script, /selectSmallModels\(allOfferedTextModels\(TEXT_MODELS\)\)/,
    'a deploy still pre-caches what the catalogue offers, not weights nobody can pick');
});

test('the default is the model this repository has watched work, and a deploy can serve it', () => {
  assert.equal(DEFAULT_TEXT_MODEL_ID, 'qwen3-0.6b');
  // It used to be picked by cost: the smallest model a deploy pre-caches, so the
  // first message was cheap. That was the right rule while there was a picker,
  // because a visitor could see the ladder the default sat on and climb it. There is
  // no picker any more — a model is chosen by searching Hugging Face — so the rule
  // is the one that matters when nothing else has been chosen: this is the model
  // with a real device log behind it, and it is still small enough for a deploy to
  // serve from its own origin, so the first message does not depend on reaching
  // somebody else's server.
  const def = TEXT_MODELS.find(m => m.id === DEFAULT_TEXT_MODEL_ID);
  assert.ok(OFFERED_TEXT_MODEL_IDS.includes(DEFAULT_TEXT_MODEL_ID),
    'the default is in the catalogue — getSelectedTextModel falls back to it, so a default nothing can resolve would leave nothing selected');
  assert.equal(def.evidence, 'device', 'it is the model watched answering on real hardware, not the cheapest one on a list');
  assert.ok(def.ggufMB <= 400, `${def.ggufMB} MB is inside the per-model ceiling a deploy self-hosts under`);
  // `server` and not `browser`, which reads like a problem on a static host and is
  // not: the auto chain asks the browser runtimes first and puts a server it cannot
  // reach behind them, so the first turn does not walk a failed attempt before it
  // walks the ones that can answer.
  assert.equal(def.kind, 'server');
  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(aiSrc, /\} else if \(cfg\.kind === 'server'\) \{\n      pushBrowserChain\(\);/,
    'and that is the branch a static deploy takes: browser first, a server it cannot reach behind it');
  assert.ok(OFFERED_TEXT_MODEL_IDS.some(id => TEXT_MODELS.find(m => m.id === id).ggufMB < def.ggufMB),
    'and it is not the cheapest in the catalogue any more, which is the point: cost stopped being the rule when the ladder stopped being shown');
  const store = shimStorage();
  try {
    assert.equal(getSelectedTextModel(), DEFAULT_TEXT_MODEL_ID, 'nothing stored means the default');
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
  assert.equal(src.split("sizeSource: 'measured'").length - 1, 6,
    'and the six that were measured say that in a field');
  assert.deepEqual(
    TEXT_MODELS.filter(m => m.sizeSource === 'measured').map(m => m.id).sort(),
    ['granite-4.0-h-350m', 'k2-horizon-0.9b', 'minicpm-v-4.6', 'qwen2.5-1.5b', 'smollm2-360m', 'smollm3-3b'],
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
  // The reason it is not self-hosted changed in 1.4.7 and this pins the new one. It
  // used to be that the model alone was over the whole budget. Now the budget holds it
  // on its own — what it does not hold is this model *and* the default, and the default
  // is fetched first because it is the model every visitor meets.
  const defMB = TEXT_MODELS.find(m => m.id === DEFAULT_TEXT_MODEL_ID).ggufMB;
  assert.ok(small.ggufMB <= deployMB, `on its own it fits the ${deployMB} MB a deploy budgets`);
  assert.ok(deployMB >= defMB, 'which is sized to hold the default, and does');
  assert.ok(small.ggufMB + defMB > deployMB,
    'but not both, so the 360M still downloads from Hugging Face — the budget went to the model everybody meets first');
  // No "reliable one": what is known about this model is that somebody ran it and
  // it answered, which the entry records as evidence rather than as an adjective.
  assert.equal(TEXT_MODELS.find(m => m.id === 'qwen3-0.6b').ggufMB, 385, 'the 4-bit Qwen 3 0.6B');
  assert.equal(TEXT_MODELS.find(m => m.id === 'qwen3-0.6b').evidence, 'device');
  assert.ok(src.includes('cannot reach Hugging Face') || src.includes('no route to huggingface.co'),
    'and the table says why none of these could be measured');
});

/* ---------------- what replaced the picker ---------------- */

/** A localStorage shim, because a stored choice is the whole of what is left to read. */
function shimStore() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: k => (store.has(String(k)) ? store.get(String(k)) : null),
    setItem: (k, v) => store.set(String(k), String(v)),
    removeItem: k => store.delete(String(k))
  };
  return store;
}

test('a stored choice is honoured against the catalogue, not against this device', async () => {
  // The one job the catalogue still has in a browser, pinned from the side that could
  // quietly break. `getSelectedTextModel()` validates against `menuTextModels()`, so a
  // model chosen in another browser — or before a cache was cleared — is still the
  // model that answers, instead of being silently traded for the default. Nothing
  // draws the catalogue as buttons; it is what a preference is checked against.
  const { menuTextModels, getSelectedTextModel, setSelectedTextModel } = await import('../waffle-browser-ai.js');
  const store = shimStore();
  try {
    assert.equal(menuTextModels().length, 13, 'the catalogue the runtime validates against is still the thirteen');
    setSelectedTextModel('smollm3-3b');
    assert.equal(getSelectedTextModel(), 'smollm3-3b', 'so a model nobody could have picked here is still honoured');
    // Written into storage directly, because `setSelectedTextModel` refuses an id
    // nothing can load and a refusal is not the case under test. The case is a value
    // already in there from an older release, or from another tab, that this one no
    // longer recognises.
    const key = [...store.keys()].find(k => store.get(k) === 'smollm3-3b');
    assert.ok(key, 'the preference is stored under one key');
    store.set(key, 'a-model-nothing-can-load');
    assert.equal(getSelectedTextModel(), DEFAULT_TEXT_MODEL_ID, 'and one nothing can load falls back to the default');
  } finally {
    delete globalThis.localStorage;
    store.clear();
  }
});

test('Settings names the model that answers and offers one way to change it', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.match(appSrc, /Answering with <strong>\$\{esc\(currentRow\?\.label/,
    'the line says which model answers, read out of the catalogue rather than written down here');
  assert.match(appSrc, /\$\{currentRow \? ` \(\$\{esc\(currentRow\.badge\)\}\)` : ''\}/,
    'with the badge the table gives it, so a verified model says so and a picked one says what it is');
  // While a key answers the line is not drawn at all: naming a local model on a page
  // about your key is how a grid of local models comes back one line at a time, which
  // is the mistake the disclosure in this same block exists to prevent.
  const branch = appSrc.slice(appSrc.indexOf('textList.innerHTML = keyAnswering'), appSrc.indexOf('renderByokPanel();'));
  assert.match(branch, /\? `<p class="waffle-device-detail" style="display:block">\\u\{1F511\}/,
    'the key branch leads with the key');
  assert.equal(branch.split('${currentLine}').length - 1, 1,
    'and only the branch with no key answering names a model on this device');
  assert.equal(branch.split('${searchBox}').length - 1, 2, 'both branches offer the search, because both need it');
  assert.equal(branch.split('${pasteBox}').length - 1, 2, 'and both keep the box for a model of your own');
  assert.ok(!/These are the models on this device/.test(appSrc),
    'no sentence claims a list of models is here, because there is no list');
});

test('the image section names what draws, and offers the search instead of three builds of it', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.match(appSrc, /const imgRow = resolveImageModel\(curImg\);/, 'the model is resolved, not listed');
  assert.match(appSrc, /Drawing with <strong>\$\{esc\(imgRow\.name\)\}<\/strong>/, 'and named');
  assert.ok(!/data-set-img/.test(appSrc), 'there are no image pills to press any more');
  assert.ok(!/IMAGE_MODELS\.map/.test(appSrc), 'the three builds are not a menu: autoImageMode picks the one for this device');
  // The gate is the device and not the release. A browser with no WebGPU is told so
  // in the same place the model is named, rather than being shown a paused feature.
  assert.match(appSrc, /const webgpuNote = settingsImageCaps\.hasWebGPU \? '' : ` \$\{IMAGE_GEN_NO_WEBGPU\}`;/,
    'and a browser that cannot run it is told that here, where the model is named');
  assert.ok(!/isImageGenPaused|IMAGE_GEN_PAUSE_MESSAGE/.test(appSrc), 'nothing in Settings reads a pause any more');
});

test('the search results are their own scroll region, and the scroll stops there', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  // Found in the preview rather than by reading: a finger that reached the end of the
  // results kept going and scrolled the conversation behind the window, so the rows
  // moved out from under the reader. A list inside a window that both scroll is a trap
  // unless the inner one says it is the end.
  const results = css.slice(css.indexOf('.ai-shop-results {'), css.indexOf('.ai-shop-row {'));
  assert.match(results, /max-height/, 'the list is capped, so it is a list and not a card that grows past the screen');
  assert.match(results, /overflow-y: auto/, 'and it scrolls itself');
  assert.match(results, /overscroll-behavior: contain/, 'which is what makes its end an end instead of a handover');
  assert.match(css, /\.waffle-os-modal \.waffle-os-card \{ overscroll-behavior: contain; \}/,
    'every card in those windows contains its scroll too, so the next window is not built without it');
  const card = css.slice(css.indexOf('#waffle-ai-model-modal .waffle-os-card {'));
  assert.match(card.slice(0, 220), /max-height/, 'and the model window is capped like the device one');
  assert.match(card.slice(0, 220), /overflow-y: auto/, 'so the report button at the bottom is reachable');
});

test('the default model is a Qwen 3, so the switch is offered and the thinking is shown', async () => {
  // The reason this test exists is a device log: two turns on this model came back with
  // 34 chunks and 0 reply characters, and one with 97 and 28. Nothing failed to load.
  // The answer was in a field the reader did not show, and the model that did it is the
  // one every visitor starts on. The first fix for that talked the model out of thinking;
  // this one reads the thinking and puts it on screen, which leaves the switch where it
  // belongs — with whoever typed it.
  const {
    templateOffersThinkingSwitch, askedNotToThink, sendThinkingSwitch, DEFAULT_TEXT_MODEL_ID: def
  } = await import('../waffle-browser-ai.js');
  const asked = [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'Say hello' }];

  assert.equal(templateOffersThinkingSwitch(def), true, 'the default model is on the keyword list');
  assert.equal(templateOffersThinkingSwitch('qwen2.5-0.5b'), false, 'and a row whose template is not known is not');
  assert.equal(sendThinkingSwitch(def, '', asked), true,
    'so a turn on it is given the room to think');
  assert.equal(
    sendThinkingSwitch(def, '', [{ role: 'user', content: 'Explain this /no_think' }]), false,
    'unless the visitor asked it not to, in their own words');
  assert.equal(
    sendThinkingSwitch(def, '', [{ role: 'user', content: 'Explain this /think' }]), true,
    'and an explicit /think lands where the default already was, only said out loud');
  assert.equal(askedNotToThink([
    { role: 'user', content: 'Say hello /no_think' },
    { role: 'assistant', content: 'Hello.' },
    { role: 'user', content: 'And again' }
  ]), false, 'a switch typed three turns back was a choice about that turn, not this one');
  assert.equal(askedNotToThink([]), false, 'an empty list has nobody in it to have said anything');
  assert.equal(askedNotToThink([{ role: 'system', content: '/no_think' }]), false,
    'and the switch is read off a user message, not off the persona');

  // A turn with a picture hands this a content that is not a string, and flattening it
  // with String() would search "[object Object]" for a word nobody typed.
  const pictured = [{ role: 'user', content: [{ type: 'text', text: 'What is this' }, { type: 'image_url' }] }];
  assert.equal(askedNotToThink(pictured), false, 'a message that is not plain text carries no switch');

  // Nothing is appended to a visitor's message anywhere on the path. The pin is the shape
  // an injection has — a template literal ending in the switch — rather than the word
  // itself, which now appears in prose and in the regex that reads what was typed.
  for (const f of ['waffle-browser-ai.js', 'waffle-ai.js', 'waffle-ai-server.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/\$\{[A-Za-z.]+\} \/no_think`/.test(src), `${f} appends no soft switch of its own`);
    assert.ok(!src.includes('promptListForModel('), `${f} has no prompt shaper left to append one`);
  }

  const browserSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  assert.equal(browserSrc.split('enable_thinking: offerThinking').length - 1, 2,
    'both ONNX templates are offered the keyword instead of being told to skip the thinking');
  assert.match(browserSrc, /const offerThinking = sendThinkingSwitch\(modelId, cfg\.hfId, messages\);/,
    'and the answer is keyed on the model and on what the visitor typed');

  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(aiSrc, /messages: msgList,\n            systemPrompt,\n/,
    'a key of your own is handed the text as it was typed, because that model is not this one');

  // The 1.4.9 cap, pinned from the side that matters: the copy is thrown away and the original
  // is never touched. An `internal` message that leaks into the stored transcript would be the
  // exact thing this file has been guarding against since the /no_think reversal, so the guard is
  // written as absences rather than as a promise in a comment.
  assert.equal(aiSrc.split('msgList.push(').length - 1, 0, 'nothing is ever appended to the typed list');
  assert.equal(aiSrc.split('promptMessages = withThinkingCapNudge(msgList)').length - 1, 1,
    'the capped prompt is built from the typed list, once, and not from itself');
  assert.equal(aiSrc.split('promptMessages = msgList').length - 1, 2,
    'and it is reset in the finally and initialised at the top of every attempt');
  assert.match(aiSrc, /^\s*let promptMessages = msgList;$/m,
    'so an ordinary turn sends exactly what was typed and never sees the nudge at all');
  assert.match(aiSrc, /const capped = step\.kind !== 'byok'/,
    'a hosted key is not asked twice for a transcript this kitchen did not change');
  const browserSrc2 = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  assert.match(browserSrc2, /content: THINKING_CAP_NUDGE, internal: true/,
    'and the instruction is marked internal on the way in, which is what keeps it off the screen');
});

test('every way of answering shows the thinking, because the log came from one of them', async () => {
  // The empty-reply device log was produced by the GGUF engine: the reader that counts
  // `reasoning_content` lives in `streamWllamaChat`, so a fix applied only to the ONNX
  // path would have fixed the engine that was never seen failing and left the one that
  // was. Showing the thinking has the same shape of risk — five ways of answering, and a
  // reasoning model behind any one of them.
  //
  // What this checks, and why it checks it this way: the first version of the old fix
  // added a second `messages:` key to the WLlama call. Duplicate keys in an object literal
  // are legal, `node --check` passes, the last one wins, and a pin counting occurrences of
  // an expression still counted two. So the assertions read each call as an object — how
  // many message lists it hands over, and which one — rather than counting how often a
  // string appears in the file.
  const {
    templateOffersThinkingSwitch, repoTakesThinkingSwitch, DEFAULT_TEXT_MODEL_ID: def
  } = await import('../waffle-browser-ai.js');
  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');

  /** One inline engine call, as its raw text and as the list of keys it passes. */
  const callTo = fn => {
    const at = aiSrc.indexOf(`return ${fn}({`);
    assert.ok(at > 0, `${fn} is called from the fallback chain`);
    const body = aiSrc.slice(at, aiSrc.indexOf('});', at));
    // Comment lines are dropped before the keys are read. The extractor used to lean on a
    // brace or a comma being the last thing before a key, and a `//` line ending in a full
    // stop is neither, so a comment added inside a call used to read as a missing `messages:`
    // — a false alarm about a key that was there all along, which is the worst kind of failure
    // for a test whose whole job is spotting a quietly duplicated key.
    const code = body.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
    const keys = [...code.matchAll(/(?:^|[{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g)].map(m => m[1]);
    return { body, keys };
  };

  const engines = ['streamWllamaChat', 'streamWebgllmTurn', 'streamBrowserChat', 'streamServerChat', 'streamByokChat'];
  for (const fn of engines) {
    const { body, keys } = callTo(fn);
    assert.equal(keys.filter(k => k === 'messages').length, 1,
      `${fn} is handed one message list: a second key parses cleanly and quietly wins`);
    assert.deepEqual(keys, [...new Set(keys)], `and no other key is duplicated in the ${fn} call either`);
    assert.equal(keys.filter(k => k === 'onReasoning').length, 1,
      `${fn} is handed one place to put the thinking, and no key is quietly doubled`);
    // 1.4.9 changed this line and the doctrine behind it, so it is worth being exact about
    // which half survived. What still holds, and what the 1.4.8.5 log was about: nothing is ever
    // appended *into* a message a visitor typed, and the transcript this kitchen keeps is never
    // edited. What changed: a local reasoner that spent its whole budget inside the tags is now
    // asked, once, to answer — and the asking lives in a copy of the list that is thrown away in
    // the `finally`. A key of your own is deliberately outside all of it, and still gets the
    // typed list by name, because that model is not this one.
    const wants = fn === 'streamByokChat' ? 'msgList' : 'promptMessages';
    assert.match(body, new RegExp('messages: ' + wants + '[,\\s]'),
      `${fn} is handed ${wants === 'msgList' ? 'the list exactly as it was typed' : 'the typed list, which is the same object until the cap asks once'}`);
    assert.match(body, /onReasoning: beatReasoning/, `${fn} hands its thinking to the same beat as its tokens`);
  }
  assert.equal(aiSrc.split('onReasoning: beatReasoning').length - 1, engines.length,
    'and there is no sixth way of answering that was left out');

  // Thinking counts as life. A reasoning model can go forty seconds before its first
  // answer token, and a watchdog that only counts answer tokens calls that a stall and
  // kills a turn that was working — which is the failure this whole feature is about,
  // arrived at from the other end.
  // The beat used to be one line. 1.4.9 gave it two things to remember for the thinking cap, so
  // it is read as the shape it now has: the watchdog is still fed first, before anything that can
  // throw, and the reasoner's work is still handed straight on to the screen.
  const beatBody = aiSrc.slice(aiSrc.indexOf('const beatReasoning = '), aiSrc.indexOf('onReasoning?.(thought, meta);'));
  assert.ok(beatBody.length > 10, 'and the beat is still where the fallback chain reads it from');
  assert.match(beatBody, /^const beatReasoning = \(thought, meta\) => \{\s*\n\s*markInferenceBeat\(\);/,
    'the thinking feeds the watchdog the way the tokens and the statuses do, and before anything else does');
  assert.match(beatBody, /if \(thought\) thoughtSoFar = String\(thought\);/,
    'and it is counted per attempt, which is what keeps "thought a lot then answered" out of the cap');
  assert.match(beatBody, /if \(meta\) thoughtOpen = Boolean\(meta\.open\);/,
    'and an unclosed block is remembered too, because that is the other half of "ran out of budget thinking"');
  assert.match(aiSrc.slice(aiSrc.indexOf('const beatReasoning = ')), /onReasoning\?\.\(thought, meta\);\s*\n\s*\};/,
    'and the thinking still reaches the screen through the same callback it always did');
  assert.match(aiSrc, /attempts\.push\(\{ kind: 'wllama', id: m\.id \|\| null,/,
    'a WLlama attempt carries the id of the model it is for, which is one of the two things the switch is keyed on');

  // The other thing it is keyed on, and the reason there is a second one: a Qwen 3
  // repository picked in the search or pasted into the box becomes a row whose id is
  // `custom-gguf`, so keying on the id alone would switch the default model and not the
  // same model chosen by hand — which is now the main way to choose.
  const asked = [{ role: 'user', content: 'Say hello' }];
  assert.equal(repoTakesThinkingSwitch('unsloth/Qwen3-0.6B-GGUF'), true, 'the repository the search returns is recognised');
  assert.equal(repoTakesThinkingSwitch('Qwen/Qwen3-8B'), true, 'and so is the rest of the family');
  assert.equal(repoTakesThinkingSwitch('bartowski/Llama-3.2-1B-Instruct-GGUF'), false, 'while another family is not');
  assert.equal(repoTakesThinkingSwitch(''), false);
  assert.equal(repoTakesThinkingSwitch(null), false);
  assert.equal(templateOffersThinkingSwitch('custom-gguf', 'unsloth/Qwen3-0.6B-GGUF'), true,
    'so a picked Qwen 3 gets its keyword by the repository it came from');
  assert.equal(templateOffersThinkingSwitch('custom-gguf', 'bartowski/Llama-3.2-1B-Instruct-GGUF'), false,
    'while a picked repository whose template is unknown gets no keyword');
  assert.equal(templateOffersThinkingSwitch('custom-gguf', ''), false,
    'and a pick with no repository at is left with the template default');
  assert.equal(templateOffersThinkingSwitch(def), true,
    'the default needs no repository, because its id is on the list');
  const browserSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');

  // The bug this whole block used to cause, kept out by name. A reasoner whose repository
  // is not on the keyword list returns FALSE above — and that is correct, because the
  // question is whether a template reads `enable_thinking`, not whether a model reasons.
  // What made it a bug was that this same predicate also gated what the readers displayed,
  // so `bartowski/Reasoning-0.5b-GGUF` streamed its working past a kitchen that had been
  // told by a regular expression not to look for one.
  assert.equal(templateOffersThinkingSwitch('custom-gguf', 'bartowski/Reasoning-0.5b-GGUF'), false,
    'an unknown reasoner is off the keyword list, which is all the list has ever been');
  assert.ok(!/showThinking/.test(browserSrc),
    'and no display decision is keyed on it any more: the word is gone from the file');
  assert.equal(browserSrc.split('enable_thinking: offerThinking').length - 1, 2,
    'the one surviving use is the two template calls that take the keyword');
});
