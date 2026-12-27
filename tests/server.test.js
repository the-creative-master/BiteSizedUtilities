/**
 * The accounts and suggestions server, driven over a real socket.
 *
 * Every assertion here goes through HTTP, against the same `createServer()` the
 * `npm run server` script runs, with the store in a temporary directory. Nothing is
 * stubbed: BetterAuth hashes the password, the memory adapter holds the rows, and the
 * cipher writes the file. A test that called the functions directly would be testing
 * this server's parts and not the server.
 *
 * The environment has to be set before the module is imported, because the stores are
 * built at import time from it — which is itself worth knowing, since it is why a
 * missing key stops the process rather than being discovered on the first write.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateKey, decryptStore, STORE_MAGIC } from '../server/store-cipher.js';
import { shouldUseSecureCookies } from '../server/auth.js';

const KEY = generateKey();
const OTHER_KEY = generateKey();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsu-server-'));
const ACCOUNTS_FILE = path.join(dir, 'accounts.bin');
const SUGGESTIONS_FILE = path.join(dir, 'suggestions.bin');

process.env.BSU_ACCOUNTS_KEY = KEY;
process.env.BSU_AUTH_SECRET = KEY;
process.env.BSU_ACCOUNTS_FILE = ACCOUNTS_FILE;
process.env.BSU_SUGGESTIONS_FILE = SUGGESTIONS_FILE;
process.env.BSU_ADMIN_USERS = 'headchef';
process.env.BSU_PORT = '0';
// Raised for the tests, which sign up far more accounts from one address than any one
// person would. The defaults themselves are asserted in tests/rate-limit.test.js, and
// one limit is left low on purpose so the end-to-end refusal below has something to hit.
process.env.BSU_LIMIT_SIGNUP = '500';
process.env.BSU_LIMIT_SIGNIN = '500';
process.env.BSU_LIMIT_SUGGEST = '6';
process.env.BSU_LIMIT_VOTE = '500';

const serverModule = await import('../server/index.js');
const server = serverModule.createServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

/** A fetch that keeps one caller's cookies, because a session is a cookie. */
function browser() {
  const jar = new Map();
  return {
    jar,
    async call(method, pathname, body, extraHeaders = {}) {
      const headers = { ...extraHeaders };
      if (body !== undefined) headers['content-type'] = 'application/json';
      if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      const res = await fetch(BASE + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const raw of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
        const [pair] = raw.split(';');
        const eq = pair.indexOf('=');
        const name = pair.slice(0, eq);
        const value = pair.slice(eq + 1);
        if (value === '' || /expires=Thu, 01 Jan 1970/i.test(raw)) jar.delete(name);
        else jar.set(name, value);
      }
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, body: json, text, headers: res.headers, cookies: jar.size };
    },
    signedIn: () => jar.size > 0,
    cookieHeader: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
  };
}
const call = (b, method, pathname, body, headers) => b.call(method, pathname, body, headers);

/** Signs somebody up and returns a browser that is them. */
async function account(username, password = 'syrup-and-butter-here') {
  const b = browser();
  const res = await call(b, 'POST', '/api/accounts/signup', { username, password });
  return { b, res, password };
}

