// The backup build, its TVBR version scheme, and the rule that nothing in the
// public kitchen advertises either of them.
//
// Two things are pinned here that are easy to break by accident:
//   1. index.html reports a plain release version and never sees a TVBR entry;
//   2. the retired wording for the second build is gone from the app's own source,
//      apart from the one legacy constant that keeps old drawings openable — and, in
//      documentation, gone from everything except prose. The README may address the
//      people who test this build; see RETIRED_SHAPES below for the line between them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  APP_VERSION, TVBR, KC, TVBR_CYCLE, APP_VERSION_EXTENDED, TVBR_LOG, CHANGELOG, appVersionLabel
} from '../changelog.js';
import { isBackupBuild, isPublicBuild } from '../build-mode.js';
import { decodeGift, SITE_ORIGIN } from '../event-gifts.js';
import { cupboards, allTools, backupToolAdditions, backupCupboards, resolveTools, resolveCupboards } from '../catalog.js';

/** Points `document` at a page whose <html> carries (or lacks) the flag. */
function pageWith(dataset) {
  globalThis.document = { documentElement: { dataset } };
}

/**
 * Read an entry by the label it was written with, not by where it happens to sit.
 *
 * Twenty-one assertions in this file used to name a position in TVBR_LOG, and every one
 * of them shifted when a build was documented above it — a maintenance cost paid on the
 * day somebody wrote their notes. The order is pinned once and completely by the
 * `deepEqual` on the mapped version list further down, which is a stronger claim than any
 * single position and costs one array literal to keep. What is left here is content, and
 * content belongs to a version rather than to an index.
 */
function tvbr(version) {
  const entry = TVBR_LOG.find(e => e.version === version);
  assert.ok(entry, `TVBR_LOG has no entry for ${version}`);
  return entry;
}

/* ============================== the version scheme ============================== */

test('the public kitchen reports a plain release version and knows nothing about TVBR', () => {
  pageWith({});
  assert.equal(APP_VERSION, '1.5.5');
  assert.equal(appVersionLabel(), '1.5.5', 'a public build reports the release and nothing else with it');
  assert.equal(isBackupBuild(), false);
  assert.equal(isPublicBuild(), true);
  // Both spellings: the label is TVBR now, but six shipped builds read TVAR, and
  // the public page is not allowed to mention a test version in either one.
  for (const label of ['TVBR', 'TVAR']) {
    assert.ok(!APP_VERSION.includes(label), `the release version never carries a ${label} suffix`);
    assert.ok(!JSON.stringify(CHANGELOG).includes(label), `and the public release notes never mention ${label}`);
  }
  // That the backup kitchen exists is public and has been since 1.1.1 — three
  // released entries say so, and one of them says it got harder to get into
  // "on purpose". What may never appear in the public notes is the *mechanism*:
  // the test-version label in either spelling, the disguised filename, the page
  // it decodes to, or the
  // string that opens it. The release notes are the most discoverable page on
  // the site, so they are the last place any of that belongs.
  const publicCopy = JSON.stringify(CHANGELOG).toLowerCase();
  for (const forbidden of ['tvbr', 'tvar', 'dontaskme', 'backup.html', 'backupkitchen', 'passphrase']) {
    assert.ok(!publicCopy.includes(forbidden), `the public notes never reveal "${forbidden}"`);
  }
  // The third spelling is the one most likely to leak by accident, because it
  // looks like a version number somebody might reasonably type into a release
  // note. It is not one: no build called 1.4S1 has ever shipped to index.html.
  assert.ok(!/\d+\.\d+S\d+/.test(JSON.stringify(CHANGELOG)),
    'and the public notes never carry a snapshot label');
});

