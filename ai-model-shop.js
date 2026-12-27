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
 *    repository, and a page of repositories is that many requests before anybody
 *    has read a line of it. So the number on a row is read off the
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

/** The same host, for checking a cursor the host handed back before following it. */
export const HF_ORIGIN = 'https://huggingface.co';

/**
 * How many rows one request asks the host for.
 *
 * This is a page size and not a limit on the search, and the difference is the
 * point: the shop used to stop at twenty-four rows and there was no way past them,
 * which is a limit somebody chose about a host this repository does not control.
 * `readShopPage()` now reads the cursor the host hands back in its `Link` header,
 * so "More results" keeps going until the host runs out of models rather than until
 * a number written here runs out.
 *
 * A hundred per request rather than a thousand because each row becomes a button
 * with a size guess and a warning on it, and because one request that takes ten
 * seconds to answer is worse than four that take one.
 */
export const SHOP_PAGE = 100;

/**
 * The only two things this shop is allowed to search.
 *
 * Hugging Face hosts audio, embeddings, reinforcement learning, datasets and
 * spaces as well as models, and a search box that returns all of them is a search
 * box that returns rows this kitchen cannot load and cannot even name. So the kind
 * is not a preference the visitor sets: it is a constraint on the request, sent to
 * the host as `pipeline_tag`, and checked again on the way back in `shopRow()` —
 * because a host that ignores a parameter should not turn into a list of audio
 * models in a chat kitchen.
 *
 * Both kinds are asked for as GGUF. That is the shape the browser loaders here
 * read: WLlama takes a GGUF file for text, and the image engine takes weights it
 * can stream. A repository that publishes safetensors is refused even when it also
 * publishes GGUF, because a row whose files are mostly safetensors is a row whose
 * load is a coin toss, and the shop has no way to say which file it would get.
 */
export const SHOP_KINDS = {
  text: { pipelineTag: 'text-generation', label: 'Text models', what: 'chat with' },
  image: { pipelineTag: 'text-to-image', label: 'Image models', what: 'make pictures with' }
};

/** The kind a string names, or `'text'` for anything else. Never an unknown kind. */
export function shopKind(name) {
  return SHOP_KINDS[name] ? name : 'text';
}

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
 * The scale this kitchen's image engine is built around, in billions.
 *
 * Not a ceiling on curiosity but a statement about one engine: the image runner is a
 * WebGPU port of FLUX.2 Klein 4B, which streams roughly 3.3–5 GB of weights on a
 * first run and keeps them cached. Four is therefore the size that has a shape here,
 * and an image warning starts *above* it rather than at it — a text model at 4B is
 * past anything verified in a browser, while an image model at 4B is the verified one.
 */
export const SHOP_IMAGE_VERIFIED_BILLIONS = 4;

/**
 * The URL for one page of one search.
 *
 * `filter=gguf` asks the host for the repositories that are GGUF at all, which is
 * the only shape the browser loader can read; `pipeline_tag` narrows it to the kind
 * of model this kitchen can actually use, so an audio model or a dataset never
 * reaches a row; `sort=downloads` with `direction=-1` puts the most-used first,
 * because a model twenty thousand people downloaded is more likely to have a quant
 * that works than one downloaded twice. An empty query leaves `search` out rather
 * than sending `search=`, and that is the "what is there" list: the shop can open
 * on the most-downloaded GGUF models on the host without this repository naming a
 * single one of them.
 */
export function shopSearchUrl(query, { kind = 'text', limit = SHOP_PAGE } = {}) {
  const q = String(query ?? '').trim();
  const k = shopKind(kind);
  const params = new URLSearchParams();
  if (q) params.set('search', q);
  params.set('filter', 'gguf');
  params.set('pipeline_tag', SHOP_KINDS[k].pipelineTag);
  params.set('sort', 'downloads');
  params.set('direction', '-1');
  params.set('limit', String(limit));
  params.set('full', 'false');
  return `${HF_MODELS_API}?${params.toString()}`;
}

/**
 * The next page of a search, read out of the host's own `Link` header, or `''` when
 * there is none.
 *
 * The cursor is the host's and not ours: it encodes where the sort order was when
 * the page was cut, which is why following it is right and inventing `?p=2` would
 * not be. A header that is missing, malformed, or carries a `next` that is not a
 * URL all read as "no more results", because the alternative — a button that
 * refetches page one forever — is worse than a search that ends.
 */
