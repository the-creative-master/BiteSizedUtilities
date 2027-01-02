import { isBackupBuild } from './build-mode.js';

/**
 * What this build calls itself, and the grammar behind the spelling.
 *
 * Split out of `changelog.js` in 1.4.8, and the reason is a number rather than
 * tidiness: the release notes are over half a megabyte of prose, and three modules on
 * the boot path — `app.js`, `games.js` and `waffle-ai.js` — imported that file for one
 * function, `appVersionLabel()`, whose whole answer is a string no longer than `1.5S5`.
 * A static import puts the module it comes from in the entry chunk, so every launch
 * downloaded and parsed every release note ever written before the kitchen could paint
 * a single tile — including in the Windows app, which fetches the kitchen over the
 * network rather than carrying it. The notes now load when somebody opens the What's
 * New window, and this file is what stays in the boot path.
 *
 * The grammar below came with the constants, because it is about them and not about the
 * entries. Two lists in `changelog.js` are numbered by the counter defined here:
 *
 *   CHANGELOG  every public release. This is all index.html ever shows.
 *   TVBR_LOG   the builds shown only in the backup kitchen. Four labels, and three
 *              of them differ in where the build sits relative to a release — they
 *              are not spellings of one thing:
 *
 *                TVAR means "Test Version AFTER Release": built on top of a
 *                     release that has already shipped. 1.1 TVAR 1 came after
 *                     1.1, and the three 1.2 ones after 1.2.
 *                TVBR means "Test Version BEfore Release": built toward a
 *                     release that has not shipped yet. 1.3 TVBR 4 is open while
 *                     the public kitchen is still on 1.2.12, because 1.3 does
 *                     not exist yet and this is what it is being tried on.
 *
 *                S    means "Snapshot": a test build named for what it is — work
 *                     in progress that a person can open — rather than for where
 *                     it sits relative to a release. Six of the 1.4 cycle, then
 *                     the 1.5 cycle opening with 1.5S1. The two labels above still
 *                     say something the snapshot spelling does not, so every entry
 *                     keeps the one it was written with.
 *
 *                KC   means "Kitchen Candidate": a body of work put forward for
 *                     the release it sits in the cycle of, which may or may not
 *                     make it. A claim about intent rather than about state.
 *                BKB  means "Backup Kitchen Build", and it is the one label that
 *                     answers a different question: which kitchen this is, rather
 *                     than where it sits relative to a release. It carries no
 *                     counter, because a build sitting on a release that has
 *                     shipped has no cycle to be numbered in. Five entries read it
 *                     and keep it. The choice between the two is not taste: on a
 *                     shipped release, BKB; working toward one that does not exist
 *                     yet, S with the number it is in that cycle.
 *
 *              The counter resets when the release it belongs to ships, and
 *              nothing about it is mentioned on the public page — there it is
 *              simply 1.4. Each entry keeps the label that says where it sat,
 *              so the six that read TVAR are not renamed to agree with the
 *              one above them. The list itself is named for the label the open
 *              build carries, and it holds every kind.
 */
export const APP_VERSION = '1.5.5';

/**
 * How many test builds of the open cycle there have been. Reset to 0 when that
 * cycle's release ships — and once 1.3 has, a build made on top of it is a test
 * version *after* a release, so it reads 1.3 TVAR 1 rather than TVBR.
 */