test.after(() => {
  serverModule.flushAll();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/* ------------------------------------------------------------------- the server */

test('a status line gives counts and describes nobody', async () => {
  const b = browser();
  const r = await call(b, 'GET', '/api/status');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ['accounts', 'board', 'ok', 'storeBytes']);
  assert.equal(r.body.accounts, 0);
  assert.ok(!JSON.stringify(r.body).includes('username'), 'no names in a public status line');
});

test('the root explains what this is and that the site is not here', async () => {
  const b = browser();
  const r = await call(b, 'GET', '/');
  assert.equal(r.status, 200);
  assert.ok(r.body.note.includes('static'), 'says the site is served from somewhere else');
  assert.ok(r.body.routes.includes('/api/suggestions'));
});

test('nothing is at a path that does not exist', async () => {
  const b = browser();
  const r = await call(b, 'GET', '/api/nope');
  assert.equal(r.status, 404);
  assert.match(r.body.message, /Nothing is at/);
});

/* ------------------------------------------------------------------- accounts */

test('an account is a username and a password, and nothing else is asked for', async () => {
  const { b, res } = await account('toaster');
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(Object.keys(res.body.user).sort(), ['createdAt', 'username'],
    'the response carries a username and when it was made — no email, no name, no id');
  assert.equal(res.body.user.username, 'toaster');
  assert.ok(b.signedIn(), 'and signing up signs you in, so there is no second form');

  const me = await call(b, 'GET', '/api/accounts/me');
  assert.equal(me.body.signedIn, true);
  assert.equal(me.body.user.username, 'toaster');
  assert.equal(me.body.admin, false);
});

test('a username and password that do not go together say so without saying which', async () => {
  const b = browser();
  const wrongPassword = await call(b, 'POST', '/api/accounts/signin', { username: 'toaster', password: 'not-the-password-at-all' });
  assert.equal(wrongPassword.status, 401);
  const noSuchUser = await call(b, 'POST', '/api/accounts/signin', { username: 'nobody-here-xyz', password: 'not-the-password-at-all' });
  assert.equal(noSuchUser.status, 401);
  assert.equal(wrongPassword.body.message, noSuchUser.body.message,
    'the same answer either way: a form that confirms usernames exist hands out the account list');
  assert.ok(!b.signedIn(), 'and no cookie was set');
});

test('a second account cannot take a username that is already taken', async () => {
  const { res } = await account('toaster');
  assert.equal(res.status, 400);
  assert.match(res.body.message, /already using "toaster"/);
});

test('the username rules are checked before anything is written', async () => {
  const cases = [
    ['ab', /at least 3/],
    ['a'.repeat(25), /at most 24/],
    ['has a space', /Letters, numbers/],
    ['12345', /only numbers/],
    ['admin', /taken by the kitchen/],
    ['waffle', /taken by the kitchen/]
  ];
  for (const [username, expected] of cases) {
    const b = browser();
    const r = await call(b, 'POST', '/api/accounts/signup', { username, password: 'syrup-and-butter-here' });
    assert.equal(r.status, 400, username);
    assert.match(r.body.message, expected, `${username} → ${r.body.message}`);
  }
});

test('a password shorter than sixteen characters is refused, with an alternative offered', async () => {
  const b = browser();
  const r = await call(b, 'POST', '/api/accounts/signup', { username: 'shortpw', password: 'hunter2' });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /at least 16 characters/);
  assert.match(r.body.message, /words you can picture/, 'and it suggests what to type instead of only what not to');
});

test('signing out ends the session', async () => {
  const { b } = await account('signouttest');
  assert.equal((await call(b, 'GET', '/api/accounts/me')).body.signedIn, true);
  const out = await call(b, 'POST', '/api/accounts/signout');
  assert.equal(out.status, 200);
  const after = await call(b, 'GET', '/api/accounts/me');
  assert.equal(after.body.signedIn, false, 'the cookie is gone or no longer valid');
});

test('a session comes back after signing in again', async () => {
  const b = browser();
  const r = await call(b, 'POST', '/api/accounts/signin', { username: 'signouttest', password: 'syrup-and-butter-here' });
  assert.equal(r.status, 200);
  assert.equal((await call(b, 'GET', '/api/accounts/me')).body.user.username, 'signouttest');
});

/* ------------------------------------------------ what is actually on the disk */

