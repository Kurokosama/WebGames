'use strict';

/* Snail Race — pick a lane, then tap or hold to cheer your snail to the flag. */

const BEST_KEY = 'best-snail-race';
const TUNING = {
  base: 1.0,          // player's cruising speed, meters per second
  boostDecay: 1.6,    // boost fades at this rate per second
  maxBoost: 2.2,
  tapCost: 8,         // energy spent by each tap
  tapImpulse: 1.35,   // boost added by each tap
  holdDrain: 18,      // energy spent per second while holding
  holdBoost: 2.0      // boost added per second while holding
};
const DIFFS = {
  easy: { track: 44, aiBase: 1.05, aiSpread: 0.09, refill: 9.0 },
  medium: { track: 52, aiBase: 1.22, aiSpread: 0.08, refill: 7.5 },
  hard: { track: 60, aiBase: 1.35, aiSpread: 0.06, refill: 6.3 }
};
const PROFILE_NAMES = ['Sprinter', 'Steady', 'Closer', 'Wobble'];
const NAMES = ['Pip', 'Dottie', 'Clover', 'Bolt', 'Pearl', 'Sage'];
const HINT_IDLE = 'Tap or hold Cheer — let the energy bar refill between bursts!';

let state = null;   // everything that belongs to one race lives here
let gen = 0;        // bumped whenever timers are cleared; stale callbacks see a mismatch
let rafId = 0;
let timeouts = [];

// ---------- Tracked timers (the only setTimeout / rAF entry points) ----------
function later(fn, ms) {
  const g = gen;
  const id = setTimeout(() => {
    const at = timeouts.indexOf(id);
    if (at >= 0) timeouts.splice(at, 1);
    if (g === gen) fn();
  }, ms);
  timeouts.push(id);
  return id;
}

function requestFrame(fn) {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(fn);
  return setTimeout(() => fn(Date.now()), 16);
}

function clearTimers() {
  gen++;
  for (const id of timeouts) clearTimeout(id);
  timeouts = [];
  if (rafId) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    else clearTimeout(rafId);
    rafId = 0;
  }
}

// ---------- Helpers ----------
function readBest() {
  try {
    const n = parseFloat(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    return null;
  }
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1] || (n + 'th');
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

// Hidden pace profiles: each one keeps an average multiplier near 1.0.
function profileMult(name, p, ph) {
  if (name === 'Sprinter') return 1.13 - 0.26 * p;
  if (name === 'Closer') return 0.87 + 0.26 * p;
  if (name === 'Wobble') return 1 + 0.09 * Math.sin(p * Math.PI * 4 + ph);
  return 1;
}

// ---------- Setup ----------
function buildLanes(cfg) {
  const profiles = shuffle(PROFILE_NAMES.slice());
  const names = shuffle(NAMES.slice());
  const lanes = [];
  for (let i = 0; i < 6; i++) {
    lanes.push({
      lane: i,
      name: names[i],
      isPlayer: false,
      dist: 0,
      boost: 0,
      energy: 100,
      base: cfg.aiBase + (Math.random() * 2 - 1) * cfg.aiSpread,
      profile: profiles[i % profiles.length],
      phase: Math.random() * Math.PI * 2
    });
  }
  return lanes;
}

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  state = {
    diff: key, cfg, phase: 'pick',
    lanes: buildLanes(cfg), laneEls: [], lane: -1, player: null,
    holding: false, time: 0, best: readBest(), place: 0, result: null, lastPuff: -9
  };
  if (typeof hideModal === 'function') hideModal();
  $('#pick-panel').classList.remove('hidden');
  $('#race-card').classList.add('hidden');
  $('#countdown').classList.add('hidden');
  $('#dock').classList.add('hidden');
  $('#track').innerHTML = '';
  $('#energy-num').textContent = '100%';
  $('#energy-fill').style.width = '100%';
  $('#energy-fill').classList.remove('low');
  $('#hint').textContent = 'Pick a lane to start the race.';
  $('#cheer-btn').classList.remove('holding');
  buildPicker();
  render();
}

function buildPicker() {
  const wrap = $('#lane-picker');
  wrap.innerHTML = '';
  state.lanes.forEach((lane, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pick-btn lane-' + i;
    btn.setAttribute('aria-label', 'Pick lane ' + (i + 1));
    const snail = document.createElement('span');
    snail.className = 'pick-snail';
    snail.textContent = '🐌';
    const label = document.createElement('span');
    label.className = 'pick-label';
    label.textContent = 'Lane ' + (i + 1);
    const tip = document.createElement('span');
    tip.className = 'pick-tip';
    tip.textContent = 'Pick me!';
    btn.appendChild(snail);
    btn.appendChild(label);
    btn.appendChild(tip);
    btn.addEventListener('click', () => pickLane(i));
    wrap.appendChild(btn);
  });
}

