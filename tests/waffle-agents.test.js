/**
 * Agents: what one is, what it costs, and what happens when a browser will not
 * keep it.
 *
 * The prompt an agent adds is tested in tests/waffle-persona.test.js, beside the
 * identity it is added to. This file covers the other half — the domain module —
 * which is DOM-free on purpose so that every invariant here can be run rather than
 * read. Two of the three things that produce an agent are outside this code (a
 * form somebody filled in, a JSON file somebody handed over), and the field that
 * ends up inside a system prompt is one of them.
 *
 * IndexedDB gets a fake rather than being skipped, for the same reason the chat
 * store's does: it is the path that ships.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AGENT_DB_NAME, AGENT_DB_VERSION, AGENT_STORE_NAME, AGENT_LS_KEY,
  AGENT_EXPORT_KIND, AGENT_EXPORT_VERSION,
  MAX_AGENTS, AGENT_NAME_MAX, AGENT_INSTRUCTIONS_MAX, AGENT_AVATAR_PX, AGENT_AVATAR_BUDGET,
  AGENT_EMOJI_PRESETS, AGENT_COLOR_PRESETS,
  WAFFLE_AGENT, makeAgentId, sanitizeAvatar, sanitizeAgent,
  agentById, agentFace, agentHasPrompt,
  openAgentStore, createAgentStore, parseAgentExport, importAgents
} from '../waffle-agents.js';
import {
  CHAT_DB_NAME, CHAT_LS_KEY, MAX_THREADS,
  memoryBackend, localStorageBackend, indexedDbBackend
} from '../waffle-chat-store.js';

/** The same minimal IndexedDB the chat store tests use, and it can fail on demand. */
function fakeIndexedDb({ failOpen = false, failPut = null, failIf = null } = {}) {
  const rows = new Map();
  const req = (result, error) => {
    const r = { result, error, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    setTimeout(() => { if (error) r.onerror?.(); else r.onsuccess?.(); }, 0);
    return r;
  };
  const store = () => ({
    createIndex() {},
    getAll: () => req([...rows.values()]),
    get: id => req(rows.get(id) || null),
    put: a => {
      const why = failIf ? failIf(a) : failPut;
      if (why) return req(null, why instanceof Error ? why : new Error(String(why)));
      rows.set(a.id, a);
      return req(a.id);
    },
    delete: id => { rows.delete(id); return req(); },
    clear: () => { rows.clear(); return req(); }
  });
  const db = {
    objectStoreNames: { contains: () => Boolean(db._made) },
    createObjectStore() { db._made = true; return store(); },
    transaction: () => ({ objectStore: store }),
    close() {}
  };
  return {
    rows,
    open() {
      if (failOpen) {
        const r = req(null, new Error('opening is not allowed here'));
        r.onupgradeneeded = null;
        return r;
      }
      const r = req(db);
      setTimeout(() => r.onupgradeneeded?.(), 0);
      return r;
    }
  };
}

function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    get length() { return map.size; }
  };
}

/** A picture that is inside the budget, and one that is not. */
const png = (bytes = 200) => `data:image/png;base64,${'A'.repeat(bytes)}`;
const fatPng = () => `data:image/png;base64,${'A'.repeat(AGENT_AVATAR_BUDGET * 2)}`;

const draft = (over = {}) => ({ name: 'Professor Pips', emoji: '🦉', color: '#5b8bd0', instructions: 'Explain slowly.', ...over });

/* ------------------------------------------------------------------ *
 * Sir Waffle is not one of them
 * ------------------------------------------------------------------ */

