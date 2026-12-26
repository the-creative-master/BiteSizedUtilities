/**
 * The countdown to the new year, and the rule for when it is allowed to show.
 *
 * This card used to count to the 25th of December and only appear during that month.
 * It now counts to the first of January, and the year it announces is read from the
 * calendar rather than written down: on the wall today it says 2027, and it will say
 * 2028 without anybody editing this file, because a card that names a year it did not
 * compute is a card that quietly becomes wrong on the 1st of January.
 *
 * It is December-only on purpose, for the same reason the Christmas version was. The
 * rest of the kitchen's weather is decoration — the snow falls all year because snow is
 * what the wall looks like, and a decoration that is only true for one month would have
 * to be taken down and put back up. A countdown is not decoration, it is a claim about
 * the calendar, and the same claim made in June is a number so large it reads as a
 * mistake rather than as a fact. So the wall keeps its weather and this keeps to its
 * month: it appears on the first of December, counts down to the moment the new year
 * starts where the visitor is, says so on the day, and is gone again on the 2nd, because
 * a countdown to something that already happened is not a countdown.
 *
 * Which midnight is the visitor's own. The target is local midnight on the 1st of
 * January, so it runs out when their new year starts and not when somebody else's does —
 * a kitchen that announced the year ninety minutes early for one time zone and ninety
 * minutes late for another would be wrong twice, and this one is a clock about an event
 * that happens at a different moment for every person watching it.
 *
 * The counting is of real elapsed time rather than of calendar arithmetic, which only
 * differs on the one or two days a year when a clock shifts for daylight saving. On
 * those days the numbers stay honest about how much time is left, which is what a
 * countdown is for, rather than about how many midnights are between here and there.
 *
 * Nothing in here reaches for `document`, for storage or for a clock of its own: the
 * date arrives as an argument, and the interval is injected. A module that reads the
 * current time when it is imported cannot be tested in any month but this one, and a
 * module that starts its own interval cannot be tested at all — `node --test` waits
 * for a timer that never gets cleared.
 */

/** Zero-based, like every month JavaScript has ever used. */
export const DECEMBER = 11;
export const JANUARY = 0;
/** The day the new year starts, and the day this card says "it is here". */
export const NEW_YEAR_DAY = 1;

/** The three things this element is allowed to be doing. */
export const COUNTDOWN_HIDDEN = 'hidden';
export const COUNTDOWN_COUNTING = 'counting';
export const COUNTDOWN_TODAY = 'today';

/** A second while it is counting, a minute otherwise — see `schedule`. */
export const TICK_COUNTING = 1000;
export const TICK_IDLE = 60_000;

/**
 * Local midnight on the 1st of January *after* `now`.
 *
 * Always next year's, never this year's: in December the new year has not arrived, and
 * on the 1st of January a target of `now.getFullYear()` would already be in the past,
 * which `countdownParts` would clamp to zero and print as `00d 00h 00m 00s` forever.
 * The 1st is handled by `countdownState` returning `today` instead of counting, so this
 * never has to choose between two midnights.
 */
export function newYearTarget(now) {
  return new Date(now.getFullYear() + 1, JANUARY, NEW_YEAR_DAY, 0, 0, 0, 0);
}

/**
 * Which of the three states this date falls in.
 *
 * January the 1st is the day itself. January the 2nd to December the 30th are hidden:
 * a number in the three hundreds reads as a bug rather than as a fact, and by February
 * the page has stopped being about the turn of the year anyway.
 */
export function countdownState(now) {
  const month = now.getMonth();
  if (month === DECEMBER) return COUNTDOWN_COUNTING;
  if (month === JANUARY && now.getDate() === NEW_YEAR_DAY) return COUNTDOWN_TODAY;
  return COUNTDOWN_HIDDEN;
}

/** Days, hours, minutes and seconds left, never negative and never past a day each. */
export function countdownParts(now) {
  const ms = Math.max(0, newYearTarget(now).getTime() - now.getTime());
  return {
    days: Math.floor(ms / 86_400_000),
    hours: Math.floor(ms / 3_600_000) % 24,
    minutes: Math.floor(ms / 60_000) % 60,
    seconds: Math.floor(ms / 1000) % 60
  };
}

/**
 * The numbers as they are drawn. Every field is two digits, because a clock whose
 * width changes once a second is a clock that jitters, and the stylesheet's
 * tabular figures only help if the digit count does not move either. Thirty-one days
 * is the largest the first field can be, so two digits always covers it.
 */
