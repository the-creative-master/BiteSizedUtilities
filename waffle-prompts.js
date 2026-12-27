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
 * sentences of homework, so each pool is assembled from parts: ten openers
 * crossed with ten questions gives a hundred distinct prompts, and five
 * openers crossed with six questions gives a utility's thirty. The parts
 * are written to combine — an opener is a greeting with the sentence left
 * open, a question is written to finish any of them grammatically — which
 * is why "Good morning, Sir Waffle —" and "why do we yawn in the morning?"
 * can be authored in separate lists and still meet politely.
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

const TIME_PARTS = {
  morning: {
    openers: [
      'Good morning, Sir Waffle — ',
      'Rise and shine! ',
      'Morning! ',
      'First coffee in hand — ',
      'A fresh morning question: ',
      'Before the day gets going, ',
      'Morning, keeper of the kitchen — ',
      'Sunrise thought: ',
      'New day, new question — ',
      'While the kettle boils — '
    ],
    asks: [
      'why do we yawn in the morning?',
      'what wakes our bodies up before the alarm does?',
      'give me a five-minute morning stretch routine I can do beside the kettle',
      'plan a simple breakfast from what a small kitchen might already have',
      "explain circadian rhythms like I'm still half asleep",
      'what is one small habit that makes mornings noticeably calmer?',
      'how long should a good power nap be, and when is the best time for one?',
      'write me a gentle two-line poem about the first light of day',
      'what are three good words to start today with?',
      'teach me the 4-4-4 breathing pattern for a calmer start'
    ]
  },
  afternoon: {
    openers: [
      'Afternoon, Sir Waffle — ',
      'Midday musing: ',
      'A slow-afternoon question — ',
      'Hey, while the kettle is on — ',
      'Afternoon, keeper of crumbs — ',
      'One for the quiet hours: ',
      'Sir Waffle, quick one — ',
      'While lunch settles — ',
      'An afternoon ponder: ',
      'Tea-break question — '
    ],
    asks: [
      'explain how a fridge keeps food cold, in plain words',
      "what's the difference between a simmer and a rolling boil?",
      'give me a three-ingredient snack idea for the afternoon slump',
      'how does a microwave actually heat food?',
      'write a haiku about rain on a kitchen window',
      'what makes bread dough rise?',
      "explain interest rates like I'm buying my first kettle on credit",
      'how do I make a to-do list I will actually finish?',
      'what is a good way to learn one new word every afternoon?',
      'tell me a tiny story about a waffle that wanted to travel'
    ]
  },
  evening: {
    openers: [
      'Evening, Sir Waffle — ',
      'As the lamps come on — ',
      'Good evening! ',
      'A fireside question — ',
      'Evening at the kitchen table — ',
      'While dinner simmers — ',
      'Twilight thought: ',
      'Good evening, sleepy waffle — ',
      'One for the lamplight — ',
      'After a long day — '
    ],
    asks: [
      "what's a calm recipe I can cook without thinking too hard?",
      'explain why the moon seems bigger near the horizon',
      'write three lines of a bedtime story about a friendly kitchen ghost',
      'how do I wind down from screens in twenty minutes?',
      'what is the difference between a star and a planet I can point at?',
      'give me a short evening stretch for shoulders and neck',
      'help me list three small good things from today',
      'explain how dew forms on the grass at dusk',
      'what is one kind thing I could say to someone tomorrow?',
      'compose a lullaby couplet about warm waffles and lamplight'
    ]
  },
  midnight: {
    openers: [
      'Still awake? ',
      'Burning the midnight oil — ',
      'The 2 a.m. club asks: ',
      'While everyone sleeps — ',
      'Night-owl question: ',
      'Sir Waffle, the stars are out — ',
      'A midnight musing: ',
      'Up past bedtime — ',
      'Quiet hours, loud thoughts — ',
      'One for the insomniacs — '
    ],
    asks: [
      'why does the internet feel weirder at 2 a.m.?',
      'explain dreams like a friendly night guard explains the building',
      'what stars can I look for on a clear night, and how do I find them?',
      'give me a quiet puzzle I can solve in bed without a screen',
      'write a short poem for insomniacs and night bakers',
      'how do owls see so well in the dark?',
      "what's the lore behind midnight snacks?",
      'teach me a counting-down breathing trick for racing thoughts',
      'explain why time feels slower when you are awake at night',
      'tell me a very short story that ends with sunrise'
    ]
  }
};

/** Shared across the utility pools: five ways to start, one of them silent. */
const UTILITY_OPENERS = ['', 'Quick one — ', 'Help me: ', 'Sir Waffle, ', 'Curious: '];

