/*
 * 2.5D Offline Arcade — 75 games.
 *
 * Eight were drawn for this repository. Fifteen were fetched from their own
 * repositories and ship their upstream licence beside the artefact; twelve of
 * those fifteen are fetched by `scripts/fetch-games.mjs`, which refuses a game
 * whose repository has no licence at all. The remaining forty-four have no
 * recorded provenance, and `games/ATTRIBUTION.md` says so rather than leaving
 * them in a table with nothing marked against them.
 */
import { gamePropSVG } from './icons-25d.js';
import { playPop, playSparkle } from './sfx.js';
import {
  loadHistory, recordPlay, toggleFavourite, clearHistory, historyAvailable,
  recentKnown, favouritesKnown, distinctPlays
} from './games-play-history.js';
import { feedbackUrlFor, kitchenFactsFor } from './kitchen-feedback.js';
import { appVersionLabel } from './app-version.js';
import { isBackupBuild } from './build-mode.js';

/**
 * Shelf orders. Buttons rather than a `<select>`, because this project does not use
 * `<select>` anywhere and one control is not the place to make an exception.
 */
const SORT_MODES = [
  ['featured', 'Featured first'],
  ['alpha', 'A to Z'],
  ['genre', 'Grouped by genre'],
  ['touch', 'Touch friendly first'],
  ['recent', 'Recently played'],
  ['played', 'Most played']
];

/**
 * The banner a single-shelf order gets. 'featured' keeps its own two shelves and
 * 'genre' gets one shelf per genre, so neither is in here.
 */
const SORT_BANNERS = {
  alpha: '✦ EVERY GAME, A TO Z',
  touch: '👆 PLAYS WITH A THUMB FIRST',
  recent: '⟲ RECENTLY PLAYED',
  played: '▣ MOST PLAYED HERE'
};

/**
 * Which shelf a game belongs on.
 *
 * Taken from the catalog rather than checked against a list written in this file,
 * which is what made the genre row a lie by omission: four names were hardcoded
 * here, and any game whose category was not one of them was quietly filed under
 * "Other" — a shelf nobody chose and a name that says nothing about the game. The
 * cabinet carries its own categories; the row of chips should read them.
 *
 * A game with no category at all still lands in 'Other', and that is honest,
 * because it is a statement about the catalog rather than about the game.
 */
export function genreOf(game) {
  const category = String(game?.category ?? '').trim();
  if (category) return category;
  if (Array.isArray(game?.tags) && game.tags.map(tag => searchKey(tag)).includes('fancade')) return 'Fancade';
  return 'Other';
}

/**
 * The filters in the chip row that are not genres.
 *
 * Favourites is a list somebody made in this browser and Handmade is a claim about
 * where a game came from, so neither is a category the catalog uses. Marked here
 * and on the chips themselves rather than named at each of the four places that
 * have to tell them apart: rebuilding the row, keeping a selection that still
 * means something, counting, and the test that reads the row back.
 */
export const SPECIAL_FILTERS = ['Favourites', 'Handmade'];

/**
 * Whether the catalog says this game was written and drawn for this repository.
 *
 * Read off the catalog rather than listed here, because the list already exists in
 * `games/ATTRIBUTION.md` — the eight rows marked ★ — and a second list in a source
 * file is a second thing to forget when a ninth game is written. The test for this
 * shelf reads the ★ rows out of that file and compares them with what the catalog
 * says, so the claim on the shelf and the claim in the attribution table are the
 * same claim and neither can move alone.
 */
export function isHandmade(game) {
  return game?.handmade === true;
}

/**
 * Whether the catalog says this game can be played with a thumb.
 *
 * Read off the `controls` line each entry already carries — it says Touch, Tap or
 * Swipe, or it does not — rather than guessed from the title or the genre. So this
 * order is exactly as honest as the catalog and no more: a game whose controls
 * line was written carelessly sorts carelessly, and the fix for that is the line.
 */
export function touchFriendly(game) {
  return /touch|tap|swipe/i.test(String(game?.controls ?? ''));
}

/** How many recently played games get their own shelf before the rest. */
const RECENT_SHELF_MAX = 12;

/**
 * Search text, normalised.
 *
 * The hyphen matters. The catalog ids are hyphenated (`bloons-TD`) while the titles
 * are not (`Bloons Tower Defense`), so the search box used to invite people to type
 * "Bloons TD" and then find nothing, because no field contained that phrase with a
 * space in it. Folding separators to spaces on both sides of the comparison makes
 * the invitation true.
 */
