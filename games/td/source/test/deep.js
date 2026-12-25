/*
 * 《共鸣之塔》基础冒烟与开局流程测试：在假 DOM/Canvas 里跑游戏，依次检查 startGame 后 running=true、初始血量 20、推进约 5 秒后会出怪且带位置、补足金币后可建 4 座不同元素塔、长跑是否触发波次结束选卡，以及读取首个技能冷却。
 * 运行：node test/deep.js game.html（process.argv[2] 为单文件 HTML，必需；先构建再测）。
 * 依赖：仅 Node 内置 fs 与脚本内自带 mkEl/Proxy ctx 桩；内存注入 window.__T 暴露 startGame/startLevel/frame/addTower/SKILLS 等，不依赖 runner.js、不写文件。
 * 判定：主要靠控制台 ❌ 文本；缺注入锚点/加载失败/拿不到 __T 会在前置检查 exit(1)，之后即使有❌或运行时错误也会走到末尾 process.exit(0)，所以本文件是诊断式冒烟，不是严格 CI 断言。
 * 改版注意：初始血量、开局函数名、建塔签名、卡牌触发状态或技能字段变化时按真实设计更新场景/期望；不要靠删掉错误打印或修改桩来掩盖失败。
 */

var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');

// 注入调试出口（仅测试用）
// 在内存 code 里把启动 IIFE 尾部 marker 替换成 window.__T 导出 + 原 marker；先检查 marker 是否存在，不存在就明确失败。缺锚点通常是启动收尾改版，不能忽略后继续 eval 旧文本。
var marker = 'requestAnimationFrame(frame);\n})();';
if (code.indexOf(marker) < 0){
  console.log('  ❌ 找不到注入锚点'); process.exit(1);
}
// 导出 startGame/startLevel/frame/addTower、getS 状态快照（金币/血量/波次/敌人/塔/运行暂停/BUFFS/出怪队列/波数/技能/连击）、showBuff 尝试打开选卡、elHidden 读隐藏标志、setGold 写金币。getS 返回引用，测试后面的状态变化能读到。
code = code.replace(marker,
  'window.__T = { startGame: startGame, startLevel: startLevel, frame: frame, addTower: addTower,\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    running: running, paused: paused, BUFFS: BUFFS, spawnQueue: spawnQueue, curGroup: curGroup,\n' +
  '    kills: kills, WAVES_TOTAL: WAVES_TOTAL, SKILLS: SKILLS, comboCount: comboCount }; },\n' +
  '  showBuff: function(){ try { showBuffChoices(); return !!document.getElementById("buffOv"); } catch(e){ return "ERR:"+e.message; } },\n' +
  '  elHidden: function(id){ return document.getElementById(id)._hidden; },\n' +
  '  setGold: function(v){ gold = v; } };\n' +
  marker);