export function formatClock(parts) {
  const two = n => String(n).padStart(2, '0');
  return `${two(parts.days)}d ${two(parts.hours)}h ${two(parts.minutes)}m ${two(parts.seconds)}s`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The same reading said properly, for a screen reader: `12d 08h 44m 19s` is quick to
 * look at and slow to listen to.
 */
export function spokenClock(parts) {
  return [
    plural(parts.days, 'day'), plural(parts.hours, 'hour'),
    plural(parts.minutes, 'minute'), plural(parts.seconds, 'second')
  ].join(', ').replace(/, ([^,]+)$/, ' and $1');
}

/**
 * What the card should be showing at `now`, or null when it should be showing nothing.
 *
 * One function decides the whole of it — whether the card is on the wall, what it
 * says, and what a screen reader hears — so that the three cannot drift apart into a
 * card that is hidden but still labelled, or labelled for yesterday.
 *
 * The year in both labels is computed from `newYearTarget`, which is the only place the
 * number is worked out. Hardcoding 2027 here would mean a card that says 2027 for all of
 * December 2027, announcing a year that has already happened.
 */
export function countdownView(now) {
  const state = countdownState(now);
  if (state === COUNTDOWN_HIDDEN) return null;
  if (state === COUNTDOWN_TODAY) {
    return {
      state,
      year: now.getFullYear(),
      label: `\u{1F386} Happy ${now.getFullYear()}!`,
      clock: 'The year is here.',
      spoken: `It is ${now.getFullYear()}, New Year\u2019s Day.`
    };
  }
  const parts = countdownParts(now);
  const year = newYearTarget(now).getFullYear();
  return {
    state,
    year,
    label: `\u{1F386} ${year} in`,
    clock: formatClock(parts),
    spoken: `${year} is in ${spokenClock(parts)}`
  };
}

/**
 * Puts the countdown on the wall and keeps it right.
 *
 * Returns the handle a caller needs to stop it, and the one a test needs to drive it:
 * `tick()` renders once without waiting for a timer. The interval is a self-scheduling
 * timeout rather than a `setInterval`, so the delay can follow the state — a second
 * while the numbers are moving, a minute while they are not. A tab left open across
 * midnight into December still finds the countdown within a minute of it becoming
 * true, and one left open past midnight on the 1st of January stops claiming the new
 * year is still coming without anybody reloading, and neither of those costs a wake-up
 * every second for the eleven months in between.
 *
 * `host` missing is not an error: a downloaded single-file utility has no Sir Waffle
 * and therefore no corner to hang this beside, and the caller should not have to know
 * that before it asks.
 */
export function mountWaffleCountdown(host, opts = {}) {
  if (!host) return null;
  const read = opts.now || (() => new Date());
  const after = opts.after || ((fn, ms) => setTimeout(fn, ms));
  const cancel = opts.cancel || (id => clearTimeout(id));

  let timer = null;
  let written = null;
  let doc = host.ownerDocument;

  /** The card's two lines, built once and then only written to. */
  const label = doc.createElement('span');
  label.className = 'waffle-countdown-label';
  label.setAttribute('aria-hidden', 'true');
  const clock = doc.createElement('span');
  clock.className = 'waffle-countdown-clock';
  clock.setAttribute('aria-hidden', 'true');
  host.replaceChildren(label, clock);

  function schedule(state) {
    if (timer !== null) { cancel(timer); timer = null; }
    timer = after(tick, state === COUNTDOWN_COUNTING ? TICK_COUNTING : TICK_IDLE);
  }

  function tick() {
    const view = countdownView(read());
    // Compared before it is written, so a tick that changes nothing touches nothing:
    // eleven months of once-a-minute renders that all come out the same should not
    // each cost a layout, and should not each wake the page's translation observer.
    const next = view ? `${view.label}\u0000${view.clock}\u0000${view.spoken}` : '';
    if (next !== written) {
      written = next;
      if (view) {
        label.textContent = view.label;
        clock.textContent = view.clock;
        host.setAttribute('aria-label', view.spoken);
      } else {
        label.textContent = '';
        clock.textContent = '';
        host.removeAttribute('aria-label');
      }
    }
    // Set every tick rather than only when the text changed, because `hidden` is what
    // makes the card absent and a card that is absent for the wrong reason is a card
    // that shows in July.
    host.hidden = !view;
    schedule(view?.state ?? COUNTDOWN_HIDDEN);
  }

  tick();
  return { tick, stop() { if (timer !== null) { cancel(timer); timer = null; } } };
}
