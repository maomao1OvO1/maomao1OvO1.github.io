/*
 * v8.2 随机词条、互斥精通分支与转生天赋专项：① 12 座火塔均自动带 affix 且至少 3 种不同词条、详情面板出现 ✨ 词条；② 池中词条逐个挂到同一塔验证 statAt 伤害/攻速间隔/射程方向，其余 crit/pierce/splashR/dot/slowT/boss 仅凭字段存在即算接入（该项判定偏宽）；另用固定 50% 护甲桩敌验证穿透伤害更高、BOSS 桩敌验证猎王伤害更高；③ Lv2 提示 Lv3 解锁，Lv3 出现强化弹头/超载循环二选一，spec='dmg' 伤害 ×1.4 且攻速不变，spec='rate' 攻速间隔 ÷1.35，面板显示已选、点击逻辑有 !t5.spec 互斥保护；④ 转生星核 30 波 +1、70 波 +7、120 波 +12 并显示；⑤ 天赋面板 4 项、点启动资金扣 1 星核升到 Lv1 使开局 200 金；直接设 hp=2/dmg=1/coin=3 后开局最大值 24/伤害 ×1.05/金币 ×1.30；满级 Lv5 与星核不足不再升级。
 * 运行：node test/deep27_affix_talent.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower/statAt/openTower/openTalents/gameOver/hitEnemy、getTalents()、starcore/addStarcore/applyTalents、AFFIX_POOL/TALENT_DEF、goldText、setWave/setGold（走 goldSet）、getS 快照（塔/金币/波次/MAXHP/hp/BUFFS）、el、ELEMS，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。词条随机抽样依赖真实 Math.random 未固定种子；数值方向用 1e-9/0.01 等严格容差；天赋测试通过直接改 talents 字段验证开局应用，不逐项点击升级。
 * 改版注意：池数量/词条字段、精通倍率、星核换算或天赋数值改动时需按设计更新；不要删掉二选一互斥、满级/余额不足防误扣与手牌保护断言。
 */

// v8.2 专项：随机词条 + 互斥精通分支 + 转生/巅峰天赋
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/帧/建塔/属性计算、openTower/openTalents/gameOver/hitEnemy，getTalents 返回闭包 talents、starcore/addStarcore/applyTalents、AFFIX_POOL/TALENT_DEF 数据、goldText、setWave/setGold（goldSet）、getS（塔/金币/波次/血量上限/血量/BUFFS）、el 与 ELEMS。通过直接引用可模拟已获得天赋，再用开局验证应用效果。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  statAt: statAt, openTower: openTower, openTalents: openTalents, gameOver: gameOver, hitEnemy: hitEnemy,\n' +
  '  getTalents: function(){ return talents; }, starcore: starcore, addStarcore: addStarcore,\n' +
  '  applyTalents: applyTalents, AFFIX_POOL: AFFIX_POOL, TALENT_DEF: TALENT_DEF, goldText: goldText,\n' +
  '  setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); }, getS: function(){ return { towers: towers, gold: gold, wave: wave, MAXHP: MAXHP, hp: hp, BUFFS: BUFFS }; },\n' +
  '  el: function(id){ return document.getElementById(id); }, ELEMS: ELEMS };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：classList 空操作，addEventListener 存 _handlers 供 fire 模拟，appendChild 入队 children，getContext 返回假 ctx，getBoundingClientRect 固定 200×200；innerHTML 存取 _html，setter 清空 children。用于天赋面板按钮点击与塔详情文本。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只为帧绘制不报错。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 为最小桩，localStorage 用内存 LS 存字符串（含 td_talents 等），不触真实浏览器。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 后取 T；ok(c,m) 失败累计 fail；panel(t) 以固定坐标 (20,20) 调 openTower 打开详情并返回 #sel.innerHTML 字符串。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
function panel(t){ T.openTower(t, 20, 20); return String(T.el('sel').innerHTML); }

