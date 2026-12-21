/**
 * The Windows app button: in the nav of both kitchens, and three warnings deep.
 *
 * Two kinds of assertion live here and the split is deliberate.
 *
 * The sequence is driven, not pinned. `windows-app.js` exists as its own module for one
 * reason: the interesting property of this dialog is an order — warning one when it
 * opens, one more per click, the download unreachable until all three have been on
 * screen, and opening again starting over. Source text can prove the words are in a
 * file. It cannot prove the second click reveals the second warning, that the download
 * is still hidden at that moment, or that closing does not leave the button where the
 * last visitor got to. Those are the only ways this feature can be wrong, so a real DOM
 * is built and the buttons are pressed.
 *
 * The placement is pinned, because placement is a fact about `app.js` text: the button
 * is in the nav, after Settings, in both builds, and the row that used to be in Settings
 * is gone. A download that takes three warnings to reach is no good if nobody finds it,
 * and "not behind the door" is the kind of claim that quietly regresses when somebody
 * tidies the nav.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  WINDOWS_APP_URL, WINDOWS_RELEASES_URL, WINDOWS_APP_WARNINGS,
  WINDOWS_APP_INTRO, WINDOWS_APP_ATTRIBUTION, windowsAppOverlay, mountWindowsApp
} from '../windows-app.js';
import { uiIconSVG } from '../icons-25d.js';
import { APP_VERSION, CHANGELOG, TVBR, TVBR_CYCLE, APP_VERSION_EXTENDED, TVBR_LOG } from '../changelog.js';
import { resolveTools, resolveCupboards } from '../catalog.js';

const appSrc = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../windows/README.md', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const workflow = readFileSync(new URL('../.github/workflows/windows-app.yml', import.meta.url), 'utf8');
const fetcher = readFileSync(new URL('../scripts/fetch-windows-app.sh', import.meta.url), 'utf8');

/* A real dialog, with the sounds collected instead of played. */
function dialog() {
  const dom = new JSDOM(`<!doctype html><html><body>${windowsAppOverlay()}</body></html>`);
  const overlay = dom.window.document.getElementById('windows-app-overlay');
  const sounds = [];
  const api = mountWindowsApp(overlay, { sound: f => sounds.push(f) });
  const $ = sel => overlay.querySelector(sel);
  const click = el => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  return {
    dom, overlay, api, sounds, $, click,
    warningsShown: () => WINDOWS_APP_WARNINGS
      .map((_, i) => $(`#windows-app-warn-${i + 1}`))
      .filter(p => p && !p.hidden).length,
    step: () => $('#windows-app-step').textContent,
    nextLabel: () => $('#windows-app-next').textContent,
    downloadHidden: () => $('#windows-app-download').hidden,
    releasesHidden: () => $('#windows-app-releases').hidden,
    nextHidden: () => $('#windows-app-next').hidden,
    doneHidden: () => $('#windows-app-done').hidden
  };
}

/* ==================== where the button lives ==================== */

