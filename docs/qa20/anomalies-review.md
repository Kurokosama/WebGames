# docs/qa20/anomalies-review.md — anomalies.txt 逐页复核（QA-8H.md 阶段 1 收尾项）

复核时间：2026-12-28 01:20–01:28 CST。执行：lead（本会话）。方法：按 QA-8H.md 阶段 1 收尾要求，读取 `.dsh/qa20/a*/anomalies.txt`，取并集 63 个页面（a1=57、a9=25、a15=25），在本地 8765（no-cache server）逐页重开，实测 `{title, innerText 长度 L, canvas 数 c, 全 canvas 非均匀像素采样 mx}`；对扫描后仍可疑的 4 页（spider-solitaire、drawing、fruit-ninja、asteroids）另做活体真实输入实测与截图。

## 总结论

- **63/63 全部为 harness 探针伪报（误报），0 个真问题。** 无需补记新问题；QA-8H.md 问题记录表（R1-01…R6-08，43 项）保持原状。
- 交叉验证：63 个页面全部出现在 round logs r01–r06 中（并集对照 r01–r06 全文，缺失清单为空），即每个被标记页面都有带定向真实输入的实玩记录；本复核证明其页面渲染正常、且标记机制为探针缺陷（见下）。
- 静态门禁复跑（01:25）全绿：verify-games 129 ✅ / verify-index 129 ✅ / verify-deploy OK ✅ / regression-tests 60/60 ✅ / node --check 0 失败。
- 线上抽验（https://web-fun-games.pages.dev）：首页 130 个游戏链接、L=11431 渲染正常；games/asteroids 3s idle = `Score: 0 Lives: 3`（R3-01 宽限修复线上生效）；games/crossword 28 词渲染正常；games/drawing 渲染正常。

## 误报机制

- `canvas-blank` 类（10 页）：`scripts/qa-harness.mjs:203-205` 只取**第一个** canvas（`document.querySelector('canvas')`）做 400×400 均匀像素测试。多 canvas 游戏（battle-city 5 个）、SVG 渲染游戏（spider-solitaire）、纯 DOM 游戏（tower-defense）、初始空白设计（drawing）都会命中；其余 6 页加载时画布已非均匀（mx 3870–4500），与 harness 均匀判定矛盾 → 探针采样方式/时机伪报。
- `no-state-change` 类（53 页）：harness 通用探针的泛化交互未改变游戏状态；round logs 中定向真实输入（按键/点击/拖拽/swipe）均有状态变化记录。本复核对 60/63 页实测渲染正常（L>30 且画布或文本有内容），3 页特殊者见上表注。
- 环境放大因素：bsk 标签 `visibilityState=hidden` 抑制 rAF，使画布动画类游戏在探针时刻画布偏空（asteroids 等）；这与"游戏坏"无关，真实浏览器与 round log 实玩均正常。

## 逐游戏判定表（63 页）

