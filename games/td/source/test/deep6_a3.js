/*
 * v5 新功能自测（旧注释说临时但留档保留）：新共鸣（物理+雷=电磁炮无视全甲、物理+火=熔铁破甲、物理+冰=碎冰加暴击、物理+毒=腐蚀增毒、攻+辅=增幅场、辅助同元素仍共振）、这些组合真正进入 hitEnemy/statAt 的伤害与射程；BOSS 三技能（低血狂暴速度×1.6/护甲+0.2封顶0.6，每周期召唤 2 个步兵，每 8 秒左右沉默最近 2 座塔 3 秒）、主循环接入、真实对局与绘制路径不崩。
 * 运行：node test/deep6_a3.js game.html（process.argv[2] 为构建后的单文件 HTML，必需），等价于原有旧用法 node test/deep6_a3.js <被测html>。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas；内存注入 window.__T 导出 startLevel/frame/addTower/spawnEnemy、hitEnemy/resonanceOf/statAt/towerStat、ELEMS/ENEMIES、updateBossSkills/flushPendingSpawn/silenceNearestTowers、cx/cy/CELL、setRun、tick/bossTick（测试用固定步长直接驱动内部更新，不经过真实帧时间）、getS/setGold/el，不写文件。
 * 判定：ok 累计 fail；near(a,b,tol) 以 abs(a-b)<=tol 处理浮点比较（多数 0.001，护甲/倍率字段 1e-9/1e-6），固定 st.dmg=100 隔离伤害，Math.random 被替换成常量来强制不暴击/暴击；断言包含精确字段、阈值与近邻/距离。脚本末尾不按 fail 设退出码，需看控制台汇总。
 * 改版注意：共鸣倍率、护甲公式、BOSS 时序/距离、塔攻速与卡池变化都会影响这些断言，需按实际设计维护；不能放宽容差/删掉 enemy shields 清零来“修复”测试，那是为了隔离 v5.6 出生护盾的减伤。
 */

// deep6_a3.js —— v5 新功能自测（临时脚本，可保留）：新共鸣组合 / BOSS 三技能
// 用法: node test/deep6_a3.js <被测html>
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 内存源码注入 window.__T：导出内部规则/数据（hitEnemy、resonanceOf、statAt、towerStat、ELEMS/ENEMIES、BOSS 技能及沉默、刷怪/清队列、坐标换算），setRun 直接写 running/paused 隔离主循环；tick(dt) 是人工固定步长管线（更新敌人→BOSS 技能→冲刷待生成→更新塔），bossTick(dt) 只跑 BOSS 技能与入队，getS 快照、setGold、el 用来判定。tick 不等于真实 frame，用于确定性地触发冷却/技能。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, addTower: addTower, spawnEnemy: spawnEnemy,\n' +
  '  hitEnemy: hitEnemy, resonanceOf: resonanceOf, statAt: statAt, towerStat: towerStat,\n' +
  '  ELEMS: ELEMS, ENEMIES: ENEMIES, updateBossSkills: updateBossSkills, flushPendingSpawn: flushPendingSpawn,\n' +
  '  silenceNearestTowers: silenceNearestTowers, cx: cx, cy: cy, CELL: CELL,\n' +
  '  setRun: function(v){ running = !!v; paused = false; },\n' +
  '  tick: function(dt){ updateEnemies(dt); updateBossSkills(dt); flushPendingSpawn(); updateTowers(dt); },\n' +
  '  bossTick: function(dt){ updateBossSkills(dt); flushPendingSpawn(); },\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    running: running, kills: kills, WAVES_TOTAL: WAVES_TOTAL, BUFFS: BUFFS }; },\n' +
  '  setGold: function(v){ gold = v; }, el: function(id){ return document.getElementById(id); } };\n' + marker);
