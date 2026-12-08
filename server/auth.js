/**
 * Accounts, with no email address anywhere in them.
 *
 * An account on this site is a username and a password. That is all anybody is asked
 * for, all anybody has to remember, and all this server can lose. No email, no name, no
 * phone, nothing to verify and nothing to send.
 *
 * BetterAuth stores an email per user and will not let that be turned off, so one is
 * synthesised: `<username>@accounts.invalid`. `.invalid` is a top-level domain RFC 2606
 * reserves as permanently unresolvable, which is the difference between a placeholder
 * and a promise — nothing can ever be delivered to that address, by us or by anybody who
 * finds the database. The username is in it because it has to be unique per account and
 * already is, so the synthesised address inherits the uniqueness BetterAuth wants
 * instead of us inventing a second identifier to keep straight.
 *
 * The password is hashed by BetterAuth with scrypt and stored in the account table, not
 * the user table. It cannot be recovered from this server, by us or by anybody who gets
 * the decrypted store. See `store-cipher.js` for why encrypting a password would have
 * been the wrong thing to do.
 */
import { betterAuth } from 'better-auth';
import { username } from 'better-auth/plugins';
import { memoryAdapter } from '@better-auth/memory-adapter';

/** The reserved TLD, so the reason it was chosen is greppable rather than folklore. */
export const ACCOUNTS_TLD = 'accounts.invalid';

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 24;
/**
 * The floor BetterAuth applies to a password, raised. Eight is the library default and
 * is too short to be worth calling a password; sixteen characters is the length at which
 * a passphrase somebody can remember stops being a word somebody can guess.
 */
export const PASSWORD_MIN = 16;
export const PASSWORD_MAX = 128;

export const emailForUsername = username => `${String(username).toLowerCase()}@${ACCOUNTS_TLD}`;

/**
 * The rules a username has to meet, checked here rather than left to the database's
 * unique index, because a refusal that arrives before a round trip can say what is wrong
 * with it.
 */
export function usernameProblem(raw) {
  const name = String(raw ?? '').trim();
  if (!name) return 'Pick a username.';
  if (name.length < USERNAME_MIN) return `A username is at least ${USERNAME_MIN} characters.`;
  if (name.length > USERNAME_MAX) return `A username is at most ${USERNAME_MAX} characters.`;
  if (!/^[a-z0-9._-]+$/i.test(name)) return 'Letters, numbers, and . _ - only. No spaces: a username is typed into a script more often than it is read.';
  if (/^\d+$/.test(name)) return 'A username cannot be only numbers, because then it looks like an id and reads like one.';
  if (/^(admin|root|waffle|syrup|system)$/i.test(name)) return 'That one is taken by the kitchen.';
  return null;
}

export function passwordProblem(raw) {
  const pw = String(raw ?? '');
  if (pw.length < PASSWORD_MIN) return `A password is at least ${PASSWORD_MIN} characters. Four words you can picture beats one word you can remember.`;
  if (pw.length > PASSWORD_MAX) return `A password is at most ${PASSWORD_MAX} characters.`;
  return null;
}

/**
 * Builds the auth instance over a live store object.
 *
 * `store` is the object handed to the memory adapter, so BetterAuth writes into it and
 * the caller decides when it reaches the disk. That division is the whole reason this
 * file does not know about encryption.
 */
/**
 * Whether the session cookie may only travel over TLS.
 *
 * Decided explicitly rather than left to BetterAuth's own inference, which looks at the
 * protocol of the request it happens to be handling. Behind a proxy that terminates TLS
 * the request this process sees is plain HTTP, so the inference says "not secure" and the
 * cookie goes out without the flag — which means a browser will happily send a live
 * session over an unencrypted connection it is tricked into making.
 *
 * Turning it on changes the cookie's name to `__Secure-better-auth.session_token`, and a
 * browser will then refuse to store it at all unless it arrived over HTTPS. So this must
 * be false for `http://localhost` and true for anything real, and getting it the wrong
 * way round is either a leaked session or nobody being able to sign in.
 */
