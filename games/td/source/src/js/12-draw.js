/* ══════════════════════════════════════════════════════════════════════════
 * 12-draw.js —— 渲染：静态路径层缓存、敌人贴图预渲染、全部绘制逻辑
 *
 * 来源：game.html 第 3898-4691 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】把全局游戏状态画到主画布 #cv 的 2D 上下文 ctx 上：这块画布负责整个战场——深色底、
 *   网格与敌人路径（离屏静态缓存）、流动能量带、起点与基地标记、射程预览、塔间共鸣连线、九种
 *   塔及其炮口/等级/发光/沉默/退款倒计时、敌人贴图与血条/词缀/特性标记、光束/命中圈/粒子/飘字/
 *   飞行金币、连杀徽章、波次横幅、受击红闪和 FPS 自检小字。同时提供 4 套纯 Canvas 程序绘制的
 *   敌人美术（发光球/几何/表情/装甲）及贴图预渲染缓存。HUD 的 DOM 文案由 13-hud.js 更新，不在这里画。
 * 【加载顺序 / 被谁调用】第 12 个加载（src/index.html 与 build.js 均为 01→22 顺序）；在 01-core.js
 *   的 ctx/W/H/DPR、02-map-grid.js 的网格换算、04-towers.js 的 ELEMS 等之后，13-hud.js 与
 *   16-loop.js 之前。文件加载时只声明变量和函数，不立即绘制。16-loop.js 的 frame() 每帧末尾调用
 *   draw()；22-boot.js 绑定设置按钮 #setArtBtn → cycleEnemyArt() 会清缓存并立即调用 draw() 预览；
 *   comboTier/comboColor/comboTierSfx 被 08-boss.js 的 killEnemy 等调用；enemyArtName 供设置
 *   面板/启动脚本同步按钮文案；enemySprite/enemyShapePath 只在本文件内部被 draw()/enemySprite 使用。
 * 【依赖的 DOM / 画布】主画布 #cv（由 01-core.js 取得为全局 cv，2D 上下文为 ctx，逻辑尺寸 W×H，
 *   后备像素乘 DPR 且 ctx 已 setTransform 到逻辑坐标）；本文件用 document.createElement('canvas')
 *   另建离屏画布 bgCv（静态背景，getContext('2d') 的 g）与每张敌人贴图；cycleEnemyArt 还读取
 *   #setArtBtn 的 textContent 更新按钮文案。不请求网络、不加载外部图片或音频。
 * 【依赖的全局变量 / 函数】地图：COLS/ROWS/CELL/OX/OY/cx/cy、WAYPOINTS/WAYPOINTS2、lvIndex、
 *   waypointPx、towerAt；实体：ELEMS、towers（含 buildT/flash/fresh/ang/lv/res/rift 等）、enemies
 *   （含 spawnT/walk/r/dir/hitFlash/hidden/aff/heal 等）；特效池：beams、rings、parts、floats、
 *   coinFly、banner、bannerT、hurtT、shakeT、fpsTxt、gameT、frameDt；连杀：comboCount、comboT、
 *   COMBO_T_MAX、comboShown、comboShownN、comboShownTier；射程预览：pvOn、pvC、pvR、pvT、pvElem、
 *   pvLastElem、pvTower、pvRangePx、pvCoverCount、pvRGBA、pvRing；辅助：glow、drawRifts（05-cards.js）、
 *   showTip、saveSettings（15-settings.js）、ENEMY_ART_LIST（本文件内声明）。
 * 【主要流程】draw()：先 ctx.save() → 若 shakeT>0 对后续绘制随机平移并多铺 20px 底色 → drawStaticBg()
 *   命中缓存画离屏网格/路径，否则重建 → drawRifts() → 遍历主/副路径的流动能量带与入口、基地标记 →
 *   若 pvOn 画当前预览的射程圈、候选格和可覆盖路径格数 → 共鸣连线 → 塔 → 敌人 → 光束 → 命中圈
 *   → 粒子 → 飘字 → 飞行金币 → 连杀徽章 → 波次横幅 → 受击红闪 → FPS → ctx.restore()。绘制顺序
 *   决定前后遮挡（例如射程圈在塔和敌人之下），调整前要一起看。
 * 【修改注意点】只改源码；改数值/机制须同步 games/td/docs/manual.md，改完重跑 `node src/build.js`
 *   并读生成的 game.html 跑 test/ 验证；不要直接编辑 game.html，也不要加入外部图片或音频资源。
 *   性能约定：静态背景只在缓存键变化时重画；敌人球体走 enemySprite 的贴图缓存（切换美术会清空
 *   enemyTex）；塔数超过 40 时省掉塔身发光，共鸣连线用宽描边代替 shadowBlur；draw() 还会每帧
 *   递减 tw.buildT/tw.flash/e.spawnT 等动画计时，drawComboBadge() 也会更新连杀展示时间戳，
 *   它们不是纯只读的 getter，不要额外高频调用。改缓存键时必须涵盖影响图像的全部输入（路径变化、
 *   DPR、敌人颜色/半径/受击态/风格/类型），否则会画出旧地图或错误外观。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 绘制 ================= */
/* roundRect：只在当前 ctx 上建立一个圆角矩形的子路径（beginPath 之后画四段弧），本身不填充也不描边。
 * @param {number} x 左上角逻辑像素 X；@param {number} y 左上角逻辑像素 Y；@param {number} w 宽；
 * @param {number} h 高；@param {number} r 四角圆角半径（逻辑像素）。
 * @returns {undefined}。副作用：改写 ctx 的当前路径（beginPath/moveTo/arcTo/closePath），不触碰样式。
 * 从左上角右侧 (x+r,y) 起笔，arcTo 依次贴近右上、右下、左下、左上再闭合；r 取 0 即普通矩形，r 应不超过
 * 短边一半，否则相邻圆弧会互相吞并，调用处不要传负半径。调用方随后 fill()/stroke() 才会上屏。 */
function roundRect(x, y, w, h, r){
  ctx.beginPath();
  ctx.moveTo(x+r, y); ctx.arcTo(x+w, y, x+w, y+h, r); ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r); ctx.arcTo(x, y, x+w, y, r); ctx.closePath();
}
/* canvas 正多边形路径（rot 为起始角）：画塔与敌人外形用 */
/* poly：在当前 ctx 上生成以 (x,y) 为中心的正 sides 边形子路径。
 * @param {number} x 圆心逻辑像素 X；@param {number} y 圆心逻辑像素 Y；@param {number} rad 外接圆半径；
 * @param {number} sides 顶点数（整数，至少 3）；@param {number} rot 第一个顶点的起始角（弧度，0 指向右，
 *   -Math.PI/2 指向正上方）。@returns {undefined}。副作用：ctx.beginPath，第一个顶点 moveTo、其余 lineTo、
 *   最后 closePath，不填充/描边。每个顶点角度 = rot + i×2π/sides，再以 cos/sin 求圆上坐标，所以所有顶点
 *   共圆、间距相等。它不保存/恢复 ctx 状态，样式由调用者设置。 */
