/*
 * v8.19 无尽模式开场提示修复专项：直接 startEndless 应弹同名开场（标题恰为“♾ 无尽模式”，不含“第 1 关”，副标题含“波次无上限”且不借用 LEVELS[0].waves）；正文讲清无尽契约每 5 波、波间商店、BOSS 单只每 10 波/双只每 20 波、盗金贼 12 波、维护费、转生 50 波、4 个主动技能全解锁，且不得混入“第 1 关”。阻塞期间 running=false/paused=true，点 introBtn 后才运行；仍是 endless、WAVES_TOTAL=999、顶栏“♾ 无尽”。普通第 1/3 关 v9.15 起不再弹层直接开跑。续玩 resumeEndless（用内存里造的第 7 波存档）不弹层并直接恢复运行。最后测每日挑战与 NO_INTRO 开关。
 * 运行：node test/deep42_endlessintro.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 frame/startLevel/startEndless/resumeEndless/startDaily/saveEndless/loadEndlessSave/clearEndlessSave、setNoIntro 写 NO_INTRO、LEVELS/TUTORIAL、getS 快照（endless/wave/running/paused/WAVES_TOTAL/lvIndex/isDaily/hp）与 el；global.NO_INTRO=false 让真实开场路径运行，不写文件。
 * 判定：ok 累计 fail，末尾 fail===0 才 exit(0) 否则 exit(1)。注意脚本第⑥段保留旧 v9.14 分支：若当日每日挑战种子落在第 1 关仍期望弹层 shown() 且标题以“第 1 关”开头，这与 v9.15「普通关都不弹」及本文件第④段相互矛盾，具体日子跑此分支可能失败；原样保留，汇报为可疑/过时预期。
 * 改版注意：无尽开场文案/波次规则、每日挑战逻辑及 NO_INTRO 行为改动时按新设计同步；不要为了让某天通过而放宽“标题不含第 1 关”或直接屏蔽每日挑战分支。
 */

// v8.19 专项：修「点无尽模式却先弹第 1 关的开幕提示」（毛毛报的 bug）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出 frame、普通/无尽/续玩/每日入口、saveEndless/loadEndlessSave/clearEndlessSave（用于构造续玩）、setNoIntro 写 NO_INTRO、LEVELS/TUTORIAL、getS（endless/wave/running/paused/WAVES_TOTAL/lvIndex/isDaily/hp）、el；只改内存 code。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { frame: frame, startLevel: startLevel, startEndless: startEndless, resumeEndless: resumeEndless,\n' +
  '  startDaily: startDaily, saveEndless: saveEndless, loadEndlessSave: loadEndlessSave, clearEndlessSave: clearEndlessSave,\n' +
  '  setNoIntro: function(v){ NO_INTRO = v; }, LEVELS: LEVELS, TUTORIAL: TUTORIAL,\n' +
  '  getS: function(){ return { endless: endless, wave: wave, running: running, paused: paused,\n' +
  '    WAVES_TOTAL: WAVES_TOTAL, lvIndex: lvIndex, isDaily: isDaily, hp: hp }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：本桩 classList.add('hidden') 把 _hidden 置 true、remove 置 false、contains 返回 _hidden；addEventListener 存 _handlers 供 fire，appendChild 维护 children，innerHTML setter 保存并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。用于开场显隐/标题/正文/开始按钮。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){e._hidden=true;},remove:function(){e._hidden=false;},contains:function(){return e._hidden;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只保证帧绘制不崩。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 真实存取字符串，供造 td_endless_save。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 保留原尾注释：本专项要真正观察开场弹层，因此 NO_INTRO=false。errs 收集未捕获异步异常并打印；eval 后取 __T，ok(c,m) 失败累计 fail。title() 取 #introTitle.textContent 为字符串；body() 取 #introBody._html；shown() 返回 #introOv._hidden===false（罩层是否可见）。
global.NO_INTRO = false;          /* 本专项要真的看弹层内容 → 关掉跳过开关 */
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
function title(){ return String(T.el('introTitle').textContent || ''); }
function body(){ return String(T.el('introBody')._html || ''); }
function shown(){ return T.el('introOv')._hidden === false; }

