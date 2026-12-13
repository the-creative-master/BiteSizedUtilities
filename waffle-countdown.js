/**
 * The countdown to the 25th of December, and the rule for when it is allowed to show.
 *
 * It is December-only on purpose. The rest of the kitchen's Christmas is decoration —
 * the snow falls all year because snow is what the wall looks like, and a decoration
 * that is only true for one month would have to be taken down and put back up. A
 * countdown is not decoration, it is a claim about the calendar, and the same claim
 * made in March is a number so large it reads as a mistake rather than as a fact. So
 * the wall keeps its weather and this keeps to its month: it appears on the first of
 * December, counts down to the moment the 25th starts where the visitor is, says so
 * on the day, and is gone again on the 26th, because a countdown to something that
 * already happened is not a countdown.
 *
 * Which December 25th is the visitor's own. The target is local midnight, so it runs
 * out when their Christmas starts and not when somebody else's does — a kitchen that
 * announced Christmas nine hours early for one time zone and nine hours late for
 * another would be wrong twice.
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
/** The day the count runs out. */
export const COUNTDOWN_DAY = 25;

/** The three things this element is allowed to be doing. */
export const COUNTDOWN_HIDDEN = 'hidden';
export const COUNTDOWN_COUNTING = 'counting';
export const COUNTDOWN_TODAY = 'today';

/** A second while it is counting, a minute otherwise — see `schedule`. */
export const TICK_COUNTING = 1000;
export const TICK_IDLE = 60_000;

/** Local midnight on the 25th of December in the year `now` is in. */
export function christmasTarget(now) {
  return new Date(now.getFullYear(), DECEMBER, COUNTDOWN_DAY, 0, 0, 0, 0);
}

/**
 * Which of the three states this date falls in.
 *
 * The 26th to the 31st are hidden rather than counting down to next year: a number
 * that big in December reads as a bug, and by January the kitchen has stopped being
 * about the 25th anyway.
 */
export function countdownState(now) {
  if (now.getMonth() !== DECEMBER) return COUNTDOWN_HIDDEN;
  const day = now.getDate();
  if (day < COUNTDOWN_DAY) return COUNTDOWN_COUNTING;
  if (day === COUNTDOWN_DAY) return COUNTDOWN_TODAY;
  return COUNTDOWN_HIDDEN;
}

/** Days, hours, minutes and seconds left, never negative and never past a day each. */
export function countdownParts(now) {
  const ms = Math.max(0, christmasTarget(now).getTime() - now.getTime());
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
 * tabular figures only help if the digit count does not move either. Twenty-four days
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
 */
export function countdownView(now) {
  const state = countdownState(now);
  if (state === COUNTDOWN_HIDDEN) return null;
  if (state === COUNTDOWN_TODAY) {
    return {
      state,
      label: '\u{1F384} Christmas Day',
      clock: 'It\u2019s here!',
      spoken: 'It is Christmas Day.'
    };
  }
  const parts = countdownParts(now);
  return {
    state,
    label: '\u{1F384} Christmas in',
    clock: formatClock(parts),
    spoken: `Christmas is in ${spokenClock(parts)}`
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
 * true, and one left open across the end of the 25th stops claiming it is Christmas
 * without anybody reloading, and neither of those costs a wake-up every second for
 * the eleven months in between.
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
