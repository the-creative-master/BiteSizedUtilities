/**
 * Four days of gifts, the tree they sit under, and the rule for which day it is.
 *
 * The event runs from the 21st of December to the 24th, in the visitor's own time
 * zone, and one gift is unwrapped at local midnight on each of those days. On the
 * 25th all four are open and the tree says it is Christmas. On the 26th the tree is
 * gone, because the gifts are gone with it: the files are deleted from the repository
 * once the event is over, and a tree with four boxes that open onto nothing is worse
 * than no tree.
 *
 * Which December. This is the 2026 event and it is written down as such rather than
 * derived from the clock, because a rule that repeats every year would be a promise
 * about four gifts that only exist once. In any other year the tree does not render.
 *
 * What the gifts are, and where they are not. None of them is a row in a cupboard:
 * `resolveTools()` returns the same 136 utilities before, during and after the event,
 * and a test holds that. They are four documents that are only reachable from the
 * tree, which is the honest reading of "you cannot get these anywhere else" — not that
 * the bytes are unobtainable, which nothing on a static site can promise, but that
 * there is no cupboard, no search result and no catalogue row that leads to one.
 *
 * How they are kept. Each gift ships as ciphertext in `gifts/`, produced by
 * `scripts/make-gifts.mjs` from a source directory that is not in the repository, and
 * decoded at runtime with a key derived from the address the kitchen is being served
 * from. So a clone of this repository holds four files that do not read as anything,
 * and opening one of them straight off GitHub gets noise. Be honest about the ceiling
 * here, in the same words `backup-cipher.js` uses for the door: a static site has
 * nowhere to keep a secret, the derivation ships in the bundle next to the ciphertext,
 * and anybody who reads that bundle can work the key out. This is a door, not a vault.
 * What it buys is that the gifts are not sitting in the repository in plain text for
 * anybody browsing the source to take before the day they are meant to appear.
 *
 * Nothing in here reads a clock, touches storage or starts a timer of its own: the
 * date arrives as an argument and the interval is injected, exactly as in
 * `waffle-countdown.js`. The pure half is also imported by `scripts/make-gifts.mjs`,
 * so the thing that encodes a gift and the thing that decodes it cannot drift.
 */
import { encodePayload, decodePayload } from './backup-cipher.js';

/** Zero-based, like every month JavaScript has ever used. */
export const DECEMBER = 11;
/** The year this event runs in. Any other December, there is no tree. */
export const GIFT_YEAR = 2026;
/** The day the first gift is unwrapped, and the day the last one is. */
export const GIFT_FIRST_DAY = 21;
export const GIFT_LAST_DAY = 24;
/** Christmas Day: all four open, and the tree says what day it is. */
export const GIFT_CHRISTMAS_DAY = 25;
/** The 26th, when the tree and the files are both gone. */
export const GIFT_GONE_DAY = 26;

/**
 * The four gifts, in the order the tree lists them.
 *
 * `kind` says what the gift is rather than which cupboard it belongs to, because it
 * belongs to none: these are not tool rows. The word is what the tree's copy uses to
 * describe a box that is still wrapped, which is the only description a visitor gets
 * before the day — a name would give the gift away, and giving it away is the one
 * thing an advent calendar is not for.
 */
export const GIFTS = Object.freeze([
  Object.freeze({
    id: 'train-track', day: GIFT_FIRST_DAY, kind: 'fidget',
    name: 'Train Track', file: 'gifts/day-1.txt',
    blurb: 'A little train on a little track, and nothing to do but watch it and flick it.'
  }),
  Object.freeze({
    id: 'snowy-calc-1900-rightside', day: 22, kind: 'calculator',
    name: 'SNOWY-CALC-1900-RIGHTSIDE', file: 'gifts/day-2.txt',
    blurb: 'The 1900 chassis with the keypad on the right, where the display used to be.'
  }),
  Object.freeze({
    id: 'snowthrow', day: 23, kind: 'game',
    name: 'Snowthrow', file: 'gifts/day-3.txt',
    blurb: 'A snowball fight with Santa\u2019s elves, from 2013, rescued into the cabinet.'
  }),
  Object.freeze({
    id: 'snow-physics', day: GIFT_LAST_DAY, kind: 'science toy',
    name: 'Snow Physics', file: 'gifts/day-4.txt',
    blurb: 'Snow that falls the way snow falls, with the numbers behind it on show.'
  })
]);

/** The three things the tree is allowed to be doing. A fourth would be a lie. */
export const GIFT_HIDDEN = 'hidden';
export const GIFT_WAITING = 'waiting';
export const GIFT_OPEN = 'open';
export const GIFT_CHRISTMAS = 'christmas';

