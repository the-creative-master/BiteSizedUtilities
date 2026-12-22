/**
 * WaffleScript — the language a built utility is written in.
 *
 * The shape of it is one idea, and everything else follows from that idea:
 *
 *   One line at a time per Element, but ALL Elements at once.
 *
 * A utility is a Stage (the background, which holds the globals) and some Elements
 * on it (a Box, a Button, a Result). Each Element runs its own lines top to bottom,
 * and every Element is running at the same time as every other one. Nothing waits
 * for anything else implicitly. If one Element has to wait for another, it waits on
 * a flag — which is what `IsQuiz` and `IsCorrect` are for, and why `WaitUntil` and
 * `While ... - Pass` exist.
 *
 * That is a concurrency claim, so the runtime is built out of generators: one per
 * running Element body or trigger handler, stepped by a scheduler that gives each of
 * them one line at a time. A generator that yields a wait is parked and re-asked on
 * the next tick, so a paused Element costs nothing and blocks nobody.
 *
 * Two naming rules that trip people up, both of them deliberate:
 *
 *   - Defining a variable takes no prefix: `DefineVariable-Input`.
 *   - Calling one may take `Var.`: `Var.Input`. The prefix is how you are explicit;
 *     a bare name still resolves, because every example in the language's own
 *     documentation writes `Function.Add(Input1, Input2)` and `WaitUntil - IsCorrect
 *     = 1`, and a rule the documentation does not follow is a rule nobody will.
 *
 * Elements are addressed by the name the builder gave them, and the Stage by
 * clicking the background — which is why a `Stage:` block is optional in a script and
 * always present in a program: globals can be declared from anywhere with `SaveTo_`.
 *
 * This module is DOM-free on purpose. The parser and the scheduler are pure, so they
 * run in node under test, and the DOM comes in as callbacks for the three things only a
 * host can do — ask the visitor something, display onto an element, and ask Sir Waffle.
 *
 * As of 1.4.7 nothing in the kitchen calls it. The host was the Utility Studio, and the
 * studio is gone: it was an experiment that needed more building than it was worth, so
 * the bench, its elements, its panels and its library were deleted rather than left to
 * rot somewhere nobody looks. This file was kept on purpose and is not an oversight. The
 * language is written down in `docs/WaffleScript.md`, its tests still run, and a parser
 * with no UI is a smaller thing to revive than a language nobody wrote down. What it is
 * not is shipped: no button reaches it and nothing imports it, so it should not be
 * described to a visitor as a feature.
 */

/* ============================== the word lists ============================== *
 * Exported because the studio draws its reference panel straight out of these, so
 * the list on screen and the list the parser accepts cannot drift apart.
 */

/** What can start a handler. A line under one runs when the element fires it. */
export const WFS_TRIGGERS = ['OnButtonClick', 'OnUserInput'];

/**
 * The questions an `If`, `While`, `When` or `WaitUntil` can ask.
 *
 * Written as suffixes on a name — `Input.HasCharacters` — and also accepted with no
 * dot at all, because `Input1HasCharacters and Input2HasCharacters` reads as one
 * phrase and splitting it on a dot nobody typed would be pedantry.
 */
export const WFS_PREDICATES = ['HasCharacters', 'IsEmpty', 'IsNumber', 'IsInteger', 'NotInteger'];

/** The comparisons, as a person writes them. */
export const WFS_COMPARISONS = ['=', '.NotCaseSensitive =', '.CaseSensitive ='];

/** The library behind `Function.` — arithmetic, and the four string ones. */
export const WFS_FUNCTIONS = {
  Add: ops => {
    const nums = ops.map(asNumber);
    if (!ops.length || nums.some(n => n === null)) throw new WaffleScriptError(`Function.Add needs numbers, and got ${ops.map(o => JSON.stringify(o)).join(' and ')}`);
    return nums.reduce((a, b) => a + b, 0);
  },
  Subtract: ops => {
    const nums = ops.map(asNumber);
    if (nums.length < 2 || nums.some(n => n === null)) throw new WaffleScriptError('Function.Subtract needs two numbers');
    return nums.reduce((a, b) => a - b);
  },
  Multiply: ops => {
    const nums = ops.map(asNumber);
    if (!ops.length || nums.some(n => n === null)) throw new WaffleScriptError('Function.Multiply needs numbers');
    return nums.reduce((a, b) => a * b, 1);
  },
  Divide: ops => {
    const nums = ops.map(asNumber);
    if (nums.length < 2 || nums.some(n => n === null)) throw new WaffleScriptError('Function.Divide needs two numbers');
    if (nums.slice(1).some(n => n === 0)) throw new WaffleScriptError('Function.Divide was asked to divide by zero');
    return nums.reduce((a, b) => a / b);
  },
  Min: ops => Math.min(...ops.map(asNumber).filter(n => n !== null)),
  Max: ops => Math.max(...ops.map(asNumber).filter(n => n !== null)),
  Concat: ops => ops.map(o => (o === null || o === undefined ? '' : String(o))).join(''),
  Upper: ops => String(ops[0] ?? '').toUpperCase(),
  Lower: ops => String(ops[0] ?? '').toLowerCase(),
  Length: ops => String(ops[0] ?? '').length,

  /* The nine that arrived with the library shelf.
   *
   * Each one exists because a utility somebody would actually build needs it and could
   * not be written without it: a tip calculator needs rounding to money, a unit
   * converter needs a power and a modulo that behaves, a dice roller needs a random
   * integer, a text tool needs reversing and counting. None was added to make the table
   * look complete, and the two that could be spelled out of the others (Average is Add
   * over Length) were left out for that reason.
   *
   * They return strings where a number would print badly. `Round(2.6666, 2)` as a JS
   * number is 2.67, but `Multiply(0.1, 3)` is 0.30000000000000004, and a box on a
   * canvas shows exactly what it is given. Formatting here rather than in every script
   * that displays a result is the difference between a language and a source of bug
   * reports.
   */
  Round: ops => {
    const n = asNumber(ops[0]);
    if (n === null) throw new WaffleScriptError(`Function.Round needs a number, and got ${JSON.stringify(ops[0] ?? '')}`);
    const places = ops.length > 1 ? asNumber(ops[1]) : 0;
    if (ops.length > 1 && (places === null || !Number.isInteger(places) || places < 0 || places > 12)) {
      throw new WaffleScriptError('Function.Round wants a whole number of places between 0 and 12 as its second argument');
    }
    const digits = ops.length > 1 ? places : 0;
    return n.toFixed(digits).replace(/(\.[0-9]*[1-9])0+$/, '$1').replace(/\.0+$/, '');
  },
  Abs: ops => {
    const n = asNumber(ops[0]);
    if (n === null) throw new WaffleScriptError(`Function.Abs needs a number, and got ${JSON.stringify(ops[0] ?? '')}`);
    return String(Math.abs(n));
  },
  Mod: ops => {
    const a = asNumber(ops[0]);
    const b = asNumber(ops[1]);
    if (a === null || b === null) throw new WaffleScriptError('Function.Mod needs two numbers');
    if (b === 0) throw new WaffleScriptError('Function.Mod was asked what is left over after dividing by zero');
    // The mathematical remainder, not JS's `%`, which takes the sign of the left operand
    // and so answers -1 for (-7, 3). Every use of a modulo in this kitchen is a wrap —
    // a compass, a clock face, a column that starts over — and a wrap that goes
    // backwards is a bug the builder cannot see coming.
    return String(((a % b) + b) % b);
  },
  Pow: ops => {
    const a = asNumber(ops[0]);
    const b = asNumber(ops[1]);
    if (a === null || b === null) throw new WaffleScriptError('Function.Pow needs two numbers: the base and the power');
    const out = a ** b;
    if (!Number.isFinite(out)) throw new WaffleScriptError(`Function.Pow(${a}, ${b}) is not a number this kitchen can show`);
    return String(out);
  },
  Sqrt: ops => {
    const n = asNumber(ops[0]);
    if (n === null) throw new WaffleScriptError(`Function.Sqrt needs a number, and got ${JSON.stringify(ops[0] ?? '')}`);
    if (n < 0) throw new WaffleScriptError(`Function.Sqrt was asked for the root of ${n}, and no real number multiplied by itself gives it`);
    return String(Math.sqrt(n));
  },
  Reverse: ops => {
    // Spread rather than `.split('')`, because a reversed list of UTF-16 code units puts
    // every surrogate pair back together the wrong way round, and this kitchen is full of
    // 🧇. Reversing one has to give one.
    return [...String(ops[0] ?? '')].reverse().join('');
  },
  CountOf: ops => {
    const hay = String(ops[0] ?? '');
    const needle = String(ops[1] ?? '');
    if (!needle) throw new WaffleScriptError('Function.CountOf needs something to count; an empty one is in everything an infinite number of times');
    let found = 0;
    let at = hay.indexOf(needle);
    while (at !== -1) { found += 1; at = hay.indexOf(needle, at + needle.length); }
    return String(found);
  },
  Trim: ops => String(ops[0] ?? '').trim(),
  Random: ops => {
    const lo = ops.length ? asNumber(ops[0]) : 1;
    const hi = ops.length > 1 ? asNumber(ops[1]) : 6;
    if (lo === null || hi === null) throw new WaffleScriptError('Function.Random needs two whole numbers, or none at all for a die');
    if (!Number.isInteger(lo) || !Number.isInteger(hi)) throw new WaffleScriptError('Function.Random works on whole numbers, because it answers with one');
    if (lo > hi) throw new WaffleScriptError(`Function.Random was asked for a number from ${lo} to ${hi}, which is backwards`);
    // The only function in the language that is not a function of its arguments, and the
    // reason it is allowed: a dice roller that always rolls the same number is not a
    // dice roller. Nothing in a saved utility may depend on it — a script that does is a
    // script that behaves differently every time it is opened, which is what the Stage
    // globals are for.
    return String(lo + Math.floor(Math.random() * (hi - lo + 1)));
  }
};

