import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  WAFFLE_IDENTITY,
  WAFFLE_IDENTITY_GUARD,
  WAFFLE_HOUSE_RULES,
  WAFFLE_ATTACHED_FILE_RULE,
  agentPromptBlock,
  buildWaffleSystemPrompt,
  isWafflePersona,
  stripModelScaffolding
} from '../waffle-persona.js';

/* ------------------------------------------------------------------ *
 * The bug this release exists to fix
 * ------------------------------------------------------------------ */

test('the reply Falcon 3 1B was actually sending comes back as the reply', () => {
  // Reported verbatim: every answer, including "hello", arrived wrapped as if it
  // were a file the kitchen had attached.
  const reported = '--- BEGIN FILE ---\n\nHello! How can I assist you today?\n\n--- END FILE ---\n';
  assert.equal(stripModelScaffolding(reported).trim(), 'Hello! How can I assist you today?');

  // And nothing about the answer itself is touched.
  const answer = 'Use `x**2`, not `x^2`:\n\n```python\nprint(x ** 2)\n```\n\nThat is the whole fix.';
  assert.equal(stripModelScaffolding(answer), answer, 'an ordinary answer is byte-identical after cleaning');
});

test('every shape the markers arrive in is removed, and the line goes with them', () => {
  const shapes = [
    '--- BEGIN FILE ---',
    '--- END FILE ---',
    '--- BEGIN FILE: notes.txt ---',
    '--- END FILE: notes.txt ---',
    '--BEGIN FILE--',
    '   --- BEGIN FILE ---   ',
    '--- WEB SEARCH RESULTS ---',
    '--- END WEB SEARCH RESULTS ---'
  ];
  for (const line of shapes) {
    const out = stripModelScaffolding(`Before.\n${line}\nAfter.`);
    assert.equal(out, 'Before.\nAfter.', `${JSON.stringify(line)} is gone, newline and all`);
    assert.ok(!out.includes('\n\n'), 'and it leaves no blank line where it was');
  }
});

test('ordinary Markdown that looks a bit like a marker survives', () => {
  const kept = [
    'A rule:\n---\nand more.',
    '- one\n- two\n- three',
    'Try this:\n```python\nprint(1)\n```\nDone.',
    'A table:\n| a | b |\n|---|---|\n| 1 | 2 |',
    'Dashes mid-sentence --- like this --- stay.',
    '--- BEGINNING OF SOMETHING ELSE ---'
  ];
  for (const text of kept) {
    assert.equal(stripModelScaffolding(text), text, JSON.stringify(text.slice(0, 40)));
  }
});

/* ------------------------------------------------------------------ *
 * Streaming: never flash a marker, never eat a real one
 * ------------------------------------------------------------------ */

test('a half-written marker is held back mid-stream and comes back if it was text', () => {
  for (const tail of ['-', '--', '---', '--- B', '--- BE', '--- BEGIN FI', '--- END FILE', '--- WEB SE']) {
    const shown = stripModelScaffolding(`Answer.\n${tail}`, { streaming: true });
    assert.equal(shown, 'Answer.\n', `${JSON.stringify(tail)} is not shown yet`);
  }
  // The same tail, once it turns out to be an ordinary line, is not eaten: the
  // next token completes it and the hold-back stops matching.
  assert.equal(
    stripModelScaffolding('Answer.\n--- BEGINNING of a section', { streaming: true }),
    'Answer.\n--- BEGINNING of a section'
  );
  assert.equal(
    stripModelScaffolding('Answer.\n- a bullet', { streaming: true }),
    'Answer.\n- a bullet'
  );
});

test('the committed message keeps a trailing rule that only looked like a marker', () => {
  // Holding back is a streaming-only trick. The final text is what gets stored,
  // copied and exported, so a bare `---` at the end has to survive it.
  assert.equal(stripModelScaffolding('Answer.\n---'), 'Answer.\n---');
  assert.equal(stripModelScaffolding('Answer.\n---', { streaming: true }), 'Answer.\n');
});

