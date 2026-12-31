import './style.css';
import { resolveCupboards, resolveTools, cupboardToolCount } from './cupboards.js';
import { waffleMascotSVG, cupboardIconSVG, toolPropSVG, uiIconSVG } from './icons-25d.js';
import { isMuted, toggleMute, playPop, playBoing, playCupboardOpen, playSquish, playSparkle } from './sfx.js';
import { getMemoryEnabled, setMemoryEnabled, countMemories, forgetAllMemories } from './waffle-memory.js';
import { mountUtility } from './utilities.js';
import { pickSirWafflePrompt, isSirWafflePersonalizationOn, setSirWafflePersonalization, applyTimeOfDay } from './waffle-prompts.js';
import { CUSTOM_THEME_KEY, CUSTOM_THEME_ID, CUSTOM_THEME_FIELDS, sanitizeCustomTheme, customThemeLabel, applyCustomTheme } from './kitchen-theme.js';
import { mountGames } from './games.js';
import {
  openWaffleAI, warmupWaffleAI, isWaffleAiLocked,
  byokSnapshot, byokSaveEntry, byokRemoveEntry, byokSelectModel, byokSelectLast, byokFetchModels, byokIdFor
} from './waffle-ai.js';
import { isBackupBuild } from './build-mode.js';
import { applyPotatoMode, getPotatoMode, isPotatoMode, setPotatoMode } from './potato-mode.js';
import { mountWaffleCountdown } from './waffle-countdown.js';
import { mountGiftTree } from './event-gifts.js';
import { attachToolProgress } from './tool-progress.js';
import {
  traceToolMount, formatTelemetryLog, telemetryCount, clearTelemetry, subscribeTelemetry,
  setConsoleLogShipped, consoleLogShipped
} from './waffle-telemetry.js';
import { appVersionLabel } from './app-version.js';
import { WEBGLLM_COMBINED_RUNTIME_NOTE, webgllmShipped, webgllmSwitchNote } from './waffle-webgllm.js';
import {
  STANDALONE_CLASS, readStandaloneTarget, buildStandaloneFile,
  saveStandaloneFile, describeStandaloneBuild
} from './standalone.js';
import { windowsAppOverlay, mountWindowsApp } from './windows-app.js';
import { feedbackOverlay, mountFeedbackWindow } from './feedback-window.js';
import { APP_LANGUAGES, getAppLanguage, setAppLanguage, initAppI18n } from './i18n.js';
import { gameSlider, copyToClipboard } from './ui-kit.js';
import { gameColorPicker } from './ui-kit.js';
import {
  TEXT_MODELS,
  offeredTextModels,
  menuTextModels,
  getCustomTextModel,
  setCustomTextModel,
  clearCustomTextModel,
  EXECUTION_MODES,
  QUANT_PRESETS,
  getSelectedTextModel,
  setSelectedTextModel,
  getSelectedImageModel,
  getSelectedExecutionMode,
  setSelectedExecutionMode,
  getSelectedQuantPreset,
  setSelectedQuantPreset,
  getSmartPromptEnabled,
  setSmartPromptEnabled,
  getAiTemperature,
  setAiTemperature,
  isTempUnlocked,
  setTempUnlocked,
  isPowerUnlocked,
  getAiSampling,
  setAiSamplingField,
  resetAiSampling,
  samplingTouchedCount,
  SAMPLING_CONTROLS,
  BROWSER_RUNTIME_STEPS,
  RUNTIME_STEP_LABELS,
  getWebgllmEnabled,
  setWebgllmEnabled,
  getFallbackOrder,
  setFallbackOrder,
  clearFallbackOrder,
  isFallbackOrderCustom,
  runtimeStepAvailable,
  rankBrowserAttempts,
  detectDeviceDiagnostics,
  precacheTextModel,
  precacheFromThisOrigin,
  autoPrecacheServedModels,
  isAutoPrecacheRunning,
  stopAutoPrecache,
  probeServedModels,
  listPrecachedModels,
  removePrecachedModel,
  clearPrecachedModels,
  estimateModelStorage,
  requestPersistentStorage,
  AI_DISCLAIMER_TEXT,
  AI_WARNING_SHORT
} from './waffle-browser-ai.js';
import {
  resolveImageModel,
  detectImageCapabilities,
  imageCacheInfo,
  clearImageModelCache,
  screenLockState,
  IMAGE_GEN_NO_WEBGPU
} from './waffle-image-gen.js';
import { byokBaseUrlEditable } from './waffle-byok.js';

const $ = s => document.querySelector(s);
const storage = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

const rawFavs = storage.get('bite-favorites', []);
const rawRecent = storage.get('bite-recent', []);
let favorites = new Set(Array.isArray(rawFavs) ? rawFavs : []);
let recent = Array.isArray(rawRecent) ? rawRecent : [];
let active = 'all';
let view = 0;
let toolCleanup = null;
let activeToolId = null;
// The progress layer hanging on whichever utility is open, or nothing. It is kept
// beside the cleanup it is paired with, because the two answer the same question — what
// has to happen to the tool that is going away — and a place that remembers one of them
// and forgets the other is how somebody's work gets lost.
let toolProgress = null;

/**
 * Lets go of the utility on screen: keeps what was typed into it, then runs its own
 * teardown.
 *
 * In that order, and before anything replaces `#main`. The fields only exist while the
 * tool's DOM does, so a save that runs after the re-render saves an empty panel and
 * reads like a bug in the tool rather than in the layer. The five places that used to
 * call the cleanup call this instead, which is the point of giving it a name: a sixth
 * that remembered only half of the pair would quietly lose an essay, and nothing about
 * the way that fails would point here.
 */
function closeActiveTool() {
  try { toolProgress?.detach(); } catch { /* a tool that will not save still has to close */ }
  toolProgress = null;
  toolCleanup?.();
  toolCleanup = null;
}

/* Closing the tab is the one way out of a utility that does not go through the kitchen,
   so it gets the same treatment. `pagehide` rather than `beforeunload`, because a page
   going into the back/forward cache on a phone never fires the second one, and that is
   exactly the case where the work was not finished. */
window.addEventListener('pagehide', () => {
  try { toolProgress?.flush(); } catch {}
});
let searchQuery = '';
let wallQuipAbort = null;
let bounceStreak = 0;
let bounceTimer = null;

const KITCHEN_THEMES = [
  { id: 'butter', label: '🧇 Butter Waffle' },
  { id: 'matcha', label: '🍵 Matcha Pantry' },
  { id: 'berry', label: '🍓 Berry Bakery' },
  { id: 'midnight', label: '🌙 Midnight Snack' },
  { id: 'blueberry', label: '🫐 Blueberry Jam' },
  { id: 'citrus', label: '🍊 Citrus Marmalade' },
  { id: 'lavender', label: '🪻 Lavender Honey' },
  { id: 'mintchoco', label: '🍫 Mint Choco Chip' },
  { id: 'honeycomb', label: '🍯 Honeycomb' },
  { id: 'grape', label: '🍇 Grape Soda' },
  { id: 'pistachio', label: '🥜 Pistachio Cream' },
  { id: 'toasted', label: '🍞 Toasted Bread' },
  { id: 'espresso', label: '☕ Espresso Bar' },
  { id: 'sesame', label: '🌑 Black Sesame' }
];
let kitchenTheme = storage.get('bite-kitchen-theme', 'butter');
// A visitor's own theme (1.4.10) joins the list only while one is saved:
// the grid gains a "My Theme" button, and the worn colours are applied
// inline over the stylesheet's defaults. Switching to any built theme
// takes the inline colours off again (see the picker wiring below).
let savedCustomTheme = sanitizeCustomTheme(storage.get(CUSTOM_THEME_KEY, null));
if (savedCustomTheme) KITCHEN_THEMES.push({ id: CUSTOM_THEME_ID, label: customThemeLabel(savedCustomTheme) });
if (kitchenTheme === CUSTOM_THEME_ID && !savedCustomTheme) kitchenTheme = 'butter';
if (!KITCHEN_THEMES.some(t => t.id === kitchenTheme)) kitchenTheme = 'butter';
document.documentElement.dataset.kitchenTheme = kitchenTheme;
if (kitchenTheme === CUSTOM_THEME_ID) applyCustomTheme(document, savedCustomTheme);
// 1.4.1 dresses the whole kitchen for the season. The stylesheet keys the falling
// snow and the festive accents off this one attribute, so nothing here fights the
// fourteen kitchen themes — it layers on top of whichever one is active.
document.documentElement.dataset.season = 'christmas';
// Potato mode is read here, before the first paint, for the same reason the two
// attributes above are set here rather than in a handler: a page that renders its
// snow and then takes it away has already paid for the snow, and paying is the
// whole thing this switch exists to stop.
applyPotatoMode(document);

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CUPBOARD_THEME = {
  math:    { color: '#e68b76', trim: '#b45a47', doodles: ['×', '÷'], tagline: 'ONE CUPBOARD. FIFTEEN TOOLS.' },
  code:    { color: '#7eb7b5', trim: '#4e8785', doodles: ['<', '/>'], tagline: 'BUILD IT. RUN IT. SEE IT.' },
  text:    { color: '#a595c4', trim: '#756495', doodles: ['Aa', '✎'], tagline: 'A PLACE FOR EVERY WORD.' },
  art:     { color: '#e895bf', trim: '#b8638e', doodles: ['✿', '◈'], tagline: 'MAKE A COLORFUL MESS.' },
  science: { color: '#94c496', trim: '#609362', doodles: ['⚛', '⚖'], tagline: 'FEED YOUR CURIOSITY.' },
  english: { color: '#f3be72', trim: '#b87d32', doodles: ['Aa', '文'], tagline: 'ENGLISH & LANGUAGES.' },
  music:   { color: '#f3b07c', trim: '#ba6e3a', doodles: ['♪', '♫'], tagline: 'COMPOSE. PLAY. GROOVE.' },
  video:   { color: '#84b4eb', trim: '#4b78b3', doodles: ['🎬', '✦'], tagline: 'EDIT. GRADE. RENDER.' },
  fidgets: { color: '#e79a6e', trim: '#b5643c', doodles: ['◉', '✧'], tagline: 'FIFTEEN THINGS FOR YOUR HANDS.' },
  everyday: { color: '#e5b877', trim: '#b5803a', doodles: ['⌂', '✎'], tagline: 'FOR THE SMALL JOBS.' },
  games:   { color: '#d7b5eb', trim: '#9875b4', doodles: ['★', '♧'], tagline: '75 GAMES + ROPER FANCADE' }
};

// Backup-only surface (see `backupToolAdditions` and `backupCupboards` in
// catalog.js). Both are empty as of 1.3.5 — the fifteen fidgets that used them
// graduated into `cupboards` — so the public kitchen and the snapshot kitchen now
// resolve to the identical nine-cupboard, 136-tool array, by identity and not
// just by count. The flag stays read here rather than passed down, because the
// moment something is staged again both paths have to keep answering separately.
const BACKUP_BUILD = isBackupBuild();

// Every door the kitchen can open, including the ones only this build has. Read
// this rather than `cupboards` for anything that has to work in both builds: a
// lookup against the shipped list answers `undefined` for a backup cupboard, and
// `undefined` then renders as a cupboard with no name, no trim colour and no star.
const ALL_CUPBOARDS = [
  ...resolveCupboards(BACKUP_BUILD),
  { id: 'games', name: 'Games & Fun', short: '74 offline arcade & Fancade hits, eight of them drawn in-house', icon: '♧', color: '#d7b5eb', trim: '#9875b4', star: 'games', tools: [] }
];

// The console log is a test-kitchen instrument as of 1.3.1. It is switched off
// here rather than at each of the hundred-odd call sites, because a gate spread
// across the instrumentation is a gate that gets missed somewhere — and the
// module's own default is `on`, so the only thing standing between a public
// kitchen and a per-mount allocation is this line running first.
setConsoleLogShipped(BACKUP_BUILD);
const TOOLS = resolveTools(BACKUP_BUILD);


/**
 * A downloaded file carries this meta, and the kitchen boots differently when it
 * is there: one utility, no navigation, no service worker, no model pre-cache and
 * no AI warm-up. A file sitting on somebody's disk has no origin to register a
 * worker against, and fetching a model nobody asked for is a cost with no benefit
 * attached to it. The id is checked against the catalogue rather than trusted, so
 * an edited file falls back to being a kitchen instead of booting into a blank
 * screen whose navigation this mode deliberately removes.
 */
const STANDALONE_TOOL = readStandaloneTarget(document, TOOLS.map(item => item.id));
if (STANDALONE_TOOL) document.documentElement.classList.add(STANDALONE_CLASS);

const app = $('#app');
const aiLocked = isWaffleAiLocked();

// Whether Sir Waffle is drawn cold this load, decided once so that the drawing in
// his corner and what he says when the wall does not answer agree with each other.
const SIR_WAFFLE_COLD = Math.random() < 0.01;

