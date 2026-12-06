'use strict';

/* Halma — hop the frog family across the board into the robot's corner.
   Rules: a piece walks one square in any direction, or leaps over an
   adjacent piece (friend or robot) to the empty square beyond. Leaps can be
   chained in a single turn. First side with all nine pieces in the far corner
   wins. */

const SIZE = 8;
const BEST_KEY = 'best-halma';
const FROG_START = cornerCells(5, 7, 0, 2);
const FROG_GOAL = cornerCells(0, 2, 5, 7);
const ROBOT_START = FROG_GOAL;
const ROBOT_GOAL = FROG_START;
const DIRS = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
  [-1, -1], [-1, 1], [1, -1], [1, 1]
];
const AI_DELAY = 220;
const DIFFS = {
  easy: { label: 'Easy 8×8', noise: 0.55 },
  medium: { label: 'Medium 8×8', noise: 0.2 },
  hard: { label: 'Hard 8×8', noise: 0 }
};

let state = null;
let boardEl = null;
let cells = [];
let moveToken = 0;

function cornerCells(r1, r2, c1, c2) {
  const out = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) out.push(r * SIZE + c);
  }
  return out;
}

function idxToRC(cell) {
  return [Math.floor(cell / SIZE), cell % SIZE];
}

function isCornerCell(cell, corner) {
  return corner.indexOf(cell) !== -1;
}

function inCorner(cell, corner) {
  const [r, c] = idxToRC(cell);
  const rs = corner.map((x) => Math.floor(x / SIZE));
  const cs = corner.map((x) => x % SIZE);
  return r >= Math.min(...rs) && r <= Math.max(...rs) && c >= Math.min(...cs) && c <= Math.max(...cs);
}

function makeBoard() {
  const board = new Array(SIZE * SIZE).fill(null);
  FROG_START.forEach((cell) => { board[cell] = 'frog'; });
  ROBOT_START.forEach((cell) => { board[cell] = 'robot'; });
  return board;
}

function readBest() {
  const n = parseInt(localStorage.getItem(BEST_KEY), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/* ---------------- move generation ---------------- */

function stepMoves(board, cell) {
  const [r, c] = idxToRC(cell);
  const out = [];
  for (const [dr, dc] of DIRS) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nc < 0 || nr >= SIZE || nc >= SIZE) continue;
    const to = nr * SIZE + nc;
    if (!board[to]) out.push({ to, type: 'step', jumps: 0 });
  }
  return out;
}

function jumpMovesFrom(board, cell, visited) {
  const [r, c] = idxToRC(cell);
  const out = [];
  for (const [dr, dc] of DIRS) {
    const mr = r + dr;
    const mc = c + dc;
    const nr = r + dr * 2;
    const nc = c + dc * 2;
    if (nr < 0 || nc < 0 || nr >= SIZE || nc >= SIZE) continue;
    const mid = mr * SIZE + mc;
    const to = nr * SIZE + nc;
    if (!board[mid]) continue;
    if (board[to]) continue;
    if (visited.has(to)) continue;
    out.push({ to, type: 'jump', jumps: 1 });
  }
  return out;
}

function jumpMoves(board, cell) {
  const first = jumpMovesFrom(board, cell, new Set());
  return first;
}

/* All jump-chain landing squares reachable from `cell` (path included). */
function jumpDestinations(board, cell, maxJumps = 6) {
  const results = [];
  const seen = new Set([cell]);
  const stack = [{ at: cell, path: [], jumps: 0 }];
  while (stack.length) {
    const cur = stack.pop();
    if (cur.jumps >= maxJumps) continue;
    for (const mv of jumpMovesFrom(board, cur.at, seen)) {
      seen.add(mv.to);
      const path = cur.path.concat(mv.to);
      results.push({ to: mv.to, path, jumps: cur.jumps + 1 });
      stack.push({ at: mv.to, path, jumps: cur.jumps + 1 });
    }
  }
  return results;
}

function legalMovesFor(board, cell) {
  return stepMoves(board, cell).concat(jumpMoves(board, cell));
}

function hasAnyMove(board, side) {
  for (let i = 0; i < board.length; i++) {
    if (board[i] === side && legalMovesFor(board, i).length) return true;
  }
  return false;
}

/* ---------------- AI ---------------- */

function cornerDistance(cell, corner) {
  if (inCorner(cell, corner)) return 0;
  const [r, c] = idxToRC(cell);
  const rs = corner.map((x) => Math.floor(x / SIZE));
  const cs = corner.map((x) => x % SIZE);
  const dr = r < Math.min(...rs) ? Math.min(...rs) - r : (r > Math.max(...rs) ? r - Math.max(...rs) : 0);
  const dc = c < Math.min(...cs) ? Math.min(...cs) - c : (c > Math.max(...cs) ? c - Math.max(...cs) : 0);
  return dr + dc;
}