test('an unclosed reasoning block is dropped where it always was, and kept where it always was', () => {
  const truncated = 'The answer is 4.\n<think>more reasoning that never closed';
  assert.equal(stripModelScaffolding(truncated, { streaming: true }), 'The answer is 4.\n');
  assert.equal(stripModelScaffolding(truncated, { dropUnclosedThink: true }), 'The answer is 4.\n');
  // Two of the engine return paths have only ever removed *closed* blocks. This
  // release adds fence cleaning, not a change of mind about those two.
  assert.equal(stripModelScaffolding(truncated), truncated);
  assert.equal(
    stripModelScaffolding('<think>hidden</think>shown', { dropUnclosedThink: true }),
    'shown'
  );
});

/* ------------------------------------------------------------------ *
 * The persona
 * ------------------------------------------------------------------ */

test('Sir Waffle says who he is and what the site is, in two sentences', () => {
  const prompt = buildWaffleSystemPrompt();
  assert.match(prompt, /^You are Sir Waffle/, 'the name is the first thing in the prompt');
  assert.match(prompt, /BiteSizedUtilities/, 'and so is the site');
  assert.match(prompt, /runs in the browser/, 'which is the one thing worth knowing about it');
  assert.match(prompt, /writing and language tools, maths, art, code and games/, 'described by what is in it');

  // The identity is two sentences. A small model imitates its instructions, so
  // this is a budget and not a style preference.
  const identity = WAFFLE_IDENTITY.split('. ').filter(Boolean);
  assert.ok(identity.length <= 2, `the introduction is ${identity.length} sentences`);
  assert.ok(WAFFLE_IDENTITY.length < 260, `and ${WAFFLE_IDENTITY.length} characters long`);
  assert.ok(prompt.length < 1000, `the whole standing persona is ${prompt.length} characters`);
});

test('the identity is told not to leak into answers that are not about it', () => {
  const prompt = buildWaffleSystemPrompt();
  assert.match(prompt, /Answer the question that was asked/, 'the guard is in there');
  assert.match(WAFFLE_IDENTITY_GUARD, /never work waffles, syrup or the kitchen into an unrelated answer/);
  assert.ok(prompt.endsWith(WAFFLE_IDENTITY_GUARD), 'and it is the last thing the model reads');

  // The rule this replaces was written to keep waffle roleplay out of the
  // prompt. Adding a name must not put the roleplay back.
  assert.ok(!/maple syrup|crispy waffle|golden waffle|delicious|breakfast/i.test(prompt),
    'no flavour imagery for the model to imitate');
  assert.equal(prompt.match(/waffle/gi)?.length, 2, 'the word appears in the name and in the guard, nowhere else');
});

test('the attached-file rule travels only with a message that has a file', () => {
  const plain = buildWaffleSystemPrompt();
  const withFile = buildWaffleSystemPrompt({ hasFile: true });

  assert.ok(!plain.includes('BEGIN FILE'), 'a chat with nothing attached never hears about the markers');
  assert.ok(!plain.includes('END FILE'));
  assert.match(withFile, /--- BEGIN FILE: <name> ---/, 'and a chat with a file hears exactly how they look');
  assert.match(withFile, /do not write them yourself/, 'plus the half that stops the model echoing them');

  // The rule has to describe the marker the UI really writes, which the old
  // unconditional sentence did not: it named a filename-less format the app
  // never produced.
  const ui = fs.readFileSync('waffle-ai.js', 'utf8');
  assert.ok(ui.includes('--- BEGIN FILE: ${f.name} ---'), 'the UI writes BEGIN FILE: <name>');
  assert.ok(ui.includes('--- END FILE: ${f.name} ---'), 'and END FILE: <name>');
  assert.ok(!/BEGIN FILE ---/.test(ui.replace(/waffle-persona[\s\S]*$/, '')), 'so nothing emits the filename-less form');
});

