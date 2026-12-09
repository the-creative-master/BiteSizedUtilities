/**
 * WaffleScript — the behaviour language of Utility Studio.
 *
 * A studio where nobody writes code still has to let somebody say what a thing does.
 * WaffleScript is that: one line per instruction, parts joined by ` - `, and every
 * word in it is a word from a table below rather than a name somebody made up in the
 * middle of a sentence.
 *
 * The grammar, as specified:
 *
 *   OnButtonClick - DisplayText Hello
 *
 * A trigger, then the actions it runs. A literal argument sits after the action,
 * separated by a space or by ` - ` — both spellings are accepted, because both are
 * natural to type and neither is ambiguous.
 *
 *   OnButtonClick - AskUserForInput - SaveInputAs Input
 *   DisplayInput
 *
 * Ask, bind the answer to a name, then show it. Note where `DisplayInput` is: on its
 * own line. That is a rule and not a style. Displaying a *variable*, and displaying a
 * result on *another element*, can never share a line with anything else — a line that
 * both computes and displays is a line whose order of operations nobody can read.
 * `DisplayText Hello` is allowed inline because a literal is not a variable: there is
 * nothing to compute and nothing to look up.
 *
 *   OnButtonClick - AskUserForInput - SaveInputAs - Input1
 *   If Input1HasCharacters - AskUserForInput - SaveInputAs - Input2
 *   If Input2HasCharacters - DoFunction - Input1_Input2 - Function.Concat - SaveFunctionAs Concat
 *   DisplayResult - ResultBox
 *
 * A guard opens with `If` and gates its own line. A condition is a value name with a
 * predicate glued to the end of it — `Input1HasCharacters` — because the name comes
 * first and the question about it comes second. Operands to a function are value names
 * joined with `_`. Functions live in a `Function.` namespace and are generic: `Add`
 * does not know or care which two things it is adding, which is the whole reason
 * `Input1_Input2` is spelled out rather than baked into a function called
 * `AddTwoInputs`. A function that knows its own operands cannot be pointed at
 * different ones.
 *
 *   NameElementAs ResultBox
 *   Function.Recieve - DisplayResultOf - Concat
 *
 * The other side of the same wire. An element names itself so it can be addressed, and
 * then subscribes: when a value called `Concat` arrives, show it here. Both directions
 * work — `DisplayResult - ResultBox` pushes, `Function.Recieve` pulls — and a script
 * may use either, or both, as the one above does.
 *
 * Execution is one line at a time, in order, and every element's script is live at
 * once. A bare line under a triggered or guarded line belongs to that line's handler;
 * a bare line with nothing above it runs when the studio loads, except for
 * `Function.Recieve`, which waits.
 *
 * `Function.Recieve` keeps that spelling. It is a keyword, and keywords are not
 * corrected behind somebody's back.
 */

/** What can open a line. A table, so adding one is a one-line change and not a parser change. */
export const WFS_TRIGGERS = ['OnButtonClick', 'OnUserInput'];

/**
 * Asking Sir Waffle.
 *
 *   OnButtonClick - SirWaffle - Response_Hello! How are you? - Model: Qwen 2.5 0.5B
 *
 * Three more keywords and one rule. `SirWaffle` is who is being asked, `Response_`
 * carries the question — everything after the underscore, spaces and punctuation
 * included, because a prompt is a sentence and not a name — and `Model:` says which
 * model answers. `Model: Current` means whichever one the kitchen's own Settings has
 * chosen, so a utility keeps working when the person using it changes models.
 *
 * There is no spelling of this that reaches an API key. The models are the ones the
 * kitchen already runs on the device it is open on, and a script that could name a
 * remote endpoint would turn somebody's saved utility into a way to spend somebody
 * else's credit without them seeing it happen. `Current` or a model from the list is
 * the whole of the choice, and the refusal is in the parser where it can say why.
 */
export const WFS_AI_TARGET = 'SirWaffle';
export const WFS_AI_RESPONSE = 'Response_';
export const WFS_AI_MODEL = 'Model:';
export const WFS_AI_CURRENT = 'Current';

/**
 * Which model a `Model:` part names.
 *
 * `Current` needs no list. Anything else has to be one of the models the caller
 * handed over, matched on either the label a person reads or the id the kitchen
 * stores, because both appear in the wild and refusing one of them would be a
 * spelling test rather than a check. With no list at all there is nothing to check
 * against, so the name is passed through for the runtime to resolve — a parser that
 * guessed at a list would be a second source of truth about what exists.
 */
