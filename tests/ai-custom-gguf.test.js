/**
 * A model of your own, pasted into the on-device picker.
 *
 * The picker had twelve rows and no way to add a thirteenth. That is a real limit
 * rather than an oversight — every row carries a measured size, a repository, a set of
 * quants and in three cases a device log — but it means a model nobody published to the
 * places this kitchen reads could not be run at all, and the runtime that could have
 * run it (WLlama, which takes a URL and loads whatever is at it) was sitting right there.
 *
 * So the row is built from one string rather than shipped in the table, and the two
 * shapes that string can take are the two things the loader can actually be handed: a
 * Hugging Face repository id, which goes down the path every shipped model takes, and an
 * https link to a `.gguf`, which is loaded exactly as it is.
 *
 * The interesting risk is not the new row, it is the lists that must not gain one.
 * `allOfferedTextModels()` is what `scripts/fetch-model.mjs` prices and downloads before
 * a deploy, and a repository id that lives in one visitor's localStorage is not something
 * a CI job can fetch or should try to. So the shipped menu stays the shipped menu, and
 * the picker draws `menuTextModels()` — that menu plus one row only this browser has.
 *
 * The second risk is a lookup that quietly disagrees. `activeTextCfg()` used to search
 * `TEXT_MODELS`, which will never contain a pasted id, and falls back to its first row on
 * a miss: a preference honoured by the picker, printed on the badge, and then run as a
 * different model. That is tested below rather than left to a read.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement',
  'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });

const {
  TEXT_MODELS, OFFERED_TEXT_MODEL_IDS, ALL_OFFERED_TEXT_MODEL_IDS,
  offeredTextModels, allOfferedTextModels, menuTextModels,
  getSelectedTextModel, setSelectedTextModel, DEFAULT_TEXT_MODEL_ID,
  parseCustomGgufInput, getCustomTextModel, setCustomTextModel, clearCustomTextModel,
  CUSTOM_TEXT_MODEL_ID
} = await import('../waffle-browser-ai.js');

const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const appSrc = fs.readFileSync('app.js', 'utf8');
const loaderSrc = fs.readFileSync('waffle-browser-ai.js', 'utf8');

const REPO = 'bartowski/Llama-3.2-1B-Instruct-GGUF';
const LINK = 'https://models.example.internal/llm/our-fine-tune-Q4_K_M.gguf';

/* ------------------------------- what is accepted ------------------------------- */

test('the two shapes it accepts are the two the loader can be handed', () => {
  const repo = parseCustomGgufInput(REPO);
  assert.equal(repo.ok, true);
  assert.equal(repo.kind, 'repo', 'a repository id, which is read for its quants');
  assert.equal(repo.value, REPO);
  assert.equal(repo.name, 'Llama-3.2-1B-Instruct-GGUF', 'and named by its last segment');

  const link = parseCustomGgufInput(LINK);
  assert.equal(link.ok, true);
  assert.equal(link.kind, 'url', 'a link, which is loaded as-is');
  assert.equal(link.name, 'our-fine-tune-Q4_K_M.gguf');

  assert.equal(parseCustomGgufInput(`  ${REPO}  `).value, REPO, 'pasted with the spaces a clipboard brings');
  assert.equal(parseCustomGgufInput(`${LINK}?token=abc`).ok, true, 'a query string is part of a link, not a reason to refuse it');
});

test('everything else is refused with a reason naming what would have worked', () => {
  const refused = [
    ['', 'nothing at all'],
    ['   ', 'and nothing but spaces'],
    ['llama-3.2-1b', 'a bare name with no owner'],
    ['https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF', 'a page about a repository, which is not a repository id or a file'],
    ['http://mirror.example.internal/model.gguf', 'plain http'],
    ['https://mirror.example.internal/model.safetensors', 'a file that is not a GGUF'],
    ['https://mirror.example.internal/models/', 'a directory'],
    ['ftp://mirror.example.internal/model.gguf', 'a scheme a browser will not fetch for this'],
    ['bartowski/Llama 3.2 1B/GGUF', 'three segments, which is not how a repository id is written'],
    ['not a url or a repo', 'a sentence']
  ];
  for (const [input, what] of refused) {
    const r = parseCustomGgufInput(input);
    assert.equal(r.ok, false, `${what} is refused`);
    assert.ok(r.reason.length > 20, `${what} comes back with a reason, not a bare no`);
  }
  // The http refusal has to say why, because "not https" reads as a preference and
  // this is a fact about the page: an https page cannot fetch http at all.
  assert.match(parseCustomGgufInput('http://mirror.example.internal/model.gguf').reason, /https/i);
  assert.match(parseCustomGgufInput('').reason, /repository id/i, 'and the empty box says what to put in it');
});

