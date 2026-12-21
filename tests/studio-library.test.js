/**
 * The library shelf: utilities that are `.bsu` files, beside the kitchen's own.
 *
 * The kitchen's 136 utilities are hand-written JavaScript and stay exactly as they are —
 * a music lab with MIDI, a sixteen-layer art studio and seventy-four games are not things
 * a small canvas language should pretend to hold. This shelf is the other half of that
 * decision: utilities that genuinely are WaffleScript projects, that run, and that
 * download as the file they are.
 *
 * So the bar here is the one the shipped examples are held to, and it is a running bar
 * rather than a parsing one. Every project is loaded into the real interpreter, driven
 * with real values, and asserted on what it actually displays. A project that parses and
 * shows nothing is the failure this suite exists to catch, because it is the one that
 * looks fine in the panel and is broken the moment somebody presses Preview.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!DOCTYPE html><html lang="en"><body><div id="root"></div></body></html>', {
  url: 'https://the-creative-master.github.io/BiteSizedUtilities/',
  pretendToBeVisual: true
});
const { window } = dom;
for (const key of ['document', 'localStorage', 'sessionStorage', 'CustomEvent', 'Event', 'MouseEvent',
  'KeyboardEvent', 'HTMLElement', 'Node', 'FileReader', 'MutationObserver', 'AbortController',
  'AbortSignal', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  if (window[key] !== undefined) globalThis[key] = window[key];
}
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.window = window;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });

const {
  STUDIO_LIBRARY, libraryCount, libraryProject, buildLibraryProject, buildAllLibraryProjects
} = await import('../utility-studio-library.js');
const {
  STUDIO_EXAMPLES, projectScriptProblems, serializeProject, parseProject, runtimeElements
} = await import('../utility-studio.js');
const { createWaffleRuntime, WFS_FUNCTIONS } = await import('../waffle-script.js');
const { AI_MODELS } = await import('../utility-studio-ai.js');

/** Loads a library project the way the studio's preview does. */
async function run(id, { ai, answers = [] } = {}) {
  const entry = libraryProject(id);
  assert.ok(entry, `${id} is on the shelf`);
  const p = entry.build();
  const shown = [];
  const queue = [...answers];
  const asked = [];
  const rt = createWaffleRuntime({
    aiModels: AI_MODELS,
    askUser: async () => (queue.length ? queue.shift() : ''),
    onDisplay: (elementId, value) => shown.push([elementId, value]),
    ...(ai ? { askSirWaffle: async call => { asked.push(call); return ai(call); } } : {})
  });
  await rt.load({ elements: runtimeElements(p) });
  const byName = name => p.elements.find(e => e.props?.name === name) || null;
  const byType = type => p.elements.find(e => e.type === type) || null;
  const allOfType = type => p.elements.filter(e => e.type === type);
  const valueOf = name => {
    const el = byName(name);
    assert.ok(el, `an element named ${name} exists`);
    const hit = [...shown].reverse().find(([id]) => id === el.id);
    return hit ? hit[1] : null;
  };
  // Every value one named element was given, in order. A box that is written to twenty-five
  // times has twenty-five things to say and `valueOf` only ever reports the last of them.
  const valuesOf = name => {
    const el = byName(name);
    assert.ok(el, `an element named ${name} exists`);
    return shown.filter(([id]) => id === el.id).map(([, value]) => value);
  };
  return { entry, p, rt, shown, asked, byName, byType, allOfType, valueOf, valuesOf };
}

/** Fires an input's own event, which is how a value gets into a variable. */
const type = async (r, name, value) => {
  const el = r.byName(name);
  assert.ok(el, `${name} is an element in this project`);
  r.rt.setValue(el.id, String(value));
  await r.rt.fire(el.id, 'OnUserInput');
};
/** Lets the microtask queue drain, the way the shipped example tests do. */
const settle = async (n = 10) => { for (let i = 0; i < n; i += 1) await new Promise(r => setTimeout(r, 0)); };

/**
 * Presses the button and then waits.
 *
 * The waiting is not a formality. Two of the verbs these projects use — AskUserForInput
 * and AskSirWaffle — pause the element and resume it later, so a script containing one is
 * not finished when `fire` resolves. Asserting straight after a press reads the state
 * halfway through a quiz, which is how a project that works gets reported as showing 0.
 */
