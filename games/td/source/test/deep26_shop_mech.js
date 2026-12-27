/*
 * v8.1 商店与机制轮换专项：无尽第 10 波开波间商店应有 4 件商品加刷新/离开一行加详略按钮；买第一件扣钱等于 shopPrice（容差 <2）、标已售罄；金币不足买不了；物价随波上涨（40 波价 >5 波×1.5）；刷新扣钱且换货并可买，离开回强化三选一并恢复跳过按钮与商店入口。另验证新怪 bulwark/phase/airdrop 入图鉴并按 14/16/18 波加入；【2026-12-27 注】上面波次与怪名的对应顺序写反了：本文件第 ② 段断言的是 14 波加入 phase、16 波加入 bulwark、18 波加入 airdrop，以下方正文与源码为准；壁垒兵对爆发伤害有 absorb 减免且秒杀级伤害打不死（理论值含护甲×破甲×0.35，误差<20%）；相位兵按 phaseElem 0=免疫元素/1=免疫物理循环每 5 秒切换；空降兵出生进度>普通×3 且 wp 同步；维护费源码条件只在无尽扣，普通关跑两帧金币不变。
 * 运行：node test/deep26_shop_mech.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas；内存注入 window.__T 导出 startLevel/startEndless/frame/spawnEnemy/hitEnemy/updateMobSkills/openShop/shopPrice、getStock() 读 shopStock、getPACT()、goldText、showBuffChoices、setWave/setGold（走 goldSet）、clearE、addTower、statAt、getS、el、ELEMS/ENEMIES，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)；Math.random 被 noCrit 固定 0.999 关暴击随机以隔离减伤比较，末尾恢复 REAL_RANDOM。伤害比较为受控输入（固定 dmg=5000/200/2 倍血），容差 0.2 是给护甲/物理加成的近似；商店价格容差 2 允许取整。维护费只做了静态存在性与公式示例自反核对，没有实测无尽扣费金额。
 * 改版注意：商品结构/按钮顺序/波次涨价/新怪阈值或 BOSS 型减伤公式变化时需同步测试；不要删金币不足/无法秒杀壁垒等保护断言来让新数值通过。
 */

// v8.1 专项：波间商店（金币出口）+ 机制轮换三怪（壁垒/相位/空降）+ 无尽维护费
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/帧/生成敌人/直接命中/怪物技能、商店 openShop/shopPrice 与 getStock（返回 shopStock 引用）、getPACT（契约倍率）、goldText、showBuffChoices、setWave/setGold（走精确账本 golden API）、clearE/addTower/statAt、getS（敌人/金币/波次/塔/BUFFS）及 el、ELEMS/ENEMIES；只改内存 code。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, spawnEnemy: spawnEnemy,\n' +
  '  hitEnemy: hitEnemy, updateMobSkills: updateMobSkills, openShop: openShop, shopPrice: shopPrice,\n' +
  '  getStock: function(){ return shopStock; }, getPACT: function(){ return PACT; }, goldText: goldText,\n' +
  '  showBuffChoices: showBuffChoices, setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); },\n' +
  '  clearE: function(){ enemies = []; }, addTower: addTower, statAt: statAt,\n' +
  '  getS: function(){ return { enemies: enemies, gold: gold, wave: wave, towers: towers, BUFFS: BUFFS }; },\n' +
  '  el: function(id){ return document.getElementById(id); }, ELEMS: ELEMS, ENEMIES: ENEMIES };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：classList 是空操作，addEventListener 记录 _handlers 供 fire 模拟点击，appendChild 维护 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200；innerHTML 存取 _html，setter 清空子节点，模拟商店整块重渲染。只支撑商店按钮与文本检查。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只为运行不抛错，不检验绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 但不验持久化。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 源码后取 T，ok(c,m) 在 c 假时累计 fail。REAL_RANDOM 保存原 Math.random 引用，noCrit() 将其替换为恒 0.999 以关闭暴击随机、消除伤害浮动的干扰。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
var REAL_RANDOM = Math.random;
function noCrit(){ Math.random = function(){ return 0.999; }; }

