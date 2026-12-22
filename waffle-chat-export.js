/**
 * One conversation, as one HTML file you can read.
 *
 * Waffle AI could already hand out a chat as JSON, an agent list as JSON, one
 * answer as .docx or .md, and a picture as .png. What it could not hand out was
 * the thing most people mean by "save this chat": a file that opens into the
 * conversation, reads like it, and needs nothing installed to do it. JSON is an
 * archive and .docx is one bubble.
 *
 * The download itself goes through `saveStandaloneFile()` in standalone.js — the
 * same function every utility's "one HTML file" button uses — so this repository
 * has one implementation of "make a blob, click an anchor, revoke the URL" rather
 * than two that can drift, and the leak that implementation was fixed for (an
 * object URL left alive for the life of the page) stays fixed here.
 *
 * What is exported is the conversation and not the kitchen, and that is a
 * deliberate choice rather than a shortcut. A downloaded copy of Waffle AI is the
 * exact case standalone.js already documents as not working: everything it runs
 * is fetched at the moment it is used — GGUF weights, the ORT wasm, the loader —
 * and a file opened from a memory stick has no origin to fetch any of it from.
 * The only engine that would survive the trip is a key of your own talking to its
 * provider over the network, which is a narrow thing to build a button around and
 * a disappointing thing to find out after the download. A transcript needs no
 * runtime at all, so it works from `file:` the first time, on every device.
 *
 * Two rules the document is built around, both because a download outlives the
 * page that made it and gets shared:
 *
 *   - It carries no script. Not "no script we wrote" — none, and no event
 *     attributes either. A transcript has nothing to run, and a file with nothing
 *     runnable in it cannot fetch, cannot phone home, and cannot be a way to put
 *     something into a reader's browser. tests/waffle-chat-export.test.js asserts
 *     that against the built document rather than trusting this comment.
 *
 *   - It never adds a key. The key of your own that is answering lives in this
 *     browser's storage and is not read here at all. What is written down is the
 *     label the chat was already showing — provider and model — which is not a
 *     secret and is the part worth keeping, because "answered by your key" and
 *     "answered by a 0.6B model on this device" are different claims about the
 *     same words. If a key was *typed into the conversation*, that is your text:
 *     quietly editing somebody's words is worse than keeping them, so it is kept
 *     and the file says so at the top instead of hiding it.
 */
import { formatBytes, isoDay } from './standalone.js';

/** What the file is called before the day is stamped on it. */
export const TRANSCRIPT_PREFIX = 'waffle-ai-chat';

/** The class the document hangs everything off, so a test can find the root. */
export const TRANSCRIPT_CLASS = 'waffle-transcript';

export const TRANSCRIPT_REFUSALS = {
  empty: 'There is nothing to save yet — this file is the conversation, and it has not started.',
  noText: 'Nothing in this chat has words in it yet, so there is nothing to write into a file.'
};

/** How long a first question may be before it stops being a title. */
export const TITLE_MAX = 60;

/** Escape text for a document that must not be able to run anything. */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The plain words inside a piece of markup the chat built for the screen.
 *
 * The per-turn runtime note is stored as HTML because that is what the bubble
 * renders. Re-escaping it into a transcript would write `&lt;strong&gt;` into a
 * file somebody is meant to read, and keeping it as markup would mean the
 * transcript carries tags this module did not write — so the tags come off and
 * the words stay.
 */
export function stripMarkup(html) {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The text of one message, the way the screen shows it.
 *
 * `displayContent` wins when it is there: that is the field the chat fills in
 * when what was sent and what should be read back are different — an `/imagine`
 * turn sends a prompt and shows "🎨 Generate (model): prompt". Content arrives as
 * a string or as a list of blocks, and both are normal.
 */
export function turnText(message) {
  if (!message) return '';
  if (typeof message.displayContent === 'string' && message.displayContent.trim()) return message.displayContent;
  const c = message.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) {
    return c
      .map(part => (typeof part === 'string' ? part : (part && typeof part.text === 'string' ? part.text : '')))
      .join('\n');
  }
  return '';
}

/**
 * True when a piece of the conversation looks like a key somebody pasted.
 *
 * Deliberately a shape check and not a provider list: the shapes below are what
 * keys look like, and a key this does not recognise is still the visitor's own
 * text, kept exactly as typed. Missing one is a weaker warning, not a wrong file.
 */
export function looksLikeKey(text) {
  const s = String(text ?? '');
  return /\b(sk|pk|rk|ak)-[A-Za-z0-9_-]{16,}\b/.test(s)
    || /\bAIza[0-9A-Za-z_-]{20,}\b/.test(s)
    || /\bghp_[A-Za-z0-9]{20,}\b/.test(s)
    || /\bhf_[A-Za-z0-9]{20,}\b/.test(s)
    || /\bxai-[A-Za-z0-9]{20,}\b/.test(s);
}

