/**
 * A key of your own is not this device, so it does not get this device's prompt budget.
 *
 * `aiSpeedProfile()` measures the tablet — its WASM budget, its RAM, whether it is a
 * platform known to be tight — and answers how many characters of a paste a model
 * running *here* could carry: 1,600 on a tight device, 3,200 otherwise. Both CodeHub
 * and the English writing helpers cut the visitor's text down to that before handing
 * it over.
 *
 * That clipping happens in the caller, which is why the chain could not catch it. A
 * turn answered by a provider already gets its own reply budget inside
 * `streamWaffleChat`, but the question had been truncated two frames earlier, so a
 * key was being sent half a stack trace because a 350M model on a phone with 3 GB of
 * RAM could not have carried the whole one. The provider never saw what was missing.
 *
 * These tests are mostly arithmetic and source-reading rather than a driven turn,
 * because driving one means running the runtime ladder, which in Node fails at
 * whichever of a GPU, a WASM runtime or a local server comes first and reports that
 * instead. What has to hold is that the budget is bigger than any device tier, that
 * both callers read it, and that the clip really does keep more of the paste.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { BYOK_MAX_PROMPT_CHARS, BYOK_MAX_TOKENS } = await import('../waffle-byok.js');
const { aiSpeedProfile, clipToCharBudget, estimateTokens } = await import('../waffle-browser-ai.js');

const codeSrc = fs.readFileSync('tools-code.js', 'utf8');
const englishSrc = fs.readFileSync('tools-english.js', 'utf8');

/** The device tiers that exist: no diagnostics at all, a tight device, a roomy one. */
const TIERS = [
  ['no diagnostics', aiSpeedProfile(null)],
  ['a tight device', aiSpeedProfile({ wasmBudgetBytes: 512 * 1024 * 1024, deviceMemoryGB: 3, memoryTightPlatform: false })],
  ['a device short on RAM', aiSpeedProfile({ wasmBudgetBytes: 4096 * 1024 * 1024, deviceMemoryGB: 2 })],
  ['a platform known to be tight', aiSpeedProfile({ memoryTightPlatform: true })],
  ['a roomy device', aiSpeedProfile({ wasmBudgetBytes: 4096 * 1024 * 1024, deviceMemoryGB: 16 })]
];

test('the device tiers really do disagree, or the comparison below proves nothing', () => {
  const budgets = new Set(TIERS.map(([, p]) => p.promptChars));
  assert.ok(budgets.size >= 2, `at least two distinct prompt budgets exist (${[...budgets].join(', ')})`);
  assert.equal(aiSpeedProfile({ memoryTightPlatform: true }).promptChars, 1600, 'and the tight one is the 1,600 characters this was written about');
});

test('a key gets a wider read than any device could offer', () => {
  for (const [name, profile] of TIERS) {
    assert.ok(BYOK_MAX_PROMPT_CHARS > profile.promptChars,
      `${name}: ${BYOK_MAX_PROMPT_CHARS} characters rather than ${profile.promptChars}`);
  }
  // Narrowing here would be the bug wearing a different hat: a key budget smaller
  // than a device budget would cut a provider's question shorter than a tablet's.
  assert.ok(BYOK_MAX_PROMPT_CHARS >= 20000, 'and it is not a token gesture');
});

test('the budget fits the window a key is assumed to be pointed at', () => {
  // Derived, not picked. The kitchen's own estimate is 3.5 characters per token,
  // deliberately conservative.
  //
  // The window moved from 8,000 to 16,000 when 1.4.8.5 raised BYOK_MAX_TOKENS, and the reason
  // it is the ceiling that moved rather than the assumption being quietly stretched is written
  // in waffle-byok.js: 8,000 was chosen to share a number with the free hosted model, which is
  // not what a pasted key is. Every preset this kitchen ships is 16k-class or larger, and the
  // reply ceiling is a ceiling and not a default — nothing sends 8,192 unless somebody asks.
  const tokens = estimateTokens('x'.repeat(BYOK_MAX_PROMPT_CHARS));
  const reply = BYOK_MAX_TOKENS;
  assert.ok(BYOK_MAX_TOKENS > 1400, 'a visitor paying for their own key is not held to the free tier');
  assert.ok(tokens + reply < 16000,
    `${tokens} tokens of prompt plus ${reply} of reply fits a 16k window, with room for the system prompt`);
  const hosted = Number(/Number\(body\.maxTokens\) \|\| 520, 16\), (\d+)\)/.exec(fs.readFileSync('waffle-ai-server.js', 'utf8'))[1]);
  assert.ok(hosted < BYOK_MAX_TOKENS,
    `and the shared hosted model keeps a lower ceiling (${hosted} against ${BYOK_MAX_TOKENS}), because its queue is everybody's`);
});

