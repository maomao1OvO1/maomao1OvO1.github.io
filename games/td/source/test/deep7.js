/*
 * v5.0 合并后综合验证：速度按钮、下一波预告、跳过强化、设置入口/面板、悔棋退款、三星显示、低画质接口、无尽入口、新共鸣、BOSS 技能与召唤队列是否都并入且互不干扰；预置 td_settings（sfx:false、fx:true）验证启动时静音+低画质；再测 2 倍速与面板冻结共存、射程预览、5 秒内悔棋全退、跳过卡 +150 金币、BOSS 跑 10 秒和倍速下连跑多波。
 * 运行：node test/deep7.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出开战/frame/addTower/openBuild/openTower/spawnEnemy/hideSel/showBuffChoices、setGold、statAt、ELEMS、waveComp、条件安全读取的 speed/lowfx/sfxon/pv/time/endless/stars、getS 快照和 el，不写文件。
 * 判定：ok 累计 fail 但本文件不把 fail 映射到退出码；固定断言有初始设置回读、2x 下 60 帧的 gameT 增量 >1x 的 1.7 倍、悔棋返还恰好火塔造价、跳过卡金币严格 +150、三档星级按 20/15/5 血量给 3/2/1、选卡首次 3 卡加 3 项工具行、连跑中选卡≥3 次且无异步异常。
 * 改版注意：设置字段、速度档位、预期退回金额/跳过奖励、选卡 UI 或全局变量改名（typeof 保护会变 null 导致失败）时按新设计同步；不能通过放宽 1.7 倍阈值或跳过行为检查来掩盖合并回归。
 */

// v5.0 合并后综合验证：五路补丁同时生效、互不干扰
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前注入 window.__T：复用导出已有功能，并用 typeof 保护读取可能是不同版本/尚未合并的 speedMul/LOWFX/SFX_ON/pvOn/pvElem/endless/starsForHp（未定义返回 null 而不是 ReferenceError，便于逐项报告缺失）；getS 快照含金币/血量/波次/敌塔/运行/BUFFS/进度，setGold 写金币，el 取假元素。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, addTower: addTower, openBuild: openBuild,\n' +
  '  openTower: openTower, spawnEnemy: spawnEnemy, hideSel: hideSel, showBuffChoices: showBuffChoices,\n' +
  '  setGold: function(v){ gold = v; },\n' +
  '  statAt: statAt, ELEMS: ELEMS, waveComp: waveComp,\n' +
  '  speed: function(){ return typeof speedMul !== "undefined" ? speedMul : null; },\n' +
  '  lowfx: function(){ return typeof LOWFX !== "undefined" ? LOWFX : null; },\n' +
  '  sfxon: function(){ return typeof SFX_ON !== "undefined" ? SFX_ON : null; },\n' +
  '  pv: function(){ return typeof pvOn !== "undefined" ? { on: pvOn, elem: pvElem } : null; },\n' +
  '  time: function(){ return gameT; },\n' +
  '  endless: function(){ return typeof endless !== "undefined" ? endless : null; },\n' +
  '  stars: function(h){ return typeof starsForHp === "function" ? starsForHp(h) : null; },\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    running: running, kills: kills, WAVES_TOTAL: WAVES_TOTAL, BUFFS: BUFFS, prog: prog, lvIndex: lvIndex }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常（消息+调用位置首行），末尾要求为空。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真跟踪 hidden，appendChild 维护 children，addEventListener 记录回调供 fire 触发，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 通过存取器存 _html 并清空子元素。它支撑点击、选卡列表与面板文字断言，不执行真实布局。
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
// 假 2D Canvas：Proxy get 把 canvas 映射成假节点、create*Gradient 映射成带 addColorStop 的假对象、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只用于避免 frame/draw 抛错，不验证画面。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 是最小桩。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){},
  AudioContext:undefined, webkitAudioContext:undefined };