export function shouldUseSecureCookies({ env = {}, baseURL } = {}) {
  const explicit = String(env.BSU_COOKIE_SECURE ?? '').trim().toLowerCase();
  if (explicit === 'true' || explicit === '1' || explicit === 'yes') return true;
  if (explicit === 'false' || explicit === '0' || explicit === 'no') return false;
  if (typeof baseURL === 'string' && /^https:\/\//i.test(baseURL)) return true;
  const forwarded = String(env.BSU_FORWARDED_PROTO ?? '').trim().toLowerCase();
  return forwarded === 'https';
}

export function createAuth({ store, secret, baseURL, trustedOrigins = [], appName = 'BiteSizedUtilities', secureCookies = false }) {
  return betterAuth({
    database: memoryAdapter(store),
    secret,
    appName,
    baseURL,
    trustedOrigins,
    advanced: { useSecureCookies: secureCookies },
    emailAndPassword: {
      enabled: true,
      // Nothing to verify: there is no address, and no way to send to one.
      requireEmailVerification: false,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX
    },
    session: {
      // A week, refreshed as the site is used. A session is a cookie in one browser,
      // and the shortest useful one is the one that survives closing a tab.
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24
    },
    user: {
      // Nothing is asked for beyond the username, so nothing else is collected.
      additionalFields: {}
    },
    plugins: [
      username({
        minUsernameLength: USERNAME_MIN,
        maxUsernameLength: USERNAME_MAX,
        usernamePattern: '^[a-zA-Z0-9._-]+$'
      })
    ]
  });
}

/**
 * Signs somebody up, from the two things they were asked for.
 *
 * Returns `{ ok, user }` or `{ ok: false, message }`. The message is written for a
 * person who has just typed into two boxes and been told no, which means it says what to
 * do next rather than which constraint fired.
 */
export async function signUp(auth, { username: rawName, password }) {
  const nameProblem = usernameProblem(rawName);
  if (nameProblem) return { ok: false, message: nameProblem };
  const pwProblem = passwordProblem(password);
  if (pwProblem) return { ok: false, message: pwProblem };

  const name = String(rawName).trim();
  const email = emailForUsername(name);
  try {
    const res = await auth.api.signUpEmail({
      body: {
        email,
        password,
        // `name` is what the site would show if it showed anything. It is set to the
        // username because BetterAuth requires the field and this site has no other.
        name,
        username: name
      }
    });
    return { ok: true, user: publicUser(res.user) };
  } catch (err) {
    return { ok: false, message: explainAuthError(err, name) };
  }
}

/**
 * Signs somebody in by the two things they have.
 *
 * Every failure that is not a rate limit comes back as the same message and the same
 * status. BetterAuth answers an unknown username with a 422 and a wrong password with a
 * 401, which is an oracle: a client that can see the difference can list every account on
 * the site one request at a time without a password. So the distinction is collapsed here,
 * deliberately, and the status this server returns is 401 either way.
 */
export async function signIn(auth, { username: rawName, password }) {
  const name = String(rawName ?? '').trim();
  if (!name || !password) return { ok: false, message: 'Both boxes, please.', status: 400 };
  try {
    const res = await auth.api.signInUsername({ body: { username: name, password: String(password) } });
    return { ok: true, user: publicUser(res.user), token: res.token };
  } catch (err) {
    const status = err && (err.statusCode || err.status);
    if (status === 429) return { ok: false, message: explainAuthError(err, name), status: 429 };
    return { ok: false, message: 'That username and password do not go together.', status: 401 };
  }
}

/**
 * One message for "that username is taken" and "that password is wrong".
 *
 * They are the same message on purpose. Telling somebody which half of the pair was
 * wrong tells them that the other half was right, and a form that confirms usernames
 * exist is a form that hands out the account list. BetterAuth already collapses these
 * into "Invalid username or password"; this keeps the ones it does not.
 */
export function explainAuthError(err, name) {
  const code = err && (err.code || (err.body && err.body.code));
  const status = err && (err.statusCode || err.status);
  if (status === 401 || /invalid username or password/i.test(String(err && err.message))) {
    return 'That username and password do not go together.';
  }
  if (code === 'USERNAME_IS_ALREADY_TAKEN' || /already taken/i.test(String(err && err.message))) {
    return `Somebody is already using "${name}". Try another.`;
  }
  if (code === 'USERNAME_TOO_SHORT') return usernameProblem(name) || 'That username is too short.';
  if (code === 'USERNAME_TOO_LONG') return usernameProblem(name) || 'That username is too long.';
  if (/password/i.test(String(code || '')) || /password/i.test(String(err && err.message))) {
    return passwordProblem(String(err && err.message)) || `A password is at least ${PASSWORD_MIN} characters.`;
  }
  if (status === 429) return 'Too many attempts. The kitchen is counting them — wait a minute.';
  // Anything else is a bug or a database problem, and the person typing did not cause
  // it. Saying so is more useful than a paraphrase of a stack trace.
  return 'That did not work, and it is not something you typed. Try again, and if it keeps happening the server log has the reason.';
}

/**
 * The part of a user row this site is willing to show.
 *
 * Explicitly listed rather than spread, because a spread would start publishing
 * whatever BetterAuth adds next, and the synthesised email is in that row.
 */
export function publicUser(user) {
  if (!user) return null;
  return {
    username: user.username || user.name || null,
    // The id is not a secret — the session cookie is derived from it — but it is not
    // useful to a browser either, so it is left out until something needs it.
    createdAt: user.createdAt || null
  };
}
