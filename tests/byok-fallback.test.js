/**
 * Bring your own key, through the kitchen.
 *
 * tests/waffle-byok.test.js covers the module: the URL rules, the two wires, the
 * stream reader. This file covers the seam — the five functions the settings panel
 * calls, and the one claim the whole feature rests on, which is that a key of your
 * own goes at the FRONT of the fallback chain rather than replacing it.
 *
 * The chain claim is a source pin rather than a driven run, for the same reason
 * tests/waffle-persona.test.js pins `sendMessage`: getting a full stream to start
 * means probing a llama.cpp server, opening IndexedDB and measuring a GPU, and what
 * could break here is a name out of scope or a key left in an object that gets
 * logged — both of which a pin catches and neither of which a slow integration run
 * catches better.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en" data-backup="1"><body></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/backup.html',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });

/** Every request this file allows, with the answer the test put there. */
let fetchPlan = [];
const fetchCalls = [];
globalThis.fetch = async (url, init) => {
  fetchCalls.push({ url: String(url), init });
  const next = fetchPlan.shift();
  if (next) return next;
  return { ok: false, status: 501, json: async () => ({}), text: async () => '', headers: new Map() };
};
globalThis.alert = () => {};
globalThis.confirm = () => true;

const {
  byokSnapshot, byokIsSelected, byokSaveEntry, byokRemoveEntry,
  byokSelectModel, byokFetchModels, byokIdFor, streamWaffleChat
} = await import('../waffle-ai.js');
const { BYOK_LS_KEY, BYOK_PROVIDERS, BYOK_MAX_TOKENS, loadByok } = await import('../waffle-byok.js');
const {
  getSelectedTextModel, TEXT_MODELS, defaultReplyTokens, setAiSamplingField, resetAiSampling,
  estimateWasmBudgetBytes
} = await import('../waffle-browser-ai.js');

const KEY = 'sk-proj-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
const OTHER = 'gsk_' + 'C'.repeat(30);

/** Wipe the kitchen's own state so each test starts from no key at all. */
function reset() {
  window.localStorage.removeItem(BYOK_LS_KEY);
  fetchPlan = [];
  fetchCalls.length = 0;
}
const okJson = doc => ({ ok: true, status: 200, json: async () => doc, text: async () => '' });

/* ------------------------------ the snapshot ------------------------------ */

test('the snapshot names every provider and hands back no key', () => {
  reset();
  const empty = byokSnapshot();
  assert.equal(empty.providers.length, BYOK_PROVIDERS.length, 'the picker gets the whole table');
  assert.deepEqual(empty.entries, [], 'with nothing saved there are no rows');
  assert.equal(empty.selected, null, 'and nothing is answering on a key');
  assert.equal(empty.selectedModel, '');
  // Named, because the panel has to say what happens when a key stops working, and
  // "the models on this device answer" is only true of a model somebody can name.
  const fallback = TEXT_MODELS.find(m => m.id === getSelectedTextModel());
  assert.equal(empty.fallbackLabel, fallback ? fallback.label : getSelectedTextModel(),
    'and it can name the model that takes over');

  assert.equal(byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY, nickname: 'Work' }).ok, true);
  const withOne = byokSnapshot();
  assert.equal(withOne.entries.length, 1);
  const row = withOne.entries[0];
  assert.equal(row.providerId, 'openai');
  assert.equal(row.label, 'OpenAI', 'labelled from the table, not from the stored id');
  assert.equal(row.nickname, 'Work');
  assert.equal(row.hasKey, true);
  assert.equal(row.usable, true);
  assert.match(row.apiKeyMasked, /^sk-p.+6789$/, 'with the key masked the way the module masks it');
  assert.equal(JSON.stringify(withOne).includes(KEY), false,
    'and the whole snapshot is free of the key — it is rendered into innerHTML and held in memory');
});

/* -------------------------------- saving --------------------------------- */

