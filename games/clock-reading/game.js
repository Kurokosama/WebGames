'use strict';

let state = null;

/* ================================================================
   Clock Smart — read the analog clock, or set its hands. Ten rounds
   alternate READ (odd rounds) and SET (even rounds). A round that
   misses the soft timer or a wrong choice only resets the streak.
   Best = highest run score (correct points + streak bonus).
   ================================================================ */
const ROUNDS = 10;
const BEST_KEY = 'best-clock-reading';
const FONT = '"Baloo 2", "Trebuchet MS", "Segoe UI", sans-serif';
const NEAR_HOUR = [55, 50, 5, 10, 45, 40, 15, 20];
const DIFFS = {
  easy:   { step: 5, readMs: 20000, setMs: 30000, tricky: false },
  medium: { step: 1, readMs: 16000, setMs: 26000, tricky: false },
  hard:   { step: 1, readMs: 13000, setMs: 22000, tricky: true }
};

let generation = 0;
let timers = [];
let canvasEl = null;
let ctx = null;

/* ---------- timers: every timeout goes through later() and a generation guard ---------- */
function clearTimers() {
  timers.forEach((entry) => clearTimeout(entry.id));
  timers = [];
}
function later(fn, ms) {
  const entry = { id: 0, gen: state ? state.gen : generation };
  entry.id = setTimeout(() => {
    timers = timers.filter((t) => t !== entry);
    if (!state || state.gen !== entry.gen) return;
    fn();
  }, ms);
  timers.push(entry);
  return entry.id;
}

/* ---------- small helpers ---------- */
function wrapHour(h) { return ((h - 1 + 12) % 12) + 1; }
function fmt(h, m) { return h + ':' + (m < 10 ? '0' + m : String(m)); }
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function setText(id, value) { const el = document.getElementById(id); if (el) el.textContent = String(value); }
function toggle(id, show) { const el = document.getElementById(id); if (el) el.classList.toggle('hidden', !show); }
function readBest() {
  try {
    const n = parseInt(localStorage.getItem(BEST_KEY), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) { return 0; }
}
function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch (e) { /* storage may be unavailable */ } }

/* ---------- canvas ---------- */
function setupCanvas() {
  canvasEl = document.getElementById('clock-canvas');
  ctx = null;
  if (canvasEl && typeof canvasEl.getContext === 'function') {
    try { ctx = canvasEl.getContext('2d'); } catch (e) { ctx = null; }
  }
  if (ctx) drawClock(12, 0);
}

function drawClock(hour, minute) {
  if (!ctx) return;
  const W = 320, cx = 160, cy = 160, R = 132;
  const h = wrapHour(hour), m = clamp(minute, 0, 59);

  ctx.clearRect(0, 0, W, W);
  // warm halo, blue rim, cream face
  ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, Math.PI * 2); ctx.fillStyle = '#ffe9c4'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = '#4a90c4'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, R - 12, 0, Math.PI * 2); ctx.fillStyle = '#fffdf6'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, R - 12, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(51, 80, 94, 0.12)'; ctx.lineWidth = 2; ctx.stroke();

  // 60 minute ticks, longer and darker on the 5-minute marks
  ctx.lineCap = 'round';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const major = i % 5 === 0;
    const r1 = R - 19, r2 = major ? R - 32 : R - 25;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.strokeStyle = major ? '#33505e' : '#b9cbd3';
    ctx.lineWidth = major ? 4 : 2;
    ctx.stroke();
  }

  // the twelve numerals
  ctx.fillStyle = '#33505e';
  ctx.font = '800 25px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let n = 1; n <= 12; n++) {
    const a = (n / 12) * Math.PI * 2 - Math.PI / 2;
    const nr = R - 55;
    ctx.fillText(String(n), cx + Math.cos(a) * nr, cy + Math.sin(a) * nr + 1);
  }

  // hour hand creeps forward as the minutes pass; minute hand is coral
  const hourA = ((h % 12) + m / 60) * (Math.PI / 6) - Math.PI / 2;
  const minA = m * (Math.PI / 30) - Math.PI / 2;
  ctx.strokeStyle = 'rgba(51, 80, 94, 0.14)';
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(cx + 5, cy + 6); ctx.lineTo(cx + 5 + Math.cos(hourA) * (R * 0.5), cy + 6 + Math.sin(hourA) * (R * 0.5)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx + 4, cy + 5); ctx.lineTo(cx + 4 + Math.cos(minA) * (R * 0.72), cy + 5 + Math.sin(minA) * (R * 0.72)); ctx.stroke();
  ctx.strokeStyle = '#33505e';
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(hourA) * (R * 0.48), cy + Math.sin(hourA) * (R * 0.48)); ctx.stroke();
  ctx.strokeStyle = '#ff7e67';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(minA) * (R * 0.71), cy + Math.sin(minA) * (R * 0.71)); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fillStyle = '#4a90c4'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
}

