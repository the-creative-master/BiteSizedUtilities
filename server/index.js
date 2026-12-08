/**
 * The server for Suggest A Utility. Our own, and it is the only part of this site that
 * is not static.
 *
 * Node's http module and nothing else: no framework, no ORM, no database server. The
 * account store is an object in memory, written to one encrypted file (`store.js`), and
 * BetterAuth is pointed at it through its memory adapter (`auth.js`).
 *
 * Why a server at all, when everything else here ships to GitHub Pages: because a
 * suggestion with no name attached to it is a comment, and a comment section is not a
 * feature anybody can maintain. Accounts are the smallest thing that makes the board
 * answerable — somebody to reply to, somebody who can withdraw their own suggestion,
 * and a vote that cannot be cast a hundred times by refreshing.
 *
 * Running it:
 *
 *   npm run accounts:key                 prints a key; put it in the environment
 *   BSU_ACCOUNTS_KEY=... npm run server  starts the API on :8787
 *   npm run dev                          the site, with /api proxied here
 *
 * Environment:
 *
 *   BSU_ACCOUNTS_KEY    required. A generated key or a passphrase. See store-cipher.js.
 *   BSU_ACCOUNTS_FILE   default `server-data/accounts.bin`. Never in git.
 *   BSU_AUTH_SECRET     required in production; sessions are signed with it. Falls back
 *                       to BSU_ACCOUNTS_KEY, which is fine for one person trying this
 *                       out and is written up as such rather than left implicit.
 *   BSU_PORT            default 8787
 *   BSU_BASE_URL        e.g. https://accounts.example.test — the origin cookies belong to
 *   BSU_TRUSTED_ORIGINS comma separated, for a site served from another origin
 *   BSU_ADMIN_USERS     comma separated usernames allowed to set a suggestion's status
 *
 * Nothing in here is imported by the site. The browser talks to these routes over HTTP
 * and to nothing else, so the bundle carries no part of this directory and a visitor to
 * the static site on GitHub Pages never loads a byte of it.
 */
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPersistedStore } from './store.js';
import { createAuth, signUp, signIn, explainAuthError, publicUser, emailForUsername, shouldUseSecureCookies } from './auth.js';
import { create, publicList, toggleVote, withdraw, mine, setStatus, boardSummary, STATUSES } from './suggestions.js';
import { createRateLimiter, limitsFromEnv, clientKey } from './rate-limit.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);

const env = process.env;
const PORT = Number(env.BSU_PORT || 8787);
const FILE = env.BSU_ACCOUNTS_FILE || path.join(HERE, 'data', 'accounts.bin');
const SUGGESTIONS_FILE = env.BSU_SUGGESTIONS_FILE || path.join(HERE, 'data', 'suggestions.bin');
const KEY = env.BSU_ACCOUNTS_KEY || env.BSU_KEY || '';
const SECRET = env.BSU_AUTH_SECRET || KEY;
const ADMINS = String(env.BSU_ADMIN_USERS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const TRUSTED = String(env.BSU_TRUSTED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);

const log = (...args) => console.log(...args);

/**
 * Reads both encrypted files, or stops.
 *
 * The suggestions live in their own file from the accounts. They are different data with
 * different lifetimes — a board can be reset without anybody losing a password — and one
 * blob per concern means one file can be handed to somebody without handing them the
 * other.
 */
const accounts = createPersistedStore({ file: FILE, secret: KEY, log });
const suggestionsStore = createPersistedStore({ file: SUGGESTIONS_FILE, secret: KEY, models: ['suggestion'], log });
const suggestions = suggestionsStore.data.suggestion;

const SECURE_COOKIES = shouldUseSecureCookies({ env, baseURL: env.BSU_BASE_URL });
const auth = createAuth({
  store: accounts.data,
  secret: SECRET,
  baseURL: env.BSU_BASE_URL || undefined,
  trustedOrigins: TRUSTED,
  appName: 'BiteSizedUtilities',
  secureCookies: SECURE_COOKIES
});

/* --------------------------------------------------------------------- plumbing */

const json = (res, status, body, extraHeaders = {}) => {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    // A board of suggestions is not a secret and may be cached for a moment, but an
    // answer that depends on who is asking must not be cached by anything shared.
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders
  });
  res.end(text);
};

const fail = (res, status, message, extra) => json(res, status, { ok: false, message, ...extra });