// 收集异步未捕获异常，最后要求为空；同步加载失败会在下面的 try/catch 明确退出。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真跟踪 hidden，appendChild 维护 children，addEventListener 保存回调供 fire 模拟，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取器保存并清空 children。仅覆盖绘制/UI 调用，不模拟真实浏览器。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'',
    value:'', width:800, height:600, offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600,
    _hidden:false, _handlers:{},
    classList:{ add:function(c){ if(c==='hidden') el._hidden=true; }, remove:function(c){ if(c==='hidden') el._hidden=false; },
      contains:function(c){ return c==='hidden'?el._hidden:false; } },
    appendChild:function(c){ this.children.push(c); return c; },
    addEventListener:function(t, fn){ el._handlers[t] = fn; },
    fire:function(t){ if (el._handlers[t]) el._handlers[t]({ stopPropagation:function(){}, target:el }); },
    removeEventListener:function(){}, setPointerCapture:function(){}, remove:function(){},
    closest:function(){ return null; }, contains:function(){ return false; }, getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  Object.defineProperty(el, 'innerHTML', {
    get:function(){ return el._html; },
    set:function(v){ el._html = v; el.children = []; }
  });
  return el;
}
// 假 Canvas 2D：Proxy get 让 canvas 返回假节点、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余一律空函数；set 忽略写入并返回 true。它只让 frame/draw 不抛错，不能证明光环/标记真的画出来。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext，navigator/localStorage（恒空）/performance/requestAnimationFrame/alert 是最小桩。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){},
  AudioContext:undefined, webkitAudioContext:undefined };
global.navigator = { getGamepads:function(){ return []; } };
global.localStorage = { getItem:function(){ return null; }, setItem:function(){}, removeItem:function(){} };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
// 跳过开场弹层后 eval 源码，加载失败打印并 exit(1)；var T、fail 和 ok(c,msg) 在全局脚本作用域。near(a,b,tol) 返回 abs(a-b)<=tol，用容差吸收浮点乘加误差。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
function near(a, b, tol){ return Math.abs(a - b) <= tol; }

/* ---------- 工具：搭一对相邻塔，返回 (3,3) 那座的 res ---------- */
// pairRes(a,b)：重开第 1 关、补 99999 金币，在 (3,3) 放元素 a、(3,4) 放 b 两个相邻塔，返回首座（(3,3)）的共鸣结果 res；每次重开保证不叠加上一场共鸣/强化。freshTower(elem,c,r) 同样开新局在指定格建单塔并返回它，bigEnemy(type) 刷出敌人后把 hp/maxhp 设 1e6，并清零 shieldT/shieldBuffT——保留注释说明 v5.6 的 3 秒出生护盾减伤 85%，不关掉会只看到预期 15% 伤害，干扰规则验证。
function pairRes(a, b){
  T.startLevel(0); T.setGold(99999);
  T.addTower(3, 3, a); T.addTower(3, 4, b);
  return T.getS().towers[0].res;
}
function freshTower(elem, c, r){
  T.startLevel(0); T.setGold(99999);
  T.addTower(c || 5, r || 5, elem);
  return T.getS().towers[0];
}
function bigEnemy(type){
  T.spawnEnemy(type || 'armor');
  var es = T.getS().enemies, e = es[es.length - 1];
  e.hp = 1e6; e.maxhp = 1e6;
  e.shieldT = 0;                      // v5.6：清掉「出生护盾」（3 秒减伤 85%），否则伤害断言只有预期的 15%
  e.shieldBuffT = 0;
  return e;
}
// 随机性隔离：RND 保存原始 Math.random 引用；noCrit 把 Math.random 换成恒 0.99（落点大=不暴击），alwaysCrit 换成恒 0.01（必暴击）。后面 hitEnemy 用这两个断言碎冰/对照。注意代码里的 RND() 只是调用原函数，并不会恢复 Math.random，保留现状，测试依赖显式选择的确定分支。
var RND = Math.random;
function noCrit(){ Math.random = function(){ return 0.99; }; }   // 必定不暴击
function alwaysCrit(){ Math.random = function(){ return 0.01; }; } // 必定暴击

