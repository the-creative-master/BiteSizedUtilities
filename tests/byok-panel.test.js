/**
 * The BYOK settings panel, drawn and clicked in a real DOM.
 *
 * Nothing else in the test suite can reach `app.js` — it opens with `import
 * './style.css'`, which only a bundler understands — so this file lifts the one
 * function that renders the panel out of the source and runs it against jsdom, with
 * the real `esc()` from `app.js` and the real BYOK functions from `waffle-ai.js`.
 *
 * That is worth the awkwardness for a specific reason. A template literal with a
 * name that is not in scope parses cleanly, survives `node --check`, survives every
 * module test, and throws a ReferenceError the first time a person opens the panel.
 * 1.3.5 shipped one of those in the agent rail and only a DOM test caught it. The
 * panel below is the last place in this release where that could hide.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en" data-backup="1"><body><div id="settings-byok"></div></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/backup.html',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });

let fetchPlan = [];
globalThis.fetch = async () => (fetchPlan.shift() || { ok: false, status: 501, json: async () => ({}), text: async () => '' });
const spoken = [];
let confirmAnswer = true;
globalThis.alert = text => spoken.push(['alert', String(text)]);
globalThis.confirm = text => { spoken.push(['confirm', String(text)]); return confirmAnswer; };

const {
  byokSnapshot, byokSaveEntry, byokRemoveEntry, byokSelectModel, byokSelectLast, byokFetchModels, byokIdFor
} = await import('../waffle-ai.js');
const { BYOK_LS_KEY, loadByok, byokBaseUrlEditable } = await import('../waffle-byok.js');

/* ------------------------- lift the panel out of app.js ------------------------- */

const appSrc = fs.readFileSync('app.js', 'utf8');

const escLine = appSrc.split('\n').find(line => line.startsWith('const esc = '));
assert.ok(escLine, 'app.js still defines its own escaper, and this test uses that one, not a copy');

const START = '/* ------------------------- bring your own key ------------------------- */';
const END = 'function renderSettingsModal() {';
const from = appSrc.indexOf(START);
const to = appSrc.indexOf(END);
assert.ok(from > -1 && to > from, 'the panel is still sitting in front of renderSettingsModal');
const panelSrc = appSrc.slice(from, to);
assert.ok(panelSrc.includes('function renderByokPanel()'), 'and this really lifted the whole function');
assert.ok(panelSrc.length > 3000, `all of it (${panelSrc.length} characters)`);

/** Sound effects and the re-render, counted rather than performed. */
const sounds = [];
let renders = 0;
const panel = new Function(
  '$', 'byokSnapshot', 'byokIdFor', 'byokSaveEntry', 'byokRemoveEntry',
  'byokSelectModel', 'byokFetchModels', 'byokBaseUrlEditable', 'playPop', 'playSparkle', 'renderSettingsModal',
  `${escLine}\n${panelSrc}\nreturn {
    draw: renderByokPanel,
    closeForm: () => { byokFormFor = ''; byokKeyVisible = false; }
  };`
)(
  sel => window.document.querySelector(sel),
  byokSnapshot, byokIdFor, byokSaveEntry, byokRemoveEntry, byokSelectModel, byokFetchModels, byokBaseUrlEditable,
  pitch => sounds.push(['pop', pitch]),
  () => sounds.push(['sparkle']),
  () => { renders += 1; panel.draw(); }
);

const host = () => window.document.querySelector('#settings-byok');
const $$ = sel => [...window.document.querySelectorAll(sel)];
const draw = () => { panel.draw(); };
const click = el => {
  assert.ok(el, 'the control being clicked exists');
  el.dispatchEvent(new window.Event('click', { bubbles: true }));
};
const text = () => host().textContent.replace(/\s+/g, ' ');
const settle = async (ms = 10) => new Promise(r => setTimeout(r, ms));

const KEY = 'sk-proj-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';

/** Every test starts from no key, no open form, and no noise from the last one. */
function reset() {
  window.localStorage.removeItem(BYOK_LS_KEY);
  fetchPlan = [];
  spoken.length = 0;
  sounds.length = 0;
  renders = 0;
  confirmAnswer = true;
  panel.closeForm();
  host().innerHTML = '';
  window.document.title = '';
}