app.innerHTML = `
  <div class="waffle-world" id="waffle-bg">
    <div class="waffle-grid-layer" id="waffle-grid"></div>
    <div class="snowfall" id="snowfall" aria-hidden="true"></div>
    <div class="waffle-pops" id="waffle-pops" aria-hidden="true"></div>
  </div>
  <div class="game-viewport">
    ${isBackupBuild() ? `
    <div class="backup-banner" id="backup-banner" data-no-i18n>
      <span class="gbadge backup-banner-badge">🧇 BACKUP KITCHEN</span>
      <span class="backup-banner-copy">This build is where new behaviour gets tried first, so everything here is unfinished on purpose.</span>
      <a class="gbtn gbtn-chip backup-banner-exit" href="./index.html">Back to the kitchen</a>
    </div>` : ''}
    <header class="game-hud">
      <div class="hud-left">
        <button type="button" class="gbtn gnav-btn selected" data-nav="all" id="home-pill">
          <span class="gnav-icon">${uiIconSVG('home')}</span>
          <span class="gnav-label">Home kitchen</span>
        </button>
      </div>
      <nav class="game-nav" aria-label="Kitchen navigation">
        <button type="button" class="gbtn gnav-btn" data-nav="favorites">
          <span class="gnav-icon">${uiIconSVG('heart')}</span>
          <span class="gnav-label">Saved</span>
          <span class="gnav-count" id="fav-count">${favorites.size}</span>
        </button>
        <button type="button" class="gbtn gnav-btn" data-nav="recent">
          <span class="gnav-icon">${uiIconSVG('clock')}</span>
          <span class="gnav-label">Recent</span>
        </button>
        <button type="button" class="gbtn gnav-btn sound-btn" id="sound-toggle" aria-label="Toggle sound effects" aria-pressed="${!isMuted()}">
          <span class="gnav-icon" id="sound-icon">${uiIconSVG(isMuted() ? 'soundOff' : 'soundOn')}</span>
        </button>
        <button type="button" class="gbtn gnav-btn changelog-nav-btn" id="changelog-toggle" aria-label="Open the changelog" title="What's New">
          <span class="gnav-icon">${uiIconSVG('scroll')}</span>
          <span class="gnav-label">What&rsquo;s New</span>
        </button>
        <!-- Between What's New and Settings rather than inside either. These are the
             three doors out of the kitchen — a game you want, a utility you want,
             something broken — and for one release they were a row in Settings, which
             is where this repository already decided things go to be forgotten. A
             person who has just hit a bug is not opening a modal of toggles to find
             the way out of it. -->
        <button type="button" class="gbtn gnav-btn feedback-nav-btn" id="feedback-toggle" aria-label="Tell somebody about this" title="Tell somebody about this">
          <span class="gnav-icon">${uiIconSVG('mail')}</span>
          <span class="gnav-label">Tell Somebody</span>
        </button>
        <button type="button" class="gbtn gnav-btn settings-nav-btn" id="settings-toggle" aria-label="Open Settings" title="Settings">
          <span class="gnav-icon">${uiIconSVG('gear')}</span>
          <span class="gnav-label">Settings</span>
        </button>
        <button type="button" class="gbtn gnav-btn windows-nav-btn" id="windows-app-toggle" aria-label="Open the Windows app download" title="Windows app">
          <span class="gnav-icon">${uiIconSVG('monitor')}</span>
          <span class="gnav-label">Windows app</span>
        </button>
      </nav>
    </header>

    <main id="main" class="kitchen-stage"></main>

    <div class="settings-overlay" id="settings-overlay" hidden>
      <div class="settings-card" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div class="window-grab-pill" aria-hidden="true"></div>
        <div class="settings-head">
          <div class="settings-title-group">
            <span class="gnav-icon">${uiIconSVG('gear')}</span>
            <h2 id="settings-title">Settings</h2>
          </div>
          <button type="button" class="window-close-x" id="settings-close" aria-label="Close settings">✕</button>
        </div>
      <section class="settings-section" aria-label="Kitchen">
        <h3 class="settings-section-head"><span class="settings-section-chip" aria-hidden="true">🔊</span>Kitchen</h3>
        <div class="gfield">
          <span class="gfield-label">Sound Effects</span>
          <div>
            <button type="button" class="gtoggle ${!isMuted() ? 'is-on' : ''}" id="settings-sound-toggle" aria-pressed="${!isMuted()}">
              <span class="gtoggle-knob" aria-hidden="true"></span>
              <span id="settings-sound-label">${isMuted() ? 'Muted' : 'Kitchen Sounds On'}</span>
            </button>
          </div>
        </div>
        <div class="gfield">
          <span class="gfield-label">Potato Mode</span>
          <div>
            <button type="button" class="gtoggle ${getPotatoMode() ? 'is-on' : ''}" id="settings-potato-toggle" aria-pressed="${getPotatoMode()}">
              <span class="gtoggle-knob" aria-hidden="true"></span>
              <span id="settings-potato-label">${getPotatoMode() ? 'Effects Off' : 'All The Effects'}</span>
            </button>
            <p class="settings-sub-note">For a device that cannot hold a frame while the snow falls, a tap on Sir Waffle builds six sparks, and every tile on the shelf carries a glow. Turns the motion and the particles off and leaves the drawing alone: the borders, the colours and all fourteen moods stay.</p>
          </div>
        </div>
        <div class="gfield">
          <span class="gfield-label">Sir Waffle Personalization</span>
          <div>
            <button type="button" class="gtoggle ${isSirWafflePersonalizationOn() ? 'is-on' : ''}" id="settings-personalization-toggle" aria-pressed="${isSirWafflePersonalizationOn()}">
              <span class="gtoggle-knob" aria-hidden="true"></span>
              <span id="settings-personalization-label">${isSirWafflePersonalizationOn() ? 'Suggestions On' : 'Suggestions Off'}</span>
            </button>
            <p class="settings-sub-note">Sir Waffle offers a question worth asking Waffle AI — picked for the time of day, or for the utility you are inside — and the kitchen tints itself for the hour. Off brings back the plain "Boing! Touch me" bubble and takes the tint off.</p>
          </div>
        </div>
      </section>
      <section class="settings-section" aria-label="Kitchen Mood">
        <h3 class="settings-section-head"><span class="settings-section-chip" aria-hidden="true">🎨</span>Kitchen Mood</h3>
        <div class="gfield">
          <span class="gfield-label">Kitchen Mood</span>
          <div class="gtabs settings-theme-grid" id="settings-theme-list"></div>
        </div>
        <div class="gfield" id="settings-custom-theme">
          <span class="gfield-label">Make Your Own Theme</span>
          <div>
            <label class="gfield">
              <span class="gfield-label">Theme name</span>
              <span class="gfield-tray"><input class="gfield-input" type="text" id="custom-theme-name" maxlength="32" placeholder="My Theme" autocomplete="off"></span>
            </label>
            <div class="custom-theme-colors">
              ${CUSTOM_THEME_FIELDS.map(f => `<div class="custom-theme-picker" data-theme-var="${f.key}"></div>`).join('')}
            </div>
            <div class="gtabs">
              <button type="button" class="gbtn gbtn-primary" id="custom-theme-save">Save &amp; wear it</button>
              <button type="button" class="gbtn" id="custom-theme-reset">Back to Butter Waffle</button>
            </div>
            <p class="settings-sub-note">Six colours — background, cards, panels, ink and two accents. They sit over whichever built theme is underneath; picking any of the fourteen above takes them off again.</p>
          </div>
        </div>
      </section>
      <section class="settings-section" aria-label="Language">
        <h3 class="settings-section-head"><span class="settings-section-chip" aria-hidden="true">🌍</span>Language</h3>
        <div class="gfield">
          <span class="gfield-label">Language</span>
          <div class="gtabs settings-lang-grid" id="settings-lang-list"></div>
        </div>
      </section>
        <!-- There was a "Tell Somebody About This" row here, holding the utility and
             bug doors. Both moved to a window in the nav at 1.4.7.6, beside What's New
             and the Windows app, because a settings row is where things go to be
             forgotten — the reason this repository put the Windows download in the nav
             rather than down here in the first place. Settings is for configuring the
             kitchen you are standing in; telling somebody something configures nothing,
             and nobody who has just hit a bug wants to hunt through a modal of toggles
             for the door out of it. -->
        <!-- Rendered in both kitchens since 1.2: this is where the model menu,
             the device pill and the pre-cache panel live, so AI in the main
             kitchen without it would be AI nobody could point at another model. -->
        <div class="gfield settings-ai-section" id="settings-ai-section" data-no-i18n>
          <span class="gfield-label">AI Models &amp; Device Fallbacks</span>
          <div class="waffle-disclaimer-box" id="settings-ai-local-box">
            <div class="waffle-disclaimer-head">
              <strong id="settings-ai-box-head">⚠ Local AI</strong>
              <span class="waffle-device-pill is-risk" id="settings-device-pill">Checking WebGPU…</span>
            </div>
            <p class="waffle-disclaimer-copy" id="settings-ai-box-copy">${esc(AI_WARNING_SHORT)}</p>
            <button type="button" class="gbtn waffle-disclaimer-more" id="settings-ai-warning-open">📟 Device details &amp; full warning</button>
          </div>
          <div class="settings-sub-label">Chat AI Model</div>
          <div class="waffle-pill-grid" id="settings-ai-text-list"></div>
          <div class="settings-sub-label">Your Own Key (BYOK)</div>
          <div class="waffle-byok" id="settings-byok"></div>
          <div class="settings-sub-label">Image AI Model</div>
          <div class="waffle-pill-grid" id="settings-ai-image-list"></div>
          <div class="settings-sub-label" data-local-only>Fallback / Runtime Mode</div>
          <div class="waffle-pill-grid" id="settings-ai-exec-list" data-local-only></div>
          ${webgllmShipped() ? `
          <!-- The second engine, in the backup kitchen only, and drawn from here rather
               than always present and hidden: a switch in the public kitchen for a
               runtime the public kitchen does not carry is a control that cannot do what
               it says. Directly under Fallback / Runtime Mode, because that row answers
               "which engine runs this model" and this switch adds a second engine to the
               same question — not after the three Experienced Users Only rows, where a
               release put it for one build and where it read as the last item in a modal
               rather than as part of the runtime controls. Kept outside that row's own
               two lines, because a test pins the label and its pill grid as adjacent
               siblings with nothing between them. -->
          <div class="settings-sub-label" data-no-i18n>Second Runtime · webgllm</div>
          <div class="gfield" id="settings-webgllm-field" data-no-i18n>
            <div>
              <button type="button" class="gtoggle ${getWebgllmEnabled() ? 'is-on' : ''}" id="settings-webgllm-toggle" aria-pressed="${getWebgllmEnabled()}">
                <span class="gtoggle-knob" aria-hidden="true"></span>
                <span id="settings-webgllm-label">${getWebgllmEnabled() ? 'webgllm On' : 'webgllm Off'}</span>
              </button>
            </div>
            <p class="settings-sub-note" id="settings-webgllm-note">${esc(webgllmSwitchNote({ shipped: webgllmShipped(), enabled: getWebgllmEnabled() }))}</p>
            <p class="settings-sub-note"><strong>Where this is going:</strong> ${esc(WEBGLLM_COMBINED_RUNTIME_NOTE)}</p>
          </div>
          ` : ''}
          <div class="settings-sub-label" data-local-only>Quantization / File Size</div>
          <div class="waffle-pill-grid" id="settings-ai-quant-list" data-local-only></div>
          <div class="settings-sub-label" data-local-only>Pre-cache Models On This Device</div>
          <div class="waffle-precache" id="settings-ai-precache" data-local-only></div>
          <div class="settings-sub-label">Temperature (Experienced Users Only)</div>
          <div id="settings-temp-wrap"></div>
          <div class="settings-sub-label">Power Controls (Experienced Users Only)</div>
          <div id="settings-power-wrap"></div>
          <div class="settings-sub-label">Fallback Order (Experienced Users Only)</div>
          <div id="settings-fallback-wrap"></div>
          <!-- There was an "Experimental WLlama Optimizations" row here, holding one
               switch for a bigger prompt batch. The batch is what everybody gets now and
               the switch is gone, so the row went with it: a heading with nothing under
               it advertises a control that does not exist. -->
         </div>
      </div>
    </div>

    ${windowsAppOverlay()}

    ${feedbackOverlay({ appVersionLabel, isBackupBuild })}

    <div class="settings-overlay" id="english-warning-overlay" hidden>
      <div class="settings-card warning-popup-card" role="dialog" aria-modal="true" aria-labelledby="eng-warn-title" data-no-i18n>
        <div class="settings-head">
          <strong id="eng-warn-title">⚠ English &amp; Languages — Device Warning</strong>
          <button type="button" class="window-close-x" id="eng-warn-close" aria-label="Close warning">✕</button>
        </div>
        <div class="waffle-disclaimer-box">
          <div class="waffle-disclaimer-head">
            <strong>⚠ Local AI</strong>
            <span class="waffle-device-pill is-risk" id="eng-warn-device-pill">Checking WebGPU…</span>
          </div>
          <p class="waffle-disclaimer-copy">${esc(AI_WARNING_SHORT)}</p>
          <p class="waffle-disclaimer-copy">Waffle Translate uses Google Translate; the other tools use on-device AI with automatic WebGPU → WLlama → WASM CPU / Local Server fallbacks.</p>
          <button type="button" class="gbtn waffle-disclaimer-more" id="eng-warn-details">📟 Device details &amp; full warning</button>
        </div>
        <div class="warning-popup-actions">
          <button type="button" class="gbtn" id="eng-warn-settings">⚙ Open AI Settings</button>
          <button type="button" class="gbtn gbtn-primary" id="eng-warn-ok">I Understand — Continue</button>
        </div>
      </div>
    </div>

    <!-- The full warning, one tap from every short one. The kitchen used to print
         the 887-character disclaimer in four places at once; it is unchanged here,
         with the detected-device facts and the mobile note beside it. -->
    <!-- The log, one tap from any utility. 1.3 TVAR 1: the buffer used to live
         at the bottom of a device-warning popup, which is two dialogs deep from
         the utility being debugged. Same buffer, same copy header, closer to the
         thing it describes. Rendered only where the log is kept. -->
    ${consoleLogShipped() ? `
    <div class="settings-overlay" id="console-log-overlay" hidden>
      <div class="settings-card warning-popup-card" role="dialog" aria-modal="true" aria-labelledby="console-log-title" data-no-i18n>
        <div class="settings-head">
          <strong id="console-log-title">\u{1F4DF} Console log</strong>
          <button type="button" class="window-close-x" id="console-log-close" aria-label="Close console log">\u2715</button>
        </div>
        <div class="waffle-disclaimer-box">
          <p class="waffle-device-detail" style="display:block">Every utility mount and every AI turn, as it actually happened. Nothing here is invented: a value nobody could measure prints unknown, and a byte count says whether it was measured or read from content-length. The last 80 lines are kept.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
            <button type="button" class="gbtn waffle-disclaimer-more" id="console-log-copy">Copy all</button>
            <button type="button" class="gbtn waffle-disclaimer-more" id="console-log-clear">Clear</button>
          </div>
          <pre id="console-log-text" style="max-height:52vh;overflow:auto;white-space:pre-wrap;word-break:break-word;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:rgba(0,0,0,.06);border-radius:10px;padding:10px;margin:0"></pre>
        </div>
      </div>
    </div>
    ` : ''}

    <div class="settings-overlay" id="ai-warning-overlay" hidden>
      <div class="settings-card warning-popup-card" role="dialog" aria-modal="true" aria-labelledby="ai-warn-title" data-no-i18n>
        <div class="settings-head">
          <strong id="ai-warn-title">📟 This device, and the full warning</strong>
          <button type="button" class="window-close-x" id="ai-warn-close" aria-label="Close warning">✕</button>
        </div>
        <div class="waffle-disclaimer-box">
          <div class="waffle-disclaimer-head">
            <strong>⚠ DEVICE &amp; WEBGPU DISCLAIMER</strong>
            <span class="waffle-device-pill is-risk" id="ai-warn-device-pill">Checking WebGPU…</span>
          </div>
          <p class="waffle-device-detail" id="settings-device-detail" hidden></p>
          <!-- The log itself only exists where the log is kept. Rendering a
               panel with a buffer that is never written to would be a control
               that does nothing, which is worse than no control. -->
          ${consoleLogShipped() ? `
          <div class="settings-sub-label">On-Screen Console Log</div>
          <p class="waffle-device-detail" style="display:block">Every utility and every AI turn writes here as well as to the browser console, because a tablet has no console to open. Nothing is invented: these are the same values, kept in a bounded buffer of the last 80 lines.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
            <button type="button" class="gbtn waffle-disclaimer-more" id="settings-tel-toggle">\u{1F4DF} Show the log</button>
            <button type="button" class="gbtn waffle-disclaimer-more" id="settings-tel-copy">Copy all</button>
            <button type="button" class="gbtn waffle-disclaimer-more" id="settings-tel-clear">Clear</button>
          </div>
          <pre id="settings-tel-log" hidden style="max-height:280px;overflow:auto;white-space:pre-wrap;word-break:break-word;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:rgba(0,0,0,.06);border-radius:10px;padding:10px;margin:0"></pre>
          ` : ''}
          <p class="waffle-disclaimer-copy waffle-disclaimer-full">${esc(AI_DISCLAIMER_TEXT)}</p>
          <p class="waffle-disclaimer-copy">⚠ iPhone / Mobile Warning: Devices below iOS 26 or without WebGPU (~1 in 4 phones) may crash or run slowly with local AI models.</p>
        </div>
        <div class="warning-popup-actions">
          <button type="button" class="gbtn gbtn-primary" id="ai-warn-ok">Got it</button>
        </div>
      </div>
    </div>

    <div class="settings-overlay" id="exp-warning-overlay" hidden>
      <div class="settings-card warning-popup-card" role="dialog" aria-modal="true" aria-labelledby="exp-warn-title" data-no-i18n>
        <div class="settings-head">
          <strong id="exp-warn-title">⚠ Experienced Users Only</strong>
          <button type="button" class="window-close-x" id="exp-warn-cancel" aria-label="Cancel">✕</button>
        </div>
        <div class="waffle-disclaimer-box">
          <p class="waffle-disclaimer-copy"><strong>Changing AI Temperature is for experienced users only.</strong></p>
          <p class="waffle-disclaimer-copy">• Higher values (1.0 – 1.5) can make small local models hallucinate, ramble, or output broken code/gibberish.<br>• Very low values (0.0 – 0.2) can make replies robotic or repetitive.<br>• Recommended default is <strong>0.70</strong>.</p>
          <p class="waffle-disclaimer-copy"><strong>Since 1.3.2 the same unlock also opens the sampling row and the fallback order.</strong></p>
          <p class="waffle-disclaimer-copy">• Top-p, top-k, min-p and repeat penalty change which word comes next. Below about 0.15 temperature sampling is switched off, so those numbers are carried to the engine and ignored — the log says <strong>greedy:sampling_ignored</strong> when that happens.<br>• Min-p reaches WLlama only; the browser ONNX path has no min-p and does not get one.<br>• A pinned fallback order is tried even where this device reports the step cannot run. That is deliberate — it is how you find out the report was wrong — and a forced GPU attempt can hang or crash the tab.<br>• Every control starts Off, and Off sends nothing at all.</p>
        </div>
        <div class="warning-popup-actions">
          <button type="button" class="gbtn" id="exp-warn-back">Keep Locked (0.70)</button>
          <button type="button" class="gbtn gbtn-primary" id="exp-warn-confirm">I’m an Experienced User — Unlock</button>
        </div>
      </div>
    </div>

    ${STANDALONE_TOOL ? '' : `<aside class="waffle-corner" aria-label="${aiLocked ? 'Sir Waffle' : 'Waffle AI Button'}">
      <div class="gift-tree" id="gift-tree" data-no-i18n hidden></div>
      <div class="waffle-countdown" id="waffle-countdown" role="timer" data-no-i18n hidden></div>
      <div class="counter-plate-wrap">
        <button type="button" class="waffle-speech" id="waffle-speech" aria-label="${aiLocked ? 'Say hello to Sir Waffle' : 'Open Waffle AI chatbot'}">${aiLocked ? 'Tap Sir Waffle!' : 'Touch me for Waffle AI!'}</button>
        <button type="button" class="waffle-mascot-btn" id="waffle-mascot" aria-label="${aiLocked ? 'Sir Waffle' : 'Open Waffle AI chatbot'}" title="${aiLocked ? 'Sir Waffle' : 'Open Waffle AI!'}">
          ${waffleMascotSVG('waffle-svg', { cold: SIR_WAFFLE_COLD })}
          ${aiLocked ? '' : '<span class="waffle-ai-tag" aria-hidden="true">Waffle AI</span>'}
        </button>
      </div>
    </aside>`}
  </div>
  <div id="toast" role="status" aria-live="polite"></div>
`;

/**
 * What Sir Waffle's bubble says right now.
 *
 * With personalization on it is a question worth asking Waffle AI — for the
 * room somebody is standing in when that room has a pool of its own, else
 * for the hour — and the document carries the hour's tint besides. Off, the
 * bubble is the one line it always was. While Waffle AI is paused the
 * locked bubble ("Tap Sir Waffle!") is left exactly as it was: a paused
 * kitchen promising a personalized conversation would be the wrong kind of
 * helpful. Called on boot, on every utility change, on the toggle, and
 * once a minute so the band rolls over without a reload.
 */
function refreshSirWafflePrompt() {
  applyTimeOfDay(document);
  const speech = $('#waffle-speech');
  if (!speech || isWaffleAiLocked()) return;
  speech.textContent = isSirWafflePersonalizationOn()
    ? pickSirWafflePrompt({ toolId: activeToolId }).text
    : 'Touch me for Waffle AI!';
}

