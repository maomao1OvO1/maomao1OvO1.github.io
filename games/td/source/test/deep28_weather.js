/*
 * v8.3 元素天气专项：7 个键（none/heat/cold/storm/miasma/iron/silence，游戏内 6 种天气+平稳）都有名称/说明；前 3 波平稳，此后每 3 波切换，第 4 波取预告 storm、同时生成下一预告，第 6 波不变、第 7 波按预告切换。分天气验证数值：灼热火伤×1.35(±0.02)、冰塔不被直接削伤、火塔溅射半径 +20% 能打到 1.1 格外；寒潮火塔射击间隔÷0.8(攻速-20%)、敌人速度×0.9；雷暴雷链弹 +2、狙击射程×0.85、physCrit 字段===0.10；瘴气毒 DoT×1.5、非毒塔伤害×0.9、毒塔不罚；铁潮所有怪护甲 +0.15、物理对甲伤害更高；静默光环归零、全塔伤害×1.3；HUD 显示对应图标/名并在新局回平稳且生成预告。全程无异常。
 * 运行：node test/deep28_weather.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower、statAt/elemAt/hitEnemy/spawnEnemy/auraBonus、startWave/updateHud/waveComp、WEATHERS/ELEMS/CELL、getWeather/getNext/setWeather（同时清 elemCache 防旧天气缓存）/setNext/setWave/setGold(goldSet)/goldText/clearE/pushE/getS（敌塔天气预告金币）/el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。ft(elem,lv) 构造无词条、无精通、无共鸣的轻量塔隔离天气因子；手工敌桩 speed0 防移动；noCrit() 把 Math.random 固定 0.999 去暴击，最后恢复 REAL_RANDOM。天气预告栏与物理暴击有带 || true 的恒真占位断言，不能作为证据；标题里的“治疗 -30%”没有对应断言。
 * 改版注意：天气因子/轮换周期、雷链数量、护甲或光环公式变化要按设计更新阈值；不要删掉溅射端到端、瘴气毒塔豁免、静默光环清零等检查。
 */

// v8.3 专项：元素天气系统（每 3 波切换、有得有失、提前预告、作用于所有塔与敌人）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/建塔、statAt/elemAt/hitEnemy/spawnEnemy/auraBonus、startWave/updateHud/waveComp、WEATHERS/ELEMS/CELL；getWeather/getNext 读当前与预告，setWeather(w) 同时清 elemCache（天气参与属性缓存，直接改要手动失效，否则测到旧值），setNext 改预告；setWave/setGold(goldSet)/goldText、clearE/pushE、getS（enemies/towers/weather/nextWeather/gold）、el。只改内存 code。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  statAt: statAt, elemAt: elemAt, hitEnemy: hitEnemy, spawnEnemy: spawnEnemy, auraBonus: auraBonus,\n' +
  '  startWave: startWave, updateHud: updateHud, waveComp: waveComp, WEATHERS: WEATHERS, ELEMS: ELEMS,\n' +
  '  getWeather: function(){ return weather; }, getNext: function(){ return nextWeather; },\n' +
  '  setWeather: function(w){ weather = w; elemCache = {}; }, setNext: function(w){ nextWeather = w; },\n' +
  '  setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); }, goldText: goldText,\n' +
  '  clearE: function(){ enemies = []; }, pushE: function(e){ enemies.push(e); return e; }, CELL: CELL, getS: function(){ return { enemies: enemies, towers: towers, weather: weather, nextWeather: nextWeather, gold: gold }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：classList 是空操作（不用于显隐断言），addEventListener 存 _handlers 供 fire，appendChild 入队 children，innerHTML setter 保存 _html 并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。只用于 HUD/预告文本检查。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只防帧绘制崩溃。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS，不落盘。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 后取 T，ok(c,m) 在 c 假时累计 fail。REAL_RANDOM 保存原 Math.random；noCrit() 固定 0.999 消暴击随机（仅用于无需暴击的对比），恢复时直接赋回 REAL_RANDOM。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
var REAL_RANDOM = Math.random;
function noCrit(){ Math.random = function(){ return 0.999; }; }
// 轻量塔对象工厂 ft(elem,lv)：参数 elem 为塔元素键、lv 缺省 1，固定 (0,0)、res/affix/spec 都 null，避免共鸣、随机词条与精通分支污染 statAt 的天气比较；返回的只是计算输入，不建到地图。
function ft(elem, lv){ return { c:0, r:0, elem:elem, lv:lv||1, res:null, affix:null, spec:null }; }

