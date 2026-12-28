#!/usr/bin/env node
/**
 * Targeted regression tests for gameplay bugs that are easy to miss in a
 * load-only smoke test. The harness executes the real browser scripts with a
 * tiny DOM facade, then calls their actual game functions and inspects state.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const root = process.cwd();

class FakeClassList {
  constructor(owner) { this.owner = owner; this.values = new Set(); }
  setFromName(name) { this.values = new Set(String(name).split(/\s+/).filter(Boolean)); }
  add(...names) { names.forEach((name) => this.values.add(name)); }
  remove(...names) { names.forEach((name) => this.values.delete(name)); }
  contains(name) { return this.values.has(name); }
  toggle(name, force) {
    const enabled = force === undefined ? !this.contains(name) : force;
    if (enabled) this.add(name); else this.remove(name);
    return enabled;
  }
}

class FakeElement {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.style = { setProperty() {} };
    this.classList = new FakeClassList(this);
    this._className = '';
    this._innerHTML = '';
    this.textContent = '';
    this.value = '';
    this.disabled = false;
    this.clientWidth = 600;
    this.clientHeight = 500;
  }
  set className(value) { this._className = value; this.classList.setFromName(value); }
  get className() { return this._className; }
  set innerHTML(value) { this._innerHTML = value; if (value === '') this.children = []; }
  get innerHTML() { return this._innerHTML; }
  appendChild(child) { this.children.push(child); return child; }
  get firstChild() {
    if (!this.children.length) this.children.push(new FakeElement());
    return this.children[0];
  }
  get lastChild() {
    if (this.children.length < 2) this.children.push(new FakeElement(), new FakeElement());
    return this.children[this.children.length - 1];
  }
  addEventListener() {}
  focus() {}
  remove() {}
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    // data-* attributes are reflected on dataset in the real DOM
    const m = /^data-(.+)$/.exec(name);
    if (m) this.dataset[m[1]] = String(value);
  }
  getAttribute(name) { return name in this.attributes ? this.attributes[name] : null; }
  removeAttribute(name) { delete this.attributes[name]; }
  hasAttribute(name) { return name in this.attributes; }
  insertBefore(child) { this.children.unshift(child); return child; }
  replaceChildren(...nodes) { this.children = nodes; }
  querySelector() { return new FakeElement(); }
  querySelectorAll() { return []; }
  closest() { return null; }
  click() {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight, right: this.clientWidth, bottom: this.clientHeight };
  }
  getContext() {
    const gradient = { addColorStop() {} };
    const target = {
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      createPattern: () => ({ setTransform() {} }),
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width: width, height: height }),
      getImageData: (x, y, width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width: width, height: height }),
      putImageData() {},
      measureText: () => ({ width: 10 })
    };
    return new Proxy(target, {
      get(t, property) {
        if (!(property in t)) t[property] = () => {};
        return t[property];
      },
      set(t, property, value) { t[property] = value; return true; }
    });
  }
}

function makeHarness(slug, prepare) {
  const elements = new Map();
  const getElement = (id) => {
    if (!elements.has(id)) elements.set(id, new FakeElement());
    return elements.get(id);
  };
  let seed = 0x12345678;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  let timerId = 0;
  const activeTimers = new Set();
  const storage = new Map();
  const localStorageMock = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    clear: () => storage.clear()
  };
  const context = {
    console,
    Math: Object.create(Math),
    performance: { now: () => 1000 },
    localStorage: localStorageMock,
    addEventListener() {},
    removeEventListener() {},
    document: {
      createElement: () => new FakeElement(),
      createElementNS: (_ns, tag) => { const el = new FakeElement(); el.tagName = tag; return el; },
      createDocumentFragment: () => new FakeElement(),
      getElementById: (id) => getElement(id),
      querySelector: () => new FakeElement(),
      querySelectorAll: () => [],
      addEventListener() {},
      body: new FakeElement()
    },
    window: {},
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    createElementNS: (_ns, tag) => { const el = new FakeElement(); el.tagName = tag; return el; },
    setTimeout: () => { const id = ++timerId; activeTimers.add(id); return id; },
    clearTimeout: (id) => activeTimers.delete(id),
    setInterval: () => { const id = ++timerId; activeTimers.add(id); return id; },
    clearInterval: (id) => activeTimers.delete(id),
    requestAnimationFrame: () => ++timerId,
    cancelAnimationFrame() {},
    $: (selector) => getElement(selector.replace(/^#/, '')),
    $$: (selector, parent) => {
      if (parent) return parent.children;
      const match = selector.match(/^#([^ ]+) /);
      return match ? getElement(match[1]).children : [];
    },
    randInt: (min, max) => Math.floor(random() * (max - min + 1)) + min,
    pick: (items) => items[Math.floor(random() * items.length)],
    shuffle: (items) => {
      const copy = items.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
    initGameFrame() {},
    burstConfetti() {},
    showModal() {},
    hideModal() {}
  };
  if (prepare) prepare(getElement);
  context.Math.random = random;
  context.window = context;
  context.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  vm.createContext(context);
  // Some games split their logic across files; load them in page order.
  const extra = { chess: ['engine.js', 'puzzles.js'] };
  for (const file of [...(extra[slug] || []), 'game.js']) {
    const source = readFileSync(join(root, 'games', slug, file), 'utf8');
    vm.runInContext(source, context, { filename: `games/${slug}/${file}` });
  }
  return { context, elements, activeTimers };
}

function run(context, source) {
  return vm.runInContext(source, context);
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('all game scripts initialize without runtime errors', () => {
  const readSlugs = (file) => {
    const html = readFileSync(join(root, file), 'utf8');
    return Array.from(html.matchAll(/slug:\s*'([^']+)'/g), (match) => match[1]);
  };
  const games = [
    ...readSlugs('index.html')
  ];
  // Standalone third-party games have their own
  // structure and no game.js — they are smoke-tested in the browser instead.
  const standalone = ['adarkroom', 'tower-defense', 'battle-city', 'xiangqi', 'doudizhu', 'klotski', 'nes-emulator', 'monopoly', 'mahjong', 'ludo', 'cluedo', 'spider-solitaire', 'checkers', 'sudoku', 'retro-racers', 'dungeon-crawl', 'blackjack', 'backgammon', '8-ball-pool', 'gin-rummy', 'darts', 'bowling', 'crimson-tide', 'plants-vs-zombies', 'minecraft', 'genesis-emulator'];
  const toTest = games.filter((slug) => !standalone.includes(slug));
  // Every non-standalone game must ship a game.js that the harness can execute.
  const withoutScript = toTest.filter((slug) => !existsSync(join(root, 'games', slug, 'game.js')));
  assert.deepEqual(withoutScript, [], `games missing game.js: ${withoutScript.join(', ')}`);
  assert.ok(toTest.length > 0, 'no games to smoke-test');
  for (const slug of toTest) makeHarness(slug);
});

test('sliding puzzle tracks the visible empty tile and solves in standard order', () => {
  const { context } = makeHarness('sliding-puzzle');
  for (const diff of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 30; i++) {
      run(context, `init('${diff}')`);
      assert.equal(run(context, 'state.board.indexOf(0)'), run(context, 'state.empty'));
      assert.equal(run(context, 'new Set(state.board).size'), run(context, 'state.board.length'));
    }
  }
  run(context, "init('easy'); state.board = [1,2,3,4,5,6,7,0,8]; state.empty = 7; clickTile(8)");
  assert.equal(run(context, 'state.done'), true);
});

for (const [slug, first, second, assertion] of [
  ['tic-tac-toe', 'humanMove(0)', 'humanMove(1)', 'board[1] === null && aiThinking'],
  ['gomoku', 'playerMove(7, 7)', 'playerMove(7, 8)', 'state.board[7][8] === EMPTY && state.thinking'],
  ['connect-four', 'playerDrop(3)', 'playerDrop(4)', 'colHeight(4) === 0 && state.thinking']
]) {
  test(`${slug} locks player input during the computer turn`, () => {
    const { context } = makeHarness(slug);
    run(context, first);
    run(context, second);
    assert.equal(run(context, assertion), true);
  });
}

test('chess move generation matches the standard perft counts', () => {
  const { context } = makeHarness('chess');
  assert.equal(run(context, 'new ChessEngine.Position().perft(3)'), 8902);
  // castling, pins, en passant and promotions
  assert.equal(run(context, "new ChessEngine.Position('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1').perft(2)"), 2039);
  assert.equal(run(context, "new ChessEngine.Position('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8').perft(2)"), 1486);
});

test('chess engine finds mate and every puzzle is solvable', () => {
  const { context } = makeHarness('chess');
  assert.equal(run(context, "ChessEngine.toUci(ChessEngine.search(new ChessEngine.Position('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'), { depth: 3 }).move)"), 'a1a8');
  // exhaustive solver: each puzzle has exactly one first move that forces mate in n
  const winners = run(context, `(() => {
    const mates = (pos, n) => pos.legalMoves().filter((m) => {
      pos.make(m);
      const replies = pos.legalMoves();
      const ok = !replies.length ? pos.inCheck() : n > 1 && replies.every((r) => {
        pos.make(r);
        const found = mates(pos, n - 1).length > 0;
        pos.unmake();
        return found;
      });
      pos.unmake();
      return ok;
    });
    return CHESS_PUZZLES.map(([fen, n]) => mates(new ChessEngine.Position(fen), n).length);
  })()`);
  assert.deepEqual(Array.from(winners).filter((count) => count !== 1), []);
});

test('match-three always starts without matches and with a legal move', () => {
  const { context } = makeHarness('match-three');
  for (const diff of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 30; i++) {
      run(context, `init('${diff}')`);
      assert.equal(run(context, 'findMatches().size'), 0);
      assert.equal(run(context, 'hasMove()'), true);
    }
  }
});

test('pair-link always starts with at least one connectable pair', () => {
  const { context } = makeHarness('pair-link');
  for (const diff of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 20; i++) {
      run(context, `init('${diff}')`);
      assert.equal(run(context, 'hasMove()'), true);
    }
  }
});

test('wordle locks input while evaluating a submitted row', () => {
  const { context } = makeHarness('wordle');
  run(context, "state.current = 'APPLE'; submit(); typeLetter('Z')");
  assert.equal(run(context, 'state.locked'), true);
  assert.equal(run(context, 'state.current'), '');
});

test('every Sokoban level has a reachable solution', () => {
  const { context } = makeHarness('sokoban');
  const levelCount = run(context, 'LEVELS.length');
  for (let level = 0; level < levelCount; level++) {
    const parsed = JSON.parse(run(context, `JSON.stringify(parseLevel(${level}))`));
    const startBoxes = parsed.boxes.map(({ r, c }) => `${r},${c}`).sort();
    const encode = (player, boxes) => `${player.r},${player.c}|${boxes.join(';')}`;
    const queue = [{ player: parsed.player, boxes: startBoxes }];
    const seen = new Set([encode(parsed.player, startBoxes)]);
    let solved = false;
    for (let head = 0; head < queue.length && head < 100000; head++) {
      const current = queue[head];
      if (current.boxes.every((key) => {
        const [r, c] = key.split(',').map(Number);
        return parsed.terrain[r][c] === '.';
      })) { solved = true; break; }
      const occupied = new Set(current.boxes);
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = current.player.r + dr;
        const nc = current.player.c + dc;
        if (!parsed.terrain[nr] || parsed.terrain[nr][nc] === '#') continue;
        const nextBoxes = current.boxes.slice();
        const boxKey = `${nr},${nc}`;
        if (occupied.has(boxKey)) {
          const br = nr + dr;
          const bc = nc + dc;
          const pushedKey = `${br},${bc}`;
          if (!parsed.terrain[br] || parsed.terrain[br][bc] === '#' || occupied.has(pushedKey)) continue;
          nextBoxes[nextBoxes.indexOf(boxKey)] = pushedKey;
          nextBoxes.sort();
        }
        const nextPlayer = { r: nr, c: nc };
        const key = encode(nextPlayer, nextBoxes);
        if (!seen.has(key)) {
          seen.add(key);
          queue.push({ player: nextPlayer, boxes: nextBoxes });
        }
      }
    }
    assert.equal(solved, true, `Sokoban level ${level + 1} should be solvable`);
  }
});

/* ---------------------------------------------------------------------------
 * Regressions for bugs found during the full-catalog QA pass.
 * Each one locks in a fix that was previously broken on disk.
 * ------------------------------------------------------------------------- */

