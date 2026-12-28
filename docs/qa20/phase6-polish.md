# Phase 6 — 整站深度 QA 与打磨（用户要求「你再去QA和打磨整站去」）

时间：2026-12-28 13:48–14:xx CST（America/Chicago）。范围：首页 + 129 个游戏页（全量），含真实交互冒烟、多视口布局、静态链接/资源、WCAG 可访问性、运行时健壮性、对比度与文案。

## 方法（4 条并行只读审计 + 4 条文件互斥的修复流水线）
- `node scripts/full-qa.mjs`：131 HTML 页、305 本地资源、130 sitemap URL、130 浏览器页，0 错误、0 意外弹窗。
- `node scripts/qa-harness.mjs --round 15`（真实输入：点击/拖拽/键盘/切档/重开/缩放/快速连点）：130/130 页，24 页标记（16 no-state-change + 9 canvas-blank + 1 exception）。
- CDP 四视口审计（1440×900 / 1440×723 / 820×1180 / 390×844，129×4=516 组）：桌面/短屏/平板 0 横向溢出；移动端 6 页横向溢出；桌面 wordle 控件底部 28px、短屏 wordle 28px 等少量纵向越界。
- 3 个只读子代理分别做 a11y、链接/文案/SEO、运行时代码审计；4 条文件互斥修复流（共享 JS/CSS、功能 JS、HTML/meta/a11y、逐游戏 CSS/动态 aria）同时施工。

## 修复清单（按严重度）

### P0 功能缺陷（真实触发）
| 编号 | 文件 | 缺陷 | 修法与实测 |
|---|---|---|---|
| F-01 | `games/solitaire/game.js:209-212,258-261` | 拖拽绑定 `pointermove/pointerup/pointercancel`，解除却写 `mousemove/mouseup`；拖牌永不结束、幽灵牌卡住、每次拖拽泄漏 3 个 document 监听 | `onUp` 改解绑同名 3 事件；bsk 真实拖拽后 `.dragging/.drag-ghost`=0 |
| F-02 | `js/common.js:89,127` + `games/bowling/index.html:66` | bowling 无 `#modal`，Restart 调 `hideModal()` → `TypeError: Cannot read properties of null (reading 'classList')`（harness r15 唯一 exception） | `showModal`/`hideModal` 全部 null-guard；r15→r16 bowling 由 exception 变 ok，bsk 点击 Restart 0 console error |
| F-03 | `js/common.js`（aria-live/焦点） | 共享 `#modal` 无 dialog 语义/焦点管理/Escape，98/116 页 `.status-bar` 与 41 页消息容器无 live 区域 | `showModal` 加 `role=dialog` `aria-modal=true` `aria-labelledby/describedby`、打开聚焦按钮、Escape 关闭并恢复焦点、Tab 限制在模态内；initGameFrame 自动给 `.status-bar` 与 `#message/#feedback/#banner/#toast/#status/#msg` 注入 `aria-live=polite`/`role=status`。实测 wordle：role=dialog、focus=modal-btn、status-bar polite、Escape 关闭 |