/** Types into a field the way a person does, and says so. */
function typeInto(selector, value) {
  const field = host().querySelector(selector);
  assert.ok(field, `${selector} is in the panel`);
  field.value = value;
  field.dispatchEvent(new window.Event('input', { bubbles: true }));
  return field;
}

/* ---------------------------------- tests ---------------------------------- */

test('the panel opens with the honest version of what this is', () => {
  reset();
  draw();
  const copy = text();
  assert.match(copy, /no account, no key, no bill/, 'it says what the default costs');
  assert.match(copy, /front of the fallback chain/, 'and what happens to the key when it stops working');
  assert.match(copy, /Where your key goes/, 'with a section that says where the key goes');
  assert.match(copy, /plain\s*text/, 'including that it is not encrypted');
  assert.match(copy, /no export/, 'and that it is deliberately not in any download');
  assert.match(copy, /Answering with/, 'with a line naming what is answering right now');
  assert.ok(host().querySelectorAll('[data-byok-add]').length >= 12, 'and every provider is offered as a button');
});

test('a key can be pasted, saved, and comes back as a row with no key in it', () => {
  reset();
  draw();
  click(host().querySelector('[data-byok-add="openai"]'));

  const form = host().querySelector('.waffle-byok-form');
  assert.ok(form, 'the form opens');
  assert.equal(host().querySelector('#byok-base').value, 'https://api.openai.com/v1',
    'with the endpoint this provider actually uses already in it');
  assert.equal(host().querySelector('#byok-key').type, 'password',
    'and the key field hidden by default, because the screen may not be the only reader');

  typeInto('#byok-key', KEY);
  typeInto('#byok-nick', 'Work key');
  click(host().querySelector('#byok-save'));

  assert.equal(host().querySelectorAll('.waffle-byok-row').length, 1, 'one row now exists');
  assert.match(text(), /Work key/, 'named the way it was saved');
  assert.match(text(), /sk-p/, 'with the ends of the key visible');
  assert.equal(host().innerHTML.includes(KEY), false,
    'and the key itself is nowhere in the markup — it goes through innerHTML');
  assert.ok(sounds.some(s => s[0] === 'sparkle'), 'and saving says so');
  assert.equal(host().querySelector('.waffle-byok-form'), null, 'the form closed itself');
  assert.equal(loadByok().entries.length, 1, 'with the key really in storage');
});

test('a bad endpoint is refused next to the field, not in a dialogue', () => {
  reset();
  draw();
  click(host().querySelector('[data-byok-add="custom"]'));
  typeInto('#byok-base', 'http://api.openai.com/v1');
  typeInto('#byok-key', KEY);
  click(host().querySelector('#byok-save'));

  const reason = host().querySelector('#byok-reason');
  assert.ok(reason && !reason.hidden, 'the reason is on screen, in the form');
  assert.match(reason.textContent, /not https/, 'and it is the https rule, in words');
  assert.equal(reason.classList.contains('is-bad'), true, 'marked as a refusal rather than a note');
  assert.equal(spoken.length, 0, 'with no alert — the person is still looking at the field');
  assert.equal(host().querySelectorAll('.waffle-byok-row').length, 0, 'and nothing was saved');
  // A named provider cannot carry this mistake any more (1.4.10): the field
  // is disabled with the published address in it, so the bad-endpoint
  // refusal belongs to the rows that still take an address of their own.
});

test('a named provider’s endpoint is locked in the form, and the lock says why', () => {
  reset();
  draw();
  click(host().querySelector('[data-byok-add="openai"]'));
  const base = host().querySelector('#byok-base');
  assert.equal(base.disabled, true, 'the endpoint cannot be edited for a named provider');
  assert.equal(base.value, 'https://api.openai.com/v1', 'and shows the address that provider publishes');
  assert.match(host().querySelector('#byok-base-lock-note')?.textContent || '', /cannot be edited here/,
    'with a line saying why it is locked');
  typeInto('#byok-key', KEY);
  click(host().querySelector('#byok-save'));
  assert.equal(host().querySelectorAll('.waffle-byok-row').length, 1, 'and the key saves against the locked address');
  assert.equal(loadByok().entries[0].baseUrl, 'https://api.openai.com/v1');
});

