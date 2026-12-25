/*
 * 《共鸣之塔》路径一致性诊断：核对敌人实际行走坐标是否贴着“像素航点折线”，并在“先玩第 1 关、再进教学关”的顺序下检查静态路径贴图缓存 key 是否切换。防的回归是：贴图/路径缓存复用上一张地图，导致敌人轨迹和画面道路错位。
 * 运行：node test/diag_path.js game.html（process.argv[2] 是已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带的假 DOM/Canvas；不从其它测试引用代码。只在内存源码尾部注入 window.__T 导出，不写文件。
 * 判定：每个实际敌人位置到路径折线各线段的最短距离，超过 CELL×0.43（约半条 0.86 格路径带）记为跑出贴图；输出“一致”需 outside===0 且最大偏离不超过该阈值。末尾贴图 key 从 k1 变到 k2 视为重画。
 * 注意：这是诊断，结论写在标准输出里，脚本没有按失败设置非零退出码。改路径、网格尺寸、寻路算法时可能要让阈值/采样场景随之复核；先判断是路线或贴图真错，不要直接放宽容差或改采样掩盖偏移。
 */

// 诊断：敌人实际轨迹 vs 绘制的路径折线，是否一致
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 取最后一个无属性 script 块，pop() 取末项，正则剥首尾标签；这是单文件游戏的唯一内联脚本来源。若页面脚本分布改变，这里的选取规则也需核对。
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在内存源码里把启动 IIFE 的尾部标记替换为“先导出测试钩子、再保留原首帧请求”。window.__T 暴露闭包里的开战/教学入口、frame、航点像素换算与状态快照，使测试无需真正运行浏览器；marker 必须包含换行和收尾括号，避免匹配错位置。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startTutorial: startTutorial, startLevel: startLevel, frame: frame,\n' +
  '  waypointPx: waypointPx, getWAY: function(){ return WAYPOINTS; },\n' +
  '  cx: cx, cy: cy, cell: function(){ return CELL; },\n' +
  '  getS: function(){ return { enemies: enemies, wave: wave, towers: towers }; },\n' +
  "  bgKey: function(){ return (typeof bgKey !== 'undefined') ? bgKey : ''; },\n" +
  '  el: function(id){ return document.getElementById(id); } };\nrequestAnimationFrame(frame);\n})();');
// 假 DOM 元素工厂（参数 t 为标签名，返回带属性/方法的假节点）：比空壳更记录事件，addEventListener 把回调放进 _handlers，fire 可模拟点击；classList 只模拟查询/增删不改变状态；innerHTML 走 getter/setter 保存到 _html。它为游戏面板逻辑提供可运行环境。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  // classList 桩极简：增删不生效、contains 恒 false，仅保证不报错；_handlers 和 fire 用于下面自动点掉升级/增益选择浮层。
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:800,height:600};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v;}}); return e; }
// 假 Canvas 2D 上下文：Proxy 的 get 拦截读取，canvas 返回新假节点、渐变返回含 addColorStop 的假对象、measureText 返回固定 10 宽，其余绘图 API 都返回空函数；set 拦截属性写入返回 true。诊断不验证画面像素，只要游戏绘制代码可以跑通帧。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// 按 id 复用假节点，再装 document/window/navigator/localStorage 全局桩：localStorage 用内存对象 LS 真存取（这里需要保存地图缓存 key），performance.now 返回真实时间但帧循环显式传入递增 CLK。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 执行注入了 window.__T 的游戏源码；未加 try/catch，若启动失败测试会直接中断而不是输出假一致。之后从 global.window 取回导出钩子。
eval(code);
var T = global.window.__T;