test('the button is in the nav of both kitchens, and is not down in Settings', () => {
  assert.match(appSrc, /<button type="button" class="gbtn gnav-btn windows-nav-btn" id="windows-app-toggle"/,
    'a nav button, wearing the same classes as the buttons beside it');
  assert.match(appSrc, /<span class="gnav-label">Windows app<\/span>/,
    'and it says what it is for rather than only what it is called');
  const settings = appSrc.indexOf('id="settings-toggle"');
  const windows = appSrc.indexOf('id="windows-app-toggle"');
  assert.ok(settings > 0 && windows > settings, 'after Settings, at the end of the nav');

  // The studio button is wrapped in `${BACKUP_BUILD ? ...}` and a test in that suite pins
  // it there. This one must be the opposite, and the region between the two unconditional
  // buttons is where that is decided: a conditional anywhere in it would mean the public
  // kitchen never draws the button.
  const between = appSrc.slice(appSrc.indexOf('id="changelog-toggle"'), windows);
  assert.ok(!/BACKUP_BUILD/.test(between), 'in both kitchens — the door is not a filter on who wants the file');

  assert.ok(!/settings-sub-label">Windows App/.test(appSrc), 'the settings row it replaced is gone, not duplicated');
  assert.match(appSrc, /\$\{windowsAppOverlay\(\)\}/, 'the dialog is drawn by the module that owns its behaviour');
  assert.match(appSrc, /const windowsApp = mountWindowsApp\(\$\('#windows-app-overlay'\), \{ sound: playPop \}\);/,
    'wired once, with the kitchen’s own click sounds injected rather than imported');
  assert.match(appSrc, /\$\('#windows-app-toggle'\)\?\.addEventListener\('click', \(\) => \{ playPop\(600\); windowsApp\?\.open\(\); \}\);/,
    'and the button opens it');
});

test('the icon it wears is drawn for it, not borrowed and not a fallback', () => {
  const svg = uiIconSVG('monitor');
  assert.match(svg, /^<svg class="game-svg" viewBox="0 0 32 32" fill="none">/, 'in the house style, at the house size');
  assert.notEqual(svg, uiIconSVG('home'), 'an unknown name silently falls back to the house icon, so this checks the name resolved');
  assert.ok(!/https?:/.test(svg), 'and it references nothing');
  assert.match(appSrc, /<span class="gnav-icon">\$\{uiIconSVG\('monitor'\)\}<\/span>/, 'which is the one the button asks for');
});

/* ==================== the sequence, driven ==================== */

test('it opens on warning one, with the download not on screen', () => {
  const d = dialog();
  assert.equal(d.overlay.hidden, true, 'closed until it is opened');
  d.api.open();
  assert.equal(d.overlay.hidden, false);
  assert.equal(d.warningsShown(), 1, 'the first warning and only the first');
  assert.equal(d.step(), 'Warning 1 of 3');
  assert.equal(d.nextLabel(), 'I read this — warning 2 of 3', 'the click says what it will do next');
  assert.equal(d.downloadHidden(), true, 'no download yet');
  assert.equal(d.releasesHidden(), true, 'and no way around it through the release list either');
  assert.equal(d.doneHidden(), true, 'nothing to dismiss yet but the X');
});

test('each click adds exactly one warning, and the download waits for all three', () => {
  const d = dialog();
  d.api.open();
  d.click(d.$('#windows-app-next'));
  assert.equal(d.warningsShown(), 2, 'the second warning joins the first rather than replacing it');
  assert.equal(d.step(), 'Warning 2 of 3');
  assert.equal(d.downloadHidden(), true, 'still no download with one warning unread');
  assert.equal(d.sounds.at(-1), 600, 'and the step makes the sound the kitchen uses for "forward"');

  d.click(d.$('#windows-app-next'));
  assert.equal(d.warningsShown(), 3, 'all three on screen at once, so the last one can be read against the others');
  assert.equal(d.downloadHidden(), false, 'and only now the download');
  assert.equal(d.releasesHidden(), false, 'with the release list beside it');
  assert.equal(d.nextHidden(), true, 'there is no fourth warning to step to');
  assert.equal(d.doneHidden(), false, 'just a way out');
  assert.match(d.step(), /All three warnings read/, 'the counter says the gate was passed rather than only counting');
});

test('the download is hidden, not disabled, because a disabled anchor is still an anchor', () => {
  const d = dialog();
  d.api.open();
  const link = d.$('#windows-app-download');
  assert.equal(link.hidden, true);
  assert.ok(!link.hasAttribute('disabled'), 'a disabled anchor keeps its href and its place in the tab order');
  assert.equal(link.tagName, 'A', 'and it is a link, because it leaves the page rather than acting in the kitchen');
  assert.equal(link.getAttribute('href'), WINDOWS_APP_URL, 'pointing at the constant rather than at a copy of it');
  assert.equal(link.getAttribute('rel'), 'noopener');
});

test('closing starts again at warning one, however it was closed', () => {
  for (const [how, act] of [
    ['the X', d => d.click(d.$('#windows-app-close'))],
    ['Got it', d => { d.click(d.$('#windows-app-next')); d.click(d.$('#windows-app-next')); d.click(d.$('#windows-app-done')); }],
    ['clicking outside', d => d.click(d.overlay)]
  ]) {
    const d = dialog();
    d.api.open();
    d.click(d.$('#windows-app-next'));
    act(d);
    assert.equal(d.overlay.hidden, true, `closed by ${how}`);
    // Reset and not merely hidden. A closed dialog that still holds a revealed download
    // is one refactor away from handing it over — anything that ever shows the overlay
    // without going through open() would find the button where the last visitor left it.
    assert.equal(d.downloadHidden(), true, `${how}: and the closed dialog is back at the start, not just out of sight`);
    assert.equal(d.warningsShown(), 1, `${how}: with only the first warning revealed`);
    d.api.open();
    assert.equal(d.warningsShown(), 1, `${how}: reopening does not remember where the last visitor got to`);
    assert.equal(d.downloadHidden(), true, `${how}: and does not hand over the button either`);
  }
});

test('a dialog with nothing to mount does not throw', () => {
  assert.equal(mountWindowsApp(null), null, 'the kitchen mounts this unconditionally, so a missing overlay must not take the nav down with it');
});

/* ==================== what the warnings say ==================== */

test('the three warnings are the three reported facts, in the order they were given', () => {
  assert.equal(WINDOWS_APP_WARNINGS.length, 3);
  assert.match(WINDOWS_APP_WARNINGS[0].head, /^WebGPU is not supported in it\./);
  assert.match(WINDOWS_APP_WARNINGS[0].body, /falls back to the CPU/);
  assert.match(WINDOWS_APP_WARNINGS[1].head, /^It is not signed\./);
  assert.match(WINDOWS_APP_WARNINGS[2].head, /^Downloading a utility as an HTML file does not work inside it\./);
  assert.match(WINDOWS_APP_WARNINGS[2].body, /the gift download goes through the same path, so treat it as untried there/,
    'the gift button is not claimed to work either, because it is the same mechanism and nobody has tried it');
});

test('the unsigned warning carries the way past it, and what that way costs', () => {
  const body = WINDOWS_APP_WARNINGS[1].body;
  assert.match(body, /choose <em>Keep<\/em>/, 'the browser holds an unsigned download first');
  assert.match(body, /choose <em>More info<\/em> and then <em>Run anyway<\/em>/, 'then SmartScreen stops it');
  assert.match(body, /tick <em>Unblock<\/em>/, 'and the mark-of-the-web step, for a file that still will not start');
  assert.match(body, /None of those steps make the file safe — they say you are the one vouching for it\./,
    'instructions that read as an endorsement are worse than no instructions');
  const d = dialog();
  assert.match(d.$('#windows-app-warn-2').innerHTML, /Run anyway/, 'and the emphasis survives into the DOM');
});

test('the dialog says whose account it is repeating', () => {
  assert.match(WINDOWS_APP_INTRO, /This repository does not build it, does not hold its bytes, and nobody who works here has run it\./);
  assert.match(WINDOWS_APP_ATTRIBUTION, /its author’s description of it and not a claim this repository can check/);
  assert.match(WINDOWS_APP_ATTRIBUTION, /the service worker that ships with it/, 'with the thing this repository does vouch for named beside it');
  const d = dialog();
  assert.match(d.overlay.textContent, /nobody who works here has run it/, 'both are on screen, not only in the module');
  assert.match(d.overlay.textContent, /not a claim this repository can check/);
});

/* ==================== the link ==================== */

test('the download points at a release asset, and at nothing that is not one', () => {
  assert.equal(WINDOWS_APP_URL, 'https://github.com/the-creative-master/BiteSizedUtilities/releases/latest/download/BiteSizedUtilities.exe',
    'the newest release’s asset of that name, so replacing the wrapper does not strand the link');
  assert.equal(WINDOWS_RELEASES_URL, 'https://github.com/the-creative-master/BiteSizedUtilities/releases',
    'and the list beside it, because the first link is a promise somebody else keeps');
  assert.ok(!/\/pull\//.test(WINDOWS_APP_URL), 'never a pull-request channel: anybody can open one on a public repository');
  assert.ok(!/raw\.githubusercontent|\/blob\//.test(WINDOWS_APP_URL), 'and not the launcher this repository committed, which is a different file');
  assert.ok(!/swisstransfer|sendit|wetransfer|dropbox|drive\.google/i.test(WINDOWS_APP_URL),
    'and not a transfer link, which expires and takes the download with it');
  assert.ok(WINDOWS_APP_URL.endsWith('BiteSizedUtilities.exe'), 'the filename the publisher is asked to use');
});

test('the repository still holds only the launcher it built itself', () => {
  assert.equal(statSync(new URL('../windows/BiteSizedUtilities.exe', import.meta.url)).size, 1536,
    'the hand-written launcher, unchanged by a release that only links a file');
  assert.match(doc, /## The app you can download is not this file/, 'and the doc keeps the two files apart by name');
  assert.match(doc, /\| run by anybody here \| once, and it did not launch \| never \|/,
    'the table says which one has been run, and it is not the one being offered');
});

test('a download button is not an inventory item', () => {
  assert.equal(resolveTools().length, 136, 'no utility was added to answer a request for a download');
  assert.equal(resolveCupboards().length, 9, 'and no cupboard was added to hold one');
});

test('the dialog is dressed in the kitchen', () => {
  assert.match(css, /a\.gbtn \{ text-decoration: none; color: var\(--ink\); \}/,
    'an anchor wearing a button class would otherwise be the only underlined thing in a row of buttons');
  assert.match(css, /\.windows-app-warn \{/, 'the warning box has a rule of its own');
  assert.match(css, /background: var\(--parchment\);\n  border: var\(--outline-thin\);\n  border-left: 5px solid var\(--butter\);/,
    'parchment, the kitchen outline and a tape-yellow edge: how this kitchen says "read this" without saying it in red');
  assert.match(css, /\.windows-app-step \{/, 'and so does the counter that says which warning you are on');
  assert.equal((css.match(/prefers-reduced-motion/g) || []).length, 8, 'nothing here animates, so the reduced-motion count is where it was');
});

/* ==================== how the file gets there ==================== */

test('the file is not in this repository, and the docs say why that is not a choice', () => {
  assert.ok(!/windows\/app\/|BiteSizedUtilities-app/.test(appSrc), 'the button does not point at a blob this repository would have to carry forever');
  assert.match(doc, /cannot be fetched into it from here/, 'the reason is written down: the machine that edits this kitchen can reach GitHub, npm and PyPI and nothing else');
  assert.match(doc, /a transfer\s+link dies at the boundary/, 'so a link handed over in chat is not a route, and the doc does not pretend otherwise');
  assert.match(doc, /published on GitHub by whoever holds it/, 'and what the button points at instead');
  assert.match(doc, /as an attachment\nto the conversation/, 'with the two ways the bytes can actually arrive, named');
  assert.match(doc, /\.github\/workflows\/windows-app\.yml/, 'and where the fetch happens, since it cannot happen here');
});

test('the fetch runs on a runner, and only when somebody with write access presses it', () => {
  assert.match(workflow, /^on:\n  workflow_dispatch:/m, 'dispatch, and dispatch only');
  assert.ok(!/pull_request/.test(workflow),
    'never reachable from a pull request: a job that downloads a binary from a URL and publishes it to everybody is a remote code execution hole with a distribution list, and anybody can open one on a public repository');
  assert.ok(!/^\s+push:/m.test(workflow),
    'and not on a push either, because a transfer link expires and a workflow that re-fetches an expired link fails on every commit');
  assert.match(workflow, /contents: write/, 'the one permission publishing a release asset needs, and no more');
  // The invocation, not a mention: a workflow that only `chmod +x`es the script and then
  // curls the link itself would satisfy a pin on the filename, and would have put the
  // validation this feature depends on back into YAML where nobody reads it.
  assert.match(workflow, /scripts\/fetch-windows-app\.sh "\$APP_URL" "\$APP_TAG" "\$APP_NAME"/,
    'the logic is in a script that can be read, and the workflow actually calls it with all three inputs');
  assert.match(workflow, /sendit\.sh/, 'with the link it was handed, as a visible default rather than as a secret');
  assert.match(workflow, /APP_URL: \$\{\{ github\.event\.inputs\.url \}\}/,
    'and the input reaches the shell through the environment, because an input pasted into a run block is an injection with a form on it');
});

test('the fetcher refuses to publish anything that is not the app', () => {
  // Pinned as the guard and not as the word. `MZ` also appears in the diagnostic that
  // prints what arrived and in a comment, and `MIN_BYTES=` also appears in the line that
  // sets it to nothing: a pin on either word survives a fetcher that publishes whatever
  // it downloaded, which is the only failure this test exists to prevent.
  assert.match(fetcher, /\[ "\$\(head -c2 "\$1"\)" = "MZ" \] \|\| return 1/, 'a PE starts with MZ, and the guard is the guard');
  assert.match(fetcher, /MIN_BYTES=200000/, 'with a size floor of 200 kB under it, because an error page has a magic number of its own');
  assert.match(fetcher, /\[ "\$n" -ge "\$MIN_BYTES" \] \|\| return 1/, 'and the floor is enforced, not merely declared');
  assert.match(fetcher, /sha256sum/, 'and the digest is printed, so what was published can be compared with what arrives');
  // The name the asset gets is the basename of the file uploaded, so the file is staged
  // under that name first. `gh release upload path#label` looks like it renames and does
  // not: the first run of this script published 210 MB as `app.bin` under release notes
  // that said otherwise, and the button asks for a name rather than a label.
  assert.match(fetcher, /STAGED="\$WORK\/\$NAME"/, 'staged under the name the button asks for');
  assert.match(fetcher, /cp "\$FILE" "\$STAGED"/, 'whatever the file was called where it came from');
  assert.match(fetcher, /gh release upload "\$TAG" "\$STAGED" --clobber/,
    'uploaded by that path, replacing the asset rather than failing the second time');
  assert.ok(!/\$FILE#\$\{NAME\}/.test(fetcher), 'and not through the label syntax that caused it');
  // Asking GitHub what it serves, rather than trusting the upload's exit code: a green run
  // is not the same thing as a working button.
  assert.match(fetcher, /PUBLISHED="\$\(gh release view "\$TAG" --json assets --jq '\[\.assets\[\]\.name\] \| join\(" "\)'\)"/,
    'the published names are read back');
  assert.match(fetcher, /\*" \$NAME "\*\)/, 'and the one the button asks for is looked for among them');
  assert.match(fetcher, /so the button would 404/, 'with what a miss means, said out loud');
  assert.match(fetcher, /exit 1/, 'and failing loudly rather than publishing nothing under a name that looks like something');
  assert.match(fetcher, /no release was touched/, 'with the state it leaves behind on failure said out loud');
});
test('the docs tell the publisher the one action only they can do', () => {
  assert.match(doc, /create a release and attach the file\nnamed exactly `BiteSizedUtilities\.exe`/,
    'the filename the link is built from, written down where the publisher will read it');
  assert.match(doc, /answers 404/, 'and what the button does before that happens, rather than leaving it to be discovered');
  assert.match(doc, /refused by CORS/, 'why the kitchen does not check the link first, which is the first thing a reader asks');
  assert.match(readme, /a \*\*Windows app\*\* button in its nav, in both kitchens/, 'the root README says where the button is');
  assert.match(readme, /one click apart/, 'and that the warnings are stepped');
});

/* ==================== the release data ==================== */

test('the notes describe the button and the stepping, at the version already released', () => {
  assert.equal(APP_VERSION, '1.4.6.5', 'folded into the release that is out rather than getting one of its own');
  assert.equal(CHANGELOG[0].version, '1.4.6.5');
  assert.equal(CHANGELOG[1].version, '1.4.6');
  const said = CHANGELOG[0].groups.flatMap(g => g.items).join(' ');
  assert.match(said, /The nav has a Windows app button now, in both kitchens/);
  assert.match(said, /They come one at a time, a click apart/);
  assert.match(said, /the download is not on screen until all three have been/);
  assert.match(said, /Closing the dialog starts again at warning one/);
  assert.ok(!/Settings (row|has)/.test(said), 'and it no longer describes the settings row it replaced');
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
  assert.match(said, /a Windows app button in the kitchen nav/, 'as the button it ended up being');
  assert.match(said, /the counter stayed at 2/, 'and why nothing moved');
});