/**
 * Which state this date falls in, or GIFT_HIDDEN when there is no tree at all.
 *
 * The 26th onwards is hidden rather than "over and empty", for the reason the
 * countdown hides itself on the same day: the files are deleted then, and a tree that
 * renders four dead boxes is a card that shows in a month it has nothing to say.
 */
export function giftState(now) {
  if (now.getFullYear() !== GIFT_YEAR || now.getMonth() !== DECEMBER) return GIFT_HIDDEN;
  const day = now.getDate();
  if (day < GIFT_FIRST_DAY) return GIFT_WAITING;
  if (day <= GIFT_LAST_DAY) return GIFT_OPEN;
  if (day === GIFT_CHRISTMAS_DAY) return GIFT_CHRISTMAS;
  return GIFT_HIDDEN;
}

/** How many gifts a visitor on this date can open. Never more than there are. */
export function giftsRevealed(now) {
  const state = giftState(now);
  if (state === GIFT_WAITING) return 0;
  if (state === GIFT_OPEN) return Math.min(GIFTS.length, now.getDate() - GIFT_FIRST_DAY + 1);
  if (state === GIFT_CHRISTMAS) return GIFTS.length;
  return 0;
}

/**
 * The tree's own list: every gift, whether it can be opened, and whether it is the one
 * that arrived today. One function decides all three so that a box cannot be drawn
 * openable on a day its gift has not arrived, or marked new on a day it is not.
 */
export function giftView(now) {
  const state = giftState(now);
  const revealed = giftsRevealed(now);
  const day = now.getMonth() === DECEMBER && now.getFullYear() === GIFT_YEAR ? now.getDate() : 0;
  return {
    state,
    revealed,
    gifts: GIFTS.map((gift, i) => ({
      ...gift,
      index: i,
      open: i < revealed,
      isNew: state === GIFT_OPEN && gift.day === day
    }))
  };
}

/**
 * What the tree says above the boxes, which is the only copy that changes by day.
 *
 * It takes the view and nothing else. The date is already in the view — a second
 * argument read from the clock a moment later is a second opinion about what day
 * it is, and a card whose title and whose boxes disagree about the date is the
 * sort of bug that only ever shows up at midnight.
 */
export function giftHeading(view) {
  if (view.state === GIFT_CHRISTMAS) {
    return { title: '\u{1F384} Merry Christmas', note: 'All four gifts are open. They go away tomorrow.' };
  }
  if (view.state === GIFT_OPEN) {
    // Three sentences and not one, because the last day of arrivals is not the
    // same statement as the middle of them: on the 24th there is nothing left to
    // come and saying "0 more" is a countdown that ran off the end of itself.
    const left = GIFTS.length - view.revealed;
    const title = '\u{1F384} Four days of gifts';
    if (left === 0) return { title, note: 'That is all four. They stay open tomorrow, and go away on the 26th.' };
    if (left === 1) return { title, note: 'One more tomorrow, and then they are all open.' };
    return { title, note: `${left} more, one a day. They go away on the 26th.` };
  }
  return {
    title: '\u{1F384} Four days of gifts',
    note: `The first one is unwrapped on the ${GIFT_FIRST_DAY}st of December, at midnight wherever you are.`
  };
}

/* --------------------------------- the key --------------------------------- */

/**
 * Where a gift is decoded from: the address the kitchen is being served from.
 *
 * This is the whole of the "only works on the website" rule. The ciphertext is in the
 * repository; the key is a function of the origin the page was loaded from, so the
 * deployed site can open a gift and a copy of the repository opened over `file:`, or
 * served from somebody's laptop, or read off `raw.githubusercontent.com`, cannot. It
 * is not a secret in any strong sense — the derivation is six lines in the bundle and
 * the origin is in the address bar — and it is described here as what it is rather
 * than as encryption that holds.
 *
 * `SITE_ORIGIN` is what the gifts in this repository were encoded against, and it is
 * the same string the deployed kitchen derives for itself. A visitor on a mirror or a
 * preview host gets a different key and a message saying so, rather than a page of
 * noise, because a wrong key does not throw: it decodes to garbage.
 */
export const SITE_ORIGIN = 'https://the-creative-master.github.io';

/** The seed the gift key is stretched from. Versioned, so a re-key is a rename. */
const GIFT_SEED = 'waffle-gift-tree-2026-v1';

/**
 * The key for an origin.
 *
 * Deliberately not the origin itself: a key that was the address would be a key anybody
 * could type without reading any code, and the point of the stretch is that the thing
 * in the repository is not the thing in the address bar. It is still recoverable by
 * anybody who runs this function, which is the ceiling for a browser-only page.
 */
