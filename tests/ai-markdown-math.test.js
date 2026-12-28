// 1.4.8.5 taught the chat bubble to read maths.
//
// The evidence was a reply that began "To find the value of \(x\)…" and showed, on screen,
// the literal source of an `aligned` environment: the backslashes, the braces, the `&` and the
// `\\[4pt]`. The model was doing nothing wrong — that is LaTeX, which is what a model writes
// when asked to solve for x — and the renderer had no idea what to do with it.
//
// What is pinned here is the shape of the output for the constructs a chat model actually
// emits, and the two ways this could silently go wrong: prose that is not maths being eaten
// (a price, a sentence with a `\section` in it), and a reply cut mid-formula by the token
// budget, which is streaming, which is always.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { formatWaffleMarkdown, renderWaffleMath } from '../waffle-ai.js';

const NL = String.fromCharCode(10);
const BS = String.fromCharCode(92);
const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');
const css = fs.readFileSync('style.css', 'utf8');

const text = html => html.replace(/<[^>]+>/g, '');

test('delimited maths renders instead of printing its source', () => {
  const inline = formatWaffleMarkdown(`To find the value of ${BS}(x${BS}) that makes it true:`);
  assert.ok(inline.includes('waffle-math'), 'the paren form becomes a maths span');
  assert.ok(!inline.includes(BS + '('), 'and the backslash is not on screen any more');

  const block = formatWaffleMarkdown([
    BS + '[', `${BS}begin{aligned}`, '8x + 3 &= 23', `x &= ${BS}frac{20}{8}`, `${BS}end{aligned}`, BS + ']'
  ].join(NL));
  assert.ok(block.includes('waffle-math-align'), 'an aligned environment becomes an aligned table');
  assert.ok(!block.includes('begin{aligned}'), 'and the environment name is gone');
  assert.ok(block.includes('waffle-math-frac'), 'with the fraction inside it drawn as a fraction');
});

test('the constructs a worked answer is made of', () => {
  const frac = renderWaffleMath(`${BS}frac{20}{8}`);
  assert.match(frac, /waffle-math-frac/, 'a fraction is a numerator over a denominator');
  assert.match(frac, /waffle-math-num/, 'with the rule between them named, because the CSS needs a hook');
  assert.ok(text(frac).includes('20') && text(frac).includes('8'), 'and both halves carry their digits');

  const nested = text(renderWaffleMath(`${BS}frac{${BS}frac{1}{2}}{3}`));
  assert.ok(nested.includes('1') && nested.includes('2') && nested.includes('3'),
    'a fraction inside a fraction keeps all three numbers');

  const pow = renderWaffleMath(`${BS}(a^2 + b^2 = c^2${BS})`);
  assert.equal((pow.match(/<sup/g) || []).length, 3, 'three exponents, three sup elements');
  assert.ok(!pow.includes('^'), 'and the caret is not what the reader sees');

  const root = renderWaffleMath(`${BS}sqrt{16}`);
  assert.match(root, /waffle-math-sqrt/, 'a radical');
  assert.ok(text(root).includes('16'), 'with its radicand inside');
  assert.ok(text(renderWaffleMath(`${BS}sqrt[3]{27}`)).includes('3'), 'and an index when one is given');

  assert.ok(text(renderWaffleMath(`${BS}theta ${BS}pi ${BS}times 2`)).includes('θ'),
    'Greek letters arrive as letters');
  assert.ok(text(renderWaffleMath(`${BS}alpha + ${BS}beta`)).includes('α'), 'and a name that collides with nothing');
  assert.ok(text(renderWaffleMath(`a ${BS}le b ${BS}ne c`)).includes('≤'),
    'and so do the relations, including the ones written two ways');

  assert.match(renderWaffleMath(`${BS}boxed{x = 2.5}`), /waffle-math-boxed/,
    'the box around a final answer is drawn, not typed out');
});

test('prose that is not maths survives untouched', () => {
  // The false-positive half, which is the half that would have done real damage: a renderer
  // that eats ordinary sentences is worse than one that shows a backslash.
  assert.equal(text(formatWaffleMarkdown('It costs $5 and $10 in total.')),
    'It costs $5 and $10 in total.', 'a pair of prices is not a formula');
  assert.ok(formatWaffleMarkdown(`Open ${BS}section and read notes.md (see ${BS}today).`).includes(BS + 'section'),
    'an unknown command is left exactly as it was written');
  const mixed = formatWaffleMarkdown(`use ${BS}frac in latex like ${BS}frac{1}{2}`);
  assert.ok(text(mixed).includes('in latex like'),
    'and the words between a bare command and a real one stay put rather than being drawn into it');
  const fenced = formatWaffleMarkdown(['```python', `x = 1  # ${BS}frac{1}{2} stays code`, '```'].join(NL));
  assert.ok(fenced.includes(BS + 'frac{1}{2}'), 'inside a code fence nothing is maths, by definition');
});