/**
 * The messages worth writing down, in order.
 *
 * Dropped: system messages (nobody said them), the greeting the chat opens with
 * (it is the kitchen talking, not the conversation), and anything with no words
 * and no picture in it — a stopped turn, a placeholder. A picture is kept as a
 * turn with a line saying a picture was drawn, because the alternative is a file
 * that silently drops half of what happened.
 */
export function transcriptTurns(messages) {
  const turns = [];
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || m.role === 'system' || m.isWelcome) continue;
    const text = turnText(m).trim();
    const pictures = m.imageResult ? 1 : 0;
    if (!text && !pictures) continue;
    turns.push({
      who: m.role === 'user' ? 'you' : 'ai',
      label: m.role === 'user' ? 'You' : String(m.authorLabel || 'Waffle AI'),
      // The note the bubble carries, as words: what answered, and whether what
      // answered was a fallback rather than the model that was asked for.
      answeredBy: m.role === 'user' ? '' : stripMarkup(m.runtimeNote),
      text,
      pictures,
      imagePrompt: typeof m.imagePrompt === 'string' ? m.imagePrompt : ''
    });
  }
  return turns;
}

/** Whether there is anything to save at all — what the button's visibility reads. */
export function hasTranscript(messages) {
  return transcriptTurns(messages).length > 0;
}

/** The title, taken from the first thing the visitor actually said. */
export function transcriptTitle(turns, fallback = 'A chat with Waffle AI') {
  const first = turns.find(t => t.who === 'you' && t.text);
  if (!first) return fallback;
  const line = first.text.replace(/\s+/g, ' ').trim();
  if (line.length <= TITLE_MAX) return line;
  // Cut at a word, the same way the report URL does: a title that ends mid-word
  // reads as a mistake rather than as a length limit.
  const clipped = line.slice(0, TITLE_MAX);
  const at = clipped.lastIndexOf(' ');
  return (at > TITLE_MAX / 2 ? clipped.slice(0, at) : clipped).trimEnd() + '…';
}

/**
 * What the file is not. Said in the file, at the top, rather than in a tooltip.
 *
 * A download is read later, by somebody who was not in the room for it, and every
 * one of these lines is a thing that person would otherwise assume.
 */
export function transcriptCaveats({ turns, keyed = false } = {}) {
  const pictures = turns.reduce((n, t) => n + (t.pictures || 0), 0);
  return [
    'This is the conversation and nothing else: no script, no styles fetched from anywhere, no way for the file to ask this site or anybody else for anything.',
    keyed
      ? 'Something in this conversation looks like a key or a token. It is written here exactly as it was typed, because quietly editing your words is worse than keeping them — take it out before this file goes anywhere.'
      : 'No key is in this file. The one answering, if there is one, stays in this browser\'s storage and is never read here; what is written down is the label the chat showed.',
    'The markdown is kept as it was written rather than rendered. A file that renders your words is a file that has to run something to do it.',
    pictures > 0
      ? `${pictures === 1 ? 'A picture was' : `${pictures} pictures were`} drawn in this chat and ${pictures === 1 ? 'it is' : 'they are'} not in this file: each one is a blob this page made, and a transcript that embedded them would be larger than the chat by more than the chat is worth. The turn says where one was.`
      : '',
    'What answered is named per turn when the chat knew. A long conversation can be answered by more than one model — a fallback, a switched pick, a key added halfway — and each turn says which.'
  ].filter(Boolean);
}

const STYLE = `
:root { color-scheme: light dark; }
body { margin: 0; padding: 24px 16px 64px; background: #fbf7ef; color: #23201a;
  font: 16px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.${TRANSCRIPT_CLASS} { max-width: 46rem; margin: 0 auto; }
h1 { font-size: 1.5rem; margin: 0 0 4px; line-height: 1.3; }
.when { margin: 0 0 16px; color: #6c6455; font-size: .9rem; }
.caveats { margin: 0 0 28px; padding: 12px 14px 12px 30px; background: #fff; border: 1px solid #e6dcc8;
  border-radius: 10px; font-size: .85rem; color: #4a4437; }
.caveats li { margin: 0 0 6px; }
.caveats li:last-child { margin-bottom: 0; }
.turns { list-style: none; margin: 0; padding: 0; }
.turn { margin: 0 0 20px; padding: 14px 16px; background: #fff; border: 1px solid #e6dcc8; border-radius: 12px; }
.turn.you { background: #f3ecdc; }
.turn h2 { margin: 0 0 2px; font-size: .8rem; letter-spacing: .04em; text-transform: uppercase; color: #8a6a2f; }
.turn.you h2 { color: #4c6a8a; }
.answered { margin: 0 0 8px; font-size: .8rem; color: #6c6455; }
.text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.picture { margin: 8px 0 0; font-size: .85rem; color: #6c6455; font-style: italic; }
footer { margin-top: 32px; font-size: .8rem; color: #6c6455; }
@media print { body { background: #fff; padding: 0; } .turn, .caveats { break-inside: avoid; } }
@media (prefers-color-scheme: dark) {
  body { background: #17150f; color: #ece6d8; }
  .turn, .caveats { background: #201d16; border-color: #38322a; }
  .turn.you { background: #232a33; }
  .when, .answered, .picture, footer { color: #a89e8b; }
}`;