// 计算点 P(px,py) 到线段 (x1,y1)-(x2,y2) 的最短欧氏距离（像素）：先求投影参数 t 并用 0..1 夹住，投影落在线段外时自然退化为到最近端点的距离；L2 为线段长平方，L2===0 时防除零。只算几何距离，不修改任何位置。
function distToSeg(px, py, x1, y1, x2, y2){
  var dx = x2 - x1, dy = y2 - y1, L2 = dx*dx + dy*dy;
  if (L2 === 0) return Math.hypot(px - x1, py - y1);
  var t = Math.max(0, Math.min(1, ((px - x1)*dx + (py - y1)*dy) / L2));
  return Math.hypot(px - (x1 + t*dx), py - (y1 + t*dy));
}
// 跑一个场景并报告路径吻合度。参数 name 仅用于打印场景名，无返回值；副作用是连续推进游戏 1200 帧、可能自动选择增益、向控制台输出统计并把结论行设为一致或不一致。
function checkScene(name){
  // WP 是网格坐标航点表，CELL 是每格截图素宽；用游戏自己的 waypointPx 把每个航点换算成实际绘制坐标，避免测试重复实现坐标公式造成“自己和自己一致”。
  var WP = T.getWAY(), CELL = T.cell(), pts = [];
  // 收集像素折线顶点；后续把每只敌人的圆心到相邻航点线段的距离当作它偏离道路的程度。
  for (var i = 0; i < WP.length; i++){ var p = T.waypointPx(i); pts.push(p); }
  // 统计量：CLK 从 6e7 毫秒起以便按绝对时间每次加 16.7ms（60Hz），避免从 0 附近开始触发特定首次帧逻辑；maxDev 记录最大偏离像素，samples 是“敌人×帧”样本数，outside 是越出路径带的样本数。idx 仅做本地计数，不参与断言。
  var idx = 0, CLK = 6e7, maxDev = 0, samples = 0, outside = 0;
  console.log('\n===== ' + name + ' =====');
  console.log('航点：' + JSON.stringify(WP));
  console.log('路径折线(像素)：' + pts.map(function(p){ return '(' + Math.round(p.x) + ',' + Math.round(p.y) + ')'; }).join(' → '));
  // 推进 1200 帧（约 20 秒），让守卫波次生成敌人并实际走一段路；每帧都检查当前全部存活敌人，而不是只算终点。
  for (var f = 0; f < 1200; f++){
    T.frame(CLK += 16.7);
    // 如果升级/增益选择浮层（buffOv）出现，就模拟点击列表第一项关闭它，避免游戏停在等玩家选择的界面导致敌人生成/移动不继续；这是自动过关驱动，不是检查 UI。
    if (T.el('buffOv') && T.el('buffOv')._hidden === false){ var b = T.el('buffList'); if (b && b.children[0] && b.children[0].fire) b.children[0].fire('click'); }
    // 读取当前敌人数组快照并逐个量偏离：坐标 e.x/e.y 来自实际模拟状态，折线 pts 来自绘制侧，因此这个比较正好能抓出“看的图和走的图不同步”。
    var es = T.getS().enemies;
    for (var j = 0; j < es.length; j++){
      var e = es[j], best = 1e9;
      // 枚举每段相邻航点，取到所有线段距离的最小值 best 作为该敌人对整条折线的偏离量；初始 1e9 只是远大于地图尺寸的哨兵值。
      for (var s = 0; s < pts.length - 1; s++){
        var d = distToSeg(e.x, e.y, pts[s].x, pts[s].y, pts[s+1].x, pts[s+1].y);
        if (d < best) best = d;
      }
      // 累计样本与本帧最大偏离；所有帧结束后看极大偏差是否超过容差。
      samples++;
      if (best > maxDev) maxDev = best;
      // 阈值为什么是 0.43 格：道路贴图带宽约 0.86 格，中心线到路边为 0.43 格；超过它即视觉上敌人走到路外。保留原注释，不因偶发偏差就放大阈值。
      if (best > CELL * 0.43) outside++;      // 超出路径带半宽(0.86/2)视为「跑出贴图」
      idx++;
    }
  }
  console.log('采样 ' + samples + ' 次 · 最大偏离路径线 ' + maxDev.toFixed(1) + 'px（= ' + (maxDev/CELL).toFixed(2) + ' 格）');
  console.log('跑出路径带的采样：' + outside + ' 次（占比 ' + (samples ? (outside/samples*100).toFixed(1) : 0) + '%）');
  // 最终判定：没有任何越带样本且最大偏离在半宽内才打印一致；注意只是打印，不设置 process.exitCode。
  console.log(outside === 0 && maxDev <= CELL * 0.43 ? '结论：✅ 一致' : '结论：❌ 不一致（贴图与真实路线不符）');
}
/* 复现 bug 场景：先玩第 1 关 → 再进教学关（旧版会复用第 1 关的路径贴图） */
// 按“先第 1 关（索引 0）再教学关”的顺序跑，正是以前贴图缓存 key 没随模式切换而出错的复现路径；先记 k1，再进教学关记 k2。
T.startLevel(0);
checkScene('第 1 关（直廊）');
var k1 = T.bgKey();
// 切到教学关（新兵训练），之后 checkScene 会重新从 getWAY/waypointPx 取该模式的真实路线与敌人轨迹。
T.startTutorial();
checkScene('教学关（新兵训练）');
var k2 = T.bgKey();
// key 是游戏静态背景贴图的缓存标识；只有切换场景后 key 不同，才说明不会复用上一张图。只展示末尾 24 个字符便于阅读，完整 key 可能包含路径/尺寸等签名信息。
console.log('\n贴图缓存 key 是否切换：' + (k1 !== k2 ? '✅ 已重画（' + k1.slice(-24) + ' → ' + k2.slice(-24) + '）' : '❌ 仍复用旧贴图！'));
