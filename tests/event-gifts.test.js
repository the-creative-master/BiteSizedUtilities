/**
 * Four days of gifts: which day it is, what the tree shows, what the ciphertext in
 * the repository does and does not give away, and what each gift actually contains.
 *
 * The date arrives as an argument everywhere in here, so an event that happens once
 * is testable in any month — including the four midnights that matter and are easiest
 * to get wrong: the last second of the 20th, the first of the 21st, the last of the
 * 25th and the first of the 26th. No real timer is started, because `node --test`
 * waits for one that is not cleared and a hung suite tells nobody anything.
 *
 * The gift documents are decoded from the committed ciphertext and then asserted on,
 * rather than asserted on as source text: the plaintext is not in the repository, so
 * there is no source to read, and a rule that is only checked against something a
 * build step could stop producing is not a rule.
 */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import {
  DECEMBER, GIFT_YEAR, GIFT_FIRST_DAY, GIFT_LAST_DAY, GIFT_CHRISTMAS_DAY, GIFT_GONE_DAY,
  GIFT_HIDDEN, GIFT_WAITING, GIFT_OPEN, GIFT_CHRISTMAS, GIFT_PREVIEW,
  GIFTS, SITE_ORIGIN, TICK_GIFT_TREE, CHEAT_MARGIN_MS, TREE_SVG,
  giftState, giftsRevealed, giftView, giftHeading, ordinal,
  giftKey, giftHeader, encodeGift, decodeGift, siteRoot, openGift, previewStamp, mountGiftTree,
  giftsStillShip, giftFilename
} from '../event-gifts.js';
import { resolveTools, resolveCupboards, allTools } from '../catalog.js';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="app"></div></body></html>', { url: 'https://example.invalid/' });
const { window } = dom;
for (const [name, value] of [['window', window], ['document', window.document], ['localStorage', window.localStorage]]) {
  Object.defineProperty(globalThis, name, { value, configurable: true });
}

/** A date in the visitor's own local time, the way the kitchen builds every date. */
const at = (y, m, d, hh = 0, mm = 0, ss = 0) => new Date(y, m, d, hh, mm, ss, 0);
const dec = (d, ...rest) => at(GIFT_YEAR, DECEMBER, d, ...rest);

/** An injected clock and an injected timer, so a tick is something a test decides. */
function rig(start) {
  let now = start;
  let cancelled = 0;
  const pending = [];
  const delays = [];
  return {
    now: () => now,
    set: date => { now = date; },
    delays,
    get cancelled() { return cancelled; },
    // Closed over rather than written as methods: the module takes these off the
    // object it is handed, and a method that reads `this` stops knowing what it is
    // the moment somebody writes `const after = opts.after`.
    after: (fn, ms) => { const id = { fn, ms }; pending.push(id); delays.push(ms); return id; },
    cancel: id => { const i = pending.indexOf(id); if (i > -1) pending.splice(i, 1); cancelled++; },
    fire: () => {
      const next = pending.shift();
      assert.ok(next, 'there is a timer waiting to fire');
      next.fn();
    },
    waiting: () => pending.length
  };
}

/** A host built the way app.js writes it into the corner. */
function makeHost() {
  const host = window.document.createElement('div');
  host.className = 'gift-tree';
  host.id = 'gift-tree';
  host.setAttribute('data-no-i18n', '');
  host.hidden = true;
  window.document.querySelector('#app').append(host);
  return host;
}

const btnOf = host => host.querySelector('.gift-tree-btn');
const svgOf = host => host.querySelector('.gift-tree-svg');
const presentsOf = host => [...host.querySelectorAll('.gift-present')];
const presentOf = (host, id) => host.querySelector(`.gift-present[data-gift="${id}"]`);
/**
 * Whether each box is wrapped.
 *
 * Read off `aria-disabled` and not off `disabled`, and the difference is the point of
 * the change: a wrapped box used to be `disabled`, which is right for a control that
 * does nothing and wrong for one that should say no. A disabled button cannot be
 * focused, cannot be clicked and cannot explain itself, so pressing a wrapped gift did
 * nothing at all. The polarity is the same — true means wrapped — so every assertion
 * below reads as it did.
 */
const wrappedOf = host => boxesOf(host).map(b => b.getAttribute('aria-disabled') === 'true');
const presentsWrappedOf = host => presentsOf(host).map(b => b.getAttribute('aria-disabled') === 'true');
const panelOf = host => host.querySelector('.gift-tree-panel');
const boxesOf = host => [...host.querySelectorAll('.gift-box')];
const boxOf = (host, id) => host.querySelector(`.gift-box[data-gift="${id}"]`);
const nameOf = box => box.querySelector('.gift-box-name')?.textContent ?? null;
const kindOf = box => box.querySelector('.gift-box-kind')?.textContent ?? null;
const badgeOf = box => box.querySelector('.gift-box-badge')?.textContent ?? null;
const titleOf = host => host.querySelector('.gift-tree-title')?.textContent ?? null;
const noteOf = host => host.querySelector('.gift-tree-note')?.textContent ?? null;
const saidOf = host => host.getAttribute('data-gift-note');

/** Mount with everything injected: the clock, the timer, the network and the tab. */
function mount(start, opts = {}) {
  const host = opts.host ?? makeHost();
  const clock = rig(start);
  const fetched = [];
  const opened = [];
  const revoked = [];
  /** The Blobs handed to createObjectURL, so a test can read what actually opened. */
  const blobs = [];
  const tree = mountGiftTree(host, {
    now: clock.now,
    after: clock.after,
    cancel: clock.cancel,
    origin: opts.origin ?? SITE_ORIGIN,
    basePath: opts.basePath ?? '/BiteSizedUtilities/',
    fetchText: async url => {
      fetched.push(url);
      const file = url.split('/').pop();
      const onDisk = path.resolve('public/gifts', file);
      if (opts.missing || !fs.existsSync(onDisk)) {
        const err = new Error(`${file} holds no payload`);
        throw err;
      }
      const text = fs.readFileSync(onDisk, 'utf8');
      // The string shape is the old contract and every test that does not care about
      // the clock still uses it; the object shape is how a test says what the kitchen's
      // own server thought the date was, which is the only way to reach the check.
      return opts.serverDate === undefined ? text : { text, date: opts.serverDate };
    },
    openGift: {
      createObjectURL: blob => { blobs.push(blob); return `blob:stub/${blobs.length - 1}`; },
      open: url => { opened.push(url); return { closed: false }; },
      revokeObjectURL: url => revoked.push(url),
      after: (fn) => { revoked.pending = fn; return 1; },
      revokeAfter: 1
    },
    ...opts.extra
  });
  return { host, clock, tree, fetched, opened, revoked, blobs };
}

/** The four committed gifts, decoded. Read once: they are a third of a megabyte. */
/*
 * Whether the four ciphertexts are still in the repository.
 *
 * They are deleted on the 26th of December, by design and by a scheduled workflow,
 * and this suite has to survive that: `.github/workflows/pages.yml` runs `npm test`
 * before it builds, so a test demanding a file the event has already deleted would
 * fail every deploy from the 26th onwards. That is the worst shape this could take —
 * the release is real and the site stops shipping.
 *
 * So the tests that read the ciphertext skip, with the reason recorded, and the ones
 * that do not — the dates, the key, the markup, the tree, the refusals — keep running
 * against the module that is still in the bundle. A skip is not a pass: it shows up in
 * the count and it says why.
 */
const GIFTS_SHIPPED = GIFTS.every(g => fs.existsSync(path.resolve('public/gifts', path.basename(g.file))));
const CIPHER = GIFTS_SHIPPED
  ? Object.fromEntries(GIFTS.map(g => [g.id, fs.readFileSync(path.resolve('public/gifts', path.basename(g.file)), 'utf8')]))
  : {};
const PLAIN = GIFTS_SHIPPED
  ? Object.fromEntries(GIFTS.map(g => [g.id, decodeGift(CIPHER[g.id], { origin: SITE_ORIGIN, basePath: '/' })]))
  : {};

/**
 * Skips a test that needs the committed ciphertext, once the event has deleted it.
 *
 * Returns whether it skipped, and the caller has to stop itself: `t.skip()` marks the
 * test skipped and then lets the body carry on, so a guard that does not return
 * produces a test reported as both skipped and failed. That is worse than either on
 * its own — the skipped count looks right and the suite is still red.
 */
function needsGifts(t) {
  if (GIFTS_SHIPPED) return false;
  t.skip('the four days of gifts were deleted after the event ended, so there is no ciphertext to read');
  return true;
}

afterEach(() => {
  window.document.querySelector('#app').replaceChildren();
  window.localStorage.clear();
});

/* ------------------------------- the calendar ------------------------------- */

test('it runs for five days in one December, and does not exist in any other month', () => {
  const cases = [
    [at(GIFT_YEAR, 0, 1), GIFT_HIDDEN, 'the 1st of January'],
    [at(GIFT_YEAR, 6, 4), GIFT_HIDDEN, 'the 4th of July'],
    [at(GIFT_YEAR, DECEMBER - 1, 30, 23, 59, 59), GIFT_HIDDEN, 'the last second of November'],
    [dec(1), GIFT_WAITING, 'the 1st of December, before anything is wrapped'],
    [dec(GIFT_FIRST_DAY - 1, 23, 59, 59), GIFT_WAITING, 'the last second before the first gift'],
    [dec(GIFT_FIRST_DAY), GIFT_OPEN, 'the first second of the event'],
    [dec(GIFT_LAST_DAY, 23, 59, 59), GIFT_OPEN, 'the last second of the fourth day'],
    [dec(GIFT_CHRISTMAS_DAY), GIFT_CHRISTMAS, 'Christmas morning'],
    [dec(GIFT_CHRISTMAS_DAY, 23, 59, 59), GIFT_CHRISTMAS, 'and all of Christmas Day'],
    [dec(GIFT_GONE_DAY), GIFT_HIDDEN, 'the morning the files are deleted'],
    [dec(31, 23, 59, 59), GIFT_HIDDEN, 'the last second of the year']
  ];
  for (const [date, want, when] of cases) {
    assert.equal(giftState(date), want, when);
  }
});

test('it is written down as one December, so it cannot promise gifts it will not have', () => {
  // A rule that repeated every year would be a claim about four gifts that only
  // exist once. In any other December there is no tree at all.
  for (const year of [GIFT_YEAR - 1, GIFT_YEAR + 1, GIFT_YEAR + 4]) {
    for (const day of [1, GIFT_FIRST_DAY, 23, GIFT_CHRISTMAS_DAY, GIFT_GONE_DAY]) {
      assert.equal(giftState(at(year, DECEMBER, day)), GIFT_HIDDEN, `${year}-${day}`);
    }
  }
  assert.equal(giftState(dec(GIFT_CHRISTMAS_DAY)), GIFT_CHRISTMAS, 'and it does happen in its own year');
});

test('the 26th is hidden rather than over-and-empty, the same decision the countdown makes', () => {
  // The files are deleted on the 26th. A tree that renders four boxes opening onto
  // nothing is worse than no tree, and a card that shows in a month it has nothing
  // to say is the failure both modules were written to avoid.
  assert.equal(giftState(dec(GIFT_GONE_DAY)), GIFT_HIDDEN);
  assert.notEqual(giftState(dec(GIFT_GONE_DAY)), GIFT_CHRISTMAS, 'it is not still Christmas');
  assert.equal(giftsRevealed(dec(GIFT_GONE_DAY)), 0, 'and nothing is offered');
  assert.equal(giftState(dec(GIFT_CHRISTMAS_DAY)), GIFT_CHRISTMAS, 'the day before, all four are open');
});

test('one gift is unwrapped per day, and never more than there are', () => {
  const want = [
    [dec(GIFT_FIRST_DAY - 1), 0], [dec(GIFT_FIRST_DAY), 1], [dec(22), 2],
    [dec(23), 3], [dec(GIFT_LAST_DAY), 4], [dec(GIFT_CHRISTMAS_DAY), 4],
    [dec(GIFT_GONE_DAY), 0], [dec(1), 0]
  ];
  for (const [date, n] of want) {
    assert.equal(giftsRevealed(date), n, date.toDateString());
  }
  assert.equal(GIFTS.length, 4, 'there are four days of gifts');
  assert.equal(giftsRevealed(dec(GIFT_CHRISTMAS_DAY)), GIFTS.length, 'and Christmas opens the last of them');
});

test('the four gifts are the four that were asked for, on the days they were asked for', () => {
  const want = [
    ['train-track', GIFT_FIRST_DAY, 'fidget', 'Train Track', 'day-1.txt'],
    ['snowy-calc-1900-rightside', 22, 'calculator', 'Snowy Calc 1900', 'day-2.txt'],
    ['snowthrow', 23, 'game', 'Snowthrow', 'day-3.txt'],
    ['snow-physics', GIFT_LAST_DAY, 'science toy', 'Snow Physics', 'day-4.txt']
  ];
  assert.deepEqual(GIFTS.map(g => [g.id, g.day, g.kind, g.name, path.basename(g.file)]), want);
  assert.deepEqual(GIFTS.map(g => g.day), [21, 22, 23, 24], 'one a day, in order, with no gaps');
});

