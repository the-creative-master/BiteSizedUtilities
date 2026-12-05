/**
 * One utility, one HTML file, no server — and the reasons it is built the way it
 * is.
 *
 * Everything in standalone.js is pure or dependency-injected, so all of it runs
 * under `node --test` with no browser. That matters more here than elsewhere:
 * there is no Chromium in this environment, and 1.4S4 shipped a stale browser
 * assertion that hid among 25 environmental failures for a whole release. A
 * feature that can only be tested in a browser is, here, a feature that is not
 * tested.
 *
 * The tests parse the generated document with a real HTML parser rather than
 * with regular expressions, because the one way this feature can fail badly is
 * the payload terminating its own <script> element — and a regex cannot tell you
 * whether a parser agreed with you.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import {
  STANDALONE_META, STANDALONE_VERSION_META, STANDALONE_MADE_META, STANDALONE_CLASS,
  FILE_PREFIX, MAX_SLUG_LENGTH, MIN_BUNDLE_BYTES, REFUSALS,
  formatBytes, slugifyToolId, standaloneFilename, escapeInlineScript, escapeInlineStyle,
  looksBundled, assetUrlIsBuiltBundle, assetUrlIsBuiltStyle, standaloneCaveats,
  standaloneDocument, readStandaloneTarget, readStandaloneMeta, isStandalone,
  findKitchenAssets, buildStandaloneFile, describeStandaloneBuild, isoDay,
  saveStandaloneFile
} from '../standalone.js';

const ROOT = path.resolve(import.meta.dirname, '..');

/* ---------------------------------------------------------------- fixtures */

const FIXTURE_CSS = '.game-hud{display:flex}.kitchen-stage{padding:12px}.standalone-note{padding:9px 16px}';
const FIXTURE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14"/></svg>';

/** Shaped like the real thing: one line, `import.meta.url`, dynamic import(). */
function bundledFixture(extra = '') {
  const body = '(function(){const u=import.meta.url;import("./transformers.web-DpO2TyJx.js");console.log("kitchen",u);})();';
  return body + extra + 'q'.repeat(Math.max(0, MIN_BUNDLE_BYTES - body.length - extra.length + 64));
}

/** Shaped like the dev server's source: static imports at statement level. */
function sourceFixture() {
  const head = "import './style.css';\nimport { resolveTools } from './catalog.js';\nexport const x = 1;\n";
  return head + 'z'.repeat(MIN_BUNDLE_BYTES + 512);
}

function okResponse(text) {
  return { ok: true, status: 200, text: async () => text };
}

function fakeFetch(byUrl) {
  const calls = [];
  return {
    calls,
    impl: async url => {
      calls.push(url);
      if (!(url in byUrl)) return { ok: false, status: 404, text: async () => 'not found' };
      const value = byUrl[url];
      if (value instanceof Error) throw value;
      return okResponse(value);
    }
  };
}

function dom(html) {
  return new JSDOM(html).window.document;
}

/** The head a built kitchen actually serves, copied from dist/index.html's shape. */
const BUILT_PAGE = `<!doctype html><html><head>
<link rel="icon" href="./assets/favicon-DWao4_ZI.svg" type="image/svg+xml">
<link rel="manifest" href="./manifest.webmanifest">
<link rel="stylesheet" href="./fonts/fonts.css">
<script type="module" crossorigin src="./assets/app-CI7KWeN7.js"></script>
<link rel="stylesheet" crossorigin href="./assets/app-BfeSfejc.css">
</head><body><div id="app"></div></body></html>`;

/** And the head the dev server serves, which has no bundle in it at all. */
const DEV_PAGE = `<!doctype html><html><head>
<link rel="icon" href="./favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="./fonts/fonts.css">
<script type="module" src="./app.js"></script>
</head><body><div id="app"></div></body></html>`;

const BUILT_ASSETS = { js: './assets/app-CI7KWeN7.js', css: './assets/app-BfeSfejc.css', icon: './assets/favicon-DWao4_ZI.svg' };

/* ------------------------------------------------------------------ sizing */

test('a file size is said the way a person would say it', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(248), '248 B');
  assert.equal(formatBytes(1023), '1023 B');
  assert.equal(formatBytes(1024), '1.0 kB');
  assert.equal(formatBytes(1536), '1.5 kB');
  assert.equal(formatBytes(102_400), '100.0 kB');
  assert.equal(formatBytes(1_072_530), '1.0 MB');
  assert.equal(formatBytes(1_572_864), '1.5 MB');
  assert.equal(formatBytes(1_073_741_824), '1.0 GB');
});

test('a size that was never measured is not reported as zero', () => {
  // A wrong number that looks measured is worse than no number, and "0 B" on a
  // download that failed is exactly that.
  assert.equal(formatBytes(-1), 'unknown size');
  assert.equal(formatBytes(Number.NaN), 'unknown size');
  assert.equal(formatBytes(Number.POSITIVE_INFINITY), 'unknown size');
  assert.equal(formatBytes(undefined), 'unknown size');
  assert.equal(formatBytes('1024'), '1.0 kB', 'a numeric string is still a number');
  assert.equal(formatBytes('large'), 'unknown size');
});

/* --------------------------------------------------------------- filenames */