export function resolveAiModelSpec(spec, aiModels) {
  const text = String(spec ?? '').trim();
  if (!text) return null;
  if (text.toLowerCase() === WFS_AI_CURRENT.toLowerCase()) return { kind: 'current' };
  if (!Array.isArray(aiModels) || !aiModels.length) return { kind: 'named', spec: text };
  const want = text.toLowerCase();
  const hit = aiModels.find(m => String(m.label).toLowerCase() === want || String(m.id).toLowerCase() === want);
  return hit ? { kind: 'named', id: hit.id, label: hit.label } : null;
}

/**
 * What a condition can ask about a value. `HasCharacters` is the specified one.
 * `IsEmpty` and `IsNumber` are its obvious siblings and are additions, not spec:
 * they are here because a guard language with one predicate in it is not a language,
 * and they follow the shape the specified one already has.
 */
export const WFS_PREDICATES = ['HasCharacters', 'IsEmpty', 'IsNumber'];

/**
 * A value as a number, or null when it is not one.
 *
 * The empty case is spelled out because `Number('')` is 0, and quietly turning
 * "nothing was ever saved here" into a zero is the exact failure this language refuses
 * everywhere else: it produces an answer that looks computed. A text box left empty and
 * a number box never touched both hold nothing, and `Function.Add` on nothing is an
 * error naming the operand rather than a sum that happens to be short by one of them.
 */
const asNumber = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const text = String(v ?? '').trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
};

/**
 * The function library. Every one is generic: it takes the operands it is handed and
 * has no idea which element, variable or button they came from.
 *
 * `Add` and `Concat` are the specified ones. The rest follow the same shape and are
 * additions. A function that cannot do its job throws rather than returning something
 * that looks like an answer — `Add` on two words is an error, not `NaN`, because
 * `NaN` on screen reads like a result somebody computed.
 */