test('the store on disk is encrypted, and holds no password and no email address', () => {
  serverModule.flushAll();
  const blob = fs.readFileSync(ACCOUNTS_FILE);
  assert.equal(blob.subarray(0, STORE_MAGIC.length).toString('utf8'), STORE_MAGIC);
  assert.ok(!blob.includes(Buffer.from('syrup-and-butter-here', 'utf8')),
    'the password does not appear in the file, encrypted or not');
  assert.ok(!blob.includes(Buffer.from('toaster', 'utf8')), 'and neither does a username');

  const plain = decryptStore(blob, KEY);
  const users = plain.user;
  // Only the sign-ups that were accepted are here: the short password, the duplicate
  // username and the six refused names in the rules test wrote nothing at all.
  assert.ok(users.length >= 2, `${users.length} accounts on disk`);
  const names = users.map(u => u.username);
  assert.ok(names.includes('toaster') && names.includes('signouttest'), names.join(', '));
  for (const u of users) {
    // The only address in the whole store is the synthesised one, in a TLD that cannot
    // be delivered to. RFC 2606 reserves `.invalid` as permanently unresolvable.
    assert.match(u.email, /^.+@accounts\.invalid$/, `${u.username} has a real-looking email`);
    assert.equal(u.email, `${String(u.username).toLowerCase()}@accounts.invalid`);
    assert.ok(!('password' in u), 'the password is not on the user row at all');
  }
  // It is on the account row, hashed. Asserting the shape rather than the algorithm,
  // because the algorithm is BetterAuth's choice and changing it must not break this.
  const withPassword = plain.account.filter(a => a.password);
  assert.equal(withPassword.length, users.length, 'one credential row per account');
  for (const a of withPassword) {
    // Two hex groups separated by a colon: a salt, then the digest. Asserting the shape
    // rather than the algorithm, because the algorithm is BetterAuth's to choose — but
    // the salt being stored next to the digest is the property that makes it a hash and
    // not a lookup table, so that part is worth pinning.
    assert.match(a.password, /^[0-9a-f]{8,}:[0-9a-f]{32,}$/, `salt and digest, got "${String(a.password).slice(0, 20)}..."`);
    assert.ok(!a.password.includes('syrup-and-butter-here'));
    assert.ok(!a.password.includes(Buffer.from('syrup-and-butter-here').toString('hex')), 'nor hex-encoded');
  }
  const salts = new Set(withPassword.map(a => a.password.split(':')[0]));
  assert.equal(salts.size, withPassword.length, 'every account has its own salt, so two people with the same password do not have the same hash');
});

test('the file cannot be opened with a different key, which is the point of encrypting it', () => {
  serverModule.flushAll();
  assert.throws(() => decryptStore(fs.readFileSync(ACCOUNTS_FILE), OTHER_KEY), e => e.reason === 'auth-failed');
});

test('a server started without a key refuses to start rather than starting unencrypted', async () => {
  const { createPersistedStore } = await import('../server/store.js');
  assert.throws(
    () => createPersistedStore({ file: path.join(dir, 'nokey.bin'), secret: '' }),
    /needs a key/,
    'there is no path from here to a plaintext store'
  );
});

test('a store written with one key cannot be reopened with another, and says why', async () => {
  const { createPersistedStore } = await import('../server/store.js');
  const file = path.join(dir, 'otherkey.bin');
  const first = createPersistedStore({ file, secret: KEY });
  first.data.user.push({ id: 'x', username: 'x' });
  first.flush();
  assert.throws(() => createPersistedStore({ file, secret: OTHER_KEY }), e => e.reason === 'auth-failed');
});

test('an unreadable store is a startup failure, not a silent reset', async () => {
  const { createPersistedStore } = await import('../server/store.js');
  const file = path.join(dir, 'corrupt.bin');
  fs.writeFileSync(file, Buffer.concat([Buffer.from(STORE_MAGIC, 'utf8'), Buffer.alloc(200, 3)]));
  assert.throws(() => createPersistedStore({ file, secret: KEY }), e => e.reason === 'auth-failed',
    'overwriting it with an empty store would lose every account and look like success');

  // And the escape hatch is a decision, made explicitly, that keeps the old bytes.
  const quarantined = createPersistedStore({ file, secret: KEY, onUnreadable: 'quarantine', log: () => {} });
  assert.equal(quarantined.summary().accounts, 0);
  const aside = fs.readdirSync(dir).filter(n => n.startsWith('corrupt.bin.unreadable-'));
  assert.equal(aside.length, 1, 'the unreadable file was moved aside rather than overwritten');
});