function poly(x, y, rad, sides, rot){
  ctx.beginPath();
  for (var i = 0; i < sides; i++){
    var a = rot + i * Math.PI * 2 / sides;
    var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}
/* 每种塔一个专属造型：一眼可辨 */
/* drawTowerBody：画一座塔的“底座 + 元素标志”，让玩家不看文字也能从形状认出塔种。
 * @param {number} x 塔中心逻辑像素 X；@param {number} y 塔中心逻辑像素 Y；@param {number} rad 塔身外接半径
 *   （调用方按 CELL×0.34×建造弹出比例算出）；@param {string} elem 元素 key，决定外轮廓与内部图标；
 * @param {string} color 该塔配置色（边框、图标主色、气泡等，CSS 颜色字符串）；@param {number} k 调用方传的
 *   塔数组下标——函数体目前没有使用，保留参数以兼容调用点。@returns {undefined}。
 * 副作用：ctx.save()/restore() 包住；按 towers.length 决定是否 glow，画深色底与彩色描边后，关闭
 * shadowBlur 画内部标志（防止标志也带一圈光晕）；毒气泡、辅助塔辐条读取 gameT 做循环动画。 */
function drawTowerBody(x, y, rad, elem, color, k){
  ctx.save();
  /* v7.6：塔多了（>40 座）就省掉塔身发光 —— 帧稳优先，视觉差异很小 */
  if (towers.length > 40) ctx.shadowBlur = 0; else glow(color, 16);
  /* 第一层：底座轮廓。用参数化的边数/起始角做辨识——火是转 45° 的方形（看起来四边平直）、冰是尖顶朝上的
   * 六边形、物理是从右侧起笔的菱形、狙击是尖顶朝上的三角炮座、榴弹是转过 22.5° 的八角厚底座；
   * 其余雷/毒/辅助共用圆形。无论哪个分支都只建路径，随后统一填近黑 rgba(14,20,34,.95) 并用塔色描 2.6px 边。 */
  if (elem === 'fire'){ poly(x, y, rad, 4, Math.PI/4); }          // 火：方形棱角
  else if (elem === 'ice'){ poly(x, y, rad, 6, -Math.PI/2); }      // 冰：六边形
  else if (elem === 'phys'){ poly(x, y, rad, 4, 0); }              // 物理：菱形
  else if (elem === 'sniper'){ poly(x, y, rad, 3, -Math.PI/2); }   // TOWERS_V6_PATCH 狙击：三角炮座
  else if (elem === 'mortar'){ poly(x, y, rad, 8, Math.PI/8); }    // TOWERS_V6_PATCH 榴弹：八角厚底座
  else { ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.3); }            // 雷/毒/辅助：圆
  ctx.fillStyle = 'rgba(14,20,34,.95)'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.shadowBlur = 0;
  if (elem === 'fire'){
    /* 火焰：用两段方向相反的二次贝塞尔曲线围成上尖下圆的水滴火苗，宽约 0.48·rad、高约 1.1·rad；
     * 亮黄小圆点（半径 0.19·rad）略低于中心，像火芯。全部坐标按 rad 缩放，塔建造时自动一起缩放。 */
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - rad * 0.58);
    ctx.quadraticCurveTo(x + rad * 0.48, y - rad * 0.02, x, y + rad * 0.52);
    ctx.quadraticCurveTo(x - rad * 0.48, y - rad * 0.02, x, y - rad * 0.58);
    ctx.fill();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.arc(x, y + rad * 0.08, rad * 0.19, 0, 6.3); ctx.fill();
  } else if (elem === 'ice'){
    /* 冰霜：三条过中心、相隔 60°（i×π/3）的直径对称伸出 ±0.64·rad，共同组成六辐雪花；中心再点一个
     * 半径 0.24·rad 的冰色圆，雪线用近白 #eafcff、线宽 2，避免在深底上看不清。 */
    ctx.strokeStyle = '#eafcff'; ctx.lineWidth = 2;
    for (var i = 0; i < 3; i++){
      var a = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(a) * rad * 0.64, y - Math.sin(a) * rad * 0.64);
      ctx.lineTo(x + Math.cos(a) * rad * 0.64, y + Math.sin(a) * rad * 0.64);
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, rad * 0.24, 0, 6.3); ctx.fill();
  } else if (elem === 'thunder'){
    /* 雷电：用 7 个顶点画右侧折返的闪电符号（内凹的折线保持锐角），坐标按 rad 的 0.26/0.30/0.62 等比例
     * 定位；闭合后填塔色，不再描边，保证小尺寸下仍是清晰的折线剪影。 */
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + rad * 0.26, y - rad * 0.62);
    ctx.lineTo(x - rad * 0.30, y + rad * 0.04);
    ctx.lineTo(x - rad * 0.04, y + rad * 0.04);
    ctx.lineTo(x - rad * 0.26, y + rad * 0.62);
    ctx.lineTo(x + rad * 0.32, y - rad * 0.08);
    ctx.lineTo(x + rad * 0.04, y - rad * 0.08);
    ctx.closePath(); ctx.fill();
  } else if (elem === 'poison'){
    /* 剧毒：白色圆头 + 两只深色眼睛 + 用三处深色齿缝切出的牙牌，组成简化的骷髅头。上移头部 0.10·rad、
     * 拉开两眼 ±0.19·rad，牙牌放 y+0.28·rad 处；齿缝宽度 0.07/间距 0.20，三格恰好落在牙牌内。 */
    ctx.fillStyle = '#eaffef';
    ctx.beginPath(); ctx.arc(x, y - rad * 0.10, rad * 0.50, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#141026';
    ctx.beginPath(); ctx.arc(x - rad * 0.19, y - rad * 0.15, rad * 0.14, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.arc(x + rad * 0.19, y - rad * 0.15, rad * 0.14, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#eaffef';
    ctx.fillRect(x - rad * 0.30, y + rad * 0.28, rad * 0.60, rad * 0.16);
    ctx.fillStyle = '#141026';
    for (var d2 = 0; d2 < 3; d2++) ctx.fillRect(x - rad * 0.24 + d2 * rad * 0.20, y + rad * 0.28, rad * 0.07, rad * 0.16);
    ctx.fillStyle = color;                                  // 上升毒气泡
    /* 毒气泡：bb 是主相位，gameT×1.5 取小数即每秒 1.5 轮（约 0.67 秒一轮）；两粒气泡相位相差 0.5，左右交替（±0.52·rad）
     * 从头部上方升起 0.95·rad，半径由 0.15·rad 收到约 60%，越升越淡（alpha=1-bb），升到顶随相位归零重新出现。
     * 结束恢复 globalAlpha=1，避免透明度影响后续绘制。 */
    var bb = (gameT * 1.5) % 1;
    ctx.globalAlpha = 1 - bb;
    for (var p2 = 0; p2 < 2; p2++){
      var pc = (bb + p2 * 0.5) % 1;
      ctx.beginPath();
      ctx.arc(x + (p2 ? rad * 0.52 : -rad * 0.52), y - rad * 0.42 - pc * rad * 0.95, rad * 0.15 * (1 - pc * 0.4), 0, 6.3);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (elem === 'phys'){
    /* 物理：顶部浅色锤头（宽 0.88·rad、高 0.30·rad，自 y-0.52·rad 起）+ 塔色锤柄（宽 0.20·rad、高 0.66·rad）
     * + 底部灰紫锤座；三块矩形拼成直立的战锤，不用任何图片素材。 */
    ctx.fillStyle = '#eef3ff';
    ctx.fillRect(x - rad * 0.44, y - rad * 0.52, rad * 0.88, rad * 0.30);   // 锤头
    ctx.fillStyle = color;
    ctx.fillRect(x - rad * 0.10, y - rad * 0.22, rad * 0.20, rad * 0.66);   // 锤柄
    ctx.fillStyle = '#9a8ec0';
    ctx.fillRect(x - rad * 0.24, y + rad * 0.44, rad * 0.48, rad * 0.14);
  } else if (elem === 'sniper'){
    /* TOWERS_V6_PATCH 狙击：瞄准十字（外环 + 十字线 + 中心亮点） */
    /* 冰白圆环半径 0.62·rad；上下左右四条刻线只在 0.28~0.92·rad 的圈外段画，中间留空以免盖住亮点；
     * 线宽 1.8，中心用塔色小圆（0.20·rad）作准星点。 */
    ctx.strokeStyle = '#eafcff'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(x, y, rad * 0.62, 0, 6.3); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - rad * 0.92, y); ctx.lineTo(x - rad * 0.28, y);
    ctx.moveTo(x + rad * 0.28, y); ctx.lineTo(x + rad * 0.92, y);
    ctx.moveTo(x, y - rad * 0.92); ctx.lineTo(x, y - rad * 0.28);
    ctx.moveTo(x, y + rad * 0.28); ctx.lineTo(x, y + rad * 0.92);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, rad * 0.20, 0, 6.3); ctx.fill();
  } else if (elem === 'mortar'){
    /* TOWERS_V6_PATCH 榴弹：圆鼓弹仓（外圈 + 内孔 + 三发炮弹） */
    /* 浅橙弹仓外圈（0.54·rad）里套深色内孔（0.32·rad），三发塔色炮弹半径为 0.14·rad，沿半径 0.36·rad
     * 的圆等分 120° 摆放（从正上方 -π/2 起，m2×2π/3），整个弹仓略上移 0.06·rad，像能装炮弹的转轮。 */
    ctx.fillStyle = '#ffd9a6';
    ctx.beginPath(); ctx.arc(x, y - rad * 0.06, rad * 0.54, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#141026';
    ctx.beginPath(); ctx.arc(x, y - rad * 0.06, rad * 0.32, 0, 6.3); ctx.fill();
    ctx.fillStyle = color;
    for (var m2 = 0; m2 < 3; m2++){
      var ma2 = -Math.PI / 2 + m2 * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.arc(x + Math.cos(ma2) * rad * 0.36, y - rad * 0.06 + Math.sin(ma2) * rad * 0.36, rad * 0.14, 0, 6.3);
      ctx.fill();
    }
  } else if (elem === 'support'){
    /* 辅助：两层同心细环（0.62·rad 与 0.30·rad）+ 中心实心点（0.15·rad），再画四根互成 90° 的短辐条
     * （0.62~0.98·rad）。辐条角度加上 gameT×0.9 的偏移，使它随时间缓慢旋转，表示光环持续发散；
     * 半径 0.98·rad 仍在底座轮廓之内，不额外占格。 */
    ctx.strokeStyle = color; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(x, y, rad * 0.62, 0, 6.3); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, rad * 0.30, 0, 6.3); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, rad * 0.15, 0, 6.3); ctx.fill();
    for (var s2 = 0; s2 < 4; s2++){
      var a2 = s2 * Math.PI / 2 + gameT * 0.9;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a2) * rad * 0.62, y + Math.sin(a2) * rad * 0.62);
      ctx.lineTo(x + Math.cos(a2) * rad * 0.98, y + Math.sin(a2) * rad * 0.98);
      ctx.stroke();
    }
  }
  ctx.restore();
}
/* 静态层（网格 + 路径底色）：只在布局/关卡变化时重画一次，之后每帧只 drawImage
   —— 原来每帧要画 20+ 条网格线 + 3 次路径描边，是移动端最浪费的一块 */
var bgCv = null, bgKey = '';
/* 绘制静态战场背景（网格与路径）并缓存成离屏图：缓存 key 含路径指纹，避免教学关与第 1 关共用 lvIndex 时画出错地图 */
/* drawStaticBg：确保静态背景缓存与当前地图/布局匹配，然后把整张缓存贴到主画布。
 * 无参数、@returns {undefined}。副作用：可能创建/重设尺寸并重画离屏画布 bgCv，更新 bgKey，最后
 * ctx.drawImage(bgCv,0,0,W,H) 把物理像素的缓存缩回逻辑宽高。不触碰主 ctx 的变换（调用方 draw() 负责震屏平移）。
 * 缓存键 = 网格尺寸（COLS×ROWS、取整后的 CELL/OX/OY）| 当前关 lvIndex | DPR | 两条路径的坐标指纹 wpKey；
 * 任一变化就重画：网格线、路径粗底线和细亮中心线都按 CELL 等比例表达（随不同窗口尺寸保持比例）。
 * 同一背景缓存会被持续复用，所以每帧只花一次 drawImage，而不是重新遍历/描路径。 */
function drawStaticBg(){
  /* 缓存 key 必须包含「路径指纹」：教学关与第 1 关的 lvIndex 都是 0、网格尺寸也相同，
     只按 lvIndex 判定会命中缓存 → 画出上一张地图的路径（怪物走的却是新地图）→ 贴图与路线不符 */
  var wpKey = '';
  for (var wk = 0; wk < WAYPOINTS.length; wk++) wpKey += WAYPOINTS[wk][0] + '_' + WAYPOINTS[wk][1] + '.';
  if (WAYPOINTS2) for (var wk2 = 0; wk2 < WAYPOINTS2.length; wk2++) wpKey += 'B' + WAYPOINTS2[wk2][0] + '_' + WAYPOINTS2[wk2][1] + '.';   /* v8.10 双入口也要进指纹 */
  /* wpKey 作为「路径指纹」：把每个拐点写成 '列_行.' 拼起来，副路点前加 'B' 前缀，防止主副路径不同的地图
   * 恰好拼出相同字符串；拼入 lvIndex 给不同关卡区分缓存，DPR 区分后备像素倍率（切换显示器/缩放时要重画）。
   * CELL/OX/OY 用 Math.round 取整，避免亚像素抖动造成每帧误判缓存失效。 */
  var key = COLS + 'x' + ROWS + '|' + Math.round(CELL) + '|' + Math.round(OX) + '|' + Math.round(OY)
          + '|' + lvIndex + '|' + DPR + '|' + wpKey;
  if (!bgCv || bgKey !== key){
    if (!bgCv) bgCv = document.createElement('canvas');
    /* 离屏画布按物理像素 (W×DPR, H×DPR) 建，至少 1px；重新赋 width/height 同时清空旧图并重置其上下文。
     * 给离屏 g 也 setTransform(DPR,...)，后面的网格/路径就仍用和主画布相同的逻辑坐标；旧环境若无
     * setTransform 就跳过这步（只影响该环境的缩放倍率，不抛错）。 */
    bgCv.width = Math.max(1, Math.floor(W * DPR));
    bgCv.height = Math.max(1, Math.floor(H * DPR));
    var g = bgCv.getContext('2d');
    if (g.setTransform) g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.strokeStyle = 'rgba(124,92,191,.16)'; g.lineWidth = 1;
    /* 先画淡紫细网格：竖线 c=0..COLS 共 17 条、横线 r=0..ROWS 共 11 条，线落在格线上；范围从 OX/OY 到
     * OX+COLS×CELL、OY+ROWS×CELL。线宽 1、低透明度，只作坐标参考，不能盖过敌人路径。 */
    for (var c = 0; c <= COLS; c++){
      g.beginPath(); g.moveTo(OX + c*CELL, OY); g.lineTo(OX + c*CELL, OY + ROWS*CELL); g.stroke();
    }
    for (var r = 0; r <= ROWS; r++){
      g.beginPath(); g.moveTo(OX, OY + r*CELL); g.lineTo(OX + COLS*CELL, OY + r*CELL); g.stroke();
    }
    g.lineWidth = CELL * 0.86; g.strokeStyle = 'rgba(36,26,74,.95)';
    g.lineJoin = 'round'; g.lineCap = 'round';
    /* v8.10：双入口关卡要画两条路（样式完全一致，玩家一眼能看出「有两路要守」） */
    /* 路径走格子中心（cx/cy 把拐点转成像素）。先以 0.86×CELL 的粗深紫线画路面（占格宽大部分、拐角圆润），
     * 立即用 2px 浅紫线在同一路径上再 stroke 一次得到细亮中心线；每画完一条路径都把 g 的线宽/颜色还原，
     * 保证第二条路也使用相同样式。注意这里遍历的是 WAYPOINTS/WAYPOINTS2 的拐点，不是逐格点。 */
    var _allPaths = WAYPOINTS2 ? [WAYPOINTS, WAYPOINTS2] : [WAYPOINTS];
    for (var _pi = 0; _pi < _allPaths.length; _pi++){
      var _pl = _allPaths[_pi];
      g.beginPath();
      for (var i = 0; i < _pl.length; i++){
        var p = { x: cx(_pl[i][0]), y: cy(_pl[i][1]) };
        if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
      }
      g.stroke();
      g.lineWidth = 2; g.strokeStyle = 'rgba(187,156,255,.35)';
      g.stroke();
      g.lineWidth = CELL * 0.86; g.strokeStyle = 'rgba(36,26,74,.95)';
    }
    bgKey = key;
  }
  /* 把离屏缓存铺到主画布的逻辑矩形 (0,0,W,H)；drawImage 会把物理像素的 bgCv 缩放回来，DPR≠1 时清晰
   * 度由后备分辨率保证。缓存路径不再经过主 ctx 的 shadowBlur 等状态，所以与当前发光设置无关。 */
  ctx.drawImage(bgCv, 0, 0, W, H);
}
/* ================= 连杀提示重做（A 路）：右侧定位 + 五档配色 + 分级动画 =================
   档位：0 = 3~4 连 | 1 = 5~9 连 | 2 = 10~19 连 | 3 = 20~39 连 | 4 = 40+ 连
   动画全部只由 gameT / comboT 驱动（comboShown 只是 gameT 时间戳，不是新计时器）；
   颜色 / 后缀表均为静态数组，绘制时零对象分配、零图片资源，纯 ctx 绘制。               */
