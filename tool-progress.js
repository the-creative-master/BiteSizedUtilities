/**
 * Every utility keeps what you had typed into it.
 *
 * A tool window in this kitchen is rebuilt from nothing every time it is opened: the
 * shelf is written into `#main`, the tool mounts into `#tool-root`, and closing it
 * replaces that whole subtree. For 136 utilities that meant an essay, a calculation, a
 * transcript, a paragraph of code and a drawing were all one click away from being
 * gone, and the click is usually an accident — a cupboard door tapped on the way
 * somewhere else.
 *
 * This is the layer that stops that, and it works from the outside rather than from
 * inside each tool, because rewriting 136 tools to save themselves is 136 chances to
 * get it wrong and one chance to get it right. Every field a tool puts on screen is
 * read off the DOM when the tool is left, and written back into the DOM when it is
 * opened again.
 *
 * Writing back is the part that needed thought. Half of these tools keep their truth
 * in the DOM and read it when a button is pressed; the other half keep it in a closure
 * and treat the DOM as a rendering of that — the Music Lab says so in as many words
 * above its own state. Restoring a value into the second kind without telling it would
 * leave the screen and the tool disagreeing, which is worse than restoring nothing. So
 * a restored field is written and then given the same two events a hand would have
 * produced, `input` and `change`, in document order and only if the value actually
 * moved: a tool that listens updates its own state, and a tool that reads the DOM finds
 * it already right. One mechanism, both architectures, and no tool has to know this
 * file exists.
 *
 * What this layer cannot reach is state that never becomes a field: a grid of notes, a
 * stack of painted layers. Those tools are handed the same store and keep their own
 * half of the record under `deep`, which is why the record is a merge rather than a
 * overwrite — two writers, one key, and neither of them clobbering the other.
 *
 * Games are not covered and are not meant to be. They mount through their own path into
 * a vendored document of their own, and the ones that keep anything already keep it
 * under their own keys, because a high score is not a draft.
 */

/** Everything one utility has kept, under one key, so a tool cannot be half-remembered. */
export const PROGRESS_PREFIX = 'bite-tool-progress:';
export const PROGRESS_VERSION = 1;

/** How long after the last keystroke a save happens. Half a second is longer than a
 *  burst of typing and shorter than the pause before somebody clicks away. */
export const SAVE_DEBOUNCE = 500;

/** One field longer than this is left out rather than truncating somebody's work: a
 *  saved half of an essay is worse than a tool that says it could not keep it. */
export const MAX_FIELD_CHARS = 20_000;

/** The whole record, serialized. localStorage gives a page about five megabytes and
 *  shares it with everything else the kitchen keeps, so the ceiling here is well under
 *  what one drawing could ask for, and going over it is reported rather than thrown. */
export const MAX_RECORD_CHARS = 2_000_000;

/** Fields a tool would rather not have resurrected — a search box, a paste-here field,
 *  anything holding a secret — say so with this, on the field or on anything above it. */
export const NO_PROGRESS_ATTR = 'data-no-progress';

const FIELDS = 'input, textarea, select';

function progressStorage() {
  try {
    return localStorage;
  } catch {
    // Private browsing, a full quota, a page opened from file: in some browsers even
    // touching the property throws. Nothing in here is worth a tool that will not open.
    return null;
  }
}

export function progressKey(id) {
  return PROGRESS_PREFIX + id;
}

/** The record as stored, or null. Anything unparseable or from another version is
 *  treated as nothing kept, because a shape this file does not recognise is a shape it
 *  would write over. */