test('nonogram mounts its grid cells into the board', () => {
  const { context, elements } = makeHarness('nonogram');
  const board = elements.get('nonogram');
  assert.ok(board, 'nonogram board element should exist');
  // The cells used to be created and pushed into an array but never appended,
  // which left the puzzle with no clickable squares at all.
  const cells = board.children.filter((el) => el.classList.contains('cell'));
  assert.ok(cells.length > 0, 'nonogram must render clickable cells');
  const clues = board.children.filter((el) => el.classList.contains('clue'));
  assert.ok(clues.length > 0, 'nonogram must render clue boxes');
});

test('bomberman starts with a full set of lives', () => {
  const { context } = makeHarness('bomberman');
  // Enemies used to be able to spawn on the player's tile, so the game hit
  // game-over on the first frame with zero lives.
  assert.equal(run(context, 'lives'), 3, 'bomberman should start with 3 lives');
  const overlaps = run(context, `enemies.filter((e) => e.c === player.c && e.r === player.r).length`);
  assert.equal(overlaps, 0, 'no enemy may spawn on the player tile');
});

test('zuma never grows its chain when a shot misses a match', () => {
  const { context } = makeHarness('zuma');
  const start = run(context, 'chain.length');
  assert.ok(start > 0, 'zuma should start with marbles');
  // Fire a marble that cannot match (colour forced to differ from both neighbours).
  const after = run(context, `(() => {
    const before = chain.length;
    chain[0].c = '#ff6b6b'; chain[1].c = '#4dabf7'; chain[2].c = '#ffd43b';
    insertBall(1);
    return { before, after: chain.length };
  })()`);
  assert.ok(after.after <= after.before,
    `chain must not grow on a non-matching insert (was ${after.before}, now ${after.after})`);
});

test('galaga spawns a wave, shoots and sends enemies diving', () => {
  const { context } = makeHarness('galaga');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.lives'), 3);
  assert.ok(run(context, 'state.enemies.length') >= 28);
  const bullets = run(context, 'state.bullets.length');
  run(context, 'shoot()');
  assert.ok(run(context, 'state.bullets.length') > bullets);
  run(context, 'launchDive()');
  assert.ok(run(context, "state.enemies.some(function (e) { return e.phase === 'dive'; })"));
});

test('every page ships exactly one title, description and canonical', () => {
  const pages = ['index.html'];
  for (const dir of readdirSync(join(root, 'games'), { withFileTypes: true })) {
    if (dir.isDirectory()) pages.push(join('games', dir.name, 'index.html'));
  }
  for (const rel of pages) {
    const p = join(root, rel);
    if (!existsSync(p)) continue;
    const html = readFileSync(p, 'utf8');
    const count = (re) => (html.match(re) || []).length;
    assert.equal(count(/<title>/g), 1, `${rel} should have exactly one <title>`);
    assert.equal(count(/<meta\s+name="description"/g), 1, `${rel} should have exactly one description`);
    assert.equal(count(/rel="canonical"/g), 1, `${rel} should have exactly one canonical link`);
  }
});

test('ultimate tic-tac-toe claims small boards and routes the next move', () => {
  const { context } = makeHarness('ultimate-ttt');
  assert.equal(run(context, 'emptyBoard().length'), 9);
  assert.equal(run(context, 'applyMove({ cells: new Array(81).fill(null), boards: new Array(9).fill(null), active: null, winner: null, over: false }, 40, HUMAN).active'), 4);
  assert.equal(run(context, `(() => {
    const s = { cells: new Array(81).fill(null), boards: new Array(9).fill(null), active: null, winner: null, over: false };
    s.cells[0] = HUMAN; s.cells[1] = HUMAN;
    const next = applyMove(s, 2, HUMAN);
    return next.boards[0] === HUMAN;
  })()`), true);
});

test('mastermind scores duplicate colours correctly', () => {
  const { context } = makeHarness('mastermind');
  assert.equal(run(context, 'evaluateGuess([0,0,1,2], [0,0,2,3]).blacks'), 2);
  assert.equal(run(context, 'evaluateGuess([0,0,1,2], [0,0,2,3]).whites'), 1);
  assert.equal(run(context, 'evaluateGuess([4,4,4,4], [4,4,4,4]).blacks'), 4);
});

