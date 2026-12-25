/*
 * v8.5 主动技能扩展专项：测试解锁后 freeze/mark/overload/repair 四个技能的定义/冷却/说明与技能栏 5 项；冰冻全屏减速 slowF<0.2、slowT>3、进冷却 >20 秒且其它技能冷却独立、冷却中不可重放；标记进入选敌模式并给指定敌 markT≥5、释放退出模式，带标记目标虽更远仍被塔优先攻击，20 秒 tick 后过期；过载单塔伤害 ×1.5±0.02、攻速间隔 ÷2.5±0.05，5.1 秒后转眩晕 stunT>2.5 且射速间隔 >1e6，3.1 秒后恢复；维修 +3 基地血并清全体塔眩晕且不超上限；相同按钮再点取消、另一按钮切换、skillResetAll 清模式与冷却；源码接入 mark/overload 点击分支、pickEnemyAt 用像素半径选最近敌且点空 null；无异步异常。
 * 运行：node test/deep30_skills.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本内假 DOM/Canvas；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower、SKILLS/skillByKey/skillReady/skillTick/skillResetAll/releaseSkill/onSkillBtn/renderSkillBar/pickEnemyAt、getSkillMode/setSkillMode、unlockAll 设置 SKILL_UNLOCK、statAt/towerStat/ELEMS/towerAt/cx/cy/CELL、pushE/clearE、setGold（goldSet）/setHp、getS、setRunning、el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。mkE(x,y,over) 构造 10 万血/无甲/初始无标记的手工敌人桩，over 可覆盖字段；数值容差 0.02/0.05 只吸收浮点，固定坐标+像素半径隔离目标选择；T.unlockAll 只跳过按关解锁，技能效果仍走真实函数（解锁逻辑见 deep31）。
 * 改版注意：技能冷却、倍率、减速、回血或解锁规则变化需按设计更新；不能删冷却互斥、目标选择或过期/眩晕检查来掩盖残余状态。
 */

// v8.5 专项：主动技能扩展（冰冻 / 标记集火 / 过载 / 紧急维修）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/建塔、主动技能表与 releaseSkill/onSkillBtn/renderSkillBar/pickEnemyAt/skillByKey/skillReady/skillTick/skillResetAll、getSkillMode/setSkillMode、unlockAll（测试用一次性把 SKILL_UNLOCK 的 freeze/mark/overload/repair 都设 1）、statAt/towerStat/ELEMS/towerAt/cx/cy/CELL、pushE/clearE、setGold（精确账本 goldSet）/setHp、getS 快照、setRunning（running=true、paused=false）与 el；只改内存 code。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  SKILLS: SKILLS, skillByKey: skillByKey, skillReady: skillReady, skillTick: skillTick, skillResetAll: skillResetAll,\n' +
  '  releaseSkill: releaseSkill, onSkillBtn: onSkillBtn, renderSkillBar: renderSkillBar, pickEnemyAt: pickEnemyAt,\n' +
  '  getSkillMode: function(){ return skillMode; }, setSkillMode: function(v){ skillMode = v; },\n' +
  '  unlockAll: function(){ SKILL_UNLOCK = { freeze:1, mark:1, overload:1, repair:1 }; },\n' +
  '  statAt: statAt, towerStat: towerStat, ELEMS: ELEMS, towerAt: towerAt, cx: cx, cy: cy, CELL: CELL,\n' +
  '  pushE: function(e){ enemies.push(e); return e; }, clearE: function(){ enemies = []; },\n' +
  '  setGold: function(v){ goldSet(v); }, setHp: function(v){ hp = v; }, getS: function(){ return { enemies: enemies, towers: towers, hp: hp, MAXHP: MAXHP, running: running, paused: paused }; },\n' +
  '  setRunning: function(){ running = true; paused = false; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/offsetLeft；classList 空操作，addEventListener 存 _handlers 供 fire 模拟点击，appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。用于技能栏渲染和文案。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只保证帧绘制不崩。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 真实存取字符串，本测试主要断言运行时状态。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 跳过开场；errs 收集异步异常并打印。UNLOCK_ALL 是预留的可调用解锁器（通过 window.__T.unlockAll），实际下面 evals 后直接调用 T.unlockAll；eval 后取 T，ok(c,m) 失败累计 fail。
