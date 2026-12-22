/**
 * The AI model shop: a search over Hugging Face instead of a menu written here.
 *
 * Until 1.4.7 the model picker offered twelve ids from a table in
 * waffle-browser-ai.js. The table is a good thing and it stays — it is the record
 * of which models this repository has verified, what their sizes were measured
 * against, and which files a deploy serves from its own origin — but it is a poor
 * answer to "what can I run?", because it is a list somebody wrote down once and
 * the answer changes every week on a host this repository does not control.
 *
 * So the picker searches. This module is the whole of that search: it builds one
 * URL, reads one JSON answer, and turns it into rows a person can choose from.
 * Choosing is not this module's business — a picked row is a repository id, and a
 * repository id already has a path through the kitchen: `setCustomTextModel()`
 * stores it, `resolveBestHFGguf()` walks the files the repository actually has for
 * the quant this kitchen prefers, and the loader refuses what does not fit. The
 * shop adds a way to find ids, not a second way to load them.
 *
 * Two things here are deliberately weaker than they look, and both are said out
 * loud wherever they reach a screen:
 *
 *  - The size of a model is not in the search answer. Hugging Face's list endpoint
 *    returns downloads, likes and dates; bytes would need one request per
 *    repository, and a list of twenty-four repositories is twenty-four requests
 *    before anybody has read a line of it. So the number on a row is read off the
 *    name — `Llama-3.2-1B` says 1 — and a row whose name says nothing says
 *    nothing. The real number arrives when the loader prices the file it picked,
 *    which is where the refusal lives anyway.
 *  - A search from inside a page can be refused before any code here sees it. CORS,
 *    a blocker, a firewall and no network all arrive as the same thrown fetch, and
 *    none of them is a model problem. The failure says so rather than reporting an
 *    empty list, because "no models matched" and "the host was unreachable" lead a
 *    person to two completely different conclusions.
 *
 * No DOM, no storage and no imports: every function here is driven by a test with a
 * fetch handed to it, which is the only way any of it can be checked from a
 * repository with no route to that host.
 */

/** The list endpoint. One host, one path, and no key: this is the public API. */
export const HF_MODELS_API = 'https://huggingface.co/api/models';

/**
 * How many rows a search returns.
 *
 * Twenty-four rather than a hundred because the answer is drawn as a list of
 * buttons inside a settings card, and a list long enough to need its own scroll
 * region inside a modal that already scrolls is a wall. It is also what the host is
 * asked for, so a search costs one request and not a page of them.
 */
export const SHOP_LIMIT = 24;

/**
 * Where the warnings start, in billions of parameters read off a name.
 *
 * The kitchen's own verified menu stops at 3B, and the heaviest thing anybody has
 * reported loading here is a 3B quant. Four is therefore "heavier than anything
 * this repository has seen work", and nine is "a gigabyte-scale file that a browser
 * heap is not going to hold" — the point past which choosing it is curiosity rather
 * than an attempt to chat. Both numbers are judgements about this kitchen, not
 * facts about Hugging Face, and the warning text says which it is making.
 */
export const SHOP_HEAVY_BILLIONS = 4;
export const SHOP_HUGE_BILLIONS = 9;

/**
 * The URL for one search.
 *
 * `filter=gguf` asks the host for the repositories that are GGUF at all, which is
 * the only shape the browser loader can read; `sort=downloads` with `direction=-1`
 * puts the most-used first, because a model twenty thousand people downloaded is
 * more likely to have a quant that works than one downloaded twice. An empty query
 * leaves `search` out rather than sending `search=`, and that is the "what is there"
 * list: the shop can open on the most-downloaded GGUF models on the host without
 * this repository naming a single one of them.
 */
export function shopSearchUrl(query, limit = SHOP_LIMIT) {
  const q = String(query ?? '').trim();
  const params = new URLSearchParams();
  if (q) params.set('search', q);
  params.set('filter', 'gguf');
  params.set('sort', 'downloads');
  params.set('direction', '-1');
  params.set('limit', String(limit));
  params.set('full', 'false');
  return `${HF_MODELS_API}?${params.toString()}`;
}

/**
 * How big a model looks, read off the name it was published under: billions of
 * parameters, or `null` when the name does not say.
 *
 * This is a guess and it is used as one. It reads the first number immediately
 * before a `b`, after the owner part of the id has been dropped, and nothing else:
 * `bartowski/Llama-3.2-1B-Instruct-GGUF` is 1, `Qwen2.5-7B-Instruct` is 7,
 * `gemma-2-9b` is 9, `Phi-3.5-mini` says nothing and gets `null`.
 *
 * Three ways it is wrong are worth naming, because a wrong size that looks measured
 * is worse than no size at all. `Mixtral-8x7B` reads 7 and is forty-seven in
 * practice, because the name says what each expert is and not what the file is. A
 * repository that puts the quant before the scale can read the wrong number. And a
 * name with no scale in it — most of the fine-tunes — reads nothing at all, which is
 * the honest answer and the reason a row says "size unknown" rather than guessing.
 */
