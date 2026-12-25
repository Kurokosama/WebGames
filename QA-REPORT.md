# QA Report — Kids Game Land (321 games)

## Latest verification — 2026-12-25

**Scope:** the current 321-game catalog after Round 51 added 50 new kid-friendly games (full list below); the December polish pass (lobby search + filters + Surprise Me, 121 added/finished games, shared UI animations) remains in force.

| Check | Result |
|-------|--------|
| Lobby lists 321 games and search/filter/Surprise Me work | ✅ Pass |
| Every game folder has the 3 shared assets / frame ids | ✅ Pass (321/321, `scripts/verify-games.mjs`) |
| Lobby, retro menu and folders are in sync | ✅ Pass (321/36/36, `scripts/verify-index.mjs`) |
| All game scripts initialize without runtime errors | ✅ Pass (all non-standalone game scripts, regression smoke test) |
| Targeted gameplay regressions | ✅ Pass (155/155, `scripts/regression-tests.mjs`) |
| New games visually checked (desktop + mobile) | ✅ Pass — hitori, masyu, halma, pente, mastermind, stack-tower, 24-game, ultimate-ttt, penalty-kick, mini-golf, centipede, bubble-wrap, flood-fill, ball-sort, pipe-puzzle, reversi, dino-runner, car-racer, snow-slalom, traffic-jam, nine-mens-morris, aces-up, kenken, light-cycles, qbert, paper-toss, Arkanoid, Galaga, Donkey Kong, Dig Dug, Joust, Defender, Boulder Dash, Columns, Dr. Mario, Archery, Tennis, Marble Madness, Tangram, Pentomino, Hearts, Spades, Quarto, Shut the Box, Boggle, Word Ladder, Kaboom!, Skyscrapers, Moon Patrol, Snap, Curling, Skee-Ball, Slot Machine, Roulette, Uno, Mahjong Solitaire, Qix, Burger Time, Volleyball, Galaxian, Jetpack, Typing Speed, Bubble Bobble, Missile Defense, SkiFree, Golf Solitaire, Tempest, Home Run Derby, Popeye, Tri-Peaks Solitaire, Punch-Out!!, Cookie Clicker, Mahjong Connect, Copter Cave, Spelling Bee, Cannon Duel, Puyo Pop, Dirt Bike, Pizza Maker, Fireworks, Pocket Fishing, Soccer Rush, Trivia Quiz, Piano Tiles, Virtual Pet, Spin the Wheel, Flags Quiz, Pixel Painter, Drum Kit, Hurdles, Fish Tank, a rebuilt Word Scramble, President, Pickleball, Bocce, Marbles, laser-maze, crane-grabber, dodgeball and shuffleboard — and a rebuilt animated Snakes & Ladders |
| SEO metadata / sitemap regenerated | ✅ Pass — 321 game pages, 323 sitemap URLs |
| Static link integrity (lobby, retro menu, 321 game pages) | ✅ Pass — 345 HTML pages, 761 local assets, 323 sitemap URLs, 0 broken (`node scripts/full-qa.mjs`) |
| Live full-site browser crawl (headless Chrome) | ✅ Pass — 323 pages loaded with 0 JS exceptions, 0 console errors, 0 HTTP 4xx/5xx and 0 failed requests; only the 7 expected name-entry `prompt()` dialogs (`node scripts/full-qa.mjs`) |
| QA-found asset 404s fixed | Bingo/Mancala/Yahtzee Google Fonts URLs corrected, Snakes & Ladders favicon corrected, Spider Solitaire manifest added |
| A real rules bug was found and fixed | ✅ Pente capture only scanned 4 of 8 directions; now captures pairs from either end |
| Full-site crawl caught runtime bugs before push | ✅ Boggle global `shuffle` clash, missing `keys` state in Columns/Dr. Mario and missing `particles` in Marble Madness were fixed, then the crawl passed 199/199 |
| Difficulty selector restarts the game in every game that shows one | ✅ Pass — wired `onDifficulty` in Cookie Clicker, Punch-Out!!, Fireworks, Pizza Maker and Pocket Fishing |
| New round-19 games pass desktop + mobile visual checks | ✅ Pass — Pocket Fishing and Soccer Rush (canvas games, 900×560, 390px mobile, 0 console errors) |
| New round-20 games pass desktop + mobile visual checks | ✅ Pass — Trivia Quiz (DOM) and Piano Tiles (canvas), 390px mobile, 0 console errors |
| New round-21 games pass desktop + mobile visual checks | ✅ Pass — Virtual Pet (DOM) and Spin the Wheel (canvas), 390px mobile, 0 console errors |
| New round-22 games pass desktop + mobile visual checks | ✅ Pass — Flags Quiz (DOM) and Pixel Painter (canvas), 390px mobile, 0 console errors |
| New round-23 games pass desktop + mobile visual checks | ✅ Pass — Drum Kit (DOM + WebAudio) and Hurdles (canvas), 390px mobile, 0 console errors |
| New round-24 games pass desktop + mobile visual checks | ✅ Pass — Fish Tank (canvas aquarium) and a rebuilt Word Scramble (DOM tiles), 390px mobile, 0 console errors |
| New round-25 games pass desktop + mobile visual checks | ✅ Pass — President (DOM card table) and Pickleball (canvas rally), 390px mobile, 0 console errors |
| New round-26 games pass desktop + mobile visual checks | ✅ Pass — Bocce (canvas slingshot lawn) and Marbles (canvas flick physics), 390px mobile, 0 console errors |
| New round-27 games pass desktop + mobile visual checks | ✅ Pass — Croquet (canvas slingshot lawn) and Garden (DOM plot grid + orders), 390px mobile, 0 console errors |
| New round-28 games pass desktop + mobile visual checks | ✅ Pass — Bejeweled (DOM gem board) and Sandbox (canvas falling-sand sim), 390px mobile, 0 console errors |
| New round-29 games pass desktop + mobile visual checks | ✅ Pass — Knife Hit (canvas timing arcade) and Surfing (canvas endless rider), 390px mobile, 0 console errors |
| New round-30 additions pass desktop + mobile visual checks | ✅ Pass — Flappy Bee (canvas flyer) and a rebuilt Whack-a-Mole (DOM reflex board), 390px mobile, 0 console errors |
| New round-31 additions pass desktop + mobile visual checks | ✅ Pass — Axe Throwing (canvas aim/throw target) and Ice Cream Stacker (DOM order-building shop), 390px mobile, 0 console errors |
| New round-32 additions pass desktop + mobile visual checks | ✅ Pass — Skydiving (canvas freefall ring course) and Strongman Striker (canvas power-meter timing), 390px mobile, 0 console errors |
| New round-33 additions pass desktop + mobile visual checks | ✅ Pass — Snowboard Slalom (canvas downhill gate course) and Pancake Catcher (canvas pan-catching kitchen), 390px mobile, 0 console errors |
| New round-34 additions pass desktop + mobile visual checks | ✅ Pass — Laser Maze (canvas mirror/beam puzzle) and Crane Grabber (canvas claw machine), 390px mobile, 0 console errors |
| New round-35 additions pass desktop + mobile visual checks | ✅ Pass — Dodgeball (canvas dodge-and-throw court) and Shuffleboard (canvas wooden-table push game), 390px mobile, 0 console errors |
| New round-36 additions pass desktop + mobile visual checks | ✅ Pass — Ski Jump (canvas alpine takeoff/flight) and Horseshoes (canvas charge-and-toss field), 390px mobile, 0 console errors |
| New round-37 additions pass desktop + mobile visual checks | ✅ Pass — Jump Rope (swinging rope timing) and Jacks (bouncing-ball jack pickup), 390px mobile, 0 console errors |
| New round-38 additions pass desktop + mobile visual checks | ✅ Pass — Red Light, Green Light (canvas traffic-light sprint) and Fencing (canvas piste duel), 390px mobile, 0 console errors |
| New round-39 additions pass desktop + mobile visual checks | ✅ Pass — Hula Hoop (canvas rhythm hoop) and Tetherball (canvas top-down pole rally), 390px mobile, 0 console errors |
| New round-40 additions pass desktop + mobile visual checks | ✅ Pass — Dress-Up Studio (canvas styling studio) and Baby Care (nursery care sim), 390px mobile, 0 console errors |
| New round-41 additions pass desktop + mobile visual checks | ✅ Pass — Paper Plane Toss (canvas fold/aim/throw) and Musical Chairs (canvas party dance + grab), 390px mobile, 0 console errors |
| New round-42 additions pass desktop + mobile visual checks | ✅ Pass — Tug of War (alternating heave combo, surge, stamina) and Cup Stacking (marker sweep, shrinking zone, perfect stacks), real button clicks in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-43 additions pass desktop + mobile visual checks | ✅ Pass — Hopscotch (intro start, chalk ring timing, perfect hops, combo bonus) and Cornhole (drag-to-throw crosshair, hole/board scoring), real button and mouse input in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-44 additions pass desktop + mobile visual checks | ✅ Pass — Four Square (bounce timing, rally returns, three-life finish) and Limbo (hold-to-lean, stamina, five-round championship), real button, mouse and Space input in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-45 additions pass desktop + mobile visual checks | ✅ Pass — Charades (stage mime, four answer buttons, timer and streak scoring) and Karaoke (four-lane note timing, combos and crowd energy), real button, mouse and arrow-key input in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-46 additions pass desktop + mobile visual checks | ✅ Pass — Kite Flying (hold-to-climb, stars/rings, crow hazards, height-based finish) and Snowball Fight (drag throws, streak hits, duck-button dodges, rival forts), real mouse drag/click in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-47 additions pass desktop + mobile visual checks | ✅ Pass — Cake Decorating (ordered toppings, perfect-serve tips, stone control panel) and Piñata Party (sweet-spot swings, burst chain, combo pill), real clicks in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-48 additions pass desktop + mobile visual checks | ✅ Pass — Pogo Stick (hold-to-charge spring, sweet-zone jumps, obstacle hearts) and Paper Football (drag-flick kicks, upright scoring, wind), real button/hold and mouse-drag input in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-49 additions pass desktop + mobile visual checks | ✅ Pass — Arm Wrestling (hold-to-push stamina, rival surges, grip finish) and Sandcastle Builder (palette pick + canvas placement, perfect rings, completion bonus), real pointer hold/click input in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-50 additions pass desktop + mobile visual checks | ✅ Pass — Kickball (rolling ball timing, aim-lane gaps, catch vs home-run scoring, eight-kick game) and Pottery Studio (hold-to-raise clay, rim widen/narrow, perfect-shape fire, three-order gallery), real button/keyboard input in headless Chrome, 390px mobile, no overflow, 0 console errors |
| New round-51 additions pass desktop + mobile visual checks | ✅ Pass — all 50 new games (Fossil Dig … Capture the Flag, full list below): real button/pointer input in headless Chrome at desktop 1280 and mobile 390, 0 console errors, no overflow; then re-covered by the full-site crawl |
| Shared motion respects `prefers-reduced-motion` | ✅ Pass |
| QA infrastructure is resilient | ✅ Pass — Round 51 diagnosed a silent zombie crawl: Chrome 159 headless SIGTRAP-crashes at launch under sandboxed job runners without `--no-sandbox` (its CDP endpoint then stops answering and every remaining page burns a dead-socket timeout). `scripts/full-qa.mjs` now spawns Chrome with the proven flag set and fails fast with a `chrome.died` issue if the browser exits mid-crawl; a clean re-run passed 323/323 pages |
| Kid-friendly forgiveness pass (2026-12-07) | ✅ Pass — every game with a difficulty selector now starts on **Easy** by default (63 games re-defaulted; 172 of 172 selectable games boot easy), and the nine harshest instant-death arcade games (Flappy Bird, Doodle Jump, Snake, Simon Says, Stack Tower, Dino Runner, Snow Slalom, Light Cycles, Snake Classic) now grant 2–4 hearts with respawn, cleared hazards and brief invulnerability instead of ending on the first mistake; 155/155 regressions and full-site QA passed |

