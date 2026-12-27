/* ══════════════════════════════════════════════════════════════════════════
 * 03-utils.js —— 通用开关与工具：低画质模式、射程预览、发光封装
 *
 * 来源：game.html 第 1205-1336 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】存放全局渲染/交互工具与主线关卡数据：低画质开关 LOWFX 与发光封装 glow()、
 *         真实帧间隔 frameDt、建塔/升级面板用的射程预览状态与虚线环；后半部分保存
 *         15 关 LEVELS、当前关卡/路径状态，并把折线路径展开成禁止建塔的 pathSet。
 * 【加载顺序 / 被谁调用】第 3 个加载，位于 02-map-grid.js 之后、04-towers.js 之前。
 *         setLowFX() 由 15-settings.js 的画质加载/切换调用；glow()/pvRing()/pvCoverCount()
 *         等由 12-draw.js 绘制读取；pvAt()/pvClear() 由 14-input.js 打开/关闭建塔或升级面板时
 *         调用；frameDt 与 pvT 都由 16-loop.js 的 frame() 每帧写入（pvT 供射程圈呼吸动画）；buildPath() 在文件
 *         末尾先执行一次，并由 20-book.js 的开局/教学流程换图时再次调用；isPath() 供建塔
 *         拦截、路径格集合与 pvCoverCount() 查询。
 * 【依赖】01-core.js 的 ctx、W、H、DPR 等；02-map-grid.js 的 COLS/ROWS/CELL/OX/OY/cx/cy；
 *         以及运行时已加载的 ELEMS（04）、statAt（06）、BUFFS（04）、isPath（本文件后部）。
 *         绘制函数会直接改 canvas 2D 上下文状态；无直接 DOM 元素访问。
 * 【主要流程】低画质/发光 → frameDt → 射程预览（设目标、清空、算路径覆盖、取色/射程、画环）
 *         → 15 关 LEVELS 与路径状态 → buildPath() 逐段标记路径格 → isPath() 判断可建塔格。
 * 【修改注意点】关卡字段或预览/发光参数会牵动经济、出怪强度、战斗数值、可建塔格与测试，
 *         须同步 games/td/docs/manual.md；改完重新构建 `node src/build.js` 并跑 `test/` 测试
 *         （测试读 `game.html`）。src/ 是唯一源码，不要直接编辑 game.html，也不要碰外部音频。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 全局开关 / 工具（A1 路） ================= */
var LOWFX = false;                          // 低画质模式：关闭所有发光（shadowBlur），低端机提帧
// 设置低画质开关：@param {*} v 任意值，按真值转成布尔（!!v）；无返回值；
// 只改全局 LOWFX，下一次 glow() 落画布状态时生效，自身不会重绘。
function setLowFX(v){ LOWFX = !!v; }        // 设置面板只调这一个接口
// 统一设置发光：@param {string} color 发光的 CSS 颜色；@param {number} blur 名义模糊半径（正数）。
// 无返回值；直接写 ctx.shadowColor 与 ctx.shadowBlur（持久到 restore/下次设置）。低画质时半径归零；
// 正常画质乘 0.55 再四舍五入，既保留光晕观感又明显降低模糊采样的绘制开销。
function glow(color, blur){                 // 统一发光设置：低画质归零；正常画质半径减半（观感接近、开销大降）
  ctx.shadowColor = color;
  ctx.shadowBlur = LOWFX ? 0 : Math.round(blur * 0.55);
}
var frameDt = 0.016;   // 真实帧间隔（秒）：frame() 每帧写入；draw() 读取（测试台可能先调 draw，故给默认值）