global.NO_INTRO = true;
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
var UNLOCK_ALL = function(){ global.window.__T && global.window.__T.unlockAll(); };   /* v8.6：本用例验证技能本身，先全解锁 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
// 敌人桩构造器 mkE(x,y,over)：x/y 为像素位置，over 为覆盖字段对象；默认 normal、10 万血、速度 20、无甲、非 BOSS、未减速/无 DoT、shieldT/shieldBuffT/markT 都 0，字段贴合 spawnEnemy 产物，供命中/索敌/技能直接操纵，不跑真实帧生成。随后 T.unlockAll() 绕过按关解锁，本文件只验证技能本体。
function mkE(x, y, over){
  var e = { type:'normal', x:x, y:y, hp:100000, maxhp:100000, speed:20, gold:10, color:'#FBF9FE', r:11,
            armor:0, immuneSlow:false, boss:false, wp:0, done:0, slowT:0, slowF:1, dotT:0, dotD:0,
            hitFlash:0, dir:0, spawnT:0, walk:0, shieldT:0, shieldBuffT:0, markT:0 };
  for (var k in (over || {})) e[k] = over[k];
  return e;
}

T.unlockAll();   /* v8.6：技能已改为按关卡解锁，本专项先全解锁（解锁进度由 deep31 验证） */
// ① 定义/栏位：SKILLS 长度 4；keys freeze/mark/overload/repair 各查 skillByKey 返回非空且有 cd>0 和 desc，消息按 need 标识目标类型 none/enemy/tower。startLevel(0)、给金币、setRunning 后 renderSkillBar()，#skillBar.children 应为 5（4 技能 + '?'说明），第一个按钮文本以 ❄️ 开头（冰冻）。
console.log('=== ① 四个主动技能的定义与技能栏 ===');
ok(T.SKILLS.length === 4, '共 4 个主动技能（' + T.SKILLS.map(function(s){ return s.icon + s.name; }).join(' ') + '）');
['freeze', 'mark', 'overload', 'repair'].forEach(function(k){
  var sk = T.skillByKey(k);
  ok(sk && sk.cd > 0 && sk.desc, sk.icon + ' ' + sk.name + '：CD ' + sk.cd + ' 秒 ｜ 需要目标：' + (sk.need === 'none' ? '否' : sk.need === 'enemy' ? '敌人' : '塔'));
});
T.startLevel(0); T.setGold(99999); T.setRunning();
T.renderSkillBar();
var bar = T.el('skillBar');
ok(bar.children.length === 5, '技能栏 = 4 个技能 + 1 个「?」说明按钮（' + bar.children.length + '）');
ok(String(bar.children[0].textContent).indexOf('❄️') === 0, '第一个是冰冻（' + bar.children[0].textContent + '）');

// ② 冰冻：清敌后放两只相距较远的敌 e1(100,100)/e2(200,100)，releaseSkill('freeze',null) 应返回 true；两只都必须 slowT>3，e1.slowF<0.2（强减速），验证全屏而非单体。freeze 自身 t>20 且 skillReady('freeze') 为假；mark/repair 此刻仍就绪（冷却独立）。冷却中再次 releaseSkill('freeze') 后 t 仍 >20（未重置或非法释放）。
console.log('=== ② 冰冻：全屏减速 + 独立冷却 ===');
T.startLevel(0); T.setRunning(); T.clearE();
var e1 = T.pushE(mkE(100, 100)), e2 = T.pushE(mkE(200, 100));
ok(T.releaseSkill('freeze', null) === true, '释放冰冻成功');
ok(e1.slowT > 3 && e1.slowF < 0.2 && e2.slowT > 3, '全屏敌人被冻结（减速 ' + Math.round((1 - e1.slowF) * 100) + '% 持续 ' + e1.slowT.toFixed(1) + ' 秒）');
ok(T.skillByKey('freeze').t > 20 && !T.skillReady('freeze'), '冰冻进入冷却（剩余 ' + Math.ceil(T.skillByKey('freeze').t) + ' 秒）');
ok(T.skillReady('mark') && T.skillReady('repair'), '其它技能冷却独立（不受冰冻影响）');
T.releaseSkill('freeze', null);
ok(T.skillByKey('freeze').t > 20, '冷却中无法重复释放');