test('an id becomes a filename that cannot escape its own directory', () => {
  assert.equal(slugifyToolId('waffle-studio'), 'waffle-studio');
  assert.equal(slugifyToolId('Waffle Studio'), 'waffle-studio');
  assert.equal(slugifyToolId('JSON Validator'), 'json-validator');
  assert.equal(slugifyToolId('../../etc/passwd'), 'etc-passwd', 'dots and separators are folded away');
  assert.equal(slugifyToolId('a/b\\c'), 'a-b-c');
  assert.equal(slugifyToolId('   '), 'utility', 'an id with nothing in it still names a file');
  assert.equal(slugifyToolId(''), 'utility');
  assert.equal(slugifyToolId(null), 'utility');
  assert.equal(slugifyToolId(undefined), 'utility');
});

test('a long id is capped rather than truncated into a dash', () => {
  const slug = slugifyToolId('x'.repeat(120));
  assert.equal(slug.length, MAX_SLUG_LENGTH);
  const capped = slugifyToolId('a'.repeat(MAX_SLUG_LENGTH) + '---tail');
  assert.ok(capped.length <= MAX_SLUG_LENGTH);
  assert.ok(!capped.endsWith('-'), 'the cap does not leave a trailing separator');
});

test('the downloaded filename says where it came from', () => {
  assert.equal(standaloneFilename('waffle-studio'), `${FILE_PREFIX}-waffle-studio.html`);
  assert.equal(standaloneFilename('JSON Validator'), 'bite-sized-json-validator.html');
  for (const id of ['waffle-studio', '../../x', 'a b', '', null]) {
    const name = standaloneFilename(id);
    assert.ok(name.endsWith('.html'), name);
    assert.ok(!name.includes('/'), `${name} has no path separator in it`);
    assert.ok(!name.includes('\\'), name);
    assert.ok(!name.includes('..'), name);
    assert.ok(name.length > FILE_PREFIX.length + 5, name);
  }
});

/* ---------------------------------------------------------------- escaping */

test('a payload cannot end its own script element', () => {
  assert.equal(escapeInlineScript('a</script>b'), 'a<\\/script>b');
  assert.equal(escapeInlineScript('a</SCRIPT>b'), 'a<\\/SCRIPT>b');
  assert.equal(escapeInlineScript('a</ScRiPt >b'), 'a<\\/ScRiPt >b');
  assert.equal(escapeInlineScript('</script>'), '<\\/script>');
  assert.ok(!escapeInlineScript('x</script>y').includes('</script'));
  assert.equal(escapeInlineScript('a<!--b'), 'a<\\!--b');
});

test('escaping the payload cannot change what the payload does', () => {
  // This is the reason the escape is allowed to touch code at all: `\/` and `\!`
  // are escapes for characters that need none, so the string value survives. If
  // this ever stops holding, the download starts corrupting the kitchen.
  const original = 'const s = "a</script>b<!--c";';
  const escaped = escapeInlineScript(original);
  assert.notEqual(escaped, original, 'the escape really did something');
  assert.equal(new Function(`${escaped}
return s;`)(), 'a</script>b<!--c');
  const untouched = 'const n = 6 * 7; n';
  assert.equal(escapeInlineScript(untouched), untouched, 'ordinary code is left exactly alone');
});

test('a stylesheet cannot end its own style element', () => {
  assert.equal(escapeInlineStyle('a</style>b'), 'a<\\/style>b');
  assert.equal(escapeInlineStyle('a</STYLE>b'), 'a<\\/STYLE>b');
  assert.equal(escapeInlineStyle('.x{content:"a"}'), '.x{content:"a"}');
});

/* ------------------------------------------------------- is this a bundle? */

test('a built bundle is recognised, and so is source that is not one', () => {
  assert.equal(looksBundled(bundledFixture()), true);
  assert.equal(looksBundled(sourceFixture()), false, 'static imports mean the dev server, not a build');
  assert.equal(looksBundled('import "./style.css";' + 'z'.repeat(MIN_BUNDLE_BYTES)), false);
  assert.equal(looksBundled('export const a = 1;' + 'z'.repeat(MIN_BUNDLE_BYTES)), false);
  assert.equal(looksBundled('tiny'), false, 'a 404 page is not the kitchen');
  assert.equal(looksBundled(''), false);
  assert.equal(looksBundled(null), false);
});

test('import.meta and a lazy import() do not make a bundle look like source', () => {
  // Both appear in the real bundle: `import.meta.url` four times and three
  // dynamic imports of sibling chunks. Matching either would refuse every
  // download on the deployed site.
  const withMeta = `const u=import.meta.url;${'q'.repeat(MIN_BUNDLE_BYTES)}`;
  assert.equal(looksBundled(withMeta), true);
  const withLazy = `const m=await import("./esm-CoBfCN2M.js");${'q'.repeat(MIN_BUNDLE_BYTES)}`;
  assert.equal(looksBundled(withLazy), true);
  const indented = `\n  import("./x.js");\n${'q'.repeat(MIN_BUNDLE_BYTES)}`;
  assert.equal(looksBundled(indented), true);
});