New in this pass: Hitori, Masyu, Halma, Pente (completed from scaffolding), Mastermind, Stack Tower, 24 Game, Ultimate Tic-Tac-Toe, Penalty Kick, Mini Golf, Centipede, Bubble Wrap, Flood Fill, Ball Sort, Pipe Puzzle, Reversi, Dino Runner, Car Racer, Snow Slalom, Traffic Jam, Lunar Lander, KenKen, Light Cycles, Nine Men’s Morris, Aces Up, Q*bert, Paper Toss, Arkanoid, Galaga, Donkey Kong, Dig Dug, Joust, Defender, Boulder Dash, Columns, Dr. Mario, Archery, Tennis, Marble Madness, Tangram, Pentomino, Hearts, Spades, Quarto, Shut the Box, Boggle, Word Ladder, Kaboom!, Skyscrapers, Moon Patrol, Snap, Curling, Skee-Ball, Slot Machine, Roulette, Uno, Mahjong Solitaire, Qix, Burger Time, Lode Runner, Paperboy, Volleyball, Galaxian, Jetpack, Typing Speed, Bubble Bobble, Missile Defense, SkiFree, Golf Solitaire, Tempest, Home Run Derby, Popeye, Tri-Peaks Solitaire, Punch-Out!!, Cookie Clicker, Mahjong Connect, Copter Cave, Spelling Bee, Cannon Duel, Puyo Pop, Dirt Bike, Pizza Maker, Fireworks, Pocket Fishing, Soccer Rush, President, Pickleball, Bocce, Marbles, Croquet, Garden, Bejeweled, Sandbox, Knife Hit, Surfing, Flappy Bee, Whack-a-Mole — plus lobby search, difficulty filters, a Surprise Me random picker, NEW badges, staggered card reveal, and page entrance animations.

