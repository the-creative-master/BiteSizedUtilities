/**
 * An agent's turn goes to a model that can hold a persona — and the screen says so.
 *
 * A persona is up to 1200 characters of somebody's instructions, on top of the kitchen's
 * own identity and house rules. The models this device can carry are small: the lightest
 * on the menu is 320 MB, and the heaviest is 2.4 GB. Keeping a name, a manner and a list
 * of rules straight at once is among the first things a model that size stops doing, and
 * what comes back is a reply that ignores the persona it was just handed — which reads to
 * the person who wrote it as the feature not working, because from where they sit it is.
 *
 * So an agent's turn asks the key that was last answering, when there is one. The rule is
 * deliberately narrow, and every narrowing is a reason not to send anything anywhere:
 * there has to be an agent with instructions (Sir Waffle is on every turn, so he does not
 * count), the preference has to be on, no key can already be answering (then there is
 * nothing to decide), and a model on a key has to have been chosen before and still
 * resolve. With no key saved, or one saved and never used, an agent runs on this device
 * exactly as it did before this file existed.
 *
 * It is a switch, because where a prompt goes is not this kitchen's decision to make. The
 * switch is in the agent editor rather than in Settings, next to the box the instructions
 * are written into, because that is where the question occurs to somebody.
 *
 * The other half of the file is the label. A turn routed somewhere by a rule the visitor
 * did not just press is a turn that has to announce itself, and `answeringLabel` had to
 * learn about the route or the bubble would have been attributed to a model on this device
 * while a provider answered — the same mistake, one layer down, that the item this file
 * sits beside was written to fix.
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

const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const byokMod = await import('../waffle-byok.js');
// Three imports rather than one merged object: `waffle-ai.js` re-exports most of
// `waffle-byok.js`, so spreading the modules over each other would leave the name under
// test belonging to whichever import came last.
const {
  byokSaveEntry, byokRemoveEntry, byokSelectModel, byokIdFor, byokSnapshot, byokSelectLast
} = await import('../waffle-ai.js');
const { getAgentsUseKey, setAgentsUseKey } = await import('../waffle-browser-ai.js');
const { BYOK_PROVIDERS, byokProvider, checkBaseUrl } = byokMod;

const KEY = 'sk-agents-go-somewhere-bigger-0123456789';
const MODEL = 'openai/gpt-6-luna';
const reset = () => window.localStorage.removeItem('waffle-ai-byok-v1');

/* ------------------------------ lifting the routing rule ------------------------------ */

/**
 * Lifted and run, with all four of its dependencies injected, because the interesting
 * part of this rule is the four conditions under which it decides *not* to route
 * anywhere — and each of those is a state, not a string in a file.
 *
 * The brace walk starts after the parameter list, because `agent = promptAgent()` has no
 * braces but `{ hasImages = false }` two functions down does.
 */
