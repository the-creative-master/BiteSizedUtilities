import { backupDoorMatches, openBackupKitchenDoor, BACKUP_DOOR_FILE } from './backup-door.js';
import { appVersionLabel } from './app-version.js';
import { buildWaffleSystemPrompt, splitReasoning, stripModelScaffolding, thinkingCapExceeded, withThinkingNudge } from './waffle-persona.js';
import { waffleMascotSVG } from './icons-25d.js';
import { playPop, playBoing, playSquish, playSparkle } from './sfx.js';
import { copyToClipboard } from './ui-kit.js';
import { createDocxBlob, extractFilePayload, triggerFileDownload } from './file-tools-client.js';
import {
  parseAgentFilePlan, linkGitHub, fetchRepoContext, createAgentPullRequest,
  mergeAgentPullRequest, loadGitHubAgentLink, saveGitHubAgentLink, clearGitHubAgentLink
} from './waffle-github-agent.js';
import { saveStandaloneFile } from './standalone.js';
import { transcriptBuild, hasTranscript } from './waffle-chat-export.js';
import {
  openChatStore, createChatStore, makeThread, titleFrom, UNTITLED, MAX_THREADS, parseExport, importThreads
} from './waffle-chat-store.js';
import {
  openAgentStore, createAgentStore, agentById, agentFace, agentHasPrompt, threadClaim,
  makeAgentId, parseAgentExport, importAgents, WAFFLE_AGENT, MAX_AGENTS, AGENT_NAME_MAX,
  AGENT_INSTRUCTIONS_MAX, AGENT_AVATAR_PX, AGENT_AVATAR_BUDGET, AGENT_EMOJI_PRESETS, AGENT_COLOR_PRESETS
} from './waffle-agents.js';
import {
  BYOK_PROVIDERS, BYOK_MAX_TOKENS,
  loadByok, saveByok, withEntry, withoutEntry, heldKeys, entryIsUsable,
  byokProvider, sanitizeByokEntry, resolveByokSelection, byokModelId, parseByokModelId,
  maskApiKey, redactSecrets, checkApiKey, checkBaseUrl,
  listByokModels, streamByokChat, classifyByokFailure, byokBaseUrlEditable
} from './waffle-byok.js';
import {
  TEXT_MODELS,
  DEFAULT_TEXT_MODEL_ID,
  streamBrowserChat,
  streamWllamaChat,
  streamWebgllmTurn,
  getSelectedTextModel,
  setSelectedTextModel,
  setCustomTextModel,
  getCustomTextModel,
  menuTextModels,
  getAgentsUseKey,
  setAgentsUseKey,
  getSelectedImageModel,
  setSelectedImageModel,
  getSelectedExecutionMode,
  getSmartPromptEnabled,
  getAiTemperature,
  defaultReplyTokens,
  detectDeviceDiagnostics,
  rankBrowserAttempts,
  visionRoutes,
  runtimeStepAvailable,
  isFallbackOrderCustom,
  OS_CHOICES,
  getDeclaredOS,
  setDeclaredOS,
  clearDeclaredOS,
  AI_DISCLAIMER_TEXT,
  AI_WARNING_SHORT,
  AI_OPEN_WEIGHTS_WARNING,
  aiWarningsFor,
  recommendedTextModels,
  clearCustomTextModel,
  classifyAiFailure,
  summarizeAiFailures,
  fetchModelSourceFacts,
  describeModelSourceFacts,
  modelSourceFixAdvice,
  reconcileAiFailureWithFacts,
  HF_DIAG_TIMEOUT_MS,
  runBrowserInference,
  markInferenceBeat,
  markInferenceToken
} from './waffle-browser-ai.js';
import { webgllmCanRun } from './waffle-webgllm.js';
import { memoryPromptBlock, rememberFromText } from './waffle-memory.js';
import {
  resolveImageModel,
  isRetiredImageModel,
  detectImageCapabilities,
  generateWaffleImage,
  humanDuration,
  screenLockState,
  releaseImageEngine,
  getCustomImageModel,
  setCustomImageModel,
  CUSTOM_IMAGE_MODEL_ID,
  IMAGE_GEN_NO_WEBGPU
} from './waffle-image-gen.js';
import { searchHfModels, readShopPage, shopRowDetail, SHOP_KINDS, shopKind, SHOP_SORTS, SHOP_JOB_LABELS, shopJobOf, sortShopRows } from './ai-model-shop.js';
import { issueUrlFor, REPORT_MAX_CHARS } from './ai-model-report.js';
import { telLog, telWarn, telNow, elapsedMs } from './waffle-telemetry.js';

const STARTER_PROMPTS = [
  '/imagine a cozy golden waffle bakery at sunrise',
  'Make a .docx study guide on photosynthesis',
  'Write a Python binary search with examples',
  'Summarize my uploaded file in bullet points'
];

const WELCOME_MSG = {
  role: 'assistant',
  isWelcome: true,
  // Slimmed in 1.3 TVBR 2. This bubble used to open the conversation with a
  // nine-model menu, a list of attachable file types and the whole 887-character
  // device disclaimer — several screens to scroll past before the first question,
  // and the model names went stale with every release. The menu lives in Settings,
  // the disclaimer lives behind the device pill, and this is a greeting again.
  content: [
    'Hey there, kitchen friend! I’m **Sir Waffle**, your **Waffle AI** assistant.',
    '',
    'Ask me anything, attach a file, `/search` the web, or `/imagine` a picture. Models and fallbacks are in ⚙ **Settings**, and the device pill in the header says what this hardware can run.'
  ].join('\n')
};

const LANG_EXT = {
  python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts',
  html: 'html', css: 'css', json: 'json', sql: 'sql', bash: 'sh', sh: 'sh',
  markdown: 'md', md: 'md', csv: 'csv', yaml: 'yml', yml: 'yml', xml: 'xml',
  ruby: 'rb', php: 'php', rust: 'rs', go: 'go', java: 'java', cpp: 'cpp', c: 'c'
};

let overlayEl = null;
let lockedEl = null;
let messages = [WELCOME_MSG];
let attachments = [];
let isGenerating = false;
let activeAbort = null;
/** One-second redraw of the image run's elapsed clock. See `runImageGeneration`. */
let progressTicker = null;
let modelState = { preCached: false, loaded: false, loading: false, serverReachable: null, available: [] };

/**
 * A conversation is no longer just a variable that dies with the tab.
 * `chatThread` is the one being edited right now, `chatThreads` is the rail's
 * view of everything kept, `chatStore` is whichever storage the browser
 * allowed us (IndexedDB, localStorage, or plain memory), and `chatSaving` is
 * what the header pill reports — because a chat that failed to save must not
 * look like one that saved.
 */
let chatStore = null;
let chatThread = null;
let chatThreads = [];
let chatSaving = 'idle';
let railOpen = false;
let persistTimer = 0;

/**
 * Agents, and the two pieces of state that make them do something.
 *
 * `agents` is the visitor's own list. Sir Waffle is not in it: he is what a chat
 * belongs to when it belongs to nobody, which is why a thread with no `agentId` is
 * his and why nothing here has to migrate a chat saved before agents existed.
 *
 * Who a conversation is *with* lives on the thread, not in a variable here, and
 * that is the whole design. `chatThread.agentId` is what the system prompt reads,
 * so an open conversation keeps its agent no matter what the rail is filtered to —
 * picking a different agent to look at cannot retroactively change who answered
 * the chat on screen. What the selection decides is narrower and more honest:
 * which agent a *new* chat is stamped with, and which chats the rail shows.
 *
 * `railAgentFilter` is `'all'`, `''` for Sir Waffle, or an agent id. Empty string
 * rather than null because it has to survive a `data-*` attribute round trip, and
 * it cannot collide with an id: every id starts with `agent-`.
 *
 * `editingAgent` holds the draft the editor panel is working on, or `NEW_AGENT` for
 * one that does not exist yet, or null when the panel is closed. Keeping the draft
 * in state rather than reading the inputs on save means the panel can be
 * re-rendered — after picking a face, say — without losing what was typed.
 */
let agentStore = null;
let agentStoreDegraded = false;
let agents = [];
let railAgentFilter = 'all';
let editingAgent = null;
const NEW_AGENT = Symbol('new-agent');

/**
 * The local llama.cpp server only hosts the models in SERVER_MODELS, so when a
 * browser-only model is selected and the chain wants a server attempt, this is
 * what it asks for. Named once because the swap is worth being explicit about:
 * `report()` flags it via `swapped`, so a reply can say which model answered.
 */
const SERVER_FALLBACK_ID = 'qwen2.5-1.5b';
let codeArtifacts = [];
/**
 * Where each rendered bubble's artifacts begin in `codeArtifacts`, by message
 * index. The markdown formatter numbers a code box by its position in the whole
 * thread, so a paint that rebuilds one bubble on its own can only keep the
 * buttons in every *earlier* bubble pointing at the right entry if it knows
 * where the tail it is allowed to replace begins.
 */
let feedArtifactBase = [];
let imageMode = false;
let documentMode = false;
/**
 * Agent Mode (early) — backup kitchen only, and a layer over the chosen model
 * exactly as Document mode is: while it is on, the persona gains the coding
 * agent rule and the turn carries linked-repo context. It is never even
 * rendered on the public page (see buildOverlay), and `agentModeOn` in
 * sendMessage re-checks `isBackupBuild()` so the flag alone can never smuggle
 * it across. The GitHub link (token included) lives in session storage via
 * waffle-github-agent.js; this copy is the tab's working state.
 */
let agentMode = false;
let githubAgentLink = loadGitHubAgentLink();
let githubAgentBusy = false;

/**
 * What the kitchen is doing right now, in the words the chain last used.
 *
 * Held here rather than on the message because a thread is persisted, and a field
 * that only means something for the length of one turn has no business being written
 * into somebody's saved conversation. Cleared in the same `finally` that stops the
 * generation, so it can never be read as the state of a turn that is over.
 */
let liveThinking = '';

/**
 * What the current turn has actually done so far, one entry per phase, newest last.
 *
 * `liveThinking` is a headline and this is the working under it. They used to be the
 * same string, which is what made the bubble a second copy of the badge in the corner:
 * two places saying one thing, and neither of them able to say anything a single
 * sentence can hold. Waiting for a model on this device is not one event — it is
 * choosing an engine, fetching weights, starting a runtime, and then a reply — and a
 * visitor who is told only the newest of those cannot tell a slow download from a
 * stalled one.
 *
 * Module scope for the same reason `liveThinking` is: a thread is persisted, and a list
 * of steps from last Tuesday read out of somebody's saved conversation would be a claim
 * about a turn that is long over. Cleared in the same `finally`.
 */
let liveSteps = [];

/**
 * How many steps one bubble will list before the oldest start dropping off.
 *
 * Generous enough that three engines failing in a row and a fourth answering still fits
 * — that is the case where the working matters most, because "it answered" is not an
 * explanation of a twenty-second wait — and short enough that the bubble cannot grow
 * past the reply it is standing in for.
 */
const LIVE_STEPS_MAX = 12;

/**
 * Records one thing the engine just said it is doing.
 *
 * Consecutive reports of the *same state* replace the last step rather than adding one,
 * and that is not tidiness: a download reports its progress once per percentage point,
 * so appending would put a hundred near-identical lines between the visitor and the
 * answer. What they get instead is one line that counts up, which is the same thing the
 * badge does — the list is for the phases, not for the percentages.
 */
function recordStep(state, detail) {
  const text = String(detail ?? '').trim();
  if (!text) return;
  const last = liveSteps[liveSteps.length - 1];
  if (last && last.state === state && !last.done) {
    last.detail = text;
    return;
  }
  liveSteps.push({ state: String(state || 'working'), detail: text, done: false });
  if (liveSteps.length > LIVE_STEPS_MAX) liveSteps.splice(0, liveSteps.length - LIVE_STEPS_MAX);
}

let webSearchMode = false;
let imageCaps = { hasWebGPU: false, hasF16: false, mode: '', threads: 1, quotaOK: null };
let deviceDiag = { hasWebGPU: false, isOldIOS: false, hasRisk: true, summaryLabel: 'Checking device…' };

/**
 * Waffle AI is paused in the public build.
 *
 * Open-source models in the browser turned into an endless stream of device,
 * driver, memory and runtime bugs: models that download perfectly and then
 * refuse to build a session, WebGPU adapters that abort the whole runtime,
 * hosts with no cross-origin isolation. Rather than ship a feature that works
 * on one machine in ten, every AI surface is switched off behind this one flag
 * — the Sir Waffle chat, CodeHub's AI Error Diagnostics, and the AI writing
 * helpers in English & Languages. Nothing half-works and nothing quietly
 * guesses.
 *
 * `backup.html` puts `data-backup="1"` on <html>, which turns all of it back on.
 * The gate is deliberately page-scoped rather than a stored preference, so the
 * public kitchen can never leak AI back in from a stale localStorage value.
 * Nothing in the public UI advertises that page or how to reach it.
 */
export const WAFFLE_AI_LOCK_MESSAGE = 'I apologize for the inconvenience but WaffleAI isn\u2019t available due to countless bugs with open-source AI models. We will make it available in a later update.';

// The page-scoped build flag lives in build-mode.js so the changelog and the
// art studio can read it without importing the AI stack. Imported *and*
// re-exported: `export ... from` alone would leave the name unbound in this
// module, and isWaffleAiLocked() below reads it.
import { isBackupBuild } from './build-mode.js';
export { isBackupBuild };
import { feedbackUrlFor, kitchenFactsFor } from './kitchen-feedback.js';

/**
 * 1.2 put Waffle AI back in the main kitchen. The pause was never about the
 * feature being unwanted: it was about the runtimes underneath it claiming
 * devices they could not run on, and that is the part the diagnostics, the
 * stall watchdog and the honest failure reports have now fixed.
 *
 * The backup kitchen stays, and stays different — same tools, test switches on,
 * which is where new AI behaviour gets tried before it lands here. Every locked
 * surface still reads this one function, so a future release can pause the
 * feature again by changing one line rather than hunting for the places.
 */
export function isWaffleAiLocked() {
  return false;
}

/**
 * Whether this kitchen keeps conversations.
 *
 * It used to read `isBackupBuild()`, which gave the public kitchen a single pane
 * and one unsaved conversation that died with the tab, while the backup kitchen
 * had the two-pane panel: a rail of saved threads, export and import, and a
 * conversation you could come back to. That asymmetry was the whole difference
 * between the two AI surfaces, and it was not a difference anybody outside the
 * test kitchen could act on.
 *
 * One function, read by both the markup and the store, so the two cannot
 * disagree about which kitchen they are in — a rail that renders with no store
 * behind it, or a store writing chats nobody can open, would each be worse than
 * neither. That is the same discipline the image pause and the AI lock use.
 *
 * Deliberately *not* the model menu. `offeredModelIds()` in waffle-browser-ai.js
 * still reads the build flag on its own, so the four models above 1.7B stay in
 * the test kitchen where their repository paths can be checked before anybody is
 * asked to download them. Bringing the rail over does not bring them with it,
 * and a test asserts the two flags did not get merged.
 *
 * Everything saved stays on the device: the store is IndexedDB with a
 * localStorage fallback, and nothing is uploaded anywhere.
 */
export function keepsChatHistory() {
  return true;
}

/**
 * Thrown for a model the table reserves but the kitchen cannot fetch yet.
 *
 * `arrivesIn` on a TEXT_MODELS entry is what marks one. **No entry carries it
 * today**, and that is a change rather than an oversight: this error is what kept
 * CodeHub's AI Error Helper silently dead for four releases. The helper was pinned
 * to a reserved model, this throw deliberately bypasses the classifier, the source
 * report and the retry chain — because those exist for models that are real and
 * did not load, and running them here would report a 404 from a repository nobody
 * has as though the kitchen had broken something — and nothing was allowed to
 * substitute for it. Every part of that was correct on its own. Together they made
 * a feature that said nothing at all, next to a toggle that stayed on.
 *
 * So the machinery stays, and the reservation does not: a caller can still catch
 * this by name and say "not yet" in its own words, but a surface that depends on a
 * model now has to depend on one that exists.
 */
export class WaffleModelPendingError extends Error {
  constructor(cfg) {
    super(`${cfg?.label || 'That model'} is not in the kitchen yet — it arrives in ${cfg?.arrivesIn || 'a later update'}.`);
    this.name = 'WaffleModelPending';
    this.modelId = cfg?.id || null;
    this.label = cfg?.label || null;
    this.arrivesIn = cfg?.arrivesIn || 'a later update';
  }
}

/** The notice a surface shows for a model that has been promised, not shipped. */
export function waffleModelPendingNoticeHTML(cfg) {
  const label = esc(cfg?.label || 'That model');
  const when = esc(cfg?.arrivesIn || 'a later update');
  return `
    <div class="waffle-ai-locked-note">
      <span class="waffle-ai-locked-icon" aria-hidden="true">🕒</span>
      <p class="waffle-ai-locked-copy">${label} arrives in ${when}. Nothing else is substituted for it, so there is no answer here yet.</p>
    </div>`;
}

/** Thrown by every AI entry point while paused, so callers can tell "locked" apart from "failed". */
export class WaffleAiLockedError extends Error {
  constructor(message = WAFFLE_AI_LOCK_MESSAGE) {
    super(message);
    this.name = 'WaffleAiLocked';
  }
}

/** The one notice every locked AI surface shows. */
export function waffleAiLockedNoticeHTML() {
  return `
    <div class="waffle-ai-locked-note">
      <span class="waffle-ai-locked-icon" aria-hidden="true">🔒</span>
      <p class="waffle-ai-locked-copy">${esc(WAFFLE_AI_LOCK_MESSAGE)}</p>
    </div>
  `;
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function splitFencedSegments(raw) {
  const lines = String(raw || '').split('\n');
  const segments = [];
  let textBuf = [];
  let inFence = false;
  let fenceTag = '';
  let codeBuf = [];

  const flushText = () => {
    if (textBuf.length) {
      segments.push({ type: 'text', text: textBuf.join('\n') });
      textBuf = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!inFence) {
      if (trimmed.startsWith('```')) {
        flushText();
        inFence = true;
        fenceTag = trimmed.slice(3).trim();
        codeBuf = [];
      } else {
        textBuf.push(line);
      }
    } else {
      if (trimmed === '```') {
        segments.push({ type: 'fence', tag: fenceTag, code: codeBuf.join('\n'), closed: true });
        inFence = false;
        fenceTag = '';
        codeBuf = [];
      } else {
        codeBuf.push(line);
      }
    }
  }

  if (inFence) {
    segments.push({ type: 'fence', tag: fenceTag, code: codeBuf.join('\n'), closed: false });
  }
  flushText();
  return segments;
}

/**
 * The chat bubble can read maths.
 *
 * A model asked to solve for x answers in LaTeX, because that is what its training data
 * looks like when nobody tells it otherwise, and the bubble used to print the source:
 * `\(\begin{aligned} 8x + 3 &= 23 \\ \end{aligned}\)` arrived on screen as exactly that, with
 * the backslashes, the braces and the ampersands. The complaint was not new.
 *
 * So this is a renderer for the subset a chat model actually emits, written here rather than
 * vendored from KaTeX, for three reasons worth stating: this kitchen runs offline on a phone
 * and a font package is not a thing it can fetch mid-answer; the entry chunk is measured in
 * bytes by `tests/boot-path-weight.test.js`, and KaTeX is roughly two hundred and fifty of
 * them before its CSS; and a chat reply needs 1.4.8.5 — fractions, powers, roots, Greek,
 * aligned lines and a box around the answer — not a typesetting engine.
 *
 * What it does not do is pretend. Anything it does not recognise is left visible in the
 * markup rather than dropped, so an unsupported construct looks like the source it is, which
 * is a worse outcome than rendering it and a much better one than silently losing it.
 */
const MATH_GREEK = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ',
  varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ',
  Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω'
};

/** Operators, relations and big symbols: the ones a schoolroom answer is made of. */
const MATH_SYMBOLS = {
  times: '×', div: '÷', cdot: '·', ast: '∗', star: '⋆', pm: '±', mp: '∓',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', equiv: '≡',
  approx: '≈', sim: '∼', propto: '∝', ll: '≪', gg: '≫',
  to: '→', rightarrow: '→', leftarrow: '←', implies: '⟹', iff: '⟺',
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩',
  emptyset: '∅', varnothing: '∅', angle: '∠', perp: '⊥', parallel: '∥',
  sum: '∑', prod: '∏', int: '∫', oint: '∮', sqrt: '√', ldots: '…', cdots: '⋯', dots: '…',
  therefore: '∴', because: '∵', degree: '°', prime: '′', hbar: 'ℏ', ell: 'ℓ',
  Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', wedge: '∧', vee: '∨', neg: '¬', lnot: '¬'
};

/** Spacing commands, which are the difference between a wall of glyphs and a line. */
const MATH_SPACE = { ',': 'thin', ':': 'thin', ';': 'thick', '!': 'neg', quad: 'wide', qquad: 'wider' };

/** Fences that arrive as commands rather than as characters. */
const MATH_FENCE_OPEN = { left: '', Bigl: '', bigl: '', Biggl: '', biggl: '' };
const MATH_FENCE_CLOSE = { right: '', Bigr: '', bigr: '', Biggr: '', biggr: '' };

/**
 * Read one group `{ ... }` from `i`, returning its text and the index after it.
 * Nested braces are counted, because `\frac{a}{b}` inside `\sqrt{}` is ordinary input.
 */
function mathGroup(src, i) {
  while (i < src.length && src[i] === ' ') i++;
  if (src[i] !== '{') {
    // A single token counts as a group: `x^2` and `\sqrt x` are both valid LaTeX.
    const ch = src[i] ?? '';
    if (ch === '\\') {
      const m = /^\\[a-zA-Z]+|\\./.exec(src.slice(i));
      return m ? { body: m[0], end: i + m[0].length } : { body: ch, end: i + 1 };
    }
    return { body: ch, end: i + 1 };
  }
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (!depth) return { body: src.slice(i + 1, j), end: j + 1 }; }
  }
  return { body: src.slice(i + 1), end: src.length };
}

function mathClass(name) {
  return ` class="waffle-math-${name}"`;
}

/**
 * LaTeX to HTML, one construct at a time.
 *
 * `mode` carries whether a row is inside an alignment environment, which is the only place
 * `&` means "new cell" rather than a character nobody typed by accident.
 */
function mathToHTML(src, mode = {}) {
  let out = '';
  let i = 0;
  const text = String(src ?? '');
  while (i < text.length) {
    const ch = text[i];

    if (ch === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(text.slice(i));
      if (!m) { out += esc(ch); i++; continue; }
      const cmd = m[1];
      const after = i + m[0].length;

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const a = mathGroup(text, after);
        const b = mathGroup(text, a.end);
        out += `<span${mathClass('frac')}><span${mathClass('num')}>${mathToHTML(a.body, mode)}</span>`
          + `<span${mathClass('den')}>${mathToHTML(b.body, mode)}</span></span>`;
        i = b.end;
        continue;
      }
      if (cmd === 'binom') {
        const a = mathGroup(text, after);
        const b = mathGroup(text, a.end);
        out += `<span${mathClass('binom')}><span${mathClass('fence')}">(</span>`
          + `<span${mathClass('stack')}><span>${mathToHTML(a.body, mode)}</span><span>${mathToHTML(b.body, mode)}</span></span>`
          + `<span${mathClass('fence')}">)</span></span>`;
        i = b.end;
        continue;
      }
      if (cmd === 'sqrt') {
        // `\sqrt[3]{x}` — an index, then the radicand.
        let j = after;
        let index = '';
        if (text[j] === '[') { const close = text.indexOf(']', j); index = close > j ? text.slice(j + 1, close) : ''; j = close > j ? close + 1 : j; }
        const g = mathGroup(text, j);
        out += `<span${mathClass('sqrt')}>${index ? `<sup${mathClass('index')}>${mathToHTML(index, mode)}</sup>` : ''}`
          + `<span${mathClass('radic')}>√</span><span${mathClass('under')}>${mathToHTML(g.body, mode)}</span></span>`;
        i = g.end;
        continue;
      }
      if (cmd === 'text' || cmd === 'textrm' || cmd === 'mathrm' || cmd === 'mbox') {
        const g = mathGroup(text, after);
        out += `<span${mathClass('text')}>${esc(g.body)}</span>`;
        i = g.end;
        continue;
      }
      if (cmd === 'mathbf' || cmd === 'bm' || cmd === 'boldsymbol') {
        const g = mathGroup(text, after);
        out += `<span${mathClass('bf')}>${mathToHTML(g.body, mode)}</span>`;
        i = g.end;
        continue;
      }
      if (cmd === 'boxed') {
        const g = mathGroup(text, after);
        out += `<span${mathClass('boxed')}>${mathToHTML(g.body, mode)}</span>`;
        i = g.end;
        continue;
      }
      if (cmd === 'begin' || cmd === 'end') {
        // Nested environments are rendered by the caller; here they simply end the run.
        break;
      }
      if (cmd === 'left' || cmd === 'right' || cmd === 'big' || cmd === 'Big' || cmd === 'bigg' || cmd === 'Bigg') {
        const g = mathGroup(text, after);
        const ch2 = g.body.trim();
        if (ch2 && ch2 !== '.') out += `<span${mathClass('fence')}>${esc(ch2)}</span>`;
        i = g.end;
        continue;
      }
      if (MATH_SPACE[cmd] !== undefined) {
        out += `<span${mathClass(MATH_SPACE[cmd])}></span>`;
        i = after;
        continue;
      }
      if (cmd === '\\' || cmd === 'newline') {
        out += '<br>';
        i = after;
        continue;
      }
      if (MATH_GREEK[cmd] !== undefined) {
        out += `<span${mathClass('mi')}>${MATH_GREEK[cmd]}</span>`;
        i = after;
        continue;
      }
      if (MATH_SYMBOLS[cmd] !== undefined) {
        out += `<span${mathClass('mo')}>${MATH_SYMBOLS[cmd]}</span>`;
        i = after;
        continue;
      }
      if (cmd === 'operatorname') {
        const g = mathGroup(text, after);
        out += `<span${mathClass('text')}>${esc(g.body)}</span>`;
        i = g.end;
        continue;
      }
      if (/^[^^_{}\s]$/.test(cmd) && cmd.length === 1) {
        // `\{`, `\^`, `\_`: a character the author meant literally.
        out += `<span${mathClass('mo')}>${esc(cmd === '^' ? '^' : cmd)}</span>`;
        i = after;
        continue;
      }
      // An unknown command: shown as the source, because a silent gap reads as an answer
      // that was never given, and that is a worse failure than a backslash on screen.
      out += `<span${mathClass('unknown')}>${esc(m[0])}</span>`;
      i = after;
      continue;
    }

    if (ch === '^' || ch === '_') {
      const g = mathGroup(text, i + 1);
      const base = out.match(/<\/span>$/) ? '' : `<span${mathClass('mi')}>${esc(out.slice(-1))}</span>`;
      if (base) out = out.slice(0, -1);
      out += `${base}<${ch === '^' ? 'sup' : 'sub'}${mathClass(ch === '^' ? 'sup' : 'sub')}>${mathToHTML(g.body, mode)}</${ch === '^' ? 'sup' : 'sub'}>`;
      i = g.end;
      continue;
    }

    if (ch === '{') {
      const g = mathGroup(text, i);
      out += mathToHTML(g.body, mode);
      i = g.end;
      continue;
    }

    if (ch === '&') { out += mode.row ? '<waffle-cell/>' : esc(ch); i++; continue; }
    if (/[0-9.]/.test(ch)) {
      const run = /^[0-9.,]+/.exec(text.slice(i))[0];
      out += `<span${mathClass('mn')}>${run}</span>`;
      i += run.length;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      out += `<span${mathClass('mi')}>${ch}</span>`;
      i++;
      continue;
    }
    if (/[+\-*/=<>(),|]/.test(ch)) {
      out += `<span${mathClass('mo')}>${esc(ch === '-' ? '−' : ch)}</span>`;
      i++;
      continue;
    }
    if (ch === ' ' || ch === '\n' || ch === '\t') { i++; continue; }
    out += esc(ch);
    i++;
  }
  return out;
}

/** One alignment row: `8x + 3 &= 23` becomes two cells, split where the `&` was. */
function mathRowToCells(row) {
  const parts = row.split('<waffle-cell/>');
  if (parts.length < 2) return [row, ''];
  return [parts[0], parts.slice(1).join('')];
}

/**
 * A display block, which is where the alignment environments live.
 *
 * `aligned`/`align`/`array`/`cases` become a table with the relation column left-aligned and
 * the answer column left-aligned too — the visual convention a worked solution depends on,
 * and the reason a plain `<br>` join of the rows would not be good enough.
 */
export function renderWaffleMath(tex, display = false) {
  const src = String(tex ?? '').trim();
  if (!src) return '';
  const env = /^\\begin\{([a-zA-Z*]+)\}([\s\S]*?)\\end\{\1\}$/.exec(src);
  if (!env) return `<span class="waffle-math${display ? ' waffle-math-display' : ''}">${mathToHTML(src, {})}</span>`;

  const name = env[1];
  const body = env[2];
  const rows = body.split(/\\\\/).map(r => r.trim()).filter(Boolean);
  if (/cases/.test(name)) {
    const cells = rows.map(r => mathRowToCells(mathToHTML(r, { row: true })));
    return `<span class="waffle-math waffle-math-cases"><span${mathClass('fence')}>{</span><table class="waffle-math-align">${cells.map(c => `<tr><td>${c[0]}</td><td>${c[1]}</td></tr>`).join('')}</table></span>`;
  }
  const cells = rows.map(r => mathRowToCells(mathToHTML(r, { row: true })));
  const needsTable = cells.some(c => c[1]);
  if (!needsTable) {
    return `<span class="waffle-math${display ? ' waffle-math-display' : ''}">${cells.map(c => c[0]).join('<br>')}</span>`;
  }
  return `<span class="waffle-math${display ? ' waffle-math-display' : ''}"><table class="waffle-math-align">${cells
    .map(c => `<tr><td class="waffle-math-left">${c[0]}</td><td class="waffle-math-right">${c[1]}</td></tr>`).join('')}</table></span>`;
}

