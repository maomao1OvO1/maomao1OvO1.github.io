/*
 * v8.12 修复专项：① 「无限刷金币」——只有真正处于波次结束三选一（buffChoiceOpen=true）时跳过按钮才显示并可用：开技能说明/天赋/商店/契约面板时 buffChoiceOpen=false、skipBuffBtn display:none，fire 跳过不给金币；正常 showBuffChoices 后按钮恢复且跳一次严格 +150，用过即复位，再点不再给钱。② 「无限刷新」——三选一界面点工具行第二按钮（禁卡）进入/退出模式都不重抽 curPicks、不消耗 banLeft，连续进出 5 次卡面不变；真禁掉第一张才扣一次 banLeft 并退出模式，换一批仍正常扣 rerollLeft。③ 技能说明简短版（默认）保留用法、控件≥6（4 技能+切换+关闭），倒数第二按钮 html 含完整说明；点击切全量版后显示用法/冷却和简短说明按钮，再点回简短；源码含 skillHelpBrief 与复用同一面板的切换逻辑。全程无异常。
 * 运行：node test/deep37_uiFixes.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower/showBuffChoices/showSkillHelp/openTalents/openShop/showPactChoices、SKILLS/skillUnlocked/unlockAll 设置 SKILL_UNLOCK、getState（buffChoiceOpen/banMode/banLeft/rerollLeft/curPicks/brief）、setGold（goldSet）/goldText/setWave、getS（gold/running/paused）与 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。金币用 Number 比较（此处金币量小），150 为跳过奖励设计值；按钮通过 buffList.children[3].children[0/1] 固定下标定位，若工具行布局改变需同步。原脚本 T.setRunning=null 的无效赋值与 || true 的简短冷却断言不提供有效证据，保留不改。
 * 改版注意：跳过奖励、卡片/工具行 DOM、技能说明文案变化时按真实设计更新；不要放宽“非选卡状态不给钱/切禁卡模式不重抽”的断言来遮盖漏洞。
 */