export function nextFromLink(headerValue) {
  const value = String(headerValue ?? '');
  if (!value) return '';
  for (const part of value.split(',')) {
    const bits = part.split(';').map(s => s.trim());
    if (!/rel="?next"?$/i.test(bits[bits.length - 1] || '')) continue;
    const m = /^<([^>]+)>$/.exec(bits[0] || '');
    if (!m) continue;
    try {
      const url = new URL(m[1]);
      // Followed only to the host the search went to. A `Link` header pointing
      // somewhere else is a proxy's idea, not the host's, and the shop does not
      // fetch what a proxy suggests.
      return url.origin === HF_ORIGIN ? url.href : '';
    } catch {
      return '';
    }
  }
  return '';
}

/**
 * Whether a search answer is a GGUF repository and not a safetensors one.
 *
 * The request already asked for GGUF, and this is the check that a host ignoring
 * that request does not turn into rows nobody can load. A repository that carries
 * both tags is refused, which is the strict reading of "GGUF and not safetensors":
 * the loader picks a file out of the repository, and a repository holding two
 * formats is a repository where that pick can land on the wrong one.
 *
 * A row with no tags at all is accepted rather than dropped, because the host only
 * sends tags on some shapes of answer and dropping everything would report an empty
 * search for a search that worked.
 */
