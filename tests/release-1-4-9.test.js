/**
 * 1.4.9: the pieces that release adds, pinned where they will rot if nobody
 * is watching — K2 Horizon's own reasoning tags, the thinking cap's helpers
 * and its one-nudge wiring, Recommended Models, the two warnings and which
 * one of them a key of your own switches off, the recommend-a-model issue
 * template, and the context window's new starting value.
 *
 * The countdown, the coding-helper pin and the menu's thirteenth row are
 * asserted in their own suites (waffle-countdown, codehub-diagnostic-model,
 * ai-model-menu); this file is what is left when those have said their piece.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  THINK_TAGS, splitReasoning, stripModelScaffolding,
  THINKING_CAP_CHARS, THINKING_NUDGE_TEXT, thinkingCapExceeded, withThinkingNudge
} from '../waffle-persona.js';
import {
  TEXT_MODELS, OFFERED_TEXT_MODEL_IDS,
  RECOMMENDED_TEXT_MODELS, recommendedTextModels,
  AI_OPEN_WEIGHTS_WARNING, AI_HF_RESEARCH_WARNING, aiWarningsFor
} from '../waffle-browser-ai.js';

const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const appSrc = fs.readFileSync('app.js', 'utf8');

const O = t => `<${t}>`;
const C = t => `</${t}>`;

/* ------------------------- K2 Horizon's tags ------------------------- */

test('the tag list carries the ifm family, longest first, because the plain tag is a prefix of the fast ones', () => {
  assert.deepEqual(THINK_TAGS, ['ifm|think_faster', 'ifm|think_fast', 'ifm|think', 'thinking', 'think']);
  const lens = THINK_TAGS.map(t => t.length);
  assert.deepEqual(lens, [...lens].sort((a, b) => b - a), 'descending: a shorter tag listed first would win the tie at the same index');
});

test('splitReasoning reads every ifm spelling, and a fast block is not ended by the plain closer', () => {
  for (const tag of ['ifm|think', 'ifm|think_fast', 'ifm|think_faster']) {
    const parts = splitReasoning(`${O(tag)}plan more${C(tag)}The answer is 4`);
    assert.equal(parts.thought, 'plan more', `${tag}: the thought`);
    assert.equal(parts.said, 'The answer is 4', `${tag}: and the answer after it`);
    assert.equal(parts.open, false, `${tag}: closed`);
  }
  // The trap the ordering exists for: `<ifm|think>` is a prefix of
  // `<ifm|think_fast>`, so reading the fast opener as the plain one searches
  // for the plain closer, never finds it, and swallows the answer as thought.
  const fast = splitReasoning(`${O('ifm|think_fast')}quick${C('ifm|think_fast')}Fast answer`);
  assert.equal(fast.said, 'Fast answer', 'a fast block closes on its own closer and the answer survives');
  // The legacy spellings still read exactly as they did.
  assert.equal(splitReasoning(`${O('think')}a${C('think')}b`).said, 'b');
  assert.equal(splitReasoning(`${O('thinking')}a${C('thinking')}b`).said, 'b');
});

test('the cleaner takes ifm blocks off an answer whole, leaving no stray character behind', () => {
  for (const tag of ['ifm|think', 'ifm|think_fast', 'ifm|think_faster']) {
    assert.equal(stripModelScaffolding(`${O(tag)}plan${C(tag)}The answer is 4`), 'The answer is 4',
      `${tag}: gone entire, no '>' left where the opener was`);
  }
  // Mid-stream, an unclosed ifm block is held back like the legacy ones.
  assert.equal(stripModelScaffolding(`${O('ifm|think')}still thinking`, { streaming: true }), '',
    'an unclosed block being written is not painted as an answer');
  assert.equal(stripModelScaffolding(`${O('think')}a${C('think')}b`), 'b', 'and the legacy pair still cleans');
});

/* --------------------------- the thinking cap --------------------------- */

test('the cap is 4,000 characters, and the nudge is the sentence it was asked to send', () => {
  assert.equal(THINKING_CAP_CHARS, 4000);
  assert.equal(THINKING_NUDGE_TEXT, 'You are thinking for too long, please tell me your answer or response');
  assert.equal(thinkingCapExceeded('x'.repeat(4000)), false, 'a thought the size the store keeps whole is allowed');
  assert.equal(thinkingCapExceeded('x'.repeat(4001)), true, 'and one character past it is not');
  assert.equal(thinkingCapExceeded(''), false);
  assert.equal(thinkingCapExceeded(null), false, 'no thought at all is not over the cap');
  assert.equal(thinkingCapExceeded(undefined), false);
});

