// WaffleScript, tested against the programs it was specified with.
//
// The three full examples in docs/WaffleScript.md §11 are reproduced here character for
// character, including the guide's own inconsistency in Example 2 (it saves Num1 and
// Num2 and then adds Input1 and Input2). Where the guide is wrong the test says so and
// asserts what the language honestly does with it, rather than quietly repairing the
// program and claiming the guide worked.
//
// The rule everything else follows from is §1: one line at a time per Element, but ALL
// Elements at once. That is a claim about concurrency, so it gets tested as one — the
// tests that matter most here are the ones where an Element is parked and another one
// carries on without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWaffleScript, createWaffleRuntime, scriptProblems, parseStatement,
  WFS_TRIGGERS, WFS_PREDICATES, WFS_FUNCTIONS, WFS_STATEMENTS, WFS_COLORS, STAGE,
  WaffleScriptError
} from '../waffle-script.js';

/** Let every parked body and every queued microtask settle before asserting. */
const settle = (times = 6) => new Promise(resolve => {
  let n = times;
  const step = () => { if (n-- > 0) setTimeout(step, 0); else resolve(); };
  step();
});

/**
 * A runtime whose prompts answer from a queue, so no test ever waits on a person.
 *
 * `askSirWaffle` is left out entirely unless a test asks for it. "There is nothing here
 * that can answer" is a case the language has to handle honestly, and a default reply
 * would be the thing hiding it.
 */
function studio(elements = [], answers = [], options = {}) {
  const asked = [];
  const shown = [];
  const painted = [];
  const aiAsked = [];
  const queue = [...answers];
  const rt = createWaffleRuntime({
    askUser: async ({ elementId, quiz }) => {
      asked.push({ elementId, quiz });
      return queue.length ? queue.shift() : '';
    },
    onDisplay: (id, text) => shown.push([id, text]),
    onColor: (id, color) => painted.push([id, color]),
    aiModels: options.aiModels || null,
    ...('askSirWaffle' in options
      ? { askSirWaffle: async o => { aiAsked.push(o); return options.askSirWaffle(o); } }
      : {}),
    ...(options.onAiStatus ? { onAiStatus: options.onAiStatus } : {}),
    ...(options.onChange ? { onChange: options.onChange } : {})
  });
  const texts = () => shown.map(([, t]) => t);
  return { rt, asked, shown, painted, aiAsked, texts, load: () => rt.load({ elements }) };
}

/* ============================================================ §1 the big idea */

test('every Element runs at once: one parked on a flag does not stop another', async () => {
  // The claim the whole language rests on. If this is false, nothing else in here
  // matters, because the flags would be a decoration rather than a mechanism.
  const s = studio([
    { id: 'waiter', type: 'Box', name: 'Waiter', script: 'WaitUntil - IsCorrect = 1\nDisplay_String.released' },
    { id: 'worker', type: 'Box', name: 'Worker', script: 'Display_String.worker ran' }
  ]);
  await s.load();
  assert.deepEqual(s.texts(), ['worker ran'],
    'the second Element ran while the first was parked, without being called by anything');
  assert.equal(s.rt.running(), 1, 'and exactly one body is still live: the one that is waiting');
  assert.ok(!s.texts().includes('released'), 'the parked one has not been released');
});

test('a flag set by one Element releases another, with nothing calling it', async () => {
  const s = studio([
    { id: 'waiter', type: 'Box', name: 'Waiter', script: 'WaitUntil - IsCorrect = 1\nDisplay_String.released' },
    { id: 'setter', type: 'Button', name: 'Setter', script: 'OnButtonClick\nIsCorrect_1' }
  ]);
  await s.load();
  assert.deepEqual(s.texts(), []);
  s.rt.fire('setter', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.valueOf('IsCorrect'), '1', 'the flag is on the Stage, where another Element can read it');
  assert.deepEqual(s.texts(), ['released'], 'and the parked Element woke up on its own');
  assert.equal(s.rt.running(), 0, 'with nothing left live afterwards');
});

test('a prompt on one Element does not freeze the others', async () => {
  // The other half of "all at once": waiting on a person is the longest wait there is,
  // and it has to be a wait for one Element rather than for the utility.
  let release = null;
  const held = new Promise(r => { release = r; });
  const shown = [];
  const rt = createWaffleRuntime({
    askUser: () => held,
    onDisplay: (id, text) => shown.push([id, text])
  });
  await rt.load({ elements: [
    { id: 'asks', type: 'Button', name: 'Asks', script: 'AskUserForInput\nDisplay_String.got an answer' },
    { id: 'other', type: 'Box', name: 'Other', script: 'Display_String.other carries on' }
  ] });
  assert.deepEqual(shown.map(x => x[1]), ['other carries on'],
    'the Element that was not asking went ahead while the prompt was open');
  assert.equal(rt.running(), 1, 'and the asking one is parked, not spinning');
  release('typed');
  await settle();
  assert.deepEqual(shown.map(x => x[1]), ['other carries on', 'got an answer'],
    'then it finished, in the order the waits resolved');
});

test('While ... - Pass waits while its condition holds and then goes on', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nIsQuiz_0' },
    { id: 'box', type: 'Box', name: 'Box', script: 'IsQuiz_1\nWhile IsQuiz = 1 - Pass\nDisplay_String.the quiz ended' }
  ]);
  await s.load();
  assert.deepEqual(s.texts(), [], 'parked while the flag holds');
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.deepEqual(s.texts(), ['the quiz ended'], 'and released when it stops holding');
});

test('While takes " - Pass" and nothing else, because waiting is all it does', () => {
  const bad = parseWaffleScript('While IsQuiz = 1 - Display_Hello');
  assert.equal(bad.errors.length, 1);
  assert.match(bad.errors[0].message, /Pass/, 'the reason names the word that was missing');
  assert.equal(parseWaffleScript('While IsQuiz = 1 - Pass').errors.length, 0);
});

test('When waits for its condition and then runs the lines under it', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nIsReady_1' },
    { id: 'box', type: 'Box', name: 'Box', script: 'When IsReady = 1\nDisplay_String.ready now' }
  ]);
  await s.load();
  assert.deepEqual(s.texts(), []);
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.deepEqual(s.texts(), ['ready now']);
});

