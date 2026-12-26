/**
 * The three doors that are not a model failing: a game you want, a utility you want,
 * and something that is broken.
 *
 * Two things are pinned here that a reader of `kitchen-feedback.js` alone would not
 * know to check. The first is that a form's own `labels:` line and the module's
 * `FEEDBACK_LABELS` agree, because they are the same fact written in two languages and
 * only one of them reaches GitHub: a drift means reports arrive with no label on them,
 * which is the same as reports nobody can find. The second is that the five forms in
 * `.github/ISSUE_TEMPLATE/` are structurally sound. There is no YAML parser in this
 * repository and adding one to check five files is a dependency for a lint, so the
 * forms are checked as text against the shapes GitHub's issue forms actually require —
 * a field with no label renders nothing, a dropdown with no options renders an empty
 * box, and two fields sharing an id means one of them silently never arrives.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import {
  FEEDBACK_TEMPLATES,
  FEEDBACK_LABELS,
  REPORT_MAX_CHARS,
  feedbackKind,
  feedbackUrlFor,
  isFeedbackUrl,
  kitchenFactsFor
} from '../kitchen-feedback.js';
import {
  ISSUE_REPO, ISSUE_TEMPLATES,
  RECOMMEND_TEMPLATE, RECOMMEND_LABELS, recommendFormUrl,
  issueUrlFor, isReportUrl
} from '../ai-model-report.js';

const TEMPLATE_DIR = join(process.cwd(), '.github', 'ISSUE_TEMPLATE');

/**
 * Whether the 1.4.9 proposal form is owned by the module that builds model-report URLs.
 *
 * Read as a pair of facts rather than as a file scan, because the thing worth catching is the
 * panel and the form drifting apart: a link that points at a template nobody names is a 404 on
 * the host, and a template nothing links at is a form that is never filled in.
 */
function recommendFormIsOwned() {
  return RECOMMEND_TEMPLATE === 'recommend-a-model.yml' && RECOMMEND_LABELS.startsWith('ai-model');
}

/** Every form in the directory, including the two model ones that were here first. */
const ALL_FORMS = readdirSync(TEMPLATE_DIR).filter(f => f.endsWith('.yml')).sort();

/**
 * Read one form as text. Issue forms are YAML, and this suite deliberately does not
 * parse them: the failures worth catching are a missing label, a duplicate id and a
 * stray tab, and all three are visible in the text.
 */
const formText = name => readFileSync(join(TEMPLATE_DIR, name), 'utf8');

/** The `id:` of every field in a form, in the order they appear. */
function fieldIds(text) {
  return [...text.matchAll(/^\s{4}id:\s*(\S+)\s*$/gm)].map(m => m[1]);
}

/** The `labels:` array as written in the form's own front matter. */
function formLabels(text) {
  const m = text.match(/^labels:\s*\[(.*)\]\s*$/m);
  if (!m) return null;
  return m[1].split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean).join(',');
}

test('the three doors are three real files in the issue template directory', () => {
  assert.deepEqual(
    Object.keys(FEEDBACK_TEMPLATES).sort(),
    ['bug', 'game', 'utility'],
    'exactly three kinds, and no fourth that nothing opens'
  );
  for (const [kind, file] of Object.entries(FEEDBACK_TEMPLATES)) {
    assert.ok(existsSync(join(TEMPLATE_DIR, file)), `${kind} points at ${file}, which does not exist`);
  }
  // The two model forms are still here and still pointed at by the other module. A
  // suite that only checked its own three would pass while those were deleted.
  for (const [kind, file] of Object.entries(ISSUE_TEMPLATES)) {
    assert.ok(existsSync(join(TEMPLATE_DIR, file)), `the model report's ${kind} form ${file} went missing`);
  }
  assert.equal(ALL_FORMS.length, 6,
    'six forms in total: two about models, three about everything else, one about adding a model');
  // A sixth form is allowed only on the same terms as the other five: nothing may sit in the
  // directory that no surface opens. The doors name three, ai-model-report.js names the two
  // model forms, and the recommended block in the model picker names this one. The link is
  // pinned here and in tests/ai-recommended-models.test.js.
  assert.ok(recommendFormIsOwned(), 'the proposal form is named by the module that owns the issue host');
  assert.ok(ALL_FORMS.includes(RECOMMEND_TEMPLATE), `${RECOMMEND_TEMPLATE} is not in the template directory`);
});

test("each form's own labels line and the module's agree", () => {
  for (const [kind, file] of Object.entries(FEEDBACK_TEMPLATES)) {
    const inForm = formLabels(formText(file));
    assert.ok(inForm, `${file} has no labels: line at all`);
    assert.equal(
      inForm,
      FEEDBACK_LABELS[kind],
      `${file} declares [${inForm}] but the module would send ${FEEDBACK_LABELS[kind]}`
    );
  }
});

