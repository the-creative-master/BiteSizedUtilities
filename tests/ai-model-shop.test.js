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
  SHOP_PAGE,
  SHOP_HEAVY_BILLIONS,
  SHOP_HUGE_BILLIONS,
  shopSearchUrl,
  nextFromLink,
  repoIsGgufOnly,
  readShopPage,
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
      // Only the header a paging test passes; everything else gets a response whose
      // `headers` has no `get`, which the module already reads as "no cursor".
      headers: init.headers ? { get: k => init.headers[String(k).toLowerCase()] ?? null } : undefined,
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
  assert.equal(url.searchParams.get('limit'), String(SHOP_PAGE));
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

test('the page size is asked for and honoured, so a search is one request', () => {
  assert.equal(new URL(shopSearchUrl('x', { limit: 7 })).searchParams.get('limit'), '7');
  assert.match(shopSearchUrl('a b'), /search=a\+b/, 'a space in the query is encoded rather than breaking the URL');
  assert.equal(new URL(shopSearchUrl('x')).searchParams.get('limit'), String(SHOP_PAGE),
    'and left alone it asks for a whole page, which is what makes one request enough');
});

test('the search is one kind or the other, and never both', () => {
  // The restriction is the point: this is a search for AI text and image models, not a
  // search of everything Hugging Face hosts. `pipeline_tag` is what makes it so on the
  // host's side, and it is on every request rather than only on some.
  assert.equal(new URL(shopSearchUrl('q', { kind: 'text' })).searchParams.get('pipeline_tag'), 'text-generation');
  assert.equal(new URL(shopSearchUrl('q', { kind: 'image' })).searchParams.get('pipeline_tag'), 'text-to-image');
  assert.equal(new URL(shopSearchUrl('q', { kind: 'nonsense' })).searchParams.get('pipeline_tag'), 'text-generation',
    'and a kind nobody asked for reads as text rather than searching everything');
  assert.equal(new URL(shopSearchUrl('q')).searchParams.get('pipeline_tag'), 'text-generation',
    'as does leaving it out');
});