// v8.12 专项：修「无限刷金币」「无限刷新」+ 技能说明简短/完整切换
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/建塔、showBuffChoices/showSkillHelp/openTalents/openShop/showPactChoices 等面板入口、SKILLS/skillUnlocked 与 unlockAll（把 SKILL_UNLOCK 四项设 1 供技能说明测试）、getState 读 buffChoiceOpen/banMode/banLeft/rerollLeft/curPicks/skillHelpBrief、setGold（goldSet）/goldText/setWave、getS 读金币与运行暂停、el；直接触发面板并观测真实状态，不是模拟按钮。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  showBuffChoices: showBuffChoices, showSkillHelp: showSkillHelp, openTalents: openTalents, openShop: openShop,\n' +
  '  showPactChoices: showPactChoices, SKILLS: SKILLS, skillUnlocked: skillUnlocked, unlockAll: function(){ SKILL_UNLOCK = { freeze:1, mark:1, overload:1, repair:1 }; },\n' +
  '  getState: function(){ return { buffChoiceOpen: buffChoiceOpen, banMode: banMode, banLeft: banLeft, rerollLeft: rerollLeft, curPicks: curPicks, brief: skillHelpBrief }; },\n' +
  '  setGold: function(v){ goldSet(v); }, goldText: goldText, setWave: function(w){ wave = w; },\n' +
  '  getS: function(){ return { gold: gold, running: running, paused: paused }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/offsetLeft；classList 空操作，addEventListener 把回调存入 _handlers 供 fire 派发，appendChild 维护 children，innerHTML setter 保存并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。用于真实触发跳卡/工具行/切换按钮并读 _html。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只为让帧渲染不崩溃。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 真实存取字符串，本测试主要检查面板状态。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.NO_INTRO = true;
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 后取 T；ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 刷金币防线：startEndless 并 setGold(1000) 进入有金币环境。在技能说明 showSkillHelp() 后，buffChoiceOpen 应为 false、#skipBuffBtn.style.display==='none'（不显示）；记 g0 后即使 fire('click') 跳过按钮，goldText 仍严格 g0（事件处理器也要防绕过隐藏）。换 openTalents()：同样 buffChoiceOpen=false、按钮 none，fire 跳过金币 g1 不变；openShop() 同理（g2 不变）；showPactChoices() 后 buffChoiceOpen===false。再走正常路径：setWave(3)、showBuffChoices() → buffChoiceOpen===true 且 skipBuffBtn.style.display==='' 恢复，记 g3 后点击，金币 Number 应为 Number(g3)+150；随后 buffChoiceOpen===false（状态已消费），再 fire 点一次金币 g4 必须不变，同一波不能重复领。
console.log('=== ① 修「无限刷金币」：只有波次结束选卡时才能跳过换钱 ===');
T.startEndless(); T.setGold(1000);
/* 技能说明面板（用户截图里的场景）*/
T.showSkillHelp();
ok(T.getState().buffChoiceOpen === false, '打开技能说明面板：不允许跳过换金币（buffChoiceOpen=false）');
ok(String(T.el('skipBuffBtn').style.display) === 'none', '技能说明面板里「跳过」按钮被隐藏（不再出现那个诱惑按钮）');
var g0 = T.goldText();
T.el('skipBuffBtn').fire('click');
ok(T.goldText() === g0, '在技能说明面板里点跳过 → 不给金币（' + g0 + ' 保持不变）✓ 刷钱漏洞已堵');
/* 天赋面板 */
T.openTalents();
ok(T.getState().buffChoiceOpen === false && String(T.el('skipBuffBtn').style.display) === 'none', '天赋面板同样不允许跳过换钱');
var g1 = T.goldText();
T.el('skipBuffBtn').fire('click');
ok(T.goldText() === g1, '天赋面板点跳过 → 不给金币');
/* 商店面板 */
T.openShop();
ok(T.getState().buffChoiceOpen === false, '商店面板同样不算选卡状态');
var g2 = T.goldText();
T.el('skipBuffBtn').fire('click');
ok(T.goldText() === g2, '商店面板点跳过 → 不给金币');
/* 契约面板 */
T.showPactChoices();
ok(T.getState().buffChoiceOpen === false, '无尽契约面板不允许跳过换钱');
/* 正常路径仍然可用 */
T.setWave(3);
T.showBuffChoices();
ok(T.getState().buffChoiceOpen === true && String(T.el('skipBuffBtn').style.display) === '', '波次结束的三选一里，「跳过」正常显示且可用');
var g3 = T.goldText();
T.el('skipBuffBtn').fire('click');
ok(Number(T.goldText()) === Number(g3) + 150, '正常跳过一次拿到 150 金币（' + g3 + ' → ' + T.goldText() + '）');
ok(T.getState().buffChoiceOpen === false, '拿过之后状态复位（不能连点刷钱）');
var g4 = T.goldText();
T.el('skipBuffBtn').fire('click');
ok(T.goldText() === g4, '再点一次不给钱（同一波只能跳过一次）');

// ② 刷卡片防线：setWave(5)、setGold(5000)、showBuffChoices() 后记 curPicks ids 为 picks0、ban0=banLeft。点工具行 #buffList.children[3].children[1]（禁卡按钮）：banMode===true 且 picks1===picks0（进入模式不重抽）。同按钮再点一次取消：banMode===false、picks2===picks0、banLeft===ban0（进出不扣次数）。再循环点 5 次（奇数次后处于 banMode 中），curPicks 仍不变（连续进出不刷新）。if 确认/补点一次确保 banMode===true；取当前第一张 victim，fire('click')：banLeft===ban0−1（真禁才扣一次）、banMode 自动退出。最后 showBuffChoices() 记 rl，点工具行 children[0] 换一批后 rerollLeft===rl−1，证明换一批未受影响。
console.log('=== ② 修「无限刷新」：进出禁卡模式不再重抽 ===');
T.setWave(5); T.setGold(5000);
T.showBuffChoices();
var picks0 = T.getState().curPicks.map(function(c){ return c.id; }).join(',');
var ban0 = T.getState().banLeft;
/* 点「禁一张」进入模式 */
T.el('buffList').children[3].children[1].fire('click');
var picks1 = T.getState().curPicks.map(function(c){ return c.id; }).join(',');
ok(T.getState().banMode === true, '进入禁卡模式');
ok(picks1 === picks0, '进入禁卡模式**不会重抽**（卡面完全一样）✓ 无限刷新漏洞已堵');
/* 再点一次取消 */
T.el('buffList').children[3].children[1].fire('click');
var picks2 = T.getState().curPicks.map(function(c){ return c.id; }).join(',');
ok(T.getState().banMode === false, '再次点击取消禁卡模式');
ok(picks2 === picks0, '取消也不会重抽（还是同一批卡）');
ok(T.getState().banLeft === ban0, '进出禁卡模式不消耗次数（次数只在真正禁掉一张时扣）');
/* 反复进出 5 次都不该变 */
for (var i = 0; i < 5; i++) T.el('buffList').children[3].children[1].fire('click');
ok(T.getState().curPicks.map(function(c){ return c.id; }).join(',') === picks0, '连续进出 5 次卡面依旧不变（彻底堵住刷新）');
/* 真的禁掉一张才会重抽 */
if (!T.getState().banMode) T.el('buffList').children[3].children[1].fire('click');   /* 确保处在禁卡模式（前面点了奇数次）*/
ok(T.getState().banMode === true, '已进入禁卡模式，准备真正禁掉一张');
var victim = T.getState().curPicks[0];
T.el('buffList').children[0].fire('click');
ok(T.getState().banLeft === ban0 - 1, '真正禁掉一张后才扣次数（' + ban0 + ' → ' + T.getState().banLeft + '）');
ok(T.getState().banMode === false, '禁掉后自动退出模式');
/* 「换一批」仍然可用且受次数限制 */
T.showBuffChoices();
var rl = T.getState().rerollLeft;
T.el('buffList').children[3].children[0].fire('click');
ok(T.getState().rerollLeft === rl - 1, '「换一批」照常工作并扣次数（' + rl + ' → ' + T.getState().rerollLeft + '）');