/* —— 射程圈预览状态：建塔/升级面板打开时点亮，hideSel() 清空 —— */
// pvOn 是否显示预览；pvC/pvR 预览格的列/行（清空为 -1）；pvElem 建塔候选元素 key（空串表示无）；
// pvTower 升级已有塔时的塔对象（无则 null）；pvLastElem 记住上次选择，下一次建塔预览默认沿用；pvT 以秒计时的预览动画钟。
var pvOn = false, pvC = -1, pvR = -1, pvElem = '', pvTower = null, pvLastElem = 'fire';
var pvT = 0;    // 预览专用计时：面板打开时战场冻结（gameT 不动），但射程圈仍要呼吸/流动
// 【2026-12-27 注】pvT 的递增方是 16-loop.js 的 frame()：每帧执行 pvT += dt；暂停或打开面板时 dt 退回真实帧间隔 raw，
// 所以面板打开时 gameT 停住而射程圈的脉冲/虚线仍会流动。本文件只声明并读取它，不在这里推进。
// 设置射程预览目标：@param {number} c 列号；@param {number} r 行号；@param {string} elem 塔元素 key（可空）；
// @param {object|null} tower 升级预览的塔对象（建塔传 null）。无返回值；直接改写上面的预览全局变量，不触发布局/绘制。
function pvAt(c, r, elem, tower){           // 预览目标：建塔=空格(c,r)，升级=已有塔
  pvOn = true; pvC = c; pvR = r; pvElem = elem || ''; pvTower = tower || null;
}
/* 关闭射程预览（建塔/升级面板关闭时由 hideSel() 调用）*/
// 无参数、无返回值；把 pvOn/pvC/pvR/pvElem/pvTower 复位（不重置 pvT 与 pvLastElem）。无 DOM/绘制副作用。
function pvClear(){ pvOn = false; pvC = -1; pvR = -1; pvElem = ''; pvTower = null; }
/* 这个射程圈能罩住几格路径（玩家真正关心的：能打多远的路） */
// @param {number} c0 塔/候选格列号；@param {number} r0 行号；@param {number} rad 射程半径（逻辑像素）。
// @returns {number} 射程圈覆盖到的路径格数量（整数），纯查询、无副作用。
// 只枚举以目标格为中心、边长约 2*span 的方形区域，跳过地图外和非路径格；span 用 ceil(rad/CELL)+1
// 保证圆形边界不被漏算。判定用格子中心距离 <= rad + 0.45*CELL：多给半格左右的容差，表示贴着圈边的
// 路径格也算“罩得住”（新手看到的数字与实际能覆盖的路段更接近）。依赖 layout() 已算出 CELL>0。
function pvCoverCount(c0, r0, rad){
  var n = 0, span = Math.ceil(rad / CELL) + 1;
  for (var dc = -span; dc <= span; dc++){
    for (var dr = -span; dr <= span; dr++){
      var cc = c0 + dc, rr = r0 + dr;
      if (cc < 0 || cc >= COLS || rr < 0 || rr >= ROWS) continue;
      if (!isPath(cc, rr)) continue;
      var dx = (cc - c0) * CELL, dy = (rr - r0) * CELL;
      if (Math.sqrt(dx * dx + dy * dy) <= rad + CELL * 0.45) n++;
    }
  }
  return n;
}
// 把十六进制颜色转成半透明 rgba：@param {string} hex '#rgb'、'#rrggbb' 或省略 '#' 的写法；
// @param {number} a alpha（0~1，原样拼入字符串）。@returns {string} 'rgba(r,g,b,a)'。
// 3 位缩写先扩成 6 位；parseInt 失败按 0（黑）处理；无副作用。用于给预览/命中圈上色。
function pvRGBA(hex, a){                    // #rrggbb → rgba(...)：用于半透明填充
  var h = String(hex).replace('#', '');
  if (h.length === 3) h = h.charAt(0)+h.charAt(0)+h.charAt(1)+h.charAt(1)+h.charAt(2)+h.charAt(2);
  var n = parseInt(h, 16) || 0;
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
// 取射程预览半径（逻辑像素）：@param {string} elem 塔元素 key（建塔预览用）；
// @param {object|null} tower 已有塔对象（升级预览用）。@returns {number} 半径像素值。
// 有 tower 时用 statAt(tower, tower.lv).range（含等级/共鸣/光环/饰品等最终射程）；
// 无 tower 时用基础 ELEMS[elem].range × BUFFS.range × CELL（建塔前尚无塔对象，取全局射程倍率口径）。
// 纯计算、无副作用；不要与 statAt 的完整结果混为同一口径去改平衡。
function pvRangePx(elem, tower){            // 射程像素：与 statAt 口径一致（等级/共鸣/BUFFS.range）
  if (tower) return statAt(tower, tower.lv).range * CELL;
  return ELEMS[elem].range * (BUFFS.range || 1) * CELL;
}
/* 画一圈虚线射程环：建塔/升级预览用，虚线随时间流动表示范围生效中 */
// @param {number} x/y 圆心逻辑像素；@param {number} rad 半径逻辑像素；@param {string} color CSS 颜色；
// @param {number} alpha 不透明度；@param {number} lw 线宽；@param {*} fill 真值时先画半透明填充。
// 无返回值；副作用：save/restore 包住对 ctx 的临时改状态并画到当前画布。arc 的 6.3 略大于 2π 用于闭合整圈；
// 虚线间距与线速度按 CELL 缩放，lineDashOffset 用 pvT 形成流动；面板冻结 gameT 时仍靠 pvT 动画。
function pvRing(x, y, rad, color, alpha, lw, fill){
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.3);
  if (fill){ ctx.fillStyle = pvRGBA(color, 0.13); ctx.fill(); }
  ctx.setLineDash([CELL * 0.20, CELL * 0.16]);
  ctx.lineDashOffset = -(pvT * CELL * 0.5) % (CELL * 0.36);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.stroke();
  ctx.restore();
}

