/**
 * Fidgets & Gimmicks — fifteen things to do with your hands.
 *
 * A cupboard of toys that compute nothing. Every other cupboard in the kitchen
 * has a job: a converter converts, a calculator calculates. This one exists
 * because somebody who has been reading numbers for an hour wants to pop
 * something, and because the kitchen is a toy shop that happens to be useful
 * rather than the other way round.
 *
 * Three rules the fifteen follow, which are also the reason they are fifteen
 * separate utilities rather than one toy box with tabs:
 *
 *   - Each one mounts on its own and tears itself down. Nothing here keeps a
 *     timer or an animation frame running after the window closes, because a
 *     fidget that spins forever behind a closed tab is a battery drain with a
 *     cute name. Every mount returns the function that stops it.
 *   - Every sound goes through the kitchen's own sfx module, so the mute button
 *     in the header mutes these too. A toy that ignores the mute switch is a toy
 *     somebody has to close.
 *   - Nothing is drawn on a canvas. A canvas would be the natural choice for a
 *     spinner or a kaleidoscope, but a canvas has no 2d context in a DOM that was
 *     not given one, and every fidget here has to mount and be driven without a
 *     GPU or a compositor. So they are elements with transforms, which is also
 *     why they stay crisp at any window size.
 *
 * Built in the 1.4S2 snapshot kitchen and shipped in 1.3.5, so they are in
 * `cupboards` in catalog.js now and every visitor gets the door. Nothing here
 * needed to change to graduate: the mounts were written against the cupboard's
 * id, not against a flag.
 */
import { gEl, gameBtn, gameTabs, gameSlider, statBox } from './ui-kit.js';
import { playPop, playSquish, playBoing, playSparkle } from './sfx.js';

const INK = '#4f2f23';

/* ------------------------------------------------------------------ *
 * shared bits
 * ------------------------------------------------------------------ */

/**
 * One animation frame loop that cancels itself.
 *
 * Every fidget that moves needs the same three lines — start, stop, and the
 * teardown that stops it when the window closes — and getting the third one
 * wrong is the failure that survives every test which only ever mounts.
 *
 * `dt` is clamped: a tab that was backgrounded comes back with one enormous
 * frame, and a physics step that trusts it throws the toy across the screen.
 */
function frameLoop(fn) {
  let id = null;
  let last = 0;
  const step = ts => {
    const dt = last ? Math.min(0.064, (ts - last) / 1000) : 0.016;
    last = ts;
    fn(dt, ts);
    id = requestAnimationFrame(step);
  };
  return {
    start() { if (id === null) { last = 0; id = requestAnimationFrame(step); } },
    stop() { if (id !== null) { cancelAnimationFrame(id); id = null; last = 0; } },
    running() { return id !== null; }
  };
}

/**
 * A panel with a one-line description and nothing else.
 *
 * The window chrome already prints the cupboard name and the utility's own title
 * above every tool, so a toy that drew its own heading would say its name twice.
 */
function toyPanel(blurb) {
  const panel = gEl('div', { class: 'game-panel' },
    gEl('p', { class: 'tool-note', text: blurb }));
  return { panel };
}

const row = (...kids) => gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '10px' } }, ...kids);
const stats = (...kids) => gEl('div', { class: 'tool-row', style: { flexWrap: 'wrap', gap: '8px', marginTop: '10px' } }, ...kids.map(s => s.el));

/** Pointer coordinates, or null on an event that has none. */
function pointerAt(e) {
  const x = Number(e?.clientX);
  const y = Number(e?.clientY);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Bind down/up/cancel/leave on one element, and hand back the remover. */
function pressable(el, { down, up }) {
  const onDown = e => {
    // Only capture when there is a pointer to capture. A synthetic click from a
    // test has no pointerId, and capturing an undefined one throws in a browser
    // that does implement the method.
    if (el.setPointerCapture && e?.pointerId != null) el.setPointerCapture(e.pointerId);
    down?.(e);
  };
  const onUp = e => up?.(e);
  for (const t of ['pointerdown']) el.addEventListener(t, onDown);
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, onUp);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.removeEventListener(t, onUp);
  };
}

/**
 * Total distance a spinning thing has travelled, in degrees.
 *
 * The displayed angle has to be modulo 360 so it does not grow into a huge
 * number after an hour, but a turn counter derived from that angle can never
 * leave zero — `Math.floor(x % 360 / 360)` is always 0. So the counter gets its
 * own accumulator, fed the same per-frame delta.
 */
function turnCounter(stat, unit = '') {
  let travelled = 0;
  let turns = 0;
  return {
    add(degrees) {
      travelled += Math.abs(degrees);
      const whole = Math.floor(travelled / 360);
      if (whole !== turns) { turns = whole; stat.set(`${turns}${unit}`); }
    },
    turns: () => turns
  };
}

/* ------------------------------------------------------------------ *
 * 1. Pop-It
 * ------------------------------------------------------------------ */

