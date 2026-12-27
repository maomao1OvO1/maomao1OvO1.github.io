/*
 * v6 炮塔定位重构 + 狙击/榴弹新塔专项：① 9 座塔（含旧标题的“八塔”及后加机枪）角色字段 role/soloStar/groupStar/fx 完整，旧八塔角色与星级对照表（支持为 0 星不评级），建塔面板 9 张卡含狙击/榴弹；物理塔 antiArmor0.35、火溅射 1.0×0.6、毒 dotR1.2/dot10/dotT3、雷 chain5×0.85、冰 slowR1.0/slow0.5、狙击射程4.5/highValue、榴弹 2.2×0.45 等新字段与专属造型分支。② 物理 antiArmor 有甲 ×1.35 与基础护甲 0.65 合乘、无甲不变、前后比严格 0.65×1.35（1e-6）。③ 火塔一发主目标掉血、0.9 格内副目标掉 60%±1e-6、1.4 格不吃、产生扩散圈；火冰热震 res.splash1.0 与 def 溅射共存，0.9/1.4 格副目标都吃热震 100%（半径 1.5）。④ 毒范围 1.2 格内 Armor 主目标与 1.1 格副目标 dotD10、1.5 格不中毒，0.52 秒毒掉 4~7、装甲怪护甲仍 0.35 但按全额毒伤；100x 下 2 帧把 3 秒毒伤全结算（与 1x 合计≈30±1.5）且 dotT 归零。⑤ 冰主/副目标（0.95 格）slowF≤0.5、1.6 格不变。⑥ 雷一炮命中 5 个桩敌，连续两跳伤害比≈0.85（±0.02）。⑦ 狙击优先 healer/elite/boss（即使诱饵更靠基地），无高价值目标回原规则打更靠前者，基础伤害 95。⑧ 榴弹主目标直击、2.0 格副目标 45%±1e-6、2.35 格不吃、直击<15。⑨ 五个新共鸣（燃烧弹 mortar+fire 双方标签/splashBurn8、毒气弹 mortar+poison、冰爆 mortar+ice splashSlow0.5、电磁狙击 sniper+thunder dmgMul≥1.6/pierceFull、破甲弹 sniper+phys armorBreak1.4），燃烧弹与冰爆实际给 1.5 格副目标上 dotD8/减速；既有热震/电磁炮/增幅场不丢。⑩ 八种塔混建≥30 座跑多波击杀>0/波次≥2/选卡≥3、命中圈池≤60、无异常。
 * 运行：node test/deep13_towers.js game.html（process.argv[2] 为角色补丁/构建后的单文件 HTML，必需；旧用法里的 work/t_role.html 是开发期样例文件）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas；eval 前设 global.WX_LOCK='none' 锁平稳天气隔离塔数值。内存注入 window.__T 导出 startLevel/frame/addTower/spawnEnemy、ELEMS/ENEMIES、statAt/hitEnemy/resonanceOf/updateEnemies/openBuild/towerStat/isPath/cx/cy、cell() 返回 CELL、stopWaves 禁自动波次、setSpeed 写 speedMul、getS（金币/血量/波次/敌塔/运行/击杀/rings/parts/beams）与 el，不写文件。
 * 判定：ok 累计 fail，但本脚本末尾没有按 fail 设置退出码，必须看控制台 ❌ 与总结；near(a,b,e) 为绝对差 ≤e，伤害精确比较用 1e-6，倍速毒伤容差 1.5、雷衰减 0.02。oneTower 关闭自动波次并清掉随机词条/精通分支，保证可复现；makeEnemy 用手工坐标/血量/清护盾等构造受控靶。
 * 可疑点：毒塔测试 oneTower('poison', 8, 13) 的 r=13 超出 10 行网格（0..9），若 addTower 校验越界会没有塔并引发后续异常；请留意运行结果，本轮只注释不改坐标。另伤害断言 (dmg/(1/(1/rate))) 为无意义恒等算术，只后面的 ===95 有效。
 * 改版注意：塔基础值、共鸣效果、星级/定位、网格或防重复命中接口变化时按真实设计更新；不要放宽精确倍率或删范围外/低伤等反例来避错。
 */

// v6 炮塔定位重构 + 新增 2 塔（狙击 / 榴弹）专项验证
// 用法: node test/deep13_towers.js work/t_role.html
// 【2026-12-27 注】上面旧用法里的 work/t_role.html 是开发期样例文件，现仓库已不再提供；现在请传构建后的单文件 HTML，即 node test/deep13_towers.js game.html（参数仍是 argv[2]，脚本行为不变）。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/建塔/刷怪、ELEMS/ENEMIES、statAt/hitEnemy（可传最后一个参数控制附加效果？原测试都显式传 false）/resonanceOf/updateEnemies/openBuild/towerStat/isPath/cx/cy、cell() 返回 CELL、stopWaves（测试辅助：waveActive=false、清 spawnQueue/curGroup、waveBreak=99999 停自动波次）、setSpeed 写 speedMul、getS 快照（金币/血/波次/敌塔/运行/击杀/rings/parts/beams）、setGold 与 el；只改内存 code。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, addTower: addTower, spawnEnemy: spawnEnemy,\n' +
  '  ELEMS: ELEMS, ENEMIES: ENEMIES, statAt: statAt, hitEnemy: hitEnemy, resonanceOf: resonanceOf,\n' +
  '  updateEnemies: updateEnemies, openBuild: openBuild, towerStat: towerStat, isPath: isPath,\n' +
  '  cx: cx, cy: cy, cell: function(){ return CELL; },\n' +
  '  stopWaves: function(){ waveActive = false; spawnQueue = []; curGroup = null; waveBreak = 99999; },\n' +
  '  setSpeed: function(v){ speedMul = v; },\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    running: running, kills: kills, rings: rings, parts: parts, beams: beams }; },\n' +
  '  setGold: function(v){ gold = v; }, el: function(id){ return document.getElementById(id); } };\n' + marker);