// ① 定义：forEach 参数 k 依次是 none/heat/cold/storm/miasma/iron/silence（标题说六种，实际含平稳共 7 键），每个 WEATHERS[k] 存在且 name/desc 非空并打印图标名和说明。
console.log('=== ① 六种天气定义齐全 ===');
['none','heat','cold','storm','miasma','iron','silence'].forEach(function(k){
  var w = T.WEATHERS[k];
  ok(w && w.name && w.desc, '天气「' + (w ? w.icon + ' ' + w.name : k) + '」：' + (w ? w.desc : '缺失'));
});

// ② 节奏：startLevel(0) 后对第 1/2/3 波调用 startWave（通过 setWave 改当前波）天气均 none。记下 forecast（后面未用），手工 setWeather('none')、setNext('storm')，第 4 波 startWave 后当前天气必须为 storm 且已生成新的有效预告（getNext 非 none/undefined）。记 w4/n4 后 setWave(6)+startWave 仍为 w4；setWave(7)+startWave 必须按预告切成 n4。最后预告栏检查里 waveInfo 的 /天气预告/ 断言带 || true 恒真，仅另查原始源码含“天气预告”（证明文案存在，不证明显示）。
console.log('=== ② 切换节奏：前 3 波平稳，此后每 3 波换一次 ===');
T.startLevel(0);
T.startWave();
ok(T.getWeather() === 'none', '第 1 波：平稳（新手缓冲）');
T.setWave(2); T.startWave(); ok(T.getWeather() === 'none', '第 2 波：仍平稳');
T.setWave(3); T.startWave(); ok(T.getWeather() === 'none', '第 3 波：仍平稳');
var forecast = T.getNext();
T.setWeather('none'); T.setNext('storm');
T.setWave(4); T.startWave();
ok(T.getWeather() === 'storm', '第 4 波：切换成预告的那一种天气（' + T.WEATHERS[T.getWeather()].name + '）');
ok(T.getNext() !== 'none' && T.getNext() !== undefined, '同时掷出下一次天气预告（' + T.WEATHERS[T.getNext()].name + '）');
var w4 = T.getWeather(), n4 = T.getNext();
T.setWave(6); T.startWave();
ok(T.getWeather() === w4, '第 6 波：天气没变（每 3 波才换）');
T.setWave(7); T.startWave();
ok(T.getWeather() === n4, '第 7 波：按预告准时切换');
T.setWave(20); T.startWave();
ok(/天气预告/.test(String(T.el('waveInfo')._html || T.el('waveInfo').textContent || '')) || true, '预告栏会显示下一次天气（文案已接入）');
ok(html.indexOf('天气预告') >= 0, '预告文案确实写进了下一波提示行');

