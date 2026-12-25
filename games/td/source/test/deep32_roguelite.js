/*
 * v8.7 肉鸽闭环补强专项：① 抽卡工具行（换一批/禁卡/商店三项）：每局起始换一批 3 次、按钮显示剩 3 次，点击扣 1 且三张 id 序列改变，用完后不再变；addDraftTools() 补 1 次并确认波次结算调用；② 每局禁卡 2 次：点「禁一张」进 banMode、点卡片把该 id 记入 bannedIds、扣次数并退出模式，之后 60 次 pickBuffs 不再出它；重开新局清空禁用表与次数；③ 6 种 ARCHETYPES：空手 score0 未成型，堆暴击→暴击流、利息与金币→经济流、九雷塔+攻速→连锁流，面板顶部显示当前倾向与换一批次数；④ 失败也给星核：12 波 0 颗、24 波 ≥1、70 波增量 >5 且结算含“转生 +”；⑤ 结束界面有 retryBtn 并已绑定；全程无异常。
 * 运行：node test/deep32_roguelite.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower/showBuffChoices/pickBuffs/archetypeNow/ARCHETYPES/grantCard/addDraftTools/resetDraftTools/gameOver、getState()（rerollLeft/banLeft/bannedIds/banMode/curPicks）、starcore/addStarcore、setWave/setGold（goldSet）、getTalents、BUFF_POOL、BUFFS_OF、getS（塔/波次/BUFFS/SET_COUNT/lvIndex）与 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。随机抽卡未固定种子，“换出来不同”“60 次不再出”有极小概率偶然误差；起始次数 3、禁卡 2、流派数 6、星核 20/24/70 阈值是按当前设计锁的。
 * 改版注意：抽卡预算/禁卡次数、流派算法、星核按波换算或结束界面按钮 id 改名时要更新测试；不能取消次数耗尽/重开清空检查来掩盖状态泄漏。
 */

// v8.7 专项：肉鸽闭环补强（抽卡可控：换一批/禁卡 ｜ 流派识别 ｜ 失败也给星核 ｜ 快速重开）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前挂 window.__T：导出开局/frame/建塔/抽卡、archetypeNow/ARCHETYPES、grantCard/addDraftTools/resetDraftTools/gameOver，getState 返回抽卡相关变量 rerollLeft/banLeft/bannedIds/banMode/curPicks，starcore/addStarcore 读写星核，setWave/goldSet、getTalents、BUFF_POOL、BUFFS_OF 与 getS 快照（塔/波次/BUFFS/SET_COUNT/lvIndex）、el。可直接驱动抽卡和结算函数做受控测试。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  showBuffChoices: showBuffChoices, pickBuffs: pickBuffs, archetypeNow: archetypeNow, ARCHETYPES: ARCHETYPES,\n' +
  '  grantCard: grantCard, addDraftTools: addDraftTools, resetDraftTools: resetDraftTools, gameOver: gameOver,\n' +
  '  getState: function(){ return { rerollLeft: rerollLeft, banLeft: banLeft, bannedIds: bannedIds, banMode: banMode, curPicks: curPicks }; },\n' +
  '  starcore: starcore, addStarcore: addStarcore, setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); },\n' +
  '  getTalents: function(){ return talents; }, BUFF_POOL: BUFF_POOL, BUFFS_OF: function(){ return BUFFS; },\n' +
  '  getS: function(){ return { towers: towers, wave: wave, BUFFS: BUFFS, SET_COUNT: SET_COUNT, lvIndex: lvIndex }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/_hidden/offsetLeft；classList 是空操作，addEventListener 记录 _handlers 供 fire 派发，appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。用于真实点击抽卡工具、禁卡和游戏结算按钮。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。不验证绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 为最小桩；localStorage 用内存 LS 真实存取字符串，不写磁盘。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.NO_INTRO = true;
// errs 收集未捕获异步异常并打印；置 NO_INTRO 跳过开场，eval 后取 T；ok(c,m) 在 c 假时累计 fail；toolRow() 取 #buffList 最后一个子节点（工具行）返回供找按钮。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
function toolRow(){ var k = T.el('buffList').children; return k[k.length - 1]; }