// 保留原注释：在 eval 之前把全局天气锁设为 none，让后续开局天气修正固定为平稳，隔离天气对塔数值的影响；这是测试环境开关，不是游戏源文件改动。
global.WX_LOCK = 'none';   /* v8.3：本专项验证塔本身数值，锁掉元素天气避免干扰 */
// errors 收集未捕获异步异常（消息与调用位置），最后汇总并要求为空。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真实增删 hidden 标志，appendChild 追加 children，addEventListener 存 _handlers 供 fire 派发，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空子节点。只够运行 UI/选卡流程，不模拟真实排版。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'', value:'',
    width:800, height:600, offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600,
    _hidden:false, _handlers:{},
    classList:{ add:function(c){ if(c==='hidden') el._hidden=true; }, remove:function(c){ if(c==='hidden') el._hidden=false; },
      contains:function(c){ return c==='hidden'?el._hidden:false; } },
    appendChild:function(c){ this.children.push(c); return c; },
    addEventListener:function(t, fn){ el._handlers[t] = fn; },
    fire:function(t){ if (el._handlers[t]) el._handlers[t]({ stopPropagation:function(){}, target:el }); },
    removeEventListener:function(){}, setPointerCapture:function(){}, remove:function(){},
    closest:function(){ return null; }, contains:function(){ return false; }, getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  Object.defineProperty(el, 'innerHTML', { get:function(){ return el._html; },
    set:function(v){ el._html = v; el.children = []; } });
  return el;
}
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余为空函数；set 忽略写入返回 true。只保证绘制不崩，不量像素。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/localStorage（恒 null）/performance/requestAnimationFrame/alert 为最小桩。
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
// 跳过开场弹层后 eval 源码，加载失败打印并 exit(1)；取 window.__T，定义 fail、ok(c,msg)（失败累计）、near(a,b,e)（绝对差≤e）、CLK=9e6、step(n)（每帧 +16.7ms 调 T.frame，n 为帧数）、CELLPX=T.cell() 像素格宽。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
function near(a, b, e){ return Math.abs(a - b) <= e; }
var CLK = 9e6;
function step(n){ for (var i = 0; i < n; i++){ CLK += 16.7; T.frame(CLK); } }
var CELLPX = T.cell();

// —— 工具：建一座塔（清场后），返回塔对象 ——
// oneTower(elem,c,r) 建受控单塔：参数 elem 为塔键、c/r 为格子坐标；startLevel(0) 重开普通第 1 关、stopWaves() 关自动波次、setGold(99999) 提供资金，addTower 后取 towers 末项 t2；保留原 v8.4 注释：v8.2 起每塔随机抽词条（可能 +8% 暴击等）会致精确数值偶发失败，这里把 affix/spec 置 null，只测塔本身机制。返回塔对象（建塔失败会是 undefined，后续访问会暴露）。
function oneTower(elem, c, r){
  T.startLevel(0); T.stopWaves(); T.setGold(99999);   // 关掉自动波次：用例只验证塔本身的行为
  T.addTower(c, r, elem);
  var tw = T.getS().towers;
  var t2 = tw[tw.length - 1];
  /* v8.4：v8.2 起每座塔会随机抽「词条」（可能带 +8% 暴击等）→ 会让精确数值断言偶发失败，
     本用例只验证塔本身的机制，所以把词条与精通分支清掉，保证可复现 */
  if (t2){ t2.affix = null; t2.spec = null; }
  return t2;
}
// —— 工具：造一只可控的怪 ——
// makeEnemy(type,x,y,hp) 造受控靶：参数类型、像素坐标与固定血量；spawnEnemy(type) 后取最后一只 e，覆盖 x/y/hp/maxhp；把 shieldT/shieldBuffT/spawnT 归零、slowT0/slowF1（未减速）、dotT0/dotD0（未中毒）去掉出生护盾/减速/持续伤害干扰，让后续失血直接归因于被验证的塔。返回对象引用（不复制）。dmgTo(e,hp0) 返回 hp0−e.hp 即本次失血。
function makeEnemy(type, x, y, hp){
  var es = T.getS().enemies;
  T.spawnEnemy(type);
  var e = es[es.length - 1];
  e.x = x; e.y = y; e.hp = hp; e.maxhp = hp;
  e.shieldT = 0; e.shieldBuffT = 0; e.spawnT = 0; e.slowT = 0; e.slowF = 1; e.dotT = 0; e.dotD = 0;
  return e;
}
function dmgTo(e, hp0){ return hp0 - e.hp; }

