# The accounts and suggestions server

This directory is the only part of BiteSizedUtilities that is not static. Everything else
in the repository builds to files that GitHub Pages serves; this is a process somebody
runs.

It exists for one utility: **Suggest A Utility**. A suggestion with no name attached to
it is a comment, and a comment section is not something one person can maintain. So there
are accounts, and an account here is a username and a password and nothing else.

## Running it

```sh
npm install                     # better-auth and its memory adapter, as devDependencies
npm run accounts:key            # prints a key; put it in the environment
export BSU_ACCOUNTS_KEY=<that key>
npm run server                  # API on :8787
npm run dev                     # the site, with /api proxied to :8787
```

Open the site, open **Text & Files → Suggest A Utility**, sign up, and suggest something.

## The environment

| Variable | Required | Meaning |
| --- | --- | --- |
| `BSU_ACCOUNTS_KEY` | yes | Encrypts both store files. A generated key or a passphrase. |
| `BSU_AUTH_SECRET` | production | Signs sessions. Falls back to `BSU_ACCOUNTS_KEY`, which is fine for one machine and not fine for anything else. |
| `BSU_ACCOUNTS_FILE` | no | Default `server/data/accounts.bin`. Git-ignored. |
| `BSU_SUGGESTIONS_FILE` | no | Default `server/data/suggestions.bin`. Git-ignored. |
| `BSU_PORT` | no | Default `8787`. |
| `BSU_BASE_URL` | behind a proxy | The origin cookies belong to. Without it, each request's own origin is used. |
| `BSU_TRUSTED_ORIGINS` | no | Comma separated. Only these origins get CORS credentials. |
| `BSU_COOKIE_SECURE` | in production | `true` marks the session cookie `Secure` and `__Secure-`-prefixed. Implied by an `https` `BSU_BASE_URL` or `BSU_FORWARDED_PROTO=https`. |
| `BSU_ADMIN_USERS` | to moderate | Comma separated usernames allowed to set a suggestion's status. |
| `BSU_LIMIT_*` | no | Raise a rate limit count. `SIGNUP`, `SIGNIN`, `SUGGEST`, `VOTE`, `READ`. |

## What is stored, and how

Two files, both encrypted with AES-256-GCM under a key from the environment. See
`store-cipher.js` for the layout and for the reasoning.

**A password is hashed and the file is encrypted, and those are different things.**
BetterAuth hashes the password with scrypt into a `salt:digest` string in the account
table. There is no key anywhere in this repository that turns it back, and that is the
point: a server that can recover your password can also lose it. The file around it is
encrypted so that the *whole store* — usernames, hashes, live session tokens — is useless
to somebody who gets the bytes without the key, and so that an edited file fails to open
rather than opening into something plausible.

**No email address is collected, and none is stored.** BetterAuth requires one per user,
so one is synthesised: `<username>@accounts.invalid`. `.invalid` is reserved by RFC 2606
as permanently unresolvable, which is the difference between a placeholder and a promise.
Nothing can ever be delivered there.

**An unreadable store stops the server.** It does not start empty. Overwriting a store
that will not decrypt would lose every account on the site and look like success, so the
failure is loud and the escape hatch — `onUnreadable: 'quarantine'`, which moves the file
aside and keeps the bytes — is a decision somebody makes on purpose.

## The design worth arguing with

**The database is an object in memory, written to one encrypted file.** BetterAuth's
memory adapter is handed an object and writes into it, so the object is the database, and
an object we own can be encrypted as a single blob. There is no database server, no
driver and no native build step. The trade is that the whole store is loaded to be read
and rewritten to be saved. That is the right trade for a site whose accounts are counted
in the hundreds. It stops being the right trade somewhere in the tens of thousands, and
the fix is BetterAuth's Kysely adapter on a real database, keeping this encryption around
the backup instead. Nothing else here has to change to do that.

**There is no endpoint that says whether a username is free.** BetterAuth can answer
that, and a form that ticks as you type is nicer. But an endpoint that answers "free" or
"taken" for any name is an endpoint that lists every account on the site one request at a
time, without a password. Sign-up does still have to say "somebody is already using
that", because with no email address there is no way to confirm an account out of band —
that leak is unavoidable, and it is written down here rather than pretended away. Adding
a second and cheaper way to get the same answer is a choice, and it is the wrong one.

**Signing in fails the same way whether the username exists or not.** BetterAuth answers
an unknown username with a 422 and a wrong password with a 401. Collapsed to one message
and one status in `auth.js`, because the difference is an oracle.

**Session cookies are not `Secure` unless you say so.** Out of the box the cookie is
`Path=/; HttpOnly; SameSite=Lax` with no `Secure` flag — measured, not assumed, including
with `x-forwarded-proto: https` on the request, which BetterAuth does not consult here.
That is right for `http://localhost` and wrong for anywhere else: without the flag a
browser will send a live session over an unencrypted connection it is tricked into
making. So set `BSU_COOKIE_SECURE=true` (or an `https` `BSU_BASE_URL`) and the cookie
becomes `__Secure-better-auth.session_token` with `Secure` attached, which a browser then
refuses to store at all unless it arrived over TLS. Getting this the wrong way round is
either a leaked session or nobody being able to sign in, and the server logs which one it
chose at startup.

**Rate limits are set for a shared address, not for a person.** A classroom, an office and
anybody on a carrier's NAT all arrive from one IP. The defaults in `rate-limit.js` are
sized so thirty people can sign up, and every one can be raised from the environment. The
limiter is a sliding window in memory: it makes a script expensive and it is not a
security boundary. Put a reverse proxy in front of this if it matters.

**Nothing in this directory is imported by the site.** The browser talks to these routes
over HTTP and to nothing else, so the bundle carries no part of it and a visitor to the
static site on GitHub Pages never loads a byte of it.

## What this does not do

- It does not serve the site. `npm run dev` does, or GitHub Pages does.
- It has no admin interface. Statuses are set over HTTP by an account named in
  `BSU_ADMIN_USERS`; `GET /api/board` is the whole board, notes included.
- It has no email, so there is no password reset. A forgotten password is a lost account.
  That is a real cost of collecting no address and it is not worked around here.
- It has no HTTPS of its own. Terminate TLS in front of it, and tell it that you have:
  see the `Secure` cookie note below.
- It stores one process's worth of state. Two replicas would each have their own file and
  would not agree.

## Tests

`tests/store-cipher.test.js`, `tests/rate-limit.test.js` and `tests/server.test.js` run in
the ordinary suite, with no server to start: the server test boots the real
`createServer()` on an ephemeral port, drives it over HTTP, and reads the encrypted file
off the disk afterwards.