// ① 共鸣表：依次查物理与雷/火/冰/毒的组合：电磁炮 tags 含名、pierceFull===true、dmgMul≈1.60；熔铁 armorBreak≈1.4；碎冰 critAdd≈0.15；腐蚀 dotMul≈1.8；火+辅助=增幅场 dmgMul≈1.20/rangeMul≈1.10；辅助+辅助仍是含「共振+35%」；辅助与火相邻时辅助自身 res 不得含增幅场；原有火+冰=热震且 splash≈1.0。最后两行静态检查源码有 res.tags.push('电磁炮')、增幅场与开场说明新文字（防只改数据没接展示）。
console.log('=== ① 新共鸣组合：标签 / 数值字段（保持原 4 对不变）===');
var rPT = pairRes('phys', 'thunder');
ok(rPT.tags.indexOf('电磁炮') >= 0, '物理+雷电 → 标签「电磁炮」（' + rPT.tags.join('+') + '）');
ok(rPT.pierceFull === true, '电磁炮 pierceFull = true（无视全部护甲）');
ok(near(rPT.dmgMul, 1.60, 0.001), '电磁炮 伤害倍率 = ' + rPT.dmgMul + '（1 + 0.60）');
var rFP = pairRes('phys', 'fire');
ok(rFP.tags.indexOf('熔铁') >= 0 && near(rFP.armorBreak, 1.4, 1e-9), '物理+火焰 → 「熔铁」 armorBreak=1.4（dmgMul ' + rFP.dmgMul + '）');
var rIP = pairRes('phys', 'ice');
ok(rIP.tags.indexOf('碎冰') >= 0 && near(rIP.critAdd, 0.15, 1e-9), '物理+冰霜 → 「碎冰」 critAdd=0.15（dmgMul ' + rIP.dmgMul + '）');
var rPP = pairRes('phys', 'poison');
ok(rPP.tags.indexOf('腐蚀') >= 0 && near(rPP.dotMul, 1.8, 1e-9), '物理+剧毒 → 「腐蚀」 dotMul=1.8（dmgMul ' + rPP.dmgMul + '）');
var rFS = pairRes('fire', 'support');
ok(rFS.tags.indexOf('增幅场') >= 0, '攻击塔+辅助塔 → 「增幅场」（' + rFS.tags.join('+') + '）');
ok(near(rFS.dmgMul, 1.20, 0.001) && near(rFS.rangeMul, 1.10, 0.001), '增幅场 伤害×' + rFS.dmgMul + ' 射程×' + rFS.rangeMul);
var rSS = pairRes('support', 'support');
ok(rSS.tags.indexOf('共振+35%') >= 0, '辅助塔相邻同元素 → 仍是「共振」（' + rSS.tags.join('+') + '）');
var rSup = pairRes('support', 'fire');
ok(rSup.tags.indexOf('增幅场') < 0, '辅助塔自身不拿「增幅场」（' + (rSup.tags.join('+') || '无标签') + '）');
var rFI = pairRes('fire', 'ice');
ok(rFI.tags.indexOf('热震') >= 0 && near(rFI.splash, 1.0, 1e-9), '原有组合回归：火焰+冰霜 = 热震 + 溅射');
ok(html.indexOf("res.tags.push('电磁炮')") >= 0 && html.indexOf('增幅场') >= 0, '补丁已写入源码文本');
ok(html.indexOf('🔨+⚡ <i>电磁炮</i>') >= 0, '开场说明已补新组合文字');