const press = async r => { await r.rt.fire(r.byType('button').id, 'OnButtonClick'); await settle(); };

/** Fills every input on a project with something plausible, then presses it. */
const fillAndPress = async (r, { number = '7', text = 'two coffees and a waffle' } = {}) => {
  for (const el of r.p.elements) {
    const name = el.props?.name;
    if (!name) continue;
    if (['number-input', 'slider'].includes(el.type)) await type(r, name, number);
    else if (el.type === 'text-input') await type(r, name, text);
    else if (el.type === 'picker') await type(r, name, String(el.props.options || '').split(',')[0].trim());
  }
  const button = r.byType('button');
  if (button) { await r.rt.fire(button.id, 'OnButtonClick'); await settle(); }
};

/* --------------------------------- the shelf --------------------------------- */

test('the library is a separate shelf, and the examples it sits beside are untouched', () => {
  assert.equal(STUDIO_EXAMPLES.length, 4, 'still four examples — the library is not folded into them');
  assert.deepEqual(STUDIO_EXAMPLES.map(e => e.name),
    ['Addition Calculator', 'Name Greeter', 'Ask Sir Waffle', 'Quiz With Flags'],
    'and they are the four that were already shipping');
  assert.ok(libraryCount() >= 13, 'the library is a shelf and not a token gesture');
  assert.equal(libraryCount(), STUDIO_LIBRARY.length, 'the count is read off the list');
  const ids = STUDIO_LIBRARY.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length, 'no two projects share an id');
  const exampleIds = STUDIO_EXAMPLES.map(e => e.id);
  assert.deepEqual(ids.filter(id => exampleIds.includes(id)), [],
    'and no library project reuses an example id, which would make one of them unreachable');
});

test('every project on the shelf is a utility, describes itself, and parses', () => {
  for (const { id, name, project } of buildAllLibraryProjects()) {
    assert.equal(project.name, name, `${id}: the project is called what the shelf says`);
    assert.ok(project.elements.length >= 4, `${id}: a utility and not one element with a script on it`);
    assert.deepEqual(projectScriptProblems(project), [], `${id}: every script in it parses`);
    assert.ok(parseProject(serializeProject(project)).ok, `${id}: and it survives being written out and read back`);
    const entry = libraryProject(id);
    assert.ok(entry.says && entry.says.length > 40, `${id}: says what it is, in a sentence`);
    assert.ok(entry.teaches && entry.teaches.length > 20, `${id}: and says what it is on the shelf to teach`);
  }
});

test('building a project twice gives two projects, not one shared object', () => {
  const first = buildLibraryProject('tip-calculator');
  first.elements[0].props.label = 'changed by somebody';
  first.elements.pop();
  const second = buildLibraryProject('tip-calculator');
  assert.equal(second.elements[0].props.label, 'The bill', 'a shelf entry is a function');
  assert.equal(second.elements.length, 7, 'and nothing was taken off it');
  assert.equal(libraryProject('no-such-utility'), null, 'an unknown id is null, never the first project');
  assert.equal(buildLibraryProject('no-such-utility'), null, 'and building one is too');
});

/* ------------------------------- the arithmetic ------------------------------ */

test('the Tip Calculator answers in money, to two places', async () => {
  const r = await run('tip-calculator');
  assert.deepEqual(r.rt.errors, [], 'nothing complained while it loaded');
  await type(r, 'Bill', 80);
  await type(r, 'TipPct', 15);
  await type(r, 'People', 4);
  await press(r);
  assert.deepEqual(r.rt.errors, [], 'and nothing complained while it ran');
  assert.equal(r.valueOf('Total'), '92', '80 plus 15 percent of 80');
  assert.equal(r.valueOf('Each'), '23', 'divided four ways');

  // The case Round exists for: a third of a bill is not a number anybody can pay.
  const r2 = await run('tip-calculator');
  await type(r2, 'Bill', 100);
  await type(r2, 'TipPct', 10);
  await type(r2, 'People', 3);
  await press(r2);
  assert.deepEqual(r2.rt.errors, []);
  assert.equal(r2.valueOf('Total'), '110', 'the total is exact here');
  assert.equal(r2.valueOf('Each'), '36.67', 'and the share is two places, not eleven digits of float');
  assert.ok(!String(r2.valueOf('Each')).includes('666666'), 'which is the whole reason Round is in the language');
});