function mountPopIt(root) {
  const { panel } = toyPanel('Push a bubble through. It does not stay through. That is the whole thing.');
  const COLS = 6;
  const ROWS = 5;
  const TOTAL = ROWS * COLS;
  const SIDES = ['#e78167', '#f09a50', '#ffe17d', '#9ee09e', '#82bbb6', '#b89ad9'];
  let side = 0;
  let popped = 0;
  let flips = 0;
  const state = Array.from({ length: ROWS }, () => Array(COLS).fill(false));

  const countStat = statBox('Pushed through', `0 of ${TOTAL}`);
  const sideStat = statBox('Side', SIDES[0]);
  const grid = gEl('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${COLS}, minmax(38px, 1fr))`, gap: '8px', marginTop: '12px' } });
  const cells = [];

  const paint = (r, c) => {
    const b = cells[r][c];
    const on = state[r][c];
    b.style.background = on ? '#fff3dc' : SIDES[side % SIDES.length];
    b.style.boxShadow = on ? 'inset 0 3px 6px rgba(79,47,35,.35)' : `0 3px 0 ${INK}`;
    b.style.transform = on ? 'scale(.9)' : 'scale(1)';
    b.setAttribute('aria-pressed', String(on));
  };

  const count = () => countStat.set(`${popped} of ${TOTAL}`);

  for (let r = 0; r < ROWS; r++) {
    cells[r] = [];
    for (let c = 0; c < COLS; c++) {
      const b = gEl('button', {
        type: 'button', class: 'gbtn', 'aria-pressed': 'false',
        'aria-label': `Bubble row ${r + 1} column ${c + 1}`,
        style: { height: '46px', minHeight: '46px', borderRadius: '50%', border: `3px solid ${INK}`, padding: '0' },
        onClick: () => {
          state[r][c] = !state[r][c];
          // Signed, because the readout is how many are through *now*. A tally of
          // pushes would reach 31 of 30 on a toy with thirty bubbles the moment
          // anybody pushed one back out and pushed it again.
          popped += state[r][c] ? 1 : -1;
          if (state[r][c]) playPop(340 + r * 68 + c * 24);
          paint(r, c);
          count();
          if (popped === TOTAL) playSparkle();
        }
      });
      cells[r][c] = b;
      grid.append(b);
      paint(r, c);
    }
  }

  panel.append(stats(countStat, sideStat), grid,
    row(gameBtn('Flip the side', 'primary', () => {
      // Flipping a real pop-it pushes every bubble back out at once and turns the
      // other colour over. Both halves of that are the point.
      side++;
      flips++;
      popped = 0;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { state[r][c] = false; paint(r, c); }
      count();
      sideStat.set(SIDES[side % SIDES.length]);
      playSquish();
    }), gameBtn('Reset', '', () => { side = 0; flips = 0; popped = 0; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { state[r][c] = false; paint(r, c); } count(); sideStat.set(SIDES[0]); })),
    gEl('p', { class: 'tool-note', style: { marginTop: '8px' }, text: `Flipped ${flips} time${flips === 1 ? '' : 's'} so far.` }));
  root.replaceChildren(panel);
  return () => {};
}

/* ------------------------------------------------------------------ *
 * 2. Bubble Wrap
 * ------------------------------------------------------------------ */

function mountBubbleWrap(root) {
  const { panel } = toyPanel('A sheet that refills itself, because the good part is never being finished.');
  const COLS = 10;
  const ROWS = 6;
  const TOTAL = ROWS * COLS;
  let pops = 0;         // every bubble ever popped, across sheets
  let sheetPops = 0;    // popped on the sheet being worked on
  let sheets = 1;
  let best = 0;         // the largest single sheet
  const state = Array.from({ length: ROWS }, () => Array(COLS).fill(false));

  const popStat = statBox('Popped', '0');
  const sheetStat = statBox('Sheet', '1');
  const bestStat = statBox('Best run', '0');
  const grid = gEl('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${COLS}, minmax(26px, 1fr))`, gap: '5px', marginTop: '12px' } });
  const cells = [];

  const paint = (r, c) => {
    const b = cells[r][c];
    const on = state[r][c];
    b.style.background = on ? '#e8dcc6' : '#cfe6f2';
    b.style.transform = on ? 'scale(.8)' : 'scale(1)';
    b.style.boxShadow = on ? 'none' : 'inset -2px -3px 4px rgba(255,255,255,.9), inset 2px 3px 5px rgba(79,47,35,.2)';
  };

  const freshSheet = () => {
    sheets++;
    // The best is a best *run*, so it is measured per sheet. Measuring it against
    // the lifetime total would make it climb forever and stop meaning anything.
    best = Math.max(best, sheetPops);
    sheetPops = 0;
    bestStat.set(String(best));
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { state[r][c] = false; paint(r, c); }
    sheetStat.set(String(sheets));
    playSparkle();
  };

  for (let r = 0; r < ROWS; r++) {
    cells[r] = [];
    for (let c = 0; c < COLS; c++) {
      const b = gEl('button', {
        type: 'button', class: 'gbtn', 'aria-label': `Bubble row ${r + 1} column ${c + 1}`,
        style: { height: '30px', minHeight: '30px', borderRadius: '50%', border: `2px solid ${INK}`, padding: '0' },
        onClick: () => {
          if (state[r][c]) return;
          state[r][c] = true;
          pops++;
          sheetPops++;
          popStat.set(String(pops));
          playPop(680 + Math.round(Math.random() * 280));
          paint(r, c);
          if (state.every(line => line.every(Boolean))) freshSheet();
        }
      });
      cells[r][c] = b;
      grid.append(b);
      paint(r, c);
    }
  }

  panel.append(stats(popStat, sheetStat, bestStat), grid,
    row(gameBtn('Fresh sheet', 'primary', freshSheet),
      gameBtn('Pop the whole sheet', '', () => { for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { if (!state[r][c]) { state[r][c] = true; pops++; sheetPops++; paint(r, c); } } popStat.set(String(pops)); freshSheet(); }),
      gameBtn('Reset', '', () => {
        pops = 0; sheetPops = 0; sheets = 1; best = 0;
        popStat.set('0'); sheetStat.set('1'); bestStat.set('0');
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { state[r][c] = false; paint(r, c); }
      })));
  root.replaceChildren(panel);
  return () => {};
}

/* ------------------------------------------------------------------ *
 * 3. Fidget Spinner
 * ------------------------------------------------------------------ */

function mountFidgetSpinner(root) {
  const { panel } = toyPanel('Flick it, or drag round the bearing. It only ever slows down.');
  let angle = 0;
  let vel = 0;                 // degrees per second
  let best = 0;

  const rpmStat = statBox('Speed', '0 RPM');
  const bestStat = statBox('Best', '0 RPM');
  const turnStat = statBox('Turns', '0');
  const turns = turnCounter(turnStat);

  const disc = gEl('div', {
    role: 'img', 'aria-label': 'The spinner',
    style: { position: 'relative', width: '170px', height: '170px', margin: '14px auto', touchAction: 'none', cursor: 'grab' }
  });
  for (const [dx, dy] of [[0, -52], [45, 26], [-45, 26]]) {
    disc.append(gEl('div', { style: { position: 'absolute', left: `${85 + dx - 27}px`, top: `${85 + dy - 27}px`, width: '54px', height: '54px', borderRadius: '50%', background: '#82bbb6', border: `4px solid ${INK}` } }));
  }
  disc.append(gEl('div', { style: { position: 'absolute', left: '43px', top: '43px', width: '84px', height: '84px', borderRadius: '50%', background: '#e78167', border: `4px solid ${INK}` } }));
  disc.append(gEl('div', { style: { position: 'absolute', left: '70px', top: '70px', width: '30px', height: '30px', borderRadius: '50%', background: '#fff9ec', border: `3px solid ${INK}` } }));

  const loop = frameLoop(dt => {
    const moved = vel * dt;
    angle = (angle + moved) % 360;
    turns.add(moved);
    // Bearing friction as a fixed proportion per second, so how fast it dies does
    // not depend on how often this frame happens to fire.
    vel *= Math.pow(0.42, dt);
    if (Math.abs(vel) < 4) vel = 0;
    disc.style.transform = `rotate(${angle.toFixed(2)}deg)`;
    const rpm = Math.round(Math.abs(vel) / 6);
    rpmStat.set(`${rpm} RPM`);
    if (rpm > best) { best = rpm; bestStat.set(`${rpm} RPM`); }
  });
  loop.start();

  // A drag adds velocity from how far round the bearing the pointer travelled,
  // which is the only input that feels like flicking a real one.
  let prev = null;
  const unbind = pressable(disc, { down: e => { prev = pointerAt(e); }, up: () => { prev = null; } });
  disc.addEventListener('pointermove', e => {
    if (!prev) return;
    const p = pointerAt(e);
    if (!p) return;
    vel = clamp(vel + (p.x - prev.x) * 24, -5400, 5400);
    prev = p;
  });

  panel.append(stats(rpmStat, bestStat, turnStat), disc,
    row(gameBtn('Flick', 'primary', () => { vel += 2600; playSquish(); }),
      gameBtn('Flick the other way', '', () => { vel -= 2600; playSquish(); }),
      gameBtn('Stop it', '', () => { vel = 0; })));
  root.replaceChildren(panel);
  return () => { loop.stop(); unbind(); };
}

/* ------------------------------------------------------------------ *
 * 4. Fidget Cube
 * ------------------------------------------------------------------ */

function mountFidgetCube(root) {
  const { panel } = toyPanel('Six mechanisms on one block. None of them do anything, which is what they are for.');
  const FACES = ['Click', 'Switch', 'Roller', 'Gears', 'Joystick', 'Breathe'];
  const stage = gEl('div', { style: { minHeight: '180px', marginTop: '12px', padding: '16px', borderRadius: '16px', background: '#fff9ec', border: `3px solid ${INK}`, display: 'grid', placeItems: 'center' } });
  const counted = statBox('This side', '0');
  let stopFace = null;

  const bump = () => counted.set(String(Number(counted.valEl.textContent) + 1));

  const faces = {
    Click() {
      const b = gEl('button', {
        type: 'button', class: 'gbtn gbtn-primary', 'aria-label': 'The clicker',
        style: { width: '96px', height: '96px', borderRadius: '50%', border: `4px solid ${INK}`, fontSize: '15px' }, text: 'CLICK'
      });
      b.addEventListener('click', () => { bump(); playPop(520); });
      return { el: b };
    },
    Switch() {
      let on = false;
      const knob = gEl('div', { style: { width: '46px', height: '46px', borderRadius: '10px', background: '#ffe17d', border: `4px solid ${INK}`, transform: 'translateY(-20px)' } });
      const track = gEl('button', {
        type: 'button', class: 'gbtn', 'aria-pressed': 'false', 'aria-label': 'The rocker switch',
        style: { width: '74px', height: '118px', borderRadius: '18px', border: `4px solid ${INK}`, background: '#e8dcc6', padding: '0' }
      }, knob);
      track.addEventListener('click', () => {
        on = !on;
        knob.style.transform = on ? 'translateY(20px)' : 'translateY(-20px)';
        track.setAttribute('aria-pressed', String(on));
        bump();
        playSquish();
      });
      return { el: track };
    },
    Roller() {
      // A metal ball in a groove: it follows the pointer horizontally and rolls
      // as it goes, and it cannot leave the groove.
      let x = 0;
      let lastX = null;
      const ball = gEl('div', { style: { width: '44px', height: '44px', borderRadius: '50%', background: 'radial-gradient(circle at 34% 30%, #fff9ec, #9aa7b4 72%)', border: `4px solid ${INK}` } });
      const track = gEl('div', {
        'aria-label': 'The roller groove', style: { width: '230px', height: '62px', borderRadius: '18px', background: '#f6ebd5', border: `3px solid ${INK}`, display: 'grid', placeItems: 'center', overflow: 'hidden', touchAction: 'none' }
      }, ball);
      const paint = () => { ball.style.transform = `translateX(${x.toFixed(1)}px) rotate(${(x * 4).toFixed(1)}deg)`; };
      const unbind = pressable(track, { down: e => { lastX = pointerAt(e)?.x ?? null; }, up: () => { lastX = null; } });
      track.addEventListener('pointermove', e => {
        const p = pointerAt(e);
        if (!p) return;
        if (lastX !== null) x = clamp(x + (p.x - lastX) * 0.7, -88, 88);
        lastX = p.x;
        paint();
      });
      track.addEventListener('click', () => { x = x >= 88 ? -88 : x + 22; x = clamp(x, -88, 88); paint(); playPop(300); bump(); });
      return { el: track, stop: unbind };
    },
    Gears() {
      let a = 0;
      const gear = (size, color, dir) => {
        const g = gEl('div', { style: { width: `${size}px`, height: `${size}px`, borderRadius: '50%', background: color, border: `4px solid ${INK}`, position: 'relative' } });
        for (let i = 0; i < 8; i++) {
          g.append(gEl('div', { style: { position: 'absolute', left: '50%', top: '50%', width: '9px', height: `${size / 2 + 8}px`, background: color, border: `2px solid ${INK}`, borderRadius: '3px', transformOrigin: '50% 0', transform: `translate(-50%, 0) rotate(${i * 45}deg)` } }));
        }
        return { el: g, dir };
      };
      const big = gear(88, '#e78167', 1);
      const small = gear(56, '#9ee09e', -88 / 56);
      const wrap = gEl('div', { 'aria-label': 'Two meshing gears', style: { display: 'flex', gap: '2px', alignItems: 'center' } }, big.el, small.el);
      const loop = frameLoop(dt => {
        a += dt * 40;
        big.el.style.transform = `rotate(${a}deg)`;
        small.el.style.transform = `rotate(${a * small.dir}deg)`;
      });
      loop.start();
      wrap.addEventListener('click', () => { a += 45; playSquish(); bump(); });
      return { el: wrap, stop: () => loop.stop() };
    },
    Joystick() {
      let dx = 0;
      let dy = 0;
      const knob = gEl('div', { style: { width: '52px', height: '52px', borderRadius: '50%', background: '#b89ad9', border: `4px solid ${INK}` } });
      const base = gEl('div', {
        'aria-label': 'The joystick', style: { width: '140px', height: '140px', borderRadius: '50%', background: '#f6ebd5', border: `3px solid ${INK}`, display: 'grid', placeItems: 'center', touchAction: 'none' }
      }, knob);
      const loop = frameLoop(() => {
        // Springs home. A joystick that stayed where you left it is a lever.
        dx *= 0.86; dy *= 0.86;
        if (Math.abs(dx) < 0.4) dx = 0;
        if (Math.abs(dy) < 0.4) dy = 0;
        knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      });
      loop.start();
      const centre = () => {
        const r = base.getBoundingClientRect();
        return { x: (r?.left ?? 0) + (r?.width ?? 0) / 2, y: (r?.top ?? 0) + (r?.height ?? 0) / 2 };
      };
      base.addEventListener('pointermove', e => {
        const p = pointerAt(e);
        if (!p) return;
        const c = centre();
        dx = clamp(p.x - c.x, -44, 44);
        dy = clamp(p.y - c.y, -44, 44);
      });
      base.addEventListener('click', () => { dx = 34; dy = -26; playBoing(); bump(); });
      return { el: base, stop: () => loop.stop() };
    },
    Breathe() {
      let t = 0;
      const orb = gEl('div', { style: { width: '100px', height: '100px', borderRadius: '50%', background: 'radial-gradient(circle at 34% 30%, #bfe0dd, #82bbb6 72%)', border: `4px solid ${INK}` } });
      const label = gEl('div', { role: 'status', style: { marginTop: '10px', fontWeight: '700', fontSize: '13px' }, text: 'breathe in' });
      const loop = frameLoop(dt => {
        // Four seconds in, four out — slow enough to actually follow.
        t = (t + dt) % 8;
        const phase = t < 4 ? t / 4 : 1 - (t - 4) / 4;
        orb.style.transform = `scale(${(1 + phase * 0.55).toFixed(3)})`;
        label.textContent = t < 4 ? 'breathe in' : 'breathe out';
      });
      loop.start();
      return { el: gEl('div', { 'aria-label': 'The breathing orb', style: { display: 'grid', placeItems: 'center' } }, orb, label), stop: () => loop.stop() };
    }
  };

  const show = name => {
    stopFace?.();
    stopFace = null;
    const built = faces[name]();
    stopFace = built.stop || null;
    stage.replaceChildren(built.el);
  };

  const tabs = gameTabs(FACES, FACES[0], show, 'Side');
  show(FACES[0]);
  panel.append(tabs.el, counted.el, stage);
  root.replaceChildren(panel);
  // Six mechanisms, up to three of which run their own frame loop; switching
  // sides stops the one being left, and closing the window stops the last one.
  return () => { stopFace?.(); stopFace = null; };
}

/* ------------------------------------------------------------------ *
 * 5. Infinite Bubble
 * ------------------------------------------------------------------ */

function mountInfiniteBubble(root) {
  const { panel } = toyPanel('Hold to blow it up. Let go. It either survives or it does not.');
  const BURST = 2.6;
  const SAFE = 2.1;
  let scale = 1;
  let held = false;
  let pops = 0;
  let biggest = 1;

  const popStat = statBox('Burst', '0');
  const sizeStat = statBox('Size', '100%');
  const bigStat = statBox('Biggest', '100%');
  const bubble = gEl('div', {
    role: 'img', 'aria-label': 'The bubble',
    style: { width: '120px', height: '120px', borderRadius: '50%', margin: '20px auto', background: 'radial-gradient(circle at 34% 30%, #ffffff, #cfe6f2 62%, #9fc9de)', border: `3px solid ${INK}`, touchAction: 'none' }
  });

  const setSize = () => {
    bubble.style.transform = `scale(${scale.toFixed(3)})`;
    sizeStat.set(`${Math.round(scale * 100)}%`);
    if (scale > biggest) { biggest = scale; bigStat.set(`${Math.round(biggest * 100)}%`); }
  };

  const popIt = () => {
    pops++;
    popStat.set(String(pops));
    playPop(220 + Math.round(Math.random() * 200));
    scale = 1;
    setSize();
  };

  const loop = frameLoop(dt => {
    if (held) {
      scale += dt * 0.85;
      setSize();
      // It bursts on its own if you keep going. A bubble that could not burst
      // would just be a circle that gets bigger.
      if (scale > BURST) popIt();
    } else if (scale > 1) {
      scale = Math.max(1, scale - dt * 1.6);
      setSize();
    }
  });
  loop.start();

  const unbind = pressable(bubble, {
    down: () => { held = true; },
    up: () => {
      if (!held) return;
      held = false;
      if (scale > SAFE) popIt();
      else playBoing();
    }
  });

  panel.append(stats(popStat, sizeStat, bigStat), bubble,
    row(gameBtn('Hold to inflate', 'primary', () => {
      held = true;
      setTimeout(() => { held = false; if (scale > SAFE) popIt(); else playBoing(); }, 900);
    }), gameBtn('Pop it now', '', popIt),
      gameBtn('Start over', '', () => { held = false; scale = 1; setSize(); })));
  root.replaceChildren(panel);
  return () => { loop.stop(); unbind(); };
}

/* ------------------------------------------------------------------ *
 * 6. Stress Ball
 * ------------------------------------------------------------------ */

function mountStressBall(root) {
  const { panel } = toyPanel('Squeeze it. It comes back. It always comes back.');
  let squeeze = 0;      // 0..100
  let held = false;
  let squeezes = 0;
  let hardest = 0;

  const squeezeStat = statBox('Squeezes', '0');
  const nowStat = statBox('Right now', '0%');
  const hardStat = statBox('Hardest', '0%');
  const ball = gEl('div', {
    role: 'img', 'aria-label': 'The stress ball',
    style: { width: '150px', height: '150px', margin: '18px auto', borderRadius: '50%', background: 'radial-gradient(circle at 36% 30%, #f7b267, #e78167 70%)', border: `4px solid ${INK}`, touchAction: 'none' }
  });

  const paint = () => {
    const s = squeeze / 100;
    ball.style.transform = `scale(${(1 + s * 0.22).toFixed(3)}, ${(1 - s * 0.3).toFixed(3)})`;
    ball.style.borderRadius = `${50 - s * 12}% / ${50 + s * 8}%`;
    nowStat.set(`${Math.round(squeeze)}%`);
  };

  const release = () => {
    held = false;
    if (squeeze <= 12) return;
    squeezes++;
    hardest = Math.max(hardest, squeeze);
    squeezeStat.set(String(squeezes));
    hardStat.set(`${Math.round(hardest)}%`);
    playSquish();
  };

  const loop = frameLoop(dt => {
    if (held) squeeze = Math.min(100, squeeze + dt * 130);
    else squeeze = Math.max(0, squeeze - dt * 190);
    paint();
  });
  loop.start();

  const unbind = pressable(ball, { down: () => { held = true; }, up: release });

  panel.append(stats(squeezeStat, nowStat, hardStat), ball,
    row(gameBtn('Squeeze', 'primary', () => { held = true; setTimeout(release, 700); }),
      gameBtn('Let go', '', release),
      gameBtn('Reset', '', () => { squeezes = 0; hardest = 0; squeeze = 0; squeezeStat.set('0'); hardStat.set('0%'); paint(); })));
  root.replaceChildren(panel);
  return () => { loop.stop(); unbind(); };
}

/* ------------------------------------------------------------------ *
 * 7. Newton's Cradle
 * ------------------------------------------------------------------ */

function mountNewtonsCradle(root) {
  const { panel } = toyPanel('Lift an end ball. The middle three never move, which is the entire point.');
  const BALLS = 5;
  // The angle is drawn in degrees but the restoring force is a sine of the angle
  // in radians, and the two have to be converted at both ends: once going in, and
  // once coming back out into degrees per second squared. Skipping the second
  // conversion leaves a pendulum whose period is 180/π times too long — an
  // eight-second swing that reads as correct in the source and looks like a
  // cradle moving through syrup.
  const DEG = 180 / Math.PI;
  const OMEGA = 2 * Math.PI; // one swing a second, so the clacks keep a rhythm
  const DECAY = 0.9;         // proportion of speed kept per second
  const LIFT = 34;           // degrees an end ball is held at
  let leftA = 0;
  let leftV = 0;
  let rightA = 0;
  let rightV = 0;
  let clacks = 0;
  let swings = 0;

  const clackStat = statBox('Clacks', '0');
  const swingStat = statBox('Swings', '0');
  const frame = gEl('div', { style: { position: 'relative', height: '210px', marginTop: '12px', background: '#fff9ec', border: `3px solid ${INK}`, borderRadius: '16px', overflow: 'hidden' } });
  frame.append(gEl('div', { style: { position: 'absolute', left: '12px', right: '12px', top: '18px', height: '9px', borderRadius: '5px', background: '#c98550', border: `2.5px solid ${INK}` } }));

  const arms = [];
  for (let i = 0; i < BALLS; i++) {
    const pivot = gEl('div', { style: { position: 'absolute', top: '22px', left: `calc(${((i + 0.5) * (100 / BALLS)).toFixed(2)}% - 17px)`, width: '34px', height: '170px', transformOrigin: '50% 0' } });
    pivot.append(gEl('div', { style: { position: 'absolute', left: '16px', top: '0', width: '2px', height: '126px', background: INK } }));
    const ball = gEl('button', {
      type: 'button', class: 'gbtn', 'aria-label': `Ball ${i + 1}`,
      style: { position: 'absolute', left: '0', top: '120px', width: '34px', height: '34px', borderRadius: '50%', padding: '0', background: 'radial-gradient(circle at 34% 30%, #fff9ec, #9aa7b4 70%)', border: `3px solid ${INK}` }
    });
    ball.addEventListener('click', () => {
      // Only the two end balls can be lifted. That is not a limitation of the
      // code, it is the toy: a middle ball lifted out of the row is a different
      // object with different physics, and pretending otherwise would be worse.
      if (i === 0) { leftA = -LIFT; leftV = 0; }
      else if (i === BALLS - 1) { rightA = LIFT; rightV = 0; }
      else playSquish();
    });
    pivot.append(ball);
    frame.append(pivot);
    arms.push(pivot);
  }

  const pendulum = dt => {
    // Written out twice rather than looped over a pair, because the transfer
    // below reads better against named left and right than against indices.
    leftV += -OMEGA * OMEGA * Math.sin(leftA / DEG) * DEG * dt;
    leftV *= Math.pow(DECAY, dt);
    leftA += leftV * dt;
    rightV += -OMEGA * OMEGA * Math.sin(rightA / DEG) * DEG * dt;
    rightV *= Math.pow(DECAY, dt);
    rightA += rightV * dt;
  };

  const loop = frameLoop(dt => {
    pendulum(dt);
    // The left ball swings toward the row; the moment it arrives it stops dead
    // and hands its speed to the right-hand one. Momentum through the middle
    // three, which is why they never move and why this looks right.
    if (leftA >= 0 && leftV > 0) {
      const handed = leftV;
      leftA = 0; leftV = 0; rightV = handed;
      clacks++; clackStat.set(String(clacks));
      swings++; swingStat.set(String(swings));
      playPop(180);
    } else if (rightA <= 0 && rightV < 0) {
      const handed = rightV;
      rightA = 0; rightV = 0; leftV = handed;
      clacks++; clackStat.set(String(clacks));
      swings++; swingStat.set(String(swings));
      playPop(180);
    }
    arms[0].style.transform = `rotate(${leftA.toFixed(2)}deg)`;
    arms[BALLS - 1].style.transform = `rotate(${rightA.toFixed(2)}deg)`;
  });
  loop.start();

  panel.append(stats(clackStat, swingStat), frame,
    row(gameBtn('Lift the left ball', 'primary', () => { leftA = -LIFT; leftV = 0; }),
      gameBtn('Lift the right ball', '', () => { rightA = LIFT; rightV = 0; }),
      gameBtn('Lift both', '', () => { leftA = -LIFT; rightA = LIFT; leftV = rightV = 0; }),
      gameBtn('Hold still', '', () => { leftA = rightA = leftV = rightV = 0; })));
  root.replaceChildren(panel);
  return () => loop.stop();
}

/* ------------------------------------------------------------------ *
 * 8. Zen Garden
 * ------------------------------------------------------------------ */

function mountZenGarden(root) {
  const { panel } = toyPanel('Drag the rake across the sand. Smooth it flat when you are done, or when you are not.');
  const COLS = 18;
  const ROWS = 10;
  const TOTAL = ROWS * COLS;
  const state = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  let raked = 0;
  let smoothed = 0;
  let raking = false;

  const rakeStat = statBox('Raked', '0%');
  const smoothStat = statBox('Smoothed', '0 times');
  const sand = gEl('div', {
    'aria-label': 'The sand', style: { display: 'grid', gridTemplateColumns: `repeat(${COLS}, minmax(14px, 1fr))`, gap: '2px', marginTop: '12px', padding: '10px', borderRadius: '16px', background: '#f0e2c8', border: `3px solid ${INK}`, touchAction: 'none' }
  });
  const cells = [];

  const paint = (r, c) => {
    const el = cells[r][c];
    const v = state[r][c];
    el.style.background = v ? '#e2cfa9' : '#f6ecd8';
    // Four rake directions, cycling as the rake passes over the same grain twice.
    el.style.transform = v ? `rotate(${(v - 1) * 45}deg) scaleY(.55)` : 'none';
  };

  const rake = (r, c) => {
    if (!state[r][c]) raked++;
    state[r][c] = (state[r][c] % 4) + 1;
    paint(r, c);
    rakeStat.set(`${Math.round(raked / TOTAL * 100)}%`);
  };

  const clearAll = () => {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { state[r][c] = 0; paint(r, c); }
    raked = 0;
    rakeStat.set('0%');
  };

  for (let r = 0; r < ROWS; r++) {
    cells[r] = [];
    for (let c = 0; c < COLS; c++) {
      const el = gEl('div', { 'aria-label': `Sand row ${r + 1} column ${c + 1}`, style: { height: '16px', borderRadius: '3px', background: '#f6ecd8' } });
      el.addEventListener('pointerdown', () => { raking = true; rake(r, c); });
      el.addEventListener('pointerenter', () => { if (raking) rake(r, c); });
      el.addEventListener('click', () => rake(r, c));
      cells[r][c] = el;
      sand.append(el);
    }
  }
  // On the window, not the sand: a drag that ends off the tray should not leave
  // the rake down, and the next pointerenter would draw a line nobody asked for.
  const stopRaking = () => { raking = false; };
  window.addEventListener('pointerup', stopRaking);

  panel.append(stats(rakeStat, smoothStat), sand,
    row(gameBtn('Smooth it flat', 'primary', () => { clearAll(); smoothed++; smoothStat.set(`${smoothed} times`); playSparkle(); }),
      gameBtn('Rake a pattern', '', () => {
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { state[r][c] = ((r + c) % 4) + 1; paint(r, c); }
        raked = TOTAL;
        rakeStat.set('100%');
        playSquish();
      }),
      gameBtn('One clean line', '', () => {
        clearAll();
        for (let c = 0; c < COLS; c++) { state[Math.floor(ROWS / 2)][c] = 1; paint(Math.floor(ROWS / 2), c); }
        raked = COLS;
        rakeStat.set(`${Math.round(COLS / TOTAL * 100)}%`);
        playPop(420);
      })));
  root.replaceChildren(panel);
  return () => window.removeEventListener('pointerup', stopRaking);
}

/* ------------------------------------------------------------------ *
 * 9. Satisfying Clicker
 * ------------------------------------------------------------------ */

function mountClicker(root) {
  const { panel } = toyPanel('It counts. It does not stop. There is nothing at the end.');
  let count = 0;
  let combo = 0;
  let best = 0;
  let lastAt = 0;
  const stamps = [];

  const clickStat = statBox('Clicks', '0');
  const comboStat = statBox('Combo', '×1');
  const rateStat = statBox('Per second', '0.0');
  const big = gEl('button', {
    type: 'button', class: 'gbtn gbtn-primary', 'aria-label': 'The button',
    style: { display: 'block', width: '170px', height: '170px', margin: '16px auto', borderRadius: '50%', border: `5px solid ${INK}`, fontSize: '26px' }, text: 'CLICK'
  });

  const loop = frameLoop(() => {
    const now = Date.now();
    while (stamps.length && now - stamps[0] > 1000) stamps.shift();
    rateStat.set(stamps.length.toFixed(1));
    if (combo && now - lastAt > 900) { combo = 0; comboStat.set('×1'); }
  });
  loop.start();

  big.addEventListener('click', () => {
    const now = Date.now();
    combo = now - lastAt < 900 ? combo + 1 : 1;
    lastAt = now;
    stamps.push(now);
    count++;
    best = Math.max(best, combo);
    clickStat.set(String(count));
    comboStat.set(`×${combo}`);
    // The pitch climbs with the combo and stops climbing, so a long run sounds
    // like a run rather than like a siren.
    playPop(420 + Math.min(24, combo) * 26);
    big.style.transform = 'scale(.93)';
    setTimeout(() => { big.style.transform = 'scale(1)'; }, 70);
  });

  panel.append(stats(clickStat, comboStat, rateStat), big,
    row(gameBtn('Reset', '', () => { count = 0; combo = 0; stamps.length = 0; clickStat.set('0'); comboStat.set('×1'); rateStat.set('0.0'); }),
      gameBtn('Best combo', '', () => comboStat.set(`×${best} best`))));
  root.replaceChildren(panel);
  return () => loop.stop();
}

/* ------------------------------------------------------------------ *
 * 10. Gear Train
 * ------------------------------------------------------------------ */

function mountGearTrain(root) {
  const { panel } = toyPanel('Five gears that turn because the one beside them turns. The speed is yours.');
  const SIZES = [96, 64, 88, 52, 76];
  const COLORS = ['#e78167', '#ffe17d', '#9ee09e', '#82bbb6', '#b89ad9'];
  let speed = 34;
  let angle = 0;
  let reversed = false;

  const turnStat = statBox('Turns', '0');
  const turns = turnCounter(turnStat);
  const train = gEl('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', marginTop: '16px' } });
  const gears = SIZES.map((size, i) => {
    const g = gEl('div', { 'aria-label': `Gear ${i + 1}`, style: { width: `${size}px`, height: `${size}px`, borderRadius: '50%', background: COLORS[i], border: `4px solid ${INK}`, position: 'relative', marginLeft: i ? '-9px' : '0' } });
    const teeth = Math.max(8, Math.round(size / 9));
    for (let t = 0; t < teeth; t++) {
      g.append(gEl('div', { style: { position: 'absolute', left: '50%', top: '50%', width: '10px', height: `${size / 2 + 9}px`, background: COLORS[i], border: `2.5px solid ${INK}`, borderRadius: '3px', transformOrigin: '50% 0', transform: `translate(-50%, 0) rotate(${(t * (360 / teeth)).toFixed(2)}deg)` } }));
    }
    g.append(gEl('div', { style: { position: 'absolute', left: '50%', top: '50%', width: `${(size * 0.26).toFixed(1)}px`, height: `${(size * 0.26).toFixed(1)}px`, marginLeft: `${(-size * 0.13).toFixed(1)}px`, marginTop: `${(-size * 0.13).toFixed(1)}px`, borderRadius: '50%', background: '#fff9ec', border: `3px solid ${INK}` } }));
    train.append(g);
    // A gear beside a bigger one turns the other way, and turns faster in the
    // ratio of their sizes. Getting that backwards is the one way to make a gear
    // train look wrong to somebody who has never thought about gears.
    return { el: g, ratio: SIZES[0] / size, dir: i % 2 ? -1 : 1 };
  });

  const loop = frameLoop(dt => {
    const moved = speed * dt * (reversed ? -1 : 1);
    angle = (angle + moved) % 360;
    turns.add(moved);
    gears.forEach(gr => { gr.el.style.transform = `rotate(${(angle * gr.ratio * gr.dir).toFixed(2)}deg)`; });
  });
  loop.start();

  const slider = gameSlider({ label: 'Speed', min: 0, max: 180, step: 2, value: speed, unit: '°/s', color: '#9ee09e', onChange: v => { speed = v; } });

  panel.append(turnStat.el, train, slider.el,
    row(gameBtn('Reverse', 'primary', () => { reversed = !reversed; playSquish(); }),
      gameBtn('Stop', '', () => { speed = 0; }),
      gameBtn('Spin it up', '', () => { speed = 150; })));
  root.replaceChildren(panel);
  return () => loop.stop();
}

