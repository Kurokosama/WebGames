/* ============================================================
   Flags Quiz — guess the country from its flag
   ============================================================ */

const BEST_KEY = 'best-flags-quiz';

const FLAGS = [
  // Level 1 — famous flags
  { flag: '🇺🇸', name: 'United States', level: 1 },
  { flag: '🇬🇧', name: 'United Kingdom', level: 1 },
  { flag: '🇫🇷', name: 'France', level: 1 },
  { flag: '🇩🇪', name: 'Germany', level: 1 },
  { flag: '🇮🇹', name: 'Italy', level: 1 },
  { flag: '🇪🇸', name: 'Spain', level: 1 },
  { flag: '🇯🇵', name: 'Japan', level: 1 },
  { flag: '🇨🇳', name: 'China', level: 1 },
  { flag: '🇨🇦', name: 'Canada', level: 1 },
  { flag: '🇦🇺', name: 'Australia', level: 1 },
  { flag: '🇧🇷', name: 'Brazil', level: 1 },
  { flag: '🇮🇳', name: 'India', level: 1 },
  { flag: '🇲🇽', name: 'Mexico', level: 1 },
  { flag: '🇰🇷', name: 'South Korea', level: 1 },
  { flag: '🇳🇱', name: 'Netherlands', level: 1 },
  { flag: '🇸🇪', name: 'Sweden', level: 1 },
  { flag: '🇳🇴', name: 'Norway', level: 1 },
  { flag: '🇩🇰', name: 'Denmark', level: 1 },
  { flag: '🇨🇭', name: 'Switzerland', level: 1 },
  { flag: '🇦🇹', name: 'Austria', level: 1 },
  { flag: '🇧🇪', name: 'Belgium', level: 1 },
  { flag: '🇵🇹', name: 'Portugal', level: 1 },
  { flag: '🇬🇷', name: 'Greece', level: 1 },
  { flag: '🇹🇷', name: 'Turkey', level: 1 },
  { flag: '🇪🇬', name: 'Egypt', level: 1 },
  { flag: '🇿🇦', name: 'South Africa', level: 1 },
  { flag: '🇦🇷', name: 'Argentina', level: 1 },
  { flag: '🇷🇺', name: 'Russia', level: 1 },
  { flag: '🇵🇱', name: 'Poland', level: 1 },
  { flag: '🇮🇪', name: 'Ireland', level: 1 },

  // Level 2 — familiar but trickier
  { flag: '🇫🇮', name: 'Finland', level: 2 },
  { flag: '🇮🇸', name: 'Iceland', level: 2 },
  { flag: '🇳🇿', name: 'New Zealand', level: 2 },
  { flag: '🇨🇿', name: 'Czechia', level: 2 },
  { flag: '🇭🇺', name: 'Hungary', level: 2 },
  { flag: '🇷🇴', name: 'Romania', level: 2 },
  { flag: '🇺🇦', name: 'Ukraine', level: 2 },
  { flag: '🇹🇭', name: 'Thailand', level: 2 },
  { flag: '🇻🇳', name: 'Vietnam', level: 2 },
  { flag: '🇮🇩', name: 'Indonesia', level: 2 },
  { flag: '🇵🇭', name: 'Philippines', level: 2 },
  { flag: '🇲🇾', name: 'Malaysia', level: 2 },
  { flag: '🇸🇬', name: 'Singapore', level: 2 },
  { flag: '🇵🇰', name: 'Pakistan', level: 2 },
  { flag: '🇧🇩', name: 'Bangladesh', level: 2 },
  { flag: '🇸🇦', name: 'Saudi Arabia', level: 2 },
  { flag: '🇮🇱', name: 'Israel', level: 2 },
  { flag: '🇳🇬', name: 'Nigeria', level: 2 },
  { flag: '🇰🇪', name: 'Kenya', level: 2 },
  { flag: '🇬🇭', name: 'Ghana', level: 2 },
  { flag: '🇲🇦', name: 'Morocco', level: 2 },
  { flag: '🇨🇱', name: 'Chile', level: 2 },
  { flag: '🇵🇪', name: 'Peru', level: 2 },
  { flag: '🇨🇴', name: 'Colombia', level: 2 },
  { flag: '🇺🇾', name: 'Uruguay', level: 2 },
  { flag: '🇭🇷', name: 'Croatia', level: 2 },
  { flag: '🇸🇰', name: 'Slovakia', level: 2 },
  { flag: '🇸🇮', name: 'Slovenia', level: 2 },
  { flag: '🇱🇹', name: 'Lithuania', level: 2 },
  { flag: '🇱🇻', name: 'Latvia', level: 2 },
  { flag: '🇪🇪', name: 'Estonia', level: 2 },

  // Level 3 — globetrotter
  { flag: '🇰🇿', name: 'Kazakhstan', level: 3 },
  { flag: '🇲🇳', name: 'Mongolia', level: 3 },
  { flag: '🇳🇵', name: 'Nepal', level: 3 },
  { flag: '🇱🇰', name: 'Sri Lanka', level: 3 },
  { flag: '🇰🇭', name: 'Cambodia', level: 3 },
  { flag: '🇱🇦', name: 'Laos', level: 3 },
  { flag: '🇲🇲', name: 'Myanmar', level: 3 },
  { flag: '🇯🇴', name: 'Jordan', level: 3 },
  { flag: '🇱🇧', name: 'Lebanon', level: 3 },
  { flag: '🇶🇦', name: 'Qatar', level: 3 },
  { flag: '🇰🇼', name: 'Kuwait', level: 3 },
  { flag: '🇦🇪', name: 'United Arab Emirates', level: 3 },
  { flag: '🇪🇹', name: 'Ethiopia', level: 3 },
  { flag: '🇹🇿', name: 'Tanzania', level: 3 },
  { flag: '🇸🇳', name: 'Senegal', level: 3 },
  { flag: '🇹🇳', name: 'Tunisia', level: 3 },
  { flag: '🇩🇿', name: 'Algeria', level: 3 },
  { flag: '🇪🇨', name: 'Ecuador', level: 3 },
  { flag: '🇧🇴', name: 'Bolivia', level: 3 },
  { flag: '🇵🇾', name: 'Paraguay', level: 3 },
  { flag: '🇻🇪', name: 'Venezuela', level: 3 },
  { flag: '🇨🇺', name: 'Cuba', level: 3 },
  { flag: '🇯🇲', name: 'Jamaica', level: 3 },
  { flag: '🇧🇸', name: 'Bahamas', level: 3 },
  { flag: '🇲🇹', name: 'Malta', level: 3 },
  { flag: '🇱🇺', name: 'Luxembourg', level: 3 },
  { flag: '🇧🇭', name: 'Bahrain', level: 3 },
  { flag: '🇧🇹', name: 'Bhutan', level: 3 },
  { flag: '🇲🇻', name: 'Maldives', level: 3 },
  { flag: '🇫🇯', name: 'Fiji', level: 3 }
];

