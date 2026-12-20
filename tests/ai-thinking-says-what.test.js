/**
 * The wait says what it is waiting for, and it names whatever is answering.
 *
 * Two complaints that turned out to be the same shape of mistake.
 *
 * The first was a joke doing a status line's job. Every silence in a reply — 882 MB of
 * weights on a slow connection, a request to somebody's provider over the network, a
 * quant starting from on-device cache, the third attempt in a chain after two died —
 * said "Warming up the waffle iron…". One sentence for four different waits means a
 * visitor cannot tell whether to keep waiting or give up, and the kitchens already know
 * the difference: the fallback chain reports a specific sentence for every step it
 * takes, and that sentence was being thrown away at the bubble and shown only on the
 * badge above the feed.
 *
 * The second was a name in the wrong tense. `byok-hides-local-models.test.js` fixed
 * the badge so that a saved key hides every local model on the Settings page, and the
 * badge's own key branch says whose key is answering. But two other places named the
 * on-device model while a key was answering: the bubble's author line, which was set
 * once when the message was created and only overwritten when `onRuntime` reported at
 * the end of a successful turn, and the badge's bare-loading fallback. The author line
 * was the worse one, because it is permanent: stop a turn mid-answer and the reply is
 * left attributed to a model that was never asked.
 *
 * Both now read one function, `answeringLabel()`, for the reason the Settings page
 * does: one answer read in six places is fixable, and six guesses are not.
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
globalThis.fetch = () => Promise.resolve({ ok: false, status: 501, json: async () => ({}), headers: new Map() });

const src = fs.readFileSync('waffle-ai.js', 'utf8');
const { byokSaveEntry, byokSelectModel, byokIdFor, byokSnapshot } = await import('../waffle-ai.js');
const { TEXT_MODELS } = await import('../waffle-browser-ai.js');

/* --------------------------- lifting the two helpers --------------------------- */

/**
 * Lifted and run rather than pinned as text, for the reason the pre-cache panel test
 * gives: a template literal that names something out of scope parses cleanly and throws
 * the first time it runs, and an assertion against the source cannot tell.
 *
 * `braceEnd` walks the parameter list before counting braces, because `{ hasImages = false }`
 * opens a brace that is not the body — the same mistake `liftFunction` once made.
 */
function liftFn(name) {
  const at = src.indexOf(`\nfunction ${name}(`);
  assert.ok(at > -1, `${name} is still a top-level function in waffle-ai.js`);
  let i = src.indexOf('(', at);
  let depth = 0;
  do {
    if (src[i] === '(') depth += 1;
    else if (src[i] === ')') depth -= 1;
    i += 1;
  } while (depth > 0);
  const open = src.indexOf('{', i);
  assert.ok(src.slice(i, open).trim() === '', `${name} has no code between its signature and its body`);
  depth = 0;
  let end = open;
  for (let j = open; j < src.length; j += 1) {
    if (src[j] === '{') depth += 1;
    else if (src[j] === '}') { depth -= 1; if (depth === 0) { end = j + 1; break; } }
  }
  return src.slice(at + 1, end);
}

const byokMod = await import('../waffle-byok.js');

/**
 * One rig, four answers. The key is real: it goes through `byokSaveEntry` and
 * `byokSelectModel` so `resolveByokSelection` is the shipped one reading the shipped
 * storage, rather than a stub I chose the shape of. `activeTextCfg` is the one injected
 * dependency, because the model actually selected in this jsdom is whichever one the
 * module defaulted to and the assertion needs to know which label would be wrong.
 */
const localCfg = TEXT_MODELS.find(m => /Qwen/.test(m.label)) || TEXT_MODELS[0];
const rig = (() => {
  const fn = new Function(
    'resolveByokSelection', 'loadByok', 'activeTextCfg', 'esc',
    `let liveThinking = '';
${liftFn('answeringLabel')}
${liftFn('thinkingHtml')}
return { answeringLabel, thinkingHtml, setThinking: v => { liveThinking = v; } };`
  );
  return {
    ...fn(byokMod.resolveByokSelection, byokMod.loadByok, () => localCfg,
      s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))),
    localCfg
  };
})();

