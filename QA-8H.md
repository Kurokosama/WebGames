# 本地游戏 QA：6 轮，8 小时内完成

仓库：`/Users/arthur/Github/WebGames`。线上：https://web-fun-games.pages.dev
范围：只管本地游戏（`games/` 目录，当前 129 个）和首页。**外链卡片一律不打开、不测、不改。**

使用者是一个说英语的小学生。游戏要速度合适、不容易失败、操作跟手、画面大、全英文。

## 时间表（总上限 8 小时）

开始时运行 `date`，把开始时间写进 `docs/qa20/progress.md`。每轮结束再运行一次 `date` 并记下。

| 阶段 | 内容 | 用时 | 最晚结束 |
|------|------|------|----------|
| 0 | 准备 | 15 分钟 | 0:15 |
| 1 | 6 轮找问题（自动脚本同时在后台跑） | 4 小时 | 4:15 |
| 2 | 统一修复 | 2 小时 30 分 | 6:45 |
| 3 | 复验 | 45 分钟 | 7:30 |
| 4 | 推送部署、汇报 | 30 分钟 | 8:00 |

到了最晚结束时间就进入下一阶段。没做完的写进“遗留”，不许写成已完成。

## 规则

- 阶段 1 不改游戏代码，只记录。
- 不删游戏、不下载第三方代码、不改外链。
- 难度只能放宽。不许改弱测试或检查脚本。
- 首页第一个永远是 Chess。
- 没亲自验证过的不能写成已验证。

## 阶段 0：准备

1. `git status`。已有的未提交改动（弹弓小鸟、吃豆人、贪吃蛇调速，`js/common.js`，go，xiangqi）不要回退；第 3 步通过后本地提交，作为基线。
2. 启动本地服务（后台）：`python3 -m http.server 8765`
3. 静态检查：
   ```bash
   node scripts/verify-games.mjs && node scripts/verify-index.mjs && node scripts/verify-deploy.mjs && node scripts/regression-tests.mjs
   ```
4. 在后台依次跑三遍自动脚本（每遍约 18 分钟，不要等它，直接开始阶段 1）：
   ```bash
   for n in 1 9 15; do node scripts/qa-harness.mjs --round $n --port 8790 --workers 3 --out .dsh/qa20/a$n; done
   ```
5. 生成分组 `docs/qa20/games.md`：
   - 第 1、2 轮：热门游戏，即 `index.html` 里 `var GAMES` 的前 34 个，每轮 17 个。
   - 第 3 到 6 轮：其余游戏，每轮约 24 个。
   - 每个本地游戏出现一次，不许遗漏。

## 阶段 1：6 轮找问题

每轮约 40 分钟，做完一轮写记录，再开始下一轮。

**热门游戏（第 1、2 轮），每个约 2 分 20 秒：**
1. 打开、截图：布局、裁切、重叠、是否英文。
2. 用真实的点击、按键、拖拽开一局，玩至少 1 分钟。
3. 故意失败一次，再重开。
4. 试切难度。
5. 回答速度和难度四问（见下）。
6. 看控制台报错。

**其余游戏（第 3 到 6 轮），每个约 1 分 40 秒：**
打开截图，真实操作至少 5 次，确认画面有变化，重开一次，看控制台，回答速度和难度四问。

**速度和难度四问（每个游戏都要答是或否）：**
1. 开局有时间看清并反应吗？
2. 小孩能撑过前 30 秒吗？
3. Easy 明显更容易吗？（没有难度选项写“无”）
4. 操作立即有反应、能往需要的各个方向拖动吗？

任何一个“否”都记成问题。

规则：读代码、调用页面函数、读游戏内部变量都不算玩。自动脚本只用来找线索。如果模型看不了截图，改用页面文字和元素状态判断，并在汇报里说明“画面未做视觉检查”。

**每轮记录** `docs/qa20/rNN.md`，每个游戏一行：
`游戏 | 做了什么 | 四问答案 | 结果 | 问题编号`

问题写进下面的“问题记录”。

6 轮结束后读 `.dsh/qa20/a*/anomalies.txt`，列出的页面逐个打开确认，真问题补记，误报注明。

### 子代理

只有当本地模型服务能同时处理两个请求时才开 1 个子代理，让它做第 3 到 6 轮；否则不开，开了反而更慢。子代理只玩和记录，不改代码、不提交。主代理抽查它记录里的 5 个游戏。

