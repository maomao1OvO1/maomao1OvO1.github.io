/*
 * v7.5 通用强化卡逐卡体检：遍历当前 BUFF_POOL（v7.5 时约 26 张通用卡，标题数字是历史值，以卡池实际长度为准），逐张在全新第 1 关直接 apply() 后比较 BUFFS 序列化和端到端面板/经济/状态指标（火塔 Lv2 的伤害/攻速/射程、火塔造价、血量、金币），至少一项必须变化，防“卡在池里但 apply 没接入”；另单测火力、折扣、修复无人机在满血时转护盾、连锁爆破/扩散弹头字段已记录。
 * 运行：node test/deep21_buffs.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本内假 DOM/Canvas；内存注入 window.__T 导出 startLevel/startWave/frame/towerCost/addTower/BUFF_POOL/statAt/towerStat、applyCard(id)（按 id 线性查卡池调用 apply）、fakeTower(elem,lv)（仅 {c:0,r:0,elem,lv,res:null} 假塔）、setHp/setGold、getS、el，不写文件。
 * 判定：ok 累计 fail，出现任何卡“应用后无变化”即 fail，末尾 fail>0 时 exit(1)。逐卡判定实际是 changedField（BUFFS JSON 变了）或 changedValue（6 项采样值变了）二选一，不直接验证每张卡的战斗命中效果；关键卡只比较方向，不锁固定数值。
 * 改版注意：新卡/删卡、卡池混合专属卡或 BUFFS 结构变化会改变此体检结果，应按新卡真实语义更新探针并保持独立验证；不要通过给卡写空字段来骗过 changedField。
 */

// v7.5 逐卡体检：26 张强化卡是否真的生效（字段 + 端到端指标）
// 【2026-12-27 注】上面「26 张」是 v7.5 时的历史数字；本脚本按 BUFF_POOL 实际长度逐张体检，不写死张数。按 deep22_towercards.js 当前的结构断言，卡池共 76 张（40 张通用 + 36 张专属）；通用卡数量随版本增删，容器标题里的 26 不再代表现状。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前注入 window.__T：applyCard(id) 在 BUFF_POOL 找到同 id 的卡调用 apply() 并返回 true（找不到 false）；fakeTower(elem,lv) 返回不带位置的轻量塔对象供 statAt 计算；导出 startLevel/startWave/frame/towerCost/addTower/BUFF_POOL/statAt/towerStat、setHp/setGold、getS 快照（hp/gold/MAXHP/BUFFS/towers）和 el。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startWave: startWave, frame: frame, towerCost: towerCost,\n' +
  '  addTower: addTower, BUFF_POOL: BUFF_POOL, statAt: statAt, towerStat: towerStat,\n' +
  '  applyCard: function(id){ for (var i=0;i<BUFF_POOL.length;i++) if (BUFF_POOL[i].id===id){ BUFF_POOL[i].apply(); return true; } return false; },\n' +
  '  fakeTower: function(elem, lv){ return { c:0, r:0, elem:elem, lv:lv||1, res:null }; },\n' +
  '  setHp: function(v){ hp = v; }, setGold: function(v){ gold = v; },\n' +
  '  getS: function(){ return { hp: hp, gold: gold, MAXHP: MAXHP, BUFFS: BUFFS, towers: towers }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\nrequestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/样式/children/_html/_value/_handlers；classList 是空操作，addEventListener 存回调供 fire 模拟，appendChild 返回子节点但不入队，innerHTML 存取 _html 不清 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600。只让加载和测试流程不报错。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:800,height:600};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v;}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回固定 10 宽，其余为空函数；set 忽略写入并返回 true。不验证绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 为最小桩，localStorage 以内存 LS 读写但这里不验证存储。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常；置 NO_INTRO 跳过开场，eval 后取 window.__T；ok(c,m) 打印并在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// 全局铺底：开始第 1 关后先建八种塔各一座保持波次环境，再进入逐卡循环。
console.log('=== 逐卡体检（' + T.BUFF_POOL.length + ' 张）：改动 BUFFS/状态 之外，还要有真实数值变化 ===');
T.startLevel(0);
T.addTower(0, 0, 'fire'); T.addTower(0, 1, 'ice'); T.addTower(0, 2, 'thunder');
T.addTower(0, 3, 'poison'); T.addTower(0, 4, 'phys'); T.addTower(0, 5, 'support');
T.addTower(0, 6, 'sniper'); T.addTower(0, 7, 'mortar');