const readBody = (req, limit = 16 * 1024) => new Promise((resolve, reject) => {
  let size = 0;
  let refused = false;
  const chunks = [];
  req.on('data', c => {
    size += c.length;
    if (size > limit) {
      /*
        Stop buffering, but keep draining. Destroying the socket here would take the
        response with it, and the client would see a connection reset instead of a 413 —
        which reads as "the server broke" rather than "you sent too much".
      */
      if (!refused) {
        refused = true;
        reject(Object.assign(new Error('That is more than this endpoint accepts.'), { status: 413 }));
      }
      return;
    }
    if (!refused) chunks.push(c);
  });
  req.on('end', () => {
    if (refused) return;
    if (!chunks.length) return resolve({});
    try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
    catch { reject(Object.assign(new Error('That is not JSON.'), { status: 400 })); }
  });
  req.on('error', reject);
});

/** The session cookie, as BetterAuth reads it, from whatever the request carried. */
async function sessionFor(req) {
  try {
    const s = await auth.api.getSession({ headers: req.headers });
    return s && s.user ? publicUser(s.user) : null;
  } catch {
    return null;
  }
}

/** Turns BetterAuth's Response into headers this server can forward, cookies included. */
function forwardCookies(response) {
  const out = {};
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  if (cookies.length) out['set-cookie'] = cookies;
  return out;
}

const isAdmin = user => Boolean(user) && ADMINS.includes(String(user.username).toLowerCase());

const LIMITS = limitsFromEnv(env);
const limiter = createRateLimiter(LIMITS);

/** Refuses, and says how long to wait, which is the part a client can act on. */
function tooMany(res, key, name, message) {
  const wait = limiter.retryAfterSeconds(key, name);
  json(res, 429, { ok: false, message, retryAfterSeconds: wait }, wait ? { 'retry-after': String(wait) } : {});
}

/* ------------------------------------------------------------------- the routes */

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

/* Accounts. The email address is synthesised here and never mentioned to the browser:
   the client posts a username and a password, because that is all it asked for. */

route('POST', /^\/api\/accounts\/signup$/, async (req, res, match) => {
  if (limiter.check(`${clientKey(req)}:signup`, 'signup')) return tooMany(res, `${clientKey(req)}:signup`, 'signup', 'Too many sign-ups from this address. If you are all behind one network — a classroom, an office, a phone — this is the limit being shared, and BSU_LIMIT_SIGNUP raises it.');
  const body = await readBody(req);
  const result = await signUp(auth, { username: body.username, password: body.password });
  if (!result.ok) return fail(res, 400, result.message);
  // Sign them straight in, and forward the cookie BetterAuth set while doing it.
  const signedIn = await auth.api.signInUsername({
    body: { username: String(body.username).trim(), password: String(body.password) },
    asResponse: true
  }).catch(() => null);
  accounts.touch();
  log(`[accounts] ${result.user.username} signed up — ${accounts.summary().accounts} account(s) on file`);
  json(res, 201, { ok: true, user: result.user }, signedIn ? forwardCookies(signedIn) : {});
});

route('POST', /^\/api\/accounts\/signin$/, async (req, res) => {
  if (limiter.check(`${clientKey(req)}:signin`, 'signin')) return tooMany(res, `${clientKey(req)}:signin`, 'signin', 'Too many sign-ins from this address. Wait a minute and try once, carefully.');
  const body = await readBody(req);
  const result = await signIn(auth, { username: body.username, password: body.password });
  if (!result.ok) return fail(res, result.status || 401, result.message);
  const response = await auth.api.signInUsername({
    body: { username: String(body.username).trim(), password: String(body.password) },
    asResponse: true
  }).catch(() => null);
  accounts.touch();
  json(res, 200, { ok: true, user: result.user }, response ? forwardCookies(response) : {});
});

route('POST', /^\/api\/accounts\/signout$/, async (req, res) => {
  const response = await auth.api.signOut({ headers: req.headers, asResponse: true }).catch(() => null);
  accounts.touch();
  json(res, 200, { ok: true }, response ? forwardCookies(response) : {});
});

route('GET', /^\/api\/accounts\/me$/, async (req, res) => {
  const user = await sessionFor(req);
  json(res, 200, { ok: true, signedIn: Boolean(user), user, admin: isAdmin(user) });
});

/*
  Whether a username is free is NOT an endpoint.

  BetterAuth can answer it, and it is tempting: the form could tick as you type. But an
  endpoint that says "free" or "taken" for any name is an endpoint that lists every
  account on the site, one request at a time, without a password. Sign-up does have to
  say "somebody is already using that", because with no email address there is no way to
  confirm an account out of band — that leak is unavoidable and is written down here
  rather than pretended away. Adding a second, cheaper way to get the same answer is a
  choice, and it is the wrong one.
*/