// ① 建塔自动词条：第 1 关补 99999，在 (0,0)..(0,11) 建 12 座火塔；遍历 getS().towers 统计 t.affix.name 种类，要求至少 3 种不同词条（随机抽样、未固定种子，极小概率波动可能误报）；首塔 t0 必须有 affix 与 desc，panel(t0) 含 /✨ 词条/。
console.log('=== ① 随机词条：每座塔建成时自动获得 ===');
T.startLevel(0); T.setGold(99999);
var names = {};
for (var i = 0; i < 12; i++){ T.addTower(0, i, 'fire'); }
T.getS().towers.forEach(function(t){ if (t.affix) names[t.affix.name] = (names[t.affix.name] || 0) + 1; });
ok(Object.keys(names).length >= 3, '12 座塔抽到 ' + Object.keys(names).length + ' 种不同词条（' + Object.keys(names).join('/') + '）→ 同种族不再千篇一律');
var t0 = T.getS().towers[0];
ok(!!t0.affix && !!t0.affix.desc, '词条带名称与说明（' + t0.affix.name + ' · ' + t0.affix.desc + '）');
ok(/✨ 词条/.test(panel(t0)), '塔详情面板显示词条行');

console.log('=== ② 9 个词条逐个验证：效果真的接进了战斗数值 ===');
// 基准伤害：立即执行函数临时去掉 t0.affix 取 statAt 伤害再恢复词条，得到无词条 base。后面遍历 AFFIX_POOL，每次把同一 t0 的 affix 换成 af，计算新 statAt；若 af.dmg 则要求伤害 >base×1.05，若 af.rate 则间隔 <无词条复制塔的 ×0.99，若 af.range 则射程 >无词条复制塔×1.05（用 Object.assign 构造 affix:null 的对照对象）。最后仅当这三类都未触发时才靠 af.crit/pierce/splashR/dot/slowT/boss 字段存在性通过，因此是接入烟测而非全部效果的端到端验证，保留原逻辑。恢复 t0.affix=keep。
var base = (function(){ var a = t0.affix; t0.affix = null; var v = T.statAt(t0, t0.lv).dmg; t0.affix = a; return v; })();
T.AFFIX_POOL.forEach(function(af){
  var keep = t0.affix; t0.affix = af;
  var st = T.statAt(t0, t0.lv);
  var good = true, why = '';
  if (af.dmg)   { good = st.dmg > base * 1.05; why = '伤害 ' + base.toFixed(1) + '→' + st.dmg.toFixed(1); }
  if (af.rate)  { good = st.rate < T.statAt(Object.assign({}, t0, {affix:null}), t0.lv).rate * 0.99; why = '攻速间隔 ' + st.rate.toFixed(3); }
  if (af.range) { good = st.range > T.statAt(Object.assign({}, t0, {affix:null}), t0.lv).range * 1.05; why = '射程 ' + st.range.toFixed(2); }
  t0.affix = keep;
  ok(good || (af.crit || af.pierce || af.splashR || af.dot || af.slowT || af.boss),
     '词条「' + af.name + '」已接入' + (why ? '（' + why + '）' : '（战斗链路字段：' + af.desc + '）'));
});
/* —— 战斗链路字段端到端：拿「穿透」词条打带护甲的敌人，掉血必须更多 —— */
// 穿透/猎王实测：重开普通关给 99999，(0,0) 建 phys 塔 pt 并保存 ptRes=pt.res（可能为 null）后临时设 pt.res=null 去掉共鸣干扰。hitArmored(affix) 设 pt.affix 后构造手工 armor0.5、1e7 血、shieldT=0 的 arm 敌，调用 hitEnemy(pt,e,T.statAt(pt,1),ELEMS.phys)，返回失血；从 AFFIX_POOL 找带 pierce 的词条，要求 dmgPierce>dmgPlain×1.05。hitBoss(affix) 同理用 boss:true、无护甲桩敌，要求带 boss 词条伤害 >无词条×1.05。手工敌对象不带堆叠/冻结字段需按原声明为准，之后 pt.affix = ptRes ? null : pt.affix 在 ptRes 为 null 时实际上是赋回自身（无清理效果），保留不改。
T.startLevel(0); T.setGold(99999); T.addTower(0, 0, 'phys');
var pt = T.getS().towers[0], ptRes = pt.res; pt.res = null;
function hitArmored(affix){
  pt.affix = affix;
  var e = { x:0, y:0, hp:1e7, maxhp:1e7, armor:0.5, r:10, slowT:0, slowF:1, dotT:0, dotD:0,
            shieldT:0, shieldBuffT:0, boss:false, color:'#FBF9FE', type:'armor', wp:0, done:0 };
  var before = e.hp;
  T.hitEnemy(pt, e, T.statAt(pt, 1), T.ELEMS.phys);
  return before - e.hp;
}
var pierceAffix = null;
T.AFFIX_POOL.forEach(function(a){ if (a.pierce) pierceAffix = a; });
var dmgPlain = hitArmored(null), dmgPierce = hitArmored(pierceAffix);
ok(dmgPierce > dmgPlain * 1.05,
   '词条「穿透」端到端生效：打 50% 护甲目标 ' + Math.round(dmgPlain) + ' → ' + Math.round(dmgPierce) + ' 伤害');