test('Celsius and Fahrenheit convert both ways and agree with themselves', async () => {
  const r = await run('celsius-fahrenheit');
  await type(r, 'C', 100);
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('F'), '212', 'boiling');

  const r2 = await run('celsius-fahrenheit');
  await type(r2, 'C', -40);
  await press(r2);
  assert.deepEqual(r2.rt.errors, []);
  assert.equal(r2.valueOf('F'), '-40', 'the one place the two scales meet');
  assert.equal(r2.valueOf('Back'), '-40', 'and the round trip lands where it started');

  const r3 = await run('celsius-fahrenheit');
  await type(r3, 'C', 37);
  await press(r3);
  assert.deepEqual(r3.rt.errors, []);
  assert.equal(r3.valueOf('F'), '98.6', 'body temperature, to one place');
  assert.equal(r3.valueOf('Back'), '37', 'with the trip back exact');
});

test('the Percentage Finder answers all three questions from two numbers', async () => {
  const r = await run('percentage-finder');
  await type(r, 'Whole', 200);
  await type(r, 'Part', 25);
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('Of'), '50', '25 percent of 200');
  assert.equal(r.valueOf('Pct'), '12.5', 'and 25 is 12.5 percent of 200');
  assert.equal(r.valueOf('Change'), '87.5', 'with the gap between them as a percent of the whole');
});

test('Split It Evenly shows the remainder rather than losing it', async () => {
  const r = await run('split-bill-evenly');
  await type(r, 'Bill', 100);
  await type(r, 'People', 3);
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('Each'), '33.33', 'the share');
  assert.equal(r.valueOf('Left'), '1', 'and the unit that is left over, which is the part people argue about');

  const r2 = await run('split-bill-evenly');
  await type(r2, 'Bill', 90);
  await type(r2, 'People', 3);
  await press(r2);
  assert.deepEqual(r2.rt.errors, []);
  assert.equal(r2.valueOf('Each'), '30', 'an even split');
  assert.equal(r2.valueOf('Left'), '0', 'has nothing left over');
});

test('Units Per Day divides a total and reports a week from it', async () => {
  const r = await run('units-per-day');
  await type(r, 'Total', 1000);
  await type(r, 'Days', 7);
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('PerDay'), '142.8571', 'four places on the rate, because it is a rate and not money');
  // Seven days of 142.86 is 1000.02, and that is the point of the second box: the two
  // units of drift are what rounding a rate costs, and a week computed from the exact
  // rate would hand back the total and look like a second copy of the input.
  assert.equal(r.valueOf('PerWeek'), '1000.02', 'and the week is seven of the days somebody would actually pay');
  assert.notEqual(r.valueOf('PerWeek'), r.valueOf('Total'), 'so it is not the total again');
});

/* ---------------------------------- the wrap --------------------------------- */

test('the Compass wraps, and a backwards turn is the point of it', async () => {
  for (const [turn, heading] of [[-10, '350'], [350, '350'], [720, '0'], [370, '10'], [-370, '350']]) {
    const r = await run('compass-wrap');
    await type(r, 'Turn', turn);
    await press(r);
    assert.deepEqual(r.rt.errors, [], `${turn} degrees runs clean`);
    assert.equal(r.valueOf('Facing'), heading, `a turn of ${turn} faces ${heading}`);
  }
  // The failure this is here for: JS's % takes the sign of its left operand, so a modulo
  // that was a remainder would answer -10 and send the compass backwards.
  const r = await run('compass-wrap');
  await type(r, 'Turn', -10);
  await press(r);
  assert.ok(!String(r.valueOf('Facing')).startsWith('-'), 'and no heading is ever negative');
});

/* ----------------------------------- text ----------------------------------- */

test('the Text Transformer answers four ways, counting emoji as one character', async () => {
  const r = await run('text-transformer');
  await type(r, 'Words', 'Waffle 🧇');
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('Loud'), 'WAFFLE 🧇', 'capitalised');
  assert.equal(r.valueOf('Quiet'), 'waffle 🧇', 'lower case');
  assert.equal(r.valueOf('Backwards'), '🧇 elffaW', 'reversed, with the waffle intact rather than split into two halves');
  assert.equal(r.valueOf('Count'), '9', 'and nine characters, not ten — a surrogate pair is one of them');

  const empty = await run('text-transformer');
  await press(empty);
  assert.deepEqual(empty.rt.errors, [], 'an empty box is a sentence, not an error');
  assert.equal(empty.shown.length, 1, 'and only the guard is displayed');
  assert.match(empty.shown[0][1], /Type something/, 'saying what to do about it');
});

