'use strict';

var BEST_KEY = 'best-shut-the-box';
var state = null;
var boardEl = document.getElementById('board');
var controlsEl = document.getElementById('controls');

function readBest() { try { var v = parseInt(localStorage.getItem(BEST_KEY), 10); return isFinite(v) ? v : 0; } catch (e) { return 0; } }
function setMessage(t) { var m = document.getElementById('message'); if (m) m.textContent = t; }
function updateStats() {
  var map = { rolls: state.rolls, left: 9 - state.closed.length, best: state.best || readBest() };
  for (var k in map) { var el = document.getElementById(k); if (el) el.textContent = k === 'best' && !map[k] ? '—' : String(map[k]); }
}
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}
function styleBtn(btn, bg) {
  btn.style.cssText = 'border:none;border-radius:18px;padding:0;background:' + bg + ';color:#33505e;' +
    'font:800 30px "Baloo 2",sans-serif;box-shadow:0 6px 0 rgba(0,0,0,0.28),inset 0 2px 0 rgba(255,255,255,0.4);' +
    'cursor:pointer;transition:transform .08s,box-shadow .08s;min-width:56px;min-height:56px;';
}

function init(diff) {
  state = {
    diff: 'medium', closed: [], rolls: 0, selected: [], total: 0, phase: 'ready',
    best: readBest(), status: 'playing', wins: 0
  };
  render();
  updateStats();
  setMessage('Roll the dice, then tap tiles that add up to the total. Shut all nine to win!');
}

function render() {
  boardEl.innerHTML = '';
  var row = el('div');
  row.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;justify-content:center;max-width:380px;margin:0 auto;';
  for (var n = 1; n <= 9; n++) {
    var btn = el('button', null, String(n));
    styleBtn(btn, state.closed.indexOf(n) >= 0 ? 'rgba(255,255,255,0.1)' : 'linear-gradient(180deg,#ffe9b0,#f6c453)');
    btn.disabled = state.closed.indexOf(n) >= 0 || state.phase !== 'choosing';
    btn.style.opacity = state.closed.indexOf(n) >= 0 ? '0.35' : '1';
    if (state.selected.indexOf(n) >= 0) btn.style.transform = 'translateY(3px)';
    btn.addEventListener('click', (function (tile) {
      return function () { toggleTile(tile); };
    })(n));
    row.appendChild(btn);
  }
  boardEl.appendChild(row);

  var dice = el('div');
  dice.style.cssText = 'display:flex;gap:14px;justify-content:center;margin-top:20px;';
  var total = el('div', null, state.total ? 'Total ' + state.total : 'Roll the dice');
  total.style.cssText = 'color:#fff;font-weight:800;font-size:1.2rem;';
  dice.appendChild(total);
  boardEl.appendChild(dice);

  controlsEl.innerHTML = '';
  var roll = el('button', 'btn btn-restart', state.phase === 'ready' ? '🎲 Roll Dice' : 'Roll again');
  roll.id = 'roll-btn';
  roll.style.cssText = 'border:none;border-radius:14px;padding:12px 22px;background:linear-gradient(180deg,#6fe3c4,#4caf9b);color:#fff;font:800 1rem "Baloo 2",sans-serif;cursor:pointer;';
  roll.addEventListener('click', rollDice);
  controlsEl.appendChild(roll);
}

function toggleTile(tile) {
  if (state.phase !== 'choosing' || state.closed.indexOf(tile) >= 0) return;
  var i = state.selected.indexOf(tile);
  if (i >= 0) state.selected.splice(i, 1); else state.selected.push(tile);
  var sum = state.selected.reduce(function (a, b) { return a + b; }, 0);
  if (sum > state.total) {
    state.selected = []; setMessage('That goes over ' + state.total + ' — try a smaller combo.');
    render(); return;
  }
  if (sum === state.total) {
    state.selected.forEach(function (t) { state.closed.push(t); });
    state.selected = [];
    state.rolls += 1;
    setMessage('Nice! ' + state.total + ' shut. Roll again.');
    if (state.closed.length === 9) { win(); return; }
    state.phase = 'ready'; state.total = 0;
    updateStats(); render();
    return;
  }
  setMessage('Selected ' + sum + ' of ' + state.total + '.');
  render();
}

function rollDice() {
  if (state.phase !== 'ready') { setMessage('Finish this roll first.'); return; }
  var a = 1 + Math.floor(Math.random() * 6), b = 1 + Math.floor(Math.random() * 6);
  state.total = a + b;
  state.selected = [];
  state.phase = 'choosing';
  updateStats();
  render();
  if (!hasCombo(state.total)) {
    setTimeout(bust, 1100);
  }
}

function hasCombo(target) {
  var open = [];
  for (var n = 1; n <= 9; n++) if (state.closed.indexOf(n) < 0) open.push(n);
  var found = false;
  (function search(i, sum) {
    if (found) return;
    if (sum === target) { found = true; return; }
    if (i >= open.length || sum > target) return;
    search(i + 1, sum + open[i]);
    search(i + 1, sum);
  })(0, 0);
  return found;
}

function bust() {
  state.phase = 'bust';
  state.status = 'over';
  updateStats();
  var closed = state.closed.length;
  showModal('💥 Bust!', 'No tiles add up to ' + state.total + '. You shut ' + closed + ' of 9 tiles in ' + state.rolls + ' rolls. Best: ' + (state.best || '—') + '.', 'Play Again', function () { init('medium'); });
}

function win() {
  state.phase = 'won';
  state.status = 'over';
  state.best = state.best ? Math.min(state.best, state.rolls) : state.rolls;
  try { localStorage.setItem(BEST_KEY, String(state.best)); } catch (e) { /* ignore */ }
  updateStats();
  showModal('🎉 Shut the Box!', 'All nine tiles shut in ' + state.rolls + ' rolls. Best: ' + state.best + '.', 'Play Again', function () { init('medium'); });
}

initGameFrame({
  title: 'Shut the Box', emoji: '🎲',
  difficulties: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }],
  defaultDifficulty: 'medium',
  onDifficulty: function (d) { init(d); },
  onRestart: function () { init('medium'); }
});

init('medium');
