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
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import {
  DECEMBER, GIFT_YEAR, GIFT_FIRST_DAY, GIFT_LAST_DAY, GIFT_CHRISTMAS_DAY, GIFT_GONE_DAY,
  GIFT_HIDDEN, GIFT_WAITING, GIFT_OPEN, GIFT_CHRISTMAS,
  GIFTS, SITE_ORIGIN, TICK_GIFT_TREE,
  giftState, giftsRevealed, giftView, giftHeading,
  giftKey, giftHeader, encodeGift, decodeGift, siteRoot, openGift, mountGiftTree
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
      return fs.readFileSync(onDisk, 'utf8');
    },
    openGift: {
      createObjectURL: () => { const url = `blob:stub/${opened.length}`; return url; },
      open: url => { opened.push(url); return { closed: false }; },
      revokeObjectURL: url => revoked.push(url),
      after: (fn) => { revoked.pending = fn; return 1; },
      revokeAfter: 1
    },
    ...opts.extra
  });
  return { host, clock, tree, fetched, opened, revoked };
}

/** The four committed gifts, decoded. Read once: they are a third of a megabyte. */
const CIPHER = Object.fromEntries(GIFTS.map(g => [g.id, fs.readFileSync(path.resolve('public/gifts', path.basename(g.file)), 'utf8')]));
const PLAIN = Object.fromEntries(GIFTS.map(g => [g.id, decodeGift(CIPHER[g.id], { origin: SITE_ORIGIN, basePath: '/' })]));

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
    ['snowy-calc-1900-rightside', 22, 'calculator', 'SNOWY-CALC-1900-RIGHTSIDE', 'day-2.txt'],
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

test('all four gifts are committed, and every one of them decodes for the site', () => {
  for (const gift of GIFTS) {
    const p = path.resolve('public/gifts', path.basename(gift.file));
    assert.ok(fs.existsSync(p), `${gift.file} is in the repository`);
    const html = PLAIN[gift.id];
    assert.match(html, /^<!doctype html>/i, `${gift.name} is a document`);
    assert.match(html, /<html lang="en"/, `${gift.name} says what language it is in`);
    assert.ok(html.length > 20000, `${gift.name} is a whole page, ${html.length} bytes`);
  }
});