test('with the cycle closed, the backup kitchen reports the kitchen spelling and the public kitchen does not', () => {
  pageWith({ backup: '1' });
  // 1.5.5 is what the public kitchen says. This build sits on it and says 1.5.5BKB,
  // and the two labels are allowed to disagree, which is the whole reason the
  // cycle is its own constant instead of APP_VERSION. The candidate put forward
  // for 1.5 shipped as 1.5, so both counters closed beside it: TVBR at 0 for the
  // five snapshots, KC at 0 for the one candidate. The history of how they got
  // here is kept below, because the rule this test pins was learned from it.
  //
  // 1.4.6 is the case that proves a release does not close a cycle: it shipped three of
  // the things this build carries and the counter went to 2 instead of resetting, so the
  // label became 1.5S2. 1.4.6.5 and 1.4.7.1 are the plain ones — neither carries
  // anything out of this cycle at all. 1.4.7 moved the counter only because this build
  // changed underneath it, and 1.4.7.1 did not move it because this build did not: one
  // lookup in the public kitchen was resolving a searched model to the first row of the
  // table, and nothing behind the door gained or lost a thing. 1.4.7.5 moved it again and
  // for the reason 1.4.7 did — it ships three issue forms in public, which is nothing out
  // of this cycle, and a second inference engine behind the door, which is. 1.4.7.6 moved
  // it with less in it: three buttons changed place, none of them door content, but the
  // row for that second engine moved with them, and a move is a change. 1.4.7.7 did not
  // move it: one bug fix in routing both kitchens run, so the counter stays at 5.
  // 1.4.8 did not move it either, with three things in it: a key asked about a photo
  // instead of kept off the chain, a wrapper that keeps its own cache, and the release
  // notes out of the entry chunk — routing both kitchens share, a window on whichever
  // kitchen it is pointed at, and a load order rather than door content.
  // 1.3.5, 1.3.10 and 1.3.11 did the same, and the note on
  // TVBR_CYCLE keeps the list so the next release is not reasoned out from scratch.
  //
  // 1.2.10, 1.2.11 and 1.2.12 are the cases that prove the cycle has to be its
  // own constant. The first two each shipped part of an open cycle — the star
  // utilities out of 1.3 TVBR 3, then five utilities, a file splitter and a
  // cheaper chat out of 1.3 TVBR 4 — and the third shipped nothing from a test
  // build at all, only a runtime upgrade and a fit check both kitchens share.
  // All three moved the public version while the cycle this build is named for
  // did not. Resetting here would have announced that 1.3 had shipped, which it
  // has not.
  // 1.3 shipped, then 1.3.1, then 1.3.2, and the counter went back to 0 because a
  // release is not a test version of anything. The first snapshot of this cycle
  // moved the cycle to 1.4 and the counter to 1 at the same time, which was the
  // unusual case. This one is the ordinary one: the counter moves to 2 and the
  // cycle stays where the build below it put it, because 1.4 has still not
  // shipped and the public kitchen is still on 1.3.2.
  //
  // 1.3.5 then shipped on top of that without touching either number, which is the
  // fourth public release to arrive while a cycle was open and the rule for all
  // four is the same one: shipping part of an open cycle does not close it. The
  // counter stayed at 2 and the cycle stayed at 1.4, and the public kitchen moved.
  // 1.4S3 is the third snapshot of that same open cycle: the counter moved because a
  // build arrived, not because anything shipped. 1.4S5 is the fifth, and it moved for
  // the same reason again. 1.3.10 then shipped underneath 1.4S6 without touching
  // either number, which makes it the fifth public release to arrive while a cycle
  // was open and the rule has still not needed an exception. 1.3.11 ships
  // underneath KC2 and is the sixth. This is the first time the counter moved
  // because a candidate arrived *and* the release number moved in the same build,
  // and the two still have nothing to do with each other: one says how many test
  // builds this cycle has had, the other says what the public kitchen is.
  //
  // 1.4 closed a cycle and 1.4.5 sat on it, so for five releases the counter was 0 and
  // named the release this build sat *on*. 1.5 opened one again, held five snapshots
  // and a candidate, and has now shipped — so the counter is 0 again, for the same
  // reason it was 0 through those five releases: this build sits on a release that
  // exists. The rule never changed — reset when the release arrives, restart at 1
  // for a new cycle — and six releases that shipped *part* of an open cycle correctly
  // left it counting. What stayed changed from 1.4 onward is that the counter no longer
  // decides whether the two kitchens print the same string.
  assert.equal(TVBR, 0, 'the 1.5 cycle shipped, so its snapshot counter closed at 0 — the five snapshots below keep their numbers as history');
  assert.equal(TVBR_CYCLE, '1.5', 'and the cycle constant now names the release this build sits on, its older meaning, because 1.5 exists');
  assert.equal(APP_VERSION, '1.5.5', 'while the public kitchen reports that release, and the two labels are still allowed to disagree');
  assert.equal(appVersionLabel(), '1.5.5BKB', 'and this kitchen reports the kitchen spelling, because it is a build of the shipped release');
  // The template still owns the spelling, and the spelling is the kitchen one for
  // this build: BKB is the label for a build sitting on a release that has
  // shipped, and 1.5 has shipped — the candidate below is history now, and this
  // build is numbered in no open cycle because there is none open. The entries
  // in TVBR_LOG keep the spelling they were written with, including the six
  // that now read BKB.
  assert.equal(APP_VERSION_EXTENDED, '1.5.5BKB', 'the label names the release and the kitchen, and nothing else');
  assert.equal(APP_VERSION_EXTENDED, `${APP_VERSION}BKB`, 'and it is still one template, so the next build of either spelling is a one-line change');
  assert.ok(appVersionLabel().endsWith('BKB'), 'the label carries the kitchen word, because this build sits on a shipped release');
  for (const word of ['TVAR', 'TVBR']) {
    assert.ok(!appVersionLabel().includes(word), `and it carries neither release-relative word`);
  }
  assert.match(appVersionLabel(), /^\d+\.\d+(?:\.\d+){0,2}BKB$/, 'because it names a kitchen this time, and the cycle is closed');
  assert.equal(KC, 0, 'the candidate counter closed with the cycle — 1.5KC1 shipped as 1.5, so no candidate is outstanding');
  assert.equal(TVBR, 0, 'and the snapshot counter beside it closed at the same moment, at 0, as it sat through the five releases after 1.4');
  assert.equal(isBackupBuild(), true);
  assert.equal(isPublicBuild(), false);

  // The earlier test versions stay documented as history; they are not this build.
  assert.equal(TVBR_LOG.length, 30, 'every extended minor version that still earns its place is documented — 1.5.5 pruned the nine mirror BKB entries that only restated their public release, keeping 1.5.5BKB (Agent Mode is backup-only) and 1.4.1BKB/1.4BKB (which carried backup-only surface), so the count drops by nine from 38 and rises by one');
  assert.deepEqual(TVBR_LOG.map(e => e.version), ['1.5.5BKB', '1.5KC1', '1.5S5', '1.5S4', '1.5S3', '1.5S2', '1.5S1', '1.4.1BKB', '1.4BKB', '1.4KC2', '1.4KC1', '1.4S6', '1.4S5', '1.4S4', '1.4S3', '1.4S2', '1.4S1', '1.3 TVAR 1', '1.3 TVBR 6', '1.3 TVBR 5', '1.3 TVBR 4', '1.3 TVBR 3', '1.3 TVBR 2', '1.3 TVBR 1', '1.2 TVAR 3', '1.2 TVAR 2', '1.2 TVAR 1', '1.1 TVAR 3', '1.1 TVAR 2', '1.1 TVAR 1'],
    'newest first, and an old entry keeps its own number and its own spelling');

  // No entry, in any cycle, hands over the door file's name. These strings are
  // published to a public repository, and one of them used to spell the filename
  // out — which is the same leak the build log had, in a place people actually
  // read. The name itself is pinned to the constant in backup-door.test.js, so
  // this literal cannot drift out of date unnoticed.
  for (const e of TVBR_LOG) {
    const body = `${e.title} ${e.groups.map(g => `${g.label} ${g.items.join(' ')}`).join(' ')}`;
    assert.ok(!body.includes('DONTASKMEWHATTHATIS'), `${e.version} does not name the retired door file`);
    assert.ok(!body.includes('.nojekyll.txt'), `${e.version} does not name the door file in use either`);
  }
  // The newest entry is this build, and the entries below it are history: the two
  // earlier snapshots of this cycle, then the backup
  // build of the release before this one, then the two candidates, then the six
  // snapshots of the cycle that closed, then the closed 1.3 cycle. Each keeps its own number and its own spelling, which is the same rule
  // that keeps the six TVBR entries below that from being relabelled — a counter of 1
  // under an entry reading TVBR 6 would be a renumbering of somebody else's history.
  assert.equal(TVBR_LOG[0].version, '1.5.5BKB', 'the newest entry is this build');
  assert.equal(TVBR_LOG[0].version, APP_VERSION_EXTENDED, 'and it is the label this kitchen reports');
  assert.notEqual(tvbr('1.4S1').version, APP_VERSION_EXTENDED,
    'the first snapshot of the closed 1.4 cycle is not this one, though both read S — the number is what says which cycle');

  for (const tvbr of TVBR_LOG) {
    assert.equal(tvbr.tvbr, true, `${tvbr.version} is marked so the renderer can style it apart`);
    assert.ok(tvbr.date && tvbr.title, `${tvbr.version} has a date and a title`);
    assert.ok(tvbr.groups.length >= 3, `${tvbr.version} documents itself in groups`);
    for (const g of tvbr.groups) {
      assert.ok(g.label && g.items.length, `${g.label} has entries`);
      for (const item of g.items) assert.ok(item.length > 20, 'entries are real sentences');
    }
  }

  const textOf = e => e.groups.map(g => `${g.label} ${g.items.join(' ')}`).join(' ');
  const all = TVBR_LOG.map(textOf).join(' ');
  assert.match(all, /test version after release/, 'the 1.1 entry still explains what TVAR stood for when it was written');
  assert.match(all, /Hugging Face/, 'and records the extended AI error report');

  const chat = textOf(tvbr('1.3 TVBR 1'));
  // The build this kitchen reports. It has to state the storage limit in the
  // same breath as the feature, because a chat that says "saved" and then
  // disappears when somebody clears site data has oversold itself.
  assert.match(tvbr('1.3 TVBR 6').title, /console log gets a screen|has no console/i, '1.3 TVBR 6 says what it is about in the title');
  assert.match(tvbr('1.3 TVBR 5').title, /console line in every utility|stopped announcing itself/i, '1.3 TVBR 5 still says what it was about');
  assert.match(tvbr('1.3 TVBR 4').title, /models above the 1\.7B|costs less to watch/i, '1.3 TVBR 4 still says what it was about');
  assert.match(tvbr('1.3 TVBR 3').title, /progress bar|lying/i, '1.3 TVBR 3 still says what it was about');
  assert.match(tvbr('1.3 TVBR 2').title, /image generation|warnings/i, '1.3 TVBR 2 still says what it was about');
  assert.match(tvbr('1.3 TVBR 1').title, /memory|sidebar/i, 'and 1.3 TVBR 1 still says what it was about');
  assert.match(chat, /Test Version BEfore Release/, 'the entry says what its own label stands for');
  assert.match(chat, /Test Version BEfore Release/, 'and what the open build\u2019s own label means');
  assert.match(chat, /1\.3 does not exist yet|does not exist yet/, 'which is why it is a before-release build at all');
  assert.match(chat, /Clear cookies and site data/, 'the limit is stated in the words the button uses');
  assert.match(chat, /no server/, 'including why there is nowhere else to put a conversation');
  assert.match(chat, /only copy that outlives a wipe/, 'so the export is presented as the answer, not a footnote');
  assert.match(chat, /264px rail/, 'the layout numbers are the ones in the stylesheet');
  assert.match(chat, /680px to as much as 1040px/, 'both the old width and the new one');
  assert.match(chat, /60 threads/, 'the rail cap is written down');
  assert.match(chat, /6 MB/, 'so is the budget a thread of pictures has to fit in');
  assert.match(chat, /newer timestamp wins/, 'and the rule that stops an old file rolling a live chat back');
  assert.match(chat, /12 tests/, 'pointing at the suite that holds the store');
  assert.match(chat, /fake wearing the same interface/, 'which admits that node has no real IndexedDB');
  assert.ok(!/syncs to the cloud|saved to (our|a|the) server|follows you to|on every device|backed up for you/i.test(chat),
    'it never claims a chat leaves this browser, because there is no server for it to leave to');

  const imageEntry = textOf(tvbr('1.3 TVBR 2'));
  // The build this kitchen reports. It has to quote the failure it replaced and
  // say why the device it was reported from was a red herring, because the point
  // of the entry is that the bug was never about anybody's hardware.
  assert.match(imageEntry, /HTTP 404/, '1.3 TVBR 2 quotes the error every /imagine ended with');
  assert.match(imageEntry, /every other device tried/, 'and says why the reporting device was not the variable');
  assert.match(imageEntry, /nothing in the repository ever produced them/i, 'naming the missing producer rather than a missing file');
  assert.match(imageEntry, /FLUX\.2 Klein 4B/, 'the model that replaced the two checkpoints');
  assert.match(imageEntry, /flux-klein\.js 0\.7\.0/, 'and the engine, with the version that ships');
  assert.match(imageEntry, /Bonsai/, 'including the model the search started from');
  assert.match(imageEntry, /MLX/, 'and the concrete reason it is not what ships: no browser runtime');
  assert.match(imageEntry, /3\.3 GB/, 'the first-run download is stated where it is met');
  assert.match(imageEntry, /not in the deploy/, 'so is the fact that the weights are streamed, not shipped');
  assert.match(imageEntry, /28 words/, 'the short warning is counted rather than described');
  assert.match(imageEntry, /887 characters/, 'and so is the long one it took off the screen');
  assert.match(imageEntry, /word for word/, 'which moved rather than being cut');
  assert.match(imageEntry, /cannot be from here/, 'the group that admits what no test in this repo can do');
  assert.ok(!/works on any device|runs everywhere|any browser can generate|no download/i.test(imageEntry),
    'it never claims the image model runs where WebGPU does not, or without its weights');

  const tvbr3 = textOf(tvbr('1.2 TVAR 3'));
  // The build this kitchen reports. It has to say what was wrong with the old
  // message rather than only what replaced it, because the point of the entry is
  // that a diagnostic was inventing its own cause.
  assert.match(tvbr3, /Runtime could not load over file/, '1.2 TVAR 3 quotes the string it took out');
  assert.match(tvbr3, /invented by the code that printed it/, 'and says plainly that the diagnosis was fabricated');
  assert.match(tvbr3, /throwing straight out of its constructor/, 'naming the second way a worker fails, which read differently from the first');
  assert.match(tvbr3, /python-worker\.js/, 'python keeps the worker file of its own it has always had');
  assert.match(tvbr3, /returning null on a served page/, 'the notice costs nothing where there is no wall');
  assert.match(tvbr3, /the JSON validator and the hash playground, get none/, 'and it is not pasted onto tools that run in the page');
  assert.match(tvbr3, /tests\/code-runtime-origin\.test\.js/, 'pointing at the suite that holds all of it');
  assert.match(tvbr3, /freezes the tab and takes the kitchen with it/, 'why there is no in-page fallback to offer instead');
  assert.ok(!/runs from a folder now|works offline now|fixed the folder/.test(tvbr3),
    'it never claims the wall came down, because it did not');

  const scrapped = textOf(tvbr('1.2 TVAR 2'));
  // The name is in the title, and textOf() reads labels and items — asserting on
  // `scrapped` here would have been asserting on a string the entry never contains.
  assert.match(tvbr('1.2 TVAR 2').title, /SCRAPPED/, '1.2 TVAR 2 is the entry that closed the offline package down');
  assert.match(scrapped, /whole offline package/i, 'it says what went, in one place, rather than by omission');
  assert.match(scrapped, /release it lived under is deleted/i, 'including the archive somebody could still go and fetch');
  assert.match(scrapped, /public kitchen is untouched/, 'and that the served site never loaded any of it');
  assert.match(scrapped, /an ES module, a worker, and a fetch of the file sitting next to it/, 'with the rule that beat four builds of it');
  assert.match(scrapped, /95 of them working/, 'keeping the count that was measured rather than remembered');
  assert.match(scrapped, /26 of the 51 games/, 'and the cabinet beside it');
  assert.match(scrapped, /node-llama-cpp/, 'naming the engine that was asked for, and the fact that it is Node-only');
  assert.match(scrapped, /every language it offers/, 'and why CodeHub goes as a whole cupboard rather than one tool at a time');
  assert.match(scrapped, /all 115 utilities work off the disk/, 'it records the copy that oversold it, since that is why the counts were measured at all');
  assert.match(scrapped, /only 85 do when 95 actually did/, 'and the one that undersold it');
  assert.match(scrapped, /1\.2\.6/, 'the release this build sits beside, so the entry can be dated by something real');
  for (const gone of ['npm run build:classic', 'npm run zip:offline', 'START-HERE']) {
    assert.ok(!scrapped.includes(gone), `${gone} is not offered to anybody any more, not even as a command to type`);
  }
  assert.ok(!scrapped.includes('BACKUPKITCHEN'), 'without printing the string that opens this kitchen');

  const tvbr1 = textOf(tvbr('1.2 TVAR 1'));
  assert.match(tvbr1, /Falcon 3 1B/, '1.2 TVAR 1 names the model it added');
  // This one used to *require* the entry to name the door file. That
  // requirement was the bug: the entry is published, so it was handing the
  // address to anyone who read it. Describing the disguise is enough.
  assert.match(tvbr1, /dotfile named after the GitHub Pages Jekyll bypass/, 'and describes the disguise it ships as');
  assert.ok(!tvbr1.includes('DONTASKMEWHATTHATIS'), 'without naming the file it used to name');
  assert.match(tvbr1, /obfuscation and not encryption/, 'without pretending the disguise is a secret');
  assert.ok(!tvbr1.includes('BACKUPKITCHEN'), 'and without printing the string that opens it');

  const latest = textOf(tvbr('1.1 TVAR 3'));
  assert.match(latest, /Huawei/, '1.1 TVAR 3 records the devices it was built for');
  assert.match(latest, /Kirin NPU cannot be reached from a web page/,
    'and says plainly what the NPU cannot do instead of implying it works');
  assert.match(latest, /WebNN/, 'naming the one web API that could');
  assert.match(latest, /suspect/, 'an adapter is graded, not just detected');
  assert.match(latest, /rankBrowserAttempts/, 'the ordering rule is written down');
  assert.match(latest, /1\.8 GB/, 'so is the tighter heap budget on a tablet');
  assert.match(latest, /ArkWeb/, 'and the mapping that dates a Huawei browser');

  const tvbr2 = textOf(tvbr('1.1 TVAR 2'));
  assert.match(tvbr2, /freez/, '1.1 TVAR 2 records the freeze it was built to fix');
  assert.match(tvbr2, /Only one inference runs at a time/, 'what replaced it');
  assert.match(tvbr2, /45 seconds/, 'the watchdog window a visitor would actually hit');
  assert.match(tvbr2, /cannot be revived/, 'and it is honest about what a watchdog cannot do');
});

