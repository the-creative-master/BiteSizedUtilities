/**
 * Bring your own key: talk to a provider you already pay, from this kitchen.
 *
 * Everything else in Waffle AI runs a model on the device that asked. That is the
 * right default and it stays the default — no account, no key, no bill, and a
 * 350M model that answers on a tablet with no signal. But it is also a ceiling:
 * the biggest thing this kitchen can run is the biggest thing your device can
 * hold, and a CPU-only phone is not holding a 70B.
 *
 * So this is the other door. Paste a key for a provider you already have, and the
 * same chat, the same persona, the same CodeHub error helper and the same English
 * tools all ask that provider instead. It is deliberately *not* a separate mode
 * with its own UI: a BYOK answer is one more attempt at the front of the same
 * fallback chain, so when your key runs out, is rate-limited, or the host is down,
 * the browser engines still answer behind it. A key that stops working should cost
 * you an answer from a bigger model, not the feature.
 *
 * ---------------------------------------------------------------------------
 * What is preset, and what is not
 * ---------------------------------------------------------------------------
 *
 * The presets below carry a **base URL and a wire format and nothing else**. No
 * model names.
 *
 * That is a deliberate absence and it is worth explaining, because the obvious
 * design is a list of models per provider. 1.2.1 shipped CodeHub's error helper
 * pinned to a model whose weights had never been published, and the honest
 * machinery around it — refuse to substitute, report the source, retry the chain —
 * turned that into four releases of a feature that said nothing at all. The bug was
 * not the machinery. It was a name written down from memory and shipped as fact.
 *
 * Provider model lineups change monthly and I cannot check any of them from here,
 * so the list is fetched from the provider instead: `GET {base}/models`, which
 * every OpenAI-compatible host answers and Anthropic answers too. A model that
 * does not appear can still be typed in by hand. What ships is therefore only the
 * part that is stable enough to be worth hardcoding — where the endpoint is, and
 * which of two request shapes it speaks — and both of those are editable, because
 * a preset is a starting point and not a claim.
 *
 * ---------------------------------------------------------------------------
 * Where the key goes
 * ---------------------------------------------------------------------------
 *
 * Into `localStorage`, in this browser, in plain text. There is no server here to
 * hold it: this is a static site. That is a real limitation and it is stated in
 * the UI rather than buried in a comment, along with the two things that follow
 * from it — clearing site data removes the key, and anybody else using this
 * browser profile can read it.
 *
 * What is guaranteed instead is where it does *not* go. It is never uploaded to
 * this project, never written to the telemetry log, never put in an error message,
 * and there is no export: the chat and agent files you can download hold no keys,
 * because a JSON file on a disk is where a key goes to leak. `redactSecrets`
 * scrubs anything that reaches a screen or a log, and a test holds it to that.
 *
 * DOM-free, like `waffle-persona.js` and `waffle-agents.js` beside
 * it, so every rule here is run rather than read — and it borrows its one import from
 * that same module, because a provider that thinks in tags deserves the same read of them
 * as an engine that runs on this device, and not a second set of rules that can drift.
 */
import { splitReasoning } from './waffle-persona.js';

/** Where the config lives. Versioned in the key, not in the value. */
export const BYOK_LS_KEY = 'waffle-ai-byok-v1';

/**
 * The two request shapes this speaks.
 *
 * One is enough for almost everything — OpenAI's `/chat/completions` shape has
 * become the wire format the rest of the industry agreed on, which is why a
 * provider list this long needs only two entries. Anthropic is the exception worth
 * carrying: it is a major provider, its shape is different in three places at once
 * (a system field instead of a system message, `x-api-key` instead of a bearer
 * token, and a version header it will not answer without), and asking somebody to
 * find an OpenAI-compatible proxy for it is asking them to add a third party to a
 * conversation that already has two.
 */
export const BYOK_WIRE_OPENAI = 'openai';
export const BYOK_WIRE_ANTHROPIC = 'anthropic';

/**
 * The presets. A base URL, a wire format, and a homepage to check both against.
 *
 * `local` marks the ones on this device: they are the only hosts allowed to be
 * reached over plain http, because `http://localhost` is not a network and
 * `http://anything-else` is a key sent in the clear.
 */