/* comboTier：把累计连杀数映射到五档展示等级。
 * @param {number} n 连杀计数（killEnemy 在 comboCount 中累加）；@returns {number} 档位 0~4：
 *   0（不足 5 连，徽章本身只在 ≥3 连才显示）、1（5~9）、2（10~19）、3（20~39）、4（≥40）。
 * 纯判断、无副作用。用从高到低的阈值提前 return，配色/音效/动画的数组都用这个下标。 */
function comboTier(n){
  if (n >= 40) return 4;
  if (n >= 20) return 3;
  if (n >= 10) return 2;
  if (n >= 5) return 1;
  return 0;
}
var COMBO_FILL    = ['#8fe4ff', '#ffb24a', '#ff6a4a', '#ff5ad0', '#FBF9FE'];   // 五档主色（40+ = 白热芯）
/* 连杀徽章五档配色之一：描边色 */
var COMBO_EDGE    = ['rgba(143,228,255,.55)', 'rgba(255,178,74,.62)',
                     'rgba(255,106,74,.85)', 'rgba(255,90,208,.82)', 'rgba(251, 249, 254,.92)'];
/* 连杀徽章五档配色之一：发光色 */
var COMBO_GLOW    = ['rgba(187,156,255,.9)', 'rgba(255,170,60,.9)',
                     'rgba(255,90,60,.95)', 'rgba(255,70,200,.95)', 'rgba(255,238,214,1)'];
/* 连杀徽章五档配色之一：档位后缀符号（✦ / ⚡ / 🔥 等）*/
var COMBO_TAG     = ['', ' \u2726', ' \u26a1', ' \ud83d\udd25', ' \ud83d\udd25\ud83d\udd25'];   // 档位后缀（不改汉字部分）
/* 最高档连杀用的彩虹渐变取色环 */
var COMBO_RAINBOW = ['#ff4d4d', '#ffb24a', '#ffe94a', '#5aff9a', '#4ad4ff', '#b06aff'];       // 40+ 彩虹外圈
/* 按当前连杀档位取主色（连杀徽章与文字用）*/
/* comboColor：@param {number} n 当前连杀数；@returns {string} COMBO_FILL[comboTier(n)]，
 * 即该档位的文字主色（如 10~19 连为橙红）。纯查表、无副作用。 */
function comboColor(n){ return COMBO_FILL[comboTier(n)]; }
/* comboTierSfx：连杀升到新档或刚满 3 连时播放的分级提示音，不是每次击杀都响。
 * @param {number} t 档位（0~4，通常来自 comboTier(comboCount)；≤0 按 0 处理，>4 走最高档分支）。
 * @returns {undefined}。副作用：调用 tone()/chord()/noiseSfx() 向 WebAudio 排入若干短音，受 SFX_ON
 * 与音频上下文可用性门控（关闭时静默空操作）。音色设计：档 0 用 1180Hz 轻三角波；档 1 换成更亮的
 * 1397Hz 方波；档 2 加方波五度和弦；档 3 把和弦抬高并加 4200Hz 低通噪声；最高档用 1568/2093/2637Hz
 * 三角波三和弦加 5200Hz 噪声，音高与层次逐档递升，但整体音量只有约 0.03~0.05，避免盖过射击声。 */
function comboTierSfx(t){          // 五档切换音效：音高/质感逐档递进（复用 tone / chord，音量克制）
  if (t <= 0){ tone({ freq:1180, dur:0.07, vol:0.032, type:'triangle' }); return; }
  if (t === 1){ tone({ freq:1397, dur:0.08, vol:0.036, type:'square' }); return; }
  if (t === 2){ chord([1046, 1568], 0.11, 0.042, 'square'); return; }
  if (t === 3){ chord([1175, 1760], 0.13, 0.046, 'square'); noiseSfx(0.10, 0.028, 4200); return; }
  chord([1568, 2093, 2637], 0.16, 0.048, 'triangle'); noiseSfx(0.16, 0.036, 5200);
}
/* comboPopScale：连杀徽章的弹入缩放曲线，返回某一存活时刻的缩放系数（1 为正常大小）。
 * @param {number} age 从本次弹入开始经过的秒数（gameT - comboShown）；负数按 0 处理。
 * @returns {number} 0~0.34 秒内变化，之后恒为 1：前 62% 时段用三次缓出把 0.6 弹到 1.15（过冲），
 *   后 38% 用二次缓出从 1.15 回落到 1.0。纯函数、无副作用；缓出公式 1-(1-t)^k 让开始快、结尾慢。 */
function comboPopScale(age){       // 弹入缓动：0.6 倍弹到 1.15 再回 1.0（总时长 0.34 秒）
  if (age < 0) age = 0;
  if (age >= 0.34) return 1;
  var p = age / 0.34;
  if (p < 0.62){ var q = 1 - Math.pow(1 - p / 0.62, 3); return 0.6 + 0.55 * q; }
  var q2 = 1 - Math.pow(1 - (p - 0.62) / 0.38, 2);
  return 1.15 - 0.15 * q2;
}
/* 绘制连杀徽章：3 连起显示，档位提升时做弹入动画（纯靠 gameT 时间戳判定，不新增计时器）*/
/* drawComboBadge：在战场右上侧绘制“连杀 ×N + 档位符号”的文字徽章及分级动效。
 * 无参数、@returns {undefined}。直接读写 ctx（save/restore 包住）并画到主画布；还会在连杀数首次变化
 * 或跨档时更新 comboShownN/comboShownTier/comboShown 这三个展示时间戳。comboT≤0（连杀提示已过期）
 * 或 comboCount<3 时什么也不做；不改 comboCount 本身。comboT 归零由 16-loop.js 管，这里只消费。 */
function drawComboBadge(){
  if (!(comboT > 0 && comboCount >= 3)) return;
  var tier = comboTier(comboCount);
  /* 弹入时机：连杀提示首次出现（3 连）或档位提升（5 / 10 / 20 / 40）——只打 gameT 时间戳 */
  if (comboCount !== comboShownN){
    comboShownN = comboCount;
    if (comboCount === 3 || tier !== comboShownTier){ comboShown = gameT; comboShownTier = tier; }
  }
  /* gameT 是累计游戏秒数（冻结时不前进）；comboShown 是本次弹入时的 gameT 快照。二者相减得 age，
   * 只有 3 连首次出现或 5/10/20/40 档位改变才重置快照，所以连续击杀时不会每杀一次都重新弹入。
   * 下面各周期项的角频率（26、5.2、2.6 弧度/秒）都只负责观感，不是战斗冷却。 */
  var sc = comboPopScale(gameT - comboShown);
  /* 分级动画：3~9 上下浮动 / 10~19 加左右抖动 + 粗描边 / 20~39 加脉冲 + 旋转 / 40+ 再加彩虹光环 */
  var fly = Math.sin(gameT * 3.4) * (H * 0.008);
  var shx = tier >= 2 ? Math.sin(gameT * 26) * (W * 0.004) : 0;
  if (tier >= 3) sc *= 1 + Math.sin(gameT * 5.2) * 0.06;      // 脉冲 ±6%
  var rot = tier >= 3 ? Math.sin(gameT * 2.6) * 0.052 : 0;     // 旋转 ±3°（0.052 rad）
  /* 定位：右对齐（x = 文字右边缘 = 画布右缘内缩 W*0.04），每档右移 + 上移，越连越往外炸 */
  var rx = W * 0.96 + tier * (W * 0.005) + shx;
  if (rx > W * 0.995) rx = W * 0.995;
  var ry = H * 0.18 - tier * (H * 0.02) + fly;
  if (ry < H * 0.09) ry = H * 0.09;
  var fz = W * 0.050 * (1 + tier * 0.05) * sc;   // 字号收一点，少遮右侧塔位
  var txt = '连杀 ×' + comboCount + COMBO_TAG[tier];
  /* 淡入淡出只跟 comboT 剩余秒数有关：前段 min(1, comboT/0.6)=1 保持稳定，最后 0.6 秒线性淡出；
   * 最高透明上限 0.78，是为了既醒目又尽量不盖住右侧仍可点击的塔/战场。 */
  var alp = Math.min(1, comboT / 0.6) * 0.78;   // 半透明（发光+描边保证可读）：不糊住右侧塔位可点区域
  ctx.save();
  ctx.globalAlpha = alp;
  ctx.textAlign = 'right';         // 关键：右对齐，fillText 的 x 即文字右边缘（不再用 W/2 居中）
  ctx.lineJoin = 'round';
  ctx.translate(rx, ry);
  if (rot !== 0) ctx.rotate(rot);
  ctx.font = 'bold ' + fz + 'px sans-serif';
  /* 坐标系已平移到右对齐的文字锚点 (rx,ry)：measureText 得到字宽 tw，徽章视觉中心相对锚点为
   * (-tw/2,-fz×0.34)；后者约是字形高度的 1/3，给最高档的圆形光环/多重描边定中心。 */
  var tw = ctx.measureText(txt).width;
  var ccx = -tw * 0.5, ccy = -fz * 0.34;
  if (tier >= 4){                  // 40+：扩散光环——半径随存活时间增长、透明度衰减
    /* hAge = 自提示出现后经过的时间（COMBO_T_MAX 为 2.4 秒完整展示时长，comboT 随时间减小）。
     * 三个光环的相位相差 1/3（hi×0.333），每 1.1 秒循环一轮：相位越大半径从 0.85·fz 向外扩到 2.35·fz，
     * 同时透明度按 (1-ph) 衰减、线宽由 3.5 收到 1.5，形成连续外扩的彩虹波纹；颜色取色环的 0/2/4 项三色交替。 */
    var hAge = COMBO_T_MAX - comboT; if (hAge < 0) hAge = 0;
    var h0 = (hAge % 1.1) / 1.1;
    for (var hi = 0; hi < 3; hi++){
      var ph = (h0 + hi * 0.333) % 1;
      ctx.globalAlpha = alp * (1 - ph) * 0.55;
      ctx.strokeStyle = COMBO_RAINBOW[hi * 2];
      ctx.lineWidth = 1.5 + (1 - ph) * 2;
      ctx.beginPath(); ctx.arc(ccx, ccy, fz * 0.85 + ph * fz * 1.5, 0, 6.2832); ctx.stroke();
    }
    ctx.globalAlpha = alp;
    ctx.lineWidth = 1.6;           // 白热芯 + 彩虹描边
    for (var ri = 0; ri < COMBO_RAINBOW.length; ri++){
      ctx.strokeStyle = COMBO_RAINBOW[ri];
      ctx.strokeText(txt, ri - 2.5, 0);
    }
  } else {
    ctx.lineWidth = tier >= 3 ? 3.4 : (tier === 2 ? 2.4 : 1.4);   // 10~19 连起描边加粗
    ctx.strokeStyle = COMBO_EDGE[tier];
    ctx.strokeText(txt, 0, 0);
  }
  /* 先画描边/彩虹边缘再上主色填充，文字才不会被描边盖住。glow 只包在文字周围，绘制完手动清 shadowBlur，
   * 最后 restore 恢复调用 draw() 的字体/对齐/透明度；tier≥3 用更粗描边+更大光晕强调高连杀。 */
  glow(COMBO_GLOW[tier], tier >= 3 ? 26 : 18);
  ctx.fillStyle = COMBO_FILL[tier];
  ctx.fillText(txt, 0, 0);
  ctx.shadowBlur = 0;
  ctx.restore();
}
/* ===== v7.6 性能：敌人球体预渲染成贴图（原来每帧每个敌人都 createRadialGradient，
   塔多敌人多时单帧耗时飙升 → 帧数看着正常但动画一顿一顿）===== */
var enemyTex = {};
/* ===== v8.11 敌人美术风格（可切换）=====
   毛毛要求「敌人美术优化，多准备几版」→ 这里做 4 套完全程序绘制的风格（零图片资源），
   在设置面板里一键切换、随时对比；仍然走贴图缓存，所以多套风格不会拖慢性能。 */