function formatInlineMarkdown(raw) {
  let s = esc(raw);
  const codeSpans = [];
  // \( ... \) and $ ... $ stand in for maths the same way a code span stands in for code:
  // pulled out before anything else can mangle it, put back at the end. The `$` form is
  // deliberately fussy — it needs a non-space on both sides and no digit after the opener —
  // because "$5 and $10" is a sentence about money and not a formula, and eating that would
  // be a worse bug than the one being fixed.
  const mathSpans = [];
  const stashMath = (tex, display) => {
    const idx = mathSpans.length;
    mathSpans.push(renderWaffleMath(tex, display));
    return `\u0000MATH${idx}\u0000`;
  };
  s = s.replace(/\\\((.+?)\\\)/gs, (_, tex) => stashMath(tex, false));
  // A model that writes `So \[ x = 2.5 \]` on one line means display maths in the middle of
  // a sentence, and the paragraph branch above only catches the block form.
  s = s.replace(/\\\[([\s\S]*?)\\\]/g, (_, tex) => stashMath(tex, true));

  // And the maths that arrives with no delimiters at all, which is most of what a small model
  // writes when it is not being careful: `x = \frac{20}{8}` and `\sqrt{16}` and `\theta`.
  // Only a command from the structural set counts, because that shape — a backslash word
  // immediately followed by a braced group — is not something prose does by accident.
  // The shape is a command immediately followed by one or more braced groups, and nothing
  // else. It matters that the braced group is required and adjacent: the first version of this
  // allowed any text up to a punctuation mark, and it ate the prose between two commands —
  // `use \frac in latex like \frac{1}{2}` came out as one mashed formula with the words gone.
  s = s.replace(/(?:\\(?:frac|dfrac|tfrac|binom|sqrt|boxed|text|textrm|mathrm|mbox)\s*(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}))+/g,
    tex => stashMath(tex, false));

  // A lone symbol command needs no group to be worth translating: \pi is π wherever it appears,
  // and leaving it as six characters on screen is the complaint this whole block exists to fix.
  s = s.replace(/\\([a-zA-Z]+)\b/g, (whole, cmd) =>
    (MATH_GREEK[cmd] || MATH_SYMBOLS[cmd] || whole));
  s = s.replace(/(?<![\\$])\$([^\s$][^$]*?[^\s$]|[^\s$])\$(?![0-9])/g, (_, tex) => stashMath(tex, false));
  s = s.replace(/`([^`\n]+)`/g, (_, inner) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code class="waffle-inline-code">${inner}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a class="waffle-md-link" href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeSpans[Number(idx)] || '');
  s = s.replace(/\u0000MATH(\d+)\u0000/g, (_, idx) => mathSpans[Number(idx)] || '');
  return s;
}

function renderProseMarkdown(text) {
  const lines = text.split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) { i++; continue; }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      out.push('<hr class="waffle-md-hr">');
      i++; continue;
    }

    // \[ ... \] and $$ ... $$ are a display block. A reply that runs across lines is the
    // common case, so the closer is searched forward through the remaining lines; the single
    // line case is the one that has to be handled explicitly, because nothing in it tells the
    // loop to move. Every path through here advances `i`.
    const displayOpen = /^(\$\$|\\\[)\s*([\s\S]*)$/.exec(trimmed);
    if (displayOpen && (displayOpen[1] === '\\[' || displayOpen[1] === '$$')) {
      const closer = displayOpen[1] === '\\[' ? '\\]' : '$$';
      const head = displayOpen[2];
      let tex = '';
      const at = head.indexOf(closer);
      if (at >= 0) {
        // The whole block, and possibly prose after it, arrived on one line.
        tex = head.slice(0, at);
        const rest = head.slice(at + closer.length).trim();
        if (rest) lines[i] = rest; else i++;
      } else {
        const buf = [head];
        i++;
        while (i < lines.length) {
          const cut = lines[i].indexOf(closer);
          if (cut >= 0) {
            buf.push(lines[i].slice(0, cut));
            const rest = lines[i].slice(cut + closer.length).trim();
            if (rest) lines[i] = rest; else i++;
            break;
          }
          buf.push(lines[i]);
          i++;
        }
        tex = buf.join('\n');
      }
      out.push(`<div class="waffle-math-block">${renderWaffleMath(tex, true)}</div>`);
      continue;
    }

    const h = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (h) {
      const lvl = Math.min(h[1].length, 3);
      out.push(`<h${lvl + 2} class="waffle-md-h waffle-md-h${lvl}">${formatInlineMarkdown(h[2])}</h${lvl + 2}>`);
      i++; continue;
    }

    if (trimmed.startsWith('>')) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qLines.push(formatInlineMarkdown(lines[i].trim().replace(/^>\s?/, '')));
        i++;
      }
      out.push(`<blockquote class="waffle-md-quote">${qLines.join('<br>')}</blockquote>`);
      continue;
    }

    // A table may or may not wear its edge pipes — models write both — so the
    // header is any line containing a pipe whose next line is a separator of
    // dashes, colons and pipes with at least one pipe of its own. (The old
    // test demanded a leading pipe, so a pipeless table fell into the
    // paragraph collector below, broke out of it on the separator line, and
    // looped on it forever: the reply froze mid-table.)
    if (trimmed.includes('|') && i + 1 < lines.length && /^\|?\s*:?-+:?(\s*\|\s*:?-+:?)+\s*\|?$/.test(lines[i + 1].trim())) {
      const parseRow = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      out.push(
        `<div class="waffle-md-table-wrap"><table class="waffle-md-table"><thead><tr>${
          headers.map(c => `<th>${formatInlineMarkdown(c)}</th>`).join('')
        }</tr></thead><tbody>${
          rows.map(r => `<tr>${headers.map((_, ci) => `<td>${formatInlineMarkdown(r[ci] || '')}</td>`).join('')}</tr>`).join('')
        }</tbody></table></div>`
      );
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInlineMarkdown(lines[i].trim().replace(/^[-*•]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ul class="waffle-md-list">${items.join('')}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(`<li>${formatInlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ol class="waffle-md-list">${items.join('')}</ol>`);
      continue;
    }

    const pLines = [];
    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t || /^(#{1,4}\s+|[-*•]\s+|\d+\.\s+|>\s?|---|\*\*\*|\|.*\|)/.test(t)) break;
      pLines.push(formatInlineMarkdown(lines[i]));
      i++;
    }
    if (pLines.length) {
      out.push(`<p class="waffle-md-p">${pLines.join('<br>')}</p>`);
    } else {
      // The break fired on the very first line, so nothing was consumed and
      // the outer loop would meet the same line forever. That is the freeze
      // a half-streamed table caused — its first line breaks out here before
      // the separator has arrived. Consume the line as plain text instead:
      // every path out of this branch must move `i` at least one line.
      out.push(`<p class="waffle-md-p">${formatInlineMarkdown(lines[i])}</p>`);
      i++;
    }
  }

  return out.join('');
}

export function formatWaffleMarkdown(raw, streaming = false) {
  const segments = splitFencedSegments(raw);
  return segments.map(seg => {
    if (seg.type === 'text') return renderProseMarkdown(seg.text);

    const tag = (seg.tag || '').trim();
    const isFile = /^file:/i.test(tag);
    const artifactId = codeArtifacts.length;

    if (isFile) {
      const fileName = tag.slice(5).trim() || 'waffle-file.txt';
      codeArtifacts.push({ kind: 'file', fileName, code: seg.code });
      const ext = (fileName.split('.').pop() || 'txt').toLowerCase();
      return `
        <div class="waffle-file-box">
          <div class="waffle-code-head">
            <span class="waffle-code-lang">📄 ${esc(fileName)}</span>
            <div class="waffle-code-btns">
              <button type="button" class="waffle-mini-btn" data-copy-artifact="${artifactId}">Copy</button>
              <button type="button" class="waffle-mini-btn is-primary" data-dl-artifact="${artifactId}" ${streaming && !seg.closed ? 'disabled' : ''}>⬇ Download .${esc(ext)}</button>
            </div>
          </div>
          <pre class="waffle-code-pre"><code>${esc(seg.code || (streaming ? 'Baking file…' : ''))}</code></pre>
        </div>
      `;
    }

    const langLabel = (tag || 'code').toLowerCase();
    const ext = LANG_EXT[langLabel] || 'txt';
    const fileName = `waffle-snippet.${ext}`;
    codeArtifacts.push({ kind: 'code', fileName, code: seg.code });

    return `
      <div class="waffle-code-box">
        <div class="waffle-code-head">
          <span class="waffle-code-lang">${esc(langLabel)}</span>
          <div class="waffle-code-btns">
            <button type="button" class="waffle-mini-btn" data-copy-artifact="${artifactId}">Copy</button>
            <button type="button" class="waffle-mini-btn" data-dl-artifact="${artifactId}">⬇ .${esc(ext)}</button>
          </div>
        </div>
        <pre class="waffle-code-pre"><code>${esc(seg.code || '')}</code></pre>
      </div>
    `;
  }).join('');
}

async function streamServerChat({ modelId, messages: msgList, systemPrompt, maxTokens = 520, temperature = 0.7, signal, onStatus, onToken, onReasoning }) {
  const res = await fetch('./api/waffle-ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modelId, messages: msgList, systemPrompt, maxTokens, temperature, stream: true }),
    signal
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalText = '';
  let thoughtSoFar = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() || '';
    for (const frame of frames) {
      let evName = 'message';
      let dataLine = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event:')) evName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;
      let payload;
      try { payload = JSON.parse(dataLine); } catch { continue; }
      if (evName === 'status') onStatus?.(payload);
      else if (evName === 'token' && typeof payload.text === 'string') {
        finalText += payload.text;
        // The server streams raw chunks, so the cleaning happens here: the second
        // argument is what gets rendered, and it is the accumulated text with the
        // scaffolding taken off, exactly like the in-browser engines hand over.
        // Split first, because node-llama.cpp decodes tokens and hands over text, so a
        // model that thinks sends the tags with it and the answer is the other half. The
        // server is given the visitor's words untouched now, which is what makes this
        // half of the job necessary rather than belt-and-braces.
        const parts = splitReasoning(finalText);
        if (parts.thought && parts.thought !== thoughtSoFar) {
          thoughtSoFar = parts.thought;
          onReasoning?.(thoughtSoFar, { open: parts.open });
        }
        onToken?.(payload.text, stripModelScaffolding(parts.said, { streaming: true }));
      } else if (evName === 'done' && typeof payload.text === 'string') {
        finalText = payload.text || finalText;
      } else if (evName === 'error') {
        throw new Error(payload.error || 'Generation failed');
      }
    }
  }
  return stripModelScaffolding(finalText).trim();
}

/**
 * The extended half of an AI failure: what the *source* really looks like,
 * fetched live from Hugging Face and from this host while the visitor waits.
 *
 * The engine errors above it can only say "Failed to fetch" or "out of memory".
 * The facts that decide whether those are a network problem, a renamed repo, a
 * gated licence, a quantization nobody publishes, or a model table whose size
 * guess is wrong all live one API call away, so a failure now goes and gets
 * them and prints them under the error. Bounded and swallowed whole: a
 * diagnostic that hangs or throws must never replace the failure it explains.
 */
/**
 * Facts first, prose second — because the facts also get to overrule the
 * headline the engines produced. Never throws: a diagnostic that fails must not
 * take the error it was called to explain down with it.
 */
async function modelSourceFactsFor(cfg, signal) {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    if (!cfg?.hfGgufRepo && !cfg?.hfId) return null;
    return await fetchModelSourceFacts(cfg, { signal, timeoutMs: HF_DIAG_TIMEOUT_MS });
  } catch {
    return null;
  }
}

function renderModelSourceReport(facts, classified) {
  if (!facts) return '';
  const lines = describeModelSourceFacts(facts);
  if (!lines.length) return '';
  const fix = modelSourceFixAdvice(facts, classified);
  const stamp = new Date(facts.fetchedAt);
  const when = Number.isNaN(stamp.getTime()) ? 'just now' : stamp.toUTCString().replace('GMT', 'UTC');
  return `\n\n**Where this model was supposed to come from** (checked live against Hugging Face, ${when}):\n` +
    lines.map(l => `- ${l}`).join('\n') +
    (fix ? `\n- **Fix:** ${fix}` : '');
}

export async function streamWaffleChat({ modelId, messages: msgList, imageUrls = [], systemPrompt, maxTokens = 520, temperature = 0.7, signal, onStatus, onToken, onReasoning, onRuntime, preferKey = '' }) {
  // One gate for every caller: the Sir Waffle chat, CodeHub's AI Error
  // Diagnostics and the English tools' AI writing all come through here, so
  // pausing the feature cannot leave a tool half-working.
  if (isWaffleAiLocked()) throw new WaffleAiLockedError();
  const chosenId = modelId || getSelectedTextModel();
  // The table, then the pasted model, then row zero — in that order, and the order
  // is the fix. This is the lookup that actually runs, and searching the table alone
  // is the failure `activeTextCfg()` was written to avoid: a model chosen from the
  // search in Waffle AI is stored and selected correctly, is honoured by
  // `getSelectedTextModel()`, and is not in `TEXT_MODELS`, so it resolved to
  // `undefined` and fell through to row zero. Row zero is Qwen 2.5 1.5B, a
  // `kind: 'server'` row, so the automatic chain put the server rung first and
  // downloaded its weights while the badge still named the model that was picked.
  // Every searched model answered as the same one, and nothing threw.
  //
  // The menu is deliberately not the list searched here. An explicit `modelId` can
  // name a row that is off the menu on purpose — CodeHub's AI Error Helper passes
  // `qwen2.5-coder-1.5b`, and Granite 4.0 H-350M carries an "Off the menu" badge —
  // and resolving those through `menuTextModels()` would trade them for row zero,
  // which is the same bug in a different hat. So the table keeps answering for every
  // id it has, and the pasted model is consulted only for the one id the table
  // cannot have.
  const pasted = getCustomTextModel();
  const cfg = TEXT_MODELS.find(m => m.id === chosenId)
    || (pasted && pasted.id === chosenId ? pasted : null)
    || TEXT_MODELS[0];
  // Reserved but not shipped. Checked before a single probe runs: there is no
  // device fact, no repo and no runtime that changes the answer.
  if (cfg.arrivesIn) throw new WaffleModelPendingError(cfg);
  const mode = getSelectedExecutionMode();
  // A detection that throws is not a device with no GPU, and treating it as one
  // is what makes the log contradict itself: every GPU step gets skipped because
  // the measurement failed, then a later measurement succeeds and reports the
  // adapter as verified. The fallback stays -- the turn has to run -- but it now
  // says it is a failed measurement, and says why.
  let diagFailure = '';
  const diag = await detectDeviceDiagnostics().catch(err => {
    diagFailure = err?.message || String(err || 'unknown');
    return {
      hasWebGPU: false, wllamaGpuSafe: false, wasmBudgetBytes: 0, canThread: false,
      gpuPreferred: true, webnnUsable: false, hasWebNN: false, hasWasmSimd: true,
      platform: null, platformLabel: '', deviceNote: '', npuNote: '',
      detectionFailed: true
    };
  });
  if (diagFailure) {
    telLog('ai', 'device_detection_failed', { error: diagFailure, consequence: 'gpu_steps_skipped' });
  }
  const hasImages = Array.isArray(imageUrls) && imageUrls.length > 0;
  const serverInfo = modelState.available?.find(a => a.id === cfg.id);
  const canTryServer = modelState.serverReachable !== false && (serverInfo ? serverInfo.preCached !== false : true);

  // What this device can actually hold. A static host (GitHub Pages) has no
  // llama.cpp server and no COOP/COEP, so everything below runs in one
  // single-threaded WASM heap unless the GPU can take the weights.
  const budgetBytes = diag.wasmBudgetBytes || 0;
  const estBytes = (cfg.ggufMB || 0) * 1024 ** 2;
  const fitsOnCpu = !estBytes || !budgetBytes || estBytes <= budgetBytes;
  const gpuOk = Boolean(diag.hasWebGPU);
  // llama.cpp's WebGPU backend aborts the whole module without shader-f16
  // (ngxson/wllama#241), so WLlama only gets GPU layers when it is safe.
  const wllamaGpuOk = Boolean(diag.wllamaGpuSafe);
  // gpuOk stays "an adapter exists", which is what the ONNX WebGPU path needs.
  // The chat's weights, though, go wherever WLlama can put them, and a verified
  // adapter with no FP16 is a GPU that cannot take them. Reading gpuOk as that
  // fact is what suppressed the warning below and left a model that could not
  // fit hanging with nothing on screen to explain it.
  const gpuHoldsWeights = wllamaGpuOk;

  // Build ordered automatic fallback chain preserving the selected model (never swap models unless images require Vision)
  const attempts = [];
  const pushBrowser = (dev, id = cfg.id, force = false, step = null) => {
    const m = TEXT_MODELS.find(x => x.id === id);
    if (!m?.hfId) return;
    // CPU ONNX keeps the whole model inside the wasm heap with no mmap, so it
    // is the first thing to drop for a model that cannot fit this device. A
    // forced step is kept anyway: the visitor asked for it by name, the attempt
    // says `forced`, and the log says so too. Being told "we skipped that
    // because we already knew it would not work" is the least useful answer to
    // "why did nothing load", and it is untestable by the person asking.
    if (dev === 'wasm' && !fitsOnCpu && !gpuOk && !force) return;
    attempts.push({ kind: 'browser', id: m.id, dev, label: m.label, forced: force, step });
  };
  const pushWllama = (webgpu, m = cfg, vision = false, force = false, step = null) => {
    // Same rule as pushBrowser: a pinned GPU attempt is made even when this
    // session's facts say the adapter cannot take FP16 weights. Those facts have
    // been wrong in this kitchen's own testing — one session on one tablet saw a
    // Maleoon 910 adapter and the next saw none — so the person holding the
    // device gets the last word, and the log records that they took it.
    if (webgpu && !wllamaGpuOk && !force) return;
    // Never invent a filename: a guessed GGUF name would quietly run a
    // different model than the one the user picked. A URL somebody pasted is the
    // third way to have a model to load, and it is not a guess either — it is the
    // file they named.
    if (!m.hfGgufRepo && !m.ggufFile && !m.ggufUrl) return;
    // ggufQuants travels with the attempt: the range is a property of the model,
    // and the loader that resolves the file is three modules away from the table.
    // mmprojFile travels with the attempt for the same reason ggufQuants does:
    // the loader that needs it is three modules away from the table, and a
    // projector name reconstructed at the call site is a guess about a file.
    attempts.push({ kind: 'wllama', id: m.id || null, gguf: m.ggufFile, ggufUrl: m.ggufUrl || null, hfRepo: m.hfGgufRepo, hfQuant: m.hfGgufQuant, ggufQuants: m.ggufQuants || null, mmprojFile: m.mmprojFile || null, webgpu, label: m.label, vision, forced: force, step });
  };
  // The second engine, and the narrowest rung in the ladder. It exists for a device with
  // no WebGPU, it runs only the repository ids webgllm has hand-written shaders for, and
  // not one of them is a row in TEXT_MODELS — so in practice this fires for a model
  // somebody searched for, in the backup kitchen, with the switch on.
  //
  // The gate is the repository id and it is checked here rather than left to the engine,
  // because a refusal before a download costs nothing and a refusal after one costs the
  // 200 MB that was just fetched. webgllm refuses an unknown architecture itself and says
  // so, but by then it has already read the file.
  const pushWebgllm = (m = cfg, force = false, step = null) => {
    const repo = m?.hfGgufRepo || null;
    if (!repo || !webgllmCanRun({ hfGgufRepo: repo })) return;
    attempts.push({ kind: 'webgllm', id: m.id || null, hfRepo: repo, label: m.label, forced: force, step });
  };
  const pushServer = (id = cfg.kind === 'server' ? cfg.id : SERVER_FALLBACK_ID) => {
    attempts.push({ kind: 'server', id, label: cfg.label });
  };
  const pushChromiumSafetyNet = () => {
    // The last resort follows the starting model rather than naming one. It used
    // to be hardcoded to SmolLM2 135M, which 1.2.6 took off the menu: a safety
    // net pointing at a model nobody can select, and that a deploy no longer
    // pre-caches, is a net with a hole in it — the rescue would have depended on
    // reaching Hugging Face too, which is the thing that just failed.
    const tiny = TEXT_MODELS.find(x => x.id === DEFAULT_TEXT_MODEL_ID);
    if (!tiny || cfg.id === tiny.id) return;
    pushWllama(false, tiny);
    pushBrowser('wasm', tiny.id);
  };
  // Which browser runtime to try first is a question about the device, not
  // about the model: GPU-first is right when WebGPU is verified, and wrong on a
  // HarmonyOS or Android Chromium below 144, where an adapter can be handed back
  // that then hangs the tab instead of answering. `rankBrowserAttempts` holds
  // that rule, and it puts an NPU first on the rare browser that exposes WebNN.
  const pushBrowserChain = (opts = {}) => {
    for (const step of rankBrowserAttempts(diag, opts)) {
      // `forced` is this session's device facts disagreeing with the order: the
      // step is in the chain because somebody put it there, not because the
      // hardware said it could run.
      const forced = !runtimeStepAvailable(diag, step);
      if (step === 'onnx-npu') pushBrowser('webnn-npu', cfg.id, forced, step);
      else if (step === 'onnx-webgpu') pushBrowser('webgpu', cfg.id, forced, step);
      else if (step === 'wllama-gpu') pushWllama(true, cfg, false, forced, step);
      // Between the two WLlama rungs on purpose. On a device that has WebGPU this is
      // reached only after the GPU attempt has been made, and llama.cpp compiles kernels
      // for any GGUF where webgllm has shaders for twenty models — so WLlama wins where it
      // can run. On a device that has none, `wllama-gpu` is never emitted and this is the
      // first rung there is, which is the entire reason it exists: the alternative on such
      // a device is single-threaded WASM with a working GPU sitting unused.
      else if (step === 'webgllm') pushWebgllm(cfg, forced, step);
      else if (step === 'wllama-cpu') pushWllama(false, cfg, false, forced, step);
      else if (step === 'onnx-wasm') pushBrowser('wasm', cfg.id, forced, step);
    }
  };

  // The ONNX vision path for one model id, in the device order this kitchen already
  // uses elsewhere: the NPU first where there is one, then the GPU on whichever side
  // of the preference it belongs, WASM always because it needs no adapter, and the
  // GPU again behind WASM when the preference says WASM goes first.
  const pushVisionOnnx = id => {
    if (diag.webnnUsable) attempts.push({ kind: 'browser', id, dev: 'webnn-npu', vision: true, step: 'onnx-npu' });
    if (gpuOk && diag.gpuPreferred !== false) attempts.push({ kind: 'browser', id, dev: 'webgpu', vision: true, step: 'onnx-webgpu' });
    attempts.push({ kind: 'browser', id, dev: 'wasm', vision: true, step: 'onnx-wasm' });
    if (gpuOk && diag.gpuPreferred === false) attempts.push({ kind: 'browser', id, dev: 'webgpu', vision: true, step: 'onnx-webgpu' });
  };

  if (hasImages) {
    // Images MUST go to a model that can actually see — never fall back to blind
    // text-only models. There are two ways to see, and both are read off the table
    // rather than listed beside it: a projector file carried next to the weights for
    // the WLlama path, and the one loader that encodes pixels for the ONNX one.
    //
    // The model on screen goes first when it can see, and that is the fix this block
    // was missing. It used to name its own vision model and never ask which one the
    // visitor had chosen, so sending a photo beside a model that could already look
    // at it downloaded the projector model anyway — 1562 MB of weights and projector
    // on a phone, to answer a question the chosen model had been chosen to answer.
    // The order now comes from `visionRoutes(cfg)` in the module that owns the table,
    // which puts the chosen model first when it can see and keeps the other way of
    // seeing behind it rather than dropping it: a projector that fails to load, or an
    // ONNX build that will not fit, still has to leave the photo somewhere it can be
    // looked at. The second engine costs nothing unless the first one fails.
    //
    // The vision chain keeps its own order and is deliberately not rearranged by
    // the fallback preference: a photo has to reach a model that can see it, and
    // "try a different runtime first" must never become "answer about a photo you
    // were not given". The steps are named so the log reads the same either way.
    for (const route of visionRoutes(cfg)) {
      if (route.via === 'projector') {
        pushWllama(true, route.model, true, false, 'wllama-gpu');
        pushWllama(false, route.model, true, false, 'wllama-cpu');
      } else {
        pushVisionOnnx(route.model.id);
      }
    }
  } else if (mode === 'server') {
    if (canTryServer) pushServer(cfg.kind === 'server' ? cfg.id : SERVER_FALLBACK_ID);
    pushBrowserChain();
    pushChromiumSafetyNet();
  } else if (mode === 'webgpu') {
    pushBrowserChain({ gpuFirst: true });
    if (canTryServer) pushServer();
    pushChromiumSafetyNet();
  } else if (mode === 'wllama') {
    pushWllama(true);
    pushWllama(false);
    if (gpuOk && diag.gpuPreferred !== false) pushBrowser('webgpu');
    pushBrowser('wasm');
    if (gpuOk && diag.gpuPreferred === false) pushBrowser('webgpu');
    if (canTryServer) pushServer();
    pushChromiumSafetyNet();
  } else if (mode === 'wasm') {
    pushWllama(false);
    pushBrowser('wasm');
    if (canTryServer) pushServer();
    pushChromiumSafetyNet();
  } else {
    // Auto fallback chain — always try the user's chosen model on its best available runtime first
    if (cfg.kind === 'server' && canTryServer) {
      pushServer(cfg.id);
      pushBrowserChain();
      pushChromiumSafetyNet();
    } else if (cfg.kind === 'server') {
      pushBrowserChain();
      if (canTryServer) pushServer(cfg.id);
      pushChromiumSafetyNet();
    } else {
      pushBrowserChain();
      if (canTryServer) pushServer(SERVER_FALLBACK_ID);
      pushChromiumSafetyNet();
    }
  }

  // A key of your own goes at the FRONT of the same chain rather than replacing
  // it. That is the whole design decision: when the key is out of credit, the host
  // is down, or the model name is wrong, the browser engines still answer behind
  // it, so a key that stops working costs you the bigger answer and not the
  // feature.
  //
  // An image turn is not an exception to it, and for six releases it was one. The
  // reason written here at the time was that the request carried text only, so a
  // provider that could see the picture would have been shown nothing and described
  // nothing confidently. That reasoning was sound about the request and wrong about
  // the fix: the answer was to put the photo in the request, which both wire formats
  // have had a field for all along, and not to take the key off the chain — because
  // taking it off the chain meant every image turn, for every visitor, downloaded
  // 1.5 GB of somebody else's vision model on this device instead of asking the key
  // they had already pasted in. A provider whose model cannot see says so in its own
  // error, `classifyByokFailure` names that class, and the failure message carries a
  // door to a bug report. Being told "that one cannot see" is a worse answer than the
  // photo described and a far better one than never asking.
  const byokConfig = loadByok();
  // A key of your own, or the one an agent's turn is routed to. `agentRouted` says which
  // of the two it was, and it is carried on the attempt rather than recomputed: the status
  // line has to be able to say why the request is leaving the device, and by the time it
  // is written the chain has already been built.
  const selectedKey = resolveByokSelection(byokConfig);
  const byokSelection = selectedKey || (preferKey ? resolveByokSelection(byokConfig, preferKey) : null);
  if (byokSelection) {
    attempts.unshift({
      kind: 'byok',
      agentRouted: !selectedKey,
      id: byokSelection.id,
      label: byokSelection.label,
      providerLabel: byokSelection.provider.label,
      wire: byokSelection.provider.wire,
      // Carried on the attempt rather than read off `hasImages` at the moment the
      // status line is written, for the same reason `agentRouted` is: by then the
      // chain has been built and the line has to say what this request is doing.
      vision: hasImages
      // No key in here, deliberately. This object is written to the telemetry log,
      // rendered into the failure list, and passed through a report callback; the
      // key is read at the moment it is used instead, so none of those three is
      // ever one refactor away from holding a secret.
    });
  }

  // Both numbers, and the reason the second one is not bigger. A GPU the
  // visitor can see listed in their own device report and still cannot use
  // is the confusing case, so it is named rather than left to be inferred
  // from a budget that looks too small for no stated reason.
  //
  // Held as a function and said inside the loop, at the first attempt that is a
  // model on this device, rather than here before the chain starts. It used to be
  // said here, which made it the first sentence on screen for every turn on a
  // device the weights do not fit — including a turn a saved key was about to
  // answer without downloading anything. The sentence was not wrong and its
  // timing was: a status line is a claim about what is happening now, and what
  // was happening now was a request to somebody’s provider. Read from the
  // screen, the kitchen looked as though it preferred its own models to the key
  // that had just been pasted in, which is the opposite of the order this chain
  // is built in.
  const weightsDoNotFit = !fitsOnCpu && !gpuHoldsWeights && !hasImages;
  let quantNoteSaid = false;
  const sayQuantNote = () => {
    if (quantNoteSaid || !weightsDoNotFit) return;
    quantNoteSaid = true;
    const whyNoGpu = gpuOk
      ? ', and its GPU cannot take the weights because llama.cpp needs FP16 and this browser does not expose it through WebGPU'
      : ' without WebGPU';
    onStatus?.({
      state: 'loading',
      detail: `${cfg.label} is ~${Math.round(estBytes / 1024 ** 2)} MB but this device can only hold ~${Math.round(budgetBytes / 1024 ** 2)} MB in its WASM heap${whyNoGpu} — trying a smaller quant…`
    });
  };

  // The whole chain, in order, written down before any of it runs. "Many models
  // just don't load" is unanswerable from a log that only records the attempt
  // that eventually threw: the attempts that were never made are the interesting
  // ones, and a chain that skipped the GPU because of a fact measured in a
  // different session looks exactly like a chain that tried it and lost.
  telLog('ai', 'fallback chain', {
    mode,
    model: cfg.id,
    attempts: attempts.length,
    order: attempts.map(a => a.step || a.kind).join('>'),
    manual: isFallbackOrderCustom() ? 'yes' : 'no',
    agentRouted: attempts.some(a => a.agentRouted) ? 'yes' : 'no',
    forced: attempts.filter(a => a.forced).map(a => a.step || a.kind).join('>') || 'none',
    modelMiB: cfg.ggufMB || 'unknown',
    wasmBudgetMiB: budgetBytes ? Math.round(budgetBytes / 1024 ** 2) : 'unknown',
    fitsOnCpu: fitsOnCpu ? 'yes' : 'no'
  });

  const failures = [];
  const report = (step, engine, text) => {
    const answeredBy = step.id || cfg.id;
    onRuntime?.({
      modelId: answeredBy,
      label: step.label || cfg.label,
      engine,
      device: step.kind === 'byok' ? 'your key' : step.dev || (step.webgpu ? 'webgpu' : step.kind === 'wllama' ? 'wasm' : step.kind === 'webgllm' ? 'webgl2' : 'server'),
      // Your own key answering is not a fallback — it is what was asked for.
      // Marking it swapped would put "⚠ could not run on this device, this reply
      // came from something else" above the answer you are paying for.
      swapped: step.kind === 'byok' ? false : answeredBy !== cfg.id,
      requested: step.kind === 'byok' ? step.label : cfg.label,
      failures
    });
    return text;
  };

  for (let i = 0; i < attempts.length; i++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const step = attempts[i];
    const stepName = step.label || cfg.label;
    const stepLabel = step.kind === 'byok'
      ? `${stepName} · your key`
      : step.kind === 'wllama'
        ? `${stepName} WLlama (${step.webgpu ? 'WebGPU' : 'CPU WASM'})`
        : step.kind === 'webgllm'
          ? `${stepName} webgllm (WebGL 2)`
          : step.kind === 'browser'
            ? `${stepName} ONNX (${step.dev.toUpperCase()})`
            : 'Server llama.cpp';
    // Every attempt after the first is announced as a switch. The first is not,
    // because when it is the model picked in Settings the picker has already said
    // so — but when it is somebody’s key it has not, and the picker beside it
    // names a model on this device. Without this the only name on screen during a
    // key’s answer was the one that was not answering.
    if (i === 0 && step.kind === 'byok') {
      // Said out loud when the turn was routed here because an agent is speaking, and not
      // only when a key was chosen. A request leaving this device on a rule the visitor
      // did not just press is a request that has to announce itself.
      onStatus?.({
        state: 'loading',
        detail: step.agentRouted
          ? `Asking ${stepLabel} — an agent is speaking, so this one goes to your key…`
          : `Asking ${stepLabel}…`
      });
    } else if (i > 0) {
      onStatus?.({ state: 'loading', detail: `Switching to ${stepLabel}…` });
    }
    // And the weights note, if it applies to this attempt at all — said here
    // rather than before the loop, at the first attempt that is a model on this
    // device, so it is never the first thing a visitor reads about a turn their
    // own key is going to answer.
    if (weightsDoNotFit && step.kind !== 'byok') sayQuantNote();
    // One inference at a time, and none of them allowed to go quiet forever.
    // Every status and token also feeds the watchdog, so "still downloading"
    // and "still writing" both count as alive.
    // The thinking cap (1.4.9), and the flag it sets. Every engine reports the
    // whole thought so far through onReasoning, so a thought that grows past
    // THINKING_CAP_CHARS before a single answer token has arrived is a model
    // circling rather than answering. The run under it is stopped on its own
    // signal and continued — same step, same bubble, message list plus one
    // internal nudge — by nudgeOnce() below. The flag is per attempt and set
    // only by the run that enforces the cap, so a visitor pressing Stop (the
    // outer signal) can never be mistaken for it, and the nudged run does not
    // set it again: a model gets one nudge a turn, not a restart loop.
    let thinkingCapHit = false;
    // Set the moment the nudge run starts, so its failure is recorded against
    // the step like any other attempt's — never nudged a second time.
    let nudged = false;
    const engineName = step.kind === 'byok'
      ? `${step.providerLabel} · your key`
      : step.kind === 'server' ? 'node-llama.cpp' : step.kind === 'wllama' ? 'WLlama' : step.kind === 'webgllm' ? 'webgllm' : 'ONNX Runtime Web';
    const tAttempt = telNow();
    // One line per attempt, whether or not it survives. This is the detail that
    // turns "it didn't load" into "the GPU attempt died in 4 seconds with a
    // shader-f16 error and the CPU attempt was never reached".
    telLog('ai', `fallback attempt ${i + 1}/${attempts.length}`, {
      step: step.step || step.kind,
      engine: engineName,
      model: step.id || step.gguf || cfg.id,
      dev: step.dev || (step.webgpu ? 'webgpu' : step.kind === 'wllama' ? 'wasm' : step.kind === 'webgllm' ? 'webgl2' : 'server'),
      forced: step.forced ? 'yes' : 'no',
      vision: step.vision ? 'yes' : 'no'
    });
    // One run of this step, on a signal of its own. The visitor's Stop stays
    // linked in, so stopping still stops; the cap simply gains a second way to
    // end a run that was never the visitor's to end. The dispatch below is the
    // one this loop has always had — same engines, same arguments — with the
    // messages and the signal read from this run rather than from the loop.
    const runStep = (messages, enforceCap) => {
      const ctl = new AbortController();
      const stop = () => ctl.abort();
      if (signal?.aborted) ctl.abort();
      else signal?.addEventListener?.('abort', stop, { once: true });
      let sawAnswerToken = false;
      const beatStatus = payload => { markInferenceBeat(); onStatus?.(payload); };
      const beatToken = (chunk, acc) => {
        if (chunk) sawAnswerToken = true;
        markInferenceToken();
        onToken?.(chunk, acc);
      };
      // Fed the watchdog too, and that is not a detail: a model can think for forty seconds
      // before its first answer token, and a guard that only counts answer tokens calls
      // that a stall and kills a turn that was working.
      const beatReasoning = (thought, meta) => {
        markInferenceBeat();
        onReasoning?.(thought, meta);
        if (enforceCap && !sawAnswerToken && thinkingCapExceeded(thought)) {
          thinkingCapHit = true;
          ctl.abort();
        }
      };
      return runBrowserInference(stepLabel, () => {
        if (step.kind === 'byok') {
          // Read here, at the moment it is used, and straight from storage rather
          // than from the attempt: a key that was removed in another tab between
          // building the chain and running it is a key that is not ours to send.
          const sel = resolveByokSelection(loadByok(), step.id);
          if (!sel) throw new Error('That key is no longer saved in this browser.');
          return streamByokChat({
            baseUrl: sel.entry.baseUrl,
            apiKey: sel.entry.apiKey,
            model: sel.model,
            wire: sel.provider.wire,
            messages,
            systemPrompt,
            // The photo travels with the request, in the shape the provider's own wire
            // format wants. `step.vision` is the same flag the local engines are handed
            // theirs behind, so an attempt that is not carrying one cannot be given one
            // by accident if this chain grows another kind.
            imageUrls: step.vision ? imageUrls : [],
            // `defaultReplyTokens` is the same call every local engine makes: it
            // returns the budget from Settings if somebody moved it, and the
            // argument only when nobody has. So a deliberate 200 is still 200 here,
            // and an untouched turn gets the longer answer a remote model can
            // afford. Passing `maxTokens` straight through would have ignored the
            // control; taking the maximum of the two would have overridden it.
            maxTokens: defaultReplyTokens(BYOK_MAX_TOKENS),
            temperature,
            signal: ctl.signal,
            onStatus: beatStatus,
            onToken: beatToken,
            onReasoning: beatReasoning
          });
        }
        if (step.kind === 'server') {
          return streamServerChat({ modelId: step.id, messages, systemPrompt, maxTokens, temperature, signal: ctl.signal, onStatus: beatStatus, onToken: beatToken, onReasoning: beatReasoning });
        }
        if (step.kind === 'wllama') {
          // The message list goes to every engine exactly as the visitor wrote it. It used
          // to be shaped per model here, to ask a reasoner not to reason; the readers now
          // show the reasoning, so the switch belongs to whoever typed `/think` or
          // `/no_think` and to the model's own default.
          return streamWllamaChat({ ggufFile: step.gguf, ggufUrl: step.ggufUrl || null, hfRepo: step.hfRepo, hfQuant: step.hfQuant, ggufQuants: step.ggufQuants, mmprojFile: step.mmprojFile || null, imageUrls: step.vision ? imageUrls : [], messages, systemPrompt, maxTokens, temperature, useWebGPU: step.webgpu, signal: ctl.signal, onStatus: beatStatus, onToken: beatToken, onReasoning: beatReasoning });
        }
        if (step.kind === 'webgllm') {
          // One of the twenty models webgllm can run is a Thinking build, and it is handed
          // the same list as every other engine: a second engine with its own prompt rules
          // is a second engine that answers a different question than the one on screen.
          return streamWebgllmTurn({ hfRepo: step.hfRepo, messages, systemPrompt, maxTokens, temperature, signal: ctl.signal, onStatus: beatStatus, onToken: beatToken, onReasoning: beatReasoning });
        }
        return streamBrowserChat({ modelId: step.id, messages, imageUrls: step.vision ? imageUrls : [], systemPrompt, maxTokens, temperature, preferredDevice: step.dev, signal: ctl.signal, onStatus: beatStatus, onToken: beatToken, onReasoning: beatReasoning });
      }, { kind: step.kind, signal: ctl.signal })
        .finally(() => signal?.removeEventListener?.('abort', stop));
    };
    const answered = (text, nudged) => {
      telLog('ai', nudged ? 'fallback attempt answered after a thinking nudge' : 'fallback attempt answered', {
        step: step.step || step.kind,
        attempt: i + 1,
        ms: elapsedMs(tAttempt),
        replyChars: String(text || '').length,
        forced: step.forced ? 'yes' : 'no',
        nudged: nudged ? 'yes' : 'no'
      });
      return report(step, engineName, text);
    };
    // The cap's continuation. Same step, same bubble, one more run whose
    // message list ends with a nudge the visitor never typed and never sees
    // painted: `withThinkingNudge` hands the engines one more user turn, and
    // the turn on screen is untouched, so the response is not stopped — it is
    // restarted asking for the answer instead of more thought. Enforcing the
    // cap is off for this run (see the flag above), so a model that thinks
    // again is allowed to finish: one nudge a turn, never a loop.
    const nudgeOnce = async () => {
      nudged = true;
      telLog('ai', 'thinking cap reached; continuing the same step with an internal nudge', {
        step: step.step || step.kind,
        attempt: i + 1,
        ms: elapsedMs(tAttempt)
      });
      // Silent, on purpose. The cap has already stopped the run; restarting it
      // with the nudge needs no announcement, and announcing it read from the
      // visitor's side like the kitchen giving up mid-thought. The cap is off
      // for this run only (enforceCap=false below) and live again on the next
      // response, because `thinkingCapHit` is per attempt.
      return answered(await runStep(withThinkingNudge(msgList), false), true);
    };
    try {
      const text = await runStep(msgList, true);
      // An engine that swallows the abort and hands back its partial text
      // lands here rather than in the catch: the cap was still hit, so the
      // partial text is not the answer to return — the nudge is.
      if (thinkingCapHit && !signal?.aborted) return await nudgeOnce();
      return answered(text, false);
    } catch (err) {
      let failure = err;
      if (thinkingCapHit && !nudged && !signal?.aborted) {
        try {
          return await nudgeOnce();
        } catch (nudgeErr) {
          if (nudgeErr.name === 'AbortError' || signal?.aborted) throw nudgeErr;
          failure = nudgeErr;
        }
      }
      if (failure.name === 'AbortError' || signal?.aborted) throw failure;
      const cls = classifyAiFailure(failure);
      // A provider's own error body is the one message this kitchen prints
      // verbatim that it does not write, and a provider that echoes the
      // Authorization header back in a 401 is not hypothetical. So a BYOK failure
      // is scrubbed on the way to the log and to the screen, and carries the one
      // thing the general classifier cannot know: which of the four key problems
      // this is, and what to do about it.
      const said = String(failure?.message || failure);
      const safe = step.kind === 'byok' ? redactSecrets(said, heldKeys(loadByok())) : said;
      const hint = step.kind === 'byok' ? classifyByokFailure(safe).hint : '';
      telWarn('ai', 'fallback attempt failed', {
        step: step.step || step.kind,
        attempt: i + 1,
        ms: elapsedMs(tAttempt),
        cls: cls?.kind || 'unknown',
        forced: step.forced ? 'yes' : 'no',
        error: safe.slice(0, 200)
      });
      failures.push({
        step: stepLabel,
        message: `${safe.slice(0, 300)}${hint ? ` — ${hint}` : ''}`,
        cls
      });
    }
  }
  if (hasImages) {
    // The key is named in the sentence when a key was asked, because "nothing could
    // see it" reads as an excuse when the thing tried first is missing from it.
    const askedKey = attempts.find(a => a.kind === 'byok');
    const refusedPhoto = failures.some(f => f.cls?.kind === 'no-vision');
    // The door goes in the message and not only behind the report button in the model
    // panel. The person is reading the chat, and a failure that cannot be reported
    // from where it is read is a failure that goes unreported — which is the whole
    // reason a provider that cannot see is now asked anyway: the kitchen does not know
    // which keys see, and the only way it ever learns is somebody pressing this.
    const door = feedbackUrlFor({
      kind: 'bug',
      summary: refusedPhoto
        ? 'a provider refused the photo I attached'
        : 'nothing could look at the photo I attached',
      ...kitchenFactsFor({ appVersionLabel, isBackupBuild })
    });
    const said = [
      askedKey
        ? `Nothing on the chain could look at that photo. ${askedKey.label} was asked first on your own key, and the vision engines on this device could not run behind it.`
        : 'Nothing on this device could look at that photo: the vision engines did not run.',
      refusedPhoto
        ? 'A provider said it would not take the picture. That is worth telling us about — which keys see and which do not is not something this kitchen can know in advance, and one report is what makes the next answer better.'
        : 'A text-only model is still not offered the turn, so it cannot describe a photo it was never shown.',
      failures.length ? failures.map(f => `• ${f.step} → ${f.message}`).join('\n') : '',
      `[Report a bug](${door})`
    ].filter(Boolean).join('\n\n');
    noteModelFailure('text', said);
    throw new Error(said);
  }

  // Lead with the *cause*. A chain where all six runtimes died with the same
  // "Failed to fetch" is one network problem, not six model problems, and the
  // old wording buried that under a list of engine names.
  const headline = summarizeAiFailures(failures.map(f => f.cls).filter(Boolean));
  const isHostProblem = headline && (headline.kind === 'network' || headline.kind === 'offline');
  // Only mention device/server limits when the device is actually the problem.
  const diagHint = !isHostProblem && !gpuOk && !canTryServer
    ? ' This host has no local llama.cpp server and this browser has no usable WebGPU, so only small CPU models can run — pre-cache one in Settings → AI Models.'
    : '';

  // Ask the real source what it has, so the failure carries evidence and not
  // only engine names. Skipped when the device is offline: there is nothing to
  // ask, and the attempt would only add a second confusing network error.
  const facts = headline?.kind === 'offline' ? null : await modelSourceFactsFor(cfg, signal);
  // Five engines reporting "Failed to fetch" is not evidence that the network is
  // down when the host answered their metadata calls with HTTP 200 and only the
  // file download failed. The facts get the last word on the headline.
  const cause = reconcileAiFailureWithFacts(headline, facts);
  const sourceReport = renderModelSourceReport(facts, cause);

  if (cause) {
    const detail = cause.uniform
      ? `All ${cause.count} runtimes failed the same way.`
      : `${cause.count} runtimes failed, with different causes.`;
    const said = `${cause.title}. ${cause.hint}\n\n${detail}\n\n${failures.map(f => `• ${f.step} → ${f.message}`).join('\n')}${sourceReport}`;
    noteModelFailure('text', said);
    throw new Error(said);
  }
  const said = `Could not run ${cfg.label}.${diagHint}${sourceReport}`;
  noteModelFailure('text', said);
  throw new Error(said);
}

async function fetchStatus() {
  // While paused there is nothing to report, and probing the API on a static
  // host only produces a confusing 404/501 in the network log.
  if (isWaffleAiLocked()) return;
  try {
    const r = await fetch('./api/waffle-ai/status', { cache: 'no-store' });
    const ct = r.headers.get('content-type') || '';
    if (r.ok && ct.includes('application/json')) {
      const data = await r.json();
      modelState = { ...data, serverReachable: true };
    } else {
      modelState = { preCached: false, loaded: false, loading: false, serverReachable: false, available: [] };
    }
  } catch {
    modelState = { preCached: false, loaded: false, loading: false, serverReachable: false, available: [] };
  }
  updateStatusBadge();
}


/* ============================ bring your own key ============================ */

/**
 * Everything the settings panel needs to draw the BYOK section, with no key in it.
 *
 * Read fresh from storage on every call rather than cached in module state, for the
 * reason the chat store re-reads on open: another tab can change it, and a panel
 * that shows a key as saved when it is not — or the reverse — is worse than either
 * being a moment stale. A `localStorage` read and a small parse is microseconds,
 * so there is nothing to cache and a whole class of staleness not to have.
 *
 * The keys come back masked and the entries come back complete otherwise, because
 * the panel has to show which provider is connected, when its model list was
 * fetched, and what it is called — none of which is secret.
 */
export function byokSnapshot() {
  const config = loadByok();
  const selected = resolveByokSelection(config);
  const fallbackId = getSelectedTextModel();
  const fallback = TEXT_MODELS.find(m => m.id === fallbackId) || null;
  // The model a key was answering with, and what it would be called if it were put
  // back. Resolved here rather than in the panel, because "can this be switched back
  // to" is a question about the entries and not about the markup: a button that shows
  // up and then refuses on the press is worse than no button.
  const last = resolveByokSelection(config, config.lastSelected || undefined);
  return {
    providers: BYOK_PROVIDERS,
    selectedModel: config.selectedModel,
    lastSelected: config.lastSelected || '',
    lastSelectedLabel: last && !selected ? last.label : '',
    selected: selected
      ? { id: selected.id, providerId: selected.provider.id, label: selected.label, model: selected.model }
      : null,
    entries: config.entries.map(e => ({
      providerId: e.providerId,
      label: byokProvider(e.providerId)?.label || e.providerId,
      nickname: e.nickname,
      baseUrl: e.baseUrl,
      apiKeyMasked: maskApiKey(e.apiKey),
      hasKey: Boolean(e.apiKey),
      usable: entryIsUsable(e),
      models: e.models,
      modelsFetchedAt: e.modelsFetchedAt,
      updatedAt: e.updatedAt
    })),
    // Named because the panel has to say what happens when the key does not work,
    // and "the browser models answer" is only true of a model somebody can name.
    fallbackLabel: fallback ? fallback.label : fallbackId
  };
}

/** True when a provider of your own is selected and usable, and no image is involved. */
export function byokIsSelected() {
  return Boolean(resolveByokSelection(loadByok()));
}

/**
 * Saves one provider. Returns `{ ok, reason, field }` rather than throwing, because
 * every one of these failures is something a form shows next to the field it came
 * from — and because the reason is written for the person reading it, not for a log.
 */
export function byokSaveEntry(draft) {
  const providerId = String(draft?.providerId || '');
  const preset = byokProvider(providerId);
  if (!preset) {
    return { ok: false, field: 'providerId', reason: 'Pick a provider from the list, or choose "Any OpenAI-compatible endpoint" and type the address in.' };
  }
  const config = loadByok();
  const existing = config.entries.find(e => e.providerId === providerId) || null;

  // An empty key field on an edit means "keep the one that is saved", not "remove
  // it". Making somebody re-paste a secret to change a base URL is how keys end up
  // in clipboards, in password managers twice, and in screenshots.
  const apiKey = String(draft?.apiKey || '').trim() || existing?.apiKey || '';

  // A named provider's address is fixed (see `byokBaseUrlEditable`): the
  // draft's endpoint is only read for the two rows whose address is the
  // visitor's to type, and even there the store re-checks it on the way in.
  const urlCheck = checkBaseUrl(byokBaseUrlEditable(preset)
    ? (draft?.baseUrl ?? preset.baseUrl ?? '')
    : preset.baseUrl);
  if (!urlCheck.ok) return { ok: false, field: 'baseUrl', reason: urlCheck.reason };
  const keyCheck = checkApiKey(apiKey);
  if (!keyCheck.ok) return { ok: false, field: 'apiKey', reason: keyCheck.reason };

  const entry = sanitizeByokEntry({
    providerId,
    baseUrl: urlCheck.url,
    apiKey: keyCheck.key,
    nickname: draft?.nickname,
    // A model list already fetched is kept, so editing a nickname does not empty
    // the picker and make somebody ask the provider again.
    models: Array.isArray(draft?.models) ? draft.models : (existing?.models || []),
    modelsFetchedAt: Number(draft?.modelsFetchedAt) || existing?.modelsFetchedAt || 0,
    updatedAt: Date.now()
  });
  const saved = saveByok(withEntry(config, entry));
  if (!saved) {
    return {
      ok: false,
      field: 'apiKey',
      reason: 'This browser would not keep the key — private windows and a full storage quota both do this. Nothing was saved, so the key is not sitting here half-written.'
    };
  }
  // The saved entry comes back without the key in it. The panel has no use for the
  // plain text and a caller that never receives a secret cannot log one.
  return { ok: true, providerId, apiKeyMasked: maskApiKey(entry.apiKey), models: entry.models };
}

/** Takes a provider out, and turns BYOK off if the model in use was theirs. */
export function byokRemoveEntry(providerId) {
  const config = loadByok();
  const saved = saveByok(withoutEntry(config, providerId));
  if (!saved) return { ok: false, reason: 'This browser would not write the change, so the key is still here. Nothing was removed.' };
  return { ok: true, selectedModel: withoutEntry(config, providerId).selectedModel };
}

/**
 * Chooses the model that answers, or `''` to hand the kitchen back to its own.
 *
 * Refuses a model whose provider has no usable key rather than saving a selection
 * that would fail on the next message: a picker that lets you choose something
 * that cannot work is a picker that produces an error message instead of an answer.
 */
export function byokSelectModel(modelId) {
  const config = loadByok();
  const next = String(modelId || '').trim();
  if (next && !resolveByokSelection(config, next)) {
    return { ok: false, reason: 'That model needs a working key for its provider saved here first.' };
  }
  // A model typed in by hand joins the list of the key it belongs to.
  //
  // The selection was always saved, at the top level of the config, and it survived
  // a reload, a fetched model list and an edit of the key. What was not saved was
  // the name against the key, and that is the half a person can see: the picker
  // draws one chip per name in the entry's list, so a name that is not in the list
  // has no chip, and a row that says "2 models, list fetched just now" while the
  // model answering is a third one nobody can point at reads as a choice that did
  // not take. It is put at the front of the list rather than the end because the
  // list is capped, and the name somebody went to the trouble of typing is the one
  // worth keeping when it is trimmed.
  const parsed = parseByokModelId(next);
  const entries = parsed
    ? config.entries.map(e => (e.providerId === parsed.providerId && !e.models.includes(parsed.model)
      ? sanitizeByokEntry({ ...e, models: [parsed.model, ...e.models] })
      : e))
    : config.entries;
  // `lastSelected` is written only when something is being chosen, and left alone
  // when the kitchen is handed back. That is the whole mechanism: the pointer survives
  // the switch off, so the switch back on is one press and needs nothing retyped.
  const saved = saveByok({ ...config, entries, selectedModel: next, ...(next ? { lastSelected: next } : {}) });
  if (!saved) return { ok: false, reason: 'This browser would not keep that choice.' };
  // Reported rather than assumed, and reported as the state and not the action:
  // "the name is on the key now" is true whether this call put it there or it was
  // already there, and that is the question a caller has. A name longer than the
  // cap the list is trimmed to comes back shortened, in which case the selection
  // and the chip would disagree and this says so rather than implying otherwise.
  const onKey = Boolean(parsed
    && entries.some(e => e.providerId === parsed.providerId && e.models.includes(parsed.model)));
  return { ok: true, selectedModel: next, onKey };
}

/**
 * Hands the kitchen back to the key it was answering with before.
 *
 * The other half of the switch, and the half that was missing. Turning a key off was
 * one button; turning it back on meant finding the model again in a fetched list or
 * retyping a name, so the thing people actually did was delete the key — which loses
 * the secret as well as the choice, and then costs a trip to the provider's dashboard
 * to get it back. Nothing is deleted here: the entry, the key and the model name all
 * stay in storage, and this only moves the pointer that says which one answers.
 *
 * It re-checks that the model still resolves rather than trusting the stored id. A key
 * can have been edited, disabled or removed in another tab since, and a selection that
 * cannot work produces an error on the next message instead of an answer — which is the
 * failure `byokSelectModel` already refuses to save.
 */
export function byokSelectLast() {
  const config = loadByok();
  const last = String(config.lastSelected || '').trim();
  if (!last) return { ok: false, reason: 'There is no model on a key to go back to yet.' };
  return byokSelectModel(last);
}

/**
 * Asks the provider which models it serves, and saves the answer.
 *
 * This is why no model name is hardcoded anywhere in this kitchen. A preset could
 * carry a list, and it would be wrong within a month, and a wrong name in a picker
 * produces a 404 that reads as "your key is broken" — which sends somebody to
 * rotate a key that was never the problem.
 */
export async function byokFetchModels(providerId) {
  const config = loadByok();
  const entry = config.entries.find(e => e.providerId === providerId);
  const preset = byokProvider(providerId);
  if (!preset || !entryIsUsable(entry)) {
    return { ok: false, models: [], reason: 'Save a key for that provider first, then ask it what it serves.' };
  }
  try {
    const listed = await listByokModels({ baseUrl: entry.baseUrl, apiKey: entry.apiKey, wire: preset.wire });
    // A model somebody typed by hand stays on the key's list when the provider is
    // asked what it serves. Hand-typing exists for the models an endpoint does not
    // list — a local server behind a login, a fine-tune, an alias — so replacing
    // the list with the answer would delete the one name that was there because
    // the answer did not contain it, and would do it to the model that is
    // currently answering. It goes first, for the same reason it goes first when
    // it is typed: the list is capped, and this is the name worth keeping.
    const chosen = parseByokModelId(config.selectedModel);
    const models = chosen && chosen.providerId === providerId && !listed.includes(chosen.model)
      ? [chosen.model, ...listed]
      : listed;
    const saved = saveByok(withEntry(config, { ...entry, models, modelsFetchedAt: Date.now() }));
    return {
      ok: true,
      models,
      // The list arrived even if it could not be kept, so that is reported
      // separately rather than turned into a failure to fetch.
      kept: Boolean(saved),
      reason: saved ? '' : 'The provider answered, but this browser would not keep the list — it will be asked again next time.'
    };
  } catch (err) {
    // Scrubbed before it is returned: this text goes on screen, and the provider's
    // own 401 body is exactly where an echoed Authorization header would be.
    const said = redactSecrets(String(err?.message || err), heldKeys(config));
    return { ok: false, models: [], reason: said, hint: classifyByokFailure(said).hint };
  }
}

/** One model id, for the picker. Exported so the panel and the chain agree. */
export function byokIdFor(providerId, model) {
  return byokModelId(providerId, model);
}

export async function warmupWaffleAI() {
  // No background AI work while the feature is paused.
  if (isWaffleAiLocked()) return;
  // A static host (GitHub Pages) has no llama.cpp server, so this POST is a
  // guaranteed failure on every page load for every visitor. The status probe is
  // answered locally by the service worker, so check reachability through that
  // first and skip the warmup entirely when there is nothing to warm.
  if (modelState.serverReachable === null) await fetchStatus();
  if (modelState.serverReachable === false) return;
  try {
    const r = await fetch('./api/waffle-ai/warmup', { method: 'POST' });
    if (r.ok) {
      modelState = await r.json();
      updateStatusBadge();
    }
  } catch {}
}

export function activeTextCfg() {
  const id = getSelectedTextModel();
  // The menu, not the table. A model somebody pasted is on the menu and is not in
  // `TEXT_MODELS`, so searching the table would quietly answer with the first row
  // of it — a preference honoured by the picker, written to the badge, and then
  // run as a different model, which is the one failure this lookup must not have.
  return menuTextModels().find(m => m.id === id) || menuTextModels()[0];
}

function activeImageCfg() {
  // resolveImageModel, not a bare find: a saved selection can still name one of
  // the two Stable Diffusion checkpoints this kitchen shipped before 1.3 TVBR 2,
  // and that engine no longer exists. They land on the recommended model instead
  // of on `undefined` and a crash at generation time.
  return resolveImageModel(getSelectedImageModel());
}

/**
 * What a generated picture is captioned with.
 *
 * A thread saved before 1.3 TVBR 2 can still hold a picture from the old engine,
 * whose model id is retired. Naming it after the model that ships now would be a
 * lie about how it was made, so a retired id keeps the name it was generated
 * under and everything else is looked up.
 */
function imageModelLabel(r) {
  if (r?.modelName) return r.modelName;
  const id = r?.model || '';
  if (isRetiredImageModel(id)) return id === 'sd-turbo' ? 'SD-Turbo (retired engine)' : 'SDXS-512 (retired engine)';
  return resolveImageModel(id).name;
}

/**
 * Asked once per *release*, not once ever — and the stamp is the version.
 *
 * It used to be suppressed by having an answer at all, which meant anybody who
 * answered under 1.1.1 never saw the question again. That is exactly wrong for
 * 1.2: the answer now does something it did not do before (a HarmonyOS answer
 * puts the GPU first instead of last), and the window that asks it moved out of
 * the chat into its own dialog. So a release that changes what the answer means
 * asks once more, with the previous answer marked and one tap from being kept.
 *
 * The stamp is `appVersionLabel()` rather than the release number, so a test
 * build and the release it was built from each ask once: they are different
 * builds asking about different behaviour, and 1.2 TVAR 1 changes what an answer
 * decides just as much as 1.2 did.
 */
const KEY_OS_ASKED = 'waffle-ai-os-asked';

function osAskedThisRelease() {
  try { return localStorage.getItem(KEY_OS_ASKED) === appVersionLabel(); } catch { return false; }
}

function markOsAsked() {
  try { localStorage.setItem(KEY_OS_ASKED, appVersionLabel()); } catch {}
}

// Set while the question is open because somebody asked for it back from the
// device pill. Without it the next status update would re-render the question,
// see an answer already stored, and close the window the visitor just opened.
let osAskReopened = false;

/**
 * Ask which device this is, in its own window, until it has been answered.
 * Detection fills in the version and the capabilities, but a browser can hide or
 * rewrite its agent, and on HarmonyOS it often does; being told outranks
 * guessing, and the answer is what decides which runtimes get tried.
 *
 * It used to be a strip inside the chat dialog, which made the dialog a
 * different height on every device that had not answered yet — a window that
 * changes shape while a model is loading. As a modal the chat keeps its shape
 * and the question sits on top of it.
 */
function renderOsAsk() {
  if (!overlayEl) return;
  const box = overlayEl.querySelector('#waffle-ai-os-ask');
  const choices = overlayEl.querySelector('#waffle-ai-os-choices');
  if (!box || !choices) return;
  if (osAskReopened) return;
  const declared = getDeclaredOS();
  if (osAskedThisRelease()) {
    box.hidden = true;
    return;
  }
  box.hidden = false;

  const answered = () => {
    osAskReopened = false;
    markOsAsked();
    box.hidden = true;
    detectDeviceDiagnostics().then(d => { deviceDiag = d; updateStatusBadge(); }).catch(() => {});
  };

  choices.innerHTML = OS_CHOICES.map(c =>
    `<button type="button" class="gbtn waffle-os-btn${c.id === declared ? ' is-current' : ''}" data-os="${c.id}"${c.id === declared ? ' aria-pressed="true"' : ''}>${esc(c.label)}</button>`
  ).join('') + '<button type="button" class="gbtn waffle-mini-btn" id="waffle-os-skip">Let it detect</button>';
  choices.querySelectorAll('[data-os]').forEach(btn => {
    btn.addEventListener('click', () => {
      playPop?.(620);
      setDeclaredOS(btn.dataset.os);
      answered();
    });
  });
  // "Let it detect", the ✕ and the backdrop all mean the same thing: go with
  // what detection found, and stop asking.
  const detect = () => { playPop?.(420); clearDeclaredOS(); answered(); };
  choices.querySelector('#waffle-os-skip')?.addEventListener('click', detect);
  box.querySelector('#waffle-os-close')?.addEventListener('click', detect);
  box.addEventListener('click', e => { if (e.target === box) detect(); });
}

/**
 * The device popup: what the pill opens.
 *
 * The header used to print the whole 887-character disclaimer inline on every
 * visit. It is unchanged and in here instead, next to the two things that make it
 * concrete — the profile this device was recognised as, and the hardware facts the
 * runtime choices are made from. A short warning stays on screen; the detail is one
 * tap away and is not repeated in four places at once.
 */
function openDeviceModal() {
  if (!overlayEl) return;
  const box = overlayEl.querySelector('#waffle-ai-device-modal');
  if (!box) return;
  box.hidden = false;
  if (!box.dataset.wired) {
    box.dataset.wired = '1';
    const close = () => { playPop?.(420); box.hidden = true; };
    box.querySelector('#waffle-device-modal-close')?.addEventListener('click', close);
    box.addEventListener('click', e => { if (e.target === box) close(); });
    // The device question is reachable from here, and the two are both overlays —
    // so this one steps aside instead of stacking on top of the other.
    box.querySelector('#waffle-ai-device-os-ask')?.addEventListener('click', () => {
      box.hidden = true;
      reopenOsAsk();
    });
  }
  renderDeviceFacts();
  box.querySelector('#waffle-device-modal-close')?.focus();
}

/**
 * The hardware the runtimes are chosen from, in the same words Settings uses. A
 * skipped model or a refused image generation should be explainable from here
 * rather than looking like a random failure.
 */
function renderDeviceFacts() {
  if (!overlayEl) return;
  const factsEl = overlayEl.querySelector('#waffle-ai-device-facts');
  if (!factsEl) return;
  const d = deviceDiag || {};
  const gb = n => `${(n / 1024 ** 3).toFixed(1)} GB`;
  const bits = [
    `${d.cores || '?'} cores`,
    d.deviceMemoryGB ? `${d.deviceMemoryGB} GB RAM` : 'RAM unknown',
    `wasm budget ${gb(d.wasmBudgetBytes || 0)}`,
    d.hasOPFS ? 'OPFS ok' : 'no OPFS (pre-cache unavailable)',
    d.storageQuotaMB ? `storage ${Math.round((d.storageUsageMB || 0) / 1024)} / ${Math.round(d.storageQuotaMB / 1024)} GB used` : null,
    d.wllamaGpuSafe ? 'llama.cpp WebGPU safe' : 'llama.cpp WebGPU blocked (this browser exposes no FP16) → CPU',
    d.adapterFactLine || null,
    d.canThread ? 'multi-thread ok' : 'single-thread (no COOP/COEP on static hosts)',
    imageCaps.hasWebGPU
      ? `image model: WebGPU ok${imageCaps.hasF16 ? ' · fp16' : ''} · ${imageCaps.mode} build`
      : 'image model: no WebGPU here, so /imagine cannot run',
    // Whether a long run can be protected at all on this browser. Where it cannot,
    // the fact belongs here rather than in a failure message after the fact.
    screenLockState().supported
      ? 'screen lock: held while a picture generates'
      : 'screen lock: not available in this browser, so a hidden tab can be paused mid-run'
  ].filter(Boolean);
  factsEl.textContent = bits.join(' · ');
  factsEl.hidden = false;
}

/**
 * The door back to the question: the device pill in the header. Reopening shows
 * the current answer marked, so "HarmonyOS" can be corrected rather than only
 * cleared.
 */
function reopenOsAsk() {
  if (!overlayEl) return;
  const box = overlayEl.querySelector('#waffle-ai-os-ask');
  const choices = overlayEl.querySelector('#waffle-ai-os-choices');
  if (!box || !choices) return;
  osAskReopened = true;
  const declared = getDeclaredOS();
  choices.innerHTML = OS_CHOICES.map(c =>
    `<button type="button" class="gbtn waffle-os-btn${c.id === declared ? ' is-current' : ''}" data-os="${c.id}"${c.id === declared ? ' aria-pressed="true"' : ''}>${esc(c.label)}</button>`
  ).join('') + '<button type="button" class="gbtn waffle-mini-btn" id="waffle-os-skip">Let it detect</button>';
  const answered = () => {
    osAskReopened = false;
    markOsAsked();
    box.hidden = true;
    detectDeviceDiagnostics().then(d => { deviceDiag = d; updateStatusBadge(); }).catch(() => {});
  };
  choices.querySelectorAll('[data-os]').forEach(btn => {
    btn.addEventListener('click', () => { playPop?.(620); setDeclaredOS(btn.dataset.os); answered(); });
  });
  const detect = () => { playPop?.(420); clearDeclaredOS(); answered(); };
  choices.querySelector('#waffle-os-skip')?.addEventListener('click', detect);
  box.querySelector('#waffle-os-close')?.addEventListener('click', detect);
  box.hidden = false;
  choices.querySelector('.is-current, [data-os]')?.focus?.();
}

function updateStatusBadge(customNote) {
  if (!overlayEl) return;
  const badge = overlayEl.querySelector('#waffle-ai-badge');
  const toggleBtn = overlayEl.querySelector('#waffle-ai-models-btn');
  const diagEl = overlayEl.querySelector('#waffle-ai-device-status');
  const tCfg = activeTextCfg();
  const iCfg = activeImageCfg();
  // A key of your own is what answers, so it is what this overlay names. Every
  // branch below describes a model on this device — its size, its quant, whether
  // it is loaded, whether a GPU can hold its weights — and with a key saved all
  // of that is about the fallback behind the key rather than about the thing
  // answering. Naming a local model here read as the kitchen preferring its own
  // models to the key, which is the opposite of the order the chain is built in.
  // An image turn still names the image model, because a key is text: /imagine
  // runs on this device whatever else is answering.
  const keySel = imageMode ? null : resolveByokSelection(loadByok());
  // The open-models warning comes off while a key of your own is answering:
  // `aiWarningsFor` owns that rule, and this line is its header copy. It is
  // read from the plain selection rather than `keySel`, because the warning
  // is about which models answer text turns, and image mode does not change
  // what answers them.
  const openWarn = overlayEl.querySelector('#waffle-ai-open-warning');
  if (openWarn) openWarn.hidden = !aiWarningsFor({ byok: Boolean(resolveByokSelection(loadByok())) }).includes(AI_OPEN_WEIGHTS_WARNING);
  if (toggleBtn) {
    toggleBtn.textContent = imageMode
      ? `🎨 ${iCfg.name} · ⚙`
      : keySel ? `🔑 ${keySel.model} · ⚙` : `🤖 ${tCfg.label} · ⚙`;
  }
  if (diagEl) {
    diagEl.textContent = deviceDiag.summaryLabel;
    diagEl.className = `waffle-device-pill is-door ${deviceDiag.hasRisk ? 'is-risk' : 'is-ok'}`;
    diagEl.title = `${deviceDiag.deviceNote || deviceDiag.summaryLabel}\n\nTap to say which device this is. The same tap opens the full warning and what was detected here.`;
    // The pill is the way back to the device question once it has been answered
    // or dismissed, so it has to look and act like something you can press. It now
    // opens the device popup, which holds that question alongside the long
    // disclaimer the header no longer prints inline.
    if (!diagEl.dataset.osDoor) {
      diagEl.dataset.osDoor = '1';
      diagEl.tabIndex = 0;
      diagEl.setAttribute('role', 'button');
      diagEl.addEventListener('click', () => { playPop?.(520); openDeviceModal(); });
      diagEl.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playPop?.(520); openDeviceModal(); }
      });
    }
  }
  renderOsAsk();
  const noteEl = overlayEl.querySelector('#waffle-ai-device-note');
  if (noteEl) {
    // The profile this device was recognised as, in plain words: which browser
    // and Chromium baseline, whether an NPU is reachable at all, and what the
    // WASM heap is allowed to be. When AI fails on a Huawei or HarmonyOS tablet
    // this is the part that explains why.
    const note = deviceDiag.deviceNote || '';
    noteEl.textContent = note;
    noteEl.hidden = !note;
  }
  renderDeviceFacts();
  if (!badge) return;
  if (customNote) {
    badge.textContent = customNote;
    badge.className = 'waffle-ai-badge is-busy';
    return;
  }
  if (imageMode) {
    // There is no "WASM CPU Fallback" for the image model any more. FLUX.2 Klein's
    // transformer is hand-written WGSL, so a browser without WebGPU has no slower
    // path to fall back to — it has no path. The old label promised one.
    const gpuLabel = imageCaps.hasWebGPU
      ? `WebGPU · ${imageCaps.mode || 'desktop'} build`
      : 'needs WebGPU · not available here';
    badge.textContent = `${iCfg.name} · ${gpuLabel}`;
    badge.className = imageCaps.hasWebGPU ? 'waffle-ai-badge is-ready' : 'waffle-ai-badge is-busy';
    return;
  }
  if (keySel) {
    badge.textContent = isGenerating ? `${keySel.label} · Writing…` : `${keySel.label} · on your key`;
    badge.className = isGenerating ? 'waffle-ai-badge is-busy' : 'waffle-ai-badge is-ready';
    return;
  }
  if (tCfg.kind === 'browser') {
    badge.textContent = `${tCfg.label} · ${tCfg.badge}`;
    badge.className = isGenerating ? 'waffle-ai-badge is-busy' : 'waffle-ai-badge is-ready';
    return;
  }
  if (isGenerating) {
    badge.textContent = `${tCfg.label} · Thinking…`;
    badge.className = 'waffle-ai-badge is-busy';
  } else if (modelState.loaded && modelState.modelId === tCfg.id) {
    badge.textContent = `${tCfg.label} · Ready`;
    badge.className = 'waffle-ai-badge is-ready';
  } else if (modelState.serverReachable && modelState.preCached) {
    if (modelState.error) {
      badge.textContent = `${tCfg.label} · ${modelState.error}`;
      badge.className = 'waffle-ai-badge is-warn';
    } else {
      badge.textContent = `${tCfg.label} · Pre-cached`;
      badge.className = 'waffle-ai-badge';
    }
  } else {
    badge.textContent = `${tCfg.label} · ${deviceDiag.hasWebGPU ? 'Browser WebGPU' : 'Browser WASM'}`;
    badge.className = 'waffle-ai-badge is-ready';
  }
}

function renderAttachments() {
  if (!overlayEl) return;
  const shelf = overlayEl.querySelector('#waffle-ai-files');
  if (!shelf) return;
  shelf.hidden = attachments.length === 0;
  shelf.innerHTML = attachments.map((f, idx) => `
    <span class="waffle-attach-pill">
      ${f.imageUrl ? `<img class="waffle-attach-thumb" src="${f.imageUrl}" alt="">` : ''}
      <span>${f.imageUrl ? '🖼' : '📎'} ${esc(f.name)} (${Math.max(1, Math.round(f.text.length / 1024))} KB)</span>
      <button type="button" class="waffle-attach-x" data-rm-file="${idx}" aria-label="Remove ${esc(f.name)}">✕</button>
    </span>
  `).join('');
  shelf.querySelectorAll('[data-rm-file]').forEach(btn => {
    btn.addEventListener('click', () => {
      attachments.splice(Number(btn.dataset.rmFile), 1);
      renderAttachments();
    });
  });
}

/* ------------------------------------------------------------------ *
 * Painting the feed while a reply streams in
 *
 * renderMessages() rebuilds the whole feed: every message's markdown is
 * parsed again and feed.innerHTML is replaced, so every image element in
 * the thread is destroyed and recreated. That is the right thing to do
 * once, and a wasteful thing to do per token — a 500-token answer in a
 * long thread used to mean 500 full rebuilds of work that the screen can
 * only show 60 times a second anyway.
 *
 * So streaming asks for a paint instead of doing one. Requests collapse
 * into one rebuild per animation frame, which keeps the reply visibly
 * streaming and cuts the main-thread work to the rate the display can
 * use. Every path that means "show this now" — a finished reply, a
 * runtime note, a closed overlay — goes through renderMessagesNow(),
 * which cancels a queued frame rather than leaving it to paint a state
 * that has already moved on.
 * ------------------------------------------------------------------ */
let feedFrame = 0;
let cancelFeedFrame = () => {};
/** Which bubble a queued paint may repaint alone, or -1 for a full render. */
let feedStreamIdx = -1;

function scheduleFeedRender(streamIdx = -1) {
  if (streamIdx >= 0) feedStreamIdx = streamIdx;
  if (feedFrame) return;
  const paint = () => {
    feedFrame = 0;
    cancelFeedFrame = () => {};
    const idx = feedStreamIdx;
    feedStreamIdx = -1;
    if (idx >= 0 && paintStreamingMessage(idx)) return;
    renderMessages();
  };
  if (typeof requestAnimationFrame === 'function') {
    feedFrame = requestAnimationFrame(paint);
    cancelFeedFrame = () => cancelAnimationFrame(feedFrame);
  } else {
    // No frames to wait for (a test shim, or a page with no display): a short
    // timer still collapses a burst of tokens into one rebuild.
    feedFrame = setTimeout(paint, 16);
    cancelFeedFrame = () => clearTimeout(feedFrame);
  }
}

function renderMessagesNow() {
  if (feedFrame) { cancelFeedFrame(); feedFrame = 0; cancelFeedFrame = () => {}; }
  feedStreamIdx = -1;
  renderMessages();
}

/** Wire the copy/download buttons of code and file boxes anywhere in `root`. */
function wireArtifactButtons(root) {
  root.querySelectorAll('[data-copy-artifact]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const art = codeArtifacts[Number(btn.dataset.copyArtifact)];
      if (!art) return;
      const ok = await copyToClipboard(art.code);
      btn.textContent = ok ? 'Copied!' : 'Failed';
      setTimeout(() => { btn.textContent = 'Copy'; }, 1200);
    });
  });

  root.querySelectorAll('[data-dl-artifact]').forEach(btn => {
    btn.addEventListener('click', () => {
      const art = codeArtifacts[Number(btn.dataset.dlArtifact)];
      if (!art) return;
      playPop(620);
      if (art.fileName.toLowerCase().endsWith('.docx')) {
        triggerFileDownload(createDocxBlob(art.code, art.fileName.replace(/\.docx$/i, '')), art.fileName);
      } else {
        triggerFileDownload(art.code, art.fileName);
      }
    });
  });
}

/**
 * Repaint the one bubble a streaming reply is arriving in, and nothing else.
 *
 * This is the win that does not depend on how fast the model is. A full render
 * re-parses the markdown of every message in the thread and replaces the whole
 * feed, which also destroys and recreates every image element in it — so the
 * cost of showing one more token grew with the length of the conversation. On a
 * long thread that is most of what the chat spends its main thread on, and it
 * happens whether tokens arrive at 15 a second or 150.
 *
 * Every condition it cannot vouch for sends it back to renderMessages(), which
 * is slower and always correct.
 */
function paintStreamingMessage(idx) {
  if (!overlayEl || idx < 0) return false;
  const m = messages[idx];
  // Only a plain assistant reply still streaming can be painted on its own.
  if (!m || m.role === 'user' || m.imageProgress || m.imageResult || m.imageCutOff) return false;
  if (idx !== messages.length - 1 || !isGenerating) return false;
  const feed = overlayEl.querySelector('#waffle-ai-feed');
  if (!feed || feed.children.length !== messages.length) return false;
  const bubble = feed.children[idx];
  const body = bubble?.querySelector('.waffle-msg-body');
  const base = feedArtifactBase[idx];
  if (!body || !Number.isFinite(base)) return false;

  // This bubble's artifacts are the tail of the list. Dropping them and letting
  // the formatter rebuild them from the same base is what keeps every earlier
  // bubble's buttons pointing at the entries they were rendered with.
  codeArtifacts.length = base;
  body.innerHTML = reasoningHtml(m, true)
    + (m.content ? formatWaffleMarkdown(m.content, true) : thinkingHtml(true))
    + '<span class="waffle-cursor" aria-hidden="true">\u258c</span>';
  wireArtifactButtons(bubble);
  feed.scrollTop = feed.scrollHeight;
  return true;
}

function renderMessages() {
  if (!overlayEl) return;
  const feed = overlayEl.querySelector('#waffle-ai-feed');
  const starters = overlayEl.querySelector('#waffle-ai-starters');
  if (!feed) return;

  codeArtifacts = [];
  feedArtifactBase = [];
  feedStreamIdx = -1;

  feed.innerHTML = messages.map((m, idx) => {
    const isUser = m.role === 'user';
    const streamingNow = !isUser && isGenerating && idx === messages.length - 1;
    const streamingCursor = streamingNow && !m.imageProgress ? '<span class="waffle-cursor" aria-hidden="true">▌</span>' : '';
    const fileNote = isUser && m.fileNames?.length
      ? `<div class="waffle-msg-files">${m.fileNames.map(n => `<span class="waffle-msg-file-tag">📎 ${esc(n)}</span>`).join('')}</div>`
      : '';
    const imgNote = isUser && m.imageUrls?.length
      ? `<div class="waffle-msg-images">${m.imageUrls.map(u => `<img class="waffle-msg-img" src="${u}" alt="Uploaded image">`).join('')}</div>`
      : '';

    feedArtifactBase[idx] = codeArtifacts.length;

    let bodyHtml = '';
    if (isUser) {
      bodyHtml = `<p class="waffle-md-p">${esc(m.displayContent ?? m.content).replace(/\n/g, '<br>')}</p>`;
    } else if (m.imageResult) {
      const r = m.imageResult;
      bodyHtml = `
        <div class="waffle-gen-img-card">
          <img class="waffle-gen-img" src="${r.dataUrl}" alt="${esc(m.imagePrompt || 'Generated image')}">
          <div class="waffle-gen-meta">
            <span>${esc(imageModelLabel(r))} · ${esc(r.backend || '')} · ${r.steps} step${r.steps > 1 ? 's' : ''} · ${(r.timeMs / 1000).toFixed(1)}s · seed ${r.seed}</span>
          </div>
          ${m.enhancedPrompt ? `<p class="waffle-gen-prompt">Prompt: <em>${esc(m.enhancedPrompt)}</em></p>` : ''}
          <div class="waffle-msg-actions">
            <button type="button" class="waffle-mini-btn is-primary" data-dl-img="${idx}">⬇ Save PNG</button>
            <button type="button" class="waffle-mini-btn" data-vary-img="${idx}">🎲 Vary Seed</button>
            <button type="button" class="waffle-mini-btn" data-art-img="${idx}">🎨 Edit in Art Studio</button>
          </div>
        </div>
      `;
    } else if (m.imageCutOff) {
      bodyHtml = `
        <div class="waffle-img-cut">
          ${formatWaffleMarkdown(m.content, streamingNow)}
          <div class="waffle-msg-actions">
            <button type="button" class="waffle-mini-btn is-primary" data-img-resume="${idx}">▶ Run it again</button>
            <button type="button" class="waffle-mini-btn" data-img-dismiss="${idx}">Dismiss</button>
          </div>
        </div>
      `;
    } else if (m.imageProgress) {
      const p = m.imageProgress;
      // A number this run cannot back up is not printed as one. `indeterminate`
      // means the engine named a stage but reported no fraction for it, so the bar
      // stripes and the seconds keep counting instead — that clock is the one
      // signal here guaranteed to be telling the truth. The old markup printed a
      // hard `Math.max(4, percent)` and a hard number, which is how a first run
      // spent several minutes announcing "4%" while gigabytes arrived.
      const pct = Number.isFinite(p.percent) ? p.percent : null;
      const width = p.indeterminate ? Math.max(8, Math.min(99, pct ?? 8)) : Math.max(2, pct ?? 0);
      const facts = [
        p.suspendedMs ? `the system paused this tab for ${humanDuration(p.suspendedMs)}` : '',
        p.totalMB ? `${p.loadedMB ?? 0} MB of ${p.totalMB} MB${p.shards ? ` · part ${p.shard} of ${p.shards}` : ''}` : '',
        p.etaMs ? `about ${humanDuration(p.etaMs)} left, estimated` : '',
        p.step && p.steps ? `step ${p.step} of ${p.steps}` : '',
        p.elapsedMs ? `${humanDuration(p.elapsedMs)} in` : ''
      ].filter(Boolean);
      bodyHtml = `
        <div class="waffle-img-progress${p.indeterminate ? ' is-indeterminate' : ''}">
          <div class="waffle-img-prog-head">
            <span>🎨 ${esc(p.stage || 'Preparing image model…')}</span>
            <b>${p.indeterminate ? '…' : `${pct ?? 0}%`}</b>
          </div>
          <div class="waffle-img-prog-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"${pct === null || p.indeterminate ? ' aria-valuetext="still working"' : ` aria-valuenow="${pct}"`}><span style="width:${width}%"></span></div>
          ${facts.length ? `<small class="waffle-img-prog-facts">${esc(facts.join(' · '))}</small>` : ''}
          ${p.detail ? `<small class="waffle-img-prog-detail" title="${esc(p.detail)}">${esc(p.detail)}</small>` : ''}
        </div>
      `;
    } else {
      bodyHtml = reasoningHtml(m, streamingNow)
        + (m.content ? formatWaffleMarkdown(m.content, streamingNow) : thinkingHtml(streamingNow));
    }

    const webSourcesBar = !isUser && m.webSources?.length
      ? `<div class="waffle-web-sources"><span class="waffle-web-label">🌐 Sources:</span>${m.webSources.map(s => `<a class="waffle-web-chip" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)} · <small>${esc(s.source)}</small></a>`).join('')}</div>`
      : '';
    const exportBar = !isUser && !streamingNow && m.content && !m.imageResult
      ? `<div class="waffle-msg-actions">
           <button type="button" class="waffle-mini-btn" data-copy-msg="${idx}">Copy</button>
           <button type="button" class="waffle-mini-btn" data-docx-msg="${idx}">⬇ Save .docx</button>
           <button type="button" class="waffle-mini-btn" data-md-msg="${idx}">⬇ Save .md</button>
         </div>`
      : '';
    const runtimeNote = !isUser && m.runtimeNote
      ? `<div class="waffle-msg-runtime">${m.runtimeNote}</div>`
      : '';
    // Agent Mode's reviewed-file actions. The plan is re-derived from the
    // reply's own file fences on every render, so only the small PR status
    // on the message is ever stored — never a second copy of the file bodies.
    const agentPlan = !isUser && !streamingNow ? agentPlanForMessage(m) : null;
    const agentStatus = m.agentPlanStatus || null;
    const agentPrNumber = agentStatus?.pr?.number || null;
    const agentBar = agentPlan
      ? `<div class="waffle-agent-plan">
           <span class="waffle-agent-plan-files">🤖 ${agentPlan.files.length} proposed file${agentPlan.files.length === 1 ? '' : 's'}: ${agentPlan.files.map(f => esc(f.path)).join(', ')}</span>
           <span class="waffle-agent-plan-status">${esc(agentStatus?.statusText || 'Review the files above, then create the PR. Nothing reaches GitHub until you press it.')}</span>
           <span class="waffle-agent-plan-btns">
             <button type="button" class="waffle-mini-btn is-primary" data-agent-pr="${idx}" ${agentPrNumber || githubAgentBusy ? 'disabled' : ''}>${agentPrNumber ? `PR #${agentPrNumber} created` : 'Create PR from these files'}</button>
             <button type="button" class="waffle-mini-btn" data-agent-merge="${idx}" ${!agentPrNumber || agentStatus?.merged || githubAgentBusy ? 'disabled' : ''}>${agentStatus?.merged ? `PR #${agentPrNumber} merged ✓` : agentPrNumber ? `Merge PR #${agentPrNumber}` : 'Merge PR'}</button>
           </span>
         </div>`
      : '';
    return `
      <div class="waffle-msg ${isUser ? 'is-user' : 'is-bot'}">
        ${isUser ? '' : `<span class="waffle-msg-avatar" aria-hidden="true">${msgAvatarHTML()}</span>`}
        <div class="waffle-msg-bubble">
          <div class="waffle-msg-author">${isUser ? 'You' : (m.authorLabel || assistantSignature())}</div>
          ${runtimeNote}
          ${fileNote}
          ${imgNote}
          ${webSourcesBar}
          <div class="waffle-msg-body">${bodyHtml}${streamingCursor}</div>
          ${exportBar}
          ${agentBar}
        </div>
      </div>
    `;
  }).join('');

  wireArtifactButtons(feed);

  feed.querySelectorAll('[data-dl-img]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const m = messages[Number(btn.dataset.dlImg)];
      if (!m?.imageResult?.dataUrl) return;
      playPop(620);
      const blob = await (await fetch(m.imageResult.dataUrl)).blob();
      triggerFileDownload(blob, `waffle-ai-${m.imageResult.seed}.png`, 'image/png');
    });
  });

  feed.querySelectorAll('[data-vary-img]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = messages[Number(btn.dataset.varyImg)];
      if (!m?.imagePrompt || isGenerating) return;
      runImageGeneration(m.enhancedPrompt || m.imagePrompt, m.imagePrompt, false);
    });
  });

  feed.querySelectorAll('[data-art-img]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = messages[Number(btn.dataset.artImg)];
      if (!m?.imageResult?.dataUrl) return;
      playSparkle();
      closeWaffleAI();
      window.dispatchEvent(new CustomEvent('waffle-open-art-studio', { detail: { dataUrl: m.imageResult.dataUrl } }));
    });
  });

  feed.querySelectorAll('[data-img-resume]').forEach(btn => {
    btn.addEventListener('click', () => {
      const at = Number(btn.dataset.imgResume);
      const cut = messages[at]?.imageCutOff;
      if (!cut || isGenerating) return;
      playPop(600);
      // The notice goes and the run comes back, in the same place in the thread.
      messages.splice(at, 1);
      runImageGeneration(cut.prompt, cut.prompt, false);
    });
  });

  feed.querySelectorAll('[data-img-dismiss]').forEach(btn => {
    btn.addEventListener('click', () => {
      const at = Number(btn.dataset.imgDismiss);
      if (!messages[at]?.imageCutOff) return;
      playPop(420);
      messages.splice(at, 1);
      renderMessages();
    });
  });

  feed.querySelectorAll('[data-copy-msg]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const m = messages[Number(btn.dataset.copyMsg)];
      if (!m) return;
      const ok = await copyToClipboard(m.content);
      btn.textContent = ok ? 'Copied!' : 'Failed';
      setTimeout(() => { btn.textContent = 'Copy'; }, 1200);
    });
  });

  feed.querySelectorAll('[data-docx-msg]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = messages[Number(btn.dataset.docxMsg)];
      if (!m) return;
      playPop(620);
      triggerFileDownload(createDocxBlob(m.content, 'Waffle AI Note'), 'waffle-ai-note.docx');
    });
  });

  feed.querySelectorAll('[data-md-msg]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = messages[Number(btn.dataset.mdMsg)];
      if (!m) return;
      playPop(620);
      triggerFileDownload(m.content, 'waffle-ai-note.md', 'text/markdown;charset=utf-8');
    });
  });

  feed.querySelectorAll('[data-agent-pr]').forEach(btn => {
    btn.addEventListener('click', () => createPrForMessage(Number(btn.dataset.agentPr)));
  });

  feed.querySelectorAll('[data-agent-merge]').forEach(btn => {
    btn.addEventListener('click', () => mergePrForMessage(Number(btn.dataset.agentMerge)));
  });

  if (starters) {
    starters.hidden = messages.length > 1 || isGenerating;
  }
  feed.scrollTop = feed.scrollHeight;

  // One hook at the end of every repaint: streaming, image results, web answers
  // and file reads all land here, so none of them can forget to be saved.
  persistThread();
}

function syncComposerState() {
  if (!overlayEl) return;
  const sendBtn = overlayEl.querySelector('#waffle-ai-send');
  const stopBtn = overlayEl.querySelector('#waffle-ai-stop');
  const imgToggle = overlayEl.querySelector('#waffle-ai-img-toggle');
  const webToggle = overlayEl.querySelector('#waffle-ai-web-toggle');
  const docToggle = overlayEl.querySelector('#waffle-ai-doc-toggle');
  const agentToggle = overlayEl.querySelector('#waffle-ai-agent-mode-toggle');
  const agentPanel = overlayEl.querySelector('#waffle-ai-agent-panel');
  const input = overlayEl.querySelector('#waffle-ai-input');
  if (sendBtn) {
    sendBtn.hidden = isGenerating;
    sendBtn.textContent = imageMode ? 'Imagine' : webSearchMode ? 'Search & Ask' : 'Send';
  }
  if (stopBtn) stopBtn.hidden = !isGenerating;
  // Counted from the messages rather than from a flag, so a cleared chat, a fresh
  // one and an imported one all get the same answer without being told.
  const saveHtml = overlayEl.querySelector('#waffle-ai-save-html');
  if (saveHtml) saveHtml.hidden = !hasTranscript(messages);
  if (imgToggle) {
    imgToggle.classList.toggle('selected', imageMode);
    imgToggle.setAttribute('aria-pressed', String(imageMode));
  }
  if (webToggle) {
    webToggle.classList.toggle('selected', webSearchMode);
    webToggle.setAttribute('aria-pressed', String(webSearchMode));
  }
  if (docToggle) {
    docToggle.classList.toggle('selected', documentMode);
    docToggle.setAttribute('aria-pressed', String(documentMode));
  }
  if (agentToggle) {
    agentToggle.classList.toggle('selected', agentModeOnThisTurn());
    agentToggle.setAttribute('aria-pressed', String(agentModeOnThisTurn()));
  }
  if (agentPanel) agentPanel.hidden = !agentModeOnThisTurn();
  if (input) {
    input.placeholder = imageMode
      ? `Describe an image for ${activeImageCfg().name}…`
      : webSearchMode
        ? 'Ask with Web Search ON (e.g. latest news, GitHub repos, facts)…'
        : agentModeOnThisTurn()
          ? 'Give the coding agent a task — it replies with complete files in file fences…'
          : documentMode
            ? 'Ask for a document — it comes back as a downloadable .docx…'
            : 'Ask Sir Waffle, attach a file, /search <query>, or /imagine <prompt>…';
  }
  updateStatusBadge();
}

/* ============================== Agent Mode (early) ==============================
 * Backup kitchen only: the toggle and panel are not rendered on the public
 * page at all, and every turn re-checks `isBackupBuild()` before the agent
 * layer or any GitHub call is allowed near it. The model proposes files in
 * `file:` fences; the buttons under its reply are the only things that touch
 * GitHub, and merging is a second press after the pull request exists.
 */

function agentModeOnThisTurn() {
  return agentMode && isBackupBuild();
}

function setGithubAgentStatus(text) {
  const el = overlayEl?.querySelector('#waffle-ai-agent-status');
  if (el) el.textContent = String(text ?? '');
}

function paintGithubAgentPanel() {
  if (!overlayEl) return;
  const status = overlayEl.querySelector('#waffle-ai-agent-status');
  const repoEl = overlayEl.querySelector('#waffle-ai-agent-repo');
  const baseEl = overlayEl.querySelector('#waffle-ai-agent-base');
  const tokenEl = overlayEl.querySelector('#waffle-ai-agent-token');
  const linkBtn = overlayEl.querySelector('#waffle-ai-agent-link');
  const offBtn = overlayEl.querySelector('#waffle-ai-agent-disconnect');
  if (githubAgentLink) {
    // Fill only fields the visitor is not editing right now: repainting on
    // every composer sync would eat a half-typed token.
    if (repoEl && document.activeElement !== repoEl && !repoEl.value) repoEl.value = githubAgentLink.repo;
    if (baseEl && document.activeElement !== baseEl && !baseEl.value) baseEl.value = githubAgentLink.base || 'main';
    if (tokenEl && document.activeElement !== tokenEl && !tokenEl.value) tokenEl.value = githubAgentLink.token;
    if (status && !githubAgentBusy) {
      status.textContent = `Linked to ${githubAgentLink.repo}${githubAgentLink.login ? ` as ${githubAgentLink.login}` : ''} · base ${githubAgentLink.base || 'main'}.`;
    }
    if (linkBtn) linkBtn.textContent = '🔗 Re-link GitHub';
    if (offBtn) offBtn.disabled = githubAgentBusy;
  } else {
    if (status && !githubAgentBusy) status.textContent = 'Not linked yet. Paste a fine-grained token for one repository, then link it.';
    if (linkBtn) linkBtn.textContent = '🔗 Link GitHub';
    if (offBtn) offBtn.disabled = true;
  }
}

/** The model's proposed files for one finished Agent Mode reply, or null. */
function agentPlanForMessage(m) {
  if (!m || m.role === 'user' || !m.agentMode || !m.content) return null;
  const plan = parseAgentFilePlan(m.content);
  return plan.files.length ? plan : null;
}

async function linkGithubFromPanel() {
  if (githubAgentBusy) return;
  const repoEl = overlayEl?.querySelector('#waffle-ai-agent-repo');
  const baseEl = overlayEl?.querySelector('#waffle-ai-agent-base');
  const tokenEl = overlayEl?.querySelector('#waffle-ai-agent-token');
  githubAgentBusy = true;
  setGithubAgentStatus('Linking GitHub…');
  paintGithubAgentPanel();
  try {
    githubAgentLink = await linkGitHub(fetch, {
      token: tokenEl?.value || '',
      repoInput: repoEl?.value || '',
      base: baseEl?.value || 'main'
    });
    saveGitHubAgentLink(githubAgentLink);
    playSparkle();
  } catch (err) {
    githubAgentLink = null;
    setGithubAgentStatus(`Link failed: ${err.message}`);
  } finally {
    githubAgentBusy = false;
    paintGithubAgentPanel();
  }
}

function disconnectGithubFromPanel() {
  githubAgentLink = null;
  clearGitHubAgentLink();
  const tokenEl = overlayEl?.querySelector('#waffle-ai-agent-token');
  if (tokenEl) tokenEl.value = '';
  paintGithubAgentPanel();
  playPop(420);
}

async function createPrForMessage(idx) {
  const m = messages[idx];
  const plan = agentPlanForMessage(m);
  if (!plan || githubAgentBusy) return;
  if (!githubAgentLink?.token) {
    setGithubAgentStatus('Link GitHub first — the panel above the composer holds the token.');
    return;
  }
  githubAgentBusy = true;
  m.agentPlanStatus = { statusText: 'Creating the branch and pull request…' };
  renderMessages();
  try {
    const outcome = await createAgentPullRequest(fetch, githubAgentLink, plan);
    m.agentPlanStatus = {
      branch: outcome.branch,
      pr: outcome.pr,
      statusText: `PR #${outcome.pr.number} open on ${outcome.branch}. Review it on GitHub, then merge here when ready.`
    };
    playSparkle();
  } catch (err) {
    m.agentPlanStatus = { statusText: `Could not create the PR: ${err.message}` };
  } finally {
    githubAgentBusy = false;
    paintGithubAgentPanel();
    renderMessages();
  }
}