const DIFFS = {
  easy: { label: 'Easy · 15s', time: 15, levels: [1] },
  medium: { label: 'Medium · 11s', time: 11, levels: [1, 2] },
  hard: { label: 'Hard · 8s', time: 8, levels: [1, 2, 3] }
};

const state = {
  difficulty: 'easy',
  questions: [],
  index: 0,
  score: 0,
  correct: 0,
  streak: 0,
  bestStreak: 0,
  timeLeft: 0,
  current: [],
  answered: true,
  timer: null,
  nextTimer: null,
  best: 0
};

function cfg() {
  return DIFFS[state.difficulty] || DIFFS.easy;
}

function readBest() {
  const n = Number(localStorage.getItem(BEST_KEY));
  return Number.isFinite(n) ? n : 0;
}

function buildQuiz(diff) {
  const levels = DIFFS[diff].levels;
  const pool = shuffle(FLAGS.filter((f) => levels.indexOf(f.level) !== -1));
  const picked = pool.slice(0, 10);
  while (picked.length < 10) {
    const extra = pick(FLAGS.filter((f) => picked.indexOf(f) === -1));
    if (!extra) break;
    picked.push(extra);
  }
  // Every question: the flag's country plus three distractor countries.
  return picked.map((item) => {
    const options = [item.name];
    const candidates = shuffle(FLAGS.filter((f) => f.name !== item.name && f.level === item.level));
    for (const f of candidates) {
      if (options.length >= 4) break;
      if (options.indexOf(f.name) === -1) options.push(f.name);
    }
    for (const f of shuffle(FLAGS)) {
      if (options.length >= 4) break;
      if (options.indexOf(f.name) === -1) options.push(f.name);
    }
    return { flag: item.flag, name: item.name, options: shuffle(options) };
  });
}

function clearTimers() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  if (state.nextTimer) { clearTimeout(state.nextTimer); state.nextTimer = null; }
}

function updateStats() {
  $('#score').textContent = state.score;
  $('#progress').textContent = Math.min(state.index + 1, 10) + '/10';
  $('#streak').textContent = state.streak;
  $('#best').textContent = state.best;
}

function updateTimerBar() {
  const c = cfg();
  const fill = $('#timer-fill');
  const frac = Math.max(0, Math.min(1, state.timeLeft / c.time));
  fill.style.width = (frac * 100).toFixed(1) + '%';
  fill.classList.toggle('low', frac < 0.3);
}

