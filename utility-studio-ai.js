/**
 * The wire between a utility somebody built and Sir Waffle.
 *
 * A script asks a question with `AskSirWaffle_` and says which model answers with
 * `DefineVariable-Model-CurrentModel`. This file is the only thing in the studio that
 * knows how to get an answer, and since 1.4 it knows how to get one in two ways:
 *
 *   - from a model running in this browser tab, on this device, through the same
 *     runtime the kitchen's own AI panel uses; or
 *   - from a provider the visitor saved a key for in Settings, through the same
 *     bring-your-own-key path the rest of the kitchen uses.
 *
 * Which of the two answers is not this file's decision and not the utility's: it is
 * whatever is selected in Settings at the moment the button is pressed. That is the
 * whole meaning of `CurrentModel` — a pointer at the present choice, not a model
 * frozen into a saved file. A script that names a model by hand still gets that model,
 * and a hand-named model is always a local one, because a script has no business
 * pinning somebody's provider catalogue into a file other people open.
 *
 * What it still deliberately cannot do:
 *
 *   - It never makes a request of its own. There is no `fetch` in this file: the local
 *     path goes through the browser runtime and the key path through `streamByokChat`,
 *     which is the same function the AI panel calls, with the same budget and the same
 *     error handling. A second, privately-rolled HTTP path here would be a second place
 *     for a key to leak from.
 *   - It never reads storage directly. Where a key comes from is `loadByok()`, so the
 *     parsing, the validation and the shape of a saved entry stay in one file.
 *   - It never invents an answer. If the model will not load, or the key is refused,
 *     the reason comes back as an error and the studio shows the reason.
 *
 * One thing worth saying plainly, because it is the trade the reversal accepts: a
 * utility is a file people share, and a shared utility now asks whoever opens it. It
 * asks with the *opener's* own key, read from the opener's own browser, never with a
 * key carried inside the file — so opening somebody else's utility can spend your
 * credit only if you have a key selected, which is a choice you made in Settings and
 * can undo there. The studio names the answering model on screen while it answers, so
 * it is never invisible.
 */

import {
  TEXT_MODELS,
  getSelectedTextModel,
  runBrowserInference,
  streamBrowserChat
} from './waffle-browser-ai.js';
import {
  loadByok,
  resolveByokSelection,
  streamByokChat,
  classifyByokFailure,
  redactSecrets,
  heldKeys,
  BYOK_MAX_TOKENS,
  BYOK_MAX_PROMPT_CHARS
} from './waffle-byok.js';

/** Every model the kitchen can run, as the script may name it: id or label. */
export const AI_MODELS = TEXT_MODELS.map(m => ({ id: m.id, label: m.label }));

/** How many tokens an answer may use. Small, because a built utility is not a chat. */
const AI_REPLY_TOKENS = 220;

/**
 * What Sir Waffle is told before the question, on both paths.
 *
 * One constant rather than two, because the answer a builder sees must not change
 * character depending on whether a device model or their key produced it: a box that
 * got a chatty paragraph from one path and a terse line from the other would look like
 * the utility was broken rather than like the model was different.
 *
 * Short and plain, and it says nothing about models or providers. This is a utility
 * answering, not an assistant conversing, and a system prompt with a personality in it
 * would make the answer about Sir Waffle rather than about what was asked.
 */
export const STUDIO_SYSTEM_PROMPT = 'You are the helper inside a small utility somebody built. Answer what is asked, briefly and plainly. Do not mention being a utility, and do not ask a follow-up question.';

/**
 * Which model a resolved spec points at.
 *
 * `Current` is resolved here rather than in the parser because "current" is a fact
 * about the browser at the moment the button is pressed, not about the script: somebody
 * can change the model in Settings between building a utility and running it, and a
 * utility that froze the old choice would quietly keep using a model the person moved
 * off. Resolving late is also what makes `Model: Current` mean anything at all.
 */
