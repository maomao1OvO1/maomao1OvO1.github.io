/*
 * v6.8 存档分享验证：saveEncode 输出 MTD1- 开头、长度 <220 的可粘贴码；解码往返应还原解锁数/各关最佳波次/星数/无尽与最高记录；空串、乱码、少一字符、改一个校验和字符必须拒绝；saveImport 只增不减（解锁/各关 best/stars/无尽取最大或补齐，不降级）；坏码导入返回非成功提示且不改当前 prog；无异步异常。
 * 运行：node test/deep20_saveshare.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本自带假 DOM/Canvas、内存 localStorage 字典 LS；内存注入 window.__T 导出 saveEncode/saveDecode/saveImport、getProg/setProg 替换当前进度对象、saveProg 与 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 时 exit(1)。解码对象字段 p.u/p.b/p.s 以及外层 e（无尽最高）/m（最高波次）是内部压缩格式，测试直接核对这些字段；示例输入 unlocked=3、best[0]=10/best[1]=12、stars[0]=3/stars[1]=2、LS td_best='12'/td_endless_best='23'。
 * 改版注意：存档码格式/压缩字段/校验算法或合并规则变了要同步更新编解码期望；绝不能为让测试变绿而接受被截断/篡改的码或让导入覆盖高进度。
 */