test('TVBR entries reset with each release and are rendered only in the backup build', () => {
  pageWith({});
  // The constants and the label grammar live in app-version.js since 1.4.8, split out so
  // that a module needing only the version does not pull every release note ever written
  // into the boot path. The entries themselves are still in changelog.js.
  const src = fs.readFileSync('app-version.js', 'utf8');
  const notesSrc = fs.readFileSync('changelog.js', 'utf8');
  assert.match(src, /export const APP_VERSION_EXTENDED = `\$\{APP_VERSION\}BKB`;/,
    'the extended label is derived from the release version, so it names the release this build sits on — and the spelling lives in this one template, which is why the constants can stay named TVBR through four relabellings: TVBR and TVAR, then S for a snapshot, then KC for a candidate, then BKB for a build sitting on a shipped release, and back to S when a cycle opened again');
  assert.match(src, /export const TVBR_CYCLE = '1\.5';/,
    'from the cycle it belongs to, which is a literal naming a release *line*: deriving the label from APP_VERSION would announce a build that has never existed, exactly as 1.2.12 derived would have announced 1.2.12 TVAR 3');
  assert.match(src, /A public release that ships \*part\* of an open cycle does not close it/,
    'and the rule for a partial release is written down where the constants live, because 1.2.10 was the first one, 1.2.11 the second and 1.2.12 the third');
  assert.match(src, /Reset to 0 when that/, 'the reset rule is written down where the counter lives');
  assert.match(src, /return isBackupBuild\(\) \? APP_VERSION_EXTENDED : APP_VERSION;/,
    'and the label this kitchen prints no longer asks the counter, because a closed counter does not make the two builds the same build');
  assert.match(src, /BKB says only which kitchen/,
    'with every spelling defined where the others are, rather than only in the template it appears in');
  assert.match(src, /a build sitting on a release that has shipped reads BKB/,
    'and the rule for choosing between the two spellings is written down, because it is a rule about a situation and not about which label is newer');
  // The line moved into a function of its own in 1.4.5, because the card that draws
  // the list is not the only thing that needs to know which list this kitchen has: the
  // chips are derived from it too, and a rule written inside a renderer cannot be asked
  // a question. Same rule, and it now hands back a copy so no caller can edit the data.
  assert.match(notesSrc, /return isBackupBuild\(\) \? \[\.\.\.TVBR_LOG, \.\.\.CHANGELOG\] : \[\.\.\.CHANGELOG\];/,
    'the renderer only prepends TVBR entries in the backup build');
  assert.match(notesSrc, /\$\{esc\(appVersionLabel\(\)\)\}/, 'and the footer prints the label for this build');
  assert.match(notesSrc, /entry\.tvbr \? ' is-tvbr' : ''/, 'TVBR entries are marked in the markup');

  // A TVBR entry belongs to the release cycle it was built from and sits above
  // that release in the combined list, which is what makes "newest first" true.
  // The counter resets on release, so what is left is history: these are 1.1's
  // test builds, not 1.1.1's, and they say so.
  // While a cycle is open the counter and the newest entry have to agree. Once
  // it ships, the counter resets to 0 and the newest entry stays as history, so
  // the rule becomes: either they agree, or the counter is 0 and the entry is
  // the closed cycle's last build. Anything else is a renumbering.
  //
  // Three spellings end in a number and the fourth does not. The counter is the digits
  // at the end whichever word sits in front of them, and the word says where that build
  // sat relative to its release — or, for a snapshot, that the question is not what the
  // label is about. BKB answers neither question: it names a kitchen, so there is no
  // count of them to keep, and the day the work in it ships the label moves to the next
  // release rather than to BKB2. Every entry below it still ends in the counter it was
  // built with, which is asserted rather than assumed so that a renumbering of somebody
  // else's history fails here.
  const counterOf = v => Number(/(\d+)$/.exec(v)?.[1]);
  // Not `version !== APP_VERSION_EXTENDED`, which was the filter while a single
  // entry carried the kitchen label. There are three of them now — this build
  // (1.5.5BKB, which earns its entry because Agent Mode exists only behind the
  // backup door) and the 1.4.1 and 1.4 ones below it, which carried backup-only
  // surface in their turn; 1.5.5 removed the nine mirror entries (1.5.3, 1.5.2,
  // 1.5.1.5, 1.5.1.1, 1.5.1, 1.5, 1.4.5, 1.4.2, 1.4.1.1) that merely restated the
  // public release underneath them — and a filter naming only the newest
  // would leave the other two inside `numbered`, where the finite-counter check below
  // would then fail on a spelling that has never had a counter to carry.
  const numbered = TVBR_LOG.filter(e => /\d$/.test(e.version));
  assert.equal(TVBR_LOG.length - numbered.length, 3,
    'three entries carry the unnumbered kitchen label — 1.5.5, 1.4.1 and 1.4 — and this build is one of them, because it sits on a shipped release; a BKB entry is now only written when the backup kitchen carries a feature the public one does not, and 1.5.5BKB earns its place with Agent Mode');
  assert.equal(TVBR, 0, 'and the snapshot counter closed when 1.5 shipped, beside the candidate counter');
  assert.ok(!/\d$/.test(TVBR_LOG[0].version) && KC === 0, 'and the newest entry carries no counter, because the cycle it would have been counted in has closed — its number is history below, not state');
  assert.ok(numbered.every(e => Number.isFinite(counterOf(e.version))),
    'every other entry ends in the counter it was built with, in whatever spelling');
  for (const entry of TVBR_LOG) {
    assert.match(entry.version, /^(\d+\.\d+(\.\d+)? TV(?:AR|BR) \d+|\d+\.\d+(?:S|KC)\d+|\d+\.\d+(?:\.\d+){0,2}BKB)$/,
      `${entry.version} names its cycle and its counter, or names the kitchen instead`);
    assert.ok(/^1\.5(?:\.\d+){0,2}BKB$/.test(entry.version) || /^1\.5(?:S|KC)\d+$/.test(entry.version) || /^1\.4(?:S|KC)\d+$/.test(entry.version) || /^1\.4(?:\.\d+(?:\.\d+)?)?BKB$/.test(entry.version) || /^1\.3 TV(?:AR|BR) /.test(entry.version) || /^1\.[12] TVAR /.test(entry.version),
      `${entry.version} belongs to the closed 1.5 cycle as a snapshot, its candidate, or the build of it that shipped, to the closed 1.4 cycle as a snapshot or a candidate or one of the two builds that sat on a release and still earn their entry, to the closed 1.3 cycle in whichever spelling that build was, or to an earlier one that shipped as TVAR`);
    assert.equal(entry.tvbr, true, 'and is still marked so the renderer can style it apart');
  }
});

