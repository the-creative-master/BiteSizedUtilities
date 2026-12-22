// The window the model search lives in: where it is, what it draws, and how it scrolls.
//
// `tests/ai-model-shop.test.js` drives the module — the URL it asks for, the rows it
// maps, the cursor it follows. This file is the other half: the panel in Waffle AI that
// the module's answers land in, which no test here can drive because the sandbox has no
// browser. So the claims are text pins, and they are chosen to be the ones that break
// quietly: a search in two places, a page that rebuilds the box being typed into, a list
// that stops at a number, a scroll that escapes the window and moves the conversation
// behind it.
//
// The last of those was reported from a phone, where it is worse than it sounds: the
// finger reaches the end of the model list and the chat underneath keeps scrolling, so
// the row being read moves away and the page behind the window is somewhere else when
// the window closes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const appSrc = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');

/** The markup for the panel, from its own opening tag to the dialog that follows it. */
const panelHtml = () => {
  const from = aiSrc.indexOf('id="waffle-ai-model-modal"');
  assert.ok(from > 0, 'the panel is in this file at all');
  // Searched for from the panel onwards: the chat dialog is declared earlier in the
  // file too, and a slice that ends before it starts is a slice of nothing.
  const to = aiSrc.indexOf('<div class="waffle-ai-dialog', from);
  assert.ok(to > from, 'and the dialog that follows it comes after it');
  return aiSrc.slice(from, to);
};

/* ------------------------------- where it lives ------------------------------- */

