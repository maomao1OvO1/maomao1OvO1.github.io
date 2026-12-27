/*
 * v8.27 存档分享回归专项：① saveDecode 仍能解纯存档码，并容忍带中文说明/空格/换行/引号/推广字样的整段文本（提取后校验）；② 校验和被改、乱编、缺校验和、无码文本必须仍返回 null，防为了容错放松安全校验；③ saveImport 真正导入并写进度/无尽记录；④ 分享文案含推广网站、感谢游玩、开源字样。
 * 运行：node test/deep47_savecode.js game.html（process.argv[2] 为构建后的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与文件内假 DOM/Canvas/内存 localStorage；内存源码注入 window.__T 暴露 saveDecode/saveImport/saveEncode、prog 读取器、el 和模拟分享文本 helper，不写 game.html。
 * 判定：ok 累计失败并在末尾以退出码表示；真实样例 CODE 解码应得 e=203、m=3、p.u=5，整段导入返回以“导入成功”开头的消息并写 localStorage td_endless_best='203'；被改校验和等四种坏输入必须严格 === null。
 * 改版注意：存档格式、校验算法或分享文案变化时，合法的固定样例/预期值可能要随版本更新，但不得删除坏输入拒绝用例或放宽比较；导入里写成 progress 的字段解锁数为 unlocked。
 */

// v8.27 专项：① 存档码导入能识别「带中文前后缀的整段文本」 ② 分享文案含网站推广与感谢
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 内存源码尾部注入 window.__T：导出 saveDecode（解析+验证）、saveImport（导入并应用进度）、saveEncode（编码当前存档）、prog 读取器与 el；shareText 是测试侧拼的模拟分享文案（优先读 #saveCode.value，否则现编码），靠提取“🎮 我在玩《共鸣之塔》”后的码复用真实解码器，不修改 HTML。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { saveDecode: saveDecode, saveImport: saveImport, saveEncode: saveEncode,\n' +
  '  prog: function(){ return prog; }, el: function(id){ return document.getElementById(id); },\n' +
  '  shareText: function(){ var el = document.getElementById("saveCode");\n' +
  '    var c = (el && el.value) ? el.value : saveEncode();\n' +
  '    return "🎮 我在玩《共鸣之塔》" + c; } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)：t 为标签名（缺省 div），返回带尺寸/样式/value/_html/_handlers 的对象；classList 为空操作、addEventListener 存 _handlers、fire 模拟事件、appendChild 入队子节点、innerHTML 存取器保存并清空 children、getBoundingClientRect 固定 200×200。只支持存档面板的输入/文案读取。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 拦截读取，canvas 返回假画布、create*Gradient 返回带 addColorStop 的对象、measureText 返回固定 10 宽，其余为空函数；set 拦截属性写入并返回 true。不测绘图。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document.getElementById 按 id 缓存假节点，保持 #saveCode 等元素状态；window 固定 800×600；Node 21+ 的全局 navigator 不可直接赋值，这里用 defineProperty 建立空手柄桩；localStorage 用内存 LS，可验证导入后的持久化键。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
Object.defineProperty(global,'navigator',{configurable:true,writable:true,value:{getGamepads:function(){return[];}}});
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 跳过引导；errs 收集未捕获异步异常，eval 后取钩子。
global.NO_INTRO = true;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
// fail 是失败断言计数；ok(c, m) 中 c 为判断结果、m 为消息，❌ 时 fail++，全部跑完退出非零若失败。
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

/* 毛毛真实发来的那份（含中文前缀的整段）*/
// 固定测试向量说明：CODE 是 MTD1- 前缀、Base64URL 风格正文加 -校验和的存档码；FULL 模拟用户从分享消息复制来的“中文说明 + 换行 + 码”的整段文本（保留原注释）。这些是常量输入，不是运行时生成的用户数据，也不要为让断言通过去改预期解码结果。
var CODE = 'MTD1-eyJwIjp7InUiOjUsImIiOnsiMCI6MTAsIjEiOjEyLCIyIjoxNCwiMyI6MTZ9LCJzIjp7IjAiOjMsIjEiOjMsIjIiOjMsIjMiOjN9LCJ0IjoxfSwiZSI6MjAzLCJtIjozfQ-61f9';
var FULL = '【共鸣之塔】我的存档码（在游戏里 设置 → 存档分享 → 粘贴导入）：\n' + CODE;

// ① 纯码兼容：saveDecode(CODE) 非空且有进度对象 p；严格检查解码出的无尽记录 e===203、最高波次 m===3（推进时曾报过整段解析破坏纯码，先守旧行为）。
console.log('=== ① 纯存档码照旧能解 ===');
var d0 = T.saveDecode(CODE);
ok(!!d0 && !!d0.p, '纯码可解（解锁 ' + (d0 && d0.p && d0.p.u) + ' 关 · 无尽 ' + (d0 && d0.e) + ' 波）');
ok(d0 && d0.e === 203 && d0.m === 3, '解出的内容与预期一致（无尽 203 / 最高波次 3）');

