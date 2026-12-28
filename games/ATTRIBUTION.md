# Games & Fun — Attribution

Seventy-six games ship inside this repository under `games/cabinet/`, and every one of them plays
with no connection at all: no CDN, no analytics, no web font from somebody else's server, no
request of any kind once the page is open. That is the whole reason the cabinet exists — these are
games for a filtered school network, where a single blocked request can hang a page until it times
out. `tests/cabinet-games.test.js` enforces it against every page in the folder, recursively.

Three kinds of game are in here, and they are marked in the table at the bottom:

- **†** seventeen games are other people's work, taken from GitHub with their licences beside them — Sundial Strait’s beside-file records its author’s invitation instead, there being no licence file upstream to ship.
- **★** eight were written and drawn for this repository.
- **⚠** fifty-one have no recorded provenance. That is a problem and it is written up below rather
  than quietly left out of the table.

## Fetched from their own repositories (†)

Thirteen games were fetched by `scripts/fetch-games.mjs`, which downloads each one from the upstream
ref named in its manifest, looks for a licence file, and refuses the game outright if there is not
one — no licence means all rights reserved, however free the game looks. Each of these ships its
upstream licence beside the artefact: `LICENSE` inside a folder game, or `<game>.LICENSE` next to a
single-file one.

| Game | Upstream | Licence as shipped | How it landed |
| --- | --- | --- | --- |
| Asteroids | <https://github.com/dmcinnes/HTML5-Asteroids> | `MIT (Doug McInnes)` | one HTML document, 286 KB |
| Delta | <https://github.com/jakesgordon/javascript-delta> | `MIT (Jake Gordon and contributors)` | a folder of 39 files, 11933 KB |
| Duck Hunt | <https://github.com/MattSurabian/DuckHunt-JS> | `MIT (Matt Surabian)` | a folder of 10 files, 5001 KB |
| Floppy Bird | <https://github.com/nebez/floppybird> | `Apache-2.0 (nebez)` | one HTML document, 232 KB |
| Gauntlet | <https://github.com/jakesgordon/javascript-gauntlet> | `MIT (Jake Gordon and contributors)` | a folder of 107 files, 16465 KB |
| Pac-Man | <https://github.com/mumuy/pacman> | `MIT (Haole Zheng)` | one HTML document, 216 KB |
| Pong | <https://github.com/jakesgordon/javascript-pong> | `MIT (Jake Gordon and contributors)` | one HTML document, 73 KB |
| Racer | <https://github.com/jakesgordon/javascript-racer> | `MIT (Jake Gordon and contributors)` | a folder of 54 files, 8709 KB |
| Snakes | <https://github.com/jakesgordon/javascript-snakes> | `MIT (Jake Gordon and contributors)` | a folder of 136 files, 15615 KB |
| Snowthrow | <https://github.com/LaurenceScotford/snowthrow> | `MIT (Laurence Scotford)` | one HTML document, 1050 KB |
| Star Crasher | <https://github.com/deathraygames/star-crasher> | `MIT (Deathray Games)` | a folder of 8 files, 42 KB |
| Tetris | <https://github.com/jakesgordon/javascript-tetris> | `MIT (Jake Gordon and contributors)` | one HTML document, 80 KB |
| Zero Distraction | <https://github.com/vaneenige/zero-distraction-js13k> | `MIT (Colin van Eenige)` | a folder of 7 files, 17 KB |

Six of the thirteen were compiled into a single HTML document, because that is what the cabinet
prefers and because a single file cannot quietly lose an asset: the script inlines the stylesheets,
scripts, images, sounds and fonts the page refers to as data URIs, then scans the result for
anything that still looks like a local file and gives up if one is left. Where it gave up — the
seven folder games — the folder is the upstream tree, because the game asks for its own assets from
its own code at runtime and no bundler can find all of those by reading the page.

What was changed in them, all of it:

- One line injected into the page the arcade opens, `<script src="../../arcade-controls.js"></script>`
  (or `../` for a single-file game), which is the same back-to-arcade button every cabinet game has.
- **Pac-Man** shipped as a page on its author's own site, wearing that site's stylesheet, logo,
  project list and a personal analytics script. Eight tags reaching `passer-by.com` were removed.
  They are not the game, and on a filtered network each one is a request that hangs.