test('TVAR and TVBR say where a build sits relative to its release, S says it is a snapshot, and KC says it is a candidate', () => {
  // Not three spellings of one label. TVAR is a test version built AFTER its
  // release shipped; TVBR is one built BEFORE the release it is testing toward; S
  // is a snapshot, which stops claiming anything about the release and says only
  // that this is unfinished work a person can open. The open build is the third.
  // For six builds the open one read TVBR, because 1.3 did not exist yet. It
  // exists now, and 1.3.1 and 1.3.2 exist on top of it, so the builds after it
  // read TVAR. The six TVBR entries below keep their spelling: they really were
  // built before their release, and relabelling them to suit the entry above
  // would rewrite the history of builds a person can still open.
  assert.equal(TVBR_LOG[0].version, '1.5.5BKB',
    'the newest entry is this build, which carries no counter because its cycle shipped');
  // The newest entry and the extended label describe the same build. That used to be
  // true only while a cycle was open, and the invariant was written in both of its
  // states because between releases the label fell back to the release number. It does
  // not fall back any more: the two builds differ, so each reports its own, and there
  // is no state left in which the backup kitchen prints the public version. Asking on
  // both pages is still the point, because a label that is right on one and wrong on
  // the other is the failure this has always been here to catch.
  assert.equal(TVBR_LOG[0].version, APP_VERSION_EXTENDED, 'this build is its own newest entry');
  pageWith({ backup: '1' });
  assert.equal(appVersionLabel(), APP_VERSION_EXTENDED, 'and it is the label this kitchen reports');
  pageWith({});
  assert.equal(appVersionLabel(), APP_VERSION,
    'while the public kitchen reports the release, which is the gate the whole build sits behind');
  assert.notEqual(appVersionLabel(), APP_VERSION_EXTENDED,
    'and no public page prints the label of the other kitchen, whatever the counter is doing');
  // The builds before this one used to be restated here as a second array. That array was
  // always the one above minus its head — the same claim, so it added no coverage and cost
  // an edit every time a build was documented, which is the cost that made twenty-one
  // positional reads in this file worth removing. What those builds keep is their spelling,
  // and that is what the loop over every entry asserts against the label grammar, with the
  // order pinned once and completely by the mapped version list.

  const src = fs.readFileSync('app-version.js', 'utf8');
  assert.match(src, /TVAR means "Test Version AFTER Release"/, 'both definitions are written down');
  assert.match(src, /TVBR means "Test Version BEfore Release"/, 'not just the one in use');
  assert.match(src, /Each entry keeps the label that says where it sat/,
    'and so is the rule that an entry is not relabelled to suit the build above it');
  assert.match(src, /Reset to 0 when that/, 'including when the counter starts over');

  const text = e => e.groups.map(g => `${g.label} ${g.items.join(' ')}`).join(' ');
  const history = TVBR_LOG.slice(1).map(text).join(' ');
  assert.match(history, /test version after release/,
    'the 1.1 explainer still defines TVAR in its own words, and is still right');
  assert.ok(!/1\.[12] TVBR /.test(history), 'and no after-release build has been called a before-release one');

  const chat = text(tvbr('1.3 TVBR 1'));
  assert.match(chat, /Test Version AFTER Release/, 'it explains the other label rather than assuming it, and this build is the proof it was right');
  assert.match(chat, /1\.2 TVAR 1 to 3 and 1\.1 TVAR 1 to 3/, 'and names the builds it sits above');
  assert.match(chat, /not which spelling was current when it was written/,
    'stating plainly that this is not a rename');
  assert.ok(!/renamed along with it|141 occurrences|repo-wide|a spelling changes|does not reach back/i.test(chat),
    'no leftover claim that the old entries were relabelled');
});