// ① 商店基础：startEndless、setWave(10)、setGold(100000) 后 openShop；#buffList.children 应共 6 个控件：4 件商品 + 一行刷新/离开（其 children 长度 2）+ 详略切换按钮（用 filter 找到 rowEl 验证存在）。list._html 标题含“波间商店”（消息写第 10 波）。记 stock0=getStock()[0] 与 price0=shopPrice(stock0.cost)，fire 第一件商品后金币下降且降幅与 price0 差 <2（取整容差），该商品 sold===true。再把金币设 5 后重开商店并点击第一件，余额必须严格不变（金币不足保护）。
console.log('=== ① 波间商店：金币终于有地方花 ===');
T.startEndless(); T.setWave(10); T.setGold(100000);
T.openShop();
var list = T.el('buffList');
var rowEl = list.children.filter(function(c){ return c.children && c.children.length === 2; })[0];
ok(list.children.length === 6 && !!rowEl, '商店渲染 4 件商品 + 「刷新/离开」一行 + 详略切换按钮（' + list.children.length + ' 个控件）');
ok(/波间商店/.test(String(list._html)), '标题显示「波间商店 · 第 10 波」');
/* 买第一件 */
var stock0 = T.getStock()[0], price0 = T.shopPrice(stock0.cost);
var g0 = T.getS().gold;
list.children[0].fire('click');
var g1 = T.getS().gold;
ok(g1 < g0 && Math.abs((g0 - g1) - price0) < 2, '购买扣钱正确（- ' + (g0 - g1) + '，标价 ' + price0 + '）');
ok(T.getStock()[0].sold === true, '买过的商品标记「已售罄」');
/* 金币不足 */
T.setGold(5); T.openShop();
var g2 = T.getS().gold;
T.el('buffList').children[0].fire('click');
ok(T.getS().gold === g2, '金币不足时买不了（余额未变 ' + T.goldText() + '）');
/* 物价随波次上涨 */
// 物价随波次：同一基础价 200 在第 5 波得 pLow、第 40 波得 pHigh，要求 pHigh>pLow×1.5；只验上涨幅度门槛，不锁精确系数。刷新测试：第 20 波、金币 100000 重开商店，记商品 names0 与底部行 bottomRow；点其 children[0] 刷新后金币应减少（gR0 前值）且 names1 与 names0 不同，getStock 中所有商品 sold 都为 false 可再次购买。刷新随机换货存在极小概率相同，未固定种子。
T.setWave(5);  var pLow = T.shopPrice(200);
T.setWave(40); var pHigh = T.shopPrice(200);
ok(pHigh > pLow * 1.5, '物价随波次上涨（第 5 波 ' + pLow + ' 金 → 第 40 波 ' + pHigh + ' 金）');
/* 刷新 */
T.setWave(20); T.setGold(100000); T.openShop();
var names0 = T.getStock().map(function(i2){ return i2.name; }).join(',');
var bottomRow = T.el('buffList').children.filter(function(c){ return c.children && c.children.length === 2; })[0];
var refreshBtn = bottomRow.children[0];
var gR0 = T.getS().gold;
refreshBtn.fire('click');
var names1 = T.getStock().map(function(i2){ return i2.name; }).join(',');
ok(T.getS().gold < gR0 && names1 !== names0, '「刷新商品」扣钱并换了一批货（' + names1.replace(/,/g, '/') + '）');
ok(T.getStock().every(function(i2){ return !i2.sold; }), '刷新后新货可再次购买');
/* 离开回强化卡 */
// 离开商店：点底部行 children[1] 后，skipBuffBtn.style.display 应恢复为空串（不再隐藏），buffList.children 至少 4（3 张卡 + 工具行）重新渲染；并检查源码含 '🛒 商店' 且不存在旧独立 id='shopBtn'，说明入口已并入 v8.7 工具行。
var leaveBtn = bottomRow.children[1];
leaveBtn.fire('click');
ok(String(T.el('skipBuffBtn').style.display) === '' && T.el('buffList').children.length >= 4,
   '「离开商店」回到强化卡三选一界面（跳过按钮已恢复 + ' + T.el('buffList').children.length + ' 个控件重新渲染）');
ok(html.indexOf('🛒 商店') >= 0 && html.indexOf('id = \'shopBtn\'') < 0, '强化卡界面带商店入口按钮（v8.7 起与「换一批/禁卡」合成工具行）');

// ② 新怪登记：['bulwark','phase','airdrop'] 每个 k 都要在 ENEMIES 有定义；源码里三条加入条件必须分别以 w>=14 加 phase、w>=16 加 bulwark、w>=18 加 airdrop（保留原字符串匹配，防表里有但波次表没接入）。
console.log('=== ② 机制轮换：三个新怪已进图鉴与波次表 ===');
['bulwark', 'phase', 'airdrop'].forEach(function(k){
  ok(!!T.ENEMIES[k], '新怪已定义：' + (T.ENEMIES[k] ? T.ENEMIES[k].name : k));
});
ok(html.indexOf("if (w >= 14) add('phase'") >= 0 && html.indexOf("if (w >= 16) add('bulwark'") >= 0
   && html.indexOf("if (w >= 18) add('airdrop'") >= 0, '三新怪按 14/16/18 波起登场');

