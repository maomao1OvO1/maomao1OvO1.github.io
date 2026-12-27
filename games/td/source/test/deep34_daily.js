/*
 * v8.9 每日挑战专项（按 v9.16 改版断言）：① todaySeed 是本地日期数字 YYYYMMDD，buildDailyMods 对同种子生成完全相同天气/血量/金币/关卡修正，天气在 WEATHER_KEYS 中，hp∈[1,1.4]、gold∈[1,1.45]、lv 在 LEVELS 范围内，dailyDesc 包含天气锁定/敌人血量描述；8 个历史日期至少 4 种组合。② startDaily 后 isDaily=true、dailyWeatherLock 等于今日天气、PACT.hp/gold 误差 <1e-9、lvIndex 正确、第 1 波天气仍锁定、顶栏含“每日挑战”。③ 通关不再发星核，首次给 dailyBonus≥300 下一局开局金币，记录 prog.daily=日期种子且 dailyDoneToday=true，同日再打不重复累加、不重复发星核、提示已领过。④ 回普通关清天气锁且 isDaily=false、契约回 1、首波天气 none。⑤ 选关显示每日挑战节点/名称与 #种子号；全程无异常。
 * 运行：node test/deep34_daily.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startDaily/frame/levelClear/todaySeed/buildDailyMods/dailyDesc/dailyDoneToday、WEATHERS/WEATHER_KEYS/LEVELS、starcore/addStarcore、showLevels/startWave/setWave/setHp、天气锁读取 getWeather/getWLock、getIsDaily、getProg、getS（PACT/MAXHP/hp/wave/lvIndex/BUFFS）、el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。日期相关断言依赖运行机器本地时区/当天日期，跨零点或改系统时间可能波动；数值范围按当前设计，通关直接 setHp(18)+levelClear 而非战斗。
 * 改版注意：每日奖励改回星核/换公式、修正在意精确范围、入口 DOM 变化时按新策划同步；不要放宽“不重复发”或“普通关不污染”断言。
 */

// v8.9 专项：每日挑战（固定种子 / 固定天气 + 修正 / 通关给星核 / 不污染普通局）
// 【2026-12-27 注】上面旧标题里的「通关给星核」已过时：v9.16 起每日挑战通关不再给星核，而是首次发放下一局开局金币 dailyBonus（≥300）并记录 prog.daily；星核只从无尽模式按波次获得。现行断言见文件头「按 v9.16 改版断言」与第 ③ 段，旧标题保留不改。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出普通/每日入口、frame/levelClear、种子与修正生成 todaySeed/buildDailyMods、描述 dailyDesc、是否已领 dailyDoneToday、天气表与 LEVELS、星核读写、showLevels/startWave、setWave/setHp 写状态、getWeather/getWLock/getIsDaily/getProg、getS 快照（PACT/MAXHP/hp/wave/lvIndex/BUFFS）与 el；用真实每日函数做只读校验与受控开局。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startDaily: startDaily, frame: frame, levelClear: levelClear,\n' +
  '  todaySeed: todaySeed, buildDailyMods: buildDailyMods, dailyDesc: dailyDesc, dailyDoneToday: dailyDoneToday,\n' +
  '  WEATHERS: WEATHERS, WEATHER_KEYS: WEATHER_KEYS, LEVELS: LEVELS, starcore: starcore, addStarcore: addStarcore,\n' +
  '  showLevels: showLevels, startWave: startWave, setWave: function(w){ wave = w; }, setHp: function(v){ hp = v; },\n' +
  '  getWeather: function(){ return weather; }, getWLock: function(){ return dailyWeatherLock; },\n' +
  '  getIsDaily: function(){ return isDaily; }, getProg: function(){ return prog; },\n' +
  '  getS: function(){ return { PACT: PACT, MAXHP: MAXHP, hp: hp, wave: wave, lvIndex: lvIndex, BUFFS: BUFFS }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/_hidden/offsetLeft；classList 空操作，addEventListener 存 _handlers 供 fire，appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。用于选关动态节点与顶栏/结算文本检查。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只防绘制抛错。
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
// errs 收集未捕获异步异常并打印；置 NO_INTRO 跳过开场，eval 后取 T；ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 种子与规则：todaySeed() 应等于 new Date() 按本地 getFullYear×10000+(getMonth+1)×100+getDate 拼出的数字。同 seed 两次 buildDailyMods 的 weather/hp/gold/lv 完全相同；天气键在 WEATHER_KEYS；hp 在 [1,1.4]、gold 在 [1,1.45]、lv 是 0..LEVELS.length−1 的有效索引；dailyDesc(m1) 须含 /天气锁定/ 与 /敌人血量/。另对 20260913–20260920 八个固定日期计算 mods，用 weather+'/'+hp.toFixed(2) 去重，至少 4 种组合，说明不是每天都一样（有被当前算法命中的可能）。
console.log('=== ① 种子与挑战规则：同一天完全一致 ===');
var seed = T.todaySeed();
var d = new Date();
var expect = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
ok(seed === expect, '今日种子 = 日期数字 #' + seed + '（同一天所有玩家一致）');
var m1 = T.buildDailyMods(seed), m2 = T.buildDailyMods(seed);
ok(m1.weather === m2.weather && m1.hp === m2.hp && m1.gold === m2.gold && m1.lv === m2.lv,
   '同种子生成的规则完全一致（可复现、可分享）');
