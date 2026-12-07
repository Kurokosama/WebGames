'use strict';

const PUZZLES = {
easy:[{letters:'raceiot',target:25,words:['acer','acre','actor','air','arc','arctic','are','area','art','attract','car','care','career','carrier','cart','carter','cir','core','correct','create','creator','criteria','croatia','ear','era','eric','erotic','erotica','error','ira','irc','race','rare','rat','rate','ratio','rca','rear','rec','retreat','retro','rica','rice','rico','rio','root','tar','tear','terrace','terror','tier','tire','trace','tract','tractor','treat','tree','treo','tri','trio']},{letters:'aceinrt',target:25,words:['aaa','acc','accent','ace','acer','acne','acre','act','air','ana','ancient','ann','anna','anne','annie','ant','antenna','anti','arc','arctic','are','area','arena','art','ata','ate','ati','attract','can','cancer','cant','car','care','career','carrier','cart','carter','cat','certain','cia','create','criteria','ear','earn','eat','entrance','era','ian','interact','intranet','ira','iran','nat','ncaa','near','race','rain','ran','rare','rat','rate','rca','rear','retain','retreat','rica','rna','tan','tar','tea','tear','tenant','terrace','terrain','trace','tract','train','trainer','trance','treat']}],
medium:[{letters:'aeilnrt',target:45,words:['aaa','aerial','air','airline','ala','alan','alert','ali','alien','all','allan','allen','alt','alter','alternate','ana','anal','ann','anna','anne','annie','ant','antenna','anti','are','area','arena','art','ata','ate','ati','atlanta','ear','earl','earlier','earn','eat','era','eternal','ian','initial','internal','intranet','ira','iran','italia','italian','lan','lane','lat','late','later','latin','latina','latter','lean','learn','linear','nail','nat','near','rail','rain','ran','rare','rat','rate','real','rear','relate','rental','retail','retailer','retain','retreat','rna','tail','tale','talent','tall','tan','tar','tea','tear','tenant','terrain','trail','trailer','train','trainer','treat','trial']},{letters:'saeinot',target:45,words:['asia','asian','asin','asn','ass','assess','asset','assets','assist','assistant','assists','ease','east','entities','eos','est','estate','estates','estonia','inns','ins','instant','intense','isa','iso','issn','ist','its','nasa','nations','nest','nissan','noise','nose','notes','oasis','ones','ons','saint','saints','san','sans','santa','sao','sas','sat','satin','sea','sean','seas','season','seasons','seat','seats','see','seen','sees','sen','senate','sense','sent','seo','session','sessions','set','sets','sie','sin','sit','site','sites','soa','son','sons','soon','soonest','stan','stat','state','states','station','stations','stats','ste','stone','stones','taste','teens','tennessee','tennis','tension','test','tests','ties','tions','titans','tits','tones','tons']}],
hard:[{letters:'eanorst',target:70,words:['anne','antenna','are','area','areas','arena','arrest','assess','asset','assets','ate','ear','earn','ears','ease','east','easter','eastern','eat','ent','enter','enters','eos','era','error','errors','est','estate','estates','near','nearest','neo','neon','nest','net','none','nose','note','notes','notre','one','ones','rare','rate','rates','rear','reason','reasons','reno','rent','res','reset','resort','resorts','rest','restore','retreat','retro','rose','roses','roster','sea','sean','seas','season','seasons','seat','seats','see','seen','sees','sen','senate','senator','senators','sense','sensor','sensors','sent','seo','ser','set','sets','soonest','starter','state','states','ste','stereo','stone','stones','store','stores','street','streets','stress','taste','tea','tear','tears','tee','teen','teens','ten','tenant','tennessee','tent','terror','test','tests','toe','tone','toner','tones','treat','tree','trees','treo']},{letters:'taeinrs',target:70,words:['ant','antenna','anti','arrest','art','artist','artists','arts','asset','assets','assist','assistant','assists','ata','ate','ati','east','easter','eastern','eat','ent','enter','enters','entire','entities','entries','est','estate','estates','insert','instant','int','intense','intent','inter','interest','interests','internet','intranet','ist','its','nat','nearest','nest','net','rat','rate','rates','rats','rent','reset','resist','resistant','rest','retain','retreat','saint','saints','santa','sat','satin','seat','seats','senate','sent','set','sets','sister','sisters','sit','site','sites','stan','star','stars','start','starter','starts','stat','state','states','stats','ste','str','strain','street','streets','stress','tan','tar','taste','tea','tear','tears','tee','teen','teens','ten','tenant','tennessee','tennis','tent','terrain','test','tests','tie','tier','ties','tin','tire','tires','tit','titans','tits','titten','train','trainer','trainers','trains','trans','transit','treat','tree','trees','tri','tries']}]
};

const BEST_KEY = 'best-spelling-bee';

