/*
 * 文件名沿用 deep53_daily，但前半仍是 v5.9 无尽存档回归：普通关不写无尽档；无尽手动存三塔（元素/实付价）、波次/金币/血量一致且金币存档为精确十进制字符串（v7.9 BigInt 兼容）；自动跑帧、遇 buffOv 可见点第一张卡，直到读到波次≥1 的自动存档；切回普通关再 resumeEndless 恢复三塔、金币/波次一致且 WAVES_TOTAL===999；清档读 null 且无异常。后半是 v9.11 星核误发修复：把 isDaily 置真后走 gameOver 应清为 false；随后普通第 2 关开局/通关 isDaily 保持 false、星核不增。
 * 运行：node test/deep53_daily.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 localStorage 字典 LS；内存注入 window.__T 导出 startLevel/startEndless/resumeEndless/saveEndless/loadEndlessSave/clearEndlessSave/frame/addTower/setGold/goldText/getS、isDailyNow/setDaily 读写 isDaily、starcoreNow/gameOverFn/levelClearFn 以及 el；注意没有导出 endlessNow，但第⑥段末尾仍调用 T.endlessNow()，会产生 TypeError。脚本不写文件。
 * 判定：ok 累计 fail、末尾 fail>0 才 exit(1)。金币核对 String(sv.gold)===goldText 且续玩用 Number 与金币视图比较；isDaily 场景测试直接改标记模拟状态，不是真实每日挑战流程。因未导出 endlessNow 抛出的异常只会进 errors 数组（该数组在抛错前已被断言为空），后续 fail 仍可能为 0 并退出 0，所以这个测试当前存在漏报，保留原断言并在汇报中说明。
 * 改版注意：存档字段/金币类型/续玩入口或 isDaily 清理路径变化时同步钩子和期望；修复 endlessNow 钩子或移动错误断言属于代码改动，本轮不改，不能为了让输出全绿隐藏异常。
 */

// v5.9 无尽存档验证：自动存 / 手动存 / 续玩恢复 / 非无尽不存
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出普通/无尽/续玩入口、存/读/清无尽档、frame、建塔/金币写入 setGold（此旧脚本直接写闭包 gold，非 goldSet 封装）、goldText、getS 快照（波次/金币/血量/上限/塔/击杀/endless/running/BUFFS/WAVES_TOTAL）、isDailyNow/setDaily、starcoreNow、gameOverFn/levelClearFn（后段误发星核修复用）、el；末尾保留首帧 marker 调用。未导出 endlessNow，见文件头报告。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, startEndless: startEndless, resumeEndless: resumeEndless,\n' +
  '  saveEndless: saveEndless, loadEndlessSave: loadEndlessSave, clearEndlessSave: clearEndlessSave,\n' +
  '  frame: frame, addTower: addTower, setGold: function(v){ gold = v; }, goldText: goldText,\n' +
  '  getS: function(){ return { wave: wave, gold: gold, hp: hp, MAXHP: MAXHP, towers: towers,\n' +
  '    kills: kills, endless: endless, running: running, BUFFS: BUFFS, WAVES_TOTAL: WAVES_TOTAL }; },\n' +
  '  isDailyNow: function(){ return isDaily; }, setDaily: function(v){ isDaily = !!v; }, starcoreNow: function(){ return starcore(); }, gameOverFn: gameOver, levelClearFn: levelClear, el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常（消息+调用位置首行）；注意后半段新增异常后没有再次检查此数组。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真实跟踪 hidden，appendChild 追加 children，addEventListener 记录 _handlers 供 fire，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空 children。用来自动点选卡和观察 UI。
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
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余空函数；set 忽略写入返回 true。仅防绘制抛错。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 真实读写字符串，用来存/读/清无尽档。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){},
  AudioContext:undefined, webkitAudioContext:undefined };
global.navigator = { getGamepads:function(){ return []; } };
var LS = {};
global.localStorage = { getItem:function(k){ return (k in LS) ? LS[k] : null; },
  setItem:function(k,v){ LS[k]=String(v); }, removeItem:function(k){ delete LS[k]; } };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
// 登记异步未捕获异常（消息+栈首行）；global.NO_INTRO=true（保留原注释：跳过关卡开幕弹层，避免被暂停），eval 源码后取 window.__T；fail 与 ok(c,msg) 在顶层，CLK=3e7 初始帧时钟。
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
var CLK = 3e7;

// ① 普通关隔离：startLevel(0)、setGold(9999)、建火塔 (2,2) 后调 saveEndless；loadEndlessSave() 必须 null（普通局不能产生无尽续玩档）。
console.log('=== ① 非无尽模式不写存档 ===');
T.startLevel(0); T.setGold(9999);
T.addTower(2, 2, 'fire');
T.saveEndless();
ok(T.loadEndlessSave() === null, '普通关卡不会产生无尽存档');

