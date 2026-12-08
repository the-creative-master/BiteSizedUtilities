/**
 * How often one address may try.
 *
 * A sliding window of timestamps, in memory, per process. It is deliberately crude, and
 * it is worth being clear about what it is for: making a script expensive. It is not a
 * security boundary, it does not survive a restart, and it does not work across two
 * processes. Somebody who wants to brute-force this properly is stopped by BetterAuth's
 * own rate limiting on the auth routes and by the fact that a sixteen-character password
 * is not guessable; this is the layer that stops a loop from filling the board with
 * nonsense.
 *
 * The limits are the part that is easy to get wrong, and the way to get it wrong is to
 * set them as though every visitor had their own IP address. They do not. A classroom, a
 * school, an office, a phone on a carrier's NAT and anybody behind a corporate proxy all
 * arrive from one address, and a limit that is comfortable for one person is a wall for
 * thirty. So these defaults are set for a shared address, not for an individual, and
 * every one of them can be raised from the environment without editing this file.
 */

const perMinute = n => n * 60 * 1000;
const perHour = n => n * 60 * perMinute(1);

/**
 * Defaults, and what each one is actually protecting.
 *
 * signup      40 an hour. The abusive case is somebody creating a thousand accounts to
 *             flood the board. Forty an hour from one address is already a lot of
 *             accounts, and a classroom signing up thirty people at once fits inside it.
 * signin      120 in five minutes. BetterAuth rate limits the same route on its own; this
 *             is a backstop, set high enough that a shared address typing wrong passwords
 *             is not locked out for the rest of the day.
 * suggest     10 an hour per account. Nobody writes ten good suggestions in an hour.
 * vote        240 a minute per account. Voting is cheap and should feel instant; this only
 *             catches a loop.
 * read        600 a minute per address. Reading the board is the thing the site is for,
 *             and this exists only so a runaway refresh cannot pin the process.
 */
export const DEFAULT_LIMITS = {
  signup: { limit: 40, windowMs: perHour(1) },
  signin: { limit: 120, windowMs: perMinute(5) },
  suggest: { limit: 10, windowMs: perHour(1) },
  vote: { limit: 240, windowMs: perMinute(1) },
  read: { limit: 600, windowMs: perMinute(1) }
};

/** `BSU_LIMIT_SIGNUP=200` overrides the count and keeps the window. */
export function limitsFromEnv(env = process.env) {
  const out = {};
  for (const [name, spec] of Object.entries(DEFAULT_LIMITS)) {
    const raw = env[`BSU_LIMIT_${name.toUpperCase()}`];
    const parsed = raw === undefined ? null : Number(raw);
    out[name] = {
      limit: Number.isFinite(parsed) && parsed > 0 ? parsed : spec.limit,
      windowMs: spec.windowMs
    };
  }
  return out;
}

export function createRateLimiter(limits = DEFAULT_LIMITS) {
  const hits = new Map();

  /**
   * Records one attempt and says whether it is too many.
   *
   * The attempt is recorded whether or not it is allowed, so a client that keeps trying
   * after being refused keeps its window full rather than starting a fresh one.
   */
  function check(key, name, now = Date.now()) {
    const spec = limits[name];
    if (!spec) throw new Error(`"${name}" is not a rate limit. The limits are ${Object.keys(limits).join(', ')}.`);
    const seen = (hits.get(key) || []).filter(t => now - t < spec.windowMs);
    seen.push(now);
    hits.set(key, seen);
    prune(now, spec.windowMs);
    return seen.length > spec.limit;
  }

  // Without this the map grows one entry per key per window forever, which on a public
  // server is a slow leak that only shows up as memory.
  // null rather than Date.now(): `check` takes a clock, so a caller driving it with
  // made-up timestamps would otherwise be compared against the moment this was built.
  let lastPrune = null;
  function prune(now, windowMs) {
    if (lastPrune !== null && now - lastPrune < windowMs) return;
    lastPrune = now;
    for (const [key, times] of hits) {
      const kept = times.filter(t => now - t < windowMs * 4);
      if (kept.length) hits.set(key, kept);
      else hits.delete(key);
    }
  }

  return {
    check,
    /** How many attempts are left in this window, for a header that says so. */
    remaining(key, name, now = Date.now()) {
      const spec = limits[name];
      const seen = (hits.get(key) || []).filter(t => now - t < spec.windowMs);
      return Math.max(0, spec.limit - seen.length);
    },
    /** How long until the oldest attempt in the window expires, in whole seconds. */
    retryAfterSeconds(key, name, now = Date.now()) {
      const spec = limits[name];
      const seen = (hits.get(key) || []).filter(t => now - t < spec.windowMs);
      if (!seen.length) return 0;
      return Math.max(1, Math.ceil((seen[0] + spec.windowMs - now) / 1000));
    },
    size: () => hits.size
  };
}

/** The address a request came from, as far as this process can tell. */
export function clientKey(req) {
  // Behind a proxy the socket address is the proxy, and every visitor looks like one
  // client. `x-forwarded-for` is the first address in the chain, which is the visitor —
  // and it is a header, so anybody can set it. That is acceptable for making a loop
  // expensive and would not be acceptable for anything that had to be true.
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.socket && req.socket.remoteAddress || 'unknown');
}