/* --------------------------------------------------------------- suggestions */

test('a suggestion needs an account, and the refusal says why', async () => {
  const b = browser();
  const r = await call(b, 'POST', '/api/suggestions', { title: 'Unit Converter', whatItDoes: 'Converts length, mass and temperature between metric and imperial.' });
  assert.equal(r.status, 401);
  assert.match(r.body.message, /Sign in first/);
  assert.match(r.body.message, /so it can be answered/, 'which is the reason accounts exist here');
});

test('an account can suggest a utility, and the board shows it with their name on it', async () => {
  const { b } = await account('suggester');
  const r = await call(b, 'POST', '/api/suggestions', {
    // 1.4.10 ships a real Unit Converter in Home & Everyday, so the board's
    // example suggestion moved to something the kitchen does not have yet.
    title: 'Constellation Bedtime Stories',
    whatItDoes: 'A short bedtime story about whatever constellation is overhead tonight, told in a calm voice.',
    whyKitchen: 'Everything else here does one small thing well.'
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.suggestion.title, 'Constellation Bedtime Stories');
  assert.equal(r.body.suggestion.authorUsername, 'suggester');
  assert.equal(r.body.suggestion.status, 'new');
  assert.equal(r.body.suggestion.mine, true);

  const anon = browser();
  const list = await call(anon, 'GET', '/api/suggestions');
  assert.equal(list.status, 200, 'the board is public to read');
  assert.equal(list.body.suggestions.length, 1);
  assert.equal(list.body.suggestions[0].authorUsername, 'suggester', 'and it says who asked');
  assert.equal(list.body.suggestions[0].mine, false);
  /*
    The exact key set, not "notes is absent". A spread of the stored row would leak the
    voter list and any internal field added later, and `!('notes' in x)` cannot see that:
    JSON drops undefined values, so the one field the test named is the one field that
    would not show up anyway. Naming the whole shape means any new field has to be
    decided on, here, on purpose.
  */
  assert.deepEqual(Object.keys(list.body.suggestions[0]).sort(), [
    'authorUsername', 'builtAs', 'createdAt', 'declinedReason', 'id', 'mine',
    'status', 'title', 'voted', 'votes', 'whatItDoes', 'whyKitchen'
  ].sort());
  assert.equal(typeof list.body.suggestions[0].votes, 'number', 'a count, not the list of who voted');
});

test('a suggestion with only a name in it is refused, and told what is missing', async () => {
  const { b } = await account('terse');
  const r = await call(b, 'POST', '/api/suggestions', { title: 'Cool thing', whatItDoes: 'It is cool.' });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /at least 20 characters/);
  assert.match(r.body.message, /the kitchen has 151 of those/, 'and it says why the field is required — read off the catalogue, so the number stays true as shelves grow');
});

test('suggesting something the kitchen already has is refused, naming the utility', async () => {
  const { b } = await account('duplicated');
  for (const title of ['Calculator', 'the calculator', 'A Calculator']) {
    const r = await call(b, 'POST', '/api/suggestions', { title, whatItDoes: 'Adds and subtracts and multiplies and divides numbers.' });
    assert.equal(r.status, 400, title);
    assert.match(r.body.message, /already has "Calculator"/, `${title} → ${r.body.message}`);
  }
});

