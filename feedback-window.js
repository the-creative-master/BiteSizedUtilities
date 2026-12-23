/**
 * The three doors out of the kitchen, as a window in the nav.
 *
 * These lived in Settings for one release, and that was the wrong shelf. This
 * repository already wrote the rule down when the Windows download went into the
 * nav at 1.4.6.5: *a settings row is where things go to be forgotten.* Settings is
 * where you configure the kitchen you are standing in — sound, language, which
 * model runs, how hard it is allowed to work. Telling somebody something is not
 * configuring anything, and a person who has just hit a bug is not in the mood to
 * go looking through a modal of toggles for the one row that gets them out of it.
 *
 * So: a nav button, beside What's New and the Windows app, opening a window that
 * wears the same overlay and card classes as those two so it looks like part of the
 * kitchen rather than something bolted to it.
 *
 * What is in the window, and in what order. The three doors are first, because they
 * are the reason it opens, and the one line about what travels is above them rather
 * than below — a person decides whether to press a door after reading what it
 * carries, not before, and a promise buried under three buttons is a promise nobody
 * reads. Nothing is appended after the doors. Everything in here is at the top of
 * the thing that opens.
 *
 * No DOM, no fetch and no storage beyond what `kitchen-feedback.js` already refuses
 * to touch: `feedbackOverlay()` builds a string, `mountFeedbackWindow()` wires the
 * open and close of an overlay that already exists.
 */

import { feedbackUrlFor, kitchenFactsFor } from './kitchen-feedback.js';
import { consoleLogShipped } from './waffle-telemetry.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * The three doors, as data.
 *
 * Data rather than markup in the overlay function for the reason every list in this
 * repository is data: a test can read what a visitor is being offered without
 * parsing HTML to find out, and the copy for all three lives in one place instead of
 * being interleaved with class names.
 *
 * `cost` is the sentence that decides whether the suggestion can be built at all.
 * Each form repeats its own version of this at the top, because the form is what
 * arrives in front of a maintainer and the two should not disagree — but saying it
 * here first means a person learns the constraint before writing three paragraphs
 * against it rather than after.
 */
export const FEEDBACK_DOORS = [
  {
    kind: 'game',
    id: 'feedback-door-game',
    emoji: '\u{1F579}\uFE0F',
    name: 'A game for the shelf',
    button: '\u2709 Suggest a game',
    cost: 'Games & Fun is a shelf of offline single files: no server, no account, nothing fetched from another origin at runtime. A game that needs one of those cannot go on it as it is — a game that is one file, or can be exported as one, can.'
  },
  {
    kind: 'utility',
    id: 'feedback-door-utility',
    emoji: '\u{1F9F0}',
    name: 'A utility you want',
    button: 'Suggest a utility',
    cost: 'Everything here runs in your browser and there is no backend to do work in, so a utility that needs a server is a different kind of thing from the ones on these shelves. It also has to belong on one of the nine cupboards, which answer "what kind of utility is this?"'
  },
  {
    kind: 'bug',
    id: 'feedback-door-bug',
    emoji: '\u{1F41E}',
    name: 'Something is broken',
    button: '\u{1F41E} Report a bug',
    cost: 'What it did, what you expected instead, and the exact words on screen. A description arrives as a story; a paste arrives as the error, and the error is the useful half.'
  }
];

/** The kinds this window offers, in the order they are drawn. */
export const FEEDBACK_DOOR_KINDS = FEEDBACK_DOORS.map(d => d.kind);

/**
 * What every door carries, said once and above the doors.
 *
 * This is the same line `kitchen-feedback.js` enforces structurally — six
 * parameters and a test that asserts the exact six — written here for the person
 * who is about to click rather than for the person reading the module.
 */
export const FEEDBACK_CARRIES = 'Each door opens a GitHub issue form with your browser, this kitchen and this release already filled in from what was on your screen.';

/**
 * What no door carries.
 *
 * Stated as its own line rather than folded into the one above, because the two
 * halves answer different questions and the second is the one that decides whether
 * somebody reports the bug they were embarrassed about.
 */
export const FEEDBACK_NEVER = 'Nothing you typed anywhere else travels with it: not a chat message, not a key of your own, not the contents of a file, not what you played in the arcade. The device line is left blank for you to fill in, because a guess built out of a user agent is not a measurement.';

/**
 * The window, as markup.
 *
 * Takes the facts it cannot know on its own — how this kitchen labels its own version,
 * whether it is the build behind the door, and whether the on-screen log is drawn —
 * because the URLs are built at the moment the markup is, and a window that rebuilt them
 * on open would report the release it was first drawn in rather than the one on screen.
 * The last of the three defaults to the gate `waffle-telemetry.js` already owns and is an
 * option only so a test can hold it still.
 */
