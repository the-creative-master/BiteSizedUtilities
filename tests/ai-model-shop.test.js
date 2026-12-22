// The AI model shop: one URL, one JSON answer, and the four ways it can fail.
//
// Nothing here can be checked against the real host — this repository has no route
// to huggingface.co from where its tests run — so every request is made against a
// fetch handed to the module, and the assertions are about what it asked for and
// what it made of the answer. That is a weaker guarantee than a live call and a
// stronger one than a screenshot: the URL, the mapping and each refusal are all
// pinned, and what is not pinned is whether the host still answers that URL with
// that shape. The failure text is written for that case too.
//
// The interesting failures are the quiet ones. A search that cannot reach the host
// and a search that found nothing look identical on screen unless the code says
// which happened, and only one of them is a reason to try a different word. A size
// read off a repository name is a guess, and a guess printed next to a measured
// number in the same list is a guess nobody can tell apart from a measurement.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  HF_MODELS_API,
  SHOP_LIMIT,
  SHOP_HEAVY_BILLIONS,
  SHOP_HUGE_BILLIONS,
  shopSearchUrl,
  paramsFromName,
  hugeModelWarning,
  formatShopDownloads,
  shopRow,
  shopRowDetail,
  searchHfModels
} from '../ai-model-shop.js';

/** A fetch that records what it was asked for and hands back a canned answer. */
function fetchReturning(body, init = {}) {
  const calls = [];
  const impl = async (url, opts) => {
    calls.push({ url, opts });
    if (init.throws) throw init.throws;
    return {
      ok: init.ok !== false,
      status: init.status ?? 200,
      json: async () => {
        if (init.notJson) throw new Error('not json');
        return body;
      }
    };
  };
  impl.calls = calls;
  return impl;
}

/* --------------------------------- the URL --------------------------------- */

test('the search asks the host for GGUF, most-downloaded first, and one page of it', () => {
  const url = new URL(shopSearchUrl('qwen'));
  assert.equal(`${url.origin}${url.pathname}`, HF_MODELS_API, 'one host and one path');
  assert.equal(url.searchParams.get('search'), 'qwen');
  assert.equal(url.searchParams.get('filter'), 'gguf', 'the only shape the browser loader can read');
  assert.equal(url.searchParams.get('sort'), 'downloads');
  assert.equal(url.searchParams.get('direction'), '-1', 'most-downloaded first');
  assert.equal(url.searchParams.get('limit'), String(SHOP_LIMIT));
  assert.equal(url.searchParams.get('full'), 'false', 'and not the whole record for each one');
});

test('an empty search leaves the parameter out, which is the list of what is there', () => {
  // Not `search=`: an empty parameter is a filter for models whose name is empty on
  // some hosts and a no-op on others. Leaving it out is the unfiltered request, and
  // that is the one thing this module can offer without naming a model itself.
  const url = new URL(shopSearchUrl('   '));
  assert.equal(url.searchParams.has('search'), false, 'nothing to search for, so nothing asked');
  assert.equal(url.searchParams.get('filter'), 'gguf', 'and still only GGUF');
  assert.equal(url.searchParams.get('sort'), 'downloads', 'still in the order that means something');
  assert.deepEqual(shopSearchUrl(undefined), shopSearchUrl(''), 'and an absent query is an empty one');
});

test('the limit is asked for and honoured, so a search is one request', () => {
  assert.equal(new URL(shopSearchUrl('x', 7)).searchParams.get('limit'), '7');
  assert.match(shopSearchUrl('a b'), /search=a\+b/, 'a space in the query is encoded rather than breaking the URL');
});

/* --------------------------- the size read off a name --------------------------- */

test('a scale in the name is read, and the owner part of the id is not', () => {
  assert.equal(paramsFromName('bartowski/Llama-3.2-1B-Instruct-GGUF'), 1);
  assert.equal(paramsFromName('Qwen/Qwen2.5-7B-Instruct'), 7);
  assert.equal(paramsFromName('google/gemma-2-9b'), 9, 'lowercase counts');
  assert.equal(paramsFromName('unsloth/Phi-4-14B-GGUF'), 14);
  assert.equal(paramsFromName('somebody/Model-0.5B-q4'), 0.5, 'and a fraction is kept as one');
  assert.equal(paramsFromName('owner/Model-3,5B'), 3.5, 'a comma decimal is read as a decimal');
  assert.equal(paramsFromName('gpt-oss-120b'), 120, 'an id with no owner at all is still read');
});