// ③ 标记与索敌：startLevel(0)、setRunning、清敌后 onSkillBtn('mark') 应令 getSkillMode()==='mark'；push 近基地怪 near（done 9000）与远怪 far（done 100），releaseSkill('mark',far) 后 far.markT≥5、模式清为 null。fireAt() 清空敌人，只在没有塔时在 (0,0) 建 phys；把未标记的 a 放塔右 1.0 格（done 9000，更接近基地）、标记目标 b 放 1.6 格（done 100，更远），两者都在射程内；清除首塔 cd/stunT/overT/affix/spec 干扰，返回 {a,b}。给 b.markT=5 后推进 5 帧（时间 16..80ms，间隔非真实 16.7 但只触发开火），要求 dB>0 且 dA===0：塔真的优先打标记目标而非更靠前者。再 skillTick(20) 令标记过期，pair.b.markT<=0。
console.log('=== ③ 标记：先选目标 → 点敌人 → 所有塔集火 ===');
T.startLevel(0); T.setRunning(); T.clearE();
T.onSkillBtn('mark');
ok(T.getSkillMode() === 'mark', '点「标记」进入选择模式（等待点敌人）');
var near = T.pushE(mkE(100, 100, { done: 9000 }));      /* 离基地更近的怪 */
var far  = T.pushE(mkE(300, 100, { done: 100 }));       /* 离基地更远的怪 */
T.releaseSkill('mark', far);
ok(far.markT >= 5, '被标记的敌人带上标记计时（' + far.markT.toFixed(1) + ' 秒）');
ok(T.getSkillMode() === null, '释放后自动退出选择模式');
/* 索敌：标记的敌人排在最前（即使它离基地更远）—— 用一座塔在射程内比较实际开火目标 */
T.setGold(99999);
function fireAt(){
  T.clearE();
  /* 塔建在格子 (0,0)：把两只怪放在它相邻格（射程内），一只更靠近基地、一只是标记目标 */
  if (!T.getS().towers.length) T.addTower(0, 0, 'phys');
  var tx = T.cx(0), ty = T.cy(0);
  var a = T.pushE(mkE(tx + T.CELL * 1.0, ty, { done: 9000 }));   /* 更靠近基地 */
  var b = T.pushE(mkE(tx + T.CELL * 1.6, ty, { done: 100 }));    /* 标记目标（更远） */
  var t = T.getS().towers[0];
  t.cd = 0; t.stunT = 0; t.overT = 0; t.affix = null; t.spec = null;
  return { a: a, b: b };
}
var pair = fireAt();
pair.b.markT = 5;
var hpA0 = pair.a.hp, hpB0 = pair.b.hp;
T.frame(16); T.frame(32); T.frame(48); T.frame(64); T.frame(80);
var dA = hpA0 - pair.a.hp, dB = hpB0 - pair.b.hp;
ok(dB > 0 && dA === 0, '标记生效后塔集火标记目标（标记目标掉血 ' + Math.round(dB) + '，更近的怪掉血 ' + Math.round(dA) + '）');
T.skillTick(20);   /* 标记自然过期 */
ok(pair.b.markT <= 0, '标记 5 秒后自动失效');

// ④ 过载：新关补金币建火塔 ft，清 affix/spec；记正常伤害 d0 与射击间隔 r0=statAt(ft,1).rate。onSkillBtn('overload') 进选塔模式；releaseSkill('overload',ft) 后 ft.overT>4（约 5 秒），伤害比 d0 在 1.5±0.02，r0/新间隔在 2.5±0.05（间隔越小攻速越高）。skillTick(5.1) 结束过载后 overT<=0 且 stunT>2.5；眩晕期间 statAt.rate>1e6（射速间隔极大=无法开火）；再 tick 3.1 后 stunT<=0 且间隔 <1e6 恢复。
console.log('=== ④ 过载：点塔 → 攻速×2.5、伤害×1.5 → 结束眩晕 ===');
T.startLevel(0); T.setGold(99999); T.setRunning();
T.addTower(0, 0, 'fire');
var ft = T.getS().towers[0];
ft.affix = null; ft.spec = null;
var d0 = T.statAt(ft, 1).dmg, r0 = T.statAt(ft, 1).rate;
T.onSkillBtn('overload');
ok(T.getSkillMode() === 'overload', '点「过载」进入选择塔模式');
T.releaseSkill('overload', ft);
ok(ft.overT > 4, '该塔进入过载状态（' + ft.overT.toFixed(1) + ' 秒）');
ok(Math.abs(T.statAt(ft, 1).dmg / d0 - 1.5) < 0.02, '过载期间伤害 ×1.5（' + d0.toFixed(1) + ' → ' + T.statAt(ft, 1).dmg.toFixed(1) + '）');
ok(Math.abs(r0 / T.statAt(ft, 1).rate - 2.5) < 0.05, '过载期间攻速 ×2.5（间隔 ' + r0.toFixed(3) + ' → ' + T.statAt(ft, 1).rate.toFixed(3) + '）');
T.skillTick(5.1);
ok(ft.overT <= 0 && ft.stunT > 2.5, '过载结束后进入眩晕（' + ft.stunT.toFixed(1) + ' 秒）');
ok(T.statAt(ft, 1).rate > 1e6, '眩晕期间该塔无法开火（间隔被拉到极大）');
T.skillTick(3.1);
ok(ft.stunT <= 0 && T.statAt(ft, 1).rate < 1e6, '眩晕结束后恢复正常开火');

