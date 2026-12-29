// The games this repository did not write.
//
// Thirteen games were fetched from their own repositories by `scripts/fetch-games.mjs`
// and three were already vendored. Everything here is asserted against the files as
// they sit in `games/cabinet/` and the catalog as it ships, because a game that is
// somebody else's work has two obligations that a test can check without a browser:
// that the licence permitting the copy is beside it, and that the copy asks the
// visitor's network for nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import path from 'node:path';

const CABINET = 'games/cabinet';
const THIS_REPO = 'https://github.com/the-creative-master/BiteSizedUtilities';
const catalog = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8'));
const byId = new Map(catalog.map(g => [g.id, g]));

/*
  The pipeline's own manifest, read out of the script rather than copied here. If the
  list were written out again in this file it would drift the way the genre row did,
  and a drift here is the quiet kind: a game stops being fetched and nobody notices
  until somebody asks where it came from.
*/
const manifest = [...fs.readFileSync('scripts/fetch-games.mjs', 'utf8')
  .matchAll(/^    id: '([a-z0-9-]+)',\n(?:.*?\n)*?    repo: '([^']+)',\n    ref: '([^']+)',\n    license: '([^']+)',/gm)]
  .map(m => ({ id: m[1], repo: m[2], ref: m[3], spdx: m[4] }));

/** Where a game's licence has to be: inside its folder, or beside its single page. */
function licencePathFor(entrypoint) {
  return path.dirname(entrypoint) === CABINET
    ? entrypoint.replace(/\.html?$/i, '.LICENSE')
    : path.join(path.dirname(entrypoint), 'LICENSE');
}

const MIT = /Permission is hereby granted, free of charge/i;
const APACHE = /Apache License\s+Version 2\.0/i;

test('the fetch manifest is read off the script and covers the fetched games', () => {
  assert.ok(manifest.length >= 12, `the manifest names the games it fetches (${manifest.length})`);
  assert.equal(new Set(manifest.map(m => m.id)).size, manifest.length, 'and names none of them twice');
  for (const m of manifest) {
    assert.ok(byId.has(m.id), `${m.id} is in the manifest and in the catalog`);
    assert.equal(byId.get(m.id).repo, `https://github.com/${m.repo}`,
      `${m.id} is credited to the repository it was fetched from, not to this one`);
  }
});

test('every fetched game ships the licence that permits copying it', () => {
  for (const m of manifest) {
    const game = byId.get(m.id);
    assert.ok(fs.existsSync(game.entrypoint), `${m.id} is really in the cabinet`);
    const at = licencePathFor(game.entrypoint);
    assert.ok(fs.existsSync(at), `${m.id} carries its upstream licence at ${at}`);
    const text = fs.readFileSync(at, 'utf8');
    assert.ok(text.length > 500, `${m.id}'s licence is the whole licence, not a line about one`);
    assert.ok(MIT.test(text) || APACHE.test(text), `${m.id} ships a licence this cabinet can rely on`);
    assert.ok(/copyright/i.test(text), `${m.id}'s licence names a copyright holder`);

    // The catalog says who holds it, and what it says has to be in the file: a licence
    // field invented here is worse than none, because it reads as checked.
    const holder = /\(([^)]+)\)\s*$/.exec(game.license);
    assert.ok(holder, `${m.id} names its licence and its holder: ${game.license}`);
    if (m.spdx === 'Apache-2.0') {
      // Apache's own text names no holder and this repository ships no NOTICE, so the
      // holder is the account that published it. That is a weaker claim than an MIT
      // copyright line, and it is not dressed up as a stronger one.
      assert.match(game.license, /^Apache-2\.0 \(/, `${m.id} is Apache-2.0`);
    } else {
      assert.ok(text.includes(holder[1]) || /Apache/i.test(text),
        `${m.id}'s licence really is held by ${holder[1]}`);
    }
  }
});

