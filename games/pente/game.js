'use strict';

/* Pente — five in a row or five captured pairs beats the computer.
   The player drops dark stones, the computer answers with light ones. A pair is
   captured when the player's new stone sits at one end of the pattern
   own · enemy · enemy · own; both enemy stones are removed. */

const DIFFS = { easy: 9, medium: 11, hard: 13 };
const WIN = 5;
const PAIRS_TO_WIN = 5;
const BEST_KEY = 'best-pente';
const STREAK_KEY = 'pente-streak';
const AXES = [[0, 1], [1, 0], [1, 1], [1, -1]];
const CAPTURE_AXES = [...AXES, [0, -1], [-1, 0], [-1, -1], [-1, 1]];
const PLAYER = 1;
const CPU = 2;

let state = null;
let boardEl = null;
let cells = [];
let aiTimer = null;

function rc(i, size) {
  return [Math.floor(i / size), i % size];
}

function idx(r, c, size) {
  return r * size + c;
}

function inBounds(r, c, size) {
  return r >= 0 && c >= 0 && r < size && c < size;
}

function newBoard(size) {
  return new Uint8Array(size * size);
}

function opponent(color) {
  return color === PLAYER ? CPU : PLAYER;
}

/* ---------------- board rules ---------------- */

function findCaptures(board, pos, color, size) {
  const [r, c] = rc(pos, size);
  const enemy = opponent(color);
  const captured = new Set();
  for (const [dr, dc] of CAPTURE_AXES) {
    const p1r = r + dr;
    const p1c = c + dc;
    const p2r = r + dr * 2;
    const p2c = c + dc * 2;
    const p3r = r + dr * 3;
    const p3c = c + dc * 3;
    if (!inBounds(p3r, p3c, size)) continue;
    if (board[idx(p1r, p1c, size)] !== enemy) continue;
    if (board[idx(p2r, p2c, size)] !== enemy) continue;
    if (board[idx(p3r, p3c, size)] !== color) continue;
    captured.add(idx(p1r, p1c, size));
    captured.add(idx(p2r, p2c, size));
  }
  return Array.from(captured);
}

/* Place a stone, remove captured pairs, and report the captured squares. */
function placeStone(board, pos, color, size) {
  board[pos] = color;
  const captured = findCaptures(board, pos, color, size);
  captured.forEach((cell) => { board[cell] = 0; });
  return { pairs: captured.length / 2, captured };
}

function fiveCells(board, pos, color, size) {
  const [r, c] = rc(pos, size);
  for (const [dr, dc] of AXES) {
    const line = [pos];
    for (const sign of [1, -1]) {
      let step = 1;
      while (true) {
        const nr = r + dr * step * sign;
        const nc = c + dc * step * sign;
        if (!inBounds(nr, nc, size)) break;
        if (board[idx(nr, nc, size)] !== color) break;
        line.push(idx(nr, nc, size));
        step++;
      }
    }
    if (line.length >= WIN) {
      line.sort((a, b) => a - b);
      return line;
    }
  }
  return null;
}

function boardFull(board) {
  return board.every((cell) => cell !== 0);
}

/* ---------------- heuristic AI ---------------- */

function lineValue(run, openEnds) {
  if (run >= WIN) return 1000000;
  if (run === 4) return openEnds === 2 ? 120000 : openEnds === 1 ? 16000 : 0;
  if (run === 3) return openEnds === 2 ? 7000 : openEnds === 1 ? 700 : 0;
  if (run === 2) return openEnds === 2 ? 320 : openEnds === 1 ? 55 : 0;
  if (run === 1) return openEnds === 2 ? 12 : openEnds === 1 ? 2 : 0;
  return 0;
}

function patternScore(board, pos, color, size) {
  const [r, c] = rc(pos, size);
  let total = 0;
  let openThrees = 0;
  let fours = 0;
  for (const [dr, dc] of AXES) {
    let run = 1;
    let openEnds = 0;
    for (const sign of [1, -1]) {
      let step = 1;
      while (true) {
        const nr = r + dr * step * sign;
        const nc = c + dc * step * sign;
        if (!inBounds(nr, nc, size)) break;
        const cell = board[idx(nr, nc, size)];
        if (cell !== color) {
          if (cell === 0) openEnds++;
          break;
        }
        run++;
        step++;
      }
    }
    if (run >= WIN) return 1000000;
    if (run === 4) fours++;
    if (run === 3 && openEnds === 2) openThrees++;
    total += lineValue(run, openEnds);
  }
  if (fours > 0) total += fours * 9000;
  if (openThrees >= 2) total += 9000; // double open three is close to winning
  return total;
}

function captureGain(board, pos, color, size) {
  const fake = board.slice();
  const pairs = findCaptures(fake, pos, color, size).length / 2;
  if (!pairs) return 0;
  return pairs * 2600;
}