async function triggerWallBounce(clientX, clientY) {
  playBoing();
  const grid = $('#waffle-grid');
  const speech = $('#waffle-speech');

  grid.classList.remove('is-bouncing');
  void grid.offsetWidth;
  grid.classList.add('is-bouncing');

  // Potato mode keeps the bounce, which is one class on one element and is the
  // answer to a tap, and skips the ripple and the five sparks: six spans, two
  // timers apiece, on every tap of the wall.
  if (typeof clientX === 'number' && typeof clientY === 'number' && !isPotatoMode()) {
    const pops = $('#waffle-pops');
    const pop = document.createElement('span');
    pop.className = 'waffle-ripple';
    pop.style.left = `${clientX}px`;
    pop.style.top = `${clientY}px`;
    pops.append(pop);
    setTimeout(() => pop.remove(), 650);

    const bits = ['🧇', '🧈', '🍯', '✨', '★'];
    for (let i = 0; i < 5; i++) {
      const sp = document.createElement('span');
      sp.className = 'waffle-burst';
      sp.textContent = bits[(i + bounceStreak) % bits.length];
      const ang = (Math.PI * 2 * i) / 5 + Math.random() * 0.6;
      const dist = 34 + Math.random() * 34;
      sp.style.left = `${clientX}px`;
      sp.style.top = `${clientY}px`;
      sp.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
      sp.style.setProperty('--dy', `${Math.sin(ang) * dist - 18}px`);
      pops.append(sp);
      setTimeout(() => sp.remove(), 750);
    }
  }

  bounceStreak++;
  clearTimeout(bounceTimer);
  bounceTimer = setTimeout(() => { bounceStreak = 0; }, 1600);
  if (bounceStreak === 5 || bounceStreak === 10) {
    playSparkle();
    toast(bounceStreak === 10 ? '🍯 ×10 Syrup Frenzy!' : '✨ ×5 Waffle Combo!');
  }

  // A downloaded file has no Sir Waffle on it at all, so there is no speech
  // bubble to write a quip into. Everything above is the wall's own — the bounce,
  // the ripple, the combo — and still happens; only the talking is missing. Left
  // as a return rather than a dozen optional chains, because every line below this
  // one writes to that element and one of them being missed is a throw on a click
  // in the middle of somebody's utility.
  if (!speech) return;

  // AI-powered quips only exist in the backup build. While Waffle AI is paused
  // the wall just bounces, and nothing reaches for a model or an endpoint.
  if (aiLocked) {
    speech.textContent = bounceStreak >= 10 ? '🍯 Syrup Frenzy!' : 'Boing!';
    speech.classList.remove('pop-in');
    void speech.offsetWidth;
    speech.classList.add('pop-in');
    return;
  }

  if (wallQuipAbort) wallQuipAbort.abort();
  const ac = new AbortController();
  wallQuipAbort = ac;

  speech.textContent = '✨ Thinking…';
  speech.classList.remove('pop-in');
  void speech.offsetWidth;
  speech.classList.add('pop-in');

  try {
    const res = await fetch('./api/waffle-ai/wall-quip', { method: 'POST', signal: ac.signal });
    if (!res.ok) throw new Error('Quip error');
    const data = await res.json();
    if (!ac.signal.aborted && data.quip) {
      speech.textContent = data.quip;
      speech.classList.remove('pop-in');
      void speech.offsetWidth;
      speech.classList.add('pop-in');
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      speech.textContent = SIR_WAFFLE_COLD
        ? "Brrr.... I'm shivering!"
        : (isSirWafflePersonalizationOn() ? pickSirWafflePrompt({ toolId: activeToolId }).text : 'Boing! Touch me for Waffle AI!');
    }
  }
}

function handleOpenWaffleAI(e) {
  e.stopPropagation();
  playPop(620);
  openWaffleAI();
}

// Optional because the buttons are not in a downloaded file: they are the one
// thing on the page that cannot work there, since the AI needs a model and a
// model needs a network. Removing the markup without this would have thrown
// twice on load, before the utility was ever built.
$('#waffle-mascot')?.addEventListener('click', handleOpenWaffleAI);
$('#waffle-speech')?.addEventListener('click', handleOpenWaffleAI);
refreshSirWafflePrompt();
setInterval(() => { refreshSirWafflePrompt(); }, 60000);

/* There is no unlock gesture here any more, and nothing on this page counts taps.
 *
 * There used to be one: a fast run of taps on Sir Waffle, which was a door
 * anybody could be told about and anybody could stumble into while bouncing the
 * waffle wall — and it navigated to a URL that sat in this bundle in plain
 * text, so the page was one guess away from anyone who cared to try it.
 *
 * The way in now is a string typed at Waffle AI. `backup-door.js` recognises it,
 * fetches the file the backup kitchen actually ships as, decodes it with the
 * string as the key, and mounts it over this document. `/backup.html` is not on
 * the deployed host at all, so there is no address to try. */

$('#sound-toggle').addEventListener('click', () => {
  const nowMuted = toggleMute();
  syncSoundUI();
  toast(nowMuted ? 'Kitchen sounds muted' : 'Kitchen sounds ON!');
});

// Tapping anywhere on the waffle wall bounces the waffle background & triggers an AI-powered quip!
document.addEventListener('click', e => {
  if (e.target.closest('button, a, input, textarea, select, canvas, .gslider-track, .tool-window-card, .cupboard-card, .cabinet-bookcase, .game-hud, .kitchen-search-pill, .waffle-ai-dialog, .waffle-ai-overlay, .settings-card, .settings-overlay')) return;
  triggerWallBounce(e.clientX, e.clientY);
});

function updateNav() {
  document.querySelectorAll('[data-nav]').forEach(b => {
    b.classList.toggle('selected', b.dataset.nav === active);
  });
  $('#fav-count').textContent = favorites.size;
}

function woodenSignboardHTML({ kicker, title, leftDoodle = '', rightDoodle = '', rivets = false }) {
  return `
    <div class="wood-sign-wrap">
      <div class="hanging-ropes" aria-hidden="true"><span></span><span></span></div>
      <div class="wood-signboard">
        <span class="nail n-tl" aria-hidden="true"></span>
        <span class="nail n-tr" aria-hidden="true"></span>
        ${leftDoodle ? `<span class="sign-doodle" aria-hidden="true">${leftDoodle}</span>` : ''}
        ${rivets ? `<span class="brass-bolt" aria-hidden="true"></span>` : ''}
        <div class="sign-center">
          <span class="sign-kicker">${esc(kicker)}</span>
          <h1 class="sign-heading">${esc(title)}</h1>
        </div>
        ${rivets ? `<span class="brass-bolt" aria-hidden="true"></span>` : ''}
        ${rightDoodle ? `<span class="sign-doodle" aria-hidden="true">${rightDoodle}</span>` : ''}
      </div>
    </div>
  `;
}

function cupboardCard(c) {
  const theme = CUPBOARD_THEME[c.id] || { color: c.color, trim: c.trim };
  // Singular, because a cupboard can hold one tool: the workshop does, and
  // "1 UTILITIES" on its door is the kind of small wrong that makes a whole shelf
  // look unmade.
  const nTools = cupboardToolCount(c.id, BACKUP_BUILD);
  const countText = c.id === 'games' ? '75 GAMES' : `${nTools} ${nTools === 1 ? 'UTILITY' : 'UTILITIES'}`;
  return `
    <article class="cupboard-card" style="--cup:${theme.color};--trim:${theme.trim}" data-cupboard="${c.id}">
      <div class="cupboard-crown" aria-hidden="true"></div>
      <div class="cupboard-frame">
        <div class="cupboard-recess" aria-hidden="true">
          <div class="mini-shelf ms1"><span></span><span></span><span></span></div>
          <div class="mini-shelf ms2"><span></span><span></span></div>
        </div>
        <button type="button" class="cupboard-door" data-open-cupboard="${c.id}" aria-label="Open ${esc(c.name)} cupboard">
          <span class="hinge h-top" aria-hidden="true"></span>
          <span class="hinge h-bot" aria-hidden="true"></span>
          <div class="door-molding">
            <div class="door-icon-wrap">${cupboardIconSVG(c.id)}</div>
            <span class="cupboard-label">${esc(c.name)}</span>
            <span class="cupboard-count">${countText}</span>
          </div>
          <span class="door-knob" aria-hidden="true"></span>
        </button>
      </div>
    </article>
  `;
}

function shelfItemCard(t, fromSearch = false) {
  const isFav = favorites.has(t.id);
  // A star on somebody else's shelf — Saved Toys, Recently Played, search results
  // — keeps the shelf layout and just wears the badge. Only its own cupboard gives
  // it the plinth, because there it is the flagship rather than a guest.
  const starName = t.star ? `${esc(t.name)} — star of the ${esc(cupboardName(t.cupboard))} cupboard` : '';
  // In search results only (1.5.2), each hit wears the logo of the cupboard it
  // lives in, in the corner opposite the heart: search mixes every shelf into
  // one list, and without it there is no telling where a toy was found. Inside
  // a cupboard the badge is never drawn — there everything on the shelf
  // already belongs to the room.
  const cupTheme = CUPBOARD_THEME[t.cupboard] || {};
  const cupBadge = fromSearch
    ? `<span class="shelf-cupboard-badge" data-cupboard="${esc(t.cupboard)}" style="--cup:${cupTheme.color || '#ffe5a8'}" role="img" aria-label="${esc(cupboardName(t.cupboard))} cupboard" title="${esc(cupboardName(t.cupboard))}">${cupboardIconSVG(t.cupboard)}</span>`
    : '';
  return `
    <div class="shelf-object-slot${t.star ? ' is-star' : ''}">
      <button type="button" class="favorite-sticker ${isFav ? 'is-favorite' : ''}" data-fav="${t.id}" aria-label="${isFav ? 'Unsave' : 'Save'} ${esc(t.name)}" aria-pressed="${isFav}">
        ${uiIconSVG('heart')}
      </button>
      ${cupBadge}
      ${t.star ? `<span class="shelf-star-badge" aria-hidden="true">⭐</span>` : ''}
      <button type="button" class="shelf-object" data-tool="${t.id}" style="--cup:${t.color}"${starName ? ` aria-label="${starName}"` : ''}>
        <span class="object-tile">${toolPropSVG(t.id)}</span>
        <span class="object-label">${esc(t.name)}</span>
      </button>
    </div>
  `;
}

/** The cupboard's display name, for sentences that have to say which one. */
function cupboardName(id) {
  return ALL_CUPBOARDS.find(c => c.id === id)?.name || 'cupboard';
}

/**
 * The star of a cupboard, on a plinth of its own instead of in a row.
 *
 * `catalog.js` has named one tool per cupboard as its star since 1.2 and nothing
 * on screen ever read the flag: CodeHub looked exactly like the fourteenth utility
 * beside it, and the description that explains what it is had nowhere to go. The
 * plinth is twice the tile, the sentence the grid never had room for, and a badge
 * that names the cupboard this one stars in.
 */
function starPlinthHTML(t, cupName) {
  const isFav = favorites.has(t.id);
  return `
    <div class="star-plinth" style="--cup:${t.color}">
      <button type="button" class="favorite-sticker ${isFav ? 'is-favorite' : ''}" data-fav="${t.id}" aria-label="${isFav ? 'Unsave' : 'Save'} ${esc(t.name)}" aria-pressed="${isFav}">
        ${uiIconSVG('heart')}
      </button>
      <span class="star-badge">⭐ Star of ${esc(cupName)}</span>
      <button type="button" class="star-plinth-open" data-tool="${t.id}" aria-label="Open ${esc(t.name)}, star of the ${esc(cupName)} cupboard">
        <span class="star-plinth-tile">${toolPropSVG(t.id)}</span>
        <span class="star-plinth-copy">
          <span class="star-plinth-name">${esc(t.name)}</span>
          <span class="star-plinth-desc">${esc(t.description || '')}</span>
          <span class="star-plinth-cta">Open it →</span>
        </span>
      </button>
    </div>
  `;
}

function chunkShelves(items, perShelf) {
  const shelves = [];
  for (let i = 0; i < items.length; i += perShelf) {
    shelves.push(items.slice(i, i + perShelf));
  }
  return shelves;
}

function renderSearchMatches() {
  const q = searchQuery.trim().toLowerCase();
  const host = $('#home-search-results');
  const gridHost = $('#home-cupboard-grid');
  if (!host || !gridHost) return;
  if (!q) {
    host.hidden = true;
    gridHost.hidden = false;
    return;
  }
  const hits = TOOLS.filter(t => `${t.name} ${t.description} ${t.id}`.toLowerCase().includes(q));
  gridHost.hidden = true;
  host.hidden = false;
  const perShelf = window.innerWidth <= 640 ? 2 : 4;
  const shelves = chunkShelves(hits, perShelf);
  // Search hits carry their cupboard's logo (see shelfItemCard).
  host.innerHTML = hits.length
    ? `<div class="cabinet-bookcase"><div class="cabinet-crown" aria-hidden="true"></div><div class="cabinet-interior">
        ${shelves.map((row, idx) => `
          <div class="wooden-shelf-row" style="animation-delay:${idx * 55}ms">
            <div class="shelf-objects-grid shelf-cols-${perShelf}">${row.map(t => shelfItemCard(t, true)).join('')}</div>
            <div class="wooden-plank" aria-hidden="true"></div>
          </div>
        `).join('')}
      </div></div>`
    : `<div class="empty-shelf"><p>No kitchen toys matched “${esc(searchQuery)}”. Try “calc”, “quiz”, or “json”!</p></div>`;
  bindActions(host);
}

function home() {
  closeActiveTool();
  view++;
  active = 'all';
  updateNav();
  // Guarded for the same reason: a hash change in a downloaded file reaches
  // route(), and this line is not the interesting part of home().
  const speechBubble = $('#waffle-speech');
  if (speechBubble) speechBubble.textContent = 'Touch me for Waffle AI!';

  $('#main').innerHTML = `
    <section class="kitchen-home" aria-label="Cozy 2.5D Utility Kitchen">
      ${woodenSignboardHTML({ kicker: 'WELCOME TO THE TINY UTILITY KITCHEN', title: 'Bite Sized Utilities', rivets: true })}
      <div class="choose-pill-wrap">
        <span class="choose-pill">CHOOSE A CUPBOARD</span>
      </div>
      <div class="kitchen-search-row">
        <div class="kitchen-search-pill">
          <span class="search-svg">${uiIconSVG('search')}</span>
          <input id="kitchen-search" type="text" value="${esc(searchQuery)}" placeholder='Search for a utility… try "calculator", "roman", "json"' aria-label="Search utilities">
        </div>
        <button type="button" class="gbtn gbtn-primary kitchen-surprise-btn" id="surprise-tool-btn">🎲 Surprise Toy!</button>
      </div>
      <div class="cupboard-grid" id="home-cupboard-grid">
        ${ALL_CUPBOARDS.map(cupboardCard).join('')}
      </div>
      <div id="home-search-results" hidden></div>
      <div class="kitchen-counter-ledge" aria-hidden="true">
        <div class="ledge-top"></div>
        <div class="ledge-front"></div>
      </div>
    </section>
  `;
  const searchInput = $('#kitchen-search');
  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderSearchMatches();
  });
  $('#surprise-tool-btn')?.addEventListener('click', () => {
    const pick = TOOLS[Math.floor(Math.random() * TOOLS.length)];
    if (!pick) return;
    playSparkle();
    toast(`🎲 ${pick.name}!`);
    location.hash = `tool/${pick.id}`;
  });
  bindActions();
  if (searchQuery.trim()) renderSearchMatches();
}

function showEnglishEntryWarning() {
  const overlay = $('#english-warning-overlay');
  if (!overlay) return;
  overlay.hidden = false;
  detectDeviceDiagnostics().then(d => {
    const pill = $('#eng-warn-device-pill');
    if (pill) {
      pill.textContent = d.summaryLabel;
      pill.className = `waffle-device-pill ${d.hasRisk ? 'is-risk' : 'is-ok'}`;
    }
  }).catch(() => {});
}

async function collection(id) {
  closeActiveTool();
  view++;
  const ticket = view;
  const prevActive = active;
  active = id;
  updateNav();

  const theme = CUPBOARD_THEME[id] || { color: '#ffe5a8', trim: '#d4a65a', doodles: ['★', '★'], tagline: 'YOUR KITCHEN SHELF' };

  if (id === 'games') {
    $('#main').innerHTML = `
      <section class="open-cupboard-scene" style="--cup:${theme.color};--trim:${theme.trim}">
        ${woodenSignboardHTML({ kicker: theme.tagline, title: 'Games & Fun', leftDoodle: theme.doodles[0], rightDoodle: theme.doodles[1] })}
        <div class="cabinet-bookcase arcade-bookcase">
          <div class="cabinet-crown" aria-hidden="true"></div>
          <div class="cabinet-interior" id="game-root">
            <p class="empty-msg">Loading 75 Arcade & Fancade games…</p>
          </div>
        </div>
      </section>
    `;
    bindActions();
    try {
      if (ticket === view) {
        const cleanup = await mountGames($('#game-root'));
        if (typeof cleanup === 'function') toolCleanup = cleanup;
      }
    } catch (e) {
      if (ticket === view) $('#game-root').textContent = 'The arcade could not load.';
      console.error(e);
    }
    return;
  }

  const c = ALL_CUPBOARDS.find(x => x.id === id);
  const title = c ? c.name : id === 'favorites' ? 'Saved Toys' : 'Recently Played';
  const tagline = c ? theme.tagline : id === 'favorites' ? 'YOUR FAVORITE OBJECTS' : 'PICK UP WHERE YOU LEFT OFF';
  const tools = c
    ? TOOLS.filter(t => t.cupboard === id)
    : id === 'favorites'
      ? TOOLS.filter(t => favorites.has(t.id))
      : recent.map(rid => TOOLS.find(t => t.id === rid)).filter(Boolean);

  // The star comes off the shelf and onto its own plinth, so a cupboard opens on
  // the tool it is known for rather than on whatever sorts first. Real cupboards
  // only: on Saved Toys and Recently Played the same tool is a guest, and guests
  // keep the shelf layout with the badge on.
  const starTool = c ? tools.find(t => t.star) : null;
  const shelfTools = starTool ? tools.filter(t => t !== starTool) : tools;

  // 2 per shelf on mobile & Math (clean 5-shelf wooden cabinet!), 3 per shelf on wider 15-tool cupboards
  const perShelf = (window.innerWidth <= 640 || id === 'math') ? 2 : 3;
  const shelves = chunkShelves(shelfTools, perShelf);

  $('#main').innerHTML = `
    <section class="open-cupboard-scene" style="--cup:${theme.color};--trim:${theme.trim}">
      ${woodenSignboardHTML({ kicker: tagline, title, leftDoodle: theme.doodles[0], rightDoodle: theme.doodles[1] })}
      ${starTool ? starPlinthHTML(starTool, c.name) : ''}
      <div class="cabinet-bookcase ${perShelf === 2 ? 'cabinet-compact' : ''}">
        <div class="cabinet-crown" aria-hidden="true"></div>
        <div class="cabinet-interior">
          ${shelves.length ? shelves.map((row, rIdx) => `
            <div class="wooden-shelf-row" style="animation-delay:${rIdx * 65}ms">
              <div class="shelf-objects-grid shelf-cols-${perShelf}">${row.map(shelfItemCard).join('')}</div>
              <div class="wooden-plank" aria-hidden="true"></div>
            </div>
          `).join('') : starTool ? '' : `
            <div class="empty-shelf">
              <p>${id === 'favorites' ? 'Tap the heart sticker on any toy to keep it on this shelf!' : 'Open any toy in a cupboard and it will appear here!'}</p>
              <button type="button" class="gbtn gbtn-primary" data-nav="all">Back to Kitchen Wall</button>
            </div>
          `}
        </div>
      </div>
    </section>
  `;
  bindActions();
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (id === 'english' && prevActive !== 'english') {
    showEnglishEntryWarning();
  }
}