global.navigator = { getGamepads:function(){ return []; } };
// 内存 LS 预置 td_settings：sfx=false（音效关闭）、fx=true（该版本设置语义为开启低画质，注释原样），让启动读取走设置应用分支并可回读；localStorage 方法真实读写 LS 内存字典，不落盘。
var LS = { 'td_settings': JSON.stringify({ sfx:false, fx:true }) };   // 预置设置：静音 + 低画质
global.localStorage = { getItem:function(k){ return (k in LS) ? LS[k] : null; },
  setItem:function(k,v){ LS[k]=String(v); }, removeItem:function(k){ delete LS[k]; } };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
// 跳过开场弹层后 eval 注入过的源码，加载失败打印并 exit(1)；var T、fail、ok(c,msg) 挂在全局脚本作用域。CLK 从 5e6ms 起，step(n) 每帧 +16.7ms 调 T.frame(CLK)。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
var CLK = 5e6;
function step(n){ for (var i = 0; i < n; i++){ CLK += 16.7; T.frame(CLK); } }

// ① 合并静态体检：pairs 的 [id,说明] 依次用 html.indexOf 查 #speedBtn/#waveInfo/#skipBuffBtn/#setBtn1/#setBtn2/#setOv/#refundBtn/#clearStars 存在；再查 endlessBtn（showLevels 动态创建）、glow/setLowFX 接口函数、电磁炮/增幅场文字、updateBossSkills、flushPendingSpawn 是否出现在源码。只看源码包含，不证明每项运行时正确。
console.log('=== ① 五路补丁均已并入（HTML 结构 + 接口）===');
[['speedBtn','2 倍速按钮'],['waveInfo','下一波预告栏'],['skipBuffBtn','跳过强化按钮'],
 ['setBtn1','首页设置按钮'],['setBtn2','暂停页设置按钮'],['setOv','设置面板'],
 ['refundBtn','悔棋按钮'],['clearStars','三星显示']].forEach(function(p){
  ok(html.indexOf('id="' + p[0] + '"') >= 0, p[1] + '（#' + p[0] + '）已加入');
});
ok(html.indexOf("id = 'endlessBtn'") >= 0 || html.indexOf('endlessBtn') >= 0, '无尽模式入口（#endlessBtn，showLevels 动态创建）已加入');
ok(html.indexOf('function glow(') >= 0 && html.indexOf('function setLowFX(') >= 0, '低画质接口 glow/setLowFX 已提供');
ok(html.indexOf('电磁炮') >= 0 && html.indexOf('增幅场') >= 0, '新共鸣组合（电磁炮/增幅场…）已加入');
ok(html.indexOf('updateBossSkills') >= 0, 'BOSS 技能模块已加入');
ok(html.indexOf('flushPendingSpawn') >= 0, '召唤物安全点入队已加入');

// ② 设置回读：启动后 sfxon()===false、lowfx()===true，确认 localStorage 的预置静音/低画质在 eval 初始化时真被应用，不只是存了键。
console.log('=== ② 设置启动应用（静音 + 低画质）===');
ok(T.sfxon() === false, '启动读到 td_settings.sfx=false → 音效已静音（SFX_ON=' + T.sfxon() + '）');
ok(T.lowfx() === true, '启动读到 td_settings.fx=true → 低画质已生效（LOWFX=' + T.lowfx() + '）');

