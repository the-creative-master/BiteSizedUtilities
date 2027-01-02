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

/**
 * The Document-mode layer — sent only while the composer's Document switch is on.
 *
 * The switch changes neither the model nor the engine; it changes what the prompt
 * asks for. A chat answer is prose for a screen. A document is a file somebody
 * keeps, so in this mode the whole answer is written as one Markdown document and
 * handed over in the `file:` fence the house rules already describe — which the
 * chat already knows how to turn into a downloadable .docx, the artifact box under
 * the answer. The two instructions are the same instruction at two strengths: the
 * house rule says wrap a file in a fence when one is asked for; this one says a
 * file is what is being asked for, and asks for the document's shape as well as
 * its fence.
 *
 * It travels only with a turn that carries it, for the reason the attached-file
 * rule above does: a small model shown a document format on every turn would
 * start wrapping ordinary answers in it.
 */
export const WAFFLE_DOCUMENT_RULE =
  'The user has asked for a document. Write the whole answer as one complete document in Markdown: a clear title heading first, headed sections, and lists or tables where they genuinely help. Wrap the entire document, and nothing else, in a single fenced block tagged file:<short-title>.docx, with no commentary before or after the block. The kitchen turns that fence into a downloadable .docx file, so what goes inside it is the document itself \u2014 headings, paragraphs and lists \u2014 and nothing addressed to the reader about the file.';

/**
 * The Agent Mode (early) layer — sent only while the backup kitchen's Agent
 * Mode switch is on.
 *
 * Like Document mode, this is a layer over the model the visitor already
 * chose, not a different model: it changes what the prompt asks for. The
 * difference is what it asks for. Document mode wants one prose file; Agent
 * Mode wants working changes. So the rule asks for complete new file contents
 * in `file:<repo-relative-path>` fences — the same fences the chat already
 * renders as downloadable artifacts — and it is unusually honest about the
 * boundary of what the model can do: it cannot commit, push, open or merge
 * anything. The kitchen's GitHub panel applies the proposed files to a branch
 * and opens the pull request only when the visitor presses the button, and
 * merges only on a second, explicit press. A model that claims otherwise is
 * inventing a tool result, so the rule forbids the claim outright.
 *
 * It travels only with a turn that carries it for the same reason the
 * document and attached-file rules do: shown on every turn, a small model
 * would start answering ordinary questions in file fences.
 */
export const WAFFLE_AGENT_MODE_RULE =
  'Agent Mode (early) is on, so work as a coding agent on the model you already are. Be brief about the plan, use only the repository context and files actually provided in this conversation, and make the smallest correct change for the task. For every file you create or change, output the complete new contents of that file in one fenced block tagged file:<repo-relative-path> (for example file:src/app.js), with nothing inside the fence except the file itself. Outside the fences, give a short summary of the change and the tests that should be run. Do not claim that you committed, pushed, opened a pull request, or merged anything: you cannot, and the kitchen applies your proposed files on GitHub only when the visitor reviews them and presses the button. If a needed file or fact is missing from the context provided, name exactly what is missing instead of inventing file contents.';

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
 * @param {boolean} vision    the message carries image attachments
 * @param {boolean} hasFile   the message carries an extracted non-image file
 * @param {object}  agent     the visitor's agent, when the chat belongs to one
 * @param {boolean} document  Document mode is on for this turn
 * @param {boolean} agentMode Agent Mode (early) is on for this turn
 *
 * The identity stays first even when an agent is speaking, and that is not an
 * oversight: `isWafflePersona` below recognises our prompts by their opening, and
 * the server uses that to decide whether the visitor's language still has to be
 * asked for. An agent renames the assistant; it does not get to make the kitchen's
 * own prompts unrecognisable to itself.
 */