test('the built-in owner is not an agent, and cannot be mistaken for one', () => {
  assert.equal(WAFFLE_AGENT.id, null, 'he has no id, so nothing can be saved that claims to be him');
  assert.equal(WAFFLE_AGENT.builtIn, true);
  assert.equal(WAFFLE_AGENT.name, 'Sir Waffle');
  assert.equal(WAFFLE_AGENT.photo, null);
  assert.equal(WAFFLE_AGENT.instructions, '');
  assert.ok(Object.isFrozen(WAFFLE_AGENT), 'and he cannot be edited by a caller who meant to edit a draft');

  // A conversation belongs to him by absence, which is what lets every chat saved
  // before agents existed read as his without being migrated.
  assert.equal(agentById([], null), WAFFLE_AGENT);
  assert.equal(agentById([], undefined), WAFFLE_AGENT);
  assert.equal(agentById([], ''), WAFFLE_AGENT);
  assert.equal(agentById([{ id: 'agent-abc' }], 'agent-gone'), WAFFLE_AGENT,
    'and so does one whose agent was deleted, in this tab or another');
  assert.equal(agentById(null, 'agent-abc'), WAFFLE_AGENT, 'even with no list at all');

  const found = { id: 'agent-abc', name: 'Owl' };
  assert.equal(agentById([found], 'agent-abc'), found, 'a live agent is found by id');

  // `sanitizeAgent` never emits `builtIn`. If it did, an imported file could
  // manufacture a second Sir Waffle that the rail would then treat as editable.
  assert.ok(!('builtIn' in sanitizeAgent({ name: 'Sir Waffle', builtIn: true })),
    'a saved agent is never the built-in one, whatever the input claimed');
  assert.equal(agentHasPrompt(WAFFLE_AGENT), true, 'he has a name, so he is not an empty agent');
});

/* ------------------------------------------------------------------ *
 * What survives of an agent
 * ------------------------------------------------------------------ */

test('every field is validated rather than trusted, because two of the three sources are outside this code', () => {
  const clean = sanitizeAgent(draft(), { now: 1_700_000_000_000 });
  assert.deepEqual(Object.keys(clean).sort(),
    ['color', 'createdAt', 'emoji', 'id', 'instructions', 'name', 'photo', 'updatedAt'],
    'exactly these fields, so a stray one cannot ride along into storage or into a prompt');

  assert.match(clean.id, /^agent-[a-z0-9-]{4,40}$/, 'an id it minted matches the shape it accepts');
  assert.equal(clean.name, 'Professor Pips');
  assert.equal(clean.createdAt, 1_700_000_000_000);
  assert.equal(clean.updatedAt, 1_700_000_000_000);

  // An id from outside is kept only if it already looks like one of ours, so a
  // hand-edited export cannot collide with a thread id or with nothing.
  assert.equal(sanitizeAgent(draft({ id: 'agent-kept-1' })).id, 'agent-kept-1');
  for (const bad of ['t-123', 'AGENT-XYZ', 'agent-', '', null, '<script>', 'agent-UPPER']) {
    const out = sanitizeAgent(draft({ id: bad }));
    assert.match(out.id, /^agent-[a-z0-9-]{4,40}$/, `${JSON.stringify(bad)} is replaced, not kept`);
    assert.notEqual(out.id, bad);
  }

  // Nothing at all is a valid input: making an agent is allowed to start empty.
  for (const nothing of [null, undefined, 0, 'a string', [], NaN]) {
    const out = sanitizeAgent(nothing, { now: 5 });
    assert.equal(out.name, 'New agent', `${JSON.stringify(nothing)} gets the fallback name`);
    assert.equal(out.emoji, AGENT_EMOJI_PRESETS[0]);
    assert.equal(out.color, AGENT_COLOR_PRESETS[0]);
    assert.equal(out.photo, null);
    assert.equal(out.instructions, '');
    assert.equal(out.createdAt, 5);
  }
  assert.equal(sanitizeAgent({}, { fallbackName: 'Study buddy' }).name, 'Study buddy',
    'and the caller chooses the fallback, because the strip and the importer want different ones');
});

