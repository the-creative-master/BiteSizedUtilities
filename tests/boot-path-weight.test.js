/**
 * What the kitchen parses before it can paint a tile.
 *
 * The entry chunk was 1,469,838 bytes at 1.4.7.7 and is 980,479 at 1.4.8 — 33.3%
 * smaller, counted in the bytes a visitor downloads rather than the characters in the
 * file, which is a smaller number and was quoted here first by mistake. The whole
 * difference is one thing: release notes that used to be imported statically by three
 * modules on the boot path, each of which wanted one function returning a handful of
 * characters. A static import does not care how
 * little of a module you asked for — it puts the module in the chunk — so every launch
 * of the kitchen downloaded and parsed every release note ever written before it could
 * draw anything, and the Windows app paid that over the network because it carries no
 * kitchen of its own.
 *
 * These tests hold the invariant rather than the byte count, because the byte count
 * lives in a build output that is not committed. What has to stay true is that nothing
 * on the boot path can reach the notes statically, and that the version stays in a
 * module small enough to be worth importing for its own sake.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  APP_VERSION, TVBR, KC, TVBR_CYCLE, APP_VERSION_EXTENDED, appVersionLabel
} from '../app-version.js';
import * as viaNotes from '../changelog.js';

const read = f => fs.readFileSync(f, 'utf8');

/** Every module the entry chunk can reach without a dynamic import, by filename. */
const BOOT_MODULES = ['app.js', 'games.js', 'waffle-ai.js'];

test('the version lives in a module small enough to import for its own sake', () => {
  const bytes = fs.statSync('app-version.js').size;
  assert.ok(bytes < 20_000, `app-version.js is ${bytes} bytes, which is what makes the split worth having`);
  const notes = fs.statSync('changelog.js').size;
  assert.ok(notes > bytes * 20, `and the notes it was split from are ${notes} bytes — ${Math.round(notes / bytes)}× the module that holds the version`);

  assert.match(APP_VERSION, /^\d+\.\d+(\.\d+){0,2}$/, 'the release number is a version and nothing else');
  assert.equal(APP_VERSION_EXTENDED, `${APP_VERSION}BKB`, 'the extended label is still derived, not written down twice — from the shipped release it sits on, now that its cycle has closed');
  assert.equal(typeof appVersionLabel(), 'string');
});

test('the notes are still readable from the module everybody has always read them from', () => {
  // Every caller and every test that has ever imported the version from changelog.js
  // still can. The re-export is what makes the split invisible to them.
  for (const [name, value] of [['APP_VERSION', APP_VERSION], ['TVBR', TVBR], ['TVBR_CYCLE', TVBR_CYCLE],
    ['APP_VERSION_EXTENDED', APP_VERSION_EXTENDED], ['appVersionLabel', appVersionLabel]]) {
    assert.equal(viaNotes[name], value, `${name} is re-exported, and is the same binding`);
  }
  assert.ok(Array.isArray(viaNotes.CHANGELOG) && viaNotes.CHANGELOG.length > 30, 'the entries did not move');
  assert.equal(typeof viaNotes.openChangelog, 'function', 'and neither did the window');
});

test('nothing on the boot path can reach the notes without asking for them', () => {
  for (const name of BOOT_MODULES) {
    const src = read(name);
    assert.ok(!new RegExp(`^import[^\\n]*from '\\./changelog\\.js';`, 'm').test(src),
      `${name} has no static import of the release notes`);
    assert.match(src, /from '\.\/app-version\.js';/, `${name} takes the version from the module that holds it`);
  }

  // And no other module in the kitchen grew one. Scanned as source rather than
  // imported, because the point is what the bundler can see, not what executes.
  const strays = fs.readdirSync('.')
    .filter(f => f.endsWith('.js') && f !== 'changelog.js')
    .filter(f => /^import[^\n]*from '\.\/changelog\.js';/m.test(read(f)));
  assert.deepEqual(strays, [], 'no module statically imports the notes');
});

test('the one thing app.js loads on demand is the window the button opens', () => {
  const src = read('app.js');
  assert.deepEqual([...src.matchAll(/await import\('([^']+)'\)/g)].map(m => m[1]), ['./changelog.js']);

  // Inside the handler and not at the top of the file: a dynamic import hoisted to
  // module scope would be a static import with extra steps, and the bundler would put
  // the chunk straight back into the boot path.
  const handler = src.slice(src.indexOf("$('#changelog-toggle')"));
  const body = handler.slice(0, handler.indexOf('});'));
  assert.match(body, /await import\('\.\/changelog\.js'\)/, 'the notes load when the button is pressed');
  assert.match(body, /openChangelog\(\);/, 'and the window still opens');
});

test('every tool is still paid for at boot, because a tool is what somebody waits on', () => {
  // The split is worth what it is only while it stays away from the mounters. Deferring
  // one of these would trade a visible wait — a cupboard that opens after a fetch — for
  // an invisible one, which is the opposite of the trade this file exists to hold.
  // 1.5 moved the eight imports into utilities.js, the one loader; they are still
  // static, still paid for at boot through that single door, and opening a tool
  // still costs no round trip. games.js stayed where it was.
  const loader = read('utilities.js');
  for (const mod of ['tools-math-science.js', 'tools-code.js', 'tools-text-art.js', 'tools-english.js',
    'tools-music.js', 'tools-video.js', 'tools-fidgets.js', 'tools-everyday.js']) {
    assert.match(loader, new RegExp(`^import \\{[^\\n]*\\} from '\\./${mod.replace('-', '\\-')}';`, 'm'),
      `${mod} is a static import in the loader, so opening it costs no round trip`);
  }
  const src = read('app.js');
  assert.match(src, /^import \{ mountUtility \} from '\.\/utilities\.js';/m,
    'and the boot code loads the loader itself statically');
  assert.match(src, /^import \{ mountGames \} from '\.\/games\.js';/m,
    'games.js is still paid for where it always was');
});