// ① 字段/面板：KEYS 列旧八塔键；先断言 Object.keys(ELEMS).length===9（后来新增第 9 塔，消息仍沿用“八塔”）。ROLE 期望 fire 溅射/ice 控场/thunder 链式/poison 持续/phys 单体/support 光环/sniper 点杀/mortar 范围；STAR 给出每个旧八塔的 [soloStar,groupStar]。KEYS 循环检查 k 塔 d 的 role 非空字符串、solo/groupStar 为数字、fx 文案长度>4；再逐个比对 ROLE 精确值、STAR 精确对（sniper [5,1]、mortar [1,5] 等）；support 两项都为 0（不攻击不评级）。第 1 关补 99999 后 openBuild(2,2,100,100)，#sel.innerHTML 里 data-mk= 次数必须 9 且含狙击/榴弹。
console.log('=== ① 八塔字段完整性（role / soloStar / groupStar）+ 面板 8 张卡 ===');
var KEYS = ['fire','ice','thunder','poison','phys','support','sniper','mortar'];
ok(Object.keys(T.ELEMS).length === 9, 'ELEMS 共 9 条塔（' + Object.keys(T.ELEMS).join('/') + '）');
var ROLE = { fire:'溅射', ice:'控场', thunder:'链式', poison:'持续', phys:'单体', support:'光环', sniper:'点杀', mortar:'范围' };
var STAR = { phys:[4,1], fire:[2,3], poison:[1,4], thunder:[1,4], ice:[1,2], sniper:[5,1], mortar:[1,5] };
KEYS.forEach(function(k){
  var d = T.ELEMS[k];
  ok(typeof d.role === 'string' && d.role.length > 0, k + ' 有 role = ' + d.role);
  ok(typeof d.soloStar === 'number' && typeof d.groupStar === 'number', k + ' 有 soloStar/groupStar = ' + d.soloStar + '/' + d.groupStar);
  ok(!!(d.fx && d.fx.length > 4), k + ' 有 fx 特效文案（图鉴自动收录）');
});
KEYS.forEach(function(k){
  ok(T.ELEMS[k].role === ROLE[k], k + ' role 定位正确 = ' + ROLE[k]);
});
Object.keys(STAR).forEach(function(k){
  ok(T.ELEMS[k].soloStar === STAR[k][0] && T.ELEMS[k].groupStar === STAR[k][1],
     k + ' 星级对单★' + STAR[k][0] + ' / 对群★' + STAR[k][1]);
});
ok(T.ELEMS.support.soloStar === 0 && T.ELEMS.support.groupStar === 0, '辅助塔不攻击 → 星级记 0（不参与对单/对群评级）');
T.startLevel(0); T.setGold(99999);
T.openBuild(2, 2, 100, 100);
var bh = T.el('sel').innerHTML;
ok((bh.match(/data-mk=/g) || []).length === 9, '建塔面板提供 9 种塔选项（' + (bh.match(/data-mk=/g) || []).length + '）');
ok(bh.indexOf('狙击') >= 0 && bh.indexOf('榴弹') >= 0, '面板含新增的狙击塔 / 榴弹塔');
// 塔机制数据（防字段改名/旧字段残留）：phys.pierce===undefined 且 antiArmor===0.35（旧 pierce 已移除改 antiArmor）；fire splashR1.0/splashK0.6；poison dotR1.2/dot10/dotT3.0；thunder chain5/chainK0.85；ice slowR1.0/slow0.5；sniper range4.5/highValue===true（优先高价值）；mortar splashR2.2/splashK0.45。所有值用严格 ===（浮点字面量是设计值）；源码必须同时出现 tw.elem === 'sniper'、tw.elem === 'mortar'（造型分支）与 elem === 'sniper'、elem === 'mortar'（炮口分支），只查字符串不能证明画得对。
console.log('--- 新旧机制字段 ---');
ok(T.ELEMS.phys.pierce === undefined && T.ELEMS.phys.antiArmor === 0.35, '物理塔：pierce 已移除，改为 antiArmor 0.35');
ok(T.ELEMS.fire.splashR === 1.0 && T.ELEMS.fire.splashK === 0.6, '火焰塔：splashR 1.0 / splashK 0.6');
ok(T.ELEMS.poison.dotR === 1.2 && T.ELEMS.poison.dot === 10 && T.ELEMS.poison.dotT === 3.0, '剧毒塔：dotR 1.2 / dot 10 × 3 秒');
ok(T.ELEMS.thunder.chain === 5 && T.ELEMS.thunder.chainK === 0.85, '雷电塔：chain 5 / 每跳衰减 0.85');
ok(T.ELEMS.ice.slowR === 1.0 && T.ELEMS.ice.slow === 0.5, '冰霜塔：slowR 1.0 / 减速 0.5');
ok(T.ELEMS.sniper.range === 4.5 && T.ELEMS.sniper.highValue === true, '狙击塔：射程 4.5 格 / highValue 优先锁高价值目标');
ok(T.ELEMS.mortar.splashR === 2.2 && T.ELEMS.mortar.splashK === 0.45, '榴弹塔：splashR 2.2 / splashK 0.45');
ok(html.indexOf("tw.elem === 'sniper'") >= 0 && html.indexOf("tw.elem === 'mortar'") >= 0
   && html.indexOf("elem === 'sniper'") >= 0 && html.indexOf("elem === 'mortar'") >= 0,
   'drawTowerBody / 炮口 都有狙击与榴弹专属造型分支');

// ② 物理破甲：oneTower('phys',0,0) 得 pt、pdef、pst=statAt(pt,1)；makeEnemy('armor',cx(2),cy(0),100000) 是自带 armor0.35 的靶 eArm，记 hp0 后 hitEnemy(pt,eArm,pst,pdef,false)（第 5 参数 false 按原测试传参，不启用额外暴击/随机）。失血 dArm 必须 near pst.dmg×(1−0.35)×1.35 误差 <1e-6；再用 normal 靶 dNo 严格≈pst.dmg，且 dArm/dNo 严格≈0.65×1.35，三条一起证明护甲系数与 antiArmor 对甲乘区都真的生效且无甲不加成。
console.log('=== ② 物理塔 antiArmor：有甲 ×1.35，无甲不变 ===');
var pt = oneTower('phys', 0, 0), pdef = T.ELEMS.phys, pst = T.statAt(pt, 1);
var eArm = makeEnemy('armor', T.cx(2), T.cy(0), 100000);      // armor 0.35
var hp0 = eArm.hp;
T.hitEnemy(pt, eArm, pst, pdef, false);
var dArm = dmgTo(eArm, hp0);
var wantArm = pst.dmg * (1 - 0.35) * 1.35;
ok(near(dArm, wantArm, 1e-6), '有甲目标伤害 = ' + dArm.toFixed(2) + '（期望 ' + wantArm.toFixed(2) + ' = 基础 ' + pst.dmg.toFixed(1) + ' × 0.65 护甲 × 1.35 antiArmor）');
var eNo = makeEnemy('normal', T.cx(0), T.cy(2), 100000);       // armor 0
var hp1 = eNo.hp;
T.hitEnemy(pt, eNo, pst, pdef, false);
var dNo = dmgTo(eNo, hp1);
ok(near(dNo, pst.dmg, 1e-6), '无甲目标伤害 = ' + dNo.toFixed(2) + '（= 基础 ' + pst.dmg.toFixed(1) + '，未被 antiArmor 改变）');
ok(near(dArm / dNo, 0.65 * 1.35, 1e-6), '有甲/无甲比 = ' + (dArm / dNo).toFixed(4) + '（= 0.65 × 1.35，护甲系数与 antiArmor 同时生效）');

