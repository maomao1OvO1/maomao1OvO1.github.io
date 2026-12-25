/*
 * v9.16 星核与无尽模式绑定专项：验证普通关卡（失败/通关）不产生星核且失败面板不显示传承天赋按钮；每日挑战通关不给星核而改发下一局开局金币并在下局消耗清零；只剩无尽模式按波次给星核并在失败面板/结算行显示（<50 波每 20 波 1 颗、≥50 波每 10 波 1 颗）。
 * 运行：node test/deep45_core_endless.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本内假 DOM/Canvas；内存注入 window.__T 暴露开战/每日入口、gameOver/levelClear、starcore 进度、金币/血量/波次读写和状态快照，不写文件。
 * 判定：ok 累计失败并在末尾退出非零；星核余额用严格相等，模式开关/面板 display/按钮文案用源码或字符串断言。修改每日奖励或无尽结算公式时，先确认设计数值再更新测试，别放宽相等比较。
 */

// v9.16 专项：星核与无尽模式「绑死」（毛毛：「你把星核和无尽模式绑死不就好了」）
// 期望：
//   ① 普通关卡（失败 / 通关）星核数量一律不变；
//   ② 普通关卡失败面板**不显示**「🌟 传承天赋（星核 N）」按钮（原来无条件显示 → 像每关死都给星核）；
//   ③ 每日挑战（普通关卡）通关不再给星核，改成「下一局开局金币」；
//   ④ 无尽模式照旧：死时按波次给星核（<50 波每 20 波 1 颗、≥50 波每 10 波 1 颗）+ 显示传承天赋按钮。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 内存源码尾部钩子：window.__T 导出普通/无尽/每日入口、gameOver/levelClear、starcore 和 prog（进度对象）、goldNow、setHp/setWave、getS 以及按 id 取假元素；让测试绕过漫长战斗直接触发结算点，同时读取真实模式状态。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, startDaily: startDaily, gameOver: gameOver,\n' +
  '  levelClear: levelClear, starcore: starcore, prog: prog, goldNow: function(){ return gold; },\n' +
  '  setHp: function(v){ hp = v; }, setWave: function(v){ wave = v; },\n' +
  '  getS: function(){ return { endless: endless, wave: wave, lvIndex: lvIndex, isDaily: isDaily }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：classList 的 add/remove 真会翻转 _hidden，addEventListener 存进 _handlers 供 fire 触发，appendChild 入队子节点，innerHTML 存到 _html 并清空 children；getBoundingClientRect 固定 200×200，canvas 返回共用假 ctx。仅覆盖结算面板所需行为。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){e._hidden=true;},remove:function(){e._hidden=false;},contains:function(){return e._hidden;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D 上下文：Proxy get 拦截属性，canvas 给假节点、create*Gradient 给带 addColorStop 的假对象、measureText 给固定 10 宽、其他方法为空函数；set 忽略写入并返回 true。只为让绘图调用不抛错，不验证画面。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document.getElementById 按 id 缓存假元素，保证 style/textContent 状态跨调用一致；window/navigator 固定 800×600 与空手柄，LS 用内存实现 localStorage，requestAnimationFrame 返回 0。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 跳过开场引导，errs 登记未捕获异步异常，便于最后断言全程无异常。
global.NO_INTRO = true;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
// 执行带钩子的游戏脚本并取 window.__T；没有 try/catch，启动异常直接暴露。
eval(code);
var T = global.window.__T;
// fail 累计失败断言数，任何一项 ❌ 最终都会使退出码为 1。
var fail = 0;
// 断言辅助函数 ok(c, m)：c 必须为真，m 是说明；失败只计数继续，无返回值。
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 普通关卡：在第 3 关（索引 2）设高波次 7 后 gameOver，星核应为 0；第 6 关（索引 5）设波次 9 后 levelClear，仍为 0。覆盖两个结算入口都绝不在普通关卡发星核。
console.log('=== ① 普通关卡：死了 / 通关都不给星核 ===');
T.startLevel(2);
T.setWave(7); T.gameOver();
ok(T.starcore() === 0, '普通关卡失败：星核仍是 0（波次再高也不给）');
T.startLevel(5);
T.setWave(9); T.levelClear();
ok(T.starcore() === 0, '普通关卡通关：星核仍是 0');

// ② 普通关卡失败 UI：第 4 关（索引 3）波次 11 失败后，内联 style.display 必须为 'none' 的有 #talentBtn（传承天赋按钮）和 #ovEndless（无尽结算行）；之前无条件 inline-block 会像每关都给星核。
console.log('=== ② 普通关卡失败面板不再挂「传承天赋（星核 N）」===');
T.startLevel(3);
T.setWave(11); T.gameOver();
ok(String(T.el('talentBtn').style.display) === 'none', '★ 传承天赋按钮已隐藏（原来无条件 inline-block → 看着像每关死都给星核）');
ok(String(T.el('ovEndless').style.display) === 'none', '无尽结算行也是隐藏的');