test('withThinkingNudge appends one internal user turn and leaves the visitor\u2019s list untouched', () => {
  const mine = [{ role: 'user', content: 'Explain recursion' }, { role: 'assistant', content: 'It calls itself.' }];
  const still = structuredClone(mine);
  const nudged = withThinkingNudge(mine);
  assert.deepEqual(mine, still, 'the input list is copied, not appended to — it is also the transcript source');
  assert.equal(nudged.length, mine.length + 1);
  assert.deepEqual(nudged[nudged.length - 1], { role: 'user', content: THINKING_NUDGE_TEXT });
  assert.deepEqual(nudged.slice(0, -1), mine, 'everything before the nudge is the conversation as typed');
  assert.deepEqual(withThinkingNudge(null), [{ role: 'user', content: THINKING_NUDGE_TEXT }],
    'and no list at all still produces the one turn that matters');
});

test('the cap is wired into the fallback loop: stop the attempt, continue it once, never paint the nudge', () => {
  assert.match(aiSrc, /thinkingCapExceeded\(thought\)/, 'the beat that feeds the fold also checks the cap');
  assert.match(aiSrc, /runStep\(withThinkingNudge\(msgList\), false\)/,
    'the continuation is the same step with the nudged list, cap off');
  assert.match(aiSrc, /let nudged = false;/, 'and a once-only guard beside the cap flag');
  assert.match(aiSrc, /thinkingCapHit && !nudged && !signal\?\.\aborted/,
    'the catch nudges only when the cap — not the visitor\u2019s Stop — ended the run, and only once');
  // Internal means internal: the nudge text exists only in waffle-persona.js,
  // as a message-list entry. It is never rendered as a bubble and the store
  // never sees it, because neither paint path knows the words.
  assert.ok(!aiSrc.includes(THINKING_NUDGE_TEXT), 'waffle-ai.js never spells the nudge out where a bubble could be built from it');
  assert.ok(!fs.readFileSync('waffle-chat-store.js', 'utf8').includes('THINKING_NUDGE'),
    'and the thread store has no door for it');
});

/* ------------------------- Recommended Models ------------------------- */

test('Recommended Models resolves against the table, names the headliners, and offers nothing unverified', () => {
  const rows = recommendedTextModels();
  assert.deepEqual(rows.map(r => r.id), RECOMMENDED_TEXT_MODELS.map(r => r.id), 'in the list\u2019s own order');
  assert.ok(rows.some(r => r.id === 'qwen3-0.6b'), 'Qwen 3 0.6B is on it');
  assert.ok(rows.some(r => r.id === 'k2-horizon-0.9b'), 'and K2 Horizon 0.9B is on it');
  assert.ok(rows.length >= 6, `and it is a list, not a pair (${rows.length} rows)`);
  for (const r of rows) {
    assert.ok(OFFERED_TEXT_MODEL_IDS.includes(r.id), `${r.id} is offered, so picking its row can pick it`);
    assert.ok(r.why.length > 20, `${r.id} says why it earned its place`);
    assert.ok(r.model, `${r.id} resolves to a table row`);
    assert.ok(r.model.evidence, `${r.id} carries evidence (${r.model.evidence}) — the four unverified rows are not recommended`);
  }
  for (const unverified of ['minicpm-2b', 'llama3.2-3b', 'qwen2.5-3b', 'gemma2-2b']) {
    assert.ok(!rows.some(r => r.id === unverified), `${unverified} is offered but not recommended, as its menu comment says`);
  }
  assert.throws(
    () => recommendedTextModels(TEXT_MODELS.filter(m => m.id !== 'k2-horizon-0.9b')),
    /Recommended Models names "k2-horizon-0\.9b", which is not in TEXT_MODELS/,
    'a row naming a model that is not in the table throws, like a menu typo does');
});

test('the picker draws the list, picks through the shipped door, and hides it in image kind', () => {
  assert.match(aiSrc, /id="waffle-ai-recommended"/, 'the section is in the model window');
  assert.match(aiSrc, /function recommendedRowsHtml\(\)/, 'and painted by its own painter');
  assert.match(aiSrc, /data-recommended-pick=/, 'each row is a pickable button');
  assert.match(aiSrc, /clearCustomTextModel\(\);\s*\n\s*setSelectedTextModel\(id\);/,
    'a pick clears a pasted model first, then selects through the same door as every other pick');
  assert.match(aiSrc, /recWrap\.hidden = shopState\.kind !== 'text';/,
    'and the section leaves the screen in image kind rather than picking chat models from a picture search');
});