- **Floppy Bird** carried one script from `yummy.nebez.dev`. Removed.
- **Delta** asked Google for a webfont. Removed; the title renders in the system fallback.
- **Snowthrow** carried an inline block that built a leaderboard script for `clay.io` at runtime:
  `document.createElement('script')`, then a src concatenated out of a protocol test and a bare
  hostname. The block was removed whole, together with the two-line shim the page installed in
  front of it. The upstream readme says that code "has not been tested with recent versions of
  clay.io and would require an active clay.io game key and ID to function", and nothing the game
  draws comes from that host — all twelve life sprites and the elf, Santa and snowball art are in
  `media/` and were inlined. The one call site, `new Clay.Leaderboard({ id: 0000 })` on the end
  screen, is inside the game's own bytes and was left exactly as it is; `games/arcade-controls.js`
  answers it with a stub whose `show()` and `post()` do nothing. So the leaderboard button on the
  end screen is there and dead. The alternative was a `ReferenceError` thrown inside Impact's
  update loop, which does not cost one button but the whole game.
- Development furniture that is not part of any game was dropped: readmes, build files, editor
  sources, screenshots for the repository's own front page, a 9 MB zip of **Snakes** wrapped as a
  Chrome app, and the font foundry's demo pages that shipped inside it (each of which pulled jQuery
  from Google).

Nothing else was edited. No game logic, art, sound or layout was touched, and the scripts and
stylesheets inside the folder games are the upstream files byte for byte.

Two things worth knowing about the fetch that are recorded here rather than hidden:

- Four of these games (**Gauntlet**, **Snakes**, **Delta** and, in part, **Racer**) bundle long music
  tracks in both `.mp3` and `.ogg`, because the upstream code declares `formats: ['mp3', 'ogg']` and
  picks whichever the browser supports at runtime. Both are kept. That is most of the 58 MB the
  thirteen fetched games add. The cabinet on disk is 233 MB in total, and the difference is games
  this repository did not fetch — including the six that arrived in 1.4.1, which are the largest
  single pages in the folder.
- The upstream comments credit the music in **Gauntlet** and **Snakes** to royalty-free libraries
  (Lucky Lion Studios, PremiumBeat). The code is MIT and the music shipped inside it under that MIT
  notice; this repository did not license the music separately and cannot vouch for it beyond
  repeating what the upstream author wrote.

Four games were vendored one at a time rather than by the fetch script, and are unchanged apart from the injected line:

| Game | Copyright notice | Upstream |
| --- | --- | --- |
| Andromeda Invaders † | `Copyright (c) 2022-2023 Susam Pal` | <https://github.com/susam/invaders> |
| SpacePi † | `Copyright (c) 2014 Jack Rugile` | <https://github.com/jackrugile/spacepi-js13k> |
| Roper † | Martin Magni, mirrored from Fancade | <https://github.com/louis141414/playyyy> |
| Sundial Strait † | No upstream licence file; included at the author’s suggestion, issue #106 — see `sundial-strait.LICENSE` | <https://github.com/Lz020316/sundial-strait> |

Andromeda Invaders, SpacePi and Sundial Strait are the upstream build byte for byte with the one injected line. Their pages do contain
outbound links to the authors' sites, which is theirs to keep and which costs nothing until clicked.

Andromeda Invaders is inspired by the 1978 arcade game Space Invaders but, in its author's words,
"the game characters, gameplay and some technical aspects of this game are very different from those
of Space Invaders".

## Written for this kitchen (★)

Eight games are originals, written and drawn from scratch for this repository: **Toast Breakout**,
**Kitchen Snake**, **Waffle Whisk**, **Syrup Glide**, **Waffle Words**, **Muffin Memory**,
**Toast Tally** and **Bakery Sort**. Each is one self-contained HTML document with no third-party
code, no borrowed art, no build step, and no network requests of any kind — not even a web font.
They share the kitchen palette (ink `#4f2f23`, cream `#fff8e8`, parchment `#fbedcf`), load the same
`../arcade-controls.js` back-to-arcade button as the rest of the cabinet, keep their best score in
`localStorage`, and honour `prefers-reduced-motion` where they animate. Sound is generated with the
Web Audio API, so there are no audio files either.