test('24 game solver accepts solvable cards and rejects the impossible ones', () => {
  const { context } = makeHarness('24-game');
  assert.ok(run(context, 'solve([6,6,6,6])'));
  assert.equal(run(context, 'solve([1,1,1,1])'), null);
  assert.ok(run(context, 'solve([1,2,3,4]).length') > 0);
  assert.ok(run(context, 'solveValues([{n:1,d:1},{n:2,d:1},{n:3,d:1},{n:4,d:1}])'));
});

test('flood fill measures the connected region and ends on a full board', () => {
  const { context } = makeHarness('flood-fill');
  run(context, "init('easy')");
  assert.equal(run(context, 'state.cells.length'), 8);
  assert.ok(run(context, 'countFilled(DIFFS.easy)') < 0.1, 'only the corner starts flooded');
  run(context, `(() => {
    const s = state;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const cell = s.cells[r][c];
      if (r === 0 && c === 0) continue;
      cell.color = 1;
    }
    s.cells[0][0].color = 0;
  })()`);
  run(context, 'chooseColor(1)');
  assert.equal(run(context, 'state.over'), true);
  assert.equal(run(context, 'isFull(DIFFS.easy)'), true);
});

test('stack tower keeps full width on a perfect drop', () => {
  const { context } = makeHarness('stack-tower');
  run(context, 'init()');
  assert.equal(run(context, 'state.blocks.length'), 1);
  run(context, `(() => {
    const top = state.blocks[state.blocks.length - 1];
    drop();
    state.falling.x = top.x;
    state.falling.w = top.w;
    settle();
  })()`);
  assert.equal(run(context, 'state.blocks.length'), 2);
  assert.ok(run(context, 'state.combo') >= 1);
});

test('centipede splits a chain when shot in the middle', () => {
  const { context } = makeHarness('centipede');
  run(context, 'init()');
  const before = run(context, 'state.chains.reduce((n, chain) => n + chain.segments.length, 0)');
  run(context, 'shootSegment(0, 2)');
  const after = run(context, 'state.chains.reduce((n, chain) => n + chain.segments.length, 0)');
  assert.equal(after, before - 1);
  assert.ok(run(context, 'state.chains.length') >= 2);
});

test('penalty kick classifies goals, saves, wides and high shots', () => {
  const { context } = makeHarness('penalty-kick');
  assert.equal(run(context, 'classifyShot(380, 260, 120, 30)'), 'goal');
  assert.equal(run(context, 'classifyShot(380, 260, 380, 30)'), 'saved');
  assert.equal(run(context, 'classifyShot(60, 260, 380, 30)'), 'wide');
  assert.equal(run(context, 'classifyShot(380, 152, 380, 30)'), 'high');
});

test('mini golf starts each hole on the tee with a live aim phase', () => {
  const { context } = makeHarness('mini-golf');
  run(context, 'init()');
  assert.equal(run(context, 'HOLES.length'), 9);
  assert.equal(run(context, 'state.phase'), 'aim');
  assert.equal(run(context, 'state.strokes'), 0);
  run(context, 'shoot(1, 0, 0.5)');
  assert.equal(run(context, 'state.phase'), 'rolling');
  assert.equal(run(context, 'state.strokes'), 1);
});

test('ball sort shuffles stay solvable and can be sorted', () => {
  const { context } = makeHarness('ball-sort');
  run(context, "init('easy')");
  assert.equal(run(context, 'state.tubes.length'), 6);
  assert.equal(run(context, 'isSolved(state.tubes)'), false);
  const solution = run(context, 'state.solution');
  assert.ok(Array.isArray(solution) && solution.length > 0);
  run(context, `(() => {
    for (const [from, to] of state.solution) applyMove(state.tubes, from, to);
  })()`);
  assert.equal(run(context, 'isSolved(state.tubes)'), true);
});

test('pipe puzzle starts scrambled, rotates tiles and solves on the solution layout', () => {
  const { context } = makeHarness('pipe-puzzle');
  run(context, "init('easy')");
  assert.equal(run(context, 'state.base.length'), 25);
  assert.ok(run(context, 'leaks()') > 0);
  assert.equal(run(context, 'rotateMask(rotateMask(rotateMask(rotateMask(9,1),1),1),1)'), 9);
  run(context, 'state.rotations = state.rotations.map(() => 0);');
  assert.equal(run(context, 'leaks()'), 0);
  assert.equal(run(context, 'isSolved()'), true);
});

test('dino runner jumps, ducks and crashes on a cactus', () => {
  const { context } = makeHarness('dino-runner');
  run(context, 'init("medium")');
  assert.equal(run(context, 'state.status'), 'idle');
  run(context, 'startRun()');
  assert.equal(run(context, 'state.status'), 'running');
  run(context, 'jump()');
  assert.ok(run(context, 'state.player.vy') < 0);
  assert.equal(run(context, 'playerHeight()'), 46);
  run(context, 'setDuck(true)');
  assert.equal(run(context, 'playerHeight()'), 26);
  run(context, 'state.obstacles=[{type:"cactus", x: PLAYER_X + 10, y: GROUND, w: 26, h: 50, variant: 0}]; setDuck(false);');
  run(context, 'update(0.016)');
  assert.equal(run(context, 'state.status'), 'running');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'state.invulnUntil = 0; state.obstacles=[{type:"cactus", x: PLAYER_X + 10, y: GROUND, w: 26, h: 50, variant: 0}]; update(0.016)');
  assert.equal(run(context, 'state.lives'), 1);
  run(context, 'state.invulnUntil = 0; state.obstacles=[{type:"cactus", x: PLAYER_X + 10, y: GROUND, w: 26, h: 50, variant: 0}]; update(0.016)');
  assert.equal(run(context, 'state.status'), 'over');
});

test('snakes and ladders maps ladders, snakes and exact finishes', () => {
  const { context } = makeHarness('snakes-and-ladders');
  assert.equal(run(context, 'state.positions[0]'), 1);
  assert.equal(run(context, 'cellsEl.children.length'), 100);
  assert.equal(run(context, 'landing(2, 2)'), 14);
  assert.equal(run(context, 'landing(26, 2)'), 84);
  assert.equal(run(context, 'landing(15, 2)'), 7);
  assert.equal(run(context, 'landing(96, 2)'), 79);
  assert.equal(run(context, 'landing(99, 4)'), 99);
  assert.equal(run(context, 'landing(98, 2)'), 100);
  const c = run(context, 'cellCenter(11)');
  assert.equal(c.x, 95);
  assert.equal(c.y, 85);
});

test('traffic jam slides cars and solves the medium board', () => {
  const { context, elements } = makeHarness('traffic-jam');
  run(context, "loadPuzzle('medium', 0)");
  assert.equal(run(context, 'state.cars.length'), 11);
  assert.equal(run(context, 'state.par'), 7);
  assert.equal(run(context, 'state.diff'), 'medium');
  assert.equal(elements.get('cells').children.length, 36);
  assert.equal(elements.get('cars').children.length, 11);
  assert.ok(run(context, 'movesFrom(state.cars.map((car) => [car.r, car.c])).length') > 0);
  const solution = run(context, 'solveFirst()');
  assert.ok(solution && typeof solution.i === 'number');
  context.__sol = solution;
  run(context, 'slideTo(__sol.i, __sol.r, __sol.c)');
  assert.equal(run(context, 'state.moves'), 1);
  assert.equal(run(context, 'state.cars[__sol.i].r'), solution.r);
  assert.equal(run(context, 'state.cars[__sol.i].c'), solution.c);
  assert.equal(run(context, 'state.cars[0].r'), 2);
  run(context, 'loadPuzzle("hard", 0)');
  assert.equal(run(context, 'state.cars.length'), 12);
  assert.ok(run(context, 'state.par') >= 9);
});

