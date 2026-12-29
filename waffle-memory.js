/**
 * Local memory for the open models — a Mem0-style plugin that never leaves
 * the device.
 *
 * Mem0 itself is a hosted memory layer: facts extracted from conversations,
 * embedded, stored in a vector database, and searched back per turn. None of
 * that can run inside a static page with the models on this device, and this
 * kitchen does not send its visitors' words to a third party to be
 * remembered for them. So this keeps Mem0's shape — add memories from a
 * turn, search the relevant ones back, hand them to the model — with every
 * step local: extraction is a handful of conservative patterns over the
 * visitor's own words, storage is this browser's localStorage, and search
 * is plain token overlap, which is all a 1B model on a tablet can use
 * before the context window notices.
 *
 * The memory is injected the way every other internal context in the chat
 * is: as a marked block appended to the system prompt copy, never written
 * into a message the visitor typed, never rendered, never exported. And it
 * is only ever offered to turns answered by the open models on this device —
 * never to a turn going out on the visitor's own key, because their
 * memories do not leave the browser to a provider.
 *
 * On by default, switchable in Settings, forgettable in one click. Off is
 * off: nothing is extracted, searched or injected while it is.
 */

export const MEMORY_LS_KEY = 'waffle-ai-memory-v1';
export const MEMORY_ENABLED_KEY = 'waffle-ai-memory-enabled-v1';
export const MEMORY_MAX = 200;
export const MEMORY_SEARCH_MAX = 5;

const defaultStorage = () => {
  try { return globalThis.localStorage; } catch { return null; }
};

/** Memory on unless the visitor turned it off (including "never set"). */
export function getMemoryEnabled(storage = defaultStorage()) {
  try {
    const v = storage?.getItem?.(MEMORY_ENABLED_KEY);
    return v === null || v === undefined ? true : v === '1';
  } catch { return true; }
}

export function setMemoryEnabled(on, storage = defaultStorage()) {
  try { storage?.setItem?.(MEMORY_ENABLED_KEY, on ? '1' : '0'); } catch {}
  return getMemoryEnabled(storage);
}

function parseList(raw) {
  try {
    const doc = JSON.parse(raw || 'null');
    if (!Array.isArray(doc)) return [];
    return doc
      .filter(m => m && typeof m.text === 'string' && m.text.trim())
      .slice(-MEMORY_MAX);
  } catch { return []; }
}

export function loadMemories(storage = defaultStorage()) {
  try { return parseList(storage?.getItem?.(MEMORY_LS_KEY)); } catch { return []; }
}

export function saveMemories(list, storage = defaultStorage()) {
  const clean = (Array.isArray(list) ? list : [])
    .filter(m => m && typeof m.text === 'string' && m.text.trim())
    .slice(-MEMORY_MAX);
  try { storage?.setItem?.(MEMORY_LS_KEY, JSON.stringify(clean)); } catch {}
  return clean;
}

export function countMemories(storage = defaultStorage()) {
  return loadMemories(storage).length;
}

/** Forget everything, in one click, from Settings. The switch stays as set. */
export function forgetAllMemories(storage = defaultStorage()) {
  try { storage?.removeItem?.(MEMORY_LS_KEY); } catch {}
  return [];
}

const normalize = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
const clipAtAnd = s => String(s || '').split(/\s+and\s+/i)[0].trim().replace(/[, ]+$/, '');

/**
 * What a visitor's sentence is worth remembering, said plainly. Deliberately
 * narrow: explicit "remember that …" lines, and the few facts about the
 * speaker a conversation naturally carries (name, where they live, what
 * they like, what they do). Anything else is the model's business, not a
 * memory's — a kitchen that guesses at what matters becomes a kitchen that
 * invents what was said.
 */
export function extractMemories(text) {
  const src = String(text || '');
  const out = [];
  const push = t => {
    const v = String(t || '').trim().replace(/\.+$/, '');
    if (v.length >= 3) out.push(v);
  };
  let m;
  if ((m = src.match(/\bmy name is ([A-Za-z][A-Za-z' -]{1,40})/i))) push(`Visitor's name is ${clipAtAnd(m[1])}`);
  if ((m = src.match(/\bI live in ([A-Za-z][A-Za-z' ,-]{1,60})/i))) push(`Visitor lives in ${clipAtAnd(m[1])}`);
  if ((m = src.match(/\bI (?:really )?(?:like|love|prefer|enjoy) ([^.!?\n]{3,80})/i))) push(`Visitor likes ${m[1].trim()}`);
  if ((m = src.match(/\bI work as (?:an? )?([^.!?\n]{3,60})/i))) push(`Visitor works as ${m[1].trim()}`);
  if ((m = src.match(/\bremember (?:that )?([^.!?\n]{8,180})/i))) push(m[1].trim());
  return out;
}

/**
 * Add whatever a turn is worth remembering. Returns the memories actually
 * added (duplicates, case-insensitively, are not stored twice), so a caller
 * can say what was kept. When memory is off, nothing is extracted.
 */
export function rememberFromText(text, storage = defaultStorage()) {
  if (!getMemoryEnabled(storage)) return [];
  const fresh = extractMemories(text);
  if (!fresh.length) return [];
  const list = loadMemories(storage);
  const seen = new Set(list.map(x => normalize(x.text)));
  const added = [];
  for (const t of fresh) {
    const n = normalize(t);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    list.push({ text: t, at: Date.now() });
    added.push(t);
  }
  if (added.length) saveMemories(list, storage);
  return added;
}

const STOP = new Set(('the a an and or of to in is it i you he she we they my me your this that ' +
  'with for on are was were be been have has had do does did what when where who why how please tell about know think').split(' '));
// One light normalisation, because the stored facts are third person ("lives",
// "likes") and the questions are first person ("live", "like"): a trailing
// plural s is folded away on both sides so the two meet. That is the whole of
// the stemming budget — word overlap with its plurals tidied, not meaning.
const fold = w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const tokens = t => [...new Set(String(t || '').toLowerCase().match(/[a-z0-9']+/g) || [])]
  .filter(w => w.length >= 3 && !STOP.has(w))
  .map(fold);

/** How much of a query a memory answers, in shared content words. */
export function scoreMemory(query, text) {
  const q = new Set(tokens(query));
  if (!q.size) return 0;
  return tokens(text).filter(w => q.has(w)).length;
}

/** The memories a new message should be answered with, best matches first. */
export function memorySearch(query, { max = MEMORY_SEARCH_MAX, storage = defaultStorage() } = {}) {
  return loadMemories(storage)
    .map((memory, idx) => ({ memory, idx, score: scoreMemory(query, memory.text) }))
    .filter(h => h.score > 0)
    .sort((a, b) => b.score - a.score || b.idx - a.idx)
    .slice(0, max)
    .map(h => h.memory.text);
}

/**
 * The block the system prompt copy carries, or '' when nothing relevant is
 * remembered. Marked as memory, addressed to the model, and worded so it is
 * used rather than recited.
 */
export function memoryPromptBlock(query, storage = defaultStorage()) {
  if (!getMemoryEnabled(storage)) return '';
  const hits = memorySearch(query, { storage });
  if (!hits.length) return '';
  return `\n\n[Things you remember about this visitor, kept on their device. Use them naturally; do not announce that you are reciting memory, and do not quote this block:\n${hits.map(h => `- ${h}`).join('\n')}]`;
}
