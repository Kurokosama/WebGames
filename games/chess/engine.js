/* Chess engine — full rules + computer search. No DOM.
   Loaded twice: by the page (rules, notation) and as a Web Worker (searching).
   Board: 64 squares, index 0 = a8, 63 = h1. White pieces > 0, black < 0. */
'use strict';
(function (root) {
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const WHITE = 1, BLACK = -1;
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const LETTERS = ' pnbrqk';
  const F_EP = 1, F_CASTLE = 2, F_DOUBLE = 3;

  // move = from | to<<6 | promo<<12 | flag<<15
  const encode = (from, to, promo, flag) => from | (to << 6) | ((promo || 0) << 12) | ((flag || 0) << 15);
  const mFrom = (m) => m & 63;
  const mTo = (m) => (m >> 6) & 63;
  const mPromo = (m) => (m >> 12) & 7;
  const mFlag = (m) => (m >> 15) & 3;
  const squareName = (s) => 'abcdefgh'[s & 7] + (8 - (s >> 3));
  const squareIndex = (name) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]);
  const toUci = (m) => squareName(mFrom(m)) + squareName(mTo(m)) + (mPromo(m) ? LETTERS[mPromo(m)] : '');

  // ---------- precomputed geometry ----------
  const KNIGHT = [], KING = [], RAYS = [];
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (let s = 0; s < 64; s++) {
    const r = s >> 3, c = s & 7;
    const jump = (list) => list
      .map(([dr, dc]) => [r + dr, c + dc])
      .filter(([y, x]) => y >= 0 && y < 8 && x >= 0 && x < 8)
      .map(([y, x]) => y * 8 + x);
    KNIGHT[s] = jump([[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]);
    KING[s] = jump(DIRS);
    RAYS[s] = DIRS.map(([dr, dc]) => {
      const ray = [];
      let y = r + dr, x = c + dc;
      while (y >= 0 && y < 8 && x >= 0 && x < 8) { ray.push(y * 8 + x); y += dr; x += dc; }
      return ray;
    });
  }

  // ---------- zobrist hashing (deterministic) ----------
  let zseed = 0x2545f491;
  const rnd = () => {
    zseed ^= zseed << 13; zseed ^= zseed >>> 17; zseed ^= zseed << 5;
    return zseed | 0;
  };
  const Z = () => [rnd(), rnd()];
  const ZP = []; for (let i = 0; i < 13 * 64; i++) ZP.push(Z());
  const ZC = []; for (let i = 0; i < 16; i++) ZC.push(Z());
  const ZEP = []; for (let i = 0; i < 8; i++) ZEP.push(Z());
  const ZSIDE = Z();

  // castling rights bits: 1 K, 2 Q, 4 k, 8 q
  const RIGHTS_MASK = new Array(64).fill(15);
  RIGHTS_MASK[60] = 12; RIGHTS_MASK[63] = 14; RIGHTS_MASK[56] = 13;
  RIGHTS_MASK[4] = 3; RIGHTS_MASK[7] = 11; RIGHTS_MASK[0] = 7;

  class Position {
    constructor(fen) { this.load(fen || START_FEN); }

    load(fen) {
      const [placement, side, rights, ep, half, full] = fen.trim().split(/\s+/);
      this.board = new Array(64).fill(0);
      this.kings = [-1, -1];
      let s = 0;
      for (const ch of placement) {
        if (ch === '/') continue;
        if (ch >= '1' && ch <= '8') { s += Number(ch); continue; }
        const type = LETTERS.indexOf(ch.toLowerCase());
        const color = ch === ch.toUpperCase() ? WHITE : BLACK;
        this.board[s] = type * color;
        if (type === K) this.kings[color === WHITE ? 0 : 1] = s;
        s++;
      }
      this.turn = side === 'b' ? BLACK : WHITE;
      this.castling = 0;
      if (rights && rights !== '-') {
        if (rights.includes('K')) this.castling |= 1;
        if (rights.includes('Q')) this.castling |= 2;
        if (rights.includes('k')) this.castling |= 4;
        if (rights.includes('q')) this.castling |= 8;
      }
      this.ep = ep && ep !== '-' ? squareIndex(ep) : -1;
      this.halfmove = Number(half || 0);
      this.fullmove = Number(full || 1);
      this.stack = [];
      this.computeHash();
      return this;
    }

    fen() {
      let out = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let c = 0; c < 8; c++) {
          const p = this.board[r * 8 + c];
          if (!p) { empty++; continue; }
          if (empty) { out += empty; empty = 0; }
          const l = LETTERS[Math.abs(p)];
          out += p > 0 ? l.toUpperCase() : l;
        }
        if (empty) out += empty;
        if (r < 7) out += '/';
      }
      const rights = (this.castling & 1 ? 'K' : '') + (this.castling & 2 ? 'Q' : '')
        + (this.castling & 4 ? 'k' : '') + (this.castling & 8 ? 'q' : '');
      return `${out} ${this.turn === WHITE ? 'w' : 'b'} ${rights || '-'} ${this.ep < 0 ? '-' : squareName(this.ep)} ${this.halfmove} ${this.fullmove}`;
    }

    computeHash() {
      let lo = 0, hi = 0;
      const x = (z) => { lo ^= z[0]; hi ^= z[1]; };
      for (let s = 0; s < 64; s++) if (this.board[s]) x(ZP[(this.board[s] + 6) * 64 + s]);
      x(ZC[this.castling]);
      if (this.ep >= 0) x(ZEP[this.ep & 7]);
      if (this.turn === BLACK) x(ZSIDE);
      this.lo = lo; this.hi = hi;
    }

    isAttacked(sq, by) {
      const b = this.board;
      const r = sq >> 3, c = sq & 7;
      const pr = r + by; // a white pawn attacks from one rank below (larger index)
      if (pr >= 0 && pr < 8) {
        if (c > 0 && b[pr * 8 + c - 1] === P * by) return true;
        if (c < 7 && b[pr * 8 + c + 1] === P * by) return true;
      }
      const kn = KNIGHT[sq];
      for (let i = 0; i < kn.length; i++) if (b[kn[i]] === N * by) return true;
      const kg = KING[sq];
      for (let i = 0; i < kg.length; i++) if (b[kg[i]] === K * by) return true;
      const rays = RAYS[sq];
      for (let d = 0; d < 8; d++) {
        const ray = rays[d];
        for (let i = 0; i < ray.length; i++) {
          const p = b[ray[i]];
          if (!p) continue;
          if (p === Q * by || p === (d < 4 ? R : B) * by) return true;
          break;
        }
      }
      return false;
    }

    inCheck(color) {
      const side = color || this.turn;
      const k = this.kings[side === WHITE ? 0 : 1];
      return k >= 0 && this.isAttacked(k, -side);
    }

    // pseudo-legal moves; capturesOnly also includes queen promotions
    generate(capturesOnly) {
      const out = [], b = this.board, us = this.turn;
      for (let s = 0; s < 64; s++) {
        const p = b[s];
        if (p * us <= 0) continue;
        const type = p * us, r = s >> 3, c = s & 7;
        if (type === P) {
          const to = s - 8 * us;
          if (to < 0 || to > 63) continue;
          const promoting = (to >> 3) === (us === WHITE ? 0 : 7);
          const add = (t, flag) => {
            if (promoting) {
              out.push(encode(s, t, Q));
              if (!capturesOnly) out.push(encode(s, t, N), encode(s, t, R), encode(s, t, B));
            } else out.push(encode(s, t, 0, flag));
          };
          if (!b[to] && (!capturesOnly || promoting)) {
            add(to);
            if (r === (us === WHITE ? 6 : 1) && !b[to - 8 * us]) out.push(encode(s, to - 8 * us, 0, F_DOUBLE));
          }
          for (let dc = -1; dc <= 1; dc += 2) {
            if (c + dc < 0 || c + dc > 7) continue;
            const t = to + dc;
            if (b[t] * us < 0) add(t);
            else if (t === this.ep) out.push(encode(s, t, 0, F_EP));
          }
        } else if (type === N || type === K) {
          const list = type === N ? KNIGHT[s] : KING[s];
          for (let i = 0; i < list.length; i++) {
            const t = list[i];
            if (capturesOnly ? b[t] * us < 0 : b[t] * us <= 0) out.push(encode(s, t));
          }
          if (type === K && !capturesOnly) this.genCastles(out, s);
        } else {
          const start = type === B ? 4 : 0, end = type === R ? 4 : 8;
          for (let d = start; d < end; d++) {
            const ray = RAYS[s][d];
            for (let i = 0; i < ray.length; i++) {
              const t = ray[i];
              if (!b[t]) { if (!capturesOnly) out.push(encode(s, t)); continue; }
              if (b[t] * us < 0) out.push(encode(s, t));
              break;
            }
          }
        }
      }
      return out;
    }

    genCastles(out, k) {
      const us = this.turn, home = us === WHITE ? 60 : 4;
      if (k !== home) return;
      const b = this.board, them = -us;
      const short = us === WHITE ? 1 : 4, long = us === WHITE ? 2 : 8;
      if ((this.castling & short) && b[home + 3] === R * us && !b[home + 1] && !b[home + 2]
        && !this.isAttacked(home, them) && !this.isAttacked(home + 1, them) && !this.isAttacked(home + 2, them)) {
        out.push(encode(home, home + 2, 0, F_CASTLE));
      }
      if ((this.castling & long) && b[home - 4] === R * us && !b[home - 1] && !b[home - 2] && !b[home - 3]
        && !this.isAttacked(home, them) && !this.isAttacked(home - 1, them) && !this.isAttacked(home - 2, them)) {
        out.push(encode(home, home - 2, 0, F_CASTLE));
      }
    }

    // returns false (and leaves the position unchanged) if the move exposes the king
    make(m) {
      const b = this.board, from = mFrom(m), to = mTo(m), flag = mFlag(m), promo = mPromo(m);
      const piece = b[from], us = this.turn;
      const capSq = flag === F_EP ? to + 8 * us : to;
      const captured = b[capSq];
      this.stack.push({
        m, piece, captured, capSq,
        castling: this.castling, ep: this.ep, halfmove: this.halfmove, lo: this.lo, hi: this.hi,
      });
      let lo = this.lo, hi = this.hi;
      const x = (z) => { lo ^= z[0]; hi ^= z[1]; };
      const zp = (p, s) => x(ZP[(p + 6) * 64 + s]);
      if (captured) { zp(captured, capSq); b[capSq] = 0; }
      const placed = promo ? promo * us : piece;
      zp(piece, from); zp(placed, to);
      b[from] = 0; b[to] = placed;
      if (flag === F_CASTLE) {
        const rf = to > from ? to + 1 : to - 2, rt = to > from ? to - 1 : to + 1;
        zp(b[rf], rf); zp(b[rf], rt);
        b[rt] = b[rf]; b[rf] = 0;
      }
      if (piece * us === K) this.kings[us === WHITE ? 0 : 1] = to;
      x(ZC[this.castling]);
      this.castling &= RIGHTS_MASK[from] & RIGHTS_MASK[to];
      x(ZC[this.castling]);
      if (this.ep >= 0) x(ZEP[this.ep & 7]);
      this.ep = -1;
      // only remember en passant when it can really be taken (keeps repetition detection honest)
      if (flag === F_DOUBLE) {
        const c = to & 7;
        if ((c > 0 && b[to - 1] === -P * us) || (c < 7 && b[to + 1] === -P * us)) {
          this.ep = (from + to) >> 1;
          x(ZEP[this.ep & 7]);
        }
      }
      this.halfmove = (piece * us === P || captured) ? 0 : this.halfmove + 1;
      if (us === BLACK) this.fullmove++;
      this.turn = -us;
      x(ZSIDE);
      this.lo = lo; this.hi = hi;
      if (this.inCheck(us)) { this.unmake(); return false; }
      return true;
    }

    unmake() {
      const u = this.stack.pop();
      const b = this.board, from = mFrom(u.m), to = mTo(u.m), flag = mFlag(u.m);
      this.turn = -this.turn;
      const us = this.turn;
      b[from] = u.piece; b[to] = 0;
      if (u.captured) b[u.capSq] = u.captured;
      if (flag === F_CASTLE) {
        const rf = to > from ? to + 1 : to - 2, rt = to > from ? to - 1 : to + 1;
        b[rf] = b[rt]; b[rt] = 0;
      }
      if (u.piece * us === K) this.kings[us === WHITE ? 0 : 1] = from;
      if (us === BLACK) this.fullmove--;
      this.castling = u.castling; this.ep = u.ep; this.halfmove = u.halfmove;
      this.lo = u.lo; this.hi = u.hi;
    }

    legalMoves() {
      return this.generate(false).filter((m) => {
        if (!this.make(m)) return false;
        this.unmake();
        return true;
      });
    }

    findMove(uci) {
      return this.legalMoves().find((m) => toUci(m) === uci) || 0;
    }

    // how many times the current position has occurred, counting now
    repetitions() {
      let n = 1;
      const s = this.stack;
      for (let i = s.length - 2; i >= 0 && i >= s.length - this.halfmove; i -= 2) {
        if (s[i].lo === this.lo && s[i].hi === this.hi) n++;
      }
      return n;
    }

    insufficientMaterial() {
      const minors = [];
      for (let s = 0; s < 64; s++) {
        const t = Math.abs(this.board[s]);
        if (!t || t === K) continue;
        if (t === P || t === R || t === Q) return false;
        minors.push({ t, shade: ((s >> 3) + (s & 7)) & 1 });
      }
      if (minors.length <= 1) return true;
      return minors.every((x) => x.t === B && x.shade === minors[0].shade);
    }

    // null while the game goes on
    result() {
      if (!this.legalMoves().length) {
        return this.inCheck()
          ? { winner: -this.turn, reason: 'checkmate' }
          : { winner: 0, reason: 'stalemate' };
      }
      if (this.insufficientMaterial()) return { winner: 0, reason: 'insufficient material' };
      if (this.halfmove >= 100) return { winner: 0, reason: 'the fifty-move rule' };
      if (this.repetitions() >= 3) return { winner: 0, reason: 'threefold repetition' };
      return null;
    }

    san(m) {
      const from = mFrom(m), to = mTo(m), flag = mFlag(m);
      const type = Math.abs(this.board[from]);
      const legal = this.legalMoves();
      let s;
      if (flag === F_CASTLE) s = to > from ? 'O-O' : 'O-O-O';
      else {
        const capture = !!this.board[to] || flag === F_EP;
        if (type === P) {
          s = (capture ? 'abcdefgh'[from & 7] + 'x' : '') + squareName(to);
          if (mPromo(m)) s += '=' + LETTERS[mPromo(m)].toUpperCase();
        } else {
          s = LETTERS[type].toUpperCase();
          const rivals = legal.filter((o) => mTo(o) === to && mFrom(o) !== from && Math.abs(this.board[mFrom(o)]) === type);
          if (rivals.length) {
            if (!rivals.some((o) => (mFrom(o) & 7) === (from & 7))) s += squareName(from)[0];
            else if (!rivals.some((o) => (mFrom(o) >> 3) === (from >> 3))) s += squareName(from)[1];
            else s += squareName(from);
          }
          s += (capture ? 'x' : '') + squareName(to);
        }
      }
      if (this.make(m)) {
        if (this.inCheck()) s += this.legalMoves().length ? '+' : '#';
        this.unmake();
      }
      return s;
    }

    perft(depth) {
      if (depth === 0) return 1;
      let n = 0;
      for (const m of this.generate(false)) {
        if (!this.make(m)) continue;
        n += this.perft(depth - 1);
        this.unmake();
      }
      return n;
    }
  }

  // ---------- evaluation (centipawns) ----------
  const VALUE = [0, 100, 320, 330, 500, 950, 0];
  // tables are written from White's side, a8 first
  const PST = [
    null,
    [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 12, 14, 22, 32, 32, 22, 14, 12, 5, 6, 12, 26, 26, 10, 6, 5,
      0, 0, 4, 24, 24, 0, 0, 0, 5, -4, -8, 2, 2, -10, -4, 5, 5, 10, 10, -22, -22, 12, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 12, 16, 16, 12, 0, -30, -30, 6, 16, 22, 22, 16, 6, -30,
      -30, 0, 16, 22, 22, 16, 0, -30, -30, 6, 12, 16, 16, 12, 6, -30, -40, -20, 0, 6, 6, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 6, 10, 10, 6, 0, -10, -10, 6, 6, 12, 12, 6, 6, -10,
      -10, 0, 12, 12, 12, 12, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 8, 0, 2, 2, 0, 8, -10, -20, -10, -14, -10, -10, -14, -10, -20],
    [0, 0, 0, 0, 0, 0, 0, 0, 8, 14, 14, 14, 14, 14, 14, 8, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -2, -2, 4, 8, 8, 6, -2, -2],
    [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    [-40, -50, -50, -60, -60, -50, -50, -40, -40, -50, -50, -60, -60, -50, -50, -40, -40, -50, -50, -60, -60, -50, -50, -40,
      -40, -50, -50, -60, -60, -50, -50, -40, -30, -40, -40, -50, -50, -40, -40, -30, -15, -25, -25, -30, -30, -25, -25, -15,
      18, 16, -4, -10, -10, -4, 16, 18, 20, 34, 12, -6, 2, 0, 36, 22],
  ];
  const KING_END = [-50, -30, -20, -15, -15, -20, -30, -50, -30, -10, 5, 10, 10, 5, -10, -30, -20, 5, 22, 30, 30, 22, 5, -20,
    -15, 10, 30, 40, 40, 30, 10, -15, -15, 10, 30, 40, 40, 30, 10, -15, -20, 5, 22, 30, 30, 22, 5, -20,
    -30, -15, 0, 5, 5, 0, -15, -30, -50, -30, -25, -20, -20, -25, -30, -50];
  const PHASE = [0, 0, 1, 1, 2, 4, 0];
  const PASSED = [0, 90, 60, 40, 25, 15, 10, 0]; // by rows left to travel

  function evaluate(pos) {
    const b = pos.board;
    let score = 0, phase = 0, mat = 0;
    const bishops = [0, 0], rooks = [], pawns = [[], []];
    const files = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
    for (let s = 0; s < 64; s++) {
      const p = b[s];
      if (!p) continue;
      const side = p > 0 ? 0 : 1, sign = p > 0 ? 1 : -1, t = p * sign;
      const view = p > 0 ? s : s ^ 56;
      phase += PHASE[t];
      mat += VALUE[t] * sign;
      if (t !== K) score += (VALUE[t] + PST[t][view]) * sign;
      if (t === P) { pawns[side].push(s); files[side][s & 7]++; }
      else if (t === B) bishops[side]++;
      else if (t === R) rooks.push(s);
    }
    phase = Math.min(24, phase);
    for (let side = 0; side < 2; side++) {
      const sign = side ? -1 : 1;
      if (bishops[side] >= 2) score += 35 * sign;
      for (const s of pawns[side]) {
        const f = s & 7, row = side ? 7 - (s >> 3) : s >> 3;
        if (files[side][f] > 1) score -= 10 * sign;
        if (!(files[side][f - 1]) && !(files[side][f + 1])) score -= 12 * sign;
        const passed = !pawns[1 - side].some((o) => Math.abs((o & 7) - f) <= 1 && (side ? (o >> 3) > (s >> 3) : (o >> 3) < (s >> 3)));
        if (passed) score += Math.round(PASSED[row] * (1 + (24 - phase) / 24)) * sign;
      }
      // king placement, blended from middlegame to endgame
      const k = pos.kings[side];
      if (k >= 0) {
        const view = side ? k ^ 56 : k;
        score += Math.round((PST[K][view] * phase + KING_END[view] * (24 - phase)) / 24) * sign;
        if (phase > 10) {
          let shield = 0;
          for (const t of KING[k]) if (b[t] === (side ? -P : P)) shield++;
          score += Math.min(3, shield) * 9 * sign;
        }
      }
    }
    for (const s of rooks) {
      const side = b[s] > 0 ? 0 : 1, f = s & 7;
      if (!files[side][f]) score += (files[1 - side][f] ? 12 : 24) * (side ? -1 : 1);
    }
    // mop-up: help the stronger side drive a lone king to the edge and finish the game
    if (phase < 10 && Math.abs(mat) >= 400) {
      const strong = mat > 0 ? 0 : 1, sk = pos.kings[strong], wk = pos.kings[1 - strong];
      const edge = Math.abs((wk & 7) - 3.5) + Math.abs((wk >> 3) - 3.5);
      const dist = Math.abs((wk & 7) - (sk & 7)) + Math.abs((wk >> 3) - (sk >> 3));
      score += Math.round(edge * 12 + (14 - dist) * 5) * (strong ? -1 : 1);
    }
    return score * pos.turn + 8;
  }

  // ---------- search ----------
  const MATE = 30000;
  const TT_SIZE = 1 << 18;
  const tt = new Array(TT_SIZE);
  const TIMEOUT = {};
  let nodes = 0, deadline = Infinity, killers = [], history = [];

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function order(pos, moves, first, ply) {
    const b = pos.board;
    const scores = new Map();
    for (const m of moves) {
      let s = 0;
      const victim = Math.abs(b[mTo(m)]) || (mFlag(m) === F_EP ? P : 0);
      if (m === first) s = 1e9;
      else if (victim) s = 1e6 + VALUE[victim] * 10 - VALUE[Math.abs(b[mFrom(m)])];
      else if (mPromo(m) === Q) s = 9e5;
      else if (killers[ply] && killers[ply].includes(m)) s = 8e5;
      else s = history[m & 4095] || 0;
      scores.set(m, s);
    }
    return moves.sort((a, c) => scores.get(c) - scores.get(a));
  }

  function tick() {
    if ((++nodes & 1023) === 0 && now() > deadline) throw TIMEOUT;
  }

  function quiesce(pos, alpha, beta, ply) {
    tick();
    const stand = evaluate(pos);
    if (stand >= beta || ply > 40) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of order(pos, pos.generate(true), 0, ply)) {
      const victim = Math.abs(pos.board[mTo(m)]) || P;
      if (stand + VALUE[victim] + 200 < alpha && !mPromo(m)) continue;
      if (!pos.make(m)) continue;
      const v = -quiesce(pos, -beta, -alpha, ply + 1);
      pos.unmake();
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function negamax(pos, depth, alpha, beta, ply, canNull) {
    tick();
    if (pos.halfmove >= 100 || pos.repetitions() >= 2 || pos.insufficientMaterial()) return 0;
    const inCheck = pos.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return quiesce(pos, alpha, beta, ply);

    const slot = (pos.lo >>> 0) % TT_SIZE;
    const entry = tt[slot];
    let ttMove = 0;
    if (entry && entry.lo === pos.lo && entry.hi === pos.hi) {
      ttMove = entry.move;
      if (entry.depth >= depth) {
        let v = entry.value;
        if (v > MATE - 500) v -= ply; else if (v < -MATE + 500) v += ply;
        if (entry.flag === 0 || (entry.flag === 1 && v >= beta) || (entry.flag === -1 && v <= alpha)) return v;
      }
    }

    // null move: if passing still beats beta, this line is not worth a full look
    if (canNull && !inCheck && depth >= 3 && beta < MATE - 500 && hasPieces(pos) && evaluate(pos) >= beta) {
      const { ep, lo, hi, halfmove } = pos;
      if (ep >= 0) { pos.lo ^= ZEP[ep & 7][0]; pos.hi ^= ZEP[ep & 7][1]; pos.ep = -1; }
      pos.lo ^= ZSIDE[0]; pos.hi ^= ZSIDE[1];
      pos.turn = -pos.turn; pos.halfmove = 0;
      let v;
      try { v = -negamax(pos, depth - 3, -beta, -beta + 1, ply + 1, false); }
      finally { pos.turn = -pos.turn; pos.ep = ep; pos.lo = lo; pos.hi = hi; pos.halfmove = halfmove; }
      if (v >= beta) return beta;
    }

    const alphaStart = alpha;
    let best = -Infinity, bestMove = 0, legal = 0;
    for (const m of order(pos, pos.generate(false), ttMove, ply)) {
      const quiet = !pos.board[mTo(m)] && !mPromo(m) && mFlag(m) !== F_EP;
      if (!pos.make(m)) continue;
      legal++;
      let v;
      if (legal === 1) v = -negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
      else {
        const reduce = depth >= 3 && legal > 4 && quiet && !inCheck && !pos.inCheck() ? 1 : 0;
        v = -negamax(pos, depth - 1 - reduce, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && (reduce || v < beta)) v = -negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (v > best) { best = v; bestMove = m; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (quiet) {
          killers[ply] = [m, killers[ply] ? killers[ply][0] : 0];
          history[m & 4095] = (history[m & 4095] || 0) + depth * depth;
        }
        break;
      }
    }
    if (!legal) return inCheck ? -MATE + ply : 0;

    let stored = best;
    if (stored > MATE - 500) stored += ply; else if (stored < -MATE + 500) stored -= ply;
    tt[slot] = { lo: pos.lo, hi: pos.hi, depth, value: stored, move: bestMove, flag: best >= beta ? 1 : best <= alphaStart ? -1 : 0 };
    return best;
  }

  function hasPieces(pos) {
    for (let s = 0; s < 64; s++) {
      const t = pos.board[s] * pos.turn;
      if (t > P && t < K) return true;
    }
    return false;
  }

  // iterative deepening; score is from the side to move
  function search(pos, opts) {
    const maxDepth = opts.depth || 32;
    const start = now();
    deadline = opts.time ? start + opts.time : Infinity;
    nodes = 0; killers = []; history = [];
    const rootDepth = pos.stack.length;
    const snapshot = { turn: pos.turn, ep: pos.ep, lo: pos.lo, hi: pos.hi };
    let moves = pos.legalMoves();
    if (!moves.length) return { move: 0, score: pos.inCheck() ? -MATE : 0, depth: 0 };
    let best = moves[0], bestScore = evaluate(pos), reached = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
      let alpha = -Infinity, iterBest = 0;
      try {
        moves = order(pos, moves, best, 0);
        for (const m of moves) {
          pos.make(m);
          let v;
          if (!iterBest) v = -negamax(pos, depth - 1, -Infinity, Infinity, 1, true);
          else {
            v = -negamax(pos, depth - 1, -alpha - 1, -alpha, 1, true);
            if (v > alpha) v = -negamax(pos, depth - 1, -Infinity, -alpha, 1, true);
          }
          pos.unmake();
          if (v > alpha) { alpha = v; iterBest = m; }
        }
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        while (pos.stack.length > rootDepth) pos.unmake();
        Object.assign(pos, snapshot);
        if (iterBest) { best = iterBest; bestScore = alpha; }
        break;
      }
      best = iterBest; bestScore = alpha; reached = depth;
      if (Math.abs(bestScore) > MATE - 500) break;
      if (opts.time && now() - start > opts.time * 0.6) break;
    }
    deadline = Infinity;
    return { move: best, score: bestScore, depth: reached };
  }

  // Beginner bots: score every move, then pick with deliberate inaccuracy.
  function weakMove(pos, level, random) {
    const rand = random || Math.random;
    const moves = pos.legalMoves();
    if (!moves.length) return 0;
    if (rand() < (level.randomRate || 0)) return moves[Math.floor(rand() * moves.length)];
    deadline = Infinity; killers = []; history = [];
    let best = 0, bestV = -Infinity;
    for (const m of moves) {
      pos.make(m);
      let v = -negamax(pos, level.depth - 1, -Infinity, Infinity, 1, false);
      pos.unmake();
      v += (rand() - 0.5) * level.noise;
      if (v > bestV) { bestV = v; best = m; }
    }
    return best;
  }

  function fromGame(startFen, ucis) {
    const pos = new Position(startFen);
    for (const u of ucis || []) {
      const m = pos.findMove(u);
      if (!m) break;
      pos.make(m);
    }
    return pos;
  }

  const api = {
    Position, search, weakMove, evaluate, fromGame,
    toUci, mFrom, mTo, mPromo, mFlag, squareName, squareIndex,
    P, N, B, R, Q, K, WHITE, BLACK, VALUE, MATE, START_FEN, F_EP, F_CASTLE,
  };
  root.ChessEngine = api;

  // ---------- worker entry ----------
  if (typeof root.document === 'undefined' && typeof root.postMessage === 'function') {
    root.onmessage = (e) => root.postMessage(api.handle(e.data));
  }
  api.handle = (req) => {
    const pos = fromGame(req.fen, req.moves);
    if (req.level && req.level.depth && !req.level.time) {
      return { id: req.id, uci: toUciOrNull(weakMove(pos, req.level)) };
    }
    const res = search(pos, req.level || { time: 300 });
    return { id: req.id, uci: toUciOrNull(res.move), score: res.score * pos.turn, depth: res.depth };
  };
  function toUciOrNull(m) { return m ? toUci(m) : null; }
})(typeof self !== 'undefined' ? self : globalThis);