test('a key is refused for the reasons a form has to show next to a field', () => {
  reset();
  const cases = [
    [{ providerId: '', apiKey: KEY }, 'providerId'],
    [{ providerId: 'not-a-thing', apiKey: KEY }, 'providerId'],
    [{ providerId: 'openai', baseUrl: 'http://api.openai.com/v1', apiKey: KEY }, 'baseUrl'],
    [{ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'your-key-here' }, 'apiKey'],
    [{ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: '' }, 'apiKey'],
    [{ providerId: 'custom', baseUrl: 'nope', apiKey: KEY }, 'baseUrl']
  ];
  for (const [draft, field] of cases) {
    const out = byokSaveEntry(draft);
    assert.equal(out.ok, false, `${JSON.stringify(draft).slice(0, 60)} is refused`);
    assert.equal(out.field, field, 'and the refusal says which field it belongs to');
    assert.match(out.reason, /^[A-Z].*[.?]$/, 'in a sentence a person can act on');
    assert.ok(out.reason.length > 12, 'long enough to be one');
  }
  assert.deepEqual(byokSnapshot().entries, [], 'and nothing was written for any of them');
});

test('saving a key returns a masked one and never the plain text', () => {
  reset();
  const out = byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1/', apiKey: `  ${KEY} `, nickname: 'Mine' });
  assert.equal(out.ok, true);
  assert.equal(out.providerId, 'openai');
  assert.equal(out.apiKeyMasked.includes(KEY.slice(4, -4)), false, 'the caller never receives the key back');
  assert.equal(JSON.stringify(out).includes(KEY), false, 'not anywhere in the result');
  const stored = loadByok().entries[0];
  assert.equal(stored.apiKey, KEY, 'while storage holds it, trimmed, because it has to be sent later');
  assert.equal(stored.baseUrl, 'https://api.openai.com/v1', 'and the endpoint was normalised on the way in');
});

