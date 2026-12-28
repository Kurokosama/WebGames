# 线上全量抽验（129 游戏 + 首页）

- 时间：2026-12-28 13:51–13:54 CST；目标：https://web-fun-games.pages.dev（部署版本 a4fe0b1，CI #52372630822 success）
- 方法：bsk Chromium 逐页打开，读 document.title / innerText 长度 / 全部 canvas 非背景像素采样；另有 bsk console --level error 汇总。
- 结果：**129/129 页标题唯一且正常、外壳有内容、0 条 console error**。spider-solitaire 的 L=0 与 canvas mx=0 属 SVG 渲染（已在 docs/qa20/anomalies-review.md 截图确认）；另有 31 个 canvas 游戏 mx=0，因 bsk 标签 visibilityState=hidden 抑制 rAF，页面外壳文本均正常（L=108–582），不是加载失败。
- 短视口（1440×723 / inner 546）线上复测：crossword/hidden-objects/coloring 三页 scrollHeight=546、playBottom 514/520/526、how-to-play 全在首屏；robot-programming zoom=0.45、playBottom=502（无控制越界）。

| slug | title | textLen | canvases | maxCanvasNonBgPixels |
| --- | --- | ---: | ---: | ---: |
| 2048 | 🎯 2048 · Kids Game Land | 185 | 0 | 0 |
| 24-game | 24 Game · Kids Game Land | 385 | 0 | 0 |
| 8-ball-pool | 🎱 8-Ball Pool · Kids Game Land | 475 | 1 | 0 |
| air-hockey | 🏒 Air Hockey · Kids Game Land | 249 | 1 | 744 |
| angry-birds | 🐡 Slingshot Birds · Kids Game Land | 250 | 1 | 10880 |
| archery | 🏹 Archery · Kids Game Land | 255 | 1 | 0 |
| asteroids | 🚀 Asteroids · Kids Game Land | 266 | 1 | 130 |
| ball-sort | 🌀 Ball Sort · Kids Game Land | 395 | 0 | 0 |
| balloon-pop | 🎈 Balloon Pop · Kids Game Land | 163 | 0 | 0 |
| basketball | 🏀 Basketball Shoot · Kids Game Land | 286 | 1 | 9707 |
| battle-city | 🪖 Battle City · Kids Game Land | 111 | 5 | 0 |
| battleship | 🚢 Battleship · Kids Game Land | 384 | 0 | 0 |
| bomberman | 💣 Bomberman · Kids Game Land | 280 | 1 | 8986 |
| boulder-dash | 💎 Boulder Dash · Kids Game Land | 332 | 1 | 0 |
| bowling | 🎳 Bowling · Kids Game Land | 113 | 1 | 0 |
| breakout | 🧱 Breakout · Kids Game Land | 201 | 1 | 7467 |
| bubble-bobble | 🫧 Bubble Bobble · Kids Game Land | 384 | 1 | 0 |
| bubble-shooter | 🫧 Bubble Shooter · Kids Game Land | 212 | 1 | 1872 |
| burger-time | 🍔 Burger Time · Kids Game Land | 421 | 1 | 0 |
| cannon-duel | 💥 Cannon Duel · Kids Game Land | 366 | 1 | 15600 |
| centipede | Centipede · Kids Game Land | 389 | 1 | 0 |
| checkers | Checkers · Kids Game Land | 421 | 0 | 0 |
| chess | Chess · Kids Game Land | 313 | 0 | 0 |
| chinese-checkers | ⭐ Chinese Checkers · Kids Game Land | 227 | 1 | 10454 |
| clock-reading | 🕐 Clock Smart · Kids Game Land | 715 | 1 | 2060 |
| coloring | 🖍️ Coloring Book · Kids Game Land | 245 | 0 | 0 |
| connect-four | 🔴 Connect Four · Kids Game Land | 208 | 0 | 0 |
| crazy-eights | 8️ Crazy Eights · Kids Game Land | 332 | 0 | 0 |
| crimson-tide | 🌊 Crimson Tide · Kids Game Land | 267 | 3 | 26208 |
| crossword | 📝 Crossword · Kids Game Land | 765 | 0 | 0 |
| dig-dug | ⛏️ Dig Dug · Kids Game Land | 288 | 1 | 0 |
| dino-runner | 🦖 Dino Runner · Kids Game Land | 360 | 1 | 0 |
| dirt-bike | 🏍️ Dirt Bike · Kids Game Land | 432 | 1 | 15000 |
| dominoes | 🁣 Dominoes · Kids Game Land | 489 | 0 | 0 |
| donkey-kong | 🦍 Donkey Kong · Kids Game Land | 290 | 1 | 0 |
| doodle-jump | 🐸 Doodle Jump · Kids Game Land | 257 | 1 | 277 |
| dots-and-boxes | ✏️ Dots & Boxes · Kids Game Land | 220 | 0 | 0 |
| doudizhu | 🎴 Dou Dizhu · Kids Game Land | 137 | 0 | 0 |
| dr-mario | 💊 Dr. Mario · Kids Game Land | 265 | 1 | 0 |
| drawing | 🎨 Drawing Pad · Kids Game Land | 288 | 1 | 0 |
| duck-hunt | 🦆 Duck Hunt · Kids Game Land | 280 | 1 | 9507 |
| flags-quiz | 🌍 Flags Quiz · Kids Game Land | 350 | 0 | 0 |
| flappy-bird | 🐦 Flappy Bird · Kids Game Land | 237 | 1 | 7200 |
| flood-fill | Flood Fill · Kids Game Land | 410 | 0 | 0 |
| freecell | 🃏 FreeCell · Kids Game Land | 624 | 0 | 0 |
| frogger | 🐸 Frogger · Kids Game Land | 269 | 1 | 9014 |
| fruit-catch | 🍓 Fruit Catch · Kids Game Land | 207 | 0 | 0 |
| fruit-ninja | 🍉 Fruit Ninja · Kids Game Land | 198 | 1 | 0 |
| galaga | 🚀 Galaga · Kids Game Land | 429 | 1 | 0 |
| go | ⚪ Go (9x9) · Kids Game Land | 325 | 0 | 0 |
| go-fish | 🐟 Go Fish · Kids Game Land | 406 | 0 | 0 |
| gomoku | 🎱 Gomoku · Kids Game Land | 205 | 0 | 0 |
| hangman | 🙈 Hangman · Kids Game Land | 350 | 0 | 0 |
| hearts | ♥️ Hearts · Kids Game Land | 460 | 0 | 0 |
| helicopter | 🚁 Copter Cave · Kids Game Land | 348 | 1 | 0 |
| hidden-objects | 🖼️ Hidden Objects · Kids Game Land | 935 | 0 | 0 |
| jigsaw | 🧩 Emoji Jigsaw · Kids Game Land | 398 | 0 | 0 |
| kenken | 🧮 KenKen · Kids Game Land | 595 | 0 | 0 |
| laser-maze | 🔋 Laser Maze · Kids Game Land | 434 | 1 | 0 |
| light-cycles | 🏍️ Light Cycles · Kids Game Land | 491 | 1 | 11551 |
| lights-out | 💡 Lights Out · Kids Game Land | 200 | 0 | 0 |
| lode-runner | ⛏️ Lode Runner · Kids Game Land | 364 | 1 | 0 |
| ludo | Ludo · Kids Game Land | 87 | 1 | 12000 |
| lunar-lander | 🚀 Lunar Lander · Kids Game Land | 448 | 1 | 0 |
| mahjong-solitaire | 🀄 Mahjong Solitaire · Kids Game Land | 570 | 0 | 0 |
| mancala | 🥣 Mancala · Kids Game Land | 528 | 0 | 0 |
| mastermind | Mastermind · Kids Game Land | 478 | 0 | 0 |
| match-three | 🍬 Match Three · Kids Game Land | 398 | 0 | 0 |
| math-quiz | ➕ Math Quiz · Kids Game Land | 226 | 0 | 0 |
| maze | 🌀 Maze · Kids Game Land | 205 | 1 | 871 |
| memory-match | 🧠 Memory Match · Kids Game Land | 224 | 0 | 0 |
| minesweeper | 💣 Minesweeper · Kids Game Land | 275 | 0 | 0 |
| mini-golf | Mini Golf · Kids Game Land | 367 | 1 | 0 |
| nine-mens-morris | ⚫ Nine Men's Morris · Kids Game Land | 409 | 0 | 0 |
| nonogram | 🎨 Nonogram (Picross) · Kids Game Land | 369 | 0 | 0 |
| old-maid | 👻 Old Maid · Kids Game Land | 470 | 0 | 0 |
| othello | ⚫ Othello · Kids Game Land | 251 | 0 | 0 |
| pac-man | 👻 Pac-Man · Kids Game Land | 210 | 1 | 2156 |
| pair-link | 🍎 Pair Link · Kids Game Land | 401 | 0 | 0 |
| paperboy | 📰 Paperboy · Kids Game Land | 438 | 1 | 0 |
| peg-solitaire | 📕 Peg Solitaire · Kids Game Land | 360 | 0 | 0 |
| penalty-kick | Penalty Kick · Kids Game Land | 353 | 1 | 0 |
| piano | 🎹 Piano · Kids Game Land | 311 | 0 | 0 |
| piano-tiles | 🎹 Piano Tiles · Kids Game Land | 332 | 1 | 16800 |
| pinball | 🎯 Pinball · Kids Game Land | 151 | 1 | 8000 |
| pipe-puzzle | 🔧 Pipe Puzzle · Kids Game Land | 291 | 1 | 0 |
| plants-vs-zombies | Plants vs Zombies Super Edition | 5363 | 0 | 0 |
| pong | 🏓 Pong · Kids Game Land | 162 | 1 | 116 |
| puyo-pop | 🟣 Puyo Pop · Kids Game Land | 395 | 1 | 11200 |
| qix | 💠 Qix · Kids Game Land | 401 | 1 | 0 |
| retro-racers | Retro Racers - 2 Multiplayer | 582 | 1 | 0 |
| river-crossing | 🚤 River Crossing · Kids Game Land | 790 | 0 | 0 |
| robot-programming | 🤖 Robo Steps · Kids Game Land | 901 | 0 | 0 |
| rock-paper-scissors | ✊ Rock Paper Scissors · Kids Game Land | 255 | 0 | 0 |
| rubiks-cube | 🧦 Rubik's Cube · Kids Game Land | 316 | 0 | 0 |
| samegame | ⭐ SameGame (Star Pop) · Kids Game Land | 485 | 0 | 0 |
| simon-says | 🎵 Simon Says · Kids Game Land | 279 | 0 | 0 |
| ski-free | ⛷️ SkiFree · Kids Game Land | 385 | 1 | 0 |
| sliding-puzzle | 🧊 Sliding Puzzle · Kids Game Land | 218 | 0 | 0 |
| snake | 🐍 Snake · Kids Game Land | 331 | 1 | 1182 |
| snakes-and-ladders | 🎲 Snakes and Ladders · Kids Game Land | 566 | 0 | 0 |
| snap | 🃏 Snap! · Kids Game Land | 557 | 0 | 0 |
| soccer | ⚽ Soccer Rush · Kids Game Land | 357 | 1 | 0 |
| sokoban | 📦 Sokoban · Kids Game Land | 199 | 0 | 0 |
| solitaire | 🃏 Solitaire · Kids Game Land | 211 | 0 | 0 |
| space-invaders | 👾 Space Invaders · Kids Game Land | 207 | 1 | 883 |
| spelling-bee | 🐝 Spelling Bee · Kids Game Land | 489 | 0 | 0 |
| spider-solitaire | Spider | 0 | 1 | 0 |
| spot-the-difference | 🔎 Spot the Difference · Kids Game Land | 494 | 0 | 0 |
| stack-tower | Stack Tower · Kids Game Land | 426 | 1 | 8960 |
| sudoku | Sudoku | 108 | 1 | 0 |
| tangram | 🔺 Tangram · Kids Game Land | 278 | 1 | 0 |
| tennis | 🎾 Tennis · Kids Game Land | 279 | 1 | 0 |
| tetris | 🧩 Tetris · Kids Game Land | 248 | 3 | 860 |
| tic-tac-toe | ⭕ Tic-Tac-Toe · Kids Game Land | 193 | 0 | 0 |
| tower-defense | 🗼 Tower Defense · Kids Game Land | 77 | 0 | 0 |
| tower-of-hanoi | 🗼 Tower of Hanoi · Kids Game Land | 327 | 0 | 0 |
| traffic-jam | 🚗 Traffic Jam · Kids Game Land | 435 | 0 | 0 |
| trivia-quiz | 🧠 Trivia Quiz · Kids Game Land | 327 | 0 | 0 |
| typing-race | ⌨️ Typing Race · Kids Game Land | 214 | 0 | 0 |
| ultimate-ttt | Ultimate Tic-Tac-Toe · Kids Game Land | 355 | 0 | 0 |
| uno | 🃏 Uno · Kids Game Land | 567 | 0 | 0 |
| virtual-pet | 🐾 Virtual Pet · Kids Game Land | 420 | 0 | 0 |
| whack-a-mole | 🔨 Whack-a-Mole · Kids Game Land | 235 | 0 | 0 |
| word-scramble | 🔤 Word Scramble · Kids Game Land | 435 | 0 | 0 |
| word-search | 🔍 Word Search · Kids Game Land | 575 | 0 | 0 |
| wordle | 🟩 Wordle · Kids Game Land | 306 | 0 | 0 |
| xiangqi | Xiangqi | 97 | 0 | 0 |
| zuma | 🐍 Zuma · Kids Game Land | 303 | 1 | 12694 |
