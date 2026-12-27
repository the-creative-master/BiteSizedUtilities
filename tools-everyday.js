/**
 * Home & Everyday — fifteen small tools for the life admin nobody opens a
 * spreadsheet for.
 *
 * The tenth cupboard, added in 1.4.10. The other nine are organised by
 * subject — numbers live with numbers, code with code — and this one is
 * organised by the moment: the bill arriving, the wall needing paint, the
 * password that has to exist by the end of the minute. Nothing here needs
 * a network, a file, or an account; every tool is arithmetic, a clock, or
 * a list kept in the browser, because the junk drawer is for things you
 * open for ten seconds and close again.
 *
 * The pure parts are exported — the tip split, the unit table, the loan
 * formula, the streak counter — because each mount is a thin skin over a
 * calculation, and the calculation is the part worth being wrong about in
 * a test rather than in somebody's electricity bill.
 *
 * Three rules, borrowed from the fidgets because they were right there:
 * every mount tears itself down (the three timers clear their intervals
 * through the returned cleanup), every sound goes through `sfx.js`, and
 * nothing is drawn on a canvas — a timer is a number in a stat box, and a
 * stat box is crisp at every window size.
 */
import { gEl, gameBtn, gameTabs, gameToggle, gameSlider, gameField, statBox, copyToClipboard } from './ui-kit.js';
import { playPop, playSparkle } from './sfx.js';

/* ------------------------------------------------------------------ */
/*  pure helpers                                                       */
/* ------------------------------------------------------------------ */

const round2 = n => Math.round(n * 100) / 100;

/** The tip, the total, and each share — in dollars-and-cents numbers, or null when the inputs are not a bill. */
export function tipSplit(bill, tipPct, people) {
  const b = Number(bill), t = Number(tipPct), p = Math.floor(Number(people));
  if (!Number.isFinite(b) || !Number.isFinite(t) || !Number.isFinite(p) || b < 0 || t < 0 || p < 1) return null;
  const tip = round2(b * (t / 100));
  const total = round2(b + tip);
  return { tip, total, perPerson: round2(total / p) };
}

/** Units and what one of each is worth in the category's base unit. Temperature is handled by formula, not factor. */
export const UNIT_CATEGORIES = {
  length: { label: 'Length', units: { Millimeters: 0.001, Centimeters: 0.01, Meters: 1, Kilometers: 1000, Inches: 0.0254, Feet: 0.3048, Yards: 0.9144, Miles: 1609.344 } },
  weight: { label: 'Weight', units: { Grams: 0.001, Kilograms: 1, Ounces: 0.028349523125, Pounds: 0.45359237 } },
  volume: { label: 'Volume', units: { Milliliters: 0.001, Liters: 1, 'Teaspoons (US)': 0.00492892, 'Tablespoons (US)': 0.0147868, 'Cups (US)': 0.236588, 'Gallons (US)': 3.78541 } },
  temperature: { label: 'Temperature', units: { Celsius: 1, Fahrenheit: 1, Kelvin: 1 } }
};

function fromCelsius(v, unit) {
  if (unit === 'Fahrenheit') return round2(v * 9 / 5 + 32);
  if (unit === 'Kelvin') return round2(v + 273.15);
  return round2(v);
}
function toCelsius(v, unit) {
  if (unit === 'Fahrenheit') return (v - 32) * 5 / 9;
  if (unit === 'Kelvin') return v - 273.15;
  return v;
}

/** One unit in another, or null when the category or either unit is unknown. */
export function convertUnits(value, category, from, to) {
  const v = Number(value);
  const cat = UNIT_CATEGORIES[category];
  if (!Number.isFinite(v) || !cat || !(from in cat.units) || !(to in cat.units)) return null;
  if (category === 'temperature') return fromCelsius(toCelsius(v, from), to);
  return (v * cat.units[from]) / cat.units[to];
}

const PASSWORD_SETS = {
  lower: 'abcdefghjkmnpqrstuvwxyz',
  upper: 'ABCDEFGHJKMNPQRSTUVWXYZ',
  digits: '23456789',
  symbols: '!@#$%^&*()-_=+[]{}'
};

/**
 * A password with at least one character from every enabled set — so
 * "turn symbols off" is honoured exactly, and the result can never be the
 * all-lowercase string a same-length random draw occasionally dealt.
 */
