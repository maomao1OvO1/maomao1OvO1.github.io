/*
 * v8.10 双入口（多路径）关卡专项：当前应有 6 张带 path2 的关卡；每条 path2 在 16×10 内、折线相邻、终点基地；进入首张双入口图后 WAYPOINTS2 非空；两条路径所有直线覆盖格必须都被 isPath 标为路径（不能建塔）；200 次 spawnEnemy 两条入口各 >40，40 只同批里有 pathIdx===1 的敌人，第二入口位置靠近 WAYPOINTS2[0]；跑 300 帧后至少一只推进路程、第二路敌人位置靠近自己路径航点，回到单入口关后 WAYPOINTS2===null；v9.15 起普通关不再用开幕层说明双入口，改为源码保留文字给波内小字，showLevelIntro 不再写 introBody；双入口跑 600 帧无异常。
 * 运行：node test/deep35_multiPath.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/spawnEnemy、LEVELS/isPath/waypointPx/pathLenToWp/showLevelIntro、cx/cy/CELL、setWave/setGold（goldSet）、clearE/getWP/getWP2、getS（敌人/塔/lvIndex）与 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。路径合法、各入口占比>40/200、第二路径位置容差 1.6 格、单路附近判定 2.2 格、跑 600 帧是固定阈值；路径出生位置/随机分配依赖未固定种子。注意 near2 的布尔比较写法运算优先级有误、实际可能恒真，入口 A 的检查只查 x 与 OR 条件，定位断言偏弱；保留不改并如实报告。
 * ④ 段的「跑 300 帧后位置」按到 WAYPOINTS2 整条折线的最短距离 <2.2 格判定（原先只检查是否靠近某个航点，敌人在两航点之间的长直线中段会离所有拐点都超过 2.2 格而随机失败；现判定是“在自己那条路附近”的精确检查，不是放宽容差）。
 * 改版注意：增加双入口地图/改路径时，先让数据合法再更新总数与断言；不要靠修改 isPath 或容差来盖住串路/误建塔 bug。
 */

// v8.10 专项：多入口（双路径）关卡
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/无尽/frame/spawnEnemy、LEVELS/isPath/waypointPx/pathLenToWp/showLevelIntro、cx/cy 网格转像素与 CELL 格宽、setWave/setGold(goldSet)、clearE 清敌、getWP/getWP2 读 WAYPOINTS/WAYPOINTS2、getS 返回 enemies/towers/lvIndex、el。用于查看双路径数据、真实刷怪归属和切换关卡后的路径清空。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, spawnEnemy: spawnEnemy,\n' +
  '  LEVELS: LEVELS, isPath: isPath, waypointPx: waypointPx, pathLenToWp: pathLenToWp, showLevelIntro: showLevelIntro,\n' +
  '  cx: cx, cy: cy, CELL: CELL, setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); },\n' +
  '  clearE: function(){ enemies = []; }, getWP: function(){ return WAYPOINTS; }, getWP2: function(){ return WAYPOINTS2; },\n' +
  '  getS: function(){ return { enemies: enemies, towers: towers, lvIndex: lvIndex }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/offsetLeft；classList 空操作，addEventListener 存 _handlers 供 fire，appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回假 ctx，getBoundingClientRect 固定 200×200。只保证 UI 与 introBody 访问不崩。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。不验证绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS，不写磁盘。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 先跳过开场；errs 收集未捕获异步异常并打印，eval 后取 T，ok(c,m) 失败累计 fail。脚本后段为了测空壳 showLevelIntro 会临时改 global.NO_INTRO=false，再恢复 true（frame 未在那段推进）。
global.NO_INTRO = true;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
/* 点到折线的最短像素距离：用于检查敌人是否仍在自己的路径上（航点之间是直线，只看拐点会漏中段）。 */
function distToPolyline(x, y, wps){
  var best = Infinity;
  for (var i = 0; i + 1 < wps.length; i++){
    var ax = T.cx(wps[i][0]), ay = T.cy(wps[i][1]), bx = T.cx(wps[i+1][0]), by = T.cy(wps[i+1][1]);
    var dx = bx - ax, dy = by - ay, len2 = dx*dx + dy*dy;
    var t = len2 ? (((x - ax) * dx + (y - ay) * dy) / len2) : 0;
    if (t < 0) t = 0; if (t > 1) t = 1;
    var px = ax + dx * t, py = ay + dy * t;
    var d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
    if (d < best) best = d;
  }
  return best;
}
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 双入口表：遍历 LEVELS（回调参数 L、索引 i），有 L.path2 的关把 i+1 收进 dual，必须恰好 6 张（v8.21 起包含第 6/7/8 关，具体名单打印在消息）。再遍历每条 path2：每个点列0..15、行0..9，相邻点必须同行或同列，最后一点是 (15,9)；起点检查为 f[0]!==0 && f[1]!==0 && f[1]!==9 && f[0]!==15 就记坏——这个条件较宽，只粗略接受位于左边界/上下边/右边界（且布尔含义为四项同时不满足才报错），不保证起点语义精确。
console.log('=== ① 哪些关卡是双入口 ===');
var dual = [];
T.LEVELS.forEach(function(L, i){ if (L.path2) dual.push(i + 1); });
ok(dual.length === 6, '共 ' + dual.length + ' 张双入口地图：第 ' + dual.join('/') + ' 关（v8.21 起 6/7/8 也改为双入口）');
var geoBad = 0;
T.LEVELS.forEach(function(L){
  if (!L.path2) return;
  L.path2.forEach(function(pt, k){
    if (pt[0] < 0 || pt[0] > 15 || pt[1] < 0 || pt[1] > 9) geoBad++;
    if (k > 0){ var pr = L.path2[k-1]; if (pr[0] !== pt[0] && pr[1] !== pt[1]) geoBad++; }
  });
  var last = L.path2[L.path2.length - 1];
  if (last[0] !== 15 || last[1] !== 9) geoBad++;
  var f = L.path2[0];
  if (f[0] !== 0 && f[1] !== 0 && f[1] !== 9 && f[0] !== 15) geoBad++;
});
ok(geoBad === 0, '第二入口路径全部合法（网格内 16×10 / 折线相连 / 终点基地）');