test('a formula the reply budget cut in half does not eat the rest of the answer', () => {
  // Streaming is the normal case, not the edge case: this renderer runs on every paint of a
  // partial reply. An unterminated `\[` must render what has arrived and leave any text after
  // the eventual closer alone.
  const partial = formatWaffleMarkdown(`${BS}[ ${BS}frac{20}`);
  assert.ok(partial.includes('waffle-math-block'), 'the open block is drawn as far as it has got');

  const tail = formatWaffleMarkdown(`So ${BS}[ x = 1 ${BS}] and that is that.`);
  assert.ok(text(tail).includes('and that is that'), 'a block that closes mid-line gives the sentence back');
  assert.ok(tail.includes('waffle-math'), 'as maths, in the right place');
});

test('the styling exists, and is scoped to the bubble', () => {
  for (const cls of ['waffle-math-frac', 'waffle-math-num', 'waffle-math-sqrt', 'waffle-math-align',
    'waffle-math-boxed', 'waffle-math-unknown']) {
    assert.ok(css.includes('.' + cls + ' {'), `${cls} has a rule`);
  }
  assert.match(css, /\.waffle-math sup, \.waffle-math sub \{[^}]*font-size/,
    'exponents are sized down rather than left at full height');
  assert.ok(!/\.waffle-math \{[^}]*font-family/.test(css),
    'and the block inherits the bubble typeface instead of demanding a serif of its own');
});

test('this is the kitchen renderer, not a vendored typesetter', () => {
  // Stated as a test because it is a decision somebody will be tempted to reverse: KaTeX is
  // the obvious answer and it is roughly 250 kB plus a font package, downloaded by every
  // visitor on every device to render the rare reply that contains maths. This kitchen runs
  // offline on a phone, and `tests/boot-path-weight.test.js` measures what that costs.
  assert.match(aiSrc, /written here rather than[\s\S]{0,20}vendored from KaTeX/, 'the file says why, across whatever way the comment wraps');
  // Named in prose is not imported in code, and the difference is the whole point of the test.
  assert.ok(!/^.*\b(import|require)\b.*katex.*$/im.test(aiSrc), 'no KaTeX import');
  assert.ok(!/^.*\b(import|require)\b.*mathjax.*$/im.test(aiSrc), 'no MathJax import');
  assert.ok(!/katex|mathjax/i.test(fs.readdirSync('.').filter(f => f.endsWith('.js')).map(f => f).join(' ')),
    'and neither is a file in the kitchen');
  assert.ok(aiSrc.length < 400_000, 'the renderer is a few hundred lines, not a dependency');
});

// 1.4.10.1: a table froze the reply. The renderer looped forever whenever a
// line broke out of the paragraph collector without being consumed — a
// table written without edge pipes, and every table mid-stream, whose first
// line arrives before its separator does. These shapes hung the tab; each
// assertion here simply completing is half the test.
test('a table without edge pipes renders as a table', () => {
  const html = formatWaffleMarkdown(['A | B', '--- | ---', '1 | 2'].join(NL));
  assert.ok(html.includes('waffle-md-table'), 'the pipeless shape is recognised, not just the piped one');
  assert.ok(html.includes('<th>A</th>') && html.includes('<td>2</td>'), 'with its header and rows intact');
});

test('half-streamed and lone pipe lines render instead of freezing', () => {
  for (const [label, md] of [
    ['the header line alone, as streaming first delivers it', '| A | B |'],
    ['a separator arriving by pieces', '| A | B |' + NL + '|---'],
    ['a separator with no leading pipe', '|---|'],
    ['a pipe line that is prose, not a table', '| a | b |' + NL + 'just prose']
  ]) {
    const html = formatWaffleMarkdown(md, true);
    assert.equal(typeof html, 'string', `${label}: returns`);
    assert.ok(html.length > 0, `${label}: and renders something`);
  }
  const prose = formatWaffleMarkdown('| a | b |' + NL + 'just prose');
  assert.ok(prose.includes('| a | b |'), 'the lone pipe line survives as text');
  assert.ok(!prose.includes('waffle-md-table'), 'and is not dressed as a table');
});