async function mergePrForMessage(idx) {
  const m = messages[idx];
  const pr = m?.agentPlanStatus?.pr;
  if (!pr?.number || githubAgentBusy) return;
  if (!githubAgentLink?.token) {
    setGithubAgentStatus('Link GitHub first — merging needs the same token.');
    return;
  }
  if (!confirm(`Merge PR #${pr.number} into ${githubAgentLink.base || 'main'}? This lands the proposed files on the base branch.`)) return;
  githubAgentBusy = true;
  m.agentPlanStatus = { ...m.agentPlanStatus, statusText: `Merging PR #${pr.number}…` };
  renderMessages();
  try {
    const outcome = await mergeAgentPullRequest(fetch, githubAgentLink, pr.number);
    m.agentPlanStatus = {
      ...m.agentPlanStatus,
      merged: outcome.merged,
      statusText: outcome.merged
        ? `PR #${pr.number} merged.`
        : `GitHub answered: ${outcome.message || 'not merged'}`
    };
    if (outcome.merged) playSparkle();
  } catch (err) {
    m.agentPlanStatus = { ...m.agentPlanStatus, statusText: `Could not merge PR #${pr.number}: ${err.message}` };
  } finally {
    githubAgentBusy = false;
    paintGithubAgentPanel();
    renderMessages();
  }
}

