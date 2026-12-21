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
import { isBackupBuild } from './build-mode.js';
import { saveStandaloneFile, formatBytes } from './standalone.js';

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

/**
 * What the tree is doing. Four of these are dates and one is a kitchen.
 *
 * GIFT_PREVIEW is not a date at all: it is the backup kitchen, where a tester can
 * see all four gifts before their day. It is a separate state rather than a flag
 * bolted onto GIFT_OPEN because everything downstream reads differently — the
 * heading, the action word on a box, and whether the opened page is stamped — and
 * a flag that changes three sentences is a state wearing a smaller hat.
 */
export const GIFT_HIDDEN = 'hidden';
export const GIFT_WAITING = 'waiting';
export const GIFT_OPEN = 'open';
export const GIFT_CHRISTMAS = 'christmas';
export const GIFT_PREVIEW = 'preview';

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
export function giftView(now, opts = {}) {
  const preview = opts.preview === true;
  const state = preview ? GIFT_PREVIEW : giftState(now);
  const revealed = preview ? GIFTS.length : giftsRevealed(now);
  const day = now.getMonth() === DECEMBER && now.getFullYear() === GIFT_YEAR ? now.getDate() : 0;
  return {
    state,
    preview,
    revealed,
    gifts: GIFTS.map((gift, i) => ({
      ...gift,
      index: i,
      open: preview || i < revealed,
      // No preview guard here, and that is deliberate. `state` above is GIFT_PREVIEW
      // whenever this is a preview, so `state === GIFT_OPEN` already excludes it: a
      // tester never sees a "New today" badge, because nothing arrived and they are
      // merely early. An extra `!preview &&` was here until a mutation removed it and
      // every test still passed, which is what dead weight looks like from the inside.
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
  if (view.state === GIFT_PREVIEW) {
    return {
      title: '\u{1F384} Four days of gifts \u2014 tester preview',
      note: 'All four are open here because this is the backup kitchen. None of them is '
        + 'yours: they unwrap for everybody on the main kitchen, one a day from the 21st '
        + 'to the 24th of December, and every page opened from here says so across the top.'
    };
  }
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

/**
 * Whether a build made right now should carry the gift files at all.
 *
 * Deliberately not the same question as `giftState`, and the difference is the whole
 * reason this exists separately. The tree is up from the 1st of December with four
 * wrapped boxes and the first gift opens at local midnight on the 21st, so the files
 * have to be sitting on the server *before* the event begins — a reveal driven by a
 * redeploy would open day one whenever somebody happened to push, not at midnight,
 * and an advent calendar that arrives late is not an advent calendar. What this
 * answers is only whether the event is over.
 *
 * Past the 26th it says no, and `vite.config.js` deletes `dist/gifts/` on the
 * strength of it. That is the half of "on the 26th the files are deleted" that needs
 * no workflow, no cron and no human: any build made after the event simply does not
 * ship them, so the deployed site stops serving a gift the moment it is redeployed.
 */
export function giftsStillShip(now = new Date()) {
  const year = now.getFullYear();
  if (year !== GIFT_YEAR) return year < GIFT_YEAR;
  // Inside the event's year, every month before December still ships: the tree goes
  // up on the 1st and the files have to be there when it does.
  if (now.getMonth() !== DECEMBER) return true;
  return now.getDate() < GIFT_GONE_DAY;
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
 * "21st", "22nd", "23rd" — the tree's copy is full of dates and a date written
 * "21th" undoes every careful sentence around it.
 */
export function ordinal(n) {
  const d = Number(n) % 100;
  if (d >= 11 && d <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[Number(n) % 10] || 'th'}`;
}

/**
 * What a saved gift is called on the way down.
 *
 * Named for the event and the day rather than for the gift, because a file that
 * outlives the six days it was made for should still say where it came from and
 * when it arrived. The name is what a visitor sees in their downloads folder in
 * January, long after the tree has taken itself down.
 */
export function giftFilename(gift, year = GIFT_YEAR) {
  const day = String(gift?.day ?? 0).padStart(2, '0');
  return `waffle-gift-${year}-day-${day}.html`;
}

/**
 * The tree, drawn rather than typed.
 *
 * A 🎄 emoji in a rounded square is a button that happens to be festive, and it is
 * what this was: one glyph, one menu, and nothing under it. This is three tiers of
 * branches with curved hems, a trunk, a star, two garlands, six baubles and a drift
 * of snow at the base — and the four presents are real buttons sitting in that snow,
 * one per gift, wrapped until their day.
 *
 * It is SVG rather than an image because the kitchen has fourteen themes and three of
 * them are dark: every fill is a CSS custom property, so the same tree is lit for
 * cream and dimmed for midnight without a second asset. It is also why there is no
 * <img> here at all — a gift is one document that fetches nothing, and the chrome
 * around it should not start.
 *
 * viewBox is 48 by 70 and every coordinate is inside it, which a test checks by
 * reading the numbers back out rather than by trusting this sentence.
 *
 * The paint order is the drawing. Trunk first, then the tiers widest-last so each
 * narrower one overlaps the tier below it, then the drift over the trunk's foot so
 * the tree is standing in snow rather than floating above it, then the garlands and
 * baubles on top of the needles, and the star last so it sits on the apex instead of
 * behind it. Reordering any two of those is a different picture and a worse one: a
 * trunk painted after the tiers is a brown rectangle through the middle of the tree,
 * and a trunk that stops at the hem is no trunk at all.
 */
export const TREE_SVG = `<svg class="gift-tree-svg" viewBox="0 0 48 70" aria-hidden="true" focusable="false">
<rect class="gt-trunk" x="20" y="53" width="8" height="11" rx="1.6"/>
<path class="gt-tier gt-tier-3" d="M24 36 L46 56 Q24 60 2 56 Z"/>
<path class="gt-tier gt-tier-2" d="M24 23 L40 41 Q24 46.5 8 41 Z"/>
<path class="gt-tier gt-tier-1" d="M24 12.5 L34 27 Q24 31.5 14 27 Z"/>
<ellipse class="gt-snow" cx="24" cy="64.5" rx="21" ry="3.5"/>
<path class="gt-garland" d="M11 52 Q24 58.5 37 52"/>
<path class="gt-garland" d="M14.5 36.5 Q24 41.5 33.5 36.5"/>
<circle class="gt-baub gt-baub-butter" cx="12.5" cy="54.5" r="2.1"/>
<circle class="gt-baub gt-baub-berry" cx="24" cy="55" r="2.1"/>
<circle class="gt-baub gt-baub-sky" cx="35.5" cy="54.5" r="2.1"/>
<circle class="gt-baub gt-baub-peach" cx="17.5" cy="37.5" r="1.9"/>
<circle class="gt-baub gt-baub-lavender" cx="30.5" cy="37.5" r="1.9"/>
<circle class="gt-baub gt-baub-butter" cx="24" cy="23.5" r="1.7"/>
<path class="gt-star" d="M24 3 L25.29 6.72 L29.23 6.8 L26.09 9.18 L27.23 12.95 L24 10.7 L20.77 12.95 L21.91 9.18 L18.77 6.8 L22.71 6.72 Z"/>
</svg>`;

/**
 * The bar a tester sees across the top of a gift opened from the backup kitchen.
 *
 * Sticky rather than fixed, so it never covers the gift's own heading: the gifts lay
 * out as one `.gift-doc` in normal flow, and a fixed bar would sit on top of it and
 * need the body re-padded to compensate. Sticky stays in the flow, stays in view, and
 * needs nothing else to move.
 *
 * The styles are appended immediately before `</head>` so they come after the gift's
 * own inlined sheet, which is what makes them win without an `!important` anywhere.
 */
export function previewStamp(html, gift) {
  const style = '<style>'
    + '.gift-preview-stamp{position:sticky;top:0;z-index:9999;margin:0 0 14px;padding:10px 14px;'
    + 'background:#4f2f23;color:#fff8e8;border:3px solid #4f2f23;border-bottom:4px solid #ffd766;'
    + 'border-radius:0 0 14px 14px;font:800 13px/1.5 system-ui,sans-serif;text-align:center}'
    + '.gift-preview-stamp b{color:#ffd766}'
    + '</style>';
  // Which of the four this is, found rather than trusted: `gift.index` is added by
  // giftView, and a stamp that reads "day undefined of four" because somebody called
  // this with a bare GIFTS entry is worse than no stamp.
  const nth = GIFTS.findIndex(g => g.id === gift.id) + 1;
  const bar = `<div class="gift-preview-stamp" role="note"><b>Tester preview</b> &middot; ${gift.name}, `
    + `gift ${nth} of four, unwrapping the ${ordinal(gift.day)} of December ${GIFT_YEAR}. `
    + `Seen early in the backup kitchen, where nothing is claimed: the four unwrap for `
    + `everybody on the main kitchen, one a day from the 21st to the 24th, and then they `
    + `are gone on the 26th.</div>`;
  const headed = html.includes('</head>') ? html.replace('</head>', `${style}</head>`) : `${style}${html}`;
  // Inserted as the body's first child, which puts it above `.gift-doc` in the flow.
  return headed.replace(/(<body[^>]*>)/i, `$1${bar}`);
}

/**
 * How far ahead of the kitchen's own server a clock has to be before the tree stops
 * believing it. Twenty-six hours.
 *
 * The reveal is at local midnight wherever the visitor is, so the visitor's clock is
 * the authority by design and cannot be overruled by a server sitting in UTC. That is
 * safe here because the comparison is between two instants, not between two dates: a
 * visitor in Kiribati reaching midnight on the 21st and the server's clock at that
 * same moment are the same instant fourteen hours apart on a calendar and about zero
 * seconds apart on a clock. Timezone drops out of the arithmetic entirely, and what is
 * left is skew — which for an honest device is seconds.
 *
 * So the margin is not doing timezone work. It is refusing to accuse anybody over
 * something small and ordinary: a system clock that has drifted, a proxy or a service
 * worker answering with a stale `Date`, a device that has been asleep. A day and a bit
 * is far past all of those and far short of somebody who moved the date to open the
 * whole calendar at once, which is the only case this exists to catch.
 */
export const CHEAT_MARGIN_MS = 26 * 60 * 60 * 1000;

export const TICK_GIFT_TREE = 60_000;

/**
 * Puts the tree on the wall and keeps it right.
 *
 * Same contract as the countdown: `host` missing is not an error, the returned handle
 * has a `tick()` a test can drive without waiting for a timer, and the timer is a
 * self-scheduling timeout rather than an interval. There is no fast tick here, because
 * nothing in the tree counts seconds — the only moment it changes is a midnight, and a
 * minute is close enough to a midnight that no visitor sees the difference.
 *
 * What it draws is a tree and not a button: an SVG of three tiers, a star and a
 * snowdrift, with the four gifts as presents sitting in that drift. The panel is
 * still there behind it, because a present eleven pixels wide is a signal and not a
 * label — it says how many days have gone by, and the panel says what each one is.
 */
export function mountGiftTree(host, opts = {}) {
  if (!host) return null;
  const read = opts.now || (() => new Date());
  const after = opts.after || ((fn, ms) => setTimeout(fn, ms));
  const cancel = opts.cancel || (id => clearTimeout(id));
  const doc = host.ownerDocument;
  // A tester preview is the backup kitchen's, and the backup kitchen is a page
  // rather than a setting: `data-backup="1"` on <html>, reached through the door.
  // Read from the host's own document so a tree mounted anywhere agrees with the
  // page it is on, and overridable so a test can ask for either without a document.
  const preview = opts.preview ?? isBackupBuild(doc);
  const origin = opts.origin ?? (typeof location === 'undefined' ? SITE_ORIGIN : location.origin);
  const basePath = opts.basePath ?? (typeof location === 'undefined' ? '/BiteSizedUtilities/' : location.pathname.replace(/[^/]*$/, ''));

  // What the kitchen's own server thinks the date is, learned from the `Date` header
  // of a request the tree was making anyway. Null until the first fetch answers, and
  // left null forever when a test injects its own `fetchText` — which is the point:
  // no opinion is not evidence, and everything below fails open without one.
  let serverDate = null;
  /**
   * Fetches a gift, and brings back the server's own opinion of the date with it.
   *
   * An injected `fetchText` may answer with either a plain string — the contract it
   * has always had, and what every caller that does not care about the clock uses —
   * or with `{ text, date }`. The second shape is the only way to drive the clock
   * check without a network, and it is why the check is testable at all: a rule that
   * can only be exercised against a live server is a rule nobody exercises.
   */
  const fetchBody = opts.fetchText || (async url => {
    const res = await fetch(url);
    return { text: await res.text(), date: res?.headers?.get?.('date') || null };
  });
  const takeDate = stamp => {
    if (!stamp) return;
    const said = new Date(stamp);
    if (!Number.isNaN(said.getTime())) serverDate = said;
  };

  let timer = null;
  let written = null;
  let panelOpen = false;

  host.replaceChildren();
  const stand = doc.createElement('div');
  stand.className = 'gift-tree-stand';
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'gift-tree-btn';
  const presents = doc.createElement('div');
  presents.className = 'gift-tree-presents';
  const panel = doc.createElement('div');
  panel.className = 'gift-tree-panel';
  panel.hidden = true;
  stand.replaceChildren(btn, presents);
  host.replaceChildren(stand, panel);

  btn.addEventListener('click', () => {
    panelOpen = !panelOpen;
    panel.hidden = !panelOpen;
    btn.setAttribute('aria-expanded', String(panelOpen));
  });

  /** Says something on the host, where the stylesheet turns it into a line of copy. */
  const say = text => { host.setAttribute('data-gift-note', text); };

  /**
   * A box that is not openable still answers.
   *
   * It used to be `disabled`, which is correct for a control that does nothing and
   * wrong for one that should say no: a disabled button cannot be focused, cannot be
   * clicked and cannot explain itself, so pressing a wrapped gift did nothing at all
   * and the visitor was left guessing whether it was broken or early. `aria-disabled`
   * keeps it out of the "you can use this" set for a screen reader while leaving it
   * able to answer, and the answer is the guilt the event is built on — one gift a
   * day is the present, and the tree says so rather than just refusing.
   */
  function refuse(gift) {
    say(`Day ${gift.day} is still wrapped. It arrives at midnight wherever you are, `
      + `and pressing it harder does not make midnight come sooner.`);
  }

  /**
   * Fetches one gift, checks the clock, decodes it, and hands back either the page or
   * the sentence that explains why there is not one.
   *
   * One path rather than two, because opening a gift and saving a gift have to agree
   * about what arrived: the same fetch, the same clock check, the same decode and the
   * same three refusals. Two copies of that logic would drift, and the failure would be
   * a gift that opens and refuses to save for a reason the visitor was never told.
   */
  async function arrive(gift, now, { busy }) {
    try {
      say(busy);
      const got = await fetchBody(`${siteRoot(origin, basePath)}${gift.file}`);
      const body = typeof got === 'string' ? got : got?.text;
      takeDate(typeof got === 'string' ? null : got?.date);
      // The clock check runs after the fetch because the fetch is where the server's
      // opinion comes from, and before the decode because a visitor who moved the date
      // should not get the page at all — the guilt is worth nothing if the gift arrives
      // with it. It compares instants, so a timezone is never mistaken for a lie, and
      // it only fires for a gift the server agrees has not arrived yet: somebody whose
      // clock is a day fast but who presses a box that is genuinely open gets their
      // gift and no lecture. A tester preview is exempt — seeing it early is the whole
      // privilege, and it is stamped rather than refused.
      if (!preview && serverDate && now - serverDate > CHEAT_MARGIN_MS
        && gift.index >= giftsRevealed(serverDate)) {
        say(`Day ${gift.day} has not arrived. The kitchen asked its own server what day it is `
          + `and the server said the ${ordinal(serverDate.getDate())} of December; your clock says `
          + `the ${ordinal(now.getDate())}. One gift a day is the entire present \u2014 turn the date `
          + `back and what has really arrived is under the tree, waiting for you.`);
        return { ok: false, said: 'not yet' };
      }
      const html = decodeGift(body, { origin, basePath, file: gift.file });
      return { ok: true, html };
    } catch (err) {
      // A wrong key does not throw a network error, it produces noise — decodePayload
      // is what notices, and it says so in two distinct ways. The honest sentence names
      // the likely reason rather than the exception, because "did not decode to a page"
      // means the address is not the one the gift was made for, and "holds no payload"
      // means the file was edited or is not there at all.
      const said = String(err?.message || err);
      say(said.includes('did not decode')
        ? 'That gift was not made for this address. Taken from anywhere but the kitchen\u2019s own '
          + 'site it decodes to noise, and it was always going to: what ships here is a door, not a lock.'
        : said.includes('holds no payload')
          ? 'That gift is not here any more. The event ended on the 25th, and the files went with it.'
          : `That gift could not be opened: ${said}`);
      return { ok: false, said };
    }
  }

  /** Opens one gift, or says why it could not. Never leaves the visitor with silence. */
  async function unwrap(gift) {
    const now = read();
    const got = await arrive(gift, now, {
      busy: preview ? `Fetching ${gift.name} to preview\u2026` : 'Unwrapping\u2026'
    });
    if (!got.ok) return;
    const html = preview ? previewStamp(got.html, gift) : got.html;
    openGift(html, { window: doc.defaultView, origin, basePath, ...(opts.openGift || {}) });
    say(preview
      ? `${gift.name} is open in a new tab, stamped as a preview. It is not yours yet.`
      : `${gift.name} is open in a new tab.`);
  }

  /**
   * Saves one gift as the HTML file it is.
   *
   * The scrambling was never meant to make a gift impossible to keep — it makes a copy
   * taken from the *repository* useless, so that the site is where the event happens.
   * What the site itself hands over is a plain, complete page: the same bytes that just
   * opened in a tab, written to a file with the day on it. After the 26th the site stops
   * serving them and a visitor who saved one still has it, which is the point of letting
   * them.
   *
   * Never available in the backup kitchen. What is there is a preview — stamped across
   * the top as one, with the day it unwraps written on it and "nothing is claimed" in the
   * same sentence — and a preview that could be saved would be a gift handed out early to
   * the one kitchen that was only ever supposed to look. So the button is not drawn, and
   * this refuses if it is called anyway: one gate in the markup and one in the code,
   * because a gate only in the markup is a gate one console command away.
   */
  async function keep(gift, button) {
    if (preview) {
      say('This kitchen is previewing the gifts, and a preview is not yours to keep. '
        + 'They save from the main kitchen, one a day, from the 21st.');
      return;
    }
    const now = read();
    if (!gift?.open) { refuse(gift); return; }
    const was = button
      ? { label: button.textContent, disabled: button.getAttribute('aria-disabled') }
      : null;
    if (button) { button.textContent = '\u2026'; button.setAttribute('aria-disabled', 'true'); }
    const got = await arrive(gift, now, { busy: `Gathering ${gift.name} into one file\u2026` });
    if (button && was) {
      button.textContent = was.label;
      button.setAttribute('aria-disabled', was.disabled ?? 'false');
    }
    if (!got.ok) return;
    const bytes = new TextEncoder().encode(got.html).length;
    const save = opts.saveFile || (build => saveStandaloneFile(build, { doc }));
    const saved = save({
      ok: true,
      html: got.html,
      filename: giftFilename(gift),
      bytes,
      sizeLabel: formatBytes(bytes)
    });
    say(saved?.ok
      ? `${gift.name} is saved as ${saved.filename} \u2014 ${saved.sizeLabel ?? formatBytes(bytes)} of plain HTML. `
        + 'It opens on its own, with no kitchen and no network, and it stays yours after the 26th.'
      : saved?.note || `That gift could not be saved: ${got.said}`);
  }

  /** One present in the snow, and one row in the panel, from the same gift. */
  function present(gift, view) {
    const el = doc.createElement('button');
    el.type = 'button';
    el.className = `gift-present${gift.open ? ' is-open' : ''}${gift.isNew ? ' is-new' : ''}`;
    el.dataset.gift = gift.id;
    el.dataset.day = String(gift.day);
    el.setAttribute('aria-disabled', String(!gift.open));
    el.setAttribute('aria-label', gift.open
      ? `${gift.name}, the ${ordinal(gift.day)} of December. ${view.preview ? 'Preview it' : 'Open it'}.`
      : `A gift, still wrapped. It arrives the ${ordinal(gift.day)} of December.`);
    el.title = gift.open
      ? `${gift.name} \u2014 day ${gift.day}`
      : `Day ${gift.day} \u2014 still wrapped`;
    el.addEventListener('click', () => { if (gift.open) unwrap(gift); else refuse(gift); });
    return el;
  }

  function tick() {
    const view = giftView(read(), { preview });
    const showing = view.state !== GIFT_HIDDEN;
    const next = showing
      ? `${view.state}\u0000${view.revealed}\u0000${view.gifts.map(g => `${g.id}:${g.open}:${g.isNew}`).join(',')}`
      : '';
    if (next !== written) {
      written = next;
      host.classList.toggle('is-preview', view.preview);
      if (!showing) {
        btn.replaceChildren();
        btn.removeAttribute('aria-label');
        btn.removeAttribute('aria-expanded');
        presents.replaceChildren();
        panel.replaceChildren();
        panel.hidden = true;
        panelOpen = false;
      } else {
        const head = giftHeading(view);
        btn.innerHTML = TREE_SVG;
        btn.setAttribute('aria-label', `${head.title}. ${head.note}`);
        btn.setAttribute('aria-expanded', String(panelOpen));
        presents.replaceChildren(...view.gifts.map(g => present(g, view)));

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
          box.setAttribute('aria-disabled', String(!gift.open));
          const name = doc.createElement('span');
          name.className = 'gift-box-name';
          name.textContent = gift.open ? gift.name : `Day ${gift.day}`;
          const what = doc.createElement('span');
          what.className = 'gift-box-kind';
          what.textContent = gift.open
            ? `${gift.blurb} ${view.preview ? '\u2014 preview only, nothing is claimed.' : ''}`
            : `A ${gift.kind}, still wrapped`;
          box.replaceChildren(name, what);
          if (gift.isNew) {
            const badge = doc.createElement('span');
            badge.className = 'gbadge gift-box-badge';
            badge.textContent = 'New today';
            box.append(badge);
          }
          box.addEventListener('click', () => { if (gift.open) unwrap(gift); else refuse(gift); });
          li.append(box);
          // Saved from here, and only from here: a gift that is still wrapped has nothing
          // to save, and a preview is not the visitor's to keep. Not drawn at all rather
          // than drawn and refused, because a button that is always there and never works
          // teaches people that buttons here do not work.
          if (gift.open && !preview) {
            const save = doc.createElement('button');
            save.type = 'button';
            save.className = 'gift-save';
            save.dataset.giftSave = gift.id;
            save.textContent = 'Save the HTML';
            save.title = `Download ${gift.name} as one HTML file that opens with no kitchen and no network`;
            save.setAttribute('aria-label',
              `Save ${gift.name}, the ${ordinal(gift.day)} of December, as one HTML file.`);
            save.addEventListener('click', () => { keep(gift, save); });
            li.append(save);
          }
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
  return {
    tick,
    stop() { if (timer !== null) { cancel(timer); timer = null; } },
    unwrap,
    keep,
    preview
  };
}