route('GET', /^\/api\/suggestions$/, async (req, res) => {
  const user = await sessionFor(req);
  json(res, 200, { ok: true, suggestions: publicList(suggestions, user && user.username) });
});

route('GET', /^\/api\/suggestions\/mine$/, async (req, res) => {
  const user = await sessionFor(req);
  if (!user) return fail(res, 401, 'Sign in first.');
  json(res, 200, { ok: true, suggestions: mine(suggestions, user) });
});

route('POST', /^\/api\/suggestions$/, async (req, res) => {
  const user = await sessionFor(req);
  if (!user) return fail(res, 401, 'Sign in first. A suggestion carries the name of whoever made it, so it can be answered.');
  if (limiter.check(`${user.username}:suggest`, 'suggest')) return tooMany(res, `${user.username}:suggest`, 'suggest', 'Ten suggestions an hour is plenty. Give the kitchen a chance to read them.');
  const body = await readBody(req);
  const result = create(suggestions, body, user);
  if (!result.ok) {
    return fail(res, result.duplicateOf ? 409 : 400, result.message, result.duplicateOf ? { duplicateOf: result.duplicateOf } : {});
  }
  suggestionsStore.touch();
  log(`[suggestions] "${result.suggestion.title}" from ${user.username} — ${boardSummary(suggestions).total} on the board`);
  json(res, 201, result);
});

route('POST', /^\/api\/suggestions\/([^/]+)\/vote$/, async (req, res, match) => {
  const user = await sessionFor(req);
  if (!user) return fail(res, 401, 'Sign in to vote.');
  if (limiter.check(`${user.username}:vote`, 'vote')) return tooMany(res, `${user.username}:vote`, 'vote', 'That is a lot of voting for one minute.');
  const result = toggleVote(suggestions, decodeURIComponent(match[1]), user);
  if (!result.ok) return fail(res, 404, result.message);
  suggestionsStore.touch();
  json(res, 200, result);
});

route('DELETE', /^\/api\/suggestions\/([^/]+)$/, async (req, res, match) => {
  const user = await sessionFor(req);
  const result = withdraw(suggestions, decodeURIComponent(match[1]), user);
  if (!result.ok) return fail(res, 401, result.message);
  suggestionsStore.touch();
  log(`[suggestions] ${user.username} withdrew "${result.withdrawn}"`);
  json(res, 200, result);
});

route('POST', /^\/api\/suggestions\/([^/]+)\/status$/, async (req, res, match) => {
  const user = await sessionFor(req);
  if (!isAdmin(user)) return fail(res, 403, 'Only whoever runs the kitchen sets a status.');
  const body = await readBody(req);
  const status = String(body.status || '');
  if (!STATUSES.includes(status)) return fail(res, 400, `"${status}" is not a status. They are ${STATUSES.join(', ')}.`);
  const result = setStatus(suggestions, decodeURIComponent(match[1]), status, body);
  if (!result.ok) return fail(res, 400, result.message);
  suggestionsStore.touch();
  json(res, 200, { ok: true, suggestion: result.suggestion && { id: result.suggestion.id, status: result.suggestion.status } });
});

route('GET', /^\/api\/board$/, async (req, res) => {
  const user = await sessionFor(req);
  if (!isAdmin(user)) return fail(res, 403, 'Only whoever runs the kitchen reads the whole board.');
  // The admin view is the only place notes and voter names leave the server.
  json(res, 200, { ok: true, summary: boardSummary(suggestions), suggestions });
});

route('GET', /^\/api\/status$/, async (req, res) => {
  // Counts, and nothing that describes anybody. Safe to be public because it says
  // nothing a visitor to the board could not count themselves.
  json(res, 200, {
    ok: true,
    accounts: accounts.summary().accounts,
    board: boardSummary(suggestions),
    storeBytes: accounts.bytes() + suggestionsStore.bytes()
  });
});

/* BetterAuth's own routes, for anything this server does not wrap: session refresh,
   password change, listing sessions. Mounted last so the routes above win. */
route('ALL', /^\/api\/auth\//, async (req, res) => {
  try {
    await auth.handler(req, res);
  } catch (err) {
    if (!res.headersSent) fail(res, err.statusCode || 500, explainAuthError(err));
    else res.end();
  }
});