export function giftKey(origin = SITE_ORIGIN) {
  const host = String(origin ?? '').replace(/\/+$/, '');
  let h1 = 0x9e3779b9;
  let h2 = 0x85ebca6b;
  const mix = `${GIFT_SEED}\u0000${host}\u0000${GIFT_SEED.length}:${host.length}`;
  for (let i = 0; i < mix.length; i++) {
    const c = mix.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0xc2b2ae35) >>> 0;
    h2 = (Math.imul(h2 + c, 0x27d4eb2f) ^ (h1 >>> 13)) >>> 0;
    h1 = (h1 + Math.imul(h2 ^ (i + 1), 0x165667b1)) >>> 0;
  }
  // Thirty-two hex characters, so the key reads as a key in a log and not as a word
  // somebody might guess, and so two origins that differ by one character differ here
  // in every position rather than in one.
  let out = '';
  let s = h1 >>> 0;
  for (let i = 0; i < 8; i++) {
    s ^= (s << 13) & 0xffffffff; s >>>= 0;
    s ^= (s >>> 17);
    s ^= (s << 5) & 0xffffffff; s >>>= 0;
    out += ((s ^ h2) >>> 0).toString(16).padStart(8, '0');
    h2 = (Math.imul(h2, 0x9e3779b9) ^ s) >>> 0;
  }
  return out.slice(0, 32);
}

/**
 * A gift document, as the repository holds it: ciphertext in the same disguised shape
 * the backup door uses, so the two cannot be told apart by looking and neither reads
 * as a page.
 */
/**
 * The prose above a gift's ciphertext.
 *
 * Part of the disguise, so it describes the file it is actually in: a generated
 * text artifact under `gifts/` that the deploy writes and the site reads back.
 * The door's own header describes a Jekyll note, because that is what its
 * filename claims to be, and a header describing the wrong file is the tell that
 * gives the scheme away. The last line is honest about the file being temporary,
 * which costs nothing and stops somebody restoring it in June.
 */
export function giftHeader(file) {
  const name = String(file ?? 'gift.txt').split('/').pop();
  return [
    name,
    '='.repeat(name.length),
    '',
    'Build artifact. The kitchen\u2019s deploy writes a set of generated text files',
    'under gifts/ and the site reads them back at runtime. They are not pages:',
    'nothing links to them and nothing renders them directly.',
    '',
    'Generated output. Do not edit by hand, do not reformat, and do not delete -',
    'the site expects this file to be here while the event runs, and not after.',
    ''
  ].join('\n');
}

export function encodeGift(html, origin = SITE_ORIGIN, file) {
  return encodePayload(html, giftKey(origin), { header: giftHeader(file) });
}

/**
 * A gift document, as the visitor gets it.
 *
 * `{{SITE}}` is replaced with the root the kitchen is served from, because a decoded
 * gift is opened from a blob URL where a relative path has nothing to resolve against.
 * A gift that links back into the kitchen, or across to a cabinet game, has to say so
 * in absolute terms or it links nowhere.
 */
export function decodeGift(body, opts = {}) {
  const origin = opts.origin ?? SITE_ORIGIN;
  const html = decodePayload(body, giftKey(origin), { label: opts.file ?? 'that gift' });
  return html.split('{{SITE}}').join(siteRoot(origin, opts.basePath));
}

/** The root a gift's links are written against: the origin, plus the path it lives at. */
export function siteRoot(origin = SITE_ORIGIN, basePath = '/BiteSizedUtilities/') {
  const host = String(origin ?? '').replace(/\/+$/, '');
  const base = String(basePath ?? '/');
  return `${host}${base.startsWith('/') ? '' : '/'}${base.endsWith('/') ? base : `${base}/`}`;
}

/**
 * Opens a decoded gift in its own tab and hands back what a test needs to check it.
 *
 * A blob URL rather than a data URL, because a gift is a document of its own with a
 * head, a body and scripts, and a data URL of that size is refused by some browsers
 * outright. The blob is revoked on a delay rather than at once: the new tab has not
 * necessarily read it yet, and revoking early is a blank page with no explanation.
 */
export function openGift(html, opts = {}) {
  const win = opts.window;
  if (!win) throw new Error('a gift needs a window to open in');
  const blob = new win.Blob([html], { type: 'text/html' });
  const url = (opts.createObjectURL || win.URL.createObjectURL)(blob);
  const tab = (opts.open || win.open)?.(url, '_blank', 'noopener');
  const revoke = opts.revokeObjectURL || win.URL.revokeObjectURL;
  const after = opts.after || ((fn, ms) => setTimeout(fn, ms));
  after(() => revoke(url), opts.revokeAfter ?? 60_000);
  return { url, tab };
}

/**
 * Puts the tree on the wall and keeps it right.
 *
 * Same contract as the countdown: `host` missing is not an error, the returned handle
 * has a `tick()` a test can drive without waiting for a timer, and the timer is a
 * self-scheduling timeout rather than an interval. There is no fast tick here, because
 * nothing in the tree counts seconds — the only moment it changes is a midnight, and a
 * minute is close enough to a midnight that no visitor sees the difference.
 */