export function feedbackOverlay({ appVersionLabel, isBackupBuild, doc, logShipped = consoleLogShipped } = {}) {
  const facts = kitchenFactsFor({ appVersionLabel, isBackupBuild, doc });
  // Asked of the same gate the AI panel asks before it draws the 📟 button, rather than
  // derived from the build flag sitting beside it in the options. The two agree in the
  // shipped app — the app sets the gate from the build once at boot — but the line below
  // points at that button, so the question it has to answer is the one the button
  // answers. A gate that can be turned off without a rebuild is a gate this note follows
  // rather than assumes, and a note promising a button the panel decided not to draw is a
  // note about a different build than the one on screen.
  const hasLog = typeof logShipped === 'function' ? Boolean(logShipped()) : false;

  const doors = FEEDBACK_DOORS.map(d => {
    // The bug door is the only one whose advice depends on the build: the on-screen
    // log exists behind the door and not in public, and a line pointing at a button
    // that is not there is worse than no line.
    const extra = d.kind === 'bug' && hasLog
      ? '<p class="feedback-door-extra">This kitchen has an on-screen log \u2014 \u{1F4DF} in the AI panel puts its last eighty lines on the clipboard, which is the part a phone has no other way to reach.</p>'
      : '';
    return `
          <div class="feedback-door" id="${d.id}-row">
            <div class="feedback-door-head">
              <span class="feedback-door-emoji" aria-hidden="true">${d.emoji}</span>
              <strong class="feedback-door-name">${esc(d.name)}</strong>
            </div>
            <p class="feedback-door-cost">${esc(d.cost)}</p>${extra}
            <a class="gbtn gbtn-primary feedback-door-btn" id="${d.id}"
               href="${esc(feedbackUrlFor({ kind: d.kind, ...facts }))}"
               target="_blank" rel="noopener noreferrer">${esc(d.button)}</a>
          </div>`;
  }).join('');

  return `
    <!-- In the nav of both kitchens, and not down in Settings, for the reason the
         Windows app row gives in its own comment: a settings row is where things go
         to be forgotten. A person who has just hit a bug is not going to open a
         modal of toggles to find the way out of it. The doors are first in the
         window and the two lines about what travels are above them, because a
         promise under three buttons is a promise nobody reads. Nothing is appended
         after the doors. -->
    <div class="settings-overlay" id="feedback-overlay" hidden>
      <div class="settings-card feedback-card" role="dialog" aria-modal="true" aria-labelledby="feedback-title" data-no-i18n>
        <div class="window-grab-pill" aria-hidden="true"></div>
        <div class="settings-head">
          <div class="settings-title-group">
            <strong id="feedback-title">\u{1F4EE} Tell somebody about this</strong>
          </div>
          <button type="button" class="window-close-x" id="feedback-close" aria-label="Close the feedback window">\u2715</button>
        </div>
        <div class="waffle-disclaimer-box">
          <p class="feedback-carries" id="feedback-carries">${esc(FEEDBACK_CARRIES)}</p>
          <p class="feedback-never" id="feedback-never">${esc(FEEDBACK_NEVER)}</p>
        </div>
        <div class="feedback-doors" id="feedback-doors">${doors}
        </div>
      </div>
    </div>`;
}

/**
 * Wire an overlay that is already in the document.
 *
 * Shaped like `mountWindowsApp` beside it — same signature, same return, same
 * click-outside-to-close — so the two windows behave identically and the third one
 * added later has something to copy. There is no gate here like the Windows app's
 * three warnings, because nothing in this window can hurt anybody: the doors open a
 * tab and the tab does the work.
 */
export function mountFeedbackWindow(overlay, { sound = null } = {}) {
  if (!overlay) return null;
  const $ = sel => overlay.querySelector(sel);

  const open = () => {
    overlay.hidden = false;
    $('#feedback-door-game')?.focus?.();
  };
  const close = () => { overlay.hidden = true; };

  $('#feedback-close')?.addEventListener('click', () => { sound?.(460); close(); });
  overlay.addEventListener('click', e => { if (e.target === overlay) { sound?.(460); close(); } });
  // A door opens in a new tab and the window stays open behind it, so somebody who
  // comes back finds the other two doors where they left them. The pop is on the way
  // out rather than the way in for the same reason the nav buttons do it.
  for (const door of FEEDBACK_DOORS) {
    $(`#${door.id}`)?.addEventListener('click', () => sound?.(600));
  }

  return { open, close, state: () => ({ open: !overlay.hidden }) };
}
