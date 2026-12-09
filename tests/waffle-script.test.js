// WaffleScript, tested against the scripts it was specified with.
//
// Every program in here was written out by hand as an example of what the language has
// to do, and is reproduced character for character — including the two spellings of
// `SaveInputAs` and the spelling of `Function.Recieve`. If the interpreter disagrees
// with one of these, the interpreter is what is wrong.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWaffleScript, createWaffleRuntime, WFS_TRIGGERS, WFS_PREDICATES, WFS_FUNCTIONS, WaffleScriptError
} from '../waffle-script.js';

/** A runtime whose prompts answer from a queue, so no test ever waits on a person. */
function studio(elements = [], answers = [], options = {}) {
  const asked = [];
  const shown = [];
  const aiAsked = [];
  const queue = [...answers];
  const rt = createWaffleRuntime({
    askUser: async ({ elementId }) => { asked.push(elementId); return queue.length ? queue.shift() : ''; },
    onDisplay: (id, text) => shown.push([id, text]),
    aiModels: options.aiModels || null,
    // Left out entirely unless a test asks for it. "There is nothing here that can
    // answer" is a case the language has to handle honestly, and a default reply would
    // be the thing hiding it.
    ...('askSirWaffle' in options
      ? { askSirWaffle: async o => { aiAsked.push(o); return options.askSirWaffle(o); } }
      : {}),
    ...(options.onAiStatus ? { onAiStatus: options.onAiStatus } : {})
  });
  return { rt, asked, shown, aiAsked, load: () => rt.load({ elements }) };
}

/* ---------------------------------------------------------- the first example */

const HELLO = 'OnButtonClick - DisplayText Hello';

test('a button says hello when it is clicked, and not before', async () => {
  const s = studio([{ id: 'btn', type: 'Button', script: HELLO }]);
  await s.load();
  assert.equal(s.rt.textOf('btn'), '', 'nothing has been clicked yet');
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('btn'), 'Hello');
  assert.deepEqual(s.shown, [['btn', 'Hello']], 'and the element was told, which is how the studio repaints it');
});

test('a literal keeps its spaces, because a space is not a part separator', async () => {
  const s = studio([{ id: 'btn', type: 'Button', script: 'OnButtonClick - DisplayText Hello there you' }]);
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('btn'), 'Hello there you');
});

/* --------------------------------------------------------- the second example */

const ASK = `OnButtonClick - AskUserForInput - SaveInputAs Input
DisplayInput`;

test('a button displays what the user says, and the display is on its own line', async () => {
  const s = studio([{ id: 'btn', type: 'Button', script: ASK }], ['waffle']);
  await s.load();
  assert.equal(s.rt.textOf('btn'), '', 'loading the project displayed nothing');
  assert.equal(s.asked.length, 0, 'and asked nobody anything');
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('btn'), 'waffle', 'the answer the user gave is what shows');
  assert.deepEqual(s.asked, ['btn'], 'asked exactly once');
  assert.equal(s.rt.valueOf('Input'), 'waffle', 'and saved under the name the script gave it');
});

test('DisplayInput belongs to the click above it, not to load time', () => {
  const { lines } = parseWaffleScript(ASK);
  assert.equal(lines.length, 1, 'two source lines, one handler');
  assert.equal(lines[0].trigger, 'OnButtonClick');
  assert.equal(lines[0].attached.length, 1, 'with the display hanging off it');
  assert.equal(lines[0].attached[0].actions[0].op, 'DisplayInput');
});

/* ---------------------------------------------------------- the third example */

const CONCAT_BUTTON = `OnButtonClick - AskUserForInput - SaveInputAs - Input1
If Input1HasCharacters - AskUserForInput - SaveInputAs - Input2
If Input2HasCharacters - DoFunction - Input1_Input2 - Function.Concat - SaveFunctionAs Concat
DisplayResult - ResultBox`;

const RESULT_BOX = `NameElementAs ResultBox
Function.Recieve - DisplayResultOf - Concat`;

const CONCAT_PROJECT = [
  { id: 'btn', type: 'Button', script: CONCAT_BUTTON },
  { id: 'box', type: 'Text', script: RESULT_BOX }
];

test('two things the user says are concatenated onto another element', async () => {
  const s = studio(CONCAT_PROJECT, ['wa', 'ffle']);
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('box'), 'waffle', 'the two answers, joined, on the element the script named');
  assert.equal(s.rt.valueOf('Concat'), 'waffle', 'saved under the name it was given');
  assert.equal(s.rt.nameOf('box'), 'ResultBox', 'which is the name its own script gave it');
  assert.deepEqual(s.asked, ['btn', 'btn'], 'both asks came from the button, one after the other');
});