ok(T.WEATHER_KEYS.indexOf(m1.weather) >= 0, '天气锁定为 ' + T.WEATHERS[m1.weather].icon + ' ' + T.WEATHERS[m1.weather].name);
ok(m1.hp >= 1 && m1.hp <= 1.4, '敌人血量修正 ×' + m1.hp.toFixed(2));
ok(m1.gold >= 1 && m1.gold <= 1.45, '金币修正 ×' + m1.gold.toFixed(2) + '（给点补偿）');
ok(m1.lv >= 0 && m1.lv < T.LEVELS.length, '挑战关卡：第 ' + (m1.lv + 1) + ' 关 ' + T.LEVELS[m1.lv].name);
ok(/天气锁定/.test(T.dailyDesc(m1)) && /敌人血量/.test(T.dailyDesc(m1)), '一段话描述规则：' + T.dailyDesc(m1));
/* 不同日期会得到不同组合（抽样验证，不是每天都一样） */
var variants = {};
[20260913, 20260914, 20260915, 20260916, 20260917, 20260918, 20260919, 20260920].forEach(function(sd){
  var mm = T.buildDailyMods(sd); variants[mm.weather + '/' + mm.hp.toFixed(2)] = 1;
});
ok(Object.keys(variants).length >= 4, '不同日期组合不同（8 天里出现 ' + Object.keys(variants).length + ' 种规则）');

// ② 进入挑战：T.startDaily() 后 isDaily===true，天气锁 getWLock()===m1.weather；PACT.hp 与 m1.hp、PACT.gold 与 m1.gold 的绝对差均 <1e-9（实际套用了当日修正）；开局 lvIndex===m1.lv。把 wave 设 1 并 startWave() 后当前天气仍等于 m1.weather（挑战强制锁天气，不按普通第 1 波平稳），顶栏 #lvName 文案含“每日挑战”。
console.log('=== ② 进入挑战：规则真的套上了 ===');
T.startDaily();
var st = T.getS();
ok(T.getIsDaily() === true, '已进入每日挑战状态');
ok(T.getWLock() === m1.weather, '天气被锁定为 ' + T.WEATHERS[m1.weather].name + '（普通局不受影响）');
ok(Math.abs(st.PACT.hp - m1.hp) < 1e-9, '敌方血量修正已生效（PACT.hp=' + st.PACT.hp.toFixed(2) + '）');
ok(Math.abs(st.PACT.gold - m1.gold) < 1e-9, '金币修正已生效（PACT.gold=' + st.PACT.gold.toFixed(2) + '）');
ok(st.lvIndex === m1.lv, '开的正是种子指定的关卡（第 ' + (st.lvIndex + 1) + ' 关）');
T.setWave(1); T.startWave();
ok(T.getWeather() === m1.weather, '第 1 波天气就被锁定成挑战天气（普通局这里是「平稳」）');
ok(/每日挑战/.test(String(T.el('lvName').textContent)), '顶栏显示挑战标识（' + T.el('lvName').textContent + '）');

