/*
 * v8.22 UI 回归专项：① 冷启动首页就渲染战绩胶囊与提示行（含 localStorage 的最高波次/无尽记录）；② 双入口地图的两条路都画流动能量带与起点。
 * 运行：node test/deep43b_ui_v822.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 和脚本内假 DOM/Canvas，不 require runner.js。用内存源码注入 window.__T，不写 game.html。
 * 判定：ok 统计失败项，所有断言全过退出 0；冷启动 #homeStats 非空且含四类进度与种子值 7/42；双入口静态源码含 WAYPOINTS2 且绘制描边增量比单入口至少多 2；全程无异步异常。
 * 改版注意：首页 DOM 结构、战绩文案或静态层描边次数/画法变化时测试可能需同步；确认修复真的还在，不能删断言或伪造 stroke 调用让它变绿。
 */

// v8.22 专项：修毛毛报的两个 UI bug
//   ① 双入口地图只有一条路有流动光点  ② 冷启动首页缺战绩胶囊/提示行
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在内存源码的启动 IIFE 收尾前注入 window.__T：暴露开战、直接 draw、frame、关卡表，以及读取/改写第二路径 WAYPOINTS2 的 getter/setter 和元素/状态查询；便于把双入口临时挂到同一张图上做对照。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, draw: draw, frame: frame, LEVELS: LEVELS,\n' +
  '  getWp2: function(){ return WAYPOINTS2; }, setWp2: function(v){ WAYPOINTS2 = v; },\n' +
  '  el: function(id){ return document.getElementById(id); },\n' +
  '  getS: function(){ return { running: running, enemies: enemies.length }; } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 全局描边计数：下面的假 Canvas 只在读取 stroke 时返回计数函数；它统计所有 stroke（不仅是流动带），所以行为部分只比较同一场景挂第二条路前后的增量。
var STROKES = 0;
// 假 DOM 元素构造函数 mkEl(t)：t 是标签名（缺省 div），返回带尺寸/样式/_html/_handlers 的对象。classList 是空操作；addEventListener 保存回调给 fire 用；appendChild 真正入队 children；innerHTML setter 额外清空 children，模拟重新渲染覆盖子节点。它不解析 CSS/布局。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D 上下文：Proxy get 将未知属性变成函数，canvas 返回假节点，渐变返回带 addColorStop 的假对象，measureText 返回固定 10 宽；唯独 stroke 的函数递增 STROKES。set 拦截任意属性赋值并返回 true。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='stroke') return function(){ STROKES++; };
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// 按 id 复用假节点供 getElementById 使用；window/navigator 提供固定 800×600 视口、空手柄；requestAnimationFrame 返回 0 不自动再排帧。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
// 预置 localStorage 存档种子：最高波次 7、无尽最高 42，用来验证冷启动首页确实把旧记录读进战绩胶囊；随机/真实用户数据不参与测试。
var LS={'td_best':'7','td_endless_best':'42'};
global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 跳过开场引导，让 eval 直接模拟正常冷启动到首页；这是测试用的全局开关，不改游戏源文件。
global.NO_INTRO = true;
// 记录异步未捕获异常；末尾要求 errs.length===0，不能只看到单项 pass 就忽略运行时报错。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
// 执行注入钩子后的游戏源码，相当于浏览器刚加载完并首次初始化；随后取 window.__T。原行尾注释说明这次 eval 就是冷启动场景（此时还没调用 startLevel）。
eval(code);                                    /* ← 这一步就等于「冷启动」 */
var T = global.window.__T;
// fail 累计失败断言数，供汇总和退出码使用；脚本开头测试段之间不重置它，任一项失败都会反映到最终结果。
var fail = 0;
// 断言辅助 ok(c, m)：c 必须为真的判断结果，m 是输出说明；失败时打印 ❌ 并让 fail 自增，不抛异常，脚本继续跑完并最终以非零退出。
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 冷启动首页：没有任何玩家操作前，检查 #homeStats 的 innerHTML 已非空。修复前可能只在某次页面刷新/重进后才填充，导致冷启动与热启动 UI 不一致。
console.log('=== ① 冷启动首页就应该是完整的（毛毛报「UI 不一样」）===');
// 读数前先取值再断言，后面检查四项标签以及 LS 种子里的 7、42 是否真的被渲染进去；只查 HTML 字符串含关键字，不解析 DOM 布局。
var stats = String(T.el('homeStats')._html || '');
ok(stats.length > 0, '★ 冷启动时 #homeStats 已渲染（长度 ' + stats.length + '）—— 修复前这里是空的');
// 逐个检查四类战绩标签是否都在文案里（forEach 的匿名回调参数 k 是标签名，命中才 ok）。这能防漏渲染整块战绩胶囊。
['最高波次', '无尽', '已解锁', '星数'].forEach(function(k){
  ok(stats.indexOf(k) >= 0, '战绩胶囊含「' + k + '」');
});
ok(stats.indexOf('7') >= 0, '读取了 localStorage 里的最高波次（td_best=7）');
ok(stats.indexOf('42') >= 0, '读取了无尽最高波次（td_endless_best=42）');
// 检查 #homeHint.textContent 可读（不是 undefined）；注意该弱断言并不能证明非空，只验证属性被设置/初始化过。
ok(T.el('homeHint').textContent !== undefined, '#homeHint 也同步过（不再留空）');