// ---------- Stub ----------
// 假 DOM/Canvas：下面的桩不解析真实布局和绘制，只提供足够接口让游戏启动并推进；errors 收集未捕获异步异常，log 收集 alert 文本。
var errors = [], log = [];
// 假元素工厂 mkEl(tag)：参数 tag 为标签名（缺省 div），返回假节点；classList.add/remove('hidden') 会翻转 _hidden、contains 如实返回，appendChild 真正追加 children，其余事件监听、pointer capture、closest、focus 等多数是空操作；innerHTML 是普通可写属性（不自动清 children，这点与 deep4 的桩不同）。返回对象不依赖真实浏览器。
function mkEl(tag){
  var el = {
    tagName: tag || 'div', style: {}, dataset: {}, children: [],
    textContent: '', innerHTML: '', value: '', width: 800, height: 600,
    offsetWidth: 100, offsetHeight: 100, clientWidth: 800, clientHeight: 600,
    _hidden: false,
    classList: {
      add: function(c){ if (c === 'hidden') el._hidden = true; },
      remove: function(c){ if (c === 'hidden') el._hidden = false; },
      contains: function(c){ return c === 'hidden' ? el._hidden : false; }
    },
    appendChild: function(c){ this.children.push(c); return c; },
    remove: function(){}, addEventListener: function(){}, removeEventListener: function(){},
    setPointerCapture: function(){}, releasePointerCapture: function(){},
    closest: function(){ return null; }, contains: function(){ return false; },
    getContext: function(){ return ctx; },
    getBoundingClientRect: function(){ return { left: 0, top: 0, width: 800, height: 600 }; },
    focus: function(){}, blur: function(){}, click: function(){}
  };
  return el;
}
// 假 2D Canvas：Proxy get 对 canvas 返回假节点，对两种 create*Gradient 返回带 addColorStop 的对象，measureText 返回宽度 10，其余属性一律返回空函数；set 忽略属性写入。它让绘制代码能跑，但不检验绘制结果。
var ctx = new Proxy({}, {
  get: function(t, k){
    if (k === 'canvas') return mkEl('canvas');
    if (k === 'createRadialGradient' || k === 'createLinearGradient')
      return function(){ return { addColorStop: function(){} }; };
    if (k === 'measureText') return function(){ return { width: 10 }; };
    return function(){};
  },
  set: function(){ return true; }
});
// document.getElementById 按 id 复用同一假节点；window 固定 800×600、无 AudioContext 以走静音/不支持音频分支；navigator、localStorage（写入被丢弃、读恒 null）、performance、requestAnimationFrame 都只是最小桩，alert 文本进 log。
var elCache = {};
global.document = {
  getElementById: function(id){ if (!elCache[id]) elCache[id] = mkEl(); return elCache[id]; },
  createElement: function(t){ return mkEl(t); },
  querySelector: function(){ return mkEl(); }, querySelectorAll: function(){ return []; },
  body: mkEl('body'), addEventListener: function(){}, readyState: 'complete'
};
global.window = { innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
  addEventListener: function(){}, AudioContext: undefined, webkitAudioContext: undefined };
global.navigator = { getGamepads: function(){ return []; } };
global.localStorage = { getItem: function(){ return null; }, setItem: function(){}, removeItem: function(){} };
global.performance = { now: function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(m){ log.push('[alert] ' + m); };
// 异步帧/回调抛错不经过下面的 try，这里收集错误消息和调用位置首行，最后会汇总；不能只看流程走到末尾。
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });

// 设 NO_INTRO 跳过关卡开场弹层（v8.4 测试用开关，避免暂停拦截后续帧），用 try 捕获 eval 加载期错误：加载失败打印并 exit(1)；随后取 __T，拿不到也明确退出。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
if (!T){ console.log('  ❌ 未拿到调试出口'); process.exit(1); }

// 辅助推进函数 step(T, frames, label)：T 是游戏钩子，frames 为调用 frame 的次数，label 为日志标签；时间戳每帧加 16ms，局部 t 从 shared global.__t 接着走，循环后把时间写回 global.__t，返回 T.getS() 状态快照。它固定步长推进并打印波/敌/待出/金币/血量/塔/运行暂停摘要。
function step(T, frames, label){
  var t = (global.__t || 0);
  for (var i = 0; i < frames; i++){ t += 16; T.frame(t); }
  global.__t = t;
  var s = T.getS();
  console.log('  [' + label + '] 波' + s.wave + ' 敌' + s.enemies.length + ' 待出' +
    (s.spawnQueue ? s.spawnQueue.length : 0) + ' 金' + s.gold + ' 血' + s.hp +
    ' 塔' + s.towers.length + ' 运行' + s.running + ' 暂停' + s.paused);
  return s;
}

// 测试 1：startGame 后只跑 1 帧，要求 running===true 且初始 hp===20；不满足只打印 ❌ 继续测试。
console.log('=== 测试 1：开始游戏 ===');
T.startGame();
var s = step(T, 1, '开局');
if (s.running !== true) console.log('  ❌ 开局后 running 应为 true');
if (s.hp !== 20) console.log('  ❌ 初始血量应为 20，实际 ' + s.hp);