Round 51 (2026-12-25) added 50 different new games — Fossil Dig, Balance Up, Treasure Hunt, Bead Pattern, Car Wash, Packing Time, Slime Lab, Animal Families, Bridge Builder, Card House, Coin Pusher, Bottle Flip, Pebble Skip, Plinko Drop, Vine Swing, Rapids Raft, Balloon Voyage, Firefly Catch, Snowman Builder, Leaf Rake, Pin the Tail, Ring Toss, Juggle Up, Hot Potato, Tightrope Walk, Dog Agility, Snail Race, Swim Race, Melody Echo, Silly Story, Pole Vault, Kubb Throw, Deep Sea Dive, Shadow Match, Carrom Board, Foosball, Cheat!, Rope Rescue, Hidato, Binairo, Lemonade Stand, Change Maker, Clock Smart, Color Lab, Odd One Out, What’s Missing, Hidden Objects, Robot Programming, River Crossing and Capture the Flag. All 50 boot on **Easy** by default, use the shared frame scaffolding and 3 shared assets, ship a 1–2 sentence lobby description, and passed per-game verification (real-input headless Chrome at desktop 1280 and mobile 390, 0 console errors) before the full-site crawl re-checked all 323 pages.

The same day a kid-friendliness pass made **Easy the boot default for every selectable game** and added hearts/respawn to Flappy Bird, Doodle Jump, Snake, Simon Says, Stack Tower, Dino Runner, Snow Slalom, Light Cycles and Snake Classic, so nothing ends on the first mistake anymore.

