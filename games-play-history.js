/**
 * What the cabinet remembers about you, and what it does not.
 *
 * Everything here lives in one localStorage key on this origin. There is no
 * account, no server, no sync and no upload: a play count is a number in your own
 * browser and it goes when the site data goes. That is worth stating plainly in the
 * UI, because "recently played" sounds like a service and is not one.
 *
 * Two rules this module holds that are easy to skip:
 *
 *   A write is not a save until it has been read back. localStorage.setItem can
 *   appear to succeed and not persist — a private window, a full quota, a host that
 *   hands back a shim. `saveHistory` therefore reads the key again and compares, and
 *   reports `null` when the round trip did not hold. Callers show that as "not
 *   remembered" rather than as success. This is the same bug that BYOK key storage
 *   had, and it is fixed here first rather than rediscovered later.
 *
 *   Corrupt or hostile stored data must not reach the DOM. Every id read back is
 *   checked against the shape a catalog id actually has, every count is clamped to a
 *   small integer, and anything unrecognised is dropped. The cabinet renders ids as
 *   text and looks games up by id, so a stored string cannot inject anything — but a
 *   40-megabyte value or a billion-long array would hang it, so the caps are enforced
 *   on the way in as well as on the way out.
 */

/** One key, versioned, so a later shape can be introduced without reading the old. */
export const GAMES_HISTORY_KEY = 'arcade-play-history-v1';

/** How many distinct games the "recently played" shelf remembers. */
export const HISTORY_RECENT_MAX = 24;

/** A play count is capped so a stuck loop cannot grow a number without end. */
export const HISTORY_PLAY_MAX = 9999;

/** Favourites are a hand-made list, so it is bounded like one. */
export const HISTORY_FAVOURITES_MAX = 40;

/** A catalog id: lowercase words, digits, and separators, nothing else. */
const ID_SHAPE = /^[a-z0-9][a-z0-9_.+-]{0,63}$/;

/** The shape every read goes through, so callers never see a partial object. */
export function emptyHistory() {
  return { recent: [], favourites: [], plays: {}, savedAt: null };
}

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeId(v) {
  return typeof v === 'string' && ID_SHAPE.test(v) ? v : null;
}

function clampCount(v) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(HISTORY_PLAY_MAX, Math.floor(n));
}

/**
 * Normalises anything read out of storage into the documented shape.
 *
 * Given garbage it returns an empty history rather than throwing, because the
 * cabinet has to open even when its memory is broken — and a stored value is exactly
 * the kind of thing a person cannot fix from the UI unless the UI offers a reset.
 */
export function sanitizeHistory(raw) {
  const clean = emptyHistory();
  if (!isPlainObject(raw)) return clean;

  if (Array.isArray(raw.recent)) {
    const seen = new Set();
    for (const entry of raw.recent) {
      const id = sanitizeId(entry);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      clean.recent.push(id);
      if (clean.recent.length >= HISTORY_RECENT_MAX) break;
    }
  }

  if (Array.isArray(raw.favourites)) {
    const seen = new Set();
    for (const entry of raw.favourites) {
      const id = sanitizeId(entry);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      clean.favourites.push(id);
      if (clean.favourites.length >= HISTORY_FAVOURITES_MAX) break;
    }
  }

  if (isPlainObject(raw.plays)) {
    let kept = 0;
    for (const [key, value] of Object.entries(raw.plays)) {
      const id = sanitizeId(key);
      const count = clampCount(value);
      if (!id || count <= 0) continue;
      clean.plays[id] = count;
      if (++kept >= HISTORY_RECENT_MAX * 4) break;
    }
  }

  clean.savedAt = typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) ? raw.savedAt : null;
  return clean;
}

/** The storage object, or null when there is none that can be used. */
function store() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return null;
    // Touching it is the test; in a private window even the property read can throw.
    localStorage.getItem(GAMES_HISTORY_KEY);
    return localStorage;
  } catch {
    return null;
  }
}

/** Whether remembered state can be offered to the person at all. */
export function historyAvailable() {
  return store() !== null;
}

/** Reads and normalises. Never throws. */
export function loadHistory() {
  const ls = store();
  if (!ls) return emptyHistory();
  let text = null;
  try {
    text = ls.getItem(GAMES_HISTORY_KEY);
  } catch {
    return emptyHistory();
  }
  if (typeof text !== 'string' || !text) return emptyHistory();
  try {
    return sanitizeHistory(JSON.parse(text));
  } catch {
    // Stored JSON that does not parse is dropped rather than surfaced: the cabinet
    // opens with no history, and the next play overwrites the bad value.
    return emptyHistory();
  }
}