function buildTrack() {
  const track = $('#track');
  track.innerHTML = '';
  state.laneEls = [];
  state.lanes.forEach((lane, i) => {
    const row = document.createElement('div');
    row.className = 'lane lane-' + i + (lane.isPlayer ? ' mine' : '');
    const name = document.createElement('span');
    name.className = 'lane-name';
    name.textContent = lane.isPlayer ? '⭐ You' : lane.name;
    const rail = document.createElement('div');
    rail.className = 'lane-rail';
    const runner = document.createElement('span');
    runner.className = 'runner';
    runner.textContent = '🐌';
    rail.appendChild(runner);
    row.appendChild(name);
    row.appendChild(rail);
    track.appendChild(row);
    state.laneEls.push({ row, runner });
  });
}

// ---------- Race flow ----------
function pickLane(i) {
  const s = state;
  if (!s || s.phase !== 'pick' || !s.lanes[i]) return;
  s.lane = i;
  const p = s.lanes[i];
  p.isPlayer = true;
  p.name = 'You';
  p.base = TUNING.base;
  p.profile = null;
  p.phase = 0;
  p.dist = 0;
  p.boost = 0;
  p.energy = 100;
  s.player = p;
  s.phase = 'countdown';
  $('#pick-panel').classList.add('hidden');
  $('#race-card').classList.remove('hidden');
  $('#dock').classList.remove('hidden');
  buildTrack();
  $('#hint').textContent = 'Get ready… cheer your snail when the race starts!';
  render();
  countdownStep(3);
}

function countdownStep(n) {
  const s = state;
  if (!s || s.phase !== 'countdown') return;
  const el = $('#countdown');
  el.classList.remove('hidden');
  el.textContent = n > 0 ? String(n) : 'GO!';
  if (n > 0) later(() => countdownStep(n - 1), 700);
  else later(beginRace, 450);
}

function beginRace() {
  const s = state;
  if (!s || s.phase !== 'countdown') return;
  s.phase = 'race';
  s.time = 0;
  s.holding = false;
  $('#countdown').classList.add('hidden');
  $('#hint').textContent = 'GO! Tap or hold Cheer to boost — watch your energy!';
  startLoop();
  render();
}

function startLoop() {
  const g = gen;
  let last = 0;
  const frame = (ts) => {
    if (g !== gen) return;
    const s = state;
    if (!s || s.phase !== 'race') return;
    const now = typeof ts === 'number' ? ts : Date.now();
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;
    step(dt);
    render();
    if (g === gen && state && state.phase === 'race') rafId = requestFrame(frame);
  };
  rafId = requestFrame(frame);
}

function say(text, secs) {
  if (!state) return;
  $('#hint').textContent = text;
  if (secs) {
    later(() => {
      if (state && state.phase === 'race') $('#hint').textContent = HINT_IDLE;
    }, secs * 1000);
  }
}

// ---------- Simulation ----------
function step(dt) {
  const s = state;
  if (!s || s.phase !== 'race' || !(dt > 0)) return;
  s.time += dt;
  const p = s.player;

  if (s.holding && p.energy > 0) {
    p.energy = Math.max(0, p.energy - TUNING.holdDrain * dt);
    p.boost = Math.min(TUNING.maxBoost, p.boost + TUNING.holdBoost * dt);
    if (p.energy <= 0) {
      s.holding = false;
      if (s.time - s.lastPuff > 1.2) {
        s.lastPuff = s.time;
        say('Out of puff! Let the energy bar refill.', 1.4);
      }
    }
  } else {
    p.energy = Math.min(100, p.energy + s.cfg.refill * dt);
  }
  p.boost = Math.max(0, p.boost - TUNING.boostDecay * dt);
  p.dist += (TUNING.base + p.boost) * dt;

  for (const a of s.lanes) {
    if (a === p) continue;
    const prog = Math.min(1, Math.max(0, a.dist / s.cfg.track));
    const wobble = 1 + 0.025 * Math.sin(s.time * 2.1 + a.phase);
    a.dist += a.base * profileMult(a.profile, prog, a.phase) * wobble * dt;
  }

  if (s.lanes.some((l) => l.dist >= s.cfg.track)) finishRace();
}