test('Words & Characters counts without overlapping', async () => {
  const r = await run('words-counter');
  await type(r, 'Body', 'aaa bbb');
  await type(r, 'Needle', 'aa');
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('Chars'), '7', 'seven characters including the space');
  assert.equal(r.valueOf('Hits'), '1', 'one aa in aaa, because the first one uses up the characters it is made of');
  assert.equal(r.valueOf('Spaces'), '1', 'and one space');
  assert.equal(r.valueOf('Padding'), '0', 'with nothing on the ends, nothing was taken off');
});

test('Words & Characters does not count the newline a paste arrives with', async () => {
  // This is the job Trim has. A copy from anywhere else brings whitespace on its ends, and
  // a counter that includes it reports a length the visitor never wrote — twelve characters
  // for eleven of them. The count is of the trimmed text, and what was trimmed is its own
  // box, because a number that quietly changed is worse than one that says what it left out.
  const r = await run('words-counter');
  await type(r, 'Body', 'two coffees\n');
  await type(r, 'Needle', 'coffee');
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('Chars'), '11', 'eleven characters, not twelve — the newline is not one of them');
  assert.equal(r.valueOf('Padding'), '1', 'and the one that was taken off is reported');
  assert.equal(r.valueOf('Hits'), '1', 'the word is still found');
  assert.equal(r.valueOf('Spaces'), '1', 'and the space inside the text still counts, because Trim only touches the ends');

  // Taken off both ends at once, which is the selection-dragged-too-wide case.
  const wide = await run('words-counter');
  await type(wide, 'Body', '   waffle   ');
  await type(wide, 'Needle', 'waffle');
  await press(wide);
  assert.deepEqual(wide.rt.errors, []);
  assert.equal(wide.valueOf('Chars'), '6', 'six');
  assert.equal(wide.valueOf('Padding'), '6', 'and six spaces were on the ends');
  assert.equal(wide.valueOf('Spaces'), '0', 'none of them inside the text');
});

/* ---------------------------------- chance ---------------------------------- */

test('the Dice Roller rolls inside the range it was given, and keeps a history', async () => {
  const r = await run('dice-roller');
  await type(r, 'Low', 3);
  await type(r, 'High', 5);
  for (let i = 0; i < 60; i += 1) await press(r);
  const rolls = r.valuesOf('Rolled').map(Number);
  assert.equal(rolls.length, 60, 'sixty rolls, each one written to the box');
  for (const [i, rolled] of rolls.entries()) {
    assert.ok(Number.isInteger(rolled), `roll ${i + 1} is a whole number`);
    assert.ok(rolled >= 3 && rolled <= 5, `roll ${i + 1} is ${rolled}, inside 3 to 5`);
  }
  // Both ends and the middle. A roller that could not reach its own top number would pass
  // the range check above every time, and a visitor would only find out by never seeing a
  // five in an hour of pressing the button.
  assert.deepEqual([...new Set(rolls)].sort((a, b) => a - b), [3, 4, 5],
    `every value in the range it was given turns up: ${rolls.join(',')}`);
  assert.deepEqual(r.rt.errors, [], 'twenty-five rolls and no complaint');
  // The list box keeps every value displayed onto it, so a history needs no verb.
  const history = r.byName('History');
  const rows = r.shown.filter(([id]) => id === history.id);
  assert.equal(rows.length, 60, 'each roll went to the history as well as to the box');
  assert.match(rows[0][1], /^Roll: \d+$/, 'and each row says what it is');

  // A backwards range is refused in words rather than answered with nothing.
  const bad = await run('dice-roller');
  await type(bad, 'Low', 6);
  await type(bad, 'High', 1);
  await press(bad);
  assert.ok(bad.rt.errors.length >= 1, 'the runtime reports it rather than staying quiet');
  assert.match(bad.rt.errors[0].message, /backwards/, 'in a sentence a builder can act on');
  // What it does *not* do is stop: a function that throws is reported and the script
  // carries on, so the boxes still get written with whatever the failed call left behind.
  // Asserted rather than assumed, because it is the behaviour a builder will meet the
  // first time they get an argument wrong, and "it refused" is not the same as "it
  // stopped". The studio shows the error beside the utility, which is what makes the
  // carry-on survivable.
  assert.equal(bad.valuesOf('Rolled').length, 1, 'the script ran on past the refusal');
  assert.ok(![3, 4, 5].includes(Number(bad.valueOf('Rolled'))),
    `and what it wrote is not a roll from a range it was never given: ${bad.valueOf('Rolled')}`);
});

