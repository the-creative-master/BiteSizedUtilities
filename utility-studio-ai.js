/**
 * The wire between a utility somebody built and Sir Waffle.
 *
 * A `SirWaffle` line in WaffleScript asks a question and shows the answer. This file
 * is the only thing in the studio that knows how to get one, and it knows how to get
 * exactly one kind: an answer from a model running in this browser tab, on this
 * device, through the same runtime the kitchen's own AI panel uses.
 *
 * What it deliberately cannot do:
 *
 *   - It never reads a saved API key. The kitchen has a bring-your-own-key panel for
 *     its chat, and a built utility must not be able to reach it: a project file is
 *     something people share, and a shared file that could spend the opener's credit
 *     would be spending it invisibly. The refusal is structural rather than a check —
 *     `streamByokChat` is not imported here, so there is no path to it to guard.
 *   - It never sends the prompt to a server. There is no endpoint, and nothing in this
 *     file makes a network request of its own. A model may be *downloaded* the first
 *     time, by the runtime, which is the same download the AI panel does.
 *   - It never invents an answer. If the model will not load, or the device cannot run
 *     one, the reason comes back as an error and the studio shows the reason.
 *
 * The model list is read out of the kitchen's own table rather than copied, so a model
 * the kitchen gains or loses is gained or lost here in the same commit.
 */
import {
  TEXT_MODELS,
  getSelectedTextModel,
  runBrowserInference,
  streamBrowserChat
} from './waffle-browser-ai.js';

/** Every model the kitchen can run, as the script may name it: id or label. */
export const AI_MODELS = TEXT_MODELS.map(m => ({ id: m.id, label: m.label }));

/** How many tokens an answer may use. Small, because a built utility is not a chat. */
const AI_REPLY_TOKENS = 220;

/**
 * Which model a resolved spec points at.
 *
 * `Current` is resolved here rather than in the parser because "current" is a fact
 * about the browser at the moment the button is pressed, not about the script: somebody
 * can change the model in Settings between building a utility and running it, and a
 * utility that froze the old choice would quietly keep using a model the person moved
 * off. Resolving late is also what makes `Model: Current` mean anything at all.
 */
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
  const text = String(prompt ?? '').trim();
  if (!text) throw new Error('SirWaffle was given an empty question.');

  const chosen = resolveAiModel(model);
  if (!chosen) {
    throw new Error(
      `Sir Waffle cannot tell which model to answer with. Write Model: Current, or name one of: ${AI_MODELS.map(m => m.label).join(', ')}.`
    );
  }

  const report = payload => { if (onStatus) { try { onStatus(payload); } catch { /* a status hook that throws must not take the answer with it */ } } };
  report({ state: 'loading', detail: `Sir Waffle is starting ${chosen.label}`, label: chosen.label });

  // One inference at a time, with the kitchen's own watchdog on it: a runtime that
  // goes quiet is discarded rather than waited on forever, and the queue is shared
  // with the AI panel so a built utility cannot start a second model alongside it.
  return runBrowserInference(`${chosen.label} · built utility`, () => streamBrowserChat({
    modelId: chosen.id,
    messages: [{ role: 'user', content: text }],
    // Short and plain. This is a utility answering, not an assistant conversing, and
    // a system prompt with a personality in it would make the answer about Sir Waffle
    // rather than about what was asked.
    systemPrompt: 'You are the helper inside a small utility somebody built. Answer what is asked, briefly and plainly. Do not mention being a utility, and do not ask a follow-up question.',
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