### P1 功能与健壮性
- **监听器泄漏**：`games/mahjong-solitaire/game.js:524` resize 加 `_fitBoardBound`；`games/qix/game.js:424` 与 `games/burger-time/game.js:498` bindPads 加 `padsBound`（避免切档/重开重复绑定）。
- **模态按钮形参与回调**：`games/word-scramble/game.js:243`（回调错传 btnText）、`games/helicopter/game.js:328`、`games/laser-maze/game.js:329`（删掉与 showModal 重复的 modalBtn click 绑定）、`games/samegame/game.js:170,173` 均改为 `('Play Again', <restart>)`；`js/common.js` 亦容错「函数传入第 3 参」的旧调用。
- **Home 导航丢失**：`games/tower-defense/js/main.js:243` 删 `document.body.innerHTML = ""`（Play 时清空 body 连带删除 Home 链接）；bsk 实测点 Play 后 `a.td-back[href="/"]` 仍在。另 7 页补「🏠 Home」：checkers / crimson-tide / ludo / plants-vs-zombies / retro-racers / spider-solitaire / sudoku；8 页 Home 链接 bsk 逐页实测可见。
- **阻塞式弹窗**：`games/checkers/main.js` 3 处 alert 改非阻塞 toast（并移除文件首行杂字符 `z`）；`games/crimson-tide/js/menu.js` 2 处 confirm/alert 改页内非阻塞确认层 + 状态提示，保留 rAF/时钟循环。
- **eval 移除**：`games/battle-city/js/map.js` 用 `MAP_LEVELS[this.level - 1] || MAP_LEVELS[0]` 取代 `eval("map"+this.level)`（level 1..21 等价，越界安全回退）。
- **隐私模式/沙箱存储异常**：`js/common.js` 顶部对 `Storage.prototype.{getItem,setItem,removeItem}` 加幂等守卫（非枚举标记），仅吞掉 `SecurityError`/`QuotaExceededError`，覆盖 117 个加载 common.js 的游戏约 127 处无 try/catch 的 localStorage 调用；bsk 实测读写正常。
- **自动播放未处理拒绝**：`games/tower-defense/js/MusicManager.js:13` `play()` Promise 加 `.catch(()=>{})`，消除无手势时的 `NotAllowedError` 控制台报错。
- **Bowling HUD 遮挡导航**：`games/bowling/style.css` `#hud` 原 `absolute top:78px`，而 flex 居中后 `.game-header` 位于 90–164px，HUD 露出 12px 并被导航遮住；桌面/短屏改 `top:172px`（紧贴导航下沿、浮在球道顶部），≤640px 改为正常流 `position:static` 并禁用 `#hud.pulse` 位移。四视口实测 header/hud/canvas 零重叠，bsk 截图 `/tmp/polish-bowling.png` 目视正常。
- **Tangram 文案与难度不符**：`games/tangram/index.html` meta 与玩法说明原写「seven shapes / all seven pieces」，实际 easy=3、medium=5、hard=7 块；改为中性表述「tangram shapes / all the pieces」。

### P1 可访问性 / SEO / 视觉
- **HTML/语义（32 个 HTML）**：3 页 lang 改 `en`（checkers/ludo/plants-vs-zombies）；retro-racers 补 viewport；dots-and-boxes 去双重转义 `&amp;amp;`；laser-maze/tower-defense 去重复 og 标签；10 页 og:title 与 `<title>` 对齐；7 页补 Home；图标/符号按钮补 `aria-label`（24-game/crazy-eights/crimson-tide/plants-vs-zombies/rubiks-cube/sudoku/uno/snakes-and-ladders/8-ball-pool）；crimson-tide 10 个裸 label 关联控件；xiangqi `#txtMsg` 补 aria-label；6 页补唯一 h1 / 消除多 h1 与跳级；5 页扁平容器 `role=grid`→`role=group`；archery/tangram canvas 补 `role=img`。
- **对比度**：共享 `.btn` 改 `#288070`、`.back-btn #2b6ea0`、`.restart-btn #c94833`、`.score-float #b85c00`（对白 ≥4.6:1），`css/common.css` 的 `.lobby-btn`/`.card-new`/`.diff-tag`/全局 `:focus-visible` 同步加深；16 个逐游戏 CSS 修复 20+ 组 <3:1 配色（实测 spelling-bee `.sb-center` 由 1.24→4.78，wordle correct/present/absent 5.42/7.09/6.32，crimson-tide 主按钮 5.32+ 等）。
- **焦点与动效**：`css/games.css` 按钮/下拉 focus-visible 3px `#1f5a85`，`.score-float` z-index 200→1002（不被 sticky header 遮挡），`prefers-reduced-motion` 补 `.modal-card`/`.score-float`；4 个逐游戏 CSS 补自定义控件 focus ring；3 个游戏补 `.disabled` 态。
- **动态无障碍名与键盘**：gomoku/simon-says/memory-match/minesweeper/kenken/crossword 6 个 `game.js` 给动态生成的格子/按钮补行列、状态等 `aria-label`；crossword 网格格支持 Enter/Space 键。
- **小字号**：15 个 CSS 把最小字号从 0.48rem 提至 ≥0.75rem，全站 sub-12px 声明 49→7（剩余 7 处为棋盘坐标/装饰性标注，改大会破坏布局）。
- **文案**：`README.md` 修正「唯一外部请求是 Google Fonts」的错误说明，诚实列出 checkers/ludo/8-ball-pool 的 3 个 CDN 依赖。