test('editing a provider without retyping the key keeps the key', () => {
  reset();
  byokSaveEntry({ providerId: 'groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: OTHER });
  // Making somebody paste a secret again to change a nickname is how keys end up in
  // clipboards, in a password manager twice, and in screenshots.
  const out = byokSaveEntry({ providerId: 'groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: '', nickname: 'Renamed' });
  assert.equal(out.ok, true);
  assert.equal(loadByok().entries[0].apiKey, OTHER, 'the saved key survived a blank field');
  assert.equal(loadByok().entries[0].nickname, 'Renamed');
  assert.equal(byokSnapshot().entries.length, 1, 'and it is still one entry, not a second one');
});

test('an edit keeps a model list that was already fetched', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  fetchPlan = [okJson({ data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-4o' }] })];
  return (async () => {
    const listed = await byokFetchModels('openai');
    assert.equal(listed.ok, true);
    assert.deepEqual(listed.models, ['gpt-4o-mini', 'gpt-4o']);
    // Changing the nickname must not empty the picker and make somebody ask the
    // provider for the same list again.
    byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: '', nickname: 'Renamed' });
    const row = byokSnapshot().entries[0];
    assert.deepEqual(row.models, ['gpt-4o-mini', 'gpt-4o'], 'the list is still there');
    assert.ok(row.modelsFetchedAt > 0, 'and so is when it arrived');
  })();
});

/* ------------------------------- choosing -------------------------------- */

test('a model cannot be chosen unless its provider has a working key here', () => {
  reset();
  const refused = byokSelectModel(byokIdFor('openai', 'gpt-4o-mini'));
  assert.equal(refused.ok, false, 'no key saved, so nothing to send it to');
  assert.match(refused.reason, /working key/, 'and that is what the refusal says');
  assert.equal(byokSnapshot().selectedModel, '', 'so the selection did not move');
  assert.equal(byokIsSelected(), false);

  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  const chosen = byokSelectModel(byokIdFor('openai', 'gpt-4o-mini'));
  assert.equal(chosen.ok, true);
  assert.equal(chosen.selectedModel, 'byok:openai:gpt-4o-mini');
  assert.equal(byokIsSelected(), true, 'and from here the kitchen is answering on your key');
  assert.equal(byokSnapshot().selected.label, 'OpenAI · gpt-4o-mini');

  assert.equal(byokSelectModel(byokIdFor('groq', 'llama-3.3-70b')).ok, false,
    'a second provider with no key still cannot be picked');
  assert.equal(byokSnapshot().selectedModel, 'byok:openai:gpt-4o-mini', 'and a refusal leaves the choice alone');

  const off = byokSelectModel('');
  assert.equal(off.ok, true);
  assert.equal(byokIsSelected(), false, 'choosing nothing hands the kitchen back to its own models');
  assert.equal(loadByok().entries.length, 1, 'without deleting the key, which stays saved');
});

test('a model name typed in by hand is accepted for a provider with a key', () => {
  reset();
  byokSaveEntry({ providerId: 'ollama', baseUrl: 'http://localhost:11434/v1', apiKey: 'ollama-does-not-check-keys-00' });
  // Hand-typing is the fallback for a provider whose /models is behind a login or
  // simply absent, and a local server is the commonest case of both.
  const out = byokSelectModel(byokIdFor('ollama', 'llama3.1:70b-instruct'));
  assert.equal(out.ok, true);
  assert.equal(byokSnapshot().selected.model, 'llama3.1:70b-instruct',
    'with the colons in the tag intact');
});

/* -------------------------------- removing -------------------------------- */

test('removing a provider that was answering hands the kitchen back', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'gpt-4o-mini'));
  assert.equal(byokIsSelected(), true);

  const out = byokRemoveEntry('openai');
  assert.equal(out.ok, true);
  assert.equal(out.selectedModel, '', 'the selection went with the key');
  assert.equal(byokIsSelected(), false, 'so the next message is answered on this device');
  assert.deepEqual(byokSnapshot().entries, []);
  assert.equal(window.localStorage.getItem(BYOK_LS_KEY).includes(KEY), false,
    'and the key is gone from storage rather than left behind under a different name');

  assert.equal(byokRemoveEntry('nothing-there').ok, true, 'removing a provider that is not there is not an error');
});

/* ------------------------------ asking a provider --------------------------- */

test('fetching a model list asks the endpoint that was saved, with the key that was saved', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  fetchPlan = [okJson({ data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-4o' }, { id: 'o3-mini' }] })];
  return (async () => {
    const out = await byokFetchModels('openai');
    assert.equal(out.ok, true);
    assert.deepEqual(out.models, ['gpt-4o-mini', 'gpt-4o', 'o3-mini']);
    assert.equal(out.kept, true, 'and the list was written down');
    assert.equal(fetchCalls[0].url, 'https://api.openai.com/v1/models', 'one request, to {base}/models');
    assert.equal(fetchCalls[0].init.headers.Authorization, `Bearer ${KEY}`, 'authorised with the saved key');
    assert.deepEqual(byokSnapshot().entries[0].models, ['gpt-4o-mini', 'gpt-4o', 'o3-mini'],
      'so the picker has something to offer without a name being hardcoded anywhere');
  })();
});

test('a model list cannot be fetched for a provider with no usable key', () => {
  reset();
  return (async () => {
    const out = await byokFetchModels('openai');
    assert.equal(out.ok, false);
    assert.match(out.reason, /Save a key/, 'and the reason is the thing to do first');
    assert.equal(fetchCalls.length, 0, 'with no request sent at all');
  })();
});

test('a refused model list comes back scrubbed, with the hint that goes with it', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  fetchPlan = [{
    ok: false, status: 401,
    text: async () => JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}.` } }),
    json: async () => ({})
  }];
  return (async () => {
    const out = await byokFetchModels('openai');
    assert.equal(out.ok, false);
    assert.equal(out.reason.includes(KEY), false, 'the key the provider echoed back does not come here');
    assert.match(out.reason, /401/, 'but the status does');
    assert.ok(out.hint && out.hint.length > 20, 'and the hint that goes with a 401 comes with it');
    assert.match(out.hint, /dashboard/, 'pointing at the place the key can be checked');
    assert.deepEqual(byokSnapshot().entries[0].models, [], 'and nothing was written to the picker');
  })();
});

test('a provider that answers with an unreachable host is called a network failure', () => {
  reset();
  byokSaveEntry({ providerId: 'ollama', baseUrl: 'http://localhost:11434/v1', apiKey: 'ollama-does-not-check-keys-00' });
  fetchPlan = [Promise.reject(new TypeError('Failed to fetch'))];
  return (async () => {
    const out = await byokFetchModels('ollama');
    assert.equal(out.ok, false);
    assert.match(out.reason, /Failed to fetch/i);
    assert.match(out.hint, /local server needs to be running/,
      'which for a local provider means the server, not the network');
  })();
});

/* -------------------------------- the chain -------------------------------- */

const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');

test('a key of your own goes at the front of the existing chain, not in place of it', () => {
  // This is the whole design decision, and it is the difference between "a dead key
  // costs you the bigger answer" and "a dead key costs you the feature".
  const pushedAt = aiSrc.indexOf("attempts.unshift({\n      kind: 'byok'");
  assert.ok(pushedAt > -1, 'the BYOK attempt is unshifted, so it is first');
  const loggedAt = aiSrc.indexOf("telLog('ai', 'fallback chain'");
  const loopAt = aiSrc.indexOf('for (let i = 0; i < attempts.length');
  assert.ok(pushedAt < loggedAt, 'and it is in the chain before the chain is written to the log');
  assert.ok(pushedAt < loopAt, 'and before the loop that runs it');

  const browserChain = aiSrc.indexOf('const pushBrowserChain = (opts = {}) => {');
  assert.ok(browserChain > -1, 'the browser chain is still there');
  for (const name of ['const pushServer = (', 'const pushChromiumSafetyNet = (', 'const pushWllama = (']) {
    assert.ok(aiSrc.includes(name), `${name.trim()} is still part of the fallback`);
  }
  // And the chain is still built the same way around them: a BYOK attempt is one
  // more entry in the array the loop already runs, not a branch that skips it.
  assert.ok(aiSrc.includes('pushBrowserChain();'), 'the browser chain is still pushed');
  assert.ok(aiSrc.includes('pushChromiumSafetyNet();'), 'and so is the safety net behind it');

  // An image turn offers the key as well, and the photo goes with the request. Both
  // halves, because there are two ways a key can join the chain: one the visitor chose,
  // and one an agent's turn is routed to. A gate on either half leaves the turn on this
  // device, where the only way to look at a photo is to download a vision model — which
  // is what six releases of `hasImages ? null :` cost every visitor on every photo.
  const gate = aiSrc.slice(aiSrc.lastIndexOf('const selectedKey', pushedAt), pushedAt);
  assert.match(gate, /const selectedKey = resolveByokSelection\(byokConfig\);/,
    'a turn carrying an image still offers the key you chose');
  assert.match(gate, /preferKey \? resolveByokSelection\(byokConfig, preferKey\) : null/,
    'and still offers one an agent routed it to');
  // Not in the slice above, which stops where the unshift begins: the flag is inside it.
  assert.match(aiSrc.slice(pushedAt, pushedAt + 700), /vision: hasImages/,
    'the attempt records that it is carrying a photo, which is what the request is given');
  assert.doesNotMatch(gate, /hasImages \?/,
    'and whether the key is in the chain is no longer decided by the turn having a photo in it');
});

test('the attempt that gets logged holds no key', () => {
  // The attempt object is written to telemetry, rendered into the failure list and
  // handed to a report callback. Any one of those is one refactor away from holding
  // a secret if the key is in it.
  const start = aiSrc.indexOf("attempts.unshift({\n      kind: 'byok'");
  const block = aiSrc.slice(start, aiSrc.indexOf('});', start));
  assert.doesNotMatch(block, /apiKey/, 'no key field');
  assert.doesNotMatch(block, /entry\./, 'and nothing read off the stored entry');
  assert.match(block, /label/, 'it carries what to call itself');
  assert.match(block, /wire/, 'and which of the two wire formats to speak');

  // Read at the moment of use, from storage, so a key removed in another tab
  // between building the chain and running it is not sent.
  const use = aiSrc.slice(aiSrc.indexOf("if (step.kind === 'byok') {"));
  assert.match(use.slice(0, 900), /resolveByokSelection\(loadByok\(\), step\.id\)/,
    'the key is looked up again when the attempt runs');
  assert.match(use.slice(0, 900), /no longer saved in this browser/,
    'and a key that is gone by then is an error, not a request with nothing in it');
});

test('a BYOK failure is scrubbed before it reaches a log or a screen', () => {
  // A provider's own error body is the one message this kitchen prints verbatim that
  // it does not write, and echoing the Authorization header in a 401 is something
  // real providers do.
  const fail = aiSrc.slice(aiSrc.indexOf("} catch (err) {\n      if (err.name === 'AbortError'"));
  const body = fail.slice(0, fail.indexOf('failures.push(') + 400);
  assert.match(body, /redactSecrets\(said, heldKeys\(loadByok\(\)\)\)/,
    'the message is scrubbed against every key held here');
  assert.match(body, /error: safe\.slice/, 'so the telemetry line holds the scrubbed text');
  assert.match(body, /message: `\$\{safe\.slice/, 'and so does the failure shown on screen');
  assert.match(body, /classifyByokFailure\(safe\)\.hint/, 'with the hint attached');
  assert.doesNotMatch(body, /error: String\(err/, 'and the unscrubbed string is not what gets logged');
});

test('a BYOK answer is not reported as a fallback that swapped models', () => {
  // `swapped` puts "this reply came from something else" above the answer. For a key
  // you are paying for, that would be a warning about the thing you asked for.
  const report = aiSrc.slice(aiSrc.indexOf('const report = (step, engine, text) =>'));
  const head = report.slice(0, 1600);
  assert.match(head, /step\.kind === 'byok' \? false : answeredBy !== cfg\.id/,
    'swapped is false for a BYOK step');
  assert.match(head, /'your key'/, 'and the device is named as your key rather than as a GPU');
  assert.match(head, /requested: step\.kind === 'byok' \? step\.label/,
    'with the requested model named as the one that answered');
});

test('a BYOK turn gets the persona, because a provider has never heard of this kitchen', () => {
  const send = aiSrc.slice(aiSrc.indexOf('async function sendMessage(rawText) {'));
  const gate = send.slice(send.indexOf('const speakingAs = promptAgent();'), send.indexOf('buildWaffleSystemPrompt({'));
  assert.match(gate, /byokIsSelected\(\)/, 'the gate includes a provider of your own');
  assert.match(gate, /effectiveSystemPrompt = goesSomewhereElse/,
    'so the prompt is built rather than left undefined');
});

test('a BYOK turn is allowed a longer answer than a local one', () => {
  // A turn on this device asks for 520 tokens, or 320 when the context is tight,
  // because a 350M model on a CPU-only tablet has a device budget and a reader's
  // patience. A model on somebody else's hardware has neither constraint, and
  // telling a 70B to stop at 520 because a 350M needed that leaves the answer short
  // for no reason at all.
  const at = aiSrc.indexOf("if (step.kind === 'byok') {");
  // The call, not a fixed number of characters after it: the comment above the fields is longer
  // than it looks, and 1.4.9 added two lines to it. A window that ends mid-object reads as a
  // missing field to whoever has to work out why the test went red.
  const use = aiSrc.slice(at, aiSrc.indexOf('});', at) + 3);
  assert.ok(use.length > 400, `and the window covers a real call (${use.length} chars)`);
  assert.match(use, /maxTokens: defaultReplyTokens\(BYOK_MAX_TOKENS\)/,
    'the default is raised through the same helper every local engine uses');
  assert.doesNotMatch(use, /Math\.max\(maxTokens, BYOK_MAX_TOKENS\)/,
    'and not by taking a maximum, which would override a budget somebody chose');
  assert.match(use, /temperature,/, 'the temperature the visitor chose is still theirs');
  assert.match(use, /signal,/, 'so stopping the answer still stops it');
  assert.match(use, /onToken: beatToken/, 'and the token beats still feed the stall watchdog');
});

test('the reply-token budget in Settings reaches a key of your own too', () => {
  // The budget is applied *inside* each local engine, by a call to
  // defaultReplyTokens. A path that does not make that call is a path where the
  // control does nothing at all — and the slider would have been dead on exactly
  // the path where a longer answer costs the visitor least.
  resetAiSampling();
  assert.equal(defaultReplyTokens(BYOK_MAX_TOKENS), BYOK_MAX_TOKENS,
    'untouched, a remote model gets the longer default');
  assert.ok(BYOK_MAX_TOKENS > 520, 'which is longer than the 520 a local turn asks for');

  setAiSamplingField('replyTokens', 200);
  assert.equal(defaultReplyTokens(BYOK_MAX_TOKENS), 200,
    'and a person who moved it to 200 gets 200, not 1400');
  setAiSamplingField('replyTokens', 1024);
  assert.equal(defaultReplyTokens(BYOK_MAX_TOKENS), 1024, 'or to the top of the slider, and gets that');
  resetAiSampling();
});

/* ------------------------- what the screen says, and when ------------------------- *
 *
 * Everything above this line asks what the kitchen does. These ask what it says while
 * doing it, because a status line is a claim about the present moment and a wrong one
 * is read as a wrong decision: "Qwen 2.5 0.5B is ~320 MB but this device can only hold
 * ~250 MB — trying a smaller quant…" is a true sentence about a model that is not being
 * loaded, shown to somebody whose key was about to answer without downloading anything.
 *
 * Driven rather than pinned. `fetch` is already stubbed in this file, which is all a
 * BYOK attempt needs, so the real chain runs here and the statuses are collected in the
 * order they arrive. A source pin could only have said that the two statements appear
 * in a certain order in the file, which is not the same claim as what a visitor reads.
 */

/** An OpenAI-shaped answer, as a stream, because that is the only shape it arrives in. */
const sseAnswer = text => ({
  ok: true,
  status: 200,
  headers: new Map([['content-type', 'text/event-stream']]),
  body: {
    getReader: () => {
      const chunks = [new TextEncoder().encode(
        `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`)];
      let i = 0;
      return { read: async () => (i < chunks.length ? { value: chunks[i++], done: false } : { value: undefined, done: true }) };
    }
  }
});

/** Runs one real turn and collects every status line in the order it was said. */
async function driveTurn(modelId) {
  const said = [];
  let threw = null;
  try {
    await streamWaffleChat({
      modelId,
      messages: [{ role: 'user', content: 'hi' }],
      onStatus: p => said.push(String(p.detail || p.state)),
      onToken: () => {}
    });
  } catch (err) {
    threw = String(err?.message || err);
  }
  return { said, threw };
}

// The heaviest model on the menu, and a check that it really is too big for this
// environment rather than assuming it: without that, the first test below would pass
// for the wrong reason, because a note about weights that fit is never said at all.
const HEAVIEST = TEXT_MODELS.reduce((a, b) => (Number(b.ggufMB) > Number(a.ggufMB) ? b : a));
const BUDGET_MIB = Math.round(estimateWasmBudgetBytes({
  hasWebGPU: false, gpuHoldsWeights: false, deviceMemoryGB: null, memoryTightPlatform: false
}) / 1024 ** 2);

test('a key that answers is what the screen says first, not a model on this device', async () => {
  assert.ok(Number(HEAVIEST.ggufMB) > BUDGET_MIB,
    `${HEAVIEST.id} at ${HEAVIEST.ggufMB} MB really is too big for the ${BUDGET_MIB} MiB this environment can hold, so the note would fire if it were still said up front`);
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'my-typed-model'));
  fetchPlan.push(sseAnswer('answered by the key'));

  const { said, threw } = await driveTurn(HEAVIEST.id);
  assert.equal(threw, null, `the key answered: ${threw}`);
  assert.match(said[0], /Asking /, 'the first thing said is that a question is being asked');
  assert.match(said[0], /your key/, 'and that it is being asked of the key');
  assert.match(said[0], /my-typed-model/, 'naming the model that was typed, not the one in the picker');
  for (const line of said) {
    assert.ok(!/MB but this device can only hold/.test(line),
      `nothing on screen described a download that was not happening: ${line}`);
    assert.ok(!line.includes(HEAVIEST.label),
      `and the model that was not asked is not named: ${line}`);
  }
});

test('the weights note still arrives, at the moment the chain needs it', async () => {
  // The fix above moved a sentence rather than deleting it. If it had been deleted,
  // a visitor whose key is out of credit would watch a local model load with no
  // explanation of why it is slow and why it is a smaller one than they picked.
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'my-typed-model'));
  fetchPlan.length = 0;   // every request fails, so the key fails and the chain walks

  const { said, threw } = await driveTurn(HEAVIEST.id);
  assert.ok(threw, 'with no engine able to answer, the turn says so rather than returning nothing');
  const note = said.findIndex(l => /MB but this device can only hold/.test(l));
  assert.ok(note > -1, `the explanation is still there: ${JSON.stringify(said)}`);
  const switched = said.findIndex(l => l.startsWith('Switching to'));
  assert.ok(switched > -1, 'the chain did fall through to a model on this device');
  assert.ok(note > switched,
    `and the note is said when that model is reached (line ${note}), not before the switch (line ${switched})`);
  assert.ok(said.findIndex(l => /Asking .*your key/.test(l)) < note,
    'the key was still asked first, which is the order the chain is built in');
});

