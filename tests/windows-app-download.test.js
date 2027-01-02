/**
 * The Windows app button: in the nav of both kitchens, and two warnings deep.
 *
 * Two kinds of assertion live here and the split is deliberate.
 *
 * The sequence is driven, not pinned. `windows-app.js` exists as its own module for one
 * reason: the interesting property of this dialog is an order — warning one when it
 * opens, one more per click, the download unreachable until both have been on
 * screen, and opening again starting over. Source text can prove the words are in a
 * file. It cannot prove the second click reveals the second warning, that the download
 * is still hidden at that moment, or that closing does not leave the button where the
 * last visitor got to. Those are the only ways this feature can be wrong, so a real DOM
 * is built and the buttons are pressed.
 *
 * The placement is pinned, because placement is a fact about `app.js` text: the button
 * is in the nav, after Settings, in both builds, and the row that used to be in Settings
 * is gone. A download that takes two warnings to reach is no good if nobody finds it,
 * and "not behind the door" is the kind of claim that quietly regresses when somebody
 * tidies the nav.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  WINDOWS_APP_URL, WINDOWS_APP_ZIP_URL, WINDOWS_RELEASES_URL, WINDOWS_APP_WARNINGS,
  WINDOWS_APP_INTRO, WINDOWS_APP_ATTRIBUTION, windowsAppOverlay, mountWindowsApp
} from '../windows-app.js';
import { uiIconSVG } from '../icons-25d.js';
import { APP_VERSION, CHANGELOG, TVBR, KC, TVBR_CYCLE, APP_VERSION_EXTENDED, TVBR_LOG } from '../changelog.js';
import { resolveTools, resolveCupboards } from '../catalog.js';

const appSrc = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../windows/README.md', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const buildWorkflow = readFileSync(new URL('../.github/workflows/desktop-release.yml', import.meta.url), 'utf8');
const launcher = readFileSync(new URL('../desktop/launcher.py', import.meta.url), 'utf8');
const requirements = readFileSync(new URL('../desktop/requirements-desktop.txt', import.meta.url), 'utf8');
const bat = readFileSync(new URL('../desktop/build_windows.bat', import.meta.url), 'utf8');
const desktopDoc = readFileSync(new URL('../desktop/DESKTOP-BUILD.md', import.meta.url), 'utf8');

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
    zipHidden: () => $('#windows-app-download-zip').hidden,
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
  assert.equal(d.step(), 'Warning 1 of 2');
  assert.equal(d.nextLabel(), 'I read this — warning 2 of 2', 'the click says what it will do next');
  assert.equal(d.downloadHidden(), true, 'no download yet');
  assert.equal(d.zipHidden(), true, 'and the zip beside it is behind the same gate');
  assert.equal(d.releasesHidden(), true, 'and no way around it through the release list either');
  assert.equal(d.doneHidden(), true, 'nothing to dismiss yet but the X');
});

test('each click adds exactly one warning, and the download waits for both', () => {
  const d = dialog();
  d.api.open();
  d.click(d.$('#windows-app-next'));
  assert.equal(d.warningsShown(), 2, 'the second warning joins the first rather than replacing it, both on screen at once');
  assert.equal(d.sounds.at(-1), 600, 'and the step makes the sound the kitchen uses for "forward"');
  assert.equal(d.downloadHidden(), false, 'and only now the download');
  assert.equal(d.zipHidden(), false, 'with the zip offered beside the exe, and neither before both warnings');
  assert.equal(d.releasesHidden(), false, 'with the release list beside it');
  assert.equal(d.nextHidden(), true, 'there is no third warning to step to');
  assert.equal(d.doneHidden(), false, 'just a way out');
  assert.match(d.step(), /All warnings read/, 'the counter says the gate was passed rather than only counting');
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
  const zip = d.$('#windows-app-download-zip');
  assert.equal(zip.hidden, true, 'the zip sits behind the same gate');
  assert.equal(zip.getAttribute('href'), WINDOWS_APP_ZIP_URL, 'and points at the folder build');
});

test('closing starts again at warning one, however it was closed', () => {
  for (const [how, act] of [
    ['the X', d => d.click(d.$('#windows-app-close'))],
    ['Got it', d => { d.click(d.$('#windows-app-next')); d.click(d.$('#windows-app-done')); }],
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
    assert.equal(d.zipHidden(), true, `${how}: and the zip is behind the gate again too`);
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

test('the two warnings are the two reported facts, in the order they were given', () => {
  assert.equal(WINDOWS_APP_WARNINGS.length, 2);
  assert.match(WINDOWS_APP_WARNINGS[0].head, /^WebGPU is still not supported in it\./);
  assert.match(WINDOWS_APP_WARNINGS[0].body, /falls back to the CPU/);
  assert.match(WINDOWS_APP_WARNINGS[0].body, /GPU rasterization, accelerated 2d canvas/,
    'and the GPU half of the split is stated in the same warning: rasterization and canvas on, WebGPU not asked for');
  assert.doesNotMatch(WINDOWS_APP_WARNINGS[0].body, /sets --enable-unsafe-webgpu/,
    'and the warning no longer claims the wrapper asks Chromium for WebGPU — 1.0.0 stripped that flag');
  assert.match(WINDOWS_APP_WARNINGS[1].head, /^It is not signed\./);
  assert.ok(!WINDOWS_APP_WARNINGS.some(w => /HTML file/i.test(w.head)),
    'and the HTML-download warning is gone: the exe handed over here handles downloads itself — its launcher asks where to save the file — so warning that HTML downloads do not work inside it would be warning about a build that no longer exists');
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

test('the dialog separates what the source says from what anybody has run', () => {
  assert.match(WINDOWS_APP_INTRO, /The source is in this repository at desktop\/, a Windows runner builds both shapes/,
    'the build is claimed because it is now true, and the gap in it is named in the same sentence');
  assert.match(WINDOWS_APP_ATTRIBUTION, /the source is here to read/, 'and the updater is described as a reading rather than as a report');
  assert.match(WINDOWS_APP_ATTRIBUTION, /checks the sha256 GitHub reports for that asset/, 'with the one check that is worth naming');
  assert.match(WINDOWS_APP_ATTRIBUTION, /no Windows machine and no built exe exists in this repository/,
    'so the limit of what was done here is stated, not left to be inferred from a green run');
  assert.match(WINDOWS_APP_ATTRIBUTION, /the service worker that ships with it/, 'and the thing this repository does vouch for is named beside it');
  const d = dialog();
  assert.match(d.overlay.textContent, /nobody who works here has run the result/, 'both are on screen, not only in the module');
  assert.match(d.overlay.textContent, /What nobody here can check is whether it works/);
});

/* ==================== the link ==================== */

