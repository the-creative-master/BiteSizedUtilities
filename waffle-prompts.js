/**
 * Sir Waffle's suggestions: a thousand questions, sorted by the hour and by
 * the room you're standing in.
 *
 * Before 1.4.10 the speech bubble over Sir Waffle said "Boing! Touch me for
 * Waffle AI!" and that was the whole of its vocabulary. It still says that
 * when Sir Waffle Personalization is switched off in Settings. When it is on
 * — the default — the bubble instead offers a question worth asking Waffle
 * AI, picked from a pool of exactly 1,000:
 *
 *   - 100 for each time of day: morning, afternoon, evening and midnight;
 *   - 600 more for inside specific utilities, thirty each for twenty of
 *     them, CodeHub first among equals.
 *
 * A pool of a hundred hand-written sentences per band would be four hundred
 * sentences of homework, so each pool is assembled from parts: ten hellos
 * crossed with ten questions gives a band's hundred; inside a utility,
 * five remarks on the room crossed with six questions gives its thirty.
 * Every line is Sir Waffle actually talking to the person in front of him
 * -- "Oh hello there! How are you?" -- because that is what a speech bubble
 * over a gentleman's head is for. (The first cut crossed theatrical openers
 * with unrelated questions and read like it; the second and third wrote
 * task offers in two different voices. People do not open a chat with a
 * to-do list; they say hello.)
 *
 * Inside a utility that has a pool of its own, that pool wins: somebody in
 * CodeHub gets coding questions at any hour, because the room they're in is
 * a stronger signal than the clock. Everywhere else the clock answers.
 *
 * The same module answers the second half of the feature: which band of the
 * day it is right now. `app.js` stamps it on the document as
 * `data-time-band` and the stylesheet dresses the kitchen for the hour with
 * a tint laid over whatever theme is wearing — a layer, never a replacement,
 * so personalization and themes compose instead of fighting.
 */

/** Where the on/off switch lives. Versioned in the key, like the BYOK config. */
export const PERSONALIZATION_LS_KEY = 'waffle-ai-personalization-v1';

/** The four bands of the day, in the order the sun walks through them. */
export const TIME_BANDS = ['morning', 'afternoon', 'evening', 'midnight'];

/**
 * Which band a moment belongs to.
 *
 * Morning is the small hours' end to noon, afternoon to the early evening,
 * evening to ten, and midnight — the night-owl band, prompts written for
 * somebody awake when they shouldn't be — from ten at night to five in the
 * morning. Boundaries at five in the morning rather than midnight because
 * the person still up at four is in the midnight band's company, not the
 * morning's.
 */
export function timeBandFor(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'midnight';
}

/* ------------------------------------------------------------------ */
/*  the parts                                                          */
/* ------------------------------------------------------------------ */

/**
 * By the hour: ten hellos crossed with ten questions about you. The hellos
 * carry the band -- morning is bright, midnight is hushed -- and the
 * questions are the same gentle small talk anybody might open with, so
 * every crossing reads like one breath of conversation rather than two
 * lists stapled together: "Oh hello there! How are you?"
 */
const TIME_OPENERS = {
  morning: [
    "Oh hello there!",
    "Morning, morning!",
    "Well hello, you!",
    "Ah, you're up! Lovely.",
    "Good morning!",
    "Oh good, you're awake!",
    "Hello hello!",
    "Morning! The kitchen's just waking up too.",
    "Well, well — look who it is!",
    "Rise and shine!"
  ],
  afternoon: [
    "Oh hello there!",
    "Afternoon! Fancy seeing you here.",
    "Well hello, afternoon you!",
    "Ah, the afternoon slump sends its regards.",
    "Hello again! The day's half done.",
    "Oh good, you're still about!",
    "Well, well — afternoon visitor!",
    "Hello hello! Kettle's on, in my head.",
    "Afternoon, afternoon!",
    "Oh, there you are!"
  ],
  evening: [
    "Oh hello there!",
    "Evening! The lamps are on.",
    "Well hello, evening you!",
    "Ah, you made it to the cosy hours.",
    "Hello hello! Kettle weather.",
    "Evening, evening!",
    "Oh good, you're here for the quiet part of the day.",
    "Well, well — evening visitor!",
    "Hello! Apron off, feet up soon.",
    "Oh, there you are — evening already!"
  ],
  midnight: [
    "Oh hello there!",
    "Well hello, night owl!",
    "Still awake? Me too.",
    "Ah, the quiet hours. Hello.",
    "Hello hello — just us and the moon.",
    "Oh, you're up late too!",
    "Night-time you! Welcome.",
    "Well, well — midnight visitor.",
    "Psst. Hello.",
    "Can't sleep either? Pull up a chair."
  ]
};