test('a placeholder pasted into the key field is caught before a request goes out', () => {
  reset();
  draw();
  click(host().querySelector('[data-byok-add="openai"]'));
  typeInto('#byok-key', 'your-key-here');
  click(host().querySelector('#byok-save'));
  assert.match(host().querySelector('#byok-reason').textContent, /placeholder/,
    'the README example is named for what it is');
  assert.equal(host().querySelectorAll('.waffle-byok-row').length, 0);
});

test('the eye toggle shows what was pasted and hides it again', () => {
  reset();
  draw();
  click(host().querySelector('[data-byok-add="openai"]'));
  typeInto('#byok-key', KEY);
  // A typo in a password field is invisible, so being able to look is a real need.
  click(host().querySelector('#byok-show'));
  assert.equal(host().querySelector('#byok-key').type, 'text', 'it shows');
  assert.equal(host().querySelector('#byok-key').value, KEY, 'with the whole thing intact after the re-render');
  click(host().querySelector('#byok-show'));
  assert.equal(host().querySelector('#byok-key').type, 'password', 'and hides again');
});

test('a provider answers with its models and they become pickable chips', async () => {
  reset();
  draw();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  fetchPlan = [{ ok: true, status: 200, json: async () => ({ data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-4o' }] }), text: async () => '' }];
  draw();

  const chips = () => $$('[data-byok-use]');
  assert.deepEqual(chips().length, 0, 'no chips before the list arrives');
  click(host().querySelector('[data-byok-fetch="openai"]'));
  await settle(30);
  draw();

  assert.equal(chips().length, 2, 'two models, from the provider, none of them hardcoded here');
  assert.deepEqual(chips().map(c => c.textContent.trim()), ['gpt-4o-mini', 'gpt-4o']);
  assert.match(text(), /list fetched just now/, 'and it says when they arrived');

  click(chips()[0]);
  assert.match(text(), /Answering with OpenAI · gpt-4o-mini/, 'picking one says what answers now');
  assert.equal(byokSnapshot().selectedModel, 'byok:openai:gpt-4o-mini');
  assert.equal(chips()[0].getAttribute('aria-pressed'), 'true', 'and the chip says it is the one');
});

test('a model name from a provider is rendered as text, never as markup', () => {
  reset();
  // A model list comes off the network from an endpoint the visitor named, which is
  // one step removed from trusted: a proxy, a company gateway, or a provider with a
  // bad day can put anything in an id. This panel writes innerHTML, so this is the
  // line between a funny model name and script running in the kitchen.
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY, models: [] });
  const hostile = '<img src=x onerror="document.title=\'pwned\'">';
  const cfg = loadByok();
  window.localStorage.setItem(BYOK_LS_KEY, JSON.stringify({
    ...cfg,
    entries: cfg.entries.map(e => ({ ...e, models: [hostile, 'gpt-4o & "friends"'] }))
  }));
  draw();

  assert.equal(window.document.querySelector('img'), null, 'no element was created out of a model name');
  assert.equal(window.document.title, '', 'and nothing ran');
  const chips = $$('[data-byok-use]');
  assert.equal(chips.length, 2, 'both models are still offered');
  assert.equal(chips[0].textContent, hostile, 'with the name readable, angle brackets and all');
  assert.match(chips[1].textContent, /gpt-4o & "friends"/, 'and an ampersand and quotes survive too');
});

test('handing the kitchen back to its own models is one click and says so', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'gpt-4o-mini'));
  draw();
  assert.match(text(), /on your key/);

  click(host().querySelector('[data-byok-off]'));
  assert.match(text(), /on this device/, 'the line flips back');
  assert.equal(byokSnapshot().selected, null);
  assert.equal(loadByok().entries.length, 1, 'and the key stays saved — this is not a delete');
});

