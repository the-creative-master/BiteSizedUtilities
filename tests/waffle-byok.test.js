/**
 * Bring your own key, against the module.
 *
 * This is the one part of the kitchen that sends somebody else's secret over the
 * network, so it gets tested harder than the rest: the URL rules that decide what
 * a browser is allowed to be pointed at, the key rules, the masking, the redaction
 * that keeps a key out of a message a provider wrote, the two wire formats, and the
 * SSE reader — because a stream that splits an event across two network reads is
 * the ordinary case, not an edge case, and a parser that only handles the tidy one
 * loses the last word of an answer.
 *
 * Nothing here reaches a network. `fetchImpl` is injected everywhere, so what is
 * exercised is the request this kitchen builds and the response it makes sense of.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  BYOK_LS_KEY, BYOK_WIRE_OPENAI, BYOK_WIRE_ANTHROPIC, BYOK_PROVIDERS,
  BYOK_MODEL_MAX, BYOK_KEY_MAX, BYOK_MODELS_KEPT,
  byokProvider, checkBaseUrl, checkApiKey, maskApiKey, redactSecrets,
  byokModelId, isByokModelId, parseByokModelId,
  sanitizeByokEntry, entryIsUsable, emptyByokConfig, parseByokConfig,
  loadByok, saveByok, withEntry, withoutEntry, heldKeys, resolveByokSelection,
  readSseData, describeHttpError, listByokModels, streamByokChat, classifyByokFailure
} from '../waffle-byok.js';

/* ------------------------------- storage --------------------------------- */

/** A localStorage that really keeps what it is given, plus the ways one does not. */
function shimStorage(behaviour = 'real') {
  const store = new Map();
  const impl = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (behaviour === 'throws') throw new Error('QuotaExceededError');
      if (behaviour === 'swallows') return;   // private windows and shims do this
      store.set(k, String(v));
    },
    removeItem: k => store.delete(k)
  };
  globalThis.localStorage = impl;
  return store;
}

const KEY = 'sk-proj-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
const okKey = () => ({ ok: true, key: KEY });

function sseResponse(events, init = {}) {
  // A real stream arrives in arbitrary chunks; these tests hand it over in the
  // awkward shapes rather than one tidy event per read.
  const bytes = events.map(e => new TextEncoder().encode(e));
  let i = 0;
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () => (i < bytes.length
          ? { value: bytes[i++], done: false }
          : { value: undefined, done: true })
      })
    },
    json: async () => { throw new Error('a stream has no json'); },
    text: async () => '',
    ...init
  };
}

/* ------------------------------- providers -------------------------------- */