/**
 * The statements the parser accepts, with the shape each one takes.
 *
 * Drawn by the studio's reference panel and read by its autocomplete, so this is the
 * list a builder is offered and the list the parser agrees to — one table, two uses.
 */
export const WFS_STATEMENTS = [
  { word: 'DefineVariable-Input', note: 'Declare a variable. No Var. here — that is for calling one.' },
  { word: 'DefineVariable-Model-CurrentModel', note: 'Declare the model this utility asks, pointing at whichever one is selected now.' },
  { word: 'Var.Input', note: 'Call a variable. The explicit way to say "the value in Input".' },
  { word: 'SaveTo_Input', note: 'Write to a Stage global, so other Elements can read it.' },
  { word: 'SaveAs_Input', note: 'Write to a variable only this Element can see.' },
  { word: 'SaveAs_Input.Text_Hello', note: 'Save literal text. Text_ and String. both mean "this is the text, not a name". On its own line the text runs to the end of the line, so it may hold a comma; inside a function\u2019s brackets it ends at the first comma, because that is what separates arguments.' },
  { word: 'AskUserForInput', note: 'Ask the visitor to type something. Pauses this Element only.' },
  { word: 'SaveInputAs_Input', note: 'Save what was just typed.' },
  { word: 'FetchAllVariables', note: 'Let this Element see what other Elements saved to the Stage.' },
  { word: 'Display_Hello', note: 'Show text in this Element. Always on its own line.' },
  { word: 'DisplayInput', note: 'Show what was just typed \u2014 the answer to a prompt, or whatever is in this Element now.' },
  { word: 'DisplayInElement_Box - Input', note: 'Show a value in a different Element.' },
  { word: 'DisplayInElement_Button - String.Correct!', note: 'Show literal text in a different Element.' },
  { word: 'OnButtonClick', note: 'Run the lines under this when the Element is clicked.' },
  { word: 'If Input.NotInteger', note: 'Ask a question. The next line runs when it is true.' },
  { word: 'Otherwise', note: 'Runs when the If above it was false.' },
  { word: 'While IsQuiz = 0 - Pass', note: 'Do nothing while this holds. How an Element waits without freezing the utility.' },
  { word: 'When IsQuiz = 1', note: 'Run the lines under this once, when the condition becomes true.' },
  { word: 'WaitUntil - IsCorrect = 1', note: 'Pause this Element until the condition holds.' },
  { word: 'Function.Add(Input1, Input2)', note: 'Compute something. SaveOutputAs_ takes the result.' },
  { word: 'SaveOutputAs_Result', note: 'Save what the Function just output.' },
  { word: 'Quiz_String.What Is The Capital Of France?', note: 'Put a question on this Element. Asking is the next line \u2014 AskUserForInput \u2014 and the flag that says a quiz is running is the line after that.' },
  { word: 'ChangeElementColor - Green', note: 'Change this Element\u2019s colour.' },
  { word: 'AskSirWaffle_Var.Question', note: 'Ask the kitchen\u2019s AI. Pauses this Element; SaveOutputAs_ takes the answer.' },
  { word: 'IsQuiz_1', note: 'Set a flag. IsQuiz_1 and IsCorrect = 1 are the same act.' }
];

/** The AI target, and the marker that says "whatever model is selected right now". */
export const WFS_AI_TARGET = 'SirWaffle';
export const WFS_AI_ASK = 'AskSirWaffle';
export const WFS_AI_MODEL_VAR = 'Model';
export const WFS_AI_CURRENT = 'CurrentModel';
/** Kept because the studio's word list and three releases of saved prose name them. */
export const WFS_AI_RESPONSE = 'Response_';
export const WFS_AI_MODEL = 'Model:';

/** Colours `ChangeElementColor - X` accepts, and what each one paints. */
export const WFS_COLORS = {
  green: '#8fc487', red: '#e78167', blue: '#8fb8e8', yellow: '#f2d98c',
  purple: '#c3a4e0', orange: '#f0a868', pink: '#f5c7cb', white: '#fff8e8',
  butter: '#ffefc7', grey: '#d8d4cc', black: '#3a3630'
};