test('every label named by a form is a label this repository actually has', () => {
  // Written down rather than fetched: the suite runs in CI with no route to the host,
  // and a form naming a label that does not exist arrives with that label silently
  // dropped. Checked against `gh label list` when the forms were written.
  const known = new Set([
    'accessibility', 'bug', 'documentation', 'duplicate', 'enhancement',
    'good first issue', 'help wanted', 'invalid', 'question', 'wontfix',
    'ai-model', 'image-model', 'text-model', 'game-suggestion', 'utility-suggestion',
    // Added with the sixth form, checked against `gh label list` the day it was written. A form
    // naming a label the repository does not have does not fail loudly, it arrives with the
    // label quietly dropped, and 'recommendation' was such a string when this form was drafted.
    'recommended-model'
  ]);
  for (const file of ALL_FORMS) {
    for (const label of (formLabels(formText(file)) || '').split(',')) {
      assert.ok(known.has(label), `${file} names the label "${label}", which is not on the repository`);
    }
  }
});

test('every form is structurally sound as an issue form', () => {
  for (const file of ALL_FORMS) {
    const text = formText(file);
    for (const key of ['name', 'description', 'labels', 'body']) {
      assert.match(text, new RegExp(`^${key}:`, 'm'), `${file} has no top-level ${key}:`);
    }
    assert.ok(!text.includes('\t'), `${file} contains a tab, which YAML reads as an error`);
    // Indentation is the way a form breaks that no key check catches: a field indented
    // one space off becomes a string inside its neighbour and never renders.
    for (const [i, line] of text.split('\n').entries()) {
      if (!line.trim() || /^\s*#/.test(line)) continue;
      const indent = line.match(/^ */)[0].length;
      assert.equal(indent % 2, 0, `${file} line ${i + 1} is indented ${indent} spaces: "${line.trim().slice(0, 50)}"`);
    }
    const items = [...text.matchAll(/^\s*- type:\s*(\S+)/gm)].map(m => m[1]);
    assert.ok(items.length >= 4, `${file} has only ${items.length} body items`);
    for (const t of items) {
      assert.ok(
        ['markdown', 'input', 'textarea', 'dropdown', 'checkboxes'].includes(t),
        `${file} uses the body type "${t}", which is not one GitHub renders`
      );
    }
    // Every field that takes an answer needs a label; a markdown block does not.
    const labels = [...text.matchAll(/^\s*label:\s*\S/gm)].length;
    const answers = items.filter(t => t !== 'markdown').length;
    assert.ok(labels >= answers, `${file} has ${answers} answer fields but only ${labels} labels`);
    const ids = fieldIds(text);
    assert.equal(new Set(ids).size, ids.length, `${file} repeats a field id: ${ids.join(', ')}`);
    // A dropdown with no options renders an empty box the visitor cannot fill.
    const dropdowns = (text.match(/^\s*- type:\s*dropdown\s*$/gm) || []).length;
    const optionBlocks = (text.match(/^\s*options:\s*$/gm) || []).length;
    if (dropdowns) {
      assert.ok(optionBlocks >= dropdowns, `${file} has ${dropdowns} dropdowns and ${optionBlocks} options: blocks`);
    }
  }
});

// The sixth form, from the side the app can check without a browser: the URL it builds, and
// the one thing it must not do. Every other form in this directory arrives prefilled with a
// failure the kitchen watched happen. A proposal arrives empty, because the model being
// proposed has not run here and inventing a repository id out of the current selection would
// be putting words in the reporter's mouth about a model this build never saw.
test('the recommended-model proposal form is named, labelled and deliberately blank', () => {
  const url = recommendFormUrl();
  const params = new URL(url).searchParams;
  assert.ok(url.startsWith(`https://github.com/${ISSUE_REPO}/issues/new?`),
    'the same host and repository every other form uses');
  assert.equal(params.get('template'), RECOMMEND_TEMPLATE, 'and it opens the proposal form');
  assert.equal(params.get('labels'), RECOMMEND_LABELS, 'arriving with both labels on it');
  assert.equal(params.get('title'), null, 'no title stem, because nobody here has run it to name one');
  for (const field of ['model_repo', 'what_happened', 'error_text', 'device', 'browser']) {
    assert.equal(params.get(field), null, `and nothing on screen is prefilled into ${field}`);
  }
});

test('an unrecognised kind falls back to the bug form', () => {
  assert.equal(feedbackKind('game'), 'game');
  assert.equal(feedbackKind('utility'), 'utility');
  assert.equal(feedbackKind('bug'), 'bug');
  assert.equal(feedbackKind('nonsense'), 'bug', 'a door nobody named is a bug report');
  assert.equal(feedbackKind(undefined), 'bug');
  assert.equal(feedbackKind(null), 'bug');
});

test('the URL carries the form, a titled stem and the labels', () => {
  const url = feedbackUrlFor({ kind: 'game', summary: 'A maze game with two players' });
  const params = new URL(url).searchParams;
  assert.equal(url.startsWith(`https://github.com/${ISSUE_REPO}/issues/new?`), true);
  assert.equal(params.get('template'), 'suggest-a-game.yml');
  assert.equal(params.get('title'), 'Game suggestion: A maze game with two players');
  assert.equal(params.get('labels'), 'enhancement,game-suggestion');
});

test('each kind titles itself, so a list of open issues can be read without opening one', () => {
  const stems = {
    game: 'Game suggestion',
    utility: 'Utility suggestion',
    bug: 'Bug'
  };
  for (const [kind, stem] of Object.entries(stems)) {
    const withSummary = new URL(feedbackUrlFor({ kind, summary: 'the thing' })).searchParams.get('title');
    assert.equal(withSummary, `${stem}: the thing`);
    const bare = new URL(feedbackUrlFor({ kind })).searchParams.get('title');
    assert.equal(bare, stem, 'a button with nothing to say still opens, and still titles itself');
  }
});

test('a summary is collapsed to one line and cut where it can say so', () => {
  const long = 'x'.repeat(REPORT_MAX_CHARS + 500);
  const params = new URL(feedbackUrlFor({ kind: 'bug', summary: long })).searchParams;
  const title = params.get('title');
  assert.ok(title.length <= 140, `the title is ${title.length} characters, past the 140 it is clipped to`);
  const multiline = new URL(feedbackUrlFor({
    kind: 'utility',
    summary: 'a colour\nchecker\r\nwith tabs\tinside'
  })).searchParams.get('title');
  assert.ok(!/[\n\r\t]/.test(multiline), 'a title with a line break in it arrives truncated by the host');
});

test('the URL sets only the fields this module knows, and never a conversation', () => {
  const url = feedbackUrlFor({
    kind: 'bug',
    summary: 'File Splitter reloads the page',
    device: 'Android · WebGPU available · WLlama',
    browser: 'Chrome 143 on Android 15',
    appVersion: '1.4.8',
    kitchen: 'Main kitchen'
  });
  const keys = [...new URL(url).searchParams.keys()].sort();
  assert.deepEqual(keys, ['browser', 'device', 'kitchen', 'labels', 'template', 'title'],
    'the exact set, so a field added by accident is a failing test rather than a leaked one');
  const params = new URL(url).searchParams;
  assert.equal(params.get('device'), 'Android · WebGPU available · WLlama');
  assert.equal(params.get('browser'), 'Chrome 143 on Android 15');
  assert.equal(params.get('kitchen'), 'Main kitchen · 1.4.8', 'the kitchen and the release travel as one field');
});

test('a field this module was not given is absent rather than empty', () => {
  const params = new URL(feedbackUrlFor({ kind: 'game' })).searchParams;
  assert.equal(params.has('device'), false, 'an empty device field overwrites nothing and reads as a blank box');
  assert.equal(params.has('browser'), false);
  assert.equal(params.has('kitchen'), false);
});

test('isFeedbackUrl recognises these three doors and nothing else', () => {
  for (const kind of Object.keys(FEEDBACK_TEMPLATES)) {
    assert.equal(isFeedbackUrl(feedbackUrlFor({ kind })), true, kind);
  }
  // The two module's URLs must not be each other's. They share a host and a
  // repository, and the only thing separating them is the template name.
  assert.equal(isFeedbackUrl(issueUrlFor({ kind: 'text', repo: 'a/b-GGUF' })), false,
    'a model report is not a kitchen door');
  assert.equal(isReportUrl(feedbackUrlFor({ kind: 'bug' })), false,
    'and a kitchen door is not a model report');
  assert.equal(isFeedbackUrl('https://example.com/issues/new?template=report-a-bug.yml'), false, 'wrong host');
  assert.equal(isFeedbackUrl(`https://github.com/${ISSUE_REPO}/issues/new?template=not-a-form.yml`), false, 'wrong form');
  assert.equal(isFeedbackUrl('not a url at all'), false);
  assert.equal(isFeedbackUrl(undefined), false);
});

test('kitchenFactsFor reports which kitchen and which release, and invents no device', () => {
  const backup = kitchenFactsFor({
    appVersionLabel: () => '1.5S5',
    isBackupBuild: () => true
  });
  assert.equal(backup.kitchen, 'Backup kitchen');
  assert.equal(backup.appVersion, '1.5S5', 'the backup kitchen reports its own label, not the release');

  const main = kitchenFactsFor({
    appVersionLabel: () => '1.4.8',
    isBackupBuild: () => false
  });
  assert.equal(main.kitchen, 'Main kitchen');
  assert.equal(main.appVersion, '1.4.8');

  // The three facts a caller can hand straight to feedbackUrlFor, and no fourth.
  assert.deepEqual(Object.keys(backup).sort(), ['appVersion', 'browser', 'kitchen']);
  assert.equal('device' in backup, false,
    'a device line built from a user agent would be a guess wearing the clothes of a measurement');
});

test('kitchenFactsFor survives having nothing to ask', () => {
  const bare = kitchenFactsFor();
  assert.equal(bare.kitchen, 'Main kitchen', 'no build detector means the public reading');
  assert.equal(bare.appVersion, '');
  assert.equal(typeof bare.browser, 'string');
});

test('a door and a model report can both be built from one failure without colliding', () => {
  const report = issueUrlFor({ kind: 'image', repo: 'a/b-GGUF', errorText: 'the adapter went away' });
  const door = feedbackUrlFor({ kind: 'bug', summary: 'the 🎨 mode drew nothing' });
  assert.notEqual(new URL(report).searchParams.get('template'), new URL(door).searchParams.get('template'));
  assert.equal(isReportUrl(report), true);
  assert.equal(isFeedbackUrl(door), true);
  assert.equal(isReportUrl(door) || isFeedbackUrl(report), false,
    'neither recognises the other, which is what keeps the two forms from being merged by accident');
});

/* ------------------------------ the buttons that open them ------------------------------ */

// The doors moved out of Settings, and the game door out of the cabinet footer, at
// 1.4.7.6: a window in the nav now holds all three, and the cabinet keeps its own in the
// top bar, where the shelf is being looked at rather than below seventy-five cartridges.
// Where they sit, in what order, and what is no longer in Settings is pinned in
// tests/feedback-window.test.js, which drives the real window rather than reading markup
// for it.
//
// What stays here is the part about this module rather than about placement: that
// whoever builds a door builds it through `feedbackUrlFor`, and that a promise printed
// beside a door is checked against the URL rather than against the sentence. app.js and
// games.js cannot be imported here — app.js reaches for a stylesheet at module scope and
// games.js builds DOM — so those two are read as text.
const appSrc = readFileSync(join(process.cwd(), 'app.js'), 'utf8');
const gamesSrc = readFileSync(join(process.cwd(), 'games.js'), 'utf8');

test('every door in the app is built by this module, and none is written out by hand', () => {
  // The shell builds no door of its own any more. A hand-written href in the shell is how
  // the six parameters grow a seventh, because the shell is not what the test above reads.
  assert.ok(!appSrc.includes('feedbackUrlFor'), 'app.js inlines no feedback URL');

  const windowSrc = readFileSync(join(process.cwd(), 'feedback-window.js'), 'utf8');
  assert.match(windowSrc, /feedbackUrlFor\(\{ kind: d\.kind, \.\.\.facts \}\)/,
    'the window builds all three doors from one call, with the shared facts');
  assert.match(windowSrc, /kitchenFactsFor\(\{ appVersionLabel, isBackupBuild, doc \}\)/,
    'and takes those facts from the same helper the cabinet uses');
  assert.match(gamesSrc,
    /feedbackUrlFor\(\{ kind: 'game', \.\.\.kitchenFactsFor\(\{ appVersionLabel, isBackupBuild \}\) \}\)/,
    'the cabinet builds its own game door the same way, because it is a different surface');
  assert.match(windowSrc, /esc\(feedbackUrlFor/, 'escaped, because a URL in an attribute carries &');
});



test("the cabinet's own promise about the play history is kept by what the URL carries", () => {
  // The comment beside the button says the play history does not travel, and the row
  // above it tells the visitor the same thing. Both are claims about feedbackUrlFor, so
  // the check is on feedbackUrlFor: whatever it is handed, it sets six parameters.
  assert.match(gamesSrc, /Nothing about what you played is sent/);
  const url = feedbackUrlFor({
    kind: 'game',
    device: 'a device',
    browser: 'a browser',
    appVersion: '1.4.8',
    kitchen: 'Main kitchen'
  });
  const keys = [...new URL(url).searchParams.keys()];
  for (const forbidden of ['history', 'plays', 'favourites', 'arcade', 'recent']) {
    assert.ok(!keys.some(k => k.toLowerCase().includes(forbidden)),
      `the URL carries a "${forbidden}" field, and the cabinet said it would not`);
  }
  assert.deepEqual(keys.sort(), ['browser', 'device', 'kitchen', 'labels', 'template', 'title']);
});

test('the bug form asks for the log by the name the button uses', () => {
  const form = formText(FEEDBACK_TEMPLATES.bug);
  assert.match(form, /📟 Show the log/, 'the form asks for it by the name on the button');
  assert.match(form, /Copy all/, 'with the button that puts it on the clipboard');
  // The window adds the line pointing at that button only behind the door, where the log
  // exists. That is a placement claim, and it is pinned in tests/feedback-window.test.js.
});