function candidateMoves(board, size) {
  const out = [];
  let anyStone = false;
  const near = new Uint8Array(size * size);
  for (let i = 0; i < board.length; i++) {
    if (!board[i]) continue;
    anyStone = true;
    const [r, c] = rc(i, size);
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc, size)) continue;
        if (board[idx(nr, nc, size)]) continue;
        near[idx(nr, nc, size)] = 1;
      }
    }
  }
  if (!anyStone) {
    const mid = Math.floor(size / 2);
    return [idx(mid, mid, size)];
  }
  for (let i = 0; i < near.length; i++) if (near[i]) out.push(i);
  return out;
}

function scoreMove(board, pos, side, size) {
  const enemy = opponent(side);
  let score = patternScore(board, pos, side, size);
  score += captureGain(board, pos, side, size);
  const block = patternScore(board, pos, enemy, size);
  score += block * (side === CPU ? 0.85 : 0.9);
  const [r, c] = rc(pos, size);
  const mid = (size - 1) / 2;
  score -= (Math.abs(r - mid) + Math.abs(c - mid)) * 1.5;
  return score;
}

function bestReplyScore(board, side, size) {
  const enemy = opponent(side);
  const moves = candidateMoves(board, size);
  let best = 0;
  for (const pos of moves) {
    const attack = patternScore(board, pos, enemy, size);
    if (attack >= 1000000) return 2000000;
    const defence = patternScore(board, pos, side, size);
    best = Math.max(best, attack + defence * 0.6);
  }
  return best;
}

function chooseCpuMove() {
  const size = state.size;
  const board = state.board;
  const moves = candidateMoves(board, size);
  if (!moves.length) return null;

  // Always finish a win; then always block one.
  for (const pos of moves) {
    if (patternScore(board, pos, CPU, size) >= 1000000) return pos;
  }
  for (const pos of moves) {
    if (patternScore(board, pos, PLAYER, size) >= 1000000) return pos;
  }

  const scored = moves.map((pos) => {
    const next = board.slice();
    const { pairs } = placeStone(next, pos, CPU, size);
    let score = scoreMove(board, pos, CPU, size) + pairs * 900;
    if (pairs && state.cpuPairs + pairs >= PAIRS_TO_WIN - 1) score += 25000;
    return { pos, score, next };
  });
  scored.sort((a, b) => b.score - a.score);
  const noise = state.diff === 'easy' ? 0.4 : state.diff === 'medium' ? 0.12 : 0;
  if (noise > 0 && Math.random() < noise) {
    const pool = scored.slice(0, Math.min(4, scored.length));
    return pool[randInt(0, pool.length - 1)].pos;
  }
  if (state.diff !== 'hard') return scored[0].pos;

  // Hard: peek at the danger the player can create on their next move.
  let best = scored[0];
  for (const cand of scored.slice(0, 8)) {
    const reply = bestReplyScore(cand.next, CPU, size);
    const adjusted = cand.score - reply * 0.7;
    if (adjusted > best.score) best = { ...cand, score: adjusted };
  }
  return best.pos;
}

/* ---------------- rendering ---------------- */

function ensureBoard() {
  boardEl = $('#board');
  if (!boardEl) return;
  if (cells.length !== state.size * state.size) {
    boardEl.innerHTML = '';
    cells = [];
    for (let i = 0; i < state.size * state.size; i++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'pcell';
      cell.dataset.cell = String(i);
      cell.setAttribute('aria-label', 'Pente square ' + (i + 1));
      boardEl.appendChild(cell);
      cells.push(cell);
    }
    boardEl.addEventListener('click', onBoardClick);
  }
  boardEl.style.setProperty('--cols', String(state.size));
}

function render() {
  if (!boardEl) return;
  const prevBoard = state.renderedBoard;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const stone = state.board[i];
    cell.className = 'pcell';
    if (state.lastMove === i) cell.classList.add('last');
    if (state.winLine && state.winLine.indexOf(i) !== -1) cell.classList.add('win-line');
    cell.innerHTML = '';
    if (stone) {
      const sprite = document.createElement('span');
      sprite.className = 'stone ' + (stone === PLAYER ? 'dark' : 'light');
      if (!prevBoard || prevBoard[i] !== stone) sprite.classList.add('stone-drop');
      cell.appendChild(sprite);
    }
    if (state.captureFlash && state.captureFlash.indexOf(i) !== -1) {
      const flash = document.createElement('span');
      flash.className = 'capture-flash';
      cell.appendChild(flash);
    }
  }
  state.renderedBoard = state.board.slice();
  document.body.classList.toggle('pente-thinking', state.turn === CPU && !state.winner);
}

