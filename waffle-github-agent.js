/**
 * Waffle AI Agent Mode (early): the GitHub half.
 *
 * Agent Mode itself is a prompt layer (WAFFLE_AGENT_MODE_RULE in
 * waffle-persona.js) over whichever model the visitor already chose. This
 * module is the part the model cannot do: reading a linked repository into
 * the turn, applying the model's proposed files to a fresh branch, opening
 * the pull request, and merging it — each only when the visitor presses the
 * button that says so, after the proposed files have been on screen.
 *
 * There is no server in this kitchen and no OAuth client secret to hide one
 * behind, so "linking GitHub" means the visitor pastes a fine-grained token
 * for one repository (Contents and Pull requests read/write is enough). The
 * token is kept in sessionStorage — this tab only — never in localStorage,
 * never in a chat, and never in a plan: a saved conversation can be exported
 * and shared, and a credential must not ride along in it.
 *
 * Everything network-shaped takes an injected `fetchImpl`, for the reason
 * the rest of the AI stack does: the behaviour that matters here (which
 * endpoints, in which order, with what bodies) is testable without a plan,
 * a token, or a repository.
 */

export const GITHUB_API_BASE = 'https://api.github.com';
export const GITHUB_AGENT_SESSION_KEY = 'waffle-ai-github-agent-v1';

const GITHUB_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const GITHUB_REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * A repository as `owner/repo`, from either that spelling or a github.com
 * URL with anything after the repo name (a tree page, a .git suffix).
 * Returns null for anything that is not exactly that, so a stray paste
 * fails at the panel instead of becoming a stranger's API path.
 */
export function parseGitHubRepo(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;
  let candidate = text;
  const url = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)/i.exec(text);
  if (url) candidate = `${url[1]}/${url[2]}`;
  candidate = candidate.replace(/\.git$/i, '');
  const parts = candidate.split('/');
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!GITHUB_OWNER_RE.test(owner) || !GITHUB_REPO_RE.test(repo) || repo === '.' || repo === '..') return null;
  return { owner, repo, fullName: `${owner}/${repo}` };
}

function repoFullName(link) {
  if (!link) return '';
  if (typeof link.repo === 'string') return parseGitHubRepo(link.repo)?.fullName || '';
  if (link.repo && typeof link.repo === 'object') return parseGitHubRepo(link.repo.fullName || `${link.repo.owner || ''}/${link.repo.repo || ''}`)?.fullName || '';
  if (link.owner && link.repoName) return `${link.owner}/${link.repoName}`;
  return '';
}

/**
 * A repo-relative path the Contents API will accept, or '' when it must be
 * refused: absolute paths, `..` segments, backslashes, and empty segments
 * are how a proposed file escapes the repository it was proposed for.
 */
export function sanitizeAgentPath(input) {
  const text = String(input ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
  if (!text || text.startsWith('/') || text.length > 512 || /[\u0000-\u001f]/.test(text)) return '';
  const segments = text.split('/');
  if (segments.some(seg => !seg || seg === '.' || seg === '..')) return '';
  return segments.join('/');
}

export function encodeGitHubContent(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return globalThis.btoa(binary);
}

export function decodeGitHubContent(data) {
  const binary = globalThis.atob(String(data ?? '').replace(/\s+/g, ''));
  const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * What the model proposed, read back out of its answer: every
 * ```file:<path> fence whose path stays inside the repository. The last
 * fence for a path wins (a model correcting itself mid-answer should land
 * its correction), and the first heading outside a fence becomes the pull
 * request title it most likely meant.
 */
export function parseAgentFilePlan(text, { maxFiles = 20, maxContentChars = 60000 } = {}) {
  const source = String(text ?? '');
  const files = new Map();
  let title = '';
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const fence = /^```file:(.+?)\s*$/.exec(lines[i]);
    if (fence) {
      const path = sanitizeAgentPath(fence[1]);
      const body = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) { body.push(lines[i]); i++; }
      if (path) files.set(path, body.join('\n').slice(0, maxContentChars));
      continue;
    }
    if (!title) {
      const heading = /^#\s+(.+?)\s*$/.exec(lines[i]);
      if (heading) title = heading[1].trim();
    }
  }
  return {
    title: title || 'Agent Mode changes',
    files: [...files.entries()].slice(0, maxFiles).map(([path, content]) => ({ path, content }))
  };
}

function errorFrom(status, data, fallback) {
  const detail = data && typeof data.message === 'string' && data.message.trim()
    ? data.message.trim()
    : fallback;
  const err = new Error(`${detail} (GitHub ${status})`);
  err.status = status;
  return err;
}

