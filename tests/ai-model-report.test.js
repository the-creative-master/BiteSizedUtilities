// The report button: a model that did not work, and one URL that says so.
//
// This is the half of the search that makes the search honest. The shop asks a host
// this repository does not control, so some of what it lists will not load here, and
// the response to that is either a longer warning nobody reads or a shorter path to
// telling somebody. These tests pin the second one: what the URL carries, what it
// refuses to carry, and whether the form waiting at the other end still has the fields
// the button fills in.
//
// The privacy half is the part that would otherwise rot quietly. A URL goes through
// browser history, a proxy and a public issue tracker, so "nothing from the chat is in
// here" is a claim that has to be checked against the code that builds it rather than
// against the sentence printed next to the button — the button says it, and this file
// is what makes saying it true.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  ISSUE_REPO,
  ISSUE_TEMPLATES,
  ISSUE_LABELS,
  REPORT_MAX_CHARS,
  reportKind,
  clipReportField,
  clipTitle,
  issueUrlFor,
  isReportUrl
} from '../ai-model-report.js';

const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const textForm = fs.readFileSync('.github/ISSUE_TEMPLATE/ai-text-model-not-working.yml', 'utf8');
const imageForm = fs.readFileSync('.github/ISSUE_TEMPLATE/ai-image-model-not-working.yml', 'utf8');

/* --------------------------------- the URL --------------------------------- */

test('one report is one issue URL, on this repository, through the form for that kind', () => {
  const url = new URL(issueUrlFor({ kind: 'text', repo: 'bartowski/Llama-3.2-1B-Instruct-GGUF' }));
  assert.equal(url.origin, 'https://github.com', 'the host is GitHub and not a relay of our own');
  assert.equal(url.pathname, `/${ISSUE_REPO}/issues/new`, 'and the repository is the one this code is in');
  assert.equal(url.searchParams.get('template'), ISSUE_TEMPLATES.text, 'through the text form');
  assert.equal(url.searchParams.get('labels'), 'ai-model,text-model', 'arriving already labelled');
  assert.equal(url.searchParams.get('model_repo'), 'bartowski/Llama-3.2-1B-Instruct-GGUF',
    'with the model named in the field the form asks for it in');
  assert.match(url.searchParams.get('title'), /^Text model does not work here: bartowski\//,
    'and a title a maintainer can read in a list without opening it');
  assert.equal(isReportUrl(url.href), true, 'which is a URL this module recognises as its own');
});