// 1 means one test build of the open cycle exists, and this is it. The rule the counter
// has always followed is unchanged: it resets when the release it belongs to arrives, and
// a new cycle restarts it at 1 rather than counting on. It counted six snapshots and two
// candidates of the 1.4 cycle, and it sat at 0 through 1.4, 1.4.1, 1.4.1.1, 1.4.2 and
// 1.4.5, because each of those was a build sitting *on* a release that had shipped rather
// than one working toward a release that had not. Six earlier releases — 1.2.10, 1.2.11,
// 1.2.12, 1.3.5, 1.3.10 and 1.3.11 — shipped *part* of an open cycle and correctly left
// it counting, and 1.5 is now open in the same way 1.4 was: it does not exist yet, and
// this is the build it is being tried on.
//
// 1.4.8 left it where 1.4.7.7 left it. A key that can see a photo, a wrapper that keeps
// its own cache, and an entry chunk a third smaller are each either shared by both
// kitchens or belonging to neither, and the notes being loaded on demand changes how
// both kitchens reach the same list rather than what is in it: a load order is not door
// content. Nothing behind the door gained, lost or moved, so the counter stays at 5.
//
// What changed at 1.4 and stays changed is that the counter no longer decides whether the
// two kitchens report the same string. Until then a closed counter made them agree, and
// that was true — between releases the backup build was the public build, byte for byte.
// It is not true now, and would not be true at 0 either: this kitchen carries a studio
// layout, a project library and a language with nine more functions in it than the public
// one has, so printing the release number here would be a false statement about what is
// running, and the person who reports a bug from behind the door would be quoting a
// version that does not contain the bug. `appVersionLabel()` below therefore does not ask
// the counter, and the counter is free to mean only what it has always meant: how many
// builds of the open cycle there have been.
//
// 1.5 shipped, and the cycle it opened is closed: the counter resets to 0, as it
// did when 1.4 arrived, and it sits at 0 for as long as this kitchen is a build of
// a release that has shipped rather than work toward one that has not. The five
// snapshots of the 1.5 cycle keep their numbers in the log below; nothing that
// has been built is renumbered because the release it was built toward arrived.
// 1.5.1 left it at 0: a game left the cabinet at its author's request, which is
// door content lost in both kitchens together — nothing here was recounted.
export const TVBR = 0;

/**
 * Kitchen Candidates of the open cycle, counted separately from snapshots:
 * 1.4's candidates (1.4KC1, 1.4KC2) sit in TVBR_LOG beside its six snapshots
 * without disturbing their numbering. 1.5KC1 is the first of this cycle \u2014 put
 * forward for 1.5, which does not exist yet \u2014 and building it does not move
 * TVBR, because no snapshot was built to move it.
 *
 * 1.5 closed this counter too. Its one candidate is the build that shipped as
 * 1.5, so no candidate is outstanding: KC resets to 0 beside TVBR, and the next
 * cycle's first candidate restarts it at 1 rather than counting on from a cycle
 * that has shipped.
 */
export const KC = 0;