/* ---------- puzzle building ---------- */
function sampleTime(cfg) {
  let m;
  if (cfg.tricky) m = pick(NEAR_HOUR);
  else if (cfg.step === 5) m = randInt(0, 11) * 5;
  else m = randInt(0, 59);
  return { h: randInt(1, 12), m };
}

function buildChoices(t, cfg) {
  const opts = [{ h: t.h, m: t.m, ok: true }];
  const cands = [
    { h: wrapHour(t.h + 1), m: t.m },
    { h: wrapHour(t.h - 1), m: t.m },
    { h: t.h, m: (t.m + cfg.step) % 60 },
    { h: t.h, m: (t.m + 60 - cfg.step) % 60 }
  ];
  if (cfg.tricky) {
    cands.push({ h: wrapHour(t.h + 1), m: (t.m + 5) % 60 });
    cands.push({ h: wrapHour(t.h - 1), m: (t.m + 55) % 60 });
  }
  shuffle(cands).forEach((c) => {
    if (opts.length >= 3) return;
    if (c.h === t.h && c.m === t.m) return;
    if (opts.some((o) => o.h === c.h && o.m === c.m)) return;
    opts.push({ h: c.h, m: c.m, ok: false });
  });
  let k = 2;
  while (opts.length < 3) {
    const c = { h: wrapHour(t.h + k), m: t.m };
    k += 1;
    if (!opts.some((o) => o.h === c.h && o.m === c.m)) opts.push({ h: c.h, m: c.m, ok: false });
  }
  return shuffle(opts);
}

function buildStart(t, cfg) {
  const h = wrapHour(t.h + pick([1, -1, 2, -2]));
  let m = (t.m + cfg.step * pick([-2, -1, 1, 2]) + 60) % 60;
  if (h === t.h && m === t.m) m = (m + cfg.step) % 60;
  return { h, m };
}

/* ---------- HUD ---------- */
function syncHud() {
  if (!state) return;
  setText('round', state.round);
  setText('streak', state.streak);
  setText('score', state.score);
  setText('best', state.best > 0 ? state.best : '—');
}
function updateTimer() {
  const S = state;
  if (!S) return;
  const pct = clamp(S.leftMs / S.totalMs, 0, 1) * 100;
  const fill = document.getElementById('timer-fill');
  if (fill) {
    fill.style.width = pct.toFixed(1) + '%';
    fill.classList.toggle('low', pct <= 25);
  }
}

/* ---------- round flow ---------- */
function startRound() {
  const S = state;
  if (!S) return;
  const cfg = S.cfg, n = S.round;
  const type = n % 2 === 1 ? 'read' : 'set';
  const target = sampleTime(cfg);
  const choices = type === 'read' ? buildChoices(target, cfg) : [];
  S.roundData = { type, target, choices };
  S.phase = 'play';
  S.roundId += 1;
  S.player = null;
  S.leftMs = S.totalMs = type === 'read' ? cfg.readMs : cfg.setMs;
  syncHud();

  toggle('choices', type === 'read');
  toggle('hand-controls', type === 'set');
  toggle('set-readout', type === 'set');
  const box = document.getElementById('choices');
  if (box) {
    box.innerHTML = '';
    if (type === 'read') {
      choices.forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn choice-btn';
        btn.textContent = fmt(opt.h, opt.m);
        btn.setAttribute('aria-label', 'Answer ' + fmt(opt.h, opt.m));
        btn.addEventListener('click', () => choose(btn, opt));
        box.appendChild(btn);
      });
    }
  }

  if (type === 'read') {
    setText('prompt', 'What time does the clock show?');
    setText('feedback', '👀 Look closely at both hands. Where do they point?');
    drawClock(target.h, target.m);
    if (canvasEl) canvasEl.setAttribute('aria-label', 'Analog clock with an hour hand and a minute hand. Choose the digital time that matches.');
  } else {
    S.player = buildStart(target, cfg);
    setText('prompt', 'Set the clock to ' + fmt(target.h, target.m));
    setText('feedback', '🖐️ Turn each hand until your clock matches the target time.');
    setText('minute-down', '− ' + cfg.step + ' min');
    setText('minute-up', '+ ' + cfg.step + ' min');
    drawPlayer();
    if (canvasEl) canvasEl.setAttribute('aria-label', 'Your clock. Use the hand buttons to match the target time.');
  }
  updateTimer();
  later(() => tick(S.roundId), 100);
}

function drawPlayer() {
  const S = state;
  if (!S || !S.player) return;
  drawClock(S.player.h, S.player.m);
  setText('set-readout', 'Your clock shows ' + fmt(S.player.h, S.player.m));
}

function tick(token) {
  const S = state;
  if (!S || S.phase !== 'play' || S.roundId !== token) return;
  S.leftMs = Math.max(0, S.leftMs - 100);
  updateTimer();
  if (S.leftMs <= 0) { timeUp(); return; }
  later(() => tick(token), 100);
}

function choose(btn, opt) {
  const S = state;
  if (!S || S.phase !== 'play' || S.roundData.type !== 'read') return;
  if (opt.ok) { btn.classList.add('good'); resolve(true); return; }
  btn.classList.add('bad');
  btn.disabled = true;
  resolve(false);
}