export async function githubRequest(fetchImpl, token, path, { method = 'GET', body } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('No fetch implementation is available for GitHub.');
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetchImpl(`${GITHUB_API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw errorFrom(response.status, data, `GitHub request failed: ${method} ${path}`);
  return data;
}

/** A branch or file path as a GitHub API path, segment by segment. */
export function encodeGitHubPath(path) {
  return String(path ?? '').split('/').map(seg => encodeURIComponent(seg)).join('/');
}

/**
 * Link GitHub: prove the token answers /user and can push to this repo.
 * A permissions object that says push is false is a hard stop — opening a
 * branch with a read-only token would only fail later, stranger, mid-plan.
 * A token whose repo payload carries no permissions object (fine-grained
 * tokens scoped to one repo can look like this) is linked with canPush
 * unknown rather than refused on a guess.
 */
export async function linkGitHub(fetchImpl, { token, repoInput, base = 'main' } = {}) {
  const parsed = parseGitHubRepo(repoInput);
  if (!parsed) throw new Error('Enter the repository as owner/repo, for example octocat/hello-world.');
  const cleanToken = String(token ?? '').trim();
  if (!cleanToken) throw new Error('Paste a GitHub token for this repository first.');
  const user = await githubRequest(fetchImpl, cleanToken, '/user');
  const repo = await githubRequest(fetchImpl, cleanToken, `/repos/${encodeGitHubPath(parsed.fullName)}`);
  const permissions = repo && typeof repo === 'object' ? repo.permissions : null;
  if (permissions && permissions.push === false) {
    throw new Error('That token can read this repository but cannot push to it. Agent Mode needs Contents read/write and Pull requests read/write on this one repo.');
  }
  return {
    token: cleanToken,
    repo: parsed.fullName,
    owner: parsed.owner,
    repoName: parsed.repo,
    base: String(base ?? '').trim() || 'main',
    login: user?.login || '',
    canPush: permissions ? Boolean(permissions.push) : null
  };
}

const CONTEXT_EXTENSIONS = new Set([
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'md', 'json', 'html', 'css',
  'java', 'c', 'h', 'cpp', 'hpp', 'rs', 'go', 'rb', 'php', 'yml', 'yaml', 'toml', 'txt'
]);

/** Paths the prompt actually mentions, best first: known to the tree, or path-shaped with a code extension. */
export function mentionedRepoPaths(prompt, knownPaths = []) {
  const known = new Set(knownPaths);
  const found = [];
  const seen = new Set();
  const pattern = /[A-Za-z0-9_][A-Za-z0-9_.\/-]*\.[A-Za-z0-9]{1,10}/g;
  for (const match of String(prompt ?? '').matchAll(pattern)) {
    const path = sanitizeAgentPath(match[0].replace(/^[./]+/, ''));
    if (!path || seen.has(path)) continue;
    const ext = path.split('.').pop().toLowerCase();
    if (known.has(path) || (path.includes('/') && CONTEXT_EXTENSIONS.has(ext))) {
      seen.add(path);
      found.push(path);
    }
  }
  return found;
}

/**
 * The repository context one Agent Mode turn carries: the file list, the
 * README, and the files the prompt named — capped, because a whole repo in
 * a browser model's context is a way to answer nothing at all. This is
 * prompt context, not a claim: the model still has to propose file fences
 * before anything is applied.
 */
export async function fetchRepoContext(fetchImpl, link, prompt = '', { maxFiles = 4, maxChars = 24000 } = {}) {
  const fullName = repoFullName(link);
  if (!fullName) throw new Error('Link a GitHub repository first.');
  const base = String(link?.base || 'main').trim() || 'main';
  const tree = await githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/git/trees/${encodeGitHubPath(base)}?recursive=1`);
  const paths = (Array.isArray(tree?.tree) ? tree.tree : [])
    .filter(entry => entry?.type === 'blob' && typeof entry.path === 'string')
    .map(entry => entry.path);
  const targets = mentionedRepoPaths(prompt, paths).slice(0, maxFiles);
  const readme = paths.find(p => /(^|\/)readme(\.[^/]+)?$/i.test(p));
  if (readme && !targets.includes(readme)) targets.push(readme);

  const sections = [
    `Repository: ${fullName}`,
    `Base branch: ${base}`,
    `Files in this repository (${paths.length}${tree?.truncated ? ', truncated by GitHub' : ''}; first ${Math.min(paths.length, 300)} shown):`,
    paths.slice(0, 300).join('\n')
  ];
  let used = sections.join('\n').length;
  for (const path of targets) {
    if (used >= maxChars) break;
    let data;
    try {
      data = await githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/contents/${encodeGitHubPath(path)}?ref=${encodeURIComponent(base)}`);
    } catch { continue; }
    if (!data || data.type !== 'file' || typeof data.content !== 'string') continue;
    let content = '';
    try { content = decodeGitHubContent(data.content); } catch { continue; }
    content = content.slice(0, Math.max(0, maxChars - used));
    if (!content) continue;
    const section = `\n--- BEGIN FILE: ${path} ---\n${content}\n--- END FILE: ${path} ---`;
    sections.push(section);
    used += section.length;
  }
  return sections.join('\n').slice(0, maxChars);
}

export function agentBranchName(title = '', now = new Date()) {
  const stamp = now.toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  const slug = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  return `waffle-agent/${stamp}${slug ? `-${slug}` : ''}`;
}

async function branchSha(fetchImpl, link, branch) {
  const fullName = repoFullName(link);
  const data = await githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/git/ref/heads/${encodeGitHubPath(branch)}`);
  return data?.object?.sha || '';
}

export async function createAgentBranch(fetchImpl, link, branch) {
  const fullName = repoFullName(link);
  const sha = await branchSha(fetchImpl, link, String(link?.base || 'main').trim() || 'main');
  if (!sha) throw new Error('GitHub did not return a commit for the base branch.');
  try {
    await githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/git/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${branch}`, sha }
    });
  } catch (err) {
    if (err?.status !== 422) throw err;
    // 422 here is GitHub saying the ref already exists; reusing it keeps a
    // doubled press of the Create PR button from failing on its own branch.
  }
  return branch;
}

export async function putAgentFile(fetchImpl, link, file, branch) {
  const fullName = repoFullName(link);
  const path = sanitizeAgentPath(file?.path || '');
  if (!path) throw new Error('One proposed file has a path that cannot live in this repository.');
  let sha;
  try {
    const existing = await githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/contents/${encodeGitHubPath(path)}?ref=${encodeURIComponent(branch)}`);
    if (existing?.type === 'file' && existing.sha) sha = existing.sha;
  } catch (err) {
    if (err?.status !== 404) throw err;
  }
  return githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/contents/${encodeGitHubPath(path)}`, {
    method: 'PUT',
    body: {
      message: `Agent Mode: ${path}`,
      content: encodeGitHubContent(file?.content ?? ''),
      branch,
      ...(sha ? { sha } : {})
    }
  });
}

/**
 * Branch, files, pull request — in that order, and only called from the
 * button that says "Create PR". The merge is a separate function and a
 * separate press on purpose: a proposed change landing on the base branch
 * is the visitor's decision, made after GitHub has shown them the diff.
 */
export async function createAgentPullRequest(fetchImpl, link, plan, { now = new Date() } = {}) {
  const fullName = repoFullName(link);
  if (!fullName) throw new Error('Link a GitHub repository first.');
  const files = Array.isArray(plan?.files) ? plan.files : [];
  if (!files.length) throw new Error('There are no proposed files to apply. Ask the model for complete file contents in file fences first.');
  const branch = agentBranchName(plan?.title || '', now);
  await createAgentBranch(fetchImpl, link, branch);
  for (const file of files) await putAgentFile(fetchImpl, link, file, branch);
  const title = String(plan?.title || 'Agent Mode changes').trim().slice(0, 240) || 'Agent Mode changes';
  const body = [
    'Created with Waffle AI Agent Mode (early) in the backup kitchen.',
    '',
    'Files:',
    ...files.map(file => `- ${file.path}`),
    '',
    'Review before merging.'
  ].join('\n');
  const pr = await githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/pulls`, {
    method: 'POST',
    body: { title, head: branch, base: String(link?.base || 'main').trim() || 'main', body }
  });
  return {
    branch,
    pr: {
      number: pr?.number || null,
      url: pr?.html_url || '',
      title: pr?.title || title
    }
  };
}