// ② 伤害结算实测：hitOnce(t,e) 先 noCrit，记录 e.hp 后调用 T.hitEnemy(t,e,{dmg:100},T.ELEMS[t.elem])，返回失血量；固定 100 基础伤害隔离塔基础数值，只比较规则。
console.log('=== ② hitEnemy 真正生效（用固定 st.dmg=100 隔离）===');
var e1 = null;
function hitOnce(t, e){ noCrit(); var h0 = e.hp; T.hitEnemy(t, e, { dmg: 100 }, T.ELEMS[t.elem]); return h0 - e.hp; }
// 对照：孤立 phys 在 (5,5) 打 armor 怪，失血应 >0 且 <100（受护甲减免，物理塔仍有护甲加成）；注释给出穿甲 60%、护甲 0.35 → 系数 0.86。随后 (5,6) 加雷建出电磁炮，用 towers[0] 重打新刷的大血 armor，要求 dmgEM > dmgPlain+5（无视护甲）。再做熔铁（(4,5) 加火）对 armor 要求 >对照+5；同一熔铁塔打清掉出生护盾的 shield 怪 dmgNoArmor>0，只验无甲正常结算。
var tPlain = freshTower('phys', 5, 5);          // 孤立物理塔：穿甲 60%，护甲 0.35 → 系数 0.86
e1 = bigEnemy('armor');
var dmgPlain = hitOnce(tPlain, e1);
ok(dmgPlain > 0 && dmgPlain < 100, '对照：孤立物理塔打装甲怪 = ' + dmgPlain.toFixed(1) + '（受护甲削减，但物理塔有对护甲加成）');
var tEM = freshTower('phys', 5, 5);             // 加一个雷电邻居 → 电磁炮
T.addTower(5, 6, 'thunder');
var tEMp = T.getS().towers[0];
e1 = bigEnemy('armor');
var dmgEM = hitOnce(tEMp, e1);
ok(dmgEM > dmgPlain + 5, '电磁炮无视护甲 → 伤害高于对照（' + dmgEM.toFixed(1) + ' > ' + dmgPlain.toFixed(1) + '）');
var tMR = freshTower('phys', 5, 5); T.addTower(4, 5, 'fire');
e1 = bigEnemy('armor');
var dmgMR = hitOnce(T.getS().towers[0], e1);
ok(dmgMR > dmgPlain + 5, '熔铁对有甲目标额外加成（' + dmgMR.toFixed(1) + ' > ' + dmgPlain.toFixed(1) + '）');
var tMR_noArmor = T.getS().towers[0];
T.spawnEnemy('shield'); var esN = T.getS().enemies, eN = esN[esN.length - 1];
eN.hp = 1e6; eN.maxhp = 1e6;
eN.shieldT = 0; eN.shieldBuffT = 0;   // 清掉出生护盾，否则只打出 15%
var dmgNoArmor = hitOnce(tMR_noArmor, eN);
ok(dmgNoArmor > 0, '熔铁对无甲目标正常结算 = ' + dmgNoArmor.toFixed(1));
// 碎冰暴击：加冰邻居后 alwaysCrit 强制骰点 0.01，必须打出 dmgBI>dmgPlain×1.5；再孤立物理塔同样 alwaysCrit，因无碎冰暴击加成，伤害 dmgNoCrit 应在 0 与 dmgBI 之间（对照说明暴击提升来自组合而非全局无条件）。
var tBI = freshTower('phys', 5, 5); T.addTower(5, 6, 'ice');
var tBIp = T.getS().towers[0];
e1 = bigEnemy('armor');
var h0 = e1.hp; alwaysCrit(); T.hitEnemy(tBIp, e1, { dmg: 100 }, T.ELEMS.phys); RND(); var dmgBI = h0 - e1.hp;
ok(dmgBI > dmgPlain * 1.5, '碎冰必暴击 = ' + dmgBI.toFixed(1) + '（约为对照的 ' + (dmgBI / dmgPlain).toFixed(2) + ' 倍）');
var tPlain2 = freshTower('phys', 5, 5);
e1 = bigEnemy('armor');
h0 = e1.hp; alwaysCrit(); T.hitEnemy(tPlain2, e1, { dmg: 100 }, T.ELEMS.phys); RND(); var dmgNoCrit = h0 - e1.hp;
ok(dmgNoCrit > 0 && dmgNoCrit < dmgBI, '对照：无碎冰时不暴击（' + dmgNoCrit.toFixed(1) + ' < ' + dmgBI.toFixed(1) + '）');
// 腐蚀增毒：在 (5,5) 毒塔旁 (5,6) 放物理塔得腐蚀，固定 100 伤害、不暴击命中 armor 后应设 e1.dotD>0；再孤立毒塔做对照，要求对照也有 dotD>0 且腐蚀后的 dotCorrode 更高（只用 e1.dotD 保存的对照值比较）。
var tPS = freshTower('poison', 5, 5); T.addTower(5, 6, 'phys');
var tPSp = T.getS().towers[0];
e1 = bigEnemy('armor');
noCrit(); T.hitEnemy(tPSp, e1, { dmg: 100 }, T.ELEMS.poison); RND();
var dotCorrode = e1.dotD;
ok(dotCorrode > 0, '腐蚀：毒伤/秒 = ' + dotCorrode.toFixed(2));
var tPPlain = freshTower('poison', 5, 5);
e1 = bigEnemy('armor');
noCrit(); T.hitEnemy(tPPlain, e1, { dmg: 100 }, T.ELEMS.poison); RND();
ok(e1.dotD > 0 && dotCorrode > e1.dotD, '对照：孤立毒塔毒伤/秒 = ' + e1.dotD.toFixed(2) + '，腐蚀后 ' + dotCorrode.toFixed(2) + '（更高）');