export const BYOK_PROVIDERS = [
  {
    id: 'openai',
    label: 'OpenAI',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.openai.com/v1',
    home: 'https://platform.openai.com',
    note: 'The endpoint the rest of the industry copied, so this is the shape everything else here is checked against.'
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://openrouter.ai/api/v1',
    home: 'https://openrouter.ai',
    note: 'One key for a great many providers, and it lists every model it can reach — which makes it the best place to see what a BYOK picker can hold.'
  },
  {
    id: 'groq',
    label: 'Groq',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.groq.com/openai/v1',
    home: 'https://console.groq.com',
    note: 'Fast enough that a stream arrives quicker than you can read it, which is a different experience from this kitchen\'s own models.'
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    wire: BYOK_WIRE_ANTHROPIC,
    baseUrl: 'https://api.anthropic.com/v1',
    home: 'https://console.anthropic.com',
    note: 'The other wire format. Called straight from a browser it needs the direct-access header, which this sends.'
  },
  {
    id: 'google',
    label: 'Google Gemini',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    home: 'https://aistudio.google.com',
    note: 'Gemini has its own API shape and also an OpenAI-compatible one. This is the compatible one, so it needs no special case here.'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.deepseek.com/v1',
    home: 'https://platform.deepseek.com'
  },
  {
    id: 'mistral',
    label: 'Mistral',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.mistral.ai/v1',
    home: 'https://console.mistral.ai'
  },
  {
    id: 'together',
    label: 'Together AI',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.together.xyz/v1',
    home: 'https://api.together.xyz'
  },
  {
    id: 'fireworks',
    label: 'Fireworks',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    home: 'https://fireworks.ai'
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.cerebras.ai/v1',
    home: 'https://cloud.cerebras.ai'
  },
  {
    id: 'xai',
    label: 'xAI',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.x.ai/v1',
    home: 'https://console.x.ai'
  },
  // One provider, four rows, which is the only time this list does that. Z.ai
  // publishes four bases that are not aliases of each other: its own versioned API,
  // a separate one for keys bought as a coding plan, an OpenAI-compatible face, and
  // an Anthropic-compatible one. A picker that offered one of the four would send a
  // coding-plan key to an endpoint that refuses it, and that refusal reads as a bad
  // key rather than as a wrong row — which is the confusing kind of broken.
  //
  // None of the four was reachable from the sandbox this was written in, so each
  // wire below is inferred from the shape that provider publishes for that path
  // rather than observed answering one. Somebody with a key who meets a 404 should
  // try the row beside this one before concluding the key is wrong, and the
  // Anthropic-shaped one has a fallback of its own at the request, below.
  {
    id: 'zai',
    label: 'Z.ai',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.z.ai/api/paas/v4',
    home: 'https://z.ai',
    note: 'The provider\u2019s own API, where a GLM key is issued. The version is in the path rather than appended to it, so it is in the base.'
  },
  {
    id: 'zai-coding',
    label: 'Z.ai Coding Plan',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.z.ai/api/coding/paas/v4',
    home: 'https://z.ai',
    note: 'A different endpoint and not an alias of the one above: a key bought as a coding plan is refused by the general API.'
  },
  {
    id: 'zai-v1',
    label: 'Z.ai (OpenAI-compatible)',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.z.ai/api/v1',
    home: 'https://z.ai',
    note: 'The OpenAI-compatible face of the same provider, for a key that arrived with this base and no other.'
  },
  {
    id: 'zai-anthropic',
    label: 'Z.ai (Anthropic-compatible)',
    wire: BYOK_WIRE_ANTHROPIC,
    baseUrl: 'https://api.z.ai/api/anthropic',
    home: 'https://z.ai',
    note: 'The other wire format. Its base is published without the /v1 that the Anthropic SDK appends for itself, so a 404 on the plain messages path is answered by trying the versioned one.'
  },
  {
    id: 'pollinations',
    label: 'Pollinations AI',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://gen.pollinations.ai/v1',
    home: 'https://enter.pollinations.ai/keys',
    // Written from their own API documentation rather than from memory, because the
    // host moved: the text endpoint this kitchen would once have pointed at is not in
    // the current document at all, and a preset is the one place a stale URL is
    // guaranteed to be trusted.
    note: 'An MIT-licensed platform in front of a great many models, open-weight ones among them. Its ids carry the provider inside them, so what you pick is a pair rather than a name. It will list what your key can run, and it says plainly that a secret key belongs to the person using it and not to an app.'
  },
  // Sixteen more rows, added in 1.4.10. Every base below publishes an
  // OpenAI-shaped chat endpoint at the path given, so each one is a preset
  // and nothing more: a wire, a base, a homepage. A base that needs a
  // per-account segment in its path (a deployment name, an account id)
  // is deliberately not here — a locked preset with the wrong segment in
  // it would refuse every key, which is worse than asking for the address.
  {
    id: 'cohere',
    label: 'Cohere',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.cohere.com/compatibility/v1',
    home: 'https://dashboard.cohere.com',
    note: 'Cohere\u2019s OpenAI-compatible face lives under /compatibility/v1; the plain API speaks its own shape.'
  },
  {
    id: 'perplexity',
    label: 'Perplexity',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.perplexity.ai',
    home: 'https://www.perplexity.ai/settings/api',
    note: 'One base and no /v1: the chat endpoint sits at the root of the host.'
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    home: 'https://build.nvidia.com'
  },
  {
    id: 'sambanova',
    label: 'SambaNova',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.sambanova.ai/v1',
    home: 'https://cloud.sambanova.ai'
  },
  {
    id: 'chutes',
    label: 'Chutes',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://llm.chutes.ai/v1',
    home: 'https://chutes.ai'
  },
  {
    id: 'hyperbolic',
    label: 'Hyperbolic',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.hyperbolic.xyz/v1',
    home: 'https://app.hyperbolic.xyz'
  },
  {
    id: 'novita',
    label: 'Novita AI',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.novita.ai/openai/v1',
    home: 'https://novita.ai'
  },
  {
    id: 'nebius',
    label: 'Nebius AI Studio',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.studio.nebius.ai/v1',
    home: 'https://studio.nebius.ai'
  },
  {
    id: 'moonshot',
    label: 'Kimi (Moonshot)',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.moonshot.ai/v1',
    home: 'https://platform.moonshot.ai'
  },
  {
    id: 'minimax',
    label: 'MiniMax',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.minimax.io/v1',
    home: 'https://platform.minimax.io'
  },
  {
    id: 'siliconflow',
    label: 'SiliconFlow',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.siliconflow.com/v1',
    home: 'https://www.siliconflow.com'
  },
  {
    id: 'lambda',
    label: 'Lambda',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.lambda.ai/v1',
    home: 'https://lambda.ai'
  },
  {
    id: 'venice',
    label: 'Venice AI',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.venice.ai/api/v1',
    home: 'https://venice.ai'
  },
  {
    id: 'githubmodels',
    label: 'GitHub Models',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://models.github.ai/inference',
    home: 'https://github.com/marketplace/models',
    note: 'The key is a GitHub token with models access, not an API key bought anywhere.'
  },
  {
    id: 'huggingface',
    label: 'Hugging Face',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://router.huggingface.co/v1',
    home: 'https://huggingface.co/settings/tokens',
    note: 'The router speaks the OpenAI shape in front of many hosted models.'
  },
  {
    id: 'replicate',
    label: 'Replicate',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'https://api.replicate.com/v1',
    home: 'https://replicate.com/account/api-tokens',
    note: 'Its OpenAI-compatible face is young; model ids there are owner/name pairs.'
  },
  {
    id: 'ollama',
    label: 'Ollama on this device',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'http://localhost:11434/v1',
    home: 'https://ollama.com',
    local: true,
    note: 'For a model too big for the browser but not for the machine — a 70B on a desktop, answering a phone on the same desk.'
  },
  {
    id: 'lmstudio',
    label: 'LM Studio on this device',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'http://localhost:1234/v1',
    home: 'https://lmstudio.ai',
    local: true
  },
  {
    id: 'llamacpp',
    label: 'llama.cpp server on this device',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: 'http://localhost:8080/v1',
    home: 'https://github.com/ggml-org/llama.cpp',
    local: true,
    note: 'The same server this kitchen can already talk to when something is hosting it. Here you are the host.'
  },
  {
    id: 'custom',
    label: 'Any OpenAI-compatible endpoint',
    wire: BYOK_WIRE_OPENAI,
    baseUrl: '',
    home: '',
    custom: true,
    note: 'A proxy, a company gateway, a box under your desk. Anything that answers POST {base}/chat/completions.'
  }
];

/** A preset by id, or null. Never a guess: an unknown provider is nobody. */
export function byokProvider(id) {
  return BYOK_PROVIDERS.find(p => p.id === id) || null;
}