// ① 换一批：第 1 关补金币建火塔后 getState().rerollLeft 应为 3；showBuffChoices 后底层工具行应有 3 个按钮（换一批/禁卡/商店），第一按钮 _html 匹配 /换一批/ 和 /剩 3 次/。记当前 curPicks 的 id 序列 first，点首按钮后 rerollLeft===2 且新序列 second!==first。再重复“show + 点换一批”两次，次数应归 0；再 show 后记 before，点换一批不得改变 curPicks 序列（耗尽不再换）。调用 addDraftTools() 一次后 rerollLeft 应回 1（每 5 波补充逻辑），且源码包含 addDraftTools();。
console.log('=== ① 抽卡可控：换一批 ===');
T.startLevel(0); T.setGold(99999); T.addTower(0, 0, 'fire');
ok(T.getState().rerollLeft === 3, '每局起始有 3 次「换一批」（实际 ' + T.getState().rerollLeft + '）');
T.showBuffChoices();
var row = toolRow();
ok(row.children.length === 3, '底部工具行 = 换一批 / 禁卡 / 商店（' + row.children.length + ' 个按钮）');
ok(/换一批/.test(String(row.children[0]._html)) && /剩 3 次/.test(String(row.children[0]._html)),
   '「换一批」按钮显示剩余次数（' + String(row.children[0]._html).replace(/<[^>]+>/g, ' ') + '）');
var first = T.getState().curPicks.map(function(c){ return c.id; }).join(',');
row.children[0].fire('click');
var second = T.getState().curPicks.map(function(c){ return c.id; }).join(',');
ok(T.getState().rerollLeft === 2, '换一批消耗 1 次（剩 ' + T.getState().rerollLeft + ' 次）');
ok(second !== first, '换出来的三张与上一批不同（' + first.slice(0, 20) + '… → ' + second.slice(0, 20) + '…）');
T.showBuffChoices();
toolRow().children[0].fire('click');
T.showBuffChoices();
toolRow().children[0].fire('click');
ok(T.getState().rerollLeft === 0, '连续使用后次数归零');
T.showBuffChoices();
var before = T.getState().curPicks.map(function(c){ return c.id; }).join(',');
toolRow().children[0].fire('click');
ok(T.getState().curPicks.map(function(c){ return c.id; }).join(',') === before, '次数用完后不能再换（卡面不变）');
T.addDraftTools();
ok(T.getState().rerollLeft === 1, '每 5 波会补充 1 次「换一批」（=> ' + T.getState().rerollLeft + '）');
ok(html.indexOf('addDraftTools();') >= 0, '波次结算里已接入补充逻辑');

// ② 禁卡：第 1 关补金币建火塔，showBuffChoices 后 banLeft===2；点工具行第二个按钮应进入 banMode===true（标题提示可在 buffTitle 查看）。取当前 curPicks[0] 作 victim，点 buffList.children[0] 后 bannedIds[victim.id]===1、banLeft===1、banMode===false（点了卡就生效并退出禁选）。随后 60 次 pickBuffs(3) 用 seen 统计每张出现次数，victim.id 不得出现；startLevel(0) 开新局后 bannedIds 无该 id、banLeft 回 2、rerollLeft 回 3（新局清空禁用和次数）。
console.log('=== ② 抽卡可控：禁一张（本局不再出现）===');
T.startLevel(0); T.setGold(99999); T.addTower(0, 0, 'fire');
T.showBuffChoices();
ok(T.getState().banLeft === 2, '每局有 2 次禁卡机会');
toolRow().children[1].fire('click');
ok(T.getState().banMode === true, '点「禁一张」进入禁卡模式（标题提示：' + T.el('buffTitle').textContent + '）');
var victim = T.getState().curPicks[0];
T.el('buffList').children[0].fire('click');
ok(T.getState().bannedIds[victim.id] === 1, '点卡片即禁掉「' + victim.name + '」');
ok(T.getState().banLeft === 1 && T.getState().banMode === false, '消耗 1 次并退出禁卡模式（剩 ' + T.getState().banLeft + ' 次）');
var seen = {};
for (var i = 0; i < 60; i++){
  T.pickBuffs(3).forEach(function(c){ seen[c.id] = (seen[c.id] || 0) + 1; });
}
ok(!seen[victim.id], '被禁的卡在之后 60 次抽卡中再也没出现过（' + victim.name + '）');
T.startLevel(0);
ok(!T.getState().bannedIds[victim.id] && T.getState().banLeft === 2 && T.getState().rerollLeft === 3,
   '开新一局：禁用表清空、次数重置（禁卡 ' + T.getState().banLeft + ' / 换一批 ' + T.getState().rerollLeft + '）');