/* ------------------------------------------------------------------ *
 * 11. Switch Board
 * ------------------------------------------------------------------ */

function mountSwitchBoard(root) {
  const { panel } = toyPanel('Twenty switches. There is no reason to turn any of them on.');
  const COLS = 5;
  const ROWS = 4;
  const TOTAL = ROWS * COLS;
  const state = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  let flips = 0;

  const onStat = statBox('On', `0 of ${TOTAL}`);
  const flipStat = statBox('Flips', '0');
  const grid = gEl('div', { style: { display: 'grid', gridTemplateColumns: `repeat(${COLS}, minmax(52px, 1fr))`, gap: '10px', marginTop: '14px' } });
  const cells = [];
  const knobs = [];

  const count = () => onStat.set(`${state.flat().filter(Boolean).length} of ${TOTAL}`);

  const paint = (r, c) => {
    const on = state[r][c];
    cells[r][c].style.background = on ? '#ffe17d' : '#e8dcc6';
    cells[r][c].setAttribute('aria-pressed', String(on));
    knobs[r][c].style.transform = on ? 'translateY(15px)' : 'translateY(-15px)';
  };

  for (let r = 0; r < ROWS; r++) {
    cells[r] = [];
    knobs[r] = [];
    for (let c = 0; c < COLS; c++) {
      const knob = gEl('div', { style: { width: '30px', height: '30px', borderRadius: '8px', background: '#fff9ec', border: `3px solid ${INK}` } });
      const b = gEl('button', {
        type: 'button', class: 'gbtn', 'aria-pressed': 'false', 'aria-label': `Switch ${r + 1}-${c + 1}`,
        style: { height: '68px', minHeight: '68px', borderRadius: '14px', border: `3.5px solid ${INK}`, padding: '0', display: 'grid', placeItems: 'center' }
      }, knob);
      b.addEventListener('click', () => {
        state[r][c] = !state[r][c];
        flips++;
        flipStat.set(String(flips));
        paint(r, c);
        count();
        playSquish();
      });
      cells[r][c] = b;
      knobs[r][c] = knob;
      grid.append(b);
      paint(r, c);
    }
  }

  const setPattern = fn => {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { state[r][c] = fn(r, c); paint(r, c); }
    count();
  };

  panel.append(stats(onStat, flipStat), grid,
    row(gameBtn('All on', 'primary', () => { setPattern(() => true); playPop(620); }),
      gameBtn('All off', '', () => { setPattern(() => false); playPop(300); }),
      gameBtn('Every other one', '', () => { setPattern((r, c) => (r + c) % 2 === 0); playSparkle(); }),
      gameBtn('Reset the flips', '', () => { flips = 0; flipStat.set('0'); })));
  root.replaceChildren(panel);
  return () => {};
}