// ③ 奖励（v9.16）：先把 prog.daily 置 null、dailyBonus=0 模拟今日未领；记星核 sc0，setHp(18) 后直接 levelClear() 通关。星核仍严格 sc0（不再给星核）；首次 dailyBonus>=300（剩余血量 18 换算，只验下限）；prog.daily 应等于 String(seed)、dailyDoneToday() 为 true。day 星核 sc1 后再次 startDaily()（开局会发放上次奖励并清零 dailyBonus），setHp(20) 再 levelClear()：星核仍 sc1、dailyBonus===0（已领过不累加），#clearNewRec 文案须含“已领过奖励”。
console.log('=== ③ 通关奖励：当天首次给「下一局开局金币」，之后不重复（v9.16：星核不再从这里出）===');
T.getProg().daily = null; T.getProg().dailyBonus = 0;
var sc0 = T.starcore();
T.setHp(18);
T.levelClear();
ok(T.starcore() === sc0, '★ v9.16：每日挑战通关**不再给星核**（星核只从无尽模式来）');
var db = T.getProg().dailyBonus;
ok(db >= 300, '首次通关给「下一局开局金币」（剩余 18 血 → +' + db + '）');
ok(T.getProg().daily === String(seed), '记录「今天已领奖」（prog.daily=' + T.getProg().daily + '）');
ok(T.dailyDoneToday() === true, 'dailyDoneToday() = true');
var sc1 = T.starcore();
T.startDaily();                       /* 真实场景：再打一次是重新进入挑战（上一局的奖励金币会在开局发放并清零） */
T.setHp(20);
T.levelClear();
ok(T.starcore() === sc1, '同一天再打不给星核（星核只从无尽来）');
ok(T.getProg().dailyBonus === 0, '同一天再打不再累加奖励（今天已领过 → 不再给）');
ok(/已领过奖励/.test(String(T.el('clearNewRec').textContent)), '界面提示已领过（' + T.el('clearNewRec').textContent + '）');

// ④ 普通隔离：先 startDaily() 确认天气锁生效，再 startLevel(0) 后 getWLock() 应为 null、isDaily===false；PACT.hp/gold 都应回到 1（误差 <1e-9）；普通第 1 波 setWave(1)+startWave() 后 getWeather() 必须是 'none'（平稳），防挑战修正/天气残留。
console.log('=== ④ 不污染普通关卡 ===');
T.startDaily();
ok(T.getWLock() === m1.weather, '挑战中天气锁定生效');
T.startLevel(0);
ok(T.getWLock() === null && T.getIsDaily() === false, '开始普通关卡：挑战残留被清空（天气锁解除、状态复位）');
var st2 = T.getS();
ok(Math.abs(st2.PACT.hp - 1) < 1e-9 && Math.abs(st2.PACT.gold - 1) < 1e-9, '普通关卡契约倍率回到默认（hp=' + st2.PACT.hp + ' / gold=' + st2.PACT.gold + '）');
T.setWave(1); T.startWave();
ok(T.getWeather() === 'none', '普通关卡第 1 波仍是「平稳」天气');

// ⑤ 入口节点：showLevels() 后从 #lvList.children 筛出含至少 4 子节点的节点，再遍历找到首子 children[0].id==='dailyBtn' 的 dailyNode；必须存在、其 children[2].textContent 匹配 /每日挑战/、children[3].textContent 匹配 /#数字/（显示今日种子编号）。最后要求全程无未捕获异步异常，汇总 fail 并在 >0 时 exit(1)。
console.log('=== ⑤ 入口节点 ===');
T.showLevels();
var nodes = T.el('lvList').children.filter(function(c){ return c.children && c.children.length >= 4; });
var dailyNode = null;
nodes.forEach(function(n){ if (n.children[0] && n.children[0].id === 'dailyBtn') dailyNode = n; });
ok(!!dailyNode, '关卡地图上有「每日挑战」节点（共 ' + nodes.length + ' 个节点）');
ok(/每日挑战/.test(String(dailyNode.children[2].textContent)), '节点名称：' + dailyNode.children[2].textContent);
ok(/#\d+/.test(String(dailyNode.children[3].textContent)), '节点显示今日种子编号：' + dailyNode.children[3].textContent);

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.9 每日挑战专项全部通过（0 失败）' : '  ❌ v8.9 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