function evaluateBoard(board) {
  let aiDist = 0;
  let aiMax = 0;
  let aiHome = 0;
  let frogDist = 0;
  let frogHome = 0;
  for (let i = 0; i < board.length; i++) {
    const piece = board[i];
    if (piece === 'robot') {
      const d = cornerDistance(i, ROBOT_GOAL);
      aiDist += d;
      aiMax = Math.max(aiMax, d);
      if (d === 0) aiHome++;
    } else if (piece === 'frog') {
      const d = cornerDistance(i, FROG_GOAL);
      frogDist += d;
      if (d === 0) frogHome++;
    }
  }
  // The robot wants its pieces deep in the corner and the frogs far away.
  return frogDist * 0.9 - aiDist - aiMax * 1.2 + aiHome * 2 - frogHome * 1.5;
}

function allMoves(board, side) {
  const moves = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== side) continue;
    for (const mv of legalMovesFor(board, i)) moves.push({ from: i, to: mv.to, type: mv.type });
    for (const chain of jumpDestinations(board, i)) {
      moves.push({ from: i, to: chain.to, type: 'jump', path: chain.path, jumps: chain.jumps });
    }
  }
  return moves;
}

function applyMove(board, mv, side) {
  const next = board.slice();
  next[mv.from] = null;
  next[mv.to] = side;
  return next;
}

function chooseAiMove() {
  const moves = allMoves(state.board, 'robot');
  if (!moves.length) return null;
  const cfg = DIFFS[state.diff];
  const scored = moves.map((mv) => {
    const next = applyMove(state.board, mv, 'robot');
    return { mv, score: evaluateBoard(next) };
  });
  scored.sort((a, b) => b.score - a.score);
  if (cfg.noise > 0 && Math.random() < cfg.noise) {
    const pool = scored.slice(0, Math.min(6, scored.length));
    return pool[randInt(0, pool.length - 1)].mv;
  }
  if (state.diff === 'hard') {
    // One-ply sanity check: never walk into a position where the frogs can
    // make a huge jump in progress.
    let best = scored[0];
    for (const cand of scored.slice(0, 6)) {
      const next = applyMove(state.board, cand.mv, 'robot');
      let frogGain = 0;
      for (let i = 0; i < next.length; i++) {
        if (next[i] !== 'frog') continue;
        const base = cornerDistance(i, FROG_GOAL);
        for (const chain of jumpDestinations(next, i, 2)) {
          frogGain = Math.max(frogGain, base - cornerDistance(chain.to, FROG_GOAL));
        }
      }
      const adjusted = cand.score - frogGain * 0.8;
      if (adjusted > best.score) best = { ...cand, score: adjusted };
    }
    return best.mv;
  }
  return scored[0].mv;
}

/* ---------------- rendering ---------------- */

function ensureBoard() {
  boardEl = $('#board');
  if (!boardEl) return;
  if (!cells.length) {
    for (let i = 0; i < SIZE * SIZE; i++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'hcell';
      cell.dataset.cell = String(i);
      cell.setAttribute('aria-label', 'Halma square ' + (i + 1));
      boardEl.appendChild(cell);
      cells.push(cell);
    }
    boardEl.addEventListener('click', onBoardClick);
  }
}

function render() {
  if (!boardEl) return;
  const highlights = computeHighlights();
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const piece = state.board[i];
    cell.className = 'hcell';
    if (inCorner(i, FROG_GOAL)) cell.classList.add('goal-frog');
    if (inCorner(i, ROBOT_GOAL)) cell.classList.add('goal-robot');
    if (highlights.has(i)) cell.classList.add('move-' + highlights.get(i));
    if (state.selected === i) cell.classList.add('selected');
    cell.innerHTML = '';
    if (piece) {
      const sprite = document.createElement('span');
      sprite.className = 'piece ' + piece + (state.winner && inCorner(i, piece === 'frog' ? FROG_GOAL : ROBOT_GOAL) ? ' home' : '');
      sprite.textContent = piece === 'frog' ? '🐸' : '🤖';
      cell.appendChild(sprite);
    }
  }
  document.body.classList.toggle('ai-thinking', state.turn === 'robot' && !state.winner);
}

function computeHighlights() {
  const map = new Map();
  if (!state || state.turn !== 'frog' || state.winner || state.selected === null) return map;
  for (const mv of legalMovesFor(state.board, state.selected)) {
    map.set(mv.to, mv.type === 'step' ? 'step' : 'jump');
  }
  return map;
}