test('the document rule travels only with a turn that asked for a document', () => {
  const plain = buildWaffleSystemPrompt();
  const doc = buildWaffleSystemPrompt({ document: true });

  assert.ok(!plain.includes('asked for a document'), 'an ordinary chat never hears about documents');
  assert.match(doc, /asked for a document/, 'and a document turn is told what to write');
  assert.match(doc, /file:<short-title>\.docx/, 'in the fence the chat already turns into a download');
  assert.match(doc, /one complete document in Markdown/, 'with the shape of the thing spelled out');
  assert.ok(doc.endsWith(WAFFLE_IDENTITY_GUARD), 'and the guard is still the last thing the model reads');
  assert.ok(!buildWaffleSystemPrompt({ hasFile: true }).includes('asked for a document'),
    'a file attached to a message is not a request for a document');
});

test('vision turns on the vision rule and changes nothing else', () => {
  const vision = buildWaffleSystemPrompt({ vision: true });
  assert.match(vision, /^You are Sir Waffle/, 'still introduces itself');
  assert.match(vision, /strictly based on what is actually visible/, 'and is told not to invent what is not shown');
  assert.ok(!vision.includes('BEGIN FILE'));
  assert.equal(
    buildWaffleSystemPrompt({ vision: true, hasFile: true }).includes('BEGIN FILE'), true,
    'both can be true at once: an image and a document in one message'
  );
});

test('the persona is recognisable, so the server does not repeat a rule it already carries', () => {
  for (const opts of [{}, { vision: true }, { hasFile: true }, { vision: true, hasFile: true }]) {
    assert.equal(isWafflePersona(buildWaffleSystemPrompt(opts)), true, JSON.stringify(opts));
  }
  // A tool's own prompt is not ours, and still needs the language rule appended.
  assert.equal(isWafflePersona('You are a strict translator. Output ONLY the exact translated text.'), false);
  assert.equal(isWafflePersona('You are an expert, concise code debugger inside CodeHub.'), false);
  assert.equal(isWafflePersona(undefined), false);
  assert.equal(isWafflePersona(''), false);

  const serverSrc = fs.readFileSync('waffle-ai-server.js', 'utf8');
  assert.match(serverSrc, /isWafflePersona\(baseSys\)/,
    'the guard is decided by the opening line, not by comparing whole strings');
  assert.ok(!serverSrc.includes('baseSys === WAFFLE_SYSTEM_PROMPT'),
    'which would have appended "Respond in English" to a persona that already says it');
});

test('the server persona is the same text the browser builds, minus the file rule', async () => {
  const { WAFFLE_SYSTEM_PROMPT } = await import('../waffle-ai-server.js');
  assert.equal(WAFFLE_SYSTEM_PROMPT, buildWaffleSystemPrompt(), 'one builder, two kitchens');
  assert.equal(isWafflePersona(WAFFLE_SYSTEM_PROMPT), true);
  assert.ok(!WAFFLE_SYSTEM_PROMPT.includes('BEGIN FILE'),
    'it is fixed when the session is created, so it cannot know whether the next message has a file');
});

/* ------------------------------------------------------------------ *
 * Every path cleans, and only one place defines how
 * ------------------------------------------------------------------ */

test('all three engines clean through the one helper', () => {
  const browser = fs.readFileSync('waffle-browser-ai.js', 'utf8');
  const ui = fs.readFileSync('waffle-ai.js', 'utf8');
  const server = fs.readFileSync('waffle-ai-server.js', 'utf8');

  for (const [name, src] of [['waffle-browser-ai.js', browser], ['waffle-ai.js', ui], ['waffle-ai-server.js', server]]) {
    assert.match(src, /from '\.\/waffle-persona\.js';/, `${name} imports the shared module`);
    assert.ok(!/<\\\/think>/.test(src), `${name} no longer carries its own copy of the reasoning-block regex`);
  }

  // ONNX (streaming + three returns), WLlama (streaming + return): seven.
  assert.ok(browser.split('stripModelScaffolding(').length - 1 >= 7,
    'both in-browser engines clean what they stream and what they return');
  assert.match(ui, /onToken\?\.\(payload\.text, stripModelScaffolding\(parts\.said, \{ streaming: true \}\)\);/,
    'the server path cleans tokens as they arrive, which it never used to');
  assert.match(ui, /const parts = splitReasoning\(finalText\);/,
    'and splits the thinking off them first, because node-llama.cpp hands over text with the tags still in it');
  assert.match(server, /stripModelScaffolding\(reply \|\| fullText \|\| ''\)/, 'and the server cleans its final text');

  assert.match(browser, /import \{ splitReasoning, stripModelScaffolding \} from '\.\/waffle-persona\.js';/);
  assert.match(ui, /import \{ buildWaffleSystemPrompt, splitReasoning, stripModelScaffolding, thinkingCapExceeded, withThinkingNudge \} from '\.\/waffle-persona\.js';/);
  assert.equal(fs.readFileSync('waffle-persona.js', 'utf8').split('export function').length - 1, 7,
    'the module exports the builder, the recogniser, the cleaner, the splitter, the agent block, and the thinking cap\u2019s two halves');
});