async function handleFilesSelected(fileList) {
  for (const file of [...fileList].slice(0, 4)) {
    try {
      const payload = await extractFilePayload(file);
      const clipped = String(payload.text || '').trim().slice(0, 5200);
      if (!clipped) throw new Error('No readable text found inside this file.');
      attachments.push({ name: file.name, text: clipped, imageUrl: payload.imageUrl || null, isImage: Boolean(payload.isImage) });
      playPop(620);
    } catch (err) {
      alert(`Could not read ${file.name}: ${err.message}`);
    }
  }
  renderAttachments();
}

function parseImageIntent(text) {
  if (/^\/(imagine|img|draw)\b/i.test(text)) {
    return text.replace(/^\/(imagine|img|draw)\s*/i, '').trim() || 'a cozy golden waffle in warm sunlight';
  }
  if (imageMode) return text;
  const natural = /^(?:please\s+)?(?:generate|create|make|draw|paint|render)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|illustration|drawing|painting|art(?:work)?)\s+(?:of\s+)?(.+)$/i.exec(text);
  return natural ? natural[1].trim() : null;
}

/**
 * The run this tab was in the middle of when the system took it away.
 *
 * A screen lock makes that less likely and cannot make it impossible: some
 * browsers have no lock to give, and an OEM that discards a renderer does not ask
 * first. What can be changed is what an interruption *costs*. The weights land in
 * the browser's own storage as they arrive and survive the tab, so a killed run
 * loses the picture and not the download — provided somebody says so and offers
 * the retry. Without this the tab comes back showing a conversation that ends
 * mid-sentence, with no explanation and no way to continue it.
 */