test('backup.html is the only page that switches the extra build on', () => {
  const backup = fs.readFileSync('backup.html', 'utf8');
  const index = fs.readFileSync('index.html', 'utf8');
  assert.match(backup, /<html lang="en" data-backup="1">/);
  assert.ok(!index.includes('data-backup'), 'the public page does not carry the flag');
  assert.ok(!index.includes('data-beta'), 'and not the retired one either');
  assert.match(backup, /<script type="module" src="\.\/app\.js"><\/script>/, 'both pages run the same app');
  // The backup page also asks not to be indexed, which is the only other
  // difference: same app, same shell, same fallback loader.
  // index.html carries two things backup.html does not, and both have to be
  // inline, in the head, and public-only.
  //
  // The first is the four-line script that reads the door's stash and writes the
  // decoded page: the backup kitchen has no door to open into itself.
  //
  // The second answers an unzipped folder. It does nothing at all unless the page
  // was opened over file:, where a browser refuses the module that the rest of the
  // document depends on; on a served page it returns on its first line. The backup
  // page never needs it, because it is not in dist to be unzipped — the build
  // removes it and the door writes it.
  const DOOR_SCRIPT = /<script>\(function\(\)\{try\{var h=sessionStorage[\s\S]*?<\/script>/;
  const FILE_HANDOFF_SCRIPT = /<script>\(function\(\)\{if\(location\.protocol!=='file:'\)return;[\s\S]*?<\/script>/;
  const strip = (html, flag) => html
    .replace(DOOR_SCRIPT, '')
    .replace(FILE_HANDOFF_SCRIPT, '')
    .replace(flag ? / data-backup="1"/g : /\u0000/g, '')
    .replace(/<meta name="robots" content="noindex,nofollow">/g, '')
    .replace(/<title>[^<]*<\/title>/g, '')
    .replace(/<meta name="description" content="[^"]*">/g, '');
  assert.equal(strip(backup, true), strip(index, false),
    'apart from the flag, the title, the description and the noindex tag, the two pages are the same document');
});

test('the public kitchen holds the shipped 151, and the test kitchen holds those plus what is staged', () => {
  pageWith({});
  assert.equal(resolveTools(false), allTools, 'the public list is the shipped array itself');
  assert.equal(resolveTools(false).length, 151);
  assert.ok(!resolveTools(false).some(t => t.backup), 'nothing on the public page is gated');
  assert.equal(backupToolAdditions.length, 0,
    'nothing is spliced beside a shipped tool. 1.1.1 folded the layered studio into Art Studio and emptied this list; 1.4KC1 put Utility Studio in it for one build, 1.4KC2 gave the studio a shelf of its own, and 1.4.7 deleted it');
  assert.equal(backupCupboards.length, 0,
    'and no shelf is staged behind the door either. The mechanism 1.4S2 grew, 1.3.5 emptied, and 1.4KC2 used for the Utility Workshop — which 1.4 took off the shelf altogether, because a cupboard classifies utilities and the studio was not one. 1.4 made it a header button and 1.4.7 deleted that too.');

  // The seam is easier to see with something staged on one side of it than with
  // nothing. `resolveTools(true)` rebuilds the list from the cupboards instead of
  // returning `allTools`, so the test kitchen has to be the public one with each
  // staged cupboard's tools appended after it: same utilities, same order, and only
  // the experiment flagged. A rebuild that dropped a neighbour, flagged something
  // shipped, or reordered the shelves would pass a count and fail this.
  const withBackup = resolveTools(true);
  const staged = backupCupboards.flatMap(c => c.tools.map(([id]) => ({ id, cupboard: c.id, star: c.star })));
  assert.equal(withBackup.length, allTools.length + staged.length,
    'one utility per thing staged, by either mechanism, and no more than that');
  assert.deepEqual(withBackup.filter(t => t.backup).map(t => t.id), staged.map(s => s.id),
    'exactly the staged tools are gated, and nothing that has shipped is');
  assert.deepEqual(withBackup.filter(t => !t.backup).map(t => t.id), allTools.map(t => t.id),
    'take the experiment out and the test kitchen is the public one, in the same order');
  for (const s of staged) {
    const at = withBackup.findIndex(t => t.id === s.id);
    assert.ok(at >= allTools.length,
      'a staged cupboard arrives after every shipped tool rather than in the middle of a shelf');
    assert.equal(withBackup[at].cupboard, s.cupboard, 'on the shelf it was staged for');
    // A guest on a shipped cupboard can never be the star, because the tool it sits
    // beside already has the plinth. A cupboard that only exists behind the door has
    // nothing shipped on it, so it keeps the star its own declaration names — otherwise
    // the door would open onto a bare row with no flagship.
    assert.equal(withBackup[at].star, s.id === s.star,
      'and it holds the plinth only if its own cupboard named it for that');
  }
  assert.deepEqual(resolveCupboards(true).slice(0, cupboards.length), cupboards,
    'the shipped cupboards come through untouched and in order, with the staged ones after');
  assert.equal(resolveCupboards(true).length, cupboards.length + backupCupboards.length,
    'and the test kitchen draws exactly that many more doors');
  assert.equal(resolveCupboards(false), cupboards, 'the public kitchen still gets the shipped array itself');
  assert.ok(cupboards.find(c => c.id === 'art'), 'the Art & Coloring cupboard still exists');
  assert.ok(cupboards.find(c => c.id === 'fidgets'), 'and Fidgets & Gimmicks is a shipped cupboard now');

  const ui = fs.readFileSync('tools-text-art.js', 'utf8');
  assert.ok(ui.includes('artStudioLayers(ctx, ART_PROGRESS_ID)'), 'Art Studio mounts the layered studio');
  assert.match(ui, /id === 'art-studio' \|\| id === LAYERS_STUDIO_ID/, 'and the retired id still reaches it');
});

/* ============================== nothing advertises it ============================== */

// Build output is skipped, not searched: dist/ is generated from files this sweep
// already reads, and it bundles the whole kitchen, so anything anywhere in the
// source would appear in it a second time — including the pre-rename project magic
// the ALLOWED map below permits in art-studio-layers.js alone.
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'runtimes', 'cabinet', 'fonts', '.playwright-cli']);
const TEXT_EXT = new Set(['.js', '.mjs', '.cjs', '.html', '.css', '.json', '.md', '.webmanifest', '.yml', '.yaml', '.svg', '.txt']);
const SKIP_FILES = new Set(['package-lock.json']);
// Places where the retired word is allowed to survive, each with a reason.
const ALLOWED = new Map([
  ['art-studio-layers.js', 'the pre-rename project magic, so drawings saved before the rename still open'],
  ['tests/art-studio-layers.test.js', 'asserts that the pre-rename magic still opens'],
  ['tests/backup-build.test.js', 'this file has to name the word in order to forbid it'],
  // Google's OpenAI-compatible endpoint is genuinely at /v1beta/openai — that is
  // Google's own API versioning, not this project talking about a second build, and
  // it is the address a Gemini key is pointed at. Rewriting it to dodge the sweep
  // would be a base URL that does not resolve, which is the one failure BYOK exists
  // to avoid: a 404 from a wrong path reads to the person holding the key as "your
  // key is broken".
  ['waffle-byok.js', "Google's OpenAI-compatible base URL is literally /v1beta/openai"],
  ['tests/waffle-byok.test.js', 'pins that base URL, so it has to write it down']
  // The README is deliberately not here. It has told testers how to get into the
  // backup kitchen since before the rename, and it needs no exemption to do it: the
  // rule for documentation is narrower than the rule for source.
]);

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.github') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      yield* walk(full);
    } else if (entry.isFile()) {
      if (SKIP_FILES.has(entry.name)) continue;
      if (!TEXT_EXT.has(path.extname(entry.name))) continue;
      yield full;
    }
  }
}