test('what is committed is ciphertext: the repository holds nothing readable', () => {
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

test('the committed ciphertext refuses every address that is not the site', () => {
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

test('the plaintext is not in the repository either, which is the whole point of the ciphertext', () => {
  const tracked = fs.readFileSync('.gitignore', 'utf8');
  assert.match(tracked, /^gift-src\/$/m, 'the source directory is ignored');
  assert.match(tracked, /kept out of the repository on purpose/, 'and .gitignore says why, where it will be read');
  assert.match(tracked, /would hand over the very\n# thing the ciphertext exists to withhold/, 'at the length of the reason, not in a clause');
  const listed = execFileSync('git', ['ls-files'], { cwd: path.resolve('.'), encoding: 'utf8' }).split('\n');
  assert.ok(!listed.some(f => f.startsWith('gift-src/')), 'git tracks nothing under gift-src/');
  assert.deepEqual(listed.filter(f => f.startsWith('public/gifts/')).sort(),
    GIFTS.map(g => `public/${g.file}`).sort(), 'and it tracks exactly the four ciphertext files');
});

test('a gift is one document with nothing fetched into it', () => {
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

test('the typeface travels as bytes, because a blob URL cannot ask the site for one', () => {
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

test('no gift is a row in a cupboard, so the catalogue is the same before, during and after', () => {
  // "You cannot get these anywhere else" is honoured by there being no cupboard,
  // no search result and no catalogue row that leads to one — not by the bytes
  // being unobtainable, which nothing on a static site can promise.
  assert.equal(resolveTools(false).length, 136, 'the public kitchen still has 136 utilities');
  assert.equal(resolveTools(true).length, 136, 'and so does the backup kitchen');
  assert.equal(resolveCupboards(false).length, 9, 'nine cupboards, unchanged');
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

test('day 2 carries the cupboard calculator\u2019s engine, byte for byte', () => {
  const html = PLAIN['snowy-calc-1900-rightside'];
  for (const name of ['numberText', 'integerCheck', 'evalExpression']) {
    const lifted = liftFrom(MATH_SRC, name);
    assert.ok(lifted.length > 100, `${name} was actually found, ${lifted.length} bytes`);
    assert.ok(html.includes(lifted), `${name} is in the gift verbatim — a gift calculator that rounds differently from the cupboard calculator is a different calculator wearing the same badge`);
  }
  assert.ok(html.includes('const PI = Math.PI;'), 'and the constant the engine reads travels too');
  assert.match(html, /Lifted verbatim from tools-math-numbers\.js/, 'and the gift says where it came from');
});

test('the lifted engine computes the same answers as the cupboard\u2019s', async () => {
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

test('day 2 is the 1900 chassis key for key, with the keypad moved to the right', () => {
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
  assert.match(html, /SNOWY-CALC-1900-RIGHTSIDE<\/span>/, 'and the model plate says so');
});

/* ------------------------- day 3: the fetched game ------------------------ */

test('day 3 is a frame round a game that was fetched, not a game that was written', () => {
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

test('day 3 names where the game came from, who made it, and what was taken out', () => {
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

test('day 3 lists the twelve lives in the carol\u2019s own order, and they are the game\u2019s own entities', () => {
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

test('day 3 says the game is not the gift, because the game stays after the gift goes', () => {
  assert.match(PLAIN.snowthrow, /Snowthrow lives in the arcade cabinet all year/,
    'it does not claim the game as the present');
  const catalog = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8'));
  assert.equal(catalog.length, 74, 'and the cabinet really does hold it, as game 74');
  for (const other of ['train-track', 'snowy-calc-1900-rightside', 'snow-physics']) {
    assert.ok(!/<iframe/.test(PLAIN[other]), `${other} frames nothing`);
  }
});

/* ------------------------- day 4: the physics ------------------------ */

test('day 4 quotes published figures, and computes the ones it shows', () => {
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

test('day 4 has four bands, each one a range the sources actually give', () => {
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

test('day 4 draws a different picture for each habit, because a branch count is not a shape', () => {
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

test('day 4\u2019s mass readout uses the right factor for the unit it prints', () => {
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
    assert.deepEqual(boxesOf(host).map(b => b.disabled), [true, true, true, true], 'with nothing openable');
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
  assert.equal(btnOf(host).textContent, '\u{1F384}', 'and it is a tree');
  const boxes = boxesOf(host);
  assert.equal(boxes.length, 4);
  assert.deepEqual(boxes.map(b => b.disabled), [false, true, true, true], 'only day one can be opened');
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
    [22, ['Train Track', 'SNOWY-CALC-1900-RIGHTSIDE', 'Day 23', 'Day 24'], 1],
    [23, ['Train Track', 'SNOWY-CALC-1900-RIGHTSIDE', 'Snowthrow', 'Day 24'], 2],
    [24, ['Train Track', 'SNOWY-CALC-1900-RIGHTSIDE', 'Snowthrow', 'Snow Physics'], 3]
  ];
  for (const [day, names, badgeIndex] of days) {
    clock.set(dec(day, 0, 0, 1));
    clock.fire();
    assert.equal(host.hidden, false, `the ${day}th`);
    assert.deepEqual(boxesOf(host).map(nameOf), names, `the ${day}th opens the right box`);
    assert.deepEqual(boxesOf(host).map(b => b.disabled), names.map((n, i) => i > badgeIndex),
      `and only the opened ones can be pressed`);
    assert.deepEqual(boxesOf(host).map(badgeOf).filter(Boolean), ['New today'], 'one badge, one arrival');
    assert.equal(badgeOf(boxesOf(host)[badgeIndex]), 'New today', `on the box that arrived on the ${day}th`);
  }
  clock.set(dec(GIFT_CHRISTMAS_DAY));
  clock.fire();
  assert.match(titleOf(host), /Merry Christmas/, 'Christmas Day says so');
  assert.deepEqual(boxesOf(host).map(b => b.disabled), [false, false, false, false], 'all four open');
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

test('opening a gift fetches the ciphertext from the site, decodes it and opens a tab', async () => {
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

test('a wrapped box does nothing when pressed, so nothing can be opened early', async () => {
  const { host, fetched } = mount(dec(GIFT_FIRST_DAY));
  btnOf(host).click();
  const wrapped = boxOf(host, 'snow-physics');
  assert.equal(wrapped.disabled, true, 'it is disabled, which is the real guard');
  wrapped.click();
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(fetched, [], 'and pressing it fetches nothing');
  assert.equal(saidOf(host), null, 'and says nothing');
});

test('a gift wrapped for another address is refused in a sentence a visitor can act on', async () => {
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

test('the tree is furniture on the page, mounted the way the countdown is', () => {
  const src = fs.readFileSync('app.js', 'utf8');
  assert.match(src, /^import \{ mountGiftTree \} from '\.\/event-gifts\.js';$/m, 'imported beside the countdown');
  assert.match(src, /<div class="gift-tree" id="gift-tree" data-no-i18n hidden><\/div>/,
    'a host in the corner, hidden until it has something to say, and not translated');
  assert.match(src, /function startGiftTree\(\) \{\n {2}if \(STANDALONE_TOOL\) return;\n/,
    'guarded the same way the countdown is, because a standalone tool has no corner');
  assert.match(src, /mountGiftTree\(\$\('#gift-tree'\)\);/, 'and mounted from that guard');
  assert.match(src, /^if \(!STANDALONE_TOOL\) \{ try \{ startGiftTree\(\); \} catch \{\} \}$/m,
    'started beside the countdown, where a failure cannot take the kitchen with it');
  const corner = src.indexOf('class="waffle-corner"');
  assert.ok(corner > -1 && src.indexOf('id="gift-tree"', corner) > corner,
    'and the host really is inside the corner');
  assert.ok(src.indexOf('id="gift-tree"') < src.indexOf('id="waffle-countdown"'),
    'above the countdown, so the tree is not hidden behind the clock');
});

test('the tree is styled for the corner it hangs in, including the three dark kitchens', () => {
  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /^\.gift-tree \{$/m);
  assert.match(css, /\.gift-tree-btn \{[\s\S]{0,400}pointer-events: auto/,
    'the corner is pointer-events:none, so anything pressable has to opt back in');
  assert.match(css, /\.gift-tree-panel \{[\s\S]{0,600}pointer-events: auto/, 'including the panel');
  assert.match(css, /\.gift-tree-panel \{[\s\S]{0,600}bottom: calc\(100% \+ 9px\)/,
    'anchored above the button, because the corner is at the bottom of the screen');
  assert.match(css, /\.gift-box:disabled \{/, 'a wrapped box looks wrapped');
  assert.match(css, /\.gift-box\.is-open \{/, 'and an open one looks open');
  assert.match(css, /\.gift-tree\[data-gift-note\]::after \{\n {2}content: attr\(data-gift-note\);/,
    'the note is an attribute, so a redraw cannot lose it mid-sentence');
  for (const theme of ['midnight', 'espresso', 'sesame']) {
    assert.match(css, new RegExp(`html\\[data-kitchen-theme="${theme}"\\] \\.gift-tree-btn`),
      `${theme} is a dark kitchen and needs the countdown's shadow override too`);
  }
  // Pinned elsewhere, and checked here because this change is what would break it.
  assert.equal((css.match(/@media \(prefers-reduced-motion: reduce\)/g) || []).length, 7,
    'the tree adds no animation and therefore no reduced-motion block');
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