const KEY = 'sk-thinking-says-what-0123456789abcdef';

test('a saved key is what the reply is attributed to, before it has said anything', () => {
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  assert.equal(byokSelectModel(byokIdFor('openai', 'gpt-6-luna')).ok, true);
  const snap = byokSnapshot();
  assert.ok(snap.selected, 'the key really is selected, or the rest of this file proves nothing');

  const said = rig.answeringLabel();
  assert.equal(said, snap.selected.label, `the bubble is authored as the key (${said})`);
  assert.match(said, /gpt-6-luna/, 'and that label carries the model the key was pointed at');
  for (const m of TEXT_MODELS) {
    assert.ok(!said.includes(m.label), `no on-device model is named in it — not ${m.label}`);
  }
});

test('an image turn still names the model on this device, because a key is text', () => {
  // Mirrors the condition the chain itself uses: `hasImages ? null : resolveByokSelection(...)`.
  // /imagine runs on this device whatever else is answering, so naming the key would
  // promise a provider a picture it is never shown.
  assert.equal(rig.answeringLabel(true), rig.localCfg.label, 'the image turn names the local model');
  assert.equal(rig.answeringLabel(false), byokSnapshot().selected.label, 'and a text turn still names the key');
  assert.equal(rig.answeringLabel(), byokSnapshot().selected.label, 'defaulting to a text turn');
});

test('with no key, it names the model in Settings, exactly as it did before', () => {
  byokSelectModel('');
  assert.equal(rig.answeringLabel(), rig.localCfg.label);
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('openai', 'gpt-6-luna'));
});

/* --------------------------- the wait says what it is --------------------------- */

test('an empty bubble carries the last thing the chain actually reported', () => {
  byokSelectModel('');
  const lines = [
    'Downloading Qwen 2.5 1.5B: 43%',
    'Asking OpenAI · gpt-6-luna · your key…',
    'Starting Q4_K_M from on-device cache (WebGPU)…',
    'WebGPU offload crashed — retrying on CPU WASM…',
    'The plain messages path is not there; trying the versioned one…'
  ];
  for (const line of lines) {
    rig.setThinking(line);
    const html = rig.thinkingHtml(true);
    assert.ok(html.includes(line), `the wait says "${line}"`);
    assert.match(html, /^<span class="waffle-thinking">/, 'in the same place the old joke was');
  }
});

test('a bubble that is not being streamed shows no status at all', () => {
  // A saved thread can hold an assistant message with no content. Showing it this
  // turn's progress would be showing it a lie about the past, and a thread reopened
  // next week would read as though 882 MB were still downloading.
  rig.setThinking('Downloading Qwen 2.5 1.5B: 43%');
  assert.equal(rig.thinkingHtml(false), '<span class="waffle-thinking">Thinking…</span>');
  rig.setThinking('');
  assert.equal(rig.thinkingHtml(true), '<span class="waffle-thinking">Thinking…</span>',
    'and with nothing reported yet the honest word is Thinking');
});

test('the reported line is escaped, because it is built out of other people’s strings', () => {
  // A provider label, a nickname, a filename and an error message all reach this span.
  // `esc` is already imported into the module, so this is about using it.
  rig.setThinking('<img src=x onerror=alert(1)> · your key');
  const html = rig.thinkingHtml(true);
  assert.ok(!html.includes('<img'), 'no tag from the status line survives');
  assert.ok(html.includes('&lt;img'), 'it is written as text');
});

/* --------------------------- the wiring, by shape --------------------------- */

