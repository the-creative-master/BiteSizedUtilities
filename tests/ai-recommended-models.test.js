// The Recommended Models block, the two notices under it, and the thinking cap — tested as
// behaviour where a DOM is what decides them and as rules where they are rules.
//
// Why this file is not source-matching: the block is a list of claims about models, and a claim
// that has drifted from the table it is drawn from is exactly the failure this kitchen has been
// built to refuse. So the assertions go through the module's own output — rows it returns and
// markup it renders — and the modal is opened in jsdom to check the hosts are really filled.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame', 'Image', 'Worker']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });

const ai = await import('../waffle-browser-ai.js');
const reco = await import('../waffle-recommended.js');

const TEXT_MODELS = ai.TEXT_MODELS;
const OFFERED = ai.offeredModelIds();

test('every recommended model is a real row, and the list names a job for each of them', () => {
  const rows = reco.recommendedModelRows({});
  assert.ok(rows.length >= 8, `a list of ${rows.length} rows is not a recommendation, it is a shrug`);
  const byId = new Map(TEXT_MODELS.map(m => [m.id, m]));
  const seen = new Set();
  for (const r of rows) {
    assert.ok(byId.has(r.id), `${r.id} is recommended and not in the model table`);
    assert.ok(!seen.has(r.id), `${r.id} is in the list twice`);
    seen.add(r.id);
    assert.ok(r.for.length > 12, `${r.id} names no job: "${r.for}"`);
    // A job, not a verdict. This is the rule the whole feature turns on: the kitchen may say what
    // a model is for and it may say what it knows about it, and it may not say it is the best.
    assert.doesNotMatch(r.for, /\b(best|smartest|most reliable|fastest|unbeatable|guaranteed)\b/i,
      `${r.id} is recommended with a superlative, which is a claim about every device and this kitchen has run three`);
    assert.ok(r.label === byId.get(r.id).label, `${r.id} is labelled with something other than the table's own label`);
  }
});

test('the evidence badge is derived from the table, never written into the list', () => {
  const rows = reco.recommendedModelRows({});
  const byId = new Map(TEXT_MODELS.map(m => [m.id, m]));
  for (const r of rows) {
    const row = byId.get(r.id);
    assert.equal(r.proven, row.evidence === 'device',
      `${r.id} says ${r.proven ? 'it has been seen answering' : 'it has not been run here'}, and the table says evidence: ${row.evidence}`);
    // The wording is pinned on both sides, because a badge that silently inverts still renders.
    assert.ok(r.meta.includes(r.proven ? 'seen answering on a real device' : 'not run here yet'),
      `${r.id} carries neither of the two honest labels`);
    if (!r.proven) assert.ok(r.meta.includes('chosen from its repository'), `${r.id} hides where it came from`);
  }
  const proven = rows.filter(r => r.proven).map(r => r.id);
  assert.deepEqual(proven, ['qwen3-0.6b', 'falcon3-1b', 'qwen2.5-0.5b'],
    'three models have been watched answering on real hardware, and no fourth may join this list without a device log');
});

test('a recommended model that is not in the picker gets a note instead of a button', () => {
  const rows = reco.recommendedModelRows({});
  const html = reco.recommendedModelHtml(rows);
  for (const r of rows) {
    const offered = OFFERED.includes(r.id);
    assert.equal(r.pickable, offered, `${r.id}: the block and the menu disagree about whether it can be chosen`);
    if (!offered) {
      assert.ok(!html.includes(`data-reco-pick="${r.id}"`), `${r.id} offers a button for a model the page will refuse to select`);
      continue;
    }
    assert.ok(html.includes(`data-reco-pick="${r.id}"`), `${r.id} is offered and cannot be pressed`);
  }
  // Selecting a model the picker does not offer is refused on the next load, so a button for one
  // would store a preference that quietly becomes a different model.
  const offMenu = rows.filter(r => !r.pickable);
  for (const r of offMenu) {
    assert.match(html, /not in the picker/, `${r.id} is off the menu with nothing to say about it`);
  }
});

