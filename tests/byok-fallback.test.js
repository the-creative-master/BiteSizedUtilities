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
  byokSelectModel, byokFetchModels, byokIdFor
} = await import('../waffle-ai.js');
const { BYOK_LS_KEY, BYOK_PROVIDERS, BYOK_MAX_TOKENS, loadByok } = await import('../waffle-byok.js');
const {
  getSelectedTextModel, TEXT_MODELS, defaultReplyTokens, setAiSamplingField, resetAiSampling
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

  // An image turn does not go to a text endpoint, and a provider that could see a
  // photo would still be shown none, so the attempt is not built for one at all.
  const skip = aiSrc.slice(aiSrc.lastIndexOf('const byokSelection', pushedAt), pushedAt);
  assert.match(skip, /hasImages \? null :/, 'and a turn carrying an image does not offer one');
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
  const use = aiSrc.slice(at, at + 2200);   // the comment above the call is longer than it looks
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