/* ===== 关卡表（15 关主线）=====
   字段：name 关卡名 · waves 波数 · gold 初始金币 · diff 难度系数（越大越难，敌人血量/数量按它缩放）
        path 敌人路径拐点（格坐标，基地固定在右下角 15,9；相邻拐点必须同行或同列）
        path2 第二入口路径（双入口关才有，敌人会两路同时来）*/
/* 关卡表补充说明（LEVELS 是对象数组，下标 0~14；数组顺序就是选关顺序，lvIndex 存当前下标）：
 * · name：选关/标题展示文案；waves：主线总波数（整数 10~38，决定 WAVES_TOTAL、结束判定、
 *   关卡开幕提示的波次区间）；gold：开局金币（整数）；diff：敌人血量倍率（约 0.50~1.20，
 *   在 spawnEnemy 中乘进初始血量，越高越难）。
 * · path / path2：折线拐点的 [列,行] 数组，坐标是 0 起整数；每点必须与下一点同一行或同一列，
 *   最后一点落在基地 (15,9)。path2 存在即双入口：每只怪出生时按 50% 概率随机选一路，
 *   两路都通向基地，必须分兵防守。
 * 改关卡数据会影响初始经济、出怪强度、路径可建塔格与成就/图鉴提示；须同步 games/td/docs/manual.md
 * 并重跑构建与 test/。不要把拐点写成斜线——buildPath 用 Math.sign 同时累加行列，会把斜段标记成对角格。
 */