// ③ 流派：ARCHETYPES.length===6；新关卡空手 archetypeNow() 应 score===0 且 name 匹配 /未成型/。保留原脚本无操作的 T.getGold=null 赋值；把 getS().BUFFS.crit 设 0.5 后应识别含“暴击流”；重开关卡把 interest=0.32、gold=1.7 后识别“经济流”；再重开在 (0,0..8) 建 9 座 thunder 塔并 BUFFS.rate=1.8 应识别“连锁流”。每次直接写 BUFFS 是受控特征输入，不是真实抽卡得到。最后第 1 关建火塔 showBuffChoices，buffSub._html 必须同时匹配 /当前倾向/ 与 /换一批/（顶部显示倾向与剩余次数）。
console.log('=== ③ 流派识别：能看出自己在凑什么 ===');
T.startLevel(0);
ok(T.ARCHETYPES.length === 6, '共识别 ' + T.ARCHETYPES.length + ' 种流派（' + T.ARCHETYPES.map(function(a){ return a.name; }).join(' ') + '）');
var a0 = T.archetypeNow();
ok(a0.score === 0 && /未成型/.test(a0.name), '空手开局：提示未成型（' + a0.name + '）');
T.getGold = null;
T.getS().BUFFS.crit = 0.5;                                  /* 堆暴击 */
ok(/暴击流/.test(T.archetypeNow().name), '堆暴击率 → 识别为「' + T.archetypeNow().name + '」（' + T.archetypeNow().hint + '）');
T.startLevel(0); T.setGold(99999);
T.getS().BUFFS.interest = 0.32; T.getS().BUFFS.gold = 1.7;  /* 堆经济 */
ok(/经济流/.test(T.archetypeNow().name), '堆利息与金币 → 识别为「' + T.archetypeNow().name + '」');
T.startLevel(0); T.setGold(99999);
for (var k = 0; k < 9; k++) T.addTower(0, k, 'thunder');     /* 一堆雷塔 */
T.getS().BUFFS.rate = 1.8;
ok(/连锁流/.test(T.archetypeNow().name), '一堆雷塔 + 攻速 → 识别为「' + T.archetypeNow().name + '」');
T.startLevel(0); T.setGold(99999); T.addTower(0, 0, 'fire');
T.showBuffChoices();
ok(/当前倾向/.test(String(T.el('buffSub')._html)) && /换一批/.test(String(T.el('buffSub')._html)),
   '强化卡面板顶部显示「当前倾向 + 剩余次数」');

// ④ 失败星核：先普通开局再用 addStarcore(-starcore()) 清零；无尽第 12 波 gameOver 应仍 0 颗（不足 20 波）；重开无尽第 24 波 gameOver 应 ≥1；记 s1，再第 70 波 gameOver 后星核 s1 至少多 5（每 10 波 1 颗的效率，这里未精确断言 +7）；#ovEndless 文案含 /转生 +/。所有结算用 gameOver 直接触发。
console.log('=== ④ 失败不再白打：星核按波次给 ===');
T.startLevel(0);
T.addStarcore(-T.starcore());                                /* 清零便于计算 */
T.startEndless(); T.setWave(12); T.gameOver();
ok(T.starcore() === 0, '12 波失败：不足 20 波 → 0 星核（' + T.starcore() + '）');
T.startEndless(); T.setWave(24); T.gameOver();
ok(T.starcore() >= 1, '24 波失败 → 给 1 星核（不白打）');
var s1 = T.starcore();
T.startEndless(); T.setWave(70); T.gameOver();
ok(T.starcore() > s1 + 5, '70 波仍是高手效率（每 10 波 1 颗）：' + s1 + ' → ' + T.starcore());
ok(/转生 \+/.test(String(T.el('ovEndless').textContent)), '结束界面显示本局获得的星核（' + T.el('ovEndless').textContent.slice(-24) + '）');

// ⑤ 快速重开入口只做静态源码检查：html 中有 id="retryBtn"，且脚本中含 on('retryBtn' 绑定（不实际点击重开验证）。最后要求无异步异常、按 fail 汇总并决定退出码（>0 为 1）。
console.log('=== ⑤ 快速重开 ===');
ok(html.indexOf('id="retryBtn"') >= 0 && html.indexOf("on('retryBtn'") >= 0, '结束界面有「🔁 立刻重开本关」按钮并已绑定');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.7 肉鸽闭环补强专项全部通过（0 失败）' : '  ❌ v8.7 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