// ③ 火溅射：oneTower('fire',0,0) 得 ft/fdef/fst；A=(cx(0),cy(0))、B 在右侧 CELLPX×0.9（0.9 格<1.0）、C 在 ×1.4（>1.0），都 normal 10 万血；hitEnemy(ft,A,fst,fdef,false) 一次。dA>0（主掉血），dB>0（范围内副目标也掉），dB/dA 必须严格 near 0.6（1e-6）；dC 必须严格 0（范围外不吃）；并检查 getS().rings 长度≥1，命中产生扩散圈特效对象，不只是数字。
console.log('=== ③ 火焰溅射：一发命中，1.0 格内两只都掉血，副目标约 60% ===');
var ft = oneTower('fire', 0, 0), fdef = T.ELEMS.fire, fst = T.statAt(ft, 1);
var A = makeEnemy('normal', T.cx(0), T.cy(0), 100000);
var B = makeEnemy('normal', T.cx(0) + CELLPX * 0.9, T.cy(0), 100000);       // 0.9 格 < 1.0 格
var C = makeEnemy('normal', T.cx(0) + CELLPX * 1.4, T.cy(0), 100000);       // 1.4 格 > 1.0 格（不该吃溅射）
var a0 = A.hp, b0 = B.hp, c0 = C.hp;
T.hitEnemy(ft, A, fst, fdef, false);
var dA = dmgTo(A, a0), dB = dmgTo(B, b0), dC = dmgTo(C, c0);
ok(dA > 0, '主目标掉血 ' + dA.toFixed(2));
ok(dB > 0, '1.0 格内的副目标也掉血 ' + dB.toFixed(2));
ok(near(dB / dA, 0.6, 1e-6), '副目标 = 主目标 × ' + (dB / dA).toFixed(4) + '（期望 0.6）');
ok(dC === 0, '1.4 格外的敌人不吃溅射（范围严格 1.0 格）');
ok(T.getS().rings.length >= 1, '命中点产生了扩散圈特效（rings = ' + T.getS().rings.length + '）');

// ③b 热震叠加：新关停波补金币，(0,0) 火塔与 (0,1) 冰塔相邻触发热震，ft2 为火塔；要求 ft2.res.splash===1.0 且 res.tags 含“热震”。在 (cx(3),cy(0)) 布置 S1，右侧 0.9 格 S2、1.4 格 S3（超出火塔 1.0 格但落在热震 1.5 格内），记三个血量 q1/q2/q3；hitEnemy(ft2,S1,statAt(ft2,1),ELEMS.fire,false) 后 e1/e2/e3 为失血。要求 e2/e1≈1.0（0.9 格副目标吃 100%，热震倍率未被火焰 0.6 覆盖降级）与 e3>0 且 e3/e1≈1.0（1.4 格也 100%，半径取 1.5，两套溅射共存取更优而非互斥），容差均 1e-6。
console.log('--- ③b 热震（res.splash）与新的 def.splashR 叠加共存（互不覆盖）---');
T.startLevel(0); T.stopWaves(); T.setGold(99999);
T.addTower(0, 0, 'fire'); T.addTower(0, 1, 'ice');          // 火 + 冰相邻 → 热震
var ft2 = T.getS().towers[0];
ok(ft2.res.splash === 1.0 && ft2.res.tags.indexOf('热震') >= 0, '火塔拿到热震（res.splash = ' + ft2.res.splash + '）');
var S1 = makeEnemy('normal', T.cx(3), T.cy(0), 100000);
var S2 = makeEnemy('normal', T.cx(3) + CELLPX * 0.9, T.cy(0), 100000);
var S3 = makeEnemy('normal', T.cx(3) + CELLPX * 1.4, T.cy(0), 100000);   // 超出火焰 1.0 格，落在热震 1.5 格内
var q1 = S1.hp, q2 = S2.hp, q3 = S3.hp;
T.hitEnemy(ft2, S1, T.statAt(ft2, 1), T.ELEMS.fire, false);
var e1 = q1 - S1.hp, e2 = q2 - S2.hp, e3 = q3 - S3.hp;
ok(near(e2 / e1, 1.0, 1e-6), '0.9 格内副目标吃 ' + Math.round(e2 / e1 * 100) + '%（热震倍率 1.0 生效，没有被火焰的 0.6 覆盖降级）');
ok(e3 > 0 && near(e3 / e1, 1.0, 1e-6), '1.4 格内副目标也吃 100%（半径取 1.5 格：两套溅射共存而非互相覆盖）');

