/**
 * Suggest A Utility in a real DOM.
 *
 * The sweep in `tests/all-tools-ui.test.js` mounts every utility and insists each one
 * uses the shared panel and reaches for no default browser control. That is a shape
 * check, and it would pass on a tool that mounted an empty box. This file drives the
 * thing instead: it stubs `fetch`, waits for the panel to fill in, clicks the buttons and
 * reads what appeared.
 *
 * It matters more here than for most tools because this is the one utility whose normal
 * state on the shipped site is "there is no server". A tool that renders a form and then
 * fails quietly when it is submitted is worse than one that says up front that nothing is
 * listening, and the only way to know which one shipped is to run it with nothing
 * listening.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });

/** Every request goes through here, and each test decides what answers. */
let responder = () => { throw new Error('this test did not stub a responder'); };
const asked = [];
globalThis.fetch = (url, options = {}) => {
  asked.push({ url: String(url), method: options.method || 'GET', body: options.body, credentials: options.credentials });
  return Promise.resolve().then(() => responder(String(url), options));
};

const { mountSuggestUtility, SUGGEST_TOOL_ID, api, apiBase, setApiBase, API_BASE_KEY } = await import('../suggest-a-utility.js');

const $ = sel => window.document.querySelector(sel);
const $$ = sel => [...window.document.querySelectorAll(sel)];
const text = sel => ($(sel) || {}).textContent || '';
const byText = (sel, needle) => $$(sel).find(n => String(n.textContent).includes(needle)) || null;
const tick = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

/** A JSON answer, shaped like the server's. */
const jsonReply = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { getSetCookie: () => [] },
  text: async () => JSON.stringify(body)
});

function freshRoot() {
  window.document.body.innerHTML = '';
  window.localStorage.clear();
  asked.length = 0;
  const root = window.document.createElement('div');
  window.document.body.append(root);
  return root;
}

test.beforeEach(() => { window.localStorage.clear(); asked.length = 0; });

/* ------------------------------------------------------------------ the address */

test('where the board lives is stored, and only an address is accepted', () => {
  assert.equal(apiBase(), '', 'nothing configured means "this origin"');

  assert.deepEqual(setApiBase('https://accounts.example.test'), { ok: true, base: 'https://accounts.example.test' });
  assert.equal(apiBase(), 'https://accounts.example.test');
  assert.equal(window.localStorage.getItem(API_BASE_KEY), 'https://accounts.example.test',
    'stored rather than built in: the address of somebody\'s server is not a fact about this repository');

  assert.deepEqual(setApiBase('http://localhost:8787/'), { ok: true, base: 'http://localhost:8787' },
    'a trailing slash is stripped, so /api paths do not come out doubled');
  assert.deepEqual(setApiBase(''), { ok: true, base: '' }, 'and empty means this origin again');

  const refused = setApiBase('ftp://accounts.example.test');
  assert.equal(refused.ok, false);
  assert.match(refused.message, /Only http and https/, 'anything else cannot carry a session cookie');
  assert.equal(apiBase(), '', 'a refused address did not overwrite the working one');
});

/* --------------------------------------------------------------- the three answers */

test('a request tells apart "no server", "something else answered" and "the server said no"', async () => {
  responder = () => { throw new TypeError('fetch failed'); };
  const down = await api('GET', '/api/status');
  assert.equal(down.unreachable, true, 'nothing listening is not an error, it is a state');
  assert.equal(down.ok, false);

  // A proxy, a hosting page or a captive portal answers with HTML. Reporting that HTML
  // back would be noise, and treating it as a refusal would be a lie about the server.
  responder = () => ({ ok: false, status: 502, headers: { getSetCookie: () => [] }, text: async () => '<html><body>Bad Gateway</body></html>' });
  const html = await api('GET', '/api/status');
  assert.equal(html.unreachable, true);
  assert.equal(html.reason, 'not JSON');

  responder = () => jsonReply({ ok: false, message: 'Sign in first.' }, 401);
  const refused = await api('POST', '/api/suggestions', { title: 'x' });
  assert.equal(refused.ok, false);
  assert.ok(!refused.unreachable, 'the server answered, it just said no');
  assert.equal(refused.body.message, 'Sign in first.');

  responder = () => jsonReply({ ok: true, board: { total: 3 } });
  const fine = await api('GET', '/api/status');
  assert.equal(fine.ok, true);
  assert.equal(fine.body.board.total, 3);
});