test('the chat persona is built, not inlined, and the narrow tools get no biography', () => {
  const ui = fs.readFileSync('waffle-ai.js', 'utf8');
  // One call site rather than two branches. There used to be a plain turn and a
  // vision turn, each spelling its own options, and an agent made that a third
  // fact to keep in step by hand — so the branches went and the options stayed.
  assert.match(ui, /buildWaffleSystemPrompt\(\{\s*vision: imageUrls\.length > 0,\s*hasFile: Boolean\(fileContext\),\s*agent: speakingAs,\s*document: documentMode,\s*agentMode: agentModeOn\s*\}\)/,
    'the turn says what it is carrying: the image, the file, the agent, the document switch and the Agent Mode layer (1.5.5, backup kitchen only)');
  assert.equal(ui.split('buildWaffleSystemPrompt(').length - 1, 1,
    'and says it once, so a later option cannot be added to one branch and not the other');
  assert.ok(!ui.includes('You are a helpful, accurate assistant. Answer clearly in Markdown.'),
    'the old inline persona is gone');

  // A tool that says "Output ONLY the exact translated text" must not also be
  // given a biography: the identity is for conversations. Both files mention Sir
  // Waffle elsewhere and legitimately — a "thinking…" label, and YAML/XML/ERB
  // sample snippets in CodeHub's language list — so this checks the prompts
  // themselves rather than the whole file.
  // tools-code.js has two since 1.4.10: the diagnostics task and the Code
  // Generator's, both plain instructions with no biography in them.
  const promptCounts = { 'tools-english.js': 15, 'tools-code.js': 2 };
  for (const [f, expected] of Object.entries(promptCounts)) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!src.includes('waffle-persona'), `${f} keeps its own task prompt`);
    const prompts = src.split('\n').filter(l => /systemPrompt\s*:/.test(l));
    assert.equal(prompts.length, expected, `${f} still has the ${expected} task prompts this checks`);
    for (const line of prompts) {
      assert.ok(!line.includes('Sir Waffle'), `${f} does not introduce anyone to a task: ${line.trim().slice(0, 60)}`);
      assert.ok(!line.includes('BiteSizedUtilities'), `${f} does not describe the site to a task`);
    }
  }
});