test('the four lines of the concat button are one handler, guards and all', () => {
  const { lines, errors } = parseWaffleScript(CONCAT_BUTTON);
  assert.deepEqual(errors, []);
  assert.equal(lines.length, 1, 'only the first line opens with a trigger');
  assert.equal(lines[0].attached.length, 3, 'so the three below it belong to the click');
  assert.deepEqual(lines[0].attached.map(l => l.guard && l.guard.predicate),
    ['HasCharacters', 'HasCharacters', null], 'two guards, then the display that is gated by neither');
});

test('the order the elements load in does not matter, because names are collected first', async () => {
  const s = studio([...CONCAT_PROJECT].reverse(), ['a', 'b']);
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('box'), 'ab');
});

test('a guard that does not hold stops its own line and nothing above or below it', async () => {
  // The first answer is empty, so Input1 has no characters and the second ask never
  // happens — which is the entire reason the guard is in the script.
  const s = studio(CONCAT_PROJECT, ['']);
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.deepEqual(s.asked, ['btn'], 'one ask, not two');
  assert.equal(s.rt.valueOf('Input1'), '', 'the empty answer was still saved');
  assert.equal(s.rt.valueOf('Input2'), undefined, 'the second name was never saved');
  assert.equal(s.rt.valueOf('Concat'), undefined, 'so nothing was concatenated');
  assert.equal(s.rt.textOf('box'), '', 'and the result box was left alone rather than blanked');
  assert.ok(s.rt.errors.some(e => /DisplayResult has no result/.test(e.message)),
    'which is reported: a display that silently does nothing is indistinguishable from a bug');
});

test('the second guard holds the concat back on its own', async () => {
  const s = studio(CONCAT_PROJECT, ['something', '']);
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.deepEqual(s.asked, ['btn', 'btn'], 'both asks happened, because the first guard held');
  assert.equal(s.rt.valueOf('Concat'), undefined, 'but the concat did not, because the second did not');
});

test('Function.Recieve is a subscription: it shows a value that arrives later, and then the next one', async () => {
  const s = studio([...CONCAT_PROJECT].reverse(), ['one', 'two', 'three', 'four']);
  await s.load();
  assert.equal(s.rt.waitingOn('Concat'), 1, 'the box is waiting on the name before anything produces it');
  assert.equal(s.rt.textOf('box'), '', 'and shows nothing yet');
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('box'), 'onetwo');
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('box'), 'threefour', 'a second run replaces the first rather than adding to it');
});

/* ------------------------------------------------- the addition calculator */

const ADDITION = [
  { id: 'n1', type: 'NumberBox', script: 'OnUserInput - SaveAs Input1' },
  { id: 'n2', type: 'NumberBox', script: 'OnUserInput - SaveAs Input2' },
  {
    id: 'add', type: 'Button',
    script: `OnButtonClick - DoFunction - Input1_Input2 - Function.Add - SaveFunctionAs Add
DisplayResult - ResultButton`
  },
  { id: 'out', type: 'Text', script: 'NameElementAs ResultButton\nFunction.Recieve - DisplayResultOf - Add' }
];

test('the addition calculator adds two boxes and shows it on a third element', async () => {
  const s = studio(ADDITION);
  await s.load();
  // The user types into each box; the studio records it and the box's own trigger fires.
  s.rt.setValue('n1', '2');
  await s.rt.fire('n1', 'OnUserInput');
  s.rt.setValue('n2', '3');
  await s.rt.fire('n2', 'OnUserInput');
  assert.equal(s.rt.valueOf('Input1'), '2', 'each box saved what was in it');
  await s.rt.fire('add', 'OnButtonClick');
  assert.equal(s.rt.textOf('out'), '5');
  assert.equal(s.rt.valueOf('Add'), 5, 'and the result is a number, not the string "23"');
});