var ENEMY_ART = 'orbs';
/* 敌人美术风格 key → 中文名（设置面板显示当前风格）*/
/* enemyArtName：把敌人美术的内部 key 转成配置表里的中文显示名。
 * @param {string} key ENEMY_ART_LIST 的 key，如 'orbs'/'faces'；@returns {string} 对应 name；
 * 找不到时回退到列表第 0 项（发光球）的名字，绝不返回 undefined。纯查询、无副作用。 */
function enemyArtName(key){
  for (var i = 0; i < ENEMY_ART_LIST.length; i++) if (ENEMY_ART_LIST[i].key === key) return ENEMY_ART_LIST[i].name;
  return ENEMY_ART_LIST[0].name;
}
/* 切换到下一种敌人美术风格并清空贴图缓存（设置面板的「敌人外观」按钮）*/
/* cycleEnemyArt：按 ENEMY_ART_LIST 顺序循环到下一套敌人外观并立即预览。
 * 无参数、@returns {string} 切换后新风格的 key。副作用：改全局 ENEMY_ART；把 enemyTex 清为 {}，
 * 下次 enemySprite 会按新风格重新生成贴图（避免旧风格残留在缓存里）；若 #setArtBtn 存在就更新其
 * textContent 为带图标的中文按钮文案；showTip() 弹说明；try saveSettings() 把设置写入 localStorage
 * （存储不可用就忽略）；若 draw() 已定义则立即重绘一帧预览。找不到当前 key 时下标留在 0，因此会
 * 切到列表第 1 项而非停留在首项；没有音频/资源加载。22-boot.js 的 #setArtBtn 点击处理器会调用它。 */
function cycleEnemyArt(){
  var i0 = 0;
  for (var i = 0; i < ENEMY_ART_LIST.length; i++) if (ENEMY_ART_LIST[i].key === ENEMY_ART) i0 = i;
  var next = ENEMY_ART_LIST[(i0 + 1) % ENEMY_ART_LIST.length];
  ENEMY_ART = next.key;
  enemyTex = {};                     /* 清贴图缓存：换风格后要重新生成 */
  var b = document.getElementById('setArtBtn');
  if (b) b.textContent = '🎨 敌人美术：' + next.name;
  showTip('敌人美术：' + next.name + ' —— ' + next.tip);
  try { saveSettings(); } catch (e) {}
  if (typeof draw === 'function') draw();
  return next.key;
}
/* 敌人美术风格备选表（设置面板可循环切换）：key 风格键 · name 显示名 · tip 说明 */
var ENEMY_ART_LIST = [
  { key:'orbs',    name:'发光球（原版）', tip:'渐变发光球体，最省性能' },
  { key:'shapes',  name:'几何派',         tip:'每种敌人一种几何外形，辨识度最高' },
  { key:'faces',   name:'表情派',         tip:'球体 + 眼睛嘴巴，更可爱有生命感' },
  { key:'armored', name:'装甲派',         tip:'球体 + 装甲片与尖刺，硬核质感' }
];
/* 每种敌人对应的几何形状（几何派用）*/
var ENEMY_SHAPE = {
  normal:'circle', fast:'tri', armor:'hex', shield:'ring', boss:'star',
  healer:'cross', splitter:'blob', spawn2:'circle', bomber:'spike',
  elite:'star', charger:'rect', thief:'diamond', phase:'ring',
  bulwark:'hex', airdrop:'tri'
};
/* 按形状名（tri/hex/…）在离屏 canvas 上勾出敌人轮廓路径：生成敌人贴图时调用 */
/* enemyShapePath：在给定的 2D 上下文 g 上建立一种敌人轮廓的子路径（几何派用）。
 * @param {CanvasRenderingContext2D} g 离屏贴图画布的上下文；@param {string} shape 形状名，见 ENEMY_SHAPE
 *   的值（tri/hex/star/rect/diamond/spike/cross/blob/ring，其余回退圆形）；@param {number} cc 贴图中心 X
 *   与 Y（离屏画布是正方形，二者同值，中心为 size/2）；@param {number} rad 外接半径（像素，生成时传 rr）。
 * @returns {undefined}。副作用：调用 g.beginPath 并按分支 moveTo/lineTo/rect/arc，最后 g.closePath()；
 * 不填充、不描边、不改颜色/线宽，由 enemySprite 随后统一上渐变和描边。各分支的角度步长是 2π/边数的
 * 近似常量（2.094≈2π/3、1.047≈π/3、0.628≈π/5、0.393≈π/8、0.524≈2π/12），6.3 略大于 2π 以闭合圆。 */
