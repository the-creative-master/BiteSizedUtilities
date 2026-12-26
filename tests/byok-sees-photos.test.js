/**
 * A key of your own is asked about the photo.
 *
 * For six releases an image turn took the key off the chain entirely — `hasImages ?
 * null : resolveByokSelection(...)` — on reasoning that was sound about the request and
 * wrong about the fix: the request carried text only, so a provider that could see the
 * picture would have been shown nothing. The answer was to put the picture in the
 * request, which both wire formats have had a field for all along. What the gate cost
 * instead was every image turn, for every visitor, downloading 1.5 GB of somebody
 * else's vision model on this device, including the visitors whose key points at a
 * model that sees perfectly well.
 *
 * These tests hold the three things that made that possible: the photo reaching the
 * wire in the shape each provider wants, the key staying on the chain for an image
 * turn, and a provider that cannot see ending up at a bug report rather than in a
 * sentence that says the kitchen knew better than to ask.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  imageDataUrlParts, byokImageParts, streamByokChat, classifyByokFailure,
  BYOK_WIRE_OPENAI, BYOK_WIRE_ANTHROPIC
} from '../waffle-byok.js';
import { feedbackUrlFor, kitchenFactsFor, isFeedbackUrl } from '../kitchen-feedback.js';
import { formatWaffleMarkdown } from '../waffle-ai.js';

// Read once, above every test that pins a shape in it.
const aiSrc = fs.readFileSync('waffle-ai.js', 'utf8');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const KEY = 'sk-sees-photos-0123456789abcdef';

/**
 * A fetch that keeps the body it was handed and answers with one whole reply.
 *
 * The shape of the answer follows the endpoint, because the two wire formats read
 * different fields and a stub that only knew one would have the Anthropic case
 * failing for a reason that has nothing to do with photos.
 */
function stub() {
  const seen = [];
  return {
    seen,
    fetchImpl: async (endpoint, init) => {
      seen.push({ endpoint, headers: init.headers, body: JSON.parse(init.body) });
      const anthropic = /\/messages$/.test(endpoint);
      return {
        ok: true,
        status: 200,
        body: null,
        json: async () => (anthropic ? { content: [{ text: 'a waffle' }] } : { choices: [{ message: { content: 'a waffle' } }] })
      };
    }
  };
}

const ask = (wire, over = {}) => {
  const s = stub();
  return streamByokChat({
    baseUrl: wire === BYOK_WIRE_ANTHROPIC ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1',
    apiKey: KEY,
    model: wire === BYOK_WIRE_ANTHROPIC ? 'claude-x' : 'gpt-4o',
    wire,
    messages: [
      { role: 'user', content: 'an earlier question' },
      { role: 'assistant', content: 'an earlier answer' },
      { role: 'user', content: 'what is in this one?' }
    ],
    systemPrompt: 'You are Sir Waffle.',
    imageUrls: [PNG, JPG],
    fetchImpl: s.fetchImpl,
    ...over
  }).then(() => s.seen[0]);
};

/* ---------------------------------- the encoding ---------------------------------- */

