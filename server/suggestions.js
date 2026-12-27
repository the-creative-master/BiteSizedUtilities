/**
 * Suggest A Utility — the board itself.
 *
 * This file is the whole feature, minus HTTP: pure functions over a plain array of
 * suggestions, so every rule in it can be tested without starting a server. The server
 * adds the routes and the session; the store adds the encryption; this adds the shape
 * of a suggestion and what may be done to one.
 *
 * What a suggestion is, and is not. It is somebody saying "the kitchen should have a
 * thing that does this". It is not a ticket, not a roadmap and not a promise. There is
 * one required field — what the thing does — because a suggestion with only a name in it
 * is a name, and the kitchen already has 151 of those (the count is read from the catalogue below, so it cannot go stale).
 *
 * Every suggestion carries the username of whoever made it. That is what an account is
 * for here: not a profile, not a settings page, but so a suggestion can be answered, and
 * so the person who made it can withdraw it. It also means the board is not anonymous,
 * which is a real cost and worth stating: somebody suggesting a rude utility is
 * suggesting it under a name they chose.
 */
import crypto from 'node:crypto';
import { allTools } from '../catalog.js';

/**
 * The life of a suggestion. Deliberately short.
 *
 * `new`      nobody has read it yet
 * `looking`  it is being thought about, which is not a promise
 * `built`    it shipped, and `builtAs` says which utility it became
 * `declined` it will not ship, and `declinedReason` says why
 *
 * There is no `in progress`, because a board that shows work in progress is a board
 * somebody has to maintain, and this one is maintained by one person between releases.
 */
export const STATUSES = ['new', 'looking', 'built', 'declined'];

export const TITLE_MIN = 3;
export const TITLE_MAX = 60;
/** The required field. A suggestion is a description; the title is only its label. */
export const WHAT_MIN = 20;
export const WHAT_MAX = 600;
export const WHY_MAX = 300;