test('a name that does not say is answered with nothing, not with a guess', () => {
  assert.equal(paramsFromName('ggml-org/Phi-3.5-mini-instruct'), null, 'no scale in the name');
  assert.equal(paramsFromName('openai/whisper-large-v3-turbo'), null, 'a v3 is a version and not a size');
  assert.equal(paramsFromName('google-bert/bert-base-uncased'), null, 'the b in base is not a billion');
  assert.equal(paramsFromName(''), null);
  assert.equal(paramsFromName(null), null);
  assert.equal(paramsFromName('owner/Q4_K_M-only'), null, 'a quant is not a scale either');
});

test('the two ways the guess is known to be wrong are documented as wrong', () => {
  // Mixtral names each expert, so the number read is the small one. This is pinned
  // rather than fixed: fixing it would mean knowing which families publish that way,
  // and a wrong number labelled as read off the name is a smaller lie than a right
  // number for one family and a wrong one for the rest.
  assert.equal(paramsFromName('mistralai/Mixtral-8x7B-Instruct-v0.1'), 7,
    'the experts, not the total — which is why every row says where the number came from');
  assert.match(shopRowDetail({ repo: 'mistralai/Mixtral-8x7B-Instruct-v0.1', downloads: 5, billions: 7 }),
    /read off the name/, 'and the row says so beside it');
  assert.match(shopRowDetail({ repo: 'x/Phi-3.5-mini', downloads: 5, billions: null }),
    /size unknown until it loads/, 'while a name with no scale in it claims nothing at all');
});

/* -------------------------------- the warnings -------------------------------- */

test('the warning starts past the heaviest model this kitchen has verified', () => {
  assert.equal(hugeModelWarning(3), '', 'a 3B is the top of the verified menu and gets no warning');
  assert.match(hugeModelWarning(SHOP_HEAVY_BILLIONS), /heavier than anything this repository has verified/,
    'and the threshold itself is already past that menu, which stops at 3B');
  const heavy = hugeModelWarning(SHOP_HEAVY_BILLIONS + 0.5);
  assert.match(heavy, /heavier than anything this repository has verified in a browser/);
  assert.match(heavy, /a guess from the name rather than a file anybody measured/,
    'and it does not let the number pass as a measurement');
});

test('the heavy warning says what will probably happen, not only that it is big', () => {
  const huge = hugeModelWarning(SHOP_HUGE_BILLIONS);
  assert.match(huge, /far past anything this kitchen has loaded/);
  assert.match(huge, /one WebAssembly heap has to hold them/, 'naming the limit rather than the model');
  assert.match(huge, /a refusal or a load that never finishes/, 'and the two outcomes');
  assert.match(huge, /Pick it to find out, not to chat/, 'which is the honest use of it');
  assert.match(hugeModelWarning(70), /About 70B/, 'a 70B is told its own number');
});

test('no warning is invented for a size nobody knows', () => {
  assert.equal(hugeModelWarning(null), '', 'a name with no scale gets no warning either way');
  assert.equal(hugeModelWarning(undefined), '');
  assert.equal(hugeModelWarning(NaN), '');
});

/* ---------------------------------- the rows ---------------------------------- */

test('downloads are readable at every scale, including none', () => {
  assert.equal(formatShopDownloads(0), 'no downloads recorded');
  assert.equal(formatShopDownloads(null), 'no downloads recorded');
  assert.equal(formatShopDownloads(999), '999 downloads');
  assert.equal(formatShopDownloads(34567), '34,567 downloads');
  assert.equal(formatShopDownloads(1_240_000), '1.2M downloads');
});