// ② 整段粘贴：saveDecode(FULL) 须能抽取内嵌码并解出进度（修复前返回 null 会提示格式不对）；核对 p.u===5（解锁 5 关）和 e===203，证明取到的是正确码而不是随便解出对象。
console.log('=== ② 带中文前后缀的整段也能解（毛毛报的 bug）===');
var d1 = T.saveDecode(FULL);
ok(!!d1 && !!d1.p, '★ 整段粘贴可解（修复前这里返回 null → 提示格式不对）');
ok(d1 && d1.p.u === 5, '★ 解锁关卡正确解出：' + (d1 && d1.p.u));
ok(d1 && d1.e === 203, '★ 无尽波次正确解出：' + (d1 && d1.e));

// ③ 容错形态：variants 依次覆盖前后空格、前后换行、夹在中文句子中、中文引号包围、多行分享原文（带推广网址）；forEach 回调 v[0] 是形态名、v[1] 是输入文本，每个都要求解出非空且带 p。
console.log('=== ③ 各种「整段文本」形态都要认 ===');
var variants = [
  ['前后带空格', '   ' + CODE + '   '],
  ['前面有换行和空行', '\n\n' + CODE + '\n'],
  ['夹在句子中间', '这是我的存档码 ' + CODE + ' 谢谢你'],
  ['带引号', '「' + CODE + '」'],
  ['分享原文（多行）', '🎮 我在玩《共鸣之塔》\n这是存档码：\n' + CODE + '\n\n更多游戏：https://maomaowang.top/']
];
variants.forEach(function(v){
  var d = T.saveDecode(v[1]);
  ok(!!d && !!d.p, v[0] + ' → 能解出来');
});

// ④ 安全底线：把 CODE 末尾校验和后四位替换为 aaaa 后必须返回 null（防校验失效）；乱编正文、缺校验和的截断码、完全无码中文都必须严格 === null。放宽提取范围不能变成接受被篡改/无效存档。
console.log('=== ④ 安全性没被放松：改过的/残缺的仍然拒绝 ===');
var tampered = CODE.replace(/-61f9$/, '-aaaa');
ok(T.saveDecode(tampered) === null, '校验和被改 → 仍然拒绝');
ok(T.saveDecode('MTD1-abcdefg-ffff') === null, '乱编的码 → 仍然拒绝');
ok(T.saveDecode('MTD1-eyJwIjp7InUiOjV9') === null, '缺校验和的残缺码 → 仍然拒绝');
ok(T.saveDecode('随便一段没有码的中文文本') === null, '压根没有码的文本 → 拒绝');

// ⑤ 导入落地：saveImport(FULL) 返回消息须以“导入成功”开头；存档进度对象 prog().unlocked 为 5；通过 global.localStorage.getItem('td_endless_best') 读取到 '203'，确认不仅解码了而且写入存储。
console.log('=== ⑤ 真正走一遍导入流程（用毛毛的整段）===');
var msg = T.saveImport(FULL);
ok(msg.indexOf('导入成功') === 0, '★ 整段导入成功：' + msg);
ok(T.prog().unlocked === 5, '进度已写入（解锁 ' + T.prog().unlocked + ' 关）');
ok(global.localStorage.getItem('td_endless_best') === '203', '无尽最高波次已写入（' + global.localStorage.getItem('td_endless_best') + '）');

// ⑥ 分享文案（原始 HTML 字符串包含检查）：必须有“更多自制小游戏”、网站 https://maomaowang.top/、/感谢游玩/、开源相关字样（正则允许“完全开源（MIT）/MIT 开源/完全开源”任一），以及开场标题“🎮 我在玩《共鸣之塔》”。这些是产品文案回归需求；改文案时先确认新文案真的满足再改断言。2026-12-27 站点域名迁移，推广地址由旧 GitHub Pages 域名改为 maomaowang.top。
console.log('=== ⑥ 分享文案：推广网站 + 感谢游玩 ===');
ok(html.indexOf('更多自制小游戏') >= 0, '★ 分享文案里有「更多自制小游戏」引导');
ok(html.indexOf('https://maomaowang.top/') >= 0, '★ 分享文案里有网站地址');
ok(/感谢游玩/.test(html), '★ 分享文案里有「感谢游玩」');
ok(/完全开源（MIT）|MIT 开源|完全开源/.test(html), '分享文案里提到了开源');
ok(html.indexOf('🎮 我在玩《共鸣之塔》') >= 0, '分享文案有开场标题（分享出去像一句话而不是干巴巴的码）');
// 最后要求全程无异步异常并按 fail 输出/退出；原文件重复退出判断保持原样。
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v8.27 存档码容错 + 分享文案 专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