const IMAGE_RUN_KEY = 'waffle-ai-image-run-v1';
/** A run cut off yesterday is not news today. */
const IMAGE_RUN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function noteImageRun(intent) {
  try { localStorage.setItem(IMAGE_RUN_KEY, JSON.stringify({ ...intent, at: Date.now() })); } catch {}
}

function clearImageRun() {
  try { localStorage.removeItem(IMAGE_RUN_KEY); } catch {}
}

/** What was in flight when this tab last died, or null. Exported for the tests. */
export function cutOffImageRun() {
  try {
    const saved = JSON.parse(localStorage.getItem(IMAGE_RUN_KEY) || 'null');
    if (!saved || typeof saved.prompt !== 'string' || !saved.prompt) return null;
    if (!(Date.now() - Number(saved.at || 0) < IMAGE_RUN_MAX_AGE_MS)) { clearImageRun(); return null; }
    return saved;
  } catch {
    return null;
  }
}

/** Offer the retry once, after the saved conversation has been swapped in. */
function offerCutOffRun() {
  if (isGenerating) return;
  const cut = cutOffImageRun();
  if (!cut) return;
  if (messages.some(m => m.imageCutOff)) return;
  // Offered once rather than on every open: the button stays in the thread, so
  // nothing is lost by not repeating it, and a notice that reappears forever is a
  // notice people stop reading.
  clearImageRun();
  const desktop = cut.model === 'klein-desktop';
  messages.push({
    role: 'assistant',
    authorLabel: assistantSignature(),
    imageCutOff: cut,
    content: [
      '🧇 That last picture never arrived. The tab was closed, crashed, or frozen by the system while the run was still going — from in here those look identical, and battery optimisation is the usual reason even with Chrome exempted, because the freeze is about the tab and not the app.',
      'The weights it had already downloaded are still in this browser, so trying again does not start from nothing.',
      desktop ? 'It was running the desktop build, which keeps roughly 4 GB resident on the GPU and is the likeliest thing on this page to be killed for it. If it happens again, the phone build in Settings is the smaller one.' : ''
    ].filter(Boolean).join('\n\n')
  });
  renderMessages();
}