test('the provider table is a set of presets plus one "anything else"', () => {
  const ids = BYOK_PROVIDERS.map(p => p.id);
  assert.ok(ids.length >= 12, `enough of them to be worth a picker (${ids.length})`);
  assert.equal(new Set(ids).size, ids.length, 'and no id appears twice');

  const custom = byokProvider('custom');
  assert.ok(custom, 'there is one for an endpoint nobody thought of');
  assert.equal(custom.custom, true, 'marked as the typed-in one');
  assert.ok(!custom.baseUrl, 'which has no base URL to offer');

  for (const preset of BYOK_PROVIDERS) {
    assert.ok(preset.label && preset.label.length > 1, `${preset.id} has a name a person reads`);
    assert.ok([BYOK_WIRE_OPENAI, BYOK_WIRE_ANTHROPIC].includes(preset.wire),
      `${preset.id} says which of the two wire formats it speaks`);
    if (!preset.custom) {
      assert.ok(checkBaseUrl(preset.baseUrl).ok, `${preset.id} ships a base URL this kitchen would accept`);
    }
    // Every named provider has a page its keys come from. The typed-in one does
    // not, and cannot: there is no provider behind it to link to.
    if (preset.custom) assert.equal(preset.home, '', 'the typed-in preset has no key page to link to');
    else assert.match(preset.home, /^https:\/\//, `${preset.id} links to where its keys come from, over https`);
  }
});

test('the three local servers are marked local and the rest are not', () => {
  // The mark is what lets a plain-http endpoint through, so it is the whole reason
  // the rule below can be strict about https everywhere else.
  const local = BYOK_PROVIDERS.filter(p => p.local).map(p => p.id).sort();
  assert.deepEqual(local, ['llamacpp', 'lmstudio', 'ollama']);
  for (const preset of BYOK_PROVIDERS.filter(p => p.local)) {
    assert.match(preset.baseUrl, /^http:\/\/(localhost|127\.0\.0\.1)/, `${preset.id} points at this machine`);
  }
});

test('a base URL is https anywhere in the world and http only on this machine', () => {
  const good = [
    'https://api.openai.com/v1',
    'https://openrouter.ai/api/v1',
    'https://generativelanguage.googleapis.com/v1beta/openai',
    'http://localhost:11434/v1',
    'http://127.0.0.1:8080/v1',
    'http://[::1]:1234/v1',
    'http://ollama.localhost/v1'
  ];
  for (const value of good) assert.equal(checkBaseUrl(value).ok, true, `${value} is allowed`);

  // A plain-http endpoint that is not this machine would send a key across
  // whatever network the visitor is on, in clear, and no reason to use one exists.
  const bad = [
    'http://api.openai.com/v1',
    'http://10.0.0.5:11434/v1',
    'http://192.168.1.20/v1',
    'ftp://api.openai.com/v1',
    'https://user:pass@api.openai.com/v1',
    'not a url',
    '//api.openai.com/v1',
    '',
    '   '
  ];
  for (const value of bad) {
    const out = checkBaseUrl(value);
    assert.equal(out.ok, false, `${JSON.stringify(value)} is refused`);
    assert.ok(out.reason && out.reason.length > 12, 'and says why in words');
  }
});

test('a base URL keeps no trailing slash, so no endpoint gets a double one', () => {
  for (const value of ['https://api.openai.com/v1/', 'https://api.openai.com/v1///']) {
    assert.equal(checkBaseUrl(value).url, 'https://api.openai.com/v1');
  }
  assert.equal(checkBaseUrl('https://api.openai.com/v1').url, 'https://api.openai.com/v1');
});

test('a key is refused for the shapes that are not keys at all', () => {
  // The point of this list is the placeholder: a person who pastes the example out
  // of a README gets told before a request goes out, instead of getting a 401 that
  // reads as "the provider rejected me" when the provider never saw anything.
  for (const value of ['your-key-here', 'YOUR_API_KEY', 'sk-xxx', 'paste it here', '']) {
    assert.equal(checkApiKey(value).ok, false, `${JSON.stringify(value)} is a placeholder, not a key`);
  }
  assert.equal(checkApiKey('has a space in it').ok, false, 'a key cannot hold a space');
  assert.equal(checkApiKey('https://api.openai.com/v1').ok, false, 'and a URL is not a key either');
  assert.equal(checkApiKey('x'.repeat(BYOK_KEY_MAX + 1)).ok, false, `nothing over ${BYOK_KEY_MAX} characters`);
  assert.equal(checkApiKey('sk-abc').ok, false, 'and nothing that short');

  const out = checkApiKey('  ' + KEY + '  \n');
  assert.equal(out.ok, true, 'a real key with whitespace around it is a real key');
  assert.equal(out.key, KEY, 'trimmed rather than sent as it arrived');
  assert.equal(checkApiKey(KEY).key.length, KEY.length, 'and never shortened');
});

/* ------------------------------ hiding a key ------------------------------ */

test('a key on screen shows its ends and nothing in between', () => {
  const masked = maskApiKey(KEY);
  assert.equal(masked.startsWith(KEY.slice(0, 4)), true, 'the first four, which say what kind of key it is');
  assert.equal(masked.endsWith(KEY.slice(-4)), true, 'and the last four, which say which one it was');
  assert.equal(masked.includes(KEY.slice(4, -4)), false, 'never the middle');
  assert.ok(masked.includes('•'), 'with the middle visibly gone');
  assert.equal(maskApiKey('abc'), '•••', 'and a key too short to show ends of shows none');
  assert.equal(maskApiKey(''), '', 'an empty one stays empty');
});

test('a provider message is scrubbed of every shape a key takes', () => {
  const cases = [
    [`Authorization: Bearer ${KEY} was invalid`, KEY],
    [`x-api-key: ${KEY}`, KEY],
    [`tried ${KEY}`, KEY],
    ['got a sk-or-v1-' + 'Q'.repeat(40) + ' back', null],
    ['gsk_' + 'Z'.repeat(30) + ' is not valid', null]
  ];
  for (const [text, known] of cases) {
    const out = redactSecrets(text, known ? [known] : undefined);
    if (known) assert.equal(out.includes(known), false, `the known key is gone from ${JSON.stringify(text.slice(0, 30))}`);
    // The reader can tell something was removed, and only one of two things was.
    assert.match(out, /\[redacted( key)?\]/, 'and the reader can tell something was removed');
    // The bug this catches is subtle and was real: `String.replace` hands a
    // callback the match offset when the pattern has no capture group, and an
    // offset is a truthy number, so a pattern without a group printed the offset
    // where the redaction belonged. The key was still removed. The sentence was
    // not still English, and "bad key 8[redacted]" is what it looked like.
    assert.doesNotMatch(out, /\d\s*\[redacted/, 'no offset number printed in front of it');
    assert.doesNotMatch(out, /\[redacted\s*\d/, 'or behind it');
    assert.ok(out.split('[redacted').length <= 3, 'and the secret is replaced, not repeated');
  }
});

test('scrubbing leaves an ordinary failure message completely alone', () => {
  // Naming a key field is not holding a key. A provider whose error says "the
  // api_key field is required" is describing its own request shape, and scrubbing
  // that word would turn an actionable message into "[redacted] field is required".
  for (const text of [
    'the api_key field said nope',
    'Missing API key in the Authorization header',
    'The provider answered 429.',
    'Nothing answers at that endpoint (404). Check the base URL — most providers want the path to end in /v1.',
    'That provider is rate-limiting this key (429).'
  ]) {
    assert.equal(redactSecrets(text), text, `${text} has no secret in it to remove`);
  }
});

/* -------------------------------- model ids -------------------------------- */

test('a model id says which provider it belongs to and survives a round trip', () => {
  const id = byokModelId('ollama', 'llama3.2');
  assert.equal(id, 'byok:ollama:llama3.2');
  assert.equal(isByokModelId(id), true);
  assert.deepEqual(parseByokModelId(id), { providerId: 'ollama', model: 'llama3.2', id });
});

test('a colon inside a model name does not lose the end of it', () => {
  // Ollama tags and Together's org/model paths both hold colons and slashes, and
  // splitting on the wrong one turns "llama3.1:70b-instruct" into a provider
  // called "llama3.1" — which then fails as a model nobody serves.
  for (const model of ['llama3.1:70b-instruct', 'qwen/qwen-2.5-coder:32b', 'meta-llama/Llama-3.3-70B-Instruct-Turbo']) {
    const id = byokModelId('ollama', model);
    assert.equal(parseByokModelId(id).model, model, `${model} comes back whole`);
  }
  assert.equal(parseByokModelId('byok:openai:gpt-4o:mini').model, 'gpt-4o:mini');
  assert.equal(parseByokModelId('qwen2.5-0.5b'), null, 'and a local model id is not one of these');
  assert.equal(parseByokModelId('byok:openai:'), null, 'a provider with no model is not a selection');
  assert.equal(parseByokModelId('byok:'), null);
  assert.equal(isByokModelId(''), false);
});

/* --------------------------------- config --------------------------------- */

test('a saved entry keeps the key, the endpoint, and nothing invented', () => {
  const entry = sanitizeByokEntry({
    providerId: 'openai',
    baseUrl: 'https://api.openai.com/v1/',
    apiKey: `  ${KEY}  `,
    nickname: '  My key  ',
    models: ['gpt-4o-mini', 'gpt-4o-mini', '  ', null, 'gpt-4o'],
    modelsFetchedAt: 1_700_000_000_000,
    bogusField: 'nope'
  });
  assert.deepEqual(Object.keys(entry).sort(),
    ['apiKey', 'baseUrl', 'enabled', 'models', 'modelsFetchedAt', 'nickname', 'providerId', 'updatedAt'].sort(),
    'exactly the fields a config holds, so nothing extra gets written to storage');
  assert.equal(entry.enabled, true, 'and a complete entry is the one that answers');
  assert.equal(entry.baseUrl, 'https://api.openai.com/v1', 'the endpoint is normalised');
  assert.equal(entry.apiKey, KEY, 'and the key is trimmed, not truncated');
  assert.equal(entry.nickname, 'My key');
  assert.deepEqual(entry.models, ['gpt-4o-mini', 'gpt-4o'], 'the list is deduped and empties are dropped');
  assert.equal(entry.bogusField, undefined);
});

test('an unknown provider is refused rather than saved', () => {
  // A config can outlive a preset that was renamed. `sanitizeByokEntry` is a
  // normaliser, so it hands back an entry with the unknown id emptied and `enabled`
  // off rather than throwing; the refusal happens where the entry is stored, which
  // is the only place that knows whether it is being saved or read back.
  const entry = sanitizeByokEntry({ providerId: 'not-a-thing', baseUrl: 'https://x.test/v1', apiKey: KEY });
  assert.equal(entry.providerId, '', 'a provider that is not in the table has no id');
  assert.equal(entry.enabled, false, 'and is not on');
  assert.equal(entryIsUsable(entry), false, 'so it cannot answer');
  assert.deepEqual(withEntry(emptyByokConfig(), entry).entries, [], 'and saving it changes nothing');
  assert.deepEqual(withEntry(emptyByokConfig(), { providerId: 'not-a-thing', apiKey: KEY }).entries, []);
});

test('a provider holds one entry, and saving a second replaces the first', () => {
  const first = withEntry(emptyByokConfig(), { providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  assert.equal(first.entries.length, 1);
  const other = 'sk-or-v1-' + 'A'.repeat(40);
  const second = withEntry(first, { providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: other });
  assert.equal(second.entries.length, 1, 'one key per provider, not a list of them');
  assert.equal(second.entries[0].apiKey, other, 'the newest one is the one that answers');
  assert.equal(withoutEntry(second, 'openai').entries.length, 0);
  assert.equal(withoutEntry(second, 'nothing-there').entries.length, 1, 'removing a provider that is not there removes nothing');
});

test('an entry with no key, or no endpoint, is not usable', () => {
  const whole = sanitizeByokEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  assert.equal(entryIsUsable(whole), true);
  assert.equal(entryIsUsable({ ...whole, apiKey: '' }), false, 'a key field left blank cannot answer');
  assert.equal(entryIsUsable({ ...whole, baseUrl: '' }), false, 'and neither can one with nowhere to send it');
  assert.equal(entryIsUsable(null), false);
  assert.equal(entryIsUsable({ providerId: 'openai' }), false);
});

test('storage that would not keep the write reports failure instead of success', () => {
  const config = withEntry(emptyByokConfig(), { providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });

  shimStorage('real');
  assert.notEqual(saveByok(config), null, 'a working browser saves it');
  assert.deepEqual(loadByok().entries.length, 1, 'and reads it back');

  shimStorage('throws');
  assert.equal(saveByok(config), null, 'a quota that throws is reported');
  shimStorage('swallows');
  assert.equal(saveByok(config), null,
    'and so is one that accepts the call and keeps nothing — a panel that said "saved" here would be wrong');

  delete globalThis.localStorage;
  assert.equal(saveByok(config), null, 'with no storage at all there is nothing to save to');
  assert.deepEqual(loadByok(), emptyByokConfig(), 'and reading gives back an empty config rather than throwing');
});

test('a config written by hand, or corrupted, is read as far as it can be', () => {
  shimStorage('real');
  localStorage.setItem(BYOK_LS_KEY, '{not json at all');
  assert.deepEqual(loadByok(), emptyByokConfig(), 'junk in storage is an empty config, never a crash');

  localStorage.setItem(BYOK_LS_KEY, JSON.stringify({
    version: 1,
    selectedModel: 'byok:openai:gpt-4o-mini',
    entries: [
      { providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY, models: ['gpt-4o-mini'] },
      { providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-' + 'B'.repeat(40) },
      { providerId: 'gone-from-the-table', baseUrl: 'https://x.test/v1', apiKey: KEY },
      { providerId: 'groq' },
      'not an object'
    ]
  }));
  const cfg = loadByok();
  const kept = cfg.entries.map(e => e.providerId).sort();
  assert.deepEqual(kept, ['groq', 'openai'],
    'a duplicate provider keeps the newest, a retired one is dropped, an incomplete one stays, and junk is dropped');
  assert.equal(cfg.entries.find(e => e.providerId === 'openai').apiKey, KEY,
    'and when a provider somehow appears twice, the first is the one kept');
  // Saving replaces in place rather than appending, so a duplicate can only arrive
  // from a hand-edited or corrupted file. Keeping the first is what makes a read
  // harmless: it is the entry that was already in the position this provider
  // occupied, so reading a config back cannot quietly change which key answers.
  // The incomplete entry is kept on purpose. Somebody who typed a provider in and
  // closed the tab before pasting the key comes back to a row that says what is
  // missing, rather than to a panel that has forgotten they started. It is not
  // usable, so it cannot answer and cannot be picked.
  assert.equal(entryIsUsable(cfg.entries.find(e => e.providerId === 'groq')), false,
    'and an entry with no key in it cannot answer anything');
  assert.equal(cfg.selectedModel, 'byok:openai:gpt-4o-mini', 'while a selection that still resolves survives');
});

test('a selection pointing at a model nobody serves is not a selection', () => {
  const cfg = withEntry(emptyByokConfig(), { providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  assert.equal(resolveByokSelection({ ...cfg, selectedModel: 'byok:groq:llama-3.3-70b' }), null,
    'a provider with no key here cannot answer, whatever was picked');
  assert.equal(resolveByokSelection({ ...cfg, selectedModel: 'byok:openai:' }), null);
  assert.equal(resolveByokSelection({ ...cfg, selectedModel: 'qwen2.5-0.5b' }), null, 'a local model id is not BYOK');
  assert.equal(resolveByokSelection(cfg), null, 'and saving a key does not by itself take over the chat');

  const picked = resolveByokSelection({ ...cfg, selectedModel: byokModelId('openai', 'gpt-4o-mini') });
  assert.equal(picked.model, 'gpt-4o-mini');
  assert.equal(picked.provider.id, 'openai');
  assert.equal(picked.provider.wire, BYOK_WIRE_OPENAI);
  assert.equal(picked.entry.apiKey, KEY, 'the resolved selection carries the key, and only the caller uses it');
  assert.match(picked.label, /OpenAI/, 'with a label a person recognises');

  // Asking for one specifically is how the chain re-reads at the moment of use.
  assert.equal(resolveByokSelection(cfg, byokModelId('openai', 'gpt-4o-mini')).model, 'gpt-4o-mini');
  assert.equal(resolveByokSelection(cfg, 'byok:groq:x'), null);
});

test('the keys held here can be named without ever being printed', () => {
  const cfg = withEntry(
    withEntry(emptyByokConfig(), { providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY }),
    { providerId: 'groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk_' + 'C'.repeat(30) }
  );
  const keys = heldKeys(cfg);
  assert.equal(keys.length, 2);
  assert.ok(keys.includes(KEY));
  assert.ok(redactSecrets(`it said ${KEY} and ${keys[1]}`, keys).includes(KEY) === false,
    'and every one of them is scrubbed out of a message');
  shimStorage('real');
  assert.deepEqual(heldKeys(loadByok()), [], 'with nothing saved there is nothing to scrub');
});

/* ----------------------------------- SSE ----------------------------------- */

async function collectSse(chunks) {
  const out = [];
  for await (const data of readSseData(sseResponse(chunks).body)) out.push(data);
  return out;
}

test('a stream is read event by event, however the bytes arrive', () => {
  return (async () => {
    assert.deepEqual(await collectSse(['data: {"a":1}\n\n', 'data: {"b":2}\n\n']), ['{"a":1}', '{"b":2}'],
      'one event per read');

    assert.deepEqual(await collectSse(['data: {"he', 'llo":true}\n\ndata: {"two":2}\n\n']), ['{"hello":true}', '{"two":2}'],
      'an event split across two reads is put back together');

    assert.deepEqual(await collectSse(['data: one\r\n\r\ndata: two\r\n\r\n']), ['one', 'two'],
      'CRLF line endings are the same thing');

    assert.deepEqual(await collectSse([': keep-alive\n\ndata: real\n\n']), ['real'],
      'a comment line is not an event');

    assert.deepEqual(await collectSse(['data: first\ndata: second\n\n']), ['first\nsecond'],
      'two data lines in one event are joined');

    assert.deepEqual(await collectSse(['data:partial-no-space\n\n']), ['partial-no-space'],
      'the space after "data:" is optional');

    // A provider that closes the stream without a final blank line still owed us
    // that event, so the tail is flushed rather than dropped. The cost of being
    // generous here is one `JSON.parse` that fails on a truncated payload, which
    // `parseChunk` already answers with null; the cost of being strict is losing
    // the last word of an answer whenever a server ends a stream the untidy way.
    assert.deepEqual(await collectSse(['data: tail with no blank line']), ['tail with no blank line'],
      'and a stream that ends without a blank line still gives up its last event');
    assert.deepEqual(await collectSse(['event: ping\n\ndata: real\n\ndata: cut off here']), ['real', 'cut off here'],
      'flushing the tail but not an event that was only a comment');
  })();
});

/* ------------------------------- http errors ------------------------------- */

test('an http failure names the status and the fix that goes with it', () => {
  assert.match(describeHttpError(401, ''), /401/);
  assert.match(describeHttpError(403, ''), /403/);
  assert.match(describeHttpError(404, ''), /Check the base URL/,
    'a 404 is a wrong path far more often than a wrong key, and that is the fix worth printing');
  assert.match(describeHttpError(429, ''), /429/);
  assert.match(describeHttpError(500, '{"error":{"message":"upstream exploded"}}'), /upstream exploded/,
    'and the provider\'s own words come through when it has any');
  assert.match(describeHttpError(500, ''), /500/, 'with no body the status is still said');

  // The body is where an echoed Authorization header would be, and this is the
  // function that turns a body into something a person reads.
  const echoed = describeHttpError(401, JSON.stringify({ error: { message: `bad token ${KEY}` } }));
  assert.equal(echoed.includes(KEY), false, 'a key echoed back in a 401 body does not reach the screen');
  assert.match(echoed, /\[redacted/);
});

test('a failure is sorted into the four things that can be wrong with a key', () => {
  assert.equal(classifyByokFailure('That key was refused (401).').kind, 'auth');
  assert.equal(classifyByokFailure('Incorrect API key provided').kind, 'auth');
  assert.equal(classifyByokFailure('That key is not allowed to do this (403).').kind, 'forbidden');
  assert.equal(classifyByokFailure('Nothing answers at that endpoint (404).').kind, 'missing');
  assert.equal(classifyByokFailure('The provider answered 429.').kind, 'quota');
  assert.equal(classifyByokFailure('Insufficient balance for this request').kind, 'quota');
  assert.equal(classifyByokFailure('Failed to fetch').kind, 'network');
  assert.equal(classifyByokFailure('Load failed').kind, 'network');
  assert.equal(classifyByokFailure('The provider declined to answer: policy').kind, 'refused');
  assert.equal(classifyByokFailure('something else entirely').kind, 'unknown');

  for (const message of ['(401)', 'Failed to fetch', '429', 'nothing']) {
    const hint = classifyByokFailure(message).hint;
    assert.ok(hint && hint.length > 30, `"${message}" comes with something to do about it`);
  }
  assert.match(classifyByokFailure('429').hint, /browser models/,
    'the one thing worth saying when a key runs out: the kitchen still answers');
});

/* ------------------------------ the model list ----------------------------- */

test('the model list is asked for, not hardcoded', () => {
  // No model name appears anywhere in waffle-byok.js: a preset carries an endpoint
  // and a wire format, and the list comes from the provider. A name written into
  // this file is a name that is wrong within a month, and a wrong name in a picker
  // produces a 404 that reads as "your key is broken".
  const src = fs.readFileSync('waffle-byok.js', 'utf8');
  for (const preset of BYOK_PROVIDERS) {
    assert.equal(preset.models, undefined, `${preset.id} ships no model list of its own`);
  }
  assert.doesNotMatch(src, /gpt-4|gpt-5|claude-[0-9]|gemini-[0-9]|llama-3|deepseek-(chat|reasoner)|mistral-large/i,
    'and no provider model name is written into the module');
});

test('asking a provider for its models uses the right wire and reads the answer', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push([url, init]);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: [
          { id: 'gpt-4o-mini' }, { id: 'gpt-4o' }, { id: 'gpt-4o-mini' },
          { id: '' }, null, { id: '  o3-mini  ' }
        ]
      }),
      text: async () => ''
    };
  };

  const models = await listByokModels({ baseUrl: 'https://api.openai.com/v1/', apiKey: KEY, fetchImpl });
  assert.deepEqual(models, ['gpt-4o-mini', 'gpt-4o', 'o3-mini'], 'deduped, trimmed, and empties dropped');
  assert.equal(calls[0][0], 'https://api.openai.com/v1/models', 'asked at {base}/models with no double slash');
  assert.equal(calls[0][1].headers.Authorization, `Bearer ${KEY}`, 'with the key in the header the wire wants');
  assert.equal(models.length > 0, true);
  assert.ok(models.length <= BYOK_MODELS_KEPT, `and never more than ${BYOK_MODELS_KEPT} of them`);
});

test('an anthropic key asks with anthropic headers', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = [url, init];
    return { ok: true, status: 200, json: async () => ({ data: [{ id: 'claude-opus-4-5' }] }), text: async () => '' };
  };
  const models = await listByokModels({
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: 'sk-ant-' + 'D'.repeat(40),
    wire: BYOK_WIRE_ANTHROPIC,
    fetchImpl
  });
  assert.deepEqual(models, ['claude-opus-4-5']);
  assert.equal(seen[0], 'https://api.anthropic.com/v1/models');
  assert.ok(seen[1].headers['x-api-key'], 'x-api-key, not a bearer token');
  assert.equal(seen[1].headers['anthropic-version'], '2023-06-01');
  assert.equal(seen[1].headers.Authorization, undefined, 'and no Authorization header it did not ask for');
});

test('a provider that answers with no models says so instead of showing an empty picker', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ data: [] }), text: async () => '' });
  await assert.rejects(
    () => listByokModels({ baseUrl: 'https://api.openai.com/v1', apiKey: KEY, fetchImpl }),
    /listed no models/
  );
});

