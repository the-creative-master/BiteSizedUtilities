/**
 * The cabinet, driven for real.
 *
 * These mount `mountGames` into a jsdom document, feed it the actual
 * `games/catalog.json`, and click things. The point is that a shelf is a pile of
 * assertions about data the shelf does not own: how many games there are, which
 * titles exist, what the search box promises. Those drift, and only driving the real
 * mount against the real catalog catches it.
 *
 * The search case is the one that found a real bug. The box invited people to type
 * "Bloons TD"; the catalog title is "Bloons Tower Defense" and the id is
 * `bloons-TD`, so matching on space-joined fields found nothing at all. Suggestions
 * that come out of the data cannot go stale, and that is now asserted too.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

import { mountGames, gameCount, genreOf, touchFriendly, isHandmade, SPECIAL_FILTERS } from '../games.js';
import { GAMES_HISTORY_KEY, HISTORY_RECENT_MAX } from '../games-play-history.js';

const CATALOG = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8'));
const GAMES = Array.isArray(CATALOG) ? CATALOG : CATALOG.games;
const TITLES = new Set(GAMES.map(g => g.title));
const IDS = new Set(GAMES.map(g => g.id));

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A jsdom window with the globals this cabinet touches, plus a stubbed fetch that
 *  serves the real catalog. `innerWidth` is settable so the resize path can be
 *  driven rather than reasoned about. */
function makeDom({ width = 1200 } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'https://example.test/arcade/',
    pretendToBeVisual: true
  });
  const { window } = dom;

  for (const key of ['MutationObserver', 'Worker', 'Blob', 'URL', 'File', 'FileReader',
    'Image', 'DOMParser', 'getComputedStyle', 'Event', 'CustomEvent', 'KeyboardEvent',
    'MouseEvent', 'Node', 'Element', 'HTMLElement', 'requestAnimationFrame',
    'cancelAnimationFrame']) {
    if (window[key] !== undefined && globalThis[key] === undefined) globalThis[key] = window[key];
  }
  // AbortController has to come off the window: the global one and the window one are
  // not the same constructor, and code that mixes them throws.
  globalThis.AbortController = window.AbortController;
  globalThis.AbortSignal = window.AbortSignal;

  // Node 22 exposes `navigator` (and `localStorage`) as getter-only globals, so a
  // plain assignment throws. defineProperty replaces the descriptor instead.
  const defineGlobal = (name, value) => {
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  };
  defineGlobal('window', window);
  defineGlobal('document', window.document);
  defineGlobal('navigator', window.navigator);
  defineGlobal('localStorage', window.localStorage);
  defineGlobal('HTMLElement', window.HTMLElement);
  defineGlobal('Element', window.Element);
  defineGlobal('Node', window.Node);
  defineGlobal('Event', window.Event);

  Object.defineProperty(window, 'innerWidth', { value: width, writable: true, configurable: true });

  let fetches = 0;
  globalThis.fetch = async () => {
    fetches += 1;
    return { ok: true, status: 200, json: async () => CATALOG };
  };

  return { dom, window, root: window.document.getElementById('root'), fetchCount: () => fetches };
}

/** Everything the tests need out of a mounted cabinet. */
async function mount(width = 1200) {
  const env = makeDom({ width });
  const dispose = await mountGames(env.root);
  const $ = sel => Array.from(env.root.querySelectorAll(sel));
  const cards = () => $('.arcade-cartridge');
  const cardIds = () => cards().map(c => c.dataset.gameId);
  const banners = () => $('.arcade-section-banner').map(b => b.textContent);
  const chip = label => $('.gtab').find(b => b.textContent.startsWith(label));
  const chipCount = label => Number(chip(label)?.textContent.split('·')[1]?.trim());
  const starFor = id => $(`.arcade-fav-star`).find(s => s.dataset.favId === id);
  const cardFor = id => cards().find(c => c.dataset.gameId === id);
  const click = el => el.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  const key = (el, k) => el.dispatchEvent(new env.window.KeyboardEvent('keydown', { key: k, bubbles: true }));
  const statusText = () => $('.arcade-status')[0]?.textContent ?? '';
  return { ...env, dispose, $, cards, cardIds, banners, chip, chipCount, starFor, cardFor, click, key, statusText };
}

