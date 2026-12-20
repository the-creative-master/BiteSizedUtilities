#!/usr/bin/env node
/**
 * Deletes the four days of gifts.
 *
 * The event ends on the 25th of December 2026 and the files are supposed to be gone
 * on the 26th. `vite.config.js` already stops shipping them: any build made after the
 * event deletes `dist/gifts/`, so the deployed site stops serving a gift the first
 * time it is redeployed and nothing here is load-bearing for that. This script is the
 * other half — taking them out of the repository, so the ciphertext is not sitting in
 * git forever once there is nothing left to decode it for.
 *
 * It refuses to run early, and refuses with exit 0 rather than an error, because it is
 * on a schedule: a cron that fires in November has not failed, it has simply arrived
 * at a repository that is not ready. `--force` is there for a human who knows better.
 *
 * What it deletes is the two directories of artefacts and no code. The tree, the
 * cipher wiring and the builder all stay, because the tree hides itself on the 26th
 * and dead code that cannot run is cheaper than an unattended bot editing six source
 * files on main. `scripts/make-gifts.mjs` stops working once `gift-src/` is gone,
 * which is the correct outcome: there is nothing left to wrap.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GIFTS, giftsStillShip, GIFT_YEAR, GIFT_CHRISTMAS_DAY, GIFT_GONE_DAY } from '../event-gifts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FORCE = process.argv.includes('--force');
const NOW = new Date();

/** What the sweep is allowed to remove. Directories, not a pattern to guess at. */
const TARGETS = [
  { dir: path.join(ROOT, 'public/gifts'), what: 'the committed ciphertext' },
  { dir: path.join(ROOT, 'gift-src'), what: 'the plaintext sources, which are gitignored and only ever on a machine that built them' }
];

/** Sets an output for the workflow, and does nothing when there is no workflow. */
function output(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  fs.appendFileSync(file, `${name}=${value}\n`);
}

const there = TARGETS.filter(t => fs.existsSync(t.dir));

if (giftsStillShip(NOW) && !FORCE) {
  console.log(`[sweep] not yet. The four days of gifts run to the ${GIFT_CHRISTMAS_DAY}th of December ${GIFT_YEAR} and are deleted on the ${GIFT_GONE_DAY}th; today is the ${NOW.toDateString()}.`);
  console.log(`[sweep] ${there.length} of ${TARGETS.length} target(s) still present, left alone. Pass --force to delete them anyway.`);
  output('swept', 'false');
  process.exit(0);
}

if (there.length === 0) {
  console.log('[sweep] nothing to do — the gifts are already gone.');
  output('swept', 'false');
  process.exit(0);
}

let removed = 0;
for (const { dir, what } of there) {
  const files = fs.readdirSync(dir, { recursive: true }).filter(f => fs.statSync(path.join(dir, f)).isFile());
  const bytes = files.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
  fs.rmSync(dir, { recursive: true, force: true });
  removed += files.length;
  console.log(`[sweep] removed ${path.relative(ROOT, dir)}/ — ${what} (${files.length} file(s), ${(bytes / 1024).toFixed(1)} KB)`);
}

// Named for the record, in the deploy log and in the commit: which four gifts went,
// so that reading the history later says what the event actually was.
for (const gift of GIFTS) console.log(`[sweep]   · day ${gift.day}: ${gift.name}`);

console.log(`[sweep] ${removed} file(s) deleted. The tree hides itself from the ${GIFT_GONE_DAY}th, and no build made after the event ships a gift.`);
console.log('[sweep] Left in place on purpose: event-gifts.js, its suite, scripts/make-gifts.mjs and the tree in the corner.');
console.log('[sweep] They are inert without the files, and taking them out is a change a person should make and read, not one a cron job should attempt on main.');
output('swept', 'true');
