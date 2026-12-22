/**
 * Switching between a key of your own and the models on this device, in both
 * directions, without deleting anything.
 *
 * Turning a key off was already one button. Turning it back on was not: the selection
 * lived in one field, clearing it emptied that field, and the model name went with it.
 * So the way back was to open the provider's row, find the model in a fetched list — or
 * retype a name that had already been typed once — and press it again. The thing people
 * actually did was delete the key, which is the one outcome this must not produce: it
 * loses the secret as well as the choice, and getting it back means a trip to somebody
 * else's dashboard.
 *
 * The fix is a second field rather than a second mechanism. `lastSelected` is written
 * when a model is chosen and left alone when the kitchen is handed back, so the pointer
 * outlives the switch and `byokSelectLast()` is the whole of the way back.
 *
 * Nothing here is a new way to route a request. Both directions call the same
 * `byokSelectModel` the chips and the panel's off button already call, and the chain is
 * built from the same field it always was — so a switch that works is a switch that
 * works everywhere at once, and there is no second notion of "which key answers" for the
 * two to disagree about.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'HTMLElement',
  'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), text: async () => '' });

const {
  byokSnapshot, byokSaveEntry, byokRemoveEntry, byokSelectModel, byokSelectLast, byokIdFor
} = await import('../waffle-ai.js');
const { BYOK_LS_KEY, loadByok, parseByokConfig, emptyByokConfig, withoutEntry } = await import('../waffle-byok.js');

const appSrc = fs.readFileSync('app.js', 'utf8');
const KEY = 'sk-switch-both-ways-0123456789abcdef';
const MODEL = 'openai/gpt-6-luna';

const reset = () => window.localStorage.removeItem(BYOK_LS_KEY);
const saveKey = () => {
  reset();
  const r = byokSaveEntry({ providerId: 'pollinations', baseUrl: 'https://gen.pollinations.ai/v1', apiKey: KEY });
  assert.equal(r.ok, true, 'the key saved, or nothing below this line means anything');
};

/* ------------------------------ the stored pointer ------------------------------ */

test('choosing a model writes the pointer, and handing the kitchen back keeps it', () => {
  saveKey();
  const id = byokIdFor('pollinations', MODEL);
  assert.equal(byokSelectModel(id).ok, true);
  assert.equal(loadByok().lastSelected, id, 'written when a model is chosen');

  assert.equal(byokSelectModel('').ok, true, 'and the kitchen can be handed back');
  const after = loadByok();
  assert.equal(after.selectedModel, '', 'nothing is answering on the key');
  assert.equal(after.lastSelected, id, 'but the pointer survived the switch, which is the whole mechanism');
});

test('switching back is one call, and it is the same call the chips make', () => {
  const id = byokIdFor('pollinations', MODEL);
  const back = byokSelectLast();
  assert.equal(back.ok, true);
  assert.equal(back.selectedModel, id, 'the model that was answering is answering again');
  assert.equal(byokSnapshot().selected.model, MODEL);

  // The key was never touched. This is the assertion the whole file exists for: a
  // switch that costs the secret is not a switch.
  const entry = byokSnapshot().entries.find(e => e.providerId === 'pollinations');
  assert.ok(entry?.hasKey, 'the key is still saved in this browser');
  assert.ok(entry.apiKeyMasked.includes('\u2022'), 'and still only ever shown masked');
  assert.ok(!entry.apiKeyMasked.includes(KEY), 'which the snapshot hands out instead of the key itself');
});

test('with nothing to go back to, it says so rather than selecting something else', () => {
  reset();
  const r = byokSelectLast();
  assert.equal(r.ok, false);
  assert.match(r.reason, /no model/i, 'the reason is about there being nothing, not a bare refusal');
  assert.equal(byokSnapshot().selected, null, 'and no key was invented to answer with');

  saveKey();
  assert.equal(byokSelectLast().ok, false, 'a key with no model ever chosen on it is still nothing to go back to');
});