test('the tree lists them in day order and marks exactly one as new, only while gifts are arriving', () => {
  for (const day of [GIFT_FIRST_DAY, 22, 23, GIFT_LAST_DAY]) {
    const view = giftView(dec(day));
    assert.deepEqual(view.gifts.map(g => g.day), [21, 22, 23, 24], 'never reordered');
    assert.deepEqual(view.gifts.map(g => g.isNew), [21, 22, 23, 24].map(d => d === day),
      `only the ${day}th is new on the ${day}th`);
    assert.deepEqual(view.gifts.map(g => g.open), [21, 22, 23, 24].map(d => d <= day),
      `everything up to the ${day}th is open on the ${day}th`);
  }
  const xmas = giftView(dec(GIFT_CHRISTMAS_DAY));
  assert.deepEqual(xmas.gifts.map(g => g.open), [true, true, true, true], 'all four on Christmas Day');
  assert.deepEqual(xmas.gifts.map(g => g.isNew), [false, false, false, false],
    'and nothing is new, because nothing arrived');
});

test('a box cannot be drawn openable before its day, which is the one thing an advent calendar is for', () => {
  // Asserted across every day of the month rather than on a chosen one, so the
  // two flags cannot drift apart at a date nobody thought to test.
  for (let day = 1; day <= 31; day++) {
    const view = giftView(dec(day));
    for (const gift of view.gifts) {
      if (gift.open) assert.ok(gift.day <= day, `day ${day}: ${gift.name} is open early`);
      if (gift.isNew) {
        assert.ok(gift.open, `day ${day}: ${gift.name} is new but not open`);
        assert.equal(gift.day, day, `day ${day}: ${gift.name} is new on the wrong day`);
      }
    }
    assert.equal(view.gifts.filter(g => g.open).length, view.revealed, `day ${day}: the flags and the count disagree`);
  }
});

test('the heading counts down in days, and says plainly when there is one left', () => {
  for (const [day, left] of [[GIFT_FIRST_DAY, 3], [22, 2]]) {
    const head = giftHeading(giftView(dec(day)));
    assert.ok(head.note.startsWith(`${left} more`), `the ${day}th says ${left} more, not: ${head.note}`);
    assert.match(head.note, /one a day/, 'and how they arrive');
    assert.match(head.note, /26th/, 'and when they go');
  }
  const penultimate = giftHeading(giftView(dec(23)));
  assert.match(penultimate.note, /^One more tomorrow/, 'the 23rd is the last day with one to come');
  assert.match(penultimate.note, /all open/, 'and it says what happens next');
  const last = giftHeading(giftView(dec(GIFT_LAST_DAY)));
  assert.match(last.note, /^That is all four/, 'the 24th has nothing left to count down');
  assert.ok(!/\b0 more\b/.test(last.note), 'a countdown that reached zero says so in words, not in digits');
  assert.match(last.note, /go away on the 26th/, 'and still says when the files go');
  for (const day of [GIFT_FIRST_DAY, 22, 23, GIFT_LAST_DAY]) {
    assert.match(giftHeading(giftView(dec(day))).title, /Four days of gifts/, `the ${day}th keeps the title`);
  }
  const xmas = giftHeading(giftView(dec(GIFT_CHRISTMAS_DAY)));
  assert.match(xmas.title, /Merry Christmas/);
  assert.match(xmas.note, /go away tomorrow/, 'Christmas Day is not the last day of the files');
  const before = giftHeading(giftView(dec(10)));
  assert.match(before.note, /21st of December/, 'and before it starts, it says when it starts');
  assert.match(before.note, /midnight wherever you are/, 'in the visitor\u2019s own time zone');
});

/* --------------------------------- the key ---------------------------------- */

test('the key is derived from the address, is stable, and is not the address', () => {
  const key = giftKey(SITE_ORIGIN);
  assert.match(key, /^[0-9a-f]{32}$/, 'thirty-two hex characters');
  assert.equal(giftKey(SITE_ORIGIN), key, 'the same origin gives the same key');
  assert.notEqual(key, SITE_ORIGIN, 'and the key is not something in the address bar');
  assert.ok(!SITE_ORIGIN.includes(key.slice(0, 8)), 'nor does the address contain the key');
  assert.equal(giftKey(`${SITE_ORIGIN}/`), key, 'a trailing slash is not a different site');
  assert.equal(giftKey(`${SITE_ORIGIN}///`), key, 'nor three of them');
});

test('one character of the address changes the whole key, not one position of it', () => {
  const a = giftKey('https://the-creative-master.github.io');
  const near = [
    'https://the-creative-masteR.github.io',
    'https://the-creative-master.github.io.evil.example',
    'http://the-creative-master.github.io',
    'https://the-creative-master.gitlab.io',
    'https://the-creative-master.github.i',
    'https://the-creative-master.github.io/'
      .replace(/\/$/, '')
      .replace('github', 'GitHub')
  ];
  for (const origin of near) {
    const b = giftKey(origin);
    assert.notEqual(a, b, `${origin} must not share the canonical key`);
    const same = [...a].filter((c, i) => c === b[i]).length;
    assert.ok(same < a.length, `${origin} shares all ${a.length} positions`);
  }
});

test('a gift round-trips, and {{SITE}} is filled at decode time because a blob has no path', () => {
  const page = '<html lang="en"><body><a href="{{SITE}}">kitchen</a><img src="{{SITE}}x.png"></body></html>';
  const cipher = encodeGift(page, SITE_ORIGIN, 'gifts/day-9.txt');
  const back = decodeGift(cipher, { origin: SITE_ORIGIN, basePath: '/BiteSizedUtilities/' });
  assert.equal(back, '<html lang="en"><body><a href="https://the-creative-master.github.io/BiteSizedUtilities/">kitchen</a>' +
    '<img src="https://the-creative-master.github.io/BiteSizedUtilities/x.png"></body></html>');
  assert.ok(!back.includes('{{SITE}}'), 'nothing is left unfilled');
  assert.equal(siteRoot('https://example.test', '/'), 'https://example.test/', 'and the root is composed once');
  assert.equal(siteRoot('https://example.test/', 'base'), 'https://example.test/base/', 'with or without slashes on either side');
});

test('a wrong address refuses, and the refusal names the gift rather than the backup door', () => {
  const page = '<html lang="en"><body>a gift</body></html>';
  const cipher = encodeGift(page, SITE_ORIGIN, 'gifts/day-1.txt');
  assert.throws(() => decodeGift(cipher, { origin: 'http://localhost:5173', basePath: '/', file: 'gifts/day-1.txt' }),
    /gifts\/day-1\.txt did not decode to a page/,
    'a wrong key produces noise, and decodePayload is what notices');
  assert.throws(() => decodeGift('nothing here at all', { origin: SITE_ORIGIN, basePath: '/', file: 'gifts/day-2.txt' }),
    /gifts\/day-2\.txt holds no payload/, 'and an edited or empty file is a different failure');
  // The door's own error still names the door: the label is a parameter with the
  // door as its default, not a change to what the door says.
  assert.throws(() => decodeGift(cipher, { origin: 'http://localhost:5173', basePath: '/' }),
    /that gift did not decode/, 'and an unnamed gift still does not blame the dotfile');
});

test('the header above the ciphertext describes the file it is in, not the door', () => {
  const head = giftHeader('gifts/day-3.txt');
  assert.match(head, /^day-3\.txt\n=========\n/, 'it starts with the filename it is wearing');
  assert.match(head, /Build artifact/, 'and reads like generated output');
  assert.match(head, /while the event runs, and not after/, 'and admits it is temporary');
  assert.ok(!head.includes('.nojekyll'), 'it does not describe the backup door\u2019s dotfile');
  const wrapped = encodeGift('<html lang="en"><body>x</body></html>', SITE_ORIGIN, 'gifts/day-1.txt');
  assert.ok(wrapped.startsWith('day-1.txt\n========='), 'and it is what actually ships');
});

/* ------------------------- the files in the repository ------------------------ */

test('all four gifts are committed, and every one of them decodes for the site', t => {
  if (needsGifts(t)) return;
  for (const gift of GIFTS) {
    const p = path.resolve('public/gifts', path.basename(gift.file));
    assert.ok(fs.existsSync(p), `${gift.file} is in the repository`);
    const html = PLAIN[gift.id];
    assert.match(html, /^<!doctype html>/i, `${gift.name} is a document`);
    assert.match(html, /<html lang="en"/, `${gift.name} says what language it is in`);
    assert.ok(html.length > 20000, `${gift.name} is a whole page, ${html.length} bytes`);
  }
});

test('what is committed is ciphertext: the repository holds nothing readable', t => {
  if (needsGifts(t)) return;
  for (const gift of GIFTS) {
    const body = CIPHER[gift.id];
    assert.ok(!body.includes('<html'), `${gift.file} does not contain a document`);
    assert.ok(!body.includes(gift.name), `${gift.file} does not contain the gift's name`);
    assert.ok(!body.includes('<script'), `${gift.file} does not contain a script tag`);
    assert.ok(!body.includes('canvas'), `${gift.file} does not contain the word canvas`);
    assert.match(body, /^day-\d\.txt\n=+\n/, `${gift.file} opens with prose about itself`);
    assert.match(body, /var _0x[0-9a-f]+=\["[A-Za-z0-9+/=]{1,88}"\];/, 'and the payload is disguised variables');
    assert.ok(body.split('\n').every(l => l.length <= 200), 'chunked, so no line is a megabyte');
  }
});

test('the committed ciphertext refuses every address that is not the site', t => {
  if (needsGifts(t)) return;
  const elsewhere = [
    'http://localhost:5173', 'http://localhost:4173', 'http://127.0.0.1:4173',
    'https://raw.githubusercontent.com', 'file://', 'null',
    'https://somebody-elses-mirror.github.io', 'https://the-creative-master.github.io.attacker.example'
  ];
  for (const gift of GIFTS) {
    for (const origin of elsewhere) {
      assert.throws(() => decodeGift(CIPHER[gift.id], { origin, basePath: '/', file: gift.file }),
        /did not decode to a page/, `${gift.file} opened from ${origin}`);
    }
  }
});

test('every custom property a gift uses is defined inside that same gift', t => {
  if (needsGifts(t)) return;
  // An undefined custom property is the one CSS failure that looks like a success:
  // `border: var(--nope)` is invalid at computed-value time, so the declaration is
  // dropped, nothing is logged, and the border simply is not there. A gift that
  // shipped this way would render as a page with no outlines and no console error,
  // and the builder's vet() could not see it either — vet() refuses what reaches
  // out, and this reaches nowhere. So it is checked here, per gift, against the
  // bytes that are actually decoded rather than against gift.css on disk.
  for (const [id, html] of Object.entries(PLAIN)) {
    const defined = new Set([...html.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map(m => m[1]));
    assert.ok(defined.size > 10, `${id} carries its own palette (${defined.size} properties)`);
    const used = new Set([...html.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)].map(m => m[1]));
    const missing = [...used].filter(name => !defined.has(name)).sort();
    assert.deepEqual(missing, [], `${id} defines every property it uses`);
  }
  // And the two that matter most are present in all four, with the kitchen's own
  // values: a gift that quietly re-tuned the palette would look fine and be wrong.
  for (const [id, html] of Object.entries(PLAIN)) {
    for (const [name, value] of [['--outline', '3.5px solid #4f2f23'], ['--outline-thin', '3px solid #4f2f23'],
      ['--ink', '#4f2f23'], ['--cream', '#fff8e8']]) {
      assert.ok(html.includes(`${name}: ${value};`), `${id} defines ${name} as the kitchen does`);
    }
  }
});