var LEVELS = [
  { name:'1 · 直廊', waves:10, gold:150, diff:0.78,
    path:[[0,1],[14,1],[14,4],[1,4],[1,7],[15,7],[15,9]] },
  { name:'2 · 双弯', waves:12, gold:172, diff:0.95,
    path:[[0,2],[13,2],[13,6],[2,6],[2,9],[15,9]] },
  { name:'3 · 回环', waves:14, gold:138, diff:0.76,
    path:[[0,1],[15,1],[15,4],[2,4],[2,8],[9,8],[9,5],[13,5],[13,9],[15,9]] },
  { name:'4 · 迷宫', waves:16, gold:124, diff:0.78,
    path:[[0,1],[4,1],[4,4],[1,4],[1,7],[7,7],[7,3],[11,3],[11,8],[3,8],[3,9],[15,9]] },
  { name:'5 · 螺旋', waves:18, gold:112, diff:0.70,
    path:[[0,1],[15,1],[15,8],[9,8],[9,3],[2,3],[2,6],[6,6],[6,9],[15,9]] },
  /* ===== v8.4 新增第 6~15 关：波数 20→38、难度递增，路径逐关更长更绕 =====
     （基地固定在右下 (15,9)；每个拐点必须与上一点同行或同列，形成折线路径） */
  { name:'6 · 蛇行', waves:20, gold:218, diff:0.50,
    path:[[0,8],[3,8],[3,1],[7,1],[7,7],[11,7],[11,2],[14,2],[14,9],[15,9]],
    path2:[[0,0],[6,0],[6,4],[12,4],[12,9],[15,9]] }   /* v8.21 双入口：难度按「防守需求翻倍」下调、初始金币上调（同 9/12/15 关口径） */,
  { name:'7 · 回旋镖', waves:22, gold:212, diff:0.52,
    path:[[0,4],[12,4],[12,7],[4,7],[4,2],[15,2],[15,9]],
    path2:[[0,9],[2,9],[2,6],[9,6],[9,9],[15,9]] }   /* v8.21 双入口：难度按「防守需求翻倍」下调、初始金币上调（同 9/12/15 关口径） */,
  { name:'8 · 十字口', waves:24, gold:206, diff:0.53,
    path:[[0,5],[15,5],[15,1],[8,1],[8,8],[3,8],[3,9],[15,9]],
    path2:[[0,0],[4,0],[4,3],[11,3],[11,9],[15,9]] }   /* v8.21 双入口：难度按「防守需求翻倍」下调、初始金币上调（同 9/12/15 关口径） */,
  { name:'9 · 阶梯',  waves:26, gold:205, diff:0.58,   /* v8.10 双入口：要分兵守两路，强度和金币都按「双倍防守需求」补偿（AI 模拟器不会分兵、无法用于校准，待真人实测） */
    path:[[0,0],[2,0],[2,3],[5,3],[5,0],[8,0],[8,3],[11,3],[11,0],[14,0],[14,6],[15,6],[15,9]],
    path2:[[0,9],[5,9],[5,6],[10,6],[10,9],[15,9]] },                       /* v8.10 双入口：下半区另有一条路 */
  { name:'10 · 双螺旋', waves:28, gold:134, diff:1.00,
    path:[[0,1],[13,1],[13,8],[2,8],[2,3],[10,3],[10,6],[5,6],[5,9],[15,9]] },
  { name:'11 · 长城', waves:30, gold:130, diff:1.05,
    path:[[0,9],[0,2],[15,2],[15,6],[3,6],[3,4],[12,4],[12,9],[15,9]] },
  { name:'12 · 交错', waves:32, gold:200, diff:0.64,   /* v8.10 双入口补偿（同上，待实测） */
    path:[[0,3],[5,3],[5,0],[10,0],[10,5],[3,5],[3,8],[8,8],[8,6],[14,6],[14,9],[15,9]],
    path2:[[11,0],[11,3],[15,3],[15,9]] },                                 /* v8.10 双入口：右上角直插基地 */
  { name:'13 · 铁壁', waves:34, gold:122, diff:1.15,
    path:[[0,6],[15,6],[15,3],[2,3],[2,7],[13,7],[13,1],[6,1],[6,9],[15,9]] },
  { name:'14 · 迂回', waves:36, gold:118, diff:1.20,
    path:[[0,2],[9,2],[9,9],[1,9],[1,5],[12,5],[12,8],[6,8],[6,4],[15,4],[15,9]] },
  { name:'15 · 终局', waves:38, gold:192, diff:0.72,   /* v8.10 双入口补偿（同上，待实测） */
    path:[[0,0],[15,0],[15,9],[0,9],[0,4],[8,4],[8,7],[12,7],[12,2],[15,2],[15,9]],
    path2:[[4,9],[4,6],[9,6],[9,2],[14,2],[14,9],[15,9]] },
];
/* 当前关卡下标（0 起）：LEVELS[lvIndex] 就是正在打的那一关；无尽模式借用地形时也用它 */
// 全局可写状态：由 20-book.js 的开局/选关流程与无尽入口设置；改后须重建路径。
var lvIndex = 0;
/* 本关主路径的拐点数组（startLevel 里从 LEVELS[lvIndex].path 拷来，敌人按它逐点行进）*/
// 初始指向第 1 关的数组，之后各流程会替换为当前关的 path；元素仍是 [列,行]。
var WAYPOINTS = LEVELS[0].path;
/* ===== v8.10 多入口（双路径）=====
   毛毛方案里「多入口关卡」那一条。实现方式尽量小侵入：保留 WAYPOINTS 作为主路径，
   另外用 WAYPOINTS2 存第二入口路径；每只敌人在生成时被分配到其中一条，之后只沿自己那条走。
   两条路都通向基地，所以「只堆一边」必然漏怪 —— 这就是双入口带来的空间压力。 */
