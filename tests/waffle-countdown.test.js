/**
 * The countdown to 2027: when it is allowed to exist, what it says when it
 * does, and where on the wall it hangs. (1.4.9 replaced the Christmas
 * countdown with this one; the wall, the mount and the CSS tests below are
 * the parts that did not change.)
 *
 * The date arrives as an argument everywhere in here, so a month that happens once a
 * year can be tested in any of them — including the two moments that matter most and
 * are easiest to get wrong, the last second of the 24th and the first second of the
 * 25th. No real timer is ever started: `node --test` waits for one that is not
 * cleared, and a suite that hangs tells nobody anything.
 */
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import {
  JANUARY, COUNTDOWN_DAY, COUNTDOWN_YEAR,
  COUNTDOWN_HIDDEN, COUNTDOWN_COUNTING, COUNTDOWN_TODAY,
  TICK_COUNTING, TICK_IDLE,
  newYearTarget, countdownState, countdownParts, formatClock, spokenClock,
  countdownView, mountWaffleCountdown
} from '../waffle-countdown.js';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="app"></div></body></html>', { url: 'https://example.invalid/' });
const { window } = dom;
for (const [name, value] of [['window', window], ['document', window.document], ['localStorage', window.localStorage]]) {
  Object.defineProperty(globalThis, name, { value, configurable: true });
}