function updateStats() {
  const home = state.board.filter((p, i) => p === 'frog' && inCorner(i, FROG_GOAL)).length;
  $('#turns').textContent = String(state.turns);
  $('#best').textContent = state.best === null ? '—' : String(state.best);
  $('#home').textContent = home + '/9';
}

/* ---------------- interaction ---------------- */

function onBoardClick(event) {
  if (!state || state.winner || state.busy || state.turn !== 'frog') return;
  const target = event.target.closest ? event.target.closest('.hcell') : null;
  if (!target) return;
  const cell = Number(target.dataset.cell);

  if (state.selected !== null && cell === state.selected) {
    // Clicking the hopping frog again stops a chain early.
    if (state.chain > 0) endFrogTurn();
    else { state.selected = null; render(); }
    return;
  }

  const highlights = computeHighlights();
  if (highlights.has(cell)) {
    const type = highlights.get(cell);
    if (type === 'step') {
      movePiece(state.selected, cell);
      state.chain = 0;
      endFrogTurn();
      return;
    }
    // Jump: keep chaining while more jumps remain.
    movePiece(state.selected, cell);
    state.chain++;
    if (jumpMoves(state.board, cell).length) {
      state.selected = cell;
      render();
    } else {
      endFrogTurn();
    }
    return;
  }

  if (state.board[cell] === 'frog') {
    state.selected = cell;
    state.chain = 0;
    render();
    return;
  }
  state.selected = null;
  render();
}

function movePiece(from, to) {
  state.board[to] = state.board[from];
  state.board[from] = null;
  const cell = cells[to];
  if (cell) {
    cell.classList.add('hop');
    setTimeout(() => cell.classList.remove('hop'), 420);
  }
  render();
}

function endFrogTurn() {
  state.selected = null;
  state.chain = 0;
  state.turns++;
  updateStats();
  if (checkWin('frog')) return;
  state.turn = 'robot';
  render();
  const token = ++moveToken;
  setTimeout(() => robotTurn(token), 460);
}

/* ---------------- robot turn ---------------- */

function robotTurn(token) {
  if (!state || token !== moveToken || state.winner) return;
  const mv = chooseAiMove();
  if (!mv) {
    state.turn = 'frog';
    render();
    return;
  }
  const path = mv.path && mv.path.length ? [mv.from].concat(mv.path) : [mv.from, mv.to];
  animateRobot(path, 0, token);
}

function animateRobot(path, step, token) {
  if (!state || token !== moveToken || state.winner) return;
  if (step >= path.length - 1) {
    state.turn = 'frog';
    if (checkWin('robot')) return;
    render();
    updateStats();
    return;
  }
  const from = path[step];
  const to = path[step + 1];
  movePiece(from, to);
  const cell = cells[to];
  if (cell) {
    cell.classList.add('hop-robot');
    setTimeout(() => cell.classList.remove('hop-robot'), 260);
  }
  setTimeout(() => animateRobot(path, step + 1, token), AI_DELAY);
}

/* ---------------- win / reset ---------------- */

function checkWin(side) {
  if (side === 'frog') {
    const ok = state.board.every((p, i) => (p === 'frog' ? inCorner(i, FROG_GOAL) : true)) &&
      state.board.filter((p) => p === 'frog').length === 9;
    if (ok) {
      state.winner = 'frog';
      const isRecord = state.best === null || state.turns < state.best;
      if (isRecord) {
        state.best = state.turns;
        localStorage.setItem(BEST_KEY, String(state.turns));
      }
      state.busy = true;
      render();
      updateStats();
      burstConfetti();
      showModal('🎉 Frogs Win!', 'All nine frogs made it home in ' + state.turns +
        ' turns' + (isRecord ? ' — a new record!' : '!') + ' Want to try a faster route?', 'Play Again', () => init(state.diff));
      return true;
    }
  }
  if (side === 'robot') {
    const robots = state.board.filter((p) => p === 'robot');
    if (robots.length === 9 && state.board.every((p, i) => (p === 'robot' ? inCorner(i, ROBOT_GOAL) : true))) {
      state.winner = 'robot';
      state.busy = true;
      render();
      showModal('🤖 The Robots Win', 'The robots got all their pieces home first. Try hopping more — chains are much faster than walking!', 'Try Again', () => init(state.diff));
      return true;
    }
  }
  return false;
}

function init(diff) {
  moveToken++;
  state = {
    diff: DIFFS[diff] ? diff : 'easy',
    board: makeBoard(),
    selected: null,
    chain: 0,
    turn: 'frog',
    turns: 0,
    best: readBest(),
    busy: false,
    winner: null
  };
  hideModal();
  ensureBoard();
  render();
  updateStats();
}

/* ---------------- boot ---------------- */

initGameFrame({
  title: 'Halma',
  emoji: '🐸',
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