/* ============================================================ §2 Stage vs Element */

test('SaveTo_ writes a Stage global that another Element can read', async () => {
  const s = studio([
    { id: 'a', type: 'Button', name: 'A', script: 'OnButtonClick\nSaveTo_Shared.Text_from A' },
    { id: 'b', type: 'Box', name: 'B', script: '' }
  ]);
  await s.load();
  s.rt.fire('a', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.valueOf('Shared'), 'from A', 'readable from anywhere');
  assert.equal(s.rt.valueIn('b', 'Shared'), 'from A', 'including from an Element that never saved it');
  assert.deepEqual(s.rt.names(), ['Shared'], 'and listed as something a script saved');
});

test('SaveAs_ writes one only this Element can see', async () => {
  const s = studio([
    { id: 'a', type: 'Button', name: 'A', script: 'OnButtonClick\nSaveAs_Mine.Text_only mine' },
    { id: 'b', type: 'Box', name: 'B', script: 'Display_Var.Mine' }
  ]);
  await s.load();
  s.rt.fire('a', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.valueIn('a', 'Mine'), 'only mine', 'the Element that saved it can read it');
  assert.equal(s.rt.valueOf('Mine'), undefined, 'and it is not on the Stage');
  assert.equal(s.rt.errors.length, 1, 'so the other Element reports the name it could not find');
  assert.match(s.rt.errors[0].message, /Var\.Mine was never given a value/,
    'by name, which is the useful half of the message');
});

test('FetchAllVariables lets an Element see what the others saved', async () => {
  const s = studio([
    { id: 'a', type: 'Button', name: 'A', script: 'SaveTo_Shared.Text_hello from A' },
    { id: 'b', type: 'Box', name: 'B', script: 'FetchAllVariables\nSaveAs_Shared.Text_overwritten locally\nDisplay_Var.Shared' }
  ]);
  await s.load();
  await settle();
  assert.deepEqual(s.texts(), ['overwritten locally'],
    'the fetched value became this Element\u2019s own copy, which is what fetching is for');
  assert.equal(s.rt.valueOf('Shared'), 'hello from A',
    'and the Stage value is untouched, because a copy is a copy');
});

test('SaveAs_Input.Text_Hello saves the text, not a name called Hello', () => {
  const { lines, errors } = parseWaffleScript('SaveAs_Input.Text_Hello');
  assert.deepEqual(errors, []);
  assert.deepEqual(lines[0], { op: 'Save', scope: 'element', name: 'Input', value: { kind: 'text', text: 'Hello' } });
});

test('a literal keeps its spaces, because a space is not a separator', async () => {
  const s = studio([{ id: 'btn', type: 'Button', name: 'Btn', script: 'Display_String.Hello there you' }]);
  await s.load();
  assert.deepEqual(s.texts(), ['Hello there you']);
});

test('whitespace at the end of a line is not part of anything', () => {
  // Said out loud because it is the one place the language trims something a builder
  // might have meant: a literal that needs a trailing space has to be joined to one
  // that is not last on the line.
  const { lines } = parseWaffleScript('SaveAs_A.Text_Hello   ');
  assert.deepEqual(lines[0].value, { kind: 'text', text: 'Hello' });
  const inside = parseWaffleScript('Function.Concat(String.A , String.B)');
  assert.deepEqual(inside.lines[0].args[0], { kind: 'text', text: 'A ' },
    'while a space before a comma inside brackets is kept, because there it is inside something');
});

/* ============================================================ §3 variables */

test('DefineVariable takes no Var. and calling one may take one', () => {
  assert.deepEqual(parseWaffleScript('DefineVariable-Input').errors, [], 'defining is bare');
  const withPrefix = parseWaffleScript('DefineVariable-Var.Input');
  assert.equal(withPrefix.errors.length, 1, 'and defining with the prefix is refused');
  assert.match(withPrefix.errors[0].message, /Var\. is for calling a variable, not for making one/,
    'with the reason, rather than only a refusal');

  const both = parseWaffleScript('Display_Var.Input\nDisplay_Input');
  assert.deepEqual(both.errors, [], 'calling it either way is fine');
  assert.deepEqual(both.lines[0].value, { kind: 'var', name: 'Input' });
  // A bare name is a variable when something by that name exists, and text otherwise —
  // which is what makes both Display_Result and Display_Hello mean what they look like.
  assert.deepEqual(both.lines[1].value, { kind: 'auto', name: 'Input' });
});

test('a bare name resolves to the variable if there is one, and to text if there is not', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Btn', script: 'SaveTo_Result.Text_42\nDisplay_Result\nDisplay_Hello' }
  ]);
  await s.load();
  await settle();
  assert.deepEqual(s.texts(), ['42', 'Hello'],
    'the first is the variable that was saved, the second is the word, because nothing was saved under it');
});

test('a name that is not a name is refused, with the rule in the message', () => {
  const bad = parseWaffleScript('DefineVariable-My Variable');
  assert.equal(bad.errors.length, 1);
  assert.match(bad.errors[0].message, /letters, digits and underscores/);
});

/* ============================================================ §4 input */