test('the download points at a release asset, and at nothing that is not one', () => {
  assert.equal(WINDOWS_APP_URL, 'https://github.com/the-creative-master/BiteSizedUtilities/releases/latest/download/BiteSizedUtilities.exe',
    'the current desktop release’s single exe at the stable latest address — desktop 1.0.0 promoted a full release carrying both shapes to Latest, which is what makes the latest addresses safe');
  assert.equal(WINDOWS_APP_ZIP_URL, 'https://github.com/the-creative-master/BiteSizedUtilities/releases/latest/download/BiteSizedUtilities-win64.zip',
    'and the same release’s folder build beside it, under the name the publisher is asked to use, at the same stable address');
  assert.equal(WINDOWS_RELEASES_URL, 'https://github.com/the-creative-master/BiteSizedUtilities/releases',
    'and the list beside it, because the first link is a promise somebody else keeps');
  assert.ok(!/\/pull\//.test(WINDOWS_APP_URL), 'never a pull-request channel: anybody can open one on a public repository');
  assert.ok(!/raw\.githubusercontent|\/blob\//.test(WINDOWS_APP_URL), 'and not the launcher this repository committed, which is a different file');
  assert.ok(!/swisstransfer|sendit|wetransfer|dropbox|drive\.google/i.test(WINDOWS_APP_URL),
    'and not a transfer link, which expires and takes the download with it');
  assert.ok(!/\/pull\//.test(WINDOWS_APP_ZIP_URL), 'the zip likewise never points at a pull-request channel');
  assert.ok(!/raw\.githubusercontent|\/blob\//.test(WINDOWS_APP_ZIP_URL), 'and likewise not at the committed launcher');
  assert.ok(!/swisstransfer|sendit|wetransfer|dropbox|drive\.google/i.test(WINDOWS_APP_ZIP_URL),
    'and likewise not at a transfer link');
  assert.ok(WINDOWS_APP_URL.endsWith('BiteSizedUtilities.exe'), 'the filename the publisher is asked to use');
  assert.ok(WINDOWS_APP_ZIP_URL.endsWith('BiteSizedUtilities-win64.zip'), 'and the zip under the name the publisher is asked to use');
});

test('the window keeps what it fetches, and asks about an update after it has painted', () => {
  // The kitchen is not in the exe. The window loads it from the hosted site, so a
  // launch that keeps nothing pays for the stylesheet, the fonts and a JavaScript
  // bundle of over a megabyte every single time, and starts from a kitchen that
  // remembers no setting, no saved thread and no pasted key.
  assert.match(launcher, /profile = QWebEngineProfile\(PROFILE_NAME\)/,
    'a profile with a name of its own, rather than the built-in default');
  assert.match(launcher, /profile\.setPersistentStoragePath\(str\(root \/ "storage"\)\)/,
    'with the page\u2019s own storage on a path this wrapper chose');
  assert.match(launcher, /profile\.setCachePath\(str\(root \/ "cache"\)\)/, 'and the HTTP cache on one');
  assert.match(launcher, /HttpCacheType\.DiskHttpCache/, 'on disk, which is the only kind that outlives the process');
  assert.match(launcher, /PersistentCookiesPolicy\.ForcePersistentCookies/, 'and cookies kept rather than session-only');
  assert.match(launcher, /self\.profile = build_profile\(\)/,
    'held on the window for as long as it lives, because a page whose profile is collected has nothing to read from');
  assert.match(launcher, /AppPage\(self\.profile, self\.web\)/, 'and it is the profile the page is built on');
  assert.match(launcher, /PAGE_BACKGROUND = "#eccd8f"/,
    'the kitchen\u2019s own body colour, taken from index.html');
  assert.match(launcher, /page\.setBackgroundColor\(QColor\(PAGE_BACKGROUND\)\)/,
    'so the frame before the first paint is not white');

  // One HTTPS request to api.github.com, started in __init__, used to run while the
  // page itself was still being fetched: two requests on the machine that is waiting,
  // at the moment the wait is felt.
  assert.match(launcher, /self\.web\.loadFinished\.connect\(self\.page_is_up\)/,
    'the check now waits for the paint');
  assert.match(launcher, /if self\.checker_asked:\n\s*return/,
    'and is asked once, because loadFinished also fires for a failed load and for every navigation after it');
  assert.doesNotMatch(launcher, /self\.checker\.start\(\)\n\s*self\.downloader/,
    'it is no longer started where the window is built');

  assert.match(doc, /## What the window keeps/, 'and the doc says what is kept, and what was never measured');
  assert.match(doc, /has not been measured here and cannot be/, 'including the part nobody here can observe');
});

test('the repository still holds only the launcher it built itself', () => {
  assert.equal(statSync(new URL('../windows/BiteSizedUtilities.exe', import.meta.url)).size, 1536,
    'the hand-written launcher, unchanged by a release that only links a file');
  assert.match(doc, /## The app you can download is not this file/, 'and the doc keeps the two files apart by name');
  assert.match(doc, /\| run by anybody here \| once, and it did not launch \| never; no Windows machine exists here \|/,
    'the table says which one has been run, and it is not the one being offered');
  assert.match(doc, /\| source \| none; hand-assembled bytes, described above \| `desktop\/launcher\.py`, 670 lines of Python, in this repository \|/,
    'and which one has source somebody can read, since that is the whole difference between them now');
});

test('a download button is not an inventory item', () => {
  assert.equal(resolveTools().length, 151, 'no utility was added to answer a request for a download');
  assert.equal(resolveCupboards().length, 10, 'and no cupboard was added to hold one');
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

test('the bytes are not committed, and the thing that makes them is', () => {
  assert.ok(!/windows\/app\/|BiteSizedUtilities-app/.test(appSrc), 'the button does not point at a blob this repository would have to carry forever');
  assert.match(doc, /Nothing can be fetched into the machine that edits this repository/, 'the reason is written down: that machine can reach GitHub, npm and PyPI and nothing else');
  assert.match(doc, /a transfer\s+link dies at the TLS handshake rather than being\nrefused/,
    'which is why the earlier attempt to fetch a binary into a release was the wrong shape for this repository, and the doc keeps saying so');
  assert.match(doc, /which is why the source is committed and the build runs on a runner/, 'and what was done about it');
  assert.match(doc, /\.github\/workflows\/desktop-release\.yml/, 'with the workflow named where a reader will look for it');
  const ignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
  assert.match(ignore, /^desktop\/\.venv-desktop\/$/m, 'the venv build_windows.bat makes is not committed');
  assert.match(ignore, /^desktop\/build\/$/m, 'nor is PyInstaller\'s intermediate folder');
  assert.match(ignore, /^desktop\/\*\.spec$/m, 'nor the spec file it writes next to the source');
  assert.ok(!/^desktop\/desktop-assets/m.test(ignore),
    'while the icon and the png are deliberately not ignored, because a build cannot invent them');
  assert.match(ignore, /^dist\/$/m, 'which is the line that keeps the exe itself out of the repository');
  assert.ok(existsSync(new URL('../desktop/desktop-assets/BiteSizedUtilities.ico', import.meta.url)), 'and the icon is here');
  assert.ok(existsSync(new URL('../desktop/desktop-assets/BiteSizedUtilities.png', import.meta.url)), 'and so is the png the window is built from');
});

test('the wrapper syncs the hosted kitchen to disk and serves the copy, and nothing else', () => {
  assert.match(launcher, /^SITE_BASE_URL = "https:\/\/the-creative-master\.github\.io\/BiteSizedUtilities\/\"$/m,
    'it syncs from the site the Pages workflow publishes, so the app is not a second kitchen with its own drift');
  assert.match(launcher, /http:\/\/127\.0\.0\.1:\{port\}\/\?desktop-app=1/, 'and serves the synced copy from loopback, never the hosted page itself');
  assert.match(launcher, /prepare_core\(/, 'checking the manifest first is the launch path, not an optional extra');
  assert.match(launcher, /GITHUB_REPO = "the-creative-master\/BiteSizedUtilities"/, 'and it looks for its updates on this repository, not on a fork of it');
  assert.match(launcher, /ZIP_ASSET_NAME = "BiteSizedUtilities-win64\.zip"/, 'asking for the onedir zip the kitchen\'s button asks for');
  assert.match(launcher, /APP_FOLDER_NAME = "BiteSizedUtilities"/, 'and naming the folder the zip carries, because the extracted exe has to be found inside it');
  assert.match(launcher, /EXE_ASSET_NAME = "BiteSizedUtilities\.exe"/, 'and still accepting the single exe of the pre-onedir releases, so a 0.5.0 install updates straight to a folder');
  assert.match(launcher, /QTWEBENGINE_CHROMIUM_FLAGS/, 'the Chromium flags are set at startup, before Qt is imported');
  assert.match(launcher, /--enable-gpu-rasterization/, 'GPU rasterization on — the GPU half of the 1.0.0 split');
  assert.match(launcher, /--enable-accelerated-2d-canvas/, 'accelerated 2d canvas on beside it');
  assert.match(launcher, /--ignore-gpu-blocklist/, 'and the blocklist skipped, so a conservative driver profile cannot quietly software-render the window');
  assert.match(launcher, /token != "--enable-unsafe-webgpu"/, 'WebGPU is stripped if a caller\'s environment already carries it, and this wrapper never adds it — GPU yes, WebGPU no');
  assert.match(launcher, /self\.profile\.downloadRequested\.connect\(self\.on_download_requested\)/,
    'and downloads the page asks for are handled in the window: the profile\'s downloadRequested signal is wired to the save-dialog handler');
  assert.match(launcher, /QFileDialog\.getSaveFileName\(self, "Save file", initial\)/,
    'which asks where to save, starting from the page\'s suggested filename');
  assert.match(launcher, /download\.accept\(\)/, 'and accepts the request only once a destination was chosen — including the HTML files utilities save');
  assert.match(launcher, /setDownloadPath/, 'with a named download folder on the profile as the backstop Qt needs somewhere to write');
  assert.match(launcher, /QDesktopServices\.openUrl/, 'and any other host is handed to the browser rather than loaded in the app');
  assert.match(launcher, /MAX_UPDATE_BYTES = 600_000_000/, 'with a ceiling on what an update is allowed to be');
  const pins = requirements.split('\n').filter(l => l.trim() && !l.startsWith('#'));
  assert.equal(pins.length, 2, 'two pinned dependencies and no floating ones');
  assert.ok(pins.every(l => l.includes('==')), 'both pinned with ==, because a resolved-fresh PySide6 is a different build each month');
  assert.match(requirements, /^# Python desktop shell: Qt WebEngine inside the app window; no Node\/\.NET\/winget\.$/m,
    'with what it is and what it does not need, said in the file itself');
  assert.match(requirements, /^PySide6-WebEngine==6\.12\.1\.140$/m);
  assert.match(requirements, /^pyinstaller==6\.22\.3$/m);
});

test('the same build command appears in the batch file, the workflow and the doc', () => {
  const flags = '--clean --noconfirm --windowed --name BiteSizedUtilities --icon desktop-assets\\BiteSizedUtilities.ico --add-data "desktop-assets;desktop-assets" --collect-all PySide6.QtWebEngineCore --collect-all PySide6.QtWebEngineWidgets --collect-all shiboken6 launcher.py';
  assert.ok(buildWorkflow.includes(`pyinstaller ${flags}`), 'a local build and a published one are the same build');
  assert.ok(bat.includes(flags), 'which the batch file states once rather than three times slightly differently');
  const onefile = '--clean --noconfirm --onefile --windowed --name BiteSizedUtilities --icon desktop-assets\\BiteSizedUtilities.ico --add-data "desktop-assets;desktop-assets" --collect-all PySide6.QtWebEngineCore --collect-all PySide6.QtWebEngineWidgets --collect-all shiboken6 launcher.py';
  assert.ok(buildWorkflow.includes(`pyinstaller ${onefile}`), 'and the single-file exe is the same command with --onefile, so the two shapes differ in exactly one flag');
  assert.ok(bat.includes(onefile), 'in the batch file beside the folder build');
  assert.match(desktopDoc, /builds both shapes with the same PyInstaller commands as the batch file/, 'and the doc says the runner does not do something else');
  assert.match(desktopDoc, /Python 3\.15\.2 on `PATH`/, 'with the interpreter named, because 3.15 is not the version a reader would assume');
  assert.match(desktopDoc, /cp310-abi3/, 'and the reason 3.15 works at all is written down rather than left as luck');
  assert.match(buildWorkflow, /cp310-abi3/, 'and the reason it works on 3.15 is written down: a stable-ABI wheel, not luck');
});

test('the build runs on a Windows runner, and only on a tag or a press by somebody with write access', () => {
  assert.match(buildWorkflow, /^  push:\n    tags:\n      - 'desktop-v\*'$/m, 'a desktop tag, which takes write access to push');
  assert.match(buildWorkflow, /^  workflow_dispatch:/m, 'or the button');
  assert.ok(!/pull_request/.test(buildWorkflow),
    'never reachable from a pull request: this job publishes an executable that the kitchen hands to whoever presses a button, and anybody can open a pull request on a public repository');
  assert.ok(!/branches:/.test(buildWorkflow), 'and not on a branch push either, so a commit cannot publish a release');
  assert.match(buildWorkflow, /^permissions:\n  contents: write$/m, 'the one permission publishing a release asset needs, and no more');
  assert.match(buildWorkflow, /^    runs-on: windows-latest$/m, 'on Windows, because that is the only place a Windows exe can be built');
  assert.match(buildWorkflow, /working-directory: desktop/, 'in the folder the source lives in');
  assert.match(buildWorkflow, /python-version: '3\.15\.2'/, 'pinned to the interpreter asked for, not to a moving `3.x`');
  assert.match(buildWorkflow, /python -m pip install -r requirements-desktop\.txt/, 'installing the pinned file rather than resolving fresh');
  assert.match(buildWorkflow, /EVENT_NAME: \$\{\{ github\.event_name \}\}/, 'and every outside value reaches the shell through env');
  assert.ok(!/\$\{\{ inputs\.version \}\}'/.test(buildWorkflow), 'with nothing interpolated into a run block, which would be an injection with a form on it');
});

test('the workflow publishes only what it measured, and proves it published that', () => {
  // Pinned as the guards and not as the words. `MZ` also appears in the diagnostic that
  // prints the failure, and a pin on a bare `20000000` would be satisfied by the comment
  // that explains the floor: what has to survive a mutation is the test that fails.
  assert.match(buildWorkflow, /\[ "\$\(head -c2 "\$f"\)" = "MZ" \] \|\| \{ echo "the built file does not start with MZ"; exit 1; \}/,
    'a PE starts with MZ, and the guard is the guard');
  assert.match(buildWorkflow, /\[ "\$bytes" -ge 20000000 \] \|\| \{ echo "the built folder is \$bytes bytes, which is not a WebEngine bundle"; exit 1; \}/,
    'with a 20 MB floor under it, because a WebEngine bundle is a couple of hundred MB and a stub is not one');
  assert.match(buildWorkflow, /\[ -f "\$e" \] \|\| \{ echo "PyInstaller reported success and there is no exe at \$e"; exit 1; \}/,
    'and the exe gets the same existence check, at its own path');
  assert.match(buildWorkflow, /\[ "\$\(head -c2 "\$e"\)" = "MZ" \] \|\| \{ echo "the onefile exe does not start with MZ"; exit 1; \}/,
    'with its own PE check');
  assert.match(buildWorkflow, /\[ "\$bytes" -ge 20000000 \] \|\| \{ echo "the onefile exe is \$bytes bytes, which is not a WebEngine bundle"; exit 1; \}/,
    'and its own 20 MB floor');
  assert.match(buildWorkflow, /\[ -f "\$f" \] \|\| \{ echo "PyInstaller reported success and there is no exe at \$f"; exit 1; \}/,
    'and it does not take PyInstaller\'s word for having produced anything');
  // The name the asset gets is the basename of the file uploaded. `gh release upload
  // path#label` looks like it renames and does not: the first publish from this repository
  // put 210 MB up as `app.bin` under notes that said otherwise, with a green run.
  // Both invocations pass $latest_flag, and a pin on the invocations survives dropping
  // either one. The edit line is what a re-publish of the same tag takes, and the create
  // line is what a first publish takes. The flag is --latest by default and is cleared
  // for an -rcN version in favour of --prerelease (1.5.2), so a full release is what
  // `releases/latest` resolves to and an rc never quietly becomes it.
  assert.match(buildWorkflow, /gh release edit "\$tag" --notes "\$body" \$latest_flag \$pre_flag/, 'published through the flag when the tag already existed');
  assert.match(buildWorkflow, /--notes "\$body" \$latest_flag \$pre_flag --target "\$GITHUB_SHA"/, 'and when it was created');
  assert.equal((buildWorkflow.match(/latest_flag="--latest"/g) || []).length, 1, 'the default is latest, assigned once');
  assert.match(buildWorkflow, /\*-rc\*\) latest_flag=""; pre_flag="--prerelease"/, 'and an rc clears latest for prerelease instead, so the button keeps serving the last full release');
  assert.match(buildWorkflow, /"dist\/BiteSizedUtilities-win64\.zip" --clobber/, 'uploaded by a path whose basename is the name the button asks for');
  assert.match(buildWorkflow, /"dist\/BiteSizedUtilities\.exe" --clobber/, 'and the exe uploaded by a path whose basename is the name the button asks for');
  assert.ok(!/#BiteSizedUtilities-win64\.zip/.test(buildWorkflow), 'and not through the label syntax that caused it');
  assert.ok(!/#BiteSizedUtilities\.exe/.test(buildWorkflow), 'and the exe not through the label syntax either');
  assert.match(buildWorkflow, /published="\$\(gh api "repos\/\$GITHUB_REPOSITORY\/releases\/tags\/\$tag" --jq '\[\.assets\[\]\.name\] \| join\(" "\)'\)"/,
    'the published names are read back from GitHub rather than inferred from an exit code');
  assert.match(buildWorkflow, /\*" BiteSizedUtilities-win64\.zip "\*\) echo "asset name: BiteSizedUtilities-win64\.zip" ;;/, 'and the one asked for is looked for among them');
  assert.match(buildWorkflow, /\*" BiteSizedUtilities\.exe "\*\) echo "asset name: BiteSizedUtilities\.exe" ;;/, 'and the other asked for is looked for among them too');
  assert.match(buildWorkflow, /the zip the button asks for is not among them"; exit 1/, 'with what a miss means, said out loud');
  assert.match(buildWorkflow, /the exe the button asks for is not among them"; exit 1/, 'for the exe as well');
  assert.match(buildWorkflow, /remote_zip="\$\(gh api "repos\/\$GITHUB_REPOSITORY\/releases\/tags\/\$tag" --jq '\.assets\[\] \| select\(\.name=="BiteSizedUtilities-win64\.zip"\) \| \.digest'\)"/,
    'and GitHub\'s own digest for the zip is fetched');
  assert.match(buildWorkflow, /remote_exe="\$\(gh api "repos\/\$GITHUB_REPOSITORY\/releases\/tags\/\$tag" --jq '\.assets\[\] \| select\(\.name=="BiteSizedUtilities\.exe"\) \| \.digest'\)"/,
    'and for the exe beside it');
  assert.match(buildWorkflow, /if \[ "\$remote_zip" != "sha256:\$\{ZIP_SHA256\}" \]; then/, 'then compared with the sha256 computed on the runner');
  assert.match(buildWorkflow, /zip digest mismatch: built sha256:\$\{ZIP_SHA256\}, published \$remote_zip/, 'with the mismatch printed');
  assert.match(buildWorkflow, /if \[ "\$remote_exe" != "sha256:\$\{EXE_SHA256\}" \]; then/, 'and the exe compared the same way');
  assert.match(buildWorkflow, /exe digest mismatch: built sha256:\$\{EXE_SHA256\}, published \$remote_exe/, 'with its mismatch printed too');
  assert.equal((buildWorkflow.match(/exit 1/g) || []).length, 10,
    'and ten ways to fail loudly — no folder, not a PE, too small, no exe, not a PE, too small, the wrong zip name, the wrong exe name, two digest mismatches — none of them silent');
});

test('the updater offers nothing that is not newer, and asks before it takes anything', () => {
  assert.match(launcher, /releases\/latest"/, 'it reads the same release the button resolves through');
  assert.match(launcher, /if not latest or not current or latest <= current:/, 'and offers nothing unless the tag parses to a version greater than its own');
  assert.ok(launcher.includes('re.search(r"(\\d+(?:\\.\\d+){1,3})", value or "")'),
    'by finding the digits in the tag, so a `desktop-v` prefix does not confuse it');
  assert.match(launcher, /if item\.get\("name"\) in \(ZIP_ASSET_NAME, EXE_ASSET_NAME\)/, 'requiring an asset of either name the app ships under, the zip read first');
  assert.match(launcher, /startswith\("https:\/\/github\.com\/"\)/, 'from GitHub and nowhere else');
  assert.match(launcher, /QMessageBox\.question/, 'and it asks, rather than downloading first and explaining after');
  assert.match(launcher, /if size and not 1_000_000 <= size <= MAX_UPDATE_BYTES:/, 'refusing a declared size outside its bounds');
  assert.match(launcher, /if not 1_000_000 <= len\(payload\) <= MAX_UPDATE_BYTES:/, 'and the size it actually got');
  assert.match(launcher, /if hashlib\.sha256\(payload\)\.hexdigest\(\) != expected:/, 'checking the digest GitHub reported for the asset');
  assert.match(launcher, /if not getattr\(sys, "frozen", False\) or os\.name != "nt":/,
    'and it only replaces itself when it is a frozen exe on Windows, so a dev run cannot overwrite a source tree');
  assert.match(doc, /## What the updater does, read rather than reported/, 'the doc labels this as a reading of the source, not as an observation');
  assert.match(doc, /deliberately never asks for WebGPU/, 'and the doc states the 1.0.0 split the same way the warning does: GPU on, WebGPU not asked for');
});

test('the fetch route is gone, and nothing left points at a link that expires', () => {
  assert.ok(!existsSync(new URL('../scripts/fetch-windows-app.sh', import.meta.url)), 'the script that downloaded a binary and republished it is deleted');
  assert.ok(!existsSync(new URL('../.github/workflows/windows-app.yml', import.meta.url)), 'and so is the workflow that ran it');
  const scripts = readdirSync(new URL('../scripts', import.meta.url)).filter(n => /windows-app|fetch-windows/.test(n));
  assert.deepEqual(scripts, [], 'with nothing of the same shape left under another name');
  for (const [name, text] of [['windows-app.js', appSrc], ['changelog.js', readFileSync(new URL('../changelog.js', import.meta.url), 'utf8')], ['README.md', readme], ['windows/README.md', doc], ['desktop/launcher.py', launcher], ['desktop-release.yml', buildWorkflow]]) {
    assert.ok(!/swisstransfer|sendit\.sh|wetransfer|dropbox|drive\.google|transfer\.sh/i.test(text),
      `${name} names no transfer host: a link made in chat is dead within days, and a repository that keeps pointing at one keeps a broken button`);
  }
  assert.ok(!/does not build it|cannot build|is not built here/.test(appSrc), 'and the words that said this repository could not build it are gone with the reason they were true');
  assert.match(doc, /That rule has a scar on it/, 'while what went wrong first is still written down, without the link that caused it');
  assert.match(doc, /Its tag parsed as 1\.4\.6\.5, which is greater than the wrapper\'s own `0\.1\.0`/,
    'including the failure mode: two version namespaces cannot share one latest release');
});

test('releases belong to the desktop app, so the button and the updater agree', () => {
  assert.match(doc, /## Releases on this repository belong to the desktop app/);
  // Both named the file the version lived in, and 1.4.8 moved it: the release notes came
  // out of the entry chunk and the constants went with them into app-version.js, so the
  // rule is unchanged and the filename in it is not.
  assert.match(doc, /Kitchen versions\ntherefore live in `app-version\.js` and the README badge, and are not published as releases\./,
    'because a kitchen release with no exe in it would 404 the button while the updater reported nothing to install');
  assert.match(buildWorkflow, /Kitchen versions live in `app-version\.js` and the\n# README badge and are deliberately not published as releases\./, 'and the workflow says the same where a publisher will read it');
  assert.match(desktopDoc, /## Releases belong to the desktop app/, 'the folder doc explains its own tag namespace too');
  assert.match(desktopDoc, /A release tagged `v1\.4\.6\.5` — a kitchen version,\nholding a binary fetched rather than built — made the app think an update existed/,
    'with the collision named as the thing to avoid, and the reason it happened');
  assert.match(desktopDoc, /the workflow refuses a version that is not `\\d\+\\\.\\d\+\\\.\\d\+`/, 'and what stops it happening again');
});

test('the docs tell the reader what the button cannot check for itself', () => {
  assert.match(doc, /refused by CORS/, 'why the kitchen does not check the link first, which is the first thing a reader asks');
  assert.match(doc, /answer 404 on an asset that is\s+not there/, 'and what the button does when the release is missing it');
  assert.match(doc, /the download is not on screen until\s+both have been/, 'with the stepping stated rather than merely implemented');
  assert.match(readme, /a \*\*Windows app\*\* button in its nav, in both kitchens/, 'the root README says where the button is');
  assert.match(readme, /one click apart/, 'and that the warnings are stepped');
  assert.match(readme, /built from the Python source\s+in \[`desktop\/`\]\(desktop\/\) by\s+a Windows runner/, 'the root README says where the file comes from, and links the source');
});

/* ==================== the release data ==================== */

test('the notes describe the button and the stepping, at the version already released', () => {
  // Found by version rather than by position. This test read CHANGELOG[0] while
  // 1.4.6.5 was the newest release, and stopped being about the Windows app the
  // moment another release shipped above it: the claim is about the release the
  // button went out in, which is a fact about that entry and not about today.
  const rel = CHANGELOG.find(e => e.version === '1.4.6.5');
  assert.ok(rel, 'the Windows app is documented in the release it shipped in, and that entry is still in the list');
  // The claim is that the Windows work was folded into the release that was already
  // out rather than getting a version of its own, so it is pinned as a fact about the
  // list. This assertion used to read `APP_VERSION === '1.4.7'`, which is the
  // position-dependency the comment above says this test was rewritten to remove: it
  // broke the moment 1.4.7.1 shipped, without anything about the Windows app having
  // moved. What is true and stays true is that exactly one release documents the
  // button, and no release was cut for it alone.
  assert.deepEqual(
    CHANGELOG.filter(e => /Windows app button/.test(e.groups.flatMap(g => g.items).join(' '))).map(e => e.version),
    ['1.4.6.5'], 'one release documents the button, and no release was cut for it alone');
  assert.equal(CHANGELOG[CHANGELOG.indexOf(rel) + 1].version, '1.4.6', 'with the release before it below it');
  const said = rel.groups.flatMap(g => g.items).join(' ');
  assert.match(said, /The nav has a Windows app button now, in both kitchens/);
  assert.match(said, /They come one at a time, a click apart/);
  assert.match(said, /the download is not on screen until all three have been/);
  assert.match(said, /Closing the dialog starts again at warning one/);
  // What the notes claim about the file, now that this repository builds it. These were
  // rewritten when the source arrived, and an unpinned rewrite is a rewrite a later edit can
  // quietly undo — the first mutant run put the old words back and nothing noticed.
  assert.match(said, /built from the Python source in desktop\/ by a Windows runner and published under a desktop-v tag/,
    'where the file comes from, with the folder and the tag namespace named');
  assert.match(said, /nobody who works here has run the result/, 'and the limit of what that gets you');
  assert.match(said, /the wrapper is 210 lines of Python in this repository rather than a binary from somewhere else/,
    'why the notes can describe the updater at all now');
  assert.match(said, /checks the sha256 GitHub reports for the asset/, 'with the one check worth naming');
  assert.match(said, /waits for its own process to exit before it copies over itself and restarts/,
    'and the part of a self-update that is easy to get wrong');
  assert.match(said, /QtWebEngine's Chromium for WebGPU at startup/, 'what the wrapper asks for, as against what the driver answers');
  assert.match(said, /the wrapper wires up no download handler at all/, 'what made the HTML-download warning true in that release');
  assert.match(said, /the wrapper's Python source with the workflow that builds it on a Windows runner/,
    'so the group says the source shipped, not only the button');
  assert.doesNotMatch(said, /does not build it|does not hold its bytes|its author's description|author reports|cannot check/,
    'and none of the sentences that were true when the bytes came from somewhere else');
  assert.ok(!/Settings (row|has)/.test(said), 'and it no longer describes the settings row it replaced');
  assert.doesNotMatch(said, /\d+\.\d+S\d+/, 'no snapshot label in the public notes');
  assert.doesNotMatch(said, /tvbr|tvar|dontaskme|backup\.html|backupkitchen|passphrase/i, 'and none of the internal names either');
  assert.ok(rel.groups.every(g => g.items.every(i => i.length > 20)), 'no item is a stub');
});

test('a release moves the public version and leaves the open cycle where it was', () => {
  // Also found by version. 1.4.6.5 moved the public version and added nothing
  // behind the door, and the entry that was newest when it shipped says so in
  // those words. The counter has moved since, for a reason of its own — the build
  // behind the door changed underneath an open cycle — so what is pinned here is
  // that entry and the day it was written, not the counter as it reads now.
  const then = TVBR_LOG.find(e => e.version === '1.5S2');
  assert.ok(then, 'the build that was newest when 1.4.6.5 shipped is still documented');
  assert.notEqual(APP_VERSION, '1.4.6.5', 'the public version has moved on since, which is what a release does');
  assert.equal(TVBR_CYCLE, '1.5');
  assert.equal(APP_VERSION_EXTENDED, `${APP_VERSION}BKB`, 'and the label behind the door now reads the shipped release plus the kitchen word \u2014 1.5 closed the cycle this entry was written inside, so neither counter is consulted any moreit');
  const said = then.groups.flatMap(g => g.items).join(' ');
  assert.match(said, /1\.4\.6\.5/, 'the entry records that a release happened around it');
  assert.match(said, /a Windows app button in the kitchen nav/, 'as the button it ended up being');
  assert.match(said, /the counter stayed at 2/, 'and why nothing moved for it');
});