test('a row keeps what the host sent and defaults what it did not', () => {
  const row = shopRow({
    modelId: 'Qwen/Qwen3-0.6B-GGUF', downloads: 1234, likes: 9, lastModified: '2026-11-02T10:00:00.000Z'
  });
  assert.equal(row.repo, 'Qwen/Qwen3-0.6B-GGUF');
  assert.equal(row.downloads, 1234);
  assert.equal(row.likes, 9);
  assert.equal(row.updated, '2026-11-02', 'a date, not a timestamp, because that is all a row has room for');
  assert.equal(row.billions, 0.6);
  assert.equal(row.warning, '', 'and nothing to warn about at that size');

  assert.equal(shopRow({ id: 'owner/name-GGUF' }).repo, 'owner/name-GGUF', 'the older field name is read too');
  assert.equal(shopRow({ modelId: 'x/y' }).downloads, 0, 'an absent count is zero, not NaN');
  assert.equal(shopRow({ modelId: 'x/y' }).updated, '', 'and an absent date is empty');
});

test('an entry that could not be loaded is dropped rather than drawn', () => {
  // A row whose id has no owner cannot be resolved to files, so choosing it would
  // fail after the choice — the one place a filter saves somebody a wasted turn.
  assert.equal(shopRow({ modelId: 'no-owner-here' }), null);
  assert.equal(shopRow({ modelId: '' }), null);
  assert.equal(shopRow({}), null);
  assert.equal(shopRow(null), null);
});

/* --------------------------------- the search --------------------------------- */

test('a search maps the answer, and asks with the signal it was given', async () => {
  const impl = fetchReturning([
    { modelId: 'Qwen/Qwen2.5-0.5B-Instruct-GGUF', downloads: 500000, likes: 40, lastModified: '2026-10-01T00:00:00Z' },
    { modelId: 'unsloth/gemma-3-27b-GGUF', downloads: 90000, likes: 12, lastModified: '2026-09-01T00:00:00Z' },
    { modelId: 'not-a-repo', downloads: 5 }
  ]);
  const controller = new AbortController();
  const out = await searchHfModels('qwen', { fetchImpl: impl, signal: controller.signal });
  assert.equal(out.ok, true);
  assert.equal(out.query, 'qwen');
  assert.equal(out.rows.length, 2, 'the entry with no owner is gone');
  assert.equal(out.rows[0].repo, 'Qwen/Qwen2.5-0.5B-Instruct-GGUF');
  assert.equal(out.rows[1].billions, 27, 'and the second one is big enough to be warned about');
  assert.match(out.rows[1].warning, /far past anything this kitchen has loaded/);
  assert.equal(impl.calls.length, 1, 'one search is one request');
  assert.equal(impl.calls[0].opts.signal, controller.signal, 'so stopping it stops the request');
  assert.equal(impl.calls[0].opts.headers.accept, 'application/json');
});

test('the limit cuts the list after mapping, so junk cannot shorten a page', async () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ modelId: `owner/model-${i}B-GGUF`, downloads: 40 - i }));
  const impl = fetchReturning(many);
  const out = await searchHfModels('', { fetchImpl: impl, limit: 5 });
  assert.equal(out.ok, true);
  assert.equal(out.rows.length, 5, 'five rows and not forty');
  assert.deepEqual(out.rows.map(r => r.repo), ['owner/model-0B-GGUF', 'owner/model-1B-GGUF', 'owner/model-2B-GGUF',
    'owner/model-3B-GGUF', 'owner/model-4B-GGUF'], 'in the order the host sent them');
});

test('an empty answer is a successful search that found nothing, and says so', async () => {
  const out = await searchHfModels('zzzqqq', { fetchImpl: fetchReturning([]) });
  assert.equal(out.ok, true, 'nothing matched is not a failure');
  assert.deepEqual(out.rows, []);
  assert.equal(out.why, '', 'and there is no reason to report');
});

test('a host that cannot be reached says that, and does not say nothing matched', async () => {
  // The distinction this test exists for: the same empty list, two different
  // sentences, and only one of them is a reason to try another word.
  const out = await searchHfModels('qwen', { fetchImpl: fetchReturning(null, { throws: new TypeError('Failed to fetch') }) });
  assert.equal(out.ok, false);
  assert.deepEqual(out.rows, []);
  assert.match(out.why, /could not be reached from this page/);
  assert.match(out.why, /CORS/, 'naming what it usually is');
  assert.match(out.why, /privacy extension|firewall/, 'and the other three');
  assert.match(out.why, /the four look identical from here/, 'which is why none of them is named as the answer');
  assert.match(out.why, /not a model problem/, 'so the reader does not go looking for a different model');
  assert.ok(!/no models matched|nothing matched|found nothing/i.test(out.why), 'and it is not reported as an empty search');
});