test('removing a key asks first, and names what it is about to take away', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY, nickname: 'Work key' });
  byokSelectModel(byokIdFor('openai', 'gpt-4o-mini'));
  draw();

  confirmAnswer = false;
  click(host().querySelector('[data-byok-remove="openai"]'));
  assert.equal(spoken[0][0], 'confirm', 'it asks');
  assert.match(spoken[0][1], /Work key/, 'naming the key by the name it was given');
  assert.match(spoken[0][1], /answering right now/, 'and that it is the one answering');
  assert.equal(loadByok().entries.length, 1, 'and saying no keeps it');

  confirmAnswer = true;
  click(host().querySelector('[data-byok-remove="openai"]'));
  assert.deepEqual(byokSnapshot().entries, [], 'saying yes takes it out');
  assert.match(text(), /on this device/, 'and the kitchen goes back to its own models');
  assert.equal(window.localStorage.getItem(BYOK_LS_KEY).includes(KEY), false,
    'with the key gone from storage rather than orphaned in it');
});

test('a provider saved with no key shows as incomplete rather than as working', () => {
  reset();
  // Somebody who typed a provider in and closed the tab before pasting the key comes
  // back to a row that says what is missing, not to a panel that forgot they started.
  const cfg = loadByok();
  window.localStorage.setItem(BYOK_LS_KEY, JSON.stringify({
    ...cfg,
    entries: [{ providerId: 'groq', baseUrl: 'https://api.groq.com/openai/v1', apiKey: '', nickname: '', models: [], modelsFetchedAt: 0, enabled: false, updatedAt: Date.now() }]
  }));
  draw();
  const row = host().querySelector('.waffle-byok-row');
  assert.ok(row, 'the row is there');
  assert.equal(row.classList.contains('is-incomplete'), true, 'and it looks different');
  assert.match(text(), /Incomplete/, 'says so');
  assert.equal(host().querySelector('[data-byok-fetch="groq"]').disabled, true,
    'with the fetch button off, because there is nothing to fetch with');
  assert.equal($$('[data-byok-use]').length, 0, 'and no model can be picked from it');
});

test('every control in the panel is wired to something', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY, models: ['gpt-4o-mini'], nickname: 'Wired' });
  byokSelectModel(byokIdFor('openai', 'gpt-4o-mini'));
  draw();

  // A button that renders and does nothing is the failure this catches, and it is
  // invisible to every other kind of test: the markup is right, the source parses,
  // and nothing throws. So every data attribute the panel puts on screen has to have
  // a matching listener attached to it in the source that follows.
  const rendered = new Set();
  for (const el of [host(), ...host().querySelectorAll('*')]) {
    for (const name of el.getAttributeNames()) {
      if (name.startsWith('data-byok-')) rendered.add(name.slice('data-byok-'.length));
    }
  }
  assert.ok(rendered.size >= 5, `the panel really rendered its controls (${[...rendered].join(', ')})`);
  for (const el of [host(), ...host().querySelectorAll('*')]) {
    for (const name of el.getAttributeNames()) {
      if (!name.startsWith('data-byok-')) continue;
      const kind = name.slice('data-byok-'.length);
      if (el.tagName === 'BUTTON') {
        // A button is a control, so it has to have a listener on it.
        assert.ok(panelSrc.includes(`querySelectorAll('[data-byok-${kind}]')`)
          || panelSrc.includes(`querySelector('[data-byok-${kind}]')`),
          `the ${kind} button is on screen and has a listener wired to it`);
      } else {
        // A field is read by whichever button acts on it, not listened to itself.
        // The panel reads a field with `[data-byok-x="${providerId}"]`, so the
        // attribute name appears there followed by an equals sign.
        assert.ok(panelSrc.includes('[data-byok-' + kind + '='),
          `the ${kind} field is read by the control next to it`);
      }
    }
  }

  // And the wiring really runs: click each one and watch something happen.
  const before = renders;
  click(host().querySelector('[data-byok-edit="openai"]'));
  assert.ok(renders > before, 'edit re-renders the panel');
  assert.ok(host().querySelector('.waffle-byok-form'), 'and opens a form');
  assert.equal(host().querySelector('#byok-base').value, 'https://api.openai.com/v1', 'pre-filled with what is saved');
  assert.equal(host().querySelector('#byok-key').value, '', 'and never pre-filled with the key');
  assert.match(host().querySelector('.waffle-byok-form').textContent, /leave blank to keep it/,
    'with the reason a blank key field is not an empty one');
  click(host().querySelector('#byok-cancel'));
  assert.equal(host().querySelector('.waffle-byok-form'), null, 'and cancel closes it without saving');
});

