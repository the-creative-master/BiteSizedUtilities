/**
 * The apology CodeHub owes, in a real DOM.
 *
 * The suites that drive this tool properly are Playwright's, and they need a
 * browser. This does not: mounting CodeHub and reading the note it leaves in the
 * AI panel is a DOM question, and what is being tested is a promise made to
 * people — that the note appears, that it says whose fault it was, that it asks
 * nothing of them, that the model it names is a real one, and that it does not
 * come back once it has been read.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="root"></div></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node',
  'MutationObserver', 'Worker', 'Blob', 'URL', 'File', 'FileReader', 'Image', 'DOMParser', 'getComputedStyle',
  // Node has its own AbortController, and a signal from it is not an AbortSignal
  // as far as jsdom's addEventListener is concerned — the tool mounts with
  // `{ signal }` on every listener it wires, so the realms have to agree.
  'AbortController', 'AbortSignal']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });
globalThis.alert = () => {};
globalThis.confirm = () => false;

const { mountCode, codeDiagnosticModelId } = await import('../tools-code.js');
const { TEXT_MODELS } = await import('../waffle-browser-ai.js');
const toolSrc = fs.readFileSync('tools-code.js', 'utf8');

const root = window.document.querySelector('#root');
const mount = () => { root.replaceChildren(); return mountCode('codehub', root); };
/** CodeHub returns its dispose function rather than a boolean, so this is the mount check. */
const mounted = () => typeof mount() === 'function';
const note = () => root.querySelector('.codehub-ai-apology');
const click = el => el.dispatchEvent(new window.Event('click', { bubbles: true }));

test('the note is there the first time the helper runs, and it is ours', () => {
  assert.ok(mounted(), 'CodeHub mounts, and hands back the dispose function the app tears it down with');
  const el = note();
  assert.ok(el, 'the AI panel carries the apology');
  assert.equal(el.hidden, false, 'and it is not hidden on a browser that has never seen it');
  assert.ok(root.querySelector('.codehub-ai-box').contains(el), 'it sits inside the AI helper, not beside it');

  const said = el.textContent;
  assert.match(said, /We broke this, and it is on us/, 'it says who broke it, in the first line');
  assert.match(said, /four releases/, 'and how long it was broken');
  assert.match(said, /that was us/, 'without a passive voice to hide behind');
  assert.match(said, /It was not your code, and it was not your device/,
    'which is the part somebody staring at a broken helper most needs to hear');

  // The promise this release makes about the burden. It used to read "nothing to
  // buy, install, configure or sign up for", and that stopped being the whole truth
  // once a key of your own became a thing this kitchen supports: signing up for a
  // provider is exactly what a key is. The promise that matters is unchanged —
  // nothing is *required* of them — so it now says the option exists and that
  // without it this runs on your own hardware.
  assert.match(said, /nothing to buy or install/i, 'nothing is required of them');
  assert.match(said, /a key of your own in Settings is optional/i, 'and the thing that used to contradict that is named as optional');
  assert.match(said, /nothing was ever on you to fix/i, 'and it says so plainly, because that is the whole point');
  assert.ok(!/configure or sign up for/i.test(said), 'which is why the old wording, that a key made false, is gone');
});

