import { isBackupBuild } from './build-mode.js';
import { splitReasoning, stripModelScaffolding } from './waffle-persona.js';
import { disposeWebgllm, streamWebgllmChat, webgllmCanRun, webgllmRungAllowed, webgllmShipped } from './waffle-webgllm.js';
import {
  telNow, elapsedMs, telLog, logAiTurn, logAiDeviceFacts, resetAiTurnLedger, aiTurnLedger
} from './waffle-telemetry.js';

// GGUF size in **MiB** (bytes / 1024^2), which is the unit `fmtMB()` prints and
// therefore the unit a visitor is actually shown. Used only to warn / budget
// *before* a download starts — the real byte size always comes from the
// HuggingFace tree API when it is reachable.
//
// It was not always MiB, and that stopped being harmless. Hugging Face's own
// pages print decimal MB, so a size copied off a rendered page lands in this
// field about 4.9% high, and the fit check then weighs a decimal number against
// a MiB budget. Entries now carry `sizeSource` saying where the number came
// from, because a size nobody re-measured should not look like one that was:
//   'measured' — read off the repository's tree API in bytes, then converted;
//   'table'    — carried over from before that check existed, never re-measured.
//
// `evidence` is the same discipline applied to whether a model works at all:
//   'device' — somebody ran it on real hardware and said so;
//   'repo'   — the source was read and exists; the model was never loaded here;
//   absent   — neither. No badge may call a model reliable or recommended on
//              evidence weaker than 'device', and a test now says so.
export const TEXT_MODELS = [
  {
    id: 'qwen2.5-1.5b',
    label: 'Qwen 2.5 1.5B',
    badge: 'Balanced · Q3_K_M / q4',
    kind: 'server',
    hfId: 'onnx-community/Qwen2.5-1.5B-Instruct',
    hfIdAlts: ['onnx-community/Qwen2.5-1.5B-Instruct-ONNX'],
    dtype: 'q4',
    hfGgufRepo: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF',
    // Was Q3_K_L, which this repository does not publish: its tree has q2_k,
    // q3_k_m, q4_0, q4_k_m, q5_0, q5_k_m, q6_k, q8_0 and fp16, and no q3_k_l.
    // Asking for a quant that cannot exist is not harmless — every load pays a
    // pass through the resolver's fallback, and the quant reported back is never
    // the one the entry asked for.
    hfGgufQuant: 'Q3_K_M',
    ggufQuants: ['Q3_K_M', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'qwen2.5-1.5b.gguf',
    evidence: 'repo',
    // Measured from the repository tree: qwen2.5-1.5b-instruct-q3_k_m.gguf is
    // 924,455,968 bytes = 881.6 MiB, which is the 882 already here. So this entry
    // was in MiB all along, and it is the one the others were checked against.
    sizeSource: 'measured',
    ggufMB: 882,
    desc: 'Qwen 2.5 1.5B via local llama.cpp when cached, or Q3_K_M / q4 in browser (~882 MB)'
  },
  {
    id: 'qwen2.5-coder-1.5b',
    label: 'Qwen 2.5 Coder 1.5B',
    badge: 'Off the menu · code model · job moved in 1.4.9 · Q3_K_L / q4',
    kind: 'server',
    hfId: 'onnx-community/Qwen2.5-Coder-1.5B-Instruct',
    hfIdAlts: ['onnx-community/Qwen2.5-Coder-1.5B-Instruct-ONNX'],
    dtype: 'q4',
    hfGgufRepo: 'Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF',
    hfGgufQuant: 'Q3_K_L',
    ggufFile: 'qwen2.5-coder-1.5b.gguf',
    ggufMB: 700,
    // What CodeHub's error helper asks for on a device with room for it, since
    // 1.3.10: the only dedicated code model in the kitchen, which is the job a
    // helper explaining somebody's stack trace needs. Granite can read code as well,
    // but it is a hybrid with other jobs, and it had this one.
    //
    // On no menu, and deliberately so — the same position the 350M held while it ran
    // this job. A picker must not offer a 700 MB download to somebody who opened it
    // to chat, while a helper that names this id runs on it every time somebody hits
    // an error. What makes that work is that `streamWaffleChat` resolves an id
    // against TEXT_MODELS and not against the menus; if that ever changes, this entry
    // stops being loadable and the helper silently falls through to TEXT_MODELS[0],
    // which is an 882 MB general model answering a code question and looking exactly
    // like the coder doing it.
    //
    // It is also why a first diagnosis downloads rather than finds the weights
    // waiting: `selectSmallModels` prices only what a menu offers, so nothing pinned
    // by id is ever pre-cached — as was already true of the 213 MB this replaced.
    desc: 'Qwen 2.5 Coder 1.5B for coding & debugging (local server or Q3_K_L / q4 fallback)'
  },
  {
    id: 'k2-horizon-0.9b',
    label: 'K2 Horizon 0.9B',
    badge: 'Reasoning \u00b7 CodeHub diagnostics \u00b7 ~635 MB \u00b7 not run here yet',
    kind: 'browser',
    evidence: 'repo',
    sizeSource: 'measured',
    // The model CodeHub's error helper asks for on a device with room for it, since 1.4.9:
    // IFM's compact dense reasoning model, distilled from dedicated math and code teachers
    // under Apache-2.0. Chosen for reading a stack trace rather than for writing code, which
    // is the job the helper actually has.
    //
    // GGUF only, and for the falcon3 reason rather than an assumption: a repository-API search
    // for K2-Horizon ONNX answers with an empty list, so nobody has published the split
    // {embed_tokens, decoder_model_merged} pair transformers.js asks for, and the upstream
    // weights need `trust_remote_code`, which a browser cannot grant. No hfId, and
    // `pushBrowser` skipping a model without one is the path this table has always had.
    //
    // The GGUF route is checked, not assumed. `grep -c k2-horizon` over both WASM builds this
    // site ships \u2014 dist/wllama/wllama.wasm and dist/wllama-compat/wllama.wasm \u2014 answers 2 each,
    // with the arch name `k2_horizon` among them. llama.cpp gained the model in October 2026
    // (ggml-org/llama.cpp#29535) and the vendored runtime is newer than that, which is the
    // whole reason this row can exist: IFM's own card warns its GGUF needs a llama.cpp build
    // with K2 Horizon support, and a stock one from before that commit would fail to load.
    //
    // What comes with it: the model always reasons. There is no off switch, only an effort
    // level, and the working arrives wrapped in `<ifm|think` + a variant suffix + `>`. That is
    // why the tag table in waffle-persona.js and the thinking cap are in this same release \u2014 a
    // reasoning model whose tags the reader does not know is a long wait and then no answer,
    // which is the one failure this kitchen has been chasing since 1.4.8.5.
    hfGgufRepo: 'IFM/K2-Horizon-0.9B-GGUF',
    hfGgufQuant: 'Q4_K_M',
    // The repository publishes Q4_K_M, Q5_0, Q5_K_M, Q6_K, Q8_0 and BF16, and no Q3 of any
    // kind, so the range starts where the tree starts. Asking for a quant that cannot exist
    // costs a resolver pass and reports back a quant that is not the one that was asked for.
    ggufQuants: ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'k2-horizon-0.9b.gguf',
    // Measured off the repository tree: K2-Horizon-1B-Q4_K_M.gguf is 666,184,064 bytes,
    // which is 635.3 MiB. The filename says 1B and the repository says 0.9B; Hugging Face
    // reports 1.078B stored parameters, so both names describe one checkpoint. Beside the
    // Q4: Q5_K_M is 738 MiB, Q6_K 846, Q8_0 1,095 and BF16 2,059.
    ggufMB: 635,
    desc: 'IFM K2 Horizon 0.9B (~635 MB at Q4_K_M) \u2014 GGUF only, it always reasons, and since 1.4.9 CodeHub\u2019s diagnostics on a device with room'
  },
  {
    id: 'qwen3-0.6b',
    label: 'Qwen 3 0.6B',
    // Used to read "Most reliable ... by testing on real devices". The only real
    // device log this kitchen has ever been given says otherwise: two turns on
    // this model came back with 34 chunks and 0 reply characters, and another
    // with 97 chunks and 28, because it is a reasoning model and the stream
    // reader takes only delta.content — its thinking arrives and its answer does
    // not. A badge that outlives the one measurement anybody took is how a table
    // gets believed over a device, so it now says what was actually seen.
    badge: 'Seen working · but it reasons, so a reply can come back empty',
    evidence: 'device',
    kind: 'server',
    hfId: 'onnx-community/Qwen3-0.6B-ONNX',
    hfIdAlts: ['onnx-community/Qwen3-0.6B'],
    dtype: 'q4',
    hfGgufRepo: 'unsloth/Qwen3-0.6B-GGUF',
    hfGgufQuant: 'Q4_K_M',
    // 4, 5 or 6 bit and nothing below: at 3 bit this one starts dropping
    // instructions, which is the opposite of why it is the recommended model.
    ggufQuants: ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'qwen3-0.6b.gguf',
    // Arithmetic from the figure this entry carried at Q3_K_L (300 MB ≈ 3.5 bits
    // a weight, scaled to 4.5), not a measurement — this sandbox has no route to
    // huggingface.co. The repo tree still prices the real file before anything is
    // downloaded, and the source report shows the measured size on the device.
    ggufMB: 385,
    desc: 'The reliable one: Qwen 3 0.6B at 4–6 bit via llama.cpp, q4 ONNX, or WLlama'
  },
  {
    id: 'smollm2-135m',
    label: 'SmolLM2 135M',
    badge: 'Off the menu · F16 ~270 MB',
    kind: 'browser',
    hfId: 'HuggingFaceTB/SmolLM2-135M-Instruct-ONNX',
    hfIdAlts: ['onnx-community/SmolLM2-135M-Instruct', 'HuggingFaceTB/SmolLM2-135M-Instruct'],
    dtype: 'q4',
    hfGgufRepo: 'bartowski/SmolLM2-135M-Instruct-GGUF',
    // Full 16-bit. A 3-bit quant of a 135M model throws away most of what the
    // model knows, so the file that does exist is the lossless one. The fetch
    // script asks the repo for F16 and falls through its quant chain if the repo
    // does not publish it.
    //
    // 1.2.6 took this entry off the menu: at 135M parameters it answered like
    // 135M parameters, and SmolLM2 360M is the same family with roughly twice
    // the model in it. It stays in the table because a visitor who picked it
    // before has it in their stored preference, and because the source reports
    // and the pre-cache budget still read every row by id.
    hfGgufQuant: 'F16',
    ggufQuants: ['F16'],
    ggufFile: 'smollm2-135m.gguf',
    // Arithmetic, not a measurement: 135M parameters at two bytes each. The
    // sandbox this was written in cannot reach huggingface.co, so the real
    // number was not available — and nothing here needs it to be exact. The
    // fetch script prices every model from the repo tree before it downloads
    // anything, and the source report on the device shows the measured size.
    // What this figure does decide is the "will it fit?" gate and whether a
    // deploy will self-host it, and 270 MB is the honest order of magnitude
    // for both. (The Q3_K_L file it replaces measured 93.0 MB.)
    ggufMB: 270,
    desc: 'SmolLM2 135M at full 16-bit (~270 MB) — retired from the menu in 1.2.6, kept for stored preferences'
  },
  {
    id: 'smollm2-360m',
    label: 'SmolLM2 360M',
    // Used to read "16-bit ~720 MB", and both halves were the mistake: the entry
    // no longer leads with 16-bit, and 720 was that f16 file in decimal MB.
    badge: 'Browser · 4-bit and up · up to 369 MB',
    evidence: 'repo',
    kind: 'browser',
    hfId: 'HuggingFaceTB/SmolLM2-360M-Instruct-ONNX',
    hfIdAlts: ['onnx-community/SmolLM2-360M-Instruct', 'HuggingFaceTB/SmolLM2-360M-Instruct'],
    dtype: 'q4',
    hfGgufRepo: 'bartowski/SmolLM2-360M-Instruct-GGUF',
    // Was ['F16'] alone, and that was the most expensive mistake in this table:
    // bartowski/SmolLM2-360M-Instruct-GGUF publishes f16 at 725,553,792 bytes
    // (691.9 MiB) *and* Q4_K_M at 270,590,880 (258.1 MiB), Q6_K at 350.3 and
    // Q8_0 at 368.5. Allowing only F16 made the kitchen fetch 2.7x the bytes for
    // a 360M model, on phones, where an f16 file is also the slowest thing the
    // WASM heap can be asked to hold. From the outside "this model would not
    // load" and "this model was only ever offered at a size this device could
    // not hold" are the same sentence, and only the tree tells them apart.
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0', 'F16'],
    ggufFile: 'smollm2-360m.gguf',
    // Ceiling of that range, measured: Q8_0 at 386,405,280 bytes = 368.5 MiB.
    // The 720 this replaces was the f16 file in *decimal* MB — the unit mismatch
    // and the quant mistake, in one number.
    sizeSource: 'measured',
    ggufMB: 369,
    desc: 'SmolLM2 360M, fetched at Q4_K_M (258 MB) and allowed up to Q8_0 (369 MB). It used to be offered at full 16-bit only, which is 2.7x the bytes for the same model — the reason a small model looked unloadable on a phone. Source read; not yet run here.'
  },
  {
    id: 'smollm2-1.7b',
    label: 'SmolLM2 1.7B',
    // Was "Biggest on the public menu" until 1.3.1 put a 3B and a 1.3B vision
    // model above it. A superlative that outlives the thing it describes is a
    // lie the picker repeats on every open, so it goes.
    badge: 'Browser · ~1 GB, from ~560 MB',
    kind: 'browser',
    // Repo paths written down without being able to check them: this sandbox has
    // no route to huggingface.co. If one is wrong the source report says
    // "not found" and names the repo it tried, and hfIdAlts is the list the
    // loader walks before it gives up — which is the machinery this table has
    // always relied on for exactly this.
    hfId: 'onnx-community/SmolLM2-1.7B-Instruct',
    hfIdAlts: ['HuggingFaceTB/SmolLM2-1.7B-Instruct-ONNX', 'HuggingFaceTB/SmolLM2-1.7B-Instruct'],
    dtype: 'q4',
    hfGgufRepo: 'bartowski/SmolLM2-1.7B-Instruct-GGUF',
    // The widest range on the list, and the only one that reaches down to 2 bit:
    // this is the biggest model the public menu offers, so the question about it is whether it fits
    // at all, and on a tight device 2 bit is the difference between loading and
    // not. It still *leads* at Q4_K_M, which is the quant 1.2 shipped and the one
    // that has been tested — a range says what may be used, not what to prefer,
    // and preferring the worst acceptable quant would have downgraded this model
    // for everybody who could already hold it.
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q2_K', 'Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'smollm2-1.7b.gguf',
    // Arithmetic again: 1.7B parameters at the ~0.6 bytes a weight that Q4_K_M
    // costs, which is the quant this entry leads with. At the bottom of its range
    // (Q2_K, ~0.33 bytes) the same model is roughly 560 MB.
    //
    // ggufMB is a *ceiling*, not a description: it is the budget the real file is
    // checked against (fetchModelSourceFacts) and the estimate fitsOnCpu weighs
    // against the WASM heap. So it has to name the quant that will actually be
    // loaded — the lead — and not the lightest one the range happens to allow.
    // Budgeting this entry at its Q2_K size would have failed every Q4_K_M load
    // with "raise ggufMB", which is a false alarm about a file that is fine.
    //
    // Either figure is over the per-model ceiling for self-hosting, so it is
    // deliberately never shipped inside the site — a visitor who picks it
    // downloads it once, into their own storage, and the source report tells them
    // the measured size before they do.
    ggufMB: 1050,
    desc: 'SmolLM2 1.7B, 2 to 6 bit (~1 GB at the Q4_K_M it leads with, ~560 MB at the bottom of the range) — the biggest model the public menu offers; wants a GPU, or a patient CPU'
  },
  {
    id: 'qwen2.5-0.5b',
    label: 'Qwen 2.5 0.5B',
    // Says what is known about it, which is more than most of this menu can say:
    // somebody ran it on real hardware and it answered. 1.3.1 marked an untried
    // model "Recommended" and left the three that had actually been watched
    // working with nothing, which is the menu claiming a reputation instead of
    // reporting an observation.
    badge: 'Default · seen working · ~320 MB',
    kind: 'browser',
    evidence: 'device',
    hfId: 'onnx-community/Qwen2.5-0.5B-Instruct',
    hfIdAlts: ['onnx-community/Qwen2.5-0.5B-Instruct-ONNX'],
    dtype: 'q4',
    hfGgufRepo: 'Qwen/Qwen2.5-0.5B-Instruct-GGUF',
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'qwen2.5-0.5b.gguf',
    // Arithmetic: the 250 MB this entry carried at Q3_K_L, scaled to 4.5 bits.
    ggufMB: 320,
    desc: 'Nimble multilingual model in-browser (~320 MB at 4-bit, up to 6-bit)'
  },
  {
    id: 'qwen3.5-0.8b',
    label: 'Qwen 3.5 0.8B',
    // Off the public menu in 1.3.1, but not out of the table and not out of the
    // kitchen: it is still the transformers.js vision path, and photo
    // attachments still fall back to it when the projector path cannot run.
    badge: 'Off the menu · still the ONNX vision engine',
    kind: 'browser',
    loader: 'qwen3_5',
    hfId: 'onnx-community/Qwen3.5-0.8B-ONNX',
    hfIdAlts: ['onnx-community/Qwen3.5-0.8B'],
    dtype: { embed_tokens: 'q4', decoder_model_merged: 'q4' },
    hfGgufRepo: 'unsloth/Qwen3.5-0.8B-GGUF',
    hfGgufQuant: 'Q3_K_L',
    ggufQuants: ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'qwen3.5-0.8b.gguf',
    ggufMB: 400,
    desc: 'Qwen 3.5 0.8B multimodal & chat in-browser (~400 MB Q3_K_L / q4). Off the menu in 1.3.1: MiniCPM-V 4.6 took the vision slot. Still readable by id, still priced by the pre-cache budget, and still what a stored preference resolves to.'
  },
  {
    id: 'falcon3-1b',
    label: 'Falcon 3 1B',
    badge: 'Browser · seen working · from ~460 MB',
    kind: 'browser',
    evidence: 'device',
    // No hfId on purpose. Every other browser model here names an ONNX repo as
    // well as a GGUF one, and an ONNX repo nobody can check from this sandbox is
    // a guess that costs a failed attempt on the device — which on a tablet is ten
    // seconds of spinner before the runtime that would have worked gets its turn.
    // So Falcon 3 runs through WLlama only, and `pushBrowser` skipping a model
    // with no hfId is the path this table has always had for exactly that.
    hfGgufRepo: 'tiiuae/Falcon3-1B-Instruct-GGUF',
    hfGgufQuant: 'Q3_K_L',
    ggufQuants: ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'falcon3-1b.gguf',
    // Arithmetic: 1B parameters at ~3.5 bits a weight, plus a 65k-vocabulary
    // embedding. Unverified like every other size in this table — the repo tree
    // prices the real file before anything is downloaded, and if the repo path
    // itself is wrong the source report says "not found" and names what it tried.
    ggufMB: 460,
    // CodeHub's error helper falls to this on a device that reports it cannot carry
    // the coder — see codeDiagnosticModelId() in tools-code.js. It is the floor of
    // that tier on purpose: still a billion parameters, and one of the three entries
    // here whose evidence is a device that has been seen running them rather than a
    // repository page arguing for them. It is the largest of those three, which is
    // the whole reason it is the floor and they are not.
    desc: 'Falcon 3 1B in-browser, 3–6 bit (~460 MB at Q3_K_L) — GGUF only, no ONNX route, and CodeHub\u2019s diagnostics on a device that cannot carry the coder'
  },
  {
    id: 'granite-4.0-h-350m',
    label: 'Granite 4.0 H-350M',
    badge: 'Off the menu · code hybrid · Q4_K_M / 213 MB',
    kind: 'browser',
    evidence: 'repo',
    sizeSource: 'measured',
    // The model CodeHub's diagnostics ran on for one release, and the reason this
    // entry used to say "arriving later": 1.2.1 pinned the helper to "Granite Code
    // 0.5B", which IBM never shipped. Granite 4.0 is the line that actually arrived
    // (October 2025), and H-350M is its smallest member that can read code — IBM's
    // own card lists "Code related tasks" and Fill-In-the-Middle completion among
    // its capabilities, at HumanEval pass@1 38 and MBPP 49.
    //
    // 1.3.10 moved the helper off it, and the two numbers above are why rather than
    // an excuse: they score *completing* code, and an error helper's whole job is
    // reading a stack trace and explaining it. It stays on the menu — it is the
    // cheapest thing here that can read code at all, it is measured, and its hybrid
    // shape is genuinely unusual — it just no longer holds the one job that needed
    // more than 350M of model to do well.
    //
    // GGUF-only, like falcon3-1b, and for a sharper reason than "no ONNX build
    // exists". One does: onnx-community/granite-4.0-h-350m-ONNX. But it publishes
    // a single merged onnx/model_q4.onnx, while this kitchen asks transformers.js
    // for the split pair {embed_tokens, decoder_model_merged} — so pointing hfId
    // at it would fail on every device that tried the ONNX steps first, which is
    // the falcon3 mistake in a new costume. Notice that onnx-community tagged the
    // *dense* Granite 4.0 builds "-ONNX-web" and transformers.js, and did not tag
    // this hybrid one either way.
    //
    // The GGUF route is not a guess, it is checked: `strings` over the vendored
    // wllama WASM shows /source/llama.cpp/src/models/granite-hybrid.cpp compiled
    // in, the `granitehybrid` arch registered, and mamba-base.cpp beside it. That
    // last one matters more than it looks. This model is a hybrid — 28 of its 32
    // layers are Mamba and only 4 are attention, counted off `layer_types` in IBM's
    // config.json rather than from a family description — so decoding costs roughly
    // nothing per token compared with a dense transformer, and there is no KV
    // cache growing over a long error log. On the CPU-only tablet that the 700 MB
    // model was too heavy for, that is the difference between a diagnosis and a
    // progress bar.
    hfGgufRepo: 'ibm-granite/granite-4.0-h-350m-GGUF',
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q3_K_M', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'granite-4.0-h-350m.gguf',
    // Read off IBM's own repository tree, not worked out from a parameter count:
    // granite-4.0-h-350m-Q4_K_M.gguf is 222,662,560 bytes, which is 212.3 MiB.
    // Q3_K_M beside it is 180 MiB and Q8_0 is 349, so the whole offered range
    // fits inside what the kitchen already downloads without asking. Against the
    // 700 MB that made the 1.5B coder untenable this is under a third — a helper
    // that used to be the most expensive thing in the kitchen is now the
    // cheapest model in it that can read code.
    ggufMB: 213,
    desc: 'IBM Granite 4.0 H-350M (~213 MB at Q4_K_M) — GGUF only, and 28 of its 32 layers are Mamba so it stays quick on a CPU-only tablet'
  },
  {
    id: 'llama3.2-1b',
    label: 'Llama 3.2 1B',
    badge: 'Browser · ~500 MB',
    kind: 'browser',
    hfId: 'onnx-community/Llama-3.2-1B-Instruct-ONNX',
    hfIdAlts: ['onnx-community/Llama-3.2-1B-Instruct'],
    dtype: 'q4',
    hfGgufRepo: 'bartowski/Llama-3.2-1B-Instruct-GGUF',
    hfGgufQuant: 'Q3_K_L',
    ggufFile: 'llama3.2-1b.gguf',
    ggufMB: 500,
    desc: 'Meta Llama 3.2 1B in-browser (~500 MB Q3_K_L — decent WebGPU recommended)'
  },
  {
    id: 'deepseek-r1-1.5b',
    label: 'DeepSeek R1 1.5B',
    badge: 'Browser · Reasoning',
    kind: 'browser',
    hfId: 'onnx-community/DeepSeek-R1-Distill-Qwen-1.5B-ONNX',
    hfIdAlts: ['onnx-community/DeepSeek-R1-Distill-Qwen-1.5B'],
    dtype: 'q4',
    hfGgufRepo: 'bartowski/DeepSeek-R1-Distill-Qwen-1.5B-GGUF',
    hfGgufQuant: 'Q3_K_L',
    ggufFile: 'deepseek-r1-1.5b.gguf',
    ggufMB: 700,
    desc: 'DeepSeek R1 reasoning model (~700 MB Q3_K_L — strong WebGPU device required)'
  },

  /* ------------------------------------------------------------------ *
   * The four the test kitchen grew into (1.3 TVBR 4): two 2B models and
   * two 3B ones, above the 1.7B the public menu has always stopped at.
   *
   * Their sizes are arithmetic, not measurements — this sandbox has no
   * route to huggingface.co, and neither has any other it has been
   * written in. What makes the arithmetic worth trusting here is that it
   * is scaled from siblings in this same table whose sizes were measured
   * on a device, rather than from a bytes-per-weight rule of thumb:
   * Qwen 2.5 1.5B came back at 881.6 MB, and Llama 3.2 1B and SmolLM2
   * 1.7B carry the figures the kitchen has been budgeting with. Each
   * entry below says which sibling it was scaled from, and by how much.
   *
   * Every one is then rounded *up*, because ggufMB is a ceiling rather
   * than a description: it is the budget the real file is checked
   * against, and the figure "will this fit?" weighs. A ceiling 10% low
   * fails a load that would have worked and tells the visitor to raise a
   * number they cannot see; a ceiling 10% high only makes the fit check
   * slightly conservative, which for a 1.5–2.4 GB model is the right
   * answer anyway. The repo tree still prices the real file before
   * anything is downloaded, and the source report shows the measured
   * size on the device — so a wrong number here is corrected in front
   * of the visitor rather than silently served.
   *
   * They are on the test kitchen's menu and not the public one, which is
   * what that second list has always been for: four repo paths nobody
   * could check from here get tried on one device before everybody is
   * asked to download them.
   * ------------------------------------------------------------------ */
  {
    id: 'minicpm-2b',
    label: 'MiniCPM 2B',
    badge: '2B · ~1.5 GB, 4-bit',
    kind: 'browser',
    hfId: 'onnx-community/MiniCPM-2B-dpo',
    hfIdAlts: ['openbmb/MiniCPM-2B-dpo'],
    dtype: 'q4',
    hfGgufRepo: 'openbmb/MiniCPM-2B-dpo-GGUF',
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'minicpm-2b.gguf',
    // Scaled from SmolLM2 1.7B in this table, which leads at the same quant:
    // 1050 MB for 1.7B parameters is ~0.62 bytes a weight, and MiniCPM 2B is
    // 2.4B of them, so 1.48 GB — rounded up to 1500. Its 64k vocabulary is a
    // small share of the model, which is what makes a flat per-weight figure
    // reasonable here rather than optimistic.
    ggufMB: 1500,
    desc: 'MiniCPM 2B (~1.5 GB at Q4_K_M) — a 2.4B-parameter chat model, in the test kitchen first'
  },
  {
    id: 'llama3.2-3b',
    label: 'Llama 3.2 3B',
    badge: '3B · ~1.8 GB, 4-bit',
    kind: 'browser',
    hfId: 'onnx-community/Llama-3.2-3B-Instruct-ONNX',
    hfIdAlts: ['onnx-community/Llama-3.2-3B-Instruct'],
    dtype: 'q4',
    hfGgufRepo: 'bartowski/Llama-3.2-3B-Instruct-GGUF',
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'llama3.2-3b.gguf',
    // Scaled from the Llama 3.2 1B this table has carried since 1.2: 500 MB at
    // Q3_K_L for 1.24B parameters. The 3B is 3.21B of them, so 1.29 GB at the
    // same quant, and ~1.67 GB at the Q4_K_M this entry leads with — rounded up
    // to 1800. Same family, same 128k vocabulary, so the shape of the model is
    // the one part of this estimate that is not a guess.
    ggufMB: 1800,
    desc: 'Meta Llama 3.2 3B (~1.8 GB at Q4_K_M) — the bigger sibling of the 1B already in this table; wants WebGPU'
  },
  {
    id: 'qwen2.5-3b',
    label: 'Qwen 2.5 3B',
    badge: '3B · ~1.85 GB, 4-bit',
    kind: 'browser',
    // The one of the four whose sibling was actually measured: Qwen 2.5 1.5B
    // came back from a source report at 881.6 MB, and both models share a
    // vocabulary, so this is the least speculative size on the list.
    hfId: 'onnx-community/Qwen2.5-3B-Instruct',
    hfIdAlts: ['onnx-community/Qwen2.5-3B-Instruct-ONNX'],
    dtype: 'q4',
    hfGgufRepo: 'Qwen/Qwen2.5-3B-Instruct-GGUF',
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q3_K_L', 'Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'qwen2.5-3b.gguf',
    // 881.6 MB for the 1.5B's real 1.78B parameters is ~0.495 bytes a weight at
    // Q3_K_M. The 3B is 3.09B parameters, so ~1.53 GB at that quant and ~1.73 GB
    // at the Q4_K_M it leads with — rounded up to 1850.
    ggufMB: 1850,
    desc: 'Qwen 2.5 3B (~1.85 GB at Q4_K_M) — the family and the vocabulary of the 0.5B every visitor starts on'
  },
  {
    id: 'gemma2-2b',
    label: 'Gemma 2 2B',
    badge: '2B · ~2.4 GB, 4-bit',
    kind: 'browser',
    hfId: 'onnx-community/gemma-2-2b-it',
    hfIdAlts: ['onnx-community/gemma-2-2b-it-ONNX'],
    dtype: 'q4',
    hfGgufRepo: 'bartowski/gemma-2-2b-it-GGUF',
    hfGgufQuant: 'Q4_K_M',
    ggufQuants: ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'gemma2-2b.gguf',
    // The awkward one, and the reason it is priced from its parts rather than
    // from a per-weight figure. Gemma 2 2B is 2.61B parameters, and 0.59B of
    // them — nearly a quarter — are a 256,000-word vocabulary embedding that
    // GGUF quants conventionally leave at 16-bit. So: 0.59B at two bytes is
    // 1.18 GB, the other 2.02B at the ~0.57 bytes a weight Q4_K_M costs is
    // 1.15 GB, and the file is ~2.33 GB — rounded up to 2400.
    //
    // If a given repo quantizes the embedding too, the real file is nearer
    // 1.6 GB and this ceiling is generous by half. That is the direction to be
    // wrong in: the fit check says "probably not" on a device that might have
    // managed, instead of "yes" and then failing against a number nobody can
    // see. It also makes this the heaviest file on any menu here despite being
    // the smaller of the two 2B models, which is worth saying in the picker
    // rather than leaving somebody to discover it mid-download.
    ggufMB: 2400,
    desc: 'Gemma 2 2B (~2.4 GB at Q4_K_M) — the heaviest file here, because a quarter of a 2B model is its 256,000-word vocabulary'
  },
  {
    id: 'minicpm-v-4.6',
    label: 'MiniCPM-V 4.6 1.3B',
    // Not "Recommended". 1.3.1 put that word on this badge and it was wrong:
    // this model has never once loaded in this kitchen, on any device, and the
    // word came from a repository page rather than from anybody watching it work.
    // Three models on this menu have been seen working by the person who runs
    // this kitchen, and not one of them carried a mark saying so.
    badge: 'Vision + Chat · never loaded here · 1562 MB with its projector',
    evidence: 'repo',
    kind: 'browser',
    // No hfId on purpose, and for a different reason than Falcon 3: there is no
    // ONNX build of this one to point at. Its vision therefore goes through
    // WLlama's projector path instead of transformers.js, which is why the entry
    // carries an mmprojFile and nothing else here does.
    hfGgufRepo: 'openbmb/MiniCPM-V-4.6-gguf',
    hfGgufQuant: 'Q4_K_M',
    // One quant, deliberately. The repo publishes up to Q8_0 and F16, but the
    // projector beside it is 1.11 GB of f16 weights that no quant choice
    // shrinks, so what a phone has to hold is the *total* — and 1.64 GB is
    // already the largest single download on the public menu. Offering Q6_K here
    // would add 100 MB to that total for a difference nobody would see, and it
    // would make ggufMB a range instead of a number the badge can state.
    ggufQuants: ['Q4_K_M'],
    ggufFile: 'minicpm-v-4.6.gguf',
    // The projector is not an optional extra. Without it this model cannot see,
    // and a vision model that cannot see is a 529 MB chat model wearing a
    // misleading name — so both halves are budgeted, and both were read off the
    // repo's own tree rather than estimated: MiniCPM-V-4_6-Q4_K_M.gguf at 529 MB
    // and mmproj-model-f16.gguf at 1.11 GB.
    mmprojFile: 'mmproj-model-f16.gguf',
    // Measured from the repository tree in bytes, then converted — not copied off
    // a rendered page: MiniCPM-V-4_6-Q4_K_M.gguf is 529,101,504 bytes (504.6 MiB)
    // and mmproj-model-f16.gguf is 1,108,746,944 (1057.4 MiB). 1.3.1 carried 529
    // and 1110, which are those two files in decimal MB, in a field fmtMB() fills
    // with MiB. Same files, about 4.9% lighter than the budget claimed.
    sizeSource: 'measured',
    mmprojMB: 1057,
    ggufMB: 1562,
    desc: 'OpenBMB\'s 1.3B vision model — SigLIP2-400M over a Qwen 3.5 0.8B — built for phones: iOS, Android and HarmonyOS. 1562 MB in total: 505 MB of Q4_K_M plus the 1057 MB f16 projector it needs to see. Apache 2.0. Its source was read rather than guessed; the model itself has not been run here yet.'
  },
  {
    id: 'smollm3-3b',
    label: 'SmolLM3 3B',
    badge: 'Browser · 3B · up to 2414 MB, from 1827 MB',
    evidence: 'repo',
    kind: 'browser',
    // No hfId: GGUF only, like Falcon 3 1B.
    hfGgufRepo: 'bartowski/HuggingFaceTB_SmolLM3-3B-GGUF',
    hfGgufQuant: 'Q4_K_M',
    // 4-bit and up. Below that a 3B starts losing the reason to download a 3B.
    ggufQuants: ['Q4_K_M', 'Q5_K_M', 'Q6_K'],
    ggufFile: 'smollm3-3b.gguf',
    // Read off the repository tree in bytes and converted: Q4_K_M 1,915,305,792
    // (1826.6 MiB), Q5_K_M 2,213,756,736 (2111.1), Q6_K 2,530,860,864 (2413.5).
    // 1.3.1 carried 2530, which is Q6_K in decimal MB. ggufMB is the ceiling the
    // fit check budgets against, so it is the largest quant this entry allows
    // rather than the one it asks for first.
    sizeSource: 'measured',
    ggufMB: 2414,
    desc: 'HuggingFaceTB\'s SmolLM3 at 3B, imatrix-quantised. The heaviest model on the public menu: from 1827 MB at Q4_K_M, and 2414 MB if the range climbs to Q6_K. Source read; not yet run here.'
  }
];

/**
 * What Waffle AI offers, in every kitchen. Ordered by what it costs to download,
 * because on a tablet that is the only order anybody reads a model list in: the
 * starting model first, then the ladder up to the 1.7B.
 *
 * This used to be five models here and eight in the backup kitchen, so that the
 * tighter list could be tested before the public kitchen had to live with it. It
 * has been tested, so 1.2.6 made it the list. A release note that names a model
 * is only honest if the reader can pick that model, and 1.2.5 named one they
 * could not.
 *
 * The table above keeps every model this file has ever had: CI, the pre-cache
 * budget, the source reports and a dozen tests all read it by id, and deleting
 * an entry breaks them for no benefit. So the menu lives here, and every list
 * the UI renders — and every preference it honours — goes through it.
 */
/**
 * 1.3.1 changes three things here at once, and the order is not a preference:
 * the test below asserts this list is ascending by `ggufMB`, because on a tablet
 * download cost is the only order a model list gets read in.
 *
 * Qwen 3.5 0.8B comes off. It stays in the table — it is still the ONNX vision
 * engine and still what a stored preference resolves to — it is just no longer
 * something the picker offers as a chat model.
 *
 * MiniCPM-V 4.6 and SmolLM3 3B go on, both with repo paths and file sizes read
 * off the repositories themselves rather than carried over from a table. That is
 * the bar the four models above 1.7B are still held behind, and these two clear
 * it: `openbmb/MiniCPM-V-4.6-gguf` and `bartowski/HuggingFaceTB_SmolLM3-3B-GGUF`
 * both exist and both publish the quant named here.
 *
 * MiniCPM-V 4.6 is the recommended one, and the badge says so. It is not first
 * in the list, because it is not the cheapest, and reordering by recommendation
 * instead of by cost would break the one thing a menu on a phone is for.
 */
/**
 * What the public kitchen offers, in cost order — which is the only order a phone
 * reads a model list in, because the number beside each one is what it costs to fetch.
 *
 * As of 1.4 this is the same twelve the backup kitchen offers, and the four that were
 * held back are held back no longer. What has not changed is why they were held back,
 * and it is worth repeating here rather than in a release note nobody reads twice:
 *
 *   `minicpm-2b`, `llama3.2-3b`, `qwen2.5-3b` and `gemma2-2b` each carry a Hugging Face
 *   repo path that was never checked against Hugging Face. They were written down in a
 *   sandbox with no route to that host, and they still have not been verified: their
 *   table entries carry no `evidence` and no `sizeSource`, where every other model here
 *   carries one or the other. Their sizes are the ones the table asserts, not ones
 *   anybody measured or read off a file listing.
 *
 * So the honest description of these four is: offered, unverified, and not recommended.
 * Nothing in the menu may call a model reliable or recommended on evidence weaker than
 * a run on real hardware, and that rule is what keeps an unverified path from being
 * dressed up as a tested model. If a download fails, the source report says which repo
 * it tried, and the fix is a corrected path rather than a mystery.
 */
export const OFFERED_TEXT_MODEL_IDS = [
  'qwen2.5-0.5b',   //  320 MiB  table
  'smollm2-360m',   //  369 MiB  measured
  'qwen3-0.6b',     //  385 MiB  table
  'falcon3-1b',     //  460 MiB  table
  'k2-horizon-0.9b', //  635 MiB  measured
  'qwen2.5-1.5b',   //  882 MiB  measured
  'smollm2-1.7b',   // 1050 MiB  table
  'minicpm-2b',     // 1500 MiB  table · repo path unverified
  'minicpm-v-4.6',  // 1562 MiB  measured
  'llama3.2-3b',    // 1800 MiB  table · repo path unverified
  'qwen2.5-3b',     // 1850 MiB  table · repo path unverified
  'gemma2-2b',      // 2400 MiB  table · repo path unverified
  'smollm3-3b'      // 2414 MiB  measured
];

/**
 * What the backup kitchen offers. 1.2.6 made this the same list as the public one,
 * 1.3 TVBR 4 opened the seam again with four models above the 1.7B the public menu
 * stopped at, and 1.4 closes it once more: those four are on the public menu now, so
 * the two lists are the same twelve ids in the same cost order.
 *
 * The seam is kept rather than collapsed into one constant, because it is the mechanism
 * and not the current contents that is worth having. The day a model needs trying on one
 * device before everybody is asked to download it, the way to do that is to put it here
 * and not there — and the cost of using it is already written down: a model chosen in
 * the test kitchen and not offered in the public one falls back to the default when the
 * same browser opens the public page, because `getSelectedTextModel` refuses what the
 * page cannot offer. That loses a preference rather than a working app.
 *
 * Both lists are ids into the same table, and the table keeps every model it has ever
 * had — deleting entries breaks CI, the source reports, and the stored preference of any
 * visitor who chose one.
 */
// Written out rather than spread from the public menu, even though the two are
// currently identical, because 1.3.1 broke the assumption that made a spread work:
// it used to be "the public list, then the four test-only models", which read
// cheapest-first only while all four were heavier than everything above them. A
// spread expresses "the same, plus", and this list is not that — it is its own menu
// in cost order, which happens to match today and must not be rewritten by a spread
// the day it does not.
export const TVBR_OFFERED_TEXT_MODEL_IDS = [
  'qwen2.5-0.5b',   //  320 MiB  table
  'smollm2-360m',   //  369 MiB  measured
  'qwen3-0.6b',     //  385 MiB  table
  'falcon3-1b',     //  460 MiB  table
  'k2-horizon-0.9b', //  635 MiB  measured
  'qwen2.5-1.5b',   //  882 MiB  measured
  'smollm2-1.7b',   // 1050 MiB  table
  'minicpm-2b',     // 1500 MiB  table · test kitchen only
  'minicpm-v-4.6',  // 1562 MiB  measured
  'llama3.2-3b',    // 1800 MiB  table · test kitchen only
  'qwen2.5-3b',     // 1850 MiB  table · test kitchen only
  'gemma2-2b',      // 2400 MiB  table · test kitchen only
  'smollm3-3b'      // 2414 MiB  measured
];

/** The menu this page renders: the test build's in the backup kitchen, the release's everywhere else. */
export function offeredModelIds() {
  return isBackupBuild() ? TVBR_OFFERED_TEXT_MODEL_IDS : OFFERED_TEXT_MODEL_IDS;
}

/**
 * Both menus as one list, for anything that has to serve either build — the
 * download script above all, which runs in Node where there is no page to ask.
 * A deploy that pre-cached only the public menu would leave the backup kitchen
 * fetching from Hugging Face on the one device it exists to be tested on.
 */
export const ALL_OFFERED_TEXT_MODEL_IDS = [
  // Led by the test kitchen's list rather than the public one, so the union keeps
  // the public menu's cost order instead of putting every public model ahead of
  // every test-only one. It used to be public-first, which read cheapest-first
  // only while the four held back were also the four heaviest; a 3B on the
  // public menu ended that. The tail is there for the day a model is public and
  // not testable — today it is empty, and a test says so.
  ...TVBR_OFFERED_TEXT_MODEL_IDS,
  ...OFFERED_TEXT_MODEL_IDS.filter(id => !TVBR_OFFERED_TEXT_MODEL_IDS.includes(id))
];

/**
 * The offered models, in menu order. An id here that is not in the table is a
 * typo, and a typo must not silently shorten the menu, so this throws instead of
 * filtering it out.
 */
export function offeredTextModels(models = TEXT_MODELS) {
  return modelsFromIds(offeredModelIds(), models);
}

/** Every model either kitchen offers: what `scripts/fetch-model.mjs` prices and downloads. */
export function allOfferedTextModels(models = TEXT_MODELS) {
  return modelsFromIds(ALL_OFFERED_TEXT_MODEL_IDS, models);
}

function modelsFromIds(ids, models) {
  const byId = new Map(models.map(m => [m.id, m]));
  return ids.map(id => {
    const m = byId.get(id);
    if (!m) throw new Error(`the model menu names "${id}", which is not in TEXT_MODELS`);
    return m;
  });
}


/* ------------------------------------------------------------------ *
 * Recommended models, and the rule about the word "recommended".
 * ------------------------------------------------------------------ */

/**
 * The models this kitchen points at, and the job each one is pointed at for.
 *
 * There is already a rule in this file, and it is the reason this list is written the way
 * it is: "Nothing in the menu may call a model reliable or recommended on evidence weaker
 * than a run on real hardware." It exists because a badge that outlives the one measurement
 * anybody took is how a table gets believed over a device \u2014 which is exactly what happened
 * to the Qwen 3 0.6B row, whose \u201cmost reliable\u201d label survived a device log showing two
 * turns that came back with chunks and no characters.
 *
 * So this list never claims a model is good. Each entry says what the model is FOR \u2014 a job,
 * not a verdict \u2014 and `recommendedModels()` marks each one `proven`, which is a reading of the
 * row's own `evidence` field: `device` means this kitchen has seen it answer on real hardware,
 * `repo` means it was chosen from its repository card and has not been run here. The UI has to
 * say which of those it is, because \u201crecommended\u201d covering both is how the badge got its
 * reputation in the first place.
 *
 * The ids are into TEXT_MODELS and nowhere else: a recommendation for a model the kitchen
 * cannot load is worse than no recommendation, so `recommendedModels` throws on one rather
 * than filtering it, in the same shape `modelsFromIds` already uses.
 */
export const RECOMMENDED_MODELS = [
  { id: 'qwen3-0.6b', for: 'Everyday chat, and the model the kitchen starts with' },
  { id: 'k2-horizon-0.9b', for: 'Reading a stack trace \u2014 what CodeHub asks for when the device has room' },
  { id: 'smollm2-360m', for: 'A slow phone that still needs a real answer' },
  { id: 'falcon3-1b', for: 'The floor: a billion parameters, ~460 MB, seen running here' },
  { id: 'qwen2.5-1.5b', for: 'Longer answers on a machine with memory to spare' },
  { id: 'smollm2-1.7b', for: 'The same family, twice the model, when 1.5B is not offered' },
  { id: 'smollm3-3b', for: 'The heaviest download here, for a desktop with room and a question worth the wait' },
  { id: 'minicpm-v-4.6', for: 'Attaching a photo, which none of the others can read' },
  { id: 'qwen2.5-0.5b', for: 'The cheapest download on the menu, for a device with almost nothing' },
  { id: 'granite-4.0-h-350m', for: 'Code-adjacent reading at ~213 MB, and 28 of its 32 layers are Mamba' }
];

/**
 * The recommendations joined to their rows, in the order above.
 *
 * `proven` is derived rather than written down, so a recommendation cannot outlive the
 * evidence underneath it: the day somebody runs K2 Horizon on a real device and sets
 * `evidence: ${DQ}device${DQ}` on the row, this list starts saying so on its own.
 */
export function recommendedModels(models = TEXT_MODELS) {
  const rows = new Map(models.map(m => [m.id, m]));
  return RECOMMENDED_MODELS.map(rec => {
    const m = rows.get(rec.id);
    if (!m) throw new Error(`the recommended list names ${DQ}{rec.id}${DQ}, which is not in TEXT_MODELS`);
    return {
      ...m,
      for: rec.for,
      proven: m.evidence === 'device',
      ggufOnly: !m.hfId,
      bytes: Number(m.ggufMB) > 0 ? Math.round(Number(m.ggufMB) * 1048576) : 0
    };
  });
}

/* ------------------------------------------------------------------ *
 * What the kitchen says about the models it offers.
 * ------------------------------------------------------------------ */

/**
 * The two notices the model chooser carries.
 *
 * Both are true of everything in this table and neither is in the visitor's way: local, small,
 * open-weights models make mistakes a hosted frontier model would not, and the Hugging Face
 * hub is a filing cabinet rather than a curated shelf \u2014 anyone can publish a quantisation of
 * anything, including one that is broken, mislabelled or four bits on a model that needs six.
 *
 * The first is dropped when the visitor is bringing their own key. That line is about *these*
 * models: a person routing the kitchen at an API they pay for is not being handed a 0.9B
 * checkpoint, and telling them they are is worse than saying nothing \u2014 it reads as a warning
 * about the thing they deliberately chose. The research warning stays, because a BYOK setup
 * can still point at any repository on earth.
 */
export const AI_OPEN_SOURCE_WARNING =
  'These are open-source models, more prone to making mistakes than standard AI models. They are small on purpose: check anything that matters.';

export const AI_HF_RESEARCH_WARNING =
  'Not every model on Hugging Face is good. Sizes, quantisations and names are published by anybody, so research a model before you download it.';

/**
 * The notices to show, given how the kitchen is answering.
 *
 * One function so the rule about BYOK lives in one place and cannot be applied to the modal
 * and forgotten in Settings, which is how a warning ends up contradicting itself across a UI.
 */
export function kitchenModelWarnings({ byok = false } = {}) {
  return byok ? [AI_HF_RESEARCH_WARNING] : [AI_OPEN_SOURCE_WARNING, AI_HF_RESEARCH_WARNING];
}

/* ------------------------------------------------------------------ *
 * The thinking cap.
 * ------------------------------------------------------------------ */

/**
 * How much thinking the kitchen will sit through before it asks for the answer.
 *
 * A reasoning model that spends its whole budget reasoning produces an empty reply \u2014 which is
 * the exact complaint that opened 1.4.8.5, and K2 Horizon makes it a daily event rather than an
 * edge case because it has no way to switch thinking off, only an effort level.
 *
 * The cap is in characters because that is what the kitchen already counts, and it is generous:
 * 2,400 characters is a long working to read past, and a model that answers inside that never
 * sees this code path at all. It is not a token cap, because the tokenizer is not in scope at
 * the places that watch the stream.
 */
export const THINKING_CAP_CHARS = 2400;

/**
 * What the kitchen says when it hits the cap, and how it says it.
 *
 * It goes to the model as an extra turn in the prompt and nowhere else: not into the stored
 * transcript, not into the feed, not into the chat export. The visitor asked one question and
 * the page must keep showing one question. That is what `internal: true` is for, and what it
 * means is that anything which renders `messages` cannot see this turn at all \u2014 the array the
 * kitchen holds is never mutated, `withThinkingCapNudge` returns a copy.
 */
export const THINKING_CAP_NUDGE = 'You are thinking for too long, please tell me your answer or response';

/**
 * Whether a finished generation looks like thinking that never got to an answer.
 *
 * All three conditions, because any one of them alone is normal: a long `thought` with an
 * answer after it is a model that thought and then answered; `open` with nothing to show is a
 * model that got two tokens in; and a short thinking block that ends is a model being careful.
 */
export function thinkingCapReached({ thought = '', said = '', open = false, cap = THINKING_CAP_CHARS } = {}) {
  const worked = String(thought || '');
  const answer = String(said || '').trim();
  if (answer) return false;
  return worked.length >= cap || (open && worked.length >= Math.min(cap, 240));
}

/**
 * The turn that asks a reasoner for its answer.
 *
 * Written as a copy, and marked `internal`, because both halves of that are load-bearing. The
 * instruction is this kitchen talking to itself: it is not stored in the transcript, not drawn
 * in the feed, not part of an exported chat, and not sent again on the next turn, because the
 * visitor asked one question and the page has to go on showing one question.
 *
 * Who does NOT get it, and why: a BYOK step. The cap repairs a shape of local failure — a reasoner that spent its whole reply budget inside tags this kitchen knows how to read — and a key the visitor pasted is not that model. Whatever it points at, it is handed the
 * transcript exactly as it was typed. Which is also why the retry skips those steps outright
 * instead of sending them the same bytes twice: a second request to somebody else's endpoint,
 * for an instruction they never received, would spend the visitor's own quota on a problem
 * that only exists in the engines this kitchen chose.
 */
/** Is this turn prompt-only? `false` for anything a person typed. */
export function isInternalTurn(message) {
  return Boolean(message?.internal);
}

/***
 * The same conversation, plus the nudge, as a new array.
 *
 * Never in place: the caller keeps its own `messages`, which is what the transcript, the
 * storage layer and the on-screen feed all read. Appending here would put a line in the
 * visitor's chat that they did not write, and that is the one thing this feature must not do.
 */
export function withThinkingCapNudge(messages = []) {
  return [...messages, { role: 'user', content: THINKING_CAP_NUDGE, internal: true }];
}
/**
 * The one ONNX build that carries the vision path.
 *
 * An id rather than a capability field, because the capability is already declared:
 * `qwen3_5` is the only loader in this kitchen that encodes image pixels, and
 * inventing a `isTheOnnxVisionModel: true` field for the single entry that would
 * carry it is a second chance for the table and the routing to disagree. So the id
 * lives beside the table it indexes, and what the entry can do is read off the entry.
 */
export const ONNX_VISION_ID = 'qwen3.5-0.8b';

/**
 * Whether one table entry can see a photo, and by which of the two ways.
 *
 * Returns the way rather than a boolean, because the routing needs to know which
 * engine to hand it to: `'projector'` is the WLlama path with an mmproj file beside
 * the weights, `'onnx'` is the transformers.js path that encodes pixels itself, and
 * `false` means this model would describe a photo it was never given — fluently,
 * which is the failure worth preventing rather than the one worth reporting.
 *
 * Read off the entry rather than off a list of ids, so a model found by search that
 * carries its own projector is seen as able to look at a photo without anybody
 * having added it to anything first.
 */
export function modelCanSee(m) {
  if (!m) return false;
  if (m.mmprojFile) return 'projector';
  if (m.loader === 'qwen3_5') return 'onnx';
  return false;
}

/**
 * The order a turn carrying photos should try to see them in.
 *
 * The model on screen goes first when it can see. That is the whole of the fix this
 * function exists to make: the chain used to name its own vision model and never
 * ask which one the visitor had chosen, so sending a photo beside a model that could
 * already look at it downloaded a 1562 MB vision model anyway — the projector and
 * its weights, on a phone, to answer a question the chosen model was picked to
 * answer.
 *
 * The other way of seeing stays *behind* the chosen one rather than being dropped,
 * because the invariant is that a photo reaches a model that can see it and not that
 * it reaches a particular one: a projector that fails to load, or an ONNX build that
 * will not fit, still has to leave the photo somewhere it can be looked at. What
 * changes is that the second engine is now a fallback that costs nothing unless the
 * first one fails, instead of the thing that always runs first.
 *
 * Pure, and takes the table as an argument, so the order can be asserted against a
 * chosen model rather than inferred from source text — the chain that calls it is
 * inside a function that awaits device detection and cannot be driven in a test.
 */
export function visionRoutes(chosen, models = TEXT_MODELS) {
  // Found, not named: the entry that declares a projector is the one that can see
  // through it. A second list saying "this one is the vision model" is a second
  // chance for the routing and the table to disagree.
  const projector = models.find(m => m.mmprojFile && m.hfGgufRepo) || null;
  const onnx = models.find(m => m.id === ONNX_VISION_ID) || null;
  const routes = [];
  const add = (model, via) => {
    if (!model || !via) return;
    if (routes.some(r => r.model.id === model.id && r.via === via)) return;
    routes.push({ model, via });
  };

  add(chosen, modelCanSee(chosen));
  add(projector, 'projector');
  add(onnx, 'onnx');
  return routes;
}

export const QUANT_PRESETS = [
  {
    id: 'compact',
    label: 'Compact (Q3_K_L / q4)',
    desc: '25–35% smaller downloads & lower RAM for Chromium browsers (Default)',
    ggufQuants: ['Q3_K_L', 'Q3_K_M', 'Q3_K_S', 'IQ3_M', 'IQ3_XS', 'Q4_K_S', 'Q4_K_M', 'Q4_0'],
    onnxDtype: 'q4'
  },
  {
    id: 'ultralight',
    label: 'Ultra-Light (Q2_K / Q3_K_S)',
    desc: 'Smallest possible file size for mobile & low-RAM Chromium tabs',
    ggufQuants: ['Q2_K', 'IQ2_M', 'IQ2_XS', 'Q3_K_S', 'Q3_K_M', 'Q3_K_L', 'Q4_K_S', 'Q4_0'],
    onnxDtype: 'q4'
  },
  {
    id: 'balanced',
    label: 'Balanced (Q4_K_M / q4f16)',
    desc: 'Higher precision weights (larger files, needs more device RAM)',
    ggufQuants: ['Q4_K_M', 'Q4_K_S', 'Q3_K_L', 'Q4_0', 'Q3_K_M'],
    onnxDtype: 'q4f16'
  }
];

export const EXECUTION_MODES = [
  { id: 'auto', label: 'Auto Fallbacks', desc: 'Automatically falls back across WebGPU, WLlama, WASM CPU, and local server' },
  { id: 'server', label: 'Local Server', desc: 'Uses pre-cached server llama.cpp (safest on iOS < 26 & low-RAM phones)' },
  { id: 'webgpu', label: 'Browser WebGPU', desc: 'Runs on device GPU via WebGPU (falls back if unsupported)' },
  { id: 'wllama', label: 'Browser WLlama', desc: 'Runs GGUF inside browser via WLlama WebGPU / WASM' },
  { id: 'wasm', label: 'Browser WASM CPU', desc: 'CPU-only WebAssembly fallback when WebGPU is unavailable' }
];

const KEY_TEXT = 'bite-ai-text-model';
const KEY_IMAGE = 'bite-ai-image-model';
const KEY_EXEC = 'bite-ai-exec-mode';
const KEY_QUANT = 'bite-ai-quant-preset';
const KEY_SMART = 'bite-ai-smart-prompt';
const KEY_CUSTOM_GGUF = 'bite-ai-custom-gguf';
const KEY_AGENTS_USE_KEY = 'bite-ai-agents-use-key';
const KEY_WEBGLLM = 'bite-ai-webgllm';

function readPref(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writePref(key, val) {
  try {
    localStorage.setItem(key, String(val));
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bite-ai-settings-changed'));
  }
}

/**
 * The model a visitor starts with, and the only model this kitchen chooses for
 * anybody.
 *
 * It used to be picked by cost: the smallest model a deploy pre-caches, so that the
 * first message was cheap. That was the right rule while there was a picker, because
 * a visitor could see the ladder the default sat on and climb it. There is no picker
 * any more — a model is chosen by searching Hugging Face in Waffle AI — so "cheapest
 * on a ladder nobody is shown" stopped being an answer to anything, and the rule
 * changed with the job: this is the model the repository has actually watched
 * answering on real hardware, because a first turn that fails is what teaches
 * somebody the kitchen does not work. At 385 MB it is still inside the pre-cache
 * ceiling, so a deploy can serve it from its own origin and the first message still
 * does not depend on reaching somebody else's server.
 *
 * It also has to be a model the catalogue offers — `getSelectedTextModel` checks a
 * stored preference against the catalogue and falls back to this, so a default that
 * is not in the table would leave nothing selected and nothing to load.
 */
export const DEFAULT_TEXT_MODEL_ID = 'qwen3-0.6b';

/** The id the pasted model is known by. One id, because there is only ever one of them. */
export const CUSTOM_TEXT_MODEL_ID = 'custom-gguf';

/**
 * What a visitor is allowed to paste, and what each shape becomes.
 *
 * Two shapes, because they are the two things WLlama can actually be handed. A
 * Hugging Face repository id goes down the path every shipped model already goes
 * down: the repo tree is read, the quants this kitchen prefers are looked for in
 * it, and the file that matches is loaded. A direct URL to a `.gguf` skips all of
 * that and is loaded as-is, which is the only way to reach a model nobody
 * published to Hugging Face — one on a company mirror, a NAS, or a GitHub release.
 *
 * Everything else is refused with a reason naming both shapes. The tempting wrong
 * answer is to accept any string and let the fetch fail: a typo in a repository id
 * then costs a network round trip and an error from somebody else's server, and the
 * message a visitor gets is a 404 rather than "that is not a repository id".
 *
 * Plain http is refused for a URL and not merely warned about. There is no key in
 * this request, so the reason is not a leaked secret — it is that a page served over
 * https cannot fetch over http at all, so the load would fail in the browser with a
 * mixed-content error that names neither the model nor the fix.
 */
export function parseCustomGgufInput(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return { ok: false, reason: 'Paste a Hugging Face GGUF repository id, or an https link to a .gguf file.' };
  if (/^https?:\/\//i.test(value)) {
    let parsed;
    try { parsed = new URL(value); } catch { return { ok: false, reason: 'That link is not a URL.' }; }
    if (parsed.protocol !== 'https:') {
      return { ok: false, reason: 'That link is not https. This page is, so the browser would refuse to fetch the model from it.' };
    }
    if (!/\.gguf(\?|#|$)/i.test(parsed.pathname + parsed.search + parsed.hash)) {
      return { ok: false, reason: 'That link does not end in .gguf, so it is not a model file this can load.' };
    }
    return { ok: true, kind: 'url', value: parsed.toString(), name: parsed.pathname.split('/').filter(Boolean).pop() || 'your model' };
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(value)) {
    return { ok: true, kind: 'repo', value, name: value.split('/').pop() };
  }
  return {
    ok: false,
    reason: 'That is neither a repository id like "bartowski/Llama-3.2-1B-Instruct-GGUF" nor an https link to a .gguf file.'
  };
}

/**
 * The pasted model as a row, or null.
 *
 * Built rather than stored: the row is derived from one string, so there is no
 * second copy of it to fall out of step, and clearing the preference removes the
 * model completely. It carries no `evidence` and no `ggufMB`, because both of those
 * are claims this kitchen measures — a pasted model has been priced by nobody. An
 * unknown size is not treated as a small one: `estBytes` comes out 0 and the
 * "does not fit this device" warning stays quiet rather than guessing.
 *
 * `kind` is `browser` and not something new. That is what makes the fallback chain
 * need no special case: the ONNX attempts look the id up in `TEXT_MODELS`, do not
 * find it, and skip themselves, so WLlama carries the model and the shipped
 * fallbacks stay behind it exactly as they are for any other row.
 */
export function getCustomTextModel() {
  const parsed = parseCustomGgufInput(readPref(KEY_CUSTOM_GGUF, ''));
  if (!parsed.ok) return null;
  return {
    id: CUSTOM_TEXT_MODEL_ID,
    label: parsed.name.replace(/\.gguf$/i, ''),
    badge: parsed.kind === 'url' ? 'Your link · loaded as-is' : 'Your repo · quants resolved',
    kind: 'browser',
    pasted: true,
    hfGgufRepo: parsed.kind === 'repo' ? parsed.value : null,
    ggufUrl: parsed.kind === 'url' ? parsed.value : null,
    ggufMB: null,
    desc: parsed.kind === 'url'
      ? `Loaded straight from ${parsed.value}. Nothing about it is known here — not its size, not its quants.`
      : `Resolved from the Hugging Face repository ${parsed.value}, using the quants this kitchen prefers.`
  };
}

/** Saves a pasted model. Returns the reason rather than throwing, because the box is in a form. */
export function setCustomTextModel(raw) {
  const parsed = parseCustomGgufInput(raw);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  writePref(KEY_CUSTOM_GGUF, parsed.value);
  return { ok: true, reason: '', model: getCustomTextModel() };
}

/**
 * Removes it, and hands the picker back to a model that exists.
 *
 * The stored preference is not left pointing at the row that just went: a selection
 * that names nothing is corrected on the next read anyway, but correcting it here
 * means the picker redraws with something selected rather than with a gap.
 */
export function clearCustomTextModel() {
  writePref(KEY_CUSTOM_GGUF, '');
  if (readPref(KEY_TEXT, '') === CUSTOM_TEXT_MODEL_ID) writePref(KEY_TEXT, DEFAULT_TEXT_MODEL_ID);
}

/**
 * The list a stored selection is validated against: what this page offers, then the
 * model somebody picked or pasted if there is one.
 *
 * Nothing draws this. There is no model picker to draw it into since 1.4.7: a model is
 * chosen by searching Hugging Face in Waffle AI, and the twelve models in the table are
 * a catalogue — what a deploy prices, what the pre-cache panel can put on a device, and
 * what the runtime falls back to. This list survives for one reason, and it is an
 * important one: `getSelectedTextModel()` checks a stored id against it, so a model
 * chosen in another browser, or before a cache was cleared, is still honoured rather
 * than quietly traded for the default.
 *
 * Kept apart from `offeredTextModels()` on purpose, and the reason is a deploy.
 * `allOfferedTextModels()` is what `scripts/fetch-model.mjs` prices and downloads, so
 * a model one visitor pasted must never reach it — a CI job cannot download a
 * repository id that lives in somebody's localStorage, and should not try. The
 * shipped menu stays exactly the shipped menu; this is the shipped menu plus one row
 * that only this browser has.
 */
export function menuTextModels(models = TEXT_MODELS) {
  const offered = offeredTextModels(models);
  const custom = getCustomTextModel();
  return custom ? [...offered, custom] : offered;
}

export function getSelectedTextModel() {
  const saved = readPref(KEY_TEXT, DEFAULT_TEXT_MODEL_ID);
  // Checked against the menu rather than the table: a preference stored for a
  // model 1.2 no longer offers must not be quietly honoured. The menu here includes
  // a pasted model, so that one is honoured too — and stops being honoured the
  // moment it is cleared, by the same check.
  return menuTextModels().some(m => m.id === saved) ? saved : DEFAULT_TEXT_MODEL_ID;
}
export function setSelectedTextModel(id) {
  if (menuTextModels().some(m => m.id === id)) writePref(KEY_TEXT, id);
}

/**
 * The chosen image model, stored as-is.
 *
 * Both of these used to clamp the id to a fixed pair — anything that was not
 * `sd-turbo` was written down and read back as `sdxs-512`. That pair was the
 * whole menu at the time, but it is what made a new menu impossible to select:
 * a tap on any other model stored a retired one. The menu lives in
 * waffle-image-gen.js, and `resolveImageModel()` there is what turns a stored id
 * into a model, including the retired and the unrecognised. This file does not
 * import it, so opening the chat does not pull in the image engine.
 */
export function getSelectedImageModel() {
  return readPref(KEY_IMAGE, 'klein-auto');
}
export function setSelectedImageModel(id) {
  if (id) writePref(KEY_IMAGE, String(id));
}

export function getSelectedExecutionMode() {
  const saved = readPref(KEY_EXEC, 'auto');
  return EXECUTION_MODES.some(m => m.id === saved) ? saved : 'auto';
}
export function setSelectedExecutionMode(id) {
  if (EXECUTION_MODES.some(m => m.id === id)) writePref(KEY_EXEC, id);
}

export function getSelectedQuantPreset() {
  const saved = readPref(KEY_QUANT, 'compact');
  return QUANT_PRESETS.some(q => q.id === saved) ? saved : 'compact';
}
export function setSelectedQuantPreset(id) {
  if (QUANT_PRESETS.some(q => q.id === id)) writePref(KEY_QUANT, id);
}

/**
 * Whether an agent's turn goes to a key of your own when one is saved.
 *
 * On by default, and the reason is a measured failure rather than a preference. A
 * persona is up to 1200 characters of instructions on top of the kitchen's own identity
 * and house rules, and the models this device can carry are small: the smallest on the
 * menu is 320 MB. Holding a name, a manner and a list of rules at once is the first thing
 * a model that size stops doing, and what comes back is a reply that ignores the persona
 * it was just given — which reads to the person who wrote it as the feature not working.
 *
 * So an agent turn asks the key that was last answering, if there is one. Only that: with
 * no key saved, or with one saved but never used, nothing changes and the agent runs on
 * this device exactly as it did before. It never invents a provider, never picks a model
 * nobody chose, and never sends anything anywhere a message from this kitchen was not
 * already going.
 *
 * It is a switch because it is a privacy decision and not everybody's. Somebody who has
 * handed the kitchen back to its own models on purpose may want that to hold for agents
 * too, and the setting says so in the panel where the instructions are written rather
 * than only working.
 */
export function getAgentsUseKey() {
  return readPref(KEY_AGENTS_USE_KEY, 'true') !== 'false';
}
export function setAgentsUseKey(v) {
  writePref(KEY_AGENTS_USE_KEY, v ? 'true' : 'false');
}

export function getSmartPromptEnabled() {
  return readPref(KEY_SMART, 'true') !== 'false';
}
export function setSmartPromptEnabled(v) {
  writePref(KEY_SMART, v ? 'true' : 'false');
}

/**
 * The second engine, switched on by hand.
 *
 * Off by default, and that is not the mistake the WLlama batch switch was. That one
 * defaulted to off for a behaviour everybody should have had, so a stored `false` kept
 * throttling the device that set it long after the code had moved on — and the fix was to
 * delete the switch rather than default it. This one is off because the thing it turns on
 * is not ready: a 0.x engine that runs twenty models, none of them on the menu, in the
 * backup kitchen only, and never yet run by anybody who wrote this. A switch that is off
 * until the thing behind it is finished is what a switch is for.
 *
 * It reads `'true'` rather than `!== 'false'`, so a value this kitchen did not write —
 * an older build's, or a hand-edited one — leaves the engine off.
 */
export function getWebgllmEnabled() {
  return readPref(KEY_WEBGLLM, 'false') === 'true';
}
export function setWebgllmEnabled(v) {
  writePref(KEY_WEBGLLM, v ? 'true' : 'false');
}

/** What llama.cpp ships with, per path: 256 tokens a pass on WebGPU, 128 on the CPU. */
export const WLLAMA_SHIPPED_BATCH = { gpu: 256, cpu: 128 };

/** How much bigger this kitchen asks for, and has since the switch was removed. */
export const WLLAMA_BATCH_TIMES = 4;

/**
 * The prompt-processing batch size handed to llama.cpp as `n_batch`.
 *
 * `n_batch` is how many prompt tokens the loader evaluates in one pass. Bigger batches
 * mean fewer passes over a long prompt, so the first generated token arrives sooner;
 * they also mean a bigger working set inside the same WASM heap.
 *
 * It used to sit behind a switch labelled experimental, in a settings panel only the
 * Backup Kitchen drew, and it shipped off. That made it a setting almost nobody knew
 * existed, holding back every device that could have taken it, and the reason given for
 * holding it back — battery — is not a reason this kitchen gets to assume: a phone that
 * is plugged in, a laptop, a desktop and a tablet with good thermal headroom are most of
 * the people here, and none of them asked to be throttled. So the bigger batch is what
 * everybody gets and there is no button.
 *
 * What keeps that safe is not the number, it is the retry: a load that the bigger batch
 * broke is attempted again with the shipped one, in the same turn, with no decision asked
 * of anybody. `boosted` is that second attempt, and it is a parameter rather than a
 * preference so that nothing outside the loader can leave it down.
 *
 * `n_ctx` was deliberately not part of this, for a good reason: the context window is the
 * number every fit check in this file budgets against, and the reliability tests prove
 * prompt+reply still fit inside it, so enlarging it in one place would quietly invalidate
 * the other. That reason holds and the exception below is written against it — the ceiling
 * was not a design choice somebody forgot, it was a guard, and the guard is what a visitor
 * hits when they ask for a long answer.
 *
 * What changed is the cost of the guard. A reply cut at 520 tokens does not look like a
 * limit, it looks like a broken model: the reported turn ended inside an unclosed
 * ```python fence, with the Copy and Save buttons rendering inside it. So the ceiling moved
 * and the window moved with it, and both are clamped by the same device memory the loader
 * already consults, because the KV cache is paid per token of window rather than per token
 * used — a phone that asked for sixteen thousand tokens is charged for them whether or not
 * the conversation ever gets that long.
 */
export function wllamaBatch(gpu, boosted = true) {
  const shipped = gpu ? WLLAMA_SHIPPED_BATCH.gpu : WLLAMA_SHIPPED_BATCH.cpu;
  return boosted ? shipped * WLLAMA_BATCH_TIMES : shipped;
}

export function getAiTemperature() {
  const n = parseFloat(readPref('bite-ai-temp', '0.7'));
  return Number.isFinite(n) ? Math.max(0, Math.min(1.5, Math.round(n * 20) / 20)) : 0.7;
}
export function setAiTemperature(v) {
  const n = Math.max(0, Math.min(1.5, Math.round(Number(v) * 20) / 20));
  writePref('bite-ai-temp', Number.isFinite(n) ? n.toFixed(2) : '0.70');
}

export function isTempUnlocked() {
  return readPref('bite-ai-temp-unlocked', 'false') === 'true';
}
export function setTempUnlocked(v) {
  writePref('bite-ai-temp-unlocked', v ? 'true' : 'false');
}

/**
 * The same unlock, named for what it has guarded since 1.3.2.
 *
 * The temperature slider was the only control behind this flag, so the flag was
 * named after it. It now guards the whole sampling row and the fallback order,
 * and a caller reading `isTempUnlocked()` before drawing a top-p slider is
 * reading a name that no longer says what it does. The name reads the same
 * stored value, so an unlock earned before 1.3.2 still unlocks everything.
 *
 * Only the reader has a second name. The write stays `setTempUnlocked()`: the
 * setter alias was called by nothing, not even a test, and an alias nothing calls
 * is not an API — it is a second way to unlock the power controls from a place
 * nobody has read.
 */
export function isPowerUnlocked() {
  return isTempUnlocked();
}

/* ---------------------------------------------------------------------------
 * Sampling controls beyond temperature.
 *
 * Until 1.3.2 the kitchen sent exactly two sampling numbers on any turn:
 * `temperature` and `do_sample`, both derived from the one temperature slider.
 * Every other knob was left at whatever the engine's own default is, and there
 * was no way to change it — which is a small thing for a chat toy and a real
 * thing for the failure this kitchen actually has: a model looping, or going
 * silent, on a device that cannot afford to re-roll it.
 *
 * The rule for every control below is that **an untouched control sends
 * nothing**. Each one is stored as an empty string until somebody moves it, and
 * the builders omit it entirely at that point, so the params on the wire for a
 * visitor who never opened this section are byte-for-byte what they were before
 * it existed. A power control that quietly changes the default is not a power
 * control, it is a setting change nobody asked for.
 *
 * What each engine accepts, because they do not accept the same list:
 *   WLlama  — the whole options object is JSON-serialised into `data_json` and
 *             handed to llama.cpp's completion API, so any field llama.cpp
 *             names is reachable. `max_tokens`, `temperature` and `seed` are
 *             named in WLlama's own shipped glue; `top_p`, `top_k`, `min_p` and
 *             `repeat_penalty` are not named there but travel through all the
 *             same way, since the only whitelist in that code path is the one
 *             around the speech-recognition branch.
 *   transformers.js — `top_p`, `top_k`, `repetition_penalty` and `seed`. It has
 *             no `min_p`, so min-p is dropped on that path rather than renamed
 *             into a number that means something else.
 * ------------------------------------------------------------------------ */
const KEY_TOP_P = 'bite-ai-top-p';
const KEY_TOP_K = 'bite-ai-top-k';
const KEY_MIN_P = 'bite-ai-min-p';
const KEY_REPEAT_PENALTY = 'bite-ai-repeat-penalty';
const KEY_SEED = 'bite-ai-seed';
const KEY_REPLY_TOKENS = 'bite-ai-reply-tokens';
const KEY_CONTEXT_TOKENS = 'bite-ai-context-tokens';

const SAMPLING_KEYS = {
  topP: KEY_TOP_P,
  topK: KEY_TOP_K,
  minP: KEY_MIN_P,
  repeatPenalty: KEY_REPEAT_PENALTY,
  seed: KEY_SEED,
  replyTokens: KEY_REPLY_TOKENS,
  contextTokens: KEY_CONTEXT_TOKENS
};

/**
 * What the settings row draws, and the only list of controls that exists.
 * `onnxKey: null` means the transformers.js path cannot take it, so the value is
 * carried but not sent there — and `describeSampling()` says so rather than
 * implying a number reached an engine that ignores it.
 */
export const SAMPLING_CONTROLS = [
  {
    field: 'topP', label: 'Top-p (nucleus)', min: 0.05, max: 1, step: 0.05, digits: 2,
    wllamaKey: 'top_p', onnxKey: 'top_p',
    hint: 'Keep the fewest words whose probabilities add up to this. Lower is tighter, 1 is off.'
  },
  {
    field: 'topK', label: 'Top-k', min: 1, max: 200, step: 1, digits: 0,
    wllamaKey: 'top_k', onnxKey: 'top_k',
    hint: 'Consider only the k most likely next words. Small numbers stop a model wandering.'
  },
  {
    field: 'minP', label: 'Min-p', min: 0, max: 0.5, step: 0.01, digits: 2,
    wllamaKey: 'min_p', onnxKey: null,
    hint: 'Discard anything below this fraction of the best word. WLlama only — transformers.js has no min-p.'
  },
  {
    field: 'repeatPenalty', label: 'Repeat penalty', min: 1, max: 2, step: 0.05, digits: 2,
    wllamaKey: 'repeat_penalty', onnxKey: 'repetition_penalty',
    hint: 'Above 1 pushes a looping model off its loop. 1 is off.'
  },
  {
    field: 'seed', label: 'Seed', min: 0, max: 4294967295, step: 1, digits: 0,
    wllamaKey: 'seed', onnxKey: 'seed',
    hint: 'Same seed, same prompt, same reply — for comparing two settings honestly.'
  },
  {
    field: 'replyTokens', label: 'Reply token budget', min: 64, max: 8192, step: 64, digits: 0,
    wllamaKey: 'max_tokens', onnxKey: 'max_new_tokens',
    hint: 'How long a reply may get before it is cut. The context window still clamps it \u2014 '
      + 'raise that too if the answer keeps stopping in the middle.'
  },
  {
    // Not a sampling field: nothing takes it per request. It is the window the weights are
    // loaded with, which is why it says so in the hint rather than pretending otherwise.
    field: 'contextTokens', label: 'Context window', min: 512, max: 16384, step: 512, digits: 0,
    wllamaKey: null, onnxKey: null, atLoad: true,
    hint: 'Prompt and reply share this. WLlama asks for it when a model is next loaded; the other '
      + 'local engines use it on every turn. Clamped by the device \u2014 a big window costs memory '
      + 'before it costs a single token.'
  }
];

/** The hardest ceiling this file will accept for a window, whatever a slider says. */
export const CONTEXT_CEILING_TOKENS = 16384;

/** What a device that declines to say anything about its memory is assumed to hold. */
export const CONTEXT_UNKNOWN_MEMORY_GB = 4;

/**
 * The context window to ask a runtime for: the visitor's number, or this engine's shipped one.
 *
 * Every fit check in this file budgets against the value this returns, so there is exactly one
 * place where a window is decided \u2014 which is the opposite of how `n_ctx` used to work, where
 * two constants were read directly by the loader and by the fitter and no clamp could tell the
 * difference between them.
 *
 * `deviceMemoryGB` is the coarse number `navigator.deviceMemory` reports, capped at 8 and
 * absent entirely on iOS, Safari and a lot of Huawei devices. Absent is treated as a 4 GB
 * device rather than as an unlimited one, because the failure mode is asymmetric: guessing low
 * costs somebody a shorter answer, guessing high costs a WASM heap that dies on load with the
 * weights already downloaded. A visitor on a desktop who wants the whole ceiling says so in the
 * same place they said they wanted a long reply, and the hint tells them what the number buys.
 */
export function contextWindowFor(shipped, { deviceMemoryGB = 0 } = {}) {
  const asked = getAiSampling().contextTokens;
  const base = Math.max(256, Math.floor(Number(shipped) || 1024));
  let want = asked === null ? base : Math.max(256, Math.min(CONTEXT_CEILING_TOKENS, Math.round(asked)));
  const memGB = Number(deviceMemoryGB) > 0 ? Number(deviceMemoryGB) : 0;
  // Roughly one GB of headroom per thousand tokens of window, and never below the engine's
  // own shipped number: a small device that was fine with 1024 yesterday is not made worse by
  // a control it never touched.
  const affordable = Math.max(base, Math.floor(memGB > 0 ? memGB : CONTEXT_UNKNOWN_MEMORY_GB) * 1024);
  want = Math.min(want, affordable);
  return want;
}

/** The coarse memory figure, for the engines that are not handed a diagnostic bundle. */
function deviceMemoryGB() {
  return typeof navigator !== 'undefined' && Number(navigator.deviceMemory) > 0
    ? Number(navigator.deviceMemory)
    : 0;
}

function readNumPref(key, lo, hi) {
  const raw = readPref(key, '');
  if (raw === '' || raw === null || raw === undefined) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(lo, Math.min(hi, n));
}

/** Every control, as stored. `null` means "not set, send nothing". */
export function getAiSampling() {
  const out = {};
  for (const c of SAMPLING_CONTROLS) out[c.field] = readNumPref(SAMPLING_KEYS[c.field], c.min, c.max);
  return out;
}

export function setAiSamplingField(field, value) {
  const c = SAMPLING_CONTROLS.find(x => x.field === field);
  if (!c) return false;
  const key = SAMPLING_KEYS[field];
  if (value === null || value === '' || value === undefined || !Number.isFinite(Number(value))) {
    writePref(key, '');
    return true;
  }
  const n = Math.max(c.min, Math.min(c.max, Number(value)));
  writePref(key, c.digits === 0 ? String(Math.round(n)) : n.toFixed(c.digits));
  return true;
}

/** How many controls somebody has actually moved. 0 means the engine defaults. */
export function samplingTouchedCount() {
  return SAMPLING_CONTROLS.filter(c => getAiSampling()[c.field] !== null).length;
}

export function resetAiSampling() {
  for (const c of SAMPLING_CONTROLS) writePref(SAMPLING_KEYS[c.field], '');
}

/** The reply budget if one was set, otherwise the caller's own default. */
export function defaultReplyTokens(fallback) {
  const n = getAiSampling().replyTokens;
  return n === null ? fallback : n;
}

/** Fields for llama.cpp through WLlama. Omitted keys are never sent. */
export function samplingForWllama(temperature) {
  const s = getAiSampling();
  const p = { temperature: Math.max(0.1, temperature) };
  if (s.topP !== null) p.top_p = s.topP;
  if (s.topK !== null) p.top_k = Math.round(s.topK);
  if (s.minP !== null) p.min_p = s.minP;
  if (s.repeatPenalty !== null) p.repeat_penalty = s.repeatPenalty;
  if (s.seed !== null) p.seed = Math.round(s.seed);
  return p;
}

/** Fields for transformers.js. min-p has no equivalent there and is dropped. */
export function samplingForTransformers(temperature) {
  const s = getAiSampling();
  const p = { temperature: Math.max(0.1, temperature), do_sample: temperature > 0.15 };
  if (s.topP !== null) p.top_p = s.topP;
  if (s.topK !== null) p.top_k = Math.round(s.topK);
  if (s.repeatPenalty !== null) p.repetition_penalty = s.repeatPenalty;
  if (s.seed !== null) p.seed = Math.round(s.seed);
  return p;
}

/**
 * One log-safe string for what sampling was in force on a turn.
 *
 * It says `defaults` when nothing was touched, because writing the engine's own
 * defaults into the log would claim this kitchen chose them. And it says
 * `greedy:top_p/top_k_ignored` when the temperature is low enough that
 * `do_sample` is false — at that point a nucleus or top-k number is carried to
 * the engine and does nothing, and a log that printed it as though it applied is
 * how somebody spends an evening chasing a setting that was never live.
 */
export function describeSampling(temperature) {
  const s = getAiSampling();
  const parts = [];
  if (s.topP !== null) parts.push(`top_p=${s.topP}`);
  if (s.topK !== null) parts.push(`top_k=${Math.round(s.topK)}`);
  if (s.minP !== null) parts.push(`min_p=${s.minP}`);
  if (s.repeatPenalty !== null) parts.push(`repeat_penalty=${s.repeatPenalty}`);
  if (s.seed !== null) parts.push(`seed=${Math.round(s.seed)}`);
  if (s.replyTokens !== null) parts.push(`reply_tokens=${s.replyTokens}`);
  if (s.contextTokens !== null) parts.push(`n_ctx=${s.contextTokens}:at_load`);
  if (!parts.length) return 'defaults';
  const greedy = !(temperature > 0.15);
  const dead = greedy && (s.topP !== null || s.topK !== null || s.minP !== null);
  return parts.join(',') + (dead ? ',greedy:sampling_ignored' : '');
}

/* ---------------------------------------------------------------------------
 * Which runtime to fall back to, in the order the visitor wants.
 *
 * The chain has always been decided by the device: `rankBrowserAttempts()` read
 * the diagnostics and returned an order, and Settings could pick one runtime to
 * force but not rearrange the rest. That is the right default and it stays the
 * default. But the device facts have been wrong in this kitchen's own testing —
 * one session on this tablet reported a Maleoon 910 WebGPU adapter and the next
 * reported no adapter at all, with `wllamaGpuSafe=no` — and a person whose
 * browser cannot load a model should be able to say "try the GPU anyway" without
 * the kitchen arguing with them from a boolean measured in a different session.
 *
 * So a pinned step is attempted even when the device facts say it cannot work.
 * It is not silently dropped, and it is not silently believed either: the
 * attempt carries `forced`, and the log says `forced=yes`.
 * ------------------------------------------------------------------------ */
export const BROWSER_RUNTIME_STEPS = ['onnx-npu', 'onnx-webgpu', 'wllama-gpu', 'wllama-cpu', 'onnx-wasm'];

export const RUNTIME_STEP_LABELS = {
  'onnx-npu': 'ONNX · NPU (WebNN)',
  'onnx-webgpu': 'ONNX · WebGPU',
  'wllama-gpu': 'WLlama · WebGPU',
  'wllama-cpu': 'WLlama · CPU WASM',
  'onnx-wasm': 'ONNX · CPU WASM',
  // Labelled but deliberately absent from BROWSER_RUNTIME_STEPS, so the fallback-order
  // row cannot pin it: that row is drawn in both kitchens, and a rung the public kitchen
  // can never reach is a control that lies about what it controls. The label is here
  // because the attempt list and the log name their steps with it, and a step with no
  // label prints as its id.
  'webgllm': 'webgllm · WebGL 2'
};

const KEY_FALLBACK_ORDER = 'bite-ai-fallback-order';

/**
 * Unknown names are dropped, repeats are dropped, order is kept. A preference
 * written by a future version that knows a step this one does not must not break
 * the chain — it should just be ignored.
 */
export function sanitizeFallbackOrder(raw) {
  const out = [];
  for (const part of String(raw ?? '').split(',')) {
    const step = part.trim();
    if (BROWSER_RUNTIME_STEPS.includes(step) && !out.includes(step)) out.push(step);
  }
  return out;
}

export function getFallbackOrder() {
  return sanitizeFallbackOrder(readPref(KEY_FALLBACK_ORDER, ''));
}
export function setFallbackOrder(steps) {
  const clean = sanitizeFallbackOrder(Array.isArray(steps) ? steps.join(',') : steps);
  writePref(KEY_FALLBACK_ORDER, clean.join(','));
}
export function clearFallbackOrder() {
  writePref(KEY_FALLBACK_ORDER, '');
}
export function isFallbackOrderCustom() {
  return getFallbackOrder().length > 0;
}

/**
 * Whether this device can do a step at all, from the facts measured this
 * session. The two CPU steps are always available — whether the weights fit in
 * the WASM heap is a separate question the chain asks per model.
 */
export function runtimeStepAvailable(diag, step) {
  if (step === 'onnx-npu') return Boolean(diag?.webnnUsable);
  if (step === 'onnx-webgpu') return Boolean(diag?.hasWebGPU);
  if (step === 'wllama-gpu') return Boolean(diag?.wllamaGpuSafe);
  // False, and deliberately: this kitchen never asks the device whether it has WebGL 2 or
  // float render targets, so there is no device fact to agree with. `forced` means "the
  // step is in the chain because somebody put it there, not because the hardware said it
  // could run", which is exactly what a rung behind a hand-thrown switch is — and the log
  // saying `forced` tells the truth about why the attempt is happening. A probe that read
  // WebGL 2 and its float-target extension is what would turn this into a measurement, and
  // until one exists claiming availability would be a guess wearing a measurement's clothes.
  if (step === 'webgllm') return false;
  return step === 'wllama-cpu' || step === 'onnx-wasm';
}

/** Log-safe one-word description of the order in force. */
export function describeFallbackOrder(diag) {
  const order = rankBrowserAttempts(diag);
  return (isFallbackOrderCustom() ? 'manual:' : 'auto:') + order.join('>');
}

export const AI_DISCLAIMER_TEXT =
  'DISCLAIMER: You might not be able to enjoy local/browser AI smoothly in BiteSizedUtilities if you are on an iPhone below iOS 26, a Huawei or HarmonyOS tablet, an older phone/tablet, or a device that does not support WebGPU. Roughly 1 in 4 mobile devices lack WebGPU, which can cause browser AI models to crash, fail to load, or run slowly unless you have a capable device. Automatic fallbacks (WebGPU, WLlama, WASM CPU, and local server) are built in — you can adjust models and fallback mode in Settings. Huawei and HarmonyOS browsers are profiled rather than assumed: the kitchen reads ArkWeb and Huawei Browser and their Chromium baseline, checks for WebNN (the only web API that can reach an NPU, and one those browsers do not have), and orders the runtimes by what the device can really do — so a WebGPU adapter that Chromium on Android cannot honour is tried last instead of first.';

/**
 * The always-on warning, and the reason there are two.
 *
 * `AI_DISCLAIMER_TEXT` is 887 characters. It used to be printed in full in four
 * places at once — the Waffle AI header, the welcome bubble, Settings and the
 * English-cupboard popup — so opening the AI panel put roughly 1,774 characters of
 * disclaimer on screen before anybody had asked a question, and most of it was
 * about hardware the reader does not have.
 *
 * So the short line below is what stays visible: one sentence that says what local
 * AI means here (on this device, hardware-dependent, nothing uploaded, not
 * universal). The long text has not been cut — it moved behind the device pill,
 * where the device diagnostics already live, and it is the same wording word for
 * word. People who want the detail get all of it in one tap; people who do not are
 * not made to read past it every session.
 */
export const AI_WARNING_SHORT =
  'Waffle AI runs entirely on this device, so speed and quality depend on your hardware. Nothing you type is uploaded, and some devices cannot run it at all.';

/* ------------------------------------------------------------------ *
 * Platform profile — which browser this really is, and what that means
 * for the runtimes. Written for Huawei/HarmonyOS tablets, where the
 * answers are unusual and guessing them costs a failed model load.
 * ------------------------------------------------------------------ */

/**
 * Huawei documents ArkWeb's Chromium baseline per system version: 4.1–5.1 →
 * M114, 6.0/6.1 → M132, 7.0 → M144. HarmonyOS NEXT user agents often carry no
 * `Chrome/` token at all, so this mapping is the only way to know which web
 * platform the page is running on — and that decides what can be attempted.
 */
export function chromiumForArkWeb(arkWebVersion) {
  const major = Number(String(arkWebVersion || '').split('.')[0]);
  if (!Number.isFinite(major) || major <= 0) return null;
  if (major >= 7) return 144;
  if (major >= 6) return 132;
  if (major >= 4) return 114;
  return null;
}

/**
 * Chromium shipped WebGPU on desktop in 113 but on Android only from 144. An
 * adapter handed back before that on a phone or tablet is a software or
 * half-finished one, which is how a "WebGPU ready" device ends up hanging the
 * whole tab instead of answering.
 */
export const ANDROID_WEBGPU_CHROMIUM = 144;

/** The smallest WASM module that needs SIMD, so the answer comes from the engine. */
export function detectWasmSimd() {
  try {
    return WebAssembly.validate(new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11
    ]));
  } catch {
    return false;
  }
}

/**
 * Grade a WebGPU adapter instead of merely noticing one. On Android and
 * HarmonyOS an adapter can be handed back by a Chromium that cannot really
 * honour it (WebGPU reached Android in 144), and a runtime that trusts it does
 * not fail cleanly — it hangs. An unverifiable version counts as suspect too:
 * guessing "fine" is what puts a dead runtime first in the chain.
 */
/**
 * The operating systems the kitchen can be told about. A browser can hide or
 * rewrite its user agent — HarmonyOS ones often carry no version at all — so on
 * the backup build the visitor is simply asked, and the answer outranks the
 * guess. Detection still runs first: it fills in the browser version, the model
 * and the capabilities, which no amount of asking can supply.
 */
export const OS_CHOICES = [
  { id: 'android', label: 'Android', mobile: true },
  { id: 'ios', label: 'iOS', mobile: true },
  { id: 'ipados', label: 'iPadOS', mobile: true },
  { id: 'macos', label: 'macOS', mobile: false },
  { id: 'windows', label: 'Windows', mobile: false },
  { id: 'linux', label: 'Linux', mobile: false },
  { id: 'harmonyos', label: 'HarmonyOS', mobile: true }
];

const KEY_DECLARED_OS = 'bite-ai-declared-os';

export function getDeclaredOS() {
  const raw = readCachePref(KEY_DECLARED_OS, null);
  return OS_CHOICES.some(c => c.id === raw) ? raw : null;
}

export function setDeclaredOS(os) {
  const id = OS_CHOICES.some(c => c.id === os) ? os : null;
  if (id) writeCachePref(KEY_DECLARED_OS, id);
  else clearDeclaredOS();
  cachedDiag = null;   // the answer changes what the runtimes are, so re-measure
  return id;
}

export function clearDeclaredOS() {
  try { localStorage.removeItem(KEY_DECLARED_OS); } catch {}
  cachedDiag = null;
}

/**
 * Fold a declared OS into a measured profile. The declaration decides the
 * family (phone/tablet memory pressure, and whether a WebGPU adapter can be
 * believed); the user agent still decides the version.
 */
export function applyDeclaredOS(profile, declaredOS) {
  if (!declaredOS || !profile) return profile;
  const choice = OS_CHOICES.find(c => c.id === declaredOS);
  if (!choice) return profile;
  const out = { ...profile, declaredOS, platform: profile.platform };
  if (declaredOS === 'harmonyos') {
    if (out.platform === 'unknown' || out.platform === 'android') out.platform = 'harmony';
    out.isHuawei = true;
    out.isAndroid = true;
  } else if (declaredOS === 'android') {
    out.isAndroid = true;
    out.isIOS = false;
    if (out.platform === 'unknown') out.platform = 'android';
  } else if (declaredOS === 'ios' || declaredOS === 'ipados') {
    out.isIOS = true;
    out.isAndroid = false;
    if (out.platform === 'unknown') out.platform = 'ios';
  } else {
    out.isAndroid = false;
    out.isIOS = false;
    if (out.platform === 'unknown' || out.platform === 'harmony' || out.platform === 'huawei-android' || out.platform === 'android') out.platform = 'desktop';
  }
  if (choice.mobile && out.deviceType === 'desktop') out.deviceType = declaredOS === 'ipados' ? 'tablet' : 'phone';
  if (!choice.mobile) out.deviceType = 'desktop';
  return out;
}

export function gradeWebgpuAdapter({ hasWebGPU, profile }) {
  if (!hasWebGPU) return 'absent';
  if (!profile?.isAndroid) return 'verified';
  const major = profile.chromiumMajor;
  if (major === null || major === undefined || !Number.isFinite(major) || major < ANDROID_WEBGPU_CHROMIUM) return 'suspect';
  return 'verified';
}

/** Does this browser expose WebNN, the only web API that can reach an NPU? */
export function detectWebNN(nav) {
  const n = nav || (typeof navigator !== 'undefined' ? navigator : null);
  const ml = n?.ml;
  return Boolean(ml && typeof ml.createContext === 'function');
}

/**
 * Read a user agent into a platform profile. Pure and exported: the real user
 * agents this was written against are in tests/ai-huawei.test.js, so a rule can
 * be changed without guessing what a MatePad sends.
 */
/** Tokens that are part of the platform, never a device model. */
const NOT_A_MODEL = /^(android|openharmony|harmonyos|harmony\d|hmscore|gmscore|build|linux|mobile|tablet|phone|safari|applewebkit|k|wv|hm5|deviceType)/i;

/**
 * Pull a device name out of a user agent, or return null rather than guess.
 * Huawei names its hardware two ways — a marketing name ("HUAWEI MatePad Pro")
 * and a model code ("CTR-LX3", "VYG-AL30") — and HarmonyOS pads both with
 * platform tokens that must not be mistaken for the device.
 */
export function deviceModelFrom(ua) {
  const s = String(ua || '');
  const candidates = [
    /;\s*(HUAWEI [^;)]+?)(?:\s+Build\/[^;)]*)?\s*[;)]/i,
    /;\s*((?:MatePad|MateBook|Mate|P|Nova|MediaPad|Honor)[^;)]*?)(?:\s+Build\/[^;)]*)?\s*[;)]/i,
    /(?:\(|;)\s*([A-Z]{2,4}-[A-Z0-9]{2,6})\s*(?:Build\/|[;)])/
  ];
  for (const re of candidates) {
    const m = s.match(re);
    const value = m?.[1]?.trim();
    if (value && value.length > 2 && value.length < 48 && !NOT_A_MODEL.test(value)) return value;
  }
  return null;
}