Each of the eight carries `"handmade": true` in `games/catalog.json`, which is what the
Games & Fun cupboard's **🧇 Handmade** filter reads: the chip is not a genre, so it sits with
★ Favourites at the end of the row rather than among the categories, and the eight behind it are
already in six different categories. The flag is recorded here rather than listed in a source file
because this table is the list, and `tests/games-cabinet.test.js` reads the ★ rows out of it and
compares them with the catalog — so the filter on the shelf and the claim in this file are the same
claim, and a ninth original that is written into one and not the other fails a test rather than
quietly becoming a game the cupboard cannot find.

Two more originals, **Syrup Reflex** and **Spice Sequence**, were removed. Waffle Whisk already
measures a reflex and Muffin Memory already plays a sequence back, so both were a second way to do
something the kitchen could already do — and the two genre shelves they were the only game on went
with them.

## Not attributed, and that is a problem (⚠)

Fifty-one games in this cabinet have no recorded provenance. The catalog claims this repository as
both their origin and their licence, and for those fifty that claim has never been checked and
is unlikely to be true. Several are plainly commercial releases by identifiable rights holders:

Bloons Tower Defense 1–5 (Ninja Kiwi), Celeste (Extremely OK Games), BitLife (Candywriter),
Retro Bowl (New Star Games), Google Dino (Google), Doodle Jump (Lima Sky), Paper.io 2 (Voodoo),
Stickman Hook (Madbox), Level Devil (Unept Games), Johnny Trigger (SayGames), The Impossible Quiz
(Ace Viral), and the Fancade titles Drive Mad, Monster Match, Monster Tracks, Recoil, Speed King
and Stacktris (Martin Magni). Others may well be permissively licensed upstream — 2048 and Radius
Raid both are, as far as their own repositories show — but nothing in this repository records it.

This section is not a legal review and it does not make the situation better by describing it. It
exists because an attribution file that lists those games in a table with no mark on them reads as
though the question had been asked. The honest options are to find each one's real licence and
credit it, or to remove the game, and until one of those happens the cabinet is holding work it has
no recorded permission to hold.

Six more arrived in 1.4.1, all marked ⚠ for the same reason: **Bloons Tower Defense 4** and **5**,
which extend the Ninja Kiwi series already named above, and four **Big Tower Tiny Square** games —
the original, its sequel, an Ice variant and a Neon variant. Nothing in this repository records who
made them or on what terms. The four tower games are Construct exports; each carries its engine,
scripts and fonts as one base64 archive inside the page and unpacks it to blob URLs at load, so they
play with no network at all. One edit was made to the six: **Big Tower Tiny Square 2** opened with a
`<base href>` pointing every relative URL in the document at `cdn.jsdelivr.net`, a content-delivery
network. That tag requests nothing itself, which is why it is easy to miss, but it would have sent
the game's own assets to fetch from somebody else's server. It was removed — the packed archive makes
it unnecessary — and `tests/cabinet-games.test.js` now fails any cabinet page that carries one.

A fifth arrived in 1.4.7, and it is marked ⚠ for the same reason with one difference that
makes it worse: **Big Flappy Tower VS Tiny Square** is a commercial title. The copy in the
cabinet at least says who made it, because the game's own boot page did: `<title>Big FLAPPY
Tower - By EVIL OBJECTIVE</title>` and `<meta name="author" content="EO Interactive Ltd.">`,
generated by Construct 3, with a canonical link to its page on CrazyGames, where it plays free,
and a listing on Steam, where it is sold. No licence travels with any of that. The files came
from a mirror on GitHub whose own `readme` gives the address it copied —
`https://files.crazygames.com/big-flappy-tower-vs-tiny-square/1/index.html` — so the chain runs
from the developer's published build to somebody's unblocked-games site to here, with no
permission recorded at any step.

Three things were done to it, and all three are edits rather than finds:

- it is packed into one file with the same harness as **Big Tower Tiny Square 2** — its whole
  export flattened into a base64 ZIP, unpacked to blob URLs at load, with the boot page that
  the harness replaces left out;