// Written for people, so judged by what they say rather than by one word in them.
const DOC_EXT = new Set(['.md', '.txt']);

/**
 * Files that are not text at all, and so are not swept.
 *
 * The four days of gifts ship as ciphertext: base64 of an XOR keystream, chunked
 * 88 characters to a line. Base64 of anything is noise, and noise contains every
 * short letter sequence with some probability — the wrap that is committed today
 * happens to contain `ABeta` inside `OaABetalD4`, purely by chance, and the next
 * re-wrap will contain something else. Sweeping it therefore asserts nothing about
 * the project and makes this suite flaky in a way nobody could diagnose, because
 * the offender would be a different random string every time.
 *
 * That is not a hole, because the rule is about what a visitor can read and the
 * ciphertext is not readable: the companion assertion below decodes each gift and
 * sweeps the result, which is the text that actually reaches anybody. Excluding
 * these from `ALLOWED` rather than adding them to it matters too — an `ALLOWED`
 * entry has to keep tripping the rule to stay honest, and a file that trips it by
 * accident would fail that check at the next re-wrap.
 */
const NOT_TEXT = new Set(['public/gifts/day-1.txt', 'public/gifts/day-2.txt',
  'public/gifts/day-3.txt', 'public/gifts/day-4.txt']);

// The shapes the second build used to advertise itself in, taken from the commit
// that renamed it: something code names, something the app draws, or a way in and
// out of it that a visitor could read. `isBetaTesting`, `BETA_BUILD`, `beta-banner`,
// `shelf-beta-badge`, `beta.html`, `art-studio-beta.js`, `waffle-beta-progress`,
// `🧪 BETA TESTING`, `Art Studio (Beta)`, `Leave beta` — every one of these matches,
// and a sentence telling testers how to get in matches none of them.
const RETIRED_SHAPES = [
  [/[A-Za-z0-9_$./-]beta|beta[A-Za-z0-9_$./-]/i, 'glued into an identifier, class, filename or URL'],
  [/\bBETA\b/, 'shouted as a badge'],
  [/Art Studio \((?:Beta|beta)\)/, 'the retired name of a tool'],
  [/(?:Leave|Enter) beta\b/i, 'the retired way in or out of it']
];

/**
 * Every line of `src` that carries the retired wording, as `file:line: why: text`.
 *
 * Two rules, because two different things are being protected. In the app's own
 * source the word is simply gone, in any shape, as it has been since the rename:
 * nothing a visitor loads may say it. In documentation the rule is the shapes above
 * and nothing more, because documentation is prose written for people — and people
 * testing this build are entitled to be told they are testing this build. Sweeping
 * documentation for the bare word made the README's instructions to its testers
 * contraband, which is how main came to sit red: the rule was aimed at advertising
 * and hit documentation instead.
 */
function retiredWordingIn(rel, src) {
  const isDoc = DOC_EXT.has(path.extname(rel));
  const out = [];
  src.split('\n').forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    const text = line.trim().slice(0, 110);
    if (!isDoc) {
      // 1.4.8.5 exception, written as narrowly as I can make it. `\beta` is a Greek letter, and
      // that string is LaTeX's name for it, so a table mapping Greek commands to glyphs — which
      // is what lets the chat bubble read maths — cannot be written without it. What the ban
      // protects is the retired second build's name as an advertisement; a line that names alpha
      // or gamma beside it is a piece of the alphabet and carries no badge. Everything else,
      // including this word anywhere in an identifier, class, file or URL, stays contraband.
      const greekAlphabet = /\b(?:alpha|gamma|delta)\b/.test(line) && /[\u03B1\u03B2\u03B3\u03B4]/.test(line);
      if (line.toLowerCase().includes('beta') && !greekAlphabet) out.push(`${at}: the word itself, in source: ${text}`);
      return;
    }
    for (const [shape, what] of RETIRED_SHAPES) {
      if (shape.test(line)) out.push(`${at}: ${what}: ${text}`);
    }
  });
  return out;
}

test('the retired wording for the second build is gone from the whole repository', () => {
  const offenders = [];
  let scanned = 0;
  for (const file of walk('.')) {
    const rel = path.relative('.', file).split(path.sep).join('/');
    scanned += 1;
    if (ALLOWED.has(rel) || NOT_TEXT.has(rel)) continue;
    offenders.push(...retiredWordingIn(rel, fs.readFileSync(file, 'utf8')));
  }
  assert.ok(scanned > 40, `the sweep really walked the repository (${scanned} files)`);
  assert.deepEqual(offenders, [], 'nothing names, draws or ships the retired wording');

  // Stated again on its own, because it is the guarantee that matters most and it
  // should not quietly disappear if the changelog is ever allowlisted for something:
  // the published release notes never advertise the second build, in any shape.
  assert.ok(!/beta/i.test(fs.readFileSync('app-version.js', 'utf8')),
    'the module the version was split into is under the same ban');
  assert.ok(!/beta/i.test(fs.readFileSync('changelog.js', 'utf8')),
    'the release notes do not say it at all');

  // The allowlist has to stay honest: each entry still exists, and still trips the
  // rule it is exempted from. An exemption that no longer does anything is a hole
  // that looks like a rule.
  for (const [rel, reason] of ALLOWED) {
    if (rel === 'tests/backup-build.test.js') continue;
    assert.ok(fs.existsSync(rel), `${rel} still exists (${reason})`);
    assert.ok(retiredWordingIn(rel, fs.readFileSync(rel, 'utf8')).length > 0,
      `${rel} still needs its exemption (${reason})`);
  }
  const studio = fs.readFileSync('art-studio-layers.js', 'utf8');
  assert.match(studio, /LEGACY_PROJECT_MAGIC/, 'the one surviving mention is the legacy project magic');

  // The companion to NOT_TEXT, and the reason excluding those files is not a hole:
  // what a visitor can read is the decoded gift, so the decoded gift is what gets
  // swept. Each one is decoded here rather than trusted to the event's own suite,
  // because the guarantee belongs to this rule and should fail here if it breaks.
  // All four or none. The sweep that deletes them after the event deletes the
  // directory, so a repository holding three of the four is a mistake and not a
  // state this rule should quietly accept — and "quietly accept" is what a loop
  // over `if (exists)` would do.
  const present = [...NOT_TEXT].filter(rel => fs.existsSync(rel));
  assert.ok(present.length === 0 || present.length === NOT_TEXT.size,
    `either every gift is committed or the event has swept them all, not ${present.length} of ${NOT_TEXT.size}`);
  // Guarded rather than returned-from: the assertions after this block are about the
  // art studio and the README, and they are no less true once the event is over. An
  // early return here would have quietly retired them along with the gifts.
  if (present.length === NOT_TEXT.size) {
    for (const rel of NOT_TEXT) {
      const body = fs.readFileSync(rel, 'utf8');
      assert.match(body, /^day-\d\.txt\n=+\n/, `${rel} is ciphertext wearing a build-artifact header`);
      assert.ok(!/<html/i.test(body), `${rel} really is not readable as it stands`);
      const giftRel = rel.replace('public/', '');
      const plain = decodeGift(body, { origin: SITE_ORIGIN, basePath: '/', file: giftRel });
      assert.ok(plain.length > body.length / 2, `${rel} decoded to a document, ${plain.length} bytes`);
      assert.deepEqual(retiredWordingIn(`${rel} (decoded)`, plain), [],
        'and the gift a visitor actually reads carries none of the retired wording');
    }
  }

  // And the README stays off that list. Handing testers the way in is documentation,
  // not advertising; whether the way in still works is pinned in tests/backup-door.test.js.
  assert.ok(!ALLOWED.has('README.md'), 'the README needs no exemption to address its testers');
});

