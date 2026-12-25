'use strict';

let state = null;

/* Five pitched xylophone keys: red C, orange D, yellow E, green G, blue A. */
const KEYS = [
  { name: 'C', emoji: '🔴', color: '#ff5a5f', freq: 523.25 },
  { name: 'D', emoji: '🟠', color: '#ff9f43', freq: 587.33 },
  { name: 'E', emoji: '🟡', color: '#f2c14e', freq: 659.25 },
  { name: 'G', emoji: '🟢', color: '#2ec4a6', freq: 783.99 },
  { name: 'A', emoji: '🔵', color: '#4a90e2', freq: 880.0 }
];

/* A melody grows by one note per round up to the cap; after that, fresh melodies keep coming. */
const DIFFS = {
  easy: { start: 3, cap: 5, gap: 700, lit: 420 },
  medium: { start: 4, cap: 6, gap: 560, lit: 340 },
  hard: { start: 5, cap: 7, gap: 440, lit: 280 }
};

const MAX_LIVES = 2;
const BEST_KEY = 'best-melody-echo';

let best = null;
let audioCtx = null;
let audioTried = false;
let timers = [];
let runId = 0;

function clearTimers() {
  timers.forEach((t) => clearTimeout(t.id));
  timers = [];
}

/* The single tracked timer helper. Every callback is generation-guarded. */
function later(fn, ms) {
  const gen = state ? state.gen : 0;
  const entry = { id: 0, gen };
  entry.id = setTimeout(() => {
    timers = timers.filter((t) => t !== entry);
    if (!state || state.gen !== gen) return;
    fn();
  }, ms);
  timers.push(entry);
  return entry.id;
}

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) { return null; }
}

function saveBest() {
  try { localStorage.setItem(BEST_KEY, String(best)); } catch (err) { /* storage may be unavailable */ }
}

function audioSupported() {
  try {
    return typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
  } catch (err) { return false; }
}

/* WebAudio is created lazily on the first Play tap, inside try/catch. */
function getAudio() {
  if (audioTried) return audioCtx;
  audioTried = true;
  try {
    const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (AC) audioCtx = new AC();
  } catch (err) { audioCtx = null; }
  return audioCtx;
}

/* Resolves true only when sound can really play; false switches the game to colored-dot mode. */
function unlockAudio() {
  const ctx = getAudio();
  if (!ctx) return Promise.resolve(false);
  try {
    if (ctx.state === 'closed') return Promise.resolve(false);
    if (ctx.state === 'running') return Promise.resolve(true);
    if (typeof ctx.resume !== 'function') return Promise.resolve(false);
    const p = ctx.resume();
    if (p && typeof p.then === 'function') {
      return p.then(() => ctx.state === 'running', () => false);
    }
    return Promise.resolve(ctx.state === 'running');
  } catch (err) { return Promise.resolve(false); }
}

/* A short xylophone-like pluck: triangle wave with a fast attack and a quick decay. */
function tone(freq, dur) {
  const ctx = audioCtx;
  if (!ctx || !state || state.silent) return;
  try {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  } catch (err) { /* stay silent */ }
}

function randomNote(prev) {
  let n = randInt(0, KEYS.length - 1);
  if (n === prev) n = (n + randInt(1, KEYS.length - 1)) % KEYS.length;
  return n;
}

function buildKeys() {
  const wrap = $('#keys');
  wrap.innerHTML = '';
  state.keyEls = [];
  KEYS.forEach((k, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'xylo-key key-' + i;
    if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-label', k.emoji + ' ' + k.name + ' key');
    const dot = document.createElement('span');
    dot.className = 'key-dot';
    dot.textContent = k.emoji;
    const letter = document.createElement('span');
    letter.className = 'key-letter';
    letter.textContent = k.name;
    btn.appendChild(dot);
    btn.appendChild(letter);
    btn.addEventListener('click', () => pressKey(i));
    wrap.appendChild(btn);
    state.keyEls.push(btn);
  });
}