export function parsePlatformProfile(ua) {
  const s = String(ua || '');
  const grab = re => { const m = s.match(re); return m ? m[1] : null; };

  const arkWebVersion = grab(/ArkWeb\/([\d.]+)/i);
  const huaweiBrowserVersion = grab(/HuaweiBrowser\/([\d.]+)/i);
  const hmsCoreVersion = grab(/HMSCore[\s/]([\d.]+)/i);
  const harmonyVersion = grab(/(?:OpenHarmony|HarmonyOS)\s*([\d.]+)/i);
  // Some Huawei builds drop the `Chrome/` token and print the engine version
  // bare just before `HuaweiBrowser/` — that number is the Chromium baseline.
  const chromeToken = Number(grab(/Chrome\/(\d+)/i))
    || Number(grab(/(?:AppleWebKit\/[\d.]+ \(KHTML, like Gecko\)\s+)?(\d{2,3})\.\d+\.\d+\.\d+\s+HuaweiBrowser/i))
    || null;
  const isHuawei = /HUAWEI|HarmonyOS|OpenHarmony|ArkWeb|HuaweiBrowser|HMSCore|EMUI/i.test(s);
  const isIOS = /iPhone|iPad|iPod/i.test(s);
  const isAndroid = /Android/i.test(s) || /OpenHarmony|HarmonyOS/i.test(s);

  let platform = 'unknown';
  if (arkWebVersion || harmonyVersion) platform = 'harmony';
  else if (isHuawei && isAndroid) platform = 'huawei-android';
  else if (isIOS) platform = 'ios';
  else if (isAndroid) platform = 'android';
  else if (chromeToken || /Safari|Firefox|Edg/i.test(s)) platform = 'desktop';

  // No Chrome token (HarmonyOS NEXT often sends none) → Huawei's own mapping.
  const chromiumMajor = chromeToken ?? chromiumForArkWeb(arkWebVersion);
  const chromiumSource = chromeToken ? 'user-agent' : (arkWebVersion ? 'arkweb-mapping' : null);

  let deviceType = 'desktop';
  if (/DeviceType\/TV/i.test(s)) deviceType = 'tv';
  else if (/iPad/i.test(s)) deviceType = 'tablet';
  else if (/iPhone|iPod/i.test(s)) deviceType = 'phone';
  else if (/\(\s*(?:Tablet|Phone)\s*;/i.test(s)) deviceType = /\(\s*Tablet\s*;/i.test(s) ? 'tablet' : 'phone';
  else if (/Tablet/i.test(s)) deviceType = 'tablet';
  else if (/Mobile/i.test(s)) deviceType = 'phone';
  else if (isAndroid) deviceType = 'tablet';

  const deviceModel = deviceModelFrom(s);

  return {
    platform,
    isHuawei,
    isIOS,
    isAndroid,
    harmonyVersion,
    arkWebVersion,
    huaweiBrowserVersion,
    hmsCoreVersion,
    chromiumMajor,
    chromiumSource,
    deviceType,
    deviceModel: deviceModel ? deviceModel.trim() : null
  };
}

/** One line naming the browser, for a pill, a report or a support message. */
export function platformLabelFor(profile) {
  if (!profile) return '';
  const bits = [];
  if (profile.platform === 'harmony') {
    bits.push(`HarmonyOS${profile.harmonyVersion ? ` ${profile.harmonyVersion}` : ''}`);
    if (profile.huaweiBrowserVersion) bits.push(`Huawei Browser ${profile.huaweiBrowserVersion}`);
    if (profile.arkWebVersion) bits.push(`ArkWeb ${profile.arkWebVersion}`);
  } else if (profile.platform === 'huawei-android') {
    bits.push(`Huawei on Android${profile.huaweiBrowserVersion ? ` · Huawei Browser ${profile.huaweiBrowserVersion}` : ''}`);
    if (profile.hmsCoreVersion) bits.push(`HMS Core ${profile.hmsCoreVersion}`);
  } else if (profile.platform === 'ios') {
    bits.push('iOS');
  } else if (profile.platform === 'android') {
    bits.push('Android');
  } else if (profile.platform === 'desktop') {
    bits.push('Desktop browser');
  } else {
    bits.push('Unknown platform');
  }
  if (profile.chromiumMajor) bits.push(`Chromium ${profile.chromiumMajor}${profile.chromiumSource === 'arkweb-mapping' ? ' (from the ArkWeb version)' : ''}`);
  if (profile.deviceModel) bits.push(profile.deviceModel);
  if (profile.deviceType && profile.deviceType !== 'desktop') bits.push(profile.deviceType);
  return bits.join(' · ');
}

/**
 * The ONNX WebNN provider lives in onnxruntime-web's JSPI build
 * (`ort-wasm-simd-threaded.jspi.wasm`, ~18 MB). It is not shipped by default
 * because no phone or tablet browser exposes WebNN — Chrome's is a desktop
 * origin trial with Android excluded — so those bytes would be dead weight for
 * every visitor. `WAFFLE_WEBNN=1 npm run build` ships them, and then the NPU
 * path switches on by itself wherever `navigator.ml` exists.
 */
const WEBNN_RUNTIME_SHIPPED = (() => {
  try {
    // No optional chaining here on purpose: Vite's `define` replaces this exact
    // expression at build time, and `import.meta.env?.X` would not match it, so
    // a WAFFLE_WEBNN=1 build would silently ship the runtime and never use it.
    // Outside a bundler `import.meta.env` is undefined and the throw is caught.
    return String(import.meta.env.WAFFLE_WEBNN || '') === '1';
  } catch {
    return false;
  }
})();

export function isWebnnRuntimeShipped() {
  return WEBNN_RUNTIME_SHIPPED;
}

let cachedDiag = null;

// Bytes a single WebAssembly heap can realistically hold on this device.
// llama.cpp needs roughly: model weights + KV cache + compute buffers, and the
// browser tab needs its own room on top of that. Over-committing here is what
// makes a model "download perfectly" and then die during load/generation.
export function estimateWasmBudgetBytes({ hasWebGPU, gpuHoldsWeights, deviceMemoryGB, memoryTightPlatform = false }) {
  // "An adapter exists" and "the GPU will hold the weights" are two different
  // facts, and conflating them is what made a 2400 MB model look like it had no
  // room on a machine with 8 GB of RAM. llama.cpp's WebGPU backend needs
  // shader-f16 (ngxson/wllama#241), so an adapter can be verified, correctly
  // named, and still useless for chat -- while this function returned the
  // budget for a heap that only ever holds scratch. Callers that genuinely
  // only know an adapter exists still get that assumption; the diagnostics
  // below pass the fact they actually established.
  const onGpu = gpuHoldsWeights ?? Boolean(hasWebGPU);
  if (onGpu) {
    // Weights live in GPU memory, the wasm heap only holds scratch buffers.
    return 2 * 1024 ** 3;
  }
  // navigator.deviceMemory is coarse, capped at 8, and absent on most Huawei and
  // HarmonyOS browsers — so assume 4 when unknown. Phones and tablets kill a tab
  // whose heap grows into the system's way long before the desktop limit, which
  // is the "it downloaded fine and then died" failure; a model that fits beats a
  // bigger one that gets the tab reaped.
  const reportedGB = Number(deviceMemoryGB) > 0 ? Number(deviceMemoryGB) : 4;
  const usableGB = memoryTightPlatform
    ? Math.max(0.7, Math.min(reportedGB * 0.35, 1.8))
    : Math.max(0.9, Math.min(reportedGB * 0.45, 2.6));
  return Math.floor(usableGB * 1024 ** 3);
}

export async function detectDeviceDiagnostics() {
  if (cachedDiag) return cachedDiag;
  let hasWebGPU = false;
  let hasF16 = false;
  let adapterName = '';
  let adapterFeatures = [];
  let adapterLimits = null;

  if (typeof navigator !== 'undefined' && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        hasWebGPU = true;
        hasF16 = Boolean(adapter.features?.has('shader-f16'));
        // Keep every field the browser offers: on a MatePad this is the only
        // place a visitor ever sees "Maleoon 910" named, which is the difference
        // between "the GPU was tried" and "the GPU was found".
        const info = adapter.info || {};
        adapterName = info.description
          || [info.architecture, info.vendor].filter(Boolean).join(' ')
          || 'WebGPU Adapter';
        // One boolean cannot carry this diagnosis. "No shader-f16" is equally
        // consistent with a driver that has FP16 and a browser that never
        // surfaced it, and with a translated or software adapter that has
        // nothing at all " and those two have opposite answers. The full
        // feature set, and the limits that say whether this is real hardware,
        // are what tell them apart, so they are recorded instead of being
        // summarised into the one bit that started the argument.
        try { adapterFeatures = [...(adapter.features || [])].sort(); } catch { adapterFeatures = []; }
        try {
          const L = adapter.limits || {};
          adapterLimits = {
            maxBufferSize: L.maxBufferSize ?? null,
            maxStorageBufferBindingSize: L.maxStorageBufferBindingSize ?? null,
            maxComputeWorkgroupSizeX: L.maxComputeWorkgroupSizeX ?? null,
            maxBindGroups: L.maxBindGroups ?? null,
            maxTextureDimension2D: L.maxTextureDimension2D ?? null
          };
        } catch { adapterLimits = null; }
      }
    } catch {}
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const declaredOS = getDeclaredOS();
  const platform = applyDeclaredOS(parsePlatformProfile(ua), declaredOS);
  const isIOS = platform.isIOS;
  const iosMatch = ua.match(/OS (\d+)[._]/i);
  const iosMajor = isIOS && iosMatch ? parseInt(iosMatch[1], 10) : null;
  const isOldIOS = Boolean(isIOS && iosMajor !== null && iosMajor < 26);
  const deviceMemoryGB = typeof navigator !== 'undefined' && navigator.deviceMemory ? navigator.deviceMemory : null;
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : null;

  // Static hosts (GitHub Pages, Netlify, S3, …) cannot send COOP/COEP, so there
  // is no SharedArrayBuffer and no multi-threaded WASM. Everything has to run
  // single-threaded on the CPU or on the GPU.
  const isCrossOriginIsolated = Boolean(typeof globalThis !== 'undefined' && globalThis.crossOriginIsolated);
  const hasSharedArrayBuffer = typeof SharedArrayBuffer !== 'undefined';
  const canThread = isCrossOriginIsolated && hasSharedArrayBuffer;
  // wllama picks its fast (JSPI + memory64) build from these two flags.
  const hasJSPI = typeof WebAssembly !== 'undefined' && Boolean(WebAssembly.Suspending);
  let hasMem64 = false;
  try {
    // eslint-disable-next-line no-new
    new WebAssembly.Memory({ address: 'i64', initial: 1n });
    hasMem64 = true;
  } catch {}
  const wllamaUsesCompat = !hasJSPI || !hasMem64;
  const hasOPFS = typeof navigator !== 'undefined' && Boolean(navigator.storage?.getDirectory);
  const hasWasmSimd = detectWasmSimd();

  // WebNN is the only web API that reaches an NPU — the Kirin one included.
  // Chrome's implementation is a desktop origin trial (M147+) with Android
  // excluded, and ArkWeb/Huawei Browser does not ship it, so on a MatePad this
  // is false and the NPU simply cannot be addressed from a web page. The
  // provider also lives in onnxruntime-web's JSPI build, which is ~18 MB this
  // app does not ship by default (WAFFLE_WEBNN=1 does), so "available" means all
  // three: the API, the JSPI engine feature and the runtime.
  const hasWebNN = detectWebNN();
  const webnnUsable = Boolean(hasWebNN && hasJSPI && WEBNN_RUNTIME_SHIPPED);
  let npuNote;
  if (webnnUsable) {
    npuNote = 'WebNN is available, so the ONNX runtimes will ask for the NPU first.';
  } else if (hasWebNN && !WEBNN_RUNTIME_SHIPPED) {
    npuNote = 'This browser exposes WebNN, but this build ships no WebNN runtime — rebuild with WAFFLE_WEBNN=1 to use the NPU.';
  } else if (hasWebNN && !hasJSPI) {
    npuNote = 'This browser exposes WebNN but no JSPI, which the ONNX WebNN provider needs; the NPU stays unused.';
  } else {
    npuNote = platform.isHuawei
      ? 'No WebNN here (navigator.ml is absent), so the NPU — the Kirin one included — cannot be reached from a web page at all. It needs a native HarmonyOS app; a browser can only use the CPU and the GPU.'
      : 'No WebNN in this browser (navigator.ml is absent), so no NPU is available — inference runs on the CPU, or the GPU when WebGPU works.';
  }

  // An adapter on Android/HarmonyOS Chromium older than 144 is not proof of a
  // working WebGPU, so it is tried *after* the CPU runtimes rather than first:
  // a suspect adapter that hangs costs the whole attempt chain, while a CPU
  // model that answers is still an answer.
  const gpuTrustLevel = gradeWebgpuAdapter({ hasWebGPU, profile: platform });
  // "Prefer the GPU" means "do not distrust it": with no adapter at all there is
  // nothing to order, and only a suspect one changes the chain.
  // A suspect adapter used to mean "CPU first", and on a MatePad that meant the
  // Maleoon 910 was tried last — behind two CPU runtimes — on the one device in
  // this kitchen whose GPU is worth reaching. ArkWeb reports Chromium versions
  // that are not real Chrome releases, so no user agent can ever *verify* that
  // adapter; refusing to use it is not caution, it is giving up. So on Huawei
  // hardware an adapter that exists is an adapter we try first, with the CPU
  // steps kept behind it exactly as they were, the stall guard still armed, and
  // the WebGPU poisoning on a GPU-shaped abort still in place.
  //
  // Everywhere else a suspect adapter still means CPU first: an old Android
  // Chrome can hang the tab rather than fail cleanly, and nobody has asked for
  // that trade there. gpuTrustLevel keeps reporting 'suspect' and hasRisk keeps
  // firing, because "we are trying it" is not the same claim as "we checked it".
  const gpuPreferred = gpuTrustLevel !== 'suspect' || Boolean(hasWebGPU && platform.isHuawei);
  // Declared iPadOS/iOS counts as memory-tight too: mobile Safari and ArkWeb
  // both reap a big WASM heap, and neither says so in the user agent.
  const memoryTightPlatform = Boolean((platform.isAndroid || platform.isIOS) && !hasWebGPU);

  let storageQuotaMB = null;
  let storageUsageMB = null;
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota) storageQuotaMB = Math.round(est.quota / 1024 ** 2);
    if (est?.usage) storageUsageMB = Math.round(est.usage / 1024 ** 2);
  } catch {}

  // llama.cpp's WebGPU backend hard-aborts the whole module when the adapter
  // lacks shader-f16 (ngxson/wllama#241), so GPU offload is only safe with it.
  const wllamaGpuSafe = Boolean(hasWebGPU && hasF16);
  const wasmBudgetBytes = estimateWasmBudgetBytes({ hasWebGPU, gpuHoldsWeights: wllamaGpuSafe, deviceMemoryGB, memoryTightPlatform });

  const hasRisk = !hasWebGPU || isOldIOS || gpuTrustLevel === 'suspect' || !hasWasmSimd
    || (deviceMemoryGB !== null && deviceMemoryGB < 4);

  let summaryLabel = hasWebGPU
    ? `WebGPU Ready${hasF16 ? ' (FP16 exposed)' : ' · this browser exposes no FP16 → CPU offload'}`
    : 'WebGPU Unavailable — CPU WASM Fallback';
  if (isOldIOS) summaryLabel = `iOS ${iosMajor} (< iOS 26) — WebGPU/Memory Risk`;
  else if (gpuTrustLevel === 'suspect') {
    // The label has to agree with the order the chain actually runs in, or the
    // note contradicts the evidence it is sitting on top of.
    summaryLabel = gpuPreferred
      ? `WebGPU unverified on Chromium ${platform.chromiumMajor} — trying the GPU first, CPU behind it`
      : `WebGPU present but unverified on Chromium ${platform.chromiumMajor} — CPU first`;
  }
  if (!hasWasmSimd) summaryLabel = ' · no WASM SIMD';
  if (!canThread) summaryLabel += ' · single-thread WASM';

  const declaredNote = declaredOS
    ? `You told the kitchen this is ${OS_CHOICES.find(c => c.id === declaredOS)?.label || declaredOS}.`
    : '';
  const platformLabel = [platformLabelFor(platform), declaredNote].filter(Boolean).join(' — ');
  const fmtSize = n => n === null || n === undefined ? '?'
    : n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB`
    : `${Math.round(n / 1024 ** 2)} MB`;
  const deviceNote = [
    platformLabel,
    hasWebGPU
      ? `WebGPU adapter: ${adapterName || 'present'} (${gpuTrustLevel}${hasF16 ? ', FP16 exposed' : ', no FP16 exposed → CPU offload'})${gpuTrustLevel === 'suspect' && gpuPreferred ? ' — unverified, but this device tries the GPU first' : ''}`
      : 'WebGPU: no adapter',
    hasWebGPU && adapterFeatures.length
      ? `WebGPU features (${adapterFeatures.length}): ${adapterFeatures.join(', ')}`
      : hasWebGPU ? 'WebGPU features: none reported' : null,
    hasWebGPU && adapterLimits
      ? `WebGPU limits: maxBufferSize ${fmtSize(adapterLimits.maxBufferSize)}, maxStorageBufferBindingSize ${fmtSize(adapterLimits.maxStorageBufferBindingSize)}, workgroup X ${adapterLimits.maxComputeWorkgroupSizeX ?? '?'}, bind groups ${adapterLimits.maxBindGroups ?? '?'}`
      : null,
    // The distinction that decides whether this is worth chasing. Saying only
    // "no FP16" reads as a verdict on the silicon, and a visitor who knows
    // their GPU does FP16 has nowhere to go with it.
    hasWebGPU && !hasF16
      ? `FP16: not exposed through WebGPU here. That is a fact about this browser, not about the GPU \u2014 a driver can support FP16 (Vulkan shaderFloat16, OpenCL cl_khr_fp16) and Dawn still not surface it, which is what happens when WebGPU runs on a GLES/ANGLE or translated backend instead of native Vulkan. A bare feature list with small limits points at a translated or software adapter; a full list missing only shader-f16 points at a browser decision. chrome://gpu names the backend.`
      : null,
    `NPU: ${npuNote}`,
    `WASM: ${hasWasmSimd ? 'SIMD yes' : 'SIMD no'}, threads ${canThread ? 'yes' : 'no'}, heap budget ~${Math.round(wasmBudgetBytes / 1024 ** 2)} MB, on-device storage ${hasOPFS ? 'yes' : 'no'}`
  ].filter(Boolean).join('\n');

  // One compact line, formatted here rather than in each of the two places that
  // print it. The device report is duplicated across Settings and the AI panel,
  // and duplicated wording is how the two came to disagree about what the heap
  // budget meant in the first place.
  const adapterFactLine = hasWebGPU
    ? `WebGPU: ${adapterFeatures.length} feature${adapterFeatures.length === 1 ? '' : 's'}${hasF16 ? ' incl. FP16' : ', no FP16'}, buffer ${fmtSize(adapterLimits?.maxBufferSize)}, storage buffer ${fmtSize(adapterLimits?.maxStorageBufferBindingSize)}`
    : null;

  cachedDiag = {
    hasWebGPU,
    hasF16,
    adapterName,
    adapterFeatures,
    adapterLimits,
    adapterFactLine,
    platform,
    platformLabel,
    deviceNote,
    npuNote,
    hasWebNN,
    webnnUsable,
    gpuTrustLevel,
    gpuPreferred,
    hasWasmSimd,
    memoryTightPlatform,
    isHuawei: platform.isHuawei,
    isIOS,
    iosMajor,
    isOldIOS,
    deviceMemoryGB,
    cores,
    hasRisk,
    summaryLabel,
    isCrossOriginIsolated,
    hasSharedArrayBuffer,
    canThread,
    hasJSPI,
    hasMem64,
    wllamaUsesCompat,
    wllamaGpuSafe,
    hasOPFS,
    storageQuotaMB,
    storageUsageMB,
    wasmBudgetBytes
  };
  return cachedDiag;
}

