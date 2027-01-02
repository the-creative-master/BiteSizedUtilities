/**
 * The cupboards, defined in one place.
 *
 * Every shelf in the kitchen is declared here as plain data — id, name,
 * door copy, icon, colours, the tool that gets the plinth, and the tools on
 * the shelf as [id, name, description] triples, in the order they are read.
 * Nothing else in the kitchen hard-codes a cupboard: the doors, the search,
 * the backup-door splice and the tool counts all resolve from these
 * declarations, so adding a shelf is writing one block below, and retiring
 * one is deleting it.
 *
 * `catalog.js` re-exports everything here for the older importers; this file
 * is the definition, that one is the doorway. The backup-only lists and the
 * resolvers that read them live here too, for the same reason: a cupboard
 * defined anywhere else would be a cupboard the resolvers cannot see.
 */

export const cupboards = [
{id:'math',name:'Math & Numbers',short:'15 chunky number toys',icon:'◈',color:'#c7e3b5',trim:'#8fb977',star:'calculator',tools:[
  ['calculator','Calculator','Chunky tactile arithmetic keypad'],
  ['graphing-calculator','Graphing Calculator','Plot curves on a 2.5D grid'],
  ['bodily-calculator','Bodily Calculator','BMI, calories & cozy health stats'],
  ['fractions','Fraction Calculator','Mix & reduce chunky fractions'],
  ['percentage','Percentage Calculator','Discounts, tips & quick percents'],
  ['dice-roller','Dice Roller','Roll & edit 2.5D custom dice'],
  ['roman-numerals','Roman Numeral Calculator','Large numbers with vinculum'],
  ['prime-checker','Prime Number Checker','Spot primes with confetti pops'],
  ['equation-solver','Equation Solver','Linear, quadratic & 2×2 systems, worked'],
  ['statistics-lab','Statistics Lab','Mean, median, quartiles & a histogram'],
  ['matrix-calculator','Matrix Calculator','Add, multiply, invert & determinants'],
  ['geometry-calculator','Geometry Calculator','Areas, perimeters & volumes of 9 shapes'],
  ['factors-gcd','Factors, GCD & LCM','Prime factorisations & common multiples'],
  ['base-converter','Developer Base Converter','Bits, bytes & number bases'],
  ['timestamp','Timestamp Kitchen','A moment in every format']
]},
{id:'code',name:'Coding & Developing',short:'Fresh ideas, freshly coded',icon:'⌘',color:'#f6cfa0',trim:'#d39c5d',star:'codehub',tools:[
  ['codehub','CodeHub','Your little in-browser coding workshop'],
  ['regex-tester','Regex Tester','Find just what you are looking for'],
  ['uuid-generator','UUID Generator','A uniquely useful little identifier'],
  ['jwt-decoder','JWT Decoder','Peek inside a token, locally'],
  ['css-minifier','CSS Minifier','Less space, same lovely styles'],
  ['js-formatter','JavaScript Formatter','Give your code breathing room'],
  ['sql-formatter','SQL Formatter','Serve your queries neatly'],
  ['hash-playground','Hash Playground','Small fingerprints for your text'],
  ['color-tokens','Color Tokens','Turn a palette into CSS variables'],
  ['git-cheatsheet','Git Cheatsheet','A helping hand with your history'],
  ['http-status','HTTP Status Codes','Understand what the server said'],
  ['number-base','Number Base Converter','Binary, octal, decimal, hex & base-36'],
  ['sequence-playground','Sequence Playground','8 physical sequence tiles to explore'],
  ['json-formatter','JSON Formatter','Untangle your curly brackets'],
  ['base64','Base64 Studio','Encode & decode a little mystery']
]},
{id:'text',name:'Text & Files',short:'A place for every word',icon:'▤',color:'#c3dcf2',trim:'#83add4',star:'file-converter',tools:[
  ['file-converter','File Converter','A fresh format for your files'],
  ['word-counter','Word Counter','Make every word count'],
  ['case-converter','Case Converter','UPPER, lower & everything between'],
  ['url-codec','URL Encoder','Make your links travel safely'],
  ['text-diff','Text Diff','Spot the little differences'],
  ['find-replace','Find & Replace','A little text spring cleaning'],
  ['file-splitter','File Splitter','Split & rejoin files, extension kept last'],
  ['hash-generator','File & Text Hash','Check a digital fingerprint'],
  ['csv-editor','CSV Editor','Put your rows in order'],
  ['notepad','Pocket Notepad','Save a thought for later'],
  ['file-inspector','File Inspector','Get to know your files'],
  ['suggest-a-utility','Suggest A Utility','Ask the kitchen for a tool'],
  ['json-validator','JSON Validator','A tidy home for structured data'],
  ['html-entities','HTML Entities','Encode your angle brackets'],
  ['image-resizer','Image Resizer','Just the right dimensions'],
  ['image-cropper','Image Cropper','Keep the part you love']
]},
{id:'art',name:'Art & Coloring',short:'Make a beautiful little mess',icon:'✿',color:'#f5c7cb',trim:'#d48c94',star:'art-studio',tools:[
  ['art-studio','Art Studio','Layers, 18 brushes & a 4096px canvas'],
  ['color-picker','Color Picker','Find your next favorite hue'],
  ['palette-generator','Palette Generator','Colors that belong together'],
  ['gradient-maker','Gradient Maker','A lovely shade in between'],
  ['pixel-art','Pixel Art','Big ideas, tiny squares'],
  ['image-filters','Image Filters','A new mood for your images'],
  ['svg-editor','SVG Playground','Draw with a little code'],
  ['pattern-maker','Pattern Maker','A little joy, on repeat'],
  ['collage-maker','Collage Maker','Bring your pictures together'],
  ['ascii-art','ASCII Art','Pictures made of characters'],
  ['mandala','Mandala Maker','Find a moment of symmetry'],
  ['crazy-text-filters','Crazy Text Filters','Give your words a wild makeover'],
  ['markdown-preview','Markdown Preview','Watch your words take shape'],
  ['optics','Optics Bench','See things a little differently'],
  ['waves','Wave Lab','Find your frequency']
]},
{id:'science',name:'Science & Physics',short:'Feed your curiosity',icon:'⚛',color:'#c7e3d4',trim:'#7eb699',star:'physics-hub',tools:[
  ['physics-hub','Physics Hub','A playground for the laws of nature'],
  ['motion','Motion Calculator','A little distance, a little time'],
  ['force','Force & Momentum','Put your ideas in motion'],
  ['energy','Energy Calculator','Potential for something great'],
  ['gravity','Gravity Explorer','A universally attractive tool'],
  ['electricity','Circuit Calculator','Let a bright idea flow'],
  ['pressure','Pressure Calculator','Spread the force'],
  ['density','Density Calculator','How much is in a little space?'],
  ['temperature','Temperature Lab','Warm up your conversions'],
  ['ideal-gas','Ideal Gas Law','A little room to expand'],
  ['half-life','Half-Life Calculator','Watch the numbers decay'],
  ['contrast-checker','Contrast Checker','Beautiful and readable'],
  ['color-converter','Color Converter','One color, many languages'],
  ['pronunciation-coach','Pronunciation & IPA','Syllables, stress & phonetic tips'],
  ['eli5-explainer','ELI5 Simplifier','Explain hard ideas simply']
]},
{id:'english',name:'English & Languages',short:'15 language, writing & translation tools',icon:'文',color:'#f8d9a6',trim:'#c78c46',star:'waffle-translate',tools:[
  ['waffle-translate','Waffle Translate','Instant Google Translate across 100+ languages'],
  ['sentence-corrector','Sentence Corrector','Fix grammar, spelling & punctuation'],
  ['tone-rewriter','Tone Rewriter','Switch voice from casual to formal'],
  ['grammar-explainer','Grammar Explainer','Break down clauses, tenses & parts'],
  ['summarizer-pro','AI Summarizer','Distill long notes & .docx files'],
  ['vocab-builder','Vocabulary Builder','Definitions, synonyms & examples'],
  ['essay-outliner','Essay & Doc Outliner','Build outlines & export .docx files'],
  ['idiom-decoder','Idiom & Slang Decoder','Decode sayings across cultures'],
  ['email-polisher','Email & Reply Polisher','Turn rough notes into crisp emails'],
  ['flashcard-maker','Language Flashcards','Interactive flip-card study decks'],
  ['dialogue-practice','Conversation Practice','Live AI roleplay in any language'],
  ['periodic-table','Periodic Table','Meet the building blocks'],
  ['constants','Scientific Constants','The dependable ingredients'],
  ['lyrics-rhymepad','Songwriter Lyric Pad','Syllable counter, bar ruler & rhyme tags'],
  ['chord-chart','Guitar & Uke Chord Chart','Interactive SVG chord shapes with strum']
]},
{id:'music',name:'Music & Composing',short:'Synths, rhythms & Waffle Music Lab',icon:'♪',color:'#f9cfa6',trim:'#c97b49',star:'waffle-music-lab',tools:[
  ['waffle-music-lab','Waffle Music Lab','Song Maker, Kandinsky, Rhythm & Chords'],
  ['beat-sequencer','808 Beat Maker','16-step multi-track drum machine'],
  ['chord-progression','Chord Progression Builder','Generate & audition musical progressions'],
  ['piano-synth','2-Octave Poly Synth','Playable QWERTY & ADSR synthesizer'],
  ['metronome-pro','Tap Tempo & Metronome','Pendulum click, time signatures & tap BPM'],
  ['guitar-tuner','Chromatic Tuner','Mic pitch detector & tuning reference'],
  ['circle-of-fifths','Circle of Fifths','Interactive key signature & chord wheel'],
  ['scale-finder','Scale & Mode Finder','Explore modes on piano & guitar neck'],
  ['bpm-delay-calc','BPM Delay & Reverb Calc','Exact ms & Hz for notes, dotted & triplets'],
  ['poly-rhythm','Polyrhythm Wheel','Spinning geometric polyrhythm chimes'],
  ['ear-trainer','Interval & Pitch Trainer','Quiz intervals, triads & ear accuracy'],
  ['rhyme-poetry','Rhyme & Poetry Lab','Craft haiku, limericks & rhymes'],
  ['story-starter','Story & Dialogue Studio','Co-write cozy scenes by genre'],
  ['audio-loudness-sync','Audio Slate & Sync Tool','SMPTE beep leader, LUFS meter & WAV sync'],
  ['kinetic-titles','Kinetic Title & Lower-Thirds','Animated broadcast titles & PNG/WebM export']
]},
{id:'video',name:'Videography & Editing',short:'Waffle Studio & 14 pro cinema tools',icon:'🎬',color:'#b8d8f8',trim:'#5589c4',star:'waffle-studio',tools:[
  ['waffle-studio','Waffle Studio','Multi-layer Photo & Video NLE + clip timeline'],
  ['teleprompter','Studio Teleprompter','Smooth scroll, WPM speed & mirror mode'],
  ['subtitle-studio','SRT & VTT Subtitle Editor','Live video captions, shift timing & export'],
  ['green-screen-key','Chroma Key Studio','Real-time green/blue screen key & spill control'],
  ['timelapse-builder','Timelapse & Stop-Motion','Turn photo sequences into WebM video'],
  ['gif-video-loop','Boomerang Loop Maker','Reverse-loop clips & export smooth WebM'],
  ['lut-cube-lab','3D LUT & Film Emulation','Film stocks, split wipe & real .cube export'],
  ['frame-extractor','Frame Grabber & Contact Sheet','Step -1/+1 frame, save PNG & 3x3 grids'],
  ['bitrate-calc','Bitrate & Storage Calc','Codec sizes for H.264, ProRes, AV1 & RAW'],
  ['dof-focal-calc','DoF & Focal Length Lab','Sensor bokeh visualizer & hyperfocal math'],
  ['exposure-triangle','Exposure & Shutter Lab','ISO, aperture, 180° shutter & ND stop calc'],
  ['audio-visualizer','Waveform & Spectrum Lab','Real-time audio bars, mirror & radial FX'],
  ['sfx-creator','8-Bit SFX Maker','Design retro game sounds & export WAV'],
  ['kaleidoscope','Kaleidoscope','Four palettes, adjustable mirrors, going round'],
  ['zen-garden','Zen Garden','Rake the sand, then smooth it flat again']
]},
{id:'fidgets',name:'Fidgets & Gimmicks',short:'15 things to do with your hands',icon:'◉',color:'#f2d9c2',trim:'#c98550',star:'pop-it',tools:[
  ['pop-it','Pop-It','Push thirty silicone bubbles through, then flip the side'],
  ['bubble-wrap','Bubble Wrap','A sheet that refills itself once you have finished it'],
  ['fidget-spinner','Fidget Spinner','Drag round the bearing and watch the RPM fall away'],
  ['fidget-cube','Fidget Cube','Click, switch, roller, gears, joystick & breathe'],
  ['infinite-bubble','Infinite Bubble','Hold to inflate it until it decides to burst'],
  ['newtons-cradle','Newton\'s Cradle','Five balls, three of which refuse to move'],
  ['satisfying-clicker','Satisfying Clicker','A number that only ever goes up'],
  ['gear-train','Gear Train','Five meshing gears that turn at each other\'s ratios'],
  ['switch-board','Switch Board','Twenty rocker switches and nothing to switch on'],
  ['spinner-ring','Spinner Ring','An anxiety ring: inner band inside an outer one'],
  ['magnetic-putty','Magnetic Putty','Pull it, poke it, watch it slump back'],
  ['storyboard-board','Storyboard & Shot List','Sketch panels, camera moves & shoot sheet'],
  ['aspect-safe-guide','Social Safe-Zone Guide','TikTok, Reels, YouTube & 2.39:1 frame overlays'],
  ['countdown-timer','Countdown Timer','Minutes, then a pleased noise'],
  ['stopwatch','Stopwatch','Laps & splits, honestly timed']
]},
{id:'everyday',name:'Home & Everyday',short:'15 little life-admin helpers',icon:'⌂',color:'#f2cf9e',trim:'#c98d4b',star:'tip-split',tools:[
  ['tip-split','Tip & Bill Splitter','The tip, the total and each share'],
  ['unit-converter','Unit Converter','Length, weight, volume & temperature'],
  ['password-generator','Password Generator','Strong passwords, made here'],
  ['age-calculator','Age Calculator','Years, days & the next birthday'],
  ['loan-calculator','Loan Calculator','Monthly payment & the true cost'],
  ['paint-calculator','Paint Calculator','Wall area into litres and cans'],
  ['recipe-scaler','Recipe Scaler','Multiply a recipe without the maths'],
  ['timezone-converter','Timezone Converter','One time, read in two places'],
  ['date-calculator','Date Calculator','Days between & days from'],
  ['pomodoro','Pomodoro Timer','Twenty-five on, five off'],
  ['habit-streak','Habit Streak','Small things, marked daily'],
  ['grocery-list','Grocery List','Tick it off as the trolley fills'],
  ['shoe-size','Shoe Size Helper','Feet into (about) sizes'],
  ['sand-timer','Sand Timer','Twenty seconds of falling sand, flip to restart'],
  ['stress-ball','Stress Ball','Squeeze it flat and watch it come back']
]}
];