/**
 * The release line this kitchen's build belongs to.
 *
 * Its own constant rather than APP_VERSION, because the two were not the same string
 * and could not be: 1.2.12 was what the public kitchen reported while this one was
 * testing toward 1.3, which had not shipped. Deriving the label from APP_VERSION
 * would have announced "1.2.12 TVBR 1" — a build that has never existed — and
 * renumbered the entries that document the ones that have.
 *
 * A public release that ships *part* of an open cycle does not close it. That is not
 * a hypothetical, it happened six times: 1.2.10 carried the star utilities and
 * nothing else of 1.3 TVBR 3; 1.2.11 carried five utilities, a file splitter and a
 * cheaper chat out of 1.3 TVBR 4 while leaving four new models in the kitchen they
 * were being tried in; 1.2.12 carried nothing out of a test build at all, because a
 * runtime upgrade and a fit check are not test-only content; 1.3.5, 1.3.10 and 1.3.11
 * each moved the public version and left the cycle where it was. 1.4.6 did the same again:
 * it shipped three of the things this build was carrying and the counter moved to 2 rather
 * than resetting, because a release that ships *part* of an open cycle leaves the cycle
 * counting, and the label became 1.5S2. 1.4.6.5 is the eighth case and the plainest one —
 * it ships a download row for a Windows file, which is nothing out of this cycle at all,
 * and the counter stays where 1.4.6 put it, because the counter counts test builds and a
 * release is not one. 1.4.7 is the ninth case and it is plainer still: it ships a game,
 * which is nothing out of this cycle at all, and the counter moved to 3 because this
 * build changed underneath the cycle rather than because a release told it to. 1.4.7.1
 * is the tenth, and it is the eighth case again: it ships one bug fix in the public
 * kitchen — a lookup that resolved a searched model to the first row of the table —
 * which is nothing out of this cycle at all, and the counter stays at 3. The door build
 * gained nothing and lost nothing of its own, so there is no new instance of it to
 * number, and a release is still not a test build.
 *
 * 1.4.7.5 is the eleventh case and it is the other one, which is why the counter moves.
 * It ships three issue forms in the public kitchen, and that half is nothing out of this
 * cycle — but it also puts a second inference engine behind the door, switched off, for
 * the devices that have no WebGPU and only a WebGL 2 context to run on. That is the door
 * build gaining something of its own, so there is a new instance of it to number and the
 * counter goes to 4. Nothing about the rule changed between the two releases: a counter
 * that counts test builds moves when the build behind the door moves, and stays where a
 * release left it when only the public kitchen did.
 *
 * 1.4.7.6 is the twelfth, and it is the same case again with less in it. It moves three
 * buttons: two out of Settings into a window in the nav, which both kitchens have, and
 * one out of the arcade footer into the top of the cabinet, which both kitchens also
 * have. Neither is content out of this cycle. But the row for the second engine moved
 * with them, from the bottom of Settings to directly under the row that already answers
 * which engine runs — and that row exists only behind the door, so the build behind the
 * door changed underneath the cycle and there is a new instance of it to number. The
 * counter goes to 5. A move is a change: what 1.4.7.1 established is that the counter
 * stays put only when nothing behind the door gained or lost *or moved*.
 *
 * 1.4.7.7 is the thirteenth and it is 1.4.7.1 again: one bug fix, in code both kitchens
 * run, and nothing behind the door gained or lost or moved of its own. A photo sent
 * beside a model that could already look at it downloaded the vision model anyway,
 * because the chain named its own and never asked which one was on screen. The fix is in
 * the routing both kitchens share, so the counter stays at 5 and the label stays 1.5S5.
 * That is the test of the rule rather than an exception to it — a change to shared code
 * is not a new instance of the build behind the door, and calling it one would move the
 * counter on every release and make it count releases instead of builds.
 *
 * 1.4.8 is the fourteenth and it is the same case with three things in it. A key of your
 * own is asked about a photo instead of being taken off the chain for carrying one, which
 * is routing both kitchens share. The Windows wrapper keeps a cache and a storage folder
 * of its own, which belongs to neither kitchen — it is a window on whichever one it is
 * pointed at. And the release notes moved out of the entry chunk into a module loaded on
 * demand, which changes how both kitchens reach the same list rather than what is in it:
 * a load order is not door content. Nothing behind the door gained, lost or moved, so the
 * counter stays at 5 and the label stays 1.5S5 for a second release running.
 *
 * 1.4.8.5 is the sixteenth and it is the same case again, for the fourth release running:
 * snow, a markdown renderer, an order of assembly and two raised ceilings are all shared
 * code, and none of them is a new instance of the build behind the door.
 *
 * 1.4.9 is the seventeenth and it is the same case again, for the fifth release running:
 * a countdown, a model in the shared table, a recommended list in the shared picker,
 * two warnings and a cap on thinking are all code both kitchens run, drawn on a
 * picker both kitchens have. Nothing behind the door gained, lost or moved of its
 * own, so the counter stays at 5 and the label stays 1.5S5.
 *
 * 1.4.10 is the eighteenth and it is the same case again, for the sixth release running:
 * a code generator in the shared CodeHub, more rows in the shared provider list, sorting
 * in the shared shop, a thousand suggestions and an hour tint in the shared corner,
 * themes a visitor can mix in the shared settings, a tenth shared cupboard, and a
 * warning in the shared wrapper. Nothing behind the door gained, lost or moved of its
 * own, so the counter stays at 5 and the label stays 1.5S5.
 *
 * 1.4.10.1 is the nineteenth, and the same case again: a renderer loop in the
 * shared chat bubble, fixed in code both kitchens run. Nothing behind the
 * door gained, lost or moved, so both counters stay where the candidate
 * build left them (snapshots at five, candidates at one, label 1.5KC1).
 *
 * 1.4.10.2 is the twentieth, and the same case again: the shape of the folded
 * chat turn in the shared prompt assembly, and the thinking cap’s one
 * narrated status in the shared chat bubble, both fixed in code both
 * kitchens run. Nothing behind the door gained, lost or moved, so both
 * counters stay where the candidate build left them (snapshots at five,
 * candidates at one, label 1.5KC1).
 *
 * 1.4.8.1 is the fifteenth, and it is the same case as the fourteenth with one thing in
 * it. A model that reasons now shows what it reasoned about, in every way of answering, and
 * the fold survives a refresh. That is a bubble both kitchens draw, an engine both kitchens
 * run, and a field in a thread store neither kitchen shares with a server. Nothing behind
 * the door gained, lost or moved of its own, so the counter stays at 5 and the label stays
 * 1.5S5 for a third release running.
 *
 * 1.4 was the first release to close one, and 1.4.5 closed it again: through five
 * releases the constant named the release this build sat *on*, because there was nothing
 * it came before. It names a release that does not exist again, which is the older meaning
 * and the one the constant was written for. The two meanings were the same number for
 * five releases and are not now: the build behind the door is 1.4.8 plus a console log,
 * four device-fact lines in the AI bubble that the public kitchen does not print, an
 * experimental row of loader knobs in Settings, and since this build a second inference
 * engine — WebGL 2, for the devices that have nothing else — behind a switch that starts
 * off and is not drawn at all in the public kitchen. Until 1.4.7 it was also a studio layout, a
 * library of project files and nine language functions, and those were what 1.5 was being
 * tried on — before the studio was judged to need more building than it was worth, and
 * deleted instead of carried.
 *
 * 1.5 exists now, so the constant has its older meaning again: it names the
 * release this build sits on, as it did through the five releases after 1.4 —
 * the same value, now pointing at a release that has shipped.
 */