test('the plaintext is not in the repository either, which is the whole point of the ciphertext', () => {
  const tracked = fs.readFileSync('.gitignore', 'utf8');
  assert.match(tracked, /^gift-src\/$/m, 'the source directory is ignored');
  assert.match(tracked, /kept out of the repository on purpose/, 'and .gitignore says why, where it will be read');
  assert.match(tracked, /would hand over the very\n# thing the ciphertext exists to withhold/, 'at the length of the reason, not in a clause');
  const listed = execFileSync('git', ['ls-files'], { cwd: path.resolve('.'), encoding: 'utf8' }).split('\n');
  assert.ok(!listed.some(f => f.startsWith('gift-src/')), 'git tracks nothing under gift-src/');
  // Exactly the shipped ciphertexts are tracked — all four while the event
  // runs, none once it has been swept ("Delete the four days of gifts").
  // Hardcoding the four here meant the sweep itself turned this test red.
  const shippedGifts = GIFTS_SHIPPED ? GIFTS.map(g => `public/${g.file}`).sort() : [];
  assert.deepEqual(listed.filter(f => f.startsWith('public/gifts/')).sort(),
    shippedGifts, 'and it tracks exactly the ciphertext files that are shipped');
});

test('a gift is one document with nothing fetched into it', t => {
  if (needsGifts(t)) return;
  for (const gift of GIFTS) {
    const html = PLAIN[gift.id];
    const external = [...html.matchAll(/(?:<script|<link)\b[^>]*\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)]
      .map(m => m[1])
      .filter(u => !u.startsWith('data:'));
    assert.deepEqual(external, [], `${gift.name} loads nothing from anywhere`);
    assert.ok(!/@import/.test(html), `${gift.name} imports no stylesheet`);
    const urls = [...html.matchAll(/url\(\s*["']?([^)"']+)/g)].map(m => m[1]);
    assert.ok(urls.every(u => u.startsWith('data:')), `${gift.name} has no url() that is not inlined: ${urls.join(',')}`);
    assert.ok(!/<select\b/i.test(html), `${gift.name} uses no <select>, like the rest of the kitchen`);
    assert.ok(!/type\s*=\s*["']range["']/i.test(html), `${gift.name} uses no range input either`);
    assert.match(html, /name="viewport"/, `${gift.name} is meant for a phone`);
    assert.match(html, /prefers-reduced-motion/, `${gift.name} has a reduced-motion branch`);
    assert.match(html, /Open Font License/, `${gift.name} carries the font's license notice`);
    assert.ok(!html.includes('{{'), `${gift.name} has no placeholder left in it`);
  }
});

test('the typeface travels as bytes, because a blob URL cannot ask the site for one', t => {
  if (needsGifts(t)) return;
  for (const gift of GIFTS) {
    assert.match(PLAIN[gift.id], /@font-face \{[^}]*src: url\(data:font\/woff2;base64,[A-Za-z0-9+/=]{2000,}/,
      `${gift.name} carries Fredoka inside itself`);
  }
  // One face, not the kitchen's two: the display face is what makes a gift look
  // like the kitchen's, and a body face costs 43 KB in each of four files to look
  // almost exactly like the system's own.
  const onDisk = fs.readFileSync('public/fonts/fredoka-latin-700-normal.woff2');
  const b64 = onDisk.toString('base64');
  assert.ok(PLAIN['train-track'].includes(b64), 'and it is the same bytes the kitchen ships');
  assert.ok(!PLAIN['train-track'].includes(fs.readFileSync('public/fonts/nunito-latin-700-normal.woff2').toString('base64')),
    'Nunito is not inlined, so the body stack really is the system\u2019s');
});

/* ------------------------- the gifts are not utilities ------------------------ */

test('no gift is a row in a cupboard, so the catalogue is the same before, during and after', t => {
  if (needsGifts(t)) return;
  // "You cannot get these anywhere else" is honoured by there being no cupboard,
  // no search result and no catalogue row that leads to one — not by the bytes
  // being unobtainable, which nothing on a static site can promise.
  assert.equal(resolveTools(false).length, 151, 'the public kitchen still has 151 utilities');
  assert.equal(resolveTools(true).length, 151, 'and so does the backup kitchen');
  assert.equal(resolveCupboards(false).length, 10, 'ten cupboards, unchanged');
  const ids = new Set(allTools.map(t => t.id));
  for (const gift of GIFTS) {
    assert.ok(!ids.has(gift.id), `${gift.id} is not a utility`);
  }
  const names = new Set(allTools.map(t => t.name));
  for (const gift of GIFTS) {
    assert.ok(!names.has(gift.name), `${gift.name} is not in the catalogue under its own name either`);
  }
});

/* ------------------------- day 2: the lifted calculator ------------------------ */

const MATH_SRC = fs.readFileSync('tools-math-numbers.js', 'utf8');

/**
 * The habit the page would draw at a temperature and a supersaturation, read out of
 * the decoded gift rather than out of a copy of its table.
 *
 * The band table, the −15 °C refinement and the shape names all live inside the
 * gift's own script, so the honest way to ask what it does is to run that script.
 * It is a pure lookup over two module-level constants, so it can be lifted and
 * called without a document anywhere near it.
 */
function habitShape(html, temp, sigma) {
  const from = html.indexOf('  const BANDS = [');
  const to = html.indexOf('  const svg = document.getElementById');
  assert.ok(from > -1 && to > from, 'the diagram is delimited, so it can be run on its own');
  const table = html.slice(from, to);
  const run = new Function(`${table}\nreturn habitOf(${temp}, ${sigma});`);
  return run().shape;
}

/** The same brace-matching lift the build uses, so this compares like for like. */
function liftFrom(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start > -1, `tools-math-numbers.js still has function ${name}`);
  let i = source.indexOf('(', start);
  let parens = 0;
  for (; i < source.length; i++) {
    if (source[i] === '(') parens++;
    else if (source[i] === ')') { parens--; if (parens === 0) { i++; break; } }
  }
  const open = source.indexOf('{', i);
  let depth = 0, inStr = null, inLine = false, inBlock = false;
  for (let k = open; k < source.length; k++) {
    const c = source[k], n = source[k + 1];
    if (inLine) { if (c === '\n') inLine = false; continue; }
    if (inBlock) { if (c === '*' && n === '/') { inBlock = false; k++; } continue; }
    if (inStr) { if (c === '\\') { k++; continue; } if (c === inStr) inStr = null; continue; }
    if (c === '/' && n === '/') { inLine = true; k++; continue; }
    if (c === '/' && n === '*') { inBlock = true; k++; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return source.slice(start, k + 1); }
  }
  throw new Error(`${name} has unbalanced braces`);
}

test('day 2 carries the cupboard calculator\u2019s engine, byte for byte', t => {
  if (needsGifts(t)) return;
  const html = PLAIN['snowy-calc-1900-rightside'];
  for (const name of ['numberText', 'integerCheck', 'evalExpression']) {
    const lifted = liftFrom(MATH_SRC, name);
    assert.ok(lifted.length > 100, `${name} was actually found, ${lifted.length} bytes`);
    assert.ok(html.includes(lifted), `${name} is in the gift verbatim — a gift calculator that rounds differently from the cupboard calculator is a different calculator wearing the same badge`);
  }
  assert.ok(html.includes('const PI = Math.PI;'), 'and the constant the engine reads travels too');
  assert.match(html, /Lifted verbatim from tools-math-numbers\.js/, 'and the gift says where it came from');
});

test('the lifted engine computes the same answers as the cupboard\u2019s', async t => {
  if (needsGifts(t)) return;
  const html = PLAIN['snowy-calc-1900-rightside'];
  const from = html.indexOf('// Lifted verbatim from tools-math-numbers.js');
  const to = html.indexOf('/* =================== end of the lifted engine');
  assert.ok(from > -1 && to > from, 'the lifted block is delimited, so it can be run on its own');
  const giftEngine = new Function(`${html.slice(from, to)}\nreturn { evalExpression, numberText };`)();
  const cases = [
    ['(12 + 8) * 3 / 2', '30'], ['2^10', '1024'], ['5!', '120'], ['sqrt(16)', '4'],
    ['10 % 3', '1'], ['max(3,9)', '9'], ['1e3 + 1', '1001'], ['0.1 + 0.2', '0.3'],
    ['2^3^2', '512'], ['abs(-4)', '4'], ['floor(2.9)', '2'], ['round(2.5)', '3'],
    ['-7 + 3', '-4'], ['log(1000)', '3'], ['cbrt(27)', '3']
  ];
  for (const [expr, want] of cases) {
    assert.equal(giftEngine.numberText(giftEngine.evalExpression(expr, {})), want, expr);
  }
  // 11 significant figures, because numberText says toPrecision(11) and a gift
  // that showed 3.14159265359 would be showing twelve.
  assert.equal(giftEngine.numberText(giftEngine.evalExpression('pi', {})), '3.1415926536', 'pi');
  assert.equal(giftEngine.numberText(giftEngine.evalExpression('sin(30)', { degrees: true })), '0.5', 'sin(30) in degrees');
  assert.equal(giftEngine.numberText(giftEngine.evalExpression('asin(0.5)', { degrees: true })), '30', 'and back');
  const fails = [['1/0', /Cannot divide by zero/], ['$', /Unexpected character/], ['', /Enter an expression/],
    ['x'.repeat(501), /too long/], ['('.repeat(90) + '1' + ')'.repeat(90), /too deep/],
    ['171!', /whole number/], ['min(1)', /needs 2 arg/], ['sqrt', /Use sqrt/]];
  for (const [expr, re] of fails) {
    assert.throws(() => giftEngine.evalExpression(expr, {}), re, `the gift refuses ${JSON.stringify(expr.slice(0, 12))} the same way`);
  }
});

test('day 2 is the 1900 chassis key for key, with the keypad moved to the right', t => {
  if (needsGifts(t)) return;
  const html = PLAIN['snowy-calc-1900-rightside'];
  const chassis = MATH_SRC.match(/id: '1900',[\s\S]*?keys: \[([\s\S]*?)\n {4}\]/);
  assert.ok(chassis, 'the cupboard still has a 1900 chassis to compare against');
  const want = [...chassis[1].matchAll(/\['([^']*)'/g)].map(m => m[1]);
  const got = [...html.match(/const KEYS = \[([\s\S]*?)\n {2}\];/)[1].matchAll(/\['([^']*)'/g)].map(m => m[1]);
  assert.deepEqual(got, want, 'the twenty-four keys, in the 1900\u2019s own order');
  assert.equal(got.length, 24);
  const cols = Number(html.match(/\.calc-keys \{[^}]*grid-template-columns: repeat\((\d+)/)[1]);
  assert.equal(cols, 6, 'six columns, which is what makes it a 1900');
  // The whole reason the gift exists, as CSS: two columns, face first, keys second.
  const shell = html.match(/\.calc-shell \{[^}]*grid-template-columns: ([^;]+);/)[1];
  assert.match(shell, /^minmax\(0, 1fr\) minmax\(0, 1\.25fr\)$/, 'the keypad column is the second one');
  assert.ok(html.indexOf('class="calc-face"') < html.indexOf('class="calc-keys"'),
    'and the face comes first in the document, so the keys are on the right and not merely after');
  assert.ok(!/grid-template-columns: minmax\(0, 1fr\);\s*\}/.test(html.match(/@media \(max-width: 720px\)[\s\S]*?\.calc-shell \{[^}]*\}/)?.[0] ?? ''),
    'it stays two columns on a narrow screen: a calculator that stacks is a different calculator');
  assert.match(html, /Snowy Calc 1900<\/span>/, 'and the model plate says so');
});

/* ------------------------- day 3: the fetched game ------------------------ */

test('day 3 is a frame round a game that was fetched, not a game that was written', t => {
  if (needsGifts(t)) return;
  const html = PLAIN.snowthrow;
  const frames = [...html.matchAll(/<iframe\b[^>]*src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(frames, ['https://the-creative-master.github.io/games/cabinet/snowthrow.html'],
    'one frame, pointing at the cabinet by absolute URL, because a blob page has no path to resolve against');
  // And it is filled at decode time rather than baked in at wrap time, which is
  // the whole reason the placeholder exists: the same ciphertext, decoded for a
  // site living under a different path, points somewhere else.
  const elsewhere = decodeGift(CIPHER.snowthrow, { origin: SITE_ORIGIN, basePath: '/kitchen/' });
  assert.deepEqual([...elsewhere.matchAll(/<iframe\b[^>]*src="([^"]+)"/g)].map(m => m[1]),
    ['https://the-creative-master.github.io/kitchen/games/cabinet/snowthrow.html'],
    'so it is {{SITE}} in the ciphertext and a URL in the page');
  assert.ok(fs.existsSync('games/cabinet/snowthrow.html'), 'and the cabinet file is really there');
  assert.ok(fs.existsSync('games/cabinet/snowthrow.LICENSE'), 'with its license beside it');
  const catalog = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8'));
  const row = catalog.find(g => g.id === 'snowthrow');
  assert.ok(row, 'snowthrow is a row in the games catalogue');
  assert.equal(row.entrypoint, 'games/cabinet/snowthrow.html', 'and the gift points at the same file the row does');
  assert.ok(row.tags.includes('Christmas'), 'it is tagged as a Christmas game');
});

test('day 3 names where the game came from, who made it, and what was taken out', t => {
  if (needsGifts(t)) return;
  const html = PLAIN.snowthrow;
  assert.match(html, /github\.com\/LaurenceScotford\/snowthrow/, 'the repository it was fetched from');
  assert.match(html, /MIT · Copyright \(c\) 2020 Laurence Scotford/, 'the license and the copyright holder');
  assert.match(html, /Impact\.js/, 'the engine, which is inside the game\u2019s own bytes');
  assert.match(html, /clay\.io/, 'the leaderboard loader that was removed');
  assert.match(html, /new Clay\.Leaderboard\(\{ id: 0000 \}\)/, 'and the call site that was left alone');
  assert.match(html, /1,075,415 bytes/, 'the size of the file it is framing');
  // Every one of those is a claim about the bytes in the cabinet, so it is checked
  // against them rather than left as prose.
  const game = fs.readFileSync('games/cabinet/snowthrow.html', 'utf8');
  assert.equal(fs.statSync('games/cabinet/snowthrow.html').size, 1075415, 'the size is the real one');
  assert.ok(game.includes('new Clay.Leaderboard({ id: 0000 })'), 'the call site is quoted exactly');
  assert.equal((game.match(/data:image\/png;base64,/g) || []).length, 28, 'twenty-eight pictures, as claimed');
  assert.equal((game.match(/ig\.module\("impact/g) || []).length, 14, 'fourteen Impact modules, as claimed');
  assert.match(fs.readFileSync('games/cabinet/snowthrow.LICENSE', 'utf8'), /Copyright \(c\) 2020 Laurence Scotford/);
});

test('day 3 lists the twelve lives in the carol\u2019s own order, and they are the game\u2019s own entities', t => {
  if (needsGifts(t)) return;
  const html = PLAIN.snowthrow;
  const carol = [...html.matchAll(/<li>(\d+) · (\w+)<\/li>/g)].map(m => [Number(m[1]), m[2]]);
  assert.equal(carol.length, 12, 'twelve days, twelve lives');
  assert.deepEqual(carol.map(c => c[0]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'numbered in order');
  assert.deepEqual(carol.map(c => c[1]),
    ['partridge', 'doves', 'hen', 'bird', 'ring', 'goose', 'swan', 'maid', 'lady', 'lord', 'piper', 'drummer'],
    'the carol\u2019s own sequence: hens third, calling birds fourth, gold rings fifth');
  const game = fs.readFileSync('games/cabinet/snowthrow.html', 'utf8');
  const lives = [...game.matchAll(/(Entity\w+) = EntityLivesAnim\.extend/g)].map(m => m[1]);
  assert.equal(lives.length, 12, 'the game really has twelve entities extending livesAnim');
  for (const [, name] of carol) {
    assert.ok(game.includes(`ig.module("game.entities.${name}")`), `${name} is one of the game's own entities`);
  }
});

test('day 3 says the game is not the gift, because the game stays after the gift goes', t => {
  if (needsGifts(t)) return;
  assert.match(PLAIN.snowthrow, /Snowthrow lives in the arcade cabinet all year/,
    'it does not claim the game as the present');
  const catalog = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8'));
  assert.equal(catalog.length, 75, 'and the cabinet really does hold it, as game 74 of the 75 in there');
  for (const other of ['train-track', 'snowy-calc-1900-rightside', 'snow-physics']) {
    assert.ok(!/<iframe/.test(PLAIN[other]), `${other} frames nothing`);
  }
});

/* ------------------------- day 4: the physics ------------------------ */

test('day 4 quotes published figures, and computes the ones it shows', t => {
  if (needsGifts(t)) return;
  const html = PLAIN['snow-physics'];
  // The equation and every constant in it, as printed on the page.
  assert.match(html, /4 g D ρ<sub>s<\/sub>/, 'the terminal-velocity equation');
  assert.match(html, /3 C<sub>D<\/sub> ρ<sub>a<\/sub>/, 'with the drag and air terms where they belong');
  assert.match(html, /0\.017 \/ D/, 'the dry density relation');
  assert.match(html, /0\.0724 \/ D/, 'and the wet one');
  assert.match(html, /C<sub>D<\/sub> ≈ <em>1\.3<\/em>/, 'the drag coefficient for dry snow');
  assert.match(html, /12 March 1936/, 'the date Nakaya grew the first artificial snow');
  assert.match(html, /80<\/b> in 1966/, 'Magono and Lee\u2019s eighty classes');
  assert.match(html, /3–4 micrometres per second/, 'the dendrite tip growth rate');
  assert.match(html, /0\.045 W\/m·K/, 'the conductivity of dry snow at 100 kg/m³');
  assert.match(html, /143 → 68 kg\/m³/, 'and the Hedström–Pomeroy density against temperature');
  assert.match(html, /0\.4–1\.5 m\/s/, 'the Locatelli and Hobbs measured band');
  assert.match(html, /multiples of 60°/, 'the one angle rule that never breaks');
  assert.ok((html.match(/<li>/g) || []).length >= 11, 'with the sources listed, not merely thanked');
});

test('day 4 has four bands, each one a range the sources actually give', t => {
  if (needsGifts(t)) return;
  const html = PLAIN['snow-physics'];
  const bands = [...html.matchAll(/\{ lo: (-?\d+), hi: (-?\d+),/g)].map(m => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(bands, [[-3, 0], [-10, -3], [-22, -10], [-60, -22]],
    '0 to −3, −3 to −10, −10 to −22 and below −22, touching and not overlapping');
  // An earlier draft split the middle band at −8 to give the hollow columns near
  // −7 °C a band of their own. No source draws a line there, so the split was a
  // boundary the page had invented and then presented as a measurement.
  assert.ok(!bands.some(b => b[0] === -8 || b[1] === -8), 'and none of them is the invented −8 °C line');
  for (let t = -45; t <= 0; t++) {
    const hits = bands.filter(([lo, hi]) => t > lo && t <= hi);
    assert.equal(hits.length, 1, `${t} °C falls in exactly one band`);
  }
});

test('day 4 draws a different picture for each habit, because a branch count is not a shape', t => {
  if (needsGifts(t)) return;
  const html = PLAIN['snow-physics'];
  // Checked as reachability over the whole grid rather than as a string in the
  // source, because the fernlike form is not in any cell of the table: it is what
  // the top of the −10…−22 band becomes right at −15 °C, so a drawing that only
  // ever reads the cells would never reach it and a source grep would not notice.
  const grid = new Set();
  for (const t of [-2, -5, -7, -10, -15, -22, -30, -40]) {
    for (const s of [0, 1, 2]) grid.add(habitShape(html, t, s));
  }
  for (const shape of ['plate', 'sectored', 'column', 'hollow', 'needle', 'dendrite', 'fern', 'rosette']) {
    assert.ok(grid.has(shape), `${shape} is reachable from some temperature and some supersaturation`);
    assert.match(html, new RegExp(`case '${shape}':`), `and case '${shape}' draws it`);
  }
  assert.ok(grid.size >= 8, `${grid.size} distinct pictures across ${8 * 3} cells`);
  // A bullet rosette and a sector plate are both "six things round a centre" and
  // nothing alike; drawing both from a branch count made them come out identical.
  assert.match(html, /case 'rosette':[\s\S]{0,900}i < 8/, 'the rosette is eight tapered columns round a centre, not six arms in a plane');
  assert.match(html, /case 'column':[\s\S]{0,700}rect/, 'a column is a prism seen edge on');
  assert.match(html, /case 'hollow':[\s\S]{0,900}conical voids/, 'and a hollow one shows the voids that make it hollow');
  assert.match(html, /One picture per habit, not one picture per amount of branching/, 'and the file says why');
});

test('day 4\u2019s mass readout uses the right factor for the unit it prints', t => {
  if (needsGifts(t)) return;
  const html = PLAIN['snow-physics'];
  const fn = html.match(/function fmtMass\(kg\) \{([\s\S]*?)\n {2}\}/)[1];
  // 1 kg = 1e9 µg = 1e6 mg = 1e3 g. Two of these three were once wrong by a
  // thousand and the readout looked perfectly plausible while it was.
  assert.match(fn, /kg < 1e-6\) return `\$\{\(kg \* 1e9\)\.toFixed\(1\)\} \\u00b5g`/, 'kilograms to micrograms is ×1e9');
  assert.match(fn, /kg < 1e-3\) return `\$\{\(kg \* 1e6\)\.toFixed\(2\)\} mg`/, 'and to milligrams is ×1e6');
  assert.match(fn, /return `\$\{\(kg \* 1e3\)\.toFixed\(2\)\} g`/, 'and to grams is ×1e3');
  // And then run it, because three regexes agreeing about a formatter is still
  // three regexes: a factor that is right in the source and wrong in the call is
  // the bug this test exists for.
  const fmtMass = new Function(`function fmtMass(kg) {${fn.replace(/\\u00b5/g, '\u00b5')}}\nreturn fmtMass;`)();
  assert.equal(fmtMass(8.90e-8), '89.0 \u00b5g', 'a 1 mm crystal, hand-checked as 8.90e-8 kg');
  assert.equal(fmtMass(2.23e-6), '2.23 mg', 'a 5 mm flake, hand-checked as 2.23e-6 kg');
  assert.equal(fmtMass(9.95e-6), '9.95 mg', 'and a 10 mm one');
  assert.equal(fmtMass(1.5e-3), '1.50 g', 'a gram, if it ever got that heavy');
  // Mass must rise with size. It did not, while two of those factors were wrong —
  // and the check has to be on the kilograms, because sorting the formatted
  // strings sorts '11.13 mg' before '2.40 mg' and the assertion passes for the
  // reason it was written to catch.
  const bySize = [1, 2, 3, 5, 7, 10].map(mm => (mm / 1000) ** 3 * (Math.PI / 6) * 170);
  assert.deepEqual(bySize, [...bySize].sort((a, b) => a - b), 'heavier at every size');
  const shown = bySize.map(fmtMass);
  // Hand-computed: (D/1000)³ · π/6 · 170 kg/m³ is 8.90e-8 kg at 1 mm and 7.12e-7
  // at 2 mm, both under the microgram threshold, and 2.40e-6 at 3 mm, which is
  // over it — so the step happens between 2 and 3 mm and not where it looks tidy.
  assert.deepEqual(shown, ['89.0 \u00b5g', '712.1 \u00b5g', '2.40 mg', '11.13 mg', '30.53 mg', '89.01 mg'],
    'and the unit steps up exactly once, where the kilogram value crosses 1e-6');
});

/* -------------------------------- the tree -------------------------------- */

test('a missing host is not an error, it is a card that is not on this page', () => {
  assert.equal(mountGiftTree(null), null);
  assert.equal(mountGiftTree(undefined), null);
});

test('before the event the tree is up with four wrapped boxes, and after it there is no tree', () => {
  for (const date of [dec(1), dec(10), dec(20, 23, 59, 59)]) {
    const { host } = mount(date);
    assert.equal(host.hidden, false, `${date.toDateString()}: the tree is already up`);
    assert.deepEqual(wrappedOf(host), [true, true, true, true], 'with nothing openable');
    assert.deepEqual(boxesOf(host).map(nameOf), ['Day 21', 'Day 22', 'Day 23', 'Day 24'], 'and nothing named');
    assert.deepEqual(boxesOf(host).map(badgeOf), [null, null, null, null], 'and nothing new');
    assert.match(noteOf(host), /21st of December/, `saying when the first arrives on ${date.toDateString()}`);
  }
});

test('outside the event the host is hidden and says nothing', () => {
  for (const date of [dec(26), dec(31), at(GIFT_YEAR, 6, 4), at(GIFT_YEAR, DECEMBER - 1, 30), at(GIFT_YEAR + 1, DECEMBER, 23)]) {
    const { host, clock } = mount(date);
    assert.equal(host.hidden, true, `${date.toDateString()}: hidden`);
    assert.equal(btnOf(host).textContent, '', 'and the button carries no tree');
    assert.equal(panelOf(host).childElementCount, 0, 'the panel is empty');
    assert.equal(panelOf(host).hidden, true, 'and closed');
    assert.equal(btnOf(host).getAttribute('aria-label'), null, 'with no label, so a screen reader skips it');
    assert.equal(clock.waiting(), 1, 'one timer, self-scheduling');
    assert.deepEqual(clock.delays, [TICK_GIFT_TREE], 'and it is a minute, because nothing here counts seconds');
  }
});

test('on the first day one box is open, three are wrapped, and only the open one is named', () => {
  const { host } = mount(dec(GIFT_FIRST_DAY));
  assert.equal(host.hidden, false, 'the tree is on the wall');
  assert.equal(btnOf(host).textContent.trim(), '', 'and it is a drawn tree, not a glyph in a box');
  assert.ok(svgOf(host), 'there is an SVG in the corner');
  const boxes = boxesOf(host);
  assert.equal(boxes.length, 4);
  assert.deepEqual(wrappedOf(host), [false, true, true, true], 'only day one can be opened');
  assert.equal(nameOf(boxes[0]), 'Train Track', 'the open box is named');
  assert.match(kindOf(boxes[0]), /little train/, 'and described');
  for (const [i, day] of [[1, 22], [2, 23], [3, 24]]) {
    assert.equal(nameOf(boxes[i]), `Day ${day}`, 'a wrapped box shows its day');
    assert.match(kindOf(boxes[i]), /still wrapped/, 'and what it is, roughly');
    assert.ok(!kindOf(boxes[i]).includes('Snowthrow'), 'but never which game');
    assert.ok(!kindOf(boxes[i]).includes('SNOWY'), 'nor which calculator');
    assert.ok(!kindOf(boxes[i]).includes('Snow Physics'), 'nor which toy');
  }
  assert.equal(badgeOf(boxes[0]), 'New today', 'the one that arrived is marked');
  assert.deepEqual(boxes.slice(1).map(badgeOf), [null, null, null], 'and nothing else is');
  assert.match(titleOf(host), /Four days of gifts/);
  assert.match(noteOf(host), /3 more, one a day/);
});

test('each day opens the next box and moves the badge, without a remount', () => {
  const { host, clock } = mount(dec(GIFT_FIRST_DAY));
  const days = [
    [22, ['Train Track', 'Snowy Calc 1900', 'Day 23', 'Day 24'], 1],
    [23, ['Train Track', 'Snowy Calc 1900', 'Snowthrow', 'Day 24'], 2],
    [24, ['Train Track', 'Snowy Calc 1900', 'Snowthrow', 'Snow Physics'], 3]
  ];
  for (const [day, names, badgeIndex] of days) {
    clock.set(dec(day, 0, 0, 1));
    clock.fire();
    assert.equal(host.hidden, false, `the ${day}th`);
    assert.deepEqual(boxesOf(host).map(nameOf), names, `the ${day}th opens the right box`);
    assert.deepEqual(wrappedOf(host), names.map((n, i) => i > badgeIndex),
      `and only the opened ones can be pressed`);
    assert.deepEqual(boxesOf(host).map(badgeOf).filter(Boolean), ['New today'], 'one badge, one arrival');
    assert.equal(badgeOf(boxesOf(host)[badgeIndex]), 'New today', `on the box that arrived on the ${day}th`);
  }
  clock.set(dec(GIFT_CHRISTMAS_DAY));
  clock.fire();
  assert.match(titleOf(host), /Merry Christmas/, 'Christmas Day says so');
  assert.deepEqual(wrappedOf(host), [false, false, false, false], 'all four open');
  assert.deepEqual(boxesOf(host).map(badgeOf), [null, null, null, null], 'and nothing is new');
  clock.set(dec(GIFT_GONE_DAY));
  clock.fire();
  assert.equal(host.hidden, true, 'the 26th takes the tree down');
  assert.equal(panelOf(host).childElementCount, 0, 'with nothing left in it');
});

test('a tick that changes nothing writes nothing, so the card cannot flicker', () => {
  const { host, clock } = mount(dec(22, 12));
  const before = panelOf(host).innerHTML;
  const btnBefore = btnOf(host).getAttribute('aria-label');
  for (let i = 0; i < 5; i++) { clock.set(dec(22, 12, i)); clock.fire(); }
  assert.equal(panelOf(host).innerHTML, before, 'five ticks in the same day redraw nothing');
  assert.equal(btnOf(host).getAttribute('aria-label'), btnBefore, 'not even the label');
  clock.set(dec(23));
  clock.fire();
  assert.notEqual(panelOf(host).innerHTML, before, 'and the next day does redraw');
});

test('the button opens the panel and closes it, and says which it is doing', () => {
  const { host } = mount(dec(23));
  const btn = btnOf(host), panel = panelOf(host);
  assert.equal(panel.hidden, true, 'closed to start with');
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  btn.click();
  assert.equal(panel.hidden, false, 'one click opens it');
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.match(btn.getAttribute('aria-label'), /Four days of gifts/, 'and the label carries the heading, not just an emoji');
  btn.click();
  assert.equal(panel.hidden, true, 'and the next closes it');
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
});

test('an open panel survives a redraw, and a closed one stays closed', () => {
  const { host, clock } = mount(dec(22));
  btnOf(host).click();
  assert.equal(panelOf(host).hidden, false);
  clock.set(dec(22, 6));
  clock.fire();
  assert.equal(panelOf(host).hidden, false, 'a tick in the same day leaves it open');
  clock.set(dec(23));
  clock.fire();
  assert.equal(panelOf(host).hidden, false, 'and so does the day turning over');
  btnOf(host).click();
  clock.set(dec(23, 9));
  clock.fire();
  assert.equal(panelOf(host).hidden, true, 'a panel the visitor closed stays closed');
});

test('opening a gift fetches the ciphertext from the site, decodes it and opens a tab', async t => {
  // Opens a gift, so it needs the ciphertext even though it never names it.
  if (needsGifts(t)) return;
  const { host, fetched, opened } = mount(dec(23));
  btnOf(host).click();
  boxOf(host, 'snowthrow').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(fetched, ['https://the-creative-master.github.io/BiteSizedUtilities/gifts/day-3.txt'],
    'it asks the site for the file, by absolute URL, because the page will be a blob');
  assert.equal(opened.length, 1, 'and opens one tab');
  assert.match(opened[0], /^blob:stub\//, 'from a blob URL, not a data URL: a gift is a document with scripts in it');
  assert.match(saidOf(host), /Snowthrow is open in a new tab/, 'and says so');
});

test('a wrapped box answers when pressed, and the answer is the reason, not a shrug', async () => {
  // Nothing can be opened early — that is unchanged, and it is asserted below by the
  // fetch never happening. What changed is that the box is no longer `disabled`,
  // because a disabled control cannot be focused, cannot be clicked and cannot say
  // anything, and "nothing happens" is the least useful answer an advent calendar
  // can give. It is `aria-disabled`, which keeps it out of the set a screen reader
  // calls usable and leaves it able to explain itself.
  const { host, fetched, opened } = mount(dec(GIFT_FIRST_DAY));
  btnOf(host).click();
  for (const id of ['snowy-calc-1900-rightside', 'snowthrow', 'snow-physics']) {
    const wrapped = boxOf(host, id);
    assert.equal(wrapped.getAttribute('aria-disabled'), 'true', `${id} is wrapped`);
    assert.equal(wrapped.disabled, false, `${id} is still focusable, which is why it can answer`);
    wrapped.click();
    await new Promise(r => setTimeout(r, 0));
    const day = { 'snowy-calc-1900-rightside': 22, snowthrow: 23, 'snow-physics': 24 }[id];
    assert.match(saidOf(host), new RegExp(`Day ${day} is still wrapped`), `${id} says which day it is`);
    assert.match(saidOf(host), /midnight wherever you are/, 'and when it arrives');
    assert.match(saidOf(host), /pressing it harder does not make midnight come sooner/,
      'and that hurrying it is not a thing that works');
  }
  assert.deepEqual(fetched, [], 'and pressing a wrapped box fetches nothing at all');
  assert.deepEqual(opened, [], 'and opens nothing');

  // The same refusal from the presents under the tree, which is where a visitor is
  // more likely to press: they are the boxes you can see without opening the panel.
  // The note is cleared first, and that clearing is the whole test: without it the
  // line above is still on the host from the panel box, and this assertion passes
  // whether or not the present said anything at all. A mutation that deleted the
  // present's refusal handler survived until the stale note was taken away.
  host.removeAttribute('data-gift-note');
  presentOf(host, 'snow-physics').click();
  await new Promise(r => setTimeout(r, 0));
  assert.match(saidOf(host), /Day 24 is still wrapped/, 'a present answers the same way');
  assert.match(saidOf(host), /pressing it harder/, 'with the same sentence, not a shorter one');
  assert.deepEqual(fetched, [], 'and still fetches nothing');

  // And the panel box, whose note was also stale by then.
  host.removeAttribute('data-gift-note');
  boxOf(host, 'snowthrow').click();
  await new Promise(r => setTimeout(r, 0));
  assert.match(saidOf(host), /Day 23 is still wrapped/, 'a panel box answers for itself too');
});

test('a gift wrapped for another address is refused in a sentence a visitor can act on', async t => {
  // Opens a gift, so it needs the ciphertext even though it never names it.
  if (needsGifts(t)) return;
  // The tree is mounted for an origin the ciphertext was not made for, which is
  // what a clone of the repository served from a laptop looks like.
  const { host } = mount(dec(23), { origin: 'http://localhost:5173' });
  btnOf(host).click();
  boxOf(host, 'snowthrow').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.match(saidOf(host), /not made for this address/, 'it names the likely reason');
  assert.ok(!saidOf(host).includes('did not decode'), 'rather than repeating the exception');
  assert.match(saidOf(host), /kitchen\u2019s own site/, 'and where the gift does work');
});

test('a gift that is not there any more says the event ended, not that something broke', async () => {
  const { host } = mount(dec(23), { missing: true });
  btnOf(host).click();
  boxOf(host, 'snowthrow').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.match(saidOf(host), /not here any more/, 'the file being gone is a known state');
  assert.match(saidOf(host), /ended on the 25th/, 'and it says when');
});

test('a fetch that fails for an ordinary reason says what failed', async () => {
  const host = makeHost();
  const clock = rig(dec(22));
  mountGiftTree(host, {
    now: clock.now, after: clock.after, cancel: clock.cancel,
    origin: SITE_ORIGIN, basePath: '/',
    fetchText: async () => { throw new Error('network unreachable'); }
  });
  btnOf(host).click();
  boxOf(host, 'train-track').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.match(saidOf(host), /could not be opened: network unreachable/,
    'neither of the two known failures, so it says the message');
});

test('the blob is revoked later rather than at once, because the tab has not read it yet', () => {
  const revoked = [];
  let scheduled = null;
  const { url } = openGift('<html><body>x</body></html>', {
    window,
    createObjectURL: () => 'blob:x',
    open: u => ({ u }),
    revokeObjectURL: u => revoked.push(u),
    after: fn => { scheduled = fn; return 1; },
    revokeAfter: 4242
  });
  assert.equal(url, 'blob:x');
  assert.deepEqual(revoked, [], 'not revoked yet: revoking early is a blank page with no explanation');
  assert.ok(scheduled, 'but a revocation is scheduled');
  scheduled();
  assert.deepEqual(revoked, ['blob:x'], 'and it happens when it is called');
});

test('openGift refuses to guess at a window, because a gift with nowhere to go is silence', () => {
  assert.throws(() => openGift('<html><body>x</body></html>', {}), /needs a window to open in/);
});

test('stop() cancels the timer, so a tree cannot keep ticking after its page is gone', () => {
  const { tree, clock } = mount(dec(22));
  assert.equal(clock.waiting(), 1);
  tree.stop();
  assert.equal(clock.waiting(), 0, 'nothing left pending');
  assert.equal(clock.cancelled, 1);
  tree.stop();
  assert.equal(clock.cancelled, 1, 'and stopping twice does not cancel something that is not there');
});

test('the tree is furniture on the page, mounted in the corner like the rest of it', () => {
  const src = fs.readFileSync('app.js', 'utf8');
  assert.match(src, /^import \{ mountGiftTree \} from '\.\/event-gifts\.js';$/m, 'imported with the corner furniture');
  assert.match(src, /<div class="gift-tree" id="gift-tree" data-no-i18n hidden><\/div>/,
    'a host in the corner, hidden until it has something to say, and not translated');
  assert.match(src, /function startGiftTree\(\) \{\n {2}if \(STANDALONE_TOOL\) return;\n/,
    'guarded the same way the snowfall is, because a standalone tool has no corner');
  assert.match(src, /mountGiftTree\(\$\('#gift-tree'\)\);/, 'and mounted from that guard');
  assert.match(src, /^if \(!STANDALONE_TOOL\) \{ try \{ startGiftTree\(\); \} catch \{\} \}$/m,
    'started with the other corner furniture, where a failure cannot take the kitchen with it');
  const corner = src.indexOf('class="waffle-corner"');
  assert.ok(corner > -1 && src.indexOf('id="gift-tree"', corner) > corner,
    'and the host really is inside the corner');
  assert.ok(src.indexOf('id="gift-tree"') < src.indexOf('id="waffle-speech"'),
    'above Sir Waffle himself, so the tree is not hidden behind him');
});

test('the tree is styled for the corner it hangs in, including the three dark kitchens', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /^\.gift-tree \{$/m);
  assert.match(css, /\.gift-tree-btn \{[\s\S]{0,400}pointer-events: auto/,
    'the corner is pointer-events:none, so anything pressable has to opt back in');
  assert.match(css, /\.gift-tree-panel \{[\s\S]{0,600}pointer-events: auto/, 'including the panel');
  assert.match(css, /\.gift-tree-panel \{[\s\S]{0,600}bottom: calc\(100% \+ 9px\)/,
    'anchored above the button, because the corner is at the bottom of the screen');
  assert.match(css, /\.gift-box\[aria-disabled="true"\] \{/, 'a wrapped box looks wrapped');
  assert.ok(!/\.gift-box:disabled/.test(css),
    'and nothing styles the disabled attribute any more, because no box carries it');
  assert.match(css, /\.gift-box\.is-open \{/, 'and an open one looks open');
  assert.match(css, /\.gift-tree\[data-gift-note\]::after \{\n {2}content: attr\(data-gift-note\);/,
    'the note is an attribute, so a redraw cannot lose it mid-sentence');
  // The three dark kitchens are darker than the greens, so the tree re-declares
  // its own palette there rather than leaning on a heavier shadow: a near-black
  // needle on a near-black page is a silhouette, and a silhouette is not a tree.
  for (const theme of ['midnight', 'espresso', 'sesame']) {
    const block = css.slice(css.indexOf(`html[data-kitchen-theme="${theme}"] .gift-tree {`));
    assert.ok(block.length > 0, `${theme} re-declares the tree's palette`);
    for (const prop of ['--gt-needle-1', '--gt-needle-2', '--gt-needle-3', '--gt-snow']) {
      assert.match(block.slice(0, block.indexOf('}')), new RegExp(`${prop}:`),
        `${theme} lightens ${prop}, which is the part that would disappear into the page`);
    }
    assert.match(css, new RegExp(`html\\[data-kitchen-theme="${theme}"\\] \\.gift-tree-panel`),
      `and ${theme} still deepens the panel's shadow, which sits on a cream card`);
  }

  // The tree does move — the star breathes and a present that arrived today bobs —
  // so it owes a reduced-motion override, and this is the place that would notice
  // it going missing. Checked as three separate things rather than one count, because
  // a block that exists but names neither animation satisfies a count and helps nobody.
  const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce) {\n  .gt-star'));
  assert.ok(rm.length > 0, 'the tree has its own reduced-motion block');
  const rmBlock = rm.slice(0, rm.indexOf('\n}'));
  assert.match(rmBlock, /\.gt-star \{ animation: none/, 'the star stops breathing');
  assert.match(rmBlock, /\.gift-present\.is-new \{ animation: none/, 'and the new present stops bobbing');
  assert.match(rmBlock, /transform: none/, 'and the hover lifts go with them');
  // Pinned by count in tests/potato-mode.test.js, and repeated here because this
  // block is what moves the number: eight now, and the eighth is the tree's.
  assert.equal((css.match(/@media \(prefers-reduced-motion: reduce\)/g) || []).length, 8,
    'the tree added exactly one reduced-motion block, for its two animations');
  assert.ok(!/backdrop-filter/.test(css), 'and no backdrop-filter');
});

test('the tree renders nothing in the eleven months it has nothing to say', () => {
  // The strongest version of "hidden": not a card with empty boxes, no card.
  let hiddenDays = 0, shownDays = 0;
  for (let m = 0; m < 12; m++) {
    for (let d = 1; d <= 28; d++) {
      const date = at(GIFT_YEAR, m, d);
      if (giftState(date) === GIFT_HIDDEN) hiddenDays++; else shownDays++;
    }
  }
  assert.ok(hiddenDays > 300, `${hiddenDays} days of the year have no tree`);
  assert.ok(shownDays > 0 && shownDays <= 31, `and ${shownDays} do, which is one month at most`);
});

/* ------------------------------------------------------------------ the tree */

test('the corner holds a drawn tree with four presents in its snow, not a button with a menu', () => {
  const { host } = mount(dec(GIFT_FIRST_DAY));
  const svg = svgOf(host);
  assert.ok(svg, 'the button carries a drawing');
  assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg', 'and it really is SVG, not a div with a class');
  assert.equal(svg.getAttribute('viewBox'), '0 0 48 70', 'in a box the coordinates were written against');

  // The parts, counted rather than assumed: a tree is three tiers of branches, a
  // trunk, a star, a snowdrift, two garlands and six baubles. Counting them is what
  // turns "it is a tree" from an opinion into a fact, and what would notice a tier
  // quietly going missing from the path list.
  const q = sel => [...host.querySelectorAll(sel)];
  assert.equal(q('.gt-tier').length, 3, 'three tiers of branches');
  assert.equal(q('.gt-star').length, 1, 'one star on top');
  assert.equal(q('.gt-trunk').length, 1, 'one trunk');
  assert.equal(q('.gt-snow').length, 1, 'and a drift of snow at the base');
  assert.equal(q('.gt-garland').length, 2, 'two garlands');
  assert.equal(q('.gt-baub').length, 6, 'six baubles');
  assert.deepEqual(q('.gt-tier').map(t => t.getAttribute('d').slice(0, 7)), ['M24 36 ', 'M24 23 ', 'M24 12.'],
    'drawn widest first, so each narrower tier overlaps the one below it');

  // Nothing may hang outside the viewBox, or the tree is cropped and the star — the
  // one part everybody looks at — is the thing that goes.
  for (const el of q('path, circle, rect, ellipse')) {
    for (const n of (el.getAttribute('d') || '').match(/-?\d+\.?\d*/g) || []) {
      assert.ok(Number(n) >= 0 && Number(n) <= 70, `${el.getAttribute('class')} stays inside the box at ${n}`);
    }
  }
  const snow = host.querySelector('.gt-snow');
  assert.ok(Number(snow.getAttribute('cy')) + Number(snow.getAttribute('ry')) <= 70,
    'and the snowdrift reaches the bottom of it without spilling');

  // One description for the whole drawing. A screen reader handed fifteen shapes
  // reads fifteen shapes; the SVG is aria-hidden and the button speaks for it.
  assert.equal(svg.getAttribute('aria-hidden'), 'true', 'the drawing is hidden from a screen reader');
  assert.match(btnOf(host).getAttribute('aria-label'), /Four days of gifts/, 'and the button describes the event instead');

  // The presents are the four gifts, in day order, sitting in that snow.
  const ps = presentsOf(host);
  assert.equal(ps.length, 4, 'four presents under the tree');
  assert.deepEqual(ps.map(el => el.dataset.gift), GIFTS.map(g => g.id), 'one per gift, in day order');
  assert.deepEqual(ps.map(el => el.dataset.day), ['21', '22', '23', '24'], 'each wearing its day');
  assert.deepEqual(presentsWrappedOf(host), [false, true, true, true], 'the arrived one is unwrapped');
  assert.deepEqual(ps.map(el => el.classList.contains('is-open')), [true, false, false, false], 'and looks it');
  assert.deepEqual(ps.map(el => el.classList.contains('is-new')), [true, false, false, false],
    'the one that arrived today is the one that bobs');
  assert.equal(ps[0].getAttribute('aria-label'), 'Train Track, the 21st of December. Open it.',
    'an open present says what it is and when it came');
  assert.equal(ps[1].getAttribute('aria-label'), 'A gift, still wrapped. It arrives the 22nd of December.',
    'and a wrapped one says when, but never what');
  assert.ok(!ps[1].getAttribute('aria-label').includes('SNOWY'), 'not even in the label a screen reader reads');
});

test('the presents unwrap on the same days as the boxes, and the panel is not the only way in', async t => {
  // Opens a gift, so it needs the ciphertext even though it never names it.
  if (needsGifts(t)) return;
  const { host, clock, opened } = mount(dec(GIFT_FIRST_DAY));
  for (const [day, wrapped] of [[21, [false, true, true, true]], [22, [false, false, true, true]],
    [23, [false, false, false, true]], [24, [false, false, false, false]], [25, [false, false, false, false]]]) {
    clock.set(dec(day, 12));
    clock.fire();
    assert.deepEqual(presentsWrappedOf(host), wrapped, `the presents on the ${day}th`);
    assert.deepEqual(wrappedOf(host), wrapped, `agreeing with the panel on the ${day}th`);
    assert.deepEqual(presentsOf(host).map(el => el.classList.contains('is-new')),
      wrapped.map((w, i) => !w && i === day - GIFT_FIRST_DAY && day <= GIFT_LAST_DAY),
      `and only the arrival of the ${day}th bobs`);
  }
  // Pressing a present opens the gift, with the panel never opened.
  presentOf(host, 'snow-physics').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(opened.length, 1, 'a present is a way in, not a decoration');
  assert.match(saidOf(host), /Snow Physics is open in a new tab/, 'and it says so');
});

/* ------------------------------------------------- the backup kitchen preview */

test('in the backup kitchen all four can be previewed, and nothing is claimed', async t => {
  // Opens a gift, so it needs the ciphertext even though it never names it.
  if (needsGifts(t)) return;
  // Preview is the backup kitchen's, and the backup kitchen is a page: data-backup="1"
  // on <html>. Mounted here by hand rather than by making a second document, because
  // what is under test is the tree's behaviour and not the flag's plumbing — which
  // build-mode.js and its own suite already cover.
  const { host, opened, blobs } = mount(dec(1), { extra: { preview: true } });
  assert.equal(host.hidden, false, 'the tree is up in January, because a tester is not a date');
  assert.ok(host.classList.contains('is-preview'), 'and it says which kitchen it is on');
  assert.match(titleOf(host), /tester preview/i, 'in the title');
  assert.match(noteOf(host), /None of them is yours/, 'and in the note');
  assert.match(noteOf(host), /main kitchen/, 'pointing at where the real event is');
  assert.deepEqual(wrappedOf(host), [false, false, false, false], 'all four are openable');
  assert.deepEqual(boxesOf(host).map(nameOf),
    ['Train Track', 'Snowy Calc 1900', 'Snowthrow', 'Snow Physics'],
    'and all four are named, because a tester cannot test a mystery');
  assert.deepEqual(boxesOf(host).map(badgeOf), [null, null, null, null],
    'with no "New today" badge: nothing arrived, the tester is merely early');
  // Said again on a date that matters, because in January no gift shares a day with
  // the clock and the badge cannot appear whatever the code does. Previewing on the
  // 23rd is the case where "New today" would be a lie — Snowthrow really did arrive
  // that morning, just not for this tester and not in this kitchen — and a mutation
  // that dropped the state from the badge's condition survived until it was checked
  // on a day the event is actually running.
  for (const day of [GIFT_FIRST_DAY, 22, 23, GIFT_LAST_DAY, GIFT_CHRISTMAS_DAY]) {
    const on = mount(dec(day), { extra: { preview: true } });
    assert.deepEqual(boxesOf(on.host).map(badgeOf), [null, null, null, null],
      `no arrival is claimed on the ${day}th in the backup kitchen either`);
    assert.deepEqual(presentsOf(on.host).map(el => el.classList.contains('is-new')), [false, false, false, false],
      `and no present bobs on the ${day}th`);
    on.tree.stop();
    on.host.remove();
  }
  for (const box of boxesOf(host)) {
    assert.match(kindOf(box), /preview only, nothing is claimed/, `${nameOf(box)} says what pressing it does`);
  }

  btnOf(host).click();
  boxOf(host, 'snow-physics').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(opened.length, 1, 'and it really opens');
  assert.match(saidOf(host), /stamped as a preview\. It is not yours yet/, 'without ever calling it a claim');
  const page = await blobs[0].text();
  assert.match(page, /gift-preview-stamp/, 'the page itself carries the stamp');
  assert.match(page, /Tester preview/, 'in words a screenshot cannot lose');
  assert.match(page, /Snow Physics/, 'over the gift it is stamped on');
  assert.match(page, /class="gift-doc"/, 'and the gift underneath is still the gift');
});

test('the preview stamp sits above the gift and cannot be scrolled away or mistaken for it', t => {
  if (needsGifts(t)) return;
  const gift = PLAIN['snow-physics'];
  const stamped = previewStamp(gift, GIFTS[3]);
  // Above, in flow: sticky rather than fixed, so it never covers the gift's own
  // heading and needs nothing else on the page to move out of its way.
  assert.match(stamped, /<body[^>]*><div class="gift-preview-stamp"/, 'it is the body\u2019s first child');
  assert.match(stamped, /\.gift-preview-stamp\{position:sticky/, 'and sticky, not fixed');
  // Compared as elements, not as first mentions of a class name: the gift's own sheet
  // defines `.gift-doc` in <head>, so a plain indexOf finds the rule and not the box,
  // and the assertion measures the stylesheet instead of the document order.
  const barAt = stamped.indexOf('<div class="gift-preview-stamp"');
  const docAt = stamped.indexOf('class="gift-doc"');
  assert.ok(barAt > -1 && docAt > -1 && barAt < docAt,
    'so the bar renders above the gift rather than on top of it');
  // Its styles are appended last, which is what makes them win without an !important
  // anywhere — a stamp that lost to the gift's own sheet would be a stamp in name only.
  const stampStyleAt = stamped.indexOf('<style>.gift-preview-stamp{');
  assert.ok(stampStyleAt > stamped.indexOf('<style>'), 'the stamp\u2019s style comes after the gift\u2019s');
  assert.ok(stampStyleAt < stamped.indexOf('</head>'), 'and still inside the head, where a style belongs');
  assert.ok(!/!important/.test(stamped.slice(stamped.lastIndexOf('<style>'))), 'and needs no !important to do it');
  // What it says.
  assert.match(stamped, /gift 4 of four/, 'which of the four it is');
  assert.match(stamped, /unwrapping the 24th of December 2026/, 'and when it arrives for everybody else');
  assert.ok(!/day 24 of four/.test(stamped),
    'a December date is not a position in a list, and the two were said as one');
  assert.match(stamped, /backup kitchen/, 'where the tester is');
  assert.match(stamped, /one a day from the 21st to the 24th/, 'when the real event runs');
  assert.match(stamped, /gone on the 26th/, 'and when it ends');
  assert.match(stamped, /role="note"/, 'announced rather than merely painted');
  // And it is a stamp on the gift, not a rewrite of it: take the two insertions away
  // and what is left is the gift, byte for byte. Removed by their own content rather
  // than by "the first style block", which is the gift's own sheet and not the stamp's.
  const unstamped = stamped
    .replace(/<style>\.gift-preview-stamp\{[^]*?<\/style>/, '')
    .replace(/<div class="gift-preview-stamp"[^]*?<\/div>/, '');
  assert.equal(unstamped, gift, 'take the stamp away and the gift is byte-identical');
});

/* ----------------------------------------------------------------- the guilt */

test('a clock moved forward is caught by the kitchen\u2019s own server, and told so', async t => {
  // Opens a gift, so it needs the ciphertext even though it never names it.
  if (needsGifts(t)) return;
  // The visitor's clock says Christmas; the kitchen's server, asked in the same
  // request the gift came by, says the 21st.
  const { host, opened, fetched } = mount(dec(GIFT_CHRISTMAS_DAY, 9), {
    serverDate: 'Mon, 21 Dec 2026 09:00:12 GMT'
  });
  btnOf(host).click();
  assert.deepEqual(wrappedOf(host), [false, false, false, false], 'the moved clock opens every box');
  boxOf(host, 'snow-physics').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  const said = saidOf(host);
  assert.match(said, /Day 24 has not arrived/, 'it names the gift rather than the trick');
  assert.match(said, /asked its own server what day it is/, 'and says where the other opinion came from');
  assert.match(said, /server said the 21st of December/, 'with the honest date');
  assert.match(said, /your clock says the 25th/, 'and the dishonest one');
  assert.match(said, /One gift a day is the entire present/, 'which is the actual reason, not a rule');
  assert.match(said, /turn the date back/, 'and what to do about it');
  assert.deepEqual(opened, [], 'and the gift does not open');
  assert.equal(fetched.length, 1, 'having fetched the file — the server\u2019s date arrives with it');
  assert.ok(!said.includes('did not decode'), 'the ciphertext decoded fine; this is not a key problem');

  // But the box that has genuinely arrived is not lectured. A clock a day fast is
  // still wrong, and the visitor is still entitled to the gift that is really there.
  boxOf(host, 'train-track').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(opened.length, 1, 'day one opens');
  assert.match(saidOf(host), /Train Track is open in a new tab/, 'with no accusation attached');
});

test('an honest clock is never accused, however far its timezone is from the server', async t => {
  // Opens a gift, so it needs the ciphertext even though it never names it.
  if (needsGifts(t)) return;
  // Fourteen hours apart on a calendar, and about a second apart as instants — which
  // is what the check compares. A visitor in Kiribati reaches midnight on the 21st
  // while UTC is still on the 20th, and must not be told they cheated.
  for (const serverDate of ['Sun, 20 Dec 2026 10:00:00 GMT', 'Mon, 21 Dec 2026 00:00:03 GMT',
    'Mon, 21 Dec 2026 09:59:59 GMT']) {
    const { host, opened } = mount(dec(GIFT_FIRST_DAY), { serverDate });
    btnOf(host).click();
    boxOf(host, 'train-track').click();
    await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));
    assert.equal(opened.length, 1, `${serverDate}: the gift opens`);
    assert.match(saidOf(host), /Train Track is open in a new tab/, 'and says nothing about clocks');
  }
  // And a fetcher that answers with no date at all — an old service worker, a proxy
  // that strips it, a test double — is treated as no opinion rather than as evidence.
  const { host, opened } = mount(dec(GIFT_CHRISTMAS_DAY), { serverDate: null });
  btnOf(host).click();
  boxOf(host, 'snow-physics').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(opened.length, 1, 'no date, no accusation');
});

test('every gift carries a line about its own day, aimed at whoever took the wrapping apart', t => {
  if (needsGifts(t)) return;
  // The tree refuses a visitor who moved their clock, but that refusal lives in the
  // kitchen. Somebody who decoded the ciphertext offline never goes near the tree, and
  // this sentence — injected into the plaintext at wrap time — is the only one in the
  // project that reaches them.
  for (const [i, gift] of GIFTS.entries()) {
    const html = PLAIN[gift.id];
    const stamp = html.match(/<p class="gift-day">([^]*?)<\/p>/);
    assert.ok(stamp, `${gift.id} carries a day stamp`);
    assert.match(stamp[1], new RegExp(`Day ${i + 1} of four`), `${gift.id} says which of the four it is`);
    assert.match(stamp[1], new RegExp(`midnight on the ${gift.day}${{ 1: 'st', 2: 'nd', 3: 'rd', 4: 'th' }[gift.day % 10] || 'th'} of December`),
      `${gift.id} says when it unwraps`);
    assert.match(stamp[1], /you took the wrapping apart to get here/, 'and what reading it early means');
    assert.match(stamp[1], /the kitchen cannot stop/, 'admitting it is a door rather than pretending it is a lock');
    assert.match(stamp[1], /One gift a day is the entire present/, 'which is the reason, not the rule');
    // Above the footer, so it is read before the provenance rather than after it.
    assert.ok(html.indexOf('<p class="gift-day">') < html.indexOf('<p class="gift-foot"'),
      `${gift.id} puts the day above the footer`);
  }
  // Injected by the builder rather than written into four sources, so the same
  // sentence cannot drift in the one nobody re-reads. All four are identical bar the
  // two numbers, which is the property the injection exists to guarantee.
  const shapes = GIFTS.map(g => PLAIN[g.id]
    .match(/<p class="gift-day">([^]*?)<\/p>/)[1]
    .replace(/Day \d of four/, 'Day N of four')
    .replace(/on the \d+(?:st|nd|rd|th) of December/, 'on the DTH of December'));
  assert.equal(new Set(shapes).size, 1, 'one sentence, four times, with two numbers in it');
});

test('dates are written as dates, because "21th" undoes every careful sentence around it', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 24, 25, 26, 31].map(ordinal),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '24th', '25th', '26th', '31st']);
});

test('the preview is the backup kitchen\u2019s, read off the page rather than passed in', () => {
  // Every other preview test here says `preview: true` by hand, which is how the
  // wiring from the actual backup page went untested: a mutation that hard-coded
  // `false` survived, because nothing drove the real path. The backup kitchen is a
  // page, not a setting — `data-backup="1"` on <html> — so that attribute is what
  // has to be under test.
  const { documentElement } = window.document;
  assert.equal(documentElement.dataset.backup, undefined, 'this document starts as the public kitchen');
  const plain = mount(dec(1));
  assert.equal(plain.tree.preview, false, 'so the tree is not a preview');
  assert.deepEqual(wrappedOf(plain.host), [true, true, true, true], 'and in January every box is wrapped');
  plain.tree.stop();
  plain.host.remove();

  documentElement.dataset.backup = '1';
  try {
    const backup = mount(dec(1));
    assert.equal(backup.tree.preview, true, 'the same date in the backup kitchen is a preview');
    assert.ok(backup.host.classList.contains('is-preview'), 'and the tree says so');
    assert.deepEqual(wrappedOf(backup.host), [false, false, false, false], 'with all four openable');
    assert.match(titleOf(backup.host), /tester preview/i, 'and all four named');
    backup.tree.stop();
    backup.host.remove();
  } finally {
    delete documentElement.dataset.backup;
  }
  const after = mount(dec(1));
  assert.equal(after.tree.preview, false, 'and the public kitchen is the public kitchen again');
  after.tree.stop();
});

test('a tester is never accused of moving the clock, however stale the server\u2019s date is', async t => {
  // Opens a gift, so it needs the ciphertext even though it never names it.
  if (needsGifts(t)) return;
  // The clock check exists to catch a visitor hurrying the event. In the backup
  // kitchen seeing it early is the whole privilege, so the check has to stand down —
  // and nothing drove that combination until a mutation removed `!preview` and every
  // test still passed, because no preview test carried a server date at all.
  const { host, opened, blobs } = mount(dec(GIFT_CHRISTMAS_DAY), {
    serverDate: 'Tue, 01 Dec 2026 09:00:00 GMT',
    extra: { preview: true }
  });
  btnOf(host).click();
  boxOf(host, 'snow-physics').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.equal(opened.length, 1, 'the gift opens');
  assert.match(saidOf(host), /stamped as a preview/, 'as a preview');
  assert.ok(!/has not arrived/.test(saidOf(host)), 'with no accusation attached');
  assert.match(await blobs[0].text(), /Tester preview/, 'and the stamp, not a lecture, is what marks it');

  // The same stale date in the public kitchen is the accusation, for contrast: the
  // difference between these two runs is the kitchen and nothing else.
  const { host: pub, opened: pubOpened } = mount(dec(GIFT_CHRISTMAS_DAY), {
    serverDate: 'Tue, 01 Dec 2026 09:00:00 GMT'
  });
  btnOf(pub).click();
  boxOf(pub, 'snow-physics').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(pubOpened, [], 'the same date, the same server, and the public kitchen refuses');
  assert.match(saidOf(pub), /Day 24 has not arrived/, 'and says why');
});

/* ------------------------------------------------------- the event ending */

test('a build stops shipping the gifts after the event, and that is not the tree\u2019s question', () => {
  const at = (y, m, d, hh = 12) => new Date(y, m, d, hh);
  // Ships from well before the event — the tree goes up on the 1st and the files have
  // to be on the server when it does, or the first gift opens whenever somebody
  // happens to redeploy rather than at midnight.
  for (const d of [at(2025, 5, 5), at(2026, 0, 1), at(2026, 10, 30), at(GIFT_YEAR, DECEMBER, 1),
    at(GIFT_YEAR, DECEMBER, 20), at(GIFT_YEAR, DECEMBER, GIFT_FIRST_DAY),
    at(GIFT_YEAR, DECEMBER, GIFT_CHRISTMAS_DAY), at(GIFT_YEAR, DECEMBER, GIFT_CHRISTMAS_DAY, 23, 59)]) {
    assert.equal(giftsStillShip(d), true, `ships on ${d.toDateString()} at ${d.getHours()}:${d.getMinutes()}`);
  }
  // And stops on the 26th, which is the day the files are deleted.
  for (const d of [at(GIFT_YEAR, DECEMBER, GIFT_GONE_DAY, 0, 0), at(GIFT_YEAR, DECEMBER, GIFT_GONE_DAY),
    at(GIFT_YEAR, DECEMBER, 31), at(GIFT_YEAR + 1, 0, 1), at(GIFT_YEAR + 1, DECEMBER, 23)]) {
    assert.equal(giftsStillShip(d), false, `does not ship on ${d.toDateString()}`);
  }
  // Not the same question as giftState, and the two dates below are the proof: in
  // January the tree is hidden but a build still ships the files, and on the 26th the
  // tree is hidden and the build does not. Conflating them would either take the tree
  // down in November or keep serving gifts in January.
  assert.equal(giftsStillShip(at(GIFT_YEAR, 0, 15)), true, 'January: the files still ship');
  assert.equal(giftState(at(GIFT_YEAR, 0, 15)), GIFT_HIDDEN, 'January: and there is no tree');
  assert.equal(giftsStillShip(at(GIFT_YEAR, DECEMBER, GIFT_GONE_DAY)), false, 'the 26th: the files are gone');
  assert.equal(giftState(at(GIFT_YEAR, DECEMBER, GIFT_GONE_DAY)), GIFT_HIDDEN, 'the 26th: and so is the tree');
  assert.equal(giftsStillShip(at(GIFT_YEAR, DECEMBER, GIFT_FIRST_DAY)), true, 'the 21st: both are up');
  assert.equal(giftState(at(GIFT_YEAR, DECEMBER, GIFT_FIRST_DAY)), GIFT_OPEN, 'the 21st: and the first gift is open');
});

test('the build deletes dist/gifts once the event is over, before the worker precaches anything', () => {
  const cfg = fs.readFileSync('vite.config.js', 'utf8');
  assert.match(cfg, /^import \{ GIFTS, SITE_ORIGIN, giftKey, giftHeader, giftsStillShip, GIFT_YEAR, GIFT_CHRISTMAS_DAY \} from '\.\/event-gifts\.js';$/m,
    'the build asks the same module the browser does, so the two cannot disagree about when the event ends');
  assert.match(cfg, /if \(!giftsStillShip\(\)\) \{/, 'and deletes on the answer');
  assert.match(cfg, /fs\.rmSync\(giftOut, \{ recursive: true, force: true \}\);/, 'the whole directory, not a pattern');
  // publicDir is copied into dist/ before closeBundle runs, so there is nothing to
  // skip: the files are already there and have to be removed.
  assert.match(cfg, /`public\/gifts\/` has already been copied/, 'and the comment says why it deletes rather than skips');

  // Before the shell walk, for the reason the backup door is: the worker precaches
  // what is on disk, so it must never see a gift that is about to be removed.
  const removed = cfg.indexOf('fs.rmSync(giftOut');
  const walked = cfg.indexOf('Cache the application shell');
  assert.ok(removed > 0 && walked > 0 && removed < walked,
    'the deletion happens before the precache walk');
});

test('the sweep refuses before the 26th, deletes when told to, and says nothing the second time', () => {
  // Run against a copy, because the real thing is the repository and the plaintext
  // sources are not in it: a test that deleted gift-src/ to prove a point would be a
  // test that could not be run twice.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
  try {
    fs.mkdirSync(path.join(scratch, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(scratch, 'public/gifts'), { recursive: true });
    fs.mkdirSync(path.join(scratch, 'gift-src'), { recursive: true });
    // standalone.js is here because event-gifts.js imports it: saving a gift as a file
    // reuses the download plumbing the utilities already have rather than inventing a
    // second one, and a script that imports the module has to be able to resolve it. It
    // imports nothing itself and touches no DOM at load, so it copies as cleanly as the
    // other three — but a fixture that lists an import graph by hand is a fixture that
    // breaks every time the graph grows, which is exactly what just happened.
    for (const f of ['event-gifts.js', 'backup-cipher.js', 'build-mode.js', 'standalone.js']) {
      fs.copyFileSync(f, path.join(scratch, f));
    }
    fs.copyFileSync('scripts/sweep-gifts.mjs', path.join(scratch, 'scripts/sweep-gifts.mjs'));
    for (const gift of GIFTS) {
      fs.writeFileSync(path.join(scratch, 'public/gifts', path.basename(gift.file)), 'x');
    }
    fs.writeFileSync(path.join(scratch, 'gift-src/day-1.html'), '<html></html>');

    const run = (...args) => {
      const out = path.join(scratch, 'gh-output.txt');
      fs.writeFileSync(out, '');
      const r = spawnSync(process.execPath, ['scripts/sweep-gifts.mjs', ...args], {
        cwd: scratch, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: out }
      });
      return { code: r.status, said: r.stdout + r.stderr, swept: fs.readFileSync(out, 'utf8').trim() };
    };
    const giftsThere = () => fs.existsSync(path.join(scratch, 'public/gifts'));
    const srcThere = () => fs.existsSync(path.join(scratch, 'gift-src'));

    // Whether it refuses depends on today's date, and the suite must be right on both
    // sides of the 26th rather than only on the side it was written on.
    const early = giftsStillShip(new Date());
    const first = run();
    assert.equal(first.code, 0, 'a refusal is not a failure, because this is on a schedule');
    if (early) {
      assert.equal(first.swept, 'swept=false', 'and the workflow is told not to commit');
      assert.ok(giftsThere() && srcThere(), 'nothing is deleted before the event ends');
      assert.match(first.said, /not yet/, 'it says so');
      assert.match(first.said, /--force/, 'and how to override it');
    } else {
      assert.equal(first.swept, 'swept=true', 'after the 26th it needs no override');
      assert.ok(!giftsThere() && !srcThere(), 'and both directories go');
    }

    // Put the fixture back before the forced run, on both sides of the 26th.
    // Before the 26th the dirs are still there and this rewrites the same
    // fixture; on or after it the first run above has already swept them, and
    // a --force run with nothing to delete reports swept=false — which is the
    // idempotent case asserted below, not the deletion this half is checking.
    // The test was written before the 26th and only ever ran on that side;
    // from the 26th on, the forced half found an empty scratch and failed in
    // CI for a reason that had nothing to do with the sweep.
    fs.mkdirSync(path.join(scratch, 'public/gifts'), { recursive: true });
    fs.mkdirSync(path.join(scratch, 'gift-src'), { recursive: true });
    for (const gift of GIFTS) {
      fs.writeFileSync(path.join(scratch, 'public/gifts', path.basename(gift.file)), 'x');
    }
    fs.writeFileSync(path.join(scratch, 'gift-src/day-1.html'), '<html></html>');

    const forced = run('--force');
    assert.equal(forced.code, 0, '--force always succeeds');
    assert.equal(forced.swept, 'swept=true', 'and reports a deletion');
    assert.ok(!giftsThere() && !srcThere(), 'both directories are gone');
    for (const gift of GIFTS) {
      assert.ok(forced.said.includes(gift.name), `the log names ${gift.name}, so the history says what the event was`);
    }
    assert.match(forced.said, /Left in place on purpose/, 'and what it did not touch');

    // Idempotent: the cron runs daily through February, and a second run must not
    // produce an empty commit or a failure.
    const again = run('--force');
    assert.equal(again.code, 0, 'a second run is not an error');
    assert.equal(again.swept, 'swept=false', 'and does not ask the workflow to commit');
    assert.match(again.said, /nothing to do/, 'it says there was nothing left');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('the sweep workflow exists, can be run by hand, and stops on its own', () => {
  const wf = fs.readFileSync('.github/workflows/gift-sweep.yml', 'utf8');
  assert.match(wf, /workflow_dispatch:/, 'a person can run it by hand if the schedule does not');
  // Two crons, because one expression cannot say "the 26th to the 31st of December and
  // then every day of January and February". Starting on the 26th, the day the files
  // are meant to go, and ending in February so it does not run forever.
  assert.match(wf, /- cron: '17 6 26-31 12 \*'/, 'it runs from the 26th of December');
  assert.match(wf, /- cron: '17 6 \* 1,2 \*'/, 'and through January and February, then stops');
  assert.ok(!/- cron: '\S+ (?:0|30) /.test(wf), 'not on the hour or the half hour, which GitHub asks every workflow to avoid');
  assert.match(wf, /contents: write/, 'it can push the deletion');
  assert.match(wf, /^concurrency:\n  group: gift-sweep\n\n/m,
    'and two runs cannot race over the same directory, since there is no cancel-in-progress key to interrupt one mid-deletion');
  assert.match(wf, /if: steps\.sweep\.outputs\.swept == 'true'/, 'it commits only when something was deleted');
  assert.match(wf, /node scripts\/sweep-gifts\.mjs/, 'by running the script rather than by shelling out to rm');
  // Anchored as YAML keys rather than searched for as words. The workflow's own
  // comment explains why there is no install, and it says "npm ci" and "cache: npm"
  // to do it — so an unanchored search finds the sentence that rules them out and
  // reports the file as violating its own rule.
  assert.ok(!/^\s*- run: npm ci\s*$/m.test(wf), 'no install step');
  assert.ok(!/^\s+cache: npm\s*$/m.test(wf),
    'and no dependency cache: the script imports two local modules, so a sweep that could not run because a registry was down would be a poor way to end an event');
  assert.match(wf, /^\s*- uses: actions\/setup-node@v4$/m, 'node is pinned, which is all it needs');
  // The reason it is not the only safeguard is written down in the file, because a
  // workflow that looks load-bearing and is not will be trusted by the wrong person.
  assert.match(wf, /giftsStillShip/, 'it says that the build stops shipping the gifts anyway');
  assert.match(wf, /no activity for sixty days/, 'and that scheduled workflows are the unreliable part');
});

/* --------------------------- saving a gift as a file --------------------------- */

/**
 * What a saved gift has to be, and what it must never be.
 *
 * The scrambling was never there to stop somebody keeping a gift — it stops a copy taken
 * from the *repository* from opening, so the site stays the place the event happens. What
 * the site hands over is the plain page: the same bytes that just opened in a tab. These
 * tests hold both halves, because the failure that matters is not "the button is missing"
 * but "the saved file is the scrambled one", which would download fine and open as noise.
 */
const savesOf = host => [...host.querySelectorAll('.gift-save')];
const saveOf = (host, id) => host.querySelector(`.gift-save[data-gift-save="${id}"]`);

test('a gift saves as the plain HTML it just opened as, and only once it has arrived', async t => {
  if (needsGifts(t)) return;
  const saved = [];
  // Christmas day: all four have arrived, so all four can be kept.
  const { host, opened } = mount(dec(GIFT_CHRISTMAS_DAY), {
    extra: { saveFile: build => { saved.push(build); return { ok: true, filename: build.filename, sizeLabel: build.sizeLabel }; } }
  });
  btnOf(host).click();

  assert.equal(savesOf(host).length, 4, 'one save button under each arrived gift');
  assert.equal(boxesOf(host).length, 4, 'and it is a sibling of the box, not inside it — a name span inside the box is read by the tests above as the gift’s name');

  saveOf(host, 'train-track').click();
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));

  assert.equal(saved.length, 1, 'one file handed over');
  assert.equal(saved[0].filename, `waffle-gift-${GIFT_YEAR}-day-21.html`, 'named for the event and the day');
  // Not PLAIN['train-track']: that table is decoded against a basePath of '/', while a
  // mount uses the real one, and {{SITE}} is substituted with that root. Decoding here
  // against the same basePath the mount used is what makes this a byte-for-byte claim
  // about the page rather than an accident about two different roots.
  const expected = decodeGift(CIPHER['train-track'], { origin: SITE_ORIGIN, basePath: '/BiteSizedUtilities/' });
  assert.equal(saved[0].html, expected, 'and it is the decoded page, byte for byte — not the ciphertext, which would download and open as noise');
  assert.ok(!saved[0].html.includes(CIPHER['train-track'].slice(0, 64)), 'the committed payload is nowhere in it');
  // The public kitchen stamps nothing. A preview stamp on a file somebody has genuinely
  // earned and saved would be a claim about them — "seen early in the backup kitchen" —
  // printed on a page they got on the day, in the right kitchen.
  assert.ok(!saved[0].html.includes('gift-preview-stamp'), 'and it carries no preview stamp, because this is the kitchen where the gift is real');
  assert.equal(saved[0].html, expected, 'the same bytes the tab got');
  // Exactly the byte count, not merely a big number. These four gifts are full of 🧇 and
  // — and ‘, so bytes and characters disagree by between 20 and 378 depending on which
  // gift it is, and an assertion as loose as "over a thousand" cannot tell a byte count
  // from a character count at all. This kitchen reports bytes, and says so by being exact.
  assert.equal(saved[0].bytes, Buffer.byteLength(expected), 'with a byte count on it rather than a character count, which for these four files would be between 20 and 378 short');
  assert.deepEqual(opened, [], 'saving does not also open a tab');
  assert.match(saidOf(host), /saved as waffle-gift/, 'and it says what happened, with the name of the file in it');
  assert.match(saidOf(host), /no kitchen and no network/, 'which is the promise being made: the file stands alone');
  assert.match(saidOf(host), /stays yours after the 26th/, 'and the reason anybody would press it — the event ends, the file does not');
});

test('the backup kitchen previews the gifts and cannot keep them', async t => {
  if (needsGifts(t)) return;
  const saved = [];
  const { host, tree, opened } = mount(dec(GIFT_CHRISTMAS_DAY), {
    extra: { preview: true, saveFile: build => { saved.push(build); return { ok: true }; } }
  });
  btnOf(host).click();

  assert.equal(tree.preview, true, 'this is the preview kitchen');
  assert.equal(boxesOf(host).length, 4, 'all four are visible early, which is the whole privilege');
  assert.equal(savesOf(host).length, 0, 'and not one of them can be saved — the button is not drawn');

  // The markup is one gate. A gate only in the markup is a gate one console command away,
  // so the function refuses too, and says why rather than failing quietly.
  await tree.keep({ id: 'train-track', day: GIFT_FIRST_DAY, open: true, name: 'Train Track' });
  assert.deepEqual(saved, [], 'calling it directly saves nothing either');
  assert.deepEqual(opened, [], 'and opens nothing');
  assert.match(saidOf(host), /previewing the gifts/, 'it says what this kitchen is doing');
  assert.match(saidOf(host), /not yours to keep/, 'and what that means for the file');
  assert.match(saidOf(host), /from the main kitchen/, 'with the way to actually get one, because a refusal that ends the matter is a dead end');
});

test('a wrapped gift offers nothing to save, and says the same thing it says when pressed', async t => {
  if (needsGifts(t)) return;
  const saved = [];
  const { host, tree } = mount(dec(GIFT_FIRST_DAY), {
    extra: { saveFile: build => { saved.push(build); return { ok: true }; } }
  });
  btnOf(host).click();

  assert.equal(savesOf(host).length, 1, 'day one has arrived, so day one can be kept');
  assert.equal(saveOf(host, 'snowthrow'), null, 'day three has not, so there is no button for it — nothing to save is not a disabled button');

  // And the function behind it refuses a gift that has not arrived, rather than fetching
  // a file the visitor is not entitled to and handing it over.
  const wrapped = { id: 'snowthrow', day: 23, open: false, name: 'Snowthrow' };
  await tree.keep(wrapped);
  assert.deepEqual(saved, [], 'nothing was saved');
  assert.match(saidOf(host), /Day 23 is still wrapped/, 'and the refusal is the advent-calendar one, not a download error');
});

test('the file a gift is saved as is named for the day it arrived, not the gift', () => {
  const names = GIFTS.map(g => giftFilename(g));
  assert.deepEqual(names, [
    `waffle-gift-${GIFT_YEAR}-day-21.html`,
    `waffle-gift-${GIFT_YEAR}-day-22.html`,
    `waffle-gift-${GIFT_YEAR}-day-23.html`,
    `waffle-gift-${GIFT_YEAR}-day-24.html`
  ], 'all four, in order');
  assert.equal(new Set(names).size, 4, 'and no two gifts share a name, which is what a day number buys over a gift name somebody might rename');
  // A day under ten has to pad, or the downloads folder sorts day-1 after day-10 and the
  // four files come out in the wrong order for the one person who looks at them in January.
  assert.equal(giftFilename({ day: 4 }), `waffle-gift-${GIFT_YEAR}-day-04.html`, 'a single-digit day is padded');
});

test('the save button is styled in the same idiom as the box it sits under', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /^\.gift-save \{$/m, 'it has a rule of its own');
  assert.match(css, /\.gift-save:focus-visible \{ outline: 3px solid #2f6fb3/, 'and it is focusable and visible when focused, like every other control here');
  assert.match(css, /\.gift-save\[aria-disabled="true"\]/, 'with a look for the moment it is busy, since it is set while the file is fetched');
});

/* -------------------------------------- the gifts behave like utilities */

test('the snowy calc answers every key it prints, because a keypad is a promise', async t => {
  if (needsGifts(t)) return;
  // The rest of this repository presses its own buttons: 1,600 tests drive the kitchen's
  // controls and not one of them drove a gift until now, which is exactly how a calculator
  // whose multiplication key printed an error message shipped, was wrapped, and was opened
  // by a tester on a phone before anybody here had touched it.
  const dom = new JSDOM(PLAIN['snowy-calc-1900-rightside'], {
    runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) { w.matchMedia = q => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }); }
  });
  const d = dom.window.document;
  const keys = [...d.querySelectorAll('button')];
  const screen = d.querySelector('.calc-screen');
  const clean = s2 => (s2 || '').replace(/\s+/g, ' ').trim();
  const press = label => keys.find(k => clean(k.textContent) === label).click();
  const run = seq => { press('C'); seq.forEach(press); return clean(screen.textContent); };
  assert.equal(run(['8', '√', '2', '=']), '11.313708499', 'the root key roots, and closes its own bracket');
  assert.equal(run(['8', 'π', '2', '=']), '50.265482457', 'and pi beside a number multiplies instead of lecturing');
  assert.equal(run(['5', '(', '3', '=']), '15', 'a bracket against a number is multiplication');
  assert.equal(run(['8', '!', '=']), '40320', 'the factorial stands alone');
  assert.equal(run(['7', '+', '8', '=']), '15', 'and the first thing a visitor ever types is not an error');
  assert.match(PLAIN['snowy-calc-1900-rightside'], /max-width: 640px[\s\S]{0,200}grid-template-columns: minmax\(0, 1fr\)/,
    'below 640px the chassis stacks instead of clipping its own keypad');
});