export function paramsFromName(repo) {
  const name = String(repo ?? '').replace(/^[^/]*\//, '');
  const m = /(\d+(?:[.,]\d+)?)\s*[Bb](?![A-Za-z0-9])/.exec(name);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * What to tell somebody before they pick a model this big, or `''` when there is
 * nothing to warn about.
 *
 * The warning is about this kitchen and not about the model: a 70B is a fine model
 * and a browser tab is a small room. Both thresholds say what they are comparing
 * against, and the heavier one says what will probably happen, because a warning
 * that only says "large" leaves the reader to work out whether large means slow or
 * means impossible.
 */
export function hugeModelWarning(billions) {
  if (!Number.isFinite(billions) || billions === null) return '';
  if (billions >= SHOP_HUGE_BILLIONS) {
    return `About ${billions}B, read off the name. That is far past anything this kitchen has loaded: the weights alone are gigabytes, one WebAssembly heap has to hold them, and the answer here is usually a refusal or a load that never finishes. Pick it to find out, not to chat.`;
  }
  if (billions >= SHOP_HEAVY_BILLIONS) {
    return `About ${billions}B, read off the name — heavier than anything this repository has verified in a browser. It may load and it may not, and the number is a guess from the name rather than a file anybody measured.`;
  }
  return '';
}

/** `1.2M downloads` / `34,567 downloads` / `no downloads recorded`. */
export function formatShopDownloads(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return 'no downloads recorded';
  if (v >= 1_000_000) return `${Math.round(v / 100_000) / 10}M downloads`;
  return `${Math.round(v).toLocaleString('en-US')} downloads`;
}

/**
 * One search answer into one row, or `null` for an entry that is not a model
 * repository this kitchen could load.
 *
 * The id has to carry a slash: an owner and a name. Anything else is a placeholder
 * the host sometimes returns, and a row that cannot be resolved to files is a row
 * that fails only after somebody has chosen it.
 */
export function shopRow(raw) {
  const repo = String(raw?.modelId ?? raw?.id ?? '').trim();
  if (!repo || !repo.includes('/')) return null;
  const billions = paramsFromName(repo);
  return {
    repo,
    downloads: Number.isFinite(raw?.downloads) ? raw.downloads : 0,
    likes: Number.isFinite(raw?.likes) ? raw.likes : 0,
    updated: String(raw?.lastModified ?? raw?.createdAt ?? '').slice(0, 10),
    billions,
    warning: hugeModelWarning(billions)
  };
}

/**
 * Search. Hands back `{ ok, rows, why }` rather than throwing, because the caller is
 * a settings card and a card cannot render an exception.
 *
 * `fetchImpl` is the seam every test uses: this repository has no route to
 * huggingface.co from where it is tested, so the only way to check the URL it builds,
 * the rows it maps and the four ways it can fail is to hand it a fetch and read what
 * it asked for.
 */
export async function searchHfModels(query, { fetchImpl, limit = SHOP_LIMIT, signal } = {}) {
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  const asked = String(query ?? '').trim();
  const url = shopSearchUrl(asked, limit);
  if (!doFetch) {
    return { ok: false, query: asked, url, rows: [], why: 'This browser has no fetch at all, so there is nothing to search with.' };
  }
  let res;
  try {
    res = await doFetch(url, { signal, headers: { accept: 'application/json' } });
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { ok: false, aborted: true, query: asked, url, rows: [], why: 'The search was stopped before it finished.' };
    }
    // Every unreachable host arrives as this same throw, and the four causes are not
    // distinguishable from inside the page. Saying "could not be reached" rather than
    // naming one of them is the honest version, and naming what would fix it is the
    // useful one.
    return {
      ok: false,
      query: asked,
      url,
      rows: [],
      why: 'huggingface.co could not be reached from this page. From inside a browser that is CORS, a privacy extension, a firewall, a network that blocks it, or no network at all, and the four look identical from here: the request is refused before any status arrives. It is not a model problem and nothing else in the kitchen needs that host — what is missing is the list, not the AI.'
    };
  }
  if (!res?.ok) {
    const status = Number.isFinite(res?.status) ? res.status : 'no status';
    return {
      ok: false,
      query: asked,
      url,
      rows: [],
      why: `huggingface.co answered ${status} for that search. A 429 means it was asked too often and settles on its own; a 401 would mean the host now wants a key, and this kitchen holds none.`
    };
  }
  let body;
  try {
    body = await res.json();
  } catch {
    return { ok: false, query: asked, url, rows: [], why: 'The answer was not JSON, so there is nothing here to list. That is usually a proxy or a captive portal answering in place of the host.' };
  }
  if (!Array.isArray(body)) {
    return { ok: false, query: asked, url, rows: [], why: 'The answer was not a list of models. The endpoint may have changed shape; what came back is not something this kitchen knows how to read.' };
  }
  const rows = [];
  for (const raw of body) {
    const row = shopRow(raw);
    if (row) rows.push(row);
    if (rows.length >= limit) break;
  }
  return { ok: true, query: asked, url, rows, why: '' };
}

/**
 * What a row says about itself in one line, for a button that has room for one.
 *
 * Kept here rather than in the markup so a test can read the sentence the visitor
 * reads, and so the guess is labelled as a guess in the same breath as the number.
 */
export function shopRowDetail(row) {
  const size = row?.billions
    ? `about ${row.billions}B, read off the name`
    : 'size unknown until it loads';
  return `${formatShopDownloads(row?.downloads)} · ${size}`;
}