/**
 * The order the browser runtimes should be tried in, given what this device
 * actually is. The caller turns these tokens into real attempts.
 *
 * GPU-first is right when WebGPU is verified. On a device whose adapter cannot
 * be trusted (Android or HarmonyOS Chromium older than 144) the CPU runtimes go
 * first: a suspect adapter does not merely fail, it can hang the tab and take
 * the whole chain with it, and a slower CPU answer still is an answer. A caller
 * can force GPU-first with `gpuFirst: true` — that is what an explicit "WebGPU"
 * choice in Settings means.
 */
export function rankBrowserAttempts(diag, { gpuFirst = null, userOrder = null, webgllm = null } = {}) {
  const gpuPreferred = gpuFirst === null ? diag?.gpuPreferred !== false : Boolean(gpuFirst);
  // `null` means "read the switch and the build", which is what a caller inside the
  // kitchen wants. An explicit boolean means "this is the answer", which is what a test
  // wants, because a test runner has neither a backup page to be nor a localStorage to
  // read — and the rung has to be checkable without either.
  const allowWebgllm = webgllm === null
    ? webgllmRungAllowed({ backup: webgllmShipped(), enabled: getWebgllmEnabled() })
    : Boolean(webgllm);
  const auto = autoBrowserOrder(diag, gpuPreferred, { webgllm: allowWebgllm });
  // `null` means "read the stored preference"; an explicit empty array means
  // "definitely automatic", which is what a caller that has just cleared the
  // preference needs to be able to say without writing to storage first.
  const pinned = userOrder === null ? getFallbackOrder() : sanitizeFallbackOrder(userOrder);
  if (!pinned.length) return auto;
  // Pinned steps first, in the pinned order, including the ones this device says
  // it cannot do. Anything not pinned keeps the device's own order behind them,
  // so a pin list that names every step is a full manual order and a pin list
  // that names one step is "try this first, then do what you would have done".
  return [...pinned, ...auto.filter(step => !pinned.includes(step))];
}