const RANKS = [
  { name: 'Pollen Picker', at: 0 },
  { name: 'Worker Bee', at: 0.12 },
  { name: 'Honey Maker', at: 0.3 },
  { name: 'Busy Bee', at: 0.5 },
  { name: 'Hive Hero', at: 0.72 },
  { name: 'Queen Bee', at: 1 }
];

let state = null;

function init(diff) {
  const pool = PUZZLES[diff];
  const puzzle = pick(pool);
  state = {
    diff,
    puzzle,
    center: puzzle.letters[0],
    hive: puzzle.letters.split(''),
    words: new Set(puzzle.words),
    target: puzzle.target,
    found: [],
    typed: [],
    score: 0,
    best: Number(localStorage.getItem(BEST_KEY)) || 0,
    status: 'playing',
    hints: 3
  };
  buildBoard();
  bindKeys();
  updateWord();
  updateStats();
  updateProgress();
  setMessage('Spell words with the golden letter. Ready?');
}

function setMessage(text, kind) {
  const el = $('#message');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'game-message' + (kind ? ' sb-msg-' + kind : '');
}

function makeCell(letter, isCenter) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sb-cell' + (isCenter ? ' sb-center' : '');
  btn.textContent = letter.toUpperCase();
  btn.dataset.letter = letter;
  btn.setAttribute('aria-label', isCenter ? 'Golden centre letter ' + letter.toUpperCase() : 'Letter ' + letter.toUpperCase());
  btn.addEventListener('click', () => addLetter(letter));
  return btn;
}

function buildBoard() {
  const board = $('#board');
  board.innerHTML = '';

  const progress = document.createElement('div');
  progress.className = 'sb-progress';
  progress.innerHTML = '<div class="sb-meter"><div class="sb-meter-fill" id="sb-fill"></div></div><span class="sb-target" id="sb-target">Target ' + state.target + '</span>';
  board.appendChild(progress);

  const word = document.createElement('div');
  word.className = 'sb-word';
  word.id = 'sb-word';
  word.setAttribute('aria-live', 'polite');
  board.appendChild(word);

  const hive = document.createElement('div');
  hive.className = 'sb-hive';
  const centerBtn = makeCell(state.center, true);
  centerBtn.style.left = '50%';
  centerBtn.style.top = '50%';
  hive.appendChild(centerBtn);
  const outer = state.hive.slice(1);
  outer.forEach((letter, i) => {
    const cell = makeCell(letter, false);
    const angle = ((i * 60 - 90) * Math.PI) / 180;
    cell.style.left = 50 + Math.cos(angle) * 37 + '%';
    cell.style.top = 50 + Math.sin(angle) * 37 + '%';
    hive.appendChild(cell);
  });
  board.appendChild(hive);

  const actions = document.createElement('div');
  actions.className = 'sb-actions';
  const shuffleBtn = document.createElement('button');
  shuffleBtn.type = 'button';
  shuffleBtn.className = 'sb-action';
  shuffleBtn.innerHTML = '🔀<span>Shuffle</span>';
  shuffleBtn.addEventListener('click', shuffleHive);
  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'sb-action';
  delBtn.innerHTML = '⌫<span>Delete</span>';
  delBtn.addEventListener('click', deleteLetter);
  const enterBtn = document.createElement('button');
  enterBtn.type = 'button';
  enterBtn.className = 'sb-action sb-enter';
  enterBtn.innerHTML = '↵<span>Enter</span>';
  enterBtn.addEventListener('click', submitWord);
  actions.appendChild(shuffleBtn);
  actions.appendChild(delBtn);
  actions.appendChild(enterBtn);
  board.appendChild(actions);

  const foundPanel = document.createElement('div');
  foundPanel.className = 'sb-found-panel';
  foundPanel.innerHTML = '<div class="sb-found-head"><span>Found words</span><b id="sb-found-count">0</b></div><div class="sb-found" id="sb-found"></div>';
  board.appendChild(foundPanel);
}

function addLetter(letter) {
  if (!state || state.status !== 'playing') return;
  if (state.typed.length >= 12) return;
  state.typed.push(letter);
  updateWord();
  const cells = $$('.sb-cell');
  const cell = cells.find((c) => c.dataset.letter === letter && !c.classList.contains('sb-pop'));
  if (cell) {
    cell.classList.add('sb-pop');
    setTimeout(() => cell.classList.remove('sb-pop'), 260);
  }
}

function deleteLetter() {
  if (!state || state.status !== 'playing' || !state.typed.length) return;
  state.typed.pop();
  updateWord();
}

function updateWord() {
  const el = $('.sb-word');
  if (!el) return;
  el.textContent = state.typed.length ? state.typed.join('').toUpperCase() : 'tap letters…';
  el.classList.toggle('sb-empty', state.typed.length === 0);
}