/**
 * The whole document, as a string.
 *
 * Built from scratch rather than from a template in the page, for the reason
 * standalone.js gives for doing the same thing: a document that is handed out is
 * the one place anything copied into it will be kept, so what is in it is decided
 * here and asserted by a test, not inherited.
 */
export function transcriptDocument({
  title,
  made = '',
  turns = [],
  caveats = [],
  generator = 'Bite-Sized Utilities — Waffle AI'
} = {}) {
  const head = `<h1>${esc(title)}</h1>`
    + `<p class="when">Saved ${esc(made || 'today')} · ${turns.length} turn${turns.length === 1 ? '' : 's'}`
    + ` · ${turns.filter(t => t.who === 'you').length} from you</p>`;

  const list = turns.map(t => {
    const answered = t.answeredBy ? `<p class="answered">${esc(t.answeredBy)}</p>` : '';
    const picture = t.pictures
      ? `<p class="picture">🎨 A picture was drawn here${t.imagePrompt ? ` — “${esc(t.imagePrompt)}”` : ''}. Pictures are not in this file.</p>`
      : '';
    return `<li class="turn ${t.who === 'you' ? 'you' : 'ai'}">`
      + `<h2>${esc(t.label)}</h2>${answered}`
      + `<div class="text">${esc(t.text)}</div>${picture}</li>`;
  }).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${esc(generator)}">
<title>${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main class="${TRANSCRIPT_CLASS}">
<header>
${head}
<ul class="caveats">
${caveats.map(c => `<li>${esc(c)}</li>`).join('\n')}
</ul>
</header>
<ol class="turns">
${list}
</ol>
<footer>Written by Waffle AI's save button. Nothing in this file runs, and nothing in it was fetched.</footer>
</main>
</body>
</html>
`;
}

/** `waffle-ai-chat-2026-12-22.html` — the day it was saved, not the day it happened. */
export function transcriptFilename(now = new Date()) {
  const day = isoDay(now);
  return day ? `${TRANSCRIPT_PREFIX}-${day}.html` : `${TRANSCRIPT_PREFIX}.html`;
}

/** The line a button can show, in the shape `describeStandaloneBuild` uses. */
export function describeTranscriptBuild(build) {
  if (!build?.ok) return build?.note || TRANSCRIPT_REFUSALS.empty;
  return `${build.filename} · ${build.sizeLabel} · ${build.turns} turn${build.turns === 1 ? '' : 's'}, no script, no key`;
}

/**
 * Build the file. Shaped like `buildStandaloneFile`'s answer — `ok`, `html`,
 * `bytes`, `sizeLabel`, `filename`, `caveats` — so `saveStandaloneFile()` takes it
 * without knowing which of the two made it.
 *
 * Every input is a parameter. The clock, the agent's name and what is answering
 * all arrive from the caller, which is the only reason any of this can be tested
 * without a browser, a chat window or a model.
 */
export function transcriptBuild(messages, {
  now = new Date(),
  agentName = ''
} = {}) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { ok: false, note: TRANSCRIPT_REFUSALS.empty };
  }
  const turns = transcriptTurns(messages);
  if (turns.length === 0) return { ok: false, note: TRANSCRIPT_REFUSALS.noText };

  const keyed = turns.some(t => looksLikeKey(t.text));
  const caveats = transcriptCaveats({ turns, keyed });
  const title = transcriptTitle(turns, agentName ? `A chat with ${agentName}` : 'A chat with Waffle AI');
  const made = isoDay(now);

  // What answered is per turn and comes off the messages, which is where the chat
  // put it. Nothing here asks what would answer *now*: a visitor who switched model
  // or saved a key halfway through would get a header naming a model that never saw
  // the conversation, which is worse than a header that names none.
  const html = transcriptDocument({ title, made, turns, caveats });
  const bytes = new TextEncoder().encode(html).length;
  return {
    ok: true,
    html,
    bytes,
    sizeLabel: formatBytes(bytes),
    filename: transcriptFilename(now),
    caveats,
    turns: turns.length,
    keyed,
    pictures: turns.reduce((n, t) => n + (t.pictures || 0), 0)
  };
}
