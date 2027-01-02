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

/**
 * Lifts a module-scope constant by name, so the rig runs against the shipped number
 * rather than a copy of it. A ceiling restated in a test is a ceiling that can be
 * changed in the code without the test noticing, which is the one failure a lifter
 * exists to prevent.
 */
function liftConst(name) {
  const m = src.match(new RegExp(`^const ${name} = ([^;]+);`, 'm'));
  assert.ok(m, `${name} is still a top-level const in waffle-ai.js`);
  return `const ${name} = ${m[1]};`;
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
let liveSteps = [];
${liftConst('LIVE_STEPS_MAX')}
${liftFn('answeringLabel')}
${liftFn('stepsHtml')}
${liftFn('thinkingHtml')}
${liftFn('recordStep')}
return {
  answeringLabel, thinkingHtml, stepsHtml, recordStep,
  setThinking: v => { liveThinking = v; },
  setSteps: v => { liveSteps = v; },
  steps: () => liveSteps.map(x => ({ ...x }))
};`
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

test('an image turn names the key as well, because the photo travels with the request', () => {
  // It used to name the model on this device, mirroring a chain that kept a key off an
  // image turn entirely on the reasoning that a key is text and would be promised a
  // picture it was never shown. The request carries the picture now — `byokImageParts`
  // puts it on the wire in whichever of the two shapes the provider wants — so a label
  // that still named the local model would sit above an answer the provider wrote.
  assert.equal(rig.answeringLabel(true), byokSnapshot().selected.label, 'the image turn names the key');
  assert.notEqual(rig.answeringLabel(true), rig.localCfg.label, 'and not the model on this device');
  assert.equal(rig.answeringLabel(false), byokSnapshot().selected.label, 'as a text turn does');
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

test('the badge gets the newest sentence and the bubble gets the whole list, and they are not the same claim', () => {
  // This assertion used to demand the opposite: that the bubble showed exactly what the
  // badge showed, on the reasoning that they were one claim in two places. They are not.
  // The badge has room for a sentence and answers "what is happening now"; the bubble has
  // room for the working and answers "what has this turn done, and which part is slow".
  // A second copy of a one-line status is a wasted surface, and the thing a visitor
  // actually cannot tell from one line — a long download versus a stalled engine — needs
  // the list.
  assert.match(src, /updateStatusBadge\(payload\.detail\);\n\s*liveThinking = payload\.detail;\n\s*recordStep\(payload\.state, payload\.detail\);/,
    'the badge is told the newest detail, and the list is told the phase it belongs to');
  assert.match(src, /function recordStep\(state, detail\) \{/, 'as a function of its own, so the rule for what a step is can be asked about');
  assert.match(src, /if \(last && last\.state === state && !last\.done\) \{\n\s*last\.detail = text;\n\s*return;\n\s*\}/,
    'a second report of the same phase replaces the line instead of adding one — a download reports once per percentage point');
  assert.match(src, /if \(!messages\[assistantIdx\]\.content\) scheduleFeedRender\(assistantIdx\);/,
    'repainted only while there is nothing to say yet — once tokens arrive, the token paint owns the bubble');
});

test('the bubble lists the phases, and the badge never has to', () => {
  rig.setThinking('Asking Qwen 2.5 0.5B\u2026');
  rig.setSteps([]);
  assert.equal(rig.thinkingHtml(true), '<span class="waffle-thinking">Asking Qwen 2.5 0.5B\u2026</span>',
    'with no steps yet it is only the headline, exactly as it was');
  assert.equal(rig.stepsHtml(true), '', 'and no empty list is drawn around nothing');

  rig.recordStep('resolving', 'Choosing an engine that can run this model');
  rig.recordStep('downloading', 'Downloading Qwen 2.5 0.5B: 12%');
  const html = rig.thinkingHtml(true);
  assert.match(html, /^<span class="waffle-thinking">/, 'the headline is still first');
  assert.match(html, /<ol class="waffle-thinking-steps">.*<\/ol>$/, 'and the working follows it as a numbered list, because the order is the information');
  assert.equal((html.match(/<li class="waffle-thinking-step"/g) || []).length, 2, 'one line per phase');
  assert.match(html, /data-step="resolving"/, 'each labelled with the phase it came from');
  assert.match(html, /Choosing an engine that can run this model/, 'in its own words');

  // A download reports its progress once per percentage point. Appending would put a
  // hundred near-identical lines between the visitor and the answer.
  rig.recordStep('downloading', 'Downloading Qwen 2.5 0.5B: 13%');
  rig.recordStep('downloading', 'Downloading Qwen 2.5 0.5B: 87%');
  assert.equal(rig.steps().length, 2, 'a hundred percentages of one download are still one step');
  assert.match(rig.steps()[1].detail, /87%/, 'and the line shows the newest of them');

  // A different phase is a different thing happening, so it gets its own line even when
  // it follows the same engine.
  rig.recordStep('loading', 'Starting the runtime on this device');
  assert.equal(rig.steps().length, 3, 'a new phase is a new line');
});

test('the list has a ceiling, keeps the newest end, and stops claiming once the reply starts', () => {
  rig.setSteps([]);
  for (let i = 1; i <= 40; i += 1) rig.recordStep(`phase-${i}`, `step ${i}`);
  const steps = rig.steps();
  assert.equal(steps.length, 12, 'twelve at most, which is three engines failing and a fourth answering with room to spare');
  assert.equal(steps[steps.length - 1].detail, 'step 40', 'the newest survive, because they are the ones still relevant');
  assert.equal(steps[0].detail, 'step 29', 'and the oldest are what drops off');

  // The first token marks the wait over. Otherwise the last line reads as something
  // still in flight underneath a reply that has already started arriving.
  rig.setSteps([{ state: 'generating', detail: 'Writing the reply', done: false }]);
  const before = rig.thinkingHtml(true);
  assert.ok(!before.includes('\u2713'), 'a step in flight has no tick');
  rig.setSteps([{ state: 'generating', detail: 'Writing the reply', done: true }]);
  assert.match(rig.thinkingHtml(true), /\u2713 Writing the reply/, 'and a finished one does');

  // Nothing about a finished turn survives into the next one.
  assert.match(src, /liveThinking = '';\n\s*liveSteps = \[\];/, 'both are cleared in the same finally that stops the generation');
  assert.match(src, /liveSteps = \[\];\n\s*recordStep\('asking'/, 'and a new turn starts its list again with the one thing it already knows');
});

test('a step is escaped, because it is engine text printed into markup', () => {
  rig.setThinking('Asking\u2026');
  rig.setSteps([{ state: 'a"b', detail: '<img src=x onerror=alert(1)> & \'quoted\'', done: false }]);
  const html = rig.thinkingHtml(true);
  assert.ok(!html.includes('<img'), 'the detail cannot open a tag of its own');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/, 'it is printed as text');
  assert.ok(!html.includes('data-step="a"b"'), 'and neither can the phase, which goes into an attribute');
  assert.match(html, /data-step="a&quot;b"/, 'so it is escaped as an attribute value');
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

test('a step with nothing in it is not a step', () => {
  rig.setSteps([]);
  rig.recordStep('loading', '');
  rig.recordStep('loading', '   ');
  rig.recordStep('loading', null);
  rig.recordStep('loading', undefined);
  assert.deepEqual(rig.steps(), [],
    'an engine that reports an empty detail adds no line, because a blank row in a list of phases reads as a phase that was not named');
  rig.recordStep('loading', 'Starting the runtime');
  assert.equal(rig.steps().length, 1, 'and a real one still does');
});

test('a thread that is not live shows no working, whatever is left in the list', () => {
  // The whole reason the list is module state rather than a field on the message: a
  // thread is persisted, and steps are not. Rendering them for a bubble that is not the
  // live one would print last Tuesday's download percentage under a saved reply.
  rig.setThinking('Asking Qwen 2.5 0.5B\u2026');
  rig.setSteps([{ state: 'downloading', detail: 'Downloading Qwen 2.5 0.5B: 40%', done: false }]);
  assert.equal(rig.stepsHtml(false), '', 'not live, no list');
  assert.equal(rig.thinkingHtml(false), '<span class="waffle-thinking">Thinking\u2026</span>',
    'and a saved bubble reads exactly as it did before the list existed');
  assert.ok(!rig.thinkingHtml(false).includes('40%'), 'with no trace of the turn that produced it');
});

test('the reply starting is what marks the wait over, not the render noticing', () => {
  // Asserted against the source rather than the helper. Setting `done` by hand and
  // reading the tick back proves the tick renders; it says nothing about whether anything
  // ever sets it, and a mutation that deletes the marking passes a test written that way.
  assert.match(src, /onToken\(chunk, acc\) \{\n[\s\S]{0,700}?const last = liveSteps\[liveSteps\.length - 1\];\n\s*if \(last\) last\.done = true;/,
    'the first token closes the last step');
  assert.match(src, /if \(!messages\[assistantIdx\]\.content\) \{\n\s*const last = liveSteps/,
    'and only the first one: a step marked done on every token would be marked done before it finished');
});

test('the list is drawn by a rule that exists, and a failure is a different colour', () => {
  // A class invented in a template renders unstyled and no test notices, which is the
  // failure this is here for: the markup was right, the list was invisible as a list.
  const css = fs.readFileSync('style.css', 'utf8');
  assert.match(css, /^\.waffle-thinking-steps \{$/m, 'the list has a rule of its own');
  assert.match(css, /^\.waffle-thinking-step \{ padding: 1px 0; \}$/m,
    'and so does one row of it, on one line because one declaration does not need three');
  assert.match(css, /\.waffle-thinking-step:last-child \{ font-style: italic; \}/,
    'the step still being waited on is the only one that says so');
  assert.match(css, /\.waffle-thinking-step\[data-step="error"\]/,
    'a phase that failed is not the same colour as a phase that is merely slow — the attribute the template writes is the one the rule reads');
  assert.match(css, /border-left: 3px solid/, 'drawn as working under a headline, not as a second paragraph');
});

/**
 * The routing detail the test kitchen gets and the public one does not.
 *
 * Sliced out of `sendMessage` rather than lifted, because it is not a function: it is a
 * block inside the send path that reads four locals. What is asserted is therefore what
 * can be asserted about a block — that it is entirely inside the gate, that it records
 * the facts it claims to, and that the facts are explanations rather than labels.
 */
const routeBlock = (() => {
  const at = src.indexOf('  if (isBackupBuild()) {\n    recordStep(\'route\'');
  assert.ok(at > -1, 'the routing steps are still recorded inside an isBackupBuild() gate');
  let depth = 0;
  let end = -1;
  for (let i = src.indexOf('{', at); i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') { depth -= 1; if (depth === 0) { end = i + 1; break; } }
  }
  assert.ok(end > at, 'the gate closes');
  return src.slice(at, end);
})();

test('the routing detail is inside the gate, and all of it is', () => {
  // The failure this guards is the common one: a gate added around the first line and
  // the rest left outside it, so the public kitchen gets three of the four.
  assert.equal((routeBlock.match(/recordStep\('route'/g) || []).length, 5,
    'five routing steps, every one of them inside the gate — the fifth (1.5.5) names Agent Mode when it is on');
  const outside = src.slice(src.indexOf('const goesSomewhereElse ='), src.indexOf('  if (isBackupBuild()) {\n    recordStep(\'route\''));
  assert.ok(!/recordStep\('route'/.test(outside), 'and none of them recorded before it opens');
  assert.match(routeBlock, /^ {2}if \(isBackupBuild\(\)\) \{\n/, 'the gate is the first thing in the block');
});

test('the routing steps name the model, the engine and the reason, the prompt, and the agent', () => {
  assert.match(routeBlock, /Model \$\{tCfg\.id\} \\u00b7 \$\{tCfg\.kind\}/,
    'which model, and what kind of engine it is — the two things a wrong answer is usually blamed on');
  assert.match(routeBlock, /tCfg\.ggufMB \? ` \\u00b7 ~\$\{tCfg\.ggufMB\} MB` : ''/,
    'with the size when the table knows it, and nothing invented when it does not');

  // An engine choice with no reason is a label. All three reasons are named, because
  // "in this browser" is three different situations and only one of them is a choice.
  assert.match(routeBlock, /this model only has a browser engine/, 'the model has no other engine');
  assert.match(routeBlock, /no server was reachable/, 'the server was tried and was not there');
  assert.match(routeBlock, /the weights are not pre-cached on this host/, 'or the host does not carry them');
  assert.match(routeBlock, /the llama\.cpp server on this host, which builds its own persona/,
    'and the one case where it is not the browser says what that server does differently');

  assert.match(routeBlock, /The system prompt is built here, because this path has no persona of its own to inherit/,
    'the prompt decision is stated with its reason');
  assert.match(routeBlock, /left to the server, which is the one engine that has its own/,
    'and so is the other branch of it');

  assert.match(routeBlock, /Agent Mode \(early\) is on/,
    'the Agent Mode layer is named with its link state, because a turn carrying repo context and a proposed file plan reads differently in the log (1.5.5)');
  assert.match(routeBlock, /if \(speakingAs\) \{/, 'an agent is only mentioned when one is actually speaking');
  assert.match(routeBlock, /the switch is on, so this turn goes to your key/,
    'when it routes, it says that it routes and why');
  assert.match(routeBlock, /and it is being answered on this device/,
    'and when it does not, it says that too — silence there would read as the feature not working');
});

test('the routing steps are steps, not a second status line', () => {
  // They go through the same recordStep as everything else, so they inherit the same
  // rules: consecutive same-state reports replace rather than append, and the ceiling
  // applies. Five of them under one state is five lines because they are recorded once
  // each per turn, not a hundred times like a download percentage.
  assert.ok(!/liveSteps\.push/.test(routeBlock), 'the block does not reach past recordStep into the list itself');
  assert.ok(!/updateStatusBadge/.test(routeBlock),
    'and it does not touch the badge: the corner shows what is happening now, which is not a wiring fact');
  assert.equal((routeBlock.match(/liveThinking/g) || []).length, 0,
    'nor the headline, which stays the one sentence a glance can read');
});
