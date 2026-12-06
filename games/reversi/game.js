'use strict';

/* Reversi (Othello) — trap the computer's discs between two of yours and flip them. */

const SIZE = 8;
const PLAYER = 'B';
const AI = 'W';
const BEST_KEY = 'best-reversi';

const DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1]
];

const WEIGHTS = [
  100, -18, 12, 8, 8, 12, -18, 100,
  -18, -24, -4, -3, -3, -4, -24, -18,
  12, -4, 6, 2, 2, 6, -4, 12,
  8, -3, 2, 1, 1, 2, -3, 8,
  8, -3, 2, 1, 1, 2, -3, 8,
  12, -4, 6, 2, 2, 6, -4, 12,
  -18, -24, -4, -3, -3, -4, -24, -18,
  100, -18, 12, 8, 8, 12, -18, 100
];

const DIFFS = {
  easy: { depth: 0, noise: 26, delay: 420 },
  medium: { depth: 2, noise: 8, delay: 500 },
  hard: { depth: 3, noise: 0, delay: 560 }
};

let state = null;
let cells = [];
let aiTimer = null;

function opponent(color) {
  return color === PLAYER ? AI : PLAYER;
}

function newBoard() {
  const board = new Array(64).fill(null);
  board[3 * SIZE + 3] = AI;
  board[4 * SIZE + 4] = AI;
  board[3 * SIZE + 4] = PLAYER;
  board[4 * SIZE + 3] = PLAYER;
  return board;
}

function inside(r, c) {
  return r >= 0 && c >= 0 && r < SIZE && c < SIZE;
}

function flipsFor(board, index, color) {
  if (board[index]) return [];
  const row = Math.floor(index / SIZE);
  const col = index % SIZE;
  const other = opponent(color);
  const flips = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = row + dr;
    let c = col + dc;
    while (inside(r, c) && board[r * SIZE + c] === other) {
      line.push(r * SIZE + c);
      r += dr;
      c += dc;
    }
    if (line.length && inside(r, c) && board[r * SIZE + c] === color) flips.push(...line);
  }
  return flips;
}

function legalMoves(board, color) {
  const moves = [];
  for (let i = 0; i < 64; i++) {
    if (board[i]) continue;
    const flips = flipsFor(board, i, color);
    if (flips.length) moves.push({ index: i, flips });
  }
  return moves;
}

function applyMove(board, index, color) {
  const next = board.slice();
  next[index] = color;
  flipsFor(board, index, color).forEach((i) => { next[i] = color; });
  return next;
}

function discs(board) {
  let player = 0;
  let cpu = 0;
  board.forEach((cell) => {
    if (cell === PLAYER) player++;
    else if (cell === AI) cpu++;
  });
  return { player, cpu, empty: 64 - player - cpu };
}

function evalFor(board, color) {
  const other = opponent(color);
  let score = 0;
  for (let i = 0; i < 64; i++) {
    if (board[i] === color) score += WEIGHTS[i];
    else if (board[i] === other) score -= WEIGHTS[i];
  }
  score += (legalMoves(board, color).length - legalMoves(board, other).length) * 7;
  const count = discs(board);
  score += color === AI ? (count.cpu - count.player) * 2 : (count.player - count.cpu) * 2;
  return score;
}

function finalScore(board, color) {
  const count = discs(board);
  const diff = color === AI ? count.cpu - count.player : count.player - count.cpu;
  return diff * 100 + (diff > 0 ? 64 - count.empty : 0);
}

