/**
 * Who Sir Waffle is, and what gets wiped off a model's answer before you see it.
 *
 * DOM-free and Node-free on purpose. `waffle-ai.js` (the chat UI),
 * `waffle-browser-ai.js` (the in-browser engines) and `waffle-ai-server.js` (the
 * optional llama.cpp server) all import this one file, so the two kitchens
 * cannot drift apart on who they are, or on what a clean answer looks like.
 */

/**
 * The identity: who it is, and what the site is. Two sentences, and no more.
 *
 * A 135M model reads a system prompt as a sample of house style and imitates
 * it, so this is deliberately a fact and not a flavour. Two sentences is enough
 * for it to know its name and what the kitchen does; a paragraph of waffle
 * imagery is how every answer ends up being about breakfast. It goes first in
 * the prompt so that if the device budget truncates anything, what is lost is a
 * house rule and not the name.
 */
export const WAFFLE_IDENTITY =
  'You are Sir Waffle, the AI in BiteSizedUtilities — a free set of small utilities that runs in the browser: writing and language tools, maths, art, code and games.';

/**
 * The other half of the same idea: the identity is allowed to exist, and is not
 * allowed to leak. Without this a small model answers "what is 2+2" with a
 * waffle metaphor, because the prompt mentioned waffles and it is trying to be
 * agreeable.
 */
export const WAFFLE_IDENTITY_GUARD =
  'Answer the question that was asked. Mention the site or yourself only when the question is about them, and never work waffles, syrup or the kitchen into an unrelated answer.';

/** Standing rules about the answer itself. Order is the order they matter in. */
export const WAFFLE_HOUSE_RULES = [
  'Always respond in English unless the user explicitly asks you to write in another language.',
  'Keep answers clear, truthful, factual, and well-formatted in Markdown.',
  'When writing code, always use standard fenced code blocks with the language name (like ```python).',
  'Only when the user asks you to make, create, or generate a downloadable file (such as .docx, .md, .txt, .csv, .json, .html, .py, .js), wrap the full file contents inside a fenced block whose tag is file:filename.ext (for example ```file:notes.docx or ```file:hello.py).'
];

/**
 * The attached-file rule — sent only with a message that actually carries a file.
 *
 * This used to be part of the standing persona, unconditionally, and that is why
 * Falcon 3 1B answered every message, including "hello", wrapped in
 * `--- BEGIN FILE ---` and `--- END FILE ---`. Nothing was wrong with its
 * weights: the prompt showed it a marker format on every single turn, and a 1B
 * model treats what it is shown as the shape an answer takes. It was also
 * describing the wrong markers — the UI emits `--- BEGIN FILE: <name> ---`, with
 * the filename, which is what this text now says.
 *
 * It is worth the tokens when a file is really there, because without it small
 * models claim they cannot see attachments. It is not worth them when there is
 * no file, and it is actively harmful then.
 */
export const WAFFLE_ATTACHED_FILE_RULE =
  'This message includes a file between --- BEGIN FILE: <name> --- and --- END FILE: <name> --- markers. Read and use that text directly, and never say you cannot see, read or access attached files. Those markers belong to the incoming file, not to your reply: do not write them yourself.';

/** The vision variant, which replaces nothing and is simply added. */
export const WAFFLE_VISION_RULE =
  'Describe and answer strictly based on what is actually visible in the attached image(s). Do not guess or invent objects that are not clearly shown.';

/**
 * What an agent adds to the persona: a name to answer to, and whatever the
 * visitor wrote about how it should behave.
 *
 * This is added to the house rules rather than replacing anything, and the
 * wording is deliberate. A persona is exactly the kind of instruction a small
 * model reads as "the rules above were an example", so the block says out loud
 * which of the two wins, and says it after the rules it is not allowed to undo.
 * The name goes in first and last: those are the two positions a 350M model
 * actually keeps.
 *
 * An agent with neither a name nor instructions adds nothing at all, so the
 * default Sir Waffle conversation and an empty agent are the same prompt.
 *
 * @param {{name?:string, instructions?:string}|null|undefined} agent
 */
