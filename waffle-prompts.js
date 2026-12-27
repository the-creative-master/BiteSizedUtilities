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
 * sentences of homework, so each pool is assembled from parts: twenty asks
 * a person might actually make, crossed with five plain ways of asking
 * them, gives a hundred distinct prompts; ten asks crossed with three ways
 * gives a utility's thirty. The asks are written as complete requests a
 * visitor would genuinely type -- explain, draft, quiz me, suggest --
 * because the bubble is a suggestion for a real conversation, not a
 * greeting card. (The first cut crossed theatrical openers with unrelated
 * questions and read like it; this is the rewrite.)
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
 * The asks. Written in the imperative, lower-case and without end
 * punctuation, because the framings below supply both -- "Can you quiz me
 * on the capitals of Europe?" -- and because a bare ask reads fine
 * capitalised as a sentence of its own. Each is something a person would
 * plausibly type into Waffle AI from where they are standing: at the
 * breakfast table, in the afternoon slump, winding down, or awake at
 * three in the morning.
 */
const TIME_ASKS = {
  morning: [
    "give me a short plan to make today feel organized",
    "suggest a simple breakfast I can make in ten minutes",
    "quiz me with five easy questions to wake my brain up",
    "explain how daylight saving time changes work, in plain words",
    "draft a friendly good-morning message for a group chat",
    "teach me ten useful Spanish words for travelling",
    "list three small things I can do to start a calmer morning routine",
    "explain why coffee helps people focus, in one short paragraph",
    "help me turn a messy to-do list into three clear priorities",
    "suggest a short stretching routine I can do beside my bed",
    "give me a memory trick for remembering the planets in order",
    "draft a polite email asking to move a meeting to tomorrow",
    "suggest a five-minute tidy-up routine for a messy desk",
    "quiz me on the capitals of Europe, one question at a time",
    "suggest a light morning drink besides coffee or tea",
    "explain in simple words how alarm clocks pick their ringing time",
    "give me three ideas for calmer school mornings",
    "teach me how to say hello, thanks, and goodbye in Japanese",
    "explain why we yawn when we wake up, simply",
    "help me pick an outfit for today from the weather in my head"
  ],
  afternoon: [
    "help me brainstorm names for a small weekend project",
    "explain how GPS figures out where I am, simply",
    "draft a short thank-you note to a teacher or coworker",
    "quiz me on multiplication tables, quick-fire",
    "suggest three ways to make a plain sandwich more interesting",
    "explain the difference between weather and climate in two sentences",
    "help me write a polite follow-up message after a job interview",
    "list the steps to change a bicycle tire, briefly",
    "teach me a simple trick for remembering pi to ten digits",
    "explain why the sky looks blue, for a curious ten-year-old",
    "suggest a twenty-minute study plan for a test tomorrow",
    "draft a short product description for a handmade mug",
    "give me three questions to ask when interviewing a babysitter",
    "explain how antibiotics work, in plain words",
    "help me plan a small birthday surprise on a tiny budget",
    "suggest ten names for a pet goldfish",
    "quiz me with five questions about ocean animals",
    "explain how a barcode scanner reads a price tag",
    "draft a short speech for a school assembly about reading",
    "list five things to check before buying a used bicycle"
  ],
  evening: [
    "tell me a very short calm bedtime story about a lighthouse keeper",
    "suggest a simple dinner using pasta, tomatoes, and garlic",
    "explain what a full moon is, in simple words",
    "help me write down three good moments from today",
    "quiz me gently with five easy general-knowledge questions",
    "suggest a cozy drink to sip while reading",
    "explain why we dream, as simply as you can",
    "draft a short poem about autumn leaves",
    "teach me how to fold a paper crane, step by step",
    "suggest a quiet evening walk in a small town",
    "explain the difference between a star and a planet I can see",
    "help me plan tomorrow's breakfast in one sentence",
    "list five relaxing songs by mood, no links needed",
    "tell me a short riddle I can pass on to a friend",
    "explain how a lighthouse beam reaches ships, simply",
    "suggest a simple dessert with apples and cinnamon",
    "draft a goodnight message for someone far away",
    "quiz me on what baby animals are called",
    "explain why the moon seems to follow our car, simply",
    "suggest a ten-minute evening routine for winding down"
  ],
  midnight: [
    "explain in calm words why sleep matters, briefly",
    "tell me a very short, gentle story that ends at sunrise",
    "suggest a quiet breathing pattern for settling down",
    "ask me one gentle trivia question, then wait for my answer",
    "explain what owls do all night, simply",
    "describe the sound of rain on a tent roof, slowly",
    "count down from one hundred by sevens with me, encouragingly",
    "explain why the night sky has so many stars, simply",
    "draft a few kind words to myself for tomorrow",
    "list five quiet things to notice in a dark room",
    "explain how a nightlight works, in simple words",
    "tell me a slow, detailed description of how pencils are made",
    "teach me how to say goodnight in five languages",
    "explain what dreams feel like for blind people, simply",
    "suggest a short, quiet poem about the moon",
    "quiz me on constellations, one gentle question at a time",
    "explain why yawning spreads from person to person",
    "help me write a one-line diary entry for today",
    "describe a calm beach at night, slowly, in a few sentences",
    "name three tiny things that went well today, then ask me for mine"
  ]
};