test('a bad endpoint or key is caught before anything is sent', async () => {
  let sent = 0;
  const fetchImpl = async () => { sent += 1; return { ok: true, status: 200, json: async () => ({ data: [] }) }; };
  await assert.rejects(() => listByokModels({ baseUrl: 'http://api.openai.com/v1', apiKey: KEY, fetchImpl }), /http/);
  await assert.rejects(() => listByokModels({ baseUrl: 'https://api.openai.com/v1', apiKey: 'your-key-here', fetchImpl }), /key/i);
  assert.equal(sent, 0, 'no request went out for either');
});

test('a refused model list carries the provider message, scrubbed', async () => {
  const fetchImpl = async () => ({
    ok: false, status: 401,
    text: async () => JSON.stringify({ error: { message: `invalid key ${KEY}` } })
  });
  await assert.rejects(
    () => listByokModels({ baseUrl: 'https://api.openai.com/v1', apiKey: KEY, fetchImpl }),
    err => {
      assert.match(err.message, /401/);
      assert.equal(err.message.includes(KEY), false, 'the key in the provider\'s own words does not survive');
      return true;
    }
  );
});

/* ------------------------------ the answer path ----------------------------- */

test('a chat request is built in the openai shape and streams back', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = { url, init, body: JSON.parse(init.body) };
    return sseResponse([
      'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":" there"}}]}\n\n',
      'data: [DONE]\n\n'
    ]);
  };
  const tokens = [];
  const statuses = [];
  const whole = await streamByokChat({
    baseUrl: 'https://api.openai.com/v1',
    apiKey: KEY,
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: 'Say hello' }],
    systemPrompt: 'You are Sir Waffle.',
    maxTokens: 900,
    temperature: 0.4,
    onStatus: s => statuses.push(s),
    onToken: (chunk, full) => tokens.push([chunk, full]),
    fetchImpl
  });

  assert.equal(whole, 'Hello there', 'and returns the whole answer');
  assert.deepEqual(tokens, [['Hello', 'Hello'], [' there', 'Hello there']],
    'token by token, with everything so far — the contract every other engine keeps');
  assert.equal(seen.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers.Authorization, `Bearer ${KEY}`);
  assert.equal(seen.body.stream, true);
  assert.equal(seen.body.model, 'gpt-4o-mini');
  assert.equal(seen.body.max_tokens, 900);
  assert.equal(seen.body.temperature, 0.4);
  assert.deepEqual(seen.body.messages[0], { role: 'system', content: 'You are Sir Waffle.' },
    'the persona goes first, on this wire, as a message');
  assert.deepEqual(seen.body.messages[1], { role: 'user', content: 'Say hello' });
  assert.ok(statuses.length >= 1 && statuses[0].state === 'loading', 'and it says what it is doing');
});