// ③ 属性计算：第 1 关 (5,5) 火塔先取 statAt(tF,1) 基准；旁边 (5,6) 放辅助后伤害需 > base×1.4（光环+增幅场），射程需 > base×1.05；不仅查 res 标签，还确认 statAt 真把加成算进伤害/射程。
console.log('=== ③ 增幅场进入 statAt（射程/伤害都真的变大）===');
T.startLevel(0); T.setGold(99999); T.addTower(5, 5, 'fire');
var tF = T.getS().towers[0];
var base = T.statAt(tF, 1);
T.addTower(5, 6, 'support');
var withSup = T.statAt(tF, 1);
ok(withSup.dmg > base.dmg * 1.4, '伤害提升：' + base.dmg.toFixed(1) + ' → ' + withSup.dmg.toFixed(1) + '（光环 + 增幅场）');
ok(withSup.range > base.range * 1.05, '射程提升：' + base.range.toFixed(2) + ' → ' + withSup.range.toFixed(2) + ' 格');

// ④ BOSS 三技能（setRun(false) 停掉游戏自身的运行标志，只由 bossTick/tick 以固定 dt 驱动，排除真实帧节奏干扰）：spawn boss 应有 boss===true 和正数 skill1T 计时。
console.log('=== ④ BOSS 技能：狂暴 / 召唤 / 沉默 ===');
T.startLevel(0); T.setGold(99999); T.setRun(false);
T.spawnEnemy('boss');
var boss = T.getS().enemies[0];
ok(boss.boss === true && typeof boss.skill1T === 'number' && boss.skill1T > 0, 'spawnEnemy 给 BOSS 初始化技能计时（skill1T=' + boss.skill1T + ' skill2T=' + boss.skill2T + '）');
// 狂暴：把血量降到 maxhp×0.35（<40%），bossTick(0.05) 后 enraged===true，速度严格 near 原速×1.6（1e-6），护甲 near 0.4（原 arm0 +0.2，1e-9）。再把血降到 5% 再 tick，速度/护甲不再变，证明只触发一次。另起一局把 boss 护甲预置 0.55 后触发狂暴，应夹到 0.6 上限，不溢出。
var spd0 = boss.speed, arm0 = boss.armor;
boss.hp = boss.maxhp * 0.35;
T.bossTick(0.05);
ok(boss.enraged === true, '血量 <40% 触发狂暴（enraged=true）');
ok(near(boss.speed, spd0 * 1.6, 1e-6), '狂暴速度 ×1.6：' + spd0.toFixed(2) + ' → ' + boss.speed.toFixed(2));
ok(near(boss.armor, 0.4, 1e-9), '狂暴护甲 +0.2：' + arm0 + ' → ' + boss.armor);
boss.hp = boss.maxhp * 0.05; T.bossTick(0.05);
ok(near(boss.speed, spd0 * 1.6, 1e-6) && near(boss.armor, 0.4, 1e-9), '狂暴只触发一次（速度不再翻倍，护甲 ' + boss.armor + '）');
T.startLevel(0); T.setGold(99999); T.setRun(false);
T.spawnEnemy('boss');
var b3 = T.getS().enemies[0]; b3.armor = 0.55; var s3 = b3.speed; b3.hp = b3.maxhp * 0.35;
T.bossTick(0.05);
ok(near(b3.armor, 0.6, 1e-9), '护甲封顶：0.55+0.2 被夹到 ' + b3.armor + '（上限 0.6）');
// 召唤
T.startLevel(0); T.setGold(99999); T.setRun(false);
T.spawnEnemy('boss');
// 召唤：定住 BOSS 防位移，记录初始敌人数 n0；循环 T.tick(0.1) 52 次（原注释记作 5.2 秒到第一次召唤）之后应恰好多 2 个敌人；要求新增的 2 只距 BOSS 当前位置 < CELL×1.6、类型为 normal。再 tick 60 次（约再 6 秒）总数应比 n0 多 4。若实际周期/预充计时改了，这些次数是首个要复核处。
var b2 = T.getS().enemies[0]; b2.speed = 0;
var n0 = T.getS().enemies.length;
for (var i = 0; i < 52; i++) T.tick(0.1);       // 5.2 秒 → 第一次召唤
var es2 = T.getS().enemies;
ok(es2.length === n0 + 2, '每 6 秒召唤 2 个步兵：敌人 ' + n0 + ' → ' + es2.length);
var nearBoss = 0;
for (var i2 = 0; i2 < es2.length; i2++){
  var ee = es2[i2];
  if (ee === b2) continue;
  if (Math.hypot(ee.x - b2.x, ee.y - b2.y) < T.CELL * 1.6) nearBoss++;
}
ok(nearBoss === 2, '召唤物出现在 BOSS 当前位置附近（' + nearBoss + '/2）');
ok(es2[es2.length - 1].type === 'normal', '召唤单位类型 = normal（' + es2[es2.length - 1].type + '）');
for (var i3 = 0; i3 < 60; i3++) T.tick(0.1);    // 再 6 秒 → 第二次召唤
ok(T.getS().enemies.length === n0 + 4, '第二个 6 秒周期再召唤 2 个（共 ' + (T.getS().enemies.length - n0) + '）');
// 沉默
T.startLevel(0); T.setGold(99999); T.setRun(false);
T.addTower(4, 4, 'fire'); T.addTower(5, 4, 'fire'); T.addTower(6, 4, 'fire'); T.addTower(7, 4, 'fire');
T.spawnEnemy('boss');
T.spawnEnemy('normal');
// 沉默：第 1 关建 (4,4)/(5,4)/(6,4)/(7,4) 四座火塔，spawn boss 当沉默源、normal 当站在 cx(5),cy(5) 的高血目标 dummy；两者 speed=0，BOSS 保持满血防狂暴干扰，四塔冷却清零。tick(0.1) 81 次后应恰好 2 座塔 silencedT>0，且剩余时长在 (2.5,3.0]（刚施加约 3 秒）；按塔到 BOSS 的像素距离排序，最近两座才被静音、其余两座未静音。再把所有塔 cd/flash 清零并 tick 0.02：被沉默的两座 flash===0（未开火），另两座 flash>0。再 tick 0.1×32 后全部 silencedT<=0，证明 3 秒后自动解除。
var bs = T.getS().enemies[0], dummy = T.getS().enemies[1];
bs.speed = 0; bs.hp = bs.maxhp; dummy.speed = 0; dummy.hp = 1e6; dummy.maxhp = 1e6;
dummy.x = T.cx(5); dummy.y = T.cy(5);                     // 站在 4 座塔中间
var own = T.getS().towers;
for (var k = 0; k < own.length; k++) own[k].cd = 0;
for (var i4 = 0; i4 < 81; i4++) T.tick(0.1);              // 8.1 秒 → 沉默触发
var silenced = own.filter(function(t){ return t.silencedT > 0; });
ok(silenced.length === 2, '沉默命中最近的 2 座塔（实际 ' + silenced.length + '）');
ok(silenced.every(function(t){ return t.silencedT <= 3.0 && t.silencedT > 2.5; }), '沉默时长 3 秒（' + silenced.map(function(t){ return t.silencedT.toFixed(2); }).join('/') + '）');
var dists = own.map(function(t){ return { t: t, d: Math.hypot(T.cx(t.c) - bs.x, T.cy(t.r) - bs.y), s: t.silencedT > 0 }; });
dists.sort(function(a, b){ return a.d - b.d; });
ok(dists[0].s && dists[1].s && !dists[2].s && !dists[3].s, '被沉默的确实是最近的两座（排序：' + dists.map(function(x){ return Math.round(x.d) + (x.s ? '⚡' : ''); }).join(' ') + '）');
// 停火验证：被沉默的塔 flash 保持 0，未被沉默的塔开火（flash=0.1）
for (var k2 = 0; k2 < own.length; k2++){ own[k2].cd = 0; own[k2].flash = 0; }
T.tick(0.02);
var fired = own.filter(function(t){ return t.flash > 0; });
var held = own.filter(function(t){ return t.silencedT > 0 && t.flash === 0; });
ok(held.length === 2, '被沉默的塔停火（flash 未触发 ' + held.length + '/2）');
ok(fired.length === 2, '未被沉默的塔照常开火（' + fired.length + '/2）');
// 沉默结束恢复
for (var i5 = 0; i5 < 32; i5++) T.tick(0.1);
ok(own.filter(function(t){ return t.silencedT > 0; }).length === 0, '3 秒后沉默自动解除');

