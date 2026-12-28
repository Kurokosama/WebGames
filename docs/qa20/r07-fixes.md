# r07 修复记录（QA 条目修复 + 浏览器复验）

- 开始：2026-12-27 22:51 CST ／ 结束：2026-12-27 23:12 CST（America/Chicago）
- 范围：lead 下发的 9 个 QA 条目（m01106）。阶段=修复：允许改游戏代码；**未 git add / 未 git commit**。
- 复验方式：全部用 bsk 真实输入（click / drag / press / select）+ `bsk read`（无 JS 的 DOM 读）+ 截图；动画 canvas 页上 `bsk eval/press` 的 strict observation 会立刻失效，故状态确认改用 `bsk read` 与截图。
- 缓存说明：python http.server 无缓存头但浏览器仍缓存 js/css；改过的 `game.js`/`style.css` 引用已加 `?v=r7`/`?v=r8` 查询串，页面用 `?v=N` 刷新。

## FIX-01 斗地主语法 "You is" → "You are"（P3）
- 改动：`games/doudizhu/index.html:791` 原 ``showMessage(`${landlord === 0 ? 'You' : ...} is the Landlord!`)`` → 玩家分支改为 `'You are the Landlord!'`，Bot 分支保留 "is the Landlord!"（语法正确）。
- 复验：真实对局触发地主判定后截图 `/tmp/qa-sub/doudizhu-after-r404.png`，消息行显示 "You are the Landlord!"。

## FIX-02 dig-dug / burger-time 切难度无可见反馈（P2）
- 改动：
  - `games/dig-dug/game.js:304` 加 `cap()`、`:307` 加 `qaToast(text)`（页面底部 fixed 黑底 toast，1.8s 自动淡出）、`:326` `onDifficulty` 调 `qaToast('⛏️ Difficulty: ' + cap(d))`。
  - `games/burger-time/game.js:549` 同名 `qaToast`、`:576` `qaToast('🍔 Difficulty: ' + cap(d) + ' · N chefs')`（把 chef 数一起说出来）。
- 复验：`bsk select` 切到 Hard 后截图 `/tmp/qa-sub/dig-dug-r305-toast.png`（toast "⛏️ Difficulty: Hard" 可见）与 `/tmp/qa-sub/burger-time-r305-toast.png`（toast "🍔 Difficulty: Hard · 3 chefs"，画面同步出现 3 个厨师）。

## FIX-03 piano-tiles 误触惩罚过重 + 重开残留 MISS（P2）
- 改动：`games/piano-tiles/game.js:43` 新增 `state.missCd`；`:122-123` 与 `:154-155` 冷却 1.0s 内的第二次 MISS 只闪 "MISS" 不扣命不断 combo；`:175` 每帧递减冷却；combo 断裂由 `=0` 改为 `Math.floor(combo/2)`（减轻惩罚）；`init` 里 `clearTimeout(state.popTimer)` + `$('#combo-pop').className='combo-pop'` 清残留。
- 复验：真实等到 `combo-pop` 出现 "MISS"（lives ♥♥♥♥♡）后 `bsk click #restart-btn` → 读回 `#combo-pop` class 变回 `combo-pop`、lives ♥♥♥♥♥、score 0、`state.missCd`=0。截图 `/tmp/qa-sub/piano-tiles-r308-after-restart.png`。
- 诚实备注：combo 连击的"计时打击"未用工具成功捕获（eval→press 延迟 ~0.8s 大于判定窗口），combo 减半逻辑以代码+冷却读数佐证，未单独截图。

## FIX-04 basketball Angle/Power 无数字读数（P2）
- 改动：`games/basketball/index.html:43-44` 两个 range 后加 `<b id="angle-val">`/`<b id="power-val">`；`games/basketball/game.js:145-146` `syncSliderReadouts()` 写 `value + '°'` / `value`，并绑定 input 事件实时刷新。
- 复验：`bsk drag #angle --dx 90`、`bsk drag #power --dx -80` 后截图 `/tmp/qa-sub/basketball-r406-readout.png`，读数实时显示 "80°" 与 "30"。

## FIX-05 helicopter hold 语义做出来/说清楚（P2）
- 改动：`games/helicopter/game.js:24-42` 顶层 `setLift(on)` 同时更新按钮文案（`🚀 Lifting… (let go to fall)` / `🚀 Hold to Lift`）与新增的 `#lift-hint` 状态行；`:26,29,35` 记录按住起始时间，松手时 <150ms 判为 TAP 并提示 "TAP — a quick press is not enough: press and KEEP holding to climb."，否则 "RELEASED — falling. Hold to climb again."；`onKeyDown/onKeyUp` 与按钮/画布 pointer 路径全部改走 `setLift`（原来键盘路径直接改 `liftHeld`，无反馈）；`games/helicopter/index.html:46` 新增 `<p class="lift-hint" id="lift-hint" role="status">`；`games/helicopter/style.css` 加 `.lift-hint` 规则。
- 复验（真实输入，二者可区分）：`bsk click #lift-btn`（点按）→ 读回 hint = "TAP — a quick press is not enough…"；`bsk drag #lift-btn #canvas`（按住移动约 0.5s 后松开）→ 读回 hint = "RELEASED — falling. Hold to climb again."。截图 `/tmp/qa-sub/helicopter-r410-hold.png`（标题 🚁 Copter Cave、Distance/Hearts/Best 正常、hint 行可见、英文无裁切）。
- 备注：按住中途的 "LIFTING — keep holding to climb." 文案无法被工具在按住期间读回（bsk 在动画页按住时 session busy），以 TAP/RELEASED 两条真实路径证明状态机生效。