test('a repository that carries safetensors is not a result, even with a GGUF tag', () => {
  // `filter=gguf` alone is not the rule the kitchen needs. It says the repository was
  // tagged as having a GGUF, and plenty of them also carry the safetensors original —
  // a loader pointed at such a repository has to work out which file it wants, and this
  // one has no reason to be confident about the answer.
  assert.equal(repoIsGgufOnly({ tags: ['gguf'] }), true, 'a GGUF repository');
  assert.equal(repoIsGgufOnly({ tags: ['gguf', 'safetensors'] }), false, 'not one that carries both');
  assert.equal(repoIsGgufOnly({ tags: ['safetensors'] }), false, 'and not one that carries only them');
  assert.equal(repoIsGgufOnly({ tags: ['text-generation', 'transformers'] }), false,
    'nor one tagged as a GGUF-less model');
  assert.equal(repoIsGgufOnly({}), true, 'with no tags there is nothing to refuse on, and the loader says so if it is wrong');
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

test('junk cannot stop the next page from being offered', async () => {
  // The page size is asked for and the host's answer is taken whole: cutting locally
  // would throw away models in the order the host chose, and it would also make the
  // fullness check lie. Fullness is measured on the raw answer, not on the rows that
  // survived mapping, because a page of six where three were refused is a full page —
  // the host has more, and refusing to offer them turns a search into a dead end with
  // three results on it.
  const raw = [
    { modelId: 'owner/keep-1B-GGUF', tags: ['gguf'], downloads: 60 },
    { modelId: 'no-slash-at-all', tags: ['gguf'], downloads: 55 },
    { modelId: 'owner/drop-me-7B', tags: ['safetensors'], downloads: 50 },
    { modelId: 'owner/keep-3B-GGUF', tags: ['gguf'], downloads: 45 },
    { modelId: 'owner/wrong-kind-2B', tags: ['gguf'], pipeline_tag: 'text-to-image', downloads: 40 },
    { modelId: 'owner/keep-8B-GGUF', tags: ['gguf'], downloads: 35 }
  ];
  const cursor = `${HF_MODELS_API}?search=&cursor=abc`;
  const impl = fetchReturning(raw, { headers: { link: `<${cursor}>; rel="next"` } });
  const out = await searchHfModels('', { fetchImpl: impl, limit: 6, kind: 'text' });
  assert.equal(out.ok, true);
  assert.deepEqual(out.rows.map(r => r.repo), ['owner/keep-1B-GGUF', 'owner/keep-3B-GGUF', 'owner/keep-8B-GGUF'],
    'three of six survived, in the order the host sent them');
  assert.equal(out.next, cursor, 'and a full page with a cursor still offers the next one');

  const short = await searchHfModels('', {
    fetchImpl: fetchReturning(raw.slice(0, 2), { headers: { link: `<${cursor}>; rel="next"` } }),
    limit: 6
  });
  assert.equal(short.next, '', 'while a page that came back short does not, even when the host sent a cursor');
});

test('the cursor is the host own, and only when it is a real one', () => {
  const cursor = `${HF_MODELS_API}?search=q&cursor=abc123`;
  assert.equal(nextFromLink(`<${cursor}>; rel="next"`), cursor, 'the next link is followed');
  assert.equal(nextFromLink(`<${HF_MODELS_API}?x=1>; rel="prev", <${cursor}>; rel="next"`), cursor,
    'and picked out of a list of them');
  assert.equal(nextFromLink(''), '', 'no header, no more results');
  assert.equal(nextFromLink(`<${cursor}>; rel="prev"`), '', 'a previous page is not a next one');
  assert.equal(nextFromLink('garbage that is not a link header'), '', 'and neither is anything that is not one');
  assert.equal(nextFromLink('<https://evil.example/models?cursor=x>; rel="next"'), '',
    'a cursor for another host is refused outright: following it would send the query there');
  assert.equal(nextFromLink('<not a url>; rel="next"'), '', 'as is one that is not a URL at all');
});

test('a second page is fetched from the cursor, and a cursor for another host is not', async () => {
  const cursor = `${HF_MODELS_API}?search=q&cursor=abc`;
  const impl = fetchReturning([{ modelId: 'owner/more-1B-GGUF', tags: ['gguf'], downloads: 5 }]);
  const out = await readShopPage(cursor, { fetchImpl: impl, kind: 'text', limit: 100 });
  assert.equal(out.ok, true);
  assert.equal(impl.calls[0].url, cursor, 'the request is the cursor the host handed over, not a page number invented here');
  assert.deepEqual(out.rows.map(r => r.repo), ['owner/more-1B-GGUF']);

  const other = await readShopPage('https://evil.example/models', { fetchImpl: impl, kind: 'text' });
  assert.equal(other.ok, false, 'and a URL that is not this host is refused before it is fetched');
  assert.equal(other.rows.length, 0);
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
  // The search adds a way to find an id and no second way to load one. Pinned as text
  // because the wiring lives in a module no test can drive without a browser: what is
  // asserted is that the button calls the same two functions the paste box in Settings
  // calls, in the same order, so the two cannot disagree about what a chosen model
  // means. It lives in the AI panel since 1.4.7, not in Settings, and Settings keeps a
  // door into it rather than a copy of it.
  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(aiSrc, /from '\.\/ai-model-shop\.js'/, 'the search is imported by the AI panel');
  assert.match(aiSrc, /data-shop-pick=/, 'and its rows are buttons carrying a repository id');
  const at = aiSrc.indexOf('data-shop-pick');
  assert.ok(at > 0, 'the rows are drawn at all');
  const bound = aiSrc.indexOf("querySelectorAll('[data-shop-pick]')", at);
  assert.ok(bound > at, 'and what is drawn is bound to a handler');
  const handler = aiSrc.slice(bound, aiSrc.indexOf('function applyShopAnswer', bound));
  assert.match(handler, /kind === 'image' \? setCustomImageModel\(repo\) : setCustomTextModel\(repo\)/,
    'a pick is stored exactly where a pasted id is stored, for the kind of model it is');
  assert.match(handler, /setSelectedTextModel\(result\.model\.id\);/, 'and selected, as a pasted id is');
  assert.match(handler, /if \(!result\.ok\) \{/, 'with the refusal the store can return, rather than assuming it worked');
  assert.match(handler, /releaseImageEngine\(\);/,
    'and an image pick drops the engine that is resident, because it was built for other weights');

  const appSrc = fs.readFileSync('app.js', 'utf8');
  assert.ok(!/ai-model-shop/.test(appSrc), 'Settings does not import it: there is no second copy of the search');
  assert.match(appSrc, /'bite-open-model-search'/, 'it opens the one in Waffle AI instead');
});

test('the panel says what it is before it has been searched', () => {
  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(aiSrc, /id="waffle-ai-shop-q"/, 'there is a box to type into');
  assert.match(aiSrc, /id="waffle-ai-shop-go"/, 'and a button to press');
  assert.match(aiSrc, /id="waffle-ai-shop-results"/, 'and somewhere for the answer to go');
  assert.match(aiSrc, /searchHfModels\(/, 'which the search fills');
  const box = aiSrc.slice(aiSrc.indexOf('id="waffle-ai-model-modal"'));
  assert.match(box.slice(0, 2200), /Hugging Face/, 'the panel names the host it asks');
  assert.match(box.slice(0, 2200), /data-shop-kind="image"/,
    'and it says it searches image models too, because a picker that only found text models is why the image rows were not pickable');
  // Measured from the search box rather than from the top of the modal, because 1.4.9 put the
  // recommended-models block and the two notices above the search and the old window started
  // counting that as distance. What the assertion is for is unchanged: the way to report a model
  // that does not work belongs next to the box that finds one, so a visitor who searches, gets
  // nothing, and gives up is a visitor whose failure is never heard about.
  const shopAt = box.indexOf('id="waffle-ai-shop-q"');
  const reportAt = box.indexOf('Open an issue');
  assert.ok(shopAt > 0 && reportAt > shopAt,
    'with the way to report a model that does not work, after the search it belongs beside');
  assert.ok(reportAt - shopAt < 2400,
    `and near enough to be in the same card as it, not merely later in the file (${reportAt - shopAt} chars)`);

  // The caveat about a size is per row rather than a sentence on the card, because a
  // sentence at the top of a long list is read once and forgotten by row twenty. Every
  // row carries it instead, which is the version that cannot be missed.
  assert.equal(shopRowDetail({ downloads: 1200, billions: 7 }), '1,200 downloads · about 7B, read off the name',
    'a size that is a guess says it is a guess, next to the number');
  assert.equal(shopRowDetail({ downloads: 12, billions: null }), '12 downloads · size unknown until it loads',
    'and a name with no scale in it says nothing rather than guessing');
});
