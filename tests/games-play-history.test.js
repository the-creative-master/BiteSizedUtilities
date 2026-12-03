/**
 * What the cabinet remembers.
 *
 * These are unit tests for the storage module alone, with a hand-built localStorage,
 * because the interesting failures are storage failures and they cannot be reached
 * through the UI: a private window, a full quota, and a host that accepts a write
 * and keeps nothing all look identical from the outside until something is read back.
 *
 * The read-back case is the one that matters most. `setItem` returning without
 * throwing proves nothing, and a cabinet that reports "starred" for a star that is
 * gone after a reload is worse than one that never offered stars.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAMES_HISTORY_KEY, HISTORY_RECENT_MAX, HISTORY_PLAY_MAX, HISTORY_FAVOURITES_MAX,
  emptyHistory, sanitizeHistory, loadHistory, saveHistory, recordPlay,
  toggleFavourite, clearHistory, historyAvailable, distinctPlays, totalPlays,
  recentKnown, favouritesKnown
} from '../games-play-history.js';

/** A localStorage that behaves. `breakWrite` makes it swallow writes the way a full
 *  quota or a private window does: no throw, nothing kept. */
function installStorage({ breakWrite = false, breakRead = false, throwOnWrite = false } = {}) {
  const held = new Map();
  const store = {
    get length() { return held.size; },
    key: i => [...held.keys()][i] ?? null,
    getItem(k) { if (breakRead) throw new Error('read blocked'); return held.has(k) ? held.get(k) : null; },
    setItem(k, v) {
      if (throwOnWrite) throw new Error('quota exceeded');
      if (breakWrite) return;          // the failure that looks like success
      held.set(k, String(v));
    },
    removeItem(k) { held.delete(k); },
    clear() { held.clear() }
  };
  globalThis.localStorage = store;
  return { store, held };
}

function uninstallStorage() {
  delete globalThis.localStorage;
}

test('the key is versioned, so a later shape need not read the old one', () => {
  assert.equal(GAMES_HISTORY_KEY, 'arcade-play-history-v1');
  assert.match(GAMES_HISTORY_KEY, /-v\d+$/, 'a storage key with no version cannot be migrated');
});

test('the caps are the documented ones', () => {
  assert.equal(HISTORY_RECENT_MAX, 24);
  assert.equal(HISTORY_PLAY_MAX, 9999);
  assert.equal(HISTORY_FAVOURITES_MAX, 40);
});

test('empty history has every field, so no caller needs a guard', () => {
  const blank = emptyHistory();
  assert.deepEqual(Object.keys(blank).sort(), ['favourites', 'plays', 'recent', 'savedAt']);
  assert.deepEqual(blank.recent, []);
  assert.deepEqual(blank.favourites, []);
  assert.deepEqual(blank.plays, {});
  assert.equal(blank.savedAt, null);
});

test('sanitizeHistory turns garbage into an empty history instead of throwing', async t => {
  const junk = [null, undefined, 0, '', 'text', [], true, NaN, () => {}];
  for (const value of junk) {
    const clean = sanitizeHistory(value);
    assert.deepEqual(clean.recent, [], `${String(value)} should yield no recent list`);
    assert.deepEqual(clean.favourites, []);
    assert.deepEqual(clean.plays, {});
  }

  await t.test('a nested object is not mistaken for a history', () => {
    assert.deepEqual(sanitizeHistory({ recent: { 0: 'a' } }).recent, [], 'an object is not an array');
  });
});

test('sanitizeHistory drops ids that are not shaped like catalog ids', () => {
  const clean = sanitizeHistory({
    recent: ['2048', 'roper', '../escape', '<script>', 'UPPER', '', null, 42, 'a'.repeat(200)],
    favourites: ['bitlife', 'has space', 'ok-id'],
    plays: { '2048': 3, 'bad id': 5, '': 2 }
  });
  assert.deepEqual(clean.recent, ['2048', 'roper'], 'path separators, markup, capitals and over-long ids are dropped');
  assert.deepEqual(clean.favourites, ['bitlife', 'ok-id'], 'a space is not in a catalog id');
  assert.deepEqual(Object.keys(clean.plays), ['2048']);
});

test('sanitizeHistory de-duplicates and keeps the first occurrence', () => {
  const clean = sanitizeHistory({ recent: ['a', 'b', 'a', 'c', 'b'], favourites: ['x', 'x', 'y'] });
  assert.deepEqual(clean.recent, ['a', 'b', 'c']);
  assert.deepEqual(clean.favourites, ['x', 'y']);
});