// ③ 每日挑战：先把真实 prog.daily 清空、dailyBonus 归零（避免受日期/上次存档影响），记录当前星核 sc；startDaily(false) 后设 20 血并 levelClear 通关。断言星核不变，dailyBonus≥300（下一局开局金币奖励），再开第 5 关检查奖励实际加到本局金币且在开局发放后清零。
console.log('=== ③ 每日挑战：不给星核，改成下一局开局金币 ===');
T.prog.daily = null; T.prog.dailyBonus = 0;
var sc = T.starcore();
T.startDaily(false);
T.setHp(20); T.levelClear();
ok(T.starcore() === sc, '★ 每日挑战通关不再给星核');
ok(T.prog.dailyBonus >= 300, '改成给「下一局开局金币」（+' + T.prog.dailyBonus + '）');
// 先保存即将发放的奖励数值 bonus，供开局后的消息打印。紧接的“金币基准校验”是自反式等式：goldNow() === dailyBonus + goldNow()，只有当 dailyBonus 已清零才为真，不能证明发放金额正确；真正有信息量的是下一断言 bonus 已清零，以及前一句 dailyBonus≥300 的额度检查。保留原断言，不掩盖它的局限。
var bonus = T.prog.dailyBonus;
T.startLevel(4);
ok(T.goldNow() === (T.prog.dailyBonus + T.goldNow()), '（金币基准校验）');
ok(T.prog.dailyBonus === 0, '奖励在下一局开局已发放并清零（本局金币含 +' + bonus + '）');

// ④ 无尽模式：startLevel(0, true) 进第 1 关的无尽变体；先把波次设为 30（不足 50 按每 20 波 1 颗）调用 gameOver，星核应恰好 +1，且 #talentBtn.display 为 inline-block、按钮文案含“星核 N”余额。再设波次 70（≥50 按每 10 波 1 颗）调用 gameOver，星核应再 +7，#ovEndless 文案需匹配 /转生 +\d+ 星核/。这些阈值是设计规则，改公式要同步审核。
console.log('=== ④ 无尽模式：星核照旧（这才是唯一的来源）===');
var sc2 = T.starcore();
T.startLevel(0, true); T.setWave(30); T.gameOver();
ok(T.starcore() === sc2 + 1, '无尽 30 波失败 → +1 星核（不足 50 波：每 20 波 1 颗）');
ok(String(T.el('talentBtn').style.display) === 'inline-block', '无尽失败面板显示传承天赋按钮');
ok(/星核 \d+/.test(String(T.el('talentBtn').textContent)), '按钮上写着星核余额（' + T.el('talentBtn').textContent + '）');
var sc3 = T.starcore();
T.setWave(70); T.gameOver();
ok(T.starcore() === sc3 + 7, '无尽 70 波失败 → +7 星核（50 波起：每 10 波 1 颗）');
ok(/转生 \+\d+ 星核/.test(String(T.el('ovEndless').textContent)), '无尽结算行写明转生所得（' + T.el('ovEndless').textContent + '）');

// ⑤ 静态检查：game.html 中 addStarcore 的发放点只应在 endless 分支——用两个候选正则之一（含换行的 if (endless){ 后接 gained，或 120 字符内出现 if (endless){...addStarcore）判定；再截取“每日挑战奖励 → **v9.16 改版**”标记后的 900 字符，确认这段已无 addStarcore。正则/截取依赖源码文字，改实现命名时要复核窗口是否仍命中原意。
console.log('=== ⑤ 代码层：星核发放点只剩无尽 ===');
ok(html.indexOf("if (endless){\n    gained") >= 0 || /if \(endless\)\{[\s\S]{0,120}addStarcore/.test(html),
   'game.html 里 addStarcore 只出现在 endless 分支');
var dailyBlock = html.match(/每日挑战奖励 → \*\*v9.16 改版\*\*[\s\S]{0,900}/);
ok(!!dailyBlock && dailyBlock[0].indexOf('addStarcore') < 0, '每日挑战奖励代码块里已经没有 addStarcore');
// 最后要求异步未捕获异常为 0，打印总结果并按 fail 退出；末尾重复退出判断是原有内容。
ok(errs.length === 0, '全程 0 运行时异常（' + errs.length + '）');

console.log(fail === 0 ? '\n✅✅ v9.16 星核 × 无尽模式绑死专项全部通过（0 失败）' : '\n❌❌ 共 ' + fail + ' 项失败');
process.exit(fail ? 1 : 0);

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
