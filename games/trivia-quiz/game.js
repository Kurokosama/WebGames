/* ============================================================
   Trivia Quiz — pick the right answer before the timer runs out
   ============================================================ */
'use strict';

const BEST_KEY = 'best-trivia-quiz';

const DIFFS = {
  easy:   { label: 'Easy · 15s',   time: 15, levels: [1] },
  medium: { label: 'Medium · 11s', time: 11, levels: [1, 2] },
  hard:   { label: 'Hard · 8s',    time: 8,  levels: [1, 2, 3] }
};

// q = question, o = options, a = index of the right answer, lvl = 1 easy → 3 hard
const QUESTIONS = [
  // ---------- level 1 ----------
  { cat: 'Animals',  lvl: 1, q: 'How many legs does a spider have?', o: ['6', '8', '10', '12'], a: 1 },
  { cat: 'Nature',   lvl: 1, q: 'What color is a clear daytime sky?', o: ['Red', 'Green', 'Blue', 'Yellow'], a: 2 },
  { cat: 'Animals',  lvl: 1, q: 'Which animal says "moo"?', o: ['Sheep', 'Pig', 'Cow', 'Duck'], a: 2 },
  { cat: 'Time',     lvl: 1, q: 'How many days are in one week?', o: ['5', '6', '7', '8'], a: 2 },
  { cat: 'Space',    lvl: 1, q: 'Which is the largest planet in our solar system?', o: ['Earth', 'Mars', 'Jupiter', 'Venus'], a: 2 },
  { cat: 'Food',     lvl: 1, q: 'Which fruit is long and yellow?', o: ['Apple', 'Banana', 'Grape', 'Cherry'], a: 1 },
  { cat: 'Math',     lvl: 1, q: 'How many sides does a triangle have?', o: ['2', '3', '4', '5'], a: 1 },
  { cat: 'Nature',   lvl: 1, q: 'What do bees make?', o: ['Milk', 'Bread', 'Honey', 'Butter'], a: 2 },
  { cat: 'Animals',  lvl: 1, q: 'Which is the fastest land animal?', o: ['Lion', 'Horse', 'Cheetah', 'Elephant'], a: 2 },
  { cat: 'Nature',   lvl: 1, q: 'What do plants need to grow?', o: ['Sunlight', 'Candy', 'Plastic', 'Soap'], a: 0 },
  { cat: 'Nature',   lvl: 1, q: 'How many colors are in a rainbow?', o: ['3', '5', '7', '9'], a: 2 },
  { cat: 'Food',     lvl: 1, q: 'What is the first meal of the day called?', o: ['Dinner', 'Lunch', 'Breakfast', 'Snack'], a: 2 },
  { cat: 'Animals',  lvl: 1, q: 'Which animal is known as the king of the jungle?', o: ['Tiger', 'Lion', 'Bear', 'Wolf'], a: 1 },
  { cat: 'Science',  lvl: 1, q: 'What is H₂O better known as?', o: ['Salt', 'Water', 'Sugar', 'Air'], a: 1 },
  { cat: 'Transport',lvl: 1, q: 'How many wheels does a bicycle have?', o: ['1', '2', '3', '4'], a: 1 },
  { cat: 'Nature',   lvl: 1, q: 'Which season comes right after winter?', o: ['Summer', 'Autumn', 'Spring', 'Monsoon'], a: 2 },
  { cat: 'Space',    lvl: 1, q: 'Which planet do we live on?', o: ['Mars', 'Earth', 'Venus', 'Jupiter'], a: 1 },
  { cat: 'School',   lvl: 1, q: 'What do you use to write on a blackboard?', o: ['Chalk', 'Pencil', 'Marker', 'Crayon'], a: 0 },
  { cat: 'Animals',  lvl: 1, q: 'Which animal has a long trunk?', o: ['Giraffe', 'Elephant', 'Rhino', 'Hippo'], a: 1 },
  { cat: 'Time',     lvl: 1, q: 'How many minutes are in one hour?', o: ['30', '45', '60', '100'], a: 2 },
  { cat: 'Math',     lvl: 1, q: 'Which shape has four equal sides?', o: ['Circle', 'Triangle', 'Square', 'Oval'], a: 2 },
  { cat: 'Nature',   lvl: 1, q: 'What color is an emerald?', o: ['Blue', 'Green', 'Red', 'Purple'], a: 1 },
  { cat: 'Animals',  lvl: 1, q: 'Which bird cannot fly?', o: ['Penguin', 'Sparrow', 'Parrot', 'Eagle'], a: 0 },
  { cat: 'Nature',   lvl: 1, q: 'What do caterpillars turn into?', o: ['Frogs', 'Butterflies', 'Bees', 'Spiders'], a: 1 },

  // ---------- level 2 ----------
  { cat: 'Geography',lvl: 2, q: 'How many continents are there?', o: ['5', '6', '7', '8'], a: 2 },
  { cat: 'Geography',lvl: 2, q: 'What is the capital of France?', o: ['Rome', 'Madrid', 'Paris', 'Berlin'], a: 2 },
  { cat: 'Space',    lvl: 2, q: 'Which planet is closest to the sun?', o: ['Venus', 'Mercury', 'Earth', 'Mars'], a: 1 },
  { cat: 'Geography',lvl: 2, q: 'What is the largest ocean on Earth?', o: ['Atlantic', 'Indian', 'Pacific', 'Arctic'], a: 2 },
  { cat: 'Science',  lvl: 2, q: 'How many bones are in an adult human body?', o: ['106', '156', '206', '306'], a: 2 },
  { cat: 'Science',  lvl: 2, q: 'Which gas do we breathe in to survive?', o: ['Oxygen', 'Carbon dioxide', 'Helium', 'Nitrogen'], a: 0 },
  { cat: 'Science',  lvl: 2, q: 'What is the hardest natural substance?', o: ['Gold', 'Diamond', 'Iron', 'Quartz'], a: 1 },
  { cat: 'Geography',lvl: 2, q: 'Which country is shaped like a boot?', o: ['Spain', 'Italy', 'Greece', 'Portugal'], a: 1 },
  { cat: 'Music',    lvl: 2, q: 'How many strings does a standard guitar have?', o: ['4', '5', '6', '7'], a: 2 },
  { cat: 'Geography',lvl: 2, q: 'What is the tallest mountain in the world?', o: ['K2', 'Mount Everest', 'Mont Blanc', 'Kilimanjaro'], a: 1 },
  { cat: 'Art',      lvl: 2, q: 'Who painted the Mona Lisa?', o: ['Vincent van Gogh', 'Pablo Picasso', 'Leonardo da Vinci', 'Claude Monet'], a: 2 },
  { cat: 'Animals',  lvl: 2, q: 'What is a baby kangaroo called?', o: ['Cub', 'Joey', 'Kit', 'Calf'], a: 1 },
  { cat: 'Animals',  lvl: 2, q: 'What is the largest animal on Earth?', o: ['Elephant', 'Blue whale', 'Giraffe', 'Great white shark'], a: 1 },
  { cat: 'Sports',   lvl: 2, q: 'How many players are on a soccer team on the field?', o: ['9', '10', '11', '12'], a: 2 },
  { cat: 'Science',  lvl: 2, q: 'At what temperature does water boil in Celsius?', o: ['50°C', '80°C', '100°C', '120°C'], a: 2 },
  { cat: 'Science',  lvl: 2, q: 'Which organ pumps blood around your body?', o: ['Lungs', 'Heart', 'Brain', 'Stomach'], a: 1 },
  { cat: 'Geography',lvl: 2, q: 'What is the capital of Japan?', o: ['Beijing', 'Seoul', 'Tokyo', 'Bangkok'], a: 2 },
  { cat: 'Animals',  lvl: 2, q: 'What is a group of lions called?', o: ['Pack', 'Pride', 'Herd', 'Flock'], a: 1 },
  { cat: 'Time',     lvl: 2, q: 'Which month has 28 or 29 days?', o: ['January', 'February', 'April', 'June'], a: 1 },
  { cat: 'Geography',lvl: 2, q: 'What is the longest river in the world?', o: ['Amazon', 'Nile', 'Mississippi', 'Yangtze'], a: 1 },
  { cat: 'Science',  lvl: 2, q: 'Oranges are a great source of which vitamin?', o: ['Vitamin A', 'Vitamin B', 'Vitamin C', 'Vitamin D'], a: 2 },
  { cat: 'Science',  lvl: 2, q: 'What is the chemical symbol for gold?', o: ['Ag', 'Au', 'Gd', 'Go'], a: 1 },

  // ---------- level 3 ----------
  { cat: 'Space',    lvl: 3, q: 'Which planet has the most known moons?', o: ['Jupiter', 'Saturn', 'Neptune', 'Uranus'], a: 1 },
  { cat: 'Math',     lvl: 3, q: 'What is the smallest prime number?', o: ['0', '1', '2', '3'], a: 2 },
  { cat: 'Books',    lvl: 3, q: 'Who wrote "Romeo and Juliet"?', o: ['Charles Dickens', 'William Shakespeare', 'Mark Twain', 'Jane Austen'], a: 1 },
  { cat: 'Geography',lvl: 3, q: 'What is the currency of Japan?', o: ['Won', 'Yuan', 'Yen', 'Rupee'], a: 2 },
  { cat: 'Science',  lvl: 3, q: 'Which element has the atomic number 1?', o: ['Helium', 'Hydrogen', 'Oxygen', 'Carbon'], a: 1 },
  { cat: 'Science',  lvl: 3, q: 'Which animal can change the color of its skin?', o: ['Chameleon', 'Turtle', 'Frog', 'Snake'], a: 0 },
  { cat: 'Math',     lvl: 3, q: 'How many degrees are in a right angle?', o: ['45°', '60°', '90°', '180°'], a: 2 },
  { cat: 'Animals',  lvl: 3, q: 'Which is the only mammal that can truly fly?', o: ['Flying squirrel', 'Bat', 'Ostrich', 'Penguin'], a: 1 },
  { cat: 'History',  lvl: 3, q: 'In which year did the Titanic sink?', o: ['1898', '1912', '1920', '1931'], a: 1 },
  { cat: 'Geography',lvl: 3, q: 'What is the capital of Australia?', o: ['Sydney', 'Melbourne', 'Canberra', 'Perth'], a: 2 },
  { cat: 'Animals',  lvl: 3, q: 'How many hearts does an octopus have?', o: ['1', '2', '3', '4'], a: 2 },
  { cat: 'Math',     lvl: 3, q: 'What is the square root of 144?', o: ['10', '11', '12', '14'], a: 2 },
  { cat: 'Food',     lvl: 3, q: 'Which country is the birthplace of pizza?', o: ['France', 'Greece', 'Italy', 'Spain'], a: 2 },
  { cat: 'Science',  lvl: 3, q: 'What is the chemical formula for table salt?', o: ['NaCl', 'H₂O', 'CO₂', 'O₂'], a: 0 },
  { cat: 'Space',    lvl: 3, q: 'Which planet is known as the Red Planet?', o: ['Mars', 'Venus', 'Jupiter', 'Saturn'], a: 0 },
  { cat: 'Science',  lvl: 3, q: 'What is the largest organ in the human body?', o: ['Heart', 'Skin', 'Liver', 'Brain'], a: 1 },
  { cat: 'History',  lvl: 3, q: 'Who was the first person to walk on the moon?', o: ['Yuri Gagarin', 'Buzz Aldrin', 'Neil Armstrong', 'Michael Collins'], a: 2 },
  { cat: 'Geography',lvl: 3, q: 'What is the largest hot desert in the world?', o: ['Gobi', 'Sahara', 'Mojave', 'Kalahari'], a: 1 }
];