test('the block escapes what comes out of a repository page', () => {
  const hostile = [{
    id: 'x', label: '<img src=x onerror="alert(1)">', for: '<script>bad()</script>',
    proven: false, ggufOnly: false, pickable: true, isCurrent: false, sizeMB: 1, meta: 'a & b'
  }];
  const html = reco.recommendedModelHtml(hostile);
  assert.ok(!html.includes('<img'), 'no markup from a label');
  assert.ok(!html.includes('<script'), 'no script from a job line');
  assert.ok(html.includes('&lt;img'), 'the text is still there, escaped');
  assert.ok(html.includes('a &amp; b'), 'and an ampersand is an ampersand');
});

test('the two notices, and the one that goes away with a key of your own', () => {
  const local = reco.modelWarningsHtml({ byok: false });
  const hosted = reco.modelWarningsHtml({ byok: true });
  assert.ok(local.includes('open-source models'), 'the kitchen says its models are open-source and fallible');
  assert.ok(local.includes('more prone to making mistakes than standard AI models'),
    'in the words the feature was asked for, not a softer paraphrase');
  assert.ok(local.includes('Not every model on Hugging Face is good'), 'and that a repository is not a review');
  assert.ok(!hosted.includes('open-source models'),
    'BYOK drops the first one: telling a person who pays for an API that they are running a 0.9B model is a lie about their own request');
  assert.ok(hosted.includes('Not every model on Hugging Face is good'),
    'and keeps the second, because a key can point at any repository on earth');
  assert.equal((local.match(/waffle-model-warning/g) || []).length, 2, 'two notices on a local turn');
  assert.equal((hosted.match(/waffle-model-warning/g) || []).length, 1, 'one on a hosted turn');
});

test('the proposal form is linked from the block that makes the claims', async () => {
  const html = reco.recommendedModelHtml(reco.recommendedModelRows({}));
  const report = await import('../ai-model-report.js');
  const href = /href="([^"]+)"/.exec(html)?.[1];
  assert.ok(html.includes('recommend-a-model.yml'), 'the block points at the form rather than at the issue list');
  assert.ok(href.startsWith('https://github.com/'), 'and the link is a real one');
  assert.equal(report.RECOMMEND_TEMPLATE, 'recommend-a-model.yml');
});

test('the modal draws both blocks when it opens, and a press selects a model', async () => {
  const { openWaffleAI, closeWaffleAI } = await import('../waffle-ai.js');
  openWaffleAI();
  const btn = window.document.querySelector('#waffle-ai-models-btn');
  assert.ok(btn, 'the AI window has the button that opens the model panel');
  btn.dispatchEvent(new window.Event('click', { bubbles: true }));

  const host = window.document.querySelector('#waffle-ai-recommended');
  const warns = window.document.querySelector('#waffle-ai-model-warnings');
  assert.ok(host, 'the model panel has a recommended block');
  assert.ok(warns, 'and a notices block');
  assert.ok(host.querySelectorAll('.waffle-reco-row').length >= 8, 'and the block is drawn, not a heading');
  assert.equal(warns.querySelectorAll('.waffle-model-warning').length, 2,
    'two notices with no key in play');

  // Above the search. That order is the feature: somebody who does not know a model name has no
  // way to judge what the search hands back, so the shelf has to come before the filing cabinet.
  const panel = host.closest('#waffle-ai-model-modal');
  const search = panel.querySelector('#waffle-ai-shop-q');
  assert.ok(host.compareDocumentPosition(search) & 4, 'the recommended block is before the search box');

  const pick = host.querySelector('[data-reco-pick="smollm2-1.7b"]');
  assert.ok(pick, 'an offered model can be pressed');
  pick.dispatchEvent(new window.Event('click', { bubbles: true }));
  const after = window.document.querySelector('#waffle-ai-recommended');
  const current = after.querySelector('.waffle-reco-row.is-current [data-reco-pick]');
  assert.equal(current?.dataset?.recoPick, 'smollm2-1.7b', 'and pressing it makes it the current row');
  assert.match(current.textContent, /Selected/, 'the row says so in the button, not only in the class');
  assert.equal(after.querySelector('[data-reco-pick="smollm2-1.7b"]').disabled, true,
    'and the current row cannot be pressed again');
  closeWaffleAI();
});