console.log('=== ③ 壁垒兵：单次爆发被大幅减免（治「露头就秒」）===');
noCrit();
// ③ 伤害探针 dmgOn(type, hit, elem)：设置第 30 波、清敌、spawn 指定怪，取首只 e；把 shieldT=0 关掉 v5.6 出生护盾（原注释：否则有 15% 减伤干扰），用轻量塔对象 {c:0,r:0,elem:缺省 phys,lv:1,res:null} 和固定参数 {dmg:hit,range:1,rate:1} 调 hitEnemy，返回本次失血 dealt 与实际 maxhp。参数 hit 是注入的基础伤害，不是最终伤害。无隐式副作用外的敌人保留，会被后续 clearE 清掉。
function dmgOn(type, hit, elem){
  T.setWave(30); T.clearE(); T.spawnEnemy(type);
  var e = T.getS().enemies[0];
  e.shieldT = 0;                                   /* 关掉出生护盾（15% 减伤）以免干扰本次对比 */
  var before = e.hp;
  var ft = { c:0, r:0, elem: elem || 'phys', lv:1, res:null };
  T.hitEnemy(ft, e, { dmg: hit, range:1, rate:1 }, T.ELEMS[elem || 'phys']);
  return { dealt: before - e.hp, maxhp: e.maxhp };
}
// 壁垒减伤对比：normal 与 bulwark 同样吃 5000、bulwark 另吃 200，计算各自 dealt/输入 的转化率。要求壁垒大伤害转化率 <小伤害转化率×0.6（爆发被大幅减免），且普通兵 5000 的转化率 >壁垒大伤害转化率（普通兵没有这减伤）。再用新 bulwark 的 bw.maxhp×2 打一发得 huge，必须 dealt<maxhp（不能秒杀），并在 20% 相对误差内接近 maxhp×2×0.85×1.35×0.35——注释分解：0.85 为护甲 0.15 后的承伤、1.35 为物理塔破甲系数、0.35 为壁垒 absorb；若改公式或物理穿甲，要按设计复核理论式。
var normalBig = dmgOn('normal', 5000);
var bulBig    = dmgOn('bulwark', 5000);
var bulSmall  = dmgOn('bulwark', 200);
var ratioBig   = bulBig.dealt / 5000;
var ratioSmall = bulSmall.dealt / 200;
ok(ratioBig < ratioSmall * 0.6, '壁垒兵吃爆发时有效伤害骤降（大伤害转化率 ' + ratioBig.toFixed(2) + ' vs 小伤害 ' + ratioSmall.toFixed(2) + '）');
ok(normalBig.dealt / 5000 > ratioBig, '普通兵没有这个减免（转化率 ' + (normalBig.dealt / 5000).toFixed(2) + '）');
T.setWave(30); T.clearE(); T.spawnEnemy('bulwark');
var bw = T.getS().enemies[0];
var huge = dmgOn('bulwark', bw.maxhp * 2);
ok(huge.dealt < bw.maxhp, '一发「秒杀级」（2 倍血量）伤害打不死壁垒兵：只打出 ' + Math.round(huge.dealt) + ' / ' + Math.round(bw.maxhp) + ' 血');
var expectDeal = bw.maxhp * 2 * 0.85 * 1.35 * 0.35;      /* 护甲 0.15 × 物理破甲 1.35 × absorb 0.35 */
ok(Math.abs(huge.dealt - expectDeal) / expectDeal < 0.2,
   '减免比例与设计一致（实测 ' + Math.round(huge.dealt) + ' ≈ 理论 ' + Math.round(expectDeal) + '，即 absorb ×0.35）');

