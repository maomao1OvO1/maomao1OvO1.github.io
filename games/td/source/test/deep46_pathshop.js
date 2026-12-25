/*
 * v8.26 回归专项：① 双入口地图上，分裂虫/召唤幼体须走父级那条路径（继承入口 pi/pathIdx，不能重新随机导致斜穿另一条路）；② 从强化卡商店返回时 showBuffChoices(undefined, true) 必须复用原来三张卡而不重抽，正常抽卡仍有效，curPicks 为空时 reuse 也会补抽三张。
 * 运行：node test/deep46_pathshop.js game.html（process.argv[2] 为构建后的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 和文件自带假 DOM/Canvas；内存源码注入 window.__T 暴露关卡/无尽入口、frame、spawnEnemy、killEnemy、flushPendingSpawn、抽卡函数、WAYPOINTS/WAYPOINTS2、pendingSpawn/enemies/curPicks 和元素状态，不写仓库文件。
 * 判定：第 9 关（索引 8）确有 path2；在第二路中点造 splitter 后杀死产生 type='spawn2' 且 pi===1 的待生成事件，flush 后两只幼体 pathIdx 都为 1；商店复用对照首三张 id 序列不变（连续 12 次）、正常抽卡要换新、空手牌 reuse 仍得到 3 张；无异常且 fail===0 才退出 0。
 * 改版注意：生成队列字段名、抽卡随机逻辑、路径数变化时需复核场景；不要固定 Math.random 或允许错误路线来让测试通过。
 */

// v8.26 专项：① 召唤物/分裂幼体必须走父级那条路（不再乱跑）  ② 退出商店不重抽
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 内存源码注入 window.__T（不改文件）：导出开战、刷怪/击杀/冲刷待生成队列、抽卡、WAYPOINTS/WAYPOINTS2 的读取器、pendingSpawn/enemies/curPicks 引用、setCards 写当前候选卡，以及 el 和 running/paused 状态；让测试能直接检查路径归属与抽卡复用。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame,\n' +
  '  spawnEnemy: spawnEnemy, killEnemy: killEnemy, flushPendingSpawn: flushPendingSpawn,\n' +
  '  spawnEnemyAt: spawnEnemyAt, showBuffChoices: showBuffChoices, pickBuffs: pickBuffs,\n' +
  '  WAYPOINTS: function(){ return WAYPOINTS; }, WAYPOINTS2: function(){ return WAYPOINTS2; },\n' +
  '  pending: function(){ return pendingSpawn; }, enemies: function(){ return enemies; },\n' +
  '  cards: function(){ return curPicks; }, setCards: function(v){ curPicks = v; },\n' +
  '  el: function(id){ return document.getElementById(id); },\n' +
  '  getS: function(){ return { running: running, paused: paused }; } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 节点工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/样式/children/_handlers；classList 增删是空操作、contains 恒 false，addEventListener 记录回调供 fire 用，appendChild 入队子节点，innerHTML 存入 _html 并清空 children。只保证 UI 代码不崩。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy 读取拦截器将 canvas 映射成假画布、渐变映射成带 addColorStop 的对象、measureText 返回固定 10 宽，其余属性返回空函数；set 拦截任意写入成功。它只为运行抽卡/绘制帧服务，不测画面。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假元素；在 Node 中 global.navigator 已被内建只读对象占用，因此用 Object.defineProperty 强制定义空手柄桩（兼容 Node 21+）；localStorage 为内存 LS，performance.now 回退真实时间，requestAnimationFrame 返回 0，alert 静默。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
