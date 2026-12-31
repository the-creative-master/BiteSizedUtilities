/**
 * The Windows app button: a link, two warnings, and a click between each of them.
 *
 * Its own module rather than more markup in `app.js`, and the reason is testability
 * rather than tidiness. The interesting property of this dialog is a sequence — the
 * first warning is on screen when it opens, each click adds one, and the download is
 * not reachable until both have been shown — and a sequence cannot be asserted
 * against source text. A text pin can prove the words are in the file. It cannot tell
 * you that the second click reveals the second warning, that the download is still
 * hidden at that point, or that closing the dialog and reopening it starts again at
 * warning one instead of handing over the button. Those are the only failures this
 * feature can have, so they are the ones a test drives.
 *
 * The download is deliberately behind the warnings rather than beside them. Beside
 * them it gets clicked first: the warnings are two facts that change what the file
 * is — no WebGPU, no signature — and a person who has the file
 * already does not read them. Nothing here is forced; every step is one click, and
 * the click that reveals the download is the same click that says both were read.
 *
 * The source of the wrapper is in this repository at `desktop/` — 596 lines of Python
 * that open a Qt WebEngine window on a copy of the hosted app synced to disk — and a
 * Windows runner builds it in both shapes and publishes both as release assets: a
 * single exe, which runs as it is, and the app folder zipped (onedir), for anyone who
 * would rather unzip a folder than run one packed file. The bytes are not committed,
 * and nobody who works here has run the result, so what ships in this dialog is a link,
 * the warnings that come with it, and the difference between what the source says and
 * what anybody has seen. The links name their release by tag rather than using
 * `releases/latest/download/<name>`, GitHub's stable address for "the newest release's
 * asset with this filename": while the newest full release is still the 0.5.0 exe, the
 * latest zip address would 404 and the latest exe address would hand out that older
 * build, and the prereleases this button serves are never Latest. When a full release
 * carrying both shapes is promoted, the links become the latest addresses and nothing
 * else changes; the release list sits beside them either way, because the first link
 * is a promise somebody else keeps, and the list says so out loud when it is not kept
 * yet.
 */

// Both shapes, named by tag for the reason the header comment gives: while
// releases/latest still resolves to the 0.5.0 exe, the latest zip address would
// 404 and the latest exe address would hand out that older build, and the
// prerelease this button serves is never Latest. At promotion these become the
// releases/latest/download/ addresses and nothing else changes.
export const WINDOWS_APP_URL = 'https://github.com/the-creative-master/BiteSizedUtilities/releases/download/desktop-v1.0.0-rc1/BiteSizedUtilities.exe';
export const WINDOWS_APP_ZIP_URL = 'https://github.com/the-creative-master/BiteSizedUtilities/releases/download/desktop-v1.0.0-rc1/BiteSizedUtilities-win64.zip';
export const WINDOWS_RELEASES_URL = 'https://github.com/the-creative-master/BiteSizedUtilities/releases';

/**
 * The two warnings, in the order they are revealed.
 *
 * `head` is the claim and `body` is what it costs. Each one is a fact reported by the
 * person who built the wrapper rather than a measurement taken here — no Windows
 * machine and no copy of the file exists in this repository — which is why the note
 * under them says whose account it is.
 */
export const WINDOWS_APP_WARNINGS = [
  {
    head: 'WebGPU is not supported in it.',
    body: 'The on-device AI falls back to the CPU, which is slower and gets warmer. The wrapper does ask QtWebEngine\u2019s Chromium for WebGPU at startup — it sets --enable-unsafe-webgpu before Qt is imported — and the driver still has to answer; the report from the person who runs it is that it does not. A key of your own still reaches the network, and the utilities that never ask an AI for anything do not care.'
  },
  {
    head: 'It is not signed.',
    body: 'No certificate authority has vouched for it, so Windows and your browser will both say so. Either download runs the same app. The exe runs as it is; for the zip, unzip it anywhere and run BiteSizedUtilities.exe inside the folder \u2014 keep the folder together, because that exe needs the files beside it. To run it anyway: if the download is held, choose <em>Keep</em>; then in SmartScreen, when it says Windows protected your PC, choose <em>More info</em> and then <em>Run anyway</em>; and if the file still will not start, right-click it, open <em>Properties</em>, tick <em>Unblock</em> and press OK. None of those steps make the file safe — they say you are the one vouching for it.'
  }
];

export const WINDOWS_APP_INTRO = 'The whole kitchen as one Windows file, or as a folder if you would rather: a Qt WebEngine window serves the hosted app from a copy synced to disk. The source is in this repository at desktop/, a Windows runner builds both shapes \u2014 a single exe and the folder, zipped \u2014 and publishes them as release assets, and nobody who works here has run the result.';

export const WINDOWS_APP_ATTRIBUTION = 'The wrapper updates itself, and the source is here to read: at startup it asks GitHub for the newest release, offers the download before taking it, checks the sha256 GitHub reports for that asset, and, once it has exited, swaps the whole app folder for the new one, so it needs that folder to be writable. What nobody here can check is whether it works, because no Windows machine and no built exe exists in this repository. The kitchen in a browser updates itself another way, through the service worker that ships with it.';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * The dialog, as markup. Injected into the kitchen shell by `app.js`, beside the other
 * overlays and wearing their classes so it opens and closes looking like the rest of
 * them. The warnings are all in the DOM from the start and hidden by `hidden`, rather
 * than being built on the click: a dialog that assembles itself while opening is a
 * dialog that can be caught half-built, and there is no reason for the risk here.
 */