/**
 * Five plain ways of asking. The third is the ask standing as a sentence
 * of its own, which is why the asks are stored lower-case: the framing
 * capitalises the first letter rather than the bank having to care.
 */
const TIME_FRAMINGS = [
  ask => `Can you ${ask}?`,
  ask => `Please ${ask}.`,
  ask => `${ask.charAt(0).toUpperCase()}${ask.slice(1)}.`,
  ask => `I'd like you to ${ask}.`,
  ask => `Quick one: can you ${ask}?`
];

/** Three of the same, for inside a utility: the room already sets the topic. */
const UTILITY_FRAMINGS = [
  ask => `Can you ${ask}?`,
  ask => `Please ${ask}.`,
  ask => `${ask.charAt(0).toUpperCase()}${ask.slice(1)}.`
];

/**
 * Ten asks per utility, in the utility's own territory: things a person
 * standing in that room might genuinely want to ask Waffle AI next.
 */
const UTILITY_ASKS = {
  codehub: [
    "write a JavaScript function that reverses a string",
    "explain what a closure is, with a tiny example",
    "explain how to stop a loop that never ends",
    "write a small function that checks whether a number is prime",
    "explain the difference between == and === in JavaScript",
    "write code that turns Celsius into Fahrenheit for a list of temperatures",
    "explain what an API is, using a restaurant analogy",
    "write a tiny script that prints the numbers one to twenty",
    "explain step by step why a button click might do nothing",
    "write a function that counts the vowels in a sentence"
  ],
  calculator: [
    "teach me a fast trick for multiplying two-digit numbers",
    "explain how to split a bill three ways without a calculator",
    "show me an easy way to estimate fifteen percent of a price",
    "explain why dividing by zero has no answer",
    "teach me the percentage-change shortcut for discounts",
    "show me how to double a recipe amount in my head",
    "explain rounding numbers for kids, simply",
    "give me a quick way to check a subtraction answer",
    "teach me a trick for squaring numbers ending in five",
    "explain the size difference between a million and a billion"
  ],
  'graphing-calculator': [
    "explain what a graph of y equals x squared looks like, simply",
    "describe how a straight line changes when its slope grows",
    "explain what a parabola is, with an everyday example",
    "tell me how to read the axes on a graph without getting lost",
    "explain why graphs curve for x squared but not for x",
    "describe what happens to a line graph when the start value rises",
    "explain times tables as a picture I can see",
    "tell me how weather charts use two axes, simply",
    "explain what a peak on a graph means, with a hill analogy",
    "describe a sine wave like a rolling wave, in words"
  ],
  'art-studio': [
    "give me a simple drawing exercise for practising circles",
    "suggest a colour palette inspired by autumn leaves",
    "teach me how to shade a sphere with three tones",
    "suggest a tiny drawing challenge for today",
    "explain warm and cool colours with examples",
    "give me steps to draw a simple house in perspective",
    "suggest a background idea for a portrait sketch",
    "teach me a quick way to practise drawing straight lines",
    "explain what a colour wheel is, simply",
    "suggest three textures to try with a pencil"
  ],
  'pixel-art': [
    "teach me how to draw a tiny pixel heart step by step",
    "suggest a simple pixel-art character to practise with",
    "explain why pixel art uses limited colours on purpose",
    "give me a grid exercise for drawing a pixel tree",
    "suggest a palette for a night-sky pixel scene",
    "teach me how to shade a pixel pebble with two tones",
    "explain aliasing in pixel art, simply",
    "suggest a tiny pixel sword design in words",
    "give me a practice pattern for drawing pixel-art clouds",
    "explain how sprites work in old games, simply"
  ],
  'physics-hub': [
    "explain gravity like I am ten years old",
    "describe why a ball thrown up comes back down",
    "explain friction with three everyday examples",
    "tell me how a lever makes heavy things easier to lift",
    "explain why ice floats, simply",
    "describe momentum with a shopping trolley analogy",
    "explain sound as travelling waves, simply",
    "tell me why the Moon stays near Earth",
    "explain static electricity after a playground slide, simply",
    "describe how a seesaw balances two different weights"
  ],
  'periodic-table': [
    "quiz me on the symbol for gold, then reveal it",
    "explain what an element is, simply",
    "teach me a memory trick for the first five element symbols",
    "explain why oxygen matters to every breath I take",
    "tell me which element makes balloons float",
    "explain the difference between an atom and a molecule",
    "quiz me: which element does a pencil use?",
    "tell me why scientists arranged the elements in a table",
    "explain what metal means in the periodic table, simply",
    "suggest a fun fact about neon signs"
  ],
  'word-counter': [
    "help me shorten a sentence without losing its meaning",
    "suggest synonyms for the word happy for a story",
    "explain what a metaphor is, with two examples",
    "help me rewrite a long sentence into two short ones",
    "suggest better words than very for a paragraph",
    "explain active and passive voice, simply",
    "help me estimate how long a speech takes to say aloud",
    "suggest title ideas for a story about a lighthouse",
    "explain what a diary entry needs, briefly",
    "help me turn bullet notes into a smooth paragraph"
  ],
  'case-converter': [
    "explain why sentences start with a capital letter",
    "teach me the difference between title case and sentence case",
    "suggest a fun way to remember when to capitalise names",
    "explain why writing in all caps feels like shouting",
    "teach me how to write a postal address neatly",
    "explain abbreviations that always use capitals, with examples",
    "suggest simple headline capitalisation rules",
    "teach me when the word I is always capitalised, simply",
    "explain what a camelCase name looks like in programming",
    "suggest a quick check for missed capitals in a paragraph"
  ],
  'markdown-preview': [
    "teach me markdown bold and italic in one minute",
    "explain how to make a checklist in markdown",
    "show me how to turn words into a link in markdown, with an example",
    "explain headings in markdown for a beginner",
    "teach me how to add a quote block in markdown",
    "suggest a simple markdown table for weekly chores",
    "explain what a code block is for in markdown",
    "teach me how to make a numbered list in markdown",
    "show me the markdown for a horizontal line, simply",
    "explain why people write their notes in markdown"
  ],
  notepad: [
    "suggest a simple format for journalling in a plain text file",
    "teach me a quick way to capture ideas before they vanish",
    "suggest headings for a personal notes file",
    "explain how to keep a plain-text diary tidy",
    "give me a five-line template for meeting notes",
    "suggest a naming scheme for lots of notes files",
    "teach me a simple weekly review through old notes",
    "suggest a short checklist to keep pinned in a note",
    "explain how to tag notes inside plain text",
    "give me a one-page template for a book list"
  ],
  'waffle-translate': [
    "teach me how to say thank you in French, Spanish, and Japanese",
    "explain how translation apps guess the right meaning",
    "teach me ten polite Spanish phrases for travellers",
    "explain false friends between English and French, simply",
    "teach me how to ask where the station is in German",
    "suggest a fun way to practise new words daily",
    "explain what a literal translation gets wrong, simply",
    "teach me the numbers one to ten in Italian",
    "explain how interpreters keep up with fast speakers, briefly",
    "teach me a goodbye in five languages"
  ],
  'vocab-builder': [
    "quiz me on the word rapid with three choices",
    "teach me the word serene with an example sentence",
    "explain what a synonym is, simply",
    "teach me the word reluctant and how to use it",
    "quiz me: which word means very quiet and calm?",
    "teach me the word vivid with a picture in words",
    "explain antonyms with three pairs of examples",
    "teach me the word fragile and a memory trick for it",
    "quiz me on generous versus selfish, simply",
    "teach me the word ancient with a timeline in words"
  ],
  'piano-synth': [
    "teach me the notes of the C major scale in order",
    "explain what a beat is, with a clapping exercise",
    "teach me a simple melody to try with one finger",
    "explain the difference between a piano and a synth sound",
    "teach me how chords are built from three notes, simply",
    "suggest a tiny practice routine for piano beginners",
    "explain tempo markings like allegro and lento, simply",
    "teach me how to find middle C on any keyboard, in words",
    "explain what headphones do to practice sound, briefly",
    "suggest a warm-up exercise for clumsy fingers"
  ],
  'metronome-pro': [
    "teach me how to practise piano slowly with a metronome",
    "explain what BPM means, simply",
    "suggest a tempo for practising a tricky passage",
    "teach me how to clap a rhythm at sixty beats per minute",
    "explain why slow practice builds speed later",
    "suggest a metronome game for kids learning an instrument",
    "teach me to count four beats like one bar of music",
    "explain accelerando and rallentando, simply",
    "suggest a warm-up with a metronome for drummers",
    "teach me how to set a metronome near a resting heartbeat, simply"
  ],
  'waffle-studio': [
    "explain what a timeline means in video editing, simply",
    "teach me a simple rule for cutting a talking-head video",
    "suggest a title-card style for a family video",
    "explain why videos need transitions between scenes",
    "teach me how to plan a short intro, in words",
    "suggest background music moods for a travel clip, no links needed",
    "explain aspect ratio for phone versus TV, simply",
    "teach me a three-step plan to edit a birthday video",
    "explain what exporting a video means, simply",
    "suggest a calm ending card idea for a slideshow"
  ],
  percentage: [
    "teach me to find ten percent of any number quickly",
    "explain how discounts at a shop sale work, simply",
    "show me how to work out a restaurant tip without a calculator",
    "explain percentage points versus percent, simply",
    "teach me to turn a fraction into a percentage",
    "explain how battery percentages can jump around",
    "show me a trick to find twenty-five percent of a number",
    "explain interest rates in simple words",
    "teach me to compare two prices using percentages",
    "explain what a fifty percent chance really means"
  ],
  'dice-roller': [
    "explain the chance of rolling a six with one die",
    "tell me a fair way to choose who goes first with dice",
    "explain what odds mean in a simple dice game",
    "suggest a quick classroom dice game for maths practice",
    "explain why two dice make seven the likeliest total",
    "teach me a simple scoring game with three dice",
    "explain luck versus strategy in dice games, simply",
    "suggest a fair way to settle a tie with dice",
    "tell me how many outcomes two dice can show",
    "explain a snake-eyes roll in plain words"
  ],
  'password-generator': [
    "explain what makes a password hard to guess",
    "teach me a passphrase trick I can actually remember",
    "explain why reusing passwords is risky, simply",
    "suggest a way to build a strong password from a sentence",
    "explain what two-factor codes are for, simply",
    "teach me a pattern for remembering strong passwords",
    "explain length versus complexity in passwords, simply",
    "explain what a password manager does, simply",
    "teach me how to spot a fake login page, briefly",
    "explain why birthdays make terrible passwords"
  ],
  pomodoro: [
    "explain the pomodoro idea in two sentences",
    "suggest a gentle five-minute break activity",
    "teach me how to start a study session without dread",
    "suggest a short stretch routine for a work break",
    "explain why timed sprints help focus, simply",
    "suggest a tiny reward after four study rounds",
    "teach me a two-minute breathing reset between rounds",
    "suggest how to pick one task for the next round",
    "explain what to do when a round gets interrupted",
    "suggest a calm way to end a study session"
  ]
};

/** Cross asks with framings: every ask in every plain way of asking it. */
const crossAsks = (asks, framings) => framings.flatMap(frame => asks.map(frame));

/** 100 per band: twenty asks, five framings. */
export const TIME_PROMPTS = Object.fromEntries(
  TIME_BANDS.map(band => [band, crossAsks(TIME_ASKS[band], TIME_FRAMINGS)])
);

/** 30 per utility: ten asks, three framings. */
export const UTILITY_PROMPTS = Object.fromEntries(
  Object.entries(UTILITY_ASKS).map(([toolId, asks]) => [toolId, crossAsks(asks, UTILITY_FRAMINGS)])
);

/** The twenty utilities that carry a pool of their own, CodeHub first. */
export const UTILITY_PROMPT_TOOLS = Object.keys(UTILITY_ASKS);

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
