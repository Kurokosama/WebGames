'use strict';

/* Animal Families — match each baby animal with its mom or dad. Twelve rounds
   alternate "baby → parent" and "parent → baby" questions. A right tap earns
   points and grows the streak; a wrong tap shakes the cards and costs a heart
   (three hearts). Easy shows 2 choices, medium 3, hard 4 with look-alikes. */

const BEST_KEY = 'best-animal-families';
const TOTAL_ROUNDS = 12;
const START_HEARTS = 3;

const DIFFS = {
  easy:   { options: 2, tricky: 0 },
  medium: { options: 3, tricky: 1 },
  hard:   { options: 4, tricky: 3 }
};

// parentWrong = look-alike grown-ups (swan vs duck, rabbit vs hamster, ...).
const FAMILIES = [
  { key: 'chicken', parent: '🐔', parentName: 'Chicken', baby: '🐣', babyName: 'Chick',
    parentWrong: [['🦃', 'Turkey'], ['🦩', 'Flamingo'], ['🦜', 'Parrot']] },
  { key: 'duck', parent: '🦆', parentName: 'Duck', baby: '🦆', babyName: 'Duckling',
    parentWrong: [['🦢', 'Swan'], ['🦩', 'Flamingo'], ['🐧', 'Penguin']] },
  { key: 'frog', parent: '🐸', parentName: 'Frog', baby: '🐸', babyName: 'Tadpole',
    parentWrong: [['🐟', 'Fish'], ['🦎', 'Lizard'], ['🐢', 'Turtle']] },
  { key: 'cat', parent: '🐈', parentName: 'Cat', baby: '🐱', babyName: 'Kitten',
    parentWrong: [['🐯', 'Tiger'], ['🐆', 'Leopard'], ['🦁', 'Lion']] },
  { key: 'dog', parent: '🐕', parentName: 'Dog', baby: '🐶', babyName: 'Puppy',
    parentWrong: [['🐺', 'Wolf'], ['🦊', 'Fox'], ['🐻', 'Bear']] },
  { key: 'cow', parent: '🐄', parentName: 'Cow', baby: '🐮', babyName: 'Calf',
    parentWrong: [['🐐', 'Goat'], ['🦌', 'Deer'], ['🐖', 'Pig']] },
  { key: 'horse', parent: '🐎', parentName: 'Horse', baby: '🐴', babyName: 'Foal',
    parentWrong: [['🦓', 'Zebra'], ['🦌', 'Deer'], ['🐫', 'Camel']] },
  { key: 'sheep', parent: '🐑', parentName: 'Sheep', baby: '🐑', babyName: 'Lamb',
    parentWrong: [['🐐', 'Goat'], ['🦙', 'Llama'], ['🐩', 'Poodle']] },
  { key: 'rabbit', parent: '🐰', parentName: 'Rabbit', baby: '🐰', babyName: 'Kit',
    parentWrong: [['🐹', 'Hamster'], ['🐭', 'Mouse'], ['🐿️', 'Chipmunk']] },
  { key: 'hamster', parent: '🐹', parentName: 'Hamster', baby: '🐹', babyName: 'Pup',
    parentWrong: [['🐭', 'Mouse'], ['🐿️', 'Chipmunk'], ['🐰', 'Rabbit']] },
  { key: 'lion', parent: '🦁', parentName: 'Lion', baby: '🦁', babyName: 'Cub',
    parentWrong: [['🐯', 'Tiger'], ['🐆', 'Leopard'], ['🐱', 'Cat']] },
  { key: 'elephant', parent: '🐘', parentName: 'Elephant', baby: '🐘', babyName: 'Calf',
    parentWrong: [['🦏', 'Rhino'], ['🦛', 'Hippo'], ['🐻', 'Bear']] },
  { key: 'monkey', parent: '🐵', parentName: 'Monkey', baby: '🐒', babyName: 'Baby monkey',
    parentWrong: [['🦍', 'Gorilla'], ['🦧', 'Orangutan'], ['🦥', 'Sloth']] },
  { key: 'turtle', parent: '🐢', parentName: 'Turtle', baby: '🐢', babyName: 'Hatchling',
    parentWrong: [['🐊', 'Crocodile'], ['🦎', 'Lizard'], ['🐸', 'Frog']] },
  { key: 'owl', parent: '🦉', parentName: 'Owl', baby: '🦉', babyName: 'Owlet',
    parentWrong: [['🦅', 'Eagle'], ['🦜', 'Parrot'], ['🕊️', 'Dove']] },
  { key: 'penguin', parent: '🐧', parentName: 'Penguin', baby: '🐧', babyName: 'Chick',
    parentWrong: [['🦆', 'Duck'], ['🦢', 'Swan'], ['🦅', 'Eagle']] }
];

let state = null;
let timers = [];
let generation = 0;

function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    return null;
  }
}