function openTool(id) {
  const t = TOOLS.find(x => x.id === id);
  if (!t) return;
  closeActiveTool();
  activeToolId = id;
  view++;
  active = t.cupboard;
  recent = [id, ...recent.filter(x => x !== id)].slice(0, 20);
  storage.set('bite-recent', recent);
  updateNav();

  const cup = ALL_CUPBOARDS.find(c => c.id === t.cupboard);
  const isFav = favorites.has(id);

  $('#main').innerHTML = `
    <section class="tool-window-stage" style="--cup:${t.color};--trim:${cup?.trim || '#b88456'}">
      <div class="tool-window-card">
        <div class="tool-window-header">
          <div class="window-grab-pill" aria-hidden="true"></div>
          <div class="window-head-row">
            <div class="window-title-group">
              <span class="window-tool-icon">${toolPropSVG(t.id)}</span>
              <div>
                <span class="window-kicker">${esc((cup?.name || t.cupboard).toUpperCase())}</span>
                <h1>${esc(t.name)}</h1>
              </div>
            </div>
            <div class="window-head-actions">
              <!-- In the corner of every utility rather than in Settings, because
                   the thing being debugged is the utility on screen and a log two
                   dialogs away is a log nobody opens while it is still happening.
                   Only rendered where the log is kept, so the public kitchen does
                   not grow a button for a panel that would be empty. -->
              ${consoleLogShipped() ? `<button type="button" class="gbtn console-log-btn" data-open-console-log aria-label="Show the console log" title="Console log">\u{1F4DF}</button>` : ''}
              <!-- A downloaded file is the one utility it was made from, so it
                   gets no download button of its own and nothing to close into:
                   the cupboard it would return to is not in the file, and from a
                   file: page there is no bundle left to read back and write out.
                   Both are left out rather than rendered and disabled, because a
                   disabled button in a corner is a question nobody can answer. -->
              ${STANDALONE_TOOL ? '' : `<button type="button" class="gbtn standalone-btn" data-download-standalone="${id}" aria-label="Download ${esc(t.name)} as one HTML file" title="Download this utility as a single HTML file that needs no server">⬇</button>`}
              <button type="button" class="gbtn favorite-btn ${isFav ? 'is-favorite' : ''}" data-fav="${id}" aria-label="${isFav ? 'Unsave' : 'Save'} ${esc(t.name)}" aria-pressed="${isFav}">
                <span class="btn-svg">${uiIconSVG('heart')}</span>
              </button>
              ${STANDALONE_TOOL ? '' : `<button type="button" class="window-close-x" data-nav="${t.cupboard}" aria-label="Close and return to ${esc(cup?.name || 'shelf')}">✕</button>`}
            </div>
          </div>
        </div>
        <div class="tool-window-body">
          <div class="tool-workspace" id="tool-root"></div>
        </div>
      </div>
    </section>
  `;
  bindActions();
  window.scrollTo({ top: 0, behavior: 'auto' });

  try {
    const rootEl = $('#tool-root');
    // One hook covers every non-game utility: every one of them arrives here and
    // is dispatched by cupboard and nothing else. How many that is lives in the
    // catalogue rather than in this comment, where the number would go stale.
    // Games & Fun mounts through its own path and is deliberately left out —
    // those are rAF animations, where a console line would cost more than it
    // reports.
    const result = traceToolMount({
      id,
      name: t.name,
      cupboard: t.cupboard,
      mount: () => mountUtility(id, rootEl, t.cupboard)
    });
    if (typeof result === 'function') toolCleanup = result;
    if (!result) rootEl.textContent = 'This toy could not be opened.';
    // After the mount rather than before it, because there is nothing to put a value
    // back into until the tool has drawn its fields. Attaching restores what this
    // utility had last time and then keeps whatever is typed from here on.
    if (result) toolProgress = attachToolProgress(id, rootEl);
    refreshSirWafflePrompt();
  } catch (e) {
    console.error(e);
    $('#tool-root').textContent = 'Something went wrong opening this toy.';
  }
}

/**
 * One utility, written to one HTML file on the visitor's disk.
 *
 * The page reads its own bundle and stylesheet back over the network it was
 * served from — same-origin, and already in the service worker's cache on a
 * returning visit, so this costs nothing on a second download. What comes back
 * is checked before it is written: a dev server hands out source modules one at
 * a time, and a file built from those would arrive with a syntax error in it,
 * which is the confusing kind of broken. So the refusal is a sentence saying what
 * is missing rather than a download that does not run.
 *
 * The button is disabled for the length of the build and restored after, because
 * a button that can be clicked twice makes two files and one of them is a
 * surprise.
 */
async function downloadUtilityAsFile(toolId, button) {
  const tool = TOOLS.find(item => item.id === toolId);
  if (!tool) return;
  const cup = ALL_CUPBOARDS.find(item => item.id === tool.cupboard);
  const was = button ? { disabled: button.disabled, label: button.textContent } : null;
  if (button) { button.disabled = true; button.textContent = '\u2026'; }
  toast(`Gathering ${tool.name} into one file\u2026`);
  let build;
  try {
    build = await buildStandaloneFile({
      toolId: tool.id,
      toolName: tool.name,
      cupboardName: cup?.name || '',
      doc: document,
      version: appVersionLabel(),
      now: new Date()
    });
  } catch (err) {
    build = { ok: false, note: `The page could not read its own code back: ${err?.message || err}` };
  }
  if (button && was) { button.disabled = was.disabled; button.textContent = was.label; }
  if (!build?.ok) { toast(build?.note || 'That download did not work.'); return; }
  const saved = saveStandaloneFile(build, { doc: document });
  toast(saved.ok ? describeStandaloneBuild(build) : saved.note);
}

/** Which cupboard opening is currently playing; a newer click supersedes it. */
let cupboardOpenTicket = 0;

function bindActions(root = document) {
  root.querySelectorAll('[data-nav]').forEach(b => {
    b.onclick = () => { playPop(500); navigate(b.dataset.nav); };
  });

  root.querySelectorAll('[data-open-cupboard]').forEach(b => {
    b.onclick = () => {
      playCupboardOpen();
      const go = () => navigate(b.dataset.openCupboard);
      // The door swing and zoom (1.5.2) take about 0.8s to play: the door
      // swings on its hinge, then the whole cupboard zooms toward the reader
      // before the shelf view takes over. Only wait when the transition will
      // really run — a calm-motion visitor, or an environment whose computed
      // style reports no transition at all, goes straight through.
      const card = b.closest('.cupboard-card');
      const duration = b.ownerDocument.defaultView?.getComputedStyle(b).transitionDuration || '';
      const motionOk = (!window.matchMedia || window.matchMedia('(prefers-reduced-motion: no-preference)').matches)
        && document.documentElement.dataset.potato !== '1';
      if (!card || card.classList.contains('is-opening') || !motionOk || !duration || duration === '0s') {
        if (!card?.classList.contains('is-opening')) go();
        return;
      }
      const ticket = ++cupboardOpenTicket;
      card.classList.add('is-opening');
      setTimeout(() => { if (ticket === cupboardOpenTicket) go(); }, 820);
    };
  });

  root.querySelectorAll('[data-tool]').forEach(b => {
    b.onclick = () => { playSquish(); location.hash = 'tool/' + b.dataset.tool; };
  });

  root.querySelectorAll('[data-download-standalone]').forEach(b => {
    b.onclick = () => { downloadUtilityAsFile(b.dataset.downloadStandalone, b); };
  });

  root.querySelectorAll('[data-open-console-log]').forEach(b => {
    b.onclick = e => { e.stopPropagation(); openConsoleLog(); };
  });

  root.querySelectorAll('[data-fav]').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      playPop(660);
      const id = b.dataset.fav;
      if (favorites.has(id)) favorites.delete(id);
      else favorites.add(id);
      storage.set('bite-favorites', [...favorites]);
      document.querySelectorAll(`[data-fav="${id}"]`).forEach(el => {
        el.classList.toggle('is-favorite', favorites.has(id));
        el.setAttribute('aria-pressed', String(favorites.has(id)));
      });
      $('#fav-count').textContent = favorites.size;
      toast(favorites.has(id) ? 'Saved to your favorites shelf!' : 'Removed from favorites.');
      if (active === 'favorites') collection('favorites');
    };
  });
}

function navigate(id) {
  location.hash = id === 'all' ? 'kitchen' : id;
}