test('the tap gesture is gone, and nothing explains the door that replaced it', () => {
  const appSrc = fs.readFileSync('app.js', 'utf8');
  // Ten taps inside three seconds was a door anybody could be told about and
  // anybody could hit by accident while bouncing the waffle wall, and it
  // navigated to an address sitting in the bundle in plain text. None of it is
  // left: no counter, no window, no redirect, no tap targets.
  for (const gone of ['UNLOCK_TAP_TARGET', 'UNLOCK_TAP_WINDOW_MS', 'unlockTaps', 'registerWaffleTap',
    'openBackupKitchen', 'data-waffle-tap']) {
    assert.ok(!appSrc.includes(gone), `app.js no longer carries ${gone}`);
  }
  assert.ok(!/new URL\('backup\.html'/.test(appSrc), 'and nothing in the page navigates to the backup URL');

  // What must not exist anywhere a visitor can read: the recipe, the string, or
  // a hint that counts anything out loud.
  const readable = [
    ['app.js', appSrc],
    ['waffle-ai.js', fs.readFileSync('waffle-ai.js', 'utf8')],
    ['changelog.js', fs.readFileSync('changelog.js', 'utf8')],
    ['app-version.js', fs.readFileSync('app-version.js', 'utf8')],
    ['backup-door.js', fs.readFileSync('backup-door.js', 'utf8')],
    ['index.html', fs.readFileSync('index.html', 'utf8')]
  ];
  for (const [name, src] of readable) {
    assert.ok(!/ten (times|taps)|tap him|10 taps|tap anywhere here ten/i.test(src),
      `${name} does not spell out the old recipe`);
    assert.ok(!src.includes('BACKUPKITCHEN'), `${name} does not print the string that opens the door`);
  }
  const css = fs.readFileSync('style.css', 'utf8');
  assert.ok(!css.includes('waffle-ai-locked-tap-hint'), 'the hint that used to count taps out loud is gone, styling and all');
  assert.ok(!appSrc.includes('waffle-unlock-progress'), 'and nothing broadcasts a run for a hint to render');

  // The banner in the backup build describes the build, not how to find it.
  assert.match(appSrc, /BACKUP KITCHEN/);
  assert.ok(!/how to (get|reach) here|ten taps/i.test(appSrc), 'the banner does not leak the way in either');
});

test('the paused-AI notice quotes the current cabinet and keeps its promise', () => {
  const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(aiSrc, /all 151 utilities and all 75 games/, 'the notice counts what the kitchen actually has');
  assert.ok(!aiSrc.includes('all 45 games'), 'and not the number from launch day');

  const games = JSON.parse(fs.readFileSync('games/catalog.json', 'utf8'));
  assert.equal(games.length, 75, 'which is the real cabinet size');
  // The notice is the one place a visitor reads a count of the whole kitchen, and
  // 1.3.5 moved it: fifteen fidgets stopped being an experiment and became a door.
  // A notice that says 120 while the shelves hold 136 is a small lie in the one
  // sentence that is trying to reassure somebody. 1.4.10 moved it again —
  // Home & Everyday's fifteen — and the notice now counts 151.
  assert.equal(allTools.length, 151, 'and the real tool count');
});

/* ============================== the open build's own entry ============================== */

test('1.3 TVBR 6 says why a console log needed a screen, and admits what is still untested', () => {
  const entry = tvbr('1.3 TVBR 6');
  // No longer APP_VERSION_EXTENDED: 1.3 shipped, the cycle closed, and this
  // entry is the record of the last test build that got it there.
  assert.equal(entry.version, '1.3 TVBR 6');
  assert.equal(entry.date, 'November 28, 2026');
  assert.equal(entry.tvbr, true, 'and it is marked so the renderer can style it apart');
  const text = entry.groups.map(g => `${g.label} ${g.items.join(' ')}`).join(' ');

  assert.match(text, /no DevTools at all/, 'the reason is the device, not a preference');
  assert.match(text, /bounded buffer of the last 80/, 'the buffer is bounded, and says how far back it goes');
  assert.match(text, /Copy all/, 'and it can be copied out, which is the whole point on a tablet');
  assert.match(text, /naming the build it came from/, 'the copy says which version produced it');
  assert.match(text, /renders text and never markup/, 'a log of outside strings is not drawn as HTML');
  assert.match(text, /shipped its telemetry with no tests of its own/, 'the previous build is not flattered');
  assert.match(text, /never executed anywhere when it went live/, 'and the gap is stated plainly');
  assert.match(text, /would have thrown the first time anybody tapped it/, 'including the bug found while closing it');
  assert.match(text, /still unfixed and still unconfirmed/, 'the freeze is not claimed as fixed');
  assert.match(text, /no browser in the sandbox/, 'nor as exercised in a browser');
  assert.ok(!text.includes('.nojekyll.txt'), 'and the door file is still not named');
});

test('1.3 TVBR 5 says what the console reports, what it refuses to guess, and what the door stopped doing', () => {
  const entry = tvbr('1.3 TVBR 5');
  // History now, so it keeps the number it was written with.
  assert.equal(entry.version, '1.3 TVBR 5');
  assert.equal(entry.date, 'November 27, 2026');
  assert.equal(entry.tvbr, true, 'and it is marked so the renderer can style it apart');
  const text = entry.groups.map(g => `${g.label} ${g.items.join(' ')}`).join(' ');

  assert.match(text, /105/, 'the hook covers every non-game utility, and says how many that is');
  assert.match(text, /Games & Fun is left out on purpose/, 'and names the cupboard that is excluded');
  assert.match(text, /requestAnimationFrame/, 'with the reason, which is cost rather than oversight');
  assert.match(text, /prints unknown/, 'a value it cannot measure is reported as unknown');
  assert.match(text, /because it gets believed/, 'and the entry says why a guess would be worse than nothing');
  assert.match(text, /KV cache/, 'the freeze is described as the accumulating resource it looks like');
  assert.match(text, /2048 tokens/, 'with the window it would have to overflow to do it');
  assert.match(text, /written \*before\* the call/, 'the trail exists ahead of the request that may not return');
  assert.match(text, /this is a diagnostic, not a fix/, 'and it does not claim the bug is fixed');
  assert.match(text, /no model has ever been run in the sandbox/, 'nor that any of it was measured on a device');
  // Pinned to what this entry actually says. The "dotfile named after the
  // Jekyll bypass" phrasing belongs to the older entry that introduced the
  // door; this one describes the rename, and the invariant that matters is the
  // one asserted on the next line.
  assert.match(text, /renamed to look like GitHub Pages deployment plumbing/, 'the door is described, not named');
  assert.match(text, /public Actions log/, 'including the build log, which was the larger of the two leaks');
  assert.ok(!text.includes('.nojekyll.txt'), 'and the filename itself appears in no entry');
});

test('1.3 TVBR 4 says which kitchen the four models are in, where their sizes came from, and what 1.2.11 took', () => {
  const entry = tvbr('1.3 TVBR 4');
  // History now, so it keeps the number it was written with rather than
  // tracking APP_VERSION_EXTENDED.
  assert.equal(entry.version, '1.3 TVBR 4');
  assert.equal(entry.date, 'November 25, 2026');
  assert.equal(entry.tvbr, true, 'and it is marked so the renderer can style it apart');
  const text = entry.groups.map(g => `${g.label} ${g.items.join(' ')}`).join(' ');

  // The four are named with the kitchen they are in, in the label a reader meets
  // first. A model that is only in one build has to say so where it is described,
  // not in a footnote somebody has to look for.
  for (const m of ['MiniCPM 2B', 'Llama 3.2 3B', 'Qwen 2.5 3B', 'Gemma 2 2B']) {
    assert.ok(text.includes(m), `${m} is named in the entry`);
  }
  assert.match(text, /in this kitchen only/, 'and the group says where they are');
  assert.match(text, /no route to huggingface\.co/, 'which is why: the repo paths could not be checked from where they were written');

  // The sizes are arithmetic, and the entry says which measured sibling each was
  // scaled from rather than presenting a bytes-per-weight figure as a fact.
  assert.match(text, /None of the four sizes is a measurement/, 'no size is presented as a measurement');
  assert.match(text, /881\.6 MB/, 'the one measured figure in the table anchors the 3B Qwen');
  assert.match(text, /rounded up, because ggufMB is a ceiling/, 'and the direction of the rounding comes with its reason');
  assert.match(text, /256,000-word vocabulary/, 'the awkward one is priced from its parts, and says which part is awkward');

  // Reopening the seam between the two menus has a cost. Written down here rather
  // than discovered by somebody whose chosen model disappeared.
  assert.match(text, /falls back to the default/, 'a model chosen here and not offered publicly loses a preference, not the app');
  assert.match(text, /pinned by a test rather than assumed/, 'and the entry says that it is pinned');

  // What it does not claim, which is the half of a release note that makes the
  // other half worth reading.
  assert.match(text, /none of them has been run here/, 'no model is claimed to have been run');
  assert.match(text, /This sandbox has no WebGPU/, 'with the reason');
  assert.match(text, /it does not make the model faster/, 'and the chat work says what it does not do as well');

  // What shipped where: the part a reader of this build acts on.
  assert.match(text, /1\.2\.11/, 'the entry says which release the tools, the splitter and the chat work went into');
  assert.match(text, /the counter moved to 4 and the cycle stays 1\.3/,
    'and why the counter moved without the cycle closing');
  assert.match(text, /1\.3 itself still has not shipped/, 'which is the whole reason it is a before-release build');
});

test('1.3 TVBR 3 says what the bar used to do, what an interruption costs, and what made it into 1.2.10', () => {
  const entry = tvbr('1.3 TVBR 3');
  // Not APP_VERSION_EXTENDED: this entry is history now, and an entry that keeps
  // the number it was written with is the rule the whole list is built on.
  assert.equal(entry.version, '1.3 TVBR 3');
  assert.equal(entry.date, 'November 24, 2026');
  const text = entry.groups.map(g => `${g.label} ${g.items.join(' ')}`).join(' ');

  // The complaint in the words it arrived in, and the mechanism behind it. An
  // entry about a misleading number that did not say which number, or what phase
  // it belonged to, would be the same kind of vagueness it is documenting.
  assert.match(text, /stuck at 4%/, 'it quotes the report verbatim');
  assert.match(text, /Polishing prompt/, 'and names the phase the number belonged to');
  assert.match(text, /onStatus/, 'the callback that was always available and was not passed');
  assert.match(text, /shards/, 'the second way the bar lied');
  assert.match(text, /high-water mark/, 'which is what the rule against walking backwards turned it into');
  assert.match(text, /indeterminate/, 'the flag that replaces a number nobody can back up');
  assert.match(text, /1\.2 seconds apart/, 'how long a rate has to be measured before it may become an estimate');
  assert.match(text, /estimated/, 'and the estimate says that it is one');
  assert.match(text, /encode-reference/, 'the stage that had no band at all');
  assert.match(text, /zero epoch/, 'the truthiness bug behind the elapsed clock');
  assert.match(text, /cached/, 'an instant stage is a finished one, not 0% of itself');

  // The stars: a layout and a badge, and the two places a star is not a star.
  assert.match(text, /plinth/, 'a star gets its own layout rather than a louder slot');
  assert.match(text, /Star of Coding & Developing/, 'the badge names the cupboard it stars in');
  assert.match(text, /corner/, 'and a guest appearance keeps the shelf and wears a badge');
  assert.match(text, /Games & Fun/, 'including why the arcade gets no plinth');

  // The bench.
  assert.match(text, /mulberry32/, 'the composer is seeded, and the seed is named');
  assert.match(text, /WL1\.Minor\.sine\.132\.7\.24\.10\.4242\.0/, 'so is the shape of a bench code');
  assert.match(text, /twenty-five distinct melodies/, 'the number the sweep actually produced');
  assert.match(text, /not seeded/, 'humanise is the one part that must not repeat');
  assert.match(text, /analyser/, 'and the spectrum is of the output, not of the room');
  assert.match(text, /sixteen rests/, 'the silence bug is written down rather than quietly fixed');

  // The interruption work, which arrived after the progress complaint and is the
  // half a reader on a phone acts on. The entry has to carry the limits as well as
  // the fix, or it reads as a setting that was switched off.
  assert.match(text, /Aw, Snap/, 'the crash is named in the words it arrives in');
  assert.match(text, /the decision is about the tab/, 'and so is why exempting the app did not stop it');
  assert.match(text, /navigator\.wakeLock\.request/, 'the one signal a power manager consistently respects');
  assert.match(text, /before the first byte rather than after the first stall/, 'asked for while something is still running to ask');
  assert.match(text, /device\.lost as a warning event/, 'the loss the engine reports and used to carry on through');
  assert.match(text, /handed the same dead device/, 'which is what made it permanent rather than one bad run');
  assert.match(text, /the system paused this tab for/, 'a frozen tab is reported as frozen, by a clock that cannot be faked');
  assert.match(text, /Run it again/, 'and a killed tab offers the retry rather than leaving a thread that ends mid-sentence');
  assert.match(text, /it cannot stop a renderer being killed/, 'with the limit stated, because the alternative is an over-promise');

  // What shipped where, which is the part a reader of this build acts on. 1.2.10
  // was a real release by the time this was read, so this group is a record.
  assert.match(text, /1\.2\.10/, 'the entry says which release the star work went into');
  assert.match(text, /Shipped: the star utilities/, 'what is public now');
  assert.match(text, /Not shipped: the image progress work, the interruption work and the Music Lab bench/,
    'and what stayed in this build');
  assert.match(text, /Releasing part of an open cycle does not close it/,
    'the rule that kept TVBR at 3 while APP_VERSION moved to 1.2.10, at 4 while it moved to 1.2.11, and at 4 again for 1.2.12');

  // The bench badge sits on a panel that ships in the public kitchen too, so the
  // sentence a visitor reads must not be the one carrying this build's label.
  const musicSrc = fs.readFileSync('tools-music.js', 'utf8');
  assert.match(musicSrc, /EXPERIMENTAL/, 'the bench says experimental on the panel itself');
  const at = musicSrc.indexOf('A bench, not a finished tool');
  assert.ok(at > 0, 'and the panel carries a sentence about what it is');
  assert.ok(!/TVBR|TVAR/i.test(musicSrc.slice(at, at + 400)),
    'that sentence does not name the test build, because the public kitchen renders it too');
});