test('kenken generates valid math cages and accepts its own solution', () => {
  const { context } = makeHarness('kenken');
  for (const diff of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 12; i++) {
      run(context, `newPuzzle('${diff}')`);
      const size = run(context, 'state.size');
      assert.equal(run(context, 'new Set(state.solution).size'), size, 'solution must be a Latin square');
      assert.equal(run(context, 'state.cageOwner.every((owner) => owner >= 0 && owner < state.cages.length)'), true);
      assert.equal(run(context, "state.cages.every((cage) => cageSatisfied(cage, state.solution))"), true);
      run(context, 'state.grid = state.solution.slice(); checkSolution();');
      assert.equal(run(context, 'state.locked'), true, 'a correct fill must win');
    }
  }
  run(context, "newPuzzle('easy'); state.grid.fill(1); checkSolution();");
  assert.equal(run(context, 'state.locked'), false, 'wrong grid must not win');
});

test('light cycles leaves trails, detects crashes and clears rounds', () => {
  const { context } = makeHarness('light-cycles');
  run(context, "init('easy'); state.phase = 'running';");
  assert.equal(run(context, 'state.bikes.length'), 2);
  const spawn = JSON.parse(run(context, 'JSON.stringify(state.bikes[0])'));
  run(context, 'advance()');
  assert.equal(run(context, 'state.bikes[0].x'), spawn.x + 1);
  assert.equal(run(context, 'state.grid[state.bikes[0].y * 52 + state.bikes[0].x - 1]'), 1);

  run(context, "init('hard'); state.phase = 'running'; state.bikes[1].x = 51; state.bikes[1].y = 10; state.bikes[1].dir = 1; advance();");
  assert.equal(run(context, 'state.bikes[1].alive'), false);
  assert.equal(run(context, 'state.bikes[2].alive'), true);

  run(context, "init('hard'); state.phase = 'running'; state.bikes.forEach((bike) => { if (bike.id !== 0) bike.alive = false; }); advance();");
  assert.equal(run(context, 'state.score'), 1);
  assert.equal(run(context, 'state.round'), 2);

  run(context, "init('easy'); state.phase = 'running'; state.score = 4; state.bikes[0].x = 0; state.bikes[0].y = 10; state.bikes[0].dir = 3; advance();");
  assert.equal(run(context, 'state.phase'), 'respawn');
  assert.equal(run(context, 'state.lives'), 3);
  run(context, "state.lives = 1; startRound(); state.phase = 'running'; state.bikes[0].x = 0; state.bikes[0].y = 10; state.bikes[0].dir = 3; advance();");
  assert.equal(run(context, 'state.phase'), 'over');
  assert.equal(run(context, "localStorage.getItem('best-light-cycles')"), '4');
});

test('lunar lander flies, burns fuel and lands safely', () => {
  const { context } = makeHarness('lunar-lander');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'falling');
  assert.equal(run(context, 'state.level'), 1);
  assert.equal(run(context, 'state.fuel'), 780);
  assert.equal(run(context, 'state.pads.length'), 2);
  assert.equal(run(context, 'state.pads.map((pad) => pad.mult).join(",")'), '2,3');
  assert.ok(run(context, 'state.terrain.length') > 80);
  const flat = run(context, 'Math.abs(terrainAt(state.pads[0].x - state.pads[0].w / 2 + 2) - terrainAt(state.pads[0].x))');
  assert.ok(flat < 2, 'pads should be flat');
  run(context, 'state.x = 300; state.y = 100; state.vx = 0; state.vy = 0; update(0.1)');
  assert.ok(Math.abs(run(context, 'state.vy') - 2.6) < 0.001);
  run(context, 'state.x = 300; state.y = 100; state.vx = 0; state.vy = 0; state.angle = 0; state.fuel = 780; state.holdingThrust = true; update(0.1)');
  assert.ok(Math.abs(run(context, 'state.fuel') - 776) < 0.001);
  run(context, 'state.holdingThrust = false; state.holdingLeft = true; update(0.1)');
  assert.ok(run(context, 'state.angle') < 0);
  run(context, 'state.holdingLeft = false; state.holdingRight = false; state.status = "falling"; state.angle = 0; state.vx = 0; state.vy = 0; state.x = state.pads[0].x; state.y = terrainAt(state.x) - 20; update(0.016)');
  assert.equal(run(context, 'state.status'), 'landed');
  assert.ok(run(context, 'state.score') >= 300);
  assert.equal(run(context, "localStorage.getItem('best-lunar-lander')"), String(run(context, 'state.best')));
  run(context, 'init("easy"); state.x = 400; state.y = terrainAt(400) - 20; state.vx = 20; state.vy = 300; state.angle = 0; update(0.016)');
  assert.equal(run(context, 'state.status'), 'crashed');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.fuel'), 600);
  assert.equal(run(context, 'state.cfg.safeVy'), 56);
});

test('nine men\'s morris forms mills and captures stones', () => {
  const { context, elements } = makeHarness('nine-mens-morris');
  assert.equal(run(context, 'state.board.length'), 24);
  assert.equal(elements.get('points').children.length, 24);
  assert.equal(run(context, 'state.phase'), 'placing');
  assert.equal(run(context, 'state.turn'), 1);
  run(context, 'state.board = new Array(24).fill(0); state.board[0] = 1; state.board[1] = 1;');
  run(context, 'state.board[8] = 2; state.board[9] = 2; state.board[16] = 2; state.board[17] = 2;');
  run(context, 'state.placed = { 1: 8, 2: 8 }; state.turn = 1; state.phase = "placing"; state.winner = 0; state.pending = false; handlePoint(2);');
  assert.equal(run(context, 'state.board[2]'), 1);
  assert.equal(run(context, 'state.pending'), true);
  assert.equal(run(context, 'state.turn'), 1);
  run(context, 'handlePoint(8);');
  assert.equal(run(context, 'state.board[8]'), 0);
  assert.equal(run(context, 'state.pending'), false);
  run(context, 'state.board = new Array(24).fill(0); state.board[0] = 1; state.board[1] = 1; state.board[2] = 1; state.placed = { 1: 9, 2: 9 }; state.phase = "moving";');
  assert.equal(run(context, 'canFly(1)'), true);
  assert.equal(run(context, 'legalTargets(0, 1).length'), 21);
  run(context, 'state.board = new Array(24).fill(0); state.board[0] = 1; state.board[1] = 1; state.board[2] = 1; state.board[8] = 2; state.board[9] = 2; state.placed = { 1: 9, 2: 9 }; state.phase = "moving"; state.winner = 0; state.turn = 1; endAction(1);');
  assert.equal(run(context, 'state.winner'), 1);
  assert.equal(run(context, "localStorage.getItem('best-mill')"), '1');
});

test('snap flips, matches, claims piles and saves the best score', () => {
  const { context } = makeHarness('snap');
  assert.equal(run(context, 'state.player.length'), 26);
  assert.equal(run(context, 'state.cpu.length'), 26);
  run(context, 'flipCard("player");');
  assert.equal(run(context, 'state.pile.length'), 1);
  assert.equal(run(context, 'state.turn'), 'cpu');
  run(context, 'state.pile = [{ rank: "7", suit: "♠" }]; state.player.push({ rank: "7", suit: "♥" }); state.turn = "player"; flipCard("player");');
  assert.equal(run(context, 'state.snapOpen'), true);
  run(context, 'snap("player");');
  assert.equal(run(context, 'state.scores.player'), 2);
  assert.equal(run(context, 'state.pile.length'), 0);
  run(context, 'state.pile = [{ rank: "4", suit: "♠" }, { rank: "9", suit: "♦" }]; state.snapOpen = false; snap("player");');
  assert.equal(run(context, 'state.scores.cpu'), 2);
  run(context, 'init("medium"); state.pile = [{ rank: "K", suit: "♠" }]; state.cpu.push({ rank: "K", suit: "♥" }); state.turn = "cpu"; flipCard("cpu"); cpuSnap();');
  assert.equal(run(context, 'state.scores.cpu'), 2);
  run(context, 'init("medium"); state.scores.player = 14; state.scores.cpu = 3; state.player = []; state.cpu = []; state.pile = []; maybeEnd();');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'state.best'), 14);
  assert.equal(run(context, "localStorage.getItem('best-snap')"), '14');
});

