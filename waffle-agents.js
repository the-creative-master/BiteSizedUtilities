/**
 * Agents: named faces that Waffle AI's conversations can be sorted into.
 *
 * A chat used to belong to exactly one thing — the kitchen — and the rail was a
 * flat list of everything ever asked. Agents are the other half of that: a
 * visitor makes one, gives it a name and a picture, says how it should behave,
 * and their conversations separate by it. A study buddy, a code reviewer, a
 * grumpy sous-chef, whatever. The chats are still the visitor's and still live in
 * the same store; what changes is that each one remembers whose it is.
 *
 * DOM-free and Node-free on purpose, like `waffle-persona.js` beside it. The
 * prompt an agent adds lives there and not here, because three kitchens import
 * that one file and they must not drift on who they are; what lives here is
 * identity, validation, budgets and storage — the parts that have to be exactly
 * the same in a browser, in a test and on a page opened off a disk.
 *
 * Sir Waffle is not an agent and is not in this list. He is what a conversation
 * belongs to when it belongs to nobody in particular, which is why a thread
 * carries an `agentId` only when it has one: every chat saved before agents
 * existed reads as his without being migrated, and deleting an agent hands its
 * conversations back rather than deleting them.
 */

import {
  memoryBackend,
  localStorageBackend,
  indexedDbBackend,
  byRecency,
  sizeOf
} from './waffle-chat-store.js';

export const AGENT_DB_NAME = 'waffle-ai-agents';
export const AGENT_DB_VERSION = 1;
export const AGENT_STORE_NAME = 'agents';
export const AGENT_LS_KEY = 'waffle-ai-agents-v1';
export const AGENT_EXPORT_KIND = 'waffle-ai-agents';
export const AGENT_EXPORT_VERSION = 1;

/**
 * Past this many agents the strip in the rail stops being a strip. Twenty-four is
 * a guess about a person, not a limit of the storage: a picker with more faces in
 * it than conversations behind them is a picker nobody uses.
 */
export const MAX_AGENTS = 24;

export const AGENT_NAME_MAX = 28;
export const AGENT_INSTRUCTIONS_MAX = 1200;

/**
 * The edge a saved profile picture is shrunk to, in CSS pixels. It is rendered at
 * 26 px in the rail and 40 px in the editor, so 96 is already three times what
 * anybody sees, and a photo larger than that is bytes with nowhere to go.
 */
export const AGENT_AVATAR_PX = 96;

/**
 * What one picture may cost, in bytes, after the shrink.
 *
 * A 96×96 JPEG at decent quality is 5–15 KB and a PNG of the same is 15–25 KB, so
 * this ceiling is generous rather than tight; its job is to stop a hand-edited
 * export or a failed shrink from writing a megabyte into localStorage, where the
 * whole origin gets about five and the chats are already living there. At the cap,
 * the full strip of twenty-four agents is 1.1 MB, which is the arithmetic this
 * number was chosen by.
 */
export const AGENT_AVATAR_BUDGET = 48 * 1024;

/** Data URL types accepted for a picture. SVG is not among them, deliberately. */
const AVATAR_MIME = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * One-tap faces and backgrounds, so making an agent takes no more than a name if
 * that is all somebody wants to spend on it. A custom glyph is allowed too —
 * these are a starting point, not a menu somebody has to be happy with.
 */
export const AGENT_EMOJI_PRESETS = [
  '🧇', '🦊', '🦉', '🐙', '🐝', '🦖', '🤖', '👻',
  '🧑‍🍳', '🧑‍💻', '🧑‍🎨', '🧑‍🔬', '🧑‍🏫', '🧑‍🚀', '📚', '✨'
];

export const AGENT_COLOR_PRESETS = [
  '#e79a6e', '#d98b9b', '#c9a227', '#7fa650',
  '#4f9d8e', '#5b8bd0', '#8a6fc9', '#c96f4a'
];

/**
 * The built-in conversation owner. Frozen, and never stored: it has no id, so
 * nothing can be saved that claims to be him, and a thread with no `agentId` is
 * his by absence rather than by reference.
 */