The detailed 36-game table below is the historical 2026-08 report and is kept for reference.


**Date:** 2026-08-07
**Environment:** macOS · Chrome/Playwright hands-on runs (Rounds 1–2) · Node 22 regression harness and local HTTP route scan (Round 3)
**Scope:** Lobby + all 36 games — UI/layout, load/runtime errors, core interactions, difficulty, restart safety, navigation, and targeted rule invariants.

## Summary

| Check | Result |
|-------|--------|
| Lobby renders 36 game cards | ✅ Pass (36/36 links, correct names/descriptions/difficulty tags) |
| Lobby metadata reports the correct 36-game catalog | ✅ Pass |
| Lobby, shared assets, and every game route return HTTP 200 | ✅ Pass (40/40 routes/assets) |
| All game pages load with **zero console/page errors** | ✅ Pass (36/36) |
| All 36 real game scripts initialize in the regression harness | ✅ Pass (36/36) |
| Game title, modal, restart button present on every page | ✅ Pass (36/36) |
| Difficulty selector works (memory-match Easy→Hard: 4×4 → 6×6) | ✅ Pass |
| Restart/difficulty changes cancel pending AI and feedback timers | ✅ Pass |
| Back-to-home link returns to lobby (36 cards) | ✅ Pass |
| 36/36 games playable end-to-end | ✅ Pass (see per-game table) |
| Targeted gameplay regression suite | ✅ Pass (11/11, including every Sokoban level solvable) |