test('Function.Add refuses two words instead of returning NaN', async () => {
  const s = studio([
    { id: 'a', type: 'NumberBox', script: 'OnUserInput - SaveAs X' },
    { id: 'b', type: 'NumberBox', script: 'OnUserInput - SaveAs Y' },
    { id: 'go', type: 'Button', script: 'OnButtonClick - DoFunction - X_Y - Function.Add - SaveFunctionAs Sum' }
  ]);
  await s.load();
  s.rt.setValue('a', 'two');
  await s.rt.fire('a', 'OnUserInput');
  s.rt.setValue('b', 'three');
  await s.rt.fire('b', 'OnUserInput');
  await s.rt.fire('go', 'OnButtonClick');
  assert.equal(s.rt.valueOf('Sum'), undefined, 'nothing was saved');
  assert.ok(s.rt.errors.some(e => /Function\.Add needs numbers/.test(e.message)),
    'and the script is told why in words, rather than being handed NaN to display');
});

/* ------------------------------------------------------------- the language */

test('displaying a variable cannot share a line with the actions that produce it', () => {
  const bad = parseWaffleScript('OnButtonClick - AskUserForInput - SaveInputAs Input - DisplayInput');
  assert.equal(bad.lines.length, 0, 'the line is refused rather than partly run');
  assert.ok(bad.errors.some(e => /alone on its line/.test(e.message)), 'and the reason given is the rule');

  const alsoBad = parseWaffleScript('OnButtonClick - DoFunction - A_B - Function.Concat - SaveFunctionAs C - DisplayResult - Box');
  assert.ok(alsoBad.errors.some(e => /alone on its line/.test(e.message)),
    'the same goes for pushing a result onto another element');

  assert.deepEqual(parseWaffleScript(HELLO).errors, [],
    'DisplayText with a literal is not a variable, and may stay inline');
  assert.deepEqual(parseWaffleScript('Function.Recieve - DisplayResultOf - Concat').errors, [],
    'and DisplayResultOf is part of the subscription, so it stays on that line');
});

test('both spellings of a saved name parse to the same thing', () => {
  const a = parseWaffleScript('OnButtonClick - AskUserForInput - SaveInputAs Input1').lines[0].actions;
  const b = parseWaffleScript('OnButtonClick - AskUserForInput - SaveInputAs - Input1').lines[0].actions;
  assert.deepEqual(a, b, 'a space and a dash introduce an argument the same way');
});

test('a condition is a name with a predicate glued to the end of it', () => {
  const { lines, errors } = parseWaffleScript('If Input1HasCharacters - DisplayText yes');
  assert.deepEqual(errors, []);
  assert.deepEqual(lines[0].guard, { value: 'Input1', predicate: 'HasCharacters' });

  const bad = parseWaffleScript('If Input1 Is Funny - DisplayText yes');
  assert.ok(bad.errors.some(e => /not a name followed by a predicate/.test(e.message)
    && e.message.includes(WFS_PREDICATES.join(', '))),
    'and a predicate outside the table is refused with the table named in the error');
  assert.ok(WFS_PREDICATES.includes('HasCharacters'), 'HasCharacters is the specified one');
});

test('a function is generic and comes from a namespace, never bespoke', () => {
  const { errors } = parseWaffleScript('OnButtonClick - DoFunction - Input1_Input2 - Function.AddTwoInputs - SaveFunctionAs X');
  assert.ok(errors.some(e => /not in the library/.test(e.message)),
    'a function with its operands baked into its name does not exist');
  assert.ok(errors.some(e => e.message.includes('Concat') && e.message.includes('Add')),
    'and the error lists the ones that do, so the next line is easy to write');
  assert.ok(!('AddTwoInputs' in WFS_FUNCTIONS));
  assert.ok('Add' in WFS_FUNCTIONS && 'Concat' in WFS_FUNCTIONS, 'the two specified ones are there');
  assert.deepEqual(WFS_FUNCTIONS.Concat(['a', 'b', 'c']), 'abc', 'and Concat takes as many operands as it is given');
  assert.deepEqual(WFS_FUNCTIONS.Add(['2', 3]), 5, 'Add coerces, because a box hands over a string');
});

test('a trigger outside the table is refused with the table named', () => {
  const { errors } = parseWaffleScript('OnButtonHover - DisplayText Hello');
  assert.ok(errors.some(e => /looks like a trigger and is not one/.test(e.message)
    && e.message.includes(WFS_TRIGGERS.join(', '))));
  assert.deepEqual(WFS_TRIGGERS, ['OnButtonClick', 'OnUserInput'], 'two triggers, both of them specified');
});

test('an action this language does not have says so', () => {
  const { errors } = parseWaffleScript('OnButtonClick - MakeCoffee');
  assert.ok(errors.some(e => /not an action this language has/.test(e.message)));
});

