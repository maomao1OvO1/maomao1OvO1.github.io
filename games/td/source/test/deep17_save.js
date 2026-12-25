/*
 * v5.9 无尽模式存档专项：普通关卡不写无尽存档；无尽里手动 saveEndless 记录塔数/元素/实付价/波次/血量/精确金币账本；每波结束自动存档；clear 后读 null；切去普通关再 resumeEndless 能恢复塔/波次/金币且仍是无尽（WAVES_TOTAL===999）。
 * 运行：node test/deep17_save.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本内假 DOM/Canvas、内存 localStorage 字典 LS（真实读写，不落盘）；内存注入 window.__T 导出 startLevel/startEndless/resumeEndless/saveEndless/loadEndlessSave/clearEndlessSave/frame/addTower/setGold/goldText、getS 状态（含 MAXHP/BUFFS/WAVES_TOTAL）与 el，不写仓库。
 * 判定：ok 计 fail；存档金币兼容 v7.9 BigInt 账本（JSON 存十进制字符串，测试用 Number 比较并核对 String(sv.gold)===goldText()）；手动 3 塔、自动存档 wave≥1、续玩塔数=3 且金币/波次一致、清档读 null、无异常；末尾 fail>0 才 exit(1)。
 * 改版注意：存档字段、金币类型、无尽功能入口或自动存档触发点变化需同步钩子和场景；不要放宽金币一致性或绕过真实 localStorage 桩来让测试通过。
 */

// v5.9 无尽存档验证：自动存 / 手动存 / 续玩恢复 / 非无尽不存
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出普通/无尽/续玩入口、存/读/清存档函数、frame、addTower、setGold、goldText（游戏内金币格式文本），getS 快照（波次/金币/血量/MAXHP/塔/击杀/endless/running/BUFFS/WAVES_TOTAL）以及 el。用于绕过 UI 直接读写真实存档逻辑。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, startEndless: startEndless, resumeEndless: resumeEndless,\n' +
  '  saveEndless: saveEndless, loadEndlessSave: loadEndlessSave, clearEndlessSave: clearEndlessSave,\n' +
  '  frame: frame, addTower: addTower, setGold: function(v){ gold = v; }, goldText: goldText,\n' +
  '  getS: function(){ return { wave: wave, gold: gold, hp: hp, MAXHP: MAXHP, towers: towers,\n' +
  '    kills: kills, endless: endless, running: running, BUFFS: BUFFS, WAVES_TOTAL: WAVES_TOTAL }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常，最后要求为空。
var errors = [];
// 假元素工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真实翻转/查询 _hidden，appendChild 维护 children，addEventListener 存回调供 fire 触发；其余布局与绘图方法是桩。innerHTML 存取 _html，setter 清空 children（自动选卡点击需靠列表项事件）。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'', width:800, height:600,
    offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600, _hidden:false, _handlers:{},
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
// 假 Canvas 2D：Proxy get 拦截读取，canvas 返回假节点、create*Gradient 返回带 addColorStop 的假对象、measureText 返回 10 宽，其余返回空函数；set 返回 true 忽略写入。只确保运行不崩。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 为最小桩。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){},
  AudioContext:undefined, webkitAudioContext:undefined };
global.navigator = { getGamepads:function(){ return []; } };
// 这里与 deep.js 等只需持久化键值的小桩不同：LS 是内存字典，localStorage.getItem/setItem/removeItem 会真实读写（值存为字符串），用来验证存档写入与清除；不会写到真实磁盘/浏览器。
var LS = {};
global.localStorage = { getItem:function(k){ return (k in LS) ? LS[k] : null; },
  setItem:function(k,v){ LS[k]=String(v); }, removeItem:function(k){ delete LS[k]; } };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
// 保留原注释：跳过开场弹层以免暂停；eval(code) 执行源码后取 window.__T（异常会在全局冒泡）。
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
// fail 计失败断言，ok(c,msg) 打印并累计；CLK 为初始 3e7 的帧时钟（自动存档循环每帧 +16.7ms）。
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
var CLK = 3e7;

// ① 普通关隔离：startLevel(0) 建一座火塔后调用 saveEndless()，不应留下存档（loadEndlessSave()===null），防止普通局污染无尽续玩。
console.log('=== ① 非无尽模式不写存档 ===');
T.startLevel(0); T.setGold(9999);
T.addTower(2, 2, 'fire');
T.saveEndless();
ok(T.loadEndlessSave() === null, '普通关卡不会产生无尽存档');