/**
 * Writes and then reads back.
 *
 * Returns the history that is now on disk, or `null` when the round trip did not
 * hold. Callers must treat `null` as "not remembered" and say so, because reporting
 * success for a write that vanished is the failure mode this function exists to
 * prevent.
 */
export function saveHistory(history) {
  const ls = store();
  if (!ls) return null;
  const clean = sanitizeHistory(history);
  clean.savedAt = Date.now();
  let text;
  try {
    text = JSON.stringify(clean);
  } catch {
    return null;
  }
  try {
    ls.setItem(GAMES_HISTORY_KEY, text);
  } catch {
    return null;                       // quota, private window, or a read-only host
  }
  let readBack = null;
  try {
    readBack = ls.getItem(GAMES_HISTORY_KEY);
  } catch {
    return null;
  }
  if (readBack !== text) return null;   // a shim that accepts writes and keeps nothing
  return clean;
}

/**
 * Records a play: the id moves to the front of the recent list and its count rises.
 *
 * Returns `{history, saved}` where `saved` is false when the write did not read back,
 * so the UI can keep working from memory while saying plainly that it will not
 * survive a reload.
 */
export function recordPlay(id, current = loadHistory()) {
  const clean = sanitizeId(id);
  if (!clean) return { history: sanitizeHistory(current), saved: false, rejected: true };
  const next = sanitizeHistory(current);
  next.recent = [clean, ...next.recent.filter(x => x !== clean)].slice(0, HISTORY_RECENT_MAX);
  next.plays[clean] = clampCount((next.plays[clean] ?? 0) + 1);
  const saved = saveHistory(next);
  return { history: saved ?? next, saved: saved !== null, rejected: false };
}

/** Adds or removes a favourite. Returns the same shape as `recordPlay`. */
export function toggleFavourite(id, current = loadHistory()) {
  const clean = sanitizeId(id);
  if (!clean) return { history: sanitizeHistory(current), saved: false, rejected: true };
  const next = sanitizeHistory(current);
  const held = next.favourites.includes(clean);
  // A favourite is added at the front so the list reads in the order it was made,
  // and removing one does not reorder the rest.
  next.favourites = held
    ? next.favourites.filter(x => x !== clean)
    : [clean, ...next.favourites].slice(0, HISTORY_FAVOURITES_MAX);
  const saved = saveHistory(next);
  return { history: saved ?? next, saved: saved !== null, rejected: false, favourited: !held };
}

/**
 * Drops everything remembered.
 *
 * Removing the key and writing an empty object are not the same act: a removal can
 * fail silently on some hosts, so this removes, then writes, then reads back, and
 * reports which of the two actually took.
 */
export function clearHistory() {
  const ls = store();
  if (!ls) return { history: emptyHistory(), saved: false };
  try {
    ls.removeItem(GAMES_HISTORY_KEY);
  } catch {
    /* fall through to the write, which is the step that gets verified */
  }
  const saved = saveHistory(emptyHistory());
  const after = loadHistory();
  const empty = after.recent.length === 0 && after.favourites.length === 0 && Object.keys(after.plays).length === 0;
  return { history: after, saved: saved !== null && empty };
}

/** How many games have been played at all, for a count that has to be true. */
export function distinctPlays(history) {
  return Object.keys(sanitizeHistory(history).plays).length;
}

/** Total plays across every game. */
export function totalPlays(history) {
  return Object.values(sanitizeHistory(history).plays).reduce((sum, n) => sum + n, 0);
}

/**
 * Orders ids by how recently they were played, dropping any that are not in
 * `knownIds`.
 *
 * Filtering against the catalog matters: a game removed from `catalog.json` would
 * otherwise sit in the recent shelf as a card with no title and no entrypoint, which
 * is a broken button rather than a stale memory.
 */
export function recentKnown(history, knownIds) {
  const clean = sanitizeHistory(history);
  const known = knownIds instanceof Set ? knownIds : new Set(Array.isArray(knownIds) ? knownIds : []);
  return clean.recent.filter(id => known.has(id));
}

/** The same filter for favourites. */
export function favouritesKnown(history, knownIds) {
  const clean = sanitizeHistory(history);
  const known = knownIds instanceof Set ? knownIds : new Set(Array.isArray(knownIds) ? knownIds : []);
  return clean.favourites.filter(id => known.has(id));
}