test('built asset URLs are told apart from the dev server’s', () => {
  assert.equal(assetUrlIsBuiltBundle('./assets/app-CI7KWeN7.js'), true);
  assert.equal(assetUrlIsBuiltBundle('/assets/app-CI7KWeN7.js'), true);
  assert.equal(assetUrlIsBuiltBundle('assets/app-CI7KWeN7.js?v=2'), true);
  assert.equal(assetUrlIsBuiltBundle('./app.js'), false, 'the dev server serves source');
  assert.equal(assetUrlIsBuiltBundle('./assets/app-BfeSfejc.css'), false);
  assert.equal(assetUrlIsBuiltBundle(''), false);
  assert.equal(assetUrlIsBuiltBundle(null), false);
  assert.equal(assetUrlIsBuiltStyle('./assets/app-BfeSfejc.css'), true);
  assert.equal(assetUrlIsBuiltStyle('./fonts/fonts.css'), false, 'the webfonts are not the app stylesheet');
  assert.equal(assetUrlIsBuiltStyle('./assets/app-CI7KWeN7.js'), false);
});

/* ------------------------------------------------------------------ caveats */

test('the note inside the file states what the file cannot do', () => {
  const lines = standaloneCaveats('Waffle Studio');
  assert.ok(lines.length >= 3, 'there is more than one thing to say');
  for (const line of lines) {
    assert.match(line, /^[A-Z].*\.$/, `each line is a sentence: ${line}`);
  }
  const joined = lines.join(' ');
  assert.ok(joined.includes('Waffle Studio'), 'it names the utility it is inside');
  assert.ok(/one bundle/i.test(joined), 'it admits the whole kitchen is aboard');
  assert.ok(/no server|has no server/i.test(joined), 'it says why the fetched parts fail');
  assert.ok(/webfont/i.test(joined), 'it says the fonts are not in it');
  assert.ok(/storage/i.test(joined), 'it says storage belongs to the file');
});

test('the caveats are true of every utility, because none of them is per-utility', () => {
  // The catalogue has no marker for which tools need the network — its keys are
  // id, name, description, cupboard, star, icon, colour — so a per-tool claim
  // here would be invented. The same four lines are given for every utility.
  const a = standaloneCaveats('Calculator');
  const b = standaloneCaveats('Waffle Studio');
  assert.equal(a.length, b.length);
  assert.deepEqual(a.map(x => x.replace('Calculator', 'X')), b.map(x => x.replace('Waffle Studio', 'X')));
});

/* -------------------------------------------------------------- the document */

function makeDoc(overrides = {}) {
  return standaloneDocument({
    toolId: 'waffle-studio',
    toolName: 'Waffle Studio',
    cupboardName: 'Videography & Editing',
    css: FIXTURE_CSS,
    js: bundledFixture(),
    iconSvg: FIXTURE_ICON,
    version: '1.3.5',
    madeOn: '2026-12-04',
    ...overrides
  });
}

test('the document is a whole page that opens into one utility', () => {
  const html = makeDoc();
  const doc = dom(html);
  assert.match(html, /^<!doctype html>/);
  assert.equal(doc.documentElement.getAttribute('lang'), 'en');
  assert.ok(doc.documentElement.classList.contains(STANDALONE_CLASS), 'the chrome is hidden before any script runs');
  assert.equal(doc.querySelector('meta[charset]') !== null, true);
  assert.equal(doc.title, 'Waffle Studio — BiteSized Utilities (one file)');
  assert.equal(doc.querySelector(`meta[name="${STANDALONE_META}"]`).getAttribute('content'), 'waffle-studio');
  assert.equal(doc.querySelector(`meta[name="${STANDALONE_VERSION_META}"]`).getAttribute('content'), '1.3.5');
  assert.equal(doc.querySelector(`meta[name="${STANDALONE_MADE_META}"]`).getAttribute('content'), '2026-12-04');
  assert.ok(doc.querySelector('#app'), 'the kitchen boots into #app, so the file has one');
  assert.ok(doc.querySelector('#toast'), 'and the toast the download reports through');
});

test('the document depends on nothing outside itself', () => {
  const html = makeDoc();
  const doc = dom(html);
  // This is the whole claim of the feature, so it is asserted rather than
  // described: no script src, no stylesheet href, no manifest, no font, no
  // service worker, and the only href left is the inlined icon.
  assert.equal(doc.querySelectorAll('script[src]').length, 0);
  assert.equal(doc.querySelectorAll('link[rel="stylesheet"]').length, 0);
  assert.equal(doc.querySelectorAll('link[rel="manifest"]').length, 0);
  for (const link of doc.querySelectorAll('link[href]')) {
    assert.match(link.getAttribute('href'), /^data:/, `every link is inlined: ${link.getAttribute('href')}`);
  }
  // Everything before the payload is what this module wrote, so that is the part
  // these three can be asserted about: the bundle itself names './sw.js', and a
  // whole-document check would fail for a reason that is not a defect.
  const [head] = html.split('<script type="module">');
  assert.ok(!head.includes('fonts.css'), 'the webfonts are not linked, and the note says so');
  assert.ok(!head.includes('sw.js'), 'the document registers no worker of its own');
  assert.ok(!head.includes('manifest.webmanifest'), 'and installs no manifest');
  assert.equal(doc.querySelectorAll('style').length, 1);
  assert.ok(doc.querySelector('style').textContent.includes('.kitchen-stage'), 'the app stylesheet is really in it');
  assert.equal(doc.querySelectorAll('script[type="module"]').length, 1);
});