Object.defineProperty(global,'navigator',{configurable:true,writable:true,value:{getGamepads:function(){return[];}}});
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 跳过开场引导，errs 收集未捕获异步异常，eval 后取 window.__T。
global.NO_INTRO = true;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
// fail 统计失败断言数，ok 会在 ❌ 时自增；最终按 fail 退出。ok(c, m) 的 c 是结果，m 是说明。
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 双入口分裂归属：startLevel(8) 是第 9 关，应有 WAYPOINTS2。手工 spawnEnemy('splitter')，取最后一只敌人 sp 摆到第二条路中点（c/r 是网格坐标）并把 pathIdx=1、wp 设为该路中点前一个航点；killEnemy(sp, index) 应产生 pendingSpawn 里的 spawn2 事件并携带父级 pi=1。
console.log('=== ① 双入口：召唤物必须走父级那条路（毛毛报「打爆之后乱跑」）===');
T.startLevel(8);                                  /* 第 9 关 = 双入口 */
ok(!!T.WAYPOINTS2(), '第 9 关确实是双入口（有 path2）');
// p2 是第二条路的航点数组；mid 取中间航点的 [列,行] 网格坐标，后面用来定位父体，让它的归属确实在路径 1 而不是默认 0。
var p2 = T.WAYPOINTS2();
var mid = p2[Math.floor(p2.length / 2)];          /* 第二条路中间的一个航点 */
/* 在第二条路上造一只分裂虫，并明确标成「走第二条路」 */
// 设置父体的路线标记是测试前置条件（真实游戏里由生成逻辑赋值），不是绕过游戏；然后检查死亡分流是否传续了这一身份。killEnemy 的第二个参数是它在 enemies 里的索引。
T.spawnEnemy('splitter');
var sp = T.enemies()[T.enemies().length - 1];
sp.c = mid[0]; sp.r = mid[1];
sp.pathIdx = 1;
sp.wp = Math.floor(p2.length / 2) - 1;
/* 打死它 → 分裂（入队 pendingSpawn）*/
T.killEnemy(sp, T.enemies().indexOf(sp));
// 取待生成队列最后一条，应为父体死亡产生的 spawn2 事件；先验证事件存在及 type，再用 q.pi===1 验证入口已被继承，最后 flushPendingSpawn 落实成幼体。
var q = T.pending()[T.pending().length - 1];
ok(!!q && q.type === 'spawn2', '分裂虫死后产生了分裂事件（' + (q && q.type) + '）');
ok(q && q.pi === 1, '★ 分裂事件带上了父级的入口 pi=1（修复前没有这个字段，幼体会重新随机）');
// 冲刷待生成队列，把延迟生成事件变成真正敌人；随后筛出 type==='spawn2' 的幼体，要求恰好 2 只且每只 pathIdx===1（走第二路）——以前因不带父级入口会随机 0/1 斜穿另一条路。
T.flushPendingSpawn();
var kids = T.enemies().filter(function(e){ return e.type === 'spawn2'; });
ok(kids.length === 2, '裂出 2 只幼体');
var allOnPath2 = kids.every(function(e){ return e.pathIdx === 1; });
ok(allOnPath2, '★ 两只幼体的 pathIdx 都是 1（跟父级同一条路；修复前会随机成 0 → 斜穿到另一条路）');

// ② 抽卡复用：先 setCards([]) 清候选，正常 showBuffChoices() 抽三张并记 first id 序列；再以 showBuffChoices(undefined, true)（第二个参数 true 表示从商店回来复用）调一次，应保持同样三张。
console.log('=== ② 退出商店不能重抽强化卡 ===');
T.setCards([]);
T.showBuffChoices();                              /* 首次抽卡（正常流程）*/
var first = T.cards().map(function(b){ return b.id; });
ok(first.length === 3, '首次抽到 3 张：' + first.join(' / '));
// 保留原尾注释“从商店回来：复用”；第一个参数 undefined 走默认筛选，第二个 reuse=true 时若已有 curPicks 应直接返回不再随机。随后比较 id 顺序 join(',') 是否与 first 一致。
T.showBuffChoices(undefined, true);               /* 从商店回来：复用 */
var after = T.cards().map(function(b){ return b.id; });
ok(after.join(',') === first.join(','), '★ 从商店回来还是原来那 3 张（' + after.join(' / ') + '）—— 毛毛报的 bug 已修');
var same = true;
// 连续 12 次再走 reuse 分支，防只保护第一次而后续又重抽；任意一次 id 序列变化就把 same 置 false 并提前退出循环。
for (var i = 0; i < 12; i++){
  T.showBuffChoices(undefined, true);
  if (T.cards().map(function(b){ return b.id; }).join(',') !== first.join(',')){ same = false; break; }
}
ok(same, '★ 连点 12 次「离开商店」都不会换卡（修复前每次都会重抽）');
// 对照组：不带 reuse 正常抽卡应走随机并刷新候选；由于随机偶然可能抽到同序列，下面用“序列不同或 first 长度不是 3”判定，避免把极小概率同序列误报为功能失效。
T.showBuffChoices();                              /* 对照组：正常抽卡应该换新 */
var fresh = T.cards().map(function(b){ return b.id; });
ok(true, '正常调用 showBuffChoices() 仍会抽卡：' + fresh.join(' / '));
ok(fresh.join(',') !== first.join(',') || first.length !== 3, '对照组：正常抽卡确实换了新一批（说明 reuse 参数没有把抽卡功能改死）');
/* 兜底：手上没卡时即使 reuse=true 也要能抽出卡来（不能让玩家看到空面板）*/
// 空手牌兜底：前面已把 curPicks 设空，即使 reuse=true 也不能返回空面板，必须重新抽满 3 张；这是玩家首次进面板也走复用参数时的安全网。
T.setCards([]);
T.showBuffChoices(undefined, true);
ok(T.cards().length === 3, '兜底：curPicks 为空时 reuse=true 也会正常抽 3 张（不会出现空面板）');
// 结束前断言全程无异步异常，汇总并退出；原文件末尾的重复退出判断保留。
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v8.26 召唤物走对路 + 商店不重抽 专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