test('a provider whose list cannot be fetched says why, in a dialogue, and stays usable', async () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  fetchPlan = [{ ok: false, status: 401, text: async () => JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}.` } }), json: async () => ({}) }];
  draw();

  click(host().querySelector('[data-byok-fetch="openai"]'));
  await settle(30);
  draw();

  const said = spoken.filter(s => s[0] === 'alert').map(s => s[1]).join('\n');
  assert.match(said, /401/, 'the status is reported');
  assert.match(said, /dashboard/, 'with what to do about it');
  assert.equal(said.includes(KEY), false, 'and the key the provider echoed back is not repeated here');
  assert.equal(host().querySelector('[data-byok-fetch="openai"]').disabled, false,
    'the button works again, so it can be tried once the key is fixed');
  assert.equal(host().querySelector('[data-byok-fetch="openai"]').textContent, '⟳ Fetch models',
    'and it stopped saying it was asking');
});

test('a typed-in model name is offered even when no list ever arrived', () => {
  reset();
  // This is the path for a provider whose /models sits behind a login, and for a
  // server on the visitor's own desk that has one model and no list endpoint at all.
  byokSaveEntry({ providerId: 'llamacpp', baseUrl: 'http://localhost:8080/v1', apiKey: 'llama-server-does-not-check-0' });
  draw();
  assert.equal($$('[data-byok-use]').length, 0, 'no chips, because no list');
  const field = host().querySelector('[data-byok-model-typed="llamacpp"]');
  assert.ok(field, 'but there is still a field to type into');
  assert.match(field.placeholder, /type a model name/, 'which says what it is for');

  typeInto('[data-byok-model-typed="llamacpp"]', '  my-local-model:q8  ');
  click(host().querySelector('[data-byok-use-typed="llamacpp"]'));
  assert.equal(byokSnapshot().selected.model, 'my-local-model:q8', 'trimmed, with the tag intact');
  assert.match(text(), /Answering with/, 'and the panel says what answers now');
});

/* --------------------- the typed model, on the key it belongs to --------------------- */

test('a model typed by hand becomes a chip on its key, marked as the one answering', () => {
  reset();
  byokSaveEntry({ providerId: 'llamacpp', baseUrl: 'http://localhost:8080/v1', apiKey: 'llama-server-does-not-check-0' });
  draw();
  assert.equal($$('[data-byok-use]').length, 0, 'nothing to pick yet');

  typeInto('[data-byok-model-typed="llamacpp"]', 'my-local-model:q8');
  click(host().querySelector('[data-byok-use-typed="llamacpp"]'));

  const chips = $$('[data-byok-use]');
  assert.equal(chips.length, 1, 'and now there is one, because the name is on the key');
  assert.equal(chips[0].textContent.trim(), 'my-local-model:q8');
  assert.equal(chips[0].getAttribute('aria-pressed'), 'true', 'marked as the model that answers');
  assert.ok(chips[0].className.includes('selected'), 'and drawn as picked, not merely present');
  assert.match(text(), /1 model\b/, 'the row counts it, where before it said no model list yet');
});

test('a typed model is still a chip after the provider is asked what it serves', async () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  draw();
  typeInto('[data-byok-model-typed="openai"]', 'my-fine-tune');
  click(host().querySelector('[data-byok-use-typed="openai"]'));
  assert.equal($$('[data-byok-use]').length, 1);

  // The provider lists what it lists. A fine-tune reached by hand is exactly the
  // name its answer will not contain, and fetching used to replace the whole list
  // with that answer — taking the chip away from under the model that was answering.
  fetchPlan.push({ ok: true, status: 200, json: async () => ({ data: [{ id: 'gpt-4o-mini' }] }), text: async () => '' });
  click(host().querySelector('[data-byok-fetch="openai"]'));
  await settle(30);

  const chips = $$('[data-byok-use]');
  assert.equal(chips.length, 2, 'the fetched one and the typed one');
  const picked = chips.filter(c => c.getAttribute('aria-pressed') === 'true');
  assert.equal(picked.length, 1, 'exactly one is marked as answering');
  assert.equal(picked[0].textContent.trim(), 'my-fine-tune', 'and it is still the one that was typed');
});

/* ------------------- the picker in Settings, which is not this panel ------------------- *
 *
 * Lifted out of app.js the same way the panel above is, for the same reason: this is a
 * template literal whose names are only in scope inside `renderSettingsModal`, and a
 * name that is not in scope parses cleanly and throws the first time a person opens the
 * page. It is tested here rather than in the panel's own tests because the claim is
 * about the two agreeing — the BYOK panel says a key is answering, and the model list
 * above it used to highlight a model on this device with nothing to say about the key.
 */

const PICKER_START = "  const textList = $('#settings-ai-text-list');";
const PICKER_END = '  renderByokPanel();';
const pickerFrom = appSrc.indexOf(PICKER_START);
const pickerTo = appSrc.indexOf(PICKER_END);
assert.ok(pickerFrom > -1 && pickerTo > pickerFrom, 'the text-model picker still sits in front of renderByokPanel()');
const pickerSrc = appSrc.slice(pickerFrom, pickerTo);
// The identifying call has changed three times, and each time for the same reason: it
// names what this block draws. It was the menu, then the device, and since the picker
// went away it is the catalogue read once to name the model that answers — one line and
// one door into the search, which lives in Waffle AI. Asserting an older name here would
// assert that Settings still draws a model menu.
assert.ok(pickerSrc.includes('menuTextModels()'), 'and this really lifted the whole block');
assert.ok(pickerSrc.includes('settings-custom-gguf'), 'including the box a model of your own is pasted into');
assert.ok(pickerSrc.includes('settings-open-model-search'), 'and the door into the search that replaces the menu');
assert.ok(!pickerSrc.includes('data-set-text'), 'with no pill left in it to assert about');

window.document.body.insertAdjacentHTML('beforeend', '<div id="settings-ai-text-list"></div>');
const {
  menuTextModels, TEXT_MODELS, getSelectedTextModel, setSelectedTextModel,
  getCustomTextModel, setCustomTextModel, clearCustomTextModel
} = await import('../waffle-browser-ai.js');
const pickerList = () => window.document.querySelector('#settings-ai-text-list');
const pickerOnce = new Function(
  '$', 'menuTextModels', 'getSelectedTextModel', 'byokSnapshot', 'setSelectedTextModel',
  'getCustomTextModel', 'setCustomTextModel', 'clearCustomTextModel', 'byokSelectModel', 'byokSelectLast',
  'playPop', 'playSparkle', 'renderSettingsModal', 'localModelsHidden',
  // No stubs left to hand in, and that is the change: the block used to read the shop's
  // four names, and the shop is in Waffle AI now. What this harness claims is what it
  // always claimed — that every name the template reads is in scope, and that the two
  // halves of the key switch draw what they say. What the search does with a real answer
  // is pinned in tests/ai-model-shop.test.js, which drives the module rather than a
  // template lifted out of another file.
  `${escLine}\n${pickerSrc}\nreturn textList ? textList.innerHTML : null;`
);
/**
 * Whether the disclosure has been pressed. In app.js this is module state that
 * `openSettingsModal()` clears, and the picker only ever reads it through
 * `localModelsHidden()`, so driving it from here exercises the same two states a
 * visitor can be in without needing the rest of the settings window.
 */
let disclosed = false;
/** Draws the picker fresh each time, so it reads the storage as it is now. */
const drawPicker = () => pickerOnce(
  sel => window.document.querySelector(sel),
  menuTextModels, getSelectedTextModel, byokSnapshot, setSelectedTextModel,
  getCustomTextModel, setCustomTextModel, clearCustomTextModel, byokSelectModel, byokSelectLast,
  () => {}, () => {}, () => {},
  () => Boolean(byokSnapshot().selected) && !disclosed
);

/* The names, badges and sizes this picker used to draw unconditionally. Taken from
 * the real table rather than typed out, so a model added later is covered too. */
// TEXT_MODELS came in with the picker harness above; only the quant presets are new here.
const { QUANT_PRESETS } = await import('../waffle-browser-ai.js');
const LOCAL_NAMES = TEXT_MODELS.flatMap(m => [m.label, m.badge].filter(Boolean))
  .concat(QUANT_PRESETS.flatMap(q => [q.label, ...(q.ggufQuants || [])]));

test('with a key answering, the model list names the key and nothing on this device', () => {
  reset();
  disclosed = false;
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'my-typed-model'));

  const html = drawPicker();
  assert.match(html, /answers on your key/, 'the list says what is answering, in the list');
  assert.match(html, /my-typed-model/, 'and names the model on the key rather than leaving it to the panel below');

  // The point of the test. Greying the pills out or pushing them under one line of
  // prose still leaves a grid of fourteen open models with their sizes and quants on
  // the screen, and that is what read as the kitchen preferring its own models to the
  // key. So the assertion is that not one of those names survives, anywhere in the
  // list — including in a title attribute, which is still text a person can read.
  const leaked = LOCAL_NAMES.filter(n => html.includes(n));
  assert.deepEqual(leaked, [], `no model on this device is named while the key answers (found: ${leaked.join(', ')})`);
  assert.ok(!/MB/.test(html), 'and no download size either, which is the other half of the same claim');

  assert.equal(pickerList().querySelectorAll('[data-set-text]').length, 0, 'so there are no pills to name them');
  const btn = pickerList().querySelector('#settings-show-local-models');
  assert.ok(btn, 'but the fallbacks are still reachable');
  assert.match(btn.textContent, /if the key does not answer/, 'one button, saying what it is for');
});

test('pressing that button brings the fallbacks back, still labelled as fallbacks', () => {
  // Hiding them so thoroughly that nobody could reach one would be a different
  // mistake: they are the fallback, and a key that stops working has to leave
  // somewhere to go.
  disclosed = true;
  // One model picked, the way a visitor picks one: from the search in Waffle AI, or
  // pasted into the box. What comes back with the disclosure is not a menu of it — it
  // is the two ways this kitchen can be given a model at all.
  setCustomTextModel('bartowski/Llama-3.2-1B-Instruct-GGUF');
  const html = drawPicker();
  assert.match(html, /is answering on your key/, 'the key is still named first');
  assert.match(html, /run behind it/, 'and what is on this device is still described as behind it');
  assert.equal(pickerList().querySelectorAll('[data-set-text]').length, 0,
    'no pill comes back with it, because there is no model menu to disclose');
  const leaked = LOCAL_NAMES.filter(n => html.includes(n));
  assert.deepEqual(leaked, [], `and the disclosure still names no model on this device (found: ${leaked.join(', ')})`);
  assert.ok(pickerList().querySelector('#settings-open-model-search'), 'the search is reachable from here');
  assert.ok(pickerList().querySelector('#settings-custom-gguf'), 'and so is the box for a model of your own');
  assert.ok(pickerList().querySelector('#settings-hide-local-models'), 'and it can be put away again');
});

test('with no key saved, the model list says nothing about keys', () => {
  // The other direction, so the sentence is not a permanent banner. A note that is
  // always there is read once and then never again, which is the same as not having it.
  reset();
  // `reset()` clears the key and the panel, not the model somebody picked in the test
  // above: that one lives under its own storage key, and a picker test that inherited
  // it would be asserting about a browser that has something on it.
  clearCustomTextModel();
  disclosed = false;
  const html = drawPicker();
  assert.ok(!/your key/.test(html), `nothing about a key: ${html.slice(0, 120)}`);
  assert.equal(pickerList().querySelectorAll('[data-set-text]').length, 0,
    'not one pill is drawn: a button for a model that is not here is a download nobody asked for');
  assert.ok(!pickerList().querySelector('#settings-show-local-models'), 'with no disclosure button in the way');
  assert.ok(!/answering on/.test(html));
  // The section still owes an answer to "what happens if I just ask it something", and
  // this is the assertion that keeps it honest. Twelve buttons used to be that answer,
  // then an empty list with a sentence under it was, and now it is one line naming the
  // model that answers and one door into the search that changes it.
  assert.match(html, /Answering with <strong>/, 'it says which model answers');
  const fallback = TEXT_MODELS.find(m => m.id === getSelectedTextModel());
  assert.ok(fallback, 'which is a real model in the table, not a phrase');
  assert.ok(html.includes(fallback.label), `and it is the one the runtime would load: ${fallback.label}`);
  assert.ok(html.includes(fallback.badge), 'with what the table knows about it, because that is the part a name does not carry');
  assert.ok(pickerList().querySelector('#settings-open-model-search'),
    'and the way to choose a different one is here rather than in another window to find');
  assert.ok(!/Nothing is on this device yet/.test(html),
    'with no sentence about an empty device: there is no list of the device left to be empty');
});

/* ------------------- the switch, which is what the list is now also for ------------------- *
 *
 * Handing the kitchen back to its own models was already one button in the panel below.
 * What was missing was the way forwards again: the selection lived in one field, clearing
 * it emptied that field, and the model name went with it — so the switch back meant finding
 * the model in a fetched list or retyping a name, and the thing people did instead was
 * delete the key. Both halves are tested as presses here, because a button that is drawn is
 * not a button that works, and the second half calls a function that did not exist before.
 */

test('the way off the key is beside the disclosure, and pressing it keeps the key', () => {
  reset();
  disclosed = false;
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'a-model-on-the-key'));

  const html = drawPicker();
  const off = pickerList().querySelector('#settings-use-device-models');
  assert.ok(off, 'the button is drawn while a key answers and the list is closed');
  assert.match(off.textContent, /on this device instead/, 'and it says what pressing it does');
  assert.match(html, /settings-show-local-models/, 'next to the disclosure, which is the other thing to do here');

  click(off);
  assert.equal(byokSnapshot().selected, null, 'nothing is answering on the key now');
  const entry = byokSnapshot().entries.find(e => e.providerId === 'openai');
  assert.ok(entry?.hasKey, 'and the key was not the price of the switch');
});

test('the way back on is one press, naming the model that would answer', () => {
  // Drawn fresh: the list is now the no-key list, which is the one a visitor is looking
  // at when they want to undo what they just did.
  disclosed = false;
  // One model picked, so the section is drawing the state a visitor is actually in when
  // they want to undo what they just did: a model of their own answering, and a key saved.
  setCustomTextModel('bartowski/Llama-3.2-1B-Instruct-GGUF');
  const html = drawPicker();
  const back = pickerList().querySelector('#settings-use-key-again');
  assert.ok(back, 'the button appears once there is something to go back to');
  assert.match(back.textContent, /a-model-on-the-key/, 'naming the model rather than saying "your key"');
  assert.match(back.textContent, /again/, 'and saying it is a return, not a first choice');
  assert.ok(!/settings-use-device-models/.test(html), 'not both halves at once, which would be two buttons for one state');
  assert.match(html, /Answering with <strong>/,
    'drawn above the line naming the model on this device, which is where the confusion was');

  click(back);
  const snap = byokSnapshot();
  assert.equal(snap.selected?.model, 'a-model-on-the-key', 'one press, and it is answering again');
  assert.equal(spoken.filter(([kind]) => kind === 'alert').length, 0, 'with nothing to complain about');
});

test('with no key ever saved, neither half is drawn', () => {
  reset();
  const html = drawPicker();
  assert.ok(!pickerList().querySelector('#settings-use-device-models'), 'nothing to switch off');
  assert.ok(!pickerList().querySelector('#settings-use-key-again'), 'and nothing to switch back to');
  assert.ok(!/again</.test(html), 'so the list is the list, with no switch in it');
});

test('a key saved but never used offers no way back, because there is nowhere to go', () => {
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  drawPicker();
  assert.ok(!pickerList().querySelector('#settings-use-key-again'),
    'the button needs a model that was answering, not merely a key in storage');
});

test('deleting the key takes the way back with it', () => {
  byokSelectModel(byokIdFor('openai', 'a-model-on-the-key'));
  byokSelectModel('');
  drawPicker();
  assert.ok(pickerList().querySelector('#settings-use-key-again'), 'there is a way back while the key exists');

  byokRemoveEntry('openai');
  drawPicker();
  assert.ok(!pickerList().querySelector('#settings-use-key-again'),
    'and it is gone with the key, rather than being a button that only ever refuses');
});