test('a session cookie is asked for, because without it the browser will not send one cross-origin', async () => {
  responder = () => jsonReply({ ok: true });
  await api('GET', '/api/accounts/me');
  assert.equal(asked[0].credentials, 'include');
});

/* ------------------------------------------------------------------ no server */

test('with nothing listening the tool says so, and does not show a form that will fail', async () => {
  responder = () => { throw new TypeError('fetch failed'); };
  const root = freshRoot();
  assert.equal(mountSuggestUtility(SUGGEST_TOOL_ID, root), true, 'it mounts anyway');
  await tick();

  assert.ok($('.suggest-offline'), 'the offline panel is what is showing');
  assert.match(text('.suggest-offline'), /no board on the other end/i);
  assert.match(text('.suggest-offline'), /static one/, 'and it says why: this copy of the site has nothing to answer');
  for (const step of ['npm install', 'npm run accounts:key', 'npm run server', 'npm run dev']) {
    assert.ok(byText('.suggest-list li', step), `the way to start one is spelled out: ${step}`);
  }
  assert.match(text('.suggest-offline'), /trust with a password/,
    'because pointing it at a server means handing that server a password');
  assert.equal($$('.suggest-item').length, 0, 'no board is invented to fill the space');
  assert.equal($$('.suggest-account').length, 0, 'and no sign-in form is offered that cannot work');
});

test('the offline panel can be pointed at a server, and asking again is one click', async () => {
  responder = () => { throw new TypeError('fetch failed'); };
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  const field = $('.suggest-offline input[type="text"]');
  assert.ok(field, 'there is somewhere to put an address');
  assert.equal(field.getAttribute('aria-label'), 'Address of the accounts server');
  field.value = 'https://accounts.example.test/';
  const button = byText('.suggest-offline button', 'Ask this address');
  assert.ok(button, 'and a button that uses it');
  button.click();
  await tick();

  assert.equal(window.localStorage.getItem(API_BASE_KEY), 'https://accounts.example.test',
    'the trailing slash went with it');
  assert.ok(asked.some(a => a.url.startsWith('https://accounts.example.test/api/')),
    `the retry went to the new address: ${asked.map(a => a.url).join(', ')}`);
});

test('a proxy that answers with an HTML error page is treated as no server, not as a refusal', async () => {
  responder = () => ({ ok: false, status: 502, headers: { getSetCookie: () => [] }, text: async () => '<html>502 Bad Gateway</html>' });
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();
  assert.ok($('.suggest-offline'), 'the honest reading of an HTML answer from a JSON API');
});

/* ------------------------------------------------------------------ a real board */

const BOARD = [
  {
    id: 'sug-one', title: 'Tide Clock', whatItDoes: 'Shows where the tide is now and when it turns.',
    whyKitchen: '', authorUsername: 'suggester', createdAt: '2026-11-01T10:00:00.000Z',
    status: 'new', votes: 3, voted: false, mine: false, declinedReason: null, builtAs: null
  },
  {
    id: 'sug-two', title: 'A thing that reads minds', whatItDoes: 'It would tell you what somebody is thinking.',
    whyKitchen: '', authorUsername: 'reasons', createdAt: '2026-10-01T10:00:00.000Z',
    status: 'declined', votes: 0, voted: false, mine: false,
    declinedReason: 'Nothing here can read a mind, and nothing should try.', builtAs: null
  },
  {
    id: 'sug-three', title: 'My own suggestion', whatItDoes: 'Something I asked for and can take back.',
    whyKitchen: '', authorUsername: 'me', createdAt: '2026-11-10T10:00:00.000Z',
    status: 'looking', votes: 1, voted: false, mine: true, declinedReason: null, builtAs: null
  }
];

function boardResponder({ signedIn = true } = {}) {
  return url => {
    if (url.includes('/api/accounts/me')) return jsonReply({ ok: true, signedIn, user: signedIn ? { username: 'me', createdAt: null } : null, admin: false });
    if (url.includes('/api/suggestions')) return jsonReply({ ok: true, suggestions: BOARD });
    if (url.includes('/api/status')) return jsonReply({ ok: true, accounts: 4, board: { total: 3, new: 1, looking: 1, built: 0, declined: 1 }, storeBytes: 100 });
    return jsonReply({ ok: false, message: `nothing at ${url}` }, 404);
  };
}

