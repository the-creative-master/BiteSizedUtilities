/**
 * The three doors out of the kitchen: a window in the nav, and nothing at the bottom.
 *
 * These doors spent one release as a row in Settings, and the game door spent it in the
 * cabinet footer below seventy-five cartridges. Both were the same mistake — appending
 * to the end of the largest container available — and this suite exists so the mistake
 * cannot be made again quietly. The assertions are therefore mostly about *placement*
 * and *order*, with the negatives spelled out, because a thing that has been moved back
 * down to the bottom looks identical to a thing that was never moved if all you check is
 * that it exists.
 *
 * Two kinds of claim, split the way `windows-app-download.test.js` splits them:
 *
 *   Placement is pinned against `app.js` and `games.js` text, because placement is a
 *   fact about those files — which nav the button is in, which row of the cabinet the
 *   link sits on, and which row of Settings no longer exists.
 *
 *   The window itself is driven against a real DOM, because the interesting properties
 *   are not in the text: that the doors are in the order the data says, that each one's
 *   href opens the form for its own kind, that the promise about what travels is above
 *   the buttons rather than below them, and that clicking a door leaves the window open
 *   with the other two still there.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import {
  FEEDBACK_DOORS, FEEDBACK_DOOR_KINDS, FEEDBACK_CARRIES, FEEDBACK_NEVER,
  feedbackOverlay, mountFeedbackWindow
} from '../feedback-window.js';
import { FEEDBACK_TEMPLATES, isFeedbackUrl } from '../kitchen-feedback.js';
import { consoleLogShipped, setConsoleLogShipped } from '../waffle-telemetry.js';
import { uiIconSVG } from '../icons-25d.js';
import { appVersionLabel } from '../changelog.js';

const appSrc = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const gamesSrc = readFileSync(new URL('../games.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

/* A real window, with the sounds collected instead of played. */
function window_({ backup = false, log = backup } = {}) {
  const overlayMarkup = feedbackOverlay({
    appVersionLabel,
    isBackupBuild: () => backup,
    logShipped: () => log
  });
  const dom = new JSDOM(`<!doctype html><html><body>${overlayMarkup}</body></html>`);
  const overlay = dom.window.document.getElementById('feedback-overlay');
  const sounds = [];
  const api = mountFeedbackWindow(overlay, { sound: f => sounds.push(f) });
  const $ = sel => overlay.querySelector(sel);
  return { dom, overlay, api, sounds, $, doc: dom.window.document };
}

/* ============================== placement: the nav ============================== */

