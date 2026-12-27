/*
 * v9.14/v9.15 新手介绍降噪专项：① 普通关（含第 1 关）startLevel 不弹介绍罩层 #introOv，直接 running=true、paused=false；② 底部常驻提示条只在新手教学 startTutorial 时 HINT_ON=true 且 #tip display:block，普通关关闭；③ 第 1 关仍有波内一行顶部提示（enemy_normal 已记账、hintText 非空）；④ waveIntroTips(4) 只播报一次新机制 mech_4 与敌军 enemy_armor，重复调用不增加 HINT_SEEN 键数；⑤ 无尽开场仍弹且标题以 ♾ 开头、不含“第 1 关”；NO_INTRO=true 时无尽也不弹；全程无异常。
 * 运行：node test/deep43_quietintro.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 frame/startLevel/startWave/waveIntroTips/startEndless/startTutorial、setNoIntro 写 NO_INTRO、LEVELS/SKILLS、seen(k) 查 HINT_SEEN、seenKeys、hintText 读当前提示元素文字、hintOn、getS（endless/wave/running/paused/lvIndex/tutorial）与 el。global.NO_INTRO 初始为 false 以测试真实开场分支。
 * 判定：ok 累计 fail，末尾 fail===0 才 exit(0) 否则 exit(1)。只检查 DOM 文本/隐藏标志与游戏状态，不解析样式像素；SOUND/画面是否真的可读需实际设备验证。
 * 改版注意：新手提示归属、提示文案/HINT_SEEN 键名、介绍罩层 id、无尽标题或 NO_INTRO 行为变化需同步；不要删除“无尽开场仍存在”或“普通关零弹窗”任一侧断言。假 DOM 的 classList 只让类名 'hidden' 影响 _hidden，与真实 DOM 一致（remove('mm-fade-out') 不再误清 _hidden）。
 */

// v9.14/v9.15 专项：新手提示收进「新手教学」（毛毛：「为啥这游戏每一关都有新手提示啊😡」→「只有新手教程有，第一关没有对吧」）
// v9.15 期望行为：
//   ① 普通关卡（含第 1 关）开局**不弹任何介绍弹层**，点进去直接开打；
//   ② 屏幕底部那条常驻新手提示条**只在新手教学里显示**；
//   ③ 本关的新敌人 / 新机制 / 新解锁技能 / 双入口地图 → 对应波次开始时顶部飘一行小字（不挡操作、每类一次）；
//   ④ 无尽模式自己的开场提示不受影响（v8.19 的修复保持）。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出 frame、普通/无尽/教学开局、startWave、waveIntroTips（按波次播报新内容）、setNoIntro 写 NO_INTRO、LEVELS/SKILLS、seen(k) 与 seenKeys() 读取 HINT_SEEN 记账、hintText() 读当前底部提示节点文字、hintOn() 读 HINT_ON、getS 快照（无尽/波次/运行暂停/关卡索引/教学）与 el；只改内存 code。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { frame: frame, startLevel: startLevel, startWave: startWave, waveIntroTips: waveIntroTips,\n' +
  '  startEndless: startEndless, startTutorial: startTutorial,\n' +
  '  setNoIntro: function(v){ NO_INTRO = v; }, LEVELS: LEVELS, SKILLS: SKILLS,\n' +
  '  seen: function(k){ return !!HINT_SEEN[k]; }, seenKeys: function(){ return Object.keys(HINT_SEEN); },\n' +
  '  hintText: function(){ return hintEl ? String(hintEl.textContent || "") : ""; },\n' +
  '  hintOn: function(){ return !!HINT_ON; },\n' +
  '  getS: function(){ return { endless: endless, wave: wave, running: running, paused: paused, lvIndex: lvIndex, tutorial: tutorial }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 节点工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：本桩 classList.add 直接置 _hidden=true、remove 置 false、contains 返回 _hidden（与多数其它测试不同，是按这个文件的需要实现）；addEventListener 存 _handlers 供 fire，appendChild 追加 children，innerHTML setter 清空 children，getContext 返回共用 ctx，getBoundingClientRect 固定 200×200。用于显隐标志与标题/提示文本读取。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(c){ if(c==='hidden') e._hidden=true; },remove:function(c){ if(c==='hidden') e._hidden=false; },contains:function(c){ return c==='hidden'?e._hidden:false; }},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只保证帧/绘制不崩溃。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 为最小桩；localStorage 用内存 LS 存字符串，不写磁盘。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 这里故意不跳过开场（NO_INTRO=false），才能看到真实 startLevel 是否该弹介绍被正确收起；errs 收集未捕获异步异常并打印。