function updateStats() {
  $('#player-pairs').textContent = String(state.playerPairs);
  $('#cpu-pairs').textContent = String(state.cpuPairs);
  $('#streak').textContent = String(state.streak);
  $('#best').textContent = state.best === null ? '—' : String(state.best);
}

/* ---------------- game flow ---------------- */

function onBoardClick(event) {
  if (!state || state.winner || state.turn !== PLAYER) return;
  const target = event.target.closest ? event.target.closest('.pcell') : null;
  if (!target) return;
  const pos = Number(target.dataset.cell);
  if (state.board[pos]) return;
  makePlayerMove(pos);
}

function makePlayerMove(pos) {
  const size = state.size;
  const board = state.board;
  const { pairs, captured } = placeStone(board, pos, PLAYER, size);
  state.playerPairs += pairs;
  state.lastMove = pos;
  state.captureFlash = captured.length ? captured : null;
  state.turn = CPU;
  render();
  updateStats();
  if (pairs) flashStat('#player-pairs');
  const line = fiveCells(board, pos, PLAYER, size);
  if (line) { finish('player', line); return; }
  if (state.playerPairs >= PAIRS_TO_WIN) { finish('player', null); return; }
  if (boardFull(board)) { finish('draw', null); return; }
  clearTimeout(aiTimer);
  aiTimer = setTimeout(cpuTurn, 420);
}

function cpuTurn() {
  if (!state || state.winner) return;
  const size = state.size;
  const pos = chooseCpuMove();
  if (pos === null) { finish('draw', null); return; }
  const board = state.board;
  const { pairs, captured } = placeStone(board, pos, CPU, size);
  state.cpuPairs += pairs;
  state.lastMove = pos;
  state.captureFlash = captured.length ? captured : null;
  state.turn = PLAYER;
  render();
  updateStats();
  if (pairs) flashStat('#cpu-pairs');
  const line = fiveCells(board, pos, CPU, size);
  if (line) { finish('cpu', line); return; }
  if (state.cpuPairs >= PAIRS_TO_WIN) { finish('cpu', null); return; }
  if (boardFull(board)) { finish('draw', null); return; }
  setTimeout(() => { state.captureFlash = null; render(); }, 500);
}

function flashStat(selector) {
  const el = $(selector);
  if (!el) return;
  el.classList.add('pulse');
  setTimeout(() => el.classList.remove('pulse'), 600);
}

function finish(winner, line) {
  state.winner = winner;
  clearTimeout(aiTimer);
  if (line) state.winLine = line;
  render();
  updateStats();
  if (winner === 'player') {
    state.streak++;
    if (state.best === null || state.streak > state.best) {
      state.best = state.streak;
      localStorage.setItem(BEST_KEY, String(state.best));
    }
    localStorage.setItem(STREAK_KEY, String(state.streak));
    updateStats();
    burstConfetti();
    showModal('🎉 You Win!', line
      ? 'Five dark stones in a row! Can you keep the streak alive?'
      : 'Five captured pairs! The computer has no answer for that.', 'Play Again', () => init(state.diff));
  } else if (winner === 'cpu') {
    state.streak = 0;
    localStorage.setItem(STREAK_KEY, '0');
    updateStats();
    showModal('🤖 Computer Wins', line
      ? 'The computer lined up five stones. Try to block its long lines earlier!'
      : 'The computer captured five pairs. Watch those sandwich patterns!', 'Try Again', () => init(state.diff));
  } else {
    showModal('🪢 A Draw!', 'The board is full and nobody has five. That almost never happens — try again!', 'Play Again', () => init(state.diff));
  }
}

function init(diff) {
  clearTimeout(aiTimer);
  const key = DIFFS[diff] ? diff : 'easy';
  const size = DIFFS[key];
  const streak = parseInt(localStorage.getItem(STREAK_KEY), 10);
  const best = parseInt(localStorage.getItem(BEST_KEY), 10);
  state = {
    diff: key,
    size,
    board: newBoard(size),
    turn: PLAYER,
    playerPairs: 0,
    cpuPairs: 0,
    lastMove: null,
    renderedBoard: null,
    winLine: null,
    captureFlash: null,
    winner: null,
    streak: Number.isFinite(streak) && streak > 0 ? streak : 0,
    best: Number.isFinite(best) && best > 0 ? best : null
  };
  cells = [];
  hideModal();
  ensureBoard();
  render();
  updateStats();
}

initGameFrame({
  title: 'Pente',
  emoji: '⚫',
  difficulties: [
    { value: 'easy', label: 'Easy 9×9' },
    { value: 'medium', label: 'Medium 11×11' },
    { value: 'hard', label: 'Hard 13×13' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => init(state ? state.diff : 'easy')
});

init('easy');