export const allTools=cupboards.flatMap(c=>c.tools.map(([id,name,description])=>({id,name,description,cupboard:c.id,star:id===c.star,icon:c.icon,color:c.color})));

/**
 * Backup-only utilities.
 *
 * These are NOT part of `cupboards` or `allTools`, so the public kitchen stays
 * exactly what has shipped and every count, icon and dispatch invariant that
 * tests/catalog.test.js pins keeps holding. `resolveTools(true)` splices them
 * into their cupboard, and only `backup.html` (data-backup="1") ever asks for that.
 *
 * Empty from 1.3.5 until 1.4KC1, when the fifteen fidgets that first used this
 * list having graduated into `cupboards` stopped being the only story. Utility
 * Studio was staged here for that one build, spliced in after CodeHub on the
 * assumption that a thing which builds utilities belongs on the shelf where code
 * is written. It does not: it is not a next step up from CodeHub, it is a
 * different kind of thing, and burying it as the sixteenth tool on somebody
 * else's shelf is how it went unfound. It got its own cupboard in
 * `backupCupboards` below, then a button in the header when that shelf came down,
 * and in 1.4.7 it was deleted: an experiment that needs more building than it is
 * worth should not sit in a repository looking maintained. This list is empty
 * again, and nothing is staged anywhere.
 *
 * `resolveTools(true)` answers the same 136 as `resolveTools(false)`, which hands
 * back the `allTools` array itself, by identity — the invariant that matters and
 * the one the test suite pins. Nothing on the public page can change because
 * something is being tried behind the backup door, and at the moment nothing is.
 *
 * Each entry names the shipped tool it sits next to, so the experiment appears
 * right after the thing it is an upgrade of instead of at the end of a shelf.
 */