test('uno deals seven cards, plays a matching card and scores the round', () => {
  const { context } = makeHarness('uno');
  assert.equal(run(context, 'state.player.length'), 7);
  assert.equal(run(context, 'state.cpu.length'), 7);
  assert.equal(run(context, 'state.discard.length'), 1);
  assert.equal(run(context, 'state.turn'), 'player');
  run(context, `(function () {
    const idx = state.player.findIndex(function (c) { return canPlay(c) && c.color !== 'wild'; });
    if (idx >= 0) { playerPlay(idx); return; }
    playerPlay(state.player.findIndex(function (c) { return canPlay(c); }));
    chooseColor('red');
  })();`);
  assert.equal(run(context, 'state.discard.length'), 2);
  assert.equal(run(context, 'state.player.length'), 6);
  run(context, `state.player = [{ kind: 'num', color: 'red', value: 4 }, { kind: 'num', color: 'red', value: 5 }];
    state.discard = [{ kind: 'num', color: 'red', value: 9 }];
    state.color = 'red';
    state.turn = 'player';
    playerPlay(0);`);
  assert.equal(run(context, 'state.player.length'), 1);
  assert.equal(run(context, 'state.unoPending'), true);
  run(context, `state.cpu = [{ kind: 'num', color: 'red', value: 5 }, { kind: 'skip', color: 'blue' }];
    finishRound('player');`);
  assert.equal(run(context, 'state.score'), 25);
  assert.equal(run(context, "localStorage.getItem('best-uno')"), '25');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.player.length'), 7);
  assert.equal(run(context, 'state.status'), 'playing');
});

test('mahjong solitaire deals solvable boards and clears free pairs', () => {
  const { context } = makeHarness('mahjong-solitaire');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.tiles.length'), 72);
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, '!!findFreePair()'), true);
  run(context, `(function () { const pair = findFreePair(); tileClick(pair[0].id); tileClick(pair[1].id); })()`);
  assert.equal(run(context, 'state.matched'), 1);
  assert.equal(run(context, 'state.tiles.filter(function (t) { return t.alive; }).length'), 70);
  run(context, `(function () {
    let guard = 0;
    while (guard++ < 400) {
      const pair = findFreePair();
      if (!pair) {
        if (state.tiles.every(function (t) { return !t.alive; })) return;
        shuffleRemaining();
        continue;
      }
      matchPair(pair[0], pair[1]);
    }
  })()`);
  assert.equal(run(context, 'state.status'), 'won');
  assert.equal(run(context, 'state.tiles.filter(function (t) { return t.alive; }).length'), 0);
  assert.equal(run(context, "(function () { const b = JSON.parse(localStorage.getItem('best-mahjong-solitaire') || '{}'); return typeof b.medium === 'number'; })()"), true);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.tiles.length'), 144);
  assert.equal(run(context, 'state.status'), 'playing');
});

test('qix claims territory by closing loops and dodges sparks', () => {
  const { context } = makeHarness('qix');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.lives'), 3);
  assert.equal(run(context, 'state.sparks.length'), 2);
  run(context, `state.player.c=0; state.player.r=10; state.player.dir={dx:1,dy:0}; stepPlayer();
    for (let i=0;i<4;i++) stepPlayer();
    state.player.dir={dx:0,dy:1}; for (let i=0;i<3;i++) stepPlayer();
    state.player.dir={dx:-1,dy:0}; for (let i=0;i<5;i++) stepPlayer();`);
  assert.equal(run(context, 'state.drawing'), false);
  assert.equal(run(context, 'state.claimedPct > 5'), true);
  assert.equal(run(context, 'state.grid[idx(2,11)]'), 1);
  run(context, `state.drawing=true; state.safe={c:0,r:20}; state.player.c=0; state.player.r=20;
    state.trail=[{c:40,r:20}]; state.trailSet=new Set(['40,20']);
    state.sparks=[{x: FIELD.left+40*CELL+4, y: FIELD.top+20*CELL+4, vx:0, vy:0, r:9, hue:0}];`);
  run(context, 'checkSparkHits()');
  assert.equal(run(context, 'state.trail.length'), 0);
  assert.equal(run(context, 'state.drawing'), false);
  run(context, `state.invuln=0; state.drawing=true; state.player.c=20; state.player.r=20; state.safe={c:0,r:20};
    state.trail=[{c:20,r:19}]; state.trailSet=new Set(['20,19']);
    state.sparks=[{x: FIELD.left+20*CELL+4, y: FIELD.top+20*CELL+4, vx:0, vy:0, r:9, hue:0}];`);
  run(context, 'checkSparkHits()');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.sparks.length'), 3);
  assert.equal(run(context, 'state.status'), 'playing');
});

test('burger time drops ingredients onto the plate and squashes chefs', () => {
  const { context } = makeHarness('burger-time');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.ingredients.length'), 5);
  assert.equal(run(context, 'state.chefs.length'), 2);
  assert.equal(run(context, 'state.lives'), 3);
  run(context, `state.player.floor=3; state.player.x=200; state.player.climb=null;
    state.ingredients[0]={emoji:'🍞',name:'bun',floor:3,x:200,falling:false,fallT:0,fromFloor:3,toFloor:3};`);
  run(context, 'updateIngredients(0.016)');
  assert.equal(run(context, 'state.ingredients[0].falling'), true);
  run(context, 'updateIngredients(0.4)');
  assert.equal(run(context, 'state.plate.length'), 1);
  assert.equal(run(context, 'state.score'), 50);
  run(context, `state.plate=[]; state.score=0;
    state.player.floor=1; state.player.x=60;
    state.ingredients=[{emoji:'🥩',name:'patty',floor:2,x:300,falling:true,fallT:0,fromFloor:2,toFloor:3}];
    state.chefs=[{floor:3,x:300,dir:1,speed:100,stun:0,bob:0}];`);
  run(context, 'updateIngredients(0.4)');
  assert.equal(run(context, 'state.score'), 150);
  assert.equal(run(context, 'state.chefs[0].stun > 1.9'), true);
  run(context, `state.status='playing'; state.lives=3; state.player.invuln=0; state.player.floor=2; state.player.x=400; state.player.climb=null;
    state.chefs=[{floor:2,x:410,dir:-1,speed:100,stun:0,bob:0}]; state.ingredients=[];`);
  run(context, 'updateChefs(0.016)');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.player.invuln > 0'), true);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.chefs.length'), 3);
  assert.equal(run(context, 'state.status'), 'playing');
});


test('lode runner collects gold, digs traps and clears the level', () => {
  const { context } = makeHarness('lode-runner');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.lives'), 3);
  assert.equal(run(context, 'state.grid.length'), 15);
  assert.equal(run(context, 'state.golds.length'), 9);
  assert.equal(run(context, 'state.guards.length'), 2);
  assert.equal(run(context, 'supported(state.player.r, state.player.c)'), true);
  run(context, `(function(){
    var p = state.player;
    for (var r = 2; r < 14; r++) {
      for (var c = 2; c < 18; c++) {
        if (state.grid[r][c] === 0 && state.grid[r + 1][c] === 1 && state.grid[r + 1][c - 1] === 1) {
          p.r = r; p.c = c; p.spawn = { r: r, c: c };
          dig(-1);
          return;
        }
      }
    }
  })()`);
  assert.equal(run(context, 'state.holes.length'), 1);
  assert.equal(run(context, 'state.grid[state.holes[0].r][state.holes[0].c]'), 4);
  run(context, 'update(5)');
  assert.equal(run(context, 'state.holes.length'), 0);
  run(context, `state.golds.forEach(function(g){ g.taken = false; });
    var g = state.golds[0];
    state.player.r = g.r; state.player.c = g.c;
    state.player.spawn = { r: g.r, c: g.c };
    collectGold();`);
  assert.equal(run(context, 'state.score'), 100);
  assert.equal(run(context, 'state.golds[0].taken'), true);
  run(context, `state.golds.forEach(function(g, i){ g.taken = i !== state.golds.length - 1; });
    var g = state.golds[state.golds.length - 1];
    state.player.r = g.r; state.player.c = g.c;
    collectGold();`);
  assert.equal(run(context, 'state.status'), 'cleared');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.guards.length'), 3);
  assert.equal(run(context, 'state.golds.length'), 11);
});

