/**
 * Three more doors out of the kitchen, for the three things that are not a model
 * failing: a game you want, a utility you want, and something that is broken.
 *
 * `ai-model-report.js` already builds the two model forms, and it does it well
 * enough that the question worth asking is why this is a second module rather than
 * four more keys in that one. The answer is that a model report is about a model:
 * it carries a repository id, a quant and the words a loader printed. A game
 * suggestion carries a licence and a touchscreen answer. A bug report carries
 * steps to reproduce. Nothing but the host, the repository and the rule about how
 * much a URL can hold is shared between them, so the shared part is imported and
 * the rest is here.
 *
 * What goes into the URL, and what never does — the same line `ai-model-report.js`
 * draws, and drawn for the same reason:
 *
 *  - The kind of thing being reported, the browser's own name and version, and
 *    which kitchen and release this is. Every one of those is already on screen.
 *  - Never a message from a chat, never a key, never the contents of a file, never
 *    anything typed into a field. A URL travels through a browser history, a proxy
 *    and a public issue tracker, and none of those is a place to put somebody's
 *    work. The bug form says that out loud and makes the visitor tick a box.
 *
 * No DOM, no fetch and no storage: this builds a string. Opening it is the caller's
 * business, because a caller in a cabinet opens a tab and a caller in a test reads
 * the URL.
 */

import { ISSUE_REPO, REPORT_MAX_CHARS, clipReportField, clipTitle } from './ai-model-report.js';

/**
 * The issue form per kind of thing being said.
 *
 * Three forms rather than one because the questions differ, and one form asking all
 * three sets gets a third of each answered. A bug that arrives on the game form has
 * no licence to report and no way to say what it was doing; a game suggestion that
 * arrives on the bug form has nowhere to put the link the licence gets checked at.
 */
export const FEEDBACK_TEMPLATES = {
  game: 'suggest-a-game.yml',
  utility: 'suggest-a-utility.yml',
  bug: 'report-a-bug.yml'
};

/**
 * The labels each arrives with, so a maintainer can list them without reading.
 *
 * These are the same strings the forms declare in their own `labels:` line, and the
 * two are kept in step by a test rather than by memory: a form renamed on one side
 * and not the other is a report that arrives with no label on it, which is the same
 * as a report nobody can find.
 */
export const FEEDBACK_LABELS = {
  game: 'enhancement,game-suggestion',
  utility: 'enhancement,utility-suggestion',
  bug: 'bug'
};

/**
 * How much of a sentence this will carry, per field.
 *
 * The same ceiling the model report uses, and re-exported rather than re-declared so
 * a caller cannot end up clipping to two different lengths depending on which module
 * it happened to import first.
 */
export { REPORT_MAX_CHARS };

/** The kinds of thing a visitor can say. Anything unrecognised is a bug. */
export function feedbackKind(name) {
  return FEEDBACK_TEMPLATES[name] ? name : 'bug';
}

/**
 * The title each kind starts with.
 *
 * A prefilled title is worth having because an issue tracker is read as a list
 * first: thirty open issues called "Bug" tell a maintainer nothing, and thirty
 * called "Bug: File Splitter reloads the page at 40 MB" can be triaged without
 * opening one.
 */
const TITLE_STEM = {
  game: 'Game suggestion',
  utility: 'Utility suggestion',
  bug: 'Bug'
};

/**
 * The issue URL for one thing a visitor wants to say.
 *
 * `summary` is the only field that shapes the title, and it is optional: a button in
 * a games cabinet knows which cupboard it is in but not which game somebody has in
 * mind. A URL with no summary still builds, and the form asks in its own first field
 * rather than the button refusing to open — a button that does nothing when the
 * kitchen has nothing to say is a button that is never pressed.
 */
export function feedbackUrlFor({
  kind = 'bug',
  summary = '',
  device = '',
  browser = '',
  appVersion = '',
  kitchen = ''
} = {}) {
  const k = feedbackKind(kind);
  const params = new URLSearchParams();
  params.set('template', FEEDBACK_TEMPLATES[k]);
  // One hard clip, on the finished title. Clipping the summary first and then the
  // title after it is two retreats to two word boundaries, and the second one has
  // nothing left to find — which is how a title came back longer than the bound it
  // was given. `clipTitle` cannot pass 140 whatever it is handed.
  const said = String(summary ?? '').replace(/\s+/g, ' ').trim();
  params.set('title', clipTitle(said ? `${TITLE_STEM[k]}: ${said}` : TITLE_STEM[k], 140));
  params.set('labels', FEEDBACK_LABELS[k]);
  if (device) params.set('device', clipReportField(device, 300));
  if (browser) params.set('browser', clipReportField(browser, 200));
  if (appVersion || kitchen) {
    params.set('kitchen', clipReportField([kitchen, appVersion].filter(Boolean).join(' · '), 200));
  }
  return `https://github.com/${ISSUE_REPO}/issues/new?${params.toString()}`;
}

/**
 * Whether one URL is a door this module built.
 *
 * Used by the tests that drive the buttons, so a change to the host, the repository
 * or a template name fails somewhere that says which of the three moved.
 */
export function isFeedbackUrl(url) {
  const text = String(url ?? '');
  if (!text.startsWith(`https://github.com/${ISSUE_REPO}/issues/new?`)) return false;
  try {
    const template = new URL(text).searchParams.get('template');
    return Object.values(FEEDBACK_TEMPLATES).includes(template);
  } catch {
    return false;
  }
}

/**
 * The three facts every door can fill in without asking anybody.
 *
 * Split out because four buttons in two modules would otherwise each write the same
 * three lines, and the version of them that drifts is the one where a button reports
 * the release the file was edited in rather than the one on screen.
 *
 * `device` is deliberately not guessed here. The AI panel has a pill that names the
 * adapter, the WebGPU features and what the kitchen concluded from them, and a
 * caller that can see one should pass it. A caller that cannot — the games cabinet
 * has no pill and no reason to build one — passes nothing, and the form asks in its
 * own words rather than being handed a string invented from a user agent.
 */
export function kitchenFactsFor({ appVersionLabel, isBackupBuild, doc } = {}) {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const backup = typeof isBackupBuild === 'function' ? Boolean(isBackupBuild(doc)) : false;
  return {
    browser: nav?.userAgent || '',
    appVersion: typeof appVersionLabel === 'function' ? String(appVersionLabel() || '') : '',
    kitchen: backup ? 'Backup kitchen' : 'Main kitchen'
  };
}
