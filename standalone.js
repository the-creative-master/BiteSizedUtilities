/**
 * One utility, as one HTML file, with no server behind it.
 *
 * The kitchen is a static site, so "download this tool" cannot mean "ask the
 * server to build it" — there is no server to ask. What it can mean is take the
 * two things the loaded page already has in hand, the bundled stylesheet and the
 * bundled script, and write them into one document that opens straight into a
 * single utility and needs nothing else to run.
 *
 * Three measurements decided the shape of this file, and they are worth keeping
 * next to the code because each one rules out an obvious design:
 *
 *   1. The bundle has no top-level `export`, but it does use `import.meta.url`
 *      four times. `import.meta` is a syntax error in a classic script, so the
 *      payload has to go in as `<script type="module">`. An inline module script
 *      fetches nothing, which is what makes it survivable from a `file:` page
 *      where a `src=` module would be refused outright — the reason index.html
 *      carries a whole panel explaining that a folder is not a server.
 *
 *   2. The bundled stylesheet contains zero external `url()` references; its one
 *      `url()` is already a `data:` URI. So the CSS inlines cleanly and the
 *      document it lands in has no dangling asset. The webfonts are a separate
 *      stylesheet and 684 kB of woff2 — not inlined, and the note says so rather
 *      than shipping a file that quietly renders in a different face than the
 *      one it was designed in.
 *
 *   3. The bundle reaches three sibling chunks by dynamic `import()`, plus the
 *      Python worker, plus the game catalogue. Those are network fetches at the
 *      moment they are used, and a downloaded file has no origin to fetch them
 *      from. So on-device AI, the CodeHub runtimes that load lazily, and Games &
 *      Fun do not work in the downloaded file. The catalogue carries no per-tool
 *      marker for any of that — its keys are id, name, description, cupboard,
 *      star, icon, colour — so the note is honest about the whole class of thing
 *      instead of guessing which tools are affected and getting some wrong.
 *
 * What this file is NOT is a per-utility bundle. It carries the whole kitchen's
 * code, because the kitchen ships as one bundle and splitting it 135 ways is a
 * build change, not a download change. The document opens into one utility and
 * offers one screen, and the note inside it says plainly that the rest of the
 * code is aboard. Calling that a "single utility file" without the caveat would
 * be the kind of claim this repository keeps a rough-edges list for.
 *
 * Everything here is pure or dependency-injected, so all of it can be driven by
 * `node --test` with no browser: the same reason the Studio's timeline moved into
 * studio-timeline.js. There is no Chromium in this environment, and a feature
 * whose only test needs one is a feature nobody can test here.
 */

/** The `<meta name>` that tells a booted kitchen it is a downloaded file. */
export const STANDALONE_META = 'bite-standalone';
/** Provenance metas: what it was made from and when. Neither is decorative. */
export const STANDALONE_VERSION_META = 'bite-standalone-version';
export const STANDALONE_MADE_META = 'bite-standalone-made';
/** Class put on <html>, statically in the file and again by app.js on boot. */
export const STANDALONE_CLASS = 'is-standalone';
/** Downloaded filename shape: bite-sized-<tool>.html */
export const FILE_PREFIX = 'bite-sized';
export const MAX_SLUG_LENGTH = 48;
/**
 * A fetched "bundle" smaller than this is not the kitchen. The real one is over a
 * megabyte; the guard exists so a 404 page or a dev-server stub is reported as
 * the wrong thing it is rather than being written into a file somebody keeps.
 */
export const MIN_BUNDLE_BYTES = 4096;

/* ------------------------------------------------------------------ sizing */

/**
 * Bytes as a person would say them. Base 1024 with one decimal from kB up,
 * because the number is on a button next to a download and "1072530 B" is not a
 * size anybody can feel. Non-finite and negative inputs say "unknown size"
 * rather than 0 B, since this repository's rule about invented values applies to
 * a file size too: a wrong number that looks measured is worse than no number.
 */
export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return 'unknown size';
  const KB = 1024, MB = KB * 1024, GB = MB * 1024;
  if (n >= GB) return `${(n / GB).toFixed(1)} GB`;
  if (n >= MB) return `${(n / MB).toFixed(1)} MB`;
  if (n >= KB) return `${(n / KB).toFixed(1)} kB`;
  return `${Math.round(n)} B`;
}