export function agentPromptBlock(agent) {
  if (!agent || typeof agent !== 'object') return '';
  const name = String(agent.name ?? '').trim();
  const instructions = String(agent.instructions ?? '').trim();
  if (!name && !instructions) return '';
  const who = name || 'the agent the visitor described';
  const parts = [
    `For this conversation you are ${who}, a persona the visitor created and named.`,
    instructions ? `The visitor's instructions for ${who} are: ${instructions}` : '',
    `Answer as ${who}, staying in that role and tone for the whole conversation.`,
    `Being ${who} changes your name, your manner and how you open an answer. It does not change any rule above it, and it is not a reason to ignore one: you still answer in the language asked for, still use fenced code blocks, and still say so plainly when you do not know something.`
  ];
  return parts.filter(Boolean).join(' ');
}

/**
 * Build the persona for one turn.
 *
 * @param {boolean} vision  the message carries image attachments
 * @param {boolean} hasFile the message carries an extracted non-image file
 * @param {object}  agent   the visitor's agent, when the chat belongs to one
 *
 * The identity stays first even when an agent is speaking, and that is not an
 * oversight: `isWafflePersona` below recognises our prompts by their opening, and
 * the server uses that to decide whether the visitor's language still has to be
 * asked for. An agent renames the assistant; it does not get to make the kitchen's
 * own prompts unrecognisable to itself.
 */
export function buildWaffleSystemPrompt({ vision = false, hasFile = false, agent = null } = {}) {
  return [
    WAFFLE_IDENTITY,
    vision ? WAFFLE_VISION_RULE : '',
    ...WAFFLE_HOUSE_RULES,
    agentPromptBlock(agent),
    hasFile ? WAFFLE_ATTACHED_FILE_RULE : '',
    WAFFLE_IDENTITY_GUARD
  ].filter(Boolean).join(' ');
}

/**
 * True when a prompt is one of ours, rather than a task prompt from a tool.
 *
 * The server uses this to decide whether to repeat the language rule: a persona
 * built here already carries it, a tool's prompt ("You are a strict translator…")
 * does not, and the visitor's language choice still has to win.
 */
export function isWafflePersona(text) {
  return String(text ?? '').trimStart().startsWith(WAFFLE_IDENTITY.slice(0, 32));
}

/* ------------------------------------------------------------------ *
 * Output cleaning
 * ------------------------------------------------------------------ */

/**
 * The scaffolding lines the kitchen itself puts into a prompt, which a model
 * sometimes hands straight back. Both are matched with or without a filename,
 * with two or more dashes, and with any amount of stray spacing.
 */
const FENCE_OPENERS = [
  '--- BEGIN FILE',
  '--- END FILE',
  '--- WEB SEARCH RESULTS',
  '--- END WEB SEARCH RESULTS'
];

/**
 * One complete scaffolding line, newline included, so removing it does not leave
 * a blank line behind in the middle of an answer.
 */
const COMPLETE_FENCE =
  /^[ \t]*-{2,}[ \t]*(?:BEGIN[ \t]+FILE|END[ \t]+FILE|BEGIN[ \t]+WEB[ \t]+SEARCH[ \t]+RESULTS|END[ \t]+WEB[ \t]+SEARCH[ \t]+RESULTS|WEB[ \t]+SEARCH[ \t]+RESULTS)(?:[ \t]*:[^\n\r]*?)?[ \t]*-{0,3}[ \t]*$\r?\n?/gim;

/**
 * The reasoning tags, in both spellings in the wild.
 *
 * `<think>` is what Qwen3 emits, and what a model served by node-llama.cpp or the webgllm
 * rung puts in the one text field. `<thinking>` is what Claude writes into a content stream
 * and what some relays re-emit after unpacking their own thinking block. Both are
 * scaffolding rather than an answer, so both come off here: a tag the cleaner does not know
 * is a tag the visitor reads on screen, which is the whole difference between a fold they
 * can open and raw markup left in their reply.
 */