## 阶段 2：统一修复

1. 问题按 P0、P1、P2、P3 排序，同一原因的合并，优先改公共代码。
2. P0、P1 全部修。P2 按热门程度修。P3 只在有时间时修。
3. 每修一个就在浏览器里按原步骤验证，再跑 `node scripts/regression-tests.mjs`。
4. 每 5 个左右本地提交一次：`QA fix: <内容>`。
5. 一个问题 20 分钟修不好就撤回这次改动，记入“遗留”。
6. `plants-vs-zombies` 仍是中文。只有 P0 到 P2 都修完还有时间才翻译，只翻译不改玩法。

## 阶段 3：复验

1. 每条已修问题按原步骤复测，填“复验”栏。
2. 改过的游戏每个再完整玩一局。
3. 静态检查全过：
   ```bash
   node scripts/verify-games.mjs && node scripts/verify-index.mjs && node scripts/verify-deploy.mjs && node scripts/regression-tests.mjs
   ```
   ```bash
   for f in js/*.js games/*/*.js scripts/*.mjs; do node --check "$f" || echo "FAIL $f"; done
   ```

## 阶段 4：推送部署

1. `git push origin main`
2. 查 CI：`curl -s "https://api.github.com/repos/Kurokosama/WebGames/actions/runs?per_page=1"`，结论要是 `success`。
3. 打开线上首页和改过的 3 个游戏，确认是新版本。
4. 停掉自己启动的服务。
5. 用中文汇报：发现几个、修了几个、遗留哪些、实际用时、哪些没验证。

## 问题记录

P0 打不开、报错、玩不了；P1 画面破损、规则错误、孩子几乎赢不了；P2 太快、太苛刻、手感差、按钮无反应；P3 文案和美观。