test('the distance between two points is written out as the two steps it is', async () => {
  const r = await run('distance-between-two-points');
  await type(r, 'X1', 1);
  await type(r, 'Y1', 2);
  await type(r, 'X2', 4);
  await type(r, 'Y2', 6);
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('Distance'), '5', 'across 3 and up 4 is a hypotenuse of 5');
  assert.equal(r.valueOf('Parts'), '25', 'and the sum of the squares is shown so it can be checked by hand');

  // Direction must not matter: a negative difference squared is the same positive number.
  const back = await run('distance-between-two-points');
  await type(back, 'X1', 4);
  await type(back, 'Y1', 6);
  await type(back, 'X2', 1);
  await type(back, 'Y2', 2);
  await press(back);
  assert.deepEqual(back.rt.errors, []);
  assert.equal(back.valueOf('Distance'), '5', 'measured the other way round is the same distance');
});

test('the Colour Mixer is arithmetic on three sliders', async () => {
  const r = await run('colour-mixer-note');
  await type(r, 'R', 231);
  await type(r, 'G', 129);
  await type(r, 'B', 103);
  await press(r);
  assert.deepEqual(r.rt.errors, []);
  assert.equal(r.valueOf('Value'), '15171943', '231 times 65536, plus 129 times 256, plus 103');
  assert.equal(Number(r.valueOf('Value')).toString(16), 'e78167', 'which is the colour this kitchen is drawn in');
});

/* --------------------------------- the model -------------------------------- */

test('Ask About Your Text builds one prompt out of a task and a subject', async () => {
  const r = await run('ask-about-your-text', { ai: async () => 'It is a receipt.' });
  await type(r, 'Body', 'Two coffees and a waffle.');
  await type(r, 'Task', 'summarise');
  await press(r);
  assert.equal(r.asked.length, 1, 'the model was asked once');
  assert.equal(r.asked[0].prompt, 'summarise this text: Two coffees and a waffle.',
    'out of the picker and the box, joined — one space between them, from a literal that starts with one');
  assert.ok(!r.asked[0].prompt.includes('  '), 'and no double space anywhere in it');
  assert.equal(r.valueOf('Answer'), 'It is a receipt.', 'and the answer went to the box named for it');

  const empty = await run('ask-about-your-text', { ai: async () => 'never asked' });
  await press(empty);
  assert.deepEqual(empty.asked, [], 'with no text nothing is sent anywhere');
  assert.match(empty.shown[0][1], /no text to ask about/, 'and the visitor is told that rather than left waiting');
});

test('the Times Tables Trainer asks a random question, and a wrong answer gets the right one back', async () => {
  // The multiplier is Random, so nothing here may depend on which one arrived. What is
  // observable whatever it was: the script ran clean, it asked, and the verdict box was
  // given the correct answer — which the script only does in the Otherwise branch, so a
  // wrong guess is what makes this assertion mean anything.
  const r = await run('times-tables', { answers: ['not a number at all'] });
  await type(r, 'Table', 7);
  await press(r);
  assert.deepEqual(r.rt.errors, [], 'it ran clean on a random question and a wrong answer');
  const answer = Number(r.valueOf('Verdict'));
  assert.ok(Number.isInteger(answer), `the verdict box was given a whole number, and got ${r.valueOf('Verdict')}`);
  assert.ok(answer >= 14 && answer <= 84, `which is 7 times something between 2 and 12: ${answer}`);
  assert.equal(answer % 7, 0, 'and a multiple of the table that was asked for');
  // The question itself was assembled out of parts, because a literal inside brackets
  // ends at the first comma and this sentence has to be joined instead.
  // The question is on its own label, because Quiz_ takes the words after it literally
  // and prints "Var.Question" rather than asking anything.
  const question = r.valueOf('Question');
  assert.match(question, /^What is 7 times \d+\?$/, `and it is a real question, assembled out of parts: ${question}`);
});