// ⑤ 无 BOSS 空转与接线：只刷 normal/fast，bossTick(0.1) 200 次后敌人数不变（不凭空召唤）。静态源码查 stepSim() 存在且调用 updateBossSkills(d);、flushPendingSpawn();，并存在 pendingSpawn.push——说明 BOSS 技能挂进 v5.3 子步世界更新，召唤先入队避免遍历中直接 push 破坏数组。
console.log('=== ⑤ 普通波空转 & 主循环接入 ===');
T.startLevel(0); T.setGold(99999); T.setRun(false);
T.spawnEnemy('normal'); T.spawnEnemy('fast');
var pre = T.getS().enemies.length;
for (var i6 = 0; i6 < 200; i6++) T.bossTick(0.1);
ok(T.getS().enemies.length === pre, '无 BOSS 时 updateBossSkills 安全空转（敌人数不变，无召唤）');
ok(html.indexOf('updateBossSkills(d);') >= 0 && html.indexOf('flushPendingSpawn();') >= 0 && html.indexOf('function stepSim(') >= 0,
   '主循环已接入（v5.3 起世界更新抽进 stepSim()，供倍速子步调用；updateEnemies 之后紧跟 BOSS 技能与召唤入队）');
ok(html.indexOf('pendingSpawn.push') >= 0, '召唤走待生成队列（遍历期间不直接 push）');