test('a model typed by hand is saved onto the key it belongs to', () => {
  reset();
  byokSaveEntry({ providerId: 'llamacpp', baseUrl: 'http://localhost:8080/v1', apiKey: 'llama-server-does-not-check-0' });
  assert.deepEqual(byokSnapshot().entries[0].models, [], 'no list, because the endpoint was never asked');

  const out = byokSelectModel(byokIdFor('llamacpp', 'my-local-model:q8'));
  assert.equal(out.ok, true);
  assert.equal(out.onKey, true, 'and the caller is told the name is on the key now');
  assert.deepEqual(byokSnapshot().entries[0].models, ['my-local-model:q8'],
    'the name is in the key\u2019s own list, which is what the picker draws chips from');
  assert.equal(byokSnapshot().selected.model, 'my-local-model:q8', 'and it is still what answers');
  assert.equal(loadByok().entries[0].apiKey.length > 0, true, 'saving the name did not touch the key');
});

test('picking a model from a fetched list changes nothing about the list', () => {
  // The other direction, so the fix is not "always prepend": a name that is already
  // on the list must not be duplicated by choosing it.
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY, models: ['gpt-4o-mini', 'gpt-4o'] });
  const out = byokSelectModel(byokIdFor('openai', 'gpt-4o'));
  assert.equal(out.ok, true);
  assert.equal(out.onKey, true, 'it is on the key, which is what was asked');
  assert.deepEqual(byokSnapshot().entries[0].models, ['gpt-4o-mini', 'gpt-4o'],
    'and the list is not reordered or duplicated by a choice');
});