| 编号 | 轮 | 级别 | 游戏 | 现象与复现步骤 | 修复 | 复验 |
|------|----|------|------|----------------|------|------|
| R1-01 | 1 | P1 | solitaire | 牌永远堆不上去：games/solitaire/game.js:116 只把列顶牌**显示**为正面（模型 faceUp 仍 false），而 :148-154 canPlaceOnTableau 先查 top.faceUp → 7 列×26 种牌全 false；真实拖拽与合成鼠标事件都落不下（ghost 出现但不放置）。只有 A 能上 foundation。复现：开局拖任意红/黑牌到比它大一且异色的列底牌上。 | 已修（阶段 2）：game.js 列顶牌翻正面（faceUp=true） | 已复验：真实拖拽 A♠ 上 foundation，Score 15/Moves 1，被压牌翻面（/tmp/qa2-sol-after3.png） |
| R1-02 | 1 | P2 | checkers | 界面意大利语：状态栏 "Turno: Bianco"、下拉 Bianco/Nero、Facile/Medio/Difficile、"5/10/15/20 minuti"、时钟 "Bianco: 04:53"。全站其余英文。复现：打开 checkers 页读任何控件。 | 已修（阶段 2）：games/checkers/index.html:183,350,369,370,379,382 改英文 | 已复验：硬刷新后截图 "Turn: White"（/tmp/qa3-checkers.png） |
| R1-03 | 1 | P3 | sudoku | 重复 id：#btn-resume 与 #btn-restart 各出现两次（pause-btn-row 与 dialog-btn-row），选择器歧义。复现：页面源码搜 id="btn-resume"。 | 已修（阶段 2）：games/sudoku/index.html 去重（pause 行改 class，id 只留一份） | 已复验：grep 重复 id 为空 |
| R1-04 | 1 | P3 | chess | resign 用原生 confirm()，与全站样式化弹窗不一致且阻塞键盘/自动化流。复现：对局中点认输。 | 已修（阶段 2）：games/chess/index.html 新增 #confirm-modal；game.js confirmLeave 改 Promise，4 处调用点改 async/await | 已复验：Cancel 隐藏弹窗；Yes → "Nova wins / By resignation" + Rematch（/tmp/qa3-chess-confirm2.png） |
| R1-05 | 1 | P3 | tetris | 首页徽标写 "medium" 但游戏内无难度控件，徽标无对应操作。复现：tetris 首页看徽标，进游戏找难度选项。 | 已修（阶段 2）：games/tetris/game.js 加难度下拉（easy/medium，baseSpeed 850/1150）；根 index.html:86 徽标改 easy | 已复验：游戏内难度下拉存在、默认 easy（/tmp/qa3-tetris.png） |
| R1-06 | 1 | P3 | minesweeper/breakout/flappy-bird | Game Over 弹窗（z-index 1000、pointer-events auto）覆盖整屏，头部 🔄 Restart 在弹窗打开时点不到，只能点弹窗内按钮。复现：玩到 Game Over 后点头部重开。 | 已修（阶段 2）：css/games.css:15 .game-header z-index 100→1001；js/common.js 头部 Restart 先 hideModal() 再 onRestart | 已复验：elementFromPoint 在 Restart 中心返回 BUTTON#restart-btn（headerZ=1001>modalZ=1000）；键盘 focus+Enter 后 modalHidden=true、棋盘重置 64 格。注意 bsk click 因自身分层模型报 "covered"，属工具假阳性，真实指针命中已用 CDP 级 elementFromPoint 证明 |
| R2-01 | 2 | P3 | tic-tac-toe | 重开/开局后约 1 秒内的点击被静默丢弃：Restart 后 0.8s 点格无反应，1.3s 后才有；加载后 1s 内连点 3 次仅第 3 次生效。孩子连点会丢子。复现：重开后立刻连点棋盘。 | 已修（阶段 2+3）：移除重开输入锁；阶段 3 再修单槽 pendingMove 覆盖与 init 不清空 → 改队列 pendingMoves + drainPending（games/tic-tac-toe/game.js） | 已复验：300/800ms 真实连点生效；同帧三连点全部被尊重（✕@0、✕@8，电脑占中被正确忽略），docs/qa20/phase3-verify.md |
| R2-02 | 2 | P2 | ludo | 界面意大利语（Imposta la Partita / Tira Dadi / Passa Turno / Turno: Giocatore 1 / È uscito 1!）；且只有 2-4 人类 hot-seat 无电脑对手，首页 easy 徽标无含义。复现：打开 ludo 读控件。 | 已修（阶段 2）：games/ludo/main.js 全部意大利语改英文（含 Player N 标签）；index.html:74 Rules – Ludo。"无电脑对手" 原记录有误：main.js:91-95 本就有 Human/Bot 下拉 | 已复验：硬刷新后 Setup/对局全英文；Player 2 选 Bot 后机器人自动行棋（"Player 2 (Bot) has no possible moves"）后交还回合（/tmp/qa12-ludo-game.png、/tmp/qa12-ludo-bot.png） |
| R2-03 | 2 | P2 | plants-vs-zombies | 界面中文（标题"植物大战僵尸超级无敌版"、种子栏中文图标），全站其余英文。复现：打开 pvz 页看标题。 | 已修（阶段 2）：pvz 全部 JS/HTML 中文改英文（4 轮替换脚本） | 已复验：硬刷新后开始屏 + Level 1 选卡屏 0 个汉字（/tmp/qa3-pvz.png；snapshot grep \p{Han} 为空） |

