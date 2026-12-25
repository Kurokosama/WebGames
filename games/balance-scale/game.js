'use strict';

const BEST_KEY = 'best-balance-scale';
const RIGHT_CAP = 12;       // most fruit the right pan can hold at once
const MAX_STREAK_BONUS = 3; // extra points a hot streak can add per round

// Every fruit has a known weight, shown as a number label on its chip.
const FRUITS = {
  apple: { emoji: '🍎', weight: 2, name: 'apple' },
  banana: { emoji: '🍌', weight: 3, name: 'banana' },
  grapes: { emoji: '🍇', weight: 4, name: 'grapes' },
  melon: { emoji: '🍉', weight: 5, name: 'watermelon' },
  pineapple: { emoji: '🍍', weight: 6, name: 'pineapple' },
  pear: { emoji: '🍐', weight: 5, name: 'pear' },
  kiwi: { emoji: '🥝', weight: 7, name: 'kiwi' }
};

// easy: 6 rounds, 2 fruit types, 1-2 fruits on the left pan
// medium: 8 rounds, 5 fruit types, 1-2 fruits on the left pan
// hard: 8 rounds, 7 fruit types, 2-3 fruits on the left pan
const DIFFS = {
  easy: { rounds: 6, minItems: 1, maxItems: 2, fruits: ['apple', 'banana'] },
  medium: { rounds: 8, minItems: 1, maxItems: 2, fruits: ['apple', 'banana', 'grapes', 'melon', 'pineapple'] },
  hard: { rounds: 8, minItems: 2, maxItems: 3, fruits: ['apple', 'banana', 'grapes', 'melon', 'pineapple', 'pear', 'kiwi'] }
};

let state = null;
let timers = [];
let best = readBest();

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    return null;
  }
}

function later(fn, ms) {
  const id = setTimeout(fn, ms);
  timers.push(id);
  return id;
}

function clearTimers() {
  timers.forEach((id) => clearTimeout(id));
  timers = [];
}

function totalOf(list) {
  return list.reduce((sum, id) => sum + FRUITS[id].weight, 0);
}

// Best possible score: every round solved with the largest streak bonus.
function maxScoreFor(rounds) {
  let total = 0;
  for (let i = 0; i < rounds; i++) total += 1 + Math.min(i, MAX_STREAK_BONUS);
  return total;
}

// One clickable fruit chip: emoji face + weight label.
function makeFruit(id, removable) {
  const fruit = FRUITS[id];
  const el = document.createElement(removable ? 'button' : 'span');
  el.className = 'fruit-chip' + (removable ? ' removable' : '');
  if (removable) el.type = 'button';
  el.setAttribute('aria-label', removable
    ? `Remove ${fruit.name}, weight ${fruit.weight}, from the right pan`
    : `${fruit.name}, weight ${fruit.weight}`);
  const face = document.createElement('span');
  face.className = 'fruit-emoji';
  face.textContent = fruit.emoji;
  face.setAttribute('aria-hidden', 'true');
  const wt = document.createElement('span');
  wt.className = 'fruit-weight';
  wt.textContent = String(fruit.weight);
  el.appendChild(face);
  el.appendChild(wt);
  return el;
}