export const backupToolAdditions=[
];

/**
 * Backup-only cupboards — a whole shelf, not an extra utility on one.
 *
 * `backupToolAdditions` above can only splice a tool into a cupboard that
 * already exists: its `after` field names a shipped tool to sit next to. A new
 * cupboard has nothing to sit next to, so it gets its own list, and it is kept
 * separate from `cupboards` for the same reason — the public kitchen resolves to
 * only what has shipped, with `resolveTools(false)` handing back the identical
 * `allTools` array.
 *
 * The star of one of these cupboards is chosen by hand rather than inherited,
 * because there is no shipped tool to promote and a door with no plinth on it
 * looks unfinished.
 *
 * Empty as of 1.3.5, and left in place rather than removed on purpose: the one
 * cupboard this list ever held, Fidgets & Gimmicks, was promoted into `cupboards`
 * when it shipped. The next snapshot that needs a shelf of its own should not
 * have to reinvent the mechanism, nor rediscover that `backupToolAdditions`
 * cannot express one. Promoting a cupboard out of this list is the whole of the
 * work — the icons, the theme, the mount dispatch and the route are written
 * against the cupboard's id and never cared which list it came from.
 *
 * Empty again as of 1.4, and this time on purpose rather than by promotion.
 *
 * The one cupboard this list held was Utility Workshop, staged in 1.4KC2 with a
 * single tool on it: Utility Studio. A shelf was the wrong shape for it, and the
 * reason is the same one that made a sixteenth tool on Coding & Developing the
 * wrong shape — a cupboard is a classification, and it answers the question "what
 * kind of thing is this?". Utility Studio was not a kind of utility. It was the
 * place you made one, which is a different question, and filing it under an answer
 * to the first one is what kept it unfindable.
 *
 * 1.4 took it off the shelf and made it a button in the kitchen's header, which
 * answered the question it was actually asking. 1.4.7 deleted it — the bench, its
 * twenty elements, its panels, its library of example utilities and the bridge that
 * let a built utility ask the AI — and the header button went with it, so both
 * kitchens resolve the same 151 and the door has no utility the public page lacks.
 *
 * What stayed is `waffle-script.js`, the language those utilities were written in:
 * DOM-free, still under test, imported by nothing, and written down in
 * `docs/WaffleScript.md`. It is kept because a parser is cheap to hold and
 * expensive to reconstruct. It is not a feature, no button reaches it, and no
 * surface in the kitchen should describe it as one.
 *
 * The mechanism stays, for the same reason it stayed last time: the next snapshot
 * that genuinely is a shelf of utilities should not have to reinvent one, nor
 * rediscover that `backupToolAdditions` cannot express a new cupboard.
 */
