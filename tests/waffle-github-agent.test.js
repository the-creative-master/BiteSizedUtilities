/**
 * Agent Mode (early), the GitHub half: parse, refuse, propose, apply, merge.
 *
 * The behaviour that matters here is not the HTTP — GitHub's API is GitHub's
 * problem — it is the kitchen's own promises around it: a path that escapes
 * the repository is refused before it becomes an API path; the last fence
 * for a file wins; a read-only token is refused at link time rather than
 * mid-plan; the pull request is created only from a plan with files, in
 * branch → files → PR order; and merging is its own call that refuses to
 * run without a PR number. Every network function takes an injected fetch,
 * so all of that is driven here against a recording fake — no token, no
 * repository, no network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  GITHUB_AGENT_SESSION_KEY,
  parseGitHubRepo, sanitizeAgentPath, encodeGitHubContent, decodeGitHubContent,
  parseAgentFilePlan, linkGitHub, createAgentPullRequest, mergeAgentPullRequest,
  loadGitHubAgentLink, saveGitHubAgentLink, clearGitHubAgentLink
} from '../waffle-github-agent.js';
import { buildWaffleSystemPrompt } from '../waffle-persona.js';

const LINK = { token: 'tok_test', repo: 'octocat/hello-world', base: 'main' };

/** A fetch that records every call and answers from a route table. */
function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const method = init.method || 'GET';
    calls.push({ url, method, body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers });
    const route = routes.find(r => r.method === method && url.includes(r.match));
    const data = route ? route.data : { message: 'no route' };
    const status = route ? (route.status ?? 200) : 404;
    return { ok: status >= 200 && status < 300, status, json: async () => data };
  };
  return { fetchImpl, calls };
}

test('a repository is owner/repo however it was pasted, and nothing else', () => {
  assert.deepEqual(parseGitHubRepo('octocat/hello-world'),
    { owner: 'octocat', repo: 'hello-world', fullName: 'octocat/hello-world' });
  assert.equal(parseGitHubRepo('https://github.com/octocat/hello-world/tree/main/src').fullName,
    'octocat/hello-world', 'a tree URL pasted from the browser still names the repo');
  assert.equal(parseGitHubRepo('octocat/hello-world.git').fullName, 'octocat/hello-world');
  for (const bad of ['', 'octocat', 'octocat/hello/world', 'https://example.com/a/b', '../evil', 'octo cat/repo']) {
    assert.equal(parseGitHubRepo(bad), null, `"${bad}" is not a repository`);
  }
});

test('a proposed path that escapes the repository is refused', () => {
  assert.equal(sanitizeAgentPath('src/app.js'), 'src/app.js');
  assert.equal(sanitizeAgentPath('./src/app.js'), 'src/app.js');
  for (const bad of ['../secret.txt', 'src/../../secret.txt', '/abs/path.js', 'src\\..\\secret.txt', 'a//b.js', '', '   ']) {
    assert.equal(sanitizeAgentPath(bad), '', `"${bad}" must not become a Contents API path`);
  }
});

test('file content round-trips through the Contents API encoding, unicode included', () => {
  const text = 'héllo wörld — “quoted”\nsecond line ✓';
  assert.equal(decodeGitHubContent(encodeGitHubContent(text)), text);
  assert.equal(decodeGitHubContent('aGVs\nbG8='), 'hello', 'base64 wrapped by the API still decodes');
});

test('the plan is the fences: last one wins, escapes dropped, heading is the title', () => {
  const plan = parseAgentFilePlan([
    '# Fix the toggle',
    'Plan first.',
    '```file:src/app.js',
    'first draft',
    '```',
    '```file:../evil.js',
    'must not land',
    '```',
    '```file:src/app.js',
    'corrected draft',
    '```',
    '```file:README.md',
    '# Readme',
    '```'
  ].join('\n'));
  assert.equal(plan.title, 'Fix the toggle');
  assert.deepEqual(plan.files, [
    { path: 'src/app.js', content: 'corrected draft' },
    { path: 'README.md', content: '# Readme' }
  ]);
  assert.deepEqual(parseAgentFilePlan('no fences here').files, [],
    'no fences, no plan — the panel says so instead of inventing files');
});

test('linking refuses a read-only token at the door, and accepts a push token', async () => {
  const readOnly = fakeFetch([
    { method: 'GET', match: '/user', data: { login: 'octocat' } },
    { method: 'GET', match: '/repos/octocat/hello-world', data: { permissions: { push: false } } }
  ]);
  await assert.rejects(linkGitHub(readOnly.fetchImpl, { token: 'tok', repoInput: 'octocat/hello-world' }),
    /cannot push/, 'a token that cannot push is refused before any branch exists');

  const writable = fakeFetch([
    { method: 'GET', match: '/user', data: { login: 'octocat' } },
    { method: 'GET', match: '/repos/octocat/hello-world', data: { permissions: { push: true } } }
  ]);
  const link = await linkGitHub(writable.fetchImpl, { token: ' tok ', repoInput: 'octocat/hello-world' });
  assert.equal(link.token, 'tok');
  assert.equal(link.repo, 'octocat/hello-world');
  assert.equal(link.base, 'main');
  assert.equal(link.canPush, true);
  assert.equal(writable.calls[0].headers.Authorization, 'Bearer tok');
});

