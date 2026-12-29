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
 * Adding a utility touches none of this: it is declared in `cupboards.js`
 * and mounted by its cupboard's mounter. Adding a whole cupboard is one
 * line in the registry below plus its declaration.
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
 */
export function mountUtility(id, root, cupboardId) {
  const mount = UTILITY_MOUNTERS[cupboardId] || mountTextArt;
  return mount(id, root);
}