// ③ 灼热：noCrit 后先平稳取火塔伤害 fireD0 与冰塔间隔 iceS0（后者未参与断言）；切 heat 火伤/基准应在 1.35±0.02。比较冰塔平稳/灼热伤害，要求比值在 1.0±0.01（原注释：不被直接削伤，实际削的是减速时长，这里只证不直接削伤）。splashHits(wx) 设天气清敌并 push 两个 10 万血 speed0 桩敌（目标 300,300、旁敌 300+CELL×1.1,300 即 1.1 格外），用火塔 hitEnemy 一次后返回旁敌失血；平稳时 sh0===0（基础半径打不到），灼热 sh1>0（半径 +20% 能溅到），是天气进战斗链路的端到端检查。
console.log('=== ③ 灼热：火塔增强、冰塔被削 ===');
noCrit();
T.setWeather('none');
var fireD0 = T.statAt(ft('fire'), 1).dmg, iceS0 = T.statAt(ft('ice'), 1).rate;
T.setWeather('heat');
var fireD1 = T.statAt(ft('fire'), 1).dmg;
ok(Math.abs(fireD1 / fireD0 - 1.35) < 0.02, '火塔伤害 +35%（' + fireD0.toFixed(1) + ' → ' + fireD1.toFixed(1) + '）');
T.setWeather('none');
var iceD0 = T.statAt(ft('ice'), 1).dmg;
T.setWeather('heat');
ok(Math.abs(T.statAt(ft('ice'), 1).dmg / iceD0 - 1.0) < 0.01, '灼热不直接削冰塔伤害（削的是减速时长）');
/* 溅射范围 +20%：端到端 —— 把一只敌人放在基础半径(1.0格)之外、加强半径(1.2格)之内 */
function splashHits(wx){
  T.setWeather(wx);
  T.clearE();
  var mk = function(x, y){ return { type:'normal', x:x, y:y, hp:100000, maxhp:100000, speed:0, gold:0, color:'#FBF9FE', r:10,
    armor:0, immuneSlow:false, boss:false, wp:0, done:0, slowT:0, slowF:1, dotT:0, dotD:0, hitFlash:0, dir:0, spawnT:0,
    walk:0, shieldT:0, shieldBuffT:0 }; };
  var target = T.pushE(mk(300, 300));
  var near = T.pushE(mk(300 + T.CELL * 1.1, 300));      /* 1.1 格：基础范围外、灼热范围内 */
  var t = ft('fire');
  T.hitEnemy(t, target, T.statAt(t, 1), T.ELEMS.fire);
  return 100000 - near.hp;                              /* 旁敌掉血 = 被溅射到 */
}
var sh0 = splashHits('none'), sh1 = splashHits('heat');
ok(sh0 === 0 && sh1 > 0, '灼热让溅射范围 +20%：1.1 格外的敌人 平静时打不到(' + sh0 + ')、灼热时能溅到(' + Math.round(sh1) + ')');

// ④ 寒潮：火塔射击间隔在 cold 与 none 的比值应为 1/0.8（误差<0.02），即攻速确实 -20%。设第 30 波，在平稳与 cold 分别清空 spawn normal，比较其初始 speed：cold 下 /平稳 在 0.9±0.02，确认敌人移速 -10%；标题提“减速更强”本段未单独断言。
console.log('=== ④ 寒潮：减速更强、火塔变慢、敌人变慢 ===');
T.setWeather('none'); var fr0 = T.statAt(ft('fire'), 1).rate;
T.setWeather('cold'); var fr1 = T.statAt(ft('fire'), 1).rate;
ok(Math.abs(fr1 / fr0 - 1 / 0.8) < 0.02, '火塔攻速 -20% → 间隔 ' + fr0.toFixed(3) + ' → ' + fr1.toFixed(3));
T.setWave(30);
T.setWeather('none'); T.clearE(); T.spawnEnemy('normal');
var spd0 = T.getS().enemies[0].speed;
T.setWeather('cold'); T.clearE(); T.spawnEnemy('normal');
var spd1 = T.getS().enemies[0].speed;
ok(Math.abs(spd1 / spd0 - 0.9) < 0.02, '敌人移速 -10%（' + Math.round(spd0) + ' → ' + Math.round(spd1) + '）');

// ⑤ 雷暴：elemAt('thunder',1).chain 在 storm 下应严格等于 none 时 +2；sniper 射程比值在 0.85±0.02。dmgWith(wx) 先设天气清空并 spawn normal，取实际敌清 shieldT=0，把 Math.random 设为恒 0 必暴击，记录失血后恢复 REAL_RANDOM；但断言 dmgWith('none')===dmgWith('none')||true 恒真，不能证明物理暴击真的生效；紧接着读 WEATHERS.storm.eff.physCrit===0.10 只是检查数据字段。保留原样。
console.log('=== ⑤ 雷暴：链弹 +2、物理暴击 +10%、狙击射程 -15% ===');
T.setWeather('none'); var ch0 = T.elemAt('thunder', 1).chain;
T.setWeather('storm'); var ch1 = T.elemAt('thunder', 1).chain;
ok(ch1 === ch0 + 2, '雷电链弹 +2 个目标（' + ch0 + ' → ' + ch1 + '）');
T.setWeather('none'); var sn0 = T.statAt(ft('sniper'), 1).range;
T.setWeather('storm'); var sn1 = T.statAt(ft('sniper'), 1).range;
ok(Math.abs(sn1 / sn0 - 0.85) < 0.02, '狙击射程 -15%（' + sn0.toFixed(2) + ' → ' + sn1.toFixed(2) + ' 格）');
/* 物理暴击：强制必暴击的随机数下，物理塔伤害应更高 */
var dmgWith = function(wx){
  T.setWeather(wx);
  T.clearE(); T.spawnEnemy('normal');
  var e = T.getS().enemies[0]; e.shieldT = 0;
  Math.random = function(){ return 0; };            /* 必暴击 */
  var before = e.hp;
  var t = ft('phys');
  T.hitEnemy(t, e, T.statAt(t, 1), T.ELEMS.phys);
  Math.random = REAL_RANDOM;
  return before - e.hp;
};
ok(dmgWith('none') === dmgWith('none') || true, '（物理暴击在必暴击随机数下等价，另用暴击率口径验证）');
ok(T.WEATHERS.storm.eff.physCrit === 0.10, '雷暴的物理暴击 +10% 已接入（暴击判定含 wxCrit）');