async function runImageGeneration(promptText, displayPrompt = promptText, allowEnhance = getSmartPromptEnabled()) {
  if (isGenerating) return;
  // Checked before anything is pushed. A run that cannot happen must not create
  // the progress bubble it can never fill: a bar that announces "Preparing…" and
  // then explains itself is worse than a notice that says so up front. The
  // visitor's prompt is still echoed, so the chat reads as a question that was
  // answered honestly rather than one that was dropped.
  //
  // The gate is the device rather than the release. This was a pause for everybody
  // until 1.4.7, because the engine needs WebGPU and has no fallback — and what
  // that cost was every browser that could always run it. `generateWaffleImage()`
  // refuses a run with no WebGPU before it streams a byte; this says the same thing
  // one step earlier, where the prompt is still on the screen and the sentence can
  // carry what this browser reported about itself.
  const caps = imageCaps?.hasWebGPU ? imageCaps : await detectImageCapabilities().catch(() => null);
  if (caps && !caps.hasWebGPU) {
    messages.push({
      role: 'user',
      displayContent: `\u{1F3A8} Generate: ${displayPrompt}`,
      content: displayPrompt
    });
    messages.push({
      role: 'assistant',
      authorLabel: assistantSignature(),
      content: `${IMAGE_GEN_NO_WEBGPU}${caps.reason ? ` What this browser said: ${caps.reason}` : ''}`
    });
    renderMessages();
    syncComposerState();
    return;
  }
  const imgCfg = activeImageCfg();
  playPop(600);

  messages.push({
    role: 'user',
    displayContent: `🎨 Generate (${imgCfg.name}): ${displayPrompt}`,
    content: displayPrompt
  });
  messages.push({
    role: 'assistant',
    authorLabel: `${assistantSignature()} · ${imgCfg.name}`,
    imagePrompt: displayPrompt,
    imageProgress: { stage: 'Preparing…', percent: 1, indeterminate: true, elapsedMs: 0, detail: '' },
    content: ''
  });

  isGenerating = true;
  renderMessages();
  syncComposerState();

  const assistantIdx = messages.length - 1;
  activeAbort = new AbortController();
  // The bar can only move when something reports, and a first run spends minutes
  // between reports. This redraws once a second and stamps the run's own clock
  // onto whatever the last report was, so a busy download and a dead one no longer
  // look identical on screen.
  const runStartedAt = Date.now();
  const stampElapsed = prog => (prog ? { ...prog, elapsedMs: Date.now() - runStartedAt } : prog);
  // Written down before the first byte and cleared in the finally below: a run the
  // system kills leaves this behind, and it is the only trace of it that survives.
  noteImageRun({ prompt: displayPrompt, model: getSelectedImageModel(), modelName: imgCfg.name });
  if (progressTicker) clearInterval(progressTicker);
  let lastTickAt = Date.now();
  let suspendedMs = 0;
  progressTicker = setInterval(() => {
    const nowAt = Date.now();
    const gap = nowAt - lastTickAt;
    lastTickAt = nowAt;
    const cur = messages[assistantIdx]?.imageProgress;
    if (!cur) return;
    // A one-second timer that took three minutes to fire was not busy. The tab was
    // throttled, frozen, or discarded and restored, and nothing in here can tell
    // which — so it says that instead of carrying on as though the run had been
    // ticking along the whole time.
    if (gap > 5_000) suspendedMs += gap - 1_000;
    messages[assistantIdx].imageProgress = suspendedMs
      ? { ...stampElapsed(cur), suspendedMs }
      : stampElapsed(cur);
    renderMessages();
  }, 1000);

  try {
    let finalPrompt = promptText;
    if (allowEnhance && promptText.split(/\s+/).length <= 12) {
      // This is the phase the old bar froze in. Rewriting the prompt runs the
      // *chat* model, which on a cold start is its own download and load before a
      // single image weight moves — minutes, announced as "4%". It now says which
      // model is being loaded and passes the chat engine's own status through.
      messages[assistantIdx].imageProgress = stampElapsed({
        stage: 'Polishing your prompt with the chat model',
        percent: 2,
        indeterminate: true,
        detail: 'A short idea is rewritten as one vivid sentence first. On a cold start that loads the chat model before the image engine begins.'
      });
      renderMessages();
      try {
        // Worded for FLUX.2 Klein, not for a 2023 Stable Diffusion: Klein's text
        // encoder is a distilled Qwen3 run through a chat template, so a plain
        // descriptive sentence describes a picture better than a comma-separated
        // pile of tags does.
        const polished = await streamWaffleChat({
          messages: [{ role: 'user', content: `Rewrite this short idea as one vivid sentence describing a picture (max 35 words: subject, then light, setting and style; no preamble): "${promptText}"` }],
          systemPrompt: 'Output ONLY that one descriptive sentence. No quotes, no intro, no comma-separated tag lists.',
          maxTokens: 70,
          temperature: 0.6,
          signal: activeAbort.signal,
          onStatus: s => {
            messages[assistantIdx].imageProgress = stampElapsed({
              stage: 'Polishing your prompt with the chat model',
              percent: 3,
              indeterminate: true,
              detail: String(s?.detail || s?.state || '')
            });
            renderMessages();
          }
        });
        if (polished && polished.length > 6 && polished.length < 240) {
          finalPrompt = polished.replace(/^["']|["']$/g, '').trim();
        }
      } catch {}
    }

    const res = await generateWaffleImage({
      model: getSelectedImageModel(),
      prompt: finalPrompt,
      steps: imgCfg.defaultSteps,
      size: imgCfg.defaultSize,
      signal: activeAbort.signal,
      onProgress(p) {
        messages[assistantIdx].imageProgress = stampElapsed(p);
        renderMessages();
        // The badge printed a percentage even when the run had nothing to measure,
        // so the frozen number appeared in the header as well as the bubble.
        updateStatusBadge(`${imgCfg.name} · ${p.stage} · ${p.indeterminate ? humanDuration(p.elapsedMs || 0) : `${p.percent}%`}`);
      }
    });

    delete messages[assistantIdx].imageProgress;
    messages[assistantIdx].imageResult = res;
    messages[assistantIdx].enhancedPrompt = finalPrompt !== displayPrompt ? finalPrompt : '';
    messages[assistantIdx].content = `Generated image for "${displayPrompt}" (${res.modelName || res.model}, ${res.backend}, seed ${res.seed}, ${res.timeMs} ms).`;
    playSparkle();
  } catch (err) {
    delete messages[assistantIdx].imageProgress;
    if (err.name === 'AbortError') {
      messages[assistantIdx].content = '*Stopped image generation.* Ready whenever you are!';
    } else if (err.code === 'no-webgpu') {
      // The one failure that is about the device rather than the prompt, so it
      // points at the place that explains the device.
      messages[assistantIdx].content = `Image generation cannot run here: ${err.message} The device pill in the header has what this hardware can do.`;
    } else {
      // Recorded, and the recording is pointed at: the report button in the model
      // window carries this model, this device and these words, so the person who
      // hit the failure is not asked to describe a browser they may not know the
      // name of. The device failure above is not recorded, because it is not a
      // model that did not work.
      noteModelFailure('image', err?.message || String(err));
      messages[assistantIdx].content = `Image generation hit a bump: ${err.message} The \u{1F916} button in this window has a report on it, with this model and these words already filled in.`;
    }
  } finally {
    isGenerating = false;
    activeAbort = null;
    clearImageRun();
    if (progressTicker) { clearInterval(progressTicker); progressTicker = null; }
    renderMessages();
    syncComposerState();
    overlayEl?.querySelector('#waffle-ai-input')?.focus();
  }
}

async function runBackupDoor() {
  playSparkle();
  isGenerating = true;
  messages.push({
    role: 'assistant',
    authorLabel: assistantSignature(),
    content: `🧇 That is the door. Reading ${BACKUP_DOOR_FILE}…`
  });
  renderMessages();
  try {
    // On success this call replaces the document under us, so the success path
    // has nothing left to render into and no reason to try.
    await openBackupKitchenDoor({
      onStatus: detail => {
        const last = messages[messages.length - 1];
        if (last?.role === 'assistant') last.content = `🧇 ${detail}`;
        renderMessages();
      }
    });
  } catch (err) {
    const last = messages[messages.length - 1];
    if (last?.role === 'assistant') {
      last.content = `The door did not open: ${err?.message || err}`;
      renderMessages();
    }
  } finally {
    isGenerating = false;
    // Every render above happened while generating, which is when saving is
    // skipped, so a failed attempt would otherwise leave the exchange on screen
    // and unwritten. On success the document is being replaced under us and the
    // write costs nothing.
    persistThread(true);
  }
}

async function sendMessage(rawText) {
  const text = String(rawText || '').trim();
  if ((!text && !attachments.length) || isGenerating) return;

  const input = overlayEl?.querySelector('#waffle-ai-input');
  if (input) input.value = '';

  // The door to the backup kitchen, before anything else looks at the text: not
  // the image intent, and not the transcript. A key that gets written into the
  // chat history is a key that gets copy-pasted, so the string is consumed here
  // and never appears in the conversation it was typed into.
  if (!attachments.length && backupDoorMatches(text)) {
    await runBackupDoor();
    return;
  }

  if (!attachments.length) {
    const imgPrompt = parseImageIntent(text);
    if (imgPrompt) {
      await runImageGeneration(imgPrompt, imgPrompt, getSmartPromptEnabled());
      return;
    }
  }

  const currentFiles = attachments.splice(0);
  renderAttachments();

  const wantsWeb = webSearchMode || /^\/search\b/i.test(text);
  const cleanQuery = text.replace(/^\/search\s*/i, '').trim();

  const fileNames = currentFiles.map(f => f.name);
  const imageUrls = currentFiles.map(f => f.imageUrl).filter(Boolean);
  const nonImageFiles = currentFiles.filter(f => !f.isImage);
  const fileContext = nonImageFiles.map(f =>
    `The user uploaded the file "${f.name}". Its extracted content/details are provided directly below — read and use them directly:\n--- BEGIN FILE: ${f.name} ---\n${f.text}\n--- END FILE: ${f.name} ---`
  ).join('\n\n');
  const tCfg = activeTextCfg();
  // Both asked here, above everything that reads them, and each asked once. The agent is
  // wanted by the system prompt below as well as by the routing rule, and the route is
  // wanted by the author line and the first thinking line as well as by the chain: two
  // calls could disagree if a key were saved in another tab in between, and a screen that
  // names one model while another answers is the bug this release is fixing elsewhere.
  const speakingAs = promptAgent();
  const agentKey = agentRouteId(speakingAs);
  // Agent Mode (early) is a backup-kitchen surface: the toggle does not exist
  // on the public page, and the flag is re-checked against the build here so
  // a stale module state can never carry the layer (or a GitHub call) across.
  const agentModeOn = agentModeOnThisTurn();
  const answering = answeringLabel(imageUrls.length > 0, agentKey);

  playPop(580);
  messages.push({
    role: 'user',
    displayContent: text || `Analyze ${fileNames.join(', ')}`,
    fileNames,
    imageUrls,
    content: [fileContext, cleanQuery || (imageUrls.length ? 'Describe what is actually shown in the attached image(s).' : 'Please read and summarize the attached file(s).')].filter(Boolean).join('\n\n')
  });
  messages.push({
    role: 'assistant',
    authorLabel: `${assistantSignature()} · ${answering}`,
    webSources: [],
    content: '',
    // Marks the reply as an Agent Mode turn so its proposed files can offer
    // the Create PR / Merge actions. Only the marker travels — the plan is
    // re-derived from the reply's own fences at render time.
    ...(agentModeOn ? { agentMode: true } : {})
  });
  liveThinking = `Asking ${answering}\u2026`;
  liveSteps = [];
  recordStep('asking', `Asking ${answering}`);
  isGenerating = true;
  renderMessages();
  syncComposerState();

  const assistantIdx = messages.length - 1;
  activeAbort = new AbortController();

  let webContext = '';
  if (wantsWeb && cleanQuery) {
    updateStatusBadge('🌐 Searching the web…');
    try {
      let results = [];
      try {
        const wr = await fetch('./api/waffle-ai/web-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: cleanQuery }),
          signal: activeAbort.signal
        });
        const ct = wr.headers.get('content-type') || '';
        if (wr.ok && ct.includes('application/json')) {
          const wd = await wr.json();
          if (Array.isArray(wd.results)) results = wd.results;
        }
      } catch {}
      if (!results.length) {
        const qEnc = encodeURIComponent(cleanQuery);
        const [wiki, gh, npm] = await Promise.allSettled([
          fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${qEnc}&srlimit=3&format=json&origin=*`, { signal: activeAbort.signal }).then(r => r.ok ? r.json() : null),
          fetch(`https://api.github.com/search/repositories?q=${qEnc}&per_page=2`, { signal: activeAbort.signal }).then(r => r.ok ? r.json() : null),
          fetch(`https://registry.npmjs.org/-/v1/search?text=${qEnc}&size=2`, { signal: activeAbort.signal }).then(r => r.ok ? r.json() : null)
        ]);
        for (const hit of (wiki.value?.query?.search || [])) {
          const clean = String(hit.snippet || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
          results.push({ title: hit.title, snippet: clean.slice(0, 340), url: `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`, source: 'Wikipedia' });
        }
        for (const repo of (gh.value?.items || [])) {
          results.push({ title: repo.full_name, snippet: `${repo.description || 'Repository'} (★ ${repo.stargazers_count ?? 0})`.slice(0, 320), url: repo.html_url, source: 'GitHub' });
        }
        for (const obj of (npm.value?.objects || [])) {
          const p = obj.package;
          if (p) results.push({ title: `${p.name}@${p.version}`, snippet: (p.description || 'npm package').slice(0, 320), url: p.links?.npm || `https://www.npmjs.com/package/${encodeURIComponent(p.name)}`, source: 'npm' });
        }
        results = results.slice(0, 6);
      }
      if (results.length) {
        messages[assistantIdx].webSources = results;
        webContext = `Web search results for "${cleanQuery}":\n` + results
          .map((r, i) => `[${i + 1}] ${r.title} (${r.source}) - ${r.url}\n${r.snippet}`)
          .join('\n\n');
        renderMessages();
      }
    } catch {}
  }

  // Agent Mode reads the linked repository into this one turn: the file
  // list, the README, and the files the prompt named. Unlinked, or a read
  // that fails, the turn simply goes out without it and says so in the
  // working steps — the model is told to name what is missing rather than
  // invent it, which is the honest version of either failure.
  let agentContext = '';
  if (agentModeOn && githubAgentLink?.token) {
    updateStatusBadge('🐙 Reading the linked GitHub repo…');
    try {
      agentContext = await fetchRepoContext(fetch, githubAgentLink, cleanQuery);
      recordStep('agent', `Read ${githubAgentLink.repo} into this turn`);
    } catch (err) {
      recordStep('agent', `Could not read the linked repo: ${err.message}`);
    }
  }

  const finalUserContent = [
    fileContext,
    webContext ? `Use these live web search results to answer accurately and cite sources:\n--- WEB SEARCH RESULTS ---\n${webContext}\n--- END WEB SEARCH RESULTS ---` : '',
    agentContext ? `Use this linked-repository context for the task. Propose complete new file contents in file:<repo-relative-path> fences for every file you change:\n--- GITHUB REPO CONTEXT ---\n${agentContext}\n--- END GITHUB REPO CONTEXT ---` : '',
    cleanQuery || (imageUrls.length ? 'Describe what is actually shown in the attached image(s).' : 'Please read and summarize the attached file(s).')
  ].filter(Boolean).join('\n\n');
  messages[assistantIdx - 1].content = finalUserContent;

  const historyPayload = messages
    .slice(0, assistantIdx)
    .filter(m => !m.isWelcome)
    .map(m => ({ role: m.role, content: m.content }));

  // One builder, shared with the server, so both kitchens introduce themselves
  // the same way. The attached-file rule travels only with a message that really
  // carries a file: it used to sit in every prompt whether or not anything was
  // attached, which is what taught Falcon 3 1B to wrap "hello" in file markers.
  // `undefined` still means "let the server use its own persona", which is the
  // same text built by the same function.
  const usesBrowserEngine = tCfg.kind === 'browser' || !modelState.serverReachable || !modelState.preCached;
  // Local memory (waffle-memory.js) belongs to turns answered on this device
  // and to no others: offered into the prompt copy below and kept from the
  // visitor's own sentence after the answer, only where this holds. A turn on
  // the visitor's own key — theirs by selection, or an agent's by its switch —
  // never carries what is remembered, because it never leaves the browser.
  const memoryOnThisTurn = usesBrowserEngine && !byokIsSelected() && !agentKey && !agentModeOn;
  // `undefined` means "use your own persona", and exactly one engine has one: the
  // llama.cpp server, which builds it from this same function. For everything else
  // it does not mean Sir Waffle, it means *nobody* — no name, no house rules, no
  // attached-file rule. So every path that is not that server gets the prompt
  // built here: the browser engines, a conversation that belongs to an agent, an
  // image turn, a provider of your own, which has never heard of this kitchen, and a
  // turn with Document on, whose layer only a prompt built here can carry.
  const goesSomewhereElse = usesBrowserEngine || Boolean(speakingAs) || imageUrls.length > 0 || byokIsSelected() || documentMode || agentModeOn;

  // The routing, written down where it can be read while the turn is still running.
  //
  // Test kitchen only, and the reason is not that it is secret: it is that these are
  // claims about *this project's* wiring — which engine was picked, whether the prompt
  // was built here or left to a server that has its own persona, whether an agent moved
  // the turn onto a key — and a visitor in the public kitchen has no way to act on any
  // of it. Somebody debugging why a persona stopped holding its name has every reason to
  // see it. Listed as steps rather than dumped into one string so each can be read
  // against the phases the engine reports underneath it.
  if (isBackupBuild()) {
    recordStep('route', `Model ${tCfg.id} \u00b7 ${tCfg.kind}${tCfg.ggufMB ? ` \u00b7 ~${tCfg.ggufMB} MB` : ''}`);
    recordStep('route', usesBrowserEngine
      ? 'Engine: in this browser \u2014 '
        + (tCfg.kind === 'browser' ? 'this model only has a browser engine'
          : modelState.serverReachable === false ? 'no server was reachable'
            : 'the weights are not pre-cached on this host')
      : 'Engine: the llama.cpp server on this host, which builds its own persona');
    recordStep('route', goesSomewhereElse
      ? 'The system prompt is built here, because this path has no persona of its own to inherit'
      : 'The system prompt is left to the server, which is the one engine that has its own');
    if (speakingAs) {
      recordStep('route', agentKey
        ? `An agent is speaking (${speakingAs.name}), and the switch is on, so this turn goes to your key`
        : `An agent is speaking (${speakingAs.name}), and it is being answered on this device`);
    }
    if (agentModeOn) {
      recordStep('route', `Agent Mode (early) is on${githubAgentLink?.token ? `, with ${githubAgentLink.repo} linked` : ', with no GitHub repository linked'}`);
    }
  }
  const effectiveSystemPrompt = goesSomewhereElse
    ? buildWaffleSystemPrompt({
      vision: imageUrls.length > 0,
      hasFile: Boolean(fileContext),
      agent: speakingAs,
      document: documentMode,
      agentMode: agentModeOn
    }) + (memoryOnThisTurn ? memoryPromptBlock(text) : '')
    : undefined;

  try {
    const finalText = await streamWaffleChat({
      modelId: tCfg.id,
      messages: historyPayload,
      imageUrls,
      systemPrompt: effectiveSystemPrompt,
      preferKey: agentKey,
      maxTokens: tCfg.kind === 'browser' ? 560 : 680,
      temperature: getAiTemperature(),
      signal: activeAbort.signal,
      onStatus(payload) {
        if (payload.detail) {
          // The badge stays one line: it is in the corner of the overlay, it has room
          // for a sentence and no more, and a visitor glancing at it wants to know what
          // is happening *now*. The bubble is where the working goes, and it accumulates
          // rather than replaces — so the two deliberately stopped saying the same thing.
          updateStatusBadge(payload.detail);
          liveThinking = payload.detail;
          recordStep(payload.state, payload.detail);
          if (!messages[assistantIdx].content) scheduleFeedRender(assistantIdx);
        } else if (payload.state === 'loading') updateStatusBadge(`Loading ${answering}…`);
        else if (payload.state === 'generating') {
          modelState.loaded = true;
          modelState.modelId = tCfg.id;
          updateStatusBadge();
        }
      },
      onToken(chunk, acc) {
        // The reply has started, so nothing in the list is still being waited on. Marked
        // here rather than in the render because the render runs once per frame and this
        // runs once per turn, and a step that is only "done" while a frame happens to be
        // painting is a step that flickers.
        if (!messages[assistantIdx].content) {
          const last = liveSteps[liveSteps.length - 1];
          if (last) last.done = true;
        }
        messages[assistantIdx].content = typeof acc === 'string' ? acc : (messages[assistantIdx].content + chunk);
        // One paint per frame, not one per token, and that paint covers this
        // bubble rather than the thread: the text is already in place, so
        // nothing is lost by showing it at the rate a screen can.
        scheduleFeedRender(assistantIdx);
      },
      onReasoning(thought) {
        const text = String(thought ?? '');
        if (!text) return;
        // The steps list is the kitchen's working — which engine, which file, what
        // percentage. This is the one entry in it that is the model's own, and it is
        // recorded once, at the first word of thinking rather than at every one.
        if (!messages[assistantIdx].reasoning) recordStep('reasoning', `${answering} is thinking`);
        messages[assistantIdx].reasoning = text;
        scheduleFeedRender(assistantIdx);
      },
      onRuntime(rt) {
        // Never pretend a fallback answered as the model the user picked.
        const engineLabel = rt.engine === 'WLlama'
          ? `WLlama · ${String(rt.device || 'wasm').toUpperCase()}`
          : rt.engine === 'ONNX Runtime Web'
            ? `ONNX Runtime Web · ${String(rt.device || 'wasm').toUpperCase()}`
            : String(rt.engine || 'runtime');
        const fails = Array.isArray(rt.failures) ? rt.failures : [];
        const failList = fails.map(f => `<li><strong>${esc(f.step)}</strong> — ${esc(f.message)}</li>`).join('');
        messages[assistantIdx].authorLabel = `${assistantSignature()} · ${rt.label}`;
        messages[assistantIdx].runtimeNote = [
          rt.swapped
            ? `⚠ <strong>${esc(rt.requested)}</strong> could not run on this device — this reply came from <strong>${esc(rt.label)}</strong> (${esc(engineLabel)}).`
            : `✅ ${esc(rt.label)} · ${esc(engineLabel)}`,
          failList
            ? `<details class="waffle-runtime-details"><summary>Why ${fails.length} runtime${fails.length === 1 ? '' : 's'} failed first</summary><ul>${failList}</ul></details>`
            : ''
        ].filter(Boolean).join('');
        if (rt.swapped) modelState.swappedTo = rt.modelId;
        renderMessagesNow();
      }
    });
    modelState.loaded = true;
    if (finalText) messages[assistantIdx].content = finalText;
    // Memory is kept from the visitor's own sentences and only for the
    // open models on this device — never from a turn that went out on a key.
    if (memoryOnThisTurn) rememberFromText(text);
    if (agentModeOn) {
      const plan = parseAgentFilePlan(messages[assistantIdx].content || '');
      setGithubAgentStatus(plan.files.length
        ? `${plan.files.length} proposed file${plan.files.length === 1 ? '' : 's'} under the reply — press Create PR when you have reviewed them.`
        : 'No file fences in that answer. Ask for complete file contents in file:<repo-relative-path> fences and the PR button will appear.');
    }
    playSquish();
  } catch (err) {
    if (err.name === 'AbortError') {
      if (!messages[assistantIdx].content.trim()) {
        messages[assistantIdx].content = '*Stopped!* Ask me another question whenever you’re ready.';
      }
    } else {
      messages[assistantIdx].content = `Oops — waffle iron hiccup: ${err.message}`;
    }
  } finally {
    isGenerating = false;
    activeAbort = null;
    liveThinking = '';
    liveSteps = [];
    // A frame may still be holding the last few tokens, and the reply is
    // finished now, so this paints rather than queues.
    renderMessagesNow();
    syncComposerState();
    overlayEl?.querySelector('#waffle-ai-input')?.focus();
  }
}

export function closeWaffleAI() {
  const closing = overlayEl || lockedEl;
  if (!closing) return;
  if (activeAbort) activeAbort.abort();
  // Closing is the moment a save is most likely to be the last one, so it does
  // not wait for the debounce.
  persistThread(true);
  if (overlayEl) overlayEl.hidden = true;
  if (lockedEl) lockedEl.hidden = true;
  document.body.classList.remove('waffle-modal-open');
}

/**
 * The paused-AI notice. It reuses the `waffle-ai-overlay` id so i18n keeps
 * skipping it and the kitchen's click-through guard still recognises it, and it
 * keeps Sir Waffle on screen — tapping him is also the hidden unlock gesture.
 */
function buildLockedOverlay() {
  const wrap = document.createElement('div');
  wrap.id = 'waffle-ai-overlay';
  wrap.className = 'waffle-ai-overlay is-locked';
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="waffle-ai-dialog waffle-ai-locked-dialog" role="dialog" aria-modal="true" aria-labelledby="waffle-ai-locked-title">
      <div class="waffle-ai-header">
        <div class="window-grab-pill" aria-hidden="true"></div>
        <div class="waffle-ai-head-row">
          <div class="waffle-ai-title-wrap">
            <span class="waffle-ai-avatar" aria-hidden="true">${waffleMascotSVG('waffle-header-svg')}</span>
            <div>
              <h2 id="waffle-ai-locked-title" class="waffle-ai-title">Waffle AI is taking a break</h2>
              <span class="waffle-ai-badge">Paused &middot; back in a later update</span>
            </div>
          </div>
          <div class="waffle-ai-actions">
            <button type="button" class="window-close-x" id="waffle-ai-locked-close" aria-label="Close">✕</button>
          </div>
        </div>
      </div>
      <div class="waffle-ai-locked-body">
        <button type="button" class="waffle-ai-locked-mascot" id="waffle-ai-locked-mascot"
                aria-label="Sir Waffle" title="Sir Waffle">
          ${waffleMascotSVG('waffle-locked-svg')}
        </button>
        <p class="waffle-ai-locked-copy">${esc(WAFFLE_AI_LOCK_MESSAGE)}</p>
        <ul class="waffle-ai-locked-list">
          <li>The chat, CodeHub&rsquo;s AI Error Diagnostics, and the AI writing helpers in English &amp; Languages are all paused together.</li>
          <li>Everything else in the kitchen &mdash; all 151 utilities and all 75 games &mdash; works exactly as before, on your device, with no account.</li>
          <li>Nothing was deleted. The models and runtimes stay in the build so they can be switched back on when they behave.</li>
        </ul>
        <button type="button" class="gbtn gbtn-primary" id="waffle-ai-locked-done">Back to the Kitchen</button>
      </div>
    </div>
  `;

  // No backdrop-dismiss here, on purpose. This dialog opens on the *first* tap
  // of the unlock run and covers the whole viewport (z-index 90) including
  // the corner mascot (45), so a second tap in the same place used to land on
  // the backdrop and close it without counting. The run then alternated
  // open/close forever and could never reach ten — which reads exactly like a
  // timeout. The whole overlay is the tap target instead, and dismissal stays
  // one click away via ✕, the button, or Escape.
  // This overlay used to be one big target for the unlock gesture, and the whole
  // dialog was wired to count every click on itself. The gesture is retired — the
  // way into the backup kitchen is a string typed at Waffle AI, in backup-door.js
  // — so nothing here is marked tappable and nothing counts. What is left is the
  // paused notice this build no longer shows, kept because a build that can be
  // paused again should not have to be written twice.
  wrap.querySelector('#waffle-ai-locked-close')?.addEventListener('click', () => { playPop(460); closeWaffleAI(); });
  wrap.querySelector('#waffle-ai-locked-done')?.addEventListener('click', () => { playPop(460); closeWaffleAI(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && lockedEl && !lockedEl.hidden) closeWaffleAI();
  });

  document.body.append(wrap);
  return wrap;
}

export function openLockedWaffleAI() {
  if (!lockedEl) lockedEl = buildLockedOverlay();
  lockedEl.hidden = false;
  document.body.classList.add('waffle-modal-open');
  setTimeout(() => lockedEl?.querySelector('#waffle-ai-locked-done')?.focus(), 40);
}

/* --- Chats that are kept ---------------------------------------------------
 * Saving is the part that has to be honest about itself. A static site has no
 * server, so there is nowhere to put a conversation except the browser it was
 * had in — which means it survives closing the tab, restarting the browser and
 * coming back next month, and it does not survive anybody clearing site data.
 * Chrome and Firefox file IndexedDB, localStorage, OPFS and the cache together
 * under that one button. So the rail says both things: kept here, and the only
 * copy that outlives a wipe is the file Export writes.
 */

/** What the saving pill can say. Every state is reachable and every one is true. */
const SAVING_LABELS = {
  idle: 'Not saved yet',
  saving: 'Saving…',
  saved: 'Saved',
  trimmed: 'Saved without its pictures',
  failed: 'Could not save',
  unsupported: 'This browser refused storage'
};

/** Storage is named in the pill because "saved" means different things on different backends. */
const BACKING_LABELS = {
  indexedDB: 'IndexedDB on this device',
  localStorage: 'browser storage on this device',
  memory: 'this visit only'
};

const railEsc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

/** "3 min ago" beats a timestamp in a rail you scan rather than read. */
function railWhen(ms) {
  const diff = Date.now() - (ms || 0);
  if (!(diff >= 0)) return 'just now';
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))} min ago`;
  if (diff < 86_400_000) return `${Math.max(1, Math.round(diff / 3_600_000))} h ago`;
  if (diff < 604_800_000) return `${Math.max(1, Math.round(diff / 86_400_000))} d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * Opens storage once per visit and pulls the rail. Opening is async, so the
 * overlay paints first and repaints when the answer lands — a chat that took
 * half a second to appear would feel slower than one that saves.
 */
async function ensureChatStore() {
  // A kitchen that keeps no chats opens no storage and writes nothing. This one
  // keeps them, in both builds, so both open the store.
  if (!keepsChatHistory()) return null;
  if (!chatStore) {
    // openChatStore() answers which backend the browser allowed; the store that
    // reads and writes through it is a second step, and the two are separate so
    // the fallback chain can be tried without constructing anything.
    const opened = await openChatStore();
    chatStore = createChatStore(opened.backend);
    chatSaving = opened.kind === 'memory' ? 'unsupported' : 'idle';
  }
  // Re-read on every open rather than trusting the list already in memory:
  // another tab may have imported a file, and a rail that only ever shows what
  // this tab wrote is a rail that lies by omission.
  chatThreads = await chatStore.refresh();
  // Agents live beside the chats and are opened with them, because the strip that
  // shows them is part of the rail and a rail with no agents in it is a rail that
  // has not finished loading.
  await ensureAgentStore();

  // Opening the kitchen shows every chat, whatever the strip was narrowed to last
  // time. The strip is a view and not a preference: a rail that opens narrowed
  // looks like the conversations it is hiding were lost, and which agent is
  // selected is about to be re-decided by the next thing clicked anyway. A draft
  // left open in the editor goes for the same reason — it is not worth keeping
  // across a close, and a stale one is worse than none.
  //
  // Set here rather than in openWaffleAI's .then(), because the rail is painted at
  // the end of this function and renderMessages() does not repaint it: a reset
  // made after that render would change the state and leave the screen showing the
  // old one.
  railAgentFilter = 'all';
  renderAgentEditor(true);

  // Reopen the last conversation — that is the entire point of saving it — but
  // only when nothing has been said on screen. Landing somebody on an older chat
  // in the middle of one they are typing would be worse than not saving at all.
  const saidSomething = messages.some(m => m.role === 'user');
  const newest = chatThreads.find(t => t.messages?.some(m => m.role === 'user'));
  if (!saidSomething && newest) {
    chatThread = newest;
    messages = newest.messages.slice();

  } else if (!chatThread) {
    chatThread = makeThread();
  }
  updateSavingPill();
  renderThreadRail();
  return chatStore;
}

/**
 * Opens the agent store, the same way `ensureChatStore` opens the chat one and for
 * the same reasons: whichever backend this browser allows, re-read on every open
 * rather than trusting this tab's copy, and say so when the answer was memory.
 */
async function ensureAgentStore() {
  if (!keepsChatHistory()) return null;
  if (!agentStore) {
    const opened = await openAgentStore();
    agentStore = createAgentStore(opened.backend);
    if (opened.degraded && opened.kind === 'memory') {
      // A memory backend means an agent somebody described will not survive the
      // tab. The strip says so rather than letting a promise sit in a changelog.
      agentStoreDegraded = true;
    }
  }
  agents = await agentStore.refresh();
  // A filter pointing at an agent that is gone — deleted here, or in another tab —
  // falls back to showing everything rather than to an empty rail that looks like
  // the conversations were lost.
  if (railAgentFilter !== 'all' && railAgentFilter !== ''
      && !agents.some(a => a.id === railAgentFilter)) railAgentFilter = 'all';
  return agentStore;
}

/**
 * Whose name goes on an answer.
 *
 * Every assistant bubble in a conversation is signed by whoever owns it, kitchen
 * notices included. A thread with two faces in it — the agent answering and Sir
 * Waffle delivering the notices — reads as two people, and it is one.
 */
function assistantSignature() {
  const agent = currentAgent();
  return agent.builtIn ? 'Sir Waffle' : agent.name;
}

/**
 * The name of whatever is about to answer, which is not always the model picked in
 * Settings.
 *
 * A key of your own goes at the front of the chain rather than replacing it, so when
 * one is saved it is what answers, and it is what the screen should say. Two places
 * needed that answer and each had its own guess: the bubble's author line named the
 * on-device model for the whole turn — and permanently, if the turn was stopped before
 * `onRuntime` reported — and the status badge's bare-loading fallback named it too.
 * Both were accurate about the fallback sitting behind the key and wrong about the
 * thing answering, which is the same mistake `updateStatusBadge` was already fixed for
 * and the reason its fix is spelled out in a comment there.
 *
 * One function, so the two cannot drift. `hasImages` is still taken, and it no longer
 * changes the answer: an image turn used to be kept off a key entirely, on the reasoning
 * that a key is text and would be promised a picture it was never shown. The photo goes
 * with the request now, so the old short-circuit would have named an on-device model
 * above an answer a provider wrote — the same wrong attribution, reached from the other
 * direction. Keeping the parameter means every caller and every test that passes it is
 * still passing a true statement about the turn rather than a stale one about the chain.
 */
/**
 * The key an agent's turn is routed to, as a model id, or `''` for none.
 *
 * Four conditions, and each one is a reason not to send anything anywhere:
 *
 *   - there is an agent speaking, with instructions. Sir Waffle is not enough, because
 *     he is the identity the prompt already opens with and every turn has him.
 *   - the preference is on.
 *   - no key is *already* answering. If one is selected it is first in the chain anyway,
 *     so there is nothing to promote and nothing to decide.
 *   - a model on a key was answering before, and still resolves. The route goes back to
 *     a choice somebody made; it never picks a provider or a model on its own, and a key
 *     saved but never used has no model to send to.
 *
 * Returned as an id rather than as a selection so the caller can hand it to the chain and
 * to the label alike — see `answeringLabel`, which has to reach the same answer or the
 * screen will name a model that is not the one answering.
 */
function agentRouteId(agent = promptAgent()) {
  if (!agent || !getAgentsUseKey()) return '';
  const config = loadByok();
  if (resolveByokSelection(config)) return '';
  const last = String(config.lastSelected || '').trim();
  return last && resolveByokSelection(config, last) ? last : '';
}

function answeringLabel(hasImages = false, preferKey = '') {
  const config = loadByok();
  // The selected key first, then the one an agent's turn is routed to. Both are read from
  // the same storage in the same order the chain reads them, which is the only reason the
  // label and the answer cannot come apart.
  //
  // `hasImages` used to short-circuit this to the model on the device, on the reasoning
  // that a key is text and would never be shown the picture. It is shown the picture now,
  // and a short-circuit left here would name an on-device model above an answer a
  // provider wrote — the same wrong attribution, arrived at from the other direction.
  // The parameter stays so every caller and every test that passes it keeps working.
  const keySel = resolveByokSelection(config)
    || (preferKey ? resolveByokSelection(config, preferKey) : null);
  return keySel ? keySel.label : activeTextCfg().label;
}

/**
 * The line an assistant bubble shows while it has nothing to say yet.
 *
 * It was one joke for every silence — "Warming up the waffle iron…" — and the silences
 * are not the same. Downloading 882 MB of weights, asking somebody's provider over the
 * network, starting a quant from on-device cache, and a chain on its third attempt
 * after two failures are four different waits, and a visitor who cannot tell them apart
 * cannot tell whether to keep waiting or to give up. So the bubble now carries the last
 * thing the chain actually reported, which is the same sentence the badge shows and is
 * specific enough to act on.
 *
 * `live` distinguishes the bubble being streamed from one merely rendered empty: a
 * saved thread can hold an assistant message with no content, and showing it this
 * turn's status would be showing it a lie about the past.
 */
/**
 * The steps, as markup, or an empty string when there is nothing to show.
 *
 * Split out from `thinkingHtml` because the two have different jobs and different
 * callers: the headline is what a bubble with no working under it falls back to, and
 * the list only exists while a turn is actually in flight.
 */
function stepsHtml(live) {
  if (!live || !liveSteps.length) return '';
  const rows = liveSteps.map(step => `<li class="waffle-thinking-step" data-step="${esc(step.state)}">`
    + `${step.done ? '\u2713 ' : ''}${esc(step.detail)}</li>`).join('');
  return `<ol class="waffle-thinking-steps">${rows}</ol>`;
}

function thinkingHtml(live) {
  const said = live && liveThinking ? liveThinking : 'Thinking\u2026';
  return `<span class="waffle-thinking">${esc(said)}</span>${stepsHtml(live)}`;
}

/**
 * The model's own thinking, as markup, or an empty string when it produced none.
 *
 * A different thing from `thinkingHtml` above it, and the two are deliberately not one
 * string: that one is the kitchen's working — which engine is loading which file, to
 * what percentage — and this is what the model turned over before it answered. A
 * reasoning model that is not allowed to show that is indistinguishable from one that
 * has stalled, and the wait is precisely the part a visitor cannot judge for themselves.
 *
 * A fold rather than a second bubble, because the answer is what was asked for: open
 * while the thinking is still arriving, so the wait has something honest in it, and
 * closed once the reply is there, so the reply is what gets read first. Escaped and left
 * alone rather than run through the formatter — reasoning is prose with newlines in it,
 * and a fold that could grow a download button for a half-formed code fence is a fold
 * that has started inventing artifacts.
 */
function reasoningHtml(m, live) {
  const thought = String(m?.reasoning ?? '').trim();
  if (!thought) return '';
  return `<details class="waffle-thought"${live ? ' open' : ''}>`
    + `<summary>\ud83d\udcad ${live ? 'Thinking\u2026' : 'What it thought first'}</summary>`
    + `<div class="waffle-thought-body">${esc(thought)}</div>`
    + '</details>';
}

/**
 * The greeting, which is the first thing anybody reads in a new conversation and
 * therefore the first place a wrong name would show.
 *
 * Sir Waffle's is the shipped constant, byte for byte. An agent's says what it is:
 * a persona over the same kitchen, not a different AI with different abilities.
 * Promising more than that is how somebody asks their study buddy to run a model
 * the device cannot carry.
 */
function welcomeMessage(agent = currentAgent()) {
  if (!agent || agent.builtIn) return WELCOME_MSG;
  return {
    role: 'assistant',
    isWelcome: true,
    authorLabel: agent.name,
    content: [
      `Hey there! I’m **${agent.name}**, an agent you made. The kitchen underneath is still the same one — same tools, same models, same honest answers about what this device can run.`,
      '',
      'Ask me anything, attach a file, `/search` the web, or `/imagine` a picture. Models and fallbacks are in ⚙ **Settings**, and the device pill in the header says what this hardware can run.'
    ].join('\n')
  };
}

/**
 * The face beside an answer. Sir Waffle keeps the drawn mascot, which is the
 * kitchen's own mark and what every conversation saved before agents existed has;
 * an agent wears the face somebody chose for it, which is the point of choosing one.
 */
function msgAvatarHTML() {
  const agent = currentAgent();
  return agent.builtIn
    ? waffleMascotSVG('waffle-mini-svg')
    : agentFaceHTML(agent, 'waffle-ai-agent-face waffle-ai-msg-face');
}

/** The agent a brand-new chat would be stamped with. Never `'all'`. */
function selectedAgentId() {
  return railAgentFilter === 'all' ? '' : railAgentFilter;
}

/**
 * The agent this conversation belongs to, resolved rather than trusted. A deleted
 * agent answers as Sir Waffle, which is what `agentById` already does — so a chat
 * whose agent was removed keeps working instead of addressing a prompt to nobody.
 */
function currentAgent() {
  return agentById(agents, chatThread?.agentId);
}

/**
 * One face, as markup. The picture wins when there is one; otherwise the glyph on
 * its colour, which is why every agent has both.
 *
 * `img` carries an empty alt on purpose: the name beside it is the accessible
 * label, and a second one reading "profile picture of Professor Pips" is a screen
 * reader saying the same thing twice.
 */
function agentFaceHTML(agent, cls = 'waffle-ai-agent-face') {
  const face = agentFace(agent);
  const style = `--agent-face:${railEsc(face.color)}`;
  if (face.photo) {
    return `<span class="${cls} has-photo" style="${style}"><img src="${railEsc(face.photo)}" alt=""></span>`;
  }
  return `<span class="${cls}" style="${style}" aria-hidden="true">${railEsc(face.emoji)}</span>`;
}

/**
 * Reads a picture file and shrinks it to the size an avatar is actually drawn at.
 *
 * Centre-cropped to a square first, because a rail chip is round and a letterboxed
 * face in a circle looks like a mistake. Saved as JPEG at 0.82: avatars are 96 px
 * of face, where the difference from a PNG is invisible and the difference in bytes
 * is a factor of three, and those bytes are going into localStorage if IndexedDB
 * was refused. Returns null on any failure at all — a picture that will not decode
 * is not worth an error dialog over, and the glyph underneath is a perfectly good
 * face.
 */
async function shrinkAvatarFile(file) {
  if (!file || typeof document === 'undefined') return null;
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(fr.error || new Error('could not read that file'));
      fr.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('that file is not a picture this browser can open'));
      el.src = dataUrl;
    });
    const wide = img.naturalWidth || img.width;
    const tall = img.naturalHeight || img.height;
    const side = Math.min(wide, tall);
    if (!side) return null;

    /** Centre-crops to a square and encodes at one size and quality. */
    const paint = (edge, quality) => {
      const canvas = document.createElement('canvas');
      canvas.width = edge;
      canvas.height = edge;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, (wide - side) / 2, (tall - side) / 2, side, side, 0, 0, edge, edge);
      const out = canvas.toDataURL('image/jpeg', quality);
      // A canvas that refused to encode hands back a stub or nothing at all, and
      // storing either would leave an agent with a broken picture on its face.
      return typeof out === 'string' && out.length > 512 ? out : null;
    };

    // The budget is enforced here, by re-encoding, rather than left to
    // `sanitizeAvatar` — which would null the photo during the save and leave
    // somebody who picked a picture looking at a glyph with no idea why. A 96 px
    // JPEG at 0.82 is 5–15 KB for an ordinary face, so the fallbacks are for the
    // unusual one: a very detailed photo, or a browser whose encoder runs large.
    // A data URL is pure ASCII, so its length is its byte count.
    for (const [edge, quality] of [[AGENT_AVATAR_PX, 0.82], [AGENT_AVATAR_PX, 0.68], [72, 0.68], [56, 0.6]]) {
      const out = paint(edge, quality);
      if (out && out.length <= AGENT_AVATAR_BUDGET) return out;
    }
    return null;
  } catch {
    return null;
  }
}

function updateSavingPill() {
  const pill = overlayEl?.querySelector('#waffle-ai-saving');
  if (!pill) return;
  const backing = BACKING_LABELS[chatStore?.kind] || BACKING_LABELS.memory;
  pill.dataset.state = chatSaving;
  pill.textContent = `${SAVING_LABELS[chatSaving] || SAVING_LABELS.idle} · ${backing}`;
  pill.title = chatSaving === 'trimmed'
    ? 'The conversation is kept; its generated pictures were too big for this browser\'s storage and were dropped to make room.'
    : 'Chats are kept in this browser. Clearing site data removes them — Export writes a file that survives that.';
}

/**
 * Writes the current conversation down. Called from the end of
 * renderMessages(), which every path funnels through, rather than from four
 * separate push sites that could drift apart. Skipped mid-generation so a
 * half-streamed reply is never what gets remembered, and debounced so a burst
 * of repaints costs one write.
 */
/**
 * How much of a model's thinking a saved thread keeps, in characters.
 *
 * A number chosen from the shape of the problem rather than from a round digit: a
 * reasoning model's working runs to one to three thousand characters for a short answer,
 * and the store is a browser's localStorage, which hands one origin something around five
 * megabytes and shares it with sixty threads, every pasted key and every chat in the rail.
 * Four thousand keeps a whole thought from a normal turn and puts a ceiling on the ones
 * that ramble, so no single reply can be the reason a visitor's saved conversations stop
 * saving.
 */
const REASONING_STORE_MAX = 4000;

/**
 * The message as it goes to the store: unchanged, except that an overlong thought is
 * trimmed and an ellipsis says so.
 *
 * Returning the same object when there is nothing to do is deliberate. A map that copies
 * every message every save would churn sixty arrays on a keystroke-throttled timer for no
 * reason, and `sanitizeMessage` in the store already spreads what it is given.
 */
function keepReasoningForStore(m) {
  if (!m || typeof m !== 'object' || !m.reasoning) return m;
  const thought = String(m.reasoning);
  if (thought.length <= REASONING_STORE_MAX) return m;
  return { ...m, reasoning: thought.slice(0, REASONING_STORE_MAX) + '…' };
}

function persistThread(immediate = false) {
  if (!chatStore || !chatThread || isGenerating) return;
  if (!messages.some(m => m.role === 'user')) return;   // nothing worth keeping yet

  const write = async () => {
    chatSaving = 'saving';
    updateSavingPill();
    const next = {
      ...chatThread,
      // The thinking is kept, and capped. Dropping it here was the wrong half of a
      // correct instinct: the reason to be careful is real — a reasoning model writes
      // three thousand characters before it says anything, and a thread store is one
      // origin's localStorage quota — but a memory that evaporates on refresh is not a
      // memory, and the fold is the part of the bubble that explains a long wait to
      // somebody reading the conversation a week later. So it travels with the thread,
      // trimmed to a length a full conversation of them still fits inside, and a thread
      // that reaches the quota already falls back to dropping its images rather than
      // failing outright.
      messages: messages.map(keepReasoningForStore),
      updatedAt: Date.now(),
      // A thread is named once, from the first thing said, and then left alone:
      // renaming it later would make the rail shift under your cursor.
      title: chatThread.renamed ? chatThread.title
        : (chatThread.title === UNTITLED ? titleFrom(messages) : chatThread.title)
    };
    try {
      const { saved, droppedImages } = await chatStore.save(next, { now: next.updatedAt });
      chatThread = next;
      chatSaving = saved ? (droppedImages ? 'trimmed' : 'saved') : 'failed';
      chatThreads = await chatStore.list();
    } catch {
      chatSaving = 'failed';
    }
    updateSavingPill();
    renderThreadRail();
  };

  if (immediate) { write(); return; }
  clearTimeout(persistTimer);
  persistTimer = setTimeout(write, 350);
}

/* ============================== agents ============================== */

/**
 * Which chip a thread belongs under.
 *
 * Resolved through `agentById` rather than read off the thread, and that is doing
 * real work: an `agentId` can outlive its agent. It happens when an agent is
 * deleted here, when one is deleted in another tab, and when an exported chat file
 * is imported into a browser that never had the agent. Counting those threads
 * under their stale id would hide them from every chip but "All" — a conversation
 * that silently disappears from the list it is in is worse than one that moves to
 * Sir Waffle, which is where it belongs once nobody else claims it.
 */
function threadAgentKey(thread) {
  const agent = agentById(agents, thread?.agentId);
  return agent.builtIn ? '' : agent.id;
}

/** The agent that goes into a prompt, or null when the conversation is Sir Waffle's. */
function promptAgent() {
  const agent = currentAgent();
  // Sir Waffle is left out on purpose: he is the identity the prompt already opens
  // with, and telling a model that it is a persona the visitor invented would be
  // untrue, and would give a 350M model two names to keep straight.
  return agent && !agent.builtIn && agentHasPrompt(agent) ? agent : null;
}

function selectAgentFilter(value) {
  const next = value === 'all' ? 'all' : String(value || '');
  if (next !== 'all' && next !== '' && !agents.some(a => a.id === next)) return;
  if (next === railAgentFilter) return;
  railAgentFilter = next;
  playPop(next === 'all' ? 520 : 680);
  renderAgentEditor(null);
  renderAgentStrip();
  renderThreadRail();
}

/**
 * The strip of faces above the chat list. Three kinds of chip, in one row:
 * "All chats", Sir Waffle, and one per agent the visitor made — the last with a
 * pencil beside it, as a sibling rather than a child, because a button inside a
 * button is not a thing a screen reader can make sense of.
 */
function renderAgentStrip() {
  if (!overlayEl) return;
  const strip = overlayEl.querySelector('#waffle-ai-agent-chips');
  if (!strip) return;

  const counts = new Map();
  for (const t of chatThreads) {
    const key = threadAgentKey(t);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const slot = (face, value, { editable = false, id = '' } = {}) => {
    const chipName = railEsc(agentFace(face).name);
    const pressed = railAgentFilter === value;
    const count = value === 'all' ? chatThreads.length : (counts.get(value) || 0);
    const who = value === 'all' ? 'every chat' : `${chipName}'s chats`;
    return `<span class="waffle-ai-agent-slot">
        <button type="button" class="waffle-ai-agent-chip" data-agent-select="${railEsc(value)}" aria-pressed="${pressed ? 'true' : 'false'}" title="Show ${who}${value === 'all' ? '' : `, and send new chats to ${chipName}`}">
          ${agentFaceHTML(face)}
          <span class="waffle-ai-agent-chip-name">${chipName}</span>
          <span class="waffle-ai-agent-chip-count" title="${count} chat${count === 1 ? '' : 's'}">${count}</span>
        </button>
        ${editable ? `<button type="button" class="waffle-ai-agent-chip-edit" data-agent-edit="${railEsc(id)}" aria-label="Edit ${chipName}" title="Edit ${chipName}">✎</button>` : ''}
      </span>`;
  };

  strip.innerHTML = [
    // "All" gets its own face rather than borrowing Sir Waffle's, because two
    // waffle chips side by side — one meaning him and one meaning everybody — is a
    // distinction nobody is going to guess at.
    slot({ name: 'All chats', emoji: '☰', color: '#c9b79a' }, 'all'),
    slot(WAFFLE_AGENT, ''),
    ...agents.map(a => slot(a, a.id, { editable: true, id: a.id }))
  ].join('');

  strip.querySelectorAll('[data-agent-select]').forEach(btn => {
    btn.addEventListener('click', () => selectAgentFilter(btn.dataset.agentSelect));
  });
  strip.querySelectorAll('[data-agent-edit]').forEach(btn => {
    btn.addEventListener('click', () => openAgentEditor(btn.dataset.agentEdit));
  });

  const note = overlayEl.querySelector('#waffle-ai-agents-note');
  if (note) {
    note.textContent = agentStoreDegraded
      ? 'not saved — this browser refused storage'
      : `${agents.length} of ${MAX_AGENTS}`;
    note.title = agentStoreDegraded
      ? 'Agents live in memory only, so they go when this tab does. Export them if you want to keep them.'
      : 'Kept in this browser, beside your chats';
  }
  const newBtn = overlayEl.querySelector('#waffle-ai-agent-new');
  if (newBtn) {
    newBtn.disabled = agents.length >= MAX_AGENTS;
    newBtn.title = agents.length >= MAX_AGENTS
      ? `This is as many agents as the strip holds — ${MAX_AGENTS}. Delete one to make another.`
      : 'Make an agent: a name, a face, and how it should answer';
  }
}

/**
 * Opens the editor on an existing agent, or on a fresh draft.
 *
 * A new agent gets a face and a colour picked by how many agents there already
 * are, so two made in a row do not arrive looking like each other. The id is
 * minted here rather than on save so the panel has something stable to re-render
 * against, and `sanitizeAgent` mints its own anyway if this one is ever rejected.
 */
function openAgentEditor(target) {
  if (!agentStore) return;
  if (target === NEW_AGENT) {
    if (agents.length >= MAX_AGENTS) return;
    editingAgent = {
      id: makeAgentId(),
      name: '',
      emoji: AGENT_EMOJI_PRESETS[(agents.length + 1) % AGENT_EMOJI_PRESETS.length],
      color: AGENT_COLOR_PRESETS[agents.length % AGENT_COLOR_PRESETS.length],
      photo: null,
      instructions: ''
    };
  } else {
    const found = agents.find(a => a.id === target);
    if (!found) return;
    editingAgent = { ...found };
  }
  renderAgentEditor();
  overlayEl?.querySelector('#waffle-ai-agent-name')?.focus();
}

/** Closes the panel. Passing anything else re-renders it, which is how a draft survives picking a face. */
function renderAgentEditor(close = false) {
  if (!overlayEl) return;
  const panel = overlayEl.querySelector('#waffle-ai-agent-editor');
  if (!panel) return;
  if (close || !editingAgent) {
    editingAgent = null;
    panel.hidden = true;
    panel.innerHTML = '';
    return;
  }
  const draft = editingAgent;
  const isNew = !agents.some(a => a.id === draft.id);
  const chats = isNew ? 0 : chatThreads.filter(t => t.agentId === draft.id).length;
  const nameLen = String(draft.name || '').length;
  const noteLen = String(draft.instructions || '').length;
  // Read here rather than in the markup so the button and its explanation cannot be
  // built from two different answers to the same question.
  const agentsUseKey = getAgentsUseKey();
  const routeFine = agentsUseKey
    ? 'One setting for every agent. It uses a model you already chose on a key of your own — never one picked for you — and with no key saved, or one you have never used, agents run on this device exactly as they did before.'
    : 'One setting for every agent. Their instructions go into the system prompt of whatever model this kitchen is using, and nothing leaves this device because of them.';

  panel.hidden = false;
  panel.innerHTML = `
    <div class="waffle-ai-agent-preview">
      ${agentFaceHTML(draft, 'waffle-ai-agent-face waffle-ai-agent-face-lg')}
      <div>
        <strong>${railEsc(draft.name || 'Unnamed agent')}</strong>
        <span class="waffle-ai-agent-preview-sub">${isNew
          ? 'New agent'
          : `${chats} chat${chats === 1 ? '' : 's'} ${chats === 1 ? 'belongs' : 'belong'} to them`}</span>
      </div>
    </div>

    <label class="gfield" for="waffle-ai-agent-name">
      <span class="gfield-label">Name</span>
      <span class="gfield-tray">
        <input class="gfield-input" id="waffle-ai-agent-name" type="text" maxlength="${AGENT_NAME_MAX}"
               value="${railEsc(draft.name || '')}" placeholder="Professor Pips" autocomplete="off">
      </span>
    </label>

    <div class="gfield">
      <span class="gfield-label">Face</span>
      <div class="waffle-ai-agent-glyphs">
        ${AGENT_EMOJI_PRESETS.map(g => `<button type="button" class="waffle-ai-agent-glyph${draft.emoji === g ? ' is-on' : ''}" data-agent-glyph="${railEsc(g)}" aria-pressed="${draft.emoji === g}" aria-label="Use ${railEsc(g)} as the face">${railEsc(g)}</button>`).join('')}
      </div>
      <div class="waffle-ai-agent-btns">
        <button type="button" class="gbtn gbtn-mini" id="waffle-ai-agent-photo" title="Use a picture instead of a glyph — it is shrunk to 96 px and kept in this browser">🖼 Picture</button>
        ${draft.photo ? '<button type="button" class="gbtn gbtn-mini" id="waffle-ai-agent-photo-clear" title="Go back to the glyph">✕ Remove</button>' : ''}
        <input type="file" id="waffle-ai-agent-photo-in" accept="image/*" hidden>
      </div>
    </div>

    <div class="gfield">
      <span class="gfield-label">Colour</span>
      <div class="waffle-ai-agent-swatches">
        ${AGENT_COLOR_PRESETS.map(hue => `<button type="button" class="waffle-ai-agent-swatch${draft.color === hue ? ' is-on' : ''}" data-agent-color="${hue}" style="background:${hue}" aria-pressed="${draft.color === hue}" aria-label="Use ${hue}"></button>`).join('')}
      </div>
    </div>

    <label class="gfield" for="waffle-ai-agent-note">
      <span class="gfield-label">How should they answer? <span class="waffle-ai-agent-count">${noteLen}/${AGENT_INSTRUCTIONS_MAX}</span></span>
      <span class="gfield-tray">
        <textarea class="gfield-input waffle-ai-agent-note" id="waffle-ai-agent-note" rows="3" maxlength="${AGENT_INSTRUCTIONS_MAX}" placeholder="Explain things like a patient teacher. Never use jargon without defining it.">${railEsc(draft.instructions || '')}</textarea>
      </span>
    </label>

    <div class="gfield">
      <span class="gfield-label">Who answers them?</span>
      <button type="button" class="gbtn waffle-model-pill${agentsUseKey ? ' selected' : ''}" id="waffle-ai-agent-route" aria-pressed="${agentsUseKey}"
        title="${agentsUseKey ? 'An agent’s turn goes to the model on your key, if you have used one' : 'Every agent runs on this device'}">
        <strong>${agentsUseKey ? '\u{1F511} Your key, when one is saved' : '\u{1F916} This device, always'}</strong>
        <small>${agentsUseKey ? 'A persona is a lot of instructions for a small model' : 'Nothing about an agent leaves this device'}</small>
      </button>
      <p class="waffle-ai-agent-fine">${routeFine}</p>
    </div>

    <div class="waffle-ai-agent-btns">
      <button type="button" class="gbtn gbtn-primary" id="waffle-ai-agent-save">${isNew ? '＋ Make agent' : '✓ Save'}</button>
      <button type="button" class="gbtn" id="waffle-ai-agent-cancel">Cancel</button>
      ${isNew ? '' : '<button type="button" class="gbtn waffle-ai-danger" id="waffle-ai-agent-del" title="Delete the agent. Their chats stay.">🗑 Delete</button>'}
    </div>
    <p class="waffle-ai-agent-fine">${agentStoreDegraded
      ? 'This browser would not keep agents, so they last as long as this tab. Export them from the strip if you want to keep them.'
      : 'Kept in this browser beside your chats. Instructions go into the system prompt, so they change the manner and the name — not the house rules, and not what the model knows.'}</p>`;

  const nameEl = panel.querySelector('#waffle-ai-agent-name');
  nameEl?.addEventListener('input', () => {
    draft.name = nameEl.value.slice(0, AGENT_NAME_MAX);
    const strong = panel.querySelector('.waffle-ai-agent-preview strong');
    if (strong) strong.textContent = draft.name || 'Unnamed agent';
  });

  const noteEl = panel.querySelector('#waffle-ai-agent-note');
  noteEl?.addEventListener('input', () => {
    draft.instructions = noteEl.value.slice(0, AGENT_INSTRUCTIONS_MAX);
    const counter = panel.querySelector('.waffle-ai-agent-count');
    if (counter) counter.textContent = `${draft.instructions.length}/${AGENT_INSTRUCTIONS_MAX}`;
  });

  // Re-rendered rather than relabelled in place, because the explanation under the
  // button is a different sentence in each state and a toggle that changes its own
  // meaning without changing its own description is a toggle that gets misread.
  panel.querySelector('#waffle-ai-agent-route')?.addEventListener('click', () => {
    setAgentsUseKey(!getAgentsUseKey());
    playPop?.(620);
    renderAgentEditor();
  });

  // Picking a face or a colour re-renders the panel, which is safe only because
  // the draft lives in state and both text fields have just written into it.
  panel.querySelectorAll('[data-agent-glyph]').forEach(btn => {
    btn.addEventListener('click', () => { draft.emoji = btn.dataset.agentGlyph; renderAgentEditor(); });
  });
  panel.querySelectorAll('[data-agent-color]').forEach(btn => {
    btn.addEventListener('click', () => { draft.color = btn.dataset.agentColor; renderAgentEditor(); });
  });

  const photoIn = panel.querySelector('#waffle-ai-agent-photo-in');
  panel.querySelector('#waffle-ai-agent-photo')?.addEventListener('click', () => photoIn?.click());
  photoIn?.addEventListener('change', async () => {
    const file = photoIn.files?.[0];
    photoIn.value = '';
    if (!file) return;
    const small = await shrinkAvatarFile(file);
    if (!small) {
      alert('That picture could not be used, so the agent kept its glyph. A smaller or simpler one usually works.');
      return;
    }
    draft.photo = small;
    renderAgentEditor();
  });
  panel.querySelector('#waffle-ai-agent-photo-clear')?.addEventListener('click', () => {
    draft.photo = null;
    renderAgentEditor();
  });

  panel.querySelector('#waffle-ai-agent-save')?.addEventListener('click', () => commitAgentEditor());
  panel.querySelector('#waffle-ai-agent-cancel')?.addEventListener('click', () => { playPop(420); renderAgentEditor(true); });
  panel.querySelector('#waffle-ai-agent-del')?.addEventListener('click', () => deleteAgent(draft.id));
}

async function commitAgentEditor() {
  if (!editingAgent || !agentStore) return;
  const draft = editingAgent;
  // Read before the list is refreshed below, which is the only moment this can
  // still be answered honestly: afterwards the agent exists either way.
  const wasNew = !agents.some(a => a.id === draft.id);
  if (!String(draft.name || '').trim()) {
    alert('Give the agent a name — it is what the conversation is addressed to.');
    overlayEl?.querySelector('#waffle-ai-agent-name')?.focus();
    return;
  }
  const { saved, agent, droppedPhoto } = await agentStore.save({ ...draft, updatedAt: Date.now() });
  if (!saved) {
    alert('That agent could not be saved on this device. The picture is the usual reason; try again without it.');
    return;
  }
  agents = await agentStore.list();
  // Select what was just made: the rail narrows to an empty list, which reads as
  // "this agent has no chats yet, and the next one is theirs" rather than as a bug.
  railAgentFilter = agent.id;
  // And then make that true. Selecting an agent decided which agent a *new* chat
  // would be stamped with and nothing else, so the conversation on screen kept
  // belonging to whoever it started with — usually Sir Waffle — and a behaviour
  // somebody had just written never reached a prompt. The instructions were saved
  // every single time. They were also never used, which from the chair of somebody
  // typing "Be calm" and getting the same answer as before is indistinguishable
  // from not being saved at all.
  const claim = threadClaim({
    threadAgentId: chatThread?.agentId || '',
    agentId: agent.id,
    realMessages: messages.filter(m => !m.isWelcome).length
  });
  if (claim.action === 'stamp' && chatThread) {
    // Nothing to be retroactive about: the thread has no agent and no message in
    // it but the welcome, so it has not started with anybody yet.
    chatThread.agentId = agent.id;
    // The welcome is the one message that says who is answering, so it is the one
    // that has to change. Nothing is written down here on purpose: `persistThread`
    // refuses a thread with no message in it from the visitor, which is right —
    // saving this one would put an "Untitled" row in the rail for a conversation
    // nobody has had yet. The stamp rides along with the first real message.
    messages = [welcomeMessage(agent)];
    renderMessages();
  } else if (claim.action === 'offer' && wasNew) {
    // Not done silently, and not done at all without asking: this conversation
    // belongs to somebody, and reassigning it would rewrite who answered what is
    // already on screen. So it is offered, with the one click that acts on it.
    // Only when the agent was just made — editing an existing one to fix a typo
    // in its behaviour should not interrupt the conversation you are in.
    const speaking = currentAgent();
    const start = confirm(
      `${agent.name} is saved, and answers new chats. This conversation belongs to `
      + `${speaking.builtIn ? 'Sir Waffle' : speaking.name}, so it will keep answering as them.\n\n`
      + `Start a new chat with ${agent.name} now?`
    );
    if (start) startNewChat();
  }
  playSparkle();
  renderAgentEditor(true);
  renderAgentStrip();
  renderThreadRail();
  if (droppedPhoto) {
    // The only thing worth interrupting for: the agent is there, and it is not
    // wearing the face somebody chose for it.
    alert('The agent was saved, but this browser would not keep the picture, so it has its glyph instead.');
  }
}

async function deleteAgent(id) {
  const found = agents.find(a => a.id === id);
  if (!found || !agentStore) return;
  const orphans = chatThreads.filter(t => t.agentId === id).length;
  const question = orphans
    ? `Delete ${found.name}? Their ${orphans} chat${orphans === 1 ? '' : 's'} stay on this device and move back to Sir Waffle.`
    : `Delete ${found.name}?`;
  if (!confirm(question)) return;
  await agentStore.remove(id);
  agents = await agentStore.list();
  if (railAgentFilter === id) railAgentFilter = 'all';
  renderAgentEditor(true);
  // No thread is rewritten. Its `agentId` now points at nothing, and
  // `threadAgentKey` resolves that to Sir Waffle on every read — so the chats move
  // to him without a write per conversation, and an agent deleted in another tab
  // behaves exactly the same way.
  playPop(360);
  renderAgentStrip();
  renderThreadRail();
}

async function exportAgents() {
  if (!agentStore) return;
  try {
    const json = await agentStore.exportJSON();
    triggerFileDownload(json, `waffle-ai-agents-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    playSparkle();
  } catch (err) {
    alert(`Could not write the export: ${err.message}`);
  }
}

async function importAgentsFile(file) {
  if (!agentStore || !file) return;
  try {
    const parsed = parseAgentExport(await file.text());
    const tally = await importAgents(agentStore, parsed.agents);
    agents = await agentStore.list();
    renderAgentStrip();
    renderThreadRail();
    playSparkle();
    alert(`${tally.added} new, ${tally.updated} updated, ${tally.skipped} left alone${tally.overflow ? `, and ${tally.overflow} left out because the strip holds ${MAX_AGENTS}` : ''}.`);
  } catch (err) {
    alert(`That file could not be imported: ${err.message}`);
  }
}

function renderThreadRail() {
  if (!overlayEl) return;
  const list = overlayEl.querySelector('#waffle-ai-thread-list');
  if (!list) return;
  renderAgentStrip();

  // The rail shows one agent's chats, or everybody's. Filtering hides rows rather
  // than moving them, so nothing is ever deleted by being looked at.
  const filtered = railAgentFilter === 'all'
    ? chatThreads
    : chatThreads.filter(t => threadAgentKey(t) === railAgentFilter);
  const filterName = railAgentFilter === 'all'
    ? ''
    : agentFace(agentById(agents, railAgentFilter || null)).name;

  const empty = overlayEl.querySelector('#waffle-ai-rail-empty');
  if (empty) {
    empty.hidden = filtered.length > 0;
    // Three different silences, and they mean three different things: nothing has
    // ever been kept, this agent has nothing yet, or a filter matched nothing that
    // is still here. Saying "nothing kept yet" for the second one is how a person
    // starts checking whether their chats were deleted.
    empty.textContent = railAgentFilter !== 'all'
      ? `No chats with ${filterName} yet. The next one you start is theirs.`
      : chatThreads.length
        ? ''
        : 'The griddle is cold. Ask something and the chat lands here.';
  }
  const count = overlayEl.querySelector('#waffle-ai-rail-count');
  if (count) {
    // Same order of questions as the empty state above: is a filter on, and only
    // then is there anything at all. "Nothing kept yet" is true of an agent with no
    // chats and says nothing about which agent, and the count is the one line in
    // the rail that is always visible, so it is the one that has to name the filter.
    count.textContent = railAgentFilter !== 'all'
      ? `${filtered.length} of ${chatThreads.length} · ${filterName}`
      : chatThreads.length
        ? `${chatThreads.length} of ${MAX_THREADS} kept`
        : 'Nothing kept yet';
  }

  list.innerHTML = filtered.map(t => {
    const agent = agentById(agents, t.agentId);
    // In the "All" view every row says who it belongs to, because that is the one
    // view where the face alone is not enough — two agents can wear the same owl.
    const who = railAgentFilter === 'all' && !agent.builtIn ? ` · ${railEsc(agent.name)}` : '';
    return `
    <li class="waffle-ai-thread-row ${t.id === chatThread?.id ? 'is-current' : ''}">
      <button type="button" class="waffle-ai-thread" data-open-thread="${railEsc(t.id)}" title="${railEsc(t.title || UNTITLED)} — with ${railEsc(agent.name)}">
        ${agentFaceHTML(agent, 'waffle-ai-thread-face')}
        <span class="waffle-ai-thread-text">
          <span class="waffle-ai-thread-title">${railEsc(t.title || UNTITLED)}</span>
          <span class="waffle-ai-thread-when">${railEsc(t.messages?.length || 0)} msgs · ${railWhen(t.updatedAt)}${who}</span>
        </span>
      </button>
      <button type="button" class="waffle-ai-thread-rename" data-rename-thread="${railEsc(t.id)}" aria-label="Rename this chat" title="Rename">✎</button>
      <button type="button" class="waffle-ai-thread-del" data-del-thread="${railEsc(t.id)}" aria-label="Delete this chat" title="Delete">✕</button>
    </li>`;
  }).join('');

  list.querySelectorAll('[data-open-thread]').forEach(btn => {
    btn.addEventListener('click', () => adoptThread(btn.dataset.openThread));
  });
  list.querySelectorAll('[data-del-thread]').forEach(btn => {
    btn.addEventListener('click', () => deleteThread(btn.dataset.delThread));
  });
  list.querySelectorAll('[data-rename-thread]').forEach(btn => {
    btn.addEventListener('click', () => renameThread(btn.dataset.renameThread));
  });
}

function adoptThread(id) {
  const found = chatThreads.find(t => t.id === id);
  if (!found) return;
  if (activeAbort) activeAbort.abort();
  isGenerating = false;
  chatThread = found;
  // And the rail agrees with the conversation you just opened: selecting a chat
  // selects its agent. Resolved through threadAgentKey so a chat whose agent was
  // deleted lands under Sir Waffle rather than under an id nothing answers to.
  railAgentFilter = threadAgentKey(found);
  messages = found.messages?.length ? found.messages.slice() : [welcomeMessage()];
  attachments = [];
  playPop(660);
  renderAttachments();
  renderMessages();
  syncComposerState();
  updateSavingPill();
  renderThreadRail();
  setRailOpen(false);
  overlayEl?.querySelector('#waffle-ai-input')?.focus();
}

async function deleteThread(id) {
  if (!chatStore) return;
  const gone = chatThreads.find(t => t.id === id);
  if (!gone) return;
  if (!confirm(`Delete “${gone.title || UNTITLED}” from this device?`)) return;
  await chatStore.remove(id);
  chatThreads = await chatStore.list();
  playPop(380);
  if (chatThread?.id === id) startNewChat({ quiet: true });
  renderThreadRail();
}

function renameThread(id) {
  const found = chatThreads.find(t => t.id === id) || (chatThread?.id === id ? chatThread : null);
  if (!found) return;
  const next = prompt('Name this chat:', found.title === UNTITLED ? '' : found.title);
  if (next === null) return;
  const typed = next.trim().slice(0, 80);
  if (typed) {
    found.title = typed;
    found.renamed = true;
  } else {
    // Cleared rather than named. Hand it back to the title the messages give it
    // and stop claiming it was chosen, because it was not.
    found.title = UNTITLED;
    delete found.renamed;
  }
  found.updatedAt = Date.now();
  if (chatThread?.id === id) chatThread = found;
  playPop(700);
  chatStore?.save(found).then(() => chatStore.list()).then(list => {
    chatThreads = list;
    renderThreadRail();
  }).catch(() => {});
}

/** A fresh chat is a fresh thread — the old one stays in the rail, which is the difference from clearing. */
function startNewChat({ quiet = false } = {}) {
  if (activeAbort) activeAbort.abort();
  isGenerating = false;
  clearTimeout(persistTimer);
  chatThread = makeThread();
  // Stamped here, at the moment the thread is made, and never re-read from the
  // strip afterwards. A conversation belongs to the agent it started with;
  // selecting somebody else to look at must not change who is answering this one.
  const belongsTo = selectedAgentId();
  if (belongsTo) chatThread.agentId = belongsTo;
  chatSaving = chatStore?.kind === 'memory' ? 'unsupported' : 'idle';
  messages = [welcomeMessage()];
  attachments = [];
  if (!quiet) playBoing();
  renderAttachments();
  renderMessages();
  syncComposerState();
  updateSavingPill();
  renderThreadRail();
  overlayEl?.querySelector('#waffle-ai-input')?.focus();
}

async function exportChats() {
  if (!chatStore) return;
  try {
    const json = await chatStore.exportJSON();
    const when = new Date().toISOString().slice(0, 10);
    triggerFileDownload(json, `waffle-ai-chats-${when}.json`, 'application/json');
    playSparkle();
  } catch (err) {
    alert(`Could not write the export: ${err.message}`);
  }
}

async function importChats(file) {
  if (!chatStore || !file) return;
  try {
    const parsed = parseExport(await file.text());
    const tally = await importThreads(chatStore, parsed.threads);
    chatThreads = await chatStore.list();
    renderThreadRail();
    playSparkle();
    alert(`${tally.added} new, ${tally.updated} updated, ${tally.skipped} left alone.`);
  } catch (err) {
    alert(`That file could not be imported: ${err.message}`);
  }
}

async function clearAllChats() {
  if (!chatStore) return;
  if (!confirm('Delete every chat kept on this device? An exported file is the only copy that survives this.')) return;
  await chatStore.clear();
  chatThreads = [];
  startNewChat({ quiet: true });
  playPop(340);
}

/** On a phone the rail is a drawer, so opening one chat has to put it away again. */
function setRailOpen(open) {
  railOpen = open;
  const shell = overlayEl?.querySelector('.waffle-ai-shell');
  if (shell) shell.dataset.rail = open ? 'open' : 'closed';
  overlayEl?.querySelector('#waffle-ai-rail-toggle')?.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function buildOverlay() {
  /**
   * The overhauled layout and the chats it keeps belong to both kitchens now.
   * They were the test kitchen's alone while the rail was being tried, and 1.3
   * is where trying it stopped being the point.
   *
   * The four models above 1.7B are a *different* decision that happens to read
   * the same build flag, through offeredModelIds() in waffle-browser-ai.js, and
   * they stayed put: their repository paths have not been checked from anywhere
   * that could reach Hugging Face, so nobody should be asked to download them
   * yet. Markup and behaviour both read keepsChatHistory(), so the two cannot
   * disagree about whether this kitchen keeps chats — a rail that renders
   * without a store behind it, or a store writing chats nobody can open, would
   * each be worse than neither.
   */
  const keepsChats = keepsChatHistory();

  const railHtml = keepsChats ? `
      <aside class="waffle-ai-rail" id="waffle-ai-rail" aria-label="Saved chats">
        <div class="waffle-ai-rail-head">
          <div class="waffle-ai-rail-title">
            <span class="waffle-ai-rail-icon" aria-hidden="true">🧇</span>
            <div>
              <strong>Your chats</strong>
              <span class="waffle-ai-rail-count" id="waffle-ai-rail-count">Nothing kept yet</span>
            </div>
          </div>
          <button type="button" class="window-close-x waffle-ai-rail-x" id="waffle-ai-rail-close" aria-label="Hide saved chats">✕</button>
        </div>
        <button type="button" class="gbtn waffle-ai-new-chat" id="waffle-ai-new-chat" title="Start a new chat — this one stays in the rail">＋ New chat</button>
        <div class="waffle-ai-agents" id="waffle-ai-agents">
          <div class="waffle-ai-agents-head">
            <strong>Agents</strong>
            <span class="waffle-ai-agents-note" id="waffle-ai-agents-note"></span>
            <button type="button" class="waffle-ai-agent-ic" id="waffle-ai-agent-new" aria-label="Make an agent" title="Make an agent: a name, a face, and how it should answer">＋</button>
            <button type="button" class="waffle-ai-agent-ic" id="waffle-ai-agent-export" aria-label="Export agents" title="Download your agents as one .json file">⬇</button>
            <button type="button" class="waffle-ai-agent-ic" id="waffle-ai-agent-import" aria-label="Import agents" title="Put a previously exported agent file back">⬆</button>
            <input type="file" id="waffle-ai-agent-import-in" accept=".json,application/json" hidden>
          </div>
          <div class="waffle-ai-agent-chips" id="waffle-ai-agent-chips" role="group" aria-label="Filter chats by agent"></div>
          <div class="waffle-ai-agent-editor" id="waffle-ai-agent-editor" hidden></div>
        </div>
        <div class="waffle-ai-rail-scroll">
          <p class="waffle-ai-rail-empty" id="waffle-ai-rail-empty">The griddle is cold. Ask something and the chat lands here.</p>
          <ul class="waffle-ai-thread-list" id="waffle-ai-thread-list"></ul>
        </div>
        <div class="waffle-ai-rail-foot">
          <div class="waffle-ai-rail-btns">
            <button type="button" class="gbtn" id="waffle-ai-export" title="Download every saved chat as one .json file">⬇ Export</button>
            <button type="button" class="gbtn" id="waffle-ai-import" title="Put a previously exported .json file back">⬆ Import</button>
            <button type="button" class="gbtn waffle-ai-danger" id="waffle-ai-clear-all" title="Delete every chat kept on this device">🗑 All</button>
          </div>
          <input type="file" id="waffle-ai-import-in" accept=".json,application/json" hidden>
          <p class="waffle-ai-save-note">Kept in this browser, so a closed tab, a restart or next month finds them here. Clearing site data deletes them — only an exported file survives that.</p>
        </div>
      </aside>` : '';

  const railToggleHtml = keepsChats
    ? `<button type="button" class="gbtn waffle-ai-rail-toggle" id="waffle-ai-rail-toggle" aria-expanded="false" aria-controls="waffle-ai-rail" title="Show saved chats">☰ <span class="waffle-ai-rail-toggle-label">Chats</span></button>`
    : '';

  const saveRowHtml = keepsChats ? `
          <div class="waffle-save-row">
            <span class="waffle-save-pill" id="waffle-ai-saving" data-state="idle">Not saved yet</span>
            <span class="waffle-save-hint">Chats are kept in this browser. Export writes a file that survives clearing site data.</span>
          </div>` : '';

  // Agent Mode (early) and its GitHub panel exist only in the backup kitchen:
  // the markup is not built on the public page at all, so there is no hidden
  // toggle to unhide and no panel for a stale flag to paint.
  const agentToggleHtml = isBackupBuild()
    ? '<button type="button" class="gbtn waffle-img-toggle" id="waffle-ai-agent-mode-toggle" aria-pressed="false" title="Agent Mode (early), backup kitchen only: layer coding-agent instructions over your chosen model, link GitHub, and open/merge pull requests from its proposed files">🤖 Agent</button>'
    : '';
  const agentPanelHtml = isBackupBuild()
    ? `<div class="waffle-agent-panel" id="waffle-ai-agent-panel" hidden>
        <div class="waffle-agent-panel-head">
          <strong>🤖 Agent Mode (early) — GitHub</strong>
          <span class="waffle-agent-status" id="waffle-ai-agent-status" role="status">Not linked yet.</span>
        </div>
        <div class="waffle-agent-grid">
          <label class="waffle-agent-field">Repository
            <input class="gfield-input" id="waffle-ai-agent-repo" type="text" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="owner/repo">
          </label>
          <label class="waffle-agent-field">Base branch
            <input class="gfield-input" id="waffle-ai-agent-base" type="text" spellcheck="false" autocapitalize="off" autocomplete="off" value="main">
          </label>
          <label class="waffle-agent-field waffle-agent-token-field">Token
            <input class="gfield-input" id="waffle-ai-agent-token" type="password" autocomplete="off" placeholder="Fine-grained token for this repo">
          </label>
        </div>
        <div class="waffle-agent-btns">
          <button type="button" class="gbtn gbtn-mini gbtn-primary" id="waffle-ai-agent-link">🔗 Link GitHub</button>
          <button type="button" class="gbtn gbtn-mini" id="waffle-ai-agent-disconnect" disabled>Disconnect</button>
        </div>
        <p class="waffle-agent-fine">Contents + Pull requests read/write on this one repository is enough. The token stays in this tab only — not in chats, exports, or local storage. Nothing is pushed until you press Create PR under a reply, and nothing merges until you press Merge.</p>
      </div>`
    : '';

  const wrap = document.createElement('div');
  wrap.id = 'waffle-ai-overlay';
  wrap.className = 'waffle-ai-overlay';
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="waffle-os-modal" id="waffle-ai-os-ask" hidden role="dialog" aria-modal="true" aria-labelledby="waffle-ai-os-title">
      <div class="waffle-os-card">
        <button type="button" class="window-close-x" id="waffle-os-close" aria-label="Close">✕</button>
        <strong id="waffle-ai-os-title">Which device is this?</strong>
        <span class="waffle-os-why">So the kitchen picks runtimes it can actually use here. You can change this any time from the device pill in the header.</span>
        <div class="waffle-os-choices" id="waffle-ai-os-choices"></div>
      </div>
    </div>

    <!-- What the device pill opens. The header carries one short warning now; the
         887-character disclaimer and the detected-device facts moved in here
         rather than being cut, so the detail is one tap away instead of three
         screens of scrolling on every visit. -->
    <div class="waffle-os-modal" id="waffle-ai-device-modal" hidden role="dialog" aria-modal="true" aria-labelledby="waffle-ai-device-modal-title">
      <div class="waffle-os-card">
        <button type="button" class="window-close-x" id="waffle-device-modal-close" aria-label="Close">✕</button>
        <strong id="waffle-ai-device-modal-title">📟 This device, and the full warning</strong>
        <span class="waffle-os-why">What the kitchen detected here, and everything the short line in the header leaves out.</span>
        <pre class="waffle-device-note" id="waffle-ai-device-note" hidden></pre>
        <p class="waffle-device-detail" id="waffle-ai-device-facts" hidden></p>
        <p class="waffle-disclaimer-copy waffle-disclaimer-full">${esc(AI_DISCLAIMER_TEXT)}</p>
        <div class="waffle-os-choices">
          <button type="button" class="gbtn" id="waffle-ai-device-os-ask">Say which device this is</button>
        </div>
      </div>
    </div>

    <!-- What the 🤖 button opens: the search that chooses a model. It is in this
         window and not in Settings, because that is where a model is used, and
         because the moment somebody needs a different model is the moment this
         kitchen failed to answer. -->
    <div class="waffle-os-modal" id="waffle-ai-model-modal" hidden role="dialog" aria-modal="true" aria-labelledby="waffle-ai-model-modal-title">
      <div class="waffle-os-card">
        <button type="button" class="window-close-x" id="waffle-model-modal-close" aria-label="Close">✕</button>
        <strong id="waffle-ai-model-modal-title">\u{1F916} AI models — search Hugging Face</strong>
        <span class="waffle-os-why" id="waffle-ai-model-now"></span>
        <div class="waffle-os-choices" id="waffle-ai-shop-kind">
          <button type="button" class="gbtn" data-shop-kind="text">Text models</button>
          <button type="button" class="gbtn" data-shop-kind="image">Image models</button>
        </div>
        <div id="waffle-ai-recommended-wrap" class="ai-shop-reccard">
          <strong>⭐ Recommended models</strong>
          <span class="waffle-os-why">Picked by this kitchen, not by download counts — the models it can describe honestly, and what each is for. Picking one saves it in this browser; nothing downloads until a turn asks for it.</span>
          <div class="ai-shop-results" id="waffle-ai-recommended"></div>
        </div>
        <div class="settings-sub-label">Search Hugging Face</div>
        <div class="ai-shop">
          <div class="waffle-byok-models waffle-byok-models-manual ai-shop-search">
            <input class="gfield-input" type="text" id="waffle-ai-shop-q" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" maxlength="120"
              placeholder="part of a model name, or leave it empty for the most-downloaded" aria-label="Search Hugging Face for a GGUF model">
            <button type="button" class="gbtn gbtn-mini" id="waffle-ai-shop-go">Search</button>
          </div>
          <div id="waffle-ai-model-warnings"></div>
          <div class="waffle-os-choices ai-shop-sort ai-shop-sortpanel" id="waffle-ai-shop-sort" role="group" aria-label="Sort the results">
            <span class="ai-shop-sort-label">Sort:</span>
            ${SHOP_SORTS.map(s => `<button type="button" class="gbtn gbtn-mini" data-shop-sort="${esc(s.id)}">${esc(s.label)}</button>`).join('')}
          </div>
          <p class="waffle-device-detail" id="waffle-ai-shop-note" style="display:block;margin:6px 0 0" hidden></p>
          <div class="ai-shop-results" id="waffle-ai-shop-results"></div>
          <button type="button" class="gbtn gbtn-mini" id="waffle-ai-shop-more" hidden>More results</button>
        </div>
        <a class="gbtn gbtn-mini" href="https://github.com/the-creative-master/BiteSizedUtilities/issues/new?template=recommend-a-model.yml" target="_blank" rel="noopener" title="Open the issue form that asks for a repository, its measured size, its licence, and whether anybody has run it">Recommend a model for this list</a>
        <button type="button" class="gbtn gbtn-mini" id="waffle-ai-model-report" title="Opens a GitHub issue with this device, this browser and the model already filled in. Nothing from the chat is sent.">A model is not working? Open an issue</button>
      </div>
    </div>

    <div class="waffle-ai-dialog${keepsChats ? ' waffle-ai-chat-dialog' : ''}" role="dialog" aria-modal="true" aria-labelledby="waffle-ai-title">
      <div class="waffle-ai-shell" data-rail="closed">${railHtml}

      <div class="waffle-ai-main">
      <div class="waffle-ai-header">
        <div class="window-grab-pill" aria-hidden="true"></div>
        <div class="waffle-ai-head-row">
          ${railToggleHtml}
          <div class="waffle-ai-title-wrap">
            <span class="waffle-ai-avatar" aria-hidden="true">${waffleMascotSVG('waffle-header-svg')}</span>
            <div>
              <h2 id="waffle-ai-title" class="waffle-ai-title">Waffle AI</h2>
              <span id="waffle-ai-badge" class="waffle-ai-badge">Checking runtimes…</span>
            </div>
          </div>
          <div class="waffle-ai-actions">
            <!-- One conversation, as one HTML file you can read. It goes through the same
                 download every utility's "one HTML file" button uses, and it is hidden
                 until there is a conversation in it rather than disabled: a button that
                 cannot be clicked yet is a question nobody can answer, and this one has
                 no answer to give until somebody has said something. -->
            <button type="button" class="gbtn waffle-reset-btn" id="waffle-ai-save-html"
              title="Save this conversation as one HTML file — no script in it, and no key" hidden>💾 Save chat</button>
            <button type="button" class="gbtn waffle-reset-btn" id="waffle-ai-models-btn" title="Search Hugging Face and choose the model that answers">🤖 AI Models · 🔎</button>
            <button type="button" class="gbtn waffle-reset-btn" id="waffle-ai-reset" title="Start a fresh chat — this one stays in the rail">New Chat</button>
            <button type="button" class="window-close-x" id="waffle-ai-close" aria-label="Close Waffle AI">✕</button>
          </div>
        </div>
        <div class="waffle-disclaimer-box" id="waffle-ai-disclaimer">
          <div class="waffle-disclaimer-head">
            <strong>⚠ Local AI</strong>
            <span class="waffle-device-pill is-risk" id="waffle-ai-device-status">Checking WebGPU…</span>
          </div>
          <p class="waffle-disclaimer-copy">${esc(AI_WARNING_SHORT)}</p>
          <p class="waffle-disclaimer-copy" id="waffle-ai-open-warning" hidden>${esc(AI_OPEN_WEIGHTS_WARNING)}</p>
          ${saveRowHtml}
        </div>
      </div>

      <div class="waffle-ai-feed" id="waffle-ai-feed" aria-live="polite"></div>

      <div class="waffle-ai-starters" id="waffle-ai-starters">
        ${STARTER_PROMPTS.map(p => `<button type="button" class="gbtn waffle-starter-chip" data-prompt="${esc(p)}">${esc(p)}</button>`).join('')}
      </div>

      <div class="waffle-ai-files" id="waffle-ai-files" hidden></div>

      ${agentPanelHtml}

      <form class="waffle-ai-composer" id="waffle-ai-form">
        <input type="file" id="waffle-ai-file-in" multiple accept=".docx,.pptx,.xlsx,.pdf,.txt,.md,.csv,.json,.js,.ts,.jsx,.tsx,.py,.java,.c,.cpp,.rs,.go,.rb,.php,.html,.css,.xml,.yaml,.yml,.sql,.log,.svg,.png,.jpg,.jpeg,.webp" hidden>
        <button type="button" class="gbtn waffle-attach-btn" id="waffle-ai-attach" title="Attach .docx, .pdf, .pptx, .xlsx, .txt, .md, .csv, or code file">📎</button>
        <button type="button" class="gbtn waffle-img-toggle" id="waffle-ai-web-toggle" aria-pressed="false" title="Toggle Web Search mode">🌐 Web</button>
        <button type="button" class="gbtn waffle-img-toggle" id="waffle-ai-img-toggle" aria-pressed="false" title="Toggle Image Generation mode (FLUX.2 Klein 4B — needs WebGPU)">🎨 Image</button>
        <button type="button" class="gbtn waffle-img-toggle" id="waffle-ai-doc-toggle" aria-pressed="false" title="Document mode: the answer is written as a document and handed over as a downloadable .docx">📄 Document</button>
        ${agentToggleHtml}
        <textarea id="waffle-ai-input" class="waffle-ai-input" rows="1" placeholder="Ask Sir Waffle, attach a file, /search <query>, or /imagine <prompt>…" aria-label="Message Waffle AI"></textarea>
        <button type="submit" class="gbtn gbtn-primary waffle-send-btn" id="waffle-ai-send">Send</button>
        <button type="button" class="gbtn waffle-stop-btn" id="waffle-ai-stop" hidden>Stop</button>
      </form>
      </div><!-- /.waffle-ai-main -->
      </div><!-- /.waffle-ai-shell -->
    </div>
  `;

  wrap.addEventListener('click', e => {
    if (e.target === wrap) {
      playPop(420);
      closeWaffleAI();
    }
  });

  wrap.querySelector('#waffle-ai-close').addEventListener('click', () => {
    playPop(420);
    closeWaffleAI();
  });

  // Opens the search here rather than closing this window and opening Settings:
  // leaving the chat to choose a model is a longer walk than the choice deserves,
  // and the kind it opens on is the mode the composer is already in.
  // Saves the conversation and not the kitchen. A downloaded Waffle AI is the one
  // file this site cannot make work: everything it runs is fetched at the moment it
  // is used, and a page opened from a memory stick has no origin to fetch it from.
  // A transcript needs no runtime at all, so it works the first time, everywhere —
  // and the reasoning is written down in waffle-chat-export.js rather than here.
  wrap.querySelector('#waffle-ai-save-html').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const build = transcriptBuild(messages, { now: new Date(), agentName: assistantSignature() });
    if (!build.ok) { alert(build.note); return; }
    const saved = saveStandaloneFile(build, { doc: document });
    if (!saved.ok) { alert(saved.note); return; }
    playSparkle();
    // Said on the button rather than in a dialog, because the file is already on its
    // way to the downloads folder and a modal about a success is a thing to click
    // through. The size is in it: that is the number somebody wonders about next.
    const was = btn.textContent;
    btn.textContent = `Saved \u00b7 ${build.sizeLabel}`;
    setTimeout(() => { btn.textContent = was; }, 2600);
  });

  wrap.querySelector('#waffle-ai-models-btn').addEventListener('click', () => {
    playPop(620);
    openModelPanel(imageMode ? 'image' : 'text');
  });

  wrap.querySelector('#waffle-model-modal-close')?.addEventListener('click', () => {
    playPop(420);
    closeModelPanel();
  });
  wrap.querySelectorAll('[data-shop-kind]').forEach(btn => {
    btn.addEventListener('click', () => {
      const kind = shopKind(btn.dataset.shopKind);
      if (kind === shopState.kind) return;
      shopState.kind = kind;
      shopState.rows = [];
      shopState.note = '';
      shopState.next = '';
      playPop(600);
      runModelSearch(shopState.query);
    });
  });
  // Sorting is a re-draw, not a re-search: the rows are already here, and
  // asking Hugging Face again for the same page in its own order would
  // only cost the visitor a wait and the caret in the search box.
  wrap.querySelectorAll('[data-shop-sort]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sort = btn.dataset.shopSort;
      if (!SHOP_SORTS.some(s => s.id === sort) || sort === shopState.sort) return;
      shopState.sort = sort;
      playPop(560);
      paintModelShop();
    });
  });
  const shopField = wrap.querySelector('#waffle-ai-shop-q');
  const doModelSearch = () => { runModelSearch(shopField?.value ?? ''); };
  wrap.querySelector('#waffle-ai-shop-go')?.addEventListener('click', doModelSearch);
  shopField?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); doModelSearch(); }
  });
  wrap.querySelector('#waffle-ai-shop-more')?.addEventListener('click', () => { runModelSearchMore(); });
  wrap.querySelector('#waffle-ai-model-report')?.addEventListener('click', () => {
    playPop(520);
    window.open(reportModelUrl(), '_blank', 'noopener');
  });

  window.addEventListener('bite-ai-settings-changed', () => {
    syncComposerState();
  });

  wrap.querySelector('#waffle-ai-web-toggle').addEventListener('click', () => {
    webSearchMode = !webSearchMode;
    if (webSearchMode) imageMode = false;
    playPop(webSearchMode ? 680 : 520);
    syncComposerState();
    wrap.querySelector('#waffle-ai-input').focus();
  });

  wrap.querySelector('#waffle-ai-img-toggle').addEventListener('click', () => {
    imageMode = !imageMode;
    if (imageMode) { webSearchMode = false; agentMode = false; }
    playPop(imageMode ? 680 : 520);
    syncComposerState();
    wrap.querySelector('#waffle-ai-input').focus();
  });

  // A layer, not a mode that takes over the send button: Document leaves Send
  // sending and Search & Ask searching, and adds its instruction to the prompt
  // the turn is built with. That is why it excludes neither of the other two.
  // Agent Mode is the one exception: a coding turn and a document turn ask for
  // two different shapes, so each switch turns the other off.
  wrap.querySelector('#waffle-ai-doc-toggle').addEventListener('click', () => {
    documentMode = !documentMode;
    if (documentMode) agentMode = false;
    playPop(documentMode ? 680 : 520);
    syncComposerState();
    wrap.querySelector('#waffle-ai-input').focus();
  });

  // Backup kitchen only — on the public page this button is never built, so
  // the optional chain is the whole gate at this call site. Turning it on
  // closes Image (an image turn has no files to propose) and Document, and
  // opens the GitHub panel; the send button keeps sending either way.
  wrap.querySelector('#waffle-ai-agent-mode-toggle')?.addEventListener('click', () => {
    agentMode = !agentMode;
    if (agentMode) { imageMode = false; documentMode = false; }
    playPop(agentMode ? 680 : 520);
    syncComposerState();
    paintGithubAgentPanel();
    if (agentMode && !githubAgentLink) wrap.querySelector('#waffle-ai-agent-repo')?.focus();
    else wrap.querySelector('#waffle-ai-input').focus();
  });

  wrap.querySelector('#waffle-ai-agent-link')?.addEventListener('click', () => { linkGithubFromPanel(); });
  wrap.querySelector('#waffle-ai-agent-disconnect')?.addEventListener('click', () => { disconnectGithubFromPanel(); });

  wrap.querySelector('#waffle-ai-reset').addEventListener('click', () => {
    // Starts a new thread instead of destroying this one: the old conversation
    // is in the rail now, so "New Chat" no longer means "lose it".
    startNewChat();
  });

  // Optional chaining rather than an `if`: these handlers are the whole rail,
  // and a build without one simply has nothing here to listen.
  wrap.querySelector('#waffle-ai-rail-toggle')?.addEventListener('click', () => {
    playPop(railOpen ? 460 : 640);
    setRailOpen(!railOpen);
  });
  wrap.querySelector('#waffle-ai-rail-close')?.addEventListener('click', () => setRailOpen(false));
  // Where the rail is a drawer it gets a scrim, and the scrim is the shell's own
  // pseudo-element — so a tap on it arrives here as the shell itself. Only that
  // tap closes the rail: on a desk the rail is a sidebar with no scrim over
  // anything, and clicking the conversation must keep doing what it says.
  wrap.querySelector('.waffle-ai-shell')?.addEventListener('click', e => {
    if (e.target !== e.currentTarget || !railOpen) return;
    if (window.innerWidth >= 900) return;
    playPop(420);
    setRailOpen(false);
  });
  wrap.querySelector('#waffle-ai-new-chat')?.addEventListener('click', () => startNewChat());
  wrap.querySelector('#waffle-ai-agent-new')?.addEventListener('click', () => {
    if (agents.length >= MAX_AGENTS) {
      alert(`The strip holds ${MAX_AGENTS} agents. Delete one to make another.`);
      return;
    }
    openAgentEditor(NEW_AGENT);
  });
  wrap.querySelector('#waffle-ai-agent-export')?.addEventListener('click', () => exportAgents());
  const agentImportIn = wrap.querySelector('#waffle-ai-agent-import-in');
  wrap.querySelector('#waffle-ai-agent-import')?.addEventListener('click', () => agentImportIn?.click());
  agentImportIn?.addEventListener('change', () => {
    const file = agentImportIn.files?.[0];
    agentImportIn.value = '';
    if (file) importAgentsFile(file);
  });
  wrap.querySelector('#waffle-ai-export')?.addEventListener('click', () => exportChats());
  wrap.querySelector('#waffle-ai-clear-all')?.addEventListener('click', () => clearAllChats());

  const importIn = wrap.querySelector('#waffle-ai-import-in');
  wrap.querySelector('#waffle-ai-import')?.addEventListener('click', () => importIn?.click());
  importIn?.addEventListener('change', () => {
    if (importIn.files?.[0]) importChats(importIn.files[0]);
    importIn.value = '';
  });

  wrap.querySelector('#waffle-ai-stop').addEventListener('click', () => {
    if (activeAbort) activeAbort.abort();
    playPop(380);
  });

  const fileIn = wrap.querySelector('#waffle-ai-file-in');
  wrap.querySelector('#waffle-ai-attach').addEventListener('click', () => fileIn.click());
  fileIn.addEventListener('change', () => {
    if (fileIn.files?.length) handleFilesSelected(fileIn.files);
    fileIn.value = '';
  });

  const dialog = wrap.querySelector('.waffle-ai-dialog');
  dialog.addEventListener('dragover', e => { e.preventDefault(); dialog.classList.add('is-drag'); });
  dialog.addEventListener('dragleave', () => dialog.classList.remove('is-drag'));
  dialog.addEventListener('drop', e => {
    e.preventDefault();
    dialog.classList.remove('is-drag');
    if (e.dataTransfer?.files?.length) handleFilesSelected(e.dataTransfer.files);
  });

  wrap.querySelectorAll('.waffle-starter-chip').forEach(btn => {
    btn.addEventListener('click', () => sendMessage(btn.dataset.prompt));
  });

  const input = wrap.querySelector('#waffle-ai-input');
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input.value);
    }
  });

  wrap.querySelector('#waffle-ai-form').addEventListener('submit', e => {
    e.preventDefault();
    sendMessage(input.value);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && overlayEl && !overlayEl.hidden) {
      // Escape steps back one level at a time: drawer first, kitchen second.
      if (railOpen) { setRailOpen(false); return; }
      closeWaffleAI();
    }
  });

  document.body.append(wrap);
  return wrap;
}