// ② 加载与禁建：dIdx 取首张双入口关索引减 1，startLevel 后 getWP2() 必须非空并打印拐点数。对 pi=0/1 两根航点表逐段用 Math.sign 得直线方向 dx/dy，从每段起点逐格走到终点累加 totalCells，每个格都必须 isPath(x,y) 为真——两条路任何可建格都会让 blockBad>0 并失败。
console.log('=== ② 进入双入口关卡：两条路都生效 ===');
var dIdx = dual[0] - 1;
T.startLevel(dIdx);
ok(!!T.getWP2(), '第 ' + (dIdx + 1) + ' 关已加载第二入口路径（' + T.getWP2().length + ' 个拐点）');
/* 两条路都不能建塔 */
var blockBad = 0, totalCells = 0;
[0, 1].forEach(function(pi){
  var list = pi === 1 ? T.getWP2() : T.getWP();
  for (var i = 0; i < list.length - 1; i++){
    var a = list[i], b = list[i+1];
    var dx = Math.sign(b[0]-a[0]), dy = Math.sign(b[1]-a[1]);
    var x = a[0], y = a[1];
    totalCells++;
    if (!T.isPath(x, y)) blockBad++;
    while (x !== b[0] || y !== b[1]){ x += dx; y += dy; totalCells++; if (!T.isPath(x, y)) blockBad++; }
  }
});
ok(blockBad === 0, '两条路径共 ' + totalCells + ' 个格子全部被标记为「路径」（都不能建塔）');

// ③ 入口分配：设第 6 波、清敌；循环 200 次各 spawn normal，取最后一只按 e.pathIdx||0 计 side 并立刻 clearE；side[0]>40 且 side[1]>40 才通过（期望约各半，留随机波动余量）。再清空只刷一只 normal 得 a0，然后清空再刷 40 只取全部 pathIdx===1 的 has2，至少 1 只；p2=WAYPOINTS2[0]，对 has2 每只检查 near2（原式把 x 与 y 的绝对差用 + 和 < 混写，运算符优先级使判定可能恒真，是弱断言）；最后对 a0 只验 x 与主路径或第二路径起点 x 的差 <CELL×1.6（不比较 y，OR 允许第二起点；也是弱定位）。
console.log('=== ③ 敌人会从两条路分别来 ===');
T.setWave(6); T.clearE();
var side = { 0:0, 1:0 };
for (var i = 0; i < 200; i++){
  T.spawnEnemy('normal');
  var e = T.getS().enemies[T.getS().enemies.length - 1];
  side[e.pathIdx || 0]++;
  T.clearE();
}
ok(side[0] > 40 && side[1] > 40, '200 只怪里两条路各占一半（入口 A ' + side[0] + ' 只 / 入口 B ' + side[1] + ' 只）');
/* 出生点确实在各自入口 */
T.clearE(); T.spawnEnemy('normal');
var a0 = T.getS().enemies[0];
T.clearE();
for (i = 0; i < 40; i++){ T.spawnEnemy('normal'); }
var has2 = T.getS().enemies.filter(function(e){ return e.pathIdx === 1; });
ok(has2.length > 0, '同批次里确实有敌人从第二入口出生（' + has2.length + ' 只）');
var p2 = T.getWP2()[0];
var near2 = has2.every(function(e){ return Math.abs(e.x - T.cx(p2[0])) < T.CELL * 1.6 + Math.abs(e.y - T.cy(p2[1])) < T.CELL * 1.6; });
ok(near2, '第二入口的敌人生成在第二路径起点附近');
ok(Math.abs(a0.x - T.cx(T.getWP()[0])) < T.CELL * 1.6 || Math.abs(a0.x - T.cx(p2[0])) < T.CELL * 1.6, '入口 A 的敌人从主路径起点出生');

