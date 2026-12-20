// What the changelog card can be narrowed to, and the card that does the narrowing.
//
// Two halves, because the filtering is two different things. The rules are plain
// functions over the data and can be asked about a list with no document anywhere:
// does this entry match, which of its paragraphs survive, what do the chips say. The
// card is a drawing of what those functions return, and can be asked about a click
// with no fixture. Half a test suite here would be worse than none — a rule that is
// right but never drawn is a rule nobody gets, and a card that draws beautifully from
// a wrong rule is a confident wrong answer.
//
// Both kitchens are mounted, each in its own document, because they do not show the
// same list. The public one has twenty-three releases and no test builds among them;
// this one has forty-eight entries and grows a chip the public card must never have.
// Every query below is scoped to the overlay it means, which is the discipline that
// makes two mounted kitchens safe to assert about at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import {
  CHANGELOG, TVBR_LOG, CHANGELOG_FILTERS,
  changelogReleases, changelogKindChips, changelogGroupChips, changelogChips,
  changelogChipLabel, releaseMatches, visibleReleases, entryText,
  openChangelog, closeChangelog
} from '../changelog.js';

/* ------------------------------- the lists ------------------------------- */

// The record shape the rules take: an entry, its position, and the paragraphs that
// survive so far. Written out here rather than asked of the module, because the rules
// half is about what the functions do with a list they are handed, not about which
// list the kitchen happens to be.
const recs = list => list.map((entry, i) => ({ entry, i, newest: i === 0, groups: entry.groups }));
const bk = recs([...TVBR_LOG, ...CHANGELOG]);
const pub = recs([...CHANGELOG]);
const lines = rows => rows.reduce((n, r) => n + r.groups.reduce((m, g) => m + g.items.length, 0), 0);

/* ------------------------------- the card ------------------------------- */

const doms = {
  pub: new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>', { url: 'https://example.test/' }),
  bk: new JSDOM('<!DOCTYPE html><html lang="en" data-backup="1"><body></body></html>', { url: 'https://example.test/backup-page' })
};

/** Runs something as the kitchen named, which is what the module asks the page about. */
function at(k, fn) {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = doms[k].window.document;
  globalThis.window = doms[k].window;
  try {
    return fn();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
}

const doc = k => doms[k].window.document;
// Scoped to the overlay, always. Two kitchens are mounted and a bare querySelector
// finds whichever card was built first, which turns an assertion about one kitchen
// into an assertion about the other one — silently, and with plausible numbers.
const Q = (k, sel) => doc(k).querySelector(`#changelog-overlay ${sel}`);
// The overlay itself, which a descendant selector cannot reach: it is the element the
// scoping starts from, and it wears the class the scoping looks for.
const overlayOf = k => doc(k).querySelector('#changelog-overlay');
const QQ = (k, sel) => [...doc(k).querySelectorAll(`#changelog-overlay ${sel}`)];
const overlaysOf = k => [...doc(k).querySelectorAll('#changelog-overlay')];
const chipsOf = k => QQ(k, '.changelog-chip');
const chipOf = (k, id) => chipsOf(k).find(c => c.dataset.changelogChip === id) || null;
const rowsOf = k => QQ(k, '.changelog-entry');
const rowOf = (k, i) => Q(k, `.changelog-entry[data-changelog-row="${i}"]`);
const bodyOf = row => row.querySelector('.changelog-entry-body');
const headOf = row => row.querySelector('.changelog-entry-head');
const openRows = k => rowsOf(k).filter(r => !bodyOf(r).hidden);
const versionsOf = k => rowsOf(k).map(r => r.querySelector('.changelog-version').textContent);
const saysOf = k => Q(k, '.changelog-count').textContent;
const emptyOf = k => Q(k, '.changelog-empty')?.textContent || null;
const pillsOf = k => QQ(k, '.changelog-vpill');
const pillOf = (k, v) => pillsOf(k).find(p => p.dataset.changelogVpill === v) || null;
const searchOf = k => Q(k, '#changelog-search');
const btn = (k, name) => Q(k, `[data-changelog-${name}]`);
const click = el => el.click();
const open = k => at(k, () => openChangelog());

/** Types into the search box the way a visitor does: a value, then an input event. */
function type(k, text) {
  const el = searchOf(k);
  el.value = text;
  // The event has to come from the element's own realm. One built from the global
  // Event is not an Event in this document, and the listener never hears it.
  el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true }));
}

open('bk');
open('pub');

/* =========================== the rules, no card =========================== */