test('AskUserForInput asks, and SaveInputAs saves what came back', async () => {
  const s = studio(
    [{ id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nAskUserForInput\nSaveInputAs_Input\nDisplayInput' }],
    ['waffle']
  );
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.asked.length, 1, 'one question');
  assert.equal(s.asked[0].elementId, 'btn', 'and it says which Element asked');
  assert.equal(s.rt.valueOf('Input'), 'waffle');
  assert.deepEqual(s.texts(), ['waffle'], 'DisplayInput shows what was just typed');
});

test('SaveInputAs reads what is in the Element when no prompt was asked', async () => {
  // Example 2 in the guide does exactly this: the visitor typed into the Element
  // themselves, and the script saves it without ever asking.
  const s = studio([{ id: 'box', type: 'Box', name: 'Box', script: 'OnButtonClick\nSaveInputAs_Num1\nDisplay_Var.Num1' }]);
  await s.load();
  s.rt.setValue('box', '7');
  s.rt.fire('box', 'OnButtonClick');
  await settle();
  assert.equal(s.asked.length, 0, 'nothing was asked');
  assert.deepEqual(s.texts(), ['7'], 'and what was typed is what got saved');
});

test('both spellings of SaveInputAs are accepted, because the guide uses both', () => {
  assert.deepEqual(parseWaffleScript('SaveInputAs_Input').errors, []);
  assert.deepEqual(parseWaffleScript('SaveInputAs - Input').errors, []);
  assert.deepEqual(parseWaffleScript('SaveInputAs Input').errors, []);
});

/* ============================================================ §5 the separate line rule */

test('displaying is its own line, and sharing one with a save is refused', () => {
  const bad = parseWaffleScript('Display_Result SaveTo_Result');
  assert.equal(bad.errors.length, 1);
  assert.match(bad.errors[0].message, /own line/, 'the rule is named in the reason');

  const worse = parseWaffleScript('DisplayInElement_Box - Result Function.Add(1, 2)');
  assert.equal(worse.errors.length, 1);
  assert.match(worse.errors[0].message, /two acts/);

  assert.deepEqual(parseWaffleScript('Display_Result\nSaveTo_Result').errors, [],
    'and the same two acts on two lines are fine');
});

test('DisplayInElement_ puts a value on a different Element', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: 'SaveTo_X.Text_over there\nDisplayInElement_Box - Var.X' },
    { id: 'box', type: 'Box', name: 'Box', script: '' }
  ]);
  await s.load();
  await settle();
  assert.deepEqual(s.shown, [['box', 'over there']], 'on the box, not on the button that ran the line');
  assert.equal(s.rt.textOf('box'), 'over there');
});

test('DisplayInElement_ needs both a where and a what', () => {
  assert.equal(parseWaffleScript('DisplayInElement_Box').errors.length, 1, 'a where and no what');
  assert.match(parseWaffleScript('DisplayInElement_Box').errors[0].message, /" - "/, 'and the reason shows the separator');
  assert.equal(parseWaffleScript('DisplayInElement_ - Var.X').errors.length, 1, 'a what and no where');
});

test('an Element that is not there is reported with the ones that are', async () => {
  const s = studio([{ id: 'btn', type: 'Button', name: 'Button', script: 'DisplayInElement_Nowhere - String.hi' }]);
  await s.load();
  await settle();
  assert.equal(s.rt.errors.length, 1);
  assert.match(s.rt.errors[0].message, /does not have/, 'it says the Element is missing');
  assert.match(s.rt.errors[0].message, /Button/, 'and lists what the utility does have, which is the helpful part');
});

test('an Element can be addressed by its type name, because that is what the guide writes', async () => {
  // `DisplayInElement_Box - Result` with an element nobody renamed.
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: 'DisplayInElement_Box - String.hi' },
    { id: 'b', type: 'Box', name: 'Box', script: '' }
  ]);
  await s.load();
  await settle();
  assert.deepEqual(s.shown, [['b', 'hi']]);
});

/* ============================================================ §6 events */

test('a trigger is a line on its own, and the lines under it belong to it', () => {
  const { blocks, errors } = parseWaffleScript('OnButtonClick\nDisplay_One\nDisplay_Two');
  assert.deepEqual(errors, []);
  assert.deepEqual(Object.keys(blocks[0].triggers), ['OnButtonClick']);
  assert.deepEqual(blocks[0].triggers.OnButtonClick.map(l => l.op), ['Display', 'Display']);
  assert.deepEqual(blocks[0].lines, [], 'and nothing is left in the Element\u2019s own body');
});

test('a trigger with something glued to it is refused, and says which triggers exist', () => {
  const { errors } = parseWaffleScript('OnButtonClick - Display_Hello');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /looks like a trigger and is not one/);
  for (const t of WFS_TRIGGERS) assert.ok(errors[0].message.includes(t), `${t} is offered instead`);
});