// ① 直接进无尽：startEndless 后 shown() 应为 true，title() 严格等于 '♾ 无尽模式'；标题不含 '第 1 关' 和 '第1关'（修复的正是误弹第 1 关开场）。sub=#introSub.textContent 必须含“波次无上限”，且不含 String(LEVELS[0].waves)+' 波'（不借用普通第 1 关波数）。
console.log('=== ① 复现毛毛的场景：直接进无尽 ===');
T.startEndless();
ok(shown(), '进无尽后弹出了开场提示');
ok(title() === '♾ 无尽模式', '提示标题是「♾ 无尽模式」（实际：' + title() + '）');
ok(title().indexOf('第 1 关') < 0 && title().indexOf('第1关') < 0,
   '★ 标题里不再出现「第 1 关」—— 毛毛报的 bug 已修');
var sub = String(T.el('introSub').textContent || '');
ok(sub.indexOf('波次无上限') >= 0, '副标题写的是无尽规则（' + sub + '）');
ok(sub.indexOf(String(T.LEVELS[0].waves) + ' 波') < 0, '副标题不再借用第 1 关的波数（' + T.LEVELS[0].waves + ' 波）');

// ② 正文要点：pairs 列出 [文中搜索词, 展示名]：无尽契约、波间商店、双 BOSS、盗金贼、维护费、转生，b=body() 必须逐一包含。另查频率文案：“每 5 波”（契约）、“每 20 波”与“每 10 波”（双/单 BOSS）、“12 波”（盗金贼）、“50 波”（转生）、“4 个主动技能”；整篇正文不得含“第 1 关”（不混入普通首关或新手提示）。这是字符串包含检查，不验证实际波次规则。
console.log('=== ② 无尽专属机制都讲到了（这些普通关卡没有）===');
var b = body();
[['无尽契约', '契约'], ['波间商店', '波间商店'], ['双 BOSS', '双 BOSS'],
 ['盗金贼', '盗金贼'], ['维护费', '维护费'], ['转生', '转生']].forEach(function(p){
  ok(b.indexOf(p[0]) >= 0, '开场里讲了「' + p[1] + '」');
});
ok(b.indexOf('每 5 波') >= 0, '契约的频率写对了（每 5 波）');
ok(b.indexOf('每 20 波') >= 0 && b.indexOf('每 10 波') >= 0, 'BOSS 频率写对了（每 10 波单只 / 每 20 波双只）');
ok(b.indexOf('12 波') >= 0, '盗金贼登场波次写对了（第 12 波）');
ok(b.indexOf('50 波') >= 0, '转生门槛写对了（50 波）');
ok(b.indexOf('4 个主动技能') >= 0, '说明了无尽 4 个技能全解锁');
ok(b.indexOf('第 1 关') < 0, '★ 正文里也没有「第 1 关」字样（第 1 关的「新手提示」也没混进来）');

// ③ 无尽阻塞确认：弹层期间 getS().running===false 且 paused===true；模拟 fire introBtn('click') 后手动 classList.add('hidden')，#introOv 隐藏且 running===true、paused===false；仍然 endless===true、WAVES_TOTAL===999、顶栏 #lvName.textContent 严格为 '♾ 无尽'（不是普通图名）。这里同时点按钮和手动收起，不能完全分离两者作用。
console.log('=== ③ 点「开始战斗」才真开打（阻塞式弹层行为保持）===');
ok(T.getS().running === false && T.getS().paused === true, '弹层期间战场是冻结的');
T.el('introBtn').fire('click');
T.el('introOv').classList.add('hidden');
ok(T.getS().running === true && T.getS().paused === false, '点「⚔ 开始战斗」后真的开打');
var s = T.getS();
ok(s.endless === true, '确实是无尽模式（endless=true）');
ok(s.WAVES_TOTAL === 999, '波次无上限（WAVES_TOTAL=999）');
ok(String(T.el('lvName').textContent) === '♾ 无尽', '顶部地图名显示「♾ 无尽」（不是「直廊」）');

// ④ 普通关（v9.15）：startLevel(0) 后 shown()===false 且 running===true/paused===false（点入直接开跑）；startLevel(2) 也不弹，且 endless===false 不残留无尽标记。
console.log('=== ④ 普通关卡：开局弹层已停用（v9.15）—— 点进去直接开打 ===');
T.startLevel(0);
ok(shown() === false, '★ v9.15：第 1 关也不再弹开场提示（新手提示只归「🎓 新手教学」）');
ok(T.getS().running === true && T.getS().paused === false, '第 1 关直接就是运行态');
T.startLevel(2);
ok(shown() === false, '第 3 关同样不弹');
ok(T.getS().endless === false, '普通关卡不会残留 endless 标记');