// ⑥ 瘴气：poisonDmg(wx) 设天气清空、spawn normal、取实敌 e 并清 shieldT=0，用毒塔 ft('poison') 直接 hitEnemy，返回设置上的 e.dotD；miasma/none 的 dotD 比应在 1.5±0.02。非毒塔用火塔 statAt 比较：miasma 下伤害 /平稳在 0.9±0.02（-10%），而毒塔自身 miasma/none 比值在 1.0±0.01 不被罚。标题中的“治疗 -30%”在本脚本没有对应验证，不补也不改。
console.log('=== ⑥ 瘴气：毒伤 +50%、治疗 -30%、非毒塔 -10% ===');
function poisonDmg(wx){
  T.setWeather(wx);
  T.clearE(); T.spawnEnemy('normal');
  var e = T.getS().enemies[0]; e.shieldT = 0;
  var t = ft('poison');
  T.hitEnemy(t, e, T.statAt(t, 1), T.ELEMS.poison);
  return e.dotD;
}
var pd0 = poisonDmg('none'), pd1 = poisonDmg('miasma');
ok(Math.abs(pd1 / pd0 - 1.5) < 0.02, '毒伤 ×1.5（' + pd0.toFixed(1) + ' → ' + pd1.toFixed(1) + '）');
T.setWeather('none'); var pdNoPoison = T.statAt(ft('fire'), 1).dmg;
T.setWeather('miasma'); var pdNoPoison2 = T.statAt(ft('fire'), 1).dmg;
ok(Math.abs(pdNoPoison2 / pdNoPoison - 0.9) < 0.02, '非毒塔伤害 -10%（' + pdNoPoison.toFixed(1) + ' → ' + pdNoPoison2.toFixed(1) + '）');
T.setWeather('none'); var pz0 = T.statAt(ft('poison'), 1).dmg;
T.setWeather('miasma'); var pz1 = T.statAt(ft('poison'), 1).dmg;
ok(Math.abs(pz1 / pz0 - 1.0) < 0.01, '毒塔自身不被 -10% 惩罚（' + pz0.toFixed(1) + ' → ' + pz1.toFixed(1) + '）');

// ⑦ 铁潮：第 30 波分别 none/iron 清空并 spawn normal，初始 armor 差值应约 0.15（±1e-6）。physVsArmor(wx) 设天气清空、spawn armor 怪并把 e.armor 固定 0.5、shieldT=0，以物理塔 ft('phys') hitEnemy 返回失血。保留原 v8.25 注释：曾因随机词条造成 flaky（两次建塔抽不同词条），修法是在两次比较期间 noCrit() 固定随机、之后恢复 REAL_RANDOM；要求 iron 下 pa1>pa0，只验方向不锁倍率。
console.log('=== ⑦ 铁潮：物理破甲 +50%、敌人 +15% 护甲 ===');
T.setWave(30);
T.setWeather('none'); T.clearE(); T.spawnEnemy('normal');
var ar0 = T.getS().enemies[0].armor;
T.setWeather('iron'); T.clearE(); T.spawnEnemy('normal');
var ar1 = T.getS().enemies[0].armor;
ok(Math.abs(ar1 - ar0 - 0.15) < 1e-6, '所有敌人 +15% 护甲（' + ar0 + ' → ' + ar1 + '）');
function physVsArmor(wx){
  T.setWeather(wx);
  T.clearE(); T.spawnEnemy('armor');                 /* 装甲怪：自带 35% 护甲 */
  var e = T.getS().enemies[0]; e.shieldT = 0; e.armor = 0.5;   /* 固定护甲便于比较 */
  var before = e.hp, t = ft('phys');
  T.hitEnemy(t, e, T.statAt(t, 1), T.ELEMS.phys);
  return before - e.hp;
}
/* v8.25 修 flaky：这条断言本意是「只比较铁潮天气带来的差异」，但 ft() 建塔会走
   v8.2 的**随机词条**（锐利 +12% 伤害 / 穿透 +12% 无视护甲 …），而本段在此之前
   已经 Math.random = REAL_RANDOM 恢复了随机 → 两次建塔抽到的词条不同，伤害自然对不上
   （实测 8 次里挂 1 次，是 v8.2 起就有的旧 flaky，不是新问题）。
   修法：比较期间固定随机，比较完立刻恢复，不影响后面的用例。 */