test('paperboy delivers papers, crashes and finishes a route', () => {
  const { context } = makeHarness('paperboy');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.homes.length'), 8);
  assert.equal(run(context, 'state.lives'), 3);
  run(context, 'throwPaper()');
  assert.equal(run(context, 'state.papers.length'), 1);
  assert.equal(run(context, 'state.throwTimer > 0'), true);
  run(context, `(function(){
    var h = state.homes[0];
    var x = h.worldX - state.scroll;
    state.papers = [{ x: x + h.w / 2, y: 300, vx: 0, vy: 0, spin: 0, angle: 0, dead: false }];
    checkThrowHits(state.papers[0]);
  })()`);
  assert.equal(run(context, 'state.homes[0].delivered'), true);
  assert.equal(run(context, 'state.delivered'), 1);
  assert.equal(run(context, 'state.score >= 100'), true);
  run(context, `state.invuln = 0;
    state.obstacles = [{ worldX: state.scroll + PLAYER_X + 6, y: BIKE_Y, type: 'bin', hit: false }];
    update(0.05);`);
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.invuln > 0'), true);
  run(context, `state.delivered = 6; state.scroll = state.routeEnd + 10; update(0.02);`);
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'state.score >= 300'), true);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.required'), 7);
  assert.equal(run(context, 'speedNow()'), 124);
});

test('bubble bobble traps monsters, pops bubbles and clears levels', () => {
  const { context } = makeHarness('bubble-bobble');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.monsters.length'), 3);
  assert.equal(run(context, 'state.lives'), 3);
  run(context, 'shootBubble()');
  assert.equal(run(context, 'state.bubbles.length'), 1);
  assert.ok(run(context, 'state.shootCd') > 0);
  run(context, "state.bubbles = [{ x: state.monsters[0].x, y: state.monsters[0].y, vx: 0, vy: 0, r: 15, age: 0.2, state: 'flying', escapeAt: 99 }]; updateBubbles(0.02);");
  assert.equal(run(context, 'state.monsters[0].trapped'), true);
  run(context, 'state.player.x = state.monsters[0].x; state.player.y = state.bubbles[0].y; update(0.02);');
  assert.equal(run(context, 'state.monsters[0].alive'), false);
  assert.ok(run(context, 'state.score') >= 200);
  run(context, "state.status = 'playing'; state.monsters.forEach(m => { m.alive = false; }); update(0.02);");
  assert.equal(run(context, 'state.level'), 2);
  assert.ok(run(context, 'state.monsters.length') >= 3);
  run(context, "state.invuln = 0; state.player.x = state.monsters[1].x; state.player.y = state.monsters[1].y; update(0.02);");
  assert.equal(run(context, 'state.lives'), 2);
  run(context, "init('hard')");
  assert.equal(run(context, 'state.monsters.length'), 4);
});


test('ski free steers, threads gates, crashes and escapes the yeti', () => {
  const { context } = makeHarness('ski-free');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.lives'), 3);
  const mid = run(context, 'state.x');
  run(context, 'state.keys.right = true; update(0.2); state.keys.right = false;');
  assert.ok(run(context, 'state.yeti === null'));
  assert.ok(run(context, 'state.x > ' + mid));
  assert.equal(run(context, 'state.gates'), 0);
  run(context, "state.yeti = null; state.crashT = 0; state.invuln = 0; state.objects = [{ type: 'gate', x: state.x, y: PLAYER_Y - 5, gap: 140, passed: false }]; update(0.02);");
  assert.equal(run(context, 'state.gates'), 1);
  run(context, "state.crashT = 0; state.invuln = 0; state.objects = [{ type: 'tree', x: state.x, y: PLAYER_Y + 1, r: 26, scale: 1, seed: 1 }]; state.yeti = null; update(0.02);");
  assert.equal(run(context, 'state.lives'), 2);
  assert.ok(run(context, 'state.crashT') > 0);
  run(context, 'state.invuln = 0; state.crashT = 0; state.scroll = state.nextYetiAt * 10 + 10; state.yeti = null; update(0.02);');
  assert.ok(run(context, 'state.yeti && state.yeti.active'));
  run(context, "state.lives = 1; state.crashT = 0; state.invuln = 0; state.scroll = 4995; state.yeti = null; state.objects = [{ type: 'rock', x: state.x, y: PLAYER_Y + 1, r: 16, scale: 1, seed: 1 }]; update(0.02);");
  assert.equal(run(context, 'state.status'), 'over');
  assert.ok(run(context, 'Number(localStorage.getItem("best-ski-free"))') >= 500);
  run(context, "init('hard')");
  assert.equal(run(context, 'state.cfg.speed'), 262);
});

test('copter cave hovers, lifts, crashes and records distance', () => {
  const { context } = makeHarness('helicopter');
  assert.equal(run(context, 'state.hearts'), 3);
  assert.equal(run(context, 'state.started'), false);
  run(context, 'update(0.5);');
  assert.equal(run(context, 'Math.floor(state.distance)'), 0);
  assert.equal(run(context, 'state.hearts'), 3);
  run(context, 'liftHeld = true; update(0.1); update(0.1);');
  assert.equal(run(context, 'state.started'), true);
  assert.ok(run(context, 'state.heli.vy') < 0);
  assert.ok(run(context, 'state.distance') > 0);
  run(context, 'liftHeld = false; state.invuln = 0; state.heli.y = 5; update(0.02);');
  assert.equal(run(context, 'state.hearts'), 2);
  assert.ok(run(context, 'state.invuln') > 0);
  run(context, 'state.distance = 500; state.invuln = 0; state.heli.y = 5; update(0.02);');
  assert.equal(run(context, 'state.hearts'), 1);
  run(context, 'state.invuln = 0; state.heli.y = 5; update(0.02);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-helicopter")'), '50');
});


test('cannon duel fires, destroys the enemy and records the best round', () => {
  const { context } = makeHarness('cannon-duel');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.you.hp'), 100);
  run(context, 'firePlayer();');
  assert.equal(run(context, 'state.shots'), 1);
  assert.equal(run(context, 'state.turn'), 'firing');
  assert.ok(run(context, 'state.projectile !== null'));
  run(context, 'state.projectile = null; state.enemy.hp = 30; explode(state.enemy.x, state.enemy.y - 18, 100, "you");');
  assert.equal(run(context, 'state.status'), 'won');
  assert.equal(run(context, 'localStorage.getItem("best-cannon-duel")'), '1');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.enemy.hp'), 120);
  assert.equal(run(context, 'state.cfg.wind'), 9.5);
});

test('spelling bee scores valid hive words and crowns the queen bee', () => {
  const { context } = makeHarness('spelling-bee');
  assert.equal(run(context, 'state.hive.length'), 7);
  assert.equal(run(context, 'state.center'), run(context, 'state.hive[0]'));
  assert.equal(run(context, 'state.target'), 25);
  run(context, 'const good = state.puzzle.words.find((w) => w.length >= 3 && w.includes(state.center)); state.typed = good.split("");');
  run(context, 'submitWord();');
  assert.equal(run(context, 'state.found.length'), 1);
  const score = run(context, 'state.score');
  assert.ok(score > 0);
  run(context, 'state.typed = ["z", "z", "z"]; submitWord();');
  assert.equal(run(context, 'state.score'), score);
  run(context, 'const next = state.puzzle.words.find((w) => w.length >= 3 && w.includes(state.center) && !state.found.some((f) => f.word === w)); state.typed = next.split(""); state.score = state.target - 1;');
  run(context, 'submitWord();');
  assert.equal(run(context, 'state.status'), 'won');
  assert.ok(run(context, 'localStorage.getItem("best-spelling-bee")') !== null);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.target'), 70);
});

test('puyo pop matches four puyos, clears them and chains gravity', () => {
  const { context } = makeHarness('puyo-pop');
  assert.equal(run(context, 'state.status'), 'falling');
  assert.equal(run(context, 'state.board.length'), 72);
  run(context, 'state.board.fill(-1); state.chain = 0; state.score = 0; state.piece = null;');
  run(context, 'state.board[cellIndex(0, 11)] = 0; state.board[cellIndex(1, 11)] = 0; state.board[cellIndex(2, 11)] = 0; state.board[cellIndex(3, 11)] = 0;');
  run(context, 'resolveBoard();');
  assert.equal(run(context, 'state.status'), 'clearing');
  assert.equal(run(context, 'state.chain'), 1);
  assert.equal(run(context, 'state.clearCells.length'), 4);
  assert.equal(run(context, 'state.score'), 40);
  run(context, 'finishClear();');
  assert.equal(run(context, 'state.chain'), 0);
  assert.equal(run(context, 'state.score'), 40);
  assert.equal(run(context, 'state.board.filter((v) => v >= 0).length'), 0);
  assert.ok(run(context, 'state.piece !== null'));
  run(context, 'state.board.fill(-1); state.piece = { x: 2, y: 10, rot: 2, colors: [1, 2] }; lockPiece();');
  assert.equal(run(context, 'getCell(2, 10)'), 1);
  assert.equal(run(context, 'getCell(2, 11)'), 2);
});

