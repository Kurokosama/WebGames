'use strict';
/* Word Scramble — click the letters in the right order to spell the picture word */

const BEST_KEY = 'best-word-scramble';

const WORDS = [
  { w: 'frog', e: '🐸' }, { w: 'cake', e: '🍰' }, { w: 'star', e: '⭐' }, { w: 'boat', e: '⛵' },
  { w: 'moon', e: '🌙' }, { w: 'fish', e: '🐟' }, { w: 'drum', e: '🥁' }, { w: 'kite', e: '🪁' },
  { w: 'lion', e: '🦁' }, { w: 'milk', e: '🥛' }, { w: 'leaf', e: '🍃' }, { w: 'ring', e: '💍' },
  { w: 'duck', e: '🦆' }, { w: 'crab', e: '🦀' }, { w: 'bell', e: '🔔' }, { w: 'sock', e: '🧦' },
  { w: 'tiger', e: '🐯' }, { w: 'pizza', e: '🍕' }, { w: 'robot', e: '🤖' }, { w: 'panda', e: '🐼' },
  { w: 'apple', e: '🍎' }, { w: 'juice', e: '🧃' }, { w: 'plant', e: '🌱' }, { w: 'train', e: '🚆' },
  { w: 'zebra', e: '🦓' }, { w: 'shark', e: '🦈' }, { w: 'crown', e: '👑' }, { w: 'snail', e: '🐌' },
  { w: 'cloud', e: '☁️' }, { w: 'sushi', e: '🍣' }, { w: 'camel', e: '🐪' }, { w: 'candy', e: '🍬' },
  { w: 'rocket', e: '🚀' }, { w: 'monkey', e: '🐵' }, { w: 'orange', e: '🍊' }, { w: 'violin', e: '🎻' },
  { w: 'rabbit', e: '🐰' }, { w: 'soccer', e: '⚽' }, { w: 'flower', e: '🌸' }, { w: 'turtle', e: '🐢' },
  { w: 'summer', e: '🌞' }, { w: 'dragon', e: '🐉' }, { w: 'banana', e: '🍌' }, { w: 'pirate', e: '🏴‍☠️' },
  { w: 'penguin', e: '🐧' }, { w: 'giraffe', e: '🦒' }, { w: 'rainbow', e: '🌈' }, { w: 'balloon', e: '🎈' },
  { w: 'snowman', e: '⛄' }, { w: 'cupcake', e: '🧁' }, { w: 'dolphin', e: '🐬' }, { w: 'seaweed', e: '🌿' },
];

const DIFFS = {
  easy: { lens: [4, 5], timer: 75, mult: 1.0, label: 'Easy' },
  medium: { lens: [5, 6], timer: 65, mult: 1.1, label: 'Medium' },
  hard: { lens: [6, 7], timer: 55, mult: 1.2, label: 'Hard' },
};

const els = {
  score: document.getElementById('score'),
  words: document.getElementById('words'),
  streak: document.getElementById('streak'),
  time: document.getElementById('time'),
  best: document.getElementById('best'),
  clueEmoji: document.getElementById('clue-emoji'),
  clueLength: document.getElementById('clue-length'),
  scramble: document.getElementById('scramble'),
  answer: document.getElementById('answer'),
  feedback: document.getElementById('feedback'),
  hintBtn: document.getElementById('hint-btn'),
  shuffleBtn: document.getElementById('shuffle-btn'),
  clearBtn: document.getElementById('clear-btn'),
  startBtn: document.getElementById('start-btn'),
};

const state = {
  status: 'idle', // idle | running | between | over
  difficulty: 'easy',
  cfg: DIFFS.easy,
  score: 0,
  best: readBest(),
  timeLeft: 75,
  streak: 0,
  wordsDone: 0,
  word: null,
  tiles: [],
  answer: [],
  hinted: false,
  usedWords: [],
  timers: [],
  raf: null,
  lastTs: 0,
};

function readBest() {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch (err) { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem(BEST_KEY, String(v)); } catch (err) { /* ignore */ }
}

function schedule(fn, ms) {
  const id = setTimeout(function () { state.timers = state.timers.filter((t) => t !== id); fn(); }, ms);
  state.timers.push(id);
  return id;
}
function clearTimers() {
  state.timers.forEach((id) => clearTimeout(id));
  state.timers = [];
}

function updateHud() {
  els.score.textContent = Math.round(state.score);
  els.words.textContent = state.wordsDone;
  els.streak.textContent = state.streak;
  els.time.textContent = Math.max(0, Math.ceil(state.timeLeft)) + 's';
  els.best.textContent = Math.round(state.best);
}

function pickWord() {
  const pool = WORDS.filter((it) => state.cfg.lens.includes(it.w.length));
  let fresh = pool.filter((it) => !state.usedWords.includes(it.w));
  if (!fresh.length) { state.usedWords = []; fresh = pool.slice(); }
  return fresh[Math.floor(Math.random() * fresh.length)];
}

function scrambleLetters(word) {
  let letters = word.split('');
  for (let guard = 0; guard < 40; guard++) {
    for (let i = letters.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = letters[i]; letters[i] = letters[j]; letters[j] = tmp;
    }
    if (letters.join('') !== word) break;
  }
  return letters.map((ch, index) => ({ ch: ch, index: index }));
}

function newWord() {
  state.word = pickWord();
  state.tiles = scrambleLetters(state.word.w);
  state.answer = [];
  state.hinted = false;
  els.hintBtn.disabled = false;
  setFeedback('');
  render();
}

function setFeedback(text) {
  els.feedback.textContent = text || ' ';
}