test('an image model gets the image form, the image labels and the image title', () => {
  const url = new URL(issueUrlFor({ kind: 'image', repo: 'owner/some-flux-GGUF' }));
  assert.equal(url.searchParams.get('template'), ISSUE_TEMPLATES.image);
  assert.equal(url.searchParams.get('labels'), 'ai-model,image-model');
  assert.match(url.searchParams.get('title'), /^Image model does not work here: owner\//);
  assert.notEqual(ISSUE_TEMPLATES.text, ISSUE_TEMPLATES.image,
    'two forms rather than one, because a text model that fails has a quant and a runtime chain behind it and an image model has an adapter and a weight stream');
});

test('a kind nobody named reads as a text model rather than as no form at all', () => {
  assert.equal(reportKind('image'), 'image');
  assert.equal(reportKind('text'), 'text');
  assert.equal(reportKind('nonsense'), 'text', 'the fallback is the form that exists');
  assert.equal(reportKind(undefined), 'text');
  assert.equal(reportKind(null), 'text');
  assert.equal(new URL(issueUrlFor({ kind: 'video', repo: 'a/b' })).searchParams.get('template'),
    ISSUE_TEMPLATES.text, 'so an odd kind still opens a form');
});

test('a report with no model still opens, because the alternative is a button that does nothing', () => {
  // The case this exists for: the kitchen failed and does not know which repository it
  // failed on. A button that refuses to open there is a button nobody presses, and an
  // issue saying "I do not know which model this was" is still worth more than silence.
  const url = new URL(issueUrlFor({ kind: 'text', repo: '' }));
  assert.equal(url.searchParams.has('model_repo'), false, 'no empty field is sent');
  assert.match(url.searchParams.get('title'), /I do not know which one it was/, 'and the title says so');
  assert.equal(isReportUrl(url.href), true);

  const empty = new URL(issueUrlFor());
  assert.equal(isReportUrl(empty.href), true, 'and a report built from nothing at all is still a report');
  assert.equal(empty.searchParams.has('device'), false, 'with no field sent for something the kitchen did not know');
});

test('a URL is only a report if it is this repository and one of these forms', () => {
  assert.equal(isReportUrl('https://github.com/somebody/else/issues/new?template=ai-text-model-not-working.yml'), false,
    'another repository is not where these go');
  assert.equal(isReportUrl(`https://github.com/${ISSUE_REPO}/issues/new?template=bug_report.yml`), false,
    'and another form is not one of these');
  assert.equal(isReportUrl('https://evil.example/issues/new?template=ai-text-model-not-working.yml'), false,
    'another host is not GitHub');
  assert.equal(isReportUrl(''), false);
  assert.equal(isReportUrl('not a url'), false);
  assert.equal(isReportUrl(undefined), false);
});

/* --------------------------- what a long failure costs --------------------------- */

test('a field too long for a URL is cut where it says it was cut', () => {
  const long = Array.from({ length: 400 }, (_, i) => `step ${i} -> something went wrong here`).join('\n');
  const cut = clipReportField(long);
  assert.ok(cut.length < long.length, 'it is shorter than what went in');
  assert.match(cut, /cut here: the report is longer than a URL can carry\]$/, 'and the end says so');
  assert.ok(cut.length <= REPORT_MAX_CHARS + 60, `within the ${REPORT_MAX_CHARS} characters it allows for`);
  // The cut is at a word rather than in the middle of one, because a report ending
  // "…the adapter went aw" reads as a truncation by the host rather than by us.
  const kept = cut.slice(0, cut.indexOf(' … [cut here'));
  assert.ok(long.startsWith(kept), 'what survives is the beginning of what was written');
  assert.ok(/\S$/.test(kept), 'and it ends on a word');
  assert.ok(/^\s/.test(long.slice(kept.length)), 'because the character it stopped at was whitespace');

  assert.equal(clipReportField('short enough'), 'short enough', 'a field that fits is untouched');
  assert.equal(clipReportField('   padded   '), 'padded', 'and one with whitespace around it is trimmed');
  assert.equal(clipReportField(null), '', 'nothing in, nothing out');
  assert.equal(clipReportField(undefined), '');
});

test('the whole URL stays a length a browser and the host will both accept', () => {
  // The point of clipping in the module rather than trusting the caller: a failure text
  // here is a headline, a hint, a detail block and a line per step, and an unclipped one
  // of those is longer than some browsers will navigate to.
  const url = issueUrlFor({
    kind: 'text',
    repo: 'bartowski/Some-Very-Long-Repository-Name-Indeed-Instruct-GGUF',
    whatHappened: 'It stopped. '.repeat(400),
    errorText: 'The model could not be loaded: memory\n'.repeat(200),
    device: 'desktop · webgpu · '.repeat(40),
    browser: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 '.repeat(8),
    appVersion: '1.4.7',
    kitchen: 'Main kitchen'
  });
  assert.ok(url.length < 4000, `the worst case is ${url.length} characters, under what a browser will open`);
  assert.equal(isReportUrl(url), true, 'and it is still the report it was meant to be');
  const params = new URL(url).searchParams;
  assert.ok(params.get('title').length <= 140, 'the title is clipped hardest, because a long one is unreadable in a list');
  assert.ok(params.get('error_text').length <= 660, 'and the quote is clipped to what the field is for');
});

/* --------------------------- the bound a title cannot pass --------------------------- */