function route() {
  document.querySelectorAll('.tool-form').forEach(n => n.dispatchEvent(new Event('tool-dispose')));
  closeActiveTool();
  const hash = decodeURIComponent(location.hash.slice(1));
  if (hash.startsWith('tool/')) openTool(hash.slice(5));
  else if (ALL_CUPBOARDS.some(c => c.id === hash) || ['favorites', 'recent', 'games'].includes(hash)) collection(hash);
  else home();
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

window.addEventListener('hashchange', route);
window.addEventListener('waffle-open-art-studio', e => {
  const dataUrl = e?.detail?.dataUrl;
  if (dataUrl) {
    try { sessionStorage.setItem('waffle-art-import', dataUrl); } catch {}
  }
  openTool('art-studio');
});
/**
 * The potato-mode row, kept in step with the preference the way the sound row is:
 * the markup is written once with whatever the switch was at boot, and this is what
 * makes it say the truth after somebody flips it.
 */
function syncPotatoUI() {
  const on = getPotatoMode();
  const btn = $('#settings-potato-toggle');
  if (btn) {
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
  }
  const label = $('#settings-potato-label');
  if (label) label.textContent = on ? 'Effects Off' : 'All The Effects';
}

function syncPersonalizationUI() {
  const on = isSirWafflePersonalizationOn();
  const btn = $('#settings-personalization-toggle');
  if (btn) {
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
  }
  const label = $('#settings-personalization-label');
  if (label) label.textContent = on ? 'Suggestions On' : 'Suggestions Off';
}

function syncSoundUI() {
  const on = !isMuted();
  const btn = $('#sound-toggle');
  if (btn) btn.setAttribute('aria-pressed', String(on));
  const ic = $('#sound-icon');
  if (ic) ic.innerHTML = uiIconSVG(on ? 'soundOn' : 'soundOff');
  const st = $('#settings-sound-toggle');
  if (st) {
    st.classList.toggle('is-on', on);
    st.setAttribute('aria-pressed', String(on));
  }
  const sl = $('#settings-sound-label');
  if (sl) sl.textContent = on ? 'Kitchen Sounds On' : 'Muted';
}

let settingsImageCaps = { hasWebGPU: false, hasF16: false };

/* ------------------------------------------------------------------ *
 * Pre-cache panel — download a model's GGUF into on-device storage
 * (OPFS) once, so later chats start instantly and work with no server.
 * ------------------------------------------------------------------ */
let precacheState = { entries: [], storage: null, served: {}, busy: null, busyDetail: '', auto: '', error: '' };
let precacheAbort = null;

/** Which models this origin carries itself (same-origin HEADs, no downloads). */
function servedHere(m) {
  const info = precacheState.served[m.id];
  return Boolean(info && info.status === 'present' && (info.bytes || 0) > 1_000_000);
}

async function refreshPrecacheState() {
  // The panel only exists in the backup build; without it there is nothing to
  // refresh and no reason to open OPFS or wake the model manager.
  if (!$('#settings-ai-precache')) return;
  try {
    const [entries, storageInfo, served] = await Promise.all([
      listPrecachedModels().catch(() => []),
      estimateModelStorage().catch(() => null),
      probeServedModels().catch(() => ({}))
    ]);
    precacheState = { ...precacheState, entries, storage: storageInfo, served: served || {} };
  } catch {}
  if (!$('#settings-overlay')?.hidden) renderPrecachePanel();
}

/**
 * Whether a key of your own is answering and the visitor has not asked to see what
 * runs behind it.
 *
 * One function rather than a condition repeated in four places, because the four
 * places are the model picker, the runtime picker, the quant picker and the
 * pre-cache list, and a key that hides three of them and not the fourth is worse
 * than one that hides none: the page still reads as being about local models.
 *
 * Asking is remembered for as long as the settings window is open and forgotten
 * when it is opened again, so the answer to "what is answering" is the first thing
 * on the page every time rather than something a previous visit left unfolded.
 */
let showLocalModelsAnyway = false;
function localModelsHidden() {
  return Boolean(byokSnapshot().selected) && !showLocalModelsAnyway;
}

function renderPrecachePanel() {
  const box = $('#settings-ai-precache');
  if (!box) return;
  // Emptied rather than only hidden. This markup is built once and rendered into,
  // so a section that is out of sight but still holding fourteen rows of model
  // names, sizes and cache states has not stopped describing local models — it
  // has only stopped being looked at.
  if (localModelsHidden()) {
    box.innerHTML = '';
    return;
  }
  const byRepo = new Map(precacheState.entries.map(e => [e.key, e]));
  const mb = b => (b > 0 ? `${Math.round(b / 1048576)} MB` : '?');
  const st = precacheState.storage;

  const rows = offeredTextModels().filter(m => m.hfGgufRepo).map(m => {
    const entry = byRepo.get(m.hfGgufRepo);
    const cached = Boolean(entry?.usable);
    const busy = precacheState.busy === m.id;
    const stateLabel = busy
      ? (precacheState.busyDetail || 'Working…')
      : cached
        ? `✅ On device · ${mb(entry.sizeBytes)} · ${entry.quant || 'GGUF'}`
        : entry?.onDisk
          ? '⚠ Cached but incomplete — re-cache it'
          : servedHere(m)
            ? `🏠 Served by this site · ${mb(precacheState.served[m.id].bytes)} · copied onto this device by itself when you are idle`
            : `⬇ Not cached · ~${m.ggufMB || '?'} MB · streamed from Hugging Face on first use`;
    return `
      <div class="waffle-precache-row ${busy ? 'is-busy' : ''}">
        <div class="waffle-precache-info">
          <strong>${m.label}</strong>
          <small>${stateLabel}</small>
        </div>
        <div class="waffle-precache-actions">
          ${busy ? '<button type="button" class="gbtn waffle-mini-btn" data-precache-stop>Stop</button>' : ''}
          <button type="button" class="gbtn waffle-mini-btn" data-precache="${m.id}" ${busy ? 'disabled' : ''}>${cached ? '↻ Re-cache' : servedHere(m) ? '🏠 Pre-cache from this site' : '⬇ Pre-cache'}</button>
          ${cached ? `<button type="button" class="gbtn waffle-mini-btn" data-precache-rm="${entry.key}" title="Delete this cached model">🗑</button>` : ''}
        </div>
      </div>`;
  }).join('');

  box.innerHTML = `
    <p class="waffle-precache-copy">
      A model this site carries itself (🏠) needs no third-party download: the kitchen copies it
      onto this device in the background while you are idle, and chats then start with no network
      at all. Anything it does not carry is streamed from Hugging Face on first use — pre-cache
      that here and it is stored on this device (OPFS) too, so it keeps working offline.
    </p>
    ${precacheState.auto ? `<p class="waffle-precache-auto">${precacheState.auto} <button type="button" class="gbtn waffle-mini-btn" id="precache-auto-stop">Stop</button></p>` : ''}
    ${precacheState.error ? `<p class="waffle-precache-error">${precacheState.error}</p>` : ''}
    ${rows}
    <div class="waffle-precache-foot">
      <span>${st ? `Device storage: ${mb(st.usageBytes)} used of ${mb(st.quotaBytes)}${st.persistent ? ' · kept' : ''}` : 'Device storage: unknown'}</span>
      <span class="waffle-precache-foot-btns">
        ${st && !st.persistent ? '<button type="button" class="gbtn waffle-mini-btn" id="precache-persist">🔒 Ask to keep</button>' : ''}
        <button type="button" class="gbtn waffle-mini-btn" id="precache-clear">🧹 Clear all cached models</button>
      </span>
    </div>
  `;

  box.querySelectorAll('[data-precache]').forEach(btn => {
    btn.addEventListener('click', () => startPrecache(btn.dataset.precache));
  });
  box.querySelector('[data-precache-stop]')?.addEventListener('click', () => {
    precacheAbort?.abort();
  });
  box.querySelector('#precache-auto-stop')?.addEventListener('click', () => {
    stopAutoPrecache('the visitor stopped it');
    precacheState = { ...precacheState, auto: '' };
    renderPrecachePanel();
  });
  box.querySelectorAll('[data-precache-rm]').forEach(btn => {
    btn.addEventListener('click', async () => {
      playPop(420);
      await removePrecachedModel(btn.dataset.precacheRm).catch(() => {});
      await refreshPrecacheState();
    });
  });
  box.querySelector('#precache-clear')?.addEventListener('click', async () => {
    playPop(380);
    await clearPrecachedModels().catch(() => {});
    await refreshPrecacheState();
  });
  box.querySelector('#precache-persist')?.addEventListener('click', async () => {
    const ok = await requestPersistentStorage();
    precacheState.error = ok ? '' : 'This browser refused to mark storage persistent; cached models may still be evicted when space is tight.';
    await refreshPrecacheState();
  });
}

async function startPrecache(modelId) {
  if (precacheState.busy) return;
  playPop(620);
  // A deliberate click outranks the background copy: two downloads of the same
  // file would only compete for bandwidth and for the on-device slot.
  stopAutoPrecache('the visitor pre-cached a model by hand');
  precacheAbort = new AbortController();
  const cfg = TEXT_MODELS.find(m => m.id === modelId);
  const fromHere = Boolean(cfg && servedHere(cfg));
  precacheState = {
    ...precacheState,
    busy: modelId,
    busyDetail: fromHere ? 'Copying this site’s file onto your device…' : 'Resolving the best quant…',
    auto: '',
    error: ''
  };
  renderPrecachePanel();
  try {
    await (fromHere ? precacheFromThisOrigin(modelId, {
      signal: precacheAbort.signal,
      onProgress: p => {
        precacheState.busyDetail = p.detail || '';
        const row = document.querySelector('.waffle-precache-row.is-busy .waffle-precache-info small');
        if (row) row.textContent = precacheState.busyDetail;
      }
    }) : precacheTextModel(modelId, {
      signal: precacheAbort.signal,
      onProgress: p => {
        precacheState.busyDetail = p.detail || '';
        const row = document.querySelector('.waffle-precache-row.is-busy .waffle-precache-info small');
        if (row) row.textContent = precacheState.busyDetail;
      }
    }));
    precacheState.error = '';
  } catch (err) {
    if (err?.name !== 'AbortError') precacheState.error = String(err?.message || err);
  } finally {
    precacheState = { ...precacheState, busy: null, busyDetail: '' };
    precacheAbort = null;
    await refreshPrecacheState();
  }
}


/* ------------------------- bring your own key ------------------------- */

/**
 * Which provider's form is open, and the model name typed into the picker.
 *
 * Panel state rather than storage: a half-filled key is not something to persist,
 * and a form that comes back filled in after a reload is a secret sitting in a
 * text field nobody is looking at.
 */
let byokFormFor = '';
let byokKeyVisible = false;

/**
 * The BYOK panel.
 *
 * Drawn as one function over a snapshot rather than as a set of incremental DOM
 * edits, because everything in it changes together: saving a key changes which
 * models can be picked, picking a model changes the line that says what is
 * answering, and a failed fetch changes the note under the button that caused it.
 */
function renderByokPanel() {
  const host = $('#settings-byok');
  if (!host) return;
  const snap = byokSnapshot();

  const whenFetched = stamp => {
    if (!stamp) return 'no model list yet';
    const mins = Math.round((Date.now() - stamp) / 60000);
    if (mins < 1) return 'list fetched just now';
    if (mins < 60) return `list fetched ${mins} min ago`;
    if (mins < 1440) return `list fetched ${Math.round(mins / 60)} h ago`;
    return `list fetched ${Math.round(mins / 1440)} d ago`;
  };

  const row = e => {
    const rowPreset = snap.providers.find(p => p.id === e.providerId);
    return `
      <div class="waffle-byok-row ${e.usable ? '' : 'is-incomplete'}">
        <div class="waffle-byok-row-head">
          <strong>${esc(e.nickname || e.label)}</strong>
          ${e.nickname ? `<span class="waffle-byok-alias">(${esc(e.label)})</span>` : ''}
          <code class="waffle-byok-key" title="Stored in this browser only">${esc(e.apiKeyMasked || 'no key saved')}</code>
        </div>
        <div class="waffle-byok-row-sub">
          <code>${esc(e.baseUrl || 'no endpoint')}</code> · ${e.models.length} model${e.models.length === 1 ? '' : 's'} · ${esc(whenFetched(e.modelsFetchedAt))}
        </div>
        ${e.usable ? '' : '<p class="waffle-byok-warn">Incomplete — an endpoint and a key are both needed before this can answer.</p>'}
        <div class="waffle-byok-btns">
          <button type="button" class="gbtn gbtn-mini" data-byok-fetch="${esc(e.providerId)}" ${e.usable ? '' : 'disabled'} title="Ask this provider which models it serves">⟳ Fetch models</button>
          <button type="button" class="gbtn gbtn-mini" data-byok-edit="${esc(e.providerId)}" title="Change the endpoint, the name, or the key">✎ Edit</button>
          <button type="button" class="gbtn gbtn-mini waffle-byok-danger" data-byok-remove="${esc(e.providerId)}" title="Delete the key from this browser">🗑 Remove</button>
        </div>
        ${e.models.length ? `
          <div class="waffle-byok-models">
            ${e.models.map(m => {
              const chipModelId = byokIdFor(e.providerId, m);
              const isPicked = snap.selectedModel === chipModelId;
              return `<button type="button" class="gbtn gbtn-chip waffle-byok-model ${isPicked ? 'selected' : ''}" data-byok-use="${esc(chipModelId)}" aria-pressed="${isPicked}" title="${isPicked ? 'This is what answers now' : 'Answer with this model'}">${esc(m)}</button>`;
            }).join('')}
          </div>` : ''}
        <div class="waffle-byok-models waffle-byok-models-manual">
          <input class="gfield-input" type="text" data-byok-model-typed="${esc(e.providerId)}" placeholder="or type a model name this provider serves" maxlength="120" aria-label="Model name for ${esc(e.label)}">
          <button type="button" class="gbtn gbtn-mini" data-byok-use-typed="${esc(e.providerId)}">Use it</button>
        </div>
        ${rowPreset?.note ? `<p class="waffle-byok-note">${esc(rowPreset.note)}</p>` : ''}
      </div>`;
  };

  const formFor = byokFormFor ? snap.providers.find(p => p.id === byokFormFor) : null;
  const editing = formFor ? (snap.entries.find(e => e.providerId === formFor.id) || null) : null;
  // A named provider's address is fixed (1.4.10): the field is drawn locked
  // with the preset's own address in it, and the store refuses any other
  // value on the way in besides. Only "Any OpenAI-compatible endpoint" and
  // LM Studio on this device — the two addresses that are the visitor's to
  // choose — leave the field editable.
  const baseLocked = Boolean(formFor && !byokBaseUrlEditable(formFor));
  const notYetAdded = snap.providers.filter(p => !snap.entries.some(e => e.providerId === p.id));

  host.innerHTML = `
    <p class="waffle-byok-lede">
      Waffle AI runs its own models on your device, and that stays the default: no
      account, no key, no bill. This is the other door — paste a key for a provider
      you already have and the same chat, the same CodeHub error helper and the same
      writing tools ask that provider instead. It goes to the front of the fallback
      chain, not in place of it, so if your key runs out or the host is down the
      models on this device still answer behind it.
    </p>
    <p class="waffle-byok-honesty">
      <strong>Where your key goes.</strong> Into this browser's storage, in plain
      text, and from there only to the endpoint you name. Never to this project —
      there is no server here to send it to, this is a static site. Clearing site
      data removes it, and anybody else using this browser profile can read it, so
      this is not the place for a key you cannot afford to rotate. It is never
      written to a log or an error message, and there is deliberately no export: the
      chat and agent files you can download hold no keys, because a JSON file on a
      disk is where a key goes to leak.
    </p>

    <div class="waffle-byok-now">
      ${snap.selected
        ? `<span>Answering with <strong>${esc(snap.selected.label)}</strong>, on your key.</span>
           <button type="button" class="gbtn gbtn-mini" data-byok-off title="Hand the kitchen back to its own models">Use this device's models</button>`
        : `<span>Answering with <strong>${esc(snap.fallbackLabel)}</strong>, on this device.</span>`}
    </div>

    ${snap.entries.length ? `<div class="waffle-byok-rows">${snap.entries.map(row).join('')}</div>` : ''}

    ${formFor ? `
      <div class="waffle-byok-form">
        <strong>${editing ? 'Edit' : 'Add'} ${esc(formFor.label)}</strong>
        <label class="gfield">
          <span class="gfield-label">Endpoint</span>
          <span class="gfield-tray">
            <input class="gfield-input" type="text" id="byok-base" value="${esc(baseLocked ? formFor.baseUrl : (editing?.baseUrl || formFor.baseUrl || ''))}" placeholder="https://api.example.com/v1" autocomplete="off" spellcheck="false" ${baseLocked ? 'disabled aria-describedby="byok-base-lock-note"' : ''}>
          </span>
        </label>
        ${baseLocked ? `<p class="waffle-byok-note" id="byok-base-lock-note">${esc(formFor.label)}'s address is set by the provider and cannot be edited here, so a key is never pointed somewhere its label does not name. For a different address, choose "Any OpenAI-compatible endpoint" or "LM Studio on this device".</p>` : ''}
        <label class="gfield">
          <span class="gfield-label">API key ${editing?.hasKey ? '<span class="waffle-byok-kept">(saved — leave blank to keep it)</span>' : ''}</span>
          <span class="gfield-tray waffle-byok-keytray">
            <input class="gfield-input" type="${byokKeyVisible ? 'text' : 'password'}" id="byok-key" placeholder="${editing?.hasKey ? '••••••••••••' : 'paste your key'}" autocomplete="off" spellcheck="false">
            <button type="button" class="gbtn gbtn-mini" id="byok-show" title="${byokKeyVisible ? 'Hide it' : 'Show what you pasted'}">${byokKeyVisible ? '🙈' : '👁'}</button>
          </span>
        </label>
        <label class="gfield">
          <span class="gfield-label">A name for it <span class="waffle-byok-kept">(optional)</span></span>
          <span class="gfield-tray">
            <input class="gfield-input" type="text" id="byok-nick" value="${esc(editing?.nickname || '')}" placeholder="Work key" maxlength="40" autocomplete="off">
          </span>
        </label>
        ${formFor.note ? `<p class="waffle-byok-note">${esc(formFor.note)}</p>` : ''}
        ${formFor.home ? `<p class="waffle-byok-note">Keys come from <a href="${esc(formFor.home)}" target="_blank" rel="noopener noreferrer">${esc(formFor.home.replace(/^https?:\/\//, ''))}</a>.</p>` : ''}
        <div class="waffle-byok-btns">
          <button type="button" class="gbtn gbtn-primary gbtn-mini" id="byok-save">Save key</button>
          <button type="button" class="gbtn gbtn-mini" id="byok-cancel">Cancel</button>
        </div>
        <p class="waffle-byok-reason" id="byok-reason" hidden></p>
      </div>` : `
      <div class="waffle-byok-add">
        <span class="waffle-byok-add-label">Add a provider</span>
        <div class="waffle-byok-btns">
          ${notYetAdded.map(p => `<button type="button" class="gbtn gbtn-chip" data-byok-add="${esc(p.id)}" title="${esc(p.baseUrl || 'type the endpoint in')}">${esc(p.label)}</button>`).join('')}
        </div>
      </div>`}
  `;

  // --- wiring -------------------------------------------------------------
  const say = (text, bad = true) => {
    const el = host.querySelector('#byok-reason');
    if (!el) { if (bad) alert(text); return; }
    el.textContent = text;
    el.hidden = !text;
    el.classList.toggle('is-bad', bad);
  };

  host.querySelectorAll('[data-byok-add]').forEach(btn => {
    btn.addEventListener('click', () => { byokFormFor = btn.dataset.byokAdd; byokKeyVisible = false; playPop(600); renderSettingsModal(); });
  });
  host.querySelectorAll('[data-byok-edit]').forEach(btn => {
    btn.addEventListener('click', () => { byokFormFor = btn.dataset.byokEdit; byokKeyVisible = false; playPop(600); renderSettingsModal(); });
  });
  host.querySelector('#byok-cancel')?.addEventListener('click', () => { byokFormFor = ''; playPop(420); renderSettingsModal(); });
  host.querySelector('#byok-show')?.addEventListener('click', () => {
    // Showing a key you just pasted is a real need — a typo in a password field is
    // invisible — and it is why this is a toggle rather than a plain text input.
    //
    // It flips the field in place instead of re-rendering the panel. Re-rendering
    // rebuilds the form from what is saved, and a key typed into a form that has not
    // been saved yet is not saved, so a re-render here threw away the thing the
    // person was looking at. One attribute and one label is all this needs.
    const keyField = host.querySelector('#byok-key');
    if (!keyField) return;
    byokKeyVisible = !byokKeyVisible;
    const caret = keyField.selectionStart;
    keyField.type = byokKeyVisible ? 'text' : 'password';
    const eye = host.querySelector('#byok-show');
    if (eye) {
      eye.textContent = byokKeyVisible ? '🙈' : '👁';
      eye.title = byokKeyVisible ? 'Hide it' : 'Show what you pasted';
    }
    keyField.focus();
    if (caret !== null) { try { keyField.setSelectionRange(caret, caret); } catch { /* nothing to place */ } }
  });

  host.querySelector('#byok-save')?.addEventListener('click', () => {
    const endpointDraft = host.querySelector('#byok-base')?.value ?? '';
    const pastedKey = host.querySelector('#byok-key')?.value ?? '';
    const nicknameDraft = host.querySelector('#byok-nick')?.value ?? '';
    const result = byokSaveEntry({ providerId: byokFormFor, baseUrl: endpointDraft, apiKey: pastedKey, nickname: nicknameDraft });
    if (!result.ok) { say(result.reason); playPop(300); return; }
    byokFormFor = '';
    byokKeyVisible = false;
    playSparkle();
    renderSettingsModal();
  });

  host.querySelectorAll('[data-byok-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const whichProvider = btn.dataset.byokRemove;
      const savedEntry = snap.entries.find(e => e.providerId === whichProvider);
      const whoseKey = savedEntry?.nickname || savedEntry?.label || whichProvider;
      const answeringWithIt = snap.selected && snap.selected.providerId === whichProvider;
      if (!confirm(`Delete the ${whoseKey} key from this browser?${answeringWithIt ? ` ${snap.selected.label} is answering right now, so the models on this device take over.` : ''}`)) return;
      const result = byokRemoveEntry(whichProvider);
      if (!result.ok) { alert(result.reason); return; }
      playPop(360);
      renderSettingsModal();
    });
  });

  host.querySelectorAll('[data-byok-use]').forEach(btn => {
    btn.addEventListener('click', () => {
      const result = byokSelectModel(btn.dataset.byokUse);
      if (!result.ok) { alert(result.reason); return; }
      playSparkle();
      renderSettingsModal();
    });
  });

  host.querySelector('[data-byok-off]')?.addEventListener('click', () => {
    byokSelectModel('');
    playPop(520);
    renderSettingsModal();
  });

  host.querySelectorAll('[data-byok-use-typed]').forEach(btn => {
    btn.addEventListener('click', () => {
      const whichProvider = btn.dataset.byokUseTyped;
      const typedField = host.querySelector(`[data-byok-model-typed="${whichProvider}"]`);
      const typedModel = String(typedField?.value || '').trim();
      if (!typedModel) { typedField?.focus(); return; }
      const result = byokSelectModel(byokIdFor(whichProvider, typedModel));
      if (!result.ok) { alert(result.reason); return; }
      playSparkle();
      renderSettingsModal();
    });
  });

  host.querySelectorAll('[data-byok-fetch]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const whichProvider = btn.dataset.byokFetch;
      // Held here rather than looked up again: the panel is replaced by the
      // re-render below, so the button that was pressed is not the one in the DOM
      // by the time the provider answers.
      btn.disabled = true;
      btn.textContent = '⟳ Asking…';
      const result = await byokFetchModels(whichProvider);
      if (!result.ok) {
        alert(`${result.reason}${result.hint ? `\n\n${result.hint}` : ''}`);
        btn.disabled = false;
        btn.textContent = '⟳ Fetch models';
        return;
      }
      if (result.reason) alert(result.reason);
      playSparkle();
      renderSettingsModal();
    });
  });
}