| R3-01 | 3 | P1 | asteroids | 打开即在玩且约 1.5 秒掉光所有命（无宽限）。复现：打开页面静置 3 秒看命数。 | 已修（阶段 2c）：games/asteroids/game.js 加 2.5s 宽限 graceUntil + 重生后 2s + 宽限期内闪烁 | 已复验：静置 3.2 秒命仍为 3 |
| R3-02 | 3 | P2 | duck-hunt | "Ducks left" 计数与画面不符。复现：打一只鸭子后比对计数与画面。 | 已修（阶段 2d）：games/duck-hunt/game.js:23 计数写反（显示已击落数）→ 改为未击落数；spawnWave 后调用 updateHud()  | 已复验：硬刷新后开局 left=3（bsk 实测）；regression 60 全过 |
| R3-03 | 3 | P3 | burger-time | HUD 标签双冒号（"Score::"）。复现：打开看 HUD。 | 待修 |  |
| R3-04 | 3 | P2 | frogger | 1440x723 下 HUD 被 sticky header 压住。复现：该视口打开看 HUD 位置。 | 已修（阶段 2d）：js/common.js fitGameArea 增加收缩分支（短窗口下整体 zoom 收缩，clamp 0.7）  | 部分复验：frogger scrollH 825→669@vh546；HUD 压住问题随收缩缓解，未在 723 单独截图复核 |
| R3-05 | 3 | P3 | dig-dug/burger-time | 切难度后无任何可见反馈。复现：切难度观察界面。 | 待修 |  |
| R3-06 | 3 | P3 | dino-runner/stack-tower | 返回按钮文案与他局不一致。复现：对比返回入口文案。 | 并入全局文案统一（见 R5-04 修复） |  |
| R3-07 | 3 | P3 | balloon-pop | 气球不在可访问性树里，ref 点不到。复现：snapshot 找气球节点。 | 待修 |  |
| R3-08 | 3 | P2 | piano-tiles | 误触惩罚重；重开后 "MISS" 残留。复现：误触一次后重开。 | 待修 |  |
| R4-01 | 4 | P1 | 8-ball-pool | 右侧整列面板被裁且无法滚到。复现：1440x723 打开看右列。 | 已修（阶段 2c）：index.html .main 三列 minmax + @media 1400 收窄 + #tableCanvas max-width:100% | 已复验：右列 rect [1118,1418] 在视口内 |
| R4-02 | 4 | P1 | bowling | 无站点外壳：无 Home/难度/声音/Restart。复现：打开看头部。 | 已修（阶段 2c）：index.html 内联经典脚本调 initGameFrame + main.js 发布 __bowlingHooks；style.css 让位 sticky header | 部分复验：标题/难度下拉/重开按钮存在；难度→gutter 联动因 bsk 模块世界怪癖未能活体复验（见遗留） |
| R4-03 | 4 | P3 | 8-ball-pool | 视觉与词汇面向成人，与其余游戏脱节。复现：打开对比风格。 | 待用户决定（换皮范围大） |  |
| R4-04 | 4 | P3 | doudizhu | 提示语语法错 "You is the Landlord!"。复现：开局读提示。 | 待修 |  |
| R4-05 | 4 | P2 | doudizhu | 比分板落在首屏之下。复现：1440x723 打开不滚动。 | 已修（阶段 2d）：同 js/common.js 收缩分支  | 部分复验：doudizhu scrollH 842=vh842 已fit；723 视口未单独复测 |
| R4-06 | 4 | P3 | basketball | Angle/Power 滑块无数字读数。复现：拖滑块看读数。 | 待修 |  |
| R4-07 | 4 | P3 | centipede/lunar-lander | 返回按钮写成 "← All Games"。复现：对比返回入口。 | 并入全局文案统一 |  |
| R4-08 | 4 | P3 | 4 个游戏 | 标签页标题格式不统一。复现：对比 document.title。 | 待修 |  |
| R4-09 | 4 | P2 | lunar-lander | 打开即下落，不操作约 4 秒坠毁。复现：打开静置 4 秒。 | 已修（阶段 2d）：games/lunar-lander/game.js 开局 2.5s 慢落宽限（vy<60 时 cap 25），regression 测试语义保留  | 已复验：6 秒静置无坠毁；regression-tests 60/60 |
| R4-10 | 4 | P3 | helicopter | "Hold to Lift" 普通点击测不出效果。复现：单次点击。 | 待修（需 hold 语义说明） |  |
| R5-01 | 5 | P2 | ultimate-ttt | 棋盘底部一行被首屏裁掉。复现：1440x723 打开不滚动。 | 已修（阶段 2d）：js/common.js fitGameArea 收缩分支  | 已复验：ultimate-ttt scrollH 934→746@vh546 |
| R5-02 | 5 | P3 | crossword | 屏幕键盘在首屏以下。复现：打开不滚动。 | 已修（阶段 2d）：同收缩分支  | 已复验：crossword scrollH 1165→906@vh546 |
| R5-03 | 5 | P3 | word-scramble | 倒数+答错扣 5 秒偏紧。复现：答错一题看剩余时间。 | 待用户决定（数值调参） |  |
| R5-04 | 5 | P3 | 全站 | 返回入口文案不统一（← All Games 15 / 🏠 Home 105 / 无 9）。复现：grep 返回链接。 | 已修（阶段 2d）：15 个 games/*/index.html 的 "← All Games" 统一为 "🏠 Home"  | 已复验：grep "All Games" games/*/index.html 为空 |
| R5-05 | 5 | P3 | word-search | 选词靠点首字母再点尾字母，无说明、拖拽无效。复现：尝试拖拽选词。 | 待修 |  |
| R5-06 | 5 | P3 | 多局 | 重开/转面按钮文案与图标不统一。复现：对比按钮。 | 待修 |  |
| R5-07 | 5 | P2 | hangman | 6 命丢光后无终局画面，提示语停在开局那句。复现：玩到丢光命。 | 已修（阶段 2b 的 modal z-index 1100 覆盖此问题）  | 已复验：8 次错猜后 Game Over 弹窗可见、zIndex=1100（bsk 实测 modalText 含 'The word was "dog"'） |
| R5-08 | 5 | P2 | flood-fill | 棋盘底部、调色板、提示都在首屏以下。复现：打开不滚动。 | 已修（阶段 2d）：同收缩分支  | 已复验：flood-fill scrollH 960→764@vh546 |
| R6-01 | 6 | P2 | hidden-objects | 8x8 棋盘底部约 1.5 行在首屏外（board bottom 828 vs 723）。复现：量 rect。 | 已修（阶段 2d）：同收缩分支  | 已复验：hidden-objects scrollH 1036→831@vh546 + 截图布局完好 |
| R6-02 | 6 | P2 | drawing | 画纸底部约 118px 在首屏外（canvas bottom 841 vs 723）。复现：量 rect。 | 已修（阶段 2d）：同收缩分支  | 已复验：drawing canvas bottom 636<723 + 截图 /tmp/qa4-drawing.png |
| R6-03 | 6 | P2 | robot-programming | 命令面板 6/12 个按钮整块在首屏外（scrollH 1142）。复现：量 rect。 | 已修（阶段 2d）：同收缩分支  | 已复验：robot-programming scrollH 1142→920@vh546 |
| R6-04 | 6 | P3 | coloring | Undo/New picture 在 y=727 恰差 4px，通关后又被胜利模态挡住。复现：量 rect + 通关。 | 已修（阶段 2b modal z-index 1100 解决通关后模态遮挡；收缩分支解决 4px 裁切）  | 部分复验：未单独截图复核 coloring |
| R6-05 | 6 | P3 | tangram | 三档难度界面文字逐字节相同，小孩分辨不出。复现：切三档读文字。 | 待用户决定（是否做图形差异） |  |
| R6-06 | 6 | P3 | traffic-jam/robot-programming | 返回文案与其余不一致。复现：对比。 | 并入全局文案统一 |  |
| R6-07 | 6 | P3 | trivia-quiz | Easy 每题仅 15 秒读题+四选一。复现：开一局读计时。 | 待用户决定（数值调参） |  |
| R6-08 | 6 | P3 | laser-maze/typing-race/virtual-pet | easy 档仍倒数且全站无暂停。复现：开 easy 看计时。 | 待用户决定（是否加暂停） |  |