test('nothing vendored asks the visitor\u2019s network for anything, stylesheets and scripts included', () => {
  /*
    The cabinet's own sweep checks the pages. A folder game also ships stylesheets and
    scripts of its own, and an `@import` or a `url()` in one of those is the same
    request from the visitor's point of view: on a filtered school network it hangs
    until it times out, and the game that made it is the reason this cabinet exists.
  */
  const offenders = [];
  for (const m of manifest) {
    const game = byId.get(m.id);
    const root = path.dirname(game.entrypoint);
    const files = fs.statSync(root).isDirectory()
      ? fs.readdirSync(root, { recursive: true }).map(f => path.join(root, String(f)))
      : [game.entrypoint];
    for (const file of files.filter(f => fs.statSync(f).isFile() && /\.(css|js)$/i.test(f))) {
      const src = fs.readFileSync(file, 'utf8');
      if (/@import\s+(?:url\()?\s*["']?https?:/i.test(src)) offenders.push(`${file} imports a stylesheet from another origin`);
      for (const ref of src.matchAll(/url\(\s*["']?(https?:\/\/[^)"']+)/gi)) {
        if (!/\.(?:woff2?|ttf|otf)$/i.test(ref[1])) offenders.push(`${file} loads ${ref[1]}`);
      }
    }
  }
  assert.deepEqual(offenders, [], 'the fetched games are whole on their own');
});

test('each fetched page carries the back-to-arcade control, at the depth it sits at', () => {
  for (const m of manifest) {
    const game = byId.get(m.id);
    const html = fs.readFileSync(game.entrypoint, 'utf8');
    // A page in its own folder is two levels under `games/`; a page that is its own
    // folder is one. Getting this wrong is a 404 and a cabinet with no way out.
    const depth = path.dirname(game.entrypoint) === CABINET ? '../' : '../../';
    assert.ok(html.includes(`<script src="${depth}arcade-controls.js"></script>`),
      `${game.entrypoint} loads ${depth}arcade-controls.js`);
  }
  assert.ok(fs.existsSync('games/arcade-controls.js'), 'and the control they point at is there');
});

test('the arcade credits upstream for what upstream made, and this repo for what it made', () => {
  const upstream = catalog.filter(g => g.repo !== THIS_REPO);
  assert.equal(upstream.length, manifest.length + 3,
    'thirteen fetched here, three vendored one at a time: Andromeda Invaders, SpacePi and Roper');
  assert.equal(upstream.length - manifest.length, 3,
    'three were already vendored one at a time: Andromeda Invaders, SpacePi and Roper');
  /*
    A gap, named rather than papered over. The games that are left claim this
    repository as both their origin and their licence, and for the eight that were
    drawn here that is true. For the rest of the stock cabinet it has never been
    checked, and this test does not pretend otherwise: it asserts the thirteen fetched
    games and the three already vendored are credited to their authors, and says
    nothing about the others. Recording what a game actually is belongs with the game.
  */
  // Every upstream game says which licence it is under. A blank here is how a public
  // repository ends up holding work with no visible permission to hold it. Sundial
  // Strait used to be the one exception named here \u2014 carried on its author's
  // suggestion (issue #106) with no licence upstream \u2014 until the author clarified the
  // suggestion was for review only and no permission had been given; it is gone now,
  // pinned by the absence test below.
  for (const g of upstream) {
    assert.ok(/^(MIT|Apache-2\.0|Fancade)\b/.test(g.license), `${g.id} states a licence: ${g.license}`);
  }
});

test('Sundial Strait is gone, because a suggestion is not a yes, and nothing still points at it', () => {
  // The author suggested it for the cabinet in issue #106 and it shipped in 1.4.10.2
  // on that suggestion, recorded as an invitation where its licence would sit. The
  // author has since clarified that the suggestion was for review only \u2014 "please
  // check with us here before bundling it" meant waiting for a yes that was never
  // given \u2014 so it was taken out in 1.5.1: file, licence note, catalog entry and tile.
  assert.ok(!fs.existsSync(`${CABINET}/sundial-strait.html`), 'the game file is not in the cabinet');
  assert.ok(!fs.existsSync(`${CABINET}/sundial-strait.LICENSE`), 'and neither is the licence note that recorded the suggestion as an invitation');
  assert.ok(!byId.has('sundial-strait'), 'and it is not in the catalog');
  assert.ok(!catalog.some(g => g.entrypoint.includes('sundial-strait')), 'and no entrypoint points at it');
});

test('Syrup Reflex and Spice Sequence are gone, and nothing still points at them', () => {
  // Waffle Whisk already measures a reflex and Muffin Memory already plays a sequence
  // back, so two of the games drawn for this repo were the second way to do a thing
  // the kitchen could already do. Removing them is only finished when nothing still
  // reaches for them.
  for (const id of ['syrup-reflex', 'spice-sequence']) {
    assert.ok(!fs.existsSync(`${CABINET}/${id}.html`), `${id}.html is not in the cabinet`);
    assert.ok(!byId.has(id), `${id} is not in the catalog`);
    assert.ok(!catalog.some(g => g.entrypoint.includes(id)), 'and no entrypoint points at it');
  }
  // The files that drive the arcade, rather than the prose that describes its history:
  // a changelog entry recording what a past release added is a record and stays.
  for (const file of ['games.js', 'app.js', 'icons-25d.js', 'games/catalog.json', 'games/arcade-controls.js']) {
    const src = fs.readFileSync(file, 'utf8');
    for (const word of ['syrup-reflex', 'spice-sequence']) {
      assert.ok(!src.includes(word), `${file} no longer mentions ${word}`);
    }
  }
  const shelves = new Set(catalog.map(g => g.category));
  assert.ok(!shelves.has('Reflex') && !shelves.has('Sequence'),
    'the two shelves those games were the only thing on went with them');
});

/*
  Snowthrow, and the loader no markup sweep could see.

  Its page built a clay.io leaderboard script in JavaScript: a protocol test
  concatenated with a bare hostname, handed to `document.createElement`. There was no
  src attribute to strip and no URL for the vetting sweeps to match, and the bundler
  read the hostname as a *local file it had failed to include* — so the game was
  refused for a reason nobody could read off the page, with a hostname in the report
  where an asset should have been. `scripts/fetch-games.mjs` now names that shape in
  one pattern and uses it twice: to take the block out, and to refuse an artefact that
  still has one. Both uses are held here, plus the stub that answers the call site the
  removal leaves behind.
*/
const LOADER = /document\.createElement\(\s*["']script["']\s*\)[\s\S]{0,600}?["']((?:[a-z0-9-]+\.)+[a-z]{2,}\/[^"'\s]*)["']/i;
const controlsSrc = fs.readFileSync('games/arcade-controls.js', 'utf8');

test('Snowthrow ships with the runtime-built loader gone, and the game itself untouched', () => {
  const html = fs.readFileSync('games/cabinet/snowthrow.html', 'utf8');
  assert.ok(!LOADER.test(html), 'no script is assembled for another origin at runtime');
  assert.ok(!/["']clay\.io\//i.test(html), 'and the hostname it was assembled from is not in the page');
  assert.ok(!/Clay\.gameKey|readyFunctions/.test(html), 'the shim the page installed in front of it went too');
  // The author's comment naming the service stays. It is a comment inside the game's
  // own bytes, it requests nothing, and this cabinet does not edit those bytes.
  assert.match(html, /\/\/ Clay\.io game id must be inserted here/, 'the comment is still the author’s');
  assert.match(html, /new Clay\.Leaderboard\(\{ id: 0000 \}\)/, 'and so is the call site');
  assert.ok(html.indexOf('arcade-controls.js') < html.indexOf('new Clay.Leaderboard'),
    'the stub is loaded before the code that calls it');
  assert.ok(!/https?:\/\//.test(html.replace(/https?:\/\/www\.w3\.org[^"'\s)]*/g, '')),
    'the artefact names no origin at all — every sprite is a data URI');
});

test('the fetch pipeline refuses an artefact that still builds a loader', () => {
  const script = fs.readFileSync('scripts/fetch-games.mjs', 'utf8');
  assert.match(script, /^const INLINE_LOADER = /m, 'the shape is defined once, not per game');
  assert.match(script, /    loader: INLINE_LOADER,\n/, 'and Snowthrow declares it');
  /*
    Two uses, and they are different rules. Proven by mutation rather than by reading:
    with the stripping half deleted the game falls back to a folder and vetting names
    the loader; with the vetting half deleted as well the pipeline reports the same game
    as ready and writes a page that still reaches for clay.io. The second is the reason
    this test exists — "no external tags" was passing on a page that had one.
  */
  assert.match(script, /if \(!game\.loader\.test\(body\)\) return m;/, 'stripping removes the block whole');
  assert.match(script, /const built = INLINE_LOADER\.exec\(html\);/, 'and vetting runs the same pattern over the artefact');
  assert.match(script, /builds a loader in JavaScript for/, 'in words a report can print');
  assert.match(script, /sink\.push\(`<script> \$\{loaderHost\(body\)/, 'naming the host it removed');
});

test('the stub in arcade-controls.js answers the leaderboard the game still calls', () => {
  /*
    Which methods the game calls is read out of the game rather than written down here:
    a stub that answers `show` and `post` today is not a stub that answers whatever a
    future upstream calls, and this is the assertion that would say so.
  */
  const html = fs.readFileSync('games/cabinet/snowthrow.html', 'utf8');
  const called = [...new Set([...html.matchAll(/leaderboard\.(\w+)\(/g)].map(m => m[1]))].sort();
  assert.deepEqual(called, ['post', 'show'], 'the end screen posts a score and then shows the board');

  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>',
    { url: 'https://example.test/games/cabinet/snowthrow.html', runScripts: 'outside-only' });
  dom.window.eval(controlsSrc);
  assert.ok(dom.window.Clay, 'the shim is on the window before any game code runs');
  // The game writes `{ id: 0000 }`. That is an octal literal, which its own non-strict
  // bytes allow and this module is not permitted to copy, so the value is written as the
  // number it evaluates to. The stub ignores its argument either way.
  const board = new dom.window.Clay.Leaderboard({ id: 0 });
  for (const m of called) assert.equal(typeof board[m], 'function', `the stub answers .${m}()`);

  // The game's own order: post once and show from inside its callback, then every later
  // click goes straight to show. Calling the callback is the part that matters — the
  // game sets `_scoreSubmitted` before it, so a stub that swallowed the callback would
  // leave the second click doing something the first one did not.
  const seen = [];
  const show = board.show.bind(board);
  const post = board.post.bind(board);
  board.show = opts => { seen.push('show'); return show(opts); };
  board.post = (entry, done) => { seen.push('post'); return post(entry, done); };
  board.post({ score: 7 }, () => board.show({}));
  assert.deepEqual(seen, ['post', 'show'], 'posting a score calls back, and the board is shown from inside it');
  board.show({});
  assert.deepEqual(seen, ['post', 'show', 'show'], 'a second click only shows');
});

test('the stub steps aside for a Clay that is really there', () => {
  // Nothing in this cabinet loads clay.io, so this branch is not reachable today. It is
  // asserted because the alternative is a shared control file that overwrites a global
  // belonging to whichever game it is injected into — a stub for one game's dead button
  // must not be able to break another game's live one.
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>',
    { url: 'https://example.test/games/cabinet/other.html', runScripts: 'outside-only' });
  dom.window.Clay = { mine: true };
  dom.window.eval(controlsSrc);
  assert.equal(dom.window.Clay.mine, true, 'an existing global is left alone');
  assert.equal(dom.window.Clay.Leaderboard, undefined, 'and not given our stub');
});