test('the clip really does keep more of the paste', () => {
  // `clipToCharBudget` keeps 70% of the budget from the head and the remainder from
  // the tail, with a marker between, so what a tight budget loses is the *middle* of
  // the file. Which is not a corner: the middle of a file is where the bug is
  // whenever the bug is not on the first screen or the last.
  const filler = 'const padding = 0;\n'.repeat(100);
  const MARKER = 'function theActualBug() { return null.foo; }\n';
  const paste = filler + MARKER + filler;
  const tightBudget = aiSpeedProfile({ memoryTightPlatform: true }).promptChars;
  assert.ok(paste.length > tightBudget && paste.length < BYOK_MAX_PROMPT_CHARS,
    `the paste is ${paste.length} characters, between the ${tightBudget} device budget and the ${BYOK_MAX_PROMPT_CHARS} key one`);

  const tight = clipToCharBudget(paste, tightBudget);
  const keyed = clipToCharBudget(paste, BYOK_MAX_PROMPT_CHARS);
  assert.ok(!tight.includes('theActualBug'), 'the tight device budget drops the middle of the file, and the bug with it');
  assert.match(tight, /trimmed to fit the model/, 'and says so — the note was never the problem, the trimming was');
  assert.equal(keyed, paste, 'while the key budget sends the whole paste, because no provider context needed it cut');
});

test('both callers read the key budget, and neither clips by device while a key answers', () => {
  assert.match(codeSrc, /const keyAnswering = byokSnapshot\(\)\.selected;/, 'CodeHub asks what is answering');
  assert.match(codeSrc, /const promptChars = keyAnswering \? BYOK_MAX_PROMPT_CHARS : profile\.promptChars;/,
    'and sizes the paste by that answer');
  assert.ok(!/clipToCharBudget\(source, profile\.promptChars\)/.test(codeSrc),
    'no clip in CodeHub still reads the device budget directly');

  assert.match(englishSrc, /const answering = byokSnapshot\(\)\.selected;/, 'the English tools ask too');
  assert.match(englishSrc, /clipToCharBudget\(asked, answering \? BYOK_MAX_PROMPT_CHARS : profile\.promptChars\)/,
    'and size the paste the same way');
  assert.ok(!/clipToCharBudget\(asked, profile\.promptChars\)/.test(englishSrc),
    'and neither of them is left on the device number');

  // Read at the turn rather than when the panel is built: a runner outlives the panel
  // it was mounted in, and a key can be saved or removed in between.
  assert.ok(englishSrc.indexOf('const answering = byokSnapshot().selected;') > englishSrc.indexOf('function createRunner(form)'),
    'the English one is read inside the runner, not hoisted to mount time');
});

test('CodeHub says out loud which model is about to answer, key or built-in', () => {
  assert.match(codeSrc, /const aiSource = gEl\('span', \{ class: 'codehub-ai-source', hidden: true \}, ''\);/,
    'there is a line in the panel for it, and it starts empty');
  // 1.4.10 widens this from key-only to whichever model answers: the line
  // that used to hide without a key now names the pinned coder too, and
  // follows the ladder live while the ask runs. It still starts blank at
  // mount -- the apology suite pins that -- drawn from the first ask on.
  assert.match(codeSrc, /const diagModelName = keyAnswering/,
    'it decides the name at the turn, key or built-in');
  assert.match(codeSrc, /TEXT_MODELS\.find\(m => m\.id === codeDiagnosticModelId\(profile\)\)\?\.label/,
    'and without a key it names the pinned coder this device settled on');
  assert.match(codeSrc, /aiSource\.hidden = false;/,
    'and the line is drawn for every run, not only for a key');

  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /\.codehub-ai-source\s*\{[^}]*margin-left:\s*auto;/, 'it is styled to sit at the end of the header');
});