test('dirt bike rides, crashes, respawns and ends the run when lives run out', () => {
  const { context } = makeHarness('dirt-bike');
  assert.equal(run(context, 'state.bike.grounded'), true);
  assert.equal(run(context, 'state.bike.lives'), 3);
  assert.equal(run(context, 'state.over'), false);
  assert.ok(run(context, 'state.track.heights.length') > 1000);
  assert.equal(run(context, 'Math.round(state.bike.x)'), 300);
  run(context, 'keys.throttle = true; for (let i = 0; i < 90; i++) updateBike(1 / 60);');
  assert.ok(run(context, 'state.bike.x') > 340);
  assert.ok(run(context, 'state.bike.speed') > 250);
  assert.ok(run(context, 'state.bike.distance') > 1);
  // The generated track can throw a random bad landing during this ride, so
  // accept either a clean run or at most one tumble here (lives are reset below).
  assert.ok(run(context, 'state.bike.lives') >= 2);
  // Crash and respawn are deterministic when invoked directly (a random track
  // landing can never be relied on to tumble the bike).
  run(context, 'keys.throttle = false; state.bike.lives = 3; state.bike.distance = 42; state.bike.crashTimer = 0; crash();');
  assert.equal(run(context, 'state.bike.lives'), 2);
  assert.ok(run(context, 'state.bike.crashTimer') > 0);
  run(context, 'state.bike.crashTimer = 0.01; updateBike(0.05);');
  assert.equal(run(context, 'state.bike.lives'), 2);
  assert.equal(run(context, 'state.bike.crashTimer'), 0);
  assert.equal(run(context, 'state.bike.grounded'), true);
  assert.ok(run(context, 'state.bike.speed') >= 150);
  run(context, 'state.bike.lives = 1; state.bike.crashTimer = 0; crash();');
  assert.equal(run(context, 'state.over'), true);
  assert.equal(run(context, 'state.bike.lives'), 0);
  assert.equal(run(context, 'localStorage.getItem("best-dirt-bike")'), '42');
});

test('soccer shoots, scores, gets tackled and stores the best total', () => {
  const { context } = makeHarness('soccer');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.defenders.length'), 1);
  assert.equal(run(context, 'state.ball.carried'), true);
  run(context, 'for (let i = 0; i < 30; i++) update(0.02);');
  run(context, 'state.keeper.x = 520; state.player.x = 430; state.player.y = 400; state.ball.x = 430; state.ball.y = 376; state.ball.carried = true; state.ball.shot = false; state.cooldown = 0; shoot(392);');
  assert.equal(run(context, 'state.ball.shot'), true);
  assert.ok(run(context, 'state.ball.vy') < 0);
  run(context, "for (let i = 0; i < 80 && state.status === 'playing'; i++) update(0.02);");
  assert.equal(run(context, 'state.goals'), 1);
  assert.equal(run(context, 'state.status'), 'celebrate');
  run(context, "init('easy'); state.goals = 3; state.timeLeft = 0.01; update(0.02);");
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-soccer")'), '3');
  run(context, 'init("easy"); state.tackle = 0; state.defenders[0].x = state.player.x; state.defenders[0].y = state.player.y; update(0.02);');
  assert.equal(run(context, 'state.ball.carried'), false);
  assert.equal(run(context, 'state.msg'), 'TACKLED!');
});

test('trivia quiz scores answers and stores the best score', () => {
  const { context } = makeHarness('trivia-quiz');
  assert.equal(run(context, 'state.questions.length'), 10);
  assert.equal(run(context, 'state.current.length'), 4);
  run(context, 'resolveAnswer(state.current.findIndex(function (p) { return p.ok; }))');
  assert.equal(run(context, 'state.streak'), 1);
  assert.ok(run(context, 'state.score') >= 250);
  run(context, 'state.score = 1800; state.correct = 8; finish();');
  assert.equal(run(context, 'localStorage.getItem("best-trivia-quiz")'), '1800');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.timeLeft'), 18);
});

test('piano tiles scores perfect hits and ends after the last life', () => {
  const { context } = makeHarness('piano-tiles', (el) => {
    const canvas = el('canvas');
    canvas.width = 900;
    canvas.height = 560;
  });
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'W'), 900);
  assert.equal(run(context, 'LANE_W'), 225);
  run(context, 'spawnTile(); state.tiles[0].lane = 1; state.tiles[0].y = 470 - 112; hitLane(1);');
  assert.equal(run(context, 'state.score'), 150);
  assert.equal(run(context, 'state.combo'), 1);
  run(context, 'state.lives = 1; spawnTile(); state.tiles[1].y = 600; update(0.02);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-piano-tiles")'), '150');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.lives'), 3);
});

test('virtual pet decays, reacts to care and saves the best score', () => {
  const { context } = makeHarness('virtual-pet');
  assert.equal(run(context, 'state.status'), 'playing');
  const time0 = run(context, 'state.time');
  run(context, 'tick()');
  assert.ok(run(context, 'state.time') < time0);
  assert.ok(run(context, 'state.stats.hunger') < 70);
  run(context, 'state.stats.hunger = 40');
  run(context, 'doAction("feed")');
  assert.ok(run(context, 'state.stats.hunger') > 40);
  assert.ok(run(context, 'state.score') > 0);
  assert.ok(run(context, 'state.cooldowns.feed') > 0);
  const scoreAfter = run(context, 'state.score');
  run(context, 'doAction("feed")');
  assert.equal(run(context, 'state.score'), scoreAfter);
  run(context, 'doAction("sleep")');
  assert.ok(run(context, 'state.sleeping') > 0);
  assert.equal(run(context, 'doAction("clean")'), false);
  run(context, 'state.sleeping = 0; state.cooldowns.clean = 0');
  run(context, 'state.score = 120; finish()');
  assert.ok(Number(run(context, 'localStorage.getItem("best-virtual-pet")')) >= 120);
});

test('flags quiz identifies flags and scores streaks', () => {
  const { context } = makeHarness('flags-quiz');
  assert.equal(run(context, 'state.questions.length'), 10);
  assert.equal(run(context, 'state.status'), undefined);
  assert.ok(/^\p{Regional_Indicator}{2}$/u.test(run(context, 'document.getElementById("flag").textContent')));
  const correct = run(context, 'state.current.findIndex((p) => p.ok)');
  assert.ok(correct >= 0);
  run(context, 'resolveAnswer(' + correct + ')');
  assert.ok(run(context, 'state.score') >= 100);
  assert.equal(run(context, 'state.streak'), 1);
  run(context, 'state.index = 9; state.correct = 8; state.score = 1200; state.answered = true; finish()');
  assert.equal(run(context, 'localStorage.getItem("best-flags-quiz")'), '1200');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.timeLeft'), 8);
  assert.equal(run(context, 'state.questions.length'), 10);
});

test('word scramble fills letters, hints and saves the best score', () => {
  const { context } = makeHarness('word-scramble');
  assert.equal(run(context, 'state.status'), 'running');
  assert.ok(run(context, 'state.word.w.length') >= 4);
  const fill = `(function () {
    var used = [];
    for (var i = 0; i < state.word.w.length; i++) {
      var tile = state.tiles.filter(function (t) { return used.indexOf(t) === -1 && t.ch === state.word.w[i]; })[0];
      if (!tile) return 'missing';
      used.push(tile);
      clickTile(tile);
    }
    return state.status;
  })()`;
  assert.equal(run(context, fill), 'between');
  assert.ok(run(context, 'state.score') >= 100);
  assert.equal(run(context, 'state.wordsDone'), 1);
  run(context, 'state.status = \'running\'; newWord()');
  run(context, 'hint()');
  assert.ok(run(context, 'state.timeLeft') < run(context, 'state.cfg.timer'));
  assert.equal(run(context, 'state.hinted'), true);
  run(context, 'state.answer = []; judge()');
  assert.equal(run(context, 'state.streak'), 0);
  assert.ok(run(context, 'state.timeLeft') < run(context, 'state.cfg.timer'));
  run(context, 'state.timeLeft = 0.05');
  run(context, 'update(0.2)');
  assert.equal(run(context, 'state.status'), 'over');
  assert.ok(Number(run(context, 'localStorage.getItem("best-word-scramble")')) > 0);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.timer'), 55);
});

