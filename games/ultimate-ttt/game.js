'use strict';

/* Ultimate Tic-Tac-Toe — win small boards, then win the big board. */

const HUMAN = 'X';
const AI = 'O';
const BEST_KEY = 'best-ultimate-ttt';
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];
const DIFFS = {
  easy: { depth: 1, noise: 0.55 },
  medium: { depth: 2, noise: 0.18 },
  hard: { depth: 3, noise: 0 }
};

let state = null;

function emptyBoard() {
  return [null, null, null, null, null, null, null, null, null];
}

function cloneCells(cells) {
  return cells.slice();
}

function boardOf(index) {
  return Math.floor(index / 9);
}

function isEmptyBoard(board) {
  return board.every((c) => c === null);
}

function lineWinner(board) {
  for (const line of LINES) {
    const a = board[line[0]];
    if (a && a === board[line[1]] && a === board[line[2]]) return a;
  }
  return null;
}

function isFullBoard(board) {
  return board.every((c) => c !== null);
}

function activeBoardFrom(index) {
  return index % 9;
}

function legalMoves(s) {
  const moves = [];
  for (let i = 0; i < 81; i++) {
    if (s.cells[i]) continue;
    const b = boardOf(i);
    if (s.boards[b]) continue;
    if (s.active !== null && b !== s.active) continue;
    moves.push(i);
  }
  return moves;
}

function applyMove(s, index, mark) {
  if (s.over || s.cells[index]) return null;
  const b = boardOf(index);
  if (s.boards[b]) return null;
  if (s.active !== null && b !== s.active) return null;

  const next = {
    cells: cloneCells(s.cells),
    boards: s.boards.slice(),
    active: s.active,
    winner: s.winner,
    over: s.over
  };
  next.cells[index] = mark;

  const small = next.cells.slice(b * 9, b * 9 + 9);
  const w = lineWinner(small);
  if (w) next.boards[b] = w;
  else if (isFullBoard(small)) next.boards[b] = 'D';

  const macroWinner = lineWinner(next.boards.map((x) => (x === 'D' ? null : x)));
  if (macroWinner) {
    next.winner = macroWinner;
    next.over = true;
    next.active = null;
  } else if (next.boards.every((x) => x)) {
    next.winner = 'D';
    next.over = true;
    next.active = null;
  } else {
    const target = activeBoardFrom(index);
    next.active = next.boards[target] ? null : target;
  }
  return next;
}

/* ---------- AI ---------- */

function lineScore(board, mark) {
  let score = 0;
  for (const line of LINES) {
    let mine = 0;
    let theirs = 0;
    let empty = 0;
    for (const i of line) {
      if (board[i] === mark) mine++;
      else if (board[i] === null) empty++;
      else theirs++;
    }
    if (theirs === 0 && mine > 0) score += mine === 2 ? 12 : 3;
  }
  return score;
}

function evaluateForAI(s) {
  if (s.over) {
    if (s.winner === AI) return 100000;
    if (s.winner === HUMAN) return -100000;
    return 0;
  }
  let score = 0;
  for (let b = 0; b < 9; b++) {
    const mark = s.boards[b];
    if (mark === AI) score += 130;
    else if (mark === HUMAN) score -= 130;
    else if (mark !== 'D') {
      const small = s.cells.slice(b * 9, b * 9 + 9);
      score += lineScore(small, AI) * 0.8;
      score -= lineScore(small, HUMAN) * 0.9;
      if (s.cells[b * 9 + 4] === AI) score += 3;
      if (s.cells[b * 9 + 4] === HUMAN) score -= 3;
    }
  }
  const macro = s.boards.map((x) => (x === 'D' ? null : x));
  score += lineScore(macro, AI) * 28;
  score -= lineScore(macro, HUMAN) * 32;
  if (s.active !== null) {
    const small = s.cells.slice(s.active * 9, s.active * 9 + 9);
    score += lineScore(small, AI) * 0.6 - lineScore(small, HUMAN) * 0.7;
  }
  return score;
}

function orderedMoves(s) {
  const moves = legalMoves(s);
  moves.sort((a, b) => {
    const centerBonus = (idx) => (idx % 9 === 4 ? 2 : 0);
    return centerBonus(b) - centerBonus(a);
  });
  return moves;
}

