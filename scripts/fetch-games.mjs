#!/usr/bin/env node
/**
 * Vendors arcade games from their upstream GitHub repositories.
 *
 * Every game in the cabinet is somebody's work, and the cabinet has always said so:
 * `games/ATTRIBUTION.md` names each source and each licence. This script is that
 * habit made runnable. It exists because the alternative — a person copying a game
 * in by hand and writing the attribution from memory — is how a cabinet ends up with
 * games nobody can trace, and how a public repository ends up holding work it has no
 * right to hold.
 *
 * What it does per game, in order:
 *
 *   1. downloads the upstream tarball for a pinned ref from codeload.github.com;
 *   2. finds the upstream licence file, and refuses the game if there is not one.
 *      No licence means all rights reserved, whatever the README says and however
 *      free the game looks;
 *   3. assembles the artefact. `copy` takes the upstream files as they are, which is
 *      what the Unity and js13k exports in the cabinet already do. `bundle` inlines
 *      the scripts, stylesheets, images, audio and fonts the entry page references
 *      into one HTML document, which is what the cabinet prefers — and then proves
 *      the result is whole, or gives up;
 *   4. injects the one line every cabinet game carries, the back-to-arcade button;
 *   5. vets the result against the rules `tests/cabinet-games.test.js` enforces: no
 *      script, style, frame, image or tracker from somebody else's origin, because
 *      on a filtered school network each one hangs until it times out;
 *   6. writes the licence beside the artefact, and reports.
 *
 * It never touches `games/catalog.json`, the icons or the attribution file. Those are
 * reviewed by a person: this script's job is to fetch and assemble honestly, not to
 * decide what the arcade says about the result.
 *
 *   node scripts/fetch-games.mjs              # fetch and report, write nothing
 *   node scripts/fetch-games.mjs --write      # write the artefacts into the cabinet
 *   node scripts/fetch-games.mjs --only tetris-classic --write
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const CABINET = 'games/cabinet';
const ORIGIN = 'https://codeload.github.com';

/*
  The manifest. `take` is what to pull out of the upstream tree, relative to the
  repository root; `entry` is the page the arcade opens. `license` is what the
  upstream repository declares, and the script checks the tree for the file rather
  than trusting this string.

  A game is only in here if it can be played with nothing but its own files: no CDN,
  no build step at runtime, no network at all.
*/
/*
  Development furniture that ships with a repository but is not part of the game:
  build files, readmes, editor sources, screenshots for the repository's own front
  page, and lockfiles. Dropping these is not editing anybody's work, and on the
  sprite-heavy repositories it is most of the bytes.
*/
const DEV_FILES = [
  /(^|\/)Rakefile$/i, /(^|\/)README/i, /(^|\/)\.git/, /(^|\/)package-lock\.json$/,
  /screenshot/i, /\.psd$/i, /\.afdesign$/i, /(^|\/)devdiary\//i, /\.sketch$/i
];