test('a chat request is built in the anthropic shape, with the system prompt apart', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = { url, init, body: JSON.parse(init.body) };
    return sseResponse([
      'event: message_start\ndata: {"type":"message_start"}\n\n',
      'data: {"type":"content_block_delta","delta":{"text":"Hi"}}\n\n',
      'data: {"type":"content_block_delta","delta":{"text":"!"}}\n\n',
      'data: {"type":"message_stop"}\n\n'
    ]);
  };
  const whole = await streamByokChat({
    baseUrl: 'https://api.anthropic.com/v1',
    apiKey: 'sk-ant-' + 'E'.repeat(40),
    model: 'claude-opus-4-5',
    wire: BYOK_WIRE_ANTHROPIC,
    // A system turn in the history is what this kitchen sends when the persona
    // arrives as a message; on this wire it has to be lifted out and joined.
    messages: [{ role: 'system', content: 'House rule.' }, { role: 'user', content: 'Hi' }],
    systemPrompt: 'You are Sir Waffle.',
    fetchImpl
  });

  assert.equal(whole, 'Hi!');
  assert.equal(seen.url, 'https://api.anthropic.com/v1/messages', '/messages, not /chat/completions');
  assert.equal(seen.body.system, 'You are Sir Waffle.\n\nHouse rule.', 'the system prompt is its own field');
  assert.deepEqual(seen.body.messages, [{ role: 'user', content: 'Hi' }],
    'and no system turn is left in the messages, which this API refuses');
  assert.ok(seen.init.headers['x-api-key'], 'x-api-key');
  assert.equal(seen.init.headers['anthropic-version'], '2023-06-01');
  assert.equal(seen.init.headers['anthropic-dangerous-direct-browser-access'], 'true',
    'without which a browser cannot call this API directly at all');
  assert.ok(seen.body.max_tokens >= 1, 'and max_tokens is there, because this API requires it');
});