// ⑥ 真实帧冒烟：setRun(true)、第 1 关补 99999 金币，c<8、r<12 的格子轮流六元素建塔到 18 座；spawn boss 后把血调到 45%（贴近狂暴阈值），按 16.7ms×1800 帧（约 30 秒）调用 T.frame。记录 base 敌人数，敌人数量曾超过 base 即 sawSummon=true。只要求无异常、BOSS 已狂暴或已不在场、sawSummon 为真；sawSilence 变量声明了但未参与断言。
console.log('=== ⑥ 真实对局 smoke：有 BOSS 时跑主循环无报错、技能真的会触发 ===');
T.startLevel(0); T.setGold(99999); T.setRun(true);
for (var c = 0; c < 8; c++) for (var r = 0; r < 12 && T.getS().towers.length < 18; r++) T.addTower(c, r, ['fire','ice','thunder','poison','phys','support'][(c + r) % 6]);
T.spawnEnemy('boss');
var bk = T.getS().enemies[0];
bk.hp = bk.maxhp * 0.45; bk.maxhp = bk.maxhp;
var clk = 0, sawSummon = false, sawSilence = false, base = T.getS().enemies.length;
for (var i7 = 0; i7 < 1800; i7++){ clk += 16.7; T.frame(clk); if (T.getS().enemies.length > base) sawSummon = true; }
ok(errors.length === 0, '主循环 30 秒无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
ok(bk.enraged === true || T.getS().enemies.indexOf(bk) < 0, '狂暴在真实对局中触发过（enraged=' + bk.enraged + '）');
ok(sawSummon, '召唤在真实对局中触发过');

// ⑦ 绘制路径：setRun(false) 让 frame 只做末尾无条件 draw 而不推进游戏时间（保留原注释）。第 1 关建火冰雷三塔，spawn boss+normal，boss 血量 30% 立即狂暴且 speed=0，dummy 1e6 血停在中部。先 bossTick(0.1) 81 次做好狂暴/沉默场景，再跑 60 帧真实 frame；断言新增异常为 0，且 60/60 帧里 BOSS 保持 enraged、至少一塔 silencedT>0。注意它只证明绘制路径状态持续存在且没抛错，不解析假 Canvas 像素/调用是否真的画了光环或⚡。末尾只打印 fail，不映射退出码。
console.log('=== ⑦ 绘制路径：狂暴光环 / ⚡ 沉默标记在 frame 里真的走到了 ===');
T.startLevel(0); T.setGold(99999); T.setRun(false);          // running=false：只画不算（frame 末尾无条件 draw()）
T.addTower(4, 4, 'fire'); T.addTower(5, 4, 'ice'); T.addTower(6, 4, 'thunder');
T.spawnEnemy('boss'); T.spawnEnemy('normal');
var bd = T.getS().enemies[0], dd = T.getS().enemies[1];
bd.speed = 0; bd.hp = bd.maxhp * 0.30;                       // 一进来就狂暴
dd.speed = 0; dd.hp = 1e6; dd.maxhp = 1e6; dd.x = T.cx(5); dd.y = T.cy(5);
var err0 = errors.length, clk2 = 0;
for (var i8 = 0; i8 < 81; i8++) T.bossTick(0.1);             // 8.1 秒 → 狂暴 + 沉默
ok(bd.enraged === true, '场景就绪：BOSS 已狂暴');
ok(T.getS().towers.some(function(t){ return t.silencedT > 0; }), '场景就绪：有塔被沉默');
var rageSee = 0, silSee = 0;
for (var i9 = 0; i9 < 60; i9++){
  clk2 += 16.7; T.frame(clk2);                               // 每一帧都会 draw()
  if (bd.enraged) rageSee++;
  if (T.getS().towers.some(function(t){ return t.silencedT > 0; })) silSee++;
}
ok(errors.length === err0, '狂暴光环 + ⚡ 沉默标记绘制无报错（新增 ' + (errors.length - err0) + ' 条）');
ok(rageSee === 60, '狂暴 BOSS 绘制 ' + rageSee + '/60 帧');
ok(silSee === 60, '⚡ 沉默标记绘制 ' + silSee + '/60 帧');

console.log('');
if (errors.length){ console.log('  ⚠️ 运行期错误：'); errors.forEach(function(x){ console.log('     ' + x); }); }
console.log(fail === 0 ? '  ✅✅ v5 新功能自测全部通过（0 失败）' : '  ❌ v5 新功能自测 ' + fail + ' 项失败');