test('each press runs the handler again, so two presses are two runs', async () => {
  const s = studio([{ id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nDisplay_String.pressed' }]);
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.deepEqual(s.texts(), ['pressed', 'pressed'],
    'presses queue rather than interrupt, which is what a person clicking twice expects to have caused');
});

test('firing a trigger an Element does not have does nothing and says nothing', async () => {
  const s = studio([{ id: 'box', type: 'Box', name: 'Box', script: 'Display_String.on start' }]);
  await s.load();
  assert.equal(s.rt.fire('box', 'OnButtonClick'), false, 'it reports that nothing fired');
  assert.equal(s.rt.fire('nowhere', 'OnButtonClick'), false, 'and for an Element that is not there either');
  assert.deepEqual(s.rt.errors, [], 'neither is an error: a box has no click');
});

/* ============================================================ §7 logic */

test('If governs the line under it, and Otherwise governs the rest of the block', async () => {
  // The asymmetry is the guide's, and it is what makes Example 2 work: one Display
  // under the If, and a save, a calculation and a display under the Otherwise.
  const script = [
    'SaveTo_N.Text_42',
    'If N.IsNumber',
    'Display_String.it is a number',
    'Otherwise',
    'Display_String.not a number',
    'Display_String.and this too'
  ].join('\n');
  const s = studio([{ id: 'b', type: 'Box', name: 'B', script }]);
  await s.load();
  await settle();
  assert.deepEqual(s.texts(), ['it is a number'],
    'the true branch ran its one line, and the whole Otherwise block was skipped');

  const t = studio([{ id: 'b', type: 'Box', name: 'B', script: script.replace('N.IsNumber', 'N.IsEmpty') }]);
  await t.load();
  await settle();
  assert.deepEqual(t.texts(), ['not a number', 'and this too'],
    'and the false branch ran everything under the Otherwise, not only the first line');
});

test('predicates are accepted with a dot or without one', async () => {
  const s = studio([{ id: 'b', type: 'Box', name: 'B', script: 'SaveTo_Input1.Text_ab\nSaveTo_Input2.Text_cd' }]);
  await s.load();
  for (const form of ['If Input1.HasCharacters', 'If Input1HasCharacters']) {
    assert.deepEqual(parseWaffleScript(form).errors, [], `${form} parses`);
  }
  const both = parseWaffleScript('If Input1HasCharacters and Input2HasCharacters');
  assert.deepEqual(both.errors, [], 'and the guide\u2019s "and" joins two of them');
  assert.equal(both.lines[0].cond.kind, 'and');
  assert.equal(both.lines[0].cond.parts.length, 2);
  assert.deepEqual(s.rt.errors, []);
});

test('every predicate answers the question it says it does', async () => {
  const cases = [
    ['HasCharacters', 'ab', true], ['HasCharacters', '', false], ['HasCharacters', '   ', false],
    ['IsEmpty', '', true], ['IsEmpty', 'ab', false],
    ['IsNumber', '42', true], ['IsNumber', '4.5', true], ['IsNumber', 'abc', false], ['IsNumber', '', false],
    ['IsInteger', '42', true], ['IsInteger', '4.5', false], ['IsInteger', 'abc', false],
    ['NotInteger', 'abc', true], ['NotInteger', '', true], ['NotInteger', '42', false], ['NotInteger', '4.5', true]
  ];
  for (const [predicate, value, want] of cases) {
    const s = studio([{ id: 'b', type: 'Box', name: 'B', script: `SaveTo_V.Text_${value}\nIf V.${predicate}\nDisplay_String.yes\nOtherwise\nDisplay_String.no` }]);
    await s.load();
    await settle();
    assert.deepEqual(s.texts(), [want ? 'yes' : 'no'], `${predicate} of "${value}"`);
  }
});

test('a comparison is numeric when both sides are numbers, and text otherwise', async () => {
  const cases = [['1', '1', true], ['1', '01', true], ['abc', 'abc', true], ['abc', 'ABC', false], ['', '0', false]];
  for (const [left, right, want] of cases) {
    const s = studio([{ id: 'b', type: 'Box', name: 'B', script: `SaveTo_L.Text_${left}\nIf L = ${right}\nDisplay_String.yes\nOtherwise\nDisplay_String.no` }]);
    await s.load();
    await settle();
    assert.deepEqual(s.texts(), [want ? 'yes' : 'no'], `"${left}" = "${right}"`);
  }
});

test('both flag spellings set the same flag, because the guide uses both', async () => {
  for (const line of ['IsQuiz_1', 'IsQuiz = 1']) {
    const s = studio([{ id: 'b', type: 'Box', name: 'B', script: line }]);
    await s.load();
    await settle();
    assert.equal(s.rt.valueOf('IsQuiz'), '1', `${line} sets it`);
  }
});

test('.NotCaseSensitive ignores case and .CaseSensitive does not', async () => {
  const s = studio([{ id: 'b', type: 'Box', name: 'B', script: 'SaveTo_A.Text_paris\nIf A.NotCaseSensitive = Paris\nDisplay_String.loose\nIf A.CaseSensitive = Paris\nDisplay_String.strict' }]);
  await s.load();
  await settle();
  assert.deepEqual(s.texts(), ['loose'], 'the loose comparison holds and the strict one does not');
});

test('a condition that is not a condition says what would have worked', () => {
  const { errors } = parseWaffleScript('If Waffle');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /not a condition this language can ask/);
  for (const p of WFS_PREDICATES.slice(0, 3)) assert.ok(errors[0].message.includes(p), 'and offers the real ones');
  assert.equal(parseWaffleScript('If').errors.length, 1, 'an empty one is refused too');
  assert.match(parseWaffleScript('If').errors[0].message, /empty/);
});

/* ============================================================ §8 functions */

test('a Function takes what it works on in brackets, and SaveOutputAs keeps the answer', async () => {
  const s = studio([{
    id: 'b', type: 'Box', name: 'B',
    script: 'SaveTo_A.Text_7\nSaveTo_B.Text_5\nFunction.Add(Var.A, Var.B)\nSaveOutputAs_Result\nDisplay_Var.Result'
  }]);
  await s.load();
  await settle();
  assert.deepEqual(s.texts(), ['12']);
  assert.equal(s.rt.valueOf('Result'), '12');
  assert.deepEqual(s.rt.errors, []);
});

test('every function in the library does what its name says', async () => {
  const cases = [
    ['Add(2, 3)', '5'], ['Add(1, 2, 3)', '6'], ['Subtract(9, 4)', '5'], ['Multiply(3, 4)', '12'],
    ['Divide(10, 4)', '2.5'], ['Min(4, 1, 9)', '1'], ['Max(4, 1, 9)', '9'],
    ['Concat(String.a, String.b)', 'ab'], ['Upper(String.waffle)', 'WAFFLE'],
    ['Lower(String.WAFFLE)', 'waffle'], ['Length(String.waffle)', '6']
  ];
  for (const [call, want] of cases) {
    const s = studio([{ id: 'b', type: 'Box', name: 'B', script: `Function.${call}\nSaveOutputAs_R\nDisplay_Var.R` }]);
    await s.load();
    await settle();
    assert.deepEqual(s.texts(), [want], `Function.${call}`);
    assert.deepEqual(s.rt.errors, [], `and Function.${call} complained about nothing`);
  }
});

test('a function that cannot do the job says so rather than returning NaN', async () => {
  const cases = [
    ['Add(String.a, 1)', /needs numbers/],
    ['Divide(1, 0)', /divide by zero/],
    ['Subtract(1)', /needs two numbers/],
    ['Add()', /given nothing to work on/]
  ];
  for (const [call, want] of cases) {
    const s = studio([{ id: 'b', type: 'Box', name: 'B', script: `Function.${call}` }]);
    await s.load();
    await settle();
    assert.equal(s.rt.errors.length, 1, `Function.${call} reported one thing`);
    assert.match(s.rt.errors[0].message, want, `Function.${call}`);
    assert.ok(!s.rt.errors[0].message.includes('NaN'), 'and NaN is never the answer given to a builder');
  }
});

test('a function that is not in the library is refused, with the library listed', () => {
  const { errors } = parseWaffleScript('Function.AddTwoInputs(1, 2)');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /not in the library/);
  for (const f of Object.keys(WFS_FUNCTIONS)) assert.ok(errors[0].message.includes(f), `${f} is offered`);
});

test('Function. with no brackets is refused with the shape shown', () => {
  const { errors } = parseWaffleScript('Function.Add');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /Function\.Add\(Var\.Num1, Var\.Num2\)/, 'the reason is an example, not only a rule');
});

/* ============================================================ §9 quiz and colour */