// 测试 2：约 312 帧×16ms≈5 秒后敌人数组应非空，并粗略检查首敌有位置（wp===0 且 x undefined 时报错；这个判断较弱，不验证实际位移量）。
console.log('=== 测试 2：跑 5 秒，敌人应出现并移动 ===');
s = step(T, 312, '5秒');
if (s.enemies.length === 0) console.log('  ❌ 5 秒后应该有敌人');
else {
  var e0 = s.enemies[0];
  if (e0.wp === 0 && e0.x === undefined) console.log('  ❌ 敌人没有位置');
}

// 测试 3：保留 v2026-09-14 注释——塔价已上调且动态涨价，第 1 关初始金币不够，先 setGold(9999) 补足，让目的聚焦互动而非经济。依次在 (0,0)/(1,0)/(2,0)/(3,0) 建火/冰/雷/毒四座塔，要求 towers.length===4，并逐塔打印元素、等级和 res.tags/dmgMul 共鸣摘要。
console.log('=== 测试 3：建 4 座塔（不同元素，验证共鸣）===');
/* 2026-09-14 维护：塔价随版本上调（现约 76/72/104/88，且动态造价逐座递增），
   第 1 关初始金币已不够建 4 座 → 先补足金币，本节的目的是验共鸣而非经济，故显式给钱。 */
T.setGold(9999);
T.addTower(0, 0, 'fire'); T.addTower(1, 0, 'ice');
T.addTower(2, 0, 'thunder'); T.addTower(3, 0, 'poison');
s = T.getS();
console.log('  塔数:', s.towers.length, '（应为 4）');
s.towers.forEach(function(t){
  console.log('    ' + t.elem + ' Lv' + t.lv + ' 共鸣:' + (t.res && t.res.tags.length ? t.res.tags.join('/') + ' ×' + t.res.dmgMul : '无'));
});
if (s.towers.length !== 4) console.log('  ❌ 建塔失败');

// 测试 4：最多推进 4000 帧，只要看到 paused===true 且 running===false 就认为波次结算后进入选卡等待；hp<=0 则提前停止。sawBuff 未出现只打印警告不算失败（可能塔位清不掉怪），出现后再调 showBuff 观察界面；不是强断言。
console.log('=== 测试 4：长期运行（跑完第 1 波，看卡片是否弹出）===');
var sawBuff = false, frames = 0;
while (frames < 4000 && !sawBuff){
  var t2 = (global.__t || 0) + 16; global.__t = t2;
  T.frame(t2); frames++;
  var st2 = T.getS();
  if (st2.paused === true && st2.running === false){ sawBuff = true; }
  if (st2.hp <= 0) break;
}
s = T.getS();
console.log('  跑了 ' + frames + ' 帧（约 ' + (frames/62).toFixed(1) + ' 秒）；波次=' + s.wave + ' 血=' + s.hp + ' 暂停=' + s.paused);
if (sawBuff){
  console.log('  ✅ 波次结束触发了卡片（游戏暂停等待选择）');
  var vis = T.showBuff();
  console.log('  ✅ 卡片界面可用:', vis);
} else {
  console.log('  ⚠️ 没检测到卡片触发（可能敌人没被杀光 / 或塔位不在路径旁）');
}
// 测试 5：目前只是读取 SKILLS[0].t 的冷却并打印，并未真正触发技能或验证效果，属于占位诊断。
console.log('=== 测试 5：主动技能 ===');
var before = T.getS().SKILLS[0].t;
T.getS();
console.log('  技能 CD:', before);
console.log('');
// 收尾汇总未捕获异常和 alert 日志，最后无条件 process.exit(0)：错误只反映在文本里，不能单凭退出码判绿。
if (errors.length){
  console.log('  ❌❌ 运行时错误 ' + errors.length + ' 个：');
  errors.forEach(function(x){ console.log('     ' + x); });
} else {
  console.log('  ✅✅ 全流程无运行时错误');
}
if (log.length){ console.log('  日志:'); log.slice(0,6).forEach(function(x){ console.log('     ' + x); }); }
process.exit(0);