test('a name and instructions are text, so they are capped and cleaned, not refused', () => {
  assert.equal(sanitizeAgent(draft({ name: 'x'.repeat(500) })).name.length, AGENT_NAME_MAX,
    'the name is capped rather than rejected — 28 characters is what a chip holds');
  assert.equal(sanitizeAgent(draft({ instructions: 'y'.repeat(5000) })).instructions.length, AGENT_INSTRUCTIONS_MAX,
    'and so are the instructions, here once rather than at every place that could forget');

  // The instructions go into a system prompt, so control characters and angle
  // brackets do not survive the trip.
  const messy = sanitizeAgent(draft({
    name: '  Prof\n\nPips\t\t',
    instructions: 'Be brief.\u0000<script>alert(1)</script>\n\n\nUse examples.'
  }));
  assert.equal(messy.name, 'Prof Pips', 'whitespace collapses and the ends are trimmed');
  assert.ok(!messy.instructions.includes('<'), 'no angle bracket reaches the prompt');
  assert.ok(!messy.instructions.includes('>'));
  assert.ok(!/\u0000/.test(messy.instructions), 'and no NUL either');
  assert.ok(!messy.instructions.includes('\n\n'), 'nor a blank line the model would read as a paragraph break it was told to make');
  assert.match(messy.instructions, /^Be brief\. .*Use examples\.$/, 'the words themselves are kept');

  // A name is text, so a name with letters in it is fine. The glyph is not.
  assert.equal(sanitizeAgent(draft({ name: 'Dr Owl' })).name, 'Dr Owl');
});

test('a face is a picture, so a word typed into it falls back to a preset', () => {
  // All sixteen presets have to survive their own cleaner, or the picker offers
  // faces the store then throws away.
  for (const glyph of AGENT_EMOJI_PRESETS) {
    assert.equal(sanitizeAgent(draft({ emoji: glyph })).emoji, glyph, `${glyph} round-trips`);
  }

  for (const word of ['x', 'OK', 'alert(1)', 'owl', '<script>x</script>', 'A'.repeat(40)]) {
    assert.equal(sanitizeAgent(draft({ emoji: word })).emoji, AGENT_EMOJI_PRESETS[0],
      `${JSON.stringify(word.slice(0, 20))} is not a face, so the preset is`);
  }
  for (const empty of ['', '   ', null, undefined, '\n\t']) {
    assert.equal(sanitizeAgent(draft({ emoji: empty })).emoji, AGENT_EMOJI_PRESETS[0],
      `${JSON.stringify(empty)} falls back too`);
  }

  // Multi-code-point faces are the reason this is not a `slice`. Cutting by UTF-16
  // units leaves a black flag and a run of stray tag characters where a flag was.
  for (const joined of ['🧑‍🍳', '🧑‍💻', '1️⃣', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '👨🏽‍🔬']) {
    assert.equal(sanitizeAgent(draft({ emoji: joined })).emoji, joined,
      `${joined} is kept whole`);
  }
  assert.equal(sanitizeAgent(draft({ emoji: '🦉🦊' })).emoji, '🦉', 'two faces in the field means the first one');
});

