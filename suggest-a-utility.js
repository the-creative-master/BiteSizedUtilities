/**
 * Suggest A Utility — the one tool in the kitchen that talks to a server.
 *
 * Everything else here runs in the browser and needs nothing. This one asks the kitchen
 * for something, which means somebody has to be listening, which means a process, which
 * means the copy of the site on GitHub Pages cannot do it: there is no server there. So
 * the first thing this tool works out is whether there is anything on the other end, and
 * if there is not it says so plainly and explains how to start one, rather than showing a
 * form that will fail when it is filled in.
 *
 * A form that looks like it works and does not is worse than a message that says it does
 * not. That is the whole design of the unreachable state below.
 *
 * The account is a username and a password. There is no email field, no "confirm your
 * address", no name, nothing optional — see `server/auth.js` for why an address exists in
 * the database at all and why it can never be delivered to.
 */
import { gEl, gameBtn, gameField, statBox } from './ui-kit.js';

export const SUGGEST_TOOL_ID = 'suggest-a-utility';

/**
 * Where the API is. Empty means "same origin", which is what the dev server's proxy
 * wants and what a real deployment behind the same domain wants. A full URL means
 * "somewhere else", which is the only way the static site on Pages can reach a board at
 * all, and which the person running it has to decide.
 *
 * Stored rather than built in, because the address of somebody's server is not a fact
 * about this repository.
 */
export const API_BASE_KEY = 'bsu-accounts-api';

const safeStorage = () => {
  try {
    return typeof localStorage !== 'undefined' && localStorage ? localStorage : null;
  } catch {
    return null; // a file:// page or a blocked storage setting is not an error here
  }
};

export function apiBase() {
  const stored = safeStorage()?.getItem(API_BASE_KEY);
  return typeof stored === 'string' ? stored.trim() : '';
}

/**
 * Sets where the API is, and says whether the answer is usable.
 *
 * A relative base is allowed and is the normal case. An absolute one has to be http(s),
 * because anything else is a typo that would otherwise fail at request time with a
 * message about the network rather than about the address.
 */
export function setApiBase(value) {
  const base = String(value ?? '').trim().replace(/\/+$/, '');
  if (base && !/^https?:\/\//i.test(base) && base.startsWith('/') === false && !/^[a-z0-9./:_-]*$/i.test(base)) {
    return { ok: false, message: 'That is not an address.' };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(base) && !/^https?:\/\//i.test(base)) {
    return { ok: false, message: 'Only http and https. Anything else cannot carry a session cookie.' };
  }
  const storage = safeStorage();
  if (storage) storage.setItem(API_BASE_KEY, base);
  return { ok: true, base };
}

const url = path => `${apiBase()}${path}`;

/**
 * One request, with the three outcomes the UI has to tell apart.
 *
 * `unreachable` is not the same as an error: it means there is no server, which on the
 * static site is the expected condition and not a failure. Everything else — a refusal, a
 * bad password, a rate limit — arrives with a `message` written for a person, because the
 * server already wrote it and paraphrasing it here would only lose the reason.
 */