test('each kitchen is shown its own notes, and only its own', () => {
  at('pub', () => {
    const list = changelogReleases();
    assert.equal(list.length, CHANGELOG.length, 'the public kitchen lists the releases');
    assert.ok(!list.some(e => e.tvbr), 'and none of them is a test build');
  });
  at('bk', () => {
    const list = changelogReleases();
    assert.equal(list.length, TVBR_LOG.length + CHANGELOG.length, 'this kitchen lists both');
    assert.equal(list.filter(e => e.tvbr).length, TVBR_LOG.length, 'every test build is in it');
    assert.equal(list[0], TVBR_LOG[0], 'newest first, as the data has it');
  });
});

test('the four chips that are always there are kinds of entry, plus one length', () => {
  assert.deepEqual(CHANGELOG_FILTERS.map(f => f.id), ['all', 'release', 'test', 'only:latest']);
  assert.ok(CHANGELOG_FILTERS.every(f => f.label && f.label.length > 2), 'each one is labelled');
  assert.ok(Object.isFrozen(CHANGELOG_FILTERS), 'and the list cannot be edited at runtime');
});

test('a kitchen is not offered a chip it can never match', () => {
  // A filter whose only possible result is an empty card is not a filter. On the
  // public page the words would also be the single place that vocabulary appears.
  assert.deepEqual(changelogKindChips(pub).map(f => f.id), ['all', 'release', 'only:latest'],
    'the public kitchen has no test builds, so it gets no chip for them');
  assert.deepEqual(changelogKindChips(bk).map(f => f.id), ['all', 'release', 'test', 'only:latest'],
    'this one has them, so it does');
});

test('the group chips are capped at four, and the cap holds with no argument at all', () => {
  // Both the default and an explicit limit, because a bound only a caller remembers
  // to pass is a bound that gets lost the first time somebody calls it plainly.
  assert.equal(changelogGroupChips(bk).length, 4, 'the default is four');
  assert.equal(changelogGroupChips(bk, 4).length, 4);
  assert.equal(changelogGroupChips(bk, 2).length, 2, 'and a caller can ask for fewer');
  assert.equal(changelogGroupChips(bk, 0).length, 0, 'zero means none, not everything');
  // Seventy-five marks recur in these notes, so the four is a decision about the row
  // and not a fact about the data: a caller who asks for more gets more.
  assert.ok(changelogGroupChips(bk, 99).length > 4, 'asking for more gives more, so four is the card\'s choice');
  assert.equal(changelogGroupChips(pub).length, 4);
});

test('the group chips are the marks that recur, biggest first', () => {
  const chips = changelogGroupChips(bk, 8);
  const counts = chips.map(c => c.n);
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a), 'sorted by how many entries wear the mark');
  assert.ok(counts[0] > counts[counts.length - 1], 'and the spread is real, not four equal chips');
  // A mark's number counts entries, not paragraphs: one entry saying the same kind of
  // thing twice is still one entry the chip will show.
  for (const c of chips.slice(0, 4)) {
    const rows = visibleReleases({ group: c.mark }, bk);
    assert.equal(rows.length, c.n, `${c.mark} says ${c.n} and narrows to ${rows.length}`);
  }
});

test('a tie between two marks goes to the one that turned up first in the list', () => {
  // Not a case the real notes hit today, and the only reason to pin it is that an
  // arbitrary order would make the chips move when an unrelated entry is added. There
  // is no comparator for it in the code: the marks sit in a Map, which keeps the order
  // they were first seen in, and a stable sort leaves equal counts in that order. This
  // is the assertion that would notice if either of those stopped being true.
  const tie = recs([
    { version: 'b', date: '', title: '', groups: [{ label: '🐝 Second one', items: ['x'] }, { label: '🐞 Later mark', items: ['y'] }] },
    { version: 'a', date: '', title: '', groups: [{ label: '🐞 Later mark again', items: ['z'] }, { label: '🐝 Second one again', items: ['w'] }] }
  ]);
  const got = changelogGroupChips(tie).map(c => c.mark);
  assert.deepEqual(got, ['🐝', '🐞'], 'both are on two entries, so the earlier one leads');
  assert.deepEqual(changelogGroupChips(tie).map(c => c.mark), got, 'and it says so twice in a row');
});

test('a chip label is the clause before the comma, wearing the heading\'s own mark', () => {
  assert.equal(changelogChipLabel('📏 What it cost, and what is not claimed for it', 3), '📏 What it cost (3)');
  assert.equal(changelogChipLabel('⚠️ Known rough edges', 18), '⚠️ Known rough edges (18)');
  assert.equal(changelogChipLabel('🎨 The honest update: image generation is paused', 4),
    '🎨 The honest update (4)', 'a colon ends the subject too');
  assert.equal(changelogChipLabel('No mark here, and a comma', 2), 'No mark here (2)',
    'a heading with no mark still gets a label');
  assert.equal(changelogChipLabel('🔧 Underneath'), '🔧 Underneath', 'and no count means no suffix');
});