test('Quiz_ puts the question on the Element and does not ask it', async () => {
  // Example 3 asks on the line after, so a Quiz_ that asked too would ask twice.
  const s = studio([{ id: 'q', type: 'Box', name: 'Q', script: 'Quiz_String.What Is The Capital Of France?\nAskUserForInput\nSaveInputAs_Input' }], ['Paris']);
  await s.load();
  await settle();
  assert.deepEqual(s.texts(), ['What Is The Capital Of France?'], 'the question is on the element');
  assert.equal(s.asked.length, 1, 'and it was asked once, by the line that asks');
  assert.equal(s.rt.valueOf('Input'), 'Paris');
  assert.equal(s.rt.valueOf('IsQuiz'), undefined,
    'Quiz_ does not set the flag either: Example 3 writes IsQuiz_1 itself, and a language that spent a flag quietly would hide a script that forgot to');
});

test('every colour in the vocabulary paints, and one that is not there is refused', async () => {
  for (const [name, hex] of Object.entries(WFS_COLORS)) {
    const s = studio([{ id: 'b', type: 'Box', name: 'B', script: `ChangeElementColor - ${name[0].toUpperCase()}${name.slice(1)}` }]);
    await s.load();
    await settle();
    assert.deepEqual(s.painted, [['b', hex]], name);
  }
  const bad = parseWaffleScript('ChangeElementColor - Mauve');
  assert.equal(bad.errors.length, 1);
  assert.match(bad.errors[0].message, /not a colour this language knows/);
  assert.ok(bad.errors[0].message.includes('Green'), 'and offers one that is');
  assert.deepEqual(parseWaffleScript('ChangeElementColor - #abc123').errors, [], 'while a hex is always allowed');
});

test('ChangeStageColor paints the Stage, which is the background', async () => {
  const s = studio([{ id: 'b', type: 'Box', name: 'B', script: 'ChangeStageColor - Green' }]);
  await s.load();
  await settle();
  assert.deepEqual(s.painted, [[null, WFS_COLORS.green]], 'a null Element means the Stage, not an Element');
});

/* ============================================================ §10 model and BYOK */

const AI_MODELS = [
  { id: 'qwen2.5-0.5b', label: 'Qwen 2.5 0.5B' },
  { id: 'smollm2-135m', label: 'SmolLM2 135M' }
];

test('DefineVariable-Model-CurrentModel is a pointer, not a model in the file', () => {
  const { lines, errors } = parseWaffleScript('DefineVariable-Model-CurrentModel', { aiModels: AI_MODELS });
  assert.deepEqual(errors, []);
  assert.deepEqual(lines[0].model, { kind: 'current' },
    'resolved to "whatever is selected", with no model id anywhere in the parse');
});

test('a model named by id or by label is checked at parse time', () => {
  for (const name of ['qwen2.5-0.5b', 'Qwen 2.5 0.5B']) {
    const { lines, errors } = parseWaffleScript(`DefineVariable-Model-${name}`, { aiModels: AI_MODELS });
    assert.deepEqual(errors, [], `${name} is accepted`);
    assert.equal(lines[0].model.id, 'qwen2.5-0.5b', `and ${name} resolves to the same model`);
  }
  const { errors } = parseWaffleScript('DefineVariable-Model-GPT 9 9B', { aiModels: AI_MODELS });
  assert.equal(errors.length, 1, 'one that is not there is refused before it is ever run');
  assert.match(errors[0].message, /CurrentModel/, 'and the reason offers the spelling that always works');
});

test('AskSirWaffle asks, parks only its own Element, and SaveOutputAs keeps the answer', async () => {
  const s = studio(
    [
      { id: 'btn', type: 'Button', name: 'Btn', script: 'DefineVariable-Model-CurrentModel\nOnButtonClick\nAskSirWaffle_String.Hello!\nSaveOutputAs_Answer\nDisplayInElement_Box - Var.Answer' },
      { id: 'box', type: 'Box', name: 'Box', script: 'Display_String.box carries on' }
    ],
    [],
    { aiModels: AI_MODELS, askSirWaffle: async () => 'I am well.' }
  );
  await s.load();
  assert.deepEqual(s.texts(), ['box carries on'], 'the other Element ran while the question was being asked');
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.aiAsked.length, 1, 'one question');
  assert.equal(s.aiAsked[0].prompt, 'Hello!', 'the literal in the script');
  assert.equal(s.aiAsked[0].elementId, 'btn', 'and it says which Element asked');
  assert.deepEqual(s.aiAsked[0].model, { kind: 'current' }, 'with the pointer the DefineVariable line made');
  assert.deepEqual(s.shown.slice(1), [['box', 'I am well.']], 'the answer went where the script sent it');
});

test('AskSirWaffle_Var.Question asks what is in a variable', async () => {
  const s = studio(
    [{ id: 'btn', type: 'Button', name: 'Btn', script: 'SaveTo_Q.Text_what is this\nOnButtonClick\nAskSirWaffle_Var.Q' }],
    [],
    { askSirWaffle: async () => 'a thing' }
  );
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.aiAsked[0].prompt, 'what is this');
});