test('the persona is built inside the turn that knows what it is carrying', () => {
  // `sendMessage` is only driven end to end by the Playwright suites, so the
  // thing a source pin has to catch here is a name that is not in scope: a
  // typo in `fileContext` would parse fine and then throw a ReferenceError the
  // first time anybody sent a message.
  const ui = fs.readFileSync('waffle-ai.js', 'utf8');
  const send = ui.slice(ui.indexOf('async function sendMessage(rawText) {'));
  assert.ok(send.length > 1000, 'that is the whole function, not a fragment');

  const declares = send.indexOf('const fileContext = nonImageFiles.map(');
  const speaks = send.indexOf('const speakingAs = promptAgent();');
  const builds = send.indexOf('buildWaffleSystemPrompt({');
  const uses = send.indexOf('systemPrompt: effectiveSystemPrompt');
  assert.ok(declares > -1, 'the turn computes what was attached');
  assert.ok(speaks > declares, 'and works out who is answering');
  assert.ok(builds > speaks, 'the persona is built after both, so the names are in scope');
  assert.ok(uses > builds, 'and the engine is handed the result');

  // A message can hold a photo, a document and an agent at once, and all three
  // have to reach the same call.
  const call = send.slice(builds, uses);
  assert.match(call, /vision: imageUrls\.length > 0/, 'the image does');
  assert.match(call, /hasFile: Boolean\(fileContext\)/, 'so does the file');
  assert.match(call, /agent: speakingAs/, 'and so does the agent');

  // The server path must not fall back to "no prompt". It used to: `undefined`
  // means the server uses its own standing persona, which is Sir Waffle's, so an
  // agent would have been silently ignored on every chat that left the browser.
  //
  // 1.3.5 adds a third engine with no standing persona of its own — a provider you
  // bring a key for — and the condition grew a name to cover it. So the pin names
  // each reason rather than the whole expression: what it protects is "every engine
  // that is not the llama.cpp server gets the persona built here", and that is four
  // facts, not one string that has to be re-typed every time a fifth appears.
  const gate = send.slice(speaks, builds);
  assert.match(gate, /usesBrowserEngine/, 'the browser engines get it');
  assert.match(gate, /speakingAs/, 'a chat with an agent on it sends a persona even when the server is answering');
  assert.match(gate, /imageUrls\.length/, 'and so does a turn carrying a photo');
  assert.match(gate, /byokIsSelected\(\)/, 'and a provider of your own, which has never heard of this kitchen');
  assert.match(gate, /effectiveSystemPrompt =/, 'the one name every branch of it assigns');
  assert.doesNotMatch(gate, /effectiveSystemPrompt = undefined/, 'and no branch skips the persona outright');
});

test('an agent is added to the persona, and an empty one changes nothing at all', () => {
  const base = buildWaffleSystemPrompt();
  const agent = { name: 'Professor Pips', instructions: 'Explain things slowly, and never use a word without defining it.' };
  const withAgent = buildWaffleSystemPrompt({ agent });

  assert.match(withAgent, /^You are Sir Waffle/, 'the kitchen identity still opens the prompt');
  assert.equal(isWafflePersona(withAgent), true, 'so the server still recognises it as ours and does not repeat the language rule');
  assert.ok(withAgent.endsWith(WAFFLE_IDENTITY_GUARD), 'and the leak guard is still the last thing the model reads');

  // After the house rules, and the block says so. A persona is exactly the kind
  // of instruction a small model reads as "the rules above were an example", so
  // which of the two wins is stated rather than left to the ordering.
  const at = withAgent.indexOf('For this conversation you are Professor Pips');
  assert.ok(at > withAgent.indexOf(WAFFLE_HOUSE_RULES[WAFFLE_HOUSE_RULES.length - 1]),
    'it comes after the last house rule');
  assert.ok(at < withAgent.indexOf(WAFFLE_IDENTITY_GUARD), 'and before the guard');
  assert.match(withAgent, /It does not change any rule above it/, 'which is said out loud');
  for (const rule of WAFFLE_HOUSE_RULES) {
    assert.ok(withAgent.includes(rule), `house rule still present: ${rule.slice(0, 32)}`);
  }

  // The name goes in first and last, the two positions a small model keeps.
  assert.ok(withAgent.lastIndexOf('Professor Pips') > withAgent.indexOf('Professor Pips'),
    'the name is at both ends of the block');
  assert.ok(withAgent.includes(`The visitor's instructions for Professor Pips are: ${agent.instructions}`),
    'and the instructions travel verbatim, so sanitising them is the store\'s job and not this one');

  // Somebody who made an agent and left it blank gets Sir Waffle, byte for byte.
  // There is then no second prompt to keep in step with the first.
  for (const empty of [null, undefined, {}, { name: '', instructions: '' }, { name: '   ', instructions: '\n\t' }]) {
    assert.equal(buildWaffleSystemPrompt({ agent: empty }), base, JSON.stringify(empty));
    assert.equal(agentPromptBlock(empty), '');
  }
  assert.equal(agentPromptBlock('not an object'), '');

  // A name with no instructions is still an agent, and an agent with no name is
  // still described — neither half is required for the other to matter.
  assert.match(buildWaffleSystemPrompt({ agent: { name: 'Owl' } }), /you are Owl, a persona the visitor created/);
  assert.ok(!buildWaffleSystemPrompt({ agent: { name: 'Owl' } }).includes("instructions for Owl are:"),
    'and it does not invent an instruction sentence for an agent that has none');
  assert.match(
    buildWaffleSystemPrompt({ agent: { instructions: 'Be brief.' } }),
    /you are the agent the visitor described/,
    'a nameless draft still gets a subject to refer to'
  );
});