function renderQuestion() {
  const quiz = state.questions[state.index];
  state.answered = false;
  state.timeLeft = cfg().time;

  const card = $('#flag-card');
  card.classList.remove('in');
  void card.offsetWidth;
  card.classList.add('in');

  $('#flag').textContent = quiz.flag;
  $('#prompt').textContent = 'Which country does this flag belong to?';
  $('#flag').setAttribute('aria-label', 'A mystery flag');

  state.current = quiz.options.map((text) => ({ text: text, ok: text === quiz.name }));

  const answers = $('#answers');
  answers.innerHTML = '';
  state.current.forEach((pair, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'answer';
    btn.dataset.index = String(i);
    btn.innerHTML = '<span class="answer-key">' + (i + 1) + '</span><span class="answer-text"></span>';
    btn.querySelector('.answer-text').textContent = pair.text;
    answers.appendChild(btn);
  });

  const feedback = $('#feedback');
  feedback.textContent = '\u00a0';
  feedback.className = 'feedback';

  updateStats();
  updateTimerBar();

  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(() => {
    state.timeLeft -= 0.1;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      updateTimerBar();
      resolveAnswer(-1);
      return;
    }
    updateTimerBar();
  }, 100);
}

function markAnswers(clicked) {
  const buttons = $$('#answers .answer');
  buttons.forEach((btn, i) => {
    btn.disabled = true;
    if (state.current[i] && state.current[i].ok) btn.classList.add('correct');
  });
  if (clicked >= 0 && buttons[clicked] && !state.current[clicked].ok) {
    buttons[clicked].classList.add('wrong');
    buttons[clicked].classList.add('shake');
  }
}

function resolveAnswer(clicked) {
  if (state.answered) return;
  state.answered = true;
  if (state.timer) { clearInterval(state.timer); state.timer = null; }

  const correctPair = state.current.find((p) => p.ok);
  const right = clicked >= 0 && state.current[clicked] && state.current[clicked].ok;
  markAnswers(clicked);

  const feedback = $('#feedback');
  if (right) {
    const points = 100 + Math.round(state.timeLeft * 10) + state.streak * 20;
    state.score += points;
    state.correct++;
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    feedback.textContent = '+' + points + ' points!' + (state.streak > 1 ? '  🔥 ' + state.streak + ' in a row' : '');
    feedback.className = 'feedback good';
  } else {
    state.streak = 0;
    feedback.textContent = (clicked < 0 ? '⏰ Time\'s up! ' : 'Not quite… ') + 'It was ' + (correctPair ? correctPair.text : '—');
    feedback.className = 'feedback bad';
  }
  updateStats();

  state.nextTimer = setTimeout(() => {
    state.nextTimer = null;
    state.index++;
    if (state.index >= state.questions.length) finish();
    else renderQuestion();
  }, 1400);
}

function finish() {
  clearTimers();
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  updateStats();
  if (state.correct >= 8) burstConfetti();
  const titles = state.correct >= 8 ? '🌍 World Explorer!' : state.correct >= 5 ? '🎉 Great Job!' : '💡 Keep Exploring!';
  showModal(
    titles,
    'You identified ' + state.correct + ' out of ' + state.questions.length + ' flags for ' +
      state.score + ' points. Best streak: ' + state.bestStreak + '. Best score: ' + state.best + '.',
    'Play Again',
    () => init(state.difficulty)
  );
}

function init(diff) {
  clearTimers();
  state.difficulty = DIFFS[diff] ? diff : 'easy';
  state.questions = buildQuiz(state.difficulty);
  state.index = 0;
  state.score = 0;
  state.correct = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.answered = true;
  state.best = readBest();
  hideModal();
  renderQuestion();
}

function wireEvents() {
  $('#answers').addEventListener('click', (event) => {
    const btn = event.target.closest('.answer');
    if (!btn) return;
    resolveAnswer(Number(btn.dataset.index));
  });

  document.addEventListener('keydown', (event) => {
    if (event.key >= '1' && event.key <= '4') {
      const idx = Number(event.key) - 1;
      if (!state.answered) resolveAnswer(idx);
    }
  });
}

wireEvents();

initGameFrame({
  title: 'Flags Quiz',
  emoji: '🌍',
  difficulties: [
    { value: 'easy', label: DIFFS.easy.label },
    { value: 'medium', label: DIFFS.medium.label },
    { value: 'hard', label: DIFFS.hard.label }
  ],
  defaultDifficulty: 'easy',
  onDifficulty: (value) => init(value),
  onRestart: () => init(state.difficulty)
});

init('easy');
