/**
 * Every utility, loaded in one place.
 *
 * The implementations live in their `tools-*.js` homes — each is thousands
 * of lines with its own helpers, and merging them into one scope would set
 * those helpers against each other for no gain. What this file owns is the
 * loading: the one registry that names which mounter serves which cupboard.
 *
 * Before 1.5 the kitchen imported all eight mounters into `app.js` and
 * chose between them with a ternary chain at the open-tool call site, so
 * the answer to "which file serves this shelf?" was written in the middle
 * of the boot code. Now it is written once, here, as data: a cupboard id
 * maps to its mounter, `text` and `art` share the text-and-art workshop the
 * way they always have, and `math` and `science` share theirs. A cupboard
 * with no entry falls back to the text-and-art mounter, which is what the
 * old chain's final branch did — an unknown shelf degrades to a workshop
 * that can try, never to a dead end.
 *
 * 1.5.5 adds one wrinkle, and it is deliberate: a shelf is a classification,
 * while a workshop is where the implementation happens to live. The shelf
 * correction moved tools between neighbouring cupboards (Image Resizer and
 * Image Cropper to Text & Files, the JSON/Base64 pair to Coding & Developing,
 * and two across every other border) without rewriting thousands of lines of
 * working tool code to follow them. So `mountUtility` asks the cupboard's
 * mounter first and, only when that mounter answers `false` — every mounter
 * checks its id list before touching the DOM — walks the other workshops'
 * mounters until the tool's home workshop takes it. A moved tool therefore
 * opens exactly as it did, from the shelf where it now belongs.
 *
 * Adding a utility touches none of this: it is declared in `cupboards.js`
 * and mounted by its cupboard's mounter (or, if it is filed on a neighbouring
 * shelf, by the fallback above). Adding a whole cupboard is one line in the
 * registry below plus its declaration.
 */

import { mountMathScience } from './tools-math-science.js';
import { mountCode } from './tools-code.js';
import { mountTextArt } from './tools-text-art.js';
import { mountEnglish } from './tools-english.js';
import { mountMusic } from './tools-music.js';
import { mountVideo } from './tools-video.js';
import { mountFidgets } from './tools-fidgets.js';
import { mountEveryday } from './tools-everyday.js';

/** Cupboard id → the mounter that serves every tool on that shelf. */
export const UTILITY_MOUNTERS = {
  math: mountMathScience,
  science: mountMathScience,
  code: mountCode,
  text: mountTextArt,
  art: mountTextArt,
  english: mountEnglish,
  music: mountMusic,
  video: mountVideo,
  fidgets: mountFidgets,
  everyday: mountEveryday,
};

/** The cupboard ids with a registered mounter, in declaration order. */
export function utilityCupboardIds() {
  return Object.keys(UTILITY_MOUNTERS);
}

/** Whether a cupboard id has its own mounter (rather than the fallback). */
export function hasUtilityCupboard(cupboardId) {
  return Object.prototype.hasOwnProperty.call(UTILITY_MOUNTERS, cupboardId);
}

/**
 * Open a utility: the mounter for its cupboard does the work and returns
 * whatever cleanup it returns. An unregistered cupboard takes the
 * text-and-art fallback, exactly as the dispatch chain this replaces did.
 *
 * If that mounter answers `false`, the tool is filed on this shelf but
 * implemented in another workshop (the 1.5.5 shelf correction), so the
 * remaining unique mounters are tried in registry order. Every mounter
 * refuses an id it does not own before touching `root`, so a refusal here
 * costs a Set/array lookup and nothing else — no half-mounted panel is
 * left behind for the next attempt to clean up.
 */
export function mountUtility(id, root, cupboardId) {
  const mount = UTILITY_MOUNTERS[cupboardId] || mountTextArt;
  const result = mount(id, root);
  if (result !== false) return result;
  for (const candidate of new Set(Object.values(UTILITY_MOUNTERS))) {
    if (candidate === mount) continue;
    const carried = candidate(id, root);
    if (carried !== false) return carried;
  }
  return false;
}