test('the server takes the whole persona the browser can build, not the first 1500 of it', async () => {
  const { WAFFLE_SYSTEM_PROMPT_MAX, WAFFLE_SYSTEM_PROMPT } = await import('../waffle-ai-server.js');
  const { AGENT_NAME_MAX, AGENT_INSTRUCTIONS_MAX } = await import('../waffle-agents.js');

  // The longest thing the client can send: every option on, and an agent at both
  // of its caps. Measured rather than estimated, because the two files that decide
  // it are not the file that enforces the ceiling.
  const worst = buildWaffleSystemPrompt({
    vision: true,
    hasFile: true,
    agent: { name: 'N'.repeat(AGENT_NAME_MAX), instructions: 'I'.repeat(AGENT_INSTRUCTIONS_MAX) }
  });
  assert.ok(worst.length <= WAFFLE_SYSTEM_PROMPT_MAX,
    `the worst-case persona is ${worst.length} characters and the server takes ${WAFFLE_SYSTEM_PROMPT_MAX}`);

  // And the reason length is the wrong thing to check on its own: truncation cuts
  // from the end, which is where the two rules that stop a small model misbehaving
  // are. Both have to survive the trip.
  const taken = worst.slice(0, WAFFLE_SYSTEM_PROMPT_MAX);
  assert.ok(taken.includes(WAFFLE_ATTACHED_FILE_RULE), 'the attached-file rule arrives whole');
  assert.ok(taken.endsWith(WAFFLE_IDENTITY_GUARD), 'and so does the guard, still last');

  // A typical agent conversation with a file, which is the case that was actually
  // being truncated: 1702 characters against a 1500 ceiling.
  const typical = buildWaffleSystemPrompt({ hasFile: true, agent: { name: 'Professor Pips', instructions: 'Explain slowly.' } });
  assert.ok(typical.length < WAFFLE_SYSTEM_PROMPT_MAX, `a typical agent turn is ${typical.length}`);
  assert.ok(typical.includes(WAFFLE_ATTACHED_FILE_RULE) && typical.endsWith(WAFFLE_IDENTITY_GUARD));

  // The ceiling is still a ceiling: it exists to stop a runaway client prompt, so
  // it is not allowed to become "whatever anybody sends".
  assert.ok(WAFFLE_SYSTEM_PROMPT_MAX <= 8000, `${WAFFLE_SYSTEM_PROMPT_MAX} is a limit and not an open door`);
  assert.ok(WAFFLE_SYSTEM_PROMPT_MAX > WAFFLE_SYSTEM_PROMPT.length, 'and it is above the standing persona it was sized around');

  const serverSrc = fs.readFileSync('waffle-ai-server.js', 'utf8');
  assert.match(serverSrc, /slice\(0, WAFFLE_SYSTEM_PROMPT_MAX\)/, 'the slice uses the constant, not a number of its own');
  assert.ok(!serverSrc.includes('slice(0, 1500)'), 'and the old ceiling is gone');
});

test('the fence cleaning cannot be reached by a prompt injection that renames the markers', () => {
  // Only the four markers this kitchen writes are removed. A model that invents
  // its own scaffolding is a different bug and should stay visible rather than
  // be silently swallowed.
  const invented = '--- BEGIN RESPONSE ---\nhello\n--- END RESPONSE ---';
  assert.equal(stripModelScaffolding(invented), invented);
});
