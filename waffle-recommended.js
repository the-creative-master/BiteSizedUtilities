/**
 * The Recommended Models block, and the two notices beside it.
 *
 * Drawn in its own module rather than inline in the kitchen for the reason the countdown has its
 * own module: this is furniture with rules attached, and the rules are worth testing without
 * mounting 5,000 lines of chat window. Everything it says is read from `recommendedModels()` and
 * `kitchenModelWarnings()` in waffle-browser-ai.js — the table and the notices — so the wording of
 * a recommendation cannot drift away from the evidence recorded on the row underneath it.
 *
 * Two rules shape what appears here.
 *
 * **A recommendation states a job, not a verdict.** The kitchen already has a rule that no menu
 * entry may call a model reliable or recommended on weaker evidence than a run on real hardware,
 * and this list is where that rule is most likely to be quietly broken, because "recommended" is
 * the friendly form of "reliable". So each row carries what the model is *for*, and a badge that
 * says whether it has been seen answering on a device (`proven`) or was chosen from its
 * repository page (not proven, and saying so).
 *
 * **A row nobody can act on says why instead of offering a button.** Selecting a model the page
 * does not offer is refused by `getSelectedTextModel`, so a "Use this" on an off-menu row would
 * store a preference that the next load throws away — a pick that silently becomes a different
 * model, which is the substitution failure this kitchen has been built to refuse. Off-menu rows
 * are therefore labelled as what they are: the model a helper runs.
 */

import {
  recommendedModels,
  kitchenModelWarnings,
  offeredModelIds
} from './waffle-browser-ai.js';
import { recommendFormUrl } from './ai-model-report.js';

/** The heading above the list. One string so a test can pin the claim it makes. */
export const RECOMMENDED_HEAD =
  '⭐ Recommended models — what each one is for, and whether this kitchen has actually run it';

const MD = ' · ';

/** Escape for the browser, so a model name from a repository page is never markup. */
export function escapeRecoHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The rows as data, before any of it becomes HTML.
 *
 * `pickable` is a menu question and `proven` is an evidence question, and the two are deliberately
 * separate: K2 Horizon is offered and not proven, which is a real combination now that 1.4.9 put
 * it on the menu, and a row that conflated them would either hide a model people should be able to
 * choose or dress up an untested one as tested.
 */
export function recommendedModelRows({
  models = recommendedModels(),
  offered = offeredModelIds(),
  current = ''
} = {}) {
  const canOffer = new Set(offered);
  return models.map(m => ({
    id: m.id,
    label: m.label,
    for: m.for,
    proven: Boolean(m.proven),
    ggufOnly: Boolean(m.ggufOnly),
    pickable: canOffer.has(m.id),
    isCurrent: m.id === current,
    sizeMB: Number(m.ggufMB) > 0 ? Math.round(Number(m.ggufMB)) : 0,
    meta: [
      m.proven ? '✅ seen answering on a real device' : '⚠ not run here yet' + MD + 'chosen from its repository',
      Number(m.ggufMB) > 0 ? '~' + Math.round(Number(m.ggufMB)) + ' MB' : 'size unknown',
      m.ggufOnly ? 'GGUF only' : 'ONNX + GGUF'
    ].join(MD)
  }));
}

/** The list as markup, with the pick buttons wired to `data-reco-pick`. */
export function recommendedModelHtml(rows) {
  const body = rows.map(r => {
    const action = !r.pickable
      ? '<span class="waffle-reco-note">not in the picker' + MD + 'this is what a helper runs, not a chat choice</span>'
      : '<button type="button" class="gbtn gbtn-mini" data-reco-pick="' + escapeRecoHtml(r.id) + '"'
        + (r.isCurrent ? ' disabled' : '') + '>' + (r.isCurrent ? 'Selected' : 'Use this') + '</button>';
    return '<div class="waffle-reco-row' + (r.isCurrent ? ' is-current' : '') + '"'
      + (r.isCurrent ? ' aria-current="true"' : '') + '>'
      + '<span class="waffle-reco-name">' + escapeRecoHtml(r.label) + '</span>'
      + '<span class="waffle-reco-why">' + escapeRecoHtml(r.for) + '</span>'
      + '<span class="waffle-reco-meta">' + escapeRecoHtml(r.meta) + '</span>'
      + action + '</div>';
  }).join('');
  const url = recommendFormUrl();
  return '<p class="waffle-reco-head">' + escapeRecoHtml(RECOMMENDED_HEAD) + '</p>' + body
    + '<p class="waffle-reco-foot">'
    + 'Not the model you were looking for? '
    // The href is built by the module that owns the issue host, and escaped like everything else
    // here, because a URL is text too and this block is drawn from tables other people fill in.
    + '<a href="' + escapeRecoHtml(url) + '" target="_blank" rel="noopener noreferrer">'
    + 'Tell us which one to add, and what it is good at</a>'
    + '. It asks for the repository, the file, and whether anybody has run it '
    + MD + ' and a model can be used in the kitchen today without being on this list.'
    + '</p>';
}

/** The notices as markup. BYOK in use removes the open-source line and keeps the research one. */
export function modelWarningsHtml({ byok = false } = {}) {
  return kitchenModelWarnings({ byok })
    .map(w => '<p class="waffle-model-warning">⚠ ' + escapeRecoHtml(w) + '</p>')
    .join('');
}

/**
 * Fill both hosts, and wire the pick buttons.
 *
 * `onPick` is handed the id: which model becomes the current one, and what the kitchen redraws
 * afterwards, belongs to the window that owns the preference. This module only decides what is
 * true to say about a model, and whether a given row may be pressed.
 */
export function mountRecommendedModels({ recoHost, warnHost, byok = false, current = '', onPick = null, rows = null }) {
  const list = rows || recommendedModelRows({ current });
  if (recoHost) {
    recoHost.innerHTML = recommendedModelHtml(list);
    if (typeof onPick === 'function') {
      recoHost.querySelectorAll('[data-reco-pick]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset?.recoPick;
          if (id) onPick(id);
        });
      });
    }
  }
  if (warnHost) warnHost.innerHTML = modelWarningsHtml({ byok });
  return list;
}
