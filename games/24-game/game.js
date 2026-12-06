'use strict';

/* 24 Game — merge four number cards with + − × ÷ until one card equals 24. */

const DIFFS = {
  easy: { max: 9, tries: 600 },
  medium: { max: 10, tries: 900 },
  hard: { max: 13, tries: 1400 }
};
const BEST_KEY = 'best-24-game';
const OPS = ['+', '−', '×', '÷'];

let state = null;

/* ---------- exact fractions ---------- */

function gcd(a, b) {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a || 1;
}

function frac(n, d) {
  if (d === 0) return null;
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}

function applyOp(a, b, op) {
  if (op === '+') return frac(a.n * b.d + b.n * a.d, a.d * b.d);
  if (op === '−') return frac(a.n * b.d - b.n * a.d, a.d * b.d);
  if (op === '×') return frac(a.n * b.n, a.d * b.d);
  if (op === '÷') return b.n === 0 ? null : frac(a.n * b.d, a.d * b.n);
  return null;
}

function valueOf(card) {
  return card.n / card.d;
}

function showFraction(card) {
  if (card.d === 1) return String(card.n);
  return card.n + '/' + card.d;
}

/* ---------- solver ---------- */

function solveValues(cards) {
  if (cards.length === 1) {
    return cards[0].n === 24 && cards[0].d === 1 ? [] : null;
  }
  for (let i = 0; i < cards.length; i++) {
    for (let j = 0; j < cards.length; j++) {
      if (i === j) continue;
      for (const op of OPS) {
        const result = applyOp(cards[i], cards[j], op);
        if (!result) continue;
        const rest = cards.filter((_, k) => k !== i && k !== j);
        rest.push(result);
        const sub = solveValues(rest);
        if (sub) return [{ i, j, op, result }].concat(sub);
      }
    }
  }
  return null;
}

function solve(cards) {
  return solveValues(cards.map((c) => ({ n: c, d: 1 })));
}

function makePuzzle(max) {
  for (let attempt = 0; attempt < 250; attempt++) {
    const nums = [];
    for (let i = 0; i < 4; i++) nums.push(randInt(1, max));
    const solution = solve(nums);
    if (solution && new Set(nums).size >= 2) {
      return { nums, solution };
    }
  }
  return { nums: [6, 6, 6, 6], solution: solve([6, 6, 6, 6]) };
}

/* ---------- rendering ---------- */

function makeCard(card, index) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tf-card';
  btn.dataset.index = String(index);
  btn.addEventListener('click', () => clickCard(index));
  const value = document.createElement('span');
  value.className = 'tf-value';
  if (card.d === 1) {
    value.textContent = String(card.n);
  } else {
    value.classList.add('fraction');
    const top = document.createElement('span');
    top.className = 'tf-num';
    top.textContent = String(card.n);
    const line = document.createElement('span');
    line.className = 'tf-bar';
    const bottom = document.createElement('span');
    bottom.className = 'tf-den';
    bottom.textContent = String(card.d);
    value.appendChild(top);
    value.appendChild(line);
    value.appendChild(bottom);
  }
  btn.appendChild(value);
  if (state.selected === index) btn.classList.add('selected');
  if (state.hint === index) btn.classList.add('hinted');
  return btn;
}

function renderCards() {
  const wrap = $('#cards');
  wrap.innerHTML = '';
  state.cards.forEach((card, i) => wrap.appendChild(makeCard(card, i)));
  wrap.style.setProperty('--count', String(state.cards.length));
  renderOps();
}