/**
 * Thirty questions for each of twenty rooms in the kitchen.
 *
 * Six written asks per utility, crossed with the five shared openers. The
 * asks are written capital-first and self-contained, because one opener is
 * empty and a prompt that needs its greeting to make sense is a prompt that
 * reads broken a fifth of the time it is offered.
 */
const UTILITY_ASKS = {
  'codehub': [
    'Write a small function that checks whether a number is prime, and explain it in one line.',
    'How do I sort a list of names without changing the original list?',
    'Write code that counts the vowels in a sentence, in the language I am using.',
    'Explain what a closure is, with a tiny example I can actually run.',
    'Write a loop that prints a triangle of stars, five rows tall.',
    'How do I read text, split it into lines, and print the longest line?'
  ],
  'calculator': [
    'Work this out step by step: a 15% tip on a $64 meal, split four ways.',
    'How do I turn a fraction into a percentage without a calculator?',
    'Explain why dividing by zero is banned, using a cake as the example.',
    "What's 7 × 8, and a trick for remembering the tricky times tables?",
    'Help me estimate 18% of 250 in my head, then check the answer.',
    'Why does 0.1 + 0.2 not equal 0.3 on a computer?'
  ],
  'graphing-calculator': [
    'What does the curve y = x² look like, and where does it cross zero?',
    'Explain what a gradient means, using a hill as the example.',
    'What changes when I add +3 to x², in words a beginner would grasp?',
    'Why do parabolas have a lowest point, and how do I find it?',
    'What is a sine wave, and where would I meet one in music?',
    'How do I find where two lines cross without guessing?'
  ],
  'art-studio': [
    'Suggest a colour palette inspired by autumn leaves.',
    'Teach me a simple shading trick for round shapes.',
    'Give me a five-minute drawing warm-up using only circles.',
    "What's the difference between hue, saturation and value?",
    'Invent a tiny character I can draw in six shapes or fewer.',
    'How do I make two colours feel calm together?'
  ],
  'pixel-art': [
    'Design a tiny 8×8 pixel heart I can copy grid by grid.',
    'What makes pixel art readable at very small sizes?',
    'Give me a sprite idea for a kitchen-themed game.',
    'How many colours should a tiny sprite really need?',
    'Teach me to shade a pixel sphere in four steps.',
    'Invent a one-tile pattern that repeats nicely.'
  ],
  'physics-hub': [
    "Explain gravity like I'm dropping a waffle off the counter.",
    'Why does a ball thrown sideways fall in a curve?',
    "What's kinetic energy, in terms of a rolling pin?",
    'How fast would I fall after one second? Show the working.',
    'Explain friction with examples from a kitchen floor.',
    'What is momentum, and why do trucks have so much of it?'
  ],
  'periodic-table': [
    'Tell me something surprising about element 118.',
    'Why is iron the element inside stars and kettles alike?',
    "Explain the periodic table's rows like a spice rack.",
    'What does carbon do in diamonds and in toast?',
    'Pick a random element and tell me a story about it.',
    'Why do helium balloons float but air-filled ones sink?'
  ],
  'word-counter': [
    'How many words are in a typical short story chapter?',
    "Explain what a reading-age score means, using a children's book as the example.",
    "What's a good word-count target for a one-page letter?",
    "In 'don't', does the apostrophe split one word into one or two?",
    'How long does it take to read 500 words out loud?',
    'Suggest a words-per-day writing goal for a beginner.'
  ],
  'case-converter': [
    "Explain kebab-case, snake_case and camelCase, one line each.",
    'When would I want Title Case instead of Sentence case?',
    "Show me 'the waffle saves the day' written as a headline, in three styles.",
    'Why do URLs prefer lowercase?',
    "What's the difference between UPPER CASE and small caps?",
    'Give me three rules for clear headings.'
  ],
  'markdown-preview': [
    'Teach me markdown bold, italics and headings in one tiny example.',
    "What's a good way to structure a recipe in markdown?",
    'Explain when a numbered list beats bullet points.',
    'Show me how a link looks in markdown, and what it becomes.',
    'How do I make a clean checklist a kitchen notebook would love?',
    "What's the difference between a heading and a blockquote?"
  ],
  'notepad': [
    "Turn these jumbled thoughts into a tidy three-line note: busy day, call mum, buy syrup.",
    'Draft a one-paragraph journal entry about today.',
    'Give me a tiny template for a daily to-do list.',
    "Rewrite this reminder more politely: 'buy milk or else'.",
    'Summarise a long paragraph I paste in, in two sentences.',
    'Invent a grocery list for a pancake breakfast for four.'
  ],
  'waffle-translate': [
    "How do you say 'the waffles are ready' in French?",
    'Teach me to count to five in Japanese.',
    "What's the politest way to say thank you in Spanish?",
    'How do greetings differ across cultures, beyond the literal words?',
    'Give me three useful travel phrases in Italian.',
    "Why do some languages have no single word for 'breakfast'?"
  ],
  'vocab-builder': [
    "Teach me the word 'petrichor' with an example sentence.",
    "Give me three synonyms for 'happy' that are not 'happy'.",
    "What's the difference between 'affect' and 'effect'?",
    "Quiz me: make a fill-in-the-blank sentence using 'serene'.",
    "Invent a mnemonic to remember the spelling of 'restaurant'.",
    'Explain what a homophone is, with three delicious examples.'
  ],
  'piano-synth': [
    'Describe, in words, the first notes of a simple lullaby.',
    'Explain what a minor chord feels like compared to a major one.',
    'How do I practise scales without getting bored by day three?',
    "What's an arpeggio, and can you spell one out for me?",
    'Teach me a one-hand melody from a folk song.',
    'Why do pianos have black keys in groups of two and three?'
  ],
  'metronome-pro': [
    'What BPM feels like a calm walking pace?',
    'Explain what a time signature of 3/4 means to a dancer.',
    'Give me a five-minute rhythm practice using only body percussion.',
    'Why does music at 120 BPM feel energetic?',
    'How many beats fit in a 30-second clip at 90 BPM?',
    'Teach me to clap a 6/8 groove step by step.'
  ],
  'waffle-studio': [
    'Suggest a warm colour grade for a sunset kitchen photo.',
    'Explain what a layer opacity slider actually does to a photo.',
    'Give me a checklist to run before exporting a short video.',
    "What's the difference between cropping and resizing a photo?",
    'Invent title-card text for a cooking video intro.',
    'How do I make text readable over a busy background?'
  ],
  'percentage': [
    "A jacket drops from $80 to $60 — what percentage off is that?",
    'How do I add 15% tax in my head, step by step?',
    'Explain percentage points versus percent, using wages as the example.',
    'If a recipe needs 20% less salt, how much is that from 50 g?',
    "What's 12.5% of 96, and the fraction hiding inside it?",
    "Why do shops love '50% off' signs? Give me a tiny economics lesson."
  ],
  'dice-roller': [
    'What are the odds of rolling a six twice in a row?',
    'Explain expected value, using a board-game die as the example.',
    'Invent a tiny dice game for two players and a kitchen table.',
    'Why is rolling at least one six in four rolls more likely than not?',
    "What's the average roll of two dice, and why?",
    'How would you weight a die so sixes come up half the time?'
  ],
  'password-generator': [
    'Explain what makes a passphrase stronger than a short password.',
    'How long would a four-word passphrase take to crack, roughly?',
    'Teach me a system for remembering ten passwords safely.',
    'Why is reusing one password everywhere such a bad idea?',
    "What's the difference between encryption and hashing, for passwords?",
    'Invent a memorable passphrase template about waffles.'
  ],
  'pomodoro': [
    'Plan three pomodoro blocks for revising a chapter by Friday.',
    'What should a five-minute break look like, away from a screen?',
    'How do I make a task small enough for one 25-minute block?',
    'Explain why timed work helps brains that wander.',
    'Give me a gentle ritual to start a boring task.',
    'What do I do when a pomodoro ends in the middle of a sentence?'
  ]
};

/* ------------------------------------------------------------------ */
/*  the pools                                                          */
/* ------------------------------------------------------------------ */

const cross = (openers, asks) => openers.flatMap(opener => asks.map(ask => `${opener}${ask}`));

/** 100 prompts per band, complete and distinct. */
export const TIME_PROMPTS = Object.fromEntries(
  TIME_BANDS.map(band => [band, cross(TIME_PARTS[band].openers, TIME_PARTS[band].asks)])
);

/** 30 prompts per utility that has a pool, keyed by utility id. */
export const UTILITY_PROMPTS = Object.fromEntries(
  Object.entries(UTILITY_ASKS).map(([toolId, asks]) => [toolId, cross(UTILITY_OPENERS, asks)])
);

/** The utilities that carry a pool of their own, in the order written. */
export const UTILITY_PROMPT_TOOLS = Object.keys(UTILITY_ASKS);

/** 400 by the clock, 600 by the room: the whole thousand, counted from the pools themselves. */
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