export const backupCupboards=[
];

/**
 * One catalogue entry as the kitchen consumes it.
 *
 * A backup tool loses its star, because a backup *addition* sits on somebody
 * else's shelf where a shipped tool already has the plinth, and a cupboard with
 * two stars has a shelf the layout was never written for. A backup *cupboard*
 * keeps the star its declaration names: there is no shipped tool there to
 * displace, and a door with no plinth on it is the only one of the nine that
 * would open onto a bare row.
 */
function toolObject(c,id,name,description,backup){
  const ownCupboard=backupCupboards.indexOf(c)>=0;
  return {id,name,description,cupboard:c.id,star:backup&&!ownCupboard?false:id===c.star,icon:c.icon,color:c.color,backup:Boolean(backup)};
}

function additionsFor(cupboardId){
  return backupToolAdditions.filter(b=>b.cupboard===cupboardId);
}

/** How many utilities a cupboard door should advertise, backup extras included. */
export function cupboardToolCount(cupboardId,includeBackup=false){
  // A backup-only cupboard does not exist on the public page, so asking for it
  // without `includeBackup` has to answer 0 rather than counting tools that the
  // public kitchen has never heard of.
  const bc=includeBackup?backupCupboards.find(x=>x.id===cupboardId):null;
  if(bc) return bc.tools.length;
  const c=cupboards.find(x=>x.id===cupboardId);
  if(!c) return 0;
  return c.tools.length+(includeBackup?additionsFor(cupboardId).length:0);
}