// null 表示单入口；双入口关卡为第二组 [列,行] 拐点。敌人对象用 pathIdx 记住自己走 0（主）还是 1（副）。
var WAYPOINTS2 = null;
/* 本关总波数：普通关卡取自关卡表，无尽模式被设成 999 */
// 整数波数，用于 16-loop.js 判断普通关是否打完、10-waves.js 的最后一波预告；无尽模式不靠它结束。
var WAVES_TOTAL = 10;
/* 路径格集合（键 'c,r'）：由 buildPath() 生成，用来判断某格是敌人走的路、禁止建塔 */
// 普通对象充当集合：键是 `列,行`（如 '3,7'），值为 true。每次重建会整体替换为新的空对象。
var pathSet = {};
/* 由当前关卡的路径点生成「路径格」集合 pathSet：标记哪些格子是敌人走的、禁止建塔。切换关卡/进入无尽时调用 */
// 无参数、无返回值；副作用：重新赋值全局 pathSet，把 WAYPOINTS 与 WAYPOINTS2 经过的每个格子记为 true。
// 只读全局路径，不修改拐点；同一格被多条路经过时重复写 true 无妨。调用后 isPath/pvCoverCount 立即可见新路径。
function buildPath(){
  pathSet = {};
      /* 内部工具：把一条路径的拐点逐格补全成「经过的所有格子」，写入 pathSet（相邻拐点同行或同列）*/
  // 局部函数表达式：@param {Array<Array<number>>|null} list 一条路径的拐点数组，null 时直接返回。
  // 无返回值；副作用：从每段起点开始按 ±1 格步进写到终点（含终点）并标记 pathSet。
  // 它不校验拐点是否水平/垂直：若行列同时变化，Math.sign 会同时改 dx、dy 从而按对角格补全，
  // 所以关卡表必须保持相邻拐点同行或同列。
  var markPath = function(list){
    if (!list) return;
    for (var i = 0; i < list.length - 1; i++){
      var a = list[i], b = list[i+1];
      var dx = Math.sign(b[0]-a[0]), dy = Math.sign(b[1]-a[1]);
      var x = a[0], y = a[1];
      pathSet[x + ',' + y] = true;
      while (x !== b[0] || y !== b[1]){ x += dx; y += dy; pathSet[x + ',' + y] = true; }
    }
  };
  markPath(WAYPOINTS);
  markPath(WAYPOINTS2);          /* v8.10：第二条入口路径同样不能建塔 */
}
// 脚本加载时先按当前默认的 WAYPOINTS/WAYPOINTS2 建一次索引，供后续模块直接判断路径格；
// 之后由开局/教学流程在切换地图后再次调用 buildPath() 重建。
buildPath();
/* 判断 (c,r) 是否为敌人路径格：是则不能建塔（建塔点击与鼠标悬停都用它拦截）*/
// @param {number} c 列号；@param {number} r 行号；@returns {boolean} 在任一敌人路径上返回 true。
// 纯查询、无副作用；只查当前 pathSet，所以换关后必须已调用 buildPath()。
function isPath(c, r){ return !!pathSet[c + ',' + r]; }

