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
import { ISSUE_REPO, ISSUE_TEMPLATES, issueUrlFor, isReportUrl } from '../ai-model-report.js';

const TEMPLATE_DIR = join(process.cwd(), '.github', 'ISSUE_TEMPLATE');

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
  assert.equal(ALL_FORMS.length, 5, 'five forms in total: two about models, three about everything else');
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
    'ai-model', 'image-model', 'text-model', 'game-suggestion', 'utility-suggestion'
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
    appVersion: '1.4.7.5',
    kitchen: 'Main kitchen'
  });
  const keys = [...new URL(url).searchParams.keys()].sort();
  assert.deepEqual(keys, ['browser', 'device', 'kitchen', 'labels', 'template', 'title'],
    'the exact set, so a field added by accident is a failing test rather than a leaked one');
  const params = new URL(url).searchParams;
  assert.equal(params.get('device'), 'Android · WebGPU available · WLlama');
  assert.equal(params.get('browser'), 'Chrome 143 on Android 15');
  assert.equal(params.get('kitchen'), 'Main kitchen · 1.4.7.5', 'the kitchen and the release travel as one field');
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
    appVersionLabel: () => '1.5S4',
    isBackupBuild: () => true
  });
  assert.equal(backup.kitchen, 'Backup kitchen');
  assert.equal(backup.appVersion, '1.5S4', 'the backup kitchen reports its own label, not the release');

  const main = kitchenFactsFor({
    appVersionLabel: () => '1.4.7.5',
    isBackupBuild: () => false
  });
  assert.equal(main.kitchen, 'Main kitchen');
  assert.equal(main.appVersion, '1.4.7.5');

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

// app.js and games.js cannot be imported here — app.js reaches for a stylesheet at
// module scope and games.js builds DOM — so the buttons are pinned as text. That is
// weaker than driving them and it is the same trade the rest of this repository makes
// about its markup. What makes it worth making is that the sentence printed beside the
// buttons is a claim about the code, and the code is importable: the exact set of
// parameters is pinned above, so "nothing you typed is sent" is checked against the
// module that builds the URL rather than against the sentence next to it.
const appSrc = readFileSync(join(process.cwd(), 'app.js'), 'utf8');
const gamesSrc = readFileSync(join(process.cwd(), 'games.js'), 'utf8');

test('Settings carries both doors, and each is built by the module rather than written out', () => {
  for (const [id, kind] of [['settings-suggest-utility', 'utility'], ['settings-report-bug', 'bug']]) {
    assert.ok(appSrc.includes(`id="${id}"`), `Settings has no #${id}`);
    const line = appSrc.split('\n').find(l => l.includes(`id="${id}"`));
    assert.match(line, /feedbackUrlFor\(\{ kind: '.*'\s*,\s*\.\.\.kitchenFactsFor/,
      `#${id} builds its href with feedbackUrlFor and the shared facts`);
    assert.ok(line.includes(`kind: '${kind}'`), `#${id} opens the ${kind} form`);
    assert.match(line, /href="\$\{esc\(/, `#${id} escapes its href, because a URL in an attribute carries &`);
    assert.match(line, /target="_blank"/, `#${id} opens in a tab`);
    assert.match(line, /rel="noopener noreferrer"/, `#${id} does not hand the new tab a reference to this one`);
  }
});

test('the games cabinet carries the third door, beside the credits', () => {
  assert.ok(gamesSrc.includes('arcade-suggest-game'), 'the cabinet has a suggest-a-game link');
  assert.match(gamesSrc, /feedbackUrlFor\(\{ kind: 'game'/, 'and it opens the game form');
  assert.match(gamesSrc, /kitchenFactsFor\(\{ appVersionLabel, isBackupBuild \}\)/,
    'with the same three facts Settings uses, from the same helper');
  assert.match(gamesSrc, /suggest\.rel = 'noopener noreferrer'/);
  // Both links out of the cabinet sit together, so neither is a line on its own at the
  // bottom of seventy-five cartridges.
  assert.match(gamesSrc, /cabinetFoot\.append\(credits, suggest\)/);
  assert.match(gamesSrc, /shell\.append\([^)]*cabinetFoot\)/, 'and the row is what the shell gets');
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
    appVersion: '1.4.7.5',
    kitchen: 'Main kitchen'
  });
  const keys = [...new URL(url).searchParams.keys()];
  for (const forbidden of ['history', 'plays', 'favourites', 'arcade', 'recent']) {
    assert.ok(!keys.some(k => k.toLowerCase().includes(forbidden)),
      `the URL carries a "${forbidden}" field, and the cabinet said it would not`);
  }
  assert.deepEqual(keys.sort(), ['browser', 'device', 'kitchen', 'labels', 'template', 'title']);
});

test('the bug door points at the log, because that is the part a phone cannot reach otherwise', () => {
  const bugLine = appSrc.split('\n').find(l => l.includes('id="settings-report-bug"'));
  assert.match(bugLine, /Show the log/, 'the button says where the useful text is');
  const form = formText(FEEDBACK_TEMPLATES.bug);
  assert.match(form, /📟 Show the log/, 'and the form asks for it by the same name');
  assert.match(form, /Copy all/, 'with the button that puts it on the clipboard');
});

