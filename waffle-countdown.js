/**
 * The countdown to 2027, and the rule for when it is allowed to show.
 *
 * It replaced the Christmas countdown in 1.4.9, and the rule changed with the
 * date it counts to. The old card was December-only on purpose: a claim about
 * the 25th made in March is a number so large it reads as a mistake. A claim
 * about the 1st of January is different — "2027 is in 312 days" is an ordinary
 * thing to know in March, and a year countdown that only appears in its own
 * last week would be a countdown to a thing already arrived at. So this one
 * shows from whenever it is asked until the moment the year starts, says so
 * on the day, and is gone on the 2nd, because a countdown to a year that has
 * already begun is a countdown to nothing.
 *
 * The year is a constant rather than `now.getFullYear() + 1`. The old card
 * counted to the 25th of the year it was asked in because Christmas is in
 * every year; this one counts to one named year, and the day after it stops
 * counting instead of silently rolling on to count to 2028 under a label
 * that says 2027. When the kitchen wants the next year it gets a new
 * constant and a new release, in that order — the same way every other
 * number in this repository that names a year got there.
 *
 * Which midnight is the visitor's own. The target is local midnight on the
 * 1st of January 2027, so it runs out when their new year starts and not
 * when somebody else's does — a kitchen that announced 2027 nine hours
 * early for one time zone and nine hours late for another would be wrong
 * twice.
 *
 * The counting is of real elapsed time rather than of calendar arithmetic,
 * which only differs on the one or two days a year when a clock shifts for
 * daylight saving. On those days the numbers stay honest about how much
 * time is left, which is what a countdown is for, rather than about how
 * many midnights are between here and there.
 *
 * Nothing in here reaches for `document`, for storage or for a clock of its
 * own: the date arrives as an argument, and the interval is injected. A
 * module that reads the current time when it is imported cannot be tested
 * in any month but this one, and a module that starts its own interval
 * cannot be tested at all — `node --test` waits for a timer that never
 * gets cleared.
 */

/** Zero-based, like every month JavaScript has ever used. */
export const JANUARY = 0;
/** The day the count runs out, and the year it runs out in. */
export const COUNTDOWN_DAY = 1;
export const COUNTDOWN_YEAR = 2027;

/** The three things this element is allowed to be doing. */
export const COUNTDOWN_HIDDEN = 'hidden';
export const COUNTDOWN_COUNTING = 'counting';
export const COUNTDOWN_TODAY = 'today';

/** A second while it is counting, a minute otherwise — see `schedule`. */
export const TICK_COUNTING = 1000;
export const TICK_IDLE = 60_000;

/**
 * Local midnight on the 1st of January of the year being counted to.
 *
 * The argument is kept even though the year no longer comes from it: every
 * caller already has a `now` in hand, and a target taken from the same
 * clock the state is read from cannot disagree with it about which side
 * of midnight the kitchen is on.
 */
export function newYearTarget(now) {
  void now;
  return new Date(COUNTDOWN_YEAR, JANUARY, COUNTDOWN_DAY, 0, 0, 0, 0);
}

/**
 * Which of the three states this date falls in.
 *
 * Before the target it is counting, on the 1st of January 2027 it is the
 * day itself, and after that it is hidden rather than counting down to a
 * year the label does not name: the card is a claim about 2027, and it
 * stops making the claim when the claim stops being true.
 */
export function countdownState(now) {
  const target = newYearTarget(now);
  if (now.getTime() < target.getTime()) return COUNTDOWN_COUNTING;
  if (now.getFullYear() === COUNTDOWN_YEAR && now.getMonth() === JANUARY && now.getDate() === COUNTDOWN_DAY) {
    return COUNTDOWN_TODAY;
  }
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
 * The numbers as they are drawn. The clock fields are two digits, because a
 * clock whose width changes once a second is a clock that jitters, and the
 * stylesheet's tabular figures only help if the digit count does not move
 * either. The day field is not padded to a fixed width beyond that minimum:
 * counting to a named January from any month means the number runs to
 * three digits by the spring, and padding it to three would put a leading
 * zero in front of December's perfectly ordinary `06`.
 */
export function formatClock(parts) {
  const two = n => String(n).padStart(2, '0');
  return `${two(parts.days)}d ${two(parts.hours)}h ${two(parts.minutes)}m ${two(parts.seconds)}s`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The same reading said properly, for a screen reader: `12d 08h 44m 19s` is
 * quick to look at and slow to listen to.
 */
export function spokenClock(parts) {
  return [
    plural(parts.days, 'day'), plural(parts.hours, 'hour'),
    plural(parts.minutes, 'minute'), plural(parts.seconds, 'second')
  ].join(', ').replace(/, ([^,]+)$/, ' and $1');
}

/**
 * What the card should be showing at `now`, or null when it should be
 * showing nothing.
 *
 * One function decides the whole of it — whether the card is on the wall,
 * what it says, and what a screen reader hears — so that the three cannot
 * drift apart into a card that is hidden but still labelled, or labelled
 * for yesterday.
 */
export function countdownView(now) {
  const state = countdownState(now);
  if (state === COUNTDOWN_HIDDEN) return null;
  if (state === COUNTDOWN_TODAY) {
    return {
      state,
      label: '\u{1F389} 2027 is here',
      clock: 'It\u2019s here!',
      spoken: 'It is 2027.'
    };
  }
  const parts = countdownParts(now);
  return {
    state,
    label: '\u{1F389} 2027 in',
    clock: formatClock(parts),
    spoken: `2027 is in ${spokenClock(parts)}`
  };
}

/**
 * Puts the countdown on the wall and keeps it right.
 *
 * Returns the handle a caller needs to stop it, and the one a test needs
 * to drive it: `tick()` renders once without waiting for a timer. The
 * interval is a self-scheduling timeout rather than a `setInterval`, so
 * the delay can follow the state — a second while the numbers are moving,
 * a minute while they are not. A tab left open across midnight into the
 * new year still finds the card saying so within a minute of it becoming
 * true, and one left open past the day stops claiming 2027 is coming
 * without anybody reloading, and neither of those costs a wake-up every
 * second for the months in between.
 *
 * `host` missing is not an error: a downloaded single-file utility has no
 * Sir Waffle and therefore no corner to hang this beside, and the caller
 * should not have to know that before it asks.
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
    // Compared before it is written, so a tick that changes nothing touches
    // nothing: a minute-tick that comes out the same should not each cost a
    // layout, and should not each wake the page's translation observer.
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
    // Set every tick rather than only when the text changed, because
    // `hidden` is what makes the card absent and a card that is absent for
    // the wrong reason is a card that shows in July.
    host.hidden = !view;
    schedule(view?.state ?? COUNTDOWN_HIDDEN);
  }

  tick();
  return { tick, stop() { if (timer !== null) { cancel(timer); timer = null; } } };
}