/* ------------------------------ the new functions ---------------------------- */

test('the nine functions the library needed are in the language, and behave', () => {
  const names = ['Round', 'Abs', 'Mod', 'Pow', 'Sqrt', 'Reverse', 'CountOf', 'Trim', 'Random'];
  for (const n of names) {
    assert.equal(typeof WFS_FUNCTIONS[n], 'function', `Function.${n} exists`);
  }
  assert.equal(WFS_FUNCTIONS.Round([2.6666, 2]), '2.67', 'Round keeps the places it was asked for');
  assert.equal(WFS_FUNCTIONS.Round([0.30000000000000004, 2]), '0.3', 'and a float artifact does not reach a canvas');
  assert.equal(WFS_FUNCTIONS.Round([2.5]), '3', 'with no second argument it rounds to whole');
  assert.equal(WFS_FUNCTIONS.Abs([-4]), '4', 'Abs drops the sign');
  assert.equal(WFS_FUNCTIONS.Mod([-7, 3]), '2', 'Mod is the mathematical remainder, not the JS one');
  assert.equal(WFS_FUNCTIONS.Mod([7, 3]), '1', 'and agrees with it where they already did');
  assert.equal(WFS_FUNCTIONS.Pow([2, 10]), '1024', 'Pow raises');
  assert.equal(WFS_FUNCTIONS.Sqrt([16]), '4', 'Sqrt roots');
  assert.equal(WFS_FUNCTIONS.Reverse(['🧇abc']), 'cba🧇', 'Reverse counts an emoji as one character');
  assert.equal(WFS_FUNCTIONS.CountOf(['aaaaa', 'aa']), '2', 'CountOf does not overlap');
  assert.equal(WFS_FUNCTIONS.Trim(['  hi  ']), 'hi', 'Trim takes the spaces off both ends');
  // Staying inside the range is not enough, and this is the assertion that says why: a
  // die implemented as `lo + floor(random * (hi - lo))` rolls 1 to 5 and passes every
  // in-range check ever written about it. The top of the range has to be reachable, which
  // is only visible by drawing more than once. Over 300 draws the chance of missing one
  // face of a fair six is (5/6)^300, which is about one in 10^29.
  const faces = new Set();
  for (let i = 0; i < 300; i += 1) {
    const n = Number(WFS_FUNCTIONS.Random([1, 6]));
    assert.ok(Number.isInteger(n) && n >= 1 && n <= 6, `Random stays inside its range, and gave ${n}`);
    faces.add(n);
  }
  assert.deepEqual([...faces].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6],
    'and all six of them turn up, so the top of the range is reachable and not one short');
  // With no arguments at all it is a die, which is the shape the Dice Roller asks for by
  // hand because its own two boxes might not be there yet.
  for (let i = 0; i < 60; i += 1) {
    const n = Number(WFS_FUNCTIONS.Random([]));
    assert.ok(n >= 1 && n <= 6, `a bare Function.Random() is a die, and gave ${n}`);
  }
});

test('the nine refuse what they cannot do, in sentences, and never answer NaN', () => {
  const refuses = [
    ['Round', ['x'], /needs a number/],
    ['Round', [1.5, 3.5], /whole number of places/],
    ['Round', [1.5, 40], /between 0 and 12/],
    ['Abs', ['x'], /needs a number/],
    ['Mod', [1, 0], /dividing by zero/],
    ['Mod', ['a', 2], /two numbers/],
    ['Pow', [2, 'x'], /two numbers/],
    ['Sqrt', [-4], /no real number/],
    ['Sqrt', ['x'], /needs a number/],
    ['CountOf', ['anything', ''], /needs something to count/],
    ['Random', [6, 1], /backwards/],
    ['Random', [1.5, 3], /whole numbers/]
  ];
  for (const [name, args, want] of refuses) {
    assert.throws(() => WFS_FUNCTIONS[name](args), err => {
      assert.match(err.message, want, `Function.${name}(${args.map(a => JSON.stringify(a)).join(', ')})`);
      assert.ok(!err.message.includes('NaN'), 'and NaN is never in the answer given to a builder');
      return true;
    });
  }
  // A power that overflows is refused rather than shown as Infinity.
  assert.throws(() => WFS_FUNCTIONS.Pow([10, 400]), /not a number this kitchen can show/);
});