const TIME_QUESTIONS = {
  morning: [
    "How are you today?",
    "Sleep well?",
    "Had breakfast yet?",
    "How's your morning going so far?",
    "Got anything nice planned for today?",
    "Tea or coffee today?",
    "Early start, or easing in gently?",
    "How did you sleep?",
    "Big day ahead, or a quiet one?",
    "Fancy a chat before the day begins?"
  ],
  afternoon: [
    "How's your day going?",
    "Had lunch yet?",
    "Afternoon slump, or second wind?",
    "How are you holding up?",
    "Anything fun happening this afternoon?",
    "Fancy a little chinwag?",
    "How's it all going?",
    "Got a moment for a chat?",
    "Day treating you kindly so far?",
    "What are you up to this afternoon?"
  ],
  evening: [
    "How was your day?",
    "Had dinner yet?",
    "Cosy evening ahead, or busy one?",
    "How are you this evening?",
    "Anything nice happen today?",
    "Fancy unwinding with a chat?",
    "How's the evening treating you?",
    "Got plans tonight, or taking it easy?",
    "What was the best bit of your day?",
    "Cup of something warm, perhaps?"
  ],
  midnight: [
    "How are you?",
    "Couldn't sleep, or just enjoying the quiet?",
    "How's it going, night owl?",
    "Fancy a gentle chat?",
    "Wide awake, or winding down?",
    "How are you holding up tonight?",
    "Late one, is it?",
    "Want some quiet company?",
    "How's your night going?",
    "Shall we whisper a bit? The kitchen's asleep."
  ]
};

/**
 * By the room: five remarks on where you are, crossed with six questions
 * that fit any room. Sir Waffle notices the calculator in your hand and
 * says so, then asks after you -- "Ooh, sums. I'll keep up. How are you?"
 */
const UTILITY_QUESTIONS = [
  "How are you?",
  "Fancy a chat while you're here?",
  "How's it going in here?",
  "Working on something fun?",
  "All good in your world?",
  "How's your day treating you?"
];

