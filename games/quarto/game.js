'use strict';

var BEST_KEY = 'best-quarto';
var ATTRS = ['Tall', 'Dark', 'Round', 'Solid'];
var DIFFS = { easy: {}, medium: {}, hard: {} };

var boardEl = document.getElementById('board');
var state = null;

function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var m = document.getElementById('message'); if (m) m.textContent = t; }
function updateStats() {
  var map = { moves: state.moves, status: state.statusText, best: state.best || readBest() };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && !map[k] ? '—' : String(map[k]); }
}
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function pieceAttrs(id) {
  return { tall: !!(id & 1), dark: !!(id & 2), round: !!(id & 4), solid: !!(id & 8) };
}
function pieceName(id) {
  var a = pieceAttrs(id);
  return (a.tall ? 'Tall ' : 'Short ') + (a.dark ? 'dark ' : 'light ') + (a.round ? 'round ' : 'square ') + (a.solid ? 'solid' : 'hollow');
}

function init(diff) {
  state = {
    diff: DIFFS[diff] ? diff : 'medium',
    board: new Array(16).fill(null), tray: [], moves: 0, statusText: 'Choose a piece to give',
    phase: 'give', selected: null, status: 'playing', best: readBest(), lastPiece: null
  };
  for (var i = 0; i < 16; i++) state.tray.push(i);
  setMessage('Pick a piece for your rival, then place the piece they give you.');
  render();
  updateStats();
}

function render() {
  boardEl.innerHTML = '';
  var wrap = el('div');
  wrap.style.cssText = 'display:grid;grid-template-columns:repeat(4,76px);gap:8px;justify-content:center;';

  for (var i = 0; i < 16; i++) {
    var cell = el('div');
    cell.style.cssText = 'width:76px;height:76px;border-radius:12px;background:rgba(255,255,255,0.12);display:flex;align-items:center;justify-content:center;cursor:' + (state.phase === 'place' && state.board[i] === null ? 'pointer' : 'default') + ';';
    if (state.board[i] !== null) cell.appendChild(pieceNode(state.board[i], 46));
    if (state.phase === 'place' && state.board[i] === null) {
      cell.addEventListener('click', (function (pos) {
        return function () { placePiece(pos); };
      })(i));
    }
    wrap.appendChild(cell);
  }
  boardEl.appendChild(wrap);

  var tray = el('div');
  tray.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-width:420px;margin-top:14px;';
  state.tray.forEach(function (id) {
    var btn = el('button');
    btn.style.cssText = 'border:none;background:rgba(255,255,255,0.16);border-radius:12px;padding:6px;cursor:' + (state.phase === 'give' ? 'pointer' : 'default') + ';';
    btn.setAttribute('aria-label', pieceName(id));
    btn.appendChild(pieceNode(id, 40));
    if (state.phase === 'give') {
      btn.addEventListener('click', function () { givePiece(id); });
    }
    tray.appendChild(btn);
  });
  boardEl.appendChild(tray);

  var hint = el('p', null, state.phase === 'give' ? 'Your turn: choose a piece for the CPU.' : 'Your turn: place the piece the CPU chose for you.');
  hint.style.cssText = 'color:#fff;font-weight:700;margin:12px 0 0;';
  boardEl.appendChild(hint);
}

function pieceNode(id, size) {
  var a = pieceAttrs(id);
  var n = el('div');
  n.style.cssText = 'width:' + size + 'px;height:' + size + 'px;display:flex;align-items:center;justify-content:center;';
  var inner = el('div');
  var shape = size * 0.62, h = size * (a.tall ? 0.95 : 0.62);
  inner.style.cssText = 'width:' + (a.round ? shape : shape) + 'px;height:' + h + 'px;' +
    'border-radius:' + (a.round ? '50%' : '6px') + ';' +
    'background:' + (a.solid ? (a.dark ? '#33505e' : '#f7f3e8') : 'transparent') + ';' +
    'border:' + (a.solid ? 'none' : '5px solid ' + (a.dark ? '#33505e' : '#f7f3e8')) + ';' +
    'box-sizing:border-box;';
  n.appendChild(inner);
  return n;
}

function checkWin() {
  var lines = [];
  for (var r = 0; r < 4; r++) lines.push([0, 1, 2, 3].map(function (c) { return r * 4 + c; }));
  for (var c = 0; c < 4; c++) lines.push([0, 1, 2, 3].map(function (r) { return r * 4 + c; }));
  lines.push([0, 5, 10, 15]); lines.push([3, 6, 9, 12]);
  for (var i = 0; i < lines.length; i++) {
    var ids = lines[i].map(function (p) { return state.board[p]; });
    if (ids.some(function (v) { return v === null; })) continue;
    for (var bit = 0; bit < 4; bit++) {
      var val = !!(ids[0] & (1 << bit));
      if (ids.every(function (v) { return !!(v & (1 << bit)) === val; })) return true;
    }
  }
  return false;
}

function finish(winner) {
  state.status = 'over';
  var meWin = winner === 'you';
  if (meWin) {
    state.best = state.best ? Math.min(state.best, state.moves) : state.moves;
    try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  }
  state.statusText = meWin ? 'You win!' : 'CPU wins';
  updateStats();
  showModal(meWin ? '🎉 Quarto!' : '🤖 CPU wins!', 'A line of four shared an attribute after ' + state.moves + ' moves. Best: ' + (state.best || '—') + '.', 'Play Again', function () { init(state.diff); });
}

function placePiece(pos) {
  if (state.phase !== 'place' || state.board[pos] !== null) return;
  state.board[pos] = state.selected;
  state.selected = null;
  state.moves += 1;
  render();
  if (checkWin()) { finish('you'); return; }
  state.phase = 'give';
  state.statusText = 'Choose for CPU';
  updateStats();
  render();
  setMessage('Now choose a piece for the CPU.');
}

function givePiece(id) {
  if (state.phase !== 'give') return;
  var idx = state.tray.indexOf(id);
  if (idx >= 0) state.tray.splice(idx, 1);
  state.lastPiece = id;
  cpuPlace(id);
}

function cpuPlace(id) {
  var empties = [];
  for (var i = 0; i < 16; i++) if (state.board[i] === null) empties.push(i);
  if (!empties.length) return;
  var best = empties[0], bestScore = -1;
  empties.forEach(function (pos) {
    var score = Math.random() * 0.6;
    var r = Math.floor(pos / 4), c = pos % 4;
    score += Math.abs(r - 1.5) + Math.abs(c - 1.5) ? 0.5 : 1;
    if (score > bestScore) { bestScore = score; best = pos; }
  });
  state.board[best] = id;
  state.moves += 1;
  render();
  if (checkWin()) { finish('cpu'); return; }

  var remaining = state.tray.slice();
  if (!remaining.length) { state.statusText = 'Board full'; updateStats(); return; }
  state.selected = remaining[Math.floor(Math.random() * remaining.length)];
  var t = state.tray.indexOf(state.selected);
  state.tray.splice(t, 1);
  state.phase = 'place';
  state.statusText = 'Your placement';
  updateStats();
  render();
  setMessage('The CPU hands you the ' + pieceName(state.selected) + ' piece.');
}

initGameFrame({
  title: 'Quarto', emoji: '🔳',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init(state ? state.diff : 'medium'); }
});

init('medium');