export const WAFFLE_AGENT = Object.freeze({
  id: null,
  name: 'Sir Waffle',
  emoji: '🧇',
  color: AGENT_COLOR_PRESETS[0],
  photo: null,
  instructions: '',
  builtIn: true
});

export function makeAgentId(now = Date.now()) {
  return `agent-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * One grapheme, or as close to one as this browser can count.
 *
 * Slicing a face by UTF-16 units cuts it in half. A cook is three code points
 * joined by a zero-width joiner, a keycap is three, a flag is two regional
 * indicators, and an subdivision flag is seven — so `slice(0, 8)`, which counts
 * units, turns the last of those into a black flag followed by stray tag
 * characters. A broken face is worse than the preset it falls back to, because
 * the preset is at least a face.
 */
function firstGrapheme(text) {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      const [first] = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text);
      if (first) return first.segment;
    } catch { /* fall through to the code-point count */ }
  }
  // No segmenter: whole code points, which keeps a ZWJ sequence and a keycap
  // intact and still cannot split a surrogate pair.
  return [...text].slice(0, 4).join('');
}

/**
 * A glyph is a face rendered inside a circle, not markup and not a sentence.
 *
 * Everything here is defensive rather than clever: the value is escaped again on
 * the way into the DOM, so nothing below is what stops an injection — it is what
 * stops a face from reading as one.
 *
 * Any ASCII letter sends the value back to the preset. The field is a picture, so
 * a letter in it means somebody typed a word where a face goes, and what comes out
 * is a circle with `x` in it, or with `scriptalert` where a pasted tag was. There
 * are sixteen presets and a picture upload one row down for somebody who wants a
 * face of their own, and the name field one row up for letters.
 */
function cleanGlyph(value, fallback) {
  const stripped = String(value ?? '')
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>{}]/g, '')
    .trim();
  if (!stripped || /[a-zA-Z]/.test(stripped)) return fallback;
  return firstGrapheme(stripped) || fallback;
}

function cleanColor(value, fallback) {
  const hex = String(value ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : fallback;
}

/**
 * Collapse whitespace and drop what has no business in a name that gets rendered
 * into a chip, read aloud by a screen reader, and pasted into a system prompt.
 */
function cleanText(value, max) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * A picture is kept only if it is a base64 data URL of an image type and inside
 * the budget. Anything else — a remote URL, an SVG, a `javascript:` string, a
 * file:// path, a 4 MB export — is dropped and the agent keeps its glyph.
 *
 * Dropping rather than throwing is the point: a bad picture is a cosmetic failure
 * and the agent underneath it is still worth saving.
 */
export function sanitizeAvatar(value) {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!AVATAR_MIME.test(url)) return null;
  if (sizeOf(url) > AGENT_AVATAR_BUDGET) return null;
  return url;
}

/**
 * What survives of an agent, from whatever was handed in: a form, an import file,
 * or a row read back out of a database a future version wrote.
 *
 * Every field is validated rather than trusted, because two of the three sources
 * are outside this code — and because `instructions` is text that ends up inside a
 * system prompt, so its length is capped here once rather than at every place that
 * could forget to.
 */
export function sanitizeAgent(input, { now = Date.now(), fallbackName = 'New agent' } = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const name = cleanText(src.name, AGENT_NAME_MAX) || fallbackName;
  const emoji = cleanGlyph(src.emoji, AGENT_EMOJI_PRESETS[0]);
  return {
    id: /^agent-[a-z0-9-]{4,40}$/.test(String(src.id || '')) ? String(src.id) : makeAgentId(now),
    name,
    emoji,
    color: cleanColor(src.color, AGENT_COLOR_PRESETS[0]),
    photo: sanitizeAvatar(src.photo),
    instructions: cleanText(src.instructions, AGENT_INSTRUCTIONS_MAX),
    createdAt: Number(src.createdAt) || now,
    updatedAt: Number(src.updatedAt) || now
  };
}

/** The agent a conversation belongs to, or the built-in one when it belongs to none. */
export function agentById(agents, id) {
  if (!id) return WAFFLE_AGENT;
  return (agents || []).find(a => a && a.id === id) || WAFFLE_AGENT;
}

/**
 * How a face is drawn: the picture if there is one, otherwise the glyph on its
 * colour. Returned as a plain object so the rail can render either branch without
 * the caller working out which one it has.
 */
export function agentFace(agent) {
  const a = agent || WAFFLE_AGENT;
  return {
    photo: a.photo || null,
    emoji: a.emoji || WAFFLE_AGENT.emoji,
    color: a.color || WAFFLE_AGENT.color,
    name: a.name || WAFFLE_AGENT.name,
    builtIn: Boolean(a.builtIn)
  };
}

/**
 * Whether saving an agent should take over the conversation on screen.
 *
 * This exists because of a bug that was invisible from every part of the code
 * that was written correctly. The instructions were saved on every attempt, the
 * sanitiser kept them, the store kept them, the prompt builder accepted them and
 * the turn passed the agent along — and none of it mattered, because who a
 * conversation is *with* lives on the thread, and saving an agent only ever moved
 * the rail's filter. So the chat on screen kept belonging to whoever it started
 * with, usually Sir Waffle, `promptAgent()` kept returning null, and a person
 * could describe a behaviour, save it, and then talk to a chat that had never
 * heard of it. It reads as "the behaviour was never saved" from the chair of
 * somebody using it, and that is a fair description of what they saw.
 *
 * The design rule is kept rather than broken: a conversation belongs to the agent
 * it started with, and selecting somebody else to look at must not retroactively
 * change who answered the chat on screen. So the only thread this will take over
 * is one that has not started — no agent, and no message in it but the welcome —
 * where there is nothing to be retroactive about. Anything else is offered, not
 * done, because the alternative is silently reassigning a conversation somebody
 * is in the middle of.
 *
 * @param {{threadAgentId?:string, agentId?:string, realMessages?:number}} state
 *        `realMessages` counts the thread excluding its welcome message.
 * @returns {{action:'stamp'|'offer'|'nothing', reason:string}}
 */
export function threadClaim({ threadAgentId = '', agentId = '', realMessages = 0 } = {}) {
  const want = String(agentId || '').trim();
  if (!want) return { action: 'nothing', reason: 'there is no agent to hand the conversation to' };
  const has = String(threadAgentId || '').trim();
  if (has === want) return { action: 'nothing', reason: 'this conversation is already theirs' };
  const started = Number(realMessages) > 0;
  if (!has && !started) {
    return { action: 'stamp', reason: 'the conversation has not started, so it can still belong to them' };
  }
  return {
    action: 'offer',
    reason: has
      ? 'this conversation started with somebody else, and who answered it is not a thing to rewrite afterwards'
      : 'this conversation already has messages in it, and it started with Sir Waffle'
  };
}

/** An agent with nothing to say adds nothing to a prompt. See `agentPromptBlock`. */
export function agentHasPrompt(agent) {
  return Boolean(agent && (String(agent.name || '').trim() || String(agent.instructions || '').trim()));
}

// ---------------------------------------------------------------------------
// The store. Same three backends the chats use, and the same promise: whichever
// one this browser actually allows, nothing above this line knows which it got.
// ---------------------------------------------------------------------------

/**
 * Opens whichever backend this browser will give us for agents. Tried in the same
 * order as the chats, and reporting `degraded` for the same reason: "saved in this
 * browser" and "saved until you close the tab" are not the same promise, and an
 * agent somebody spent a minute describing deserves to be told which one it got.
 */
export async function openAgentStore(prefer = {}) {
  const candidates = [];
  if (prefer.backend) candidates.push(prefer.backend);
  else {
    const idb = indexedDbBackend(prefer.indexedDB, AGENT_DB_NAME, AGENT_STORE_NAME, AGENT_DB_VERSION);
    if (idb) candidates.push(idb);
    if (prefer.localStorage || globalThis.localStorage) {
      candidates.push(localStorageBackend(prefer.localStorage, AGENT_LS_KEY, MAX_AGENTS));
    }
    candidates.push(memoryBackend());
  }
  for (const backend of candidates) {
    try {
      await backend.list();
      return { backend, kind: backend.kind, degraded: backend.kind !== 'indexedDB' };
    } catch {
      try { await backend.close(); } catch {}
    }
  }
  const backend = memoryBackend();
  return { backend, kind: 'memory', degraded: true };
}

export function createAgentStore(backend) {
  let agents = [];

  const sorted = rows => byRecency((rows || []).filter(r => r && r.id));

  /** Re-reads the backend. `list()` serves the cache; this does not. */
  async function refresh() {
    agents = sorted(await backend.list());
    return agents;
  }

  /**
   * Saves one agent. If the row will not fit — a picture that slipped past the
   * budget, or a backend at its quota — the picture is dropped and the agent is
   * kept, because losing a face is a cosmetic failure and losing the name and the
   * instructions is losing the thing somebody made.
   */
  async function save(agent, { now = Date.now() } = {}) {
    const clean = sanitizeAgent({ ...agent, updatedAt: now });
    let stored = clean;
    let droppedPhoto = false;
    try {
      await backend.put(stored);
    } catch (err) {
      if (!stored.photo) return { saved: false, droppedPhoto, error: err };
      stored = sanitizeAgent({ ...clean, photo: null });
      droppedPhoto = true;
      try { await backend.put(stored); } catch { return { saved: false, droppedPhoto, error: err }; }
    }
    agents = sorted([...agents.filter(a => a.id !== stored.id), stored]);
    if (agents.length > MAX_AGENTS) {
      // Oldest first, the way the rail drops threads. An agent that was never
      // opened is not more precious than one that was; `updatedAt` is the only
      // honest ordering available here.
      for (const gone of agents.slice(MAX_AGENTS)) { try { await backend.remove(gone.id); } catch {} }
      agents = agents.slice(0, MAX_AGENTS);
    }
    return { saved: true, agent: stored, droppedPhoto };
  }

  return {
    get backend() { return backend; },
    get kind() { return backend.kind; },
    get agents() { return agents; },
    refresh,
    list: async () => (agents.length ? agents : refresh()),
    get: async id => (await backend.get(id)) || null,
    save,
    remove: async id => { await backend.remove(id); agents = agents.filter(a => a.id !== id); },
    clear: async () => { await backend.clear(); agents = []; },
    /** Everything, as one JSON document somebody can keep on a disk. */
    async exportJSON() {
      const rows = await refresh();
      return JSON.stringify({
        kind: AGENT_EXPORT_KIND,
        version: AGENT_EXPORT_VERSION,
        exportedAt: Date.now(),
        agents: rows
      }, null, 1);
    }
  };
}

/**
 * Reads an export back. Strict for the same reason the chat importer is: this is a
 * file from outside, and half-parsed agents in a picker are worse than a refusal
 * that says what was wrong with the file.
 */
export function parseAgentExport(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('That file is empty.');
  let doc;
  try { doc = JSON.parse(text); } catch { throw new Error('That is not a Waffle AI agent file — it does not parse as JSON.'); }
  if (!doc || doc.kind !== AGENT_EXPORT_KIND) throw new Error('That JSON is not a Waffle AI agent export.');
  if (!Array.isArray(doc.agents)) throw new Error('That export has no agents in it.');
  const agents = doc.agents
    .filter(a => a && typeof a === 'object')
    .map(a => sanitizeAgent({ ...a, id: String(a.id || makeAgentId()) }));
  if (!agents.length) throw new Error('That export held no agents to restore.');
  return { agents, version: Number(doc.version) || 1, exportedAt: Number(doc.exportedAt) || null };
}

/**
 * Restores an export alongside what is already here. Matched by id, newest copy
 * wins, and the cap is enforced on the way in — importing forty agents into a
 * picker built for twenty-four must not produce a picker with forty in it.
 */
export async function importAgents(store, agents) {
  const existing = new Map((await store.refresh()).map(a => [a.id, a]));
  let added = 0, updated = 0, skipped = 0;
  const incoming = byRecency((agents || []).filter(a => a && a.id));
  for (const agent of incoming.slice(0, MAX_AGENTS)) {
    const here = existing.get(agent.id);
    if (!here) added += 1;
    else if ((agent.updatedAt || 0) > (here.updatedAt || 0)) updated += 1;
    else { skipped += 1; continue; }
    await store.save(agent, { now: agent.updatedAt || Date.now() });
  }
  await store.refresh();
  return { added, updated, skipped, overflow: Math.max(0, incoming.length - MAX_AGENTS) };
}