/**
 * Which tags this kitchen reads as "the model is thinking here", longest name first.
 *
 * `<think>` and `<thinking>` are what the models already in the table emit. The
 * `<ifm|think…>` family is K2 Horizon's, added the day that model became CodeHub's
 * default helper — and it is not one tag but three: `reasoning_effort` picks the opener
 * (`high` → `<ifm|think>`, `medium` → `<ifm|think_fast>`, `low` → `<ifm|think_faster>`)
 * and the closer mirrors whichever was opened.
 *
 * Order is load-bearing twice over. `<ifm|think>` is a literal prefix of
 * `<ifm|think_fast>`, so a scanner that takes the first match it finds in array order
 * opens a block, then looks for `</ifm|think>` — which the model never emits, because it
 * closed with `</ifm|think_fast>`. An unclosed block reads as "still thinking", the
 * answer half stays empty, and the visitor gets the exact failure this file exists to
 * prevent: a reply of nothing at all after a long wait. Longest first is what stops the
 * short tag winning that tie.
 */
const THINK_TAGS = ['ifm|think_faster', 'ifm|think_fast', 'ifm|think', 'thinking', 'think'];
const THINK_ALT = THINK_TAGS.map(t => t.replace('|', '\\|')).join('|');
// Not `\1`: any tag in the list may close any other, exactly as this regex did before the K2
// tags arrived. A decoder that opens one way and closes another is a real thing models do, and
// reading that as an unclosed block suppresses the answer half of the generation \u2014 the
// empty-reply failure this file exists to prevent. Pairing is enforced where it matters
// instead: REASON_OPENER/REASON_CLOSER below take the longest opener at an index, so
// `<ifm|think>` cannot swallow the `<ifm|think_fast>` that contains it.
const CLOSED_THINK = new RegExp('<(' + THINK_ALT + ')>' + '[\\s\\S]*?' + '</(?:' + THINK_ALT + ')>' + '[\\s]*', 'g');
const OPEN_THINK = new RegExp('<(' + THINK_ALT + ')>' + '[\\s\\S]*$');

/**
 * Take the model's scaffolding off its answer: reasoning blocks it was not asked
 * to show, and file/search fences it picked up from the prompt.
 *
 * @param {string} text        everything generated so far
 * @param {boolean} streaming  mid-reply. Holds back a tail that is still being
 *   written — an unclosed reasoning tag, or half a fence such as `--- BE` — so it never
 *   flashes at the reader. Both come back on the next token if they turn out to
 *   be ordinary text.
 * @param {boolean} dropUnclosedThink  also remove a reasoning tag that was never
 *   closed, which is what a model that ran out of tokens mid-reasoning leaves
 *   behind. Defaults to whatever `streaming` is; the paths that commit a final
 *   message pass it explicitly, because two of them have always dropped it and
 *   two have always kept it, and this is not the release to change either.
 */
export function stripModelScaffolding(text, { streaming = false, dropUnclosedThink = streaming } = {}) {
  let out = String(text ?? '');
  out = out.replace(CLOSED_THINK, '');
  if (dropUnclosedThink) out = out.replace(OPEN_THINK, '');
  out = out.replace(COMPLETE_FENCE, '');
  if (streaming) out = holdBackPartialFence(out);
  return out;
}

/**
 * The two halves of one generation: what the model thought, and what it said.
 *
 * `stripModelScaffolding` has always taken the thinking *off* an answer. This is the
 * same read with the other half kept, for the kitchens that now show it: a reasoning
 * model that is not allowed to show its working is indistinguishable from one that is
 * stuck, and the wait is exactly the part a visitor cannot judge for themselves.
 *
 * Whole-string rather than incremental on purpose. Every caller already holds the
 * accumulator and already runs `stripModelScaffolding` over all of it once per token, so
 * this is the same shape of pass at the same cost, and it cannot disagree with itself
 * about where a block started the way a slicer that only ever sees the newest piece can.
 *
 * A trailing partial tag is held back from `said` exactly the way a half-formed code
 * fence is held back by the cleaner below: a decoder splits text where it likes, and the
 * first characters of a tag must not be painted as an answer. Nothing is lost by it,
 * because every caller rebuilds the whole display text from the accumulator on the next
 * token, and if the tail turns out to be ordinary it appears then.
 *
 * @param {string} text everything generated so far, tags and all
 * @returns {{thought: string, said: string, open: boolean}} `thought` is every closed
 *   block joined, plus an unclosed one's contents while it is still being written;
 *   `said` is the rest, in order, untrimmed, minus a tag that has only half arrived;
 *   `open` is true while a block has been started and not finished, which is how a
 *   caller tells "still thinking" from "thought, and then answered".
 */