// The shelf shows every fruit type available at this difficulty (unlimited supply).
function buildShelf() {
  const shelf = $('#shelf');
  shelf.innerHTML = '';
  state.cfg.fruits.forEach((id) => {
    const fruit = FRUITS[id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shelf-item';
    btn.setAttribute('aria-label', `Add ${fruit.name}, weight ${fruit.weight}, to the right pan`);
    const face = document.createElement('span');
    face.className = 'fruit-emoji';
    face.textContent = fruit.emoji;
    face.setAttribute('aria-hidden', 'true');
    const wt = document.createElement('span');
    wt.className = 'fruit-weight';
    wt.textContent = String(fruit.weight);
    btn.appendChild(face);
    btn.appendChild(wt);
    btn.addEventListener('click', () => addFruit(id));
    shelf.appendChild(btn);
  });
}

function render() {
  if (!state) return;
  const leftVal = totalOf(state.left);
  const rightVal = totalOf(state.right);
  const diff = rightVal - leftVal; // > 0 right is heavier, < 0 right is lighter

  $('#round').textContent = String(state.round);
  $('#rounds').textContent = String(state.rounds);
  $('#score').textContent = String(state.score);
  $('#streak').textContent = state.streak > 0 ? `${state.streak} 🔥` : '0';
  $('#best').textContent = best === null ? '—' : String(best);
  $('#left-total').textContent = String(leftVal);
  $('#right-total').textContent = String(rightVal);

  const leftPan = $('#left-pan');
  leftPan.innerHTML = '';
  state.left.forEach((id) => leftPan.appendChild(makeFruit(id, false)));

  const rightPan = $('#right-pan');
  rightPan.innerHTML = '';
  if (!state.right.length) {
    const placeholder = document.createElement('span');
    placeholder.className = 'pan-empty';
    placeholder.textContent = 'Tap a fruit below!';
    rightPan.appendChild(placeholder);
  }
  state.right.forEach((id, i) => {
    const chip = makeFruit(id, true);
    chip.addEventListener('click', () => removeFruit(i));
    rightPan.appendChild(chip);
  });

  // Live tilt: the heavier side sinks; balanced pans glow.
  const scale = $('#balance');
  scale.classList.toggle('is-even', diff === 0);
  scale.classList.toggle('is-heavy', diff > 0);
  scale.classList.toggle('is-light', diff < 0);

  const hint = $('#hint');
  hint.textContent = state.hint;
  hint.className = 'hint' + (state.hintKind ? ' ' + state.hintKind : '');

  const doneBtn = $('#done-btn');
  if (doneBtn) doneBtn.disabled = Boolean(state.locked || state.over);
}

function startRound() {
  const cfg = state.cfg;
  const count = randInt(cfg.minItems, cfg.maxItems);
  const left = [];
  for (let i = 0; i < count; i++) left.push(pick(cfg.fruits));
  state.left = left;
  state.right = [];
  state.target = totalOf(left);
  state.locked = false;
  resetHint();
  render();
}

// Neutral prompt shown between changes: nudges the child to level the pans.
function resetHint() {
  state.hint = totalOf(state.right) === totalOf(state.left)
    ? 'Looks level! Press Done to check. ⚖️'
    : 'Add fruit to the right pan to match the left, then press Done!';
  state.hintKind = 'info';
}

function addFruit(id) {
  if (!state || state.over || state.locked) return;
  if (!FRUITS[id] || !state.cfg.fruits.includes(id)) return;
  if (state.right.length >= RIGHT_CAP) {
    state.hint = 'That pan is full! Tap a fruit on the right pan to take it off first.';
    state.hintKind = 'info';
    render();
    return;
  }
  state.right.push(id);
  resetHint();
  render();
}

function removeFruit(index) {
  if (!state || state.over || state.locked) return;
  if (index < 0 || index >= state.right.length) return;
  state.right.splice(index, 1);
  resetHint();
  render();
}

function shakeScale() {
  const el = $('#balance');
  if (!el) return;
  if (state) state.shaking = true;
  el.classList.remove('shake');
  void el.offsetWidth; // restart the wobble animation
  el.classList.add('shake');
  later(() => {
    if (state) state.shaking = false;
    const scale = $('#balance');
    if (scale) scale.classList.remove('shake');
  }, 560);
}

function checkBalance() {
  if (!state || state.over || state.locked || state.shaking) return;
  const leftVal = totalOf(state.left);
  const rightVal = totalOf(state.right);
  const diff = rightVal - leftVal;

  if (diff === 0) {
    // Correct! 1 point for the round plus a streak bonus (up to +3).
    state.streak++;
    state.solved++;
    const bonus = Math.min(state.streak - 1, MAX_STREAK_BONUS);
    const points = 1 + bonus;
    state.score += points;
    state.locked = true;
    state.hint = bonus > 0
      ? `Perfect balance! +${points} points (1 for the round + ${bonus} streak bonus) 🌟`
      : 'Perfect balance! +1 point 🌟';
    state.hintKind = 'good';
    render();
    if (state.round >= state.rounds) {
      later(finish, 700);
    } else {
      later(() => {
        if (!state) return;
        state.round++;
        startRound();
      }, 950);
    }
    return;
  }

  // Unequal: no round lost, just a wobble, a helpful hint and the streak resets.
  state.attempts++;
  state.streak = 0;
  if (diff > 0) {
    state.hint = `Too heavy by ${diff}! Tap a fruit on the right pan to take it off.`;
    state.hintKind = 'heavy';
  } else {
    state.hint = `Too light by ${-diff}! Add fruit that weighs ${-diff} more.`;
    state.hintKind = 'light';
  }
  render();
  shakeScale();
}

function finish() {
  if (!state || state.over) return;
  state.over = true;
  state.locked = true;
  const prevBest = best;
  const maxScore = maxScoreFor(state.rounds);
  const isRecord = state.score > 0 && (best === null || state.score > best);
  if (isRecord) {
    best = state.score;
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch (err) { /* storage unavailable — the game still works */ }
  }
  render();
  burstConfetti();

  const parts = [`You balanced all ${state.rounds} rounds and scored ${state.score} of ${maxScore} points!`];
  if (state.attempts === 0) {
    parts.push('Not a single wobble — every answer was spot on!');
  } else {
    parts.push(`You wobbled ${state.attempts === 1 ? 'once' : state.attempts + ' times'} and kept going — great perseverance!`);
  }
  if (isRecord) {
    parts.push(prevBest === null
      ? 'That is your first best score — fantastic!'
      : `That beats your old best of ${prevBest}!`);
  } else if (best !== null) {
    parts.push(`Your best score is ${best}.`);
  }
  showModal(isRecord ? '🏆 New Best Balance!' : '🎉 Balance Champion!', parts.join(' '), 'Play Again', () => init(state.diff));
}

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  const cfg = DIFFS[key];
  best = readBest();
  state = {
    diff: key,
    cfg,
    round: 1,
    rounds: cfg.rounds,
    score: 0,
    streak: 0,
    solved: 0,
    attempts: 0,
    left: [],
    right: [],
    target: 0,
    hint: '',
    hintKind: '',
    locked: false,
    shaking: false,
    over: false
  };
  hideModal();
  const doneBtn = $('#done-btn');
  if (doneBtn) doneBtn.onclick = checkBalance;
  buildShelf();
  startRound();
}

initGameFrame({
  title: 'Balance Up',
  emoji: '⚖️',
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