/**
 * The cupboards to draw doors for. `includeBackup` false returns the shipped
 * eight untouched (the same array identity as `cupboards`); true appends the
 * backup-only ones, which arrive after the shipped shelves and before the games
 * cabinet the kitchen adds itself.
 */
export function resolveCupboards(includeBackup=false){
  if(!includeBackup) return cupboards;
  return backupCupboards.length?[...cupboards,...backupCupboards]:cupboards;
}

/**
 * The tool list to render. `includeBackup` false returns the shipped 120
 * untouched (the same array identity as `allTools`); true returns a new array
 * with each backup-only tool inserted directly after the tool it upgrades.
 */
export function resolveTools(includeBackup=false){
  if(!includeBackup) return allTools;
  const out=[];
  for(const c of cupboards){
    const adds=additionsFor(c.id);
    for(const [id,name,description] of c.tools){
      out.push(toolObject(c,id,name,description,false));
      for(const b of adds.filter(x=>x.after===id)) out.push(toolObject(c,b.id,b.name,b.description,true));
    }
  }
  // A whole backup cupboard is marked backup too, so the one rule the console log
  // and the telemetry use to tell a snapshot experiment from a shipped utility
  // still covers everything that only exists here.
  for(const c of backupCupboards){
    for(const [id,name,description] of c.tools) out.push(toolObject(c,id,name,description,true));
  }
  return out;
}