// ③ 速度与冻结：第 1 关补 9999 金币，先测 60 帧 1x 的 gameT 增量 gain1；fire 点击 speedBtn 后 speed()===2，先空跑 1 帧吸收切换影响，再测 60 帧增量 gain2，要求 gain2>gain1×1.7（不要求恰好 2 倍，容忍切帧误差）。刷 normal 跑 5 帧记坐标，openBuild(2,2,100,100) 后跑 120 帧敌人坐标必须不变；此时底部射程预览 T.pv() 应为 on:true、elem:'fire'；hideSel 后 pv.on===false 且 5 帧后敌人恢复移动；再点速度按钮回 1x。
console.log('=== ③ 2 倍速与战场冻结共存 ===');
T.startLevel(0); T.setGold(9999);
var t0 = T.time(); step(60); var gain1 = T.time() - t0;
T.el('speedBtn').fire('click');
ok(T.speed() === 2, '点击后 speedMul = ' + T.speed());
step(1);   // 切换后首帧不计
var t1 = T.time(); step(60); var gain2 = T.time() - t1;
ok(gain2 > gain1 * 1.7, '2 倍速下战场时间确实加速（1x=' + gain1.toFixed(3) + 's → 2x=' + gain2.toFixed(3) + 's）');
T.spawnEnemy('normal'); var e0 = T.getS().enemies[0]; step(5);
var ex = e0.x, ey = e0.y;
T.openBuild(2, 2, 100, 100);
step(120);
ok(e0.x === ex && e0.y === ey, '2 倍速下打开面板依然完全冻结（敌人不动）');
ok(T.pv() && T.pv().on === true && T.pv().elem === 'fire', '建塔时射程圈预览已激活（' + JSON.stringify(T.pv()) + '）');
T.hideSel(); step(5);
ok(T.pv() && T.pv().on === false, '关闭面板后射程圈消失');
ok(e0.x !== ex || e0.y !== ey, '关闭面板后敌人恢复移动');
T.el('speedBtn').fire('click');
ok(T.speed() === 1, '再点一次回到 1x');

// ④ 悔棋：第 1 关给 500 金币在 (2,2) 建火塔，记 g0；openTower 后 #sel.innerHTML 应含“全额退款”。由于没有真实指针事件系统，给 selEl 挂测试用 firePointer(btn)，它取出 _handlers.click 并以 {target:{closest:()=>({dataset:btn})}} 的假事件调用委托处理（错误消息称未绑定 pointerdown，但实际查的是 click 处理器）。用 dataset.refund='1' 触发后金币必须 === g0+T.ELEMS.fire.cost（全额返实际造价，不受动态涨价影响），towers.length===0 已拆塔。
console.log('=== ④ 悔棋（5 秒内全额退款）===');
T.startLevel(0); T.setGold(500);
T.addTower(2, 2, 'fire');
var g0 = T.getS().gold;
T.openTower(T.getS().towers[0], 100, 100);
ok(T.el('sel').innerHTML.indexOf('全额退款') >= 0, '新建的塔面板出现「全额退款」按钮');
var selEl = T.el('sel');
selEl.firePointer = function(btn){
  var h = selEl._handlers['click'];
  if (!h) throw new Error('sel 未绑定 pointerdown');
  h({ stopPropagation:function(){}, target:{ closest:function(){ return { dataset: btn }; } } });
};
selEl.firePointer({ refund: '1' });
ok(T.getS().gold === g0 + T.ELEMS.fire.cost, '全额退款到账（' + g0 + ' → ' + T.getS().gold + '）');
ok(T.getS().towers.length === 0, '塔已拆除');

// ⑤ 无尽与星级：当前普通关 endless()===false；starsForHp(20)=3、15=2、5=1 检查三档；再 startLevel(0) 手工写 prog.unlocked=3、prog.best[0]=10，并仅用源码含 startEndless 检查入口逻辑已接入（没有在这里真正启动无尽或点击入口）。
console.log('=== ⑤ 无尽模式 + 三星 ===');
ok(T.endless() === false, '普通关卡 endless = false');
ok(T.stars(20) === 3 && T.stars(15) === 2 && T.stars(5) === 1, '三星判定：满血 3 星 / 中血 2 星 / 残血 1 星');
T.startLevel(0);
T.getS().prog.unlocked = 3; T.getS().prog.best[0] = 10;
ok(html.indexOf('startEndless') >= 0, '无尽模式入口逻辑已接入');

// ⑥ BOSS 冒烟：刷 boss 后枚举其键，必须出现匹配 /skill/i 或 /enraged/i 的计时字段；随后 step(600)（约 10 秒、16.7ms/帧）要求没有新增异步异常。不断言技能具体效果。
console.log('=== ⑥ BOSS 技能字段就绪 ===');
T.startLevel(0); T.setGold(9999);
T.spawnEnemy('boss');
var boss = T.getS().enemies[T.getS().enemies.length - 1];
var keys = Object.keys(boss).join(',');
ok(/skill/i.test(keys) || /enraged/i.test(keys), 'BOSS 带技能计时字段（' + keys.split(',').filter(function(k){ return /skill|enrage/i.test(k); }).join(',') + '）');
step(600);
ok(errors.length === 0, 'BOSS 技能运行 10 秒无报错（' + errors.length + '）');