test('the doors are a window in the nav, and the Settings row they were is gone', () => {
  assert.match(appSrc, /<button type="button" class="gbtn gnav-btn feedback-nav-btn" id="feedback-toggle"/,
    'a nav button, wearing the same classes as the buttons beside it');
  assert.match(appSrc, /<span class="gnav-label">Tell Somebody<\/span>/,
    'and it says what it is for rather than only what it is called');

  // Between What's New and Settings. Not after Settings, where the Windows download
  // sits, and not inside either of them: What's New is a record of what changed and
  // Settings is for configuring the kitchen you are standing in, and telling somebody
  // something is neither.
  const changelog = appSrc.indexOf('id="changelog-toggle"');
  const feedback = appSrc.indexOf('id="feedback-toggle"');
  const settings = appSrc.indexOf('id="settings-toggle"');
  assert.ok(changelog > 0 && feedback > changelog, 'after What\'s New');
  assert.ok(feedback < settings, 'and before Settings, so it is not the last thing in the nav');

  // The three negatives. Each one is the shape this regresses in: a row restored to
  // Settings because it is "tidier", or a duplicate left behind after the move.
  assert.ok(!appSrc.includes('settings-feedback-field'), 'the Settings row is gone, not duplicated');
  assert.ok(!appSrc.includes('settings-suggest-utility'), 'and so is the utility button that was in it');
  assert.ok(!appSrc.includes('settings-report-bug'), 'and the bug button');
  assert.ok(!/settings-sub-label">Tell Somebody/.test(appSrc), 'no heading left advertising a row that is not there');

  assert.match(appSrc, /\$\{feedbackOverlay\(\{ appVersionLabel, isBackupBuild \}\)\}/,
    'the window is drawn by the module that owns its copy, with the two facts it cannot know itself');
  assert.match(appSrc, /const feedbackWindow = mountFeedbackWindow\(\$\('#feedback-overlay'\), \{ sound: playPop \}\);/,
    'wired once, with the kitchen’s own click sounds injected rather than imported');
  assert.match(appSrc, /\$\('#feedback-toggle'\)\?\.addEventListener\('click', \(\) => \{ playPop\(600\); feedbackWindow\?\.open\(\); \}\);/,
    'and the button opens it');

  // In both kitchens. The region between the two unconditional nav buttons is where a
  // conditional would hide this one from the public page, which is the same check the
  // Windows app button has, for the same reason.
  const region = appSrc.slice(changelog, appSrc.indexOf('id="windows-app-toggle"'));
  assert.ok(!/BACKUP_BUILD/.test(region), 'drawn in both kitchens — a bug is not a backup-build event');
  assert.ok(region.includes('id="feedback-toggle"'), 'and the button really is inside that region');

  // app.js no longer builds a feedback URL of its own: the module does.
  assert.ok(!appSrc.includes('feedbackUrlFor'), 'the URLs are built in feedback-window.js, not inlined in the shell');
});

test('the icon it wears is drawn for it, not borrowed and not a fallback', () => {
  const svg = uiIconSVG('mail');
  assert.match(svg, /^<svg class="game-svg" viewBox="0 0 32 32" fill="none">/, 'in the house style, at the house size');
  assert.notEqual(svg, uiIconSVG('home'), 'an unknown name silently falls back to the house icon, so this checks the name resolved');
  assert.notEqual(svg, uiIconSVG('scroll'), 'and it is not the changelog icon wearing a different name');
  assert.ok(!/https?:/.test(svg), 'and it references nothing');
  assert.match(appSrc, /uiIconSVG\('mail'\)/, 'the nav button asks for it by that name');
  assert.match(css, /\.feedback-door\s*\{/, 'the doors are styled, so the window is not three unstyled links');
});

/* ============================== placement: the cabinet ============================== */

test("the cabinet's game door is in the top bar, above the shelf, and the footer keeps only the credits", () => {
  assert.ok(gamesSrc.includes('arcade-suggest-game'), 'the cabinet still has a suggest-a-game link');
  assert.match(gamesSrc, /feedbackUrlFor\(\{ kind: 'game'/, 'and it opens the game form');
  assert.match(gamesSrc, /kitchenFactsFor\(\{ appVersionLabel, isBackupBuild \}\)/,
    'with the same three facts the window uses, from the same helper');
  assert.match(gamesSrc, /suggest\.rel = 'noopener noreferrer'/);

  // The order claim, and it is the whole point. The link is appended to the top bar,
  // which the shell draws first, and the footer — below seventy-five cartridges — keeps
  // the credits on its own.
  assert.match(gamesSrc, /topBar\.append\(searchWrap, sortTray, random, suggest\)/,
    'in the top bar, beside Surprise Game');
  assert.match(gamesSrc, /cabinetFoot\.append\(credits\)/, 'and the footer holds the credits and nothing else');
  assert.ok(!/cabinetFoot\.append\(credits, suggest\)/.test(gamesSrc),
    'not both, which would leave a second copy below the shelf');

  // The shell's own order: the top bar comes before the shelves, the shelves before the
  // footer. A link in the top bar is therefore seen before any game is, and a link in the
  // footer is seen after all of them.
  const shellLine = gamesSrc.split('\n').find(l => l.includes('shell.append(topBar'));
  assert.ok(shellLine, 'the shell append is still one line to read');
  const at = name => shellLine.indexOf(name);
  assert.ok(at('topBar') < at('shelvesHost'), 'the top bar is drawn before the shelf');
  assert.ok(at('shelvesHost') < at('cabinetFoot'), 'and the footer after it');

  // And the button is created before the append that uses it, which is the way a move
  // like this actually breaks: appended to a bar whose line already ran.
  assert.ok(gamesSrc.indexOf('const suggest =') < gamesSrc.indexOf('topBar.append('),
    'the link exists by the time the top bar is filled');
});

/* ============================== the window itself ============================== */

test('the window offers three doors, in the order the data says, each opening its own form', () => {
  assert.deepEqual(FEEDBACK_DOOR_KINDS, ['game', 'utility', 'bug'], 'the data order, which is the drawing order');
  assert.equal(new Set(FEEDBACK_DOORS.map(d => d.id)).size, FEEDBACK_DOORS.length, 'and no two doors share an id');

  const { doc, $ } = window_();
  const drawn = [...doc.querySelectorAll('.feedback-door-btn')];
  assert.equal(drawn.length, 3, 'three doors in the DOM');
  assert.deepEqual(drawn.map(a => a.id), FEEDBACK_DOORS.map(d => d.id), 'in the same order');

  for (const door of FEEDBACK_DOORS) {
    const a = $(`#${door.id}`);
    assert.ok(a, `#${door.id} is drawn`);
    assert.ok(isFeedbackUrl(a.getAttribute('href')), `#${door.id} opens a door kitchen-feedback.js built`);
    const params = new URL(a.getAttribute('href')).searchParams;
    assert.equal(params.get('template'), FEEDBACK_TEMPLATES[door.kind],
      `#${door.id} opens the ${door.kind} form, and that form is one the repository actually has`);
    assert.equal(a.getAttribute('target'), '_blank', `#${door.id} opens in a tab`);
    assert.equal(a.getAttribute('rel'), 'noopener noreferrer', `#${door.id} hands the new tab no reference to this one`);
    assert.ok(params.get('kitchen'), `#${door.id} carries which kitchen and which release`);
    assert.equal(params.get('device'), null, `#${door.id} invents no device`);
  }
});

test('the promise about what travels is above the doors, and nothing is appended after them', () => {
  const { overlay, $ } = window_();
  const carries = $('#feedback-carries');
  const never = $('#feedback-never');
  const doors = $('#feedback-doors');
  assert.ok(carries && never && doors, 'the two lines and the doors are all drawn');
  assert.equal(carries.textContent, FEEDBACK_CARRIES, 'read out of the module, so screen and test share one sentence');
  assert.equal(never.textContent, FEEDBACK_NEVER);

  // Document order, not source order: a reader meets the promise before the buttons.
  const position = carries.compareDocumentPosition(doors);
  assert.ok(position & carries.DOCUMENT_POSITION_FOLLOWING,
    'the doors come after what a door carries, so the promise is read before the click');
  assert.ok(never.compareDocumentPosition(doors) & never.DOCUMENT_POSITION_FOLLOWING,
    'and so is the line about what never travels');

  // The negative that makes "nothing at the bottom" a claim rather than a hope: the
  // doors are the last thing in the card. A fourth row appended after them is a failing
  // test, which is exactly how the Settings row and the cabinet footer got where they did.
  const card = overlay.querySelector('.feedback-card');
  assert.equal(card.lastElementChild, doors, 'the doors are the last element in the window');
});

test('the log line follows the gate the button follows, not the build flag beside it', () => {
  // The two agree in the shipped app, because the app sets the gate from the build once at
  // boot. They are asked separately here on purpose: the line points at a button, so the
  // question it answers is the one that button answers. Holding the two apart is what
  // proves the note cannot promise a button the panel decided not to draw.
  const extraOf = w => w.$('#feedback-door-bug-row')?.querySelector('.feedback-door-extra');
  assert.equal(extraOf(window_({ backup: true, log: false })), null,
    'behind the door with the gate off, there is no line: the button would not be drawn either');
  assert.ok(extraOf(window_({ backup: false, log: true })),
    'and with the gate on there is one, whatever the build flag says');

  // The default is the real gate rather than a guess at it, checked by moving the gate.
  const before = consoleLogShipped();
  try {
    const plain = log => feedbackOverlay({ appVersionLabel, isBackupBuild: () => false });
    setConsoleLogShipped(false);
    assert.equal(/feedback-door-extra/.test(plain()), false,
      'with no override, the window asks consoleLogShipped() and follows it down');
    setConsoleLogShipped(true);
    assert.match(plain(), /feedback-door-extra/, 'and up');
  } finally {
    setConsoleLogShipped(before);
  }
});

test('the bug door names the on-screen log behind the door only, because that is where it exists', () => {
  const behind = window_({ backup: true });
  const publicOne = window_({ backup: false });
  const extraOf = w => w.$('#feedback-door-bug-row')?.querySelector('.feedback-door-extra');

  const extra = extraOf(behind);
  assert.ok(extra, 'the backup kitchen gets the line');
  // The `u` flag is not optional here: without it `\u{…}` is not a code-point escape at
  // all, and the pattern silently degrades to looking for the letters, which is how a
  // test comes to assert something other than what it appears to.
  assert.match(extra.textContent, /\u{1F4DF}/u, 'pointing at the log by the button that opens it');
  assert.match(extra.textContent, /eighty lines/i, 'and saying how much of it is reachable');

  assert.equal(extraOf(publicOne), null,
    'the public kitchen does not: a line pointing at a button that is not there is worse than no line');
  // The other two doors never get one, in either build — the log is about failures.
  for (const w of [behind, publicOne]) {
    assert.equal(w.$('#feedback-door-game-row')?.querySelector('.feedback-door-extra'), null);
    assert.equal(w.$('#feedback-door-utility-row')?.querySelector('.feedback-door-extra'), null);
  }
});

test('opening, closing, and the click that must not close it', () => {
  const { overlay, api, sounds, $ } = window_();
  assert.equal(overlay.hidden, true, 'it starts closed');
  assert.equal(mountFeedbackWindow(null), null, 'and mounting nothing returns nothing rather than throwing');

  api.open();
  assert.equal(overlay.hidden, false, 'open shows it');
  assert.equal(overlay.ownerDocument.activeElement, $('#feedback-door-game'),
    'and the first door has focus, so a keyboard arrives on a door rather than on the page behind');

  sounds.length = 0;
  $('#feedback-door-game').dispatchEvent(new overlay.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(sounds, [600], 'a door makes the kitchen’s pop');
  assert.equal(overlay.hidden, false,
    'and the window stays open: a door opens in a tab, and somebody who comes back finds the other two where they were');

  sounds.length = 0;
  $('#feedback-close').dispatchEvent(new overlay.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }));
  assert.equal(overlay.hidden, true, 'the ✕ closes it');
  assert.deepEqual(sounds, [460], 'with the lower pop the other windows close on');

  api.open();
  overlay.dispatchEvent(new overlay.ownerDocument.defaultView.MouseEvent('click', { bubbles: true }));
  assert.equal(overlay.hidden, true, 'and so does clicking the dark around it');
});

test('the doors are data, and the data agrees with the forms in the repository', () => {
  for (const door of FEEDBACK_DOORS) {
    assert.ok(FEEDBACK_TEMPLATES[door.kind], `${door.kind} is a kind kitchen-feedback.js knows, so its form exists`);
    assert.ok(door.name.length > 8, `${door.id} says what it is for, not only what it is called`);
    assert.ok(door.cost.length > 80,
      `${door.id} carries the sentence that decides whether the suggestion can be built at all`);
  }
  // Every door the window offers opens a form that is a real file. Checked here rather
  // than in kitchen-feedback.test.js, because this is the module that draws them.
  for (const door of FEEDBACK_DOORS) {
    const path = new URL(`../.github/ISSUE_TEMPLATE/${FEEDBACK_TEMPLATES[door.kind]}`, import.meta.url);
    assert.ok(readFileSync(path, 'utf8').length > 200, `${FEEDBACK_TEMPLATES[door.kind]} is a real form`);
  }
});
