'use strict';

/*
 * Typing Speed — type the falling words before they hit the floor.
 * Words start with different letter groups so your typing stays unambiguous.
 */

var WORDS_EASY = ['cat', 'dog', 'sun', 'star', 'moon', 'fish', 'bird', 'tree', 'book', 'milk', 'cake', 'jump', 'game', 'kite', 'rain', 'snow', 'frog', 'duck', 'ship', 'gold', 'leaf', 'nest', 'pond', 'wave', 'hat', 'bus', 'car', 'egg', 'fox', 'bee'];
var WORDS_MEDIUM = WORDS_EASY.concat(['rocket', 'planet', 'monkey', 'dragon', 'castle', 'puzzle', 'jungle', 'pirate', 'soccer', 'guitar', 'flower', 'rocket', 'island', 'banana', 'rabbit', 'yogurt', 'helmet', 'ladder', 'cactus', 'magnet']);
var WORDS_HARD = WORDS_MEDIUM.concat(['dinosaur', 'treasure', 'mountain', 'elephant', 'sandwich', 'snowball', 'airplane', 'backpack', 'campfire', 'unicycle', 'vitamins', 'whistle', 'zebra', 'kangaroo', 'lighthouse']);

var BEST_KEY = 'best-typing-speed';
var BOARD_H = 420;

var DIFFS = {
  easy:   { fallMin: 22, fallMax: 30, spawn: 2.2, maxLen: 4, label: 'Easy' },
  medium: { fallMin: 34, fallMax: 44, spawn: 1.6, maxLen: 6, label: 'Medium' },
  hard:   { fallMin: 52, fallMax: 66, spawn: 1.15, maxLen: 10, label: 'Hard' }
};

var state = null;
var rafId = 0;
var lastTime = 0;
var keysBound = false;
var boardClickBound = false;
var byId = function (id) { return document.getElementById(id); };

function rnd(a, b) { return a + Math.random() * (b - a); }

function readBest() {
  try {
    var v = parseInt(localStorage.getItem(BEST_KEY), 10);
    return isNaN(v) ? 0 : v;
  } catch (e) { return 0; }
}

function saveBest(value) {
  try {
    if (value > readBest()) localStorage.setItem(BEST_KEY, String(value));
  } catch (e) { /* ignore */ }
}

function updateStats() {
  var sc = byId('score'); if (sc) sc.textContent = String(state.score);
  var lv = byId('lives');
  if (lv) lv.textContent = state.lives > 0 ? '❤️'.repeat(state.lives) : '💔';
  var wp = byId('wpm'); if (wp) wp.textContent = String(state.wpm);
  var be = byId('best'); if (be) be.textContent = String(Math.max(readBest(), state.score));
}

function setMessage(text) {
  var el = byId('message');
  if (el) el.textContent = text;
}

function boardSize() {
  var board = byId('board');
  var w = board ? (board.clientWidth || 600) : 600;
  var h = board ? (board.clientHeight || BOARD_H) : BOARD_H;
  return { w: w, h: h };
}

function wordPool() {
  if (state.diff === 'easy') return WORDS_EASY.filter(function (w) { return w.length <= DIFFS.easy.maxLen; });
  if (state.diff === 'hard') return WORDS_HARD.filter(function (w) { return w.length <= DIFFS.hard.maxLen; });
  return WORDS_MEDIUM.filter(function (w) { return w.length <= DIFFS.medium.maxLen; });
}

function init(diff) {
  if (rafId) cancelAnimationFrame(rafId);
  var key = DIFFS[diff] ? diff : 'medium';
  var board = byId('board');
  if (board) board.innerHTML = '';
  state = {
    diff: key,
    cfg: DIFFS[key],
    status: 'playing',
    score: 0,
    lives: 3,
    combo: 0,
    best: readBest(),
    words: [],
    board: boardSize(),
    spawnTimer: 0.9,
    typed: '',
    typedChars: 0,
    elapsed: 0,
    wpm: 0,
    shake: 0,
    flash: '',
    flashColor: '#ffd166',
    flashT: 0,
    beam: null,
    idleTimer: 0,
    lastSpawnLetter: '',
    timeScale: 1
  };
  bindKeys();
  bindBoardClick();
  syncCanvas();
  window.addEventListener('resize', syncCanvas);
  updateStats();
  setMessage('Click the game, then type the words as they fall!');
  lastTime = 0;
  rafId = requestAnimationFrame(loop);
}