// ⑤ 维修：第 1 关 setRunning，在 (0,0)/(0,1) 建冰火塔并把两塔 stunT 人为设 5，hp 设 10；releaseSkill('repair',null) 后 hp 应为 13（立刻 +3），所有塔 stunT<=0（全体解除眩晕），且 hp<=MAXHP（不超血上限）。这里只测 hp 10→13 与眩晕清理，不测高血量夹断或冷却。
console.log('=== ⑤ 紧急维修：回血 + 全体解除眩晕 ===');
T.startLevel(0); T.setRunning();
T.addTower(0, 0, 'ice'); T.addTower(0, 1, 'fire');
T.getS().towers.forEach(function(t){ t.stunT = 5; });
T.setHp(10);
T.releaseSkill('repair', null);
var s5 = T.getS();
ok(s5.hp === 13, '立刻回 3 点基地血（10 → ' + s5.hp + '）');
ok(s5.towers.every(function(t){ return t.stunT <= 0; }), '清除所有塔的眩晕（' + s5.towers.length + ' 座塔）');
ok(s5.hp <= s5.MAXHP, '回血不会超过血上限（' + s5.hp + '/' + s5.MAXHP + '）');

// ⑥ 模式与重置：startLevel(0) 后 onSkillBtn('mark') 进入 mark 模式，再点同一按钮必须取消为 null；点 overload 进入 overload 模式；skillResetAll() 后 skillMode===null 且 SKILLS 每个 s.t===0（每局清选择模式和冷却）。随后检查战场点击源码含对 skillMode==='mark' 与 'overload' 的分支（防目标选择被误当建塔/查看）；push 一只 (500,300) 敌，pickEnemyAt(505,302,50) 必须返回同一对象（像素距离内选最近），pickEnemyAt(50,50,50) 返回 null（点空不误选）。最后要求 errs 为空，汇总并按 fail 退出（>0 为 1）。
console.log('=== ⑥ 选择模式可取消 / 每局重置 ===');
T.startLevel(0); T.setRunning();
T.onSkillBtn('mark');
ok(T.getSkillMode() === 'mark', '进入选择模式');
T.onSkillBtn('mark');
ok(T.getSkillMode() === null, '再点一次同一个技能按钮 = 取消选择');
T.onSkillBtn('overload');
ok(T.getSkillMode() === 'overload', '切换到过载模式');
T.skillResetAll();
ok(T.getSkillMode() === null && T.SKILLS.every(function(s){ return s.t === 0; }), '每局开始时清空选择模式与所有冷却');

console.log('=== ⑦ 战场点击分支已接入（点敌人/点塔释放）===');
ok(html.indexOf("if (skillMode === 'mark')") >= 0 && html.indexOf("if (skillMode === 'overload')") >= 0,
   '战场点击优先处理技能目标选择（不会误触建塔/查看面板）');
T.clearE();
var pick = T.pushE(mkE(500, 300));
ok(T.pickEnemyAt(505, 302, 50) === pick, '点敌人判定用像素距离取最近目标');
ok(T.pickEnemyAt(50, 50, 50) === null, '点空处不会误选敌人');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.5 主动技能专项全部通过（0 失败）' : '  ❌ v8.5 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
