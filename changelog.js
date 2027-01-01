import { uiIconSVG } from './icons-25d.js';
import { isBackupBuild } from './build-mode.js';
import {
  APP_VERSION, TVBR, KC, TVBR_CYCLE, APP_VERSION_EXTENDED, appVersionLabel
} from './app-version.js';

// Re-exported, because every caller and every test that has ever read the version from
// this module still reads it from this module. `export ... from` on its own would leave
// the names unbound here, and the window below renders with `appVersionLabel()`.
export { APP_VERSION, TVBR, KC, TVBR_CYCLE, APP_VERSION_EXTENDED, appVersionLabel };

/**
 * The kitchen's release notes. Newest first — `openChangelog()` renders them
 * top to bottom exactly in this order, so 1.1 sits above 1.0.1 above 1.0.
 *
 * This lives in the app rather than only in the repo's README on purpose:
 * visitors on GitHub Pages never see repo files, and the release notes belong
 * where the kitchen is.
 *
 * What the build itself is called lives in `app-version.js`, beside the counter that
 * numbers the second list, so that a module needing only the version does not have to
 * pull half a megabyte of prose into the boot path to get it. Nothing on that path
 * imports this file any more: `app.js` reaches `openChangelog()` with a dynamic import
 * from the button that opens the window, which is the moment the notes are wanted and
 * not a moment sooner.
 */
/**
 * Extended minor versions, newest first, backup kitchen only. Each one is a
 * real build a person can open, so each one documents what changed in it and
 * what is known to be rough — that is the whole point of writing them down.
 */
export const TVBR_LOG = [
  {
    version: '1.5.3BKB',
    date: 'December 31, 2026',
    title: 'Sitting on 1.5.3, no badge and a document button',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3F3} Sitting on the shipped 1.5.3',
        items: [
          'This kitchen now sits on 1.5.3 and reads 1.5.3BKB, derived from the release version as before, with both counters still at 0. A straight minor bump off 1.5.2 \u2014 the number moved because the work did, and there was no numbering left to close this time.',
          'The two kitchens still differ only in the name they report: same release underneath, 1.5.3 in the public kitchen and 1.5.3BKB here, because the label says which kitchen a build is served in rather than which release it sits on.'
        ]
      },
      {
        label: '\u{1F5D3} The 2027 badge is gone',
        items: [
          'The countdown in Sir Waffle\u2019s corner was removed rather than retargeted. It counted to the 1st of January 2027 and was written to stop there instead of rolling on under a year its label no longer named, so taking it down is the honest end of it \u2014 the next badge, if there is one, arrives as new work rather than this module with its year edited.',
          'What went with it: the countdown module and its test suite, the badge element and its mount call, the card\u2019s styles with their three dark-kitchen overrides, and the redraw every second the card needed to stay true. The gift tree that shared the corner mounts exactly as it did.'
        ]
      },
      {
        label: '\u{1F4C4} Document mode in Waffle AI',
        items: [
          'A Document toggle joined Web and Image in the composer. While it is on, one instruction layer rides over the persona \u2014 write the whole answer as a single Markdown document inside a file fence \u2014 and the chat\u2019s artifact handling turns that fence into a downloadable .docx under the reply, the same path a file the model was merely asked for already took.',
          'While it is off, nothing changes: the layer is in the prompt only on turns the switch is on for, and because the prompt is built by one shared function, the instruction reaches the browser engines, a key of your own and the server on this host through the same code. It is a prompt rule, not a new model and not a new tool.'
        ]
      }
    ]
  },
  {
    version: '1.5.2BKB',
    date: 'December 29, 2026',
    title: 'Sitting on 1.5.2, a hundred tongues and a door that swings',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3F3} Sitting on the shipped 1.5.2',
        items: [
          'This kitchen now sits on 1.5.2 and reads 1.5.2BKB, derived from the release version as before, with both counters still at 0. Note the shape of the number: 1.5.2 is a minor bump off 1.5.1.5 \u2014 the visitor\u2019s numbering skipped .2 to .4 inside the patch line, and this release closes that line instead of pretending the gap was filled.',
          'The 1.5.1.5BKB entry below keeps its place as the build that first sat on 1.5.1.5; nothing is renumbered because the line moved on.'
        ]
      },
      {
        label: '\u{1F30D} The translate list outgrew the tab row',
        items: [
          'LANGUAGES went from fifteen to 101, with LANG_CODES extended to match; anything in the list missing a code would strand it, so the new pin test walks the whole list and demands a code for every name. The source picker was a hardcoded ten tabs and is now Auto Detect plus the same 101.',
          'A native select element was tried first and the all-tools suite refused it on sight \u2014 zero default controls is a house rule with teeth \u2014 so the pickers are gameTabs-shaped dropdowns built from buttons (langPicker in tools-english.js), with the same {el, value} surface the swap button already used.',
          'The Waffle AI (Strict) warning is drawn in the form now (eng-tr-warning), and the offline-fallback meta line carries the same caution, because that fallback is exactly where a visitor ends up trusting the small model without having chosen it.'
        ]
      },
      {
        label: '\u{1F6AA} The door swing was styled for years and wired today',
        items: [
          '`.cupboard-card.is-opening` has been in style.css since the cupboard cards were drawn, and nothing ever added the class. The click handler now adds it, a cupboard-zoom keyframe plays as the second beat, and navigation waits 820ms \u2014 but only when the transition will really run: the computed transitionDuration is checked, reduced-motion and potato mode skip the wait, and a second click supersedes the first via cupboardOpenTicket.',
          'The reduced-motion rule joined the existing last block rather than opening a ninth: the count of those blocks is pinned at eight by three suites.',
          'Search hits gained their cupboard\u2019s logo the same week: shelfItemCard\u2019s fromSearch path draws shelf-cupboard-badge with cupboardIconSVG(t.cupboard), bottom-left so the heart and the star keep their corners. Cupboard shelves never pass the flag, and the star-utilities pin says so in both directions.'
        ]
      },
      {
        label: '\u{1F4BB} The wrapper learned to check before it fetches',
        items: [
          'desktop/offline_sync.py is new: the build writes offline-manifest.json into dist/ (597 files here \u2014 35 core at 4.7 MB, the rest extras), the wrapper fetches that one file on launch, compares coreDigest, and downloads only what differs, each file sha256-verified against the manifest after landing in a .part sibling. Same digest means zero site bytes move. Extras \u2014 games, runtimes, ONNX builds, weights, 424 MB \u2014 follow in the background after first paint.',
          'The synced copy is served from http://127.0.0.1:18741/ (falling through 18741-18760) instead of file://, because localStorage needs a stable origin and an ephemeral port would re-origin on every launch into an empty kitchen. test-offline-sync.py drives the logic headlessly against a throwaway server: first fetch, warm fast path, changed deploy, deleted file, hostile manifest, offline, cancel.',
          'The release workflow accepts an -rcN suffix and publishes those as prereleases, never latest \u2014 1.0.0-rc1 is the first build cut that way, and the kitchen button keeps resolving to the last full release until an rc is promoted by hand.'
        ]
      }
    ]
  },
  {
    version: '1.5.1.5BKB',
    date: 'December 29, 2026',
    title: 'Sitting on 1.5.1.5, badges off and the ceiling doubled',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3F3} Sitting on the shipped 1.5.1.5',
        items: [
          'This kitchen now sits on 1.5.1.5 and reads 1.5.1.5BKB, derived from the release version as before, with both counters still at 0. The visitor\u2019s numbering jumps from 1.5.1.1 to 1.5.1.5 \u2014 .2, .3 and .4 were never cut, and no entry here pretends they were.',
          'The 1.5.1.1BKB entry below keeps its place as the build that first sat on 1.5.1.1; nothing is renumbered because the number skipped.'
        ]
      },
      {
        label: '\u{1F9F9} The heading chips are deleted, not hidden',
        items: [
          'changelogChips returns the kind chips only now. changelogGroupChips, changelogChipLabel and HEADING_MARK are deleted from changelog.js; releaseMatches no longer reads a group out of the state; the click handler has no mark branch; the renderer\u2019s pressed test is a kind comparison; and the empty-card sentence lost its \u201cparagraphs marked\u201d clause.',
          'Ten tests that pinned chip counts, caps, tie-breaking and label clipping went with the machinery, replaced by one pin that no chip anywhere is built from a heading \u2014 every drawn chip is a kind in both kitchens, and a stale group left in the state narrows nothing. The two tests that emptied the card with a mark chip over a version now empty it with the test-builds kind over a release\u2019s version instead.'
        ]
      },
      {
        label: '\u{1FA9F} The ceiling doubles and the charge halves with it',
        items: [
          'CONTEXT_CEILING_TOKENS is 32768 and the contextTokens control tops out at the same number, so the slider and the resolver cannot disagree. The affordability charge in contextWindowFor halved in the same breath, to 2048 tokens per reported gigabyte: the KV cache of the shipped 1-3B models runs to roughly 30-115 KB a token, so a thousand tokens of window costs a few hundred MB of cache and about half a gigabyte of charged headroom still leaves the weights their room.',
          'navigator.deviceMemory is capped at 8 GB by the spec, so 16384 is the reachable top on a reporting device however the slider is set, and a device that reports nothing is still assumed to hold 4 GB, reaching 8192. With nothing set, every engine still gets exactly the window it shipped with \u2014 the ceiling test asserts that first, before any of the new numbers.'
        ]
      }
    ]
  },
  {
    version: '1.5.1.1BKB',
    date: 'December 29, 2026',
    title: 'Sitting on 1.5.1.1, sending turns as turns',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3F3} Sitting on the shipped 1.5.1.1',
        items: [
          'This kitchen now sits on 1.5.1.1 and reads 1.5.1.1BKB, derived from the release version as before, with both counters still at 0. A patch release is shared by both kitchens, not counted by either.',
          'The 1.5.1BKB entry below keeps its place as the build that first sat on 1.5.1; nothing is renumbered because a patch landed on top of it.'
        ]
      },
      {
        label: '\u{1F9E9} No fold behind this door either',
        items: [
          'Local turns here go out as separate messages too \u2014 same source, same removal. The collapse that folded a whole conversation into one labelled user turn is deleted from the engine both kitchens run, not switched off.',
          'The fitting that keeps a long chat inside a small window is unchanged behind the door: oldest turns give way first, old answers are digested rather than dropped, and what a visitor typed is never rewritten.'
        ]
      },
      {
        label: '\u{1F50D} Checked in both kitchens',
        items: [
          'The turn-order tests were re-pinned to the pass-through shape, and the thinking-cap tests still drive the real sending pipeline rather than a copy of it.',
          'Whatever a small model does with plain turns now is at least the model\u2019s own doing, visible in the open, instead of a fold it had to decode before it could answer.'
        ]
      }
    ]
  },
  {
    version: '1.5.1BKB',
    date: 'December 29, 2026',
    title: 'Sitting on 1.5.1, with the guest out',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3F3} Sitting on the shipped 1.5.1',
        items: [
          'This kitchen now sits on 1.5.1 and reads 1.5.1BKB, derived from the release version as before. Both counters stay at 0: a patch that takes a game out of the cabinet is door content lost in both kitchens together, not a build of a cycle that counts.',
          'The 1.5BKB entry below keeps its place as the build that first sat on 1.5; nothing is renumbered because a patch landed on top of it.'
        ]
      },
      {
        label: '\u{1F9F9} The guest is out here too',
        items: [
          'Sundial Strait is removed in this kitchen on the same terms as the public one, because it is the same source: the file, its cabinet entry, its tile and the licence note that recorded its author\u2019s suggestion as an invitation are all gone, and the cabinet here is back to seventy-five games as well.',
          'The author\u2019s clarification stands in issue #106 and the correction is recorded in the public notes: the suggestion was for review only, permission was never given, and neither kitchen distributes the game any longer. The original stays linked from the 1.5.1 notes, at its author\u2019s own site.'
        ]
      },
      {
        label: '\u{1F50D} Checked in both kitchens',
        items: [
          'Counts were re-pinned at seventy-five on both sides of the door, the attribution table lost its row, and the absence is pinned by a test of its own rather than left to a reader\u2019s memory.',
          'A download of 1.5 or earlier still holds a local copy on whoever fetched it; nothing in either kitchen can reach into that, and nothing here fetches the game again.'
        ]
      }
    ]
  },
  {
    version: '1.5BKB',
    date: 'December 29, 2026',
    title: 'The candidate shipped, so this kitchen sits on 1.5',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3F3} The cycle is closed',
        items: [
          '1.5 has shipped, and the candidate below this entry is the build it shipped as. This kitchen is therefore a build *of* a release that exists rather than work toward one that does not, so it reads 1.5BKB \u2014 the kitchen spelling \u2014 and both counters have reset to 0, the snapshot counter and the candidate counter alike. The entries below keep the numbers and spellings they were built with: five snapshots, one candidate, and the candidate is the one that made it.',
          'The label is derived from the release version now rather than from the cycle and a counter, because there is no open cycle left to number this build in. When the next cycle opens, its first snapshot or candidate takes the counter up again at 1, in whichever spelling that build earns.'
        ]
      },
      {
        label: '\u{1F5C4} The shelves, defined in one place',
        items: [
          'The restructure this build was carrying is in both kitchens, because it is the same kitchen underneath. Every cupboard is now declared as plain data in one file, and one loader file loads the eight utility workshops and says which cupboard each one serves \u2014 where the boot code used to import all eight and choose between them with a chain of conditions at the moment a tool opened. The doors, the search, the counts and the order are unchanged: the same 151 utilities on the same ten shelves, arrived at by a shorter path.',
          'Nothing behind the door was gained, lost or moved by the tidy-up, which is exactly why it could ship between the doors without either one becoming a different kitchen from the other.'
        ]
      },
      {
        label: '\u{1F9E0} Memory, kept on the device',
        items: [
          'The local memory plugin shipped publicly in 1.5 and runs here too, on the same terms: facts the visitor states about themselves, kept in this browser\u2019s own storage, searched back per message and offered only to turns answered by the open models on this device. A turn going out on the visitor\u2019s own key never carries it, in either kitchen.',
          'The switch, the remembered count and the one-click forgetting live in Settings in both kitchens, and off means off: nothing is extracted, searched or injected while it is off, and forgetting leaves the switch exactly as it was set.'
        ]
      }
    ]
  },
  {
    version: '1.5KC1',
    date: 'December 27, 2026',
    title: 'The candidate that clicks everything first',
    tvbr: true,
    groups: [
      {
        label: '\u{1F50E} Pressed, not just present',
        items: [
          'This candidate carries no new surface. Its work is a QA pass over the backup kitchen\u2019s Settings, driven in a real DOM through the real buttons \u2014 the theme mixer builds its six pickers, a swatch click lands, Save persists the name and colours, and reopening Settings restores them; the second-engine switch flips both ways; the on-screen log shows and clears from its own buttons; the sound, potato and personalization switches flip and say so. The suite is tests/kc1-qa-settings.test.js, and its guards were mutation-checked: removing the picker build or the value restore turns it red at exactly the affected test, which is the same shape the mixer bugs\u2019 green suites lacked.',
          'The mixer is why this candidate exists. Its pickers were not built at all in the first 1.4.10 cut and not restored in the second, through two suites that read the source and pressed nothing \u2014 a name box above six empty slots, saving the fallbacks. The click-through suite is what makes that class of bug catchable rather than reportable.',
        ]
      },
      {
        label: '\u{1F9EA} The baseline, taken before claiming anything',
        items: [
          'The baseline was taken against a pristine tree at the merge base, the same suite, failure titles diffed: 27 failures, the permanent set \u2014 Chromium-only suites that need a real browser and date-sensitive ones \u2014 and no new title joined it for this build. A passing suite was treated as the start of the question, not the answer: the mixer bugs shipped through two green suites that read source and pressed nothing, because the code and the tests agreed with each other and both disagreed with the screen.'
        ]
      },
      {
        label: '\u{1F3F7}\uFE0F A candidate, put forward for 1.5',
        items: [
          'The label is derived, as the snapshot label was: APP_VERSION_EXTENDED is `${TVBR_CYCLE}KC${KC}` \u2014 cycle, candidate word, candidate counter \u2014 because 1.5 does not exist yet and this build is work put forward for it, which is what KC has always meant. The snapshot counter stays at 5: five snapshots were built in this cycle and keep their numbers, and a candidate does not renumber them. The public kitchen still reports 1.4.10 and shows none of this; TVBR_LOG is the backup kitchen\u2019s list alone.',
          'What is not claimed: nothing in this candidate was witnessed in a real browser. The Settings pass ran in jsdom against the shipped app.js; the Chromium suites still run only in CI, and the backup door\u2019s cipher flow was not exercised end to end for this build. KC says put forward, not proven \u2014 1.5 may take this build, part of it, or none of it.'
        ]
      }
    ]
  },
  {
    version: '1.5S5',
    date: 'December 23, 2026',
    title: 'The second engine moved up beside the row it answers, and the doors left Settings',
    tvbr: true,
    groups: [
      {
        label: '⚙️ The switch is where the question is',
        items: [
          'The row for webgllm sat at the very bottom of Settings, after Fallback Order, which is the last of the three Experienced Users Only rows. Reading top to bottom, the second engine arrived as the final item in a long modal — after temperature, after power controls, after the ladder — which is a place nothing gets read. It is now directly under Fallback / Runtime Mode.',
          'That row answers one question: which engine runs this model on this device. The switch adds an engine to the same answer, so it belongs inside the same question rather than three sections below it. The category was already on screen and the control was not in it.',
          'It is placed after that row\u2019s own two lines rather than between them, because a test in the BYOK suite pins the sub-label and its pill grid as adjacent siblings with nothing between them — the check that proved the AI section survived the build split. Moving a row into a pinned pair would have broken an assertion about something else entirely, and the failure would have read like a regression in the BYOK work.',
          'The hiding rule follows the row unchanged, and needed no edit: it walks to the previous element sibling and checks it is a sub-label rather than counting positions, so a row that moves keeps its own heading hidden with it. A rule written against structure survives a move; a rule written against an index does not.'
        ]
      },
      {
        label: '🚪 What this build gained from a public change',
        items: [
          'The three doors are a window in the nav of both kitchens, so this build has the window too — and lost the Settings row it had for one release. Nothing about the doors is behind-door content, which is why they are in both; the reason the counter still moves is the row above.',
          'One door behaves differently here and only here. The bug door gains a line naming the on-screen log and the button that puts its last eighty lines on the clipboard, because that log exists behind the door and not in public. A line pointing at a button that is not there is worse than no line, so it is drawn from the same build check that draws the rest of the door-only surface, and a test asserts it is absent in public.',
          'The window reaches the log by asking, not by being told. `consoleLogShipped()` is the same question the AI panel asks before drawing the button, so the two cannot disagree — which is the failure worth avoiding, because a note promising a button the panel decided not to draw is a note about a different build than the one on screen.'
        ]
      },
      {
        label: '🧪 Placement is asserted, not remembered',
        items: [
          'The row\u2019s new position is pinned by four index comparisons rather than by one existence check: under Fallback / Runtime Mode, above Temperature, above Fallback Order specifically, and after the runtime row\u2019s pill grid. An existence check would have passed at the bottom of the modal, which is where it was, and would pass again the next time somebody appends a row.',
          'That is the shape of the mistake this release is about. Both the Settings row and the arcade footer link existed, worked, and were in the wrong place, and every test that covered them passed — because each asserted that the thing was there and none asserted where. The new tests assert order in the document and absence by id.',
          'Nothing here was witnessed in a browser and nothing here needed to be. The window is markup and a mount function, driven against a real DOM in the tests: three doors in the order the data gives them, each href opening the form for its own kind with the six parameters and no device invented, the promise above the buttons, the doors last in the card, and a click on a door that leaves the window open.',
          'The second engine is still unrun, and moving its row does not change that. No WebGL context has been created by this code, no shader has compiled and no token has come out of it; what moved is where the switch sits, and the switch still starts off in both kitchens that have it.'
        ]
      }
    ]
  },
  {
    version: '1.5S4',
    date: 'December 22, 2026',
    title: 'A second engine behind a switch, for the devices that have no WebGPU',
    tvbr: true,
    groups: [
      {
        label: '🎛 A second engine, switched off by default',
        items: [
          'webgllm sits beside WLlama in this build and nowhere else. It is drawn in the door kitchen only, behind one switch that starts off, and in the public kitchen the row is not hidden but absent — a switch for a runtime that build does not carry is a control that cannot do what it says. Turned off, nothing about any model changes: the ladder is byte-identical to the one 1.5S3 built, and two existing suites pin those exact orders and still pass unedited.',
          'The engine is two megabytes of JavaScript and no WebAssembly at all, which is the part that makes it interesting here. It writes its own kernels — GLSL ES 3.00, translated to WGSL where a browser has WebGPU — rather than compiling anybody else\u2019s, so it needs no cross-origin isolation and no SharedArrayBuffer. Those two headers are what this repository measured and rolled back, and every other candidate engine that could run an arbitrary published model turned out to require them.',
          'The import is inside the function that runs a turn and nowhere else in the repository, which is asserted rather than intended. A module-level import would be fetched by every page including the public kitchen that can never call it, so two megabytes would arrive on a phone for a rung that is off. The gate that refuses a model webgllm cannot run is checked before that import, so a refusal costs nothing and is not a download.',
          "The switch reads 'true' rather than \"!== 'false'\", which is the opposite of the smart-prompt switch beside it. That one is on unless somebody turned it off; this one is off unless somebody turned it on, so a value an older build wrote, or a hand edited one, falls on the off side. It is also the reason the earlier decision to delete a switch rather than default it does not apply here: that switch defaulted a behaviour everybody should have had, and this one gates a thing that is not finished."
        ]
      },
      {
        label: '⚠️ Why it is narrow, said plainly',
        items: [
          'It runs twenty models and not one of them is on the menu. webgllm takes a repository id from its own closed list — the LiquidAI LFM2, LFM2.5 and LFM3 families, one Qwen 3.5 2B, and their ONNX mirrors — and refuses anything else before a byte is downloaded. All eighteen rows in the shipped table were checked against that list and none is on it, so the rung fires for a model somebody searched for and never for one they picked. That is asserted as a test, not left as a comment, because the day it stops being true is the day the note beside the switch starts lying.',
          'The reason is not effort and it is worth understanding rather than resenting. WebGL 2 is OpenGL ES 3.0 and has no compute shaders — compute arrived in ES 3.1, and the proposal to backport it was abandoned in favour of WebGPU. So a WebGL 2 engine has to hand-write fragment shaders per architecture, one output texel per fragment, and that is a fixed cost per model family rather than per release. An engine that compiles kernels for any published model needs a compute API, which is exactly what these devices do not have.',
          'What that buys, on the hardware it is for, is not nothing. The engine\u2019s own published numbers on a flagship phone through a translation layer over a mobile GPU are 121 tokens a second on the prompt and 13.1 on the decode for a 1.7B model, with no numerical drift against its WebGPU path and no frame over a hundred milliseconds. Read against a single-threaded WASM heap — which is what a device with no WebGPU and no isolation headers gets from this kitchen today, and which a third party measured at 13.9 tokens a second for a model twelve times smaller — that is the size of the gap this rung is standing in.',
          'None of those numbers were produced here and none of them can be. There is no browser in the sandbox this was written in, so no WebGL context has ever been created by this code, no shader has compiled and no token has come out of it. The 466-tokens-a-second figure that circulates for this engine is a native Metal backend on a tablet, which is a different engine entirely and does not transfer to a browser.'
        ]
      },
      {
        label: '🪜 Where the rung sits, and why there',
        items: [
          'Ahead of the CPU rungs and behind the WebGPU ones, and the placement is the whole feature. On a device with no adapter, `gpuPreferred` is false, so a step ordered by that flag lands last — behind single-threaded WASM, with a working GPU sitting unused. Ahead of the CPU steps it is tried first on exactly the hardware it exists for, while a device that does have WebGPU still reaches the compiling engine before it, because that one covers every published model and this one covers twenty.',
          'The step is labelled for the log and the attempt list but is deliberately absent from the pinnable list, so the fallback-order row cannot offer it. That row is drawn in both kitchens, and a rung the public one can never reach would be a control that lies about what it controls. The label exists anyway because a step with no label prints as its id.',
          'The attempt is reported as forced, and that is the honest reading rather than a pessimistic one. Forced means a step is in the chain because somebody put it there and not because the hardware said it could run, and this kitchen never asks a device whether it has WebGL 2 or the float-render-target extension that a WebGL 2 engine actually needs. A probe that read both is what would turn this into a measurement; until one exists, claiming availability would be a guess wearing a measurement\u2019s clothes.',
          'A wedged attempt discards this engine and not the one beside it. The teardown that runs when an inference stops answering had two branches and a fallthrough, so an unknown kind disposed the ONNX models — which on a webgllm stall is the one engine that was still working, and the ladder would then have failed a second time for a reason nobody could see. Discarding the wrong runtime is worse than discarding none.'
        ]
      },
      {
        label: '🧪 Tested, and not witnessed',
        items: [
          'Twenty-three tests, and the one worth naming is the drift guard. The list of twenty models is a copy, made because reading the package at runtime means importing two megabytes to decide whether to import two megabytes — and a copy is a copy until something checks it against the original. A test imports the installed package and compares the two. It caught four mistyped entries while this was being written, all of them a vision variant attributed to the wrong publisher, which is precisely the error a copy makes and a reader does not see.',
          'The rest pins the gate, the order on both kinds of device, the switch\u2019s default and its behaviour with a stored value it did not write, the refusal before the import, the single dynamic import in the whole repository, the row being drawn only behind the door, and the two sentences on screen being read out of the module rather than written into the markup. A switch whose explanation lives in the markup drifts from the switch whose behaviour lives in the module, and only the person holding the device notices.',
          'The prompt goes through the same token fitter as the other two local paths, with the same arithmetic: the window, minus the reply that was asked for, minus the margin. That is the part easiest to get quietly wrong, because a second engine with its own idea of how much history to send answers a different question from the one the visitor can see on screen. Reasoning is counted and not shown, for the reason the browser path already has — and one of the twenty models is a Thinking build, so it is not a hypothetical.',
          'What is not tested is the inference, and it cannot be from here. The gate, the order, the switch and the bundle boundary are all verified; the turn is written and reviewed and not witnessed. The window is set to a sixteenth of what these models support, because a key-value cache is allocated rather than paged on a phone and the engine\u2019s own measured peak on a flagship was 1403 MiB of retained textures at its default budget. That number is a judgement and not a measurement, and it is the first thing to revisit on a device.'
        ]
      },
      {
        label: '🔮 One runtime, not two',
        items: [
          'The row says where this is going, in the interface and not only in these notes, because two runtimes behind a switch reads as a choice somebody has to make — and the reason it reads that way is that this is the first step of one thing rather than two features. One engine that runs whatever either of them can, and picks per device, is the intention. A visitor who turns the switch on is helping find out what that takes rather than choosing a side.',
          'What a combined runtime actually needs is not a merger of two APIs. It is a decision procedure: which engine can run this model on this device, asked before anything is downloaded, answered from facts this kitchen does not currently gather. The missing fact is the one named above — whether WebGL 2 is present and whether it can render to a float target — and gathering it is a smaller piece of work than the switch was, and is the thing that would make the switch unnecessary.',
          'Until then the honest description is a second engine beside the first, narrow, unrun, and off. The alternative would have been to ship nothing because the coverage is twenty models, and the devices this is for have no other GPU path at all — which is not a reason to accept the narrowness, but it is a reason to put it behind a door where somebody can find out what it is worth.'
        ]
      }
    ]
  },
  {
    version: '1.5S3',
    date: 'December 22, 2026',
    title: 'Utility Studio is deleted rather than hidden, and the language it was written in stays',
    tvbr: true,
    groups: [
      {
        label: '🧨 The studio is gone',
        items: [
          'Five modules and 182,586 bytes are deleted: the studio itself at 92,661, then its element palette, its project library, its AI bridge and its workbench. With them go the header button that read "Build your own" and was the only door into it, the function that opened it and the window chrome around it, its tile in the icon set, 1,098 lines of stylesheet that nothing else wore, and the two suites that tested the bench and its library. The commit took 7,492 lines out of the repository and put 82 back.',
          'Deleted rather than put behind a flag, because a failed experiment left in the tree keeps looking maintained: it gets refactored, it gets counted in totals, and it gets described to the next reader as a feature. Three shapes were tried for it and all three were the same mistake in different sizes — a tool filed on a cupboard that belonged to something else, then a cupboard of its own, then a button in the header — because a cupboard answers "what kind of utility is this?" and the studio was never a utility. It was the place you made one.',
          'Both kitchens still resolve the same 136 utilities across the same nine cupboards, exactly as before, and that is the part worth stating: the studio was never in the catalogue. Nothing on any shelf moved, so the only visitor who notices is one who had the door open and used the button.',
          'Four numbers in this build moved with it and are corrected here rather than left to mislead whoever reads them next. A tool teardown had five call sites and has four. The console log had four gated blocks and has three, and two log buttons and has one. The catalogue claimed this kitchen answers 137 utilities, which has not been true since 1.4. And six test files carried accurate history about where the studio was staged and where it ended up, each closing on the sentence "it is a button in the header now", which stopped being true.'
        ]
      },
      {
        label: '📜 What stayed is the language',
        items: [
          'waffle-script.js is still here: the parser, the scheduler and the word lists, 58,566 bytes, no DOM anywhere in it, with its document and its tests. It survived its only host untouched because it has no imports at all — nothing inside it ever knew the studio existed, which is the one decision in the whole experiment that aged well.',
          'Nothing imports it and no button reaches it, so it is not a feature and the kitchen claims it nowhere. Its document opens by saying so, and writes down why it is worth keeping: a parser with no interface is a smaller thing to revive than a language nobody wrote down, and the language is the part that cost the most thinking.',
          'Scripts written for the studio have nowhere to run in this build, and there is no translator. Every mention of the studio in the entries below this one is history and stays exactly as it was written, because relabelling an entry would rewrite the record of a build a person can still open.'
        ]
      },
      {
        label: '🪶 The fifth tower game',
        items: [
          'Big Flappy Tower VS Tiny Square shipped in the public release as 1.4.7 and is in this build too: one 20.88 MB HTML file, 160 assets of a Construct 3 export unpacked in memory at boot, no network and nothing cross-origin.',
          'It carries ⚠ in the attribution table rather than †, because there is no licence for it anywhere — not on the mirror it came from, not on the publisher page, which sells a different game in the series. The fetch script would have refused it, and the table says that out loud along with the provenance recorded in place of a permission.'
        ]
      },
      {
        label: '🔎 The search that replaced the picker',
        items: [
          'The picker is deleted rather than re-sourced, which is the second time this feature has been taken apart: it shipped as a card of verified models, then as a shop beside that card, then as a list of what the device had, and each of those was a fixed menu with a different excuse. What is here now is a window in Waffle AI with a box, a kind switch and a column of rows, and the only list this repository still writes down is the catalogue the fetch script prices.',
          'Three modules carry it and none of them touch each other through the DOM. The search module has no DOM, no storage and no imports, and every request it makes in a test is made against a fetch handed to it — the only way any of it can be checked from a repository with no route to that host. The report module builds one string and nothing else. The panel lives in the AI window, paints into the window it already built rather than rebuilding it, and rebinds its rows after every paint, because a handler on a node that is no longer in the document is a handler on nothing.',
          'A stored choice is still honoured against the catalogue, so clearing a cache does not quietly move somebody to a different model, and an id nothing can load falls back to the default. The default changed to the model with a device log behind it, which cost two things that had been true by accident: the fetch order had to stop being cheapest-first, or the budget would fill with small models and leave out the one every visitor meets, and the browser path had to learn the soft switch the server path already used, because a reasoning model answers in a field the reader counts and does not show.',
          'The pause is gone and the gate is the device. What that removed was a function returning true for everybody and a notice saying the feature was off in this release; what it added is one exported sentence, read by the run and by Settings, that says what this browser is missing and that there is no smaller path behind it. The run still refuses before it creates a progress bubble it cannot fill, and the order is pinned, because the failure mode is a bar that announces a picture and then explains itself.',
          'Every claim here is a text pin or a module call, and there is no browser in this sandbox to drive any of it. The scroll containment on the results list is the exception that proves the rule: it was found by a finger on a phone reaching the end of the list and scrolling the conversation behind the window, not by reading the sheet, and it is now pinned as three properties in the stylesheet so the next window built inside this shell inherits it.'
        ]
      },
      {
        label: '⚡ Bigger prompt batches, with the switch deleted rather than defaulted',
        items: [
          'The switch is gone from three files and not merely set to on: `KEY_WLLAMA_TURBO` and its two accessors are out of the model module, the row and its heading are out of the settings markup, the drawing code and its handler are out of `renderSettingsModal`, and `.settings-exp-wrap` is out of the stylesheet. A defaulted switch would have left a preference that can disagree with the code, and a stored `false` from an older build would have kept throttling the device that set it.',
          '`wllamaBatch(gpu, boosted)` now returns four times the shipped number and takes the retreat as a parameter rather than as a preference, so nothing outside the loader can leave it down. The load loop went from two attempts to three, and each one gives something up instead of repeating the last: the GPU backend first, then the batch. The classifier that decides is broad on purpose — a heap that is too small is reported in whatever words llama.cpp, the WASM runtime or the browser happened to use — and it is checked after the GPU one, because a backend that died mid-load says "abort" and wants the CPU build rather than a smaller batch.',
          'What cannot be checked from here is the retry, and it is the load-bearing half. There is no browser in this sandbox, so no load has ever failed on a small heap in front of these tests: the classifier, the attempt count and the order of the two checks are pinned as text, and `wllamaBatch` is called directly for both paths and both states. What that means in practice is that the number everybody gets is verified and the recovery is written and reviewed but not witnessed, and a device that cannot hold four times the batch is the one that will find out first.'
        ]
      },
      {
        label: '🧹 The rest of the list, and what the pins said about it',
        items: [
          'RUNTIME_CACHE, RUNTIME_PREFIX, RUNTIME_MAX_AGE_MS, RUNTIME_MAX_BYTES and RUNTIME_QUOTA_FRACTION are the whole of the offline runtime feature, and the activate handler’s prune exempts the first of them by name. Every other cache in the worker is a version of the shell and is meant to die with its build, so a runtime cache wearing the same prefix was being deleted on every deploy until it was excused — and that exemption is the difference between fetching a runtime once and fetching it once per release.',
          'The worker is tested by evaluating its own source, read back out of the build config, in a sandbox with a stubbed cache, network and quota: eleven tests, and nine mutants run against them. One of the nine moves the runtime route below the size check, which is where it would have landed had the insertion been made a few lines lower, and the whole feature would have been silent rather than wrong.',
          'waffle-chat-export.js has no DOM, no storage and no network in it, and every input is a parameter including the clock, so thirteen tests need nothing but node. Fourteen mutants, all caught — including one that stops escaping a less-than sign, which does not always make a live element: it lets the tag swallow the words after it, and the assertion that fails is the one about your text still being readable.',
          'isHandmade() reads handmade: true off the catalogue, SPECIAL_FILTERS names the two chips that are not genres, and both chips carry data-not-genre so the rebuild and the test can tell them apart without naming either. Twelve mutants, including one that takes a star off an attribution row and one that puts the header count back a game. The shelf’s own genre test was widened at the same time, from naming one special chip to reading the mark, so a third filter that is not a genre does not need it rewritten.',
          'The dead code by name: disposeWaffleAI, getWllamaRuntimeHints, setPowerUnlocked, traceAsync, storageFacts, and an internal integer() helper that had never been called; plus nine imports — WAFFLE_AI_LOCK_MESSAGE, playSquish, GAMES_HISTORY_KEY, isBackupPage, createLayer, copyToClipboard, IMAGE_MODELS, imageCacheInfo and clearImageModelCache. isPowerUnlocked stays, because two call sites and a test read it and only its setter twin was dead.',
          'Two pins broke on the way and one of them was the useful kind of wrong. An import list written as a single literal regex went stale the moment three names came out of it, so it asserts membership now: each name that must be imported, and each that must not be. The other counted exactly two call sites of answeringLabel(), and the third one this feature added was not a pin to widen — asking what would answer now, in order to head a transcript, names a model that never saw the conversation for anybody who switched halfway through it. The header line is gone and each turn names itself off the messages, where the chat had already written it.',
        ]
      },
      {
        label: '📦 What 1.4.7 took with it, and why the counter moved anyway',
        items: [
          'A public release came after this build: 1.4.7, carrying the fifth tower game and nothing out of this cycle — no studio, no project library, no language functions, because the studio this cycle was carrying is now deleted rather than shipped. That makes it the ninth release to move the public version and leave an open cycle open, and the third to leave one open by carrying nothing out of it at all, after 1.2.12 and 1.4.6.5.',
          'The counter went to 3 for a reason of its own and not for the release. This is a different build than the one that was here: five modules lighter, 1,098 lines of stylesheet gone, 111 fewer tests, and a language with no interface sitting in the tree on purpose. A release that ships part of an open cycle leaves the cycle counting, and a build that changes underneath an open cycle takes the next number in it.'
        ]
      },
      {
        label: '⚠️ Still rough',
        items: [
          'None of it has been rendered. The stylesheet deletion was done by line range with assertions on the text at both boundaries and on the comment that had to survive next door, and the eight reduced-motion blocks still count eight, but there is no browser here and the only judge of a layout is a screenshot somebody else takes.',
          'The rest of the 1.4.7 list has shipped: runtimes that keep working offline once they have been fetched, a save button on Waffle AI, a handmade filter in the games cupboard, and the dead code left behind by all of it. One half of one item did not ship, and it is worth being exact about why. The ask was for the handmade filter with the games that need a model, and there is no game in the cabinet that needs one — every page in that folder is asserted by a test to make no request of any kind once it is open, which is the reason the folder exists. A game that needed a model would have to live outside the cabinet, which is a different feature and was not built. Image generation is no longer on that list, and the reason is worth stating because it is the opposite of what was asked for: it was not unpaused, it was re-gated, and a browser with no WebGPU still gets no picture — what changed is that the browsers which could always draw one are no longer told they cannot.'
        ]
      }
    ]
  },
  {
    version: '1.5S2',
    date: 'December 21, 2026',
    title: 'The gifts behave like utilities now, and the label moves because 1.5S1 shipped',
    tvbr: true,
    groups: [
      {
        label: '🎁 The gifts behave like utilities now',
        items: [
          'The day-two gift is called Snowy Calc 1900 everywhere a person reads it — the page title, the heading, the model plate on the case — instead of the internal slug in shouty kebab-case that the other three gifts never had to wear.',
          'Its keypad keeps every key it prints. The root, pi and factorial keys used to hand the parser shapes it rejected, and the case then told the visitor to press a character it does not have a key for; implicit multiplication and a bracket that closes itself are what the keys now mean.',
          'The 1900 chassis stacks below 640px instead of holding two columns at every width. The old rule said a calculator that stacks is a different calculator; a phone answered by clipping the keypad off the right edge of its own case.',
          'A test drives the keypad for the first time in this repository. Nothing pressed a gift before, which is the entire reason a calculator that could not multiply shipped, got wrapped, and reached a tester before it reached a test.'
        ]
      },
      {
        label: '📦 What 1.4.6 took with it',
        items: [
          'The three public items this build was carrying shipped as 1.4.6: a gift you can keep as one HTML file, a kitchen that zooms out below 1200px, and an AI bubble that lists what the turn did. The label therefore moves, because 1.5S1 is now a build that shipped rather than one that is coming.',
          'The counter went to 2 rather than resetting, which is the rule as written: a release that ships part of an open cycle leaves the cycle counting, and 1.3.5, 1.3.10, 1.3.11 and now 1.4.6 are the four cases that prove it.'
        ]
      },
      {
        label: '🖥 1.4.6.5 shipped and moved nothing here',
        items: [
          'A public release came after this one: 1.4.6.5, a Windows app button in the kitchen nav linking the wrapper this repository builds from source on a Windows runner and publishes as a release asset, with its three warnings handed over one click apart. It carried nothing out of this cycle — no studio layout, no project library, no language functions — so the counter stayed at 2 and this build is still 1.5S2.',
          'That makes it the eighth release to move the public version and leave an open cycle open, and the second to leave one open by carrying nothing out of it at all, after 1.2.12.'
        ]
      },
      {
        label: '⚠️ Still rough',
        items: [
          'The art pass on the other three gifts is a palette remap, done by mapping their cold blues onto the cream and tan the kitchen uses, and it was done unseen. It is a change of clothes, not a redesign, and a screenshot is the only thing that can judge it.',
          'The tester previews are still here. They were half-removed when the gifts turned out to be broken, and the removal was put back rather than shipped half-done; the deletion is a decision that still owes an answer.'
        ]
      }
    ]
  },
  {
    version: '1.5S1',
    date: 'December 21, 2026',
    title: 'The 1.5 cycle opens: Utility Studio laid out like a code editor, a shelf of utilities that are files, and nine more words in the language',
    tvbr: true,
    groups: [
      {
        label: '💾 What this build carries, and what 1.4.6 took out of it',
        items: [
          'Three of the four things here were public-kitchen work sitting in a test build, and 1.4.6 shipped all three instead of holding them back: a gift can be kept, the kitchen zooms out as the screen gets smaller, and the AI bubble lists what the turn has done instead of repeating the badge in the corner. What is still only here is the fourth — the studio workbench, its shelf of utilities that are files, and the nine language functions that shelf needed — and that is the work 1.5 is being tried on.',
          'An open gift now downloads as a single HTML file, with no kitchen and no network in it, and it stays yours after the 26th when the gifts are swept out of this repository. The previews in this kitchen are stamped and cannot be kept — a preview is not yours to keep — and that is gated in the markup as well as in the code, so the two cannot disagree.',
          'The zoom is one rule on the root element rather than a redesign of every component: it is continuous, it is exactly 1 at the 1200px breakpoint, and it stops shrinking at 0.72, which it reaches at 864px. It was never rendered, so the drag arithmetic was argued from source instead — 22 places read a bounding rectangle and every expression that mixes one with a pointer coordinate was checked to be mixing two values from the same space.',
          'The AI bubble accumulates one line per phase, ticks the finished ones, and replaces a line when the same phase reports twice, because a download reports its progress once per percentage point and appending would put a hundred near-identical lines between a visitor and the answer. The ceiling is twelve. The badge is untouched and still shows the newest sentence.',
          'This kitchen gets four lines the public one does not: which model, kind and size; which engine, with the reason rather than a label; whether the system prompt was built here or left to the one engine that has its own persona; and whether an agent moved the turn onto a key of your own. Not because any of it is secret — because a visitor in the public kitchen cannot act on any of it and somebody debugging a persona that stopped holding its name can.'
        ]
      },
      {
        label: '🖥️ Utility Studio is laid out like a code editor',
        items: [
          'An icon rail in place of the labelled nav, a tab strip over the editor, a docked bottom panel holding Problems and Output, and a status bar that does not scroll away. The nodes are the studio\u2019s own — the same sidebar, panel, canvas and status line, rearranged — so every draw function and all eighty-nine studio tests pass against the new arrangement untouched.',
          'The elements are the documents, which is the one idea the layout hangs off. A tab is an element whose script is open, the active tab is the selected element, and selecting something in Drag mode opens nothing, because dragging three things around should not leave three tabs behind. Deleting an element drops its tab in one place rather than at each of the six sites that delete one.',
          'Problems lists one row per error rather than one per element that has them, each saying whose it is and which line, and clicking a row opens the script it came from — a complaint you have to hunt for the source of is a complaint nobody reads.',
          'Output is the history of everything the studio has said, oldest first and bounded at two hundred lines, while the status line stays one sentence and stays the newest one. Two surfaces because each is bad at the other\u2019s job: a status line that accumulated would be unreadable by the third click, and a log that showed one line would not be a log.',
          'The status bar reports the same five facts the Project panel does, read off the same project, and a test compares them against the panel\u2019s own sentences rather than against a second opinion. A bar that invented its own summary would drift from the panel it summarises and the drift would be invisible until somebody trusted one of them.',
          'There is no gate on which kitchen this is, and that is not an oversight: the studio\u2019s only door is the header button the app renders under the backup flag and binds under the same flag. A gate inside the studio would be a branch nothing can take, and a reader would spend their time working out what the public layout looks like.',
          'It has never been rendered, and the module says so where a reader has to pass it. There is no browser where it was written, so what was checked is structural: the four nodes are the four nodes, every class drawn has a rule in the stylesheet and every rule is drawn by something, which is pinned as a test because both directions fail silently. Whether the rail is wide enough, or the bottom panel crowds the canvas at 700px, is a question for whoever opens this first.'
        ]
      },
      {
        label: '📚 A shelf of utilities that are files, and the nine words it needed',
        items: [
          'Thirteen utilities that are project files and nothing else, with no JavaScript behind them. Each one downloads as the file it is without opening it first, so taking one does not cost you what is on the canvas.',
          'Separate on purpose rather than a conversion. The kitchen\u2019s own utilities are hand-written JavaScript and already download as a single HTML file: a music lab with MIDI, a sixteen-layer art studio and seventy-four games are not things a small canvas language should pretend to hold, and the shelf says so rather than implying otherwise.',
          'Nine functions arrived with it — Round, Abs, Mod, Pow, Sqrt, Reverse, CountOf, Trim and Random — and each one is a gap a project on the shelf hit rather than a row added to a table.',
          'Mod is the mathematical remainder and not the one JavaScript\u2019s percent sign gives: minus seven mod three is two, and a compass built on the other answer turns backwards through zero instead of wrapping round it.',
          'Reverse counts an emoji as one character, because a reversed list of UTF-16 code units splits a surrogate pair in half and hands back two characters that are not anything. CountOf does not overlap, so there are two instances of a double letter in five of them and not four.',
          'Random is the only function in the language that is not a function of its arguments, and it is documented as the reason nothing saved may depend on it: a script that did would behave differently every time it was opened.',
          'A test fails if a function is in the language and nothing on the shelf uses it, and it caught three on the way. Pow and Sqrt earned a project, because the distance between two points is the only geometry four arithmetic verbs cannot reach. Trim first earned a place it did not deserve — it sat in an AI prompt changing nothing at all, since the pill picker trims its own options when it reads them — and only got a real job in the character counter, where a paste arrives with a newline on it and the count is one too long without it.',
          'Every project on the shelf is loaded into the real interpreter, driven with real values and asserted on what it actually displays. A project that parses and shows nothing is the failure worth catching, because it looks fine in the panel and is broken the moment somebody presses Preview.'
        ]
      },
      {
        label: '🐞 What was broken, and how it got found',
        items: [
          'Exporting a utility and opening it again lost every element\u2019s name. Serialising writes every property; reading back copied only the ones an element type declares, and no type declares a name, because a name is not a setting — it is what a script calls the thing.',
          'So an exported calculator came back with its three named elements renamed to their types. The file opened, every script parsed, nothing reported an error, and the line that displayed the total had stopped resolving: the answer went to whatever element now answered to the type name instead.',
          'That was in 1.4.5 and no test caught it, because no test put a named element through a round trip. The new shelf is full of them and its first one did. It is pinned on the four shipped examples as well, since the bug was theirs before it was the shelf\u2019s.',
          'A second one was quieter still: handing a variable to a verb that takes the words after it literally parses, runs and reports nothing, and prints the characters of the reference instead of asking anything. That is now a rule across the whole shelf rather than a case in one test — nothing may hand a reference to such a verb, checked in the source and in what each project actually displays.',
          'A function that throws is reported and the script carries on, so the boxes still get written with whatever the failed call left behind. That is asserted rather than assumed now, because it is the behaviour a builder meets the first time they get an argument wrong, and "it refused" is not the same claim as "it stopped".'
        ]
      },
      {
        label: '🪟 A Windows exe, written by hand because nothing here could compile one',
        items: [
          'There is no compiler in reach here, and the request was explicit about not using npm, so the file is written byte by byte: a DOS header, a PE signature, a COFF header, a 224-byte PE32 optional header, two section headers, thirty-two bytes of 32-bit x86, an import table for two functions and the strings they need. Every offset in it is computed rather than copied from a working file, because an offset that is wrong by one does not fail to build — it fails on the machine that runs it.',
          'It calls ShellExecuteA with the address of the kitchen and then ExitProcess, and those are the only two functions it imports. That is the part worth stating plainly: there is no file API, no socket, no CreateProcess and no registry in the image, so it could not read a file or open a connection of its own even if the code were changed to try, because a loader resolves only what the import table names.',
          'It is 1,536 bytes and it is 32-bit. The size is two sections padded to the file alignment around a program that is thirty-two bytes long. The width is a decision rather than a default: 64-bit Windows runs 32-bit exes through WOW64, while 32-bit Windows cannot run a 64-bit exe at all, so one file covers every machine the kitchen might be opened on and the other choice would not.',
          'The build records no timestamp, so two runs produce the same bytes and the exe in the repository can be proved to be the one the script makes instead of trusted to be. Sixteen tests read the finished file back the way a loader would and then break it twenty-six different ways, asserting that each break is detected, because a verifier that has never been shown a wrong file has never verified anything. Two holes have already been found that way: the first version never looked at section characteristics, so a writable code section passed it, and the second never asked whether the header promised tables the file did not contain, which is the defect that reached a real machine and did not run.',
          'It is the weakest of the three ways to get the kitchen onto a desktop and the folder it lives in says so. The site ships a web manifest and a service worker that the build writes, so in the browsers that allow it the kitchen installs as an app with its own window and survives losing the connection; and any single utility already downloads as one self-contained HTML file that opens by double-clicking with no server behind it. Neither of those hands a scanner something it has not seen before.'
        ]
      },
      {
        label: '⚠️ Known rough edges',
        items: [
          'The studio layout has never been seen. Everything above it is argued from source and from tests that read the stylesheet, which is not the same as looking at it, and the module carries that admission rather than leaving it implied.',
          'The shelf holds thirteen utilities and the kitchen holds a hundred and thirty-six. The gap is not a promise: the built-ins are not going to be rewritten as projects, because the rewrite would be a worse version of working software.',
          'The Output pane re-renders on every report, and a preview run reports once per trigger, so a long utility with a chatty script redraws that list often. Bounded at two hundred lines, which makes it survivable rather than free.',
          'Random makes any project that uses it non-deterministic, and there is no seed. A dice roller that always rolled the same number would not be a dice roller, so the function is allowed — but a test that drives one has to read the values it produced rather than expect particular ones.',
          'The label went back to the snapshot spelling with a counter, and the five builds labelled for the kitchen keep theirs. Two spellings now describe builds that are both open behind the same door, and the rule for choosing between them is written down where the constants are: on a release that has shipped, the kitchen label; working toward one that does not exist yet, a snapshot with its number.',
          'The exe was run once on a real Windows machine and it did not launch. That single run found more than every check in the repository put together: the image claimed ASLR with no base relocation table, and because the code addresses its strings and its import slots absolutely, a loader that moved it off its preferred base would have called into whatever happened to sit at the old addresses. It also claimed DEP on a 32-bit image with neither a SafeSEH table nor the flag that says there is no exception handling, and it claimed a 64-bit-only address-entropy feature. All three are removed, and the verifier now weighs every promise in that header field against the tables the file actually contains, so none of them can come back silently. What has not happened is a second run: nobody has seen the corrected file execute, so the honest state of it is failed once, three causes found and removed, not confirmed to work.',
          'It is unsigned and it will be stopped, and there is no self-updater in it on purpose. A 1.5-kilobyte PE with no signature, no version resource, no icon and none of the structure a real compiler leaves behind, which launches a browser, is close to a description of malware written by hand, and scanners know it. Asking for the file without npm does not avoid that: npm was never what made a binary get flagged, and hand-assembling it removes the toolchain without removing a single property that triggers a heuristic. A version resource and an icon are the obvious next step and were deliberately not added, because a resource directory is a nested tree of RVA-linked tables that cannot be checked by running anything here, and getting one wrong can stop the image loading at all — a worse failure than a missing product name.'
        ]
      }
    ]
  },
  {
    version: '1.4.5BKB',
    date: 'December 20, 2026',
    title: 'Four days of gifts under a drawn tree, release notes you can narrow, and an AI that says what it is doing',
    tvbr: true,
    groups: [
      {
        label: '💾 What this build carries, and the public kitchen carries all of it',
        items: [
          'Everything in the public notes for 1.4.5: the four days of gifts and the drawn tree, the changelog chips, the status line that says what the AI is doing, the two places that named the wrong model while a key answered, the switch that keeps the key, Pollinations as the twentieth provider, the agent routing rule, and the pasted model. None of it is held back for this build.',
          'What this build has that the public one does not is the early look: all four gifts are visible here from the first of December, stamped as a preview, with the day each one unwraps written across the top of it and the words “nothing is claimed” in the same sentence. A tester can check that a gift works without spending it.',
          'The preview stamp names the gift, its number out of four, the date it unwraps, and what the main kitchen will do — one a day from the 21st to the 24th, gone on the 26th. It is injected above the footer of the gift itself rather than wrapped around it, so it survives being opened in a tab of its own.',
          'The test build’s own label moves with the release: APP_VERSION_EXTENDED is derived from the cycle and a kitchen word, so it is 1.4.5BKB now and was never written down by hand.'
        ]
      },
      {
        label: '🔒 The mechanics, and the failures they were written against',
        items: [
          'The gifts are committed as ciphertext and decoded in the browser with a key stretched from the site’s own origin and base path. Decoding works from the canonical origin and from a page served by a dev or preview server for the origin it is actually being read from; it refuses raw.githubusercontent.com, file://, and a null origin. Three requests to three hosts produce three different payloads from one file on disk.',
          'The build re-wraps on the way out for the origin serving it, in both server hooks, because a preview host is not the canonical origin and a middleware registered in only one of the two leaves a stale build serving a gift that will not open.',
          'On the 26th of December 2026 the build stops shipping them. That is a date check inside the bundler’s closeBundle, not a scheduled job: any build made after the 25th deletes dist/gifts/ on the way out, so the deployed site stops serving them the first time it is redeployed, with no cron, no bot and no human. It runs before the shell walk for the same reason the disguised door does — the worker precaches what is on disk.',
          'The date question the build asks is not the question the tree asks, and the two dates that prove it are January and the 26th. In January the tree is hidden and a build still ships the files, because the tree goes up on the 1st with four wrapped boxes and the first gift opens at local midnight on the 21st — a reveal driven by a redeploy would open day one whenever somebody happened to push, and an advent calendar that arrives late is not an advent calendar. On the 26th both go. One function for both would either take the tree down in November or keep serving gifts in January.',
          'A scheduled workflow sweeps the repository after the event: it deletes the ciphertext and the plaintext sources, refuses before the 26th, refuses with a success exit code because a cron that fires in November has not failed, is idempotent, reports through the step output rather than by exit code so an empty sweep makes no empty commit, and installs no dependencies — the script imports two local modules, so a sweep that could not run because a registry was down would be a poor way to end an event. It is not load-bearing and the file says so at length: GitHub stops scheduling workflows on a repository with no activity for sixty days, and every way that can fail leaves the ciphertext in the repository and no gift on the site.',
          'The sweep would have broken every deploy after the 26th if the tests had not been made tolerant first, because the deploy workflow runs the suite before it builds. Twenty-seven of the sixty-five gift tests read the committed ciphertext and now skip with the reason recorded when it is gone; the other thirty-eight keep running. A skip is not a pass and shows in the count.',
          'A key that is switched off is remembered, so switching back on is one press. The pointer is carried by the config parser rather than added at the call sites, because the writer re-parses what it is given and a field the parser drops cannot be saved at all. Deleting a provider deletes the pointer at it, so no button offers a dead end.',
          'An agent’s turn is routed by asking for the stored pointer and re-checking that it still resolves. It returns that id or nothing: no fallback to “the first usable entry”, because a first usable entry is a model nobody chose.'
        ]
      },
      {
        label: '🧪 What is checked, and what a check caught',
        items: [
          'The suite is 1613 tests across 87 files. Twenty-seven fail, all of them the browser-only failures that were failing before this release and are byte-identical to that list; four more pass than used to, because they compare a built bundle against a built page and only run when a build is present.',
          'The gifts have 65 tests of their own: the calendar states across eleven dates, the drawn tree’s geometry read out of its path data rather than described, the four decoded utilities executed in a DOM with no errors, the day stamps, the preview stamp, the refusals, the re-wrap across three hosts, the expiry dates, the build deletion, the sweep script, and the workflow’s shape.',
          'Every new rule here was reversed by mutation and the mutation had to be caught: 33 on the tree and its refusals, 18 on the expiry and the sweep, 13 on the status line and the wrong-name fix, 20 on the pasted model, 21 on the switch and the routing. None survived.',
          'Three real bugs were found by tests rather than by reading, and all three would have shipped. A constant used 150 lines above its declaration threw on every agent turn. The loader was left with two steps numbered 4, so the ordering a test asserts by index was unreadable. A refusal path called a function that is not in scope in that function, which would have thrown only on the press.',
          'Four of my own assertions were wrong before the code was: two matched the words “npm ci” and “cancel-in-progress” inside the comments explaining why they are absent, so the workflow was reported as violating its own rule; one asserted that a key is absent from localStorage, where this project has always kept it by design and says so; and one expected a route filter that lives one function up and is deliberately not duplicated.',
          'A test that can only fail in a month nobody tests in tests nothing. The “new today” badge on a gift could not be checked in January, when no gift shares a day with the clock, so it is checked on all five event dates instead.',
          'A skip that does not stop the test body produces a test reported as both skipped and failed, which is worse than either alone because the skip count looks right and the suite is red. The guard returns a boolean and the caller stops itself.'
        ]
      },
      {
        label: '⚠️ Known rough edges',
        items: [
          'The token window is counted and never acted on. The ledger accumulates across turns, resets only when a fresh model instance is loaded, and nothing reads it before a request — so a conversation that has filled the window produces a runtime that stops answering rather than a kitchen that says why. Two fixes are written down and neither is in: dispose and reset the ledger before a turn that cannot fit, or abort through the signal that is already passed in.',
          'The on-device runtime will not forward a nucleus cutoff, a top-k, a min-p or a repeat penalty as named parameters, at either of the two versions measured. The kitchen sends them inside the serialised options object and the code path has no whitelist around them, but that has not been observed working, and this project has no route to a running model.',
          'The gifts are a door, not a vault, and the code says so where the key is derived. The scrambling buys two things: a copy taken from the repository does not open, and opening one early is something you had to do on purpose, with a sentence waiting for you if you did. It does not buy secrecy from anybody determined.',
          'The plaintext sources of the four gifts are ignored by git and exist only on a machine that built them. That is the point — the repository holds ciphertext — but it also means the gifts cannot be rebuilt from a fresh clone without writing them again.',
          'A pasted model has no measured size, so the warning that says a model is too big for this device stays quiet for it. That is honest and it is also less help than the warning is for the twelve models somebody priced.',
          'The preview server re-wraps a gift for the origin it is served from, which makes a preview host able to open gifts the canonical site would refuse. That is the feature — a tester on a preview has to be able to open them — and it is why the canonical origin is checked from the pages API rather than assumed.'
        ]
      },
      {
        label: '📏 What it cost, and what is not claimed for it',
        items: [
          'The public bundle went from 1,335.02 kB to 1,392.10 kB, and from roughly 451.0 kB gzipped to roughly 470.13, with the stylesheet at 133.12 kB from 125.48. The committed ciphertext for the four gifts is about 342.8 kB, which is not in the bundle at all: it is fetched when a present is opened, and after the 26th it is not fetched because it is not there.',
          'Nothing here is claimed to be faster. The on-device runtime upgrade that came with this cycle reports up to 2.8 times faster inference and caching in origin-private storage; neither was measured in this project, and the two wasm files it ships came out smaller, by 695.8 kB and 781.9 kB, so the upgrade cost nothing in bytes. What it has not bought is a measured number: the speedup is still only what its own release notes claim.',
          'The gifts were not tested on a device. Every one of them was run in a DOM with a stubbed canvas, which catches a missing function and cannot catch a frame rate.',
          'Three things were asked for and are not in this release, deliberately and with their own cycle named for them: the utility studio laid out like a code editor, the experiential on-device runtime work that the caching and the speed claim belong to, and the tutorial for the little language this kitchen has in it. They are 1.5S1.',
          'The four days of gifts were built to be deleted. Six days of availability, one script that removes them, one date check that stops the build shipping them, and a repository that ends up holding four scrambled files and then none. If nobody notices them going, that is the design working.'
        ]
      }
    ]
  },
  {
    version: '1.4.2BKB',
    date: 'December 12, 2026',
    title: 'The kitchen keeps what you were doing, the tab wears the waffle, and there is a switch for a slow machine',
    tvbr: true,
    groups: [
      {
        label: '\u{1F4BE} What this build carries, and the public kitchen carries all of it',
        items: [
          'Every utility keeps its typed fields across a close and an open, from one hook in the code that opens a utility rather than 136 edits inside them; the Waffle Music Lab keeps the song, its drums, its grid size and the key it is in; and the Art Studio keeps the drawing, document and pixels, in the same string a project file holds.',
          'Potato Mode is a switch in Settings that collapses every duration to a thousandth of a second and hides both particle layers — shortened rather than removed, because an animation with no duration never reaches its end state and leaves whatever it was moving stranded halfway.',
          'The tab wears Sir Waffle: 902 bytes returned by the same function that draws the mascot, with the manifest and the page agreeing on the colour the tab is painted.',
          'Four Z.ai endpoints join the bring-your-own-key row, taking it from fifteen providers to nineteen, and the Anthropic-shaped one gets a single narrow fallback: a 404 on a base URL with no version segment answers one more request to the versioned messages path, and that answer is taken only if it arrives.',
          'None of it is behind the door. Both kitchens get every line of this entry, which is why the entry exists twice.'
        ]
      },
      {
        label: '\u{1F512} The mechanics, and the two failures they were written against',
        items: [
          'The field keeping is outside-in. Values are read off the DOM when a tool is left and written back when it is opened, then the fields that actually moved are told they changed — in two passes, because a handler that redraws its own panel cannot be allowed to strand the fields after it. Events are made in the element\u2019s own window, so a field inside a frame of its own gets an event that frame will recognise.',
          'A select whose saved option no longer exists keeps the utility\u2019s default rather than going blank, and a field that changed kind between visits is skipped and counted. Storage that refuses says why in words — no id, unserializable, too big, or the browser said no — rather than throwing at the utility that asked.',
          'The song is saved from one call site on the Song Maker\u2019s own wrapper, not on the stage that outlives the mode, and not from each of the nine controls that can change it. It returns early while the tune is playing, because a playhead moving is not progress and would write once per step.',
          'The drawing\u2019s document swap is synchronous and only the pixels are awaited, so there is no window in which somebody paints and then has their work replaced by what came back. A restore that lands late is not a restore.',
          'The first failure: the icon. A relative icon in an HTML entry is resolved against the project root, not the folder that is copied verbatim, and the root had held a placeholder since the first commit. The drawing was added, its test read the drawing, the built tab served the placeholder. The test now reads both files and the two cannot drift.',
          'The second failure: a test that passed while asserting nothing. An oversized song record was over the ceiling on both axes at once, so either check alone refused it and removing one changed nothing — and a pin written to forbid an async function matched the async one too, because the async one contains the substring. Every gate in a conjunction now has a case where it alone stands.'
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is not claimed for it',
        items: [
          'The public bundle grew to 1,335.02 kB and roughly 451.0 kB gzipped, from 1,323.37 and roughly 446.7, with the stylesheet at 125.48 kB from 124.12. The icon is 902 bytes and is served twice, once hashed into the assets and once copied to the root of the site.',
          'Seventy-eight new tests, all of them mounting the real thing in a real document: 4 for the icon, 8 for the providers, 12 for the switch, 20 for the countdown, 23 for the field keeping, 11 for the song and 11 for the drawing — and the suite went from 1,371 at the last release to 1,460.',
          'Every keeping mechanism was mutation-checked, which is the only evidence offered that the tests mean anything: 3 broken lines for the icon, 5 for the providers, 15 for the switch, 21 for the countdown, 22 for the field keeping, 19 for the song and 12 for the drawing, each one caught.',
          'No claim is made about what any of this costs on a device. The debounce on the drawing is a second and a half and the debounce on the fields is half a second, chosen by reasoning about how often a stroke arrives rather than measured against a frame budget; and no timing here was taken on hardware.',
          'What is still rough: no per-utility switch for the field keeping, a ceiling on the drawing, five modes of the music lab that keep nothing, and a countdown that is a tab timer and so stops when the tab is in the background.'
        ]
      }
    ]
  },
  {
    version: '1.4.1.1BKB',
    date: 'December 11, 2026',
    title: 'The Song Maker grows downward, which meant moving the anchor its row-to-pitch mapping hung from',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3B9} What this build carries, and the public kitchen carries it too',
        items: [
          'A second growth button in the Waffle Music Lab\u2019s Song Maker: "+ Row Below" puts a row underneath the grid, where "+ Row" has always put one on top. The grid had one direction it could grow taller in, and it was the upward one, so a melody could not reach below the note it started on without somebody rewriting it.',
          'Nothing already written moves and nothing changes pitch, in either direction. Downward growth is the harder half of that claim: a note keeps the exact cell it was drawn in, because the row went underneath it rather than above it.',
          'The new bottom row is the next degree down the scale from the row that was lowest, and it keeps going from there. Twenty rows underneath the root is twenty more notes, each one a real degree of the key and scale the lab is set to, rather than a floor where the pitch runs out or repeats.',
          'None of it is behind the door. Both kitchens get the button, the mapping underneath it, and the eight tests that run it.'
        ]
      },
      {
        label: '\u{1F512} The mapping, and why it had to move before the button could exist',
        items: [
          'Which note a row sang was derived from how many rows the grid had: `const idx = rows - 1 - r`, counting up from the bottom row. That derivation is what welded the bottom row to the key\u2019s root, and it is the whole reason downward growth was never offered \u2014 append a row and `rows` rises while every index stays put, so every note already on the grid moves up a degree of the scale. Growth that quietly rewrites a tune nobody touched.',
          'The degree the top row sings is state now (`topDegree`, starting at `rows - 1`, which is what the derivation used to return for r = 0), and one arrow reads it: `rowDegree = r => topDegree - r`. A row on top raises it, so every row underneath keeps its degree and its pitch. A row underneath leaves it alone, so every row above keeps its degree and its pitch, and the new bottom row takes the degree below the root.',
          'Degrees below the root are negative, and that is where the old arithmetic would have gone quietly wrong twice. `scaleIntervals[idx % len]` keeps the sign of a negative in JS, so it asks the scale for index -1 and gets `undefined`, which makes every note under the root `NaN` rather than a pitch; both the pitch and the chip colour take a floored remainder now, so the first row below the root is the degree a scale actually has there \u2014 a semitone under it, in Major.',
          'The chip colour was a second copy of the same mapping derived from `rows` on its own, so it would have recoloured every chip in the lab on each downward click even with the pitch correct. It reads `rowDegree` too now: a row keeps its colour whichever way the grid grows, and rows an octave apart share one.',
          'The bench on the other side of the lab keeps its own copy of the old mapping and still counts up from the bottom row. That is deliberate and not an oversight: it has no growth button, so nothing there can move the scale underneath a tune, and changing a mapping nothing is asking about is risk with no upside. It is written down here because two copies of one idea in one file is the thing that gets forgotten.'
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is not claimed for it',
        items: [
          'The public bundle grew to 1,323.37 kB and roughly 446.7 kB gzipped, from 1,315.19 and roughly 443.9, with the stylesheet at 124.12 kB from 124.12. What is in it is one button, one piece of state, one shared arrow and two floored remainders, so the movement is the size of the sentences explaining them rather than of any new machinery.',
          'Eight tests mount the lab in a real DOM, grow it in both directions and read the note names back off the row chips, so the tune is asserted as behaviour instead of as a shape in the source. The suite was six tests and both of the new ones are about downward growth: one row under, and twenty.',
          'Every way the mapping could be quietly put back was checked to fail them: "+ Row" no longer raising the top degree, "+ Row Below" raising it too, the pitch derived from `rows` again, a `%` remainder in place of the floored one, and the chip colour left on its own copy. One test failed for the first, three for each of the middle three, and one for the last.',
          'No claim is made about the sound. Nothing here changes a voice, a tempo, a scale or the drum rows; the four drum rows are their own array and were never indexed by the row-to-pitch mapping, so they are untouched by all of it.',
          'What is still rough: the grid still grows a whole row at a time and there is no way to take a row back out, the note names on the chips are spelled with sharps only, and the bench keeps its own mapping for the reason given above rather than sharing the one the grid now has.'
        ]
      }
    ]
  },
  {
    version: '1.4.1BKB',
    date: 'December 10, 2026',
    title: 'Six more games and a kitchen dressed for the season, plus a switch that lets WLlama ask for bigger prompt batches',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3AE} What this build carries, and the public kitchen carries it too',
        items: [
          'The cabinet goes from sixty-seven games to seventy-three. Bloons Tower Defense 4 and 5 sit beside the first three, so the series no longer stops at the number it stopped at, and four tower puzzles come with them: Big Tower Tiny Square, its second, and the same tower frozen over and lit in neon.',
          'Each one is a single self-contained file carrying its own assets, so a game still plays with nothing to reach for outside this site. One of them also carried a base tag in its head pointing every relative address at a content delivery network \u2014 the kind of thing that reads as offline and is not. The tag is gone and the game still plays, which is the only version of that sentence worth writing down.',
          'The kitchen is dressed for the season in both builds: snow across the whole page, frost gathered at the edges of the waffle world, a holly-green pill on wherever you are, and Sir Waffle wearing a beanie over his butter.',
          'None of that is behind the door. The door opens onto the same kitchen with one more row in its settings, which is what the rest of this entry is about.'
        ]
      },
      {
        label: '\u{1F9EA} Experimental WLlama Optimizations',
        items: [
          'A switch in Settings, in the AI section, in this build only. Off is the default and off is not something anybody has to remember to choose: with nothing stored, the loader is handed exactly the numbers 1.4 shipped, 256 on the WebGPU path and 128 on the single-threaded CPU one, so a visitor who never opens the row gets bit-identical load parameters.',
          'What it changes is n_batch, how many prompt tokens llama.cpp evaluates in one pass. On, both paths ask for four times that, so a long prompt is walked in fewer passes and the first generated token arrives sooner.',
          'What it costs is working set inside the same WASM heap. That is on the row itself rather than in a tooltip, because the cost is the reason the switch ships off, and a bigger batch is not a better answer \u2014 it is a sooner one.',
          'It deliberately does not reach n_ctx. The context window is the number every fit check in the browser AI budgets prompt and reply against, and the reliability tests prove the two still add up to something that fits inside it; enlarging it from a switch would quietly invalidate both. The thread count is pinned by the isolation rules for the same reason, and the switch touches neither.',
          'It hides with the runtime, quantisation and pre-cache rows once a key of your own is answering, because WLlama is not what answers then, and a switch describing an engine that is no longer in use is worse than no switch at all.',
          'It takes effect the next time a model loads rather than the moment it is flipped, and the row says so. An instance that is already loaded keeps the parameters it was loaded with, which is the honest description of when anything changes.'
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is not claimed for it',
        items: [
          'The public bundle grew to 1,315.19 kB and roughly 443.9 kB gzipped, from 1,301.48 and roughly 439.3, with the stylesheet at 124.12 kB from 122.75. Most of that growth is prose and drawing rather than games: the two release notes are 7.67 kB of source between them, and the six new cabinet logos and the mascot\u2019s new drawing another 4.98 kB. The games themselves are files the cabinet fetches, and they are not in the bundle at all.',
          'The season is one attribute on the document element and rules keyed off it, which is why all fourteen kitchen themes still work underneath: nothing here replaces a theme\u2019s colours, it lays over whichever one is active. A new theme id would have been a two-file contract with the stylesheet and a test that counts fourteen.',
          'No timing here was measured on a device. What the switch claims is what llama.cpp documents n_batch as doing, not a speedup taken in this kitchen, so the row says what it asks for and what it costs and puts no number on the result.',
          'The artifact this release ships in is about 620 MB: 407 MB of site, 232 MB of that the games cabinet, plus up to 213 MB of self-hosted model weights. That outgrew the ten minutes the Pages deploy action allows itself by default, and the first attempt to publish this release was cancelled at the limit while it was still syncing files. Pages goes on serving the previous version when that happens, which is the worst shape the failure has: the build passed, every test passed, the release merged, and nothing a visitor could see changed. The workflow now allows thirty minutes and a test pins that it does, because a timeout too small for the artifact fails in the one place nobody is reading a log.',
          'What is still rough: the season is decided once at boot and does not follow the calendar, and the snow is a fixed fifty-four flakes, which is right on a phone and thin on a very wide screen.'
        ]
      }
    ]
  },
  {
    version: '1.4BKB',
    date: 'December 9, 2026',
    title: 'WaffleScript is a different language, the studio is a button rather than a shelf, a built utility can ask with a key of your own, and four utilities come with it',
    tvbr: true,
    groups: [
      {
        label: '\u{1F9C7} WaffleScript is a different language, and the old one does not run',
        items: [
          'This is a rewrite and not a cleanup, and the honest way to say it is that programs written before it do not work after it. A script is now a set of blocks: one optional `Stage:` block, then an `Element: <Name>` block per element, with the lines that belong to that element inside it. `OnButtonClick` and `OnUserInput` collect the lines under them, so an element can do one thing when it is pressed and another when it is typed into.',
          'Names have a scope now, which is the change that breaks the most scripts. `DefineVariable-Input` declares a name and you read it as `Var.Input`; `SaveTo_` writes a Stage name every element can read, `SaveAs_` writes one only that element can, and `FetchAllVariables` copies the Stage names into the element asking. A `DefineVariable-` with no value in the Stage block declares a Stage name, and anywhere else declares an element\u2019s own \u2014 a rule that took a test to find, because getting it wrong makes a name shadow itself for the one element that declared it.',
          'Everything runs at once. Each element\u2019s body is its own generator and the runtime round-robins them, so an element waiting on a question is parked rather than blocking, and the others keep answering presses. Two new calls exist because of that: `running()` says how many bodies are live, and `busy()` says whether the utility is doing anything at all, including sitting in a prompt.',
          'The words that arrived with it: `DisplayInElement_Box - Input`, `DisplayInput`, `While`, `When`, `WaitUntil - Result.IsNumber`, `Quiz_String.` which shows a question and sets nothing else, `AskUserForInput`, `ChangeElementColor - Green`, `ChangeStageColor`, `Function.Add(...)` with `SaveOutputAs_Result`, and `Otherwise` for the rest of a block when an `If` was false.',
          'There is no translator and there is not going to be one. Barely anybody wrote a script under the old language, so the three projects that shipped with it were deleted and four working ones were written in the new one. A bare `If`, `When` or `WaitUntil` reports an empty condition rather than an unknown word, because the language does have that word and the builder is one value away from a line that works.',
          'The language is written down in `docs/WaffleScript.md`, and seventy-one tests reproduce every example in it character for character. Where an example in that guide does not do what it looks like it should \u2014 and one of them does not \u2014 the test asserts what actually happens and says why, rather than quietly fixing the example.'
        ]
      },
      {
        label: '\u{1F6E0}\uFE0F The studio is a button, and the shelf it was given is gone',
        items: [
          'It was staged as a sixteenth tool on Coding & Developing, and nobody could find it: a sixteenth tile on a shelf of fifteen reads as one more coding utility, and building a utility is not writing code. So it got a cupboard of its own, which turned out to be the same mistake in a different shape. A cupboard answers the question "what kind of utility is this?", and the studio is not a utility \u2014 it is the place you make one.',
          'It is a button in the header now, beside What\u2019s New and Settings, in the row of things that are not utilities, and it opens its own window rather than going through the tool mount. Both staged lists in the catalogue are empty again, so the two kitchens resolve the same 136 utilities and the same nine cupboards, and the only difference between them on the home page is one more button.',
          'What went with the shelf went too: the cupboard\u2019s door artwork, its theme entry and its tagline, all of which were drawing a door that nothing opens any more. The window keeps the two colours they carried, because those belong to the tool rather than to a shelf.',
          'Seventy-two tests drive it in a real DOM, and the one that used to read the cupboard out of the catalogue now reads the header out of the kitchen instead \u2014 asserting the button is wired to the mount is the same check, pointed at where the wiring actually lives.'
        ]
      },
      {
        label: '\u{1F511} A built utility can ask with a key of your own',
        items: [
          'The studio\u2019s bridge used to have one path, and the missing import was what made the other one impossible. That was deliberate at the time \u2014 a refusal you cannot accidentally remove \u2014 and it is reversed here, because `DefineVariable-Model-CurrentModel` means "whatever the person using this utility picked", and a picker that offers keys should be able to answer with one.',
          '`resolveStudioModel` now decides which of the two paths an ask takes: a model on this device when there is no key, or when a model was named by hand in the script, and the saved key otherwise. Both paths share one system prompt and one clip budget, so an answer reads the same whichever one produced it, and a failure is described by `describeStudioAiFailure`, which keeps the status code and removes the key.',
          'The model resolves late, at the moment the button is pressed rather than when the project was loaded, because a utility saved on one device can be opened on another with a different key in it.'
        ]
      },
      {
        label: '\u{1F4E6} Four utilities come with it, and two file extensions',
        items: [
          'An Addition Calculator, a Name Greeter, Ask Sir Waffle, and a fourth that runs a quiz while a flag loop keeps asking. They are projects rather than snippets \u2014 elements, scripts, names and a background \u2014 and they load into the bench the way a saved one does.',
          'A whole saved utility is `.bsu` and a WaffleScript program on its own is `.wfs`. Two extensions rather than one, because they are two different things and the open dialogue should not have to guess which you meant. The project panel still accepts the older `.json` spelling of a saved utility, so nothing saved before this stops opening.',
          'Every element has a name you can change, in the inspector under "Called in scripts", and that name is what a script writes in its `Element:` block. It used to be the element\u2019s type, so two boxes were both called Box and a script could not address one of them.'
        ]
      },
      {
        label: '\u{1F4D0} What it cost, and what is still rough',
        items: [
          'The public bundle grew to 1,301.48 kB and roughly 439.3 kB gzipped, from 1,272.26 and roughly 429.8, with the stylesheet at 122.75 kB from 122.48. Most of that is prose rather than code: the release notes for 1.4 and the ones for this build ship in the same bundle, and only one of the two is ever rendered there.',
          'Nothing in this build has been run on a phone by anybody but the person it was built for, and the language changed underneath three projects that were only ever opened on a desktop.',
          'The four repository paths this release promotes to the public menu are still unverified, from here and from there: this sandbox has no route to the site they point at, so the promotion ships with that written on it rather than with the paths corrected.',
          'A body parked on a question counts as running, which is right, but it also means `running()` stays above zero while a prompt sits unanswered and a utility can look busy doing nothing. That is the smaller of the two mistakes \u2014 the other was a prompt that made the whole utility look finished.'
        ]
      }
    ]
  },
  {
    version: '1.4KC2',
    date: 'December 9, 2026',
    title: 'Utility Studio works on a phone and has a shelf of its own, three utilities come with it, a built utility can ask Sir Waffle, and a key of your own says what it is doing',
    tvbr: true,
    groups: [
      {
        label: '\u{1F6E0}\uFE0F Utility Studio, after the person it was built for tried it',
        items: [
          'It works on a phone, which it did not. A pointer drag only reaches a handler if the browser has been told the gesture is not a scroll, and nothing had told it, so the canvas scrolled and the element stayed where it was. Drag mode says so now; the stage scales to the width it has instead of sitting cut off inside a canvas that scrolls sideways; a drag divides by that scale, because a finger travelling 40px across a stage drawn at half size has moved 80px of canvas and an element that creeps at half the speed of the finger holding it reads as not being held at all; and a touch the browser takes back arrives as a cancel rather than a release, which used to leave the element mid-drag with the listener still on the window for the next one to fight.',
          'It has a shelf of its own. It was staged as a sixteenth tool on Coding & Developing first, on the reasoning that CodeHub runs the code you write and this runs the utility you build \u2014 and the person it was built for could not find it there, because a sixteenth tile on a shelf of fifteen reads as one more coding utility. The mechanism for a backup-only cupboard had been sitting empty and documented since 1.3.5 for exactly this case, so the studio is now the Utility Workshop: its own door, its own icon, its own plinth, and a count that reads UTILITY rather than UTILITIES.',
          'A bench behind the backup door, on a cupboard of its own rather than added to the catalog: the public kitchen still resolves the identical array of 136 utilities, by identity, and the backup kitchen resolves 137 with the workshop appended after every shipped shelf. A backup cupboard keeps the star its own declaration names, because there is nothing shipped on it to displace and a door with no plinth opens onto a bare row; a tool spliced onto somebody else\u2019s shelf still loses it. Nothing about the studio is on the public page, which is the point of the list it is staged in.',
          'Three utilities that already work, in the Project panel: an Addition Calculator, a Name Greeter, and Ask Sir Waffle. They are projects and not pictures of projects \u2014 built from the same element table and the same language, so opening one and pressing Preview does something, and each one is run through the real interpreter in the tests rather than only checked for parsing. An input element also now starts at the value it is showing, because until it did, a freshly opened calculator had two boxes reading 0 on screen and two names with nothing behind them, and an example that looks broken on the first press is worse than no example.',
          'A utility can ask Sir Waffle. `OnButtonClick - SirWaffle - Response_Hello! How are you? - Model: Qwen 2.5 0.5B` is the line, and `Model: Current` asks whichever model Settings has chosen \u2014 resolved when the button is pressed rather than when the utility was built, because freezing the choice would keep using a model the person using it has since moved off. The answer goes on the element that asked and is also the last result, so a `DisplayResult` on the next line can route it somewhere else. What it cannot do is reach an API key: the bridge imports the model table, the chosen model, the inference queue and the local runtime, and nothing else, so the refusal is a missing import rather than a check somebody could forget. A project file is something people share, and a shared file that could spend the opener\u2019s credit would be doing it where they could not see.',
          'Sixty-five tests drive it in a real DOM, mounted the way the kitchen mounts it \u2014 the cupboard is read out of the catalog and the mount is chosen from that, so a studio moved back onto somebody else\u2019s shelf fails there before it fails anywhere else. Sixteen mutations, every one caught, and two of them found the tests were weaker than they looked: a stylesheet assertion that was satisfied by any two rules happening to be neighbours, and an example run through a runtime the test built itself, which kept passing after the studio stopped handing the interpreter the values the example needed.',
        ]
      },
      {
        label: '\u{1F9C7} WaffleScript learns to ask a question, and stops treating nothing as zero',
        items: [
          'A utility can ask Sir Waffle, and the model it asks is named in the line. `Response_` carries the question whole \u2014 spaces and punctuation included, because a prompt is a sentence and not a name, which is why the parts after `SirWaffle` are read intact rather than split on whitespace like every other argument in the language. `Model:` names a model by the label a person reads or the id the kitchen stores, and both are accepted because refusing one of them would be a spelling test rather than a check.',
          'Nothing is not zero. JavaScript reads an empty string as the number 0, so an operand nobody ever saved used to add as a zero and hand back a sum that looked computed \u2014 the exact failure this language refuses everywhere else. An empty value and a missing name are both refused now, by name, and `IsNumber` agrees with `Add` because both ask the same question. A line that fails also reports one problem rather than a cascade: a refused part used to leave the parse where it was, so the loop walked on into the parts it had just refused and reported each of them as an unknown action on top of the explanation.',
          'Thirty-seven tests, fourteen of them new, with each of the four hand-written programs still reproduced character for character \u2014 including both spellings of `SaveInputAs` and the spelling of `Function.Recieve`, because that one is a keyword and keywords are not corrected behind somebody\u2019s back. Twelve of the new ones are about asking a question: the prompt read whole rather than split on whitespace, a model named either by the label a person reads or the id the kitchen stores, `Current` left unresolved until the button is pressed, a key-shaped string refused as a model name, a runtime with no way to answer saying so instead of sending anything anywhere, and a question still being answered when the studio closes. Two are about nothing not being zero.',
        ]
      },
      {
        label: '\u{1F511} The key you bring, and what the screen says while it answers',
        items: [
          'A key of your own was already first in the chain, and the screen said otherwise. The fallback order has put a saved key ahead of every model on this device since 1.3.5, but before the chain ran the kitchen announced the first thing it knew about the device: \u201cQwen 2.5 0.5B is ~320 MB but this device can only hold ~250 MB in its WASM heap \u2014 trying a smaller quant\u2026\u201d. On a phone that sentence is usually true, and it was the only sentence on screen while a provider was being asked over the network and nothing was being downloaded at all. Read from the screen, the kitchen preferred its own models to the key that had just been pasted in, which is the opposite of what the code does. The note is said inside the attempt loop now, at the first attempt that is a model on this device, and a turn a key answers opens by naming the key.',
          'The model list in Settings says when one of your own is answering instead of it. That list was the only place on the screen naming a model, so it read as the answer to what is answering as well as to what is picked, and with a key saved it highlighted a model on this device and said nothing about the key. The panel that does say so is a scroll away and drawn afterwards. The list now opens with the model your key is answering with, calls these the ones that run behind it, and each pill says so on hover, because a highlight still looks like \u201cthis is what answers\u201d from across the room. With no key saved it says nothing about keys: a note that is always there is read once and then never again.',
          'A model name typed by hand is saved onto the key it was typed for. The choice was always saved, at the top of the config, and it survived a reload, an edit and a fetched list \u2014 what was not saved was the name against the key, and the key is what the picker draws from. So a name typed in had no chip, the row went on saying there was no model list yet, and the model answering was one nobody could point at, which reads as a choice that did not take. It joins the key\u2019s list now, at the front, because that list is capped at forty and the name somebody went to the trouble of typing is the one worth keeping when it is trimmed.',
          'Asking a provider what it serves no longer takes that name away. Hand-typing exists for the models an endpoint does not list \u2014 a local server behind a login, a fine-tune, an alias \u2014 and fetching replaced the whole list with the answer, which deleted the one name that was there precisely because the answer did not contain it, from under the model that was answering.',
          'Nine mutations against all of it and every one caught, and the two kinds of test catching different ones is the point. The driven ones run the real chain with the network stubbed, collect every status line in the order it arrives, and fail if the weights note is said before the key is asked, said for the key, or not said at all when the chain falls through to a model that needs it. The source pin beside them catches the one substitution driving cannot see: gating that note on the adapter that merely exists rather than the runtime that will run the model, which once silenced a warning and hung a tablet. Under jsdom there is no adapter either way, so a driven test of that gate proves nothing and only the pin does.',
          'The public bundle grew to 1,272.26 kB and roughly 429.8 kB gzipped from 1,246.90 and roughly 423.7, with the stylesheet at 122.48 kB, and the build converges on the same hash twice. Almost all of the increase is these notes: the fixes above are a moved statement, a conditional and one map over a list of entries. The studio\u2019s share was re-measured the only way that means anything \u2014 built once with its dispatcher connected and once without \u2014 and is 61.72 kB, 19.22 kB of it gzipped, of a bundle the public kitchen has no tile for. This sentence quotes its own size, which cannot be exactly true while it is inside the thing it measures, so the gzipped figure is rounded and the numbers were swapped in at the same character length and the build re-run until it settled.',
          'And then it did not go far enough. The status line and the picker lede were fixed and everything around them was left alone, so the page still drew fourteen open models with their sizes, their quants and their cache states under one sentence about the key \u2014 and the complaint that came back quoted a badge, "Vision + Chat, never loaded here, 1562 MB with its projector", which is a model nobody had asked for on a key that was answering. One function now decides, and every local surface reads it: the pills, the runtime picker, the quant picker, the pre-cache rows, the fallback order, the chat badge, the models button and the writing-tools banner. The four Settings sections are emptied and hidden behind a button rather than only hidden, because the markup is built once and rendered into, and a section out of sight but still holding fourteen rows has not stopped describing local models.',
          'Two of those were not labels. The settings box claiming the AI runs entirely on this device and that nothing you type is uploaded is a privacy claim that becomes false the moment a prompt goes to a provider on a pasted key, so it is rewritten rather than left stale; and the idle auto-pre-cache was fetching open-weight GGUF files for models sitting behind the key, into storage nobody asked to fill, on a connection that may be metered. Both now check for a key first.',
          'Ten mutations against the new tests and every one was caught by the test that owns it. The pre-cache panel had to be called and not merely lifted: an empty box that nothing ever rendered into passes an emptiness assertion and proves nothing, which is what the first draft of that test did.',
        
        ]
      },
      {
        label: '\u26A0\uFE0F What this build does not fix, and the one it makes worse before it makes it better',
        items: [
          'Forty-four games in this cabinet have no recorded provenance, and the catalog claims this repository as both their origin and their licence. For the eight originals that is true. For those forty-four it has never been checked and is unlikely to be: several are commercial releases by identifiable rights holders, and the attribution file now says so in its own section instead of listing them in a table with nothing marked against them, which reads as though the question had been asked. Describing a problem is not solving it. The honest options are to find each licence and credit it, or to remove the game.',
          'One source was looked at for this release and deliberately not used. `CoolDude2349/Offline-HTML-Games-Pack` is a pack of single-file "unblocked" games with no licence file at all, whose own readme says the games come from the Ultimate Game Stash and whose largest entry is a 57 MB copy of a commercial title. It was the obvious answer to the ask and it is the wrong one.',
          'Nothing here was opened in a real browser. No fetched game was played, no exported WAV was listened to, and the instrument freedom is asserted through the lab\u2019s own engine and grid rather than through a pair of ears. The fetch script needs network to run, so CI does not run it; what CI checks is the artefacts it left behind, which is a weaker guarantee and is not presented as a stronger one.',
          'The export reproduces each voice\u2019s oscillator layers, ratios, levels, detune and envelope, and it does not reproduce its filters. A Bell\u2019s inharmonic partial is in the file and a Marimba\u2019s lowpass is not, so an exported song is an approximation of the timbre you heard rather than a recording of it. That limit is asserted in a test rather than mentioned in a comment.',
          'Suggest A Utility, and the self-hosted accounts behind it, are not in this build.',
          'Suggest A Utility has never been opened in a real browser, and no test drives the real server and the real interface together: the server test speaks HTTP and the interface test stubs it, so the seam between them is untested and there is no Playwright pass over signing up.',
          'There is no password reset, because there is no address to send one to. A forgotten password is a lost account, and that is a real cost of collecting nothing rather than a bug with a fix in it.',
          'Utility Studio was opened on a phone by the person it was built for, and dragging did not work \u2014 the canvas scrolled instead. The gap below said that no touchscreen behaviour was known, which was true and was not enough: it was a sentence in a list rather than a thing that got fixed before shipping. The touch handling is written and tested now, and jsdom still has no touchscreen, so it is verified against simulated pointer events and not against a thumb.',
          'WaffleScript has no literal strings. A value can come from an element, from a question, or from a function \u2014 so the Name Greeter\u2019s \u201cHello, \u201d lives in a White Box that holds it, which works and is not what anybody would write if the language had a quoted string in it.',
          'A question asked with `Response_` cannot contain \u201c - \u201d, because that is what separates the parts of a line. The parser refuses the line and names the part it did not expect rather than quietly asking a shorter question than the one that was written, but it is a limit and not a solution.',
          'No test has ever had a real model answer a `SirWaffle` line. jsdom has no WebGPU and no weights, so every one of them uses a stand-in: the wiring, the prompt, the routing and the abort are tested, and the model is not. The first real answer this produces has not been seen by anybody.',
          'A `Model:` name is checked against the list the kitchen has today. A project saved naming a model that is later dropped will say so when it is opened rather than failing silently, but there is no migration that rewrites it to `Current`, which is what most of them should have said anyway.',
          'There is no undo in the studio, anywhere. Erase, Delete and "New, empty" are each final unless the project was exported first, and the warning at the door says so instead of the interface offering a way back.',
          'A project lives in one browser\u2019s storage. Clearing the site\u2019s data clears it, another device does not have it, and two people share one by handing over a file. That is what alpha costs and it is the reason nothing here is on the public page.',
          'The studio exports the project, not a utility. There is no way to take what you built and hand it to somebody as a page that runs on its own, which is the thing a person who has just built something is most likely to want next.',
          'A project carries a version and this studio reads one. There is no migration, because there is nothing to migrate from yet \u2014 so the first change to the shape of a saved project is the first time that question has an answer, and a file saved by today\u2019s studio is only guaranteed to open in today\u2019s.',
          'The search of that bundle for the server is worth reporting exactly, because the first result was a sentence in these notes being wrong. None of the server\u2019s code is in what a visitor downloads \u2014 not BetterAuth, not the memory adapter, not the cipher\u2019s error class, not the persisted store \u2014 but two of the six words the search looked for are there, three times between them, because these notes describe the synthesised address domain and the password hash and these notes ship in the bundle. A sentence claiming that a word is absent cannot itself be absent from the thing it describes, so the claim is about code and not about words: the only trace of the server\u2019s behaviour in the shipped bundle is prose, plus the name of its key variable inside the four commands the offline panel prints.',
          'Utility Studio\u2019s code ships to the public page, which has no way to open it. `app.js` imports the studio statically because a mount answers synchronously, and making that lazy would change the contract every utility in the kitchen is mounted under \u2014 so 61.72 kB of the public bundle, 19.19 kB of it gzipped, is a bench the public kitchen has no tile for. Those two numbers were measured rather than estimated: the import was cut, the bundle rebuilt, and the difference reported, which is the only way to say what a feature costs when the build is one file. The tile is behind the door and the code is not.',
          'Elements are placed in pixels on a canvas of a fixed size, so a utility does not rearrange itself for the screen it is opened on. The canvas itself now scales down to fit a narrow one, which is what made it reachable on a phone at all, but that is the bench shrinking and not the utility responding: something built here at 640\u00d7420 is that size everywhere, and a stage scaled to half is a stage with half-size text in it.',
          'Four cupboard taglines \u2014 music, video, fidgets and the Utility Workshop \u2014 are still not in the translation table, so those cupboards show theirs in English. The test that names them was edited to add the fourth rather than left to fail quietly, and a new tagline goes into a list that says \u201cand only those\u201d because inventing fourteen translations nobody can check is worse than showing English.',
          'The account store is one process\'s worth of state held in memory and written whole to one file. Two replicas would each have their own and would not agree, and the design stops being the right one somewhere in the tens of thousands of accounts.',
          'No test here has ever reached a real provider. Every one of them stubs the network, so what is checked is the request this kitchen builds and the answer it makes sense of, and no key has been used against a live endpoint. A provider that answers in a shape nobody has seen is still a provider whose failure arrives as one line in a fallback list.',
          'A saved model is never checked against the provider that serves it. Choosing one asks only that its provider has a usable key here, so a name that was right in November can be retired by December and the turn finds out as a 404 that reads as \u201cyour key is broken\u201d \u2014 the exact confusion the fetched list exists to prevent and hand-typing exists to allow.',
        ]
      }
    ]
  },
  {
    version: "1.4KC1",
    date: 'December 8, 2026',
    title: 'Twelve games fetched from their own repositories, a note that is free of its instrument, and one arcade shelf where there were two',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3B9} A note is a pitch, and an instrument is a voice, and the lab had been treating them as one thing',
        items: [
          'The build below this one gave every Song Maker row an instrument of its own and called it freedom. It was the opposite. A row was both a pitch and a voice, so the twelve rows were welded to the twelve instruments in order and the grid could not hold two notes of the same pitch on different voices \u2014 or the same voice on two pitches. The chip gutter beside the grid looked like a choice and behaved like a label.',
          'The weld is gone: there is no per-row instrument array anywhere in the module, and the tests pin its absence by name rather than by counting sliders. What replaced it is the arrangement the lab always described out loud and never actually had. A cell holds a pitch *and* the voice that plays it. The instrument tabs are a brush: you pick Marimba, and the next note you place is a Marimba note. Clicking a lit cell re-voices it instead of erasing it, unless the brush already matches, in which case it erases \u2014 three outcomes from one click, each of which is what the cell looks like it should do.',
          'Anything can play anything now, which is the whole ask. A Bell note on the bottom row and a Bass note on the top row is a song; two Bells in the same column is a chord; a whole row voiced at once is one button, and it says out loud what it is about to do rather than doing it silently to a grid somebody spent a minute painting.',
          'The WAV export was wrong in the same way and had no test at all, which is how it stayed wrong. It synthesised a plain sine for every note, so a Song Maker full of Bells and Organs exported as twelve identical beeps. It renders each cell\u2019s own instrument now \u2014 the recipe\u2019s layers, ratios, levels, detune and envelope \u2014 and normalises the peak when several voices land in one column, because they add up past full scale and the old writer simply clipped.'
        ]
      },
      {
        label: '\u{1F579}\u{FE0F} Twelve games fetched, and a script that refuses a repository with no licence',
        items: [
          'The games were asked for and then invented, which was the wrong way round. They are fetched now, by `scripts/fetch-games.mjs`, which downloads each one from the upstream ref named in its own manifest, looks for a licence file, and refuses the game outright if there is not one \u2014 no licence means all rights reserved, however free the game looks and whatever its readme says. Twelve games from ten repositories: Tetris, Pong, Racer, Gauntlet, Delta and Snakes from Jake Gordon, Pac-Man from mumuy, Asteroids from Doug McInnes, Floppy Bird from nebez under Apache-2.0, Star Crasher from Deathray Games, Duck Hunt from Matt Surabian and Zero Distraction from Colin van Eenige.',
          'Five of the twelve were compiled into one HTML document each, because a single file cannot quietly lose an asset and because that is what the cabinet prefers. The script inlines the stylesheets, scripts, images, sounds and fonts the page refers to \u2014 including the unquoted `url()` in an inline style block and the favicon, which are both requests the browser makes on its own \u2014 then scans the result for anything that still looks like a local file and gives up if one is left. It gave up on seven, and those seven ship as folders, because a game that asks for its own sprites from its own code at runtime cannot be bundled by reading its page and pretending otherwise would have shipped seven broken games.',
          'Three of them arrived wired to somebody else\u2019s website, which is exactly what this cabinet exists to avoid. Pac-Man was a page on its author\u2019s site wearing that site\u2019s stylesheet, logo, project list and a personal analytics script \u2014 eight tags reaching `passer-by.com`, removed. Floppy Bird carried one script from `yummy.nebez.dev`; Delta asked Google for a webfont. Each removal is recorded in `games/ATTRIBUTION.md`, because it is a change to somebody\u2019s work and changes to somebody\u2019s work are not done quietly.',
          'Nothing else was edited, and one line was added to each: the same back-to-arcade button every cabinet game carries, at the depth the page now sits at. The folder games are the upstream trees, development furniture excepted \u2014 readmes, build files, editor sources, screenshots for the repository\u2019s own front page, a 9 MB zip of Snakes wrapped as a Chrome app, and the font foundry\u2019s demo pages that shipped inside it, each of which pulled jQuery from Google. Snakes went from 35 MB to 15.6 MB that way, and not one byte of the game moved.',
          'Four of the fetched games bundle their music in both `.mp3` and `.ogg` and both are kept, because the upstream code declares `formats: [\'mp3\', \'ogg\']` and picks whichever the browser supports at runtime. Dropping one would have saved megabytes and broken audio on whichever browser wanted it. The twelve add 57.3 MB to a cabinet that was already 125.8 MB, which is now 183.1 MB and worth saying out loud rather than leaving to be discovered.'
        ]
      },
      {
        label: '\u{1F9F9} Two games the kitchen had already made, removed, and one shelf where there were two',
        items: [
          'Syrup Reflex and Spice Sequence are gone. Waffle Whisk already measures a reflex and Muffin Memory already plays a sequence back, so both were a second way to do a thing the kitchen could already do \u2014 and both were the only game on their own shelf, which is a shelf nobody has a reason to visit. Eight of the sixty-seven are drawn here now, and the two genres went with the games rather than being left as chips with nothing behind them.',
          'The question "why are there Games and More Games" had a bad answer, which was that there were two shelves because one of them was a pile. `\u2726 MORE ARCADE & PUZZLES` was where a game went when it did not fit a genre, and a catch-all like that only ever grows. Both the genre sort and the featured view now call one shared grouping, so there is one set of shelves, ordered widest first, and a game that does not fit any of them makes a new shelf instead of joining a pile.',
          'Fourteen genres over sixty-seven games: six of them new with the fetched games \u2014 Shooter, Maze, Sports, Racing, Adventure and Arcade \u2014 and Memory up to two, because Zero Distraction turns out not to be a shooter at all but a memory test drawn in WebGL. The test that used to name six singleton genres by hand now reads the rule off the catalog, because a hardcoded list does not fail when a game is removed and fails when one is added, which is backwards.'
        ]
      },
      {
        label: '\uD83E\uDDC7 WaffleScript, built against the four programs it was specified with',
        items: [
          'The language and its interpreter exist now, in `waffle-script.js`, and the group below this one is the first thing that has ever run a script through them. One line per instruction, parts joined by ` - `, and every word in it from a table: two triggers, three predicates, ten functions. Extending the language is adding a table entry rather than editing a parser, and every table is named in the error message when a script reaches outside it.',
          'A function is generic and its operands are named \u2014 `DoFunction - Input1_Input2 - Function.Concat` rather than a library entry called ConcatTwoInputs, because a function that knows which two things it concatenates cannot be pointed at any other two. That was the first design of this language and it does not work: there is no naming in it, so there is no data flow.',
          'Displaying a variable, and displaying a result on another element, have to be alone on their line. That is enforced in the parser, where the reason can be explained, rather than at runtime where it can only fail. `DisplayText Hello` may stay inline because a literal is not a variable: there is nothing to look up and nothing to compute, so there is no order of operations to misread.',
          'A line with no trigger of its own belongs to the handler the nearest triggered line above it opened, whether it is bare or guarded. That is what makes the three `If` lines under a click part of that click instead of something the studio runs once at load \u2014 and it is what makes `Function.Recieve` under a `NameElementAs` a subscription rather than a continuation, because the line above it opened no handler. The first implementation got this rule wrong, treating a guarded line as its own thing, and every concatenation test caught it.',
          'Twenty-three tests, with each of the four hand-written programs reproduced character for character, including both spellings of `SaveInputAs` and the spelling of `Function.Recieve` \u2014 that one is a keyword, and keywords are not corrected behind somebody\'s back. Four mutations, each caught: guarded lines detached from their handler, the display-alone rule lifted, `Function.Add` returning NaN instead of refusing two words, and a subscription built and then thrown away.',
        ]
      },
      {
        label: '\u{1F6E0}\uFE0F Utility Studio, in the backup kitchen, which is what WaffleScript was for',
        items: [
          'A bench behind the backup door, staged beside CodeHub in `backupToolAdditions` rather than added to the catalog: the public kitchen still resolves the identical array of 136 utilities, by identity, and the backup kitchen resolves 137 with the studio spliced in after the tool it is the next step up from. A staged tool loses the cupboard\u2019s plinth rather than taking it, so a shelf never ends up with two stars. Nothing about the studio is on the public page, which is the point of the list it is staged in.',
          'It opens onto a warning, every time, as a dialog rather than a note in a corner \u2014 because what it warns about is that this can lose your work. Five consequences, each checkable: the project is in this browser and nowhere else, the language underneath it may still change, nothing is uploaded because there is nothing to upload to, there are no accounts here, and Erase has no undo. The word ALPHA is on the studio and not on the shelf tile: a tool is named for what it does, and the stage is for the person opening it.',
          'Twenty elements in four groups \u2014 five that act, seven that take input, five that display, three that decorate \u2014 beginning Button, Circular Button, White Box and File Box. Every one is drawn here rather than left to the browser, so there is no default select, range, checkbox or colour input anywhere on the canvas: a toggle is a button that says what it is, a slider is the kitchen\u2019s own, a colour is the kitchen\u2019s picker, and the file inputs are the kitchen\u2019s pill with the real control hidden inside its label. Each element is a table entry with its own properties, its own triggers and its own way of showing a value, and the table checks itself: an entry that names a property kind nothing handles, or a trigger the language does not have, is a failing test rather than a silent gap.',
          'Five modes, and mode is a property of the canvas rather than of an element, because a canvas where clicking sometimes moves a thing and sometimes edits it is a canvas nobody trusts. Drag moves and the corner handle resizes, both onto a grid; WaffleScript opens the element\u2019s script; Inspect opens its properties, its order, its duplicate and its delete; Preview runs it; Erase deletes what you click. The cursor says which mode you are in before the strip along the top does, and the strip carries the mode, the count, the selection, how many scripts do not parse and whatever the interpreter last said.',
          'The background you set is the background the canvas has. Four kinds \u2014 solid, gradient, grid and checker \u2014 over a size you choose, and the colour goes inline rather than into a class because it is yours and not one of ours. A checkerboard is a repeating conic gradient that needs a tile size, and without one it draws a single pinwheel where a checkerboard was asked for; the grid and the checker are tiled from the same snap the drag lands on.',
          'Preview is the real interpreter. The same `parseWaffleScript` that the language\u2019s own tests drive is the one that reports your errors, and the same `createWaffleRuntime` that fires a trigger in a test is the one that fires it when you press the button you built, so the studio has no second opinion about what a line means. `AskUserForInput` opens the studio\u2019s own dialog and never `window.prompt`, which cannot be styled, blocks the thread the interpreter is running on, and reads as the browser talking rather than as the utility you built. A sticky note is part of the design and not part of the utility, so preview does not build it. A script that does not parse is reported and the ones that do still run.',
          'A script is text and nothing else. The project holds no parsed copy, no handler list and no other derived shape beside it, because two representations of one thing is how an editor comes to disagree with itself; it is parsed when it is checked and when it runs, and the parse is thrown away. An element\u2019s name is read out of its own `NameElementAs` line rather than kept in a field, so there is no way for the name on the canvas and the name in the script to be two names. It is saved on every keystroke, which is the cheapest way to make the warning at the door shorter.',
          'A project is one JSON file with a version in it. Importing refuses what is not a project in words rather than failing quietly, says when a file was saved by something newer than this studio can read, and drops an element whose type no longer exists with a note naming it \u2014 because losing one element of a utility is bad and losing the utility is worse. Exporting writes it to your downloads under the project\u2019s own name, trimmed of the separator a trailing exclamation mark would otherwise leave in front of the extension.',
          'Forty-one tests drive it in a real DOM, mounted through the cupboard\u2019s own dispatcher rather than imported directly, so the delegation connecting a staged id to a shipped id set is pinned too \u2014 including the two directions of it, because a staged tool that does not register against the root leaves the previous utility running behind a bench that has already replaced its nodes. Eighteen mutations, every one caught: the palette re-sorted by group, the gate left showing the bench behind it, the script not stored while typing, snapping lifted, the sticky note built in preview, nothing displayed onto an element, the exported name not stored, the checkerboard not tiled, preview left in the script editor, the dispatcher not reaching the studio, a trigger offered to an element that cannot fire one, Erase deleting in every mode, a name not read from its script, a timer\u2019s interval not handed back, preview run against a blank copy of every script, disposal leaving a preview\u2019s timers running, no observer to notice the root leaving the document, and the studio not registered in the cupboard\u2019s map of what is mounted where.',
        ]
      },
      {
        label: '\uD83D\uDD11 An account server that is ours, in `server/`, and the only part of this site that is not static',
        items: [
          'Node\'s http module, BetterAuth, and one encrypted file. No framework, no database server, no native build step, and nothing in that directory is imported by the site: the browser talks to those routes over HTTP and to nothing else. An account is a username and a password. Nothing else is asked for and nothing else is stored.',
          'No email address is collected, so none is stored. BetterAuth requires one per user and will not let that be turned off, so one is synthesised as the username at `accounts.invalid` \u2014 a top-level domain RFC 2606 reserves as permanently unresolvable, which is the difference between a placeholder and a promise. A test reads the store off the disk afterwards and asserts that every address in it has that shape.',
          'A password is hashed and the file is encrypted, and those are different primitives. BetterAuth hashes the password with scrypt into a salt-and-digest string in the account table, and no key in this repository turns it back, which is the point: a server that can recover a password can also lose it. The file around the whole store is AES-256-GCM with a fresh salt and iv per write, so the bytes are useless without the key from the environment and an edited file fails to authenticate rather than opening into something plausible.',
          'An unreadable store stops the server instead of starting empty. Overwriting a store that will not decrypt would lose every account on the site and look like success \u2014 the next write succeeds and the file looks fine \u2014 so the failure is loud, and moving the file aside is a decision somebody makes on purpose, with the bytes kept.',
          'There is no endpoint that says whether a username is free. BetterAuth can answer it and a form that ticks as you type is nicer, but an endpoint that answers free or taken for any name lists every account on the site one request at a time without a password. Sign-up does still have to say that somebody is already using a name, because with no address there is no way to confirm an account out of band; that leak is unavoidable and is written down rather than pretended away.',
          'Signing in fails the same way whether the username exists or not. BetterAuth answers an unknown username with a 422 and a wrong password with a 401, which is an oracle, so both are collapsed to one message and one status. Session cookies are not Secure unless configured, and that was measured rather than assumed \u2014 `x-forwarded-proto: https` on the request does not change it, so behind a proxy that terminates TLS every session would have gone out over a connection a browser will happily make unencrypted.',
          'Rate limits are sized for a shared address rather than for a person. The first version allowed eight sign-ups per ten minutes per IP address, which is comfortable for one person and is a wall for a classroom of thirty behind a school network; the defaults now let thirty people sign up, every one is raisable from the environment, and the refusal names the variable that raises it, because the person who hits a limit is usually not the person who caused it. Fifty-seven tests over three files, and eight mutations, every one caught.',
        ]
      },
      {
        label: '\uD83D\uDCEE Suggest A Utility, the sixteenth utility in Text & Files, and two counts that had gone stale',
        items: [
          'The one utility in the kitchen that talks to a server, so the first thing it does is find out whether anything answered. On the site as shipped to Pages there is no server and there cannot be, so the normal state there is a panel that says so in one sentence, lists the four commands that start a board, and offers a box to point the tool at a server somebody already runs. It does not render a form that will fail when it is filled in, because a form that looks like it works and does not is worse than a message that says it does not.',
          'Three outcomes are kept apart, because collapsing any two of them produces a lie: nothing listening, something else answering \u2014 a proxy or a hosting page returns HTML to a JSON client, and reporting that HTML back would be noise \u2014 and the server refusing. A refusal is shown in the server\'s own words, since those were already written for a person and paraphrasing them in the browser would only lose the reason.',
          'Fifteen tests drive it in a real DOM with `fetch` stubbed: the address rules, the three answers, the offline panel, pointing it at a server and the retry actually going there, a board rendered from what the server said, a declined suggestion carrying its reason, your own suggestion having a disabled vote button that says why rather than only going grey, withdrawing, voting, a duplicate answered with the suggestion that is already there and its count, signing in sending exactly two fields and clearing the password afterwards, and no email field anywhere. Five mutations, all caught. The mount sweep covers the shape of all 136 utilities, but a shape check passes on a tool that mounts an empty box.',
          'Math & Numbers has held fifteen tools for a long time and its cupboard tagline said one cupboard, ten tools. The tagline renders on the cupboard where everybody can read it, and it was translated, so the same wrong number was being said in fourteen languages, spelled out as a word each time rather than as a digit.',
          'The arcade grew from fifty-one games to sixty-seven and three entries in the translation table still said fifty-one in all fourteen languages \u2014 the cupboard count, the tagline and the loading line \u2014 while `app.js` had already been corrected. Because the table was out of step with the app the lookup missed, so every language silently fell back to English: the wrong number invisible in the interface and the right one untranslated. Fifty-eight edits, every one of them a digit, which needs no translating.',
          'The word fifteen does need translating, into fourteen languages, and that is not a thing to guess at in a commit. So the English is corrected and the fourteen translations are set to empty strings, which makes the lookup skip them and show the English: a translated number that is wrong is worse than an untranslated sentence that is right. A test pins that they are empty and its message says to replace the assertion with a real translation rather than fill the slot in.',
          'What keeps that from happening a third time is a rule rather than a fix. Every number a cupboard renders is extracted out of `app.js` and compared against the digits of its translation in all fourteen languages, and the rule also names the three taglines that were never in the table at all \u2014 music, video and fidgets \u2014 so those cupboards show theirs in English. That is a gap and not a falsehood, and it is listed so it cannot grow quietly. Two mutations of the rule, both caught.',
          'The public bundle grew to 1,231.60 kB and roughly 418.7 kB gzipped from 1,149.37 and roughly 393.1, with the stylesheet at 121.46 kB, and the build converges on the same hash twice. Two things grew it and the split was measured rather than estimated: the studio was built once with its dispatcher connected and once without, and it is 52.39 kB of the 82.23 kB increase and 16.14 kB of the gzip, the remaining 29.84 kB being these release notes \u2014 the four groups added since and the gaps that grew with them. The stylesheet grew by 641 appended lines and no edited ones, so nothing already styled changed shape. This sentence quotes its own size, which can never be exactly true while it is inside the thing it measures, so the gzipped figure is rounded and the figures were swapped in at the same character length and the build re-run until it settled.',
        ]
      },
      {
        label: '\u26A0\uFE0F What this build does not fix, and the one it makes worse before it makes it better',
        items: [
          'Forty-four games in this cabinet have no recorded provenance, and the catalog claims this repository as both their origin and their licence. For the eight originals that is true. For those forty-four it has never been checked and is unlikely to be: several are commercial releases by identifiable rights holders, and the attribution file now says so in its own section instead of listing them in a table with nothing marked against them, which reads as though the question had been asked. Describing a problem is not solving it. The honest options are to find each licence and credit it, or to remove the game.',
          'One source was looked at for this release and deliberately not used. `CoolDude2349/Offline-HTML-Games-Pack` is a pack of single-file "unblocked" games with no licence file at all, whose own readme says the games come from the Ultimate Game Stash and whose largest entry is a 57 MB copy of a commercial title. It was the obvious answer to the ask and it is the wrong one.',
          'Nothing here was opened in a real browser. No fetched game was played, no exported WAV was listened to, and the instrument freedom is asserted through the lab\u2019s own engine and grid rather than through a pair of ears. The fetch script needs network to run, so CI does not run it; what CI checks is the artefacts it left behind, which is a weaker guarantee and is not presented as a stronger one.',
          'The export reproduces each voice\u2019s oscillator layers, ratios, levels, detune and envelope, and it does not reproduce its filters. A Bell\u2019s inharmonic partial is in the file and a Marimba\u2019s lowpass is not, so an exported song is an approximation of the timbre you heard rather than a recording of it. That limit is asserted in a test rather than mentioned in a comment.',
          'Suggest A Utility, and the self-hosted accounts behind it, are not in this build.',
          'Suggest A Utility has never been opened in a real browser, and no test drives the real server and the real interface together: the server test speaks HTTP and the interface test stubs it, so the seam between them is untested and there is no Playwright pass over signing up.',
          'There is no password reset, because there is no address to send one to. A forgotten password is a lost account, and that is a real cost of collecting nothing rather than a bug with a fix in it.',
          'Utility Studio has never been opened in a real browser. Thirty-seven tests drive it in jsdom, which is a real DOM and not a real one: nothing here says how the bench behaves when a canvas is dragged on a touchscreen, when a preview asks a question while a timer is running, or when the window is narrower than the three columns were drawn for.',
          'There is no undo in the studio, anywhere. Erase, Delete and "New, empty" are each final unless the project was exported first, and the warning at the door says so instead of the interface offering a way back.',
          'A project lives in one browser\u2019s storage. Clearing the site\u2019s data clears it, another device does not have it, and two people share one by handing over a file. That is what alpha costs and it is the reason nothing here is on the public page.',
          'The studio exports the project, not a utility. There is no way to take what you built and hand it to somebody as a page that runs on its own, which is the thing a person who has just built something is most likely to want next.',
          'A project carries a version and this studio reads one. There is no migration, because there is nothing to migrate from yet \u2014 so the first change to the shape of a saved project is the first time that question has an answer, and a file saved by today\u2019s studio is only guaranteed to open in today\u2019s.',
          'The search of that bundle for the server is worth reporting exactly, because the first result was a sentence in these notes being wrong. None of the server\u2019s code is in what a visitor downloads \u2014 not BetterAuth, not the memory adapter, not the cipher\u2019s error class, not the persisted store \u2014 but two of the six words the search looked for are there, three times between them, because these notes describe the synthesised address domain and the password hash and these notes ship in the bundle. A sentence claiming that a word is absent cannot itself be absent from the thing it describes, so the claim is about code and not about words: the only trace of the server\u2019s behaviour in the shipped bundle is prose, plus the name of its key variable inside the four commands the offline panel prints.',
          'Utility Studio\u2019s code ships to the public page, which has no way to open it. The cupboard\u2019s dispatcher imports the studio statically because a mount answers synchronously, and making that lazy would change the contract all fifteen utilities on the shelf are mounted under \u2014 so 52.39 kB of the public bundle, 16.14 kB of it gzipped, is a bench the public kitchen has no tile for. The tile is behind the door and the code is not.',
          'Elements are placed in pixels on a canvas of a fixed size, so a utility does not rearrange itself for the window it is viewed in. That is deliberate \u2014 a utility that moves when you resize is not the utility you built \u2014 and it is also a limit, because it means nothing built here responds to the screen it is opened on.',
          'Three cupboard taglines \u2014 music, video and fidgets \u2014 are still not in the translation table, so those cupboards show theirs in English. They are named in a test rather than translated, because guessing at fourteen languages is how a cupboard came to say ten tools for as long as it did.',
          'The account store is one process\'s worth of state held in memory and written whole to one file. Two replicas would each have their own and would not agree, and the design stops being the right one somewhere in the tens of thousands of accounts.',
        ]
      }
    ]
  },

  {
    version: "1.4S6",
    date: 'December 7, 2026',
    title: 'The music lab lost a slider and gained a key, so the drums are in tune with everything else',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3B9} A key the engine holds, and the slider that had to go',
        items: [
          'The drum pitch slider is gone. It moved all six drums by one multiplier, which left the kit built around C while the melody was free to be in any of twelve scales, so the drums were the one thing out of tune and the remedy was to nudge the slider until it sounded less wrong \u2014 a control whose only honest setting is "somewhere near the middle" is not a control.',
          'What replaced it is a key the engine holds: `setKey` takes a MIDI note and clamps it to 36\u201384, `getKey` is what every surface asks, and the lab still opens on C4 because that is where it has always opened. What is gone is that one slider: fifteen remain in the module, for tempo, density, swing, humanise, a start and an end pitch, a duration and the rest, and the tests pin the absence of the drum pitch control by name, by id and by aria-label rather than by counting sliders — a count would have gone on passing while the multiplier stayed in the engine moving every drum with nothing on screen to say so.',
          'Each tuned drum names a role instead of a number. The kick is the tonic an octave down, the 808 two octaves down, the low tom the tonic, the mid tom the third, the high tom the fifth, the snare\u2019s body the fifth an octave down and the cowbell the tonic an octave up. The third and the fifth are read from the selected scale, so a kit in C minor is audibly a different kit from a kit in C major: the mid tom is 51 rather than 52.',
          'A scale degree is not an interval, and that was the first thing the rewrite got wrong. "The third" has to be resolved through the scale\u2019s own steps \u2014 `scaleDegree(steps, 2)` \u2014 because the third of a blues scale and the third of a major scale are different notes, and a table of hardcoded semitone offsets would have made every scale sound like Major with extra steps.',
          'The six noise drums are deliberately not in the key, and the module says so where they are defined. A hi-hat is a highpass at 6800 Hz over noise: moving that with the key changes how bright the hat is, not what note it is, and a kit whose cymbals rise and fall with the melody is a kit nobody asked for. Their filters do not move, and the WAV export carries a comment saying why.'
        ]
      },
      {
        label: '\u{1F3BA} Twelve instruments, because four oscillator types were never instruments',
        items: [
          'The lab offered Sine, Triangle, Saw and Square as its voices, which is to say it offered one Web Audio string with four values in it. The difference between a Marimba and a Bell was the difference between a triangle and a sine \u2014 a timbre nobody would name, and not one anybody would pick twice.',
          'There are twelve now, and each is a recipe rather than a type: a list of partials with their own ratios and levels, an envelope with attack and decay, and where it matters a filter. The Organ is three sine partials at \u00D71, \u00D72 and \u00D73; the Bell is \u00D71, \u00D72.76 and \u00D75.4, which are the ratios a struck bar actually has; the Pluck is one sawtooth through a lowpass that sweeps 3200 Hz down to 500; the Bass is two partials and halves the note it is handed.',
          'That last one is why the bench\u2019s auto-bass asks for \u201212 and not \u201224. Two octaves down in two steps is a bug that sounds like a bass line an octave too low, and it is only catchable by listening to the frequency the engine was asked for \u2014 which is what the tests do.',
          '`playVoice` builds one oscillator per layer, so the cost of a voice is visible rather than assumed: a Marimba note is one oscillator, an Organ note is three, and a Song Maker row playing Organ across fourteen rows is forty-two. Nothing in the lab counts those, so the tests do, against a recording AudioContext.',
          'Song Maker gives every one of its fourteen rows an instrument of its own, with a chip gutter beside the grid to change it. Neighbouring rows open on different voices, because a new row that sounds exactly like the one above it is a new row in name only.'
        ]
      },
      {
        label: '\u{1F941} Thirteen drums, and the surfaces that play them',
        items: [
          'The kit went from six drums to thirteen: kick, 808 bass, three toms, cowbell, snare, closed hat, open hat, clap, rimshot, shaker and crash. Seven of the thirteen take a note from the key \u2014 the kick, the 808, three toms, the cowbell and the snare\u2019s body \u2014 and the other six are noise and take their character from a filter: two hats, a clap, a rimshot, a shaker and a crash. The snare is the one drum that is both, which is why its body follows the key and its filter does not.',
          'The Beat Maker\u2019s ten rows are built from that table now instead of from a list of labels typed out beside it. The labels were the reason a row could say Snare and play Clap: two sources for one fact, edited at different times, agreeing by luck. Ten rows by sixteen steps is 160 cells, and the presets were extended for the drums that are new \u2014 rimshot on 7 and 15 in Hip-Hop, shaker in House and Rock, high tom on 14.',
          'Song Maker gained four drum rows under its fourteen note rows, and its WAV export synthesises its own copy of every drum rather than recording the engine. So it asks the engine what each drum\u2019s note is, per row, in the key the grid was played in: a download in a different key from the grid you just played is the same bug wearing a file extension.',
          'The export also accumulates phase sample by sample instead of calling `sin(2\u03C0ft)` with a `t` that restarts every sample and an `f` that is falling. A pitch bend written that way is not a bend, it is a smear with a click where the discontinuity lands \u2014 and the kick bends by an octave, so it is the worst possible place to get it wrong.',
          'Randomise fills all four drum rows and Clear empties all of them, which sounds too small to mention until a loop over three hardcoded rows leaves the fourth row playing a pattern nobody asked for and nobody can clear.'
        ]
      },
      {
        label: '\u{1F3BC} Six surfaces, one key, and the two that were left behind first',
        items: [
          'Every surface that has a key has the same twelve buttons, built by the same function: Song Maker, the Rhythm toy, the Beat Maker, the bench, Chords & Arpeggio and the Chord Progression Builder. Six call sites and one definition, and a test counts them so a seventh surface cannot quietly grow its own strip.',
          'The last two were the ones the first pass missed, and the Chord Progression Builder was the worse of the two: a tab strip labelled "Key" that wrote to a local variable while the engine beside it kept a key nobody had ever told it about. They agreed, but only because both happened to start on C \u2014 which is the least reliable reason for two things to agree, since the first edit to either default puts the pad labels and the sound in different keys with nothing to notice.',
          'Chords & Arpeggio used to call its copy "Root Note", as though a second name made it a second idea. It also hardcoded the label it opened with to "C Major (C - E - G)", spelled without octaves, so the box disagreed with the first chord it ever played. Both are gone: the mode asks the engine, and describes what the key implies before anything is struck.',
          'The Harmonics mode had the same problem in a different unit. Its fundamental started at a hardcoded 220 Hz \u2014 A3, a note the rest of the lab has no opinion about \u2014 whatever key the tabs above it were showing. It now starts an octave under the lab\u2019s key, rounded onto the slider\u2019s 5 Hz step and kept inside its range, and the slider still owns the value from there.',
          'The bench\u2019s code gained a tenth part for the key, and still reads the nine-part codes it used to write, mapping an oscillator name onto a real instrument when it meets one. A saved code is an artefact somebody kept; a loader that rejects last month\u2019s is a small theft dressed as a format change.'
        ]
      },
      {
        label: '\u{1F9EA} Thirty-nine tests, and the honest limits of what they can hear',
        items: [
          'Thirty-nine: twenty-five across the bench and the infinite-mode suites, nine on the drums\u2019 tuning, five on the two chord surfaces and the Harmonics fundamental. The file that tested the pitch slider was deleted rather than left to fail against a control that no longer exists, and the nine that replaced it measure the frequencies the engine actually asked for.',
          'Nothing in these tests reads a formula out of the source. A fake AudioContext records every `setValueAtTime`, every exponential ramp and every filter frequency, the tests play the drums and chords through the real UI, and the assertions are about what came out. A key that is set in one place and read in none is exactly the failure this replaces, and only a measurement at the oscillator can catch it.',
          'The harness had to learn two things about the grids. A cell is a toggle and the grid opens with a starter pattern in it, so the first click on a lit cell turns it off and makes no sound at all \u2014 a test that clicked once would have heard silence and concluded the drum had stopped following the key. And `playSparkle` plays 659.25 Hz among its four notes, which is exactly E5, so a chord is asserted as the last three frequencies in order rather than as a set that a UI blip could satisfy.',
          'Node has no AudioContext, no Web Audio graph and no speakers. Every frequency in this release was produced by a fake, which means the tuning is verified and the *sound* is not: whether a Bell at \u00D75.4 is a bell anybody wants is a question this suite cannot ask, and neither can any other test in the repository.',
          'A test that presses Play leaves a real `setInterval` running, and Node waits for the event loop to drain before it will exit \u2014 so the suite passes and then never finishes. Every test that starts playback stops it, and the file tears the mount down in an `after` hook as well, because one of those two is enough only until it is not.',
          'Thirteen of the fifteen music tools build an engine of their own — the two that make no sound are a delay calculator and a lyric pad — so the key does not follow you from the lab to the Chord Progression Builder. Making it follow would mean one shared engine and a decision about who closes it, which is a larger change than this snapshot had room to justify.'
        ]
      }
    ]
  },
  {
    version: "1.4S5",
    date: 'December 4, 2026',
    title: 'Any utility in the kitchen, as one HTML file that needs no server',
    tvbr: true,
    groups: [
      {
        label: '\u{1f4e5} One utility, one file, no server',
        items: [
          'Every utility has a download button in its corner now, beside the heart and the log: one HTML file holding that utility, which opens straight into it and runs from a folder, a stick, an attachment, or a desk with no network behind it. The kitchen is a static site, so this cannot mean asking a server to build the file \u2014 there is no server to ask. What it means is that the page reads back the two things it was served, its own bundle and its own stylesheet, and writes them into a document with nothing else in it.',
          'The filenames it reads back are hashed and change on every build, so they are read off the document rather than written into the code: the module script and the stylesheet under `assets/`, and the icon, which is inlined as a `data:` URI at 248 bytes. What comes out is asserted to contain no `script[src]`, no stylesheet link, no manifest, no service worker, and no `href` that is not a `data:` URI. That is the whole claim of the feature, so it is a test rather than a sentence.',
          'The file is named for the utility \u2014 `bite-sized-waffle-studio.html` \u2014 and an id is slugified rather than trusted, so nothing carrying a slash, a pair of dots or a space can name a file outside the folder it lands in. An id with nothing in it still names one, because a download that fails over an empty string is a download that fails for a reason nobody can see.',
          'The size is on the toast, and it is counted in bytes rather than characters, because the kitchen is full of \u{1f9c7} and a character count would understate every one of them. A size that was never measured reads `unknown size` rather than `0 B`, which is the rule about invented values applied to a file size: a wrong number that looks measured is worse than no number.',
          'The button is disabled for the length of the build and restored afterwards, so two clicks do not make two files, and the outcome is reported either way. A refusal is a sentence saying what is missing \u2014 a dev server has no bundle to read back, a stylesheet that is not there, a fetch that failed, source modules that arrived looking like a bundle, something far too small to be the kitchen and probably an error page \u2014 rather than a file that does not run.',
          'Inside the file, a `details` at the top says what it is and what it cannot do. A `details` rather than a banner, so it is readable with no JavaScript at all, which matters most in the one situation where the JavaScript is the thing that failed. If the utility throws while being built, the failure is written onto the page rather than into a console, because a file opened from a folder has no console anybody is going to open.'
        ]
      },
      {
        label: '\u{1f50d} Three measurements decided the shape of it',
        items: [
          'The bundle has no top-level `export`, but it does use `import.meta.url` four times, and `import.meta` is a syntax error in a classic script. So the payload goes in as a module script. An inline module script fetches nothing, which is what makes it survivable from a `file:` page, where a module with a `src=` is refused outright \u2014 the refusal `index.html` already carries a whole panel explaining, because what a person opened in that case is a folder and a folder is not a server.',
          'The bundled stylesheet contains zero external `url()` references; its single `url()` is already a `data:` URI. So the CSS inlines cleanly and nothing dangles off it. The webfonts are a separate stylesheet and 684 kB of woff2, and they are not inlined \u2014 base64 would have added roughly a third again on top of a file that is already a megabyte \u2014 so the note says the text falls back to the system face, instead of shipping a file that quietly renders in a different face than the one it was designed in.',
          'The bundle reaches three sibling chunks by dynamic `import()`, plus the Python worker, plus the game catalogue, and every one of those is a network fetch at the moment it is used. A file on a disk has no origin to fetch them from, so on-device AI, the lazily loaded CodeHub runtimes and Games & Fun do not work in it. The note says that plainly, up front, rather than leaving somebody to find out at the moment they need the thing.',
          'What the note does not do is guess which utilities are affected. The catalogue carries no marker for any of it \u2014 its keys are id, name, description, cupboard, star, icon and colour, and that is the whole of it \u2014 so a per-tool claim would be an invented value wearing a specific face. The same four lines are given for every utility, and a test asserts that they are the same four lines: generic and true beats specific and wrong.'
        ]
      },
      {
        label: '\u{1f6ab} What the file deliberately leaves out',
        items: [
          'No service worker. A file on a disk has no origin to register one against, and a registration that fails on every open is noise in a console nobody has open.',
          'No model pre-cache and no AI warm-up, both of which the kitchen kicks off on a timer after boot. Neither has anything to fetch from, and a file that spends twenty seconds trying to is a file that looks broken.',
          'No navigation. A class on the root element hides the kitchen\u2019s own header, so a downloaded file has no home, no saved, no recent, no settings and no changelog button in it \u2014 it is one utility. The class is in the document statically as well as being added again on boot, so the chrome is gone before any script runs rather than appearing first and then vanishing.',
          'No close button, because there is no cupboard behind it to close into, and no download button, because a file has no bundle left to read back over a network. Both are left out rather than rendered and disabled: a dead button in a corner is a question nobody there can answer.',
          'No door. `index.html` opens with an inline snippet that reads a sessionStorage key and rewrites the document into the backup kitchen. That disguise is worth exactly as much as its address is secret, and a downloadable file is the one place it would be copied, kept and forwarded to somebody else. So the head of this document is written out from scratch rather than inherited from the page it was made on, and the test that keeps it that way asserts the snippet\u2019s signature \u2014 the one `document.write` in `index.html`, and none anywhere in the bundle \u2014 appears nowhere in the file.'
        ]
      },
      {
        label: '\u{1f9ea} Forty-three tests, and four of them were wrong first',
        items: [
          'Everything in the new module is pure or dependency-injected \u2014 the fetch, the clock, the document, the blob URL and the anchor are all parameters \u2014 so the whole path runs under `node --test` with no browser present. That is not a stylistic preference in this repository. There is no Chromium here, and 1.4S4 shipped a stale browser assertion that hid among twenty-five environmental failures for an entire release, because a failure nobody can read looks exactly like a failure nobody needs to.',
          'The generated document is parsed by a real HTML parser rather than matched with regular expressions, because the one way this feature can fail badly is the payload ending its own script element, and a regex cannot tell you whether a parser agreed with you.',
          'That failure has its own test: a bundle containing a script-closing tag and an injected element is put through the whole path, and the parsed result has one module script, no injected element, and the payload intact. The escape is a backslash before the slash, which the HTML parser does not recognise as a closing tag and which JavaScript reads back as exactly the characters it was \u2014 and the test proves the value is preserved by running the escaped code and comparing the string it produces, because an escape that quietly changed the kitchen would be worse than no escape at all.',
          'One test assembles a file from the real build rather than from fixtures: it reads the built `index.html`, lets the asset finder pick the hashed filenames out of it, serves both files from disk, and asserts that the bundle comes back out of the parsed document byte for byte, and the stylesheet with it. A fixture can be shaped until it passes; a megabyte of minified code cannot. It skips with a reason where there is no build to look at, which is CI, because the suite runs before the build there.',
          'That real-artefact test earned its keep on its first run. The fixture version asserted the whole document was free of the door\u2019s sessionStorage key, and the real bundle contains it \u2014 the cipher module uses that key, and has been shipping it to every visitor all along. So the assertion was rescoped to the part of the document this module writes, which is the part it is responsible for, and a second test now pins the boundary and the reasoning behind it, so that neither is lost the next time somebody tidies.',
          'Two more of my own assertions were wrong before they were right. One checked that a hostile tool name had not been parsed by asserting the title did not contain a script tag \u2014 but a parsed title decodes its entities, so a title whose *text* contains that tag is the safe outcome, and the assertion had it exactly backwards. Another fed the marker reader a catalogue that listed the very id it was supposed to reject, so it passed for the opposite of the reason it was written.',
          'A fourth was falsified by this very note. One test asserted that the built bundle contains no `document.write` anywhere, on the reasoning that the door\u2019s bootstrap is the only one and it lives in `index.html` \u2014 and the sentence describing that check contains the phrase, and the release notes ship inside the bundle, so the assertion became false the moment the note was written. Nothing became less safe: the phrase is prose inside a string literal, not a call. But a test that goes red because somebody described it is a test measuring the wrong thing, so it now measures what `index.html` does and what the module that builds a file emits, and leaves the payload it wraps alone.',
          'An existing test failed and was right to. It anchors on the log button\u2019s rule to prove that button takes the size of the corner row it joins rather than inventing one, and the download button now shares that rule instead of restating the same four numbers. The anchor moved to the selector list and the test now covers three buttons in a row rather than two, which is the same point made harder: sharing the rule is what stops three buttons drifting into three sizes, and a second copy of the geometry would have been free to.'
        ]
      },
      {
        label: '\u{1f527} What it is not',
        items: [
          'It is not a per-utility bundle. The file carries the whole kitchen\u2019s code, because the kitchen ships as one bundle, and splitting that 135 ways is a build change rather than a download change. It opens into one utility and offers one screen, and the note inside it says the rest of the code is aboard; calling it a single-utility file without that sentence would be precisely the kind of claim this list exists to catch.',
          'It is not a boundary. The kitchen\u2019s code is in the file, so a person who edits the marker or the hash can reach other utilities. The marker is checked against the catalogue on boot, so a file edited to name a utility that does not exist falls back to being a kitchen rather than opening a blank screen whose navigation this mode has deliberately removed \u2014 but that is a guard against a broken screen, not a lock, and nothing here claims otherwise.'
        ]
      },
      {
        label: '\u26a0\ufe0f Known rough edges',
        items: [
          'None of it has been opened in a browser. There is no Chromium in this environment, so the document is parsed, asserted and round-tripped but never actually run: whether a `file:` page executes an inline module script in every browser that matters, and whether the kitchen boots cleanly with its own header hidden, are both reasoned from measurements rather than observed. This is the fifth snapshot in a row that has to say that, and it is the same blind spot that let 1.4S4 ship a stale browser assertion.',
          'A downloaded file cannot make another copy of itself, because there is no bundle left to read back over a network. The button is omitted rather than explained in place, so the reason is written here and nowhere a person holding the file would see it.',
          'On-device AI, the lazily loaded CodeHub runtimes and Games & Fun do not work in a downloaded file, and the file cannot tell you which utilities you took are affected, because the catalogue has no marker to hang that on. The note describes the whole class of thing instead, which is honest and is also less useful than a per-tool answer would be.',
          'The webfonts are not in it, so the text falls back to the system face. Inlining them would have added roughly 900 kB of base64 to a file that is already about a megabyte, which is a bad trade for four typefaces in a file whose whole appeal is that it is small enough to send somebody.',
          'Storage in a downloaded file belongs to that file and not to the site, so nothing saved in the kitchen is in it and nothing saved in it reaches the kitchen. Two files made from the same utility on the same day do not share storage with each other either.',
          'The provenance is informational: the version a file was made from and the day it was made sit in two meta tags that nothing reads and no screen shows. A file made from a year-old build says so only to somebody who looks.',
          'The icon is fetched separately and a failure to read it is tolerated, so a file can be built without one. That is the right call for a nicety, but it means two files made minutes apart can differ in a way nothing reports.',
          'It works only on a built kitchen. On the dev server the answer is a sentence explaining that source modules cannot be inlined into a file that would run, which is the correct answer and is still an answer that says no.',
          'The two tests that look at a real build skip in CI, because the suite runs before the build there. The strongest test in the file \u2014 the one that proves the bundle survives the round trip byte for byte \u2014 is therefore only ever run locally, by whoever happens to have built recently.',
          'Nothing checks that a downloaded file still works after a kitchen change. The marker, the hidden header and the omitted navigation are all asserted against source and against a parsed document, but no test boots one, because no test here can.',
          'The public bundle grew 23.61 kB and 8.24 kB gzipped over the previous snapshot, and the stylesheet 0.60 kB. Of that growth the code is 8.38 kB and 3.37 kB gzipped, and this release note is the rest \u2014 nearly two thirds of the growth \u2014 measured by building the tree with and without the entry rather than estimated from its character count, and then measured again, because a note that states its own size is inside the size it states. All of it is ordinary bundled source: the download module and the boot wiring are imported by the page, so they ship whether or not anybody ever takes a copy of anything. That is also why a downloaded file is about a megabyte rather than about as big as the utility inside it \u2014 it is the whole bundle, plus one stylesheet, plus a note, and the only way to make it smaller is a build that emits 135 of them.'
        ]
      }
    ]
  },
  {
    version: "1.4S4",
    date: 'December 3, 2026',
    title: 'Waffle Studio has a timeline that is a sequence, and an export that says what it recorded',
    tvbr: true,
    groups: [
      {
        label: '\u{1f3ac} A timeline that is a sequence rather than a stack',
        items: [
          'Every clip on the timeline carries its own in point, out point and position now. Before this there was one `trimIn`/`trimOut` pair for the whole timeline, shared by every clip on it, and `Add Video Clip` reset that pair to the new file\u2019s duration \u2014 so adding a second clip silently discarded the trim you had just set on the first one. There was nothing left to adjust, and no way to notice.',
          'Two clips also played from the same absolute source time at once, which is not a sequence. A second clip did not follow the first, it covered it, and both ran from zero underneath each other. Each clip now maps the part of the playhead inside its own window onto its own trimmed range, so one playhead reads a different source time from each clip \u2014 which is the whole of what makes it an edit.',
          'A new clip lands at the end of the timeline rather than on top of it. The strip below the canvas shows every clip as a bar, positioned and sized from the same model that decides what the playhead draws, so a bar cannot disagree with the frame on the canvas. Bars with a gap between them are hatched, because an overlap is a thing a person needs to be able to see.',
          'Trimming ripples: shortening a clip pulls everything after it up behind it, and lengthening one pushes it back. Without that, a trim leaves a stretch of nothing on the timeline that nobody asked for. Moving a clip by hand never ripples, because placing one somewhere is a choice about exactly where it goes, and dragging the rest of the sequence with it would make a deliberate gap impossible to leave. Deleting a clip ripples like a trim does; the two behaving differently would be the surprising thing.',
          'The panel says when a ripple happened rather than doing it quietly, and the same goes for every correction: an out point past the end of its source, an in point at or after it, a position before the beginning of the timeline. Each is fixed and reported in one line, because a slider that snaps back to a different number than the one you dragged it to is a control arguing with you.',
          'The playhead scrubber follows the timeline. It was built with a ten-second range and every write to it went through `Math.min(10, \u2026)`, so a thirty-second clip could not be scrubbed past ten seconds and the badge read 10.0 s while playback carried on beyond it. It is re-ranged in place rather than rebuilt, because rebuilding throws away focus, an in-progress drag and the pointer capture that goes with it \u2014 and the range changes every time a clip is added, trimmed or removed.',
          'The step widens on a long timeline instead of staying at a tenth of a second: two minutes at 0.1 s is twelve hundred positions on a track a thumb has to hit. The budget is 240 steps, and the arithmetic that decides it is in the model where it can be asserted.'
        ]
      },
      {
        label: '\u{1f507} Every export this tool has ever made was silent',
        items: [
          'The recorder was handed `canvas.captureStream(30)` and nothing else. A canvas stream has no audio track in it, so every clip played with sound in the page and every file that came out had none. Nothing said so, because nothing checked. Each clip\u2019s audio is taken off its element where the browser will hand it over, routed through an AudioContext into a MediaStreamDestination, and mixed into the recorded stream alongside the video track.',
          'The container was hard-coded to WebM and the filename to `.webm`, which is a claim about the visitor\u2019s browser rather than about this tool. Safari cannot record WebM at all. Seven candidates are now probed with `MediaRecorder.isTypeSupported` in order of preference \u2014 WebM/VP9 with Opus first, then VP9, VP8 with and without Opus, bare WebM, then MP4/H.264 with AAC and bare MP4 \u2014 and the filename, the status line and the byte count all follow whichever one answered yes. A browser that supports none of them is told that there is no video to export and that Export PNG still works, rather than being handed a zero-byte download.',
          'The chosen mime type is also what decides whether sound is possible at all. A WebM candidate with no `opus` in it cannot carry audio however the tracks are wired, so `audioCapable` is read off the candidate and the export line says `silent` when there was nothing to record. The claim is checked against what was actually routed, not against what was asked for.',
          'Frame rate became a choice: 24, 30 or 60, offered as tabs beside the speed control, and passed to `captureStream`. It was a constant 30 in a source file, which is a decision nobody could see or change.',
          'The recording is started with a 250 ms timeslice rather than one blob at the end, so a long export is not a single enormous allocation and the progress line has something honest to say. There is a Stop button beside Export while it runs, because a recording that can only be ended by a timer is a recording you cannot end.',
          'The ceiling is now two minutes instead of fifteen seconds, and it is stated on the panel next to the export rather than living in a `Math.min`. It is still a ceiling and it is still a real one: `MediaRecorder` hands its output over as blobs held in an array until the recording stops, so the whole export lives in the tab\u2019s memory before it becomes a file. When it clamps, the status line says the timeline\u2019s length, the limit, the reason and exactly how much of the edit will be in the file.',
          'The floor went from 1500 ms to 250 ms, and that matters more than it looks. `Math.max(1500, \u2026)` meant a half-second trim recorded for a second and a half, past the end of the trim, with the last frame frozen on the tail \u2014 a defect you only ever find by watching the file that came out.'
        ]
      },
      {
        label: '\u{1f41e} Fourteen things wrong, three of them found by driving it',
        items: [
          'A ripple was computed and then thrown away. The model answers *new* objects for every clip it touched, including the ones a ripple moved, and the code that copied the checked numbers back onto the live objects copied back only the clip being edited. So the trim took effect and the ripple did not, and the strip went on describing the old positions. The test caught it as a bar that refused to move.',
          'A silent timeline reported that it had sound. Audio routing checked whether a clip had a *stream*, and every clip has one, rather than whether that stream had an audio *track* in it. So `routed` came back non-zero for clips with no sound at all, and the export line read that as \u201cthis file has sound in it\u201d \u2014 the exact dishonesty the audio work was there to remove.',
          'Both clips were composited at every handover. \u201cDoes this clip have a frame here?\u201d and \u201cwhich clip is showing?\u201d are different questions, and at the instant one clip ends and the next begins the answer to the first is two clips and to the second is one. The canvas was asking the first, so the outgoing clip was drawn underneath the incoming one at every cut \u2014 invisible while both are opaque and wrong the moment one is not. Drawing asks the model for a single owner of the playhead now, with the incoming clip winning the tie.',
          'Removing a video layer took it off the layer stack and left it on the timeline, so playback went on seeking and playing an element nothing drew, and the timeline stayed as long as a clip that was no longer there. Both removals \u2014 the layer row\u2019s and the clip controls\u2019 \u2014 go through one helper now, because two ways to remove a clip is two ways to get it wrong.',
          '`URL.createObjectURL` was never revoked. Each one keeps a whole video file alive for the lifetime of the document, so a session of adding and removing clips held every file it had ever been given. Each is recorded when it is made, revoked when its clip goes, and any still outstanding are revoked on disposal.',
          'Disposal stopped the frame loop and paused the clips, and left everything else running: a MediaRecorder still recording behind a closed window, its capture stream, the audio graph, and the timer that was going to stop it. All four are dealt with now.',
          '`role="slider"` did not answer Home or End. That is part of what the role means, and without it there is no keyboard way to reach either end of a range that is two minutes long \u2014 you arrow-key through twelve hundred positions. This one was in the shared widget, so it affected every slider in every utility in the kitchen, and fixing it there fixed all of them.',
          'The remaining seven were the ones listed in the two sections above: the shared trim, the simultaneous playback, the ten-second scrubber, the fifteen-second ceiling, the 1.5-second floor, the silent export and the hard-coded container. None of the fourteen is visible to `node --check`, and eight of them are in what the tool does after the first click rather than in how it parses or mounts.'
        ]
      },
      {
        label: '\u{1f9ea} Fifty-one tests, and why the model moved out of the widget',
        items: [
          'The timeline is a new module, `studio-timeline.js`, with no document, no canvas and no MediaRecorder in it. Twenty-one tests drive it directly: clip arithmetic, trim validation and every correction it makes, rippling, removal, which clip owns the playhead, source-time mapping, the seek plan, the scrubber range, the strip\u2019s bar geometry, codec choice against a Chrome-shaped and a Safari-shaped and a nothing-shaped browser, the export plan and its clamps, and the audio plan.',
          'That is the reason it moved. This repository has two Playwright files that cannot run in this environment at all, and a timeline whose only test needs a browser is a timeline nobody can test here. The Art Studio\u2019s layer model already works this way, and this follows it.',
          'Thirty more mount the real Studio in jsdom and drive it: adding clips through the real file pill, letting their metadata load, clicking bars on the strip, arrow-keying the sliders, sweeping the playhead, exporting against a fake MediaRecorder, and disposing. The canvas is a stub that records what it was asked to draw, which is enough because the question is never the pixels \u2014 it is which layers were drawn for a given playhead.',
          'The frame loop is hand-rolled rather than jsdom\u2019s. `pretendToBeVisual` runs its own 16 ms window loop forever, so every test finished and the runner never exited; the first attempt at this suite hung for fifteen minutes. A pump the test owns is both exitable and steppable, so playback can be advanced by exact frames.',
          'The canvas log is cut into frames at each `clearRect`. Asserting on the whole log accumulated every frame of a scrubber sweep, which made a clip that had already finished look like it was still being drawn \u2014 a false failure pointing at correct code, which is the kind that costs the most time.',
          'The suite is 1002 tests, of which 976 pass and 26 fail, and all 26 are the same Chromium-only failures that were there before this build: 24 across the code runtimes and CodeHub and 2 in the service-worker test.'
        ]
      },
      {
        label: '\u26a0\ufe0f Known rough edges',
        items: [
          'None of this has been opened in a browser. jsdom has no real MediaRecorder, no real canvas, no video decoding and no AudioContext, so the recorder, the codec probe, the audio graph, the capture stream and the download are all fakes in the tests. What Chrome actually produces from `canvas.captureStream(60)` plus a mixed audio track \u2014 and whether it produces it at 60 fps on a tablet without dropping frames \u2014 is unmeasured.',
          'Two minutes is still a ceiling. It is a much better ceiling than fifteen seconds and it is stated on the panel and repeated in the status line when it bites, but a long edit still cannot be exported in one go, and the reason is that the recording is assembled in memory. Streaming it to disk needs the File System Access API, which Safari does not have.',
          'All the clips\u2019 audio is summed into one destination and stays connected, so the mix is only correct because clips outside the playhead are paused. A clip that is silent for any other reason \u2014 hidden, or paused by the browser for a policy reason this code cannot see \u2014 would behave differently than intended, and there is no per-clip volume, no fade and no way to hear the mix before exporting it.',
          'The strip is one lane. Clips that overlap are hatched and the later one wins the playhead, but they are not drawn on separate tracks the way a real NLE would, so three overlapping clips are three bars in the same space.',
          'Ripple is a policy, and only one policy: trims and deletes ripple, moves do not. A real editor offers ripple, roll, slip and slide as distinct operations; this offers two of them welded together and one that is not.',
          'A clip and its layer are still one object, which is why every answer from the model has to be copied back onto it. That copying is where the ripple bug lived, and while it is documented at both ends it remains a trap for the next person who adds a field.',
          'Nothing is persisted. Closing the Studio discards the timeline, the trims and the positions; there is no project file and no localStorage, so an edit is a single sitting. The Art Studio has a serialised project format and this does not.',
          'The catalogue description said \u201cWebM export\u201d, which was a claim about the visitor\u2019s browser rather than about the tool, and it now says \u201cMulti-layer Photo & Video NLE + clip timeline\u201d. One test failed on the change and it was right to: a public release note from 1.2.10 quotes the old copy verbatim while arguing that it is too long for a plinth label. The note is a record of what a visitor read then and is not rewritten to suit the present \u2014 the same rule its own numbers follow \u2014 so the test now pins both strings, today\u2019s copy and the historical quote, which is a stronger thing to assert than either one alone. The new wording is also two characters longer than the one it replaced rather than eleven, because the argument that note was making was about length.',
          'Of the four things 1.4S1 opened this cycle for, three are done: bring-your-own-key shipped in 1.3.5, and this snapshot is the per-clip timeline and the export ceiling together, because they turned out to be one piece of work \u2014 the recorder, the clip model and the length of a recording cannot be fixed separately. Downloading a single utility as one HTML file is the one still ahead.',
          'The public bundle grew 29.93 kB and 10.33 kB gzipped over the previous snapshot, and the stylesheet 1.61 kB. Half of that growth is this release note again: the code is 14.76 kB and 5.43 kB gzipped, measured by building the tree with and without the entry rather than estimated from its character count. Unlike the Java interpreter in the last snapshot, all of it is ordinary bundled source \u2014 the timeline module and the Studio\u2019s rewiring are imported by the page, so they ship whether or not anybody ever opens Waffle Studio. The same tradeoff the fidgets cupboard made in 1.4S2, and for the same reason: making one utility load lazily while every other one opens through a synchronous dispatch is a restructuring nobody has decided is worth it.'
        ]
      }
    ]
  },
  {
    version: "1.4S3",
    date: 'December 3, 2026',
    title: 'Java runs here now, as far as a browser can honestly take it \u2014 and the cabinet remembers what you played',
    tvbr: true,
    groups: [
      {
        label: '\u2615 Java, which is a subset and says so',
        items: [
          'CodeHub has a Java entry and its Run button works. It is labelled \u201cJava (subset)\u201d and it is one: a lexer, a recursive-descent parser and a tree-walking interpreter in `runtimes/java-subset.js`, in the same category as the BASIC, Forth, Lisp and Scheme subsets that were already here. It is not a JVM, not a compiler and not a transpiler, and nothing in the interface says otherwise.',
          'There was no JVM to have used. `registry.npmjs.org/cheerpj` answers `{"error":"Not found"}` and a registry search for a browser Java virtual machine returns nothing installable, so the choice was a subset with its limits written down or an editor-only entry with a disabled button. The kitchen already had both kinds, and for a language this many people ask for the honest one is the one that runs something.',
          'What runs: classes, fields, constructors, static and instance methods, `public static void main(String[] args)`, `int`, `long`, `double`, `boolean`, `char`, `String` and one-dimensional arrays of them, the full statement set including `switch` with real fallthrough, casts, the ternary, compound assignment, `++` and `--` on both sides, the String methods, and `Math`, `Integer`, `Double`, `Boolean`, `Character` and `String.valueOf`.',
          'What does not: packages, imports, `try`/`catch`/`throw`, `extends`/`implements`, interfaces, enums, records, generics, lambdas, varargs, inner classes, `super`, `instanceof`, `byte`/`short`/`float`, and arrays of more than one dimension. Each is refused with a message naming the feature rather than reporting a syntax error, because \u201cexpected ; but found try\u201d describes the parser and not the program.',
          'Three places it deliberately differs from `javac`, all written at the top of the file: `==` on two Strings compares their text where Java compares references; `long` is a JavaScript number, so it loses precision beyond 2^53 where Java would not; and an object with no `toString` prints as `ClassName@n` with a small counter instead of an identity hash. `int` is exact and wraps at 32 bits, as Java specifies.',
          'It bounds itself the way the other interpreters here do \u2014 20,000,000 steps, 800 nested calls, 100,000 characters of output, 1 MB of source, and no array larger than 20,000,000 elements \u2014 and every one of those throws a message quoting the number it enforced, so a stopped program says why it stopped.',
          'One hundred and nineteen whole programs are asserted end to end in `tests/java-subset.test.js`, 144 assertions with the lexer, parser, limit and isolation cases, each pinning the exact text a program prints or the exact wording of its refusal. Every expectation was checked against what `javac` does with the same source, and nine of them were written down wrong the first time; the commit message lists each with the reason it changed, so the difference between \u201cthe interpreter is right\u201d and \u201cI assumed\u201d stays visible.'
        ]
      },
      {
        label: '\u{1f4dc} The kitchen was already bigger than its own documentation',
        items: [
          '`runtimes/README.md` claimed 75 catalogue entries \u2014 13 executable, 5 subsets, 57 editor-only \u2014 and listed Ruby, PHP, Haskell, Luau, Clojure, Prolog, Tcl, jq, WebAssembly text, Sass, YAML, TOML, XML, Markdown, C, C++, Node.js and Racket as editor-only with their Run buttons disabled. The registry in `tools-code.js` says otherwise and always did: those entries are marked executable and `worker.js` has real cases for them. The true count is 83 entries, 35 executable, 8 subsets and 40 editor-only, and the table has been rebuilt from what the two files do rather than from what that section used to say.',
          'The same section stated that an attempted `@chriskoch/jscpp` lookup returned npm 404, \u201cso it was not used or claimed\u201d. It is used: `worker.js` loads `vendor/jscpp.js` and runs C and C++ through it. The registry lookup failing was true and beside the point, since the file was vendored some other way. JSCPP was loaded in a sandbox and observed compiling and running a C++ program that printed `hi` and `42`, so the entry stays and the sentence denying it does not.',
          'A note in the language registry called the Ruby runtime \u201cOpal 3.0\u201d. The bundle reports `Opal.RUBY_ENGINE_VERSION` as `1.7.3` and `Opal.RUBY_VERSION` as `3.2.0`, so 3.0 was neither number \u2014 it had read the Ruby language version as the Opal version and then rounded it. It reads \u201cOpal 1.7.3 (Ruby 3.2.0 semantics)\u201d now.',
          '`vendor/versions.json` listed 8 packages while the folder holds considerably more. It lists 25 now, and 13 of those read `"unknown"`. That is a claim rather than a gap left to be filled in later: nothing in the shipped bundle reports a version for JSCPP, Tcl-JS, Scittle, JSHC, WABT, Luau, jq-web, marked, EJS, js-yaml, smol-toml, fast-xml-parser or the PHP build, and a plausible-looking number would be believed.',
          'Four versions were established from evidence rather than assumed, and recorded with how: Tau Prolog answers `pl.version` with `0.3.4` and carries a status field of its own saying it is not finished, which is upstream describing upstream and not this project labelling its builds \u2014 `vendor/PROVENANCE.md` quotes that field exactly, because a word about somebody else\u2019s software belongs in their file rather than in ours; Handlebars reports `4.7.10`; `DartSass.info` reads `dart-sass 1.108.2`, compiled by dart2js 3.13.7; and Opal gives the two numbers above. A new `vendor/PROVENANCE.md` holds that table, what each `unknown` package was nonetheless observed to do, and one thing stated plainly \u2014 those thirteen have no licence file in this repository.',
          'That licence gap is recorded rather than papered over. Shipping third-party code without its licence text is a problem whether or not the code works, and the useful move was to write down which packages are affected and what would settle each one. This release adds no new vendored binary, because the Java interpreter is source written for this repository, so it does not widen the gap.',
          'Not every wired runtime was seen to run, and the README now says which is which. Observed producing correct output while writing this: JSCPP, dart-sass, js-yaml, smol-toml, marked, the XML validator, Handlebars, EJS and the Java subset. Loaded but not seen completing a program: Scittle, JSHC, Tau Prolog, Tcl-JS, and Opal\u2019s `eval`, which needs the `opal-builder` that `worker.js` does load. Not loaded at all: Pyodide, Luau, the PHP build, jq, WABT, sql.js, Fengari and BashKit, none of which this snapshot touched.'
        ]
      },
      {
        label: '\u{1f579}\ufe0f The cabinet remembers, sorts, and can be walked with the keys',
        items: [
          'Games & Fun keeps a play history. Opening a game moves it to the front of a \u201cRecently Played\u201d shelf and puts a `\u25b8 played 3\u00d7` pill on its cartridge, and every game has a star beside it that makes it a favourite behind a new `\u2605 Favourites` chip. Both live in one localStorage key, `arcade-play-history-v1`, and a line at the bottom of the cabinet says so in words: kept in this browser only, no account, no upload, nothing leaves the page. There is a button that clears it, and it reports whether the clear actually took.',
          'A write is not treated as a save until it has been read back. `setItem` can return without throwing and keep nothing \u2014 a private window, a full quota, a host that hands back a shim \u2014 so `saveHistory` reads the key again and compares, and answers `null` when the round trip did not hold. The cabinet then goes on working from memory and the status line says \u201ccould not be written back, so this session only\u201d instead of implying a memory that is not there. This is the same failure BYOK key storage had, fixed here first rather than rediscovered.',
          'Four shelf orders, as buttons: featured first, A to Z, recently played, most played. Buttons and not a `<select>`, because this project uses no `<select>` anywhere and one tray is not the place to start \u2014 a test walks the whole catalogue and fails if any tool introduces one.',
          'Two of those orders can have nothing to order, and now say so instead of drawing a banner that claims otherwise. \u201cMost played\u201d with no plays used to put all 51 games on a shelf headed MOST PLAYED HERE with every count at zero, which is a heading describing something that has not happened. It shows the heading, the reason underneath it, and no cartridges.',
          'The arrow keys walk the shelf \u2014 left and right by one, up and down by a row, Home and End to the ends \u2014 and Escape closes the player. Tab alone across 51 cartridges is a long way to go, and the grid is two-dimensional while a tab order is not.',
          'The shelf is two across on a narrow window and three on a wide one, and it is re-laid-out when that changes. The column count was read once at mount, so turning a tablet sideways left the shelf in the old shape until something else happened to redraw it. The resize handler is debounced at 180 ms, does nothing when the column count has not actually changed, and is removed on disposal along with the two keydown listeners.',
          'The empty shelf now suggests four titles taken from the catalog rather than typed into the file. The old wording named games by hand and one of them, \u201cBloons TD\u201d, is not a title in the cabinet at all. Worse, the search box invited that exact phrase in its placeholder and then found nothing with it: the title is \u201cBloons Tower Defense\u201d and the id is `bloons-td`, so no field held the phrase with a space in it. Matching folds hyphens and underscores to spaces on both sides now, and a test types every name the placeholder offers and fails if any of them comes back empty.',
          'A game carrying an age rating is never added to the play history. The gate in front of it promises \u201cnothing here is remembered\u201d, and a running tally of how often somebody opened the one adult-rated game in the cabinet is exactly the trace that promise rules out \u2014 most of all on a device a child also uses. Starring one is still allowed, because that is a deliberate act rather than a record of a tap. This came out of an existing test asserting that nothing at all is stored after a rated game is opened, and the fix was to honour the assertion rather than weaken it.',
          'The \u201cSurprise Game\u201d button no longer offers the same game twice running, and still respects whatever shelf is on show, so inside a genre it only picks from that genre.'
        ]
      },
      {
        label: '\u{1f41e} Ten things that only running them found',
        items: [
          'A `char` lost its type the moment it was stored. Chars are a boxed one-character String, because a char and a String of length one are the same bits and different types, and the coercion putting one into a variable returned its text instead of the boxed value. Everything downstream then saw a String: `switch (c)` threw that it could not compare a String with a char, and `c.length()` answered 1, which is a String method on a type that has no methods at all.',
          'Arithmetic on a char decoded it twice. `\'b\' - \'a\'` returned 0 rather than 1, because the char had already been turned into 98 and was then decoded again \u2014 and the character at index 0 of the string \u201c98\u201d is \u201c9\u201d, which is 57. Two chars both decoding to 57 subtract to zero, and the reason that is not obvious is that zero looks like an answer.',
          '`break` inside a `while` was read as \u201cgo round again\u201d. The signal handling treated a break as a continue, so `while (true) { i++; if (i > 5) break; }` ran to the 20,000,000-step limit instead of stopping at 6. There are four loops in the interpreter and each carried its own copy of the same if-chain; they all go through one classifier now, because the distance between that bug and a correct loop is one branch.',
          'Whether a division was integer or floating point was decided from the value, so `10.0 / 4` printed 2. To JavaScript 10.0 is an integer, and only the static type can tell `10.0 / 4` from `10 / 4`. The interpreter carries a static type for every expression now and uses it in the two places where Java\u2019s answer depends on the type rather than the value: printing a double, and concatenating one.',
          '`true ^ false` printed 0. The static type of `&`, `|` and `^` was hard-coded to `int`, which is right for numbers and wrong for booleans, and the printer then converted `true` to a number in order to format it. Java has both operators behind the same three symbols and decides by operand type, so the interpreter does too.',
          'A static method could call an instance method and get an answer. `f()` from `main`, where `f` is not static, returned a value with no receiver at all; `javac` refuses it, and it is refused here now with the reason given: a static method has no `this` to call it on.',
          '`for (P p : ps)` was a syntax error. The enhanced-for parser recognised a primitive or a String loop variable and not a class-typed one, so the most ordinary loop over an array of your own objects did not parse. `P[] ps = new P[2];` failed one statement earlier for the same reason \u2014 a declaration was only recognised when it began with a type name the parser already knew.',
          'The cabinet did not redraw when a game was opened. The play was recorded and the shelf was left alone, so the count pill and the recently-played shelf appeared only once some unrelated re-render happened to come along. Redrawing replaces the cartridge that was clicked, which is its own trap: the node to return focus to on close has to be found again in the new shelf, because a detached element refuses focus silently.',
          'The history row read a variable declared below it. `let` is not hoisted past its own declaration, and the row that discloses what is stored was built above the block that works out whether storage exists at all, so mounting the cabinet threw before a single card was drawn. The state moved above the construction.',
          'None of the ten is visible to `node --check`. Eight are in what the interpreter does with a value rather than how it parses one, and the two in the cabinet are in what happens after a click. Six were found by asserting whole programs against what `javac` prints and two by mounting the cabinet in a DOM and driving it, which is the same split that found the BYOK panel bug and the same reason both suites drive the thing rather than read the source.'
        ]
      },
      {
        label: '\u{1f9ea} Two hundred and twenty-eight tests, and what they cost',
        items: [
          'The suite is 951 tests, of which 925 pass and 26 fail, and all 26 are the same Chromium-only failures that were there before this build \u2014 24 across the code runtimes and CodeHub and 2 in the service-worker runtime test, all of which need a real browser and a real worker rather than a DOM. Before this snapshot the suite was 723.',
          'Two hundred and twenty-eight are new: 144 for the Java subset, 59 driving the cabinet in jsdom against the real `games/catalog.json`, and 25 for the storage module on its own against a hand-built localStorage that can be made to swallow writes.',
          'The Java suite needs no browser. The interpreter is plain source with no DOM and no worker in it, so it runs anywhere \u2014 which is why it was written that way, in a repository where the two Playwright files cannot run in this environment at all. A subset that could only be checked in a browser could not have been checked here.',
          'The storage tests reach the failures a UI test cannot: a store that throws on read, one that throws on write, and one that accepts a write and keeps nothing. The third is the one that matters, because from the outside it is indistinguishable from success until something is read back.',
          'The cabinet tests assert against the real catalog rather than a fixture, which is what makes them able to fail on a stale suggestion. They check that every catalogued id is on a shelf and none is invented, that every game is reachable from at least one genre chip, that every title the empty shelf suggests is a title the cabinet holds, and that the age gate has no route round it now that a star and a count pill sit on the same cartridge.',
          'Nothing here was listened to, looked at, or opened in a browser. The Java cases assert the text a program prints and the cabinet cases assert the DOM a mount produces; how either of them looks or sounds is unmeasured, exactly as it was for the fifteen fidgets in the snapshot before this one.'
        ]
      },
      {
        label: '\u26a0\ufe0f Known rough edges',
        items: [
          'The Java subset has never run in a browser. It was written, tested under Node, and copied into `dist/runtimes/` by the existing build step, and it was seen to run from the built copy under Node \u2014 but the path a visitor takes is `worker.js` dispatching to it inside a real worker, and that path belongs to the 26 tests that cannot run here. The dispatcher case is eight lines and follows the shape of the Luau case beside it.',
          'It is a subset of Java and not Java, and the gap is wide. No inheritance means no polymorphism, which is most of what an object-oriented language is for; no exceptions means a failure ends the run rather than being caught; no collections means no `List`, no `Map` and no `ArrayList`, so anything that would reach for one has to be written with arrays. Somebody pasting real Java into it will hit a refusal quickly. The refusals name the feature, which is the most useful thing a subset can do, and the file lists what is out before it lists what is in.',
          'Two constructors of one class taking the same number of arguments are refused rather than disambiguated, because telling them apart means comparing types and this subset does no overload resolution. The same goes for two methods with one name and one arity.',
          'The static typing that decides how a double prints covers the expression shapes the interpreter knows and falls back to the value for the rest, so a double reaching `println` by a path it cannot type prints as JavaScript would. Every declared double, literal, cast and `Math` result is typed, which is the common case and not the whole of it.',
          'Thirteen vendored packages have no recorded version and no licence file. Establishing either means matching a minified bundle to an upstream release, which is a research task nobody has done; `vendor/PROVENANCE.md` says what would settle each one.',
          'Play history is per browser and per origin with no export and no import, so it follows nobody to another device and clearing site data removes it without the cabinet being involved. It is also unbounded in time: counts never decay, and the only way to reset one is to clear the whole history.',
          'The cabinet keeps nothing at all about a rated game, which is deliberate, and it keeps a star for one if you ask it to. Those two rules sit next to each other and are not obviously the same rule; the reasoning is in a code comment and in the entry above, and only the play-count half is pinned by a test.',
          'The games themselves are untouched. All 51 entrypoints, the cabinet markup and the four originals are exactly as they were \u2014 this snapshot changes the shelf they sit on and nothing inside them. `tests/games-smoke.mjs` loads each one in a real browser and asserts that none of them reaches the network; it is a standalone script rather than part of `npm test`, and it was not run here.',
          'The four things 1.4S1 opened this cycle for are down to three. BYOK was the third of them and it shipped in 1.3.5, which has now merged to main; the Waffle Studio per-clip timeline, the Studio export ceiling and downloading a single utility as one HTML file are all still ahead. None of them was touched by this snapshot.',
          'The public bundle grew 30.53 kB and 10.55 kB gzipped, and roughly two thirds of that is this release note. That is worth saying plainly, because it is the largest single thing this snapshot adds to what a visitor downloads, and it is prose rather than code: the cabinet work, the storage module, the corrected registry and the rewritten runtime documentation together come to 9.60 kB and 3.34 kB gzipped, and the stylesheet 1.55 kB. Every one of those four numbers was measured by building the tree twice rather than subtracted from a figure somebody remembered, because a bundle size quoted from memory has been wrong here before. It is also a figure that describes itself: these two sentences are inside the bundle they are sizing, so the number was rebuilt and re-read until adding it stopped changing it, and it is stated to the hundredth of a kilobyte only because that is the precision the build reports and not because the prose is stable to it.',
          'The Java interpreter adds nothing to the bundle at all. `runtimes/` is copied into `dist` verbatim by the build rather than bundled, so the interpreter is 98,702 bytes sitting on its own, fetched by the worker only when somebody runs Java \u2014 the same as every vendored runtime beside it, and the reason a new language costs the public page nothing until it is used.'
        ]
      }
    ]
  },
  {
    version: '1.4S2',
    date: 'November 30, 2026',
    title: 'The drums have a pitch you can change, and the kitchen grew a ninth cupboard of fifteen things to do with your hands',
    tvbr: true,
    groups: [
      {
        label: '\u{1F941} Drum pitch, on the engine rather than at the call sites',
        items: [
          'Waffle Music Lab has a Drum Pitch control now: twelve semitones down to twelve up, an octave each way, on the Song Maker, on the Rhythm mode and on the 808 Beat Maker. At zero the badge reads as built rather than 0, because a control that says zero invites the question zero of what, and the honest answer here is that zero is the kit exactly as it has always been.',
          'It lives on `createAudioEngine()` rather than being handed in at each of the dozen-odd places a drum gets played, and that is the whole design decision. A pitch passed per call site is a pitch some mode forgets to pass, and the failure is specific and quiet: five drums move and one stays where it was, so a kit sounds half-changed and nothing anywhere reports an error. On the engine, there is no call site that can forget.',
          'Four of the drums are noise, and noise has no oscillator to retune. The hihat, the open hat, the clap and the snare\u2019s noise layer are a buffer behind a filter, so for those the multiplier moves the filter instead: the hihat\u2019s highpass goes from 6800 Hz to 13600 at +12 and the clap\u2019s bandpass from 1800 to 3600. An octave on the kick that leaves the snare behind is not a pitch control, it is a kick control.',
          'Stored as a multiplier and shown in semitones, because those are what two different parts of this want. The multiplier is what the oscillator maths and `exponentialRampToValueAtTime` take; semitones are what the rest of the cupboard already speaks, in the scale finder and the interval trainer. The engine clamps it to 0.125\u20138 whatever the slider says, because an unclamped multiplier can reach zero and an exponential ramp to zero throws rather than making a quiet sound.',
          'The WAV export synthesises its own kick instead of recording the engine\u2019s, so it reads `getDrumPitch()` and scales its own sweep, which starts at 120 Hz and lands at 35. Without that the grid plays one pitch and the file you download plays another, and the disagreement only ever surfaces in the file \u2014 which is the worst place for it to surface, because by then the session that made it is over.',
          'Eight tests drive it through a recording AudioContext that keeps every frequency it was asked for: the kick still starts at 145 Hz and lands at 38 exactly as it did before this build, at +12 they are 290 and 76, the snare\u2019s band moves 1200 to 2400 with its body 185 to 370, and \u221212 stops at 72.5 rather than going further. Nothing has been listened to. Those are the numbers the audio graph was handed, which is the part that can be checked without ears, and the part that would have been wrong quietly.'
        ]
      },
      {
        label: '\u{1F5C4}\u{FE0F} A ninth cupboard, and the mechanism that had to grow to hold it',
        items: [
          'Fidgets & Gimmicks, with fifteen utilities in it, each one its own utility rather than one toy box with fifteen tabs: Pop-It, Bubble Wrap, Fidget Spinner, Fidget Cube, Infinite Bubble, Stress Ball, Newton\u2019s Cradle, Zen Garden, Satisfying Clicker, Gear Train, Switch Board, Spinner Ring, Sand Timer, Magnetic Putty and Kaleidoscope. None of them computes anything. That is what they are for.',
          'It could not be expressed with what was already there. `backupToolAdditions` splices a tool into a cupboard that exists: every entry names an `after`, the shipped tool it sits beside, and a new cupboard has nothing to sit beside. So the mechanism grew a second list, `backupCupboards`, with a `resolveCupboards(includeBackup)` beside `resolveTools(includeBackup)`, folded into the same places that already decided what a shelf holds.',
          'The public kitchen is bit-for-bit what it was. `resolveTools(false)` still hands back the identical `allTools` array \u2014 the same object, not a copy, because anything else means per-render work a page that has not changed should not be doing \u2014 and `cupboardToolCount(\u2018fidgets\u2019, false)` is 0, because asked without the flag the cupboard does not exist rather than reporting fifteen utilities nobody on that page can open. The test kitchen resolves nine cupboards and 135 utilities.',
          'What a cupboard actually costs is more than a list: a door icon and fifteen props drawn by hand, a colour and a trim and two doodles and a signboard line, a branch in the mount dispatch ahead of the fall-through to Text & Art, a hash route, and a star for the plinth. Four lookups in app.js went to the shipped list alone, and `cupboards.find()` answers undefined for a backup cupboard \u2014 which does not throw. It renders as a door with no name, no trim colour and no star. All four read the resolved list now, and a test fails if any one of them goes back.',
          'The star rule gained one named exception. A backup addition still cannot take a plinth from the shipped tool it sits beside, because that would advertise an unfinished thing as a cupboard\u2019s flagship. A cupboard that only exists here has no shipped tool on it at all, so blanking its star would leave the ninth door opening onto a bare shelf with nothing on it \u2014 the one layout the bookcase was never written for. The exception is spelled out in the expression that decides it rather than left implicit in a comment.',
          'Eighteen tests hold the cupboard: the boundary in the catalogue, all fifteen mounting and being driven in a DOM, and the wiring around them. Ten of the fifteen animate on a frame loop and five are grids you click, and the suite names which is which, because a fidget that animates when it should not is a drain and one that does not animate when it should is broken, and both look identical to a test that only mounts.'
        ]
      },
      {
        label: '\u{1F41E} Four bugs that only running them found',
        items: [
          'Newton\u2019s Cradle swung once every eight seconds. The angle is drawn in degrees but a pendulum\u2019s restoring force is a sine of the angle in radians, and the conversion was done going in and not coming back out, so the period was 180/\u03C0 times longer than the one written in the comment beside it. It is not a crash and it reads as correct in the source: it is a cradle moving through syrup. A test that counted clacks over 220 frames got one, and that is the only reason anybody knows.',
          'Pop-It counted pushes rather than bubbles, so a toy with thirty bubbles read 31 of 30 the moment anybody pushed one back out and pushed it through again. The readout is how many are through now, which makes it signed, and the tally it replaced was the kind of number that only ever looks wrong on the second interaction.',
          'Four of the spinning ones \u2014 the fidget spinner, the anxiety ring, the gear train and the kaleidoscope \u2014 had a turn counter that could never leave zero. The angle has to be taken modulo 360 so it does not grow into an enormous number after an hour of spinning, and `Math.floor((angle % 360) / 360)` is zero for every value that angle can then take. Each one carries its own accumulator now, fed the same per-frame delta the angle is, so the display stays bounded and the count does not.',
          'Bubble Wrap remembered its best run as the lifetime total, so the number only ever climbed and stopped meaning anything by the third sheet. It is measured per sheet now, which is what the label was already claiming it measured.',
          'None of the four is visible to `node --check`, and a test that only mounts passes all four of them, because they all live in what the toy does after the first frame. The suite that caught them drives the toys instead: it counts the frames each fidget requests and cancels, so a loop left running behind a closed window fails as well, and it steps the physics frame by frame rather than assuming a pendulum is a pendulum because the code says pendulum.'
        ]
      },
      {
        label: '\u26A0\u{FE0F} Known rough edges',
        items: [
          'The four things 1.4S1 opened this cycle for are all still ahead of it: the Waffle Studio per-clip timeline, the Studio export ceiling, bring-your-own-key, and downloading a single utility as one HTML file. This snapshot is the drum pitch and the cupboard and nothing else. The entry below said three of the four were still ahead and then listed four of them; all four were, and it says so now rather than being left to disagree with itself.',
          'Drum pitch is per engine and there are three engines. The Song Maker, the Rhythm mode and the Beat Maker each build their own, so a pitch set in one does not carry to another and nothing is persisted \u2014 three sliders, each reading as built when you arrive. That is honest and it is not one setting, and the reason it is not is that the three surfaces were already separate before this build. Sharing one value across them means deciding whether a kit\u2019s tuning is a property of the song or of the room, and nobody has decided.',
          'The fifteen fidgets have never been opened in a browser. They are driven in jsdom, which has no AudioContext, no layout and no compositor: pointer events are dispatched with coordinates, the physics is stepped frame by frame, and the sounds are asserted to be silent rather than heard. How they feel under a thumb, and whether a 180-cell sand tray or a conic-gradient disc behaves on a phone, is unmeasured.',
          'The cradle is a stylised transfer and not a simulation. Only the two end balls swing and the middle three are pinned, which is why they never move; momentum is handed across at the crossing rather than propagated through a row of contacts. Lifting two balls on one side \u2014 which a real cradle does, and which is the interesting case \u2014 is not modelled, and clicking a middle ball does nothing on purpose rather than by oversight.',
          'No fidget keeps any state. Closing the window discards the sheet of bubble wrap you were halfway through, the sand you had raked and the clicker\u2019s count, and nothing is written to localStorage, so there is no score to come back to and no reason to reopen one for a number somebody else might have left.',
          'The kaleidoscope test counts percentage signs in its gradient rather than colours, because jsdom rewrites hex as rgb() and keeps the stops. So what is pinned is that the segment count follows the mirror slider and that a palette change repaints the disc \u2014 not that the palette it paints is the one that was asked for.',
          'The public bundle got 52.7 kB bigger and 15.5 kB bigger gzipped, for code the public page can never run. The fidgets are 52,544 bytes of source and their sixteen icons another 11,144, and app.js imports the module the same way it imports the other eight, so the gate is the catalogue rather than the build \u2014 the same way the console log and the backup banner are gated, and a gate that decides at runtime still has to ship the thing it decides about. It could instead be a chunk that only the test kitchen fetches, which would leave the public bundle exactly as it was; that means making one cupboard mount lazily while every utility opens through a synchronous dispatch, and nobody has decided that 15 kB is worth restructuring the path every tool in the kitchen takes.',
          'The suite is 612 tests, of which 586 pass and 26 fail, and all 26 are the same Chromium-only failures that were there before this build: the code runtimes and CodeHub, which need a real browser and a real worker rather than a DOM. Twenty-four assertions read TVBR_LOG by index, so the entry above shifted every one of them in a single counted pass. Three more pinned how many utilities a kitchen holds and had to be rewritten rather than bumped, because they said the two kitchens hold the same 120 \u2014 which was true, and is not any more, and a test that keeps passing by being edited to agree with the code is a test that has stopped testing.'
        ]
      }
    ]
  },
  {
    version: '1.4S1',
    date: 'November 29, 2026',
    title: 'The test builds read as snapshots now, and this one is open for four things that are not in it yet',
    tvbr: true,
    groups: [
      {
        label: '\u{1F504} A third spelling, and what did not get renamed for it',
        items: [
          'This build reads 1.4S1. S is for snapshot: a test build named for what it is \u2014 unfinished work a person can open and try \u2014 rather than for whether it sits before or after a release, which is what TVBR and TVAR were each saying. Neither word is retired: thirteen entries carry them and keep them, because relabelling an entry rewrites the history of a build somebody can still open.',
          'Only the template moved. The counter, the cycle and the list are still TVBR, TVBR_CYCLE and TVBR_LOG in the source, for the reason the 1.3 TVAR 1 entry gives and nothing has changed it: renaming them would touch every entry and every test that reads them by name, to no effect on a single visitor. The spelling reaches the screen from one line, so one line is what changed.',
          'The cycle reads 1.4, which is the first time it has moved since 1.3 opened, and it moved for a reason the earlier comment had to be rewritten to explain. 1.3.2 was still the 1.3 line, so the counter moved and the cycle stayed. This work is aimed at a 1.4 that does not exist, so both move.',
          'The public kitchen stays on 1.3.2 and does not know any of this happened. Every feature below is gated on the backup build, so index.html has nothing to render and nothing to leak: no BYOK field, no download button, no infinite grid, no timeline.'
        ]
      },
      {
        label: '\u{1F3AF} What this snapshot is open for, and the limit each one is answering',
        items: [
          'Waffle Music Lab without the sixteen \u2014 landed. The Song Maker was `const cols = 16` and `const rows = 14`, which was not a limit anybody had chosen, just the size the arrays happened to be allocated at. Both are state now, with a + Row and a + Bar beside the transport, and neither has a ceiling: the buttons are rebuilt from those two numbers, so the DOM is a rendering of the grid rather than the grid itself.',
          'A row is added at the top, because `getRowMidi` counts up from the bottom row. Prepending one leaves every note already written at exactly the pitch it had; appending one would have kept the array indices and moved the whole tune down a scale degree, one row at a time. A bar is eight steps, because this grid is eighth notes and eight keeps the every-fourth-cell shading in phase with the beat it was already marking.',
          'Two repaints got narrower, and that is what makes the growth usable rather than merely possible. Playback now paints the column it is playing and the one it just left instead of every cell in the grid, and a click paints one cell instead of the whole tool. At 14 \u00D7 16 neither was measurable. At the 34 \u00D7 96 that twenty rows and ten bars reach without any effort, both would have been.',
          'Six tests run the growth in a DOM rather than reading the source for it: the size it opens at, a row that moves every existing note one index and no pitch, a bar that keeps the beat shading in phase, new cells that take a note and give it back, 3264 buttons with the opening melody still in them, and the one source pin the whole scheme rests on \u2014 that rows are still numbered from the bottom up.',
          'Waffle Studio with a timeline. Every video clip shares one `trimIn` and one `trimOut` today, so two clips cannot be placed against each other at all: they start together, and the sequence loops the one window they share. Per-clip in and out points on an unbounded set of tracks is the overhaul.',
          'Waffle Studio export without the ceiling. The recording length is `Math.max(1500, Math.min(15000, (trimOut - trimIn) * 1000))` \u2014 fifteen seconds, hard \u2014 the stream is `captureStream(30)`, and WebM is the only container offered. Length, frame rate and resolution become choices rather than constants.',
          'Bring your own key, experimental. Named presets for OpenAI, Anthropic, Google and OpenRouter, plus a base-URL field so anything OpenAI-compatible works the same way, including a local Ollama. A grep of the repo finds no key handling of any kind today, so this is new surface rather than a change to existing surface \u2014 which is why it is in a snapshot and gated hardest: the key lives in this kitchen\u2019s own localStorage, goes only to the endpoint typed beside it, never to this site, and the public build gets no BYOK UI at all.',
          'Any single utility as one HTML file, and the games too. The games already are: `dl.download = game.id + \u2019.html\u2019` hands over the file a game already is, because each one is a standalone page in games/cabinet. The 105 utilities are not files, they are mount functions inside one bundle, so each needs a shell built around it \u2014 a different mechanism for the same button, which is the reason this is snapshot work.'
        ]
      },
      {
        label: '\u{26A0}\u{FE0F} Known rough edges',
        items: [
          'All four of the remaining features are still ahead of this commit: the Studio timeline, the Studio export ceiling, BYOK, and the utility downloads. The Music Lab growth is in it, and the item above was rewritten when it landed rather than left describing an intention \u2014 which is the discipline the other four now get held to. The first version of that item also claimed the rhythm and chord grids were part of the sixteen, which was wrong: there are three grids in this cupboard with a 16 in them and only one of them is a drawing surface.',
          'Switching mode discards the grid. The Song Maker builds its state inside its own render, so going to Kandinsky and coming back starts again at 14 \u00D7 16 with the starter melody. That was already true of the tune before this build; it is now true of the size as well, and nothing is persisted anywhere, so a long composition is one mis-tap from being gone.',
          'A big grid is that many real buttons. There is no virtualisation: 34 rows of 96 steps is 3264 elements in the DOM, and the reason that is still usable is the two narrower repaints above rather than anything cleverer. Somewhere past that a phone will disagree, and nobody has found where yet.',
          'The Bench still composes sixteen steps, deliberately rather than by oversight. Its sixteen is the length of a tune a seeded generator writes, not a surface somebody draws on, and its own docblock says it does not reuse the Song Maker\u2019s grid on purpose. Growing it means deciding what an endless generated tune is, and nobody has decided.',
          'The 808 Beat Maker is a different utility in the same cupboard, and its sixteen is still in two places: `const steps = 16` in its state, and `repeat(16, minmax(22px, 1fr))` written literally into its row template \u2014 so growing only the first would give it a grid that scrolls and a label column that does not follow.',
          'The WAV export has no length warning. It allocates one float per sample across every step, so 96 steps at 60 BPM is roughly four megabytes of audio and a much longer grid is a much larger file, built in one piece and handed to the browser as a single blob.',
          'The tests are the fragile part of a scheme change, not the scheme. Twenty-six assertions read TVBR_LOG by index, so one new entry shifts every one of them, and three of them parse the counter out of a spelling that no longer exists. They are repaired in the same commit as the entry, which is the only way to know the shift was complete.',
          'A snapshot name says nothing about how finished the work inside it is. 1.4S4 could be four landed features or one and a half, and the label would look the same \u2014 so the title of each entry has to carry that, the way this one does by saying outright that nothing is in it yet.',
          'Seven of the 51 games are a folder with an index.html and assets beside it rather than a single page \u2014 bitlife, recoil, roper, spacepi, speed-king, monster-match and the invaders build \u2014 so \u201Cdownload this game\u201D cannot mean one self-contained HTML file for every game. The Save button that exists today hands over the entrypoint either way, which for those seven is a page whose assets stay on this site and stop loading the moment the file is opened somewhere else. That has to be answered per entry rather than assumed, and it has not been answered yet.'
        ]
      }
    ]
  },
  {
    version: '1.3 TVAR 1',
    date: 'November 28, 2026',
    title: 'The console log stopped being something you go to Settings for',
    tvbr: true,
    groups: [
      {
        label: '\u{1F4DF} A log button in the corner of every utility',
        items: [
          'TVBR 6 gave the log a screen to appear on and then left it at the bottom of a device-warning popup: open Settings, or any of the three AI warnings, then \u{1F4DF} Device details & full warning, then Show the log. Three taps to read what the utility on screen just did \u2014 and the log keeps the last 80 lines, so by the third tap the line worth reading can already be gone.',
          'So the button moved to where the debugging is. Every utility window has a \u{1F4DF} in its corner row now, beside the heart and the close button, and one tap opens the log over the top of the utility that produced it.',
          'It is the same buffer, not a second one. Both surfaces read the last 80 lines through a single painter, because two painters for one log is two chances for them to disagree about what the log says.',
          'The copy carries the same header naming the build, so a log pasted out of the overlay and a log pasted out of Settings say the same thing about themselves. Clearing from either clears the one buffer they share.',
          'The button takes the heart\u2019s footprint rather than inventing a size of its own. Three buttons of three different heights in one row reads as a mistake rather than as a feature.',
          'It is rendered only where the log is kept. 1.3.1 made the log a test-kitchen instrument, so the public kitchen does not grow a button for a panel that would always be empty \u2014 a control that does nothing is worse than no control.'
        ]
      },
      {
        label: '\u{1F500} The first TVAR of this cycle, and what the word means here',
        items: [
          'This build reads 1.3 TVAR 1 and not TVBR, and the difference is not cosmetic. TVBR named a build made *before* its release, testing toward it. This is a build made *after* 1.3.1 shipped, which is what TVAR has always meant \u2014 six earlier builds read it.',
          'Only the label moved. The counter, the cycle and the log are still called TVBR in the source, because renaming them would rewrite every entry documenting a build a person can still open, and those entries keep their own numbers and their own spellings. One template literal is the single place that says TVAR.',
          'The cycle still reads 1.3, so the label is 1.3 TVAR 1 and not 1.3.1 TVAR 1. The cycle names a release *line*, which is why 1.2.12\u2019s test builds read 1.2 TVAR 3; deriving it from APP_VERSION instead would announce a build that has never existed, the same mistake the constant was made a literal to avoid.'
        ]
      },
      {
        label: '\u{26A0}\u{FE0F} Known rough edges',
        items: [
          'There are now two surfaces for one buffer: the inline panel under the device report, and this overlay. That is deliberate \u2014 the inline one sits beside the device facts it complements and a dozen tests pin it there \u2014 but it is two places to look, and only one of them is a single tap away.',
          'The overlay has no filter and no search. Eighty lines is small enough to scroll on a tablet and large enough to be tedious on a phone, and the honest answer to \u201cwhich line was the calculator\u201d is still a pasted copy and a find.',
          'Games & Fun has no button, because it has no lines: those are animation loops on requestAnimationFrame and the log was never wired into them, which is the exclusion 1.3 wrote down rather than an oversight here.',
          'Nothing here has run in a real browser. The button, the overlay and the shared painter are proven by tests that read the source, which is how every other panel in this kitchen has been proven and is still not the same thing as a thumb pressing it.',
          'This is a test build, and it is where the log lives now. A visitor on the public site has no log to open and no button to open it with, by design, as of 1.3.1.'
        ]
      }
    ]
  },
  {
    version: '1.3 TVBR 6',
    date: 'November 28, 2026',
    title: 'The console log gets a screen to appear on, because the device that needs it has no console',
    tvbr: true,
    groups: [
      {
        label: '\u{1F4DF} An on-screen log in Settings, next to the device report',
        items: [
          'TVBR 5 put a console line in every utility, and within the hour that turned out to be half a feature: the tablet this kitchen most needs diagnosing on has no DevTools at all. Android and HarmonyOS Chrome ship no console UI, so every one of those lines was being written somewhere nobody could read it.',
          'So the same lines are now kept in a bounded buffer of the last 80 and rendered in Settings under the device report, with a Copy all button that puts them on the clipboard the way the device report already gets copied. One entry is one line, timestamped, greppable, values as key=value pairs rather than a pretty-printed object that wraps on a narrow screen.',
          'The copy carries a header naming the build it came from. A pasted log that does not say which version produced it is half as useful, and the reader is by definition not at the machine that made it.',
          'Recording continues when console output is silenced, because wanting a quiet console is reasonable and should not blind the panel.',
          'The panel renders text and never markup. These lines carry error messages and adapter names arriving from outside the page, and a log drawn with innerHTML would be a way in.'
        ]
      },
      {
        label: '\u{1F9EA} The telemetry is tested now, which it was not',
        items: [
          'TVBR 5 shipped its telemetry with no tests of its own. It was covered by a syntax check and a successful build, and the mount hook sits in app.js, which cannot be imported in Node or jsdom because it imports a stylesheet \u2014 so that hook had never executed anywhere when it went live.',
          'It has a test file now: the buffer and its bound, the formatter, what becomes of a value nobody measured, the turn ledger accumulating against the context window, the mount hook reporting a real return value and a real error name, and the panel wiring including that it subscribes once at module scope rather than once per Settings open.',
          'One bug was found while writing them. The copy button referenced a version-label function that had never been imported into app.js, so it would have thrown the first time anybody tapped it. It is imported now, and the import is asserted rather than assumed.'
        ]
      },
      {
        label: '\u{1F6A7} Still open',
        items: [
          'The Waffle AI freeze after three or four replies is still unfixed and still unconfirmed. What changed is that it can now be read on the device it happens on, instead of only on a machine with a console attached.',
          'The panel is in both kitchens, which puts a debugging surface on a public site. That is a deliberate trade \u2014 useful to whoever is reporting a bug, harmless to everyone else \u2014 and gating it to the test build is a small change if the trade turns out to be wrong.',
          'None of this was exercised in a browser, because there is no browser in the sandbox it was written in. The panel is proven by tests that read the source and by the module running in Node, and not yet by a person tapping it.'
        ]
      }
    ]
  },
  {
    version: '1.3 TVBR 5',
    date: 'November 27, 2026',
    title: 'A console line in every utility that says what really happened, and a door that stopped announcing itself',
    tvbr: true,
    groups: [
      {
        label: '\u{1F4DF} Every utility now reports what it actually did',
        items: [
          'Open anything in the kitchen and the console says so: which tool, which cupboard, how many milliseconds the mount really took, whether it handed back a cleanup function, and if it threw, the real error rather than a paraphrase. One hook in the dispatcher covers all 105 of them, because every utility is opened through the same function and dispatched by cupboard and nothing else.',
          'Games & Fun is left out on purpose. Those are animations on a requestAnimationFrame loop, where a console line would arrive per frame and cost more than the thing being measured.',
          'The rule for every number in these lines is that it has to be true. Durations come from performance.now() around the call that ran, token counts come from the fitter that fitted the prompt, network facts come off the Response object the browser handed back, and storage facts come from navigator.storage.estimate(). Where a value is not available it prints unknown. A content-length is absent on chunked and compressed responses, so a byte count is only reported when something really measured it \u2014 a fabricated figure in a debugging tool is worse than none, because it gets believed.',
          'A mount that returns no cleanup function is now visible, and that matters more than it looks: it is how a tool opened and closed forty times ends up holding forty sets of listeners.'
        ]
      },
      {
        label: '\u{1F9CA} A turn-by-turn ledger for Waffle AI, built for one specific bug',
        items: [
          'Waffle AI freezes after exactly three or four replies on a machine with plenty of GPU. A freeze at a fixed, small turn count is what a resource that accumulates and is never released looks like, and the obvious candidate is the KV cache inside a context window that the prompt and the reply have to share: on the GPU path that window is 2048 tokens, and every turn re-sends the whole trimmed history.',
          'So each turn now logs what was asked of the window and what came back \u2014 n_ctx, prompt tokens, reply tokens allowed, whether the slot was reused or freshly loaded, milliseconds to the first token, chunks off the stream, tokens per second, and a running cumulative total with the headroom against the window printed rather than left to be subtracted by hand.',
          'The requesting line is written *before* the call, not after. A turn that hangs never reaches a completion line, and the hanging turn is the only one worth reading, so the trail has to exist before the thing that might not return. If the headroom goes negative and no second line follows, the context filled up and was never released.',
          'What is not claimed here: this is a diagnostic, not a fix. The suspicion could not be confirmed by reading the library, because the cache lives in llama.cpp\u2019s C++ inside the wasm module and the JavaScript layer above it is bundled glue with no cache-clearing method exposed. Nothing about the freeze has been reproduced or fixed in this build, and no model has ever been run in the sandbox it was written in.'
        ]
      },
      {
        label: '\u{1F6AA} The door keeps its name to itself',
        items: [
          'The disguised file is renamed to look like GitHub Pages deployment plumbing, which is a better disguise than a filename that shouted about being a secret. The spelling is the real one, deliberately: a near-miss spelling would read as a typo and draw the eye, which is the opposite of the point.',
          'Its name is gone from the changelog, where a published entry had been spelling it out to anyone who scrolled far enough.',
          'It is gone from the build log too, and that was the larger leak. The line announcing which file the kitchen shipped as ran on every deploy, into the public Actions log of a public repository, which is the one place a disguise cannot survive.',
          'The header inside the file was rewritten to match. It used to open by naming the old file and calling itself a payload; it now reads as a note about Jekyll not processing a prebuilt artifact, which is what the filename claims to be.',
          'The passphrase is unchanged and is still printed nowhere. What this buys is the same as before and no more: a static site has nowhere to keep a secret, so this is obfuscation, not encryption.'
        ]
      },
      {
        label: '\u{1F50D} Also in this build',
        items: [
          'The device report now records the whole WebGPU feature list and the limits that say whether an adapter is real hardware, which is what separates a translated adapter from a genuine one that had a single feature withheld. Those two situations have opposite conclusions and used to print the same sentence.',
          'Wording that claimed more than was measured now claims less. Nothing said the GPU lacked FP16 any more, because what was measured is what the browser exposed through WebGPU.'
        ]
      }
    ]
  },
  {
    version: '1.3 TVBR 4',
    date: 'November 25, 2026',
    title: 'Four models above the 1.7B, a reply that costs less to watch, and Math & Numbers grows to fifteen',
    tvbr: true,
    groups: [
      {
        label: '\u{1F916} The model menu grows in this kitchen only: two 2B models and two 3B ones',
        items: [
          'The public menu has always stopped at SmolLM2 1.7B, about 1 GB. This build goes past it: MiniCPM 2B (~1.5 GB), Llama 3.2 3B (~1.8 GB), Qwen 2.5 3B (~1.85 GB) and Gemma 2 2B (~2.4 GB), cheapest download first like the rest of the ladder.',
          'They are here and not there on purpose, and the reason is the honest one: four repository paths that nobody could check from where they were written. This sandbox has no route to huggingface.co, so a wrong path is a guess that costs a failed attempt on a device — which is what the second kitchen exists to absorb before everybody is asked to download it.',
          'None of the four sizes is a measurement. Each is arithmetic scaled from a sibling in the same table whose size *was* measured on a device: Qwen 2.5 3B from the 881.6 MB the 1.5B came back at, Llama 3.2 3B from the 1B this table has carried since 1.2, MiniCPM 2B from SmolLM2 1.7B at the same quant. Each entry says which sibling and by how much.',
          'Every one is then rounded up, because ggufMB is a ceiling and not a description. A ceiling ten percent low fails a load that would have worked and tells the visitor to raise a number they cannot see; a ceiling ten percent high only makes the fit check conservative, which for a 1.5\u20132.4 GB model is the right answer anyway. The repository tree still prices the real file before anything downloads, and the source report shows the measured size on the device.',
          'Gemma 2 2B is the heaviest file on any menu here despite being the smaller of the two 2B models, and that is worth saying out loud rather than discovering mid-download: it is 2.61B parameters, and 0.59B of them are a 256,000-word vocabulary embedding that GGUF quantisation conventionally leaves at 16-bit.',
          'Opening the seam between the menus again has a cost, so it is written down instead of left to be found: both builds share one localStorage, so a model chosen here and not offered publicly falls back to the default when the same browser opens the public page. That loses a preference, not a working app \u2014 and it is pinned by a test rather than assumed.',
          'SmolLM2 1.7B stopped being the biggest thing on every menu, so its badge now says which menu it tops. A title that is true in one build and false in the other is the same mistake as a progress bar that reports a number it cannot back up.',
          'None of the four is anywhere near the 400 MB per-model ceiling a deploy self-hosts under, so no deploy will ship them inside the site. They download once, into the visitor\u2019s own storage, and the pre-cache budget is unaffected.',
          'What is not being claimed: none of them has been run here. This sandbox has no WebGPU, so no reply in this build has ever been generated by any model, new or old. What has been checked is the table, the menu order, the quantisation ranges, the numbering, and that every entry can be diagnosed without producing junk.'
        ]
      },
      {
        label: '\u{1F4AC} A reply arrived a token at a time, and every token rebuilt the whole conversation',
        items: [
          'The chat feed was rebuilt from scratch for every single token: each message\u2019s markdown parsed again, and feed.innerHTML replaced, which also destroys and recreates every image element in the thread. The cost of showing one more character therefore grew with the length of the conversation \u2014 the wrong way round for the thing that happens most often in a chat.',
          'A token now paints the bubble it is arriving in, and at most once per frame. The whole feed is rebuilt when the reply is finished, which is when the Copy and Save buttons appear on it.',
          'This one does not depend on how fast the model is. Coalescing paints into frames only helps above about sixty tokens a second, and a small model on a tablet CPU is nowhere near that; repainting one bubble instead of twenty helps at any speed at all.',
          'It is main-thread work, which is the part a phone cares about. This is the same class of problem as the image runs that got killed: not the model being slow, but the page spending its budget on something the screen cannot show.',
          'The bit that could have broken quietly is the numbering. A code box is numbered by its position in a list shared by the whole thread, so a paint of one bubble on its own can leave every older bubble\u2019s Copy button pointing at somebody else\u2019s code. The cheap paint puts the list back to where that bubble starts before it reformats, and refuses to run at all unless the feed on screen still matches the thread in memory.',
          'Every condition it cannot vouch for sends it back to a full rebuild, which is slower and always correct: a user bubble, an image run, a bubble it cannot find, a thread that is not the one on screen.',
          'Image generation is deliberately untouched. Its progress still paints directly on its own one-second clock rather than being coalesced into frames \u2014 that clock is the signal a paused or killed run is judged by, and it was written after a run spent several minutes announcing 4%.',
          'What this does not do: it does not make the model faster. Tokens still arrive at whatever speed the device can produce them. It makes watching them arrive cheap.'
        ]
      },
      {
        label: '\u{1F522} What shipped publicly as 1.2.10 did not close 1.3, and what 1.2.11 carries',
        items: [
          'Math & Numbers goes from ten tools to fifteen: Equation Solver, Statistics Lab, Matrix Calculator, Geometry Calculator, and Factors/GCD & LCM. All five show their working the way the cupboard already does \u2014 an answer arrives with the substitution it came from, not just the answer.',
          'They recompute as you type rather than only when you press the button. Both are there: the button stays, because pressing a thing is a different kind of confirmation than watching a number change.',
          'Lorem Ipsum is gone and a File Splitter took its place. The naming is the whole point of it: parts come out as notes.part01.txt, extension last, so each one opens as the type it came from and nobody has to rename twenty files before they can use any of them.',
          'What it deliberately does not produce is notes.txt.part1 or notes.txt.firstpart. Those need a rename before anything can open them, and a tool that hands you twenty of those has handed you twenty chores. The other naming is available behind a switch that says out loud what it will cost you.',
          'Joining sorts by part number rather than by the order a file manager handed the pieces over, and refuses a missing part, a duplicate, an untagged name, or pieces of two different files. A joined file with a hole in it is worse than no file at all.',
          'Releasing part of an open cycle does not close it, so the counter moved to 4 and the cycle stays 1.3: five of the things this build has are public now, and 1.3 itself still has not shipped. The public notes for 1.2.11 say nothing about any of this, because a public page is not allowed to mention a test version in either spelling.'
        ]
      },
      {
        label: '\u{1F6A7} Still open in 1.3',
        items: [
          'The four new models are unrun. Their repository paths, their real file sizes and their behaviour on a device that has to hold them are all still to be found out here, which is the entire reason they are on this menu and not the other one.',
          'Granite Code 0.5B is still reserved for CodeHub\u2019s error diagnostics with no repository against it, because an invented path would fail as a 404 and read as a broken model rather than a model that has not arrived.',
          'Nothing in this build changes image generation, the wake lock, the device-lost race or the progress reporting. Those were 1.3 TVBR 3 and they are still the state of the art here.'
        ]
      }
    ]
  },
  {
    version: '1.3 TVBR 3',
    date: 'November 24, 2026',
    title: 'The progress bar was lying, the cupboard stars were invisible, and the Music Lab grew a bench',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3A8} Image generation: 4% for several minutes, and 4% was never a measurement',
        items: [
          'The report was \u201Cimage gen stuck at 4%\u201D, and it was not stuck. At 4% the run was waiting on the chat model, which rewrites a short prompt as one vivid sentence before the image engine is asked for anything: a separate model to download and load on a cold start, announced the whole time as Polishing prompt\u2026 4%. Then it moved, and a picture arrived. The bar had been describing nothing at all.',
          'That phase could always have reported. streamWaffleChat takes an onStatus callback and the chat surface uses it; the call from /imagine did not pass one, so the only thing on screen was a number chosen before the work started. It now passes the chat engine\u2019s own status through, word for word, and says which model is loading and why.',
          'Two more ways the same bar lied, both in the mapping from engine events to a percentage. A stage that reported no fraction fell back to the bottom of its band, and the rule that stops the bar walking backwards then held that number for as long as the stage lasted \u2014 so \u201Cfetching text encoder\u2026\u201D, which arrives before the first byte does, parked the run at the floor of a 20-point band. And weights arrive in shards, each restarting its own loaded/total at zero, so shard two pulled the bar back down and the same rule froze it at shard one\u2019s high-water mark for the rest of a multi-gigabyte download.',
          'Shards are folded in now: the fraction is (shard \u2212 1 + this shard\u2019s progress) \u00F7 shards, so three shards walk the band once between them instead of three times over the same ground. A cold run reads 36, 45, 61, 78 where it used to read 45, 45, 45, 45.',
          '\u201Ccached\u201D is a finished stage rather than 0% of itself. Reading a shard out of the browser\u2019s own storage takes milliseconds, and it used to spend them at the bottom of its band on every warm run \u2014 the run that should look fastest looked stuck.',
          'A report now carries what is actually known, and says when that is not enough. indeterminate means the engine named a stage but reported no fraction for it, and the surface then stripes the bar and counts seconds instead of printing a number it cannot back up. Alongside it go the engine\u2019s own bytes \u2014 412 MB of 1,024 MB, part 2 of 3 \u2014 the denoise step, and how long the run has taken.',
          'An estimate appears only once there is something to estimate from: two samples of the same download at least 1.2 seconds apart, smoothed, and rate-limited to the file in flight so a speed measured on the 5 MB tokenizer is never used to promise a time for three gigabytes of weights. It is labelled \u201Cabout \u2026 left, estimated\u201D, because a guess with a unit on it is the same lie with extra steps.',
          'One clock on screen cannot freeze. The run stamps its own elapsed time onto the bubble once a second whether or not the engine has said anything, so a busy download and a dead one no longer look identical \u2014 which was the actual complaint. It is cleared in the same finally that clears the abort controller, so a stopped run does not leave a counter running behind a finished message.',
          'The header badge printed a percentage even when the run had nothing to measure, so the frozen number appeared twice on screen. It reads elapsed time during an indeterminate phase and a percentage only when one was measured.',
          'One stage had no band at all: encode-reference, where a picture supplied as a reference goes through the VAE encoder. It fell into the generic \u201CWorking\u2026\u201D row. The band table now covers every stage the engine can emit, and an event it still does not recognise is printed as the engine worded it, held at the current percent, and marked indeterminate rather than dropped.',
          'What is still true and not fixed by any of this: a first run is a multi-gigabyte download, a phone radio changes its mind about its own speed, and the estimate will be wrong sometimes. What is no longer true is a number that holds still and implies nothing is happening.'
        ]
      },
      {
        label: '\u{1F50B} Battery optimisation: a run that gets interrupted now ends, explains itself, and can be finished',
        items: [
          'The report was that battery optimisation kept killing image generation, and that turning it off for Chrome did not stop Chrome printing \u201CAw, Snap!\u201D. Both halves are true and they are not the same failure. A frozen tab is an OEM power manager suspending a background tab\u2019s timers, and a killed one is the renderer or the GPU process being discarded \u2014 which is what lands on screen as Aw, Snap. Exempting the app does not reliably stop the first, because the decision is about the tab and a tab with the screen off is a background tab however the app is classified.',
          'A page cannot prevent either. What it can do is stop being silent about them and stop being broken afterwards, which is what changed here. Neither is prevented; both are now survivable.',
          'The screen lock a power manager actually respects. navigator.wakeLock.request(\u2019screen\u2019) is asked for before the first byte rather than after the first stall \u2014 by the time a run has stalled there may be nothing left running to ask \u2014 held for the length of the run, and released when it ends, because a finished generation has no business keeping a screen on. The system drops the sentinel whenever the page is hidden, so it is asked for again on the way back and after every release event.',
          'Where there is no lock to give, the page says so instead of implying a protection it does not have. The first progress report carries one of three sentences: the screen is being held on; the lock was refused, so keep this tab on screen, because a hidden tab is the one thing that will pause this run; or this browser offers no screen lock at all, and nothing in here can stop the system pausing a hidden run. Settings and the AI panel\u2019s device facts both state which of those applies, because it is part of choosing a build.',
          'A lost GPU used to be invisible. The engine reports device.lost as a warning event and carries on, so a run whose device had been taken away could simply never finish \u2014 the bar held its last number, the seconds counted up, and nothing was coming. Worse, the engine object survived, so every later attempt in the same tab was handed the same dead device and failed the same quiet way until the page was reloaded. A loss now ends that run and releases that engine, so the next attempt asks for a device that works.',
          'The generation is raced against the loss rather than awaited alone, and the failure is put into words that name the cause, the size it happened at, and the lever that changes the odds: the weights already in this browser are kept, so trying again does not re-download them, and if it keeps happening on this build the phone build keeps far less memory resident. A warning event no longer pulls the bar backwards either \u2014 it holds the percent and says \u201CThe GPU went away\u201D instead of the label \u201CWarning\u201D, which told nobody anything.',
          'A paused tab is reported as paused. The one-second ticker measures its own gap, and a timer that took three minutes to fire was not busy: the overrun is accumulated and printed in the facts line as \u201Cthe system paused this tab for 4 min 12 s\u201D. That is the one measurement of an interruption that cannot be faked from inside a frozen tab, because the tab was not running to fake it.',
          'And a killed tab can offer to finish. What was in flight is written to storage before the first byte and cleared in the finally, so a run the system killed leaves a trace; the tab that comes back offers it once, with a \u25B6 Run it again button in the same place in the thread, and says the part that matters \u2014 the weights it had already downloaded are still in this browser, so trying again does not start from nothing. A twelve-hour expiry keeps a run cut off yesterday from being news today, and a notice that cannot be dismissed is clutter, so there is a Dismiss.',
          'What none of this does, stated because the alternative is a settings screen that over-promises: it cannot stop a renderer being killed, it cannot keep a tab alive that the system has decided to discard, and on a browser with no Screen Wake Lock there is no protection to offer at all. What it can do is make the interruption cheap \u2014 the download survives, the retry works, and the reason is on screen.'
        ]
      },
      {
        label: '\u2B50 Star utilities: a plinth instead of a slot, and a badge that follows the tool',
        items: [
          'catalog.js has named one utility per cupboard as its star since 1.2 \u2014 Calculator, CodeHub, File Converter, Art Studio, Physics Hub, Waffle Translate, Waffle Music Lab, Waffle Studio \u2014 and nothing on screen ever read the flag. A cupboard\u2019s flagship looked exactly like the fourteenth utility beside it, and the sentence that says what it is had nowhere to go: a shelf card is a tile and a name.',
          'A cupboard now opens on a plinth. The star sits above the shelves on a 108 px tile against a shelf object\u2019s 82 \u2014 close to twice the area \u2014 with its description under the name, a badge that names the cupboard it stars in \u2014 \u2B50 Star of Coding & Developing \u2014 an Open it \u2192 pill, and the same heart sticker it always had, so saving it did not move. The whole card is the button, and it is labelled for a screen reader as what it is and where it comes from.',
          'The star comes off the row rather than being emphasised inside it, which is the part that makes it a layout and not a highlight: a cupboard reads as one flagship and the tools beside it, and the shelf underneath is one slot shorter rather than one slot louder.',
          'The same tool as a guest keeps the shelf and wears a corner \u2B50 instead \u2014 on Saved Toys, in Recently Played, and in search results, where three hits could each have claimed a plinth and none of them is the star of the shelf they are standing on. The cupboard is named in the accessible label, and the tile gets an underline and a warm glow so a 27 px badge is not the only thing carrying it.',
          'Games & Fun declares its star as the cupboard itself and carries no tool list, so the arcade gets no plinth: it has its own cabinet view, and 51 games are not one flagship.',
          'Both layouts collapse on a phone \u2014 the plinth tile to 74 px, the strip of steps to eight across \u2014 and neither animates for anybody who has asked the system not to.'
        ]
      },
      {
        label: '\u{1F3B5} Waffle Music Lab: a sixth mode, and it says experimental on the panel',
        items: [
          '\u{1F9EA} Experimental joins Song Maker, Kandinsky, Rhythm, Chords and Harmonics. The badge is on the panel itself and not only in these notes, because a bench is allowed to change and a visitor is entitled to know that before they trust it.',
          'A seeded composer. The Song Maker\u2019s Randomize is uniform noise \u2014 every cell an independent 11% \u2014 which is why nobody plays it twice. This walks the scale instead: mostly steps with a leap now and then, momentum so a phrase runs in one direction for a couple of notes before turning, rests that get likelier as the phrase fills so Density actually means something, a slow arch up through the first half and back down through the second, and a landing on the nearest tonic, because degree zero reads as a full stop and a two-octave leap to find it sounds like the phrase was cut off.',
          'Momentum was not in the first version and the difference is the whole feature. Picking a direction afresh per note made the walk oscillate between two adjacent degrees, which is less a tune than two notes arguing. Twenty-five seeds now produce twenty-five distinct melodies with rests in them.',
          'The seed is the point: mulberry32, and a bench code carries the settings and the seed rather than the melody, so WL1.Minor.sine.132.7.24.10.4242.0 hands somebody else the same tune instead of a similar one. Copy, paste, load. A code that does not parse says so and prints one that does.',
          'Swing and Humanise change how a tune is played rather than what it says. Swing pushes every other step late by a percentage of one step \u2014 the thing a metronome-locked grid cannot do, and the reason the same notes stop sounding like a typewriter somewhere around 25%. Humanise jitters timing and loudness and is deliberately not seeded: it is the difference between two performances of the same tune, so it must not repeat.',
          'Auto bass puts the tonic two octaves down on the two steps a sixteen-bar phrase turns on, and a spectrum draws what the lab is actually playing. Every voice now goes through one gain into one analyser into the speakers instead of straight to destination, which is what makes that possible \u2014 a visualiser wired to the microphone would have drawn the room, and one wired to an oscillator it invented itself would have drawn a guess.',
          'The sixteen steps are tappable: a rest becomes a note at the last pitch used, a note becomes a rest, and the readout keeps saying what the bench is holding \u2014 8 notes in Minor, seed 4242 \u00B7 swing 24% \u00B7 humanise 10% \u00B7 auto bass on.',
          'A bug found while testing it, written down because it is the kind that survives a review and a green test run: the first version of the generator re-derived its state from the seed inside the returned function, so every call produced the same number, and any seed whose one number fell under the rest threshold composed sixteen rests and played silence. State lives in the closure and is mutated per call now, and a composer that places nothing falls back to a four-note phrase rather than handing over an empty strip.'
        ]
      },
      {
        label: '\u{1F6A2} What made it into 1.2.10, and what did not',
        items: [
          'Shipped: the star utilities \u2014 the overhauled layouts and the clear badges \u2014 are public as 1.2.10. They are layout and copy over a flag the catalogue has carried since 1.2, they touch no model, no storage and no network, and they behave the same on a phone and a desktop, which is why they were the part worth releasing on their own.',
          'Not shipped: the image progress work, the interruption work and the Music Lab bench. The bench calls itself experimental on its own panel, and the other two are repairs to a run rather than something a public release note would advertise as a feature. All three stay in this build and in the 1.3 cycle.',
          'Releasing part of an open cycle does not close it, so the counter did not reset: 1.3 has still not shipped, and this build is still a test version before it. What changed is that the public kitchen moved from 1.2.8 to 1.2.10 underneath an unchanged TVBR label.'
        ]
      },
      {
        label: '\u{1F9EA} What is checked',
        items: [
          'tests/image-progress-honest.test.js drives a whole cold run through the mapping without an engine, a GPU or a download: shards fold into the band instead of restarting it, a cached stage lands at the top of its band, a stage with no fraction is flagged rather than printed as a number, an unknown stage is held and labelled, the bar never walks backwards, and the estimate appears only after a measured rate.',
          'Two of those are written down because they were found rather than designed. elapsedMs counted from now forever when the run started at a zero epoch, because a truthiness check treats 0 as missing; and the seeded composer played silence for some seeds. Both have a test that fails if they come back.',
          'tests/star-utilities.test.js holds the rendering the catalogue test could not: a cupboard gets exactly one plinth and its star is not also on a shelf underneath, the badge names the cupboard, a guest appearance carries the corner badge and the cupboard in its accessible label, and Saved Toys and search results get no plinth at all.',
          'tests/music-lab-bench.test.js mounts the bench in jsdom with no AudioContext anywhere \u2014 the state it has to survive, since a page without one gets null from the bus and must not throw: sixteen tappable steps, a code that round-trips to the same tune, a code that does not parse refused in words, Density changing the note count, and a sweep of seeds in which none produces an empty pattern.',
          'tests/image-battery-survive.test.js drives the interruption itself with a fake wake lock and no GPU: the screen is asked for once and given back, asked for again after the system drops it, refused without throwing the run away, and reported as unavailable where the API does not exist; a device loss ends the run, releases the engine, and is worded as one; the bar holds its percent through a warning; and the whole surface is checked for the claims it must not make \u2014 no \u201Cfixed\u201D, no \u201Cnever paused\u201D, no \u201Cprevents the system from\u201D, because pinning an over-claim as a test is how an over-claim survives a review.',
          'Re-anchored rather than added: the progress pins in tests/ai-image-engine.test.js now describe the shard-aware mapping and the honest badge instead of the frozen one, and tests/backup-build.test.js points at this entry for the new build\u2019s title.'
        ]
      }
    ]
  },
  {
    version: '1.3 TVBR 2',
    date: 'November 24, 2026',
    title: 'Image generation was never going to work, and the warnings took up the whole room',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3A8} Image generation: broken on every device, because it was broken on none of them in particular',
        items: [
          'It was reported from a 9950X3D2 and then from every other device tried, which is the shape a bug has when the hardware is not the variable. Asking the deployed site for the model files it wanted returned HTTP 404, and nothing in the repository ever produced them: the model fetcher downloads GGUF only, the build copies games, runtimes, GGUF weights and the ORT runtimes, CI pre-caches GGUF only, and git holds zero files under that path. The dev server mounted the route at a cache folder nothing fills, and the three tests that would have caught it were wrapped in a check for whether the folder exists, so they never ran.',
          'So every /imagine ended the same way, on every browser: Image generation hit a bump: Model file HTTP 404: studio-ai-hq3/t2i09/te09/gq.onnx — after tokenising the prompt, and for a short one after running a whole chat model to polish it first. Two people would have read that as a device problem, which is why it is written down here instead.',
          'Both models are gone rather than repaired. SDXS-512 and SD-Turbo were 2023 checkpoints at 512\u00D7512, and the chunks they wanted came to about 675 MB and 2.5 GB — over the build\u2019s 400 MB self-host budget between them, so even a working download path would have had to send somebody to Hugging Face anyway.',
          'What replaced them is FLUX.2 Klein 4B, through flux-klein.js 0.7.0 (MIT): a 4B rectified-flow transformer, Apache-2.0, and the model Bonsai Image 4B is itself a requantisation of. Bonsai was the starting point for the search and is not what ships, for a concrete reason — it runs on MLX for Apple silicon and Gemlite kernels for CUDA, and there is no browser runtime for either. The model underneath it has one.',
          'The kitchen\u2019s own dependencies already covered it. flux-klein.js asks for @huggingface/transformers ^4.2.0 and onnxruntime-web ^1.27.0 as peers, and this build ships 4.3.2 and 1.31.1, so the engine added code and no new runtime. Its transformer is hand-written WGSL on WebGPU; the tokenizer, the distilled 0.6B text encoder and the VAE decoder are the parts that run through ONNX Runtime.',
          'The weights are not in the deploy, on purpose. They stream from the model\u2019s Hugging Face repo into the browser\u2019s own origin-private storage on the first run and stay there, so a build ships about 5.1 MB of tokenizer and no gigabytes. The trade is stated where it is met: the first /imagine downloads roughly 3.3 GB on a phone or 5 GB on a desktop, and the progress line says so before it starts rather than after.',
          'Two builds sit behind one menu, because one size does not fit a phone. The desktop build keeps an int8 transformer resident on the GPU, about 4 GB, and is the fast path; the phone build streams int4 shards from storage through a three-slot ring and keeps roughly 0.6 GB resident, which is what survives an iPhone\u2019s 2 GB tab cap. Recommended lets the engine pick by device, and the other two pills force either. Decoding uses the 2.9M-parameter tiny decoder — about 11 MB instead of 107 MB per output shape and a twentieth of the work, for slightly softer textures — and two steps, the setting its author calls fast and good.',
          'Failures now say what they are. No WebGPU, no adapter granted, a GPU that ran out of room mid-run, a browser that will not keep the weights, a download that dropped: each has its own sentence, and an unrecognised error passes its own message through rather than being dressed up as one of them. A run that cannot finish is refused before it starts — a quota far below what the weights need gets an answer in words instead of a gigabyte download that the browser then throws away.',
          'Settings grew a \u{1F9F9} Clear cached image weights button that says how much is cached and gives it back, because several gigabytes of somebody\u2019s storage is not a thing to leave with no way out. And the old \u201CWASM CPU Fallback\u201D badge is gone: a WGSL transformer has no CPU path, so a browser without WebGPU now reads needs WebGPU \u00B7 not available here instead of being promised a slower one.',
          'One more thing had to go, and it would have survived a perfect engine: the stored choice of image model was clamped on the way in and on the way out, so anything that was not sd-turbo was written down and read back as sdxs-512. A new menu nobody can select from is still a broken feature, so both accessors now keep the id they are given and the menu resolves it — including a retired one, which is captioned as retired on any picture a saved chat still holds rather than being relabelled with the model that ships now.'
        ]
      },
      {
        label: '\u26A0\uFE0F The warnings: one sentence on screen, and the rest one tap away',
        items: [
          'The device disclaimer is 887 characters and 155 words, and it was printed in full in four places: the Waffle AI header, the welcome bubble, Settings, and the English cupboard popup. Opening the AI panel alone put about 1,774 characters of it on screen before anybody had asked a question, and most of it described hardware the reader does not have.',
          'What stays visible now is 28 words: Waffle AI runs entirely on this device, so speed and quality depend on your hardware. Nothing you type is uploaded, and some devices cannot run it at all. That is the whole of it, in the header, in Settings and in the English popup alike.',
          'Nothing was cut to get there. The 887 characters moved behind the device pill, word for word, into a popup that also carries the profile this device was recognised as and the hardware facts the runtime choices are made from — cores, RAM, the WASM budget, OPFS, storage used against quota, whether llama.cpp can use the GPU, and whether threading is available. The pill was already pressable; it now opens that instead of only re-asking which device this is, and the question is still one tap further in.',
          'The welcome bubble is a greeting again. It used to open with a nine-model menu, a list of attachable file types and the full disclaimer — several screens to scroll past, and model names that went stale with every release. The menu is in Settings and always was.',
          'The English popup kept the one sentence that is actually about English tools — Waffle Translate uses Google Translate, the others use on-device AI with automatic fallbacks — and its separate 260-character iPhone paragraph joined the long text in the popup rather than staying inline.'
        ]
      },
      {
        label: '\u{1F9F0} What had to change underneath, and what deliberately did not',
        items: [
          'waffle-image-gen.js was rewritten rather than patched: 501 lines of chunk tables, a CLIP tokenizer, alphas-cumprod and hand-assembled ONNX feeds became 596 lines that drive an engine somebody else maintains. Same contract in and out, so the chat surface that calls it did not have to change shape.',
          'The tokenizer is the one asset a bundler cannot hand over. The engine finds it with new URL(\u2018../tokenizer/\u2019, import.meta.url) marked @vite-ignore, and Rollup emits no directory for that, so the build now copies the package\u2019s three files to dist/flux-klein-tokenizer/ and the dev server mounts the same path; the module probes for them and passes the directory over. The probe checks the content type as well as the status, because a static host that answers a missing path with its index.html would make an HTML page look like a 5 MB vocabulary.',
          'ONNX Runtime\u2019s .wasm files are self-hosted where the build already puts them, at dist/ort/, found by the same probe and falling back to the library\u2019s CDN copy when they are not there. Mixing one build\u2019s ORT JavaScript with another\u2019s wasm is the failure that downloads a model fine and then dies creating the session, so this is looked up rather than assumed.',
          'The service worker\u2019s list of paths that carry real model files lost api/waffle-ai/sd-models/, which no build ever produced. It kept the GGUF one. The image weights never needed a place on that list: they come from a different origin, and the worker steps aside for those before it looks at any of it — which is also why several gigabytes of them are not copied into the cache a second time.',
          'No cross-origin isolation headers came back. ONNX Runtime can thread its wasm only under COOP/COEP, and removing those is what made workers start again on GitHub Pages; the engine tolerates their absence and runs single-threaded, a few seconds slower per prompt. The thread count still reads the same flag and lands on one, exactly as the chat pipeline does.',
          'The prompt-polishing step was reworded, because it was writing for a different model. Klein\u2019s text encoder is a distilled Qwen3 run through a chat template, so it is handed one vivid descriptive sentence instead of a comma-separated pile of Stable Diffusion tags.',
          'Two build failures turned up on the way, both worth recording. The engine runs its ONNX jobs in a module worker that imports its own cache module, which Rollup cannot emit as iife — Vite\u2019s default for workers — so the build stopped dead until worker.format became es. Every browser that can run the image model at all supports module workers, and the runtimes the rest of the kitchen uses are copied as plain files rather than bundled, so nothing else changed shape.',
          'The second was older than this build. The step that removes duplicate copies of ONNX Runtime\u2019s wasm kept only the first stable directory it found, so a hashed asset byte-identical to dist/ort/x.wasm survived for differing from dist/ort-chat/x.wasm — 14.8 MB of dead weight on every deploy. It now matches any of them by size. dist/assets is 1.8 MB and holds no wasm at all.',
          'What the change costs, measured on the build rather than estimated: the main bundle went from 726 kB (252 kB gzipped) to 745 kB (258 kB gzipped) — about 6 kB gzipped for the new wiring, the two popups and this entry itself, which ships in the bundle it describes. Rounded to whole kilobytes on purpose: quoting two decimals here would be a number this very sentence keeps changing. The engine is a separate 77.63 kB chunk (28.35 kB gzipped) that loads only when somebody asks for a picture, with an 8.53 kB worker beside it, and 5.2 MB of tokenizer served as plain files that the service worker does not precache.',
          'Reading how much of that tokenizer-and-weights storage is in use does not load the engine, which is the reason the Settings readout walks the browser\u2019s own storage directory instead of asking the library: importing the pipeline to print one number off a button would have cost 28 kB gzipped the first time anybody opened Settings.',
          'The stylesheet gained two blocks and a cap: a small button under a short warning, and a device popup whose card is height-limited and scrolls inside itself so the button that closes it cannot end up below the fold on a phone.'
        ]
      },
      {
        label: '\u{1F9EA} What is checked, and what cannot be from here',
        items: [
          'The dead tests are gone rather than re-aimed. Three assertions about pre-cached SD chunk files were inside a check for a folder that does not exist, so they had never run; the assertion that the model menu exposes SDXS-512 and SD-Turbo was pinning the thing that was broken. Both were replaced by tests of the menu that ships, the storage maths, the size and step clamps, the progress bands and the failure sentences.',
          'The warning split is tested on both sides: that the short line is what the header, Settings and the English popup render, that it stays inside 20 to 30 words, and that the long text is still present in the popups it moved to, unchanged — so shortening the visible warning cannot quietly become deleting it.',
          'What no test in this repository can do is run the model. Generating a picture needs a WebGPU device and several gigabytes of download, and the test runner has neither; the browser tests here are Chromium-in-CI only and cannot install a GPU. So the engine is tested up to the boundary — the preflight, the clamps, the progress mapping, the error wording — and the generation itself is verified by the build succeeding and by the paths it asks for existing, which is the check that was missing last time.',
          'The suite is 375 tests: 349 pass here and 26 fail in this sandbox because they drive a real Chromium that cannot be installed in it — the same 26 that have always been CI-only, and they are green there. The two new files are 16 tests on the engine and 7 on the warning split, and five existing files were re-anchored rather than deleted: the changelog\u2019s own entry indices shifted by one when this build was added above them; the catalogue test that pinned the two dead checkpoints now checks the menu that ships; the service worker\u2019s list of served model paths lost the entry that never served anything; the lock test follows the device probes into the function they were folded into; and the overlay test follows the device pill into the popup it now opens.',
          'Known rough edges, written down rather than discovered later: the first run is a multi-gigabyte download with no way to shrink it, the desktop build wants about 5 GB of GPU memory and will fail on a small card, output is capped at 1024\u00D71024 and at 512\u00D7512 on an iPhone, and a browser that will not grant persistent storage may re-download the weights on a later visit. The weights come from a third-party Hugging Face repo, so their availability is not this kitchen\u2019s to guarantee.'
        ]
      }
    ]
  },
  {
    version: '1.3 TVBR 1',
    date: 'November 24, 2026',
    title: 'The chat grew a memory and a sidebar, and this build comes before its release rather than after it',
    tvbr: true,
    groups: [
      {
        label: '\u{1F3F7}\uFE0F TVBR, and how it differs from the TVAR entries below',
        items: [
          'TVBR means Test Version BEfore Release: a build made toward a release that has not shipped yet. This is the first one for 1.3, which is why it reads 1.3 TVBR 1 while the public kitchen still says 1.2.8 — the version it is testing toward does not exist yet, and the overhauled chat below is what 1.3 is being tried on.',
          'The six entries below read TVAR, Test Version AFTER Release, because that is what they were: builds made on top of a release that had already shipped, three on 1.2 and three on 1.1. They are 1.2 TVAR 1 to 3 and 1.1 TVAR 1 to 3, and none of them has been renamed or renumbered. The two labels say where a build sits relative to its release, not which spelling was current when it was written.',
          'So the counter opens again here rather than continuing from TVAR 3: when 1.3 ships it goes back to 0 with it, and anything built on top of 1.3 after that is 1.3 TVAR 1. Cycle and count are separate constants so a new cycle can start at 1 without touching the entries already written down.',
          'The public kitchen reports none of it. It is at 1.2.8 and stays there, and everything in the three groups below is the backup kitchen\u2019s alone: one flag, read by both the markup and the behaviour, decides which build is which, so there is no rail without a store behind it and no store writing chats nobody can open.'
        ]
      },
      {
        label: '\u{1F9C7} The layout: a chat that looks like a chat',
        items: [
          'Two panes instead of one column. A 264px rail of every conversation kept on this device sits beside the conversation, and the dialog widened from 680px to as much as 1040px to make room for it. Below 900px the rail slides over the chat as a drawer from a \u2630 Chats button in the header and starts shut, because a phone has no room for both and opening the kitchen to find a panel hiding the conversation defeats the purpose.',
          'Every entry is named after the first thing said rather than \u201CNew chat\u201D: 44 characters of it with the markdown stripped, an emoji from six rules about what was asked (\u{1F3A8} an image, \u{1F9FE} code, \u{1F9C7} the kitchen, \u{1F522} sums, \u270D\uFE0F writing, \u{1F50E} a lookup, \u{1F4AC} anything else), then how many messages it holds and how long ago. A thread is named once and left alone, so the rail cannot shuffle under the cursor while it is being read; \u270E renames one by hand and a hand-renamed title is never overwritten.',
          '\u201CNew Chat\u201D stopped destroying anything. It used to reset the conversation to the greeting and the old one was simply gone; now it starts a fresh thread and the previous one stays in the rail, which is the whole difference between a new chat and a deleted one. Deleting is its own act: \u2715 on one thread, or all of them behind a confirmation that says what Export is for.',
          'Opening the kitchen reopens the last conversation instead of a blank one, and a pill under the disclaimer names where it is being kept — Saved, Saving\u2026, Saved without its pictures, Could not save — rather than leaving a person to guess whether what they just said was written down.',
          'The rail keeps the house style rather than borrowing one: 2.5px ink borders, the wooden drop shadow, butter yellow on the thread that is open, buttons that lift on hover and stay visible where there is no hover to find them. 31 new blocks in the stylesheet, none of them touching a rule the rest of the kitchen reads.'
        ]
      },
      {
        label: '\u{1F4BE} Where the chats live, and the wall in front of them',
        items: [
          'Chats are saved as they settle: one write at the end of every repaint, debounced 350ms and skipped entirely while a reply is still streaming, so a half-written answer is never the one that gets remembered. One hook at the end of rendering rather than one at each of the four places a message is added, because those drift apart.',
          'Storage is tried in order — IndexedDB, then localStorage, then plain memory — and the pill names which one the kitchen got, because \u201Csaved\u201D means a different amount on each. A browser that refuses both still gets a conversation that lasts the visit, and says so instead of pretending otherwise.',
          'The limit, stated plainly because it cannot be engineered around: nothing a browser stores survives Clear cookies and site data. Chrome and Firefox file IndexedDB, localStorage, OPFS and the cache together under that one button, and this kitchen has no server to put a conversation anywhere else — it is a static site. What survives closing the tab, restarting the browser and coming back next month does not survive that.',
          'Export writes every kept chat into one .json file, which is the only copy that outlives a wipe, and Import reads one back. Importing cannot roll a live conversation backwards: threads are matched by id and the newer timestamp wins, so an old file meeting a chat that has moved on loses, and the tally reports how many were added, updated and left alone. A file that is not a chat export is refused with the reason it was refused.',
          'Pictures are the part that does not fit. A generated image is a data URL, so a thread is held to 6 MB and anything over it is written down without its pictures, each one flagged so the bubble can say why; if the smaller copy is refused too, the write reports the failure rather than swallowing it. The rail holds 60 threads and drops the oldest past that.',
          'What never reaches storage: streaming state, progress bars and empty bubbles are stripped on the way in, so a reopened chat cannot show a reply frozen mid-word. The storage itself is one new module, waffle-chat-store.js at 348 lines, which nothing but waffle-ai.js imports.'
        ]
      },
      {
        label: '\u{1F9EA} What is checked, and what is not',
        items: [
          'tests/ai-chat-store.test.js, 12 tests, and IndexedDB is one of the paths rather than being skipped: a store only ever tested against an in-memory Map proves nothing about the one that ships. The tests carry a small fake — open, one object store, the five requests the backend issues — that can also be told to refuse a write, which is how the quota path gets tested at all.',
          'What they hold down: a round trip through IndexedDB newest-first; titles from every emoji rule plus the markdown, multi-part and over-long cases; pictures dropped over budget with the words kept; a quota refusal answered by a second, smaller write and then reported honestly when that fails too; the 60-thread cap; the three-step fallback and its degraded flag; a localStorage kitchen that finds its chats after a simulated reload; an export/import round trip; the newer-wins rule in both directions; seven files that are not exports, each refused; and the sanitising helpers against null, a bare string and a 200-character title.',
          'What they do not: no real browser storage runs in node, so IndexedDB here is a fake wearing the same interface, and nothing asserts the layout — the rail, the drawer and the pill are checked by eye in the preview, while tests/ai-overlay-dom.test.js still pins the overlay ids the rest of the kitchen depends on. The browser tests remain CI-only, because that is where there is a Chromium to run them in.'
        ]
      }
    ]
  },
  {
    version: '1.2 TVAR 3',
    date: 'November 23, 2026',
    title: 'The error that blamed file:// for everything, and the notice that replaces it',
    tvbr: true,
    groups: [
      {
        label: '\u{1F41B} What was actually wrong',
        items: [
          'workerJob had one fallback string for every runtime that would not start, and it named a protocol: "Runtime could not load over file://; serve over HTTP." It was reached whenever the browser handed over no message of its own, which happens on a served page too — a worker file left out of a deploy, a host sending it as text/plain, a rate-limited request. The diagnosis was invented by the code that printed it.',
          'It also read two different ways for one wall. A worker can fail at the onerror event, or by throwing straight out of its constructor, which is what an opaque origin does; the catch passed the raw error through untouched, so which of the two messages a person saw depended on the browser they were holding.'
        ]
      },
      {
        label: '\u{1F527} What it does now',
        items: [
          'One helper decides from the page\u2019s own protocol. On file:, blob: or content: it names the wall and hands over the address the kitchen is served from, which is a literal because a folder has no address bar to derive one from. Anywhere else it reports the exact runtime URL that did not load and the protocol it was asked over.',
          'Where the browser does have something to say, the browser\u2019s message is passed through instead of being replaced, so a real break on the served site stays visible rather than being dressed up as somebody\u2019s disk.',
          'Both failure paths go through the helper now, so the two read the same. python is still the one language with a worker file of its own and is reported as python-worker.js rather than the shared one.',
          'The five tools whose work happens in a worker — CodeHub, the Regex Tester and the three formatters — get one notice each at the top, built by the same helper, returning null on a served page so it costs nothing where it is not needed. The two tools in that cupboard which run in the page, the JSON validator and the hash playground, get none, and a test holds that line.'
        ]
      },
      {
        label: '\u{1F9EA} What is checked, and what is not',
        items: [
          'tests/code-runtime-origin.test.js mounts all seven tools in jsdom twice, once with a served location and once with a folder one, and asserts the notice lands on exactly the five that need a worker. jsdom will not mount a document whose URL is a file: one — it throws about localStorage on an opaque origin, the same rule wearing a different hat — so the location is swapped under it instead.',
          'The counts in the notice come from the catalogue and are cross-checked against the filter field, which is stamped from the same array, so a hard-coded 41 would fail rather than quietly drift.',
          'What this does not do is make a language run from a folder. The worker is also the thing that stops a runaway program: a while(true) in one is terminated when its time is up, the same protection that ends a regex backtracking catastrophically, and run in the page instead it freezes the tab and takes the kitchen with it. The browser suite still executes 17 languages and the four formatter operations over HTTP on every deploy, untouched.'
        ]
      }
    ]
  },
  {
    version: '1.2 TVAR 2',
    date: 'November 23, 2026',
    title: 'SCRAPPED: the offline download, and the wall four builds of it kept finding',
    tvbr: true,
    groups: [
      {
        label: '\u{1F5D1}\u{FE0F} What is gone',
        items: [
          'The whole offline package: the archive, the packer that made it, the second build of the kitchen it opened into, the pages and launcher scripts that came with it, the button in this kitchen that handed it over, and the workflow steps that built, verified and published it on every deploy. The release it lived under is deleted as well, so there is no 228 MB file to download and nothing left that looks like one.',
          'The public kitchen is untouched by any of it. The folder build never loaded on the served site, the button only ever appeared here, and the four builds that produced the archive never changed what a visitor sees.',
          'What stays is the offline route the site already had, and it needs no download at all: after one visit the kitchen keeps a copy of itself in the browsers that allow one, along with the model weights it can serve, so it survives losing the connection.'
        ]
      },
      {
        label: '\u{1F9F1} The wall, stated once',
        items: [
          'A page opened off the disk gets an origin the browser will not trust, and from one it refuses three things: an ES module, a worker, and a fetch of the file sitting next to it. That is not a bug in this site and there is no setting to flip. It is the same rule everywhere, which is why four builds of packaging all arrived at the same place.',
          'One of the three was beatable. The folder build compiled the whole kitchen into a single classic script, which a page on the disk will run, and the kitchen did open: 115 utilities on the shelves, 95 of them working, and 26 of the 51 games playable on tap, all of it measured from the source rather than remembered.',
          'The other two are not. Waffle AI needs a worker, or a module, or a fetch of 93 MB of weights, and every engine there is to choose from \u2014 Wllama, ONNX Runtime, node-llama-cpp \u2014 needs at least one of the three. CodeHub needs a worker for every language it offers, and every one of them fails the same way, which is why the whole cupboard goes with a single line about a runtime that could not load over file:.'
        ]
      },
      {
        label: '\u{1F4DC} The four builds this one replaces',
        items: [
          'The first was the whole kitchen as one HTML file, which proved the bundling worked and that a file that size is not something anybody opens twice. The second replaced it with the entire site as an archive, because one file cannot hold 400 MB of games, runtimes and weights, and because shipping it inside the site would have taken Pages to 661 MB and burned the monthly bandwidth in about 440 downloads.',
          'The third was the correction: the archive\u2019s own front page explained itself instead of being the kitchen, and assumed a reader had Python or a terminal ready. It became a second build of the kitchen as a classic script, with the AI engines aliased out \u2014 which is what kept 190 MB of base64 WASM out of it \u2014 and the game catalog bundled in, so a double-click landed in the kitchen instead of in a wall of instructions.',
          'The fourth was the closest to working, and is the one this entry closes. It fixed a picker that had only ever recognised file:, so a tablet\u2019s content: address got the folder build instead of a module it would refuse; it moved the manifest, the fonts and the app stylesheet into that picker; it inlined the five faces into the folder build\u2019s own sheet; and it stopped the console shouting about a service worker, a warm-up, a status probe and a pre-cache that a page on the disk cannot do.'
        ]
      },
      {
        label: '\u{1F9EE} What was worth keeping from it',
        items: [
          'The habit of measuring instead of remembering. The last build counted what a folder could run from the source it had just built \u2014 every game classified by whether it fetches, uses a worker, loads a module or pulls in WASM, every utility by which branch of its cupboard\u2019s mount chain reaches an AI \u2014 and refused to pack an archive whose own documents disagreed with the count.',
          'It caught the copy lying in both directions: once claiming all 115 utilities work off the disk, and once claiming only 85 do when 95 actually did. Both numbers had been written by hand, in five places, and neither had been checked against anything.',
          'The machinery went with the archive it was built for, because a served site has nothing to refuse. The lesson did not: a count in a document is a claim about the source, and belongs in a test that reads the source.'
        ]
      },
      {
        label: '\u{2705} How the removal was checked',
        items: [
          'By the suite rather than by eye. Nothing in the source may mention the packer, the folder flag, the archive\u2019s front page or the button that offered it; the workflow may contain no step that builds, verifies or publishes an archive; and the page that answers a folder double-click may not point at a file that no longer ships.',
          'The release beside this one is the same kitchen as 1.2.6 with all of that lifted out, so the version moves because the codebase does, not because anything a visitor can see has changed.'
        ]
      }
    ]
  },
  {
    version: '1.2 TVAR 1',
    date: 'November 22, 2026',
    title: 'Eight models, tighter quants, and a door that is not a gesture',
    tvbr: true,
    groups: [
      {
        label: '\u{1F9EA} What this build is for',
        items: [
          'This is the release plus a tighter model menu and a new way in, and nothing else. The public kitchen at 1.2.1 still offers five models; the eight below are here so reliability can be compared across a wider set before anybody is asked to live with it.',
          'Everything in here is a decision that can be reversed by editing one list. If a model turns out to be a dead end on a real device, it comes off the list and the table keeps the entry.'
        ]
      },
      {
        label: '\u{1F916} The tighter model set',
        items: [
          'Eight, each one limited to the quantisations it may be fetched at: SmolLM2 135M and SmolLM2 360M at full 16-bit and nothing less; Qwen 2.5 0.5B and Qwen 3 0.6B at 4, 5 or 6 bit; Qwen 3.5 0.8B, Falcon 3 1B and Qwen 2.5 1.5B at 3, 4, 5 or 6 bit; SmolLM2 1.7B anywhere from 2 bit to 6, because the first question about the biggest model here is whether it fits at all.',
          'A range is what may be used, not what is preferred: each model still leads with the quantisation that has actually been tested, so widening a list cannot quietly downgrade the model somebody gets. SmolLM2 1.7B still asks for Q4_K_M first and may fall as low as Q2_K; the two Qwen models went the other way, because 3-bit is outside the range they were given and 4-bit is better than what they were doing.',
          'The range is a limit, not a preference order with a fallback behind it. A repository that publishes none of the allowed quants fails out loud instead of being served something the range excluded.',
          'Falcon 3 1B is new, and GGUF-only: no ONNX repository for it is being claimed here, because a guessed one costs a failed attempt on the device before the runtime that would have worked gets its turn.',
          'SmolLM2 360M went from a 170 MB 3-bit file to a 720 MB 16-bit one. That is over the ceiling for shipping weights inside the site, so it always downloads from Hugging Face on first use.',
          'Every size in the table except two is arithmetic from parameter counts, not a measurement \u2014 the sandbox these were written in cannot reach Hugging Face. The repository tree prices the real file before anything downloads, and the source report on the device shows the measured number.',
          'Granite Code 0.5B is in the table and on no menu. It is reserved for CodeHub\u2019s error diagnostics, it has no repository entry yet, and it is the model those diagnostics wait for.'
        ]
      },
      {
        label: '\u{1F6AA} The door',
        items: [
          'The tap gesture is gone. A fast run of taps on Sir Waffle was a door anybody could be told about and anybody could hit by accident while bouncing the waffle wall, and it navigated to an address that sat in the bundle in plain text.',
          'This build is not on the host under its own name any more. It ships as a dotfile named after the GitHub Pages Jekyll bypass, so it reads as deployment plumbing that nobody opens, and the built page inside it is ciphertext. The address that used to open it returns a 404.',
          'The way in is a string typed at Waffle AI. That string is also the key the file was encoded with, so the file is useless without it and the string appears nowhere in the source or the bundle as text.',
          'Be clear about what that buys. A static site has nowhere to keep a secret: the key ships next to the ciphertext, so this is obfuscation and not encryption, and somebody determined can recover the string by running the bundle\u2019s own decoder. What it does stop is grepping, viewing source, guessing the address, and stumbling in.'
        ]
      },
      {
        label: '\u{26A0}\u{FE0F} Known rough edges',
        items: [
          'After the door opens, the address bar says the page it always said \u2014 and reloading that address gets a 404, because there is no file there. Type the string again.',
          'The door hands the decoded page to the next load rather than mounting it in place, because both kitchens are built from the same module and a document evaluates a module URL once. In a browser that refuses sessionStorage it falls back to mounting here, which re-runs the page with this one\u2019s document-level listeners still attached \u2014 so a wall bounce can fire twice. That path is the exception, not the plan.',
          'The repository path for Falcon 3 1B has not been verified against Hugging Face. If it is wrong, the source report says "not found" and names the repository it tried.',
          'The self-hosting budget is unchanged, so a deploy still ships only SmolLM2 135M from its own origin. Everything else on this menu downloads on first use.'
        ]
      }
    ]
  },
  {
    // The newest entry always spells the counter out literally, and a test
    // pins it to APP_VERSION_EXTENDED, so history cannot quietly renumber
    // itself when the counter moves.
    version: '1.1 TVAR 3',  // history: a test build of the 1.1 cycle
    date: 'November 20, 2026',
    title: 'The one that knows what a Huawei tablet is',
    tvbr: true,
    groups: [
      {
        label: '\u{1F41B} What was actually wrong',
        items: [
          'The kitchen asked a device two questions \u2014 "is there a WebGPU adapter?" and "is it an iPhone?" \u2014 and treated every other answer as a desktop browser. On a Huawei MatePad that is wrong in both directions. Chromium shipped WebGPU on desktop in 113 but on Android only in 144, and ArkWeb is Chromium 114\u2013144 depending on the HarmonyOS version, so an adapter handed back there is not proof of one. A runtime that tries it first can hang the tab instead of failing cleanly.',
          'Every device got the same order: ONNX WebGPU \u2192 WLlama with GPU layers \u2192 WLlama on the CPU \u2192 ONNX WASM. On a tablet whose GPU cannot be trusted, that puts the least reliable runtime first and the most reliable one third, so two failures were watched before anything had a chance to work.',
          'The memory budget was a desktop number. HarmonyOS and Android reap a tab whose WebAssembly heap grows into the system\u2019s way, and those browsers rarely report deviceMemory at all \u2014 so the kitchen chose models that downloaded perfectly and died during load, which reads as a broken model rather than a tight one.',
          'And nothing said which browser this actually was. A failure report from a MatePad and one from a Windows desktop looked identical, while their causes were different.'
        ]
      },
      {
        label: '\u{1F9E0} What the NPU question turned out to be',
        items: [
          'The Kirin NPU cannot be reached from a web page \u2014 not by this kitchen, and not by any page in any browser. The one web API that can address an NPU is WebNN; Chrome\u2019s implementation is a desktop origin trial (M147\u2013M149) with Android explicitly excluded, and ArkWeb and Huawei Browser do not ship it. On HarmonyOS the NPU belongs to native apps through HiAI and MindSpore Lite, and a web page has no door to it.',
          'What changed is that the door is now wired properly, and the kitchen says plainly whether it is open. `navigator.ml` is detected; where a browser does expose WebNN \u2014 with JSPI, and with an ONNX runtime that contains the provider \u2014 the NPU is tried *first*, ahead of the GPU. Where it does not, the report and the AI panel say so in words instead of leaving the visitor to guess why an NPU-equipped tablet is running on its CPU.',
          'The ONNX WebNN provider lives in onnxruntime-web\u2019s JSPI build, about 18 MB. Sending that to every visitor for a path no phone can take would be dead weight, so `WAFFLE_WEBNN=1 npm run build` ships the runtime and switches the NPU path on; the default build carries neither.',
          'The AI panel now shows the profile it recognised: browser and Chromium baseline, adapter status and trust, the NPU sentence, WASM SIMD, threading, heap budget and on-device storage. When AI fails on a Huawei tablet, that block is the part that explains why \u2014 and it is what a pasted report carries home.'
        ]
      },
      {
        label: '\u{1F527} What changed for Huawei and HarmonyOS tablets',
        items: [
          'A real platform profile is read from the user agent: HarmonyOS/OpenHarmony version, ArkWeb version, Huawei Browser version, HMS Core, the device model in either form Huawei uses ("HUAWEI MatePad Pro 13.2" and the CTR-LX3 style codes), phone/tablet/TV, and the Chromium baseline \u2014 including Huawei\u2019s own ArkWeb mapping (4.1\u20135.1 \u2192 M114, 6.0/6.1 \u2192 M132, 7.0 \u2192 M144) for the user agents that carry no Chrome token, and the bare engine version some Huawei builds print instead of one.',
          'A WebGPU adapter is graded rather than merely detected: `verified` on desktop and on Android Chromium 144+, `suspect` below that, `absent` when there is none. Suspect does not mean removed \u2014 it means tried *last*, after the CPU runtimes, so a hang cannot cost the whole chain.',
          'The order now comes from the device. `rankBrowserAttempts()` returns NPU \u2192 GPU \u2192 CPU on a verified one and NPU \u2192 CPU \u2192 GPU on a suspect one, and asking for WebGPU explicitly in Settings still forces GPU first, because that is what was asked for.',
          'WASM SIMD is probed with a real module instead of assumed, since both llama.cpp and ONNX Runtime need it and an engine without it fails in ways that look like a corrupt download.',
          'The heap budget on a phone or tablet with no verified GPU keeps a wider margin \u2014 35% of reported memory, capped at 1.8 GB \u2014 because a model that fits beats a bigger one that gets the tab reaped.',
          'A device that cannot be recognised is reported as an unknown platform and falls back to the old conservative order, rather than being given a guess.'
        ]
      },
      {
        label: '\u{26A0}\u{FE0F} Known rough edges',
        items: [
          'No current phone or tablet browser exposes WebNN, so a MatePad runs on its CPU (or its GPU, when WebGPU is real). That is slower than the silicon is capable of, and no web page can change it \u2014 the honest fix is a native app.',
          'The profile is read from a user agent, which a browser can rewrite, trim or omit. In-app ArkWeb views (Lark, WeChat) announce themselves differently from Huawei Browser, and both are handled, but a browser that hides its version simply gets the conservative path.',
          'The ArkWeb\u2192Chromium mapping is Huawei\u2019s documented one, not a measurement of the device in front of you; a vendor build can differ from the baseline it claims.'
        ]
      }
    ]
  },
  {
    version: '1.1 TVAR 2',  // history: a test build of the 1.1 cycle
    date: 'November 19, 2026',
    title: 'The one that stops freezing, and stops blaming your network',
    tvbr: true,
    groups: [
      {
        label: '\u{1F41B} What was actually wrong',
        items: [
          'Waffle AI would answer one question and then freeze on the next. The tab stayed open, the input stayed greyed out, and no error ever appeared, which made it look like the model had died. The model was fine.',
          'A browser runtime answers one request at a time. WLlama holds a single inference slot per loaded model and only releases it when its own loop finishes or its own abort fires. Walking away from a stream \u2014 pressing Stop, closing the dialog, an engine error halfway through a reply \u2014 left that slot occupied, so the next prompt queued behind a runtime that was still busy with the one before it.',
          'Nothing in the whole fallback chain had a timeout. That is what turned a wait into a freeze: the flag that disables the composer is only cleared when a reply finishes, and that reply was never going to finish.',
          'A wedged runtime was also reused. The kitchen kept the loaded model between questions to save a reload, which is right for a healthy one and exactly wrong for one that stopped answering.'
        ]
      },
      {
        label: '\u{1F527} What changed',
        items: [
          'Stop now really stops. The abort signal is handed to WLlama itself, which cancels the request and releases the slot instead of generating into a queue nobody is reading any more.',
          'A runtime that was walked away from is thrown away rather than reused, so the next question starts on a clean worker instead of inheriting a busy one.',
          'Only one inference runs at a time anywhere in the kitchen. The chat, CodeHub\u2019s AI Error Diagnostics and the AI writing tools now share a single queue, so two overlapping requests can no longer deadlock each other.',
          'Every attempt is watched for silence instead of for total time, with two windows because the phases fail differently: up to four minutes before the first token (downloading, compiling WASM and shaders \u2014 slow, but it reports progress), and 45 seconds once text is streaming, because a reply that goes quiet mid-sentence for 45 seconds is not thinking.',
          'When the watchdog fires it says so in the reply \u2014 which runtime went quiet, for how long, and that it was discarded \u2014 and the next runtime in the fallback chain takes over. A permanent freeze became a message and a retry.',
          'Pressing Stop while a runtime is wedged frees the input after five seconds instead of never. ONNX generation cannot be interrupted at all, so the page simply stops waiting for it.',
          'A stall is classified as its own kind of failure, so a wedged runtime is never reported as a network problem or a broken model file, and it gets its own fix line.'
        ]
      },
      {
        label: '\u{1F50E} What the new error report caught in itself',
        items: [
          'A real failure came back from a real device: five runtimes, every one of them "Failed to fetch", and the kitchen concluded that huggingface.co was unreachable \u2014 blocked network, firewall, DNS, a privacy extension. Then the same report printed the evidence that this was wrong: the repository API had answered HTTP 200 from that browser moments earlier.',
          'Metadata and weights are not the same request. Hugging Face serves the repository information from huggingface.co and redirects the file itself to its LFS CDN, so a firewall, proxy or extension can allow one and block the other. An engine only ever sees "Failed to fetch", which cannot tell those apart \u2014 and the report was not checking either.',
          'It now asks for one byte of the file the loaders really download: the GGUF for the WLlama path and the .onnx weight for the browser path. It prints what came back \u2014 the HTTP status, the total size from the range answer, and the CDN host the request was redirected to. One byte, because a diagnostic has no business downloading 880 MB to make a point.',
          'When the metadata answered and no file could be fetched, the headline is overruled: "Hugging Face answered, but the model file could not be downloaded", with the fix that actually applies \u2014 serve the weights from this site with `node scripts/fetch-model.mjs`, which takes the CDN redirect out of the path entirely.',
          'It only overrules on a clean contradiction. If the file downloaded fine, or the metadata failed too, the original headline stands: a diagnosis that argues with its own evidence is worse than none.',
          'The same report caught a wrong number in the model table. Qwen 2.5 1.5B was listed at about 700 MB; the file it would really load is 881.6 MB, so the "will this fit on this device?" check was being computed from a figure 26% too small. The table now carries the measured size, and says where it came from.'
        ]
      },
      {
        label: '\u{1F50D} What the next failure report taught it',
        items: [
          'The improved report came back from a real device and immediately showed two more of its own gaps. It said the ONNX repository was refused with HTTP 401 \u2014 but that was the repository in the model table, not the one the loader used. The loader walks a list of candidates and quietly falls through to the first that really holds .onnx weights, so the report was describing a repository nobody had asked for.',
          'It now walks the same list in the same order, prints each candidate with its HTTP status, and names the one the loader would settle on \u2014 and it probes the files of *that* repository, not the configured one.',
          'It also could not tell two very different blockages apart, because both look like "Failed to fetch". The loaders ask for model files with a Range header, and Range is not a CORS-simple header, so the browser has to preflight the request with an OPTIONS call before any byte is sent. A proxy, firewall or privacy extension that drops preflights therefore breaks every model download while leaving the plain API calls working.',
          'So a failed download is now retried once as a plain, header-free request. If that gets through, the report says the host is reachable and the *ranged* request is what is being stopped, and the fix names OPTIONS, the CDN hosts and the extension \u2014 instead of telling the visitor their network is down.',
          'It now says whether this browser already holds the model on *this origin*. Pre-cached copies belong to one origin, so the same model can be ready on the live site and missing on a preview host, a localhost port or a fresh deploy \u2014 which is the usual reason "it worked yesterday" stops being true.',
          'And it caught a second wrong number in the model table: SmolLM2 135M was listed and badged at about 70 MB, while the file it actually loads measures 93.0 MB. Both figures are corrected, because that number is what the "will this fit on this device?" check is computed from.'
        ]
      },
      {
        label: '\u{1F9CA} Pre-caching now happens by itself',
        items: [
          'The model weights can now ship with the site. A deploy pre-caches the small models onto its own origin before it builds, so they are served from the same place as everything else \u2014 no third-party host, no CDN redirect, no cross-origin request for a firewall or a privacy extension to refuse.',
          'And the loader was quietly ignoring them. A file this site served was step three of the WLlama load order: it was only reached when no Hugging Face repository was configured, and every model has one. So a site could be carrying the model and still send the visitor to a CDN that was blocked. The same-origin copy is now tried *first*, and the browser keeps it on the device on the way, so the next start needs no network at all.',
          'A deployed site would have served them into a wall. The offline service worker answered *every* path under `api/` with a 501 \u2014 \u201Cno llama.cpp server on this static host\u201D \u2014 and the model files the build ships live under `api/`. So a site carrying the weights looked like it carried nothing, and every load went back to Hugging Face anyway. Those paths are passed through now; the chat API is still answered at once.',
          'What the site carries, the kitchen now copies by itself. Once the page has settled it pre-caches those files in the background \u2014 same-origin only, at most once every twelve hours, skipped on a data-saver connection, and cancelled the instant a chat starts so the two never compete. Settings \u2192 AI Models shows it happening, and has a Stop button.',
          'Those rows are marked \u{1F3E0} Served by this site with their real size, and pre-caching one takes the local file rather than asking Hugging Face for it.',
          'An HTML page is no longer mistaken for a model. A static host with no such file answers 200 with its own index page, which the old probe counted as present \u2014 it would have tried to load four kilobytes of markup as a GGUF and reported a corrupt download. A served file now has to be a real one, and the error report says so when it is not.',
          '`npm run precache` does what a deploy does (every model under 1B parameters, smallest first, up to a 160 MB budget so the published site stays well under the 1 GB Pages cap). `--max-mb` and `WAFFLE_SELF_HOST_MB` set that budget for the fetch and the build.',
          'The error report follows: when this origin serves the file it says the WLlama path never needed Hugging Face, and when a blocked download is diagnosed on a site that carries the model, the advice points at this origin instead of the visitor\u2019s network.'
        ]
      },
      {
        label: '\u{26A0}\u{FE0F} Known rough edges',
        items: [
          'A wedged WASM or WebGPU worker cannot be revived from inside the tab. The kitchen recovers by discarding it and starting the next attempt clean, but if one model wedges every single time, reloading the page is still the real fix.',
          'The watchdog measures silence, so a runtime that emits one token a minute forever would not be caught. That is deliberate: killing a slow reply that is still working is worse than waiting for it.',
          'This was diagnosed from the runtime\u2019s own source rather than reproduced on a device, so the counters are conservative. If a healthy reply is ever cut off, the two windows are the numbers to change.'
        ]
      }
    ]
  },
  {
    version: '1.1 TVAR 1',  // history: a test build of the 1.1 cycle
    date: 'November 18, 2026',
    title: 'First test build after 1.1',
    tvbr: true,
    groups: [
      {
        label: '\u{1F9EA} What a TVAR build is',
        items: [
          'TVAR stands for test version after release. A TVAR build is the shipped release plus everything being tried on top of it, and this list only exists in the backup kitchen \u2014 the public page keeps saying 1.1 and nothing more.',
          'The counter resets with every public release, so 1.1 TVAR 1 is the first test build after 1.1, and the first one after 1.2 would be 1.2 TVAR 1.',
          'Nothing here is promised. A TVAR entry can be rewritten, renumbered or thrown away before it becomes a release, which is exactly why it is written down separately.'
        ]
      },
      {
        label: '\u{1F916} Waffle AI failures now carry facts from Hugging Face',
        items: [
          'When a model fails, the reply now ends with a source report fetched live from the Hugging Face API: whether the repository exists, whether it is gated or private, when it was last modified, how many files it holds, and whether the exact quantization file this build asks for is actually in there.',
          'If the file is missing but the repository is fine, the report lists the quants that *are* there with their real byte sizes and names the closest match, so the fix is a one-line change to the model table instead of a guessing game.',
          'It also reports the true size of the file it tried to load, so an out-of-memory failure can say "that file is 1.9 GB and this browser budgets 700 MB" instead of only "not enough memory".',
          'The self-hosted copy is checked too: whether this site is serving the model itself from api/waffle-ai/gguf/, or reaching for the network at all.',
          'The report is fetched with a short timeout and wrapped so it can never replace the real error. If Hugging Face cannot be reached, the failure says that plainly and the original message is untouched.'
        ]
      },
      {
        label: '\u{1F373} This build is called the backup kitchen',
        items: [
          'The second build used to announce itself as a testing programme \u2014 in the changelog, on a banner, and in a hint that counted taps out loud. It does not do that any more: the page is backup.html, the banner says backup kitchen, and nothing in the public build explains how to get here.',
          'The layered art studio is now called Art Studio (with layers), which says what the tool actually does. Project files saved under its earlier name still open.',
          'The kitchen no longer prints a recipe for the unlock gesture anywhere, including in the notice that appears when Waffle AI is paused.'
        ]
      },
      {
        label: '\u{1F41B} Fixed while doing it',
        items: [
          'The paused-AI notice claimed the kitchen had 45 games. It has 51, and the number now matches the cabinet.',
          'A welcome README was added to the repository, which the test suite had been forbidding since an earlier cleanup. The rule was retired rather than the file, so the build is green again.'
        ]
      }
    ]
  }
];

export const CHANGELOG = [
  {
    version: '1.5.3',
    date: 'December 31, 2026',
    title: 'The 2027 badge retires, and Waffle AI writes documents',
    groups: [
      {
        label: '\u{1F5D3} The 2027 badge is gone',
        items: [
          'Sir Waffle\u2019s corner no longer counts down to 2027. The badge that hung beside him since 1.4.9, redrawing itself every second, has been taken down \u2014 card, module and all \u2014 rather than retargeted at some later year under a label that would stop being true.',
          'The corner keeps everything else: Sir Waffle, his speech bubble and the gift tree are where they always were. What left is a timer that asked the page for attention every second of every visit, and the kitchen is one small thing quieter for it.'
        ]
      },
      {
        label: '\u{1F4C4} Waffle AI writes documents',
        items: [
          'The composer gained a Document button, beside Web and Image. Switch it on and ask for something in writing \u2014 a letter, a report, meeting notes \u2014 and the answer comes back written as a document: a title heading, headed sections, and lists or tables where they help, with a download button under the reply handing you the .docx file.',
          'It is a layer over the same conversation rather than a different AI. The button tells the model to write the whole answer as one document and hand it over as a file, and the kitchen turns that into the .docx. Switch Document off and Sir Waffle answers exactly as he always has.'
        ]
      },
      {
        label: '\u{1F511} On every engine the chat has',
        items: [
          'Document mode travels with the prompt, so it behaves the same with the models on this device, with the server on this host, and with a key of your own. The instruction is added wherever the prompt is built, and the .docx itself is made here in the browser either way.'
        ]
      }
    ]
  },
  {
    version: '1.5.2',
    date: 'December 29, 2026',
    title: 'A hundred languages, a door that swings, and an app that travels',
    groups: [
      {
        label: '\u{1F30D} Waffle Translate speaks a hundred languages',
        items: [
          'Waffle Translate now offers 101 target languages, up from fifteen \u2014 Swahili, Welsh, Yiddish, Bengali, Ukrainian and nearly a hundred more, from everywhere Google Translate serves. The source picker gained the same list, so any of them can now be the language something is translated from, not just into.',
          'Both pickers became dropdowns to hold the longer list. The rest of the tool \u2014 pronunciation, dictionary chips, romanisation, Copy, Save .docx \u2014 is unchanged.'
        ]
      },
      {
        label: '\u{26A0} About translating with Waffle AI',
        items: [
          'Waffle Translate can also run on this device\u2019s own open-source model (\"Waffle AI (Strict)\"), including automatically when Google Translate is unreachable. Small models are handy for everyday sentences, but they can miss nuance, idiom and formality \u2014 especially in less common languages \u2014 while sounding perfectly sure of themselves.',
          'The tool now says so on screen, next to the engine choice. For documents, legal or medical text, publishing, or anything that has to be exactly right, use a specialized translation model or service \u2014 Google Translate, right there in the same tool \u2014 and check the result.'
        ]
      },
      {
        label: '\u{1F9ED} Search results wear their cupboard\u2019s logo',
        items: [
          'When you search the kitchen for a utility, each result now carries the logo of the cupboard it lives in, in its corner. Search mixes every shelf into one list; now you can tell at a glance whether that calculator came from Math or Home & Everyday.',
          'Inside a cupboard nothing changed \u2014 there, the badge would only repeat what the room already says.'
        ]
      },
      {
        label: '\u{1F6AA} Cupboard doors open like doors',
        items: [
          'Clicking a cupboard now swings its door open on its hinge and zooms toward the shelf before the cupboard\u2019s view takes over, instead of swapping views in a blink.',
          'Anyone who prefers calm gets the old behaviour: with reduced-motion settings (or the kitchen\u2019s potato mode) on, the door is simply a button again and opens at once.'
        ]
      }
    ]
  },
  {
    version: '1.5.1.5',
    date: 'December 29, 2026',
    title: 'The badges come off, and the window opens up',
    groups: [
      {
        label: '\u{1F9F9} The heading badges are gone',
        items: [
          'Under the search box there used to be chips built out of the notes themselves: an emoji lifted off one heading, wearing a clipped phrase from that heading as its label \u2014 \u201cWhat it cost\u201d, \u201cK2 horizon takes the coding job\u201d \u2014 and clicking one filtered the notes by that emoji alone.',
          'They are removed. A label like that never described what clicking would show, a fresh one turned up with just about every release, and the card reads better without a second table of contents made of fragments. What remains is everything that meant something: the Everything, Releases, Test builds and Newest only chips, the search box, and the version rail.'
        ]
      },
      {
        label: '\u{1FA9F} The context window can be asked for twice as much',
        items: [
          'On this device\u2019s own models, the window a model is loaded with could be asked up to 16,384 tokens. It can now be asked up to 32,768, and the charge a device is billed for asking halved \u2014 about half a gigabyte of headroom per thousand tokens where it used to be a whole gigabyte.',
          'The device still gets the last word: a machine reporting 8 GB tops out at 16,384 tokens, one reporting nothing is taken as 4 GB and tops out at 8,192, and nothing changes at all while the Context window control is left alone. A bigger model needs a bigger window to be given room in; now a desktop-class device can give it one.'
        ]
      },
      {
        label: '\u{1F50D} Checked',
        items: [
          'The changelog card was checked chip by chip: what is drawn now is exactly the kind chips, in both kitchens, and searching and version jumps still land where they always did.',
          'The context ceiling was checked device shape by device shape \u2014 8 GB, 4 GB, a device that reports nothing, 2 GB \u2014 so the numbers above are what the resolver hands each engine, not what the slider merely allows.'
        ]
      }
    ]
  },
  {
    version: '1.5.1.1',
    date: 'December 29, 2026',
    title: 'Messages go out as messages again',
    groups: [
      {
        label: '\u{1F9E9} The fold is gone',
        items: [
          'On this device\u2019s own models, a conversation used to be folded into a single user turn before it was sent: the message just typed at the top under a heading, the whole history behind a ruler, and a closing sentence saying which one was new. It was meant to stop a small model answering the wrong message. Once a chat ran past a couple of exchanges it did the opposite \u2014 the model clung to one message inside the fold and answered that, and the chat felt locked in a single message no matter what was typed next.',
          'So the fold is out, completely. Each turn now goes out as itself, in order, as its own message with its own role \u2014 the way conversations are sent everywhere else, and the way your own key and the server path have always sent them. The message just typed goes last, whole and unwrapped; everything before it is history in its own turns, not lines inside somebody else\u2019s message with a heading telling the model which part to answer.'
        ]
      },
      {
        label: '\u{1F527} What stays the same',
        items: [
          'Fitting a long conversation into a small model\u2019s window is unchanged: the oldest turns still give way first, old answers are still digested rather than dropped where that helps them fit, what you typed is still never rewritten, and the newest message is still always sent. Only the collapse into one labelled turn is gone.',
          'Your transcripts are untouched by all of this \u2014 what is on screen and in storage is word for word what it was. The fold only ever existed in the copy handed to the model, and now it does not exist there either.'
        ]
      },
      {
        label: '\u{1F50D} Checked',
        items: [
          'The turn-order tests now pin the shape a model receives: separate turns, in order, the newest last and whole, with no headings and no rulers anywhere in the engine. The thinking-cap tests still drive the real pipeline end to end, so a model that thinks too long is still nudged quietly back to answering.',
          'If a small on-device model still answers an older message now, that is the model losing the thread in a way plain messages show plainly \u2014 not a fold asking it to work out which labelled block was the question.'
        ]
      }
    ]
  },
  {
    version: '1.5.1',
    date: 'December 29, 2026',
    title: 'A guest leaves the cabinet, with thanks',
    groups: [
      {
        label: '\u{1F9F9} Out of the cabinet',
        items: [
          'Sundial Strait has been taken out of the cabinet, completely: the game file, its cabinet entry, its tile, its licence note and every line of attribution that listed it are gone, and the cabinet is back to seventy-five games.',
          'Its author suggested the game for the cabinet in issue #106, and 1.4.10.2 carried it on the strength of that suggestion, recorded where a licence would sit as an invitation. The author has now clarified, plainly, that the suggestion was for review only \u2014 \u201cplease check with us here before bundling it\u201d meant waiting for a yes, and no yes was ever given. Permission to distribute the game offline was never granted, so out it comes.'
        ]
      },
      {
        label: '\u{1F517} Still free to play, where its author put it',
        items: [
          'Nothing about this is a judgement on the game, which is a good one. It remains free to play in a browser at lz020316.github.io/sundial-strait, exactly as its author publishes it, and that is where it belongs unless and until the author says otherwise in so many words.',
          'If you downloaded the cabinet in 1.4.10.2 or 1.5, the copy is still on your machine \u2014 this release cannot reach it, and deleting that one file is all it takes. Nothing here will fetch it again.'
        ]
      },
      {
        label: '\u{1F50D} Checked, and swept',
        items: [
          'The cabinet counts seventy-five everywhere it is counted now \u2014 the catalog, the attribution table, the header words and the AI\u2019s own list of what the kitchen holds \u2014 and a test pins the absence the way earlier removals are pinned: no file, no entry, no licence note, nothing still pointing at it.',
          'The build was checked as well: the shipped cabinet contains no Sundial Strait at any path, so no download from this version carries it. Thanks are owed to the author for catching the mistake plainly and early; a suggestion is not a yes, and the record now says so.'
        ]
      }
    ]
  },
  {
    version: '1.5',
    date: 'December 29, 2026',
    title: 'One shelf plan, and a memory that stays home',
    groups: [
      {
        label: '\u{1F9E0} A memory that never leaves the device',
        items: [
          'Waffle AI\u2019s on-device models can now remember the small things a conversation naturally carries \u2014 your name if you give it, where you live, a few things you like, what you do, and anything you explicitly ask to have remembered. It is kept in this browser\u2019s own storage, searched before each new message, and handed to the model only when the remembered fact is relevant to what you just typed. Nothing is guessed at: if a sentence is not plainly about you, or plainly asked to be kept, it is not stored.',
          'The memory belongs to the open models on this device and to nothing else. A turn answered with your own key, or sent anywhere else, never carries what is remembered \u2014 it does not leave the browser to a provider, because there is nowhere for it to go. Settings carries the switch, a count of what is remembered, and a forget button that deletes all of it in one click; the switch stays as you set it. It starts on, and off means off completely: nothing is extracted, searched or injected while it is off.'
        ]
      },
      {
        label: '\u{1F5C4} Every shelf, written down once',
        items: [
          'Underneath, the kitchen has been reorganised around two single files. Every cupboard \u2014 its name, its door, its colours, its starred tool and everything on its shelf \u2014 is now declared once as plain data in one place, and one loader file loads all the utility workshops and records which cupboard each serves, instead of the boot code importing all of them and choosing between them by hand each time a tool opens.',
          'Nothing on the surface moved: the same ten cupboards, the same 151 utilities, in the same order, with the same stars and the same doors. What changed is that the plan of the kitchen is now written down in the two places a person would look for it, so the next shelf added is one declaration rather than plumbing threaded through the boot code.'
        ]
      },
      {
        label: '\u{1F50D} Checked, shelf by shelf',
        items: [
          'The reorganisation was checked against the kitchen\u2019s whole test suite before it shipped, including the invariants that make the tidy-up invisible: the public tool list is still the identical list it was (the same tools, in the same order, with the same cupboards resolving behind the backup door), every cupboard still opens through the workshop that served it, and the memory\u2019s extraction, search, switch and forgetting are pinned by tests of their own rather than by reading the code and nodding.',
          'One honest note on what the memory cannot do: it searches by shared words, not by meaning, because that is what fits in a browser beside a model that barely fits itself. Say a thing plainly once and it will be there when you mention it again; bury it in a long story and it may not be kept at all. That narrowness is deliberate \u2014 a kitchen that guesses at what matters would have to guess wrong in public.'
        ]
      }
    ]
  },
  {
    version: '1.4.10.2',
    date: 'December 26, 2026',
    title: 'The reply answers the message you just sent',
    groups: [
      {
        label: '\u{1F9C7} The previous message, answered again',
        items: [
          'Waffle AI could answer the wrong message. On this device\u2019s own models, every turn is folded into one user message before it is sent, so the model is shown the message just typed alongside everything older, labelled turn by turn. A small model handed that fold could answer the previous message as though that were the one just sent: send a message, get a reply, send another \u2014 and the answer came back addressed to the first one.',
          'The current message leads the fold again under its heading, the older turns follow behind their rule, and the turn now closes with an end-of-history rule and one plain sentence: the Current Message at the top is the one just sent. Putting the current message last instead was tried in the first 1.4.10.2 cut and locked the live chat, so that order was reverted under this same version the same day. Your own key and the server path never had this shape and are untouched, and what you typed is still sent word for word: the fold happens on a copy, and is never stored, shown or sent back.'
        ]
      },
      {
        label: '\u{1F527} The thinking cap, quieter',
        items: [
          'When a model thought past the cap without answering, the run was stopped and restarted with an internal nudge \u2014 and the bubble was told, in so many words, that it had been thinking for too long. From the visitor\u2019s side it read like the kitchen giving up mid-thought. Now nothing is said at all: the thinking stops, the same step continues in the same bubble asking for the answer, the cap is off for the rest of that response \u2014 a model that thinks again on the nudge is allowed to finish \u2014 and it is live again on the next response.',
          'The cap itself is unchanged: same length, the same one nudge per response, the same line in the log. Only the narration to the visitor is gone.'
        ]
      },
      {
        label: '\u{1F50D} Checked, and mutation-checked',
        items: [
          'Checked by driving the shipped code, not a copy of it. The prompt shape is pinned through the real fold and the real fitter every local engine passes through: on a second send, the message just typed leads the turn under its heading, the history sits behind its rule, and the turn closes by naming the Current Message at the top as the new one. The cap is driven through a real turn against a stubbed stream that thinks past the cap: the answer arrives in the same turn, no status line narrates it, a nudged run that thinks long again still finishes, and the next response is capped again. Both guards were mutation-checked \u2014 restoring the old fold order, or the old narration, turns exactly those tests red.',
          'The full suite was run against the baseline taken on a pristine tree before this work began: the same 27 permanent failures \u2014 Chromium-only and date-sensitive suites \u2014 and no new failure title joined them. The build is green, and the shipped bundle carries the new version with the old narration absent from it.',
          'Still rough, honestly: no local model was run for this fix \u2014 weights do not load in the environment it was checked in \u2014 so whether a given small model stops answering the previous message can only be witnessed on a device that has loaded one. The shape is now the standard one every chat template is trained on, and the previous-message failure is the one that shape removes; a model determined to answer the wrong turn can still find a way. On local engines the history also still travels inside the one folded user turn, labelled, rather than as separate turns.'
        ]
      },
      {
        label: '\u{1F9F6} A guest in the cabinet',
        items: [
          'The arcade gained its seventy-sixth game under this same version: Sundial Strait, a ferry puzzle where every crossing flips day and night and each dashed route may be sailed only once. Its author suggested it for the cabinet themselves, in issue #106, and it was carried the way the other hosted games are \u2014 one offline HTML file, their name beside it in the cabinet attribution list, and a note recording the invitation, since the game ships without a licence file upstream. That reading was wrong, and 1.5.1 corrects it: the author has since clarified that the suggestion was for review only \u2014 \u201cplease check with us here before bundling it\u201d meant waiting for a yes that was never given \u2014 so the game was taken out again, file, entry, tile and licence note, and the cabinet is back to seventy-five. The original remains free to play in a browser at lz020316.github.io/sundial-strait, which is where it belongs until its author says otherwise.'
        ]
      }
    ]
  },
  {
    version: '1.4.10.1',
    date: 'December 27, 2026',
    title: 'Tables stop freezing the reply',
    groups: [
      {
        label: '\u{1F9C7} The table that ate the tab',
        items: [
          'Waffle AI froze whenever a reply contained a markdown table written without edge pipes \u2014 `A | B` over `--- | ---` \u2014 and, mid-stream, whenever any table began: the renderer paints each arriving chunk, and a table\u2019s first line reaches the prose renderer before its separator line does.',
          'The mechanism was a loop that could not move. The paragraph collector breaks out on lines that start a new block (a pipe line, a separator) and the outer loop then re-read the same line; when the break fired on the collector\u2019s first line nothing had been consumed, so the same line was met forever. A pipeless table fell in exactly that way \u2014 header collected as prose, separator line breaking out unconsumed \u2014 and so did every half-streamed one.'
        ]
      },
      {
        label: '\u{1F527} The fix, and how it was checked',
        items: [
          'Two changes in the prose renderer: a table header is now any pipe-bearing line followed by a separator row (edge pipes optional, as models actually write them), and the paragraph branch consumes its line as plain text when the break fires immediately \u2014 every path out of the loop now advances at least one line, which is the property the display-maths branch already stated for itself.',
        ]
      },
      {
        label: '\u{1F50D} Checked, and mutation-checked',
        items: [
          'Checked against the shipped renderer, not a copy: a 23-shape battery (piped and pipeless tables, alignment rows, code spans and maths in cells, ragged and empty cells, CRLF, unicode, and the half-streamed prefixes) run in both modes, every shape completing where five hung before. Two regression tests join the markdown suite, and mutation-checked: removing the progress guarantee hangs the suite again on the same path.',
          'Still rough, honestly: the renderer is hand-rolled and this fix guarantees progress, not beauty \u2014 a lone pipe line that is not a table now renders as its own paragraph rather than being joined to its neighbours, and escaped pipes inside cells split as before. Nothing about tables was witnessed in a real browser for this fix; node and CI only.'
        ]
      }
    ]
  },
  {
    version: '1.4.10',
    date: 'December 27, 2026',
    title: 'CodeHub writes code now, Sir Waffle reads the hour, and a tenth cupboard opens',
    groups: [
      {
        label: '\u2728 CodeHub makes code',
        items: [
          'CodeHub can now write code, not only fix it. Describe what you want in plain words in the new AI Code Generator box and the answer arrives in that very box, from the model the chat itself would ask rather than the error helper\u2019s pin \u2014 one short sentence and one fenced code block \u2014 with the new \u26a1 Use this code in the editor button putting it where your hands are. Whatever is already in the editor travels along as context when it holds something, and Enter in the ask box generates the same as the button. Both boxes now say out loud which model is answering \u2014 the pinned coder, the chat\u2019s chosen model, or your key \u2014 and follow the loading ladder while the ask is in flight.',
          'It carries an honest warning while it runs on this kitchen\u2019s own models: most of them cannot write good code yet, so expect plausible mistakes, missing imports and things that almost work, and run the result before you trust it. With your own key saved the warning comes off \u2014 the same key-reading the diagnostics header badge does \u2014 because then a stronger hosted model is the one writing, and a warning about the small models would be warning about a model that is not answering.'
        ]
      },
      {
        label: '\u{1F9ED} Sir Waffle reads the hour',
        items: [
          'The speech bubble over Sir Waffle has a thousand things to say now. Instead of \u201cBoing! Touch me for Waffle AI!\u201d it offers a question worth asking Waffle AI, picked from a pool of exactly 1,000: 100 for each time of day \u2014 morning, afternoon, evening and midnight \u2014 and 600 more for inside specific utilities, thirty each for twenty of them with CodeHub first. Inside a utility that has a pool, that pool wins at any hour: the room you are standing in is a stronger signal than the clock.',
          'The kitchen dresses for the hour with it: a tint over whatever theme you are wearing \u2014 morning gold, a bright afternoon wash, evening amber, midnight deep \u2014 changes as the bands roll over, about once a minute without a reload. Both halves are one switch, Sir Waffle Personalization in Settings: turn it off and the bubble goes back to plain Boing and the tint comes off, and the fourteen built moods are untouched either way.'
        ]
      },
      {
        label: '\u{1F50C} More keys, fewer wrong addresses',
        items: [
          'Sixteen providers join the BYOK list, taking it to thirty-six: Cohere, Perplexity, NVIDIA NIM, SambaNova, Chutes, Hyperbolic, Novita, Nebius, Kimi (Moonshot), MiniMax, SiliconFlow, Lambda, Venice, GitHub Models, Hugging Face and Replicate \u2014 every one an OpenAI-shaped endpoint at a published address, which is all a preset here ever is. Providers whose address needs a per-account segment in its path are deliberately absent: a locked preset with the wrong segment in it would refuse every key.'
        ]
      },
      {
        label: '\u{1F510} A named provider keeps its address',
        items: [
          'A named provider\u2019s endpoint can no longer be edited. Choosing one locks the Endpoint field to the address that provider publishes, with a line saying why, so a key is never pointed somewhere its label does not name \u2014 a pasted proxy or a typo used to wait silently until the first refused answer. Two rows still take an address of your own: Any OpenAI-compatible endpoint, which has none of its own, and LM Studio on this device, whose port is yours to choose.',
          'The lock is kept in the store and not only in the form: an entry saved before the lock existed, carrying a hand-edited address for a named provider, is brought back to the published one when it is read. And a provider\u2019s model list is no longer cut at forty: up to 500 listed models are kept per key, so the long lists the aggregators serve actually reach the picker instead of being thrown away unread.'
        ]
      },
      {
        label: '\u{1F5C2}\uFE0F The shop sorts',
        items: [
          'The model shop gained a sort bar between its warnings and its results: most downloaded (the host\u2019s own order, still the default), most parameters, fewest parameters, coding first and chatting first. Sorting is a re-draw of the rows already fetched, never a second search, so the caret stays in the search box and the wait does not repeat. Every row also wears a small chip naming the job it was read as being for \u2014 coding, chatting, vision or image \u2014 read off its name the same way its size is, and labelled a guess in the same breath.'
        ]
      },
      {
        label: '\u{1F3E0} The junk drawer opens',
        items: [
          'A tenth cupboard joins the kitchen: Home & Everyday, fifteen small tools for life admin \u2014 the Tip & Bill Splitter, a unit converter, a password generator, stopwatch, countdown timer, age calculator, loan calculator, paint calculator, recipe scaler, timezone converter, date calculator, a pomodoro timer, a habit streak tracker, a grocery list and a shoe size helper. Nothing in it needs a network or an account: the timers count in this tab, the habits and the list live in this browser, and the calculators are the same honest arithmetic they have always been, finally in one drawer.'
        ]
      },
      {
        label: '\u{1F3A8} Mix your own mood',
        items: [
          'The fourteen built kitchen themes are joined by one a visitor mixes in Settings: Make Your Own Theme offers six colours \u2014 background, cards, panels, ink and two accents \u2014 under a name of your choosing, saved in this browser and worn as a fifteenth button in the mood grid. Six colours re-dress the kitchen without being able to break its walls: switching back to any built theme takes the mixed colours off whole, and Back to Butter Waffle forgets the saved one entirely.'
        ]
      },
      {
        label: '\u{1FA9F} A warning for the Windows file',
        items: [
          'This version of the Windows EXE cannot fetch newer versions. Its update check has a bug in this build \u2014 checking is the step that fails, not downloading, and not your connection \u2014 so the status line says so plainly instead of the old \u201cupdate check skipped\u201d: a fix is coming shortly, and the kitchen itself is unaffected in the meantime. The builder has been busy today; the warning is the honest placeholder where a working check would be.'
        ]
      },
      {
        label: '\u{1F9F9} The drawers, tidied',
        items: [
          'Sir Waffle\u2019s thousand prompts were rewritten in plain words \u2014 him actually talking to you \u2014 hellos by the hour and a remark about the room you\u2019re standing in, each ending in a question about you \u2014 instead of task lists dressed as questions \u2014 and the fifteen Home & Everyday icons were redrawn into the same pastel-tile dress the older tools wear, each still its own drawing. The Settings window itself was tidied while at it: Sound, Potato Mode and the personalisation switch now sit in a headed Kitchen card, the moods in their own, and Language in its own, above the AI section unchanged. The model shop matches: Recommended models stands in its own card, the search box and the sort bar sit in trays, and a picked row wears a berry ring so the chosen model reads at a glance.'
        ]
      }
    ]
  },
  {
    version: '1.4.9',
    date: 'December 26, 2026',
    title: 'A thinking cap that nudges, recommended models by name, and K2 Horizon on the coding job',
    groups: [
      {
        label: '\u{1F9E0} Nudged back to answering',
        items: [
          'A reasoning model can spend a whole reply thinking and hand back nothing to read: the fold fills up, the spinner turns, and the answer never arrives. There is a cap on that now. When a thought grows past 4,000 characters without a single answer token behind it, that attempt is stopped and the same turn carries on with a message the model is sent internally \u2014 it is never shown in the chat and never saved in the transcript \u2014 telling it that it has been thinking for too long and to give its answer. The response is not stopped; it is restarted asking for the answer instead of more thought, in the same bubble, on the same model.',
          'One nudge a turn, and no more. The run that continues after the nudge has the cap off, so a model that thinks again is allowed to finish rather than being restarted in a loop, and pressing Stop yourself is never mistaken for the cap: the visitor\u2019s stop and the kitchen\u2019s nudge travel on different signals, and only one of them is the visitor\u2019s to press.',
          'The thought that was cut off stays where it was: the fold keeps what the model managed before the cap, so the wait is still honest about what happened in it. What changed is only that the wait now ends in an answer instead of in an empty bubble with an apology in it.'
        ]
      },
      {
        label: '\u2B50 Recommended models by name',
        items: [
          'The model window has a Recommended Models list above the Hugging Face search: the models this kitchen can describe honestly, each with the one sentence that earns it its place \u2014 Qwen 3 0.6B to start on, K2 Horizon 0.9B for coding, the 0.5B Qwen when nothing else fits, Falcon 3 1B, SmolLM2 360M, Qwen 2.5 1.5B for the step up, MiniCPM-V when you have a photo to show it, and SmolLM3 3B when the device can genuinely hold it. Picking one is picking a shipped model through the same door as every other pick: saved in this browser, and nothing downloads until a turn actually asks for it.',
          'A recommendation here is not a download count. The four models whose repository paths have never been checked stay on the ordinary menu, offered but not recommended, exactly as their entries have always said \u2014 offering them and vouching for them were never the same sentence, and the list is where that line is now drawn in public. And the sentences only claim what the model table already claims: \u201Cseen working\u201D appears only for the three models somebody has watched run on a real device here.',
          'Two warnings stand over the search now. One says these are open-source models, more prone to making mistakes than standard AI models, so check anything that matters \u2014 and that line comes off the screen while an answer is coming from a key of your own, because then the model answering is the one you chose and pay for, and a warning about this kitchen\u2019s models printed over your key\u2019s answer is a warning about something that is not happening. The other stays either way: not every model on Hugging Face is good, so research first \u2014 who published it, when, and whether anyone else has trusted it \u2014 before downloading hundreds of megabytes onto the device.',
          'If you want a model on the list, there is a form for it now: Recommend a model, beside the report button in the same window. It asks for the repository, the file size read off the repository\u2019s own listing, the licence, and whether anybody has actually run it \u2014 the evidence the list is built on, turned into a form. Nothing is added from a form automatically; a person reads the repository first, which is the entire point of the list.'
        ]
      },
      {
        label: '\u{1F916} K2 Horizon takes the coding job',
        items: [
          'CodeHub\u2019s error helper now runs on K2 Horizon 0.9B. This helper\u2019s job is reading a stack trace and explaining it, which is a reasoning job before it is a coding job, and K2 is a dense reasoning model distilled on code and maths data \u2014 trained, in other words, on the shape of the question being asked. It replaces Qwen 2.5 Coder 1.5B on devices with room, and it is a smaller first download doing it: 635 MB measured off IFM\u2019s own repository listing at the quant it leads with, where the coder was about 700 MB.',
          'On a device that reports it cannot carry that download, the helper still falls to Falcon 3 1B, unchanged: 460 MB, and one of the three models here that somebody has actually seen run on real hardware. The new default has not been run here yet and its entry says so plainly \u2014 what was checked before the pin moved is that the file exists at the size claimed, and that the k2-horizon architecture is compiled into the WLlama builds this kitchen already ships, by reading those builds rather than trusting a model card. A pin aimed at weights a runtime cannot load is a mistake this kitchen made once already, for four releases.',
          'K2 Horizon is also a new model on the menu in its own right, between the Falcon and the Qwen 2.5 1.5B in the cost order, and one of the Recommended Models. Because it thinks in a tag spelling of its own \u2014 the ifm family, with fast and faster variants for its shorter efforts \u2014 the reasoning splitter and the scaffolding cleaner learned those spellings this release, longest first: the plain tag is a prefix of the fast ones, and reading a fast block as a plain one would swallow the answer it was thinking toward.'
        ]
      },
      {
        label: '\u{1F389} 2027 in the corner',
        items: [
          'The December countdown is gone, replaced by one that counts to the 1st of January 2027 in Sir Waffle\u2019s corner. It shows all year rather than only in its own month \u2014 \u201C2027 is in 300 days\u201D is an ordinary thing to know in March, where a Christmas claim that size read as a bug \u2014 it says so on the day, and it is gone on the 2nd instead of quietly counting down to a year its label does not name.',
          'And the context window control starts at 8,192 tokens now, double the 4,096 its On button filled in last release. The ceiling is unchanged at 16,384 and a device still gets its say through the same memory charge as before; what changed is only the number a first press puts on the slider, now a real raise over every window the engines ship with.'
        ]
      }
    ]
  },
  {
    version: '1.4.8.5',
    date: 'December 25, 2026',
    title: 'The kitchen reads maths, the question goes first, and the ceilings moved',
    groups: [
      {
        label: '\u2744\uFE0F A great deal more snow',
        items: [
          'It is Christmas Day, so the fifty-four flakes became two hundred and eight, in two depths: a far layer of small dim slow ones and a near layer of large bright ones that overtake them, with a third of the near flakes blurred so the field reads as distance rather than as size.',
          'And it lies along the floor of the kitchen now. Snow with nothing accumulating at the bottom is flakes rather than weather, so there are three drifts banked against the foot of the wall. They hang on the snow layer itself, which means both kitchens get them, nothing had to be added to the page, and a downloaded single utility can never be handed a bank of snow with no sky to go with it.',
          'What did not change: a device in Potato Mode never builds a single flake, and a visitor who asked for reduced motion sees no weather at all, drifts included. The season still ends when the calendar says it does.'
        ]
      },
      {
        label: '\u{1F522} The answer to a maths question is now an answer',
        items: [
          'Ask for the value of x and a model answers in LaTeX, because that is what its training data looks like, and until today the bubble printed the source of it: backslashes, braces, ampersands, and `\\[4pt]` sitting in the middle of your sentence. That was reported more than once and it was never fixed, which is a longer apology than the missing feature deserves.',
          'The bubble now draws the maths a chat model actually writes: fractions stacked with a rule between them, powers and subscripts, roots with an index, Greek letters, the operators (\u00D7 \u00F7 \u2264 \u2265 \u2248 \u221E), aligned working that keeps its columns, a cases brace, and a box drawn around the final answer. `\\(x\\)`, `$x$`, `\\[ \\]` and `$$ $$` are all read, including one that arrives in the middle of a line.',
          'It is the kitchen\u2019s own renderer, not a typesetting library. The obvious move was to vendor one, and it is roughly a quarter of a megabyte plus a font package that every visitor would download to render the rare reply containing maths \u2014 on a kitchen that runs offline on a phone, where the download size is measured in tests. A construct it genuinely does not know stays visible as the source it is, rather than disappearing.',
          'And a formula the reply budget cut in half still renders what arrived. Streaming is the normal case here, not the edge case: every paint of a partial answer runs through this code.'
        ]
      },
      {
        label: '\u{1F4DD} The message you just typed leads the turn',
        items: [
          'Reported twice, and the thinking fold is what proved it. Asked for a story about a robot, a small model opened its own reasoning with: the user says \u201CYou are Sir Waffle, a helper in bitesizedutil\u2026\u201D \u2014 it had read the system prompt as the request, answered that, and never mentioned the robot.',
          'So the turn is assembled the way a person reads it. Your current message comes first, under `Current Message:`, and everything older follows a rule that says `___________PREVIOUS MESSAGES________`. History under a heading that names it as history cannot be mistaken for an instruction, and the model no longer has to find the actual question at the end of everything.',
          'The older turns are not touched by default: what the model is shown is the transcript as it was typed. Shortening happens only when the history genuinely will not fit the context window, and then it is asked of the oldest thing that is in the way \u2014 an answer, not a question \u2014 which arrives as its opening, its conclusion, its code blocks dropped whole rather than cut in half, and a marker saying it was digested. A four-thousand-token reply three turns back is what this exists for; a message of yours is not.,',
          'That compression is what the model is shown, not what you keep. The transcript on screen and in storage still holds every word of every answer, because a story you asked for last week is yours to read in full, and quietly rewriting people\u2019s history is how a utility loses their trust.',
          'One arithmetic fix came out of the same investigation: when the prompt budget ran short, the code used to drop your newest message and send the rest. A model handed a personality and no question invents a question, and what it invents is its own description. The message you just typed is now the one thing that is never dropped.',
          'Correction, same day. The first build of this compressed by position and did not care whose words they were, so a five-line message \u2014 a function, and the question about it \u2014 reached the model as \u201Cuser: Here is my function: [compressed]\u201D. The code gone, the question gone, and a bracketed word the only evidence anything had been taken. That is not compression; it is the assistant answering a question nobody asked. And it was caught by a person noticing their own words were missing, not by anything in this repository\u2019s tests, which is the part worth sitting with. The fix is a rule rather than a ratio: something you typed is sent whole or it is not sent at all, the fact that it was dropped is counted, and shortening is only ever asked of an answer, and only when the window cannot hold it any other way.'
        ]
      },
      {
        label: '\u{1F50B} The ceilings, raised, and set where you can see them',
        items: [
          'An answer that stops in the middle of a code block, with the Copy and Save buttons stranded inside it, is what a limit looks like from the outside. The reply budget control in Settings now goes to 8,192 tokens instead of 1,024, and there is a second control beside it for the context window your prompt and reply share \u2014 up to 16,384, read by all three local engines so the control does something whichever model is running.',
          'A device still gets a say, and the control says so: the window is charged against memory before it is used, roughly a gigabyte per thousand tokens, a machine that declines to report its memory is assumed to hold four gigabytes rather than infinity, and it is never taken below the window the model already ran in. It is applied when a model is next loaded, which the hint tells you rather than leaving you to find out.',
          'The free hosted kitchen keeps its own, lower ceiling, because a long answer there is somebody else\u2019s queue as well as your wait. A key you pay for is not held to that number \u2014 it goes to 8,192, which is the difference between one ceiling per path and the cheapest path setting the price for all of them.',
          'Correction, same day: that second control could not be switched on. Pressing its Off button asked the settings panel for a starting value, and the context window had never been given one \u2014 so the press wrote nothing, the row drew itself as Off again, and the slider stayed out of reach however many times the button was tapped. The engine side was wired and tested; the button was not. It starts at 4,096 tokens now, the window the WebGL kitchen already loads with, which is a real raise over the other two kitchens\u2019 1,536 and 1,024. The part worth keeping: a control is three things \u2014 the toggle, the number, and the press that joins them \u2014 and until today nothing in this repository\u2019s tests ever pressed it. So the suite stayed green on a setting nobody could change, and the only test that could see it was a person clicking.',
        ]
      }
    ]
  },
  {
    version: '1.4.8.1',
    date: 'December 24, 2026',
    title: 'A model that thinks says what it thought, and the thinking survives a refresh',
    groups: [
      {
        label: '\u{1F9E0} A model that thinks says what it thought',
        items: [
          'Every engine in this kitchen could already tell that a reasoning model was reasoning. The GGUF reader counted the characters, the webgllm rung counted them too, and a turn that came back with 34 chunks and no reply at all was reported honestly as one that had thought and not answered. What none of them could do was show it, so a Qwen3 turn on a phone was an empty bubble for half a minute with a spinner in it, and the only cure this building had ever offered was to stop the model thinking.',
          'The fix is one splitter in waffle-persona.js, `splitReasoning`, which hands back the thinking, the answer, and whether the block is still open. It runs on the accumulated text in every way of answering: the two in-browser engines, the webgllm rung, the local server, the server path, and a key of your own. Both tag spellings are read — the short one Qwen3 writes and the longer one Claude and several relays write — because a tag this kitchen does not know is a tag that ends up on your screen, which is the difference between a fold you can open and raw markup in your reply.',
          'What arrives is a fold inside the bubble, open while the thinking is still coming and closed once the answer lands, so the wait has something honest in it and the answer is still the thing you read first. It is not saved: reasoning runs to thousands of characters a turn, the thread store is this browser\u2019s own disk, and the reply is the part worth the bytes. And thinking counts as life to the watchdog, which is the same failure seen from the other end — a model that reasons for forty seconds before its first word was, until now, a model that got killed for stalling.',
          'The suppression is gone rather than parked as an option. The soft switch that both browser paths and the server used to append to your message is no longer appended anywhere, and the message list every engine receives is the one you typed. The switch still works if you type it yourself: `/no_think` on a Qwen turn asks its chat template to skip the thinking and stops the readers looking for it. What changed is whose choice it is.',
          'Nothing is asked of a provider you pay. The key door sends exactly your text and requests no reasoning budget, because somebody else\u2019s bill is not this kitchen\u2019s to spend; what it does is read whatever comes back, in either of the two shapes a provider uses. A provider that thought and never answered now says that, and says the thinking is on screen above the sentence, instead of claiming this kitchen had nowhere to put it.'
        ]
      },
      {
        label: '\u{1F501} And it is still there when you come back',
        items: [
          'The first build of this wrote the thread without its thinking, on the argument that a model\u2019s working is not worth the bytes. That was wrong in the only way a reload finds: the fold vanished with the tab, so the conversation kept an answer whose reasoning nobody could read again. The working is the half that explains a long wait, which is the reason to show it in the first place.',
          'A saved thread keeps it now, trimmed to four thousand characters so a model that rambles cannot be the reason a visitor\u2019s conversations stop saving. The store already falls back to dropping photos before it gives up on a write, and that path is unchanged: the cap is set so the fallback is rarely what does the saving.',
          'The trim happens on the way to the store and nowhere else, so the live bubble still holds the whole thought. Reading a saved conversation back shows the same fold it showed while it was being written, collapsed, with the reply on top of it.',
          'One thing this does not do: an exported chat file is still the conversation as it was answered. The reasoning of a turn a week old is the model\u2019s working, not yours, and `waffle-chat-export.js` has never claimed otherwise.'
        ]
      },
      {
        label: '\u{1F4DD} Why this is 1.4.8.1 and not another edit to 1.4.8',
        items: [
          'The reasoning display arrived inside 1.4.8, in the same commit as a whole layout skin that switched itself on by default. The skin broke the shelf, and the only way to take the skin back quickly enough was to revert the commit, which took the thinking with it. Two features that shipped as one were reverted as one; landing the surviving half as its own release is the same decision made the other way, and this entry is where that is written down rather than left in a commit message.',
          'It is not folded back into 1.4.8 because that number has been on a live page and reported back by a person using it. A version somebody quotes in a bug report has to mean one body of code, and 1.4.8 has now meant two.',
          'The counter of test builds behind the door stays where 1.4.7.7 left it, for the fourth release running: a fold in a bubble, an engine both kitchens already run and a field in a thread store neither kitchen shares with a server is shared code, and shared code is not a new instance of the build behind the door.'
        ]
      }
      ,
      {
        label: '\u{1F9ED} A name selects a keyword, never what you see',
        items: [
          'Reported the day this shipped: thinking appeared for Qwen 3 0.6B and not for `bartowski/Reasoning-0.5b-GGUF`. The cause was a regular expression on a repository name, `/qwen3/i`, and the same predicate that asked it also decided whether the readers looked for reasoning at all. A reasoner with a name the kitchen had not been told about streamed its working past code that had been instructed not to notice.',
          'That is the shape of a bug this repository has now been told about twice, and the name is not the fix. The look is unconditional: every engine splits the reasoning tags out of what it is given and forwards whatever reasoning field arrives, whoever the model is called. A model that does not think produces nothing to show and the fold is simply not drawn, which is the same result the gate was trying to buy at the cost of hiding every model it did not recognise.',
          'What the name still decides is one keyword in one call: whether to offer `enable_thinking` to a chat template that is known to read it. The predicate is renamed to say so — `templateOffersThinkingSwitch`, from `modelThinksByDefault` — because the old name described a fact about models that nobody in this file can know, and a function called that gets asked the old question by whoever reads it next.',
          'The cost of getting the keyword wrong is a template ignoring an argument. The cost of getting a capability question wrong from a name is a feature that works on the model everybody starts with and silently does not work on the one you chose by hand, which is the failure that was reported.'
        ]
      },
    ]
  },
  {
    version: '1.4.8',
    date: 'December 23, 2026',
    title: 'Your own key sees the photo, and the kitchen starts a third smaller',
    groups: [
      {
        label: '🔑 A photo used to take your own key off the chain',
        items: [
          'Save a key of your own and send an image, and the kitchen did not ask it. The chain read: if the turn carries images, no key — so every image turn, for everybody, went to this device instead, where the only way to look at a photo was to fetch a vision model, 505 MB of weights with a 1057 MB projector beside them. That was the download 1.4.7.7 stopped choosing for you, and it was still happening to anybody who had pasted a key in.',
          'The reason written beside the gate was true about the request and wrong about the fix. The request carried text only, so a provider that could see the picture would have been shown nothing and described nothing confidently — and the answer to that was to put the picture in the request, which both wire formats have had a field for all along, not to take the key off the chain.',
          'The photo travels now, in the shape each format wants: whole, as a data URL inside an image_url block on the OpenAI wire, and split into base64 and a media type inside a source block on the Anthropic one. It goes on the newest thing you said and on nothing earlier, because re-sending every photo in the history with every reply is a body a provider bills and rejects on size.',
          'A provider whose model cannot see says so in its own error, and that is now its own class of failure with its own hint rather than an unknown with the words printed underneath it. Being told that one cannot see is a worse answer than the photo described, and a far better one than never asking — which is the trade this release makes deliberately, because the kitchen cannot know which keys see.'
        ]
      },
      {
        label: '📮 And a failure you can report from where you read it',
        items: [
          'When nothing on the chain can look at a photo, the reply carries a Report a bug link. It is built the way every other door in the kitchen is built and pre-filled with the browser, the release and which kitchen this is, and nothing you typed anywhere travels with it: not the chat, not a key, not the contents of a file.',
          'The failure also notes itself for the report button in the model panel, which it never did for a photo — an image turn threw before reaching either of the two call sites that feed it, so the button went on reporting whichever model happened to be selected rather than the one that had just failed.',
          'The message names what was tried, each attempt by the label it ran under, rather than hardcoding two model names. A key can be in that chain now, and a hardcoded pair would have left it out of the sentence about its own failure — the same mistake as a hardcoded model id one level down, which is what the last release removed.'
        ]
      },
      {
        label: '🪟 The Windows app kept nothing between launches',
        items: [
          'The wrapper holds no kitchen. It opens a window on the hosted site, so everything the app needs to start is fetched, and it was running on Qt\'s default profile with no path of its own for the HTTP cache or for the storage behind the page. A launch was a cold one, and the settings, the saved threads, the pasted keys and the service worker\'s own copy of the kitchen had nowhere to persist.',
          'It makes a named profile now, with two folders of its own under %LOCALAPPDATA% — cache on disk rather than in memory, storage beside it, cookies forced persistent rather than session-only. A second launch revalidates a bundle it already has instead of downloading it again, and the kitchen remembers what you set in it.',
          'The update check waits for the first paint. It used to start in the window\'s constructor, which meant one HTTPS request to the releases API running while the page itself was still being fetched: two requests down the same connection, on the machine that is waiting, at the moment the wait is being felt. It is asked once per run, because the signal also fires for a failed load and for every navigation after it.',
          'What that is worth in seconds has not been measured, and cannot be here: no Windows machine exists within reach of this repository. Nor does the change reach anybody yet — the published app was built from the wrapper as it was, and the source changed in this release, so it arrives with the next desktop build rather than with this one.'
        ]
      },
      {
        label: '⚡ A third less to parse before the kitchen can paint',
        items: [
          'The entry chunk was 1,469,838 bytes and is 980,479 — 33.3% smaller, measured on the build, in the bytes a visitor downloads rather than the characters in the file, which is a smaller number and was quoted here first by mistake. The whole difference is one thing: the release notes, which three modules on the boot path imported statically, each of them for one function whose entire answer is a string of a handful of characters. They are a chunk of their own now, and nothing on the boot path asks for it.',
          'A static import does not care how little of a module you asked for; it puts the module in the chunk. So every launch of the kitchen downloaded and parsed every release note ever written before it could draw a single tile — and the Windows app paid that over the network, because it carries no kitchen of its own.',
          'The version lives in app-version.js now, which is 15,345 bytes, and the notes load when somebody presses What\'s New. changelog.js still exports everything it ever did, so no caller and no test that read the version from there had to move, and the entry chunk in the built site no longer mentions a single release note.',
          'Every tool mounter is still a static import, and a test says so by name. Deferring one of those would trade a visible wait — a cupboard that opens after a fetch — for an invisible one, which is the opposite of the trade this is. The one thing loaded on demand is a window of prose nobody has opened yet.'
        ]
      },
      {
        label: '⚖️ What deliberately did not change',
        items: [
          'A photo is still never handed to a model on this device that cannot see it, and a text-only model is still not offered the turn, so nothing describes a picture it was never shown. A key of your own is not that case: it is shown the picture, and it answers or it says it cannot.',
          'The photo that travels is the same 448 px JPEG the on-device engines get. That is small enough for a WASM heap and it is also less detail than a provider\'s own model could use, and sending a second larger copy would be a change to what an attachment is rather than to where it goes — so it is written down here instead of quietly left alone.',
          'The vision chain is still not rearranged by the runtime fallback preference. Trying a different engine first must never become answering about a photo you were not given, and a key joining the front of the chain is not that: the key is handed the picture.'
        ]
      }
    ]
  },
  {
    version: '1.4.7.7',
    date: 'December 23, 2026',
    title: 'The model you chose is the model that looks at the photo',
    groups: [
      {
        label: '📷 A photo downloaded a model nobody chose',
        items: [
          'Send an image and the kitchen downloaded MiniCPM-V 4.6 — 505 MB of weights with a 1057 MB projector beside them — even when the model already on screen could look at the photo itself. On a phone that is a gigabyte and a half fetched to answer a question the model you picked had been picked to answer, and then answered by a different model than the one named above the reply.',
          'Qwen 3.5 0.8B encodes image pixels on its own; that is what the multimodal half of it is for. It was chosen, it could see, and the chain never asked it. A chosen model reaches the screen from a stored preference or from a search rather than only from the menu, so this was reachable by anybody who had picked it once and kept using it.',
          'Nothing was wrong with the answer, which is why it survived: the photo was seen and described correctly, by the other model. What was wrong was the download, the wait, and a screen that said one model was answering while a second one did the work.'
        ]
      },
      {
        label: '🔧 The chain named its own vision model',
        items: [
          'The routing read: if the turn carries images, find the entry in the table that declares a projector, try it on the GPU and then the CPU, and try the ONNX vision model behind it. Every word of that was correct and none of it mentioned the visitor. The model on screen was not an input to the decision, so no choice of model could change the outcome.',
          'The order now comes from one function that asks the table what the chosen model can do. If it can see, it is tried first, through whichever of the two engines carries its way of seeing. The other way of seeing stays behind it rather than being dropped, so a projector that fails to load or an ONNX build that will not fit still leaves the photo somewhere it can be looked at — the second engine now costs nothing unless the first one fails.',
          'What a model can do is read off its entry rather than off a roster of ids: a projector file beside the weights for one path, and the loader that encodes pixels for the other. There are exactly two such models in a table of eighteen, and a second list naming them would be a second chance for the list and the table to disagree.',
          'Reading it off the entry has a consequence worth naming. A model found by search that carries its own projector is now seen as able to look at a photo and is tried first, without anybody having added it to anything. That was not the reported bug and it was not the reason for the shape of the fix, but it is what the shape of the fix buys.'
        ]
      },
      {
        label: '⚖️ What deliberately did not change',
        items: [
          'A photo is still never handed to a model that cannot see it. That is the invariant the old block was written around and the new one is written around too, because a photo sent to a blind model does not fail — it produces a fluent description of nothing, which is the worst available outcome and the reason the routing was strict in the first place.',
          'Choose a model that cannot see and the order is exactly what it was before this release: the projector model on the GPU and then the CPU, with the ONNX path behind it. The fix changes who goes first when the chosen model can see, and nothing else.',
          'The vision chain is still not rearranged by the runtime fallback preference. A preference is an answer to "try a different engine first", and it must never become "answer about a photo you were not given" — so the chain keeps its own order and the steps are still named, so the log reads the same whichever way it ran.',
          'Text files were never affected and still are not. A document arrives as extracted text in the prompt, not as pixels, so it does not enter this routing at all: only an attachment the kitchen read as an image does.'
        ]
      },
      {
        label: '🧪 Tested by asking rather than by reading source',
        items: [
          'The test that covered this routing pinned its source shape — two calls with a named model in them — so it could only ever agree with whatever the chain did. It passed for as long as the bug shipped, because the bug was in the shape it was pinning. A pin on how code is written cannot notice that the code answers the wrong question.',
          'The order is now a pure function taking the table as an argument, which is what makes it drivable: the chain that calls it sits inside a function that awaits device detection and cannot be run in a test, so the decision had to be lifted out of it to be checked at all.',
          'Driven cases: the reported bug with the ONNX vision model chosen, the projector model chosen, every blind model in the table, nothing chosen at all, and a searched model carrying its own projector. For each one, three things are asserted — that no route hands the photo to a model the table says cannot see, that no route is tried twice, and that both ways of seeing are still there to fall back on.',
          'The second of those is the quiet one. A duplicate route is a second download of weights that are already on the device, or a second failure of the same kind reported as progress, and neither shows up in an answer that looks fine.'
        ]
      }
    ]
  },
  {
    version: '1.4.7.6',
    date: 'December 23, 2026',
    title: 'The doors are in the nav, and nothing is at the bottom',
    groups: [
      {
        label: '🚪 Out of Settings, into the nav',
        items: [
          'Two of the three doors out of the kitchen — a utility you want, and something that is broken — were a row in Settings for one release. They are a button in the nav now, between What\u2019s New and Settings, opening a window that holds all three. The third door, for a game, keeps its own place in the arcade and is dealt with below.',
          'This repository had already written the rule down. When the Windows download went into the nav at 1.4.6.5, the comment beside it said why: a download nobody finds is no good, and a settings row is where things go to be forgotten. The same reasoning applies to a bug report with more force, because the person who needs it is having a worse minute than the person who wanted a download.',
          'Settings is for configuring the kitchen you are standing in — sound, language, mood, which model runs and how hard it is allowed to work. Telling somebody something configures nothing, and it does not belong in a list of toggles however tidily it fits between two of them. It went there because Settings was the largest container with room, which is not a reason.',
          'The argument that settled it is about the moment the button is needed rather than about tidiness: a person who has just hit a bug is not going to open a modal of toggles and scroll it to find the one row that gets them out. They are looking at whatever broke, and the way out should be where they are already looking, which is the top of the screen.'
        ]
      },
      {
        label: '🕹 Out of the footer, into the top bar',
        items: [
          'The suggest-a-game link sat in the arcade footer, beside the credits, which put the one thing a cabinet cannot do for itself below seventy-five cartridges. It can show every game it has and it cannot want another one, so the door for wanting one is now in the top bar beside Surprise Game, where the shelf is being looked at rather than after it has been scrolled past.',
          'The footer keeps the credits and nothing else. Attribution is what you read after browsing rather than something you need before it, so it stays where it always was — moving it up would have been the same mistake in the other direction.',
          'The play-history row stays at the bottom as well, and that is not the same mistake. It describes what the shelf does with your stars and play counts, it is the end of the content it describes, and the thing being disclosed happens on the shelf above it. A note at the bottom of the thing it explains is where a note belongs; a way out of the room is not.',
          'The distinction worth keeping is between something you read after and something you go looking for. Both were at the bottom, and only one of them should have been.'
        ]
      },
      {
        label: '✉️ What the window is',
        items: [
          'Its own module, shaped like the Windows app window beside it: the same overlay and card classes, the same click-on-the-dark-to-close, the same pop on the way out, and the same division of labour in which the module owns the markup and the shell only draws it. A third window added later has something to copy rather than something to invent.',
          'The three doors are data before they are markup — a kind, a name, the sentence that decides whether the suggestion can be built at all, and the button. Data because a test can then read what a visitor is being offered without parsing HTML for it, and because the copy for all three lives in one place instead of interleaved with class names.',
          'Each door opens its own form with what it costs to say yes written above the button: the game door says the shelf is offline single files with no server and nothing fetched at runtime, the utility door says everything runs in your browser and a cupboard has to exist for it, and the bug door asks for the exact words on screen because a description arrives as a story and a paste arrives as the error.',
          'The two lines about what travels sit above the doors and not below them, because a promise under three buttons is a promise nobody reads. They say what each door carries — your browser, this kitchen, this release — and what none of them carries: not a chat message, not a key of your own, not the contents of a file, not what you played. The device line is left blank for you rather than guessed from a user agent.',
          'Clicking a door leaves the window open. A door opens in a new tab and the tab does the work, so somebody who comes back finds the other two where they left them instead of finding the window closed on them mid-thought.'
        ]
      },
      {
        label: '🧪 Pinned so it cannot quietly move back',
        items: [
          'The tests assert order and absence rather than existence, because a thing moved back to the bottom looks identical to a thing that was never moved if all you check is that it is there. The Settings row, the utility button in it and the bug button in it are each asserted *gone* by id, and the shell is asserted to build no feedback URL of its own.',
          'The order claims are document order, not source order: the promise above the doors, the doors the last element in the window, the top bar drawn before the shelf and the shelf before the footer. A fourth row appended after the doors is a failing test, which is exactly how the row in Settings and the link in the footer got to where they were.',
          'The nav region between What\u2019s New and the Windows app is scanned for a build conditional, so the button cannot be quietly gated to one kitchen by somebody tidying the nav. Both kitchens get it, because a bug is not a build-specific event.',
          'The icon is drawn for it rather than borrowed: an envelope in the house style at the house size, on the same paper and ink weight as the scroll beside it, and a test checks it is not the fallback icon wearing a new name — which is what an unrecognised icon name silently becomes in this kitchen.'
        ]
      }
    ]
  },
  {
    version: '1.4.7.5',
    date: 'December 22, 2026',
    title: 'Three more ways to tell somebody something',
    groups: [
      {
        label: '📮 Three new ways to say something',
        items: [
          'The kitchen could already tell you what it was doing, and it could already tell somebody about a model that did not work. It had no way for you to tell it anything else. There are three more doors now — a game you want, a utility you want, and something that is broken — which with the two model forms makes five issue forms waiting at the other end.',
          'Three forms rather than one because the questions differ, and one form asking all three sets gets a third of each answered. A game suggestion has a licence and a touchscreen answer and nowhere to put steps to reproduce; a bug report has steps to reproduce and no licence to declare. The two model forms already worked this way for the same reason, and this follows them.',
          'Each one opens with what it costs to say yes. The game form says up front that the shelf is offline single files with no server, no login and nothing fetched from another origin at runtime, because that constraint is the first thing a suggestion runs into and it is kinder to read it before writing than after. The utility form says everything runs in your browser with no backend to do work in, and asks which cupboard the thing belongs on.',
          'Asking which cupboard is not tidiness. A cupboard answers "what kind of utility is this?", and the one experiment this kitchen tried and then deleted failed three times over for exactly that reason: it was not a utility, so there was no cupboard to put it on. The form also asks separately whether the thing needs an AI model to work, because one that does inherits every warning the AI panel already carries and answers at whatever speed this device can manage.'
        ]
      },
      {
        label: '🔗 The buttons, and what they carry',
        items: [
          'A "Suggest a game" button sits in the arcade cabinet beside the credits link, where the games already are rather than in a page about them. "Suggest a utility" and "Report a bug" sit in Settings under their own heading. All three open in a new tab and hand that tab no reference back to this one.',
          'Each button fills in what the screen already knows and nothing else: which form, a title, the labels it should arrive with, your browser\u2019s own name and version, and which kitchen and which release travelling as one field. Those are the facts worth having and the ones a phone makes hard to look up. The device line is left for you, because a guess built out of a user agent would be a measurement wearing a costume — the pill that names your adapter properly is under Device details, and the forms say so.',
          'Nothing you typed anywhere else travels. Not a chat message, not a key of your own, not the contents of a file, not what you played in the arcade. This is not a sentence printed beside a button and left at that: the URL builder sets six parameters and a test asserts the exact six, so a seventh is a failing test rather than a leak. A URL goes through a browser history, a proxy and a public issue tracker, and none of those is a place to put somebody\u2019s work.',
          'The bug button\u2019s tooltip names the on-screen log, but only where one exists — the line reads "on the backup kitchen", and on this page there is no log button to point at. That is deliberate rather than a hedge: the interesting line in a failure is usually the last one, and a form that asks for a description gets a story while a form that asks for a paste gets the error. Where a build does carry the log, the button that puts its last eighty lines on the clipboard is named so the story arrives with the error in it.'
        ]
      },
      {
        label: '🏷 Two labels, and a form that is checked',
        items: [
          'Two new labels — one for a game asked for, one for a utility asked for — so a list of suggestions can be read without opening it. They were created on the repository before the forms named them, because a form that names a label which does not exist arrives with that label silently dropped, which is the same as arriving where nobody can find it.',
          'The five forms have no parser in this repository and adding one to check five files is a dependency for a lint, so they are checked as text against the shapes an issue form actually needs: a top-level name, description, labels and body; every field carrying a label, because a field without one renders nothing; a dropdown carrying options, because one without them renders an empty box; no repeated field id, because two fields sharing one means the second silently never arrives; no tabs; and no line indented an odd number of spaces, which is the way a form breaks that no key check catches.',
          'One more check keeps two copies of the same fact honest. Each form declares its labels in its own front matter and the module that builds the URL declares them too, and only the module\u2019s copy reaches GitHub — so a drift means reports arriving unlabelled. A test reads both and compares, and a second test compares every label named anywhere against the set that exists.'
        ]
      },
      {
        label: '🧪 A title that did not fit its own limit',
        items: [
          'Writing the new doors broke one of the old ones, and the break was worth having. Both build a prefilled title and both were clipping it with a helper meant for a body field: it cuts at a word boundary and then appends fifty-six characters saying it did. For a paragraph that is the right trade, because the sentence explaining the cut is worth more than the few characters it overshoots by. For a title it is not, and what it did was quieter than an overshoot and worse.',
          'Measured rather than reasoned about: a 159-character title went in and an 87-character one came out, reading "Image model does not work here:" followed by the cut notice — under its bound, and naming no model at all. The retreat to a word boundary is a retreat to the last space, and in a title the last space before a repository id is the one that separates the id from the sentence, so the whole subject left and the stem stayed. A title whose job is to be readable in a list of thirty was arriving as thirty identical ones.',
          'The helper can also pass the bound it is given, but only when there is no whitespace anywhere to retreat to: three hundred characters of one token comes back at 195 against a limit of 140. A title never reaches that regime, because it always starts with a stem and a space — which is exactly why the failure that did happen was the invisible one. Two wrong answers from one helper, and the loud one was not the one this code could produce.',
          'Titles are now cut hard, at a word boundary where one sits far enough in to be worth retreating to and mid-token where none does, and the result cannot pass the limit it was given. A long repository id keeps enough of itself to be recognised, and the cut is marked at the end rather than explained in a sentence that costs more than the field can spare. Body fields keep the old helper and the old behaviour, unchanged.',
          'The assertion that should have caught this was already in the suite and passed throughout: it fed in a sixty-two-character repository id, which makes a ninety-five-character title, and ninety-five is under one hundred and forty — so the clipping code never ran. A bound test that does not reach the bound is a test agreeing with itself. The new ones reach it, on five shapes of input across three limits, including the one with no spaces in it and the real shape of words followed by one long token.'
        ]
      }
    ]
  },
  {
    version: '1.4.7.1',
    date: 'December 22, 2026',
    title: 'The model you search for is the model that loads',
    groups: [
      {
        label: '🔎 One bug, and it was the whole feature',
        items: [
          'The search that replaced the model menu in 1.4.7 let anybody choose a model from Hugging Face, and it did every part of that job correctly except the last one. The pick was stored, the pick was selected, and the badge in the chat named the pick — then the turn loaded Qwen 2.5 1.5B, every time, whatever had been chosen. A feature that offers the whole of Hugging Face and runs one model is worse than the menu of twelve it replaced, because that menu at least said what it had.',
          'The cause is one lookup. The function that builds the ladder of runtimes to try resolves the chosen model against the shipped table of eighteen entries. A model that came out of the search is not in that table — it is a repository id in this browser’s storage, built into a row on the way in — so the lookup missed, and a miss fell through to the first row of the table. The first row is Qwen 2.5 1.5B.',
          'Nothing threw, which is why it survived a release. A substitution that raises an error gets fixed the day it happens; a substitution that answers looks like the feature working, and the only thing on screen disagreeing with it was a badge nobody thinks to distrust. The row it landed on is also the one this kitchen can serve from its own disk, so the turn went straight to that file and the model somebody had picked was never tried at all.',
          'The lookup reads the stored model now, and the order is the fix: the table first, so every shipped entry resolves exactly as it did, then the model from the search, then the first row as a last resort for an id nothing else recognises. The middle rung is the only one that can ever answer for a searched model, because the table cannot contain one.',
          'The menu was deliberately not made the list this lookup reads. A caller can ask for a shipped model by name that is on no menu at all — the error helper in CodeHub does exactly that, and one entry in the table carries an “off the menu” badge to say so — and resolving those against the offered list would trade them for the first row too. That is the same bug arriving from the other direction, so the table keeps answering for every id it has.'
        ]
      },
      {
        label: '🪜 The two names you may still see, and why they are correct now',
        items: [
          'Qwen 2.5 1.5B and Qwen 3 0.6B are still in the ladder, deliberately, and both now sit behind the model that was chosen rather than in front of it. The first is the rung a deploy holding its own copy of a model on disk can answer from once every runtime in the browser has failed. The second is the safety net: the smallest thing here that a real device is known to have run. A turn that reaches either has already tried the pick, and the status line said so.',
          'What changed is which rung comes first. A searched model now runs on the engine that takes any published GGUF — on the GPU when this device has one that can hold the weights, on the CPU when it cannot — and only then falls back. Each rung is named on screen as it is tried, so the order is something a visitor can watch rather than a claim these notes make.',
          'The image half of the search was never affected, and it is worth saying why instead of leaving it implied: an image pick stores a repository id and the drawing engine streams from it directly, with no table of shipped entries standing in between. There was no second lookup to miss.'
        ]
      },
      {
        label: '🧪 Three tests, two of which were agreeing with themselves',
        items: [
          'The test that should have caught this pinned the helper that reads the current model in order to display it, and never pinned the function that runs it. Both are pinned now, and the second is pinned as an order rather than as a line of source: the table, then the stored model, then the first row, with the reason written beside it.',
          'That pin had named the whole expression as one literal string, which is why a correct fix broke it. A pin that fails while the behaviour it protects is untouched teaches the next person to relax it rather than read it, so it asserts the two facts that matter instead — that the table is consulted first, and that no list of offered models appears anywhere in the resolution.',
          'A neighbouring assertion compared a model’s id against a list of model rows, which can never be equal, so it passed whatever the data said. It had been reporting that neither of the two models the CodeHub error helper runs on is offered anywhere, and one of them has been on the menu the whole time. It compares ids now, and says which of the two is really the case the pin exists for.',
          'The bug was reproduced before the fix and again after it, by running the real entry point against a stubbed network and reading which model each rung named. Before: four rungs, and the first three all said Qwen 2.5 1.5B while the stored selection correctly said otherwise. After: the first rung is the model that was searched for.'
        ]
      }
    ]
  },
  {
    version: '1.4.7',
    date: 'December 22, 2026',
    title: 'The fifth tower game is in the cabinet, and the model menu is a search in Waffle AI now',
    groups: [
      {
        label: '🪶 Big Flappy Tower VS Tiny Square',
        items: [
          'The cabinet had four of the five tower games and this one could not be found anywhere: the page for the free game in that series is a different title and asks for a purchase before it hands over a key, no repository had this one with a licence attached, and three archives that matched its filename turned out to be advertising pages wearing the name of a game. It is here now, as the seventy-fifth.',
          'It is one HTML file of 20.88 MB. The whole Construct 3 export — 160 assets across media, images, scripts, fonts and icons, 21 MB before packing — is deflated, base64-encoded into a single literal, and unpacked in memory by a compression library when the game boots. That is the harness the other tower games already use, so this one runs from a file on disk with no server, no network, and nothing fetched from another origin while it plays.',
          'The new mechanic is the one the title names: a triple air-hop, flapping through puzzles the earlier games asked you to jump, in one continuous level, to rescue a pineapple. Keyboard, mouse and touch, listed in that order because the arcade controls are the ones the game was built for.'
        ]
      },
      {
        label: '🔎 AI models: the menu is gone, and the search is in Waffle AI',
        items: [
          'There is no model picker any more. The grid of pills in Settings is gone, and what replaces it is a search inside Waffle AI: the 🤖 button in the header opens it, and Settings keeps two doors into it rather than a second copy of it, because the moment somebody needs a different model is the moment this kitchen failed to answer, and that moment happens in the chat window and not on a settings page.',
          'The search asks Hugging Face for AI text models and AI image models, one kind at a time, most-downloaded first, and for nothing else. A repository has to publish GGUF and not safetensors to be listed: a repository tagged as having a GGUF often carries the safetensors original beside it, and a loader pointed at a repository holding two formats has to guess which file it wants. An empty box lists what the host has most, which is the answer to \u201cwhat can I run?\u201d for somebody who does not know a model name yet.',
          'It is not capped. The first version of this card listed at most twenty-four models, which quietly turned a search into a browse through the twenty-four most-downloaded ones; this one asks the host for a page of a hundred and offers a More results button that follows the cursor the host sends in its Link header. A model published last week is reachable without anybody here editing a table first, and the list ends when the host runs out rather than at a number.',
          'Qwen 3 0.6B is the default model, and choosing anything else is a search away. It is the model this repository has watched answer on real hardware \u2014 the only real device log this kitchen has ever been given \u2014 and at four bit it is 385 MB, inside the ceiling a deploy applies to one model. What that same log says is that a reply can come back empty: it is a reasoning model, its thinking arrives in a field the stream reader counts and does not show, and that is how one turn came back with 34 chunks and no reply characters at all. The server path has asked this model not to think for some time; the browser path asks it too now, through the same soft switch, and a visitor who types /think keeps the thinking they asked for. The deploy moved with the default as well: its budget was set to exactly the size of the model that used to be the default, so a 385 MB default would have left a site shipping no model at all and a first turn reaching somebody else\u2019s server. It budgets 400 MB now, and fetches the default first and then the smallest that fit, because the budget takes models in the order it is given and cheapest-first was quietly a way to leave out the model everybody meets.',
          'Image models are pickable, which is the reason the search lists them at all. A row can be chosen, its repository id saved in this browser, and the engine that is resident dropped, so the next picture is drawn by the weights that were just picked. The honest half of that: this kitchen\u2019s engine is one port of FLUX.2 Klein 4B streaming weights from a base address, so a repository laid out differently fails at load. Every image row says it is unverified here, and the warning on a model too big to draw names the four billion parameters this engine was verified at rather than a number invented for the row.',
          'Image generation is no longer switched off for everybody. It was paused in a release where the reason was true \u2014 the engine needs WebGPU and has no fallback \u2014 and the shape was wrong, because a switch flipped for everybody tells every browser that could always draw that it cannot. The gate is the device now: a browser with no WebGPU gets one sentence saying what is missing, that there is no smaller or slower path behind it, and that the button stays where it is. A browser with WebGPU gets a picture.',
          'A model that does not work has a button. It opens a GitHub issue form with the model, the exact words on screen, the device pill this window drew, the browser\u2019s own name and version, and which kitchen and release this is already filled in \u2014 and never a message from the chat, never a key, never anything typed into a field, because a URL goes through browser history, a proxy and a public issue tracker. There are two forms rather than one, since a text model that fails has a quant and a runtime chain behind it and an image model has an adapter and a weight stream, and one form asking both sets of questions gets half of each answered. The reason it exists is arithmetic: the more people who use this, the more of these arrive, and a model nobody has reported failing is a model this repository goes on believing in.',
          'Two limits are stated on every row rather than left to be discovered. A size in that list is read off the name a repository was published under \u2014 Llama-3.2-1B reads one, and a name with no scale in it reads nothing at all and is labelled \u201csize unknown until it loads\u201d rather than being given a number \u2014 because the list endpoint does not return bytes, and pricing a page of a hundred repositories before anybody has read one is a hundred requests in exchange for a guess. The measured size arrives when the loader picks a file, which is where the refusal lives anyway.',
          'And a search from inside a page can be refused before any code sees a status: CORS, a privacy extension, a firewall, a network that blocks the host, and no network at all arrive as the same thrown fetch and cannot be told apart from here. The card prints that sentence rather than an empty list, because \u201cnothing matched\u201d and \u201cthe host could not be reached\u201d send a person looking in two different directions, and only one of them is a reason to try another word.'
        ]
      },
      {
        label: '⚡ The loader asks for more, and gives it back when it cannot have it',
        items: [
          'The bigger prompt batch is on for everybody and there is no button for it. It was a switch in the Backup Kitchen\u2019s settings labelled experimental, it shipped off, and what that meant in practice was that almost nobody knew it existed while every device that could have taken it went without: a bigger batch is fewer passes over a long prompt, so the first token of that prompt arrives sooner. The setting is gone, the row that held it is gone, and the preference it was stored under is no longer read.',
          'The reason it was a switch was the cost, and the cost is real: four times the batch is a bigger working set inside the same WebAssembly heap, and a heap that cannot hold it fails the load rather than slowing down. So the number is not what makes this safe \u2014 the retry is. A load that fails in a way that reads as the heap not fitting is attempted again in the same turn with the batch the loader ships with, 256 tokens a pass on WebGPU and 128 on the CPU, and the notice says so out loud. Nobody is asked a question, and nobody loses a turn to a speed setting they never saw.',
          'Battery is not a reason to hold this back. The kitchen has never read a battery API and does not start now; what it does read is whether the load worked. A phone that is plugged in, a laptop, a desktop and a tablet with thermal headroom are most of the people here, and none of them asked to be throttled \u2014 so the throttle is gone and the recovery stays.',
          'The context window is deliberately not part of any of this. The batch is how many prompt tokens are read in one pass; the window is how much conversation fits at all, and the window is the number every fit check in the loader budgets against. Raising the batch changes how fast a prompt is read, and raising the window would quietly invalidate every check that says a prompt and its reply still fit.'
        ]
      },
      {
        label: '📴 Fetched once, and then no connection needed',
        items: [
          'CodeHub’s runtimes are fetched once and then work offline. The heavy ones were exactly the ones that could never be kept: the rule that stops a first visit from downloading hundreds of megabytes refuses anything ending in .wasm and anything over eight megabytes, which is PHP, jq, SQLite and Pyodide — so a cupboard that had run SQLite a hundred times still needed a connection for the hundred-and-first, and a tunnel turned every heavy language into a missing file.',
          'They have a cache of their own now. The stored copy is served first, refreshed in the background once it is more than a week old, kept across deploys rather than thrown away with the build that made it, and not stored at all when the device says there is no room for it. A run that has never been made still needs the network: the point was always the second one.',
          'Nothing is precached, so a first visit is no heavier than it was. A worker that fetched everything on arrival would be worse than no worker at all, because what it buys is a cupboard that cannot start a runtime for the first minute of every visit, on a connection nobody asked it to use.',
          'The offline half has not been witnessed. It is pinned here by evaluating the worker’s own source against a stubbed cache, network and quota — eleven tests, and nine mutations of the worker that each have to break one of them — which is a real test of the rules and no test at all of a device on a train. The browser suite that drives this worker for real runs in the deploy rather than here.',
        ]
      },
      {
        label: '💾 A conversation you can keep',
        items: [
          'Waffle AI can save the conversation as one HTML file. It carries no script of any kind, so it cannot fetch anything or phone home, and it carries no key: the one answering stays in this browser’s storage, and what is written down is the label the chat was already showing. Pictures are named where they were drawn rather than embedded, and the markdown is kept as it was written instead of rendered, because a file that renders your words has to run something to do it.',
          'It saves the conversation rather than the kitchen, and that is the honest half of the feature. A downloaded copy of Waffle AI is the case the download already warns about: everything it runs is fetched at the moment it is used, and a file opened from a memory stick has no origin to fetch any of it from. A transcript needs no runtime at all, so it works the first time, on every device, with nothing installed.',
          'If a key was typed into the conversation it stays in the file exactly as it was typed, because quietly editing somebody’s words is worse than keeping them — and the file says so at the top, in the list of what it is not, rather than leaving it to be found by whoever reads it next.',
          'The button is hidden until there is something to save, and a refusal is a sentence rather than an empty file. The download goes through the same function every utility’s one-file button uses, so there is one implementation of make a blob, click an anchor and give the URL back rather than two that can drift — and the leak that implementation was fixed for stays fixed here.',
        ]
      },
      {
        label: '🧰 The shelf says who made what, and the sweep took the rest',
        items: [
          'The games cupboard can show the eight games that were written and drawn for this repository. They were marked with a star in the attribution file and nowhere the shelf could read, so the shelf could not offer them; the catalogue carries the same claim now, and a test reads the starred rows out of that file and compares them with the catalogue, so neither can move alone.',
          'That file’s own counts were a game behind: the seventy-fifth landed with its row added to the table and the prose above the table still saying seventy-four. A number written as a word is only checked if something reads it, so something reads all four of them now — the header, the summary of the three kinds, and the section that owns the largest of the three.',
          'Nine imports that nothing in their own file mentioned, five exported functions that nothing called, and one internal helper that had never been called are gone. Found by counting occurrences across every module rather than by reading them, which is the only way a sweep this size finishes. An export nothing references is not an interface, it is a note to whoever deletes it next.',
          'A parser module that nothing imports was left alone on purpose. The catalogue’s own notes say it is kept because a parser is cheap to hold and expensive to reconstruct, and a sweep for what this release left behind is not the place to reverse a decision that is already written down.',
        ]
      },
      {
        label: '⚠️ What could not be checked, said plainly',
        items: [
          'There is no licence for it anywhere. The mirror it was fetched from carries none, the publisher page sells it on Steam, and the free download that does exist is for a different game in the series. So its row in the attribution table carries ⚠ rather than the † that names a licence, and the table says what ⚠ means: fetched by hand from a mirror, no permission recorded, no upstream licence to point at.',
          'The fetch script in this repository would have refused it, because it requires a licence file of more than five hundred characters, and that is written down instead of quietly worked around — a rule bent for one game is a rule that means nothing for the next. What the table carries in place of a licence is provenance: EO Interactive Ltd. in the document metadata, "By EVIL OBJECTIVE" on the boot page, built with Construct, the canonical page on crazygames.com, and a readme naming the files.crazygames.com export the mirror was made from.',
          'One piece of the pack had already been served here: the font is byte-identical to the copy the second tower game ships, same digest, same 19,688 bytes. Everything else is new to this repository, and none of it was verified against a source the publisher controls.'
        ]
      },
      {
        label: '🔧 Underneath',
        items: [
          'The attribution table is now pinned row for row against the catalogue: seventy-five rows for seventy-five games, each carrying exactly one of ⚠ for no upstream licence, † for a licence named, or ★ for made here. Before that pin, deleting the row of a game that had already shipped broke nothing in four files, which is how a table of who made what quietly stops being one.',
          'The count moved in every place that states it: the kitchen tagline, the games module, the answer the AI gives when it is asked how many games there are, and the three dictionary strings that carry it — a badge, a loading line and a cupboard heading — in each of the fifteen languages the kitchen speaks. That is forty-five numbers rather than three, and it is the kind of edit a single find-and-replace gets wrong.',
          'The cabinet rules held for a pack far larger than the ones around it: no base tag rewriting its relative paths, no cross-origin request, and the only external host name anywhere in the file is a string inside an error message belonging to the compression library, which the four sibling games carry too.'
        ]
      }
    ]
  },
  {
    version: '1.4.6.5',
    date: 'December 21, 2026',
    title: 'The kitchen can be had as a Windows file, with the three warnings that come with it',
    groups: [
      {
        label: '🖥 The kitchen as one Windows file',
        items: [
          'The nav has a Windows app button now, in both kitchens, and it is a link rather than a build. What it points at is a release asset on this project\'s GitHub: a Qt WebEngine window that loads the hosted app, built from the Python source in desktop/ by a Windows runner and published under a desktop-v tag. The bytes are not committed, and nobody who works here has run the result.',
          'The link is GitHub\'s address for the newest release\'s asset of that name, so it keeps working when the wrapper is replaced instead of pointing at one version forever. Beside it is a link to every release, because the first link is a promise somebody else keeps and the second one says so out loud when it is not kept yet.',
          'Nobody who works on this repository has run it, and the dialog says so. What it can say from here is what the source does, because the wrapper is 210 lines of Python in this repository rather than a binary from somewhere else: it asks before it updates, checks the sha256 GitHub reports for the asset before installing it, keeps the app in its own window, and opens any other host in your browser.'
        ]
      },
      {
        label: '⚠ Three warnings, one click apart',
        items: [
          'WebGPU is not supported in it, so the on-device AI falls back to the CPU: slower, warmer, same answers. The wrapper does ask QtWebEngine\'s Chromium for WebGPU at startup, and the driver still has to answer — the report from the person who runs it is that it does not. A key of your own still reaches the network, and the utilities that never ask an AI for anything are untouched by it.',
          'It is not signed. No certificate authority has vouched for it, so Windows and the browser both object, and the dialog carries the way past those objections — Keep on the held download, More info then Run anyway in SmartScreen, Unblock in the file\'s Properties if it still will not start — next to the sentence saying what those steps mean: you are the one vouching.',
          'Downloading a utility as an HTML file does not work inside it. That button builds a blob and clicks a hidden anchor, and the wrapper wires up no download handler at all, so the click has nowhere to go. The website still does, and the gift download goes through the same path.',
          'They come one at a time, a click apart, and the download is not on screen until all three have been. Beside a button, three warnings get clicked past; a person who already has the file does not read them, and these three change what the file is. Nothing is forced — every step is one click, and the click that reveals the download is the same click that says all three were read. Closing the dialog starts again at warning one, because once is exactly how many times anybody reads a warning.'
        ]
      },
      {
        label: '🔁 It replaces itself',
        items: [
          'The wrapper updates itself, and this time that is read rather than reported: at startup it asks GitHub for the newest release, compares the version in its tag with its own, offers the download before taking it, refuses a file outside its size bounds, checks the sha256 GitHub reports for the asset, and then waits for its own process to exit before it copies over itself and restarts. What it means is still worth saying out loud: it fetches new code and runs it, and with no signature on the file there is no certificate vouching for what arrives — the digest check ties the update to the release, not to an identity. That is a trade rather than a defect, and it is the trade the launcher in the windows folder was written to refuse.',
          'The kitchen in a browser has always updated itself another way, through the service worker that ships with it: it versions its cache per build, drops the older ones, and reloads an open tab when a new build takes over. The 1536-byte launcher is a third thing again — it asks Windows to open the site and exits, and it will never fetch anything.'
        ]
      },
      {
        label: '📏 What this release is',
        items: [
          'One button in the nav, a dialog that hands over its three warnings one click at a time, the styling that holds them, and the wrapper\'s Python source with the workflow that builds it on a Windows runner. Nothing was added to the cupboards — 136 utilities and 9 cupboards, both unchanged — nothing was taken away, and no utility behaves differently than it did before this.',
          'The version is 1.4.6.5 rather than 1.4.7 because nothing in the kitchen moved. This release is about how you get the kitchen, not about what the kitchen does.'
        ]
      }
    ]
  },
  {
    version: '1.4.6',
    date: 'December 21, 2026',
    title: 'A gift you can keep, a kitchen that fits a narrow window, and a bubble that explains itself',
    groups: [
      {
        label: '🎁 A gift you can keep',
        items: [
          'An open gift can now be kept. One button on its row writes the whole thing out as a single HTML file, and what lands in your downloads opens on its own — no kitchen, no server, no network. The kitchen says the name and the size out loud when it hands one over, so you know what you got.',
          'It is named for the event and the day rather than for the gift — waffle-gift-2026-day-01.html — because a file that outlives the six days it was made for should still say where it came from and when it arrived. In January, long after the tree has taken itself down, the name is the only thing left that tells you what it was.',
          'It stays yours after the 26th, which is the reason the button exists. The tree comes down, the gifts stop being reachable from the kitchen, and a file on your disk does not care: it never asks what day it is, because the day was only ever a rule about opening one.',
          'A wrapped gift has no save button, and that is not an oversight. A wrapped gift cannot be opened either, so there is nothing to write out; the same day gate decides both, and saving does not reach around it.',
        'The four gifts wear the kitchen\'s colours now. Three of them were painted in the cold blues of a winter scene, which looked like a different app had been stapled onto the tree; those blues have been mapped onto the same cream, ink and tan the rest of the kitchen runs on, and the one gift that stayed pale was repainted with them.'
      ]
    },
    {
      label: '🧮 A calculator that answers its own keys',
      items: [
        'The gift behind the 22nd is called Snowy Calc 1900, and that is what the page, the heading and the plate on the case say. Until this release it wore an internal slug in shouty kebab-case, which is a name a person was never meant to read.',
        'Every key on it works. The root, pi and factorial keys used to hand the parser shapes it refused, and the case then asked you to press a multiplication sign that is not on the keypad — 8 √ 2 came back with an error instead of 11.31. Multiplying without a sign, and a bracket that closes itself when you press equals, are what those keys mean now.',
        'It fits a phone. The 1900 chassis held two columns at every width, which on a handset pushed the keypad off the right edge of its own case; below 640px it stacks, screen above keys, and the case fits the screen it is drawn around.',
        'A test presses the keys for the first time in this repository. Nothing drove a gift before, and that is the whole reason a calculator that could not multiply reached a tester before it reached a test.'
        ]
      },
      {
        label: '📐 The kitchen fits a smaller screen',
        items: [
          'Below 1200px the kitchen zooms out instead of asking you to scroll sideways: one rule on the root element, max(0.72, calc(100vw / 1200)). It is continuous, so there is no width at which the page jumps, and it reaches exactly 1 at the breakpoint — nothing is ever made larger than it was designed to be.',
          'The floor is 0.72, and that is where the curve stops following the screen: from 864px down, a narrower window does not shrink the kitchen any further, because past that point it stops being legible and a smaller version of unreadable is no favour to anybody. A phone gets the floor. A desk gets nothing at all, and cannot tell the rule is there.',
          'It is zoom rather than a scaled transform, which is the difference between working and looking like it works. A scaled element keeps the layout size it was measured at, so the page is left with dead space and hit targets sitting away from what is drawn; a zoomed one reflows, and what you see is what you can click.',
          'Nothing was redesigned for it and no component was touched. Three lines at the end of the stylesheet, the same kitchen at every width, and the answer to a small screen is not a second layout that has to be kept in step with the first.'
        ]
      },
      {
        label: '🤖 The bubble says more than the badge',
        items: [
          'The badge in the corner says one line about what the AI is doing, and the bubble used to say that same line back at you. It does not now. While a turn is in flight the bubble keeps a numbered list of what it has actually done, one line per phase, in the order it happened — a different job from the badge, and the reason both exist.',
          'A finished line gets a tick and holds still; the line still being waited on is the only one in italics, because it is the only one that is moving. An error is a line like any other and is coloured like one, so a turn that failed says what failed instead of leaving a spinner that stopped for no visible reason.',
          'A phase that reports again replaces its own unfinished line rather than adding a second copy of itself. A step that took three attempts is therefore one line that became more specific, not three lines saying nearly the same thing — which is what made the old status text read like a stutter.',
          'The list is bounded at twelve lines and the oldest goes first. A long turn cannot push the bubble off the screen, and what falls off the top is the part you already read.'
        ]
      },
      {
        label: '📏 What this release is',
        items: [
          'Three things, and all three are about the kitchen you were already using rather than a new part of it: a gift you can keep, a page that fits a narrow window, and a bubble that explains itself. Nothing was added to the cupboards, and the count is unchanged at 136 utilities in nine of them.',
          'Nothing here costs a download. The zoom is three lines of CSS, the step list is markup a turn was already producing and throwing away, and a saved gift is built out of bytes the page already had in hand — which is the only reason a gift can be one file with no server behind it.',
          'What is not in this release is the studio, still being tried in the test kitchen: a workbench laid out like an editor, a shelf of utilities that are files you can download and open, and the nine extra words in the scripting language that shelf needed. A release is what ships to everybody, and that is not finished.'
        ]
      }
    ]
  },
  {
    version: '1.4.5',
    date: 'December 20, 2026',
    title: 'Four days of gifts under a drawn tree, release notes you can narrow, and an AI that says what it is doing',
    groups: [
      {
        label: '🎁 Four days of gifts, and then they are gone',
        items: [
          'From the 21st of December to the 24th, one gift unwraps at midnight wherever you are: a little train you can run laps with, a calculator whose keypad sits on the right-hand side, a whole Christmas game somebody else made — fetched, credited and left byte for byte as it was — and a bench that grows snow crystals at the temperature and humidity you set and prices each one by how fast it falls. On the 25th all four are open. On the 26th they go away, and the tree takes itself down with them.',
          'They are under a drawn tree in the corner of the kitchen, beside the countdown: three tiers of needles, a trunk standing proud of the lowest hem, a drift over its foot, two garlands, six baubles, a star that overlaps the top tier by less than half a unit, and four presents stacked below. A wrapped one shows the day it opens and the cupboard it belongs to, and never its name.',
          'None of the four is in a cupboard and none of them turns up in a search. The kitchen still has 136 utilities and nine cupboards; the gifts are not among them. The tree is the only way in, and after the 26th there is no way in at all.',
          'What is committed to the repository is scrambled, and the thing that unscrambles it is stretched from the address of the site — so a copy lifted from GitHub opens as noise, and the same bytes served from here open as a page. It is a door rather than a vault, and the notes for the test build say so plainly: anybody who reads what the site sends them can have the bytes.',
          'The kitchen asks its own server what day it is before it opens anything, using the date on the reply rather than the clock on the device. Moving your clock forward therefore gets you a sentence — the server said the 21st, your clock says the 25th, turn the date back — rather than a gift. Pressing a wrapped present gets you a shorter one: midnight wherever you are, and pressing it harder does not make midnight come sooner.',
          'The test kitchen sees all four early, stamped across the top as a preview, with nothing claimed by looking at them. They still unwrap for everybody here, one a day.'
        ]
      },
      {
        label: '🔎 Release notes you can narrow down',
        items: [
          'The changelog tab has chips: everything, releases only, the newest one, and one per subject that turns up often enough to be worth pressing. Each says how many entries it covers, so you can see what you are about to read before you read it.',
          'It also says what it is showing — this many entries of that many, and which chips are doing the narrowing — because a filter whose only result is an empty page is not a filter, and a page that quietly shows nothing is worse than one that shows everything.'
        ]
      },
      {
        label: '🤖 The AI says what it is actually doing',
        items: [
          'A reply that had not started used to say “Warming up the waffle iron…” whether it was downloading the 882 MB of weights behind Qwen 2.5 1.5B, asking a provider of your own, starting a model from the copy already on your device, or trying a third engine after two had failed. Those are four different waits and only one of them is a joke. The bubble now carries the last sentence the engine reported — the same one the badge above the feed shows — so the two places you look agree.',
          'A thread you reopen does not inherit that sentence. A saved reply with nothing in it says “Thinking…” and not last week’s download percentage.',
          'Two places named a model on this device while a key of yours was answering: the line above the reply, which was written when the message was created and only overwritten at the end of a successful turn, so stopping a reply early left it attributed to a model that was never asked; and the status shown when an engine reports nothing specific. Both now name whatever is answering, through one function, so they cannot drift apart.',
          'An image turn is the exception and says so: a key is text, so /imagine runs on this device whatever else is answering, and naming a provider there would promise it a picture it is never shown.'
        ]
      },
      {
        label: '🔑 Your key: a switch in both directions, a twentieth provider, and a rule for agents',
        items: [
          'Switching between a key of your own and the models on this device no longer costs the key. Turning one off was already a button; turning it back on meant finding the model again in a fetched list or retyping a name you had already typed, so in practice people deleted the key — losing the secret as well as the choice, and then having to visit somebody else’s dashboard to get it back. Both halves now sit in the model list, where the confusion was, and neither deletes anything.',
          'Pollinations AI joins the providers, taking them from nineteen to twenty. It is an MIT-licensed platform in front of a great many models, open-weight ones among them, and its model names carry the provider inside them, so what you pick is a pair rather than a name.',
          'Its endpoint and its model list were read from its own current documentation rather than remembered, because the host it used to answer on does not appear in that documentation any more. A preset is the one place a stale address is trusted without question.',
          'An agent you made can be answered by the model on your key instead of by a model on this device. A persona is up to 1200 characters of your instructions on top of the kitchen’s own identity and house rules, and holding a name, a manner and a list of rules at once is among the first things the 320 MB model this kitchen starts with stops doing — which reads, from the chair of the person who wrote it, as the feature not working. The rule is narrow: there has to be an agent with instructions, the switch has to be on, no key can already be answering, and a model on a key has to have been chosen before and still resolve. It never picks a provider or a model of its own. With no key saved, or one saved and never used, nothing about an agent changes at all.',
          'The switch is in the agent editor, under the box the instructions go into, because that is where the question occurs to somebody. It is one setting for every agent, it is on by default, and when it routes a turn the status line says so out loud rather than leaving a request to slip off the device unannounced.'
        ]
      },
      {
        label: '🧩 A model of your own, pasted in',
        items: [
          'The on-device picker takes a thirteenth row, and it is yours: a Hugging Face GGUF repository id, or an https link straight to a .gguf file. A repository is read for the quantisations this kitchen prefers, exactly as the twelve shipped ones are; a link is loaded as it is, which is the only way to reach a model nobody published where this kitchen looks — one on a company mirror, a NAS, or a release page.',
          'It runs in your browser through WLlama and is kept on your device, so a second start needs no network. Nothing here knows its size until it loads, and it does not pretend to: the row carries no measured megabytes and no claim about where its numbers came from.',
          'What it will not do is accept a guess. Anything that is neither a two-part repository id nor an https link to a .gguf is refused with a sentence naming both shapes, because a typo accepted silently costs a network round trip and an error from somebody else’s server.',
          'A model you paste is not added to the list a deploy downloads in advance. That list is read by a build job, which cannot see your browser and should not try.'
        ]
      },
      {
        label: '📏 What it cost, and what is still rough',
        items: [
          'This release moved the public bundle from 1,335.02 kB to 1,392.10 kB and from roughly 451.0 kB gzipped to roughly 470.13, with the stylesheet at 133.12 kB from 125.48. The growth is the gifts and their wrapping, the drawn tree, the changelog chips, the routing rule, and the loader branch that fetches a model you pasted.',
          'A long conversation on this device can still run out of room without saying so. The kitchen counts the tokens it has used against the window it loaded the model with, and nothing yet acts on that count — the request goes in and the runtime stops answering rather than the kitchen noticing first. It is diagnosed, it is written down in the test build’s notes, and it is not fixed.',
          'The sampling row sends top-p, top-k, min-p and a repeat penalty inside the same options object the on-device runtime already accepts. None of those four names appears in the runtime’s own glue at either version measured here, and the reasoning that they travel through the serialised object anyway has not been checked against a running model, because this project has no way to run one.',
          'The gifts are four utilities that exist for six days and then do not. Anything learned from them about what people actually open is worth more than the utilities, and none of it is measured yet.',
          'Three things were asked for and are not here: the utility studio laid out like a code editor, the work that would make the on-device runtime feel faster rather than only report that it is, and a tutorial for the little language built into the kitchen. They have their own release rather than a hope, and this one is not it.'
        ]
      }
    ]
  },
  {
    version: '1.4.2',
    date: 'December 12, 2026',
    title: 'The kitchen keeps what you were doing, the tab wears the waffle, and there is a switch for a slow machine',
    groups: [
      {
        label: '\u{1F4BE} What you had open is still open when you come back',
        items: [
          'Every utility in the kitchen now writes down what you had typed into it when you leave, and puts it back when you open it again — 136 of them, from one hook in the code that opens a utility rather than 136 edits inside them. Closing a tool, opening another, closing the tab: the values come back.',
          'What comes back is the values, not a picture of the panel. They are written into the fields and the fields are then told they changed, in two passes, so a control that redraws its own half of the panel when it is answered cannot leave the ones after it stranded on the old drawing.',
          'A field is recognised by its id, then its name, then the label beside it, then where it sits — and two fields that look identical to all four get a number, so a panel of twelve unlabelled boxes keeps twelve separate answers rather than one answer in twelve places.',
          'Three kinds of field are never written down: a file picker, because the browser will not hand a file back to a page that asks later; a password, because keeping one is a decision that belongs to a password manager and not to a utility kitchen; and anything you have marked with the attribute that says do not keep this. A field whose saved answer is longer than twenty thousand characters is left out too, and named in what the kitchen reports, rather than quietly dropping the rest of the panel with it.',
          'The Waffle Music Lab\u2019s Song Maker keeps the song itself: the notes, the drum rows, the size of the grid, the tempo, the scale, the voice and the key the whole thing is in. It is written from one place — a listener on the song\u2019s own wrapper — so it runs after whichever control just changed something, and a control added to the Song Maker next year is covered without anybody remembering to call it.',
          'The key needed its own line and is the reason the song is written down as one piece rather than field by field. It lives on the audio engine, not in the panel, so a restore that put back everything else first would hand you your own tune transposed, with the note names on the row chips spelling the wrong notes. The engine is told the key before anything is allocated or drawn.',
          'The Art Studio keeps the drawing — the document and the pixels of every layer — in the same string a project file holds, read back through the same reader that opens one from disk. What comes back from the browser arrives exactly the way what comes off your disk arrives, instead of through a second path free to disagree about what a layer is.',
          'A drawing is bigger than a browser\u2019s storage has room for once it is a real painting on a real canvas, so there is a ceiling, and hitting it says so once and points at the Save project button that was already there. It is not a promise that everything is kept; it is a promise that you are told when it is not.',
          'The games are deliberately left out of all of this. A saved position in a game is a stale one the moment it is written, and the cabinet has always kept what it keeps on its own terms.'
        ]
      },
      {
        label: '\u{1F954} A switch for a machine that is finding this heavy, and a tab that says what this is',
        items: [
          'Settings has a Potato Mode switch, off by default and yours to leave off. On, every animation and transition in the kitchen collapses to a thousandth of a second and both particle layers go away.',
          'The durations are shortened rather than removed, which is the whole design of it. An animation with no duration never runs, so anything it was going to end on — a snowflake mid-fall, a speech bubble mid-arrive — is left wherever it started. A thousandth of a second still reaches the end state, and what is left is a kitchen that snaps instead of one that freezes halfway.',
          'Shadows, borders, colours and all fourteen kitchen moods survive it, and the frost at the edges of the waffle world goes. It is applied before the first paint and flipping it back restores the kitchen without a reload.',
          'The tab now wears Sir Waffle: a 902-byte drawing returned by the same function that draws him everywhere else on the page, beanie and all, so the icon cannot drift from the mascot. The installed icon\u2019s manifest and the page agree on the colour the tab is painted.',
          'The first build of this served the wrong picture, and it is worth saying how. There had been a placeholder icon at the top of the project since the first commit, and a relative icon in an HTML page is resolved against the project root rather than the folder of files that are copied as they are — so the drawing was added, its test read the drawing, and the tab kept serving a dark-green square with a letter in it. The test reads both files now and fails if they are not the same picture.'
        ]
      },
      {
        label: '\u{1F511} Four more ways to bring your own key',
        items: [
          'Z.ai joins the bring-your-own-key row with four endpoints: the OpenAI-compatible chat one, the coding one, the v1 one, and one that speaks the Anthropic wire format. Fifteen providers becomes nineteen.',
          'The Anthropic-shaped one is where the interesting half is. A base URL that ends without a version segment answers 404 rather than a refusal, and a 404 says nothing about whether the key works — so the kitchen now makes exactly one more request to the versioned messages path, and takes that answer only if it arrives.',
          'That is the whole of the fallback: one extra request, on a 404, to a provider whose wire format is the Anthropic one, at a base URL with no version on the end of it. Anything else that fails still fails the way it did, with the words it arrived with.'
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is still rough',
        items: [
          'This release moved the public bundle from 1,323.37 kB to 1,335.02 kB and from roughly 446.7 kB gzipped to roughly 451.0, with the stylesheet at 125.48 kB from 124.12. The growth is the layer that keeps the fields, the countdown card, and the rules Potato Mode reads.',
          'Seventy-eight tests were written for it — the icon, the four providers, the switch, the countdown, the field keeping, the song and the drawing — and every one of them mounts the real thing in a real document. The suite is 1,460 tests, of which 1,433 pass; the 27 that do not are the same 27 that did not before, and all of them need a real browser to run a runtime or a service worker.',
          'Each keeping mechanism was then deliberately broken, one line at a time, to check the tests notice. That is how the two ceilings in the Song Maker were found to be hiding behind each other, and how a pin that forbade an async function was found to match one.',
          'What is still rough: there is no per-utility switch for the field keeping, only the attribute a utility can carry and the twenty-thousand-character ceiling; the Art Studio has a ceiling on the drawing; the Song Maker is kept and the lab\u2019s other five modes are not; and the countdown in the corner is a tab timer, so it does not run while the tab is in the background and catches up when it comes back.'
        ]
      }
    ]
  },
  {
    version: '1.4.1.1',
    date: 'December 11, 2026',
    title: 'The Waffle Music Lab grows downward, and the tune you wrote stays where you put it',
    groups: [
      {
        label: '\u{1F3B9} A row can go underneath now',
        items: [
          'The Song Maker could grow taller in one direction only: "+ Row" put a row on top, because that is where the higher notes are. There is now a second button beside it, "+ Row Below", which puts one underneath, so a melody can reach lower than the note it started on without anybody rewriting it.',
          'Nothing already written moves, and nothing changes pitch, in either direction. A note keeps the very cell it was drawn in when the grid grows downward, and the readout on the panel still says how many rows and steps the grid really has.',
          'The new bottom row is the next note down the scale from the one that was lowest, and the rows keep going from there: twenty underneath the root is twenty more notes, each one a real note of the key and scale the lab is set to, rather than a floor where the pitch runs out.',
          'The chip at the head of every row prints the note that row sings and is painted by that note too, so the range you have is readable on screen and a row keeps its colour whichever way the grid grows.'
        ]
      },
      {
        label: '\u{1F527} What had to change underneath, to make that safe',
        items: [
          'Which note a row sings used to be worked out from how many rows the grid had, counting up from the bottom one. That is what welded the bottom row to the key\u2019s root, and it is why growing downward had never been offered: a row added underneath would have moved every note already on the grid up a step of the scale, rewriting a tune nobody touched.',
          'The top row now holds its place in the scale as state of its own, so growing the grid cannot move the scale underneath it. A row added on top raises that place by one step and every other row keeps its note; a row added underneath leaves it alone and the new row takes the step below.',
          'Notes under the key\u2019s root are a negative number of steps down the scale, and a remainder that keeps the sign of a negative number asks a scale for a degree it does not have. The pitch and the colour of a row\u2019s chip both take a floored remainder now, so the rows underneath are notes and are painted, instead of NaN and blank.',
          'The bench on the other side of the lab keeps the mapping it has always had. It has no growth button, so nothing there can move the scale underneath a tune.'
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is still rough',
        items: [
          'This release moved the public bundle from 1,315.19 kB to 1,323.37 kB and from roughly 443.9 kB gzipped to roughly 446.7, with the stylesheet at 124.12 kB from 124.12.',
          'Eight tests open the lab in a real document, grow the grid in both directions and read the note names back off the screen, so the tune is checked as behaviour rather than as a shape in the source. Each of the five ways the mapping could be put back to how it was has been checked to fail them.',
          'What is still rough: the grid grows a whole row at a time and there is no way to take one back out, and the note names are spelled with sharps, so a flat key reads as its sharps instead.'
        ]
      }
    ]
  },
  {
    version: '1.4.1',
    date: 'December 10, 2026',
    title: 'Six more games in the cabinet, and the kitchen is dressed for the season',
    groups: [
      {
        label: '\u{1F3AE} Sixty-seven games becomes seventy-three',
        items: [
          'Bloons Tower Defense 4 and 5 join the shelf beside the first three, so the series in here is one, two, three, four and five rather than stopping where it stopped.',
          'Four tower puzzles come with them: Big Tower Tiny Square, its second, and the same tower frozen over and lit in neon. All four are filed under Puzzle, all six are keyboard, mouse and touch, and none of the six is marked as featured.',
          'Each game is one self-contained file that carries its own art and sound, so it plays with nothing to fetch from anybody else\u2019s server. One of the six had a tag in its head that sent every relative address to a content delivery network instead; that tag is gone, because a file that quietly depends on a third party is not a file that plays on its own.',
          'What each one is licenced under is written down beside it in the attribution rather than assumed from the fact that it is on the shelf.'
        ]
      },
      {
        label: '\u{2744}\u{FE0F} The kitchen is dressed for the season',
        items: [
          'Snow falls across the whole kitchen \u2014 fifty-four flakes, each with its own size, speed, sideways drift and place in the fall, so it does not read as one flake repeated fifty-four times.',
          'Frost gathers at the edges of the waffle world, the pill that marks where you are goes holly-green, and Sir Waffle is wearing a beanie over his butter.',
          'It is drawn rather than downloaded. The weather is markup on a stylesheet animation with no timer behind it and nothing to tear down, and the hat is part of the same drawing the mascot has always been, so there is no new image in the release for any of it.',
          'A visitor whose system asks for reduced motion gets the dressed kitchen without the weather, and a utility downloaded as one file gets neither \u2014 it is a single tool, not a season. Every kitchen theme still works underneath all of it.'
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is still rough',
        items: [
          'This release moved the public bundle from 1,301.48 kB to 1,315.19 kB and from roughly 439.3 kB gzipped to roughly 443.9, with the stylesheet at 124.12 kB from 122.75. Most of that growth is prose and drawing rather than games: the release notes for it are 7.67 kB of source, and the six new cabinet logos and the mascot\u2019s new hat another 4.98 kB.',
          'The heavy part of the release is heavy on the disk and not on the page. The six games run from 2.7 MB to 20.7 MB each, so the two Bloons together are bigger than the other four games put together, and none of it is in the bundle a visitor downloads to open the kitchen.',
          'What is still rough: the season is chosen once when the kitchen starts and does not follow the calendar, and the snow is a fixed count of flakes, which looks right on a phone and thin on a very wide screen.'
        ]
      }
    ]
  },
  {
    version: '1.4',
    date: 'December 9, 2026',
    title: 'A key of your own gets your whole paste, CodeHub stops choosing a model for you, and four more models are on offer with what is not known about them written down',
    groups: [
      {
        label: '\u{1F4CF} The budget was the device\u2019s, and a key is not the device',
        items: [
          'CodeHub and the English writing tools both measured this device and then cut your paste down to what the hardware could hold \u2014 1,600 characters on a slow tablet, 3,200 on a fast one. That is the right budget for a model running on the device, and it was applied whether or not one was. With a key of your own saved, the same measurement still decided how much of your code reached it, so a long file went to a server that could have read all of it with the middle quietly missing.',
          'Both now ask what is answering before they cut anything. A key of your own gets 20,000 characters; a model on this device keeps the small budget that fits it. The clipping still keeps the head and the tail of a paste, because that is where the interesting part of a bug usually is, but at twenty thousand characters most pastes are not clipped at all.',
          'It was invisible while it was broken. Nothing on the screen said a paste had been shortened \u2014 the answer simply addressed less code than was sent, which reads as a model being unhelpful rather than as a budget that belonged to the wrong half of the chain.'
        ]
      },
      {
        label: '\u{1F9D1}\u200D\u{1F4BB} CodeHub stops choosing a model for you',
        items: [
          'Its diagnostics were pinned to one small model \u2014 the one the fit check says this device can carry \u2014 and the pin was applied after your key had been chosen, so a key of your own was told which of its provider\u2019s models to use. It is your key and your provider\u2019s catalogue, and this kitchen has no business naming a model inside it.',
          'The pin now applies only when a model on this device is answering, which is the case it was written for. When a key answers, the model is whatever that key is set to, including a name typed by hand for an endpoint that does not list what it serves.',
          'A short line under the answer says which one answered, so the choice is something you can see rather than something you infer from how the reply reads. The apology that appears when nothing can answer names the key too: there is nothing to buy or install, and a key of your own in Settings is optional.'
        ]
      },
      {
        label: '\u{1F9E0} Four more models are offered, and none of them is vouched for',
        items: [
          'MiniCPM 2B, Llama 3.2 3B, Qwen 2.5 3B and Gemma 2 2B join the picker, which goes from eight models to twelve and still reads cheapest download first: 1,500, 1,800, 1,850 and 2,400 MiB, interleaved by cost rather than appended, because appending them would have buried a 1.5 GB download underneath a 2.5 GB one.',
          'What is not known about them is written down here rather than left to be discovered on a device. Each carries a repository path that has never been checked against the site it points at, and a size worked out from a sibling model in the table rather than read off a file listing. Nothing in this kitchen has ever run them.',
          'So they are offered and not recommended, and nothing beside them implies otherwise. No badge in the picker calls a model reliable, proven or tested unless it has been run on real hardware, and these four have not been. If one fails to download, the source report names the repository it tried, which turns a mystery into a path that needs correcting.'
        ]
      },
      {
        label: '\u{1F4D0} What it cost, and what is still rough',
        items: [
          'No test here has ever reached a real provider. Every one of them stubs the network, so what is checked is the request this kitchen builds and the answer it makes of a canned reply \u2014 never the reply itself. The twenty thousand character budget is a number this code honours, not one any provider was asked about.',
          'A saved model name is still never checked against the provider that serves it. Choosing one asks only that its provider has a usable key here, so a name that was right last month can be wrong today and will not be caught until the request comes back.',
          'This release moved the public bundle from 1,272.26 kB to 1,301.48 kB and from roughly 429.8 kB gzipped to roughly 439.3, with the stylesheet at 122.75 kB from 122.48, and the build converges on the same hash twice. Four more models in a picker costs almost nothing; what grew is the writing, because a release that offers four unverified download paths has to say so somewhere a visitor will read.'
        ]
      }
    ]
  },
  {
    version: '1.3.11',
    date: 'December 9, 2026',
    title: 'A key of your own says what it is doing: the model that answers is named, the picker stops implying otherwise, and a model typed by hand stays on the key it was typed for',
    groups: [
      {
        label: '\u{1F511} The order was already right, and the screen said it was not',
        items: [
          'A key of your own was already first in the chain, and the screen said otherwise. The fallback order has put a saved key ahead of every model on this device since 1.3.5, but before the chain ran the kitchen announced the first thing it knew about the device: \u201cQwen 2.5 0.5B is ~320 MB but this device can only hold ~250 MB in its WASM heap \u2014 trying a smaller quant\u2026\u201d. On a phone that sentence is usually true, and it was the only sentence on screen while a provider was being asked over the network and nothing was being downloaded at all. Read from the screen, the kitchen preferred its own models to the key that had just been pasted in, which is the opposite of what the code does. The note is said inside the attempt loop now, at the first attempt that is a model on this device, and a turn a key answers opens by naming the key and the model on it.',
          'Nine mutations against all of it and every one caught. The tests that drive a real turn with the network stubbed collect every status line in the order it arrives, so a sentence said too early is a failure rather than a style note; the pin beside them holds the one condition driving cannot see, which is that the note about weights is gated on the runtime that will run the model and not on the adapter that merely exists. That substitution once silenced a warning and hung a tablet, and under a test DOM there is no adapter either way, so nothing driven can catch it.',
        ]
      },
      {
        label: '\u{1F39B}\uFE0F While a key answers, nothing on the screen describes a model on this device',
        items: [
          'The model list in Settings was the first half of this and the smaller half. It now says when one of your own is answering instead of implying otherwise \u2014 but saying so once, above a grid of fourteen open models each with its size, its quantisation and whether it had been downloaded, still left a page about local models with one sentence about the key on top of it. So while a key answers the list names the key and stops there.',
          'Four more sections went with it: the runtime picker, the quantisation picker, the pre-cache list with a row and a megabyte figure per model, and the fallback order. All four sit behind one button that says what it is for, because they are still what runs if the key does not answer, and hiding them past reach would be the opposite mistake. Asking is forgotten each time the window is opened, so what is answering is the first thing on the page every time.',
          'The chat window\u2019s badge and the button beside it, and the banner over the English writing tools, name the key as well. The badge is the line you read while an answer is being written, and while it named a model on this device the kitchen looked as though it had ignored the key you had just pasted in \u2014 which is the reverse of the order the fallback chain has always been built in.',
          'The image models stay where they are. A key of your own is text, and picture-making runs on this device whatever else is answering, so hiding those too would have hidden the one part of the page that was still telling the truth.',
        ]
      },
      {
        label: '\u26A0\uFE0F One warning stopped being true, and one download stopped being wanted',
        items: [
          'The box at the top of those settings said the AI runs entirely on this device and that nothing you type is uploaded. Both are true of the local models and both are false of a prompt sent to a provider over the network on a key you pasted in, and a privacy claim that quietly stops applying is worse than a stale file size. While a key answers the box says whose key it is, that your prompt and its answer go to that provider, and that nothing on this device is being asked; the WebGPU pill and the button into the long local-AI warning go with it.',
          'Weights are no longer downloaded in the background for a key that is answering. An idle callback used to plan and start fetching open-weight files for the models behind the key \u2014 filling storage nobody asked to fill, on a connection that may be metered, for models that might never be reached. Being the fallback does not need a gigabyte fetched in advance to stay true, and if the key does fail the panel is one button away and caches by hand.',
        ]
      },
      {
        label: '\u270D\uFE0F A model name typed by hand is kept on the key it was typed for',
        items: [
          'A model name typed by hand is saved onto the key it was typed for. The choice was always saved, at the top of the config, and it survived a reload, an edit and a fetched list \u2014 what was not saved was the name against the key, and the key is what the picker draws from. So a name typed in had no chip, the row went on saying there was no model list yet, and the model answering was one nobody could point at, which reads as a choice that did not take. It joins the key\u2019s list now, at the front, because that list is capped at forty and the name somebody went to the trouble of typing is the one worth keeping when it is trimmed.',
          'Asking a provider what it serves no longer takes that name away. Hand-typing exists for the models an endpoint does not list \u2014 a local server behind a login, a fine-tune, an alias \u2014 and fetching replaced the whole list with the answer, which deleted the one name that was there precisely because the answer did not contain it, from under the model that was answering.',
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is still rough',
        items: [
          'No test here has ever reached a real provider. Every one of them stubs the network, so what is checked is the request this kitchen builds and the answer it makes sense of, and no key has been used against a live endpoint. A provider that answers in a shape nobody has seen is still a provider whose failure arrives as one line in a fallback list.',
          'A saved model is never checked against the provider that serves it. Choosing one asks only that its provider has a usable key here, so a name that was right in November can be retired by December and the turn finds out as a 404 that reads as \u201cyour key is broken\u201d \u2014 the exact confusion the fetched list exists to prevent and hand-typing exists to allow.',
          'This release moved the public bundle from 1,246.90 kB to 1,272.26 kB and from roughly 423.7 kB gzipped to roughly 429.8, with the stylesheet unchanged at 122.48 kB. Most of that growth is these notes. What changed in the code is one function that five surfaces now read, four settings sections emptied and hidden behind it, one warning box rewritten, and one download not started. Both figures were measured against the built file rather than estimated, and because a sentence quoting the size of the file it is inside can never be exactly true, the numbers were swapped in at the same character length and the build re-run until it settled on one hash.',
        ]
      }
    ]
  },
  {
    version: '1.3.10',
    // Taken from the machine that published it, in the order things happened rather
    // than the order they were typed: the commit this follows landed on December 5.
    date: 'December 7, 2026',
    title: 'Fifty-seven games and six of them drawn here, an agent\u2019s instructions reach the model at last, downloaded files keep their fonts and lose the AI button, and CodeHub\u2019s error helper is big enough for its job',
    groups: [
      {
        label: '\u{1F579}\u{FE0F} The arcade cabinet grew, and learned two ways to be sorted',
        items: [
          'Fifty-seven games, up from fifty-one, and six of the new ones were drawn for this repository rather than found: Waffle Words, Muffin Memory, Toast Tally, Bakery Sort, Syrup Reflex and Spice Sequence. Ten of the fifty-seven are in-house now, and each of the six new ones is the only game on its own shelf: Word, Memory, Quiz, Logic, Reflex and Sequence, one game apiece out of ten shelves in all. The cabinet sorts by what the catalog says a game is, so a new genre is a new chip rather than an edit to a list, and a chip with one game behind it had better be a game that runs.',
          'Every game has a logo of its own, and the fifty-seven are checked for being distinct rather than for being present: a cabinet where two games share a tile is a cabinet where one of them is impossible to find by eye.',
          'Two new sort orders make six: featured, A to Z, by genre, thumb-first, recently played and most played here. Each one says what you are looking at in a banner above the grid, because a shelf that reorders silently looks like a shelf that lost something.',
          'The genre chips are rebuilt from the catalog and ordered by how many games sit behind each one, so the widest shelf is first and a genre nobody has ever filed a game under cannot appear. Adding a game with a new genre is one line in one file.',
          'Bakery Sort was measured rather than hoped at: twelve hundred deals, every one of them solvable, a mean of 9.1 pours on the shortest solution, and a breadth-first search that costs 9.50 ms a deal. The game scrambles its own jars and then checks the result, trying up to twenty times before falling back on a deal known to be solvable, because four full jars and two empty ones admit a shuffle that cannot be undone \u2014 and a puzzle with no solution is not a hard puzzle.',
          'Playing all six under the harness found three real bugs in them: a jar that went on dealing cards after it had been detached from the page, a score counted when a question was shown rather than when it was answered, and a wrong answer that read a variable nobody had defined. All three are fixed, and all three are the kind of thing a browser would have shown a player before it ever showed a test.'
        ]
      },
      {
        label: '\u{1F9C7} Fourteen kitchens to look at, and three of them are dark',
        items: [
          'Six more themes, which makes fourteen: Honeycomb, Grape Soda, Pistachio Cream, Toasted Bread, Espresso Bar and Black Sesame. Two of the six are dark, and that is the part that was thin before \u2014 one dark theme out of eight is a night mode, three is a choice.',
          'A theme is two files agreeing: an id in a list in the app, and a rule in the stylesheet that the id then selects. Neither half can see the other, so the failure this shape invites is a theme added to the list and not to the sheet, which renders as a button that changes a colour nobody defined and looks perfectly fine in the settings row, because the settings row only ever reads the list.',
          'Seven tests now check every id against the stylesheet instead of against a count, and one of them checks the README against both: a base colour, a lattice tile filled with that same colour so a slow paint cannot flash a different theme, a lattice in a shade of its own so there is something to see, no colour used by two themes, a label that fits a button, and a count in the README that agrees with the list \u2014 the README said nine themes while the kitchen had eight, and nothing noticed, because a number in prose is the easiest thing in a repository to leave behind.',
          'A dark theme takes the speech bubble\u2019s hard shadow down with it. That shadow is a solid offset block in the house style, and against a dark tile a pale one reads as a border drawn in the wrong place rather than as a shadow.',
          'A theme stored by an older build and removed by a newer one falls back to butter instead of matching a selector that no longer exists, which would have left the kitchen styled by accident rather than by design.'
        ]
      },
      {
        label: '\u{1F916} An agent you named answers as itself now',
        items: [
          'Saving an agent set the rail\u2019s filter and stopped. The thread kept no agent id, and the persona is built from the thread\u2019s agent, so a face you had named, given an emoji or a photo and written up to 1200 characters of instructions for answered as Sir Waffle every time \u2014 with the instructions in storage, where nothing read them.',
          'One function decides what happens now, and the four cases are not the same case. A thread with no agent on it takes the one you picked, because that is what picking means. A thread that already has three real messages in it gets asked instead of switched, because changing whose conversation it is, mid-conversation, is not a preference. A thread that already belongs to that agent does nothing at all. And a thread belonging to a different agent gets asked, since the answer to that is not obvious and is not ours to assume.',
          'Seven tests drive the real rail, the real editor and the real storage for those four cases plus a fifth \u2014 no agent anywhere, where the correct behaviour is also to do nothing. Reverting the fix turns one of them red, which is the only check that seven tests are about something.',
          'After a save, the assertions read storage rather than the rail. The rail is a view of a filter, and a test that reads it back proves the filter moved, which was never in doubt; the bug was in the thread.'
        ]
      },
      {
        label: '\u{1F4E6} A downloaded file keeps its fonts, and loses the AI button',
        items: [
          'The five webfonts the kitchen actually uses \u2014 81,792 bytes of them \u2014 are inlined into any utility you download, as 109,850 bytes of base64 in `@font-face` rules emitted ahead of the app\u2019s own stylesheet. Ahead, because a face has to be defined before anything asks for it, and an unreadable face is not a broken face but a dropped one: the browser discards it and moves on without saying so.',
          'A `url()` in an inlined sheet resolves against the sheet, and for a file sitting on a disk that is nowhere at all. That is the whole reason the fonts have to travel inside the file rather than be referenced by it, and it is also why the caveat line about missing fonts now appears only when a font really could not be inlined \u2014 a file that has them should not apologise for lacking them.',
          'The Waffle AI corner is not in a downloaded file, and the speech path returns early when there is no AI to speak through. A file on a disk has no model to ask, no origin to register a worker against and no server to answer a BYOK call, so a button that opens a panel which cannot answer is worse than no button at all.',
          'Fifty-five tests cover the standalone module, counting bytes rather than characters, because the kitchen is full of \u{1F9C7} and a character count would have understated every file it reported.',
          'The build still copies five more font files that nothing references \u2014 550,732 bytes of woff2 that no stylesheet asks for. They are not inlined, they are not fetched, and they are in the deploy: a waste measured and stated here rather than left to be found.'
        ]
      },
      {
        label: '\u{1F50D} CodeHub\u2019s error helper is big enough for the job now',
        items: [
          'The last release made the helper answer. It answered like a 350M model, and IBM\u2019s own card is the honest place to read that: Granite 4.0 H-350M scores HumanEval 38 and MBPP 49, which are scores for *completing* code. An error helper\u2019s whole job is the other skill \u2014 reading a stack trace, naming the line that caused it and explaining why. A model that small does not fail loudly at that, it fails plausibly, in the same confident markdown as a model that got it right.',
          'It runs on Qwen 2.5 Coder 1.5B now, the only dedicated code model in this kitchen \u2014 Granite can read code too, but it is a hybrid that does other things as well, and doing other things is what it was doing here. A device that reports it cannot carry roughly 700 MB gets Falcon 3 1B instead: three times the parameters of the model this replaces, 460 MB, GGUF-only so no ONNX attempt is wasted in front of it, and the largest of the three entries in the registry whose evidence is a device that has been seen running them rather than a repository page arguing for them — the other two are 0.5B and 0.6B, which is why they are not the floor of this tier.',
          'The tier is the same fact that already sizes the rest of the request: a tight device reads 1,600 characters of your paste and gets a 320-token answer, a device with room reads 3,200 and gets 520. Three budgets chosen by one measurement of one device, rather than three measurements that can drift apart \u2014 a big model told to answer in 320 tokens, or a small one handed a paste it cannot hold.',
          'The floor is the part that matters, so it is tested rather than documented: no device shape reaches a model under a billion parameters. The test sweeps the junk a browser can hand in \u2014 no profile, an empty one, a NaN \u2014 because "the helper quietly picked something tiny" is precisely the failure being fixed, and a tier that could reach 350M again would be the old bug with a reason attached.',
          'Granite stays in the registry, still measured against IBM\u2019s own tree, still the cheapest thing here that can read code at all. What it lost is a badge claiming a job it no longer has, and both models that do hold the job now say so: a badge is read every time the picker opens, so one that names a role the model lost is a lie with a long life.',
          'Neither of the two is on a menu, which is deliberate and is how the 350M sat too. A picker must not offer a 700 MB download to somebody who opened it to chat, while a helper that names the model by id runs on it every time somebody hits an error. That works because the runtime ladder resolves an id against the whole table rather than against the menus \u2014 and it is pinned by a test, because a lookup that quietly changed would fall through to the first entry in the table and answer as an 882 MB general model looking exactly like the coder.',
          'The apology this helper owes, shown once and then never again, used to name the 350M as the fix. It names both models now, says which one a tight device gets, and says what was wrong with the smaller one rather than only that it was smaller.'
        ]
      },
      {
        label: '\u{1F4CF} What it cost, and what is still rough',
        items: [
          'The public bundle grew from 1,096.14 kB and 374.81 kB gzipped to 1,132.51 kB and roughly 388.3 kB gzipped \u2014 one decimal on that one, because a note stating the size of the bundle it is inside cannot be exact about it: a different last digit is different bytes, and different bytes are a different number \u2014 and the stylesheet from 103.06 kB and 19.87 kB to 107.86 kB and 20.28 kB. Of that, 23.40 kB is the two release notes themselves — measured by building the same tree with and without them — and the remaining 12.97 kB is six games, six themes, twelve instruments and thirteen drums.',
          'The suite is 1,096 tests: 1,069 pass and 27 fail for the reason they have failed since the runtime suites arrived \u2014 they need a real Worker, a real service worker or a real Chromium, and Node has none of the three. Nothing new is red. Four of the passing ones read the built bundle and skip when it is not there, so a clean checkout reports 1,065 and a built one 1,069; both numbers are the same suite.',
          'None of this has been opened in a browser. The agent fix, the downloaded files with their fonts in them, the six new games and the whole rewritten music lab are verified in jsdom against fakes: a fake AudioContext, a fake canvas, a fake fetch. Whether the Bell sounds like a bell, and whether the fonts render the way they measure, are questions this repository cannot currently ask.',
          'No test in CI boots a downloaded file. The fifty-five tests on the standalone module build one in memory and read it back; the thing nobody has done is double-click it.',
          'Qwen 2.5 Coder 1.5B has never been loaded here, and neither has the model it replaces. The pin is checked against the registry \u2014 a real repository, a real quant, a size written down \u2014 and not against a run, which is a stronger check than the one that shipped the model IBM never released and a weaker one than it looks.',
          'Neither diagnostics model is pre-cached, so a first diagnosis downloads 460\u2013700 MB before it can say anything. The deploy prices only what a menu offers and these are on none; the panel reports what it is doing while it does it, which is the honest alternative to pretending the wait is not there.',
          'The fifty-one games that came from elsewhere still describe themselves in borrowed sentences: twenty distinct descriptions between them, and four of those cover thirty-five games, with "A quick dose of fun." doing sixteen. The shelf reads fine without better prose, and the six drawn here each say what they actually are \u2014 but a description that fits any game describes none of them.'
        ]
      }
    ]
  },
  {
    version: '1.3.5',
    // The date this was published, taken from the machine that published it rather
    // than carried over from the entry below. It sits two days after the last
    // commit on the release it follows, so the list stays in the order things
    // actually happened instead of the order they were typed.
    date: 'December 2, 2026',
    title: 'Waffle AI gets agents you can name, CodeHub\u2019s error helper works at last and says whose fault it was, a key of your own can answer instead of this device, and the fifteen fidgets move into the public kitchen',
    groups: [
      {
        label: '\u{1F9C7} A conversation belongs to somebody now',
        items: [
          'Waffle AI has agents: faces you make yourself, each with a name, an emoji or a colour or a photo, and instructions of up to 1200 characters. A chat belongs to the agent it was started with, the rail can be filtered to one of them, and a new chat starts as whoever you are looking at.',
          'Sir Waffle is not an entry in a table. He is the absence of one \u2014 a chat with no agent on it is his \u2014 which is why nothing had to be migrated, why a chat whose agent was deleted comes back to him rather than going nowhere, and why deleting an agent can tell you how many conversations that will happen to.',
          'The persona is built inside the turn that knows what it is carrying, so an agent\u2019s instructions reach the model in the same prompt as the house rules, the attached-file rule and the identity guard \u2014 in that order, with the guard last, because the guard is the part a small model is most likely to read as an example of the rules above it.',
          'A ceiling was quietly undoing all of that. The server cut the system prompt at 1500 characters; a prompt carrying an agent and a file measured 1702, and the worst case this client can build measured 3068, so the attached-file rule and the identity guard were being sliced off the end of every one of them. The ceiling is 4000 now, chosen by measuring what the client can produce rather than by picking a round number, and the test recomputes that worst case and asserts both rules survive it.',
          'An avatar is re-encoded down a ladder of sizes until one fits inside 48 KB, instead of being checked against a limit and silently thrown away at save time. A photo you chose is a photo that appears. Twenty-four agents at that budget is 1.1 MiB, against the roughly 5 MiB a browser origin gives.',
          'Agents are stored apart from the conversations, and export to a file of their own. That file holds no keys, and neither does the conversation export, for a reason given below.'
        ]
      },
      {
        label: '\u{1F647} CodeHub\u2019s error helper works, and it says it was ours',
        items: [
          'The helper that explains a runtime error and offers a fix has answered \u201cnot yet\u201d for four releases. The model behind it was announced, and never shipped. Every person who hit it got a shrug.',
          'It runs now, on IBM Granite 4.0 H-350M. That is a repository IBM actually publishes \u2014 ibm-granite/granite-4.0-h-350m-GGUF \u2014 at Q4_K_M, 213 MB read off that repository\u2019s own file tree in bytes rather than computed from a parameter count. It is under a third of the download the 1.5B coder it replaced would have cost, and it needs nothing bought, installed, configured or signed up for.',
          'Three earlier notes reserved this job for \u201cGranite Code 0.5B\u201d, which was never a model anybody could download. Those notes are left exactly as they were written, because they were true of the release that carried them and rewriting them would make the record say something that did not happen. This entry supersedes them.',
          'The first time the helper runs it now says so out loud. The explanation of four releases of \u201cnot yet\u201d existed, as a comment in the source, where nobody who pressed the button could read it. It is a card in the helper: that this was ours, that it was not your code and not your device, and that nothing was ever on you to fix.',
          'It shows once, and the flag that remembers it is a literal rather than the release number, so the next release does not apologise to everybody all over again. A note that comes back is a note people stop reading. If this browser will not keep the flag, the card shows again rather than the helper failing to open.',
          'The card is built without writing markup from a string, in a kitchen where most panels do write markup that way, because the copy is the part that has to be exactly right and a test now reads it off the mounted element.'
        ]
      },
      {
        label: '\u{25C9} A ninth cupboard, and fifteen things to do with your hands',
        items: [
          'Fidgets & Gimmicks is public: Pop-It, Bubble Wrap, Fidget Spinner, Fidget Cube, Infinite Bubble, Stress Ball, Newton\u2019s Cradle, Zen Garden, Satisfying Clicker, Gear Train, Switch Board, Spinner Ring, Sand Timer, Magnetic Putty and Kaleidoscope. The kitchen is nine cupboards and 135 utilities.',
          'They were built in the test kitchen first and graduated as one cupboard rather than as fifteen separate arrivals, which is what the staging lists exist for: a shelf can be opened, played with and thrown away where a mistake costs nobody anything, and then moved across whole.',
          'Both staging lists are empty as a result, and that is pinned rather than assumed. The test kitchen now resolves to the identical array as the public one \u2014 by identity, not merely by count \u2014 so whatever is staged there next cannot quietly change what the public page resolves to.',
          'None of them reaches a network, asks for a permission, or holds an account, and all of them use the kitchen\u2019s own sound effects and the same cozy panel every other utility opens in.',
          'They keep no state between visits. A best sheet of bubble wrap or a clicker combo lives as long as the tab does and no longer, because a fidget with a saved score in it has stopped being a fidget and started being a leaderboard.',
          'Nineteen tests drive them in a DOM: every one mounts, cancels the animation frames it asked for, and refuses an unknown id rather than falling through to another cupboard. Pop-It pushes a bubble through and flips, the cradle moves only its two end balls and hands momentum across the middle three, the spinner decays under friction, the sand timer runs down from whichever half is full.'
        ]
      },
      {
        label: '\u{1F511} A key of your own can answer instead',
        items: [
          'Settings, under AI Models, has a row for your own key. Paste one for a provider you already have and the same chat, the same error helper and the same writing tools ask that provider instead of this device. Nothing else about the kitchen changes, and nothing about it is required: the models that run here are still the default, with no account and no bill.',
          'Fifteen presets, most of them OpenAI-compatible because that is the shape almost every provider answers now, plus Anthropic\u2019s own wire, plus any endpoint at all that answers a chat-completions request \u2014 a proxy, a company gateway, a box under your desk. Ollama, LM Studio and llama.cpp server are on the list as local.',
          'No model name is written down anywhere in this. The list is fetched from the provider, and a name can be typed in by hand for one that has no list endpoint. A name hardcoded today is a 404 next month, and a 404 reads to the person holding the key as \u201cyour key is broken\u201d \u2014 which sends them off to rotate a key that was never the problem.',
          'It goes at the front of the fallback chain that already exists, rather than in place of it. If the key runs out of credit, or the host is down, or the model name is wrong, the models on this device still answer behind it. A key that stops working costs you the bigger answer and not the feature.',
          'A turn carrying a photo does not go to your key at all. The request this path sends is text, so a provider that could see the picture would be shown none of it, and describing nothing confidently is the one failure this kitchen refuses to have.',
          'An answer from your key is allowed to be longer. A turn here asks for 520 tokens, or 320 when the context is tight, because a 350M model on a CPU-only tablet has a device budget and a reader\u2019s patience; a model on somebody else\u2019s hardware has neither. The reply-token budget in Settings still wins if you moved it, on this path as on every other.',
          'A failure from a provider is sorted into the four things that can actually be wrong with a key \u2014 refused, not permitted, out of credit, unreachable \u2014 and each comes with what to do about it, because \u201cthe provider answered 429\u201d on its own is a number and not an instruction.'
        ]
      },
      {
        label: '\u{1F6E1}\u{FE0F} What is done with the key, and what is not',
        items: [
          'This is the only place in the kitchen that holds somebody else\u2019s secret, so it got the most testing and the least cleverness. The key is stored in this browser, in plain text, and sent only to the endpoint you named. There is no server here to send it to; this is a static site.',
          'Plain http is refused everywhere except this machine, so a key cannot cross whatever network you are on in the clear. A URL with a password embedded in it is refused outright, and a trailing slash is taken off so no endpoint ends up with a double one.',
          'On screen the key shows its first and last four characters and nothing between. It is never rendered into markup as plain text, and it is never placed in the object that describes an attempt \u2014 that object goes to the log, to the failure list and through a callback, so the key is read at the moment it is used instead, and a key removed in another tab in the meantime is not sent.',
          'Anything a provider says is scrubbed on the way to a log or a screen. A provider that echoes the Authorization header back inside a 401 body is not a hypothetical, and a provider\u2019s own error text is the one thing here printed verbatim that this kitchen did not write.',
          'A write the browser accepts and does not keep is reported as a failure rather than as saved. Private windows and a full storage quota both do that. A form saying \u201csaved\u201d over a key that is not there is the same failure this release apologises for above, wearing a different face.',
          'Editing a provider without retyping the key keeps the key, and the field says so. Being made to paste a secret again in order to change a nickname is how keys end up in clipboards, in a password manager twice, and in screenshots.',
          'There is deliberately no export of keys, and no import of them. The conversation and agent files you can download hold none, because a JSON file sitting on a disk is where a key goes to leak. Clearing site data removes it, and anybody else using this browser profile can read it, so this is not the place for a key you cannot afford to rotate. The panel says all of that where you paste it, not in a help page.'
        ]
      },
      {
        label: '\u{1F9EA} Sixty-eight tests, and two real bugs they found',
        items: [
          'The suite is 722 tests, of which 696 pass and 26 fail, and all 26 are the same browser-only failures that were there before this release: the code runtimes and the service-worker page, which need a real Chromium and a real worker rather than a DOM.',
          'The settings panel for a key of your own is lifted out of the app source and clicked in a real DOM, because nothing else in the suite can reach it \u2014 the app file opens with a stylesheet import that only a bundler understands. That is awkward, and it is the reason the panel has a test at all: it found that showing the key you had just pasted re-rendered the form from what was saved, and what had been typed into a form that was not yet saved was not saved, so the key you were looking at disappeared.',
          'It also found a control that did nothing. The reply-token budget in Settings is applied inside each local engine, so the new path did not apply it at all and the slider was dead on exactly the route where a longer answer costs the visitor least.',
          'A model name arriving from a provider is rendered as text and never as markup. That list comes off the network from an endpoint you named, which is one step removed from trusted, and the panel writes markup \u2014 so the line between a strange model name and script running in the kitchen is one escaping call, and it is a test now rather than a habit.',
          'The stream reader is tested against the awkward shapes rather than the tidy one: an event split across two network reads, CRLF line endings, two data lines inside one event, a comment line, and a provider that closes the stream without a final blank line. Splitting an event across reads is what a network does ordinarily, and a reader that only handles the tidy case loses the last word of an answer.',
          'The apology card is mounted for real inside CodeHub and asserted line by line, including that the model it names exists in the registry, that its size is measured rather than computed, and that it carries no promise of a later release. That last check is the one that would have caught this four releases ago.'
        ]
      },
      {
        label: '\u{26A0}\u{FE0F} What is still rough',
        items: [
          'Neither the agent screen nor the key panel has been rendered in a real browser. Both have been driven in a DOM, which catches a name that is not in scope and a button that does nothing, and does not catch a layout that will not fit a phone.',
          'Granite 4.0 H-350M has never actually been loaded here. It is pinned to a repository that publishes it, at a size measured from that repository\u2019s own file tree, and no download of it has completed on this device. That is the same class of claim 1.3.2 took the word \u201cRecommended\u201d off a model for, and it is stated rather than hidden.',
          'No provider has been reached from the key panel. Every request it builds is tested against a stub answering in the shape that provider documents, and a real key has not been spent on one.',
          'A reasoning-only model still answers with nothing, and a provider\u2019s reasoning-only model can now do it too. The failure is named rather than shown as a blank reply, and it is still a failure.',
          'Whether ONNX Runtime loads is still a reasoned fix rather than an observed one, for the same reason as 1.3.2: it has not been watched working.',
          'Thirteen of the eighteen entries in the model table still carry sizes computed from parameter counts rather than measured from a file. They are labelled as arithmetic where they are shown.',
          'SmolLM3 3B is still over the budget the one real device log this kitchen has, at every quantisation its range allows.',
          'Two screens still share one 80-line log with no filter and no search, so a busy turn can push the line you wanted out of the buffer before you read it. The games cupboard still has no log button and is not instrumented.',
          'None of the fifteen fidgets has been opened in a real browser either. They are driven in a DOM, which is enough to prove a spinner decays and a cradle conserves momentum, and not enough to prove any of them looks right or runs at sixty frames on a phone.'
        ]
      }
    ]
  },
  {
    version: '1.3.2',
    // The date this release was actually published, read off the release itself
    // rather than carried over from the entry above it. It was written as
    // November 28 first, to stay monotonic with 1.3.1 — which is a date chosen
    // for how it looks next to its neighbour instead of one measured, and the
    // changelog is the one place on the site where every number is supposed to
    // have come from somewhere.
    date: 'November 29, 2026',
    title: 'Every size in the model table is in one unit, the menu says what was observed instead of what a page claimed, and the AI\u2019s fallback order is yours to rearrange',
    groups: [
      {
        label: '\u{1F9E8} One line took out every local runtime, and only a browser could see it',
        items: [
          'A desktop Chromium ran this kitchen for the first time, and the first thing it found was a crash: ReferenceError: mmprojUrl is not defined. Every WLlama turn threw it, with a photo attached or without one, including the text-only CPU safety net that has no projector anywhere near it. Four runtimes in the chain, one free variable.',
          'The binding was declared inside the loader closure and read afterwards in the function containing it, to decide whether to read the attached photos as bytes. A const in a nested scope is not visible in the enclosing one, so that read could never have worked \u2014 not on some devices, not on slow networks, never. node --check passes it, the minifier preserves it, and every test this repo had read source instead of running it, which is how it shipped in 1.3.1 and lasted a whole release.',
          'Both declarations now live in the function that needs them. A photo sent to a model that cannot see is refused before any weights are fetched, which the old placement did not do: it downloaded a language model and then threw.',
          'The bug class is a test now, not a lesson. tests/closure-scope.test.js blanks comments and literals, matches every function body by counting brackets, and reports any name declared in a nested body and referenced in the enclosing one, across the four largest files in the kitchen. It is pointed at the unfixed code in its own fixtures first, because a scanner that gives a clean bill of health for the bug it was written to catch is worse than no scanner, and that is exactly what the first version of this one did. It needed the fixture to be found out.',
          'The ONNX models failed differently and for a related reason: a failure being quietly converted into a wrong fact. resolveOrtWasmPaths() answered null for four unrelated situations \u2014 no runtime directory on this origin, a build that does not match the copy of onnxruntime-web transformers.js pins, a .mjs the host serves as its 404 page, and one that could not be re-wrapped as a blob \u2014 and the caller could not tell them apart, so it gave up and left ONNX Runtime on its own default. That default is dist/assets/, the one directory the build deliberately empties of ONNX runtimes to keep 27 MB out of a deploy. The request cannot succeed, and what reaches the log is SyntaxError: Unexpected end of input, with nothing naming the path that caused it.',
          'It now says which of the four happened, and falls back to the directory itself when only the re-wrap failed \u2014 still the right build, just not blob-wrapped. A directory is refused only when its version is known to be wrong; a missing version file still means the copy is trusted, which is what that check has always meant. A failure is no longer cached for the session, and the cache is keyed on the device profile, because the profile picks the build and a declared OS can change mid-session.',
          'The fallback chain also stopped swallowing its own measurement. A detection that threw was made indistinguishable from a device that has no GPU, so every GPU step was skipped \u2014 and then a later detection succeeded and the same log reported the adapter as found and verified. The fallback still runs the turn, but it is marked as a failed measurement and the error is logged next to its consequence.'
        ]
      },
      {
        label: '\u{1F4CF} Four sizes were wrong, and they were wrong in two different ways',
        items: [
          'The table has one field for how big a model is, and it did not have one unit. Sizes copied from a repository page arrive in decimal MB, because that is what those pages print, while the number a visitor is shown is divided by 1024 twice \u2014 MiB. Two units in one field means the fit check was weighing some models against a budget in a unit they were not measured in.',
          'Four entries were re-read from their repositories\u2019 own file trees in bytes and converted: Qwen 2.5 1.5B, SmolLM2 360M, MiniCPM-V 4.6 and SmolLM3 3B. Each now carries a field saying its size was measured, because a size nobody re-measured should not look like one that was. The other fourteen still carry figures computed from parameter counts, and still say so.',
          'MiniCPM-V 4.6 was priced at 529 plus 1110. Those are the right two files in the wrong unit: the language model is 529,101,504 bytes (505 MiB) and its projector is 1,108,746,944 (1057 MiB). The total it is budgeted at is 1562 MiB, not 1639.',
          'SmolLM3 3B was 2530 and is 2414 \u2014 the same Q6_K file, counted properly.',
          'SmolLM2 360M was the expensive mistake. It could only be fetched at full 16-bit: 692 MiB for a 360M model, on a phone, when the same repository publishes Q4_K_M at 258 MiB. It now leads with Q4_K_M and is allowed up to Q8_0. A model that would not load and a model that was only ever offered at a size the device could not hold look identical from the outside, and only the file tree tells them apart.',
          'Qwen 2.5 1.5B asked for a quantisation its repository does not publish at all \u2014 there is no Q3_K_L in it \u2014 so every load paid a pass through the fallback and then reported a quant that was not the one asked for. It asks for Q3_K_M now, which exists.',
          'Correcting the 360M\u2019s size moved it up the menu, because the menu is ordered by what a model costs to fetch. Nothing was added or removed.'
        ]
      },
      {
        label: '\u{1F3F7}\uFE0F The menu stopped claiming things nobody had checked',
        items: [
          '1.3.1 put the word Recommended on MiniCPM-V 4.6. That model has never loaded in this kitchen, on any device. The word came from a repository page that looked convincing, which is exactly how a claim like that gets written down.',
          'It is gone. The badge says what is known: vision and chat, never loaded here, and the size it will cost.',
          'Meanwhile the three models that *have* been watched working on real hardware \u2014 Qwen 2.5 0.5B, Qwen 3 0.6B and Falcon 3 1B \u2014 carried nothing at all. They say \u201Cseen working\u201D now.',
          'Qwen 3 0.6B used to be badged Most reliable, \u201Cby testing on real devices\u201D. The one real device log this kitchen has ever been given shows two turns on it returning 34 chunks with 0 reply characters, and another with 97 chunks and 28. It is a reasoning model: its thinking arrives in one field and its answer in another, and the reader only ever took the second. Its badge now says it was seen working *and* that a reply can come back empty, because both are what was observed.',
          'Each entry carries an evidence field behind this: device, repo, or nothing. A badge is not allowed to claim a model is recommended or reliable unless somebody ran it, and a test says so \u2014 which is the only reason this correction will survive the next model being added.'
        ]
      },
      {
        label: '\u{1F9ED} What the AI falls back to is now yours to rearrange',
        items: [
          'Settings \u2192 AI Models has a fallback order under the experienced-user unlock. Five runtimes, in the order they will be tried: the NPU if a browser exposes one, ONNX on WebGPU, WLlama on WebGPU, WLlama on the CPU, ONNX on the CPU.',
          'Left alone it works exactly as before: the device decides, and a device that cannot do something is not asked to. Moving any step pins the whole order, and one button puts it back to automatic.',
          'The part that matters is that a pinned step is attempted even when this session\u2019s device facts rule it out. Those facts have been wrong here: one session on one tablet reported a WebGPU adapter and the next reported none at all, with the GPU marked unusable. Somebody whose model will not load should be able to say \u201Ctry the GPU anyway\u201D without being argued out of it by a boolean measured in a different session.',
          'Such a step is marked forced on screen and in the log, and it is not free: a forced GPU attempt can hang or crash the tab. That is the trade, and it is the visitor\u2019s to make rather than the kitchen\u2019s.',
          'Runtimes the device rules out are still listed, at the bottom, rather than hidden. An invisible option cannot be chosen, and \u201Cwhy did it never try the GPU?\u201D had no answer on screen before this.',
          'A photo is the one thing that ignores the preference. Images have to reach a model that can see them, and \u201Ctry a different runtime first\u201D must never become \u201Canswer about a photo you were not given\u201D.'
        ]
      },
      {
        label: '\u{1F39B}\uFE0F Six controls beyond temperature',
        items: [
          'Top-p, top-k, min-p, repeat penalty, seed, and a reply token budget \u2014 each with its own switch, behind the same unlock that already guarded temperature. Unlocking temperature unlocks these; an unlock earned earlier still works.',
          'A control that is Off sends nothing at all. Not a default, not a zero: the parameter is absent, so a reply from an untouched row is byte-for-byte what it was before the row existed. That was the condition for adding them, and a test pins it.',
          'They reach two different engines and the two do not take the same list. WLlama hands the whole request to llama.cpp, so all six go through. The browser ONNX path takes top-p, top-k, repeat penalty and seed, and has no min-p \u2014 so min-p is left out there rather than mapped onto a number that means something else.',
          'Below about 0.15 temperature, sampling is switched off and a nucleus or top-k number is carried to the engine and ignored. The log says greedy:sampling_ignored when that is what happened, because a setting that was never live should not look like one that was.',
          'The seed is the useful one for a model that loops: same seed, same prompt, same reply, which is the only way to compare two settings honestly on a device that takes half a minute a turn.',
          'The reply budget replaces what the caller asks for but never beats the context window \u2014 a bigger allowance cannot make a 1024-token window bigger, and shrinking the reply is still what keeps a long prompt from overflowing it.'
        ]
      },
      {
        label: '\u{1F4DF} The log says what actually happened',
        items: [
          'The quant that loaded and the quant that was asked for are now two fields. They were one, and it reported the preset you had selected as though it were the file that ran \u2014 which is wrong precisely when a repository lacks the first choice, the case a load failure usually is.',
          'Each turn says where its bytes came from: the on-device cache, this site, or Hugging Face. \u201CIt would not load\u201D is three different problems depending on that answer.',
          'Two firsts instead of one. The first chunk the stream produced at all, and the first character of a visible reply. On a reasoning model those are half a minute apart, and reporting only the second made a model that was thinking indistinguishable from one that had hung \u2014 and divided a tokens-per-second figure by the wrong start.',
          'Reasoning characters are counted separately, and a turn that produced thinking and no reply is flagged as having discarded it. That is a diagnosis, not a fix: the reply is still thrown away, and the log now says so instead of reporting an empty answer as though the model had nothing to say.',
          'The whole fallback chain is written down before any of it runs, with each attempt numbered, timed and marked forced or not, and one line for the attempt that answered. A log that only recorded the attempt which threw could not explain the ones that were never made.',
          'Failed turns keep their error class and message. The caller measured both and the code that formats the line dropped them, so the one line worth reading said only outcome=failed.',
          'Nothing in any of this is invented: a value nobody measured reads as unknown.'
        ]
      },
      {
        label: '\u26A0\uFE0F What is still rough',
        items: [
          'It has run in a real browser now, once, and the first thing it found was a crash that took out every local runtime. One desktop Chromium 158 session on Windows, with a verified WebGPU adapter and no NPU. That is still one device: the controls, the fallback order and the log lines have been exercised on hardware exactly once, by the person who reported the crash.',
          'A reasoning model still answers with nothing. This release names that in the log and on the badge of the model that does it. It does not stop doing it \u2014 that needs the reasoning fields passed to the loader and the thinking surfaced on screen, which is a bigger change than a version like this should carry untested.',
          'Fourteen of the eighteen table entries still carry sizes computed from parameter counts rather than measured. They are labelled as arithmetic where they are written, but they are estimates.',
          'SmolLM3 3B is over the budget a tablet like the one that produced this kitchen\u2019s only device log reported, at every quantisation its range allows. It is on the menu because it fits some devices, not because it fits that one.',
          'Two screens share one 80-line log with no filter and no search, so a busy turn can push the line you wanted out of the buffer before you read it.',
          'A vision turn still fetches its projector from Hugging Face even when the language model is served from this site, and the projector is larger than the model it belongs to.',
          'The games cupboard has no log button, and its utilities are not instrumented.',
          'Whether ONNX Runtime loads now is a reasoned fix, not an observed one. The path it was left on could not work and the reason it was left there is logged, but no browser has yet run the WASM backend to completion in this kitchen \u2014 the desktop that found the crash reached the backend error and no further.'
        ]
      }
    ]
  },
  {
    version: '1.3.1',
    date: 'November 28, 2026',
    title: 'MiniCPM-V 4.6 is the recommended model and can actually see, SmolLM3 3B joins the menu, and the console log went back to being a test-kitchen instrument',
    groups: [
      {
        label: '\u{1F9E0} The model menu changed at both ends',
        items: [
          'The public menu is eight models now, and it still reads cheapest download first \u2014 which is the only order anybody reads a list of models in on a tablet.',
          'MiniCPM-V 4.6 1.3B is the recommended one and its badge says so. OpenBMB built it for phones \u2014 iOS, Android and HarmonyOS \u2014 out of a SigLIP2-400M vision encoder over a Qwen 3.5 0.8B language model. Apache 2.0, and it reads one image, several images or video.',
          'SmolLM3 3B joins it, imatrix-quantised from HuggingFaceTB\u2019s original. It is the heaviest thing on the public menu: from ~1.92 GB at Q4_K_M, and ~2.53 GB if its range is allowed to climb to Q6_K.',
          'Qwen 3.5 0.8B comes off the menu. It is not deleted \u2014 the table keeps every model it has ever had, because CI, the pre-cache budget, the source reports and a visitor\u2019s stored preference all read it by id. Its badge says what it is now: off the menu, still the ONNX vision engine.',
          'Both new entries carry repository paths and file sizes read off the repositories themselves rather than scaled from a sibling in the table. That is the bar the four models above 1.7B are still held behind, and these two clear it: openbmb/MiniCPM-V-4.6-gguf and bartowski/HuggingFaceTB_SmolLM3-3B-GGUF both exist, and both publish the quant named here.',
          'Adding them falsified two claims that were not code. The 1.7B\u2019s badge said "Biggest on the public menu", which a 3B makes false, and a superlative the picker repeats on every open outlives the edit that broke it \u2014 so no badge on the menu claims one now, and a test says so. The test kitchen\u2019s menu stopped being writable as "the public list, then the four" for the same reason: a 3B at 2.53 GB outweighs every model held back for testing, so appending them would have buried a 1.5 GB download under a heavier one. It is written out in cost order instead.'
        ]
      },
      {
        label: '\u{1F4F7} Vision now carries its projector',
        items: [
          'A vision model is only a vision model if the projector travels with it. MiniCPM-V\u2019s eyes are a second file \u2014 mmproj-model-f16.gguf, 1.11 GB \u2014 and WLlama loads it beside the language model, so the entry names it and the loader passes it.',
          'The projector is fetched only for a turn that has a photo in it. Loading it for a text turn would cost 1.11 GB twice: once in download, again in heap.',
          'A model asked about a photo it was never given now refuses instead of answering. Describing an image the model cannot see produces fluent nonsense, and the caller still has a real vision path left to fall through to.',
          'Photos attach to the turn being answered rather than to an older one, and they travel as bytes: the picker hands over data: and blob: URLs, so reading one is a local decode rather than a download. A photo that cannot be read is an error naming which one, not a turn that quietly loses it.',
          'Qwen 3.5 0.8B stays in the chain behind MiniCPM-V, as the transformers.js path that has been working since it was added. A projector that will not load is not the end of attaching a photo.',
          'The budget counts both files. Pricing a vision model as its language file alone would under-state what a device has to hold by 1.11 GB, which is most of a phone\u2019s wasm budget \u2014 so the entry says 1.64 GB, and the badge and the line under it say the same number the fit check weighs.',
          'A resolver picking the smallest allowed quant out of a repository could have loaded the projector and called it a model, since both files end in .gguf and sit side by side. The candidate filter already excluded anything named mmproj; a test pins that now, because it is the only thing between a vision repo and a 1.11 GB clip encoder being served as a chat model.'
        ]
      },
      {
        label: '\u{1F4DF} The console log is a test-kitchen instrument again',
        items: [
          'In the build that gets tried it is exactly what 1.3 made it. In the public kitchen nothing is recorded, nothing is printed, and no panel is rendered over a buffer nothing writes to.',
          'It earned its keep and this is not a retraction: the log is how a reasoning model discarding its own thinking, and a browser that stopped exposing a WebGPU adapter, were both found. But a shipping kitchen does not need to keep paying for it on every visitor\u2019s device \u2014 an object allocated per utility mount and per AI turn, on a page whose job is a calculator.',
          'The device report is not part of this and did not move. \u{1F4DF} Device details & full warning still shows the cores, the RAM, the wasm budget, OPFS, the storage estimate, whether llama.cpp\u2019s WebGPU is safe, and what the adapter actually reported. It is painted from the diagnostics directly and reads nothing from the log buffer.',
          'One gate covers the buffer and the console together, because a gate spread across a hundred call sites is a gate that gets missed somewhere. It is set once at boot, from the same build flag the rest of the build uses, before the first instrumented mount can run.',
          'The module\u2019s own default is on, which looks backwards for a gate that is off in public. It is deliberate: this module is unit-tested in Node, where there is no document and so no build flag to read, and a default of off would silence every test that asserts a line was recorded. The app is the only place that knows which kitchen it is, so the app says so once.',
          'Turning the gate off empties what the buffer had already collected. A gate that left the old lines behind would hand the next reader a log from a kitchen that does not have one.'
        ]
      },
      {
        label: '\u{26A0}\u{FE0F} Known rough edges',
        items: [
          'Nothing here has run in a real browser. The projector path is new code against a runtime API that does exist \u2014 mmprojUrl on the load, and image bytes beside text in a chat completion \u2014 and it is proven by tests that read the source and the table, not by a photograph being described on a device.',
          'MiniCPM-V 4.6\u2019s language model is Qwen 3.5 0.8B, and the stream reader still only takes delta.content. If that model thinks before it answers it hits the bug Qwen3-0.6B did: chunks counted, characters not, and a time-to-first-token that is really time spent thinking. That is known and unfixed, and it now sits on the recommended model, which is a worse place for it than it was.',
          'The projector is fetched from Hugging Face even when the language model is served from this site. A pre-cached same-origin copy of the mmproj is not wired, so an offline device gets the model and not its eyes.',
          'Qwen 3.5 0.8B is no longer pre-cached: the download script walks the menus, and it is on neither. Its ONNX weights were always fetched at run time, so the photo fallback is unaffected \u2014 but a GGUF copy of it will not be waiting on a device any more.',
          'SmolLM3 3B is up to 2.53 GB, on a device whose measured wasm budget was 1843 MB. The fit check says so and loads anyway, which is the honest behaviour and still a slow one.',
          'Image generation is still paused, for the reason 1.3 gave: the engine needs WebGPU, and a browser that stopped exposing an adapter has nothing for it to run on. It is one function, and bringing it back is one line.'
        ]
      }
    ]
  },
  {
    version: '1.3',
    date: 'November 28, 2026',
    title: 'Waffle AI keeps your conversations now, image generation is paused, and the kitchen started reporting what it actually does instead of what it assumes',
    groups: [
      {
        label: '\u{1F9C7} The overhauled Waffle AI layout: a rail of saved chats',
        items: [
          'The two-pane panel is here for everybody. Open Waffle AI and there is a rail of saved chats beside the conversation, holding up to 60 threads, with a count of how many are kept, a New chat button that starts a fresh one instead of destroying the one on screen, and a row per thread that opens it.',
          'Threads can be renamed by hand and a hand-made name is never rewritten from the messages. They can be deleted one at a time, which asks first, or all at once. The whole rail can be exported to a file and imported back, so a conversation is not trapped in one browser.',
          'Coming back reopens the last conversation that actually had something said in it \u2014 but only when nothing is on screen, because landing somebody in an older chat in the middle of one they are typing would be worse than not saving at all.',
          'The rail re-reads the store every time the panel opens rather than trusting the list already in memory. Another tab may have imported a file, and a rail that only ever shows what this tab wrote is a rail that lies by omission.',
          'Everything stays on this device. The store is IndexedDB with a localStorage fallback and a memory fallback behind that, and the pill in the rail names which one the browser actually allowed rather than the one that was hoped for. Nothing is uploaded anywhere.',
          'It is one function. keepsChatHistory() is read by both the markup and the store, which is what stops the two disagreeing \u2014 a rail that renders with no store behind it, or a store writing chats nobody can open, would each be worse than neither.'
        ]
      },
      {
        label: '\u{1F500} What did not come with it',
        items: [
          'The four models above 1.7B are not on the public menu. The layout and the model menu read the same build flag through two different functions, and only one of them moved: those models have repository paths that have not been checked from anywhere that could reach Hugging Face, so nobody should be asked to download them yet.',
          'A test renders the public panel and asserts none of the four appear in it, because unifying two flags that look like one decision is exactly how that would leak.'
        ]
      },
      {
        label: '\u{1F3A8} The honest update: image generation is paused',
        items: [
          'It is off, and this entry is not going to dress that up as anything else. The engine behind it needs WebGPU and has no fallback for a browser that does not expose it, so on those devices the picker was offering a run that could not finish.',
          'That stopped being theoretical. A real device reported no WebGPU adapter at all \u2014 not an adapter missing a feature, but no adapter, `hasWebGPU=no` \u2014 after previously reporting one. When the browser stops exposing the API, there is nothing for the image engine to run on and no CPU path to fall back to.',
          'Asking for an image now gets a plain sentence saying it is paused and why, instead of a progress bar that announces "Preparing\u2026" and then has nothing to prepare. The question is still echoed into the chat, so the thread reads as answered rather than dropped.',
          'The pause is one function that every image surface reads, in the image module rather than scattered through the panel. Bringing it back is a one-line change, which is the only reason pausing it is a reasonable thing to do rather than deleting it.',
          'The Settings picker no longer shows a row of greyed-out models either. A disabled picker says "your device cannot"; the truth here is "this is off", and those are different claims.'
        ]
      },
      {
        label: '\u{1F4DF} Every utility now says what it actually did',
        items: [
          'Open any of the 105 utilities outside Games & Fun and the browser console reports it: the tool, the cupboard, how many milliseconds the mount really took, whether it handed back a cleanup function, and on failure the real error name rather than a paraphrase. Games & Fun is excluded because those are animation loops, where a line per frame would cost more than it reports.',
          'Because a tablet has no console at all \u2014 Android and HarmonyOS Chrome ship no DevTools \u2014 the same lines are kept in a bounded buffer of the last 80 and rendered on screen under the device report, with a copy button that puts them on the clipboard with a header naming the build. A diagnostic that only works where there is a keyboard is not a diagnostic for the devices that need it.',
          'Every value in those lines comes from somewhere real: performance.now() around the call that ran, the token fitter that fitted the prompt, the Response object the browser handed back, navigator.storage.estimate(). Where a value is not available it prints unknown. A content-length is absent on chunked and compressed responses, so a byte count is only reported when something measured it, and the line says which of the two it was.',
          'A fabricated number in a debugging tool is worse than no number, because it gets believed. That rule is the reason the log reads the way it does.'
        ]
      },
      {
        label: '\u{1F50D} The device report stopped guessing about the GPU',
        items: [
          'It now records the whole WebGPU feature list and the limits that say whether an adapter is real hardware, rather than reading one feature and one description string. That separates two situations with opposite conclusions: a translated or software adapter, which no setting will fix, and a genuine adapter with one feature withheld, which is a browser decision.',
          'Wording that claimed more than was measured now claims less. Nothing says the GPU lacks FP16 any more, because what a web page can measure is what the browser exposes through WebGPU \u2014 and a driver can support FP16 while the browser still does not surface it.',
          'Each AI turn is logged too, with the context window it was given, what the prompt cost, whether the runtime slot was reused or freshly loaded, and how much window was left. Those lines are written before the request as well as after, because a turn that hangs never reaches an after.'
        ]
      },
      {
        label: '\u26A0\uFE0F Known rough edges',
        items: [
          'Qwen3 0.6B is a reasoning model and this kitchen does not yet read its reasoning. It thinks first, the thinking arrives in a field the stream reader does not look at, and the visible reply can come out nearly empty \u2014 one real run took 33 seconds to a first visible token and returned 28 characters. The runtime exposes three parameters for exactly this and none of them are being passed yet. Qwen 2.5 0.5B is unaffected and is the better choice on a slow device until this is fixed.',
          'Two of the telemetry numbers understate a reasoning model for the same reason: time to first token is really time to first visible token, and tokens per second counts only visible tokens.',
          'Waffle AI has been reported freezing after three or four replies on a machine with a capable GPU. It is instrumented and not fixed, and the cause is not confirmed \u2014 the obvious suspect could not be checked by reading the runtime, because the state in question lives inside the wasm module.',
          'A device without cross-origin isolation runs single-threaded, because a static host sends no COOP/COEP headers. That is roughly one core of however many the device has, and it is a deliberate trade rather than an oversight.',
          'Nothing in this release was exercised in a browser by the person writing it. The on-screen panel is proven by tests that read the source and by its module running outside a browser, and not yet by a visitor tapping it.'
        ]
      }
    ]
  },
  {
    version: '1.2.12',
    date: 'November 27, 2026',
    title: 'Chat runs about twice as fast on a CPU, an interrupted download now continues instead of restarting, and the device report was budgeting a heap that did not exist',
    groups: [
      {
        label: '\u{1F4AC} The chat runtime moved to Wllama 4, and the speed is not a rounding error',
        items: [
          'Generation is 2.1 to 2.5 times faster and prompt processing 2.4 to 2.8 times faster on Chrome’s CPU path, on the runtime’s own benchmarks against the version this kitchen was on. Firefox gains a little less, Safari less again.',
          'The gain comes from two things that were simply not turned on: llama.cpp’s SIMD and relaxed-SIMD kernels, and a 32-bit memory build in place of Memory64. Nothing about how a reply is produced changed, which is why the whole upgrade needed no code change at all.',
          'It matters most on the devices that need it most. A phone or a tablet with no usable GPU runs every token through one WASM thread, so the CPU path is not a fallback there — it is the product.',
          'What it does not do is add threads. A static host sends no COOP/COEP headers, so SharedArrayBuffer is unavailable and the runtime stays single-threaded however many cores the device has. That trade was made deliberately: those headers would break every embedded game and every cross-origin asset in the kitchen.',
          'Speculative decoding arrived in the same release and is deliberately left off, because on a CPU it is usually slower — and a CPU is the only place most visitors are running this.'
        ]
      },
      {
        label: '\u{1F4E5} A download that gets interrupted now continues instead of starting again',
        items: [
          'A model file is a few hundred megabytes at the smallest and a couple of gigabytes at the largest, fetched over a phone radio by a tab the operating system is free to suspend. Losing that download near the end used to mean losing all of it.',
          'Progress is written every 256 MB as the file arrives, and an interrupted fetch continues from the last byte written rather than from zero, wherever the server and the storage both honour a range request. Five attempts in a row that produce no new bytes is what finally gives up.',
          'A file of 64 MB or more also arrives over several connections at once instead of one, which is the difference between a model taking four minutes and taking ninety seconds on a link that would otherwise idle between chunks.',
          'Loading a model that is already in on-device storage is about 2.8 times faster as well: the cache is read through a synchronous access handle straight into the runtime’s memory instead of being copied through the page first.',
          'None of this makes a first download small. It makes a second attempt cheap, which on a device that suspends tabs is the part that decides whether a model ever arrives at all.'
        ]
      },
      {
        label: '\u{1F9EE} The device report was budgeting a heap that did not exist',
        items: [
          'A real report from a real tablet said two things at once: that its GPU was verified, and that the chat runtime could not use it because the adapter has no FP16. The kitchen believed the first and ignored the second when it worked out how much memory a model could have.',
          'With a GPU present it budgeted 2 GB, on the reasoning that the weights would live in video memory and the heap only had to hold scratch. On that device the weights were never going to live in video memory, so the heap had to hold every one of them — and the budget described a machine that did not exist.',
          'The same confusion silenced the warning. Every guard that meant “unless the GPU can take it” read “an adapter exists”, so a model too large for the heap was attempted anyway with nothing on screen to say why. That is a hang with no explanation, which is the worst of the available outcomes.',
          'Both now key on the fact that was actually established: whether the runtime that will run the model can use the GPU. On the device that reported this, the heap budget moves from 2048 MB to 2662 MB — 614 MB of room an 8 GB machine was being told it did not have.',
          'The fix is not “make the number bigger”, and it does not only move it up. Treat the same device as a memory-tight phone and the budget becomes 1843 MB rather than 2048, because a tab the system is free to reap gets the conservative figure it should always have had. What changes in both directions is the ending: a model too large for the heap is refused in a sentence that names both numbers and the GPU that cannot help, instead of being attempted until the bar stops moving.',
          'No model on the public menu is near either figure, so nothing a visitor can pick today behaves differently because of this. What changes is that the number in the device report is the number the kitchen actually uses, which is the difference between a diagnostic and a decoration.'
        ]
      },
      {
        label: '\u{1F6AB} What did not change',
        items: [
          'Still 120 utilities across eight cupboards, all eight fifteen deep, and the games cabinet at 51. Nothing was added, moved or renamed.',
          'A GPU without FP16 still runs chat on the CPU. The runtime’s WebGPU backend requires that feature and nothing here changes it, so the gate that sends such a device to the CPU was always correct — it was only ever applied to the wrong number.',
          'Image generation is untouched: its engine, its progress reporting, the screen lock it holds, and the way an interrupted run is remembered and offered back are all exactly as they were.',
          'Still no accounts, no subscriptions and no uploads. A model is downloaded once to the device and runs there, and nothing typed into the chat leaves it.'
        ]
      }
    ]
  },
  {
    version: '1.2.11',
    date: 'November 25, 2026',
    title: 'Math & Numbers grows to fifteen, Lorem Ipsum becomes a file splitter that names its own pieces, and a reply costs less to watch',
    groups: [
      {
        label: '\u{1F522} Math & Numbers: five new tools, and every one of them shows its working',
        items: [
          'Equation Solver does linear, quadratic and two-equation systems. An answer arrives with the substitution it came from \u2014 x = (7 \u2212 22) \u00F7 3, not just 5 \u2014 and a quadratic brings its discriminant, its vertex, and its complex pair when the curve never reaches the axis.',
          'It refuses in sentences rather than dividing by zero. a = 0 on the quadratic tab says that is a straight line and points at the tab that solves it; two parallel lines say they never meet; two that are the same line say every point on them is a solution.',
          'Statistics Lab takes a pasted list and gives the whole picture: count, sum, mean, median, both quartiles, the range between them, outliers by the 1.5 rule, and a histogram of what you actually typed rather than of a smooth curve fitted to it.',
          'It says what it skipped instead of quietly dropping it, and it will not report a spread for a single number \u2014 a median of one value is a fact, a quartile of one value is a fiction.',
          'Matrix Calculator handles 2\u00D72 and 3\u00D73: add, subtract, multiply, transpose, determinant and inverse, with the matrices drawn in brackets rather than typed into a grid of labels. A singular matrix is told to be singular instead of being inverted into nonsense.',
          'Geometry Calculator measures nine shapes, flat and solid, and every measurement comes with the formula and the numbers substituted into it. A triangle gets Heron\u2019s formula from its three sides \u2014 and three sides that cannot form a triangle are refused rather than measured.',
          'Factors, GCD & LCM is the companion to the Prime Checker that was already here: prime factorisations with their exponents, the full divisor list, and GCD and LCM across a whole set of numbers, with a coprime set named as one.',
          'All five recompute as you type, not only when you press the button. The button is still there, because pressing a thing is a different kind of confirmation than watching a number change.',
          'They are built with the cupboard\u2019s own chunky controls like the ten that were already there \u2014 no browser dropdowns, no thin native sliders, no checkboxes.'
        ]
      },
      {
        label: '\u2702\uFE0F Lorem Ipsum is gone, and a file splitter took its place',
        items: [
          'The kitchen had one tool that generated prose nobody reads. It now has one that handles files people actually have, and the cupboard is the same size it was.',
          'The naming is the point of it, so it is the first thing on screen: a 23 MB notes.txt split at 5 MB comes out as notes.part01.txt, notes.part02.txt and so on. Extension last, so each part opens as the type it came from, with no renaming step before you can use any of them.',
          'What it deliberately does not produce is notes.txt.part1 or notes.txt.firstpart. Those are grouping names, and every one of them needs a rename before anything can open it \u2014 a tool that hands you twenty of those has handed you twenty chores.',
          'If you want the grouping names anyway, the switch is right there, and it says out loud that those parts will need renaming. The default is the one that does not.',
          'Part numbers are zero-padded, so a file manager sorts part02 before part10 and the twentieth piece is not waiting somewhere in the middle of the list.',
          'Files with no extension split cleanly, a leading dot is treated as a name rather than an extension so .gitignore stays .gitignore, and archive.tar.gz keeps the .gz it is actually opened by.',
          'Splitting never reads your file into memory \u2014 it slices it \u2014 so a file far larger than the device could hold still splits on it. The neighbouring text tools have a 20 MB reading limit for exactly the reason this one does not.',
          'Joining puts the pieces back in numerical order rather than in the order your file manager happened to hand them over, and it refuses a missing part, a duplicated one, a name with no part number, or pieces belonging to two different files. A joined file with a hole in it is worse than no file.',
          'It stops at 200 parts and tells you why, because a browser will not reliably hand over more downloads than that and quietly dropping some of them is the failure nobody can see coming.',
          'Every part name and size is listed on screen before anything downloads, and the browser will ask permission for multiple downloads \u2014 that is the whole operation, not something going wrong.'
        ]
      },
      {
        label: '\u{1F4AC} Waffle AI: showing the next word no longer costs the whole conversation',
        items: [
          'A reply arrives a token at a time, and the page used to rebuild the entire conversation for every one of them: each message\u2019s markdown parsed again, and every image in the thread destroyed and recreated. The cost of the next character grew with the length of the chat, which is backwards.',
          'A token now repaints the bubble it is arriving in, at most once per screen frame, and the conversation is rebuilt once when the reply finishes. Same streaming to look at, and far less work behind it.',
          'This is main-thread work, and main-thread work is what a phone spends its battery and its patience on. A long thread used to make every reply more expensive to watch than the last one.',
          'The part that could have broken quietly was the numbering: a code box is numbered by its place in the whole conversation, so repainting one bubble on its own could have left an older bubble\u2019s Copy button holding somebody else\u2019s code. It does not, and there is a test that clicks the buttons to say so.',
          'Image generation is untouched by this. It still reports on its own one-second clock, and that clock still paints directly rather than waiting for a frame \u2014 it is the signal an interrupted run is judged by.',
          'What this does not do is make the model faster. Tokens still arrive at whatever speed your device can produce them; this only makes watching them arrive cheap.'
        ]
      },
      {
        label: '\u{1F9FA} What did not change',
        items: [
          'The kitchen is 120 utilities across eight cupboards, up from 115, and for the first time all eight cupboards are fifteen deep rather than seven of them matching and one lagging behind.',
          'Every tool that was already here opens the way it did, including the ten in Math & Numbers that the five new ones joined. Nothing was moved to make room, and nothing was renamed.',
          'Still no accounts, no subscriptions and no uploads. Everything runs on your device, and the five new tools are arithmetic that never leaves it.',
          'The star of each cupboard still sits on its own plinth above the shelf, the games cabinet is still 51 games, and CodeHub still runs 41 of its 42 languages in the browser.'
        ]
      }
    ]
  },
  {
    version: '1.2.10',
    date: 'November 24, 2026',
    title: 'Every cupboard opens on its star now: Art Studio and seven others came off the shelf and onto a plinth',
    groups: [
      {
        label: '\u2B50 A plinth instead of a slot',
        items: [
          'The catalogue has named one utility per cupboard as its star since 1.2, and until now nothing on screen read that flag. Art Studio \u2014 layers, 18 brushes and a 4096 px canvas \u2014 sat on a shelf in Art & Coloring looking exactly like any of the fourteen utilities beside it, which is not what the tool a cupboard is known for should look like.',
          'A cupboard now opens on a plinth. The star sits above the shelves on a tile 108 px across against a shelf object\u2019s 82 \u2014 a third wider, and close to twice the area \u2014 in the cupboard\u2019s own colour, with its description under the name and an \u201COpen it \u2192\u201D on the tile. The shelves below hold everything else.',
          'The star comes off the row rather than being emphasised inside it, and that is the part which makes this a layout instead of a highlight: a cupboard reads as one flagship and the tools beside it, rather than fifteen equal tiles one of which glows. It also means a cupboard opens on the tool it is known for rather than on whatever happens to sort first.',
          'The description is why the plinth is bigger. A shelf label is forty pixels of name with no room for anything else, and \u201CMulti-layer Photo & Video NLE + WebM export\u201D is the difference between recognising Waffle Studio and wondering what it is.',
          'The heart sticker moved with the tile and kept its state, so a saved star is still saved on its plinth, and the plinth opens its tool through the same binding every other tile uses. Nothing about tapping a utility changed.'
        ]
      },
      {
        label: '\u{1F3F7}\uFE0F One badge, meaning the same thing everywhere',
        items: [
          'The badge names the cupboard: \u201C\u2B50 Star of Art & Coloring\u201D on the plinth. It is one sentence rather than one design, so the same badge cannot drift into meaning two different things in two different places.',
          'The same tool as a guest keeps the shelf it is on and wears a corner \u2B50 instead \u2014 on Saved Toys, in Recently Played, and in search results, where three hits could each have claimed a plinth and none of them should. A guest does not take over somebody else\u2019s shelf, so the emphasis there is a corner star and an underline rather than a bigger tile.',
          'A screen reader is told the same fact either way. The plinth\u2019s open button reads \u201COpen Art Studio, star of the Art & Coloring cupboard\u201D, a guest tile carries that sentence as its own label, and the visible \u2B50 is decorative so it is never spoken twice.',
          'The heart on both is a real toggle reporting its state, and its label changes between Save and Unsave along with the state it is in.'
        ]
      },
      {
        label: '\u{1F3A8} The eight stars, and the cupboard that has none',
        items: [
          'Calculator in Math & Numbers, CodeHub in Coding & Developing, File Converter in Text & Files, Art Studio in Art & Coloring, Physics Hub in Science & Physics, Waffle Translate in English & Languages, Waffle Music Lab in Music & Composing, and Waffle Studio in Videography & Editing.',
          'Games & Fun gets no plinth. It declares itself as its own star and carries no utility list: 51 games are not one flagship, and the arcade has its own cabinet view rather than shelves of tools.',
          'Each star is derived from the cupboard it belongs to instead of being listed a second time, so a cupboard cannot end up with two flags or none \u2014 and a test holds that, along with one plinth per cupboard and no star left sitting on a shelf underneath its own plinth.'
        ]
      },
      {
        label: '\u{1F6AB} What did not change',
        items: [
          'No behaviour did. The kitchen still has 115 utilities across eight cupboards, every tool opens the way it did, and nothing was added, removed or renamed to make the layout work.',
          'Both layouts collapse on a phone: the plinth tile drops to 74 px and the badge shrinks with it, so a flagship does not eat the screen it is being shown on.',
          'Neither animates for anybody who has asked the system not to. The plinth\u2019s press transform and transition sit inside a prefers-reduced-motion block, along with the rest of the kitchen\u2019s.',
          'Search did not change either. Results are still two to a shelf on a phone and four on a wide screen; the only difference is a corner star on the ones that are somebody\u2019s flagship.'
        ]
      }
    ]
  },
  {
    version: '1.2.8',
    date: 'November 23, 2026',
    title: 'CodeHub stopped blaming the wrong thing, a folder is told once instead of 41 times, and one game now comes with a warning',
    groups: [
      {
        label: '\u{1F50E} An error that guessed, and guessed wrong',
        items: [
          'When a runtime would not start, every language in CodeHub answered with the same line: "Runtime could not load over file://; serve over HTTP." It said that wherever the page was served from. On the site itself, a runtime that genuinely failed to load — a file missing from a deploy, a wrong content type from the host — reported itself as a problem with somebody\u2019s disk, and sent whoever went looking after the wrong cause.',
          'The message now says which wall was actually hit. Served over HTTP it names the file that did not load and the protocol it was asked over, and where the browser has something of its own to say, the browser\u2019s words come through instead of being replaced by a guess.',
          'How the runtimes load has not changed at all: the same worker files, the same limits, the same heavy runtimes given longer to warm up. The deployed worker was fetched and read while these notes were being written, and it is served intact.'
        ]
      },
      {
        label: '\u{1F4C1} What a folder is told now',
        items: [
          'A page opened straight off a disk has an origin no browser will start a worker from. CodeHub runs 41 of its 42 languages inside one, and the Regex Tester, the CSS Minifier, the JavaScript Formatter and the SQL Formatter run theirs in one too — five tools that all fail with the same line, whichever language is picked.',
          'Those five now say it once, at the top, before a single character is typed: what the wall is, that it is the origin and not the runtime, and the address of the kitchen that is served, as a link that can be tapped. A folder can still follow a link even when it cannot start a worker.',
          'The old advice is gone from it. Serving over HTTP is not something a folder can do — there is no server in it, and a tablet needs an app of its own to run one — so the notice hands over an address instead of an instruction.',
          'The HTML / CSS / JS sandbox still runs from a folder, because it executes in the page with no worker and nothing fetched, and the notice says so rather than leaving one working language to look like a broken promise about the other 41.'
        ]
      },
      {
        label: '\u26A0\uFE0F A warning on the one game that needs it',
        items: [
          'BitLife is a life simulation built around grown-up life — relationships and sex, crime and prison, drinking, gambling and money — and it was sitting on the shelf beside 2048 and Google Dino with nothing to say so. BitLife is published commercially as a 17+ game for exactly that content.',
          'It now carries a red 16+ pill on the shelf, and opening it puts a full warning where the play buttons were: what the game is about, that it is not for a young child, and that if a child is the one holding the device the shelf has plenty else on it. The launcher and the three links in the header stay hidden until somebody says they are old enough, so there is no route into the game that does not pass the warning.',
          'Nothing is remembered, so the warning comes back every time the game is opened. A child who taps through it once has not bought it for good.',
          'The rating lives in the cabinet list rather than in the code, and an entry that carries one has to carry the reason with it — a test holds that — so the next game that needs a warning is a line in a file and not a change to the shelf.',
          'Nothing else in the cabinet is rated. The other 50 are cartoon and abstract action: popping balloons, stacking blocks, voxel obstacle courses, defending space bases. Putting a red wall in front of those would flag the games a six-year-old is exactly the right age for, which is how warnings get tapped past without being read.'
        ]
      },
      {
        label: '\u{1F9F1} This does not make the languages run from a folder, and cannot',
        items: [
          'A worker cannot be constructed from an opaque origin, and there is no honest way to run the languages in the page instead: the worker is also what stops a runaway program. An endless loop in a worker is terminated when its time is up, the same protection that ends a pattern which backtracks catastrophically. Run in the page, it freezes the tab and takes the whole kitchen with it.',
          'So this release makes the failure true and actionable rather than making it disappear. On the served site every language runs exactly as it did before.',
          'A copy of the kitchen already sitting unzipped on a disk will not receive any of this. It is a folder of files that nothing here can reach, so it keeps the message it was built with — opening the site is the fix for that one, and always was.'
        ]
      }
    ]
  },
  {
    version: '1.2.7',
    date: 'November 23, 2026',
    title: 'The offline download is gone, and nothing you use went with it',
    groups: [
      {
        label: '\u{1F9F9} An experiment that ended',
        items: [
          'This site no longer builds or publishes an offline archive. For four test builds it handed out the entire kitchen as one download \u2014 every game, every code runtime and the model weights \u2014 so that somebody with no connection could unzip it and open index.html. That download is gone, and the release it lived under has been deleted with it.',
          'If you already have a copy, it still opens and still works: it is a folder on your disk, and nothing here can reach it. There will simply be no newer one.',
          'Every tool, game, model and cupboard on the site is exactly as it was in 1.2.6. The version moves because a large amount of machinery came out of the codebase, not because anything you can see has changed.'
        ]
      },
      {
        label: '\u{1F9F1} Why, which is a browser rule and not a bug',
        items: [
          'A page opened straight off a disk gets an origin the browser will not trust, and from one it refuses three things: an ES module, a worker, and a fetch of the file sitting beside it. It is the same rule in every browser and there is no setting that flips it.',
          'Packaging got around the first of those, and the kitchen did open from a folder: 95 of the 115 utilities worked, and 26 of the 51 games played. It never got around the other two, and the two things that need them are the two worth downloading for \u2014 Waffle AI, which needs a worker and 93 MB of weights, and CodeHub, whose languages all run in workers and so all fail together with a single line about a runtime that could not load.',
          'A download that cannot do the two things it was for is not a smaller version of the site. It is a wall with a kitchen in front of it, so the wall came down.'
        ]
      },
      {
        label: '\u{1F4F6} Offline the way the site already does it',
        items: [
          'There is still an offline route, and it needs no download, no install and no terminal. In the browsers that allow it, the kitchen keeps a copy of itself after a visit, along with the small models it can serve from its own origin, so losing the connection afterwards costs nothing.',
          'That copy is a browser feature and not a promise, so the site detects what it has rather than claiming what it does not: where a browser will not keep one, the kitchen says so instead of failing quietly later.'
        ]
      },
      {
        label: '\u{1F50E} What else changed',
        items: [
          'Nothing a visitor can reach. The code that came out was a second build of the kitchen, a packer, a set of instructions and a button in the other build; the served site never loaded any of it.',
          'The page that answers a double-click on an unzipped copy of the source still does, and now says what to run instead of pointing at instructions that no longer ship with anything.'
        ]
      }
    ]
  },
  {
    version: '1.2.6',
    date: 'November 22, 2026',
    title: 'Every model is now in the normal kitchen',
    groups: [
      {
        label: '\u{1F916} Every model, in every kitchen',
        items: [
          'All seven are in Waffle AI for everybody: Qwen 2.5 0.5B, Qwen 3 0.6B, Qwen 3.5 0.8B, Falcon 3 1B, SmolLM2 360M, Qwen 2.5 1.5B and SmolLM2 1.7B. They were tried in the backup kitchen first, and they have been tried, so now they are the list.',
          'The notes for 1.2.5 mentioned Falcon 3 1B, which nobody could actually pick in this kitchen. That is the mistake this release corrects: a release note may only name a model the reader can choose.',
          'The menu is ordered by what a model costs to download, from 320 MB to roughly 1 GB, because on a tablet that is the only order a model list gets read in.'
        ]
      },
      {
        label: '\u{1F31F} The model you start with',
        items: [
          'Qwen 2.5 0.5B is the new starting model, at 320 MB: the smallest one on the menu that a deploy serves from this site itself, so the first message does not depend on reaching somebody else\u2019s server. Qwen 3 0.6B is still the one marked most reliable, and sits one row above the middle.',
          'SmolLM2 135M comes off the menu and SmolLM2 360M takes its place. The 135M was 270 MB of 16-bit weights and answered like 135M parameters; the 360M is the same family with roughly twice the model in it.',
          'If you had picked the 135M before, your setting moves to the new starting model rather than to something you can no longer see in the picker.'
        ]
      },
      {
        label: '\u{1F527} Underneath',
        items: [
          'The last-resort model the fallback chain reaches for, when a browser will not run anything else, now follows the starting model instead of being hardcoded to one that is no longer on the menu. A safety net pointing at a model the build no longer ships is a net with a hole in it.',
          'Retired models stay in the table rather than being deleted: the pre-cache budget, the source reports and a stored preference from an older visit all read that table by id.',
          'A choice stored in an older visit is checked against the menu before it is honoured, so nobody ends up with a model selected that the picker cannot show.'
        ]
      }
    ]
  },
  {
    version: '1.2.5',
    date: 'November 22, 2026',
    title: 'Sir Waffle introduces himself, and stops wrapping answers in file markers',
    groups: [
      {
        label: '\u{1F9C7} A name and a job description',
        items: [
          'The assistant now knows what it is. Two sentences at the top of its instructions say who it is — Sir Waffle — and what this site is: a free set of small utilities that runs in your browser, covering writing and language tools, maths, art, code and games.',
          'Two sentences is the entire introduction, on purpose. A small model reads its instructions as a sample of the house style and imitates them, so a paragraph of waffle imagery is how every answer ends up being about breakfast. The instructions now say the opposite as well: answer the question that was asked, and mention the site or the waffle only when the question is about them.',
          'The narrow tools keep their own instructions. A translator told to output only the translated text, or a flashcard maker told to output only FRONT || BACK || HINT lines, gets no biography at all — an identity is useful in a conversation and gets in the way of a tool.'
        ]
      },
      {
        label: '\u{1F41B} --- BEGIN FILE ---',
        items: [
          'Falcon 3 1B answered everything, including "hello", wrapped in --- BEGIN FILE --- and --- END FILE ---. Nothing was wrong with the model or with its weights: the instructions described those markers on every single turn, whether or not a file was attached, and a 1B model treated them as the shape an answer takes.',
          'That description now travels only with a message that really does carry a file, and it names the markers this kitchen actually uses — the old text described a format the app never wrote. It also says plainly that the markers belong to the incoming file and not to the reply.',
          'As a second line of defence, any model that still emits them has them removed before the answer reaches you, including half-written ones mid-stream, so a marker never flashes on screen and then disappears.',
          'The same cleaning covers the web-search markers, and it leaves ordinary Markdown alone: a --- rule, a bullet list and a fenced code block all come through untouched.'
        ]
      },
      {
        label: '\u{1F527} Underneath',
        items: [
          'The introduction and the answer cleaning now live in one small module that the chat, the in-browser engines and the optional on-device server all import, so the two kitchens cannot drift apart on who they are or on what a clean answer looks like.',
          'The server recognises one of our prompts by its opening line instead of by comparing whole strings, so it no longer repeats the language rule at a prompt that already carries it — which matters now that a turn with an attached file has a prompt of its own.',
          'Tokens streamed back from the on-device server are cleaned as they arrive. They used to be shown exactly as generated, with the tidy-up applied only to the finished answer.'
        ]
      }
    ]
  },
  {
    version: '1.2.1',
    date: 'November 22, 2026',
    title: 'Quicker answers, and a code helper that waits for the right model',
    groups: [
      {
        label: '\u{26A1} Quicker answers',
        items: [
          'Every writing tool in English & Languages used to ask a model for the same 560 tokens \u2014 about right for an essay draft, and about four times too much for an idiom. Each one now asks for the length of a good answer to its own question: 220 for pronunciation, 260 for an idiom, 400 for a summary, 520 for an essay. On a device with a small memory budget every one of those is capped again. A tablet generates a few tokens a second, so this is the difference between an answer and a spinner.',
          'Those tools also stopped appending "(Speak in English)" to every request when the kitchen is already set to English, and stopped pasting more of your document than the model was ever going to read. Both were being counted in the wait.',
          'The banner above them said "Powered by Qwen 2.5 1.5B" whatever you had chosen in Settings. It names your actual choice now.',
          'Qwen 3 0.6B is marked as the most reliable model here, because testing on real devices said so rather than table order. It is now fetched at 4-bit or better and never below: roughly 85 MB more to download, and it stops dropping instructions. Qwen 2.5 0.5B moved up with it, for the same reason.',
          'A model can be limited to a range of quantisations instead of one file with a preset chain behind it. The range is what may be used; the model still leads with the quantisation that has been tested, so a wider range cannot downgrade what is served.'
        ]
      },
      {
        label: '\u{1F50D} CodeHub\u2019s AI Error Helper',
        items: [
          'The helper that explains a runtime error and offers a fix runs on Granite Code 0.5B and on nothing else. It used to borrow Qwen 2.5 Coder 1.5B, the largest model in the kitchen, which on a CPU-only tablet meant a download of about 700 MB before it could say anything at all.',
          'Granite models will come in a later update. Until then the helper says exactly that, and stops \u2014 it does not fail with an error from a repository nobody has, and it does not quietly substitute a different model, because an answer from another model looks identical to an answer from this one and the testing that chose the pin would mean nothing.'
        ]
      },
      {
        label: '\u{1F9F0} Underneath',
        items: [
          'A model can be limited to a range of quantisations instead of one file with a preset chain behind it, and the range wins outright: no preset can widen it back.',
          'The device question is asked once per build rather than once per release number, so this kitchen and any test build made from it each ask you once.',
          'The backup kitchen is harder to get into than it was, on purpose. It is still there, and it is still where new behaviour is tried first.'
        ]
      }
    ]
  },
  {
    version: '1.2',
    date: 'November 21, 2026',
    title: 'Waffle AI is back, and quicker about it',
    groups: [
      {
        label: '\u{1F916} Waffle AI is back',
        items: [
          'Waffle AI works in the main kitchen again, with nothing to unlock first. It was paused while the runtimes underneath it were made honest about what a device can actually run, and that work is what let it come back.',
          'The backup kitchen stays, and stays reachable the way it always was. Same tools, test switches on: it is where new AI behaviour gets tried before it lands here.',
          'Five models, and only five: SmolLM2 135M, Qwen 3 0.6B, Qwen 3.5 0.8B (the one that sees pictures), Qwen 2.5 1.5B and SmolLM2 1.7B. The rest of the old menu is gone rather than greyed out, so nothing on it can be picked by accident — and a model you picked before 1.2 that is no longer offered quietly becomes the default instead of failing.'
        ]
      },
      {
        label: '\u{26A1} Faster',
        items: [
          'Every model on a deployed kitchen used to run on one CPU core. Multi-threaded WebAssembly needs two response headers, and a static host cannot send them — so the service worker this site already ships now sends them itself, and the runtimes get the threads they were always written to use. Two honest limits: it applies from the second visit onwards, because the worker has to be in charge of the page first, and a browser that does not understand the headers simply stays single-threaded, exactly as it is today. The device note says which of those you are in.',
          'A Huawei or HarmonyOS tablet now tries its own GPU first. ArkWeb reports Chromium versions that are not real Chrome releases, so its WebGPU adapter can never be verified from a user agent alone, and refusing to use it was not caution — it was giving up. The CPU runtimes stay behind it as the fallback they always were, the stall watchdog stays armed, and the note says plainly that the adapter is unverified and is being tried anyway.',
          'The note now names the GPU it found, so "the GPU was tried" and "the GPU was found" are two different sentences you can tell apart.'
        ]
      },
      {
        label: '\u{1F4F1} The device question',
        items: [
          '"Which device is this?" — Android, iOS, iPadOS, macOS, Windows, Linux, HarmonyOS — is its own window now, asked once per release instead of a strip inside the chat that changed the shape of the chat window on every device that had not answered it yet. A new release asks again with your last answer marked, because what the answer does can change between them: this one put the GPU first.',
          'The pill in the AI header reopens that window with your current answer marked, so HarmonyOS can be corrected rather than only cleared.',
          'SmolLM2 135M is served at full 16-bit. It is the model everyone meets first, and a 3-bit quant of a 135M model throws away most of what it knows. That costs about three times the download — roughly 270 MB instead of 93 — so a deploy pre-caches it, and the download comes from this site rather than from Hugging Face.'
        ]
      },
      {
        label: '\u{1F9F0} Under the counter',
        items: [
          'The games cabinet no longer phones home. Two pages were still reporting visitors to Google Analytics, one loaded an icon kit and a webfont from a CDN for a single caret glyph, and one carried the navigation bar of a proxy site, including a link out to an anime pirate. All of it is gone, and a test sweeps every page in the cabinet so it cannot come back.',
          'Tic Tac Toe arrived as two documents stapled together with its stylesheet missing, so its white headings sat on a white page and its grid border was a seven-digit hex colour no browser parses. It is one document now, in the kitchen ink, and it still plays.',
          'A deploy says twice what it is shipping: what the model cache held, and what the built site actually carries. Those are different questions, and only the second one proves anything.'
        ]
      }
    ]
  },
  {
    version: '1.1.1',
    date: 'November 20, 2026',
    title: 'Layers for everyone, and a kitchen that knows your device',
    groups: [
      {
        label: '\u{1F3A8} Art Studio',
        items: [
          'Art Studio now has layers. The separate "Art Studio (with layers)" tool is gone — its whole studio, 18 brushes (10 of them pressure-aware), per-layer opacity and blend modes, a 4096px canvas and per-layer undo, is what opens when you tap Art Studio, in both kitchens.',
          'Drawings saved from the layered studio still open, and the old link to it still works: it just opens Art Studio.'
        ]
      },
      {
        label: '\u{1F4F1} Devices',
        items: [
          'Waffle AI in the backup kitchen now asks which device you are on — Android, iOS, iPadOS, macOS, Windows, Linux or HarmonyOS — and uses the answer to decide what to run. A browser can hide or rewrite its user agent, and HarmonyOS ones often carry no version at all, so being told beats guessing.',
          'Huawei and HarmonyOS tablets are profiled properly: ArkWeb and Huawei Browser versions, the Chromium baseline behind them, the device model, and whether a WebGPU adapter can be believed. An adapter that cannot be verified is tried last instead of first, so it cannot hang the tab before the runtimes that work get a turn.',
          'The AI panel shows the profile it recognised — browser, Chromium baseline, adapter trust, NPU, WASM SIMD, threading, heap budget and on-device storage — and every AI failure report ends with the device it happened on.',
          'Phones and tablets keep a wider memory margin, because a model that fits beats a bigger one that gets the tab closed.',
          'About the NPU, plainly: no browser on a phone or tablet exposes WebNN, the only web API that can reach one, so a Kirin NPU cannot be used from a web page. The kitchen detects it, uses it first where it exists, and says so where it does not.'
        ]
      },
      {
        label: '\u{1F9F0} Under the counter',
        items: [
          'Models are pre-cached: a deploy serves the small ones from its own origin, the browser loads that copy before it ever asks Hugging Face, and it keeps a copy on the device in the background while idle — no cross-origin request, no CORS preflight, no CDN to be blocked.',
          'AI no longer freezes on a second question. Every browser runtime has a watchdog, one inference runs at a time, and a runtime that stops answering is discarded instead of reused.',
          'AI failures explain themselves with evidence checked live from the model hosts, and never contradict it: a report that says a host answered will not blame your network for the download.'
        ]
      }
    ]
  },
  {
    version: '1.1',
    date: 'November 18, 2026',
    title: 'The calculator, graphing and games update',
    groups: [
      {
        label: '\u{1F9EE} Eight calculators in one',
        items: [
          'The Calculator is now a family of chassis you pick from a shelf above the device, so the calculator face itself stays just a calculator: WAFFLE-CALC-2500 Normal, 2200 Slim, 2900 Fat and 1900 Sideways, each of them also available as a -PRO model with the full scientific keypad. Your pick is remembered on this device.',
          'Every chassis shares one honest maths engine, so -PRO is a keypad change and not a different calculator: sin, cos, tan, logs, roots, powers, factorial, memory and answer recall all evaluate the same way in all eight.',
          'The badge on the tool names the model you are holding, and a stored model that no longer exists falls back to the 2500 Normal rather than leaving a broken layout behind.'
        ]
      },
      {
        label: '\u{1F4C8} A graphing calculator that analyses what it draws',
        items: [
          'Plot five curves at once in Cartesian or polar mode, with one to eight polar turns and a radians or degrees switch.',
          'Overlays for the derivative, the shaded area under a curve, roots drawn as rings, turning points as diamonds, and crossings between two curves as X marks.',
          'The Analyse report gives the numbers behind the picture \u2014 definite integral, average value, minimum, maximum, end slopes, concavity, curvature, arc length and swept polar area \u2014 all computed locally with Simpson and bisection rules, with no server involved.',
          'Fifteen Cartesian presets and ten polar presets, your own bounds, and a Use window button that fits the curves to the screen.'
        ]
      },
      {
        label: '\u{1F373} More kitchen maths',
        items: [
          'The bodily calculator gained a fifth tab, Two-a-days, and with it Navy body-fat tape, Devine lean mass, Mosteller body surface area, waist-to-hip ratio, BMI prime, ponderal index, daily water, a protein target and Harris-Benedict energy.',
          'The fraction calculator covers eight operations with twelve insight labels and three drawn pie models, and its mixed-number output now keeps the sign on the whole number where it belongs.',
          'The percentage calculator has nine modes and twelve everyday coin examples, and it answers a nonsense input with a readable message instead of printing Infinity.'
        ]
      },
      {
        label: '\u{1F3AE} Six new games in the cabinet',
        items: [
          'Four originals drawn for this kitchen: Toast Breakout, Kitchen Snake, Syrup Glide and Waffle Whisk, each with its own 2.5D shelf logo, sound you can mute, and a best score kept on your own device.',
          'Two guests taken from GitHub with their MIT licences shipped beside them: Andromeda Invaders by Susam Pal, and SpacePi by Jack Rugile, a thirteen-level tower defence where you draw the defence lines with your mouse.',
          'The cabinet now holds 51 games, and every one of them still runs from files inside this repository with no network calls once the page is open.'
        ]
      },
      {
        label: '\u{1F3A8} Art Studio (with layers)',
        items: [
          'A pressure-aware painting studio with eighteen brushes in four groups, sixteen layers, six symmetry modes, twelve blend modes, stamps, photo import, and project files you can save and reopen later.',
          'Undo works per layer and is capped by both step count and memory, so a long painting session cannot eat the tab.',
          'It is a work in progress and only appears in the backup build, next to the AI tools that are still being fixed.'
        ]
      },
      {
        label: '\u{1F916} Waffle AI is still paused in this build',
        items: [
          'Nothing about the pause changed in 1.1: the public kitchen still tells you the truth rather than showing an assistant that guesses.',
          'The backup build carries the reliability fixes from 1.0.1 together with the small models that can answer offline, for anyone who wants to try them before they are ready for everyone.'
        ]
      }
    ]
  },
  {
    version: '1.0.1',
    date: 'November 17, 2026',
    title: 'The honest update',
    groups: [
      {
        label: '🔒 Waffle AI is paused',
        items: [
          'I apologize for the inconvenience but WaffleAI isn\u2019t available due to countless bugs with open-source AI models. We will make it available in a later update.',
          'Sir Waffle\u2019s chat, CodeHub\u2019s AI Error Diagnostics, and the AI writing helpers in English & Languages are paused together, so nothing half-works or quietly guesses.',
          'The AI model picker, image model picker, fallback runtime mode, quantization, and on-device pre-cache panels have been taken out of Settings until the feature returns.'
        ]
      },
      {
        label: '🧾 New in the kitchen',
        items: [
          'This changelog. Open it any time from What\u2019s New in the kitchen header.',
          'The header no longer claims a model is pre-cached and running on a server that does not exist on this host.'
        ]
      },
      {
        label: '🛠 Under the hood (fixed, still paused)',
        items: [
          'Matched the ONNX Runtime WASM build to the one Transformers.js actually ships. This was the real reason models downloaded perfectly and then refused to answer: two different runtime builds were being mixed.',
          'Models can now be pre-cached on-device through Wllama\u2019s own ModelManager, so a cached model starts with no network at all.',
          'WebGPU is only requested when the adapter genuinely supports it, so Chromium\u2019s shader-f16 abort no longer takes the whole runtime down with it.',
          'Every reply names the engine that answered it, and a fallback lists which runtimes failed and why instead of collapsing into one vague error.',
          'Several models shared a single GGUF filename, which could silently load the wrong weights. Each model now resolves its own file, and a missing one is skipped rather than guessed.',
          'The service worker is sub-path aware, installs even when one shell file is missing, answers API calls honestly on static hosts, and no longer caches multi-hundred-megabyte assets.'
        ]
      }
    ]
  },
  {
    version: '1.0',
    date: 'November 16, 2026',
    title: 'Grand opening',
    groups: [
      {
        label: '🧇 The kitchen opens',
        items: [
          '115 bite-sized utilities across 8 cupboards: Math & Numbers, Coding & Developing, Text & Files, Art & Coloring, Science & Physics, English & Languages, Music & Composing, and Videography & Editing.',
          'A cozy 2.5D waffle kitchen watched over by Sir Waffle, with 8 kitchen moods, sound effects, favorites, and recents.',
          'Every tool hand-drawn as its own 2.5D SVG prop \u2014 no icon library, no stock art.'
        ]
      },
      {
        label: '💻 CodeHub',
        items: [
          'Real local runtimes with no server involved: JavaScript, TypeScript, Bash, CoffeeScript, Lua, SQL, JSON, Python, Lisp, Scheme, Forth, BASIC, Befunge, Whitespace, Brainfuck, Boolfuck, and Ook.',
          'Formatters and minifiers for JS, SQL, and CSS, a regex tester with catastrophic-backtracking protection, plus UUID, timestamp, base, hash, JWT, and HTTP status utilities.',
          'A live Shadow DOM web preview for HTML, CSS, and JavaScript, with worker timeouts that genuinely terminate runaway code.'
        ]
      },
      {
        label: '🎮 Games cabinet',
        items: [
          '45 offline games including Roper and the whole offline arcade cabinet \u2014 all playable with no connection at all, embedded straight into the kitchen.'
        ]
      },
      {
        label: '🤖 Waffle AI (now paused in 1.0.1)',
        items: [
          'An on-device chat assistant over nine open-source models, from SmolLM2 135M up to DeepSeek R1 1.5B.',
          'Image generation with SDXS-512 and SD-Turbo, vision for attached photos, and a web search mode.',
          'Reads DOCX, PPTX, XLSX, and PDF payloads, and streams replies with live code boxes and downloadable file cards.'
        ]
      },
      {
        label: '🌍 For everyone',
        items: [
          '15 interface languages with native-name pickers.',
          'English & Languages tools backed by the Google Translate endpoint, with romanization and dictionary senses.'
        ]
      },
      {
        label: '🔒 The promise',
        items: [
          'No accounts, no subscriptions, no uploads, no blurred previews. Your files are processed on your own device and never leave it.',
          'Installable as an app and usable offline.'
        ]
      }
    ]
  }
];

const esc = s => String(s).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

/* ------------------------------------------------------------------------ *
 * Reading it back
 *
 * These notes are long. The public kitchen carries twenty-three releases and
 * this one carries forty-eight entries between them, 209 group headings and
 * more than a thousand lines, and not one of those lines is short. A card that
 * dumps all of it on the reader and asks them to scroll is a card that gets
 * closed, which is how a changelog ends up read by nobody.
 *
 * So the card can be narrowed, three ways that compose: words typed into a
 * search, a chip for the kind of entry, and a pill for one version. Every one
 * of them says how much it is showing, because a filter that does not count
 * its own results leaves the reader guessing whether an empty card means
 * "nothing matched" or "it broke". (A fourth way — chips built from group
 * headings, filtered by the heading's emoji — was removed in 1.5.1.5 at the
 * visitor's request; see the 1.5.1.5BKB entry.)
 *
 * The narrowing lives in plain functions over the data — changelogReleases,
 * releaseMatches, visibleReleases — and the card is a
 * drawing of what those return. That split is the reason there are tests for
 * the filtering at all: the functions can be asked about a list without a
 * document, and the card can be asked about a click without a fixture.
 * ------------------------------------------------------------------------ */

/** The entries this kitchen shows, newest first, exactly as the data lists them. */
export function changelogReleases() {
  return isBackupBuild() ? [...TVBR_LOG, ...CHANGELOG] : [...CHANGELOG];
}

/**
 * The same list with a position on it.
 *
 * The position is what the open-and-closed set keys on, not the version string:
 * a test build and the release it was built around differ by a suffix, and both
 * are in this list, so a version is not quite enough to identify a row. Records
 * carry `groups` alongside `entry` so that a narrowed row and a whole one are
 * the same shape and the drawing does not have to know which it got.
 */
function changelogRecords(releases = changelogReleases()) {
  return releases.map((entry, i) => ({ entry, i, newest: i === 0, groups: entry.groups }));
}

/** Everything a search can find in one entry, in one lowercase string. */
export function entryText(rec) {
  const e = rec.entry;
  return [e.version, e.date, e.title, ...e.groups.flatMap(g => [g.label, ...g.items])]
    .join('\n').toLowerCase();
}

/**
 * The chips that are always there.
 *
 * `all`, `release` and `test` are kinds of entry. `only:latest` is not a kind
 * but a length — one entry, whichever is newest — because "did anything change?"
 * is the question most of the people who open this card are asking, and the
 * honest answer to it is a single screenful rather than a scroll.
 */
export const CHANGELOG_FILTERS = Object.freeze([
  Object.freeze({ id: 'all', label: 'Everything' }),
  Object.freeze({ id: 'release', label: 'Releases' }),
  Object.freeze({ id: 'test', label: 'Test builds' }),
  Object.freeze({ id: 'only:latest', label: 'Newest only' })
]);

/**
 * The kind chips this kitchen has something for.
 *
 * The public kitchen holds no test builds, so it is not offered that chip. A
 * filter whose only possible result is an empty card is not a filter, and on the
 * public page the words would also be the one place that vocabulary appears.
 */
export function changelogKindChips(records) {
  const hasTest = records.some(r => r.entry.tvbr);
  return CHANGELOG_FILTERS.filter(f => f.id !== 'test' || hasTest);
}

/** Every chip the card draws, in the order it draws them. Kinds only since 1.5.1.5:
 * the chips built from group headings \u2014 an emoji mark wearing a clipped phrase
 * from somebody's heading, filtering by the emoji alone \u2014 were removed at the
 * visitor's request: unnecessary, multiplying with every release, and a label that
 * never described what clicking it would show. */
export function changelogChips(records) {
  return changelogKindChips(records).map(f => ({ id: `kind:${f.id}`, kind: f.id, label: f.label }));
}

/**
 * Whether one entry belongs in the list the visitor asked for, and if it does,
 * which of its paragraphs.
 *
 * Returns `null` for an entry that is not wanted and the record for one that is,
 * with `groups` narrowed to the paragraphs that matched. The narrowing is why
 * this hands back a record instead of a boolean: a search for `n_batch` should
 * open the one release that discusses it at the two paragraphs that do, rather
 * than dump all eleven of its paragraphs on the reader and let them find the
 * word again.
 *
 * Every word typed has to appear, and all of them inside the same paragraph —
 * a search for two words that a release mentions once each in different places
 * is a search for something that release does not say.
 */
export function releaseMatches(rec, state = {}) {
  const kind = state.kind || 'all';
  if (kind === 'release' && rec.entry.tvbr) return null;
  if (kind === 'test' && !rec.entry.tvbr) return null;
  if (state.version && rec.entry.version !== state.version) return null;

  const parts = String(state.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!parts.length) return rec;

  const wanted = g => {
    const text = `${g.label}\n${g.items.join('\n')}`.toLowerCase();
    return parts.every(p => text.includes(p));
  };
  const hits = rec.entry.groups.filter(wanted);
  if (hits.length) return { ...rec, groups: hits };

  /*
    No paragraph matched. The words may still be the entry's own \u2014 its version,
    its date or its title \u2014 and searching for "1.4.1" has to find 1.4.1 even
    though no paragraph in it says so, so the head gets the last word.
  */
  const head = `${rec.entry.version} ${rec.entry.date} ${rec.entry.title}`.toLowerCase();
  return parts.length && parts.every(p => head.includes(p)) ? rec : null;
}

/**
 * The rows the card draws, in the order it draws them.
 *
 * This function changes nothing and knows nothing about the document. Deciding
 * that a short list of search hits should come up already open is a decision
 * about the reader, and it is made where the drawing happens.
 */
export function visibleReleases(state = {}, records = changelogRecords()) {
  const rows = [];
  for (const rec of records) {
    const hit = releaseMatches(rec, state);
    if (hit) rows.push(hit);
  }
  // Newest only is applied to what matched rather than instead of it: a search
  // narrowed to one row should show that row, not the newest entry in the kitchen
  // with the search quietly ignored.
  return (state.kind || 'all') === 'only:latest' ? rows.slice(0, 1) : rows;
}

/** How many lines a set of rows is, once the narrowing has had its say. */
function rowLines(rows) {
  return rows.reduce((n, r) => n + r.groups.reduce((m, g) => m + g.items.length, 0), 0);
}

/**
 * What the card says about its own size.
 *
 * Both numbers, always. "Showing 3 of 48" tells a reader how much they are not
 * looking at, and the line count says whether those three are three paragraphs or
 * three hundred — which is the difference between a filter that helped and one
 * that only hid things.
 */
function countSentence(rows, total) {
  const lines = rowLines(rows);
  return `Showing ${rows.length} of ${total} ${total === 1 ? 'entry' : 'entries'}, ` +
    `${lines} ${lines === 1 ? 'line' : 'lines'}.`;
}

/**
 * What the card says when the narrowing came up empty.
 *
 * Three shapes, because there are three ways to get here and they ask for
 * different undos: words the visitor typed, a narrowing they clicked, and both at
 * once. "No results" for all three would leave the reader guessing which of the
 * two things they did was the one that emptied the card — and when both are on,
 * the honest sentence is that the *combination* found nothing, since each one on
 * its own might well have.
 */
function emptyMessage(state) {
  const q = String(state.q || '').trim();
  const narrowed = [
    state.version ? `version ${state.version}` : null,
    state.kind === 'release' ? 'releases only' : null,
    state.kind === 'test' ? 'test builds only' : null,
    state.kind === 'only:latest' ? 'the newest entry only' : null
  ].filter(Boolean);
  if (q && narrowed.length) return `Nothing matches “${q}” among ${narrowed.join(', ')}.`;
  if (q) return `Nothing in these notes matches “${q}”.`;
  if (narrowed.length) return `No entry here is ${narrowed.join(', ')}.`;
  return 'Nothing to show.';
}

/*
  One card per kitchen, and each one remembers its own narrowing. A visitor who
  filters the public notes and then opens this build's should not find the public
  filter waiting for them, and a test that mounts both kitchens in one document
  should not find them sharing a state either — which is the bug this shape
  exists to prevent.
*/
const views = new Map();
const kitchenKey = () => (isBackupBuild() ? 'backup' : 'public');

/**
 * Escape puts the card away.
 *
 * The listener is bound to one card rather than shared by all of them, because a key
 * arrives at a document and the card that should close is the one that lives in it.
 * A shared handler that closed "whichever card is open" would close the first one it
 * came to, which is the right answer exactly once — on a page that only ever has one.
 */
function onKeydown(e, view) {
  if (e.key === 'Escape' && !view.el.hidden) view.hide();
}

function buildChangelog() {
  const key = kitchenKey();
  const records = changelogRecords();
  const chips = changelogChips(records);
  const state = { q: '', kind: 'all', version: null, jump: false, open: new Set([0]), autoFor: null };

  const wrap = document.createElement('div');
  wrap.className = 'settings-overlay changelog-overlay';
  wrap.id = 'changelog-overlay';
  wrap.hidden = true;

  wrap.innerHTML = `
    <div class="settings-card changelog-card" role="dialog" aria-modal="true" aria-labelledby="changelog-title" data-no-i18n>
      <div class="window-grab-pill" aria-hidden="true"></div>
      <div class="settings-head">
        <div class="settings-title-group">
          <span class="gnav-icon">${uiIconSVG('scroll')}</span>
          <h2 id="changelog-title">What&rsquo;s New</h2>
        </div>
        <button type="button" class="window-close-x" id="changelog-close" aria-label="Close changelog">✕</button>
      </div>
      <p class="changelog-intro">
        Every change to the kitchen, newest first. No newsletter, no &ldquo;what&rsquo;s new&rdquo; modal
        on launch — come read it when you want to.
        ${isBackupBuild() ? 'This build also lists its test versions: builds made around a release, newest first.' : ''}
      </p>
      <div class="changelog-tools">
        <div class="changelog-search">
          <span class="search-svg" aria-hidden="true">${uiIconSVG('search')}</span>
          <input id="changelog-search" class="gfield-input" type="text" value=""
            placeholder="Search the notes… try a word, a version, a tool"
            aria-label="Search the changelog" autocomplete="off" spellcheck="false">
        </div>
        <div class="changelog-tool-row">
          <div class="changelog-chips" role="group" aria-label="Filter the changelog"></div>
          <div class="changelog-tool-btns">
            <button type="button" class="gbtn gbtn-mini" data-changelog-jump aria-expanded="false"></button>
            <button type="button" class="gbtn gbtn-mini" data-changelog-open-all>Open all</button>
            <button type="button" class="gbtn gbtn-mini" data-changelog-close-all>Close all</button>
            <button type="button" class="gbtn gbtn-mini" data-changelog-clear>Clear</button>
          </div>
        </div>
        <div class="changelog-vpills" hidden></div>
        <p class="changelog-count" role="status" aria-live="polite"></p>
      </div>
      <div class="changelog-list"></div>
      <footer class="changelog-foot">
        <span class="changelog-foot-note">BiteSized Utilities ${esc(appVersionLabel())}</span>
        <button type="button" class="gbtn gbtn-primary" id="changelog-done">Back to the Kitchen</button>
      </footer>
    </div>
  `;

  const chipsEl = wrap.querySelector('.changelog-chips');
  const listEl = wrap.querySelector('.changelog-list');
  const countEl = wrap.querySelector('.changelog-count');
  const pillsEl = wrap.querySelector('.changelog-vpills');
  const jumpEl = wrap.querySelector('[data-changelog-jump]');
  const searchEl = wrap.querySelector('#changelog-search');

  /*
    Whether a search should come up already open. Three is the bound: one, two or
    three hits are a handful a reader can take in at once and would otherwise have
    to click open one at a time, while a search that finds eleven is a browse and
    opening all eleven is the same wall of text the card exists to prevent. It runs
    once per set of typed words rather than on every draw, so collapsing a row by
    hand while the search is still up stays collapsed — the card narrows for the
    visitor, it does not keep arguing with them.
  */
  const AUTO_OPEN_AT = 3;

  function draw() {
    const rows = visibleReleases(state, records);
    const q = state.q.trim();
    if (q && state.autoFor !== q) {
      state.autoFor = q;
      if (rows.length && rows.length <= AUTO_OPEN_AT) state.open = new Set(rows.map(r => r.i));
    } else if (!q && state.autoFor !== null) {
      state.autoFor = null;
    }

    chipsEl.innerHTML = chips.map(c => {
      const on = state.kind === c.kind;
      return `<button type="button" class="gbtn gbtn-chip changelog-chip${on ? ' is-active' : ''}"` +
        ` data-changelog-chip="${esc(c.id)}" aria-pressed="${on}">${esc(c.label)}</button>`;
    }).join('');

    jumpEl.textContent = `Versions (${records.length})`;
    jumpEl.setAttribute('aria-expanded', String(state.jump));
    pillsEl.hidden = !state.jump;
    if (state.jump) {
      pillsEl.innerHTML = records.map(r => {
        const on = state.version === r.entry.version;
        return `<button type="button" class="gbtn gbtn-chip changelog-vpill${on ? ' is-active' : ''}"` +
          ` data-changelog-vpill="${esc(r.entry.version)}" aria-pressed="${on}">${esc(r.entry.version)}</button>`;
      }).join('');
    }

    // The count line counts; the explanation of an empty card is a separate sentence
    // in the list below it. One job each, so a reader is never looking at "0 of 48"
    // and wondering whether that is the filter working or the card failing.
    countEl.textContent = countSentence(rows, records.length);

    listEl.innerHTML = rows.map(row => {
      const entry = row.entry;
      const open = state.open.has(row.i);
      const bodyId = `changelog-body-${key}-${row.i}`;
      return `
    <article class="changelog-entry${row.newest ? ' is-latest' : ''}${entry.tvbr ? ' is-tvbr' : ''}${open ? ' is-open' : ''}" data-changelog-row="${row.i}">
      <button type="button" class="changelog-entry-head" data-changelog-toggle="${row.i}"
        aria-expanded="${open}" aria-controls="${bodyId}">
        <span class="changelog-version">${esc(entry.version)}</span>
        <span class="changelog-date">${esc(entry.date)}</span>
        ${row.newest ? '<span class="gbadge changelog-tag">Newest</span>' : ''}
        <span class="changelog-caret" aria-hidden="true">▾</span>
      </button>
      <p class="changelog-entry-title">${esc(entry.title)}</p>
      <div class="changelog-entry-body" id="${bodyId}"${open ? '' : ' hidden'}>
        ${row.groups.map(g => `
        <section class="changelog-group">
          <h3 class="changelog-group-label">${esc(g.label)}</h3>
          <ul class="changelog-items">
            ${g.items.map(item => `<li>${esc(item)}</li>`).join('')}
          </ul>
        </section>`).join('')}
      </div>
    </article>`;
    }).join('') || `<p class="changelog-empty">${esc(emptyMessage(state))}</p>`;
  }

  /*
    Putting the card away, and giving the page its scroll back. Everything here goes
    through the card's own document rather than the global one, because the card is
    built once and closed from handlers that fire whenever they like.
  */
  function hide() {
    wrap.hidden = true;
    const d = wrap.ownerDocument;
    // Only release the scroll lock if no other modal (Settings, Waffle AI) is open.
    const stillOpen = d.querySelector('#settings-overlay:not([hidden]), #waffle-ai-overlay:not([hidden])');
    if (!stillOpen) d.body.classList.remove('waffle-modal-open');
  }

  wrap.addEventListener('click', e => {
    if (e.target === wrap) { hide(); return; }
    const chip = e.target.closest('[data-changelog-chip]');
    if (chip) {
      const id = chip.dataset.changelogChip;
      if (id.startsWith('kind:')) {
        const kind = id.slice(5);
        state.kind = state.kind === kind && kind !== 'all' ? 'all' : kind;
      }
      draw();
      return;
    }
    const pill = e.target.closest('[data-changelog-vpill]');
    if (pill) {
      const v = pill.dataset.changelogVpill;
      state.version = state.version === v ? null : v;
      draw();
      return;
    }
    const head = e.target.closest('[data-changelog-toggle]');
    if (head) {
      const i = Number(head.dataset.changelogToggle);
      if (state.open.has(i)) state.open.delete(i); else state.open.add(i);
      draw();
      return;
    }
    if (e.target.closest('[data-changelog-jump]')) { state.jump = !state.jump; draw(); return; }
    if (e.target.closest('[data-changelog-open-all]')) {
      // "All" means all of what is on screen, not all forty-eight: opening rows the
      // visitor just filtered away would undo the filter they asked for.
      for (const r of visibleReleases(state, records)) state.open.add(r.i);
      draw();
      return;
    }
    if (e.target.closest('[data-changelog-close-all]')) { state.open.clear(); draw(); return; }
    if (e.target.closest('[data-changelog-clear]')) { reset(); return; }
    // The ✕ and "Back to the Kitchen" are the same act as Escape, and as a click on
    // the dark around the card: put the card away.
    if (e.target.closest('#changelog-close') || e.target.closest('#changelog-done')) { hide(); return; }
  });

  searchEl.addEventListener('input', () => { state.q = searchEl.value; draw(); });

  /** Back to the card as it was before anybody touched it. */
  function reset() {
    state.q = '';
    state.kind = 'all';
    state.version = null;
    state.jump = false;
    state.open = new Set([0]);
    state.autoFor = null;
    searchEl.value = '';
    draw();
  }

  draw();
  const view = { el: wrap, state, records, draw, reset, hide };
  views.set(key, view);
  return view;
}

export function openChangelog() {
  const key = kitchenKey();
  let view = views.get(key);
  if (!view) {
    view = buildChangelog();
    const d = view.el.ownerDocument;
    d.body.append(view.el);
    d.addEventListener('keydown', e => onKeydown(e, view));
  }
  // Reopening starts over. A filter left over from last time is a card that opens
  // showing three of forty-eight entries and no obvious reason why.
  view.reset();
  view.el.hidden = false;
  view.el.ownerDocument.body.classList.add('waffle-modal-open');
  view.el.querySelector('.changelog-card')?.scrollTo?.({ top: 0 });
  setTimeout(() => view.el.querySelector('#changelog-close')?.focus(), 40);
}

export function closeChangelog() {
  views.get(kitchenKey())?.hide();
}