/* --------------------------------------------------------------------- the server */

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://internal');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    // A browser from another origin is only allowed if it was configured, and the
    // credentials header is only sent back to an origin that was named. Reflecting
    // whatever Origin arrives would be the same as allowing all of them.
    const origin = req.headers.origin;
    const cors = origin && TRUSTED.includes(origin)
      ? { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', vary: 'Origin' }
      : {};
    /*
      Folded into writeHead rather than passed to every handler, so no route can forget
      it and no route has to know about it. A handler that writes its own headers still
      gets these merged underneath.
    */
    if (Object.keys(cors).length) {
      const original = res.writeHead.bind(res);
      res.writeHead = (status, ...rest) => {
        const headers = rest[rest.length - 1];
        if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
          const already = new Set(Object.keys(headers).map(h => h.toLowerCase()));
          for (const [key, value] of Object.entries(cors)) {
            if (!already.has(key.toLowerCase())) headers[key] = value;
          }
        }
        return original(status, ...rest);
      };
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
        'access-control-allow-headers': 'content-type',
        'access-control-max-age': '600',
        ...cors
      });
      return res.end();
    }

    for (const r of routes) {
      if (r.method !== 'ALL' && r.method !== req.method) continue;
      const match = r.pattern.exec(pathname);
      if (!match) continue;
      try {
        await r.handler(req, res, match, url);
      } catch (err) {
        const status = err.status || 500;
        if (status === 500) log(`[server] ${req.method} ${pathname} — ${err.stack || err.message}`);
        if (!res.headersSent) fail(res, status, err.status ? err.message : 'The kitchen dropped that one. Nothing was saved.');
        else res.end();
      }
      return;
    }

    if (pathname === '/') {
      return json(res, 200, {
        ok: true,
        service: 'BiteSizedUtilities accounts and suggestions',
        routes: ['/api/accounts/signup', '/api/accounts/signin', '/api/accounts/signout', '/api/accounts/me',
          '/api/suggestions', '/api/suggestions/mine', '/api/suggestions/:id/vote', '/api/suggestions/:id/status',
          '/api/board', '/api/status', '/api/auth/*'],
        note: 'The site itself is static and is not served from here. See server/README.md.'
      });
    }
    fail(res, 404, `Nothing is at ${pathname}.`);
  });
}

/** Writes both files now. Called before the process goes away. */
export function flushAll() {
  let bytes = 0;
  try { bytes += accounts.flush(); } catch (err) { log(`[accounts] flush failed: ${err.message}`); }
  try { bytes += suggestionsStore.flush(); } catch (err) { log(`[suggestions] flush failed: ${err.message}`); }
  return bytes;
}

export const internals = { accounts, suggestionsStore, suggestions, auth, ADMINS, TRUSTED, FILE, SUGGESTIONS_FILE };

/* Only listen when this file is the thing being run, so a test can import it. */
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (!KEY) {
    console.error('[accounts] BSU_ACCOUNTS_KEY is not set, so there is nothing to encrypt the store with.\n  npm run accounts:key   prints one.');
    process.exit(1);
  }
  const server = createServer();
  server.listen(PORT, '0.0.0.0', () => {
    log(`[accounts] listening on 0.0.0.0:${PORT}`);
    log(`[accounts] store ${path.relative(ROOT, FILE)} — ${accounts.summary().accounts} account(s)`);
    log(`[suggestions] store ${path.relative(ROOT, SUGGESTIONS_FILE)} — ${suggestions.length} on the board`);
    if (!env.BSU_AUTH_SECRET) log('[accounts] BSU_AUTH_SECRET is not set, so sessions are signed with the store key. Fine for one machine; set both in production.');
    if (!env.BSU_BASE_URL) log('[accounts] BSU_BASE_URL is not set, so it is derived from each request. Set it when this is behind a proxy.');
    if (!ADMINS.length) log('[accounts] BSU_ADMIN_USERS is empty, so nobody can set a suggestion\'s status.');
    log(SECURE_COOKIES
      ? '[accounts] session cookies are Secure and __Secure-prefixed; a browser will refuse them over plain HTTP.'
      : '[accounts] session cookies are NOT Secure, because this looks like a local http origin. Set BSU_COOKIE_SECURE=true or an https BSU_BASE_URL before anybody real signs in.');
  });
  const bye = signal => {
    const bytes = flushAll();
    log(`[accounts] ${signal}: wrote ${bytes} byte(s) and stopped`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', () => bye('SIGINT'));
  process.on('SIGTERM', () => bye('SIGTERM'));
  process.on('beforeExit', () => flushAll());
}