// ② 手动存档：先清旧档，startEndless 给 9999 金币并在 (2,2)/(2,3)/(3,3) 建火冰雷塔；调用 saveEndless 后读回 sv，塔数应为 3。原注释保留：v7.9 金币改 BigInt 精确记账，JSON 无法直接存 BigInt，因此 sv.gold 是十进制字符串；测试仅用 Number 检查数值范围，并用 String(sv.gold)===T.goldText() 核对与实际账本文本一致。还要求波次≥1、hp 为 number、第一/二塔元素为 fire/ice、第一塔实付 paid>0。
console.log('=== ② 无尽模式手动存档 ===');
T.clearEndlessSave();
T.startEndless(); T.setGold(9999);
T.addTower(2, 2, 'fire'); T.addTower(2, 3, 'ice'); T.addTower(3, 3, 'thunder');
T.saveEndless();
var sv = T.loadEndlessSave();
ok(sv && sv.towers && sv.towers.length === 3, '存档记录了 3 座塔（' + (sv ? sv.towers.length : 0) + '）');
/* v7.9：金币改 BigInt 精确记账 → 存档里是十进制字符串（JSON 不支持 BigInt），按数值校验 */
var svGold = Number(sv.gold);
ok(sv.wave >= 1 && !isNaN(svGold) && svGold > 0 && typeof sv.hp === 'number',
   '记录了波次/金币/血量（第 ' + sv.wave + ' 波 · ' + sv.gold + ' 金 · ' + sv.hp + ' 血）');
ok(String(sv.gold) === T.goldText(), '存档里的金币与游戏内精确账本一致（' + sv.gold + '）');
ok(sv.towers[0].e === 'fire' && sv.towers[1].e === 'ice' && sv.towers[0].paid > 0, '塔的元素与实付价都存了');

// ③ 自动存档：清档后重开无尽，补 99999 金币并枚举 c<9、r<14 的格子轮换四种元素塔（条件式 addTower 返回假就跳过，空块体只是调用）；随后最多 40000 帧逐帧推进，遇到 buffOv 可见就点击 buffList 第一个子项自动选卡，直到 loadEndlessSave() 读到 wave≥1 的存档（auto truthy）为止。这验证波次结束自动存，不只是手动 API。
console.log('=== ③ 每波结束自动存档 ===');
T.clearEndlessSave();
T.startEndless(); T.setGold(99999);
for (var c = 0; c < 9; c++) for (var r = 0; r < 14; r++) if (T.addTower(c, r, ['fire','ice','thunder','poison'][(c + r) % 4])) {}
var guard = 0, auto = null;
while (guard < 40000 && !auto){
  guard++;
  T.frame(CLK += 16.7);
  if (T.el('buffOv')._hidden === false){ var b = T.el('buffList').children[0]; if (b) b.fire('click'); }
  auto = T.loadEndlessSave();
}
ok(auto && auto.wave >= 1, '打完波次后自动存档（存到第 ' + (auto ? auto.wave : 0) + ' 波，用了 ' + guard + ' 帧）');

// ④ 续玩恢复：保存原快照 before/towersBefore 仅做记录；清档后重开无尽、补 99999 金币，在 (0,0)/(0,2)/(5,5) 建 sniper/mortar/fire 三塔并手动存档，先读回 svW/svG；随后 startLevel(0) 离开无尽，再 resumeEndless() 应返回 true。恢复后要求 endless===true、塔 3 座、金币（Number(svG)）与波次和存档一致、WAVES_TOTAL===999（以这个标记判定仍为无尽）。不逐个核对塔位置或敌群。
console.log('=== ④ 续玩：状态正确恢复 ===');
var before = T.getS();
var towersBefore = before.towers.length;
T.clearEndlessSave();
T.startEndless(); T.setGold(99999);
T.addTower(0, 0, 'sniper'); T.addTower(0, 2, 'mortar'); T.addTower(5, 5, 'fire');
T.saveEndless();
var svW = T.loadEndlessSave().wave, svG = T.loadEndlessSave().gold;
T.startLevel(0);                                  // 先离开无尽模式
var okResume = T.resumeEndless();
var after = T.getS();
ok(okResume === true && after.endless === true, '成功续玩无尽模式');
ok(after.towers.length === 3, '恢复了 3 座塔（含 🎯狙击 / 💥榴弹）');
ok(Number(svG) === after.gold && after.wave === svW, '金币与波次一致（' + after.gold + ' 金 · 第 ' + after.wave + ' 波）');
ok(after.WAVES_TOTAL === 999, '仍是无尽模式（波次无上限）');

// ⑤ 清档：clearEndlessSave 后 loadEndlessSave 必须为 null，且全程无异步异常；汇总 fail，若失败末尾 exit(1)
console.log('=== ⑤ 清档 ===');
T.clearEndlessSave();
ok(T.loadEndlessSave() === null, '清除后读不到存档');
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v5.9 无尽存档验证全部通过（0 失败）' : '  ❌ v5.9 无尽存档 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