- the mirror's export was missing `fonts/bad-mofo.regular.ttf`, which the game's own stylesheet
  declares. It was taken from a second mirror of the same game, and only after checking it is
  byte-identical to the copy already inside **Big Tower Tiny Square 2**'s archive, so the bytes
  added are the ones the series ships rather than a guess at them;
- the mirror's `readme` and its outer page are not in the archive. Nothing else was removed:
  both audio formats the export carries are in there, and so are the developer's own leftovers,
  including two `- Copy.png` sheets, because deciding which assets a minified runtime will ask
  for is not a call worth making on its behalf.

That leaves five games in the cabinet that are marked ⚠, one of them a title somebody sells.
The honest options have not changed: find each one's real licence and credit it, or remove the
game.

One source was looked at for this release and deliberately not used: `CoolDude2349/Offline-HTML-Games-Pack`,
a pack of single-file "unblocked" games. It has no licence file at all, its own readme says the
games come from the Ultimate Game Stash, and the largest is a 57 MB copy of a commercial title. No
licence means all rights reserved, so nothing was taken from it.

## The whole cabinet

| Title | Category | Entrypoint |
| --- | --- | --- |
| 2048 ⚠ | Puzzle | `games/cabinet/2048.html` |
| Agar.io Lite ⚠ | Casual | `games/cabinet/agar-io-lite.html` |
| Andromeda Invaders † | Action | `games/cabinet/invaders/index.html` |
| Asteroids † | Shooter | `games/cabinet/asteroids-html5.html` |
| Bakery Sort ★ | Logic | `games/cabinet/bakery-sort.html` |
| Big Flappy Tower VS Tiny Square ⚠ | Action | `games/cabinet/big-flappy-tower-tiny-square.html` |
| Big Ice Tower Tiny Square ⚠ | Puzzle | `games/cabinet/big-ice-tower-tiny-square.html` |
| Big Neon Tower Tiny Square ⚠ | Puzzle | `games/cabinet/big-neon-tower-tiny-square.html` |
| Big Tower Tiny Square ⚠ | Puzzle | `games/cabinet/big-tower-tiny-square.html` |
| Big Tower Tiny Square 2 ⚠ | Puzzle | `games/cabinet/big-tower-tiny-square-2.html` |
| Bit Planes ⚠ | Action | `games/cabinet/bit-planes.htm` |
| BitLife ⚠ | Casual | `games/cabinet/bitlife/index.html` |
| Bloons Tower Defense ⚠ | Action | `games/cabinet/bloons-TD.html` |
| Bloons Tower Defense 2 ⚠ | Action | `games/cabinet/bloons-TD-2.html` |
| Bloons Tower Defense 3 ⚠ | Action | `games/cabinet/bloons-TD-3.html` |
| Bloons Tower Defense 4 ⚠ | Action | `games/cabinet/bloons-TD-4.html` |
| Bloons Tower Defense 5 ⚠ | Action | `games/cabinet/bloons-TD-5.html` |
| Celeste ⚠ | Action | `games/cabinet/celeste.html` |
| Delta † | Shooter | `games/cabinet/delta-html5/index.html` |
| Doodle Jump ⚠ | Casual | `games/cabinet/doodle-jump.html` |
| Draw Climber ⚠ | Casual | `games/cabinet/draw-climber.html` |
| Drive Mad ⚠ | Fancade | `games/cabinet/drive-mad.htm` |
| Duck Hunt † | Shooter | `games/cabinet/duck-hunt-js/index.html` |
| Floppy Bird † | Casual | `games/cabinet/floppy-bird.html` |
| Fluid Simulator ⚠ | Casual | `games/cabinet/fluidsimulator.html` |
| Gauntlet † | Adventure | `games/cabinet/gauntlet-html5/index.html` |
| Get On Top ⚠ | Casual | `games/cabinet/get-on-top.html` |
| Google Dino ⚠ | Casual | `games/cabinet/google-dino.html` |
| Idle Breakout ⚠ | Casual | `games/cabinet/idle-breakout.html` |
| It's Raining Boxes ⚠ | Casual | `games/cabinet/itsrainingboxes.html` |
| Johnny Trigger ⚠ | Action | `games/cabinet/johnny-trigger.html` |
| Just One Boss ⚠ | Casual | `games/cabinet/justoneboss.html` |
| Kitchen Snake ★ | Casual | `games/cabinet/kitchen-snake.html` |
| Level Devil ⚠ | Action | `games/cabinet/level-devil.html` |
| Minesweeper ⚠ | Puzzle | `games/cabinet/minesweeper.html` |
| Monster Match ⚠ | Fancade | `games/cabinet/monster-match/index.html` |
| Monster Tracks ⚠ | Fancade | `games/cabinet/monster-tracks.html` |
| Mountain Maze ⚠ | Puzzle | `games/cabinet/mountainmaze.html` |
| Muffin Memory ★ | Memory | `games/cabinet/muffin-memory.html` |
| Ninja vs Evil Corp ⚠ | Action | `games/cabinet/ninjavsevilcorp.html` |
| Offline Paradise ⚠ | Casual | `games/cabinet/offlineparadise.html` |
| OvO 2 ⚠ | Action | `games/cabinet/ovo-2.html` |
| Pac-Man † | Maze | `games/cabinet/pacman-html5.html` |
| Paper.io 2 ⚠ | Casual | `games/cabinet/paper-io-2.htm` |
| Pixel Speedrun ⚠ | Action | `games/cabinet/pixel-speedrun.html` |
| Pong † | Sports | `games/cabinet/pong-classic.html` |
| Racer † | Racing | `games/cabinet/outrun-racer/index.html` |
| Radius Raid ⚠ | Action | `games/cabinet/radiusraid.html` |
| Recoil ⚠ | Fancade | `games/cabinet/recoil/index.html` |
| Retro Bowl ⚠ | Action | `games/cabinet/retro-bowl.html` |
| Rolling Forests ⚠ | Casual | `games/cabinet/rollingforests.html` |
| Roper † | Fancade | `games/cabinet/roper/index.html` |
| Sand Game ⚠ | Casual | `games/cabinet/sand-game.html` |
| Snakes † | Arcade | `games/cabinet/battle-snakes/index.html` |
| Snowthrow † | Action | `games/cabinet/snowthrow.html` |
| Soccer Random ⚠ | Action | `games/cabinet/soccer-random.htm` |
| SpacePi † | Action | `games/cabinet/spacepi/index.html` |
| Speed King ⚠ | Fancade | `games/cabinet/speed-king/index.html` |
| Stack ⚠ | Casual | `games/cabinet/stack.html` |
| Stacktris ⚠ | Fancade | `games/cabinet/stacktris.html` |
| Star Crasher † | Shooter | `games/cabinet/star-crasher/index.html` |
| Stickman Hook ⚠ | Action | `games/cabinet/stickman-hook.html` |
| Sundial Strait † | Puzzle | `games/cabinet/sundial-strait.html` |
| Syrup Glide ★ | Action | `games/cabinet/syrup-glide.html` |
| Territorial Io ⚠ | Action | `games/cabinet/territorial-io.html` |
| Tetris † | Puzzle | `games/cabinet/tetris-classic.html` |
| The Impossible Quiz ⚠ | Puzzle | `games/cabinet/the-impossible-quiz.html` |
| Tic Tac Toe ⚠ | Puzzle | `games/cabinet/tic-tac-toe.html` |
| Toast Breakout ★ | Action | `games/cabinet/toast-breakout.html` |
| Toast Tally ★ | Quiz | `games/cabinet/toast-tally.html` |
| Trap The Cat ⚠ | Puzzle | `games/cabinet/trap-the-cat.html` |
| Waffle Whisk ★ | Puzzle | `games/cabinet/waffle-whisk.html` |
| Waffle Words ★ | Word | `games/cabinet/waffle-words.html` |
| Wordle Unlimited ⚠ | Puzzle | `games/cabinet/wordle-unlimited.html` |
| Zero Distraction † | Memory | `games/cabinet/zero-distraction/index.html` |
| Zrist ⚠ | Casual | `games/cabinet/zrist.html` |

★ = an original, written and drawn for this repository.
† = fetched from GitHub, shipped with its upstream licence beside it.
⚠ = no recorded provenance. See above.