test('a data URL is split into the two halves the Anthropic wire asks for', () => {
  assert.deepEqual(imageDataUrlParts(PNG), { mediaType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUg==' });
  assert.deepEqual(imageDataUrlParts(JPG), { mediaType: 'image/jpeg', data: '/9j/4AAQSkZJRg==' });
  assert.equal(imageDataUrlParts('data:image/svg+xml;base64,PHN2Zz4=').mediaType, 'image/svg+xml',
    'a media type with a suffix in it survives');
});

test('anything that is not a data URL of an image is refused rather than guessed at', () => {
  // A blob URL cannot be encoded from here without reading it back through a fetch, and
  // a provider handed one answers with a 400 about a picture the visitor can still see.
  assert.equal(imageDataUrlParts('blob:https://kitchen/8f2c'), null);
  assert.equal(imageDataUrlParts('https://example.invalid/a.png'), null);
  assert.equal(imageDataUrlParts('data:text/plain;base64,aGk='), null);
  assert.equal(imageDataUrlParts('data:image/png,iVBOR'), null, 'base64 is required, not assumed');
  assert.equal(imageDataUrlParts(null), null);
  assert.equal(imageDataUrlParts(undefined), null);
});

test('the OpenAI wire takes the data URL whole', () => {
  const out = byokImageParts([PNG, JPG], BYOK_WIRE_OPENAI);
  assert.deepEqual(out.parts, [
    { type: 'image_url', image_url: { url: PNG } },
    { type: 'image_url', image_url: { url: JPG } }
  ]);
  assert.equal(out.sent, 2);
  assert.equal(out.skipped, 0);
});

test('the Anthropic wire takes base64 and a media type, in its own source field', () => {
  const out = byokImageParts([PNG], BYOK_WIRE_ANTHROPIC);
  assert.deepEqual(out.parts, [
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUg==' } }
  ]);
});

test('a photo that cannot be encoded is counted, not quietly dropped', () => {
  // The count exists so the status line can say "2 of 3 went" instead of sending fewer
  // pictures than were attached and letting the answer look complete.
  const openai = byokImageParts([PNG, 'blob:x', JPG], BYOK_WIRE_OPENAI);
  assert.equal(openai.sent, 2);
  assert.equal(openai.skipped, 1);

  const anthropic = byokImageParts([PNG, 'https://example.invalid/a.png'], BYOK_WIRE_ANTHROPIC);
  assert.equal(anthropic.sent, 1, 'the https one is fine on the other wire and not on this one');
  assert.equal(anthropic.skipped, 1);

  assert.deepEqual(byokImageParts([], BYOK_WIRE_OPENAI), { parts: [], skipped: 0, sent: 0 });
  assert.deepEqual(byokImageParts(null, BYOK_WIRE_ANTHROPIC), { parts: [], skipped: 0, sent: 0 },
    'and nothing handed in is nothing to send, not an error');
});

/* ------------------------------------ the request ------------------------------------ */

test('the photo goes on the newest thing the visitor said, on both wires', async () => {
  for (const wire of [BYOK_WIRE_OPENAI, BYOK_WIRE_ANTHROPIC]) {
    const req = await ask(wire);
    const users = req.body.messages.filter(m => m.role === 'user');
    assert.equal(users.length, 2, `${wire}: both user turns are still in the body`);
    assert.equal(users[0].content, 'an earlier question',
      `${wire}: an earlier turn is untouched — re-sending every photo in the history on every reply is a body a provider bills and rejects on size`);
    assert.ok(Array.isArray(users[1].content), `${wire}: the newest one carries blocks`);
    assert.equal(users[1].content[0].type, 'text', `${wire}: its own words are still first`);
    assert.equal(users[1].content[0].text, 'what is in this one?');
    const images = users[1].content.slice(1);
    assert.equal(images.length, 2, `${wire}: both photos went`);
    assert.deepEqual(images.map(i => i.type), wire === BYOK_WIRE_ANTHROPIC ? ['image', 'image'] : ['image_url', 'image_url']);
  }
});

test('the assistant turn between them is left as a string', async () => {
  const req = await ask(BYOK_WIRE_OPENAI);
  const said = req.body.messages.find(m => m.role === 'assistant');
  assert.equal(said.content, 'an earlier answer',
    'blocks on an assistant turn would be a provider error about a photo nobody attached');
});

test('the system prompt keeps its own field on the Anthropic wire', async () => {
  const req = await ask(BYOK_WIRE_ANTHROPIC);
  assert.equal(req.body.system, 'You are Sir Waffle.');
  assert.ok(!req.body.messages.some(m => m.role === 'system'), 'and is not a message');
  assert.equal(req.headers['anthropic-dangerous-direct-browser-access'], 'true',
    'still sent, because a browser cannot call this wire without it');
});

test('a turn with no photo builds exactly the body it always built', async () => {
  const req = await ask(BYOK_WIRE_OPENAI, { imageUrls: [] });
  for (const m of req.body.messages) {
    assert.equal(typeof m.content, 'string', `${m.role}: still one string, so a provider that never sees this code path is unaffected`);
  }
  assert.equal(req.body.messages.at(-1).content, 'what is in this one?');
});

/* ------------------------------------ the failure ------------------------------------ */

test('a provider that will not take the picture is its own class of failure', () => {
  for (const said of [
    'Bad request (400): {"error":{"message":"The model `llama-3.1-8b` does not support image input.","type":"invalid_request_error"}}',
    'Bad request (400): image content is not supported by this model',
    'Unexpected item type in content: expected text but found image'
  ]) {
    assert.equal(classifyByokFailure(said).kind, 'no-vision', `classified: ${said.slice(0, 58)}`);
    assert.match(classifyByokFailure(said).hint, /bug report/i, 'and the hint points at the door');
  }
});

test('a phrasing the classifier has never seen still reaches the door', () => {
  // Twenty providers say "no" in twenty ways and this kitchen has met a handful of
  // them. Widening the pattern to catch every phrasing would start stealing the
  // answers of the classes above it, so the guarantee is not that the class is
  // recognised — it is that the door does not depend on it. The class only chooses
  // which sentence is printed; the message carries the provider's own words and the
  // link either way.
  assert.equal(classifyByokFailure('base64 media_type is not one this endpoint accepts').kind, 'unknown');
  const at = aiSrc.indexOf('  if (hasImages) {\n    // The key is named in the sentence');
  const block = aiSrc.slice(at, aiSrc.indexOf('\n  }\n', at));
  // The call is a statement, not a branch: recognised or not, a URL is built.
  assert.match(block, /^ {4}const door = feedbackUrlFor\(\{$/m, 'the door is built unconditionally');
  // What the class changes is the title on the form, which is wording and not access.
  assert.match(block, /summary: refusedPhoto\n\s*\? 'a provider refused the photo I attached'\n\s*: 'nothing could look at the photo I attached',/);
  // And the link is one element of the message, with nothing guarding it.
  assert.match(block, /^ {6}`\[Report a bug\]\(\$\{door\}\)`$/m, 'the link is in the message whatever the failure was');
  assert.match(block, /failures\.map\(f => `• \$\{f\.step\} → \$\{f\.message\}`\)/,
    'and the provider’s own words are printed, which is what makes an unrecognised one still reportable');
});

test('a failure that merely mentions an image is not blamed on the photo', () => {
  // The class is a residual: everything more specific has already had its turn, so a
  // broad pattern here would steal their answers.
  assert.equal(classifyByokFailure('Something about an imaging study went wrong').kind, 'unknown');
  assert.equal(classifyByokFailure('Invalid API key (401)').kind, 'auth');
  assert.equal(classifyByokFailure('That model was not found (404)').kind, 'missing');
  assert.equal(classifyByokFailure('Failed to fetch').kind, 'network');
  assert.equal(classifyByokFailure('rate limit exceeded 429').kind, 'quota');
  assert.equal(classifyByokFailure('The image was fine but the key is out of credit (429)').kind, 'quota',
    'a credit problem is still a credit problem when a photo is in the sentence');
});

test('the door the failure opens is the same one the nav opens', () => {
  const url = feedbackUrlFor({
    kind: 'bug',
    summary: 'a provider refused the photo I attached',
    ...kitchenFactsFor({ appVersionLabel: () => '1.4.8', isBackupBuild: () => false })
  });
  assert.ok(isFeedbackUrl(url), 'it is a door this kitchen built, with the bug template');
  assert.match(url, /template=report-a-bug\.yml/);
  assert.match(url, /labels=bug/);
  // A link nobody can press is not a door. The failure lands in the chat as a message,
  // and messages render markdown, so the URL has to survive as a clickable anchor.
  const html = formatWaffleMarkdown(`Nothing could look at that photo.\n\n[Report a bug](${url})`);
  assert.match(html, /<a class="waffle-md-link" href="https:\/\/github\.com\//, 'and it renders as a link');
  assert.match(html, />Report a bug<\/a>/);
});

/* ------------------------------ the chain, by shape ------------------------------ */

test('an image turn is not kept off the key', () => {
  assert.doesNotMatch(aiSrc, /hasImages \? null :/, 'the gate that took the key off the chain is gone');
  assert.doesNotMatch(aiSrc, /hasImages \|\| !preferKey \? null :/, 'and so is the one on the routed half');
  assert.match(aiSrc, /const selectedKey = resolveByokSelection\(byokConfig\);/);
});

test('the attempt says it is carrying a photo, and the request is given one', () => {
  const start = aiSrc.indexOf("attempts.unshift({\n      kind: 'byok'");
  assert.ok(start > -1, 'the BYOK attempt is still unshifted, so it is still first');
  const block = aiSrc.slice(start, aiSrc.indexOf('});', start));
  assert.match(block, /vision: hasImages/, 'the flag travels on the attempt');
  assert.doesNotMatch(block, /apiKey/, 'and still holds no key');

  // Bounded by the call rather than by a byte count. The window used to end at 1,200 characters
  // — a round number picked when the branch was shorter, and the day a comment was added
  // inside that branch the assertion started failing on a feature that was still there, two lines
  // further down. `});` is the boundary the code itself draws.
  const branch = aiSrc.indexOf("if (step.kind === 'byok') {");
  const use = aiSrc.slice(branch, aiSrc.indexOf('});', branch) + 3);
  assert.ok(use.length > 400, `and the window really covers the request (${use.length} chars)`);
  assert.match(use, /imageUrls: step\.vision \? imageUrls : \[\]/,
    'handed to the request behind the same flag the local engines use');
});

test('the label does not name a device model over an answer a provider wrote', () => {
  const fn = aiSrc.slice(aiSrc.indexOf('function answeringLabel('));
  const body = fn.slice(0, fn.indexOf('\n}'));
  assert.doesNotMatch(body, /if \(hasImages\) return activeTextCfg\(\)\.label;/,
    'the short-circuit is gone');
  assert.match(body, /hasImages = false/, 'the parameter stays, so every caller still passes a true statement');
});

test('an image turn that fails everywhere ends at a bug report', () => {
  const at = aiSrc.indexOf('  if (hasImages) {\n    // The key is named in the sentence');
  assert.ok(at > -1, 'the image failure is still its own branch, because the chain behind it is not a text chain');
  const block = aiSrc.slice(at, aiSrc.indexOf('\n  }\n', at));
  assert.match(block, /feedbackUrlFor\(\{/, 'a door is built');
  assert.match(block, /kind: 'bug'/, 'to the bug form');
  assert.match(block, /kitchenFactsFor\(\{ appVersionLabel, isBackupBuild \}\)/,
    'carrying the browser, the release and which kitchen — the same facts every other door carries');
  assert.match(block, /noteModelFailure\('text', said\);/,
    'and the report button in the model panel holds it too, which it never did for a photo');
  assert.match(block, /refusedPhoto/, 'a provider that said no is told apart from one that was never reached');
  assert.match(block, /askedKey/, 'and the key is named when it was asked, so the sentence lists what was tried');
});