### 移动端/多视口溢出
- 390×844 原有 6 页横向溢出全部消除：doudizhu 900→390、battle-city 475→390、solitaire 442→390、retro-racers 424→390、checkers 420→390、match-three 398→390；8-ball-pool 控件右侧 5px 溢出消除。平板 820 宽 doudizhu 900→820（追加 `@media (max-width:960px)`）。
- wordle/kenken 短屏控件底部越界分别 28→18 / 6→6；四视口 516 组审计 **横向溢出 6→0（平板 1→0）**，其余少量纵向越界属正常页面滚动（fitGameArea 的 zoom 反馈：缩小内部元素会提高 zoom，不能单靠缩字号解决）。

## 复验结果
- 静态门禁（全绿）：verify-games 129 ✅、verify-index 129 ✅、verify-deploy ✅、regression-tests 60/60 ✅、full-qa 130 页 0 错误 ✅、修改 JS `node --check` 0 失败。
- 四视口 516 组复跑（`/tmp/vp-audit2.txt`）：移动端横向溢出 0、平板 0、桌面/短屏 0；移动端 8 页直截屏 `/tmp/mob-*.png` 目视正常（doudizhu/battle-city/retro-racers 等）。
- bsk 真实浏览器：bowling Restart 0 异常；wordle 模态 role/焦点/Escape 与 aria-live 正常；8 页 Home 链接可见；tower-defense Play 后 Home 仍在；solitaire 真实拖拽无残留；spelling-bee 计算对比度 4.78。
- harness r16（真实交互 130 页，1158s）：130/130 完成；标记 23 页（no-state-change 16、canvas-blank 8），**exception 0**（r15 为 24 页含 bowling 1 处 exception；zuma 的 canvas-blank 也已消除）。23 页标记均为探针通用动作不匹配 / 仅采样首个空白 canvas 层，与既有 43 题复验结论一致。
- 视觉 QA：4 路并行人工目视 r16 的 130 张真实交互截图（33+32+32+32=129 张唯一图 + lobby），发现 2 处疑点：① bowling HUD 与导航重叠（已修并复验）；② spider-solitaire 截图停在绿色加载转圈——经 bsk 实测 12s 后 Phaser 预加载完成、spinner 隐藏、棋盘正常渲染（`/tmp/qa-anom-spider.png` 亦为完整棋盘），系无头环境慢启动的截图时机问题，非缺陷。其余 128 张标题、导航、计分板、棋盘/画布布局完整。

## 已知残留（有意不做 / 超出本轮范围）
1. **外部 CDN**：Google Fonts（117 页、可选）与 3 个 legacy 游戏（checkers jQuery/Bootstrap、ludo Bootstrap/Anime.js、8-ball-pool Font Awesome）的 6 处 CDN 资源请求；替换或内联第三方库违反「不引入第三方代码」约束，已在 README 如实说明。
2. **12 处失效本地引用**：全部位于未加载的孤儿文件（battle-city 未引用的 `css/default.css` 5 个 Font Awesome 字体路径、spider-solitaire 未注册的 `worker.js` 7 个 precache 路径），活跃页面 0 处。
3. **指针专用 canvas 游戏键盘路径**：约 22 款（pong/zuma/angry-birds/archery/fruit-ninja/tangram/battle-city/retro-racers 等）仍需鼠标/触控，完全键盘化需为每款设计独立操作模型。
4. **12 个未加载 common.js 的独立老游戏**的 localStorage 无try/catch 点位不受共享存储守卫覆盖（本轮未逐文件包裹）。
5. **少量纵向越界**：desktop wordle 键盘底行约 28px、部分页面控制底部 1–11px，均可通过页面正常滚动触达；plants-vs-zombies 固定坐标舞台在 390px 下右侧 4px 内缩（不破坏舞台坐标）。
6. **harness 标记**：`no-state-change`（16 页）/ `canvas-blank`（9 页）沿用既有结论——probe 通用动作不匹配或仅采样首个空白 canvas 层，非真实缺陷；真实玩测与 DOM 状态检查覆盖。