const routeRig = (() => {
  const at = aiSrc.indexOf('\nfunction agentRouteId(');
  assert.ok(at > -1, 'agentRouteId is still a top-level function');
  let i = aiSrc.indexOf('(', at);
  let depth = 0;
  do { if (aiSrc[i] === '(') depth += 1; else if (aiSrc[i] === ')') depth -= 1; i += 1; } while (depth > 0);
  const open = aiSrc.indexOf('{', i);
  depth = 0;
  let end = open;
  for (let j = open; j < aiSrc.length; j += 1) {
    if (aiSrc[j] === '{') depth += 1;
    else if (aiSrc[j] === '}') { depth -= 1; if (depth === 0) { end = j + 1; break; } }
  }
  const body = aiSrc.slice(at + 1, end);
  assert.ok(body.includes('getAgentsUseKey()') && body.includes('lastSelected'), 'this really lifted the routing rule');

  const labelAt = aiSrc.indexOf('\nfunction answeringLabel(');
  assert.ok(labelAt > at, 'and the label sits below it');
  let k = aiSrc.indexOf('(', labelAt);
  depth = 0;
  do { if (aiSrc[k] === '(') depth += 1; else if (aiSrc[k] === ')') depth -= 1; k += 1; } while (depth > 0);
  const open2 = aiSrc.indexOf('{', k);
  depth = 0;
  let end2 = open2;
  for (let j = open2; j < aiSrc.length; j += 1) {
    if (aiSrc[j] === '{') depth += 1;
    else if (aiSrc[j] === '}') { depth -= 1; if (depth === 0) { end2 = j + 1; break; } }
  }
  const labelBody = aiSrc.slice(labelAt + 1, end2);
  assert.ok(labelBody.includes('preferKey'), 'which is the one that has to agree with it');

  const fn = new Function('promptAgent', 'getAgentsUseKey', 'loadByok', 'resolveByokSelection', 'activeTextCfg',
    `${body}\n${labelBody}\nreturn { agentRouteId, answeringLabel };`);
  let agent = null;
  let useKey = true;
  return {
    setAgent: a => { agent = a; },
    setUseKey: v => { useKey = v; },
    localLabel: 'Qwen 2.5 0.5B',
    ...fn(() => agent, () => useKey, byokMod.loadByok, byokMod.resolveByokSelection,
      () => ({ label: 'Qwen 2.5 0.5B' }))
  };
})();

const AGENT = { id: 'a1', name: 'Patient teacher', instructions: 'Explain things simply.', builtIn: false };
const SIR_WAFFLE = { id: 'built-in', name: 'Sir Waffle', builtIn: true };

function savedKey() {
  reset();
  byokSaveEntry({ providerId: 'pollinations', baseUrl: 'https://gen.pollinations.ai/v1', apiKey: KEY });
  byokSelectModel(byokIdFor('pollinations', MODEL));
}

/* --------------------------------- the four conditions --------------------------------- */

test('an agent with instructions routes to the model that was answering on the key', () => {
  savedKey();
  byokSelectModel('');                       // the kitchen has been handed back
  routeRig.setAgent(AGENT);
  routeRig.setUseKey(true);
  const id = routeRig.agentRouteId();
  assert.equal(id, byokIdFor('pollinations', MODEL), 'the model somebody chose, and no other');
  assert.equal(byokSelectLast().ok, true, 'which is the same model the switch back would use');
});

test('and it does not route when any one of the four conditions fails', () => {
  savedKey();
  byokSelectModel('');
  const id = byokIdFor('pollinations', MODEL);

  routeRig.setAgent(null);
  routeRig.setUseKey(true);
  assert.equal(routeRig.agentRouteId(), '', 'no agent at all — an ordinary turn is an ordinary turn');

  routeRig.setAgent(AGENT);
  routeRig.setUseKey(false);
  assert.equal(routeRig.agentRouteId(), '', 'and the switch is a switch: off means agents run here');

  routeRig.setUseKey(true);
  byokSelectModel(id);
  assert.equal(routeRig.agentRouteId(), '', 'a key already answering has nothing to promote');

  byokSelectModel('');
  byokRemoveEntry('pollinations');
  assert.equal(routeRig.agentRouteId(), '', 'a key that is gone cannot be routed to');

  reset();
  byokSaveEntry({ providerId: 'pollinations', baseUrl: 'https://gen.pollinations.ai/v1', apiKey: KEY });
  assert.equal(routeRig.agentRouteId(), '', 'and a key that was saved but never used has no model to send to');
});