/** The order the device facts alone would produce — 1.3.1's whole rule. */
function autoBrowserOrder(diag, gpuPreferred, { webgllm = false } = {}) {
  const gpuOk = Boolean(diag?.hasWebGPU);
  const wllamaGpuOk = Boolean(diag?.wllamaGpuSafe);
  const npuOk = Boolean(diag?.webnnUsable);

  const gpuSteps = gpuPreferred
    ? [...(gpuOk ? ['onnx-webgpu'] : []), ...(wllamaGpuOk ? ['wllama-gpu'] : [])]
    : [...(wllamaGpuOk ? ['wllama-gpu'] : []), ...(gpuOk ? ['onnx-webgpu'] : [])];
  const cpuSteps = ['wllama-cpu', 'onnx-wasm'];
  // Ahead of the CPU steps and not inside gpuSteps, and the difference only shows on a
  // device with no WebGPU. gpuSteps is ordered by gpuPreferred, which a device with no
  // adapter reports as false — so a rung placed inside it would land *after* the CPU path
  // on exactly the device it exists for, and that device would run single-threaded WASM
  // with a working GPU sitting unused. Ahead of cpuSteps it is tried first there, while a
  // device that does have WebGPU still reaches wllama-gpu before it, because llama.cpp
  // compiles kernels for any GGUF and webgllm has shaders for twenty models.
  const webgllmSteps = webgllm ? ['webgllm'] : [];

  return [
    ...(npuOk ? ['onnx-npu'] : []),
    ...(gpuPreferred ? gpuSteps : []),
    ...webgllmSteps,
    ...cpuSteps,
    ...(gpuPreferred ? [] : gpuSteps)
  ];
}

/**
 * Which ONNX device a request should run on. `preferredDevice` comes from the
 * attempt chain, and a chain can name a device this browser turns out not to
 * have: asking anyway fails with "WebNN is not supported in current
 * environment" instead of running on something that works.
 */
export function resolveOnnxDevice(diag, preferredDevice) {
  const auto = diag?.webnnUsable ? 'webnn-npu' : (diag?.hasWebGPU ? 'webgpu' : 'wasm');
  if (!preferredDevice) return auto;
  if (String(preferredDevice).startsWith('webnn') && !diag?.webnnUsable) return auto;
  if (preferredDevice === 'webgpu' && !diag?.hasWebGPU) return auto;
  return preferredDevice;
}

const pipeCache = new Map();
let wllamaInstance = null;
let wllamaLoadedFile = null;
// Set when a request was abandoned mid-flight (Stop, a stall, an engine error).
// Wllama holds one inference slot per loaded model and only releases it when
// its own loop finishes or its abort fires, so an instance that was walked away
// from must never be handed to the next prompt.
let wllamaDirty = false;

async function disposeBrowserModels(keepKey = null) {
  for (const [key, entryPromise] of [...pipeCache.entries()]) {
    if (key === keepKey) continue;
    pipeCache.delete(key);
    try {
      const entry = await entryPromise;
      await entry?.model?.dispose?.();
      await entry?.gen?.dispose?.();
    } catch {}
  }
}

async function disposeWllama() {
  try { await wllamaInstance?.exit?.(); } catch {}
  wllamaInstance = null;
  wllamaLoadedFile = null;
  wllamaDirty = false;
}

/* ------------------------------------------------------------------ *
 * One inference at a time, and none of them allowed to hang forever.
 *
 * A browser runtime is single-slot: the Wllama worker answers one request at a
 * time (`cancelRequest` exists precisely to "release the slot occupied by the
 * request") and an ONNX WebGPU session is no better. Two overlapping
 * generations — a second prompt sent before the first one settled, CodeHub
 * diagnostics firing while the chat is busy, or a Stop that walked away from a
 * stream that was still running — left the next caller waiting for a slot that
 * was never released. On screen that is a tab that answers one prompt and then
 * freezes on the second, with no error to show.
 *
 * Nothing in the chain timed out either, so the freeze was permanent:
 * `isGenerating` stayed true, the composer stayed disabled, and Stop did
 * nothing because an abort signal is only ever observed *between* tokens.
 *
 * So every engine attempt runs through here: strictly serialized, and watched
 * for silence rather than for total time — a small model on a phone can
 * legitimately take minutes, but it never goes quiet for minutes. Two windows,
 * because the phases fail differently: before the first token the runtime is
 * downloading and compiling shaders (slow, but it reports progress), and once
 * text is streaming a long silence really does mean wedged.
 * ------------------------------------------------------------------ */

/** Silence allowed once text has started streaming. */
export const AI_STALL_TIMEOUT_MS = 45_000;
/** Silence allowed before the first token: download, WASM compile, shader compile. */
export const AI_LOAD_STALL_TIMEOUT_MS = 240_000;
/**
 * Once the visitor has pressed Stop, waiting on a runtime that cannot be
 * interrupted is waiting for nothing: ORT's `generate()` has no abort at all,
 * so the UI is freed after this instead of after the full stall window.
 */
export const AI_ABORT_GRACE_MS = 5_000;
const STALL_CHECK_MS = 1000;

let inferenceTail = Promise.resolve();
let inferenceBusy = false;
let inferenceWaiting = 0;
let inferenceBeat = 0;
let inferenceSawToken = false;
let lastInferenceStall = null;

/** "Still working" — every status, download-progress and load callback. */
export function markInferenceBeat() {
  inferenceBeat = Date.now();
}

/** "Text is arriving" — switches the watchdog to the stricter streaming window. */
export function markInferenceToken() {
  inferenceSawToken = true;
  inferenceBeat = Date.now();
}

export function getInferenceQueueState() {
  return {
    busy: inferenceBusy,
    waiting: inferenceWaiting,
    sawToken: inferenceSawToken,
    idleMs: inferenceBusy ? Date.now() - inferenceBeat : 0,
    lastStall: lastInferenceStall
  };
}

/** Tests need a clean slate; so does a "reset the AI" action. */
export function resetInferenceQueue() {
  inferenceTail = Promise.resolve();
  inferenceBusy = false;
  inferenceWaiting = 0;
  inferenceBeat = 0;
  inferenceSawToken = false;
  lastInferenceStall = null;
}

/** Throw away whichever runtime just wedged, so the next attempt starts clean. */
async function discardWedgedRuntime(kind) {
  if (kind === 'wllama') {
    wllamaDirty = true;
    await disposeWllama();
    return;
  }
  // Named rather than left to the fallthrough: without this branch a webgllm attempt that
  // stopped answering discarded the ONNX models, which is the one engine that was still
  // working, and the ladder then failed a second time for a reason nobody could see.
  if (kind === 'webgllm') {
    await disposeWebgllm();
    return;
  }
  await disposeBrowserModels();
}

/**
 * Run one browser inference, alone, with a watchdog on its silence.
 *
 * `task` is a factory (not a promise) so nothing starts before its turn. When
 * the watchdog fires it releases the queue, discards the runtime and rejects —
 * the wedged task is left running in the background with nobody listening to
 * it, which is the only thing possible: a WASM worker that stopped answering
 * cannot be talked into finishing.
 */
export function runBrowserInference(label, task, opts = {}) {
  const {
    kind = 'browser',
    signal = null,
    stallMs = AI_STALL_TIMEOUT_MS,
    loadStallMs = AI_LOAD_STALL_TIMEOUT_MS,
    abortGraceMs = AI_ABORT_GRACE_MS,
    // How often the watchdog looks at the clock. One second is free next to a
    // model download; tests dial it down so they can assert on real timings.
    checkMs = STALL_CHECK_MS
  } = opts;

  const start = () => new Promise((resolve, reject) => {
    let settled = false;
    // No longer queued behind somebody else: it is the one running now.
    inferenceWaiting = Math.max(0, inferenceWaiting - 1);
    // A background pre-cache must never compete with a real prompt for the
    // single inference slot, the network or the visitor's patience.
    stopAutoPrecache('a chat started');
    inferenceBusy = true;
    inferenceBeat = Date.now();
    inferenceSawToken = false;

    const timer = setInterval(() => {
      if (settled) return;
      const idle = Date.now() - inferenceBeat;
      const stopped = Boolean(signal?.aborted);
      const limit = stopped ? abortGraceMs : (inferenceSawToken ? stallMs : loadStallMs);
      if (idle < limit) return;
      settled = true;
      clearInterval(timer);
      inferenceBusy = false;
      const phase = inferenceSawToken ? 'after it started replying' : 'while loading';
      const measure = inferenceSawToken ? 'no output' : 'no progress';
      // Whole seconds read better than "0s" on a short stall, and one decimal
      // is more useful than "0" when the wait was under ten seconds.
      const secs = idle < 10_000 ? (idle / 1000).toFixed(1) : String(Math.round(idle / 1000));
      lastInferenceStall = { label, kind, idleMs: idle, phase, stopped, at: Date.now() };
      // Cannot await here, and must not block the rejection on it.
      Promise.resolve(discardWedgedRuntime(kind)).catch(() => {});
      // A Stop the runtime ignored is still a Stop: callers branch on the name
      // to tell "you stopped me" apart from "I failed".
      if (stopped) {
        reject(new DOMException(
          `${label} did not stop when asked and was abandoned after ${secs}s.`,
          'AbortError'
        ));
        return;
      }
      reject(new Error(
        `${label} stopped answering — ${measure} for ${secs}s ${phase}, ` +
        'so this attempt was abandoned instead of freezing the page. ' +
        'The runtime it was using has been discarded and the next one takes over.'
      ));
    }, Math.max(5, checkMs));
    // Deliberately left referenced: this watchdog is the only thing that can
    // end a task that never settles, so it has to keep running (in Node that
    // means keeping the loop alive) until it either fires or is cleared. Every
    // exit path clears it, so it cannot outlive the attempt it watches.

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      inferenceBusy = false;
      fn(value);
    };

    let out;
    try {
      out = task();
    } catch (err) {
      finish(reject, err);
      return;
    }
    Promise.resolve(out).then(
      value => finish(resolve, value),
      err => finish(reject, err)
    );
  });

  inferenceWaiting++;
  // Runs after whatever is in flight, and after a rejection too: a failed
  // attempt must not strand the queue behind it.
  const run = inferenceTail.then(start, start);
  inferenceTail = run.then(() => {}, () => {});
  return run;
}

function resolveAssetUrl(relPath) {
  const base = typeof document !== 'undefined' && document.baseURI
    ? document.baseURI
    : (typeof window !== 'undefined' ? window.location.href : 'http://localhost/');
  return new URL(relPath, base).href;
}

function readCachePref(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

// Internal caches must not fire `bite-ai-settings-changed` (that re-renders the
// whole Settings modal), so they bypass writePref().
function writeCachePref(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/* ------------------------------------------------------------------ *
 * HuggingFace helpers (shared by the ONNX and the GGUF/WLlama paths)
 * ------------------------------------------------------------------ */

const HF_BASE = 'https://huggingface.co';
const hfTreeCache = new Map();

/**
 * Turn a raw runtime error into something a person can act on.
 *
 * Every engine reports a network failure as a bare "Failed to fetch", which
 * reads like a model problem and is not one: six runtimes can all fail
 * identically because the model host was simply unreachable, and nothing in the
 * text says so. That ambiguity costs hours, so the kitchen classifies the
 * failure and leads with the cause instead of a wall of engine names.
 */
export function classifyAiFailure(err) {
  const raw = String(err?.message || err || '');
  const text = raw.toLowerCase();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      kind: 'offline',
      title: 'This device is offline',
      hint: 'Nothing can be downloaded without a connection. A model already pre-cached on this device would still run — pre-cache one while online from Settings \u2192 AI Models.'
    };
  }
  // A wedged runtime is its own cause: the model loaded and the engine was
  // alive, so neither the network nor the weights are the suspect.
  if (/stopped answering|no output for|no progress for|abandoned instead of freezing/.test(text)) {
    return {
      kind: 'stall',
      title: 'The AI runtime stopped answering',
      hint: 'The engine loaded and then went silent, so the attempt was abandoned rather than left hanging. A wedged WASM or WebGPU worker cannot be revived from inside the tab: reload the page, and if it happens again choose a smaller model or CPU/WASM in Settings \u2192 AI Models.'
    };
  }
  // Covers the browser's own wording plus what the engines wrap around it.
  if (/failed to fetch|networkerror|network error|load failed|net::err_|could not resolve|err_name_not_resolved|err_internet|err_connection|err_cert|err_blocked|econnrefused|enotfound|etimedout|request failed|status 429|status 503|\(429\)|\(503\)/.test(text)) {
    return {
      kind: 'network',
      title: 'Could not reach the model host',
      hint: 'The download never started \u2014 huggingface.co was unreachable from this browser (blocked network, firewall, DNS, a privacy extension, or CORS from this origin). This is not a model, memory or device problem. Fix: run `node scripts/fetch-model.mjs` once so the site serves the model itself, or open the site from a network that can reach Hugging Face.'
    };
  }
  if (/out of memory|\boom\b|allocation failed|cannot allocate|memory access out of bounds|ran out of memory|bad_alloc|abort\(\).*memory/.test(text)) {
    return {
      kind: 'memory',
      title: 'Not enough memory for this model',
      hint: 'The weights would not fit this browser\u2019s WASM heap. Choose a smaller model or a lighter quantization preset in Settings \u2192 AI Models.'
    };
  }
  if (/version_mismatch|checkwasmversion|shader-f16|shader f16|unsupported feature|wasm.*compil|compil.*wasm|instantiate.*fail/.test(text)) {
    return {
      kind: 'runtime',
      title: 'This browser cannot run the AI runtime',
      hint: 'A WASM or WebGPU capability is missing or mismatched. Chromium without shader-f16 aborts the whole GPU module (ngxson/wllama#241), so switch the fallback mode to CPU/WASM.'
    };
  }
  if (/gguf|corrupt|invalid model|bad magic|unsupported model|unknown architecture|truncated/.test(text)) {
    return {
      kind: 'model',
      title: 'The model file could not be loaded',
      hint: 'The download may be incomplete or in a format this runtime does not support. Re-fetch the model and try again.'
    };
  }
  return { kind: 'unknown', title: 'The AI runtime failed', hint: raw.slice(0, 220) };
}

/**
 * One headline for a whole failed fallback chain. When every runtime died the
 * same way, repeating it six times is noise — the cause is what matters.
 */
export function summarizeAiFailures(classified) {
  if (!classified.length) return null;
  const kinds = new Set(classified.map(c => c.kind));
  if (kinds.size === 1) {
    const only = classified[0];
    return { ...only, uniform: true, count: classified.length };
  }
  // Mixed causes: lead with the most common one, because that is what the
  // visitor is actually hitting. A fixed priority would report "network" for a
  // chain where five runtimes ran out of memory and one could not fetch — but
  // a memory failure proves the host *was* reachable, so it is the better lead.
  // Ties break toward whichever runtime got furthest.
  const depth = ['memory', 'runtime', 'stall', 'model', 'offline', 'network', 'unknown'];
  const counts = new Map();
  for (const c of classified) counts.set(c.kind, (counts.get(c.kind) || 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) =>
    (b[1] - a[1]) || (depth.indexOf(a[0]) - depth.indexOf(b[0])));
  const hit = classified.find(c => c.kind === ranked[0][0]);
  return { ...hit, uniform: false, count: classified.length };
}