function renderDots() {
  const strip = $('#melody-display');
  strip.innerHTML = '';
  strip.classList.remove('cheer');
  state.dotEls = [];
  state.melody.forEach(() => {
    const dot = document.createElement('span');
    dot.className = 'echo-dot';
    strip.appendChild(dot);
    state.dotEls.push(dot);
  });
}

function setFeedback(text) {
  const el = $('#feedback');
  if (el) el.textContent = text;
}

function updateHearts() {
  const el = $('#lives');
  if (!el) return;
  const left = Math.max(0, state.lives);
  el.textContent = '❤️'.repeat(left) + '🤍'.repeat(MAX_LIVES - left);
  if (typeof el.setAttribute === 'function') {
    el.setAttribute('aria-label', left + ' of ' + MAX_LIVES + ' hearts left');
  }
}

function updateStats() {
  const round = $('#round');
  if (round) round.textContent = String(state.round);
  const b = $('#best');
  if (b) b.textContent = best === null ? '—' : String(best);
}

function updateMode() {
  const el = $('#mode');
  if (el) el.textContent = state.silent ? '👀 Dots' : '🎵 Sound';
  updatePlayButton();
}

function updatePlayButton() {
  const btn = $('#play-btn');
  if (!btn || !state) return;
  const canPlay = state.phase === 'ready' || state.phase === 'echo';
  btn.disabled = !canPlay || state.starting;
  if (state.starting) btn.textContent = '⏳ Getting ready…';
  else if (state.phase === 'echo') btn.textContent = state.silent ? '🔁 Show the dots again' : '🔁 Hear it again';
  else btn.textContent = state.silent ? '👀 Show the melody' : '▶️ Play melody';
}

function init(diff) {
  clearTimers();
  runId++;
  hideModal();
  const key = DIFFS[diff] ? diff : 'easy';
  const d = DIFFS[key];
  best = readBest();
  state = {
    gen: runId, diff: key, phase: 'ready', starting: false,
    silent: !audioSupported(),
    melody: [], dotEls: [], keyEls: [],
    playerIdx: 0, completed: 0, round: 1, lives: MAX_LIVES, newRecord: false
  };
  let prev = -1;
  for (let i = 0; i < d.start; i++) {
    prev = randomNote(prev);
    state.melody.push(prev);
  }
  buildKeys();
  renderDots();
  updateHearts();
  updateStats();
  updateMode();
  setFeedback('🎵 Tap the Play button, listen, then echo the melody!');
  $('#play-btn').onclick = requestPlay;
}

function requestPlay() {
  if (!state || state.starting) return;
  if (state.phase !== 'ready' && state.phase !== 'echo') return;
  if (state.silent) {
    state.playerIdx = 0;
    beginPlayback();
    return;
  }
  state.starting = true;
  updatePlayButton();
  const gen = state.gen;
  unlockAudio().then((ok) => {
    if (!state || state.gen !== gen) return;
    state.starting = false;
    if (!ok) {
      state.silent = true;
      updateMode();
    }
    if (state.phase !== 'ready' && state.phase !== 'echo') { updatePlayButton(); return; }
    state.playerIdx = 0;
    beginPlayback();
  });
}

function beginPlayback() {
  const d = DIFFS[state.diff];
  const n = state.melody.length;
  state.phase = 'playing';
  state.playerIdx = 0;
  state.dotEls.forEach((dot) => { dot.style.background = ''; dot.classList.remove('lit'); });
  setFeedback(state.silent ? '👀 Watch the dots light up…' : '👂 Listen carefully to the melody…');
  updatePlayButton();
  for (let i = 0; i < n; i++) later(() => showNote(i), 140 + i * d.gap);
  later(finishPlayback, 140 + n * d.gap + 40);
}

function showNote(i) {
  if (!state || !state.dotEls[i]) return;
  const d = DIFFS[state.diff];
  const idx = state.melody[i];
  const k = KEYS[idx];
  const dot = state.dotEls[i];
  dot.style.background = k.color;
  dot.classList.add('lit');
  flashKey(idx, 'ring');
  tone(k.freq, 0.34);
  if (!state.silent) {
    later(() => { dot.classList.remove('lit'); dot.style.background = ''; }, d.lit);
  }
}