function negamax(board, color, depth, alpha, beta) {
  const moves = legalMoves(board, color);
  if (!moves.length) {
    if (!legalMoves(board, opponent(color)).length) return finalScore(board, color);
    return -negamax(board, opponent(color), depth, -beta, -alpha);
  }
  if (depth <= 0) return evalFor(board, color);
  let best = -Infinity;
  for (const move of moves) {
    const value = -negamax(applyMove(board, move.index, color), opponent(color), depth - 1, -beta, -alpha);
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function chooseAiMove(board, key) {
  const cfg = DIFFS[key] || DIFFS.medium;
  const moves = legalMoves(board, AI);
  if (!moves.length) return null;
  let bestMoves = [];
  let best = -Infinity;
  for (const move of moves) {
    const next = applyMove(board, move.index, AI);
    let value = -negamax(next, PLAYER, cfg.depth, -Infinity, Infinity);
    value += (Math.random() - 0.5) * cfg.noise;
    if (value > best + 0.001) {
      best = value;
      bestMoves = [move];
    } else if (Math.abs(value - best) <= 0.001) {
      bestMoves.push(move);
    }
  }
  return bestMoves[randInt(0, bestMoves.length - 1)];
}

function buildBoard() {
  const boardEl = $('#board');
  boardEl.innerHTML = '';
  cells = [];
  for (let i = 0; i < 64; i++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'rv-cell';
    cell.dataset.index = String(i);
    cell.setAttribute('aria-label', 'Square ' + (i + 1));
    cell.innerHTML = '<span class="rv-disc"></span><span class="rv-legal"></span>';
    boardEl.appendChild(cell);
    cells.push(cell);
  }
}

function updateStats() {
  if (!state) return;
  const count = discs(state.board);
  $('#your-discs').textContent = String(count.player);
  $('#cpu-discs').textContent = String(count.cpu);
  $('#best').textContent = state.best == null ? '—' : state.best + ' discs';
}

function setMessage(text) {
  $('#message').textContent = text;
}

function render(flipped, lastIndex) {
  const moveSet = new Set(state.turn === 'player' && !state.over
    ? legalMoves(state.board, PLAYER).map((m) => m.index)
    : []);
  const flipSet = new Set(flipped || []);
  for (let i = 0; i < 64; i++) {
    const cell = cells[i];
    const disc = cell.firstChild;
    const value = state.board[i];
    disc.className = 'rv-disc' + (value === PLAYER ? ' dark' : value === AI ? ' light' : '');
    cell.classList.toggle('legal', moveSet.has(i));
    cell.classList.toggle('last', i === lastIndex);
    cell.classList.toggle('flip', flipSet.has(i));
    cell.classList.toggle('thinking', state.turn === 'ai');
  }
  updateStats();
}

function finish() {
  state.over = true;
  render();
  const count = discs(state.board);
  const playerWon = count.player > count.cpu;
  const draw = count.player === count.cpu;
  if (playerWon) {
    const best = state.best == null || count.player > state.best ? count.player : state.best;
    state.best = best;
    localStorage.setItem(BEST_KEY, String(best));
    updateStats();
    burstConfetti();
  }
  const title = draw ? '🤝 It’s a draw!' : playerWon ? '🎉 You win!' : '🤖 Computer wins!';
  const text = `You: ${count.player} discs · Computer: ${count.cpu} discs.`;
  setMessage(draw ? 'A perfectly even board!' : playerWon ? 'Great flipping — the board is yours!' : 'Close one! Try again to flip it around.');
  showModal(title, text, 'Play Again', () => init(state.diff));
}

function aiTurn() {
  if (!state || state.over || state.turn !== 'ai') return;
  const move = chooseAiMove(state.board, state.diff);
  if (!move) {
    if (legalMoves(state.board, PLAYER).length) {
      state.turn = 'player';
      render();
      setMessage('The computer passes — your turn!');
    } else {
      finish();
    }
    return;
  }
  const flipped = move.flips;
  state.board = applyMove(state.board, move.index, AI);
  state.lastMove = move.index;
  render(flipped, move.index);
  if (discs(state.board).empty === 0) { finish(); return; }
  state.turn = 'player';
  if (legalMoves(state.board, PLAYER).length) {
    render();
    setMessage('Your turn — you play black.');
    return;
  }
  if (legalMoves(state.board, AI).length) {
    setMessage('No moves for you — computer plays again.');
    state.turn = 'ai';
    render();
    clearTimeout(aiTimer);
    aiTimer = setTimeout(aiTurn, 650);
  } else {
    finish();
  }
}

function humanMove(index) {
  if (!state || state.over || state.turn !== 'player') return;
  const legal = legalMoves(state.board, PLAYER).find((m) => m.index === index);
  if (!legal) {
    const cell = cells[index];
    if (cell) {
      cell.classList.add('shake');
      setTimeout(() => cell.classList.remove('shake'), 380);
    }
    return;
  }
  state.board = applyMove(state.board, index, PLAYER);
  state.lastMove = index;
  state.turn = 'ai';
  render(legal.flips, index);
  if (discs(state.board).empty === 0) { finish(); return; }
  if (!legalMoves(state.board, AI).length) {
    setMessage('The computer has no moves — your turn again!');
    state.turn = 'player';
    render();
    return;
  }
  setMessage('Computer is thinking…');
  clearTimeout(aiTimer);
  aiTimer = setTimeout(aiTurn, DIFFS[state.diff].delay);
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  clearTimeout(aiTimer);
  state = {
    diff: key,
    board: newBoard(),
    turn: 'player',
    lastMove: -1,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null,
    over: false
  };
  hideModal();
  buildBoard();
  render();
  setMessage('Your turn — you play black.');
}

$('#board').addEventListener('click', (event) => {
  const cell = event.target.closest('.rv-cell');
  if (!cell) return;
  humanMove(Number(cell.dataset.index));
});

initGameFrame({
  title: 'Reversi',
  emoji: '⚫',
  difficulties: [
    { value: 'easy', label: 'Easy · friendly computer' },
    { value: 'medium', label: 'Medium · clever computer' },
    { value: 'hard', label: 'Hard · sharp computer' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

init('easy');