// ⑤ 续玩静默：先 clearEndlessSave，设 NO_INTRO=true 后 startEndless、收起 introOv、恢复 false 以干净准备环境（保留 st && (…) 与空 IIFE 的历史残留，它们无实际作用，第三个 IIFE 只取 getS 未用）。手工向内存 localStorage 写入 td_endless_save JSON：v1、wave7、gold 字符串 '500'（v7.9 精确账本）、hp18/maxhp20、kills0/built0、空 towers、buffs 全默认倍率/加成字段与 el/tw/sets、best0、t1——用来模拟真实旧存档；loadEndlessSave 必须非空且 wave===7。收起 introOv 后 resumeEndless() 返回 true，shown() 仍 false（续玩不弹）、wave===7、running=true、paused=false（直接恢复）。
console.log('=== ⑤ 无尽「续玩」不弹开场（玩家已经知道自己要接着打）===');
T.clearEndlessSave();
T.setNoIntro(true); T.startEndless(); T.el('introOv').classList.add('hidden'); T.setNoIntro(false);
var st = T.getS(); st && (T.el('introOv').classList.add('hidden'));
/* 造一个存档：把 running 打开后手动存档 */
(function(){ var g = T.getS(); })();
global.localStorage.setItem('td_endless_save', JSON.stringify({ v:1, wave:7, gold:'500', hp:18, maxhp:20,
  kills:0, built:0, towers:[], buffs:{ dmg:1, rate:1, range:1, gold:1, crit:0, combo:0, reso:1, splash:1, aura:1,
  costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0, shieldHP:0, splashDmg:0, dotAdd:0, elBoost:0,
  el:{fire:1,ice:1,thunder:1,poison:1,phys:1}, tw:{}, sets:{} }, best:0, t:1 }));
ok(!!T.loadEndlessSave() && T.loadEndlessSave().wave === 7, '已造出一份「第 7 波」的无尽存档');
T.el('introOv').classList.add('hidden');
var resumed = T.resumeEndless();
ok(resumed === true, 'resumeEndless 成功接档');
ok(shown() === false, '★ 续玩时不弹开场提示（原来会弹第 1 关，同样离谱）');
ok(T.getS().wave === 7, '波次恢复成存档里的第 7 波');
ok(T.getS().running === true && T.getS().paused === false, '续玩后直接就是运行态，不用再点一次「开始战斗」');

// ⑥ 每日挑战/NO_INTRO：startDaily(false) 后按种子 lvIndex 分支——若 dIdx===0，旧 v9.14 文本仍期望 shown() 为 true 且标题以“第 1 关”开头；否则期望 shown()===false 且 running===true、paused===false。注意 v9.15 已让普通第 1 关也不弹层，这两个分支的 day-0 期望与之冲突，保留原设计并作为潜在失败点报告。之后收起 introOv，setNoIntro(true) 再 startEndless，必须不弹且直接 running===true；恢复 false。最后要求 errs 为空，按 fail 输出并 exit(0/1)。
console.log('=== ⑥ 每日挑战 / NO_INTRO 开关都没受影响 ===');
T.startDaily(false);
var dIdx = T.getS().lvIndex;
if (dIdx === 0){
  /* v9.14 起开局弹层只在第 1 关（新手关）出现；每日挑战恰好落在第 1 关时仍会弹 */
  ok(shown(), '每日挑战落在第 1 关（新手关）→ 仍弹开场提示');
  ok(title().indexOf('第 ' + (dIdx + 1) + ' 关') === 0,
     '每日挑战弹的是它今天指定的那一关（' + title() + '）');
} else {
  /* v9.14（毛毛：每一关都弹提示太烦）：非第 1 关不再弹阻塞式弹层，直接开打 */
  ok(shown() === false, '★ v9.14：每日挑战落在第 ' + (dIdx + 1) + ' 关 → 不再弹开场弹层');
  ok(T.getS().running === true && T.getS().paused === false, '不弹层时直接进入运行态');
}
T.el('introOv').classList.add('hidden');
T.setNoIntro(true);
T.startEndless();
ok(shown() === false, 'NO_INTRO=true 时无尽也不弹层（测试/模拟器的跳过开关仍然有效）');
ok(T.getS().running === true, 'NO_INTRO 下直接就是运行态');
T.setNoIntro(false);
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v8.19 无尽开场修复专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