test('with a server the board renders, and it renders what the server said', async () => {
  responder = boardResponder();
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  assert.equal($$('.suggest-item').length, 3, 'one row per suggestion');
  assert.ok(byText('.suggest-item-title', 'Tide Clock'));
  assert.ok(byText('.suggest-item-what', 'Shows where the tide is now'), 'and what it would do, which is the required field');
  assert.ok(byText('.suggest-item', 'suggester'), 'with whoever asked for it named');
  assert.ok(byText('.suggest-item', '▲ 3'), 'and its vote count on the button');

  // A refusal is shown with its reason, because a reason nobody can read gets asked for
  // again next week.
  assert.ok(byText('.suggest-declined', 'Nothing here can read a mind'), 'the reason for declining is on the board');
  assert.ok(byText('.suggest-chip', 'declined'), 'and the status is legible as a word, not a code');
  assert.ok(byText('.suggest-chip', 'being looked at'), `"looking" is spelled out for a person`);

  assert.ok($('.suggest-account'), 'the account panel is here too');
  assert.match(text('.suggest-account'), /Signed in as me/);
  assert.match(text('.suggest-account'), /no way to reset a password/,
    'the cost of collecting no address is stated where the account is, not buried in a README');
  assert.equal($$('.stat-box').length, 4, 'the counts the status endpoint gave');
});

test('your own suggestion cannot be voted for, and can be withdrawn', async () => {
  responder = boardResponder();
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  const mine = $$('.suggest-item').find(n => n.textContent.includes('My own suggestion'));
  assert.ok(mine, 'found my own row');
  const buttons = [...mine.querySelectorAll('.suggest-item-side button')];
  const myVote = buttons.find(b => b.textContent.startsWith('▲'));
  assert.equal(myVote.disabled, true, 'the vote button is disabled on your own suggestion');
  assert.equal(myVote.getAttribute('aria-label'), 'You wrote this one', 'and it says why rather than just going grey');

  const withdraw = buttons.find(b => b.textContent === 'Withdraw');
  assert.ok(withdraw, 'and there is a way to take it back');
  let deleted = null;
  responder = (url, options) => {
    if (options.method === 'DELETE') { deleted = url; return jsonReply({ ok: true, withdrawn: 'My own suggestion' }); }
    return boardResponder()(url, options);
  };
  withdraw.click();
  await tick();
  assert.ok(deleted && deleted.includes('/api/suggestions/sug-three'), `the right one was withdrawn: ${deleted}`);
  assert.match(text('.suggest-wrap > .suggest-note'), /off the board/, 'and the person is told it worked');
});

test('voting somebody else\'s suggestion up sends the vote and repaints from the answer', async () => {
  responder = boardResponder();
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  const tide = $$('.suggest-item').find(n => n.textContent.includes('Tide Clock'));
  const vote = [...tide.querySelectorAll('button')].find(b => b.textContent.startsWith('▲'));
  assert.equal(vote.disabled, false);

  let voted = null;
  responder = (url, options) => {
    if (url.includes('/vote')) {
      voted = url;
      return jsonReply({ ok: true, suggestion: { ...BOARD[0], votes: 4, voted: true } });
    }
    return boardResponder()(url, options);
  };
  vote.click();
  await tick();
  assert.ok(voted && voted.endsWith('/api/suggestions/sug-one/vote'), voted);
  const after = $$('.suggest-item').find(n => n.textContent.includes('Tide Clock'));
  assert.ok(byText('.suggest-item-side button', '▲ 3'), 'the board is repainted from what the server says, not from a guess');
  assert.ok(after, 'and the row is still there');
});