/* ------------------------------------------------------------------ *
 * 12. Spinner Ring
 * ------------------------------------------------------------------ */

function mountSpinnerRing(root) {
  const { panel } = toyPanel('An inner band that turns inside an outer one. Drag it, or flick it.');
  let angle = 0;
  let vel = 0;

  const turnStat = statBox('Turns', '0');
  const turns = turnCounter(turnStat);
  const rpmStat = statBox('Speed', '0 RPM');
  const outer = gEl('div', { style: { position: 'relative', width: '180px', height: '180px', margin: '18px auto', touchAction: 'none' } });
  outer.append(gEl('div', { style: { position: 'absolute', inset: '0', borderRadius: '50%', background: 'conic-gradient(#c98550 0 12%, #e0a86a 12% 25%, #c98550 25% 37%, #e0a86a 37% 50%, #c98550 50% 62%, #e0a86a 62% 75%, #c98550 75% 87%, #e0a86a 87% 100%)', border: `5px solid ${INK}` } }));
  const inner = gEl('div', { style: { position: 'absolute', inset: '26px', borderRadius: '50%', background: 'conic-gradient(#82bbb6 0 20%, #bfe0dd 20% 40%, #82bbb6 40% 60%, #bfe0dd 60% 80%, #82bbb6 80% 100%)', border: `4px solid ${INK}`, cursor: 'grab' } });
  outer.append(inner);
  outer.append(gEl('div', { style: { position: 'absolute', inset: '66px', borderRadius: '50%', background: '#fff9ec', border: `3px solid ${INK}` } }));

  const loop = frameLoop(dt => {
    const moved = vel * dt;
    angle = (angle + moved) % 360;
    turns.add(moved);
    vel *= Math.pow(0.34, dt);
    if (Math.abs(vel) < 5) vel = 0;
    inner.style.transform = `rotate(${angle.toFixed(2)}deg)`;
    rpmStat.set(`${Math.round(Math.abs(vel) / 6)} RPM`);
  });
  loop.start();

  let prev = null;
  const unbind = pressable(inner, { down: e => { prev = pointerAt(e); }, up: () => { prev = null; } });
  inner.addEventListener('pointermove', e => {
    if (!prev) return;
    const p = pointerAt(e);
    if (!p) return;
    vel = clamp(vel + (p.x - prev.x) * 26, -6000, 6000);
    prev = p;
  });

  panel.append(stats(turnStat, rpmStat), outer,
    row(gameBtn('Flick', 'primary', () => { vel += 3000; playSquish(); }),
      gameBtn('Wind it back', '', () => { vel -= 3000; playSquish(); }),
      gameBtn('Hold it still', '', () => { vel = 0; })));
  root.replaceChildren(panel);
  return () => { loop.stop(); unbind(); };
}