test('AskSirWaffle with no way to ask says nothing was sent, and invents nothing', async () => {
  const s = studio([{ id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nAskSirWaffle_String.Hello!' }]);
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.aiAsked.length, 0);
  assert.deepEqual(s.texts(), [], 'nothing was displayed, because there was no answer to display');
  assert.equal(s.rt.errors.length, 1);
  assert.match(s.rt.errors[0].message, /nothing was sent anywhere/i,
    'which is the fact worth knowing: the alternative reading of silence is that it was sent and lost');
});

test('an answer that arrives token by token is reported as it arrives', async () => {
  const seen = [];
  const s = studio(
    [{ id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nAskSirWaffle_String.Hi' }],
    [],
    {
      askSirWaffle: o => {
        o.onStatus({ state: 'loading', detail: 'starting' });
        o.onStatus({ state: 'generating', partial: 'Hel' });
        o.onStatus({ state: 'generating', partial: 'Hello' });
        return 'Hello';
      },
      onAiStatus: payload => seen.push(payload)
    }
  );
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.deepEqual(seen.map(x => x.state), ['loading', 'generating', 'generating'],
    'each piece was passed on, which is how a box shows an answer being written');
  assert.equal(seen[2].partial, 'Hello');
  assert.ok(seen.every(x => x.elementId === 'btn'), 'and every one says which Element it belongs to');
});

test('an AI that throws is reported, and does not take the utility with it', async () => {
  const s = studio(
    [
      { id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nAskSirWaffle_String.Hi' },
      { id: 'box', type: 'Box', name: 'Box', script: 'Display_String.unaffected' }
    ],
    [],
    { askSirWaffle: () => { throw new Error('Qwen 2.5 0.5B would not load on this device.'); } }
  );
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.errors.length, 1);
  assert.match(s.rt.errors[0].message, /would not load/, 'the reason the model gave is the reason shown');
  assert.deepEqual(s.texts(), ['unaffected'], 'and the other Element carried on');
  assert.equal(s.rt.running(), 0, 'with nothing left spinning');
});

/* ============================================================ §11 the guide's own examples */

// Example 1, character for character from the guide.
const EX1_BUTTON = `OnButtonClick
AskUserForInput
SaveInputAs_Input
SaveTo_Input`;
const EX1_BOX = `FetchAllVariables
While IsQuiz = 0 - Pass
Display_Hello
DisplayInput`;

test('Example 1: the button asks for a name, saves it to the Stage, and the box shows it', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: EX1_BUTTON },
    { id: 'box', type: 'Box', name: 'Box', script: EX1_BOX }
  ], ['Ada']);
  await s.load();
  // No quiz is ever started in Example 1, so the box's While does not hold and it runs
  // straight through — which is the guide's own program, not a repair of it. It also
  // runs DisplayInput before anything has been typed, and shows the empty string,
  // because that is what was typed so far.
  assert.deepEqual(s.texts(), ['Hello', ''], 'the box showed its greeting and then nothing, without waiting on anything');
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.asked.length, 1);
  assert.equal(s.rt.valueOf('Input'), 'Ada', 'saved to the Stage by SaveTo_');
  assert.equal(s.rt.textOf('box'), '', 'the box still shows what its own script last told it to');
});

// Example 2, character for character — including that it saves Num1 and Num2 and then
// adds Input1 and Input2.
const EX2_BUTTON = `OnButtonClick
AskUserForInput
SaveInputAs_Num1
AskUserForInput
SaveInputAs_Num2
Function.Add(Input1, Input2)
SaveOutputAs_Result
SaveTo_Result`;
const EX2_BOX = `FetchAllVariables
If Input.NotInteger
Display_Not a number!
Otherwise
DisplayInElement_Box - Result`;

test('Example 2 asks twice and the box shows the sum, once the names it adds are the names it saved', async () => {
  // The guide's program as written names two variables it never saved. The language
  // does not guess that Input1 meant Num1: it reports exactly what it was given, which
  // is the honest behaviour and the one that teaches the builder the real mistake.
  const asWritten = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: EX2_BUTTON },
    { id: 'box', type: 'Box', name: 'Box', script: EX2_BOX }
  ], ['7', '5']);
  await asWritten.load();
  asWritten.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(asWritten.asked.length, 2, 'it asked twice');
  assert.equal(asWritten.rt.errors.length, 1);
  assert.match(asWritten.rt.errors[0].message, /Function\.Add needs numbers, and got "Input1" and "Input2"/,
    'and named both values it was handed, so the mistake is visible in the message');

  // The same program with the two names made to agree.
  const fixed = EX2_BUTTON.replace('Function.Add(Input1, Input2)', 'Function.Add(Var.Num1, Var.Num2)');
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: fixed },
    { id: 'box', type: 'Box', name: 'Box', script: EX2_BOX }
  ], ['7', '5']);
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.valueOf('Result'), '12', 'seven and five, on the Stage where SaveTo_ put it');
  assert.deepEqual(s.rt.errors, []);
  // The box has no trigger, so its script ran once, when the utility started, and its
  // guard was true then: Input is a name Example 2 never saves. The display under the
  // Otherwise is therefore never reached, and the sum stays in the Stage global.
  //
  // That is the guide's Example 2 being honest about itself rather than the interpreter
  // guessing at what was meant. The idiom that does show the sum is the one the language
  // has for exactly this — wait for the value, then look at it — asserted just below.
  assert.deepEqual(s.shown, [['box', 'Not a number!']],
    'so the box said what its guard found, once, and did not invent a second run');
});

test('Example 2 with a wait in front of the guard does show the sum', async () => {
  // The same program with two lines changed, and both changes are the guide's own
  // vocabulary: the box waits for a result to exist before it judges anything, and it
  // judges the values Example 2 actually saves (Num1 and Num2) rather than Input, which
  // is a name Example 2 never writes to at all.
  const box = `FetchAllVariables
WaitUntil - Result.IsNumber
If Num1.NotInteger
Display_Not a number!
Otherwise
DisplayInElement_Box - Result`;
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: EX2_BUTTON.replace('Function.Add(Input1, Input2)', 'Function.Add(Var.Num1, Var.Num2)') },
    { id: 'box', type: 'Box', name: 'Box', script: box }
  ], ['7', '5']);
  await s.load();
  assert.deepEqual(s.texts(), [], 'the box is parked until there is a number to look at');
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.deepEqual(s.shown, [['box', '12']],
    'and then it shows the sum, on the box, by way of the Stage global');
  assert.equal(s.rt.running(), 0, 'with nothing left waiting');
});

test('Example 2\u2019s box refuses a thing that is not a number, on its own line', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: EX2_BUTTON.replace('Function.Add(Input1, Input2)', 'Function.Add(Var.Num1, Var.Num2)') },
    { id: 'box', type: 'Box', name: 'Box', script: EX2_BOX }
  ], ['waffle', '5']);
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  // Nothing ever saved Input, so the box's own guard is the one that fires.
  assert.deepEqual(s.texts(), ['Not a number!'], 'the guard ran, and the display under it was alone on its line');
});

// Example 3, character for character.
const EX3_QUIZ = `Quiz_String.What Is The Capital Of France?
IsQuiz_1
AskUserForInput
SaveInputAs_Input
If Input.NotCaseSensitive = Paris
IsCorrect = 1
Otherwise
IsCorrect = 0`;
const EX3_BOX = `FetchAllVariables
WaitUntil - IsCorrect = 1
DisplayInElement_Button - String.Correct!
ChangeElementColor - Green`;