export function readRecord(id, storage = progressStorage()) {
  try {
    const raw = storage?.getItem(progressKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (parsed.v !== PROGRESS_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Merges a patch into the record rather than replacing it, so the fields this file
 * writes and the deep state a tool writes can share one key.
 *
 * Returns what happened, in words, because "did not save" has at least three causes and
 * a tool that cannot tell them apart cannot tell the person using it anything true.
 */
export function writeRecord(id, patch, storage = progressStorage()) {
  if (!id) return { ok: false, reason: 'no-id' };
  const record = { ...(readRecord(id, storage) || {}), ...patch, v: PROGRESS_VERSION, savedAt: Date.now() };
  let text;
  try {
    text = JSON.stringify(record);
  } catch {
    return { ok: false, reason: 'unserializable' };
  }
  if (text.length > MAX_RECORD_CHARS) return { ok: false, reason: 'too-big', chars: text.length };
  try {
    storage?.setItem(progressKey(id), text);
    return { ok: true, chars: text.length };
  } catch {
    return { ok: false, reason: 'quota', chars: text.length };
  }
}

/** Whether this field is one it makes sense to remember. */
function isSavable(el) {
  if (!el || el.nodeType !== 1) return false;
  const type = (el.type || '').toLowerCase();
  // A file input cannot be filled in again, and a filename with nothing behind it is a
  // promise the tool would then break.
  if (type === 'file') return false;
  if (type === 'password') return false;
  if (el.closest?.(`[${NO_PROGRESS_ATTR}]`)) return false;
  return true;
}

/**
 * The name a field is remembered by.
 *
 * Every control in this kitchen is built by one of a handful of helpers that wrap it in
 * `.gfield` with a `.gfield-label` beside it, so the label is the most stable thing
 * about a field: it survives a re-render, a row being added above it and a panel being
 * rebuilt, none of which an index does. An id or a name wins where a tool gave one, and
 * a path is the last resort for a field with nothing to call it by. Two fields sharing
 * a label are told apart by the order they appear in, which is the same order both
 * times.
 */
export function fieldKey(el, root) {
  if (el.id) return `id:${el.id}`;
  const name = el.getAttribute?.('name');
  if (name) return `name:${name}`;
  const aria = el.getAttribute?.('aria-label');
  if (aria) return `label:${aria.trim()}`;
  const label = el.closest?.('.gfield')?.querySelector(':scope > .gfield-label')?.textContent?.trim();
  if (label) return `label:${label}`;
  return `path:${pathOf(el, root)}`;
}

function pathOf(el, root) {
  const parts = [];
  let node = el;
  while (node && node !== root && node.parentElement) {
    const siblings = [...node.parentElement.children].filter(x => x.tagName === node.tagName);
    parts.unshift(`${node.tagName.toLowerCase()}[${siblings.indexOf(node)}]`);
    node = node.parentElement;
  }
  return parts.join('/');
}

/** The value of one field, in the shape it is stored in, with what kind of field it was. */
function readField(el) {
  const tag = el.tagName.toLowerCase();
  if (tag === 'select' && el.multiple) {
    return { v: [...el.selectedOptions].map(o => o.value), t: 'select-multiple' };
  }
  const type = el.type || tag;
  if (type === 'checkbox' || type === 'radio') return { v: !!el.checked, t: type };
  return { v: el.value ?? '', t: tag === 'textarea' ? 'textarea' : type };
}

/**
 * Puts a stored value back, and says whether anything moved.
 *
 * A select that no longer has the option is left alone rather than blanked: the tool
 * changed its mind about what can be chosen, and the answer is to keep its default, not
 * to show an empty control.
 */
function writeField(el, value) {
  const tag = el.tagName.toLowerCase();
  if (tag === 'select' && el.multiple) {
    const want = new Set(Array.isArray(value) ? value : []);
    let moved = false;
    for (const opt of el.options) {
      const on = want.has(opt.value);
      if (opt.selected !== on) { opt.selected = on; moved = true; }
    }
    return moved;
  }
  const type = el.type || tag;
  if (type === 'checkbox' || type === 'radio') {
    const on = !!value;
    if (el.checked === on) return false;
    el.checked = on;
    return true;
  }
  const next = String(value ?? '');
  if (el.value === next) return false;
  const before = el.value;
  el.value = next;
  // A single-select refuses a value it has no option for, and says so by ending up with
  // no selection at all — which on screen is a blank control that looks broken. Put back
  // what the tool drew and report that nothing moved.
  if (el.value !== next) { el.value = before; return false; }
  return true;
}

/** Every field on screen, in order, each with the name it is remembered by. */
export function fieldsOf(root) {
  const out = [];
  if (!root?.querySelectorAll) return out;
  const seen = new Map();
  for (const el of root.querySelectorAll(FIELDS)) {
    if (!isSavable(el)) continue;
    const base = fieldKey(el, root);
    const nth = (seen.get(base) || 0) + 1;
    seen.set(base, nth);
    out.push({ el, key: nth > 1 ? `${base}#${nth}` : base });
  }
  return out;
}

/** Reads a tool's screen into the record's `fields` half. */
export function captureFields(root) {
  const fields = {};
  const tooBig = [];
  for (const { el, key } of fieldsOf(root)) {
    const entry = readField(el);
    if (typeof entry.v === 'string' && entry.v.length > MAX_FIELD_CHARS) {
      tooBig.push(key);
      continue;
    }
    fields[key] = entry;
  }
  return { fields, tooBig };
}

/**
 * Writes the record's `fields` half back onto a freshly mounted tool.
 *
 * Two passes on purpose. Values go in first, with no events, so a handler that rebuilds
 * part of the panel cannot strand the fields after it; then the fields that moved are
 * told about it, in document order, with the two events a hand would have produced. A
 * field whose element was replaced in between is counted rather than chased.
 */
export function restoreFields(root, fields) {
  const result = { restored: 0, unchanged: 0, missing: 0, mismatched: 0, told: 0 };
  if (!fields || typeof fields !== 'object') return result;
  const moved = [];
  for (const { el, key } of fieldsOf(root)) {
    const entry = fields[key];
    if (!entry) { result.missing++; continue; }
    const type = readField(el).t;
    if (type !== entry.t) { result.mismatched++; continue; }
    if (writeField(el, entry.v)) moved.push(el);
    else result.unchanged++;
  }
  for (const el of moved) {
    if (!el.isConnected) continue;
    result.restored++;
    // The event class comes from the element's own window rather than from the global
    // one. This kitchen puts games in iframes, and an Event built in one realm is not an
    // Event in another: dispatchEvent refuses it outright rather than dispatching
    // something that no listener will recognise.
    const DomEvent = el.ownerDocument?.defaultView?.Event;
    if (!DomEvent) continue;
    el.dispatchEvent(new DomEvent('input', { bubbles: true }));
    el.dispatchEvent(new DomEvent('change', { bubbles: true }));
    result.told++;
  }
  return result;
}

/** Saves what is on screen for one utility. */
export function saveToolFields(id, root, storage = progressStorage()) {
  if (!root) return { ok: false, reason: 'no-root' };
  const { fields, tooBig } = captureFields(root);
  const written = writeRecord(id, { fields, tooBig }, storage);
  return { ...written, count: Object.keys(fields).length, tooBig };
}

/** Puts back what one utility had, and says how much of it there was. */
export function restoreToolFields(id, root, storage = progressStorage()) {
  const record = readRecord(id, storage);
  if (!record?.fields) return null;
  return restoreFields(root, record.fields);
}

/**
 * The half of the record a tool keeps for itself: a grid of notes, a stack of layers,
 * anything that is real state and never becomes a field.
 */
export function readToolDeep(id, storage = progressStorage()) {
  return readRecord(id, storage)?.deep ?? null;
}

export function saveToolDeep(id, value, storage = progressStorage()) {
  return writeRecord(id, { deep: value ?? null }, storage);
}

export function clearToolProgress(id, storage = progressStorage()) {
  try {
    storage?.removeItem(progressKey(id));
    return true;
  } catch {
    return false;
  }
}

/** Every utility that has kept something, oldest first — for a Settings line that says
 *  how much is being held, and for clearing it. */
export function listToolProgress(storage = progressStorage()) {
  const found = [];
  try {
    for (let i = 0; i < (storage?.length ?? 0); i++) {
      const key = storage.key(i);
      if (key?.startsWith(PROGRESS_PREFIX)) found.push(key.slice(PROGRESS_PREFIX.length));
    }
  } catch {
    return [];
  }
  return found;
}

/**
 * Hangs the layer on an open tool: puts back what it had, then watches for edits.
 *
 * The restore happens before the watching starts, so putting a tool back to how it was
 * does not immediately count as an edit and write the record again. The save is
 * debounced, because a save per keystroke is a `JSON.stringify` and a `setItem` per
 * keystroke on a panel with forty fields in it.
 *
 * The interval is injectable for the same reason the countdown's is: a test that starts
 * a real timer is a test that `node --test` waits for.
 */
export function attachToolProgress(id, root, opts = {}) {
  if (!root || !id) return null;
  const wait = opts.wait ?? SAVE_DEBOUNCE;
  const after = opts.after || ((fn, ms) => setTimeout(fn, ms));
  const cancel = opts.cancel || (handle => clearTimeout(handle));
  const storage = opts.storage ?? progressStorage();

  let timer = null;
  let watching = false;

  function save() {
    return saveToolFields(id, root, storage);
  }
  function onEdit() {
    if (!watching) return;
    if (timer !== null) cancel(timer);
    timer = after(() => { timer = null; save(); }, wait);
  }
  function flush() {
    if (timer !== null) { cancel(timer); timer = null; }
    return save();
  }
  function detach() {
    const result = flush();
    root.removeEventListener('input', onEdit);
    root.removeEventListener('change', onEdit);
    watching = false;
    return result;
  }

  root.addEventListener('input', onEdit);
  root.addEventListener('change', onEdit);

  // Restored with the listening on but the watching off: putting a tool back to how it
  // was is not an edit, and writing the record straight back would say that it was. The
  // listeners go on first rather than after, so a tool that fires its own events while
  // it settles into being mounted is captured rather than missed.
  const restored = restoreToolFields(id, root, storage);
  watching = true;

  return { save, flush, detach, restored, get pending() { return timer !== null; } };
}