/*
  A third-party loader a page builds in JavaScript instead of writing in markup:
  `document.createElement('script')`, then a src assembled at runtime out of a
  protocol test and a hostname that never appears anywhere with a scheme in front
  of it.

  Neither of the cabinet's two existing rules can see this, and both fail in a
  confusing direction. The markup sweep looks for `src="https://…"` and there is no
  such attribute; and the bundle's leftover sweep asks whether a quoted string is a
  URL, and a bare `clay.io/api/….js` is not one — so that sweep reads the host as a
  *local file the bundle failed to include* and rejects the whole game, reporting a
  hostname as a missing asset. Snowthrow arrived exactly that way: a page with one
  sprite folder and no external tag at all, refused for a string nobody could read
  off the markup.

  Matching the block rather than the URL is what makes the loader three things at
  once: removable, attributable (the host comes back out of group 1), and visible to
  the vetting sweep below, which is the only place a loader like this can be caught
  in a game nobody remembered to strip.
*/
const INLINE_LOADER = /document\.createElement\(\s*["']script["']\s*\)[\s\S]{0,600}?["']((?:[a-z0-9-]+\.)+[a-z]{2,}\/[^"'\s]*)["']/i;

const MANIFEST = [
  {
    id: 'tetris-classic',
    title: 'Tetris',
    category: 'Puzzle',
    controls: 'Keyboard',
    repo: 'jakesgordon/javascript-tetris',
    ref: 'master',
    license: 'MIT',
    mode: 'bundle',
    take: ['.'],
    drop: DEV_FILES,
    entry: 'index.html',
    out: 'tetris-classic.html'
  },
  {
    id: 'pong-classic',
    title: 'Pong',
    category: 'Action',
    controls: 'Keyboard / Mouse / Touch',
    repo: 'jakesgordon/javascript-pong',
    ref: 'master',
    license: 'MIT',
    mode: 'bundle',
    take: ['.'],
    drop: DEV_FILES,
    entry: 'index.html',
    out: 'pong-classic.html'
  },
  {
    id: 'pacman-html5',
    title: 'Pac-Man',
    category: 'Action',
    controls: 'Keyboard / Touch',
    repo: 'mumuy/pacman',
    ref: 'master',
    license: 'MIT',
    mode: 'bundle',
    strip: true,
    take: ['.'],
    drop: DEV_FILES,
    entry: 'index.html',
    out: 'pacman-html5.html'
  },
  {
    id: 'asteroids-html5',
    title: 'Asteroids',
    category: 'Action',
    controls: 'Keyboard / Touch',
    repo: 'dmcinnes/HTML5-Asteroids',
    ref: 'master',
    license: 'MIT',
    mode: 'bundle',
    take: ['.'],
    drop: DEV_FILES,
    entry: 'index.html',
    out: 'asteroids-html5.html'
  },
  {
    id: 'floppy-bird',
    title: 'Floppy Bird',
    category: 'Casual',
    controls: 'Keyboard / Mouse / Touch',
    repo: 'nebez/floppybird',
    ref: 'gh-pages',
    license: 'Apache-2.0',
    mode: 'bundle',
    strip: true,
    take: ['.'],
    drop: DEV_FILES,
    entry: 'index.html',
    out: 'floppy-bird.html'
  },
  {
    id: 'star-crasher',
    title: 'Star Crasher',
    category: 'Action',
    controls: 'Keyboard / Touch',
    repo: 'deathraygames/star-crasher',
    ref: 'master',
    license: 'MIT',
    mode: 'copy',
    take: ['js13k'],
    root: 'js13k',
    entry: 'js13k/index.html',
    out: 'star-crasher'
  },
  {
    id: 'outrun-racer',
    title: 'Racer',
    category: 'Action',
    controls: 'Keyboard / Touch',
    repo: 'jakesgordon/javascript-racer',
    ref: 'master',
    license: 'MIT',
    mode: 'copy',
    take: ['.'],
    drop: DEV_FILES,
    entry: 'index.html',
    out: 'outrun-racer'
  },
  {
    id: 'gauntlet-html5',
    title: 'Gauntlet',
    category: 'Action',
    controls: 'Keyboard',
    repo: 'jakesgordon/javascript-gauntlet',
    ref: 'master',
    license: 'MIT',
    mode: 'copy',
    take: ['.'],
    drop: DEV_FILES,
    entry: 'index.html',
    out: 'gauntlet-html5'
  },
  {
    id: 'delta-html5',
    title: 'Delta',
    category: 'Action',
    controls: 'Keyboard',
    repo: 'jakesgordon/javascript-delta',
    ref: 'master',
    license: 'MIT',
    mode: 'copy',
    take: ['.'],
    drop: DEV_FILES,
    // Its page asks Google for a webfont. On a filtered network that request hangs and
    // the title sits in whatever the browser falls back to; the game does not care.
    strip: true,
    entry: 'index.html',
    out: 'delta-html5'
  },
  {
    id: 'battle-snakes',
    title: 'Snakes',
    category: 'Action',
    controls: 'Keyboard',
    repo: 'jakesgordon/javascript-snakes',
    ref: 'master',
    license: 'MIT',
    mode: 'copy',
    take: ['.'],
    // `packaged/` is the same game again, wrapped as a Chrome app with a 9 MB zip of
    // itself; the font folder's demo pages are the foundry's, and each one pulls jQuery
    // from Google. Neither is the game.
    drop: DEV_FILES.concat([/(^|\/)packaged\//, /-demo\.html$/i]),
    entry: 'index.html',
    out: 'battle-snakes'
  },
  {
    id: 'duck-hunt-js',
    title: 'Duck Hunt',
    category: 'Action',
    controls: 'Mouse / Touch',
    repo: 'MattSurabian/DuckHunt-JS',
    ref: 'master',
    license: 'MIT',
    mode: 'copy',
    take: ['dist', 'LICENSE'],
    root: 'dist',
    entry: 'dist/index.html',
    out: 'duck-hunt-js'
  },
  {
    id: 'zero-distraction',
    title: 'Zero Distraction',
    category: 'Action',
    controls: 'Keyboard',
    repo: 'vaneenige/zero-distraction-js13k',
    ref: 'master',
    license: 'MIT',
    mode: 'copy',
    take: ['demo', 'LICENSE'],
    root: 'demo',
    entry: 'demo/index.html',
    out: 'zero-distraction'
  },
  {
    id: 'snowthrow',
    title: 'Snowthrow',
    category: 'Action',
    controls: 'Mouse / Touch',
    repo: 'LaurenceScotford/snowthrow',
    ref: 'master',
    license: 'MIT',
    mode: 'bundle',
    take: ['.'],
    drop: DEV_FILES,
    /*
      Its page hands the browser a leaderboard script on clay.io, and it does it the
      invisible way: no src attribute, just a protocol test concatenated with a bare
      hostname inside an inline block. Nothing the snowball fight needs is on that
      host — every sprite it draws is in media/, and the engine is inlined in
      snowthrow.js — and the author's own readme says the clay.io code was never
      tested against a recent version of the service and needs a game key nobody has.
      Taking the loader out is the whole change, and the one call site that survives
      it is answered by the stub in games/arcade-controls.js.
    */
    strip: true,
    loader: INLINE_LOADER,
    entry: 'index.html',
    out: 'snowthrow.html'
  },
  // codyebberson/js13k-callisto is MIT and would fit, but it commits its source and
  // a build script rather than a build, so there is nothing to vendor without running
  // somebody else's toolchain. Left out on purpose, and named here so the reason is
  // recorded rather than rediscovered.
];

const TRACKERS = /google-analytics\.com|googletagmanager\.com|googlesyndication\.com|doubleclick\.net|kit\.fontawesome\.com|fonts\.googleapis\.com|4anime\./i;
const EXTERNAL_TAG = /<(?:script|link|iframe|img|embed|source)\b[^>]*?\b(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi;
const EXTERNAL_URL = /url\(\s*["']?(https?:\/\/[^)"']+)["']?\s*\)/gi;
/** A font file is the one exception the cabinet's own test allows, and only inside a @font-face src. */
const isFontUrl = u => /\.(?:woff2?|ttf|otf)$/i.test(u);
const ASSET_EXT = /\.(?:png|jpe?g|gif|svg|webp|ico|wav|mp3|ogg|m4a|ttf|woff2?|otf|json|css|js)$/i;

const args = process.argv.slice(2);
const write = args.includes('--write');
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? new Set(args[onlyIdx + 1].split(',')) : null;

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'waffle-games-'));
const enc = s => Buffer.from(s, 'utf8');

/** Downloads and unpacks one upstream ref, and returns the directory the tree landed in. */
function fetch(game) {
  const dir = path.join(tmpRoot, game.id);
  fs.mkdirSync(dir, { recursive: true });
  const tgz = path.join(dir, 'upstream.tar.gz');
  const url = `${ORIGIN}/${game.repo}/tar.gz/refs/heads/${game.ref}`;
  execFileSync('curl', ['-sSL', '--fail', '-o', tgz, url], { stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('tar', ['xzf', tgz, '-C', dir, '--strip-components=1'], { stdio: ['ignore', 'ignore', 'inherit'] });
  fs.rmSync(tgz);
  return dir;
}

/** The upstream licence file, whatever it is called. A game without one is not vendored. */
function findLicense(root, game) {
  const declared = (game.licensePath || 'LICENSE');
  const names = [declared, 'LICENSE', 'LICENSE.txt', 'LICENSE.md', 'LICENCE', 'COPYING', 'COPYING.txt', 'license'];
  for (const n of names) {
    const at = path.join(root, n);
    if (fs.existsSync(at) && fs.statSync(at).isFile()) return { name: n, text: fs.readFileSync(at, 'utf8') };
  }
  const deep = fs.readdirSync(root, { recursive: true })
    .map(f => String(f).replaceAll('\\', '/'))
    .find(f => /(^|\/)(LICEN[CS]E|COPYING)(\.|$)/i.test(f));
  if (deep) return { name: deep, text: fs.readFileSync(path.join(root, deep), 'utf8') };
  return null;
}

/** Copies the manifest's `take` list out of the upstream tree, honouring `drop`. */
function stage(root, game) {
  const staged = path.join(tmpRoot, `${game.id}-staged`);
  fs.rmSync(staged, { recursive: true, force: true });
  fs.mkdirSync(staged, { recursive: true });
  const dropped = [];
  const keep = rel => {
    if (!(game.drop || []).some(rx => rx.test(rel))) return true;
    dropped.push(rel);
    return false;
  };
  for (const item of game.take) {
    const src = path.join(root, item);
    if (!fs.existsSync(src)) throw new Error(`the upstream tree has no ${item}`);
    if (fs.statSync(src).isDirectory()) {
      for (const f of fs.readdirSync(src, { recursive: true })) {
        const rel = String(f).replaceAll('\\', '/');
        const from = path.join(src, rel);
        if (!fs.statSync(from).isFile()) continue;
        if (!keep(`${item}/${rel}`)) continue;
        const to = path.join(staged, item, rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
      }
    } else {
      if (!keep(item)) continue;
      const to = path.join(staged, item);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(src, to);
    }
  }
  return { staged, dropped };
}

const b64 = buf => buf.toString('base64');
const mime = file => {
  const e = path.extname(file).toLowerCase();
  return {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon',
    '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
    '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.otf': 'font/otf',
    '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json'
  }[e] || 'application/octet-stream';
};
const dataUri = file => `data:${mime(file)};base64,${b64(fs.readFileSync(file))}`;

/**
 * Inlines everything the entry page references into one HTML document.
 *
 * Returns `null` when the page refers to an asset this cannot follow — a path built
 * in JavaScript at runtime, an ES module import, a fetch for a level file — because a
 * bundle that quietly lost an asset is worse than a folder that kept them all. The
 * caller falls back to `copy` mode and says so.
 */
function bundle(staged, game) {
  const entryPath = path.join(staged, game.entry);
  let html = fs.readFileSync(entryPath, 'utf8');
  const base = path.dirname(entryPath);
  const missing = [];
  const inlined = [];

  const resolve = (ref, from) => {
    if (/^(?:https?:|data:|blob:|#|mailto:)/i.test(ref)) return null;
    const at = path.join(from, ref.split(/[?#]/)[0]);
    if (!fs.existsSync(at) || !fs.statSync(at).isFile()) {
      missing.push(ref);
      return null;
    }
    return at;
  };

  // Stylesheets first: their url()s resolve against the sheet, not the page.
  html = html.replace(/<link\b[^>]*?rel=["']?stylesheet["']?[^>]*?>/gi, tag => {
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) return tag;
    const at = resolve(href, base);
    if (!at) return tag;
    let css = fs.readFileSync(at, 'utf8');
    css = css.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (m, q, ref) => {
      const file = resolve(ref, path.dirname(at));
      return file ? `url(${dataUri(file)})` : m;
    });
    inlined.push(path.relative(staged, at));
    return `<style>\n${css}\n</style>`;
  });

  // Then classic scripts. A module script is left alone and reported: its imports are
  // resolved by the browser against URLs, and rewriting those is a different job.
  html = html.replace(/<script\b([^>]*)><\/script>/gi, (tag, attrs) => {
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    if (!src) return tag;
    if (/type\s*=\s*["']module["']/i.test(attrs)) {
      missing.push(`${src} (an ES module)`);
      return tag;
    }
    const at = resolve(src, base);
    if (!at) return tag;
    const code = fs.readFileSync(at, 'utf8');
    if (/<\/script/i.test(code)) {
      missing.push(`${src} (its own source contains a closing script tag)`);
      return tag;
    }
    inlined.push(path.relative(staged, at));
    return `<script>\n${code}\n</script>`;
  });

  // A favicon is a request the browser makes on its own, so it counts.
  html = html.replace(/<link\b[^>]*?rel=["']?[^"'\s]*icon[^"'\s]*["']?[^>]*?>/gi, tag => {
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) return tag;
    const at = resolve(href, base);
    if (!at) return tag;
    inlined.push(path.relative(staged, at));
    return tag.replace(/href\s*=\s*["'][^"']+["']/i, `href="${dataUri(at)}"`);
  });

  // Then the assets the markup names directly.
  html = html.replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi, (m, head, q, ref) => {
    const at = resolve(ref, base);
    return at ? `${head}${q}${dataUri(at)}${q}` : m;
  });
  html = html.replace(/(<source\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi, (m, head, q, ref) => {
    const at = resolve(ref, base);
    return at ? `${head}${q}${dataUri(at)}${q}` : m;
  });

  /*
    Assets the game asks for from its own code rather than from its markup: a texture
    in `img.src = '...'`, a sound in `new Audio("...")`, a sprite sheet named in a
    constant. Those are strings sitting in the page that has just been inlined, and
    where the file they name is in the staged tree it can become a data URI exactly
    like the markup ones. Two passes, because one inlined file can name a path that
    only becomes visible once another is inlined.
  */
  const resolveQuiet = (ref, from) => {
    if (/^(?:https?:|data:|blob:|#|mailto:)/i.test(ref)) return null;
    const at = path.join(from, ref.split(/[?#]/)[0]);
    return fs.existsSync(at) && fs.statSync(at).isFile() ? at : null;
  };
  /*
    url() in the document itself — an inline <style> block, which is where a page that
    was always going to be a single file puts its background image. CSS lets the ref go
    unquoted, so the quoted-string pass above cannot see it.
  */
  html = html.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/gi, (m, q, ref) => {
    if (/^(?:https?:|data:|blob:|#)/i.test(ref)) return m;
    const at = resolveQuiet(ref, base);
    return at ? `url(${dataUri(at)})` : m;
  });

  for (let pass = 0; pass < 2; pass++) {
    const found = new Map();
    for (const m of html.matchAll(/(["'])([^"'<>\s]+?\.(?:png|jpe?g|gif|svg|webp|ico|wav|mp3|ogg|m4a|ttf|woff2?|otf|json))\1/gi)) {
      const at = resolveQuiet(m[2], base);
      if (at && !found.has(m[2])) found.set(m[2], at);
    }
    if (!found.size) break;
    for (const [ref, at] of found) {
      const uri = dataUri(at);
      html = html.split(`"${ref}"`).join(`"${uri}"`).split(`'${ref}'`).join(`'${uri}'`);
      inlined.push(path.relative(staged, at));
    }
  }

  /*
    Now the honest part. Assets named in markup are inlined; assets a game asks for
    from its own code at runtime are not always, and there is no way to find all of
    those by reading the page. So the result is scanned for anything that still looks like a
    local file, and if one is left the bundle is rejected and the game ships as a
    folder instead. A rejected bundle is a slower page; a bundle that lost the player
    sprites is a broken game.
  */
  const leftovers = [];
  const local = ref => !/^(?:https?:|data:|blob:|mailto:|#)/i.test(ref);
  for (const m of html.matchAll(/\b(?:src|href|poster)\s*=\s*["']([^"'#:]+)["']/gi)) {
    if (!local(m[1])) continue;
    leftovers.push(m[1]);
  }
  for (const m of html.matchAll(/url\(\s*["']?([^)"']+)["']?\s*\)/gi)) {
    if (/^(?:https?:|data:|blob:|#)/i.test(m[1])) continue;
    leftovers.push(m[1]);
  }
  for (const m of html.matchAll(/["']([^"'<>\s]+?\.(?:png|jpe?g|gif|svg|webp|wav|mp3|ogg|m4a|ttf|woff2?|otf|json|js|css))["']/gi)) {
    // A quoted string naming a file on somebody else's host is not a file this bundle
    // failed to include — it is a link the page keeps, and the cabinet's own sweep is
    // what decides whether that link is allowed to stay.
    if (!local(m[1])) continue;
    leftovers.push(m[1]);
  }
  const real = [...new Set(leftovers.filter(r => ASSET_EXT.test(r)))];
  if (missing.length || real.length) return { ok: false, missing, leftovers: real };
  return { ok: true, html, inlined };
}

/**
 * The host an inline loader block reaches for, so that taking the block out can be
 * recorded instead of done quietly. The URL is never written down whole — it is a
 * protocol test concatenated with a quoted hostname-and-path — and the quoted part is
 * what comes back out of the same pattern that identified the block.
 */
function loaderHost(block) {
  const m = INLINE_LOADER.exec(block);
  return m ? m[1] : null;
}

/**
 * Takes out the tags that would make the page fetch from somebody else's origin.
 *
 * Two of the games here ship as a page on their author's own site, with that site's
 * stylesheet, logo, project list and personal analytics wrapped around the game. That
 * wrapping is not the game, and on a filtered school network every one of those
 * requests hangs until it times out — which is the whole reason this cabinet exists.
 * A third asks Google for a webfont. Removing them is a change to somebody's work, so
 * it is recorded per game and named in the attribution rather than done quietly. Links
 * a visitor has to click are left alone: they cost nothing until they are clicked, and
 * they are the author's to keep.
 *
 * A game that declares `loader` also loses the inline block that builds a third-party
 * script for itself, which is not a tag and has no src to match. The block goes whole
 * rather than down to the one line that names the host: what is left would still be a
 * page reaching for an origin it can no longer name.
 */
function stripExternal(html, game, sink) {
  if (!game.strip) return html;
  let out = html.replace(/<(script|link|img|iframe|embed|source)\b[^>]*?\b(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>(?:\s*<\/\1>)?/gi,
    (m, tag, url) => { sink.push(`<${tag}> ${url}`); return ''; });
  if (game.loader) {
    // An inline block is a <script> with no src of its own. The lookahead is what
    // keeps a real external tag from being read as one and having its body eaten.
    out = out.replace(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi, (m, body) => {
      if (!game.loader.test(body)) return m;
      sink.push(`<script> ${loaderHost(body) || 'an unnamed host'} (a loader the page builds itself)`);
      return '';
    });
  }
  return out;
}

/** The back-to-arcade button, injected the way the cabinet's other vendored games carry it. */
function injectControls(html, depth) {
  const line = `<script src="${'../'.repeat(depth)}arcade-controls.js"></script>`;
  if (html.includes('arcade-controls.js')) return html;
  const at = /^\s*<!doctype html>/i.exec(html);
  if (at) return `${html.slice(0, at[0].length)}\n${line}\n${html.slice(at[0].length)}`;
  return `${line}\n${html}`;
}

/** The cabinet's offline rules, applied to the artefact before it is allowed in. */
function vet(html, label) {
  const problems = [];
  for (const m of html.matchAll(EXTERNAL_TAG)) problems.push(`${label} loads ${m[1]}`);
  for (const m of html.matchAll(EXTERNAL_URL)) {
    if (!isFontUrl(m[1])) problems.push(`${label} loads ${m[1]}`);
  }
  if (TRACKERS.test(html)) problems.push(`${label} names a tracker or a font CDN`);
  /*
    And the loader none of those three sweeps can see. A page that assembles a script
    URL in JavaScript has no src attribute to match, no url() to match, and no scheme
    in the string for the tracker list to match — so it would pass vetting while still
    handing the browser somebody else's origin to fetch from. This is the rule that
    Snowthrow's clay.io loader should have arrived against instead of arriving as a
    bundling failure: a page with no external tag anywhere in it, refused for a string
    that was not a URL and not a file either.
  */
  const built = INLINE_LOADER.exec(html);
  if (built) problems.push(`${label} builds a loader in JavaScript for ${built[1]}`);
  return problems;
}

const report = [];
for (const game of MANIFEST) {
  if (only && !only.has(game.id)) continue;
  const row = { id: game.id, title: game.title, repo: game.repo, license: game.license };
  try {
    const root = fetch(game);
    const lic = findLicense(root, game);
    if (!lic) {
      row.status = 'REJECTED';
      row.why = 'no licence file anywhere in the upstream tree, so there is nothing that permits copying it';
      report.push(row);
      continue;
    }
    row.licenseFile = lic.name;
    const { staged, dropped } = stage(root, game);
    row.dropped = dropped.length;

    let mode = game.mode;
    let out = game.out;
    let artefacts = [];
    let entryHtml = null;
    let bundleInfo = null;
    if (mode === 'bundle') {
      // Order matters. A page wearing its author's site chrome refers to files on that
      // site, and a bundler that has not been told the chrome is going would report
      // them as assets it cannot include and give up on the whole game.
      if (game.strip) {
        const entryAt = path.join(staged, game.entry);
        const gone = [];
        fs.writeFileSync(entryAt, stripExternal(fs.readFileSync(entryAt, 'utf8'), game, gone));
        row.removed = gone;
      }
      bundleInfo = bundle(staged, game);
      if (!bundleInfo.ok) {
        mode = 'copy';
        // The folder name cannot end in .html: the cabinet's own sweep finds pages by
        // extension, and a directory wearing a page's name makes it read a directory.
        out = game.out.replace(/\.html?$/i, '');
        row.fellBack = `bundling would have lost ${[...bundleInfo.missing, ...bundleInfo.leftovers].length} asset(s): ` +
          [...new Set([...bundleInfo.missing, ...bundleInfo.leftovers])].slice(0, 4).join(', ');
      }
    }
    row.mode = mode;
    const removed = [];

    /*
      A folder, or one document. Either way every artefact ends this step holding the
      exact bytes it would be written with, so what gets vetted is what would ship and
      what ships is what was vetted.
    */
    if (mode === 'bundle') {
      const html = injectControls(stripExternal(bundleInfo.html, game, removed), 1);
      artefacts = [{ rel: out, content: html }];
      row.entry = `${CABINET}/${out}`;
    } else {
      const srcRoot = game.root ? path.join(staged, game.root) : staged;
      const entryRel = game.root ? game.entry.slice(game.root.length + 1) : game.entry;
      for (const f of fs.readdirSync(srcRoot, { recursive: true })) {
        const rel = String(f).replaceAll('\\', '/');
        const from = path.join(srcRoot, rel);
        if (!fs.statSync(from).isFile()) continue;
        const art = { rel: `${out}/${rel}`, from };
        if (/\.html?$/i.test(rel)) {
          // Every page loses the author's site chrome; only the one the arcade opens
          // gains the back-to-arcade button, at the depth it now sits at.
          let page = stripExternal(fs.readFileSync(from, 'utf8'), game, removed);
          if (rel === entryRel) page = injectControls(page, 2);
          art.content = page;
        }
        artefacts.push(art);
      }
      if (!artefacts.some(a => a.rel === `${out}/${entryRel}`)) {
        throw new Error(`no entry page at ${game.entry} inside the staged tree`);
      }
      row.entry = `${CABINET}/${out}/${entryRel}`;
    }
    for (const a of artefacts) {
      a.bytes = a.content !== undefined ? Buffer.byteLength(a.content) : fs.statSync(a.from).size;
    }

    const problems = [];
    for (const a of artefacts) {
      if (a.content !== undefined && /\.html?$/i.test(a.rel)) problems.push(...vet(a.content, a.rel));
    }
    row.problems = problems;
    row.removed = [...(row.removed || []), ...removed];
    row.bytes = artefacts.reduce((n, a) => n + a.bytes, 0);
    row.files = artefacts.length;
    row.status = problems.length ? 'NEEDS WORK' : 'OK';

    if (write && row.status === 'OK') {
      for (const a of artefacts) {
        const to = path.join(CABINET, a.rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (a.content !== undefined) fs.writeFileSync(to, a.content);
        else fs.copyFileSync(a.from, to);
      }
      // The upstream licence beside the artefact: a sibling file named after a bundled
      // game, and inside the folder for a game that ships as one. Either way it is
      // where somebody looking at the cabinet will find it.
      const licAt = mode === 'bundle'
        ? path.join(CABINET, `${out.replace(/\.html?$/i, '')}.LICENSE`)
        : path.join(CABINET, out, 'LICENSE');
      fs.writeFileSync(licAt, lic.text);
      row.written = true;
      row.licenseAt = licAt;
    }
  } catch (err) {
    row.status = 'FAILED';
    row.why = err.message.split('\n')[0];
  }
  report.push(row);
}

for (const r of report) {
  const size = r.bytes ? `${(r.bytes / 1024).toFixed(1)} KB` : '—';
  console.log(`${r.status.padEnd(10)} ${r.id.padEnd(20)} ${size.padStart(11)}  ${(r.files || 0) + 'f'}  ${r.license}/${r.licenseFile || '?'}  ${r.repo}`);
  if (r.fellBack) console.log(`           ↳ ${r.fellBack}`);
  if (r.removed && r.removed.length) console.log(`           ↳ removed ${(r.removed.length)} tag(s) reaching another origin: ${r.removed.slice(0, 2).join('; ')}`);
  if (r.why) console.log(`           ↳ ${r.why}`);
  for (const p of (r.problems || []).slice(0, 4)) console.log(`           ✗ ${p}`);
}
const ok = report.filter(r => r.status === 'OK').length;
console.log(`\n${ok}/${report.length} ready${write ? ' and written' : ' (nothing written — pass --write)'}`);
fs.rmSync(tmpRoot, { recursive: true, force: true });