// ④ 范围毒：oneTower('poison',8,13) 得 qt/qdef/qst（注意这里 r=13 超出 10 行网格，保留原始坐标；若建塔被拒 qt 将 undefined 并引发异常）；P1 armor 怪在 (cx(0),cy(0)) 作主目标、P2 normal 在右 1.1 格（<1.2）、P3 在 1.5 格（>1.2），都 10 万血。hitEnemy(qt,P1,qst,qdef,false) 后 P1、P2 的 dotT>0 且 dotD 严格≈10（容差 1e-6），P3.dotT===0（范围外不中毒）。记 h1/h2 后 step(32)≈0.52 秒，tick1/tick2 分别是两只的失血，应在 4~7 之间（10/秒×0.52≈5.2，按 dt 持续结算，非一次性）；P1 已掉血且 armor 仍为 0.35（装甲未被删，毒伤按全额 10/秒无视护甲）。
console.log('=== ④ 剧毒范围：1.2 格内两只都中毒，毒伤按 dt 结算且无视护甲 ===');
var qt = oneTower('poison', 8, 13), qdef = T.ELEMS.poison, qst = T.statAt(qt, 1);
var P1 = makeEnemy('armor', T.cx(0), T.cy(0), 100000);                        // 有护甲的怪也中毒
var P2 = makeEnemy('normal', T.cx(0) + CELLPX * 1.1, T.cy(0), 100000);        // 1.1 格 < 1.2 格
var P3 = makeEnemy('normal', T.cx(0) + CELLPX * 1.5, T.cy(0), 100000);        // 1.5 格 > 1.2 格
T.hitEnemy(qt, P1, qst, qdef, false);
ok(P1.dotT > 0 && near(P1.dotD, 10, 1e-6), '主目标中毒 dotD = ' + P1.dotD + ' / dotT = ' + P1.dotT);
ok(P2.dotT > 0 && near(P2.dotD, 10, 1e-6), '1.2 格内副目标同样中毒（dotD = ' + P2.dotD + '）');
ok(P3.dotT === 0, '1.5 格外的敌人不中毒（范围 1.2 格）');
var h1 = P1.hp, h2 = P2.hp;
step(32);                                                                     // ≈ 0.52 秒
var tick1 = h1 - P1.hp, tick2 = h2 - P2.hp;
ok(tick1 > 4 && tick1 < 7, '主目标 0.52 秒内被毒掉 ' + tick1.toFixed(2) + '（10/秒 × 0.52 ≈ 5.2，按 dt 增量结算）');
ok(tick2 > 4 && tick2 < 7, '副目标同样持续掉血 ' + tick2.toFixed(2) + '（范围毒也是 dt 通道）');
ok(P1.hp < h1 && P1.armor === 0.35, '毒伤无视护甲（装甲怪 armor=0.35 仍是全额 10/秒）');

// ④b 倍速毒伤：新 oneTower('poison',8,13)（同样越过网格行的可疑坐标），造 R1 并在 (cx(0),cy(0))，hitEnemy 上毒，记 r0hp。先 setSpeed(1) 跑 2 帧（≈0.033 秒）slowDmg=r0hp−R1.hp 应 <1（约 0.33，真实时间结算）；记 r1hp，setSpeed(100) 跑 2 帧（每帧约 1.67 秒，子步累计等于 10 秒游戏时间，但毒只持续 3 秒），恢复 1x 后 fastDmg=r1hp−R1.hp。要求 slowDmg+fastDmg 在 30±1.5（10/秒×3 秒毒伤全部结算，不因倍速丢 tick 或倍增），且 R1.dotT<=0（持续时间按 dt 递减到 0，未被倍速放大或跳过）。
console.log('--- ④b 倍速不变性：范围毒走 dt 增量，不依赖每帧调用次数 ---');
var qt2 = oneTower('poison', 8, 13);
var R1 = makeEnemy('normal', T.cx(0), T.cy(0), 100000);
T.hitEnemy(qt2, R1, T.statAt(qt2, 1), T.ELEMS.poison, false);
var r0hp = R1.hp;
T.setSpeed(1);
step(2);                                        // 1x：2 帧 ≈ 0.033 秒
var slowDmg = r0hp - R1.hp;
var r1hp = R1.hp;
T.setSpeed(100);
step(2);                                        // 100x：2 帧 = 10 秒游戏时间（子步 20 × 5 倍）
T.setSpeed(1);
var fastDmg = r1hp - R1.hp;
ok(slowDmg < 1, '1x 下 2 帧只结算 ' + slowDmg.toFixed(3) + ' 点毒伤（≈0.33，按真实时间）');
ok(near(slowDmg + fastDmg, 30, 1.5), '100x 下同 2 帧把 3 秒毒伤全部结算完（合计 ' + (slowDmg + fastDmg).toFixed(2) + ' ≈ 10/秒 × 3 秒 = 30）');
ok(R1.dotT <= 0, '毒持续时间按 dt 递减到 0（dotT = ' + R1.dotT.toFixed(2) + '），没有被倍速放大或跳过');

// ⑤ 冰减速：oneTower('ice',0,0) 得 it/idef/ist；I1 在 (cx(0),cy(0))、I2 在右 0.95 格（<1.0）、I3 在 1.6 格（>1.0），都 10 万血。hitEnemy 一次后 I1.slowF≤0.5+1e-9 且 slowT>0（主目标至少减速 50%），I2 同样 slowF≤0.5+1e-9 和 slowT>0（范围减速），I3.slowF 严格===1（范围外完全不减速）。
console.log('=== ⑤ 冰霜范围减速：1.0 格内两只 slowF 都下降 ===');
var it = oneTower('ice', 0, 0), idef = T.ELEMS.ice, ist = T.statAt(it, 1);
var I1 = makeEnemy('normal', T.cx(0), T.cy(0), 100000);
var I2 = makeEnemy('normal', T.cx(0) + CELLPX * 0.95, T.cy(0), 100000);
var I3 = makeEnemy('normal', T.cx(0) + CELLPX * 1.6, T.cy(0), 100000);
T.hitEnemy(it, I1, ist, idef, false);
ok(I1.slowF <= 0.5 + 1e-9 && I1.slowT > 0, '主目标 slowF = ' + I1.slowF + ' / slowT = ' + I1.slowT.toFixed(2));
ok(I2.slowF <= 0.5 + 1e-9 && I2.slowT > 0, '1.0 格内副目标 slowF 也下降 = ' + I2.slowF + '（范围减速）');
ok(I3.slowF === 1, '1.6 格外的敌人不受减速影响（范围 1.0 格）');