// ⑦ 下一波预告：startLevel(0) 后 #waveInfo.textContent 长度 >0，并打印文本；未核对预告内容与实际波次组成一致。
console.log('=== ⑦ 下一波预告 ===');
T.startLevel(0);
var wi = T.el('waveInfo').textContent;
ok(wi.length > 0, '预告文本：' + wi);

// ⑧ 选卡与跳过：第 1 关连续两次 startLevel(0)+setGold(9999) 后 showBuffChoices()；按 v8.1 断言 #buffList 恰好 4 个子项（3 张卡+第 4 个工具行），工具行 children===3（换一批/禁卡/商店），跳过按钮不应混进卡列。记录金币后 fire #skipBuffBtn，金币必须严格 +150，且 buffOv 隐藏，证明跳过确实兑现奖励并关闭。
console.log('=== ⑧ 强化三选一 + 跳过按钮 ===');
T.startLevel(0); T.setGold(9999);
T.startLevel(0); T.setGold(9999);
T.showBuffChoices();
var cardsLen = T.el('buffList').children.length;
/* v8.1：末尾多了「进波间商店」按钮；仍然验证跳过按钮没混进来 */
var toolRowEl = T.el('buffList').children[3];
ok(cardsLen === 4 && toolRowEl.children && toolRowEl.children.length === 3,
   '强化卡片 3 张 + 底部工具行（换一批/禁卡/商店；跳过按钮未混入，children=' + cardsLen + '）');
var gBeforeSkip = T.getS().gold;
T.el('skipBuffBtn').fire('click');
ok(T.getS().gold === gBeforeSkip + 150, '跳过强化 +150 金币（' + gBeforeSkip + ' → ' + T.getS().gold + '）');
ok(T.el('buffOv')._hidden === true, '跳过后面板关闭');

// ⑨ 综合稳定性：第 1 关给 99999 金币，点一次 speedBtn 切到 2x，c<9、r<14 轮换六元素自动铺塔到 20 座；最多 20000 帧推进，遇 buffOv 可见就点卡列表第一项并计 cardHit，直到选过 4 次或超时。要求 cardHit≥3 且 errors 为空，并打印波次/血量/击杀；这验证合并后长跑不崩，不是逐塔平衡或完整通关。
console.log('=== ⑨ 综合稳定性：跑 5 波（含 BOSS 技能 + 2 倍速）===');
T.startLevel(0); T.setGold(99999);
T.el('speedBtn').fire('click');
var placed = 0, elems = ['fire','ice','thunder','poison','phys','support'];
for (var c = 0; c < 9 && placed < 20; c++)
  for (var r = 0; r < 14 && placed < 20; r++)
    if (T.addTower(c, r, elems[(c + r) % 6])) placed++;
var guard = 0, cardHit = 0;
while (guard < 20000 && cardHit < 4){
  guard++;
  T.frame(CLK += 16.7);
  if (T.el('buffOv')._hidden === false){
    var b = T.el('buffList').children[0];
    if (b) b.fire('click');
    cardHit++;
  }
}
var s = T.getS();
console.log('  建塔 ' + placed + ' · 波次 ' + s.wave + ' · 血 ' + s.hp + ' · 击杀 ' + s.kills + ' · 选卡 ' + cardHit);
ok(cardHit >= 3, '波次推进与选卡正常（' + cardHit + ' 次）');
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
// 仅打印汇总，无按 fail 的非零退出；判定必须看 ❌ 计数或文本。
console.log(fail === 0 ? '  ✅✅ v5.0 合并综合验证全部通过（0 失败）' : '  ❌ v5.0 合并综合验证 ' + fail + ' 项失败');