/**
 * Which of the two paths an ask takes, and what it needs to take it.
 *
 * Sits on top of `resolveAiModel` rather than replacing it: that one answers "which
 * model on this device", and has always meant that, so it keeps meaning it. This one
 * answers the newer question — "who is Sir Waffle right now" — and only for a script
 * that left the choice open.
 *
 * Returns `{ path: 'local', id, label }`, `{ path: 'byok', id, label, baseUrl, apiKey,
 * wire, model }`, or null when neither has an answer.
 */
export function resolveStudioModel(model) {
  const open = !model || model.kind === 'current';
  if (!open) {
    // Named by hand: a local model, and only a local one.
    const local = resolveAiModel(model);
    return local ? { path: 'local', id: local.id, label: local.label } : null;
  }
  // Left open, so it follows the present selection — a key first, because that is what
  // selecting one in Settings means everywhere else in this kitchen.
  const selection = resolveByokSelection(loadByok());
  if (selection) {
    return {
      path: 'byok',
      id: selection.id,
      label: selection.label,
      baseUrl: selection.entry.baseUrl,
      apiKey: selection.entry.apiKey,
      wire: selection.entry.wire || selection.provider.wire,
      model: selection.model
    };
  }
  const local = resolveAiModel({ kind: 'current' });
  return local ? { path: 'local', id: local.id, label: local.label } : null;
}

/**
 * What a built utility asks with, named for the screen rather than for the parser.
 *
 * The studio shows this beside the model line so a builder who has just saved a key
 * can see their utility will use it, without running it and guessing from how fast the
 * answer arrived.
 */
export function studioAiSource() {
  const chosen = resolveStudioModel(null);
  if (!chosen) return { kind: 'none', label: 'no model selected', id: null };
  return { kind: chosen.path === 'byok' ? 'byok' : 'local', label: chosen.label, id: chosen.id };
}

/**
 * How much of a prompt may be sent.
 *
 * The local path is clipped by the device budget the browser runtime already works
 * out, so this is the ceiling for the key path — and it is the kitchen's own ceiling
 * rather than a new one, because a key is a key whichever tool is holding it. Without
 * a ceiling here a script could paste a whole file into a question and hand the
 * provider the file.
 */
export const STUDIO_PROMPT_CHARS = BYOK_MAX_PROMPT_CHARS;

/** Keep the head of a long prompt: in a utility the question is at the top. */
export function clipStudioPrompt(prompt) {
  const text = String(prompt ?? '');
  if (text.length <= STUDIO_PROMPT_CHARS) return text;
  return `${text.slice(0, STUDIO_PROMPT_CHARS)}\n\u2026[the rest was too long to send]`;
}

/**
 * The failure a builder is shown.
 *
 * A provider's error text can contain the key itself — several echo the request body
 * back — so anything that reaches the screen is redacted with the saved keys in hand
 * and then classified, which turns a bare 401 into "the key was refused" instead of a
 * paragraph of JSON.
 */
export function describeStudioAiFailure(error) {
  const said = error && error.message ? error.message : String(error ?? 'Something went wrong.');
  let safe = said;
  try { safe = redactSecrets(said, heldKeys(loadByok())); } catch { /* redaction is a courtesy; the message is still owed */ }
  const hint = classifyByokFailure(safe).hint;
  return hint ? `${safe} \u2014 ${hint}` : safe;
}

export function resolveAiModel(model) {
  if (!model || model.kind === 'current') {
    const id = getSelectedTextModel();
    const hit = AI_MODELS.find(m => m.id === id);
    return hit ? { id: hit.id, label: hit.label } : null;
  }
  if (model.id) {
    const hit = AI_MODELS.find(m => m.id === model.id);
    if (hit) return { id: hit.id, label: hit.label };
  }
  // A spec the parser could not check, because it was given no list to check against.
  if (model.spec) {
    const want = String(model.spec).toLowerCase();
    const hit = AI_MODELS.find(m => m.label.toLowerCase() === want || m.id.toLowerCase() === want);
    if (hit) return { id: hit.id, label: hit.label };
  }
  return null;
}