function enemyShapePath(g, shape, cc, rad){
  g.beginPath();
  if (shape === 'tri'){
    /* 三角：3 个顶点均在半径 rad 上，从正上方 -π/2 起每步 120°（2.094 弧度）。 */
    for (var i = 0; i < 3; i++){ var a = -Math.PI / 2 + i * 2.094; var x = cc + Math.cos(a) * rad, y = cc + Math.sin(a) * rad; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  } else if (shape === 'hex'){
    /* 六边形：从正上方起每步 60°（1.047 弧度），6 个顶点均在外接圆上。 */
    for (var j = 0; j < 6; j++){ var a2 = -Math.PI / 2 + j * 1.047; var x2 = cc + Math.cos(a2) * rad, y2 = cc + Math.sin(a2) * rad; j ? g.lineTo(x2, y2) : g.moveTo(x2, y2); }
  } else if (shape === 'star'){
    /* 五角星：共 10 个顶点，偶数 k 取外半径 rad、奇数 k 取内凹半径 0.52·rad，每步 36°（0.628 弧度），
     * 内外交替连接，起始角朝上。 */
    for (var k = 0; k < 10; k++){ var a3 = -Math.PI / 2 + k * 0.628, rr2 = (k % 2) ? rad * 0.52 : rad; var x3 = cc + Math.cos(a3) * rr2, y3 = cc + Math.sin(a3) * rr2; k ? g.lineTo(x3, y3) : g.moveTo(x3, y3); }
  } else if (shape === 'rect'){
    /* 方形：以 cc 为中心，边长 1.72·rad≈2×0.86·rad，四角方直（rect 路径）。 */
    g.rect(cc - rad * 0.86, cc - rad * 0.86, rad * 1.72, rad * 1.72);
  } else if (shape === 'diamond'){
    /* 菱形：上/右/下/左四尖点，宽半轴 0.82·rad、高半轴 rad，纵向比横向略长。 */
    g.moveTo(cc, cc - rad); g.lineTo(cc + rad * 0.82, cc); g.lineTo(cc, cc + rad); g.lineTo(cc - rad * 0.82, cc);
  } else if (shape === 'spike'){
    /* 尖刺：16 个顶点（8 个尖刺）从正右方 0° 起每步 22.5°（0.393 弧度）；偶数在外半径 1.12·rad、
     * 奇数在内半径 0.62·rad，形成比普通星形更密、更扎手的锯齿外圈。 */
    for (var m = 0; m < 16; m++){ var a4 = m * 0.393, r4 = (m % 2) ? rad * 0.62 : rad * 1.12; var x4 = cc + Math.cos(a4) * r4, y4 = cc + Math.sin(a4) * r4; m ? g.lineTo(x4, y4) : g.moveTo(x4, y4); }
  } else if (shape === 'cross'){
    /* 十字：半臂长 rad、半臂宽 w1=0.34·rad（每根臂总宽 0.68·rad），由 12 个拐角依次连线；closePath 把最后一点接回左上臂根。 */
    var w1 = rad * 0.34;
    g.moveTo(cc - w1, cc - rad); g.lineTo(cc + w1, cc - rad); g.lineTo(cc + w1, cc - w1); g.lineTo(cc + rad, cc - w1);
    g.lineTo(cc + rad, cc + w1); g.lineTo(cc + w1, cc + w1); g.lineTo(cc + w1, cc + rad); g.lineTo(cc - w1, cc + rad);
    g.lineTo(cc - w1, cc + w1); g.lineTo(cc - rad, cc + w1); g.lineTo(cc - rad, cc - w1); g.lineTo(cc - w1, cc - w1);
  } else if (shape === 'blob'){
    /* 软团：12 个方向（每步 30°=0.524 弧度）上半径在 rad×(0.86±0.14) 之间按 sin(n×1.9) 起伏，
     * 构成不规则、略像分裂虫的有机边缘；起始方向朝右。 */
    for (var n = 0; n < 12; n++){ var a5 = n * 0.524, r5 = rad * (0.86 + Math.sin(n * 1.9) * 0.14); var x5 = cc + Math.cos(a5) * r5, y5 = cc + Math.sin(a5) * r5; n ? g.lineTo(x5, y5) : g.moveTo(x5, y5); }
  } else if (shape === 'ring'){
    /* 环形：先画半径 0.78·rad 的整圈（顺时针），再从正右方画半径 rad 的整圈但 anticlockwise=true
     * 让两圈绕向相反；非零环绕规则下相叠部分形成 0.78·rad~rad 的粗环带。 */
    g.arc(cc, cc, rad * 0.78, 0, 6.3); g.moveTo(cc + rad, cc); g.arc(cc, cc, rad, 0, 6.3, true);
  } else {
    /* 其余情况（shape 为 circle 或未登记的形状名）：画一个半径 rad 的普通圆。 */
    g.arc(cc, cc, rad, 0, 6.3);
  }
  g.closePath();
}
/* 取敌人贴图：同一「颜色+半径+受击态+风格+类型」只生成一次并缓存进 enemyTex，避免每帧重画 */
/* enemySprite：取一张敌人外观贴图；未命中缓存时用离屏 canvas 现场画一张并存入 enemyTex。
 * @param {string} color 敌人的基础 CSS 颜色（来自 ENEMIES 表）；@param {number} r 敌人碰撞/逻辑半径（像素）；
 * @param {*} flash 真值表示刚受击，用近白亮色替换主体色；@param {string} [style] 美术风格 key，缺省用全局
 *   ENEMY_ART，再缺省 'orbs'；@param {string} [type] 敌人类型 key，决定几何形状与表情（unknown → circle/微笑）。
 * @returns {{cv: HTMLCanvasElement, size: number, r: number, base: number}} 缓存的贴图对象：cv 是离屏画布，
 *   size 是方形画布边长（像素），r 是实际绘制半径（已加描边余量），base 是传入的原始 r（绘制时用来换算缩放）。
 * 副作用：首次遇到键时 document.createElement('canvas') 建图并写入 enemyTex[key]；无网络/音频/主画布改动。
 * 缓存键 = color|四舍五入到 0.1px 的 r|受击态 0/1|风格|类型：把会改变像素结果的输入都纳入，半径四舍五入容忍
 * 浮点误差、避免同一敌人因小数尾数生成两张；切换风格由 cycleEnemyArt 清空整个 enemyTex。 */
function enemySprite(color, r, flash, style, type){
  style = style || ENEMY_ART || 'orbs';
  var key = color + '|' + Math.round(r * 10) + '|' + (flash ? 1 : 0) + '|' + style + '|' + (type || '');
  if (enemyTex[key]) return enemyTex[key];
  /* 几何：rr 为含余量的绘制半径，至少 6px 再乘 1.3；1.3 倍是给外描边/装甲片/尖刺留出画布余量，避免被裁。
   * size 取 rr×2.6 向上取整（约等于直径 2rr 再留 30% 安全边），贴图是正方形、中心在 (size/2,size/2)=cc。
   * 这些尺寸按“无受击/受击”共享，绘制到战场时由 draw() 按当前 e.r 和弹入/摆动比例统一缩放。 */
  var rr = Math.max(6, r) * 1.3;                 // 球半径（留出描边余量）
  var size = Math.ceil(rr * 2.6);
  var c = document.createElement('canvas');
  c.width = c.height = size;
  var g = c.getContext('2d');
  var cc = size / 2;
  var c1 = flash ? '#FBF9FE' : color;
  /* 所有风格共用一枚径向渐变球体：高光中心偏左上 0.35·rr，内半径 0.15·rr→外半径 rr；
   * 色标 0 是近白 '#FBF9FE'，0.35 处过渡到当前主体色（受击时 c1 为白），1 收进深蓝黑
   * rgba(10,16,30,.9) 形成立体边。这里只在生成贴图时 createRadialGradient 一次，之后每帧只 drawImage。 */
  var gd = g.createRadialGradient(cc - rr * 0.35, cc - rr * 0.35, rr * 0.15, cc, cc, rr);
  gd.addColorStop(0, '#FBF9FE');
  gd.addColorStop(0.35, c1);
  gd.addColorStop(1, 'rgba(10,16,30,.9)');
  if (style === 'shapes'){
    /* —— 几何派：每种敌人一个外形（三角/六边/星形/菱形/十字/锯齿…）—— */
    /* 用 ENEMY_SHAPE 映射查形状（未登记的怪回退 circle）；填充共享渐变 gd、以主体色描边（线宽随 rr 增大，
     * 最小 1.6px），再在左上 0.3·rr 处点一个 0.18·rr 的半透明白高光，让几何面也有立体感。 */
    enemyShapePath(g, ENEMY_SHAPE[type] || 'circle', cc, rr);
    g.fillStyle = gd; g.fill();
    g.strokeStyle = c1; g.lineWidth = Math.max(1.6, rr * 0.14); g.stroke();
    g.globalAlpha = 0.5; g.fillStyle = 'rgba(251, 249, 254,.35)';
    g.beginPath(); g.arc(cc - rr * 0.3, cc - rr * 0.3, rr * 0.18, 0, 6.3); g.fill();
    g.globalAlpha = 1;
  } else if (style === 'faces'){
    /* —— 表情派：球体 + 眼睛 + 嘴（眼睛带高光，看起来有生命）—— */
    /* 先画渐变圆脸并描 1.6px 主体色边；眼睛参数 er=0.24·rr、离中心左右 ±ex=±0.36·rr、y=-0.12·rr。 */
    g.fillStyle = gd;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.fill();
    g.strokeStyle = c1; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.stroke();
    var er = rr * 0.24, ex = rr * 0.36, ey = -rr * 0.12;
    /* [-1,1].forEach 的匿名回调：对 sgn=-1 画左眼、sgn=1 画右眼。每只先画白色眼球，再画深蓝黑瞳孔，
     * 瞳孔向该眼外侧偏移 sgn×er×0.18、向下偏移 er×0.12，半径 0.55·er，形成微微斜视的高光眼神。
     * 注意 sgn 只用于左右镜像偏移；闭包里的 g/cc/rr 等是本次生成贴图的离屏上下文和尺寸。 */
    [-1, 1].forEach(function(sgn){
      g.fillStyle = '#FBF9FE';
      g.beginPath(); g.arc(cc + sgn * ex, cc + ey, er, 0, 6.3); g.fill();
      g.fillStyle = '#101828';
      g.beginPath(); g.arc(cc + sgn * ex + sgn * er * 0.18, cc + ey + er * 0.12, er * 0.55, 0, 6.3); g.fill();
    });
    g.strokeStyle = 'rgba(16,24,40,.85)'; g.lineWidth = Math.max(1.4, rr * 0.11);
    g.beginPath();
    if (type === 'boss' || type === 'elite' || type === 'charger'){
      /* 凶相三怪（BOSS/精英队长/重装冲锋）：用四个上下交错的折点画咧嘴/尖牙，嘴中心在下半脸。 */
      g.moveTo(cc - rr * 0.34, cc + rr * 0.42);           /* 凶：咧嘴 */
      g.lineTo(cc - rr * 0.12, cc + rr * 0.26);
      g.lineTo(cc + rr * 0.12, cc + rr * 0.46);
      g.lineTo(cc + rr * 0.34, cc + rr * 0.28);
    } else {
      /* 其他怪：以 (cc,cc+0.30·rr) 为圆心、0.28·rr 为半径画下方微笑弧（弧度 0.25~π-0.25，保留两端嘴角不闭合）。 */
      g.arc(cc, cc + rr * 0.30, rr * 0.28, 0.25, Math.PI - 0.25);   /* 呆萌：微笑弧 */
    }
    g.stroke();
  } else if (style === 'armored'){
    /* —— 装甲派：球体 + 装甲环 + 外圈装甲片（硬核质感）—— */
    /* 内球缩到 0.84·rr 给外圈装甲留缝；六块装甲片中心角 ap=p2×1.047+0.3（每 60° 一片、整体转 0.3 弧度），
     * 每片是半径 rr 上从 ap-0.28 到 ap+0.28 的弧段（约 32° 宽），线宽随 rr 从 2px 起，呈断续硬壳。
     * 再加左上内层反光弧（0.46·rr、0.6~2.4 弧度、较粗半透明）和中央 0.16·rr 的亮圆铆钉。 */
    g.fillStyle = gd;
    g.beginPath(); g.arc(cc, cc, rr * 0.84, 0, 6.3); g.fill();
    g.strokeStyle = c1; g.lineWidth = Math.max(2, rr * 0.18);
    for (var p2 = 0; p2 < 6; p2++){
      var ap = p2 * 1.047 + 0.3;
      g.beginPath();
      g.arc(cc, cc, rr, ap - 0.28, ap + 0.28);
      g.stroke();
    }
    g.lineWidth = Math.max(2, rr * 0.22); g.strokeStyle = 'rgba(251, 249, 254,.5)';
    g.beginPath(); g.arc(cc, cc, rr * 0.46, 0.6, 2.4); g.stroke();
    g.fillStyle = 'rgba(251, 249, 254,.85)';
    g.beginPath(); g.arc(cc, cc, rr * 0.16, 0, 6.3); g.fill();
  } else {
    /* 默认/发光球派：整颗球填渐变 gd、描 1.6px 主体色边，最简洁也最省（单张贴图绘制成本已固定）。 */
    g.fillStyle = gd;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.fill();
    g.strokeStyle = c1; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.stroke();
  }
  /* 缓存对象字段：cv 给 drawImage 用；size 是画布边长；r=rr 是贴图内实际球体半径；base=原始 r 用来在 draw()
   * 计算当前缩放（_k=(e.r×sp×wob)/base），这样同一贴图可随出生弹出与走路摆动临时缩放。 */
  var o = { cv: c, size: size, r: rr, base: r };
  enemyTex[key] = o;
  return o;
}
/* 画面总绘制：每帧按「背景 → 路径 → 裂隙 → 炮塔 → 敌人 → 特效 → HUD」的顺序重画整个战场（frame() 每帧调用）*/
/* draw：把一帧完整的战场画面画到主画布 ctx 上（不要与 DOM 的 HUD 更新混淆，HUD 由 updateHud 负责）。
 * 无参数、@returns {undefined}。副作用：执行 Canvas 绘制命令并修改 ctx 状态（全程 save/restore 包住，
 * 但见下方出生敌人血条的现状提醒）；每调用一次还会把 tw.buildT、tw.flash、e.spawnT 按 frameDt 递减，
 * 【2026-12-27 注】上面提到的「现状提醒」是历史问题记录：下方出生血条前那处多余的 ctx.restore() 已在
 * 现行源码中删除（见「血条」段的根因注释），外层这一对 save/restore 不再会被提前弹掉——开头一次
 * ctx.save() 与末尾一次 ctx.restore() 配平，中间各绘制段自己的 save/restore 也各自成对。
 * 并经 drawComboBadge 更新连杀展示时间戳；不主动修改金币、血量、敌人位置等战斗数值。
 * 分层顺序：底与震屏 → 缓存网格/路径 → 共鸣裂隙 → 两条能量带与入口/基地 → 射程预览 → 共鸣连线 →
 * 塔 → 敌人 → 光束 → 命中圈 → 粒子 → 飘字 → 飞行金币 → 连杀徽章 → 波次横幅 → 受击红闪 → FPS。
 * 颜色、字号、半径多用 W/H/CELL/r 的比例而非固定像素，所以横竖屏和不同窗口大小下比例一致。 */
function draw(){
  ctx.save();
  /* 震屏：shakeT 是剩余秒数（由 BOSS 暴怒/击杀/冻结等写入，16-loop 每帧递减）。乘 14 得到基础像素幅度，
   * 每帧在两个方向各随机取 [-0.5,+0.5] 的偏移，乘出来约在 ±shakeT×7px 内抖动；随机量由 Math.random 产生，
   * 所以每帧略不同。整个后续绘制都被 translate 平移，若只在画布内铺底色，震到边缘时会露底，因此下面
   * 把底色向外多铺 20px。ctx.save() 最终 restore 会撤销这个平移。 */
  if (shakeT > 0){
    var sh = shakeT * 14;
    ctx.translate((Math.random()-0.5) * sh, (Math.random()-0.5) * sh);
  }
  /* 深紫黑底铺满可见画布并四周各多 20px；填充范围（逻辑像素）W+40×H+40。 */
  ctx.fillStyle = '#120d22'; ctx.fillRect(-20, -20, W+40, H+40);
  drawStaticBg();          // 网格 + 路径（缓存层，每帧一次 drawImage）
  drawRifts();             // v8.21 共鸣裂隙标记（数量少，直接画在动态层）
  /* 流动能量带
     v8.22 修 bug（毛毛报「两条路只有一条路会有点点」）：
     原来这里只遍历了 WAYPOINTS —— 双入口地图的第二条入口路完全没有流动光点，
     看起来像是「画了但没通电」。坐标函数 waypointPx(i, pi) 本来就支持 pi=1 走第二条，
     静态层的路径也是两条都画的，只有这段动画漏了。 */
  ctx.save();
  /* 流动能量带：虚线长度 [0.5格, 0.62格]，一个周期加起来 1.12×CELL；lineDashOffset 每帧按 -gameT×CELL×1.5
   * 取周期模，负号让虚线沿路径向前流动（约每秒 1.5 格）。先以 8px、0.22 透明度的浅青宽线画光晕带，
   * 再以 2.4px、0.7 透明度的亮青细线描同一路径当光芯；每个路径只 beginPath 一次、两次 stroke。 */
  ctx.setLineDash([CELL*0.5, CELL*0.62]);
  ctx.lineDashOffset = -(gameT * CELL * 1.5) % (CELL * 1.12);
  /* 单入口遍历 1 条，有 WAYPOINTS2 遍历 2 条；_pn=0 取主路、1 取副路，用 waypointPx(wi,_pn) 取该路
   * 拐点像素坐标（与静态路径同源保证重合）。waypointPx 异常返回 null 就跳过该点。 */
  var _pathN = WAYPOINTS2 ? 2 : 1;
  for (var _pn = 0; _pn < _pathN; _pn++){
    var _plist = (_pn === 1) ? WAYPOINTS2 : WAYPOINTS;
    if (!_plist) continue;
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(120,220,255,.22)';
    ctx.beginPath();
    for (var wi = 0; wi < _plist.length; wi++){
      var wp2 = waypointPx(wi, _pn);
      if (!wp2) continue;
      if (wi === 0) ctx.moveTo(wp2.x, wp2.y); else ctx.lineTo(wp2.x, wp2.y);
    }
    ctx.stroke();
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(180,240,255,.7)';
    ctx.stroke();
  }
  ctx.restore();
  // 起点 / 终点（v8.22：双入口地图有两个起点，都要标出来；终点共用基地所以只标一次）
  /* s1 取主路径最后一个拐点的像素坐标（基地）；_sp 遍历 0/1 两个入口各取 waypointPx(0,_sp)。
   * 起点用半径 0.35×CELL、透明度 0.25 的浅蓝圆作提示，不写文字也不挡路；双入口两个起点都画。 */
  var s1 = waypointPx(WAYPOINTS.length - 1);
  for (var _sp = 0; _sp < (WAYPOINTS2 ? 2 : 1); _sp++){
    var s0 = waypointPx(0, _sp);
    if (!s0) continue;
    ctx.fillStyle = 'rgba(120,200,255,.25)'; ctx.beginPath(); ctx.arc(s0.x, s0.y, CELL*0.35, 0, 6.3); ctx.fill();
  }
  /* 基地：半径 0.5×CELL 的粉红描边环随 gameT 做 ±12% 呼吸（节奏 3 rad/s），先 glow 粉色再描 3px 环；
   * 内部铺 0.42×CELL、0.28 透明的红粉色圆，最后居中写「基地」。文字基线用 y+0.12×CELL 近似垂直居中。 */
  var bp = 1 + Math.sin(gameT * 3) * 0.12;
  ctx.strokeStyle = 'rgba(255,110,140,.85)'; ctx.lineWidth = 3;
  glow('#ff5a78', 18);
  ctx.beginPath(); ctx.arc(s1.x, s1.y, CELL*0.5*bp, 0, 6.3); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,90,120,.28)'; ctx.beginPath(); ctx.arc(s1.x, s1.y, CELL*0.42, 0, 6.3); ctx.fill();
  ctx.fillStyle = '#ff8fa8'; ctx.font = 'bold ' + (CELL*0.34) + 'px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('基地', s1.x, s1.y + CELL*0.12);

  // 射程圈预览（画在路径之上、塔与敌人之下：既看得清范围，又不遮挡塔和怪）
  /* 预览状态由 03-utils.js 与 14-input.js 提供，pvOn=false 整段不画。pvx/pvy 是候选格中心；
   * pvT 是独立于 gameT 的预览计时（面板冻结战场时也继续走），所以下方 pvPulse 用 pvT 而不是 gameT。 */
  if (pvOn){
    var pvx = cx(pvC), pvy = cy(pvR);
    var pvPulse = 1 + Math.sin(pvT * 3.2) * 0.035;          // 轻微脉冲（pvT：面板打开时也继续呼吸）
    var pvMain = ELEMS[pvElem] ? pvElem : pvLastElem;
    if (!ELEMS[pvMain]) pvMain = 'fire';
    /* v6.9：不再叠其余塔的射程圈（多圈重叠看不懂），只画当前这一种，并标出「能覆盖几格路」 */
    /* pvMain 的兜底链：先 pvElem（当前悬停/上次建的塔型），不合法退回 pvLastElem，仍不合法再退回 'fire'，
     * 保证面板初始化/历史存档里的未知 key 不会让 ELEMS[pvMain].color 抛错。 */
    // 主射程圈：半透明填充 + 虚线描边
    var pvRad = pvRangePx(pvMain, pvTower) * pvPulse;
    pvRing(pvx, pvy, pvRad, ELEMS[pvMain].color, 1, 2.2, true);
    // 候选格/该塔所在格高亮
    ctx.save();
    /* 候选格高亮框：格子左上 +2px、边长 CELL-4px（四边各缩 2px，不压住相邻格线），圆角 0.14×CELL；
     * 用塔色 85% 透明描 2px。只在 save/restore 中临时改样式，不改已有路径。 */
    ctx.strokeStyle = pvRGBA(ELEMS[pvMain].color, 0.85); ctx.lineWidth = 2;
    roundRect(OX + pvC * CELL + 2, OY + pvR * CELL + 2, CELL - 4, CELL - 4, CELL * 0.14);
    ctx.stroke();
    ctx.restore();
    // 射程数值（压不住屏幕时下压到格子附近）
    ctx.save();
    /* 射程文字：格数= pvRangePx / CELL 保留 1 位小数；覆盖格数 pvCoverCount 返回范围内路径格数量。
     * 文字放圈顶上方 0.14×CELL，若会顶出画布就下钳到 y=0.30×CELL，避免被画面裁掉；字号 0.26×CELL 加粗。 */
    ctx.fillStyle = ELEMS[pvMain].color;
    ctx.font = 'bold ' + (CELL*0.26) + 'px sans-serif'; ctx.textAlign = 'center';
    var pvCover = pvCoverCount(pvC, pvR, pvRad);
    ctx.fillText(ELEMS[pvMain].icon + ' 射程 ' + (pvRangePx(pvMain, pvTower) / CELL).toFixed(1) + ' 格 · 覆盖 ' + pvCover + ' 格路',
                 pvx, Math.max(CELL * 0.30, pvy - pvRad - CELL * 0.14));
    ctx.restore();
  }

  // 共鸣连线
  /* 只检查每座塔右边 (dc=1,dr=0) 和下边 (dc=0,dr=1) 两个邻居，因为无向的相邻连线总会被位置更靠左/上的
   * 那座塔负责画，检查四邻会同一根线画两遍；这里也不检查对角线（共鸣判定只认正交相邻）。
   * 连线要求两座塔的 res.tags 都非空，即都确实参与了共鸣/共振（裂隙塔、孤立塔不画）。 */
  for (var ti = 0; ti < towers.length; ti++){
    var t = towers[ti];
    if (!t.res || !t.res.tags.length) continue;
    var nb = [[1,0],[0,1]];
    for (var n = 0; n < 2; n++){
      var o = towerAt(t.c + nb[n][0], t.r + nb[n][1]);
      if (!o || !o.res || !o.res.tags.length) continue;
      var same = (o.elem === t.elem);
      /* 连线颜色：同元素「共振」用暖金色，异元素组合共鸣用青蓝色，玩家一眼能区分。脉动 pulse 随 gameT
       * 在 0.24~1.0 间起伏并按塔下标 ti 错开相位，使全场连线不是同拍闪。先以更宽、0.35 透明度的同色线
       * 画外层光晕，再以窄亮线画芯线；宽度乘 pulse，所以呼吸同时改变粗细。 */
      ctx.beginPath();
      ctx.moveTo(cx(t.c), cy(t.r)); ctx.lineTo(cx(o.c), cy(o.r));
      var pulse = 0.62 + 0.38 * Math.sin(gameT * 5 + ti);
      ctx.lineWidth = (same ? 3.2 : 5.6) * pulse;
      ctx.strokeStyle = same ? 'rgba(255,215,106,.35)' : 'rgba(120,240,255,.35)';   // v7.6：外层宽描边代替发光
      ctx.lineWidth = (same ? 7.5 : 11) * pulse;
      ctx.stroke();
      ctx.strokeStyle = same ? 'rgba(255,225,140,1)' : 'rgba(180,245,255,1)';
      ctx.lineWidth = (same ? 2.2 : 3.4) * pulse;
      ctx.stroke();
    }
  }
  // 塔
  /* 塔按 towers 数组顺序画（不是按行排序），后画的会覆盖先画的；遍历中只读取塔属性、递减视觉计时。
   * 塔中心 (x,y) 来自网格中心换算 cx/cy；所有形状的相对尺寸按 CELL 缩放，与窗口大小无关。 */
  for (var k = 0; k < towers.length; k++){
    var tw = towers[k], def = ELEMS[tw.elem];
    /* 建造弹出：新塔的 buildT 初值 0.45 秒（04-towers.addTower），每帧递减；还在窗口内时 bScale 从
     * 0.5 线性长到 1（0.5+0.5×完成比例），radius=CELL×0.34×bScale，所以刚落地是小塔并很快弹到全尺寸。
     * 注意递减发生在 draw() 里：这里按真实渲染帧推进动画，不要因测试/预览重复调用 draw 而误以为只读。 */
    if (tw.buildT > 0) tw.buildT -= frameDt;
    var bScale = tw.buildT > 0 ? (0.5 + 0.5 * (1 - tw.buildT / 0.45)) : 1;
    var x = cx(tw.c), y = cy(tw.r), rad = CELL * 0.34 * bScale;
    if (tw.flash > 0) tw.flash -= frameDt;
    drawTowerBody(x, y, rad, tw.elem, def.color, k);
    // 被 BOSS 沉默：灰白覆盖 + ⚡ 断线标记
    /* silencedT 由 BOSS 的沉默技能写入（08-boss.js），大于 0 表示仍在停火期；这里只画灰白蒙层（55% 不透明度、
     * 半径 0.92×rad 的圆盖住塔身）、一圈 0.9 不透明的亮边和头顶的 ⚡。计时实际在 09-fire.js 的 updateTowers
     * 递减，绘制层不再重复递减，所以被静音时每帧仍是同一个覆盖效果。 */
    if (tw.silencedT > 0){
      ctx.save();
      ctx.globalAlpha = 0.55; ctx.fillStyle = '#aeb8c6';
      ctx.beginPath(); ctx.arc(x, y, rad * 0.92, 0, 6.3); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = '#efe9ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, rad + 3, 0, 6.3); ctx.stroke();
      ctx.fillStyle = '#efe9ff'; ctx.font = 'bold ' + (CELL*0.3) + 'px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⚡', x, y - rad - 3);
      ctx.restore();
    }
    // 辅助塔：显示光环范围
    /* 这里画的是固定半径 2.6×CELL 的淡紫虚线呼吸圈，作为「辅助塔有光环」的视觉标记；虚线间隔/偏移随
     * gameT 流动。真正给哪些塔加成的判定在 06-upgrades.js 的 auraBonus()（只检查上下左右四座相邻塔，
     * 且有天气/加成条件），两者不是同一套范围口径：这个圈不是精确可攻击区域，改表现时不要把它当伤害判定依据。 */
    if (def.aura){
      /* 半径 CELL×2.6、虚线 [0.14格, 0.16格]（周期 0.30格），偏移 -(gameT×CELL×0.6)%0.30格 让虚线缓缓流动；
       * 线宽 1.6、紫色 55% 透明；save/restore 防止线宽和虚线样式泄给后面的炮口。 */
      ctx.save();
      ctx.setLineDash([CELL * 0.14, CELL * 0.16]);
      ctx.lineDashOffset = -(gameT * CELL * 0.6) % (CELL * 0.3);
      ctx.strokeStyle = 'rgba(185,140,255,.55)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x, y, CELL * 2.6, 0, 6.3); ctx.stroke();
      ctx.restore();
    }
    // 炮口（攻击瞬间有闪光）
    /* 炮口：先 translate 到塔中心再 rotate(tw.ang)，后续用“本地坐标”画朝右的炮管；tw.ang 是 updateTowers
     * 用 atan2(目标y-中心y,目标x-中心x) 更新出的朝向弧度，因此炮管自然指向最近一次锁定的敌人。
     * 辅助塔没有瞄准攻击（ang 初始朝上），只画一个偏离 0.9×rad 的圆点；狙击用长枪管+浅色制退器；
     * 榴弹用粗短炮膛+深色开口；其余（含机枪等）共用标准圆角炮管。save/restore 收回旋转和本地坐标。 */
    ctx.save();
    ctx.translate(x, y); ctx.rotate(tw.ang);
    if (def.aura){
      ctx.fillStyle = def.color;
      ctx.beginPath(); ctx.arc(rad * 0.9, 0, rad * 0.22, 0, 6.3); ctx.fill();
    } else if (tw.elem === 'sniper'){
      /* TOWERS_V6_PATCH 狙击：细长枪管 + 制退器 */
      ctx.fillStyle = def.color;
      roundRect(rad * 0.10, -rad * 0.09, rad * 1.95, rad * 0.18, rad * 0.09); ctx.fill();
      ctx.fillStyle = '#eafcff';
      roundRect(rad * 1.72, -rad * 0.17, rad * 0.30, rad * 0.34, rad * 0.06); ctx.fill();
    } else if (tw.elem === 'mortar'){
      /* TOWERS_V6_PATCH 榴弹：粗短炮管 + 开口炮口 */
      ctx.fillStyle = def.color;
      roundRect(rad * 0.12, -rad * 0.38, rad * 0.95, rad * 0.76, rad * 0.24); ctx.fill();
      ctx.fillStyle = '#2a1c08';
      roundRect(rad * 0.92, -rad * 0.46, rad * 0.26, rad * 0.92, rad * 0.12); ctx.fill();
    } else {
      ctx.fillStyle = def.color;
      roundRect(rad * 0.2, -rad * 0.16, rad * 1.05, rad * 0.32, rad * 0.14); ctx.fill();
    }
    if (tw.flash > 0){
      /* 炮口闪光：tw.flash 在开火时被设为 0.1 秒、在 draw 里按 frameDt 递减；alpha=flash/0.1 即从 1 淡到 0。
       * 闪光画在本地炮口位置 rad×fx2（狙击枪管长取 2.05、榴弹取 1.18、其余 1.25），半径按塔型取 0.44 或 0.3
       * 倍；临时 glow 塔色、填近白亮斑，随后清 shadowBlur/alpha，外层 restore 再还原整套状态。 */
      ctx.globalAlpha = tw.flash / 0.1;
      ctx.fillStyle = '#FBF9FE';
      glow(def.color, 18);
      var fx2 = (tw.elem === 'sniper') ? 2.05 : ((tw.elem === 'mortar') ? 1.18 : 1.25);
      ctx.beginPath(); ctx.arc(rad * fx2, 0, rad * (tw.elem === 'mortar' ? 0.44 : 0.3), 0, 6.3); ctx.fill();
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    ctx.restore();
    // 等级
    /* 只有 Lv>1 才在塔上方标金色 LvN，字号 0.26×CELL，居中；y 在塔身顶上方 4px，和后面退款倒计时错开。 */
    if (tw.lv > 1){
      ctx.fillStyle = '#ffd76a'; ctx.font = 'bold ' + (CELL*0.26) + 'px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Lv' + tw.lv, x, y - rad - 4);
    }
    // 共鸣光环（有共鸣的塔外圈脉冲）
    /* res 由 recalcResonance() 写入每座塔；有 tags 表示参与共鸣/共振。外圈半径在 rad+4 上下摆 ±2.6 像素，
     * 线宽 2.4 青色；塔下方只印第一个标签 tags[0]（多标签时其余在点开的面板里看）。 */
    if (tw.res && tw.res.tags.length){
      var pr = rad + 4 + Math.sin(gameT * 5 + k) * 2.6;
      ctx.strokeStyle = 'rgba(140,240,255,.9)'; ctx.lineWidth = 2.4;      // v7.6：共鸣光环不再开发光
      ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.3); ctx.stroke();
      ctx.fillStyle = '#8ff0ff'; ctx.font = 'bold ' + (CELL*0.22) + 'px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(tw.res.tags[0], x, y + rad + CELL*0.28);
    }
    // 建塔悔棋：5 秒内塔身外圈显示倒计时进度环（点它可全额退款）
    /* fresh 是剩余全额退款秒数（初始 FRESH_TIME=5，由 16-loop 每帧递减；面板打开冻结战斗时仍会走，只有 paused 停）。
     * 进度 fk=fresh/FRESH_TIME 先夹到 0~1，画两条同心弧：底圈 rgba(255,215,106,.26)；金色弧从正上方 -π/2 起
     * 顺时针扫 2π×fk，剩余时间越短弧越短。环半径 rad+6、线宽 3；上面的倒计时用 Math.ceil(fresh) 向上取整
     * 避免还在窗口内却显示 0s，若同时有 Lv 标签就把退款数字上移到 CELL×0.34 上方防止文字重叠。 */
    if (tw.fresh > 0){
      var fk = Math.max(0, Math.min(1, tw.fresh / FRESH_TIME));
      ctx.save();
      ctx.strokeStyle = 'rgba(255,215,106,.26)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, rad + 6, 0, 6.3); ctx.stroke();
      ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, rad + 6, -Math.PI / 2, -Math.PI / 2 + 6.2832 * fk); ctx.stroke();
      ctx.fillStyle = '#ffe6a6'; ctx.font = 'bold ' + (CELL*0.22) + 'px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('↩ ' + Math.ceil(tw.fresh) + 's', x, y - rad - (tw.lv > 1 ? CELL*0.34 : 5));
      ctx.restore();
    }
  }
  // 敌人
  /* 敌人逐个从贴图缓存画渐变球体，再叠加拖尾、状态环与特性标记；所有位置 (e.x,e.y) 都是移动系统写好的
   * 逻辑像素路径坐标，本循环不移动它们，只按 frameDt 递减出生动画 e.spawnT。所有敌人画完才画光束/粒子，
   * 所以光束、飘字会压在敌人之上。 */
  for (var ei = 0; ei < enemies.length; ei++){
    var e = enemies[ei];
    /* 出生弹出：常规出生把 e.spawnT 设为 0.36 秒（08-boss 的召唤落点也会重置），每帧递减；sp 从 0.35 长到 1，
     * 用来缩放球体和拖尾。wob 是 ±5.5% 的呼吸/走路摆动，e.walk 是每只怪不同的相位，让一群怪不同步。
     * 同样提示：递减发生在绘制里，不是纯展示函数。 */
    if (e.spawnT > 0) e.spawnT -= frameDt;
    var sp = e.spawnT > 0 ? (0.35 + 0.65 * (1 - e.spawnT / 0.36)) : 1;   // 出生弹出
    var wob = 1 + Math.sin(gameT * 8 + (e.walk || 0)) * 0.055;            // 走路摆动
    ctx.save();
    // 拖尾
    /* v5.5：自爆兵冲刺 / 重装冲锋时拖尾加长 */
    /* 拖尾是沿移动反方向错开的一个半透明（alpha .28）同色圆：中心= e位置 - (cos(e.dir),sin(e.dir))×e.r×_tk，
     * 半径 0.7×e.r×sp。_tk 普通 .9、自爆兵冲刺(sprinting) 2.6、重装冲锋(chargingT>0) 2.4；冲刺和冲锋都满足时
     * 后面的赋值覆盖成 2.4。e.dir 是敌人朝向的弧度，0 向右、π/2 向下。 */
    var _tk = 0.9;
    if (e.sprinting) _tk = 2.6;
    if (e.chargingT > 0) _tk = 2.4;
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = e.color;
    ctx.beginPath(); ctx.arc(e.x - Math.cos(e.dir)*e.r*_tk, e.y - Math.sin(e.dir)*e.r*_tk, e.r*0.7*sp, 0, 6.3); ctx.fill();
    ctx.globalAlpha = 1;
    if (e.boss){ glow(e.color, 22); }
    // 狂暴：红色光环脉冲（一圈，便宜）
    /* BOSS 狂暴（enraged=true，血量跌破 40% 时由 08-boss 写入）：额外画红色警示环，半径在 r+6 上下 ±3.5px、
     * 透明度在 0.30~0.80 间以 7 rad/s 跳动，线宽 3，并临时设置 18px 红色阴影；嵌入 save/restore 只影响这段。 */
    if (e.boss && e.enraged){
      ctx.save();
      ctx.globalAlpha = 0.55 + Math.sin(gameT * 7) * 0.25;
      ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 3;
      ctx.shadowBlur = 18; ctx.shadowColor = '#ff3b3b';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 6 + Math.sin(gameT * 7) * 3.5, 0, 6.3); ctx.stroke();
      ctx.restore();
    }
    // 渐变球体（v7.6：用预渲染贴图，不再每帧建渐变）
    /* v8.8 词缀视觉：外圈彩色光环 + 头顶图标；隐身时整体半透明 */
    if (e.aff){
      ctx.save();
      ctx.globalAlpha = e.hidden ? 0.3 : 0.85;
      ctx.strokeStyle = e.aff.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 5.5, 0, 6.3); ctx.stroke();
      ctx.font = 'bold ' + Math.max(11, Math.round(e.r * 1.05)) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.fillStyle = e.aff.color;
      ctx.fillText(e.aff.icon, e.x, e.y - e.r - 7);
      ctx.restore();
    }
    if (e.hidden) ctx.globalAlpha = 0.35;
    /* 贴图按 (基础色, 逻辑半径, 是否受击闪白, 当前美术风格, 敌人type) 取；受击时 e.hitFlash>0（受击后 0.12 秒）用白亮变体。
     * _k = 当前应有半径(r×出生比例×摆动)/(贴图记录的原始 base) → 同一张贴图可按动画缩放；_ds=贴图边长×_k。
     * 图像是正方形、以敌人中心对齐：左上角=(e.x-_ds/2,e.y-_ds/2)，宽高=_ds×_ds（贴图自带描边余量）。 */
    var _tex = enemySprite(e.color, e.r, e.hitFlash > 0, ENEMY_ART, e.type);   /* v8.11：按当前美术风格取贴图 */
    var _k = (e.r * sp * wob) / _tex.base;
    var _ds = _tex.size * _k;
    ctx.drawImage(_tex.cv, e.x - _ds / 2, e.y - _ds / 2, _ds, _ds);
    if (e.hidden) ctx.globalAlpha = 1;              /* v8.8：还原透明度（隐身只影响球体） */
    /* 免疫减速（如护盾怪/冲锋重装）：紫色提示环，半径 e.r+3.5、线宽 2.2，告诉玩家冰霜类效果对它无效；
     * 具体是否减速在 09-fire.js/08-boss.js 的实战逻辑处理，这里只是外观。 */
    if (e.immuneSlow){
      ctx.strokeStyle = 'rgba(180,140,255,.9)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 3.5, 0, 6.3); ctx.stroke();
    }
    if (e.shieldT > 0){                            // 出生护罩：青色脉冲环
      /* 出生护罩持续期间（shieldT）的提示环：透明度 0.35+0.35|sin(7×gameT)|、半径 r+4±1.3px、线宽 2.2。
       * 名字里的 shieldT 是出生保护计时，不等同于医疗兵给的 shieldBuffT。 */
      ctx.strokeStyle = 'rgba(150,240,255,' + (0.35 + 0.35 * Math.abs(Math.sin(gameT * 7))) + ')';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 4 + Math.sin(gameT * 9) * 1.3, 0, 6.3); ctx.stroke();
    }
    /* —— v5.5 新怪专属造型标记（沿用渐变球体+描边，不引入任何图片资源）—— */
    if (e.heal){                                   // 医疗兵：治疗范围（淡绿虚线圈）
      /* 医疗兵治疗范围示意：半径 2×CELL 的淡绿虚线圆（dash 0.12格/0.14格、线宽1.4、alpha .26）；
       * 与 08-boss.updateMobSkills 中的治疗半径 2×CELL 对应。 */
      ctx.save();
      ctx.setLineDash([CELL * 0.12, CELL * 0.14]);
      ctx.strokeStyle = 'rgba(120,255,170,.26)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(e.x, e.y, CELL * 2, 0, 6.3); ctx.stroke();
      ctx.restore();
    }
    if (e.healGlow > 0){                           // 刚被治疗：淡绿描边
      /* 被治疗后的短促反馈：e.healGlow 是递减秒数，乘以 1.6 转成透明度并封顶 0.9，在 r+2.5 处描 2.6px 淡绿环。 */
      ctx.strokeStyle = 'rgba(140,255,180,' + Math.min(0.9, e.healGlow * 1.6) + ')';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 2.5, 0, 6.3); ctx.stroke();
    }
    if (e.heal){                                   // 医疗兵：绿色十字
      /* 医疗兵标志：在球体上画一横一竖两条 ±0.62×r 的亮绿线（线宽 3），组成医疗十字。 */
      ctx.strokeStyle = '#7cffb0'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(e.x - e.r*0.62, e.y); ctx.lineTo(e.x + e.r*0.62, e.y);
      ctx.moveTo(e.x, e.y - e.r*0.62); ctx.lineTo(e.x, e.y + e.r*0.62);
      ctx.stroke();
    }
    if (e.split){                                  // 分裂虫：紫色裂纹
      /* 分裂虫标志：两条共中心点的折线（都在中心右上方 (x+0.06r,y-0.05r) 汇合，一条向左上/左下，另一条向右下），
       * 线宽 1.6 的浅紫裂纹，提示死亡后会分裂；实际分裂逻辑在 08-boss.killEnemy。 */
      ctx.strokeStyle = 'rgba(232,214,255,.92)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(e.x - e.r*0.50, e.y - e.r*0.45); ctx.lineTo(e.x + e.r*0.06, e.y - e.r*0.05);
      ctx.lineTo(e.x - e.r*0.30, e.y + e.r*0.35); ctx.moveTo(e.x + e.r*0.52, e.y + e.r*0.40);
      ctx.lineTo(e.x + e.r*0.06, e.y - e.r*0.05);
      ctx.stroke();
    }
    if (e.bomb){                                   // 自爆兵：橙红外圈闪烁（冲刺时更快更亮）
      /* 自爆兵警示：_bl=0.4+|sin(gameT×频率)|×0.6 → 透明度 0.4~1.0，平时频率 6、冲刺(sprinting) 时 14 且改用
       * 更亮的米白 '#fff2c8'（平时橙 '#ff9a3a'）；半径 r+2.6、线宽 2.2，save/restore 只改这一段透明度。 */
      var _bl = 0.4 + Math.abs(Math.sin(gameT * (e.sprinting ? 14 : 6))) * 0.6;
      ctx.save(); ctx.globalAlpha = _bl;
      ctx.strokeStyle = e.sprinting ? '#fff2c8' : '#ff9a3a'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 2.6, 0, 6.3); ctx.stroke();
      ctx.restore();
    }
    if (e.aura){                                   // 精英队长：金色外圈 + 头顶星标
      /* 精英队长：r+4.5 处金色外环（带 12px 光晕）用 save/restore 保持；星标则用 poly 在当前绘制中心上方
       * (e.y-r-9) 画半径 0.34×r 的五边形，再用普通 fill/stroke 上金底深金边（poly 只建路径）。 */
      ctx.save();
      ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.4;
      glow('#ffd24a', 12);
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 4.5, 0, 6.3); ctx.stroke();
      ctx.restore();
      poly(e.x, e.y - e.r - 9, e.r * 0.34, 5, -Math.PI/2);
      ctx.fillStyle = '#ffd24a'; ctx.fill();
      ctx.strokeStyle = 'rgba(90,60,0,.9)'; ctx.lineWidth = 1; ctx.stroke();
    }
    if (e.charge){                                 // 重装冲锋：深灰重甲环 + 冲锋时白色速度线
      /* 重装冲锋：常驻一条半径 0.56×r 的深紫灰重甲环（线宽 2.8）；当 chargingT>0 表示正在冲锋，额外在身后
       * 画 3 条白色速度线。 */
      ctx.strokeStyle = 'rgba(58,44,84,.95)'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 0.56, 0, 6.3); ctx.stroke();
      if (e.chargingT > 0){
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 249, 254,.85)'; ctx.lineWidth = 1.8;
        /* 速度线：_sk=0,1,2 → _so=(-0.55,0,+0.55)×e.r，是垂直移动方向的横向偏移；起点在中心反方向 1.6×r 处，
         * 终点到 3.0×r 处。数学上：反方向向量 (-cos dir,-sin dir) 乘距离，再加垂直向量 (-sin dir, cos dir) 乘
         * _so 作侧移，因此三条线平行拖在尾巴后方，与敌人朝向一致。 */
        for (var _sk = 0; _sk < 3; _sk++){
          var _so = (_sk - 1) * e.r * 0.55;
          var _cx = Math.cos(e.dir), _sy = Math.sin(e.dir);
          ctx.beginPath();
          ctx.moveTo(e.x - _cx*e.r*1.6 - _sy*_so, e.y - _sy*e.r*1.6 + _cx*_so);
          ctx.lineTo(e.x - _cx*e.r*3.0 - _sy*_so, e.y - _sy*e.r*3.0 + _cx*_so);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    /* 到这里本敌人的拖尾/描边等临时状态已由上一行配平 restore 回刚进入本循环时的 ctx.save() 快照。 */
    ctx.restore();
    // 血条
    /* 血条（在敌人 save/restore 之外画，不受旋转/阴影影响）：底槽宽 2.4×r、高 4px，位置在敌人顶部上方 9px；
     * 先填深色槽，再按 hp/maxhp 比例画彩色前景。颜色阈值：>50% 绿 '#7cf5a0'，>22% 黄 '#ffd76a'，更低红 '#ff5a6a'；
     * 前景宽度乘 Math.max(0,hp/maxhp)（只防负数，不封顶到 1，正常血量不会超过上限）。 */
    var hw = e.r * 2.4;
    /* 出生弹出前段（sp<0.9）只要跳过血条即可。原先这里多写了一次 ctx.restore()：本循环的 save 已在上一行
     * 配平，这次多弹会提前弹掉 draw() 最外层的 save，末尾那次 restore 就落到空栈（浏览器对空栈 restore
     * 直接忽略）。实测在 DPR=2 的手机视口给主画布 save/restore 计数：进教学约 1 秒 save 272 次、restore 288 次，
     * 已有 16 次多余恢复；长时间运行会让外层样式快照/线宽/透明度失去隔离。根因是 save/restore 次数不等，
     * 所以删掉多余的 restore，只保留 continue；不改变任何战斗数值。 */
    if (sp < 0.9) continue;
    ctx.fillStyle = 'rgba(30, 25, 41,.55)'; ctx.fillRect(e.x - hw/2, e.y - e.r - 9, hw, 4);
    ctx.fillStyle = e.hp/e.maxhp > 0.5 ? '#7cf5a0' : (e.hp/e.maxhp > 0.22 ? '#ffd76a' : '#ff5a6a');
    ctx.fillRect(e.x - hw/2, e.y - e.r - 9, hw * Math.max(0, e.hp/e.maxhp), 4);
  }
  // 光束
  /* 光束池（11-fx.js）：addBeam 创建持续 0.13 秒的炮击光束，addHealBeam 创建 0.45 秒的绿色治疗光束；
   * 对象的 life 由 16-loop 每帧递减，到期会被删，所以这里拿到的是 0<life≤max。a=剩余比例，越旧越小：
   * 先以 b.color、alpha=a×.35、线宽 8a+1.4 画外发光，再以近白 '#FBF9FE'、alpha=a、线宽 2.2a+.5 重描同一条
   * 线（不重新 beginPath）作为光芯；两次都随寿命变细变淡。lineCap='round' 在循环前只设一次，圆头端更柔。 */
  ctx.lineCap = 'round';
  for (var bi = 0; bi < beams.length; bi++){
    var b = beams[bi], a = b.life / b.max;
    ctx.globalAlpha = a * 0.35;
    ctx.strokeStyle = b.color; ctx.lineWidth = 8 * a + 1.4;
    ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    ctx.globalAlpha = a;
    ctx.lineWidth = 2.2 * a + 0.5; ctx.strokeStyle = '#FBF9FE';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  /* TOWERS_V6_PATCH：命中圈——火焰橙圈 / 毒绿环 / 冰冻霜环 / 榴弹琥珀圈，画在粒子之下 */
  /* rings 里的每项 {x,y,color,rad,life,max} 由 09-fire.addRing 写入：毒/冰是范围挂状态的光圈，溅射/爆裂是伤害圈。
   * rgr.max 是初始寿命；rgk=已消耗比例，透明度按剩余比例×.85，线宽从 3.4 收到 0.8（越老越细），半径按 rgr.rad
   * 从 35% 扩散到 100%（0.35+0.65×rgk），形成向外扩散后淡出的命中反馈。半径上限 rad 由来源给（通常 CELL×范围）。 */
  for (var rgi = 0; rgi < rings.length; rgi++){
    var rgr = rings[rgi], rgk = 1 - Math.max(0, rgr.life) / rgr.max;
    ctx.globalAlpha = Math.max(0, rgr.life / rgr.max) * 0.85;
    ctx.strokeStyle = rgr.color; ctx.lineWidth = 2.6 * (1 - rgk) + 0.8;
    ctx.beginPath(); ctx.arc(rgr.x, rgr.y, rgr.rad * (0.35 + 0.65 * rgk), 0, 6.3); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // 粒子
  /* 粒子池（11-fx.burst）：每个 {x,y,r,color,life,max}；位置/速度由 frame() 先更新，这里只按剩余寿命比例画圆点，
   * globalAlpha=life/max 则越接近消失越透明；每个粒子绘制后恢复 alpha=1，避免影响下一个。粒子的 r 是像素半径。 */
  for (var pi = 0; pi < parts.length; pi++){
    var p2 = parts[pi];
    ctx.globalAlpha = Math.max(0, p2.life / p2.max);
    ctx.fillStyle = p2.color;
    ctx.beginPath(); ctx.arc(p2.x, p2.y, p2.r, 0, 6.3); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // 飘字
  /* 飘字池（11-fx.addFloat）：{x,y,txt,color,life,max}，fa=剩余寿命比例。字号固定为加粗 0.34×CELL 居中；
   * 纵坐标在基准 y 上再减去 (1-fa)×0.7×CELL：fa 从 1 降到 0 时文字向上漂移 0.7 格，同时 alpha 随 fa 淡出。 */
  for (var fi = 0; fi < floats.length; fi++){
    var f = floats[fi], fa = f.life / f.max;
    ctx.globalAlpha = fa;
    ctx.fillStyle = f.color; ctx.font = 'bold ' + (CELL*0.34) + 'px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(f.txt, f.x, f.y - (1 - fa) * CELL * 0.7);
    ctx.globalAlpha = 1;
  }
  // 金币飞行（向金币栏飞）
  /* 击杀金币飞行点：coinFly 的项 {x,y,t,g} 由 08-boss.killEnemy 推入，t 是 0→1 的进度，由 frame() 按 dt×2.6 推进，
   * 所以约 0.38 秒飞完（受倍速影响）；g 是金额仅作记录，本段不读。目标固定为顶部金币栏附近 (OX+CELL×1.2, -10)，
   * 负 y 是有意让终点落在画布上方；横纵位移都乘 k² 先慢后快，另减 sin(kπ)×44px 的抛物线拱起，最高约 44px；
   * alpha=1-k×0.5 逐渐变淡，圆点半径 4.5px、金色并带 10px 发光。画完清 shadowBlur/globalAlpha。 */
  for (var cfi = 0; cfi < coinFly.length; cfi++){
    var cfx = coinFly[cfi];
    var tx = OX + CELL * 1.2, ty = -10;
    var k = cfx.t;
    var pxx = cfx.x + (tx - cfx.x) * k * k;
    var pyy = cfx.y + (ty - cfx.y) * k * k - Math.sin(k * Math.PI) * 44;
    ctx.globalAlpha = 1 - k * 0.5;
    ctx.fillStyle = '#ffd76a'; glow('#ffcf4a', 10);
    ctx.beginPath(); ctx.arc(pxx, pyy, 4.5, 0, 6.3); ctx.fill();
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
  // 连杀提示：右侧右对齐 + 五档配色 + 分级动画（实现见 drawComboBadge，不再居中压在 W/2 挡战场）
  drawComboBadge();
  // 波次横幅
  /* 波次横幅：文字/剩余秒数来自 11-fx.showBanner（bannerT=1.7 秒）。alpha=min(1,bannerT/0.5)：前 1.2 秒全显，
   * 最后 0.5 秒线性淡出。字号 9%×W 居中放在画布高度 32% 处，浅青字 + 紫色 24px 光晕；之后清 shadow/alpha。 */
  if (bannerT > 0){
    ctx.globalAlpha = Math.min(1, bannerT / 0.5);
    ctx.fillStyle = '#8fe4ff'; ctx.font = 'bold ' + (W*0.09) + 'px sans-serif'; ctx.textAlign = 'center';
    glow('rgba(187,156,255,.9)', 24);
    ctx.fillText(banner, W/2, H*0.32);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
  // 受击红闪
  /* 漏怪扣血时 flashHurt 把 hurtT 置 0.32，16-loop 递减；这里用 rgba(255,60,80,hurtT×.5) 整屏覆盖，
   * 剩余时间越少红色越淡，是“基地被攻击”的即时反馈。会遮在文字之上但时间很短。 */
  if (hurtT > 0){
    ctx.fillStyle = 'rgba(255,60,80,' + (hurtT * 0.5) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  // FPS（右下角自检用，不占 UI 位置）
  /* FPS 自检字：16-loop 每 0.5 秒把结果写到全局 fpsTxt（如 '60 FPS'），空字符串时不画。70% 不透明度、
   * 绿色等宽字体、字号 max(10px, 0.24×CELL)，右下角内缩 8/6px；改完 alpha 还原。只作调试小字，不是游戏 HUD。 */
  if (fpsTxt){
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#7cf5c0';
    ctx.font = 'bold ' + Math.max(10, CELL * 0.24) + 'px monospace';
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(fpsTxt, W - 8, H - 6);
    ctx.globalAlpha = 1;
  }
  /* 与 draw() 开头的 ctx.save() 配平。敌人循环内已不再多调 restore，这一层样式快照不会提前弹出。 */
  ctx.restore();
}

/* 文件尾备注：draw() 只负责画到 #cv，不更新 DOM 的 HUD；它依赖的 ctx 变换、W/H/CELL 与各实体字段
 * 都由其他模块写入。调整任何缓存键或绘制顺序时，请同时回归测试 4 套敌人美术、双入口地图与低画质模式。 */