test('it re-checks that the model still resolves, because storage is not the only tab', () => {
  saveKey();
  byokSelectModel(byokIdFor('pollinations', MODEL));
  byokSelectModel('');

  // A key edited or removed elsewhere between the two presses. The stored id is a
  // string; trusting it would save a selection that fails on the next message, which
  // is exactly what `byokSelectModel` refuses to do when it is called directly.
  byokRemoveEntry('pollinations');
  const r = byokSelectLast();
  assert.equal(r.ok, false, 'a pointer at a key that is gone is not a way back');
  assert.equal(byokSnapshot().selected, null);
});

test('deleting a provider deletes the pointer at it, so no button offers a dead end', () => {
  saveKey();
  const id = byokIdFor('pollinations', MODEL);
  byokSelectModel(id);
  byokSelectModel('');
  assert.equal(loadByok().lastSelected, id);

  byokRemoveEntry('pollinations');
  assert.equal(loadByok().lastSelected, '', 'the pointer went with the key it pointed at');
  assert.equal(byokSnapshot().lastSelectedLabel, '', 'so the snapshot offers nothing to go back to');

  // And the other provider's pointer is not collateral.
  saveKey();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('pollinations', MODEL));
  byokSelectModel('');
  byokRemoveEntry('openai');
  assert.equal(loadByok().lastSelected, id, 'removing a different provider leaves this one alone');
});

/* --------------------------------- the stored shape --------------------------------- */

test('the pointer is carried by the parser, because a field it drops cannot be saved', () => {
  // `saveByok` re-parses what it is given. A field added at the call sites and not in
  // the parser disappears on the write that was supposed to record it, silently, at the
  // exact moment it matters.
  assert.equal(emptyByokConfig().lastSelected, '', 'the empty config has the field');
  const id = byokIdFor('pollinations', MODEL);
  const parsed = parseByokConfig(JSON.stringify({ version: 1, entries: [], selectedModel: '', lastSelected: id }));
  assert.equal(parsed.lastSelected, id, 'read back from text');
  assert.deepEqual(emptyByokConfig(), { version: 1, entries: [], selectedModel: '', lastSelected: '' },
    'and the shape is the whole shape');

  // Tolerant on read, like every other field here: a hand-edited file, an older
  // version, or a browser handing back junk must produce "nothing to go back to"
  // rather than a broken settings panel.
  for (const junk of ['', 'not json', '{"lastSelected": 42}', '{"lastSelected": {}}', '{"lastSelected": "openai"}']) {
    assert.equal(parseByokConfig(junk).lastSelected, '', `${JSON.stringify(junk)} reads as no pointer`);
  }
  // Both pointers are validated the same way, and the same way is deliberately shallow:
  // the parser checks the shape of an id and nothing else, because whether a model can
  // still be reached is a question about the entries, asked by `resolveByokSelection` at
  // the moment it matters. A parser that also resolved would drop a pointer whenever a
  // key was momentarily disabled, and the switch back would have nothing to switch to.
  assert.equal(parseByokConfig('{"lastSelected": "byok:openai:x"}').lastSelected, 'byok:openai:x',
    'a well-shaped id is kept whether or not it can still be resolved');
  assert.equal(parseByokConfig('{"lastSelected": "openai:x"}').lastSelected, '',
    'and one that is not a byok id at all is not');
});

test('`withoutEntry` clears both pointers, and only the one that belonged', () => {
  const cfg = {
    ...emptyByokConfig(),
    entries: [],
    selectedModel: byokIdFor('openai', 'a'),
    lastSelected: byokIdFor('pollinations', MODEL)
  };
  assert.equal(withoutEntry(cfg, 'openai').selectedModel, '', 'the live selection of the removed provider goes');
  assert.equal(withoutEntry(cfg, 'openai').lastSelected, cfg.lastSelected, 'and another provider’s pointer stays');
  assert.equal(withoutEntry(cfg, 'pollinations').lastSelected, '', 'the removed one goes');
  assert.equal(withoutEntry(cfg, 'groq').selectedModel, cfg.selectedModel, 'removing a provider with nothing here changes nothing');
});

/* ----------------------------------- the snapshot ----------------------------------- */