export function repoIsGgufOnly(raw) {
  const tags = Array.isArray(raw?.tags) ? raw.tags.map(t => String(t).toLowerCase()) : null;
  if (!tags || !tags.length) return true;
  if (tags.includes('safetensors')) return false;
  return tags.includes('gguf');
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
 *
 * The kind matters. Judging an image model by the text thresholds would warn about
 * the only engine this kitchen actually ships, because an image run is gigabytes on
 * WebGPU by nature; its reference point is the 4B port the runner is built on.
 */
export function hugeModelWarning(billions, kind = 'text') {
  if (!Number.isFinite(billions) || billions === null) return '';
  if (shopKind(kind) === 'image') {
    if (billions > SHOP_IMAGE_VERIFIED_BILLIONS) {
      return `About ${billions}B, read off the name. This kitchen's image engine is a WebGPU port of FLUX.2 Klein 4B and streams roughly 3.3–5 GB of weights on a first run, so a model bigger than that is not a shape the engine has. Picking it is an experiment rather than a picture, and the run will probably fail at load — which is worth reporting if it does.`;
    }
    return '';
  }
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
 * One search answer into one row, or `null` for an entry that is not a model this
 * kitchen could load.
 *
 * Three refusals, and each is a row that would have failed only after somebody had
 * chosen it. The id has to carry a slash: an owner and a name, because anything
 * else is a placeholder the host sometimes returns and a row that cannot be
 * resolved to files. The repository has to be GGUF and not safetensors, which is
 * what the loader can read. And when a kind was asked for, a row the host tagged as
 * some other kind of model is dropped rather than drawn — the request said
 * `pipeline_tag`, and a host that answered anyway should not get to put an audio
 * model in front of somebody who asked to chat.
 */
export function shopRow(raw, kind = null) {
  const repo = String(raw?.modelId ?? raw?.id ?? '').trim();
  if (!repo || !repo.includes('/')) return null;
  if (!repoIsGgufOnly(raw)) return null;
  const tag = String(raw?.pipeline_tag ?? raw?.pipelineTag ?? '').trim();
  if (kind && SHOP_KINDS[kind] && tag && tag !== SHOP_KINDS[kind].pipelineTag) return null;
  // The row's own kind, from the tag the host sent when it sent one and from the
  // kind that was asked for when it did not. Decided before the warning, because a
  // 4B is a warning for a chat model and the verified size for an image one.
  const rowKind = tag === SHOP_KINDS.image.pipelineTag ? 'image'
    : tag === SHOP_KINDS.text.pipelineTag ? 'text'
      : shopKind(kind);
  const billions = paramsFromName(repo);
  return {
    repo,
    kind: rowKind,
    pipelineTag: tag,
    downloads: Number.isFinite(raw?.downloads) ? raw.downloads : 0,
    likes: Number.isFinite(raw?.likes) ? raw.likes : 0,
    updated: String(raw?.lastModified ?? raw?.createdAt ?? '').slice(0, 10),
    billions,
    warning: hugeModelWarning(billions, rowKind)
  };
}

/**
 * Read one page of a search. Hands back `{ ok, rows, next, why }` rather than
 * throwing, because the caller is a card in a chat window and a card cannot render
 * an exception.
 *
 * `next` is the URL of the page after this one, taken from the host's own cursor,
 * and it is only offered when this page came back full: a short page means the host
 * ran out, and a "More results" button that refetches an empty page is a button that
 * lies.
 *
 * `fetchImpl` is the seam every test uses: this repository has no route to
 * huggingface.co from where it is tested, so the only way to check the URL it builds,
 * the rows it maps and the four ways it can fail is to hand it a fetch and read what
 * it asked for.
 */
export async function readShopPage(url, { fetchImpl, kind = 'text', limit = SHOP_PAGE, signal } = {}) {
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  const k = shopKind(kind);
  const asked = String(url ?? '');
  // The origin check `nextFromLink` already makes, made again at the boundary where a
  // request actually leaves the page. Both cursors arrive here as an argument, so this
  // is the difference between "we only follow the host's own links" and "we only fetch
  // the host" — and the second is the claim worth making, because a caller with a stale
  // or hand-built URL then fails here rather than sending somebody's search elsewhere.
  let origin = '';
  try {
    origin = new URL(asked).origin;
  } catch {
    origin = '';
  }
  if (origin !== HF_ORIGIN) {
    return { ok: false, kind: k, url: asked, rows: [], next: '', why: 'That is not a Hugging Face address, so this search did not fetch it. The search only ever asks one host.' };
  }
  if (!doFetch) {
    return { ok: false, kind: k, url: asked, rows: [], next: '', why: 'This browser has no fetch at all, so there is nothing to search with.' };
  }
  let res;
  try {
    res = await doFetch(asked, { signal, headers: { accept: 'application/json' } });
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { ok: false, kind: k, aborted: true, url: asked, rows: [], next: '', why: 'The search was stopped before it finished.' };
    }
    // Every unreachable host arrives as this same throw, and the four causes are not
    // distinguishable from inside the page. Saying "could not be reached" rather than
    // naming one of them is the honest version, and naming what would fix it is the
    // useful one.
    return {
      ok: false,
      kind: k,
      url: asked,
      rows: [],
      next: '',
      why: 'huggingface.co could not be reached from this page. From inside a browser that is CORS, a privacy extension, a firewall, a network that blocks it, or no network at all, and the four look identical from here: the request is refused before any status arrives. It is not a model problem and nothing else in the kitchen needs that host — what is missing is the list, not the AI.'
    };
  }
  if (!res?.ok) {
    const status = Number.isFinite(res?.status) ? res.status : 'no status';
    return {
      ok: false,
      kind: k,
      url: asked,
      rows: [],
      next: '',
      why: `huggingface.co answered ${status} for that search. A 429 means it was asked too often and settles on its own; a 401 would mean the host now wants a key, and this kitchen holds none.`
    };
  }
  let body;
  try {
    body = await res.json();
  } catch {
    return { ok: false, kind: k, url: asked, rows: [], next: '', why: 'The answer was not JSON, so there is nothing here to list. That is usually a proxy or a captive portal answering in place of the host.' };
  }
  if (!Array.isArray(body)) {
    return { ok: false, kind: k, url: asked, rows: [], next: '', why: 'The answer was not a list of models. The endpoint may have changed shape; what came back is not something this kitchen knows how to read.' };
  }
  const rows = [];
  for (const raw of body) {
    const row = shopRow(raw, k);
    if (row) rows.push(row);
  }
  const header = typeof res?.headers?.get === 'function' ? (res.headers.get('link') ?? res.headers.get('Link') ?? '') : '';
  const next = body.length >= limit ? nextFromLink(header) : '';
  return { ok: true, kind: k, url: asked, rows, next, why: '' };
}

/**
 * Search Hugging Face for models of one kind, first page.
 *
 * The kind is not optional in practice: a search with no kind is a search of every
 * model on the host, which is the thing this shop is not allowed to do. An unknown
 * or missing kind reads as text, because text is what this kitchen is for.
 */
export async function searchHfModels(query, opts = {}) {
  const asked = String(query ?? '').trim();
  const kind = shopKind(opts.kind);
  const limit = Number.isFinite(opts.limit) && opts.limit > 0 ? opts.limit : SHOP_PAGE;
  const url = shopSearchUrl(asked, { kind, limit });
  const page = await readShopPage(url, { ...opts, kind, limit });
  return { ...page, query: asked };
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

/* ------------------------------------------------------------------ */
/*  sorting the list, by size and by job                               */
/* ------------------------------------------------------------------ */

/**
 * The orders the shop offers, in the order the buttons stand.
 *
 * `downloads` is the host's own order and stays first: it is the answer to
 * "what does everybody else run", which is the question an empty search
 * box asks. The parameter orders answer "what fits", and sort a size that
 * could not be read off the name last — an unknown size is not a small
 * one, and a "fewest parameters" list that led with every model whose
 * name kept its scale secret would be lying in exactly the way
 * `paramsFromName` refuses to.
 */
export const SHOP_SORTS = [
  { id: 'downloads', label: 'Most downloaded' },
  { id: 'params-desc', label: 'Most parameters' },
  { id: 'params-asc', label: 'Fewest parameters' },
  { id: 'coding', label: 'Coding first' },
  { id: 'chatting', label: 'Chatting first' }
];

/** What a job is called on a row, for the chip the shop draws beside the name. */
export const SHOP_JOB_LABELS = {
  coding: 'Coding',
  chatting: 'Chatting',
  vision: 'Vision',
  image: 'Image',
  other: 'General'
};

/**
 * The job a row is for, read off its name — a guess, labelled as one.
 *
 * Nothing in a repository id says "I am for chatting" the way a file size
 * says its gigabytes, so this reads the words publishers actually put in
 * names: Coder, Code, Devstral and their kin for code; VL, Vision and
 * LLaVA for models that also see; an image pipeline tag for pictures.
 * Everything else text-shaped is chatting, which is the kitchen's own
 * default job and the least surprising thing to call a text model whose
 * name says nothing else. It is a sorting hint and a chip, never a gate:
 * a mistagged row is sorted oddly, not refused.
 */
export function shopJobOf(row) {
  const repo = String(row?.repo ?? row ?? '').toLowerCase();
  if (!repo) return 'other';
  if (row?.kind === 'image' || row?.pipelineTag === SHOP_KINDS.image.pipelineTag) return 'image';
  if (/vl|vision|llava|moondream|internvl|pixtral|multimodal/.test(repo)) return 'vision';
  if (/coder|coding|devstral|codestral|starcoder|codegeex|codegemma|deepseek-coder|(^|[-_/])code([-_/0-9.]|$)/.test(repo)) return 'coding';
  return 'chatting';
}

/**
 * The rows in the order asked for. A copy, always: the fetched order is the
 * host's, and "More results" appends to it, so sorting the stored array in
 * place would scramble the pages the cursor still has to walk.
 *
 * Ties break on downloads, because two models of the same size are still
 * not the same bet, and the one more people run has been run *somewhere*
 * working often enough to matter.
 */
export function sortShopRows(rows, sort = 'downloads') {
  const list = Array.isArray(rows) ? [...rows] : [];
  const byDownloads = (a, b) => (Number(b?.downloads) || 0) - (Number(a?.downloads) || 0);
  if (sort === 'params-desc' || sort === 'params-asc') {
    const dir = sort === 'params-desc' ? -1 : 1;
    return list.sort((a, b) => {
      const pa = a?.billions, pb = b?.billions;
      if (pa == null && pb == null) return byDownloads(a, b);
      if (pa == null) return 1;
      if (pb == null) return -1;
      return dir * (pa - pb) || byDownloads(a, b);
    });
  }
  if (sort === 'coding' || sort === 'chatting') {
    return list.sort((a, b) =>
      ((shopJobOf(b) === sort) - (shopJobOf(a) === sort)) || byDownloads(a, b));
  }
  return list.sort(byDownloads);
}