test('a script with one broken line still gives up its other lines', () => {
  const { lines, errors } = parseWaffleScript(`OnButtonClick - DisplayText Hello
OnButtonHover - DisplayText no
OnUserInput - SaveAs Name`);
  assert.equal(lines.length, 2, 'the two good lines parsed');
  assert.equal(errors.length, 1, 'the bad one is reported once, with its line number');
  assert.equal(errors[0].line, 2);
});

test('a comment line and a blank line are neither', () => {
  const { lines, errors } = parseWaffleScript('// what this button does\nOnButtonClick - DisplayText Hello\n\n');
  assert.equal(lines.length, 1);
  assert.deepEqual(errors, []);
});

test('using a name nothing ever saved is an error rather than an empty string', async () => {
  const s = studio([{ id: 'go', type: 'Button', script: 'OnButtonClick - DoFunction - Never_Saved - Function.Concat - SaveFunctionAs Out' }]);
  await s.load();
  await s.rt.fire('go', 'OnButtonClick');
  assert.equal(s.rt.valueOf('Out'), undefined);
  assert.ok(s.rt.errors.some(e => /has no value/.test(e.message) && e.message.includes('Never')));
});

test('firing something that is not a trigger, on something that is not an element, throws', async () => {
  const s = studio([{ id: 'go', type: 'Button', script: HELLO }]);
  await s.load();
  await assert.rejects(() => s.rt.fire('go', 'OnButtonHover'), WaffleScriptError);
  await assert.rejects(() => s.rt.fire('nope', 'OnButtonClick'), WaffleScriptError);
});

test('every element is armed at once, and one click only runs the script of what was clicked', async () => {
  const s = studio([
    { id: 'a', type: 'Button', script: 'OnButtonClick - DisplayText A' },
    { id: 'b', type: 'Button', script: 'OnButtonClick - DisplayText B' }
  ]);
  await s.load();
  await s.rt.fire('a', 'OnButtonClick');
  assert.equal(s.rt.textOf('a'), 'A');
  assert.equal(s.rt.textOf('b'), '', 'the other button did not run, it is only armed');
  await s.rt.fire('b', 'OnButtonClick');
  assert.equal(s.rt.textOf('b'), 'B');
  assert.equal(s.rt.textOf('a'), 'A', 'and the first one kept what it was showing');
});

/* ---------------------------------------------------------- asking Sir Waffle */

/**
 * A small stand-in for the kitchen's model table. The real one is read out of the
 * kitchen, and the parser is handed whichever list its caller has — that is the whole
 * reason it takes one, so a second copy of the table cannot grow in this file.
 */
const AI_MODELS = [
  { id: 'qwen2.5-0.5b', label: 'Qwen 2.5 0.5B' },
  { id: 'smollm2-135m', label: 'SmolLM2 135M' }
];

/**
 * The line as it was specified, character for character, including the two spaces in
 * the model's name and the punctuation in the question. Those spaces are why the parts
 * after `SirWaffle` are read whole instead of being split on whitespace like every
 * other keyword's argument: a prompt is a sentence and a model label is three words.
 */
const ASK_HELLO = 'OnButtonClick - SirWaffle - Response_Hello! How are you? - Model: Qwen 2.5 0.5B';

test('the specified SirWaffle line parses, question and model and all', () => {
  const { lines, errors } = parseWaffleScript(ASK_HELLO, { aiModels: AI_MODELS });
  assert.deepEqual(errors, [], 'nothing about it is wrong');
  assert.equal(lines.length, 1, 'and it is one instruction, not four');
  assert.deepEqual(lines[0].actions, [{
    op: 'SirWaffle',
    prompt: 'Hello! How are you?',
    model: { kind: 'named', id: 'qwen2.5-0.5b', label: 'Qwen 2.5 0.5B' }
  }], 'the question kept its spaces and its punctuation, and the label resolved to a model');
  assert.equal(lines[0].trigger, 'OnButtonClick', 'under the trigger that opened it');
});

test('Model: Current means whichever model the kitchen is using, and is also the default', () => {
  const explicit = parseWaffleScript('OnButtonClick - SirWaffle - Response_Hi - Model: Current', { aiModels: AI_MODELS });
  assert.deepEqual(explicit.errors, []);
  assert.deepEqual(explicit.lines[0].actions[0].model, { kind: 'current' }, 'spelled out');

  const omitted = parseWaffleScript('OnButtonClick - SirWaffle - Response_Hi there', { aiModels: AI_MODELS });
  assert.deepEqual(omitted.errors, [], 'leaving the model out is not an error');
  assert.deepEqual(omitted.lines[0].actions[0].model, { kind: 'current' },
    'and means the same thing, because the kitchen already has one chosen');
  assert.equal(omitted.lines[0].actions[0].prompt, 'Hi there', 'the question kept its space');
});