/**
 * A headline is only as good as the evidence behind it, and the engines can
 * only ever report "Failed to fetch". When the source facts contradict the
 * headline — every runtime said the host was unreachable, while the host
 * answered HTTP 200 for the metadata and failed only on the file — the facts
 * win. Blaming the visitor's network for a blocked CDN redirect sends them off
 * to check their wifi instead of the thing that is actually broken.
 */
export function reconcileAiFailureWithFacts(headline, facts) {
  if (!headline || !facts || headline.kind !== 'network') return headline;
  const probes = [facts.download, facts.onnxDownload].filter(Boolean);
  if (!probes.length) return headline;
  const apiAnswered = [facts.gguf, facts.onnx].some(r => r && (r.http === 200 || r.http === 206));
  const fileFailed = probes.some(d => d.status !== 'ok' && d.status !== 'no-source');
  const fileWorked = probes.some(d => d.status === 'ok');
  // Only overrule on a clean contradiction: the API answered, no file could be
  // fetched, and none of them succeeded. Anything less and the original
  // headline is the more honest one.
  if (!apiAnswered || !fileFailed || fileWorked) return headline;

  // A plain HEAD got through where the ranged GET did not. That separates two
  // completely different fixes: a network that blocks the CDN host, and one
  // that only blocks the preflight a Range header forces the browser to send.
  if (probes.some(d => d.plainStatus === 'ok')) {
    return {
      ...headline,
      kind: 'blocked-preflight',
      title: 'The model host is reachable — the ranged download request is what is being blocked',
      hint: 'The repository API answered HTTP 200 and a plain, header-free request for the model file succeeded from this same browser, so neither huggingface.co nor its CDN is blocked. The loaders ask for the file with a Range header, and because Range is not a CORS-simple header the browser has to preflight it with an OPTIONS request — and that request is what never came back. A proxy, firewall or privacy extension that drops preflights looks exactly like this: metadata fine, weights never start. Fix: allow OPTIONS requests to huggingface.co and its CDN hosts (cdn-lfs*.hf.co), turn off privacy extensions for this site, or serve the weights from this site with `node scripts/fetch-model.mjs`.'
    };
  }

  return {
    ...headline,
    kind: 'blocked-download',
    title: 'Hugging Face answered, but the model file could not be downloaded',
    hint: 'The repository metadata came back HTTP 200 from this same browser, so the network is not down and huggingface.co is not blocked. The weights are served from a different host after a redirect (Hugging Face\u2019s LFS CDN), and that request is what failed — typically a firewall, proxy or privacy extension that allows the API but not large binaries. Fix: serve the file from this site instead with `node scripts/fetch-model.mjs`, or retry on a network that allows the download.'
  };
}

/* ------------------------------------------------------------------ *
 * Source diagnostics — what Hugging Face actually says about a model.
 *
 * A failed fallback chain can only quote its engines: "Failed to fetch",
 * "out of memory", "version mismatch". Every one of those is downstream of a
 * *fact about the source* that the build never checked — the repository may be
 * gone, renamed, gated behind a licence a browser cannot accept, rate-limiting
 * this IP, or simply not containing the quantization the model table asks for.
 * Those facts are one API call away, and having them turns an hour of guessing
 * into a one-line fix, so a failure now goes and fetches them.
 *
 * Defensive by construction: a diagnostic that hangs, throws, or invents a
 * number is worse than no diagnostic. Every fetch is time-boxed, every result
 * is labelled with the HTTP status it came from, and nothing here can replace
 * the real error message.
 * ------------------------------------------------------------------ */

export const HF_DIAG_TIMEOUT_MS = 6000;
const HF_DIAG_CACHE_MS = 10 * 60 * 1000;
const HF_DIAG_FAIL_CACHE_MS = 60 * 1000;
const hfDiagCache = new Map();
const MB = 1024 * 1024;

/** Bytes the way a person reads them. */
export function fmtBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'unknown size';
  if (bytes < 1024 ** 3) return `${(bytes / MB).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/** An HTTP status (or a thrown fetch) mapped onto a cause worth acting on. */
export function sourceStatus(http, thrown) {
  if (thrown) return thrown === 'timeout' ? 'timeout' : thrown === 'aborted' ? 'aborted' : 'unreachable';
  if (http === null || http === undefined) return 'no-response';
  if (http === 401 || http === 403) return 'restricted';
  if (http === 404 || http === 410) return 'not-found';
  if (http === 429) return 'rate-limited';
  if (http >= 500) return 'server-error';
  if (http >= 200 && http < 300) return 'ok';
  return `http-${http}`;
}

/** Plain-English label for each status, used in the printed report. */
const SOURCE_STATUS_COPY = {
  ok: 'reachable',
  restricted: 'refused (401/403 — gated, private, or needs a token a browser cannot carry)',
  'not-found': 'does not exist (404 — renamed, made private, or deleted)',
  'not-a-model': 'answered with something that is not a model file',
  'rate-limited': 'rate-limited this IP (429)',
  'server-error': 'server error on their side (5xx)',
  timeout: 'the request timed out',
  unreachable: 'could not be reached from this browser',
  aborted: 'was cancelled',
  'no-response': 'gave no response',
  'bad-json': 'answered with something that is not JSON'
};

/**
 * One time-boxed request. Never throws: the report has to be able to say
 * "this call failed" instead of taking the whole error path down with it.
 *
 * The timeout is raced rather than only signalled. Aborting is the polite way
 * to end a fetch, but an implementation that ignores its signal — a stub, a
 * polyfill, a service worker that already went away — would otherwise hang a
 * visitor's error message forever, and a diagnostic must never do that.
 */
const DIAG_TIMEOUT = Symbol('diag-timeout');

async function diagRequest(url, { fetchImpl, timeoutMs = HF_DIAG_TIMEOUT_MS, signal, init, parse = 'json' } = {}) {
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!doFetch) return { http: null, data: null, headers: null, thrown: 'unreachable', error: 'no fetch implementation in this environment', finalUrl: null };
  const ctrl = new AbortController();
  let timer = null;
  const gate = new Promise(resolve => {
    timer = setTimeout(() => { ctrl.abort(); resolve(DIAG_TIMEOUT); }, Math.max(250, timeoutMs));
  });
  const onOuterAbort = () => ctrl.abort();
  if (signal?.addEventListener) signal.addEventListener('abort', onOuterAbort);
  const attempt = doFetch(url, { ...(init || {}), signal: ctrl.signal, headers: { Accept: 'application/json', ...((init || {}).headers || {}) } })
    .then(res => ({ res }), err => ({ err }));
  try {
    const outcome = await Promise.race([attempt, gate]);
    if (outcome === DIAG_TIMEOUT) {
      return { http: null, data: null, headers: null, thrown: 'timeout', error: `no answer within ${Math.round(timeoutMs)} ms`, finalUrl: null };
    }
    if (outcome.err) {
      if (signal?.aborted) return { http: null, data: null, headers: null, thrown: 'aborted', error: String(outcome.err?.message || outcome.err), finalUrl: null };
      return { http: null, data: null, headers: null, thrown: 'unreachable', error: String(outcome.err?.message || outcome.err), finalUrl: null };
    }
    const res = outcome.res;
    const http = res?.status ?? null;
    const headers = res?.headers || null;
    // `res.url` is where the request ended up after redirects — for a model
    // file that is the CDN host, which is the whole point of probing it.
    const finalUrl = typeof res?.url === 'string' ? res.url : null;
    if (parse === 'none') return { http, data: null, headers, thrown: null, error: null, finalUrl };
    if (!res?.ok) {
      let detail = null;
      try { detail = await res.json(); } catch { /* a non-JSON error body is normal */ }
      return { http, data: detail, headers, thrown: null, error: detail?.error || detail?.message || null, finalUrl };
    }
    try {
      return { http, data: await res.json(), headers, thrown: null, error: null, finalUrl };
    } catch (err) {
      return { http, data: null, headers, thrown: 'bad-json', error: String(err?.message || err) };
    }
  } finally {
    clearTimeout(timer);
    if (signal?.removeEventListener) signal.removeEventListener('abort', onOuterAbort);
  }
}

/**
 * The real byte size of a Hugging Face tree entry. For an LFS-tracked file the
 * `size` field can be the size of the *pointer*, so take whichever of the two
 * is bigger — quoting 134 bytes for a 700 MB model would be worse than saying
 * nothing.
 */
function hfEntryBytes(entry) {
  const direct = Number(entry?.size) || 0;
  const lfs = Number(entry?.lfs?.size) || 0;
  return Math.max(direct, lfs);
}

/** One quant family per distinct GGUF in the repo, smallest first. */
function summariseQuants(files) {
  const byQuant = new Map();
  for (const f of files) {
    const quant = quantFromPath(f.path) || 'unlabelled';
    const hit = byQuant.get(quant) || { quant, files: 0, smallestBytes: Infinity, example: f.path };
    hit.files += 1;
    if (f.bytes < hit.smallestBytes) { hit.smallestBytes = f.bytes; hit.example = f.path; }
    byQuant.set(quant, hit);
  }
  return [...byQuant.values()]
    .map(q => ({ ...q, smallestBytes: Number.isFinite(q.smallestBytes) ? q.smallestBytes : 0 }))
    .sort((a, b) => (a.smallestBytes || Infinity) - (b.smallestBytes || Infinity))
    .slice(0, 8);
}

/**
 * Which available file is the closest stand-in for the one this build asked
 * for: the nearest real size to the budget in the model table, preferring a
 * file that fits inside it.
 */
function suggestFile(files, budgetBytes) {
  if (!files.length) return null;
  const usable = files.filter(f => f.bytes > 0);
  const pool = usable.length ? usable : files;
  if (!(budgetBytes > 0)) {
    const smallest = pool.slice().sort((a, b) => a.bytes - b.bytes)[0];
    return { ...smallest, why: 'the smallest file in the repository' };
  }
  const fitting = pool.filter(f => f.bytes <= budgetBytes);
  const ranked = (fitting.length ? fitting : pool)
    .map(f => ({ ...f, delta: Math.abs(f.bytes - budgetBytes) / budgetBytes }))
    .sort((a, b) => a.delta - b.delta);
  const best = ranked[0];
  if (!best) return null;
  return {
    path: best.path,
    bytes: best.bytes,
    quant: quantFromPath(best.path),
    why: fitting.length
      ? `the closest real size to the ${fmtBytes(budgetBytes)} this build budgets, and it fits`
      : `the closest real size to the ${fmtBytes(budgetBytes)} this build budgets (nothing fits it)`
  };
}

/**
 * Ask Hugging Face what it really has for one model.
 *
 * Returns facts, never a formatted string, so the caller (and the tests) can
 * assert on the numbers rather than on prose.
 */
export async function fetchModelSourceFacts(modelCfg, opts = {}) {
  const {
    fetchImpl,
    timeoutMs = HF_DIAG_TIMEOUT_MS,
    signal,
    quants,
    probeSelfHosted = true,
    budgetBytes
  } = opts;

  const cfg = modelCfg || {};
  let preferred = Array.isArray(quants) && quants.length ? quants.slice() : [];
  if (!preferred.length) {
    try { preferred = quantListFor(cfg); } catch { preferred = []; }
  }
  if (!preferred.length && cfg.hfGgufQuant) preferred = [cfg.hfGgufQuant];

  const cacheKey = `${cfg.id || '?'}|${cfg.hfGgufRepo || ''}|${cfg.hfId || ''}|${preferred.join(',')}|${probeSelfHosted ? 1 : 0}`;
  const cached = hfDiagCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.facts;

  const reqOpts = { fetchImpl, timeoutMs, signal };
  const gguf = await inspectGgufRepo(cfg, preferred, { ...reqOpts, budgetBytes });
  const onnx = cfg.hfId ? await inspectOnnxRepo(cfg, reqOpts) : null;
  const local = probeSelfHosted && cfg.ggufFile ? await inspectSelfHostedCopy(cfg, reqOpts) : null;

  // The metadata calls above can all answer 200 while the file itself is
  // unreachable, so ask for one byte of each real download too. Together,
  // because the failure path is already slow and these are independent.
  const ggufPath = gguf?.wouldLoad?.path || gguf?.suggested?.path || null;
  const [download, onnxDownload] = await Promise.all([
    ggufPath && gguf?.repo ? probeDownloadUrl(ggufUrlFor(gguf.repo, ggufPath), ggufPath, reqOpts) : null,
    onnx?.weightFile && onnx?.repo
      ? probeDownloadUrl(`${HF_BASE}/${onnx.repo}/resolve/main/${onnx.weightFile}`, onnx.weightFile, reqOpts)
      : null
  ]);

  // What this browser already holds for this model *on this origin*. Browser
  // caches are per origin, so a model that is pre-cached on the live site has
  // to download from scratch on a preview host, a localhost port or a new
  // deploy — which is exactly when "it worked yesterday" stops being true.
  let deviceCache = null;
  try {
    const entry = cfg.hfGgufRepo ? readPrecacheIndex()[cfg.hfGgufRepo] : null;
    deviceCache = entry
      ? {
        present: true,
        repo: cfg.hfGgufRepo,
        url: entry.url || null,
        quant: entry.quant || null,
        sizeBytes: Number.isFinite(entry.sizeBytes) && entry.sizeBytes > 0 ? entry.sizeBytes : null,
        preset: entry.preset || null,
        at: Number.isFinite(entry.at) ? entry.at : null
      }
      : { present: false, repo: cfg.hfGgufRepo || null };
  } catch { deviceCache = null; }

  // The device matters as much as the source: the same "Failed to fetch" has a
  // different cause on a HarmonyOS tablet than on a desktop, and a report
  // without the device in it sends whoever reads it after the wrong one.
  const diagForReport = await detectDeviceDiagnostics().catch(() => null);
  const platform = diagForReport ? {
    label: diagForReport.platformLabel,
    note: diagForReport.deviceNote,
    platform: diagForReport.platform?.platform || null,
    isHuawei: Boolean(diagForReport.isHuawei),
    deviceType: diagForReport.platform?.deviceType || null,
    deviceModel: diagForReport.platform?.deviceModel || null,
    chromiumMajor: diagForReport.platform?.chromiumMajor ?? null,
    hasWebGPU: Boolean(diagForReport.hasWebGPU),
    gpuTrustLevel: diagForReport.gpuTrustLevel || 'absent',
    hasWebNN: Boolean(diagForReport.hasWebNN),
    webnnUsable: Boolean(diagForReport.webnnUsable),
    npuNote: diagForReport.npuNote || null,
    hasWasmSimd: Boolean(diagForReport.hasWasmSimd),
    canThread: Boolean(diagForReport.canThread),
    wasmBudgetBytes: diagForReport.wasmBudgetBytes || 0
  } : null;

  const facts = {
    platform,
    id: cfg.id || null,
    label: cfg.label || cfg.id || 'the selected model',
    budgetBytes: Number.isFinite(budgetBytes) ? budgetBytes : (cfg.ggufMB > 0 ? cfg.ggufMB * MB : null),
    fetchedAt: new Date().toISOString(),
    gguf,
    onnx,
    download,
    onnxDownload,
    deviceCache,
    selfHosted: local
  };
  const broken = [gguf, onnx, local, download, onnxDownload]
    .some(r => r && r.status !== 'ok' && r.status !== 'present' && r.status !== 'no-source');
  hfDiagCache.set(cacheKey, { facts, expires: Date.now() + (broken ? HF_DIAG_FAIL_CACHE_MS : HF_DIAG_CACHE_MS) });
  return facts;
}

/**
 * Ask for one byte of the file the loaders actually download.
 *
 * `/api/models/<repo>` and `resolve/main/<file>` are not the same request: the
 * first is JSON on huggingface.co, the second is a redirect to Hugging Face's
 * LFS CDN. A firewall, proxy or privacy extension that allows one and blocks
 * the other makes every engine report "Failed to fetch" while the repository
 * metadata answers HTTP 200 — which reads as "your network is down" and is
 * exactly wrong. One ranged byte settles which host is the problem, and names
 * the CDN it was redirected to when it works.
 */
async function probeDownloadUrl(url, path, { fetchImpl, timeoutMs, signal }) {
  const out = {
    path: path || null,
    url,
    status: 'no-source',
    http: null,
    finalUrl: null,
    host: null,
    bytes: null,
    error: null,
    // The second probe, only run when the first one failed.
    plainStatus: null,
    plainHttp: null,
    plainHost: null
  };
  if (!url) return out;
  const res = await diagRequest(url, {
    fetchImpl,
    timeoutMs,
    signal,
    init: { method: 'GET', headers: { Range: 'bytes=0-0' } },
    parse: 'none'
  });
  out.http = res.http;
  out.finalUrl = res.finalUrl || null;
  try { out.host = out.finalUrl ? new URL(out.finalUrl).host : null; } catch { out.host = null; }
  if (res.error) out.error = res.error;
  const total = Number(String(res.headers?.get?.('content-range') || '').split('/')[1]);
  if (Number.isFinite(total) && total > 0) {
    out.bytes = total;
  } else {
    const len = Number(res.headers?.get?.('content-length'));
    if (Number.isFinite(len) && len > 0) out.bytes = len;
  }
  out.status = res.http === 200 || res.http === 206 ? 'ok' : sourceStatus(res.http, res.thrown);
  if (out.status === 'ok') return out;

  // The loaders ask for a byte range, and `Range` is not a CORS-simple header,
  // so the browser preflights it with an OPTIONS request. A proxy, firewall or
  // privacy extension that drops preflights therefore breaks every model
  // download while leaving plain API calls working — which is indistinguishable
  // from a blocked CDN right up to here. A HEAD with no custom headers is a
  // simple request: no preflight, no body. If that gets through, the host is
  // reachable and the *ranged* request is what is being stopped.
  const plain = await diagRequest(url, { fetchImpl, timeoutMs, signal, init: { method: 'HEAD' }, parse: 'none' });
  out.plainHttp = plain.http;
  try { out.plainHost = plain.finalUrl ? new URL(plain.finalUrl).host : null; } catch { out.plainHost = null; }
  out.plainStatus = plain.http === 200 || plain.http === 206 ? 'ok' : sourceStatus(plain.http, plain.thrown);
  return out;
}

/** The GGUF side: does the repo exist, and is the quant we ask for in it? */
async function inspectGgufRepo(cfg, preferred, { fetchImpl, timeoutMs, signal, budgetBytes }) {
  const out = {
    repo: cfg.hfGgufRepo || null,
    requestedQuant: cfg.hfGgufQuant || null,
    quantsTried: preferred.slice(),
    status: 'no-source',
    http: null,
    error: null,
    gated: false,
    isPrivate: false,
    lastModified: null,
    downloads: null,
    likes: null,
    repoFileCount: null,
    ggufCount: null,
    treeHttp: null,
    treeStatus: null,
    wouldLoad: null,
    availableQuants: [],
    suggested: null,
    realBytes: null,
    budgetBytes: Number.isFinite(budgetBytes) ? budgetBytes : (cfg.ggufMB > 0 ? cfg.ggufMB * MB : null)
  };
  if (!out.repo) return out;

  const meta = await diagRequest(`${HF_BASE}/api/models/${out.repo}`, { fetchImpl, timeoutMs, signal });
  out.http = meta.http;
  out.status = sourceStatus(meta.http, meta.thrown);
  if (meta.error) out.error = meta.error;
  const data = meta.data && typeof meta.data === 'object' ? meta.data : null;
  if (data) {
    out.gated = data.gated === true || data.gated === 'auto' || data.gated === 'manual';
    out.isPrivate = data.private === true;
    out.lastModified = data.lastModified || null;
    out.downloads = Number.isFinite(data.downloads) ? data.downloads : null;
    out.likes = Number.isFinite(data.likes) ? data.likes : null;
    out.repoFileCount = Array.isArray(data.siblings) ? data.siblings.length : null;
    out.revision = data.sha || null;
  }
  if (meta.thrown === 'bad-json') out.status = 'bad-json';
  if (out.status !== 'ok') return out;
  if (out.gated || out.isPrivate) { out.status = 'restricted'; return out; }

  const tree = await diagRequest(`${HF_BASE}/api/models/${out.repo}/tree/main?recursive=true`, { fetchImpl, timeoutMs, signal });
  out.treeHttp = tree.http;
  out.treeStatus = sourceStatus(tree.http, tree.thrown);
  if (tree.error) out.error = out.error || tree.error;
  const entries = Array.isArray(tree.data) ? tree.data : [];
  const files = ggufCandidates(entries).map(f => ({ path: f.path, bytes: hfEntryBytes(f) }));
  out.ggufCount = files.length;
  if (out.treeStatus !== 'ok') return out;
  if (!files.length) { out.status = 'no-gguf'; return out; }

  const matchFor = q => files.filter(f => f.path.toUpperCase().includes(String(q).toUpperCase()));
  out.quantMatches = preferred.map(q => {
    const hits = matchFor(q);
    const smallest = hits.slice().sort((a, b) => a.bytes - b.bytes)[0] || null;
    return { quant: q, count: hits.length, smallestBytes: smallest ? smallest.bytes : 0, example: smallest ? smallest.path : null };
  });

  const firstHit = preferred.map(q => ({ quant: q, hits: matchFor(q) })).find(x => x.hits.length);
  if (firstHit) {
    const pick = firstHit.hits.slice().sort((a, b) => a.bytes - b.bytes)[0];
    out.wouldLoad = { quant: firstHit.quant, path: pick.path, bytes: pick.bytes };
    out.realBytes = pick.bytes;
    out.status = 'ok';
    return out;
  }

  out.status = 'quant-missing';
  out.availableQuants = summariseQuants(files);
  out.suggested = suggestFile(files, out.budgetBytes || 0);
  return out;
}

/**
 * The ONNX side, which the browser path uses instead of GGUF.
 *
 * Walks the candidate repositories in the same order `resolveOnnxRepo` does and
 * stops at the first one that really holds .onnx weights, because reporting on
 * the configured repo while the loader quietly used a fallback is how a report
 * ends up describing a repository nobody asked for.
 */
async function inspectOnnxRepo(cfg, { fetchImpl, timeoutMs, signal }) {
  const candidates = [...new Set([cfg?.hfId, ...(cfg?.hfIdAlts || [])].filter(Boolean))];
  const out = {
    repo: null,
    configured: cfg?.hfId || null,
    alts: (cfg?.hfIdAlts || []).slice(),
    resolved: null,
    checked: [],
    status: 'no-source',
    http: null,
    error: null,
    fileCount: null,
    hasOnnxWeights: null,
    weightFile: null,
    lastModified: null,
    gated: false
  };
  if (!candidates.length) return out;

  for (const repo of candidates) {
    const meta = await diagRequest(`${HF_BASE}/api/models/${repo}`, { fetchImpl, timeoutMs, signal });
    const entry = {
      repo,
      http: meta.http,
      status: sourceStatus(meta.http, meta.thrown),
      hasWeights: null,
      weightFile: null,
      error: meta.error || null
    };
    const data = meta.data && typeof meta.data === 'object' ? meta.data : null;
    if (data) {
      entry.lastModified = data.lastModified || null;
      entry.fileCount = Array.isArray(data.siblings) ? data.siblings.length : null;
      entry.gated = data.gated === true || data.gated === 'auto' || data.gated === 'manual';
      // Only a real file list can prove the weights are missing; an empty one
      // proves nothing, so leave it unknown rather than reporting a false absence.
      if (Array.isArray(data.siblings) && data.siblings.length) {
        const weights = data.siblings
          .map(f => String(f?.rfilename || ''))
          .filter(f => /\.onnx$/i.test(f) && !/\.onnx_data$/i.test(f));
        entry.hasWeights = weights.length > 0;
        entry.weightFile = weights[0] || null;
      }
    }
    if (meta.thrown === 'bad-json') entry.status = 'bad-json';
    out.checked.push(entry);
    if (entry.status === 'ok' && entry.hasWeights === true) {
      out.resolved = repo;
      break;
    }
  }

  // `resolveOnnxRepo` falls back to the first candidate when none of them can
  // prove they hold weights, so the report describes the same repository the
  // loader would actually try.
  const chosen = out.resolved ? out.checked.find(c => c.repo === out.resolved) : out.checked[0];
  out.repo = chosen.repo;
  out.http = chosen.http;
  out.status = chosen.status;
  out.error = chosen.error;
  out.fileCount = chosen.fileCount ?? null;
  out.hasOnnxWeights = chosen.hasWeights;
  out.weightFile = chosen.weightFile;
  out.lastModified = chosen.lastModified ?? null;
  out.gated = Boolean(chosen.gated);
  return out;
}

/**
 * Does a successful response actually carry a model, or is it the host's own
 * index page? A static host with no such file answers 200 text/html — the dev
 * server's SPA fallback does exactly that — and calling that "present" would
 * send the loader after a few kilobytes of HTML instead of a GGUF.
 */
function servedLooksLikeModel(headers, bytes) {
  const ct = String(headers?.get?.('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) return false;
  if (Number(bytes) > MIN_SERVED_GGUF_BYTES) return true;
  // No usable length: trust an explicit binary/model type, reject the rest.
  return ct.includes('octet-stream') || ct.includes('gguf');
}

/** Is this site serving the model itself, or is every load a download? */
async function inspectSelfHostedCopy(cfg, { fetchImpl, timeoutMs, signal }) {
  let url = null;
  try { url = resolveAssetUrl(`api/waffle-ai/gguf/${cfg.ggufFile}`); } catch { return null; }
  const out = { file: cfg.ggufFile, url, status: 'unknown', http: null, bytes: null, contentType: null };
  const head = await diagRequest(url, { fetchImpl, timeoutMs, signal, init: { method: 'HEAD' }, parse: 'none' });
  out.http = head.http;
  out.contentType = String(head.headers?.get?.('content-type') || '') || null;
  if (head.http === 405 || head.http === 501) {
    // Some static hosts refuse HEAD; a one-byte ranged GET asks the same thing.
    const ranged = await diagRequest(url, { fetchImpl, timeoutMs, signal, init: { method: 'GET', headers: { Range: 'bytes=0-0' } }, parse: 'none' });
    out.http = ranged.http;
    out.contentType = String(ranged.headers?.get?.('content-type') || '') || out.contentType;
    const range = ranged.headers?.get?.('content-range') || '';
    const total = Number(String(range).split('/')[1]);
    if (Number.isFinite(total) && total > 0) out.bytes = total;
    if (ranged.http !== 200 && ranged.http !== 206) out.status = sourceStatus(ranged.http, ranged.thrown);
    else out.status = servedLooksLikeModel(ranged.headers, out.bytes) ? 'present' : 'not-a-model';
    return out;
  }
  if (head.http === 200 || head.http === 206) {
    const len = Number(head.headers?.get?.('content-length'));
    out.bytes = Number.isFinite(len) && len > 0 ? len : null;
    out.status = servedLooksLikeModel(head.headers, out.bytes) ? 'present' : 'not-a-model';
    return out;
  }
  out.status = sourceStatus(head.http, head.thrown);
  return out;
}

/**
 * Turn the facts into the lines a person reads at the end of a failed reply.
 * Every number in here came from a response, and every line names where it came
 * from — an invented size is worse than no size.
 */
export function describeModelSourceFacts(facts) {
  if (!facts) return [];
  const lines = [];
  const g = facts.gguf;

  if (g && g.repo) {
    // The headline is about the *request*; the finding that came after a
    // successful request (no GGUF in there, quant missing) gets its own line.
    // With an HTTP status the headline quotes it; with none, the request never
    // got that far, so the headline says why (timed out, unreachable) instead of
    // the meaningless "no response".
    const reached = g.http !== null && g.http !== undefined;
    const copy = (reached ? SOURCE_STATUS_COPY[sourceStatus(g.http, null)] : SOURCE_STATUS_COPY[g.status]) || g.status;
    const head = `GGUF repo ${g.repo} — HTTP ${reached ? g.http : 'none'}, ${copy}`;
    lines.push(reached
      ? `${head}${g.lastModified ? `, last modified ${String(g.lastModified).slice(0, 10)}` : ''}${g.ggufCount !== null && g.ggufCount !== undefined ? `, ${g.ggufCount} GGUF file(s) in it` : ''}.`
      : `${head}.`);
    if (g.error && g.status !== 'ok') lines.push(`Hugging Face said: ${String(g.error).slice(0, 180)}`);
    if (g.gated) lines.push('That repository is gated: the licence has to be accepted with an account, which a web page cannot do for you.');
    if (g.isPrivate) lines.push('That repository is private, so it is invisible to an unauthenticated browser.');

    if (g.status === 'ok' && g.wouldLoad) {
      lines.push(`Quant asked for: ${(g.quantsTried || []).join(' → ') || g.requestedQuant || 'the preset default'}. The loader would take ${g.wouldLoad.path} (${fmtBytes(g.wouldLoad.bytes)}).`);
      if (g.budgetBytes > 0) {
        const over = g.wouldLoad.bytes > g.budgetBytes;
        const ratio = g.wouldLoad.bytes / g.budgetBytes;
        const pct = Math.round(Math.abs(ratio - 1) * 100);
        // Past a couple of times the budget a percentage stops meaning
        // anything, so say "27x" rather than "2614%".
        const gap = over ? (ratio >= 2 ? `${ratio.toFixed(1)}x more than` : `${pct}% more than`) : `${pct}% under`;
        lines.push(over
          ? `The model table budgets ${fmtBytes(g.budgetBytes)} for this model but the real file is ${fmtBytes(g.wouldLoad.bytes)} — ${gap} the warning and the WASM budget were written against.`
          : `The model table budgets ${fmtBytes(g.budgetBytes)}; the real file is ${fmtBytes(g.wouldLoad.bytes)} (${gap}), so the budget is honest.`);
      }
    }
    if (g.status === 'quant-missing') {
      lines.push(`No file in that repository matches ${(g.quantsTried || []).join(', ') || g.requestedQuant}.`);
      if (g.availableQuants?.length) {
        lines.push(`Quants actually present: ${g.availableQuants.map(q => `${q.quant} (${fmtBytes(q.smallestBytes)}${q.files > 1 ? `, ${q.files} files` : ''})`).join(', ')}.`);
      }
      if (g.suggested) lines.push(`Closest usable file: ${g.suggested.path} (${fmtBytes(g.suggested.bytes)}) — ${g.suggested.why}.`);
    }
    if (g.status === 'no-gguf') lines.push('That repository holds no GGUF files at all, so the WLlama path cannot load from it whatever quant is asked for.');
  }

  const o = facts.onnx;
  if (o && o.repo) {
    const chain = (o.checked || []).filter(c => c && c.repo);
    if (chain.length > 1) {
      // More than one candidate was really asked, so show the walk. A 401 on the
      // configured repo is not a dead end when a fallback answered, and the repo
      // the loader settles on is the one whose files get probed.
      lines.push(`ONNX repos this build tries, in order: ${chain.map(c =>
        `${c.repo} → HTTP ${c.http ?? 'none'}, ${SOURCE_STATUS_COPY[c.status] || c.status}${c.hasWeights === true ? ', with .onnx weights' : c.hasWeights === false ? ', and not one .onnx weight among them' : ''}`
      ).join('; ')}.`);
      lines.push(o.resolved
        ? `The loader would use ${o.resolved} — the first of those that really holds .onnx weights${o.configured && o.configured !== o.resolved ? `, not the configured ${o.configured}` : ''}.`
        : `None of them could prove it holds .onnx weights, so the loader would try ${o.repo} anyway and report whatever it finds there.`);
    } else {
      const copy = SOURCE_STATUS_COPY[o.status] || o.status;
      lines.push(`ONNX repo ${o.repo} — HTTP ${o.http ?? 'none'}, ${copy}${o.fileCount !== null ? `, ${o.fileCount} file(s)` : ''}${o.hasOnnxWeights === false ? ', and not one .onnx weight among them' : o.hasOnnxWeights === true ? ', with .onnx weights present' : ''}.`);
      if (o.alts?.length) lines.push(`Fallback ONNX repos this build would try next: ${o.alts.join(', ')}.`);
    }
  }

  // The file itself is a different request from the metadata above, and on a
  // different host once Hugging Face redirects it to the CDN.
  const probes = [
    { what: 'The GGUF file WLlama would download', d: facts.download },
    { what: 'The ONNX weight the browser path would download', d: facts.onnxDownload }
  ].filter(x => x.d && x.d.status !== 'no-source');
  let contradicted = false;
  let plainWorked = false;
  for (const { what, d } of probes) {
    const name = d.path ? `${what} — ${d.path} —` : `${what} —`;
    if (d.status === 'ok') {
      lines.push(`${name} answered HTTP ${d.http}${d.bytes ? ` and is ${fmtBytes(d.bytes)} in total` : ''}${d.host ? `, served from ${d.host}` : ''}, so this browser can fetch the weights.`);
      continue;
    }
    lines.push(`${name} could not be fetched: HTTP ${d.http ?? 'none'}, ${SOURCE_STATUS_COPY[d.status] || d.status}${d.error ? ` (${String(d.error).slice(0, 140)})` : ''}.`);
    if (d.plainStatus === 'ok') {
      plainWorked = true;
      lines.push(`A plain request for that same file — a HEAD, with no Range header and therefore no CORS preflight — did succeed: HTTP ${d.plainHttp}${d.plainHost ? `, from ${d.plainHost}` : ''}. The file host is reachable, so what is being stopped is the *ranged* download the loaders send, which a browser must preflight with an OPTIONS request first.`);
    } else if (d.plainStatus) {
      lines.push(`A plain request for that same file failed too (HTTP ${d.plainHttp ?? 'none'}, ${SOURCE_STATUS_COPY[d.plainStatus] || d.plainStatus}), so this is not only about the Range header.`);
    }
    if ([g, facts.onnx].some(r => r && (r.http === 200 || r.http === 206))) contradicted = true;
  }
  if (contradicted) {
    lines.push('That is not a dead network: the repository API on huggingface.co answered HTTP 200 from this same browser moments earlier. Hugging Face serves metadata from huggingface.co and the weights from its LFS CDN after a redirect, so what is blocked, filtered or timing out is the *file* host — most often a firewall, proxy or privacy extension that allows the API but not large binaries.');
  }

  const dc = facts.deviceCache;
  if (dc && dc.repo) {
    if (dc.present) {
      const detail = [dc.sizeBytes ? fmtBytes(dc.sizeBytes) : null, dc.quant || null].filter(Boolean).join(', ');
      lines.push(`This browser has that GGUF pre-cached on *this origin*${detail ? ` (${detail})` : ''}, so the WLlama path can start it with no download at all. Pre-cached copies belong to one origin: the same model can be ready on the live site and missing on a preview host or a new port.`);
    } else {
      lines.push(`This origin holds no pre-cached copy of that GGUF, so every load from here has to download it. Pre-caches are per origin, which is why a model that already ran on the live site can still fail from scratch on a different host or port.`);
    }
  }

  const pf = facts.platform;
  if (pf && (pf.label || pf.note)) {
    lines.push(`This device: ${pf.label || 'unknown platform'}. ${String(pf.note || '').replace(/\s*\n\s*/g, ' ')}`);
  }

  const l = facts.selfHosted;
  if (l) {
    if (l.status === 'present') {
      lines.push(`This site is serving the model itself: ${l.file} is present on this origin${l.bytes ? ` (${fmtBytes(l.bytes)})` : ''}. The WLlama path loads that copy *first* — same origin, so no CORS preflight and no third-party host to block — and keeps it on this device afterwards. Only the ONNX runtimes still have to reach Hugging Face.`);
    } else if (l.status === 'not-a-model') {
      lines.push(`This origin answered ${l.file} with ${l.contentType ? `${l.contentType}` : 'a page'}${l.bytes ? ` of ${fmtBytes(l.bytes)}` : ''}, not a model — a static host with no such file usually serves its own index page, so it counts as absent. Every load still has to reach huggingface.co.`);
    } else if (l.status === 'not-found') {
      lines.push(`This site is not serving the model itself — ${l.file} is absent on this origin (HTTP ${l.http}), so every load has to reach huggingface.co. \`node scripts/fetch-model.mjs\` (or \`npm run models\`) puts it here; a deploy that runs it serves the weights from its own origin and the browser pre-caches them by itself.`);
    }
    else lines.push(`The self-hosted copy at ${l.url} reported ${SOURCE_STATUS_COPY[l.status] || l.status}.`);
  }

  return lines;
}