test('a provider that buffers instead of streaming still produces an answer', async () => {
  const openai = {
    ok: true, status: 200, body: null,
    json: async () => ({ choices: [{ message: { content: 'Buffered answer.' } }] })
  };
  const whole = await streamByokChat({
    baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: 'hi' }],
    fetchImpl: async () => openai
  });
  assert.equal(whole, 'Buffered answer.',
    'a proxy that hands back the whole thing at once is an answer, not a broken stream');

  const anthropic = {
    ok: true, status: 200, body: null,
    json: async () => ({ content: [{ type: 'text', text: 'Also ' }, { type: 'text', text: 'buffered.' }] })
  };
  const other = await streamByokChat({
    baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk-ant-' + 'F'.repeat(40), model: 'claude-opus-4-5',
    wire: BYOK_WIRE_ANTHROPIC, messages: [{ role: 'user', content: 'hi' }],
    fetchImpl: async () => anthropic
  });
  assert.equal(other, 'Also buffered.');
});

test('an answer with no text in it says why instead of looking empty', async () => {
  // A reasoning-only model spends its whole budget thinking and returns no content
  // field. Rendering that as a blank bubble reads as "it broke", so the reason is
  // said — and the reason names the thing that actually happened.
  const fetchImpl = async () => sseResponse([
    'data: {"choices":[{"delta":{"reasoning_content":"let me think"}}]}\n\n',
    'data: [DONE]\n\n'
  ]);
  await assert.rejects(
    () => streamByokChat({
      baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'o3-mini',
      messages: [{ role: 'user', content: 'hi' }], fetchImpl
    }),
    /no text came with it/
  );

  const silent = async () => sseResponse(['data: [DONE]\n\n']);
  await assert.rejects(
    () => streamByokChat({
      baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'hi' }], fetchImpl: silent
    }),
    /without sending anything/
  );
});