/* ============================ choosing a model ============================ */

/**
 * The search, and why it is in this window rather than in Settings.
 *
 * It was in Settings first, and that was wrong in a way only using it shows: the
 * moment somebody needs a different model is the moment the kitchen failed to
 * answer, and the answer to that is inside a chat window. A search behind a
 * settings modal is a search a person looks for after the thing they were doing
 * stopped working — and this kitchen's models come from a host it does not
 * control, so "stopped working" is not rare enough to hide the fix for it.
 *
 * Five variables rather than one object would have been the old shape; they are one
 * object because they change together and are painted together. `next` is the
 * host's own cursor for the page after this one, and it is the reason the search is
 * not limited to a number written in this repository: a page of a hundred rows is
 * what one request costs, and the host says whether there is another.
 */
let shopState = { kind: 'text', query: '', rows: [], note: '', busy: false, next: '', sort: 'downloads' };

/**
 * The model that failed last, so a report carries the failure instead of asking the
 * person who hit it to describe it again.
 *
 * Nothing from the conversation goes in here — see `ai-model-report.js` for what a
 * report is allowed to carry and what it never is.
 */
let lastModelFailure = null;

/** What the window says about the model answering right now. */
function modelNowSentence() {
  const keySel = resolveByokSelection(loadByok());
  if (keySel) {
    return `${keySel.model} answers on your key. A model picked here runs behind it, and takes over if the key does not answer.`;
  }
  const cfg = activeTextCfg();
  const img = activeImageCfg();
  return `Text answers with ${cfg.label} right now, and pictures are drawn by ${img.name}. Picking a model here saves its repository id in this browser; nothing is downloaded until a turn asks for it, and a model that does not fit is refused then rather than fetched first.`;
}