// ⑥ 雷链：oneTower('thunder',0,0) 得 tt/tdef/tst，先确认清场后敌人数为 0；chain 数组用 makeEnemy 造 5 只 10 万血 normal：主目标在 (cx(1),cy(1))，其余四只在右/下/左/上各 1.1 格，围绕主目标形成一跳链；before 记各原始血。step(1) 真正开一炮，统计失血>0 的只数 hitN 与失血列表 dmgList（顺序按 chain 数组顺序，不一定严格对应跳数顺序但对象固定）。要求 hitN===5（chain 5 → 主目标 + 4 跳），dmgList[1]/dmgList[0] 与 dmgList[2]/dmgList[1] 都应 near 0.85±0.02（前两跳每跳 ×0.85；未检验后续跳）。
console.log('=== ⑥ 雷电链弹：chain 5 打到 5 个目标，每跳衰减 0.85 ===');
var tt = oneTower('thunder', 0, 0), tdef = T.ELEMS.thunder, tst = T.statAt(tt, 1);
ok(T.getS().enemies.length === 0, '链弹用例开跑前战场已清空（不含波次怪）');
var chain = [];
var base = { x: T.cx(1), y: T.cy(1) };
chain.push(makeEnemy('normal', base.x, base.y, 100000));                       // 主目标
chain.push(makeEnemy('normal', base.x + CELLPX * 1.1, base.y, 100000));
chain.push(makeEnemy('normal', base.x, base.y + CELLPX * 1.1, 100000));
chain.push(makeEnemy('normal', base.x - CELLPX * 1.1, base.y, 100000));
chain.push(makeEnemy('normal', base.x, base.y - CELLPX * 1.1, 100000));
var before = chain.map(function(e){ return e.hp; });
step(1);                                                                       // 让塔真的开一炮
var hitN = 0, dmgList = [];
for (var ci = 0; ci < chain.length; ci++){
  var dd = before[ci] - chain[ci].hp;
  if (dd > 0){ hitN++; dmgList.push(dd); }
}
ok(hitN === 5, '一次开火命中 ' + hitN + ' 个目标（chain 5 → 主目标 + 4 跳）');
var expJump = 0.85;
var ratio1 = dmgList[1] / dmgList[0], ratio2 = dmgList[2] / dmgList[1];
ok(near(ratio1, expJump, 0.02), '第 1 跳衰减比 = ' + ratio1.toFixed(3) + '（期望 0.85，旧版 0.6）');
ok(near(ratio2, expJump, 0.02), '第 2 跳再衰减 = ' + ratio2.toFixed(3) + '（每跳 ×0.85）');

// ⑦ 狙击高价值：snipeCase(vipType,vipDone,decoyDone) 用 oneTower('sniper',0,0) 建孤立狙击塔；诱饵 normal 放 (cx(2),cy(0))、VIP 指定类型放 (cx(0),cy(2))（都在射程内），设定 done 进度（越大越靠基地），记两者血后 step(1)，返回 {vipHit,decoyHit,vip,decoy}。对 healer/elite/boss 三种 vipType 都设 vipDone=0、decoyDone=5000（普通诱饵更靠基地），仍要求 vipHit>0 且 decoyHit===0——优先高价值目标。再建新 sniper，nA 在 (cx(2),cy(0)) done100、nB 在 (cx(0),cy(2)) done9000，step(1) 应打更靠基地的 nB（nB.hp<原值且 nA 未变）。最后对 (ELEMS.sniper.dmg/(1/(1/rate)))>0 的算术是恒等无用检查，真正的断言是 ELEMS.sniper.dmg===95（只核伤害，攻速 2.6 秒只在消息里说明）。
console.log('=== ⑦ 狙击塔：优先医疗兵 / 精英队长 / BOSS，其余按原索敌规则 ===');
function snipeCase(vipType, vipDone, decoyDone){
  var st2 = oneTower('sniper', 0, 0);
  var decoy = makeEnemy('normal', T.cx(2), T.cy(0), 100000);
  var vip = makeEnemy(vipType, T.cx(0), T.cy(2), 100000);
  decoy.done = decoyDone; vip.done = vipDone;
  var d0 = decoy.hp, v0 = vip.hp;
  step(1);
  return { vipHit: v0 - vip.hp, decoyHit: d0 - decoy.hp, vip: vip, decoy: decoy };
}
var c1 = snipeCase('healer', 0, 5000);
ok(c1.vipHit > 0 && c1.decoyHit === 0, '同射程内「普通怪更靠近基地」时，狙击仍先打医疗兵（医疗兵掉血 ' + c1.vipHit.toFixed(0) + '，普通怪未掉血）');
var c2 = snipeCase('elite', 0, 5000);
ok(c2.vipHit > 0 && c2.decoyHit === 0, '优先锁定精英队长（掉血 ' + c2.vipHit.toFixed(0) + '）');
var c3 = snipeCase('boss', 0, 5000);
ok(c3.vipHit > 0 && c3.decoyHit === 0, '优先锁定 BOSS（掉血 ' + c3.vipHit.toFixed(0) + '）');
var st3 = oneTower('sniper', 0, 0);
var nA = makeEnemy('normal', T.cx(2), T.cy(0), 100000);
var nB = makeEnemy('normal', T.cx(0), T.cy(2), 100000);
nA.done = 100; nB.done = 9000;                                                  // 无高价值目标 → 按原规则打离基地近的
var n0a = nA.hp, n0b = nB.hp;
step(1);
ok(nB.hp < n0b && nA.hp === n0a, '没有高价值目标时，退回原索敌规则（打离基地最近的 B）');
ok((T.ELEMS.sniper.dmg / (1 / (1 / T.ELEMS.sniper.rate))) > 0 && T.ELEMS.sniper.dmg === 95, '狙击单体伤害 95 / 攻速 2.6 秒（对单★5 / 对群★1）');