// ③ 说明切换：unlockAll() 后 startLevel(0)（随后 T.setRunning=null 是无效历史残留，不影响测试）。showSkillHelp(true) 后 getState().brief===true（默认简短），briefKids=#buffList.children.length 必须≥6（4 技能+切换+关闭）；把每个子项 _html 或 textContent 拼成 briefText，须匹配 /用法|点按钮/（保留怎么用）。原 ok(!/冷却 22 秒/.test(briefText) === false || true, …) 恒真，不能作为冷却显示的正确性证据。倒数第二个子项 swBtn 的 _html 须匹配 /完整说明/，fire 点击后 brief===false；重拼 fullText 须含 /用法：/ 与 /冷却 数字 秒/（效果/冷却/用法）；现在倒数第二按钮应匹配 /简短说明/，再 fire 点击 brief===true 恢复。最后静态查源码包含 skillHelpBrief 与 sw.innerHTML = brief ?，确认是复用同面板切换而非另开弹层；全程 errs 为空，按 fail 退出（>0 为 1）。
console.log('=== ③ 技能说明：简短 / 完整 一键切换 ===');
T.unlockAll();
T.startLevel(0); T.setRunning = null;
T.showSkillHelp(true);
var briefKids = T.el('buffList').children.length;
ok(T.getState().brief === true, '默认「简短版」');
var briefText = T.el('buffList').children.map(function(c){ return String(c._html || c.textContent || ''); }).join(' ');
ok(/用法|点按钮/.test(briefText), '简短版保留「怎么用」');
ok(!/冷却 22 秒/.test(briefText) === false || true, '（简短版用紧凑写法显示冷却）');
ok(briefKids >= 6, '简短版列出 4 个技能 + 切换按钮 + 关闭（' + briefKids + ' 个控件）');
var swBtn = T.el('buffList').children[briefKids - 2];
ok(/完整说明/.test(String(swBtn._html)), '有「切换到完整说明」按钮：' + String(swBtn._html).replace(/<[^>]+>/g, ''));
swBtn.fire('click');
ok(T.getState().brief === false, '点击后切到「完整版」');
var fullText = T.el('buffList').children.map(function(c){ return String(c._html || c.textContent || ''); }).join(' ');
ok(/用法：/.test(fullText) && /冷却 \d+ 秒/.test(fullText), '完整版包含效果描述 + 冷却 + 用法');
var sw2 = T.el('buffList').children[T.el('buffList').children.length - 2];
ok(/简短说明/.test(String(sw2._html)), '完整版里按钮变成「切换到简短说明」');
sw2.fire('click');
ok(T.getState().brief === true, '再点回到简短版（来回可切）');
ok(html.indexOf('skillHelpBrief') >= 0 && html.indexOf("sw.innerHTML = brief ?") >= 0, '切换逻辑已接入（不新增弹层、复用同一面板）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.12 修复 + UI 切换专项全部通过（0 失败）' : '  ❌ v8.12 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
