/* ============================================================
   Drum Kit — six pads, synthesized drums and a copy-the-beat
   challenge. The laptop plays a growing pattern; repeat it!
   ============================================================ */
'use strict';

const BEST_KEY = 'best-drum-kit';

const PADS = [
  { id: 'kick',  emoji: '🥁', name: 'Kick',  key: 'A' },
  { id: 'snare', emoji: '🥁', name: 'Snare', key: 'S' },
  { id: 'hihat', emoji: '🎩', name: 'Hi-Hat', key: 'D' },
  { id: 'tom',   emoji: '🪘', name: 'Tom',   key: 'F' },
  { id: 'crash', emoji: '💥', name: 'Crash', key: 'G' },
  { id: 'clap',  emoji: '👏', name: 'Clap',  key: 'H' }
];

const DIFFS = {
  easy:   { rounds: 6,  startLen: 3, tempo: 520, turnPad: 2600 },
  medium: { rounds: 8,  startLen: 4, tempo: 430, turnPad: 2300 },
  hard:   { rounds: 10, startLen: 5, tempo: 350, turnPad: 2000 }
};

const state = {
  difficulty: 'easy',
  status: 'idle',        // idle | listening | turn | over
  sequence: [],
  index: 0,
  round: 1,
  lives: 3,
  score: 0,
  best: 0,
  timers: [],
  audio: null,
  noiseCache: null
};

const cfg = () => DIFFS[state.difficulty] || DIFFS.easy;
const padById = (id) => PADS.find((p) => p.id === id);
const padEl = (id) => document.querySelector('.pad[data-pad="' + id + '"]');

function readBest() {
  try {
    const n = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) {
    return 0;
  }
}

function saveBest(value) {
  try {
    localStorage.setItem(BEST_KEY, String(value));
  } catch (e) { /* storage unavailable */ }
}

/* ---------------- Web Audio ---------------- */
function getAudio() {
  if (state.audio) return state.audio;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    state.audio = new Ctx();
  } catch (e) {
    state.audio = null;
  }
  return state.audio;
}

function unlockAudio() {
  const a = getAudio();
  if (a && a.state === 'suspended') a.resume().catch(() => {});
}

function noiseBuffer(a, seconds) {
  if (!state.noiseCache || state.noiseCache.duration < seconds) {
    const len = Math.floor(a.sampleRate * seconds);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    state.noiseCache = { buffer: buf, duration: seconds };
  }
  return state.noiseCache.buffer;
}

function tone(a, type, f0, f1, dur, vol) {
  const t = a.currentTime;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(1, f0), t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
}

function noiseHit(a, dur, filterType, freq, vol) {
  const t = a.currentTime;
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a, dur + 0.05);
  const f = a.createBiquadFilter();
  f.type = filterType;
  f.frequency.setValueAtTime(freq, t);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
  src.stop(t + dur + 0.02);
}

function playSound(id) {
  const a = getAudio();
  if (!a) return;
  if (a.state === 'suspended') a.resume().catch(() => {});
  try {
    if (id === 'kick') tone(a, 'sine', 155, 44, 0.34, 0.9);
    else if (id === 'snare') { noiseHit(a, 0.16, 'highpass', 1100, 0.55); tone(a, 'triangle', 195, 120, 0.1, 0.35); }
    else if (id === 'hihat') noiseHit(a, 0.055, 'highpass', 6500, 0.35);
    else if (id === 'tom') tone(a, 'sine', 235, 108, 0.26, 0.7);
    else if (id === 'crash') noiseHit(a, 0.9, 'highpass', 3200, 0.4);
    else if (id === 'clap') noiseHit(a, 0.13, 'bandpass', 1250, 0.6);
  } catch (e) { /* audio is best-effort only */ }
}

/* ---------------- Timing helpers ---------------- */
function schedule(fn, ms) {
  const id = setTimeout(fn, ms);
  state.timers.push(id);
  return id;
}

function clearTimers() {
  state.timers.forEach((id) => clearTimeout(id));
  state.timers = [];
}

function setHint(text, mode) {
  const el = document.getElementById('mode-status');
  if (!el) return;
  el.textContent = text;
  el.className = 'challenge-status' + (mode ? ' ' + mode : '');
}

function flashPad(id, ms = 190) {
  const el = padEl(id);
  if (!el) return;
  el.classList.add('hit');
  setTimeout(() => el.classList.remove('hit'), ms);
}

/* ---------------- Hud ---------------- */
function updateHud() {
  const scoreEl = document.getElementById('score');
  const roundEl = document.getElementById('round');
  const livesEl = document.getElementById('lives');
  const bestEl = document.getElementById('best');
  if (scoreEl) scoreEl.textContent = String(state.score);
  if (roundEl) roundEl.textContent = Math.min(state.round, cfg().rounds) + '/' + cfg().rounds;
  if (livesEl) livesEl.textContent = '❤️'.repeat(Math.max(0, state.lives)) + '🤍'.repeat(Math.max(0, 3 - state.lives));
  if (bestEl) bestEl.textContent = String(state.best);
}

/* ---------------- Game flow ---------------- */
function genNote() {
  return pick(PADS).id;
}