test('the document does not carry the backup door out of the kitchen', () => {
  // index.html opens with an inline snippet that reads a sessionStorage key and
  // document.writes the backup door. That disguise is worth exactly as much as
  // its address is secret, and a downloadable file is the one place it would be
  // copied, kept and forwarded. The head here is written out rather than
  // inherited, and this is the test that keeps it that way.
  const html = makeDoc();
  const source = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(source.includes('waffle-backup-door'), 'the served page still has its door snippet, so this is a real check');
  assert.ok(source.includes('document.write'), 'and that is how the snippet works');
  // Scoped to what this module writes, because the payload is not this module's to
  // police: the bundle already names the sessionStorage key (backup-cipher.js uses
  // it) and backup.html, and both are in the file every visitor downloads whether
  // or not they ever take a copy. document.write is the discriminator — one
  // occurrence in index.html, inside the door snippet, and none in the bundle — so
  // that one can be asserted about the whole document.
  const [head] = html.split('<script type="module">');
  assert.ok(!head.includes('waffle-backup-door'), 'the head this module writes has no door key in it');
  assert.ok(!head.includes('backup.html'), 'and does not name the page');
  assert.ok(!head.includes('sessionStorage'), 'nor read storage before the kitchen boots');
  assert.ok(!html.includes('document.write'), 'nothing in the file rewrites its own document');
});

test('a tool name with markup in it cannot break the document', () => {
  const html = makeDoc({ toolId: 'evil"tool', toolName: 'Evil "<script>alert(1)</script> & Co' });
  const doc = dom(html);
  assert.equal(doc.querySelectorAll('script').length, 2, 'still the fallback and the module, and no third');
  assert.equal(doc.querySelectorAll('script[type="module"]').length, 1);
  assert.equal(doc.title, 'Evil "<script>alert(1)</script> & Co — BiteSized Utilities (one file)',
    'the parsed title is the name back again, because it was escaped rather than injected');
  assert.ok(!/<title>[^<]*<script>/.test(html), 'the raw title holds entities, not markup');
  assert.equal(doc.querySelectorAll('script[type="module"]').length, 1, 'and the payload is still one script');
  const meta = doc.querySelector(`meta[name="${STANDALONE_META}"]`);
  assert.ok(meta, 'the marker survived a quote in the id');
});

test('the fallback in the file says what broke, without a console', () => {
  const html = makeDoc();
  assert.ok(html.includes('This file could not start'), 'a file opened from a folder has no console to read');
  assert.ok(html.includes("addEventListener('error'"), 'and it listens for the throw');
  assert.ok(html.includes('unhandledrejection'));
});

/* ----------------------------------------------------------------- reading */

test('a booted document reports which utility it was downloaded for', () => {
  const doc = dom(makeDoc());
  assert.equal(readStandaloneTarget(doc), 'waffle-studio');
  assert.equal(isStandalone(doc), true);
  assert.deepEqual(readStandaloneMeta(doc), {
    toolId: 'waffle-studio', version: '1.3.5', madeOn: '2026-12-04'
  });
});

test('the served kitchen reports that it is not a downloaded file', () => {
  assert.equal(readStandaloneTarget(dom(BUILT_PAGE)), null);
  assert.equal(isStandalone(dom(BUILT_PAGE)), false);
  assert.deepEqual(readStandaloneMeta(dom(BUILT_PAGE)), { toolId: '', version: '', madeOn: '' });
});

test('an id the catalogue does not have is treated as no id at all', () => {
  // A file can be edited. Booting into a tool that does not exist would leave a
  // blank screen whose navigation this mode has deliberately removed, so an
  // unknown id falls back to being a kitchen.
  const known = ['calculator', 'art-studio'];
  const doc = dom(makeDoc());
  assert.equal(readStandaloneTarget(doc, known), null, 'waffle-studio is not in this catalogue');
  assert.equal(readStandaloneTarget(dom(makeDoc({ toolId: 'calculator' })), known), 'calculator');
  assert.equal(isStandalone(doc, known), false);
  const blank = dom(`<!doctype html><html><head><meta name="${STANDALONE_META}" content="   "></head><body></body></html>`);
  assert.equal(readStandaloneTarget(blank), null, 'whitespace is not an id');
  assert.equal(readStandaloneTarget(dom('<!doctype html><html><body></body></html>')), null);
  assert.equal(readStandaloneTarget(null), null, 'and no document at all is not a downloaded file');
});

/* --------------------------------------- the payload cannot escape its tag */