test('a colour is a hex value or it is a preset, because it goes straight into a style attribute', () => {
  assert.equal(sanitizeAgent(draft({ color: '#ABCDEF' })).color, '#abcdef', 'upper case is lowered');
  assert.equal(sanitizeAgent(draft({ color: '  #4f9d8e  ' })).color, '#4f9d8e', 'and spacing is trimmed');

  for (const bad of ['red', 'javascript:alert(1)', '#abc', '#abcdefg', 'rgb(1,2,3)',
    'url(#x)', '', null, undefined, '#12345;', 'expression(alert(1))']) {
    assert.equal(sanitizeAgent(draft({ color: bad })).color, AGENT_COLOR_PRESETS[0],
      `${JSON.stringify(bad)} is not a colour`);
  }
  for (const preset of AGENT_COLOR_PRESETS) {
    assert.match(preset, /^#[0-9a-f]{6}$/, `${preset} is already in the accepted form`);
    assert.equal(sanitizeAgent(draft({ color: preset })).color, preset);
  }
});

test('a picture is kept only if it is a small base64 image, and dropped rather than argued about', () => {
  assert.equal(sanitizeAvatar(png()), png(), 'a small PNG data URL is kept');
  for (const mime of ['png', 'jpeg', 'jpg', 'webp', 'gif']) {
    const url = `data:image/${mime};base64,QUJD`;
    assert.equal(sanitizeAvatar(url), url, mime);
  }

  // Dropping is the point: a bad picture is cosmetic, and the agent underneath it
  // is still worth saving. Nothing here throws.
  const refused = [
    ['an SVG, which can carry a script', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='],
    ['a remote URL, which would be fetched every render', 'https://example.test/face.png'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a file path', 'file:///etc/passwd'],
    ['a data URL that is not an image', 'data:text/html;base64,PHNjcmlwdD4='],
    ['an empty data URL', 'data:image/png;base64,'],
    ['something over the budget', fatPng()],
    ['not a string at all', { toString: () => png() }]
  ];
  for (const [why, value] of refused) {
    assert.equal(sanitizeAvatar(value), null, why);
    assert.equal(sanitizeAgent(draft({ photo: value })).photo, null, `and sanitizeAgent agrees: ${why}`);
  }
  assert.equal(sanitizeAgent(draft({ photo: png() })).photo, png(), 'while a real one is carried through');
});

test('the budget is an argument about a five megabyte origin, and it holds', () => {
  // 24 agents at the ceiling is about 1.1 MB, against roughly 5 MB for the whole
  // origin, in which the chats are already living. If either number moves, this
  // arithmetic has to be redone rather than assumed.
  const worstCase = MAX_AGENTS * AGENT_AVATAR_BUDGET;
  assert.ok(worstCase < 1.5 * 1024 * 1024, `the full strip at the cap is ${(worstCase / 1048576).toFixed(2)} MiB`);
  assert.ok(worstCase < 5 * 1024 * 1024 / 3, 'and leaves the chats room in a five megabyte origin');

  // The shrink target is already three times the largest face anybody sees, so a
  // photo bigger than this is bytes with nowhere to go.
  assert.equal(AGENT_AVATAR_PX, 96);
  assert.ok(AGENT_AVATAR_PX >= 40 * 2, 'at least twice the largest rendered size, for a sharp face on a dense screen');
  assert.equal(AGENT_NAME_MAX, 28, 'the chip a name has to fit in');
  assert.equal(AGENT_INSTRUCTIONS_MAX, 1200, 'a prompt block, not an essay: a 350M model has a context to spare');
  assert.ok(MAX_AGENTS > 1 && MAX_AGENTS <= 64, `${MAX_AGENTS} agents is a strip, not a directory`);
});

test('a face is described the same way whichever branch it takes', () => {
  const withPhoto = agentFace({ name: 'Owl', emoji: '🦉', color: '#5b8bd0', photo: png() });
  assert.deepEqual(withPhoto, { photo: png(), emoji: '🦉', color: '#5b8bd0', name: 'Owl', builtIn: false });

  const noPhoto = agentFace({ name: 'Owl', emoji: '🦉', color: '#5b8bd0', photo: null });
  assert.equal(noPhoto.photo, null, 'the caller does not have to work out which branch it has');

  // Half-filled agents come back complete, because the rail renders whatever this
  // returns without checking it.
  const bare = agentFace({});
  assert.equal(bare.emoji, WAFFLE_AGENT.emoji);
  assert.equal(bare.color, WAFFLE_AGENT.color);
  assert.equal(bare.name, WAFFLE_AGENT.name);
  assert.equal(bare.photo, null);
  assert.deepEqual(agentFace(null), agentFace(WAFFLE_AGENT), 'and nothing at all means him');
  assert.equal(agentFace(WAFFLE_AGENT).builtIn, true, 'which the rail uses to leave off the pencil');
});

test('an agent with nothing to say adds nothing to a prompt', () => {
  assert.equal(agentHasPrompt({ name: 'Owl', instructions: '' }), true, 'a name is enough');
  assert.equal(agentHasPrompt({ name: '', instructions: 'Be brief.' }), true, 'and so are instructions');
  assert.equal(agentHasPrompt({ name: '  ', instructions: '\n\t ' }), false, 'but not blank ones');
  assert.equal(agentHasPrompt({}), false);
  for (const nothing of [null, undefined, '', 0, 'Owl']) {
    assert.equal(agentHasPrompt(nothing), false, `${JSON.stringify(nothing)} is not an agent with something to say`);
  }
  // This is what makes an empty agent and the default conversation the same
  // prompt, byte for byte, so there is no second persona to keep in step.
  assert.equal(agentHasPrompt(WAFFLE_AGENT), true);
  assert.equal(WAFFLE_AGENT.instructions, '', 'and he carries no instructions of his own');
});

/* ------------------------------------------------------------------ *
 * The store
 * ------------------------------------------------------------------ */

test('agents live in their own database, beside the chats and not inside them', () => {
  assert.notEqual(AGENT_DB_NAME, CHAT_DB_NAME, 'a separate database');
  assert.notEqual(AGENT_LS_KEY, CHAT_LS_KEY, 'and a separate localStorage key');
  assert.equal(AGENT_STORE_NAME, 'agents');
  assert.equal(AGENT_DB_VERSION, 1);

  // Opening one must not be able to read or write the other. Same code, different
  // names — which is the whole reason the chat backends took parameters.
  const chats = fakeStorage({ [CHAT_LS_KEY]: JSON.stringify([{ id: 't-1', updatedAt: 1 }]) });
  const agents = localStorageBackend(chats, AGENT_LS_KEY, MAX_AGENTS);
  return agents.list().then(rows => {
    assert.deepEqual(rows, [], 'the agent store sees no chats');
    assert.equal(chats.getItem(AGENT_LS_KEY), null, 'and has not written over them');
  });
});

test('the indexedDB backend takes the names it is given, so agents get their own store', () => {
  const fake = fakeIndexedDb();
  const backend = indexedDbBackend(fake, AGENT_DB_NAME, AGENT_STORE_NAME, AGENT_DB_VERSION);
  assert.ok(backend, 'it builds when a browser has IndexedDB');
  assert.equal(backend.kind, 'indexedDB');
  assert.equal(indexedDbBackend(null, AGENT_DB_NAME, AGENT_STORE_NAME, AGENT_DB_VERSION), null,
    'and it declines, rather than throwing, where there is none');
});

test('an agent round-trips through the store, newest first', async () => {
  const store = createAgentStore(memoryBackend());
  assert.deepEqual(await store.list(), [], 'an empty store says so');

  const first = await store.save(draft({ name: 'Professor Pips' }), { now: 1000 });
  assert.equal(first.saved, true);
  assert.equal(first.droppedPhoto, false);
  assert.equal(first.agent.name, 'Professor Pips');
  assert.equal(first.agent.updatedAt, 1000);

  const second = await store.save(draft({ name: 'Code Owl' }), { now: 2000 });
  assert.equal(second.saved, true);

  const rows = await store.list();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(a => a.name), ['Code Owl', 'Professor Pips'], 'newest first, the way a rail reads');
  assert.equal((await store.get(first.agent.id)).name, 'Professor Pips', 'and one can be fetched by id');
  assert.equal(await store.get('agent-not-here'), null, 'a missing id is null, not a thrown error');

  // Saving the same id again replaces rather than duplicates.
  const renamed = await store.save({ ...first.agent, name: 'The Professor' }, { now: 3000 });
  assert.equal(renamed.saved, true);
  const after = await store.list();
  assert.equal(after.length, 2, 'still two agents');
  assert.deepEqual(after.map(a => a.name), ['The Professor', 'Code Owl'], 'one renamed and moved to the top');

  await store.remove(second.agent.id);
  assert.deepEqual((await store.list()).map(a => a.name), ['The Professor'], 'and one deleted');

  await store.clear();
  assert.deepEqual(await store.list(), [], 'clear empties it');
});

test('a picture the browser will not take costs the picture, not the agent', async () => {
  // The quota failure is real: 24 agents with photos is a megabyte in an origin
  // that gets about five and already holds the chats. Losing a face is cosmetic;
  // losing the name and the instructions is losing the thing somebody made.
  const quota = new Error('QuotaExceededError');
  const tight = fakeIndexedDb({ failIf: a => (a.photo ? quota : null) });
  const store = createAgentStore(indexedDbBackend(tight, AGENT_DB_NAME, AGENT_STORE_NAME, AGENT_DB_VERSION));

  const withPhoto = await store.save(draft({ photo: png() }));
  assert.equal(withPhoto.saved, true, 'the agent is saved');
  assert.equal(withPhoto.droppedPhoto, true, 'and the caller is told the face went');
  assert.equal(withPhoto.agent.photo, null, 'the stored row has no picture in it');
  assert.equal(withPhoto.agent.name, 'Professor Pips', 'but it is still the agent somebody made');
  assert.equal(withPhoto.agent.instructions, 'Explain slowly.', 'instructions and all');
  assert.equal(tight.rows.size, 1, 'one row went in, on the second attempt');
  assert.equal((await store.list()).length, 1, 'and the store is not holding a ghost of the first');

  // Without a picture there is nothing to give up, so the failure is reported
  // rather than papered over — a store that always says "saved" is worse than one
  // that admits it could not.
  const dead = createAgentStore(indexedDbBackend(
    fakeIndexedDb({ failPut: quota }), AGENT_DB_NAME, AGENT_STORE_NAME, AGENT_DB_VERSION));
  const bare = await dead.save(draft({ photo: null, name: 'No Face' }));
  assert.equal(bare.saved, false);
  assert.equal(bare.droppedPhoto, false, 'it did not drop a picture, because there was none to drop');
  assert.equal(bare.error, quota, 'and the reason comes back with it');
  assert.deepEqual(await dead.list(), [], 'nothing was stored');
});

test('the strip cannot grow without end', async () => {
  const storage = fakeStorage();
  const store = createAgentStore(localStorageBackend(storage, AGENT_LS_KEY, MAX_AGENTS));
  for (let i = 0; i < MAX_AGENTS + 6; i++) {
    const out = await store.save(draft({ name: `Agent ${i}` }), { now: 1000 + i });
    assert.equal(out.saved, true, `agent ${i} reports saved`);
  }
  const rows = await store.refresh();
  assert.equal(rows.length, MAX_AGENTS, `the cap is ${MAX_AGENTS}, not ${MAX_AGENTS + 6}`);
  assert.equal(JSON.parse(storage.getItem(AGENT_LS_KEY)).length, MAX_AGENTS, 'and that is what is on disk too');
  assert.ok(!rows.some(a => a.name === 'Agent 0'), 'the oldest went first');
  assert.ok(!rows.some(a => a.name === 'Agent 5'), 'and so did the next five');
  assert.equal(rows[0].name, `Agent ${MAX_AGENTS + 5}`, 'while the newest is still there');

  // The localStorage backend trims on write, so the store's own trim never has to
  // run here — but it must still hold when the backend does not do it for us.
  const lenient = createAgentStore(memoryBackend());
  for (let i = 0; i < MAX_AGENTS + 3; i++) await lenient.save(draft({ name: `M ${i}` }), { now: 1000 + i });
  assert.equal((await lenient.list()).length, MAX_AGENTS, 'the store enforces its own cap as well');
  assert.notEqual(MAX_THREADS, MAX_AGENTS, 'which is a different number from the chats, on purpose');
});

test('the store falls back rather than giving up, and says which it got', async () => {
  const withIdb = await openAgentStore({ indexedDB: fakeIndexedDb() });
  assert.equal(withIdb.kind, 'indexedDB');
  assert.equal(withIdb.degraded, false, 'a real database is not a degraded one');

  const noIdb = await openAgentStore({ indexedDB: null, localStorage: fakeStorage() });
  assert.equal(noIdb.kind, 'localStorage');
  assert.equal(noIdb.degraded, true, 'and localStorage says so out loud');

  // A browser with neither still gets a working store, so the rail renders and an
  // agent can be made — it just does not survive the tab, which is a promise the
  // UI has to keep rather than quietly break.
  const nothing = await openAgentStore({ indexedDB: null, localStorage: null });
  assert.equal(nothing.kind, 'memory');
  assert.equal(nothing.degraded, true);
  const store = createAgentStore(nothing.backend);
  assert.equal((await store.save(draft())).saved, true, 'and it still saves');
  assert.equal((await store.list()).length, 1, 'for as long as the tab lasts');

  // A database that opens and then fails on the first read is fallen back from
  // too, because "opened" is not the promise — "can list" is.
  const failOpen = await openAgentStore({ indexedDB: fakeIndexedDb({ failOpen: true }), localStorage: fakeStorage() });
  assert.equal(failOpen.kind, 'localStorage', 'a database that will not open falls through to localStorage');

  const handed = memoryBackend();
  const preferred = await openAgentStore({ backend: handed });
  assert.equal(preferred.backend, handed, 'and a backend handed in is the one used, which is how this is testable at all');
});

test('an export is a file somebody can keep, and it comes back', async () => {
  const store = createAgentStore(memoryBackend());
  await store.save(draft({ name: 'Professor Pips', photo: png() }), { now: 1000 });
  await store.save(draft({ name: 'Code Owl', emoji: '🦉' }), { now: 2000 });

  const json = await store.exportJSON();
  const doc = JSON.parse(json);
  assert.equal(doc.kind, AGENT_EXPORT_KIND);
  assert.equal(doc.version, AGENT_EXPORT_VERSION);
  assert.ok(doc.exportedAt > 0, 'and it says when it was written');
  assert.equal(doc.agents.length, 2);
  assert.deepEqual(doc.agents.map(a => a.name), ['Code Owl', 'Professor Pips'], 'newest first');
  assert.equal(doc.agents[1].photo, png(), 'a picture travels with the agent that has one');

  // Into a second, empty store: the file is the whole agent.
  const parsed = parseAgentExport(json);
  assert.equal(parsed.version, AGENT_EXPORT_VERSION);
  const elsewhere = createAgentStore(memoryBackend());
  const tally = await importAgents(elsewhere, parsed.agents);
  assert.deepEqual(tally, { added: 2, updated: 0, skipped: 0, overflow: 0 });
  const back = await elsewhere.refresh();
  assert.deepEqual(back.map(a => a.name), ['Code Owl', 'Professor Pips']);
  assert.deepEqual(back.map(a => a.id).sort(), doc.agents.map(a => a.id).sort(), 'with the same ids, so a second import updates rather than duplicates');

  const again = await importAgents(elsewhere, parseAgentExport(json).agents);
  assert.deepEqual(again, { added: 0, updated: 0, skipped: 2, overflow: 0 },
    'the same file twice changes nothing');
});

test('importing cannot roll a newer agent back, and cannot overfill the strip', async () => {
  const store = createAgentStore(memoryBackend());
  const mine = await store.save(draft({ id: 'agent-shared', name: 'Mine, edited today', instructions: 'New instructions.' }), { now: 5000 });
  assert.equal(mine.saved, true);

  // An older copy of the same id in a file from last month.
  const stale = sanitizeAgent({ id: 'agent-shared', name: 'Old name', instructions: 'Old.' , updatedAt: 1000 });
  const older = await importAgents(store, [stale]);
  assert.equal(older.skipped, 1, 'the older copy is skipped');
  assert.equal(older.added, 0);
  assert.equal((await store.refresh())[0].name, 'Mine, edited today', 'and the live agent is untouched');

  // A newer copy does win, which is what makes the file usable as a sync.
  const newer = sanitizeAgent({ id: 'agent-shared', name: 'Newer name', updatedAt: 9000 });
  const ahead = await importAgents(store, [newer]);
  assert.equal(ahead.updated, 1, 'the newer copy replaces it');
  assert.equal((await store.refresh())[0].name, 'Newer name');

  // Forty agents into a picker built for twenty-four must not produce a picker
  // with forty in it.
  const many = Array.from({ length: MAX_AGENTS + 16 }, (_, i) =>
    sanitizeAgent({ id: makeAgentId(1000 + i), name: `Imported ${i}`, updatedAt: 1000 + i }));
  const fresh = createAgentStore(memoryBackend());
  const flood = await importAgents(fresh, many);
  assert.equal(flood.added, MAX_AGENTS, 'as many as the strip holds');
  assert.equal(flood.overflow, 16, 'and the rest are counted rather than silently dropped');
  assert.equal((await fresh.refresh()).length, MAX_AGENTS, 'the strip is still a strip');

  // Junk in the array is skipped rather than crashing the import.
  const mixed = await importAgents(createAgentStore(memoryBackend()), [null, undefined, 'x', 7, {}, sanitizeAgent(draft())]);
  assert.equal(mixed.added, 1, 'one real agent among five things that are not');

  const none = await importAgents(createAgentStore(memoryBackend()), []);
  assert.deepEqual(none, { added: 0, updated: 0, skipped: 0, overflow: 0 }, 'and an empty list is not an error');
});

test('a file that is not an agent export is refused, with a reason worth reading', () => {
  const refusals = [
    ['', /empty/i],
    ['   \n ', /empty/i],
    ['not json at all', /does not parse as JSON/i],
    ['{"kind":"something-else","agents":[]}', /not a Waffle AI agent export/i],
    [JSON.stringify({ kind: AGENT_EXPORT_KIND }), /no agents in it/i],
    [JSON.stringify({ kind: AGENT_EXPORT_KIND, agents: 'nope' }), /no agents in it/i],
    [JSON.stringify({ kind: AGENT_EXPORT_KIND, agents: [] }), /held no agents to restore/i],
    [JSON.stringify({ kind: AGENT_EXPORT_KIND, agents: [null, 3, 'x'] }), /held no agents to restore/i]
  ];
  const said = new Set();
  for (const [text, pattern] of refusals) {
    assert.throws(() => parseAgentExport(text), err => {
      assert.match(err.message, pattern, `${JSON.stringify(text.slice(0, 40))} → ${err.message}`);
      // Each refusal is a sentence somebody can act on, and no two of them are the
      // same sentence — "that did not work" four times teaches nothing.
      assert.ok(err.message.length > 12, 'it is a sentence, not a code');
      assert.ok(!/undefined|null|NaN|\[object/.test(err.message), 'and it does not leak a value into it');
      said.add(err.message);
      return true;
    });
  }
  assert.equal(said.size, 5, `${said.size} distinct reasons for ${refusals.length} refusals`);

  for (const notText of [null, undefined, 0, {}, []]) {
    assert.throws(() => parseAgentExport(notText), /empty|JSON/i, `${JSON.stringify(notText)} is refused too`);
  }

  // A chat export is a real file somebody might pick by mistake.
  assert.throws(
    () => parseAgentExport(JSON.stringify({ kind: 'waffle-ai-chats', version: 1, threads: [] })),
    /not a Waffle AI agent export/,
    'and a chat file says so rather than reporting an empty agent list'
  );

  // Agents inside a valid file are still sanitised: the file is from outside, so
  // it gets the same treatment as a form.
  const hostile = parseAgentExport(JSON.stringify({
    kind: AGENT_EXPORT_KIND,
    version: 1,
    agents: [{ id: 'agent-hostile', name: '<b>x</b>'.repeat(20), color: 'javascript:alert(1)', photo: 'https://e.test/a.png', instructions: 'z'.repeat(9000) }]
  }));
  const row = hostile.agents[0];
  assert.ok(!row.name.includes('<'), 'the name is cleaned');
  assert.ok(row.name.length <= AGENT_NAME_MAX, 'and capped');
  assert.equal(row.color, AGENT_COLOR_PRESETS[0], 'the colour is refused');
  assert.equal(row.photo, null, 'and so is the remote picture');
  assert.equal(row.instructions.length, AGENT_INSTRUCTIONS_MAX, 'the instructions are capped');
  assert.equal(row.id, 'agent-hostile', 'while a well-formed id is kept, so the agent still matches its chats');
});

test('an agent file is separate from a chat file, and neither is mistaken for the other', () => {
  assert.notEqual(AGENT_EXPORT_KIND, 'waffle-ai-chats', 'a different kind');
  assert.equal(AGENT_EXPORT_KIND, 'waffle-ai-agents');
  assert.equal(AGENT_EXPORT_VERSION, 1);
  // The two exports are handed to two different import buttons in the same rail,
  // a finger-width apart, so each has to recognise the other and say no.
  const chatFile = JSON.stringify({ kind: 'waffle-ai-chats', version: 1, threads: [{ id: 't-1' }] });
  assert.throws(() => parseAgentExport(chatFile), /not a Waffle AI agent export/);
});