function searchKey(text) {
  return String(text ?? '').toLocaleLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export let gameCount = 0;
let cachedCatalog = null;
const assetURL = path => new URL(path, new URL(import.meta.env?.BASE_URL || './', document.baseURI)).href;
const safePath = (path, suffixes) => typeof path === 'string'
  && /^games\/[a-zA-Z0-9_./-]+$/.test(path)
  && !path.split('/').includes('..')
  && suffixes.some(s => path.endsWith(s));

export async function mountGames(root) {
  if (!root || typeof root.replaceChildren !== 'function') throw new TypeError('mountGames requires a DOM element');

  const shell = document.createElement('section');
  shell.className = 'arcade-shelf-shell';
  root.replaceChildren(shell);

  const make = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };

  // Remembered state, declared before anything is built, because the history row and
  // the sort chips read it while they are being constructed. It is loaded once and
  // then kept in memory: a write that does not read back still has to leave this
  // session working, so the cabinet goes on counting plays and only stops promising
  // that they will survive a reload.
  let history = loadHistory();
  let historySaved = true;
  const canRemember = historyAvailable();

  let sortMode = 'featured';
  let lastSurpriseId = null;
  let columns = shelfColumns();

  /** Two up on a narrow screen, three otherwise. Read at render time and re-read on
   *  resize, because a tablet turned sideways is a different width than it was. */
  function shelfColumns() {
    const width = typeof window !== 'undefined' ? window.innerWidth : 0;
    return typeof width === 'number' && width > 0 && width <= 640 ? 2 : 3;
  }

  function knownIds() {
    return new Set(valid.map(g => g.id));
  }

  function starIds() {
    return new Set(favouritesKnown(history, knownIds()));
  }

  const topBar = make('div', '', 'arcade-top-bar');
  const searchWrap = make('div', '', 'gfield-tray arcade-search-tray');
  const search = make('input', '', 'gfield-input');
  search.type = 'text';
  search.placeholder = 'Search Roper, Bloons TD, Drive Mad, Impossible Quiz, Retro Bowl, BitLife…';
  search.setAttribute('aria-label', 'Search games');
  searchWrap.append(search);

  const sortTray = make('div', '', 'gtabs arcade-sort-tray');
  sortTray.setAttribute('role', 'group');
  sortTray.setAttribute('aria-label', 'Shelf order');
  for (const [value, label] of SORT_MODES) {
    const chip = make('button', label, 'gbtn gtab arcade-sort-chip');
    chip.type = 'button';
    chip.dataset.sort = value;
    chip.classList.toggle('is-active', value === 'featured');
    chip.setAttribute('aria-pressed', String(value === 'featured'));
    chip.addEventListener('click', () => {
      if (sortMode === value) return;
      playPop(500);
      sortMode = value;
      for (const other of sortTray.children) {
        const on = other.dataset.sort === value;
        other.classList.toggle('is-active', on);
        other.setAttribute('aria-pressed', String(on));
      }
      render();
    });
    sortTray.append(chip);
  }

  const random = make('button', '✦ Surprise Game', 'gbtn gbtn-primary');
  random.type = 'button';

  // A door out of the cabinet, for the one thing a cabinet cannot do for itself: it can
  // show seventy-five games, but it cannot want another one. In the top bar beside
  // Surprise Game rather than down in the footer, because the footer sits below
  // seventy-five cartridges and a person who wants another game is looking at the shelf
  // and not at the end of it. The suggestion opens an issue form with the browser and the
  // release already in it, because those are two facts a maintainer needs and two a
  // visitor on a phone has no easy way to look up.
  //
  // What does not travel: the play history. It is kept in this browser under one key and
  // the row near the bottom of the cabinet says so, which is a reason for a URL built up
  // here not to carry it — a URL goes through a browser history, a proxy and a public
  // issue tracker, and what somebody played at midnight is none of those places' business.
  const suggest = make('a', '✉ Suggest a game', 'gbtn gbtn-chip arcade-suggest-game');
  suggest.href = feedbackUrlFor({ kind: 'game', ...kitchenFactsFor({ appVersionLabel, isBackupBuild }) });
  suggest.target = '_blank';
  suggest.rel = 'noopener noreferrer';
  suggest.title = 'Opens a GitHub issue with your browser and this release filled in. Nothing about what you played is sent.';

  topBar.append(searchWrap, sortTray, random, suggest);

  const filterBar = make('div', '', 'gtabs arcade-filters');
  const status = make('p', 'Loading the offline arcade…', 'arcade-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const player = make('section', '', 'tool-window-card arcade-player-window');
  player.hidden = true;
  player.setAttribute('aria-label', 'Game player');

  const shelvesHost = make('div', '', 'arcade-shelves-host');

  // Storing anything about a visitor earns a sentence saying so and a way to undo
  // it. Both live at the bottom of the cabinet rather than in a settings screen
  // nobody opens, because the thing being described happens here.
  const historyRow = make('div', '', 'arcade-history-row');
  const historyNote = make('p', '', 'arcade-history-note');
  historyNote.textContent = canRemember
    ? 'Stars and play counts are kept in this browser only, under one key — no account, no upload, nothing leaves the page.'
    : 'This browser has no usable local storage, so stars and play counts will not be remembered after a reload.';
  const clearBtn = make('button', 'Clear play history', 'gbtn gbtn-chip arcade-clear-history');
  clearBtn.type = 'button';
  clearBtn.disabled = !canRemember;
  clearBtn.addEventListener('click', () => {
    playPop(400);
    const result = clearHistory();
    history = result.history;
    historySaved = result.saved;
    render();
    historyNote.textContent = result.saved
      ? 'Cleared. Nothing is remembered any more, and the shelves are back to their starting order.'
      : 'This browser would not let the stored value be removed, so the counts may still be there after a reload.';
  });
  historyRow.append(historyNote, clearBtn);

  const credits = make('a', 'Game credits & catalog list', 'gbtn gbtn-chip');
  credits.href = assetURL('games/ATTRIBUTION.md');

  // The footer keeps the credits and nothing else. The suggest-a-game door used to sit
  // here beside them, which put the one thing a cabinet cannot do for itself below
  // seventy-five cartridges — a long way to scroll for the thing most worth finding. It
  // is in the top bar now. Credits stay down here, because attribution is what you read
  // after browsing rather than something you need before it.
  const cabinetFoot = make('div', '', 'arcade-foot-row');
  cabinetFoot.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px';
  cabinetFoot.append(credits);

  shell.append(topBar, filterBar, status, player, shelvesHost, historyRow, cabinetFoot);

  // ---- keyboard: arrow keys walk the shelf, Escape closes the player ----
  // Roving with the arrows rather than relying on Tab alone, because a shelf of 75
  // cartridges is a long way to tab across and the grid is two-dimensional.
  function onShelfKeydown(event) {
    const cards = Array.from(shelvesHost.querySelectorAll('.arcade-cartridge'));
    if (!cards.length) return;
    const at = cards.indexOf(document.activeElement);
    if (at < 0) return;
    let to = -1;
    switch (event.key) {
      case 'ArrowRight': to = at + 1; break;
      case 'ArrowLeft': to = at - 1; break;
      case 'ArrowDown': to = at + columns; break;
      case 'ArrowUp': to = at - columns; break;
      case 'Home': to = 0; break;
      case 'End': to = cards.length - 1; break;
      default: return;
    }
    if (to < 0 || to >= cards.length) return;
    event.preventDefault();
    cards[to].focus();
  }

  function onDocKeydown(event) {
    if (event.key === 'Escape' && !player.hidden) stop();
  }

  // ---- resize: the shelf is two or three across, and turning a tablet sideways
  // changes which. Without this the column count stayed whatever it was at mount.
  let resizeTimer = 0;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (shell.parentNode !== root) return;
      if (shelfColumns() === columns) return;   // nothing to relayout
      render();
    }, 180);
  }

  shelvesHost.addEventListener('keydown', onShelfKeydown);
  document.addEventListener('keydown', onDocKeydown);
  window.addEventListener('resize', onResize);

  let selectedGenre = 'All';
  let visibleGames = [];
  let valid = [];
  let activeCard = null;
  let render = () => {};

  // A first paint, before the catalog has arrived: 'All' plus the four the
  // cabinet has always led with. `rebuildGenreChips` replaces the row with what
  // the catalog actually says the moment it is read, so this list is a placeholder
  // and not a claim.
  const INITIAL_GENRES = ['All', 'Action', 'Puzzle', 'Casual', 'Fancade'];

  const genre = game => genreOf(game);

  function pickGenre(name) {
    playPop(540);
    selectedGenre = name;
    renderFilters();
    render();
  }

  function genreChip(name, count) {
    const b = make('button', `${name} · ${count}`, 'gbtn gtab');
    b.type = 'button';
    b.dataset.genre = name;
    b.classList.toggle('is-active', name === selectedGenre);
    b.setAttribute('aria-pressed', String(name === selectedGenre));
    b.addEventListener('click', () => pickGenre(name));
    return b;
  }

  for (const g of INITIAL_GENRES) filterBar.append(genreChip(g, 0));

  // Favourites are not a genre, so the chip says what it is rather than joining the
  // genre row as though the catalog had a category called Favourites.
  const favChip = make('button', '★ Favourites · 0', 'gbtn gtab arcade-fav-tab');
  favChip.type = 'button';
  favChip.dataset.genre = 'Favourites';
  favChip.dataset.notGenre = 'true';
  favChip.addEventListener('click', () => {
    playPop(560);
    selectedGenre = 'Favourites';
    renderFilters();
    render();
  });
  // Handmade is not a genre either, and it is deliberately not dressed as one: a
  // row of categories that ends in "Handmade" reads as though the catalog had a
  // category by that name, and the eight behind this chip are in six different
  // categories already. What they share is where they came from, which is what the
  // attribution file records and what this chip offers.
  const handmadeChip = make('button', '🧇 Handmade · 0', 'gbtn gtab arcade-handmade-tab');
  handmadeChip.type = 'button';
  handmadeChip.dataset.genre = 'Handmade';
  handmadeChip.dataset.notGenre = 'true';
  handmadeChip.title = 'Written and drawn for this kitchen — the games marked ★ in games/ATTRIBUTION.md';
  handmadeChip.addEventListener('click', () => {
    playPop(560);
    selectedGenre = 'Handmade';
    renderFilters();
    render();
  });
  filterBar.append(handmadeChip);
  filterBar.append(favChip);

  function countFor(g) {
    if (g === 'All') return valid.length;
    if (g === 'Favourites') return starIds().size;
    if (g === 'Handmade') return valid.filter(isHandmade).length;
    if (g === 'Other') return valid.filter(x => genre(x) === 'Other').length;
    return valid.filter(x => genre(x) === g
      || (Array.isArray(x.tags) && x.tags.map(t => searchKey(t)).includes(searchKey(g)))).length;
  }

  /**
   * Reads the genre row off the catalog.
   *
   * Biggest shelf first, then alphabetically, so the row starts with the genres
   * that hold the most of the cabinet and the ones with a single game in them sit
   * at the end rather than being buried in the middle. 'All' stays first and the
   * two chips that are not genres stay last, because a row that ends in them reads
   * as a row of categories with two more categories on the end.
   *
   * Ordered by the number the chip actually shows, which is `countFor` and not the
   * count of games whose *category* is that genre: a chip counts tag matches too,
   * so a row sorted by one rule and labelled by another reads as mis-sorted even
   * when both halves are each doing exactly what they were told.
   */
  function rebuildGenreChips() {
    const counts = new Map();
    for (const game of valid) {
      const name = genre(game);
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    const names = [...counts.keys()]
      .sort((a, b) => countFor(b) - countFor(a) || a.localeCompare(b));
    for (const chip of [...filterBar.children]) {
      const name = chip.dataset.genre;
      if (name && !chip.dataset.notGenre) chip.remove();
    }
    filterBar.insertBefore(genreChip('All', valid.length), handmadeChip);
    for (const name of names) filterBar.insertBefore(genreChip(name, counts.get(name)), handmadeChip);
    // A genre selected before the catalog arrived may not be one that exists. The
    // two filters that are not genres are not in `counts` and never were, so they
    // are excused by name rather than being reset to 'All' on every rebuild.
    if (selectedGenre !== 'All' && !SPECIAL_FILTERS.includes(selectedGenre) && !counts.has(selectedGenre)) {
      selectedGenre = 'All';
    }
    return names;
  }

  function renderFilters() {
    for (const b of filterBar.children) {
      const g = b.dataset.genre;
      if (!g) continue;
      const label = g === 'Favourites' ? '★ Favourites' : g === 'Handmade' ? '🧇 Handmade' : g;
      b.textContent = `${label} · ${countFor(g)}`;
      b.classList.toggle('is-active', g === selectedGenre);
      b.setAttribute('aria-pressed', String(g === selectedGenre));
    }
  }

  /** An 'Other' chip exists only when a game actually needs one, so the row does not
   *  carry a permanent "Other · 0" that describes nothing. */
  function ensureOtherChip() {
    if (!countFor('Other')) return;
    if (filterBar.querySelector('[data-genre="Other"]')) return;
    const b = make('button', 'Other · 0', 'gbtn gtab');
    b.type = 'button';
    b.dataset.genre = 'Other';
    b.addEventListener('click', () => {
      playPop(540);
      selectedGenre = 'Other';
      renderFilters();
      render();
    });
    filterBar.append(b);
  }

  function stop() {
    playPop(440);
    player.replaceChildren();
    player.hidden = true;
    activeCard?.focus();
    activeCard = null;
  }

  function launch(game, button) {
    playSparkle();

    // Recorded before the game opens, not after it closes: there is no reliable
    // "closed" event for a game that navigated the tab away.
    //
    // Except for a game carrying an age rating, which is never recorded at all. The
    // gate in front of it promises "nothing here is remembered", and a running count
    // of how often somebody opened the one adult-rated game in the cabinet is exactly
    // the trace that promise rules out — most of all on a device a child also uses.
    // Starring one is still allowed, because that is a deliberate act rather than a
    // record of a tap.
    if (game.age) {
      activeCard = button;
    } else {
      const recorded = recordPlay(game.id, history);
      if (!recorded.rejected) {
        history = recorded.history;
        if (!recorded.saved) historySaved = false;
      }
      // The shelf is redrawn so the play count and the recent shelf appear at once.
      // Redrawing replaces the cartridge that was clicked, so the card to return
      // focus to on close has to be found again in the new shelf rather than kept
      // from the old one — a detached node silently refuses focus.
      render();
      activeCard = shelvesHost.querySelector(`[data-game-id="${game.id}"]`) ?? button;
    }
    player.replaceChildren();
    player.hidden = false;

    const header = make('div', '', 'tool-window-header');
    const grab = make('div', '', 'window-grab-pill');
    const headRow = make('div', '', 'window-head-row');
    const titleGroup = make('div', '', 'window-title-group');
    const iconBox = make('span', '', 'window-tool-icon');
    iconBox.innerHTML = gamePropSVG(game, genre(game));
    const titleText = document.createElement('div');
    const kicker = make('span', `${genre(game).toUpperCase()} · OFFLINE ARCADE`, 'window-kicker');
    const h3 = make('h2', game.title);
    titleText.append(kicker, h3);
    titleGroup.append(iconBox, titleText);

    const actions = make('div', '', 'window-head-actions');
    const playHere = make('a', '▶ Play Game', 'gbtn gbtn-primary');
    playHere.href = assetURL(game.entrypoint);
    const fullTab = make('a', '↗ New Tab', 'gbtn gbtn-chip');
    fullTab.href = assetURL(game.entrypoint);
    fullTab.target = '_blank';
    fullTab.rel = 'noopener';
    const dl = make('a', '↓ Save', 'gbtn gbtn-chip');
    dl.href = assetURL(game.entrypoint);
    dl.download = `${game.id}.html`;
    const close = make('button', '✕', 'window-close-x');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close game');
    close.addEventListener('click', stop);
    actions.append(playHere, fullTab, dl, close);
    headRow.append(titleGroup, actions);
    header.append(grab, headRow);

    const body = make('div', '', 'tool-window-body');
    const controlsNote = make(
      'p',
      `${game.description || 'Ready to play!'} · ${game.controls || 'Keyboard / Mouse / Touch'} · Launches directly without iframing.`,
      'arcade-player-controls'
    );
    const launcher = make('div', '', 'arcade-launcher-card');
    const art = make('div', '', 'arcade-launcher-art');
    art.innerHTML = gamePropSVG(game, genre(game));
    const meta = make('div', '', 'arcade-launcher-meta');
    meta.append(
      make('h3', game.title, 'arcade-launcher-title'),
      make('p', game.description || 'Ready to play offline directly from local assets.', 'arcade-launcher-desc'),
      make('p', `Controls: ${game.controls || 'Keyboard / Mouse / Touch'}`, 'arcade-launcher-controls')
    );
    const launchBtns = make('div', '', 'arcade-launcher-actions');
    const primaryPlay = make('a', '▶ Play Now (Direct)', 'gbtn gbtn-primary');
    primaryPlay.href = assetURL(game.entrypoint);
    const tabPlay = make('a', '↗ Open in New Tab', 'gbtn gbtn-chip');
    tabPlay.href = assetURL(game.entrypoint);
    tabPlay.target = '_blank';
    tabPlay.rel = 'noopener';
    launchBtns.append(primaryPlay, tabPlay);
    meta.append(launchBtns);
    launcher.append(art, meta);

    body.append(controlsNote, launcher);

    let gated = false;
    if (game.age) {
      // The warning goes where the play buttons are not. Every route into the
      // game goes dark while it is up — the launcher *and* the three links in the
      // header, because leaving those live would be a warning with a door around
      // it. Nothing is remembered either: it comes back every single time, since
      // a child who taps through it once should not have bought the game for good.
      gated = true;
      const gate = make('div', '', 'arcade-age-gate');
      gate.setAttribute('role', 'alert');
      const stamp = make('div', game.age, 'arcade-age-stamp');
      stamp.setAttribute('aria-hidden', 'true');
      const head = make('h3', `Stop — ${game.title} is rated ${game.age}.`, 'arcade-age-head');
      const why = make('p', game.ageNote || 'This one is built around grown-up content.', 'arcade-age-why');
      const who = make('p', 'It is not a game for a young child. If a child is the one holding this device, take me back and pick something else off the shelf — the rest of the cabinet has no rating on it at all.', 'arcade-age-who');
      const fresh = make('p', 'Nothing here is remembered. This warning comes back every time the game is opened.', 'arcade-age-fresh');
      const acts = make('div', '', 'arcade-age-actions');
      const back = make('button', '\u2715 Take me back to the cabinet', 'gbtn gbtn-danger');
      back.type = 'button';
      const enter = make('button', `I am ${game.age}. Open it.`, 'gbtn gbtn-primary');
      enter.type = 'button';
      acts.append(back, enter);
      gate.append(stamp, head, why, who, fresh, acts);
      body.append(gate);
      actions.hidden = true;
      controlsNote.hidden = true;
      launcher.hidden = true;
      enter.addEventListener('click', () => {
        playPop(520);
        gate.remove();
        gated = false;
        actions.hidden = false;
        controlsNote.hidden = false;
        launcher.hidden = false;
        primaryPlay.focus();
      });
      back.addEventListener('click', stop);
      enter.setAttribute('aria-describedby', 'arcade-age-note');
      fresh.id = 'arcade-age-note';
    }

    player.append(header, body);
    player.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    if (!gated) primaryPlay.focus();
  }

  random.addEventListener('click', () => {
    const source = visibleGames.length ? visibleGames : valid;
    if (!source.length) return;
    // Every game except the one just offered, unless that would leave nothing. A
    // surprise that repeats itself looks broken rather than random.
    const pool = source.length > 1 ? source.filter(g => g.id !== lastSurpriseId) : source;
    const g = pool[Math.floor(Math.random() * pool.length)];
    lastSurpriseId = g.id;
    const btn = shelvesHost.querySelector(`[data-game-id="${g.id}"]`);
    launch(g, btn);
  });

  function renderShelfSection(heading, gamesList, stars) {
    if (!gamesList.length) return null;
    const sec = make('div', '', 'arcade-section');
    const h = make('div', '', 'arcade-section-banner');
    h.textContent = heading;
    sec.append(h);

    const perShelf = columns;
    for (let i = 0; i < gamesList.length; i += perShelf) {
      const row = gamesList.slice(i, i + perShelf);
      const shelfRow = make('div', '', 'wooden-shelf-row');
      const grid = make('div', '', `shelf-objects-grid shelf-cols-${perShelf}`);
      for (const game of row) {
        const slot = make('div', '', 'shelf-object-slot arcade-slot');
        const btn = make('button', '', 'shelf-object arcade-cartridge');
        btn.type = 'button';
        btn.dataset.gameId = game.id;
        btn.setAttribute('aria-label', `Play ${game.title}`);

        const tile = make('span', '', 'object-tile');
        tile.innerHTML = gamePropSVG(game, genre(game));
        const label = make('span', game.title, 'object-label');
        const tag = make('span', genre(game), 'arcade-genre-pill');
        btn.append(tile, label, tag);

        const plays = history.plays[game.id] ?? 0;
        if (plays > 0) {
          // A count of one's own plays, from this browser. It says "played here" and
          // not "popular", because nothing about other people is known.
          const count = make('span', `▸ played ${plays}×`, 'arcade-playcount-pill');
          count.title = `Opened ${plays} time${plays === 1 ? '' : 's'} from this browser`;
          btn.append(count);
        }
        if (game.age) {
          // On the shelf, before anything is opened. Somebody browsing the
          // cabinet should be able to see which game is not for a child without
          // having to open it first.
          const age = make('span', `\u26A0 ${game.age}`, 'arcade-age-pill');
          age.title = `${game.title} is rated ${game.age}`;
          btn.append(age);
        }
        btn.addEventListener('click', () => launch(game, btn));
        slot.append(btn);

        // The star sits beside the cartridge, not inside it: a button inside a button
        // is not valid HTML, and the two are separate acts anyway.
        const starred = stars.has(game.id);
        const star = make('button', starred ? '★' : '☆', 'arcade-fav-star');
        star.type = 'button';
        star.dataset.favId = game.id;
        star.classList.toggle('is-starred', starred);
        star.setAttribute('aria-pressed', String(starred));
        star.setAttribute('aria-label', `${starred ? 'Remove' : 'Save'} ${game.title} ${starred ? 'from' : 'as a'} favourite`);
        star.title = starred ? 'Remove from favourites' : 'Save as a favourite';
        star.addEventListener('click', event => {
          event.stopPropagation();
          const result = toggleFavourite(game.id, history);
          if (!result.rejected) {
            history = result.history;
            if (!result.saved) historySaved = false;
          }
          playPop(result.favourited ? 680 : 420);
          render();
        });
        slot.append(star);
        grid.append(slot);
      }
      const plank = make('div', '', 'wooden-plank');
      plank.setAttribute('aria-hidden', 'true');
      shelfRow.append(grid, plank);
      sec.append(shelfRow);
    }
    return sec;
  }

  try {
    if (!cachedCatalog) {
      const response = await fetch(assetURL('games/catalog.json'));
      if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
      cachedCatalog = await response.json();
    }
    const payload = cachedCatalog;
    const games = Array.isArray(payload) ? payload : payload.games;
    if (!Array.isArray(games)) throw new Error('Invalid local game catalog');
    valid = games.filter(g => g && typeof g.title === 'string' && safePath(g.entrypoint, ['.html', '.htm']));
    if (shell.parentNode !== root) return;
    gameCount = valid.length;
    rebuildGenreChips();

    /**
     * One shelf per genre, biggest first, alphabetical inside.
     *
     * Two of the orders need this and they need it to mean the same thing, so it is
     * one function: the genre order shelves everything this way, and the featured
     * order shelves whatever is left after the favourites. A genre with one game in
     * it gets a shelf of its own rather than disappearing into a catch-all, and the
     * heading carries the count so a shelf says how much of the cabinet is on it.
     */
    const appendGenreShelves = (list, stars) => {
      const groups = new Map();
      for (const game of list) {
        const name = genre(game);
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name).push(game);
      }
      const names = [...groups.keys()]
        .sort((a, b) => groups.get(b).length - groups.get(a).length || a.localeCompare(b));
      for (const name of names) {
        const shelf = groups.get(name).sort((a, b) => String(a.title).localeCompare(String(b.title)));
        shelvesHost.append(renderShelfSection(`${name.toUpperCase()} · ${shelf.length}`, shelf, stars));
      }
      return names.length;
    };

    render = () => {
      const query = searchKey(search.value);
      const stars = starIds();

      const shown = valid.filter(g => {
        if (selectedGenre === 'Favourites') {
          if (!stars.has(g.id)) return false;
        } else if (selectedGenre === 'Handmade') {
          if (!isHandmade(g)) return false;
        } else if (selectedGenre !== 'All'
          && genre(g) !== selectedGenre
          && !(Array.isArray(g.tags) && g.tags.map(t => searchKey(t)).includes(selectedGenre.toLocaleLowerCase()))) {
          return false;
        }
        if (!query) return true;
        return searchKey([g.title, g.description, g.category, ...(g.tags || []), g.id].join(' ')).includes(query);
      });
      visibleGames = shown;
      columns = shelfColumns();
      shelvesHost.replaceChildren();
      renderFilters();

      const ordered = orderShelf(shown, stars);

      // Recently played gets its own shelf unless that is already the order being
      // shown, where it would just be the same games twice.
      const recent = recentKnown(history, knownIds())
        .map(id => shown.find(g => g.id === id))
        .filter(Boolean);
      if (recent.length && sortMode !== 'recent') {
        shelvesHost.append(renderShelfSection(`⟲ RECENTLY PLAYED · ${recent.length}`, recent.slice(0, RECENT_SHELF_MAX), stars));
      }

      if (sortMode === 'featured') {
        const featured = ordered.filter(g => g.featured);
        const rest = ordered.filter(g => !g.featured);
        if (featured.length) shelvesHost.append(renderShelfSection('★ FAN FAVORITES & FANCADE', featured, stars));
        /*
          And everything else by genre. This used to be one shelf called
          "✦ MORE ARCADE & PUZZLES", which is not a category — it is the games nobody
          marked featured, so the cabinet came with a shelf and a pile beside it, and
          the pile said nothing about the forty-odd games on it. Same games, same
          order inside, but now the shelf under the favourites is the same kind of
          thing as the genre order's shelves: what is in here, and how much of it.
        */
        if (rest.length) appendGenreShelves(rest, stars);
      } else if (sortMode === 'recent' && !recent.length) {
        shelvesHost.append(nothingYet(SORT_BANNERS.recent,
          'Nothing has been opened from this browser yet, so there is no recent shelf to show. Open a game and it will appear here.'));
      } else if (sortMode === 'played' && !distinctPlays(history)) {
        // Drawing all 75 under "MOST PLAYED HERE" when every count is zero would be a
        // banner describing an ordering that has not happened. Say so instead.
        shelvesHost.append(nothingYet(SORT_BANNERS.played,
          'Nothing has been played from this browser yet, so there is nothing to order. Open a game and the counts will start here, and stay here.'));
      } else if (sortMode === 'genre') {
        /*
          One shelf per genre, biggest first, alphabetical inside.

          This is the order for browsing rather than for finding something you can
          already name. With a cabinet this size "everything, A to Z" is a long
          scroll and "featured first" is a list somebody chose once; grouping says
          what is actually in here, and a genre with one game in it gets a shelf of
          its own rather than disappearing into a catch-all.
        */
        appendGenreShelves(shown, stars);
      } else if (ordered.length) {
        shelvesHost.append(renderShelfSection(SORT_BANNERS[sortMode], ordered, stars));
      }

      if (!shown.length) shelvesHost.append(emptyShelf(query));

      status.textContent = statusLine(shown, stars);
    };

    /** Puts the shown games in the order the selected chip promises. */
    function orderShelf(list, stars) {
      const byTitle = (a, b) => String(a.title).localeCompare(String(b.title));
      if (sortMode === 'alpha') return [...list].sort(byTitle);
      if (sortMode === 'touch') {
        // Alphabetical inside each half, so the order is stable and the two groups
        // are still browsable rather than being in whatever order they were dealt.
        return [...list].sort((a, b) => (touchFriendly(b) ? 1 : 0) - (touchFriendly(a) ? 1 : 0) || byTitle(a, b));
      }
      if (sortMode === 'played') {
        return [...list].sort((a, b) => (history.plays[b.id] ?? 0) - (history.plays[a.id] ?? 0) || byTitle(a, b));
      }
      if (sortMode === 'recent') {
        const rank = new Map(recentKnown(history, knownIds()).map((id, i) => [id, i]));
        const at = g => (rank.has(g.id) ? rank.get(g.id) : Number.MAX_SAFE_INTEGER);
        return [...list].sort((a, b) => at(a) - at(b) || byTitle(a, b));
      }
      // Featured first, then anything starred, then alphabetically, so the shelf is
      // stable rather than reshuffling on every render.
      return [...list].sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0)
        || (stars.has(b.id) ? 1 : 0) - (stars.has(a.id) ? 1 : 0)
        || byTitle(a, b));
    }

    /** A shelf whose order has nothing to order yet. Same banner, so the chip still
     *  reads as selected, with the reason underneath it. */
    function nothingYet(banner, message) {
      const sec = make('div', '', 'arcade-section');
      const head = make('div', '', 'arcade-section-banner');
      head.textContent = banner;
      const note = make('div', '', 'empty-shelf arcade-nothing-yet');
      note.append(make('p', message, 'empty-shelf-line'));
      sec.append(head, note);
      return sec;
    }

    /**
     * The empty shelf.
     *
     * Its suggestions are taken from the catalog rather than typed into this file.
     * The old wording named four games by hand, and one of them — "Bloons TD" — was
     * not a title in the catalog at all, so the cabinet suggested a search that
     * returned nothing. A suggestion list that can drift from the data it describes
     * is a list that should be generated.
     */
    function emptyShelf(query) {
      const empty = make('div', '', 'empty-shelf');
      const picks = [...valid]
        .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0))
        .slice(0, 4)
        .map(g => g.title);
      const line = make('p', '', 'empty-shelf-line');
      line.textContent = query
        ? `No games matched "${search.value.trim()}".`
        : 'Nothing is on this shelf yet.';
      empty.append(line);
      if (picks.length) {
        const hint = make('p', '', 'empty-shelf-hint');
        hint.textContent = `Try ${picks.map(t => `"${t}"`).join(', ')} — those are in the cabinet.`;
        empty.append(hint);
      }
      if (query || selectedGenre !== 'All') {
        const reset = make('button', 'Show every game again', 'gbtn gbtn-chip');
        reset.type = 'button';
        reset.addEventListener('click', () => {
          playPop(480);
          search.value = '';
          selectedGenre = 'All';
          render();
          search.focus();
        });
        empty.append(reset);
      }
      return empty;
    }

    /**
     * The count line. It reports only what is known, and when a play could not be
     * written back it says so instead of letting the shelf imply a memory that is
     * not there.
     */
    function statusLine(shown, stars) {
      const parts = [`${shown.length} offline game${shown.length === 1 ? '' : 's'} ready to play`];
      if (stars.size) parts.push(`${stars.size} starred`);
      const played = distinctPlays(history);
      if (played) parts.push(`${played} played from this browser`);
      if (!canRemember) parts.push('this browser has no local storage, so nothing is remembered');
      else if (!historySaved) parts.push('could not be written back, so this session only');
      return parts.join(' · ');
    }

    search.addEventListener('input', render);
    ensureOtherChip();
    render();
  } catch (error) {
    status.textContent = `Unable to load the offline arcade: ${error.message}.`;
  }

  return () => {
    clearTimeout(resizeTimer);
    shelvesHost.removeEventListener('keydown', onShelfKeydown);
    document.removeEventListener('keydown', onDocKeydown);
    window.removeEventListener('resize', onResize);
    player.replaceChildren();
    if (shell.parentNode === root) shell.remove();
  };
}