test('a chip label is never longer than six words, and a cut one lands on a word that means something', () => {
  const long = changelogChipLabel('🤖 An agent you named answers as itself now, at last', 8);
  assert.equal(long, '🤖 An agent you named answers (8)', 'cut to six and then off the trailing "as"');
  const mark = /^(\p{Extended_Pictographic}(?:[\uFE0F\u200D]|\p{Extended_Pictographic})*)\s*/u;
  for (const c of [...changelogGroupChips(bk, 8), ...changelogGroupChips(pub, 8)]) {
    const words = c.label.replace(/\s*\(\d+\)$/, '').replace(mark, '').trim().split(/\s+/);
    assert.ok(words.length <= 6, `${c.label} fits on a chip`);
    // Two words of "What it cost, and what is not claimed for it" is "What it", which
    // labels nothing. A clause the heading already wrote short is left alone below.
    if (words.length > 1) {
      assert.ok(!['the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'to', 'for', 'as', 'your', 'this', 'that', 'is']
        .includes(words[words.length - 1].toLowerCase()), `${c.label} does not end on a joining word`);
    }
    assert.match(c.label, /\(\d+\)$/, `${c.label} says how many it will show`);
    assert.ok(mark.test(c.label), `${c.label} wears the heading's own mark`);
  }
});

test('a heading that was already short enough is left exactly as the notes wrote it', () => {
  // "Underneath" is one word and it is the whole heading. Nothing was cut, so there is
  // no truncation to guard against, and padding it out would be inventing a subject.
  assert.equal(changelogChipLabel('🔧 Underneath', 7), '🔧 Underneath (7)');
  const real = changelogGroupChips(bk, 8).find(c => c.mark === '🔧');
  assert.ok(real, 'the mark is one of the recurring ones');
  assert.equal(real.label, `🔧 Underneath (${real.n})`,
    'and the card gets the heading\'s own word, not a guess at one');
});

test("a mark's number counts entries, not the paragraphs inside them", () => {
  // No entry in today's notes wears one mark twice, so this is the case the data
  // cannot raise yet — and the day one carries two ⚠️ paragraphs is the day a chip
  // that counted paragraphs would promise two rows and hand over one.
  const twice = recs([{
    version: '9.9', date: 'Yesterday', title: 'One entry, two of the same kind of paragraph',
    groups: [
      { label: '🐝 First rough edge', items: ['a'] },
      { label: '🐝 Second rough edge', items: ['b'] },
      { label: '🐞 Something else entirely', items: ['c'] }
    ]
  }]);
  const chip = changelogGroupChips(twice).find(c => c.mark === '🐝');
  assert.equal(chip.n, 1, 'one entry, however many of its paragraphs wear the mark');
  assert.match(chip.label, /\(1\)$/, 'and the chip says one');
  const rows = visibleReleases({ group: '🐝' }, twice);
  assert.equal(rows.length, chip.n, 'so the chip shows what it promised');
  assert.equal(rows[0].groups.length, 2, 'while the entry opens at both of those paragraphs');
  assert.equal(rows[0].groups.some(g => g.label.includes('🐞')), false, 'and not at the other one');
});

test('a mark and a search compose, and the mark still decides what is shown', () => {
  // Searching for a version finds an entry no paragraph mentions, because the version
  // is the entry's own. That fallback must not become a way into a list of paragraphs
  // the entry does not have: the two filters compose, they do not take turns.
  const mixed = recs([
    { version: '9.9', date: 'Yesterday', title: 'A title that mentions zephyr', groups: [{ label: '🐝 One kind', items: ['nothing relevant'] }] },
    { version: '9.8', date: 'Yesterday', title: 'Another entry', groups: [{ label: '🐞 Zephyr, in a paragraph', items: ['zephyr'] }] }
  ]);
  assert.ok(releaseMatches(mixed[0], { q: 'zephyr' }), 'the word on its own finds the title');
  assert.equal(releaseMatches(mixed[0], { q: 'zephyr', group: '🐞' }), null,
    'but not through a mark that entry does not wear');
  const hit = releaseMatches(mixed[1], { q: 'zephyr', group: '🐞' });
  assert.ok(hit, 'and the entry wearing it is found by both at once');
  assert.equal(hit.groups.length, 1, 'narrowed to the paragraph that has both');
  const rows = visibleReleases({ q: 'zephyr', group: '🐞' }, mixed);
  assert.deepEqual(rows.map(r => r.entry.version), ['9.8'], 'which is what the card would draw');
});

test('a search that finds nothing returns nothing, for every entry in both lists', () => {
  // The whole list rather than one entry: a rule that holds for the entry somebody
  // tried is a rule that has been tried once.
  for (const rec of [...bk, ...pub]) {
    assert.equal(releaseMatches(rec, { q: 'zzzqqq-not-a-word' }), null, `${rec.entry.version} finds nothing`);
  }
  assert.deepEqual(visibleReleases({ q: 'zzzqqq-not-a-word' }, bk), []);
  assert.deepEqual(visibleReleases({ q: 'zzzqqq-not-a-word' }, pub), []);
});

test('every word typed has to appear, and all of them in the same paragraph', () => {
  const synth = recs([{
    version: '9.9', date: 'Yesterday', title: 'A test entry',
    groups: [
      { label: '🐝 One thing', items: ['alpha and nothing else'] },
      { label: '🐞 Another thing', items: ['omega and nothing else'] }
    ]
  }]);
  assert.ok(releaseMatches(synth[0], { q: 'alpha' }), 'one word in one paragraph');
  assert.equal(releaseMatches(synth[0], { q: 'alpha omega' }), null,
    'two words the entry has once each, in different paragraphs, is a search for something it does not say');
  assert.ok(releaseMatches(synth[0], { q: 'alpha nothing' }), 'two words in the same paragraph');
});

test('a search narrows the entry to the paragraphs that matched', () => {
  // This is why the matcher hands back a record instead of a yes or no: a search for
  // one word should open the entry at the paragraphs that say it.
  const rows = visibleReleases({ q: 'n_batch' }, bk);
  assert.equal(rows.length, 1, 'one entry in the whole list discusses it');
  const row = rows[0];
  const whole = bk[row.i];
  assert.ok(row.groups.length < whole.entry.groups.length,
    `${row.groups.length} of ${whole.entry.groups.length} paragraphs, not the lot`);
  assert.ok(row.groups.every(g => `${g.label} ${g.items.join(' ')}`.toLowerCase().includes('n_batch')),
    'and every paragraph it kept says the word');
  // Narrowing is on the row it returns. The list it was given is untouched, which is
  // what makes it safe to narrow twice from the same records in one draw.
  assert.equal(whole.groups.length, whole.entry.groups.length, 'the record given in still has all its paragraphs');
  assert.equal(lines(rows) < lines([whole]), true, 'so the count of lines goes down with them');
});

test('a version searched for finds its entry even though no paragraph says it', () => {
  const version = bk[bk.length - 1].entry.version;
  const rows = visibleReleases({ q: version }, bk);
  assert.ok(rows.length >= 1, `${version} is found`);
  assert.ok(rows.some(r => r.entry.version === version), 'and the entry itself is among them');
  // Taken off the list rather than written down: one version in this list is a prefix
  // of another, and a search for the shorter one legitimately finds both. Other entries
  // come back too, and rightly — a paragraph that discusses 1.0 is a hit for "1.0" — so
  // what is asserted is that nothing came back which does not say the words somewhere.
  for (const r of rows) {
    assert.ok(entryText(r).includes(version), `${r.entry.version} really does say “${version}”`);
  }
});

test('a mark gets no such fallback: an entry without those paragraphs is not shown', () => {
  const chip = changelogGroupChips(bk)[0];
  const without = bk.find(r => !r.entry.groups.some(g => g.label.startsWith(chip.mark)));
  assert.ok(without, `some entry does not wear ${chip.mark}`);
  assert.equal(releaseMatches(without, { group: chip.mark }), null,
    'asking for the ⚠️ paragraphs of an entry that has none has an answer, and it is no');
  const withOne = bk.find(r => r.entry.groups.some(g => g.label.startsWith(chip.mark)));
  const hit = releaseMatches(withOne, { group: chip.mark });
  assert.ok(hit, 'and an entry that wears it is shown');
  assert.ok(hit.groups.every(g => g.label.startsWith(chip.mark)), 'with only those paragraphs');
});

test('newest only is applied to what matched, not instead of matching it', () => {
  assert.equal(visibleReleases({ kind: 'only:latest' }, bk).length, 1);
  assert.equal(visibleReleases({ kind: 'only:latest' }, bk)[0].entry.version, bk[0].entry.version);
  const q = 'n_batch';
  const matched = visibleReleases({ q }, bk);
  const both = visibleReleases({ q, kind: 'only:latest' }, bk);
  assert.equal(both.length, 1, 'one row');
  assert.equal(both[0].entry.version, matched[0].entry.version,
    'and it is the newest of what the search found, not the newest entry in the kitchen');
});

test('the kinds split the list the way their labels say', () => {
  const all = visibleReleases({ kind: 'all' }, bk);
  const rel = visibleReleases({ kind: 'release' }, bk);
  const tst = visibleReleases({ kind: 'test' }, bk);
  assert.equal(all.length, bk.length, 'everything means everything');
  assert.equal(rel.length + tst.length, all.length, 'and the two kinds are the whole list between them');
  assert.ok(rel.every(r => !r.entry.tvbr), 'releases are not test builds');
  assert.ok(tst.every(r => r.entry.tvbr), 'test builds are');
  assert.equal(visibleReleases({ kind: 'release' }, pub).length, pub.length,
    'on the public kitchen the two chips agree, because every entry there is a release');
});

test('what the card can search is everything the card shows', () => {
  for (const rec of [bk[0], bk[bk.length - 1], pub[0]]) {
    const text = entryText(rec);
    assert.ok(text.includes(rec.entry.version.toLowerCase()), 'the version');
    assert.ok(text.includes(rec.entry.title.toLowerCase()), 'the title');
    assert.ok(text.includes(rec.entry.date.toLowerCase()), 'the date');
    for (const g of rec.entry.groups) {
      assert.ok(text.includes(g.label.toLowerCase()), `the heading ${g.label.slice(0, 24)}`);
      for (const item of g.items) assert.ok(text.includes(item.toLowerCase()), 'and every line under it');
    }
  }
});

/* ========================= the card, both kitchens ========================= */

test('the card is a dialog with a search box in it and no dropdown anywhere', () => {
  for (const k of ['pub', 'bk']) {
    const card = Q(k, '.changelog-card');
    assert.equal(card.getAttribute('role'), 'dialog', `${k}: it is a dialog`);
    assert.equal(card.getAttribute('aria-modal'), 'true', `${k}: and a modal one`);
    assert.equal(card.dataset.noI18n, '', `${k}: the card is not machine-translated`);
    // Asserted on the mounted card rather than on the source: the source explains the
    // rule in prose, and prose that spells out a tag name defeats a search for one.
    assert.equal(doc(k).querySelectorAll('select').length, 0, `${k}: the version rail is buttons`);
    const search = searchOf(k);
    assert.ok(search, `${k}: there is a search box`);
    assert.equal(search.tagName, 'INPUT');
    assert.ok(search.classList.contains('gfield-input'), `${k}: wearing the kitchen's own field class`);
    assert.ok(search.getAttribute('aria-label'), `${k}: and labelled for a screen reader`);
    assert.equal(doc(k).querySelectorAll('input[type="range"]').length, 0, `${k}: no sliders either`);
  }
});

test('the card opens with the newest entry read out and the rest of them closed', () => {
  for (const k of ['pub', 'bk']) {
    const rows = rowsOf(k);
    assert.equal(rows.length, k === 'bk' ? bk.length : pub.length, `${k}: every entry is drawn`);
    const opened = openRows(k);
    assert.equal(opened.length, 1, `${k}: one row is open`);
    assert.equal(opened[0].dataset.changelogRow, '0', `${k}: and it is the newest`);
    assert.equal(headOf(opened[0]).getAttribute('aria-expanded'), 'true', `${k}: the head says so`);
    assert.equal(headOf(rows[1]).getAttribute('aria-expanded'), 'false', `${k}: and the next one says the opposite`);
    assert.ok(rows[0].classList.contains('is-latest'), `${k}: the newest wears its badge class`);
    assert.equal(Q(k, '.changelog-tag').textContent, 'Newest', `${k}: and its badge`);
  }
  assert.equal(saysOf('bk'), `Showing ${bk.length} of ${bk.length} entries, ${lines(bk)} lines.`,
    'the count sentence says both numbers, because one of them is how much you are not seeing');
});

test('an entry head is a real button, and it opens and closes the entry', () => {
  const head = headOf(rowOf('bk', 3));
  assert.equal(head.tagName, 'BUTTON', 'a button, so Enter, Space and a screen reader\'s list all work');
  assert.equal(head.getAttribute('aria-expanded'), 'false');
  assert.equal(head.getAttribute('aria-controls'), bodyOf(rowOf('bk', 3)).id, 'and it names the body it controls');
  click(head);
  assert.equal(headOf(rowOf('bk', 3)).getAttribute('aria-expanded'), 'true', 'opens');
  assert.equal(bodyOf(rowOf('bk', 3)).hidden, false, 'the body is on screen');
  assert.ok(rowOf('bk', 3).classList.contains('is-open'), 'and the row says so for the caret');
  click(headOf(rowOf('bk', 3)));
  assert.equal(bodyOf(rowOf('bk', 3)).hidden, true, 'closes again');
  // A title stays readable while the entry is closed: it is the one line that tells a
  // reader whether the forty-seven below it are worth opening.
  assert.ok(rowOf('bk', 3).querySelector('.changelog-entry-title').textContent.length > 3);
});

test('a kind chip narrows the card and the count sentence follows it', () => {
  const chip = chipOf('bk', 'kind:release');
  assert.ok(chip, 'the chip is on the card');
  assert.equal(chip.getAttribute('aria-pressed'), 'false', 'off to start with');
  click(chip);
  const rel = visibleReleases({ kind: 'release' }, bk);
  assert.equal(rowsOf('bk').length, rel.length, 'the card draws what the rule returned');
  assert.equal(saysOf('bk'), `Showing ${rel.length} of ${bk.length} entries, ${lines(rel)} lines.`);
  assert.equal(chipOf('bk', 'kind:release').getAttribute('aria-pressed'), 'true', 'and the chip is on');
  assert.ok(chipOf('bk', 'kind:release').classList.contains('is-active'), 'visibly');
  assert.equal(chipOf('bk', 'kind:test').getAttribute('aria-pressed'), 'false', 'one kind at a time');
  click(chipOf('bk', 'kind:release'));
  assert.equal(rowsOf('bk').length, bk.length, 'clicking it again takes the narrowing off');
});

test('a mark chip narrows to the paragraphs wearing that mark, and no further', () => {
  const chip = changelogGroupChips(bk)[0];
  click(chipOf('bk', `mark:${chip.mark}`));
  const rows = visibleReleases({ group: chip.mark }, bk);
  assert.equal(rowsOf('bk').length, rows.length, `${chip.n} entries, as the chip said`);
  assert.equal(saysOf('bk'), `Showing ${rows.length} of ${bk.length} entries, ${lines(rows)} lines.`,
    'and the line count is the narrowed one, not the whole entries\'');
  assert.ok(lines(rows) < lines(bk), 'which is fewer lines than the card started with');
  for (const r of rowsOf('bk')) {
    const headings = [...r.querySelectorAll('.changelog-group-label')];
    assert.ok(headings.length >= 1, 'an entry that is showing has a paragraph in it');
    assert.ok(headings.every(h => h.textContent.startsWith(chip.mark)), 'and every paragraph wears the mark');
  }
  click(chipOf('bk', `mark:${chip.mark}`));
  assert.equal(rowsOf('bk').length, bk.length, 'off again');
});

test('a search with a handful of hits opens them, and a search with many does not', () => {
  // Both sides of the bound, because they fail in opposite directions: opening
  // everything a broad search finds is the wall of text this card exists to prevent,
  // and opening nothing when there are two hits makes the visitor click twice for one
  // answer. The words are tried rather than chosen, and the test says so if the data
  // ever stops reaching one side or the other — an assertion that only ever runs down
  // one branch is not pinning a bound, it is agreeing with itself.
  const few = [];
  const many = [];
  for (const q of ['n_batch', 'byok', 'threads', 'favicon', 'waffle', 'potato', 'shader-f16']) {
    click(btn('bk', 'clear'));
    type('bk', q);
    const rows = rowsOf('bk');
    if (!rows.length) continue;
    const opened = openRows('bk');
    if (rows.length <= 3) {
      assert.equal(opened.length, rows.length, `“${q}” finds ${rows.length} and opens every one of them`);
      assert.deepEqual(opened.map(r => r.dataset.changelogRow), rows.map(r => r.dataset.changelogRow));
      few.push(q);
    } else {
      assert.ok(opened.length <= 1, `“${q}” finds ${rows.length} and comes up closed`);
      many.push(q);
    }
  }
  assert.ok(few.length, 'a word that finds a handful was really among them');
  assert.ok(many.length, 'and so was a word that finds a wall');

  // Once per set of typed words, not on every draw: collapsing a row by hand while the
  // search is still up has to stay collapsed, or the card argues with the visitor.
  click(btn('bk', 'clear'));
  type('bk', few[0]);
  const rows = rowsOf('bk');
  assert.ok(rows.length && openRows('bk').length === rows.length, 'the handful is open');
  click(headOf(rows[0]));
  assert.equal(openRows('bk').length, rows.length - 1, 'a row closed by hand stays closed');
  click(chipOf('bk', 'kind:release'));
  assert.equal(openRows('bk').filter(r => rows.includes(r)).length, rows.length - 1,
    'and a redraw for an unrelated reason does not open it again');
  click(btn('bk', 'clear'));
});

test('Clear puts the card back the way it was, including which rows were open', () => {
  type('bk', 'waffle');
  click(chipOf('bk', 'kind:test'));
  click(btn('bk', 'jump'));
  click(pillOf('bk', bk[3].entry.version));
  assert.ok(rowsOf('bk').length <= 1, 'narrowed to a single version');
  click(btn('bk', 'clear'));
  assert.equal(searchOf('bk').value, '', 'the search box is empty');
  assert.equal(rowsOf('bk').length, bk.length, 'every entry is back');
  assert.equal(chipOf('bk', 'kind:all').getAttribute('aria-pressed'), 'true', 'the first chip is on');
  assert.ok(chipsOf('bk').filter(c => c.getAttribute('aria-pressed') === 'true').length === 1,
    'and only one chip is');
  assert.equal(pillsOf('bk').length > 0 && Q('bk', '.changelog-vpills').hidden, true, 'the rail is put away');
  assert.equal(btn('bk', 'jump').getAttribute('aria-expanded'), 'false');
  assert.deepEqual(openRows('bk').map(r => r.dataset.changelogRow), ['0'], 'the newest, and only the newest');
});

test('the version rail is buttons, hidden until asked for, and it narrows to one', () => {
  assert.equal(Q('bk', '.changelog-vpills').hidden, true, 'put away to start with');
  assert.match(btn('bk', 'jump').textContent, /^Versions \(\d+\)$/, 'the button says how many there are');
  click(btn('bk', 'jump'));
  assert.equal(Q('bk', '.changelog-vpills').hidden, false, 'asked for, so there');
  assert.equal(pillsOf('bk').length, bk.length, 'one pill per entry');
  assert.equal(btn('bk', 'jump').getAttribute('aria-expanded'), 'true');

  const version = bk[5].entry.version;
  click(pillOf('bk', version));
  assert.deepEqual(versionsOf('bk'), [version], 'the card shows that one entry');
  assert.equal(pillOf('bk', version).getAttribute('aria-pressed'), 'true');
  assert.equal(saysOf('bk'), `Showing 1 of ${bk.length} entries, ${lines(visibleReleases({ version }, bk))} lines.`);

  click(pillOf('bk', version));
  assert.equal(rowsOf('bk').length, bk.length, 'and clicking the same pill again lets go');
  click(btn('bk', 'jump'));
  assert.equal(Q('bk', '.changelog-vpills').hidden, true, 'the rail puts itself away');
});

test('an empty card says which of the things you did emptied it', () => {
  type('bk', 'zzzqqq-not-a-word');
  assert.equal(rowsOf('bk').length, 0, 'nothing drawn');
  assert.match(emptyOf('bk'), /Nothing in these notes matches “zzzqqq-not-a-word”\./,
    'words you typed get a sentence about the words you typed');
  assert.match(saysOf('bk'), /^Showing 0 of \d+ entries, 0 lines\.$/, 'and the count still counts');

  // A version and a mark that do not go together: found from the data, so the test
  // cannot outlive the entry it happened to pick.
  click(btn('bk', 'clear'));
  const oldest = bk[bk.length - 1].entry;
  const chip = changelogGroupChips(bk).find(c => !oldest.groups.some(g => g.label.startsWith(c.mark)));
  assert.ok(chip, 'there is a mark the oldest entry does not wear');
  click(chipOf('bk', `mark:${chip.mark}`));
  click(btn('bk', 'jump'));
  click(pillOf('bk', oldest.version));
  assert.equal(rowsOf('bk').length, 0, 'so the two together find nothing');
  const both = emptyOf('bk');
  assert.match(both, new RegExp(`version ${oldest.version.replace(/\./g, '\\.')}`), 'it names the version');
  assert.ok(both.includes(chip.mark), 'and the mark');
  assert.notEqual(both, 'Nothing in these notes matches “zzzqqq-not-a-word”.',
    'which is not the sentence a failed search gets: the undo is different');
  click(btn('bk', 'clear'));
});

test('Open all opens what is on screen, and Close all closes it', () => {
  click(chipOf('bk', 'kind:test'));
  const shown = rowsOf('bk');
  assert.ok(shown.length > 1 && shown.length < bk.length, 'narrowed to some of them');
  click(btn('bk', 'open-all'));
  assert.equal(openRows('bk').length, shown.length, 'every row that is showing');
  assert.deepEqual(openRows('bk').map(r => r.dataset.changelogRow), shown.map(r => r.dataset.changelogRow),
    'and no row that is not');
  click(btn('bk', 'close-all'));
  assert.equal(openRows('bk').length, 0, 'closed, including the newest');
  click(btn('bk', 'clear'));
});

test('the public card never draws a test build, or the words that go with one', () => {
  assert.equal(QQ('pub', '.changelog-entry.is-tvbr').length, 0, 'no test-build row');
  assert.equal(chipOf('pub', 'kind:test'), null, 'no chip for one');
  assert.equal(rowsOf('pub').length, pub.length, 'just the releases');
  assert.ok(!Q('pub', '.changelog-intro').textContent.includes('test versions'),
    'and the intro does not mention them either');
  assert.ok(Q('bk', '.changelog-intro').textContent.includes('test versions'),
    'while this kitchen\'s says so, because here it is true');
  assert.ok(QQ('bk', '.changelog-entry.is-tvbr').length > 0, 'and it draws them');
});

test('the chips a kitchen draws are the chips its own list earns', () => {
  for (const [k, list] of [['pub', pub], ['bk', bk]]) {
    const want = changelogChips(list);
    const got = chipsOf(k).map(c => c.dataset.changelogChip);
    assert.deepEqual(got, want.map(c => c.id), `${k}: the same chips, in the same order`);
    assert.deepEqual(chipsOf(k).map(c => c.textContent), want.map(c => c.label), `${k}: saying the same things`);
  }
  // Four kinds and four marks here; three kinds and four marks in public. The point is
  // not the total, it is that the two cards are not drawing from one another's list.
  assert.equal(chipsOf('bk').length, changelogChips(bk).length);
  assert.equal(chipsOf('pub').length, changelogChips(pub).length);
  assert.ok(chipsOf('bk').length > chipsOf('pub').length, 'this kitchen has the extra chip');
});

test('Escape closes the card it was pressed on, and gives that page its scroll back', () => {
  open('bk');
  open('pub');
  assert.equal(overlayOf('bk').hidden, false, 'both open');
  assert.equal(overlayOf('pub').hidden, false);
  assert.ok(doc('bk').body.classList.contains('waffle-modal-open'), 'both pages scroll-locked');
  assert.ok(doc('pub').body.classList.contains('waffle-modal-open'));

  const esc = k => doc(k).dispatchEvent(
    new doms[k].window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  esc('pub');
  assert.equal(overlayOf('pub').hidden, true, 'the card that was asked closes');
  assert.equal(doc('pub').body.classList.contains('waffle-modal-open'), false, 'and its page is given back');
  assert.equal(overlayOf('bk').hidden, false,
    'the other kitchen\'s card is not its business — a key arrives at one document');
  assert.ok(doc('bk').body.classList.contains('waffle-modal-open'), 'and its page stays locked');

  esc('bk');
  assert.equal(overlayOf('bk').hidden, true, 'and then its own does');
  assert.equal(doc('bk').body.classList.contains('waffle-modal-open'), false);
});

test('reopening starts over, with no filter left from last time', () => {
  open('bk');
  type('bk', 'n_batch');
  click(chipOf('bk', 'kind:test'));
  assert.ok(rowsOf('bk').length <= 1, 'narrowed right down');
  at('bk', () => closeChangelog());
  open('bk');
  assert.equal(searchOf('bk').value, '', 'the search box is empty');
  assert.equal(rowsOf('bk').length, bk.length, 'every entry is showing');
  assert.equal(chipOf('bk', 'kind:all').getAttribute('aria-pressed'), 'true', 'on the first chip');
  assert.deepEqual(openRows('bk').map(r => r.dataset.changelogRow), ['0'], 'with the newest open');
});

test('the two kitchens keep separate cards, and a kitchen only ever builds one', () => {
  assert.equal(overlaysOf('pub').length, 1, 'one card on the public page');
  assert.equal(overlaysOf('bk').length, 1, 'and one here');
  assert.notEqual(Q('pub', '.changelog-card'), Q('bk', '.changelog-card'), 'they are not the same card');
  assert.equal(rowsOf('pub').length, pub.length);
  assert.equal(rowsOf('bk').length, bk.length);
  assert.notEqual(rowsOf('pub').length, rowsOf('bk').length, 'because they do not hold the same list');

  // Narrowing one must not narrow the other: separate state, not a shared module-level
  // variable that whichever card was built last happens to own.
  type('bk', 'n_batch');
  assert.ok(rowsOf('bk').length <= 1, 'this kitchen narrowed');
  assert.equal(rowsOf('pub').length, pub.length, 'and the public card did not move');
  click(btn('bk', 'clear'));

  open('bk');
  open('bk');
  assert.equal(overlaysOf('bk').length, 1, 'opening twice is still one card');
});

test('a card with nothing to draw still says what it is', () => {
  // Every entry narrowed away by a mark no entry wears. Built from the data rather
  // than typed in, so it cannot stop being empty the day somebody adds an entry.
  const chip = changelogGroupChips(bk)[0];
  const lonely = bk.filter(r => !r.entry.groups.some(g => g.label.startsWith(chip.mark)));
  assert.ok(lonely.length, 'some entries do not wear the biggest mark');
  const version = lonely[0].entry.version;
  open('bk');
  click(chipOf('bk', `mark:${chip.mark}`));
  click(btn('bk', 'jump'));
  click(pillOf('bk', version));
  assert.equal(rowsOf('bk').length, 0, 'one version, and it is not one of them');
  assert.ok(emptyOf('bk'), 'so the card says something rather than showing a gap');
  assert.match(saysOf('bk'), /^Showing 0 of /, 'and still counts');
  click(btn('bk', 'clear'));
});