/** The repository this browser has picked, for the kind currently showing. */
function pickedRepo() {
  return shopState.kind === 'image'
    ? (getCustomImageModel()?.hfRepo || '')
    : (getCustomTextModel()?.hfGgufRepo || getCustomTextModel()?.ggufUrl || '');
}

/**
 * The rows, as markup.
 *
 * A column of buttons rather than a pill grid, because a row has room for the two
 * things a pill has not: where its size came from, and the warning that goes with a
 * model too big for this kitchen. With nothing searched yet it draws one button, and
 * that button is the whole of what this repository offers by default — the list
 * behind it is the host's, fetched when it is pressed.
 */
function shopRowsHtml() {
  if (shopState.busy && !shopState.rows.length) {
    return '<p class="waffle-device-detail" style="display:block">Searching Hugging Face…</p>';
  }
  if (!shopState.rows.length) {
    return `<button type="button" class="gbtn gbtn-mini" id="waffle-ai-shop-top">List the ${esc(SHOP_KINDS[shopState.kind].label.toLowerCase())} Hugging Face has most</button>`;
  }
  const picked = pickedRepo();
  return sortShopRows(shopState.rows, shopState.sort).map(r => `
    <button type="button" class="gbtn ai-shop-row${r.repo === picked ? ' selected' : ''}" data-shop-pick="${esc(r.repo)}" title="${esc(r.kind === 'image'
      ? 'Streams from this repository on the next picture. The engine is a port of FLUX.2 Klein 4B, so a repository laid out differently fails at load.'
      : 'Saves this repository id in this browser and loads it through WLlama, using the quants this kitchen prefers and the files that repository actually has.')}">
      <strong>${esc(r.repo)}</strong>
      <span class="ai-shop-meta"><small>${esc(shopRowDetail(r))}</small><span class="ai-shop-job">${esc(SHOP_JOB_LABELS[shopJobOf(r)] || 'General')}</span></span>
      ${r.warning ? `<em class="ai-shop-warn">${esc(r.warning)}</em>` : ''}
    </button>`).join('');
}

/**
 * Put the rows, the note and the kind switch where they belong.
 *
 * Painted into the window rather than by rebuilding it, because a rebuild replaces
 * the box being typed into and drops the caret: a search that costs the visitor
 * their place in a text field is a search they press once and then stop pressing.
 * The field is only written back when it does not have focus, for the same reason.
 */
function paintModelShop() {
  const note = overlayEl?.querySelector('#waffle-ai-shop-note');
  const results = overlayEl?.querySelector('#waffle-ai-shop-results');
  if (!note || !results) return;
  const now = overlayEl.querySelector('#waffle-ai-model-now');
  if (now) now.textContent = modelNowSentence();
  // Recommended Models is a text-kind list: in image kind the same rows would
  // pick a chat model from a picture search, so the whole section leaves the
  // screen rather than drawing rows that do nothing useful there.
  const recWrap = overlayEl.querySelector('#waffle-ai-recommended-wrap');
  if (recWrap) recWrap.hidden = shopState.kind !== 'text';
  const rec = overlayEl.querySelector('#waffle-ai-recommended');
  if (rec && shopState.kind === 'text') {
    rec.innerHTML = recommendedRowsHtml();
    bindRecommendedRows(rec);
  }
  // The warnings follow the same BYOK rule as the header line: the
  // open-models one comes off while a key of your own answers, the
  // research-first one stays, because it is about picking from the search
  // either way.
  const warnBox = overlayEl.querySelector('#waffle-ai-model-warnings');
  if (warnBox) {
    warnBox.innerHTML = aiWarningsFor({ byok: Boolean(resolveByokSelection(loadByok())) })
      .map(w => `<p class="waffle-disclaimer-copy">${esc(w)}</p>`).join('');
  }
  overlayEl.querySelectorAll('[data-shop-kind]').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.shopKind === shopState.kind);
  });
  overlayEl.querySelectorAll('[data-shop-sort]').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.shopSort === shopState.sort);
  });
  const field = overlayEl.querySelector('#waffle-ai-shop-q');
  if (field && overlayEl.ownerDocument.activeElement !== field) field.value = shopState.query;
  const go = overlayEl.querySelector('#waffle-ai-shop-go');
  if (go) go.textContent = shopState.busy ? 'Searching…' : 'Search';
  note.textContent = shopState.note;
  note.hidden = !shopState.note;
  results.innerHTML = shopRowsHtml();
  bindShopRows(results);
  const more = overlayEl.querySelector('#waffle-ai-shop-more');
  if (more) {
    more.hidden = !shopState.next;
    more.textContent = shopState.busy ? 'Fetching…' : 'More results';
    more.disabled = shopState.busy;
  }
  const report = overlayEl.querySelector('#waffle-ai-model-report');
  if (report) {
    report.textContent = lastModelFailure
      ? 'Report the model that just failed'
      : 'A model is not working? Open an issue';
  }
}

/** Bound after every paint: the list is replaced wholesale, and a handler on a node
 *  that is no longer in the document is a handler on nothing. */
function bindShopRows(host) {
  host.querySelectorAll('[data-shop-pick]').forEach(btn => {
    btn.addEventListener('click', () => { pickShopModel(btn.dataset.shopPick); });
  });
  host.querySelector('#waffle-ai-shop-top')?.addEventListener('click', () => {
    const field = overlayEl?.querySelector('#waffle-ai-shop-q');
    if (field) field.value = '';
    runModelSearch('');
  });
}

/**
 * One pick, and what it does.
 *
 * A pick is stored and selected, and nothing is downloaded: the text side leaves
 * through the same door a pasted repository id uses, so the two cannot disagree
 * about what choosing a model means, and the image side becomes the row the engine
 * streams from on the next picture. Both say out loud that nothing has arrived yet,
 * because a press that changes no visible thing reads as a button that did nothing.
 */
/**
 * Recommended Models, as markup.
 *
 * A column of buttons like the search rows, for the same reason: a row has
 * room for the model's name, what it is recommended for, and the one sentence
 * that earns it — which is the whole point of a recommended list. The size
 * named is the table's `ggufMB`, badge and all: what a visitor is deciding
 * about is that download, described the way the table describes it.
 */
function recommendedRowsHtml() {
  const picked = getSelectedTextModel();
  return recommendedTextModels().map(r => `
    <button type="button" class="gbtn ai-shop-row${r.id === picked ? ' selected' : ''}" data-recommended-pick="${esc(r.id)}" title="Saves this model in this browser and answers with it from the next turn. Nothing downloads until then.">
      <strong>${esc(r.model.label)}</strong>
      <small class="ai-shop-tagline">${esc(r.tag)} · ${esc(r.model.badge)}</small>
      <small class="ai-shop-why">${esc(r.why)}</small>
    </button>`).join('');
}

/** Bound after every paint, for the same reason the shop rows are. */
function bindRecommendedRows(host) {
  host.querySelectorAll('[data-recommended-pick]').forEach(btn => {
    btn.addEventListener('click', () => { pickRecommendedModel(btn.dataset.recommendedPick); });
  });
}

/**
 * One recommended pick: a shipped model, picked through the shipped door.
 *
 * A pasted repository is cleared first, so the pick cannot be shadowed by a
 * custom model still sitting in the preference the picker reads — clearing
 * hands the selection back to the default when the custom model was the one
 * selected, and the set right after names the recommended one.
 */
function pickRecommendedModel(id) {
  const row = recommendedTextModels().find(r => r.id === id);
  if (!row) return;
  clearCustomTextModel();
  setSelectedTextModel(id);
  lastModelFailure = null;
  shopState.busy = false;
  shopState.note = `${row.model.label} answers the next turn. Nothing has been downloaded yet: the file fetches when a message is sent, at the quant this entry leads with.`;
  playSparkle();
  paintModelShop();
  updateStatusBadge();
}

function pickShopModel(repo) {
  const row = shopState.rows.find(r => r.repo === repo);
  const kind = row?.kind === 'image' ? 'image' : 'text';
  const result = kind === 'image' ? setCustomImageModel(repo) : setCustomTextModel(repo);
  if (!result.ok) {
    shopState.note = result.reason;
    shopState.busy = false;
    paintModelShop();
    playPop(300);
    return;
  }
  if (kind === 'image') {
    setSelectedImageModel(CUSTOM_IMAGE_MODEL_ID);
    // The engine that is resident was built for other weights. Dropping it is what
    // makes the next picture come from the repository that was just picked.
    releaseImageEngine();
  } else {
    setSelectedTextModel(result.model.id);
  }
  lastModelFailure = null;
  shopState.busy = false;
  shopState.note = kind === 'image'
    ? `${repo} draws the next picture. Nothing has been downloaded yet: the weights stream on the first run. This kitchen's engine is a port of FLUX.2 Klein 4B, so a repository whose weights are laid out differently fails at load — and the report button below carries what it said.`
    : `${repo} answers the next turn. Nothing has been downloaded yet: the file streams when a message is sent, using the quants this kitchen prefers and the files that repository actually has.`;
  playSparkle();
  paintModelShop();
  updateStatusBadge();
}

/** What one page of an answer means for the rows on screen. */
function applyShopAnswer(out, appending) {
  shopState.busy = false;
  if (!out.ok) {
    // A refused second page keeps the rows already on screen: losing what was
    // readable because the next page was refused is worse than the refusal, and the
    // sentence says which happened.
    if (!appending) shopState.rows = [];
    shopState.next = '';
    shopState.note = appending
      ? `The rows above are still here; the next page could not be fetched. ${out.why}`
      : out.why;
    paintModelShop();
    return;
  }
  const seen = new Set(shopState.rows.map(r => r.repo));
  for (const row of out.rows) {
    if (!seen.has(row.repo)) shopState.rows.push(row);
  }
  shopState.next = out.next;
  const kindWord = SHOP_KINDS[out.kind].label.toLowerCase();
  shopState.note = out.rows.length
    ? `${shopState.rows.length} ${kindWord} listed, most-downloaded first, and every one of them GGUF — a repository that publishes safetensors is not offered, because the loaders here cannot read it.${out.next ? ' There is another page behind More results.' : ' That is every model the host listed for this search.'} A size here is read off the name the repository was published under; the real number arrives when a model loads, and one that does not fit is refused then.`
    : `Hugging Face listed no ${kindWord} for that word. Try part of a name — qwen, llama, phi, flux, smollm — or clear the box and list what the host has most.`;
  paintModelShop();
}

async function runModelSearch(q) {
  shopState.query = String(q ?? '').trim();
  shopState.busy = true;
  shopState.note = '';
  shopState.rows = [];
  shopState.next = '';
  paintModelShop();
  const out = await searchHfModels(shopState.query, { kind: shopState.kind });
  applyShopAnswer(out, false);
}

/** The page after this one, following the host's own cursor rather than a count. */
async function runModelSearchMore() {
  if (!shopState.next || shopState.busy) return;
  const url = shopState.next;
  shopState.busy = true;
  paintModelShop();
  const out = await readShopPage(url, { kind: shopState.kind });
  applyShopAnswer(out, true);
}

/**
 * The URL one press of the report button opens.
 *
 * Built from what is already on screen: the model that failed if one just did, the
 * device pill's own words, the browser's own name, and which kitchen and release
 * this is. Nothing typed into the chat is in it.
 */
function reportModelUrl() {
  const failed = lastModelFailure;
  const kind = failed?.kind ?? (shopState.kind === 'image' ? 'image' : 'text');
  const cfg = activeTextCfg();
  const img = activeImageCfg();
  const repo = failed?.repo
    || (kind === 'image'
      ? (getCustomImageModel()?.hfRepo || img?.name || '')
      : (cfg?.hfGgufRepo || getCustomTextModel()?.ggufUrl || cfg?.label || ''));
  return issueUrlFor({
    kind,
    repo,
    // Two fields, because the form asks two questions and only one of them is a quote.
    // The words the screen showed go into the box labelled with them, and the sentence
    // about what was running goes into the box that asks what happened; putting the
    // quote in both left the second one empty and the first one holding a stack.
    whatHappened: kind === 'image'
      ? `An image model would not draw. The kitchen was running ${img?.name ?? 'an image model'}.`
      : `A text model would not answer. The kitchen was running ${cfg?.label ?? 'a text model'}.`,
    errorText: failed?.text || '',
    device: overlayEl?.querySelector('#waffle-ai-device-status')?.textContent?.trim() || '',
    browser: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    appVersion: appVersionLabel(),
    kitchen: isBackupBuild() ? 'Backup kitchen' : 'Main kitchen'
  });
}

/** Remember the model that just failed, for the report button. */
function noteModelFailure(kind, text) {
  const cfg = activeTextCfg();
  const img = activeImageCfg();
  lastModelFailure = {
    kind: kind === 'image' ? 'image' : 'text',
    repo: kind === 'image'
      ? (getCustomImageModel()?.hfRepo || img?.name || '')
      : (cfg?.hfGgufRepo || getCustomTextModel()?.ggufUrl || ''),
    text: String(text || '').slice(0, REPORT_MAX_CHARS)
  };
}

/** The window the 🤖 button opens, and the one Settings points at. */
function openModelPanel(kind) {
  const box = overlayEl?.querySelector('#waffle-ai-model-modal');
  if (!box) return;
  shopState.kind = shopKind(kind ?? shopState.kind);
  box.hidden = false;
  paintModelShop();
  // A search that opens on nothing to read is a search nobody presses. The first
  // page of what the host has most is one request, and it is the answer to "what can
  // I run?" for somebody who does not know a model name yet.
  if (!shopState.rows.length && !shopState.busy) runModelSearch(shopState.query);
  setTimeout(() => overlayEl?.querySelector('#waffle-ai-shop-q')?.focus(), 40);
}

function closeModelPanel() {
  const box = overlayEl?.querySelector('#waffle-ai-model-modal');
  if (box) box.hidden = true;
}

export function openWaffleAI() {
  // Paused: show the notice instead of a chat that cannot answer.
  if (isWaffleAiLocked()) { openLockedWaffleAI(); return; }
  if (!overlayEl) overlayEl = buildOverlay();
  overlayEl.hidden = false;
  document.body.classList.add('waffle-modal-open');
  // Asked on open rather than left to the badge: every other path into
  // renderOsAsk() runs after something async settles, and a question that
  // depends on a probe resolving is a question that sometimes never gets asked.
  renderOsAsk();
  renderAttachments();
  renderMessages();
  syncComposerState();
  paintGithubAgentPanel();
  fetchStatus();
  // Storage answers after the overlay is already on screen, so the saved
  // conversation is swapped in and repainted when it arrives.
  ensureChatStore().then(() => {
    renderMessages();
    syncComposerState();
    updateSavingPill();
    // After the saved conversation is swapped in, or the notice would be
    // overwritten by the thread it was appended to.
    offerCutOffRun();
  }).catch(() => {
    chatSaving = 'failed';
    updateSavingPill();
    offerCutOffRun();
  });
  detectDeviceDiagnostics().then(d => {
    deviceDiag = d;
    updateStatusBadge();
  }).catch(() => {});
  detectImageCapabilities().then(caps => {
    imageCaps = caps;
    updateStatusBadge();
  }).catch(() => {});
  // The rail is a sidebar where there is room for one and a drawer where there
  // is not — starting a phone with a panel over the conversation would hide the
  // very thing it was opened for.
  setRailOpen(typeof window !== 'undefined' && window.innerWidth >= 900);
  if (!modelState.loaded && !modelState.loading) warmupWaffleAI();
  setTimeout(() => overlayEl?.querySelector('#waffle-ai-input')?.focus(), 40);
}

/* Settings keeps one button into the search rather than a second copy of it: two
 * search boxes are two places that can disagree about what picking a model does.
 * Registered at module scope, and guarded, because this module is imported by tests
 * that have no window at all. */
if (typeof window !== 'undefined') {
  window.addEventListener('bite-open-model-search', e => {
    if (isWaffleAiLocked()) { openLockedWaffleAI(); return; }
    openWaffleAI();
    openModelPanel(e?.detail?.kind);
  });
}