test('suggesting the same thing twice points at the first one instead of making a second', async () => {
  const { b } = await account('second');
  const r = await call(b, 'POST', '/api/suggestions', {
    title: 'constellation bedtime stories!',
    whatItDoes: 'A different spelling of the suggestion that is already on the board.'
  });
  assert.equal(r.status, 409);
  assert.equal(r.body.duplicateOf.title, 'Constellation Bedtime Stories', 'matched through punctuation and case');
  assert.match(r.body.message, /Vote for it instead/, 'and the answer is a vote, not an error to work around');
});

test('somebody else can vote, the author cannot, and voting again takes the vote back', async () => {
  const author = browser();
  await call(author, 'POST', '/api/accounts/signin', { username: 'suggester', password: 'syrup-and-butter-here' });
  const list = await call(author, 'GET', '/api/suggestions');
  const id = list.body.suggestions[0].id;

  const own = await call(author, 'POST', `/api/suggestions/${id}/vote`);
  assert.equal(own.status, 404);
  assert.match(own.body.message, /already has your vote/,
    'otherwise every entry starts at one and the count means "how many people wrote one"');

  const { b: voter } = await account('voter');
  const first = await call(voter, 'POST', `/api/suggestions/${id}/vote`);
  assert.equal(first.status, 200);
  assert.equal(first.body.suggestion.votes, 1);
  assert.equal(first.body.suggestion.voted, true);

  const again = await call(voter, 'POST', `/api/suggestions/${id}/vote`);
  assert.equal(again.body.suggestion.votes, 0, 'the same call takes it back');

  const missing = await call(voter, 'POST', '/api/suggestions/sug-nope/vote');
  assert.equal(missing.status, 404);
});

test('voting needs an account too', async () => {
  const anon = browser();
  const list = await call(anon, 'GET', '/api/suggestions');
  const r = await call(anon, 'POST', `/api/suggestions/${list.body.suggestions[0].id}/vote`);
  assert.equal(r.status, 401);
});

test('only whoever wrote a suggestion can withdraw it', async () => {
  const { b: stranger } = await account('stranger');
  const list = await call(stranger, 'GET', '/api/suggestions');
  const id = list.body.suggestions[0].id;
  const denied = await call(stranger, 'DELETE', `/api/suggestions/${id}`);
  assert.equal(denied.status, 401);
  assert.match(denied.body.message, /somebody else/i);

  const author = browser();
  await call(author, 'POST', '/api/accounts/signin', { username: 'suggester', password: 'syrup-and-butter-here' });
  const gone = await call(author, 'DELETE', `/api/suggestions/${id}`);
  assert.equal(gone.status, 200);
  assert.equal(gone.body.withdrawn, 'Constellation Bedtime Stories');
  const after = await call(browser(), 'GET', '/api/suggestions');
  assert.equal(after.body.suggestions.length, 0, 'and it is off the board, not hidden');
});

test('only an admin sets a status, and a refusal has to come with a reason', async () => {
  const { b: author } = await account('reasons');
  const made = await call(author, 'POST', '/api/suggestions', {
    title: 'A thing that reads minds',
    whatItDoes: 'It would tell you what somebody else is thinking, which is the whole suggestion.'
  });
  assert.equal(made.status, 201);
  const id = made.body.suggestion.id;

  const notAdmin = await call(author, 'POST', `/api/suggestions/${id}/status`, { status: 'declined' });
  assert.equal(notAdmin.status, 403);

  const { b: admin } = await account('headchef');
  const noReason = await call(admin, 'POST', `/api/suggestions/${id}/status`, { status: 'declined' });
  assert.equal(noReason.status, 400);
  assert.match(noReason.body.message, /reason of at least 10 characters/);

  const notAStatus = await call(admin, 'POST', `/api/suggestions/${id}/status`, { status: 'in progress' });
  assert.equal(notAStatus.status, 400);
  assert.match(notAStatus.body.message, /new, looking, built, declined/);

  const declined = await call(admin, 'POST', `/api/suggestions/${id}/status`, { status: 'declined', reason: 'Nothing here can read a mind, and nothing should try.' });
  assert.equal(declined.status, 200);

  const publicView = await call(browser(), 'GET', '/api/suggestions');
  assert.equal(publicView.body.suggestions[0].declinedReason, 'Nothing here can read a mind, and nothing should try.',
    'the reason is public: one nobody can read gets asked for again next week');
});