/**
 * What `Model: Current` used to mean, and what `DefineVariable-Model-CurrentModel`
 * means now: not a model frozen into the file, but a pointer at whatever is selected
 * at the moment the button is pressed. Resolved late, by the caller, because the
 * browser is the only thing that knows the answer and it can change in between.
 */
export function resolveAiModelSpec(spec, aiModels) {
  const text = String(spec ?? '').trim();
  if (!text) return null;
  if (text.toLowerCase() === WFS_AI_CURRENT.toLowerCase() || text.toLowerCase() === 'current') return { kind: 'current' };
  if (!Array.isArray(aiModels) || !aiModels.length) return { kind: 'named', spec: text };
  const want = text.toLowerCase();
  const hit = aiModels.find(m => String(m.label).toLowerCase() === want || String(m.id).toLowerCase() === want);
  return hit ? { kind: 'named', id: hit.id, label: hit.label } : null;
}

/* ============================== small shared reads ============================== */

/** A number, or null. Blank is null rather than 0, because 0 is an answer. */
const asNumber = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const text = String(v ?? '').trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
};

const isText = s => typeof s === 'string' && s.length > 0;

/** The two literal markers, so `String.Correct!` and `Text_Hello` both mean text. */
const LITERAL_PREFIXES = ['String.', 'Text_', 'Number.'];

function literalOf(raw) {
  const text = String(raw ?? '');
  for (const p of LITERAL_PREFIXES) if (text.startsWith(p)) return text.slice(p.length);
  return null;
}

/** A variable name is letters, digits, underscore and dot-free; used to split phrases. */
const NAME = '[A-Za-z_][A-Za-z0-9_]*';

export class WaffleScriptError extends Error {
  constructor(message, detail = {}) {
    super(message);
    this.name = 'WaffleScriptError';
    this.detail = detail;
  }
}

/* ============================== values and conditions ============================== */

/**
 * A value is either a variable read or a piece of text.
 *
 * A bare word resolves to a variable when one exists and to text when one does not,
 * which is the only reading under which the language's own examples all work: they
 * write `Var.Input` in the rules section and bare `Result`, `IsCorrect` and `Paris`
 * everywhere else.
 */
function valueOf(raw) {
  const whole = String(raw ?? '');
  // Leading whitespace is never part of anything. Trailing whitespace is part of a
  // literal and of nothing else, so it is only trimmed off a name: `String.Hello ` is
  // five letters and a space on purpose, while `Var.Who ` is a name with a space after
  // it that means nothing.
  const text = whole.replace(/^\s+/, '');
  const lit = literalOf(text);
  if (lit !== null) return { kind: 'text', text: lit };
  const clean = text.trim();
  if (clean.startsWith('Var.')) return { kind: 'var', name: clean.slice(4).trim() };
  return { kind: 'auto', name: clean };
}

/** Split `A and B` into its parts. `and` is the only conjunction the language has. */
function splitAnd(text) {
  return String(text).split(/\s+and\s+/i).map(s => s.trim()).filter(Boolean);
}

/**
 * One condition. Three shapes, because the documentation uses three:
 *   `Input.NotInteger`                 a predicate on a name
 *   `IsQuiz = 1`                       a comparison against a value
 *   `Input.NotCaseSensitive = Paris`   a comparison that ignores case
 */
function parseCondition(text, fail) {
  const raw = String(text ?? '').trim();
  if (!raw) { fail('a condition was empty. Write something like If IsQuiz = 1.'); return null; }

  const parts = splitAnd(raw);
  if (parts.length > 1) {
    const subs = parts.map(p => parseCondition(p, fail)).filter(Boolean);
    return subs.length === parts.length ? { kind: 'and', parts: subs } : null;
  }

  // Comparison first: `=` is unambiguous, and a predicate never contains one.
  const notCase = /^(.+?)\.NotCaseSensitive\s*=\s*(.+)$/i.exec(raw);
  if (notCase) return { kind: 'compare', op: 'nocase', left: valueOf(notCase[1]), right: valueOf(notCase[2]) };
  const yesCase = /^(.+?)\.CaseSensitive\s*=\s*(.+)$/i.exec(raw);
  if (yesCase) return { kind: 'compare', op: 'case', left: valueOf(yesCase[1]), right: valueOf(yesCase[2]) };
  const eq = /^(.+?)\s*=\s*(.+)$/.exec(raw);
  if (eq) return { kind: 'compare', op: '=', left: valueOf(eq[1]), right: valueOf(eq[2]) };

  // Then a predicate, with or without the dot: `Input.HasCharacters` and
  // `Input1HasCharacters` are the same question written two ways.
  const dotted = new RegExp(`^(${NAME})\\.(${WFS_PREDICATES.join('|')})$`).exec(raw);
  if (dotted) return { kind: 'predicate', name: dotted[1], predicate: dotted[2] };
  const bare = new RegExp(`^(${NAME})(${WFS_PREDICATES.join('|')})$`).exec(raw);
  if (bare) return { kind: 'predicate', name: bare[1], predicate: bare[2] };

  fail(`"${raw}" is not a condition this language can ask. Try ${WFS_PREDICATES.map(p => `Name.${p}`).join(', ')}, or Name = value.`);
  return null;
}

/* ============================== the parser ============================== */

/**
 * Parse one Element's script, or a whole program.
 *
 * Returns `{ lines, blocks, errors }`. `blocks` is the program: one entry per
 * `Element:` or `Stage:` header found, in order, each with the statements under it.
 * `lines` is the flat statement list for a script that had no headers at all, which
 * is what the studio's per-Element editor holds — and keeping it means an editor
 * that shows one Element's lines does not have to invent a header for them.
 *
 * Errors are collected rather than thrown, so a builder sees every problem in the
 * script at once instead of fixing them one save at a time.
 */
export function parseWaffleScript(source, options = {}) {
  const aiModels = options.aiModels || null;
  const errors = [];
  const fail = (line, text, message) => errors.push({ line, text, message });

  const raw = String(source ?? '').split(/\r?\n/);
  const blocks = [];
  let current = null;
  let pendingTrigger = null;

  const openBlock = (element, line) => {
    current = { element, line, lines: [], triggers: {} };
    blocks.push(current);
    return current;
  };
  const target = line => {
    if (!current) openBlock(null, line);
    return current;
  };
  /** Where a statement goes: under the open trigger, or in the Element's own body. */
  const push = (line, stmt) => {
    const b = target(line);
    if (pendingTrigger) {
      if (!b.triggers[pendingTrigger]) b.triggers[pendingTrigger] = [];
      b.triggers[pendingTrigger].push(stmt);
    } else {
      b.lines.push(stmt);
    }
  };

  raw.forEach((text, n) => {
    const lineNo = n + 1;
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) return;

    /* ---- a block header ---- */
    const head = /^(Element|Stage)\s*:\s*(.*)$/i.exec(trimmed);
    if (head) {
      const which = head[1].toLowerCase();
      const name = head[2].trim();
      if (which === 'stage') openBlock(STAGE, lineNo);
      else if (!name) fail(lineNo, trimmed, 'Element: needs a name, like "Element: Button". The name is what DisplayInElement_ addresses.');
      else openBlock(name, lineNo);
      pendingTrigger = null;
      return;
    }

    /* ---- a trigger header, which redirects the lines below it ---- */
    if (WFS_TRIGGERS.includes(trimmed)) {
      pendingTrigger = trimmed;
      target(lineNo);
      return;
    }
    if (/^On[A-Z]/.test(trimmed)) {
      fail(lineNo, trimmed, `"${trimmed}" looks like a trigger and is not one. The triggers are ${WFS_TRIGGERS.join(' and ')}.`);
      pendingTrigger = null;
      return;
    }

    parseStatement(trimmed, lineNo, push, fail, aiModels);
  });

  // A script with no headers is one Element's body. Say so rather than making the
  // caller guess which of the two shapes it got.
  const lines = blocks.length === 1 && blocks[0].element === null ? blocks[0].lines : (blocks[0] ? blocks[0].lines : []);
  return { lines, blocks, errors };
}