// ⑧ 榴弹范围：oneTower('mortar',0,0) 得 mt/mdef/mst；M1 主目标 (cx(0),cy(0))、M2 右 2.0 格（<2.2）、M3 右 2.35 格（>2.2），10 万血 normal；记 m0/m02/m03 后 hitEnemy(mt,M1,mst,mdef,false)。要求主目标直击 dM1 near mst.dmg（1e-6）；M2 失血 >0 且 dM2/dM1≈0.45（1e-6）；M3 失血严格 0（范围严格 2.2 格）；dM1<15（单体直击极低，注释 1.8 秒一发≈6.7/秒，防新塔单体过强）。
console.log('=== ⑧ 榴弹塔：2.2 格内多目标受到 45% 伤害 ===');
var mt = oneTower('mortar', 0, 0), mdef = T.ELEMS.mortar, mst = T.statAt(mt, 1);
var M1 = makeEnemy('normal', T.cx(0), T.cy(0), 100000);
var M2 = makeEnemy('normal', T.cx(0) + CELLPX * 2.0, T.cy(0), 100000);          // 2.0 格 < 2.2 格
var M3 = makeEnemy('normal', T.cx(0) + CELLPX * 2.35, T.cy(0), 100000);         // 2.35 格 > 2.2 格
var m0 = M1.hp, m02 = M2.hp, m03 = M3.hp;
T.hitEnemy(mt, M1, mst, mdef, false);
var dM1 = m0 - M1.hp, dM2 = m02 - M2.hp, dM3 = m03 - M3.hp;
ok(near(dM1, mst.dmg, 1e-6), '主目标吃直击伤害 ' + dM1.toFixed(2));
ok(dM2 > 0 && near(dM2 / dM1, 0.45, 1e-6), '2.0 格内副目标 = 主目标 × ' + (dM2 / dM1).toFixed(4) + '（期望 0.45）');
ok(dM3 === 0, '2.35 格外的敌人不吃范围伤（半径严格 2.2 格）');
ok(dM1 < 15, '对单体极低：直击仅 ' + dM1.toFixed(1) + ' 伤害（1.8 秒一发 ≈ 6.7/秒）');

// ⑨ 新共鸣：pairTags(a,b) 开普通第 1 关、停波补 99999 金币，在 (0,0) 放 a、(0,1) 放 b，返回两塔各自 res 对象 {a:首塔, b:次塔}；hasTag(r,tag) 判断 r.tags 含 tag。新组合：mortar+fire → r.a/r.b 都含“燃烧弹”，r.a.splashBurn 严格===8（溅射区附加 8/秒×3 秒燃烧）；mortar+poison → “毒气弹”且复用毒 dot（splashDot）；mortar+ice → “冰爆”且 splashSlow===0.5（溅射区减速 0.5/1.6 秒）；sniper+thunder → “电磁狙击”且 pierceFull===true、dmgMul≥1.6；sniper+phys → “破甲弹”且 pierceFull===true、armorBreak===1.4。
console.log('=== ⑨ 5 组新共鸣：标签正确触发 + 既有 8 组回归 ===');
function pairTags(a, b){
  T.startLevel(0); T.stopWaves(); T.setGold(99999);
  T.addTower(0, 0, a); T.addTower(0, 1, b);
  var t0 = T.getS().towers[0], t1 = T.getS().towers[1];
  return { a: t0.res, b: t1.res };
}
function hasTag(r, tag){ return r && r.tags && r.tags.indexOf(tag) >= 0; }
var r1 = pairTags('mortar', 'fire');
ok(hasTag(r1.a, '燃烧弹') && hasTag(r1.b, '燃烧弹'), 'fire + mortar → 「燃烧弹」（双方都拿到标签 ' + r1.a.tags.join('/') + '）');
ok(r1.a.splashBurn === 8, '燃烧弹：溅射区附加 8/秒 × 3 秒 燃烧（splashBurn = ' + r1.a.splashBurn + '）');
var r2 = pairTags('mortar', 'poison');
ok(hasTag(r2.a, '毒气弹'), 'mortar + poison → 「毒气弹」（复用毒机制 dot ' + r2.a.splashDot + '/秒 × 3 秒）');
var r3 = pairTags('mortar', 'ice');
ok(hasTag(r3.a, '冰爆') && r3.a.splashSlow === 0.5, 'ice + mortar → 「冰爆」（溅射区减速 0.5 / 1.6 秒）');
var r4 = pairTags('sniper', 'thunder');
ok(hasTag(r4.a, '电磁狙击') && r4.a.pierceFull === true && r4.a.dmgMul >= 1.6,
   'sniper + thunder → 「电磁狙击」（伤害 +60% 且无视护甲，dmgMul = ' + r4.a.dmgMul + '）');
var r5 = pairTags('sniper', 'phys');
ok(hasTag(r5.a, '破甲弹') && r5.a.pierceFull === true && r5.a.armorBreak === 1.4,
   'sniper + phys → 「破甲弹」（无视护甲 + 对护甲目标 ×1.4）');