const UTILITY_REMARKS = {
  codehub: [
    "Ooh, CodeHub! What are we making today?",
    "Mind the semicolons — hello!",
    "Back among the brackets, I see.",
    "CodeHub it is. Fiddling or building, today?",
    "Hello hello! Something clever in the works?"
  ],
  calculator: [
    "Numbers! My favourite kind of lunch.",
    "Calculator out — what are we counting?",
    "Ooh, sums. I'll keep up.",
    "Hello! Fancy a bit of arithmetic?",
    "A calculator, is it? Business or pleasure?"
  ],
  'graphing-calculator': [
    "Curvy lines and straight lines — hello!",
    "Graphing! Oh, I do love a good parabola.",
    "Hello! What shape are we making today?",
    "Axes at the ready, then. Hello hello!",
    "Ooh, graphs. Mind if I look over your shoulder?"
  ],
  'art-studio': [
    "Ooh, the art studio! Colour everywhere.",
    "Hello! Got a blank page to fill?",
    "Paint and pencils — my kind of room.",
    "Well hello, artist. What are we making?",
    "Ooh, lovely. Smells of turpentine (imaginary)."
  ],
  'pixel-art': [
    "Tiny pixels, big charm — hello!",
    "Pixel art! Every square counts.",
    "Hello hello! Making something small and perfect?",
    "Ooh, retro. I feel nostalgic already.",
    "A tiny canvas! What little wonder is this?"
  ],
  'physics-hub': [
    "Physics! Mind if I ask how gravity's treating you?",
    "Hello! Big questions in here, I hear.",
    "Ooh, forces and motion. Careful, you'll drop something upward.",
    "Well hello. Let's defy something, gently.",
    "Physics room! My favourite way to fall over."
  ],
  'periodic-table': [
    "Elements! Hello, table of wonders.",
    "Ooh, the periodic table. Gold's my favourite.",
    "Hello hello! Which element are we visiting?",
    "Mind the noble gases — they like their space.",
    "The whole table, laid out. Hello!"
  ],
  'word-counter': [
    "Words! Hello, fellow word nerd.",
    "Counting words, or wrestling them?",
    "Ooh, a writing day. Hello!",
    "Hello hello! How's the draft behaving?",
    "Paragraphs! I'll keep count, you keep writing."
  ],
  'case-converter': [
    "Capitals and lowercase — hello!",
    "Ooh, case matters. I approve.",
    "Hello! Shouting in uppercase, or whispering lowercase?",
    "Well hello. Every letter in its place?",
    "Case Converter! Fancy, fancy."
  ],
  'markdown-preview': [
    "Markdown! Hello, little asterisks.",
    "Ooh, notes with formatting. Hello!",
    "Hello hello! Bold words today?",
    "Mind the hashes — they mean headings.",
    "A preview window! What are we writing?"
  ],
  notepad: [
    "A plain notepad. Honest paper, that.",
    "Hello! Jotting something down?",
    "Ooh, notes. My memory's made of these.",
    "Well hello. Pen poised?",
    "Quiet little notepad. What thoughts today?"
  ],
  'waffle-translate': [
    "Translate! Bonjour, hello!",
    "Ooh, languages. I speak fluent waffle.",
    "Hello hello — or ought I say it in French?",
    "Words from far away, welcome here.",
    "Well hello, polyglot. What are we rendering?"
  ],
  'vocab-builder': [
    "New words! Hello, vocabulary vault.",
    "Ooh, word learning. Serene, indeed.",
    "Hello hello! Expanding that splendid brain?",
    "Words, words, words — my favourite soup.",
    "Well hello. Shall we wordsmith?"
  ],
  'piano-synth': [
    "Piano! Oh, I do love a tune.",
    "Hello! Keys at the ready?",
    "Ooh, music. Mind if I hum along?",
    "Well hello, musician. Something cheerful?",
    "The piano room! Lovely."
  ],
  'metronome-pro': [
    "Tick tock — hello!",
    "Metronome out! Keeping time, are we?",
    "Ooh, rhythm. Hello hello!",
    "Well hello. Slow and steady?",
    "Tick, tock, hello. Fancy a tempo?"
  ],
  'waffle-studio': [
    "A video studio! Lights down, camera up.",
    "Hello! Rolling… and action-ish.",
    "Ooh, editing. Mind if I watch the timeline?",
    "Well hello, director. What are we cutting?",
    "Studio time! Hello hello."
  ],
  percentage: [
    "Percentages! Ooh, discounts and tips.",
    "Hello! Splitting the bill again?",
    "Ooh, parts of a hundred — hello!",
    "Well hello. Maths, but tasty.",
    "Percentage corner! How's a hundred treating you?"
  ],
  'dice-roller': [
    "Dice! Oh, I do love a rattle.",
    "Hello! Feeling lucky?",
    "Ooh, rolling. Sixes queue up here.",
    "Well hello, gambler. Gentle stakes?",
    "Dice out! What are we deciding?"
  ],
  'password-generator': [
    "Passwords! Shh — secret room.",
    "Hello! Locking things up properly?",
    "Ooh, strong passwords. I approve greatly.",
    "Well hello. Random letters, anyone?",
    "Secret-keeper's corner. Hello!"
  ],
  pomodoro: [
    "Pomodoro! Shall we work in little sprints?",
    "Hello! Twenty-five minutes of glory?",
    "Ooh, tomatoes and timers — hello!",
    "Well hello. One round, then a stretch?",
    "Focus room! Lovely to see you."
  ]
};