/**
 * The one-line fix that follows from the facts. Kept separate from the report
 * so a caller can show the evidence without the advice, or the advice without
 * re-deriving it.
 */
export function modelSourceFixAdvice(facts, classified) {
  const g = facts?.gguf;
  if (!g) return null;
  const where = `TEXT_MODELS in waffle-browser-ai.js (entry "${facts.id}")`;
  if (g.status === 'not-found') return `That GGUF repository is gone. Point hfGgufRepo for this model at a live one in ${where}, or self-host the file.`;
  if (g.status === 'restricted') return 'A gated or private repository can never load from a public page: accept the licence with a token on a machine, then self-host the file with `node scripts/fetch-model.mjs`.';
  if (g.status === 'rate-limited') return 'Hugging Face is rate-limiting this IP. Wait, or self-host the model so the site never asks them again.';
  if (g.status === 'quant-missing' && g.suggested) {
    const quant = g.suggested.quant || quantFromPath(g.suggested.path);
    return `Set hfGgufQuant to ${quant || 'a quant that exists in that repo'} in ${where} — the quant in the table is not published there.`;
  }
  if (g.status === 'no-gguf') return `That repo publishes no GGUF. Change hfGgufRepo in ${where} to a repo that does, or drop the WLlama attempt for this model.`;
  const served = facts.selfHosted;
  const downloadBlocked = classified?.kind === 'blocked-download' || classified?.kind === 'blocked-preflight';
  if (downloadBlocked && served?.status === 'present') {
    const what = classified.kind === 'blocked-preflight' ? 'a blocked preflight' : 'a blocked download';
    return `Hugging Face is out of the WLlama path already: this site serves ${served.file} from its own origin${served.bytes ? ` (${fmtBytes(served.bytes)})` : ''} and that copy is tried first, so ${what} on the CDN should not have stopped it. If WLlama still failed, look at this origin instead — the file being answered as text/html, truncated, or blocked here too. The ONNX runtimes have no same-origin copy and will keep failing until the network allows huggingface.co.`;
  }
  if (classified?.kind === 'blocked-preflight') return 'A plain request for the file succeeded, so the host is reachable and the block is on the preflighted ranged download: allow OPTIONS to huggingface.co and cdn-lfs*.hf.co (or disable privacy extensions for this site) — or take the CDN out of the path entirely by serving the weights from this origin with `node scripts/fetch-model.mjs`, after which the browser pre-caches them itself.';
  if (classified?.kind === 'blocked-download') return 'The repository is reachable and the file exists, so the block is on the download itself: serve it from this origin with `node scripts/fetch-model.mjs` (a deploy that runs it does this automatically), which removes the CDN redirect and the cross-origin preflight, or retry from a network that allows large downloads.';
  if (g.status === 'timeout' || g.status === 'unreachable') return 'The diagnostic call itself could not reach huggingface.co, so treat the network as the suspect before the model: blocked DNS, a firewall, a privacy extension, or no CORS from this origin.';
  if (g.status === 'ok' && g.wouldLoad && g.budgetBytes > 0 && g.wouldLoad.bytes > g.budgetBytes) {
    return `Raise ggufMB for this model in ${where} (the real file is ${fmtBytes(g.wouldLoad.bytes)}), or pick a lighter quant — the budget in the table is what the warnings and the WASM heap check are computed from.`;
  }
  if (classified?.kind === 'memory') return 'The source is fine, so this is the device: pick a smaller model or a lighter quantization preset in Settings → AI Models.';
  if (classified?.kind === 'runtime') return 'The source is fine, so this is the runtime: switch the fallback mode to CPU/WASM — Chromium without shader-f16 aborts the whole WebGPU module.';
  if (classified?.kind === 'stall') return 'The source is fine and the model loaded, so the runtime wedged mid-reply: reload the page (a stuck WASM or WebGPU worker cannot be revived in place) and try a smaller model or CPU/WASM in Settings \u2192 AI Models.';
  return null;
}

/** Drops the session cache; used by tests and by a "check again" action. */
export function clearModelSourceFactsCache() {
  hfDiagCache.clear();
}

/* ------------------------------------------------------------------ *
 * Context budgeting.
 *
 * `n_ctx` is the *total* window: prompt and reply share it. The chat used to
 * reserve 560 tokens for a reply inside a 768-token CPU context, leaving 208
 * tokens (~800 characters) for the system prompt, the question and eight turns
 * of history combined — and a file attachment is clipped to 5200 characters,
 * roughly six times the entire budget. Overflowing the window does not produce
 * a short answer, it produces no answer, which reads as "the AI is broken".
 * ------------------------------------------------------------------ */

export const CTX_MARGIN_TOKENS = 24;
export const WLAMA_CTX_CPU = 1024;
export const WLAMA_CTX_GPU = 2048;
export const ONNX_PROMPT_BUDGET = 1536;

/** Below this much usable wasm heap, a device gets shorter prompts and answers. */
const TIGHT_WASM_BUDGET_BYTES = 1600 * 1024 ** 2;

/**
 * How much this device should be asked to read, and how much to say.
 *
 * The runtimes already fit a conversation into their own context window, so
 * nothing here can overrun anything — this is about wall clock. On a CPU-only
 * tab almost all of the time goes into *generating* tokens, not reading them: a
 * reply capped at 320 tokens instead of 560 is a reply that arrives roughly 40%
 * sooner, and on a tablet that is the difference between an answer and a
 * spinner. Prompt characters are capped for the same reason in the other
 * direction — a 3,200-character paste costs prompt processing before the first
 * token, and the runtime was going to clip it anyway.
 *
 * Deliberately derived from the diagnostics rather than from the user agent: the
 * same browser on a phone and on a desktop gets different numbers, and a device
 * that lies about its memory is still budgeted by what the wasm heap can hold.
 */
export function aiSpeedProfile(diag = null) {
  const budget = Number(diag?.wasmBudgetBytes) || 0;
  const memGB = Number(diag?.deviceMemoryGB) || 0;
  const tight = Boolean(diag) && (
    diag.memoryTightPlatform === true ||
    (budget > 0 && budget < TIGHT_WASM_BUDGET_BYTES) ||
    (memGB > 0 && memGB < 4)
  );
  return {
    tight,
    maxTokens: tight ? 320 : 520,
    promptChars: tight ? 1600 : 3200,
    onnxPromptBudget: tight ? 1024 : ONNX_PROMPT_BUDGET
  };
}
export const MAX_HISTORY_MESSAGES = 8;

/**
 * Rough token count. Deliberately conservative (3.5 chars/token rather than 4):
 * over-estimating costs a little context, under-estimating overflows the window
 * and the model returns nothing.
 */
export function estimateTokens(text) {
  const s = String(text ?? '');
  return s ? Math.ceil(s.length / 3.5) : 0;
}

/**
 * Clip to a character budget keeping both ends. A file attachment usually
 * matters at the top (what it is) and the bottom (the conclusion), and a
 * question keeps its opening words; the middle is the cheapest thing to lose.
 */
export function clipToCharBudget(text, maxChars) {
  const s = String(text ?? '');
  if (maxChars <= 0) return '';
  if (s.length <= maxChars) return s;
  if (maxChars < 80) return s.slice(0, maxChars);
  const head = Math.floor(maxChars * 0.7);
  const tail = Math.max(0, maxChars - head - 40);
  return `${s.slice(0, head)}\n\u2026[trimmed to fit the model\u2019s context window]\u2026\n${tail ? s.slice(s.length - tail) : ''}`;
}

/** The rule that separates what was just asked from everything before it. */
const PREVIOUS_MESSAGES_RULE = '___________PREVIOUS MESSAGES________';

/** How much of a digested answer survives, in characters. */
const HISTORY_TURN_CHARS = 600;

/**
 * Shorten one old ANSWER so it can stay in the window instead of being thrown out of it.
 *
 * What survives is the head and the tail, because that is where a reply says what it is doing
 * and what it concluded. The middle is the cheapest thing to lose, and the part a person
 * rereading their own transcript least needs the model to still be holding.
 *
 * Code fences are removed before any cutting happens, whole rather than clipped, because an
 * unclosed fence in front of a small model is not a gap in the history \u2014 it is an instruction to
 * finish the block, which is one of the ways a story about a robot became a list of utilities.
 *
 * It is called on assistant turns only. `fitChatToTokenBudget` is where that rule lives, and the
 * reason it lives there is written on the line that enforces it.
 */
export function compressHistoryTurn(content) {
  const stripped = String(content ?? '')
    .replace(/```[\s\S]*?```/g, ' [code omitted] ')
    .replace(/```[\s\S]*$/g, ' [unfinished code omitted] ');
  if (stripped.length <= HISTORY_TURN_CHARS) return `${stripped.trim()} [compressed]`;
  return `${clipToCharBudget(stripped, HISTORY_TURN_CHARS).trim()} [compressed]`;
}

/**
 * Lead the turn with what the visitor just typed, and mark the rest as history.
 *
 * Two turns in the last week failed the same way, and the fold is what proved it. Asked
 * for a story about a robot, a small GGUF model opened its reasoning with: *the user says
 * "You are Sir Waffle, a helper in bitesizedutil…"* — it had read the system prompt as the
 * request, then answered THAT and never mentioned the robot. The same shape appears in the
 * fit below when the budget is exhausted and `kept` comes back empty: a model handed a
 * system prompt and no question will invent a question, and what it invents is its own
 * description.
 *
 * Sending the turns in the order a transcript reads (oldest first) also asks a
 * sub-two-billion-parameter model to find the live instruction at the *end* of everything,
 * which is the worst place for attention to put it. So the newest message goes first under
 * `Current Message:`, and anything older follows the rule, labelled `role:` line by line —
 * the format the request specified, kept literal because a test pins it and because the
 * label is doing the work: history under a heading that says history cannot be mistaken for
 * an instruction.
 *
 * Returns the list untouched when there is nothing to lead with, when the newest turn is
 * not the last one (a continuation rather than a question), or when the newest turn is not
 * text — a message carrying an image array must keep its structure for the template.
 */
export function buildTurnMessages(messages) {
  const list = Array.isArray(messages) ? messages : [];
  if (list.length < 2) return list;
  let newest = -1;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i]?.role === 'user' && typeof list[i].content === 'string') { newest = i; break; }
  }
  if (newest < 0 || newest !== list.length - 1) return list;

  const current = list[newest].content;
  const earlier = list.slice(0, newest).filter(m => typeof m?.content === 'string');
  if (!earlier.length) return list;
  // Verbatim, every turn. Shortening is not this function's decision to make: the fitter below
  // is where a turn earns its place by being short, and it only ever asks that of an answer.
  const history = earlier.map(m => `${m.role}: ${m.content}`).join('\n\n');
  return [{
    role: 'user',
    content: `Current Message:\n\n${current}\n\n${PREVIOUS_MESSAGES_RULE}\n\n${history}`
  }];
}

/**
 * Fit a conversation into `promptBudget` tokens, newest first.
 *
 * Dropping the *oldest* history is free; dropping the newest message would
 * generate a reply to nothing, so when the newest one is too big it is clipped
 * instead of discarded. Returns the messages to send and the tokens they cost
 * (excluding the system prompt) so the caller can size the reply.
 *
 * That last sentence used to be a lie about the newest message, which is the other half of
 * the bug above: the clip only ran `if (!kept.length && room > 40)`, so a budget smaller
 * than forty tokens dropped the visitor's question whole and generated a reply to nothing.
 * Now the newest turn is always sent, clipped to whatever room is left, because a question
 * cut in half is still a question and a question absent is a prompt about the prompt.
 */
export function fitChatToTokenBudget({ systemPrompt, messages, promptBudget, maxMessages = MAX_HISTORY_MESSAGES, systemShare = 0.4 }) {
  const budget = Math.max(0, Math.floor(promptBudget));
  // The system prompt is fitted as well. A long one can consume the entire
  // window before the visitor’s question arrives, and nothing downstream
  // re-checks it, so it is capped at a share of the budget and clipped like any
  // other message. Callers must send the returned `systemPrompt`, not the input.
  const sysCap = Math.max(32, Math.floor(budget * systemShare));
  let sys = systemPrompt == null ? '' : String(systemPrompt);
  if (estimateTokens(sys) > sysCap) sys = clipToCharBudget(sys, Math.floor(sysCap * 3.5));
  const sysTokens = estimateTokens(sys);
  let room = Math.max(0, budget - sysTokens);
  const usable = (Array.isArray(messages) ? messages : [])
    .filter(m => m?.role && typeof m.content === 'string')
    .slice(-maxMessages);

  const kept = [];
  let usedTokens = 0;
  for (let i = usable.length - 1; i >= 0; i--) {
    const m = usable[i];
    const t = estimateTokens(m.content);
    if (t <= room) {
      kept.unshift({ role: m.role, content: m.content });
      room -= t;
      usedTokens += t;
      continue;
    }
    // It does not fit whole. If it is an old ANSWER, it can still earn its place by arriving
    // short: the head of it, the tail of it, its code dropped, and `[compressed]` on the end
    // saying what happened. The alternative was to lose the turn and everything behind it, which
    // throws away the one thing a digested answer still carries — what the model concluded. Each
    // digest is taken only while it fits the room that is left, so this can never spend a window
    // nobody has.
    if (m.role === 'assistant') {
      const digest = compressHistoryTurn(m.content);
      const dt = estimateTokens(digest);
      if (dt <= room) {
        kept.unshift({ role: m.role, content: digest });
        room -= dt;
        usedTokens += dt;
        continue;
      }
    }

    // A message the VISITOR typed is never rewritten to make room. Whole, or gone, and the turns
    // behind it go with it. The version that shipped in 1.4.8.5 compressed by position instead,
    // user turns included, so a five-line message — a function, and the question about it —
    // arrived at the model as `user: Here is my function: [compressed]`. The code was gone, the
    // question was gone, and the bracketed word was the only evidence anything had been taken.
    // Nobody agreed to that, and a summary of someone's own words they never asked for is not
    // compression; it is the assistant answering a question they did not ask.
    //
    // Dropping is the honest failure beside it. It is counted in `dropped`, it is what the
    // budget asked for rather than what a guess decided, and the transcript on screen and in
    // storage keeps every character that was typed.
    if (!kept.length) {
      // The turn being answered is never the thing that does not fit. Room this small used
      // to drop the question outright; it is now clipped to whatever is left, and if that is
      // nothing, to the thirty-two tokens that a reply can at least be aimed at.
      const floor = Math.max(32, room);
      const clipped = clipToCharBudget(m.content, Math.floor(floor * 3.5));
      kept.unshift({ role: m.role, content: clipped });
    }
    // Older history cannot fit either once a newer message did not.
    break;
  }
  const turn = buildTurnMessages(kept);
  return {
    systemPrompt: sys,
    messages: turn,
    promptTokens: turn.reduce((n, m) => n + estimateTokens(m.content), 0),
    systemTokens: sysTokens,
    dropped: usable.length - kept.length
  };
}

async function fetchHfTree(repo, signal) {
  if (hfTreeCache.has(repo)) return hfTreeCache.get(repo);
  const pending = (async () => {
    const res = await fetch(`${HF_BASE}/api/models/${repo}/tree/main?recursive=true`, {
      headers: { Accept: 'application/json' },
      signal
    });
    if (!res.ok) throw new Error(`HF repo lookup failed (${res.status}) for ${repo}`);
    const files = await res.json();
    return Array.isArray(files) ? files : [];
  })();
  hfTreeCache.set(repo, pending);
  try {
    return await pending;
  } catch (err) {
    hfTreeCache.delete(repo);
    throw err;
  }
}

function ggufCandidates(files) {
  return files.filter(
    f => f?.type === 'file' && typeof f.path === 'string' && /\.gguf$/i.test(f.path) && !/mmproj/i.test(f.path)
  );
}

function hasOnnxWeights(files) {
  return files.some(
    f => f?.type === 'file' && typeof f.path === 'string' && /\.onnx$/i.test(f.path) && !/\.onnx_data$/i.test(f.path)
  );
}

/**
 * transformers.js can only load a repo that actually ships ONNX weights.
 * Several official repos (e.g. HuggingFaceTB/SmolLM2-*) publish safetensors
 * only, which used to burn a full tokenizer download and then fail. Probe the
 * candidates once and remember the winner.
 */
export async function resolveOnnxRepo(modelCfg, signal) {
  const candidates = [...new Set([modelCfg?.hfId, ...(modelCfg?.hfIdAlts || [])].filter(Boolean))];
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];
  const remembered = readCachePref(`bite-ai-onnx-repo:${modelCfg.id}`, '');
  if (remembered && candidates.includes(remembered)) return remembered;
  for (const repo of candidates) {
    try {
      if (hasOnnxWeights(await fetchHfTree(repo, signal))) {
        writeCachePref(`bite-ai-onnx-repo:${modelCfg.id}`, repo);
        return repo;
      }
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
    }
  }
  return candidates[0];
}

/* ------------------------------------------------------------------ *
 * ONNX Runtime assets
 * ------------------------------------------------------------------ */

async function blobifyJsModule(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  let code = await res.text();
  // Same neutralising transformers.js applies for non-Chrome browsers.
  code = code.replaceAll('globalThis.process?.versions?.node', 'false');
  return URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
}

let ortPathsPromise = null;
let ortPathsKey = '';

// Every value here is the outcome of a probe that ran, or `unknown` because none
// has. The point of keeping it is that a reader of the log can tell "ORT was
// handed a re-wrapped factory" from "ORT was left on its own default" -- the two
// look identical from the outside and fail completely differently.
const ortStatus = { source: 'unknown', mode: '', base: '', why: '', suffix: '' };

/**
 * Two things break the ORT WASM backend *after* a model has already downloaded
 * perfectly -- which is exactly the "downloads fine but errors responding"
 * symptom:
 *
 * 1. Build mismatch. The chat pipeline reaches ORT through
 *    @huggingface/transformers, which pins its OWN onnxruntime-web build (a dev
 *    pre-release nested inside the package). The top-level onnxruntime-web that
 *    `dist/ort/` mirrors belongs to the image pipeline. Handing ORT JS from one
 *    build a WASM factory from the other throws `version mismatch`. The build
 *    therefore emits the chat runtime into `dist/ort-chat/` and we look there
 *    first, falling back to `dist/ort/` when both are the same build.
 *
 * 2. MIME. GitHub Pages serves the app from a sub-path and can answer `.mjs`
 *    with a non-JavaScript type; ORT `import()`s the factory URL directly
 *    whenever it is same-origin, so a wrong Content-Type kills it. Re-wrapping
 *    the factory in a `text/javascript` blob URL sidesteps the server headers
 *    entirely, so that is always what we hand over.
 *
 * When neither local runtime is reachable we return null, which leaves
 * transformers.js on its own jsDelivr default -- that one always matches.
 */
const ORT_CHAT_BASES = ['ort-chat/', 'ort/'];

async function readOrtRuntimeVersion(ortBase) {
  // Written by the build next to the copied runtime. Absent on an older cached
  // deploy, in which case we simply cannot check and must trust the copy.
  try {
    const res = await fetch(`${ortBase}ort-version.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    const json = await res.json();
    return typeof json?.version === 'string' && json.version ? json.version : null;
  } catch {
    return null;
  }
}

/**
 * @returns a probe result that always says what it found:
 *   `{ mjs, wasm, base, versionOk }` when the runtime can be handed to ORT as a
 *   blob, or `{ why, base, versionOk }` when it cannot. `versionOk` is what
 *   decides whether the directory may still be used as a plain path -- a runtime
 *   whose version is known to be wrong must never be handed over, but one that
 *   merely could not be re-wrapped is still a perfectly good directory to point
 *   ORT at.
 */
async function probeOrtRuntime(ortBase, suffix, expectedVersion) {
  let versionOk = true;
  if (expectedVersion) {
    const shipped = await readOrtRuntimeVersion(ortBase);
    // A stale or foreign runtime is worse than no runtime at all: ORT would
    // download the whole model and then refuse to build a session.
    if (shipped && shipped !== expectedVersion) {
      return { base: ortBase, versionOk: false, why: `version:${shipped}!=${expectedVersion}` };
    }
    // No version file is not a mismatch. `readOrtRuntimeVersion` returns null on
    // an older cached deploy that predates the file, and the rule there has always
    // been that we cannot check, so we trust the copy -- refusing it would break
    // exactly the deploys the check was added to protect.
  }
  const mjsUrl = `${ortBase}ort-wasm-simd-threaded${suffix}.mjs`;
  const wasmUrl = `${ortBase}ort-wasm-simd-threaded${suffix}.wasm`;
  let res = null;
  try {
    res = await fetch(mjsUrl, { headers: { Range: 'bytes=0-15' } });
  } catch (err) {
    return { base: ortBase, versionOk, why: `unreachable:${err?.message || err}` };
  }
  if (!res || (!res.ok && res.status !== 206)) {
    return { base: ortBase, versionOk, why: `mjs-http:${res ? res.status : 'no-response'}` };
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  // GitHub Pages answers missing files with its 404 HTML page -- never treat
  // that as a JS module.
  if (ct.includes('text/html')) return { base: ortBase, versionOk, why: 'mjs-served-as-html' };
  try {
    return { mjs: await blobifyJsModule(mjsUrl), wasm: wasmUrl, base: ortBase, versionOk, why: '' };
  } catch (err) {
    return { base: ortBase, versionOk, why: `rewrap:${err?.message || err}` };
  }
}

/**
 * @returns `{ mode, mjs, wasm, base, why }` where mode is
 *   `'blob'`  -- the factory was re-wrapped as a `text/javascript` blob, which
 *               is what sidesteps the host's Content-Type entirely;
 *   `'dir'`   -- the factory could not be re-wrapped, so ORT is pointed straight
 *               at the directory instead. Still a runtime that matches the
 *               version transformers.js pins, which matters because the default
 *               it would otherwise keep is `dist/assets/` -- the one directory
 *               the build deliberately empties of ONNX runtimes, so leaving it
 *               alone is not a neutral outcome, it is a guaranteed 404 that
 *               reaches ORT as a SyntaxError from whatever the host answered
 *               with;
 *   `'none'`  -- nothing on this origin can be used, and `why` says what was
 *               tried.
 *
 * Only a resolution that can actually be used is cached. A failure is not a
 * fact about the device, so the next turn probes again instead of inheriting a
 * network blip for the rest of the session.
 */
export function resolveOrtWasmPaths(diag, expectedVersion) {
  const suffix = diag?.isOldIOS && !diag?.hasWebGPU ? '' : '.asyncify';
  // Keyed, not unconditional: `suffix` comes from the device profile, and
  // `setDeclaredOS()` clears that profile mid-session. Serving a resolution made
  // for one profile to another would hand ORT a runtime build it cannot use.
  const key = `${suffix}|${expectedVersion || ''}`;
  if (ortPathsPromise && ortPathsKey !== key) ortPathsPromise = null;
  ortPathsKey = key;
  if (!ortPathsPromise) {
    const running = (async () => {
      let dirFallback = null;
      const tried = [];
      for (const rel of ORT_CHAT_BASES) {
        const base = resolveAssetUrl(rel);
        const probe = await probeOrtRuntime(base, suffix, expectedVersion)
          .catch(err => ({ base, versionOk: false, why: `probe:${err?.message || err}` }));
        if (probe.mjs) return { mode: 'blob', mjs: probe.mjs, wasm: probe.wasm, base, why: '' };
        tried.push(`${rel}=${probe.why}`);
        if (probe.versionOk && !dirFallback) dirFallback = { base, suffix };
      }
      if (dirFallback) {
        return {
          mode: 'dir',
          mjs: null,
          wasm: `${dirFallback.base}ort-wasm-simd-threaded${dirFallback.suffix}.wasm`,
          base: dirFallback.base,
          why: tried.join('|')
        };
      }
      return { mode: 'none', mjs: null, wasm: null, base: null, why: tried.join('|') || 'no-bases' };
      /* reached only through the catch below */
    })().catch(err => ({ mode: 'none', mjs: null, wasm: null, base: null, why: `resolve:${err?.message || err}` }));
    ortPathsPromise = running.then(result => {
      if (result.mode === 'none') ortPathsPromise = null;
      const changed = ortStatus.mode !== result.mode || ortStatus.why !== result.why;
      ortStatus.source = result.mode === 'none' ? 'ort-default' : `local:${result.mode}`;
      ortStatus.mode = result.mode;
      ortStatus.base = result.base || '';
      ortStatus.why = result.why || '';
      ortStatus.suffix = suffix;
      if (changed) {
        // One line per change, and it is the line that answers "why did the WASM
        // backend fail" without a browser in front of me.
        telLog('ai', 'ort_runtime', {
          source: ortStatus.source,
          base: ortStatus.base || null,
          expectedVersion: expectedVersion || 'unknown',
          why: ortStatus.why || null
        });
      }
      return result;
    });
  }
  return ortPathsPromise;
}

/** What the last resolution decided, for the log. Never a guess: `unknown` until it runs. */
export function ortRuntimeStatus() {
  return { ...ortStatus };
}

async function getTransformers() {
  const mod = await import('@huggingface/transformers');
  if (mod.env) {
    mod.env.allowLocalModels = false;
    if (mod.env.backends?.onnx?.wasm) {
      const diag = await detectDeviceDiagnostics().catch(() => ({ hasWebGPU: false, isOldIOS: false, canThread: false, wasmBudgetBytes: 1024 ** 3 }));
      const ortVersion = mod.env.backends.onnx.versions?.web || mod.env.versions?.web || '';
      const paths = await resolveOrtWasmPaths(diag, ortVersion);
      if (paths.mode === 'blob') {
        mod.env.backends.onnx.wasm.wasmPaths = { mjs: paths.mjs, wasm: paths.wasm };
      } else if (paths.mode === 'dir') {
        // A string base is ORT's own classic form: it appends the runtime
        // filename itself. Better a directory that holds the right build than
        // the bundled default, which holds nothing at all.
        mod.env.backends.onnx.wasm.wasmPaths = paths.base;
      }
      // `mode: 'none'` deliberately leaves the default in place -- there is
      // nothing on this origin to point at -- but ortRuntimeStatus() now says so,
      // and says what was tried, instead of leaving the reader to infer it from a
      // SyntaxError two minutes later.
      if (!diag.canThread) {
        // No COOP/COEP on static hosts → no SharedArrayBuffer → ORT must stay
        // single-threaded or it fails to spawn its worker pool.
        mod.env.backends.onnx.wasm.numThreads = 1;
      }
      if ((diag.wasmBudgetBytes || 0) < 1.4 * 1024 ** 3) {
        // Pre-loading keeps a second ~29 MB copy of the runtime in the JS heap;
        // on a tight device streaming compilation is the cheaper option.
        mod.env.useWasmCache = false;
      }
    }
  }
  return mod;
}

async function getBrowserGenerator(modelCfg, preferredDevice, onStatus, withVision = false) {
  const preset = QUANT_PRESETS.find(q => q.id === getSelectedQuantPreset()) || QUANT_PRESETS[0];
  const cacheKey = `${modelCfg.id}:${withVision ? 'vision:' : ''}${preferredDevice}:${preset.id}`;
  if (pipeCache.has(cacheKey)) return pipeCache.get(cacheKey);
  await disposeWllama();
  await disposeBrowserModels(cacheKey);
  const promise = (async () => {
    const mod = await getTransformers();
    const { pipeline, AutoTokenizer, AutoProcessor, Qwen3_5ForCausalLM, Qwen3_5ForConditionalGeneration } = mod;
    onStatus?.({ state: 'loading', detail: `Loading ${modelCfg.label}${withVision ? ' Vision' : ''} (${preferredDevice.toUpperCase()})…` });

    // Only a repo that really ships ONNX weights can load; picking the wrong
    // one wastes a full tokenizer download before failing.
    const repo = await resolveOnnxRepo(modelCfg);

    const progress_callback = p => {
      markInferenceBeat();
      if (p?.status === 'progress' && typeof p.progress === 'number') {
        onStatus?.({
          state: 'downloading',
          detail: `Downloading ${modelCfg.label}: ${Math.round(p.progress)}%`
        });
      }
    };

    if (modelCfg.loader === 'qwen3_5') {
      if (withVision && Qwen3_5ForConditionalGeneration && AutoProcessor) {
        const processor = await AutoProcessor.from_pretrained(repo, { progress_callback });
        const model = await Qwen3_5ForConditionalGeneration.from_pretrained(repo, {
          device: preferredDevice,
          dtype: { embed_tokens: 'q4', vision_encoder: 'q4', decoder_model_merged: 'q4' },
          progress_callback
        });
        return { kind: 'qwen3_5_vision', processor, tokenizer: processor.tokenizer, model, device: preferredDevice, repo };
      }
      const tokenizer = await AutoTokenizer.from_pretrained(repo, { progress_callback })
        .catch(async () => {
          const proc = await AutoProcessor.from_pretrained(repo, { progress_callback });
          return proc.tokenizer || proc;
        });
      const dtypeMap = typeof modelCfg.dtype === 'object'
        ? modelCfg.dtype
        : { embed_tokens: 'q4', decoder_model_merged: 'q4' };
      const model = await Qwen3_5ForCausalLM.from_pretrained(repo, {
        device: preferredDevice,
        dtype: dtypeMap,
        progress_callback
      });
      return { kind: 'qwen3_5', tokenizer, model, device: preferredDevice, repo };
    }

    const diag = await detectDeviceDiagnostics().catch(() => ({ hasF16: false }));
    const wantF16 = preferredDevice === 'webgpu' && preset.onnxDtype === 'q4f16' && diag.hasF16;
    const dtypeOrder = wantF16
      ? ['q4f16', 'q4', 'int8']
      : ['q4', 'int8', ...(preferredDevice === 'webgpu' && diag.hasF16 ? ['q4f16'] : [])];

    let gen;
    const dtypeErrors = [];
    for (const dt of dtypeOrder) {
      try {
        gen = await pipeline('text-generation', repo, {
          device: preferredDevice,
          dtype: dt,
          progress_callback
        });
        break;
      } catch (err) {
        dtypeErrors.push(`${dt}: ${err?.message || err}`);
      }
    }
    if (!gen) {
      throw new Error(
        `ONNX ${preferredDevice.toUpperCase()} load failed for ${modelCfg.label} (${repo}) — ${dtypeErrors.join(' / ').slice(0, 400)}`
      );
    }
    return { kind: 'pipeline', gen, device: preferredDevice, repo };
  })();
  pipeCache.set(cacheKey, promise);
  try {
    return await promise;
  } catch (err) {
    pipeCache.delete(cacheKey);
    throw err;
  }
}

/**
 * The rows whose chat template is known to read an `enable_thinking` keyword.
 *
 * Read that line again before using this function to answer anything else, because the
 * bug this file has had twice is exactly the mistake of letting it. This is not a list of
 * models that reason — nobody can know that from an identifier, and `bartowski/Reasoning-0.5b-GGUF`,
 * `deepseek-ai/DeepSeek-R1-Distill-Qwen-1.5B` and a quantise-your-own QwQ are all reasoners
 * that do not appear here. It is a list of templates that accept one optional keyword and
 * ignore it harmlessly when they do not recognise it, which is a claim about a file inside a
 * repository rather than about what a model does.
 *
 * What a model actually emits is read unconditionally, by every engine, whoever it is called.
 */
const THINKING_SWITCH_MODEL_IDS = ['qwen3-0.6b'];

/**
 * Whether a repository's chat template is known to take the switch, guessed from its name.
 *
 * The Qwen3 family are hybrid reasoners that all ship the same template with the same
 * keyword, so for *that* question the name is genuinely the reliable part — and the table id
 * alone would miss it, because a Qwen 3 repository picked in the search or pasted into
 * Settings arrives as the row `custom-gguf`. Choosing by hand is now the main way to choose.
 *
 * The cost of getting this wrong is one ignored keyword in a template call. It used to be
 * much higher than that, because this predicate also decided whether the readers looked for
 * thinking at all, and a reasoner with a name that did not match had its working streamed
 * past them and thrown away. That gate is gone: a name selects a keyword, never what you see.
 */
export function repoTakesThinkingSwitch(repo) {
  return /qwen3/i.test(String(repo ?? ''));
}

/**
 * Whether to pass `enable_thinking` to this template, given the table id and the repository.
 *
 * What is left of `promptListForModel`, which appended Qwen3's soft `/no_think` to the last
 * user message so the answer would arrive in the field the reader took. Nothing is appended
 * to a visitor's message any more: `/think` and `/no_think` typed in the box still mean what
 * they say, and every other message gets the model's own default. The one thing still worth
 * asking a template politely is whether it would rather not spend tokens on reasoning,
 * because that changes what the device has to compute — and that question only makes sense
 * of a template that has the keyword to answer it.
 */
export function templateOffersThinkingSwitch(modelId, repo = '') {
  return THINKING_SWITCH_MODEL_IDS.includes(modelId) || repoTakesThinkingSwitch(repo);
}

/**
 * Whether the visitor asked this turn not to think, in their own words.
 *
 * Read off the newest user message and nothing else: a `/no_think` three turns back was
 * a choice about that turn, and carrying it forward would let one word in one message
 * decide the rest of the conversation.
 */
export function askedNotToThink(messages) {
  const list = Array.isArray(messages) ? messages : [];
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i]?.role !== 'user') continue;
    const content = list[i]?.content;
    // Only a plain string can carry the switch. A turn with an image in it hands this a
    // content that is not one, and `String()` on it would flatten a structure into the
    // words "[object Object]" and then search that for something nobody typed.
    if (typeof content !== 'string') return false;
    return /\/no_think\b/.test(content);
  }
  return false;
}

