/* ============================================================
   Virtual Pet — feed, play with and look after Mochi the puppy
   ============================================================ */
'use strict';

const BEST_KEY = 'best-virtual-pet';
const PET_NAME = 'Mochi';

const DIFFS = {
  easy:   { label: 'Easy · 100s',   time: 100, hunger: 3.0, happy: 2.2, energy: 1.6 },
  medium: { label: 'Medium · 90s',  time: 90,  hunger: 4.4, happy: 3.1, energy: 2.5 },
  hard:   { label: 'Hard · 75s',    time: 75,  hunger: 6.0, happy: 4.2, energy: 3.3 }
};

const ACTIONS = {
  feed: {
    gain: { hunger: 26 }, cost: {}, score: 8, cd: 2.2, pop: '🍖',
    speech: ['Yum yum!', 'Crunch crunch!', 'Best treats ever!']
  },
  play: {
    gain: { happy: 24 }, cost: { energy: 6 }, score: 10, cd: 2.4, pop: '🎾',
    speech: ['Wheee!', 'Again again!', 'So much fun!']
  },
  sleep: {
    gain: { energy: 32, happy: 4 }, cost: {}, score: 6, cd: 4.0, sleep: 2.2, pop: '💤',
    speech: ['Zzz…', 'Nap time…', 'Sleepy…']
  },
  clean: {
    gain: { happy: 10 }, cost: {}, score: 7, cd: 3.0, pop: '✨',
    speech: ['Squeaky clean!', 'So fresh!', 'Bubble bath time!']
  }
};

const state = {
  difficulty: 'easy',
  status: 'playing',
  time: 100,
  stats: { hunger: 70, happy: 70, energy: 70 },
  score: 0,
  best: 0,
  cooldowns: { feed: 0, play: 0, sleep: 0, clean: 0 },
  sleeping: 0,
  hurting: false,
  timer: null,
  bubbleTimer: null
};

function cfg() {
  return DIFFS[state.difficulty] || DIFFS.easy;
}

function readBest() {
  const n = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) ? n : 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mood() {
  if (state.sleeping > 0) return 'Sleeping';
  const min = Math.min(state.stats.hunger, state.stats.happy, state.stats.energy);
  if (min < 25) return 'Sad';
  if (min < 50) return 'Okay';
  return 'Happy';
}

function updateHUD() {
  $('#score').textContent = state.score;
  $('#time').textContent = Math.ceil(state.time);
  $('#mood').textContent = mood();
  $('#best').textContent = state.best;

  const keys = ['hunger', 'happy', 'energy'];
  keys.forEach((key) => {
    const fill = $('#' + key + '-fill');
    const value = clamp(state.stats[key], 0, 100);
    if (fill) {
      fill.style.width = value + '%';
      fill.classList.toggle('low', value < 25);
    }
  });

  const pet = $('#pet');
  if (pet) {
    pet.classList.toggle('sad', mood() === 'Sad');
    pet.classList.toggle('cheer', state.sleeping > 0);
  }
  const z = $('#pet-z');
  if (z) z.classList.toggle('show', state.sleeping > 0);
}

function say(text, duration) {
  const bubble = $('#bubble');
  bubble.textContent = text;
  bubble.classList.add('show');
  if (state.bubbleTimer) clearTimeout(state.bubbleTimer);
  state.bubbleTimer = setTimeout(() => {
    bubble.classList.remove('show');
    state.bubbleTimer = null;
  }, duration || 1500);
}

function popEmoji(emoji) {
  const stage = $('#stage');
  const el = document.createElement('span');
  el.className = 'pop-emoji';
  el.textContent = emoji;
  el.style.left = 44 + Math.random() * 14 + '%';
  el.style.bottom = 38 + Math.random() * 10 + '%';
  stage.appendChild(el);
  setTimeout(() => el.remove(), 950);
}

function cheer() {
  const pet = $('#pet');
  pet.classList.remove('cheer');
  void pet.offsetWidth;
  pet.classList.add('cheer');
  setTimeout(() => pet.classList.remove('cheer'), 520);
}

function decayStats() {
  const c = cfg();
  state.stats.hunger = clamp(state.stats.hunger - c.hunger * 0.1, 0, 100);
  state.stats.happy = clamp(state.stats.happy - c.happy * 0.1, 0, 100);
  state.stats.energy = clamp(state.stats.energy - c.energy * 0.1, 0, 100);
}