function renderSettingsModal() {
  syncSoundUI();
  syncPotatoUI();
  // The heading goes with the section. A label reading "Quantization / File Size"
  // above an empty box still tells a visitor that this page is about downloading
  // weights, which is the thing the key made irrelevant. `[hidden]` is enough on
  // its own here: the stylesheet says `display: none !important` for the attribute,
  // which outranks the flex these sections are laid out with.
  const hideLocal = localModelsHidden();
  for (const n of document.querySelectorAll('#settings-ai-section [data-local-only]')) n.hidden = hideLocal;

  // This box is the one that is not merely out of date while a key answers, it is
  // wrong. "Waffle AI runs entirely on this device" and "Nothing you type is
  // uploaded" are both true of the local models and both false of a prompt sent to
  // a provider over the network on a key the visitor pasted in, and a privacy
  // claim that has quietly stopped applying is worse than a stale model size. So
  // the heading, the sentence and the button that opens the long local-AI warning
  // are all replaced rather than hidden, and put back when there is no key.
  const boxHead = $('#settings-ai-box-head');
  const boxCopy = $('#settings-ai-box-copy');
  if (boxHead && boxCopy) {
    const key = byokSnapshot().selected;
    boxHead.textContent = hideLocal ? '\u{1F511} Your key' : '\u26a0 Local AI';
    boxCopy.textContent = hideLocal
      ? `${key.label} answers on a key you saved in this browser. Your prompt and its answer go to that provider over the network; they are not kept here and the models on this device are not being used.`
      : AI_WARNING_SHORT;
    $('#settings-device-pill').hidden = hideLocal;
    $('#settings-ai-warning-open').hidden = hideLocal;
  }

  // The fallback order names runtimes rather than models, but it is the same
  // question — what happens on this device if the key does not answer — so it
  // goes behind the same button as the other three. Marked from here rather than
  // in the markup: a test pins the label and the wrap as adjacent siblings with
  // nothing between them, to prove the section survived the backup build split.
  const fbWrap = $('#settings-fallback-wrap');
  if (fbWrap) {
    fbWrap.hidden = hideLocal;
    const fbLabel = fbWrap.previousElementSibling;
    if (fbLabel?.classList.contains('settings-sub-label')) fbLabel.hidden = hideLocal;
  }
  // The second engine's row follows the fallback row's rule: both are controls over what
  // runs on this device, and a page about somebody's own key should not turn back into a
  // page about local runtimes one row at a time. Drawn only in the backup kitchen, so in
  // the public one this finds nothing and does nothing.
  const wgField = $('#settings-webgllm-field');
  if (wgField) {
    wgField.hidden = hideLocal;
    const wgLabel = wgField.previousElementSibling;
    if (wgLabel?.classList.contains('settings-sub-label')) wgLabel.hidden = hideLocal;
  }
  const themeList = $('#settings-theme-list');
  if (themeList) {
    themeList.innerHTML = KITCHEN_THEMES.map(t => `
      <button type="button" class="gbtn gtab ${t.id === kitchenTheme ? 'is-active' : ''}" data-pick-theme="${t.id}">
        <span>${esc(t.label)}</span>
      </button>
    `).join('');
    themeList.querySelectorAll('[data-pick-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        kitchenTheme = btn.dataset.pickTheme;
        document.documentElement.dataset.kitchenTheme = kitchenTheme;
        applyCustomTheme(document, kitchenTheme === CUSTOM_THEME_ID ? savedCustomTheme : null);
        storage.set('bite-kitchen-theme', kitchenTheme);
        playSparkle();
        renderSettingsModal();
      });
    });
  }
  const customName = $('#custom-theme-name');
  if (customName) {
    customName.value = savedCustomTheme && savedCustomTheme.name !== 'My Theme' ? savedCustomTheme.name : '';
    // The six colour fields are the kitchen's own pickers — swatch row plus
    // a hex box, the same component the art tools use. Settings does not get
    // the browser's native colour dialog while every tool in the kitchen is
    // banned from it. Each picker is built once into its mount div (the
    // markup is built with the settings card); only the values refresh per
    // render, from the saved theme — so reopening Settings shows the theme
    // you saved, ready to edit, not a blank form.
    document.querySelectorAll('.custom-theme-picker').forEach(mount => {
      const field = CUSTOM_THEME_FIELDS.find(f => f.key === mount.dataset.themeVar);
      if (!field) return;
      const wanted = savedCustomTheme?.colors[field.key] || field.fallback;
      if (!mount.__picker) {
        mount.__picker = gameColorPicker(field.label, wanted, () => {});
        mount.append(mount.__picker.el);
      } else {
        mount.__picker.value = wanted;
      }
    });
    // Say which job the mixer is doing: editing the saved theme, or making
    // a new one. Without this the form read as create-once-only — name it,
    // save it, and never obviously touch it again.
    const mixerLabel = $('#settings-custom-theme .gfield-label');
    if (mixerLabel) mixerLabel.textContent = savedCustomTheme
      ? `Make Your Own Theme — editing ${savedCustomTheme.name}`
      : 'Make Your Own Theme';
    const saveBtn = $('#custom-theme-save');
    if (saveBtn) saveBtn.textContent = savedCustomTheme ? 'Save changes & wear it' : 'Save & wear it';
    // Wired once: the builder's markup is built with the settings card and
    // only its values are refreshed per render, so a listener added per
    // render would save the theme once per visit to Settings.
    if (!customName.dataset.wired) {
      customName.dataset.wired = '1';
      $('#custom-theme-save')?.addEventListener('click', () => {
        const themeColors = {};
        document.querySelectorAll('.custom-theme-picker').forEach(mount => {
          const field = CUSTOM_THEME_FIELDS.find(f => f.key === mount.dataset.themeVar);
          themeColors[mount.dataset.themeVar] = mount.__picker?.value || field?.fallback || '#eccd8f';
        });
        savedCustomTheme = sanitizeCustomTheme({ name: customName.value, colors: themeColors });
        storage.set(CUSTOM_THEME_KEY, savedCustomTheme);
        const existing = KITCHEN_THEMES.find(t => t.id === CUSTOM_THEME_ID);
        if (existing) existing.label = customThemeLabel(savedCustomTheme);
        else KITCHEN_THEMES.push({ id: CUSTOM_THEME_ID, label: customThemeLabel(savedCustomTheme) });
        kitchenTheme = CUSTOM_THEME_ID;
        document.documentElement.dataset.kitchenTheme = kitchenTheme;
        applyCustomTheme(document, savedCustomTheme);
        storage.set('bite-kitchen-theme', kitchenTheme);
        playSparkle();
        toast('Your theme is on');
        renderSettingsModal();
      });
      $('#custom-theme-reset')?.addEventListener('click', () => {
        savedCustomTheme = null;
        storage.set(CUSTOM_THEME_KEY, null);
        applyCustomTheme(document, null);
        const at = KITCHEN_THEMES.findIndex(t => t.id === CUSTOM_THEME_ID);
        if (at >= 0) KITCHEN_THEMES.splice(at, 1);
        kitchenTheme = 'butter';
        document.documentElement.dataset.kitchenTheme = kitchenTheme;
        storage.set('bite-kitchen-theme', kitchenTheme);
        playSparkle();
        renderSettingsModal();
      });
    }
  }
  const list = $('#settings-lang-list');
  if (list) {
    const cur = getAppLanguage();
    list.innerHTML = APP_LANGUAGES.map(l => `
      <button type="button" class="gbtn gtab ${l.name === cur ? 'is-active' : ''}" data-pick-lang="${esc(l.name)}" data-no-i18n>
        <span>${esc(l.native)}</span>
      </button>
    `).join('');
    list.querySelectorAll('[data-pick-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.pickLang;
        playPop(620);
        setAppLanguage(lang);
        renderSettingsModal();
      });
    });
  }

  const textList = $('#settings-ai-text-list');
  if (textList) {
    const curText = getSelectedTextModel();
    // Which of these is picked is not the same question as which one answers,
    // once a key of your own is saved. This list used to be the only thing on the
    // screen naming a model, so it read as the answer to both: a visitor who had
    // pasted a key and chosen a model on it looked up and saw one of these
    // highlighted, and reasonably concluded the kitchen had ignored the key and
    // gone back to its own models. It had not — the key is first in the chain and
    // these run behind it — but nothing here said so.
    //
    // So while a key answers, none of them is drawn at all. Not greyed out and not
    // pushed below the fold: a grid of fourteen open models with their sizes, their
    // quants and their download states is a page about local models, and one line
    // saying "these run behind your key" does not undo that. What is here instead is
    // the model on the key and one button, and pressing the button draws the
    // fallbacks — because they are still the fallbacks, and hiding them so
    // thoroughly that nobody could choose one would be a different mistake.
    const keyAnswering = byokSnapshot().selected;
    // Read beside the question it answers rather than in the BYOK panel below,
    // because this is where the confusion is: a visitor who has handed the kitchen
    // back to its own models is looking at a list of models, and the way to undo that
    // should be in front of them and not in another section.
    const keyReturnable = byokSnapshot().lastSelectedLabel;
    if (localModelsHidden()) {
      textList.innerHTML = `
        <p class="waffle-device-detail" style="display:block">\u{1F511} <strong>${esc(keyAnswering.label)}</strong> answers on your key. Nothing on this device is being asked, and nothing here needs downloading.</p>
        <button type="button" class="gbtn gbtn-mini" id="settings-show-local-models">Show what runs if the key does not answer</button>
        <button type="button" class="gbtn gbtn-mini" id="settings-use-device-models" title="The key stays saved in this browser. This only decides which of the two answers.">Answer on this device instead</button>`;
      textList.querySelector('#settings-show-local-models')?.addEventListener('click', () => {
        showLocalModelsAnyway = true;
        playPop(600);
        renderSettingsModal();
      });
      textList.querySelector('#settings-use-device-models')?.addEventListener('click', () => {
        byokSelectModel('');
        playPop(520);
        renderSettingsModal();
      });
    } else {
      // No picker. The twelve models this repository has verified are a catalogue —
      // what a deploy prices, what the pre-cache panel below can put on this device,
      // and what the runtime falls back to — and nothing in Settings draws them as
      // buttons any more. A list of models written down here is out of date the week
      // after it is written, and a button for a model this browser has not got is a
      // button whose first press is a download nobody asked for.
      //
      // What replaces it is one line naming the model that answers and one door into
      // the search, which lives in Waffle AI: choosing a model is part of talking to
      // it, and a second search box here would be a second place that can disagree
      // about what picking a model does.
      const currentRow = menuTextModels().find(m => m.id === curText) || null;
      const currentLine = `<p class="waffle-device-detail" style="display:block">\u{1F916} Answering with <strong>${esc(currentRow?.label ?? 'a model this kitchen does not recognise')}</strong>${currentRow ? ` (${esc(currentRow.badge)})` : ''}.</p>`;
      // The paste box stays, and so does this: the two are not the same thing. The
      // search finds a repository id; the box takes one you already have, or a link
      // straight to a file nobody published to the host at all.
      const searchBox = `
        <div class="waffle-device-detail ai-shop" style="display:block;margin-top:10px">
          <strong>AI models — search Hugging Face</strong>
          <p style="margin:4px 0 6px">Every GGUF model Hugging Face lists, most-downloaded first: text models to chat with and image models to draw with, and nothing else the host carries. A repository that publishes safetensors is not offered, because the loaders here cannot read it. The search is in Waffle AI, on the \u{1F916} button, because that is where a model is used — and a model that does not work has a report button beside it, carrying this device and these words.</p>
          <button type="button" class="gbtn gbtn-mini" id="settings-open-model-search" title="Opens Waffle AI and its model search">\u{1F50E} Search for a model in Waffle AI</button>
        </div>`;
      const pasted = getCustomTextModel();
      // The box says what it accepts and what happens to it, because "paste a model
      // id" is not an instruction anybody can follow from a label alone: there are two
      // shapes, and only one of them goes looking for a quant.
      const pasteBox = `
        <div class="waffle-device-detail" style="display:block;margin-top:10px">
          <strong>Add a model of your own to this list</strong>
          <p style="margin:4px 0 6px">A Hugging Face GGUF repository id — <code>bartowski/Llama-3.2-1B-Instruct-GGUF</code> — or an https link straight to a <code>.gguf</code> file. A repository is read for the quants this kitchen prefers; a link is loaded exactly as it is. It runs in your browser through WLlama, it is stored in this browser only, and nothing here knows its size until it loads.</p>
          <div class="waffle-byok-models waffle-byok-models-manual">
            <input class="gfield-input" type="text" id="settings-custom-gguf" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" maxlength="300"
              placeholder="${pasted ? esc(pasted.hfGgufRepo || pasted.ggufUrl || '') : 'owner/model-GGUF  or  https://…/model.gguf'}"
              value="${pasted ? esc(pasted.hfGgufRepo || pasted.ggufUrl || '') : ''}" aria-label="A GGUF repository id or link of your own">
            <button type="button" class="gbtn gbtn-mini" id="settings-custom-gguf-save">${pasted ? 'Change it' : 'Add it'}</button>
            ${pasted ? '<button type="button" class="gbtn gbtn-mini" id="settings-custom-gguf-clear">Remove it</button>' : ''}
          </div>
          <p class="waffle-device-detail" id="settings-custom-gguf-note" style="display:block;margin:4px 0 0"${pasted ? '' : ' hidden'}>${pasted ? esc(pasted.desc) : ''}</p>
        </div>`;
      // The switch back, drawn only when there is something to switch back to: a
      // key saved and a model that was answering on it. It is the same call the BYOK
      // panel's own button makes, so the two cannot disagree about what "back" means.
      const returnBox = !keyAnswering && keyReturnable
        ? `<button type="button" class="gbtn gbtn-mini" id="settings-use-key-again" title="Nothing was deleted. This puts the saved key back in charge.">Answer with <strong>${esc(keyReturnable)}</strong> again</button>`
        : '';
      // While a key answers, the line naming a model on this device is not drawn: a
      // page about your key should not turn back into a page about local models one
      // line at a time, which is the mistake the disclosure above exists to prevent.
      textList.innerHTML = keyAnswering
        ? `<p class="waffle-device-detail" style="display:block">\u{1F511} <strong>${esc(keyAnswering.label)}</strong> is answering on your key. Anything on this device will run behind it, and take over if the key does not answer.</p>${searchBox}${pasteBox}
           <button type="button" class="gbtn gbtn-mini" id="settings-hide-local-models">Hide them again</button>`
        : `${returnBox}${currentLine}${searchBox}${pasteBox}`;
      textList.querySelector('#settings-open-model-search')?.addEventListener('click', () => {
        playPop(620);
        $('#settings-overlay').hidden = true;
        window.dispatchEvent(new CustomEvent('bite-open-model-search', { detail: { kind: 'text' } }));
      });
      textList.querySelector('#settings-hide-local-models')?.addEventListener('click', () => {
        showLocalModelsAnyway = false;
        playPop(600);
        renderSettingsModal();
      });
      // The note is written in place rather than in an alert: a refusal here is a
      // sentence about the shape of what was pasted, and an alert for a typo in a
      // text box is a heavier thing than the mistake.
      const ggufField = textList.querySelector('#settings-custom-gguf');
      const ggufNote = textList.querySelector('#settings-custom-gguf-note');
      const sayGguf = text => {
        if (!ggufNote) return;
        ggufNote.textContent = text;
        ggufNote.hidden = !text;
      };
      textList.querySelector('#settings-custom-gguf-save')?.addEventListener('click', () => {
        const result = setCustomTextModel(ggufField?.value ?? '');
        if (!result.ok) { sayGguf(result.reason); playPop(300); ggufField?.focus(); return; }
        // Selected as well as saved. Adding a model and then having to find it in a
        // list of thirteen to press it again is two steps for one intention, and the
        // row that was just typed is unambiguously the one meant.
        setSelectedTextModel(result.model.id);
        playSparkle();
        renderSettingsModal();
      });
      ggufField?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); textList.querySelector('#settings-custom-gguf-save')?.click(); }
      });
      textList.querySelector('#settings-use-key-again')?.addEventListener('click', () => {
        const result = byokSelectLast();
        // `alert`, matching the other BYOK handlers in this function. `say()` belongs
        // to the panel below and is not in scope here, so using it would have thrown on
        // the press — a switch that fails only when somebody presses it.
        if (!result.ok) { alert(result.reason); playPop(300); return; }
        playSparkle();
        renderSettingsModal();
      });
      textList.querySelector('#settings-custom-gguf-clear')?.addEventListener('click', () => {
        clearCustomTextModel();
        playPop(520);
        renderSettingsModal();
      });
    }
  }

  renderByokPanel();

  const imgList = $('#settings-ai-image-list');
  if (imgList) {
    // No picker here either. The three rows in IMAGE_MODELS are one engine in three
    // shapes for three devices, and `autoImageMode()` already chooses the shape for
    // this device, so a menu of them was a menu of the same model three times. What a
    // person chooses is a repository, in the Waffle AI search; what this line owes
    // them is which one is chosen, and the one fact about this device that decides
    // whether it can run at all.
    const curImg = getSelectedImageModel();
    const imgRow = resolveImageModel(curImg);
    const webgpuNote = settingsImageCaps.hasWebGPU ? '' : ` ${IMAGE_GEN_NO_WEBGPU}`;
    const smartOn = getSmartPromptEnabled();
    const memOn = getMemoryEnabled();
    imgList.innerHTML = `
      <p class="waffle-device-detail" style="display:block">\u{1F3A8} Drawing with <strong>${esc(imgRow.name)}</strong> — ${esc(imgRow.badge)}.${esc(webgpuNote)}</p>
      <button type="button" class="gbtn gbtn-mini" id="settings-open-image-search" title="Opens Waffle AI and its search for image models">\u{1F50E} Search for an image model in Waffle AI</button>
      <button type="button" class="gbtn waffle-model-pill ${smartOn ? 'selected' : ''}" id="settings-smart-prompt">
        <strong>✨ Smart Prompt: ${smartOn ? 'ON' : 'OFF'}</strong>
        <small>Expand short image prompts</small>
      </button>
      <button type="button" class="gbtn waffle-model-pill ${memOn ? 'selected' : ''}" id="settings-webgllm-memory">
        <strong>🧠 Local memory (open models): ${memOn ? 'ON' : 'OFF'}</strong>
        <small>Stays on this device. ${countMemories()} remembered</small>
      </button>
      <button type="button" class="gbtn waffle-model-pill" id="settings-memory-forget" title="Delete every remembered fact about you from this browser">
        <strong>🗑️ Forget everything remembered</strong>
        <small>One click — nothing is kept, the switch stays as set</small>
      </button>
      <button type="button" class="gbtn waffle-model-pill" id="settings-img-cache-clear" title="Delete the image weights this browser streamed, and give the storage back">
        <strong>🧹 Clear cached image weights</strong>
        <small id="settings-img-cache-note">Checking…</small>
      </button>
    `;
    imgList.querySelector('#settings-open-image-search')?.addEventListener('click', () => {
      playPop(620);
      $('#settings-overlay').hidden = true;
      window.dispatchEvent(new CustomEvent('bite-open-model-search', { detail: { kind: 'image' } }));
    });
    imgList.querySelector('#settings-webgllm-memory')?.addEventListener('click', () => {
      setMemoryEnabled(!memOn);
      playPop(600);
      renderSettingsModal();
    });
    imgList.querySelector('#settings-memory-forget')?.addEventListener('click', () => {
      forgetAllMemories();
      playPop(460);
      renderSettingsModal();
    });
    imgList.querySelector('#settings-smart-prompt')?.addEventListener('click', () => {
      setSmartPromptEnabled(!smartOn);
      playPop(600);
      renderSettingsModal();
    });
    // The listener gets an event, not the button, so the button is held here —
    // it is disabled for the length of the delete and the note it owns reports
    // what came back.
    const cacheBtn = imgList.querySelector('#settings-img-cache-clear');
    cacheBtn?.addEventListener('click', async () => {
      const note = $('#settings-img-cache-note');
      if (note) note.textContent = 'Clearing…';
      if (cacheBtn) cacheBtn.disabled = true;
      const { freed } = await clearImageModelCache();
      playPop(460);
      if (cacheBtn) cacheBtn.disabled = false;
      refreshDeviceFacts(true);
      const done = $('#settings-img-cache-note');
      if (done) {
        done.textContent = freed
          ? `Freed ${(freed / 1024 ** 3).toFixed(1)} GB — the next /imagine streams them again`
          : 'Nothing was cached to clear';
      }
    });
    paintImageCacheNote();
  }

  const execList = $('#settings-ai-exec-list');
  if (execList && localModelsHidden()) {
    execList.innerHTML = '';
  } else if (execList) {
    const curExec = getSelectedExecutionMode();
    execList.innerHTML = EXECUTION_MODES.map(m => `
      <button type="button" class="gbtn waffle-model-pill ${curExec === m.id ? 'selected' : ''}" data-set-exec="${esc(m.id)}" title="${esc(m.desc)}">
        <strong>${esc(m.label)}</strong>
        <small>${esc(m.desc)}</small>
      </button>
    `).join('');
    execList.querySelectorAll('[data-set-exec]').forEach(btn => {
      btn.addEventListener('click', () => {
        setSelectedExecutionMode(btn.dataset.setExec);
        playPop(640);
        renderSettingsModal();
      });
    });
  }

  const quantList = $('#settings-ai-quant-list');
  if (quantList && localModelsHidden()) {
    quantList.innerHTML = '';
  } else if (quantList) {
    const curQuant = getSelectedQuantPreset();
    quantList.innerHTML = QUANT_PRESETS.map(q => `
      <button type="button" class="gbtn waffle-model-pill ${curQuant === q.id ? 'selected' : ''}" data-set-quant="${esc(q.id)}" title="${esc(q.desc)}">
        <strong>${esc(q.label)}</strong>
        <small>${esc(q.desc)}</small>
      </button>
    `).join('');
    quantList.querySelectorAll('[data-set-quant]').forEach(btn => {
      btn.addEventListener('click', () => {
        setSelectedQuantPreset(btn.dataset.setQuant);
        playPop(640);
        renderSettingsModal();
      });
    });
  }

  renderPrecachePanel();

  const tempWrap = $('#settings-temp-wrap');
  if (tempWrap) {
    const curTemp = getAiTemperature();
    if (!isTempUnlocked()) {
      tempWrap.innerHTML = `
        <div class="settings-temp-locked">
          <span>Current: <strong>${curTemp.toFixed(2)}</strong> (Balanced Default)</span>
          <button type="button" class="gbtn" id="settings-unlock-temp">🔓 Unlock Temperature Control (Experienced Users Only)</button>
        </div>
      `;
      tempWrap.querySelector('#settings-unlock-temp')?.addEventListener('click', () => {
        playPop(520);
        $('#exp-warning-overlay').hidden = false;
      });
    } else {
      tempWrap.innerHTML = `<div class="settings-temp-controls"></div>`;
      const box = tempWrap.querySelector('.settings-temp-controls');
      const slider = gameSlider({
        label: 'Temperature',
        min: 0,
        max: 1.5,
        step: 0.05,
        value: curTemp,
        format: v => `${v.toFixed(2)}${v <= 0.3 ? ' · Precise' : v <= 0.85 ? ' · Balanced' : ' · Creative'}`,
        onChange: v => setAiTemperature(v)
      });
      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.className = 'gbtn gbtn-chip';
      lockBtn.textContent = '🔒 Reset & Lock (0.70)';
      lockBtn.addEventListener('click', () => {
        setAiTemperature(0.7);
        setTempUnlocked(false);
        playPop(460);
        renderSettingsModal();
      });
      box.append(slider.el, lockBtn);
    }
  }

  // The rest of the experienced-user row, and the fallback order. Both are drawn
  // whether or not they are unlocked, because a locked control still has to say
  // what it is and what it is doing — "Off" and "Locked" are different facts and
  // a visitor who cannot tell them apart cannot tell whether a setting of theirs
  // is in force.
  renderPowerControls();
  renderFallbackOrder();

  // Both probes only feed the AI panel, so skip them entirely while AI is paused.
  // It asked the build flag until 1.2, which meant the public kitchen never ran
  // them — and the panel they feed is rendered there now.
  if (isWaffleAiLocked()) return;

  refreshDeviceFacts(true);
  detectImageCapabilities().then(caps => {
    const changed = caps.hasWebGPU !== settingsImageCaps.hasWebGPU;
    settingsImageCaps = caps;
    if (changed && !$('#settings-overlay').hidden) renderSettingsModal();
    paintDeviceFacts(deviceFactsCache);
  }).catch(() => {});
}