/** The name the Stage answers to, in a block list and in a script. */
export const STAGE = 'Stage';

/**
 * One line, as a statement.
 *
 * Kept separate from the loop above so a single line can be parsed on its own — the
 * studio does that as somebody types, to underline the line they are on rather than
 * the whole script.
 */
export function parseStatement(trimmed, lineNo, push, fail, aiModels = null) {
  const text = String(trimmed).trim();
  if (!text) return;

  /* ---- defining ---- */
  const define = /^DefineVariable-(.+)$/i.exec(text);
  if (define) {
    const body = define[1].trim();
    if (/^Var\./i.test(body)) {
      fail(lineNo, text, 'DefineVariable takes the name on its own: DefineVariable-Input, not DefineVariable-Var.Input. Var. is for calling a variable, not for making one.');
      return;
    }
    // `DefineVariable-Model-CurrentModel` is the AI case: the variable is Model and
    // what it holds is a pointer at whichever model is selected when this runs.
    const model = new RegExp(`^(${NAME})-(${WFS_AI_CURRENT}|Current|[A-Za-z0-9_. -]+)$`, 'i').exec(body);
    if (model && model[1].toLowerCase() === WFS_AI_MODEL_VAR.toLowerCase()) {
      const spec = resolveAiModelSpec(model[2], aiModels);
      if (!spec) {
        fail(lineNo, text, `DefineVariable-Model-${model[2]} does not name a model this kitchen has, and is not ${WFS_AI_CURRENT}. Write DefineVariable-Model-${WFS_AI_CURRENT} to follow whatever is selected.`);
        return;
      }
      push(lineNo, { op: 'Define', name: model[1], model: spec });
      return;
    }
    if (!new RegExp(`^${NAME}$`).test(body)) {
      fail(lineNo, text, `"${body}" is not a variable name. A name is letters, digits and underscores, with no spaces and no dot.`);
      return;
    }
    push(lineNo, { op: 'Define', name: body });
    return;
  }

  /* ---- the AI ask ---- */
  if (text.startsWith(WFS_AI_ASK)) {
    const rest = text.slice(WFS_AI_ASK.length).replace(/^[-_\s]+/, '').trim();
    if (!rest) { fail(lineNo, text, `${WFS_AI_ASK} needs the question: ${WFS_AI_ASK}_Var.Question, or ${WFS_AI_ASK}_String.What is this for?`); return; }
    push(lineNo, { op: 'AskAi', prompt: valueOf(rest) });
    return;
  }

  /* ---- saving the last input, the last output ---- */
  const saveInput = /^SaveInputAs[-_\s]+(.+)$/i.exec(text);
  if (saveInput) return nameOr(push, fail, lineNo, text, saveInput[1], 'SaveInputAs', 'SaveInputAs needs a name to save what was typed under.');

  const saveOutput = /^SaveOutputAs[-_\s]+(.+)$/i.exec(text);
  if (saveOutput) return nameOr(push, fail, lineNo, text, saveOutput[1], 'SaveOutputAs', 'SaveOutputAs needs a name to save the result under.');

  /* ---- SaveTo_ (Stage global) and SaveAs_ (Element local), each with an optional value ---- */
  const save = /^(SaveTo|SaveAs)[-_\s]+(.+)$/i.exec(text);
  if (save) {
    const scope = save[1].toLowerCase() === 'saveto' ? 'stage' : 'element';
    const rest = save[2].trim();
    // `SaveAs_Input.Text_Hello` — a name, then a literal. Only the first dot splits,
    // so a literal that contains one survives.
    const dot = rest.indexOf('.');
    if (dot > 0) {
      const name = rest.slice(0, dot).trim();
      const value = rest.slice(dot + 1).trim();
      if (!new RegExp(`^${NAME}$`).test(name)) { fail(lineNo, text, `"${name}" is not a variable name.`); return; }
      push(lineNo, { op: 'Save', scope, name, value: valueOf(value) });
      return;
    }
    if (!new RegExp(`^${NAME}$`).test(rest)) { fail(lineNo, text, `${save[1]} needs a variable name, and "${rest}" is not one.`); return; }
    // No value given: save whatever this Element last produced.
    push(lineNo, { op: 'Save', scope, name: rest, value: { kind: 'last' } });
    return;
  }

  /* ---- input ---- */
  if (/^AskUserForInput$/i.test(text)) { push(lineNo, { op: 'AskUser' }); return; }

  /* ---- scope ---- */
  if (/^FetchAllVariables$/i.test(text)) { push(lineNo, { op: 'FetchAll' }); return; }

  /* ---- display, which must be alone on its line ---- */
  const dispEl = /^DisplayInElement[-_\s]+(.+)$/i.exec(text);
  if (dispEl) {
    const rest = dispEl[1].trim();
    // `DisplayInElement_Box - Input`. The dash separates where from what, and the
    // element name is one word so the first dash is the separator.
    const dash = rest.indexOf(' - ');
    const where = (dash > -1 ? rest.slice(0, dash) : rest).trim();
    const what = dash > -1 ? rest.slice(dash + 3).trim() : '';
    if (!where) { fail(lineNo, text, 'DisplayInElement_ needs the name of the Element to display into.'); return; }
    if (!what) { fail(lineNo, text, `DisplayInElement_${where} needs a " - " and then what to show, like DisplayInElement_${where} - Var.Result.`); return; }
    if (/(SaveTo|SaveAs|SaveOutputAs|Function\.)/i.test(what)) {
      fail(lineNo, text, 'Display has to be on its own line. Saving and showing are two acts, and putting them on one is the mistake this language refuses most often.');
      return;
    }
    push(lineNo, { op: 'DisplayIn', element: where, value: valueOf(what) });
    return;
  }
  // `DisplayInput` on its own means "show what was just typed", which is not the same
  // act as showing a variable that happens to be called Input. It comes first because
  // the general form below would otherwise read it as one.
  if (/^DisplayInput$/i.test(text)) { push(lineNo, { op: 'DisplayInput' }); return; }
  const dispVar = /^Display([A-Z][A-Za-z0-9_]*)$/.exec(text);
  if (dispVar && dispVar[1] !== 'In') { push(lineNo, { op: 'Display', value: { kind: 'var', name: dispVar[1] } }); return; }
  const dispText = /^Display[-_\s]+(.+)$/i.exec(text);
  if (dispText) {
    const what = dispText[1].trim();
    if (!what) { fail(lineNo, text, 'Display_ has nothing to display.'); return; }
    if (/(SaveTo|SaveAs|SaveOutputAs|Function\.)/i.test(what)) {
      fail(lineNo, text, 'Display has to be on its own line, never the same line as a save or a calculate.');
      return;
    }
    push(lineNo, { op: 'Display', value: valueOf(what) });
    return;
  }

  /* ---- logic ---- */
  if (/^Otherwise$/i.test(text)) { push(lineNo, { op: 'Otherwise' }); return; }
  // The three waiting words, matched with or without anything after them: a bare `If`
  // is a mistake worth naming as an empty condition rather than reporting as a word the
  // language has never heard of, because the language does have it and the builder is
  // one value away from a line that works.
  const ifM = /^If(?:\s+(.*))?$/i.exec(text);
  if (ifM) {
    const cond = parseCondition(ifM[1] || '', msg => fail(lineNo, text, msg));
    if (cond) push(lineNo, { op: 'If', cond });
    return;
  }
  const whenM = /^When(?:\s+(.*))?$/i.exec(text);
  if (whenM) {
    const cond = parseCondition(whenM[1] || '', msg => fail(lineNo, text, msg));
    if (cond) push(lineNo, { op: 'When', cond });
    return;
  }
  const waitM = /^WaitUntil\s*[-:]?\s*(.*)$/i.exec(text);
  if (waitM) {
    const cond = parseCondition(waitM[1] || '', msg => fail(lineNo, text, msg));
    if (cond) push(lineNo, { op: 'WaitUntil', cond });
    return;
  }
  const whileM = /^While\s+(.+?)\s*-\s*(.+)$/i.exec(text);
  if (whileM) {
    if (!/^Pass$/i.test(whileM[2].trim())) {
      fail(lineNo, text, `While takes " - Pass" and nothing else, because waiting is the whole of what it does. "${whileM[2].trim()}" is not Pass.`);
      return;
    }
    const cond = parseCondition(whileM[1], msg => fail(lineNo, text, msg));
    if (cond) push(lineNo, { op: 'While', cond });
    return;
  }

  /* ---- a function call ---- */
  const fnM = /^Function\.([A-Za-z0-9_]+)\s*\((.*)\)\s*;?$/i.exec(text);
  if (fnM) {
    const fn = fnM[1];
    if (!(fn in WFS_FUNCTIONS)) {
      fail(lineNo, text, `Function.${fn} is not in the library. The library is ${Object.keys(WFS_FUNCTIONS).map(f => `Function.${f}`).join(', ')}.`);
      return;
    }
    // Split on commas, but do not trim a literal. `Function.Concat(String.Hello ,
    // Var.Who)` means "Hello " with the space in it, and an argument list that trimmed
    // every piece would quietly delete the one character the builder put there on
    // purpose. Leading whitespace is never meaningful; trailing is, inside a literal.
    const args = fnM[2].split(',')
      .map(a => {
        const t = String(a).replace(/^\s+/, '');
        return LITERAL_PREFIXES.some(pre => t.startsWith(pre)) ? t : t.trim();
      })
      .filter(Boolean)
      .map(valueOf);
    if (!args.length) { fail(lineNo, text, `Function.${fn} was given nothing to work on. Write Function.${fn}(Var.A, Var.B).`); return; }
    push(lineNo, { op: 'Function', fn, args });
    return;
  }
  // `Function.Add` with no brackets is the shape the old language used, and it is
  // worth naming rather than reporting as an unknown word.
  if (/^Function\./i.test(text)) {
    fail(lineNo, text, 'A Function takes brackets and the values to work on, like Function.Add(Var.Num1, Var.Num2). SaveOutputAs_ then keeps the result.');
    return;
  }

  /* ---- quiz and colour ---- */
  const quiz = /^Quiz[_-\s]+(.+)$/i.exec(text);
  if (quiz) {
    const q = quiz[1].trim();
    if (!q) { fail(lineNo, text, 'Quiz_ needs the question, like Quiz_String.What Is The Capital Of France?'); return; }
    push(lineNo, { op: 'Quiz', text: literalOf(q) ?? q });
    return;
  }
  const color = /^Change(?:Element|Stage)Color\s*[-:]\s*(.+)$/i.exec(text);
  if (color) {
    const want = color[1].trim().toLowerCase();
    const stage = /^ChangeStageColor/i.test(text);
    if (!(want in WFS_COLORS) && !/^#[0-9a-f]{3,8}$/i.test(want)) {
      fail(lineNo, text, `"${color[1].trim()}" is not a colour this language knows. Try ${Object.keys(WFS_COLORS).map(c => c[0].toUpperCase() + c.slice(1)).join(', ')}, or a #hex.`);
      return;
    }
    push(lineNo, { op: 'Color', where: stage ? STAGE : 'self', color: WFS_COLORS[want] || want });
    return;
  }

  /* ---- setting a flag, in either of the two shapes the documentation uses ---- */
  const assign = new RegExp(`^(${NAME})\\s*=\\s*(.+)$`).exec(text);
  if (assign) { push(lineNo, { op: 'Assign', name: assign[1], value: valueOf(assign[2]) }); return; }
  const flag = new RegExp(`^(${NAME})[-_](\\d+)$`).exec(text);
  if (flag) { push(lineNo, { op: 'Assign', name: flag[1], value: { kind: 'text', text: flag[2] } }); return; }

  /* ---- a bare variable read, which is a statement only in that it sets "last" ---- */
  if (new RegExp(`^Var\\.${NAME}$`).test(text)) { push(lineNo, { op: 'Touch', value: valueOf(text) }); return; }

  fail(lineNo, text, `"${text.split(/\s+/)[0]}" is not a word this language knows. The reference panel lists every one that is, and Display, SaveTo_, SaveAs_, If, Function. and AskUserForInput are where most scripts start.`);
}