/* --------------------------------- the built row --------------------------------- */

test('saving one makes it a row, and the row claims nothing it cannot know', () => {
  clearCustomTextModel();
  assert.equal(getCustomTextModel(), null, 'there is none to begin with');

  const saved = setCustomTextModel(REPO);
  assert.equal(saved.ok, true);
  const row = getCustomTextModel();
  assert.equal(row.id, CUSTOM_TEXT_MODEL_ID);
  assert.equal(row.label, 'Llama-3.2-1B-Instruct-GGUF');
  assert.equal(row.hfGgufRepo, REPO, 'a repository id becomes the repo the loader resolves quants in');
  assert.equal(row.ggufUrl, null);
  assert.equal(row.kind, 'browser', 'which is what makes the fallback chain need no new case');

  // Both of these are claims this kitchen measures. A pasted model has been priced by
  // nobody, so it carries neither: no size to be wrong about, and no evidence to
  // misattribute. An unknown size is not read as a small one — `estBytes` comes out 0
  // and the "does not fit this device" warning stays quiet rather than guessing.
  assert.equal(row.ggufMB, null);
  assert.equal(row.evidence, undefined);
  assert.ok(row.pasted, 'and it says what it is, so a picker can treat it differently');

  const linkRow = (setCustomTextModel(LINK), getCustomTextModel());
  assert.equal(linkRow.ggufUrl, LINK, 'a link becomes the URL the loader fetches');
  assert.equal(linkRow.hfGgufRepo, null, 'and there is no repository to resolve quants in');
  assert.match(linkRow.badge, /as-is/i, 'the badge says the link is not being interpreted');
});

test('a refusal changes nothing', () => {
  setCustomTextModel(REPO);
  const before = getCustomTextModel();
  assert.equal(setCustomTextModel('http://insecure.example.internal/m.gguf').ok, false);
  assert.deepEqual(getCustomTextModel(), before, 'the model that was there is still there');
});

/* --------------------------- the lists that must not change --------------------------- */

test('the shipped menu does not gain the row, because a deploy reads it', () => {
  setCustomTextModel(REPO);
  assert.deepEqual(offeredTextModels().map(m => m.id), OFFERED_TEXT_MODEL_IDS, 'the offer is untouched');
  assert.equal(allOfferedTextModels().length, ALL_OFFERED_TEXT_MODEL_IDS.length, 'and so is the union');
  assert.ok(!ALL_OFFERED_TEXT_MODEL_IDS.includes(CUSTOM_TEXT_MODEL_ID), 'a pasted model is never in what CI downloads');
  assert.ok(!TEXT_MODELS.some(m => m.id === CUSTOM_TEXT_MODEL_ID), 'nor in the table');

  const menu = menuTextModels();
  assert.equal(menu.length, OFFERED_TEXT_MODEL_IDS.length + 1, 'the picker draws one more row');
  assert.equal(menu.at(-1).id, CUSTOM_TEXT_MODEL_ID, 'appended, not sorted in — the offer is in cost order and this has no measured size');
  assert.deepEqual(menu.slice(0, -1).map(m => m.id), OFFERED_TEXT_MODEL_IDS, 'and every offered row is still there, in order');

  clearCustomTextModel();
  assert.deepEqual(menuTextModels().map(m => m.id), OFFERED_TEXT_MODEL_IDS, 'with nothing pasted the two lists are the same list');
});

test('it can be selected, and clearing it hands the picker back a model that exists', () => {
  setCustomTextModel(LINK);
  setSelectedTextModel(CUSTOM_TEXT_MODEL_ID);
  assert.equal(getSelectedTextModel(), CUSTOM_TEXT_MODEL_ID, 'the pasted model is what answers');

  clearCustomTextModel();
  assert.equal(getSelectedTextModel(), DEFAULT_TEXT_MODEL_ID,
    'not left pointing at a row that is gone, which would draw a picker with nothing selected');
  assert.equal(getCustomTextModel(), null);

  // The part that is not redundant. `getSelectedTextModel` would correct a stale
  // preference on read anyway, so what clearing the *stored* id buys is this: pasting
  // a model again later must not quietly put it back in charge of the chat. A row that
  // returns to the list is a row somebody can press; it is not a preference restored
  // behind their back, three sessions after they took it away.
  setCustomTextModel(REPO);
  assert.equal(getSelectedTextModel(), DEFAULT_TEXT_MODEL_ID,
    'a model pasted again is offered, not selected — pressing it is still the visitor’s choice');
  setSelectedTextModel(CUSTOM_TEXT_MODEL_ID);
  assert.equal(getSelectedTextModel(), CUSTOM_TEXT_MODEL_ID, 'and it can be chosen the moment they do');
  clearCustomTextModel();
});