function submitWord() {
  if (!state || state.status !== 'playing') return;
  const word = state.typed.join('');
  state.typed = [];
  updateWord();
  if (word.length < 3) {
    return rejectWord('A word needs at least three letters.');
  }
  if (!word.includes(state.center)) {
    return rejectWord('Every word needs the golden centre letter ' + state.center.toUpperCase() + '.');
  }
  if (!state.words.has(word)) {
    return rejectWord('Not in this hive — try another word.');
  }
  if (state.found.some((f) => f.word === word)) {
    return rejectWord('Already found that one!');
  }

  const unique = new Set(word.split(''));
  const pangram = unique.size === 7;
  let pts = word.length === 4 ? 1 : word.length;
  if (pangram) pts += 7;
  state.score += pts;
  state.found.push({ word, pts, pangram });
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(BEST_KEY, String(state.best));
  }
  addFoundRow(word, pts, pangram);
  floatPoints('+' + pts);
  updateStats();
  updateProgress();
  if (pangram) {
    setMessage('🐝 PANGRAM! ' + word.toUpperCase() + ' +7 bonus!', 'pangram');
    burstConfetti();
  } else {
    setMessage('Nice! ' + word.toUpperCase() + ' +' + pts, 'good');
  }
  if (state.score >= state.target) {
    winGame();
  }
}

function rejectWord(text) {
  setMessage(text, 'error');
  const el = $('.sb-word');
  if (el) {
    el.classList.remove('sb-shake');
    void el.offsetWidth;
    el.classList.add('sb-shake');
    setTimeout(() => el.classList.remove('sb-shake'), 420);
  }
}

function addFoundRow(word, pts, pangram) {
  const list = $('.sb-found');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'sb-found-word' + (pangram ? ' sb-pangram' : '');
  row.innerHTML = '<span>' + word.toUpperCase() + '</span><b>+' + pts + '</b>';
  list.insertBefore(row, list.firstChild);
  const count = $('.sb-found-count');
  if (count) count.textContent = String(state.found.length);
}

function floatPoints(text) {
  const board = $('#board');
  if (!board) return;
  const span = document.createElement('span');
  span.className = 'sb-float';
  span.textContent = text;
  board.appendChild(span);
  setTimeout(() => span.remove(), 900);
}

function shuffleHive() {
  if (!state || state.status !== 'playing') return;
  const outer = state.hive.slice(1);
  shuffle(outer);
  state.hive = [state.center, ...outer];
  const hive = $('.sb-hive');
  if (!hive) return;
  const cells = $$('.sb-cell').filter((c) => !c.classList.contains('sb-center'));
  cells.forEach((cell, i) => {
    cell.dataset.letter = outer[i];
    cell.textContent = outer[i].toUpperCase();
    cell.classList.remove('sb-pop');
    void cell.offsetWidth;
    cell.classList.add('sb-pop');
  });
  setMessage('Hive shuffled — the golden letter stays put!');
}

function updateStats() {
  if (!state) return;
  $('#score').textContent = String(state.score);
  $('#words').textContent = String(state.found.length);
  $('#best').textContent = state.best ? String(state.best) : '—';
  const rank = getRank();
  $('#rank').textContent = rank.name;
}

function getRank() {
  const ratio = state.target ? state.score / state.target : 0;
  let rank = RANKS[0];
  for (const r of RANKS) if (ratio >= r.at) rank = r;
  return rank;
}

function updateProgress() {
  const fill = $('.sb-meter-fill');
  if (!fill) return;
  const pct = Math.min(100, (state.score / state.target) * 100);
  fill.style.width = pct + '%';
  fill.classList.toggle('sb-complete', pct >= 100);
}

function winGame() {
  if (state.status !== 'playing') return;
  state.status = 'won';
  updateStats();
  updateProgress();
  setMessage('🏆 You are the Queen Bee!', 'good');
  burstConfetti();
  showModal(
    '🐝 Queen Bee!',
    'You buzzed to ' + state.score + ' points with ' + state.found.length + ' words. Target was ' + state.target + '.',
    'Play Again',
    () => init(state ? state.diff : 'easy')
  );
}

function bindKeys() {
  if (window.__sbKeys) return;
  window.__sbKeys = true;
  document.addEventListener('keydown', (e) => {
    if (!state) return;
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      submitWord();
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      deleteLetter();
      return;
    }
    if (/^[a-zA-Z]$/.test(e.key)) {
      const ch = e.key.toLowerCase();
      if (state.hive.includes(ch)) addLetter(ch);
    }
  });
}

initGameFrame({
  title: 'Spelling Bee',
  emoji: '🐝',
  difficulties: [
    { value: 'easy', label: 'Easy', default: true },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' }
  ],
  onRestart: () => init(state ? state.diff : 'easy'),
  onDifficulty: (d) => init(d)
});

init('easy');