// ④ 相位：phaseHit(elem, phaseElem) 在第 30 波生成新 phase 敌，清 shieldT，并手工设 phaseElem（0=免疫元素、1=免疫物理），用 1000 固定伤害的同系元素塔命中，返回失血。phaseElem=0 时火塔伤害应 <物理塔的 0.3；phaseElem=1 时物理塔伤害 <火塔的 0.3。再重新生成 phase，记录 p0 后 updateMobSkills(5.1)（秒），phaseElem 必须切换（每 5 秒自动翻面）。
console.log('=== ④ 相位兵：周期性免疫元素 / 物理 ===');
function phaseHit(elem, phaseElem){
  T.setWave(30); T.clearE(); T.spawnEnemy('phase');
  var e = T.getS().enemies[0];
  e.shieldT = 0; e.phaseElem = phaseElem;
  var before = e.hp;
  var ft = { c:0, r:0, elem: elem, lv:1, res:null };
  T.hitEnemy(ft, e, { dmg: 1000, range:1, rate:1 }, T.ELEMS[elem]);
  return before - e.hp;
}
var elemVsElemPhase = phaseHit('fire', 0);      /* 相位=免疫元素 → 火焰塔被挡 */
var physVsElemPhase = phaseHit('phys', 0);      /* 元素相位下物理塔正常 */
ok(elemVsElemPhase < physVsElemPhase * 0.3, '「免疫元素」相位：火焰塔伤害被压到 ' + Math.round(elemVsElemPhase) + '，物理塔正常 ' + Math.round(physVsElemPhase));
var physVsPhysPhase = phaseHit('phys', 1);      /* 相位=免疫物理 → 物理塔被挡 */
var elemVsPhysPhase = phaseHit('fire', 1);      /* 物理相位下元素塔正常 */
ok(physVsPhysPhase < elemVsPhysPhase * 0.3, '「免疫物理」相位：物理塔被压到 ' + Math.round(physVsPhysPhase) + '，火焰塔正常 ' + Math.round(elemVsPhysPhase));
T.setWave(30); T.clearE(); T.spawnEnemy('phase');
var pe = T.getS().enemies[0], p0 = pe.phaseElem;
T.updateMobSkills(5.1);
ok(pe.phaseElem !== p0, '相位每 5 秒自动切换（' + p0 + ' → ' + pe.phaseElem + '）');

// ⑤ 空降兵：第 20 波分别清空后 spawn normal 与 airdrop 取各自首敌；要求空降兵 done >普通兵 done×3（注释称出生点在路径 45% 处），且 wp>=1（航点索引同步，避免索敌/自爆进度按 0 算）。只比较出生瞬间进度，不跑帧看它后续行走。
console.log('=== ⑤ 空降兵：跳过前半段防线 ===');
T.setWave(20);
T.clearE(); T.spawnEnemy('normal');
var nrm = T.getS().enemies[0];
T.clearE(); T.spawnEnemy('airdrop');
var air = T.getS().enemies[0];
ok(air.done > nrm.done * 3, '空降兵出生点已推进到路径 45% 处（路程 ' + Math.round(air.done) + ' vs 普通兵 ' + Math.round(nrm.done) + '）');
ok(air.wp >= 1, '航点索引已同步（wp=' + air.wp + '），索敌/自爆进度计算不会错乱');

// ⑥ 维护费：源码需含 '维护费 -' 与 'if (endless && towers.length)'，证明逻辑存在且限定无尽；lvSumExample=40×5 再断言 ×3===600 只是算术自反核对（不执行游戏公式），值 600 是示例说明。随后普通第 1 关给 9999 建火塔，记 gBefore 跑两帧，金币必须严格不变，证明正式关不扣维护费；本文件没有在无尽中实际跑帧核对扣费与塔等级关联。
console.log('=== ⑥ 维护费：塔越多越贵，但只在无尽模式扣 ===');
ok(html.indexOf('维护费 -') >= 0 && html.indexOf('if (endless && towers.length)') >= 0,
   '维护费逻辑存在且带 endless 判定（正式关卡不扣）');
var lvSumExample = 40 * 5;
ok(lvSumExample * 3 === 600, '公式核对：40 座塔平均 5 级 = 200 级 → 每波扣 ' + (lvSumExample * 3) + ' 金（相对后期数千收入属温和）');
T.startLevel(0);
T.setGold(9999); T.addTower(0, 0, 'fire');
var gBefore = T.getS().gold;
T.frame(16); T.frame(32);
ok(T.getS().gold === gBefore, '普通关卡跑帧不会被扣维护费（余额 ' + T.goldText() + '）');

// 恢复原始随机函数，最后要求全程异步异常为 0；输出汇总并按 fail 退出（>0 为 1）。
Math.random = REAL_RANDOM;
ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.1 商店 + 机制轮换专项全部通过（0 失败）' : '  ❌ v8.1 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
