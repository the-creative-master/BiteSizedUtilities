import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MEMORY_MAX,
  extractMemories,
  rememberFromText,
  loadMemories,
  saveMemories,
  countMemories,
  forgetAllMemories,
  getMemoryEnabled,
  setMemoryEnabled,
  memorySearch,
  memoryPromptBlock,
  scoreMemory,
} from '../waffle-memory.js';

const fakeStorage = () => {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  };
};

/* ============================== extraction ============================== */

test('memory: the plainly-stated facts are extracted from a visitor sentence', () => {
  assert.deepEqual(extractMemories('Hi! My name is Ada'), ["Visitor's name is Ada"]);
  assert.deepEqual(extractMemories('I live in Sharjah'), ['Visitor lives in Sharjah']);
  assert.deepEqual(extractMemories('I really like strong tea'), ['Visitor likes strong tea']);
  assert.deepEqual(extractMemories('I work as a lighthouse keeper'), ['Visitor works as lighthouse keeper']);
  assert.deepEqual(extractMemories('Please remember that my van is blue'), ['my van is blue']);
});

test('memory: ordinary talk extracts nothing — the kitchen does not guess at what matters', () => {
  assert.deepEqual(extractMemories('What is the weather like today?'), []);
  assert.deepEqual(extractMemories('Tell me a joke about a waffle'), []);
  assert.deepEqual(extractMemories(''), []);
  assert.deepEqual(extractMemories(null), []);
});

/* ============================== storage ============================== */

test('memory: rememberFromText stores each fact once, whatever the casing', () => {
  const s = fakeStorage();
  assert.deepEqual(rememberFromText('My name is Ada', s), ["Visitor's name is Ada"]);
  assert.deepEqual(rememberFromText('my name is ada', s), [], 'the same fact again is not stored twice');
  assert.equal(countMemories(s), 1);
  assert.deepEqual(loadMemories(s).map(m => m.text), ["Visitor's name is Ada"]);
});

test('memory: the store caps at MEMORY_MAX, keeping the newest', () => {
  const s = fakeStorage();
  const many = Array.from({ length: MEMORY_MAX + 20 }, (_, i) => ({ text: `fact number ${i}` }));
  saveMemories(many, s);
  const loaded = loadMemories(s);
  assert.equal(loaded.length, MEMORY_MAX);
  assert.equal(loaded[0].text, 'fact number 20');
  assert.equal(loaded.at(-1).text, `fact number ${MEMORY_MAX + 19}`);
});

test('memory: corrupt storage reads as an empty memory, not a crash', () => {
  const s = fakeStorage();
  s.setItem('waffle-ai-memory-v1', '{not json');
  assert.deepEqual(loadMemories(s), []);
  s.setItem('waffle-ai-memory-v1', '{"text":"not a list"}');
  assert.deepEqual(loadMemories(s), []);
});

/* ============================== the switch ============================== */

test('memory: on by default, and off means nothing is extracted or offered', () => {
  const s = fakeStorage();
  assert.equal(getMemoryEnabled(s), true, 'never set means on');
  assert.deepEqual(rememberFromText('My name is Ada', s), ["Visitor's name is Ada"]);
  setMemoryEnabled(false, s);
  assert.equal(getMemoryEnabled(s), false);
  assert.deepEqual(rememberFromText('I live in Sharjah', s), [], 'off extracts nothing');
  assert.equal(memoryPromptBlock('my name?', s), '', 'and offers nothing');
  assert.equal(memorySearch('name', { storage: s }).length, 1, 'what was kept before the switch still exists — forgetting is its own button');
});

test('memory: forgetting clears the store and leaves the switch as set', () => {
  const s = fakeStorage();
  rememberFromText('My name is Ada', s);
  setMemoryEnabled(false, s);
  forgetAllMemories(s);
  assert.equal(countMemories(s), 0);
  assert.equal(getMemoryEnabled(s), false, 'the switch is untouched by forgetting');
});

/* ============================== search ============================== */

test('memory: search answers with the relevant facts, best matches first', () => {
  const s = fakeStorage();
  rememberFromText('My name is Ada', s);
  rememberFromText('I really like strong tea', s);
  rememberFromText('I live in Sharjah', s);
  assert.deepEqual(memorySearch('what is my name?', { storage: s }), ["Visitor's name is Ada"]);
  assert.deepEqual(memorySearch('do I like tea?', { storage: s }), ['Visitor likes strong tea']);
  assert.deepEqual(memorySearch('where do I live?', { storage: s }), ['Visitor lives in Sharjah']);
  assert.deepEqual(memorySearch('tell me about quantum chromodynamics', { storage: s }), []);
  assert.ok(scoreMemory('my name', "Visitor's name is Ada") > 0);
  assert.equal(scoreMemory('quantum chromodynamics', "Visitor's name is Ada"), 0);
});

test('memory: the prompt block is marked as memory and only speaks when something matches', () => {
  const s = fakeStorage();
  assert.equal(memoryPromptBlock('anything at all', s), '');
  rememberFromText('My name is Ada', s);
  const block = memoryPromptBlock('what is my name?', s);
  assert.match(block, /Things you remember about this visitor/);
  assert.match(block, /Visitor's name is Ada/);
  assert.match(block, /do not quote this block/, 'worded to be used, not recited');
});

/* ============================== wiring ============================== */

test('memory: the chat offers and keeps memory only for the on-device models', () => {
  const src = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.match(src, /import \{ memoryPromptBlock, rememberFromText \} from '\.\/waffle-memory\.js';/);
  assert.match(src, /const memoryOnThisTurn = usesBrowserEngine && !byokIsSelected\(\) && !agentKey && !agentModeOn;/,
    'the gate is named where the engine decision is made: answered in this browser, not on the visitor key, and not on an Agent Mode turn (1.5.5), whose coding context must not be remembered as visitor facts');
  assert.match(src, /memoryOnThisTurn \? memoryPromptBlock\(text\) : ''/,
    'injected into the system prompt copy only where the open models run');
  assert.match(src, /if \(memoryOnThisTurn\) rememberFromText\(text\)/,
    'kept from the visitor sentence only on the same gate');
});

test('memory: Settings carries the switch and the one-click forgetting', () => {
  const src = fs.readFileSync('app.js', 'utf8');
  assert.match(src, /id="settings-webgllm-memory"/);
  assert.match(src, /id="settings-memory-forget"/);
  assert.match(src, /setMemoryEnabled\(!memOn\)/);
  assert.match(src, /forgetAllMemories\(\)/);
});