/* ------------------------------------------------------------------ *
 * 13. Sand Timer
 * ------------------------------------------------------------------ */

function mountSandTimer(root) {
  const { panel } = toyPanel('Flip it and watch a fixed amount of nothing take a fixed amount of time.');
  const GRAINS = 60;
  const SECONDS = 20;
  let progress = 0;        // 0 = all in the top half, 1 = all in the bottom
  let running = false;
  let flips = 0;

  const topStat = statBox('Left in the top', `${GRAINS} grains`);
  const clockStat = statBox('Elapsed', '0.0s');
  const flipStat = statBox('Flips', '0');
  const glass = gEl('div', { style: { position: 'relative', width: '130px', height: '220px', margin: '16px auto', touchAction: 'none' } });
  glass.append(gEl('div', { style: { position: 'absolute', inset: '0', background: '#dff0f6', border: `4px solid ${INK}`, borderRadius: '46% 46% 12px 12px / 34% 34% 6px 6px', opacity: '.55' } }));
  const grains = [];
  for (let i = 0; i < GRAINS; i++) {
    const g = gEl('div', { style: { position: 'absolute', width: '6px', height: '6px', borderRadius: '50%', background: '#e0a86a', border: `1.5px solid ${INK}` } });
    glass.append(g);
    grains.push(g);
  }
  glass.append(gEl('div', { style: { position: 'absolute', left: '58px', top: '104px', width: '14px', height: '12px', background: '#fff9ec', border: `2px solid ${INK}`, borderRadius: '3px' } }));

  const paint = () => {
    const fallen = Math.floor(progress * GRAINS);
    grains.forEach((g, i) => {
      // A pile rather than a column: every grain gets a slot in whichever half it
      // is in, so the top empties and the bottom fills instead of both halves
      // looking like the same list of dots.
      const isDown = i < fallen;
      const idx = isDown ? i : i - fallen;
      const per = 10;
      const col = idx % per;
      const r = Math.floor(idx / per);
      g.style.left = `${isDown ? 26 + col * 8 : 30 + col * 7}px`;
      g.style.top = `${isDown ? 192 - r * 8 : 86 - r * 8}px`;
    });
    topStat.set(`${GRAINS - fallen} grains`);
    clockStat.set(`${(progress * SECONDS).toFixed(1)}s`);
  };

  const loop = frameLoop(dt => {
    if (!running) return;
    progress = Math.min(1, progress + dt / SECONDS);
    paint();
    if (progress >= 1) { running = false; playSparkle(); }
  });
  loop.start();
  paint();

  const flip = () => {
    // Whatever has fallen is now at the top, so the complement is exactly the
    // amount about to fall again. Writing this as `progress > .5 ? 0 : 1` and
    // then inverting it looked like a choice and was not one.
    progress = 1 - progress;
    running = true;
    flips++;
    flipStat.set(String(flips));
    playSquish();
    paint();
  };

  panel.append(stats(topStat, clockStat, flipStat), glass,
    row(gameBtn('Flip it', 'primary', flip),
      gameBtn('Pause', '', () => { running = false; }),
      gameBtn('Empty the top', '', () => { progress = 1; running = false; paint(); })));
  root.replaceChildren(panel);
  return () => loop.stop();
}

