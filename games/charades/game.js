/* Charades — an actor mimes a secret word; you guess it from four choices. */
(function () {
  'use strict';

  var W = 900;
  var H = 560;
  var BEST_KEY = 'best-charades';

  var DIFFS = {
    easy: { cards: 10, time: 9.0, mult: 1.0 },
    medium: { cards: 10, time: 7.0, mult: 1.15 },
    hard: { cards: 12, time: 5.5, mult: 1.3 }
  };

  var WORDS = [
    { word: 'Cat', cat: 'Animals', emoji: '🐱', acts: ['paws', 'wave', 'curl'] },
    { word: 'Dog', cat: 'Animals', emoji: '🐶', acts: ['paws', 'wag', 'sniff'] },
    { word: 'Elephant', cat: 'Animals', emoji: '🐘', acts: ['trunk', 'stomp', 'flap'] },
    { word: 'Monkey', cat: 'Animals', emoji: '🐵', acts: ['scratch', 'swing', 'peel'] },
    { word: 'Penguin', cat: 'Animals', emoji: '🐧', acts: ['waddle', 'flap', 'slide'] },
    { word: 'Shark', cat: 'Animals', emoji: '🦈', acts: ['fin', 'chomp', 'swim'] },
    { word: 'Robot', cat: 'Characters', emoji: '🤖', acts: ['stiff', 'beep', 'point'] },
    { word: 'Dragon', cat: 'Characters', emoji: '🐲', acts: ['breathe', 'flap', 'stomp'] },
    { word: 'Wizard', cat: 'Characters', emoji: '🧙', acts: ['spell', 'point', 'bow'] },
    { word: 'Pirate', cat: 'Characters', emoji: '🏴‍☠️', acts: ['patch', 'sword', 'laugh'] },
    { word: 'Swimming', cat: 'Actions', emoji: '🏊', acts: ['stroke', 'kick', 'breathe'] },
    { word: 'Dancing', cat: 'Actions', emoji: '💃', acts: ['twirl', 'clap', 'kick'] },
    { word: 'Sleeping', cat: 'Actions', emoji: '😴', acts: ['yawn', 'pillow', 'snore'] },
    { word: 'Cooking', cat: 'Actions', emoji: '🍳', acts: ['stir', 'flip', 'taste'] },
    { word: 'Juggling', cat: 'Actions', emoji: '🤹', acts: ['toss', 'catch', 'toss'] },
    { word: 'Painting', cat: 'Actions', emoji: '🎨', acts: ['brush', 'point', 'admire'] },
    { word: 'Fishing', cat: 'Actions', emoji: '🎣', acts: ['cast', 'reel', 'hold'] },
    { word: 'Surfing', cat: 'Actions', emoji: '🏄', acts: ['balance', 'crouch', 'point'] },
    { word: 'Sneezing', cat: 'Actions', emoji: '🤧', acts: ['sniff', 'hunch', 'burst'] },
    { word: 'Umbrella', cat: 'Objects', emoji: '☂️', acts: ['open', 'hold', 'twirl'] },
    { word: 'Guitar', cat: 'Objects', emoji: '🎸', acts: ['strum', 'point', 'shrug'] },
    { word: 'Balloon', cat: 'Objects', emoji: '🎈', acts: ['blow', 'tie', 'float'] },
    { word: 'Bicycle', cat: 'Objects', emoji: '🚲', acts: ['pedal', 'bell', 'turn'] },
    { word: 'Rocket', cat: 'Objects', emoji: '🚀', acts: ['crouch', 'launch', 'spin'] },
    { word: 'Clock', cat: 'Objects', emoji: '⏰', acts: ['tick', 'point', 'ring'] },
    { word: 'Phone', cat: 'Objects', emoji: '📱', acts: ['ring', 'hold', 'tap'] },
    { word: 'Doctor', cat: 'Jobs', emoji: '🩺', acts: ['listen', 'check', 'point'] },
    { word: 'Chef', cat: 'Jobs', emoji: '👨‍🍳', acts: ['chop', 'stir', 'taste'] },
    { word: 'Astronaut', cat: 'Jobs', emoji: '👨‍🚀', acts: ['float', 'wave', 'helmet'] },
    { word: 'Magician', cat: 'Jobs', emoji: '🎩', acts: ['hat', 'spell', 'reveal'] },
    { word: 'Firefighter', cat: 'Jobs', emoji: '🧑‍🚒', acts: ['hose', 'climb', 'shout'] },
    { word: 'Soccer', cat: 'Sports', emoji: '⚽', acts: ['kick', 'head', 'celebrate'] },
    { word: 'Tennis', cat: 'Sports', emoji: '🎾', acts: ['swing', 'serve', 'bounce'] },
    { word: 'Basketball', cat: 'Sports', emoji: '🏀', acts: ['dribble', 'shoot', 'cheer'] },
    { word: 'Skateboarding', cat: 'Sports', emoji: '🛹', acts: ['balance', 'kick', 'jump'] },
    { word: 'Boxing', cat: 'Sports', emoji: '🥊', acts: ['jab', 'bob', 'win'] },
    { word: 'Skiing', cat: 'Sports', emoji: '🎿', acts: ['crouch', 'poles', 'turn'] },
    { word: 'Happy', cat: 'Feelings', emoji: '😄', acts: ['jump', 'clap', 'grin'] },
    { word: 'Scared', cat: 'Feelings', emoji: '😱', acts: ['freeze', 'shake', 'hide'] },
    { word: 'Angry', cat: 'Feelings', emoji: '😠', acts: ['stomp', 'fist', 'fume'] },
    { word: 'Sleepy', cat: 'Feelings', emoji: '🥱', acts: ['yawn', 'stretch', 'slump'] },
    { word: 'Love', cat: 'Feelings', emoji: '❤️', acts: ['hug', 'point', 'smile'] }
  ];

  var state = {
    cfg: DIFFS.easy,
    diff: 'easy',
    phase: 'play',
    card: 0,
    total: 10,
    cardTimer: 9,
    score: 0,
    streak: 0,
    best: 0,
    word: null,
    options: [],
    answerIdx: -1,
    revealed: false,
    revealTimer: 0,
    msg: '',
    msgColor: '#ffe4b8',
    msgTimer: 0,
    actT: 0,
    actFrame: 0,
    sparkles: [],
    shake: 0,
    modal: null,
    result: null
  };

  var canvas = null;
  var ctx = null;

  function el(id) { return document.getElementById(id); }

  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function loadBest() {
    try {
      var v = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
      return isNaN(v) ? 0 : v;
    } catch (e) { return 0; }
  }

  function saveBest(score, won) {
    var best = loadBest();
    if (score > best) {
      best = Math.round(score);
      try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {}
    } else if (won) {
      best = Math.max(best, Math.round(score));
    }
    return Math.round(best);
  }

  function showLocalModal(title, text, btnText, onPlayAgain) {
    state.modal = { title: title, text: text, btn: btnText };
    if (typeof window.showModal === 'function') {
      window.showModal(title, text, btnText, onPlayAgain);
      return;
    }
    var t = el('modal-title'), m = el('modal-text'), b = el('modal-btn'), box = el('modal');
    if (t) t.textContent = title;
    if (m) m.textContent = text;
    if (b) { b.textContent = btnText; b.onclick = onPlayAgain; }
    if (box) box.classList.remove('hidden');
  }

  function hideModal() {
    if (typeof window.hideModal === 'function') { window.hideModal(); }
    var box = el('modal');
    if (box) box.classList.add('hidden');
  }

  /* ---------- card flow ---------- */
  function nextCard() {
    var cfg = state.cfg;
    state.card += 1;
    if (state.card >= state.total) { finish(); return; }
    startCard();
  }

  function startCard() {
    var card = pick(WORDS);
    state.word = card;
    state.actT = 0;
    state.actFrame = 0;
    state.revealed = false;
    state.revealTimer = 0;
    state.cardTimer = state.cfg.time;
    state.answerIdx = -1;

    var distractors = WORDS.filter(function (w) {
      return w.word !== card.word && w.cat === card.cat;
    });
    if (distractors.length < 3) {
      distractors = distractors.concat(WORDS.filter(function (w) {
        return w.word !== card.word && w.cat !== card.cat;
      }));
    }
    shuffle(distractors);
    var opts = [card].concat(distractors.slice(0, 3));
    shuffle(opts);
    state.options = opts;
    state.answerIdx = opts.indexOf(card);
    state.phase = 'play';
    state.msg = '';
    state.msgTimer = 0;
    syncStats();
    syncButtons();
  }

  function answer(idx) {
    if (state.phase !== 'play') { return false; }
    idx = Number(idx);
    if (isNaN(idx) || idx < 0 || idx >= 4) { return false; }
    var correct = idx === state.answerIdx;
    if (correct) {
      state.streak += 1;
      var gain = 100 + Math.round(state.cardTimer * 10) + state.streak * 15;
      state.score += gain;
      state.msg = 'Correct! +' + gain;
      state.msgColor = '#b8ffcf';
      state.msgTimer = 1.4;
      for (var i = 0; i < 14; i++) {
        state.sparkles.push({
          x: 450 + (Math.random() - 0.5) * 260,
          y: 250 + (Math.random() - 0.5) * 120,
          vx: (Math.random() - 0.5) * 240,
          vy: -120 - Math.random() * 220,
          t: 0.8, color: pick(['#ffd66e', '#ff8fb1', '#8fe3ff', '#c8ffb0'])
        });
      }
    } else {
      state.streak = 0;
      state.msg = 'Not quite — it was ' + state.word.word + '!';
      state.msgColor = '#ffc4c4';
      state.msgTimer = 1.5;
      state.shake = 0.5;
    }
    state.answerIdx = idx;
    state.revealed = true;
    state.revealTimer = correct ? 0.9 : 1.3;
    state.phase = 'reveal';
    syncStats();
    syncButtons();
    return correct;
  }

  function finish() {
    state.phase = 'over';
    state.card = state.total;
    var score = Math.round(state.score * state.cfg.mult);
    state.result = { score: score, cards: state.total };
    var best = saveBest(score, true);
    state.best = best;
    var title;
    if (score >= 1300) title = '🏆 Charades Champion!';
    else if (score >= 750) title = '✨ Star Performer!';
    else title = '🎭 Good Try!';
    var text = 'You scored ' + score + ' points across ' + state.total + ' cards. Best: ' + best + '.';
    showLocalModal(title, text, 'Play Again', function () { newGame(state.diff); });
    syncStats();
  }

  function newGame(diffKey) {
    diffKey = DIFFS[diffKey] ? diffKey : 'easy';
    state.diff = diffKey;
    state.cfg = DIFFS[diffKey];
    state.phase = 'play';
    state.total = state.cfg.cards;
    state.card = 0;
    state.score = 0;
    state.streak = 0;
    state.best = loadBest();
    state.sparkles = [];
    state.modal = null;
    state.result = null;
    state.shake = 0;
    hideModal();
    startCard();
    syncStats();
  }

  /* ---------- update / draw ---------- */
  function update(dt) {
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.2);
    if (state.msgTimer > 0) state.msgTimer -= dt;
    for (var i = state.sparkles.length - 1; i >= 0; i--) {
      var s = state.sparkles[i];
      s.t -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 420 * dt;
      if (s.t <= 0) state.sparkles.splice(i, 1);
    }
    if (state.phase === 'play') {
      state.cardTimer = Math.max(0, state.cardTimer - dt);
      state.actT += dt;
      if (state.actT > 0.55) { state.actT = 0; state.actFrame += 1; }
      if (state.cardTimer <= 0) {
        state.streak = 0;
        state.msg = "⏰ Time's up — it was " + state.word.word + '!';
        state.msgColor = '#ffc4c4';
        state.msgTimer = 1.5;
        state.revealed = true;
        state.revealTimer = 1.3;
        state.phase = 'reveal';
        state.answerIdx = -1;
        syncButtons();
        syncStats();
      }
    } else if (state.phase === 'reveal') {
      state.revealTimer -= dt;
      if (state.revealTimer <= 0) { nextCard(); }
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawStage() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#3a1226');
    g.addColorStop(0.65, '#2a0d1c');
    g.addColorStop(1, '#170710');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // spotlights
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffe6b0';
    ctx.beginPath();
    ctx.moveTo(210, 0); ctx.lineTo(330, 0); ctx.lineTo(470, 470); ctx.lineTo(250, 470);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(630, 0); ctx.lineTo(750, 0); ctx.lineTo(700, 470); ctx.lineTo(500, 470);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    // stage floor
    ctx.fillStyle = '#4b1a2d';
    ctx.fillRect(0, 470, W, H - 470);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (var i = 0; i < 9; i++) {
      ctx.fillRect(30 + i * 100, 470, 2, H - 470);
    }

    // curtains
    ctx.fillStyle = '#7d1030';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(130, 0); ctx.quadraticCurveTo(90, 240, 130, 470); ctx.lineTo(0, 470);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(W, 0); ctx.lineTo(W - 130, 0); ctx.quadraticCurveTo(W - 90, 240, W - 130, 470); ctx.lineTo(W, 470);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,140,0.35)';
    ctx.lineWidth = 3;
    for (var c = 0; c < 5; c++) {
      ctx.beginPath();
      ctx.moveTo(18 + c * 22, 0);
      ctx.quadraticCurveTo(4 + c * 22, 240, 18 + c * 22, 470);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W - 18 - c * 22, 0);
      ctx.quadraticCurveTo(W - 4 - c * 22, 240, W - 18 - c * 22, 470);
      ctx.stroke();
    }

    // stage skirt
    ctx.fillStyle = '#5d1326';
    ctx.fillRect(120, 470, W - 240, 26);
  }

  function drawActor() {
    var cx = 450;
    var groundY = 462;
    var bob = Math.sin(state.actT * 6 + state.actFrame) * 4;
    var headY = groundY - 168 + bob;
    var skin = '#ffd9b5';
    var suit = '#ff7aa8';

    ctx.save();
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#242424';

    // body
    ctx.beginPath();
    ctx.moveTo(cx, headY + 34);
    ctx.lineTo(cx, groundY - 78);
    ctx.stroke();

    // legs
    ctx.beginPath();
    ctx.moveTo(cx, groundY - 78);
    ctx.lineTo(cx - 26, groundY - 6);
    ctx.moveTo(cx, groundY - 78);
    ctx.lineTo(cx + 26, groundY - 6);
    ctx.stroke();

    // head
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(cx, headY, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a4a2a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, headY - 6, 30, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    // eyes / mouth depend on act
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(cx - 9, headY + 3, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 9, headY + 3, 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a3524d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, headY + 12, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // arms animated by act frame
    var act = state.word ? state.word.acts[state.actFrame % state.word.acts.length] : 'wave';
    var swing = Math.sin(state.actT * 10);
    ctx.strokeStyle = '#242424';
    ctx.lineWidth = 9;
    var leftEnd = { x: cx - 60, y: headY + 84 };
    var rightEnd = { x: cx + 60, y: headY + 84 };
    if (act === 'paws' || act === 'wave' || act === 'flap' || act === 'celebrate' || act === 'cheer' || act === 'win') {
      leftEnd = { x: cx - 62, y: headY - 26 + swing * 8 };
      rightEnd = { x: cx + 62, y: headY - 26 - swing * 8 };
    } else if (act === 'point' || act === 'spell' || act === 'reveal' || act === 'point2') {
      rightEnd = { x: cx + 86, y: headY + 16 };
    } else if (act === 'trunk' || act === 'hold' || act === 'hose' || act === 'helmet') {
      rightEnd = { x: cx + 40, y: headY - 4 };
      leftEnd = { x: cx - 40, y: headY - 4 };
    } else if (act === 'stomp' || act === 'kick') {
      ctx.beginPath();
      ctx.moveTo(cx + 26, groundY - 78);
      ctx.lineTo(cx + 66, groundY - 40);
      ctx.stroke();
    } else if (act === 'crouch' || act === 'slump' || act === 'hunch') {
      ctx.beginPath();
      ctx.moveTo(cx, headY + 34);
      ctx.lineTo(cx - 14, groundY - 66);
      ctx.stroke();
    } else if (act === 'yawn' || act === 'stretch' || act === 'toss') {
      leftEnd = { x: cx - 70, y: headY - 8 };
      rightEnd = { x: cx + 70, y: headY - 8 };
    } else if (act === 'fist') {
      rightEnd = { x: cx + 56, y: headY + 4 };
    } else if (act === 'hug') {
      leftEnd = { x: cx - 26, y: headY + 44 };
      rightEnd = { x: cx + 26, y: headY + 44 };
    }

    ctx.beginPath();
    ctx.moveTo(cx, headY + 44);
    ctx.lineTo(cx - 14, headY + 64);
    ctx.lineTo(leftEnd.x, leftEnd.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, headY + 44);
    ctx.lineTo(cx + 14, headY + 64);
    ctx.lineTo(rightEnd.x, rightEnd.y);
    ctx.stroke();

    // suit vest
    ctx.fillStyle = suit;
    ctx.beginPath();
    ctx.moveTo(cx - 22, headY + 42);
    ctx.lineTo(cx + 22, headY + 42);
    ctx.lineTo(cx + 16, headY + 96);
    ctx.lineTo(cx - 16, headY + 96);
    ctx.closePath();
    ctx.fill();

    // prop emoji near hand
    if (state.word) {
      ctx.save();
      ctx.font = '40px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var py = rightEnd.y - 28 + Math.sin(state.actT * 5) * 6;
      ctx.fillText(state.word.emoji, rightEnd.x + 18, py);
      ctx.restore();
    }

    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 2, 84, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHeader() {
    if (!state.word) return;
    var cardLabel = 'CARD ' + (state.card + 1) + '/' + state.total;
    var catLabel = state.word.cat.toUpperCase();

    ctx.save();
    ctx.font = '700 17px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(cardLabel, 140, 46);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd66e';
    ctx.font = '800 20px "Trebuchet MS", sans-serif';
    ctx.fillText('ACT IT OUT! — ' + catLabel, 450, 48);

    // timer bar
    var frac = state.cardTimer / state.cfg.time;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(140, 62, 620, 12, 6);
    ctx.fill();
    ctx.fillStyle = frac > 0.5 ? '#8fe3a8' : frac > 0.25 ? '#ffd66e' : '#ff8f8f';
    roundRect(140, 62, Math.max(4, 620 * frac), 12, 6);
    ctx.fill();

    // message
    if (state.msgTimer > 0 && state.msg) {
      ctx.font = '700 19px "Trebuchet MS", sans-serif';
      var tw = ctx.measureText(state.msg).width;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      roundRect(450 - tw / 2 - 22, 432, tw + 44, 42, 20);
      ctx.fill();
      ctx.fillStyle = state.msgColor;
      ctx.textAlign = 'center';
      ctx.fillText(state.msg, 450, 459);
    }
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.save();
    var sx = (Math.random() - 0.5) * state.shake * 8;
    ctx.translate(sx, 0);
    drawStage();
    drawActor();
    drawHeader();

    // sparkles
    for (var i = 0; i < state.sparkles.length; i++) {
      var s = state.sparkles[i];
      ctx.globalAlpha = Math.max(0, s.t / 0.8);
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function syncStats() {
    var c = el('stat-card');
    if (c) c.textContent = Math.min(state.card + 1, state.total) + '/' + state.total;
    var s = el('stat-score');
    if (s) s.textContent = String(Math.round(state.score * (state.phase === 'over' ? state.cfg.mult : 1)));
    var st = el('stat-streak');
    if (st) st.textContent = String(state.streak);
    var b = el('stat-best');
    if (b) b.textContent = String(state.best);
  }

  function syncButtons() {
    var btns = document.querySelectorAll ? document.querySelectorAll('.c-btn') : [];
    if (!btns || !btns.length) return;
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      var idx = Number(btn.getAttribute('data-i'));
      var opt = state.options[idx];
      btn.textContent = (idx + 1) + '. ' + (opt ? opt.word : '—');
      btn.disabled = state.phase !== 'play';
      btn.classList.remove('good', 'bad');
      if (state.phase !== 'play' && opt) {
        if (state.revealed && opt === state.word) btn.classList.add('good');
        else if (idx === state.answerIdx) btn.classList.add('bad');
      }
    }
  }

  /* ---------- boot ---------- */
  if (typeof window.initGameFrame === 'function') {
    window.initGameFrame({
      title: 'Charades',
      emoji: '🎭',
      difficulties: [
        { key: 'easy', value: 'easy', label: 'Easy' },
        { key: 'medium', value: 'medium', label: 'Medium' },
        { key: 'hard', value: 'hard', label: 'Hard' }
      ],
      defaultDifficulty: 'easy',
      onDifficulty: function (key) { newGame(key); },
      onRestart: function () { newGame(state.diff); }
    });
  }

  var cvs = el('game-canvas');
  if (cvs && cvs.getContext) {
    canvas = cvs;
    ctx = cvs.getContext('2d');
  }

  var btns = document.querySelectorAll ? document.querySelectorAll('.c-btn') : [];
  for (var bi = 0; bi < btns.length; bi++) {
    (function (btn) {
      btn.addEventListener('click', function () { answer(btn.getAttribute('data-i')); });
    })(btns[bi]);
  }
  window.addEventListener('keydown', function (e) {
    if (state.phase !== 'play') return;
    if (e.key >= '1' && e.key <= '4') {
      e.preventDefault();
      answer(Number(e.key) - 1);
    }
  });

  newGame('easy');

  var lastNow = 0;
  function loop(now) {
    if (!lastNow) lastNow = now;
    var dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    update(dt);
    draw();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(loop);
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(loop);

  window.__char = {
    state: state,
    init: newGame,
    newGame: newGame,
    update: update,
    draw: draw,
    answer: answer,
    finish: finish,
    startCard: startCard,
    cfg: DIFFS,
    W: W,
    H: H,
    WORDS: WORDS,
    currentOptions: function () { return state.options.slice(); }
  };
})();