export const WFS_FUNCTIONS = {
  Add: ops => {
    const nums = ops.map(asNumber);
    if (nums.some(n => n === null)) throw new WaffleScriptError(`Function.Add needs numbers, and got ${ops.map(o => JSON.stringify(o)).join(' and ')}`);
    return nums.reduce((a, b) => a + b, 0);
  },
  Subtract: ops => {
    const nums = ops.map(asNumber);
    if (nums.length < 2 || nums.some(n => n === null)) throw new WaffleScriptError('Function.Subtract needs two numbers');
    return nums.reduce((a, b) => a - b);
  },
  Multiply: ops => {
    const nums = ops.map(asNumber);
    if (nums.some(n => n === null)) throw new WaffleScriptError('Function.Multiply needs numbers');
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
  Length: ops => String(ops[0] ?? '').length
};

export class WaffleScriptError extends Error {
  constructor(message, detail = {}) {
    super(message);
    this.name = 'WaffleScriptError';
    Object.assign(this, detail);
  }
}

/** ` - ` joins parts; a space inside a part is an argument, including one with spaces in it. */
const splitParts = line => line.split(/\s+-\s+/).map(p => p.trim()).filter(p => p !== '');

/** An argument may sit after its action, or in the part that follows it. Both are read. */
function readName(parts, i, inline) {
  if (inline) return { value: inline, next: i };
  if (i + 1 < parts.length) return { value: parts[i + 1], next: i + 1 };
  return { value: null, next: i };
}

const DISPLAY_ALONE = new Set(['DisplayInput', 'DisplayResult']);

/**
 * Parses one element's script.
 *
 * Returns the lines and everything wrong with them. A script with an error in it still
 * returns its other lines, because a studio that refuses to run anything until the last
 * comma is fixed is a studio nobody finishes anything in.
 */
export function parseWaffleScript(source, options = {}) {
  // Which models exist is the caller's business: the studio hands over the list the
  // kitchen really has, and a test hands over a small one. Keeping it out of this
  // file is what stops a second, staler copy of the model table growing here.
  const aiModels = options.aiModels || null;
  const errors = [];
  const raw = String(source ?? '').split(/\r?\n/);
  const lines = [];
  let previous = null;

  raw.forEach((text, n) => {
    const lineNo = n + 1;
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith('//')) return;

    const parts = splitParts(trimmed);
    let trigger = null;
    let guard = null;
    let at = 0;

    // A guard may sit in front of a trigger or in front of the actions themselves.
    if (/^If\s+/i.test(parts[0])) {
      const cond = parts[0].replace(/^If\s+/i, '').trim();
      const m = new RegExp(`^(.+?)(${WFS_PREDICATES.join('|')})$`).exec(cond);
      if (!m) {
        errors.push({ line: lineNo, text: trimmed, message: `"${cond}" is not a name followed by a predicate. The predicates are ${WFS_PREDICATES.join(', ')}.` });
        return;
      }
      guard = { value: m[1], predicate: m[2] };
      at = 1;
    }
    if (parts[at] && WFS_TRIGGERS.includes(parts[at])) {
      trigger = parts[at];
      at += 1;
    } else if (parts[at] && /^On[A-Z]/.test(parts[at])) {
      errors.push({ line: lineNo, text: trimmed, message: `"${parts[at]}" looks like a trigger and is not one. The triggers are ${WFS_TRIGGERS.join(', ')}.` });
      return;
    }

    const actions = [];
    // One line, one problem. A case that fails leaves `i` where it was, so without this
    // the loop walked on into the very parts it had just refused and reported each of
    // them as an unknown action on top of the explanation — three errors where only the
    // first said anything, and the other two were about text the first had already
    // accounted for.
    let failed = false;
    for (let i = at; i < parts.length && !failed; i++) {
      const [kw, ...rest] = parts[i].split(/\s+/);
      const inline = rest.join(' ') || null;
      const fail = msg => { failed = true; errors.push({ line: lineNo, text: trimmed, message: msg }); };

      switch (kw) {
        case 'DisplayText': {
          const arg = readName(parts, i, inline);
          if (!arg.value) { fail('DisplayText has nothing to display.'); break; }
          actions.push({ op: 'DisplayText', text: arg.value });
          i = arg.next;
          break;
        }
        case 'AskUserForInput':
          actions.push({ op: 'AskUserForInput' });
          break;
        case 'SaveAs':
        case 'SaveInputAs': {
          const arg = readName(parts, i, inline);
          if (!arg.value) { fail(`${kw} needs a name to save under.`); break; }
          actions.push({ op: kw, name: arg.value });
          i = arg.next;
          break;
        }
        case 'NameElementAs': {
          const arg = readName(parts, i, inline);
          if (!arg.value) { fail('NameElementAs needs a name.'); break; }
          actions.push({ op: 'NameElementAs', name: arg.value });
          i = arg.next;
          break;
        }
        case 'DoFunction': {
          const operands = readName(parts, i, inline);
          if (!operands.value) { fail('DoFunction needs the values it works on, joined with _.'); break; }
          i = operands.next;
          const fnPart = parts[i + 1];
          if (!fnPart || !fnPart.startsWith('Function.')) {
            fail(`DoFunction needs a function from the Function. namespace, and the next part is ${JSON.stringify(fnPart ?? 'nothing')}.`);
            break;
          }
          i += 1;
          const fn = fnPart.slice('Function.'.length);
          if (!(fn in WFS_FUNCTIONS)) {
            fail(`Function.${fn} is not in the library. The library is ${Object.keys(WFS_FUNCTIONS).join(', ')}.`);
            break;
          }
          const action = { op: 'DoFunction', operands: operands.value.split('_').map(o => o.trim()).filter(Boolean), fn };
          // Saving the result under a name is optional, and spells itself two ways.
          const savePart = parts[i + 1];
          if (savePart && /^SaveFunctionAs\b/.test(savePart)) {
            i += 1;
            const saveInline = savePart.replace(/^SaveFunctionAs\b\s*/, '').trim() || null;
            const arg = readName(parts, i, saveInline);
            if (!arg.value) fail('SaveFunctionAs needs a name.');
            else action.saveAs = arg.value;
            i = arg.next;
          }
          actions.push(action);
          break;
        }
        case 'DisplayResult': {
          const arg = readName(parts, i, inline);
          if (!arg.value) { fail('DisplayResult needs the element to display on.'); break; }
          actions.push({ op: 'DisplayResult', element: arg.value });
          i = arg.next;
          break;
        }
        case 'DisplayInput':
          actions.push({ op: 'DisplayInput' });
          break;
        case 'Function.Recieve': {
          // Three parts, always: the receive, what to do with it, and the name to wait
          // for. None of them is optional and none of them is an argument to the last.
          const sub = parts[i + 1];
          if (sub !== 'DisplayResultOf') { fail(`Function.Recieve is followed by DisplayResultOf, and this is followed by ${JSON.stringify(sub ?? 'nothing')}.`); break; }
          const wanted = parts[i + 2];
          if (!wanted) { fail('DisplayResultOf needs the name of the value to wait for.'); break; }
          actions.push({ op: 'Function.Recieve', value: wanted });
          i += 2;
          break;
        }
        case WFS_AI_TARGET: {
          // The two parts that follow are read whole rather than through the keyword
          // split above, because both of them carry spaces: a prompt is a sentence and
          // a model label is three words. Splitting either on whitespace would leave the
          // parser holding "Response_Hello!" and wondering where the question went.
          const promptPart = parts[i + 1];
          if (!promptPart || !promptPart.startsWith(WFS_AI_RESPONSE)) {
            fail(`${WFS_AI_TARGET} is followed by ${WFS_AI_RESPONSE} and the question, and this is followed by ${JSON.stringify(promptPart ?? 'nothing')}.`);
            break;
          }
          const prompt = promptPart.slice(WFS_AI_RESPONSE.length).trim();
          if (!prompt) { fail(`${WFS_AI_RESPONSE} has no question after it. Write what to ask, in full sentences if you like.`); break; }
          i += 1;
          const action = { op: WFS_AI_TARGET, prompt };
          const modelPart = parts[i + 1];
          if (modelPart && modelPart.toLowerCase().startsWith(WFS_AI_MODEL.toLowerCase())) {
            i += 1;
            const spec = modelPart.slice(WFS_AI_MODEL.length).trim();
            const resolved = resolveAiModelSpec(spec, aiModels);
            if (!resolved) {
              const list = Array.isArray(aiModels) && aiModels.length
                ? aiModels.map(m => m.label).join(', ')
                : 'the models this kitchen has';
              fail(`${WFS_AI_MODEL} ${JSON.stringify(spec)} is not a model here. Write ${WFS_AI_MODEL} ${WFS_AI_CURRENT} for whichever one Settings has chosen, or name one of: ${list}. Sir Waffle answers on this device — there is no key to give it and no address to point it at, and that is deliberate.`);
              break;
            }
            action.model = resolved;
          } else if (modelPart) {
            fail(`${WFS_AI_TARGET} takes ${WFS_AI_RESPONSE} the question and then ${WFS_AI_MODEL} which model answers, and ${JSON.stringify(modelPart)} is neither.`);
            break;
          } else {
            // No Model: part is not an error. The kitchen already has one chosen.
            action.model = { kind: 'current' };
          }
          actions.push(action);
          break;
        }
        default:
          fail(`"${kw}" is not an action this language has.`);
      }
    }

    // The rule about displays, enforced where it can be explained rather than at
    // runtime where it can only fail.
    for (const a of actions) {
      if (DISPLAY_ALONE.has(a.op) && actions.length > 1) {
        errors.push({
          line: lineNo, text: trimmed,
          message: `${a.op} has to be alone on its line. Displaying a variable, or displaying a result on another element, cannot share a line with the actions that produce it — a line that does both does not read in any order.`
        });
      }
    }

    if (!actions.length && !errors.some(e => e.line === lineNo)) {
      errors.push({ line: lineNo, text: trimmed, message: 'This line does not do anything.' });
      return;
    }
    if (errors.some(e => e.line === lineNo)) return;

    /*
      A line with no trigger of its own belongs to the handler the nearest triggered
      line above it opened — whether it is bare or guarded. That is what makes the
      three `If` lines under a click part of that click rather than something the
      studio runs once at load, and it is what makes `Function.Recieve` under a
      `NameElementAs` a subscription instead: the line above it opened no handler, so
      it is its own thing and it waits.
    */
    const attaches = !trigger && previous !== null && previous.trigger !== null;
    const record = { line: lineNo, text: trimmed, trigger, guard, actions, attachesTo: attaches ? previous : null };
    if (attaches) previous.attached.push(record);
    else { lines.push(record); record.attached = []; previous = record; }
  });

  return { lines, errors };
}