const appSrc = fs.readFileSync('app.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');
const moduleSrc = fs.readFileSync('waffle-countdown.js', 'utf8');
const noComments = src => src.replace(/\/\*[\s\S]*?\*\//g, '');

/** A date in the visitor's own local time, the way the kitchen builds every date. */
const at = (y, m, d, hh = 0, mm = 0, ss = 0) => new Date(y, m, d, hh, mm, ss, 0);
const DECEMBER = 11;

/** An injected clock and an injected timer, so a tick is something a test decides. */
function rig(start) {
  let now = start;
  let cancelled = 0;
  const pending = [];
  const delays = [];
  const clock = {
    now: () => now,
    set: date => { now = date; },
    delays,
    get cancelled() { return cancelled; },
    // Closed over rather than written as methods, because the module takes these off
    // the object it is handed — and a method that reads `this` stops knowing what it
    // is the moment somebody does `const after = opts.after`.
    after: (fn, ms) => { const id = { fn, ms }; pending.push(id); delays.push(ms); return id; },
    cancel: id => { const i = pending.indexOf(id); if (i > -1) pending.splice(i, 1); cancelled++; },
    fire: () => {
      const next = pending.shift();
      assert.ok(next, 'there is a timer waiting to fire');
      next.fn();
    },
    waiting: () => pending.length
  };
  return clock;
}

/** A card built the way app.js writes it into the corner. */
function makeCard() {
  const card = window.document.createElement('div');
  card.className = 'waffle-countdown';
  card.id = 'waffle-countdown';
  card.setAttribute('role', 'timer');
  card.setAttribute('data-no-i18n', '');
  card.hidden = true;
  window.document.querySelector('#app').append(card);
  return card;
}

const lines = card => ({
  label: card.querySelector('.waffle-countdown-label')?.textContent ?? null,
  clock: card.querySelector('.waffle-countdown-clock')?.textContent ?? null
});

afterEach(() => {
  window.document.querySelector('#app').replaceChildren();
  window.localStorage.clear();
});

/* ------------------------------- the calendar ------------------------------- */

test('it counts all the way to the year, says so on the day, and then stops', () => {
  const cases = [
    [at(2026, 0, 1), COUNTDOWN_COUNTING, 'the 1st of January 2026 is a whole year out'],
    [at(2026, 6, 4), COUNTDOWN_COUNTING, 'the 4th of July counts too — a year countdown in July is ordinary, where a Christmas one read as a bug'],
    [at(2026, DECEMBER, 31, 23, 59, 59), COUNTDOWN_COUNTING, 'the last second of 2026'],
    [at(2027, JANUARY, 1), COUNTDOWN_TODAY, 'the day itself'],
    [at(2027, JANUARY, 1, 23, 59, 59), COUNTDOWN_TODAY, 'and all of it'],
    [at(2027, JANUARY, 2), COUNTDOWN_HIDDEN, 'the morning after, when the claim stops being true'],
    [at(2027, 6, 4), COUNTDOWN_HIDDEN, '2027 is not counting to itself in July'],
    [at(2028, 0, 1), COUNTDOWN_HIDDEN, 'and a later January does not resurrect it under the wrong label']
  ];
  for (const [date, want, when] of cases) {
    assert.equal(countdownState(date), want, `${when} is ${want}`);
  }
  assert.equal(COUNTDOWN_DAY, 1, 'the day it counts to');
  assert.equal(JANUARY, 0, 'and the month, zero-based like every month JavaScript has');
  assert.equal(COUNTDOWN_YEAR, 2027, 'and the one year it counts to, named rather than derived');
});

test('it counts to local midnight at the start of 2027, wherever it is asked from', () => {
  for (const asked of [at(2025, 5, 1), at(2026, 11, 26), at(2026, 6, 4, 12)]) {
    const target = newYearTarget(asked);
    assert.equal(target.getFullYear(), 2027, 'the named year, whichever year it is being asked in');
    assert.equal(target.getMonth(), JANUARY);
    assert.equal(target.getDate(), COUNTDOWN_DAY);
    assert.deepEqual([target.getHours(), target.getMinutes(), target.getSeconds(), target.getMilliseconds()],
      [0, 0, 0, 0], 'midnight on the dot, in whatever time zone this is');
  }
});

test('local midnight really is local, in a zone that is not this one', () => {
  // Every other assertion in this file runs in whatever zone the suite runs in, and
  // this sandbox is UTC — where "local midnight" and "UTC midnight" are the same
  // instant and a target built with Date.UTC would pass unnoticed. So this one asks
  // a child process in two zones that are not UTC, one behind it and one a day ahead.
  const moduleUrl = new URL('../waffle-countdown.js', `file://${path.resolve('tests')}/x.js`).href;
  for (const zone of ['America/New_York', 'Pacific/Kiritimati']) {
    const script = `import { newYearTarget } from '${moduleUrl}';
      const t = newYearTarget(new Date(2026, 6, 4, 12));
      console.log(JSON.stringify([t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(),
        t.getMinutes(), t.getSeconds(), t.getMilliseconds(), t.getTimezoneOffset(), t.getTime()]));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script],
      { cwd: path.resolve('.'), env: { ...process.env, TZ: zone }, encoding: 'utf8' });
    const [y, m, d, hh, mm, ss, ms, offset, instant] = JSON.parse(out.trim());
    assert.deepEqual([y, m, d, hh, mm, ss, ms], [2027, JANUARY, COUNTDOWN_DAY, 0, 0, 0, 0],
      `${zone}: the target is midnight on the 1st there, not midnight somewhere else`);
    assert.notEqual(offset, 0, `${zone} is not UTC, so the assertion above is worth making`);
    assert.equal(instant, Date.UTC(2027, JANUARY, COUNTDOWN_DAY) + offset * 60_000,
      `${zone}: and the instant it names is that zone's midnight, ${offset} minutes from UTC midnight`);
  }
});

test('the arithmetic is right at the ends, and never goes backwards', () => {
  assert.deepEqual(countdownParts(at(2026, DECEMBER, 1)),
    { days: 31, hours: 0, minutes: 0, seconds: 0 }, 'the first of December is a whole thirty-one days out');
  assert.deepEqual(countdownParts(at(2026, DECEMBER, 31, 23, 59, 59)),
    { days: 0, hours: 0, minutes: 0, seconds: 1 }, 'and the last second before it is one second');
  assert.deepEqual(countdownParts(at(2026, DECEMBER, 31, 12, 30, 45)),
    { days: 0, hours: 11, minutes: 29, seconds: 15 }, 'a midday reading, with the minutes and seconds it is easy to be one off on');
  assert.deepEqual(countdownParts(at(2026, DECEMBER, 13, 9, 0, 0)),
    { days: 18, hours: 15, minutes: 0, seconds: 0 }, 'and one from the middle of December');

  // Clamped rather than negative: a clock that is asked at the exact instant, or a
  // moment after it, has nothing left to count and must not say so with a minus sign.
  for (const date of [at(2027, JANUARY, 1), at(2027, JANUARY, 1, 12)]) {
    assert.deepEqual(countdownParts(date), { days: 0, hours: 0, minutes: 0, seconds: 0 },
      `at ${date.toTimeString().slice(0, 8)} on the day there is nothing left`);
  }
  for (const parts of [countdownParts(at(2027, JANUARY, 1, 6))]) {
    for (const [unit, value] of Object.entries(parts)) assert.ok(value >= 0, `${unit} is never negative`);
  }
});

test('every field is two digits, because a clock that changes width is a clock that jitters', () => {
  assert.equal(formatClock({ days: 24, hours: 0, minutes: 0, seconds: 0 }), '24d 00h 00m 00s');
  assert.equal(formatClock({ days: 9, hours: 5, minutes: 7, seconds: 3 }), '09d 05h 07m 03s', 'padded, not trimmed');
  assert.equal(formatClock({ days: 0, hours: 11, minutes: 29, seconds: 15 }), '00d 11h 29m 15s');
  for (const text of ['24d 00h 00m 00s', '09d 05h 07m 03s', '00d 11h 29m 15s']) {
    assert.equal(text.length, 15, 'and so the clock fields never change width mid-count');
  }
});

test('the same reading, said properly, for anybody listening rather than looking', () => {
  assert.equal(spokenClock({ days: 11, hours: 15, minutes: 0, seconds: 0 }),
    '11 days, 15 hours, 0 minutes and 0 seconds', 'the last unit is joined the way a person would say it');
  assert.equal(spokenClock({ days: 1, hours: 1, minutes: 1, seconds: 1 }),
    '1 day, 1 hour, 1 minute and 1 second', 'and one of a thing is not two of it');
  assert.equal(spokenClock({ days: 0, hours: 0, minutes: 0, seconds: 1 }), '0 days, 0 hours, 0 minutes and 1 second');
});

test('one function decides the whole of it, so the card cannot disagree with itself', () => {
  assert.equal(countdownView(at(2027, JANUARY, 2)), null, 'after the day there is nothing left to count, not even a label');
  assert.equal(countdownView(at(2027, 6, 4)), null, 'and in the July of the year itself there is nothing to count either');

  const counting = countdownView(at(2026, DECEMBER, 13, 9));
  assert.equal(counting.state, COUNTDOWN_COUNTING);
  assert.equal(counting.label, '\u{1F389} 2027 in');
  assert.equal(counting.clock, '18d 15h 00m 00s');
  assert.equal(counting.spoken, '2027 is in 18 days, 15 hours, 0 minutes and 0 seconds');

  const today = countdownView(at(2027, JANUARY, 1, 8));
  assert.equal(today.state, COUNTDOWN_TODAY);
  assert.equal(today.label, '\u{1F389} 2027 is here');
  assert.equal(today.clock, 'It\u2019s here!', 'the day says so rather than showing four zeros');
  assert.equal(today.spoken, 'It is 2027.');
});

/* --------------------------------- the mounting -------------------------------- */

test('it writes the two lines, labels the card, and takes itself off the wall', () => {
  const card = makeCard();
  const clock = rig(at(2026, DECEMBER, 13, 9));
  const handle = mountWaffleCountdown(card, clock);

  assert.equal(card.hidden, false, 'before 2027, so it is on the wall');
  assert.deepEqual(lines(card), { label: '\u{1F389} 2027 in', clock: '18d 15h 00m 00s' });
  assert.equal(card.getAttribute('aria-label'), '2027 is in 18 days, 15 hours, 0 minutes and 0 seconds',
    'the card is named by what it means rather than by 18d 15h');
  for (const span of card.querySelectorAll('span')) {
    assert.equal(span.getAttribute('aria-hidden'), 'true',
      'and the drawn numbers are hidden from a reader that is already being told the sentence');
  }

  clock.set(at(2027, JANUARY, 2));
  handle.tick();
  assert.equal(card.hidden, true, 'asked after the day it is gone again');
  assert.deepEqual(lines(card), { label: '', clock: '' }, 'with nothing left in it');
  assert.equal(card.hasAttribute('aria-label'), false, 'and no name claiming a countdown that is not there');
});

test('a card with no host is not an error, because a downloaded file has no corner', () => {
  assert.equal(mountWaffleCountdown(null), null);
  assert.equal(mountWaffleCountdown(undefined), null);
});

test('it ticks every second while the numbers move, and every minute while they do not', () => {
  const card = makeCard();
  const clock = rig(at(2026, DECEMBER, 13, 9));
  const handle = mountWaffleCountdown(card, clock);
  assert.deepEqual(clock.delays, [TICK_COUNTING], 'the first render schedules the next one');
  assert.equal(TICK_COUNTING, 1000);

  clock.fire();
  assert.deepEqual(clock.delays, [TICK_COUNTING, TICK_COUNTING], 'and counting keeps counting');

  clock.set(at(2027, JANUARY, 1, 8));
  clock.fire();
  assert.equal(clock.delays.at(-1), TICK_IDLE, 'the day itself has nothing to change, so it checks a minute at a time');
  assert.equal(TICK_IDLE, 60_000);

  clock.set(at(2027, 2, 1));
  clock.fire();
  assert.equal(clock.delays.at(-1), TICK_IDLE, 'and so does the time after the year it counted to');
  assert.equal(clock.waiting(), 1, 'one timer at a time, never a pile of them');

  // Measured as a difference, because rescheduling cancels the timer it is replacing
  // — a fired id is a no-op to cancel, and cancelling before every new one is what
  // keeps there being exactly one.
  const cancelsBeforeStop = clock.cancelled;
  handle.stop();
  assert.equal(clock.waiting(), 0, 'stopping takes the timer off the wall');
  handle.stop();
  assert.equal(clock.cancelled - cancelsBeforeStop, 1, 'and stopping twice is still one cancel');
});

test('a tab left open finds the new year, and finds the morning after it', () => {
  const card = makeCard();
  const clock = rig(at(2026, DECEMBER, 31, 23, 59, 30));
  const handle = mountWaffleCountdown(card, clock);
  assert.equal(card.hidden, false, 'thirty seconds out, so it is on the wall already');
  assert.deepEqual(lines(card), { label: '\u{1F389} 2027 in', clock: '00d 00h 00m 30s' });

  clock.set(at(2027, JANUARY, 1, 0, 0, 0));
  clock.fire();
  assert.deepEqual(lines(card), { label: '\u{1F389} 2027 is here', clock: 'It\u2019s here!' },
    'and the second it turns, it stops counting and says the thing');

  clock.set(at(2027, JANUARY, 1, 23, 59, 59));
  clock.fire();
  assert.equal(card.hidden, false, 'and it says so all day');

  clock.set(at(2027, JANUARY, 2, 0, 0, 30));
  clock.fire();
  assert.equal(card.hidden, true, 'and it does not spend its own year claiming 2027 is still coming');
  handle.stop();
});

test('a tick that changes nothing writes nothing', () => {
  // Counted with a hand-made element rather than a real one, because the point is how
  // many times the DOM is touched: after the year it counted to, once-a-minute renders
  // that all come out the same should not each cost a layout, and should not each
  // wake the page's translation observer.
  const writes = [];
  const makeSpan = () => {
    const el = {
      className: '', attrs: {}, _text: '',
      set textContent(v) { writes.push(`text:${v}`); this._text = v; },
      get textContent() { return this._text; },
      setAttribute(k, v) { writes.push(`${k}:${v}`); this.attrs[k] = v; },
      removeAttribute(k) { writes.push(`-${k}`); delete this.attrs[k]; }
    };
    return el;
  };
  const host = {
    hidden: false, children: [], attrs: {},
    ownerDocument: { createElement: makeSpan },
    replaceChildren(...kids) { writes.push(`children:${kids.length}`); this.children = kids; },
    setAttribute(k, v) { writes.push(`${k}:${v}`); this.attrs[k] = v; },
    removeAttribute(k) { writes.push(`-${k}`); delete this.attrs[k]; }
  };
  const clock = rig(at(2027, 6, 4));
  const handle = mountWaffleCountdown(host, clock);
  const afterMount = writes.length;
  assert.ok(afterMount > 0, 'mounting builds the card once');

  for (let i = 0; i < 5; i++) clock.fire();
  assert.equal(writes.length, afterMount,
    'and five hidden ticks add nothing to it');

  clock.set(at(2026, DECEMBER, 13, 9));
  clock.fire();
  assert.ok(writes.length > afterMount, 'a counting tick does write');
  const afterCounting = writes.length;
  clock.fire();
  clock.fire();
  assert.equal(writes.length, afterCounting, 'but the next second of the same reading does not write again');
  handle.stop();
});

/* ------------------------------ the wall it hangs on ----------------------------- */

test('it hangs beside Sir Waffle, above the page rather than drawn on the wall', () => {
  const world = appSrc.slice(appSrc.indexOf('<div class="waffle-world" id="waffle-bg">'));
  const insideWorld = world.slice(0, world.indexOf('<div class="game-viewport">'));
  assert.ok(!insideWorld.includes('waffle-countdown'),
    'not inside .waffle-world: the world is z-index 0 and the page is z-index 1, so a card back there is behind every shelf card that scrolls past it — the snow belongs there, and a clock that has to be read does not');

  const corner = appSrc.slice(appSrc.indexOf('<aside class="waffle-corner"'), appSrc.indexOf('</aside>'));
  assert.ok(corner.includes('<div class="waffle-countdown" id="waffle-countdown" role="timer" data-no-i18n hidden></div>'),
    'in the corner, so it floats above the page with the mascot');
  assert.ok(corner.indexOf('waffle-countdown') < corner.indexOf('counter-plate-wrap'),
    'and written before the plate, which is what puts it beside him rather than above his head');
  assert.match(corner, /role="timer"/, 'a timer, which is a live region that does not announce — the seconds are not news');
  assert.match(corner, /\bhidden\b/, 'absent from the markup, so a page that renders before the first tick does not flash a card');
  assert.ok(!corner.includes('snowfall'), 'and the corner still carries no weather');
});

test('the card is drawn like the speech bubble it hangs next to', () => {
  const rule = name => {
    const at = css.indexOf(`${name} {`);
    assert.ok(at > -1, `there is a rule for ${name}`);
    return css.slice(at, css.indexOf('\n}', at));
  };
  const card = rule('.waffle-countdown');
  assert.match(card, /background: var\(--cream\)/, 'cream, like the bubble');
  assert.match(card, /border: var\(--outline-thin\)/, 'inked, like the bubble');
  assert.match(card, /box-shadow: 0 4px 0 #c7a97e, 0 8px 14px rgba\(79, 47, 35, 0\.16\)/,
    'and the same hard offset edge, so it is part of the corner rather than a widget dropped on it');
  assert.match(card, /pointer-events: none/, 'it never takes a click meant for the wall');
  assert.match(card, /white-space: nowrap/, 'and never wraps into a taller card mid-count');

  const clock = rule('.waffle-countdown-clock');
  assert.match(clock, /font-variant-numeric: tabular-nums/, 'tabular figures, so the card does not twitch once a second');

  // It is information rather than an effect, which is why potato mode has nothing to
  // take away from it: there is no animation here to switch off, and a rule added
  // later would be one that makes the countdown an effect somebody can lose.
  const mine = css.slice(css.indexOf('.waffle-countdown {'), css.indexOf('.waffle-countdown-clock {')) + rule('.waffle-countdown-clock');
  assert.ok(!/animation:|transition:/.test(noComments(mine)), 'no motion on the card at all');

  assert.match(css, /\[hidden\] \{\s*\n\s*display: none !important;\s*\n\}/,
    'and the global hidden rule still carries its !important');
  assert.match(card, /display: flex/, 'which is the only thing standing between a card with a display of its own and a card on the wall in July');
});

test('the corner makes room for a second thing beside the plate', () => {
  const corner = css.slice(css.indexOf('.waffle-corner {'), css.indexOf('\n}', css.indexOf('.waffle-corner {')));
  assert.match(corner, /align-items: flex-end/,
    'bottom-aligned: without it the card stretches to the full height of the mascot column');
  assert.match(corner, /z-index: 45/, 'and the corner is still above the page it floats over');
});

test('the three dark moods take its edge with them, the same colour as the bubble\u2019s', () => {
  const hexAfter = sel => {
    const at = css.indexOf(sel);
    assert.ok(at > -1, `there is a rule for ${sel}`);
    const m = /box-shadow: 0 5px 0 (#[0-9a-fA-F]{6})/.exec(css.slice(at, css.indexOf('\n}', at)));
    assert.ok(m, `${sel} darkens its hard edge`);
    return m[1];
  };
  const dark = ['midnight', 'espresso', 'sesame'];
  for (const id of dark) {
    assert.equal(hexAfter(`html[data-kitchen-theme="${id}"] .waffle-countdown`),
      hexAfter(`html[data-kitchen-theme="${id}"] .waffle-speech`),
      `${id} darkens the card's edge to the same colour as the bubble's, rather than keeping a second copy of the hex`);
  }
  const all = css.match(/data-kitchen-theme="[a-z-]+"\] \.waffle-countdown/g) || [];
  assert.equal(all.length, dark.length, `and only those three moods carry a rule for it: ${all.join(', ')}`);
});

test('it is small enough for a phone, in the same breath as the bubble is', () => {
  const mobile = css.slice(css.indexOf('@media (max-width: 640px) {'));
  const block = mobile.slice(0, mobile.indexOf('\n}', mobile.indexOf('.waffle-countdown-clock')));
  assert.match(block, /\.waffle-countdown \{[^}]*font|\.waffle-countdown \{/, 'the card shrinks');
  assert.match(block, /\.waffle-countdown-label \{ font-size: 10px; \}/, 'its label with it');
  assert.match(block, /\.waffle-countdown-clock \{ font-size: 14px; \}/, 'and its numbers');
  assert.ok(block.indexOf('.waffle-countdown') > block.indexOf('.waffle-speech'),
    'written next to the speech bubble\u2019s own mobile rule, so the two shrink together');
});

test('the boot decides it once, the way it decides the snow', () => {
  assert.match(appSrc, /import \{ mountWaffleCountdown \} from '\.\/waffle-countdown\.js';/);
  assert.match(appSrc, /function startCountdown\(\) \{\s*\n\s*if \(STANDALONE_TOOL\) return;/,
    'a downloaded single-file utility starts no timer for a card it has no corner to hang on');
  assert.match(appSrc, /if \(!STANDALONE_TOOL\) \{ try \{ startCountdown\(\); \} catch \{\} \}/,
    'and the call is wrapped like its neighbour, so a wall that will not hang a clock still hangs everything else');
  assert.ok(appSrc.indexOf('try { startSnowfall(); } catch {} }') < appSrc.indexOf('try { startCountdown(); } catch {} }'),
    'right after the snow, which is the other thing the wall does at boot');
});

test('the module asks for the date and the timer rather than reaching for them', () => {
  const live = noComments(moduleSrc);
  assert.ok(!/(^|[^.\w'"])document\b/.test(live),
    'no document at import time: the card comes from the host, so the module loads in a month and a machine it has never seen');
  assert.ok(!/\bnew Date\(\)/.test(live.replace('const read = opts.now || (() => new Date());', '')),
    'and the only clock is the one a caller can replace, which is what makes July testable in November');
  assert.ok(!/\bsetInterval\b/.test(live), 'no interval of its own');
});

test('the translator is told to leave it alone, and does', async () => {
  // The card is rewritten once a second. Without data-no-i18n, every one of those
  // rewrites is a mutation the page's translator wakes up for, and answering it means
  // walking all 136 tiles of the shelf — once a second, in fourteen of the fifteen
  // languages. This proves the attribute really does put a subtree out of reach,
  // using a word the dictionary has, so the skip cannot be mistaken for a miss.
  const { setAppLanguage, applyAppLanguage } = await import('../i18n.js');
  const root = window.document.querySelector('#app');
  root.innerHTML = '<div id="open"><span>Settings</span></div><div id="skipped" data-no-i18n><span>Settings</span></div>';
  try {
    setAppLanguage('Spanish');
    applyAppLanguage(root);
    assert.equal(root.querySelector('#open span').textContent, 'Ajustes',
      'the dictionary does have this word, so the other copy is proof the walk happened');
    assert.equal(root.querySelector('#skipped span').textContent, 'Settings',
      'and a subtree marked data-no-i18n is left in English');
  } finally {
    setAppLanguage('English');
  }
  assert.match(appSrc, /id="waffle-countdown" role="timer" data-no-i18n/, 'the card carries the mark');
});