export function windowsAppOverlay() {
  const warnings = WINDOWS_APP_WARNINGS.map((w, i) => `
            <p class="windows-app-warn-line" id="windows-app-warn-${i + 1}"${i === 0 ? '' : ' hidden'}><strong>\u26A0 ${esc(w.head)}</strong> ${w.body}</p>`).join('');
  return `
    <!-- 1.4.6.5. In the nav of both kitchens rather than down in Settings, because a
         download that takes two warnings to reach is no good if nobody finds it, and
         a settings row is where things go to be forgotten. Not behind BACKUP_BUILD: the
         file is for whoever wants it, and the door is not a filter on who that is.
         Nothing here probes the link first — a browser cannot ask GitHub whether an
         asset exists without being refused by CORS — so a dialog that hid itself on a
         failed check would hide on the check, not on the answer. -->
    <div class="settings-overlay" id="windows-app-overlay" hidden>
      <div class="settings-card warning-popup-card" role="dialog" aria-modal="true" aria-labelledby="windows-app-title" data-no-i18n>
        <div class="settings-head">
          <strong id="windows-app-title">\u{1F5A5}\uFE0F The kitchen as a Windows app</strong>
          <button type="button" class="window-close-x" id="windows-app-close" aria-label="Close the Windows app dialog">\u2715</button>
        </div>
        <div class="waffle-disclaimer-box">
          <p class="windows-app-intro">${esc(WINDOWS_APP_INTRO)}</p>
          <p class="windows-app-step" id="windows-app-step" role="status">Warning 1 of ${WINDOWS_APP_WARNINGS.length}</p>
          <div class="windows-app-warn" id="windows-app-warnings">${warnings}
          </div>
          <p class="windows-app-note">${esc(WINDOWS_APP_ATTRIBUTION)}</p>
        </div>
        <div class="warning-popup-actions">
          <button type="button" class="gbtn gbtn-primary" id="windows-app-next">I read this \u2014 warning 2 of ${WINDOWS_APP_WARNINGS.length}</button>
          <a class="gbtn gbtn-primary" id="windows-app-download" href="${WINDOWS_APP_URL}" rel="noopener" hidden>\u2B07\uFE0F Download the Windows app (.exe)</a>
          <a class="gbtn" id="windows-app-download-zip" href="${WINDOWS_APP_ZIP_URL}" rel="noopener" hidden>Or get the .zip folder build</a>
          <a class="gbtn" id="windows-app-releases" href="${WINDOWS_RELEASES_URL}" rel="noopener" hidden>Every release</a>
          <button type="button" class="gbtn" id="windows-app-done" hidden>Got it</button>
        </div>
      </div>
    </div>`;
}

/**
 * Wire the dialog and hand back the thing that drives it.
 *
 * `open()` always starts at warning one. That is the property the whole gate rests on:
 * a dialog that remembered where you got to would show the download to anyone who had
 * been through it once, and once is exactly how many times anybody reads a warning.
 *
 * `sound` is injected rather than imported, because the click sounds live in `sfx.js`
 * and a module that reaches for them on its own cannot be driven in a test without
 * dragging an audio context in with it.
 */
export function mountWindowsApp(overlay, { sound = null } = {}) {
  if (!overlay) return null;
  const $ = sel => overlay.querySelector(sel);
  const total = WINDOWS_APP_WARNINGS.length;
  const lines = WINDOWS_APP_WARNINGS.map((_, i) => $(`#windows-app-warn-${i + 1}`));
  const step = $('#windows-app-step');
  const next = $('#windows-app-next');
  const done = $('#windows-app-done');
  const download = $('#windows-app-download');
  const downloadZip = $('#windows-app-download-zip');
  const releases = $('#windows-app-releases');
  let shown = 1;

  const paint = () => {
    lines.forEach((line, i) => { if (line) line.hidden = i >= shown; });
    const revealed = shown >= total;
    if (step) {
      step.textContent = revealed
        ? 'All warnings read. The download is yours to make or not make.'
        : `Warning ${shown} of ${total}`;
    }
    if (next) {
      next.hidden = revealed;
      next.textContent = `I read this \u2014 warning ${shown + 1} of ${total}`;
    }
    if (done) done.hidden = !revealed;
    // The links only exist once every warning has been on screen. `hidden` rather than
    // `disabled`, because a disabled anchor is still an anchor: it keeps its href, it
    // keeps its place in the tab order in some browsers, and it can be un-disabled by
    // anybody with a console. A hidden one is not there to click.
    if (download) download.hidden = !revealed;
    if (downloadZip) downloadZip.hidden = !revealed;
    if (releases) releases.hidden = !revealed;
  };

  const open = () => {
    shown = 1;
    paint();
    overlay.hidden = false;
    next?.focus?.();
  };
  const close = () => {
    overlay.hidden = true;
    shown = 1;
    paint();
  };

  next?.addEventListener('click', () => {
    sound?.(600);
    shown = Math.min(shown + 1, total);
    paint();
    if (shown >= total) download?.focus?.();
  });
  done?.addEventListener('click', () => { sound?.(460); close(); });
  $('#windows-app-close')?.addEventListener('click', () => { sound?.(460); close(); });
  overlay.addEventListener('click', e => { if (e.target === overlay) { sound?.(460); close(); } });

  paint();
  return { open, close, state: () => ({ shown, revealed: shown >= total, downloadHidden: !!download?.hidden }) };
}