test('a bundle containing </script> is inert inside the file', () => {
  // The failure this guards is the one that would be invisible locally and
  // catastrophic in the file: the HTML parser closes the script element early,
  // the rest of the bundle becomes page text, and the utility never boots.
  const hostile = bundledFixture('const marker="</script><div id=\'injected\'>pwned</div>";');
  const html = standaloneDocument({ toolId: 'calc', toolName: 'Calculator', css: FIXTURE_CSS, js: hostile });
  const doc = dom(html);
  assert.equal(doc.querySelectorAll('script[type="module"]').length, 1, 'one module script, not one plus a stray');
  assert.equal(doc.querySelector('#injected'), null, 'nothing from inside the payload became markup');
  const text = doc.querySelector('script[type="module"]').textContent;
  assert.ok(text.includes('<\\/script>'), 'the parser saw the escaped form');
  assert.ok(text.includes('injected'), 'and the payload is all still there');
  assert.ok(!html.includes('</script><div'), 'the raw sequence never reached the document');
});

/* ------------------------------------------------------------ asset finding */

test('the page is asked what it is serving, rather than being told', () => {
  // The built filenames are hashed and change on every build, so they are read
  // off the document. The webfont stylesheet has to be passed over: inlining it
  // would promise fonts the file does not contain.
  const found = findKitchenAssets(dom(BUILT_PAGE));
  assert.deepEqual(found, BUILT_ASSETS);
  const dev = findKitchenAssets(dom(DEV_PAGE));
  assert.equal(dev.js, null, 'the dev server has no bundle to put in a file');
  assert.equal(dev.css, null);
  assert.equal(found.css, './assets/app-BfeSfejc.css', 'not ./fonts/fonts.css');
});

test('a page with nothing recognisable in it reports nothing', () => {
  assert.deepEqual(findKitchenAssets(dom('<!doctype html><html><body></body></html>')), { js: null, css: null, icon: null });
  assert.deepEqual(findKitchenAssets(null), { js: null, css: null, icon: null });
});

/* ------------------------------------------------------------------ building */

const TOOL = { toolId: 'waffle-studio', toolName: 'Waffle Studio', cupboardName: 'Videography & Editing' };

test('a built kitchen downloads as one file', async () => {
  const js = bundledFixture('/* the kitchen */');
  const fetcher = fakeFetch({
    './assets/app-CI7KWeN7.js': js,
    './assets/app-BfeSfejc.css': FIXTURE_CSS,
    './assets/favicon-DWao4_ZI.svg': FIXTURE_ICON
  });
  const build = await buildStandaloneFile({
    ...TOOL, doc: dom(BUILT_PAGE), fetchImpl: fetcher.impl, version: '1.3.5', now: new Date('2026-12-04T09:00:00Z')
  });
  assert.equal(build.ok, true, build.note || '');
  assert.equal(build.filename, 'bite-sized-waffle-studio.html');
  assert.equal(build.sizeLabel, formatBytes(build.bytes));
  assert.ok(build.bytes > MIN_BUNDLE_BYTES);
  assert.deepEqual(build.payloadBytes, {
    js: new TextEncoder().encode(js).length,
    css: new TextEncoder().encode(FIXTURE_CSS).length,
    icon: new TextEncoder().encode(FIXTURE_ICON).length
  });
  assert.equal(fetcher.calls.length, 3, 'the bundle, the stylesheet and the icon, and nothing else');
  const doc = dom(build.html);
  assert.equal(readStandaloneTarget(doc), 'waffle-studio');
  assert.ok(doc.querySelector('script[type="module"]').textContent.includes('the kitchen'));
  assert.ok(doc.querySelector('style').textContent.includes('.kitchen-stage'));
  assert.equal(doc.querySelectorAll('script[src]').length, 0);
  assert.ok(build.html.includes('data:image/svg+xml,'), 'the icon is inlined, not linked');
  assert.equal(build.caveats.length, standaloneCaveats(TOOL.toolName).length);
});

test('the reported size counts bytes, not characters', async () => {
  // The note is 🧇-shaped kitchen: a size measured in characters would understate
  // a file full of them, and the number is on the button before the download.
  const js = bundledFixture('const waffle = "🧇🧇🧇";');
  const fetcher = fakeFetch({
    './assets/app-CI7KWeN7.js': js,
    './assets/app-BfeSfejc.css': FIXTURE_CSS + '/* 🧇 */',
    './assets/favicon-DWao4_ZI.svg': FIXTURE_ICON
  });
  const build = await buildStandaloneFile({ ...TOOL, doc: dom(BUILT_PAGE), fetchImpl: fetcher.impl, now: new Date('2026-12-04T09:00:00Z') });
  assert.equal(build.ok, true);
  assert.ok(build.bytes > build.html.length, 'multi-byte characters make the byte count exceed the character count');
  assert.equal(build.bytes, new TextEncoder().encode(build.html).length);
});

test('a dev server is refused in words, not handed a broken file', async () => {
  const build = await buildStandaloneFile({ ...TOOL, doc: dom(DEV_PAGE), fetchImpl: fakeFetch({}).impl });
  assert.equal(build.ok, false);
  assert.equal(build.reason, 'noBundle');
  assert.equal(build.note, REFUSALS.noBundle);
  assert.match(build.note, /dev server|source modules/i, 'it says what is missing and why');
});

test('a stylesheet that is not there is refused rather than dropped', async () => {
  const page = dom('<!doctype html><html><head><script type="module" src="./assets/app-x.js"></script></head><body></body></html>');
  const build = await buildStandaloneFile({ ...TOOL, doc: page, fetchImpl: fakeFetch({}).impl });
  assert.equal(build.ok, false);
  assert.equal(build.reason, 'noStyle');
});