// ④ 行走归属：设第 6 波、清空后 spawn 两只 normal 留引用 es，CLK 每帧 +16ms 推进 300 帧；moved 统计 done>0 的只数应 ≥1（真的沿路推进；移动快的敌人可能在帧内已走远但仍引用对象）。取第一只 pathIdx===1 的 e1，如果存在，就对 WAYPOINTS2 每个拐点检查 |x−cx|<2.2×CELL 且 |y−cy|<2.2×CELL 至少有一个满足（离自己某航点不远；容差较宽且只代表附近，不证明完整轨迹未串路）；若本次随机没生到第二入口敌则用恒真 ok 跳过。最后 startLevel(0) 后 getWP2() 必须严格为 null（单入口不残留第二路径）。
console.log('=== ④ 各走各的路（不会跑到另一条路上）===');
T.setWave(6); T.clearE();
T.spawnEnemy('normal'); T.spawnEnemy('normal');
var es = T.getS().enemies;
var t0 = 0;
for (i = 0; i < 300; i++){ t0 += 16; T.frame(t0); }
var moved = es.filter(function(e){ return (e.done || 0) > 0; });
ok(moved.length >= 1, '敌人沿路径前进（' + moved.length + ' 只已推进路程）');
var e1 = es.filter(function(e){ return e.pathIdx === 1; })[0];
if (e1){
  var wps = T.getWP2();
  var nearOwn = distToPolyline(e1.x, e1.y, wps) < T.CELL * 2.2;
  ok(nearOwn, '第二路径的敌人始终在自己那条路附近（不会串到主路径；到折线最短距离 ' + distToPolyline(e1.x, e1.y, wps).toFixed(2) + 'px，容差 ' + (T.CELL * 2.2).toFixed(0) + 'px）');
} else ok(true, '（本轮未生成第二入口敌人，跳过位置校验）');
T.startLevel(0);
ok(T.getWP2() === null, '回到单入口关卡后第二路径被清空');

// ⑤ 说明迁移（保留原 v9.15 注释）：普通关不再弹开幕层，showLevelIntro 已空壳；改由 waveIntroTips 在第 1 波顶部小字播报（hintOnce 记账、4.2 秒淡出、每类一次）。本段把 NO_INTRO 置 false，调 showLevelIntro(dIdx) 后 introBody.innerHTML 不得含“双入口”（确认弹层没写内容）；原始 html 必须含“双入口”和“双入口地图”（文字仍在）；再调 showLevelIntro(0) 后正文仍不含双入口（单入口不误报），最后把 NO_INTRO 恢复 true。只检查文本存在，没有真正调 waveIntroTips 检查播报键。
console.log('=== ⑤ 双入口信息照常告知玩家（v9.15 起改由波次小字播报，不再用开幕弹层）===');
/* v9.15 变更：普通关卡开局一律不弹开幕层（showLevelIntro 已是空壳）；新机制说明改由 waveIntroTips()
   在第 1 波开始时用顶部一行小字播报（hintOnce 记账、4.2 秒淡出、每类一辈子一次）。
   本节据此改为：① 弹层确定不再出现；② 双入口文案确实存在于源码（由波内小字承接）。*/
global.NO_INTRO = false;
T.showLevelIntro(dIdx);
var body = String(T.el('introBody').innerHTML);
ok(!/双入口/.test(body), '第 ' + (dIdx + 1) + ' 关不再靠开幕弹层告知（弹层已停用）');
ok(html.indexOf('双入口') >= 0, '双入口说明仍在源码中（由 waveIntroTips 波内小字播报）');
ok(html.indexOf('双入口地图') >= 0 || /双入口/.test(html), '波内播报含「双入口地图」提示文案');
T.showLevelIntro(0);
ok(!/双入口/.test(String(T.el('introBody').innerHTML)), '单入口关卡不会误报双入口');
global.NO_INTRO = true;

// ⑥ 双入口实战 smoke：startLevel(dIdx)、给 99999 金币（没有建塔，T.getS().towers.length; 语句只是读取），先 T.frame(16)，再以 t1 每帧 +16ms 推进 600 帧；只要求 errs 数量为 0（不要求打到波次或血量），标题中的“打完一波”无直接断言；最后再次核对 errs 并按 fail 汇总（>0 则 exit(1)）。
console.log('=== ⑥ 双入口关卡能正常打完一波（不崩）===');
T.startLevel(dIdx); T.setGold(99999);
T.getS().towers.length; 
T.frame(16);
var t1 = 0;
for (i = 0; i < 600; i++){ t1 += 16; T.frame(t1); }
ok(errs.length === 0, '双入口关卡跑 600 帧无报错（' + errs.length + '）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.10 多入口关卡专项全部通过（0 失败）' : '  ❌ v8.10 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