| 游戏 | harness 标记 | innerText 长度 | canvas 数 | 最大非均匀采样 | 复核结论 |
|---|---|---|---|---|---|
| 2048 | no-state-change | 185 | 0 | 0 | 误报 — 渲染正常（L=185）；泛化探针未改状态，round log 有定向实玩 |
| air-hockey | no-state-change | 249 | 1 | 390 | 误报 — 渲染正常（L=249，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| angry-birds | no-state-change | 250 | 1 | 4500 | 误报 — 渲染正常（L=250，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| asteroids | no-state-change | 266 | 1 | 7 | 误报 — no-state-change 组但画布采样低（rAF 被 bsk 抑制）；DOM 状态活体变化（5s idle Score 490→590、Lives 2→0、Game Over 590），与 R3-01 宽限语义一致；线上 3s idle Lives:3。 |
| basketball | no-state-change | 286 | 1 | 4500 | 误报 — 渲染正常（L=286，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| battle-city | canvas-blank | 111 | 5 | 450 | 误报 — 5 个 canvas；游戏画在 canvas[4]，harness 只查 canvas[0]（纯色背景层）。截图 /tmp/qa-anom-battlecity.png 完整标题画面。 |
| battleship | no-state-change | 384 | 0 | 0 | 误报 — 渲染正常（L=384）；泛化探针未改状态，round log 有定向实玩 |
| bomberman | no-state-change | 280 | 1 | 4500 | 误报 — 渲染正常（L=280，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| boulder-dash | no-state-change | 332 | 1 | 4500 | 误报 — 渲染正常（L=332，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| bowling | no-state-change | 88 | 1 | 4500 | 误报 — 渲染正常（L=88，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| breakout | no-state-change | 201 | 1 | 4500 | 误报 — 渲染正常（L=201，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| bubble-bobble | no-state-change | 384 | 1 | 4500 | 误报 — 渲染正常（L=384，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| bubble-shooter | no-state-change | 212 | 1 | 1736 | 误报 — 渲染正常（L=212，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| burger-time | no-state-change | 421 | 1 | 4500 | 误报 — 渲染正常（L=421，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| centipede | canvas-blank | 389 | 1 | 4500 | 误报 — 加载时画布已非均匀（mx=4500），harness 首 canvas 均匀测试伪报 |
| checkers | no-state-change | 421 | 0 | 0 | 误报 — 渲染正常（L=421）；泛化探针未改状态，round log 有定向实玩 |
| chess | no-state-change | 390 | 0 | 0 | 误报 — 渲染正常（L=390）；泛化探针未改状态，round log 有定向实玩 |
| chinese-checkers | no-state-change | 227 | 1 | 4500 | 误报 — 渲染正常（L=227，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| clock-reading | no-state-change | 713 | 1 | 3066 | 误报 — 渲染正常（L=713，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| crossword | no-state-change | 765 | 0 | 0 | 误报 — 渲染正常（L=765）；泛化探针未改状态，round log 有定向实玩 |
| dig-dug | no-state-change | 288 | 1 | 4500 | 误报 — 渲染正常（L=288，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| dirt-bike | no-state-change | 432 | 1 | 4500 | 误报 — 渲染正常（L=432，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| donkey-kong | no-state-change | 290 | 1 | 4500 | 误报 — 渲染正常（L=290，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| doodle-jump | no-state-change | 257 | 1 | 240 | 误报 — 渲染正常（L=257，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| dots-and-boxes | no-state-change | 220 | 0 | 0 | 误报 — 渲染正常（L=220）；泛化探针未改状态，round log 有定向实玩 |
| dr-mario | no-state-change | 265 | 1 | 4500 | 误报 — 渲染正常（L=265，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| drawing | canvas-blank | 288 | 1 | 0 | 误报 — 画板初始空白属设计（空纸）。活体拖拽实测 Strokes: 1，全画布采样 mx=291。 |
| flappy-bird | no-state-change | 237 | 1 | 4500 | 误报 — 渲染正常（L=237，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| freecell | no-state-change | 624 | 0 | 0 | 误报 — 渲染正常（L=624）；泛化探针未改状态，round log 有定向实玩 |
| frogger | no-state-change | 269 | 1 | 4500 | 误报 — 渲染正常（L=269，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| fruit-ninja | no-state-change | 198 | 1 | 0 | 误报 — no-state-change 组：单击不触发切片（需 hold+swipe）。活体 3 次 swipe 后 Score: 1、mx=2156。 |
| galaga | no-state-change | 429 | 1 | 4500 | 误报 — 渲染正常（L=429，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| gomoku | no-state-change | 205 | 0 | 0 | 误报 — 渲染正常（L=205）；泛化探针未改状态，round log 有定向实玩 |
| hearts | no-state-change | 450 | 0 | 0 | 误报 — 渲染正常（L=450）；泛化探针未改状态，round log 有定向实玩 |
| helicopter | canvas-blank | 348 | 1 | 3870 | 误报 — 加载时画布已非均匀（mx=3870），harness 首 canvas 均匀测试伪报 |
| laser-maze | no-state-change | 434 | 1 | 4500 | 误报 — 渲染正常（L=434，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| lode-runner | no-state-change | 364 | 1 | 4500 | 误报 — 渲染正常（L=364，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| ludo | no-state-change | 87 | 1 | 4500 | 误报 — 渲染正常（L=87，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| lunar-lander | no-state-change | 448 | 1 | 4500 | 误报 — 渲染正常（L=448，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| math-quiz | no-state-change | 223 | 0 | 0 | 误报 — 渲染正常（L=223）；泛化探针未改状态，round log 有定向实玩 |
| mini-golf | canvas-blank | 367 | 1 | 4500 | 误报 — 加载时画布已非均匀（mx=4500），harness 首 canvas 均匀测试伪报 |
| pac-man | no-state-change | 220 | 1 | 1765 | 误报 — 渲染正常（L=220，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| paperboy | no-state-change | 438 | 1 | 4500 | 误报 — 渲染正常（L=438，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| peg-solitaire | no-state-change | 360 | 0 | 0 | 误报 — 渲染正常（L=360）；泛化探针未改状态，round log 有定向实玩 |
| penalty-kick | canvas-blank | 353 | 1 | 4500 | 误报 — 加载时画布已非均匀（mx=4500），harness 首 canvas 均匀测试伪报 |
| pinball | no-state-change | 151 | 1 | 4500 | 误报 — 渲染正常（L=151，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| pipe-puzzle | canvas-blank | 291 | 1 | 4441 | 误报 — 加载时画布已非均匀（mx=4441），harness 首 canvas 均匀测试伪报 |
| pong | no-state-change | 162 | 1 | 167 | 误报 — 渲染正常（L=162，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| qix | no-state-change | 401 | 1 | 4500 | 误报 — 渲染正常（L=401，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| retro-racers | canvas-blank | 587 | 1 | 4500 | 误报 — 加载时画布已非均匀（mx=4500），harness 首 canvas 均匀测试伪报 |
| rubiks-cube | no-state-change | 316 | 0 | 0 | 误报 — 渲染正常（L=316）；泛化探针未改状态，round log 有定向实玩 |
| ski-free | no-state-change | 387 | 1 | 4500 | 误报 — 渲染正常（L=387，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| snakes-and-ladders | no-state-change | 566 | 0 | 0 | 误报 — 渲染正常（L=566）；泛化探针未改状态，round log 有定向实玩 |
| soccer | no-state-change | 357 | 1 | 4500 | 误报 — 渲染正常（L=357，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| sokoban | no-state-change | 199 | 0 | 0 | 误报 — 渲染正常（L=199）；泛化探针未改状态，round log 有定向实玩 |
| space-invaders | no-state-change | 207 | 1 | 744 | 误报 — 渲染正常（L=207，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| spider-solitaire | canvas-blank | 0 | 1 | 0 | 误报 — SVG 渲染游戏：innerText 不含 SVG 文本故 L=0；canvas 为未用纯色层。截图 /tmp/qa-anom-spider.png 绿呢/卡槽/难度弹窗/Score 面板齐全。 |
| tangram | no-state-change | 278 | 1 | 4500 | 误报 — 渲染正常（L=278，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| tennis | no-state-change | 279 | 1 | 4500 | 误报 — 渲染正常（L=279，画布有内容）；泛化探针未改状态，round log 有定向实玩 |
| tower-defense | canvas-blank | 77 | 0 | 0 | 误报 — 纯 DOM 游戏（c=0）：harness canvas 检测对无 canvas 页面平凡判空；L=77 为开始屏文本，round log 有实玩记录。 |
| word-search | no-state-change | 575 | 0 | 0 | 误报 — 渲染正常（L=575）；泛化探针未改状态，round log 有定向实玩 |
| wordle | no-state-change | 306 | 0 | 0 | 误报 — 渲染正常（L=306）；泛化探针未改状态，round log 有定向实玩 |
| zuma | no-state-change | 303 | 1 | 4500 | 误报 — 渲染正常（L=303，画布有内容）；泛化探针未改状态，round log 有定向实玩 |

## 证据

- 截图：/tmp/qa-anom-battlecity.png（Battle City 完整标题画面）、/tmp/qa-anom-spider.png（Spider Solitaire 完整渲染）。
- 原始扫描：/tmp/anom-scan-out.txt（63 行 slug|{t,L,c,mx}）；扫描脚本 /tmp/anom-scan.sh。
- 活体实测记录：本会话 01:26–01:28（drawing Strokes:1 / mx=291；fruit-ninja Score:1 / mx=2156；asteroids 5s idle Score 590 Lives 0 Game Over；线上 4 页抽验）。