test('a stopped search is reported as stopped', async () => {
  const aborted = new Error('Aborted');
  aborted.name = 'AbortError';
  const out = await searchHfModels('x', { fetchImpl: fetchReturning(null, { throws: aborted }) });
  assert.equal(out.ok, false);
  assert.equal(out.aborted, true, 'flagged, because the caller should not print a refusal it caused itself');
  assert.match(out.why, /stopped before it finished/);
});

test('a status that is not ok carries the status, and a 429 carries its own advice', async () => {
  const out = await searchHfModels('x', { fetchImpl: fetchReturning(null, { ok: false, status: 429 }) });
  assert.equal(out.ok, false);
  assert.match(out.why, /answered 429/);
  assert.match(out.why, /asked too often and settles on its own/, 'the one status a visitor can do something about');
  const other = await searchHfModels('x', { fetchImpl: fetchReturning(null, { ok: false, status: 401 }) });
  assert.match(other.why, /wants a key, and this kitchen holds none/, 'and the one it cannot');
});

test('an answer that is not a list is refused rather than rendered', async () => {
  const notJson = await searchHfModels('x', { fetchImpl: fetchReturning(null, { notJson: true }) });
  assert.equal(notJson.ok, false);
  assert.match(notJson.why, /not JSON/);
  assert.match(notJson.why, /proxy or a captive portal/, 'which is what that usually is');

  const wrongShape = await searchHfModels('x', { fetchImpl: fetchReturning({ models: [] }) });
  assert.equal(wrongShape.ok, false);
  assert.match(wrongShape.why, /not a list of models/);
  assert.match(wrongShape.why, /The endpoint may have changed shape/, 'and it does not pretend to know the new one');
});

test('with no fetch at all there is nothing to search with, and that is said', async () => {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  delete globalThis.fetch;
  try {
    const out = await searchHfModels('x', {});
    assert.equal(out.ok, false);
    assert.match(out.why, /no fetch at all/);
  } finally {
    if (real) Object.defineProperty(globalThis, 'fetch', real);
  }
});

/* ------------------------------ the way out of it ------------------------------ */

test('a pick leaves through the path a pasted repository id already uses', () => {
  // The shop adds a way to find an id and no second way to load one. Pinned as text
  // because the wiring lives in the entry module, which no test can drive without a
  // browser: what is asserted is that the button calls the same two functions the
  // paste box calls, in the same order, so the two cannot disagree about what a
  // chosen model means.
  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.match(appSrc, /from '\.\/ai-model-shop\.js'/, 'the shop is imported by the app');
  assert.match(appSrc, /data-shop-pick=/, 'and its rows are buttons carrying a repository id');
  const at = appSrc.indexOf('data-shop-pick');
  assert.ok(at > 0, 'the rows are drawn at all');
  const bound = appSrc.indexOf("querySelectorAll('[data-shop-pick]')", at);
  assert.ok(bound > at, 'and what is drawn is bound to a handler');
  const handler = appSrc.slice(bound, bound + 900);
  assert.match(handler, /const result = setCustomTextModel\(btn\.dataset\.shopPick\);/,
    'a pick is stored exactly where a pasted id is stored');
  assert.match(handler, /setSelectedTextModel\(result\.model\.id\);/, 'and selected, as a pasted id is');
  assert.match(handler, /result\.ok/, 'with the refusal the store can return, rather than assuming it worked');
});

test('the card says what it is before it has been searched', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.match(appSrc, /id="settings-shop-q"/, 'there is a box to type into');
  assert.match(appSrc, /id="settings-shop-go"/, 'and a button to press');
  assert.match(appSrc, /id="settings-shop-results"/, 'and somewhere for the answer to go');
  assert.match(appSrc, /searchHfModels\(/, 'which the search fills');
  const box = appSrc.slice(appSrc.indexOf('<strong>AI models'));
  assert.match(box.slice(0, 3000), /Hugging Face/, 'the card names the host it asks');
  assert.match(box.slice(0, 3000), /read off the name|size unknown/,
    'and it says where a size comes from before anybody has to wonder');
});