function saveBest(score) {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch (err) {
    /* storage can be unavailable; the game still plays */
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Every game timer goes through `later`, so init() can cancel them all.
function later(fn, ms) {
  const gen = generation;
  const id = setTimeout(() => {
    timers = timers.filter((t) => t !== id);
    if (gen === generation) fn();
  }, ms);
  timers.push(id);
  return id;
}

function clearTimers() {
  generation++;
  timers.forEach((id) => clearTimeout(id));
  timers = [];
}

// Restart a CSS animation class on an element and remove it afterwards.
function pulse(node, className, ms) {
  if (!node) return;
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
  later(() => node.classList.remove(className), ms);
}

/* ---------- Round plan + candidates ---------- */

// Six rounds use animals whose adult and baby emoji look different
// (parent → baby); the other six (including the tricky duck/rabbit/hamster)
// ask the baby → parent question.
function buildPlan() {
  const adultRounds = shuffle(FAMILIES.filter((f) => f.parent !== f.baby));
  const tricky = ['duck', 'rabbit', 'hamster'].map((key) => FAMILIES.find((f) => f.key === key));
  const rest = shuffle(FAMILIES.filter((f) => f.parent === f.baby && ['duck', 'rabbit', 'hamster'].indexOf(f.key) === -1));
  const babyRounds = shuffle(tricky.concat(rest.slice(0, 3)));
  const plan = [];
  for (let i = 0; i < TOTAL_ROUNDS; i++) {
    if (i % 2 === 0) plan.push({ family: babyRounds[i / 2], type: 'babyToParent' });
    else plan.push({ family: adultRounds[(i - 1) / 2], type: 'parentToBaby' });
  }
  return plan;
}

function wrongParents(fam, need, trickyCount) {
  const tricky = fam.parentWrong.map((pair) => ({ emoji: pair[0], name: pair[1] }));
  const used = [fam.parent].concat(tricky.map((t) => t.emoji));
  const others = [];
  shuffle(FAMILIES).forEach((f) => {
    if (used.indexOf(f.parent) !== -1) return;
    used.push(f.parent);
    others.push({ emoji: f.parent, name: f.parentName });
  });
  const picked = shuffle(tricky).slice(0, trickyCount)
    .concat(shuffle(others).slice(0, need - trickyCount));
  return shuffle(picked);
}

function wrongBabies(fam, need, cfg) {
  const used = [fam.baby];
  const pool = [];
  shuffle(FAMILIES).forEach((f) => {
    if (used.indexOf(f.baby) !== -1) return;
    used.push(f.baby);
    pool.push({ emoji: f.baby, name: f.babyName });
  });
  // Medium/hard prefer babies that share a name with the answer (Calf, Chick).
  const same = shuffle(pool.filter((c) => c.name === fam.babyName));
  const diff = shuffle(pool.filter((c) => c.name !== fam.babyName));
  if (cfg.options === 2) return shuffle(diff.slice(0, need));
  if (cfg.options === 3) return shuffle(same.slice(0, 1).concat(diff.slice(0, need - 1)));
  return shuffle(same.concat(diff).slice(0, need));
}

function buildOptions(round, cfg) {
  const fam = round.family;
  const need = cfg.options - 1;
  const wrong = round.type === 'babyToParent'
    ? wrongParents(fam, need, cfg.tricky)
    : wrongBabies(fam, need, cfg);
  const answer = round.type === 'babyToParent'
    ? { emoji: fam.parent, name: fam.parentName }
    : { emoji: fam.baby, name: fam.babyName };
  return shuffle(wrong.concat([answer])).map((c) => ({
    emoji: c.emoji,
    name: c.name,
    correct: c === answer
  }));
}

/* ---------- Painting ---------- */

function paintStats() {
  $('#stat-round').textContent = Math.min(state.roundIndex + 1, TOTAL_ROUNDS) + ' / ' + TOTAL_ROUNDS;
  const hearts = $('#stat-hearts');
  hearts.textContent = '❤️'.repeat(Math.max(0, state.hearts)) + '🤍'.repeat(Math.max(0, START_HEARTS - state.hearts));
  hearts.setAttribute('aria-label', state.hearts + ' of ' + START_HEARTS + ' hearts left');
  $('#stat-streak').textContent = String(state.streak);
  $('#stat-score').textContent = String(state.score);
  $('#stat-best').textContent = state.best === null ? '—' : String(state.best);
}

function renderOptions() {
  const wrap = $('#options');
  wrap.innerHTML = '';
  wrap.className = 'options options--' + state.options.length;
  state.options.forEach((opt, i) => {
    const btn = el('button', 'option');
    btn.type = 'button';
    btn.setAttribute('aria-label', opt.name);
    btn.appendChild(el('span', 'option-emoji', opt.emoji));
    btn.appendChild(el('span', 'option-name', opt.name));
    btn.addEventListener('click', () => answer(i));
    wrap.appendChild(btn);
  });
}

function loadRound(index) {
  state.roundIndex = index;
  state.round = state.plan[index];
  state.busy = false;
  const round = state.round;
  const fam = round.family;
  const babyToParent = round.type === 'babyToParent';
  state.options = buildOptions(round, state.cfg);

  $('#question').textContent = babyToParent
    ? "Who is this baby's mom or dad?"
    : 'Which baby belongs to this parent?';
  $('#big-emoji').textContent = babyToParent ? fam.baby : fam.parent;
  $('#big-name').textContent = babyToParent ? fam.babyName : fam.parentName;
  $('#match-emoji').textContent = '❔';
  $('#match-name').textContent = babyToParent ? 'Find the parent!' : 'Find the baby!';
  $('#match-slot').classList.remove('matched');
  $('#big-critter').classList.remove('hop');
  $('#pair-heart').classList.remove('show');
  $('#options').classList.remove('shake');
  const box = $('#feedback');
  box.classList.remove('good', 'bad');
  box.textContent = babyToParent
    ? 'Tap the grown-up family member that goes with this baby.'
    : 'Tap the baby that belongs to this parent.';
  renderOptions();
  paintStats();
}

/* ---------- Answering ---------- */

function answer(index) {
  if (!state || state.busy || state.over) return;
  const opt = state.options[index];
  if (!opt) return;
  const round = state.round;
  const fam = round.family;
  const buttons = $$('#options .option');
  const button = buttons[index] || null;
  const feedback = $('#feedback');
  buttons.forEach((b) => b.classList.remove('wrong'));

  if (opt.correct) {
    state.busy = true;
    state.streak++;
    state.correct++;
    const points = 10 + state.streak * 5;
    state.score += points;
    if (button) button.classList.add('correct');
    buttons.forEach((b, i) => {
      if (i !== index) b.classList.add('dim');
      b.disabled = true;
    });
    $('#match-emoji').textContent = round.type === 'babyToParent' ? fam.parent : fam.baby;
    $('#match-name').textContent = round.type === 'babyToParent' ? fam.parentName : fam.babyName;
    $('#match-slot').classList.add('matched');
    $('#pair-heart').classList.add('show');
    $('#big-critter').classList.add('hop');
    feedback.textContent = 'Yes! A ' + fam.babyName.toLowerCase() + ' belongs with the ' +
      fam.parentName.toLowerCase() + ' family. +' + points + ' points!';
    feedback.classList.remove('bad');
    feedback.classList.add('good');
    paintStats();
    const last = state.roundIndex >= TOTAL_ROUNDS - 1;
    later(() => {
      if (last) endGame(true);
      else loadRound(state.roundIndex + 1);
    }, 1100);
  } else {
    state.hearts--;
    state.streak = 0;
    if (button) button.classList.add('wrong');
    pulse($('#options'), 'shake', 480);
    feedback.textContent = round.type === 'babyToParent'
      ? 'Not quite! A ' + fam.babyName.toLowerCase() + ' belongs with the ' + fam.parentName.toLowerCase() + '. Try again!'
      : 'Not quite! A ' + fam.parentName.toLowerCase() + '\u2019s baby is the ' + fam.babyName.toLowerCase() + '. Try again!';
    feedback.classList.remove('good');
    feedback.classList.add('bad');
    paintStats();
    if (state.hearts <= 0) {
      state.busy = true;
      buttons.forEach((b) => { b.disabled = true; });
      later(() => endGame(false), 650);
    }
  }
}

function endGame(won) {
  if (!state || state.over) return;
  state.over = true;
  state.busy = true;
  const diff = state.diff;
  const isRecord = state.score > 0 && (state.best === null || state.score > state.best);
  if (isRecord) {
    state.best = state.score;
    saveBest(state.score);
  }
  paintStats();
  if (won) {
    burstConfetti();
    showModal(
      '🎉 Zoo Complete!',
      'You matched all ' + TOTAL_ROUNDS + ' animal families and scored ' + state.score + ' points! ' +
        (isRecord ? 'That is a brand-new best score!' : 'Your best score is ' + state.best + '.'),
      'Play Again',
      () => init(diff)
    );
  } else {
    showModal(
      '💛 Zoo Break',
      'Your hearts ran out after ' + state.correct + ' matched families and ' + state.score +
        ' points. Every zookeeper needs a little practice — you have got this!' +
        (isRecord ? ' That is a new best score, too!' : ''),
      'Try Again',
      () => init(diff)
    );
  }
}

/* ---------- Setup ---------- */

function init(diff) {
  clearTimers();
  const key = DIFFS[diff] ? diff : 'easy';
  if (typeof hideModal === 'function') hideModal();
  state = {
    diff: key,
    cfg: DIFFS[key],
    plan: buildPlan(),
    roundIndex: 0,
    hearts: START_HEARTS,
    streak: 0,
    score: 0,
    correct: 0,
    best: readBest(),
    round: null,
    options: [],
    busy: false,
    over: false
  };
  loadRound(0);
}

initGameFrame({
  title: 'Animal Families',
  emoji: '🦒',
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
