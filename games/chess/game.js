/* Chess — classical board, full rules, computer opponent.
   Engine: 64-square mailbox, alpha-beta negamax with PST eval, SAN, WebAudio synth SFX. */
'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const boardEl = $('#board');
  const frameEl = $('#board-frame');
  const turnLabel = $('#turn-label');
  const statusGlyph = $('#status-glyph');
  const statusSub = $('#status-sub');
  const moveListEl = $('#move-list');
  const trayYou = $('#tray-by-you');
  const trayCpu = $('#tray-by-cpu');
  const modal = $('#modal');

  // ---------- state ----------
  const W = 'w', B = 'b';
  let board, turn, castling, epSq, halfmove, fullmove;
  let lastMove = null;
  let sanHistory = [];      // {san, color}
  let posCounts = new Map();
  let capturedByW = [], capturedByB = [];
  let snapshots = [];
  let selected = null, legalTargets = [];
  let flipped = false;
  let mode = 'ai';          // 'ai' | '2p'
  let humanColor = W;
  let difficulty = 'medium';
  let gameOver = false;
  let aiThinking = false;
  let soundOn = true;
  let pendingPromo = null;

  const PIECE_SVG = { p: 'p', n: 'n', b: 'b', r: 'r', q: 'q', k: 'k' };
  const pieceId = (t, col) => `pc-${col === W ? 'w' : 'b'}${PIECE_SVG[t]}`;
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const NAME = { p: '', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };

  const PST_P = [0,0,0,0,0,0,0,0, 5,10,10,-2,-2,10,10,5, 5,5,5,0,0,5,5,5, 0,0,0,5,5,0,0,0,
    0,0,0,5,5,0,0,0, 5,5,5,10,10,5,5,5, 10,10,10,15,15,10,10,10, 0,0,0,0,0,0,0,0];
  const PST_N = [-5,-4,-3,-3,-3,-3,-4,-5, -4,-2,0,0,0,0,-2,-4, -3,0,5,5,5,5,0,-3,
    -3,5,5,10,10,5,5,-3, -3,0,10,10,10,10,0,-3, -3,5,5,5,5,5,5,-3, -4,-2,0,5,5,0,-2,-4,
    -5,-4,-3,-3,-3,-3,-4,-5];
  const PST_B = [-2,-5,-4,-4,-4,-4,-5,-2, -4,-2,0,0,0,0,-2,-4, -4,0,5,5,5,5,0,-4,
    -4,5,5,10,10,5,5,-4, -4,0,5,10,10,5,0,-4, -4,5,0,0,0,0,5,-4, -4,-2,0,0,0,0,-2,-4,
    -2,-5,-4,-4,-4,-4,-5,-2];
  const PST_R = [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5,
    -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
    0,0,5,5,5,5,0,0];
  const PST_Q = [-2,0,0,0,0,0,0,-2, 0,0,0,5,5,0,0,0, 0,0,5,5,5,5,0,0,
    0,5,5,10,10,5,5,0, 5,5,10,10,10,10,5,5, 0,0,5,5,5,5,0,0, 0,0,0,5,5,0,0,0,
    -2,0,0,0,0,0,0,-2];
  const PST_K = [-3,-4,-4,-5,-5,-4,-4,-3, -3,-4,-4,-5,-5,-4,-4,-3, -3,-4,-4,-5,-5,-4,-4,-3,
    -3,-4,-4,-5,-5,-4,-4,-3, -2,-3,-3,-4,-4,-3,-3,-2, -1,-2,-2,-2,-2,-2,-2,-1,
    2,2,0,0,0,0,2,2, 2,3,5,1,1,5,3,2];
  const PST = { p: PST_P, n: PST_N, b: PST_B, r: PST_R, q: PST_Q, k: PST_K };

  const idx = (r, c) => r * 8 + c;
  const rc = (i) => [i >> 3, i & 7];
  const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const colorOf = (pc) => (pc ? pc.c : null);

  function initBoard() {
    board = new Array(64).fill(null);
    const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
    for (let c = 0; c < 8; c++) {
      board[idx(0, c)] = { t: back[c], c: B };
      board[idx(1, c)] = { t: 'p', c: B };
      board[idx(6, c)] = { t: 'p', c: W };
      board[idx(7, c)] = { t: back[c], c: W };
    }
    turn = W;
    castling = { wk: true, wq: true, bk: true, bq: true };
    epSq = -1;
    halfmove = 0;
    fullmove = 1;
    lastMove = null;
    sanHistory = [];
    posCounts = new Map();
    capturedByW = [];
    capturedByB = [];
    snapshots = [];
    selected = null;
    legalTargets = [];
    gameOver = false;
    aiThinking = false;
    pendingPromo = null;
    countPosition();
  }

  function cloneState() {
    return {
      board: board.map((p) => (p ? { t: p.t, c: p.c } : null)),
      turn, castling: { ...castling }, epSq, halfmove, fullmove,
      lastMove: lastMove ? { ...lastMove } : null,
      sanHistory: sanHistory.map((m) => ({ ...m })),
      capturedByW: [...capturedByW], capturedByB: [...capturedByB],
      posCounts: new Map(posCounts),
    };
  }
  function restoreState(s) {
    board = s.board.map((p) => (p ? { t: p.t, c: p.c } : null));
    turn = s.turn; castling = { ...s.castling }; epSq = s.epSq;
    halfmove = s.halfmove; fullmove = s.fullmove;
    lastMove = s.lastMove ? { ...s.lastMove } : null;
    sanHistory = s.sanHistory.map((m) => ({ ...m }));
    capturedByW = [...s.capturedByW]; capturedByB = [...s.capturedByB];
    posCounts = new Map(s.posCounts);
  }

  function posKey() {
    let s = '';
    for (let i = 0; i < 64; i++) s += board[i] ? (board[i].c === W ? board[i].t.toUpperCase() : board[i].t) : '.';
    return s + turn + (castling.wk ? 'K' : '') + (castling.wq ? 'Q' : '') + (castling.bk ? 'k' : '') + (castling.bq ? 'q' : '') + epSq;
  }
  function countPosition() {
    const k = posKey();
    posCounts.set(k, (posCounts.get(k) || 0) + 1);
  }

  // ---------- attack detection ----------
  function isAttacked(sq, byColor) {
    const [r, c] = rc(sq);
    // pawn
    const dr = byColor === W ? 1 : -1; // white pawns attack upward (from r+1)
    for (const dc of [-1, 1]) {
      const rr = r + dr, cc = c + dc;
      if (onBoard(rr, cc)) {
        const p = board[idx(rr, cc)];
        if (p && p.c === byColor && p.t === 'p') return true;
      }
    }
    // knight
    for (const [dr2, dc2] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) {
      const rr = r + dr2, cc = c + dc2;
      if (onBoard(rr, cc)) {
        const p = board[idx(rr, cc)];
        if (p && p.c === byColor && p.t === 'n') return true;
      }
    }
    // king
    for (let dr2 = -1; dr2 <= 1; dr2++) for (let dc2 = -1; dc2 <= 1; dc2++) {
      if (!dr2 && !dc2) continue;
      const rr = r + dr2, cc = c + dc2;
      if (onBoard(rr, cc)) {
        const p = board[idx(rr, cc)];
        if (p && p.c === byColor && p.t === 'k') return true;
      }
    }
    // sliding
    const slide = (dirs, types) => {
      for (const [dr2, dc2] of dirs) {
        let rr = r + dr2, cc = c + dc2;
        while (onBoard(rr, cc)) {
          const p = board[idx(rr, cc)];
          if (p) {
            if (p.c === byColor && types.includes(p.t)) return true;
            break;
          }
          rr += dr2; cc += dc2;
        }
      }
      return false;
    };
    if (slide([[1,0],[-1,0],[0,1],[0,-1]], ['r', 'q'])) return true;
    if (slide([[1,1],[1,-1],[-1,1],[-1,-1]], ['b', 'q'])) return true;
    return false;
  }
  function kingSquare(color) {
    for (let i = 0; i < 64; i++) if (board[i] && board[i].t === 'k' && board[i].c === color) return i;
    return -1;
  }
  function inCheck(color) {
    const k = kingSquare(color);
    return k >= 0 && isAttacked(k, color === W ? B : W);
  }

  // ---------- move generation ----------
  function genPseudo(color) {
    const moves = [];
    const dir = color === W ? -1 : 1;
    for (let i = 0; i < 64; i++) {
      const p = board[i];
      if (!p || p.c !== color) continue;
      const [r, c] = rc(i);
      if (p.t === 'p') {
        const r1 = r + dir;
        if (onBoard(r1, c) && !board[idx(r1, c)]) {
          pushPawnMove(moves, i, idx(r1, c), r1, c, color);
          const startR = color === W ? 6 : 1;
          if (r === startR && !board[idx(r + 2 * dir, c)]) moves.push({ from: i, to: idx(r + 2 * dir, c), double: true });
        }
        for (const dc of [-1, 1]) {
          const cc = c + dc;
          if (!onBoard(r1, cc)) continue;
          const t = idx(r1, cc);
          if (board[t] && board[t].c !== color) pushPawnMove(moves, i, t, r1, cc, color);
          else if (t === epSq && !board[t]) moves.push({ from: i, to: t, ep: true });
        }
      } else if (p.t === 'n' || p.t === 'k') {
        const deltas = p.t === 'n'
          ? [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]
          : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        for (const [dr2, dc2] of deltas) {
          const rr = r + dr2, cc = c + dc2;
          if (!onBoard(rr, cc)) continue;
          const t = idx(rr, cc);
          if (!board[t] || board[t].c !== color) moves.push({ from: i, to: t });
        }
        if (p.t === 'k') genCastles(moves, i, color);
      } else {
        const dirs = p.t === 'r' ? [[1,0],[-1,0],[0,1],[0,-1]]
          : p.t === 'b' ? [[1,1],[1,-1],[-1,1],[-1,-1]]
          : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
        for (const [dr2, dc2] of dirs) {
          let rr = r + dr2, cc = c + dc2;
          while (onBoard(rr, cc)) {
            const t = idx(rr, cc);
            if (!board[t]) moves.push({ from: i, to: t });
            else {
              if (board[t].c !== color) moves.push({ from: i, to: t });
              break;
            }
            rr += dr2; cc += dc2;
          }
        }
      }
    }
    return moves;
  }
  function pushPawnMove(moves, from, to, r1, c1, color) {
    if (r1 === 0 || r1 === 7) {
      for (const pr of ['q', 'r', 'b', 'n']) moves.push({ from, to, promo: pr });
    } else moves.push({ from, to });
  }
  function genCastles(moves, kSq, color) {
    const home = color === W ? 7 : 0;
    const [r, c] = rc(kSq);
    if (r !== home || c !== 4) return;
    const opp = color === W ? B : W;
    const rights = color === W ? { k: castling.wk, q: castling.wq } : { k: castling.bk, q: castling.bq };
    // king-side
    if (rights.k && !board[idx(home, 5)] && !board[idx(home, 6)]
      && !isAttacked(idx(home, 4), opp) && !isAttacked(idx(home, 5), opp) && !isAttacked(idx(home, 6), opp)) {
      moves.push({ from: kSq, to: idx(home, 6), castle: 'k' });
    }
    // queen-side
    if (rights.q && !board[idx(home, 3)] && !board[idx(home, 2)] && !board[idx(home, 1)]
      && !isAttacked(idx(home, 4), opp) && !isAttacked(idx(home, 3), opp) && !isAttacked(idx(home, 2), opp)) {
      moves.push({ from: kSq, to: idx(home, 2), castle: 'q' });
    }
  }

  function makeMove(m) {
    const p = board[m.from];
    const captured = board[m.to];
    snapshots.push(cloneState());
    // captures list
    if (captured) {
      if (p.c === W) capturedByW.push(captured); else capturedByB.push(captured);
    }
    board[m.to] = p;
    board[m.from] = null;
    if (m.ep) {
      const capIdx = m.to + (p.c === W ? 8 : -8);
      const cap = board[capIdx];
      if (cap) { if (p.c === W) capturedByW.push(cap); else capturedByB.push(cap); }
      board[capIdx] = null;
    }
    if (m.promo) board[m.to] = { t: m.promo, c: p.c };
    if (m.castle) {
      const home = p.c === W ? 7 : 0;
      if (m.castle === 'k') { board[idx(home, 5)] = board[idx(home, 7)]; board[idx(home, 7)] = null; }
      else { board[idx(home, 3)] = board[idx(home, 0)]; board[idx(home, 0)] = null; }
    }
    // rights
    if (p.t === 'k') { if (p.c === W) { castling.wk = castling.wq = false; } else { castling.bk = castling.bq = false; } }
    if (m.from === idx(7, 0) || m.to === idx(7, 0)) castling.wq = false;
    if (m.from === idx(7, 7) || m.to === idx(7, 7)) castling.wk = false;
    if (m.from === idx(0, 0) || m.to === idx(0, 0)) castling.bq = false;
    if (m.from === idx(0, 7) || m.to === idx(0, 7)) castling.bk = false;
    epSq = m.double ? (m.from + m.to) / 2 : -1;
    halfmove = (p.t === 'p' || captured) ? 0 : halfmove + 1;
    if (p.c === B) fullmove++;
    lastMove = { from: m.from, to: m.to };
    turn = turn === W ? B : W;
    countPosition();
    return { captured, mover: p };
  }
  function unmakeMove() {
    if (!snapshots.length) return false;
    restoreState(snapshots.pop());
    return true;
  }

  function legalMoves(color) {
    color = color || turn;
    const out = [];
    for (const m of genPseudo(color)) {
      const snap = cloneState();
      makeMove(m);
      if (!inCheck(color)) out.push(m);
      restoreState(snap);
    }
    return out;
  }

  // ---------- SAN ----------
  function sanFor(m, beforeCheck) {
    const p = board[m.from];
    if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
    let s = '';
    const isCapture = !!board[m.to] || m.ep;
    if (p.t === 'p') {
      if (isCapture) s += 'abcdefgh'[m.from & 7] + 'x';
      s += 'abcdefgh'[m.to & 7] + (8 - (m.to >> 3));
      if (m.promo) s += '=' + NAME[m.promo];
    } else {
      s += NAME[p.t];
      // disambiguation
      const rivals = legalMoves(p.c).filter((o) => o.to === m.to && o.from !== m.from && board[o.from] && board[o.from].t === p.t);
      if (rivals.length) {
        const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
        if (!sameFile) s += 'abcdefgh'[m.from & 7];
        else if (!sameRank) s += String(8 - (m.from >> 3));
        else s += 'abcdefgh'[m.from & 7] + String(8 - (m.from >> 3));
      }
      if (isCapture) s += 'x';
      s += 'abcdefgh'[m.to & 7] + (8 - (m.to >> 3));
    }
    // suffix
    const snap = cloneState();
    makeMove(m);
    const opp = turn;
    const chk = inCheck(opp);
    const hasMoves = legalMoves(opp).length > 0;
    restoreState(snap);
    if (chk) s += hasMoves ? '+' : '#';
    return s;
  }

  // ---------- evaluation & AI ----------
  function evaluate() {
    let score = 0;
    for (let i = 0; i < 64; i++) {
      const p = board[i];
      if (!p) continue;
      const base = VAL[p.t];
      const pst = PST[p.t];
      const pos = p.c === W ? i : 63 - i;
      // mirror pst tables are written for white from rank 8 down; board index 0 = rank 8
      const v = base * 10 + (p.c === W ? pst[i] : pst[56 - (i >> 3) * 8 - (7 - (i & 7))] ?? pst[63 - i]);
      score += p.c === W ? v : -v;
    }
    return score;
  }
  function orderMoves(moves) {
    return moves.sort((a, b) => {
      const av = board[a.to] ? VAL[board[a.to].t] : 0;
      const bv = board[b.to] ? VAL[board[b.to].t] : 0;
      const ap = a.promo ? 8 : 0, bp = b.promo ? 8 : 0;
      return (bv + bp) - (av + ap);
    });
  }
  function negamax(depth, alpha, beta, color) {
    if (depth === 0) return evaluate() * (color === W ? 1 : -1);
    const moves = orderMoves(legalMoves(color));
    if (!moves.length) {
      return inCheck(color) ? -90000 - depth * 100 : 0;
    }
    let best = -Infinity;
    for (const m of moves) {
      const snap = cloneState();
      makeMove(m);
      const v = -negamax(depth - 1, -beta, -alpha, color === W ? B : W);
      restoreState(snap);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }
  function chooseAiMove() {
    const depth = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3;
    const moves = orderMoves(legalMoves(turn));
    if (!moves.length) return null;
    let best = null, bestV = -Infinity;
    for (const m of moves) {
      const snap = cloneState();
      makeMove(m);
      let v = -negamax(depth - 1, -Infinity, Infinity, turn === W ? B : W);
      restoreState(snap);
      if (difficulty === 'easy') v += (Math.random() - 0.5) * 60;
      else if (difficulty === 'medium') v += (Math.random() - 0.5) * 18;
      if (v > bestV) { bestV = v; best = m; }
    }
    return best;
  }

  // ---------- sounds (WebAudio synth) ----------
  let actx = null;
  function audio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    }
    if (actx && actx.state === 'suspended') actx.resume();
    return actx;
  }
  function knock(freq, dur, gain, type) {
    const a = audio();
    if (!a || !soundOn) return;
    const t = a.currentTime;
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
  function noiseBurst(dur, gain, cutoff) {
    const a = audio();
    if (!a || !soundOn) return;
    const t = a.currentTime;
    const len = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = a.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(a.destination);
    src.start(t);
  }
  const SFX = {
    select() { knock(880, 0.06, 0.05, 'triangle'); },
    move() { noiseBurst(0.07, 0.25, 900); knock(220, 0.09, 0.12, 'sine'); },
    capture() { noiseBurst(0.12, 0.4, 1400); knock(160, 0.14, 0.2, 'square'); },
    castle() { noiseBurst(0.07, 0.22, 900); setTimeout(() => { noiseBurst(0.07, 0.22, 900); knock(240, 0.09, 0.1); }, 110); },
    promote() { [440, 550, 660, 880].forEach((f, i) => setTimeout(() => knock(f, 0.12, 0.08, 'triangle'), i * 70)); },
    check() { knock(330, 0.16, 0.12, 'sawtooth'); setTimeout(() => knock(311, 0.2, 0.12, 'sawtooth'), 120); },
    end() { [262, 330, 392, 523].forEach((f, i) => setTimeout(() => knock(f, 0.3, 0.09, 'sine'), i * 120)); },
    illegal() { knock(140, 0.1, 0.08, 'square'); },
  };

  // ---------- rendering ----------
  function pieceSvg(p, extra) {
    const col = p.c === W ? 'white' : 'black';
    return `<svg class="${extra} ${col}" viewBox="0 0 45 45" aria-hidden="true"><use href="#${pieceId(p.t, p.c)}"/></svg>`;
  }
  let squareEls = [];
  function buildBoard() {
    boardEl.innerHTML = '';
    squareEls = new Array(64);
    for (let i = 0; i < 64; i++) {
      const d = document.createElement('button');
      d.className = 'square ' + ((((i >> 3) + (i & 7)) % 2) ? 'dark' : 'light');
      d.dataset.sq = String(i);
      d.setAttribute('role', 'gridcell');
      d.setAttribute('aria-label', 'abcdefgh'[i & 7] + (8 - (i >> 3)));
      boardEl.appendChild(d);
      squareEls[i] = d;
    }
    applyFlip();
  }
  function applyFlip() {
    frameEl.classList.toggle('flipped', flipped);
    const ranks = document.querySelectorAll('.coords-ranks span');
    const files = document.querySelectorAll('.coords-files span');
    const rankText = ['8','7','6','5','4','3','2','1'];
    const fileText = ['a','b','c','d','e','f','g','h'];
    ranks.forEach((s, i) => { s.textContent = flipped ? rankText[7 - i] : rankText[i]; });
    files.forEach((s, i) => { s.textContent = flipped ? fileText[7 - i] : fileText[i]; });
    // reorder squares visually
    for (let vi = 0; vi < 64; vi++) {
      const si = flipped ? 63 - vi : vi;
      boardEl.appendChild(squareEls[si]);
    }
  }
  function render() {
    const check = inCheck(turn);
    for (let i = 0; i < 64; i++) {
      const el = squareEls[i];
      el.classList.remove('selected', 'last-move', 'legal', 'capture', 'in-check', 'hint-from');
      const p = board[i];
      el.innerHTML = p ? pieceSvg(p, 'piece-svg') : '';
    }
    if (lastMove) {
      squareEls[lastMove.from].classList.add('last-move');
      squareEls[lastMove.to].classList.add('last-move');
    }
    if (check) {
      const k = kingSquare(turn);
      if (k >= 0) squareEls[k].classList.add('in-check');
    }
    if (selected != null) {
      squareEls[selected].classList.add('selected');
      for (const m of legalTargets) {
        const el = squareEls[m.to];
        el.classList.add('legal');
        if (board[m.to] || m.ep) el.classList.add('capture');
      }
    }
    // status
    const who = turn === W ? 'White' : 'Black';
    const glyph = turn === W ? '♙' : '♟';
    statusGlyph.textContent = glyph;
    if (gameOver) {
      turnLabel.textContent = 'Game over';
    } else if (mode === 'ai') {
      turnLabel.textContent = turn === humanColor ? 'Your move' : 'Computer thinking…';
    } else {
      turnLabel.textContent = who + ' to move';
    }
    if (check && !gameOver) {
      statusSub.textContent = 'Check!';
      statusSub.classList.add('check');
    } else {
      statusSub.textContent = 'No check';
      statusSub.classList.remove('check');
    }
    // captured trays
    trayYou.innerHTML = capturedByW.map((p) => pieceSvg(p, 'mini-piece')).join('');
    trayCpu.innerHTML = capturedByB.map((p) => pieceSvg(p, 'mini-piece')).join('');
    const matW = capturedByW.reduce((s, p) => s + VAL[p.t], 0);
    const matB = capturedByB.reduce((s, p) => s + VAL[p.t], 0);
    if (matW - matB > 0) trayYou.insertAdjacentHTML('beforeend', `<span class="mat-adv">+${matW - matB}</span>`);
    if (matB - matW > 0) trayCpu.insertAdjacentHTML('beforeend', `<span class="mat-adv">+${matB - matW}</span>`);
    // move list
    renderMoves();
  }
  function renderMoves() {
    moveListEl.innerHTML = '';
    for (let i = 0; i < sanHistory.length; i += 2) {
      const li = document.createElement('li');
      const no = document.createElement('span');
      no.className = 'mv-no';
      no.textContent = (i / 2 + 1) + '.';
      const w = document.createElement('span');
      w.className = 'mv-san';
      w.textContent = sanHistory[i] ? sanHistory[i].san : '';
      const b = document.createElement('span');
      b.className = 'mv-san';
      b.textContent = sanHistory[i + 1] ? sanHistory[i + 1].san : '';
      li.append(no, w, b);
      moveListEl.appendChild(li);
    }
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  // ---------- game flow ----------
  function finishResult(title, text) {
    gameOver = true;
    SFX.end();
    render();
    setTimeout(() => showModal(title, text, 'Play Again', newGame), 500);
  }
  function checkGameEnd() {
    const moves = legalMoves(turn);
    if (!moves.length) {
      if (inCheck(turn)) {
        const winner = turn === W ? 'Black' : 'White';
        finishResult('👑 Checkmate', `${winner} wins by checkmate.`);
      } else {
        finishResult('🤝 Stalemate', 'No legal moves — the game is a draw.');
      }
      return true;
    }
    if (halfmove >= 100) {
      finishResult('🤝 Draw', 'Fifty-move rule — the game is a draw.');
      return true;
    }
    if ((posCounts.get(posKey()) || 0) >= 3) {
      finishResult('🤝 Draw', 'Threefold repetition — the game is a draw.');
      return true;
    }
    // insufficient material
    const pieces = board.filter(Boolean);
    const noHeavy = pieces.every((p) => p.t !== 'p' && p.t !== 'r' && p.t !== 'q');
    if (noHeavy) {
      const minors = pieces.filter((p) => p.t === 'n' || p.t === 'b').length;
      if (minors <= 2) {
        finishResult('🤝 Draw', 'Insufficient material — the game is a draw.');
        return true;
      }
    }
    return false;
  }

  function applyMove(m, isHuman) {
    const san = sanFor(m);
    const mover = board[m.from];
    const wasCapture = !!board[m.to] || m.ep;
    makeMove(m);
    sanHistory.push({ san, color: mover.c });
    selected = null;
    legalTargets = [];
    if (m.promo) SFX.promote();
    else if (m.castle) SFX.castle();
    else if (wasCapture) SFX.capture();
    else SFX.move();
    if (!gameOver && inCheck(turn)) SFX.check();
    render();
    if (checkGameEnd()) return;
    if (mode === 'ai' && turn !== humanColor) scheduleAi();
  }
  function scheduleAi() {
    if (aiThinking || gameOver) return;
    aiThinking = true;
    render();
    setTimeout(() => {
      const m = chooseAiMove();
      aiThinking = false;
      if (m) applyMove(m, false);
      else render();
    }, 320);
  }

  function tryMove(from, to) {
    const cands = legalTargets.filter((m) => m.from === from && m.to === to);
    if (!cands.length) return false;
    if (cands.length > 1 && cands[0].promo) {
      pendingPromo = { from, to };
      showPromoPicker(board[from].c);
      return true;
    }
    applyMove(cands[0], true);
    return true;
  }

  function showPromoPicker(color) {
    const ov = document.createElement('div');
    ov.className = 'promo-overlay';
    const box = document.createElement('div');
    box.className = 'promo-box';
    box.innerHTML = '<h3>Promote to</h3>';
    const row = document.createElement('div');
    row.className = 'promo-pick';
    for (const t of ['q', 'r', 'b', 'n']) {
      const b = document.createElement('button');
      b.innerHTML = `<svg class="${color === W ? 'white' : 'black'}" viewBox="0 0 45 45"><use href="#${pieceId(t, color)}"/></svg>`;
      b.setAttribute('aria-label', t);
      b.addEventListener('click', () => {
        ov.remove();
        const m = legalTargets.find((mm) => mm.from === pendingPromo.from && mm.to === pendingPromo.to && mm.promo === t);
        pendingPromo = null;
        if (m) applyMove(m, true);
      });
      row.appendChild(b);
    }
    box.appendChild(row);
    ov.appendChild(box);
    document.body.appendChild(ov);
  }

  function onSquareClick(sq) {
    if (gameOver || aiThinking) return;
    if (mode === 'ai' && turn !== humanColor) return;
    const p = board[sq];
    if (selected != null) {
      if (sq === selected) { selected = null; legalTargets = []; render(); return; }
      if (tryMove(selected, sq)) return;
      if (p && p.c === turn) {
        selected = sq;
        legalTargets = legalMoves(turn).filter((m) => m.from === sq);
        SFX.select();
        render();
        return;
      }
      SFX.illegal();
      selected = null;
      legalTargets = [];
      render();
      return;
    }
    if (p && p.c === turn) {
      selected = sq;
      legalTargets = legalMoves(turn).filter((m) => m.from === sq);
      SFX.select();
      render();
    }
  }

  // drag & drop
  let drag = null;
  boardEl.addEventListener('pointerdown', (e) => {
    const sqEl = e.target.closest('.square');
    if (!sqEl || gameOver || aiThinking) return;
    if (mode === 'ai' && turn !== humanColor) return;
    const sq = Number(sqEl.dataset.sq);
    const p = board[sq];
    if (!p || p.c !== turn) { onSquareClick(sq); return; }
    drag = { from: sq, x0: e.clientX, y0: e.clientY, moved: false, ghost: null };
    boardEl.setPointerCapture(e.pointerId);
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
      const p = board[drag.from];
      const g = document.createElement('div');
      g.innerHTML = pieceSvg(p, 'piece-svg');
      const svg = g.firstChild;
      svg.classList.add('drag-ghost');
      document.body.appendChild(svg);
      drag.ghost = svg;
      selected = drag.from;
      legalTargets = legalMoves(turn).filter((m) => m.from === drag.from);
      squareEls[drag.from].classList.add('selected');
      for (const m of legalTargets) {
        const el = squareEls[m.to];
        el.classList.add('legal');
        if (board[m.to] || m.ep) el.classList.add('capture');
      }
    }
    if (drag.moved && drag.ghost) {
      drag.ghost.style.left = e.clientX + 'px';
      drag.ghost.style.top = e.clientY + 'px';
    }
  });
  boardEl.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.ghost) d.ghost.remove();
    if (!d.moved) { onSquareClick(d.from); return; }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const sqEl = el && el.closest ? el.closest('.square') : null;
    if (sqEl) {
      const to = Number(sqEl.dataset.sq);
      if (to !== d.from) {
        // select then move
        selected = d.from;
        legalTargets = legalMoves(turn).filter((m) => m.from === d.from);
        tryMove(d.from, to);
        return;
      }
    }
    selected = null;
    legalTargets = [];
    render();
  });
  boardEl.addEventListener('click', (e) => {
    if (drag && drag.moved) return;
    const sqEl = e.target.closest('.square');
    if (sqEl) onSquareClick(Number(sqEl.dataset.sq));
  });

  // ---------- controls ----------
  function setMode(m2) {
    mode = m2;
    $('#mode-ai').classList.toggle('active', m2 === 'ai');
    $('#mode-2p').classList.toggle('active', m2 === '2p');
    $('#play-as-wrap').style.display = m2 === 'ai' ? '' : 'none';
    newGame();
  }
  $('#mode-ai').addEventListener('click', () => setMode('ai'));
  $('#mode-2p').addEventListener('click', () => setMode('2p'));
  $('#play-white').addEventListener('click', () => { humanColor = W; $('#play-white').classList.add('active'); $('#play-black').classList.remove('active'); newGame(); });
  $('#play-black').addEventListener('click', () => { humanColor = B; $('#play-black').classList.add('active'); $('#play-white').classList.remove('active'); newGame(); });
  $('#flip-btn').addEventListener('click', () => { flipped = !flipped; applyFlip(); });
  $('#undo-btn').addEventListener('click', () => {
    if (gameOver || aiThinking || !snapshots.length) return;
    const plies = mode === 'ai' ? 2 : 1;
    for (let i = 0; i < plies && snapshots.length; i++) {
      if (gameOver && i === 0 && mode === 'ai') break;
      unmakeMove();
      sanHistory.pop();
      gameOver = false;
      modal.classList.add('hidden');
    }
    selected = null;
    legalTargets = [];
    render();
    if (mode === 'ai' && turn !== humanColor) scheduleAi();
  });
  $('#sound-btn').addEventListener('click', () => {
    soundOn = !soundOn;
    $('#sound-btn').textContent = soundOn ? '🔊 Sound' : '🔇 Muted';
    $('#sound-btn').setAttribute('aria-pressed', String(soundOn));
    if (soundOn) SFX.select();
  });

  function newGame() {
    initBoard();
    modal.classList.add('hidden');
    render();
    if (mode === 'ai' && turn !== humanColor) scheduleAi();
  }
  $('#restart-btn').addEventListener('click', newGame);
  $('#modal-btn').addEventListener('click', newGame);

  initGameFrame({
    title: 'Chess',
    emoji: '♟️',
    difficulties: ['easy', 'medium', 'hard'],
    defaultDifficulty: difficulty,
    onDifficulty: (d) => { difficulty = d; },
    onRestart: newGame,
  });
  buildBoard();
  newGame();
  window.__CHESS = {
    get state() { return { board, turn, mode, difficulty, gameOver }; },
    get sanHistory() { return sanHistory; },
    test: { onSquareClick, setMode, newGame, get legalTargets() { return legalTargets; }, get selected() { return selected; } },
  };
})();