test('the snapshot says what could be gone back to, and only while it is not answering', () => {
  saveKey();
  const id = byokIdFor('pollinations', MODEL);

  byokSelectModel(id);
  let snap = byokSnapshot();
  assert.equal(snap.selectedModel, id);
  assert.equal(snap.lastSelected, id, 'the pointer is reported either way, because it is a fact about storage');
  assert.equal(snap.lastSelectedLabel, '', 'but the label is offered only when there is a switch to make');

  byokSelectModel('');
  snap = byokSnapshot();
  assert.equal(snap.selected, null);
  assert.match(snap.lastSelectedLabel, new RegExp(MODEL.replace(/[/.]/g, '\\$&')),
    'and while the kitchen is on its own models, the label names what would answer again');

  reset();
  snap = byokSnapshot();
  assert.equal(snap.lastSelected, '', 'nothing stored, nothing offered');
  assert.equal(snap.lastSelectedLabel, '');
});

/* ------------------------------------ the buttons ------------------------------------ */

test('both halves of the switch are in the model list, where the confusion is', () => {
  // Not only in the BYOK panel. A visitor who has handed the kitchen back is looking at
  // a list of models on this device, and the way to undo that belongs in front of them
  // rather than in another section they have no reason to reopen.
  assert.match(appSrc, /id="settings-use-device-models"[^>]*>Answer on this device instead<\/button>/,
    'the way off the key, beside the disclosure button');
  assert.match(appSrc, /id="settings-use-key-again"[^>]*>Answer with <strong>\$\{esc\(keyReturnable\)\}<\/strong> again<\/button>/,
    'and the way back on, naming the model that would answer');
  assert.match(appSrc, /const keyReturnable = byokSnapshot\(\)\.lastSelectedLabel;/, 'read from the snapshot');
  assert.match(appSrc, /byokSelectModel\(''\);\n\s*playPop\(520\);\n\s*renderSettingsModal\(\);/, 'one press hands the kitchen back');
  assert.match(appSrc, /const result = byokSelectLast\(\);\n(?:[^\n]*\n){0,4}?\s*if \(!result\.ok\) \{ alert\(result\.reason\); playPop\(300\); return; \}/,
    'and one press takes it back, refusing aloud if there is nothing to go back to');

  // Drawn only when the switch is real. A permanent "answer with your key again" under a
  // list of models is a button that does nothing for most visitors, and a note that is
  // always there is read once and then never again.
  assert.match(appSrc, /const returnBox = !keyAnswering && keyReturnable\n/, 'only when a key is saved and not answering');
  // The shop sits between the pills and the paste box, and this pin names all three so
  // that a fourth thing inserted into the other branch alone would still be caught: the
  // claim is that the way back on is drawn where the models are, and not anywhere else.
  assert.match(appSrc, /: `\$\{returnBox\}\$\{nothingHere\}\$\{pills\}\$\{shopBox\}\$\{pasteBox\}`;/, 'and only in the branch that draws the models');
});

test('the panel’s own off button is unchanged, so both read one call', () => {
  assert.match(appSrc, /host\.querySelector\('\[data-byok-off\]'\)\?\.addEventListener\('click', \(\) => \{\n\s*byokSelectModel\(''\);/,
    'the button in the BYOK panel still does the same thing it always did');
  assert.equal(appSrc.match(/byokSelectModel\(''\);/g).length, 2, 'and there are exactly two ways to hand the kitchen back, both calling it');
});

test('the new field is a pointer, and not a second place a secret could live', () => {
  // A key in localStorage in plain text is this kitchen's documented design and not a
  // leak: there is no server here to hold one, and the UI says so. The invariant that
  // does hold is that a key never reaches a log, a screen or an export — and a new field
  // in the same config is a new chance to break it, so the field is checked to be what
  // it claims to be rather than assumed to.
  saveKey();
  byokSelectModel(byokIdFor('pollinations', MODEL));
  const parsed = JSON.parse(window.localStorage.getItem(BYOK_LS_KEY));
  assert.equal(typeof parsed.lastSelected, 'string');
  assert.match(parsed.lastSelected, /^byok:pollinations:/, 'a model id, not a secret');
  assert.ok(!parsed.lastSelected.includes(KEY), 'and it holds none of the key it points at');
  assert.equal(parsed.entries[0].apiKey, KEY, 'the key is in the entry, where it has always been');
  const snap = JSON.stringify(byokSnapshot());
  assert.ok(!snap.includes(KEY), 'and the snapshot still hands no caller the plain key');
});
