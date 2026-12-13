/**
 * Potato mode: the kitchen with its motion and its particles turned off.
 *
 * The decoration in here is not free. The snow is fifty-four spans animating at once,
 * a tap on Sir Waffle builds six more with two timers each, every tile on a shelf of
 * 136 utilities carries a drop-shadow filter, and the stylesheet has twenty-five
 * animations and thirty-one transitions in it. On a machine with room to spare that
 * is the whole point of the place. On one that cannot hold a frame it is the reason
 * the kitchen feels broken, and "feels broken" is what makes somebody leave rather
 * than go looking for a setting.
 *
 * So this is the switch. It is off by default and it is never decided for anybody:
 * a guess at what a device can handle that guesses wrong turns the effects off on a
 * machine that was fine, and the person who wanted them has to work out which
 * setting took them away. `prefers-reduced-motion` already covers the visitor who
 * has told their system they do not want movement, and this covers the visitor whose
 * device simply cannot afford it — the two are not the same question and one does
 * not answer the other.
 *
 * What it gates is motion and particles, which is where the frames go. What it
 * leaves alone is the drawing: the ink borders, the colours, the fourteen kitchen
 * moods and the shadows that give the tiles their depth all stay, because a shadow
 * is painted once and a moving thing is painted every frame — and a mode that made
 * the kitchen ugly would be a mode nobody left switched on.
 *
 * The state lives as one attribute on <html> rather than as a class or a variable,
 * for the reason the season and the kitchen mood already live that way: the
 * stylesheet has to be able to read it, and a rule keyed off an attribute cannot
 * fight the fourteen moods the way a pile of overriding classes would. It is read
 * back through the attribute rather than through storage for the same reason
 * `build-mode.js` reads its own flag off the page — what the CSS can see is the only
 * version of this that is true, and a preference that failed to store (private
 * browsing, a full quota) still applies to the page in front of whoever set it.
 *
 * Storage is wrapped rather than assumed. Every reader of localStorage in this
 * kitchen is inside a try, because a page that throws on boot over a preference is a
 * page that does not boot.
 */

/** Where the preference lives. Named for the setting rather than for the effects,
 *  because "potato" is what the row in Settings says and a key that disagreed with
 *  its own switch is a key nobody can find in devtools later. */
export const POTATO_LS_KEY = 'bite-potato-mode';

function readStored() {
  try {
    return localStorage.getItem(POTATO_LS_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStored(on) {
  try {
    localStorage.setItem(POTATO_LS_KEY, on ? '1' : '0');
  } catch {
    // A preference that will not keep is still worth honouring for this page, which
    // is why setting it returns the value rather than whether it was stored.
  }
}

/** What the visitor asked for, remembered between visits. Off until they say so. */
export function getPotatoMode() {
  return readStored();
}

/** Remembers the choice and hands it back, so a caller can apply what it just set. */
export function setPotatoMode(on) {
  const value = !!on;
  writeStored(value);
  return value;
}

/**
 * Is this page in potato mode right now — the question the snow, the tap particles
 * and anything else that costs frames has to ask. Reads the attribute, not storage.
 */
export function isPotatoMode(doc = (typeof document === 'undefined' ? undefined : document)) {
  return doc?.documentElement?.dataset?.potato === '1';
}

/**
 * Puts the preference on the page, or takes it off.
 *
 * Called once at boot before the first paint, because a page that renders its snow
 * and then removes it has already paid for the snow, and again whenever the switch
 * in Settings is flipped, so the kitchen answers the tap rather than the next load.
 * Removing the attribute rather than setting it to '0' keeps `html[data-potato="1"]`
 * the only spelling the stylesheet has to know about.
 */
export function applyPotatoMode(doc = (typeof document === 'undefined' ? undefined : document), on = getPotatoMode()) {
  const el = doc?.documentElement;
  if (!el) return !!on;
  if (on) el.dataset.potato = '1';
  else delete el.dataset.potato;
  return !!on;
}