// 功能验证：燃烧弹 / 冰爆 真的作用到溅射区域
// 新共鸣的实战功能：bt 取到的是上组 phys+sniper 的塔（未使用），随后重建 mortar(0,0)+fire(0,1) 场景，bTower 为首塔；B1 主目标在 (cx(0),cy(0))、B2 右 1.5 格（在榴弹范围 2.2 内）；hitEnemy 后要求 B2.dotT>0 且 dotD≈8（1e-6），确认燃烧弹实际给旁敌挂上 8/秒燃烧而非只写标签。再重建 mortar+ice 场景，D1 主目标/D2 右 1.5 格，hitEnemy 后 D2.slowF≤0.5+1e-9 且 slowT>0（冰爆确实给溅射区挂减速）。
var bt = T.getS().towers[0];                                        // 上面最后一组是 phys+sniper，重建
T.startLevel(0); T.stopWaves(); T.setGold(99999);
T.addTower(0, 0, 'mortar'); T.addTower(0, 1, 'fire');
var bTower = T.getS().towers[0];
var B1 = makeEnemy('normal', T.cx(0), T.cy(0), 100000);
var B2 = makeEnemy('normal', T.cx(0) + CELLPX * 1.5, T.cy(0), 100000);
T.hitEnemy(bTower, B1, T.statAt(bTower, 1), T.ELEMS.mortar, false);
ok(B2.dotT > 0 && near(B2.dotD, 8, 1e-6), '燃烧弹生效：溅射区内的敌人被点燃 dotD = ' + B2.dotD + ' / dotT = ' + B2.dotT.toFixed(2));
T.startLevel(0); T.stopWaves(); T.setGold(99999);
T.addTower(0, 0, 'mortar'); T.addTower(0, 1, 'ice');
var iTower = T.getS().towers[0];
var D1 = makeEnemy('normal', T.cx(0), T.cy(0), 100000);
var D2 = makeEnemy('normal', T.cx(0) + CELLPX * 1.5, T.cy(0), 100000);
T.hitEnemy(iTower, D1, T.statAt(iTower, 1), T.ELEMS.mortar, false);
ok(D2.slowF <= 0.5 + 1e-9 && D2.slowT > 0, '冰爆生效：溅射区内的敌人被减速 slowF = ' + D2.slowF);
// 既有组合回归
// 旧组合回归：pairTags('fire','ice').a 含“热震”；sniper+thunder 含“电磁狙击”且 phys+thunder 含“电磁炮”（新组合没顶掉旧组合）；fire+support 含“增幅场”。只验标签，不重复验旧效果数值。
ok(hasTag(pairTags('fire', 'ice').a, '热震'), '既有组合回归：fire + ice = 热震');
ok(hasTag(pairTags('sniper', 'thunder').a, '电磁狙击') && hasTag(pairTags('phys', 'thunder').a, '电磁炮'),
   '既有组合回归：phys + thunder = 电磁炮（新组合没有顶掉旧组合）');
ok(hasTag(pairTags('fire', 'support').a, '增幅场'), '既有组合回归：攻击塔 + 辅助塔 = 增幅场');

// ⑩ 混建长跑：第 1 关给 999999 金币；先给 buffOv 加 hidden（保留原注释：桩默认 _hidden=false，必须先隐藏，只有真正弹选卡打开才算数，否则误点空气卡）。从 c<9、r<14 轮换八种塔建到 40 座（placed 计成功），guard<12000 帧且 cards<5 循环：每帧用 guard×16.7+5e7 作时间戳推进，若 buffOv 可见且 buffList 有子节点就点第一张卡并 cards++。要求 placed≥30（八种都能建成，防个别塔被拒导致循环没铺够）、击杀>0 且 wave≥2（真的在打并推波）、cards≥3（结算/强化流程正常）、rings.length≤60（命中圈特效池有上限不无限膨胀）、全程 errors 为空（若有逐条打印）。末尾只输出汇总，不设置退出码，必须看 ❌ 数。
console.log('=== ⑩ 稳定性：8 塔混建连跑多波 + 全程 0 报错 ===');
T.startLevel(0); T.setGold(999999);
T.el('buffOv').classList.add('hidden');      // 桩元素默认 _hidden=false，先置为隐藏，只有真弹卡才算数
var placed = 0, elems = ['fire','ice','thunder','poison','phys','support','sniper','mortar'];
for (var cc = 0; cc < 9 && placed < 40; cc++)
  for (var rr = 0; rr < 14 && placed < 40; rr++)
    if (T.addTower(cc, rr, elems[(cc + rr) % 8])) placed++;
var guard = 0, cards = 0;
while (guard < 12000 && cards < 5){
  guard++;
  T.frame(guard * 16.7 + 5e7);
  if (T.el('buffOv')._hidden === false && T.el('buffList').children.length > 0){
    T.el('buffList').children[0].fire('click');
    cards++;
  }
}
var s9 = T.getS();
console.log('  建塔 ' + placed + ' 座 · 波次 ' + s9.wave + ' · 血 ' + s9.hp + ' · 击杀 ' + s9.kills +
            ' · 命中圈池 ' + s9.rings.length + ' · 粒子池 ' + s9.parts.length);
ok(placed >= 30, '8 种塔都能建造（' + placed + ' 座）');
ok(s9.kills > 0 && s9.wave >= 2, '8 塔混编真的在打（击杀 ' + s9.kills + ' · 推进到第 ' + s9.wave + ' 波）');
ok(cards >= 3, '波次结算与强化卡流程正常（' + cards + ' 次）');
ok(s9.rings.length <= 60, '命中圈特效池有上限，不会无限膨胀（' + s9.rings.length + ' ≤ 60）');
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });

console.log('');
console.log(fail === 0 ? '  ✅✅ v6 炮塔重构 + 新塔专项验证全部通过（0 失败）'
                       : '  ❌ v6 炮塔重构 + 新塔专项验证 ' + fail + ' 项失败');