function changeHand(which, dir) {
  const S = state;
  if (!S || S.phase !== 'play' || S.roundData.type !== 'set' || !S.player) return;
  if (which === 'hour') S.player.h = wrapHour(S.player.h + dir);
  else S.player.m = (S.player.m + dir * S.cfg.step + 60) % 60;
  drawPlayer();
  const t = S.roundData.target;
  if (S.player.h === t.h && S.player.m === t.m) resolve(true);
}

function resolve(correct) {
  const S = state;
  if (!S || S.phase !== 'play') return;
  S.phase = 'reveal';
  const d = S.roundData, t = d.target, text = fmt(t.h, t.m);
  let points = 0, msg;

  if (correct) {
    S.streak += 1;
    S.maxStreak = Math.max(S.maxStreak, S.streak);
    S.correct += 1;
    points = 10 + Math.min(10, (S.streak - 1) * 2);
    S.score += points;
    if (S.score > S.best) { S.best = S.score; S.newRecord = true; saveBest(S.best); }
    msg = (d.type === 'read' ? '⏰ Right on time! It is ' : '⏰ Perfect hands! It is ') + text + '. +' + points + ' points!';
    if (S.streak >= 3) msg += ' 🔥 Streak ' + S.streak + '!';
  } else {
    S.streak = 0;
    msg = 'Good try! The clock shows ' + text + '. Streak restarts — you have got the next one!';
  }

  if (d.type === 'read') {
    const box = document.getElementById('choices');
    if (box) {
      Array.from(box.children).forEach((b, i) => {
        const o = d.choices[i];
        if (o && o.ok) b.classList.add('good');
        b.disabled = true;
      });
    }
  } else {
    drawClock(t.h, t.m);
  }
  setText('feedback', msg);
  syncHud();
  updateTimer();
  const token = S.roundId;
  later(() => advance(token), correct ? 1100 : 1700);
}

function timeUp() {
  const S = state;
  if (!S || S.phase !== 'play') return;
  S.phase = 'reveal';
  S.streak = 0;
  const d = S.roundData, t = d.target, text = fmt(t.h, t.m);
  if (d.type === 'read') {
    const box = document.getElementById('choices');
    if (box) {
      Array.from(box.children).forEach((b, i) => {
        if (d.choices[i] && d.choices[i].ok) b.classList.add('good');
        b.disabled = true;
      });
    }
  } else {
    drawClock(t.h, t.m);
  }
  setText('feedback', d.type === 'read'
    ? 'Time is up! The clock shows ' + text + '. Take a breath and try the next one!'
    : 'Time is up! The target was ' + text + '. You will get the next one!');
  syncHud();
  updateTimer();
  const token = S.roundId;
  later(() => advance(token), 1700);
}

function advance(token) {
  const S = state;
  if (!S || S.phase !== 'reveal' || S.roundId !== token) return;
  if (S.round >= ROUNDS) { finish(); return; }
  S.round += 1;
  startRound();
}

function finish() {
  const S = state;
  if (!S) return;
  S.phase = 'done';
  clearTimers();
  syncHud();
  const title = S.correct === ROUNDS ? '🌟 Perfect Timing!'
    : S.correct >= 7 ? '⏰ Right on Time!'
      : S.correct >= 4 ? '⏰ Time Flies!' : '⏰ Nice Practice!';
  let text = 'You got ' + S.correct + ' of ' + ROUNDS + ' clocks right and scored ' + S.score + ' points. Longest streak: ' + S.maxStreak + '.';
  if (S.newRecord) text += ' That is a new best score! 🏆';
  else if (S.best > 0) text += ' Your best score is ' + S.best + '.';
  text += ' Play again for a fresh mix of clock puzzles!';
  if (typeof burstConfetti === 'function') burstConfetti();
  showModal(title, text, 'Play Again', () => init(S.diff));
}

/* ---------- lifecycle ---------- */
function init(diff) {
  clearTimers();
  generation += 1;
  hideModal();
  const key = DIFFS[diff] ? diff : 'easy';
  state = {
    gen: generation, diff: key, cfg: DIFFS[key],
    round: 1, roundId: 0, phase: 'play',
    streak: 0, maxStreak: 0, score: 0, correct: 0, newRecord: false,
    best: readBest(), roundData: null, player: null,
    leftMs: 0, totalMs: 1
  };
  setupCanvas();
  syncHud();
  startRound();
}

/* ---------- inputs ---------- */
document.getElementById('hour-down').addEventListener('click', () => changeHand('hour', -1));
document.getElementById('hour-up').addEventListener('click', () => changeHand('hour', 1));
document.getElementById('minute-down').addEventListener('click', () => changeHand('minute', -1));
document.getElementById('minute-up').addEventListener('click', () => changeHand('minute', 1));

initGameFrame({
  title: 'Clock Smart',
  emoji: '🕐',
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