test('both paints read the helper, and neither holds the joke any more', () => {
  assert.match(src, /thinkingHtml\(true\)\)/, 'the cheap per-frame paint');
  assert.match(src, /thinkingHtml\(streamingNow\)/, 'and the full rebuild, passing whether this bubble is the live one');
  assert.equal(src.match(/thinkingHtml\(/g).length, 3, 'called from exactly the two places that used to hold the string');
  const joke = src.match(/Warming up the waffle iron/g) || [];
  assert.equal(joke.length, 1, 'one mention left, in the JSDoc that says why it went');
  assert.ok(!/class="waffle-thinking">Warming up/.test(src), 'and none of them is in a bubble');
});

test('the status handler carries the detail into the bubble, not just onto the badge', () => {
  assert.match(src, /if \(payload\.detail\) \{\n\s*updateStatusBadge\(payload\.detail\);[\s\S]{0,400}?liveThinking = payload\.detail;/,
    'the same sentence the badge shows is the one the bubble shows');
  assert.match(src, /if \(!messages\[assistantIdx\]\.content\) scheduleFeedRender\(assistantIdx\);/,
    'repainted only while there is nothing to say yet — once tokens arrive, the token paint owns the bubble');
});

test('the fallback that names a model no longer names the wrong one', () => {
  // Reachable the moment any engine emits `{ state: 'loading' }` with no detail. Every
  // emit in the stack today carries one, which is why this went unnoticed: a fallback
  // for a case that does not happen is still a claim about what would be said.
  assert.match(src, /else if \(payload\.state === 'loading'\) updateStatusBadge\(`Loading \$\{answering\}…`\);/,
    'the bare-loading fallback names whatever is answering');
  assert.ok(!/updateStatusBadge\(`Loading \$\{tCfg\.label\}…`\)/.test(src), 'and not the on-device model');
});

test('the author line and the first wait are asked once, from one answer', () => {
  assert.match(src, /const answering = answeringLabel\(imageUrls\.length > 0, agentKey\);/, 'one call for the whole turn');
  // Counted, not just present. Asking twice is not a style preference: `loadByok()`
  // reads storage, and a key saved in another tab between the two calls would put the
  // author line and the first wait on different answers — the bubble attributed to one
  // provider and the status line describing another. Nothing observes that, so the
  // count is the assertion.
  const calls = src.match(/answeringLabel\(/g) || [];
  assert.equal(calls.length, 2, 'the definition and one call site, no more');
  // The agent's route is asked once too, and above everything that reads it. It is read
  // in three places — the author line, the first thinking line and the chain — and a
  // second call could disagree with the first for the same reason.
  assert.equal((src.match(/agentRouteId\(/g) || []).length, 2, 'the route is decided once and passed down');
  const askedAt = src.indexOf('const agentKey = agentRouteId(speakingAs);');
  const usedAt = src.indexOf('const answering = answeringLabel(');
  assert.ok(askedAt > -1 && usedAt > askedAt, 'and declared before its first use, which a `const` enforces at runtime');
  assert.match(src, /authorLabel: `\$\{assistantSignature\(\)\} · \$\{answering\}`/, 'the bubble is authored as it');
  // Written as the escape sequence the module holds, not the character: `…` appears in
  // this file as `\u2026` and a regex with the glyph in it matches nothing.
  assert.match(src, /liveThinking = `Asking \$\{answering\}\\u2026`;/, 'and the first thing it says is that it is being asked');
  assert.ok(!/authorLabel: `\$\{assistantSignature\(\)\} · \$\{tCfg\.label\}`/.test(src),
    'the on-device model is not written into the reply');
});

test('the turn’s progress is not written into the saved thread', () => {
  // `liveThinking` is module state, deliberately. A thread is persisted, and a field
  // that only means something for the length of one turn has no business being saved
  // with it: reopening the thread would show last week's download percentage.
  assert.match(src, /^let liveThinking = '';$/m, 'held once, at module scope');
  assert.ok(!/liveThinking:/m.test(src) && !/\.liveThinking/m.test(src), 'never a property of anything');
  assert.match(src, /\} finally \{\n\s*isGenerating = false;\n\s*activeAbort = null;\n\s*liveThinking = '';/,
    'and cleared in the same finally that ends the turn, so it cannot be read afterwards');
});