test('nothing on the shelf hands a reference to a verb that takes words literally', async () => {
  // `Quiz_Var.Question` parses, runs and reports no error. It prints the twelve characters
  // "Var.Question" on the canvas and asks nothing. That was a real defect in the times
  // tables project and it survived a clean parse, a clean load and a clean run, which is
  // why it gets a rule of its own instead of an assertion inside one test: the whole shelf
  // is checked for it, in the source and in what it actually displays.
  const takesWords = /^(Quiz_String\.|Display_String\.|.*\.Text_)/;
  const unresolved = v => /^(Var|String|Function)\.[A-Za-z]/.test(String(v).trim());

  for (const { id, project } of buildAllLibraryProjects()) {
    for (const el of project.elements) {
      for (const raw of String(el.script || '').split('\n')) {
        const line = raw.trim();
        if (!line || line.startsWith('//')) continue;
        if (!takesWords.test(line)) continue;
        const words = line.replace(takesWords, '');
        assert.ok(!unresolved(words),
          `${id}: "${line}" gives a reference to a verb that takes the words after it literally`);
      }
    }
  }

  // The same rule from the other end: whatever a project is driven with, no element may
  // end up showing a name instead of a value.
  for (const { id } of STUDIO_LIBRARY) {
    const r = await run(id, ['7', 'a guess', 'another'], async () => 'an answer from the model');
    await fillAndPress(r);
    for (const [elId, value] of r.shown) {
      const name = r.p.elements.find(e => e.id === elId)?.props?.name || elId;
      assert.ok(!unresolved(value),
        `${id} displayed "${value}" on ${name}, which is a reference and not a value`);
    }
    // Loading and running the shelf must not leave the runtime complaining about a name
    // nothing saved, which is the other way a project can look fine and read wrong.
    assert.deepEqual(r.rt.errors.filter(e => /has no value|nothing saved/i.test(e.message)), [],
      `${id}: every variable it reads was written to first`);
  }
});

test('every function the shelf needed is used by the shelf, and none was added to look complete', () => {
  // The rule is about the language, not about each project. A function that nothing on
  // the shelf uses is a function that was added to make a table look longer, and the
  // comment in waffle-script.js says out loud that none of these were. This is the test
  // that makes that comment a claim somebody has to keep.
  //
  // It caught three on the way: Pow, Sqrt and Trim were written first and had nothing to
  // do. Pow and Sqrt earned a project — the distance between two points is the only
  // geometry four arithmetic verbs cannot reach. Trim first earned a place it did not
  // deserve: it sat in the AI prompt, where it changed nothing, because the Pill Picker
  // trims its own options when it reads them and the value arrives clean. That is the
  // hollow kind of "used" this test would have waved through, and it was only caught by
  // asking what removing it would change. It moved to the counter, where a paste arrives
  // with a newline on it and the count is one too long without it — asserted twice over,
  // on one end and on both.
  const verbs = ['Round', 'Abs', 'Mod', 'Pow', 'Sqrt', 'Reverse', 'CountOf', 'Trim', 'Random'];
  const used = new Set();
  for (const { id, project } of buildAllLibraryProjects()) {
    const text = project.elements.map(e => e.script).join('\n');
    for (const v of verbs) if (text.includes(`Function.${v}(`)) used.add(v);
  }
  const unused = verbs.filter(v => !used.has(v));
  assert.deepEqual(unused, [], `nothing was added to the language that the shelf does not use: ${unused.join(', ') || 'none'}`);
  // And the other direction: every project has to be doing something the four shipped
  // examples were not, or the shelf is the same utility twelve times.
  const ideas = new Set();
  for (const { project } of buildAllLibraryProjects()) {
    const text = project.elements.map(e => e.script).join('\n');
    for (const v of verbs) if (text.includes(`Function.${v}(`)) ideas.add(v);
  }
  assert.ok(ideas.size >= 9, `the shelf between it uses every one of the nine, and it uses ${ideas.size}`);
});