/**
 * Whether to send the keyword on this turn: the template offers it, and nobody said not to.
 *
 * Scope it here, in the name, because the last function that answered this question was
 * written to decide what the readers displayed, and that was wrong. Every engine splits the
 * tags out of what it is given and forwards whatever reasoning field arrives, whatever the
 * model is called; this predicate reaches one argument of `apply_chat_template` and nowhere
 * else. Renamed at the same time as it was narrowed, so a future reader cannot pick the old
 * name up and mean the old question by it.
 */
export function sendThinkingSwitch(modelId, repo, messages) {
  return templateOffersThinkingSwitch(modelId, repo) && !askedNotToThink(messages);
}


/**
 * The thinking of one turn, whichever spelling it arrived in.
 *
 * An engine that separates reasoning into a field of its own and one that leaves the
 * tags inside the text produce the same thing to look at, and a model does not use both
 * spellings in one reply — so this is a join that in practice picks one of the two, and
 * the other is empty.
 */
function reasoningText(...parts) {
  return parts.map(p => String(p ?? '').trim()).filter(Boolean).join('\n\n');
}

export async function streamBrowserChat({
  modelId,
  messages,
  imageUrls = [],
  systemPrompt,
  maxTokens = 520,
  temperature = 0.7,
  preferredDevice,
  signal,
  onStatus,
  onToken,
  onReasoning
}) {
  const cfg = TEXT_MODELS.find(m => m.id === modelId);
  if (!cfg || !cfg.hfId) throw new Error(`No browser ONNX model configured for: ${modelId}`);

  // The reply budget control, if somebody moved it. Untouched, this returns the
  // caller's own number, so an ordinary turn is unchanged down to the parameter.
  maxTokens = defaultReplyTokens(maxTokens);

  const diag = await detectDeviceDiagnostics();
  const device = resolveOnnxDevice(diag, preferredDevice);
  const useVision = cfg.loader === 'qwen3_5' && Array.isArray(imageUrls) && imageUrls.length > 0;
  const loaded = await getBrowserGenerator(cfg, device, onStatus, useVision);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const { TextStreamer, RawImage } = await getTransformers();
  onStatus?.({ state: 'generating', detail: `${cfg.label}${useVision ? ' Vision' : ''} · ${loaded.device.toUpperCase()}` });

  // Fit by tokens, not by message count: eight long turns overflow the window
  // and the model then answers with nothing at all.
  // The same resolver the GGUF runtimes use, so the Context window control is a control and not
  // a decoration on two of the three engines. With nothing set this returns ONNX_PROMPT_BUDGET
  // exactly, which is the number this path has always fitted against; the point of routing it
  // through one function is that "wired" stops being a claim about each engine separately.
  const onnxWindow = contextWindowFor(ONNX_PROMPT_BUDGET, { deviceMemoryGB: deviceMemoryGB() });
  const onnxFit = fitChatToTokenBudget({
    systemPrompt,
    messages,
    promptBudget: onnxWindow
  });
  const chat = [];
  if (onnxFit.systemPrompt) chat.push({ role: 'system', content: onnxFit.systemPrompt });
  const recent = onnxFit.messages;
  for (let i = 0; i < recent.length; i++) {
    const m = recent[i];
    if (!m?.role || typeof m.content !== 'string') continue;
    if (loaded.kind === 'qwen3_5_vision' && i === recent.length - 1 && m.role === 'user') {
      chat.push({
        role: 'user',
        content: [
          ...imageUrls.map(() => ({ type: 'image' })),
          { type: 'text', text: m.content }
        ]
      });
    } else {
      chat.push({ role: m.role, content: m.content });
    }
  }

  let acc = '';
  let thoughtSoFar = '';
  // This engine decodes tokens, so a model that thinks hands its thinking over as text
  // with the tags still on it — the same tags `stripModelScaffolding` has always taken
  // off the answer. Split first, then clean: the answer half is what gets rendered, and
  // the thinking half is what gets shown as thinking. The caller is handed the whole of
  // it each time rather than a slice, because a block arrives interleaved with the reply
  // and a slice appended at the wrong end is a sentence in the wrong order on screen.
  // One use, and one only: whether to ask the template not to spend compute on reasoning.
  // Whether the thinking is *shown* is not this predicate's business — it is decided by
  // whether there is any, which is a fact about the stream rather than about the name.
  const offerThinking = sendThinkingSwitch(modelId, cfg.hfId, messages);
  const noteThinking = whole => {
    const parts = splitReasoning(whole);
    if (parts.thought && parts.thought !== thoughtSoFar) {
      thoughtSoFar = parts.thought;
      onReasoning?.(thoughtSoFar, { open: parts.open });
    }
    return parts;
  };
  const tokenizer = (loaded.kind === 'qwen3_5' || loaded.kind === 'qwen3_5_vision')
    ? loaded.tokenizer
    : loaded.gen.tokenizer;
  const streamer = new TextStreamer(tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function(text) {
      markInferenceToken();
      if (signal?.aborted) return;
      acc += text;
      const cleaned = stripModelScaffolding(noteThinking(acc).said, { streaming: true });
      onToken?.(text, cleaned);
    }
  });

  if (loaded.kind === 'qwen3_5_vision') {
    const rawImgs = await Promise.all(imageUrls.map(u => RawImage.fromURL(u)));
    const promptStr = loaded.processor.apply_chat_template(chat, {
      tokenize: false,
      add_generation_prompt: true,
      enable_thinking: offerThinking
    });
    const inputs = await loaded.processor(promptStr, rawImgs);
    if (!inputs?.pixel_values) {
      throw new Error('Vision processor did not encode image pixels.');
    }
    const out = await loaded.model.generate({
      ...inputs,
      max_new_tokens: maxTokens,
      // transformers.js takes top_p / top_k / repetition_penalty / seed but has
      // no min-p, so min-p is left out of this path rather than mapped onto a
      // number that means something else.
      ...samplingForTransformers(temperature),
      streamer
    });
    if (!acc && out) {
      const inputLen = inputs.input_ids?.dims?.[1] || 0;
      const decoded = loaded.processor.batch_decode(out.slice(null, [inputLen, null]), { skip_special_tokens: true })?.[0] || '';
      acc = decoded;
      onToken?.(decoded, noteThinking(acc).said);
    }
    return stripModelScaffolding(acc).trim();
  }

  if (loaded.kind === 'qwen3_5') {
    const promptStr = tokenizer.apply_chat_template(chat, {
      tokenize: false,
      add_generation_prompt: true,
      enable_thinking: offerThinking
    });
    const inputs = tokenizer(promptStr);
    const out = await loaded.model.generate({
      ...inputs,
      max_new_tokens: maxTokens,
      ...samplingForTransformers(temperature),
      streamer
    });
    if (!acc && out) {
      const inputLen = inputs.input_ids?.dims?.[1] || 0;
      const decoded = tokenizer.decode(out[0].slice(inputLen), { skip_special_tokens: true });
      acc = decoded;
      onToken?.(decoded, noteThinking(acc).said);
    }
    return stripModelScaffolding(acc).trim();
  }

  const out = await loaded.gen(chat, {
    max_new_tokens: maxTokens,
    ...samplingForTransformers(temperature),
    streamer
  });

  if (!acc && out?.[0]?.generated_text) {
    const last = out[0].generated_text;
    const text = Array.isArray(last) ? (last[last.length - 1]?.content || '') : String(last);
    acc = text;
    onToken?.(text, stripModelScaffolding(noteThinking(acc).said, { streaming: true }));
  }
  return stripModelScaffolding(acc, { dropUnclosedThink: true }).trim();
}

/* ------------------------------------------------------------------ *
 * GGUF selection (WLlama) — size aware
 * ------------------------------------------------------------------ */

function ggufUrlFor(repo, file) {
  return `${HF_BASE}/${repo}/resolve/main/${file}`;
}

function firstShardOf(candidates, p) {
  const m = p.match(/^(.+)-(\d{5})-of-(\d{5})\.gguf$/i);
  if (!m) return p;
  const first = `${m[1]}-00001-of-${m[3]}.gguf`;
  return candidates.some(c => c.path === first) ? first : p;
}

function shardTotalBytes(candidates, firstPath) {
  const m = firstPath.match(/^(.+)-(\d{5})-of-(\d{5})\.gguf$/i);
  if (!m) return candidates.find(c => c.path === firstPath)?.size || 0;
  const prefix = `${m[1]}-`;
  const suffix = `-of-${m[3]}.gguf`;
  let total = 0;
  for (const c of candidates) {
    if (c.path.startsWith(prefix) && c.path.endsWith(suffix)) total += c.size || 0;
  }
  return total || (candidates.find(c => c.path === firstPath)?.size || 0);
}

/**
 * Pick the best GGUF in a repo for the active quant preset.
 * `budgetBytes` (0 = no limit) skips quants that cannot possibly fit in this
 * device's WASM heap, so we stop downloading 700 MB that would only abort
 * during load. When nothing fits, the smallest file is used anyway and the
 * caller is told the size.
 */
async function resolveBestHFGguf(repo, preferredQuants, signal, budgetBytes = 0, { strict = false } = {}) {
  const files = await fetchHfTree(repo, signal);
  const candidates = ggufCandidates(files);
  if (!candidates.length) throw new Error(`No GGUF files found in ${repo}`);

  const choose = hits => {
    // Dedupe by first shard, then sort by the *total* bytes of the whole shard
    // set. Sorting on one shard's size picks the wrong model for any sharded
    // repo, and without the dedupe the same file could be chosen twice.
    const seen = new Map();
    for (const c of hits) {
      const file = firstShardOf(candidates, c.path);
      if (seen.has(file)) continue;
      seen.set(file, { file, path: c.path, sizeBytes: shardTotalBytes(candidates, file), size: c.size || 0 });
    }
    const sized = [...seen.values()].sort((a, b) =>
      (a.sizeBytes || a.size || Infinity) - (b.sizeBytes || b.size || Infinity));
    const fitting = budgetBytes > 0 ? sized.filter(x => x.sizeBytes > 0 && x.sizeBytes <= budgetBytes) : [];
    const chosen = (fitting.length ? fitting : sized)[0];
    if (!chosen) throw new Error(`No usable GGUF file in ${repo}`);
    return {
      file: chosen.file,
      path: chosen.path,
      sizeBytes: chosen.sizeBytes,
      overBudget: Boolean(budgetBytes > 0 && chosen.sizeBytes > budgetBytes)
    };
  };

  for (const q of preferredQuants) {
    const hits = candidates.filter(f => f.path.toUpperCase().includes(q.toUpperCase()));
    if (hits.length) return { ...choose(hits), quant: q };
  }
  // Name the quant actually taken rather than the sentinel 'smallest'. That
  // sentinel made the on-device cache permanently unusable for these repos: the
  // load path only accepts a cached quant that appears in the preset's list, and
  // 'smallest' never does, so every load went back to the network for nothing.
  const fallback = choose(candidates);
  const taken = quantFromPath(fallback.path) || 'smallest';
  // A model with a range of its own is a limit and not a preference. Serving the
  // smallest file in the repo when none of the range is published would serve a
  // quantisation the table says may not be used, and nothing on the device would
  // say so — the model would simply be worse than the one that was picked. Failing
  // here names the repo, the range that was wanted and the file that was there.
  if (strict) {
    throw new Error(`${repo} publishes none of the quants ${preferredQuants.join(', ')} — the smallest file there is ${taken}, which the range excludes`);
  }
  return { ...fallback, quant: taken };
}

/** The quantization token in a GGUF filename, when it uses a name we know. */
function quantFromPath(p) {
  const m = String(p || '').toUpperCase().match(/(IQ[1-8]_[A-Z0-9_]+|Q[1-8]_[A-Z0-9_]+|BF16|F16)/);
  return m ? m[1] : null;
}

function fmtMB(bytes) {
  if (!bytes || bytes <= 0) return '? MB';
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

/* ------------------------------------------------------------------ *
 * On-device model storage (OPFS) — the "pre-cache" that makes a static
 * host such as GitHub Pages behave like the local llama.cpp server.
 * ------------------------------------------------------------------ */

const KEY_PRECACHE_INDEX = 'bite-ai-precached-gguf';

let sharedModelManager = null;
let sharedModelManagerErr = null;

async function getModelManager() {
  if (sharedModelManager) return sharedModelManager;
  if (sharedModelManagerErr) throw sharedModelManagerErr;
  try {
    const { ModelManager } = await import('@wllama/wllama');
    sharedModelManager = new ModelManager({ parallelDownloads: 1 });
    return sharedModelManager;
  } catch (err) {
    sharedModelManagerErr = new Error(
      `On-device model storage is unavailable (${err?.message || err}). Pre-caching needs OPFS, which requires a secure (HTTPS) page.`
    );
    throw sharedModelManagerErr;
  }
}

function readPrecacheIndex() {
  const raw = readCachePref(KEY_PRECACHE_INDEX, {});
  return raw && typeof raw === 'object' ? raw : {};
}

function rememberPrecachedGguf(repo, { url, quant, sizeBytes, preset }) {
  if (!repo || !url) return;
  const index = readPrecacheIndex();
  // The preset is recorded because the same repo resolves to a different file
  // under a different quantization preset; without it a cached entry cannot be
  // validated after the visitor changes their mind.
  index[repo] = { url, quant, sizeBytes: sizeBytes || 0, preset: preset || null, at: Date.now() };
  writePrecacheIndex(index);
}

function writePrecacheIndex(map) {
  writeCachePref(KEY_PRECACHE_INDEX, map);
}

/**
 * The order a model's own range is tried in, or null if it has no range.
 *
 * Its lead quant first, then the rest of what is allowed. A list of five
 * acceptable quantisations is not a request for the worst of them, so ordering
 * it lead-first means widening a range can never downgrade the model a visitor
 * actually gets — while every allowed quant stays reachable for a repository
 * that does not publish the lead. Pure on purpose: `scripts/fetch-model.mjs`
 * runs it in Node, where there is no stored preset to read.
 */
export function quantRangeOrder(cfg) {
  if (!cfg?.ggufQuants?.length) return null;
  const lead = cfg.hfGgufQuant;
  return lead && cfg.ggufQuants.includes(lead)
    ? [lead, ...cfg.ggufQuants.filter(q => q !== lead)]
    : cfg.ggufQuants.slice();
}

export function quantListFor(cfg) {
  const preset = QUANT_PRESETS.find(q => q.id === getSelectedQuantPreset()) || QUANT_PRESETS[0];
  // 1.2 TVAR 1 says the 0.6B may be fetched at 4, 5 or 6 bit and no lower, and
  // appending the preset's Q3_K_L chain behind that would quietly break the rule
  // the first time a repo turned out not to publish Q4_K_M. A model with no range
  // of its own keeps the old behaviour: its declared quant first, preset behind.
  // A model's own range wins outright, and the preset does not get to widen it.
  const own = quantRangeOrder(cfg);
  if (own) return own;
  return cfg?.hfGgufQuant && !preset.ggufQuants.includes(cfg.hfGgufQuant)
    ? [...preset.ggufQuants, cfg.hfGgufQuant]
    : preset.ggufQuants;
}

/**
 * Download a model's GGUF into on-device storage (OPFS) so later chats start
 * instantly and work offline — no server needed.
 */
export async function precacheTextModel(modelId, { onProgress, signal } = {}) {
  const cfg = TEXT_MODELS.find(m => m.id === modelId);
  if (!cfg?.hfGgufRepo) throw new Error(`${modelId} has no GGUF source to pre-cache.`);
  const diag = await detectDeviceDiagnostics().catch(() => null);
  if (diag && !diag.hasOPFS) {
    throw new Error('This browser exposes no on-device storage (OPFS), so models cannot be pre-cached.');
  }
  const preset = QUANT_PRESETS.find(q => q.id === getSelectedQuantPreset()) || QUANT_PRESETS[0];
  const budget = diag?.wasmBudgetBytes || 0;

  onProgress?.({
    state: 'resolving',
    detail: `Finding the best ${preset.label} GGUF for ${cfg.label}…`,
    loaded: 0,
    total: 0
  });
  const picked = await resolveBestHFGguf(cfg.hfGgufRepo, quantListFor(cfg), signal, budget,
    { strict: Boolean(cfg.ggufQuants?.length) });
  const url = ggufUrlFor(cfg.hfGgufRepo, picked.file);
  const mm = await getModelManager();

  onProgress?.({
    state: 'downloading',
    detail: `Pre-caching ${cfg.label} (${picked.quant} · ${fmtMB(picked.sizeBytes)})…`,
    loaded: 0,
    total: picked.sizeBytes
  });
  const model = await mm.downloadModel({ url }, {
    signal,
    progressCallback: p => onProgress?.({
      state: 'downloading',
      detail: `Pre-caching ${cfg.label}: ${p.total > 0 ? Math.round((p.loaded / p.total) * 100) : 0}%`,
      loaded: p.loaded,
      total: p.total
    })
  });

  const sizeBytes = model?.size > 0 ? model.size : picked.sizeBytes;
  rememberPrecachedGguf(cfg.hfGgufRepo, { url, quant: picked.quant, sizeBytes, preset: preset.id });
  return { modelId, url, quant: picked.quant, sizeBytes, overBudget: Boolean(picked.overBudget) };
}

export async function listPrecachedModels() {
  const index = readPrecacheIndex();
  const live = new Map();
  try {
    const mm = await getModelManager();
    for (const m of await mm.getModels({ includeInvalid: true })) {
      let valid = false;
      try { valid = m.validate() === 'valid'; } catch {}
      live.set(m.url, { valid, sizeBytes: m.size > 0 ? m.size : 0 });
    }
  } catch {}
  return Object.entries(index).map(([repo, entry]) => {
    const owners = TEXT_MODELS.filter(m => m.hfGgufRepo === repo);
    const state = live.get(entry.url);
    return {
      key: repo,
      repo,
      modelIds: owners.map(m => m.id),
      label: owners.map(m => m.label).join(' / ') || repo.split('/').pop(),
      quant: entry.quant,
      url: entry.url,
      sizeBytes: state?.sizeBytes || entry.sizeBytes || 0,
      onDisk: Boolean(state),
      usable: Boolean(state?.valid),
      cachedAt: entry.at || 0
    };
  }).sort((a, b) => (b.cachedAt || 0) - (a.cachedAt || 0));
}

/**
 * Anything smaller than this is not a model: a static host that has no such
 * file answers 200 with its own index page, and loading that as a GGUF would
 * fail in a way that looks like a corrupt download.
 */
const MIN_SERVED_GGUF_BYTES = 1_000_000;

/**
 * The label recorded for a copy this origin serves. Its quant lives in
 * `.cache/waffle-ai/models.json`, which the browser never sees, so claiming one
 * would be inventing evidence — the preset is recorded instead, which is what
 * the loader actually validates against.
 */
const LOCAL_QUANT_LABEL = 'served here';

const KEY_AUTO_PRECACHE = 'bite-ai-auto-precache';

/** How long an automatic pre-cache waits before it would consider running again. */
export const AUTO_PRECACHE_COOLDOWN_MS = 12 * 60 * 60 * 1000;

let autoPrecacheController = null;

/**
 * Cancel the background pre-cache, if one is running. Called by the inference
 * queue the moment a real prompt starts, and by anything that needs the device
 * copy slot or the network for itself.
 */
export function stopAutoPrecache(reason = 'interrupted') {
  const controller = autoPrecacheController;
  autoPrecacheController = null;
  if (controller) {
    try { controller.abort(reason); } catch { controller.abort(); }
  }
  return Boolean(controller);
}

export function isAutoPrecacheRunning() {
  return Boolean(autoPrecacheController);
}

/** What this origin serves itself, per model id. Same-origin HEADs only. */
export async function probeServedModels({ fetchImpl = fetch, signal = null } = {}) {
  const out = {};
  for (const m of TEXT_MODELS.filter(x => x.ggufFile)) {
    try {
      out[m.id] = await inspectSelfHostedCopy(m, { fetchImpl, timeoutMs: HF_DIAG_TIMEOUT_MS, signal });
    } catch {
      out[m.id] = null;
    }
  }
  return out;
}

/**
 * Decide what an idle browser should pre-cache — pure, so the rules can be
 * tested without a network or an OPFS.
 *
 * Only files this origin already serves qualify. The site shipped them, so
 * keeping a device copy costs no third-party request, trips no CORS preflight
 * and works on exactly the networks that block huggingface.co.
 */
export function planAutoPrecache({
  models,
  served = {},
  cached = {},
  now = Date.now(),
  lastRunAt = 0,
  cooldownMs = AUTO_PRECACHE_COOLDOWN_MS,
  storageOk = true,
  saveData = false,
  busy = false,
  force = false
}) {
  if (busy) return { run: false, reason: 'a chat is running', ids: [] };
  if (!storageOk) return { run: false, reason: 'this browser exposes no on-device storage', ids: [] };
  if (saveData) return { run: false, reason: 'the browser asked to save data', ids: [] };
  const eligible = models.filter(m => {
    if (!m.hfGgufRepo || !m.ggufFile) return false;
    const local = served[m.id];
    if (local?.status !== 'present' || (local.bytes || 0) <= MIN_SERVED_GGUF_BYTES) return false;
    return !cached[m.hfGgufRepo]?.present;
  });
  if (!eligible.length) {
    return { run: false, reason: 'this origin serves no model that is not already on the device', ids: [] };
  }
  if (!force && now - lastRunAt < cooldownMs) {
    return { run: false, reason: 'it already ran within the last 12 hours', ids: [] };
  }
  return { run: true, reason: '', ids: eligible.map(m => m.id) };
}

/**
 * Pre-cache one model from *this origin's* copy — never from Hugging Face.
 */
export async function precacheFromThisOrigin(modelId, { onProgress, signal, fetchImpl = fetch } = {}) {
  const cfg = TEXT_MODELS.find(m => m.id === modelId);
  if (!cfg?.ggufFile) throw new Error(`${modelId} has no GGUF file name to look for on this origin.`);
  const served = await inspectSelfHostedCopy(cfg, { fetchImpl, timeoutMs: HF_DIAG_TIMEOUT_MS, signal });
  if (!served || served.status !== 'present' || (served.bytes || 0) <= MIN_SERVED_GGUF_BYTES) {
    throw new Error(`This site is not serving ${cfg.ggufFile}${served?.http ? ` (HTTP ${served.http})` : ''}, so there is nothing here to pre-cache.`);
  }
  const diag = await detectDeviceDiagnostics().catch(() => null);
  if (diag && !diag.hasOPFS) {
    throw new Error('This browser exposes no on-device storage (OPFS), so models cannot be pre-cached.');
  }
  onProgress?.({
    state: 'downloading',
    detail: `Pre-caching ${cfg.label} from this site (${fmtMB(served.bytes)})…`,
    loaded: 0,
    total: served.bytes
  });
  const mm = await getModelManager();
  const model = await mm.downloadModel({ url: served.url }, {
    signal,
    progressCallback: pr => onProgress?.({
      state: 'downloading',
      detail: `Pre-caching ${cfg.label} from this site: ${pr.total > 0 ? Math.round((pr.loaded / pr.total) * 100) : 0}%`,
      loaded: pr.loaded,
      total: pr.total
    })
  });
  const sizeBytes = model?.size > 0 ? model.size : served.bytes;
  if (cfg.hfGgufRepo) {
    rememberPrecachedGguf(cfg.hfGgufRepo, {
      url: served.url,
      quant: LOCAL_QUANT_LABEL,
      sizeBytes,
      preset: null
    });
  }
  return { modelId, url: served.url, sizeBytes, source: 'this origin' };
}

/**
 * Pre-cache whatever this origin serves, in the background, at most once every
 * `AUTO_PRECACHE_COOLDOWN_MS`. Quiet by design: it reports through `onProgress`
 * only, and it cancels itself the moment a chat starts.
 */
export async function autoPrecacheServedModels({ onProgress, signal, fetchImpl = fetch, now = Date.now(), force = false } = {}) {
  if (autoPrecacheController) return { run: false, reason: 'a pre-cache is already running', done: [] };
  const controller = new AbortController();
  const onOuterAbort = () => { try { controller.abort('interrupted'); } catch {} };
  signal?.addEventListener?.('abort', onOuterAbort, { once: true });
  autoPrecacheController = controller;
  const done = [];
  try {
    const models = TEXT_MODELS.filter(m => m.hfGgufRepo && m.ggufFile);
    const served = await probeServedModels({ fetchImpl, signal: controller.signal });
    const cached = {};
    for (const e of await listPrecachedModels().catch(() => [])) cached[e.repo] = { present: Boolean(e.usable) };
    const conn = typeof navigator !== 'undefined' ? navigator.connection || null : null;
    const diag = await detectDeviceDiagnostics().catch(() => null);
    const plan = planAutoPrecache({
      models,
      served,
      cached,
      now,
      lastRunAt: Number(readCachePref(KEY_AUTO_PRECACHE, {})?.at) || 0,
      storageOk: diag ? Boolean(diag.hasOPFS) : true,
      saveData: Boolean(conn?.saveData) || ['slow-2g', '2g'].includes(conn?.effectiveType),
      busy: getInferenceQueueState().busy,
      force
    });
    if (controller.signal.aborted) return { run: false, reason: 'cancelled before it started', done };
    if (!plan.run) return { run: false, reason: plan.reason, done };

    writeCachePref(KEY_AUTO_PRECACHE, { at: now, ids: plan.ids });
    for (const id of plan.ids) {
      if (controller.signal.aborted) break;
      if (getInferenceQueueState().busy) { stopAutoPrecache('a chat started'); break; }
      try {
        const result = await precacheFromThisOrigin(id, { signal: controller.signal, onProgress });
        done.push({ id, sizeBytes: result.sizeBytes });
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) break;
        onProgress?.({ state: 'error', id, detail: `${id}: ${err?.message || err}`, loaded: 0, total: 0 });
      }
    }
    return { run: true, reason: '', done };
  } finally {
    if (autoPrecacheController === controller) autoPrecacheController = null;
    signal?.removeEventListener?.('abort', onOuterAbort);
  }
}

export async function removePrecachedModel(key) {
  const index = readPrecacheIndex();
  const entry = index[key];
  delete index[key];
  writePrecacheIndex(index);
  if (!entry?.url) return;
  try {
    const mm = await getModelManager();
    for (const m of await mm.getModels({ includeInvalid: true })) {
      if (m.url === entry.url) await m.remove();
    }
  } catch {}
}

export async function clearPrecachedModels() {
  writePrecacheIndex({});
  try {
    const mm = await getModelManager();
    await mm.clear();
  } catch {}
  await disposeWllama();
}

export async function estimateModelStorage() {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est) return null;
    return {
      quotaBytes: est.quota || 0,
      usageBytes: est.usage || 0,
      persistent: Boolean((await navigator.storage?.persisted?.()) || false)
    };
  } catch {
    return null;
  }
}