function finishPlayback() {
  if (!state) return;
  state.phase = 'echo';
  state.playerIdx = 0;
  setFeedback(state.silent ? 'Your turn! Tap the same colored keys in order.' : 'Your turn! Echo the melody on the keys.');
  updatePlayButton();
}

function flashKey(idx, cls, ms) {
  const el = state && state.keyEls[idx];
  if (!el) return;
  el.classList.add(cls);
  later(() => el.classList.remove(cls), ms || DIFFS[state.diff].lit);
}

function ensureAudio() {
  if (!state || state.silent || audioCtx) return;
  const gen = state.gen;
  unlockAudio().then((ok) => {
    if (!state || state.gen !== gen || ok) return;
    state.silent = true;
    updateMode();
  });
}

function pressKey(i) {
  if (!state || state.starting || state.phase === 'over') return;
  const k = KEYS[i];
  if (!k) return;
  ensureAudio();
  if (!state.silent) tone(k.freq, 0.42);
  flashKey(i, 'hit', 240);
  if (state.phase !== 'echo') return; // free xylophone play while waiting or listening
  if (i === state.melody[state.playerIdx]) {
    state.playerIdx++;
    if (state.playerIdx >= state.melody.length) roundComplete();
  } else {
    wrongKey(i);
  }
}

function wrongKey(i) {
  const el = state.keyEls[i];
  if (el) {
    el.classList.add('bad');
    later(() => el.classList.remove('bad'), 340);
  }
  state.lives--;
  state.phase = 'hit';
  updateHearts();
  updatePlayButton();
  if (state.lives <= 0) { gameOver(); return; }
  setFeedback('💛 Almost! Listen once more — you can do it!');
  later(beginPlayback, 1000);
}

function roundComplete() {
  state.phase = 'between';
  state.completed++;
  state.playerIdx = 0;
  state.round = state.completed + 1;
  setFeedback('🌟 Perfect echo! That melody is yours!');
  const strip = $('#melody-display');
  strip.classList.add('cheer');
  later(() => strip.classList.remove('cheer'), 650);
  updatePlayButton();
  if (best === null || state.completed > best) {
    best = state.completed;
    state.newRecord = true;
    saveBest();
  }
  updateStats();
  if (typeof burstConfetti === 'function') burstConfetti();
  later(nextRound, 1200);
}

function nextRound() {
  if (!state) return;
  const d = DIFFS[state.diff];
  const target = Math.min(d.cap, d.start + state.completed);
  let prev = state.melody.length ? state.melody[state.melody.length - 1] : -1;
  if (state.melody.length >= target) {
    state.melody = [];
    prev = -1;
  }
  while (state.melody.length < target) {
    prev = randomNote(prev);
    state.melody.push(prev);
  }
  state.phase = 'ready';
  state.playerIdx = 0;
  state.round = state.completed + 1;
  renderDots();
  setFeedback('🎵 New melody! Tap ▶️ Play melody.');
  updatePlayButton();
  updateStats();
}

function gameOver() {
  const reached = state.completed;
  clearTimers();
  state.phase = 'over';
  state.starting = false;
  state.keyEls.forEach((el) => el.classList.remove('hit', 'ring', 'bad'));
  updatePlayButton();
  setFeedback('🎵 Great listening! Tap Play Again for a new melody.');
  let text;
  if (reached === 0) {
    text = 'Every musician practices! Tap each key to hear its note, then try echoing the melody again.';
  } else {
    text = 'You echoed ' + reached + ' melod' + (reached === 1 ? 'y' : 'ies') + ' in a row!' +
      (state.newRecord ? ' That is a new best! 🏆' : ' Your best is ' + best + '.');
  }
  showModal(reached > 0 ? '🎶 What a melody!' : '🎵 Nice try!', text, 'Play Again', () => init(state ? state.diff : 'easy'));
}

initGameFrame({
  title: 'Melody Echo',
  emoji: '🎶',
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