export function newId() {
  return `sug-${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Strips the punctuation that makes two spellings of one suggestion look like two
 * suggestions. Lowercase, no emoji, collapsed spaces — a board that lets "Cool thing!"
 * and "cool thing" both exist is a board where the vote count is split in half.
 */
export function normalizeTitle(title) {
  return String(title ?? '')
    .toLowerCase()
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** The utilities that already exist, by the same normalization. The size of
 *  this map is the count the refusal message quotes. */
const HAVE = new Map(allTools.map(t => [normalizeTitle(t.name), t]));

/**
 * Is this something the kitchen already does?
 *
 * Checked against the real catalogue rather than a list kept next to it, so the answer
 * stays true as utilities are added and no test has to be updated to keep it true.
 */
export function alreadyHaveIt(title) {
  const key = normalizeTitle(title);
  if (!key) return null;
  if (HAVE.has(key)) return HAVE.get(key);
  // "a calculator" and "calculator" are the same suggestion.
  const bare = key.replace(/^(a|an|the)\s+/, '');
  if (HAVE.has(bare)) return HAVE.get(bare);
  return null;
}

export function validate({ title, whatItDoes, whyKitchen }) {
  const t = String(title ?? '').trim();
  const what = String(whatItDoes ?? '').trim();
  const why = String(whyKitchen ?? '').trim();
  if (t.length < TITLE_MIN) return `A name needs at least ${TITLE_MIN} characters.`;
  if (t.length > TITLE_MAX) return `A name is at most ${TITLE_MAX} characters. The long version goes in "what it does".`;
  if (what.length < WHAT_MIN) return `Say what it does, in at least ${WHAT_MIN} characters — a name alone is a name, and the kitchen has ${HAVE.size} of those.`;
  if (what.length > WHAT_MAX) return `That is ${what.length} characters; ${WHAT_MAX} is the most this box holds.`;
  if (why.length > WHY_MAX) return `That is ${why.length} characters; ${WHY_MAX} is the most this box holds.`;
  const existing = alreadyHaveIt(t);
  if (existing) {
    return `The kitchen already has "${existing.name}" — ${existing.description}. If it does not do what you want, suggest that change instead.`;
  }
  return null;
}

/**
 * The public shape of a suggestion.
 *
 * Fields are listed rather than spread so that adding something internal — an IP, an
 * admin note, a voter list — cannot start shipping to every browser by accident.
 */
export function publicSuggestion(s, viewer) {
  // Boolean(), not `viewer && ...`: an anonymous viewer is not the author, and `null`
  // arriving in a JSON body where a browser will write `if (s.mine)` is a bug that only
  // shows up in the one case nobody tested.
  const isAuthor = Boolean(viewer) && viewer === s.authorUsername;
  return {
    id: s.id,
    title: s.title,
    whatItDoes: s.whatItDoes,
    whyKitchen: s.whyKitchen || '',
    authorUsername: s.authorUsername,
    createdAt: s.createdAt,
    status: s.status,
    votes: Array.isArray(s.votes) ? s.votes.length : 0,
    voted: isAuthor ? false : Boolean(viewer && Array.isArray(s.votes) && s.votes.includes(viewer)),
    mine: isAuthor,
    // Why something was declined is public: a reason nobody can read is a reason that
    // will be asked for again next week.
    declinedReason: s.status === 'declined' ? (s.declinedReason || 'No reason recorded.') : null,
    builtAs: s.status === 'built' ? (s.builtAs || null) : null,
    // Notes are for whoever runs the kitchen, and only ever reach an admin.
    notes: undefined
  };
}

export function publicList(suggestions, viewer, { includeDeclined = true } = {}) {
  const mine = s => viewer && s.authorUsername === viewer;
  return suggestions
    .filter(s => includeDeclined || s.status !== 'declined' || mine(s))
    .map(s => publicSuggestion(s, viewer))
    // Votes first, newest first within a vote count. A board sorted only by age buries
    // the things people want; sorted only by votes it never moves.
    .sort((a, b) => b.votes - a.votes || String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function create(suggestions, { title, whatItDoes, whyKitchen }, author) {
  if (!author) return { ok: false, message: 'Sign in first. A suggestion carries the name of whoever made it, so it can be answered.' };
  const problem = validate({ title, whatItDoes, whyKitchen });
  if (problem) return { ok: false, message: problem };

  const key = normalizeTitle(title);
  const dupe = suggestions.find(s => normalizeTitle(s.title) === key);
  if (dupe) {
    // Not an error: the right answer to "somebody already said this" is a vote.
    return { ok: false, duplicateOf: publicSuggestion(dupe, author.username), message: `"${dupe.title}" is already on the board. Vote for it instead, and it moves up.` };
  }

  const s = {
    id: newId(),
    title: String(title).trim(),
    whatItDoes: String(whatItDoes).trim(),
    whyKitchen: String(whyKitchen ?? '').trim(),
    authorUsername: author.username,
    createdAt: new Date().toISOString(),
    status: 'new',
    votes: [],
    declinedReason: null,
    builtAs: null,
    notes: ''
  };
  suggestions.push(s);
  return { ok: true, suggestion: publicSuggestion(s, author.username) };
}

/**
 * One vote per account, and taking it back is the same call.
 *
 * The author cannot vote for their own suggestion. Not because it is cheating — one vote
 * is one vote — but because a board where every entry starts at 1 is a board where the
 * count means "how many people want this, plus one for each person who wrote one".
 */
export function toggleVote(suggestions, id, author) {
  if (!author) return { ok: false, message: 'Sign in to vote.' };
  const s = suggestions.find(x => x.id === id);
  if (!s) return { ok: false, message: 'That suggestion is not on the board any more.' };
  if (s.authorUsername === author.username) return { ok: false, message: 'You wrote this one, so it already has your vote.' };
  if (!Array.isArray(s.votes)) s.votes = [];
  const at = s.votes.indexOf(author.username);
  if (at >= 0) s.votes.splice(at, 1);
  else s.votes.push(author.username);
  return { ok: true, suggestion: publicSuggestion(s, author.username) };
}

/** Only whoever wrote it can take it back. */
export function withdraw(suggestions, id, author) {
  if (!author) return { ok: false, message: 'Sign in first.' };
  const at = suggestions.findIndex(x => x.id === id);
  if (at < 0) return { ok: false, message: 'That suggestion is not on the board.' };
  if (suggestions[at].authorUsername !== author.username) {
    return { ok: false, message: 'That is somebody else\'s suggestion.' };
  }
  const [gone] = suggestions.splice(at, 1);
  return { ok: true, withdrawn: gone.title };
}

export function mine(suggestions, author) {
  if (!author) return [];
  return publicList(suggestions.filter(s => s.authorUsername === author.username), author.username);
}

/**
 * What an admin may change, and the rules on changing it.
 *
 * `declined` needs a reason and `built` needs the name of the utility it became. Both
 * are enforced here rather than left to whoever is typing, because a board full of
 * unexplained refusals is indistinguishable from a board nobody reads.
 */
export function setStatus(suggestions, id, status, { reason, builtAs } = {}) {
  if (!STATUSES.includes(status)) return { ok: false, message: `"${status}" is not a status. They are ${STATUSES.join(', ')}.` };
  const s = suggestions.find(x => x.id === id);
  if (!s) return { ok: false, message: 'That suggestion is not on the board.' };
  if (status === 'declined') {
    const why = String(reason ?? '').trim();
    if (why.length < 10) return { ok: false, message: 'Declining needs a reason of at least 10 characters. It is shown to everybody, including whoever suggested it.' };
    s.declinedReason = why;
  }
  if (status === 'built') {
    const as = String(builtAs ?? '').trim();
    if (!as) return { ok: false, message: 'Say which utility it became.' };
    s.builtAs = as;
    s.declinedReason = null;
  }
  if (status !== 'declined') s.declinedReason = null;
  s.status = status;
  return { ok: true, suggestion: s };
}

/**
 * The board's own numbers, for a status line.
 *
 * Counts only, and no titles: an endpoint that describes the board should not become a
 * way to read it without going through the list endpoint.
 */
export function boardSummary(suggestions) {
  const by = status => suggestions.filter(s => s.status === status).length;
  return {
    total: suggestions.length,
    new: by('new'),
    looking: by('looking'),
    built: by('built'),
    declined: by('declined'),
    voters: new Set(suggestions.flatMap(s => s.votes || [])).size
  };
}