export async function mergeAgentPullRequest(fetchImpl, link, number) {
  const fullName = repoFullName(link);
  const prNumber = Number(number);
  if (!fullName) throw new Error('Link a GitHub repository first.');
  if (!Number.isInteger(prNumber) || prNumber <= 0) throw new Error('There is no pull request number to merge yet.');
  const data = await githubRequest(fetchImpl, link?.token || '', `/repos/${encodeGitHubPath(fullName)}/pulls/${prNumber}/merge`, {
    method: 'PUT',
    body: { merge_method: 'merge' }
  });
  return { merged: Boolean(data?.merged), message: data?.message || '', sha: data?.sha || '' };
}

/* Session-only link storage. The token lives here and nowhere else: not
 * localStorage (it would outlive the tab and ride into every export), not
 * in a chat thread, and not in an Agent Mode plan. */

export function loadGitHubAgentLink(storage = globalThis.sessionStorage) {
  try {
    if (!storage?.getItem) return null;
    const parsed = JSON.parse(storage.getItem(GITHUB_AGENT_SESSION_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object') return null;
    const repo = parseGitHubRepo(parsed.repo);
    if (!repo || !String(parsed.token || '').trim()) return null;
    return {
      token: String(parsed.token),
      repo: repo.fullName,
      owner: repo.owner,
      repoName: repo.repo,
      base: String(parsed.base || 'main').trim() || 'main',
      login: String(parsed.login || ''),
      canPush: null
    };
  } catch { return null; }
}

export function saveGitHubAgentLink(link, storage = globalThis.sessionStorage) {
  try {
    if (!storage?.setItem || !link) return false;
    storage.setItem(GITHUB_AGENT_SESSION_KEY, JSON.stringify({
      token: String(link.token || ''),
      repo: repoFullName(link),
      base: String(link.base || 'main').trim() || 'main',
      login: String(link.login || '')
    }));
    return true;
  } catch { return false; }
}

export function clearGitHubAgentLink(storage = globalThis.sessionStorage) {
  try { storage?.removeItem?.(GITHUB_AGENT_SESSION_KEY); } catch { /* private mode: nothing was kept */ }
}
