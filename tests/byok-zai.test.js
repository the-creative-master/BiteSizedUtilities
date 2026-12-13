/**
 * Z.ai in the BYOK picker: four published endpoints, and the one wire disagreement
 * that comes with the fourth.
 *
 * Z.ai is the only provider here with more than one row, because it publishes four
 * bases that are not aliases of each other. That is asserted as a fact about the
 * table rather than left to a reader counting rows.
 *
 * The Anthropic-compatible base is published without the `/v1` that the Anthropic
 * SDK appends for itself, so `{base}/messages` — the path this kitchen builds — is
 * not necessarily the path that answers. The request therefore tries the versioned
 * path once, on a 404, on that wire, from a base with no version segment in it. Each
 * one of those three gates is a separate test here, because a fallback that fires
 * too often is worse than no fallback: it would double every genuine 404 and report
 * an endpoint the person reading it never configured.
 *
 * Nothing in this file reaches the network. The bases were not observable from the
 * sandbox this was written in either, and the suite says so instead of implying a
 * check that never happened.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BYOK_PROVIDERS, BYOK_WIRE_OPENAI, BYOK_WIRE_ANTHROPIC,
  byokProvider, checkBaseUrl, streamByokChat
} from '../waffle-byok.js';

const IDS = ['zai', 'zai-coding', 'zai-v1', 'zai-anthropic'];
const BASES = {
  'zai': 'https://api.z.ai/api/paas/v4',
  'zai-coding': 'https://api.z.ai/api/coding/paas/v4',
  'zai-v1': 'https://api.z.ai/api/v1',
  'zai-anthropic': 'https://api.z.ai/api/anthropic'
};
const KEY = 'sk-zai-0123456789abcdef';

/** A provider answer with no stream in it, which is still an answer and is read. */
const answered = text => ({ ok: true, status: 200, body: null, json: async () => ({ content: [{ text }] }), text: async () => '' });
const notFound = () => ({ ok: false, status: 404, body: null, json: async () => null, text: async () => '{"type":"error"}' });

/** Records every URL asked for, and answers from a map of them. */
function fakeFetch(routes) {
  const calls = [];
  return {
    calls,
    impl: async (url, init) => {
      calls.push({ url, method: init?.method, headers: init?.headers });
      const hit = routes[url];
      if (!hit) return notFound();
      return typeof hit === 'function' ? hit(url) : hit;
    }
  };
}

const ask = (baseUrl, wire, fetchImpl) => streamByokChat({
  baseUrl, apiKey: KEY, model: 'glm-4.6', wire,
  messages: [{ role: 'user', content: 'Say something short.' }],
  fetchImpl
});

test('all four published endpoints are rows, and each says which wire it speaks', () => {
  const ids = BYOK_PROVIDERS.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length, 'no id appears twice in the table');
  for (const id of IDS) {
    const preset = byokProvider(id);
    assert.ok(preset, `${id} is in the picker`);
    assert.equal(preset.baseUrl, BASES[id], `${id} ships the base Z.ai publishes for it`);
    assert.ok(checkBaseUrl(preset.baseUrl).ok, `and ${preset.baseUrl} is a base this kitchen would accept`);
    assert.match(preset.home, /^https:\/\/z\.ai/, `${id} links to where its keys come from`);
    assert.ok(preset.label.length > 1, `${id} has a name a person reads`);
    assert.ok(preset.note.length > 40, `${id} says why it is a separate row rather than the one above it`);
    assert.ok(!preset.local && !preset.custom, `${id} is a remote preset, so https is enforced on it`);
  }
  assert.equal(byokProvider('zai-anthropic').wire, BYOK_WIRE_ANTHROPIC,
    'the Anthropic-compatible face speaks the other wire format');
  for (const id of ['zai', 'zai-coding', 'zai-v1']) {
    assert.equal(byokProvider(id).wire, BYOK_WIRE_OPENAI, `${id} speaks the shape the rest of the industry agreed on`);
  }
});

test('the four sit with the other remote providers, not among the local servers', () => {
  const ids = BYOK_PROVIDERS.map(p => p.id);
  const firstLocal = ids.indexOf('ollama');
  for (const id of IDS) {
    assert.ok(ids.indexOf(id) < firstLocal, `${id} is listed above the servers on this device`);
    assert.ok(ids.indexOf(id) > ids.indexOf('xai'), `and below the providers that were already here`);
  }
  assert.deepEqual(ids.slice(ids.indexOf('xai') + 1, ids.indexOf('xai') + 5), IDS,
    'the four are together, in the order they are documented in');
  assert.equal(ids[ids.length - 1], 'custom', 'and the typed-in endpoint is still last');
});

test('either spelling of a base a person might paste resolves to the same endpoint', () => {
  // Z.ai documents two of these with a trailing slash. The picker strips it, so the
  // request cannot be built as `...v4//chat/completions`.
  for (const id of ['zai', 'zai-coding']) {
    assert.equal(checkBaseUrl(`${BASES[id]}/`).url, BASES[id], `${id} with a trailing slash is the same base`);
    assert.equal(checkBaseUrl(BASES[id]).url, BASES[id], `and without one it is unchanged`);
  }
});