test('a refusal from the server is shown in the server\'s own words', async () => {
  responder = boardResponder();
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  const title = $('.suggest-form input[type="text"]');
  const what = $('.suggest-form textarea');
  title.value = 'Calculator';
  what.value = 'Adds and subtracts and multiplies and divides numbers.';
  responder = (url, options) => {
    if (options.method === 'POST' && url.endsWith('/api/suggestions')) {
      return jsonReply({ ok: false, message: 'The kitchen already has "Calculator" — Make every number count.' }, 400);
    }
    return boardResponder()(url, options);
  };
  const send = byText('.suggest-form button', 'Suggest it');
  send.click();
  await tick();

  const sent = asked.find(a => a.method === 'POST' && a.url.endsWith('/api/suggestions'));
  assert.deepEqual(JSON.parse(sent.body), { title: 'Calculator', whatItDoes: what.value, whyKitchen: '' });
  assert.match(text('.suggest-note'), /already has "Calculator"/,
    'paraphrasing it here would only lose the reason the server gave');
});

test('a duplicate is answered with the suggestion that is already there, and a vote', async () => {
  responder = boardResponder();
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  $('.suggest-form input[type="text"]').value = 'Tide clock!';
  $('.suggest-form textarea').value = 'The same thing somebody already asked for.';
  responder = (url, options) => {
    if (options.method === 'POST' && url.endsWith('/api/suggestions')) {
      return jsonReply({ ok: false, message: '"Tide Clock" is already on the board. Vote for it instead.', duplicateOf: BOARD[0] }, 409);
    }
    return boardResponder()(url, options);
  };
  byText('.suggest-form button', 'Suggest it').click();
  await tick();
  assert.match(text('.suggest-note'), /Vote for it instead/);
  assert.match(text('.suggest-note'), /3 vote\(s\)/, 'and how many it has, which is the useful half');
});

test('signing out is one click and leaves the form behind', async () => {
  responder = boardResponder();
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();
  assert.match(text('.suggest-account'), /Signed in as me/);

  responder = (url, options) => {
    if (url.includes('/api/accounts/signout')) return jsonReply({ ok: true });
    return boardResponder({ signedIn: false })(url, options);
  };
  byText('.suggest-account button', 'Sign out').click();
  await tick();
  assert.ok(byText('.suggest-account button', 'Sign in'), 'the sign-in form came back');
  assert.ok($('.suggest-account input[type="password"]'), 'with a password field, and only a password field');
  assert.equal($$('.suggest-account input[type="email"]').length, 0, 'and no address is asked for');
});

test('signing in sends the two things that were asked for and nothing else', async () => {
  responder = boardResponder({ signedIn: false });
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  const panel = $('.suggest-account');
  assert.equal($$('input').filter(n => panel.contains(n)).length, 2, 'a username and a password');
  panel.querySelector('input[type="text"]').value = 'toaster';
  panel.querySelector('input[type="password"]').value = 'syrup-and-butter-here';

  let sent = null;
  responder = (url, options) => {
    if (url.endsWith('/api/accounts/signin')) {
      sent = JSON.parse(options.body);
      return jsonReply({ ok: true, user: { username: 'toaster', createdAt: null } });
    }
    return boardResponder({ signedIn: false })(url, options);
  };
  byText('.suggest-account button', 'Sign in').click();
  await tick();

  assert.deepEqual(sent, { username: 'toaster', password: 'syrup-and-butter-here' },
    'no email, no name, nothing optional');
  assert.equal(panel.querySelector('input[type="password"]').value, '', 'and the password is not left in the box');
});

test('a wrong password shows what the server said, and does not sign anybody in', async () => {
  responder = boardResponder({ signedIn: false });
  const root = freshRoot();
  mountSuggestUtility(SUGGEST_TOOL_ID, root);
  await tick();

  $('.suggest-account input[type="text"]').value = 'toaster';
  $('.suggest-account input[type="password"]').value = 'wrong';
  responder = (url, options) => {
    if (url.endsWith('/api/accounts/signin')) return jsonReply({ ok: false, message: 'That username and password do not go together.' }, 401);
    return boardResponder({ signedIn: false })(url, options);
  };
  byText('.suggest-account button', 'Sign in').click();
  await tick();
  assert.match(text('.suggest-account .suggest-note'), /do not go together/);
  assert.ok($('.suggest-account input[type="password"]'), 'still signed out, still a form');
});

test('the tool turns away any other id, and any root it cannot draw into', () => {
  assert.equal(mountSuggestUtility('notepad', freshRoot()), false, 'this module renders one utility');
  assert.equal(mountSuggestUtility(SUGGEST_TOOL_ID, null), false);
  assert.equal(mountSuggestUtility(SUGGEST_TOOL_ID, {}), false, 'a root with no append is not a root');
});