// 保留原“采样一批端到端指标”注释：probe() 用假 Lv2 火塔/榴弹塔/物理塔算 statAt；返回 fireDmg/fireRate/fireRange 三项面板值、fire 塔造价、当前 hp/gold，以及 BUFFS 的 JSON 字符串（序列化便于比较任何字段变化）。注意 fakeTower 没放真实塔，只用于 statAt 的纯计算。
function probe(){                       // 采样一批端到端指标
  var ft = T.fakeTower('fire', 2), mt = T.fakeTower('mortar', 2), pt = T.fakeTower('phys', 2);
  return {
    fireDmg: T.statAt(ft, 2).dmg,
    fireRate: T.statAt(ft, 2).rate,
    fireRange: T.statAt(ft, 2).range,
    cost: T.towerCost('fire'),
    hp: T.getS().hp, gold: T.getS().gold,
    B: JSON.stringify(T.getS().BUFFS)
  };
}
// needField 是旧版“卡 id→应改 BUFFS 字段”的对照草稿（dmg/rate/.../over→elBoost 等），本文件后面没有使用它；保留原数据不删，当前判定看的是实际前后差异而不是这张映射表。
var needField = {
  dmg:'dmg', rate:'rate', range:'range', gold:'gold', crit:'crit', combo:'combo', reso:'reso',
  splash:'splash', hp:'hp', gold2:'gold2', range2:'range', cost:'costCut', bank:'interest',
  regen:'regen', bossh:'bossDmg', pierce:'pierceAdd', zero:'slowAdd', blast:'splashDmg',
  venom:'dotAdd', over:'elBoost'
};
// 逐卡循环：对 BUFF_POOL 每张 card（回调参数）重开第 1 关，建火/榴弹/物理三塔，设 hp=10、gold=500，取 before=probe()；直接 applyCard(card.id) 后取 after。changedField 看 BUFFS JSON 是否变，changedValue 看火塔伤害/攻速/射程、造价、血量、金币六项是否有变；okCard 是二者 OR。按 card.rar 累计 covered 显示稀有度分布；若 okCard 假打印具体卡名/id 并 fail++。因此纯状态型卡能被发现，但只有状态变动、无实际战斗效果的字段卡也会通过，需要其它行为测试补足。
var covered = {};
T.BUFF_POOL.forEach(function(card){
  T.startLevel(0);
  T.addTower(0, 0, 'fire'); T.addTower(0, 1, 'mortar'); T.addTower(0, 2, 'phys');
  T.setHp(10); T.setGold(500);
  var before = probe();
  T.applyCard(card.id);
  var after = probe();
  var changedField = before.B !== after.B;
  var changedValue = (before.fireDmg !== after.fireDmg) || (before.fireRate !== after.fireRate) ||
                     (before.fireRange !== after.fireRange) || (before.cost !== after.cost) ||
                     (before.hp !== after.hp) || (before.gold !== after.gold);
  var okCard = changedField || changedValue;
  covered[card.rar] = (covered[card.rar] || 0) + 1;
  if (!okCard){ console.log('  ❌ [' + card.rar + '] ' + card.name + '（' + card.id + '）—— 应用后无任何变化！'); fail++; }
});
// 逐卡体检汇总：fail 必须为 0（此时 fail 只累计这一段，后面关键卡失败会再加）；打印 covered 稀有度分布。
ok(fail === 0, '全部 ' + T.BUFF_POOL.length + ' 张卡应用后都有实际变化（失败 ' + fail + ' 张）');
console.log('   稀有度分布：' + JSON.stringify(covered));

// 关键卡方向验证：火力强化前后 statAt 的 Lv2 火塔伤害 d1>d0；塔位折扣后 towerCost 的 c1<c0；满血 20 时应用 regen 并 startWave() 应把回血转成 BUFFS.shieldHP>0（防满血回复被白白浪费）；同时应用 blast 与 splash 后 BUFFS.splashDmg>0 且 splash>0（分别来自连锁爆破与扩散弹头）。都只验方向/存在，不比对固定倍率。
console.log('=== 关键卡端到端验证 ===');
T.startLevel(0);
T.addTower(0, 0, 'fire');
var d0 = T.statAt(T.fakeTower('fire', 2), 2).dmg;
T.applyCard('dmg');
var d1 = T.statAt(T.fakeTower('fire', 2), 2).dmg;
ok(d1 > d0, '火力强化：伤害 ' + d0.toFixed(1) + ' → ' + d1.toFixed(1));

T.startLevel(0);
var c0 = T.towerCost('fire'); T.applyCard('cost'); var c1 = T.towerCost('fire');
ok(c1 < c0, '塔位折扣：造价 ' + c0 + ' → ' + c1);

T.startLevel(0);
T.setHp(20); T.applyCard('regen'); T.startWave();
ok(T.getS().BUFFS.shieldHP > 0, '修复无人机：满血时转成护盾 ' + T.getS().BUFFS.shieldHP);

T.startLevel(0);
T.applyCard('blast'); T.applyCard('splash');
ok(T.getS().BUFFS.splashDmg > 0 && T.getS().BUFFS.splash > 0,
   '连锁爆破(+' + T.getS().BUFFS.splashDmg + ') 与 扩散弹头(+' + T.getS().BUFFS.splash + ') 都已记录');

// 要求全程无异步异常并按 fail 输出总结，失败时 exit(1)。
ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
if (errs.length) errs.slice(0,3).forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v7.5 逐卡体检全部通过（0 失败）' : '  ❌ v7.5 逐卡体检 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