/**
 * Runs a whole project: every element's script, one shared pool of named values.
 *
 * Values are shared because that is the only way an element can hand a result to a
 * different element, which is what `SaveFunctionAs` and `Function.Recieve` are for.
 * A per-element scope would make the two halves of that wire unable to see each other.
 */
export function createWaffleRuntime(options = {}) {
  const askUser = options.askUser || (async () => '');
  const values = new Map();
  const watchers = new Map();
  const elements = new Map();
  const byName = new Map();
  const errors = [];
  let lastResult;
  let lastInput;

  /** Binds a name and tells everyone waiting for it. */
  function set(name, value) {
    values.set(name, value);
    for (const fn of watchers.get(name) || []) {
      try { fn(value); } catch (err) { errors.push({ message: String(err && err.message || err), where: `watching ${name}` }); }
    }
  }

  function lookUp(ref, where) {
    if (!values.has(ref)) {
      errors.push({ message: `"${ref}" has no value. A name has to be saved before it can be used.`, where });
      return null;
    }
    return values.get(ref);
  }

  function showText(el, text) {
    el.text = text === null || text === undefined ? '' : String(text);
    if (options.onDisplay) options.onDisplay(el.id, el.text);
  }

  function elementByName(name, where) {
    const el = byName.get(name);
    if (!el) errors.push({ message: `There is no element called "${name}". An element is addressed by the name its own NameElementAs gives it.`, where });
    return el || null;
  }

  function guardHolds(guard, where) {
    if (!guard) return true;
    const value = values.get(guard.value);
    const test = {
      HasCharacters: v => typeof v === 'string' ? v.length > 0 : v !== null && v !== undefined && String(v).length > 0,
      IsEmpty: v => v === null || v === undefined || v === '',
      IsNumber: v => asNumber(v) !== null
    }[guard.predicate];
    // A guard on a name that was never saved is false rather than an error: asking
    // whether something that does not exist has characters in it has a true answer.
    if (value === undefined) return guard.predicate === 'IsEmpty';
    return test(value);
  }

  /** Runs one line's actions, in order, stopping at the first one that cannot run. */
  async function runActions(el, record) {
    for (const a of record.actions) {
      const where = `${el.id} line ${record.line}`;
      switch (a.op) {
        case 'DisplayText':
          showText(el, a.text);
          break;
        case 'AskUserForInput': {
          const answer = await askUser({ elementId: el.id, line: record.line });
          lastInput = answer === null || answer === undefined ? '' : String(answer);
          el.value = lastInput;
          break;
        }
        case 'SaveInputAs':
          if (lastInput === undefined) { errors.push({ message: 'SaveInputAs has no input to save. AskUserForInput comes first.', where }); return; }
          set(a.name, lastInput);
          break;
        case 'SaveAs':
          set(a.name, el.value === undefined ? el.text : el.value);
          break;
        case 'NameElementAs':
          byName.set(a.name, el);
          el.name = a.name;
          break;
        case 'DoFunction': {
          const operands = a.operands.map(ref => lookUp(ref, where));
          if (operands.some(o => o === null)) return;
          try {
            const result = WFS_FUNCTIONS[a.fn](operands);
            lastResult = result;
            if (a.saveAs) set(a.saveAs, result);
          } catch (err) {
            errors.push({ message: String(err && err.message || err), where });
            return;
          }
          break;
        }
        case WFS_AI_TARGET: {
          // The runtime does not know how to reach a model and never imports anything
          // that does. It is handed a function or it is not, and a script that asks
          // without one gets told rather than silently doing nothing — a line that
          // looks like it ran is worse than an error, because there is nothing to fix.
          if (typeof options.askSirWaffle !== 'function') {
            errors.push({
              message: `SirWaffle was asked something and this runtime has no way to answer. Nothing was sent anywhere: the question stays on the page until a host for it exists.`,
              where
            });
            return;
          }
          try {
            const answer = await options.askSirWaffle({
              prompt: a.prompt,
              model: a.model,
              elementId: el.id,
              line: record.line,
              onStatus: typeof options.onAiStatus === 'function' ? options.onAiStatus : null
            });
            lastResult = answer === null || answer === undefined ? '' : String(answer);
            // The element that asked is the element that answers. It also becomes the
            // last result, so a following `DisplayResult - SomeBox` can route the same
            // answer somewhere else — one behaviour, and the other is already a keyword.
            showText(el, lastResult);
          } catch (err) {
            errors.push({ message: String(err && err.message || err), where });
            return;
          }
          break;
        }
        case 'DisplayResult': {
          if (lastResult === undefined) {
            // Nothing computed a result, so there is nothing to display. Blanking the
            // element would look like an answer that happened to be empty.
            errors.push({ message: 'DisplayResult has no result to display. A DoFunction has to run first, and its guard has to hold.', where });
            break;
          }
          const target = elementByName(a.element, where);
          if (target) showText(target, lastResult);
          break;
        }
        case 'DisplayInput':
          showText(el, lastInput);
          break;
        case 'Function.Recieve': {
          const name = a.value;
          const list = watchers.get(name) || [];
          list.push(value => showText(el, value));
          watchers.set(name, list);
          // If it already exists, this is not a wait: show what is there.
          if (values.has(name)) showText(el, values.get(name));
          break;
        }
        default:
          errors.push({ message: `"${a.op}" parsed but cannot run, which is a bug in the interpreter rather than in the script.`, where });
      }
    }
    // A line's continuations run after it, and only if it ran.
    for (const child of record.attached || []) {
      if (guardHolds(child.guard, `${el.id} line ${child.line}`)) await runActions(el, child);
    }
  }

  /** Loads one element: parses it, takes its name, and runs whatever runs at load. */
  function loadElement(element) {
    const el = {
      id: element.id,
      type: element.type || 'Element',
      props: element.props || {},
      value: element.value,
      text: element.text === undefined ? (element.props && element.props.text) || '' : element.text,
      name: null,
      script: element.script || ''
    };
    // The same model list the editor was given, so a name that was fine on the way in
    // is still fine on the way through. Parsing here without it would accept anything
    // and leave the refusal to the moment the button is pressed.
    const parsed = parseWaffleScript(el.script, { aiModels: options.aiModels || null });
    el.lines = parsed.lines;
    for (const e of parsed.errors) errors.push({ ...e, elementId: el.id, where: `${el.id} line ${e.line}` });
    elements.set(el.id, el);

    // Names first, and from every element, so a script that pushes to `ResultBox`
    // works whichever order the two were loaded in.
    for (const record of walk(el.lines)) {
      for (const a of record.actions) if (a.op === 'NameElementAs') { el.name = a.name; byName.set(a.name, el); }
    }
    return el;
  }

  const walk = lines => lines.flatMap(l => [l, ...walk(l.attached || [])]);

  /** Loads a whole project and runs every element's load-time lines. */
  async function load(project) {
    for (const element of project.elements || []) loadElement(element);
    for (const el of elements.values()) {
      for (const record of el.lines) {
        if (record.trigger) continue;                     // waits for its trigger
        if (!guardHolds(record.guard, `${el.id} line ${record.line}`)) continue;
        await runActions(el, record);
      }
    }
    return api;
  }

  /** Fires one trigger on one element. Every other element stays armed. */
  async function fire(elementId, trigger) {
    const el = elements.get(elementId);
    if (!el) throw new WaffleScriptError(`There is no element with the id "${elementId}"`);
    if (!WFS_TRIGGERS.includes(trigger)) throw new WaffleScriptError(`"${trigger}" is not a trigger. The triggers are ${WFS_TRIGGERS.join(', ')}.`);
    for (const record of el.lines) {
      if (record.trigger !== trigger) continue;
      await runActions(el, record);
    }
    return api;
  }

  const api = {
    load,
    loadElement,
    fire,
    /** What a name holds right now, or undefined if nothing saved it. */
    valueOf: name => values.get(name),
    names: () => [...values.keys()],
    textOf: id => (elements.get(id) || {}).text,
    /**
     * What the user has typed into an element right now. The studio calls this as they
     * type; `SaveAs` reads it, which is how a box hands its contents to a script
     * without the script having to go and look.
     */
    setValue: (id, value) => {
      const el = elements.get(id);
      if (el) el.value = value === null || value === undefined ? '' : String(value);
    },
    nameOf: id => (elements.get(id) || {}).name,
    elementIdByName: name => (byName.get(name) || {}).id,
    /** How many elements are waiting on a name — the pull half of the wire. */
    waitingOn: name => (watchers.get(name) || []).length,
    errors,
    clearErrors: () => { errors.length = 0; }
  };
  return api;
}