test('which agents count is decided once, in promptAgent, and the route is fed that answer', () => {
  // Sir Waffle is on every turn, so he cannot be a reason for any turn to leave this
  // device — and an agent with no instructions has nothing a bigger model would do
  // better with. That filter is `promptAgent()`, and it is asserted there rather than
  // duplicated inside the routing rule: two copies of one rule is how the two come to
  // disagree, and a routing rule that re-decides it would be the second copy.
  assert.match(aiSrc, /function promptAgent\(\) \{[\s\S]{0,420}?return agent && !agent\.builtIn && agentHasPrompt\(agent\) \? agent : null;/,
    'not built in, and with something to say');
  assert.match(aiSrc, /const speakingAs = promptAgent\(\);\n\s*(?:\/\/[^\n]*\n\s*)*const agentKey = agentRouteId\(speakingAs\);/,
    'and the route is given exactly that answer, so the two cannot disagree about who is speaking');
  assert.equal((aiSrc.match(/agentRouteId\(/g) || []).length, 2, 'the definition and one call site');
});

test('it never picks a provider or a model of its own', () => {
  // The rule returns a stored id or nothing. It does not fall back to "the first usable
  // entry", because a first usable entry is a model nobody chose, and sending a
  // conversation to a provider the visitor never named is the one thing this must not do.
  reset();
  byokSaveEntry({ providerId: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: KEY });
  byokSaveEntry({ providerId: 'pollinations', baseUrl: 'https://gen.pollinations.ai/v1', apiKey: KEY });
  routeRig.setAgent(AGENT);
  routeRig.setUseKey(true);
  assert.equal(routeRig.agentRouteId(), '', 'two keys and no choice made: nothing to route to');
  assert.match(aiSrc, /return last && resolveByokSelection\(config, last\) \? last : '';/,
    'the stored id is re-checked rather than trusted, and nothing else is returned');
});

/* ---------------------------------- the label agrees ---------------------------------- */

test('the bubble is attributed to the model the route picked, not to the one on this device', () => {
  savedKey();
  byokSelectModel('');
  const id = byokIdFor('pollinations', MODEL);
  routeRig.setAgent(AGENT);
  const route = routeRig.agentRouteId();

  assert.equal(routeRig.answeringLabel(false, route), snapshotLabel(id),
    'the routed key is what the reply is authored as');
  assert.notEqual(routeRig.answeringLabel(false, route), routeRig.localLabel, 'and not the model on this device');
  assert.equal(routeRig.answeringLabel(false, ''), routeRig.localLabel, 'with no route, the device model, as before');
  assert.equal(routeRig.answeringLabel(true, route), snapshotLabel(id),
    'an image turn names the routed key too, because the photo travels with the request now');
  assert.notEqual(routeRig.answeringLabel(true, route), routeRig.localLabel,
    'and not the model on this device, which did not answer it');
});

/** The label the same id gets when it *is* the selection, taken from the snapshot. */
function snapshotLabel(id) {
  byokSelectModel(id);
  const label = byokSnapshot().selected.label;
  byokSelectModel('');
  return label;
}

/* ----------------------------------- the chain, by shape ----------------------------------- */

test('the routed key joins the chain the same way a chosen one does, and says it was routed', () => {
  assert.match(aiSrc, /const selectedKey = resolveByokSelection\(byokConfig\);\n\s*const byokSelection = selectedKey \|\| \(preferKey \? resolveByokSelection\(byokConfig, preferKey\) : null\);/,
    'a key that was chosen wins, and a routed one is only used when nothing was');
  assert.doesNotMatch(aiSrc, /hasImages \? null :/,
    'no turn is kept off the key for carrying a photo');
  assert.match(aiSrc, /agentRouted: !selectedKey,/, 'and the attempt records which of the two it was');
  assert.match(aiSrc, /agentRouted: attempts\.some\(a => a\.agentRouted\) \? 'yes' : 'no',/,
    'written into the chain log, so "why did that leave my device" is answerable from a report');
  assert.match(aiSrc, /detail: step\.agentRouted\n\s*\? `Asking \$\{stepLabel\} — an agent is speaking, so this one goes to your key…`/,
    'and said on screen, because a request leaving the device on a rule nobody just pressed has to announce itself');
  assert.match(aiSrc, /preferKey: agentKey,/, 'handed to the chain from the same call that fed the labels');
  assert.match(aiSrc, /onRuntime, preferKey = '' \}\) \{/, 'as an optional parameter, so every other caller is unaffected');
});

/* --------------------------------------- the switch --------------------------------------- */

test('the switch is where the instructions are written, and it re-renders rather than relabels', () => {
  assert.match(aiSrc, /id="waffle-ai-agent-route"/, 'there is a button in the agent editor');
  assert.match(aiSrc, /<span class="gfield-label">Who answers them\?<\/span>/, 'under a question, not a setting name');
  assert.match(aiSrc, /const agentsUseKey = getAgentsUseKey\(\);\n  const routeFine = agentsUseKey/,
    'the button and its explanation are built from one answer');
  assert.match(aiSrc, /setAgentsUseKey\(!getAgentsUseKey\(\)\);\n\s*playPop\?\.\(620\);\n\s*renderAgentEditor\(\);/,
    'and pressing it re-renders, because the explanation is a different sentence in each state');
  assert.match(aiSrc, /One setting for every agent\./, 'which the copy says, so it is not read as per-agent');
  assert.match(aiSrc, /never one picked for you/, 'and so does the part that matters most about it');
});

test('on is the default, and off is stored rather than inferred', () => {
  reset();
  window.localStorage.removeItem('bite-ai-agents-use-key');
  assert.equal(getAgentsUseKey(), true, 'every visitor starts with agents routed to a key they have already used');
  setAgentsUseKey(false);
  assert.equal(getAgentsUseKey(), false);
  assert.equal(window.localStorage.getItem('bite-ai-agents-use-key'), 'false', 'stored as the string the reader expects');
  setAgentsUseKey(true);
  assert.equal(window.localStorage.getItem('bite-ai-agents-use-key'), 'true');
});

/* ------------------------------------ the provider row ------------------------------------ */

test('Pollinations is a preset, written from its own documentation', () => {
  const preset = byokProvider('pollinations');
  assert.ok(preset, 'it is in the picker');
  assert.equal(preset.baseUrl, 'https://gen.pollinations.ai/v1', 'the base the current API docs publish');
  assert.ok(checkBaseUrl(preset.baseUrl).ok, 'which this kitchen would accept');
  assert.equal(preset.wire, 'openai', 'it speaks the shape the rest of the industry agreed on');
  assert.match(preset.home, /^https:\/\/enter\.pollinations\.ai/, 'and it links to where its keys come from');
  assert.ok(preset.note.length > 40, 'with a reason it is a row of its own');
  assert.ok(!preset.local && !preset.custom, 'a remote preset, so https is enforced on it');

  // The host moved. The text endpoint this would once have pointed at is not in the
  // current document at all, and a preset is the one place a stale URL is trusted
  // without question — so the note says where the facts came from.
  assert.match(preset.note, /MIT-licensed/, 'the licence of the platform, checked against its repository');
  assert.ok(!/text\.pollinations\.ai/.test(JSON.stringify(BYOK_PROVIDERS)), 'and no mention of the retired host anywhere in the table');

  const ids = BYOK_PROVIDERS.map(p => p.id);
  assert.equal(ids.length, 36, 'thirty-six providers now — 1.4.10 added sixteen more below the ones already here');
  assert.ok(ids.indexOf('pollinations') > ids.indexOf('zai-anthropic'), 'below the providers that were already here');
  assert.ok(ids.indexOf('pollinations') < ids.indexOf('ollama'), 'and above the servers on this device');
  assert.equal(ids.at(-1), 'custom', 'with the typed-in endpoint still last');
});

test('its model ids carry the provider, and this kitchen hardcodes none of them', () => {
  // The rule this table already keeps: a preset could carry a model list and it would be
  // wrong within a month, and a wrong name in a picker produces a 404 that reads as "your
  // key is broken". So the list is fetched, and a name is typed or picked — including a
  // name with a slash in it, which is what this provider serves.
  const preset = byokProvider('pollinations');
  assert.equal(preset.models, undefined, 'no model names in the preset');
  const id = byokIdFor('pollinations', MODEL);
  assert.equal(id, `byok:pollinations:${MODEL}`);
  assert.deepEqual(byokMod.parseByokModelId(id), { providerId: 'pollinations', model: MODEL, id },
    'and a slash in the model survives the split, because it splits on colons');
  assert.ok(id.length <= 120, 'inside the cap a typed model is trimmed to');
});