global.NO_INTRO = false;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
// 执行游戏源码后取 window.__T；初始化 fail 和 ok(c,m)（失败累计）。title() 返回 #introTitle.textContent 字符串（空则 ''）；shown() 返回 #introOv._hidden===false 的布尔值，代表介绍罩层可见。
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
function title(){ return String(T.el('introTitle').textContent || ''); }
function shown(){ return T.el('introOv')._hidden === false; }

// ① 普通关卡静默开局：startLevel(0/1/2) 后 shown() 都必须 false；第 1 关还要 running===true 且 paused===false，点进去直接开打而不是停在介绍弹层等确认。
console.log('=== ① 普通关卡（含第 1 关）开局不再弹任何介绍弹层 ===');
T.startLevel(0);
ok(shown() === false, '★ v9.15：第 1 关不弹（原来会弹「第 1 关 · 直廊」那一层）');
ok(T.getS().running === true && T.getS().paused === false, '第 1 关点进去直接开打（不再要按「开始战斗」）');
T.startLevel(1);
ok(shown() === false, '第 2 关不弹');
T.startLevel(2);
ok(shown() === false, '第 3 关不弹');

// ② 提示条归属：普通关 hintOn()===false 且 #tip.style.display!=='block'；startTutorial() 后 hintOn()===true、#tip.style.display==='block'（教学时打开）；再 startLevel(0) 离开后 hintOn()===false（普通关重新关闭）。
console.log('=== ② 底部「新手提示条」只属于新手教学 ===');
ok(T.hintOn() === false, '普通关卡不显示底部新手提示条（原来第 1 关会一直挂着一行）');
ok(String(T.el('tip').style.display) !== 'block', '提示条元素确实是收起的');
T.startTutorial();
ok(T.hintOn() === true, '★ 新手教学里显示底部新手提示条');
ok(String(T.el('tip').style.display) === 'block', '教学关里提示条元素确实打开（display:block）');
T.startLevel(0);
ok(T.hintOn() === false, '从教学回到普通关卡后提示条关闭');

// ③ 第 1 关仍有轻量提示：seen('enemy_normal')===true（第 1 波普通兵登场已被记账），hintText().length>0 且打印内容；说明只移除大罩层，普通关该有的顶部提示信息没丢。
console.log('=== ③ 第 1 关照常走「波内一行小字」（只是不再有弹层）===');
ok(T.seen('enemy_normal') === true, '第 1 波「普通兵」登场提示已记账（信息没丢）');
ok(T.hintText().length > 0, '顶部提示行确实有内容（' + T.hintText() + '）');

// ④ 播报去重：记 before=seenKeys().length；调 waveIntroTips(4) 后应新记 mech_4（第 4 波元素天气开启机制提示）与 enemy_armor（装甲兵登场）；记 after=seenKeys().length，再调同一波后键数必须仍等于 after，证明同一提示只播一次（HINT_SEEN 防重复）。
console.log('=== ④ 新敌人 / 新机制 / 新技能都在对应波次播报，且一辈子只说一次 ===');
var before = T.seenKeys().length;
T.waveIntroTips(4);
ok(T.seen('mech_4') === true, '第 4 波「元素天气开启」机制提示会被播报');
ok(T.seen('enemy_armor') === true, '第 4 波登场的「装甲兵」也一起播报了');
var after = T.seenKeys().length;
T.waveIntroTips(4);
ok(T.seenKeys().length === after, '再调一次不再新增（一辈子只说一次，记账 ' + after + ' 条）');

// ⑤ 无尽开场保留：先 startLevel(0) 回普通关清残留，再 startEndless() 后 shown() 应为 true；title() 以 '♾' 开头且不含“第 1 关”（保持 v8.19 无尽使用自己标题的修复）。接着 classList.add('hidden') 关掉罩层并把 NO_INTRO 设 true，再 startEndless() 后 shown() 必须 false（测试/模拟器跳过开关仍生效），随后 setNoIntro(false)。最后要求 errs 为空、按 fail 输出并 exit(0/1)。
console.log('=== ⑤ 无尽模式自己的开场提示不受影响（v8.19 的修复保持）===');
T.startLevel(0);                       /* 先回普通关卡，清掉无尽残留 */
T.startEndless();
ok(shown() === true, '无尽模式仍然弹它自己的开场（♾ 无尽模式）');
ok(title().indexOf('♾') === 0, '标题是「♾ 无尽模式」（实际：' + title() + '）');
ok(title().indexOf('第 1 关') < 0, '★ 标题里不再出现「第 1 关」（v8.19 的修复没被破坏）');
T.el('introOv').classList.add('hidden');
T.setNoIntro(true);
T.startEndless();
ok(shown() === false, 'NO_INTRO=true 时无尽也不弹（测试/模拟器的跳过开关仍有效）');
T.setNoIntro(false);
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v9.15 新手提示收进新手教学专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