test('asking a provider what it serves keeps the model that was typed', async () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'my-fine-tune'));
  // Hand-typing exists for exactly the models this answer will not contain.
  fetchPlan.push(okJson({ data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-4o' }] }));
  const out = await byokFetchModels('openai');
  assert.equal(out.ok, true);
  assert.deepEqual(out.models, ['my-fine-tune', 'gpt-4o-mini', 'gpt-4o'],
    'the typed name survives the fetch, and first, because the list is capped');
  assert.equal(byokSnapshot().selected.model, 'my-fine-tune', 'and it is still what answers');
  assert.deepEqual(byokSnapshot().entries[0].models, ['my-fine-tune', 'gpt-4o-mini', 'gpt-4o'],
    'saved that way, not just reported that way');
});

test('turning the key off leaves the list it was added to alone', () => {
  // Choosing the device's models again is not removing a model from a key. Deleting
  // the name here would make the next person who turns the key back on find the
  // model they typed had gone, which reads as the key having been reset.
  reset();
  byokSaveEntry({ providerId: 'llamacpp', baseUrl: 'http://localhost:8080/v1', apiKey: 'llama-server-does-not-check-0' });
  byokSelectModel(byokIdFor('llamacpp', 'my-local-model:q8'));
  byokSelectModel('');
  assert.equal(byokSnapshot().selected, null, 'nothing of yours is answering');
  assert.deepEqual(byokSnapshot().entries[0].models, ['my-local-model:q8'],
    'and the name is still on the key, ready to be picked again');
});