export async function api(method, path, body) {
  if (typeof fetch !== 'function') return { ok: false, unreachable: true, reason: 'no fetch' };
  try {
    const res = await fetch(url(path), {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A session is a cookie, and a cookie is only sent if this is asked for. It is the
      // default for same-origin requests and has to be named for any other.
      credentials: 'include'
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    // An HTML answer means something other than this server replied: a proxy, a hosting
    // page, a captive portal. Reporting the HTML would be noise.
    if (!json && text && /^\s*</.test(text)) {
      return { ok: false, unreachable: true, reason: 'not JSON', status: res.status };
    }
    return { ok: res.ok && json ? json.ok !== false : false, status: res.status, body: json, unreachable: !json && res.status >= 500 };
  } catch (err) {
    return { ok: false, unreachable: true, reason: String(err && err.message || err) };
  }
}

const STATUS_LABEL = {
  new: 'new',
  looking: 'being looked at',
  built: 'built',
  declined: 'declined'
};

/** A plain sentence for when the board cannot be reached. Not an error page. */
function unreachablePanel(reason, onRetry) {
  const base = apiBase();
  const box = gEl('div', { class: 'game-panel suggest-offline' });
  const address = gEl('input', {
    type: 'text', class: 'suggest-input', value: base,
    placeholder: 'same origin (leave empty)',
    'aria-label': 'Address of the accounts server'
  });
  const note = gEl('div', { class: 'suggest-note', role: 'status' });

  const save = gameBtn('Ask this address', 'primary', () => {
    const done = setApiBase(address.value);
    if (!done.ok) { note.textContent = done.message; return; }
    note.textContent = done.base ? `Asking ${done.base}.` : 'Asking this origin.';
    onRetry();
  });

  box.append(
    gEl('h3', { class: 'suggest-h' }, 'There is no board on the other end of this'),
    gEl('p', { class: 'suggest-p' },
      'Suggest A Utility is the one tool here that needs a server, because a suggestion has to be '
      + 'attached to somebody before it can be answered. This copy of the site is the static one, '
      + 'and a static site has nothing to answer.'),
    gEl('p', { class: 'suggest-p' }, 'To run the kitchen with a board attached:'),
    gEl('ol', { class: 'suggest-list' },
      gEl('li', {}, 'npm install'),
      gEl('li', {}, 'npm run accounts:key, and put what it prints in BSU_ACCOUNTS_KEY'),
      gEl('li', {}, 'npm run server'),
      gEl('li', {}, 'npm run dev, then open this tool again')),
    gEl('p', { class: 'suggest-p' },
      'If a board is already running somewhere else, say where and this tool will talk to it. It has '
      + 'to be a server you trust with a password, because that is what it is about to be given.'),
    gameField('Where the board lives', gEl('div', { class: 'suggest-row' }, address, save)),
    note,
    reason ? gEl('p', { class: 'suggest-fine' }, `(${reason})`) : null
  );
  return box;
}

function accountPanel(state, redraw) {
  const box = gEl('div', { class: 'game-panel suggest-account' });
  if (state.user) {
    box.append(
      gEl('h3', { class: 'suggest-h' }, `Signed in as ${state.user.username}`),
      gEl('p', { class: 'suggest-fine' },
        'An account here is a username and a password, and nothing else. No address is collected, '
        + 'so there is no way to reset a password that is forgotten — that is the cost of not asking, '
        + 'and it is a real one.'),
      gameBtn('Sign out', '', async () => {
        await api('POST', '/api/accounts/signout', {});
        state.user = null;
        redraw();
      })
    );
    return box;
  }

  let mode = 'signin';
  const name = gEl('input', { type: 'text', class: 'suggest-input', 'aria-label': 'Username', autocomplete: 'username' });
  const pass = gEl('input', { type: 'password', class: 'suggest-input', 'aria-label': 'Password', autocomplete: 'current-password' });
  const note = gEl('div', { class: 'suggest-note', role: 'status' });

  const submit = gameBtn('Sign in', 'primary', async () => {
    submit.disabled = true;
    note.textContent = mode === 'signin' ? 'Asking…' : 'Making the account…';
    const path = mode === 'signin' ? '/api/accounts/signin' : '/api/accounts/signup';
    const res = await api('POST', path, { username: name.value, password: pass.value });
    submit.disabled = false;
    if (res.ok && res.body && res.body.user) {
      state.user = res.body.user;
      pass.value = '';
      redraw();
      return;
    }
    if (res.unreachable) { note.textContent = 'Nothing answered. Is the server running?'; return; }
    note.textContent = (res.body && res.body.message) || 'That did not work.';
  });

  const swap = gameBtn('Make an account instead', 'chip', () => {
    mode = mode === 'signin' ? 'signup' : 'signin';
    submit.textContent = mode === 'signin' ? 'Sign in' : 'Sign up';
    swap.textContent = mode === 'signin' ? 'Make an account instead' : 'I have an account';
    pass.setAttribute('autocomplete', mode === 'signin' ? 'current-password' : 'new-password');
    note.textContent = mode === 'signup'
      ? 'A username, and a password of at least sixteen characters. That is all that is asked for.'
      : '';
  });

  box.append(
    gEl('h3', { class: 'suggest-h' }, 'Sign in to suggest something'),
    gEl('p', { class: 'suggest-fine' },
      'A suggestion carries the name of whoever made it, so it can be answered — and so it can be '
      + 'taken back. The board can be read without an account.'),
    gameField('Username', name),
    gameField('Password', pass),
    gEl('div', { class: 'suggest-row' }, submit, swap),
    note
  );
  return box;
}

function suggestForm(state, redraw, say) {
  const title = gEl('input', { type: 'text', class: 'suggest-input', 'aria-label': 'Name of the utility', maxlength: 60 });
  const what = gEl('textarea', {
    class: 'suggest-area', rows: 4, 'aria-label': 'What it does',
    placeholder: 'What would it do? At least twenty characters — a name alone is a name, and the kitchen has 135 of those.'
  });
  const why = gEl('textarea', { class: 'suggest-area', rows: 2, 'aria-label': 'Why it belongs in the kitchen (optional)', placeholder: 'Optional: why this belongs here.' });
  const count = gEl('span', { class: 'suggest-fine' }, '0 / 600');
  what.addEventListener('input', () => { count.textContent = `${what.value.length} / 600`; });

  const send = gameBtn('Suggest it', 'primary', async () => {
    send.disabled = true;
    const res = await api('POST', '/api/suggestions', { title: title.value, whatItDoes: what.value, whyKitchen: why.value });
    send.disabled = false;
    if (res.ok) {
      title.value = ''; what.value = ''; why.value = ''; count.textContent = '0 / 600';
      say(`"${res.body.suggestion.title}" is on the board.`);
      redraw();
      return;
    }
    // A duplicate is not a failure: the board already has it, and the answer is a vote.
    if (res.status === 409 && res.body && res.body.duplicateOf) {
      say(`${res.body.message} It has ${res.body.duplicateOf.votes} vote(s).`);
      redraw();
      return;
    }
    say((res.body && res.body.message) || (res.unreachable ? 'Nothing answered.' : 'That did not go through.'));
  });

  return gEl('div', { class: 'game-panel suggest-form' },
    gEl('h3', { class: 'suggest-h' }, 'Suggest a utility'),
    gameField('What would you call it?', title),
    gameField('What would it do?', gEl('div', {}, what, count)),
    gameField('Why does it belong here?', why),
    gEl('div', { class: 'suggest-row' }, send),
    state.user ? null : gEl('p', { class: 'suggest-fine' }, 'Sign in above and this will go through.')
  );
}

function suggestionRow(s, state, redraw, say) {
  const chip = gEl('span', { class: `suggest-chip suggest-${s.status}` }, STATUS_LABEL[s.status] || s.status);
  const vote = gameBtn(`▲ ${s.votes}`, s.voted ? 'primary' : 'chip', async () => {
    const res = await api('POST', `/api/suggestions/${encodeURIComponent(s.id)}/vote`);
    if (!res.ok) { say((res.body && res.body.message) || 'That vote did not count.'); return; }
    redraw();
  });
  if (s.mine) { vote.disabled = true; vote.setAttribute('aria-label', 'You wrote this one'); }
  const row = gEl('div', { class: 'suggest-item' },
    gEl('div', { class: 'suggest-item-main' },
      gEl('div', { class: 'suggest-item-title' }, s.title, ' ', chip),
      gEl('div', { class: 'suggest-item-what' }, s.whatItDoes),
      s.whyKitchen ? gEl('div', { class: 'suggest-fine' }, s.whyKitchen) : null,
      s.builtAs ? gEl('div', { class: 'suggest-fine' }, `Shipped as ${s.builtAs}.`) : null,
      s.declinedReason ? gEl('div', { class: 'suggest-declined' }, `Why not: ${s.declinedReason}`) : null,
      gEl('div', { class: 'suggest-fine' }, `— ${s.authorUsername}, ${String(s.createdAt || '').slice(0, 10)}`)
    ),
    gEl('div', { class: 'suggest-item-side' }, vote,
      s.mine ? gameBtn('Withdraw', 'warn', async () => {
        const res = await api('DELETE', `/api/suggestions/${encodeURIComponent(s.id)}`);
        say(res.ok ? `"${res.body.withdrawn}" is off the board.` : ((res.body && res.body.message) || 'That did not work.'));
        redraw();
      }) : null)
  );
  return row;
}

/**
 * Mounts the tool.
 *
 * Returns true straight away and fills in the board afterwards, because a mount that
 * waits for a network is a mount that can hang — and under the test shim there is no
 * network at all, so the panel has to be complete before the first request resolves.
 */
export function mountSuggestUtility(id, root) {
  if (id !== SUGGEST_TOOL_ID) return false;
  if (!root || typeof root.append !== 'function') return false;
  if (typeof root.replaceChildren === 'function') root.replaceChildren();
  else root.innerHTML = '';

  const state = { user: null, suggestions: [], reachable: null, summary: null, reason: '' };
  const wrap = gEl('div', { class: 'suggest-wrap' });
  const said = gEl('div', { class: 'suggest-note', role: 'status' });
  const say = text => { said.textContent = text; };
  const counts = gEl('div', { class: 'suggest-counts' });
  const body = gEl('div', { class: 'suggest-body' });
  wrap.append(
    gEl('h2', { class: 'suggest-title' }, 'Suggest A Utility'),
    gEl('p', { class: 'suggest-lede' },
      'The kitchen has 135 utilities and gets more. Say what is missing — what it would do, '
      + 'in enough words that somebody could build it.'),
    said, counts, body
  );
  root.append(wrap);

  function drawCounts() {
    counts.innerHTML = '';
    if (!state.summary) return;
    for (const [label, value, tone] of [
      ['on the board', state.summary.total, ''],
      ['new', state.summary.new, ''],
      ['built', state.summary.built, 'good'],
      ['declined', state.summary.declined, 'warn']
    ]) {
      const box = statBox(label, value, tone);
      counts.append(box.el);
    }
  }

  function draw() {
    body.innerHTML = '';
    if (state.reachable === false) {
      body.append(unreachablePanel(state.reason, refresh));
      return;
    }
    body.append(accountPanel(state, refresh));
    body.append(suggestForm(state, refresh, say));
    drawCounts();
    if (!state.suggestions.length) {
      body.append(gEl('div', { class: 'game-panel' }, gEl('p', { class: 'suggest-p' }, 'Nothing on the board yet.')));
      return;
    }
    const list = gEl('div', { class: 'game-panel suggest-board' }, gEl('h3', { class: 'suggest-h' }, 'The board'));
    for (const s of state.suggestions) list.append(suggestionRow(s, state, refresh, say));
    body.append(list);
  }

  async function refresh() {
    const [me, list, status] = await Promise.all([
      api('GET', '/api/accounts/me'),
      api('GET', '/api/suggestions'),
      api('GET', '/api/status')
    ]);
    if (me.unreachable && list.unreachable) {
      state.reachable = false;
      state.reason = me.reason && me.reason !== 'no fetch' ? me.reason : 'no server answered';
      draw();
      return;
    }
    state.reachable = true;
    state.user = me.body && me.body.user ? me.body.user : null;
    state.suggestions = (list.body && list.body.suggestions) || [];
    state.summary = (status.body && status.body.board) || null;
    draw();
  }

  draw();
  refresh().catch(() => { state.reachable = false; state.reason = 'the request threw'; draw(); });
  return true;
}