test('the search is in Waffle AI, and Settings keeps a door into it rather than a copy', () => {
  assert.match(aiSrc, /id="waffle-ai-model-modal"/, 'the panel is in the AI window markup');
  assert.match(panelHtml(), /id="waffle-ai-shop-q"/, 'with the box to type into');
  assert.match(panelHtml(), /id="waffle-ai-shop-go"/, 'the button to press');
  assert.match(panelHtml(), /id="waffle-ai-shop-results"/, 'and somewhere for the answer to go');

  // The reason this is pinned as an absence: the search was built in Settings first, and
  // two search boxes are two places that can disagree about what picking a model does.
  for (const gone of ['settings-shop-q', 'settings-shop-go', 'settings-shop-results', 'settings-ai-shop', 'shopRowsHtml', 'paintModelShop', 'runModelSearch']) {
    assert.ok(!appSrc.includes(gone), `Settings has no ${gone} of its own`);
  }
  assert.ok(!/ai-model-shop/.test(appSrc), 'and it does not even import the module the search is made of');

  assert.equal(appSrc.split("'bite-open-model-search'").length - 1, 2,
    'Settings has two doors into it — one in the text branch, one in the image branch');
  assert.match(appSrc, /new CustomEvent\('bite-open-model-search', \{ detail: \{ kind: 'text' \} \}\)/, 'one asking for text models');
  assert.match(appSrc, /new CustomEvent\('bite-open-model-search', \{ detail: \{ kind: 'image' \} \}\)/, 'and one asking for image models');
  assert.equal(aiSrc.split("window.addEventListener('bite-open-model-search'").length - 1, 1,
    'and exactly one listener, in the window that has the search');
  assert.match(aiSrc, /if \(typeof window !== 'undefined'\) \{\n  window\.addEventListener\('bite-open-model-search'/,
    'registered at module scope and guarded, because this module is imported by tests with no window at all');
  assert.match(aiSrc, /if \(isWaffleAiLocked\(\)\) \{ openLockedWaffleAI\(\); return; \}/,
    'and it opens the locked window when the kitchen is locked, rather than doing nothing');
  assert.match(appSrc, /hide\(\)|hidden = true/, 'with the settings window put away');
});

test('the button in the AI header opens this panel, and no longer opens Settings', () => {
  assert.match(aiSrc, /id="waffle-ai-models-btn" title="Search Hugging Face and choose the model that answers"/,
    'the button says what pressing it does');
  assert.match(aiSrc, /querySelector\('#waffle-ai-models-btn'\)\.addEventListener\('click', \(\) => \{\n    playPop\(620\);\n    openModelPanel\(imageMode \? 'image' : 'text'\);/,
    'and it opens the kind of model this window is currently using');
  assert.ok(!aiSrc.includes('bite-open-settings'),
    'nothing in this module dispatches the settings event any more: the models are here, so the trip to Settings was a detour');
});

test('opening the panel on nothing to read fetches the first page', () => {
  const body = aiSrc.slice(aiSrc.indexOf('function openModelPanel('), aiSrc.indexOf('function closeModelPanel('));
  assert.match(body, /shopState\.kind = shopKind\(kind \?\? shopState\.kind\)/, 'the kind asked for is the kind shown');
  assert.match(body, /box\.hidden = false;/, 'the window is shown');
  assert.match(body, /paintModelShop\(\);/, 'and painted');
  assert.match(body, /if \(!shopState\.rows\.length && !shopState\.busy\) runModelSearch\(shopState\.query\);/,
    'then it searches, because a search that opens on an empty list is a search nobody presses');
});

/* -------------------------------- what it draws -------------------------------- */

test('a row is a button, and there is no number it stops at', () => {
  // `SHOP_LIMIT = 24` was the shape this replaced. The claim below is the reason it is
  // gone: the host sends a page, and cutting it to a number turns a search for a model
  // into a search through the twenty-four most-downloaded ones.
  assert.ok(!/SHOP_LIMIT/.test(aiSrc) && !/SHOP_LIMIT/.test(fs.readFileSync('ai-model-shop.js', 'utf8')),
    'nothing in either file names a limit on how many models may be listed');
  assert.ok(!/slice\(0, ?24\)/.test(aiSrc), 'and nothing cuts the answer to a count');
  assert.match(aiSrc, /data-shop-pick="\$\{esc\(r\.repo\)\}"/, 'every row is a button carrying the repository id');
  assert.match(aiSrc, /shopState\.rows\.map\(r =>/, 'one per row, however many rows there are');
  assert.match(aiSrc, /<small>\$\{esc\(shopRowDetail\(r\)\)\}<\/small>/, 'each saying where its size came from');
  assert.match(aiSrc, /r\.warning \? `<em class="ai-shop-warn">\$\{esc\(r\.warning\)\}<\/em>` : ''/,
    'and carrying the warning a big model gets, on the row rather than in a banner above the list');
  assert.match(aiSrc, /r\.repo === picked \? ' selected' : ''/, 'with the one already picked marked as picked');
});

test('with nothing searched yet the panel offers one button, and pressing it lists the host', () => {
  assert.match(aiSrc, /id="waffle-ai-shop-top">List the \$\{esc\(SHOP_KINDS\[shopState\.kind\]\.label\.toLowerCase\(\)\)\} Hugging Face ha/,
    'the empty state is the list of what the host has most, which is the answer to "what can I run?"');
  assert.match(aiSrc, /Searching Hugging Face…/, 'and while it fetches it says so');
  assert.match(aiSrc, /bindShopRows\(results\);/, 'what is drawn is bound after every paint');
  assert.match(aiSrc, /host\.querySelectorAll\('\[data-shop-pick\]'\)\.forEach\(btn => \{\n    btn\.addEventListener\('click', \(\) => \{ pickShopModel\(btn\.dataset\.shopPick\); \}\);/,
    'because the list is replaced wholesale, and a handler on a node that is no longer in the document is a handler on nothing');
});

test('painting the panel does not rebuild it, so the caret survives a search', () => {
  const body = aiSrc.slice(aiSrc.indexOf('function paintModelShop() {'), aiSrc.indexOf('/** Bound after every paint'));
  assert.match(body, /results\.innerHTML = shopRowsHtml\(\);/, 'only the list is replaced');
  assert.ok(!/overlayEl\.innerHTML/.test(body), 'and the window around it is not');
  assert.match(body, /if \(field && overlayEl\.ownerDocument\.activeElement !== field\) field\.value = shopState\.query;/,
    'the box being typed into is written back only when nobody is typing in it');
  assert.match(body, /note\.hidden = !shopState\.note;/, 'a note with nothing in it is not shown as an empty line');
  assert.match(body, /more\.hidden = !shopState\.next;/, 'and "More results" appears only when there is a next page to fetch');
  assert.match(body, /btn\.classList\.toggle\('selected', btn\.dataset\.shopKind === shopState\.kind\);/,
    'with the kind switch saying which kind is showing');
});

test('the next page is the host own cursor, and a refused one keeps the rows on screen', () => {
  assert.match(aiSrc, /if \(!shopState\.next \|\| shopState\.busy\) return;/, 'a second page is only fetched when the host said there is one');
  assert.match(aiSrc, /const out = await readShopPage\(url, \{ kind: shopState\.kind \}\);/, 'and it is read through the same function as the first');
  const apply = aiSrc.slice(aiSrc.indexOf('function applyShopAnswer('), aiSrc.indexOf('async function runModelSearch('));
  assert.match(apply, /if \(!appending\) shopState\.rows = \[\];/,
    'a fresh search clears the list, but a refused next page does not');
  assert.match(apply, /const seen = new Set\(shopState\.rows\.map\(r => r\.repo\)\);/,
    'and pages are joined by repository id, so a model cannot be listed twice');
  assert.match(apply, /The rows above are still here; the next page could not be fetched\./,
    'with a sentence saying which of the two happened, because losing what was readable is worse than the refusal');
});

/* -------------------------- the part a phone found -------------------------- */

test('the list scrolls inside itself, and the window behind it does not move', () => {
  const results = css.slice(css.indexOf('.ai-shop-results {'), css.indexOf('}', css.indexOf('.ai-shop-results {')));
  assert.match(results, /max-height: min\(46vh, 400px\)/, 'the list has an end');
  assert.match(results, /overflow-y: auto/, 'and scrolls to reach it');
  assert.match(results, /overscroll-behavior: contain/,
    'so a finger past the end of the list stops there instead of scrolling the chat behind the window');

  // Contained on the card as well as on the list, because the next window built inside
  // this shell should not have to rediscover the same thing: any long content in any of
  // these windows now stops at the edge of the window it is in.
  const card = css.slice(css.indexOf('.waffle-os-modal .waffle-os-card {'), css.indexOf('}', css.indexOf('.waffle-os-modal .waffle-os-card {')));
  assert.match(card, /overscroll-behavior: contain/, 'every window card in this shell contains its own scroll');
  const panel = css.slice(css.indexOf('#waffle-ai-model-modal .waffle-os-card {'), css.indexOf('}', css.indexOf('#waffle-ai-model-modal .waffle-os-card {')));
  assert.match(panel, /max-height: min\(84vh, 700px\)/, 'and this panel is capped as well');
  assert.match(panel, /overflow-y: auto/, 'so the whole card scrolls when the screen is short');

  assert.match(css, /\.ai-shop-row \{/, 'a row has a rule of its own');
  assert.ok(!css.includes('backdrop-filter'), 'with no blurred glass anywhere, which is the rule the rest of this sheet keeps');
});