/**
 * Where a control starts the first time somebody switches it on.
 *
 * These are *not* defaults, and the difference is the whole design: a control
 * that is Off sends no parameter at all, so an untouched row leaves the request
 * exactly as it was before the row existed. These numbers are only what a first
 * tap fills the slider with, picked to be the conventional starting point for
 * each one rather than anything measured here.
 */
const SAMPLING_START = {
  topP: 0.95,
  topK: 40,
  minP: 0.05,
  repeatPenalty: 1.1,
  seed: 1234,
  replyTokens: 380,
  // Every row in SAMPLING_CONTROLS must appear here. Pressing a toggle that is Off asks for
  // SAMPLING_START[field], and a field missing from this object hands setAiSamplingField an
  // undefined, which it reads as "turn it off" and stores an empty preference. So the button
  // re-renders to Off, and the row cannot be switched on at all. The context window was shipped
  // for a whole release without this line: the control was on screen, dead, for everyone.
  // 8192 since 1.4.9, double what it was: 4096 was the window webgllm already loads with,
  // and a real raise over ONNX's 1536 and WLlama's 1024/2048, so switching this one on
  // changed something you could notice. The step is 512 and the ceiling is 32768 either
  // way since 1.5.1.5, so 8192 is a stop the slider can show and well under the clamp; a
  // device still gets the last word through contextWindowFor's memory charge, at half the
  // old rate since 1.5.1.5, so more of the 8192 survives on a small device than used to.
  contextTokens: 8192
};

/**
 * The sampling row: top-p, top-k, min-p, repeat penalty, seed and the reply
 * budget, each individually switchable.
 *
 * Built with DOM calls rather than innerHTML because the hints and labels come
 * from a table in another module and one of them will eventually carry a
 * character that breaks a template. Everything is re-rendered from the stored
 * preferences, so there is no state here to go stale.
 */
function renderPowerControls() {
  const wrap = $('#settings-power-wrap');
  if (!wrap) return;
  wrap.textContent = '';

  if (!isPowerUnlocked()) {
    const box = document.createElement('div');
    box.className = 'settings-temp-locked';
    const note = document.createElement('span');
    const touched = samplingTouchedCount();
    // Says what is in force even while locked, because a control somebody set
    // before locking it again is still being sent on every turn.
    note.textContent = touched
      ? `${touched} control${touched === 1 ? '' : 's'} beyond temperature ${touched === 1 ? 'is' : 'are'} in use`
      : 'Nothing beyond temperature is set — the engine defaults are used';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gbtn';
    btn.id = 'settings-unlock-power';
    btn.textContent = '🔓 Unlock Power Controls (Experienced Users Only)';
    btn.addEventListener('click', () => {
      playPop(520);
      const overlay = $('#exp-warning-overlay');
      if (overlay) overlay.hidden = false;
    });
    box.append(note, btn);
    wrap.append(box);
    return;
  }

  const intro = document.createElement('p');
  intro.className = 'settings-fallback-note';
  intro.textContent = 'Off means the engine decides. A control that is Off sends no parameter at all, so a reply from an untouched row is what it was before this row existed.';
  wrap.append(intro);

  const sampling = getAiSampling();
  for (const c of SAMPLING_CONTROLS) {
    const value = sampling[c.field];
    const row = document.createElement('div');
    row.className = 'settings-power-row';
    row.dataset.powerField = c.field;

    const head = document.createElement('div');
    head.className = 'settings-power-head';
    const name = document.createElement('span');
    name.className = 'settings-power-name';
    name.textContent = c.label;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'gbtn gbtn-chip';
    toggle.id = `power-toggle-${c.field}`;
    toggle.setAttribute('aria-pressed', value === null ? 'false' : 'true');
    toggle.textContent = value === null ? 'Off' : 'On';
    head.append(name, toggle);
    row.append(head);

    if (value !== null) {
      const slider = gameSlider({
        label: c.label,
        min: c.min,
        max: c.max,
        step: c.step,
        value,
        format: v => (c.digits === 0 ? String(Math.round(v)) : Number(v).toFixed(c.digits)),
        onChange: v => setAiSamplingField(c.field, v)
      });
      const off = document.createElement('button');
      off.type = 'button';
      off.className = 'gbtn gbtn-chip';
      off.textContent = '✕ Off';
      off.setAttribute('aria-label', `Turn ${c.label} off`);
      off.addEventListener('click', () => {
        setAiSamplingField(c.field, null);
        playPop(420);
        renderSettingsModal();
      });
      head.append(off);
      row.append(slider.el);
    }

    const hint = document.createElement('span');
    hint.className = 'settings-power-hint';
    hint.textContent = c.hint;
    row.append(hint);

    toggle.addEventListener('click', () => {
      if (value === null) setAiSamplingField(c.field, SAMPLING_START[c.field]);
      else setAiSamplingField(c.field, null);
      playPop(value === null ? 560 : 420);
      renderSettingsModal();
    });

    wrap.append(row);
  }

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'gbtn';
  reset.id = 'settings-power-reset';
  reset.textContent = '↺ Reset all power controls to engine defaults';
  reset.addEventListener('click', () => {
    resetAiSampling();
    playPop(460);
    renderSettingsModal();
  });
  wrap.append(reset);
}

/**
 * Which runtime the AI falls back to, in the order the visitor wants.
 *
 * All five steps are always listed, not only the ones this device says it can
 * do. That is the point: the automatic order silently omits a runtime the
 * diagnostics ruled out, so "why did it never try the GPU?" had no answer on
 * screen, and the only way to try it was to change hardware. A step the device
 * reports it cannot run is shown as `forced` once it is pinned, and it is
 * attempted anyway — the device facts have been wrong in this kitchen's own
 * testing, and the log records that the visitor overrode them.
 */
function renderFallbackOrder() {
  const wrap = $('#settings-fallback-wrap');
  if (!wrap) return;
  wrap.textContent = '';
  if (localModelsHidden()) return;

  if (!isPowerUnlocked()) {
    const note = document.createElement('p');
    note.className = 'settings-fallback-note';
    note.textContent = isFallbackOrderCustom()
      ? `Locked, but a manual order is stored and in use: ${getFallbackOrder().join(' → ')}`
      : 'Locked. Unlock Power Controls above to rearrange what the AI falls back to.';
    wrap.append(note);
    return;
  }

  const pinned = getFallbackOrder();
  const diag = deviceFactsCache;
  const auto = diag ? rankBrowserAttempts(diag, { userOrder: [] }) : [];
  // Pinned order if there is one, otherwise the device's, then every step the
  // device left out — so nothing is unpinnable by being invisible.
  const base = pinned.length ? pinned.slice() : auto.slice();
  const shown = [...base, ...BROWSER_RUNTIME_STEPS.filter(step => !base.includes(step))];

  const head = document.createElement('p');
  head.className = 'settings-fallback-note';
  head.textContent = pinned.length
    ? 'Manual order. Every step listed here is tried in this order, including the ones marked forced.'
    : diag
      ? 'Automatic: this order came from your device facts. Moving any step pins the whole order.'
      : 'Automatic. Your device has not been measured in this session yet, so this is the order it will be built from once it is.';
  wrap.append(head);

  const list = document.createElement('div');
  list.className = 'settings-fallback-list';
  shown.forEach((step, i) => {
    const row = document.createElement('div');
    row.className = 'settings-fallback-row';
    row.dataset.fallbackStep = step;

    const pos = document.createElement('span');
    pos.className = 'settings-fallback-pos';
    pos.textContent = String(i + 1);

    const name = document.createElement('span');
    name.className = 'settings-fallback-step';
    name.textContent = RUNTIME_STEP_LABELS[step] || step;

    const can = diag ? runtimeStepAvailable(diag, step) : null;
    const inAuto = auto.includes(step);
    const chip = document.createElement('span');
    chip.className = 'settings-fallback-chip';
    if (can === null) {
      chip.textContent = 'device: not measured';
    } else if (can) {
      chip.textContent = 'device: yes';
    } else {
      // The two different reasons a step can be missing from the automatic
      // order, because they need different responses: one is a hardware fact,
      // the other is a preference the visitor can now overrule.
      chip.classList.add('is-forced');
      chip.textContent = pinned.length ? 'device: no — forced' : 'device: no — auto skips it';
    }

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'gbtn gbtn-mini';
    up.textContent = '▲';
    up.disabled = i === 0;
    up.setAttribute('aria-label', `Move ${RUNTIME_STEP_LABELS[step] || step} up`);
    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'gbtn gbtn-mini';
    down.textContent = '▼';
    down.disabled = i === shown.length - 1;
    down.setAttribute('aria-label', `Move ${RUNTIME_STEP_LABELS[step] || step} down`);

    const move = dir => {
      const j = i + dir;
      if (j < 0 || j >= shown.length) return;
      const next = shown.slice();
      const tmp = next[i];
      next[i] = next[j];
      next[j] = tmp;
      // Writing the whole list on the first move is what turns an automatic
      // order into a manual one. Leaving the untouched steps in the stored
      // preference too means the order stays what the visitor sees, instead of
      // silently re-deriving the rest from device facts that may change.
      setFallbackOrder(next);
      playPop(dir < 0 ? 560 : 440);
      renderSettingsModal();
    };
    up.addEventListener('click', () => move(-1));
    down.addEventListener('click', () => move(1));

    row.append(pos, name, chip, up, down);
    list.append(row);
  });
  wrap.append(list);

  const actions = document.createElement('div');
  actions.className = 'settings-fallback-actions';
  const autoBtn = document.createElement('button');
  autoBtn.type = 'button';
  autoBtn.className = 'gbtn';
  autoBtn.id = 'settings-fallback-auto';
  autoBtn.textContent = '↺ Auto (let the device decide)';
  autoBtn.disabled = !pinned.length;
  autoBtn.addEventListener('click', () => {
    clearFallbackOrder();
    playPop(460);
    renderSettingsModal();
  });
  actions.append(autoBtn);

  const status = document.createElement('span');
  status.className = 'settings-fallback-note';
  status.id = 'settings-fallback-status';
  status.textContent = pinned.length
    ? `Manual order in use: ${pinned.join(' → ')}`
    : 'Automatic order in use';
  actions.append(status);
  wrap.append(actions);
}

/**
 * The facts that decide which models this device can actually run, painted
 * wherever they are shown: the Settings pill, the English-cupboard pill, and the
 * device popup every short warning opens. Without them a skipped model just looks
 * like a random failure.
 *
 * Probing is cached — opening the popup should not re-run the diagnostics every
 * time — and `refreshDeviceFacts(true)` is what Settings does when it re-renders.
 */
let deviceFactsCache = null;
function refreshDeviceFacts(force = false) {
  if (deviceFactsCache && !force) {
    paintDeviceFacts(deviceFactsCache);
    return Promise.resolve(deviceFactsCache);
  }
  return detectDeviceDiagnostics()
    .then(d => { deviceFactsCache = d; paintDeviceFacts(d); return d; })
    .catch(() => {});
}

/**
 * Render the telemetry buffer into the Settings panel. Text content only, never
 * innerHTML: these lines carry error messages and adapter names that come from
 * outside the page, and a log that can inject markup is a way in.
 */
function paintTelemetryLog() {
  const text = formatTelemetryLog();
  const empty = 'Nothing logged yet. Open any utility, or send Waffle AI a message, and it will appear here.';
  // Two surfaces, one buffer: the inline panel under the device report, and the
  // overlay a utility's corner button opens. Two painters for one log is two
  // chances for them to disagree about what the last 80 lines are.
  const inline = $('#settings-tel-log');
  for (const box of [inline, $('#console-log-text')]) {
    if (!box) continue;
    box.textContent = text || empty;
    if (!box.hidden) box.scrollTop = box.scrollHeight;
  }
  const btn = $('#settings-tel-toggle');
  if (btn && inline) btn.textContent = `\u{1F4DF} ${inline.hidden ? 'Show' : 'Hide'} the log (${telemetryCount()})`;
}

// Subscribed once, at module scope: the Settings markup is re-rendered every
// time it opens, and subscribing there would add a listener per open.
subscribeTelemetry(() => {
  const inline = $('#settings-tel-log');
  const overlay = $('#console-log-overlay');
  if ((inline && !inline.hidden) || (overlay && !overlay.hidden)) paintTelemetryLog();
});

function paintDeviceFacts(d) {
  for (const pill of [$('#settings-device-pill'), $('#eng-warn-device-pill'), $('#ai-warn-device-pill')]) {
    if (!pill || !d) continue;
    pill.textContent = d.summaryLabel;
    // classList, not className: these pills also carry `is-door` in the AI panel
    // and the `dataset.warnDoor` wiring that makes them open the popup.
    pill.classList.remove('is-risk', 'is-ok');
    pill.classList.add(d.hasRisk ? 'is-risk' : 'is-ok');
  }
  const detail = $('#settings-device-detail');
  if (detail) {
    const gb = n => `${(n / 1024 ** 3).toFixed(1)} GB`;
    const bits = d ? [
      `${d.cores || '?'} cores`,
      d.deviceMemoryGB ? `${d.deviceMemoryGB} GB RAM` : 'RAM unknown',
      `wasm budget ${gb(d.wasmBudgetBytes || 0)}`,
      d.hasOPFS ? 'OPFS ok' : 'no OPFS (pre-cache unavailable)',
      d.storageQuotaMB ? `storage ${Math.round((d.storageUsageMB || 0) / 1024)} / ${Math.round(d.storageQuotaMB / 1024)} GB used` : null,
      d.wllamaGpuSafe ? 'llama.cpp WebGPU safe' : 'llama.cpp WebGPU blocked (this browser exposes no FP16) → CPU',
      d.adapterFactLine || null,
      d.canThread ? 'multi-thread ok' : 'single-thread (no COOP/COEP on static hosts)',
      settingsImageCaps.hasWebGPU
        ? `image model: WebGPU ok${settingsImageCaps.hasF16 ? ' · fp16' : ''} · ${settingsImageCaps.mode || 'desktop'} build`
        : 'image model: no WebGPU here, so /imagine cannot run',
      // A multi-gigabyte first run is long enough to be interrupted by the system,
      // and whether this browser can ask for the screen is part of what the user is
      // deciding when they pick a build. Stated here, not only after a failure.
      screenLockState().supported
        ? 'screen lock: held while a picture generates'
        : 'screen lock: not available in this browser, so a hidden tab can be paused mid-run'
    ].filter(Boolean) : [];
    detail.textContent = bits.join(' · ');
    detail.hidden = bits.length === 0;
  }
  paintImageCacheNote();
}

/**
 * How much of this browser's storage the image model's weights are taking, and the
 * button that gives it back. They stream from the model's Hugging Face repo on
 * first use and then stay on disk, which is worth several gigabytes of somebody's
 * quota — so the kitchen says how much and offers the way out.
 */
function paintImageCacheNote() {
  const note = $('#settings-img-cache-note');
  if (!note || note.dataset.loading) return;
  note.dataset.loading = '1';
  imageCacheInfo().then(info => {
    const el = $('#settings-img-cache-note');
    if (el) {
      delete el.dataset.loading;
      const gb = n => `${(n / 1024 ** 3).toFixed(1)} GB`;
      el.textContent = info.bytes
        ? `${gb(info.bytes)} of image weights cached here${info.persisted ? ' · storage marked persistent' : ''}`
        : info.available
          ? `Nothing cached yet · the first /imagine streams about ${info.needGB} GB`
          : 'This browser will not say how much room it has';
    }
  }).catch(() => {
    const el = $('#settings-img-cache-note');
    if (el) delete el.dataset.loading;
  });
}

