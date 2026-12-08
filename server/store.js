/**
 * Durability for a store that lives in memory.
 *
 * BetterAuth's memory adapter is handed an object and writes into it, which means the
 * object is the database. That is exactly what we want here, for a reason that has
 * nothing to do with convenience: an object we own can be encrypted to disk as a single
 * blob, with one key, and there is no database server, no driver, no native build step
 * and no file of rows sitting in the clear.
 *
 * The trade is that the whole store is loaded to be read and rewritten to be saved. For
 * a site whose accounts are counted in the hundreds, that is the right trade — and it is
 * worth saying out loud what happens if the count ever grows: this stops being the right
 * design somewhere in the tens of thousands of accounts, and the fix is to move to
 * BetterAuth's Kysely adapter on a real database, keeping this file's encryption around
 * the backup instead. Nothing else in the server has to change to do that.
 *
 * Writes are coalesced. A request that touches three tables produces one write, and a
 * burst of requests produces one write at the end of it, because rewriting a growing
 * file on every insert is how a small site learns what a disk is.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readStore, writeStore, storeSummary } from './store-cipher.js';

/** The models BetterAuth expects to find, plus the ones this server adds. */
export const AUTH_MODELS = ['user', 'session', 'account', 'verification', 'rateLimit'];

export function createPersistedStore(options) {
  const { file, secret, models = AUTH_MODELS, log = () => {}, debounceMs = 400 } = options;

  if (!file) throw new Error('A persisted store needs a file to be persisted to.');
  if (!secret) {
    throw new Error(
      'A persisted store needs a key, and there is none. Set BSU_ACCOUNTS_KEY to a generated key (npm run accounts:key) or to a passphrase. Without one there is no way to read the file back, so refusing to start is kinder than starting and losing it.'
    );
  }

  fs.mkdirSync(path.dirname(file), { recursive: true });

  /**
   * What happens when the file on disk cannot be opened.
   *
   * The default is to stop. Overwriting an unreadable store with an empty one is how a
   * site loses every account it has, and it happens silently: the next write succeeds,
   * the file looks fine, and everybody's password has stopped working. So an unreadable
   * file is a startup failure with the reason in it, and moving it aside is a decision
   * somebody makes on purpose, by hand or with `onUnreadable: 'quarantine'`.
   */
  let live;
  try {
    live = readStore(file, secret);
  } catch (err) {
    if (options.onUnreadable !== 'quarantine') throw err;
    const aside = `${file}.unreadable-${Date.now()}`;
    fs.renameSync(file, aside);
    log(`[accounts] the store at ${file} could not be opened (${err.message}) and has been moved to ${aside}; starting empty`);
    live = {};
  }

  // Models BetterAuth looks for have to exist as keys before it looks for them.
  const data = live && typeof live === 'object' ? live : {};
  for (const model of models) if (!Array.isArray(data[model])) data[model] = [];

  let timer = null;
  let pending = false;
  let lastBytes = 0;
  let writing = false;

  /** Writes now. Called on a timer, on shutdown, and by anything that cannot wait. */
  function flush() {
    if (writing) { pending = true; return 0; }
    writing = true;
    try {
      lastBytes = writeStore(file, data, secret);
      if (pending) { pending = false; schedule(); }
      return lastBytes;
    } finally {
      writing = false;
    }
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      try { flush(); } catch (err) { log(`[accounts] could not write the store: ${err.message}`); }
    }, debounceMs);
    // A pending write must not be the reason the process stays alive.
    if (typeof timer.unref === 'function') timer.unref();
  }

  /** Called after anything that may have changed the store. */
  function touch() { schedule(); }

  return {
    /** The object BetterAuth's adapter is given. Mutations to it are the database. */
    data,
    touch,
    flush,
    bytes: () => lastBytes,
    summary: () => storeSummary(data),
    file,
    /** How much of the store is ours and how much is BetterAuth's, for a status line. */
    counts: () => Object.fromEntries(models.map(m => [m, Array.isArray(data[m]) ? data[m].length : 0]))
  };
}
