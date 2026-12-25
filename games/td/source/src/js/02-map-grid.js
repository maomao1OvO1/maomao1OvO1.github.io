/* ══════════════════════════════════════════════════════════════════════════
 * 02-map-grid.js —— 地图网格：16×10 布局、单格边长与坐标换算（cx / cy）
 *
 * 来源：game.html 第 1196-1204 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】定义横屏 16 列×10 行的战场网格、单格边长与居中偏移、格子中心的像素坐标换算。
 * 【加载顺序 / 被谁调用】第 2 个加载（src/index.html 与 build.js 的 JS 顺序）。
 *         layout() 由 01-core.js 的 resize() 调用；cx()/cy() 被绘制、出怪、命中、面板等
 *         后续模块使用；网格常量与布局结果被碰撞、射程、特效等所有坐标计算读取。
 * 【依赖】01-core.js 的 W、H（resize 写入后才可调用 layout）；不直接访问 DOM。
 * 【主要流程】声明 COLS/ROWS 与几何缓存 → layout() 按画布宽高算 CELL/OX/OY →
 *         cx(c)/cy(r) 把行列号（0 起）换成格子中心逻辑像素坐标。
 * 【修改注意点】网格是 16:10 横屏比例，常量和布局被寻路与绘制共同依赖；改数值/机制须同步
 *         games/td/docs/manual.md，改完重新构建 `node src/build.js` 并跑 `test/` 测试
 *         （测试读 `game.html`）。只改源码，不要直接编辑 game.html，也不要碰外部音频。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 地图：网格 + S 形路径 ================= */
// COLS/ROWS 是网格列数/行数（列 0~15、行 0~9）；CELL 是单格边长（逻辑像素）；
// OX/OY 是整体居中时左侧/上侧的留白（逻辑像素）。CELL/OX/OY 初始为 0，必须先经 resize→layout 才可用于绘制。
var COLS = 16, ROWS = 10, CELL = 0, OX = 0, OY = 0;   // v6.3：横屏比例（原来 9x14 是竖屏比例，横屏玩只剩中间一条窄带）
/* 网格布局：按 16x10 的 COLS/ROWS 算出单格边长 CELL 与战场居中偏移 OX/OY（resize 后调用，cx/cy 依赖它）*/
// 无参数、无返回值；副作用是改写全局 CELL/OX/OY。Math.min 取宽高约束中较小的一边，
// 保证整张 16×10 网格完整落在画布内且不变形；余下空间平分到两侧成为 OX/OY。
function layout(){ CELL = Math.min(W / COLS, H / ROWS); OX = (W - CELL*COLS)/2; OY = (H - CELL*ROWS)/2; }
/* 网格列号 c → 屏幕像素 X（格子中心）：所有绘制与命中判定都用它换算坐标 */
// @param {number} c 列号，0 起（通常为整数）；@returns {number} 该列中心的逻辑像素 X。
// 无副作用；与 cy(r) 配对使用，结果依赖 layout() 计算出的 OX/CELL。
function cx(c){ return OX + c * CELL + CELL/2; }
/* 网格行号 r → 屏幕像素 Y（格子中心）：cx 的行方向对应物 */
// @param {number} r 行号，0 起；@returns {number} 该行中心的逻辑像素 Y；无副作用。
function cy(r){ return OY + r * CELL + CELL/2; }