export const TVBR_CYCLE = '1.5';

/**
 * The label the backup kitchen reports for itself — derived, and deliberately not written
 * down here as a literal. This comment opened with `1.5S1` for several releases after the
 * value had moved past it, because nothing keeps a spelling in a comment true about a
 * spelling in a template. The line at the bottom of this block is the one that reaches the
 * screen, and a test reads the value rather than the prose.
 *
 * Five spellings exist, and each answers a different question rather than being a
 * different way to write one answer: TVBR says "before the release it is testing
 * toward", TVAR says "after one that has shipped", S says "this is unfinished work
 * somebody can open" and declines to answer about releases at all, KC says "put
 * forward for the release it sits in the cycle of", and BKB says only which kitchen
 * this is. Twenty-nine entries carry those spellings and keep them, because relabelling
 * an entry would rewrite the history of a build a person can still open.
 *
 * BKB was the right label for 1.4, 1.4.1, 1.4.1.1, 1.4.2 and 1.4.5, and it is worth
 * being precise about why, because the reason is what makes it the wrong one now. Those
 * builds sat *on* a release that had shipped. There was no open cycle for a build to be
 * a snapshot of, so a counter would have been counting nothing, and "the backup kitchen's
 * build of 1.4.5" was the whole truth about where they sat.
 *
 * That situation has ended rather than been reinterpreted. 1.5 does not exist, this build
 * is work in progress toward it, and that is what S has always meant. An open cycle also
 * comes in numbered instances, which is the property BKB deliberately gave up: the next
 * build in this cycle is 1.5S4 whether or not anything ships in between, and a label that
 * could not say that would leave two builds of the same open cycle calling themselves the
 * same thing. So the spelling goes back to the snapshot one, with its counter, and the
 * five BKB entries keep theirs.
 *
 * The rule for choosing between them is therefore not a matter of taste or of which is
 * newer: a build sitting on a release that has shipped reads BKB, and a build working
 * toward one that has not reads S with the number it is in that cycle.
 *
 * The constants are still called TVBR, TVBR_CYCLE and TVBR_LOG. Renaming them would
 * touch every one of those twenty-six entries and every test that reads them by name,
 * to no effect on a single visitor: the only place a spelling reaches the screen is
 * this template.
 *
 * 1.5KC1 takes the candidate spelling for the first time in this cycle. The
 * five snapshots keep theirs and their counter; candidates are counted by KC
 * above, beside them, the way 1.4's two candidates sat beside its six
 * snapshots. The template below is the one line that chooses between the
 * spellings, and it currently chooses KC.
 *
 * 1.5 shipped, so the template chooses BKB again \u2014 the spelling for a build
 * sitting on a release that has shipped \u2014 now derived from APP_VERSION itself:
 * the backup kitchen names the release it is a build of, and nothing else. Both
 * counters above sit at 0 and neither is consulted by the label.
 *
 * 1.5.5 narrows what earns a BKB *entry*: only a backup-only feature does
 * (Agent Mode, early). The mirror entries were removed; see the 1.5.5BKB entry.
 */
export const APP_VERSION_EXTENDED = `${APP_VERSION}BKB`;

/** What the footer of the changelog should call this build. */
export function appVersionLabel() {
  // It used to read `isBackupBuild() && TVBR > 0`, so a closed counter made both
  // kitchens report the release. That was accurate while the two builds were the same
  // build, and it stopped being accurate the moment the one behind the door carried
  // something the public one does not — which is now, with 1.4 shipped and a language
  // rewrite sitting on top of it. The backup kitchen always reports its own label.
  return isBackupBuild() ? APP_VERSION_EXTENDED : APP_VERSION;
}