test('a provider that declines mid-stream is reported as a refusal', async () => {
  const fetchImpl = async () => sseResponse([
    'data: {"choices":[{"delta":{"content":"Sure"}}]}\n\n',
    'data: {"choices":[{"delta":{"refusal":"I cannot help with that."}}]}\n\n'
  ]);
  await assert.rejects(
    () => streamByokChat({
      baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'hi' }], fetchImpl
    }),
    /declined to answer/
  );
  assert.equal(classifyByokFailure('The provider declined to answer: policy').kind, 'refused');
});

test('a provider that errors mid-stream does not leave half an answer looking finished', async () => {
  const fetchImpl = async () => sseResponse([
    'data: {"type":"content_block_delta","delta":{"text":"Half"}}\n\n',
    'data: {"type":"error","error":{"message":"overloaded"}}\n\n'
  ]);
  await assert.rejects(
    () => streamByokChat({
      baseUrl: 'https://api.anthropic.com/v1', apiKey: 'sk-ant-' + 'G'.repeat(40),
      model: 'claude-opus-4-5', wire: BYOK_WIRE_ANTHROPIC,
      messages: [{ role: 'user', content: 'hi' }], fetchImpl
    }),
    /stopped mid-answer/
  );
});

test('a failed request carries the provider words and never the key', async () => {
  const fetchImpl = async () => ({
    ok: false, status: 401,
    text: async () => JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}.` } })
  });
  await assert.rejects(
    () => streamByokChat({
      baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'hi' }], fetchImpl
    }),
    err => {
      assert.match(err.message, /401/);
      assert.match(err.message, /Incorrect API key/, 'what the provider said is kept');
      assert.equal(err.message.includes(KEY), false, 'and the key it echoed back is not');
      assert.equal(classifyByokFailure(err.message).kind, 'auth', 'so the hint that follows is the right one');
      return true;
    }
  );
});

test('an abort is an abort, not a provider failure', async () => {
  const controller = new AbortController();
  const fetchImpl = async () => {
    controller.abort();
    throw Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
  };
  await assert.rejects(
    () => streamByokChat({
      baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'hi' }], signal: controller.signal, fetchImpl
    }),
    err => {
      assert.equal(err.name, 'AbortError', 'so the chain can tell stopping from failing');
      return true;
    }
  );
});

test('nothing is sent when there is nothing to send', async () => {
  let sent = 0;
  const fetchImpl = async () => { sent += 1; return sseResponse([]); };
  const base = { baseUrl: 'https://api.openai.com/v1', apiKey: KEY, model: 'gpt-4o-mini', fetchImpl };
  await assert.rejects(() => streamByokChat({ ...base, messages: [] }), /nothing to send/);
  await assert.rejects(() => streamByokChat({ ...base, messages: [{ role: 'user', content: '   ' }] }), /nothing to send/);
  await assert.rejects(() => streamByokChat({ ...base, messages: [{ role: 'user' }] }), /nothing to send/);
  await assert.rejects(() => streamByokChat({ ...base, model: '  ', messages: [{ role: 'user', content: 'hi' }] }), /No model was named/);
  assert.equal(sent, 0, 'and no request went out for any of them');
});

test('a long model name and a long turn are bounded before they are sent', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = JSON.parse(init.body);
    return sseResponse(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\n']);
  };
  await streamByokChat({
    baseUrl: 'https://api.openai.com/v1', apiKey: KEY,
    model: 'x'.repeat(BYOK_MODEL_MAX + 50),
    messages: [{ role: 'user', content: 'hi' }],
    maxTokens: 999_999,
    temperature: Number.NaN,
    fetchImpl
  });
  assert.equal(seen.model.length, BYOK_MODEL_MAX, `a model name is capped at ${BYOK_MODEL_MAX}`);
  assert.ok(seen.max_tokens <= 32768, 'and a token budget cannot be asked for beyond the wire');
  assert.equal(seen.temperature, 0.7, 'a temperature that is not a number becomes the default');
});