test('a fetch that fails, or throws, is reported as the failure it is', async () => {
  const missing = await buildStandaloneFile({
    ...TOOL, assets: BUILT_ASSETS, fetchImpl: fakeFetch({}).impl
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'fetchFailed');
  assert.equal(missing.note, REFUSALS.fetchFailed);

  const throwing = await buildStandaloneFile({
    ...TOOL,
    assets: BUILT_ASSETS,
    fetchImpl: fakeFetch({
      './assets/app-CI7KWeN7.js': new Error('offline'),
      './assets/app-BfeSfejc.css': FIXTURE_CSS
    }).impl
  });
  assert.equal(throwing.ok, false);
  assert.equal(throwing.reason, 'fetchFailed');

  const noFetch = await buildStandaloneFile({ ...TOOL, assets: BUILT_ASSETS, fetchImpl: null });
  assert.equal(noFetch.ok, false, 'with no fetch at all there is nothing to build from');
});

test('source modules that arrive looking like a bundle are still refused', async () => {
  const fetcher = fakeFetch({
    './assets/app-CI7KWeN7.js': sourceFixture(),
    './assets/app-BfeSfejc.css': FIXTURE_CSS,
    './assets/favicon-DWao4_ZI.svg': FIXTURE_ICON
  });
  const build = await buildStandaloneFile({ ...TOOL, doc: dom(BUILT_PAGE), fetchImpl: fetcher.impl });
  assert.equal(build.ok, false);
  assert.equal(build.reason, 'notBundled');
  assert.match(build.note, /would not run/i);
});

test('something far too small to be the kitchen is not written to disk', async () => {
  const fetcher = fakeFetch({
    './assets/app-CI7KWeN7.js': '<!doctype html><title>404</title>',
    './assets/app-BfeSfejc.css': FIXTURE_CSS
  });
  const build = await buildStandaloneFile({ ...TOOL, doc: dom(BUILT_PAGE), fetchImpl: fetcher.impl });
  assert.equal(build.ok, false);
  assert.equal(build.reason, 'tooSmall');
  assert.match(build.note, /error page/i);
});

test('an icon that cannot be read does not stop the download', async () => {
  const fetcher = fakeFetch({
    './assets/app-CI7KWeN7.js': bundledFixture(),
    './assets/app-BfeSfejc.css': FIXTURE_CSS,
    './assets/favicon-DWao4_ZI.svg': new Error('gone')
  });
  const build = await buildStandaloneFile({ ...TOOL, doc: dom(BUILT_PAGE), fetchImpl: fetcher.impl });
  assert.equal(build.ok, true, 'the icon is a nicety, so its absence is not a failure');
  assert.equal(build.payloadBytes.icon, 0);
  assert.ok(!build.html.includes('data:image/svg+xml,'));
});

test('the line a button can show before you commit to a megabyte', async () => {
  const fetcher = fakeFetch({
    './assets/app-CI7KWeN7.js': bundledFixture(),
    './assets/app-BfeSfejc.css': FIXTURE_CSS,
    './assets/favicon-DWao4_ZI.svg': FIXTURE_ICON
  });
  const build = await buildStandaloneFile({ ...TOOL, doc: dom(BUILT_PAGE), fetchImpl: fetcher.impl });
  const line = describeStandaloneBuild(build);
  assert.equal(line, `${build.filename} · ${build.sizeLabel} · one file, no server`);
  assert.ok(line.includes('bite-sized-waffle-studio.html'));
  assert.equal(describeStandaloneBuild({ ok: false, note: REFUSALS.noBundle }), REFUSALS.noBundle);
  assert.equal(describeStandaloneBuild(null), REFUSALS.fetchFailed);
});

test('the date on the file is the day it was made', () => {
  assert.equal(isoDay(new Date('2026-12-04T23:59:00Z')), '2026-12-04');
  assert.equal(isoDay(new Date('2026-01-01T00:00:00Z')), '2026-01-01');
  assert.equal(isoDay(new Date('nonsense')), '', 'an invalid date is left out rather than printed as NaN');
  const built = makeDoc({ madeOn: '' });
  assert.ok(!built.includes(STANDALONE_MADE_META), 'and then the meta is not rendered at all');
});

/* --------------------------------------------------------------- saving it */

test('the file is handed to the browser and the object URL is given back', async () => {
  const fetcher = fakeFetch({
    './assets/app-CI7KWeN7.js': bundledFixture(),
    './assets/app-BfeSfejc.css': FIXTURE_CSS,
    './assets/favicon-DWao4_ZI.svg': FIXTURE_ICON
  });
  const build = await buildStandaloneFile({ ...TOOL, doc: dom(BUILT_PAGE), fetchImpl: fetcher.impl });
  const document = dom('<!doctype html><html><body></body></html>');
  const made = [], revoked = [];
  let clicked = 0;
  const saved = saveStandaloneFile(build, {
    doc: document,
    createObjectURL: blob => { made.push(blob); return `blob:kitchen/${made.length}`; },
    revokeObjectURL: url => revoked.push(url),
    onAnchor: anchor => { clicked++; anchor.dispatchEvent(new anchor.ownerDocument.defaultView.Event('click')); }
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.filename, build.filename);
  assert.equal(saved.bytes, build.bytes);
  assert.equal(made.length, 1);
  assert.equal(made[0].type, 'text/html;charset=utf-8');
  assert.equal(made[0].size, build.bytes, 'the blob is the size the button promised');
  assert.equal(clicked, 1);
  assert.deepEqual(revoked, ['blob:kitchen/1'], 'revoked exactly once — the leak the Studio export had');
  const anchor = document.querySelector('a');
  assert.equal(anchor, null, 'the anchor is never appended, so no node is left behind per click');
});

test('a refused build is not turned into an empty file', () => {
  const document = dom('<!doctype html><html><body></body></html>');
  const saved = saveStandaloneFile({ ok: false, note: REFUSALS.noBundle }, { doc: document, createObjectURL: () => 'blob:x' });
  assert.equal(saved.ok, false);
  assert.equal(saved.note, REFUSALS.noBundle);
  assert.equal(document.querySelector('a'), null);
  // Node has URL.createObjectURL, so injecting null would not reach the guard:
  // a document that cannot make an anchor is the case with no way out.
  const noUrl = saveStandaloneFile({ ok: true, html: '<p>x</p>', bytes: 9, filename: 'bite-sized-x.html' }, {
    doc: {}, createObjectURL: null, revokeObjectURL: null
  });
  assert.equal(noUrl.ok, false);
  assert.match(noUrl.note, /blob URL/i);
});

/* ------------------------------------------------------- the wiring around it */

test('app.js boots a downloaded file into its one utility', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(src, /from '\.\/standalone\.js'/, 'the kitchen imports the module that builds the file');
  assert.match(src, /const STANDALONE_TOOL = readStandaloneTarget\(document, TOOLS\.map\(item => item\.id\)\)/,
    'the marker is read once, against the catalogue, before anything renders');
  assert.match(src, /document\.documentElement\.classList\.add\(STANDALONE_CLASS\)/);
  assert.match(src, /if \(STANDALONE_TOOL\) openTool\(STANDALONE_TOOL\);\s*\n\s*else route\(\);/,
    'it opens the one utility instead of routing');
  assert.match(src, /class="standalone-failed"/, 'a failure is put on the page, not in a console');
});

test('a downloaded file registers nothing and fetches nothing on boot', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(src, /if \(!STANDALONE_TOOL && 'serviceWorker' in navigator/,
    'no service worker: a file on a disk has no origin to register against');
  assert.match(src, /if \(!STANDALONE_TOOL\) setTimeout\(\(\) => \{\s*\n\s*if \(typeof requestIdleCallback === 'function'\) \{\s*\n\s*requestIdleCallback\(kickAutoPrecache/,
    'no model pre-cache nobody asked for');
  assert.match(src, /if \(!STANDALONE_TOOL\) setTimeout\(\(\) => \{ try \{ warmupWaffleAI\(\); \} catch \{\} \}, 800\)/,
    'and no AI warm-up');
});

test('the download button is in the utility’s corner, and not inside a file', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(src, /data-download-standalone="\$\{id\}"/, 'one button per utility, in the window header');
  assert.match(src, /aria-label="Download \$\{esc\(t\.name\)\} as one HTML file"/, 'it says what it does');
  assert.match(src, /\$\{STANDALONE_TOOL \? '' : `<button type="button" class="gbtn standalone-btn"/,
    'a file has no bundle left to read back, so it gets no download button');
  assert.match(src, /\$\{STANDALONE_TOOL \? '' : `<button type="button" class="window-close-x"/,
    'and nothing to close into, so no close button either');
  assert.match(src, /root\.querySelectorAll\('\[data-download-standalone\]'\)\.forEach\(b => \{\s*\n\s*b\.onclick = \(\) => \{ downloadUtilityAsFile\(b\.dataset\.downloadStandalone, b\); \};/,
    'the button is wired where every other action is');
  assert.match(src, /async function downloadUtilityAsFile\(toolId, button\)/);
  assert.match(src, /button\.disabled = true/, 'it cannot be clicked twice into two files');
  assert.match(src, /toast\(saved\.ok \? describeStandaloneBuild\(build\) : saved\.note\)/,
    'the outcome is reported either way, including the refusal');
});

test('the stylesheet hides the kitchen chrome a file does not have', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.match(css, /\.is-standalone \.game-hud \{\s*\n\s*display: none;/, 'the nav is real markup, so the selector is real');
  assert.match(css, /\.standalone-note \{/, 'the note is styled by the stylesheet the file inlines');
  assert.match(css, /\.standalone-failed \{/);
  assert.match(css, /\.console-log-btn,\n[\s\S]{0,300}\.standalone-btn \{\n\s*width: 42px;/,
    'two buttons in one row share one size');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert.match(src, /<nav class="game-nav"/, 'and .game-nav sits inside the .game-hud that gets hidden');
  assert.match(src, /<header class="game-hud">/);
});

/**
 * The same thing with the real artefacts rather than fixtures: read dist/index.html,
 * let findKitchenAssets pick the hashed filenames out of it, serve the two files
 * from disk, and check that what comes out the other end is the kitchen, byte for
 * byte. A fixture can be shaped to pass; a megabyte of minified bundle cannot.
 */
test('what a downloaded copy adds to the code that is already public', t => {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    t.skip('no build in dist/ — this compares the built bundle with the built page');
    return;
  }
  const assets = path.join(dist, 'assets');
  const js = fs.readFileSync(path.join(assets, fs.readdirSync(assets).find(f => /^app-.*\.js$/.test(f))), 'utf8');
  const page = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  // Not asserted about the bundle, and the reason is worth keeping: the release
  // note describes this check, the notes ship inside the bundle, so the phrase is
  // in there as prose in a string literal. That falsified the first version of
  // this assertion without making anything less safe, which is the sign of a test
  // measuring the wrong thing. What matters is what index.html does and what the
  // module that builds a file emits — and the emitted document is checked in the
  // two tests above, scoped to the part of it this module writes.
  assert.equal(page.split('document.write').length - 1, 1, 'index.html does it exactly once, in the door snippet');
  assert.ok(js.includes('waffle-backup-door'),
    'the key name is already in the bundle everybody downloads, so a copy adds nothing to it');
});

test('a real build assembles into a file that still contains the whole bundle', async t => {
  const dist = path.join(ROOT, 'dist');
  const assets = path.join(dist, 'assets');
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    t.skip('no build in dist/ — CI runs the suite before it builds, so this one only fires locally');
    return;
  }
  const page = dom(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'));
  const found = findKitchenAssets(page);
  assert.ok(found.js && found.css, `the built page names both: ${JSON.stringify(found)}`);
  const read = url => fs.readFileSync(path.join(dist, url.replace(/^\.\//, '')), 'utf8');
  const js = read(found.js);
  const css = read(found.css);
  const fetcher = fakeFetch({
    [found.js]: js,
    [found.css]: css,
    ...(found.icon ? { [found.icon]: read(found.icon) } : {})
  });
  const build = await buildStandaloneFile({
    toolId: 'waffle-studio',
    toolName: 'Waffle Studio',
    cupboardName: 'Videography & Editing',
    doc: page,
    fetchImpl: fetcher.impl,
    version: '1.3.5',
    now: new Date('2026-12-04T09:00:00Z')
  });
  assert.equal(build.ok, true, build.note || '');
  assert.equal(build.filename, 'bite-sized-waffle-studio.html');
  assert.equal(build.sizeLabel, formatBytes(build.bytes));
  assert.ok(build.bytes > js.length, 'the file is bigger than the bundle it carries');

  const doc = dom(build.html);
  assert.equal(readStandaloneTarget(doc, ['waffle-studio']), 'waffle-studio');
  const payload = doc.querySelector('script[type=\"module\"]').textContent;
  assert.equal(payload.replace(/<\\!--/g, '<!--'), js,
    'the bundle comes back out of the file exactly as it went in, so nothing a parser did changed it');
  assert.equal(doc.querySelector('style').textContent, css.replace(/<\\\/(style)/gi, '<$1'),
    'and so does the stylesheet');
  assert.equal(doc.querySelectorAll('script[src]').length, 0);
  assert.equal(doc.querySelectorAll('link[rel=\"stylesheet\"]').length, 0);
  const [head] = build.html.split('<script type="module">');
  assert.ok(!head.includes('document.write'), 'the door bootstrap stays in index.html');
  assert.ok(!head.includes('waffle-backup-door') && !head.includes('sessionStorage'),
    'and with the real bundle aboard, the part this module wrote is still clean');
});

test('the built bundle really is inlineable, when there is a build to look at', t => {
  const assets = path.join(ROOT, 'dist', 'assets');
  if (!fs.existsSync(assets)) {
    t.skip('no build in dist/ — CI runs the suite before it builds, so this one only fires locally');
    return;
  }
  const jsFile = fs.readdirSync(assets).find(f => /^app-.*\.js$/.test(f));
  const cssFile = fs.readdirSync(assets).find(f => /^app-.*\.css$/.test(f));
  assert.ok(jsFile && cssFile, 'the build produced the two files this feature reads back');
  const js = fs.readFileSync(path.join(assets, jsFile), 'utf8');
  const css = fs.readFileSync(path.join(assets, cssFile), 'utf8');
  assert.equal(looksBundled(js), true, 'the real bundle passes the guard that refuses source');
  assert.ok(!/<\/script/i.test(js), 'nothing in it can end its own script element');
  const htmlComments = (js.match(/<!--/g) || []).length;
  const escapedReal = escapeInlineScript(js);
  assert.equal(escapedReal.replace(/<\\!--/g, '<!--'), js,
    'escaping touches only the HTML-comment sequences, and puts back exactly what it touched');
  assert.equal((escapedReal.match(/<\\!--/g) || []).length, htmlComments,
    'one escape per comment, so nothing else in a megabyte of code was altered');
  assert.ok(!/<\/style/i.test(css), 'nor in the stylesheet');
  assert.equal(/url\((?!["']?data:)/.test(css), false, 'the app CSS has no external asset to dangle');
  assert.ok(/import\.meta/.test(js), 'which is why the payload must be a module script, not a classic one');
});