export const TICK_GIFT_TREE = 60_000;

export function mountGiftTree(host, opts = {}) {
  if (!host) return null;
  const read = opts.now || (() => new Date());
  const after = opts.after || ((fn, ms) => setTimeout(fn, ms));
  const cancel = opts.cancel || (id => clearTimeout(id));
  const fetchText = opts.fetchText || (async url => (await fetch(url)).text());
  const origin = opts.origin ?? (typeof location === 'undefined' ? SITE_ORIGIN : location.origin);
  const basePath = opts.basePath ?? (typeof location === 'undefined' ? '/BiteSizedUtilities/' : location.pathname.replace(/[^/]*$/, ''));

  let timer = null;
  let written = null;
  let panelOpen = false;
  const doc = host.ownerDocument;

  host.replaceChildren();
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'gift-tree-btn';
  const panel = doc.createElement('div');
  panel.className = 'gift-tree-panel';
  panel.hidden = true;
  host.replaceChildren(btn, panel);

  btn.addEventListener('click', () => {
    panelOpen = !panelOpen;
    panel.hidden = !panelOpen;
    btn.setAttribute('aria-expanded', String(panelOpen));
  });

  /** Opens one gift, or says why it could not. Never leaves the visitor with silence. */
  async function unwrap(gift) {
    const say = text => { host.setAttribute('data-gift-note', text); };
    try {
      say('Unwrapping\u2026');
      const body = await fetchText(`${siteRoot(origin, basePath)}${gift.file}`);
      const html = decodeGift(body, { origin, basePath, file: gift.file });
      openGift(html, { window: doc.defaultView, origin, basePath, ...(opts.openGift || {}) });
      say(`${gift.name} is open in a new tab.`);
    } catch (err) {
      // A wrong key does not throw a network error, it produces noise — decodePayload
      // is what notices, and it says so in two distinct ways. The honest sentence names
      // the likely reason rather than the exception, because "did not decode to a page"
      // means the address is not the one the gift was made for, and "holds no payload"
      // means the file was edited or is not there at all.
      const said = String(err?.message || err);
      say(said.includes('did not decode')
        ? 'That gift was not made for this address. It opens on the kitchen\u2019s own site.'
        : said.includes('holds no payload')
          ? 'That gift is not here any more. The event ended on the 25th.'
          : `That gift could not be opened: ${said}`);
    }
  }

  function tick() {
    const view = giftView(read());
    const showing = view.state !== GIFT_HIDDEN;
    const next = showing
      ? `${view.state}\u0000${view.revealed}\u0000${view.gifts.map(g => `${g.id}:${g.open}:${g.isNew}`).join(',')}`
      : '';
    if (next !== written) {
      written = next;
      if (!showing) {
        btn.replaceChildren();
        panel.replaceChildren();
        panel.hidden = true;
        panelOpen = false;
        btn.removeAttribute('aria-label');
      } else {
        const head = giftHeading(view);
        btn.textContent = '\u{1F384}';
        btn.setAttribute('aria-label', `${head.title}. ${head.note}`);
        btn.setAttribute('aria-expanded', String(panelOpen));
        panel.replaceChildren();
        const title = doc.createElement('p');
        title.className = 'gift-tree-title';
        title.textContent = head.title;
        const note = doc.createElement('p');
        note.className = 'gift-tree-note';
        note.textContent = head.note;
        const list = doc.createElement('ul');
        list.className = 'gift-tree-list';
        for (const gift of view.gifts) {
          const li = doc.createElement('li');
          const box = doc.createElement('button');
          box.type = 'button';
          box.className = `gift-box${gift.open ? ' is-open' : ''}${gift.isNew ? ' is-new' : ''}`;
          box.dataset.gift = gift.id;
          box.disabled = !gift.open;
          const name = doc.createElement('span');
          name.className = 'gift-box-name';
          name.textContent = gift.open ? gift.name : `Day ${gift.day}`;
          const what = doc.createElement('span');
          what.className = 'gift-box-kind';
          what.textContent = gift.open ? gift.blurb : `A ${gift.kind}, still wrapped`;
          box.replaceChildren(name, what);
          if (gift.isNew) {
            const badge = doc.createElement('span');
            badge.className = 'gbadge gift-box-badge';
            badge.textContent = 'New today';
            box.append(badge);
          }
          box.addEventListener('click', () => { if (gift.open) unwrap(gift); });
          li.append(box);
          list.append(li);
        }
        panel.replaceChildren(title, note, list);
        panel.hidden = !panelOpen;
      }
    }
    host.hidden = !showing;
    if (timer !== null) { cancel(timer); timer = null; }
    timer = after(tick, TICK_GIFT_TREE);
  }

  tick();
  return { tick, stop() { if (timer !== null) { cancel(timer); timer = null; } }, unwrap };
}