test('the whole catalog reaches the shelf', async t => {
  const c = await mount();

  await t.test('every valid game is a cartridge, and the count is exported', () => {
    assert.equal(c.cards().length, GAMES.length);
    assert.equal(gameCount, GAMES.length, 'gameCount is set from what was actually accepted');
    assert.deepEqual(new Set(c.cardIds()), IDS, 'no id is missing and none is invented');
  });

  await t.test('the genre row is read off the catalog, and every game is behind one', () => {
    // Read off the cabinet rather than written out here, and that is the point of
    // the change: this assertion used to name four genres by hand, and the six
    // games that were added with genres of their own were behind three of them at
    // best and none of them at worst. A row of chips that is a list in a source
    // file is a row that goes stale the moment the catalog does not.
    // Excluded by the mark the cupboard puts on a chip that is not a genre, rather
    // than by naming Favourites here: two such chips exist now and a third should
    // not need this line rewritten.
    const genres = c.$('.gtab').filter(b => b.dataset.genre && !b.dataset.notGenre).map(b => b.dataset.genre);
    assert.equal(genres[0], 'All', 'All leads the row');
    assert.deepEqual(genres, [...new Set(genres)], 'and no genre is offered twice');
    assert.ok(genres.includes('Action') && genres.includes('Puzzle')
      && genres.includes('Casual') && genres.includes('Fancade'),
      'the four the cabinet has always led with are still there');
    /*
      Read off the catalog, for the reason this test was rewritten in the first place:
      the six singleton genres used to be named here by hand, and two of them stopped
      existing when the games behind them went. A hardcoded list does not fail when a
      game is removed, it fails when a game is *added*, which is backwards.

      So the rule is stated as a rule instead: every category the catalog uses is
      offered as a chip, and any genre with exactly one game behind it — counted the
      same way the chip counts, by category or by tag — still gets its own chip rather
      than being folded into something bigger.
    */
    const behind = name => GAMES.filter(x => genreOf(x) === name
      || (Array.isArray(x.tags) && x.tags.map(tag => String(tag).toLowerCase()).includes(name.toLowerCase()))).length;
    for (const cat of new Set(GAMES.map(g => g.category))) {
      assert.ok(genres.includes(cat), `every category the catalog uses is offered as a chip: ${cat}`);
    }
    const singletons = [...new Set(GAMES.map(g => genreOf(g)))].filter(name => behind(name) === 1);
    assert.ok(singletons.length > 0, 'the catalog does still have genres only one game is behind');
    for (const fresh of singletons) {
      assert.ok(genres.includes(fresh), `a genre with one game in it still gets its own chip: ${fresh}`);
    }

    assert.equal(c.chipCount('All'), GAMES.length);
    for (const g of genres.slice(1)) {
      const expected = GAMES.filter(x => genreOf(x) === g
        || (Array.isArray(x.tags) && x.tags.map(tag => String(tag).toLowerCase()).includes(g.toLowerCase()))).length;
      assert.equal(c.chipCount(g), expected, `${g} chip counts by the rule it filters on`);
    }
    // Not asserted to sum to the cabinet, because they are filters and not a
    // partition: a Casual game tagged Puzzle is behind both chips. What has to hold
    // is that no game is unreachable — which is the thing a hardcoded row broke.
    const reached = new Set();
    for (const g of genres) {
      c.click(c.chip(g));
      for (const id of c.cardIds()) reached.add(id);
    }
    c.click(c.chip('All'));
    assert.equal(reached.size, GAMES.length, 'every game is behind at least one genre chip');
    assert.equal(c.cards().length, GAMES.length, 'and All is back to the whole cabinet');

    // Biggest shelf first, then alphabetically, so the row starts with the genres
    // that hold most of the cabinet instead of whatever order the data came in.
    // Checked against the numbers the chips print, because that is the only
    // ordering a person reading the row can verify.
    const counts = genres.slice(1).map(g => c.chipCount(g));
    const names = genres.slice(1);
    for (let i = 1; i < counts.length; i++) {
      assert.ok(counts[i - 1] > counts[i] || (counts[i - 1] === counts[i] && names[i - 1].localeCompare(names[i]) <= 0),
        `${names[i - 1]} (${counts[i - 1]}) is not ahead of ${names[i]} (${counts[i]}) by the stated rule`);
    }
  });

  await t.test('the handmade filter is the eight the attribution file marks with a star', () => {
    const chip = c.chip('\u{1F9C7} Handmade');
    assert.ok(chip, 'the chip is in the row');
    assert.equal(chip.dataset.notGenre, 'true', 'and it says it is not a genre, the way Favourites does');
    assert.ok(SPECIAL_FILTERS.includes('Handmade'), 'so the cupboard does not treat it as a category either');
    // A selection made before the catalog arrives is kept only if it still means
    // something, and neither filter that is not a genre is in the count of genres —
    // so the rebuild has to excuse them by the list rather than by naming one. No
    // test can select a chip before the catalog lands here, which is why this one is
    // a pin on the rule rather than on a click.
    assert.match(fs.readFileSync('games.js', 'utf8'), /!SPECIAL_FILTERS\.includes\(selectedGenre\)/,
      'the rebuild excuses both filters that are not genres by the list, not by naming one of them');

    const row = c.$('.gtab').map(b => b.dataset.genre);
    assert.equal(row[row.length - 1], 'Favourites', 'Favourites is still last');
    assert.equal(row[row.length - 2], 'Handmade', 'and Handmade sits with it instead of among the categories');

    const flagged = GAMES.filter(isHandmade).map(g => g.id).sort();
    assert.equal(flagged.length, 8, 'eight originals, as the attribution file has said since before there was a filter');
    assert.equal(c.chipCount('\u{1F9C7} Handmade'), flagged.length,
      'the number on the chip is the catalog, not a count written into a source file');

    c.click(chip);
    assert.deepEqual(c.cardIds().sort(), flagged, 'clicking it shows exactly those games');
    c.click(c.chip('All'));
    assert.equal(c.cards().length, GAMES.length, 'and All is still the whole cabinet afterwards');

    // One claim, made in two places, so it is read out of the file that owns it
    // rather than written down a second time here. The \u2605 rows are single-file games
    // whose filename is their catalog id; ten other rows in the same table are spelled
    // differently from theirs \u2014 a .htm, a capital, one renamed \u2014 which is why this is a
    // cross-check on the \u2605 rows and on the row count, and not a fuzzy match of every
    // path in the table.
    const attribution = fs.readFileSync('games/ATTRIBUTION.md', 'utf8');
    const table = [...attribution.matchAll(/^\|([^|\n]+)\|[^|\n]+\|\s*`games\/cabinet\/([^`]+)`\s*\|/gm)]
      .map(m => ({
        mark: m[1].includes('\u2605') ? 'star' : m[1].includes('\u2020') ? 'dagger' : m[1].includes('\u26a0') ? 'warn' : 'none',
        id: m[2].replace(/\.html$/, '')
      }));
    assert.equal(table.length, GAMES.length, 'the attribution table has a row for every game in the catalog');
    assert.equal(table.filter(r => r.mark === 'none').length, 0, 'and every row carries one of the three marks');
    assert.deepEqual(table.filter(r => r.mark === 'star').map(r => r.id).sort(), flagged,
      'so its \u2605 rows are exactly the games the catalog flags as handmade');

    // These are written in words, which is why nothing but reading them catches a
    // stale one: the seventy-fifth game landed with its table row added and all three
    // of these still saying seventy-four. Adding a game means updating the prose and
    // this map together, and the message says which number stopped matching.
    const words = { 'seventy-six': 76, 'fifty-one': 51, seventeen: 17, eight: 8 };
    const said = (re) => words[String(attribution.match(re)?.[1] ?? '').toLowerCase()];
    const countOf = (mark) => table.filter(r => r.mark === mark).length;
    assert.equal(said(/([A-Za-z-]+) games ship inside this repository/), GAMES.length, 'the header counts the cabinet it describes');
    assert.equal(said(/\*\*\u2605\*\* ([a-z-]+) were written/), countOf('star'), 'the summary counts the originals');
    assert.equal(said(/\*\*\u2020\*\* ([a-z-]+) games are other people/), countOf('dagger'), 'and the ones taken from elsewhere');
    assert.equal(said(/\*\*\u26a0\*\* ([a-z-]+) have no recorded provenance/), countOf('warn'), 'and the ones nobody has checked');
    assert.equal(said(/([A-Za-z-]+) games in this cabinet have no recorded provenance/), countOf('warn'),
      'in the section that owns that number as well');
  });

  await t.test('no "Other" chip exists while every category is recognised', () => {
    assert.equal(c.chip('Other'), undefined,
      'a permanent "Other · 0" would describe nothing; the chip appears only when a game needs it');
  });

  await t.test('the status line reports only what is known', () => {
    assert.equal(c.statusText(), `${GAMES.length} offline games ready to play`,
      'with nothing starred and nothing played, nothing else is claimed');
  });

  await t.test('the catalog is fetched once and cached', async () => {
    const before = c.fetchCount();
    const second = await mountGames(c.root);
    assert.equal(c.fetchCount(), before, 'a second mount serves from the module cache');
    second();
  });

  await t.test('disposing removes the shelf', () => {
    c.dispose();
    assert.equal(c.root.querySelector('.arcade-shelf-shell'), null);
  });
});

test('search matches what the box invites you to type', async t => {
  const c = await mount();
  const search = c.root.querySelector('.arcade-search-tray input');
  const type = value => {
    search.value = value;
    search.dispatchEvent(new c.window.Event('input', { bubbles: true }));
  };

  await t.test('"Bloons TD" finds the Bloons games', () => {
    // This is the bug. The title is "Bloons Tower Defense" and the id is
    // `bloons-TD`, so neither field contains "bloons td" with a space in it.
    type('Bloons TD');
    const found = c.cardIds();
    assert.ok(found.length >= 1, 'the phrase the placeholder suggests must find something');
    assert.ok(found.every(id => id.includes('bloons')), `only Bloons games, got ${found.join(', ')}`);
  });

  await t.test('a hyphenated id and a spaced title agree', () => {
    type('bloons-td');
    const byId = c.cardIds().length;
    type('Bloons TD');
    assert.equal(c.cardIds().length, byId, 'separators are folded, so both spellings match the same games');
  });

  await t.test('the placeholder names games that exist', () => {
    const named = search.placeholder.replace(/…$/, '').replace(/^Search /, '').split(',').map(x => x.trim());
    for (const name of named) {
      type(name);
      assert.ok(c.cards().length > 0, `the placeholder suggests "${name}", and that search finds nothing`);
    }
  });

  await t.test('titles, tags and ids all match', () => {
    type('2048');
    assert.ok(c.cardIds().includes('2048'), 'by title');
    type('fancade');
    assert.ok(c.cards().length > 0, 'by tag or category');
  });

  await t.test('the genre filter and the search combine', () => {
    type('');
    c.click(c.chip('Puzzle'));
    const puzzle = c.cardIds();
    assert.ok(puzzle.length > 0 && puzzle.length < GAMES.length);
    type('a');
    assert.ok(c.cardIds().every(id => puzzle.includes(id)), 'searching inside a genre narrows it, never widens it');
    c.click(c.chip('All'));
  });

  await t.test('a search with no results suggests only real titles', () => {
    type('zzzznotagame');
    assert.equal(c.cards().length, 0);
    const empty = c.root.querySelector('.empty-shelf');
    assert.ok(empty, 'an empty shelf is shown');
    assert.match(empty.textContent, /zzzznotagame/, 'and it repeats what was typed');

    const suggested = Array.from(empty.querySelectorAll('.empty-shelf-hint'))
      .flatMap(p => [...p.textContent.matchAll(/"([^"]+)"/g)].map(m => m[1]));
    assert.ok(suggested.length >= 1, 'it offers something to try');
    for (const title of suggested) {
      assert.ok(TITLES.has(title), `"${title}" is suggested by the empty shelf but is not in the catalog`);
    }

    const reset = empty.querySelector('button');
    assert.ok(reset, 'and a way back to the whole cabinet');
    c.click(reset);
    assert.equal(c.cards().length, GAMES.length, 'which restores every game');
    assert.equal(search.value, '', 'and clears the box');
  });

  c.dispose();
});

test('shelves can be ordered, and the order is the one the chip promises', async t => {
  const c = await mount();
  const sortChip = label => c.$('.arcade-sort-chip').find(b => b.textContent === label);
  const titlesOnShelf = () => c.$('.arcade-cartridge .object-label').map(l => l.textContent);

  await t.test('six orders are offered, and featured is the starting one', () => {
    const labels = c.$('.arcade-sort-chip').map(b => b.textContent);
    assert.deepEqual(labels, ['Featured first', 'A to Z', 'Grouped by genre', 'Touch friendly first',
      'Recently played', 'Most played']);
    assert.equal(sortChip('Featured first').getAttribute('aria-pressed'), 'true');
    for (const other of ['A to Z', 'Grouped by genre', 'Touch friendly first', 'Recently played', 'Most played']) {
      assert.equal(sortChip(other).getAttribute('aria-pressed'), 'false');
    }
  });

  await t.test('grouped by genre puts every genre on its own shelf, biggest first', () => {
    c.click(sortChip('Grouped by genre'));
    const banners = c.banners().filter(b => !b.startsWith('⟲'));
    const expected = new Map();
    for (const game of GAMES) {
      const name = genreOf(game);
      expected.set(name, (expected.get(name) || 0) + 1);
    }
    const ordered = [...expected.keys()]
      .sort((a, b) => expected.get(b) - expected.get(a) || a.localeCompare(b));
    assert.deepEqual(banners, ordered.map(name => `${name.toUpperCase()} · ${expected.get(name)}`),
      'one shelf per genre, each named with its own count, biggest shelf first');
    assert.equal(c.cards().length, GAMES.length, 'and nothing fell between the shelves');

    // Each shelf is alphabetical inside, which is what makes a shelf browsable
    // rather than a pile. Read per shelf rather than across the whole cabinet,
    // because the shelves themselves are deliberately not in alphabetical order.
    const sections = c.$('.arcade-section').filter(sec => {
      const head = sec.querySelector('.arcade-section-banner');
      return head && !head.textContent.startsWith('⟲');
    });
    assert.equal(sections.length, ordered.length);
    for (const section of sections) {
      const titles = [...section.querySelectorAll('.arcade-cartridge .object-label')].map(l => l.textContent);
      assert.deepEqual(titles, [...titles].sort((a, b) => a.localeCompare(b)),
        `${section.querySelector('.arcade-section-banner').textContent} is alphabetical inside`);
    }
  });

  await t.test('touch friendly first is derived from what the catalog says about controls', () => {
    c.click(sortChip('Touch friendly first'));
    assert.deepEqual(c.banners().filter(b => !b.startsWith('⟲')), ['👆 PLAYS WITH A THUMB FIRST'],
      'one shelf, named after the order');
    const ids = c.cardIds();
    assert.equal(ids.length, GAMES.length);
    const byId = new Map(GAMES.map(g => [g.id, g]));
    const flags = ids.map(id => touchFriendly(byId.get(id)));
    // Two groups, and the friendly one is entirely before the other: a single
    // unfriendly game sitting among the friendly ones would mean the order is not
    // the one the chip promises.
    const firstNo = flags.indexOf(false);
    assert.ok(firstNo > -1, 'some of the cabinet needs a keyboard, or the order would say nothing');
    assert.ok(flags.slice(firstNo).every(flag => flag === false),
      'everything after the first keyboard-only game is keyboard-only too');
    assert.equal(flags.filter(Boolean).length, GAMES.filter(touchFriendly).length,
      'and the count agrees with the catalog\u2019s own controls lines');
    assert.deepEqual(ids.slice(0, firstNo),
      [...ids.slice(0, firstNo)].sort((a, b) => byId.get(a).title.localeCompare(byId.get(b).title)),
      'alphabetical inside the friendly half, so the order is stable rather than dealt');
    for (const game of GAMES.filter(g => !touchFriendly(g))) {
      assert.ok(!/touch|tap|swipe/i.test(game.controls), `${game.title} says it needs more than a thumb`);
    }
  });

  await t.test('A to Z really is alphabetical', () => {
    c.click(sortChip('A to Z'));
    const titles = titlesOnShelf();
    const sorted = [...titles].sort((a, b) => a.localeCompare(b));
    assert.deepEqual(titles, sorted);
    assert.deepEqual(c.banners(), ['✦ EVERY GAME, A TO Z'], 'one shelf, named after the order');
    assert.equal(sortChip('A to Z').getAttribute('aria-pressed'), 'true');
    assert.equal(sortChip('Featured first').getAttribute('aria-pressed'), 'false');
  });

  await t.test('featured first puts the featured games on top, and shelves the rest by genre', () => {
    c.click(sortChip('Featured first'));
    // The recently played shelf is its own thing and only appears once something has
    // been opened, so it is filtered out here the way the other orders filter it.
    const sections = c.$('.arcade-section')
      .filter(sec => !sec.querySelector('.arcade-section-banner').textContent.startsWith('⟲'));
    const banners = sections.map(sec => sec.querySelector('.arcade-section-banner').textContent);

    assert.equal(banners[0], '★ FAN FAVORITES & FANCADE', 'the favourites are the top shelf');
    assert.ok(banners.length > 2, `and the cabinet is not one shelf with a pile beside it: ${banners.join(' | ')}`);
    assert.ok(!banners.some(b => /MORE/i.test(b)),
      'nothing is called "more": every game nobody marked featured is not a category, and saying so told you nothing about forty-odd games');

    for (const card of Array.from(sections[0].querySelectorAll('.arcade-cartridge'))) {
      assert.ok(GAMES.find(g => g.id === card.dataset.gameId).featured, `${card.dataset.gameId} is on the featured shelf`);
    }

    // Under the favourites: one shelf per genre, biggest first, its own games on it,
    // its count in the heading, and between them every remaining game exactly once.
    const expected = new Map();
    for (const g of GAMES.filter(x => !x.featured)) {
      const name = genreOf(g);
      expected.set(name, (expected.get(name) || 0) + 1);
    }
    const order = [...expected.keys()].sort((a, b) => expected.get(b) - expected.get(a) || a.localeCompare(b));
    assert.deepEqual(banners.slice(1), order.map(name => `${name.toUpperCase()} · ${expected.get(name)}`),
      'the shelves underneath are the genres that are left, biggest first, with their counts');

    const seen = [];
    for (const sec of sections.slice(1)) {
      const name = sec.querySelector('.arcade-section-banner').textContent.split(' · ')[0];
      const titles = [];
      for (const card of Array.from(sec.querySelectorAll('.arcade-cartridge'))) {
        const game = GAMES.find(g => g.id === card.dataset.gameId);
        assert.equal(genreOf(game).toUpperCase(), name, `${game.title} is on the ${name} shelf and no other`);
        seen.push(game.id);
        titles.push(game.title);
      }
      assert.deepEqual(titles, [...titles].sort((a, b) => a.localeCompare(b)), 'alphabetical inside the shelf');
    }
    assert.deepEqual([...seen].sort(), GAMES.filter(g => !g.featured).map(g => g.id).sort(),
      'and every game that is not a favourite is on exactly one of them');
  });

  await t.test('an order with nothing to order says so instead of pretending', () => {
    c.click(sortChip('Most played'));
    assert.deepEqual(c.banners(), ['▣ MOST PLAYED HERE'], 'the chip still reads as selected');
    assert.equal(c.cards().length, 0,
      'all 75 under a "most played" banner when every count is zero would claim an ordering that has not happened');
    const note = c.root.querySelector('.arcade-nothing-yet');
    assert.ok(note, 'with the reason underneath');
    assert.match(note.textContent, /Nothing has been played/);
    assert.match(c.statusText(), new RegExp(`^${GAMES.length} offline games`), 'the count line is unaffected');

    c.click(sortChip('Recently played'));
    assert.match(c.root.querySelector('.arcade-nothing-yet').textContent, /Nothing has been opened/);
    c.click(sortChip('Featured first'));
    assert.equal(c.root.querySelector('.arcade-nothing-yet'), null);
  });

  c.dispose();
});

test('starring a game is kept, and says so honestly', async t => {
  const c = await mount();
  const target = GAMES[0].id;

  await t.test('the star starts unstared and the chip starts at zero', () => {
    assert.equal(c.chipCount('★ Favourites'), 0);
    assert.equal(c.starFor(target).textContent, '☆');
    assert.equal(c.starFor(target).getAttribute('aria-pressed'), 'false');
  });

  await t.test('clicking it stars the game and raises the count', () => {
    c.click(c.starFor(target));
    assert.equal(c.chipCount('★ Favourites'), 1);
    const star = c.starFor(target);
    assert.equal(star.textContent, '★');
    assert.equal(star.getAttribute('aria-pressed'), 'true');
    assert.match(star.getAttribute('aria-label'), /Remove/, 'the label describes the next act, not the last one');
    assert.ok(c.root.querySelector('.arcade-fav-star.is-starred'),
      'the star carries its state in a class as well as in aria-pressed, so the CSS can show it');
    assert.equal(c.root.querySelectorAll('.arcade-fav-star.is-starred').length, 1, 'and only that one');
  });

  await t.test('starring did not open the game', () => {
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, true,
      'the star sits beside the cartridge and must not launch it');
  });

  await t.test('the Favourites shelf shows exactly the starred games', () => {
    c.click(c.chip('★ Favourites'));
    assert.deepEqual(c.cardIds(), [target]);
    assert.match(c.statusText(), /1 starred/);
    c.click(c.chip('All'));
  });

  await t.test('unstarring removes it', () => {
    c.click(c.starFor(target));
    assert.equal(c.chipCount('★ Favourites'), 0);
    assert.equal(c.starFor(target).textContent, '☆');
  });

  await t.test('the star is on disk, not just in memory', () => {
    c.click(c.starFor(target));
    const stored = JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY));
    assert.deepEqual(stored.favourites, [target]);
  });

  c.dispose();
});

test('a fresh mount of the cabinet reads back what the last one stored', async () => {
  // Same window and same storage, which is what a reload is. Mounting a second jsdom
  // instead would hand the test a fresh localStorage and measure nothing at all.
  const env = makeDom();
  const target = GAMES[0].id;

  const first = await mountGames(env.root);
  const starOf = id => Array.from(env.root.querySelectorAll('.arcade-fav-star')).find(s => s.dataset.favId === id);
  const favChipCount = () => {
    const chip = Array.from(env.root.querySelectorAll('.gtab')).find(b => b.textContent.startsWith('★ Favourites'));
    return Number(chip.textContent.split('·')[1].trim());
  };

  starOf(target).dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  const played = GAMES.find(g => !g.age).id;
  env.root.querySelector(`[data-game-id="${played}"]`)
    .dispatchEvent(new env.window.MouseEvent('click', { bubbles: true }));
  assert.equal(favChipCount(), 1);
  first();

  const second = await mountGames(env.root);
  assert.equal(favChipCount(), 1, 'the star came back');
  assert.equal(starOf(target).textContent, '★');
  assert.equal(starOf(target).getAttribute('aria-pressed'), 'true');
  const pill = env.root.querySelector(`[data-game-id="${played}"] .arcade-playcount-pill`);
  assert.ok(pill, 'and so did the play count');
  assert.equal(pill.textContent, '▸ played 1×');
  assert.ok(env.root.querySelectorAll('.arcade-section-banner').length >= 1);
  const banners = Array.from(env.root.querySelectorAll('.arcade-section-banner')).map(b => b.textContent);
  assert.ok(banners.some(b => b.startsWith('⟲ RECENTLY PLAYED')), `recent shelf came back: ${banners.join(' | ')}`);
  second();
});

test('opening a game is what makes it recently played', async t => {
  const c = await mount();
  const first = GAMES.find(g => !g.age).id;
  const second = GAMES.find(g => !g.age && g.id !== first).id;

  await t.test('no recent shelf before anything is opened', () => {
    assert.ok(!c.banners().some(b => b.includes('RECENTLY PLAYED')));
    assert.ok(!c.statusText().includes('played from this browser'));
  });

  await t.test('opening a game records the play', () => {
    c.click(c.cardFor(first));
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, false, 'the player opened');
    const stored = JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY));
    assert.deepEqual(stored.recent, [first]);
    assert.equal(stored.plays[first], 1);
  });

  await t.test('the cartridge now carries its own count', () => {
    const pill = c.cardFor(first).querySelector('.arcade-playcount-pill');
    assert.ok(pill, 'a count pill appears');
    assert.equal(pill.textContent, '▸ played 1×');
    assert.match(pill.title, /from this browser/, 'it claims only what this browser knows');
  });

  await t.test('a recently played shelf appears, and the status line says so', () => {
    assert.ok(c.banners().some(b => b.startsWith('⟲ RECENTLY PLAYED')), c.banners().join(' | '));
    assert.match(c.statusText(), /1 played from this browser/);
  });

  await t.test('opening a second game puts it first without duplicating', () => {
    c.click(c.cardFor(second));
    const stored = JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY));
    assert.deepEqual(stored.recent, [second, first], 'most recent first');
    assert.equal(stored.recent.length, 2);
  });

  await t.test('re-opening the first moves it back to the front', () => {
    c.click(c.cardFor(first));
    assert.deepEqual(JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY)).recent, [first, second]);
    assert.equal(JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY)).plays[first], 2);
  });

  await t.test('the Recently played order follows that list', () => {
    c.click(c.$('.arcade-sort-chip').find(b => b.textContent === 'Recently played'));
    assert.deepEqual(c.cardIds().slice(0, 2), [first, second]);
    assert.deepEqual(c.banners(), ['⟲ RECENTLY PLAYED'], 'and it is not drawn twice');
  });

  await t.test('Most played puts the twice-opened game first', () => {
    c.click(c.$('.arcade-sort-chip').find(b => b.textContent === 'Most played'));
    assert.equal(c.cardIds()[0], first);
  });

  await t.test('Escape closes the player', () => {
    c.click(c.cardFor(first));
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, false);
    c.key(c.window.document, 'Escape');
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, true, 'Escape closes it');
  });

  await t.test('the close button closes it too', () => {
    c.click(c.cardFor(first));
    c.click(c.root.querySelector('.window-close-x'));
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, true);
  });

  c.dispose();
});

test('the recent list is capped, so a long session cannot grow it without end', async t => {
  const c = await mount();
  for (let i = 0; i < HISTORY_RECENT_MAX + 5; i++) {
    const game = GAMES[i % GAMES.length];
    c.click(c.cardFor(game.id));
  }
  const stored = JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY));
  assert.ok(stored.recent.length <= HISTORY_RECENT_MAX, `held ${stored.recent.length}`);
  assert.equal(new Set(stored.recent).size, stored.recent.length, 'with no duplicates');
  c.dispose();
});

test('clearing the history is offered, works, and says what it did', async t => {
  const c = await mount();
  const note = c.root.querySelector('.arcade-history-note');
  const clear = c.root.querySelector('.arcade-clear-history');

  await t.test('what is stored is disclosed before anything is stored', () => {
    assert.match(note.textContent, /this browser only/, 'it says where the data lives');
    assert.match(note.textContent, /no account, no upload/, 'and that it does not leave');
    assert.equal(clear.disabled, false);
  });

  await t.test('after a play, clearing removes the count and the shelf', () => {
    const target = GAMES.find(g => !g.age).id;
    c.click(c.cardFor(target));
    assert.ok(c.root.querySelector('.arcade-playcount-pill'));

    c.click(clear);
    const stored = JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY));
    assert.deepEqual(stored.recent, []);
    assert.deepEqual(stored.plays, {});
    assert.deepEqual(stored.favourites, []);
    assert.equal(c.root.querySelector('.arcade-playcount-pill'), null, 'the count pill is gone from the shelf');
    assert.ok(!c.banners().some(b => b.includes('RECENTLY PLAYED')), 'and so is the recent shelf');
    assert.match(note.textContent, /^Cleared\./, 'the note reports the clear rather than staying silent');
  });

  await t.test('when storage is unavailable the button is disabled and the note says why', async () => {
    const env = makeDom();
    // Removing storage entirely is what a browser set to block site data does.
    Object.defineProperty(env.window, 'localStorage', {
      get() { throw new Error('blocked'); },
      configurable: true
    });
    Object.defineProperty(globalThis, 'localStorage', { value: undefined, writable: true, configurable: true });
    const dispose = await mountGames(env.root);
    const note2 = env.root.querySelector('.arcade-history-note');
    const clear2 = env.root.querySelector('.arcade-clear-history');
    assert.equal(clear2.disabled, true, 'there is nothing to clear');
    assert.match(note2.textContent, /no usable local storage/);
    assert.match(env.root.querySelector('.arcade-status').textContent, /nothing is remembered/);
    dispose();
  });

  c.dispose();
});

test('the surprise button respects the shelf and does not repeat itself', async t => {
  const c = await mount();
  const surprise = c.$('.gbtn-primary').find(b => b.textContent.includes('Surprise'));

  await t.test('it opens a game', () => {
    c.click(surprise);
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, false);
  });

  await t.test('ten surprises in a row never offer the same game twice running', () => {
    const seen = [];
    for (let i = 0; i < 10; i++) {
      c.click(surprise);
      const id = c.root.querySelector('.arcade-launcher-title').textContent;
      seen.push(id);
    }
    for (let i = 1; i < seen.length; i++) {
      assert.notEqual(seen[i], seen[i - 1], 'a surprise that repeats itself looks broken rather than random');
    }
  });

  await t.test('inside a genre it only offers that genre', () => {
    c.click(c.chip('Puzzle'));
    for (let i = 0; i < 6; i++) {
      c.click(surprise);
      const title = c.root.querySelector('.arcade-launcher-title').textContent;
      const game = GAMES.find(g => g.title === title);
      assert.ok(game.category === 'Puzzle' || (game.tags || []).some(t => t.toLowerCase() === 'puzzle'),
        `${title} is not a Puzzle game`);
    }
  });

  c.dispose();
});

test('the shelf is walked with the keys, and re-laid-out when the window changes', async t => {
  const c = await mount(1200);

  await t.test('three across on a wide window', () => {
    const firstRow = c.root.querySelector('.shelf-objects-grid');
    assert.ok(firstRow.className.includes('shelf-cols-3'), firstRow.className);
  });

  await t.test('arrow keys move along the shelf', () => {
    const cards = c.cards();
    cards[0].focus();
    assert.equal(c.window.document.activeElement, cards[0]);
    c.key(cards[0], 'ArrowRight');
    assert.equal(c.window.document.activeElement.dataset.gameId, cards[1].dataset.gameId);
    c.key(c.window.document.activeElement, 'ArrowDown');
    assert.equal(c.window.document.activeElement.dataset.gameId, cards[4].dataset.gameId,
      'down moves a whole row of three');
    c.key(c.window.document.activeElement, 'Home');
    assert.equal(c.window.document.activeElement.dataset.gameId, cards[0].dataset.gameId);
    c.key(c.window.document.activeElement, 'End');
    assert.equal(c.window.document.activeElement.dataset.gameId, cards[cards.length - 1].dataset.gameId);
  });

  await t.test('an arrow past the end does nothing rather than throwing', () => {
    const cards = c.cards();
    cards[cards.length - 1].focus();
    c.key(cards[cards.length - 1], 'ArrowRight');
    assert.equal(c.window.document.activeElement.dataset.gameId, cards[cards.length - 1].dataset.gameId);
  });

  await t.test('narrowing the window re-lays-out to two across', async () => {
    Object.defineProperty(c.window, 'innerWidth', { value: 480, writable: true, configurable: true });
    c.window.dispatchEvent(new c.window.Event('resize'));
    await wait(260);                        // the relayout is debounced at 180ms
    const grid = c.root.querySelector('.shelf-objects-grid');
    assert.ok(grid.className.includes('shelf-cols-2'), grid.className);
  });

  await t.test('disposing stops the relayout from touching a removed shelf', async () => {
    c.dispose();
    Object.defineProperty(c.window, 'innerWidth', { value: 1200, writable: true, configurable: true });
    c.window.dispatchEvent(new c.window.Event('resize'));
    await wait(260);
    assert.equal(c.root.querySelector('.arcade-shelf-shell'), null, 'nothing was rebuilt after disposal');
  });
});

test('the age warning still stands between the shelf and the game', async t => {
  // Covered in depth by tests/games-age-gate.test.js. This is the regression guard
  // for the overhaul: the star and the play count were added to the same cartridge,
  // and neither may become a route round the gate.
  const c = await mount();
  const rated = GAMES.find(g => g.age);
  assert.ok(rated, 'the catalog still has its rated game');

  await t.test('the rating is visible on the shelf, before opening', () => {
    const pill = c.cardFor(rated.id).querySelector('.arcade-age-pill');
    assert.ok(pill, 'the cartridge carries the pill');
    assert.match(pill.textContent, new RegExp(rated.age.replace('+', '\\+')));
  });

  await t.test('opening it gates every route in', () => {
    c.click(c.cardFor(rated.id));
    const player = c.root.querySelector('.arcade-player-window');
    assert.ok(player.querySelector('.arcade-age-gate'), 'the gate is up');
    assert.equal(player.querySelector('.window-head-actions').hidden, true, 'header links are dark');
    assert.equal(player.querySelector('.arcade-launcher-card').hidden, true, 'and so is the launcher');
  });

  // stop() empties the player, so the close button only exists while it is open.
  // Clicking a null was the failure here, not the cabinet.
  const closePlayer = () => {
    const x = c.root.querySelector('.window-close-x');
    if (x) c.click(x);
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, true);
  };

  await t.test('starring it does not open it', () => {
    closePlayer();
    c.click(c.starFor(rated.id));
    assert.equal(c.root.querySelector('.arcade-player-window').hidden, true);
    assert.equal(c.chipCount('★ Favourites'), 1);
  });

  await t.test('entering the gate leaves no play count behind', () => {
    // The gate promises "nothing here is remembered", and a running tally of how
    // often the one adult-rated game was opened is the trace that promise rules out.
    closePlayer();
    c.window.localStorage.removeItem(GAMES_HISTORY_KEY);
    c.click(c.cardFor(rated.id));
    c.click(c.root.querySelector('.arcade-age-actions .gbtn-primary'));   // "I am 16+. Open it."
    assert.equal(c.root.querySelector('.arcade-age-gate'), null, 'the gate was answered');

    const stored = c.window.localStorage.getItem(GAMES_HISTORY_KEY);
    const plays = stored ? (JSON.parse(stored).plays ?? {}) : {};
    assert.equal(plays[rated.id], undefined, 'opening a rated game is not counted');
    assert.equal(c.cardFor(rated.id).querySelector('.arcade-playcount-pill'), null,
      'and no count pill appears on its cartridge');
    assert.ok(!c.statusText().includes('played from this browser'), 'nor in the count line');
  });

  await t.test('an unrated game is still counted, so the rule is about the rating', () => {
    const plain = GAMES.find(g => !g.age);
    closePlayer();
    c.click(c.cardFor(plain.id));
    const stored = JSON.parse(c.window.localStorage.getItem(GAMES_HISTORY_KEY));
    assert.equal(stored.plays[plain.id], 1, 'the exception is the rating, not the recording');
  });

  c.dispose();
});