export function generatePassword({ length = 16, upper = true, digits = true, symbols = true } = {}, random = Math.random) {
  const sets = [PASSWORD_SETS.lower];
  if (upper) sets.push(PASSWORD_SETS.upper);
  if (digits) sets.push(PASSWORD_SETS.digits);
  if (symbols) sets.push(PASSWORD_SETS.symbols);
  const pool = sets.join('');
  const len = Math.max(sets.length, Math.floor(Number(length)) || 16);
  const pick = chars => chars[Math.floor(random() * chars.length)];
  const out = sets.map(pick);
  while (out.length < len) out.push(pick(pool));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

/** Milliseconds as `MM:SS.t` — the stopwatch's whole vocabulary. */
export function formatStopwatch(ms) {
  const t = Math.max(0, Number(ms) || 0);
  const mins = Math.floor(t / 60000);
  const secs = Math.floor((t % 60000) / 1000);
  const tenth = Math.floor((t % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenth}`;
}

/** Seconds as `MM:SS`, for the timers that count down. */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.round(Number(totalSeconds) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** A `YYYY-MM-DD` string as a UTC-noon Date, or null. Noon so a daylight-saving edge can never shift the day. */
export function parseDayKey(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text ?? '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d, 12));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date;
}

const DAY_MS = 86400000;

/**
 * A life in numbers: whole years, months and days since a birthday, the
 * total days, and how long until the next one. A February 29th birthday is
 * observed on February 28th in a non-leap year — the alternative, saying
 * the next birthday is four years away, is true in the way that hurts.
 */
export function ageFromDates(birthText, today = new Date()) {
  const birth = parseDayKey(birthText);
  if (!birth) return null;
  const now = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate(), 12));
  if (now < birth) return null;

  let years = now.getUTCFullYear() - birth.getUTCFullYear();
  let months = now.getUTCMonth() - birth.getUTCMonth();
  let days = now.getUTCDate() - birth.getUTCDate();
  if (days < 0) { months -= 1; days += new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).getUTCDate(); }
  if (months < 0) { years -= 1; months += 12; }

  const birthdayIn = year => {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const month = birth.getUTCMonth();
    const day = month === 1 && birth.getUTCDate() === 29 && !leap ? 28 : birth.getUTCDate();
    return new Date(Date.UTC(year, month, day, 12));
  };
  let next = birthdayIn(now.getUTCFullYear());
  if (next < now) next = birthdayIn(now.getUTCFullYear() + 1);

  return { years, months, days, totalDays: Math.round((now - birth) / DAY_MS), nextBirthdayInDays: Math.round((next - now) / DAY_MS) };
}

/** The monthly payment, the interest it carries, and the whole cost — or null when the numbers are not a loan. */
export function loanPayment(principal, annualPct, years) {
  const p = Number(principal), rate = Number(annualPct) / 100 / 12, n = Math.round(Number(years) * 12);
  if (!Number.isFinite(p) || !Number.isFinite(rate) || p <= 0 || rate < 0 || !(n >= 1)) return null;
  const monthly = rate === 0 ? p / n : (p * rate) / (1 - Math.pow(1 + rate, -n));
  return { monthly: round2(monthly), totalInterest: round2(monthly * n - p), totalCost: round2(monthly * n) };
}

/** Wall area, paint needed, and whole 5-litre cans to buy it in. */
export function paintNeeded(widthM, heightM, coats, coveragePerLitre = 10) {
  const w = Number(widthM), h = Number(heightM), c = Math.max(1, Math.floor(Number(coats) || 1)), cov = Number(coveragePerLitre);
  if (!Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(cov) || w <= 0 || h <= 0 || cov <= 0) return null;
  const area = round2(w * h * c);
  const litres = round2(area / cov);
  return { area, litres, cans: Math.ceil(litres / 5) };
}

const formatAmount = n => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/** The leading amount of an ingredient line, scaled: `1/2 tsp salt` at ×3 is `1.5 tsp salt`; a line with no amount is left alone. */
export function scaleRecipeLine(line, factor) {
  const f = Number(factor);
  if (!Number.isFinite(f) || f <= 0) return String(line ?? '');
  const m = /^(\s*)(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)(.*)$/.exec(String(line ?? ''));
  if (!m) return String(line ?? '');
  const [whole, frac] = m[2].split('/').map(Number);
  const amount = frac ? whole / frac : whole;
  return `${m[1]}${formatAmount(amount * f)}${m[3]}`;
}

/** Whole days from one date to another (signed), or null. */
export function daysBetween(fromText, toText) {
  const a = parseDayKey(fromText), b = parseDayKey(toText);
  if (!a || !b) return null;
  return Math.round((b - a) / DAY_MS);
}

/** A date plus-or-minus whole days, back as `YYYY-MM-DD` with its weekday. */
export function addDaysTo(dateText, days) {
  const base = parseDayKey(dateText);
  const n = Math.trunc(Number(days));
  if (!base || !Number.isFinite(n)) return null;
  const out = new Date(base.getTime() + n * DAY_MS);
  const key = `${out.getUTCFullYear()}-${String(out.getUTCMonth() + 1).padStart(2, '0')}-${String(out.getUTCDate()).padStart(2, '0')}`;
  return { key, weekday: out.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) };
}

/** `YYYY-MM-DD` for a local Date — the habit tracker's day key. */
export function habitDayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Consecutive days marked, counting back from today — or from yesterday,
 * because a streak that dies at breakfast before you've had the chance to
 * mark today is a streak the tool talked you out of keeping.
 */
export function computeStreak(dayKeys, todayKey = habitDayKey()) {
  const marked = new Set(Array.isArray(dayKeys) ? dayKeys : []);
  const cursor = parseDayKey(todayKey);
  if (!cursor) return 0;
  if (!marked.has(todayKey)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (marked.has(`${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-${String(cursor.getUTCDate()).padStart(2, '0')}`)) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

const shoeHalf = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * Sizes from a foot length, by the nearest row of the usual chart.
 *
 * Every shoe chart is an approximation wearing a table's confidence —
 * brands disagree by half a size in either direction — so this one says
 * "about" in its heading and rounds to the nearest row rather than
 * pretending a formula knows your feet.
 */
const EU_BY_CM = [[22.4, 35], [23.0, 36], [23.8, 37], [24.4, 38], [25.0, 39], [25.7, 40], [26.0, 41], [26.7, 42], [27.1, 43], [27.9, 44], [28.3, 45], [29.0, 46]];
export function shoeSizeFromCm(cm) {
  const v = Number(cm);
  if (!Number.isFinite(v) || v <= 0) return null;
  let best = EU_BY_CM[0];
  for (const row of EU_BY_CM) if (Math.abs(row[0] - v) < Math.abs(best[0] - v)) best = row;
  return { cm: best[0], eu: best[1], usMen: shoeHalf(best[1] - 33.5), usWomen: shoeHalf(best[1] - 31), uk: shoeHalf(best[1] - 34) };
}
export function shoeSizeFromEu(eu) {
  const v = Number(eu);
  if (!Number.isFinite(v)) return null;
  const row = EU_BY_CM.find(r => r[1] === Math.round(v)) || EU_BY_CM[0];
  return { cm: row[0], eu: row[1], usMen: shoeHalf(row[1] - 33.5), usWomen: shoeHalf(row[1] - 31), uk: shoeHalf(row[1] - 34) };
}

/** The zones the converter offers — the ones a kitchen clock actually argues about. */
export const COMMON_ZONES = ['UTC', 'Europe/London', 'Europe/Berlin', 'Africa/Cairo', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland', 'America/New_York', 'America/Chicago', 'America/Los_Angeles'];

function zoneOffsetMs(dateUtc, zone) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(dateUtc);
  const get = t => Number(parts.find(p => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return asUtc - dateUtc.getTime();
}

/** A wall-clock time typed against one zone, as the instant it names in another. */
export function convertZoneTime(localText, fromZone, toZone) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(localText ?? ''));
  if (!m) return null;
  try {
    let guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
    guess -= zoneOffsetMs(new Date(guess), fromZone);
    guess -= zoneOffsetMs(new Date(guess), fromZone) - zoneOffsetMs(new Date(guess), fromZone);
    const instant = new Date(guess);
    return new Intl.DateTimeFormat('en-GB', { timeZone: toZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(instant);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  shared bits                                                        */
/* ------------------------------------------------------------------ */

function everydayPanel(root, intro) {
  const panel = gEl('section', { class: 'game-panel' });
  panel.append(gEl('p', { class: 'tool-intro' }, intro));
  root.append(panel);
  return panel;
}

function numField(label, value, attrs = {}) {
  const input = gEl('input', { class: 'gfield-input', type: 'number', inputmode: 'decimal', value: String(value), ...attrs });
  return { input, el: gameField(label, input) };
}

function statsRow(...boxes) {
  return gEl('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '8px', marginTop: '10px' } }, boxes.map(b => b.el));
}

const moneyText = n => (n == null || !Number.isFinite(Number(n)) ? '—' : `$${Number(n).toFixed(2)}`);

/** Recompute on every keystroke in any of the given fields. */
function wireInputs(fields, fn) {
  for (const f of fields) f.input.addEventListener('input', fn);
  fn();
}

/* ------------------------------------------------------------------ */
/*  the fifteen                                                        */
/* ------------------------------------------------------------------ */

function mountTipSplit(root) {
  const panel = everydayPanel(root, 'Feed it the bill, the tip and the headcount; it does the awkward division so nobody has to argue over the last penny.');
  const bill = numField('Bill ($)', 56, { min: '0', step: '0.01' });
  const tip = numField('Tip (%)', 15, { min: '0', step: '1' });
  const people = numField('People', 2, { min: '1', step: '1' });
  const tipBox = statBox('Tip', '—'), totalBox = statBox('Total', '—'), eachBox = statBox('Each pays', '—');
  wireInputs([bill, tip, people], () => {
    const r = tipSplit(bill.input.value, tip.input.value, people.input.value);
    tipBox.set(r ? moneyText(r.tip) : '—');
    totalBox.set(r ? moneyText(r.total) : '—');
    eachBox.set(r ? moneyText(r.perPerson) : '—');
  });
  panel.append(bill.el, tip.el, people.el, statsRow(tipBox, totalBox, eachBox));
}

function mountUnitConverter(root) {
  const panel = everydayPanel(root, 'Length, weight, volume and temperature — for the recipe written in cups, the route written in miles, and everything in between.');
  let category = 'length';
  const value = numField('Amount', 1, { step: 'any' });
  // The pickers are rows of cozy tab buttons, not native selects: the house
  // sweep mounts every utility and refuses a bare <select> (or range, colour
  // or checkbox input) anywhere in the kitchen, so a choice is always drawn
  // the house way. The tabs API carries the same .value the selects did.
  const fromSel = gameTabs([], '', () => paint(), 'From');
  const toSel = gameTabs([], '', () => paint(), 'To');
  const result = statBox('Result', '—');
  const fillUnits = () => {
    const names = Object.keys(UNIT_CATEGORIES[category].units);
    const from = names.includes(fromSel.value) ? fromSel.value : names[0];
    const to = names.includes(toSel.value) && toSel.value !== from
      ? toSel.value
      : (names.find(n => n !== from) || names[0]);
    fromSel.setItems(names, from);
    toSel.setItems(names, to);
  };
  const paint = () => {
    const r = convertUnits(value.input.value, category, fromSel.value, toSel.value);
    result.set(r == null ? '—' : `${formatAmount(Math.round(r * 1000000) / 1000000)} ${toSel.value}`);
  };
  const tabs = gameTabs(Object.entries(UNIT_CATEGORIES).map(([id, c]) => [id, c.label]), category, v => { category = v; fillUnits(); paint(); });
  fillUnits();
  if ('Meters' in UNIT_CATEGORIES.length.units) fromSel.value = 'Meters';
  if ('Inches' in UNIT_CATEGORIES.length.units) toSel.value = 'Inches';
  wireInputs([value], paint);
  panel.append(tabs.el, value.el, fromSel.el, toSel.el,
    gameBtn('⇄ Swap', 'chip', () => { [fromSel.value, toSel.value] = [toSel.value, fromSel.value]; paint(); }),
    statsRow(result));
  paint();
}

function mountPasswordGenerator(root) {
  const panel = everydayPanel(root, 'A password you did not have to invent, from a generator that guarantees every set you switch on actually shows up. It never leaves this page — nothing here is sent anywhere.');
  let length = 16;
  const upper = gameToggle('Uppercase letters', true);
  const digits = gameToggle('Numbers', true);
  const symbols = gameToggle('Symbols', true);
  const out = gEl('input', { class: 'gfield-input', type: 'text', readonly: '', 'aria-label': 'Generated password' });
  const make = () => { out.value = generatePassword({ length, upper: upper.checked, digits: digits.checked, symbols: symbols.checked }); };
  const slider = gameSlider({ label: 'Length', min: 8, max: 64, step: 1, value: 16, unit: ' chars', onChange: v => { length = v; make(); } });
  make();
  panel.append(
    slider.el,
    upper.el, digits.el, symbols.el,
    gameField('Password', out),
    gEl('div', { class: 'gtabs' },
      gameBtn('🎲 New one', 'primary', make),
      gameBtn('📋 Copy', 'chip', async () => { if (await copyToClipboard(out.value)) playPop(700); })
    )
  );
}

function mountStopwatch(root) {
  const panel = everydayPanel(root, 'Start it, let it run, slap Lap whenever something happens. Ten seconds of attention, measured properly.');
  const clock = statBox('Time', '00:00.0');
  const lapsEl = gEl('ol', { style: { marginTop: '10px' } });
  let running = false, startedAt = 0, accumulated = 0, timer = null;
  const elapsed = () => accumulated + (running ? Date.now() - startedAt : 0);
  const paint = () => clock.set(formatStopwatch(elapsed()));
  const stopTimer = () => { clearInterval(timer); timer = null; };
  const startBtn = gameBtn('▶ Start', 'primary', () => {
    if (running) { accumulated = elapsed(); running = false; stopTimer(); startBtn.textContent = '▶ Start'; }
    else { running = true; startedAt = Date.now(); timer = setInterval(paint, 31); startBtn.textContent = '⏸ Pause'; }
    paint();
  });
  panel.append(clock.el,
    gEl('div', { class: 'gtabs' },
      startBtn,
      gameBtn('🏁 Lap', 'chip', () => {
        const li = gEl('li', {}, `Lap ${lapsEl.children.length + 1} — ${formatStopwatch(elapsed())}`);
        lapsEl.prepend(li);
        playPop(660);
      }),
      gameBtn('↺ Reset', 'chip', () => { running = false; accumulated = 0; stopTimer(); startBtn.textContent = '▶ Start'; lapsEl.replaceChildren(); paint(); })
    ),
    lapsEl);
  paint();
  return () => stopTimer();
}

function mountCountdown(root) {
  const panel = everydayPanel(root, 'Eggs, laundry, a screen break — set the minutes and it counts down, then makes a small pleased noise.');
  const mins = numField('Minutes', 5, { min: '0', step: '1' });
  const secs = numField('Seconds', 0, { min: '0', max: '59', step: '1' });
  const clock = statBox('Remaining', '05:00');
  let timer = null, endAt = 0, leftWhenPaused = null;
  const stopTimer = () => { clearInterval(timer); timer = null; };
  const paint = () => {
    const left = leftWhenPaused !== null ? leftWhenPaused : Math.max(0, Math.round((endAt - Date.now()) / 1000));
    clock.set(formatClock(left));
    return left;
  };
  const startBtn = gameBtn('▶ Start', 'primary', () => {
    if (timer) { leftWhenPaused = Math.max(0, Math.round((endAt - Date.now()) / 1000)); stopTimer(); startBtn.textContent = '▶ Start'; paint(); return; }
    const total = (Number(mins.input.value) || 0) * 60 + (Number(secs.input.value) || 0);
    const left = leftWhenPaused !== null ? leftWhenPaused : total;
    if (left <= 0) { clock.set('Set a time first'); return; }
    leftWhenPaused = null;
    endAt = Date.now() + left * 1000;
    startBtn.textContent = '⏸ Pause';
    timer = setInterval(() => {
      if (paint() <= 0) { stopTimer(); leftWhenPaused = null; clock.set("⏰ Time's up!"); startBtn.textContent = '▶ Start'; playSparkle(); }
    }, 200);
  });
  wireInputs([mins, secs], () => {
    if (!timer && leftWhenPaused === null) clock.set(formatClock((Number(mins.input.value) || 0) * 60 + (Number(secs.input.value) || 0)));
  });
  panel.append(mins.el, secs.el, clock.el,
    gEl('div', { class: 'gtabs' }, startBtn,
      gameBtn('↺ Reset', 'chip', () => { stopTimer(); leftWhenPaused = null; startBtn.textContent = '▶ Start'; clock.set(formatClock((Number(mins.input.value) || 0) * 60 + (Number(secs.input.value) || 0))); })));
  return () => stopTimer();
}

function mountAgeCalculator(root) {
  const panel = everydayPanel(root, 'How old, in years and in days — and how long until the next birthday earns its cake.');
  const birth = gEl('input', { class: 'gfield-input', type: 'date', 'aria-label': 'Date of birth' });
  const age = statBox('Age'), days = statBox('Days lived'), next = statBox('Next birthday');
  const paint = () => {
    const r = ageFromDates(birth.value);
    age.set(r ? `${r.years}y ${r.months}m ${r.days}d` : '—');
    days.set(r ? r.totalDays.toLocaleString('en-US') : '—');
    next.set(r ? `in ${r.nextBirthdayInDays} day${r.nextBirthdayInDays === 1 ? '' : 's'}` : '—');
  };
  birth.addEventListener('input', paint);
  panel.append(gameField('Date of birth', birth), statsRow(age, days, next));
  paint();
}

function mountLoanCalculator(root) {
  const panel = everydayPanel(root, 'What a loan actually costs, monthly and in total — the interest being the part the advertisement leaves out.');
  const amount = numField('Borrow ($)', 12000, { min: '0', step: '100' });
  const rate = numField('Interest rate (% / year)', 6.5, { min: '0', step: '0.1' });
  const years = numField('Term (years)', 5, { min: '0', step: '1' });
  const monthly = statBox('Monthly'), interest = statBox('Total interest'), total = statBox('Total cost');
  wireInputs([amount, rate, years], () => {
    const r = loanPayment(amount.input.value, rate.input.value, years.input.value);
    monthly.set(r ? moneyText(r.monthly) : '—');
    interest.set(r ? moneyText(r.totalInterest) : '—');
    total.set(r ? moneyText(r.totalCost) : '—');
  });
  panel.append(amount.el, rate.el, years.el, statsRow(monthly, interest, total));
}

function mountPaintCalculator(root) {
  const panel = everydayPanel(root, 'Measure the wall, count the coats, and it turns square metres into litres — and into whole 5-litre cans, because shops refuse fractions.');
  const width = numField('Wall width (m)', 4, { min: '0', step: '0.1' });
  const height = numField('Wall height (m)', 2.5, { min: '0', step: '0.1' });
  const coats = numField('Coats', 2, { min: '1', step: '1' });
  const coverage = numField('Coverage per litre (m²)', 10, { min: '0', step: '1' });
  const area = statBox('Area'), litres = statBox('Paint needed'), cans = statBox('5L cans');
  wireInputs([width, height, coats, coverage], () => {
    const r = paintNeeded(width.input.value, height.input.value, coats.input.value, coverage.input.value);
    area.set(r ? `${r.area} m²` : '—');
    litres.set(r ? `${r.litres} L` : '—');
    cans.set(r ? String(r.cans) : '—');
  });
  panel.append(width.el, height.el, coats.el, coverage.el, statsRow(area, litres, cans));
}

function mountRecipeScaler(root) {
  const panel = everydayPanel(root, 'Paste a recipe, pick a multiplier, and the amounts at the start of each line follow. Lines without an amount are left exactly as written.');
  const factor = numField('Scale ×', 2, { min: '0', step: '0.5' });
  const src = gEl('textarea', { class: 'gfield-input', rows: '7', placeholder: '200 g flour\n1/2 tsp salt\n3 eggs\na pinch of luck' });
  const out = gEl('pre', { class: 'output', style: { whiteSpace: 'pre-wrap' } }, '');
  panel.append(factor.el, gameField('Recipe', src),
    gEl('div', { class: 'gtabs' }, gameBtn('⚖ Scale it', 'primary', () => {
      const f = Number(factor.input.value);
      out.textContent = src.value.split('\n').map(line => scaleRecipeLine(line, f)).join('\n');
      playSparkle();
    })),
    out);
}

function mountTimezoneConverter(root) {
  const panel = everydayPanel(root, 'A time typed against one place, read back in another — for the call that is somehow always at the wrong hour.');
  const when = gEl('input', { class: 'gfield-input', type: 'datetime-local', 'aria-label': 'Time' });
  // Tab rows again rather than native selects (see the unit converter):
  // twelve zones is a tidy row of buttons, and the sweep keeps it bare.
  const zoneItems = COMMON_ZONES.map(z => [z, z.replace(/_/g, ' ')]);
  const local = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })();
  const fromSel = gameTabs(zoneItems, COMMON_ZONES.includes(local) ? local : 'UTC', () => paint(), 'It is now in');
  const toSel = gameTabs(zoneItems, 'Asia/Tokyo', () => paint(), 'Show it in');
  const result = statBox('In the other place');
  const paint = () => {
    const r = convertZoneTime(when.value, fromSel.value, toSel.value);
    result.set(r || '—');
  };
  when.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  when.addEventListener('input', paint);
  panel.append(gameField('Time', when), fromSel.el, toSel.el, statsRow(result));
  paint();
}

function mountDateCalculator(root) {
  const panel = everydayPanel(root, 'How far apart two dates are, and where a date lands when you add or take away whole days — deadlines, anniversaries and "in 90 days" all live here.');
  const from = gEl('input', { class: 'gfield-input', type: 'date', 'aria-label': 'From date' });
  const to = gEl('input', { class: 'gfield-input', type: 'date', 'aria-label': 'To date' });
  const between = statBox('Days between'), weeks = statBox('In weeks');
  const paintBetween = () => {
    const d = daysBetween(from.value, to.value);
    between.set(d === null ? '—' : `${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'}${d < 0 ? ' (backwards)' : ''}`);
    weeks.set(d === null ? '—' : `${(Math.abs(d) / 7).toFixed(1)} weeks`);
  };
  const base = gEl('input', { class: 'gfield-input', type: 'date', 'aria-label': 'Start date' });
  const plus = numField('Days to add or subtract', 90, { step: '1' });
  const shifted = statBox('That lands on');
  const paintShift = () => {
    const r = addDaysTo(base.value, plus.input.value);
    shifted.set(r ? `${r.weekday} ${r.key}` : '—');
  };
  from.addEventListener('input', paintBetween);
  to.addEventListener('input', paintBetween);
  wireInputs([plus], paintShift);
  base.addEventListener('input', paintShift);
  panel.append(gameField('From', from), gameField('To', to), statsRow(between, weeks),
    gEl('p', { class: 'tool-intro' }, 'And from a starting date:'),
    gameField('Start date', base), plus.el, statsRow(shifted));
  paintBetween();
  paintShift();
}

function mountPomodoro(root) {
  const panel = everydayPanel(root, 'Twenty-five minutes of focus, five of anything-but-the-task, repeated. The counter keeps your sessions honest.');
  const phase = statBox('Now', 'Focus'), clock = statBox('Time left', '25:00'), sessions = statBox('Focus sessions done', '0');
  const WORK = 25 * 60, BREAK = 5 * 60;
  let mode = 'work', timer = null, endAt = 0, leftWhenPaused = null, done = 0;
  const stopTimer = () => { clearInterval(timer); timer = null; };
  const paint = () => {
    const left = leftWhenPaused !== null ? leftWhenPaused : Math.max(0, Math.round((endAt - Date.now()) / 1000));
    clock.set(formatClock(left));
    phase.set(mode === 'work' ? 'Focus' : 'Break');
    sessions.set(String(done));
    return left;
  };
  const startBtn = gameBtn('▶ Start', 'primary', () => {
    if (timer) { leftWhenPaused = Math.max(0, Math.round((endAt - Date.now()) / 1000)); stopTimer(); startBtn.textContent = '▶ Start'; paint(); return; }
    const total = leftWhenPaused !== null ? leftWhenPaused : (mode === 'work' ? WORK : BREAK);
    leftWhenPaused = null;
    endAt = Date.now() + total * 1000;
    startBtn.textContent = '⏸ Pause';
    timer = setInterval(() => {
      if (paint() > 0) return;
      stopTimer();
      leftWhenPaused = null;
      if (mode === 'work') { done += 1; mode = 'break'; } else mode = 'work';
      playSparkle();
      startBtn.textContent = '▶ Start';
      paint();
    }, 200);
  });
  panel.append(statsRow(phase, clock, sessions),
    gEl('div', { class: 'gtabs' }, startBtn,
      gameBtn('↺ Reset', 'chip', () => { stopTimer(); leftWhenPaused = null; mode = 'work'; startBtn.textContent = '▶ Start'; paint(); })));
  paint();
  return () => stopTimer();
}

const HABITS_KEY = 'bsu-everyday-habits-v1';

function mountHabitStreak(root) {
  const panel = everydayPanel(root, 'Small things, marked daily. The streak counts back from today — or from yesterday, because a morning not yet marked is not a broken promise.');
  const load = () => { try { return JSON.parse(localStorage.getItem(HABITS_KEY)) || []; } catch { return []; } };
  const save = habits => { try { localStorage.setItem(HABITS_KEY, JSON.stringify(habits)); } catch {} };
  let habits = Array.isArray(load()) ? load() : [];
  const nameIn = gEl('input', { class: 'gfield-input', type: 'text', placeholder: 'e.g. Morning walk', maxlength: '60', 'aria-label': 'Habit name' });
  const list = gEl('div', { style: { display: 'grid', gap: '8px', marginTop: '10px' } });
  const paint = () => {
    list.replaceChildren(...habits.map((h, i) => {
      const today = habitDayKey();
      const doneToday = h.days.includes(today);
      const streak = computeStreak(h.days, today);
      return gEl('div', { class: 'pastel-card cream', style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
        gEl('strong', {}, h.name),
        gEl('span', {}, `🔥 ${streak} day streak`),
        gameBtn(doneToday ? '✓ Done today' : 'Mark today', doneToday ? '' : 'primary', () => {
          const at = h.days.indexOf(today);
          if (at >= 0) h.days.splice(at, 1); else h.days.push(today);
          save(habits); paint(); playPop(doneToday ? 420 : 700);
        }),
        gameBtn('🗑', 'chip', () => { habits.splice(i, 1); save(habits); paint(); })
      );
    }));
    if (!habits.length) list.append(gEl('p', {}, 'No habits yet — name one small thing above and begin today.'));
  };
  panel.append(gameField('New habit', nameIn),
    gEl('div', { class: 'gtabs' }, gameBtn('＋ Add habit', 'primary', () => {
      const name = nameIn.value.trim();
      if (!name) return;
      habits.push({ name, days: [] });
      nameIn.value = '';
      save(habits); paint(); playPop(620);
    })),
    list);
  paint();
}

function mountGroceryList(root) {
  const panel = everydayPanel(root, 'Write it down here or hunt for it in the shop — a list that ticks off as the trolley fills.');
  const itemIn = gEl('input', { class: 'gfield-input', type: 'text', placeholder: 'Add an item…', maxlength: '80', 'aria-label': 'Grocery item' });
  const list = gEl('div', { style: { display: 'grid', gap: '6px', marginTop: '10px' } });
  const items = [];
  const paint = () => {
    list.replaceChildren(...items.map((it, i) => gEl('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
      gameBtn(it.done ? '☑' : '☐', 'chip', () => { it.done = !it.done; paint(); }),
      gEl('span', { style: it.done ? { textDecoration: 'line-through', opacity: '0.6' } : {} }, it.text),
      gameBtn('🗑', 'chip', () => { items.splice(i, 1); paint(); })
    )));
    if (!items.length) list.append(gEl('p', {}, 'Nothing on the list yet.'));
  };
  const add = () => {
    const text = itemIn.value.trim();
    if (!text) return;
    items.push({ text, done: false });
    itemIn.value = '';
    paint(); playPop(620);
  };
  itemIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  panel.append(gameField('Item', itemIn),
    gEl('div', { class: 'gtabs' },
      gameBtn('＋ Add', 'primary', add),
      gameBtn('📋 Copy the list', 'chip', async () => {
        const text = items.filter(i => !i.done).map(i => `- ${i.text}`).join('\n');
        if (text && await copyToClipboard(text)) playPop(700);
      })
    ),
    list);
  paint();
}

function mountShoeSize(root) {
  const panel = everydayPanel(root, 'Feet into sizes, roughly — because every brand chart disagrees with every other, this one says "about" and means it.');
  let mode = 'cm';
  const input = numField('Foot length (cm)', 26, { min: '0', step: '0.1' });
  const eu = statBox('EU'), usMen = statBox('US men'), usWomen = statBox('US women'), uk = statBox('UK');
  const tabs = gameTabs([['cm', 'By foot length (cm)'], ['eu', 'By EU size']], 'cm', v => {
    mode = v;
    input.input.value = mode === 'cm' ? '26' : '42';
    paint();
  });
  const paint = () => {
    const r = mode === 'cm' ? shoeSizeFromCm(input.input.value) : shoeSizeFromEu(input.input.value);
    eu.set(r ? `${r.eu} (about ${r.cm} cm)` : '—');
    usMen.set(r ? r.usMen : '—');
    usWomen.set(r ? r.usWomen : '—');
    uk.set(r ? r.uk : '—');
  };
  wireInputs([input], paint);
  panel.append(tabs.el, input.el, statsRow(eu, usMen, usWomen, uk));
  paint();
}

/* ------------------------------------------------------------------ */
/*  dispatch                                                           */
/* ------------------------------------------------------------------ */

const EVERYDAY_DISPATCH = {
  'tip-split': mountTipSplit,
  'unit-converter': mountUnitConverter,
  'password-generator': mountPasswordGenerator,
  'stopwatch': mountStopwatch,
  'countdown-timer': mountCountdown,
  'age-calculator': mountAgeCalculator,
  'loan-calculator': mountLoanCalculator,
  'paint-calculator': mountPaintCalculator,
  'recipe-scaler': mountRecipeScaler,
  'timezone-converter': mountTimezoneConverter,
  'date-calculator': mountDateCalculator,
  'pomodoro': mountPomodoro,
  'habit-streak': mountHabitStreak,
  'grocery-list': mountGroceryList,
  'shoe-size': mountShoeSize
};

export function mountEveryday(id, root) {
  const fn = EVERYDAY_DISPATCH[id];
  if (!fn) return false;
  return fn(root) || (() => {});
}