test('marking something built has to say what it became', async () => {
  const { b: admin } = await account('headchef2');
  // headchef2 is not in BSU_ADMIN_USERS; only `headchef` is.
  const forbidden = await call(admin, 'POST', '/api/suggestions/whatever/status', { status: 'built', builtAs: 'X' });
  assert.equal(forbidden.status, 403, 'the admin list is read from the environment, not guessed from a username');

  const chef = browser();
  await call(chef, 'POST', '/api/accounts/signin', { username: 'headchef', password: 'syrup-and-butter-here' });
  assert.equal((await call(chef, 'GET', '/api/accounts/me')).body.admin, true);

  // 'Dice Roller' is already a utility here, so it is refused with the existing one
  // named — worth asserting, because it is the check that keeps the board from filling
  // up with things the kitchen already does, and it reads the real catalogue to do it.
  const haveIt = await call(chef, 'POST', '/api/suggestions', { title: 'Dice Roller', whatItDoes: 'Rolls any number of any sided dice and totals them, for a tabletop game.' });
  assert.equal(haveIt.status, 400);
  assert.match(haveIt.body.message, /already has "Dice Roller"/);

  const made = await call(chef, 'POST', '/api/suggestions', { title: 'Tide Clock', whatItDoes: 'Shows where the tide is now and roughly when it turns, for one named beach.' });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const id = made.body.suggestion.id;
  const noName = await call(chef, 'POST', `/api/suggestions/${id}/status`, { status: 'built' });
  assert.equal(noName.status, 400);
  assert.match(noName.body.message, /which utility it became/);
  const built = await call(chef, 'POST', `/api/suggestions/${id}/status`, { status: 'built', builtAs: 'Tide Clock' });
  assert.equal(built.status, 200);
  const list = await call(browser(), 'GET', '/api/suggestions');
  const found = list.body.suggestions.find(s => s.id === id);
  assert.equal(found.builtAs, 'Tide Clock');
});

test('the whole board, with notes, is an admin endpoint', async () => {
  const stranger = browser();
  await call(stranger, 'POST', '/api/accounts/signin', { username: 'suggester', password: 'syrup-and-butter-here' });
  assert.equal((await call(stranger, 'GET', '/api/board')).status, 403);
  assert.equal((await call(browser(), 'GET', '/api/board')).status, 403, 'and it is not public at all');

  const chef = browser();
  await call(chef, 'POST', '/api/accounts/signin', { username: 'headchef', password: 'syrup-and-butter-here' });
  const board = await call(chef, 'GET', '/api/board');
  assert.equal(board.status, 200);
  assert.ok(board.body.summary.total >= 1);
  assert.ok(Array.isArray(board.body.suggestions[0].votes), 'the admin view is the only place voter names leave the server');
});

test('a signed-in browser sees which suggestions are its own', async () => {
  const b = browser();
  await call(b, 'POST', '/api/accounts/signin', { username: 'reasons', password: 'syrup-and-butter-here' });
  const mineRoute = await call(b, 'GET', '/api/suggestions/mine');
  assert.equal(mineRoute.status, 200);
  assert.ok(mineRoute.body.suggestions.every(s => s.authorUsername === 'reasons'));
  const list = await call(b, 'GET', '/api/suggestions');
  assert.ok(list.body.suggestions.some(s => s.mine), 'and the public list marks them too');
  assert.equal((await call(browser(), 'GET', '/api/suggestions/mine')).status, 401);
});