test('Create PR is branch, then files, then the pull request — nothing before the press', async () => {
  const plan = parseAgentFilePlan('# Fix the toggle\n```file:src/app.js\ncode\n```\n```file:notes.md\nhi\n```');
  const { fetchImpl, calls } = fakeFetch([
    { method: 'GET', match: '/git/ref/heads/main', data: { object: { sha: 'abc123' } } },
    { method: 'POST', match: '/git/refs', data: { ref: 'refs/heads/x' }, status: 201 },
    { method: 'GET', match: '/contents/notes.md', data: { type: 'file', sha: 'oldsha' } },
    { method: 'GET', match: '/contents/src/app.js', data: { message: 'Not Found' }, status: 404 },
    { method: 'PUT', match: '/contents/src/app.js', data: { content: { sha: 'n1' } }, status: 201 },
    { method: 'PUT', match: '/contents/notes.md', data: { content: { sha: 'n2' } } },
    { method: 'POST', match: '/pulls', data: { number: 7, html_url: 'https://github.com/octocat/hello-world/pull/7', title: 'Fix the toggle' }, status: 201 }
  ]);
  const result = await createAgentPullRequest(fetchImpl, LINK, plan, { now: new Date('2026-12-31T00:00:00Z') });

  assert.match(result.branch, /^waffle-agent\/20261231000000-fix-the-toggle$/);
  assert.equal(result.pr.number, 7);
  assert.deepEqual(calls.map(c => `${c.method} ${c.url.split('/repos/octocat/hello-world')[1]}`), [
    'GET /git/ref/heads/main',
    'POST /git/refs',
    'GET /contents/src/app.js?ref=waffle-agent%2F20261231000000-fix-the-toggle',
    'PUT /contents/src/app.js',
    'GET /contents/notes.md?ref=waffle-agent%2F20261231000000-fix-the-toggle',
    'PUT /contents/notes.md',
    'POST /pulls'
  ], 'base sha, branch, each file (read-then-write), then the PR — in that order');
  assert.equal(calls[1].body.sha, 'abc123', 'the branch starts at the base commit');
  const putNew = calls.find(c => c.method === 'PUT' && c.url.includes('src/app.js'));
  assert.equal(putNew.body.sha, undefined, 'a new file is written without a sha');
  assert.equal(decodeGitHubContent(putNew.body.content), 'code');
  const putExisting = calls.find(c => c.method === 'PUT' && c.url.includes('notes.md'));
  assert.equal(putExisting.body.sha, 'oldsha', 'an existing file is updated against its current sha');
  const prCall = calls.at(-1);
  assert.deepEqual(
    { title: prCall.body.title, head: prCall.body.head, base: prCall.body.base },
    { title: 'Fix the toggle', head: result.branch, base: 'main' });

  await assert.rejects(createAgentPullRequest(fetchImpl, LINK, { title: 'x', files: [] }),
    /no proposed files/, 'an empty plan opens nothing');
});

test('merge is its own call, and refuses to run without a pull request', async () => {
  const { fetchImpl, calls } = fakeFetch([
    { method: 'PUT', match: '/pulls/7/merge', data: { merged: true, message: 'Pull Request successfully merged', sha: 'def456' } }
  ]);
  const merged = await mergeAgentPullRequest(fetchImpl, LINK, 7);
  assert.deepEqual(merged, { merged: true, message: 'Pull Request successfully merged', sha: 'def456' });
  assert.equal(calls[0].body.merge_method, 'merge');
  await assert.rejects(mergeAgentPullRequest(fetchImpl, LINK, 0), /no pull request number/);
  await assert.rejects(mergeAgentPullRequest(fetchImpl, LINK, null), /no pull request number/);
  assert.equal(calls.length, 1, 'the refusals made no request');
});

test('the link lives in session storage only, and a garbage entry loads as no link', () => {
  const store = new Map();
  const storage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: k => store.delete(k)
  };
  assert.equal(saveGitHubAgentLink({ ...LINK, login: 'octocat' }, storage), true);
  assert.ok(store.has(GITHUB_AGENT_SESSION_KEY), 'under the one session key');
  const loaded = loadGitHubAgentLink(storage);
  assert.equal(loaded.repo, 'octocat/hello-world');
  assert.equal(loaded.token, 'tok_test');
  assert.equal(loaded.canPush, null, 'a restored link does not claim a permission nobody re-checked');
  clearGitHubAgentLink(storage);
  assert.equal(loadGitHubAgentLink(storage), null);
  store.set(GITHUB_AGENT_SESSION_KEY, 'not json');
  assert.equal(loadGitHubAgentLink(storage), null, 'garbage in storage is no link, not a crash');
});

test('the layer rides over the chosen model, and only when Agent Mode is on', () => {
  const off = buildWaffleSystemPrompt({});
  assert.ok(!off.includes('file:<repo-relative-path>'), 'an ordinary turn carries no agent layer');
  const on = buildWaffleSystemPrompt({ agentMode: true });
  assert.match(on, /file:<repo-relative-path>/, 'the fence discipline is in the prompt');
  assert.match(on, /Do not claim that you committed, pushed, opened a pull request, or merged anything/,
    'and the model is told plainly that applying files is the visitor pressing a button, not its doing');
});

test('the toggle and panel are backup-kitchen markup, and every turn re-checks the build', () => {
  const src = fs.readFileSync(new URL('../waffle-ai.js', import.meta.url), 'utf8');
  assert.match(src, /const agentToggleHtml = isBackupBuild\(\)/,
    'the toggle markup only exists behind the backup door — absent on the public page, not hidden');
  assert.match(src, /function agentModeOnThisTurn\(\) \{\s*return agentMode && isBackupBuild\(\);\s*\}/,
    'and the flag is re-checked against the build on every turn, so stale state cannot carry the layer across');
  assert.match(src, /agentMode: agentModeOn/, 'the layer is passed into the one prompt build, over whichever model was chosen');
  assert.match(src, /data-agent-pr/, 'the proposed-files bar offers Create PR under the reply');
  assert.match(src, /data-agent-merge/, 'and Merge as its own, separate control');
});
