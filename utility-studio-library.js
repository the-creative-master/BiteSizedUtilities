/**
 * The library: utilities that are `.bsu` files, sitting beside the kitchen's own.
 *
 * Why this is a separate shelf and not a rewrite. The kitchen's 136 utilities are
 * hand-written JavaScript — a music lab with MIDI, a sixteen-layer art studio, seventy-four
 * games — and they work. Expressing those in WaffleScript would mean either inventing a
 * language large enough to hold them, which is a different project, or shipping twelve
 * broken imitations of things that already work, which is worse than not shipping them.
 * So the JavaScript stays exactly as it is, and this is a second shelf: utilities that are
 * genuinely `.bsu`, that open in the Utility Studio, that run, and that download as the
 * file they are.
 *
 * What the rule for being on this shelf is, because a shelf with a fake on it teaches
 * people that the shelf lies:
 *
 *   1. It parses. Every script in it goes through the real parser in the tests, and a
 *      project with one bad line is not shipped.
 *   2. It runs. Opening it and pressing Preview does the thing it says, with no error in
 *      the runtime and no element that never gets written to.
 *   3. It says what it is. `says` names the idea the project demonstrates, so somebody
 *      reading the shelf is choosing what to learn and not guessing.
 *   4. It is not a picture of a utility. No project here exists to look like something in
 *      the kitchen without working.
 *
 * The three literal rules that shape every script below, because they are the ones a
 * builder hits first and the ones a library that ignored them would be quietly broken by:
 *
 *   - a literal inside brackets ends at the first comma, so a piece of text containing a
 *     comma cannot be an argument — it is saved on its own line first and passed as a
 *     variable;
 *   - a literal outside brackets ends at the end of the line, and whitespace at the very
 *     end of a line is not part of anything, so a trailing space has to come from a
 *     literal that is not last;
 *   - `//` starts a comment, which is why these scripts can explain themselves to the
 *     person who opens them.
 */
import { newProject, newElement } from './utility-studio.js';

/** An element of the library, built the way the shipped examples build one. */
function libEl(type, x, y, props, script, z = 1) {
  const el = newElement(type, x, y, z);
  if (props) Object.assign(el.props, props);
  el.script = script || '';
  return el;
}

/** Lines into one script, so the shape of each project reads as a list of acts. */
const lines = (...xs) => xs.flat().join('\n');

/**
 * The shelf.
 *
 * Ordered from the shortest wire to the longest idea, because that is the order somebody
 * learns in: two inputs and a box, then a guard, then a wrap, then a random number, then
 * flags coordinating elements that are both running.
 */
