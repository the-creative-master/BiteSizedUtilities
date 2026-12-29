import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  cupboards as definedCupboards,
  allTools as definedTools,
  backupToolAdditions,
  backupCupboards,
  cupboardToolCount,
  resolveCupboards,
  resolveTools,
} from '../cupboards.js';
import {
  cupboards as doorwayCupboards,
  allTools as doorwayTools,
  resolveCupboards as doorwayResolveCupboards,
  resolveTools as doorwayResolveTools,
} from '../catalog.js';
import {
  UTILITY_MOUNTERS,
  utilityCupboardIds,
  hasUtilityCupboard,
  mountUtility,
} from '../utilities.js';

test('cupboards: every shelf is declared in the one definitions file, in the order it is read', () => {
  assert.deepEqual(definedCupboards.map(c => c.id),
    ['math', 'code', 'text', 'art', 'science', 'english', 'music', 'video', 'fidgets', 'everyday']);
  assert.equal(definedTools.length, 151, 'the same 151 utilities the kitchen has always carried');
  for (const c of definedCupboards) {
    assert.ok(c.name && c.icon && c.color && c.star, `${c.id} declares its door`);
    for (const t of c.tools) {
      assert.equal(t.length, 3, `${c.id} declares tools as [id, name, description] triples`);
      assert.ok(t.every(x => typeof x === 'string' && x.length), `${c.id} triples are complete`);
    }
    assert.ok(c.tools.some(([id]) => id === c.star), `${c.id} stars a tool that is on its shelf`);
  }
  const ids = definedTools.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length, 'tool ids are unique across the kitchen');
});

test('cupboards: catalog.js is a doorway — same bindings, same identities', () => {
  assert.equal(doorwayCupboards, definedCupboards);
  assert.equal(doorwayTools, definedTools);
  assert.equal(resolveTools(false), definedTools, 'the public tool list is the identical array, as it always was');
  assert.equal(resolveCupboards(false), definedCupboards, 'and the public shelves are the identical array');
  assert.equal(doorwayResolveTools(false), definedTools);
  assert.equal(doorwayResolveCupboards(false), definedCupboards);
  assert.equal(resolveTools(true).length, 151, 'the backup lists are empty, so both doors resolve the same kitchen');
  assert.equal(resolveCupboards(true).length, definedCupboards.length);
  assert.deepEqual(backupToolAdditions, []);
  assert.deepEqual(backupCupboards, []);
  assert.equal(cupboardToolCount('math'), 15);
  assert.equal(cupboardToolCount('no-such-cupboard'), 0);
});

test('utilities: the one loader registers a mounter for every declared cupboard, and no other', () => {
  const declared = definedCupboards.map(c => c.id);
  for (const id of declared) assert.ok(hasUtilityCupboard(id), `${id} has a registered mounter`);
  assert.deepEqual(new Set(utilityCupboardIds()), new Set(declared), 'the registry and the definitions agree exactly');
  assert.equal(UTILITY_MOUNTERS.math, UTILITY_MOUNTERS.science, 'math and science share their workshop, as they always have');
  assert.equal(UTILITY_MOUNTERS.text, UTILITY_MOUNTERS.art, 'text and art share theirs');
  assert.equal(typeof mountUtility, 'function');
});

test('utilities: app.js loads through the one loader and the definitions file, with no dispatch chain left', () => {
  const src = fs.readFileSync('app.js', 'utf8');
  assert.match(src, /import \{ mountUtility \} from '\.\/utilities\.js';/);
  assert.match(src, /import \{ resolveCupboards, resolveTools, cupboardToolCount \} from '\.\/cupboards\.js';/);
  assert.ok(!/mountMathScience/.test(src), 'the eight mounters are no longer imported into the boot code');
  assert.ok(!/t\.cupboard === 'math'/.test(src), 'and no ternary chain picks between them at open time');
  assert.match(src, /mount: \(\) => mountUtility\(id, rootEl, t\.cupboard\)/);
});