// The case above never reaches the clip: a 62-character repository makes a 95-character
// title, and 95 is under 140, so the assertion passes without the clipping code having
// run at all. That is how a title came to be built with `clipReportField`, which cuts at
// a word boundary and then appends fifty-four characters saying it did — a soft bound
// that a body field can afford and a title cannot. With no space inside the bound to
// retreat to, it returned 194 characters for a limit of 140 and the host did the cutting.
test('a title is clipped to a bound it cannot pass, whatever it is handed', () => {
  for (const max of [40, 100, 140]) {
    for (const text of [
      'x'.repeat(max * 4),                                  // no space anywhere to retreat to
      'a '.repeat(max * 2),                                 // a space at every second character
      'Image model does not work here: ' + 'y'.repeat(max * 3), // the real shape: words, then one long token
      '',
      'short'
    ]) {
      assert.ok(
        clipTitle(text, max).length <= max,
        `"${text.slice(0, 30)}…" clipped to ${max} came back at ${clipTitle(text, max).length}`
      );
    }
  }
});

test('a long repository id survives in the title, which the word-boundary retreat lost', () => {
  const repo = 'some-owner/' + 'A-Model-Name-With-No-Spaces-In-It-At-All'.repeat(6) + '-GGUF';
  const title = new URL(issueUrlFor({ kind: 'image', repo })).searchParams.get('title');
  assert.ok(title.length <= 140, `the title is ${title.length} characters`);
  assert.match(title, /^Image model does not work here: some-owner\//,
    'the words and the start of the repository both survive');
  assert.ok(title.includes('A-Model-Name'), 'and so does enough of the id to recognise the model');
  assert.match(title, /…$/, 'cut mid-token rather than retreated past it, and marked as cut');
});

test('a title that fits is returned exactly as it was given', () => {
  assert.equal(clipTitle('Text model does not work here: bartowski/x-GGUF', 140),
    'Text model does not work here: bartowski/x-GGUF');
  assert.equal(clipTitle('a  title   with    spacing', 140), 'a title with spacing',
    'collapsed, because a title is read as one line in a list');
  assert.equal(clipTitle(undefined, 140), '');
});

/* --------------------- the forms waiting at the other end --------------------- */

test('every field the button fills in exists in the form it opens', () => {
  // Checked here rather than trusted, because GitHub drops a prefilled value whose id
  // does not match a field in the form and does it silently: the issue arrives looking
  // as if the visitor left those boxes empty.
  const prefilled = ['model_repo', 'what_happened', 'error_text', 'device', 'browser', 'kitchen'];
  for (const [kind, form] of [['text', textForm], ['image', imageForm]]) {
    for (const id of prefilled) {
      assert.ok(form.includes(`\n    id: ${id}\n`), `the ${kind} form has a field called ${id}`);
    }
    assert.ok(form.includes(`labels: [${ISSUE_LABELS[kind].split(',').map(l => `"${l}"`).join(', ')}]`),
      `and the ${kind} form carries the labels the button asks for, so they arrive whether or not the prefill is honoured`);
  }
});

test('the two forms ask the questions that belong to them, and only those', () => {
  assert.ok(textForm.includes('\n    id: trying_to\n'), 'a text model that failed has something it was being asked to do');
  assert.ok(!imageForm.includes('\n    id: trying_to\n'), 'and a picture has no such field');
  assert.ok(imageForm.includes('\n    id: webgpu\n'),
    'while an image model has an adapter to ask about, which is the thing that decides whether it can run at all');
  // The field, and not the word: a text form mentions WebGPU in its examples, because a
  // WLlama attempt runs on it and a visitor copying a failure will paste a line that
  // says so. What only the image form has is a box asking which adapter was there.
  assert.ok(!textForm.includes('\n    id: webgpu\n'), 'and a text model has no box for one');
});

test('the field for the exact words on screen is a box, not a line', () => {
  // A failure here is a headline, then one line per thing the kitchen tried. In a
  // single-line input that becomes one long unreadable line and the part worth reading
  // — the last step it reached — is buried in the middle of it.
  for (const [kind, form] of [['text', textForm], ['image', imageForm]]) {
    assert.match(form, /- type: textarea\n    id: error_text/, `the ${kind} form takes the whole failure`);
    assert.match(form, /id: error_text[\s\S]{0,600}?keep the line breaks/, 'and says to keep the shape it arrived in');
  }
  for (const [kind, form] of [['text', textForm], ['image', imageForm]]) {
    for (const id of ['model_repo', 'what_happened']) {
      const block = form.slice(form.indexOf(`\n    id: ${id}\n`));
      assert.match(block.slice(0, block.indexOf('\n  - type')), /required: true/,
        `the ${kind} form cannot be submitted without ${id}`);
    }
  }
});