test('the cap is a number with a reason, and the instruction is the one that was asked for', () => {
  assert.equal(ai.THINKING_CAP_NUDGE, 'You are thinking for too long, please tell me your answer or response',
    'the wording is the feature; a paraphrase in the shipped prompt is a different prompt');
  assert.equal(ai.THINKING_CAP_CHARS, 2400);
  assert.ok(ai.THINKING_CAP_CHARS >= 1200, 'and it is above the length of a reasoning block that answers normally');
});

test('a run that thought too long is capped, and one that answered is not', () => {
  const long = 'x'.repeat(3000);
  assert.equal(ai.thinkingCapReached({ thought: long, said: '', open: false }), true,
    'a wall of thinking and no answer is the failure');
  assert.equal(ai.thinkingCapReached({ thought: long, said: 'Here is the fix.' }), false,
    'a wall of thinking that ends in an answer is a reasoning model working');
  assert.equal(ai.thinkingCapReached({ thought: '   ', said: '' }), false, 'thinking nothing is not thinking long');
  assert.equal(ai.thinkingCapReached({ thought: 'x'.repeat(400), said: '', open: true }), true,
    'a block still open past the short floor counts too, because a stream that dies mid-tag has no closer to find');
  assert.equal(ai.thinkingCapReached({ thought: 'x'.repeat(400), said: '', open: false }), false,
    'closed, short and empty is a model that ran out of tokens somewhere else');
  assert.equal(ai.thinkingCapReached({}), false, 'and nothing about an absent turn is a cap');
});

test('the nudge is a copy, marked internal, and never edits the transcript', () => {
  const typed = [{ role: 'user', content: 'why is this failing' }];
  const before = JSON.stringify(typed);
  const withNudge = ai.withThinkingCapNudge(typed);
  assert.equal(JSON.stringify(typed), before, 'the caller array is untouched, byte for byte');
  assert.notEqual(withNudge, typed, 'and the list handed to the engine is a different object');
  assert.equal(withNudge.length, 2, 'the typed turn plus one');
  assert.equal(withNudge[0], typed[0], 'the typed message is handed over by reference, unedited');
  assert.equal(withNudge[1].content, ai.THINKING_CAP_NUDGE);
  assert.equal(withNudge[1].internal, true,
    'marked internal, which is what keeps it out of the feed, the store and the export');
  assert.equal(ai.withThinkingCapNudge().length, 1, 'and it still builds from nothing');
});

test('the cap does not touch a hosted key, and the transcript keeps no trace of it', () => {
  const src = fs.readFileSync('waffle-ai.js', 'utf8');
  const branch = src.slice(src.indexOf("if (step.kind === 'byok') {"));
  const call = branch.slice(0, branch.indexOf('});') + 3);
  assert.match(call, /messages: msgList,/, 'a key of your own is handed exactly what was typed');
  assert.doesNotMatch(call, /messages: promptMessages/,
    'and the capped copy is never what that call is handed');
  assert.match(src, /const capped = step\.kind !== 'byok'/, 'the retry skips those steps outright');
  assert.doesNotMatch(src, /msgList\.push\(/, 'nothing is ever appended to the typed list');
});

test('the recommended table lives in one module and the picker reads it', () => {
  const browser = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  assert.ok(ai.RECOMMENDED_MODELS.length >= 8, 'the list is in the module that owns the model table');
  assert.match(browser, /export function recommendedModels\(/, 'and is read through one function');
  const imported = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(imported, /from '\.\/waffle-recommended\.js'/,
    'the panel asks the recommended module rather than duplicating it');
  const style = fs.readFileSync('style.css', 'utf8');
  for (const cls of ['.waffle-reco', '.waffle-reco-row', '.waffle-model-warnings', '.waffle-reco-foot']) {
    assert.ok(style.includes(cls), `${cls} is rendered and has no rule`);
  }
});