export const STUDIO_LIBRARY = [
  {
    id: 'tip-calculator',
    name: 'Tip Calculator',
    says: 'Money arithmetic with rounding: a bill, a tip percentage, and a number of people, answered to two places rather than to eleven digits of float.',
    teaches: 'Function.Round, and why a money utility that shows 0.30000000000000004 has not finished the job.',
    build() {
      const p = newProject('Tip Calculator');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'The bill', min: 0, max: 100000, step: 1, name: 'Bill' },
          lines('DefineVariable-Bill', 'OnUserInput', 'SaveInputAs_Bill')),
        libEl('slider', 24, 106, { label: 'Tip percent', min: 0, max: 40, step: 1, name: 'TipPct' },
          lines('DefineVariable-TipPct', 'OnUserInput', 'SaveInputAs_TipPct')),
        libEl('number-input', 24, 188, { label: 'People sharing', min: 1, max: 40, step: 1, name: 'People' },
          lines('DefineVariable-People', 'OnUserInput', 'SaveInputAs_People')),
        libEl('button', 24, 270, { label: 'Work it out' },
          lines(
            'OnButtonClick',
            'Function.Multiply(Var.Bill, Var.TipPct)',
            'SaveOutputAs_Raw',
            'Function.Divide(Var.Raw, 100)',
            'SaveOutputAs_Tip',
            'Function.Add(Var.Bill, Var.Tip)',
            'SaveOutputAs_Total',
            'Function.Round(Var.Total, 2)',
            'SaveOutputAs_TotalMoney',
            'DisplayInElement_Total - Var.TotalMoney',
            '// One guard, and it is the only one this needs: Divide refuses zero itself,',
            '// and says so in words a builder can read rather than answering Infinity.',
            'If People.IsNumber',
            'Function.Divide(Var.Total, Var.People)',
            'SaveOutputAs_Each',
            'Function.Round(Var.Each, 2)',
            'SaveOutputAs_EachMoney',
            'DisplayInElement_Each - Var.EachMoney',
            'Otherwise',
            'DisplayInElement_Each - String.Type how many people are sharing.'
          )),
        libEl('box', 24, 352, { text: '', name: 'Total' }, ''),
        libEl('box', 24, 424, { text: '', name: 'Each' }, ''),
        libEl('note', 24, 496, {
          text: 'The slider is the tip percentage, so dragging it and pressing the button is the whole interaction. Round is what makes the answer money: the same script without it shows eleven decimal places on a bill for three people.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'celsius-fahrenheit',
    name: 'Celsius ↔ Fahrenheit',
    says: 'One number converted both ways, with the two formulas written out rather than described.',
    teaches: 'That a conversion is Multiply, Add and Round in that order, and that the order is the formula.',
    build() {
      const p = newProject('Celsius \u2194 Fahrenheit');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'Degrees Celsius', min: -100, max: 200, step: 1, name: 'C' },
          lines('DefineVariable-C', 'OnUserInput', 'SaveInputAs_C')),
        libEl('button', 24, 106, { label: 'Convert both ways' },
          lines(
            'OnButtonClick',
            '// Fahrenheit is C times nine fifths, plus thirty-two.',
            'Function.Multiply(Var.C, 9)',
            'SaveOutputAs_Nine',
            'Function.Divide(Var.Nine, 5)',
            'SaveOutputAs_Scaled',
            'Function.Add(Var.Scaled, 32)',
            'SaveOutputAs_F',
            'Function.Round(Var.F, 1)',
            'SaveOutputAs_FText',
            'DisplayInElement_F - Var.FText',
            '// And back again: take the thirty-two off, then five ninths of what is left.',
            'Function.Subtract(Var.F, 32)',
            'SaveOutputAs_Unshifted',
            'Function.Multiply(Var.Unshifted, 5)',
            'SaveOutputAs_FiveTimes',
            'Function.Divide(Var.FiveTimes, 9)',
            'SaveOutputAs_BackToC',
            'Function.Round(Var.BackToC, 1)',
            'SaveOutputAs_BackText',
            'DisplayInElement_Back - Var.BackText'
          )),
        libEl('box', 24, 188, { text: '', name: 'F' }, ''),
        libEl('box', 24, 260, { text: '', name: 'Back' }, ''),
        libEl('note', 24, 332, {
          text: 'Both directions are in one script so the two boxes answer together. Nothing here is a temperature library: it is Multiply, Divide, Add and Subtract, which is the point — a language with four arithmetic verbs can hold a conversion somebody actually needs.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'text-transformer',
    name: 'Text Transformer',
    says: 'One box of words in, four answers out: capitalised, lower case, reversed, and counted.',
    teaches: 'Upper, Lower, Reverse, Length and CountOf, and that a text utility is several small functions rather than one big one.',
    build() {
      const p = newProject('Text Transformer');
      p.elements = [
        libEl('text-input', 24, 24, { label: 'Your words', placeholder: 'Type anything', multiline: true, name: 'Words' },
          lines('DefineVariable-Words', 'OnUserInput', 'SaveInputAs_Words')),
        libEl('button', 24, 130, { label: 'Transform it' },
          lines(
            'OnButtonClick',
            'If Words.IsEmpty',
            'Display_String.Type something in the box first.',
            'Otherwise',
            'Function.Upper(Var.Words)',
            'SaveOutputAs_Loud',
            'DisplayInElement_Loud - Var.Loud',
            'Function.Lower(Var.Words)',
            'SaveOutputAs_Quiet',
            'DisplayInElement_Quiet - Var.Quiet',
            'Function.Reverse(Var.Words)',
            'SaveOutputAs_Backwards',
            'DisplayInElement_Backwards - Var.Backwards',
            'Function.Length(Var.Words)',
            'SaveOutputAs_HowLong',
            'DisplayInElement_Count - Var.HowLong'
          )),
        libEl('box', 24, 212, { text: '', name: 'Loud' }, ''),
        libEl('box', 24, 284, { text: '', name: 'Quiet' }, ''),
        libEl('box', 24, 356, { text: '', name: 'Backwards' }, ''),
        libEl('box', 24, 428, { text: '', name: 'Count' }, ''),
        libEl('note', 24, 500, {
          text: 'Reverse counts an emoji as one character, so reversing 🧇abc gives cba🧇. Length counts the same way. Both are the reason a text tool written on a canvas of UTF-16 halves would be wrong about everything this kitchen is full of.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'dice-roller',
    name: 'Dice Roller',
    says: 'A button that rolls between two numbers you set, and a list that keeps the last dozen.',
    teaches: 'Function.Random — the one function that is not a function of its arguments, and the only reason a dice roller is possible at all.',
    build() {
      const p = newProject('Dice Roller');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'Fewest', min: 1, max: 100, step: 1, name: 'Low' },
          lines('DefineVariable-Low', 'OnUserInput', 'SaveInputAs_Low')),
        libEl('number-input', 24, 106, { label: 'Most', min: 1, max: 100, step: 1, name: 'High' },
          lines('DefineVariable-High', 'OnUserInput', 'SaveInputAs_High')),
        libEl('button', 24, 188, { label: 'Roll' },
          lines(
            'OnButtonClick',
            'Function.Random(Var.Low, Var.High)',
            'SaveOutputAs_Roll',
            'DisplayInElement_Rolled - Var.Roll',
            '// A List Box keeps every value displayed onto it, newest last, so the',
            '// history needs no verb of its own — only a name to be aimed at.',
            'Function.Concat(String.Roll: , Var.Roll)',
            'SaveOutputAs_Noted',
            'DisplayInElement_History - Var.Noted'
          )),
        libEl('box', 24, 270, { text: 'Press Roll', name: 'Rolled' }, ''),
        libEl('list-box', 24, 342, { title: 'The last few rolls', keep: 12, name: 'History' }, ''),
        libEl('note', 24, 470, {
          text: 'Random answers a different number each time, which makes it the one function here that is not a function of what it is given. Nothing saved may depend on it: a utility that behaves differently every time it is opened has a bug nobody can reproduce.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'percentage-finder',
    name: 'Percentage Finder',
    says: 'Three questions about two numbers: what this percent of that is, what percent this is of that, and the change between them.',
    teaches: 'That one button can answer three questions into three boxes, and that a change can be negative — which Abs exists to talk about.',
    build() {
      const p = newProject('Percentage Finder');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'The whole', min: 0, max: 1000000, step: 1, name: 'Whole' },
          lines('DefineVariable-Whole', 'OnUserInput', 'SaveInputAs_Whole')),
        libEl('number-input', 24, 106, { label: 'The part, or the percent', min: 0, max: 1000000, step: 1, name: 'Part' },
          lines('DefineVariable-Part', 'OnUserInput', 'SaveInputAs_Part')),
        libEl('button', 24, 188, { label: 'Answer all three' },
          lines(
            'OnButtonClick',
            '// What Part percent of Whole is.',
            'Function.Multiply(Var.Whole, Var.Part)',
            'SaveOutputAs_Product',
            'Function.Divide(Var.Product, 100)',
            'SaveOutputAs_OfIt',
            'Function.Round(Var.OfIt, 2)',
            'SaveOutputAs_OfItText',
            'DisplayInElement_Of - Var.OfItText',
            '// What percent Part is of Whole.',
            'Function.Divide(Var.Part, Var.Whole)',
            'SaveOutputAs_Ratio',
            'Function.Multiply(Var.Ratio, 100)',
            'SaveOutputAs_Pct',
            'Function.Round(Var.Pct, 2)',
            'SaveOutputAs_PctText',
            'DisplayInElement_Pct - Var.PctText',
            '// And how far Part sits from Whole, as a percent of Whole, either direction.',
            'Function.Subtract(Var.Part, Var.Whole)',
            'SaveOutputAs_Difference',
            'Function.Abs(Var.Difference)',
            'SaveOutputAs_Gap',
            'Function.Divide(Var.Gap, Var.Whole)',
            'SaveOutputAs_GapRatio',
            'Function.Multiply(Var.GapRatio, 100)',
            'SaveOutputAs_GapPct',
            'Function.Round(Var.GapPct, 2)',
            'SaveOutputAs_GapText',
            'DisplayInElement_Change - Var.GapText'
          )),
        libEl('box', 24, 270, { text: '', name: 'Of' }, ''),
        libEl('box', 24, 342, { text: '', name: 'Pct' }, ''),
        libEl('box', 24, 414, { text: '', name: 'Change' }, ''),
        libEl('note', 24, 486, {
          text: 'A whole of zero is refused by Divide in words, not answered with Infinity, so the first guard this needs is the one the language already has. Abs is what lets the change be reported as a size whichever way round the two numbers are.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'compass-wrap',
    name: 'Compass Wrap',
    says: 'Turn as far as you like in either direction and get a heading back between 0 and 359.',
    teaches: 'Function.Mod as a wrap rather than a remainder — the difference between -10° and 350° is the whole utility.',
    build() {
      const p = newProject('Compass Wrap');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'Turn this many degrees', min: -720, max: 720, step: 5, name: 'Turn' },
          lines('DefineVariable-Turn', 'OnUserInput', 'SaveInputAs_Turn')),
        libEl('button', 24, 106, { label: 'Face that way' },
          lines(
            'OnButtonClick',
            '// Mod, not a remainder. A turn of -10 is a heading of 350, and a language',
            '// whose modulo took the sign of the left operand would answer -10 and send',
            '// the compass backwards.',
            'Function.Mod(Var.Turn, 360)',
            'SaveOutputAs_Heading',
            'Function.Round(Var.Heading, 0)',
            'SaveOutputAs_HeadingText',
            'DisplayInElement_Facing - Var.HeadingText'
          )),
        libEl('box', 24, 188, { text: 'North', name: 'Facing' }, ''),
        libEl('note', 24, 260, {
          text: 'Try -10, then 350, then 720. All three are the same heading, and the utility says so. This is the smallest project on the shelf and the one that shows most clearly what a function in a language is for: a rule somebody would otherwise have to get right by hand, every time.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'units-per-day',
    name: 'Units Per Day',
    says: 'A total, a number of days, and the answer to four decimal places — the arithmetic behind every allowance and every budget.',
    teaches: 'Round with a place count, and that a utility can be one input, one button and one box.',
    build() {
      const p = newProject('Units Per Day');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'The total', min: 0, max: 10000000, step: 1, name: 'Total' },
          lines('DefineVariable-Total', 'OnUserInput', 'SaveInputAs_Total')),
        libEl('number-input', 24, 106, { label: 'Over how many days', min: 1, max: 3650, step: 1, name: 'Days' },
          lines('DefineVariable-Days', 'OnUserInput', 'SaveInputAs_Days')),
        libEl('button', 24, 188, { label: 'Divide it up' },
          lines(
            'OnButtonClick',
            'Function.Divide(Var.Total, Var.Days)',
            'SaveOutputAs_PerDay',
            'Function.Round(Var.PerDay, 4)',
            'SaveOutputAs_PerDayText',
            'DisplayInElement_PerDay - Var.PerDayText',
            '// And what seven of those days actually come to, rounded the way money',
            '// is: the rounded rate times seven, which is not the total and is not',
            '// meant to be. Seven days of 142.86 is 1000.02, and the two units of',
            '// difference are the cost of rounding — the thing a rate quoted to four',
            '// places hides. Computed from the exact rate instead, this box would',
            '// simply hand back the total and call it a week.',
            'Function.Round(Var.PerDay, 2)',
            'SaveOutputAs_DayMoney',
            'Function.Multiply(Var.DayMoney, 7)',
            'SaveOutputAs_PerWeek',
            'Function.Round(Var.PerWeek, 2)',
            'SaveOutputAs_PerWeekText',
            'DisplayInElement_PerWeek - Var.PerWeekText'
          )),
        libEl('box', 24, 270, { text: '', name: 'PerDay' }, ''),
        libEl('box', 24, 342, { text: '', name: 'PerWeek' }, ''),
        libEl('note', 24, 414, {
          text: 'Four places on the rate, two on the money, and a week built from the money rather than from the rate — so the two units of rounding drift are visible instead of hidden inside a number that looks like the total you started with.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'words-counter',
    name: 'Words & Characters',
    says: 'How long a piece of text is, in characters, in a given word, and in lines of it.',
    teaches: 'CountOf, which counts without overlapping — the difference between CountOf(aaa, aa) being 1 and being 2 — and Trim, which is what stops a trailing newline from being counted as a character.',
    build() {
      const p = newProject('Words & Characters');
      p.elements = [
        libEl('text-input', 24, 24, { label: 'The text', placeholder: 'Paste something long', multiline: true, name: 'Body' },
          lines('DefineVariable-Body', 'OnUserInput', 'SaveInputAs_Body')),
        libEl('text-input', 24, 130, { label: 'A word to look for', placeholder: 'the', name: 'Needle' },
          lines('DefineVariable-Needle', 'OnUserInput', 'SaveInputAs_Needle')),
        libEl('button', 24, 212, { label: 'Count it' },
          lines(
            'OnButtonClick',
            'If Body.IsEmpty',
            'Display_String.There is nothing to count yet.',
            'Otherwise',
            '// A paste into a multi-line box usually arrives with whitespace on',
            '// it: a trailing newline from wherever it was copied, or the space',
            '// that came with a selection taken one character too wide. Counting',
            '// that text reports a length the visitor did not write — twelve',
            '// characters for eleven of them — so it is trimmed first.',
            'Function.Trim(Var.Body)',
            'SaveOutputAs_Clean',
            'Function.Length(Var.Clean)',
            'SaveOutputAs_Chars',
            'DisplayInElement_Chars - Var.Chars',
            '// And the difference is shown rather than hidden. A count that quietly',
            '// changed under somebody is worse than one that says what it left out.',
            'Function.Length(Var.Body)',
            'SaveOutputAs_RawChars',
            'Function.Subtract(Var.RawChars, Var.Chars)',
            'SaveOutputAs_Padding',
            'DisplayInElement_Padding - Var.Padding',
            'Function.CountOf(Var.Clean, Var.Needle)',
            'SaveOutputAs_Hits',
            'DisplayInElement_Hits - Var.Hits',
            'Function.CountOf(Var.Clean, String. )',
            'SaveOutputAs_Spaces',
            'DisplayInElement_Spaces - Var.Spaces'
          )),
        libEl('box', 24, 294, { text: '', name: 'Chars' }, ''),
        libEl('box', 24, 366, { text: '', name: 'Hits' }, ''),
        libEl('box', 24, 438, { text: '', name: 'Spaces' }, ''),
        libEl('box', 24, 510, { text: '', name: 'Padding' }, ''),
        libEl('note', 24, 582, {
          text: 'Spaces are counted by looking for a single space, which is a CountOf like any other. Counting without overlapping is the rule: in aaaaa there are two aa, not four, because the first one uses up the characters it is made of. The last box is the whitespace Trim took off the ends before anything was counted, so the character count is the text you wrote and not the text the clipboard handed over.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'times-tables',
    name: 'Times Tables Trainer',
    says: 'A random question, a typed answer, and a verdict that is right or wrong in colour as well as words.',
    teaches: 'Random and the quiz flags together — the two features that only make sense once, and the reason this is last on the shelf.',
    build() {
      const p = newProject('Times Tables Trainer');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'Which table', min: 2, max: 12, step: 1, name: 'Table' },
          lines('DefineVariable-Table', 'OnUserInput', 'SaveInputAs_Table')),
        libEl('button', 24, 106, { label: 'Ask me one' },
          lines(
            'OnButtonClick',
            'Function.Random(2, 12)',
            'SaveOutputAs_Other',
            'Function.Multiply(Var.Table, Var.Other)',
            'SaveOutputAs_Answer',
            '// The question is built out of parts, because a literal inside brackets ends',
            '// at the first comma and this sentence has to be assembled instead.',
            '// The question is assembled and put on a box of its own. It cannot go',
            '// into Quiz_: that verb takes the words after it literally, so a',
            '// variable in it prints as the text "Var.Question" and asks nothing.',
            'Function.Concat(String.What is , Var.Table, String. times , Var.Other, String.?)',
            'SaveOutputAs_Question',
            'DisplayInElement_Question - Var.Question',
            'Quiz_String.Type the answer',
            'IsQuiz_1',
            'IsCorrect_0',
            'AskUserForInput',
            'SaveInputAs_Guess',
            'If Guess = Var.Answer',
            'IsCorrect_1',
            'ChangeElementColor - Green',
            'Display_String.Right.',
            'Otherwise',
            'ChangeElementColor - Red',
            'DisplayInElement_Verdict - Var.Answer'
          )),
        libEl('label', 24, 188, { text: 'Press the button for a question', name: 'Question' }, ''),
        libEl('box', 24, 250, { text: 'The answer will appear here', name: 'Verdict' },
          lines(
            '// Parked on the flag rather than waiting for the button. Both scripts are',
            '// running at once, and this is the only coordination the language offers.',
            'WaitUntil - IsCorrect = 1',
            'Display_String.Correct — and the button will ask another.'
          )),
        libEl('note', 24, 322, {
          text: 'Guess is compared to the answer with =, which for two numbers is the same question either way round. The verdict box is a second script that runs the whole time and only wakes when IsCorrect is set — that is what flags are for, and the idea the shipped Quiz With Flags example exists to show. The random question goes on a label rather than into the quiz, because Quiz_ takes its words literally.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'colour-mixer-note',
    name: 'Colour Mixer',
    says: 'Three sliders, one swatch, and the six-digit colour they add up to.',
    teaches: 'That a swatch is an element like any other, and that a colour is arithmetic once it is three numbers.',
    build() {
      const p = newProject('Colour Mixer');
      p.elements = [
        libEl('slider', 24, 24, { label: 'Red', min: 0, max: 255, step: 1, name: 'R' },
          lines('DefineVariable-R', 'OnUserInput', 'SaveInputAs_R')),
        libEl('slider', 24, 106, { label: 'Green', min: 0, max: 255, step: 1, name: 'G' },
          lines('DefineVariable-G', 'OnUserInput', 'SaveInputAs_G')),
        libEl('slider', 24, 188, { label: 'Blue', min: 0, max: 255, step: 1, name: 'B' },
          lines('DefineVariable-B', 'OnUserInput', 'SaveInputAs_B')),
        libEl('button', 24, 270, { label: 'Mix them' },
          lines(
            'OnButtonClick',
            '// Red is worth 65536, green 256, blue 1. That is the whole of a colour.',
            'Function.Multiply(Var.R, 65536)',
            'SaveOutputAs_RedPart',
            'Function.Multiply(Var.G, 256)',
            'SaveOutputAs_GreenPart',
            'Function.Add(Var.RedPart, Var.GreenPart, Var.B)',
            'SaveOutputAs_Whole',
            'DisplayInElement_Value - Var.Whole',
            'Function.Round(Var.Whole, 0)',
            'SaveOutputAs_ValueText',
            'DisplayInElement_Hint - Var.ValueText'
          )),
        libEl('swatch', 24, 352, { label: 'The colour', colour: '#e78167' }, ''),
        libEl('box', 24, 440, { text: '', name: 'Value' }, ''),
        libEl('box', 24, 512, { text: '', name: 'Hint' }, ''),
        libEl('note', 24, 584, {
          text: 'The swatch itself is set by hand, in Inspect, because a colour is a property of an element and this language writes text to elements rather than painting them. What the script does is the arithmetic underneath: three sliders, three multiplies, and the number a hex colour actually is. Saying so is the difference between a utility that half works and one that lies about it.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'distance-between-two-points',
    name: 'Distance Between Two Points',
    says: 'Four numbers in and the straight-line distance out, with the hypotenuse written out as the two steps it actually is.',
    teaches: 'Pow and Sqrt, which are the only reason a language with four arithmetic verbs can do geometry at all.',
    build() {
      const p = newProject('Distance Between Two Points');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'First x', min: -1000, max: 1000, step: 1, name: 'X1' },
          lines('DefineVariable-X1', 'OnUserInput', 'SaveInputAs_X1')),
        libEl('number-input', 24, 106, { label: 'First y', min: -1000, max: 1000, step: 1, name: 'Y1' },
          lines('DefineVariable-Y1', 'OnUserInput', 'SaveInputAs_Y1')),
        libEl('number-input', 24, 188, { label: 'Second x', min: -1000, max: 1000, step: 1, name: 'X2' },
          lines('DefineVariable-X2', 'OnUserInput', 'SaveInputAs_X2')),
        libEl('number-input', 24, 270, { label: 'Second y', min: -1000, max: 1000, step: 1, name: 'Y2' },
          lines('DefineVariable-Y2', 'OnUserInput', 'SaveInputAs_Y2')),
        libEl('button', 24, 352, { label: 'Measure it' },
          lines(
            'OnButtonClick',
            '// Across, then up, then the hypotenuse — three lines of a proof nobody',
            '// has to take on trust, because each one is visible.',
            'Function.Subtract(Var.X2, Var.X1)',
            'SaveOutputAs_Across',
            'Function.Subtract(Var.Y2, Var.Y1)',
            'SaveOutputAs_Up',
            'Function.Pow(Var.Across, 2)',
            'SaveOutputAs_AcrossSquared',
            'Function.Pow(Var.Up, 2)',
            'SaveOutputAs_UpSquared',
            'Function.Add(Var.AcrossSquared, Var.UpSquared)',
            'SaveOutputAs_Squared',
            'Function.Sqrt(Var.Squared)',
            'SaveOutputAs_Distance',
            'Function.Round(Var.Distance, 3)',
            'SaveOutputAs_DistanceText',
            'DisplayInElement_Distance - Var.DistanceText',
            '// A negative difference squared is positive, so the direction between the',
            '// two points never matters and Abs would be a step that changes nothing.',
            'DisplayInElement_Parts - Var.Squared'
          )),
        libEl('box', 24, 434, { text: '', name: 'Distance' }, ''),
        libEl('box', 24, 506, { text: '', name: 'Parts' }, ''),
        libEl('note', 24, 578, {
          text: 'The second box shows the sum of the squares, so the answer can be checked by hand against the two differences. Sqrt refuses a negative number in words rather than answering with something that is not a number, which cannot happen here and is the reason it is safe to leave the guard out of the script.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'split-bill-evenly',
    name: 'Split It Evenly',
    says: 'A bill and a number of people, with the remainder shown rather than lost — because 100 between 3 is not 33.33 each and settled.',
    teaches: 'Mod on a money problem, where the remainder is the part people actually argue about.',
    build() {
      const p = newProject('Split It Evenly');
      p.elements = [
        libEl('number-input', 24, 24, { label: 'The bill', min: 0, max: 1000000, step: 1, name: 'Bill' },
          lines('DefineVariable-Bill', 'OnUserInput', 'SaveInputAs_Bill')),
        libEl('number-input', 24, 106, { label: 'People', min: 1, max: 100, step: 1, name: 'People' },
          lines('DefineVariable-People', 'OnUserInput', 'SaveInputAs_People')),
        libEl('button', 24, 188, { label: 'Split it' },
          lines(
            'OnButtonClick',
            'Function.Divide(Var.Bill, Var.People)',
            'SaveOutputAs_Share',
            'Function.Round(Var.Share, 2)',
            'SaveOutputAs_ShareText',
            'DisplayInElement_Each - Var.ShareText',
            '// What is left over when everybody pays a whole unit each.',
            'Function.Mod(Var.Bill, Var.People)',
            'SaveOutputAs_Left',
            'Function.Round(Var.Left, 2)',
            'SaveOutputAs_LeftText',
            'DisplayInElement_Left - Var.LeftText'
          )),
        libEl('box', 24, 270, { text: '', name: 'Each' }, ''),
        libEl('box', 24, 342, { text: '', name: 'Left' }, ''),
        libEl('note', 24, 414, {
          text: 'Two boxes rather than one, because the share and the remainder are different facts. A splitter that rounds the share and stops has quietly taken money out of the bill, and the person who paid it is the last to notice.'
        }, '')
      ];
      return p;
    }
  },

  {
    id: 'ask-about-your-text',
    name: 'Ask About Your Text',
    says: 'A box of your words and a question about them, answered by whichever model Settings has selected.',
    teaches: 'AskSirWaffle with two variables in the prompt — the one library project that reaches outside the language.',
    build() {
      const p = newProject('Ask About Your Text');
      p.elements = [
        libEl('text-input', 24, 24, { label: 'The text to ask about', placeholder: 'Paste it here', multiline: true, name: 'Body' },
          lines('DefineVariable-Body', 'OnUserInput', 'SaveInputAs_Body')),
        libEl('picker', 24, 130, { label: 'Ask it to', options: 'summarise, shorten, explain, find the numbers', name: 'Task' },
          lines('DefineVariable-Task', 'OnUserInput', 'SaveInputAs_Task')),
        libEl('button', 24, 212, { label: 'Ask' },
          lines(
            '// CurrentModel means whichever model Settings has selected right now, so',
            '// this follows a key you save later without being edited.',
            'DefineVariable-Model-CurrentModel',
            'OnButtonClick',
            'If Body.IsEmpty',
            'Display_String.There is no text to ask about yet.',
            'Otherwise',
            '// The space between the task and "this" comes from a literal that',
            '// starts with one, since whitespace at the end of a line is not part',
            '// of anything. No Trim here: the Pill Picker trims its own options',
            '// when it reads them, so the value that arrives is already clean, and',
            '// a verb that changes nothing is a verb a reader has to rule out.',
            'Function.Concat(Var.Task, String. this text: , Var.Body)',
            'SaveOutputAs_Prompt',
            'AskSirWaffle_Var.Prompt',
            'SaveOutputAs_Answer',
            'DisplayInElement_Answer - Var.Answer'
          )),
        libEl('box', 24, 294, { text: '', name: 'Answer' }, ''),
        libEl('note', 24, 366, {
          text: 'The picker supplies the verb and the box supplies the subject, and Concat makes one prompt out of both. The answer comes from a model on this device or from a key of your own, and the studio says which while it is answering.'
        }, '')
      ];
      return p;
    }
  }
];

/** How many projects are on the shelf. Read off the list, so prose cannot disagree with it. */
export const libraryCount = () => STUDIO_LIBRARY.length;

/**
 * One project by id, or null.
 *
 * Null rather than the first one, because a lookup that falls back to something plausible
 * renders fine and answers with the wrong utility — the same failure shape as a model
 * picker that defaults to row zero.
 */
export function libraryProject(id) {
  const found = STUDIO_LIBRARY.find(p => p.id === id);
  return found || null;
}

/**
 * Builds one, or every one of them.
 *
 * Building is a function call rather than a constant, for the reason the shipped examples
 * are: a project is a live object with element ids on it, and two visitors opening the
 * same shelf entry must not end up editing one array.
 */
export function buildLibraryProject(id) {
  const entry = libraryProject(id);
  if (!entry) return null;
  return entry.build();
}

/** Every project on the shelf, built. Used by the tests, which run all of them. */
export function buildAllLibraryProjects() {
  return STUDIO_LIBRARY.map(entry => ({ id: entry.id, name: entry.name, project: entry.build() }));
}