function checkNeglect() {
  const s = state.stats;
  const low = s.hunger < 15 || s.happy < 15 || s.energy < 15;
  if (low && !state.hurting) {
    state.hurting = true;
    state.score = Math.max(0, state.score - 10);
    say('I need some love… 🥺');
    popEmoji('💧');
  } else if (!low && s.hunger > 35 && s.happy > 35 && s.energy > 35) {
    state.hurting = false;
  }
}

function tick() {
  if (state.status !== 'playing') return;
  // Pause freezes the day clock and the stat decay: skip the tick rather than
  // letting 0.1s of care-time pass behind the header button.
  if (document.body.dataset.paused === '1') return;
  state.time = Math.max(0, state.time - 0.1);
  if (state.sleeping > 0) state.sleeping = Math.max(0, state.sleeping - 0.1);

  Object.keys(state.cooldowns).forEach((key) => {
    state.cooldowns[key] = Math.max(0, state.cooldowns[key] - 0.1);
  });

  decayStats();
  checkNeglect();
  updateHUD();

  if (state.time <= 0) finish();
}

function doAction(name) {
  const action = ACTIONS[name];
  if (!action) return false;
  if (state.status !== 'playing') return false;
  if (state.sleeping > 0) return false;
  if (state.cooldowns[name] > 0) return false;

  Object.keys(action.gain || {}).forEach((key) => {
    state.stats[key] = clamp(state.stats[key] + action.gain[key], 0, 100);
  });
  Object.keys(action.cost || {}).forEach((key) => {
    state.stats[key] = clamp(state.stats[key] - action.cost[key], 0, 100);
  });

  let points = action.score;
  if (state.stats.hunger >= 70 && state.stats.happy >= 70 && state.stats.energy >= 70) points += 3;
  state.score += points;

  state.cooldowns[name] = action.cd;
  if (action.sleep) state.sleeping = action.sleep;

  cheer();
  popEmoji(action.pop);
  say(action.speech[Math.floor(Math.random() * action.speech.length)]);
  updateHUD();
  return true;
}

function finish() {
  if (state.status !== 'playing') return;
  state.status = 'over';
  if (state.timer) clearInterval(state.timer);
  state.timer = null;

  const avg = Math.round((state.stats.hunger + state.stats.happy + state.stats.energy) / 3);
  const bonus = Math.round(avg / 2);
  state.score += bonus;

  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateHUD();
  if (avg >= 70) burstConfetti();

  const title = avg >= 80 ? '🐾 Purrfect Day!' : avg >= 50 ? '🎉 Good Job!' : '😿 Rough Day…';
  showModal(
    title,
    'You kept ' + PET_NAME + ' at ' + avg + '% average happiness and scored ' + state.score +
      ' points (including a ' + bonus + '-point care bonus). Best score: ' + state.best + '.',
    'Play Again',
    function () { init(state.difficulty); }
  );
}

function init(diff) {
  if (state.timer) clearInterval(state.timer);
  if (state.bubbleTimer) clearTimeout(state.bubbleTimer);
  state.bubbleTimer = null;

  if (DIFFS[diff]) state.difficulty = diff;
  state.status = 'playing';
  state.time = cfg().time;
  state.stats = { hunger: 70, happy: 70, energy: 70 };
  state.score = 0;
  state.best = readBest();
  state.cooldowns = { feed: 0, play: 0, sleep: 0, clean: 0 };
  state.sleeping = 0;
  state.hurting = false;

  hideModal();
  updateHUD();
  say('Hi! I\'m ' + PET_NAME + '! Take good care of me! 🐶');

  state.timer = setInterval(tick, 100);
}

function wireEvents() {
  const map = { feed: 'feed-btn', play: 'play-btn', sleep: 'sleep-btn', clean: 'clean-btn' };
  Object.keys(map).forEach((action) => {
    const btn = $('#' + map[action]);
    if (btn) btn.addEventListener('click', () => doAction(action));
  });

  document.addEventListener('keydown', (event) => {
    const order = ['feed', 'play', 'sleep', 'clean'];
    if (event.key >= '1' && event.key <= '4') doAction(order[Number(event.key) - 1]);
  });
}

wireEvents();

initGameFrame({
  title: 'Virtual Pet',
  emoji: '🐾',
  difficulties: [
    { value: 'easy', label: DIFFS.easy.label },
    { value: 'medium', label: DIFFS.medium.label },
    { value: 'hard', label: DIFFS.hard.label }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty),
  pausable: true
});

init('easy');