function render() {
  els.clueEmoji.textContent = state.word ? state.word.e : '❓';
  els.clueLength.textContent = state.word ? 'Guess the ' + state.word.w.length + '-letter word' : '';

  els.answer.innerHTML = '';
  const len = state.word ? state.word.w.length : 0;
  for (let i = 0; i < len; i++) {
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 'answer-slot';
    const tile = state.answer[i];
    if (tile) {
      slot.classList.add('filled');
      slot.textContent = tile.ch;
      slot.addEventListener('click', (function (idx) { return function () { removeAt(idx); }; })(i));
    }
    els.answer.appendChild(slot);
  }

  els.scramble.innerHTML = '';
  for (const tile of state.tiles) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.textContent = tile.ch;
    if (state.answer.includes(tile)) btn.classList.add('used');
    btn.addEventListener('click', function () { clickTile(tile); });
    els.scramble.appendChild(btn);
  }
}

function clickTile(tile) {
  if (state.status !== 'running' || !state.word) return;
  if (state.answer.length >= state.word.w.length) return;
  if (state.answer.includes(tile)) return;
  state.answer.push(tile);
  render();
  if (state.answer.length === state.word.w.length) judge();
}

function removeAt(index) {
  if (state.status !== 'running') return;
  if (!state.answer[index]) return;
  state.answer.splice(index, 1);
  render();
}

function judge() {
  const guess = state.answer.map((t) => t.ch).join('');
  const word = state.word.w;
  if (guess === word) {
    const base = word.length * 20;
    const clean = state.hinted ? 0 : 20;
    const streakBonus = state.streak * 10;
    const gain = Math.round((base + clean + streakBonus) * state.cfg.mult);
    state.score += gain;
    state.streak++;
    state.wordsDone++;
    state.usedWords.push(word);
    state.status = 'between';
    setFeedback('✅ ' + word.toUpperCase() + '! +' + gain + ' points');
    updateHud();
    schedule(function () {
      if (state.status !== 'between') return;
      state.status = 'running';
      newWord();
    }, 620);
  } else {
    state.timeLeft = Math.max(0, state.timeLeft - 3);
    state.streak = 0;
    setFeedback('❌ Not quite! Try again (-3s)');
    els.scramble.classList.add('shake');
    updateHud();
    schedule(function () {
      els.scramble.classList.remove('shake');
      if (state.status !== 'running') return;
      state.answer = [];
      render();
    }, 380);
  }
}

function hint() {
  if (state.status !== 'running' || !state.word || state.hinted) return;
  state.hinted = true;
  state.timeLeft = Math.max(0, state.timeLeft - 5);
  els.hintBtn.disabled = true;
  setFeedback('💡 Hint: it starts with "' + state.word.w[0].toUpperCase() + '" (-5s)');
  updateHud();
}

function shuffleTiles() {
  if (state.status !== 'running') return;
  const remaining = state.tiles.filter((t) => !state.answer.includes(t));
  for (let i = remaining.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = remaining[i]; remaining[i] = remaining[j]; remaining[j] = tmp;
  }
  const next = [];
  let r = 0;
  for (const t of state.tiles) next.push(state.answer.includes(t) ? t : remaining[r++]);
  state.tiles = next;
  render();
}

function clearAnswer() {
  if (state.status !== 'running') return;
  state.answer = [];
  render();
}

function finish() {
  if (state.status === 'over') return;
  state.status = 'over';
  clearTimers();
  const score = Math.round(state.score);
  if (score > state.best) { state.best = score; saveBest(score); }
  let title = '🔤 Good Word Hunting!';
  if (score >= 1600) title = '🏆 Word Whiz!';
  else if (score >= 800) title = '🎉 Great Spelling!';
  updateHud();
  showModal('Time\'s Up!', title + ' You unscrambled ' + state.wordsDone + ' words for ' + score + ' points.', 'Play Again', function () {
    init(state.difficulty);
  });
  setFeedback('Time is up!');
}

function init(difficulty) {
  clearTimers();
  state.difficulty = DIFFS[difficulty] ? difficulty : 'easy';
  state.cfg = DIFFS[state.difficulty];
  state.status = 'running';
  state.score = 0;
  state.streak = 0;
  state.wordsDone = 0;
  state.timeLeft = state.cfg.timer;
  state.usedWords = [];
  state.answer = [];
  newWord();
  updateHud();
  setFeedback('Click the letters to spell the word!');
}

function update(dt) {
  if (state.status !== 'running') return;
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) { state.timeLeft = 0; updateHud(); finish(); return; }
  updateHud();
}

function loop(ts) {
  if (!state.lastTs) state.lastTs = ts;
  const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
  state.lastTs = ts;
  update(dt);
  state.raf = requestAnimationFrame(loop);
}

/* wiring */
els.hintBtn.addEventListener('click', hint);
els.shuffleBtn.addEventListener('click', shuffleTiles);
els.clearBtn.addEventListener('click', clearAnswer);
if (els.startBtn) {
  els.startBtn.addEventListener('click', function () { init(state.difficulty); });
}

initGameFrame({
  title: 'Word Scramble',
  emoji: '🔤',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: function (value) { init(value); },
  onRestart: function () { init(state.difficulty); }
});

state.best = readBest();
init('easy');
requestAnimationFrame(loop);

window.__ws = {
  state: state,
  init: init,
  newWord: newWord,
  clickTile: clickTile,
  judge: judge,
  hint: hint,
  shuffleTiles: shuffleTiles,
  clearAnswer: clearAnswer,
  finish: finish,
  update: update,
  cfg: DIFFS,
  WORDS: WORDS,
};