## Per-game functional tests

| # | Game | Test performed | Result |
|---|------|----------------|--------|
| 1 | Memory Match | Flipped 2 cards → moves=2, 2 cards open; restart cancels pending flip | ✅ |
| 2 | Tic-Tac-Toe | Placed mark → ✕ shown; input locks while AI thinks | ✅ |
| 3 | Rock Paper Scissors | Played rock → result & score updated; terminal score locks the round | ✅ |
| 4 | Guess the Number | Guessed 5 → attempts=1, "Higher!" hint | ✅ |
| 5 | Math Quiz | Answered → score=1, question 2/10; restart cancels delayed advance | ✅ |
| 6 | Word Scramble | Placed a letter tile → appears in answer; Round 1/10 and reset-safe advance | ✅ |
| 7 | Hangman | Guessed a letter → key marked used | ✅ |
| 8 | Reaction Test | Early click → "Too soon!" correct feedback; one restart-safe timer chain | ✅ |
| 9 | Snake | Arrow key moves snake, canvas 440×440 | ✅ |
| 10 | Tetris | ArrowDown soft-drop adds +1 score; move/rotate OK | ✅ |
| 11 | 2048 | ArrowLeft merges/moves tiles | ✅ |
| 12 | Pair Link | Matched adjacent pair → cleared; every generated/reshuffled board has a move | ✅ |
| 13 | Whack-a-Mole | Whacked a mole → score=1 | ✅ |
| 14 | Tower of Hanoi | Moved peg0→peg2 → moves=1 | ✅ |
| 15 | Sliding Puzzle | Empty tile tracks the visible blank; adjacent slide and standard solved order verified | ✅ |
| 16 | Fruit Catch | Fruits spawn, mouse moves basket | ✅ |
| 17 | Simon Says | Sequence plays, pad click no error; restart cancels old sequence callbacks | ✅ |
| 18 | Balloon Pop | Clicked balloon → score 0→1 | ✅ |
| 19 | Color Match | Correct/wrong feedback highlights the actual answer; Round shows 1/10 | ✅ |
| 20 | Maze | Arrow keys move player (moves=1) | ✅ |
| 21 | Gomoku | Place stone → AI responds; player cannot double-move during AI delay | ✅ |
| 22 | Breakout | Canvas runs, paddle follows mouse, lives tracked | ✅ |
| 23 | Pong | Ball bounces, paddles move with mouse | ✅ |
| 24 | Minesweeper | Flood reveal (37 cells) + right-click flag, zero errors | ✅ |
| 25 | Connect Four | Drop disc → player + AI discs; player cannot double-drop during AI delay | ✅ |
| 26 | Sokoban | Level 1 solved in 2 pushes; BFS confirms all 3 levels are solvable | ✅ |
| 27 | Flappy Bird | Click flaps, canvas runs | ✅ |
| 28 | Dots & Boxes | Draw edge → AI turn takes over; restart cancels old AI move; claimed edges stay visible on hover | ✅ |
| 29 | Typing Race | Typed falling word → score=1 | ✅ |
| 30 | Match Three | Select/swap tiles; every new and reshuffled board has a legal move | ✅ |
| 31 | Bubble Shooter | 8 shots fired → no game-over, matches clear & score up to 230 (fixed fake-row snap) | ✅ |
| 32 | Doodle Jump | Player bounces reliably on platforms (crossing detection) | ✅ |
| 33 | Pac-Man | Turns with arrow keys, stops at walls, ghosts chase; 3s without death (fixed progress===0 bug) | ✅ |
| 34 | Space Invaders | Bullet collision confirmed (invader destroyed, +30); hit cooldown prevents multi-life loss in one frame | ✅ |
| 35 | Wordle | Submit → colored feedback + keyboard; input locks during row evaluation | ✅ |
| 36 | Chess | e2-e4 + AI reply; 20 legal opening moves, pawn attacks and rook/castling rights verified | ✅ |

