/*
 * v9.16「支持作者」入口回归专项：防 v9.0 像素风重构把入口整段删掉。检查主界面页脚、通关结算、失败结算三处按钮/文案存在，地址为线上 HTTPS 支持页，并验证点击打开行为：APK 有原生桥时交桥处理，网页无桥时退化 window.open。
 * 运行：node test/deep44_support.js game.html（process.argv[2] 为构建后的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 和脚本内假 DOM/Canvas/假 Android 桥；通过内存注入 window.__T 导出 openSupport、SUPPORT_URL 与 setAndroid，不写文件。
 * 判定：ok 统计失败项，三入口存在且文案命中、URL 以 https:// 开头并包含 /games/td/support.html；桥接点击 3 次各得正确 URL，无桥点击走 window.open；全程无异常，否则退出 1。
 * 改版注意：页面文案、按钮 id、域名路径或打开策略变化时要先确认产品行为再同步测试；不要删除入口检查或放宽 URL 校验来掩盖丢失。
 */

// v9.16 专项：支持作者入口（毛毛：「喜欢这个游戏的按钮去哪里？没法打赏了」）
// 背景：这个入口 v8.29 做过，v9.0 像素风重构时整段丢了 → 本测试看住它，别再丢。
// 期望：① 三处入口都在（主界面页脚 / 通关结算 / 失败结算）；
//       ② 都在、都指向线上支持页 support.html；③ 点击能打开（APK 走原生桥，网页版走新标签页）。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部标记前注入 window.__T：导出 frame、openSupport、SUPPORT_URL，以及取假元素和替换 window.Android 的辅助方法；仅修改内存 code，从而能观测点击后真正调到哪个平台接口。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { frame: frame, openSupport: openSupport, SUPPORT_URL: SUPPORT_URL,\n' +
  '  el: function(id){ return document.getElementById(id); }, setAndroid: function(o){ window.Android = o; } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 元素构造器 mkEl(t)：t 为标签名，返回假节点。classList.add/remove 会翻转 _hidden 并反映到 contains；事件表 _handlers 支持 fire 模拟点击；appendChild 保存子节点，innerHTML setter 清空子节点；其余布局尺寸/绘图仅为桩，不跑真实浏览器。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){e._hidden=true;},remove:function(){e._hidden=false;},contains:function(){return e._hidden;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy 读取属性时 canvas 返回假画布，渐变返回带 addColorStop 的对象，measureText 返回宽度 10，其余返回空函数；set 拦截赋值返回 true。只保证加载/运行不崩，不验证画面。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document.getElementById 按 id 缓存并复用假节点，保证按钮监听器、classList 状态跨调用一致；querySelectorAll 空数组，readyState=complete。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
// 记录网页版打开地址的 opened 数组；window.open 桩会把 URL push 进来并返回 null（不真的开标签页）。配合后面 window.Android 桥接记录，分别验证两条打开通路。
var opened=[];
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){},
  open:function(u){ opened.push(u); return null; }};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 置 NO_INTRO 跳过开场引导，保证加载后首页按钮已绑定；errs 收集未捕获异步异常。
global.NO_INTRO = true;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
// 运行内存中的游戏源码；没有 try/catch，若启动失败会直接暴露。之后取 window.__T 作为驱动钩子。
eval(code);
var T = global.window.__T;
var fail = 0;
// 断言函数 ok(c, m)：c 为结果，m 为说明；打印 ✅/❌，失败只累计 fail 不中断，最终统一退出。
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
// 辅助函数 txt(id)：返回该 id 假节点的纯文本内容（没有就空串）；这里定义但本文件后续没有用到，保留不动。
function txt(id){ return String(T.el(id).textContent || ''); }

// ① 三处入口存在性：对原始 html 做字符串包含检查——页脚 #supportBtn、通关结算 #clearSupport、失败结算 #overSupport 及其各自文案（喜欢这个小游戏 / 请作者喝杯奶茶 / 熬了不少夜）。只查源码文本，不验证实际可见样式。
console.log('=== ① 三处入口都在（别再丢）===');
ok(html.indexOf('id="supportBtn"') >= 0, '主界面页脚入口存在（id=supportBtn）');
ok(html.indexOf('喜欢这个小游戏') >= 0, '页脚文案在：「💛 喜欢这个小游戏？」');
ok(html.indexOf('id="clearSupport"') >= 0, '通关结算入口存在（id=clearSupport）');
ok(html.indexOf('请作者喝杯奶茶') >= 0, '通关文案在：「💛 玩得开心？请作者喝杯奶茶」');
ok(html.indexOf('id="overSupport"') >= 0, '失败结算入口存在（id=overSupport）');
ok(html.indexOf('熬了不少夜') >= 0, '失败文案在：「💛 打得不顺？作者写这个游戏熬了不少夜」');

// ② 地址：T.SUPPORT_URL 必须含 /games/td/support.html 且以 https:// 开头，保证 WebView/APK 里使用绝对线上地址，不依赖相对路径或本地服务器。
console.log('=== ② 都指向线上支持页 ===');
ok(T.SUPPORT_URL.indexOf('/games/td/support.html') > 0, 'SUPPORT_URL = ' + T.SUPPORT_URL);
ok(T.SUPPORT_URL.indexOf('https://') === 0, '支持页用的是 https 绝对地址（APK 内也能打开）');

// ③ 安卓原生桥：用 setAndroid 装上假 window.Android，其中 openUrl(u) 记录 URL 到 bridged。依次 fire('click') 三个按钮，桥应收到三次支持页地址（先主界面一次，再通关/失败两次）。这验证监听器接线和桥接优先路径。
console.log('=== ③ 点击能打开（APK 走原生桥 → 交系统浏览器）===');
var bridged=[];
T.setAndroid({ openUrl:function(u){ bridged.push(u); } });
T.el('supportBtn').fire('click');
ok(bridged.length === 1 && bridged[0] === T.SUPPORT_URL, '主界面入口点击 → 原生桥收到支持页地址');
// 通关/失败结算按钮也用同一套桥接路径；在没有先 show 面板的情况下直接触发点击，测的是绑定存在，不是真实结算流程中的可见性。
T.el('clearSupport').fire('click');
T.el('overSupport').fire('click');
ok(bridged.length === 3, '通关 / 失败两处入口同样能打开（共 ' + bridged.length + ' 次）');

// ④ 无原生桥回退：setAndroid(null) 清掉桥并把 opened 记录清空，再点主界面入口；window.open 应恰好收到一次正确地址。这一步防网页版点击无反应或误调桥。
console.log('=== ④ 没有原生桥时退化到新标签页 ===');
T.setAndroid(null);
opened.length = 0;
T.el('supportBtn').fire('click');
ok(opened.length === 1 && opened[0] === T.SUPPORT_URL, '网页版点击 → window.open 打开支持页');
// 最后要求全程无异步异常，再按 fail 是否为零 exit(0/1)；原始文件末尾保留退出后重复判断，本案不删。
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v9.16 支持作者入口专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
