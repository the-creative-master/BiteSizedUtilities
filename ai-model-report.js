/**
 * One button, on a model that did not work: "Report this model".
 *
 * A model this kitchen has never seen fail is a model nobody has reported failing.
 * The shop searches a host this repository does not control, so the honest position
 * is that some of what it returns will not load here, and the useful response to
 * that is not a longer warning but a shorter path to telling somebody. This module
 * is that path: it turns what the screen already knows into one GitHub issue URL,
 * prefilled through the issue forms in `.github/ISSUE_TEMPLATE/`, so the person who
 * hit the failure does not have to describe a browser they may not know the name of.
 *
 * What goes into the URL, and what never does:
 *
 *  - The repository id of the model, the kind of model, the words the failure was
 *    reported in, the device pill this browser drew, the browser's own name and
 *    version, and which kitchen and release this is. Every one of those is already
 *    on the screen the button is on.
 *  - Never a message from the chat, never a key, never anything typed into a field.
 *    A report about a model is about the model, and a URL is not a place to put
 *    somebody's conversation — it goes through a browser history, a proxy and a
 *    public issue tracker.
 *
 * No DOM, no fetch and no storage: this builds a string. Opening it is the caller's
 * business, because a caller in a chat window opens a tab and a caller in a test
 * reads the URL.
 */

/** Where the issues go. One repository, and the one this code is in. */
export const ISSUE_REPO = 'the-creative-master/BiteSizedUtilities';

/**
 * The issue form per kind of model.
 *
 * Two forms rather than one because the questions differ: a text model that fails
 * has a quant, a context length and a runtime chain behind it, and an image model
 * that fails has a WebGPU adapter, a weight stream and a canvas. One form asking
 * both sets of questions gets half of each answered.
 */
export const ISSUE_TEMPLATES = {
  text: 'ai-text-model-not-working.yml',
  image: 'ai-image-model-not-working.yml'
};

/** Labels the report arrives with, so a maintainer can list them without reading. */
export const ISSUE_LABELS = {
  text: 'ai-model,text-model',
  image: 'ai-model,image-model'
};
/**
 * The form for proposing a model for the Recommended Models list.
 *
 * Not in `ISSUE_TEMPLATES`, because that map answers "which failure form does this kind use" and is
 * read by the report button, which prefills it with a device log. This one is blank on purpose: what
 * somebody is proposing has never run here, so there is nothing to prefill and inventing a plausible
 * `model_repo` out of the current selection would be a lie typed on their behalf.
 *
 * It is named here rather than spelled out in the panel, because this module is the only place the
 * issue host, the repository and the form filenames live, and a link built somewhere else is a link
 * that outlives the rename of any of the three.
 */
export const RECOMMEND_TEMPLATE = 'recommend-a-model.yml';

/** Both labels exist on the repository; a form naming one that does not loses it silently. */
export const RECOMMEND_LABELS = 'ai-model,recommended-model';

/** The blank proposal form, with its labels already on it. */
export function recommendFormUrl() {
  const params = new URLSearchParams();
  params.set('template', RECOMMEND_TEMPLATE);
  params.set('labels', RECOMMEND_LABELS);
  return `https://github.com/${ISSUE_REPO}/issues/new?${params.toString()}`;
}

/**
 * How much of a failure this will carry.
 *
 * A URL is not a document. Browsers and the host both stop caring somewhere past a
 * few thousand characters, and a prefilled issue that is truncated by the host
 * loses its end silently — so the cut happens here, where it can say it happened.
 */
export const REPORT_MAX_CHARS = 1200;

/** The kinds of model a report can be about. Anything else is a text model. */
export function reportKind(name) {
  return ISSUE_TEMPLATES[name] ? name : 'text';
}

/**
 * Trim one field to what a URL can carry, and say so in the text rather than
 * cutting a sentence in half and leaving it looking complete.
 *
 * The bound is soft, and that is deliberate for a body field: the sentence appended
 * here is worth more than the few characters it overshoots by, and a body has
 * thousands of them to spare. A title does not — see `clipTitle`.
 */
export function clipReportField(value, max = REPORT_MAX_CHARS) {
  const text = String(value ?? '').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, '')} … [cut here: the report is longer than a URL can carry]`;
}

/**
 * Clip a title to a bound it cannot pass.
 *
 * `clipReportField` cuts at a word boundary and then says so in words, which is right
 * for a body field and wrong for a title. The saying-so is fifty-four characters, so a
 * field clipped "to 140" comes back at 194 whenever the text has no space inside the
 * bound to retreat to — and the host then truncates it at a place nobody chose, which
 * is the one outcome a prefilled title exists to avoid.
 *
 * So a title is cut hard: at a word boundary where one sits far enough into the bound
 * to be worth retreating to, and mid-word where it does not. A repository id has no
 * spaces in it at all, and `bartowski/Llama-3.2-1B-Instru…` still says which model the
 * issue is about, where the word-boundary retreat left only the words around it.
 */
export function clipTitle(value, max = 140) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const atWord = cut.lastIndexOf(' ');
  const keep = atWord > max * 0.6 ? cut.slice(0, atWord) : cut;
  return `${keep.replace(/[\s…]+$/, '')}…`;
}

/**
 * The issue URL for one failed model.
 *
 * `repo` is the only field that really matters — without it the issue is a story
 * about a model nobody can find — so a report with no repository still builds, and
 * the form asks for the id in its own first field rather than the button refusing
 * to open. A button that does nothing when the kitchen does not know which model
 * failed is a button that is never pressed, and an issue that says "I do not know
 * which model this was" is still worth more than no issue.
 */
export function issueUrlFor({
  kind = 'text',
  repo = '',
  whatHappened = '',
  errorText = '',
  device = '',
  browser = '',
  appVersion = '',
  kitchen = ''
} = {}) {
  const k = reportKind(kind);
  const params = new URLSearchParams();
  params.set('template', ISSUE_TEMPLATES[k]);
  const title = repo
    ? `${k === 'image' ? 'Image' : 'Text'} model does not work here: ${repo}`
    : `${k === 'image' ? 'Image' : 'Text'} model does not work here, and I do not know which one it was`;
  params.set('title', clipTitle(title, 140));
  params.set('labels', ISSUE_LABELS[k]);
  if (repo) params.set('model_repo', clipReportField(repo, 200));
  if (whatHappened) params.set('what_happened', clipReportField(whatHappened));
  if (errorText) params.set('error_text', clipReportField(errorText, 600));
  if (device) params.set('device', clipReportField(device, 300));
  if (browser) params.set('browser', clipReportField(browser, 200));
  if (appVersion || kitchen) {
    params.set('kitchen', clipReportField([kitchen, appVersion].filter(Boolean).join(' · '), 200));
  }
  return `https://github.com/${ISSUE_REPO}/issues/new?${params.toString()}`;
}

/**
 * Whether one URL is a report this module would have built.
 *
 * Used by the tests that drive the button, so a change to the host, the repository
 * or the template names fails somewhere that says which of the three moved.
 */
export function isReportUrl(url) {
  const text = String(url ?? '');
  if (!text.startsWith(`https://github.com/${ISSUE_REPO}/issues/new?`)) return false;
  try {
    const template = new URL(text).searchParams.get('template');
    return Object.values(ISSUE_TEMPLATES).includes(template);
  } catch {
    return false;
  }
}