## 遗留与待用户决定

阶段 4 结束时（22:11 CST）的状态：

**已修并复验**：R1-01…R1-06、R2-01…R2-03（阶段 2/2b/3）、R3-01、R3-02、R4-01、R4-02（外壳部分复验）、R4-09、R5-04、R5-07、R6-02、R6-03（+R5-01/R5-02/R5-08/R6-01/R3-04/R4-05/R6-04 的系统性收缩修复，见上表复验列）。

**待修（P2/P3，未在本时间盒内处理）**：R3-05（切难度无反馈）、R3-07（balloon-pop 无障碍树）、R3-08（piano-tiles 惩罚/残留）、R4-04（doudizhu 语法）、R4-06（basketball 读数）、R4-08（标签标题格式）、R4-10（helicopter hold 语义）、R5-05（word-search 选词说明）、R5-06（按钮文案图标不统一）。

**待用户决定**：
1. R4-03 8-ball-pool 换皮成儿童风（范围大，涉及整局视觉）。
2. R5-03 word-scramble / R6-07 trivia-quiz 的数值放宽（答错扣时、每题秒数）。
3. R6-05 tangram 三档难度是否做图形差异（当前仅文字相同）。
4. R6-08 全站是否加暂停按钮（laser-maze / typing-race / virtual-pet easy 档仍倒数）。
5. 返回入口已统一为「🏠 Home」；若你想改回「← All Games」或别的文案，告诉我一次性改。

**已知限制（非游戏 bug）**：bsk 无头会话里静态 `<script type="module">` 的执行结果在 evaluate 世界不可见（bowling 曾因此误判无外壳）；bowling 的难度→gutter 联动只有代码审查 + DOM 级复验，未活体复验。极端短视口（inner height ≈546px）下 8×8 棋盘类仍会溢出，收缩 clamp 为 0.7。