/* ---------- spawning ---------- */
function pickWord() {
  var pool = wordPool();
  var used = {};
  state.words.forEach(function (w) { used[w.text] = true; });
  var firstLetters = {};
  state.words.forEach(function (w) { firstLetters[w.text.charAt(0)] = true; });
  var candidates = pool.filter(function (w) { return !used[w] && !firstLetters[w.charAt(0)]; });
  if (!candidates.length) candidates = pool.filter(function (w) { return !used[w]; });
  if (!candidates.length) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function spawnWord() {
  var text = pickWord();
  if (!text) return;
  var board = byId('board');
  if (!board) return;
  var el = document.createElement('div');
  el.className = 'typing-word';
  var done = document.createElement('span');
  done.className = 'typed-part';
  var rest = document.createElement('span');
  rest.className = 'rest-part';
  rest.textContent = text;
  el.appendChild(done);
  el.appendChild(rest);
  board.appendChild(el);

  var width = text.length * 15 + 22;
  var x = rnd(6, Math.max(8, state.board.w - width - 8));
  var fall = rnd(state.cfg.fallMin, state.cfg.fallMax) * state.timeScale;
  var word = {
    text: text,
    x: x,
    y: -30,
    speed: fall,
    el: el,
    doneEl: done,
    restEl: rest,
    width: width
  };
  el.style.transform = 'translate(' + x + 'px, ' + word.y + 'px)';
  state.words.push(word);
}

function syncCanvas() {
  var canvas = byId('typing-canvas');
  var board = byId('board');
  if (!canvas || !board) return;
  state.board = boardSize();
  canvas.width = Math.max(320, state.board.w);
  canvas.height = Math.max(320, state.board.h);
}

/* ---------- typing ---------- */
function handleChar(ch) {
  if (state.status !== 'playing') return;
  if (!/^[a-zA-Z]$/.test(ch)) return;
  ch = ch.toLowerCase();
  state.typed += ch;
  var matches = state.words.filter(function (w) { return w.text.indexOf(state.typed) === 0; });

  if (!matches.length) {
    state.typed = '';
    state.combo = 0;
    state.shake = 0.25;
    flash('✗', '#ff8a6b');
    state.words.forEach(function (w) { w.doneEl.textContent = ''; w.restEl.textContent = w.text; });
    setMessage('Oops — try that word again.');
    return;
  }

  matches.forEach(function (w) {
    w.doneEl.textContent = w.text.slice(0, state.typed.length);
    w.restEl.textContent = w.text.slice(state.typed.length);
  });

  var complete = matches.filter(function (w) { return w.text === state.typed; })[0];
  if (complete) {
    state.typedChars += complete.text.length;
    var bonus = complete.text.length * 10 + Math.min(40, state.combo * 4);
    state.score += bonus;
    state.combo += 1;
    zapWord(complete, bonus);
    state.typed = '';
    updateStats();
    setMessage('Zapped! +' + bonus + ' points' + (state.combo > 1 ? ' · combo ×' + state.combo : ''));
    return;
  }
  if (matches.length === 1 && state.typed.length >= matches[0].text.length) {
    state.typed = '';
  }
}

function zapWord(word, bonus) {
  var idx = state.words.indexOf(word);
  if (idx !== -1) state.words.splice(idx, 1);
  if (word.el) {
    word.el.classList.add('zapped');
    var el = word.el;
    word.el = null;
    setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 220);
  }
  var board = byId('board');
  if (board) {
    var beam = document.createElement('div');
    beam.className = 'typing-beam';
    beam.style.left = (word.x + word.width / 2) + 'px';
    beam.style.top = word.y + 'px';
    beam.style.height = Math.max(0, state.board.h - word.y) + 'px';
    board.appendChild(beam);
    setTimeout(function () { if (beam.parentNode) beam.parentNode.removeChild(beam); }, 240);
  }
  state.flash = '+ ' + bonus;
  state.flashColor = '#7cf6d8';
  state.flashT = 0.7;
}

/* ---------- damage ---------- */
function flash(text, color) {
  state.flash = text;
  state.flashColor = color || '#ffd166';
  state.flashT = 0.8;
}

function landWord(word) {
  var idx = state.words.indexOf(word);
  if (idx !== -1) state.words.splice(idx, 1);
  if (word.el && word.el.parentNode) word.el.parentNode.removeChild(word.el);
  word.el = null;
  state.lives -= 1;
  state.combo = 0;
  state.typed = '';
  updateStats();
  flash('💢', '#ff8a6b');
  state.shake = 0.35;
  if (state.lives <= 0) {
    gameOver();
  } else {
    setMessage('A word hit the floor! ' + state.lives + ' live(s) left.');
  }
}