test('a model can be named by the id the kitchen stores as well as the label a person reads', () => {
  const { lines, errors } = parseWaffleScript('OnButtonClick - SirWaffle - Response_Hi - Model: smollm2-135m', { aiModels: AI_MODELS });
  assert.deepEqual(errors, []);
  assert.deepEqual(lines[0].actions[0].model, { kind: 'named', id: 'smollm2-135m', label: 'SmolLM2 135M' },
    'both spellings appear in the wild, and refusing one of them would be a spelling test rather than a check');
});

test('a model that is not there is refused, and the refusal says what to write instead', () => {
  const { errors } = parseWaffleScript('OnButtonClick - SirWaffle - Response_Hi - Model: Qwen 9 9B', { aiModels: AI_MODELS });
  assert.equal(errors.length, 1, 'one line, one problem');
  const m = errors[0].message;
  assert.match(m, /Qwen 9 9B/, 'it names what was written');
  assert.match(m, /Model: Current/, 'it says the spelling that always works');
  assert.match(m, /Qwen 2\.5 0\.5B, SmolLM2 135M/, 'and it lists the ones that do exist, read out of the caller\u2019s list');
  assert.match(m, /no key to give it and no address to point it at/, 'and it says why there is nothing else to try');
});

test('an API key is not a model, and is refused in the same words rather than a special case', () => {
  for (const attempt of ['sk-live-4eC39HqLyjWDarjtT1zdp7dc', 'Bearer abc123', 'https://api.example.com/v1']) {
    const { errors } = parseWaffleScript(`OnButtonClick - SirWaffle - Response_Hi - Model: ${attempt}`, { aiModels: AI_MODELS });
    assert.equal(errors.length, 1, `${attempt} is refused`);
    assert.match(errors[0].message, /is not a model here/, 'as a model that does not exist, which is what it is');
  }
});

test('Response_ with no question, and SirWaffle with no Response_, both say what is missing', () => {
  const empty = parseWaffleScript('OnButtonClick - SirWaffle - Response_', { aiModels: AI_MODELS });
  assert.equal(empty.errors.length, 1);
  assert.match(empty.errors[0].message, /has no question after it/, 'the keyword alone asks nothing');

  const missing = parseWaffleScript('OnButtonClick - SirWaffle - DisplayText Hi', { aiModels: AI_MODELS });
  assert.equal(missing.errors.length, 1);
  assert.match(missing.errors[0].message, /is followed by Response_/, 'and the part after SirWaffle is named');
});

test('a question containing " - " is refused rather than silently truncated', () => {
  // The parts of a line are joined by " - ", so a prompt with one in it arrives as two
  // parts and the second is not a Model: part. Cutting the question short at the dash
  // would ask something nobody wrote, which is worse than an error.
  const { errors } = parseWaffleScript('OnButtonClick - SirWaffle - Response_What is this - really - Model: Current', { aiModels: AI_MODELS });
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /is neither/, 'the extra part is named and refused');
});

test('the runtime asks, and the answer goes on the element that asked', async () => {
  const s = studio(
    [{ id: 'btn', type: 'Button', script: ASK_HELLO }],
    [],
    { aiModels: AI_MODELS, askSirWaffle: () => 'Hello! I am well.' }
  );
  await s.load();
  assert.deepEqual(s.shown, [], 'nothing has been asked yet');
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.aiAsked.length, 1, 'the question was asked once');
  assert.equal(s.aiAsked[0].prompt, 'Hello! How are you?', 'word for word');
  assert.deepEqual(s.aiAsked[0].model, { kind: 'named', id: 'qwen2.5-0.5b', label: 'Qwen 2.5 0.5B' }, 'of the model that was named');
  assert.equal(s.aiAsked[0].elementId, 'btn', 'and the runtime says who asked');
  assert.equal(s.rt.textOf('btn'), 'Hello! I am well.', 'the element that asked is the element that answers');
  assert.deepEqual(s.rt.errors, [], 'with nothing to complain about');
});