function minimax(s, depth, alpha, beta, maximizing) {
  if (depth === 0 || s.over) return evaluateForAI(s);
  const moves = orderedMoves(s);
  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      const next = applyMove(s, m, AI);
      if (!next) continue;
      best = Math.max(best, minimax(next, depth - 1, alpha, beta, false));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    const next = applyMove(s, m, HUMAN);
    if (!next) continue;
    best = Math.min(best, minimax(next, depth - 1, alpha, beta, true));
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

function chooseAiMove(s) {
  const moves = orderedMoves(s);
  if (!moves.length) return null;
  const cfg = DIFFS[state.diff] || DIFFS.medium;
  if (cfg.noise > 0 && Math.random() < cfg.noise) {
    return moves[randInt(0, moves.length - 1)];
  }
  let bestScore = -Infinity;
  let bestMove = moves[0];
  for (const m of moves) {
    const next = applyMove(s, m, AI);
    const score = minimax(next, cfg.depth, -Infinity, Infinity, false);
    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }
  return bestMove;
}

/* ---------- rendering ---------- */

function markHTML(mark) {
  if (mark === 'X') return '<span class="utt-mark utt-x">✕</span>';
  if (mark === 'O') return '<span class="utt-mark utt-o">◯</span>';
  if (mark === 'D') return '<span class="utt-mark utt-d">–</span>';
  return '';
}

function boardHTML(b) {
  let html = '<div class="utt-board" data-board="' + b + '">';
  for (let c = 0; c < 9; c++) {
    const idx = b * 9 + c;
    html += '<button type="button" class="utt-cell" data-index="' + idx + '" aria-label="Square ' + (idx + 1) + '">' +
      '<span class="utt-cell-mark">' + markHTML(state.cells[idx]) + '</span></button>';
  }
  html += '<div class="utt-board-result">' + markHTML(state.boards[b]) + '</div></div>';
  return html;
}

function render() {
  const wrap = $('#boards');
  let html = '';
  for (let b = 0; b < 9; b++) html += boardHTML(b);
  wrap.innerHTML = html;
  Array.prototype.forEach.call(wrap.querySelectorAll('.utt-cell'), (btn) => {
    btn.addEventListener('click', () => onCellClick(Number(btn.dataset.index)));
    const idx = Number(btn.dataset.index);
    const playable = !state.over && state.turn === HUMAN && !state.cells[idx] && !state.boards[boardOf(idx)] &&
      (state.active === null || boardOf(idx) === state.active);
    btn.disabled = !playable;
    if (playable) btn.classList.add('playable');
  });
  Array.prototype.forEach.call(wrap.querySelectorAll('.utt-board'), (el) => {
    const b = Number(el.dataset.board);
    el.classList.toggle('active', state.active === b && !state.boards[b] && !state.over);
    el.classList.toggle('finished', Boolean(state.boards[b]));
    el.classList.toggle('won-x', state.boards[b] === 'X');
    el.classList.toggle('won-o', state.boards[b] === 'O');
  });
  $('#wins').textContent = String(state.wins);
  $('#best').textContent = state.best === null ? '—' : String(state.best);
  const turn = $('#turn-text');
  if (state.over) {
    turn.textContent = state.winner === 'D' ? "It's a draw — the board is full!" :
      state.winner === HUMAN ? 'You won the big board! 🎉' : 'Robot won this time — try again!';
  } else if (state.turn === AI) {
    turn.textContent = 'Robot is thinking…';
  } else if (state.active === null) {
    turn.textContent = 'Your turn — play anywhere!';
  } else {
    turn.textContent = 'Your turn — play in board ' + (state.active + 1) + '!';
  }
  document.body.classList.toggle('ai-thinking', state.turn === AI && !state.over);
}

/* ---------- game flow ---------- */

function onCellClick(index) {
  if (state.over || state.turn !== HUMAN) return;
  playMove(index);
}

function playMove(index) {
  const next = applyMove(state, index, state.turn);
  if (!next) return;
  if (state.turn === AI) {
    state.aiTimer = null;
  }
  state.cells = next.cells;
  state.boards = next.boards;
  state.active = next.active;
  state.winner = next.winner;
  state.over = next.over;
  state.turn = state.over ? state.turn : (state.turn === HUMAN ? AI : HUMAN);
  render();
  if (state.over) {
    finishGame();
    return;
  }
  if (state.turn === AI) {
    state.aiTimer = setTimeout(aiTurn, 380);
  }
}

function aiTurn() {
  state.aiTimer = null;
  if (!state || state.over || state.turn !== AI) return;
  const move = chooseAiMove(state);
  if (move === null) return;
  playMove(move);
}

function finishGame() {
  clearTimeout(state.aiTimer);
  state.aiTimer = null;
  if (state.winner === HUMAN) {
    state.wins++;
    state.streak++;
    if (state.best === null || state.streak > state.best) {
      state.best = state.streak;
      localStorage.setItem(BEST_KEY, String(state.best));
    }
    burstConfetti();
    showModal('🎉 You win!', 'Three boards in a row — the big board is yours. Streak: ' + state.streak + '!', 'Play Again', () => init(state.diff));
  } else if (state.winner === AI) {
    state.streak = 0;
    showModal('🤖 Robot wins!', "The robot claimed three small boards in a row. Watch out for forks next time!", 'Try Again', () => init(state.diff));
  } else {
    state.streak = 0;
    showModal('🤝 Draw!', 'Every board filled up — nobody claimed three in a row. Close one!', 'Play Again', () => init(state.diff));
  }
  render();
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  state = {
    diff: key,
    cells: new Array(81).fill(null),
    boards: new Array(9).fill(null),
    active: null,
    turn: HUMAN,
    winner: null,
    over: false,
    aiTimer: null,
    wins: 0,
    streak: 0,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null
  };
  hideModal();
  render();
}

initGameFrame({
  title: 'Ultimate Tic-Tac-Toe',
  difficulties: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) init(state.diff); }
});

init('easy');