// ② 手动存：清旧档后 startEndless、setGold(9999)，在 (2,2)/(2,3)/(3,3) 建火冰雷三塔并 saveEndless，读 sv 应有三塔。保留原 v7.9 注释：金币已改 BigInt 精确记账，JSON 不支持 BigInt 所以存十进制字符串；先 Number(sv.gold) 验可解析且 >0，并验 sv.wave≥1、typeof sv.hp==='number'；再用 String(sv.gold)===T.goldText() 严格核对精确账本一致。首两塔 .e 应为 fire/ice，首塔 paid（实付价）>0。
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

// ③ 自动档：清档后重开无尽给 99999，枚举 c<9、r<14 的格子轮换四种元素尝试建塔（if 条件式仅调用 addTower）；guard 从 0 到 <40000，每帧 CLK+=16.7ms 推进，遇 buffOv 可见就 fire 点击 buffList 第一张自动完成选卡，并在每帧尝试 loadEndlessSave() 赋 auto，直到读到非空。最后 auto 必须存在且 wave≥1（证明每波结束会落档），打印所用帧数。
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

// ④ 续玩：before/towersBefore 仅取快照未用；清档后重开无尽给 99999，建 sniper(0,0)、mortar(0,2)、fire(5,5) 三塔并 saveEndless；读 svW/svG（两次 load 无关紧要）；用 startLevel(0) 先离开无尽，resumeEndless() 应返回 true 且 after.endless===true；恢复 after.towers.length===3（含狙击/榴弹）、Number(svG)===after.gold 且 after.wave===svW、after.WAVES_TOTAL===999（续玩后仍是无尽）。只核对数量/金币/波次，不验证塔的位置/等级。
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

// ⑤ 清档：clearEndlessSave() 后 loadEndlessSave() 必须 null，并在此处检查 errors.length===0（只覆盖到这里为止）。
console.log('=== ⑤ 清档 ===');
T.clearEndlessSave();
ok(T.loadEndlessSave() === null, '清除后读不到存档');
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v5.9 无尽存档验证全部通过（0 失败）' : '  ❌ v5.9 无尽存档 ' + fail + ' 项失败');

console.log('');
// v9.11 追加段（前面的 errors 检查已结束）：先测试辅助 isDailyNow/setDaily 可读写、#startOv 可取作环境就绪。场景 startLevel(0,false,true) 后 setDaily(true) 手工模拟“正在每日挑战”，确认 true；记 _starBefore（未使用）后 gameOverFn()，要求 isDailyNow()===false（v9.11 修复前失败结算后残留 true，会让之后普通关被误当每日而误发星核）。
console.log('=== v9.11 星核误发修复（isDaily 状态泄漏）===');
ok(typeof T.setDaily === 'function' && typeof T.isDailyNow === 'function', '测试可读写 isDaily 标记');
ok(T.el('startOv') !== undefined, '环境就绪');

/* 场景复现：模拟「每日挑战失败」—— 把 isDaily 置真，然后走失败结算 */
T.startLevel(0, false, true);
T.setDaily(true);
ok(T.isDailyNow() === true, '已把 isDaily 置为 true（模拟正在打每日挑战）');
var _starBefore = T.starcoreNow();
T.gameOverFn();
ok(T.isDailyNow() === false, '★ 失败结算后 isDaily 已被清掉（修复前会残留为 true → 之后普通关卡误发星核）');

/* 再走一遍普通关卡通关：不应再被当成每日挑战 */
// 第二步普通关通关：第 2 关（索引 1）startLevel 后 isDaily 应保持 false；记星核 _s2，调 levelClearFn() 后 starcoreNow() 必须严格仍 _s2（不增加；修复前会 +2~6），且 isDaily 仍 false（两条结算路径都清标记）。
T.startLevel(1, false, true);
ok(T.isDailyNow() === false, '普通关卡开局 isDaily 保持 false');
var _s2 = T.starcoreNow();
T.levelClearFn();
ok(T.starcoreNow() === _s2, '★ 普通关卡通关后星核数量未增加（修复前会 +2~6）');
ok(T.isDailyNow() === false, '通关后 isDaily 同样归零（两条路径都清理）');

/* 无尽模式标记不该被普通关卡继承 */
// 这里调用 T.endlessNow()，但本文件上方注入的 window.__T 没有导出该函数，运行时会抛 TypeError；全局 uncaughtException 处理器会把它收进 errors，而后面没有再检查 errors，fail 仍可能为 0 并打印通过/退出 0。此断言并未真正验证 endless 标记，保留原样作为待修测试缺陷。随后按 fail 输出两段汇总，fail>0 才 exit(1)。
ok(T.endlessNow() === false, '普通关卡 endless = false（无尽标记不跨局继承）');
console.log('');
console.log(fail === 0 ? '✅✅ v9.11 星核误发修复验证通过（0 失败）' : '❌❌ 共 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