test('sanitizeHistory clamps counts rather than trusting them', () => {
  const clean = sanitizeHistory({
    plays: { a: 5, b: -3, c: '7', d: Number.POSITIVE_INFINITY, e: 2.9, f: null, g: Number.NaN, h: HISTORY_PLAY_MAX + 500 }
  });
  assert.equal(clean.plays.a, 5);
  assert.equal(clean.plays.b, undefined, 'a negative count is not a count');
  assert.equal(clean.plays.c, 7, 'a numeric string is read as a number');
  assert.equal(clean.plays.d, undefined, 'infinity is not a count');
  assert.equal(clean.plays.e, 2, 'fractional plays are floored');
  assert.equal(clean.plays.f, undefined);
  assert.equal(clean.plays.g, undefined);
  assert.equal(clean.plays.h, HISTORY_PLAY_MAX, 'capped, so a stuck loop cannot grow it without end');
});

test('sanitizeHistory caps list lengths', () => {
  const many = Array.from({ length: HISTORY_RECENT_MAX * 3 }, (_, i) => `g${i}`);
  const clean = sanitizeHistory({ recent: many, favourites: many });
  assert.equal(clean.recent.length, HISTORY_RECENT_MAX);
  assert.equal(clean.favourites.length, HISTORY_FAVOURITES_MAX);
});

test('sanitizeHistory caps how many play counts it keeps', () => {
  const plays = {};
  for (let i = 0; i < HISTORY_RECENT_MAX * 10; i++) plays[`g${i}`] = 1;
  assert.ok(Object.keys(sanitizeHistory({ plays }).plays).length <= HISTORY_RECENT_MAX * 4,
    'a stored object cannot arrive with a thousand keys and be kept whole');
});

test('with no storage at all, everything still answers', () => {
  uninstallStorage();
  assert.equal(historyAvailable(), false);
  assert.deepEqual(loadHistory(), emptyHistory());
  assert.equal(saveHistory({ recent: ['a'] }), null, 'a write with nowhere to go is not a save');
  const played = recordPlay('2048');
  assert.equal(played.saved, false);
  assert.equal(played.rejected, false);
  assert.deepEqual(played.history.recent, ['2048'], 'the session still works from memory');
  assert.equal(clearHistory().saved, false);
});

test('a storage that throws on read is treated as absent', () => {
  installStorage({ breakRead: true });
  assert.equal(historyAvailable(), false);
  assert.deepEqual(loadHistory(), emptyHistory());
  uninstallStorage();
});

test('a storage that throws on write reports the failure', () => {
  installStorage({ throwOnWrite: true });
  assert.equal(historyAvailable(), true, 'it can be read, so it exists');
  assert.equal(saveHistory({ recent: ['a'] }), null);
  const played = recordPlay('2048');
  assert.equal(played.saved, false);
  assert.deepEqual(played.history.recent, ['2048'], 'memory still holds it');
  uninstallStorage();
});

test('a storage that swallows writes is caught by reading back', () => {
  // The whole reason saveHistory exists in this shape. setItem returns happily and
  // nothing is kept, which is what a private window and a full quota both do.
  const { held } = installStorage({ breakWrite: true });
  const saved = saveHistory({ recent: ['2048'], plays: { '2048': 1 } });
  assert.equal(saved, null, 'a write that did not persist must not be reported as a save');
  assert.equal(held.size, 0, 'nothing was actually stored');
  uninstallStorage();
});

test('a real round trip saves, reads back and normalises', () => {
  const { held } = installStorage();
  const saved = saveHistory({ recent: ['2048', 'roper'], favourites: ['bitlife'], plays: { '2048': 4 } });
  assert.ok(saved, 'saved');
  assert.equal(typeof saved.savedAt, 'number', 'the save is stamped');
  assert.equal(held.size, 1);

  const reloaded = loadHistory();
  assert.deepEqual(reloaded.recent, ['2048', 'roper']);
  assert.deepEqual(reloaded.favourites, ['bitlife']);
  assert.deepEqual(reloaded.plays, { '2048': 4 });
  assert.equal(reloaded.savedAt, saved.savedAt);
  uninstallStorage();
});

test('stored JSON that does not parse is dropped, not surfaced', () => {
  const { held } = installStorage();
  held.set(GAMES_HISTORY_KEY, '{not json at all');
  assert.deepEqual(loadHistory(), emptyHistory(), 'the cabinet opens with no history');
  // and the next play replaces the bad value rather than failing forever
  const played = recordPlay('2048');
  assert.equal(played.saved, true);
  assert.deepEqual(loadHistory().recent, ['2048']);
  uninstallStorage();
});

