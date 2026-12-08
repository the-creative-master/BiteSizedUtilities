// The rate limiter, on its own, where the window can be moved without waiting for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter, limitsFromEnv, clientKey, DEFAULT_LIMITS } from '../server/rate-limit.js';

test('the limit is on the key, and one key being refused does not touch another', () => {
  const limits = { ping: { limit: 3, windowMs: 60_000 } };
  const rl = createRateLimiter(limits);
  const at = 1_000_000;
  for (const i of [0, 1, 2]) assert.equal(rl.check('a', 'ping', at + i), false, `attempt ${i + 1} of 3 is allowed`);
  assert.equal(rl.check('a', 'ping', at + 3), true, 'the fourth is not');
  assert.equal(rl.check('b', 'ping', at + 3), false, 'and somebody else is unaffected');
});

test('the window slides rather than resetting, so waiting is what recovers it', () => {
  const rl = createRateLimiter({ ping: { limit: 2, windowMs: 1000 } });
  assert.equal(rl.check('a', 'ping', 0), false);
  assert.equal(rl.check('a', 'ping', 100), false);
  assert.equal(rl.check('a', 'ping', 200), true);
  assert.equal(rl.check('a', 'ping', 900), true, 'still inside the first attempt\'s window');
  assert.equal(rl.check('a', 'ping', 1200), false, 'the attempt at 100 has now expired');
  assert.equal(rl.check('a', 'ping', 2300), false, 'and so has the one at 1200');
});

test('a refused attempt still counts, so hammering does not start a fresh window', () => {
  const rl = createRateLimiter({ ping: { limit: 1, windowMs: 10_000 } });
  assert.equal(rl.check('a', 'ping', 0), false);
  for (let t = 1000; t <= 9000; t += 1000) assert.equal(rl.check('a', 'ping', t), true, `refused at ${t}`);
  assert.equal(rl.check('a', 'ping', 20_000), false, 'and only real quiet lets it through');
});

test('remaining and retry-after describe the same window the check used', () => {
  const rl = createRateLimiter({ ping: { limit: 3, windowMs: 10_000 } });
  assert.equal(rl.remaining('a', 'ping', 0), 3);
  rl.check('a', 'ping', 0);
  assert.equal(rl.remaining('a', 'ping', 0), 2);
  rl.check('a', 'ping', 100);
  rl.check('a', 'ping', 200);
  assert.equal(rl.remaining('a', 'ping', 200), 0);
  rl.check('a', 'ping', 300);
  assert.equal(rl.retryAfterSeconds('a', 'ping', 300), 10, 'the oldest attempt expires 10s after it landed');
  assert.equal(rl.retryAfterSeconds('a', 'ping', 9_900), 1, 'and it is never zero while the window is full');
  assert.equal(rl.retryAfterSeconds('a', 'ping', 20_000), 0, 'an empty window has nothing to wait for');
});

test('a limit nobody defined is an error rather than an unlimited one', () => {
  const rl = createRateLimiter({ ping: { limit: 1, windowMs: 1000 } });
  assert.throws(() => rl.check('a', 'pong', 0), /not a rate limit/);
});

test('old keys are dropped, because a public server sees a new address every day', () => {
  const rl = createRateLimiter({ ping: { limit: 100, windowMs: 1000 } });
  for (let i = 0; i < 50; i++) rl.check(`client-${i}`, 'ping', i);
  assert.equal(rl.size(), 50);
  // One check far enough in the future prunes everything the window has expired.
  rl.check('fresh', 'ping', 1_000_000);
  assert.ok(rl.size() <= 2, `pruned to ${rl.size()} keys`);
});

/* ------------------------------------------------------ the defaults and the env */

test('the defaults are set for a shared address, not for one person', () => {
  // A classroom of thirty behind one NAT has to be able to sign up. If this number is
  // ever lowered, that is the case it has to still fit.
  assert.ok(DEFAULT_LIMITS.signup.limit >= 30, 'signup allows a whole class from one address');
  assert.ok(DEFAULT_LIMITS.signup.windowMs >= 60 * 60 * 1000, 'measured over at least an hour');
  assert.ok(DEFAULT_LIMITS.signin.limit >= 60, 'wrong passwords on a shared address are not locked out for a day');
  assert.ok(DEFAULT_LIMITS.suggest.limit >= 5, 'somebody with five ideas is not told no');
  assert.ok(DEFAULT_LIMITS.vote.limit >= 60, 'voting feels instant');
  assert.deepEqual(Object.keys(DEFAULT_LIMITS).sort(), ['read', 'signin', 'signup', 'suggest', 'vote']);
});

test('every limit can be raised from the environment without editing this file', () => {
  const limits = limitsFromEnv({
    BSU_LIMIT_SIGNUP: '500',
    BSU_LIMIT_SUGGEST: '2',
    BSU_LIMIT_VOTE: 'not a number',
    BSU_LIMIT_READ: '0'
  });
  assert.equal(limits.signup.limit, 500);
  assert.equal(limits.suggest.limit, 2);
  assert.equal(limits.vote.limit, DEFAULT_LIMITS.vote.limit, 'nonsense falls back to the default rather than to zero');
  assert.equal(limits.read.limit, DEFAULT_LIMITS.read.limit, 'and so does a limit of zero, which would refuse everything');
  assert.equal(limits.signup.windowMs, DEFAULT_LIMITS.signup.windowMs, 'the window is not overridable, only the count');
  assert.deepEqual(limitsFromEnv({}), DEFAULT_LIMITS, 'an empty environment is the defaults');
});

test('the client key comes from the forwarded address behind a proxy, and from the socket without one', () => {
  const socket = { remoteAddress: '203.0.113.9' };
  assert.equal(clientKey({ headers: {}, socket }), '203.0.113.9');
  assert.equal(clientKey({ headers: { 'x-forwarded-for': '198.51.100.4, 10.0.0.1' }, socket }), '198.51.100.4',
    'the first address in the chain is the visitor');
  assert.equal(clientKey({ headers: { 'x-forwarded-for': '  198.51.100.7  ' }, socket }), '198.51.100.7');
  assert.equal(clientKey({ headers: {}, socket: undefined }), 'unknown', 'and a request with no socket at all still gets a key');
});