## Bugs found & fixed in this round

### Round 3 — 2026-08-07 (full source audit + deterministic regression suite)

1. **Sliding Puzzle — visible blank and movable blank were different tiles**: the board put value `0` in the first cell but tracked the last cell as empty. Fixed to standard `1…n²−1, 0` order, shuffled only through legal moves, and corrected the win condition.
2. **Tic-Tac-Toe, Gomoku, Connect Four — player could move repeatedly during the AI delay**: the rendered boards stayed interactive for 350–450ms. Added explicit computer-turn locks and disabled interaction until the AI finishes.
3. **Chess — pawn attacks were checked backwards**: check detection, king safety, and castling-through-check were wrong for pawn threats. Corrected the target-to-attacker row direction.
4. **Chess — castling rights changed for the wrong side/square**: any move to the a/h file could clear the mover’s right, while capturing an unmoved enemy rook did not clear its owner’s right. Rights now change only when a home rook moves or is captured.
5. **Match Three / Pair Link — random boards could start or reshuffle with no legal move**: generation now repeats until at least one valid move exists; Pair Link also checks the initial board.
6. **Color Match — wrong-answer feedback could not find the correct circle**: inline colors are browser-normalized to `rgb(...)`, so comparing them with a hex string failed. Stored and compared the canonical hex in `data-hex`.
7. **Wordle — multiple rows could be submitted during the reveal animation**: added an evaluation lock and restart-safe animation timers.
8. **Restart/difficulty timer races**: Memory Match, Math Quiz, Word Scramble, Color Match, Reaction Test, Simon Says, Dots & Boxes, Tic-Tac-Toe, Rock Paper Scissors, Pair Link, Tower of Hanoi, Wordle, and Chess now cancel delayed work before initializing a new game.
9. **Space Invaders — simultaneous bullets could remove multiple lives in one frame**: added a visible 1.2-second hit cooldown.
10. **Responsive layout — fixed-width canvases and the three-column header overflowed narrow screens**: canvases now scale to their container, pointer coordinates account for scaling, and the header reflows into two rows on small screens.
11. **Dots & Boxes — completed edges disappeared on hover**: removed a late hover rule that replaced the player color with a transparent inherited background.
12. **Catalog metadata — homepage still advertised 30 games**: title and description now match the 36-game catalog, and the verifier enforces it.
13. **Regression coverage — no CI workflow existed despite the verifier claiming CI use**: added GitHub Actions plus an 11-test gameplay regression harness that initializes all 36 real scripts and exercises the high-risk rules above.

### Round 2 — 2026-08-07 (Bubble Shooter & Pac-Man deep-dive + full re-scan)