function openSettingsModal(scrollToSection = '') {
  playPop(580);
  showLocalModelsAnyway = false;
  renderSettingsModal();
  $('#settings-overlay').hidden = false;
  refreshPrecacheState();
  if (scrollToSection === 'ai') {
    setTimeout(() => $('#settings-ai-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  }
}

$('#settings-toggle').addEventListener('click', () => openSettingsModal());

/* The Windows app dialog, in both kitchens. Mounted once here because the markup it
 * wires is part of the shell above, and `open()` is what the nav button calls. The
 * module decides that opening always starts at warning one: a dialog that remembered
 * where you got to would hand the download to anyone who had been through it once, and
 * once is exactly how many times anybody reads a warning. */
const windowsApp = mountWindowsApp($('#windows-app-overlay'), { sound: playPop });
$('#windows-app-toggle')?.addEventListener('click', () => { playPop(600); windowsApp?.open(); });

/* The three doors out of the kitchen, mounted the same way and beside it: same overlay
 * classes, same click-outside-to-close, same pop. There is no gate on this one like the
 * Windows app's two warnings, because nothing in it can hurt anybody — a door opens a
 * tab and the tab does the work. */
const feedbackWindow = mountFeedbackWindow($('#feedback-overlay'), { sound: playPop });
$('#feedback-toggle')?.addEventListener('click', () => { playPop(600); feedbackWindow?.open(); });
$('#changelog-toggle')?.addEventListener('click', async () => {
  playPop(600);
  // Loaded here rather than imported at the top of this file, and the reason is a
  // measurement rather than a taste: the release notes are over half a megabyte of
  // prose, and nothing on the boot path has any use for them until somebody presses
  // this button. A static import put all of it in the entry chunk, so every launch of
  // the kitchen downloaded and parsed every release note ever written before it could
  // paint a single tile — and the Windows app pays that over the network, because it
  // carries no kitchen of its own. The version the nav stamps comes from
  // app-version.js, which is a few hundred bytes and stays where it was.
  const { openChangelog } = await import('./changelog.js');
  openChangelog();
});
window.addEventListener('bite-open-settings', e => openSettingsModal(e?.detail?.section || ''));
$('#settings-sound-toggle')?.addEventListener('click', () => {
  toggleMute();
  syncSoundUI();
  if (!isMuted()) playPop(640);
});

/* The second engine's switch, bound once here because the row is part of the shell above
 * rather than something renderSettingsModal rebuilds. Patched in place for the same
 * reason: the shell template was evaluated at boot, so the label it printed is the state
 * the switch had then, and re-rendering the shell is not a thing this kitchen does.
 *
 * The note is rewritten from the module rather than from two strings kept here, so the
 * sentence on screen and the sentence a test reads out of waffle-webgllm.js are the same
 * sentence. That is the part worth not duplicating: a switch whose explanation lives in
 * the markup drifts from the switch whose behaviour lives in the module, and the drift is
 * only ever noticed by the person holding the device. */
$('#settings-webgllm-toggle')?.addEventListener('click', () => {
  const on = !getWebgllmEnabled();
  setWebgllmEnabled(on);
  const btn = $('#settings-webgllm-toggle');
  btn?.classList.toggle('is-on', on);
  btn?.setAttribute('aria-pressed', String(on));
  const label = $('#settings-webgllm-label');
  if (label) label.textContent = on ? 'webgllm On' : 'webgllm Off';
  const note = $('#settings-webgllm-note');
  if (note) note.textContent = webgllmSwitchNote({ shipped: webgllmShipped(), enabled: on });
  playPop(on ? 620 : 400);
});
$('#settings-potato-toggle')?.addEventListener('click', () => {
  const on = setPotatoMode(!getPotatoMode());
  applyPotatoMode(document, on);
  syncPotatoUI();
  // Turning it on frees what was already built rather than only hiding it: the snow
  // is fifty-four spans in the document, and `display: none` stops them animating
  // without taking them out. Turning it off puts the weather back without a reload,
  // because a switch that only takes effect on the next visit is one nobody believes.
  if (on) $('#snowfall')?.replaceChildren();
  else { try { startSnowfall(); } catch {} }
  // Sound is not one of the effects this is about, so the row still answers out loud.
  playPop(on ? 380 : 640);
  toast(on ? '🥔 Potato mode on — the motion and the particles are off' : '✨ All the effects are back');
});
$('#settings-personalization-toggle')?.addEventListener('click', () => {
  const on = setSirWafflePersonalization(!isSirWafflePersonalizationOn());
  syncPersonalizationUI();
  refreshSirWafflePrompt();
  playPop(on ? 620 : 400);
  toast(on ? 'Sir Waffle will suggest questions again' : 'Personalization off — plain Boing again');
});
$('#settings-close').addEventListener('click', () => {
  playPop(460);
  $('#settings-overlay').hidden = true;
});

$('#eng-warn-close')?.addEventListener('click', () => {
  playPop(460);
  $('#english-warning-overlay').hidden = true;
});
$('#eng-warn-ok')?.addEventListener('click', () => {
  playPop(600);
  $('#english-warning-overlay').hidden = true;
});
$('#eng-warn-settings')?.addEventListener('click', () => {
  playPop(580);
  $('#english-warning-overlay').hidden = true;
  openSettingsModal('ai');
});
$('#english-warning-overlay')?.addEventListener('click', e => {
  if (e.target.id === 'english-warning-overlay') $('#english-warning-overlay').hidden = true;
});

/* The device popup: where the long warning and the detected-device facts live now.
   Every short warning in the kitchen — the Waffle AI header, Settings and the
   English cupboard — opens it, and so does tapping a device pill. */
function openAiWarning() {
  playPop(560);
  refreshDeviceFacts();
  const overlay = $('#ai-warning-overlay');
  if (overlay) overlay.hidden = false;
}
function closeAiWarning() {
  playPop(460);
  const overlay = $('#ai-warning-overlay');
  if (overlay) overlay.hidden = true;
}
$('#settings-ai-warning-open')?.addEventListener('click', openAiWarning);
  $('#settings-tel-toggle')?.addEventListener('click', () => {
    const box = $('#settings-tel-log');
    if (!box) return;
    box.hidden = !box.hidden;
    paintTelemetryLog();
  });
  $('#settings-tel-copy')?.addEventListener('click', async () => {
    // Copied with the header line, so a pasted log says what it is and which
    // build it came from without the reader having to ask.
    const body = formatTelemetryLog() || '(empty)';
    const ok = await copyToClipboard(`BiteSizedUtilities ${appVersionLabel()} \u2014 on-screen log\n${body}`).catch(() => false);
    const btn = $('#settings-tel-copy');
    if (btn) {
      const was = btn.textContent;
      btn.textContent = ok ? 'Copied \u2713' : 'Copy failed \u2014 select the text instead';
      setTimeout(() => { btn.textContent = was; }, 2600);
    }
  });
  $('#settings-tel-clear')?.addEventListener('click', () => { clearTelemetry(); paintTelemetryLog(); });

// The overlay the corner button opens. Same buffer, same copy header, so a log
// pasted out of either surface says the same thing about itself.
function openConsoleLog() {
  playPop(560);
  const overlay = $('#console-log-overlay');
  if (!overlay) return;
  overlay.hidden = false;
  paintTelemetryLog();
}
function closeConsoleLog() {
  playPop(460);
  const overlay = $('#console-log-overlay');
  if (overlay) overlay.hidden = true;
}
$('#console-log-close')?.addEventListener('click', closeConsoleLog);
$('#console-log-copy')?.addEventListener('click', async () => {
  const body = formatTelemetryLog() || '(empty)';
  const ok = await copyToClipboard(`BiteSizedUtilities ${appVersionLabel()} \u2014 on-screen log\n${body}`).catch(() => false);
  const btn = $('#console-log-copy');
  if (btn) {
    const was = btn.textContent;
    btn.textContent = ok ? 'Copied \u2713' : 'Copy failed \u2014 select the text instead';
    setTimeout(() => { btn.textContent = was; }, 2600);
  }
});
$('#console-log-clear')?.addEventListener('click', () => { clearTelemetry(); paintTelemetryLog(); });
$('#eng-warn-details')?.addEventListener('click', openAiWarning);
$('#ai-warn-close')?.addEventListener('click', closeAiWarning);
$('#ai-warn-ok')?.addEventListener('click', closeAiWarning);
$('#ai-warning-overlay')?.addEventListener('click', e => {
  if (e.target.id === 'ai-warning-overlay') closeAiWarning();
});
// The pills were already the visible answer to "can this device do it"; making
// them the way in means nobody has to find a separate button first.
for (const pillId of ['#settings-device-pill', '#eng-warn-device-pill', '#ai-warn-device-pill']) {
  const pill = $(pillId);
  if (!pill || pill.dataset.warnDoor) continue;
  pill.dataset.warnDoor = '1';
  pill.tabIndex = 0;
  pill.setAttribute('role', 'button');
  pill.title = 'Tap for the full device warning and what was detected here.';
  pill.addEventListener('click', openAiWarning);
  pill.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAiWarning(); }
  });
}

const closeExpWarn = () => {
  playPop(460);
  $('#exp-warning-overlay').hidden = true;
};
$('#exp-warn-cancel')?.addEventListener('click', closeExpWarn);
$('#exp-warn-back')?.addEventListener('click', closeExpWarn);
$('#exp-warn-confirm')?.addEventListener('click', () => {
  setTempUnlocked(true);
  playSparkle();
  $('#exp-warning-overlay').hidden = true;
  renderSettingsModal();
});
$('#exp-warning-overlay')?.addEventListener('click', e => {
  if (e.target.id === 'exp-warning-overlay') closeExpWarn();
});
$('#settings-overlay').addEventListener('click', e => {
  if (e.target === $('#settings-overlay')) {
    playPop(460);
    $('#settings-overlay').hidden = true;
  }
});

/* Snow falls across the kitchen for the season. Built as DOM flakes on a CSS
 * animation rather than a canvas loop, so nothing runs on a timer and there is
 * nothing to tear down. Skipped for a downloaded single utility, and skipped when
 * the visitor has asked for reduced motion — the kitchen is still dressed for them,
 * just without the weather. */
/**
 * Hangs the 2027 countdown in Sir Waffle's corner. It replaced the December
 * countdown in 1.4.9, and with it the eleven-month rule: the module itself now
 * decides when the card has anything to say, which is from whenever it is
 * asked until the new year starts (and on the day).
 *
 * Beside him rather than drawn on the wall, because a card that has to be readable
 * cannot live inside `.waffle-world`: the world is `z-index: 0` and the page is
 * `z-index: 1`, so anything on the wall is behind every shelf card that scrolls past
 * it. The snow belongs back there — weather behind the page is what weather is — and
 * a clock does not.
 *
 * Gated the same way the snow is, though a downloaded file has no corner and so no
 * host to hang this on: the gate is what keeps a single-file utility from starting a
 * timer for something it can never show, and one place deciding that is easier to
 * trust than two places each half-deciding it.
 */
function startCountdown() {
  if (STANDALONE_TOOL) return;
  // The handle it returns stops the timer, and nothing here needs to: the corner is
  // part of the page rather than a tool being mounted and unmounted, so it lives as
  // long as the kitchen does. Tools keep their cleanup because they come and go.
  mountWaffleCountdown($('#waffle-countdown'));
}

/* The four days of gifts.
 *
 * Mounted beside the countdown rather than inside it, and for the same reason the
 * countdown is mounted at all: it is furniture that belongs to the page and not to
 * a tool, so it lives as long as the kitchen does and nothing has to clean it up.
 *
 * It renders nothing at all outside the event's five days, so for fifty-one weeks
 * of the year this is a function that mounts a host and sets `hidden` on it. That
 * is deliberate — the alternative is a tree that shows in a month it has nothing
 * to say, which is the failure the countdown was written to avoid.
 */
function startGiftTree() {
  if (STANDALONE_TOOL) return;
  mountGiftTree($('#gift-tree'));
}

function startSnowfall() {
  if (STANDALONE_TOOL) return;
  if (document.documentElement.dataset.season !== 'christmas') return;
  // Checked here rather than left to the stylesheet hiding the layer: two hundred and
  // eight spans that are built, styled and then `display: none` are two hundred and eight
  // spans a weak device already paid for, and not paying is the point of the switch.
  if (isPotatoMode()) return;
  const host = $('#snowfall');
  if (!host) return;
  try { if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return; } catch {}
  /* Two depths, because a single field of identical flakes reads as a screensaver and
   * not as weather: the far layer is small, dim and slow, the near layer is large, bright
   * and falls fast enough to feel like it is passing the window. Christmas Day, and the
   * ask was for a great deal more of it, so the count went up by a factor of three.
   *
   * These are still transforms on still elements — no timer, no canvas, nothing to tear
   * down — and all of them are gated above this line by potato mode and by the reduced-motion
   * preference, which is the reason a bigger field is affordable to add here at all. */
  const FLAKE_LAYERS = [
    { count: 120, size: [2, 5], fall: [13, 26], drift: 30, opacity: [0.28, 0.55] },   // far
    { count: 88, size: [6, 16], fall: [6, 14], drift: 90, opacity: [0.6, 1] }          // near
  ];
  let html = '';
  for (const layer of FLAKE_LAYERS) {
    for (let i = 0; i < layer.count; i++) {
      const left = (Math.random() * 100).toFixed(2);
      const size = (layer.size[0] + Math.random() * (layer.size[1] - layer.size[0])).toFixed(1);
      const dur = (layer.fall[0] + Math.random() * (layer.fall[1] - layer.fall[0])).toFixed(2);
      const delay = (-Math.random() * layer.fall[1]).toFixed(2);   // start partway down
      const drift = (Math.random() * layer.drift * 2 - layer.drift).toFixed(1);
      const op = (layer.opacity[0] + Math.random() * (layer.opacity[1] - layer.opacity[0])).toFixed(2);
      // A third of the near flakes get a longer blur, so the field is not a grid of dots.
      const blur = Math.random() < 0.34 ? ' snowflake-near' : '';
      html += `<span class="snowflake${blur}" style="left:${left}%;width:${size}px;height:${size}px;opacity:${op};--fall:${dur}s;--delay:${delay}s;--drift:${drift}px"></span>`;
    }
  }
  host.innerHTML = html;
}

bindActions();
try {
  if (STANDALONE_TOOL) openTool(STANDALONE_TOOL);
  else route();
} catch (e) {
  console.error(e);
  if (STANDALONE_TOOL) {
    // Not home(): the kitchen this file would fall back to has its navigation
    // hidden, so the visitor would land somewhere with no way out of it. Say
    // what broke instead, on the page, where it can be read without a console.
    app.innerHTML = `<div class="standalone-failed"><h2>This file could not start</h2><p>${esc(e?.message || String(e))}</p></div>`;
  } else home();
}
try { initAppI18n(); } catch (e) { console.error(e); }
if (!STANDALONE_TOOL) { try { startSnowfall(); } catch {} }
if (!STANDALONE_TOOL) { try { startCountdown(); } catch {} }
if (!STANDALONE_TOOL) { try { startGiftTree(); } catch {} }
if (!STANDALONE_TOOL) setTimeout(() => { try { warmupWaffleAI(); } catch {} }, 800);

/* Pre-cache whatever this site carries itself, once, in the background.
 * Same-origin files only: the site already shipped them, so this costs no
 * third-party request, trips no CORS preflight and works on the networks that
 * block huggingface.co — the failure every AI error report keeps meeting.
 * It waits for idle, skips data-saver connections, runs at most once every
 * twelve hours, and cancels itself the instant a chat starts. */
const kickAutoPrecache = () => {
  if (isAutoPrecacheRunning()) return;
  // Not while a key of your own is answering. This is the part that is not a
  // label: an idle-callback that plans and starts downloading open-weight GGUF
  // files, on a metered connection, into storage the visitor did not ask to fill,
  // for models that are behind the key in the chain and may never be reached.
  // "The local models are the fallback" does not need a gigabyte fetched in
  // advance to stay true, and if the key does fail the panel behind the button
  // above is one tap away and caches by hand.
  if (byokSnapshot().selected) return;
  autoPrecacheServedModels({
    onProgress: p => {
      precacheState = { ...precacheState, auto: p?.state === 'error' ? '' : (p?.detail || '') };
      const line = document.querySelector('#settings-ai-precache .waffle-precache-auto');
      if (line?.firstChild) line.firstChild.textContent = `${precacheState.auto} `;
    }
  }).then(result => {
    precacheState = { ...precacheState, auto: '' };
    if (result?.run) refreshPrecacheState().catch(() => {});
  }).catch(() => { precacheState = { ...precacheState, auto: '' }; });
};

if (!STANDALONE_TOOL) setTimeout(() => {
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(kickAutoPrecache, { timeout: 90_000 });
  } else {
    kickAutoPrecache();
  }
}, 20_000);

try {
  if (!STANDALONE_TOOL && 'serviceWorker' in navigator && navigator.serviceWorker) {
    if (import.meta.env.PROD) {
      navigator.serviceWorker.register('./sw.js').then(() => {
        // The worker used to re-serve this document with COOP/COEP so the page
        // would boot cross-origin isolated and the AI runtimes could thread.
        // Chromium refuses to construct a dedicated worker from a page in that
        // state, which is how every runtime in CodeHub came to be dead on the
        // deployed site, so the headers are gone from it. A document that was
        // served *with* them keeps them for as long as it stays open, so it gets
        // one reload to pick up a clean one — and only ever one, or a browser
        // that still hands them back would reload forever. The key is a second
        // one on purpose: everybody who visited while the headers were being
        // sent has the old flag set already. Idle, so the reload does not fight
        // the kitchen booting.
        const KEY = 'waffle-isolation-reload-2';
        const reloadOnce = () => {
          try {
            if (!globalThis.crossOriginIsolated) return;
            if (!navigator.serviceWorker.controller) return;
            if (localStorage.getItem(KEY)) return;
            localStorage.setItem(KEY, '1');
            const go = () => location.reload();
            if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 8000 });
            else setTimeout(go, 4000);
          } catch {}
        };
        navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, { once: true });
        reloadOnce();
      }).catch(console.warn);
    } else {
      navigator.serviceWorker.getRegistrations?.().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
      if ('caches' in window && window.caches?.keys) {
        window.caches.keys().then(ks => ks.filter(k => k.startsWith('bite-')).forEach(k => window.caches.delete(k))).catch(() => {});
      }
    }
  }
} catch {}