// v6.8 存档分享验证：编解码往返 / 校验和 / 格式拒绝 / 导入只增不减
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前注入 window.__T：导出 saveEncode/saveDecode/saveImport，getProg/setProg 读写当前进度引用（setProg 直接替换闭包 prog，便于构造不同玩家状态），saveProg（把进度写回 localStorage）与 el。只改内存源码，用来测试编码、校验、合并的真实实现。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { saveEncode: saveEncode, saveDecode: saveDecode, saveImport: saveImport,\n' +
  '  getProg: function(){ return prog; }, setProg: function(p){ prog = p; },\n' +
  '  saveProg: saveProg, el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/样式/children/_html/_handlers；classList 为空操作，addEventListener 存 _handlers、fire 模拟事件，appendChild 返回子节点但不入队，innerHTML 存取 _html 不清 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600。该测试主要走纯函数，UI 行为不是重点。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:800,height:600};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v;}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的假对象、measureText 返回 10 宽，其余为空函数；set 忽略写入并返回 true。只保证加载和运行不抛错。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存并复用假节点；window/navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 真实读写并转字符串，用于模拟 td_best、td_endless_best 等记录，不触碰真实浏览器。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常；置 NO_INTRO 跳过开场，eval 源码后取 window.__T，ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ console.log((c ? '  ✅ ' : '  ❌ ') + m); if (!c) fail++; }

// ① 编码：用 setProg 构造普通玩家 prog（解锁 3、best 0:10/1:12、stars 0:3/1:2、tutorialDone true），并在 LS 放 td_best='12'、td_endless_best='23'；saveEncode() 取 code1，必须是 MTD1- 前缀、长度 <220（分享/粘贴友好）。只限长度上限，不断言固定长度。
console.log('=== ① 生成存档码（普通玩家进度）===');
T.setProg({ unlocked: 3, best: { 0: 10, 1: 12 }, stars: { 0: 3, 1: 2 }, tutorialDone: true });
LS['td_best'] = '12'; LS['td_endless_best'] = '23';
var code1 = T.saveEncode();
ok(code1.indexOf('MTD1-') === 0, '存档码格式正确：' + code1.slice(0, 28) + '…（共 ' + code1.length + ' 字符）');
ok(code1.length < 220, '长度适合粘贴分享（' + code1.length + ' 字符）');

// ② 往返：saveDecode(code1) 返回带 p 的对象，p.u===3、p.b['0']===10、p.b['1']===12、p.s['0']===3、p.s['1']===2；外层 e===23（无尽最高）、m===12（最高波次）。这些 s/b/u/e/m 是编码内部映射，不是原始 prog 字段名。
console.log('=== ② 解码往返一致 ===');
var d1 = T.saveDecode(code1);
ok(d1 && d1.p && d1.p.u === 3, '解锁关卡解出 = ' + (d1 ? d1.p.u : 'null'));
ok(d1 && d1.p.b['0'] === 10 && d1.p.b['1'] === 12, '各关最佳波次解出正确');
ok(d1 && d1.p.s['0'] === 3 && d1.p.s['1'] === 2, '星数解出正确');
ok(d1 && d1.e === 23 && d1.m === 12, '无尽纪录/最高波次解出：' + (d1 ? d1.e + ' / ' + d1.m : ''));

// ③ 拒绝坏码：空串、纯中文乱码、截掉末尾一个字符、把最后一个字符替换为 f，saveDecode 都必须严格返回 null，证明校验和/格式校验仍生效。
console.log('=== ③ 残缺 / 乱码要拒绝（防粘贴出错）===');
ok(T.saveDecode('') === null, '空串 → 拒绝');
ok(T.saveDecode('随便打几个字') === null, '乱码 → 拒绝');
ok(T.saveDecode(code1.slice(0, code1.length - 1)) === null, '被截断的码 → 拒绝（校验和起作用）');
ok(T.saveDecode(code1.slice(0, -1) + 'f') === null, '校验和被改 → 拒绝');

// ④ 合并只增不减：先构造较强进度并编码出 weak（命名沿原脚本），再切到较弱 prog（unlocked2、best0:8/1:5、stars0:1、LS 8/9）导入这个较弱码，解锁保持 2（自己的弱值不变）。随后把当前玩家换成 unlocked4、best0:15、stars0:3、LS 15/31，导入第①段别人的 code1（u3,b0=10,b1=12,s1=2,e23）：解锁取 max 保持 4、第 1 关 best 保持 15、第 2 关 best 补齐 12、第 2 关星补齐 2、无尽记录保持 31（比 23 高），消息含“成功”。
console.log('=== ④ 导入「只增不减」：别人的存档不会拉低你的进度 ===');
T.setProg({ unlocked: 4, best: { 0: 15 }, stars: { 0: 3 }, tutorialDone: true });
LS['td_best'] = '15'; LS['td_endless_best'] = '31';
var weak = T.saveDecode(T.saveEncode());   // 一个较弱的新存档码（模拟：换成弱号导出）
T.setProg({ unlocked: 2, best: { 0: 8, 1: 5 }, stars: { 0: 1 }, tutorialDone: false });
LS['td_best'] = '8'; LS['td_endless_best'] = '9';
var msg = T.saveImport(T.saveEncode());
var p = T.getProg();
ok(p.unlocked === 2, '导入较弱存档后：解锁仍是自己的 2（没被覆盖）');
T.setProg({ unlocked: 4, best: { 0: 15 }, stars: { 0: 3 }, tutorialDone: true });
LS['td_best'] = '15'; LS['td_endless_best'] = '31';
msg = T.saveImport(code1);         // 导入①里那个（u=3, b0=10…）
p = T.getProg();
ok(p.unlocked === 4, '导入别人存档：解锁取最大值，保持 4（别人的 3 不会降级）');
ok(p.best[0] === 15, '第 1 关最佳保持自己的 15（别人的 10 无效）');
ok(p.best[1] === 12, '第 2 关最佳补上了别人的 12');
ok(p.stars[1] === 2, '第 2 关星数补上了别人的 2');
ok(LS['td_endless_best'] === '31', '无尽纪录取较大值（保持 31，别人的 23 无效）');
ok(msg.indexOf('成功') >= 0, '导入返回提示：' + msg);

// ⑤ 坏导入不落库：先序列化当前 prog 作为 before，saveImport('MTD1-abc-defg') 返回提示不得以“成功”开头；之后再序列化必须与 before 完全一致，说明返回错误前没有部分写入；最后要求全程无异步异常，并按 fail 汇总（>0 则 exit(1)）。
console.log('=== ⑤ 导入残缺码不破坏现有存档 ===');
var before = JSON.stringify(T.getProg());
var bad = T.saveImport('MTD1-abc-defg');
ok(bad.indexOf('成功') !== 0, '残缺码返回失败提示：' + bad);
ok(JSON.stringify(T.getProg()) === before, '存档未被破坏');
ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
if (errs.length) errs.slice(0,3).forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v6.8 存档分享验证全部通过（0 失败）' : '  ❌ v6.8 存档分享 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