1. **Bubble Shooter — every shot instantly game-overs**: `snapCell`'s 3×3 search only checked `inGrid` (columns), so a shot landing at the bottom edge would snap to a fake row below the board (`r >= state.rows`), and `land()` immediately called `gameOver()`. The widened-search fix from Round 1 didn't cover this. Fixed by excluding `rr >= state.rows` in both the 3×3 and widened searches.
2. **Pac-Man — direction control completely broken (walls ignored)**: `updatePac` / `updateGhost` only re-checked direction when `progress === 0`, but float accumulation means `progress` is never exactly 0 after the first frame. Result: Pac-Man walked straight through walls and off the maze, arrow keys did nothing, and ghosts never chased. Replaced the `=== 0` check with a `justLanded` flag (set after each completed step and at spawn). Also, when fully blocked, `progress` is reset and `justLanded` stays set so Pac-Man keeps re-checking and can respond to the player. The Round-1 ghost cooldown alone did not fix this — Pac-Man still walked into the stationary ghosts.
3. **Word Scramble — "Round: 1/undefined", game can never end**: `init` never set `state.total`, but `loadRound` and `endRound` both read it. Fixed by adding `total: words.length` to `state`.
4. **Color Match — "Round: 1/undefined", game can never end**: same missing `state.total` bug as Word Scramble. Fixed by adding `total: TOTAL` to `state`.
5. **Pair Link — no pair can ever be matched**: `isFreePad` checked `pr === a.pr` / `pc === a.pc`, but those fields never exist (padded coordinates are stored in `r`/`c` by `canConnect`). Every connect path was therefore blocked and `hasMove()` always returned `false`. Fixed by checking `a.r`/`a.c` and `b.r`/`b.c`.

### Round 1 (earlier)

1. **Chess — crash on move**: `selectPiece` generated legal moves without the `from` field, so `doMove` crashed with `Cannot read properties of undefined (reading 'r')`. Fixed by including `from` in each legal move.
2. **Wordle — crash on load**: `$$` was called with swapped arguments (`$$(root, selector)` instead of `$$(selector, root)`). Fixed both call sites.
3. **Wordle — colors erased**: `render()` reset `cell.className` for every row, wiping the green/yellow/grey feedback that `submit()` had applied via delayed timers. Fixed by skipping evaluated rows in `render()`.
4. **Pac-Man — instant death**: ghosts spawned next to the player with no delay, causing a collision before the game began. Added a spawn/revive cooldown to ghosts. *(Note: the root cause was the `progress === 0` bug — see Round 2 #2.)*
5. **Bubble Shooter — unfair game over**: shooting into a crowded cluster returned no snap cell and ended the game. `snapCell` now widens its search before giving up. *(Note: the real "every shot game-overs" bug was the fake-row snap — see Round 2 #1.)*
6. **Doodle Jump — falling through platforms**: the landing check tested only the current frame's position, so large frame steps skipped the 12px landing window. Replaced with crossing detection (previous vs current feet).
7. **Doodle Jump — unwinnable start**: platforms were random, so the player's column could have no reachable platform. Added a guaranteed platform directly under the player at start.

## Notes / Known behaviors

- All game pages use **absolute asset paths** (`/css/...`, `/js/common.js`), so the site must be served over HTTP (local `python3 -m http.server` or CF Pages). Opening `index.html` directly via `file://` will not load shared assets — this is expected and resolved by deployment.
- Web Audio (Simon Says, Melody Echo) requires a user gesture on some browsers; both keep working without sound if audio is blocked (Melody Echo falls back to silent dot feedback).
- Gomoku AI on Medium/Hard blocks wins and takes winning moves; Easy plays with center preference.
- Dots & Boxes AI on Hard avoids giving away easy two-edge boxes.
- Confetti, modal pop-in, and floating lobby decorations are pure CSS/JS animations — no external assets required.
- Visual/hands-on results above come from the recorded Round 1–2 Chrome/Playwright runs. Round 3 independently added source review, HTTP route checks, syntax checks, and deterministic gameplay regressions.

## Deployment readiness

- Zero build step, no package.json needed. Files are at repo root.
- GitHub Actions runs catalog/page verification, all gameplay regressions, and JavaScript syntax checks on every push and pull request.
- CF Pages: Framework preset `None`, empty build command, empty output directory.
- Verified static assets referenced correctly for root-relative hosting.