/* ------------------------------ the button itself ------------------------------ */

test('the button is in the search card, and it opens the URL it builds', () => {
  assert.match(aiSrc, /id="waffle-ai-model-report"/, 'there is a button');
  assert.match(aiSrc, /A model is not working\? Open an issue/, 'that says what it is for in the words somebody would use');
  assert.match(aiSrc, /title="Opens a GitHub issue with this device, this browser and the model already filled in\. Nothing from the chat is sent\."/,
    'and says what it sends before it is pressed, because the alternative is finding out afterwards');
  assert.match(aiSrc, /window\.open\(reportModelUrl\(\), '_blank', 'noopener'\)/,
    'pressed, it opens a tab of its own and hands that tab nothing about this one');
  assert.match(aiSrc, /from '\.\/ai-model-report\.js'/, 'with the URL built by the module that owns it');
});

test('what the report carries is what was already on the screen, and nothing from the chat', () => {
  const body = aiSrc.slice(aiSrc.indexOf('function reportModelUrl() {'), aiSrc.indexOf('/** Remember the model that just failed'));
  assert.match(body, /issueUrlFor\(\{/, 'the URL comes from the module');
  for (const field of ['kind', 'repo', 'whatHappened', 'errorText', 'device', 'browser', 'appVersion', 'kitchen']) {
    assert.match(body, new RegExp(`\\n    ${field}[:,]`), `${field} is one of the things it sends`);
  }
  // The fields, and where each one comes from. Every source here is something the
  // visitor could already read on the screen the button is on.
  assert.match(body, /device: overlayEl\?\.querySelector\('#waffle-ai-device-status'\)\?\.textContent/,
    'the device is the pill this window drew');
  assert.match(body, /browser: typeof navigator === 'undefined' \? '' : navigator\.userAgent/,
    'and the browser is the browser own name for itself');
  assert.match(body, /errorText: failed\?\.text \|\| ''/,
    'the words it sends are the words the kitchen showed when it failed');
  assert.match(body, /kitchen: isBackupBuild\(\) \? 'Backup kitchen' : 'Main kitchen'/, 'and which kitchen this is');

  // The claim the button's own title makes, checked against the code that has to keep it.
  for (const name of ['messages', 'composerInput', 'input.value', 'systemPrompt', 'chatStore', 'loadByok', 'apiKey', 'localStorage', 'conversation']) {
    assert.ok(!body.includes(name), `nothing in the report reads ${name}`);
  }
});

test('the failure that gets reported is the one that just happened', () => {
  // Two failure paths note themselves: the text chain, after every attempt in it has
  // failed, and an image run that threw. Without this the button reports whatever model
  // happens to be selected now, which after a fallback is not the model that failed.
  const noted = aiSrc.split('noteModelFailure(').length - 1;
  assert.equal(noted, 5, 'the two call sites in the text chain, the one in its image branch, the one in the image run, and the function itself');
  // The image branch of the text chain used to throw before reaching either call site,
  // so a photo nobody could look at left the report button holding the previous
  // failure — or nothing — and the button reported whichever model happened to be
  // selected. It notes itself now, the same as the two beside it.
  assert.match(aiSrc, /noteModelFailure\('text', said\);\n\s*throw new Error\(said\);\n\s*\}/, 'including the branch that ends an image turn');
  assert.match(aiSrc, /noteModelFailure\('image', err\?\.message \|\| String\(err\)\);/, 'a picture that threw says what it threw');

  const body = aiSrc.slice(aiSrc.indexOf('function noteModelFailure('), aiSrc.indexOf('function openModelPanel('));
  assert.match(body, /kind: kind === 'image' \? 'image' : 'text'/, 'the kind is remembered with it');
  assert.match(body, /text: String\(text \|\| ''\)\.slice\(0, REPORT_MAX_CHARS\)/,
    'and the words are cut to what the module will carry, at the point they are kept');
  assert.match(aiSrc, /lastModelFailure = null;/, 'a model that works again clears the failure, so the button stops reporting the old one');
});
