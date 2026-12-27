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
    ...readSlugs('index.html'),
    ...readSlugs('retro-games.html')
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

test('color-match highlights the right answer after a wrong click', () => {
  const { context } = makeHarness('color-match');
  const wrongIndex = run(context, 'state.options.findIndex((hex) => hex !== state.target.hex)');
  run(context, `choose(state.options[${wrongIndex}], $('#options').children[${wrongIndex}])`);
  assert.equal(run(context, "$('#options').children.find((button) => button.dataset.hex === state.target.hex).classList.contains('correct')"), true);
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

test('slitherlink starts from an empty grid, not a solved puzzle', () => {
  const { context, elements } = makeHarness('slitherlink');
  // The generated loop was being assigned straight to the player's H/V arrays,
  // so every puzzle opened already complete.
  const on = run(context, `(() => {
    let n = 0;
    for (let r = 0; r <= ${5}; r++) for (let c = 0; c < ${5}; c++) if (H[r][c]) n++;
    for (let r = 0; r < ${5}; r++) for (let c = 0; c <= ${5}; c++) if (V[r][c]) n++;
    return n;
  })()`);
  assert.equal(on, 0, 'slitherlink should start with no lines drawn');
  const clues = run(context, 'clues.flat().filter((n) => n > 0).length');
  assert.ok(clues > 0, 'slitherlink should still generate clues');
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

test('farkle scores the standard combinations', () => {
  const { context } = makeHarness('farkle');
  const cases = [
    [[1], 100], [[5], 50], [[1, 5], 150], [[2], 0],
    [[1, 1, 1], 1000], [[2, 2, 2], 200], [[3, 3, 3, 3], 1000],
    [[5, 5, 5, 5, 5], 2000], [[1, 1, 1, 1, 1, 1], 3000],
    [[1, 2, 3, 4, 5, 6], 1500], [[1, 1, 2, 2, 3, 3], 1500],
    [[1, 1, 1, 2, 2, 2], 2500], [[2, 3, 4, 6], 0]
  ];
  for (const [dice, expected] of cases) {
    const got = run(context, `scoreHand(${JSON.stringify(dice)})`);
    assert.equal(got, expected, `scoreHand(${dice.join('')}) should be ${expected}, got ${got}`);
  }
});

test('arkanoid clears a level and advances when every brick is gone', () => {
  const { context } = makeHarness('arkanoid');
  for (const diff of ['easy', 'medium', 'hard']) {
    run(context, `init('${diff}')`);
    const brickCount = run(context, 'state.bricks.length');
    assert.ok(brickCount >= 36, `${diff} should generate at least 36 bricks`);
    run(context, 'state.bricks.forEach(function (b) { b.alive = false; });');
    run(context, 'hitBrick({ x: 100, y: 100 }, state.bricks[0])');
    assert.equal(run(context, 'state.status'), 'levelclear');
    run(context, 'update(2)');
    assert.equal(run(context, 'state.level'), 2);
  }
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

test('shut the box shuts the tiles that add up to the roll', () => {
  const { context } = makeHarness('shut-the-box');
  run(context, "init('medium')");
  run(context, "state.phase = 'choosing'; state.total = 6;");
  run(context, 'toggleTile(1); toggleTile(5);');
  assert.equal(run(context, "state.closed.slice().sort(function (a, b) { return a - b; }).join(',')"), '1,5');
  assert.equal(run(context, 'state.rolls'), 1);
  assert.equal(run(context, 'state.phase'), 'ready');
});

test('word ladder rejects words that differ by more than one letter', () => {
  const { context } = makeHarness('word-ladder');
  run(context, "init('easy')");
  assert.equal(run(context, 'state.path.length'), 1);
  const start = run(context, 'state.start');
  const bad = start.slice(0, 3) + (start[3] === 'x' ? 'y' : 'x');
  const input = run(context, "document.getElementById('wl-input')");
  input.value = bad;
  run(context, 'submitLadder()');
  assert.equal(run(context, 'state.path.length'), 1);
  assert.equal(run(context, 'state.moves'), 0);
});

test('kaboom catches bombs, breaks buckets and saves the best score', () => {
  const { context } = makeHarness('kaboom');
  assert.equal(run(context, "state.status"), 'playing');
  assert.equal(run(context, 'state.buckets'), 3);
  run(context, 'dropBomb()');
  assert.equal(run(context, 'state.bombs.length'), 1);
  run(context, 'state.bombs = [{x: state.playerX + 40, y: 440, rot: 0, vy: 0}]; update(0.05)');
  assert.equal(run(context, 'state.score'), 10);
  assert.equal(run(context, 'state.bombs.length'), 0);
  run(context, 'state.bombs = [{x: 5, y: 440, rot: 0, vy: 0}]; update(0.05)');
  assert.equal(run(context, 'state.buckets'), 2);
  run(context, 'state.bombs = [{x: 5, y: 440, rot: 0, vy: 0}]; update(0.05)');
  run(context, 'state.bombs = [{x: 5, y: 440, rot: 0, vy: 0}]; update(0.05)');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'state.best'), 10);
  assert.equal(run(context, "localStorage.getItem('best-kaboom')"), '10');
  run(context, 'init("medium"); for (let i = 0; i < 10; i++) catchBomb({x: 100, y: 400})');
  assert.equal(run(context, 'state.level'), 2);
});

test('skyscrapers builds Latin skylines and accepts its own solution', () => {
  const { context } = makeHarness('skyscrapers');
  run(context, "newPuzzle('medium')");
  assert.equal(run(context, 'state.size'), 5);
  assert.equal(run(context, 'state.grid.length'), 5);
  for (let i = 0; i < 5; i++) {
    assert.ok(run(context, 'state.clues.left[' + i + ']') >= 1);
    assert.ok(run(context, 'state.clues.top[' + i + ']') <= 5);
  }
  run(context, 'state.seconds = 14.5; state.grid = state.solution.map((row) => row.slice())');
  assert.equal(run(context, 'checkSolution(true)'), true);
  assert.equal(run(context, 'state.status'), 'won');
  const best = JSON.parse(run(context, "localStorage.getItem('best-skyscrapers')"));
  assert.equal(best.medium, 14.5);
  run(context, 'newPuzzle("medium"); state.grid = state.grid.map((row) => row.map(() => 1))');
  assert.equal(run(context, 'checkSolution(true)'), false);
  assert.equal(run(context, 'state.status'), 'playing');
  assert.ok(run(context, 'Object.keys(state.badCells).length') > 0);
});

test('every page ships exactly one title, description and canonical', () => {
  const pages = ['index.html', 'retro-games.html'];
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

test('hitori generates a solvable board and validates the solution', () => {
  const { context } = makeHarness('hitori');
  run(context, "init('easy')");
  assert.equal(run(context, 'state.n'), 4);
  assert.equal(run(context, 'isSolved(state.numbers, state.shaded, state.n)'), true);
  assert.equal(run(context, 'whiteConnected(state.shaded, state.n)'), true);
});

test('masyu builds a valid single loop and pearl set for every difficulty', () => {
  const { context } = makeHarness('masyu');
  for (const diff of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 5; i++) {
      run(context, `init('${diff}')`);
      assert.equal(run(context, 'cycleIsValid(state.solution, state.size)'), true);
      assert.ok(run(context, 'state.pearls.length') >= 4, 'pearls generated');
    }
  }
});

test('halma allows chained jumps over friendly frogs', () => {
  const { context } = makeHarness('halma');
  run(context, 'init()');
  assert.equal(run(context, 'state.board.filter(Boolean).length'), 18);
  assert.ok(run(context, 'legalMovesFor(state.board, "frog").length') > 0);
  assert.equal(run(context, `(() => {
    const b = makeBoard();
    b[42] = null;
    return jumpDestinations(b, 56, 6).some((d) => d.to === 42);
  })()`), true);
});

test('pente captures exactly a sandwiched pair', () => {
  const { context } = makeHarness('pente');
  assert.equal(run(context, `(() => {
    const b = newBoard(9);
    b[idx(4, 4, 9)] = PLAYER;
    b[idx(4, 5, 9)] = CPU;
    b[idx(4, 6, 9)] = CPU;
    const result = placeStone(b, idx(4, 7, 9), PLAYER, 9);
    return result.pairs === 1 && result.captured.length === 2 &&
      b[idx(4, 5, 9)] === 0 && b[idx(4, 6, 9)] === 0;
  })()`), true);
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

test('bubble wrap pops bubbles and tracks the cleared sheet', () => {
  const { context, elements } = makeHarness('bubble-wrap');
  run(context, "init('easy')");
  assert.equal(run(context, 'state.total'), 130);
  run(context, "popBubble($('#wrap').children[0])");
  assert.equal(run(context, 'state.popped'), 1);
  assert.ok(run(context, 'state.score') >= 1);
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

test('reversi flips trapped discs and offers four opening moves', () => {
  const { context } = makeHarness('reversi');
  run(context, "init('easy')");
  const moves = run(context, 'legalMoves(state.board, PLAYER)');
  assert.equal(moves.length, 4);
  const move = moves.find((m) => m.flips.length === 1);
  const next = run(context, `applyMove(state.board, ${move.index}, PLAYER)`);
  assert.equal(next[move.index], 'B');
  assert.equal(next[move.flips[0]], 'B');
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

test('car racer changes lanes, grabs coins and crashes into traffic', () => {
  const { context } = makeHarness('car-racer');
  run(context, 'init("medium")');
  assert.equal(run(context, 'LANES'), 3);
  assert.equal(run(context, 'state.status'), 'idle');
  run(context, 'startRun(); state.lane=0; moveLane(-1);');
  assert.equal(run(context, 'state.lane'), 0);
  run(context, 'state.distance=120;');
  run(context, 'state.targets=[{lane:1, x: laneCenter(1), y: PLAYER_Y, phase: 0}];');
  run(context, 'update(0.016)');
  assert.equal(run(context, 'state.coins'), 1);
  assert.ok(run(context, 'state.score') >= 25);
  run(context, 'state.lane=1; state.x=laneCenter(1); state.enemies=[{lane:1, x: laneCenter(1), y: PLAYER_Y, w: CAR_W, h: CAR_H, color:"#fff", speed:100}];');
  run(context, 'update(0.016)');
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

test('snow slalom steers, crashes and saves the best score', () => {
  const { context } = makeHarness('snow-slalom');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'idle');
  run(context, 'startRun()');
  assert.equal(run(context, 'state.status'), 'running');
  assert.equal(run(context, 'state.speed'), 210);
  const startX = run(context, 'state.x');
  run(context, 'onKeyDown({ key: "ArrowRight", preventDefault() {} })');
  run(context, 'update(0.2)');
  assert.ok(run(context, 'state.x') > startX);
  run(context, 'state.distance = 3000; update(0.016)');
  assert.ok(run(context, 'state.speed') > 210);
  run(context, 'state.distance = 900; state.obstacles = [{ type: "tree", x: state.x, y: PLAYER_Y, w: 46, h: 56 }]; update(0.016)');
  assert.equal(run(context, 'state.status'), 'running');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'state.invulnUntil = 0; state.obstacles = [{ type: "tree", x: state.x, y: PLAYER_Y, w: 46, h: 56 }]; update(0.016)');
  assert.equal(run(context, 'state.lives'), 1);
  run(context, 'state.invulnUntil = 0; state.obstacles = [{ type: "tree", x: state.x, y: PLAYER_Y, w: 46, h: 56 }]; update(0.016)');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'state.best'), 30);
  assert.equal(run(context, 'localStorage.getItem(BEST_KEY)'), '30');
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

test('snake classic forgives the first wall hit', () => {
  const { context } = makeHarness('snake-classic');
  run(context, 'resetGame()');
  assert.equal(run(context, 'lives'), 3);
  run(context, 'snake = [{ x: 0, y: 10 }, { x: 1, y: 10 }, { x: 2, y: 10 }]; dir = { x: -1, y: 0 }; nextDir = { x: -1, y: 0 }; update();');
  assert.equal(run(context, 'lives'), 2);
  assert.equal(run(context, 'snake.length'), 3);
  assert.equal(run(context, 'snake[0].x'), 10);
  run(context, 'lives = 1; snake = [{ x: 0, y: 10 }, { x: 1, y: 10 }, { x: 2, y: 10 }]; dir = { x: -1, y: 0 }; nextDir = { x: -1, y: 0 }; update();');
  assert.equal(run(context, 'gameOver'), true);
});

test('qbert hops turn cubes, fall off the edge and clear pyramids', () => {
  const { context } = makeHarness('qbert');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.cubes.length'), 10);
  run(context, "init('easy'); state.nextEnemyAt = 1e12; state.enemies = [];");
  assert.equal(run(context, 'state.cubes.length'), 6);
  assert.equal(run(context, 'state.lives'), 3);
  run(context, 'hop(2); state.player.hop.t = 1; update(0, 2000);');
  assert.equal(run(context, 'state.player.r'), 1);
  assert.equal(run(context, 'state.player.c'), 0);
  assert.equal(run(context, 'state.cubes.find((cube) => cube.r === 1 && cube.c === 0).flipped'), true);
  assert.equal(run(context, 'state.score'), 10);
  run(context, 'hop(2); state.player.hop.t = 1; update(0, 2000);');
  run(context, 'hop(2)');
  assert.equal(run(context, 'state.phase'), 'falling');
  run(context, 'state.falling.t = 1; update(0, 3000);');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.player.r'), 0);
  assert.equal(run(context, 'state.phase'), 'playing');
  run(context, 'state.enemies = []; state.cubes.forEach((cube) => { cube.flipped = !(cube.r === 2 && cube.c === 2); }); state.player.r = 1; state.player.c = 1;');
  run(context, 'hop(3); state.player.hop.t = 1; update(0, 100);');
  assert.equal(run(context, 'state.phase'), 'cleared');
  assert.equal(run(context, 'state.cubes.every((cube) => cube.flipped)'), true);
  assert.ok(run(context, 'state.score') > 10);
  assert.equal(run(context, "localStorage.getItem('best-qbert')"), String(run(context, 'state.score')));
  run(context, 'update(0, 2000);');
  assert.equal(run(context, 'state.level'), 2);
  assert.equal(run(context, 'state.cubes.filter((cube) => cube.flipped).length'), 0);
  run(context, "init('hard')");
  assert.equal(run(context, 'state.cubes.length'), 15);
  assert.equal(run(context, 'state.enemies.length'), 2);
});

test('paper toss arcs into the bin, scores and ends the round', () => {
  const { context } = makeHarness('paper-toss');
  run(context, "init('easy')");
  assert.equal(run(context, 'state.phase'), 'aim');
  assert.equal(run(context, 'state.shot'), 1);
  const vy = run(context, '(() => { const b = state.ball, bin = state.bin; const vx = 380; const t = (bin.x - b.x) / vx; return (bin.mouth - b.y - 0.5 * 1250 * t * t) / t; })()');
  run(context, 'throwBall(380, ' + vy + ')');
  assert.equal(run(context, 'state.phase'), 'flying');
  for (let i = 0; i < 90 && run(context, 'state.phase') === 'flying'; i++) run(context, 'update(16, ' + (1000 + i * 16) + ')');
  assert.equal(run(context, 'state.phase'), 'sunk');
  assert.ok(run(context, 'state.score') >= 10);
  assert.equal(run(context, 'state.streak'), 1);
  run(context, 'init("easy"); throwBall(-150, -100)');
  for (let i = 0; i < 120 && run(context, 'state.phase') === 'flying'; i++) run(context, 'update(16, ' + (1000 + i * 16) + ')');
  assert.equal(run(context, 'state.phase'), 'miss');
  assert.equal(run(context, 'state.streak'), 0);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.bin.w'), 62);
  assert.equal(run(context, 'Math.abs(state.wind)'), 80);
  run(context, 'init("easy"); state.shot = 10; state.score = 120; endRound();');
  assert.equal(run(context, 'state.phase'), 'over');
  assert.equal(run(context, "localStorage.getItem('best-paper-toss')"), '120');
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

test('aces up discards, deals and wins with only aces left', () => {
  const { context } = makeHarness('aces-up');
  // Card actions animate through setTimeout; run those callbacks immediately.
  context.setTimeout = (fn) => { fn(); return 0; };
  context.clearTimeout = () => {};
  assert.equal(run(context, 'state.columns.length'), 4);
  assert.equal(run(context, 'state.stock.length'), 48);
  assert.equal(run(context, 'totalCards()'), 52);
  run(context, 'state.columns = [[{ rank: 5, suit: 0 }], [{ rank: 9, suit: 0 }], [{ rank: 3, suit: 1 }], [{ rank: 4, suit: 2 }]]; state.stock = []; state.over = false;');
  assert.equal(run(context, 'canDiscard(0)'), true);
  assert.equal(run(context, 'canDiscard(2)'), false);
  run(context, 'discardCard(0);');
  assert.equal(run(context, 'state.discards'), 1);
  run(context, 'state.columns = [[], [], [], []]; state.stock = [{ rank: 2, suit: 0 }, { rank: 3, suit: 0 }, { rank: 4, suit: 0 }, { rank: 5, suit: 0 }]; state.over = false; state.busy = false; dealFromStock();');
  assert.equal(run(context, 'state.stock.length'), 0);
  assert.equal(run(context, 'state.columns.map((column) => column.length).join(",")'), '1,1,1,1');
  run(context, 'state.columns = [[{ rank: 6, suit: 2 }], [{ rank: 7, suit: 3 }], [{ rank: 8, suit: 0 }], []]; state.stock = [{ rank: 2, suit: 1 }, { rank: 3, suit: 1 }, { rank: 4, suit: 1 }]; state.over = false; state.busy = false; state.selected = 0; moveToEmpty(0, 3);');
  assert.equal(run(context, 'state.columns[3].length'), 1);
  run(context, 'state.over = false; state.streak = 0; state.best = 0; state.columns = [[{ rank: 14, suit: 0 }], [{ rank: 14, suit: 1 }], [{ rank: 14, suit: 2 }], [{ rank: 14, suit: 3 }]]; state.stock = []; state.discards = 48; checkEnd();');
  assert.equal(run(context, 'state.over'), true);
  assert.equal(run(context, 'state.streak'), 1);
  assert.equal(run(context, "localStorage.getItem('best-aces-up')"), '1');
  run(context, 'startGame("easy");');
  assert.equal(run(context, 'state.shufflesLeft'), 3);
  run(context, 'startGame("hard");');
  assert.equal(run(context, 'state.shufflesLeft'), 0);
});

test('moon patrol jumps, shoots, crashes and saves the best distance', () => {
  const { context } = makeHarness('moon-patrol');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.lives'), 3);
  run(context, 'jump();');
  assert.ok(run(context, 'state.buggy.vy') < 0, 'jump lifts the buggy');
  run(context, 'update(0.6);');
  assert.equal(run(context, 'state.buggy.onGround'), true);
  run(context, 'fire();');
  assert.equal(run(context, 'state.bullets.length'), 1);
  assert.equal(run(context, 'state.bullets[0].y'), 392);
  run(context, 'fire();');
  assert.equal(run(context, 'state.bullets.length'), 1);
  run(context, 'state.bullets = [{ x: 212, y: 392, vx: 620 }]; state.obstacles = [{ type: "rock", x: 240, w: 30, h: 26, hit: false }]; update(0.05);');
  assert.equal(run(context, 'state.obstacles.length'), 0);
  run(context, 'state.obstacles = [{ type: "rock", x: 160, w: 30, h: 30, hit: false }]; state.invuln = 0; update(0.001);');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.status'), 'playing');
  run(context, 'state.distance = 1200; state.level = 1; state.obstacles = []; update(0.001);');
  assert.equal(run(context, 'state.level'), 2);
  assert.equal(run(context, 'state.speed'), 190 + 18);
  run(context, 'init("easy"); state.distance = 300; state.lives = 1; state.invuln = 0; state.obstacles = [{ type: "rock", x: 160, w: 30, h: 30, hit: false }]; update(0.001);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'state.best'), 30);
  assert.equal(run(context, "localStorage.getItem('best-moon-patrol')"), '30');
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

test('curling throws, collides stones and scores in the house', () => {
  const { context } = makeHarness('curling');
  assert.equal(run(context, 'state.shots'), 8);
  assert.equal(run(context, 'stoneScore({ x: 600, y: 236 })'), 3);
  assert.equal(run(context, 'stoneScore({ x: 600, y: 280 })'), 1);
  assert.equal(run(context, 'stoneScore({ x: 100, y: 200 })'), 0);
  run(context, 'state.drag = { active: true, sx: 300, sy: 236, x: 200, y: 236 }; onPointerUp({ preventDefault() {} });');
  assert.equal(run(context, 'state.phase'), 'slide');
  assert.ok(run(context, 'state.stones[0].vx') > 200);
  for (let i = 0; i < 300; i++) run(context, 'update(0.016);');
  assert.ok(parseInt(run(context, 'state.shots'), 10) <= 7);
  assert.equal(run(context, 'state.stones[0].scored'), true);
  run(context, 'state.stones = [{ x: 400, y: 236, vx: 100, vy: 0, stopped: false, trail: [] }, { x: 408, y: 236, vx: 0, vy: 0, stopped: true, trail: [] }]; collideStones();');
  const gap = Math.abs(run(context, 'state.stones[0].x') - run(context, 'state.stones[1].x'));
  assert.ok(gap >= 33, `stones not separated: ${gap}`);
  assert.ok(run(context, 'state.stones[1].vx') > 10);
});

test('skee-ball launches, scores the center cup and saves the best', () => {
  const { context } = makeHarness('skee-ball');
  assert.equal(run(context, 'JSON.stringify(state.cups.map((c) => c.value))'), JSON.stringify([10, 20, 50, 20, 10]));
  run(context, 'state.drag = { active: true, sx: 350, sy: 452, x: 350, y: 540 }; onPointerUp({ preventDefault() {} });');
  assert.equal(run(context, 'state.phase'), 'roll');
  assert.ok(run(context, 'state.ball.vy') < 0);
  run(context, 'init("medium"); state.phase = "roll"; state.ball.x = 350; state.ball.y = 200; state.ball.vy = -260; state.ball.vx = 0; update(0.05);');
  assert.equal(run(context, 'state.score'), 50);
  assert.equal(run(context, 'state.phase'), 'settle');
  for (let i = 0; i < 60; i++) run(context, 'update(0.016);');
  assert.equal(run(context, 'state.balls'), 8);
  assert.equal(run(context, 'state.phase'), 'aim');
  assert.equal(run(context, "localStorage.getItem('best-skee-ball')"), '50');
});

test('slot machine spins the reels and pays the matching symbols', () => {
  const { context } = makeHarness('slot-machine');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.credits'), 100);
  assert.equal(run(context, 'state.bet'), 10);
  run(context, 'Math.random = () => 0; spinReels();');
  assert.equal(run(context, 'state.credits'), 90);
  assert.equal(run(context, 'state.spinning'), true);
  run(context, 'stopReel(0); stopReel(1); stopReel(2);');
  assert.equal(run(context, 'state.credits'), 390);
  assert.equal(run(context, 'state.spinning'), false);
  assert.equal(run(context, "localStorage.getItem('best-slot-machine')"), '390');
  run(context, 'init("hard");');
  assert.equal(run(context, 'state.credits'), 50);
});

test('roulette tracks bets, spins the wheel and pays 35:1 straight numbers', () => {
  const { context } = makeHarness('roulette');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.credits'), 300);
  assert.equal(run(context, "document.getElementById('roulette-table').children.length"), 4);
  run(context, 'placeBet("red");');
  assert.equal(run(context, 'state.credits'), 290);
  assert.equal(run(context, 'state.bets.red'), 10);
  run(context, 'placeBet("n:7");');
  assert.equal(run(context, 'state.credits'), 280);
  run(context, 'Math.random = () => 31.5 / 37; spinWheel();');
  assert.equal(run(context, 'state.spinning'), true);
  assert.equal(run(context, 'state.result'), 7);
  run(context, 'update(5);');
  assert.equal(run(context, 'state.credits'), 280 + 20 + 360);
  assert.equal(run(context, 'state.bets.red'), undefined);
  assert.equal(run(context, 'state.history[0]'), 7);
  assert.equal(run(context, "localStorage.getItem('best-roulette')"), '660');
  run(context, 'init("medium"); placeBet("odd"); Math.random = () => 0.001; spinWheel(); update(5);');
  assert.equal(run(context, 'state.credits'), 290);
  assert.equal(run(context, 'state.history[0]'), 0);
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

test('volleyball serves, bumps, bounces and wins the set', () => {
  const { context } = makeHarness('volleyball');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.phase'), 'serve');
  assert.equal(run(context, 'state.cfg.cpuSpeed'), 168);
  run(context, 'jump()');
  assert.equal(run(context, 'state.player.onGround'), false);
  assert.ok(run(context, 'state.player.vy') > 0);
  run(context, 'updatePlayer(state.player, 0.05, 0)');
  assert.ok(run(context, 'state.player.jumpOffset') > 0);
  run(context, 'state.phase = "rally"; state.ball.x = 200; state.ball.y = 200; state.ball.vx = 100; state.ball.vy = 0; state.player.x = 200; state.player.hitCool = 0; hitBall(state.player);');
  assert.ok(run(context, 'state.ball.vy') < 0);
  assert.equal(run(context, 'state.hits'), 1);
  run(context, 'state.ball.x = 334; state.ball.y = 340; state.ball.vx = 120; state.ball.vy = 0; updateBall(0.01);');
  assert.ok(run(context, 'state.ball.vx') < 0);
  const before = run(context, 'state.points.cpu');
  run(context, 'state.phase = "rally"; state.ball.x = 200; state.ball.y = 404 - 13; state.ball.vx = 0; state.ball.vy = 20; updateBall(0.016);');
  assert.equal(run(context, 'state.points.cpu'), before + 1);
  run(context, 'state.points.player = 7; state.points.cpu = 3; finishSet();');
  assert.equal(run(context, 'state.status'), 'over');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.cpuSpeed'), 214);
});

test('galaxian spawns a wave, fires and clears the swarm', () => {
  const { context } = makeHarness('galaxian');
  assert.equal(run(context, 'state.enemies.length'), 21);
  assert.equal(run(context, 'state.lives'), 3);
  run(context, 'state.player.cool = 0; fire();');
  assert.equal(run(context, 'state.bullets.length'), 1);
  run(context, 'var e = state.enemies[0]; state.bullets = [{ x: e.x, y: e.y, vy: -560, life: 2 }]; state.score = 0; updateBullets(0.016);');
  assert.equal(run(context, 'state.enemies[0].alive'), false);
  assert.ok(run(context, 'state.score') >= 20);
  run(context, 'state.player.invuln = 0; state.lives = 3; state.enemyBullets = [{ x: state.player.x, y: state.player.y, vx: 0, vy: 0, life: 2 }]; updateBullets(0.016);');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'var alive = state.enemies.filter(function (e) { return e.alive; }); alive.forEach(function (e, i) { if (i === alive.length - 1) killEnemy(e, 0); else e.alive = false; });');
  assert.equal(run(context, 'state.status'), 'waveclear');
  run(context, 'state.waveTimer = 0.01; update(0.02);');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.wave'), 2);
  run(context, 'init("hard"); state.player.invuln = 0; state.lives = 1; state.enemyBullets = [{ x: state.player.x, y: state.player.y, vx: 0, vy: 0, life: 2 }]; updateBullets(0.016);');
  assert.equal(run(context, 'state.status'), 'over');
});

test('jetpack thrusts, collects coins and loses hearts on zappers', () => {
  const { context } = makeHarness('jetpack');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.lives'), 3);
  assert.equal(run(context, 'state.distance'), 0);
  const vy0 = run(context, 'state.player.vy');
  run(context, 'setHolding(true); update(0.1);');
  assert.ok(run(context, 'state.player.vy') < vy0);
  run(context, 'state.spawnTimer = 0; update(0.02);');
  assert.ok(run(context, 'state.obstacles.length') > 0);
  run(context, "state.obstacles.push({ type: 'coin', x: PLAYER_X, y: state.player.y, r: 11, spin: 0 }); update(0.02);");
  assert.equal(run(context, 'state.coins'), 1);
  run(context, 'state.obstacles = [{ type: "zapper", x: PLAYER_X, w: 30, gapTop: 0, gapBottom: 10 }]; state.invuln = 0; update(0.02);');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'state.lives = 1; state.invuln = 0; state.obstacles = [{ type: "zapper", x: PLAYER_X, w: 30, gapTop: 0, gapBottom: 10 }]; update(0.02);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.ok(run(context, 'localStorage.getItem("best-jetpack")') !== null);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.gap'), 118);
});

test('typing speed spawns words, zaps typed words and saves the best', () => {
  const { context } = makeHarness('typing-speed');
  assert.equal(run(context, 'state.lives'), 3);
  run(context, 'state.spawnTimer = 0; update(0.02);');
  assert.equal(run(context, 'state.words.length'), 1);
  const text = run(context, 'state.words[0].text');
  assert.ok(text.length >= 3 && text.length <= 6);
  for (const ch of text) run(context, `handleChar('${ch}')`);
  assert.equal(run(context, 'state.words.length'), 0);
  assert.ok(run(context, 'state.score') > 0);
  assert.equal(run(context, 'state.typedChars'), text.length);
  run(context, 'state.spawnTimer = 0; update(0.02);');
  run(context, 'state.words[0].y = state.board.h; update(0.02);');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'state.lives = 1; state.words = [{ text: "abcd", x: 10, y: state.board.h, speed: 10, el: null }]; update(0.02);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.ok(run(context, 'localStorage.getItem("best-typing-speed")') !== null);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.maxLen'), 10);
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

test('missile defense intercepts missiles and protects the city', () => {
  const { context } = makeHarness('missile-defense');
  assert.equal(run(context, 'state.buildings.length'), 6);
  assert.equal(run(context, 'state.buildings.filter(b => b.alive).length'), 6);
  run(context, 'defend(220, 200)');
  assert.equal(run(context, 'state.interceptors.length'), 1);
  run(context, 'defend(260, 220)');
  assert.equal(run(context, 'state.interceptors.length'), 1);
  run(context, 'state.interceptors[0].x = state.interceptors[0].tx; state.interceptors[0].y = state.interceptors[0].ty; update(0.016);');
  assert.equal(run(context, 'state.explosions.length'), 1);
  run(context, "state.missiles = [{ x: 240, y: 210, vx: 0, vy: 0, tx: 0, ty: 0, spin: 0 }]; state.explosions[0].life = 0.5; update(0.016); update(0.016);");
  assert.equal(run(context, 'state.missiles.length'), 0);
  assert.ok(run(context, 'state.score') >= 25);
  run(context, "state.status = 'playing'; const bb = state.buildings[0]; state.missiles = [{ x: bb.x + bb.w / 2, y: GROUND - bb.h - 2, vx: 0, vy: 400, tx: 0, ty: 0, spin: 0 }]; update(0.03);");
  assert.equal(run(context, 'state.buildings[0].alive'), false);
  run(context, "state.status = 'playing'; state.buildings.forEach((b, i) => { b.alive = i === 0; }); state.score = 350; state.missiles = [{ x: state.buildings[0].x + state.buildings[0].w / 2, y: GROUND - state.buildings[0].h - 2, vx: 0, vy: 400, tx: 0, ty: 0, spin: 0 }]; update(0.03);");
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, "Number(localStorage.getItem('best-missile-defense'))"), 350);
  run(context, "init('hard')");
  assert.equal(run(context, 'state.cfg.speed'), 180);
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

test('golf solitaire deals, plays adjacent ranks, re-deals and wins holes', () => {
  const { context } = makeHarness('golf-solitaire');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.phase'), 'playing');
  assert.equal(run(context, 'state.columns.length'), 7);
  assert.equal(run(context, 'state.columns.every(c => c.length === 5)'), true);
  assert.equal(run(context, 'state.stock.length'), 17);
  assert.equal(run(context, 'state.redeals'), 2);
  run(context, 'state.waste = [{ rank: 5, suit: 0 }];');
  assert.equal(run(context, "canPlay({ rank: 6, suit: 1 })"), true);
  assert.equal(run(context, "canPlay({ rank: 4, suit: 2 })"), true);
  assert.equal(run(context, "canPlay({ rank: 9, suit: 1 })"), false);
  run(context, 'state.score = 0; state.columns = [[{ rank: 8, suit: 0 }], [], [], [], [], [], [{ rank: 6, suit: 1 }]]; playColumn(6);');
  assert.equal(run(context, 'state.score'), 10);
  assert.equal(run(context, 'state.waste.length'), 2);
  run(context, 'state.columns[0] = [{ rank: 9, suit: 0 }]; playColumn(0);');
  assert.equal(run(context, 'state.score'), 10);
  run(context, 'state.stock = []; state.redeals = 1; state.waste = [{ rank: 4, suit: 0 }, { rank: 5, suit: 1 }]; drawCard();');
  assert.equal(run(context, 'state.redeals'), 0);
  assert.equal(run(context, 'state.stock.length'), 1);
  assert.equal(run(context, 'state.waste.length'), 1);
  run(context, "state.phase = 'playing'; state.stock = []; state.redeals = 0; state.waste = [{ rank: 9, suit: 0 }]; state.columns = [[{ rank: 2, suit: 1 }], [], [], [], [], [], []]; drawCard();");
  assert.equal(run(context, 'state.phase'), 'over');
  run(context, "init('medium'); state.stock = []; state.redeals = 0; state.waste = [{ rank: 5, suit: 0 }]; state.columns = [[], [], [], [], [], [], [{ rank: 6, suit: 1 }]]; playColumn(6);");
  assert.equal(run(context, 'state.phase'), 'won');
  assert.ok(run(context, 'state.score') >= 110);
  run(context, "init('hard')");
  assert.equal(run(context, 'state.redeals'), 0);
});


test('tempest rides the rim, blasts flippers and clears waves', () => {
  const { context } = makeHarness('tempest');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.enemies.length'), 8);
  assert.equal(run(context, 'state.lives'), 3);
  run(context, 'state.keys.right = true; update(0.25); state.keys.right = false;');
  assert.ok(run(context, 'state.player.pos') > 0.4);
  run(context, 'state.cooldown = 0; fire();');
  assert.equal(run(context, 'state.bullets.length'), 1);
  run(context, 'state.spikes = []; state.bullets = [{ angle: angleOf(0), r: 155 }]; state.enemies = [{ lane: 0, x: 150, speed: 0, type: "flipper", hp: 1, angle: laneAngle(0), phase: 0 }]; update(0.02);');
  assert.equal(run(context, 'state.enemies.filter(e => !e.dead).length'), 0);
  assert.ok(run(context, 'state.score') >= 100);
  run(context, 'init("medium"); state.invuln = 0; state.enemies = [{ lane: 0, x: 206, speed: 0, type: "flipper", hp: 1, angle: laneAngle(0), phase: 0 }]; update(0.02);');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'state.invuln = 0; state.spikes = [{ lane: 0, angle: laneAngle(0), hp: 1, alive: true }]; state.enemies = []; update(0.02);');
  assert.equal(run(context, 'state.lives'), 1);
  run(context, 'init("medium"); state.enemies = []; state.spikes = []; state.waveClearT = 0; update(0.02);');
  assert.ok(run(context, 'state.waveClearT') > 0);
  for (let i = 0; i < 20; i++) run(context, 'update(0.1);');
  assert.equal(run(context, 'state.wave'), 2);
  run(context, 'state.lives = 1; state.invuln = 0; state.enemies = [{ lane: 0, x: 206, speed: 0, type: "flipper", hp: 1, angle: laneAngle(0), phase: 0 }]; update(0.02);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.ok(run(context, 'localStorage.getItem("best-tempest")') !== null);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.enemySpeed'), 74);
});

test('home run derby reads pitches, swings and scores homers', () => {
  const { context } = makeHarness('home-run-derby');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.attempts'), 0);
  run(context, 'nextPitch();');
  assert.equal(run(context, 'state.pitch.active'), true);
  assert.ok(Math.abs(run(context, 'state.wind')) <= 1.0001);
  run(context, 'state.cfg.fence = 250; state.pitch.x = PLATE_X + 22; swing();');
  assert.equal(run(context, 'state.attempts'), 1);
  assert.equal(run(context, 'state.homers'), 1);
  assert.equal(run(context, 'state.result.good'), true);
  assert.ok(run(context, 'localStorage.getItem("best-home-run-derby")') !== null);
  run(context, 'state.attempts = 2; state.result = null; state.pitch = { active: true, x: PLATE_X - 44, y: 336, vx: -470, vy: 0, swung: false }; update(0.02);');
  assert.equal(run(context, 'state.attempts'), 3);
  assert.equal(run(context, 'state.result.text'), 'Strike!');
  run(context, 'state.attempts = 10; state.status = "playing"; nextAttempt();');
  assert.equal(run(context, 'state.status'), 'over');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.fence'), 430);
  assert.equal(run(context, 'state.cfg.pitchSpeed'), 545);
});


test('popeye catches hearts, climbs and punches Bluto', () => {
  const { context } = makeHarness('popeye');
  run(context, 'init("medium")');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.lives'), 3);
  assert.equal(run(context, 'state.heartsNeeded'), 6);
  assert.equal(run(context, 'state.player.floor'), 0);
  run(context, 'state.keys.right = true; update(0.2); state.keys.right = false;');
  assert.ok(run(context, 'state.player.x') > 300);
  run(context, 'state.heartsArr.push({ x: state.player.x, y: state.player.y - 22, vx: 0, vy: 0, spin: 0 }); update(0.016);');
  assert.equal(run(context, 'state.hearts'), 1);
  assert.equal(run(context, 'state.score'), 50);
  run(context, 'state.heartsArr.push({ x: 40, y: FLOORS[0] + 42, vx: 0, vy: 0, spin: 0 }); update(0.016);');
  assert.equal(run(context, 'state.heartsArr.length'), 0);
  run(context, 'state.player.x = 170; state.player.floor = 0; state.player.y = FLOORS[0] - 50; state.keys.up = true; update(0.016); state.keys.up = false;');
  assert.equal(run(context, 'state.player.mode'), 'climb');
  for (let i = 0; i < 20; i++) run(context, 'state.keys.up = true; update(0.05);');
  assert.equal(run(context, 'state.player.floor'), 1);
  run(context, 'state.power = 0; state.player.floor = 0; state.player.x = 300; state.player.y = FLOORS[0] - 50; state.spinach = { x: 300, floor: 0, y: FLOORS[0] - 24 }; update(0.016);');
  assert.ok(run(context, 'state.power') >= 4.9);
  run(context, 'state.bluto.floor = 0; state.bluto.mode = "walk"; state.bluto.x = state.player.x; state.bluto.y = FLOORS[0] - 58; state.bluto.stun = 0; update(0.016);');
  assert.ok(run(context, 'state.bluto.stun') > 2);
  assert.ok(run(context, 'state.score') >= 75);
  run(context, 'state.power = 0; state.invuln = 0; state.bluto.stun = 0; state.bluto.mode = "walk"; state.bluto.floor = 0; state.bluto.x = state.player.x; state.bluto.y = FLOORS[0] - 58; update(0.016);');
  assert.equal(run(context, 'state.lives'), 2);
  run(context, 'state.hearts = state.heartsNeeded - 1; state.heartsArr.push({ x: state.player.x, y: state.player.y - 22, vx: 0, vy: 0, spin: 0 }); update(0.016);');
  assert.equal(run(context, 'state.level'), 2);
  assert.equal(run(context, 'state.hearts'), 0);
  run(context, 'state.lives = 1; state.invuln = 0; state.power = 0; state.bluto.stun = 0; state.bluto.mode = "walk"; state.bluto.floor = state.player.floor; state.bluto.x = state.player.x; state.bluto.y = FLOORS[state.player.floor] - 58; state.player.mode = "walk"; update(0.016);');
  assert.equal(run(context, 'state.status'), 'over');
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cfg.blutoSpeed'), 138);
  assert.equal(run(context, 'state.heartsNeeded'), 7);
});

test('tri-peaks plays adjacent uncovered cards and re-deals', () => {
  const { context } = makeHarness('tri-peaks');
  run(context, 'init("medium")');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.peaks.length'), 28);
  assert.equal(run(context, 'state.stock.length'), 23);
  assert.equal(run(context, 'state.waste.length'), 1);
  assert.equal(run(context, 'state.redeals'), 2);
  const idx = run(context, '(() => { for (let i = 0; i < state.peaks.length; i++) if (isPlayable(state.peaks[i])) return i; return -1; })()');
  assert.ok(idx >= 0);
  assert.equal(run(context, `playCard(${idx})`), true);
  assert.equal(run(context, 'state.score'), 10);
  assert.equal(run(context, 'state.peaks.filter(p => p.alive).length'), 27);
  const covered = run(context, '(() => { for (let i = 0; i < state.peaks.length; i++) if (state.peaks[i].alive && isCovered(state.peaks[i])) return i; return -1; })()');
  assert.ok(covered >= 0);
  assert.equal(run(context, `playCard(${covered})`), false);
  run(context, 'state.waste = [{ rank: 1, suit: 0 }];');
  const wrong = run(context, '(() => { for (let i = 0; i < state.peaks.length; i++) { const p = state.peaks[i]; if (p.alive && !isCovered(p) && p.card.rank !== 2 && p.card.rank !== 13) return i; } return -1; })()');
  if (wrong >= 0) assert.equal(run(context, `playCard(${wrong})`), false);
  run(context, 'state.stock = [{ rank: 5, suit: 0 }, { rank: 6, suit: 0 }]; state.waste = [{ rank: 4, suit: 1 }]; drawStock(false);');
  assert.equal(run(context, 'state.stock.length'), 1);
  assert.equal(run(context, 'state.waste[state.waste.length - 1].rank'), 6);
  run(context, 'state.stock = []; state.waste = [{ rank: 3, suit: 1 }, { rank: 4, suit: 2 }]; state.redeals = 1; drawStock(false);');
  assert.equal(run(context, 'state.redeals'), 0);
  assert.equal(run(context, 'state.stock.length'), 1);
  assert.equal(run(context, 'state.waste.length'), 1);
  run(context, 'init("medium")');
  run(context, 'state.peaks.forEach((p, i) => { p.alive = i === 0; }); state.peaks[0].card = { rank: 5, suit: 0 }; state.waste = [{ rank: 6, suit: 0 }]; playCard(0);');
  assert.equal(run(context, 'state.status'), 'won');
  assert.ok(run(context, 'state.score') >= 60);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.redeals'), 1);
});


test('punch-out dodges, blocks and counters the champ', () => {
  const { context } = makeHarness('punch-out');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'fight');
  assert.equal(run(context, 'state.playerHP'), 100);
  assert.equal(run(context, 'state.cpuHP'), 100);
  run(context, 'dodge(-1); update(0.05);');
  assert.ok(run(context, 'state.player.offset') < -10);
  run(context, 'state.cpu.phase = "windup"; state.cpu.timer = 0; update(0.02);');
  assert.equal(run(context, 'state.stars'), 1);
  assert.equal(run(context, 'state.playerHP'), 100);
  run(context, 'setBlock(true); state.cpu.phase = "windup"; state.cpu.timer = 0; update(0.02);');
  assert.equal(run(context, 'state.playerHP'), 97);
  run(context, 'setBlock(false); state.player.stun = 0; state.cpu.phase = "windup"; state.cpu.timer = 0; update(0.02);');
  assert.equal(run(context, 'state.playerHP'), 85);
  run(context, 'state.player.stun = 0; state.cpu.phase = "recover"; state.player.punchCooldown = 0; playerPunch();');
  assert.equal(run(context, 'state.cpuHP'), 88);
  run(context, 'state.stars = 3; state.player.punchCooldown = 0; playerPunch();');
  assert.equal(run(context, 'state.cpuHP'), 68);
  assert.equal(run(context, 'state.stars'), 0);
  run(context, 'init("medium"); state.cpuHP = 10; state.cpu.phase = "recover"; state.player.punchCooldown = 0; playerPunch();');
  assert.equal(run(context, 'state.status'), 'between');
  assert.equal(run(context, 'state.round'), 2);
  run(context, 'state.status = "fight"; state.round = 3; state.cpuHP = 10; state.cpu.phase = "recover"; state.player.punchCooldown = 0; playerPunch();');
  assert.equal(run(context, 'state.status'), 'won');
  assert.ok(run(context, 'localStorage.getItem("best-punch-out")') !== null);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.cpuMaxHP'), 120);
});

test('cookie clicker bakes, buys upgrades and reaches the goal', () => {
  const { context } = makeHarness('cookie-clicker');
  run(context, "init('medium')");
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.cookies'), 0);
  run(context, 'clickCookie(); clickCookie();');
  assert.equal(run(context, 'state.cookies'), 2);
  run(context, 'state.cookies = 1000;');
  run(context, 'buy(0);');
  assert.equal(run(context, 'state.owned.finger'), 1);
  assert.equal(run(context, 'state.clickPower'), 2);
  assert.equal(run(context, 'state.cookies'), 975);
  run(context, 'buy(1); buy(1);');
  assert.equal(run(context, 'state.owned.cursor'), 2);
  assert.equal(run(context, 'state.cps'), 2);
  run(context, 'state.cookies = 0; tick(3);');
  assert.equal(run(context, 'state.cookies'), 6);
  run(context, 'state.golden.nextIn = 0; tick(0.1);');
  assert.equal(run(context, 'state.golden.active'), true);
  run(context, 'state.cookies = 0; collectGolden();');
  assert.ok(run(context, 'state.cookies') > 0);
  run(context, 'state.goal = 50; state.cookies = 49; clickCookie();');
  assert.equal(run(context, 'state.status'), 'won');
  assert.ok(run(context, 'localStorage.getItem("best-cookie-clicker")') !== null);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.goal'), 7000);
});

test('mahjong connect links matching tiles and spends hints', () => {
  const { context } = makeHarness('mahjong-connect');
  assert.equal(run(context, 'state.tiles.length'), 48);
  assert.equal(run(context, 'state.left'), 48);
  run(context, 'const pair = findAnyPair(); selectTile(pair[0]); selectTile(pair[1]);');
  assert.equal(run(context, 'state.left'), 46);
  assert.equal(run(context, 'state.score'), 10);
  run(context, 'hint();');
  assert.equal(run(context, 'state.hints'), 3);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.tiles.length'), 96);
  assert.equal(run(context, 'state.hints'), 2);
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

test('pizza maker builds matching orders, bakes for a bonus and ends the shift', () => {
  const { context } = makeHarness('pizza-maker');
  assert.equal(run(context, 'state.status'), 'cooking');
  assert.equal(run(context, 'state.order.toppings.length'), 2);
  assert.equal(run(context, 'state.placed.length'), 0);
  assert.equal(run(context, 'document.getElementById("bake-btn").disabled'), true);
  run(context, 'state.order.toppings.forEach((id) => addTopping(id));');
  assert.equal(run(context, 'state.placed.length'), 2);
  assert.equal(run(context, 'document.getElementById("bake-btn").disabled'), false);
  run(context, 'state.patience = 12; bake();');
  assert.equal(run(context, 'state.status'), 'baking');
  assert.equal(run(context, 'state.served'), 1);
  assert.equal(run(context, 'state.score'), 148);
  assert.ok(run(context, 'document.getElementById("message").textContent').includes('Perfect'));
  run(context, 'init("easy"); const wrong = TOPPINGS.find((t) => !state.order.toppings.includes(t.id)); addTopping(wrong.id); bake();');
  assert.equal(run(context, 'state.status'), 'baking');
  assert.equal(run(context, 'state.score'), 0);
  assert.ok(run(context, 'document.getElementById("message").textContent').includes('Not quite'));
  run(context, 'init("easy"); state.patience = 0.05; timeUp();');
  assert.equal(run(context, 'state.served'), 1);
  assert.ok(run(context, 'document.getElementById("message").textContent').includes('Too slow'));
  run(context, 'init("hard");');
  assert.equal(run(context, 'state.cfg.maxToppings'), 4);
  assert.equal(run(context, 'state.patienceMax'), 15);
  run(context, 'state.score = 640; state.correctOrders = 4; state.served = 5; finishGame();');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-pizza-maker")'), '640');
});

test('fireworks launches, bursts, builds combos and runs the grand finale', () => {
  const { context } = makeHarness('fireworks');
  assert.equal(run(context, 'state.status'), 'playing');
  assert.equal(run(context, 'state.time'), 45);
  assert.equal(run(context, 'state.stars.length'), 80);
  assert.ok(run(context, 'state.skyline.length') >= 10);
  run(context, 'launchAt(450, 200);');
  assert.equal(run(context, 'state.rockets.length'), 1);
  assert.equal(run(context, 'state.launched'), 1);
  assert.ok(run(context, 'state.rockets[0].vy') < 0);
  run(context, 'state.rockets[0].fuse = 0.01; update(0.02);');
  assert.equal(run(context, 'state.rockets.length'), 0);
  assert.equal(run(context, 'state.bursts'), 1);
  assert.ok(run(context, 'state.score') >= 20);
  assert.ok(run(context, 'state.particles.length') > 20);
  assert.ok(run(context, 'state.flash') > 0);
  run(context, 'state.time = 30; state.lastBurstAt = -10; explode(300, 180, PALETTES[0]); update(0.016); explode(500, 140, PALETTES[1]);');
  assert.equal(run(context, 'state.combo'), 2);
  assert.equal(run(context, 'state.bursts'), 3);
  assert.ok(run(context, 'state.score') > 50);
  run(context, 'state.time = 0.001; update(0.02);');
  assert.equal(run(context, 'state.status'), 'finale');
  run(context, 'update(4.5);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.ok(run(context, 'state.score') > 0);
  assert.equal(run(context, 'localStorage.getItem("best-fireworks")'), String(run(context, 'state.score')));
});

test('pocket fishing casts, hooks, reels and records the catch', () => {
  const { context } = makeHarness('pocket-fishing');
  assert.equal(run(context, 'state.status'), 'idle');
  run(context, 'castAt(430, 400); for (let i = 0; i < 40; i++) update(0.02);');
  assert.equal(run(context, 'state.status'), 'waiting');
  run(context, 'state.waitTimer = 0.01; for (let i = 0; i < 80; i++) update(0.02);');
  assert.equal(run(context, 'state.status'), 'bite');
  assert.ok(run(context, 'state.fish && state.fish.name.length') > 0);
  run(context, 'tapAction();');
  assert.equal(run(context, 'state.status'), 'reeling');
  run(context, 'for (let i = 0; i < 20 && state.status === "reeling"; i++) reelTap();');
  assert.equal(run(context, 'state.status'), 'caught');
  assert.ok(run(context, 'state.score') > 0);
  assert.equal(run(context, 'state.caught'), 1);
  run(context, 'for (let i = 0; i < 90; i++) update(0.02);');
  assert.equal(run(context, 'state.caught'), 1);
  run(context, 'state.time = 0.02; update(0.05);');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-pocket-fishing")'), String(run(context, 'state.score')));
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
  assert.equal(run(context, 'state.timeLeft'), 8);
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

test('spin wheel brakes, lands, doubles and detonates segments', () => {
  const { context } = makeHarness('spin-wheel');
  assert.equal(run(context, 'state.layout.length'), 12);
  assert.equal(run(context, 'state.spinsLeft'), 10);
  run(context, 'startSpin()');
  assert.equal(run(context, 'state.status'), 'spinning');
  run(context, 'stopSpin()');
  assert.equal(run(context, 'state.status'), 'braking');
  run(context, 'for (let i = 0; i < 500 && state.status === "braking"; i++) update(0.016);');
  assert.equal(run(context, 'state.status'), 'resolved');
  assert.equal(run(context, 'state.spinsLeft'), 9);
  run(context, 'init("easy")');
  run(context, '(() => { const i = state.layout.findIndex((s) => s.type === "bomb"); state.score = 500; state.angle = normalize(POINTER_ANGLE - (i * STEP + STEP / 2)); land(); })()');
  assert.equal(run(context, 'state.score'), 350);
  run(context, '(() => { const i = state.layout.findIndex((s) => s.type === "x2"); state.score = 300; state.angle = normalize(POINTER_ANGLE - (i * STEP + STEP / 2)); land(); })()');
  assert.equal(run(context, 'state.score'), 600);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.layout.filter((s) => s.type === "bomb").length'), 3);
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

test('pixel painter matches pixels and saves a perfect score', () => {
  const { context } = makeHarness('pixel-painter');
  assert.equal(run(context, 'state.target.length'), 16);
  assert.ok(run(context, 'state.target.flat().filter(Boolean).length') > 40);
  assert.equal(run(context, 'Math.round(state.accuracy)'), 0);
  run(context, '(() => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const k = state.target[y][x]; if (k) { state.selected = k; paintCell(y * 16 + x); return; } } })()');
  assert.ok(run(context, 'Math.round(state.accuracy)') > 0);
  run(context, '(() => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) state.grid[y][x] = state.target[y][x]; refreshAccuracy(); updateHud(); finish(); })()');
  assert.equal(run(context, 'Math.round(state.accuracy)'), 100);
  assert.ok(Number(run(context, 'localStorage.getItem("best-pixel-painter")')) >= 1100);
  run(context, 'init("hard")');
  assert.equal(run(context, 'cfg().mult'), 1.5);
  assert.equal(run(context, 'cfg().time'), 70);
});

test('drum kit copies beats, spends lives and saves the best score', () => {
  const { context } = makeHarness('drum-kit');
  assert.equal(run(context, 'PADS.length'), 6);
  assert.equal(run(context, 'state.status'), 'idle');
  run(context, 'start()');
  assert.equal(run(context, 'state.status'), 'listening');
  assert.equal(run(context, 'state.sequence.length'), 3);
  run(context, 'beginTurn()');
  assert.equal(run(context, 'state.status'), 'turn');
  for (const note of run(context, 'state.sequence.slice()')) run(context, 'tapPad(' + JSON.stringify(note) + ')');
  assert.equal(run(context, 'state.score'), 330);
  assert.equal(run(context, 'state.round'), 2);
  assert.equal(run(context, 'state.sequence.length'), 4);
  run(context, 'beginTurn()');
  const wrong = run(context, 'PADS.map(function (p) { return p.id; }).filter(function (id) { return id !== state.sequence[0]; })[0]');
  run(context, 'tapPad(' + JSON.stringify(wrong) + ')');
  assert.equal(run(context, 'state.lives'), 2);
  assert.equal(run(context, 'state.status'), 'listening');
  run(context, 'state.score = 900; state.lives = 1');
  run(context, 'beginTurn(); missTurn()');
  assert.equal(run(context, 'state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-drum-kit")'), '900');
});

test('hurdles builds speed, jumps and finishes with a saved score', () => {
  const { context } = makeHarness('hurdles');
  assert.equal(run(context, 'state.status'), 'idle');
  assert.equal(run(context, 'cfg().distance'), 60);
  assert.equal(run(context, 'state.hurdles.length'), 4);
  run(context, 'startRace()');
  assert.equal(run(context, 'state.status'), 'running');
  run(context, 'pressStep("L"); pressStep("R")');
  assert.ok(run(context, 'state.speed') > run(context, '0'));
  run(context, 'jump()');
  assert.equal(run(context, 'state.vy'), 5);
  run(context, 'update(0.05)');
  assert.ok(run(context, 'state.y') > 0.1);
  run(context, 'state.dist = state.hurdles[0].x - 0.5; state.speed = 8; state.y = 0; state.vy = 0; update(0.2)');
  assert.equal(run(context, 'state.stumbles'), 1);
  run(context, 'state.dist = cfg().distance - 0.2; state.speed = 9; state.time = 7.5; update(0.1)');
  assert.equal(run(context, 'state.status'), 'finished');
  assert.ok(Number(run(context, 'localStorage.getItem("best-hurdles")')) >= 100);
  run(context, 'init("hard")');
  assert.equal(run(context, 'cfg().distance'), 100);
  assert.equal(run(context, 'state.hurdles.length'), 6);
});


test('fish tank spawns hungry fish, feeds them and clears rounds', () => {
  const { context } = makeHarness('fish-tank');
  assert.equal(run(context, 'state.status'), 'running');
  assert.equal(run(context, 'state.fish.length'), 3);
  assert.equal(run(context, 'state.mealsTotal'), 6);
  run(context, 'state.lastDrop = -1000000; dropPellet(400, 300)');
  assert.equal(run(context, 'state.pellets.length'), 1);
  run(context, 'eatPellet(state.fish[0], state.pellets[0])');
  assert.equal(run(context, 'state.score'), 50);
  assert.equal(run(context, 'state.mealsDone'), 1);
  run(context, 'state.fish[0].mealsLeft = 1; state.lastDrop = -1000000; dropPellet(300, 260)');
  run(context, 'eatPellet(state.fish[0], state.pellets[0])');
  assert.equal(run(context, 'state.score'), 200);
  run(context, 'state.fish[0].mealsLeft = 1; state.mealsDone = state.mealsTotal - 1; state.lastDrop = -1000000; dropPellet(350, 300)');
  run(context, 'eatPellet(state.fish[0], state.pellets[0])');
  assert.equal(run(context, 'state.status'), 'roundClear');
  assert.ok(run(context, 'state.score') >= 500);
  run(context, 'finish()');
  assert.equal(run(context, 'state.status'), 'over');
  assert.ok(Number(run(context, 'localStorage.getItem("best-fish-tank")')) > 0);
  run(context, 'init("hard")');
  assert.equal(run(context, 'state.fish.length'), 4);
  assert.equal(run(context, 'state.mealsTotal'), 12);
  assert.equal(run(context, 'state.timeLeft'), 50);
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

test('president deals a full table and scores a finished match', () => {
  const { context } = makeHarness('president');
  const access = (expr) => run(context, `window.__pr.${expr}`);
  assert.equal(access('state.status'), 'playing');
  assert.equal(access('state.hands[0].length'), 13);
  assert.equal(access('state.hands.reduce(function (n, h) { return n + h.length; }, 0)'), 52);
  const leader = access('state.turn');
  assert.ok(run(context, `window.__pr.state.hands[${leader}].some(function (c) { return c.r === 0 && c.s === 3; })`));
  run(context, `(function () {
    var s = window.__pr.state;
    s.turn = 0; s.lastPlay = null; s.passes = 0;
    s.selected = [s.hands[0][0].id];
    window.__pr.playSelected();
  })()`);
  assert.equal(access('state.hands[0].length'), 12);
  assert.equal(access('state.lastPlay.by'), 0);
  assert.equal(access('state.turn'), 1);
  run(context, `(function () {
    var s = window.__pr.state;
    s.hands[1] = [{ id: 'x1', r: 4, s: 0 }];
    s.lastPlay = { rank: 5, count: 1, by: 0 };
    s.turn = 1; s.passes = 0;
    window.__pr.botTurn();
  })()`);
  assert.equal(access('state.hands[1].length'), 1);
  run(context, `(function () {
    var s = window.__pr.state;
    s.finishOrder = [0, 1, 2];
    s.hands[0] = []; s.hands[1] = []; s.hands[2] = [];
    s.hands[3] = [{ id: 'z', r: 7, s: 0 }];
    s.score = 0;
    window.__pr.finishGame();
  })()`);
  assert.equal(access('state.status'), 'over');
  assert.equal(access('state.score'), 600);
  assert.equal(run(context, 'localStorage.getItem("best-president")'), '600');
});

test('pickleball rallies, scores points and finishes a match', () => {
  const { context } = makeHarness('pickleball');
  assert.equal(run(context, 'window.__pb.state.status'), 'playing');
  assert.equal(run(context, 'window.__pb.state.score[0]'), 0);
  assert.equal(run(context, 'window.__pb.state.score[1]'), 0);
  assert.ok(run(context, 'window.__pb.state.ball.vx') > 0);
  const startX = run(context, 'window.__pb.state.ball.x');
  run(context, 'window.__pb.update(0.05)');
  assert.ok(run(context, 'window.__pb.state.ball.x') > startX);
  run(context, `(function () {
    var s = window.__pb.state;
    s.ball = { x: 118, y: s.playerY, vx: -320, vy: 0 };
    window.__pb.update(0.016);
  })()`);
  assert.ok(run(context, 'window.__pb.state.ball.vx') > 0);
  assert.equal(run(context, 'window.__pb.state.rally'), 1);
  run(context, `(function () {
    var s = window.__pb.state;
    s.score = [0, 0]; s.status = 'playing';
    s.ball = { x: 895, y: 220, vx: 320, vy: 0 };
    window.__pb.update(0.016);
  })()`);
  assert.equal(run(context, 'window.__pb.state.score[0]'), 1);
  assert.equal(run(context, 'window.__pb.state.score[1]'), 0);
  assert.equal(run(context, 'window.__pb.state.status'), 'point');
  run(context, `(function () {
    var s = window.__pb.state;
    s.score = [6, 0]; s.status = 'playing';
    s.ball = { x: 895, y: 220, vx: 320, vy: 0 };
    window.__pb.update(0.016);
  })()`);
  assert.equal(run(context, 'window.__pb.state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-pickleball")'), '1020');
  run(context, 'window.__pb.init("hard")');
  assert.equal(run(context, 'window.__pb.state.cfg.aiSpeed'), 430);
  assert.equal(run(context, 'Math.abs(window.__pb.state.ball.vx)'), 380);
});

test('bocce rolls, scores closest ball and saves the best match', () => {
  const { context } = makeHarness('bocce');
  const bc = (expr) => run(context, `window.__bc.${expr}`);
  assert.equal(bc('state.status'), 'aim');
  assert.equal(bc('state.round'), 1);
  assert.equal(bc('state.balls.length'), 0);
  assert.ok(bc('state.jack.x') >= 230 && bc('state.jack.x') <= 780);
  assert.ok(bc('state.jack.y') >= 130 && bc('state.jack.y') <= 320);
  run(context, `(function () {
    var s = window.__bc.state;
    s.dragging = true;
    s.dragStart = { x: 450, y: 150 };
    s.dragEnd = { x: 450, y: 450 };
    window.__bc.release();
  })()`);
  assert.equal(bc('state.balls.length'), 1);
  assert.equal(bc('state.throwIndex'), 1);
  assert.equal(bc('state.status'), 'rolling');
  assert.ok(bc('state.balls[0].vy') < 0);
  for (let i = 0; i < 400; i++) bc('update(0.05)');
  assert.equal(bc('state.balls[0].stopped'), true);
  assert.equal(bc('state.status'), 'aim');
  run(context, `(function () {
    var s = window.__bc.state;
    s.jack = { x: 450, y: 250 };
    s.balls = [
      { x: 450, y: 262, owner: 0, stopped: true },
      { x: 450, y: 330, owner: 0, stopped: true },
      { x: 450, y: 312, owner: 1, stopped: true },
      { x: 450, y: 440, owner: 1, stopped: true }
    ];
    s.score = [0, 0]; s.roundWins = 0; s.round = 1; s.status = 'bot';
    window.__bc.scoreRound();
  })()`);
  assert.equal(bc('state.score[0]'), 1);
  assert.equal(bc('state.score[1]'), 0);
  assert.equal(bc('state.roundWins'), 1);
  assert.equal(bc('state.status'), 'roundEnd');
  run(context, `(function () {
    var s = window.__bc.state;
    s.score = [5, 1]; s.roundWins = 2; s.round = 3; s.status = 'bot';
    window.__bc.finish();
  })()`);
  assert.equal(bc('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-bocce")'), '800');
  run(context, 'window.__bc.init("hard")');
  assert.equal(bc('state.cfg.botErr'), 26);
  assert.equal(bc('state.cfg.mult'), 1.35);
  assert.equal(bc('state.round'), 1);
  assert.equal(bc('state.balls.length'), 0);
  run(context, 'window.__bc.newGame("easy")');
  run(context, `(function () { var s = window.__bc.state; s.status = 'bot'; s.balls = []; window.__bc.botThrow(); })()`);
  assert.equal(bc('state.balls.filter(function (b) { return b.owner === 1; }).length'), 1);
  assert.ok(bc('state.botAnim'));
  for (let i = 0; i < 120; i++) bc('botStep(0.1)');
  assert.equal(bc('state.balls[0].stopped'), true);
  assert.equal(bc('state.botAnim'), null);
});

test('marbles flicks the shooter, clears the ring and saves the best score', () => {
  const { context } = makeHarness('marbles');
  const mb = (expr) => run(context, `window.__mb.${expr}`);
  const call = (expr) => run(context, `(function () { var s = window.__mb.state; ${expr} })()`);
  assert.equal(mb('state.status'), 'aim');
  assert.equal(mb('state.shotsLeft'), 8);
  assert.equal(mb('state.marbles.length'), 9);
  assert.equal(mb('state.wave'), 1);
  assert.equal(mb('state.score'), 0);
  assert.equal(mb('state.shooter.x'), 450);
  assert.equal(mb('state.shooter.y'), 505);
  assert.equal(mb('state.marbles.filter(function (m) { return m.gold; }).length'), 1);
  assert.equal(mb('flick(0, -1000)'), true);
  assert.equal(mb('state.shotsLeft'), 7);
  assert.equal(mb('state.status'), 'rolling');
  assert.ok(mb('state.shooter.vy') < 0);
  for (let i = 0; i < 500; i++) mb('update(0.05)');
  assert.equal(mb('state.status'), 'aim');
  assert.equal(mb('state.shooter.y'), 505);
  call(`s.marbles = [{ x: window.__mb.CX + window.__mb.RING_R + 40, y: window.__mb.CY, vx: 0, vy: 0, r: 13, color: '#5aa9ff', gold: false, alive: true }]; s.score = 0; window.__mb.checkRingOut();`);
  assert.equal(mb('state.score'), 100);
  assert.equal(mb('state.marbles.length'), 0);
  call(`s.marbles = [{ x: window.__mb.CX - window.__mb.RING_R - 40, y: window.__mb.CY, vx: 0, vy: 0, r: 13, color: '#ffd166', gold: true, alive: true }]; s.score = 0; window.__mb.checkRingOut();`);
  assert.equal(mb('state.score'), 250);
  call(`s.marbles = []; s.shotsLeft = 5; s.score = 0; s.wave = 1; s.status = 'rolling'; window.__mb.settle();`);
  assert.equal(mb('state.score'), 300);
  assert.equal(mb('state.wave'), 2);
  assert.equal(mb('state.marbles.length'), 11);
  assert.equal(mb('state.status'), 'aim');
  call(`s.marbles = [{ x: 450, y: 290, vx: 0, vy: 0, r: 13, color: '#5aa9ff', gold: false, alive: true }]; s.score = 500; s.shotsLeft = 0; s.status = 'aim'; window.__mb.settle();`);
  assert.equal(mb('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-marbles")'), '500');
  call(`window.__mb.init('hard');`);
  assert.equal(mb('state.cfg.marbles'), 13);
  assert.equal(mb('state.cfg.shots'), 7);
  assert.equal(mb('state.marbles.length'), 13);
  assert.equal(mb('state.shotsLeft'), 7);
  assert.equal(mb('state.marbles.filter(function (m) { return m.gold; }).length'), 2);
});


test('croquet whacks through hoops, finishes rounds and saves the best score', () => {
  const { context } = makeHarness('croquet');
  const cq = (expr) => run(context, `window.__cq.${expr}`);
  assert.equal(cq('state.status'), 'aim');
  assert.equal(cq('state.round'), 1);
  assert.equal(cq('state.gates.length'), 4);
  assert.equal(cq('state.gates.every(function (g) { return !g.passed; })'), true);
  assert.equal(cq('dist(window.__cq.state.ball, window.__cq.TEE)'), 0);
  run(context, `(function () {
    var s = window.__cq.state;
    s.dragging = true;
    s.dragStart = { x: 450, y: 300 };
    s.dragEnd = { x: 450, y: 450 };
    window.__cq.release();
  })()`);
  assert.equal(cq('state.status'), 'rolling');
  assert.equal(cq('state.strokes'), 1);
  assert.ok(cq('state.ball.vy') < 0, 'a downward slingshot must launch the ball up the lawn');
  run(context, `(function () {
    var s = window.__cq.state;
    var gate = s.gates[0];
    s.ball.x = gate.x;
    window.__cq.crossPassGates({ x: gate.x, y: gate.y - 30 });
  })()`);
  assert.equal(cq('state.gates[0].passed'), true);
  assert.equal(cq('state.gateIndex'), 1);
  run(context, `(function () {
    var s = window.__cq.state;
    s.gates.forEach(function (g) { g.passed = true; });
    s.roundStrokes = 0;
    s.score = 0;
    window.__cq.finishRound(true);
  })()`);
  assert.equal(cq('state.status'), 'roundEnd');
  assert.equal(cq('state.score'), 800);
  run(context, `(function () {
    var s = window.__cq.state;
    s.score = 2500;
    window.__cq.finish();
  })()`);
  assert.equal(cq('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-croquet")'), '2500');
});

test('garden grows flowers, fills order and saves the best garden', () => {
  const { context } = makeHarness('garden');
  const gd = (expr) => run(context, `window.__gd.${expr}`);
  assert.equal(gd('state.status'), 'running');
  assert.equal(gd('state.plots.length'), 12);
  assert.equal(gd('state.orders.length'), 3);
  run(context, `window.__gd.selectTool('tulip')`);
  gd('plantAt(0)');
  assert.equal(gd('state.plots[0].type'), 'tulip');
  for (let i = 0; i < 4; i++) gd('waterAt(0)');
  assert.equal(gd('state.plots[0].bloomed'), true);
  gd('harvestAt(0)');
  assert.equal(gd('state.inventory.tulip'), 1);
  assert.ok(gd('state.score') >= 10);
  run(context, `(function () {
    var s = window.__gd.state;
    s.orders = [{ id: 1, type: 'tulip', qty: 1, done: false, bump: false }];
    s.inventory = { tulip: 1, sunflower: 0, daisy: 0 };
    s.score = 0;
    s.delivered = 0;
    window.__gd.checkOrders();
  })()`);
  assert.equal(gd('state.orders[0].done'), true);
  assert.equal(gd('state.delivered'), 1);
  assert.ok(gd('state.score') >= 140);
  run(context, `(function () { var s = window.__gd.state; s.score = 2000; window.__gd.finish(); })()`);
  assert.equal(gd('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-garden")'), '2000');
});

test('bejeweled swaps gems, resolves matches and saves the best score', () => {
  const { context } = makeHarness('bejeweled');
  const bj = (expr) => run(context, `window.__bj.${expr}`);
  const fill = (rows) => run(context, `(function () {
    var s = window.__bj.state;
    s.board = [];
    for (var i = 0; i < 64; i++) s.board.push(i % 6);
    var rows = ${JSON.stringify(rows)};
    for (var key in rows) s.board[Number(key)] = rows[key];
    s.score = 0;
    s.gemsCleared = 0;
    s.busy = false;
    s.status = 'playing';
  })()`);
  assert.equal(bj('state.status'), 'playing');
  assert.equal(bj('state.board.length'), 64);
  assert.equal(bj('findMatches().size'), 0);
  assert.equal(bj('hasPossibleMove()'), true);
  fill({ 40: 1, 41: 1, 42: 2, 43: 1 });
  assert.equal(bj('findMatches().size'), 0);
  assert.equal(bj('trySwap(42, 43)'), true);
  assert.ok(bj('state.score') > 0);
  assert.ok(bj('state.gemsCleared') >= 3);
  assert.equal(bj('state.board.length'), 64);
  fill({});
  assert.equal(bj('trySwap(0, 1)'), false);
  assert.equal(bj('state.score'), 0);
  run(context, `(function () { var s = window.__bj.state; s.score = 1000; window.__bj.finish(); })()`);
  assert.equal(bj('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-bejeweled")'), '1000');
});

test('sandbox drops sand, flows water, holds stone and saves the best score', () => {
  const { context } = makeHarness('sandbox');
  const sb = (expr) => run(context, `window.__sb.${expr}`);
  const count = (type) => run(context, `(function () {
    var s = window.__sb.state;
    var n = 0;
    for (var i = 0; i < s.cells.length; i++) if (s.cells[i] === window.__sb.${type}) n += 1;
    return n;
  })()`);
  assert.equal(sb('state.status'), 'running');
  assert.equal(sb('state.cells.length > 0'), true);
  sb('clearBoard()');
  assert.equal(count('SAND'), 0);
  sb('setMaterial(window.__sb.SAND)');
  sb('placeAt(90, 30)');
  assert.ok(count('SAND') > 0);
  assert.ok(sb('state.score') > 0);
  sb('clearBoard()');
  run(context, `(function () { var s = window.__sb.state; s.material = window.__sb.SAND; s.cells[5 * window.__sb.COLS + 50] = window.__sb.SAND; })()`);
  sb('step()');
  assert.equal(run(context, 'window.__sb.state.cells[6 * window.__sb.COLS + 50]'), 1);
  sb('clearBoard()');
  run(context, `(function () { var s = window.__sb.state; s.cells[10 * window.__sb.COLS + 20] = window.__sb.WATER; window.__sb.step(); })()`);
  assert.equal(count('WATER') >= 1, true);
  sb('clearBoard()');
  sb('setMaterial(window.__sb.STONE)');
  sb('placeAt(60, 60)');
  const stoneBefore = count('STONE');
  sb('step()');
  assert.equal(count('STONE'), stoneBefore);
  sb('setMaterial(window.__sb.ERASER)');
  sb('placeAt(60, 60)');
  assert.equal(count('STONE'), 0);
  run(context, `(function () { var s = window.__sb.state; s.score = 1000; s.status = 'running'; window.__sb.finish(); })()`);
  assert.equal(sb('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-sandbox")'), '1000');
});


test('knife-hit throws knives, clears levels and saves the best score', () => {
  const { context } = makeHarness('knife-hit');
  const kh = (expr) => run(context, `window.__kh.${expr}`);
  assert.equal(kh('state.status'), 'playing');
  assert.equal(kh('state.level'), 1);
  assert.equal(kh('state.goal'), 7);
  assert.equal(kh('state.stuck'), 0);
  assert.equal(kh('state.hearts'), 3);
  kh('throwKnife()');
  assert.ok(kh('state.flying') !== null, 'throwing should launch a knife');
  for (let i = 0; i < 15; i++) kh('update(0.03)');
  assert.equal(kh('state.flying'), null);
  assert.equal(kh('state.stuck'), 1);
  assert.equal(kh('state.score'), 25);
  run(context, `(function () {
    var s = window.__kh.state;
    s.knives = [{ a: 0 }];
    s.hearts = 3;
    s.msg = '';
  })()`);
  kh('landKnife(0.1)');
  assert.equal(kh('state.hearts'), 2);
  assert.ok(String(kh('state.msg')).indexOf('Clang') >= 0, 'landing on a stuck knife should clang');
  run(context, `(function () {
    var s = window.__kh.state;
    s.stuck = s.goal - 1;
    s.knives = [];
    s.hearts = 3;
  })()`);
  kh('landKnife(0)');
  assert.equal(kh('state.level'), 2);
  assert.equal(kh('state.goal'), 8);
  assert.equal(kh('state.stuck'), 0);
  assert.equal(kh('state.knives.length'), 0);
  assert.ok(kh('state.score') >= 100, 'clearing a level should add a big bonus');
  assert.ok(Math.abs(Number(kh('state.log.speed')) - 1.8) < 0.001, 'the log should spin faster on level 2');
  run(context, `window.__kh.state.score = 3000`);
  kh('finish()');
  assert.equal(kh('state.status'), 'over');
  assert.equal(context.localStorage.getItem('best-knife-hit'), '3000');
});

test('surfing jumps obstacles, collects shells and saves the best score', () => {
  const { context } = makeHarness('surfing');
  const sf = (expr) => run(context, `window.__sf.${expr}`);
  assert.equal(sf('state.status'), 'playing');
  assert.equal(sf('state.hearts'), 3);
  assert.equal(sf('state.onGround'), true);
  sf('jump()');
  assert.equal(sf('state.onGround'), false);
  assert.equal(sf('state.jumpV'), 640);
  for (let i = 0; i < 30; i++) sf('update(0.05)');
  assert.equal(sf('state.onGround'), true);
  assert.equal(sf('state.jumpY'), 0);
  run(context, `(function () {
    var s = window.__sf.state;
    s.obstacles = [{ x: 268, y: 386, w: 84, h: 22, kind: 'log' }];
    s.collectibles = [];
    s.jumpY = 0;
    s.invuln = 0;
    s.spawnTimer = 999;
    s.shellTimer = 999;
  })()`);
  sf('update(0.016)');
  assert.equal(sf('state.hearts'), 2);
  assert.ok(sf('state.invuln') > 0, 'a hit should grant brief invulnerability');
  run(context, `(function () {
    var s = window.__sf.state;
    s.obstacles = [];
    s.collectibles = [{ x: 268, bob: 0 }];
    s.jumpY = 0;
    s.invuln = 0;
    s.shells = 0;
    s.distance = 1000;
    s.score = 0;
    s.spawnTimer = 999;
    s.shellTimer = 999;
  })()`);
  sf('update(0.016)');
  assert.equal(sf('state.shells'), 1);
  assert.equal(sf('state.score'), 100);
  run(context, `window.__sf.state.score = 3000`);
  sf('finish()');
  assert.equal(sf('state.status'), 'over');
  assert.equal(context.localStorage.getItem('best-surfing'), '3000');
});


test('flappy-bee flaps through gaps, grabs honey and saves the best score', () => {
  const { context } = makeHarness('flappy-bee');
  const fb = (expr) => run(context, `window.__fb.${expr}`);
  assert.equal(fb('state.status'), 'playing');
  assert.equal(fb('state.lives'), 3);
  assert.equal(fb('state.started'), false);
  assert.equal(fb('state.pipes.length'), 1);
  fb('flap()');
  assert.equal(fb('state.started'), true);
  assert.equal(fb('state.bee.vy'), -430);
  run(context, `(function () { var s = window.__fb.state; s.started = true; s.bee.vy = 0; })()`);
  const y0 = fb('state.bee.y');
  fb('update(0.05)');
  assert.ok(fb('state.bee.vy') > 0, 'gravity should pull the bee down');
  assert.ok(fb('state.bee.y') > y0, 'the bee should fall');
  run(context, `(function () {
    var s = window.__fb.state;
    s.started = true;
    s.pipes = [{ x: s.bee.x - 200, center: 300, gap: 200, scored: false, passed: false }];
    s.honey = [];
    s.spawnTimer = 999;
    s.score = 0;
    s.pipesCleared = 0;
  })()`);
  fb('update(0.016)');
  assert.equal(fb('state.pipesCleared'), 1);
  assert.equal(fb('state.score'), 50);
  run(context, `(function () {
    var s = window.__fb.state;
    s.pipes = [];
    s.honey = [{ x: s.bee.x, y: s.bee.y, taken: false, bob: 0 }];
    s.spawnTimer = 999;
    s.score = 0;
    s.honeyCollected = 0;
  })()`);
  fb('update(0.016)');
  assert.equal(fb('state.honeyCollected'), 1);
  assert.equal(fb('state.score'), 25);
  run(context, `(function () {
    var s = window.__fb.state;
    s.started = true;
    s.pipes = [{ x: 220, center: 430, gap: 100, scored: true, passed: true }];
    s.honey = [];
    s.spawnTimer = 999;
    s.invuln = 0;
    s.bee.y = 150;
    s.bee.vy = 0;
    s.lives = 3;
  })()`);
  fb('update(0.016)');
  assert.equal(fb('state.lives'), 2);
  assert.ok(fb('state.invuln') > 0, 'a hit should grant invulnerability');
  run(context, `window.__fb.state.score = 2400`);
  fb('finish()');
  assert.equal(fb('state.status'), 'over');
  assert.equal(context.localStorage.getItem('best-flappy-bee'), '2400');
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


test('axe-throwing sends axes at the board and saves the best score', () => {
  const { context } = makeHarness('axe-throwing');
  const ax = (expr) => run(context, `window.__ax.${expr}`);
  assert.equal(ax('state.status'), 'aim');
  assert.equal(ax('state.round'), 1);
  assert.equal(ax('state.axesLeft'), 5);
  ax('aimAt(123, 200)');
  assert.equal(ax('state.aim.x'), 123);
  assert.equal(ax('throwNow()'), true);
  assert.equal(ax('state.status'), 'flying');
  assert.equal(ax('state.axesLeft'), 4);
  ax('resolveImpact()');
  const centerX = ax('boardCenter().x');
  const centerY = ax('boardCenter().y');
  run(context, `window.__ax.state.wind = 0`);
  ax('aimAt(' + centerX + ', ' + centerY + ')');
  ax('throwNow()');
  ax('resolveImpact()');
  assert.equal(ax('state.score'), 120);
  assert.equal(ax('state.hits'), 1);
  assert.equal(ax('state.status'), 'aim');
  run(context, `(function () {
    var s = window.__ax.state;
    s.axesLeft = 1;
    s.wind = 0;
  })()`);
  const c2x = ax('boardCenter().x');
  const c2y = ax('boardCenter().y');
  ax('aimAt(' + c2x + ', ' + c2y + ')');
  ax('throwNow()');
  ax('resolveImpact()');
  assert.equal(ax('state.status'), 'roundEnd');
  ax('update(1.35)');
  assert.equal(ax('state.round'), 2);
  assert.equal(ax('state.axesLeft'), 5);
  run(context, `(function () {
    var s = window.__ax.state;
    s.round = 3;
    s.axesLeft = 0;
    s.status = 'roundEnd';
    s.roundTimer = 0.01;
    s.score = 1800;
  })()`);
  ax('update(0.05)');
  assert.equal(ax('state.status'), 'over');
  assert.equal(context.localStorage.getItem('best-axe-throwing'), '1800');
});

test('ice-cream-stacker builds the customer order and serves it', () => {
  const { context } = makeHarness('ice-cream-stacker');
  const ic = (expr) => run(context, `window.__ic.${expr}`);
  assert.equal(ic('state.status'), 'running');
  assert.equal(ic('state.timeLeft'), 90);
  assert.equal(ic('state.order.scoops.length'), 2);
  assert.equal(ic('state.order.toppings.length'), 1);
  ic('serve()');
  assert.equal(ic('state.timeLeft'), 85);
  assert.equal(ic('state.combo'), 0);
  assert.equal(ic('state.served'), 0);
  const order = JSON.parse(JSON.stringify(ic('state.order')));
  order.scoops.forEach((id) => ic('addScoop("' + id + '")'));
  order.toppings.forEach((id) => ic('addTopping("' + id + '")'));
  ic('serve()');
  assert.equal(ic('state.served'), 1);
  assert.equal(ic('state.combo'), 1);
  assert.equal(ic('state.score'), 145);
  assert.equal(ic('state.order.scoops.length'), 2);
  run(context, `(function () {
    var s = window.__ic.state;
    s.score = 2000;
    s.timeLeft = 0.01;
  })()`);
  ic('update(0.05)');
  assert.equal(ic('state.status'), 'over');
  assert.equal(context.localStorage.getItem('best-ice-cream-stacker'), '2000');
});

test('skydiving steers through rings and lands with a bonus', () => {
  const { context } = makeHarness('skydiving');
  const sd = (expr) => run(context, `window.__sd.${expr}`);
  assert.equal(sd('state.status'), 'jumping');
  assert.equal(sd('state.jump'), 1);
  assert.equal(sd('state.rings.length'), 8);
  assert.equal(sd('state.alt'), 4000);
  sd('steerTo(10)');
  assert.equal(sd('state.targetX'), 70);
  run(context, 'window.__sd.passRing(window.__sd.state.rings[0])');
  assert.equal(sd('state.score'), 100);
  assert.equal(sd('state.ringsPassed'), 1);
  run(context, `(function () {
    var s = window.__sd.state;
    s.playerX = 450;
    window.__sd.land();
  })()`);
  assert.equal(sd('state.status'), 'landed');
  assert.equal(sd('state.score'), 380);
  sd('update(2)');
  assert.equal(sd('state.jump'), 2);
  run(context, 'window.__sd.state.score = 1400');
  sd('finish()');
  assert.equal(sd('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-skydiving")'), '1400');
  run(context, 'window.__sd.newGame("hard")');
  assert.equal(sd('state.cfg.rings'), 12);
  assert.equal(sd('state.cfg.zoneR'), 82);
});

test('strongman times the meter, rings the bell and finishes', () => {
  const { context } = makeHarness('strongman');
  const sm = (expr) => run(context, `window.__sm.${expr}`);
  assert.equal(sm('state.status'), 'ready');
  assert.equal(sm('state.swingsLeft'), 5);
  run(context, `(function () {
    window.__sm.state.power = 0.5;
    window.__sm.strike();
    window.__sm.update(0.25);
  })()`);
  assert.equal(sm('state.score'), 500);
  run(context, `(function () {
    var s = window.__sm.state;
    s.status = 'ready';
    s.power = 0.9;
    window.__sm.strike();
    window.__sm.update(0.25);
  })()`);
  assert.equal(sm('state.bells'), 1);
  assert.equal(sm('state.score'), 1900);
  run(context, 'window.__sm.update(0.6)');
  assert.equal(sm('state.status'), 'settle');
  run(context, 'window.__sm.update(1.3)');
  assert.equal(sm('state.swingsLeft'), 4);
  run(context, 'window.__sm.state.score = 2600');
  run(context, 'window.__sm.finish()');
  assert.equal(sm('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-strongman")'), '2600');
  run(context, 'window.__sm.newGame("hard")');
  assert.equal(sm('state.cfg.meterSpeed'), 1.3);
});

test('snowboard slalom carves gates, takes penalties and finishes', () => {
  const { context } = makeHarness('snowboard-slalom');
  const sb = (expr) => run(context, `window.__sb.${expr}`);
  assert.equal(sb('state.status'), 'riding');
  assert.equal(sb('state.gates.length'), 11);
  assert.ok(sb('state.speed') > 0);
  sb('steerTo(10)');
  assert.equal(sb('state.targetX'), 96);
  run(context, 'window.__sb.passGate(window.__sb.state.gates[0])');
  assert.equal(sb('state.gatesPassed'), 1);
  assert.equal(sb('state.score'), 100);
  run(context, `(function () {
    var s = window.__sb.state;
    var g = s.gates[2];
    s.distance = g.z - 4;
    s.playerX = g.x + g.gap;
    g.passed = false; g.missed = false;
    window.__sb.update(0.05);
  })()`);
  assert.equal(sb('state.gates[2].missed'), true);
  assert.equal(sb('state.gatesMissed'), 1);
  run(context, `(function () {
    window.__sb.state.distance = 790;
    window.__sb.update(0.5);
  })()`);
  assert.equal(sb('state.status'), 'over');
  assert.ok(Number(run(context, 'localStorage.getItem("best-snowboard-slalom")')) > 0);
  run(context, 'window.__sb.newGame("hard")');
  assert.equal(sb('state.cfg.gates'), 18);
  assert.equal(sb('state.cfg.runTime'), 52);
});

test('pancake catcher slides the pan, combos and loses lives', () => {
  const { context } = makeHarness('pancake-catcher');
  const pc = (expr) => run(context, `window.__pc.${expr}`);
  assert.equal(pc('state.status'), 'playing');
  assert.equal(pc('state.lives'), 3);
  assert.equal(pc('state.timeLeft'), 60);
  pc('steerTo(0)');
  assert.equal(pc('state.targetX'), 125);
  run(context, `(function () {
    var s = window.__pc.state;
    s.items = []; s.combo = 0; s.caught = 0; s.score = 0;
    s.items.push({ kind: 'pancake', x: 450, y: 432, vy: 200, spin: 0, angle: 0, r: 28, wobble: 0, caught: false });
    window.__pc.update(0.05);
  })()`);
  assert.equal(pc('state.caught'), 1);
  assert.equal(pc('state.combo'), 1);
  assert.equal(pc('state.score'), 60);
  run(context, `(function () {
    var s = window.__pc.state;
    s.items.push({ kind: 'burnt', x: 450, y: 432, vy: 200, spin: 0, angle: 0, r: 28, wobble: 0, caught: false });
    window.__pc.update(0.05);
  })()`);
  assert.equal(pc('state.lives'), 2);
  assert.equal(pc('state.combo'), 0);
  run(context, 'window.__pc.state.score = 1700; window.__pc.finish();');
  assert.equal(pc('state.status'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-pancake-catcher")'), '1700');
  run(context, 'window.__pc.newGame("hard")');
  assert.equal(pc('state.cfg.fall'), 240);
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

test('crane grabber: claws grab plush and deliver to the chute', () => {
  const { context } = makeHarness('crane-grabber');
  const cg = (expr) => run(context, '(function(){var s=window.__cg.state,g=window.__cg;' + expr + '})()');
  assert.equal(cg('return s.status;'), 'playing');
  assert.equal(cg('return s.phase;'), 'aim');
  assert.equal(cg('return s.prizes.length;'), 14);
  cg('g.setTarget(0); return null;');
  assert.equal(cg('return s.targetX;'), 118);
  cg('g.setTarget(2000); return null;');
  assert.equal(cg('return s.targetX;'), 824);
  // Drop next to a plush: descent should grab it.
  run(context, `(function () {
    var s = window.__cg.state;
    s.prizes = [{x: 400, y: 422, kind: 'gold', value: 250, wobble: 0, tilt: 0, grabbed: false}];
    s.targetX = 400; s.clawX = 400;
    window.__cg.drop();
    window.__cg.update(1.5);
  })()`);
  assert.equal(cg('return s.grabbed !== null;'), true);
  assert.equal(cg('return s.grabbed.kind;'), 'gold');
  // Far plush is missed.
  run(context, `(function () {
    var s = window.__cg.state;
    s.phase = 'down'; s.clawX = 200; s.clawY = 400;
    s.prizes = [{x: 700, y: 430, kind: 'duck', value: 100, wobble: 0, tilt: 0, grabbed: false}];
    s.grabbed = null;
    window.__cg.attemptGrab();
  })()`);
  assert.equal(cg('return s.grabbed;'), null);
  // Delivering a plush scores it and clears the claw.
  run(context, `(function () {
    var s = window.__cg.state;
    window.__cg.newGame('easy');
    s.prizes = [{x: 300, y: 440, kind: 'bunny', value: 80, wobble: 0, tilt: 0, grabbed: true}];
    s.grabbed = s.prizes[0];
  })()`);
  assert.equal(cg('return g.deliverPrize();'), 80);
  assert.equal(cg('return s.score;'), 80);
  assert.equal(cg('return s.prizesCaught;'), 1);
  assert.equal(cg('return s.grabbed;'), null);
  run(context, `window.__cg.state.score = 1300; window.__cg.finish();`);
  assert.equal(cg('return s.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-crane-grabber")'), '1300');
  run(context, `window.__cg.newGame('hard')`);
  assert.equal(cg('return s.cfg.time;'), 50);
  assert.equal(cg('return s.cfg.radius;'), 31);
});

test('dodgeball: throws knock out the opposing team and clear waves', () => {
  const { context } = makeHarness('dodgeball');
  const db = (expr) => run(context, '(function(){var s=window.__db.state,g=window.__db;' + expr + '})()');
  assert.equal(db('return s.status;'), 'playing');
  assert.equal(db('return s.bots.length;'), 3);
  assert.equal(db('return s.lives;'), 3);
  db('s.cfg.dodge=0; s.bots.forEach(function(b){b.alive=false;}); var b=s.bots[0]; b.alive=true; b.x=450; b.baseX=450; b.bob=0; s.playerX=450; g.throwBall(); for (var i=0;i<12;i++) g.update(0.05); return null;');
  assert.equal(db('return s.bots[0].alive;'), false);
  assert.equal(db('return s.score >= 150;'), true);
  db('s.bots.forEach(function(b){b.alive=false;}); g.update(0.05); for (var i=0;i<30;i++) g.update(0.05); return null;');
  assert.equal(db('return s.wave;'), 2);
  assert.equal(db('return s.bots.filter(function(b){return b.alive;}).length;'), 3);
  db('s.enemyBalls.length=0; g.spawnEnemyBall(); var b=s.enemyBalls[0]; b.x=s.playerX; b.y=462; b.vx=0; b.vy=0; g.update(0.02); return null;');
  assert.equal(db('return s.lives;'), 2);
  db('g.newGame("hard"); return null;');
  assert.equal(db('return s.cfg.ballSpeed;'), 300);
  db('s.score=2600; g.finish("time"); return null;');
  assert.equal(db('return s.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-dodgeball")'), '2600');
});

test('shuffleboard: charged pushes settle into scoring zones', () => {
  const { context } = makeHarness('shuffleboard');
  const sh = (expr) => run(context, '(function(){var s=window.__sh.state,g=window.__sh;' + expr + '})()');
  assert.equal(sh('return s.status;'), 'playing');
  assert.equal(sh('return s.pucksLeft;'), 8);
  assert.equal(sh('return g.zoneForY(80).pts;'), 3);
  assert.equal(sh('return g.zoneForY(160).pts;'), 2);
  assert.equal(sh('return g.zoneForY(230).pts;'), 1);
  assert.equal(sh('return g.zoneForY(60);'), null);
  sh('g.setAim(450); g.chargeStart(); g.update(0.35); g.chargeEnd(); return null;');
  assert.equal(sh('return s.pucksLeft;'), 7);
  assert.equal(sh('return s.pucks.length;'), 1);
  sh('for (var i=0;i<50;i++) g.update(0.05); return null;');
  assert.equal(sh('return s.pucks[0].settled;'), true);
  assert.equal(sh('return s.score;'), 30);
  sh('var p={x:450,y:150,vy:0,r:26,gold:true}; s.pucks=[p]; s.pucksLeft=0; g.settlePuck(p); return null;');
  assert.equal(sh('return s.score;'), 70);
  assert.equal(sh('return s.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-shuffleboard")'), '70');
  sh('g.newGame("hard"); return null;');
  assert.equal(sh('return s.cfg.mult;'), 1.5);
  assert.equal(sh('return s.cfg.zones[0].y1;'), 115);
});

test('ski jump: timed takeoff, flight and landing score', () => {
  const { context } = makeHarness('ski-jump');
  const sk = (expr) => run(context, '(function(){var s=window.__skip.state,g=window.__skip;' + expr + '})()');
  assert.equal(sk('return s.status;'), 'playing');
  assert.equal(sk('return s.jumpsLeft;'), 3);
  sk('g.startRun(); s.p = 1; s.speed = 330; s.wind = 0; g.jump(); return null;');
  assert.equal(sk('return s.phase;'), 'air');
  assert.equal(sk('return s.takeoffQuality;'), 1);
  sk('for (var i=0;i<40;i++){ g.update(0.05); if (s.phase !== "air") break; } return null;');
  assert.equal(sk('return s.phase;'), 'landed');
  assert.equal(sk('return s.score > 0;'), true);
  assert.equal(sk('return s.jumpsLeft;'), 2);
  assert.equal(sk('return s.distance > 100;'), true);
  sk('s.score = 2600; g.finish(); return null;');
  assert.equal(sk('return s.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-ski-jump")'), '2600');
  sk('g.newGame("hard"); return null;');
  assert.equal(sk('return s.cfg.mult;'), 1.5);
  assert.equal(sk('return s.cfg.jumps;'), 3);
});

test('horseshoes: charged throws score ringers and leaners', () => {
  const { context } = makeHarness('horseshoes');
  const hs = (expr) => run(context, '(function(){var s=window.__horse.state,g=window.__horse;' + expr + '})()');
  assert.equal(hs('return s.status;'), 'playing');
  assert.equal(hs('return s.throwsLeft;'), 5);
  hs('s.wind = 0; s.power = 0; g.chargeStart(); for (var i=0;i<8;i++) g.update(0.05); return null;');
  assert.equal(hs('return s.phase;'), 'charging');
  assert.equal(hs('return s.power > 0.5 && s.power < 0.8;'), true);
  // Force a ringer by placing the stake at the predicted landing spot.
  hs('g.chargeEnd(); var sh = s.shoe; var t = (-sh.vy + Math.sqrt(sh.vy * sh.vy + 2 * 980 * (452 - sh.y))) / 980; s.stakeX = sh.x + sh.vx * t; return null;');
  hs('for (var i=0;i<80;i++){ g.update(0.05); if (s.phase !== "flying") break; } return null;');
  assert.equal(hs('return s.phase;'), 'settled');
  assert.equal(hs('return s.score;'), 3);
  assert.equal(hs('return s.throwsLeft;'), 4);
  assert.equal(hs('return s.msg;'), 'RINGER! +3');
  // A near miss scores a leaner.
  hs('g.newGame("easy"); s.wind = 0; s.power = 0.5; g.chargeStart(); g.chargeEnd(); var sh = s.shoe; var t = (-sh.vy + Math.sqrt(sh.vy * sh.vy + 2 * 980 * (452 - sh.y))) / 980; s.stakeX = sh.x + sh.vx * t + 55; for (var i=0;i<80;i++){ g.update(0.05); if (s.phase !== "flying") break; } return null;');
  assert.equal(hs('return s.score;'), 1);
  hs('s.score = 9; g.finish(); return null;');
  assert.equal(hs('return s.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-horseshoes")'), '9');
  hs('g.newGame("hard"); return null;');
  assert.equal(hs('return s.difficulty.windMax;'), 0.6);
});

test('jump rope: clean passes score combos and the first pass is free', () => {
  const { context } = makeHarness('jump-rope');
  const jr = (expr) => run(context, '(function(){var S=window.__jr.state;var G=window.__jr;' + expr + '})()');
  assert.equal(jr('return S.status;'), 'playing');
  assert.equal(jr('return S.lives;'), 3);
  assert.equal(jr('return S.gracePass;'), true);
  jr('S.airborne = true; S.jumpY = -60; S.jumpVy = -100; G.resolvePass(); return null;');
  assert.equal(jr('return S.jumps;'), 1);
  assert.equal(jr('return S.score;'), 13);
  assert.equal(jr('return S.combo;'), 1);
  // The very first grounded pass is a free "Ready!" grace, the next one costs a life.
  jr('S.airborne = false; S.jumpY = 0; G.resolvePass(); return null;');
  assert.equal(jr('return S.lives;'), 3);
  assert.equal(jr('return S.gracePass;'), false);
  jr('S.airborne = false; S.jumpY = 0; G.resolvePass(); return null;');
  assert.equal(jr('return S.lives;'), 2);
  assert.equal(jr('return S.combo;'), 0);
  assert.equal(jr('return S.msg;'), 'Missed!');
  // Five clean jumps speed the rope up.
  jr('S.airborne = true; S.jumpY = -60; G.resolvePass(); G.resolvePass(); G.resolvePass(); G.resolvePass(); return null;');
  assert.equal(jr('return S.jumps;'), 5);
  assert.equal(jr('return S.cycleTime < 1.25;'), true);
  assert.equal(jr('return S.bestCombo;'), 4);
  // Losing the last life finishes the run and stores the best score.
  jr('S.lives = 1; S.gracePass = false; S.airborne = false; S.jumpY = 0; G.resolvePass(); return null;');
  assert.equal(jr('return S.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-jump-rope")'), String(jr('return S.score;')));
  jr('G.newGame("hard"); return null;');
  assert.equal(jr('return S.cfg.mult;'), 1.5);
});

test('jacks: tosses, grabs and round progression', () => {
  const { context } = makeHarness('jacks');
  const jk = (expr) => run(context, '(function(){var S=window.__jk.state;var G=window.__jk;' + expr + '})()');
  assert.equal(jk('return S.status;'), 'playing');
  assert.equal(jk('return S.round;'), 1);
  assert.equal(jk('return S.need;'), 1);
  assert.equal(jk('return S.jacks.length;'), 10);
  jk('G.startToss(); return null;');
  assert.equal(jk('return S.tossActive;'), true);
  assert.equal(jk('return S.ball.vy < 0;'), true);
  jk('var j=S.jacks[0]; G.grabJack(j.x, j.y); return null;');
  assert.equal(jk('return S.grabbed.length;'), 1);
  jk('G.grabJack(-500, -500); return null;');
  assert.equal(jk('return S.grabbed.length;'), 1);
  jk('G.settleToss(); return null;');
  assert.equal(jk('return S.score;'), 100);
  assert.equal(jk('return S.round;'), 2);
  assert.equal(jk('return S.need;'), 2);
  // A short grab costs a life but the run continues.
  jk('G.startToss(); G.settleToss(); return null;');
  assert.equal(jk('return S.lives;'), 2);
  assert.equal(jk('return S.status;'), 'playing');
  // Clear the eighth round to become a champion.
  jk('S.round = 8; S.need = 8; G.startToss(); for (var i=0;i<S.jacks.length;i++){ if (!S.jacks[i].grabbed) G.grabJack(S.jacks[i].x, S.jacks[i].y); } return null;');
  jk('G.settleToss(); return null;');
  assert.equal(jk('return S.status;'), 'over');
  assert.equal(jk('return S.round;'), 9);
  assert.equal(jk('return S.best >= 800;'), true);
  jk('G.newGame("hard"); return null;');
  assert.equal(jk('return S.cfg.airTime;'), 0.8);
});

test('red light green light: running advances, red catches movers and heats complete', () => {
  const { context } = makeHarness('red-light-green-light');
  const rl = (expr) => run(context, '(function(){var S=window.__rlgl.state;var G=window.__rlgl;' + expr + '})()');
  assert.equal(rl('return S.status;'), 'playing');
  assert.equal(rl('return S.heat;'), 1);
  assert.equal(rl('return S.light;'), 'green');
  assert.equal(rl('return S.dist;'), 0);
  assert.equal(rl('return S.heatsDone;'), 0);
  rl('G.setRunning(true); for (var i=0;i<8;i++) G.update(0.05); return null;');
  assert.equal(rl('return S.dist > 0.15;'), true);
  // Moving on a red light snaps the runner back to the nearest quarter checkpoint.
  rl('G.setRunning(false); S.dist = 0.6; S.light = "red"; S.lightTimer = 4; S.redTime = 0; G.setRunning(true); for (var i=0;i<20;i++){ G.update(0.05); if (S.caught > 0) break; } return null;');
  assert.equal(rl('return S.caught;'), 1);
  assert.equal(rl('return S.dist;'), 0.5);
  // Freezing on red is safe.
  rl('G.setRunning(false); for (var i=0;i<20;i++) G.update(0.05); return null;');
  assert.equal(rl('return S.caught;'), 1);
  // Reaching the finish line clears the heat.
  rl('G.newGame("easy"); G.setRunning(true); S.dist = 0.99; for (var i=0;i<10;i++){ G.update(0.05); if (S.heat === 2) break; } return null;');
  assert.equal(rl('return S.heat;'), 2);
  assert.equal(rl('return S.dist;'), 0);
  assert.equal(rl('return S.heatsDone;'), 1);
  // Finishing saves the best score.
  rl('S.score = 1200; G.finish(true); return null;');
  assert.equal(rl('return S.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-red-light-green-light")'), '1200');
  rl('G.newGame("hard"); return null;');
  assert.equal(rl('return S.cfg.mult;'), 1.5);
});

test('fencing: thrusts, parries and a first-to-five bout', () => {
  const { context } = makeHarness('fencing');
  const fn = (expr) => run(context, '(function(){var S=window.__fence.state;var G=window.__fence;' + expr + '})()');
  assert.equal(fn('return S.status;'), 'playing');
  assert.equal(fn('return S.playerTouches;'), 0);
  assert.equal(fn('return S.botTouches;'), 0);
  // Thrusting during the bot's recovery scores.
  fn('S.botPhase = "recover"; S.botTimer = 1; S.thrustCd = 0; S.parryActive = 0; G.playerThrust(); return null;');
  assert.equal(fn('return S.playerTouches;'), 1);
  // A parry blocks the bot's lunge.
  fn('G.newGame("easy"); S.cfg.botParry = 0; S.botPhase = "lunge"; S.botTimer = 0.01; S.parryActive = 0.3; G.update(0.02); return null;');
  assert.equal(fn('return S.botTouches;'), 0);
  assert.equal(fn('return S.msg;'), 'Parried! Riposte now!');
  // An unparried lunge scores for the bot.
  fn('S.botPhase = "lunge"; S.botTimer = 0.01; S.parryActive = 0; G.update(0.02); return null;');
  assert.equal(fn('return S.botTouches;'), 1);
  // Five touches win the bout and store the score.
  fn('S.playerTouches = 4; S.botPhase = "recover"; S.botTimer = 1; S.cfg.botParry = 0; S.thrustCd = 0; S.parryActive = 0; G.playerThrust(); return null;');
  assert.equal(fn('return S.status;'), 'over');
  assert.equal(fn('return S.score;'), 800);
  assert.equal(run(context, 'localStorage.getItem("best-fencing")'), '800');
  fn('G.newGame("hard"); return null;');
  assert.equal(fn('return S.cfg.mult;'), 1.5);
});

test('hula hoop: alternating pumps build combo, drops cost lives and finishing stores best', () => {
  const { context } = makeHarness('hula-hoop');
  const hh = (expr) => run(context, '(function(){var S=window.__hula.state;var G=window.__hula;' + expr + '})()');
  assert.equal(hh('return S.status;'), 'playing');
  assert.equal(hh('return S.lives;'), 3);
  hh("G.pump('left'); return null;");
  assert.equal(hh('return S.combo;'), 1);
  assert.equal(hh('return S.score;'), 12);
  // Same side twice resets the combo and drains energy.
  hh("G.pump('left'); return null;");
  assert.equal(hh('return S.combo;'), 0);
  assert.equal(hh('return S.mistakes;'), 1);
  hh("G.pump('right'); G.pump('left'); return null;");
  assert.equal(hh('return S.combo;'), 2);
  // Dropping the hoop costs a life and resets the combo.
  hh('S.energy = 0.001; for (var i=0;i<5;i++) G.update(0.05); return null;');
  assert.equal(hh('return S.lives;'), 2);
  assert.equal(hh('return S.combo;'), 0);
  // The final drop ends the routine.
  hh('S.lives = 1; S.score = 640; S.energy = 0.001; for (var i=0;i<5;i++) G.update(0.05); return null;');
  assert.equal(hh('return S.status;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-hula-hoop")'), String(hh('return S.score;')));
  hh('G.newGame("hard"); return null;');
  assert.equal(hh('return S.cfg.decay;'), 0.22);
});

test('tetherball: zone hits wrap the rope, missed passes give the bot points', () => {
  const { context } = makeHarness('tetherball');
  const tb = (expr) => run(context, '(function(){var S=window.__tb.state;var G=window.__tb;' + expr + '})()');
  assert.equal(tb('return S.status;'), 'playing');
  assert.equal(tb('return S.you;'), 0);
  tb('S.ballAngle = G.PLAYER_ANGLE; S.inZone = true; S.passHit = false; G.hit(); return null;');
  assert.equal(tb('return S.hits;'), 1);
  assert.equal(tb('return S.wrap >= 0.33;'), true);
  // A missed pass gives the bot the point and clears the wrap.
  tb('S.ballAngle = G.PLAYER_ANGLE - 1.0; S.omega = 2.0; S.inZone = false; for (var i=0;i<100;i++){ G.update(0.05); if (S.bot > 0) break; } return null;');
  assert.equal(tb('return S.bot;'), 1);
  assert.equal(tb('return S.wrap;'), 0);
  // Three wraps win the match and store the best score.
  tb('S.you = 4; S.wrap = 0.67; S.ballAngle = G.PLAYER_ANGLE; S.inZone = true; S.passHit = false; G.hit(); return null;');
  assert.equal(tb('return S.status;'), 'over');
  assert.equal(tb('return S.score;'), 700);
  assert.equal(run(context, 'localStorage.getItem("best-tetherball")'), '700');
  tb('G.newGame("hard"); return null;');
  assert.equal(tb('return S.cfg.omega;'), 2.8);
});

test('dress-up studio: outfit selection, challenge scoring and finishing stores best', () => {
  const { context } = makeHarness('dress-up-studio');
  const dr = (expr) => run(context, '(function(){var S=window.__dress.state;var G=window.__dress;' + expr + '})()');
  assert.equal(dr('return S.phase;'), 'dress');
  assert.equal(dr('return G.CHALLENGES[S.challengeIdx].title;'), 'Beach Day');
  dr("G.equip('hat', 'sunhat'); G.setColor('#ffd54f'); G.equip('top', 'tank'); G.setColor('#4fa8f0'); G.equip('shoes', 'sandals'); G.setColor('#ffd54f'); return null;");
  assert.equal(dr('return S.outfit.hat.id;'), 'sunhat');
  assert.equal(dr('return S.outfit.hat.hex;'), '#ffd54f');
  // Beach Day with a matching color combo scores 300 item points + 60 color + 150 set bonus.
  dr('G.submit(); return null;');
  assert.equal(dr('return S.phase;'), 'result');
  assert.equal(dr('return S.result.gained;'), 630);
  // The result screen advances to the next challenge after its timer.
  dr('for (var i=0;i<40;i++) G.update(0.05); return null;');
  assert.equal(dr('return S.challengeIdx;'), 1);
  assert.equal(dr('return S.phase;'), 'dress');
  // A hard-mode perfect look receives the 1.3 difficulty multiplier.
  dr("G.newGame('hard'); G.equip('hat', 'sunhat'); G.setColor('#ffd54f'); G.equip('top', 'tank'); G.setColor('#4fa8f0'); G.equip('shoes', 'sandals'); G.setColor('#ffd54f'); G.submit(); return null;");
  assert.equal(dr('return S.result.gained;'), 819);
  dr('S.challengeIdx = 2; G.submit(); for (var i=0;i<40;i++) G.update(0.05); return null;');
  assert.equal(dr('return S.phase;'), 'over');
  assert.equal(run(context, 'localStorage.getItem("best-dress-up-studio")'), String(dr('return S.best;')));
});

test('baby care: feed, rest and clean needs, full-need penalty and shift scoring', () => {
  const { context } = makeHarness('baby-care');
  const bc = (expr) => run(context, '(function(){var S=window.__baby.state;var G=window.__baby;' + expr + '})()');
  assert.equal(bc('return S.status;'), 'playing');
  assert.equal(bc('return S.timeLeft;'), 60);
  bc('G.feed(); return null;');
  assert.equal(bc('return S.food;'), 1);
  assert.equal(bc('return S.score;'), 10);
  // Feeding a full baby costs happiness instead of scoring.
  bc('G.feed(); return null;');
  assert.equal(bc('return S.happiness;'), 98);
  assert.equal(bc('return S.score;'), 10);
  bc('G.nap(); G.bathe(); return null;');
  assert.equal(bc('return S.rest;'), 1);
  assert.equal(bc('return S.clean;'), 1);
  // Needs drain over time and an empty need drains happiness fast.
  bc('for (var i=0;i<20;i++) G.update(0.05); return null;');
  assert.equal(bc('return S.food < 0.96;'), true);
  bc('S.food = 0; S.happiness = 100; for (var i=0;i<20;i++) G.update(0.05); return null;');
  assert.equal(bc('return S.happiness <= 93.5;'), true);
  // Ending the shift scores the remaining happiness and stores the best.
  bc('S.happiness = 95; G.finish(); return null;');
  assert.equal(bc('return S.status;'), 'over');
  assert.equal(bc('return S.score;'), 95);
  assert.equal(run(context, 'localStorage.getItem("best-baby-care")'), '95');
  // Hard mode shortens the shift and boosts the score multiplier.
  bc("G.newGame('hard'); return null;");
  assert.equal(bc('return S.timeLeft;'), 50);
  assert.equal(bc('return S.cfg.mult;'), 1.3);
  bc('S.happiness = 60; G.finish(); return null;');
  assert.equal(bc('return S.score;'), 78);
});


test('paper plane toss: scoring rings, folds and eight-throw session', () => {
  const { context } = makeHarness('paper-plane');
  const pp = (expr) => run(context, '(function(){var S=window.__plane.state;var G=window.__plane;' + expr + '})()');
  assert.equal(pp('return S.phase;'), 'aim');
  assert.equal(pp('return S.throwsLeft;'), 8);
  assert.equal(pp('return S.designIdx;'), 1);
  assert.equal(pp('return S.best;'), 0);

  // Ring scoring: exact centre plus near misses on each target.
  assert.equal(pp('return G.scoreLanding(780).pts;'), 100);
  assert.equal(pp('return G.scoreLanding(610).pts;'), 50);
  assert.equal(pp('return G.scoreLanding(420).pts;'), 25);
  assert.equal(pp('return G.scoreLanding(810).pts;'), 50); // in the 100 ring's close band
  assert.equal(pp('return G.scoreLanding(100).pts;'), 0);

  // The glider flies farther than the dart at the same power.
  assert.ok(pp('return G.simulateThrow(0.6, 32, 1).landX;') > pp('return G.simulateThrow(0.6, 32, 0).landX;'));

  // A throw consumes one ball and lands exactly where the simulation says.
  const sim = pp('return G.simulateThrow(0.55, 34, 0);');
  pp('G.throwPlane(0.55, 34, 0); return null;');
  assert.equal(pp('return S.phase;'), 'fly');
  assert.equal(pp('return S.throwsLeft;'), 7);
  pp('for (var i=0;i<600 && S.phase==="fly";i++) G.update(1/60); return null;');
  assert.equal(pp('return S.phase;'), 'result');
  assert.equal(pp('return S.score;'), sim.pts);

  // Angle controls clamp to the allowed launch range.
  pp('G.newGame(); return null;');
  pp('G.adjustAngle(100); return null;');
  assert.equal(pp('return S.angle;'), 60);
  pp('G.adjustAngle(-100); return null;');
  assert.equal(pp('return S.angle;'), 10);

  // Finish all eight throws and store a best score.
  pp('G.newGame(); return null;');
  for (let i = 0; i < 8; i++) {
    pp('G.throwPlane(0.6, 32, 0); for (var i=0;i<700 && S.phase==="fly";i++) G.update(1/60); for (var j=0;j<120 && (S.phase==="result");j++) G.update(1/60); return null;');
  }
  assert.equal(pp('return S.phase;'), 'over');
  assert.ok(pp('return S.modal.title;').length > 0);
  assert.ok(pp('return S.score;') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-paper-plane")'), String(pp('return S.best;')));
});

test('musical chairs: music stop grabs, early penalty, miss and championship', () => {
  const { context } = makeHarness('musical-chairs');
  const mc = (expr) => run(context, '(function(){var S=window.__chairs.state;var G=window.__chairs;' + expr + '})()');
  assert.equal(mc('return S.phase;'), 'intro');
  assert.equal(mc('return S.chairs;'), 6);
  assert.equal(mc('return S.round;'), 1);

  // Intro rolls into the music phase.
  mc('G.update(1.5); return null;');
  assert.equal(mc('return S.phase;'), 'music');
  assert.ok(mc('return S.musicTimer;') > 0);

  // A press while the music plays costs points but does not end the round.
  mc('S.score = 300; return null;');
  const early = mc('return G.press().type;');
  assert.equal(early, 'early');
  assert.equal(mc('return S.score;'), 275);
  assert.equal(mc('return S.phase;'), 'music');

  // Stopping the music opens the grab window; a fast grab scores 100 + speed bonus.
  mc('S.musicTimer = 0.01; G.update(0.02); return null;');
  assert.equal(mc('return S.phase;'), 'rush');
  const window = mc('return S.rushTimer;');
  const result = mc('return G.press();');
  assert.equal(result.type, 'grab');
  assert.equal(result.gained, 100 + Math.round((window / 1.7) * 60));
  assert.equal(mc('return S.score;'), 275 + result.gained);
  assert.equal(mc('return S.chairs;'), 5);
  assert.equal(mc('return S.phase;'), 'result');

  // The result screen rolls into the next round with one fewer chair.
  mc('G.update(1.3); return null;');
  assert.equal(mc('return S.phase;'), 'intro');
  assert.equal(mc('return S.round;'), 2);
  assert.equal(mc('return S.dancerAngles.length;'), 6);

  // Missing the grab window ends the game.
  mc('G.update(1.2); S.musicTimer = 0.01; G.update(0.02); for (var i=0;i<200 && S.phase==="rush";i++) G.update(1/60); return null;');
  assert.equal(mc('return S.phase;'), 'over');
  assert.ok(mc('return S.modal.title;').indexOf('Out of time') >= 0);

  // Win all six rounds on hard and become champion.
  mc("G.newGame('hard'); return null;");
  for (let r = 0; r < 6; r++) {
    mc('for (var i=0;i<300 && S.phase!=="music";i++) G.update(1/60); S.musicTimer = 0.01; G.update(0.02); return null;');
    assert.equal(mc('return S.phase;'), 'rush');
    mc('G.press(); for (var i=0;i<120 && S.phase==="result";i++) G.update(1/60); return null;');
  }
  assert.equal(mc('return S.phase;'), 'over');
  assert.equal(mc('return S.chairs;'), 0);
  assert.ok(mc('return S.modal.title;').indexOf('Champion') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-musical-chairs")'), String(mc('return S.best;')));
});

test('tug of war: alternating combo, stamina limit, surge and champion finish', () => {
  const { context } = makeHarness('tug-of-war');
  const tw = (expr) => run(context, '(function(){var S=window.__tug.state;var G=window.__tug;' + expr + '})()');
  assert.equal(tw('return S.phase;'), 'pull');
  assert.equal(tw('return S.tug;'), 0);
  assert.equal(tw('return S.stamina;'), 1);
  assert.equal(tw('return S.timeLeft;'), 26);

  // First tap starts a combo (alternate bonus) and spends stamina.
  const first = tw('return G.tap("left");');
  assert.equal(first.type, 'pull');
  assert.equal(tw('return S.lastKey;'), 'left');
  assert.equal(tw('return S.stamina;'), 0.9);
  const afterFirst = tw('return S.tug;');
  assert.ok(Math.abs(afterFirst - 0.034 * 1.45) < 1e-6, 'first heave should get combo bonus, got ' + afterFirst);

  // Alternating the other side keeps the combo and gains more than same-side spam.
  const second = tw('return G.tap("right");');
  assert.equal(second.type, 'pull');
  const altGain = tw('return S.tug;') - afterFirst;
  assert.ok(Math.abs(altGain - 0.034 * 1.45) < 1e-6, 'alternate gain ' + altGain);
  tw('G.newGame("easy"); G.tap("left"); var a = S.tug; G.tap("left"); var same = S.tug - a; G.newGame("easy"); G.tap("left"); var b = S.tug; G.tap("right"); var alt = S.tug - b; return same < alt;');

  // Draining stamina blocks further heaves until it refills.
  tw('G.newGame("easy"); for (var i=0;i<20;i++) { if (G.tap(i%2?"left":"right").type === "tired") break; } return null;');
  assert.equal(tw('return S.stamina < 0.105;'), true);
  assert.equal(tw('return G.tap("left").type;'), 'tired');
  tw('for (var i=0;i<200;i++) G.update(1/60); return null;');
  assert.ok(tw('return S.stamina;') > 0.2);

  // A surge multiplies a heave by 1.8.
  tw('G.newGame("easy"); S.surgeActive = 1.2; G.tap("left"); return null;');
  assert.ok(Math.abs(tw('return S.tug;') - 0.034 * 1.45 * 1.8) < 1e-6);

  // Maxing the tug meter wins and stores the best score.
  tw('G.newGame("easy"); S.tug = 0.98; S.timeLeft = 14; G.tap("left"); return null;');
  assert.equal(tw('return S.phase;'), 'over');
  assert.ok(tw('return S.modal.title;').indexOf('Champion') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-tug-of-war")'), String(tw('return S.best;')));

  // Losing at time-up ends in the So Close modal.
  tw('G.newGame("easy"); S.tug = -0.2; S.timeLeft = 0.01; G.update(0.05); return null;');
  assert.equal(tw('return S.phase;'), 'over');
  assert.ok(tw('return S.modal.title;').indexOf('So Close') >= 0);
});

test('cup stacking: perfect centre, shrinking zone, miss penalty and pyramid win', () => {
  const { context } = makeHarness('cup-stacking');
  const cs = (expr) => run(context, '(function(){var S=window.__cup.state;var G=window.__cup;' + expr + '})()');
  assert.equal(cs('return S.phase;'), 'pull');
  assert.equal(cs('return S.cups;'), 0);
  assert.equal(cs('return S.timeLeft;'), 38);

  // A centred marker lands a perfect cup (100 + 50 bonus).
  cs('S.markerT = 0; return null;');
  const perfect = cs('return G.tap();');
  assert.equal(perfect.type, 'stack');
  assert.equal(perfect.perfect, true);
  assert.equal(cs('return S.cups;'), 1);
  assert.equal(cs('return S.score;'), 150);

  // Off-zone taps cost a cup and one second.
  cs('S.cups = 2; S.markerT = Math.PI / 2; return null;');
  const miss = cs('return G.tap();');
  assert.equal(miss.type, 'miss');
  assert.equal(cs('return S.cups;'), 1);
  assert.equal(Math.round(cs('return S.timeLeft;') * 10) / 10, 37);

  // The green zone shrinks as the pyramid grows: same angle stacks at 0 cups but misses at 14.
  const angle = Math.asin(0.18);
  cs('G.newGame("easy"); S.markerT = ' + angle + '; return null;');
  assert.equal(cs('return G.tap().type;'), 'stack');
  cs('S.cups = 14; S.markerT = ' + angle + '; return null;');
  assert.equal(cs('return G.tap().type;'), 'miss');

  // Stacking the fifteenth cup completes the pyramid.
  cs('G.newGame("easy"); S.cups = 14; S.markerT = 0; return null;');
  const win = cs('return G.tap();');
  assert.equal(win.champion, true);
  assert.equal(cs('return S.cups;'), 15);
  assert.equal(cs('return S.phase;'), 'over');
  assert.ok(cs('return S.modal.title;').indexOf('Champion') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-cup-stacking")'), String(cs('return S.best;')));

  // Time-out ends the run and opens the Time is up modal.
  cs('G.newGame("easy"); S.timeLeft = 0.01; G.update(0.05); return null;');
  assert.equal(cs('return S.phase;'), 'over');
  assert.ok(cs('return S.modal.title;').indexOf('Time') >= 0);

  // Hard mode gives the marker a faster sweep than medium.
  cs('G.newGame("medium"); S.markerT = 0; G.update(0.5); return null;');
  const medium = cs('return S.markerT;');
  cs('G.newGame("hard"); S.markerT = 0; G.update(0.5); return null;');
  assert.ok(cs('return S.markerT;') > medium);
});

test('hopscotch: intro start, perfect hops, wobble limit and hero finish', () => {
  const { context } = makeHarness('hopscotch');
  const hs = (expr) => run(context, '(function(){var S=window.__hop.state;var G=window.__hop;' + expr + '})()');
  assert.equal(hs('return S.phase;'), 'intro');
  assert.equal(hs('return S.tileIdx;'), 0);
  assert.equal(hs('return S.misses;'), 0);
  assert.equal(hs('return G.press();'), true);
  assert.equal(hs('return S.phase;'), 'hop');

  function hop() {
    return hs('S.ringT = 0.5556; G.press(); for (var k=0;k<15;k++) G.update(0.05); return null;');
  }
  hop();
  assert.equal(hs('return S.tileIdx;'), 1);
  assert.equal(hs('return S.perfects;'), 1);
  assert.equal(hs('return S.score;'), 210);
  hop();
  assert.equal(hs('return S.tileIdx;'), 2);
  assert.equal(hs('return S.score;'), 430);

  // Early and late presses each wobble; three wobbles ends the run.
  hs('G.newGame("easy"); G.press(); return null;');
  assert.equal(hs('S.ringT = 0.02; return G.press();'), false);
  assert.equal(hs('return S.misses;'), 1);
  assert.ok(hs('return S.msg;').indexOf('early') >= 0);
  hs('for (var k=0;k<15;k++) G.update(0.05); return null;');
  hs('S.ringT = 0.99; G.update(0.05); G.update(0.05); return null;');
  assert.equal(hs('return S.misses;'), 2);
  assert.ok(hs('return S.msg;').indexOf('late') >= 0);
  hs('for (var k=0;k<15;k++) G.update(0.05); return null;');
  hs('S.ringT = 0.02; G.press(); return null;');
  assert.equal(hs('return S.phase;'), 'over');
  assert.ok(hs('return S.modal.title;').indexOf('wobbles') >= 0);

  // Ten perfect hops finish with the top title and persist the best.
  hs('G.newGame("easy"); G.press(); return null;');
  for (let i = 0; i < 10; i++) hop();
  assert.equal(hs('return S.phase;'), 'over');
  assert.ok(hs('return S.modal.title;').indexOf('Hopscotch Hero') >= 0);
  assert.equal(hs('return S.result.score;'), 2550);
  assert.equal(run(context, 'localStorage.getItem("best-hopscotch")'), '2550');

  // Hard difficulty multiplies the final score.
  hs('G.newGame("hard"); G.press(); return null;');
  for (let i = 0; i < 10; i++) hop();
  assert.equal(hs('return S.result.score;'), 3315);
});

test('cornhole: drag throw, hole and board scoring, champion finish', () => {
  const { context } = makeHarness('cornhole');
  const cn = (expr) => run(context, '(function(){var S=window.__corn.state;var G=window.__corn;var B=window.__corn.BOARD;' + expr + '})()');
  assert.equal(cn('return S.phase;'), 'aim');
  assert.equal(cn('return S.bagsLeft;'), 8);
  assert.equal(cn('return S.score;'), 0);
  assert.equal(cn('return S.holes;'), 0);

  // Hole = 3, board = 1, off the board = 0.
  assert.equal(cn('return G.scoreLanding(652, 250);'), 3);
  assert.equal(cn('return G.scoreLanding(B.cx + 120*Math.cos(B.rot), B.cy + 120*Math.sin(B.rot));'), 1);
  assert.equal(cn('return G.scoreLanding(120, 120);'), 0);

  // A real drag/throttle throws the bag and lands it in the hole.
  assert.equal(cn('return G.startDrag(652, 250);'), true);
  assert.equal(cn('return S.drag.active;'), true);
  assert.equal(cn('return G.endDrag();'), true);
  assert.equal(cn('return S.phase;'), 'fly');
  assert.equal(cn('return S.bagsLeft;'), 7);
  cn('for (var k=0;k<20;k++) G.update(0.05); return null;');
  assert.equal(cn('return S.phase;'), 'result');
  assert.equal(cn('return S.score;'), 3);
  assert.equal(cn('return S.holes;'), 1);
  cn('for (var k=0;k<20;k++) G.update(0.05); return null;');
  assert.equal(cn('return S.phase;'), 'aim');

  // Tiny drags from the bag itself do not throw.
  cn('G.newGame("easy"); G.startDrag(window.__corn.BAG_START.x + 10, window.__corn.BAG_START.y); return G.endDrag();');
  assert.equal(cn('return S.bagsLeft;'), 8);

  // Eight hole shots win the champion modal and store the best.
  cn('G.newGame("easy"); for (var i=0;i<8;i++){ G.throwBag(652,250); for (var k=0;k<20;k++) G.update(0.05); for (var j=0;j<20;j++) G.update(0.05); } return null;');
  assert.equal(cn('return S.phase;'), 'over');
  assert.equal(cn('return S.result.score;'), 24);
  assert.ok(cn('return S.modal.title;').indexOf('Cornhole Champ') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-cornhole")'), '24');

  // Hard difficulty multiplies the final score.
  cn('G.newGame("hard"); for (var i=0;i<8;i++){ G.throwBag(652,250); for (var k=0;k<20;k++) G.update(0.05); for (var j=0;j<20;j++) G.update(0.05); } return null;');
  assert.equal(cn('return S.result.score;'), 31);
});

test('four square: rally return scoring, missed bounce and three-life finish', () => {
  const { context } = makeHarness('four-square');
  const fs = (expr) => run(context, '(function(){var S=window.__fs.state;var G=window.__fs;' + expr + '})()');
  assert.equal(fs('return S.phase;'), 'serve');
  assert.equal(fs('return S.lives;'), 3);
  assert.equal(fs('return S.score;'), 0);
  assert.ok(fs('return S.ball.from;') !== fs('return S.ball.to;'), 'serve should target another square');

  // Ball lands in the player square: tap returns it, scores timing bonus and speeds the rally.
  fs('S.phase = "serve"; S.ball = { from: 1, to: 0, t: S.ball.dur, dur: S.ball.dur, arc: 0.36 }; G.update(0.05); return null;');
  assert.equal(fs('return S.phase;'), 'bounce');
  assert.equal(fs('return G.tap();'), true);
  assert.equal(fs('return S.rally;'), 1);
  assert.equal(fs('return S.score;'), 50);

  // A second bounce in the player square is a miss: one life lost.
  fs('G.serveBall(0); S.ball.to = 0; S.ball.t = S.ball.dur; G.update(0.05); return null;');
  assert.equal(fs('return S.phase;'), 'bounce');
  assert.equal(fs('return S.bounce.sq;'), 0);
  fs('for (var k = 0; k < 30; k++) G.update(0.05); return null;');
  assert.equal(fs('return S.lives;'), 2);
  assert.equal(fs('return S.rally;'), 0);

  // Rival bounces are returned automatically.
  fs('G.serveBall(0); S.phase = "serve"; S.ball.to = 1; S.ball.t = S.ball.dur; G.update(0.05); return null;');
  assert.equal(fs('return S.phase;'), 'bounce');
  assert.ok(fs('return S.bounce.sq;') !== 0);
  fs('for (var k = 0; k < 30; k++) G.update(0.05); return null;');
  assert.equal(fs('return S.phase;'), 'serve');

  // Losing all three lives ends the game with the keep-tapping modal.
  fs('G.newGame("easy"); return null;');
  fs('for (var l = 0; l < 3; l++) { G.serveBall(0); S.ball.to = 0; S.ball.t = S.ball.dur; G.update(0.05); for (var k = 0; k < 30; k++) G.update(0.05); } return null;');
  assert.equal(fs('return S.phase;'), 'over');
  assert.equal(fs('return S.lives;'), 0);
  assert.ok(fs('return S.modal.title;').indexOf('Keep Tapping') >= 0);
});

test('limbo: lean under descending bar, stamina limits and five-round championship', () => {
  const { context } = makeHarness('limbo');
  const lb = (expr) => run(context, '(function(){var S=window.__limbo.state;var G=window.__limbo;' + expr + '})()');
  assert.equal(lb('return S.phase;'), 'ready');
  assert.equal(lb('return S.round;'), 0);
  assert.equal(lb('return S.stamina;'), 100);
  assert.ok(Math.abs(lb('return G.headTop();') - 214) < 0.5, 'standing head height');

  // No lean: the bar comes down and catches the head.
  lb('G.holdStart(); G.holdEnd(); return null;');
  assert.equal(lb('return S.phase;'), 'descend');
  lb('for (var k = 0; k < 160; k++) G.update(0.05); return null;');
  assert.equal(lb('return S.phase;'), 'over');
  assert.ok(lb('return S.modal.title;').indexOf('Out') >= 0);

  // Leaning right down keeps the head under the bar (full lean lowers the head to ~388px).
  lb('G.newGame("easy"); G.holdStart(); for (var k = 0; k < 40; k++) { S.stamina = 100; G.update(0.05); } return null;');
  assert.ok(Math.abs(lb('return G.headTop();') - 388) < 2, 'leaning head height, got ' + lb('return G.headTop();'));

  // Full five rounds with stamina kept topped up wins and stores the best score.
  lb('G.newGame("easy"); G.holdStart(); for (var k = 0; k < 900; k++) { S.stamina = 100; G.update(0.05); if (S.phase === "over") break; } return null;');
  assert.equal(lb('return S.phase;'), 'over');
  assert.equal(lb('return S.result.won;'), true);
  assert.equal(lb('return S.round;'), 5);
  assert.ok(lb('return S.modal.title;').indexOf('Limbo') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-limbo")'), String(lb('return S.result.score;')));

  // With empty stamina the lean slips and the bar catches the dancer.
  lb('G.newGame("easy"); G.holdStart(); S.stamina = 0; S.lean = 1; for (var k = 0; k < 160; k++) G.update(0.05); return null;');
  assert.equal(lb('return S.phase;'), 'over');
});

test('charades: correct guesses, streaks, timeouts and champion finish', () => {
  const { context } = makeHarness('charades');
  const ch = (expr) => run(context, '(function(){var S=window.__char.state;var G=window.__char;' + expr + '})()');
  assert.equal(ch('return S.phase;'), 'play');
  assert.equal(ch('return S.total;'), 10);
  assert.equal(ch('return S.options.length;'), 4);
  assert.ok(ch('return S.answerIdx;') >= 0 && ch('return S.answerIdx;') < 4);

  // Correct guess scores speed and streak bonuses and reveals the mime.
  assert.equal(ch('return G.answer(S.answerIdx);'), true);
  assert.equal(ch('return S.score;'), 205);
  assert.equal(ch('return S.streak;'), 1);
  assert.equal(ch('return S.phase;'), 'reveal');
  ch('G.update(1.0); return null;');
  assert.equal(ch('return S.card;'), 1);
  assert.equal(ch('return S.phase;'), 'play');

  // Wrong guess resets the streak and shows the answer.
  ch('G.newGame("easy"); return null;');
  assert.equal(ch('return G.answer((S.answerIdx + 1) % 4);'), false);
  assert.equal(ch('return S.streak;'), 0);
  assert.ok(ch('return S.msg;').indexOf(ch('return S.word.word;')) >= 0);
  ch('G.update(1.5); return null;');
  assert.equal(ch('return S.card;'), 1);

  // Running out the clock ends the card.
  ch('G.newGame("easy"); S.cardTimer = 0.01; G.update(0.05); return null;');
  assert.equal(ch('return S.phase;'), 'reveal');
  assert.ok(ch('return S.msg;').indexOf("Time's up") >= 0);

  // Finishing stores the best score and crowns a champion.
  ch('G.newGame("easy"); S.score = 1500; G.finish(); return null;');
  assert.equal(ch('return S.phase;'), 'over');
  assert.equal(ch('return S.result.score;'), 1500);
  assert.ok(ch('return S.modal.title;').indexOf('Charades Champion') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-charades")'), '1500');

  // Hard mode has more cards and a bigger multiplier.
  ch('G.newGame("hard"); return null;');
  assert.equal(ch('return S.total;'), 12);
  assert.equal(ch('return S.cfg.mult;'), 1.3);
  ch('S.score = 600; G.finish(); return null;');
  assert.equal(ch('return S.result.score;'), 780);
});

test('karaoke: timing windows, combos, missed notes and legend finish', () => {
  const { context } = makeHarness('karaoke');
  const kk = (expr) => run(context, '(function(){var S=window.__kara.state;var G=window.__kara;' + expr + '})()');
  assert.equal(kk('return S.phase;'), 'play');
  assert.equal(kk('return S.notes.length;'), 36);
  assert.equal(kk('return S.energy;'), 100);
  assert.equal(kk('return G.judgeOffset(0.03).name;'), 'PERFECT');
  assert.equal(kk('return G.judgeOffset(0.09).name;'), 'GREAT');
  assert.equal(kk('return G.judgeOffset(0.15).name;'), 'GOOD');
  assert.equal(kk('return G.judgeOffset(0.3);'), null);

  // Perfect hit scores and builds the combo.
  kk('S.notes = [{ lane: 1, time: 0, hit: false, missed: false }]; S.songTime = 0; return null;');
  assert.equal(kk('return G.hit(1);'), true);
  assert.equal(kk('return S.perfects;'), 1);
  assert.equal(kk('return S.combo;'), 1);
  assert.equal(kk('return S.score;'), 120);

  // Stray presses cost crowd energy.
  kk('G.newGame("easy"); S.notes = []; return null;');
  assert.equal(kk('return G.hit(2);'), false);
  assert.equal(kk('return S.energy;'), 98);

  // Missing a note drains the crowd.
  kk('G.newGame("easy"); S.notes = [{ lane: 0, time: 0.2, hit: false, missed: false }]; S.songTime = 0.5; G.update(0.01); return null;');
  assert.equal(kk('return S.notes[0].missed;'), true);
  assert.equal(kk('return S.energy;'), 94);

  // Empty crowd ends the show.
  kk('G.newGame("easy"); S.energy = 0; G.update(0.01); return null;');
  assert.equal(kk('return S.phase;'), 'over');
  assert.ok(kk('return S.modal.title;').indexOf('Crowd') >= 0);

  // A strong hard-mode finish applies the multiplier and crowns a legend.
  kk('G.newGame("hard"); S.score = 5000; S.perfects = 20; S.maxCombo = 30; G.finish(true); return null;');
  assert.equal(kk('return S.phase;'), 'over');
  assert.equal(kk('return S.result.score;'), 6500);
  assert.ok(kk('return S.modal.title;').indexOf('Karaoke Legend') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-karaoke")'), '6500');
});


test('kite flying: climbing, collectibles, crows and master finish', () => {
  const { context } = makeHarness('kite');
  const kt = (expr) => run(context, '(function(){var S=window.__kite.state;var G=window.__kite;' + expr + '})()');
  assert.equal(kt('return S.phase;'), 'playing');
  assert.equal(kt('return Math.round(S.timeLeft);'), 55);
  assert.equal(kt('return S.lives;'), 3);

  // Holding the string climbs; the kite gains height.
  kt('G.setHolding(true); for (var i = 0; i < 40; i++) G.update(0.05); return null;');
  assert.ok(kt('return S.altitude;') > 5);
  assert.ok(kt('return S.ky;') < 392);

  // Golden stars and glowing rings score points.
  kt('G.setHolding(false); S.score = 0; S.stars = [{ x: S.kx, y: S.ky, r: 17, spin: 0, got: false }]; G.update(0.016); return null;');
  assert.equal(kt('return S.score;'), 40);
  kt('S.score = 0; S.gates = [{ x: S.kx - 8, y: S.ky, r: 46, got: false }]; G.update(0.016); return null;');
  assert.equal(kt('return S.score;'), 100);

  // Crows cost a heart and grant brief invulnerability.
  kt('S.invuln = 0; S.crows = [{ x: S.kx, y: S.ky, flap: 0, wob: 0, vx: -200 }]; G.update(0.016); return null;');
  assert.equal(kt('return S.lives;'), 2);
  assert.ok(kt('return S.invuln;') > 0);

  // A strong hard-mode finish applies the multiplier and crowns a master.
  kt('G.newGame("hard"); S.score = 1300; S.altitude = 30; S.timeLeft = 0; G.finish(true); return null;');
  assert.equal(kt('return S.phase;'), 'over');
  assert.equal(kt('return S.result.score;'), 1768);
  assert.ok(kt('return S.modal.title;').indexOf('Sky Kite Master') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-kite")'), '1768');
});

test('snowball fight: throws, streak hits, dodges and champion finish', () => {
  const { context } = makeHarness('snowball-fight');
  const sn = (expr) => run(context, '(function(){var S=window.__snow.state;var G=window.__snow;' + expr + '})()');
  assert.equal(sn('return S.phase;'), 'playing');
  assert.equal(sn('return S.opponents.length;'), 3);
  assert.equal(sn('return S.lives;'), 3);

  // Direct hits score and build a streak.
  sn('S.opponents[0].up = true; S.snowballs = [{ x: S.opponents[0].x, y: G.OPP_Y - 6, vx: 0, vy: 0, life: 2 }]; G.update(0.016); return null;');
  assert.equal(sn('return S.hits;'), 1);
  assert.equal(sn('return S.score;'), 120);
  sn('S.opponents[1].up = true; S.snowballs = [{ x: S.opponents[1].x, y: G.OPP_Y - 6, vx: 0, vy: 0, life: 2 }]; G.update(0.016); return null;');
  assert.equal(sn('return S.score;'), 265);

  // Throwing starts a snowball and the cooldown blocks spam.
  sn('G.newGame("easy"); return null;');
  assert.equal(sn('return G.throwBall(0, -240);'), true);
  assert.equal(sn('return G.throwBall(0, -240);'), false);

  // Ducking under an incoming ball scores a dodge and keeps the hearts.
  sn('G.newGame("easy"); G.setDucking(true); S.player.duck = 1; S.incoming = { sx: 160, sy: G.OPP_Y - 16, tx: G.PX, ty: G.PY - 50, t: 1.0, dur: 1.0 }; G.update(0.016); return null;');
  assert.equal(sn('return S.dodges;'), 1);
  assert.equal(sn('return S.lives;'), 3);
  assert.ok(sn('return S.score;') >= 40);

  // Standing still costs a heart.
  sn('G.newGame("easy"); G.setDucking(false); S.player.duck = 0; S.incoming = { sx: 160, sy: G.OPP_Y - 16, tx: G.PX, ty: G.PY - 50, t: 1.0, dur: 1.0 }; G.update(0.016); return null;');
  assert.equal(sn('return S.lives;'), 2);

  // A big hard-mode finish applies the multiplier and crowns a champion.
  sn('G.newGame("hard"); S.score = 1500; S.timeLeft = 6; G.finish(true); return null;');
  assert.equal(sn('return S.phase;'), 'over');
  assert.equal(sn('return S.result.score;'), 1989);
  assert.ok(sn('return S.modal.title;').indexOf('Snowball Champion') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-snowball-fight")'), '1989');
});

test('cake decorating: topping placement, perfect serve and cake boss finish', () => {
  const { context } = makeHarness('cake-decorating');
  const ck = (expr) => run(context, '(function(){var S=window.__cake.state;var G=window.__cake;' + expr + '})()');
  assert.equal(ck('return S.phase;'), 'design');
  assert.equal(ck('return S.timeLeft;'), 80);
  assert.equal(ck('return S.order.items.length;'), 2);

  // A topping that is not on the order costs points and shakes the cake.
  assert.equal(ck('var key = G.DECOR.map(function(d){return d.key;}).filter(function(k){return !S.order.items.some(function(it){return it.key===k;});})[0]; G.selectDecor(key); return G.placeAt(500, 300);'), false);
  assert.equal(ck('return S.wrong;'), 1);

  // Placing the required toppings fills the order and scores 40 each.
  ck('G.newGame("easy"); return null;');
  assert.equal(ck('var it = S.order.items[0]; G.selectDecor(it.key); G.placeAt(500, 300); return S.order.items[0].placed;'), 1);
  assert.equal(ck('return S.score;'), 40);

  // Completing the order and serving yields the 150 serve bonus plus a 100 perfect tip.
  ck('G.newGame("easy"); S.order.items.forEach(function(it){ G.selectDecor(it.key); for (var i=0;i<it.count;i++) G.placeAt(500, 300); }); return null;');
  assert.equal(ck('return G.orderDone();'), true);
  assert.equal(ck('return G.serve();'), true);
  assert.ok(ck('return S.score;') >= 150 + 100);
  assert.equal(ck('return S.orderIdx;'), 1);
  ck('S.serveTimer = 0.01; G.update(0.02); return null;');
  assert.equal(ck('return S.phase;'), 'design');
  assert.equal(ck('return S.orderIdx;'), 1);

  // A hard-mode finish applies the multiplier and crowns a Cake Boss.
  ck('G.newGame("hard"); S.score = 1300; S.timeLeft = 10; G.finish(true); return null;');
  assert.equal(ck('return S.phase;'), 'over');
  assert.equal(ck('return S.result.score;'), 1716);
  assert.ok(ck('return S.modal.title;').indexOf('Cake Boss') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-cake-decorating")'), '1716');
});

test('pinata party: sweet-spot swings, burst chain and champion finish', () => {
  const { context } = makeHarness('pinata');
  const pn = (expr) => run(context, '(function(){var S=window.__pinata.state;var G=window.__pinata;' + expr + '})()');
  assert.equal(pn('return S.phase;'), 'swing');
  assert.equal(pn('return S.timeLeft;'), 70);
  assert.equal(pn('return S.cfg.pinatas;'), 3);

  // Centering the piñata is a whack worth 100 points.
  assert.equal(pn('S.angleT = 0; return G.inSweetSpot();'), true);
  assert.equal(pn('return G.swing();'), true);
  assert.equal(pn('return S.cracks;'), 1);
  assert.equal(pn('return S.score;'), 100);

  // Swings are rate limited, then the next whack builds a combo.
  assert.equal(pn('return G.swing();'), false);
  assert.equal(pn('S.cooldown = 0; S.angleT = 0; return G.swing();'), true);
  assert.equal(pn('return S.combo;'), 2);
  assert.equal(pn('return S.score;'), 215);

  // Swinging when the piñata is far from the spot misses.
  assert.equal(pn('S.cooldown = 0; S.angleT = Math.PI/2; return G.swing();'), false);
  assert.equal(pn('return S.score;'), 195);

  // The fifth crack bursts the piñata, then a fresh one takes its place.
  pn('G.newGame("easy"); S.cracks = 4; S.angleT = 0; G.swing(); return null;');
  assert.equal(pn('return S.phase;'), 'burst');
  assert.ok(pn('return S.score;') >= 300);
  pn('for (var i = 0; i < 30; i++) G.update(0.05); return null;');
  assert.equal(pn('return S.piñataIdx;'), 1);
  assert.equal(pn('return S.cracks;'), 0);

  // A hard-mode champion finish persists the best score.
  pn('G.newGame("hard"); S.score = 2000; S.timeLeft = 10; G.finish(true); return null;');
  assert.equal(pn('return S.phase;'), 'over');
  assert.equal(pn('return S.result.score;'), 2626);
  assert.ok(pn('return S.modal.title;').indexOf('Piñata Champion') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-pinata")'), '2626');

  // Running out of time ends the party.
  pn('G.newGame("easy"); S.timeLeft = 0.01; G.update(0.02); return null;');
  assert.equal(pn('return S.phase;'), 'over');
  assert.equal(pn('return S.result.won;'), false);
});

test('pogo stick: charge-jump, perfect sweet spot and obstacle hearts', () => {
  const { context } = makeHarness('pogo');
  const pg = (expr) => run(context, '(function(){var S=window.__pogo.state;var G=window.__pogo;' + expr + '})()');
  assert.equal(pg('return S.phase;'), 'playing');
  assert.equal(pg('return S.timeLeft;'), 60);
  assert.equal(pg('return S.lives;'), 3);

  // Holding the button charges the spring over real update ticks.
  assert.equal(pg('return G.holdStart();'), true);
  pg('for (var i = 0; i < 30; i++) G.update(0.05); return null;');
  assert.equal(pg('return S.charging;'), true);
  assert.ok(pg('return S.charge;') > 0.8);

  // Releasing inside the sweet zone scores the perfect-hop bonus.
  pg('S.charge = 0.75; return G.release();');
  assert.equal(pg('return S.score;'), 30);
  assert.ok(pg('return S.vy;') > 500);

  // A high pogo clears a hurdle...
  pg('S.y = 160; S.vy = 0; S.obstacles = [{x: G.PX, h: 60, w: 42, type: "crate", color: "#b07b4f", cleared: false}]; G.update(0.02); return null;');
  assert.equal(pg('return S.lives;'), 3);

  // ...but a grounded one loses a heart.
  pg('S.y = 0; S.vy = 0; S.invuln = 0; S.obstacles = [{x: G.PX, h: 80, w: 42, type: "crate", color: "#b07b4f", cleared: false}]; G.update(0.02); return null;');
  assert.equal(pg('return S.lives;'), 2);

  // Hard-mode clock-out multiplies the score and persists the best.
  pg('G.newGame("hard"); S.score = 2500; S.timeLeft = 0.01; G.update(0.02); return null;');
  assert.equal(pg('return S.phase;'), 'over');
  assert.equal(pg('return S.result.score;'), 3250);
  assert.ok(pg('return S.modal.title;').indexOf('Pogo Legend') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-pogo")'), '3250');
});

test('paper football: drag flick, field goal and champion finish', () => {
  const { context } = makeHarness('paper-football');
  const ft = (expr) => run(context, '(function(){var S=window.__foot.state;var G=window.__foot;' + expr + '})()');
  assert.equal(ft('return S.phase;'), 'aim');
  assert.equal(ft('return S.kicksLeft;'), 8);
  assert.equal(ft('return S.cfg.postsX;') > 600, true);

  // Drag-and-release launches the paper and spends a kick.
  assert.equal(ft('return G.startDrag(140, 300);'), true);
  assert.equal(ft('G.moveDrag(700, 300); return G.endDrag(700, 300);'), true);
  assert.equal(ft('return S.phase;'), 'fly');
  assert.equal(ft('return S.kicksLeft;'), 7);

  // Straight through the uprights scores three.
  ft('G.newGame("easy"); S.goalCenter = 260; S.gap = 120; S.ball = {x: G.W - 200, y: 260, vx: 0, vy: 0, rot: 0}; G.kick(600, 0); return null;');
  ft('for (var i = 0; i < 90 && S.phase === "fly"; i++) G.update(0.02); return null;');
  assert.equal(ft('return S.phase;'), 'result');
  assert.equal(ft('return S.score;'), 3);

  // Crossing on the post is worth one point.
  assert.equal(ft('return G.evaluateCrossing(S.goalCenter + S.gap / 2).pts;'), 1);
  assert.equal(ft('return G.evaluateCrossing(S.goalCenter).pts;'), 3);
  assert.equal(ft('return G.evaluateCrossing(S.goalCenter + S.gap).pts;'), 0);

  // The result phase serves the next kick automatically.
  ft('for (var i = 0; i < 70; i++) G.update(0.02); return null;');
  assert.equal(ft('return S.phase;'), 'aim');
  assert.equal(ft('return S.kickIdx;'), 1);

  // A hard-mode champion finish multiplies the score and persists the best.
  ft('G.newGame("hard"); S.score = 14; G.finish(true); return null;');
  assert.equal(ft('return S.phase;'), 'over');
  assert.equal(ft('return S.result.score;'), 18);
  assert.ok(ft('return S.modal.title;').indexOf('Paper Football Champ') >= 0);
  assert.equal(run(context, 'localStorage.getItem("best-paper-football")'), '18');
});

test('arm wrestling: hold-to-push stamina, surge-safe finish and champion', () => {
  const { context } = makeHarness('arm-wrestling');
  const aw = (expr) => run(context, '(function(){var S=window.__arm.state;var G=window.__arm;' + expr + '})()');
  assert.equal(aw('return S.phase;'), 'play');
  assert.equal(aw('return S.timeLeft;'), 30);
  assert.equal(aw('return S.grip;'), 50);

  // Holding pushes the grip toward the player while stamina drains.
  assert.equal(aw('return G.holdStart();'), true);
  aw('for (var i = 0; i < 20; i++) G.update(0.05); return null;');
  assert.ok(aw('return S.grip;') > 52);
  assert.ok(aw('return S.stamina;') < 95);

  // Releasing recovers stamina.
  assert.equal(aw('return G.holdEnd();'), true);
  const drained = aw('return S.stamina;');
  aw('for (var i = 0; i < 12; i++) G.update(0.05); return null;');
  assert.ok(aw('return S.stamina;') > drained);

  // Pushing grip to 100 wins the match and saves a best score.
  aw('G.newGame("easy"); S.grip = 99; S.timeLeft = 20; return G.holdStart();');
  aw('for (var i = 0; i < 20 && S.phase !== "over"; i++) G.update(0.05); return null;');
  assert.equal(aw('return S.phase;'), 'over');
  assert.equal(aw('return S.result.won;'), true);
  assert.ok(aw('return S.result.score;') > 500);
  assert.ok(aw('return S.modal.title;').indexOf("Arm Wrestling") >= 0);
  assert.ok(parseInt(run(context, 'localStorage.getItem("best-arm-wrestling")'), 10) > 0);

  // Being pushed to zero loses the match.
  aw('G.newGame("easy"); S.grip = 0.3; return null;');
  aw('for (var i = 0; i < 4 && S.phase !== "over"; i++) G.update(0.05); return null;');
  assert.equal(aw('return S.result.won;'), false);

  // The clock running out ends the match too.
  aw('G.newGame("easy"); S.timeLeft = 0.01; G.update(0.02); return null;');
  assert.equal(aw('return S.phase;'), 'over');

  // Hard mode is faster and stronger.
  aw('G.newGame("hard"); return null;');
  assert.equal(aw('return S.timeLeft;'), 26);
  assert.equal(aw('return S.cfg.push;'), 52);
});

test('sandcastle: perfect placement, off-target points and completion bonus', () => {
  const { context } = makeHarness('sandcastle');
  const sc = (expr) => run(context, '(function(){var S=window.__sand.state;var G=window.__sand;' + expr + '})()');
  assert.equal(sc('return S.phase;'), 'build');
  assert.equal(sc('return S.timeLeft;'), 60);
  assert.equal(sc('return S.pieces.filter(function(p){return !p.placed;}).length;'), 6);

  // The flag on its ring is a perfect +120.
  assert.equal(sc('return G.selectPiece("flag");'), true);
  assert.equal(sc('return S.selected;'), 'flag');
  assert.equal(sc('return G.placeAt(450, 146);'), 120);
  assert.equal(sc('return S.pieces[0].placed;'), true);
  assert.equal(sc('return S.selected;'), null);

  // Placing with nothing selected is a no-op.
  assert.equal(sc('return G.placeAt(450, 300);'), null);

  // A spot away from the ring only earns +20.
  sc('G.selectPiece("door"); return null;');
  assert.equal(sc('return G.placeAt(120, 120);'), 20);

  // Decorating all six spots finishes with the +300 completion bonus.
  sc('G.newGame("easy"); return null;');
  const spots = { flag: [450, 146], door: [450, 326], shell: [336, 398], star: [564, 398], bucket: [278, 436], crab: [622, 436] };
  for (const key of Object.keys(spots)) {
    sc('G.selectPiece(' + JSON.stringify(key) + '); return null;');
    sc('G.placeAt(' + spots[key][0] + ', ' + spots[key][1] + '); return null;');
  }
  assert.equal(sc('return S.phase;'), 'over');
  assert.equal(sc('return S.result.placed;'), 6);
  assert.equal(sc('return S.result.won;'), true);
  assert.ok(sc('return S.result.score;') >= 1300);
  assert.ok(sc('return S.modal.title;').indexOf("Sandcastle Master") >= 0);
  assert.ok(parseInt(run(context, 'localStorage.getItem("best-sandcastle")'), 10) > 0);

  // The tide timer ends the build.
  sc('G.newGame("easy"); S.timeLeft = 0.01; G.update(0.02); return null;');
  assert.equal(sc('return S.result.won;'), false);

  // Hard mode is stricter.
  sc('G.newGame("hard"); return null;');
  assert.equal(sc('return S.timeLeft;'), 46);
  assert.equal(sc('return S.cfg.perfect;'), 36);
});


test('kickball: timing quality, caught vs gap hit and best-score finish', () => {
  const { context } = makeHarness('kickball');
  const kb = (expr) => run(context, '(function(){var S=window.__kick.state;var G=window.__kick;' + expr + '})()');

  assert.equal(kb('return S.phase;'), 'roll');
  assert.equal(kb('return S.cfg.kicks;'), 8);
  assert.equal(kb('return S.fielders.length;'), 4);
  assert.equal(kb('return S.kickIdx;'), 0);

  // Kicking before the ball reaches the plate is a foul.
  assert.equal(kb('S.ballY = 400; return G.kick().early;'), true);
  assert.equal(kb('return S.phase;'), 'result');
  assert.ok(kb('return S.resultText;').indexOf('Too early') >= 0);

  // A perfect-height kick with no fielders nearby is a home run.
  assert.equal(kb('G.newGame("easy"); S.fielders = []; S.ballY = G.PERFECT_Y; return G.kick().runs;'), 4);
  assert.equal(kb('return S.perfects;'), 1);
  assert.ok(kb('return S.resultText;').indexOf('HOME RUN') >= 0);
  assert.equal(kb('return S.phase;'), 'fly');

  // A fielder standing on the landing spot catches it for an out.
  kb('G.newGame("easy"); S.fielders = [{x: 450}]; S.aim = 0; S.ballY = G.PERFECT_Y; return null;');
  assert.equal(kb('return G.kick().caught;'), true);
  assert.ok(kb('return S.resultText;').indexOf('Caught') >= 0);
  assert.equal(kb('return S.runs;'), 0);

  // Aiming away from the only fielder clears the bases.
  kb('G.newGame("easy"); S.fielders = [{x: 100}]; S.aim = 1; S.ballY = G.PERFECT_Y; return null;');
  assert.equal(kb('return G.kick().runs;'), 4);

  // The final score combines runs and perfect contacts, then saves a best.
  kb('G.newGame("easy"); S.runs = 11; S.perfects = 3; return G.finish(true);');
  assert.equal(kb('return S.phase;'), 'over');
  assert.equal(kb('return S.result.score;'), 1175);
  assert.equal(kb('return S.modal.title;'), '⚽ Rookie Season!');
  assert.equal(run(context, 'localStorage.getItem("best-kickball")'), '1175');
});

test('pottery: raise/rim bands, perfect fire points and order progression', () => {
  const { context } = makeHarness('pottery');
  const pt = (expr) => run(context, '(function(){var S=window.__pot.state;var G=window.__pot;' + expr + '})()');
  assert.equal(pt('return S.phase;'), 'shape');
  assert.equal(pt('return S.cfg.orders;'), 3);
  assert.equal(pt('return S.timeLeft;'), 75);

  const mug = '{"name":"Cozy Mug","emoji":"☕","hMin":0.3,"hMax":0.46,"wMin":0.44,"wMax":0.6}';
  const bowl = '{"name":"Wide Bowl","emoji":"🥣","hMin":0.14,"hMax":0.3,"wMin":0.62,"wMax":0.82}';
  pt('G.newGame("easy"); S.orders = [' + mug + ',' + bowl + ',' + mug + ']; return null;');

  // Height and rim both inside the order bands scores a perfect fire.
  assert.equal(pt('S.h = 0.38; S.w = 0.52; return G.fire().inside;'), true);
  assert.equal(pt('return S.score;'), 260);
  assert.equal(pt('return S.phase;'), 'result');

  // The result timer advances to the next order and resets the clay.
  pt('for (var i = 0; i < 26; i++) G.update(0.05); return null;');
  assert.equal(pt('return S.phase;'), 'shape');
  assert.equal(pt('return S.orderIdx;'), 1);
  assert.equal(pt('return S.h;'), 0.12);

  // Holding raise grows the walls; widen/narrow adjust the rim.
  assert.equal(pt('return G.startRaise();'), true);
  pt('for (var i = 0; i < 20; i++) G.update(0.05); return null;');
  assert.ok(pt('return S.h;') > 0.6);
  pt('G.endRaise(); return null;');
  assert.equal(pt('return S.raising;'), false);
  pt('G.widen(); return null;');
  assert.equal(pt('return S.w;'), 0.6);

  // A wild shape only earns the base points.
  assert.equal(pt('S.h = 0.9; S.w = 0.9; return G.fire().pts;'), 96);
  pt('for (var i = 0; i < 26; i++) G.update(0.05); return null;');

  // Finishing the last order ends the round with a modal and a saved best.
  assert.equal(pt('return S.orderIdx;'), 2);
  pt('S.h = 0.38; S.w = 0.52; S.timeLeft = 100; G.fire(); for (var i = 0; i < 30 && S.phase !== "over"; i++) G.update(0.05); return null;');
  assert.equal(pt('return S.phase;'), 'over');
  assert.equal(pt('return S.result.orders;'), 3);
  assert.equal(pt('return S.result.won;'), true);
  assert.ok(pt('return S.result.score;') >= 900);
  assert.ok(pt('return S.modal.title;').indexOf('Master Potter') >= 0);
  assert.ok(parseInt(run(context, 'localStorage.getItem("best-pottery")'), 10) > 0);

  // Running out of time ends the round without the bonus.
  pt('G.newGame("easy"); S.timeLeft = 0.01; G.update(0.02); return null;');
  assert.equal(pt('return S.phase;'), 'over');
  assert.equal(pt('return S.result.won;'), false);

  // Hard mode needs four orders.
  pt('G.newGame("hard"); return null;');
  assert.equal(pt('return S.totalOrders;'), 4);
  assert.equal(pt('return S.timeLeft;'), 58);
  assert.equal(pt('return S.cfg.mult;'), 1.3);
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