test('it names the models that can actually run, and both are real', () => {
  const said = note().textContent;
  assert.match(said, /It runs now/, 'it leads with the fix, not only with the failure');

  /*
    The note names two models because two can run: the kitchen's coder on a device
    with room for it, and Falcon 3 on one that reports it has not. Naming only the
    first would be a promise the second breaks, and naming a size nobody wrote down
    is how the mistake being apologised for happened in the first place — so both
    labels and both sizes are read out of the registry rather than typed here.
  */
  const roomy = TEXT_MODELS.find(m => m.id === codeDiagnosticModelId({ tight: false }));
  const tight = TEXT_MODELS.find(m => m.id === codeDiagnosticModelId({ tight: true }));
  for (const [which, entry] of [['the roomy-device model', roomy], ['the tight-device model', tight]]) {
    assert.ok(entry, `${which} is a real entry in the registry`);
    assert.ok(!entry.arrivesIn, `${which} is not reserved, waiting on weights that may not come`);
    assert.ok(entry.hfGgufRepo && entry.hfGgufQuant, `${which} has a repository and a quant to fetch`);
    assert.ok(entry.ggufMB > 0, `${which} has a size written down, ${entry.ggufMB} MB`);
    assert.match(said, new RegExp(entry.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      `and the note spells ${which} the way the registry does: ${entry.label}`);
    // A billion parameters at 3-4 bits is a few hundred MB, so the size is the
    // honest proxy for the claim the note is making about capability.
    assert.ok(entry.ggufMB > 213,
      `${which} is a bigger download than the 213 MB 350M this replaces, which is the point of the change`);
  }
  assert.notEqual(roomy.id, tight.id, 'and the two tiers are two models, not one named twice');

  assert.match(said, /if your device reports it cannot carry that download/,
    'which is the condition the second one exists for, said out loud');
  assert.match(said, /too small to explain a stack trace convincingly/,
    'and it says what was wrong with the smaller one, rather than only that it was smaller');
  assert.match(said, /nothing to buy or install/i, 'with the same promise about the burden');
  assert.match(said, /nothing was ever on you to fix/i, 'because that is still the whole point');
});

test('it is written as text, so nothing in it can become markup', () => {
  const el = note();
  // Every paragraph is its own element with its own textContent. One innerHTML in
  // here would be a place for a later edit to drop a tag into the same card that
  // renders a model's answer.
  const at = toolSrc.indexOf("gEl('div', { class: 'codehub-ai-apology'");
  assert.ok(at > 0, 'the note is built with gEl');
  const block = toolSrc.slice(at, toolSrc.indexOf('\n    );', at));
  assert.ok(block.length > 400, 'that is the whole note, not a fragment');
  assert.ok(!block.includes('innerHTML'), 'and nothing in it assigns innerHTML');

  assert.equal(el.querySelectorAll('p').length, 2, 'two paragraphs: what happened, and what happens now');
  for (const p of el.querySelectorAll('p')) {
    assert.equal(p.querySelector('*'), null, 'each one is prose, with no element hiding inside it');
    assert.ok(p.textContent.length > 120, 'and it is a real sentence, not a headline');
  }
  assert.ok(!/<script|onerror|javascript:/i.test(el.innerHTML), 'nothing executable got in');
});

test('dismissing it is permanent, and it does not come back on the next visit', () => {
  const btn = [...note().querySelectorAll('button')].find(b => /got it/i.test(b.textContent));
  assert.ok(btn, 'there is a way to put it away');

  click(btn);
  assert.equal(note().hidden, true, 'it goes');
  assert.equal(window.localStorage.getItem('codehub-ai-apology-seen'), '1', 'and the browser remembers that');

  // A remount is a return visit: the tool is rebuilt from scratch, so this is the
  // case where a note that reads its flag too late, or not at all, comes back.
  mount();
  assert.equal(note().hidden, true, 'it stays away on the next visit');

  // And it does not take the helper with it.
  const box = root.querySelector('.codehub-ai-box');
  assert.ok(box.querySelector('.codehub-ai-head'), 'the AI helper is still there');
  assert.ok(box.querySelector('.codehub-ai-body'), 'with somewhere to put an answer');
  assert.ok(box.querySelector('.codehub-ai-actions'), 'and somewhere to apply one');
});

test('the note is keyed to the fix, not to the version, so the next release does not show it again', () => {
  assert.equal(window.localStorage.getItem('codehub-ai-apology-seen'), '1', 'the flag is a flag');
  // Storing `appVersionLabel()` here — which is how the OS question beside it
  // works — would mean every release re-apologises to everybody, and an apology
  // that arrives monthly is a popup people dismiss without reading.
  const at = toolSrc.indexOf('const APOLOGY_SEEN_KEY');
  assert.ok(at > 0);
  const docAt = toolSrc.lastIndexOf('/**', at);
  const block = toolSrc.slice(docAt, at + 120);
  assert.ok(!block.includes('appVersionLabel'), 'so it does not read the app version');
  assert.match(block, /Shown once and dismissed forever/,
    'and the reason is written down where the next person editing this will see it');
  // A docblock wraps, and every wrapped line carries a ` * ` that is not part of
  // the sentence, so both have to go before the prose can be matched.
  const prose = block.replace(/^\s*\*\s?/gm, '').replace(/\s+/g, ' ');
  assert.match(prose, /a note that comes back is a note people stop reading/,
    'which is the argument, not just the behaviour');
});

test('a browser that refuses localStorage still gets the apology, and still gets the helper', () => {
  // Private-mode Safari and a page opened off a disk both throw on access. The
  // note has to degrade to "shown every time" rather than to "the tool crashes",
  // because the second of those is the bug being apologised for.
  const real = window.localStorage;
  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); }
  };
  Object.defineProperty(window, 'localStorage', { value: throwing, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: throwing, configurable: true });
  try {
    assert.ok(mounted(), 'CodeHub still mounts');
    const el = note();
    assert.ok(el, 'and the apology is still there');
    assert.equal(el.hidden, false, 'shown again, which is the better way to be wrong');
    const btn = [...el.querySelectorAll('button')].find(b => /got it/i.test(b.textContent));
    click(btn);
    assert.equal(el.hidden, true, 'and dismissing it still works for this visit');
    assert.ok(root.querySelector('.codehub-ai-box .codehub-ai-body'), 'with the helper intact underneath');
  } finally {
    Object.defineProperty(window, 'localStorage', { value: real, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true });
  }
});