function gameOver() {
  state.status = 'over';
  saveBest(state.score);
  updateStats();
  setMessage('Round over — nice typing!');
  showModal('⌨️ Round Over!', 'You scored ' + state.score + ' points at ' + state.wpm + ' WPM. Best: ' + readBest() + '. Try to beat it!', 'Type Again', function () {
    init(state.diff);
  });
}

/* ---------- update ---------- */
function update(dt) {
  state.elapsed += dt;
  if (state.flashT > 0) state.flashT -= dt;
  if (state.shake > 0) state.shake -= dt;

  var minutes = Math.max(1 / 60, state.elapsed / 60);
  state.wpm = Math.round((state.typedChars / 5) / minutes);
  if (state.status !== 'playing') return;

  state.timeScale = 1 + Math.floor(state.elapsed / 30) * 0.08;

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnWord();
    state.spawnTimer = state.cfg.spawn * Math.max(0.62, 1 - state.elapsed / 240) * rnd(0.85, 1.15);
  }

  for (var i = state.words.length - 1; i >= 0; i--) {
    var word = state.words[i];
    word.y += word.speed * dt * (1 + Math.max(0, state.elapsed - 30) / 240);
    if (word.el) word.el.style.transform = 'translate(' + word.x + 'px, ' + word.y + 'px)';
    if (word.y + 40 >= state.board.h - 8) {
      landWord(word);
      if (state.status !== 'playing') return;
    }
  }

  if (state.elapsed % 1 < dt) updateStats();
}

/* ---------- drawing ---------- */
function draw(ctx) {
  var w = state.board.w, h = state.board.h;
  var g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#101c2e');
  g.addColorStop(1, '#1c3348');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(124,246,216,0.07)';
  ctx.lineWidth = 1;
  for (var x = 0; x < w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (var y = 0; y < h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  /* floor danger line */
  var pulse = 0.5 + Math.sin(state.elapsed * 4) * 0.2;
  ctx.fillStyle = 'rgba(255, 138, 107, ' + pulse + ')';
  ctx.fillRect(0, h - 26, w, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '800 13px "Baloo 2", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DANGER FLOOR', w / 2, h - 9);

  if (state.shake > 0) {
    ctx.fillStyle = 'rgba(255, 138, 107, 0.16)';
    ctx.fillRect(0, 0, w, h);
  }

  if (state.flashT > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.flashT * 2);
    ctx.font = '800 42px "Baloo 2", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = state.flashColor;
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fffbe8';
    ctx.fillText(state.flash, w / 2, 70);
    ctx.restore();
  }

  /* typing buffer */
  if (state.typed) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 60, h - 90, 120, 38, 12);
    ctx.fill();
    ctx.fillStyle = '#7cf6d8';
    ctx.font = '800 24px "Baloo 2", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.typed, w / 2, h - 62);
  }
}

function loop(timestamp) {
  rafId = requestAnimationFrame(loop);
  if (!lastTime) lastTime = timestamp;
  var dt = Math.min(0.05, (timestamp - lastTime) / 1000);
  lastTime = timestamp;
  if (!state) return;
  var canvas = byId('typing-canvas');
  if (!canvas) return;
  update(dt);
  draw(canvas.getContext('2d'));
}

/* ---------- input ---------- */
function bindKeys() {
  if (keysBound) return;
  keysBound = true;
  window.addEventListener('keydown', function (event) {
    if (event.key === 'Backspace') {
      state.typed = '';
      state.words.forEach(function (w) { w.doneEl.textContent = ''; w.restEl.textContent = w.text; });
      event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    var ch = event.key;
    if (!/^[a-zA-Z]$/.test(ch)) return;
    event.preventDefault();
    handleChar(ch);
    var input = byId('type-input');
    if (input) input.value = '';
  });
}

function bindBoardClick() {
  if (boardClickBound) return;
  boardClickBound = true;
  var board = byId('board');
  if (!board) return;
  board.addEventListener('pointerdown', function () {
    var input = byId('type-input');
    if (input) {
      input.focus();
      input.value = '';
    }
  });
  var input = byId('type-input');
  if (input) {
    input.addEventListener('input', function () {
      var value = input.value || '';
      input.value = '';
      for (var i = 0; i < value.length; i++) handleChar(value.charAt(i));
    });
  }
}

initGameFrame({
  title: 'Typing Speed',
  emoji: '⌨️',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'medium',
  onDifficulty: function (value) { init(value); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