/* --------------------------------------------------------------- filenames */

/** An id turned into something safe to name a file with. */
export function slugifyToolId(toolId) {
  const slug = String(toolId ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');
  return slug || 'utility';
}

export function standaloneFilename(toolId) {
  return `${FILE_PREFIX}-${slugifyToolId(toolId)}.html`;
}

/* ---------------------------------------------------------------- escaping */

/**
 * Neutralise the one thing that can end an inline script early.
 *
 * `</script` inside the payload closes the element as far as the HTML parser is
 * concerned, no matter how deeply nested in a JS string it is, and everything
 * after it becomes page text. The fix is `<\/script`, which the parser does not
 * recognise and which JavaScript reads back as exactly `</script` — `\/` is an
 * escape for a character that needs no escaping, so the string value is
 * unchanged. That is what makes this safe to apply to code rather than to prose:
 * it cannot alter what the bundle does.
 *
 * `<!--` is escaped for the same reason and by the same value-preserving trick.
 * It is not actually a hazard inside a module script — HTML-like comments are a
 * classic-script accommodation — but the payload's script type is a decision
 * somebody may revisit, and the escape costs nothing.
 */
export function escapeInlineScript(code) {
  return String(code)
    .replace(/<\/(script)/gi, '<\\/$1')
    .replace(/<!--/g, '<\\!--');
}

/** The same hazard, same trick, for a `<style>` element. */
export function escapeInlineStyle(css) {
  return String(css).replace(/<\/(style)/gi, '<\\/$1');
}

/* ------------------------------------------------------- is this a bundle? */

/**
 * True when the fetched script is a built bundle rather than source modules.
 *
 * The dev server serves `./app.js`, which opens with `import './style.css'` and
 * imports a dozen siblings. Inlining that produces a file that cannot work, and
 * it fails in the confusing way — a downloaded HTML file with a syntax error in
 * it. So the text is checked for a statement-level `import`/`export` before it
 * is used. `import.meta` and `import(` are deliberately not matched: both are
 * fine in a bundle and both appear in this one.
 */
export function looksBundled(code) {
  const s = String(code ?? '');
  if (s.length < MIN_BUNDLE_BYTES) return false;
  const staticModuleStatement =
    /(^|\n)\s*(?:import\s+[\w*"'{]|import\s*\*\s*as\s|export\s+(?:default|const|let|var|function|class|async|\{|\*))/m;
  return !staticModuleStatement.test(s);
}

/** A built bundle lives in `/assets/` under a hashed name; source does not. */
export function assetUrlIsBuiltBundle(url) {
  return /(^|\/)assets\/[\w.-]+\.js(?:[?#]|$)/.test(String(url ?? ''));
}

export function assetUrlIsBuiltStyle(url) {
  return /(^|\/)assets\/[\w.-]+\.css(?:[?#]|$)/.test(String(url ?? ''));
}

/* ------------------------------------------------------------- the document */

/**
 * What the downloaded file cannot do, said in the file.
 *
 * Every line here is a measured fact about this build rather than a guess about
 * a tool: the bundle's three dynamic imports and the lazily loaded workers are
 * network fetches; the payload is the whole bundle; and storage on a `file:` page
 * belongs to that page. Generic-but-true beats specific-and-wrong, which is what
 * per-tool claims would be with no marker in the catalogue to hang them on.
 *
 * The webfont line is conditional because it is a fact about the file that was
 * just built and not about the build in general. When the five faces came aboard
 * it would be a lie, and a note that tells the truth about everything except
 * itself is worse than no note.
 *
 * @param {string} toolName
 * @param {{fonts?:number}} carried  how many `@font-face` rules are inside the file
 */
export function standaloneCaveats(toolName, { fonts = 0 } = {}) {
  const name = String(toolName ?? 'this utility');
  return [
    `It opens into ${name} and offers that one screen. The rest of the kitchen's code is aboard, because the kitchen ships as one bundle, but nothing else is reachable from here.`,
    'Anything fetched at the moment it is used — an on-device AI model, a lazily loaded CodeHub runtime, the game catalogue — has no server to ask from inside a file, so those parts will not run.',
    Number(fonts) > 0
      ? ''
      : 'The webfonts could not be read back from this page, so text falls back to the system face.',
    'Browser storage still works, but it belongs to this file and not to the site, so nothing saved in the kitchen is in here and nothing saved here reaches it.'
    // Filtered rather than built conditionally, so the list reads as the four
    // things that are true of any downloaded file and one of them is sometimes
    // not true of this one.
  ].filter(Boolean);
}

/**
 * The whole document, as a string.
 *
 * Deliberately built from scratch rather than by cloning index.html, because
 * index.html carries an inline snippet that reads a sessionStorage key and
 * `document.write`s the backup door. That snippet is a disguise whose entire
 * value depends on not being handed out, and a downloadable file is the one
 * place it would be copied, kept and shared. So the head here is written out
 * instead of inherited, and tests/standalone-html.test.js asserts the door's key
 * and page name appear nowhere in the result.
 */
export function standaloneDocument({
  toolId,
  toolName,
  cupboardName = '',
  css,
  js,
  iconSvg = '',
  fontCss = '',
  version = '',
  madeOn = '',
  caveats = null
}) {
  const name = String(toolName ?? toolId ?? 'Utility');
  const lines = caveats || standaloneCaveats(name);
  const icon = iconSvg
    ? `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(String(iconSvg))}">`
    : '';
  const where = cupboardName ? ` from the ${cupboardName} cupboard` : '';
  const made = madeOn ? `<meta name="${STANDALONE_MADE_META}" content="${escapeAttr(madeOn)}">` : '';
  const from = version ? `<meta name="${STANDALONE_VERSION_META}" content="${escapeAttr(version)}">` : '';

  return `<!doctype html>
<html lang="en" class="${STANDALONE_CLASS}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f5cb7d">
<meta name="${STANDALONE_META}" content="${escapeAttr(toolId ?? '')}">
${from}
${made}
<meta name="description" content="${escapeAttr(name)}${escapeAttr(where)} — one utility from BiteSized Utilities, as a single file.">
<title>${escapeText(name)} — BiteSized Utilities (one file)</title>
${icon}
<style>${escapeInlineStyle([fontCss, css].filter(Boolean).join('\n'))}</style>
</head>
<body style="margin:0;background:#eccd8f;color:#4f2f23;font-family:system-ui,sans-serif">
<details class="standalone-note">
<summary><strong>${escapeText(name)}</strong> — one file, no server${escapeText(madeOn ? `, made ${madeOn}` : '')}</summary>
<ul>${lines.map(line => `<li>${escapeText(line)}</li>`).join('')}</ul>
</details>
<div id="app"></div>
<div id="toast" role="status" aria-live="polite"></div>
<script>(function(){var el=document.getElementById('app');function show(msg){if(el&&!el.children.length){el.innerHTML='<div class="standalone-failed"><h2>This file could not start</h2><p>'+(msg||'The code inside it threw before the utility was built.')+'</p></div>';}}window.addEventListener('error',function(e){show(e.message);});window.addEventListener('unhandledrejection',function(e){show(e.reason&&e.reason.message?e.reason.message:String(e.reason||''));});})();</script>
<script type="module">${escapeInlineScript(js ?? '')}</script>
</body>
</html>
`;
}

function escapeAttr(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeText(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ------------------------------------------------------------------ reading */

/**
 * The tool id this document was downloaded for, or null.
 *
 * `knownIds` is the reason this is not a one-liner: a file can be edited, and a
 * meta naming a tool that does not exist would boot the kitchen into a blank
 * screen with no way back — the navigation is hidden, because that is the point
 * of the file. An unknown id is treated as no id at all, so the kitchen falls
 * back to being a kitchen.
 */
export function readStandaloneTarget(doc = globalThis.document, knownIds = null) {
  const meta = doc?.querySelector?.(`meta[name="${STANDALONE_META}"]`);
  const raw = String(meta?.getAttribute?.('content') ?? '').trim();
  if (!raw) return null;
  if (Array.isArray(knownIds) && !knownIds.includes(raw)) return null;
  return raw;
}

export function readStandaloneMeta(doc = globalThis.document) {
  const read = name => {
    const meta = doc?.querySelector?.(`meta[name="${name}"]`);
    return String(meta?.getAttribute?.('content') ?? '').trim();
  };
  return {
    toolId: read(STANDALONE_META),
    version: read(STANDALONE_VERSION_META),
    madeOn: read(STANDALONE_MADE_META)
  };
}

/** True when this document is a downloaded file rather than the served kitchen. */
export function isStandalone(doc = globalThis.document, knownIds = null) {
  return readStandaloneTarget(doc, knownIds) !== null;
}

/**
 * What the live page is actually serving itself from.
 *
 * Read off the document rather than hardcoded, because the built filenames are
 * hashed and change on every build, and because in dev there is no bundle to
 * find at all — which is the case `buildStandaloneFile` reports rather than
 * papering over.
 */
export function findKitchenAssets(doc = globalThis.document) {
  const attr = (sel, name) => [...(doc?.querySelectorAll?.(sel) ?? [])]
    .map(node => node.getAttribute?.(name) ?? '')
    .filter(Boolean);
  const js = attr('script[type="module"][src]', 'src').find(assetUrlIsBuiltBundle) || null;
  const css = attr('link[rel="stylesheet"][href]', 'href').find(assetUrlIsBuiltStyle) || null;
  const icon = attr('link[rel="icon"][href]', 'href')[0] || null;
  // The webfonts are a stylesheet too, and `assetUrlIsBuiltStyle` deliberately
  // does not match them, so they are found by their own name rather than by
  // accident. Two stylesheets with one selector between them is how a build hash
  // change ends up putting the wrong one in a file.
  const fonts = attr('link[rel="stylesheet"][href]', 'href')
    .find(href => /(^|\/)fonts\.css([?#]|$)/.test(href)) || null;
  return { js, css, icon, fonts };
}

/* ------------------------------------------------------------------- fonts */

/**
 * Bytes to base64, on either platform, because this module is imported by the
 * bundle and by Node tests and neither may assume the other's global.
 *
 * @param {Uint8Array|ArrayBuffer|null} bytes
 * @returns {string} '' when there is nothing to encode, or no way to encode it
 */
export function toBase64(bytes) {
  const u8 = bytes instanceof Uint8Array
    ? bytes
    : (bytes && typeof bytes === 'object' && bytes.byteLength != null ? new Uint8Array(bytes) : null);
  if (!u8 || !u8.length) return '';
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(u8).toString('base64');
  }
  if (typeof btoa === 'function') {
    // In chunks, because `apply` with 100k arguments is a stack overflow.
    let binary = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < u8.length; i += CHUNK) {
      binary += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
    }
    return btoa(binary);
  }
  return '';
}

/**
 * Resolves a stylesheet's own relative `url()` against the stylesheet, not
 * against the page. `./fonts/fonts.css` says `url(./fredoka-latin-600-normal.woff2)`,
 * and fetching that from the page's directory asks for a file that is not there —
 * which fails quietly, because a missing webfont is not an error a page reports.
 *
 * Textual rather than `new URL`, which needs an absolute base and the page's URLs
 * here are relative by design: the kitchen is served from a subdirectory and from
 * a disk, and `base: './'` is what makes both work.
 */
export function resolveAssetUrl(href, base) {
  const wanted = String(href ?? '').trim();
  if (!wanted) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(wanted) || wanted.startsWith('//') || wanted.startsWith('/')) return wanted;
  const dir = String(base ?? '').replace(/[^/]*$/, '');
  const segments = [];
  for (const segment of (dir + wanted).split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  }
  return (dir.startsWith('./') ? './' : '') + segments.join('/');
}

/** Every font file a stylesheet asks for, as `{ name, href }` in document order. */
export function fontFileUrls(cssText, sheetHref = '') {
  const found = [];
  for (const block of fontFaceBlocks(cssText)) {
    for (const match of block.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) {
      const href = String(match[2]).trim();
      if (!href || /^data:/i.test(href)) continue;
      found.push({ name: href.split(/[?#]/)[0].split('/').pop(), href: resolveAssetUrl(href, sheetHref) });
    }
  }
  return found;
}

function fontFaceBlocks(cssText) {
  return String(cssText ?? '').match(/@font-face\s*\{[^}]*\}/g) || [];
}

/**
 * Rewrites a `@font-face` stylesheet so it carries its own files.
 *
 * A downloaded file is opened from a disk, from a downloads folder, from
 * somebody's desktop — never from beside `fonts/`, so a stylesheet that says
 * `url(./fredoka-latin-600-normal.woff2)` is a stylesheet describing a font that
 * will not arrive. The text then falls back to whatever the machine has, and the
 * kitchen's whole look is its type, so the file arrives looking like a different
 * product than the page it was downloaded from.
 *
 * A face whose file could not be read is dropped rather than left pointing at a
 * missing file: an unresolvable `url()` in a `file:` page is a silent failure the
 * visitor cannot diagnose, and the fallback stack in the app's own CSS does the
 * same job honestly.
 *
 * @param {string} cssText       the stylesheet as served
 * @param {(name:string, href:string) => string} readBase64  the file, encoded
 * @returns {{css:string, faces:number, missing:string[]}}
 */
export function inlineFontFaces(cssText, readBase64) {
  const missing = [];
  const kept = [];
  for (const block of fontFaceBlocks(cssText)) {
    let whole = true;
    const rewritten = block.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (match, quote, href) => {
      const name = String(href).split(/[?#]/)[0].split('/').pop();
      const encoded = typeof readBase64 === 'function' ? readBase64(name, href) : '';
      if (!encoded) { whole = false; missing.push(name); return match; }
      return `url(data:font/woff2;base64,${encoded})`;
    });
    if (whole) kept.push(rewritten);
  }
  return { css: kept.join('\n'), faces: kept.length, missing: [...new Set(missing)] };
}

/* ----------------------------------------------------------------- building */

/** Why a download was refused, in words a person can act on. */
export const REFUSALS = {
  noBundle: 'This page is not serving a built bundle, so there is nothing to put in a file. The dev server hands out source modules one at a time; a downloaded copy needs the built kitchen.',
  noStyle: 'The stylesheet this page is using could not be found, so the file would arrive unstyled.',
  fetchFailed: 'The page could not read its own code back, so there is nothing to write into a file.',
  notBundled: 'What came back is source modules rather than one bundle, so a file made from it would not run. Build the kitchen first.',
  tooSmall: 'What came back is far too small to be the kitchen, so it is probably an error page. Nothing was written.'
};

/**
 * Fetch the page's own bundle and stylesheet and assemble the document.
 *
 * Every dependency is a parameter — fetch, the clock, the document — so the
 * whole path can be driven in jsdom with a fake fetch and a fixed date, which is
 * the only way any of this gets tested here.
 */
export async function buildStandaloneFile({
  toolId,
  toolName,
  cupboardName = '',
  assets = null,
  doc = globalThis.document,
  fetchImpl = null,
  version = '',
  now = new Date()
}) {
  const found = assets || findKitchenAssets(doc);
  const refuse = reason => ({ ok: false, reason, note: REFUSALS[reason] || reason });
  if (!found?.js) return refuse('noBundle');
  if (!found?.css) return refuse('noStyle');

  const get = fetchImpl || globalThis.fetch;
  if (typeof get !== 'function') return refuse('fetchFailed');

  let jsText = '', cssText = '', iconSvg = '';
  let fontCss = '', fontFaces = 0, fontBytes = 0, fontMissing = [];
  try {
    const [jsRes, cssRes] = await Promise.all([get(found.js), get(found.css)]);
    if (!jsRes?.ok || !cssRes?.ok) return refuse('fetchFailed');
    jsText = await jsRes.text();
    cssText = await cssRes.text();
    if (found.icon) {
      // The icon is a nicety, so a failure to read it is not a failure to build.
      try {
        const iconRes = await get(found.icon);
        if (iconRes?.ok) iconSvg = await iconRes.text();
      } catch { iconSvg = ''; }
    }
  } catch {
    return refuse('fetchFailed');
  }

  // The webfonts, read back and put inside the file. Best effort, like the icon
  // and unlike the bundle: a file that arrives in the system face is still the
  // utility, whereas a file that refuses to build is nothing. Five faces, about
  // 80 kB, roughly 107 kB once base64 has had its say — worth it because the
  // kitchen's whole look is its type, and a downloaded copy that does not have it
  // looks like a different product than the page it came from.
  if (found.fonts) {
    try {
      const sheetRes = await get(found.fonts);
      if (sheetRes?.ok) {
        const sheet = await sheetRes.text();
        const wanted = fontFileUrls(sheet, found.fonts);
        const read = await Promise.all(wanted.map(async face => {
          try {
            const res = await get(face.href);
            if (!res?.ok || typeof res.arrayBuffer !== 'function') return null;
            const bytes = new Uint8Array(await res.arrayBuffer());
            const base64 = toBase64(bytes);
            return base64 ? { name: face.name, base64, bytes: bytes.length } : null;
          } catch { return null; }
        }));
        const carried = new Map(read.filter(Boolean).map(face => [face.name, face.base64]));
        const inlined = inlineFontFaces(sheet, name => carried.get(name) || '');
        fontCss = inlined.css;
        fontFaces = inlined.faces;
        fontMissing = inlined.missing;
        fontBytes = read.filter(Boolean).reduce((total, face) => total + face.bytes, 0);
      }
    } catch {
      fontCss = ''; fontFaces = 0; fontBytes = 0; fontMissing = [];
    }
  }

  if (!looksBundled(jsText)) return refuse(jsText.length < MIN_BUNDLE_BYTES ? 'tooSmall' : 'notBundled');

  const html = standaloneDocument({
    toolId,
    toolName,
    cupboardName,
    css: cssText,
    js: jsText,
    iconSvg,
    fontCss,
    version,
    madeOn: isoDay(now)
  });
  const bytes = byteLength(html);
  return {
    ok: true,
    html,
    bytes,
    sizeLabel: formatBytes(bytes),
    filename: standaloneFilename(toolId),
    caveats: standaloneCaveats(toolName, { fonts: fontFaces }),
    fontFaces,
    fontMissing,
    payloadBytes: {
      js: byteLength(jsText),
      css: byteLength(cssText),
      icon: byteLength(iconSvg),
      // Counted in the bytes read rather than the bytes written: base64 is a
      // third larger again, and saying so here would make this number a fact
      // about an encoding rather than about the fonts.
      fonts: fontBytes
    }
  };
}

/** The line a button can show before you commit to a megabyte of download. */
export function describeStandaloneBuild(build) {
  if (!build?.ok) return build?.note || REFUSALS.fetchFailed;
  return `${build.filename} · ${build.sizeLabel} · one file, no server`;
}

export function isoDay(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function byteLength(text) {
  const s = String(text ?? '');
  // TextEncoder is present in every browser this site supports and in Node.
  if (typeof TextEncoder === 'function') return new TextEncoder().encode(s).length;
  return s.length;
}

/* --------------------------------------------------------------- downloading */

/**
 * Turn a built document into a file the visitor keeps.
 *
 * `createObjectURL`, `revokeObjectURL` and the anchor click are parameters, so a
 * test can watch the download happen without a browser and without leaving an
 * object URL alive — the leak that the Studio's export had, where every clip
 * added held a whole video file in memory for the life of the page.
 */
export function saveStandaloneFile(build, {
  doc = globalThis.document,
  createObjectURL = null,
  revokeObjectURL = null,
  onAnchor = null
} = {}) {
  if (!build?.ok) return { ok: false, note: build?.note || REFUSALS.fetchFailed };
  const makeUrl = createObjectURL || globalThis.URL?.createObjectURL;
  const dropUrl = revokeObjectURL || globalThis.URL?.revokeObjectURL;
  if (typeof makeUrl !== 'function' || typeof doc?.createElement !== 'function') {
    return { ok: false, note: 'This browser will not hand out a blob URL, so the file cannot be saved.' };
  }
  const blob = new Blob([build.html], { type: 'text/html;charset=utf-8' });
  const url = makeUrl(blob);
  const anchor = doc.createElement('a');
  anchor.href = url;
  anchor.download = build.filename;
  anchor.rel = 'noopener';
  // Never appended: a download anchor needs no place in the page, and appending
  // one leaves a node behind on every click.
  if (typeof onAnchor === 'function') onAnchor(anchor);
  else anchor.click();
  if (typeof dropUrl === 'function') dropUrl(url);
  return { ok: true, filename: build.filename, bytes: build.bytes, sizeLabel: build.sizeLabel };
}