/**
 * Whether the endpoint may be typed in for this provider.
 *
 * Two rows say yes, and they are the two rows whose address is the
 * visitor's own business: "Any OpenAI-compatible endpoint", which has no
 * address of its own to lock to, and LM Studio on this device, whose
 * server may sit on any port the visitor chose when they installed it.
 * Every other row is a published address owned by the provider, and
 * letting it be edited would let a typo — or a pasted proxy — quietly
 * point a key somewhere the label does not name. The lock is enforced in
 * `sanitizeByokEntry`, where a saved entry is made, and not only in the
 * form that happens to render the field: the store is the place a rule
 * cannot be talked around.
 */
export function byokBaseUrlEditable(preset) {
  return Boolean(preset && (preset.custom || preset.id === 'lmstudio'));
}

/**
 * What a remote model is asked for, when nobody has asked for a number.
 *
 * A turn on this device asks for 520 tokens, or 320 when the context is tight,
 * because a 350M model on a CPU-only tablet has a device budget and a reader's
 * patience. A model on somebody else's hardware has neither constraint, and
 * telling a 70B to stop at 520 tokens because a 350M needed that is leaving the
 * answer short for no reason at all.
 *
 * This is a *default*, not a ceiling. Settings has a reply-token budget from 64 to
 * 1024, and a person who moved it moved it deliberately, so `defaultReplyTokens()`
 * is what reads it and this number is only the fallback handed to that call —
 * otherwise the control would quietly do nothing on exactly the path where a longer
 * answer is cheapest.
 */
// 1.4.8.5: the ceiling on a reply a visitor pays for themselves. It used to be 1400, which
// was not a judgement about their key or their provider — both of which will answer far
// longer — but about the free hosted path this constant is shared with. A long answer that
// stops inside an unclosed code fence is the failure that was reported, and the honest fix
// is a separate ceiling for each path rather than one number held to the cheapest of them.
export const BYOK_MAX_TOKENS = 8192;

/**
 * What a remote model is allowed to *read*, when the caller measured a device.
 *
 * The argument above applies to the way in and not only to the way out, and until
 * now it did not. CodeHub and the English writing helpers both ask this tablet how
 * much RAM it has, get back a character budget of 1,600 on a tight device, and cut
 * the paste down to that before handing it over — so a key answering got a
 * truncated question because a 350M model on somebody's phone could not have carried
 * the whole one. The clipping happened in the caller, which is why the reply-side
 * override in the chain never caught it.
 *
 * Derived rather than picked. The kitchen estimates 3.5 characters per token, which
 * is deliberately conservative, and the smallest context any provider behind these
 * presets plausibly serves is 8,000 tokens: 28,000 characters. Take off the reply and
 * room for a system prompt and the question's own framing, and 20,000 is the number
 * that cannot overflow the smallest window it will be sent to.
 *
 * That derivation is about the PROMPT and it still holds at 8,000, which is worth
 * saying out loud now that BYOK_MAX_TOKENS has gone to 8,192: a visitor who sets a
 * reply ceiling that a small-windowed model cannot take will get that model's own
 * error, surfaced in the bubble the way every other provider refusal is. The ceiling
 * is a ceiling and not a default — nothing on this path asks for 8,192 unless somebody
 * moves the control — and the free hosted route keeps its own, lower number server-side.
 */
export const BYOK_MAX_PROMPT_CHARS = 20000;

export const BYOK_MODEL_MAX = 120;
export const BYOK_KEY_MAX = 400;
/**
 * How many of a provider's listed models one key keeps.
 *
 * Forty was the picker-sized number, and it was wrong for the providers
 * whose whole point is a long list: an aggregator can serve hundreds of
 * models, and keeping the first forty of them — in whatever order the
 * provider happened to answer — meant the model somebody came for was
 * often the one the kitchen had thrown away. Five hundred keeps every
 * list a cloud provider realistically serves, costs a few kilobytes of
 * storage per key, and still bounds a misbehaving endpoint that answers
 * with a directory of ten thousand names.
 */
export const BYOK_MODELS_KEPT = 500;

/* ------------------------------------------------------------------ *
 * Validation
 * ------------------------------------------------------------------ */

/**
 * Whether a base URL may be used, and if not, the sentence that says why.
 *
 * https anywhere, and http only for a host on this device. The rule is about where
 * a key travels: `http://localhost` never leaves the machine, while
 * `http://anything-else` puts a bearer token on a network in the clear, and the
 * person who typed it will not be told that by anybody else.
 *
 * Returns `{ ok, url, reason }` rather than throwing, because every one of these
 * is something a form has to show next to the field it came from.
 */