## FIX-06 word-search 只能点两下、不能拖选（P2）
- 改动：`games/word-search/game.js:188` `commitDrag(a,b)`、`:205` `pointerdown`、`:213` `pointermove`、`:228,231-232` `pointerup/pointercancel` 实现按住拖过整词即选中（直线判定），`justDragged` 抑制随后的 click 重复触发；`games/word-search/index.html:42` 玩法文案改为 "either **tap the first letter, then tap the last letter**, or **press and drag across the whole word** and let go"。
- 复验：读回 10×10 字母矩阵定位 STAR 在第 10 行第 4-7 列；`bsk drag "#board .cell:nth-child(94)" "#board .cell:nth-child(97)"` → 读回 `#word-list li[data-word=STAR]` class=`done`，截图 `/tmp/qa-sub/word-search-r407-drag.png`（S-T-A-R 四格绿色高亮、STAR 牌变绿划线、Found: 1、底部玩法文案同时提到两种操作）。

## FIX-07 word-scramble 扣时 5→3；trivia 时限 15/11/8 → 25/21/18（P2）
- 改动：`games/word-scramble/game.js:190` `- 5` → `- 3`、`:192` 文案 `(-5s)` → `(-3s)`；`games/trivia-quiz/game.js:9-11` DIFFS `time` 与 label 改 25/21/18。
- 复验：word-scramble 真实点 4 个字母块拼出错词 → 读回 `#feedback` = "❌ Not quite! Try again (-3s)"、`#time` 扣减生效；截图 `/tmp/qa-sub/word-scramble-r407-wrong.png`。trivia-quiz 读回难度下拉三项 = "Easy · 25s" / "Medium · 21s" / "Hard · 18s"；截图 `/tmp/qa-sub/trivia-r407-diff.png`。

## FIX-08 八个 `<title>` 统一 "〈emoji〉 〈Name〉 · Kids Game Land"（P3）
- 改动（单点 edit，避开 lead 冲突）：`games/battle-city/index.html:4` 🪖、`games/crimson-tide/index.html:6` 🌊、`games/doudizhu/index.html:6` 🎴、`games/hidden-objects/index.html:6` 🖼️、`games/laser-maze/index.html:6` 🔋、`games/clock-reading/index.html:6` 🕐（游戏内标题即 "Clock Smart"，title 与之对齐）、`games/bowling/index.html:6` 🎳。
- 复验：逐个 open 后 `bsk read --selector title` 读回：🪖 Battle City · Kids Game Land ／ 🌊 Crimson Tide · Kids Game Land ／ 🎴 Dou Dizhu · Kids Game Land ／ 🖼️ Hidden Objects · Kids Game Land ／ 🔋 Laser Maze · Kids Game Land ／ 🕐 Clock Smart · Kids Game Land ／ 🎳 Bowling · Kids Game Land。
- **无需改动**：`games/8-ball-pool/index.html` 的 title 原本已是 "🎱 8-Ball Pool · Kids Game Land"（读回确认），故本条实际改 7 个文件而非 8 个。

## FIX-09 重启/转面按钮文案统一（P3）
- 改动：`games/snakes-and-ladders/index.html:28`、`games/nine-mens-morris/index.html:28`、`games/plants-vs-zombies/index.html:383`、`games/checkers/index.html:78`（原 "Reset Game"）、`games/snap/index.html:27` → "🔄 Restart"；`games/chess/index.html:167`、`games/snap/index.html:55`（原 "⇅ Flip"/"🃏 Flip"）→ "🔄 Flip"。未改 `js/common.js` 头部（按 lead 要求）。
- 复验：`bsk read` 读回按钮文本：snakes-and-ladders / nine-mens-morris / plants-vs-zombies / checkers(#resetGame) / snap 均 = "🔄 Restart"；chess / snap 的转面按钮 = "🔄 Flip"。

## 自决决定（未问用户，记录在案）
1. checkers 的 "Reset Game" 与 plants-vs-zombies 的重开按钮一并统一为 "🔄 Restart"（lead 条目 9 标题含"重启统一"）。
2. chess / snap 的转面按钮统一为 "🔄 Flip"（保留动词 Flip、加 🔄 前缀），不改成 "Restart"，因为它们是转面不是重开。
3. clock-reading 的 `<title>` 用游戏内名字 "Clock Smart" 而非 "Clock Reading"，与页面 h1 保持一致。
4. piano-tiles 误触冷却取 1.0s（首版 0.6s 仍偏短，实测连打两次仍会掉命）。
5. 改过的 js/css 一律加 `?v=r7/r8` 查询串破缓存；这是为复验服务的最小改动，不影响游戏逻辑。

## 未做
- 无（9 条全部修复并复验）。唯一留痕缺口见 FIX-03 备注与 FIX-05 备注：两处"中途状态"无法被 bsk 在动画页按住期间读回，已用真实输入的前后状态 + 截图替代证明。
