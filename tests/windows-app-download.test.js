/**
 * The Windows App row: a link, three warnings, and no claim anybody here has run it.
 *
 * 1.4.6.5 added a way to download the kitchen as a Windows file. Almost everything
 * interesting about that row is a thing that is *not* true of it, and a static pin is
 * the only way to keep the not-trues true:
 *
 *  - the bytes are not in this repository. What ships is a link to a release asset, so
 *    the assertion is about the shape of the URL: a release channel, not a pull-request
 *    channel, not a file-transfer link that expires, not a blob of the launcher this
 *    repository did build. `windows/README.md` argues at length that "check GitHub for
 *    PRs" is a remote code execution hole with a distribution list; a download button
 *    is exactly where that argument could be quietly contradicted.
 *  - nobody here has run it. A download button with nothing beside it reads as a
 *    recommendation, so the row has to keep saying whose account it is repeating.
 *  - the warnings are beside the button and not behind a tap. A warning you have to open
 *    arrives after the download, which is after it was any use. The order is asserted
 *    by position in the markup, because that is the only thing that makes it an order.
 *
 * The inventory counts are asserted too: this is a settings row, and a kitchen that
 * answered a request for "a way to download the app" by adding a tool or a cupboard
 * would have changed the two numbers the rest of this suite holds still.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { APP_VERSION, CHANGELOG, TVBR, TVBR_CYCLE, APP_VERSION_EXTENDED, TVBR_LOG } from '../changelog.js';
import { resolveTools, resolveCupboards } from '../catalog.js';

const appSrc = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../windows/README.md', import.meta.url), 'utf8');

const URL_RE = /const WINDOWS_APP_URL = '([^']+)';/;
const RELEASES_RE = /const WINDOWS_RELEASES_URL = '([^']+)';/;
const appUrl = URL_RE.exec(appSrc)?.[1];
const releasesUrl = RELEASES_RE.exec(appSrc)?.[1];

test('the download points at a release asset, and at nothing that is not one', () => {
  assert.equal(appUrl, 'https://github.com/the-creative-master/BiteSizedUtilities/releases/latest/download/BiteSizedUtilities.exe',
    'the newest release\'s asset of that name, so replacing the wrapper does not strand the link');
  assert.equal(releasesUrl, 'https://github.com/the-creative-master/BiteSizedUtilities/releases',
    'and the list beside it, because the first link is a promise somebody else keeps');
  assert.ok(!/\/pull\//.test(appUrl), 'never a pull-request channel: anybody can open one on a public repository');
  assert.ok(!/raw\.githubusercontent|\/blob\//.test(appUrl), 'and not the launcher this repository committed, which is a different file');
  assert.ok(!/swisstransfer|wetransfer|dropbox|drive\.google/i.test(appUrl), 'and not a transfer link, which expires and takes the download with it');
  assert.ok(appUrl.endsWith('BiteSizedUtilities.exe'), 'the filename the row asks the publisher to use');
});

test('the row is a link that leaves the page, and it says whose account it is repeating', () => {
  assert.match(appSrc, /<a class="gbtn gbtn-primary" id="windows-app-download" href="\$\{WINDOWS_APP_URL\}" rel="noopener">/,
    'an anchor and not a button, because it navigates rather than acting in the kitchen');
  assert.match(appSrc, /<div class="settings-sub-label">Windows App<\/div>/, 'under a label of its own in Settings');
  assert.match(appSrc, /This repository does not build it, does not hold its bytes, and nobody who works here has run it\./,
    'the three things that are not true of it, said before the button is offered');
});

test('all three warnings are printed, each as its own line', () => {
  const lines = appSrc.match(/class="windows-app-warn-line"/g) || [];
  assert.equal(lines.length, 3, 'three warnings, and the count is the point: a fourth would be noise and a second would be a hiding place');
  assert.match(appSrc, /<strong>⚠ WebGPU is not supported in it\.<\/strong>/, 'the first: no WebGPU, so the CPU answers');
  assert.match(appSrc, /<strong>⚠ It is not signed\.<\/strong>/, 'the second: nobody has vouched for it');
  assert.match(appSrc, /<strong>⚠ Downloading a utility as an HTML file does not work inside it\.<\/strong>/,
    'the third: the standalone download has no disk to land on in that shell');
  assert.match(appSrc, /falls back to the CPU/, 'and the first says what the fallback costs rather than only naming it');
  assert.match(appSrc, /the gift download goes through the same path, so treat it as untried there/,
    'the gift button is not claimed to work either, because it is the same mechanism and nobody has tried it');
});

test('the unsigned warning carries the way past it, and what that way costs', () => {
  assert.match(appSrc, /choose <em>Keep<\/em>/, 'the browser holds an unsigned download first');
  assert.match(appSrc, /choose <em>More info<\/em> and then <em>Run anyway<\/em>/, 'then SmartScreen stops it, and this is the documented way through');
  assert.match(appSrc, /tick <em>Unblock<\/em>/, 'and the mark-of-the-web step, for a file that still will not start');
  assert.match(appSrc, /None of those steps make the file safe — they say you are the one vouching for it\./,
    'the instructions are not allowed to read as an endorsement');
});

test('the warnings come before the button, because after it they are too late', () => {
  const warn = appSrc.indexOf('id="windows-app-warnings"');
  const download = appSrc.indexOf('id="windows-app-download"');
  assert.ok(warn > 0 && download > 0, 'both exist');
  assert.ok(warn < download, 'the warnings are above the button in the markup, so they are above it on the screen');
});

test('the self-update claim is attributed to its author, not adopted here', () => {
  assert.match(appSrc, /The wrapper updates itself, which is its author's description of it and not a claim this repository can check\./,
    'no Windows machine and no copy of the file exists here, so the only honest verb is "reports"');
  assert.match(appSrc, /The kitchen in a browser has always updated itself another way, through the service worker that ships with it\./,
    'and the thing this repository does vouch for is named beside it');
  assert.match(doc, /never pull requests/, 'the doc keeps the argument that a release channel is the only safe one');
  assert.match(doc, /that one does replace itself, by its author's account/, 'and the doc attributes the same claim the row does');
});

test('the repository still holds only the launcher it built itself', () => {
  const stub = statSync(new URL('../windows/BiteSizedUtilities.exe', import.meta.url));
  assert.equal(stub.size, 1536, 'the hand-written launcher, unchanged by a release that only links a file');
  assert.match(doc, /## The app you can download is not this file/, 'and the doc keeps the two files apart by name');
  assert.match(doc, /\| run by anybody here \| once, and it did not launch \| never \|/,
    'the table says which one has been run, and the answer is not the one being offered');
});

test('a download row is not an inventory item', () => {
  assert.equal(resolveTools().length, 136, 'no utility was added to answer a request for a download');
  assert.equal(resolveCupboards().length, 9, 'and no cupboard was added to hold one');
});

test('the row is dressed in the kitchen, and the anchor looks like the button it sits beside', () => {
  assert.match(css, /a\.gbtn \{ text-decoration: none; color: var\(--ink\); \}/,
    'an anchor wearing a button class would otherwise be the only underlined thing in a row of buttons');
  assert.match(css, /\.windows-app-warn \{/, 'the warning box has a rule of its own');
  assert.match(css, /background: var\(--parchment\);\n  border: var\(--outline-thin\);\n  border-left: 5px solid var\(--butter\);/,
    'parchment, the kitchen outline and a tape-yellow edge: how this kitchen already says "read this" without saying it in red');
  assert.equal((css.match(/prefers-reduced-motion/g) || []).length, 8, 'and nothing here animates, so the reduced-motion count is where it was');
});

test('the public notes carry the release, its warnings, and no vocabulary they are not allowed', () => {
  assert.equal(APP_VERSION, '1.4.6.5');
  assert.equal(CHANGELOG[0].version, '1.4.6.5', 'and it is the newest entry, above the release it follows');
  assert.equal(CHANGELOG[1].version, '1.4.6', 'which was the newest an hour ago');
  const said = CHANGELOG[0].groups.flatMap(g => g.items).join(' ');
  assert.match(said, /WebGPU is not supported in it/, 'warning one is in the notes and not only in the row');
  assert.match(said, /It is not signed/, 'warning two');
  assert.match(said, /Downloading a utility as an HTML file does not work inside it/, 'warning three');
  assert.match(said, /you are the one vouching/, 'with what getting past the warnings means');
  assert.match(said, /Nobody who works on this repository has run it/, 'and the same attribution the row makes');
  // Only the snapshot label is checked here. The wider sweep of the public notes belongs
  // to backup-build.test.js, which walks the whole repository for the retired wording and
  // is allowlisted to spell it; a second copy of that rule in a file with no exemption
  // would make this file the offender it is looking for.
  assert.doesNotMatch(said, /\d+\.\d+S\d+/, 'no snapshot label in the public notes');
  assert.doesNotMatch(said, /tvbr|tvar|dontaskme|backup\.html|backupkitchen|passphrase/i, 'and none of the internal names either');
  assert.ok(CHANGELOG[0].groups.every(g => g.items.every(i => i.length > 20)), 'no item is a stub');
});

test('a release moves the public version and leaves the open cycle where it was', () => {
  assert.equal(TVBR, 2, 'the counter counts test builds, and 1.4.6.5 is not one');
  assert.equal(TVBR_CYCLE, '1.5');
  assert.equal(APP_VERSION_EXTENDED, '1.5S2', 'so the label behind the door did not move either');
  assert.equal(TVBR_LOG[0].version, '1.5S2', 'and no entry was added to a log that documents test builds');
  const said = TVBR_LOG[0].groups.flatMap(g => g.items).join(' ');
  assert.match(said, /1\.4\.6\.5/, 'but the entry records that a release happened around it');
  assert.match(said, /the counter stayed at 2/, 'and why nothing moved');
});

test('the doc gives the publisher the one action only they can do', () => {
  assert.match(doc, /create a release and attach the file\nnamed exactly `BiteSizedUtilities\.exe`/,
    'the filename the link is built from, written down where the publisher will read it');
  assert.match(doc, /Until a release carries that name the download link\nanswers 404/,
    'and what the button does before that happens, rather than leaving it to be discovered');
  assert.match(doc, /a browser asking GitHub that question is refused by CORS/,
    'why the row does not check the link first, which is the first thing a reader asks');
});
