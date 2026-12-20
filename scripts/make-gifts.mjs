#!/usr/bin/env node
/**
 * Wraps the four days of gifts.
 *
 * Read this before running it, because what it does is deliberately one-way.
 *
 * The plaintext of each gift lives in `gift-src/`, which is NOT in the
 * repository — `.gitignore` says so, and the reason is written there. What this
 * script writes into `public/gifts/` is ciphertext, and ciphertext is what gets
 * committed. So GitHub holds four files that do not read as anything, the site
 * decodes them at runtime with a key derived from the origin it is served from,
 * and a clone of this repository cannot: it has the ciphertext and no plaintext,
 * and the key it would derive from `localhost` is not the key these were wrapped
 * with.
 *
 * That is a door and not a vault, in exactly the sense `backup-cipher.js` means
 * when it says the same about the backup kitchen. A static site has nowhere to
 * keep a secret: the derivation ships in the bundle beside the ciphertext, and
 * anybody who reads that bundle can work the key out. What this buys is that the
 * gifts are not sitting in plain text in the repository for anybody browsing the
 * source to take, and that the four files on GitHub are useless on their own.
 *
 * Usage:
 *   node scripts/make-gifts.mjs                 wrap all four into public/gifts/
 *   node scripts/make-gifts.mjs --check         decode what is committed and compare
 *   node scripts/make-gifts.mjs --origin URL    wrap for a different origin
 *   node scripts/make-gifts.mjs --out DIR       write somewhere else
 *
 * `--check` is the mode that matters after the event source has been edited: it
 * decodes the committed ciphertext and says whether it still matches, which is
 * how you find out that a gift in the repository is stale without having the
 * plaintext to compare against.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeGift, decodeGift, giftKey, giftHeader, siteRoot, ordinal, GIFTS, SITE_ORIGIN } from '../event-gifts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT, 'gift-src');
const SHARED_CSS = path.join(SRC_DIR, 'gift.css');
const TOOLS_MATH = path.join(ROOT, 'tools-math-numbers.js');
const FONT_DIR = path.join(ROOT, 'public', 'fonts');

/** Which source file makes which gift, in the order the tree lists them. */
const SOURCES = {
  'train-track': 'day-1.html',
  'snowy-calc-1900-rightside': 'day-2.html',
  snowthrow: 'day-3.html',
  'snow-physics': 'day-4.html'
};

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const CHECK = process.argv.includes('--check');
const ORIGIN = arg('origin', SITE_ORIGIN);
// `gift.file` is the path the site serves it at, relative to the site root, and
// public/ is the directory Vite copies verbatim into dist/. So the two differ by
// exactly that prefix, and the check mode has to look in the right one.
const PUBLIC_DIR = path.join(ROOT, 'public');
const OUT_DIR = path.resolve(arg('out', path.join(PUBLIC_DIR, 'gifts')));

function die(msg) {
  console.error(`[gifts] ${msg}`);
  process.exit(1);
}

function read(p, what) {
  if (!fs.existsSync(p)) die(`${what} is missing: ${path.relative(ROOT, p)}\n` +
    'The gift sources are not in the repository on purpose. If you do not have them,\n' +
    'you cannot re-wrap a gift, and the committed ciphertext is all there is.');
  return fs.readFileSync(p, 'utf8');
}

/* ---------------------------------------------------------------------------
   Lifting the calculator's maths engine out of tools-math-numbers.js.

   The day-2 gift is the kitchen's 1900 chassis with the keypad on the right,
   and it is only honest to call it that if it does the same arithmetic. A gift
   document is opened from a blob URL, so it cannot import anything: the engine
   has to travel inside it. Copying it by hand would drift the first time the
   calculator was fixed, so it is lifted out of the real file at wrap time, by
   name, and the test suite compares what is in the ciphertext against what is
   in the source.
   --------------------------------------------------------------------------- */

/**
 * The whole of a top-level function declaration, found by matching braces.
 *
 * The body brace is not the first brace after the name. `evalExpression` is
 * declared `function evalExpression(source, { degrees = false, xValue = null } =
 * {})`, so the first `{` is inside the parameter list, and counting from there
 * lifts about a ninth of the function and stops. The parameter list has to be
 * walked to its closing `)` first.
 */
function liftFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) die(`tools-math-numbers.js has no \`function ${name}(\` to lift`);
  let i = source.indexOf('(', start);
  if (i < 0) die(`\`function ${name}\` has no parameter list`);
  let parens = 0;
  for (; i < source.length; i++) {
    if (source[i] === '(') parens++;
    else if (source[i] === ')') { parens--; if (parens === 0) { i++; break; } }
  }
  if (parens !== 0) die(`\`function ${name}\` has unbalanced parentheses`);
  const open = source.indexOf('{', i);
  if (open < 0) die(`\`function ${name}\` has no body after its parameter list`);
  let depth = 0;
  let inStr = null;
  let inLine = false;
  let inBlock = false;
  // Character by character rather than by regex: this source contains template
  // literals, regex literals and strings full of braces, and a regex that
  // strips comments from JavaScript is not a thing that can be written safely.
  for (let i = open; i < source.length; i++) {
    const c = source[i];
    const next = source[i + 1];
    if (inLine) { if (c === '\n') inLine = false; continue; }
    if (inBlock) { if (c === '*' && next === '/') { inBlock = false; i++; } continue; }
    if (inStr) {
      if (c === '\\') { i++; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '/' && next === '/') { inLine = true; i++; continue; }
    if (c === '/' && next === '*') { inBlock = true; i++; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  die(`\`function ${name}\` has unbalanced braces — the lift gave up rather than guessing`);
}

function calcEngine() {
  const src = read(TOOLS_MATH, 'the maths cupboard');
  const parts = ['numberText', 'integerCheck', 'evalExpression'].map(n => liftFunction(src, n));
  // `evalExpression` reads PI, and PI is a module-level const rather than
  // Math.PI at the call sites, so it travels too.
  const pi = src.match(/^const PI = Math\.PI;$/m);
  if (!pi) die('tools-math-numbers.js no longer says `const PI = Math.PI;`');
  // Not re-indented. The lift is byte-for-byte what is in the cupboard file, so
  // a test can compare the two directly and so a fix to the parser lands in the
  // gift unchanged; prettifying it here would be the thing that let the two
  // drift apart without anybody noticing.
  return [
    '// Lifted verbatim from tools-math-numbers.js by scripts/make-gifts.mjs.',
    pi[0],
    ...parts
  ].join('\n\n');
}

/* ---------------------------------------------------------------------------
   The kitchen's typefaces, carried as bytes.

   A gift opened from a blob URL cannot ask the site for a font, and a gift that
   asks a CDN for one is a gift that stops working when the CDN does. The face is
   already shipped with the kitchen under the SIL Open Font License, so it is read
   off disk and inlined; every gift prints the OFL notice in its footer.
   --------------------------------------------------------------------------- */
function fontFaceCss() {
  // Only the display face. Inlining both costs 86 KB per gift against 43 KB,
  // and the body face is the one a system font stands in for without anybody
  // noticing; the display face is the one that makes a gift look like the
  // kitchen's rather than like a webpage.
  const faces = [
    ['Fredoka', 'fredoka-latin-700-normal.woff2', 700]
  ];
  return faces.map(([family, file, weight]) => {
    const p = path.join(FONT_DIR, file);
    if (!fs.existsSync(p)) die(`the kitchen's font ${file} is not in public/fonts/`);
    const b64 = fs.readFileSync(p).toString('base64');
    return `@font-face {\n  font-family: '${family}';\n  font-style: normal;\n  font-weight: ${weight};\n` +
      `  font-display: swap;\n  src: url(data:font/woff2;base64,${b64}) format('woff2');\n}`;
  }).join('\n\n');
}

/* ---------------------------------------------------------------------------
   Filling a gift in, and then checking what came out.
   --------------------------------------------------------------------------- */
function fill(html, shared, engine, fonts) {
  const out = html
    .split('{{GIFT_STYLE}}').join(shared)
    .split('{{CALC_ENGINE}}').join(engine)
    .split('{{FONT_FACE_CSS}}').join(fonts);
  // {{SITE}} is deliberately left in: it is filled at runtime by decodeGift,
  // because a gift does not know which address it is being opened from until
  // it is opened. Anything else left over is a placeholder nobody filled.
  const left = [...out.matchAll(/\{\{([A-Z_]+)\}\}/g)].map(m => m[1]).filter(n => n !== 'SITE');
  if (left.length) die(`unfilled placeholder(s): ${[...new Set(left)].join(', ')}`);
  return out;
}

/**
 * What a gift is not allowed to contain.
 *
 * A gift is one document with nothing fetched into it — day three's frame of the
 * cabinet game is the single exception, and it points at the kitchen's own site
 * through {{SITE}} rather than at anybody else's. Every check here is on a
 * construct that would make the page depend on something being reachable, which
 * is the thing that quietly stops working years after an event is over.
 */
function vet(html) {
  const problems = [];
  const scan = (label, re) => {
    const hits = [...html.matchAll(re)].map(m => m[0].slice(0, 90));
    if (hits.length) problems.push(`${label}: ${hits.join(' | ')}`);
  };
  scan('a <script> reaching another origin', /<script\b[^>]*\bsrc\s*=\s*["']?(?:https?:)?\/\//gi);
  scan('a <link> reaching another origin', /<link\b[^>]*\bhref\s*=\s*["']?(?:https?:)?\/\//gi);
  scan('a stylesheet import', /@import\b/gi);
  scan('a url() that is not a data URI', /url\(\s*["']?(?!data:)[^)]*\)/gi);
  scan('a relative path, which a blob URL cannot resolve', /(?:src|href)\s*=\s*["'](?!\{\{SITE\}\}|#|data:|https:\/\/github\.com|https:\/\/laurencescotford\.com)[^"']*["']/gi);
  scan('a form control the kitchen has banned everywhere', /<select\b|type\s*=\s*["']range["']/gi);
  scan('an iframe that is not the day-three game', /<iframe\b(?![^>]*\{\{SITE\}\}games\/cabinet\/snowthrow\.html)/gi);
  if (!/<html[\s>]/i.test(html)) problems.push('it does not start a document, so decodePayload would refuse it');
  if (!/<html[^>]*\blang=/.test(html)) problems.push('no lang on <html>, so a screen reader guesses');
  if (!/<meta[^>]*name="viewport"/.test(html)) problems.push('no viewport meta, so a phone zooms out to read it');
  if (!/prefers-reduced-motion/.test(html)) problems.push('no reduced-motion branch, so it moves whether you want it to or not');
  const siteRefs = [...html.matchAll(/\{\{SITE\}\}/g)].length;
  return { problems, siteRefs };
}

/**
 * The line every gift carries about its own day, injected here rather than written
 * into the four sources.
 *
 * Injected because it is the same sentence four times with two numbers in it, and a
 * sentence copied by hand into four files is a sentence that ends up different in one
 * of them — usually the one nobody re-reads. The tree already refuses a visitor who
 * moved their clock, but that refusal lives in the kitchen: somebody who took the
 * ciphertext apart offline never goes near the tree, and this is the only sentence in
 * the project that reaches them. It says the kitchen cannot stop them, because it
 * cannot, and a guilt that claims an ability it does not have is just a boast.
 */
function dayStamp(gift) {
  const nth = GIFTS.findIndex(g => g.id === gift.id) + 1;
  if (nth < 1) die(`${gift.id} is not one of the four gifts`);
  return `<p class="gift-day">Day ${nth} of four. It unwraps at midnight on the `
    + `${ordinal(gift.day)} of December, wherever you are. If you are reading it before `
    + `then, you took the wrapping apart to get here \u2014 which the kitchen cannot stop `
    + `and would rather you had not done. One gift a day is the entire present.</p>
    `;
}

/**
 * The plaintext of one gift: its source, filled, with the day stamp above the footer.
 *
 * One function, and the wrap and `--check` both call it. They were two copies of the
 * same three lines, and the day stamp landed in only one of them — which is precisely
 * the failure `--check` exists to report, and precisely the failure a shared helper
 * makes impossible. A build and a check that disagree about what a gift is would be
 * worse than either of them being wrong on its own: the check would keep saying STALE
 * forever and everybody would learn to ignore it.
 */
function plaintext(gift, shared, engine, fonts) {
  const file = path.join(SRC_DIR, SOURCES[gift.id]);
  const filled = fill(read(file, `the day-${gift.day} gift source`), shared, engine, fonts);
  // Above the font-and-provenance footer, which is the last thing on every gift and
  // the only anchor all four share. Checked rather than assumed: a stamp that quietly
  // failed to land in one gift would leave that one without the only line that speaks
  // to somebody reading it early.
  if (filled.split('<p class="gift-foot"').length !== 2) {
    die(`${gift.file} does not have exactly one gift-foot to put the day stamp above`);
  }
  return filled.replace('<p class="gift-foot"', `${dayStamp(gift)}<p class="gift-foot"`);
}

function wrapOne(gift, shared, engine, fonts) {
  const html = plaintext(gift, shared, engine, fonts);
  const { problems, siteRefs } = vet(html);
  if (problems.length) {
    console.error(`[gifts] ${gift.file} (${gift.name}) refused:`);
    for (const p of problems) console.error(`  · ${p}`);
    process.exit(1);
  }
  const cipher = encodeGift(html, ORIGIN, gift.file);
  // Round-trip it here rather than trusting the cipher: a gift that decodes to
  // something other than what was written is worse than no gift, and this is the
  // only moment anybody has the plaintext to compare against.
  const back = decodeGift(cipher, { origin: ORIGIN, basePath: '/', file: gift.file });
  const want = html.split('{{SITE}}').join(siteRoot(ORIGIN, '/'));
  if (back !== want) die(`${gift.file} did not survive the round trip`);
  if (ORIGIN !== SITE_ORIGIN) {
    // Wrapping for another origin must not leave the canonical one working.
    try {
      decodeGift(cipher, { origin: SITE_ORIGIN, basePath: '/' });
      die(`${gift.file} decodes under the canonical origin as well, so the key is not doing anything`);
    } catch { /* that is the point */ }
  }
  return { html, cipher, siteRefs };
}

function main() {
  const shared = read(SHARED_CSS, 'the shared gift stylesheet');
  if (!shared.includes('{{FONT_FACE_CSS}}')) die('gift.css no longer asks for the font faces');
  const engine = calcEngine();
  const fonts = fontFaceCss();
  const key = giftKey(ORIGIN);

  if (CHECK) {
    let bad = 0;
    for (const gift of GIFTS) {
      const p = path.join(OUT_DIR, path.basename(gift.file));
      if (!fs.existsSync(p)) { console.log(`  ✗ ${path.relative(ROOT, p)} is not in the repository`); bad++; continue; }
      const cipher = fs.readFileSync(p, 'utf8');
      let plain;
      try {
        plain = decodeGift(cipher, { origin: ORIGIN, basePath: '/', file: gift.file });
      } catch (e) {
        console.log(`  ✗ ${gift.file} does not decode for ${ORIGIN}: ${e.message}`);
        bad++;
        continue;
      }
      // Compared against the source when there is one, because the interesting
      // failure is not "the ciphertext is corrupt" but "the ciphertext is a gift
      // that no longer exists". Without gift-src/ there is nothing to compare
      // against and the honest report says so rather than passing quietly.
      const root = siteRoot(ORIGIN, '/');
      const source = path.join(SRC_DIR, SOURCES[gift.id]);
      const fresh = fs.existsSync(source)
        ? plaintext(gift, shared, engine, fonts).split('{{SITE}}').join(root)
        : null;
      const verdict = fresh === null
        ? ' (no source to compare \u2014 decoded only)'
        : fresh === plain ? '' : ' \u2020 STALE: the source has moved on';
      if (verdict.includes('STALE')) bad++;
      console.log(`  \u2713 ${gift.file} decodes to ${gift.name}, ${(plain.length / 1024).toFixed(1)} KB${verdict}`);
    }
    if (bad) die(`${bad} committed gift(s) need re-wrapping`);
    console.log(`[gifts] all ${GIFTS.length} committed gifts decode for ${ORIGIN}`);
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  let total = 0;
  for (const gift of GIFTS) {
    const { html, cipher, siteRefs } = wrapOne(gift, shared, engine, fonts);
    const dest = path.join(OUT_DIR, path.basename(gift.file));
    fs.writeFileSync(dest, cipher);
    total += cipher.length;
    console.log(`  ✓ ${gift.name.padEnd(30)} ${(html.length / 1024).toFixed(1).padStart(7)} KB plain → ` +
      `${(cipher.length / 1024).toFixed(1).padStart(7)} KB cipher, ${siteRefs} {{SITE}} reference(s) → ${path.relative(ROOT, dest)}`);
  }
  console.log(`[gifts] ${GIFTS.length} gifts wrapped for ${ORIGIN} ` +
    `(key ${key.slice(0, 8)}…, ${(total / 1024).toFixed(1)} KB committed, plaintext stayed out of the repository)`);
  if (ORIGIN !== SITE_ORIGIN) {
    console.log(`[gifts] note: these are NOT the canonical gifts. The site decodes with the key for\n` +
      `        ${SITE_ORIGIN}, so a file wrapped for ${ORIGIN} will not open there.`);
  }
}

main();