export function splitReasoning(text) {
  const raw = String(text ?? '');
  const thought = [];
  let said = '';
  let rest = raw;
  // Which block is currently open: -1 for none, otherwise an index into REASON_OPENER,
  // kept so the opener's length is known and a partial tag can be held back against it.
  let open = -1;
  for (;;) {
    if (open < 0) {
      let at = -1;
      let which = -1;
      for (let i = 0; i < REASON_OPENER.length; i++) {
        const found = rest.indexOf(REASON_OPENER[i]);
        if (found >= 0 && (at < 0 || found < at)) { at = found; which = i; }
      }
      if (at < 0) {
        said += rest;
        break;
      }
      said += rest.slice(0, at);
      rest = rest.slice(at + REASON_OPENER[which].length);
      open = which;
      continue;
    }
    // The earliest closer of ANY name, not only the one that matches the opener.
    //
    // K2 Horizon picks its tag pair from `reasoning_effort`, and a decoder that runs out of
    // tokens or is served a template from a fork can open `<ifm|think_fast>` and close with
    // the plain `</ifm|think>`. Holding out for the paired name reads that as a block that
    // never ended, which puts the entire answer inside the thinking fold and shows the
    // visitor nothing after a long wait \u2014 the empty-reply failure, in a new costume.
    // `stripModelScaffolding` above has always let any name close any block; the split now
    // agrees with it, which is what the comment on this function promises.
    let end = -1;
    let closer = REASON_CLOSER[open];
    for (const candidate of REASON_CLOSER) {
      const found = rest.indexOf(candidate);
      if (found >= 0 && (end < 0 || found < end)) { end = found; closer = candidate; }
    }
    if (end < 0) {
      // Never closed: a model that ran out of tokens mid-reasoning leaves this, and the
      // honest reading of it is thinking that is still going rather than an answer.
      thought.push(holdBackPartialTag(rest, closer));
      break;
    }
    thought.push(rest.slice(0, end));
    rest = rest.slice(end + closer.length);
    open = -1;
  }
  return {
    thought: thought.join('\n\n').trim(),
    said: open >= 0 ? said : holdBackAnyOpener(said),
    open: open >= 0
  };
}

/**
 * The reasoning tags a text stream can think in, opener and closer kept in step:
 * Qwen3's `<think>`, and the `<thinking>` Claude and several relays use. The same
 * two spellings the cleaner above takes off an answer, listed once here so the read
 * cannot drift from the removal.
 */
// Derived from the one list above, so the cleaner and the splitter cannot disagree about
// which tags exist. Longest first for the reason given at THINK_TAGS.
const REASON_OPENER = THINK_TAGS.map(t => `<${t}>`);
const REASON_CLOSER = THINK_TAGS.map(t => `</${t}>`);

/** Drop a trailing fragment that could still grow into `tag`, the way a fence is held. */
function holdBackPartialTag(text, tag) {
  for (let len = Math.min(tag.length - 1, text.length); len > 0; len--) {
    if (text.endsWith(tag.slice(0, len))) return text.slice(0, -len);
  }
  return text;
}

/** The same hold-back, for a tail that could be the beginning of any tag we know. */
function holdBackAnyOpener(text) {
  let out = text;
  for (const tag of REASON_OPENER) {
    for (let len = Math.min(tag.length - 1, out.length); len > 0; len--) {
      if (out.endsWith(tag.slice(0, len))) { out = out.slice(0, -len); break; }
    }
  }
  return out;
}

/** Drop the last line while it could still be growing into a fence. */
function holdBackPartialFence(text) {
  const cut = text.lastIndexOf('\n');
  const tail = cut === -1 ? text : text.slice(cut + 1);
  if (!couldBecomeFence(tail)) return text;
  return cut === -1 ? '' : text.slice(0, cut + 1);
}

/**
 * True for a line that is the beginning of a fence, or is a fence missing only
 * its closing dashes. A lone `-` counts, so a bullet dash can be held back for
 * one token; that is the cheap side of never showing `--- BEGIN FI`.
 */
function couldBecomeFence(line) {
  const t = line.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!t.startsWith('-')) return false;
  return FENCE_OPENERS.some(o => o.startsWith(t) || t.startsWith(o));
}