const state = {
  difficulty: 'easy',
  questions: [],
  index: 0,
  score: 0,
  correct: 0,
  streak: 0,
  bestStreak: 0,
  answered: true,
  timeLeft: 0,
  timer: null,
  nextTimer: null,
  current: [],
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
  const pool = shuffle(QUESTIONS.filter((q) => levels.indexOf(q.lvl) !== -1));
  const picked = pool.slice(0, 10);
  // Top up from easier questions if a pool is ever too small.
  while (picked.length < 10) {
    const extra = pick(QUESTIONS.filter((q) => picked.indexOf(q) === -1));
    if (!extra) break;
    picked.push(extra);
  }
  return picked;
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

  $('#category').textContent = quiz.cat;
  $('#question-text').textContent = quiz.q;

  const card = $('#question-card');
  card.classList.remove('in');
  void card.offsetWidth;
  card.classList.add('in');

  const pairs = quiz.o.map((text, i) => ({ text: text, ok: i === quiz.a }));
  state.current = shuffle(pairs);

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
    feedback.textContent = (clicked < 0 ? '⏰ Time\'s up! ' : 'Not quite… ') + 'The answer was ' + (correctPair ? correctPair.text : '—');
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
  const titles = state.correct >= 8 ? '🏆 Trivia Champion!' : state.correct >= 5 ? '🎉 Great Job!' : '💡 Keep Exploring!';
  showModal(
    titles,
    'You got ' + state.correct + ' out of ' + state.questions.length + ' questions right for ' +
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
  title: 'Trivia Quiz',
  emoji: '🧠',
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