/** Shared by the three statements that take a name and nothing else. */
function nameOr(push, fail, lineNo, text, name, op, message) {
  const clean = String(name).trim();
  if (!new RegExp(`^${NAME}$`).test(clean)) { fail(lineNo, text, message); return; }
  push(lineNo, { op, name: clean });
}

/* ============================== the runtime ============================== */

/**
 * Run a utility.
 *
 * The studio hands in the three things only it can do — ask the visitor, display onto
 * an element, ask Sir Waffle — and gets back something it can `load()` elements into,
 * `fire()` triggers on, and read `errors` off.
 *
 * Concurrency, and why it is generators: every Element is running at once, but a
 * browser has one thread, so "at once" has to mean "each of them makes progress
 * without the others waiting". A generator per running body does exactly that — the
 * scheduler steps each one line at a time, and a body that yields a wait is parked
 * until its condition holds, costing nothing and blocking nobody.
 */
export function createWaffleRuntime(options = {}) {
  const askUser = options.askUser || (async () => '');
  const askSirWaffle = options.askSirWaffle || null;
  const onAiStatus = options.onAiStatus || null;
  const onDisplay = options.onDisplay || (() => {});
  const onColor = options.onColor || (() => {});
  const onChange = options.onChange || null;
  const aiModels = options.aiModels || null;
  /** How many scheduler passes to run before giving up, so a bad flag cannot spin forever. */
  const tickLimit = Number(options.tickLimit) || 20000;

  const values = new Map();        // Element-local, keyed `${elementId}\u0000${name}`
  const stage = new Map();         // Stage globals
  const defined = new Set();       // names any DefineVariable declared
  const saved = new Set();         // names a script actually wrote to, in the order it wrote them
  const elements = new Map();      // id -> { id, type, props, name, value, text, blocks }
  const byName = new Map();        // script-facing name -> element id
  const errors = [];
  const running = [];              // live generators
  // Bodies handed to the host and waiting for it to answer — out of the queue so that a
  // prompt on one Element does not hold up the others, but not finished, and not
  // invisible to anybody asking how much of the utility is still going.
  let pending = 0;
  let lastOutput = '';

  const err = (elementId, message, detail = {}) => {
    errors.push({ elementId, message, ...detail });
    return errors[errors.length - 1];
  };

  /* ---------------- names and values ---------------- */

  function keyOf(elementId, name) { return `${elementId}\u0000${name}`; }

  /** Read a name: this Element first, then the Stage. `Var.` and bare both land here. */
  function read(elementId, name) {
    const local = keyOf(elementId, name);
    if (values.has(local)) return values.get(local);
    if (stage.has(name)) return stage.get(name);
    return undefined;
  }

  /**
   * Put a value under a name.
   *
   * `implicit` marks the two writes the studio causes rather than the script: an
   * element's starting value, and what somebody has typed into it since. Those have to
   * be readable — a script that reads an input reads the input — but they are not names
   * the script saved, and the studio's "names saved so far" panel would otherwise list
   * every element on the canvas as though the script had written to it.
   */
  function write(elementId, name, value, scope, implicit = false) {
    const text = value === null || value === undefined ? '' : String(value);
    if (scope === 'stage') stage.set(name, text);
    else values.set(keyOf(elementId, name), text);
    defined.add(name);
    if (!implicit) saved.add(name);
    return text;
  }

  /**
   * Resolve a value node. An `auto` node is a variable if anything by that name
   * exists and literal text otherwise — which is what makes both `Var.Input` and the
   * bare `Result` in the documentation work, without guessing.
   */
  function resolve(elementId, node) {
    if (!node) return '';
    if (node.kind === 'text') return node.text;
    if (node.kind === 'var') {
      const v = read(elementId, node.name);
      if (v === undefined) { err(elementId, `Var.${node.name} was never given a value. DefineVariable-${node.name} declares it, and SaveTo_ or SaveAs_ fills it.`); return ''; }
      return v;
    }
    if (node.kind === 'last') return lastOutput;
    const known = read(elementId, node.name);
    return known === undefined ? node.name : known;
  }

  function holds(elementId, cond) {
    switch (cond.kind) {
      case 'and': return cond.parts.every(p => holds(elementId, p));
      case 'predicate': {
        const v = String(read(elementId, cond.name) ?? '');
        switch (cond.predicate) {
          case 'HasCharacters': return v.trim().length > 0;
          case 'IsEmpty': return v.trim().length === 0;
          case 'IsNumber': return asNumber(v) !== null;
          case 'IsInteger': { const n = asNumber(v); return n !== null && Number.isInteger(n); }
          case 'NotInteger': { const n = asNumber(v); return n === null || !Number.isInteger(n); }
          default: return false;
        }
      }
      case 'compare': {
        const l = resolve(elementId, cond.left);
        const r = resolve(elementId, cond.right);
        if (cond.op === 'nocase') return String(l).trim().toLowerCase() === String(r).trim().toLowerCase();
        if (cond.op === 'case') return String(l) === String(r);
        // `=` compares as numbers when both sides are numbers, so IsQuiz = 1 is true
        // for "1" and for 1, and as text otherwise.
        const ln = asNumber(l); const rn = asNumber(r);
        return ln !== null && rn !== null ? ln === rn : String(l).trim() === String(r).trim();
      }
      default: return false;
    }
  }

  function elementByScriptName(name, fromId) {
    const direct = byName.get(String(name).trim());
    if (direct) return direct;
    // The studio names elements by type when the builder never renamed them, so
    // `DisplayInElement_Box` finds the White Box that is still called "Box".
    const want = String(name).trim().toLowerCase();
    for (const el of elements.values()) {
      if (String(el.name || '').toLowerCase() === want) return el.id;
    }
    for (const el of elements.values()) {
      if (String(el.type || '').toLowerCase() === want) return el.id;
    }
    return null;
  }

  function show(el, text) {
    const value = String(text ?? '');
    if (el) el.text = value;
    try { onDisplay(el ? el.id : null, value); } catch { /* a display hook that throws must not take the run with it */ }
  }

  /* ---------------- the interpreter, as a generator ---------------- */

  /**
   * Run a list of statements.
   *
   * Yields describe what the body is waiting for; the scheduler answers, and the body
   * continues. That is the whole mechanism: `WaitUntil` yields until its condition
   * holds, `AskUserForInput` yields until the visitor has typed, and an `If` does not
   * yield at all.
   */
  function* runLines(elementId, lines, state) {
    // Which part of the block a failed branch jumps to: 'otherwise' looks for the
    // Otherwise that closes it, 'end' stops the block. Both are needed because an If
    // governs one statement and an Otherwise governs the rest.
    let skipTo = null;
    for (let i = 0; i < lines.length; i += 1) {
      const s = lines[i];

      if (s.op === 'If') {
        const yes = holds(elementId, s.cond);
        state.lastIf = yes;
        // An If governs the one statement under it, and a false If jumps to the
        // Otherwise that closes the branch — which is why the search is for
        // 'otherwise' rather than a count.
        if (!yes) skipTo = 'otherwise';
        continue;
      }
      if (s.op === 'Otherwise') {
        // An Otherwise governs the rest of the block. Example 2 in the language's own
        // documentation puts a save, a calculate and a display under one Otherwise,
        // and there is no closing word in this language that could end it earlier.
        const take = state.lastIf !== true;
        state.lastIf = null;
        if (!take) skipTo = 'end';
        skipTo = skipTo === 'otherwise' ? null : skipTo;
        continue;
      }
      if (skipTo === 'otherwise') { if (s.op === 'Otherwise') continue; skipTo = 'otherwise'; continue; }
      if (skipTo === 'end') break;

      switch (s.op) {
        case 'Define': {
          defined.add(s.name);
          if (s.model) state.model = s.model;
          // Declared empty, in the scope of the block it was written in, so that a name
          // a Stage block declares is a Stage global and reads as one from everywhere.
          else if (!values.has(keyOf(elementId, s.name)) && !stage.has(s.name)) {
            write(elementId, s.name, '', state.scope === 'stage' ? 'stage' : 'element');
          }
          break;
        }
        case 'Save': {
          const v = resolve(elementId, s.value);
          write(elementId, s.name, v, s.scope);
          lastOutput = v;
          break;
        }
        case 'Assign': {
          const v = resolve(elementId, s.value);
          // A flag set with no scope in sight is a Stage global: flags exist so that
          // other Elements can read them, and a local one would coordinate nothing.
          write(elementId, s.name, v, stage.has(s.name) || !values.has(keyOf(elementId, s.name)) ? 'stage' : 'element');
          lastOutput = v;
          break;
        }
        case 'SaveInputAs': {
          // Two ways an input arrives, and Example 3 in the documentation uses the
          // second: either this body asked for one with AskUserForInput, or the
          // visitor typed straight into the Element and the studio kept it current.
          // A prompt answered in this body wins, because it is the newer act.
          const el = elements.get(elementId);
          const v = state.input === undefined ? String((el && el.value) || '') : String(state.input);
          write(elementId, s.name, v, 'stage');
          lastOutput = v;
          break;
        }
        case 'SaveOutputAs': {
          write(elementId, s.name, lastOutput, 'stage');
          break;
        }
        case 'AskUser': {
          // Parks this Element and nobody else. The scheduler resumes it with the
          // answer, which is what makes "all Elements at once" survivable: a prompt
          // on one Element does not freeze the utility.
          const answer = yield { kind: 'askUser', elementId };
          state.input = answer === null || answer === undefined ? '' : String(answer);
          lastOutput = state.input;
          const el = elements.get(elementId);
          if (el) el.value = state.input;
          break;
        }
        case 'AskAi': {
          const prompt = resolve(elementId, s.prompt);
          if (!askSirWaffle) {
            // Says plainly that nothing left the page, because the alternative reading
            // of a silent failure is that the question was sent and the answer lost.
            err(elementId, `${WFS_AI_ASK} has no AI to ask. This runtime was given no way to reach one, so nothing was sent anywhere and no answer was invented.`);
            break;
          }
          const spec = state.model || { kind: 'current' };
          const answer = yield { kind: 'askAi', elementId, prompt, model: spec, onAiStatus };
          lastOutput = answer === null || answer === undefined ? '' : String(answer);
          break;
        }
        case 'FetchAll': {
          // Stage globals are already readable from any Element; what this does is
          // pull the ones another Element saved into this Element's own scope, so a
          // later SaveAs_ overwrites a copy rather than the shared value.
          for (const [name, v] of stage) values.set(keyOf(elementId, name), v);
          break;
        }
        case 'Display': {
          show(elements.get(elementId), resolve(elementId, s.value));
          break;
        }
        case 'DisplayInput': {
          // What was last typed: the answer to a prompt this body asked for if there was
          // one, and otherwise whatever is in the element right now, which is the same
          // thing when the visitor typed it themselves.
          const el = elements.get(elementId);
          show(el, state.input === undefined ? String((el && el.value) || '') : String(state.input));
          break;
        }
        case 'DisplayIn': {
          const id = elementByScriptName(s.element, elementId);
          if (!id) { err(elementId, `DisplayInElement_${s.element} names an Element this utility does not have. The ones it has are ${[...elements.values()].map(e => e.name).filter(Boolean).join(', ')}.`); break; }
          show(elements.get(id), resolve(elementId, s.value));
          break;
        }
        case 'Function': {
          const args = s.args.map(a => resolve(elementId, a));
          try {
            const out = WFS_FUNCTIONS[s.fn](args);
            lastOutput = out === null || out === undefined ? '' : String(out);
          } catch (e) {
            err(elementId, e && e.message ? e.message : `Function.${s.fn} failed`);
          }
          break;
        }
        case 'Quiz': {
          // Puts the question on this Element, and that is all it does.
          //
          // It does not ask, and it does not set IsQuiz. Example 3 in the language's own
          // documentation writes the asking and the flag as the lines after this one —
          // AskUserForInput, then the flag — and a Quiz_ that quietly did either would
          // ask the same question twice, or would make a script that forgot its flag look
          // as though it had set one. The flags are the script's vocabulary, not the
          // language's, and the language has no business spending one on its own.
          show(elements.get(elementId), s.text);
          lastOutput = s.text;
          break;
        }
        case 'Color': {
          const id = s.where === STAGE ? null : elementId;
          try { onColor(id, s.color); } catch { /* as above */ }
          break;
        }
        case 'Touch': {
          lastOutput = resolve(elementId, s.value);
          break;
        }
        case 'WaitUntil': {
          // Parked until the condition holds. Yielding costs nothing and blocks no
          // other Element, which is the entire point of the flags.
          while (!holds(elementId, s.cond)) yield { kind: 'wait', elementId };
          break;
        }
        case 'While': {
          while (holds(elementId, s.cond)) yield { kind: 'wait', elementId };
          break;
        }
        case 'When': {
          // Runs the rest of the block once, when the condition becomes true.
          while (!holds(elementId, s.cond)) yield { kind: 'wait', elementId };
          break;
        }
        default:
          err(elementId, `"${s.op}" parsed but the runtime does not implement it, which is a bug in this file rather than in the script.`);
      }
    }
  }

  /* ---------------- the scheduler ---------------- */

  /**
   * Step every running body once.
   *
   * One line per body per pass, round robin, so no Element can starve another. A body
   * that yields an ask is handed to the host and parked until the answer arrives; a
   * body that yields a wait is simply asked again next pass.
   */
  function pump() {
    for (let tick = 0; tick < tickLimit && running.length; tick += 1) {
      let progressed = false;
      for (let i = running.length - 1; i >= 0; i -= 1) {
        const job = running[i];
        let step;
        try { step = job.gen.next(job.resume); } catch (e) {
          err(job.elementId, e && e.message ? e.message : String(e));
          running.splice(i, 1);
          continue;
        }
        job.resume = undefined;
        if (step.done) { running.splice(i, 1); progressed = true; continue; }
        const want = step.value || {};
        if (want.kind === 'wait') { progressed = true; continue; }
        if (want.kind === 'askUser') {
          // Out of the queue while the visitor types, so a prompt on one Element does
          // not hold up the others.
          running.splice(i, 1);
          pending += 1;
          const settle = answer => {
            pending -= 1;
            job.resume = answer;
            running.push(job);
            pump();
          };
          Promise.resolve()
            .then(() => askUser({ elementId: job.elementId, quiz: want.quiz || null }))
            .then(settle, e => { err(job.elementId, e && e.message ? e.message : String(e)); settle(''); });
          progressed = true;
          continue;
        }
        if (want.kind === 'askAi') {
          running.splice(i, 1);
          pending += 1;
          const settle = answer => { pending -= 1; job.resume = answer; running.push(job); pump(); };
          if (!askSirWaffle) { err(job.elementId, `${WFS_AI_ASK} has no AI to ask, so nothing was sent anywhere.`); settle(''); continue; }
          Promise.resolve()
            .then(() => askSirWaffle({
              prompt: want.prompt,
              model: want.model,
              // Which element asked. The studio says so on screen while it waits, and a
              // utility with two buttons that both ask has to be able to tell them apart.
              elementId: job.elementId,
              signal: options.signal || null,
              onStatus: payload => { if (want.onAiStatus) { try { want.onAiStatus({ ...payload, elementId: job.elementId }); } catch { /* as above */ } } }
            }))
            .then(settle, e => { err(job.elementId, e && e.message ? e.message : String(e)); if (want.onAiStatus) { try { want.onAiStatus({ elementId: job.elementId, state: 'error', detail: e && e.message }); } catch { /* as above */ } } settle(''); });
          progressed = true;
          continue;
        }
        progressed = true;
      }
      if (!progressed) break;
    }
    // Tell the host the picture changed, and tell it from here rather than from the
    // caller of fire(): a body parked on a prompt resumes long after fire() returned,
    // and a panel that only redrew when fire() finished would report a utility that has
    // since moved on. This is the difference between a live panel and a stale one.
    if (onChange) { try { onChange({ running: running.length, errors: errors.length }); } catch { /* a redraw hook that throws must not stop the run */ } }
  }

  /**
   * Start a body.
   *
   * `scope` is the block's own, and it decides where a `DefineVariable` with no value
   * declares: in a Stage block it declares a Stage global, and anywhere else an
   * Element-local one. Getting this wrong is not a small thing — an Element-local
   * declaration of a name the Stage also holds shadows the Stage value for the very
   * Element that declared it, so a program that said `DefineVariable-Shared` and then
   * `SaveTo_Shared` read back an empty string from its own global.
   */
  function start(elementId, lines, scope = 'element') {
    if (!lines || !lines.length) return;
    const state = { input: undefined, lastIf: null, model: null, scope };
    const el = elements.get(elementId);
    if (el && el.model) state.model = el.model;
    running.push({ gen: runLines(elementId, lines, state), elementId, resume: undefined });
  }

  /* ---------------- the public surface ---------------- */

  function load({ elements: list }) {
    running.length = 0;
    pending = 0;
    elements.clear();
    byName.clear();
    values.clear();
    stage.clear();
    defined.clear();
    saved.clear();
    errors.length = 0;

    for (const e of list || []) {
      const parsed = parseWaffleScript(e.script || '', { aiModels });
      for (const problem of parsed.errors) err(e.id, `line ${problem.line}: ${problem.message}`, { line: problem.line, text: problem.text });
      const record = {
        id: e.id,
        type: e.type,
        props: e.props || {},
        name: String(e.name || e.props?.name || e.type || e.id),
        value: e.value === null || e.value === undefined ? '' : String(e.value),
        text: '',
        blocks: parsed.blocks
      };
      elements.set(e.id, record);
      if (record.name) byName.set(record.name, e.id);
      // A `DefineVariable-Model-...` anywhere in the Element's script decides which
      // model that Element asks, so it is lifted out at load rather than waited for.
      const all = parsed.blocks.flatMap(b => [...b.lines, ...Object.values(b.triggers).flat()]);
      const modelDef = all.find(s => s.op === 'Define' && s.model);
      if (modelDef) record.model = modelDef.model;
      // Values an input element starts with are readable before anybody touches it.
      if (record.value) write(e.id, record.name, record.value, 'stage', true);
    }

    // A Stage block declares globals, and it runs once — not once per Element, which
    // is what collecting them per script and then starting them all would have done.
    const stageBlocks = [];
    const seenStage = new Set();
    for (const record of elements.values()) {
      for (const b of record.blocks) {
        if (b.element === STAGE && !seenStage.has(b)) { seenStage.add(b); stageBlocks.push([record.id, b]); }
      }
    }
    for (const [ownerId, b] of stageBlocks) start(ownerId, b.lines, 'stage');
    pump();

    // Every Element starts at once. That is the rule the whole language rests on, so
    // it happens at load rather than on the first click.
    for (const record of elements.values()) {
      for (const b of record.blocks) {
        if (b.element === STAGE) continue;
        // An unnamed block is this Element's own body. A named one runs on the
        // Element it names, so a whole program pasted into one script still wires up.
        const owner = b.element === null ? record.id : (elementByScriptName(b.element) || record.id);
        start(owner, b.lines);
      }
    }
    pump();
    return { elements: elements.size, errors: errors.length };
  }

  /**
   * Fire a trigger on one Element.
   *
   * The argument order is the studio's — element first, then which trigger — because
   * that is how it has been called since the language first ran, and a swap here would
   * silently fire nothing rather than loudly fail.
   *
   * Each press starts its own body, so presses queue rather than interrupt: two quick
   * clicks on a button that asks a question produce two questions, which is what a
   * person clicking twice expects to have caused.
   */
  function fire(elementId, trigger) {
    const record = elements.get(elementId);
    if (!record) return false;
    let fired = false;
    for (const b of record.blocks) {
      const lines = b.triggers[trigger];
      if (lines && lines.length) { start(elementId, lines); fired = true; }
    }
    if (fired) pump();
    return fired;
  }

  /**
   * True while anything is still running, including bodies parked on a prompt or a
   * flag.
   *
   * `fire` returns as soon as the synchronous part of the handler is done, because a
   * handler that asks a question is not finished and cannot be awaited by a click. So
   * "did it run" is not the same question as "is it still going", and a host that wants
   * to know the second one asks here.
   */
  function busy() { return running.length + pending > 0; }

  const api = {
    load,
    fire,
    /** What a name holds right now, Element-local first, then the Stage. */
    valueOf: name => (stage.has(name) ? stage.get(name) : undefined),
    valueIn: (elementId, name) => read(elementId, name),
    /**
     * The names a script has written to, in the order it wrote them.
     *
     * What the studio's panel shows, and deliberately not every readable name: an
     * element's own value is readable under its element name, which is a convenience
     * rather than something the script did.
     */
    names: () => [...saved],
    /** Everything readable from anywhere, including what the studio put there. */
    stageNames: () => [...stage.keys()],
    declared: () => [...defined],
    textOf: id => (elements.get(id) || {}).text,
    /**
     * What the visitor has typed into an element right now. The studio calls this as
     * they type, so a script that reads an input reads the input rather than a name
     * nothing ever saved.
     */
    setValue: (id, value) => {
      const el = elements.get(id);
      if (!el) return;
      el.value = value === null || value === undefined ? '' : String(value);
      write(id, el.name, el.value, 'stage', true);
    },
    nameOf: id => (elements.get(id) || {}).name,
    elementIdByName: name => byName.get(String(name).trim()) || elementByScriptName(name),
    /**
     * How many bodies are mid-run, whether they are stepping or parked on a question
     * the host has not answered yet. The studio shows it so a spin is visible, and so a
     * utility sitting in a prompt does not look like one that has finished.
     */
    running: () => running.length + pending,
    busy,
    waitingOn: name => running.filter(j => j.elementId === elementByScriptName(name)).length,
    errors,
    clearErrors: () => { errors.length = 0; }
  };
  return api;
}

/**
 * Every problem in a project's scripts, per element.
 *
 * Lives here rather than in the studio so that a test can ask the language directly
 * whether a project is sound, without mounting a DOM to do it.
 */
export function scriptProblems(scripts, options = {}) {
  const out = [];
  for (const s of scripts || []) {
    const { errors } = parseWaffleScript(s.script || '', options);
    if (errors.length) out.push({ id: s.id, type: s.type, errors });
  }
  return out;
}