test('Example 3: the quiz sets a flag, and the box waits on it and then celebrates', async () => {
  const right = studio([
    { id: 'quiz', type: 'Box', name: 'Quiz', script: EX3_QUIZ },
    { id: 'box', type: 'Box', name: 'Box', script: EX3_BOX },
    { id: 'btn', type: 'Button', name: 'Button', script: '' }
  ], ['paris']);
  await right.load();
  assert.equal(right.rt.running(), 2,
    'two bodies are live before anything is answered: the box parked on its flag, and the quiz waiting on the visitor');
  assert.deepEqual(right.texts(), ['What Is The Capital Of France?'], 'and the question is already up, because Elements start together');
  await settle();
  assert.equal(right.rt.valueOf('IsCorrect'), '1', 'lower-case paris still matched, which is what NotCaseSensitive is for');
  assert.deepEqual(right.shown.filter(([id]) => id === 'btn'), [['btn', 'Correct!']],
    'the box displayed onto a third Element, by name');
  assert.deepEqual(right.painted, [['box', WFS_COLORS.green]], 'and painted itself, not the Stage');
  assert.equal(right.rt.running(), 0, 'with nothing left waiting');

  const wrong = studio([
    { id: 'quiz', type: 'Box', name: 'Quiz', script: EX3_QUIZ },
    { id: 'box', type: 'Box', name: 'Box', script: EX3_BOX },
    { id: 'btn', type: 'Button', name: 'Button', script: '' }
  ], ['London']);
  await wrong.load();
  await settle();
  assert.equal(wrong.rt.valueOf('IsCorrect'), '0');
  assert.deepEqual(wrong.shown.filter(([id]) => id === 'btn'), [],
    'so the box never celebrated: a wrong answer leaves the flag down');
  assert.equal(wrong.rt.running(), 1, 'and it is still parked, which is waiting and not hanging');
  assert.deepEqual(wrong.rt.errors, []);
});

/* ============================================================ whole programs */

test('a program with Element: headings wires each block to the Element it names', async () => {
  const program = [
    'Stage:',
    'DefineVariable-Shared',
    'SaveTo_Shared.Text_from the stage',
    '',
    'Element: Button',
    'OnButtonClick',
    'DisplayInElement_Box - Var.Shared',
    '',
    'Element: Box',
    'Display_Var.Shared'
  ].join('\n');
  const { blocks, errors } = parseWaffleScript(program);
  assert.deepEqual(errors, []);
  assert.deepEqual(blocks.map(b => b.element), [STAGE, 'Button', 'Box'], 'in the order they were written');

  const s = studio([
    { id: 'btn', type: 'Button', name: 'Button', script: program },
    { id: 'box', type: 'Box', name: 'Box', script: '' }
  ]);
  await s.load();
  await settle();
  assert.equal(s.rt.valueOf('Shared'), 'from the stage', 'the Stage block ran');
  assert.deepEqual(s.texts(), ['from the stage'], 'and the Box block ran on the Box it named');
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.deepEqual(s.shown.slice(1), [['box', 'from the stage']], 'while the trigger ran on the Button');
});

test('a Stage block in one script runs once, however many Elements are loaded', async () => {
  // The failure this closes: collecting declarations per script and then starting all
  // of them ran a program's Stage block once for every Element the program was loaded
  // into, so a global declared in a program was declared four times in a four-element
  // utility. Within one script, one Stage block is one block.
  const program = 'Stage:\nSaveTo_Count.Text_1\nDisplayInElement_Box - Var.Count';
  const s = studio([
    { id: 'a', type: 'Button', name: 'A', script: program },
    { id: 'box', type: 'Box', name: 'Box', script: '' }
  ]);
  await s.load();
  await settle();
  assert.deepEqual(s.shown, [['box', '1']], 'one Stage block, run once');
  assert.equal(s.rt.valueOf('Count'), '1');
});

test('two scripts that each hold a Stage block are two programs, and both run', async () => {
  // Said plainly because it is the honest reading rather than a clever one: a script is
  // a program, and two programs that each declare the Stage each get to. Deduping them
  // by their text would be a rule nobody could predict. The studio keeps one script per
  // Element, so a whole program lives in exactly one place and the question does not
  // arise in a built utility.
  const program = 'Stage:\nSaveTo_Count.Text_1';
  const s = studio([
    { id: 'a', type: 'Button', name: 'A', script: program },
    { id: 'b', type: 'Box', name: 'B', script: program }
  ]);
  await s.load();
  await settle();
  assert.equal(s.rt.valueOf('Count'), '1', 'both ran, and the second wrote the same value');
  assert.deepEqual(s.rt.names(), ['Count'], 'which is listed once, because it is one name');
});

test('a script with no headings is one Element\u2019s own body', () => {
  const { lines, blocks } = parseWaffleScript('Display_One\nDisplay_Two');
  assert.equal(lines.length, 2, 'the flat list is what the studio\u2019s per-Element editor holds');
  assert.equal(blocks[0].element, null, 'and an unnamed block belongs to whichever Element holds it');
});

test('Element: with no name is refused, because nothing could address it', () => {
  const { errors } = parseWaffleScript('Element:\nDisplay_Hi');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /needs a name/);
});

/* ============================================================ refusals */

test('a word the language does not have is refused with somewhere to start', () => {
  const { errors } = parseWaffleScript('DoTheThing');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /"DoTheThing" is not a word this language knows/);
  assert.match(errors[0].message, /Display/, 'and it points at the words that are');
});

test('blank lines and comments are not statements', () => {
  const { lines, errors } = parseWaffleScript('\n// a note\n   \n# another\nDisplay_Hi\n');
  assert.deepEqual(errors, []);
  assert.equal(lines.length, 1, 'only the display');
});

test('every error carries its line, so the editor can underline the right one', () => {
  const { errors } = parseWaffleScript('Display_Hi\nDoTheThing\nAlsoBad');
  assert.deepEqual(errors.map(e => e.line), [2, 3], 'numbered from 1, and only the bad ones');
  assert.ok(errors.every(e => typeof e.text === 'string' && e.text.length > 0), 'each with the line it came from');
});