test('the Anthropic-compatible base falls back to the versioned messages path once', () => {
  const versioned = `${BASES['zai-anthropic']}/v1/messages`;
  const f = fakeFetch({
    [`${BASES['zai-anthropic']}/messages`]: notFound(),
    [versioned]: answered('hello from the versioned path')
  });
  return ask(BASES['zai-anthropic'], BYOK_WIRE_ANTHROPIC, f.impl).then(out => {
    assert.equal(out, 'hello from the versioned path', 'the answer comes back from wherever it was found');
    assert.equal(f.calls.length, 2, 'one attempt at the plain path, one at the versioned one');
    assert.equal(f.calls[0].url, `${BASES['zai-anthropic']}/messages`, 'the configured base is tried first');
    assert.equal(f.calls[1].url, versioned, 'and the retry is the same base with the version in it');
    assert.equal(f.calls[1].headers['x-api-key'], KEY, 'the key travels on the retry too');
    assert.equal(f.calls[1].headers['anthropic-version'], '2023-06-01', 'and so does the version header it will not answer without');
  });
});

test('a base that already carries its version is not retried', () => {
  // The gate that keeps this from doubling every real 404. Anthropic's own preset
  // ends in /v1, so a 404 from it is a wrong model or a wrong path, not a
  // convention this kitchen guessed at — and the person reading the error should see
  // the endpoint they configured.
  const f = fakeFetch({});
  return assert.rejects(
    ask('https://api.anthropic.com/v1', BYOK_WIRE_ANTHROPIC, f.impl),
    /404/,
    'it refuses, and says the status it got'
  ).then(() => {
    assert.equal(f.calls.length, 1, 'one request and no retry');
    assert.equal(f.calls[0].url, 'https://api.anthropic.com/v1/messages');
  });
});

test('the OpenAI wire never retries, because its path is not the one in disagreement', () => {
  // Not asked of a Z.ai base. Three of the four end in /v4 or /v1, which the
  // version-segment gate below already treats as a base that carries its version, so
  // a test using one would pass with the wire gate deleted and prove nothing about
  // it. This one uses a base with no version in it at all, so the only thing standing
  // between it and a pointless second request is the wire it speaks.
  const runs = [BASES['zai'], 'https://example.com/api'].map(base => {
    const f = fakeFetch({});
    return assert.rejects(ask(base, BYOK_WIRE_OPENAI, f.impl), /404/).then(() => {
      assert.equal(f.calls.length, 1, `${base}: one request and no retry`);
      assert.equal(f.calls[0].url, `${base}/chat/completions`, 'and it asked the path that wire always asks');
    });
  });
  return Promise.all(runs);
});

test('when the versioned path does not answer either, the first error is the one reported', () => {
  // Both paths refuse, but differently, and the difference is the assertion: the body
  // a person reads has to be the one that came back from the endpoint they configured.
  // Two identical 404s would let an implementation report the retry's answer and look
  // correct doing it.
  const plain = `${BASES['zai-anthropic']}/messages`;
  const versioned = `${BASES['zai-anthropic']}/v1/messages`;
  const refused = body => ({ ok: false, status: 404, body: null, json: async () => null, text: async () => body });
  const f = fakeFetch({
    [plain]: refused('nothing at the plain path'),
    [versioned]: refused('nothing at the versioned path either')
  });
  return assert.rejects(
    ask(BASES['zai-anthropic'], BYOK_WIRE_ANTHROPIC, f.impl),
    err => {
      assert.match(String(err.message), /404/, 'it says the status');
      assert.match(String(err.message), /nothing at the plain path/,
        'and it reports what the configured endpoint said');
      assert.ok(!err.message.includes('versioned path either'),
        'not what the endpoint this kitchen guessed at said');
      assert.ok(!err.message.includes('/v1/messages'),
        'and it does not blame a path the person reading it never configured');
      return true;
    }
  ).then(() => assert.equal(f.calls.length, 2, 'both paths were tried'));
});

test('a refusal mid-request is not mistaken for the path disagreement', () => {
  // A wrong key is a 401 and a spent one is a 403. Neither is the `/v1` convention,
  // so neither is retried: retrying them would send the same refused key somewhere
  // else and report the second refusal.
  const refused = status => ({ ok: false, status, body: null, json: async () => null, text: async () => '' });
  const runs = [401, 403, 429].map(status => {
    const f = fakeFetch({ [`${BASES['zai-anthropic']}/messages`]: refused(status) });
    return assert.rejects(ask(BASES['zai-anthropic'], BYOK_WIRE_ANTHROPIC, f.impl), Error)
      .then(() => assert.equal(f.calls.length, 1, `a ${status} is reported, not retried`));
  });
  return Promise.all(runs);
});
