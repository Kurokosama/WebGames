/* Chess — UI: play against characters, game review, puzzles.
   Rules and search live in engine.js (also used as the Web Worker). */
'use strict';
(() => {
  const E = window.ChessEngine;
  const { Position, toUci, mFrom, mTo, mPromo, mFlag, WHITE, BLACK } = E;
  const $ = (s) => document.querySelector(s);
  const $all = (s) => Array.from(document.querySelectorAll(s));

  // ---------- opponents ----------
  const BOTS = [
    {
      id: 'pip', face: '🐣', name: 'Pip', rating: 400, level: { depth: 1, noise: 220, randomRate: 0.35 },
      bio: 'Just hatched. Loves moving pawns and forgets things.',
      hello: 'Peep! I only learned the rules yesterday!', take: 'Ooh, shiny! Mine now.', lose: 'Hey, I was using that!',
      check: 'Peep! Check!', blunder: 'Is that… good for me?', win: 'I won?! I WON!', lost: 'Good game! Teach me that one?',
    },
    {
      id: 'biscuit', face: '🐶', name: 'Biscuit', rating: 700, level: { depth: 2, noise: 140, randomRate: 0.15 },
      bio: 'Fetches any piece you leave lying around.',
      hello: 'Woof! Let’s play!', take: 'Fetched it!', lose: 'Aww, my squeaky toy…',
      check: 'Bark! Your king!', blunder: 'Sniff sniff… free snack?', win: 'Best walk ever!', lost: 'You’re a good human.',
    },
    {
      id: 'juniper', face: '🦊', name: 'Juniper', rating: 1000, level: { depth: 3, noise: 80, randomRate: 0.06 },
      bio: 'Sly and quick. Watch out for forks.',
      hello: 'Think you can out-fox me?', take: 'Thank you kindly.', lose: 'Clever… very clever.',
      check: 'Mind your king.', blunder: 'Oh dear. Did you mean that?', win: 'Outfoxed!', lost: 'Well played. I’ll remember that.',
    },
    {
      id: 'hoot', face: '🦉', name: 'Professor Hoot', rating: 1300, level: { depth: 4, noise: 36, randomRate: 0.02 },
      bio: 'Has read every chess book in the library. Twice.',
      hello: 'Control the centre, develop, castle. Shall we?', take: 'Elementary.', lose: 'Hmm. A fair exchange of ideas.',
      check: 'Check. Do take note.', blunder: 'Hoo! That deserves a second look.', win: 'Class dismissed.', lost: 'The student surpasses the teacher!',
    },
    {
      id: 'rook', face: '🦁', name: 'Captain Rook', rating: 1600, level: { time: 700 },
      bio: 'A fearless attacker who rarely misses a tactic.',
      hello: 'To battle!', take: 'Captured!', lose: 'A worthy strike.',
      check: 'Your king is surrounded!', blunder: 'An opening in your defences!', win: 'Victory is ours!', lost: 'I salute you, champion.',
    },
    {
      id: 'nova', face: '🐉', name: 'Nova', rating: 2000, level: { time: 2200 },
      bio: 'The final boss. Calculates far ahead and never blinks.',
      hello: 'So. You seek a challenge.', take: 'Expected.', lose: 'Interesting.',
      check: 'Check.', blunder: 'I saw that.', win: 'Come back stronger.', lost: '…Remarkable. You have beaten a dragon.',
    },
  ];
  const botById = (id) => BOTS.find((b) => b.id === id) || BOTS[1];

  const OPENINGS = [
    ['e4', 'King’s Pawn'], ['d4', 'Queen’s Pawn'], ['c4', 'English Opening'], ['Nf3', 'Réti Opening'],
    ['e4 e5', 'Open Game'], ['e4 e5 Nf3 Nc6 Bb5', 'Ruy López'], ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'],
    ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'Giuoco Piano'], ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'Two Knights Defense'],
    ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'], ['e4 e5 Nf3 Nf6', 'Petrov’s Defense'], ['e4 e5 Nf3 d6', 'Philidor Defense'],
    ['e4 e5 Nc3', 'Vienna Game'], ['e4 e5 f4', 'King’s Gambit'], ['e4 e5 Qh5', 'Wayward Queen Attack'],
    ['e4 c5', 'Sicilian Defense'], ['e4 e6', 'French Defense'], ['e4 c6', 'Caro-Kann Defense'],
    ['e4 d5', 'Scandinavian Defense'], ['e4 d6', 'Pirc Defense'], ['e4 Nf6', 'Alekhine’s Defense'], ['e4 g6', 'Modern Defense'],
    ['d4 d5', 'Closed Game'], ['d4 d5 c4', 'Queen’s Gambit'], ['d4 d5 c4 e6', 'Queen’s Gambit Declined'],
    ['d4 d5 c4 dxc4', 'Queen’s Gambit Accepted'], ['d4 d5 c4 c6', 'Slav Defense'], ['d4 d5 Bf4', 'London System'],
    ['d4 Nf6', 'Indian Defense'], ['d4 Nf6 c4 g6', 'King’s Indian Defense'], ['d4 Nf6 c4 e6 Nc3 Bb4', 'Nimzo-Indian Defense'],
    ['d4 Nf6 Bf4', 'London System'], ['d4 f5', 'Dutch Defense'],
  ];

  const CLASSES = {
    brilliant: { label: 'Brilliant', mark: '!!', color: '#1baca6' },
    best: { label: 'Best', mark: '★', color: '#81b64c' },
    excellent: { label: 'Excellent', mark: '👍', color: '#96bc4b' },
    good: { label: 'Good', mark: '✓', color: '#77915f' },
    book: { label: 'Book', mark: '📖', color: '#a88865' },
    inaccuracy: { label: 'Inaccuracy', mark: '?!', color: '#e6b02b' },
    mistake: { label: 'Mistake', mark: '?', color: '#e6842a' },
    blunder: { label: 'Blunder', mark: '??', color: '#ca3431' },
  };

  // ---------- saved data ----------
  const STORE = 'kgl.chess.v2';
  const saved = (() => {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  })();
  const settings = Object.assign({ bot: 'biscuit', color: 'w', time: '0', sound: true, evalBar: true }, saved.settings);
  const record = saved.record || {};
  const puzzleData = Object.assign({ index: 0, streak: 0, solved: [] }, saved.puzzles);
  function persist() {
    const live = mode === 'game' && game.ucis.length && !game.over;
    const data = {
      settings, record, puzzles: puzzleData,
      game: live ? {
        ucis: game.ucis, bot: game.botId, human: game.human, two: game.two,
        time: game.time, clocks: game.clocks,
      } : (mode === 'puzzle' ? saved.game : null),
    };
    saved.game = data.game;
    try { localStorage.setItem(STORE, JSON.stringify(data)); } catch (e) { /* private mode */ }
  }

  // ---------- state ----------
  let mode = 'setup';   // setup | game | review | puzzle
  let game = emptyGame();
  let viewPly = 0;      // which position of game.plies is on the board
  let flipped = false;
  let selected = -1;
  let targets = [];     // legal moves from the selected square
  let premove = null;
  let marks = new Set();
  let arrows = [];      // user drawn [from,to]
  let hint = null;      // {move, stage}
  let token = 0;        // bumps whenever pending computer replies become stale
  let review = null;
  let puzzle = null;
  let botTimer = 0;
  let evalScore = 0;

  function emptyGame() {
    const pos = new Position();
    return {
      pos, start: pos.fen(), ucis: [], plies: [], over: null, botId: settings.bot,
      human: WHITE, two: false, time: '0', clocks: null,
    };
  }

  // ---------- workers ----------
  function makeWorker() {
    const waiting = new Map();
    let w = null, seq = 0;
    function boot() {
      try {
        w = new Worker('engine.js');
        w.onmessage = (e) => {
          const done = waiting.get(e.data.id);
          if (done) { waiting.delete(e.data.id); done.resolve(e.data); }
        };
        w.onerror = () => {
          w = null;
          for (const [id, job] of waiting) { waiting.delete(id); local(job.req).then(job.resolve); }
        };
      } catch (err) { w = null; }
    }
    // fallback when workers are unavailable (e.g. opened from disk)
    const local = (req) => new Promise((res) => setTimeout(() => res(E.handle(req)), 30));
    boot();
    return {
      ask(req) {
        req.id = ++seq;
        if (!w) return local(req);
        return new Promise((resolve) => { waiting.set(req.id, { req, resolve }); w.postMessage(req); });
      },
      reset() {
        if (!waiting.size) return;
        waiting.clear();
        if (w) w.terminate();
        boot();
      },
    };
  }
  const thinker = makeWorker();   // the opponent
  const analyst = makeWorker();   // eval bar, hints, review

  // ---------- sounds (WebAudio synth) ----------
  let actx = null;
  function audio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(freq, dur, gain, type, delay) {
    const a = settings.sound && audio();
    if (!a) return;
    const t = a.currentTime + (delay || 0);
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.55), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function thud(gain, cutoff, delay) {
    const a = settings.sound && audio();
    if (!a) return;
    const len = Math.floor(a.sampleRate * 0.07);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = a.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(a.destination);
    src.start(a.currentTime + (delay || 0));
  }
  const SFX = {
    move() { thud(0.6, 1100); tone(190, 0.07, 0.1); },
    capture() { thud(0.9, 2600); tone(150, 0.11, 0.2, 'triangle'); },
    castle() { thud(0.55, 1100); thud(0.55, 1100, 0.11); },
    promote() { [440, 550, 660, 880].forEach((f, i) => tone(f, 0.12, 0.08, 'triangle', i * 0.07)); },
    check() { thud(0.6, 1800); tone(620, 0.14, 0.09, 'triangle'); tone(830, 0.14, 0.07, 'triangle', 0.08); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 0.1, 'triangle', i * 0.11)); },
    end() { [392, 330, 262].forEach((f, i) => tone(f, 0.3, 0.09, 'sine', i * 0.14)); },
    wrong() { tone(150, 0.18, 0.12, 'square'); },
    low() { tone(980, 0.08, 0.08, 'square'); },
  };

  // ---------- board DOM ----------
  const boardEl = $('#board');
  const frameEl = $('#board-frame');
  const piecesEl = $('#pieces');
  const arrowsEl = $('#arrows');
  const badgesEl = $('#badges');
  const promoEl = $('#promo');
  const squares = [];
  const sprites = new Map(); // square -> {code, el}

  const view = (s) => (flipped ? 63 - s : s);
  const codeName = (p) => `${p > 0 ? 'w' : 'b'}${'pnbrqk'[Math.abs(p) - 1]}`;
  const pieceSvg = (p, cls) => `<svg class="${cls || ''}" viewBox="0 0 45 45" aria-hidden="true"><use href="#pc-${codeName(p)}"/></svg>`;
  const place = (el, s) => {
    const v = view(s);
    el.style.transform = `translate(${(v & 7) * 100}%, ${(v >> 3) * 100}%)`;
  };

  function buildBoard() {
    for (let s = 0; s < 64; s++) {
      const d = document.createElement('button');
      d.className = 'square';
      squares.push(d);
      boardEl.appendChild(d);
    }
    orientBoard();
  }
  function orientBoard() {
    frameEl.classList.toggle('flipped', flipped);
    $all('.coords-ranks span').forEach((el, i) => { el.textContent = flipped ? i + 1 : 8 - i; });
    $all('.coords-files span').forEach((el, i) => { el.textContent = 'abcdefgh'[flipped ? 7 - i : i]; });
    squares.forEach((d, v) => {
      const s = view(v);
      d.dataset.sq = String(s);
      d.setAttribute('aria-label', E.squareName(s));
    });
    for (const [s, sp] of sprites) place(sp.el, s);
  }

  // Move existing piece elements to their new squares so every change animates.
  function syncPieces(board, instant) {
    const want = [];
    const free = new Map(sprites);
    sprites.clear();
    for (let s = 0; s < 64; s++) {
      const code = board[s];
      if (!code) continue;
      const here = free.get(s);
      if (here && here.code === code) { sprites.set(s, here); free.delete(s); } else want.push([s, code]);
    }
    const dist = (a, b) => Math.abs((a >> 3) - (b >> 3)) + Math.abs((a & 7) - (b & 7));
    for (const [s, code] of want) {
      let from = -1;
      for (const [f, sp] of free) if (sp.code === code && (from < 0 || dist(f, s) < dist(from, s))) from = f;
      let sp;
      if (from >= 0) { sp = free.get(from); free.delete(from); } else {
        const el = document.createElement('div');
        el.className = 'piece';
        el.innerHTML = pieceSvg(code);
        sp = { code, el };
        piecesEl.appendChild(el);
      }
      sp.el.classList.toggle('instant', !!instant || from < 0);
      sp.el.classList.toggle('on-top', from >= 0);
      place(sp.el, s);
      sprites.set(s, sp);
    }
    for (const sp of free.values()) sp.el.remove();
  }

  // ---------- what is on the board right now ----------
  const atLatest = () => viewPly === game.plies.length;
  function shownPosition() {
    if (mode === 'puzzle') return puzzle.pos;
    if (atLatest()) return game.pos;
    return new Position(viewPly ? game.plies[viewPly - 1].fen : game.start);
  }
  function lastShownMove() {
    if (mode === 'puzzle') return puzzle.last;
    return viewPly ? game.plies[viewPly - 1].move : 0;
  }
  function myColor() {
    if (mode === 'puzzle') return puzzle.side;
    if (game.two) return game.pos.turn;
    return game.human;
  }
  // may the player move pieces now?
  function canMove() {
    if (mode === 'puzzle') return !puzzle.done && !puzzle.busy;
    if (mode === 'setup') return settings.color !== 'b';
    return mode === 'game' && !game.over && atLatest() && game.pos.turn === myColor();
  }
  function canPremove() {
    return mode === 'game' && !game.over && atLatest() && !game.two && game.pos.turn !== game.human;
  }

  // ---------- rendering ----------
  function render(instant) {
    const pos = shownPosition();
    syncPieces(pos.board, instant);
    const last = lastShownMove();
    const check = pos.inCheck() ? pos.kings[pos.turn === WHITE ? 0 : 1] : -1;
    for (const d of squares) {
      const s = Number(d.dataset.sq);
      let cls = 'square ' + (((s >> 3) + (s & 7)) % 2 ? 'dark' : 'light');
      if (last && (s === mFrom(last) || s === mTo(last))) cls += ' last-move';
      if (s === selected) cls += ' selected';
      if (s === check) cls += ' in-check';
      if (marks.has(s)) cls += ' marked';
      if (premove && (s === premove.from || s === premove.to)) cls += ' premove';
      if (targets.some((t) => t.to === s)) cls += pos.board[s] ? ' legal capture' : ' legal';
      if (hint && s === mFrom(hint.move)) cls += ' hint';
      d.className = cls;
    }
    renderArrows();
    renderBadge();
    renderBars(pos);
    if (mode === 'game') renderGamePanel();
    if (mode === 'review') renderReviewPosition();
  }

  function arrowPath(from, to, color) {
    const a = view(from), b = view(to);
    const x1 = (a & 7) + 0.5, y1 = (a >> 3) + 0.5, x2 = (b & 7) + 0.5, y2 = (b >> 3) + 0.5;
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const hx = x2 - ux * 0.38, hy = y2 - uy * 0.38;
    return `<g fill="${color}" stroke="${color}" opacity="0.82">`
      + `<line x1="${x1 + ux * 0.3}" y1="${y1 + uy * 0.3}" x2="${hx}" y2="${hy}" stroke-width="0.17"/>`
      + `<polygon stroke="none" points="${x2},${y2} ${hx - uy * 0.24},${hy + ux * 0.24} ${hx + uy * 0.24},${hy - ux * 0.24}"/></g>`;
  }
  function renderArrows() {
    let out = arrows.map(([f, t]) => arrowPath(f, t, '#f0a020')).join('');
    if (hint && hint.stage > 1) out += arrowPath(mFrom(hint.move), mTo(hint.move), '#3f8fd2');
    if (mode === 'review' && review && review.done && viewPly) {
      const r = review.moves[viewPly - 1];
      if (r.bestUci && r.bestUci !== game.ucis[viewPly - 1]) {
        out += arrowPath(E.squareIndex(r.bestUci.slice(0, 2)), E.squareIndex(r.bestUci.slice(2, 4)), '#81b64c');
      }
    }
    arrowsEl.innerHTML = out;
  }
  function renderBadge() {
    badgesEl.innerHTML = '';
    if (mode !== 'review' || !review || !review.done || !viewPly) return;
    const info = CLASSES[review.moves[viewPly - 1].cls];
    const b = document.createElement('div');
    b.className = 'badge-cell';
    b.innerHTML = `<span style="background:${info.color}">${info.mark}</span>`;
    place(b, mTo(game.plies[viewPly - 1].move));
    badgesEl.appendChild(b);
  }

  function material(board) {
    const start = [8, 2, 2, 2, 1];
    const have = { 1: [0, 0, 0, 0, 0], '-1': [0, 0, 0, 0, 0] };
    let diff = 0;
    for (const p of board) {
      if (!p || Math.abs(p) === E.K) continue;
      const side = Math.sign(p);
      have[side][Math.abs(p) - 1]++;
      diff += [1, 3, 3, 5, 9][Math.abs(p) - 1] * side;
    }
    // pieces of `color` that are gone
    const lost = (color) => start.flatMap((n, t) => Array(Math.max(0, n - have[color][t])).fill((t + 1) * color));
    return { diff, lost };
  }

  function renderBars(pos) {
    const bottom = flipped ? BLACK : WHITE;
    const mat = material(pos.board);
    for (const [el, color] of [[$('#bar-bottom'), bottom], [$('#bar-top'), -bottom]]) {
      let face, name, rating = '';
      if (mode === 'puzzle') {
        face = color === puzzle.side ? '🙂' : '🧩';
        name = color === puzzle.side ? 'You' : 'Defender';
      } else if (game.two && mode !== 'setup') {
        face = color === WHITE ? '♔' : '♚';
        name = color === WHITE ? 'White' : 'Black';
      } else {
        const human = mode === 'setup' ? bottom : game.human;
        const bot = botById(mode === 'setup' ? settings.bot : game.botId);
        if (color === human) { face = '🙂'; name = 'You'; } else { face = bot.face; name = bot.name; rating = `(${bot.rating})`; }
      }
      el.querySelector('.avatar').textContent = face;
      el.querySelector('.who-name').textContent = name;
      el.querySelector('.who-rating').textContent = rating;
      const lead = mat.diff * color;
      el.querySelector('.who-taken').innerHTML = mode === 'puzzle' ? '' : mat.lost(-color).map((p) => pieceSvg(p, 'mini-piece')).join('')
        + (lead > 0 ? `<span class="mat-adv">+${lead}</span>` : '');
      el.classList.toggle('to-move', mode === 'game' && !game.over && game.pos.turn === color);
    }
    renderClocks();
  }

  function renderClocks() {
    const bottom = flipped ? BLACK : WHITE;
    for (const [el, color] of [[$('#bar-bottom'), bottom], [$('#bar-top'), -bottom]]) {
      const c = el.querySelector('.clock');
      const on = (mode === 'game' || mode === 'review') && game.clocks;
      c.classList.toggle('hidden', !on);
      if (!on) continue;
      const ms = Math.max(0, game.clocks[color === WHITE ? 0 : 1]);
      const s = Math.floor(ms / 1000);
      c.textContent = ms < 20000 ? `0:${String(s).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`
        : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      c.classList.toggle('active', !game.over && game.pos.turn === color && game.ucis.length > 0);
      c.classList.toggle('low', ms < 20000);
    }
  }

  function openingName() {
    const line = game.plies.map((p) => p.san).join(' ') + ' ';
    let best = '';
    let len = 0;
    for (const [seq, name] of OPENINGS) {
      if (line.startsWith(seq + ' ') && seq.length > len) { best = name; len = seq.length; }
    }
    return best;
  }

  function fillMoveList(listEl, classes) {
    listEl.innerHTML = '';
    let current = null;
    for (let i = 0; i < game.plies.length; i += 2) {
      const li = document.createElement('li');
      const no = document.createElement('span');
      no.className = 'mv-no';
      no.textContent = i / 2 + 1 + '.';
      li.appendChild(no);
      for (let j = i; j < i + 2; j++) {
        const b = document.createElement('button');
        b.className = 'mv-san';
        if (game.plies[j]) {
          const cls = classes && classes[j] && CLASSES[classes[j].cls];
          const flag = cls && ['brilliant', 'inaccuracy', 'mistake', 'blunder'].includes(classes[j].cls);
          b.textContent = game.plies[j].san + (flag ? ' ' + cls.mark : '');
          if (flag) b.style.color = cls.color;
          b.dataset.ply = String(j + 1);
          if (viewPly === j + 1) { b.classList.add('current'); current = li; }
        }
        li.appendChild(b);
      }
      listEl.appendChild(li);
    }
    if (current) {
      // scroll only the list itself, never the page
      listEl.scrollTop = current.offsetTop - listEl.clientHeight / 2;
      listEl.scrollLeft = current.offsetLeft - listEl.clientWidth / 2;
    }
  }

  function renderGamePanel() {
    let label;
    if (game.over) label = game.over.title;
    else if (!atLatest()) label = 'Looking back — press ⏭';
    else if (game.two) label = game.pos.turn === WHITE ? 'White to move' : 'Black to move';
    else if (game.pos.turn === game.human) label = game.pos.inCheck() ? 'Check! Your move' : 'Your move';
    else label = botById(game.botId).name + ' is thinking…';
    $('#turn-label').textContent = label;
    $('#opening').textContent = openingName();
    fillMoveList($('#move-list'));
    $('#live-actions').classList.toggle('hidden', !!game.over);
    $('#over-actions').classList.toggle('hidden', !game.over);
    $('#bubble').classList.toggle('hidden', game.two);
    $('#undo-btn').disabled = !game.ucis.length;
    $('#hint-btn').disabled = !canMove();
    $('#draw-btn').disabled = !game.ucis.length;
    $('#review-btn').disabled = !game.ucis.length;
  }

  function say(text) {
    const bot = botById(game.botId);
    const el = $('#bubble');
    el.innerHTML = '<span class="bubble-face"></span><span class="bubble-text"></span>';
    el.firstChild.textContent = bot.face;
    el.lastChild.textContent = text;
  }

  // ---------- eval bar ----------
  function setEval(cp) {
    evalScore = cp;
    const pct = 50 + 50 * (2 / (1 + Math.exp(-cp / 300)) - 1);
    $('#eval-fill').style.height = `${Math.min(97, Math.max(3, pct))}%`;
    const num = $('#eval-num');
    num.textContent = Math.abs(cp) > E.MATE - 500 ? 'M' + Math.ceil((E.MATE - Math.abs(cp)) / 2) : (Math.abs(cp) / 100).toFixed(1);
    num.classList.toggle('for-black', cp < 0);
    $('#eval-bar').classList.toggle('flipped', flipped);
  }
  function updateEvalBar() {
    const on = settings.evalBar && (mode === 'game' || mode === 'review' || mode === 'setup');
    $('#eval-bar').classList.toggle('off', !on);
    if (!on) return;
    if (mode === 'review' && review && review.done) { setEval(review.evals[viewPly]); return; }
    if (mode === 'setup' || !viewPly) { setEval(0); return; }
    const over = game.over && atLatest() ? game.pos.result() : null;
    if (over) { setEval(over.winner * E.MATE); return; }
    analyst.reset();
    const t = token, ply = viewPly;
    analyst.ask({ fen: game.start, moves: game.ucis.slice(0, ply), level: { time: 250 } }).then((r) => {
      if (t === token && ply === viewPly && r.score !== undefined) setEval(r.score);
    });
  }

  // ---------- making moves ----------
  function clearSelection() {
    selected = -1;
    targets = [];
  }
  function moveSound(pos, m, wasCapture) {
    if (pos.inCheck()) SFX.check();
    else if (mPromo(m)) SFX.promote();
    else if (mFlag(m) === E.F_CASTLE) SFX.castle();
    else if (wasCapture) SFX.capture();
    else SFX.move();
  }

  function playMove(m, byBot) {
    // charge the thinking time to the mover before the turn changes
    tickClock();
    if (game.over) return;
    const pos = game.pos;
    const san = pos.san(m);
    const color = pos.turn;
    const captured = pos.board[mTo(m)] || (mFlag(m) === E.F_EP ? -color : 0);
    pos.make(m);
    game.ucis.push(toUci(m));
    game.plies.push({ move: m, san, color, fen: pos.fen() });
    if (game.clocks && game.ucis.length > 1) game.clocks[color === WHITE ? 0 : 1] += game.inc;
    lastTick = Date.now();
    const follow = viewPly === game.plies.length - 1;
    if (follow) viewPly = game.plies.length;
    clearSelection();
    hint = null;
    marks.clear();
    arrows = [];
    moveSound(pos, m, captured);
    const bot = botById(game.botId);
    if (!game.two) {
      if (pos.inCheck() && byBot) say(bot.check);
      else if (captured && Math.abs(captured) > 1) say(byBot ? bot.take : bot.lose);
    }
    const res = pos.result();
    if (res) finish(res.winner, res.reason);
    render();
    updateEvalBar();
    persist();
    if (!game.over && !game.two && pos.turn !== game.human) botMove();
  }

  function botMove() {
    const bot = botById(game.botId);
    const t = token;
    const started = Date.now();
    const level = Object.assign({}, bot.level);
    // think faster when the clock is short
    if (game.clocks && level.time) level.time = Math.min(level.time, Math.max(100, game.clocks[game.human === WHITE ? 1 : 0] / 30));
    const before = evalScore;
    thinker.ask({ fen: game.start, moves: game.ucis.slice(), level }).then((r) => {
      const wait = Math.max(0, (game.clocks && game.clocks[game.human === WHITE ? 1 : 0] < 20000 ? 200 : 650) - (Date.now() - started));
      botTimer = setTimeout(() => {
        if (t !== token || game.over) return;
        const m = game.pos.findMove(r.uci);
        if (!m) return;
        // the evaluation swung towards the bot: the player slipped
        const swing = (evalScore - before) * -game.human;
        playMove(m, true);
        if (swing > 250 && !game.over) say(bot.blunder);
        runPremove();
      }, wait);
    });
  }

  function runPremove() {
    const p = premove;
    premove = null;
    if (!p || game.over) { render(); return; }
    const m = game.pos.legalMoves().find((x) => mFrom(x) === p.from && mTo(x) === p.to && (!mPromo(x) || mPromo(x) === E.Q));
    if (m) playMove(m, false); else render();
  }

  // the player picked from -> to
  function userMove(from, to, instant) {
    const cands = targets.filter((t) => t.to === to);
    if (!cands.length) return false;
    if (cands.length > 1) { askPromotion(cands); return true; }
    commit(cands[0].m, instant);
    return true;
  }
  function commit(m, instant) {
    if (mode === 'setup') startGame(true);
    if (mode === 'puzzle') { puzzleMove(m); return; }
    if (instant) {
      const sp = sprites.get(mFrom(m));
      if (sp) { sp.el.classList.add('instant'); place(sp.el, mTo(m)); sprites.delete(mFrom(m)); const old = sprites.get(mTo(m)); if (old) old.el.remove(); sprites.set(mTo(m), sp); }
    }
    playMove(m, false);
  }

  function askPromotion(cands) {
    const color = shownPosition().turn;
    const to = mTo(cands[0].m);
    const v = view(to);
    const col = document.createElement('div');
    col.className = 'promo-col ' + (v >> 3 ? 'up' : 'down');
    col.style.left = (v & 7) * 12.5 + '%';
    for (const t of [E.Q, E.N, E.R, E.B]) {
      const b = document.createElement('button');
      b.innerHTML = pieceSvg(t * color);
      b.setAttribute('aria-label', 'Promote to ' + ['', '', 'knight', 'bishop', 'rook', 'queen'][t]);
      b.addEventListener('click', () => {
        closePromotion();
        commit(cands.find((c) => mPromo(c.m) === t).m);
      });
      col.appendChild(b);
    }
    promoEl.innerHTML = '';
    promoEl.appendChild(col);
    promoEl.classList.remove('hidden');
  }
  function closePromotion() {
    promoEl.classList.add('hidden');
    promoEl.innerHTML = '';
  }
  promoEl.addEventListener('pointerdown', (e) => {
    if (e.target === promoEl) { closePromotion(); clearSelection(); render(); }
  });

  function select(s) {
    const pos = shownPosition();
    selected = s;
    if (canMove()) {
      targets = pos.legalMoves().filter((m) => mFrom(m) === s).map((m) => ({ to: mTo(m), m }));
    } else {
      targets = [];
    }
  }

  // one path for tap, click and drag
  function press(s) {
    const pos = shownPosition();
    const p = pos.board[s];
    if (canPremove()) {
      if (selected >= 0 && s !== selected && !(p * game.human > 0)) {
        premove = { from: selected, to: s };
        clearSelection();
      } else {
        premove = null;
        if (p * game.human > 0 && s !== selected) select(s); else clearSelection();
      }
      render();
      return false;
    }
    if (!canMove()) return false;
    if (selected >= 0 && s !== selected && userMove(selected, s)) return false;
    if (p * pos.turn > 0) {
      const again = s === selected;
      select(s);
      render();
      return { again };
    }
    clearSelection();
    render();
    return false;
  }

  // ---------- pointer input ----------
  let drag = null;
  let rightFrom = -1;
  const squareAt = (x, y) => {
    const r = boardEl.getBoundingClientRect();
    const c = Math.floor(((x - r.left) / r.width) * 8), row = Math.floor(((y - r.top) / r.height) * 8);
    return c < 0 || c > 7 || row < 0 || row > 7 ? -1 : view(row * 8 + c);
  };
  const wrapEl = $('#board-wrap');
  wrapEl.addEventListener('contextmenu', (e) => e.preventDefault());
  boardEl.addEventListener('pointerdown', (e) => {
    const s = squareAt(e.clientX, e.clientY);
    if (s < 0) return;
    if (e.button === 2) { rightFrom = s; return; }
    if (e.button !== 0) return;
    marks.clear();
    arrows = [];
    if (premove) premove = null;
    const picked = press(s);
    const own = picked || (canPremove() && selected === s);
    if (!own) { render(); return; }
    const sp = sprites.get(s);
    if (!sp) return;
    e.preventDefault();
    drag = { from: s, sp, x: e.clientX, y: e.clientY, moved: false, again: picked && picked.again };
    try { boardEl.setPointerCapture(e.pointerId); } catch (err) { /* synthetic event */ }
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.moved = true;
    const r = boardEl.getBoundingClientRect();
    const size = r.width / 8;
    drag.sp.el.classList.add('dragging');
    drag.sp.el.style.transform = `translate(${e.clientX - r.left - size / 2}px, ${e.clientY - r.top - size / 2}px)`;
  });
  function endDrag(e, cancelled) {
    if (e.button === 2 && rightFrom >= 0) {
      const s = squareAt(e.clientX, e.clientY);
      if (s === rightFrom) { if (!marks.delete(s)) marks.add(s); } else if (s >= 0) arrows.push([rightFrom, s]);
      rightFrom = -1;
      premove = null;
      clearSelection();
      render();
      return;
    }
    if (!drag) return;
    const d = drag;
    drag = null;
    d.sp.el.classList.remove('dragging');
    const s = cancelled ? -1 : squareAt(e.clientX, e.clientY);
    if (!d.moved) {
      place(d.sp.el, d.from);
      if (d.again) { clearSelection(); render(); }
      return;
    }
    if (s >= 0 && s !== d.from) {
      if (canPremove()) { premove = { from: d.from, to: s }; clearSelection(); place(d.sp.el, d.from); render(); return; }
      if (canMove() && userMove(d.from, s, true)) {
        if (!promoEl.classList.contains('hidden')) place(d.sp.el, d.from);
        return;
      }
      SFX.wrong();
    }
    place(d.sp.el, d.from);
    render();
  }
  boardEl.addEventListener('pointerup', (e) => endDrag(e, false));
  boardEl.addEventListener('pointercancel', (e) => endDrag(e, true));
  // keyboard activation (pointer clicks are handled above)
  boardEl.addEventListener('click', (e) => {
    const sq = e.target.closest && e.target.closest('.square');
    if (sq && e.detail === 0) press(Number(sq.dataset.sq));
  });

  // ---------- clocks ----------
  let lastTick = Date.now();
  let lowPlayed = false;
  function tickClock() {
    const now = Date.now();
    const gone = now - lastTick;
    lastTick = now;
    if (mode !== 'game' || game.over || !game.clocks || !game.ucis.length) return;
    const i = game.pos.turn === WHITE ? 0 : 1;
    game.clocks[i] -= gone;
    if (game.clocks[i] < 20000 && !lowPlayed && game.pos.turn === myColor()) { lowPlayed = true; SFX.low(); }
    if (game.clocks[i] <= 0) {
      game.clocks[i] = 0;
      const winner = -game.pos.turn;
      const helpless = game.pos.board.filter((p) => p * winner > 0).length === 1;
      finish(helpless ? 0 : winner, 'time');
      render();
      persist();
    }
  }
  setInterval(() => {
    if (mode !== 'game' || game.over || !game.clocks) return;
    tickClock();
    renderClocks();
  }, 100);

  // ---------- game flow ----------
  function halt() {
    token++;
    clearTimeout(botTimer);
    thinker.reset();
    analyst.reset();
    premove = null;
    hint = null;
    marks.clear();
    arrows = [];
    drag = null;
    clearSelection();
    closePromotion();
    $('#modal').classList.add('hidden');
  }

  function setMode(next) {
    mode = next;
    $('#view-setup').classList.toggle('hidden', next !== 'setup');
    $('#view-game').classList.toggle('hidden', next !== 'game');
    $('#view-review').classList.toggle('hidden', next !== 'review');
    $('#view-puzzle').classList.toggle('hidden', next !== 'puzzle');
    $('#tab-play').classList.toggle('active', next !== 'puzzle');
    $('#tab-puzzles').classList.toggle('active', next === 'puzzle');
    document.body.dataset.mode = next;
  }

  function showSetup() {
    halt();
    game = emptyGame();
    viewPly = 0;
    flipped = settings.color === 'b';
    setMode('setup');
    orientBoard();
    renderSetup();
    render(true);
    updateEvalBar();
    persist();
  }

  function renderSetup() {
    const bot = botById(settings.bot);
    $('#bot-face').textContent = bot.face;
    $('#bot-name').textContent = bot.name;
    $('#bot-rating').textContent = `(${bot.rating})`;
    const r = record[bot.id];
    $('#bot-bio').textContent = bot.bio + (r ? `  You: ${r.w} won · ${r.l} lost · ${r.d} drawn` : '');
    const grid = $('#bot-grid');
    grid.innerHTML = '';
    for (const b of BOTS) {
      const el = document.createElement('button');
      el.className = 'bot-card' + (b.id === bot.id ? ' active' : '');
      el.setAttribute('role', 'radio');
      el.setAttribute('aria-checked', String(b.id === bot.id));
      el.setAttribute('aria-label', `${b.name}, rating ${b.rating}`);
      el.innerHTML = '<span class="face"></span><span class="rate"></span>';
      el.firstChild.textContent = b.face;
      el.lastChild.textContent = b.rating;
      if (record[b.id] && record[b.id].w) el.insertAdjacentHTML('beforeend', '<span class="crown" title="Beaten">👑</span>');
      el.addEventListener('click', () => { settings.bot = b.id; renderSetup(); render(); persist(); });
      grid.appendChild(el);
    }
    $all('#color-seg button').forEach((b) => b.classList.toggle('active', b.dataset.v === settings.color));
    $all('#time-seg button').forEach((b) => b.classList.toggle('active', b.dataset.v === settings.time));
  }

  // fromBoard: the player simply made a first move on the setup board
  function startGame(fromBoard, two) {
    const keep = fromBoard ? { selected, targets } : null;
    halt();
    game = emptyGame();
    viewPly = 0;
    game.two = !!two;
    game.botId = settings.bot;
    let human = settings.color === 'r' ? (Math.random() < 0.5 ? WHITE : BLACK) : settings.color === 'b' ? BLACK : WHITE;
    if (fromBoard) human = WHITE;
    if (two) human = WHITE;
    game.human = human;
    setClock(settings.time);
    flipped = human === BLACK;
    lowPlayed = false;
    setMode('game');
    orientBoard();
    if (keep) { selected = keep.selected; targets = keep.targets; }
    say(botById(game.botId).hello);
    render(true);
    updateEvalBar();
    if (!two && human === BLACK) botMove();
  }

  function setClock(time) {
    game.time = time;
    if (time === '0') { game.clocks = null; game.inc = 0; return; }
    const [min, inc] = time.split('+').map(Number);
    game.clocks = [min * 60000, min * 60000];
    game.inc = inc * 1000;
  }

  function finish(winner, reason) {
    if (game.over) return;
    const bot = botById(game.botId);
    let title, face, text;
    if (!winner) { title = 'Draw'; face = '🤝'; text = `Draw by ${reason}.`; } else if (game.two) {
      title = `${winner === WHITE ? 'White' : 'Black'} wins`; face = '🏆'; text = `By ${reason}.`;
    } else if (winner === game.human) { title = 'You won!'; face = '🏆'; text = `You beat ${bot.name} by ${reason}.`; } else {
      title = `${bot.name} wins`; face = bot.face; text = `By ${reason}. Try the Game Review to see why.`;
    }
    game.over = { winner, reason, title };
    token++;
    thinker.reset();
    premove = null;
    hint = null;
    clearSelection();
    closePromotion();
    if (!game.two) {
      const r = record[game.botId] || (record[game.botId] = { w: 0, l: 0, d: 0 });
      r[!winner ? 'd' : winner === game.human ? 'w' : 'l']++;
      say(!winner ? 'A draw! Again?' : winner === game.human ? bot.lost : bot.win);
    }
    const happy = winner && (game.two || winner === game.human);
    setTimeout(() => {
      if (mode !== 'game' || !game.over) return;
      if (happy) { SFX.win(); if (window.burstConfetti) window.burstConfetti(); } else SFX.end();
      $('#modal-face').textContent = face;
      $('#modal-title').textContent = title;
      $('#modal-text').textContent = text;
      $('#modal-review').classList.toggle('hidden', !game.ucis.length);
      $('#modal').classList.remove('hidden');
    }, 650);
  }

  function takeback() {
    if (mode !== 'game' || game.over || !game.ucis.length) return;
    // against the computer, rewind to the player's previous turn
    let n = 1;
    if (!game.two) n = game.pos.turn === game.human ? 2 : 1;
    n = Math.min(n, game.ucis.length);
    halt();
    for (let i = 0; i < n; i++) { game.pos.unmake(); game.ucis.pop(); game.plies.pop(); }
    viewPly = game.plies.length;
    lastTick = Date.now();
    render();
    updateEvalBar();
    persist();
    if (!game.two && game.pos.turn !== game.human) botMove();
  }

  function askHint() {
    if (!canMove() || mode !== 'game') return;
    if (hint) { hint.stage = 2; render(); return; }
    const t = token, ply = game.ucis.length;
    analyst.reset();
    analyst.ask({ fen: game.start, moves: game.ucis.slice(), level: { time: 800 } }).then((r) => {
      if (t !== token || ply !== game.ucis.length || game.over) return;
      const m = game.pos.findMove(r.uci);
      if (!m) return;
      hint = { move: m, stage: 1 };
      if (!game.two) say('Psst… look at the glowing piece. Tap Hint again for the square.');
      render();
    });
  }

  function goTo(ply) {
    if (mode !== 'game' && mode !== 'review') return;
    const next = Math.max(0, Math.min(game.plies.length, ply));
    if (next === viewPly) return;
    const stepped = next === viewPly + 1;
    viewPly = next;
    clearSelection();
    premove = null;
    marks.clear();
    arrows = [];
    render();
    if (stepped) SFX.move();
    updateEvalBar();
  }

  // ---------- game review ----------
  const winPct = (cp) => 100 / (1 + Math.exp(-0.00368 * Math.max(-1500, Math.min(1500, cp))));

  async function startReview() {
    if (!game.ucis.length) return;
    halt();
    setMode('review');
    viewPly = game.plies.length;
    const t = token;
    const n = game.ucis.length;
    const current = { done: false, evals: [], best: [], moves: [] };
    review = current;
    $('#review-progress').classList.remove('hidden');
    $('#review-body').classList.add('hidden');
    render();
    updateEvalBar();
    const budget = Math.max(120, Math.min(450, Math.round(20000 / (n + 1))));
    for (let i = 0; i <= n; i++) {
      $('#review-meter').style.width = `${(i / (n + 1)) * 100}%`;
      const pos = E.fromGame(game.start, game.ucis.slice(0, i));
      const end = pos.result();
      if (end) { current.evals[i] = end.winner * E.MATE; current.best[i] = null; continue; }
      const r = await analyst.ask({ fen: game.start, moves: game.ucis.slice(0, i), level: { time: budget } });
      if (t !== token) return;
      current.evals[i] = r.score;
      current.best[i] = r.uci;
    }
    classify(current);
    current.done = true;
    viewPly = 0;
    $('#review-progress').classList.add('hidden');
    $('#review-body').classList.remove('hidden');
    renderReviewSummary();
    render();
    updateEvalBar();
  }

  function classify(rv) {
    const acc = { 1: [], '-1': [] };
    const pos = new Position(game.start);
    let line = '';
    game.plies.forEach((ply, i) => {
      const side = ply.color;
      const before = winPct(rv.evals[i] * side), after = winPct(rv.evals[i + 1] * side);
      const loss = Math.max(0, before - after);
      line += ply.san + ' ';
      const best = rv.best[i] === game.ucis[i];
      let cls;
      if (loss >= 20) cls = 'blunder';
      else if (loss >= 10) cls = 'mistake';
      else if (loss >= 5) cls = 'inaccuracy';
      else if (i < 12 && OPENINGS.some(([s]) => (s + ' ').startsWith(line))) cls = 'book';
      else if (best) cls = 'best';
      else if (loss < 2) cls = 'excellent';
      else cls = 'good';
      // a sound sacrifice: the piece can be taken by something cheaper
      const moved = Math.abs(pos.board[mFrom(ply.move)]);
      const got = Math.abs(pos.board[mTo(ply.move)]);
      pos.make(ply.move);
      if ((best || loss < 2) && moved > 1 && moved < E.K && after > 45 && before < 92 && E.VALUE[moved] - E.VALUE[got] >= 200) {
        const hanging = pos.legalMoves().some((m) => mTo(m) === mTo(ply.move) && E.VALUE[Math.abs(pos.board[mFrom(m)])] < E.VALUE[moved]);
        if (hanging) cls = 'brilliant';
      }
      // the best move may be a different but equally good one
      let bestSan = '';
      if (rv.best[i]) {
        const p = E.fromGame(game.start, game.ucis.slice(0, i));
        const m = p.findMove(rv.best[i]);
        if (m) bestSan = p.san(m);
      }
      rv.moves[i] = { cls, loss, bestUci: best ? null : rv.best[i], bestSan };
      const lost = cls === 'book' ? 0 : loss;
      acc[side].push(Math.max(0, Math.min(100, 103.17 * Math.exp(-0.04354 * lost) - 3.17)));
    });
    const mean = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '–');
    rv.accuracy = { 1: mean(acc[1]), '-1': mean(acc[-1]) };
  }

  function renderReviewSummary() {
    const bot = botById(game.botId);
    const name = (c) => (game.two ? (c === WHITE ? 'White' : 'Black') : c === game.human ? 'You' : bot.name);
    $('#acc-w-name').textContent = '♔ ' + name(WHITE);
    $('#acc-b-name').textContent = '♚ ' + name(BLACK);
    $('#acc-w').textContent = review.accuracy[1];
    $('#acc-b').textContent = review.accuracy[-1];
    const count = (cls, color) => review.moves.filter((m, i) => m.cls === cls && game.plies[i].color === color).length;
    $('#class-table').innerHTML = Object.entries(CLASSES)
      .filter(([k]) => count(k, WHITE) + count(k, BLACK) > 0)
      .map(([k, c]) => `<tr><td>${count(k, WHITE)}</td><th><span style="background:${c.color}">${c.mark}</span>${c.label}</th><td>${count(k, BLACK)}</td></tr>`)
      .join('');
  }

  function renderGraph() {
    const n = review.evals.length - 1;
    const x = (i) => (n ? (i / n) * 300 : 0);
    const y = (i) => 70 - (winPct(review.evals[i]) / 100) * 70;
    let path = 'M0 70';
    for (let i = 0; i <= n; i++) path += ` L${x(i).toFixed(1)} ${y(i).toFixed(1)}`;
    path += ' L300 70 Z';
    let dots = '';
    review.moves.forEach((m, i) => {
      if (['blunder', 'mistake', 'brilliant'].includes(m.cls)) {
        dots += `<line x1="${x(i + 1)}" x2="${x(i + 1)}" y1="${y(i + 1)}" y2="${y(i + 1)}" stroke="${CLASSES[m.cls].color}" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
      }
    });
    $('#eval-graph').innerHTML = `<path d="${path}" fill="#fff"/><line x1="0" x2="300" y1="35" y2="35" stroke="#999" stroke-width="0.6"/>`
      + `<line x1="${x(viewPly)}" x2="${x(viewPly)}" y1="0" y2="70" stroke="#e6842a" stroke-width="2" vector-effect="non-scaling-stroke"/>${dots}`;
  }

  function renderReviewPosition() {
    if (!review || !review.done) return;
    renderGraph();
    fillMoveList($('#review-list'), review.moves);
    const el = $('#review-comment');
    if (!viewPly) {
      el.textContent = 'Press ▶ to walk through the game.';
      return;
    }
    const r = review.moves[viewPly - 1], ply = game.plies[viewPly - 1], info = CLASSES[r.cls];
    const article = /^[AEIOU]/.test(info.label) ? 'an' : 'a';
    const phrase = {
      best: 'is the best move', book: 'is a book move', brilliant: 'is brilliant — a fine sacrifice!',
      excellent: 'is excellent', good: 'is good',
    }[r.cls] || `is ${article} ${info.label.toLowerCase()}`;
    el.innerHTML = '<span class="pill"></span><span class="txt"></span>';
    el.firstChild.textContent = info.mark;
    el.firstChild.style.background = info.color;
    el.lastChild.textContent = `${ply.san} ${phrase}.` + (r.bestUci && r.bestSan && r.loss >= 2 ? ` Better was ${r.bestSan}.` : '');
  }

  // ---------- puzzles ----------
  const PUZZLES = window.CHESS_PUZZLES || [];
  const PRAISE = ['Brilliant!', 'You got it!', 'Checkmate — lovely!', 'Sharp eyes!', 'Superb!'];

  function loadPuzzle(i) {
    if (!PUZZLES.length) return;
    halt();
    puzzleData.index = ((i % PUZZLES.length) + PUZZLES.length) % PUZZLES.length;
    const [fen, n] = PUZZLES[puzzleData.index];
    const pos = new Position(fen);
    puzzle = { pos, fen, n, left: n, side: pos.turn, last: 0, done: false, busy: false, failed: false };
    setMode('puzzle');
    flipped = puzzle.side === BLACK;
    orientBoard();
    $('#puzzle-title').textContent = `Puzzle ${puzzleData.index + 1} of ${PUZZLES.length}`;
    $('#puzzle-goal').textContent = `${puzzle.side === WHITE ? 'White' : 'Black'} to move · mate in ${n}`;
    puzzleSay(puzzleData.solved.includes(puzzleData.index) ? 'Solved before. Can you find it again?' : 'Find the winning move!');
    updatePuzzleStats();
    render(true);
    updateEvalBar();
    persist();
  }
  function puzzleSay(text, tone2) {
    const el = $('#puzzle-msg');
    el.className = 'bubble ' + (tone2 || '');
    el.textContent = text;
  }
  function updatePuzzleStats() {
    $('#puzzle-streak').textContent = puzzleData.streak;
    $('#puzzle-solved').textContent = puzzleData.solved.length;
  }

  // can the side to move force mate within n of its own moves?
  function forcesMate(pos, m, n) {
    if (!pos.make(m)) return false;
    const replies = pos.legalMoves();
    let ok;
    if (!replies.length) ok = pos.inCheck();
    else {
      ok = n > 1 && replies.every((r) => {
        pos.make(r);
        const found = pos.legalMoves().some((x) => forcesMate(pos, x, n - 1));
        pos.unmake();
        return found;
      });
    }
    pos.unmake();
    return ok;
  }

  function puzzleMove(m) {
    const pos = puzzle.pos;
    const good = forcesMate(pos, m, puzzle.left);
    const capture = pos.board[mTo(m)];
    const before = puzzle.last;
    pos.make(m);
    puzzle.last = m;
    puzzle.busy = true;
    clearSelection();
    hint = null;
    moveSound(pos, m, capture);
    render();
    const t = token;
    if (!good) {
      puzzleSay('Not quite — there is something stronger. Try again!', 'bad');
      puzzleData.streak = 0;
      puzzle.failed = true;
      updatePuzzleStats();
      persist();
      botTimer = setTimeout(() => {
        if (t !== token) return;
        SFX.wrong();
        pos.unmake();
        puzzle.last = before;
        puzzle.busy = false;
        render();
      }, 700);
      return;
    }
    puzzle.left--;
    if (!pos.legalMoves().length) {
      puzzle.done = true;
      puzzle.busy = false;
      if (!puzzle.failed) puzzleData.streak++;
      if (!puzzleData.solved.includes(puzzleData.index)) puzzleData.solved.push(puzzleData.index);
      puzzleSay('✅ ' + PRAISE[puzzleData.index % PRAISE.length], 'good');
      updatePuzzleStats();
      persist();
      botTimer = setTimeout(() => { SFX.win(); if (window.burstConfetti) window.burstConfetti(); }, 250);
      return;
    }
    puzzleSay('Good move! Keep going…', 'good');
    thinker.ask({ fen: pos.fen(), moves: [], level: { time: 300 } }).then((r) => {
      botTimer = setTimeout(() => {
        if (t !== token) return;
        const reply = pos.findMove(r.uci);
        const hit = pos.board[mTo(reply)];
        pos.make(reply);
        puzzle.last = reply;
        puzzle.busy = false;
        moveSound(pos, reply, hit);
        render();
      }, 450);
    });
  }

  function puzzleHint() {
    if (!puzzle || puzzle.done || puzzle.busy) return;
    if (hint) { hint.stage = 2; render(); return; }
    const m = puzzle.pos.legalMoves().find((x) => forcesMate(puzzle.pos, x, puzzle.left));
    if (!m) return;
    hint = { move: m, stage: 1 };
    puzzle.failed = true;
    puzzleData.streak = 0;
    updatePuzzleStats();
    puzzleSay('Look at the glowing piece. Tap Hint again for the square.');
    render();
  }

  // ---------- controls ----------
  const on = (sel, fn) => $(sel).addEventListener('click', fn);
  const newGame = () => showSetup();
  // leaving a live game for another screen keeps it saved, so it can be resumed
  function resume() {
    const g = saved.game;
    if (!g || !g.ucis || !g.ucis.length) return false;
    halt();
    game = emptyGame();
    game.botId = botById(g.bot).id;
    game.human = g.human;
    game.two = g.two;
    setClock(g.time || '0');
    if (g.clocks) game.clocks = g.clocks.slice();
    for (const u of g.ucis) {
      const m = game.pos.findMove(u);
      if (!m) break;
      const san = game.pos.san(m), color = game.pos.turn;
      game.pos.make(m);
      game.ucis.push(u);
      game.plies.push({ move: m, san, color, fen: game.pos.fen() });
    }
    viewPly = game.plies.length;
    flipped = game.human === BLACK;
    lastTick = Date.now();
    setMode('game');
    orientBoard();
    say('Welcome back! Where were we?');
    render(true);
    updateEvalBar();
    if (!game.two && game.pos.turn !== game.human) botMove();
    return true;
  }

  on('#start-btn', () => startGame(false));
  on('#two-btn', async () => {
    if (mode === 'game' && !game.over && game.ucis.length && !(await confirmLeave('Start a two-player game? The current game will be lost.'))) return;
    startGame(false, true);
    persist();
  });
  const confirmLeave = (text) => new Promise((resolve) => {
    const cm = $('#confirm-modal');
    if (!cm) { resolve(true); return; }
    $('#confirm-text').textContent = text;
    cm.classList.remove('hidden');
    const done = (yes) => {
      cm.classList.add('hidden');
      $('#confirm-yes').onclick = null;
      $('#confirm-no').onclick = null;
      resolve(yes);
    };
    $('#confirm-yes').onclick = () => done(true);
    $('#confirm-no').onclick = () => done(false);
  });
  on('#restart-btn', async () => {
    if (mode === 'game' && !game.over && game.ucis.length > 1 && !(await confirmLeave('Leave this game and start a new one?'))) return;
    newGame();
  });
  on('#modal-btn', () => startGame(false, game.two));
  on('#modal-new', newGame);
  on('#modal-review', startReview);
  on('#modal-close', () => $('#modal').classList.add('hidden'));
  on('#review-btn', startReview);
  on('#rematch-btn', () => startGame(false, game.two));
  on('#review-done', () => {
    halt();
    setMode('game');
    viewPly = game.plies.length;
    render();
    updateEvalBar();
  });
  on('#undo-btn', takeback);
  on('#hint-btn', askHint);
  on('#resign-btn', async () => {
    if (game.over || !(await confirmLeave('Resign this game?'))) return;
    finish(game.two ? -game.pos.turn : -game.human, 'resignation');
    render();
    persist();
  });
  on('#draw-btn', async () => {
    if (game.over) return;
    if (game.two) {
      if (!(await confirmLeave('Do both players agree to a draw?'))) return;
    } else if (evalScore * -game.human < -80 || game.ucis.length < 20) {
      say('No draw yet — let’s keep playing!');
      return;
    }
    finish(0, 'agreement');
    render();
    persist();
  });
  on('#flip-btn', () => {
    flipped = !flipped;
    closePromotion();
    orientBoard();
    render(true);
    setEval(evalScore);
  });
  on('#eval-toggle', () => {
    settings.evalBar = !settings.evalBar;
    $('#eval-toggle').setAttribute('aria-pressed', String(settings.evalBar));
    updateEvalBar();
    persist();
  });
  function renderSound() {
    $('#sound-btn').textContent = settings.sound ? '🔊 Sound' : '🔇 Muted';
    $('#sound-btn').setAttribute('aria-pressed', String(settings.sound));
  }
  on('#sound-btn', () => { settings.sound = !settings.sound; renderSound(); SFX.move(); persist(); });
  $all('#color-seg button').forEach((b) => b.addEventListener('click', () => {
    settings.color = b.dataset.v;
    showSetup();
  }));
  $all('#time-seg button').forEach((b) => b.addEventListener('click', () => {
    settings.time = b.dataset.v;
    renderSetup();
    persist();
  }));
  $all('[data-nav]').forEach((b) => b.addEventListener('click', () => {
    goTo({ start: 0, prev: viewPly - 1, next: viewPly + 1, end: game.plies.length }[b.dataset.nav]);
  }));
  for (const sel of ['#move-list', '#review-list']) {
    $(sel).addEventListener('click', (e) => {
      const b = e.target.closest('[data-ply]');
      if (b) goTo(Number(b.dataset.ply));
    });
  }
  $('#eval-graph').addEventListener('click', (e) => {
    const r = $('#eval-graph').getBoundingClientRect();
    goTo(Math.round(((e.clientX - r.left) / r.width) * game.plies.length));
  });
  on('#tab-puzzles', () => {
    if (mode === 'puzzle') return;
    persist();
    loadPuzzle(puzzleData.index);
  });
  on('#tab-play', () => {
    if (mode !== 'puzzle') return;
    if (!resume()) showSetup();
  });
  on('#puzzle-next', () => loadPuzzle(puzzleData.index + 1));
  on('#puzzle-prev', () => loadPuzzle(puzzleData.index - 1));
  on('#puzzle-retry', () => loadPuzzle(puzzleData.index));
  on('#puzzle-hint', puzzleHint);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') goTo(viewPly - 1);
    else if (e.key === 'ArrowRight') goTo(viewPly + 1);
    else if (e.key === 'Escape') { closePromotion(); clearSelection(); premove = null; render(); }
    else return;
    e.preventDefault();
  });
  window.addEventListener('pagehide', persist);

  buildBoard();
  renderSound();
  $('#eval-toggle').setAttribute('aria-pressed', String(settings.evalBar));
  if (!resume()) showSetup();

  window.__CHESS = {
    get state() { return { mode, game, viewPly, puzzle, review, selected, targets, premove }; },
    test: { startGame, showSetup, loadPuzzle, goTo },
  };
})();
