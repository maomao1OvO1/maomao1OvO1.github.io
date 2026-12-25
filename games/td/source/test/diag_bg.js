/*
 * 《共鸣之塔》静态背景贴图重绘诊断：先进入第 1 关（索引 0），再切到教学关，通过假 Canvas 统计 stroke 调用次数，判断切换地图后背景是否重新绘制而不是继续复用旧缓存。
 * 运行：node test/diag_bg.js game.html（process.argv[2] 是已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本内自带假 DOM/Canvas；不从其它测试引用文件，只把 window.__T 钩子注入内存里的 game.html 脚本，不写仓库。
 * 判定：每切换场景后先清零计数再跑 3 帧，d2>0 打印“已重新绘制”；同一场景继续 30 帧的计数应接近 0（命中缓存）。这是粗略代理，不直接量像素或帧耗时。
 * 改版注意：若静态层改画法（例如不再用 stroke）、新增缓存层或调整首帧延迟，计数口径可能需复核；先确认画面真的重画，不要为了得到 >0 而随意在测试里调用绘图。脚本只打印结论，不按失败退出。
 */

// 验证：切换地图（第1关 ↔ 教学关）时，静态路径贴图层是否会重画
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 从 HTML 抓出所有无属性 script 块并取最后一个（游戏主体），去掉首尾标签得到可在 Node 里 eval 的源码字符串。
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 收尾前注入 window.__T，导出 startLevel/startTutorial/frame 以及 getWAY（返回 WAYPOINTS）。replace 只改内存 code，让测试能调用原本闭包内的函数与取当前航点；若启动结构变了会找不到锚点。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startTutorial: startTutorial, frame: frame,\n' +
  '  getWAY: function(){ return WAYPOINTS; } };\nrequestAnimationFrame(frame);\n})();');
// 全局 stroke 调用计数，由下面的 Proxy 拦截增加；这里只能反映“发生过 stroke 绘制”，无法区分背景、敌人或其他描边，所以叫粗略统计。
var BGDRAWS = 0;
// 假 DOM 节点工厂（t 为标签名，返回对象）：带尺寸/样式/children/事件表，classList 是空操作，innerHTML 通过存取器保存在 _html，getContext 返回共用假 ctx，getBoundingClientRect 给固定 800×600；只为让游戏初始化/每帧 UI 代码跑通。
function mkEl(t){
  var e = { tagName:t||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'', width:800, height:600,
    offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600, _hidden:false, _handlers:{},
    classList:{add:function(){},remove:function(){},contains:function(){return false;}},
    appendChild:function(c){return c;}, addEventListener:function(t2,f){e._handlers[t2]=f;},
    fire:function(t2){ if(e._handlers[t2]) e._handlers[t2]({stopPropagation:function(){},target:e}); },
    removeEventListener:function(){}, setPointerCapture:function(){}, remove:function(){},
    closest:function(){return null;}, contains:function(){return false;},
    getContext:function(){ return ctx; },
    getBoundingClientRect:function(){return{left:0,top:0,width:800,height:600};} };
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v;}});
  return e;
}
// 假 Canvas 2D 上下文：get 拦截任意属性读取，canvas 返回假画布、渐变返回带 addColorStop 的假对象、measureText 给固定宽度；其余属性返回函数，其中属性名恰好为 stroke 时递增 BGDRAWS。set 拦截写入并返回 true。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){return{addColorStop:function(){}};};
  if (k==='measureText') return function(){return{width:10};};
  return function(){
    // 保留原注释的限定：画网格、道路、敌人等都可能 stroke，这里不按调用来源分流，所以同一场景的 3 帧只用于前后相对比较。
    if (k === 'stroke') BGDRAWS++;       // 只做粗略统计：stroke 次数（画网格/路径都要 stroke）
  };
}, set:function(){return true;} });
// document 用按 id 缓存的假元素，window/navigator 补齐；localStorage 是内存 LS，可真实保存游戏写出的缓存键；performance.now 回退真实时间；requestAnimationFrame 是空函数，防启动后自己递归排帧。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },
  createElement:function(t){return mkEl(t);}, querySelector:function(){return mkEl();},
  querySelectorAll:function(){return[];}, body:mkEl('body'), addEventListener:function(){}, readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 收集异步未捕获异常：如果帧循环或事件桩抛错，errs 非空会在末尾打印，防止把异常后不再绘制误当“缓存命中”。
var errs = [];
process.on('uncaughtException', function(e){ errs.push(e.message); });
// 运行内存中的游戏代码并取得导出钩子；没有 try/catch，源码加载失败会直接暴露。
eval(code);
var T = global.window.__T;
// 显式帧时钟从 8e7ms 起，每次加 16.7ms 模拟 60Hz，防止从 0 附近开始时某些以启动时刻为基准的动画逻辑不推进。
var CLK = 8e7;
// 推进 n 帧模拟；参数 n 为帧数，无返回值。直接调用游戏 frame，绕开 requestAnimationFrame 桩，因此能同步、可重复地驱动画面逻辑。
function frames(n){ for (var i=0;i<n;i++) T.frame(CLK += 16.7); }
console.log('=== 场景：先玩第 1 关，再进教学关 ===');
// 先进入第 1 关（索引 0）作为“上一张地图”，后续要让教学关能够用新的缓存 key 重画，而不是沿用这里的路径贴图。
T.startLevel(0);
// 切场景后先清零计数，再画 3 帧测首绘成本；d1 是第 1 关首次刷新静态层时的 stroke 次数，可用来确认计数桩确实工作。
BGDRAWS = 0; frames(3);
var d1 = BGDRAWS;
console.log('第 1 关：前 3 帧静态层 stroke 次数 = ' + d1 + '（>0 说明贴图已绘制）');
// 同一关继续 30 帧并把计数清零，若静态层被正确缓存，stroke 应接近 0（动态对象仍可能描边，所以写的是“0 左右”）。
BGDRAWS = 0; frames(30);
console.log('第 1 关：继续 30 帧 → stroke 次数 = ' + BGDRAWS + '（应为 0 左右：贴图走缓存不再重画）');
// 切换到教学关（新兵训练）；这一步历史上曾复用第 1 关贴图，是本诊断的回归触发点。
T.startTutorial();
// 教学关加载后再次清零并推进 3 帧，统计新场景首绘的 stroke 次数 d2；与第 1 关的 d1 对照可看是否同样触发绘制。
BGDRAWS = 0; frames(3);
var d2 = BGDRAWS;
console.log('切到教学关：前 3 帧静态层 stroke 次数 = ' + d2);
// 判定只看 d2>0（有新描边），不检查像素；所以只能作为“疑似已重画”的代理。打印结论本身不影响退出码。
console.log(d2 > 0 ? '✅ 教学关的路径贴图已重新绘制（不再复用第 1 关的图）' : '❌ 仍在复用旧贴图（bug 未修复）');
// 最后报告前 3 条异步异常（如果有）；异常可能说明桩缺接口或游戏真崩了，不能忽略它而只看上面计数。
if (errs.length) console.log('运行时错误：' + errs.slice(0,3).join(' | '));