/**
 * Ask, and answer with text.
 *
 * `onStatus` is called with what is happening rather than only at the end, because a
 * model that has to be fetched first takes long enough that silence reads as a hang.
 * The same callback carries `partial` once tokens start arriving, so the element can
 * show the answer being written instead of appearing all at once.
 */
export async function askSirWaffle({ prompt, model, onStatus = null, signal = null, maxTokens = AI_REPLY_TOKENS } = {}) {
  const text = clipStudioPrompt(String(prompt ?? '').trim());
  if (!text) throw new Error('AskSirWaffle was given an empty question.');

  const chosen = resolveStudioModel(model);
  if (!chosen) {
    throw new Error(
      `Sir Waffle cannot tell which model to answer with. Write DefineVariable-Model-CurrentModel to follow whatever is selected, or name one of: ${AI_MODELS.map(m => m.label).join(', ')}.`
    );
  }

  const report = payload => { if (onStatus) { try { onStatus(payload); } catch { /* a status hook that throws must not take the answer with it */ } } };
  report({ state: 'loading', detail: `Sir Waffle is starting ${chosen.label}`, label: chosen.label });

  if (chosen.path === 'byok') return askWithKey(chosen, text, report, signal);
  return askOnDevice(chosen, text, report, signal, maxTokens);
}

/**
 * The key path.
 *
 * Deliberately thin. `streamByokChat` is the same function the AI panel calls, so the
 * wire format, the streaming, the timeout and the shape of a failure are all already
 * decided somewhere that has been tested against real providers — and a second
 * implementation here would be a second one to keep right.
 *
 * The reply budget is the kitchen's own rather than the tiny local one: a provider's
 * model is not constrained by this device's memory, which is the entire reason
 * somebody saved a key, and clipping its answer to what a 360 MB model could manage
 * on a tablet would waste the key.
 */
function askWithKey(chosen, text, report, signal) {
  let acc = '';
  return streamByokChat({
    baseUrl: chosen.baseUrl,
    apiKey: chosen.apiKey,
    model: chosen.model,
    wire: chosen.wire,
    messages: [{ role: 'user', content: text }],
    systemPrompt: STUDIO_SYSTEM_PROMPT,
    maxTokens: BYOK_MAX_TOKENS,
    temperature: 0.6,
    signal,
    onStatus: payload => report({ ...payload, label: chosen.label }),
    onToken: (chunk, whole) => { acc = String(whole || (acc + (chunk || ''))); report({ state: 'generating', partial: acc, label: chosen.label }); }
  })
    .then(answer => {
      const out = answer === null || answer === undefined ? acc.trim() : String(answer).trim();
      report({ state: 'done', detail: `${chosen.label} answered on your key`, label: chosen.label });
      if (!out) throw new Error(`${chosen.label} answered with nothing. A shorter question usually gets one.`);
      return out;
    });
}

/** The device path: the browser runtime, through the queue and watchdog it shares with the AI panel. */
function askOnDevice(chosen, text, report, signal, maxTokens) {

  // One inference at a time, with the kitchen's own watchdog on it: a runtime that
  // goes quiet is discarded rather than waited on forever, and the queue is shared
  // with the AI panel so a built utility cannot start a second model alongside it.
  return runBrowserInference(`${chosen.label} · built utility`, () => streamBrowserChat({
    modelId: chosen.id,
    messages: [{ role: 'user', content: text }],
    systemPrompt: STUDIO_SYSTEM_PROMPT,
    maxTokens,
    temperature: 0.6,
    signal,
    onStatus: payload => report({ ...payload, label: chosen.label }),
    onToken: (chunk, acc) => report({ state: 'generating', partial: String(acc || ''), label: chosen.label })
  }), { kind: 'browser', signal })
    .then(answer => {
      const out = answer === null || answer === undefined ? '' : String(answer).trim();
      report({ state: 'done', detail: `${chosen.label} answered`, label: chosen.label });
      // An empty answer is reported as one rather than shown as a blank element: a box
      // with nothing in it looks like the utility did not run at all.
      if (!out) throw new Error(`${chosen.label} answered with nothing. A shorter question, or a different model, usually gets one.`);
      return out;
    });
}