/* ------------------------------- warnings ------------------------------- */

test('the two warnings say what they were asked to say, and a key of your own takes the first one off', () => {
  assert.match(AI_OPEN_WEIGHTS_WARNING, /open-source models, more prone to making mistakes than standard AI models/,
    'the open-models warning, in the words it was asked for');
  assert.match(AI_HF_RESEARCH_WARNING, /Not every model from Hugging Face is good/,
    'and the research-first warning beside it');
  assert.match(AI_HF_RESEARCH_WARNING, /research first/, 'spelled as it should be read');

  assert.deepEqual(aiWarningsFor(), [AI_OPEN_WEIGHTS_WARNING, AI_HF_RESEARCH_WARNING],
    'local answers get both, open-models first');
  assert.deepEqual(aiWarningsFor({ byok: false }), [AI_OPEN_WEIGHTS_WARNING, AI_HF_RESEARCH_WARNING]);
  assert.deepEqual(aiWarningsFor({ byok: true }), [AI_HF_RESEARCH_WARNING],
    'a key of your own removes the open-models warning — that model is the visitor\u2019s choice, not this kitchen\u2019s');
});

test('both warnings are drawn in Waffle AI, and the header one follows the same BYOK rule', () => {
  assert.match(aiSrc, /id="waffle-ai-model-warnings"/, 'the model window carries them over the search');
  assert.match(aiSrc, /aiWarningsFor\(\{ byok: Boolean\(resolveByokSelection\(loadByok\(\)\)\) \}\)/,
    'painted from the same rule the header reads');
  assert.match(aiSrc, /id="waffle-ai-open-warning"/, 'and the header carries the open-models line');
  assert.match(aiSrc, /openWarn\.hidden = !aiWarningsFor\(/,
    'hidden exactly when aiWarningsFor says it does not apply');
});

/* --------------------------- K2 in the table --------------------------- */

test('K2 Horizon\u2019s entry is the repository that exists, at the sizes read off it, with no ONNX guess in front', () => {
  const k2 = TEXT_MODELS.find(m => m.id === 'k2-horizon-0.9b');
  assert.ok(k2, 'in the table');
  assert.equal(k2.hfGgufRepo, 'IFM/K2-Horizon-0.9B-GGUF');
  assert.equal(k2.hfId, undefined, 'no ONNX repo is named: there is no ONNX build to name, and a guessed one costs a failed attempt on the device');
  assert.equal(k2.sizeSource, 'measured', 'its sizes were read off the repository tree in bytes');
  assert.equal(k2.ggufMB, 847, 'budgeted at the Q6_K ceiling of the range it allows (887,487,872 bytes)');
  assert.ok(!k2.ggufQuants.some(q => q.startsWith('Q3')), 'and no Q3 quant is offered: the repository publishes none to offer');
  assert.equal(k2.evidence, 'repo', 'source read, arch checked — and honestly not run here');
});

/* --------------------- the template and the 8192 --------------------- */

test('there is an issue template for putting a model on the Recommended list, asking for the evidence bar', () => {
  const tpl = fs.readFileSync('.github/ISSUE_TEMPLATE/recommend-a-model.yml', 'utf8');
  assert.match(tpl, /name: Recommend a model/, 'it is a choosable issue form');
  assert.match(tpl, /labels: \["ai-model", "recommended-model"\]/, 'labelled both ways');
  for (const field of ['model_repo', 'why', 'size', 'licence', 'evidence', 'limits']) {
    assert.match(tpl, new RegExp(`id: ${field}\\b`), `and it asks for ${field}`);
  }
  assert.match(tpl, /read off the repository/, 'the size must be read, not estimated');
  assert.match(aiSrc, /template=recommend-a-model\.yml/,
    'and the model window links to it, beside the report button');
});

test('the context window control starts at 8192 since 1.4.9', () => {
  const block = appSrc.match(/const SAMPLING_START = \{([\s\S]*?)\};/);
  assert.ok(block, 'app.js still keeps one starting-value table');
  assert.match(block[1], /^\s*contextTokens:\s*8192\s*,?\s*$/m,
    'the On button fills 8192 — double the 4096 of 1.4.8.5, inside the slider\u2019s own range');
});