export function buildWaffleSystemPrompt({ vision = false, hasFile = false, agent = null, document = false, agentMode = false } = {}) {
  return [
    WAFFLE_IDENTITY,
    vision ? WAFFLE_VISION_RULE : '',
    ...WAFFLE_HOUSE_RULES,
    agentPromptBlock(agent),
    agentMode ? WAFFLE_AGENT_MODE_RULE : '',
    hasFile ? WAFFLE_ATTACHED_FILE_RULE : '',
    document ? WAFFLE_DOCUMENT_RULE : '',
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
 * Every spelling in the wild, longest first — and the order is load-bearing.
 *
 * K2 Horizon is what made the list grow. Its card documents `<ifm|think>` as the
 * reasoning block, with `<ifm|think_fast>` and `<ifm|think_faster>` as the shorter
 * effort spellings beside it, and a plain `<ifm|think>` is a prefix of both. In
 * `splitReasoning` the opener search keeps the *earliest* match and, on a tie at
 * the same index, the first entry in this list — so the longer tags have to be
 * listed first, or a fast block is read as a plain one, its closer is searched
 * for in the wrong spelling, never found, and the whole answer is swallowed as
 * thinking. That empty-reply failure is already on this kitchen's record once;
 * it is not one to arrange a second time.
 *
 * The cleaner below derives both of its expressions from this one list for the
 * same reason the splitter's pair does: a tag the cleaner knows and the splitter
 * does not (or the other way round) is a tag that either reaches the screen or
 * eats an answer, depending on which half got it wrong.
 *
 * Note the pipe. The tag names contain one, and in a regular expression a pipe
 * is an alternation, so `THINK_ALT` escapes it rather than letting `ifm` and
 * `think` become two separate alternatives that match half a tag.
 */
export const THINK_TAGS = ['ifm|think_faster', 'ifm|think_fast', 'ifm|think', 'thinking', 'think'];
const THINK_ALT = THINK_TAGS.map(t => t.replace(/\|/g, '\\|')).join('|');
const CLOSED_THINK = new RegExp(`<(${THINK_ALT})>[\\s\\S]*?</(?:${THINK_ALT})>[\\s]*`, 'g');
const OPEN_THINK = new RegExp(`<(${THINK_ALT})>[\\s\\S]*$`);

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
  // because the closer that ends it has to be the one that matches the tag that started it.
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
    const closer = REASON_CLOSER[open];
    const end = rest.indexOf(closer);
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
 * Qwen3's `<think>`, the `<thinking>` Claude and several relays use, and the
 * `<ifm|think>` family K2 Horizon writes. The same spellings the cleaner above
 * takes off an answer, listed once in `THINK_TAGS` so the read cannot drift
 * from the removal.
 */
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

/* ------------------------------------------------------------------ *
 * The thinking cap
 *
 * A reasoning model can spend a whole reply budget thinking and hand back
 * nothing to read — the fold fills, the spinner turns, and the answer the
 * visitor asked for never arrives. The cap here does not stop the response
 * (an empty bubble with a note saying the model thought too long is worse
 * than either a longer wait or a shorter thought). What happens when the
 * cap is crossed, in `streamWaffleChat`, is: that attempt is stopped, and
 * the same turn continues on the same step with the nudge below appended
 * to the message list the model is shown. The nudge is internal in both
 * senses that matter — it is never painted as a message the visitor sent,
 * and it is never written to the stored transcript — so what is on screen
 * stays exactly the conversation the visitor had, plus an answer.
 *
 * 4,000 characters is the size of a whole thought from a normal turn, and
 * it is not a new number invented for this: it is the ceiling the store
 * already keeps reasoning under (`REASONING_STORE_MAX` in waffle-ai.js),
 * so a thought longer than what the kitchen would keep is also a thought
 * longer than it needs. Past it, a small model is usually not getting
 * closer to an answer; it is circling, and a nudge costs one restart
 * against the rest of a reply budget spent thinking.
 * ------------------------------------------------------------------ */

/** How much thinking one attempt may do before it is nudged to answer. */
export const THINKING_CAP_CHARS = 4000;

/** The internal instruction a capped turn continues with. Sent, never shown. */
export const THINKING_NUDGE_TEXT =
  'You are thinking for too long, please tell me your answer or response';

/**
 * True when a cumulative thought has grown past the cap.
 *
 * The caller compares against the thought it was handed — every engine
 * reports the whole thought so far, not a delta — and the caller also owns
 * the other half of the condition (that no answer text has arrived yet),
 * because only the caller can see the tokens.
 */
export function thinkingCapExceeded(thought) {
  return String(thought ?? '').length > THINKING_CAP_CHARS;
}

/**
 * The message list a capped turn continues with: the visitor's list, plus
 * the nudge as one more user turn at the end.
 *
 * A user turn rather than a system line, because that is the one shape
 * every engine and every BYOK wire format here can be handed without a
 * special case — the same reason the prompt assembly elsewhere puts the
 * current message where a reader expects a message. The input list is
 * copied, not appended to: the visitor's own list is also the transcript
 * source, and the nudge must not be able to reach it.
 */
export function withThinkingNudge(messages) {
  return [...(Array.isArray(messages) ? messages : []), { role: 'user', content: THINKING_NUDGE_TEXT }];
}