/* -------------- the same note, on a browser where a key is answering -------------- *
 *
 * The note names the models it will run on, and that is a true thing to say — until
 * somebody pastes a key, after which it is describing the fallback and reading like
 * the answer. Same mistake the settings page and the chat badge made, in a third
 * place, and for the same reason: the model was named once, at mount, from the device.
 */
const { byokSaveEntry, byokSelectModel, byokIdFor } = await import('../waffle-ai.js');

test('with a key saved, the note names the key instead of the models on this device', () => {
  const saved = byokSaveEntry({
    providerId: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-codehub-apology-0123456789abcdef'
  });
  assert.equal(saved.ok, true, 'the key saved, so this is the answering state');
  assert.equal(byokSelectModel(byokIdFor('openai', 'my-code-model')).ok, true);
  window.localStorage.removeItem('codehub-ai-apology-seen');

  mount();
  const el = note();
  assert.ok(el && el.hidden === false, 'the note is back for a browser that has not read it');
  const said = el.textContent;

  assert.match(said, /my-code-model/, 'it names the model on the key');
  assert.match(said, /on a key you saved/, 'and says where it comes from');
  assert.match(said, /sent whole/, 'including the part that was the actual bug: the paste is no longer trimmed to this device');
  assert.ok(!/Qwen 2\.5 Coder/.test(said), 'so it is not naming a model on this device over the one answering');
  assert.ok(!/Falcon 3 1B/.test(said), 'nor the tight-device downgrade, which is a decision about RAM that is not being used');
  assert.match(said, /We broke this, and it is on us/, 'the apology itself is unchanged — that part is history and still true');

  // The header line, which is the live one: the note is dismissed forever, so it
  // cannot be the only place that tracks a key saved later.
  const src = root.querySelector('.codehub-ai-source');
  assert.ok(src, 'the panel has a line that says what is about to be asked');
  assert.equal(src.hidden, true, 'empty until a diagnosis actually runs');
  assert.equal(src.textContent, '', 'and not carrying a stale model name from mount time');

  byokSelectModel('');
});