export function checkBaseUrl(value, { allowLocalHttp = true } = {}) {
  const raw = String(value ?? '').trim();
  if (!raw) return { ok: false, url: '', reason: 'That endpoint is empty.' };
  let parsed;
  try { parsed = new URL(raw); } catch {
    return { ok: false, url: '', reason: 'That is not a URL. It needs to start with https:// (or http:// for a server on this device).' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1' || host.endsWith('.localhost');
  if (parsed.protocol !== 'https:' && !(allowLocalHttp && isLocal && parsed.protocol === 'http:')) {
    return {
      ok: false,
      url: '',
      reason: isLocal
        ? 'A server on this device can be reached over http://, but nothing else can: your key would cross a network in the clear.'
        : 'That endpoint is not https. Your key would be sent in the clear, so it is refused.'
    };
  }
  // A URL with a password in it is a key in a place nobody expects to find one,
  // and it would land in every log line that prints the host.
  if (parsed.username || parsed.password) {
    return { ok: false, url: '', reason: 'That URL has a username or password embedded in it. Put the key in the key field, where it is treated as one.' };
  }
  // Trailing slash stripped so `${base}/chat/completions` cannot produce `//chat`.
  const url = parsed.toString().replace(/\/+$/, '');
  return { ok: true, url, reason: '' };
}

/**
 * A key is kept if it looks like one and is not obviously something else.
 *
 * Deliberately loose about *shape*: every provider invents its own prefix and
 * length, and a validator that guessed at them would refuse real keys — which is
 * the same class of mistake as inventing a model name, only more annoying. What it
 * does refuse is the things that are never a key: a URL, a sentence with spaces in
 * it, a placeholder somebody left in the field, and anything long enough to be a
 * paste of the wrong clipboard.
 */
export function checkApiKey(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return { ok: false, key: '', reason: 'That key is empty.' };
  if (raw.length > BYOK_KEY_MAX) return { ok: false, key: '', reason: `That is ${raw.length} characters. A key is not that long — this looks like the wrong thing was pasted.` };
  if (/\s/.test(raw)) return { ok: false, key: '', reason: 'That has a space in it, so it is a sentence rather than a key.' };
  if (/^https?:\/\//i.test(raw)) return { ok: false, key: '', reason: 'That is a URL. It goes in the endpoint field; the key goes here.' };
  if (/^(your[-_ ]?|paste[-_ ]?|xxx+|sk-xxx+|<.*>|\.\.\.)/i.test(raw)) {
    return { ok: false, key: '', reason: 'That still looks like the placeholder. Paste the real key from your provider.' };
  }
  if (raw.length < 8) return { ok: false, key: '', reason: 'That is too short to be a key.' };
  return { ok: true, key: raw, reason: '' };
}

/**
 * Everything but the ends of a key, for the one place a key is shown: the row that
 * says which provider is connected.
 *
 * Four characters at each end is enough to recognise a key you have in two places
 * and not enough to reconstruct one. A screenshot of this screen, a shared
 * browser, and a screen-reader user reading the row aloud are all reasons the
 * middle does not exist.
 */
export function maskApiKey(key) {
  const raw = String(key ?? '');
  if (!raw) return '';
  if (raw.length <= 8) return '•'.repeat(raw.length);
  return `${raw.slice(0, 4)}${'•'.repeat(Math.min(12, raw.length - 8))}${raw.slice(-4)}`;
}

/**
 * The shapes a secret arrives in, so that none of them reach a screen or a log.
 *
 * Applied to error text rather than to the fields we control, because the field we
 * do not control is the interesting one: a provider that echoes the Authorization
 * header back in a 401 body is not hypothetical, and this kitchen prints provider
 * error messages verbatim, on purpose, because "it said 401" is more useful than
 * "it failed".
 */
const SECRET_PATTERNS = [
  /(bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi,
  /(x-api-key["']?\s*[:=]\s*["']?)[A-Za-z0-9._~+/=-]{8,}/gi,
  /(api[-_]?key["']?\s*[:=]\s*["']?)[A-Za-z0-9._~+/=-]{8,}/gi,
  /\bsk-[A-Za-z0-9._~+/=-]{16,}\b/g,
  /\bsk-or-v1-[A-Za-z0-9._~+/=-]{16,}\b/g,
  /\bgsk_[A-Za-z0-9]{16,}\b/g
];

/** Take anything that looks like a key out of a string that is about to be shown. */
export function redactSecrets(text, knownKeys = []) {
  let out = String(text ?? '');
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (...args) => {
      // Only a string here is a captured prefix. A pattern with no group hands
      // this callback the match offset instead, and an offset is truthy.
      const head = typeof args[1] === 'string' ? args[1] : '';
      return head ? `${head}[redacted]` : '[redacted key]';
    });
  }
  // And the keys we actually hold, whatever shape they are. A provider prefix this
  // list has never seen is still a key, and this is the branch that catches it.
  for (const key of knownKeys) {
    const raw = String(key || '');
    if (raw.length >= 8) out = out.split(raw).join('[redacted key]');
  }
  return out;
}

/**
 * What a model is called once it is on the menu.
 *
 * Namespaced, so a BYOK model can never collide with a browser one and so the two
 * can be told apart from the id alone — which matters because the browser half of
 * this kitchen decides what to do from an id in about six places.
 */
export function byokModelId(providerId, model) {
  return `byok:${providerId}:${String(model ?? '').trim()}`;
}

export function isByokModelId(id) {
  return typeof id === 'string' && id.startsWith('byok:');
}

/**
 * Reads a model id back apart.
 *
 * Split three ways on purpose rather than on the first two colons: a model name can
 * contain a colon (`provider:model` is a tag convention on the local servers), so
 * everything after the second colon is the model, intact.
 */
export function parseByokModelId(id) {
  if (!isByokModelId(id)) return null;
  const rest = id.slice('byok:'.length);
  const cut = rest.indexOf(':');
  if (cut < 1) return null;
  const providerId = rest.slice(0, cut);
  const model = rest.slice(cut + 1);
  if (!model) return null;
  return { providerId, model, id };
}

/* ------------------------------------------------------------------ *
 * The stored config
 * ------------------------------------------------------------------ */

function trimModelList(list) {
  const seen = new Set();
  const out = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const id = String(entry ?? '').trim().slice(0, BYOK_MODEL_MAX);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= BYOK_MODELS_KEPT) break;
  }
  return out;
}

/**
 * One provider's saved config, from whatever was handed in.
 *
 * The key is validated rather than trusted and is stored only when it passes, so a
 * half-filled form cannot leave a provider that looks connected and is not. Note
 * what is *not* here: no model names, because those belong to the provider.
 */
export function sanitizeByokEntry(input, { now = Date.now() } = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const preset = byokProvider(String(src.providerId ?? ''));
  // A locked preset's address is the preset's, whatever was handed in:
  // an entry saved before the lock existed, carrying a hand-edited base
  // for a named provider, is brought back to the published address here
  // rather than trusted because it is already in storage.
  const urlCheck = checkBaseUrl(byokBaseUrlEditable(preset)
    ? (src.baseUrl ?? preset?.baseUrl ?? '')
    : (preset?.baseUrl ?? ''));
  const keyCheck = checkApiKey(src.apiKey);
  return {
    // An unknown provider id is refused rather than kept: it would render as a row
    // with no label, no homepage and no wire format, which is a provider that
    // cannot be used and cannot be explained.
    providerId: preset ? preset.id : '',
    baseUrl: urlCheck.ok ? urlCheck.url : '',
    apiKey: keyCheck.ok ? keyCheck.key : '',
    /** A label of your own, for two keys to the same provider. Never required. */
    nickname: String(src.nickname ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 40),
    /** The models this provider listed, cached so the picker is not empty offline. */
    models: trimModelList(src.models),
    modelsFetchedAt: Number(src.modelsFetchedAt) || 0,
    enabled: src.enabled !== false && Boolean(preset) && urlCheck.ok && keyCheck.ok,
    updatedAt: Number(src.updatedAt) || now
  };
}

/** True when an entry can actually be used: a provider, an endpoint and a key. */
export function entryIsUsable(entry) {
  return Boolean(entry && entry.providerId && entry.baseUrl && entry.apiKey && entry.enabled !== false);
}

/**
 * The empty config.
 *
 * `lastSelected` is the model that answered last, kept after the kitchen has been
 * handed back to its own. It exists for one reason: switching is supposed to be a
 * switch. Without it, turning a key off is easy — one button — and turning it back on
 * means finding the model again in a list the provider served, or retyping a name
 * somebody had already typed once. A two-way switch with a one-way second half is not
 * a switch, and the alternative people reach for is deleting the key, which loses the
 * secret as well as the choice.
 *
 * It is a model id and never a key: the entries hold the keys, and this holds a
 * pointer into them, so removing a provider removes what pointed at it.
 */
export function emptyByokConfig() {
  return { version: 1, entries: [], selectedModel: '', lastSelected: '' };
}

/**
 * The whole config, from whatever localStorage is holding.
 *
 * Tolerant on read and strict on write, because the read has to survive a file
 * somebody hand-edited, an older version, and a browser that hands back junk — and
 * a config that fails to parse must produce "no keys" rather than a crash in the
 * settings panel, which is the one place you would go to fix it.
 */
export function parseByokConfig(text) {
  const blank = emptyByokConfig();
  if (typeof text !== 'string' || !text.trim()) return blank;
  let doc;
  try { doc = JSON.parse(text); } catch { return blank; }
  if (!doc || typeof doc !== 'object') return blank;
  const entries = (Array.isArray(doc.entries) ? doc.entries : [])
    .map(e => sanitizeByokEntry(e))
    .filter(e => e.providerId)
    // Two rows for one provider is a configuration that cannot be selected
    // between, so the newest one wins and the other is dropped on read.
    .filter((e, i, all) => all.findIndex(x => x.providerId === e.providerId) === i)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const selected = typeof doc.selectedModel === 'string' ? doc.selectedModel.trim() : '';
  const last = typeof doc.lastSelected === 'string' ? doc.lastSelected.trim() : '';
  // Carried through the parser rather than added at the call sites, because `saveByok`
  // re-parses what it is given: a field the parser drops is a field no write can keep,
  // and it disappears silently at the moment it is saved.
  return {
    version: 1,
    entries,
    selectedModel: isByokModelId(selected) ? selected : '',
    lastSelected: isByokModelId(last) ? last : ''
  };
}

export function loadByok(storage = globalThis.localStorage) {
  try { return parseByokConfig(storage?.getItem?.(BYOK_LS_KEY)); } catch { return emptyByokConfig(); }
}

/**
 * Writes the config. Returns what was written, or null if the browser refused.
 *
 * A refusal is reported rather than swallowed, because the alternative is a form
 * that says "saved" over a key that is not there — which is the same failure this
 * release is apologising for elsewhere, in a different colour.
 */
export function saveByok(config, storage = globalThis.localStorage) {
  const clean = parseByokConfig(JSON.stringify(config ?? emptyByokConfig()));
  const text = JSON.stringify(clean);
  try {
    if (typeof storage?.setItem !== 'function') return null;
    storage.setItem(BYOK_LS_KEY, text);
    // Read it back. A private window, a full quota, or a shim that swallows writes
    // all accept the call and keep nothing, and the alternative to checking is a
    // form that says "saved" over a key that is not there — the same failure this
    // release apologises for elsewhere, wearing a different face.
    return storage.getItem?.(BYOK_LS_KEY) === text ? clean : null;
  } catch {
    return null;
  }
}

/** Puts one entry into a config, replacing any older one for the same provider. */
export function withEntry(config, entry) {
  const clean = sanitizeByokEntry(entry);
  if (!clean.providerId) return config;
  const entries = (config?.entries || []).filter(e => e.providerId !== clean.providerId);
  entries.unshift(clean);
  return { ...(config || emptyByokConfig()), version: 1, entries };
}

/** Takes a provider out, and un-selects its model if that was the one in use. */
export function withoutEntry(config, providerId) {
  const entries = (config?.entries || []).filter(e => e.providerId !== providerId);
  const selected = parseByokModelId(config?.selectedModel);
  const last = parseByokModelId(config?.lastSelected);
  // Both pointers, not just the live one. A key that has been deleted is a key that
  // cannot be switched back to, and a "answer with it again" button pointing at a
  // provider with no entry would refuse on the press — a control that only ever
  // produces an error is worse than no control.
  const gone = id => id && id.providerId === providerId;
  return {
    ...(config || emptyByokConfig()),
    version: 1,
    entries,
    selectedModel: gone(selected) ? '' : (config?.selectedModel || ''),
    lastSelected: gone(last) ? '' : (config?.lastSelected || '')
  };
}

/** All the keys currently held, for `redactSecrets`. Never for anything else. */
export function heldKeys(config) {
  return (config?.entries || []).map(e => e.apiKey).filter(Boolean);
}

/**
 * The entry a model id points at, and the model name inside it.
 *
 * The one place selection is resolved, so "which key am I about to use" has one
 * answer rather than one per call site.
 */
export function resolveByokSelection(config, modelId = config?.selectedModel) {
  const parsed = parseByokModelId(modelId);
  if (!parsed) return null;
  const entry = (config?.entries || []).find(e => e.providerId === parsed.providerId);
  if (!entryIsUsable(entry)) return null;
  const preset = byokProvider(entry.providerId);
  if (!preset) return null;
  return {
    provider: preset,
    entry,
    model: parsed.model,
    id: parsed.id,
    label: `${entry.nickname || preset.label} · ${parsed.model}`
  };
}

/* ------------------------------------------------------------------ *
 * The wire
 * ------------------------------------------------------------------ */

/**
 * Reads a `text/event-stream` body and hands back each `data:` payload.
 *
 * Shared by both wire formats, because the framing is identical and only the JSON
 * inside it differs. The details that are easy to get wrong and are handled here:
 * events split across chunk boundaries, a `\r\n` line ending, several `data:`
 * lines belonging to one event, and comment lines that start with `:` — which is
 * how a provider keeps a connection warm, and which a naive reader parses as JSON
 * and then fails on.
 */
export async function* readSseData(body, signal) {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      // Split on a blank line, which is the event boundary, and keep the tail:
      // it is the beginning of an event that has not finished arriving.
      let cut;
      while ((cut = buffer.search(/\r?\n\r?\n/)) >= 0) {
        const rawEvent = buffer.slice(0, cut);
        buffer = buffer.slice(cut).replace(/^\r?\n\r?\n/, '');
        const data = rawEvent
          .split(/\r?\n/)
          .filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (data) yield data;
      }
    }
    const tail = buffer.split(/\r?\n/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (tail) yield tail;
  } finally {
    try { reader.releaseLock(); } catch { /* already released */ }
  }
}

/** The `[DONE]` sentinel, and any payload that is not JSON. */
function parseChunk(data) {
  const text = String(data ?? '').trim();
  if (!text || text === '[DONE]') return null;
  try { return JSON.parse(text); } catch { return null; }
}

/**
 * A provider's own words about why it said no, read out of the response rather
 * than thrown away.
 *
 * Both shapes nest the message and both are tried, because the useful half of a
 * 401 is the sentence that says whether the key is wrong, expired, or unpaid — and
 * a bare "401" makes somebody check all three.
 */
export function describeHttpError(status, body) {
  const text = String(body ?? '').slice(0, 600);
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* not JSON; the raw text is the message */ }
  const message = parsed?.error?.message || parsed?.error || parsed?.message || '';
  const detail = String(message || text).trim();
  const headline = status === 401
    ? 'That key was refused (401).'
    : status === 403
      ? 'That key is not allowed to do this (403).'
      : status === 404
        ? 'Nothing answers at that endpoint (404). Check the base URL — most providers want the path to end in /v1.'
        : status === 429
          ? 'That provider is rate-limiting this key (429).'
          : `The provider answered ${status}.`;
  // Redacted here rather than at the call site: this is the function that turns a
  // provider's body into something a person reads, and a body is exactly where an
  // echoed Authorization header would turn up.
  const said = redactSecrets(detail).slice(0, 300);
  return said ? `${headline} It said: ${said}` : headline;
}

/**
 * Asks a provider which models it serves.
 *
 * This is the reason no model name is hardcoded anywhere in this file. Both wire
 * formats answer `GET {base}/models` with `{ data: [{ id }] }`, and a provider that
 * does not is handled by typing the model in by hand.
 */
export async function listByokModels({ baseUrl, apiKey, wire = BYOK_WIRE_OPENAI, signal, fetchImpl = fetch } = {}) {
  const url = checkBaseUrl(baseUrl);
  if (!url.ok) throw new Error(url.reason);
  const key = checkApiKey(apiKey);
  if (!key.ok) throw new Error(key.reason);
  const headers = wire === BYOK_WIRE_ANTHROPIC
    ? { 'x-api-key': key.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
    : { Authorization: `Bearer ${key.key}` };
  const res = await fetchImpl(`${url.url}/models`, { headers, signal });
  if (!res?.ok) throw new Error(describeHttpError(res?.status ?? 0, await res?.text?.().catch(() => '')));
  const doc = await res.json().catch(() => null);
  const rows = Array.isArray(doc?.data) ? doc.data : Array.isArray(doc?.models) ? doc.models : [];
  const ids = trimModelList(rows.map(r => (typeof r === 'string' ? r : r?.id)).filter(Boolean));
  if (!ids.length) throw new Error('That provider answered, but listed no models. Type the model name in by hand.');
  return ids;
}

/**
 * Streams one answer from a provider.
 *
 * Calls `onToken(chunk, everythingSoFar)` as text arrives and returns the whole
 * thing, which is the contract every other engine in this kitchen already keeps —
 * so a BYOK answer goes through the same markdown rendering, the same scaffolding
 * cleanup, the same watchdog and the same failure reporting as a local one, and
 * nothing downstream has to know which it got.
 */
/* ------------------------------------------------------------------ *
 * Photos on the wire
 * ------------------------------------------------------------------ */

/**
 * Splits a `data:` URL into the two halves the Anthropic wire asks for.
 *
 * The OpenAI wire takes a data URL whole inside one `image_url` field, which is why
 * only one side of the fork needs this. Anything that is not a data URL carrying an
 * image comes back as null: a `blob:` URL cannot be encoded from here without reading
 * it back through a fetch, and a provider handed one answers with a 400 that reads as
 * a mystery about a picture the visitor can still see on their own screen.
 */
export function imageDataUrlParts(url) {
  const text = String(url ?? '').trim();
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(text);
  if (!m) return null;
  return { mediaType: m[1].toLowerCase(), data: m[2] };
}

/**
 * The photos a turn is carrying, as the content blocks the named wire format wants.
 *
 * Exported and pure for the reason `visionRoutes` is: the body is assembled inside an
 * async function that is awkward to reach from a test, and the part that gets wire
 * formats wrong is this mapping rather than the fetching around it.
 *
 * The rule this implements is the one the kitchen used to refuse, and the refusal was
 * the bug. A provider of your own is asked about the photo whether or not anybody here
 * knows if its model can see, because the alternative was a 1.5 GB download on this
 * device on every single image turn, for everybody, forever, including the visitors
 * whose key points at a model that sees perfectly well. A provider that cannot see
 * says so in its own error, and `classifyByokFailure` turns that into a door to a bug
 * report — which is a worse answer than the picture being described and a far better
 * one than the kitchen deciding on your behalf that your own key was not allowed to
 * try.
 *
 * `skipped` counts photos that could not be encoded for this wire at all, so the
 * caller can say so rather than quietly sending fewer pictures than were attached.
 */
export function byokImageParts(imageUrls, wire = BYOK_WIRE_OPENAI) {
  const urls = (Array.isArray(imageUrls) ? imageUrls : [])
    .filter(u => typeof u === 'string' && u.trim());
  const parts = [];
  let skipped = 0;
  for (const raw of urls) {
    const u = raw.trim();
    if (wire === BYOK_WIRE_ANTHROPIC) {
      const p = imageDataUrlParts(u);
      if (!p) { skipped += 1; continue; }
      parts.push({ type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } });
    } else {
      if (!/^(data:image\/|https?:\/\/)/i.test(u)) { skipped += 1; continue; }
      parts.push({ type: 'image_url', image_url: { url: u } });
    }
  }
  return { parts, skipped, sent: parts.length };
}

/**
 * Puts the photo blocks on the last thing the visitor said, leaving every earlier turn
 * exactly as it was.
 *
 * Only the newest user turn carries them. A thread that has already been through one
 * image turn would otherwise re-send every photo in the history on every reply, and a
 * provider bills and rejects on the size of the body it is handed.
 */
function attachPhotos(turns, parts) {
  if (!parts?.length) return turns;
  const at = turns.map(t => t.role).lastIndexOf('user');
  if (at < 0) return turns;
  const next = turns.slice();
  next[at] = { ...next[at], content: [{ type: 'text', text: next[at].content }, ...parts] };
  return next;
}

export async function streamByokChat({
  baseUrl, apiKey, model, wire = BYOK_WIRE_OPENAI,
  messages = [], systemPrompt, maxTokens = 800, temperature = 0.7,
  imageUrls = [], signal, onStatus, onToken, onReasoning, fetchImpl = fetch
} = {}) {
  const url = checkBaseUrl(baseUrl);
  if (!url.ok) throw new Error(url.reason);
  const key = checkApiKey(apiKey);
  if (!key.ok) throw new Error(key.reason);
  const modelId = String(model ?? '').trim().slice(0, BYOK_MODEL_MAX);
  if (!modelId) throw new Error('No model was named. Pick one from the list, or type the name in.');

  const turns = (Array.isArray(messages) ? messages : [])
    .filter(m => m && typeof m.content === 'string' && m.content.trim())
    .map(m => ({ role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user', content: m.content }));
  if (!turns.length) throw new Error('There was nothing to send.');

  const isAnthropic = wire === BYOK_WIRE_ANTHROPIC;
  // Built before either body, because the two wire formats want the same photos in
  // two different shapes and neither one wants them twice.
  const photos = byokImageParts(imageUrls, wire);
  let endpoint;
  let headers;
  let body;
  if (isAnthropic) {
    // Anthropic takes the system prompt as its own field, not as a message, and
    // refuses a request whose first turn is not from the user.
    endpoint = `${url.url}/messages`;
    headers = {
      'content-type': 'application/json',
      'x-api-key': key.key,
      'anthropic-version': '2023-06-01',
      // Required for a browser to call Anthropic directly at all. The header says
      // as much in its own name, and the alternative is asking somebody to put a
      // proxy between this page and their own key.
      'anthropic-dangerous-direct-browser-access': 'true'
    };
    const systemTurns = turns.filter(t => t.role === 'system').map(t => t.content);
    const system = [systemPrompt, ...systemTurns].filter(s => typeof s === 'string' && s.trim()).join('\n\n');
    body = {
      model: modelId,
      max_tokens: Math.max(1, Math.min(8192, Math.round(maxTokens) || 800)),
      temperature: Number.isFinite(temperature) ? temperature : 0.7,
      stream: true,
      ...(system ? { system } : {}),
      messages: attachPhotos(
        turns.filter(t => t.role !== 'system').map(t => ({ role: t.role === 'assistant' ? 'assistant' : 'user', content: t.content })),
        photos.parts
      )
    };
  } else {
    endpoint = `${url.url}/chat/completions`;
    headers = { 'content-type': 'application/json', Authorization: `Bearer ${key.key}` };
    body = {
      model: modelId,
      stream: true,
      max_tokens: Math.max(1, Math.min(32768, Math.round(maxTokens) || 800)),
      temperature: Number.isFinite(temperature) ? temperature : 0.7,
      messages: [
        ...(typeof systemPrompt === 'string' && systemPrompt.trim() ? [{ role: 'system', content: systemPrompt }] : []),
        ...attachPhotos(turns, photos.parts)
      ]
    };
  }

  onStatus?.({
    state: 'loading',
    detail: photos.sent
      ? `Asking ${modelId} with ${photos.sent} photo${photos.sent === 1 ? '' : 's'}…${photos.skipped ? ` (${photos.skipped} could not be encoded for this provider and was left out)` : ''}`
      : `Asking ${modelId}…`
  });
  let res = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal
  });
  // An Anthropic-compatible relay publishes its base either with or without the
  // `/v1` that the Anthropic SDK appends for itself, and the two conventions are not
  // distinguishable from the URL alone. A 404 on `{base}/messages` from a base with
  // no version segment in it is that disagreement and very little else: a wrong key
  // is a 401, and a model the provider has never heard of is a 404 from a base that
  // does carry its version. So the retry is gated on the base having no `/vN` to
  // begin with, on the wire being the Anthropic one, and on the retry actually
  // answering — a second failure leaves the first response in place, so the error
  // a person reads names the endpoint they configured rather than one they did not.
  if (res?.status === 404 && isAnthropic && !/\/v\d+$/.test(url.url)) {
    const versioned = `${url.url}/v1/messages`;
    onStatus?.({ state: 'loading', detail: 'The plain messages path is not there; trying the versioned one…' });
    const again = await fetchImpl(versioned, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal
    });
    if (again?.ok) {
      endpoint = versioned;
      res = again;
    }
  }
  if (!res?.ok) {
    const said = await res?.text?.().catch(() => '');
    throw new Error(redactSecrets(describeHttpError(res?.status ?? 0, said), [key.key]));
  }
  if (!res.body) {
    // No stream to read. Some proxies buffer the whole answer and hand it back with
    // no body, which is still an answer, so it is read rather than reported broken.
    const doc = await res.json().catch(() => null);
    const blocks = Array.isArray(doc?.content) ? doc.content : [];
    const whole = isAnthropic
      ? blocks.map(c => c?.text || '').join('')
      : doc?.choices?.[0]?.message?.content || '';
    // A buffered answer carries the thinking in the same place the streamed one does:
    // Anthropic as a block of its own type, an OpenAI-shaped relay as a sibling of
    // `content`. Read here too, or a provider that thinks and buffers hands back an
    // answer with the reasoning dropped on the floor and nobody told.
    let thought = isAnthropic
      ? blocks.filter(c => c?.type === 'thinking').map(c => String(c?.thinking || '')).join('\n\n')
      : String(doc?.choices?.[0]?.message?.reasoning_content
        || doc?.choices?.[0]?.message?.reasoning || '');
    // Buffered answers get the same look for tags as streamed ones: a gateway that does not
    // stream still thinks in the one content field, and the whole answer is in hand here,
    // so a trailing tag fragment is nothing to hold back.
    if (whole && whole.includes('<think>')) {
      const parts = splitReasoning(whole);
      if (parts.thought) thought = thought ? thought + '\n\n' + parts.thought : parts.thought;
      whole = parts.said;
    }
    if (thought.trim()) onReasoning?.(thought.trim(), { open: false });
    if (!whole) {
      throw new Error(thought.trim()
        ? `The provider thought for ${thought.trim().length} characters and no text came with it.`
        : 'The provider answered with nothing readable in it.');
    }
    onToken?.(whole, whole);
    return whole;
  }

  let full = '';
  // Everything the provider put on the wire, tags and all. `full` is the same text with the
  // thinking taken off, and it has to be rebuilt from this accumulator on every piece
  // rather than grown from what was last shown: holding a half-arrived tag off the screen
  // works only if the raw text is still there to find it in next time.
  let raw = '';
  let sawAny = false;
  // The provider's own reasoning, in the field its wire format puts it in. This is the
  // one door where nothing is appended to the prompt and nothing is suppressed: it is
  // somebody else's key and somebody else's model, and whether that model thinks is not
  // a choice this kitchen gets to make. What it does get to do is show the thinking
  // instead of counting it and throwing it away — a reasoning model behind a key of your
  // own is the slowest wait in the building, and it is the one that used to look most
  // like a hang.
  let thought = '';
  for await (const data of readSseData(res.body, signal)) {
    const chunk = parseChunk(data);
    if (!chunk) continue;
    sawAny = true;
    // A provider can decline mid-stream — a content filter, a budget, a context
    // window — and it says so in a field of its own. Surfacing that beats an
    // answer that quietly stops halfway through a sentence.
    const refusal = isAnthropic
      ? null
      : chunk.choices?.[0]?.delta?.refusal || chunk.choices?.[0]?.message?.refusal;
    if (refusal) throw new Error(redactSecrets(`The provider declined to answer: ${refusal}`, [key.key]));
    const thoughtPiece = isAnthropic
      ? (chunk.type === 'content_block_delta' && chunk.delta?.type === 'thinking_delta'
        ? chunk.delta?.thinking || '' : '')
      : chunk.choices?.[0]?.delta?.reasoning_content ?? chunk.choices?.[0]?.message?.reasoning_content ?? '';
    if (thoughtPiece) {
      thought += String(thoughtPiece);
      onReasoning?.(thought, { open: true });
    } else if (!isAnthropic) {
      // Some relays spell the reasoning field `reasoning` rather than
      // `reasoning_content`, and a field nobody reads is a provider that thinks for a
      // minute and appears to hang for one.
      const alt = chunk.choices?.[0]?.delta?.reasoning ?? '';
      if (alt) {
        thought += String(alt);
        onReasoning?.(thought, { open: true });
      }
    }
    let piece = isAnthropic
      ? (chunk.type === 'content_block_delta' ? chunk.delta?.text || '' : '')
      : chunk.choices?.[0]?.delta?.content ?? chunk.choices?.[0]?.message?.content ?? '';
    if (piece) {
      // A relay that puts the reasoning in a field of its own has already been read above.
      // This is the other spelling, which is what a self-hosted gateway running a Qwen or
      // a DeepSeek thinks in: tags, inline, in the one content field, because
      // node-llama.cpp and llama.cpp's server decode text and hand the whole of it over.
      // Nothing is appended to a prompt behind a key of somebody else's, so nothing here
      // can stop it — the only choice left is to show it or to paint raw markup on screen.
      raw += String(piece);
      const parts = splitReasoning(raw);
      if (parts.thought) onReasoning?.(parts.thought, { open: parts.open });
      // Rebuilt whole, never appended to, so a tag the decoder split in two is on the
      // screen for no token at all: the held-back characters come back as soon as the
      // rest of the tag does, and if they never were a tag they reappear as text.
      full = parts.said;
      onToken?.(piece, full);
    }
    if (isAnthropic && chunk.type === 'error') {
      throw new Error(redactSecrets(`The provider stopped mid-answer: ${chunk.error?.message || 'unknown reason'}`, [key.key]));
    }
  }
  if (!full) {
    throw new Error(sawAny
      ? (thought.trim()
        ? `The provider streamed ${thought.trim().length} characters of reasoning and no text came with it — the thinking is on screen, and the reply budget may have run out inside it.`
        : 'The provider streamed something, but no text came with it, and nothing in it was recognisable as reasoning either.')
      : 'The provider closed the stream without sending anything.');
  }
  return full;
}

/**
 * Turns one provider error into the reason a person can act on.
 *
 * The fallback chain already classifies its own failures, and this is the one class
 * it cannot see: a key that is wrong, out of credit, or pointed at the wrong host.
 * Each of those is a different thing to do next, and "Failed to fetch" is all three
 * of them at once.
 */
export function classifyByokFailure(message) {
  const text = String(message ?? '');
  if (/\(401\)|invalid.{0,20}(api )?key|incorrect api key|unauthoriz/i.test(text)) {
    return { kind: 'auth', hint: 'Check the key against your provider\'s dashboard. A key that was rotated still looks like a key.' };
  }
  if (/\(403\)|not allowed|permission|region/i.test(text)) {
    return { kind: 'forbidden', hint: 'That key is not permitted to call this endpoint — a spend limit, a region block, or a model your account cannot reach.' };
  }
  if (/\(404\)|not found|no such model|does not exist/i.test(text)) {
    return { kind: 'missing', hint: 'Either the base URL is wrong — most providers want it to end in /v1 — or that model name is not one this provider serves. Re-fetch the list.' };
  }
  if (/\b429\b|rate.?limit|quota|insufficient.{0,20}(credit|balance)|billing/i.test(text)) {
    return { kind: 'quota', hint: 'That provider is rate-limiting or out of credit on this key. The browser models below will still answer.' };
  }
  if (/failed to fetch|networkerror|load failed|err_name_not_resolved|offline/i.test(text)) {
    return { kind: 'network', hint: 'The provider could not be reached at all. A local server needs to be running; a remote one needs this device to be online, and the host has to allow a browser to call it.' };
  }
  if (/declined|content.{0,12}(filter|policy)/i.test(text)) {
    return { kind: 'refused', hint: 'The provider declined the request under its own content policy. Nothing here can override that.' };
  }
  // Reached only when none of the classes above matched, so this is a residual and not
  // a first guess: a provider that rejects a picture says "image" and says "not
  // supported" in the same sentence, and it says it in forty different phrasings across
  // twenty providers. That is exactly the case the kitchen now sends anyway, because
  // the alternative was never asking, so the answer to it is a door to a bug report
  // rather than a hint that pretends to know which model was too small to see.
  if (/\b(images?|vision|multimodal|base64|media_type|picture|photo)\b/i.test(text)
    && /(not support|unsupported|does ?n'?t support|cannot|can'?t|unable|invalid|reject|refus|unexpected|error)/i.test(text)) {
    return { kind: 'no-vision', hint: 'That model may not take pictures on this provider. The photo was sent anyway rather than assumed — worth a bug report so the kitchen can learn which keys see and which do not.' };
  }
  return { kind: 'unknown', hint: 'The provider did not say why. Its own message is above.' };
}