test('a limit is reached, refused with a wait attached, and is per account', async () => {
  const { b } = await account('chatty');
  let refused = null;
  for (let i = 1; i <= 8; i++) {
    const r = await call(b, 'POST', '/api/suggestions', {
      title: `Chatty suggestion number ${i}`,
      whatItDoes: `This is the ${i}th suggestion from one account, posted to find where the limit is.`
    });
    if (r.status === 429) { refused = r; break; }
    assert.equal(r.status, 201, `suggestion ${i} should have been accepted`);
  }
  assert.ok(refused, 'BSU_LIMIT_SUGGEST is 6 for this run, so the seventh is refused');
  assert.match(refused.body.message, /Ten suggestions an hour is plenty/);
  assert.ok(refused.body.retryAfterSeconds > 0, 'and it says how long to wait');

  // Somebody else is not affected: the limit is on the account, not the address, once
  // there is an account to put it on.
  const { b: other } = await account('quiet');
  const theirs = await call(other, 'POST', '/api/suggestions', {
    title: 'A quiet suggestion',
    whatItDoes: 'Posted by a different account while another one is being refused.'
  });
  assert.equal(theirs.status, 201);
});

/*
  The sign-up limit, end to end, on its own server.

  The suite above raises BSU_LIMIT_SIGNUP so that forty-odd test accounts can be created
  from one address, which means the sign-up route's limiter is never the thing that
  refuses anything. Rather than leave that wiring untested, a second instance of the same
  module is imported under a different URL — Node re-evaluates it, so it reads the
  environment again — with a limit of three and its own store files.
*/
test('the sign-up limit is wired into the sign-up route, and says how long to wait', async () => {
  const lowDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsu-lowlimit-'));
  const saved = { ...process.env };
  process.env.BSU_LIMIT_SIGNUP = '3';
  process.env.BSU_ACCOUNTS_FILE = path.join(lowDir, 'accounts.bin');
  process.env.BSU_SUGGESTIONS_FILE = path.join(lowDir, 'suggestions.bin');
  let low;
  try {
    const mod = await import('../server/index.js?signup-limit-three');
    low = mod.createServer();
    await new Promise(resolve => low.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${low.address().port}`;
    const statuses = [];
    for (const name of ['oneuser', 'twouser', 'threeuser', 'fouruser']) {
      const r = await fetch(`${base}/api/accounts/signup`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: name, password: 'syrup-and-butter-here' })
      });
      statuses.push(r.status);
      if (r.status === 429) {
        const body = await r.json();
        assert.match(body.message, /behind one network/, 'and it explains that a shared address shares the limit');
        assert.match(body.message, /BSU_LIMIT_SIGNUP/, 'and names the way out');
        assert.ok(Number(r.headers.get('retry-after')) > 0, 'with a Retry-After header a client can act on');
        assert.ok(body.retryAfterSeconds > 0);
      }
    }
    assert.deepEqual(statuses, [201, 201, 201, 429], statuses.join(','));
  } finally {
    Object.assign(process.env, saved);
    if (low) low.close();
    fs.rmSync(lowDir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------ secure cookies */

test('whether the session cookie is Secure is decided, not inferred from the request', () => {
  // BetterAuth's own inference looks at the protocol of the request it is handling, and
  // behind a proxy that terminates TLS this process only ever sees plain HTTP. Measured:
  // even `x-forwarded-proto: https` on the request does not produce a Secure cookie.
  assert.equal(shouldUseSecureCookies({ env: {} }), false, 'nothing configured, local http');
  assert.equal(shouldUseSecureCookies({ env: {}, baseURL: 'http://localhost:5173' }), false);
  assert.equal(shouldUseSecureCookies({ env: {}, baseURL: 'https://accounts.example.test' }), true,
    'an https base URL implies it');
  assert.equal(shouldUseSecureCookies({ env: { BSU_COOKIE_SECURE: 'true' }, baseURL: 'http://localhost' }), true,
    'and saying so explicitly beats the local-looking URL');
  assert.equal(shouldUseSecureCookies({ env: { BSU_COOKIE_SECURE: 'FALSE' }, baseURL: 'https://x.test' }), false,
    'an explicit no is a no, because localhost needs one');
  assert.equal(shouldUseSecureCookies({ env: { BSU_FORWARDED_PROTO: 'https' } }), true,
    'a proxy that says it terminated TLS is believed');
  assert.equal(shouldUseSecureCookies({ env: { BSU_COOKIE_SECURE: 'perhaps' } }), false,
    'nonsense falls back rather than turning security on by accident');
});

test('with BSU_COOKIE_SECURE the cookie is Secure and __Secure-prefixed, and still signs in', async () => {
  const secureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsu-secure-'));
  const saved = { ...process.env };
  process.env.BSU_COOKIE_SECURE = 'true';
  process.env.BSU_ACCOUNTS_FILE = path.join(secureDir, 'accounts.bin');
  process.env.BSU_SUGGESTIONS_FILE = path.join(secureDir, 'suggestions.bin');
  let secure;
  try {
    const mod = await import('../server/index.js?secure-cookies');
    secure = mod.createServer();
    await new Promise(resolve => secure.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${secure.address().port}`;
    const res = await fetch(`${base}/api/accounts/signup`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'securecookie', password: 'syrup-and-butter-here' })
    });
    const [cookie] = res.headers.getSetCookie();
    assert.ok(cookie.startsWith('__Secure-better-auth.session_token='), cookie.split(';')[0]);
    assert.match(cookie, /; Secure(;|$)/, 'a browser will not send it over plain HTTP');
    assert.match(cookie, /; HttpOnly(;|$)/, 'and no script on the page can read it');
    assert.match(cookie, /; Path=\//, 'so it reaches /api/suggestions and not only /api/auth');
    // A __Secure- cookie over http://127.0.0.1 is refused by a real browser, so this
    // sends it by hand — which is the point: the server must still accept it.
    const me = await fetch(`${base}/api/accounts/me`, { headers: { cookie: cookie.split(';')[0] } }).then(r => r.json());
    assert.equal(me.signedIn, true, 'the prefixed cookie is the one the server reads back');
    assert.equal(me.user.username, 'securecookie');
  } finally {
    Object.assign(process.env, saved);
    if (secure) secure.close();
    fs.rmSync(secureDir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------- what is missing */

test('there is no endpoint that says whether a username is free', async () => {
  for (const p of ['/api/accounts/available?username=headchef', '/api/accounts/check', '/api/username/available', '/api/accounts/exists?username=headchef']) {
    const r = await call(browser(), 'GET', p);
    assert.equal(r.status, 404, `${p} should not exist`);
  }
  // The routes BetterAuth mounts are under /api/auth and are not reachable by a name
  // that would enumerate accounts either.
  const probe = await call(browser(), 'GET', '/api/auth/get-session');
  assert.ok(probe.status !== 404, 'BetterAuth is still mounted');
});

test('a body that is not JSON, and a body that is too large, are both refused plainly', async () => {
  const { b } = await account('malformed');
  const res = await fetch(BASE + '/api/suggestions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: b.cookieHeader() },
    body: 'this is not json'
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /not JSON/);

  const huge = await fetch(BASE + '/api/suggestions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: b.cookieHeader() },
    body: JSON.stringify({ title: 'x'.repeat(40000), whatItDoes: 'y'.repeat(40000) })
  });
  assert.equal(huge.status, 413, 'a request larger than the limit is cut off rather than buffered');
});

test('a browser from an origin nobody configured gets no CORS credentials header', async () => {
  const r = await fetch(BASE + '/api/status', { headers: { origin: 'https://somewhere-else.example' } });
  assert.equal(r.status, 200, 'a public read still works');
  assert.equal(r.headers.get('access-control-allow-credentials'), null,
    'reflecting whatever Origin arrives would be the same as allowing all of them');
});