test('whack-a-mole spawns moles, scores hits and avoids bombs', () => {
  const { context } = makeHarness('whack-a-mole');
  const wm = (expr) => run(context, `window.__wm.${expr}`);
  assert.equal(wm('state.status'), 'running');
  assert.equal(wm('state.moles.length'), 9);
  assert.equal(wm('state.domHoles.length'), 9);
  assert.equal(wm('state.timeLeft'), 60);
  const idx = wm('spawnMole()');
  assert.ok(typeof idx === 'number' && idx >= 0 && idx < 9, 'spawnMole returns a hole index');
  assert.ok(wm('state.moles[' + idx + '].ttl') > 0, 'a spawned mole should be up');
  run(context, `window.__wm.state.moles[0] = { type: 'mole', ttl: 1 }`);
  assert.equal(wm('whack(0)'), true);
  assert.equal(wm('state.moles[0]'), null);
  assert.equal(wm('state.hits'), 1);
  assert.equal(wm('state.combo'), 1);
  assert.ok(wm('state.score') >= 50, 'a normal mole scores at least 50');
  run(context, `window.__wm.state.moles[1] = { type: 'golden', ttl: 1 }`);
  wm('whack(1)');
  assert.ok(wm('state.score') >= 200, 'golden mole plus combo should score big');
  run(context, `(function () {
    var s = window.__wm.state;
    s.score = 200;
    s.combo = 4;
    s.moles[2] = { type: 'bomb', ttl: 1 };
  })()`);
  assert.equal(wm('whack(2)'), true);
  assert.equal(wm('state.score'), 125);
  assert.equal(wm('state.combo'), 0);
  run(context, `window.__wm.state.moles[3] = { type: 'mole', ttl: 0.01 }`);
  wm('update(0.02)');
  assert.equal(wm('state.moles[3]'), null);
  assert.equal(wm('state.escapes'), 1);
  run(context, `(function () {
    var s = window.__wm.state;
    s.score = 2600;
    s.timeLeft = 0.01;
  })()`);
  wm('update(0.05)');
  assert.equal(wm('state.status'), 'over');
  assert.equal(context.localStorage.getItem('best-whack-a-mole'), '2600');
});


test('laser maze: puzzles are solvable and solving scores', () => {
  const { context } = makeHarness('laser-maze');
  const lm = (expr) => run(context, '(function(){var s=window.__lm.state,g=window.__lm;' + expr + '})()');
  assert.equal(lm('return s.status;'), 'playing');
  assert.equal(lm('return s.grid.length;'), 6);
  assert.ok(lm('return s.grid.flat().filter(function(c){return c.type==="mirror";}).length;') >= 2);
  // Restoring the designed solution orientations must light the target.
  run(context, `(function () {
    var s = window.__lm.state;
    var sol = s.solutionOrients;
    for (var i = 0; i < sol.length; i++) s.grid[sol[i].y][sol[i].x].orient = sol[i].orient;
    window.__lm.traceBeam();
  })()`);
  assert.equal(lm('return s.beamSolved;'), true);
  // Scramble one mirror, then rotate it back with the public API.
  run(context, `(function () {
    var s = window.__lm.state;
    window.__lm.newGame('easy');
    var sol = s.solutionOrients;
    for (var i = 0; i < sol.length; i++) s.grid[sol[i].y][sol[i].x].orient = sol[i].orient;
    var m = sol[0];
    s.grid[m.y][m.x].orient = (m.orient === '/') ? '\\\\' : '/';
  })()`);
  run(context, `(function () {
    var s = window.__lm.state;
    var m = s.solutionOrients[0];
    window.__lm.rotateMirror(m.x, m.y);
  })()`);
  assert.equal(lm('return s.beamSolved;'), true);
  assert.equal(lm('return s.status;'), 'solved');
  assert.ok(lm('return s.score;') >= 200);
  lm('g.update(1.2); return null;');
  assert.equal(lm('return s.level;'), 2);
  assert.equal(lm('return s.status;'), 'playing');
  run(context, `(function () {
    window.__lm.newGame('easy');
    window.__lm.state.score = 600;
    window.__lm.state.timeLeft = 0.05;
    window.__lm.update(0.1);
  })()`);
  assert.equal(lm('return s.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-laser-maze")'), '600');
  run(context, `window.__lm.newGame('hard')`);
  assert.equal(lm('return s.cfg.n;'), 8);
  assert.equal(lm('return s.timeLeft;'), 70);
});

test('flappy bird: bumps cost hearts before the run ends', () => {
  const { context } = makeHarness('flappy-bird');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.lives'), 3);

  // A pipe/ground bump costs one heart and drops the bird back to safety.
  run(context, 'state.started = true; loseLife();');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.invulnUntil'), 2400);
  assert.equal(run(context, 'state.bird.y'), 270);
  assert.equal(run(context, 'state.over'), false);

  // The last heart still ends the run.
  run(context, 'loseLife();');
  assert.equal(run(context, 'state.lives'), 1);
  run(context, 'loseLife();');
  assert.equal(run(context, 'state.lives'), 0);
  assert.equal(run(context, 'state.over'), true);
});

test('doodle jump: a fall costs a heart and respawns on a platform', () => {
  const { context } = makeHarness('doodle-jump');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.lives'), 3);
  const platforms = run(context, 'state.platforms.length');

  run(context, 'state.player.y = H + 60; loseLife();');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.player.y < H'), true);
  assert.equal(run(context, 'state.player.vy'), -9.5);
  assert.ok(run(context, 'state.platforms.length') > platforms);
  assert.equal(run(context, 'state.over'), false);

  run(context, 'loseLife(); loseLife();');
  assert.equal(run(context, 'state.over'), true);
});

test('snake: bumps cost hearts while the score survives', () => {
  const { context } = makeHarness('snake');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.lives'), 3);

  // Hitting the wall resets the snake but keeps the score and the game going.
  run(context, 'state.score = 5; state.snake = [{ x: 0, y: 10 }]; state.dir = { x: -1, y: 0 }; state.nextDir = { x: -1, y: 0 }; tick();');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.score'), 5);
  assert.equal(run(context, 'state.snake.length'), 1);
  assert.equal(run(context, 'state.snake[0].x'), 10);
  assert.equal(run(context, 'state.dir.x'), 1);
  assert.equal(run(context, 'state.over'), false);

  run(context, 'loseLife(); loseLife();');
  assert.equal(run(context, 'state.over'), true);
});

test('simon says: a wrong tap replays the round instead of ending it', () => {
  const { context } = makeHarness('simon-says');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.lives'), 3);
  assert.equal(run(context, 'state.speed'), 700);

  run(context, 'state.seq = [0, 1]; state.playerIdx = 0; state.playing = false; padClick(3);');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.playerIdx'), 0);
  assert.equal(run(context, 'state.playing'), true);

  run(context, 'clearTimers(); state.lives = 1; state.playing = false; padClick(3);');
  assert.equal(run(context, 'state.lives'), 0);
  assert.equal(run(context, 'state.playing'), true);
});

test('stack tower: wild drops snap back while hearts remain', () => {
  const { context } = makeHarness('stack-tower');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.lives'), 3);

  run(context, 'drop(); state.falling.x = -240; state.falling.w = 40; settle();');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.blocks.length'), 2);
  assert.equal(run(context, 'state.over'), false);

  run(context, 'state.lives = 1; drop(); state.falling.x = -240; state.falling.w = 40; settle();');
  assert.equal(run(context, 'state.over'), true);
  assert.equal(run(context, 'state.lives'), 0);
});

let failures = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (error) {
    failures++;
    console.error(`✗ ${name}`);
    console.error(error.stack || error);
  }
}

if (failures) {
  console.error(`\n${failures} regression test${failures === 1 ? '' : 's'} failed.`);
  process.exit(1);
}

console.log(`\n${tests.length} targeted gameplay regressions passed.`);