/* -------------------------- the lookup that could quietly lie -------------------------- */

test('the active model is read from the menu, not from the table', () => {
  // `TEXT_MODELS.find(...) || TEXT_MODELS[0]` parses, renders, and answers with the
  // first row of the table — a different model from the one on the badge. Nothing
  // throws, so only an assertion catches it.
  assert.match(aiSrc, /function activeTextCfg\(\) \{\n\s*const id = getSelectedTextModel\(\);\n(?:[^\n]*\n)*?\s*return menuTextModels\(\)\.find\(m => m\.id === id\) \|\| menuTextModels\(\)\[0\];/,
    'both the hit and the miss come from the menu');
  assert.ok(!/function activeTextCfg\(\)[\s\S]{0,220}?TEXT_MODELS\.find/.test(aiSrc),
    'and the table is not consulted for the model that is answering');
});

test('the lookup that RUNS honours a pasted model, in the order table, pasted, row zero', () => {
  // `activeTextCfg()` was pinned to the menu above and this call site was not, and
  // this is the one that builds the attempt chain. A model chosen from the search in
  // Waffle AI is stored by `setCustomTextModel()` and selected by
  // `setSelectedTextModel()`, both correctly, and is not in `TEXT_MODELS` — so
  // `TEXT_MODELS.find(...) || TEXT_MODELS[0]` resolved it to row zero. Row zero is
  // Qwen 2.5 1.5B and its `kind` is `server`, which put the server rung first in the
  // automatic chain: every searched model downloaded the same 882 MiB of weights
  // while the badge named the model that had just been picked. Nothing threw, so
  // only an assertion catches it.
  const at = aiSrc.indexOf('export async function streamWaffleChat(');
  assert.ok(at > 0, 'the generation entry point is found in waffle-ai.js');
  // A window, not the whole file: `TEXT_MODELS[0]` appears in other lookups that are
  // allowed to keep it, and a whole-file indexOf would happily match one of those.
  const head = aiSrc.slice(at, at + 3000);

  const chosenAt = head.indexOf('const chosenId = modelId || getSelectedTextModel();');
  assert.ok(chosenAt > -1, 'an explicit modelId still wins, because CodeHub and the English tools pass one');

  const pastedReadAt = head.indexOf('const pasted = getCustomTextModel();');
  assert.ok(pastedReadAt > -1, 'the pasted model is read inside the entry point, before the lookup that could fall through without it');

  const tableAt = head.indexOf('TEXT_MODELS.find(m => m.id === chosenId)');
  const pastedAt = head.indexOf('(pasted && pasted.id === chosenId ? pasted : null)');
  const zeroAt = head.indexOf('|| TEXT_MODELS[0];');
  assert.ok(tableAt > -1, 'the table is still searched first, so every id it has keeps resolving exactly as it did');
  assert.ok(pastedAt > -1, 'and the pasted model is the second place the chosen id is looked up');
  assert.ok(zeroAt > -1, 'with row zero last, as the resort for an id nothing else recognises');

  // The order *is* the fix, so it is asserted as an order rather than as one big
  // literal: a pasted model that reaches row zero is the bug, whatever the spacing
  // or the comments around it look like.
  assert.ok(chosenAt < pastedReadAt, 'the pasted model is read after the id is chosen');
  assert.ok(pastedReadAt < tableAt, 'and before the lookup uses it');
  assert.ok(tableAt < pastedAt && pastedAt < zeroAt,
    'table, then pasted, then row zero — a model somebody searched for must never reach row zero');

  // Why the menu is not the list searched here, asserted rather than commented: an
  // explicit `modelId` can name a row that is off the menu on purpose, and resolving
  // through `menuTextModels()` would trade it for row zero — the same bug again.
  const offMenu = TEXT_MODELS.filter(m => !menuTextModels().some(x => x.id === m.id));
  assert.ok(offMenu.length > 0,
    'some rows are in the table and not on the menu, which is why this lookup searches the table');
  assert.ok(offMenu.some(m => m.id === 'qwen2.5-coder-1.5b'),
    'CodeHub’s AI Error Helper is one of them: it passes CODE_DIAGNOSTIC_MODEL_ID as an explicit modelId');
  assert.ok(offMenu.some(m => m.id === 'granite-4.0-h-350m'),
    'and so is the row whose own badge says "Off the menu"');
  assert.notEqual(TEXT_MODELS[0].id, DEFAULT_TEXT_MODEL_ID,
    'row zero is not the default either, so a fall-through is not a harmless no-op');
  assert.equal(TEXT_MODELS[0].id, 'qwen2.5-1.5b',
    'row zero is Qwen 2.5 1.5B, which is the model every searched one used to download');
  assert.equal(TEXT_MODELS[0].kind, 'server',
    'and it is a server row, which is what made the fall-through download weights instead of failing loudly');
});

test('a pasted model reaches the WLlama loader, and only it', () => {
  assert.match(aiSrc, /if \(!m\.hfGgufRepo && !m\.ggufFile && !m\.ggufUrl\) return;/,
    'a URL is a third way to have something to load, so it is not skipped');
  // Read as the set of keys the attempt carries rather than as the order they are
  // written in: the loader is three modules away from the row, so everything it needs
  // has to travel with the attempt, and a pin on the first three keys in sequence broke
  // the moment a fourth one was added in front of them.
  const pushAt = aiSrc.indexOf("attempts.push({ kind: 'wllama',");
  assert.ok(pushAt > 0, 'a WLlama attempt is pushed');
  const wllamaPush = aiSrc.slice(pushAt, aiSrc.indexOf('};', pushAt));
  for (const carried of ['id: m.id', 'gguf: m.ggufFile', 'ggufUrl: m.ggufUrl', 'hfRepo: m.hfGgufRepo',
    'hfQuant: m.hfGgufQuant', 'ggufQuants: m.ggufQuants', 'mmprojFile: m.mmprojFile']) {
    assert.ok(wllamaPush.includes(carried),
      `and ${carried.split(':')[0]} travels with the attempt, because the loader is three modules away from the row`);
  }
  assert.match(aiSrc, /streamWllamaChat\(\{ ggufFile: step\.gguf, ggufUrl: step\.ggufUrl \|\| null, hfRepo: step\.hfRepo,/,
    'handed to the loader that fetches it');

  // ONNX cannot run it and must not try: `pushBrowser` looks the id up in the table,
  // does not find it, and skips itself. Asserted rather than assumed, because a
  // pasted id that *did* reach ONNX would be asked for a file that does not exist.
  assert.match(aiSrc, /const pushBrowser = \(dev, id = cfg\.id, force = false, step = null\) => \{\n\s*const m = TEXT_MODELS\.find\(x => x\.id === id\);\n\s*if \(!m\?\.hfId\) return;/,
    'the ONNX attempts are looked up in the table, which has no pasted row in it');
});

/* --------------------------------- the loader itself --------------------------------- */

/**
 * The URL check lifted out of `streamWllamaChat` and run, rather than pinned as text.
 * Reaching it in place means importing `@wllama/wllama` and faking a device report, and
 * the part worth testing is eleven lines of parsing that a shape assertion would only
 * confirm the presence of.
 */
const pastedUrlOf = (() => {
  const at = loaderSrc.indexOf('  const pastedUrl = (() => {');
  assert.ok(at > -1, 'the loader still checks a pasted URL before it fetches one');
  const end = loaderSrc.indexOf('})();', at);
  assert.ok(end > at, 'and the check is still one expression');
  const body = loaderSrc.slice(at + 2, end + 4);
  assert.ok(body.includes("parsed.protocol !== 'https:'"), 'this really lifted the https rule');
  return new Function('ggufUrl', `${body}\nreturn pastedUrl;`);
})();

test('the loader checks the link again, because the box it was typed into is not the only way in', () => {
  assert.equal(pastedUrlOf(LINK), LINK);
  assert.equal(pastedUrlOf(`${LINK}?v=2`), `${LINK}?v=2`);
  assert.equal(pastedUrlOf(null), null, 'no link, nothing to load from one');
  assert.equal(pastedUrlOf(''), null);
  assert.equal(pastedUrlOf('http://mirror.example.internal/m.gguf'), null, 'plain http is refused at the loader too');
  assert.equal(pastedUrlOf('https://mirror.example.internal/m.safetensors'), null, 'and so is a file that is not a model');
  assert.equal(pastedUrlOf('https://mirror.example.internal/[not a url'), null, 'a string that is not a URL at all');
  assert.match(loaderSrc, /if \(ggufUrl && !pastedUrl && !hfRepo && !ggufFile\) \{\n\s*throw new Error\('That link is not an https address of a \.gguf file/,
    'and a link that is the only source given throws rather than falling through to a model nobody asked for');
});

test('a pasted link is loaded as-is, with no quant chosen for it', () => {
  // Placed before the Hugging Face branch, and it must be: a model with a URL has no
  // repository, so if the branch order were wrong the loader would reach the repo path
  // with nothing to resolve and quietly do nothing.
  const pastedAt = loaderSrc.indexOf("    if (pastedUrl) {");
  const hfAt = loaderSrc.indexOf('    // 4) HuggingFace');
  assert.ok(pastedAt > -1 && hfAt > -1 && pastedAt < hfAt, 'the pasted link is tried before the repository path');
  assert.match(loaderSrc, /await inst\.loadModelFromUrl\(pastedUrl, loadParams\);\n\s*return \{ source: 'pasted', quant: 'as linked', sizeBytes: null \};/,
    'loaded from the URL, and the quant it reports is the one it was given');
  assert.match(loaderSrc, /const targetKey = hfRepo \? `\$\{hfRepo\}:\$\{preset\.id\}` : \(pastedUrl \|\| ggufFile\);/,
    'and it has a cache key of its own, so two pasted models do not share a turn ledger');
  assert.ok(!/rememberPrecachedGguf\(pastedUrl/.test(loaderSrc),
    'not written into the pre-cache table, which is keyed on repositories a deploy can fetch');
});

/* ------------------------------------ the picker ------------------------------------ */

test('the box is in the AI section, and it is behind the same disclosure as the rest of it', () => {
  assert.match(appSrc, /id="settings-custom-gguf"/, 'there is a field to paste into');
  assert.match(appSrc, /id="settings-custom-gguf-save"/, 'a button that saves it');
  assert.match(appSrc, /id="settings-custom-gguf-clear"/, 'and one that takes it away');
  // There is no list of models for the row to be picked from any more, and that is why
  // the box matters more than it did: with the menu gone, pasting an id is one of the
  // two ways this kitchen can be given a model at all, and the search in Waffle AI is
  // the other. What names the model that answers is one line read out of the catalogue,
  // so a pasted model can be the one it names.
  assert.match(appSrc, /const currentRow = menuTextModels\(\)\.find\(m => m\.id === curText\)/,
    'the line naming what answers reads the catalogue, which is where a pasted model lives');
  assert.match(appSrc, /const rows = offeredTextModels\(\)\.filter\(m => m\.hfGgufRepo\)/,
    'and the pre-cache panel still reads the offer, which is the list a deploy can actually download');

  // The box and the door into the search both live in the branch that is only reached
  // when the local models are shown, so a key that is answering still hides every local
  // model — the rule `byok-hides-local-models.test.js` holds, with these behind it.
  const disclosed = appSrc.slice(appSrc.indexOf('if (localModelsHidden()) {'), appSrc.indexOf('renderByokPanel();'));
  assert.ok(disclosed.includes('settings-custom-gguf'), 'the box is inside the disclosed branch');
  assert.ok(disclosed.includes('settings-open-model-search'), 'and so is the door into the search');
  assert.ok(!disclosed.includes('data-set-text'), 'with no pill in it to hide');
});

test('saving it selects it, because adding a model and then finding it again is two steps', () => {
  assert.match(appSrc, /const result = setCustomTextModel\(ggufField\?\.value \?\? ''\);\n\s*if \(!result\.ok\) \{ sayGguf\(result\.reason\); playPop\(300\); ggufField\?\.focus\(\); return; \}\n\s*\/\/ Selected as well as saved[\s\S]{0,240}?setSelectedTextModel\(result\.model\.id\);/,
    'a refusal is said in the panel and stops there; a save picks the model that was just typed');
  assert.match(appSrc, /if \(e\.key === 'Enter'\) \{ e\.preventDefault\(\); textList\.querySelector\('#settings-custom-gguf-save'\)\?\.click\(\); \}/,
    'and Enter in the field does what the button does');
  assert.match(appSrc, /clearCustomTextModel\(\);\n\s*playPop\(520\);/, 'removing it is one press');
});