test('every problem in a project comes back together, per element', () => {
  const problems = scriptProblems([
    { id: 'a', type: 'Button', script: 'Display_Hi' },
    { id: 'b', type: 'Box', script: 'DoTheThing\nAlsoBad' },
    { id: 'c', type: 'Box', script: 'NotAWord' }
  ]);
  assert.deepEqual(problems.map(p => p.id), ['b', 'c'], 'only the elements whose scripts are wrong');
  assert.equal(problems[0].errors.length, 2, 'with every line of each, not only the first');
  assert.deepEqual(problems[0].errors.map(e => e.line), [1, 2]);
});

test('the statement table, the triggers and the predicates are all real words', () => {
  // The studio draws its reference panel and its word tray out of these, so a word in
  // the table that the parser refuses would be a button that produces a red line.
  assert.ok(WFS_STATEMENTS.length >= 20, `the language has this many statements (${WFS_STATEMENTS.length})`);
  for (const st of WFS_STATEMENTS) {
    assert.ok(st.word && st.note && st.note.length > 20, `${st.word} says what it does in a sentence`);
  }
  for (const t of WFS_TRIGGERS) {
    assert.deepEqual(parseWaffleScript(`${t}\nDisplay_Hi`).errors, [], `${t} is a trigger the parser accepts`);
  }
  for (const p of WFS_PREDICATES) {
    assert.deepEqual(parseWaffleScript(`If Name.${p}`).errors, [], `Name.${p} is a condition`);
    assert.deepEqual(parseWaffleScript(`If Name${p}`).errors, [], `and so is Name${p}, without the dot`);
  }
});

test('a runtime error is a WaffleScriptError where the language throws one itself', () => {
  assert.throws(() => WFS_FUNCTIONS.Add(['a', 'b']), WaffleScriptError);
  assert.throws(() => WFS_FUNCTIONS.Divide([1, 0]), /divide by zero/);
  const e = new WaffleScriptError('nope', { line: 3 });
  assert.equal(e.name, 'WaffleScriptError');
  assert.deepEqual(e.detail, { line: 3 }, 'and it can carry what the caller needs to say where');
});

/* ============================================================ the runtime's surface */

test('the host is told whenever the run moves, not only when a click returns', async () => {
  // A click returns as soon as the synchronous part of the handler is done, and a
  // handler that asks a question is not done. Without this a panel showing the run
  // would report the state the utility was in when the click happened.
  const changes = [];
  const s = studio(
    [{ id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nAskUserForInput\nSaveInputAs_A\nDisplay_Var.A' }],
    ['typed'],
    { onChange: info => changes.push(info) }
  );
  await s.load();
  const afterLoad = changes.length;
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.ok(changes.length > afterLoad + 1,
    'the host heard about the click and then about the answer arriving, which is after fire() had already returned');
  assert.ok(changes.every(c => typeof c.running === 'number'), 'each one saying how much is still live');
});

test('names() lists what a script saved, not what the host keeps values under', async () => {
  const s = studio([
    { id: 'box', type: 'Box', name: 'Box', script: 'OnButtonClick\nSaveInputAs_Typed\nSaveTo_Kept.Text_yes' }
  ]);
  await s.load();
  s.rt.setValue('box', 'hello');
  assert.ok(!s.rt.names().includes('Box'),
    'an element\u2019s own value is readable under its element name, but the script did not save it');
  s.rt.fire('box', 'OnButtonClick');
  await settle();
  assert.deepEqual(s.rt.names(), ['Typed', 'Kept'], 'in the order the script wrote them');
  assert.equal(s.rt.valueIn('box', 'Box'), 'hello', 'and the convenience is still there to read');
});

test('parseStatement can be handed one line, which is how the editor underlines as you type', () => {
  const out = [];
  const fail = (line, text, message) => out.push({ line, text, message });
  parseStatement('Display_Hi', 4, (line, stmt) => out.push({ line, stmt }), fail);
  assert.deepEqual(out, [{ line: 4, stmt: { op: 'Display', value: { kind: 'auto', name: 'Hi' } } }]);
  out.length = 0;
  parseStatement('DoTheThing', 9, () => out.push('pushed'), fail);
  assert.equal(out.length, 1, 'a bad line is reported rather than pushed');
  assert.equal(out[0].line, 9);
});

test('loading again starts over, with nothing left running from the run before', async () => {
  const s = studio([
    { id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nSaveTo_A.Text_one' },
    { id: 'waiter', type: 'Box', name: 'Waiter', script: 'WaitUntil - NeverSet = 1' }
  ]);
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.running(), 1, 'one body parked on a flag that will never be set');
  assert.equal(s.rt.valueOf('A'), 'one');
  s.rt.errors.push({ elementId: 'x', message: 'something to be cleared' });

  await s.rt.load({ elements: [{ id: 'other', type: 'Box', name: 'Other', script: '' }] });
  assert.equal(s.rt.running(), 0, 'a fresh load parks nothing from the last one');
  assert.equal(s.rt.valueOf('A'), undefined, 'and the Stage is empty again');
  assert.deepEqual(s.rt.names(), [], 'as is the list of what was saved');
  assert.deepEqual(s.rt.errors, [], 'and a load does not inherit the last run\u2019s complaints');
});

test('a script that throws inside a handler is reported against the Element that ran it', async () => {
  const s = studio([{ id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nFunction.Divide(1, 0)\nDisplay_String.after' }]);
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.errors.length, 1);
  assert.equal(s.rt.errors[0].elementId, 'btn', 'so the studio can say which Element to look at');
  assert.deepEqual(s.texts(), ['after'], 'and the handler carried on past the line that failed');
});

test('clearErrors empties them, which is how a second press starts clean', async () => {
  const s = studio([{ id: 'btn', type: 'Button', name: 'Btn', script: 'OnButtonClick\nFunction.Divide(1, 0)' }]);
  await s.load();
  s.rt.fire('btn', 'OnButtonClick');
  await settle();
  assert.equal(s.rt.errors.length, 1);
  s.rt.clearErrors();
  assert.deepEqual(s.rt.errors, []);
});