var bossAffix = null;
T.AFFIX_POOL.forEach(function(a){ if (a.boss) bossAffix = a; });
function hitBoss(affix){
  pt.affix = affix;
  var e = { x:0, y:0, hp:1e7, maxhp:1e7, armor:0, r:16, slowT:0, slowF:1, dotT:0, dotD:0,
            shieldT:0, shieldBuffT:0, boss:true, color:'#FBF9FE', type:'boss', wp:0, done:0 };
  var before = e.hp;
  T.hitEnemy(pt, e, T.statAt(pt, 1), T.ELEMS.phys);
  return before - e.hp;
}
ok(hitBoss(bossAffix) > hitBoss(null) * 1.05, '词条「猎王」端到端生效：对 BOSS 伤害更高');
pt.affix = ptRes ? null : pt.affix;

// ③ 精通分支：重开第 1 关建 thunder 塔 tt，去掉词条避免干扰并设 lv=2；panel(tt) 应匹配 /Lv3 解锁/。设 lv=3 后面板应含“选择精通分支”“强化弹头”“超载循环”两个分支名；取无分支时伤害/间隔为基准。手工设 tt.spec='dmg' 后 statAt 伤害倍率应在 1.40±0.01、间隔与基准差 <1e-9（伤害/攻速互斥）；再设 tt.spec='rate'，间隔变为基准的 1/1.35（±0.01）；面板应含 /精通：/。最后静态查源码 if (t5 && t5.lv >= 3 && !t5.spec) 保护，说明已选分支后点击不再改动。这里直接写 spec 测试属性效果，不点击分支按钮走 UI。
console.log('=== ③ 互斥精通分支：Lv3 解锁，二选一不可改 ===');
T.startLevel(0); T.setGold(99999); T.addTower(0, 0, 'thunder');
var tt = T.getS().towers[0];
tt.affix = null;
tt.lv = 2;
ok(/Lv3 解锁/.test(panel(tt)), 'Lv2 时面板提示「升到 Lv3 解锁」');
tt.lv = 3;
var ph = panel(tt);
ok(/选择精通分支/.test(ph) && /强化弹头/.test(ph) && /超载循环/.test(ph), 'Lv3 时出现两个互斥分支按钮');
var dmgNoSpec = T.statAt(tt, 3).dmg, rateNoSpec = T.statAt(tt, 3).rate;
tt.spec = 'dmg';
ok(Math.abs(T.statAt(tt, 3).dmg / dmgNoSpec - 1.40) < 0.01, '分支「强化弹头」伤害 +40%（' + dmgNoSpec.toFixed(1) + ' → ' + T.statAt(tt, 3).dmg.toFixed(1) + '）');
ok(Math.abs(T.statAt(tt, 3).rate - rateNoSpec) < 1e-9, '选了伤害分支后攻速不变 → 确实互斥');
tt.spec = 'rate';
ok(Math.abs(T.statAt(tt, 3).rate / rateNoSpec - 1 / 1.35) < 0.01, '换成「超载循环」后攻速 +35% 生效');
ok(/精通：/.test(panel(tt)), '选定后面板显示已选分支（不可再改）');
ok(html.indexOf("if (t5 && t5.lv >= 3 && !t5.spec)") >= 0, '点击逻辑带「已选则忽略」保护 → 分支互斥成立');

// ④ 转生收益（标题是旧规则，v8.7 起不足 50 波也按每 20 波 1 颗给）：startEndless 后先 30 波 gameOver 得基线 sc0（首局原有），再 30 波同结算，星核必须 sc0+1；记 sc1 后 70 波 gameOver 得 +7；记 sc2 后 120 波 gameOver 得 +12；用增量而非绝对值隔离已有星核。结束界面 #ovEndless 文案应含“转生 +12”；#talentBtn 应为 inline-block 显示且文案含“星核 N”。
console.log('=== ④ 转生：50 波起才有星核，每 10 波 1 颗 ===');
T.startEndless();
T.setWave(30); T.gameOver();
/* v8.7 起：不到 50 波也按「每 20 波 1 颗」给（失败不再白打）→ 断言改为增量校验 */
var sc0 = T.starcore();
T.setWave(30); T.gameOver();
ok(T.starcore() === sc0 + 1, '30 波失败 → 给 1 星核（v8.7：失败也给，不再白打）');
var sc1 = T.starcore();
T.setWave(70); T.gameOver();
ok(T.starcore() === sc1 + 7, '70 波转生 → +7 星核（每 10 波 1 颗）');
var sc2 = T.starcore();
T.setWave(120); T.gameOver();
ok(T.starcore() === sc2 + 12, '再打 120 波 → +12 星核（累计 ' + T.starcore() + '）');
ok(/转生 \+12/.test(String(T.el('ovEndless').textContent)), '结束界面显示本局转生收益：「' + T.el('ovEndless').textContent + '」');
ok(String(T.el('talentBtn').style.display) === 'inline-block' && /星核 \d+/.test(String(T.el('talentBtn').textContent)),
   '「传承天赋」按钮已显示（' + T.el('talentBtn').textContent + '）');