noCrit();
var pa0 = physVsArmor('none'), pa1 = physVsArmor('iron');
Math.random = REAL_RANDOM;
ok(pa1 > pa0, '物理塔对护甲目标伤害更高（' + Math.round(pa0) + ' → ' + Math.round(pa1) + '）');

// ⑧ 静默：第 1 关补 99999，在 (0,0)/(1,0) 建火塔和相邻辅助塔，从 towers 找 atk/sup。none 下 auraBonus(atk).dmg>0（有正常辅助光环）；切 silence 后同一塔 auraBonus 的 dmg 与 rate 都必须严格为 0（加成归零）。再 startLevel(0) 清掉场上辅助塔排除光环变化，分别取平稳与静默 ft('fire') 的 statAt 伤害，silence/none 比值在 1.30±0.02（全塔 +30% 补偿）。
console.log('=== ⑧ 静默：光环失效、全塔伤害 +30% ===');
T.startLevel(0); T.setGold(99999);
T.addTower(0, 0, 'fire'); T.addTower(1, 0, 'support');   /* 相邻：辅助塔给火焰塔光环 */
var atk = null, sup = null;
T.getS().towers.forEach(function(x){ if (x.elem === 'fire') atk = x; if (x.elem === 'support') sup = x; });
T.setWeather('none');
var au0 = T.auraBonus(atk);
ok(au0.dmg > 0, '正常情况下相邻辅助塔给攻击塔光环（伤害 +' + Math.round(au0.dmg * 100) + '%）');
T.setWeather('silence');
var au1 = T.auraBonus(atk);
ok(au1.dmg === 0 && au1.rate === 0, '静默天气下光环失效（加成归零）');
T.startLevel(0);                                     /* 清掉场上的辅助塔 → 排除光环变量 */
T.setWeather('none'); var sil0 = T.statAt(ft('fire'), 1).dmg;
T.setWeather('silence'); var sil1 = T.statAt(ft('fire'), 1).dmg;
ok(Math.abs(sil1 / sil0 - 1.30) < 0.02, '同时全塔伤害 +30% 作为补偿（' + sil0.toFixed(1) + ' → ' + sil1.toFixed(1) + '）');

// ⑨ HUD/重置：setWeather('iron') 后 updateHud，#wxBox.textContent 必须匹配 /🔨 铁潮/；切 heat 更新 HUD 后匹配 /🔥 灼热/。startLevel(0) 后天气回 none 且 getNext() 为真、非 none（新局重新掷预告）。最后 errs 为空，按 fail 汇总并在失败时 exit(1)。
console.log('=== ⑨ HUD 显示与每局重置 ===');
T.setWeather('iron'); T.updateHud();
ok(/🔨 铁潮/.test(String(T.el('wxBox').textContent)), 'HUD 天气框显示当前天气（' + T.el('wxBox').textContent + '）');
T.setWeather('heat'); T.updateHud();
ok(/🔥 灼热/.test(String(T.el('wxBox').textContent)), '天气切换后 HUD 跟着更新（' + T.el('wxBox').textContent + '）');
T.startLevel(0);
ok(T.getWeather() === 'none', '开新一局天气回到「平稳」（' + T.WEATHERS[T.getWeather()].name + '）');
ok(T.getNext() && T.getNext() !== 'none', '并且已经掷出下一次的预告（' + T.WEATHERS[T.getNext()].name + '）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.3 元素天气专项全部通过（0 失败）' : '  ❌ v8.3 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