test('recordPlay moves the game to the front and raises its count', () => {
  installStorage();
  let state = emptyHistory();
  state = recordPlay('a', state).history;
  state = recordPlay('b', state).history;
  state = recordPlay('a', state).history;
  assert.deepEqual(state.recent, ['a', 'b'], 'most recent first, and not duplicated');
  assert.equal(state.plays.a, 2);
  assert.equal(state.plays.b, 1);
  assert.equal(distinctPlays(state), 2);
  assert.equal(totalPlays(state), 3);
  uninstallStorage();
});

test('recordPlay keeps the recent list inside its cap', () => {
  installStorage();
  let state = emptyHistory();
  for (let i = 0; i < HISTORY_RECENT_MAX + 10; i++) state = recordPlay(`g${i}`, state).history;
  assert.equal(state.recent.length, HISTORY_RECENT_MAX);
  assert.equal(state.recent[0], `g${HISTORY_RECENT_MAX + 9}`, 'the newest is still first');
  assert.ok(!state.recent.includes('g0'), 'and the oldest fell off');
  uninstallStorage();
});

test('recordPlay refuses an id it cannot trust', () => {
  installStorage();
  for (const bad of [null, undefined, 42, '', '../x', '<b>', 'HAS SPACE']) {
    const result = recordPlay(bad);
    assert.equal(result.rejected, true, `${String(bad)} should be rejected`);
    assert.equal(result.saved, false);
    assert.deepEqual(result.history.recent, []);
  }
  uninstallStorage();
});

test('toggleFavourite adds at the front and removes without reordering', () => {
  installStorage();
  let state = emptyHistory();
  const first = toggleFavourite('a', state);
  assert.equal(first.favourited, true);
  state = first.history;
  state = toggleFavourite('b', state).history;
  state = toggleFavourite('c', state).history;
  assert.deepEqual(state.favourites, ['c', 'b', 'a']);

  const off = toggleFavourite('b', state);
  assert.equal(off.favourited, false);
  assert.deepEqual(off.history.favourites, ['c', 'a'], 'removing one leaves the others in place');
  uninstallStorage();
});

test('favourites are capped', () => {
  installStorage();
  let state = emptyHistory();
  for (let i = 0; i < HISTORY_FAVOURITES_MAX + 10; i++) state = toggleFavourite(`g${i}`, state).history;
  assert.equal(state.favourites.length, HISTORY_FAVOURITES_MAX);
  uninstallStorage();
});

test('clearHistory empties every list and every count', () => {
  installStorage();
  let state = emptyHistory();
  state = recordPlay('a', state).history;
  state = recordPlay('b', state).history;
  state = toggleFavourite('a', state).history;
  assert.ok(distinctPlays(state) > 0);

  const cleared = clearHistory();
  assert.equal(cleared.saved, true);
  assert.deepEqual(cleared.history.recent, []);
  assert.deepEqual(cleared.history.favourites, []);
  assert.deepEqual(cleared.history.plays, {});
  assert.equal(distinctPlays(cleared.history), 0);
  uninstallStorage();
});

test('clearHistory reports failure when the value cannot be removed', () => {
  const { store } = installStorage();
  recordPlay('a');
  // removeItem and setItem both refuse, so the stored value survives
  store.removeItem = () => { throw new Error('refused'); };
  store.setItem = () => { throw new Error('refused'); };
  const cleared = clearHistory();
  assert.equal(cleared.saved, false, 'it must not claim a clear that did not happen');
  uninstallStorage();
});

test('recentKnown and favouritesKnown drop games that left the catalog', () => {
  installStorage();
  let state = emptyHistory();
  state = recordPlay('gone-game', state).history;
  state = recordPlay('2048', state).history;
  state = toggleFavourite('also-gone', state).history;
  state = toggleFavourite('roper', state).history;

  const known = new Set(['2048', 'roper', 'bitlife']);
  assert.deepEqual(recentKnown(state, known), ['2048'],
    'a removed game must not sit on the shelf as a card with no title and no link');
  assert.deepEqual(favouritesKnown(state, known), ['roper']);

  // an array works as well as a Set, since a caller may not have built one
  assert.deepEqual(recentKnown(state, ['2048']), ['2048']);
  assert.deepEqual(recentKnown(state, []), []);
  uninstallStorage();
});

test('loadHistory defaults its second argument, so a caller cannot pass undefined by accident', () => {
  installStorage();
  recordPlay('a');
  const again = recordPlay('b');
  assert.deepEqual(again.history.recent, ['b', 'a'], 'it read what was stored rather than starting over');
  uninstallStorage();
});