test('the answer is also the last result, so the next line can route it somewhere else', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', script: 'OnButtonClick - SirWaffle - Response_Hi - Model: Current\nDisplayResult - Out' },
    { id: 'out', type: 'Box', script: 'NameElementAs Out' }
  ], [], { aiModels: AI_MODELS, askSirWaffle: () => 'Hello there.' });
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.deepEqual(s.shown, [['btn', 'Hello there.'], ['out', 'Hello there.']],
    'shown where it was asked, and then routed by a keyword that already existed');
});

test('a runtime with no host for it says so, and sends nothing anywhere', async () => {
  const s = studio([{ id: 'btn', type: 'Button', script: ASK_HELLO }], [], { aiModels: AI_MODELS });
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('btn'), '', 'the element is left as it was rather than blanked or guessed at');
  assert.equal(s.rt.errors.length, 1, 'and the line is reported');
  assert.match(s.rt.errors[0].message, /no way to answer/, 'as a missing host');
  assert.match(s.rt.errors[0].message, /Nothing was sent anywhere/, 'which is the part that matters: no question left the page');
});

test('an answer that fails arrives as the reason it failed', async () => {
  const s = studio([{ id: 'btn', type: 'Button', script: ASK_HELLO }], [], {
    aiModels: AI_MODELS,
    askSirWaffle: () => { throw new Error('Qwen 2.5 0.5B would not load on this device.'); }
  });
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.errors.length, 1);
  assert.match(s.rt.errors[0].message, /would not load on this device/,
    'the reason the host gave, not a generic failure — a model that will not load is a fact about the device');
  assert.equal(s.rt.textOf('btn'), '', 'and nothing was shown');
});

test('the status hook is handed on, because a model that has to download first is not instant', async () => {
  const seen = [];
  const s = studio([{ id: 'btn', type: 'Button', script: ASK_HELLO }], [], {
    aiModels: AI_MODELS,
    askSirWaffle: o => { o.onStatus({ state: 'loading', detail: 'starting' }); return 'Hi.'; },
    onAiStatus: payload => seen.push(payload)
  });
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.deepEqual(seen, [{ state: 'loading', detail: 'starting' }], 'the host can report progress through the runtime');
});

test('nothing is not zero, and adding it says so', async () => {
  // `Number('')` is 0, which made an operand nobody ever saved add as a zero and hand
  // back a sum that looked computed. The refusal is the whole point of the language's
  // rule about functions: an answer that looks like an answer is worse than an error.
  const s = studio([
    { id: 'btn', type: 'Button', script: 'OnButtonClick - DoFunction - A_B - Function.Add\nDisplayResult - Out' },
    { id: 'out', type: 'Box', script: 'NameElementAs Out' }
  ]);
  await s.load();
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.errors.length, 2, 'neither name was ever saved, and each missing one is reported rather than only the first');
  assert.match(s.rt.errors[0].message, /has no value/, 'and the complaint is about the missing name, not about arithmetic');
  assert.equal(s.shown.length, 0, 'so nothing was displayed: a half-computed sum is not shown as a whole one');

  // Saved, but empty: a text box nobody typed into. Also not a zero.
  const s3 = studio([{ id: 'btn', type: 'Button', script: 'OnButtonClick - SaveAs Blank\nDoFunction - Blank_Blank - Function.Add' }]);
  await s3.load();
  await s3.rt.fire('btn', 'OnButtonClick');
  assert.equal(s3.rt.errors.length, 1, 'an empty value reached the function');
  assert.match(s3.rt.errors[0].message, /needs numbers/, 'and was refused as one');

  // IsNumber agrees with Add, because both ask the same question.
  const s4 = studio([{ id: 'btn', type: 'Button', script: 'OnButtonClick - SaveAs Blank\nIf BlankIsNumber - DisplayText it is a number' }]);
  await s4.load();
  await s4.rt.fire('btn', 'OnButtonClick');
  assert.equal(s4.rt.textOf('btn'), '', 'nothing saved is not a number, so the guarded line did not run');
});

test('a number that is a number still works, in every spelling a box can hold one', async () => {
  const s = studio([{ id: 'btn', type: 'Button', script: 'OnButtonClick - SaveAs A\nSaveAs B\nDoFunction - A_B - Function.Add\nDisplayResult - Out' },
    { id: 'out', type: 'Box', script: 'NameElementAs Out' }]);
  await s.load();
  s.rt.setValue('btn', '2.5');
  await s.rt.fire('btn', 'OnButtonClick');
  assert.equal(s.rt.textOf('out'), '5', '2.5 and 2.5, read out of a value that was a string');
});