/** 100 per band: ten hellos crossed with ten questions. */
export const TIME_PROMPTS = Object.fromEntries(
  TIME_BANDS.map(band => [band, TIME_OPENERS[band].flatMap(o => TIME_QUESTIONS[band].map(q => `${o} ${q}`))])
);

/** 30 per utility: five remarks on the room crossed with six questions. */
export const UTILITY_PROMPTS = Object.fromEntries(
  Object.entries(UTILITY_REMARKS).map(([toolId, remarks]) => [toolId, remarks.flatMap(r => UTILITY_QUESTIONS.map(q => `${r} ${q}`))])
);

/** The twenty utilities that carry a pool of their own, CodeHub first. */
export const UTILITY_PROMPT_TOOLS = Object.keys(UTILITY_REMARKS);

/** The whole set, counted rather than claimed: 400 by the clock, 600 by the room. */
export const PROMPT_POOL_TOTAL =
  TIME_BANDS.reduce((n, band) => n + TIME_PROMPTS[band].length, 0) +
  UTILITY_PROMPT_TOOLS.reduce((n, toolId) => n + UTILITY_PROMPTS[toolId].length, 0);

/**
 * One suggestion, for the bubble.
 *
 * `random` is a parameter rather than `Math.random` reached for directly,
 * for the same reason every other seam in this kitchen takes one: a test
 * that wants the first prompt, or the last, should not have to win a raffle
 * to get it. The room wins over the clock when the room has a pool.
 */
export function pickSirWafflePrompt({ now = new Date(), toolId = null, random = Math.random } = {}) {
  const band = timeBandFor(now);
  const pick = pool => pool[Math.floor(random() * pool.length)];
  if (toolId && UTILITY_PROMPTS[toolId]?.length) {
    return { text: pick(UTILITY_PROMPTS[toolId]), band, source: 'utility', toolId };
  }
  return { text: pick(TIME_PROMPTS[band]), band, source: 'time', toolId: null };
}

/* ------------------------------------------------------------------ */
/*  the switch and the hour                                            */
/* ------------------------------------------------------------------ */

/**
 * Where the switch can be read from. The app's own storage wrapper is not
 * importable from here without a cycle, so this takes anything with the
 * localStorage shape — which is also the shape a test hands it.
 */
function defaultStore() {
  try { return globalThis.localStorage; } catch { return null; }
}

/** On unless somebody has turned it off. An unreadable store reads as on: personalization offered is the kinder failure than a switch that looks broken. */
export function isSirWafflePersonalizationOn(store = defaultStore()) {
  try {
    return store?.getItem(PERSONALIZATION_LS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSirWafflePersonalization(on, store = defaultStore()) {
  try { store?.setItem(PERSONALIZATION_LS_KEY, on ? 'on' : 'off'); } catch {}
  return isSirWafflePersonalizationOn(store);
}

/**
 * Stamp the hour on the document, or take the stamp off.
 *
 * Returns the band it stamped, or null while the switch is off or there is
 * no document to stamp — the stylesheet keys its tint off the attribute, so
 * removing it is the whole of undressing the kitchen, and nothing here
 * reaches for a theme to do it.
 */
export function applyTimeOfDay(doc = globalThis.document, { now = new Date(), on = null, store = defaultStore() } = {}) {
  const enabled = on === null ? isSirWafflePersonalizationOn(store) : Boolean(on);
  const root = doc?.documentElement;
  if (!root) return null;
  if (!enabled) {
    delete root.dataset.timeBand;
    return null;
  }
  const band = timeBandFor(now);
  root.dataset.timeBand = band;
  return band;
}