function renderOps() {
  const wrap = $('#ops');
  Array.prototype.forEach.call(wrap.children, (btn) => {
    const active = btn.dataset.op === state.op;
    btn.classList.toggle('selected', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = state.cards.length < 2;
  });
}

function updateStats() {
  $('#streak').textContent = String(state.streak);
  $('#best').textContent = state.best === null ? '—' : String(state.best);
}

/* ---------- interaction ---------- */

function clickCard(index) {
  if (state.over) return;
  state.hint = null;
  if (state.selected === null) {
    state.selected = index;
    renderCards();
    $('#message').textContent = 'Card selected! Now choose an operator.';
    return;
  }
  if (state.selected === index) {
    state.selected = null;
    renderCards();
    $('#message').textContent = 'Selection cleared. Pick a card to start again.';
    return;
  }
  if (!state.op) {
    state.selected = index;
    renderCards();
    $('#message').textContent = 'Choose + − × ÷ first, then pick the second card.';
    return;
  }
  combine(state.selected, index, state.op);
}

function clickOp(op) {
  if (state.over) return;
  if (state.selected === null) {
    $('#message').textContent = 'Pick a card first, then choose an operator!';
    return;
  }
  state.op = op;
  state.hint = null;
  renderOps();
  $('#message').textContent = 'Now pick the second card to ' + op + ' them.';
}

function combine(i, j, op) {
  const a = state.cards[i];
  const b = state.cards[j];
  const result = applyOp(a, b, op);
  if (!result) {
    $('#message').textContent = 'Oops — you cannot divide by zero!';
    return;
  }
  state.history.push(snapshot());
  const order = [i, j].sort((x, y) => x - y);
  const rest = state.cards.filter((_, k) => k !== i && k !== j);
  const insertAt = Math.min(order[0], rest.length);
  rest.splice(insertAt, 0, result);
  state.cards = rest;
  state.selected = null;
  state.op = null;
  state.hint = null;
  state.moves++;
  renderCards();
  $('#message').textContent = showFraction(a) + ' ' + op + ' ' + showFraction(b) + ' = ' + showFraction(result) + '.';

  if (state.cards.length === 1) {
    if (Math.abs(valueOf(state.cards[0]) - 24) < 1e-9) winPuzzle();
    else deadEnd();
  }
}

function snapshot() {
  return {
    cards: state.cards.map((c) => ({ n: c.n, d: c.d })),
    selected: state.selected,
    op: state.op,
    moves: state.moves
  };
}

function undo() {
  if (state.over || !state.history.length) return;
  const prev = state.history.pop();
  state.cards = prev.cards;
  state.selected = prev.selected;
  state.op = prev.op;
  state.moves = prev.moves;
  state.hint = null;
  renderCards();
  $('#message').textContent = 'Undone — give it another go!';
}

function hint() {
  if (state.over) return;
  const cards = state.cards;
  if (cards.length === 1) return;
  const solution = solveValues(cards);
  if (!solution) {
    $('#message').textContent = 'No solution from here — try Undo and reorder your moves.';
    return;
  }
  const step = solution[0];
  const i = cards.indexOf(cards[step.i]);
  const j = cards.indexOf(cards[step.j]);
  state.hint = i;
  state.selected = j;
  state.op = step.op;
  renderCards();
  const a = cards[step.i];
  const b = cards[step.j];
  $('#message').textContent = 'Hint: ' + showFraction(a) + ' ' + step.op + ' ' + showFraction(b) + ' = ' + showFraction(step.result);
}

function winPuzzle() {
  state.over = true;
  state.streak++;
  if (state.best === null || state.streak > state.best) {
    state.best = state.streak;
    localStorage.setItem(BEST_KEY, String(state.streak));
  }
  updateStats();
  renderCards();
  burstConfetti();
  showModal('🎉 Twenty-four!', 'You made 24 using all four numbers. Current streak: ' + state.streak + '. Ready for a fresh set?', 'Next Puzzle', () => nextPuzzle());
}

function deadEnd() {
  showModal('🤔 Not quite 24', 'Your final card is ' + showFraction(state.cards[0]) + '. Use Undo to rewind your last move and try a different combination!', 'Keep Trying', () => {
    hideModal();
    undo();
  });
}

function nextPuzzle() {
  state.cards = state.puzzle.nums.map((n) => ({ n, d: 1 }));
  state.solution = state.puzzle.solution;
  state.history = [];
  state.selected = null;
  state.op = null;
  state.hint = null;
  state.moves = 0;
  state.over = false;
  hideModal();
  renderCards();
  updateStats();
  $('#message').textContent = 'New numbers — make 24!';
}

function newPuzzle() {
  state.puzzle = makePuzzle(DIFFS[state.diff].max);
  nextPuzzle();
}

function init(diff) {
  const key = DIFFS[diff] ? diff : 'easy';
  const bestRaw = parseInt(localStorage.getItem(BEST_KEY), 10);
  state = {
    diff: key,
    puzzle: makePuzzle(DIFFS[key].max),
    cards: [],
    solution: null,
    history: [],
    selected: null,
    op: null,
    hint: null,
    moves: 0,
    over: false,
    streak: 0,
    best: Number.isFinite(bestRaw) && bestRaw > 0 ? bestRaw : null
  };
  nextPuzzle();
}

initGameFrame({
  title: '24 Game',
  difficulties: [
    { value: 'easy', label: 'Easy · 1–9' },
    { value: 'medium', label: 'Medium · 1–10' },
    { value: 'hard', label: 'Hard · 1–13' }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (d) => init(d),
  onRestart: () => { if (state) { state.streak = 0; newPuzzle(); } }
});

$('#undo-btn').addEventListener('click', undo);
$('#hint-btn').addEventListener('click', hint);
$('#new-btn').addEventListener('click', () => { if (state) newPuzzle(); });
Array.prototype.forEach.call($('#ops').children, (btn) => {
  btn.addEventListener('click', () => clickOp(btn.dataset.op));
});

init('easy');
