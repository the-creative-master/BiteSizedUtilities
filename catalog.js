/**
 * The catalogue doorway.
 *
 * The cupboards themselves are defined in `cupboards.js` (1.5): one file
 * declares every shelf as data, and this module simply re-exports the whole
 * public surface — same bindings, same array identities — so every importer
 * written against `catalog.js` keeps working untouched. New code should
 * import from `./cupboards.js` directly.
 */

export { cupboards, allTools, backupToolAdditions, backupCupboards, cupboardToolCount, resolveCupboards, resolveTools } from './cupboards.js';