/** Ask the browser to keep pre-cached models instead of evicting them. */
export async function requestPersistentStorage() {
  try {
    return Boolean(await navigator.storage?.persist?.());
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * WLlama runtime
 * ------------------------------------------------------------------ */

let wllamaNativeLog = [];
let wllamaGpuPoisoned = false;
let compatAssetsPromise = null;

function pushNativeLog(level, args) {
  let text;
  try {
    text = args
      .map(a => (a instanceof Error ? a.message : typeof a === 'object' ? JSON.stringify(a) : String(a)))
      .join(' ');
  } catch {
    text = String(args?.[0] ?? '');
  }
  text = text.replace(/\s+/g, ' ').trim();
  if (!text) return;
  wllamaNativeLog.push(text);
  if (wllamaNativeLog.length > 22) wllamaNativeLog.shift();
  if (level === 'error') console.warn('[WaffleAI · llama.cpp]', text);
}

const wllamaLogger = {
  debug: () => {},
  log: (...a) => pushNativeLog('log', a),
  warn: (...a) => pushNativeLog('warn', a),
  error: (...a) => pushNativeLog('error', a)
};

function wllamaFailure(stage, err) {
  const tail = wllamaNativeLog.slice(-3).join(' | ').slice(0, 400);
  const base = err?.message || String(err);
  const e = new Error(tail ? `${stage}: ${base} — llama.cpp: ${tail}` : `${stage}: ${base}`);
  if (err?.name) e.name = err.name;
  return e;
}

function looksLikeGpuAbort(err) {
  const text = `${err?.message || ''} ${wllamaNativeLog.slice(-6).join(' ')}`.toLowerCase();
  return /shaderf16|webgpu|wgpu|ggml_assert|abort/.test(text);
}

/**
 * Whether a load failure reads as the working set not fitting.
 *
 * This is the classifier an always-on batch needs, and it is deliberately broad: a heap
 * that is too small is reported in whatever words llama.cpp, the WASM runtime or the
 * browser happened to use, and none of them are guaranteed. A false positive costs one
 * more load attempt at a smaller batch, which is a slower turn. A false negative costs
 * the turn, which is why this errs towards retrying.
 *
 * Checked after `looksLikeGpuAbort`, because a GPU backend that died mid-load says
 * "abort" and wants the CPU build rather than a smaller batch.
 */
function looksLikeHeapPressure(err) {
  const text = `${err?.message || ''} ${wllamaNativeLog.slice(-6).join(' ')}`.toLowerCase();
  return /out of memory|oom|cannot allocate|failed to alloc|alloc[^.]{0,20}fail|bad_alloc|heap|mmap|not enough/.test(text);
}

// The compat build is only needed without JSPI/memory64, but when it *is*
// needed the assets must really be there — some static hosts drop them.
function compatAssetsAvailable() {
  if (!compatAssetsPromise) {
    compatAssetsPromise = (async () => {
      const url = resolveAssetUrl('wllama-compat/wllama.js');
      try {
        const res = await fetch(url, { method: 'HEAD' });
        return Boolean(res?.ok);
      } catch {
        return false;
      }
    })();
  }
  return compatAssetsPromise;
}

/**
 * The window webgllm gets, and why it is not the model's own.
 *
 * The models on webgllm's list carry a 32K window, and this asks for a sixteenth of
 * that. A KV cache is allocated rather than paged on a phone, and the devices this rung
 * exists for are the ones with no WebGPU — which in practice means a GPU that is also
 * drawing the rest of the page. webgllm's own measured peak on a flagship was 1403 MiB
 * of retained textures for a 1.7B model at its default budget, so the window is the
 * knob that keeps a second engine from evicting the first. 1024, which is what the WLlama
 * CPU path uses, would be too small to hold a system prompt and a conversation.
 */
export const WEBGLLM_CTX = 4096;

/**
 * One turn on webgllm, shaped like the WLlama turn below it.
 *
 * Same contract, so the caller in `waffle-ai.js` does not have to know which engine
 * answered: a full reply as a string, tokens through `onToken` as they arrive, progress
 * through `onStatus`, an `AbortError` when the signal fires, and a throw rather than an
 * empty string when nothing came back.
 *
 * The prompt is fitted by the same fitter the other two local paths use and with the same
 * arithmetic — the window, minus the reply that was asked for, minus the margin. That is
 * the part worth being careful about, because a second engine with its own idea of how
 * much history to send is a second engine that answers a different question than the one
 * the visitor can see on screen.
 *
 * Reasoning is counted and not shown, for the reason the browser path already has: a
 * thinking model puts its working in `reasoning_content` and its answer in `content`, and
 * a reader that counts both reports a reply length nobody can read. One of the models on
 * webgllm's list is a Thinking build, so this is not a hypothetical.
 */
export async function streamWebgllmTurn({
  hfRepo,
  messages,
  systemPrompt,
  maxTokens,
  temperature,
  signal,
  onStatus,
  onToken,
  onReasoning
}) {
  if (!webgllmCanRun({ hfGgufRepo: hfRepo })) {
    throw new Error(`webgllm has no shaders for ${hfRepo || 'a model with no repository id'}.`);
  }
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const budgetRequested = defaultReplyTokens(maxTokens);
  const webgllmCtx = contextWindowFor(WEBGLLM_CTX, { deviceMemoryGB: deviceMemoryGB() });
  const fitted = fitChatToTokenBudget({
    systemPrompt,
    messages,
    promptBudget: Math.max(64, webgllmCtx - budgetRequested - CTX_MARGIN_TOKENS)
  });

  const chat = [];
  if (fitted.systemPrompt) chat.push({ role: 'system', content: fitted.systemPrompt });
  for (const m of fitted.messages) {
    // Role-checked rather than passed through: a message with no role or with content
    // that is not a string is one the engine would reject mid-stream, after the weights
    // were already downloaded, which is the most expensive possible moment to find out.
    if (!m?.role || typeof m.content !== 'string') continue;
    chat.push({ role: m.role, content: m.content });
  }
  if (!chat.length) throw new Error('webgllm was handed a prompt with nothing in it.');

  onStatus?.({ state: 'loading', detail: `webgllm · ${hfRepo} · WebGL 2` });
  const stream = await streamWebgllmChat({
    model: { hfGgufRepo: hfRepo },
    messages: chat,
    maxTokens: budgetRequested,
    temperature,
    signal,
    contextLength: webgllmCtx,
    // Download progress is the long part of a first run and the part a visitor has no
    // other way to see: without this the screen says "loading" for as long as a 200 MB
    // file takes to arrive, which on a phone is long enough to look like a hang.
    onProgress: p => {
      if (!p || typeof p !== 'object') return;
      const loaded = Number(p.loaded ?? p.bytesLoaded ?? 0);
      const total = Number(p.total ?? p.bytesTotal ?? 0);
      if (!total || !Number.isFinite(loaded)) return;
      const pct = Math.min(100, Math.round((loaded / total) * 100));
      onStatus?.({ state: 'loading', detail: `webgllm · downloading ${pct}%` });
    }
  });

  let acc = '';
  let reasoningChars = 0;
  // Both spellings, because which one arrives depends on the model and its template: a
  // `reasoning_content` field of its own, or the tags still inside `content`. Counting
  // stays — it is what tells "answered with nothing" from "thought and the thinking went
  // nowhere" — and showing is new.
  let fieldThought = '';
  let tagThought = '';
  // No name check here at all: whatever the rungs produce is read. A repository with a
  // name this kitchen has never heard of is still allowed to show its working.
  for await (const chunk of stream) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const delta = chunk?.choices?.[0]?.delta;
    if (!delta) continue;
    if (delta.reasoning_content) {
      fieldThought += String(delta.reasoning_content);
      reasoningChars = fieldThought.length;
      onReasoning?.(reasoningText(fieldThought, tagThought), { open: true });
    }
    const piece = delta.content ? String(delta.content) : '';
    if (!piece) continue;
    acc += piece;
    const parts = splitReasoning(acc);
    if (parts.thought && parts.thought !== tagThought) {
      tagThought = parts.thought;
      reasoningChars = Math.max(reasoningChars, fieldThought.length + tagThought.length);
      onReasoning?.(reasoningText(fieldThought, tagThought), { open: parts.open });
    }
    onToken?.(piece, parts.said);
  }

  // An empty reply is a failure and not an answer. The difference matters at the caller:
  // a rung that "succeeded" with nothing in it stops the ladder, so a model that produced
  // no tokens would end the turn with a blank bubble instead of falling through to WLlama.
  if (!acc.trim()) {
    throw new Error(reasoningChars
      ? `webgllm produced ${reasoningChars} characters of reasoning and no answer.`
      : 'webgllm answered with nothing at all.');
  }
  return acc;
}

export async function streamWllamaChat({
  ggufFile = null,
  ggufUrl = null,
  hfRepo = null,
  hfQuant = null,
  ggufQuants = null,
  mmprojFile = null,
  imageUrls = [],
  messages,
  systemPrompt,
  maxTokens = 380,
  temperature = 0.7,
  useWebGPU = false,
  signal,
  onStatus,
  onToken,
  onReasoning
}) {
  const { Wllama } = await import('@wllama/wllama');
  const diag = await detectDeviceDiagnostics().catch(() => null);
  const preset = QUANT_PRESETS.find(q => q.id === getSelectedQuantPreset()) || QUANT_PRESETS[0];
  const quantList = ggufQuants?.length ? ggufQuants.slice()
    : hfQuant && !preset.ggufQuants.includes(hfQuant)
    ? [...preset.ggufQuants, hfQuant]
    : preset.ggufQuants;

  const wasmUrl = resolveAssetUrl('wllama/wllama.wasm');
  const compatJsUrl = resolveAssetUrl('wllama-compat/wllama.js');
  const compatWasmUrl = resolveAssetUrl('wllama-compat/wllama.wasm');
  // Only meaningful when the caller named a real file; a guessed name would
  // silently load a different model than the one the user picked.
  const localGgufUrl = ggufFile ? resolveAssetUrl(`api/waffle-ai/gguf/${ggufFile}`) : null;
  // A URL somebody pasted, checked again here rather than trusted from the box it
  // was typed into. This function is exported, so the preference parser is not the
  // only way in, and the two things worth refusing are cheap to refuse: a link that
  // is not https cannot be fetched from an https page at all, and one that is not a
  // model file loads something that is not a model.
  const pastedUrl = (() => {
    if (!ggufUrl) return null;
    let parsed;
    try { parsed = new URL(String(ggufUrl)); } catch { return null; }
    if (parsed.protocol !== 'https:') return null;
    if (!/\.gguf(\?|#|$)/i.test(parsed.pathname + parsed.search + parsed.hash)) return null;
    return parsed.toString();
  })();
  if (ggufUrl && !pastedUrl && !hfRepo && !ggufFile) {
    throw new Error('That link is not an https address of a .gguf file, so there is nothing here to load.');
  }
  const budget = diag?.wasmBudgetBytes || 0;

  // Fit the prompt once against the *smallest* window we might end up loading
  // with, so the result is valid on either the CPU or the GPU path. Reserving
  // max_tokens inside n_ctx is what used to leave ~208 tokens for everything
  // the visitor actually typed.
  // The visitor's reply budget replaces what the caller asked for, and the prompt
  // is fitted against the same number, so a larger budget takes room from the
  // history rather than from the window.
  const budgetRequested = defaultReplyTokens(maxTokens);
  // Budgeted against the CPU window even on a GPU load, as before: the same number is what
  // the reply clamp below is measured against, and a fit sized for 2048 would not survive a
  // fallback to CPU mid-turn.
  const fitWindow = contextWindowFor(WLAMA_CTX_CPU, { deviceMemoryGB: diag?.deviceMemoryGB });
  const fitted = fitChatToTokenBudget({
    systemPrompt,
    messages,
    promptBudget: Math.max(64, fitWindow - budgetRequested - CTX_MARGIN_TOKENS)
  });
  // If the trimmed prompt plus the requested reply still will not fit, shrink
  // the reply rather than overflowing: a short answer beats no answer.
  // Both halves of the prompt count: ignoring systemTokens let a long system
  // prompt push prompt+reply past n_ctx even after the messages were trimmed.
  const usedPromptTokens = fitted.systemTokens + fitted.promptTokens;
  // The context clamp still wins over any budget: a reply allowance bigger than
  // the window is not something a setting can make true.
  const effectiveMaxTokens = Math.max(48, Math.min(budgetRequested, fitWindow - usedPromptTokens - CTX_MARGIN_TOKENS));

  // GPU offload aborts the whole WASM module when the adapter has no
  // shader-f16 feature (ngxson/wllama#241), so only ask for it when safe.
  let useGpu = Boolean(useWebGPU && diag?.wllamaGpuSafe && !wllamaGpuPoisoned);
  // The cache and the turn ledger are both keyed on this, so a pasted URL needs a
  // key of its own: without one it would come out `null`, and every pasted model
  // would share a ledger with every other one.
  const targetKey = hfRepo ? `${hfRepo}:${preset.id}` : (pastedUrl || ggufFile);

  // Vision on this path is a projector file, not a different model class: WLlama
  // loads the language model and an mmproj side by side, and the chat call then
  // takes image bytes next to the text.
  //
  // These live in *this* function's scope rather than in `loadOnce` below, and the
  // reason is a crash rather than a style preference. `mmprojUrl` is needed twice:
  // once to build the load parameters, and again after the model is up, to decide
  // whether to read the attached photos as bytes. Declared inside `loadOnce`, that
  // second use was a free variable — `ReferenceError: mmprojUrl is not defined` —
  // thrown on every WLlama turn that got as far as generating, photo or no photo,
  // because the check runs either way. It shipped in 1.3.1 and lasted a whole
  // release for one reason: nothing ran it in a browser. A desktop Chromium found
  // it on the first attempt, and it took out all four runtimes in the chain,
  // including the text-only safety net that has no projector anywhere near it.
  const wantsVision = Array.isArray(imageUrls) && imageUrls.length > 0;
  // Never guess a projector name, and never fetch one for a text turn: it is
  // 1057 MiB of weights a chat with no photo in it would pay for twice, once in
  // download and again in heap.
  const mmprojUrl = wantsVision && mmprojFile && hfRepo ? ggufUrlFor(hfRepo, mmprojFile) : null;
  if (wantsVision && !mmprojUrl) {
    // Refuse rather than run blind: answering a question about a photo with a
    // model that was never given the photo produces fluent nonsense, and the
    // caller has a real vision path left to fall through to. Refusing here also
    // refuses *before* anything is downloaded, which declaring it inside the
    // loader did not — a photo sent to a blind model used to cost a full fetch
    // first.
    throw new Error(`This model cannot see: no projector configured${mmprojFile ? '' : ' for it'}${hfRepo ? '' : ' and no source repo'}.`);
  }

  const createFreshWllama = async () => {
    await disposeBrowserModels();
    await disposeWllama();
    wllamaNativeLog = [];
    const inst = new Wllama({ default: wasmUrl }, {
      suppressNativeLog: false,
      parallelDownloads: 1,
      allowOffline: true,
      logger: wllamaLogger
    });
    if (await compatAssetsAvailable()) {
      inst.setCompat({ worker: compatJsUrl, wasm: compatWasmUrl }, 'firefox_safari');
    } else {
      inst.setCompat('default', 'firefox_safari');
    }
    wllamaInstance = inst;
    // A fresh instance means a fresh context, so the turn ledger starts again.
    // Counting turns across instances would compare numbers that share no KV
    // cache and prove nothing.
    resetAiTurnLedger(targetKey);
    logAiDeviceFacts(diag);
    return inst;
  };

  const activeLabel = () => `${targetKey.split(':')[0].split('/').pop()} (${preset.label})`;

  const loadOnce = async (inst, gpu) => {
    const threads = diag?.canThread
      ? Math.max(1, Math.min(4, Math.floor((diag.cores || 2) / 2)))
      : 1;
    // The window is a visitor's setting now, and llama.cpp requires the prompt batch to fit
    // inside it — a 512-token window asked for on a phone would otherwise be handed a 1024
    // batch and die at load with the weights already downloaded. So the batch follows the
    // window down rather than the window being raised to meet the batch: shrinking a batch
    // costs prompt throughput, and a failed load costs everything.
    // `wantsVision` and `mmprojUrl` are this function's caller's bindings, not
    // its own — see where they are declared, one scope up, for why that matters.
    const loadCtx = contextWindowFor(gpu ? WLAMA_CTX_GPU : WLAMA_CTX_CPU, { deviceMemoryGB: diag?.deviceMemoryGB });
    const loadParams = {
      ...(mmprojUrl ? { mmprojUrl } : {}),
      // A smaller context keeps the KV cache affordable when everything has
      // to live in one single-threaded WASM heap.
      n_ctx: loadCtx,
      n_batch: Math.min(wllamaBatch(gpu, batchBoost), loadCtx),
      n_threads: threads,
      n_gpu_layers: gpu ? 99 : 0,
      log_level: 3,
      // Wllama 4 spreads a model whose CPU part exceeds one wasm instance
      // (4 GB) across RPC workers, and those need multi-threading, which needs
      // COOP/COEP -- which a static host does not send. Nothing on this menu is
      // that big today, so this is a guard rather than a fix: it turns "a
      // worker that can never start" into a refusal that names the size.
      ...(diag?.canThread ? {} : { rpc_workers: 0 }),
      useCache: true,
      progressCallback({ loaded, total }) {
        markInferenceBeat();
        if (total > 0) {
          onStatus?.({
            state: 'downloading',
            detail: `Loading ${activeLabel()} (${Math.round((loaded / total) * 100)}%)…`
          });
        }
      }
    };

    let quantLabel = quantList[0] || 'GGUF';

    // 1) Already pre-cached on this device → start with zero network at all.
    const cachedEntry = hfRepo ? readPrecacheIndex()[hfRepo] : null;
    // Valid only for the preset it was fetched with. Entries written before the
    // preset was recorded fall back to the quant-name check, and an unrecognised
    // quant ('smallest') is still accepted — re-resolving it would mean another
    // trip to the network to arrive at the same file.
    // A copy of what this origin serves is one fixed file, not a promise about
    // a quant, so it stays usable whatever preset is selected — and its label
    // says 'served here' rather than naming a quant nobody verified.
    const cacheUsable = cachedEntry?.quant === LOCAL_QUANT_LABEL
      ? true
      : cachedEntry?.preset
        ? cachedEntry.preset === preset.id
        : (quantList.includes(cachedEntry?.quant) || cachedEntry?.quant === 'smallest');
    if (cachedEntry?.url && cacheUsable) {
      try {
        const mm = await getModelManager();
        const hit = (await mm.getModels()).find(m => m.url === cachedEntry.url);
        if (hit) {
          quantLabel = cachedEntry.quant || quantLabel;
          onStatus?.({
            state: 'loading',
            detail: `Starting ${quantLabel} from on-device cache (${gpu ? 'WebGPU' : 'CPU WASM'})…`
          });
          await inst.loadModel(hit, loadParams);
          return { source: 'cache', quant: quantLabel };
        }
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        pushNativeLog('warn', [`cache lookup failed: ${err?.message || err}`]);
      }
    }

    // 2) A GGUF this origin serves itself. Same origin means no CORS
    //    preflight, no redirect to an LFS CDN and no third-party host for a
    //    firewall or a privacy extension to block — which is the failure this
    //    app keeps meeting in the wild. It is copied into on-device storage on
    //    the way, so the next start needs no network at all.
    if (localGgufUrl) {
      let served = null;
      try { served = await inspectSelfHostedCopy({ ggufFile }, { timeoutMs: HF_DIAG_TIMEOUT_MS, signal }); } catch {}
      if (served?.status === 'present' && (served.bytes || 0) > MIN_SERVED_GGUF_BYTES) {
        const sizeNote = served.bytes ? ` (${fmtMB(served.bytes)})` : '';
        quantLabel = LOCAL_QUANT_LABEL;
        onStatus?.({
          state: 'loading',
          detail: `Loading ${ggufFile} from this site${sizeNote} via WLlama (${gpu ? 'WebGPU' : 'CPU WASM'})…`
        });
        try {
          const mm = await getModelManager();
          const model = await mm.downloadModel({ url: localGgufUrl }, {
            signal,
            progressCallback: pr => {
              if (pr.total > 0) {
                onStatus?.({
                  state: 'loading',
                  detail: `Keeping this site's copy of ${ggufFile} on your device (${Math.round((pr.loaded / pr.total) * 100)}%)…`
                });
              }
            }
          });
          await inst.loadModel(model, loadParams);
          if (hfRepo) {
            rememberPrecachedGguf(hfRepo, {
              url: localGgufUrl,
              quant: quantLabel,
              sizeBytes: model?.size > 0 ? model.size : served.bytes,
              preset: null
            });
          }
          return { source: 'local', quant: quantLabel, sizeBytes: served.bytes };
        } catch (err) {
          if (err?.name === 'AbortError' || signal?.aborted) throw err;
          // No on-device storage, or the copy failed. Streaming the same-origin
          // file still beats a third-party download, so do that instead.
          pushNativeLog('warn', [`could not keep ${ggufFile} on device: ${err?.message || err}`]);
          await inst.loadModelFromUrl(localGgufUrl, loadParams);
          return { source: 'local', quant: quantLabel, sizeBytes: served.bytes };
        }
      }
    }

    // 3) A URL somebody pasted. Loaded as-is, with no repo tree to read and no
    //    quant to choose: the visitor named a file, so this asks for that file and
    //    nothing else. WLlama's own cache (`useCache` above, which in 4.x is OPFS)
    //    keeps it on the device, so the second start needs no network — the same
    //    thing the branch above does by hand for a file this origin serves.
    if (pastedUrl) {
      const fileName = pastedUrl.split('/').filter(Boolean).pop() || 'your model';
      onStatus?.({
        state: 'loading',
        detail: `Loading ${fileName} from the link you pasted via WLlama (${gpu ? 'WebGPU' : 'CPU WASM'})…`
      });
      await inst.loadModelFromUrl(pastedUrl, loadParams);
      return { source: 'pasted', quant: 'as linked', sizeBytes: null };
    }

    // 4) HuggingFace → downloaded straight into on-device storage.
    if (hfRepo) {
      const picked = await resolveBestHFGguf(hfRepo, quantList, signal, budget,
        { strict: Boolean(ggufQuants?.length) });
      quantLabel = picked.quant;
      if (picked.overBudget) {
        onStatus?.({
          state: 'loading',
          detail: `${quantLabel} is ${fmtMB(picked.sizeBytes)} — larger than this device's ~${fmtMB(budget)} budget, loading anyway…`
        });
      } else {
        onStatus?.({
          state: 'loading',
          detail: `Loading ${quantLabel} · ${fmtMB(picked.sizeBytes)} via WLlama (${gpu ? 'WebGPU' : 'CPU WASM'})…`
        });
      }
      const url = ggufUrlFor(hfRepo, picked.file);
      await inst.loadModelFromUrl(url, loadParams);
      // Remember it so the next start is fully offline.
      rememberPrecachedGguf(hfRepo, { url, quant: picked.quant, sizeBytes: picked.sizeBytes, preset: preset.id });
      return { source: 'hf', quant: quantLabel, sizeBytes: picked.sizeBytes };
    }

    // 5) Nothing on this device, nothing served by this origin, no link pasted, and no
    //    HuggingFace repo configured to fall back on.
    //
    // It names every source it tried rather than the two it started with, because this
    // is the message somebody reads when a model will not load, and a list that leaves
    // out the one thing they did supply sends them looking in the wrong place.
    throw new Error(ggufFile
      ? `Local GGUF (${ggufFile}) is not served by this host, no link was pasted, and no HuggingFace GGUF repo is configured.`
      : 'This model has no HuggingFace GGUF repo configured, this host serves no local GGUF for it, and no link to one was pasted.');
  };

  const wasDirty = wllamaDirty === true;
  const tLoad = telNow();
  let loadedHere = false;
  let reusedExisting = false;
  if (wllamaInstance && !wllamaDirty && wllamaLoadedFile === `${targetKey}:${useGpu}` && wllamaInstance.isModelLoaded?.()) {
    loadedHere = true;
    reusedExisting = true;
  } else if (wllamaInstance && wllamaDirty) {
    // The last request on it never finished, so its slot may still be held.
    // Starting from it is how a second prompt ends up waiting forever.
    await disposeWllama();
  }

  let lastErr = null;
  // `loadOnce` has always returned `{ source, quant, sizeBytes }` and the caller
  // has always thrown it away, so the turn log reported the *preset* the visitor
  // picked as though it were the quant that ran. Those disagree whenever the
  // repository lacks the first choice — which is the whole reason
  // `resolveBestHFGguf` walks a list — and a log that cannot say which file
  // actually loaded cannot explain a load that failed.
  let loadOutcome = null;
  // Three attempts, and each one gives something up rather than repeating the last:
  // first the GPU backend, then the bigger prompt batch. The batch is the one number
  // this kitchen raises above what the loader ships with and, since the switch went
  // away, raises for everybody — which is only fair if a device that cannot hold it is
  // retried instead of failed. `batchBoost` is read by `loadOnce` through `wllamaBatch`,
  // so turning it down here is what the next attempt really loads with, and there is no
  // stored preference anywhere that could put it back up.
  let batchBoost = true;
  for (let attempt = 0; attempt < 3 && !loadedHere; attempt++) {
    const inst = await createFreshWllama();
    try {
      loadOutcome = await loadOnce(inst, useGpu);
      wllamaLoadedFile = `${targetKey}:${useGpu}${batchBoost ? '' : ':shipped-batch'}`;
      loadedHere = true;
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      lastErr = wllamaFailure(`WLlama ${useGpu ? 'WebGPU' : 'CPU'} load`, err);
      await disposeWllama();
      if (useGpu && looksLikeGpuAbort(err)) {
        // The GPU backend killed the module — never try it again this session
        // and give the CPU build one clean shot with the already-cached file.
        wllamaGpuPoisoned = true;
        useGpu = false;
        onStatus?.({ state: 'loading', detail: 'WebGPU offload crashed — retrying on CPU WASM…' });
        continue;
      }
      if (batchBoost && looksLikeHeapPressure(err)) {
        batchBoost = false;
        // Said out loud: a slower first token on this turn is a thing somebody will
        // notice, and a notice is cheaper than a mystery.
        onStatus?.({ state: 'loading', detail: 'The bigger prompt batch did not fit — loading with the one the loader ships with…' });
        continue;
      }
      throw lastErr;
    }
  }
  if (!loadedHere) throw lastErr || new Error('WLlama could not load the model.');
  // ~0 ms here means the model was already resident and the slot was reused;
  // a real number means it was loaded on this turn. Both are worth knowing,
  // because a reused slot is the one that can still be holding last turn's state.
  const loadMs = elapsedMs(tLoad);

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  onStatus?.({
    state: 'generating',
    detail: `WLlama (${useGpu ? 'WebGPU' : 'CPU WASM'})`
  });

  // Images travel as bytes on this path. The URLs are data: or blob: URLs from
  // the picker, so reading one is a local decode rather than a download — but it
  // can still fail, and a turn that silently loses the photo would answer as
  // though it had seen it.
  let imageBytes = [];
  if (mmprojUrl) {
    imageBytes = await Promise.all(imageUrls.map(async (u, i) => {
      try {
        const r = await fetch(u);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.arrayBuffer();
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        throw new Error(`Could not read attached image ${i + 1}: ${err?.message || err}`);
      }
    }));
    onStatus?.({ state: 'loading', detail: `Reading ${imageBytes.length} attached image${imageBytes.length === 1 ? '' : 's'} for the projector…` });
  }

  const chat = [];
  if (fitted.systemPrompt) chat.push({ role: 'system', content: fitted.systemPrompt });
  // Already role-checked and token-fitted above.
  const fittedMsgs = fitted.messages;
  for (let i = 0; i < fittedMsgs.length; i++) {
    const m = fittedMsgs[i];
    // The photos belong to the turn being answered, which is the last user
    // message — attaching them to an older one would ask the model about an
    // image the visitor has already moved on from.
    if (imageBytes.length && i === fittedMsgs.length - 1 && m.role === 'user') {
      chat.push({
        role: 'user',
        content: [
          ...imageBytes.map(data => ({ type: 'image', data })),
          { type: 'text', text: m.content }
        ]
      });
    } else {
      chat.push({ role: m.role, content: m.content });
    }
  }

  let acc = '';
  let chunks = 0;
  let firstTokenAt = null;
  let firstChunkAt = null;
  let reasoningChars = 0;
  let fieldThought = '';
  let tagThought = '';
  const tGen = telNow();
  const nCtx = useGpu ? WLAMA_CTX_GPU : WLAMA_CTX_CPU;

  /**
   * One builder for the turn's facts, so the success line and every failure
   * line report the same numbers measured the same way. Nothing here is
   * invented: token counts come from the fitter that fitted this prompt, the
   * window is the `n_ctx` actually passed to the loader, the timings are
   * `performance.now()` deltas around the calls that ran, and `chunks` is
   * counted off the stream. `replyTokensSeen` is our own conservative
   * estimator applied to the text that actually arrived — an estimate, and
   * named as one, but consistent with the number the prompt was fitted by.
   */
  const turnFacts = (outcome, err = null) => ({
    model: targetKey.split(':')[0].split('/').pop(),
    // Both halves of the quant question, instead of one label that stood for
    // two different facts. `quantAsked` is the preset the visitor selected;
    // `quantServed` is the file that actually loaded. They differ whenever the
    // first choice was missing or over budget.
    quantAsked: preset.id,
    quantServed: loadOutcome?.quant || preset.id,
    // Where the bytes came from: on-device cache, this origin, or Hugging Face.
    // "It would not load" is three different problems depending on this value,
    // and until now the log could not tell them apart.
    loadSource: loadOutcome?.source || (reusedExisting ? 'reused-slot' : 'unknown'),
    loadedSizeBytes: loadOutcome?.sizeBytes ?? null,
    useGpu,
    nCtx,
    // What sampling was actually in force, so a reply can be compared against
    // the settings that produced it rather than against an assumption.
    sampling: describeSampling(temperature),
    promptTokens: fitted.promptTokens,
    systemTokens: fitted.systemTokens,
    maxTokensRequested: budgetRequested,
    callerMaxTokens: maxTokens,
    effectiveMaxTokens,
    historyKept: fitted.messages.length,
    historyDropped: fitted.dropped,
    slotReused: reusedExisting,
    instanceWasDirty: wasDirty,
    loadMs,
    msToFirstToken: firstTokenAt === null ? null : Math.round((firstTokenAt - tGen) * 10) / 10,
    // Time from the first token to now: generation alone, without the prompt
    // pass. That is the number a tokens/sec figure should be divided by.
    genMs: firstTokenAt === null ? null : elapsedMs(firstTokenAt),
    totalMs: elapsedMs(tGen),
    chunks,
    // Two firsts, not one. `msToFirstChunk` is the first thing the stream
    // produced at all — on a reasoning model that is thinking, and it arrives
    // long before any visible text. `msToFirstToken` stays what it always was:
    // the first character of the reply. Reporting only the second made a model
    // that thought for 30 seconds look identical to one that hung for 30
    // seconds, and `tokensPerSec` divided by the wrong start.
    msToFirstChunk: firstChunkAt === null ? null : Math.round((firstChunkAt - tGen) * 10) / 10,
    reasoningChars,
    replyChars: acc.length,
    replyTokensSeen: estimateTokens(acc),
    outcome,
    ...(err ? { error: err?.name || 'Error', message: String(err?.message || err).slice(0, 300) } : {})
  });

  // Logged *before* the request, not after. A turn that hangs leaves no
  // completion line at all, and the hanging turn is the only one worth
  // reading — so the trail has to exist before the thing that might not
  // return. `windowHeadroomTokens` compares what this prompt costs against
  // what every previous turn on this same loaded model has already put
  // through the window: if it goes negative and the next line never arrives,
  // the context filled up and was never released.
  const ledger = aiTurnLedger();
  telLog('ai', `chat turn ${ledger.turnNo + 1} requesting`, {
    model: targetKey.split(':')[0].split('/').pop(),
    runtime: useGpu ? 'WebGPU' : 'CPU WASM',
    sampling: describeSampling(temperature),
    fallbackOrder: describeFallbackOrder(diag),
    nCtx,
    promptTokens: fitted.promptTokens,
    replyTokensAllowed: effectiveMaxTokens,
    slotReused: reusedExisting,
    loadMs,
    turnsSoFarOnThisInstance: ledger.turnNo,
    cumulativePromptTokens: ledger.cumulativePromptTokens,
    windowHeadroomTokens: nCtx - ledger.cumulativePromptTokens - fitted.promptTokens
  });

  let stream;
  try {
    stream = await wllamaInstance.createChatCompletion({
      messages: chat,
      max_tokens: effectiveMaxTokens,
      // Temperature used to be the only sampling number sent. WLlama serialises
      // the whole options object into `data_json` for llama.cpp's completion
      // API, so the rest of the row is reachable from here — and anything the
      // visitor never touched is omitted by the builder, so an untouched control
      // sends nothing and changes nothing.
      ...samplingForWllama(temperature),
      stream: true,
      // Wllama only releases the request slot when *its* loop ends: `getResponse`
      // polls until the model is done and calls `cancelRequest` in its finally
      // when it was not. Handing it our signal is what makes Stop actually stop,
      // instead of leaving the worker generating into a queue nobody reads —
      // which is what the next prompt then waits behind.
      abortSignal: signal
    });
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    throw wllamaFailure('WLlama chat start', err);
  }

  try {
    for await (const chunk of stream) {
      markInferenceToken();
      chunks++;
      if (firstChunkAt === null) firstChunkAt = telNow();
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const delta = chunk?.choices?.[0]?.delta;
      // A reasoning model puts its thinking in `reasoning_content` and its answer
      // in `content`, and this reader used to count the first and take only the
      // second. That is how Qwen3 0.6B came back on a real device with 34 chunks
      // and 0 reply characters, and with 97 chunks and 28: nothing failed to load,
      // the reply was in a field nobody counted. It is counted still, so
      // "answered with nothing" and "thought for half a minute" stay two different
      // log lines — and it is now handed to the caller as well, because a kitchen
      // that shows the thinking has somewhere to put it.
      const thought = delta?.reasoning_content || '';
      if (thought) {
        fieldThought += thought;
        reasoningChars = fieldThought.length;
        onReasoning?.(reasoningText(fieldThought, tagThought), { open: true });
      }
      const piece = delta?.content || '';
      if (piece) {
        if (firstTokenAt === null) firstTokenAt = telNow();
        acc += piece;
        // And the other spelling, for a GGUF whose chat template leaves the tags
        // in the text instead of moving them into a field.
        const parts = splitReasoning(acc);
        if (parts.thought && parts.thought !== tagThought) {
          tagThought = parts.thought;
          reasoningChars = Math.max(reasoningChars, fieldThought.length + tagThought.length);
          onReasoning?.(reasoningText(fieldThought, tagThought), { open: parts.open });
        }
        const cleaned = stripModelScaffolding(parts.said, { streaming: true });
        onToken?.(piece, cleaned);
      }
    }
  } catch (err) {
    // Walking away from a stream leaves Wllama's slot occupied, so this
    // instance is not reusable — the next prompt gets a fresh one.
    wllamaDirty = true;
    logAiTurn(turnFacts(signal?.aborted || err?.name === 'AbortError' ? 'aborted' : (acc ? 'interrupted' : 'failed'), err));
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    if (!acc) throw wllamaFailure('WLlama generation', err);
    // Keep whatever already streamed instead of throwing the answer away.
    pushNativeLog('warn', [`generation interrupted: ${err?.message || err}`]);
  }
  wllamaDirty = false;
  logAiTurn(turnFacts('ok'));
  return stripModelScaffolding(acc, { dropUnclosedThink: true }).trim();
}

