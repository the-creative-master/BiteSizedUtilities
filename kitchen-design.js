/**
 * The kitchen design: a second skin over the home page, chosen in Settings.
 *
 * The old Bite Sized Utilities had one look and it was a good one — a tan quilted wall, a
 * hanging signboard whose second line is gold, cupboard doors with grain in them and a
 * brass knob on the right, each one standing on two little feet. That site lived on an
 * account that is gone, and the screenshots are all that came back with it, so this module
 * is the door back rather than the file it came from.
 *
 * It is a **skin**, not a second app, and the distinction is the whole design of it. The
 * markup is the markup `app.js` already builds — same signboard, same choose pill, same
 * cupboard cards, same counter ledge — with two extra spans where a word needs its own
 * colour. Everything here does its work through one attribute on `<html>`, which means:
 *
 *   • nothing is fetched, so a downloaded kitchen with no network gets the same wall;
 *   • the fourteen kitchen moods still apply, because a mood sets variables and this only
 *     answers them;
 *   • potato mode still applies, because that switch removes motion and this one does not
 *     add any;
 *   • and a test can prove the skin is on by reading one attribute, rather than by
 *     computing what a stylesheet cascade would have painted.
 *
 * Default ON, which is unusual for a toggle in this building and was asked for in as many
 * words: the design is the reason the old site was liked, and a visitor who never opens
 * Settings should still get it. Whoever dislikes it turns it off once and it stays off.
 */

/** Where the choice is kept. Versioned in the key, so a later second skin cannot inherit it. */
export const KITCHEN_DESIGN_LS_KEY = 'bite-kitchen-design';

/** The one design this module knows. The value stored, and the attribute's value. */
export const CUPBOARD_WALL = 'cupboard-wall';

/** What somebody who has never had an opinion about this gets. */
export const DEFAULT_KITCHEN_DESIGN = CUPBOARD_WALL;

/** Every design the stylesheet actually has rules for. An unknown id means the plain kitchen. */
export const KITCHEN_DESIGNS = [
  { id: DEFAULT_KITCHEN_DESIGN, label: '🚪 Cupboard Wall' },
  { id: 'as-shipped', label: '🧈 As Shipped' }
];

/** Reads localStorage without assuming there is a working one. */
function readStored() {
  try {
    return localStorage.getItem(KITCHEN_DESIGN_LS_KEY);
  } catch {
    return null;   // private mode, a blocked storage, or a document with no window at all
  }
}

/**
 * Which design this kitchen should wear.
 *
 * An unrecognised stored value falls back to the default rather than to the plain page:
 * a hand-edited key or a value from a build this one does not know is not a request to
 * lose the wall, and there is no way for a visitor to tell the difference between "nobody
 * chose" and "a choice was mangled".
 */
export function getKitchenDesign() {
  const stored = readStored();
  if (stored === null) return DEFAULT_KITCHEN_DESIGN;
  return KITCHEN_DESIGNS.some(d => d.id === stored) ? stored : DEFAULT_KITCHEN_DESIGN;
}

/** Remembers the choice and hands it back, so a caller can apply what it just set. */
export function setKitchenDesign(id) {
  const value = KITCHEN_DESIGNS.some(d => d.id === id) ? id : DEFAULT_KITCHEN_DESIGN;
  try {
    localStorage.setItem(KITCHEN_DESIGN_LS_KEY, value);
  } catch {
    // A preference that will not keep is still worth honouring for this page.
  }
  return value;
}

/** The same switch asked the other way, for the row in Settings, which is a toggle. */
export function isCupboardWall(design = getKitchenDesign()) {
  return design === CUPBOARD_WALL;
}

/**
 * Puts the design on the page, or takes it off.
 *
 * Called once at boot before the first paint, for the reason potato mode gives for the
 * same choice: a page that renders one wall and then replaces it has already drawn the
 * first one. Removing the attribute rather than writing `data-design="as-shipped"` keeps
 * `html[data-design="cupboard-wall"]` the only spelling the stylesheet has to know, and
 * means the plain kitchen is the absence of rules rather than a set of them — which is
 * how it was before this file existed and still is for anybody who turns the skin off.
 */
export function applyKitchenDesign(doc = (typeof document === 'undefined' ? undefined : document), design = getKitchenDesign()) {
  const el = doc?.documentElement;
  if (!el) return design;
  if (design === CUPBOARD_WALL) el.dataset.design = CUPBOARD_WALL;
  else delete el.dataset.design;
  return design;
}

/** Is the wall up right now — the question the kitchen asks itself, reading the page. */
export function kitchenDesignOn(doc = (typeof document === 'undefined' ? undefined : document)) {
  return doc?.documentElement?.dataset?.design === CUPBOARD_WALL;
}

/** What the Settings row says next to the switch, in both states. */
export function kitchenDesignLabel(design = getKitchenDesign()) {
  return design === CUPBOARD_WALL ? 'The Old Wall' : 'As Shipped';
}