/* ------------------------------------------------------------------ *
 * 14. Magnetic Putty
 * ------------------------------------------------------------------ */

function mountPutty(root) {
  const { panel } = toyPanel('Pull it. It disagrees, slowly, and comes back.');
  let dx = 0;
  let dy = 0;
  let stretch = 0;
  let held = false;
  let lastX = null;
  let lastY = null;
  let pulls = 0;

  const pullStat = statBox('Pulls', '0');
  const stretchStat = statBox('Stretched', '0%');
  const blob = gEl('div', {
    role: 'img', 'aria-label': 'The putty',
    style: { width: '150px', height: '130px', margin: '22px auto', borderRadius: '48% 52% 45% 55% / 55% 45% 52% 48%', background: 'radial-gradient(circle at 38% 32%, #b89ad9, #7d5fa8 72%)', border: `4px solid ${INK}`, touchAction: 'none' }
  });

  const paint = () => {
    blob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(1 + stretch * 0.28).toFixed(3)}, ${(1 - stretch * 0.2).toFixed(3)})`;
    blob.style.borderRadius = `${(48 - stretch * 14).toFixed(1)}% ${(52 + stretch * 16).toFixed(1)}% ${(45 - stretch * 10).toFixed(1)}% ${(55 + stretch * 12).toFixed(1)}% / ${(55 + stretch * 10).toFixed(1)}% ${(45 - stretch * 12).toFixed(1)}% ${(52 + stretch * 14).toFixed(1)}% ${(48 - stretch * 10).toFixed(1)}%`;
    stretchStat.set(`${Math.round(stretch * 100)}%`);
  };

  const release = () => {
    held = false;
    lastX = lastY = null;
    if (stretch > 0.12) { pulls++; pullStat.set(String(pulls)); playBoing(); }
  };

  const loop = frameLoop(dt => {
    if (held) return;
    // Putty rather than rubber: it comes back, but it takes its time about it.
    const k = Math.pow(0.16, dt);
    dx *= k; dy *= k; stretch *= k;
    if (Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4 && stretch < 0.01) { dx = 0; dy = 0; stretch = 0; }
    paint();
  });
  loop.start();

  const unbind = pressable(blob, {
    down: e => { held = true; const p = pointerAt(e); lastX = p?.x ?? null; lastY = p?.y ?? null; },
    up: release
  });
  blob.addEventListener('pointermove', e => {
    if (!held) return;
    const p = pointerAt(e);
    if (!p) return;
    if (lastX !== null) dx = clamp(dx + (p.x - lastX) * 0.8, -70, 70);
    if (lastY !== null) dy = clamp(dy + (p.y - lastY) * 0.8, -50, 50);
    lastX = p.x; lastY = p.y;
    stretch = Math.min(1, stretch + 0.06);
    paint();
  });

  panel.append(stats(pullStat, stretchStat), blob,
    row(gameBtn('Pull it', 'primary', () => { held = true; stretch = 1; dx = 46; dy = -22; paint(); setTimeout(release, 500); }),
      gameBtn('Poke it', '', () => { stretch = 0.4; dx = -14; dy = 8; playSquish(); paint(); }),
      gameBtn('Leave it alone', '', () => { held = false; dx = 0; dy = 0; stretch = 0; paint(); }),
      gameBtn('Reset the pulls', '', () => { pulls = 0; pullStat.set('0'); })));
  root.replaceChildren(panel);
  return () => { loop.stop(); unbind(); };
}

/* ------------------------------------------------------------------ *
 * 15. Kaleidoscope
 * ------------------------------------------------------------------ */

function mountKaleidoscope(root) {
  const { panel } = toyPanel('One disc, four palettes and a mirror count. It goes round.');
  const PALETTES = {
    Waffle: ['#e78167', '#ffe17d', '#c98550', '#fff9ec'],
    Sea: ['#82bbb6', '#bfe0dd', '#4b78b3', '#dff0f6'],
    Orchard: ['#9ee09e', '#f09a50', '#8fb977', '#fff1c9'],
    Dusk: ['#b89ad9', '#e895bf', '#4f2f23', '#f3be72']
  };
  let palette = 'Waffle';
  let segments = 12;
  let speed = 26;
  let angle = 0;

  const turnStat = statBox('Turns', '0');
  const turns = turnCounter(turnStat);
  const mirrorStat = statBox('Mirrors', `${segments}`);
  const disc = gEl('div', { role: 'img', 'aria-label': 'The kaleidoscope', style: { width: '210px', height: '210px', margin: '16px auto', borderRadius: '50%', border: `5px solid ${INK}` } });

  const paintDisc = () => {
    const colors = PALETTES[palette];
    const stops = [];
    for (let i = 0; i < segments; i++) {
      const from = (i / segments) * 100;
      const to = ((i + 1) / segments) * 100;
      stops.push(`${colors[i % colors.length]} ${from.toFixed(2)}% ${to.toFixed(2)}%`);
    }
    disc.style.background = `conic-gradient(${stops.join(', ')})`;
  };

  const loop = frameLoop(dt => {
    const moved = speed * dt;
    angle = (angle + moved) % 360;
    turns.add(moved);
    disc.style.transform = `rotate(${angle.toFixed(2)}deg)`;
  });
  loop.start();
  paintDisc();

  const paletteTabs = gameTabs(Object.keys(PALETTES), palette, v => { palette = v; paintDisc(); playSparkle(); }, 'Palette');
  const segSlider = gameSlider({ label: 'Mirrors', min: 4, max: 32, step: 2, value: segments, unit: ' segments', color: '#b89ad9', onChange: v => { segments = v; mirrorStat.set(String(v)); paintDisc(); } });
  const speedSlider = gameSlider({ label: 'Speed', min: 0, max: 160, step: 4, value: speed, unit: '°/s', onChange: v => { speed = v; } });

  panel.append(stats(turnStat, mirrorStat), disc, paletteTabs.el, segSlider.el, speedSlider.el,
    row(gameBtn('Reverse', 'primary', () => { speed = -speed; playSquish(); }),
      gameBtn('Stop', '', () => { speed = 0; }),
      gameBtn('Spin it up', '', () => { speed = 120; })));
  root.replaceChildren(panel);
  return () => loop.stop();
}

/* ------------------------------------------------------------------ *
 * the cupboard's own registry
 * ------------------------------------------------------------------ */

const FIDGET_DISPATCH = {
  'pop-it': mountPopIt,
  'bubble-wrap': mountBubbleWrap,
  'fidget-spinner': mountFidgetSpinner,
  'fidget-cube': mountFidgetCube,
  'infinite-bubble': mountInfiniteBubble,
  'stress-ball': mountStressBall,
  'newtons-cradle': mountNewtonsCradle,
  'zen-garden': mountZenGarden,
  'satisfying-clicker': mountClicker,
  'gear-train': mountGearTrain,
  'switch-board': mountSwitchBoard,
  'spinner-ring': mountSpinnerRing,
  'sand-timer': mountSandTimer,
  'magnetic-putty': mountPutty,
  kaleidoscope: mountKaleidoscope
};

/** Every fidget in the cupboard, in the order the shelf shows them. */
export const FIDGET_IDS = Object.keys(FIDGET_DISPATCH);

export function mountFidgets(id, root) {
  const fn = FIDGET_DISPATCH[id];
  if (!fn) return false;
  return fn(root) || (() => {});
}