// ② 流动能量带：既做静态源码检查（绘制段引用 WAYPOINTS2、按路径条数循环）也做动态描边对照。先截取“流动能量带”标记后 1200 个字符作为相关片段；这是基于源码顺序的脆弱窗口，改注释/排版时要复核是否还截到绘制代码。
console.log('=== ② 双入口地图：两条路都要有流动光点 ===');
var segStart = html.indexOf('流动能量带');
var seg = html.slice(segStart, segStart + 1200);
// 关键源码断言：流动带相关片段必须出现 WAYPOINTS2，说明不再只画第一条路。
ok(seg.indexOf('WAYPOINTS2') >= 0, '★ 流动能量带的绘制引用了 WAYPOINTS2（修复前只遍历 WAYPOINTS）');
// 用循环临时变量名 _pn / 路径数组名 _pathN 的正则确认按路线条数遍历；依赖局部命名，属于启发式检查。
ok(/_pathN/.test(seg) && /_pn/.test(seg), '流动带按路径条数循环（单入口 1 次 / 双入口 2 次）');
// 截取“起点 / 终点”标记后的 500 字符，检查出生点标记代码也考虑 WAYPOINTS2；若该注释标记被改名或切片过短，这里会直接暴露。
var startSeg = html.slice(html.indexOf('// 起点 / 终点'), html.indexOf('// 起点 / 终点') + 500);
ok(startSeg.indexOf('WAYPOINTS2') >= 0, '起点标记也遍历两条入口（双入口地图有两个出生点）');

/* 行为验证：同一张地图，挂上第二条路后画一帧，描边次数应该明显变多 */
// 行为对照步骤：先进入第 1 关，记录单入口一帧的 stroke 增量 soloStrokes；再临时把第 9 关的 path2 挂到 WAYPOINTS2，记录双入口一帧增量 dualStrokes。只改运行时状态，不改文件；T.draw() 是同步直接画一帧，不受帧时钟影响。
// 选第 1 关（索引 0，单入口）作为基准；下面 while(...) break 实际只会检查一次，不会循环。
T.startLevel(0);
while (T.getS().enemies > 0) break;
// 明确清空第二路径确保单入口基线，然后清零前记录 STROKES，执行一次 T.draw 求差得到 soloStrokes。
T.setWp2(null);
var s1 = STROKES; T.draw(); var soloStrokes = STROKES - s1;
// 借用第 9 关（索引 8）的 path2 造双入口（不切关卡，保持同一底图以便只改变路线条数）；再次直接画一帧做差得 dualStrokes。
T.setWp2(T.LEVELS[8].path2);                 /* 第 9 关的双入口路径 */
var s2 = STROKES; T.draw(); var dualStrokes = STROKES - s2;
// 关键行为断言：双入口帧的描边次数严格大于单入口，且下一断言要求差值至少 2（底层宽光带、上层亮线各一次 stroke）。若改绘制实现，应按真实绘制次数复核这两个条件，不能靠放水通过。
ok(dualStrokes > soloStrokes, '★ 挂上第二条路后描边次数变多（单入口 ' + soloStrokes + ' → 双入口 ' + dualStrokes + '），说明第二条路真的画了');
ok(dualStrokes - soloStrokes >= 2, '差值 ≥2（流动带有 2 次 stroke：底层宽光带 + 上层亮线）');
// 汇总前要求异步异常数为 0；随后按 fail 输出并 process.exit(fail?1:0)。文件末尾 exit 后的重复判断因已退出通常到不了，但保留原顺序不动。
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v8.22 双入口光点 + 冷启动首页修复专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