function cheerDown() {
  const s = state;
  if (!s || s.phase !== 'race') return;
  const p = s.player;
  s.holding = true;
  if (p.energy >= TUNING.tapCost) {
    if (p.boost < TUNING.maxBoost - 0.05) {
      p.energy -= TUNING.tapCost;
      p.boost = Math.min(TUNING.maxBoost, p.boost + TUNING.tapImpulse);
    }
  } else if (s.time - s.lastPuff > 1.2) {
    s.lastPuff = s.time;
    say('Out of puff! Let the energy bar refill.', 1.4);
  }
  render();
}

function cheerUp() {
  if (state) state.holding = false;
}

function finishRace() {
  const s = state;
  if (!s || s.phase !== 'race') return;
  s.phase = 'over';
  s.holding = false;
  const p = s.player;
  let place = 1;
  for (const l of s.lanes) if (l !== p && l.dist > p.dist) place++;
  const time = Math.round(s.time * 10) / 10;   // one shared rounding for best, modal and HUD
  s.place = place;
  s.result = { place, time };
  const secs = time.toFixed(1);
  if (place === 1) {
    const prev = s.best;
    const record = prev === null || time < prev;
    if (record) {
      s.best = time;
      try { localStorage.setItem(BEST_KEY, time.toFixed(1)); } catch (err) { /* storage unavailable */ }
    }
    render();
    if (typeof burstConfetti === 'function') burstConfetti();
    const msg = record
      ? 'New best time! Your snail zipped to the flag first in ' + secs + 's!'
      : 'Your snail zipped to the flag first in ' + secs + 's! Best time: ' + s.best.toFixed(1) + 's.';
    showModal('🏆 You Win!', msg, 'Play Again', () => init(s.diff));
  } else {
    render();
    showModal('🌼 Good race!', 'Your snail finished ' + ordinal(place) + ' of 6. Try tapping and holding Cheer for bursts, then let the energy bar refill. You will catch them next time!', 'Try Again', () => init(s.diff));
  }
}

// ---------- Rendering ----------
function render() {
  const s = state;
  if (!s) return;
  const p = s.player;
  for (let i = 0; i < s.lanes.length; i++) {
    const el = s.laneEls[i];
    if (el) el.runner.style.left = (Math.min(1, s.lanes[i].dist / s.cfg.track) * 100).toFixed(2) + '%';
  }
  setText($('#stat-best'), s.best === null ? '—' : s.best.toFixed(1) + 's');
  if (!p) {
    setText($('#stat-place'), '—');
    setText($('#stat-time'), '0.0s');
    return;
  }
  if (s.phase === 'pick' || s.phase === 'countdown') {
    setText($('#stat-place'), '—');
  } else {
    let place = 1;
    for (const l of s.lanes) if (l !== p && l.dist > p.dist) place++;
    setText($('#stat-place'), ordinal(s.phase === 'over' && s.place ? s.place : place));
  }
  setText($('#stat-time'), (s.result ? s.result.time : s.time).toFixed(1) + 's');
  const energy = Math.max(0, Math.min(100, p.energy));
  setText($('#energy-num'), Math.round(energy) + '%');
  const fill = $('#energy-fill');
  fill.style.width = energy.toFixed(1) + '%';
  fill.classList.toggle('low', energy < TUNING.tapCost);
  const bar = $('#energy-bar');
  if (bar) bar.setAttribute('aria-valuenow', String(Math.round(energy)));
  $('#cheer-btn').classList.toggle('holding', s.holding);
}

// ---------- Events (bound once; all state is read from `state` at call time) ----------
function bindEvents() {
  const cheer = $('#cheer-btn');
  cheer.addEventListener('pointerdown', (e) => { e.preventDefault(); cheerDown(); });
  cheer.addEventListener('pointerup', cheerUp);
  cheer.addEventListener('pointercancel', cheerUp);
  cheer.addEventListener('pointerleave', cheerUp);
  cheer.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    const tag = e.target && e.target.tagName ? String(e.target.tagName) : '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    e.preventDefault();
    if (!e.repeat) cheerDown();
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' || e.key === ' ') cheerUp();
  });
}

// Small bridge for automated play-testing.
window.__snailRace = {
  getState: () => state,
  pick: (lane) => pickLane(lane),
  begin: () => { if (state && state.phase === 'countdown') beginRace(); },
  step: (dt) => step(dt),
  cheerDown, cheerUp, render,
  DIFFS, TUNING, BEST_KEY
};

bindEvents();

initGameFrame({
  title: 'Snail Race',
  emoji: '🐌',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