function genSequence(len) {
  const seq = [];
  for (let i = 0; i < len; i++) seq.push(genNote());
  return seq;
}

function serializeSequence() {
  return state.sequence.join(' ');
}

function buildPads() {
  const grid = document.getElementById('pads');
  if (!grid) return;
  grid.innerHTML = '';
  PADS.forEach((p) => {
    const btn = document.createElement('button');
    btn.className = 'pad';
    btn.type = 'button';
    btn.dataset.pad = p.id;
    btn.innerHTML =
      '<span class="pad-emoji">' + p.emoji + '</span>' +
      '<span class="pad-name">' + p.name + '</span>' +
      '<span class="pad-key">' + p.key + '</span>';
    btn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      tapPad(p.id);
    });
    grid.appendChild(btn);
  });
}

function start() {
  clearTimers();
  unlockAudio();
  state.status = 'listening';
  state.round = 1;
  state.lives = 3;
  state.score = 0;
  state.index = 0;
  state.sequence = genSequence(cfg().startLen);
  setHint('Listen carefully… copy the beat!', 'listen');
  updateHud();
  playSequence();
}

function playSequence() {
  clearTimers();
  state.status = 'listening';
  state.index = 0;
  setHint('Listen carefully… copy the beat!', 'listen');
  const c = cfg();
  const lead = 480;
  state.sequence.forEach((note, i) => {
    schedule(() => {
      flashPad(note, 200);
      playSound(note);
    }, lead + i * c.tempo);
  });
  schedule(() => {
    state.status = 'turn';
    state.index = 0;
    setHint('Your turn! Copy the beat 👆', 'turn');
    state.turnTimer = schedule(() => missTurn(), state.sequence.length * c.tempo + c.turnPad);
  }, lead + state.sequence.length * c.tempo + 380);
}

function beginTurn() {
  state.status = 'turn';
  state.index = 0;
  setHint('Your turn! Copy the beat 👆', 'turn');
  state.turnTimer = schedule(() => missTurn(), state.sequence.length * cfg().tempo + cfg().turnPad);
}

function missTurn() {
  if (state.status !== 'turn') return;
  state.lives -= 1;
  if (state.lives <= 0) { finish(); return; }
  setHint('Time ran out — listen again!', 'listen');
  updateHud();
  playSequence();
}

function tapPad(id) {
  const p = padById(id);
  if (!p) return;
  flashPad(id);
  playSound(id);
  if (state.status === 'turn') judge(id);
}

function judge(id) {
  if (state.status !== 'turn') return;
  const expected = state.sequence[state.index];
  if (id === expected) {
    state.index += 1;
    state.score += 60;
    updateHud();
    if (state.index >= state.sequence.length) {
      clearTimers();
      state.score += 150;
      state.round += 1;
      updateHud();
      if (state.round > cfg().rounds) { finish(); return; }
      state.sequence = state.sequence.concat([genNote()]);
      setHint('Perfect! Get ready for the next round…', 'listen');
      playSequence();
    }
  } else {
    state.lives -= 1;
    reviveShake();
    if (state.lives <= 0) { finish(); return; }
    clearTimers();
    state.status = 'listening';
    setHint('Oops! That was the wrong pad. Watch again…', 'listen');
    updateHud();
    schedule(() => playSequence(), 900);
  }
}

function reviveShake() {
  PADS.forEach((p) => {
    const el = padEl(p.id);
    if (!el) return;
    el.classList.add('shake');
    setTimeout(() => el.classList.remove('shake'), 420);
  });
}

function finish() {
  state.status = 'over';
  clearTimers();
  if (state.score > state.best) {
    state.best = state.score;
    saveBest(state.best);
  }
  updateHud();
  const title = state.score >= 2400 ? '🥁 Rhythm Master!' : state.score >= 900 ? '🎉 Nice Beats!' : '🥁 Good Try!';
  const text = 'You scored ' + state.score + ' points over ' + Math.min(state.round, cfg().rounds) + ' rounds. ' +
    'Best score: ' + state.best + '.';
  showModal(title, text, 'Play Again', () => start());
  if (state.best > 0 && state.score >= state.best) burstConfetti();
}

function init(difficulty) {
  clearTimers();
  state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
  state.status = 'idle';
  state.sequence = [];
  state.index = 0;
  state.round = 1;
  state.lives = 3;
  state.score = 0;
  state.best = readBest();
  hideModal();
  setHint('Tap Start Beat Challenge, then copy the beat!', '');
  updateHud();
}

/* ---------------- Wiring ---------------- */
buildPads();
const startBtn = document.getElementById('start-btn');
if (startBtn) startBtn.addEventListener('click', () => { unlockAudio(); start(); });

const KEY_MAP = { a: 'kick', s: 'snare', d: 'hihat', f: 'tom', g: 'crash', h: 'clap' };
window.addEventListener('keydown', (ev) => {
  const id = KEY_MAP[ev.key ? ev.key.toLowerCase() : ''];
  if (!id) return;
  ev.preventDefault();
  tapPad(id);
});

initGameFrame({
  title: 'Drum Kit',
  emoji: '🥁',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty)
});

init('easy');