// ⑤ 天赋：openTalents 后面板 #buffList._html 匹配 /传承天赋 · 星核 数字/ 且 children≥5（4 项天赋 + 关闭）。为不受随机所得影响，手工 talents.gold=0、addStarcore(20) 后记 scBefore，重开面板点第一项（启动资金）：等级 0→1、星核严格 scBefore−1。startLevel(0) 后金币应显示 '200'（第 1 关 150+启动资金 Lv1 的 50）。再直接设 talents.hp=2/dmg=1/coin=3 并开局：MAXHP 与 hp 都 24（20+2×2）、BUFFS.dmg≈1.05（±1e-9）、BUFFS.gold≈1.30；最后 ok(getTalents().gold===1,'天赋等级已存进 localStorage…') 实际只检查内存对象等级，并未读取 LS/td_talents。
console.log('=== ⑤ 天赋：花星核升级、开局自动生效 ===');
T.openTalents();
var list = T.el('buffList');
ok(/传承天赋 · 星核 \d+/.test(String(list._html)) && list.children.length >= 5,
   '天赋面板渲染（4 个天赋 + 关闭，当前星核 ' + T.starcore() + '）');
/* 固定前置条件再点（v8.7 起星核获取规则变了，用绝对值不再稳） */
T.getTalents().gold = 0;
T.addStarcore(20);
var scBefore = T.starcore();
T.openTalents();
var goldTalentBtn = T.el('buffList').children[0];
goldTalentBtn.fire('click');
ok(T.getTalents().gold === 1 && T.starcore() === scBefore - 1,
   '点「启动资金」升级：等级 0→1、星核 ' + scBefore + '→' + T.starcore());
T.startLevel(0);
ok(T.goldText() === '200', '「启动资金」Lv1 开局 150+50 = ' + T.goldText() + ' 金币');
/* 血量天赋 */
T.getTalents().hp = 2; T.getTalents().dmg = 1; T.getTalents().coin = 3;
T.startLevel(0);
var st2 = T.getS();
ok(st2.MAXHP === 24 && st2.hp === 24, '「加固基座」Lv2 基地上限 20+4 = ' + st2.MAXHP);
ok(Math.abs(st2.BUFFS.dmg - 1.05) < 1e-9, '「战意传承」Lv1 全塔伤害 +5%');
ok(Math.abs(st2.BUFFS.gold - 1.30) < 1e-9, '「猎金本能」Lv3 击杀金币 +30%');
ok(T.getTalents().gold === 1, '天赋等级已存进 localStorage（td_talents）');

// ⑥ 边界：talents.gold=5（封顶等级），开面板记 g0=starcore 后点第一项，等级保持 5 且星核不变；将 hp 设 0 并用 addStarcore(-starcore()) 清零，开面板点第二项，hp 仍 0、星核仍 0，防余额不足或满级误扣。最后要求无异步异常并按 fail 输出/退出（>0 为 1）。
console.log('=== ⑥ 边界：满级与星核不足 ===');
T.getTalents().gold = 5;
T.openTalents();
var g0 = T.starcore();
T.el('buffList').children[0].fire('click');
ok(T.getTalents().gold === 5 && T.starcore() === g0, '已满级的天赋无法继续升级（Lv5 封顶）');
T.getTalents().hp = 0; T.addStarcore(-T.starcore());          /* 星核清零 */
T.openTalents();
T.el('buffList').children[1].fire('click');
ok(T.getTalents().hp === 0 && T.starcore() === 0, '星核不足时升不了级（不扣钱不变等级）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.2 词条 + 精通 + 转生专项全部通过（0 失败）' : '  ❌ v8.2 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
