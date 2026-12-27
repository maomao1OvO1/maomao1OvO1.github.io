/*
 * 历史遗留 bug 回归（2026-12-27）：① 机枪塔已登记开火音且与其它塔音色可区分；② startTutorial 不再访问旧任务步骤数组（清理后数组/推进代码已整段删除）；③ draw() 逐帧 save/restore 配平；④ 选精通后只读面板保留、普通出售仍会收起；⑤ 选关无尽入口 id 唯一；⑥ 明确开新无尽局与失败结算会清中途档，续玩路径不提前删档。
 * 运行：node test/deep54_legacyfixes.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本自带假 DOM/Canvas；ctx 额外统计 save/restore 次数与栈深度，localStorage 用内存字典真实读写；内存注入 window.__T 导出开局/教学/无尽/存档/结算/选关/绘制等函数、ELEMS/TOWER_VOICE、getS 快照与 el，不写仓库。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。绘制配平要求 600 帧内真的出现过敌人（覆盖出生 sp<0.9 的血条分支）、save 次数>0、总次数相等、栈深度从未为负且帧末为 0。机枪音色只比 TOWER_VOICE 表与振荡器签名，不证明真实听感；id 唯一性检查运行时 showLevels 生成的整棵 #lvList DOM。
 * 改版注意：若教学首只怪延迟、无尽存档时机或面板重开逻辑变化，应同步本测试的场景；不要放宽 save/restore 配平或“续玩不提前删档”的断言来掩盖回归。
 */

var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出本测试需要的函数、数据表与 getS 快照（塔/波次/金币/运行/暂停/面板冻结/教学/飘字/敌人数）。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, startTutorial: startTutorial, startEndless: startEndless,\n' +
  '  resumeEndless: resumeEndless, saveEndless: saveEndless, loadEndlessSave: loadEndlessSave,\n' +
  '  gameOver: gameOver, showLevels: showLevels, frame: frame, addTower: addTower,\n' +
  '  openTower: openTower, setGold: function(v){ gold = v; },\n' +
  '  ELEMS: ELEMS, TOWER_VOICE: TOWER_VOICE,\n' +
  '  getS: function(){ return { towers: towers, wave: wave, gold: gold, hp: hp, running: running,\n' +
  '    paused: paused, menuPause: menuPause, tutorial: tutorial, floats: floats, enemyCount: enemies.length }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集未捕获异步异常（消息 + 调用位置），最后要求 0。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真实跟踪 hidden，appendChild 维护 children，addEventListener 记录 _handlers 供 fire，getContext 返回共用 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空 children。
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
    closest:function(){ return null; }, contains:function(){ return false; },
    getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  Object.defineProperty(el, 'innerHTML', { get:function(){ return el._html; },
    set:function(v){ el._html = v; el.children = []; } });
  return el;
}
/* —— 计数型假 Canvas：与原测试的 no-op ctx 相同，但 save/restore 会真实增减栈深度 ——
 * save 与 restore 总是成对出现才合法；栈深度为负说明某个 restore 弹掉了外层（例如敌人血条前多恢复一次）。
 * 注意：createElement('canvas').getContext('2d') 也返回同一个 ctx，静态背景缓存层与主画布共用计数器。 */
var ctxDepth = 0, minCtxDepth = 0, ctxSaves = 0, ctxRestores = 0;
function resetCtxStats(){ ctxDepth = 0; minCtxDepth = 0; ctxSaves = 0; ctxRestores = 0; }
var ctx = new Proxy({}, { get:function(t,k){
  if (k === 'save') return function(){ ctxDepth++; ctxSaves++; };
  if (k === 'restore') return function(){
    ctxDepth--;
    ctxRestores++;
    if (ctxDepth < minCtxDepth) minCtxDepth = ctxDepth;
  };
  if (k === 'canvas') return mkEl('canvas');
  if (k === 'createRadialGradient' || k === 'createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k === 'measureText') return function(){ return { width:10 }; };
  if (k === 'getImageData') return function(){ return { data:new Uint8ClampedArray(4) }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 为最小桩。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){},
  removeEventListener:function(){}, readyState:'complete', hidden:false };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1,
  addEventListener:function(){}, removeEventListener:function(){},
  AudioContext:undefined, webkitAudioContext:undefined };
global.navigator = { getGamepads:function(){ return []; }, userAgent:'node-test' };
// localStorage 用内存字典 LS 真实存取字符串，用来验证中途档写入/清除；不会写真实磁盘/浏览器存储。
var LS = {};
global.localStorage = { getItem:function(k){ return (k in LS) ? LS[k] : null; },
  setItem:function(k,v){ LS[k] = String(v); }, removeItem:function(k){ delete LS[k]; } };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.cancelAnimationFrame = function(){};
global.alert = function(){};
// 跳过无尽/关卡开场弹层（showEndlessIntro 在 NO_INTRO 为真时直接恢复运行），避免测试被弹层阻塞。
global.NO_INTRO = true;
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });

// 加载失败直接退出；成功后取 T、fail/ok。t0 从 5e6ms 起，每帧 +16.7ms（约 60fps）；600 帧≈10 秒游戏时间。
try { eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
var t0 = 5e6;
function step(n){ for (var i = 0; i < n; i++){ t0 += 16.7; T.frame(t0); } }
// 模拟点击 #sel 面板按钮的真实 click 委托：ds 是按钮 dataset（如 {spec:'dmg'} / {up:'1'} / {sell:'1'}）。
function fireSel(ds){
  var h = T.el('sel')._handlers['click'];
  if (!h) throw new Error('sel 未绑定 click 处理器');
  h({ stopPropagation:function(){}, target:{ closest:function(){ return { dataset: ds }; } } });
}

// ① 机枪塔开火音：ELEMS 有 9 座塔，TOWER_VOICE 应登记 8 座会开火的塔（support=null）；音色签名用 type+起始频率，要求互不重复。
console.log('=== ① 机枪塔开火音登记 ===');
ok(!!T.ELEMS.gatling, 'ELEMS.gatling 存在（第 9 座塔）');
ok(!!T.TOWER_VOICE.gatling, 'TOWER_VOICE.gatling 已登记（不再是静默跳过）');
ok(T.TOWER_VOICE.support === null, '辅助塔仍为 null（不攻击、无开火音）');
var voiceKeys = Object.keys(T.TOWER_VOICE).filter(function(k){ return !!T.TOWER_VOICE[k]; });
var voiceSig = {}, voiceDup = [];
for (var vi = 0; vi < voiceKeys.length; vi++){
  var vv = T.TOWER_VOICE[voiceKeys[vi]];
  var sig = vv.type + '/' + vv.f1;
  if (voiceSig[sig]) voiceDup.push(voiceKeys[vi] + ' 与 ' + voiceSig[sig] + ' 同为 ' + sig);
  else voiceSig[sig] = voiceKeys[vi];
}
ok(voiceKeys.length === 8, '会开火的音色共 ' + voiceKeys.length + ' 套（9 塔 - 辅助）');
ok(voiceDup.length === 0, voiceKeys.length + ' 套开火音 type+起始频率互不相同' + (voiceDup.length ? '：' + voiceDup.join('；') : ''));
// 先判空再读字段：若某次改版漏登记 gatling，测试要报“未登记”而不是在读取 .type 时抛异常中断后续场景。
var gv = T.TOWER_VOICE.gatling;
ok(gv && gv.type === 'square' && gv.f1 !== T.TOWER_VOICE.thunder.f1,
   gv ? ('机枪用极短方波（' + gv.type + ' ' + gv.f1 + '→' + gv.f2 + 'Hz，' + gv.dur + 's），与雷电长扫频区分开')
      : '机枪未登记音色，无法比较波形（见上一条）');

// ② 旧教学步骤代码已删除与欢迎飘字：清理轮确认 TUT_STEPS/TUT_TOTAL 与 tutAdvance/tutTick/tutMark 等无调用方，已从源码删除；现行 startTutorial 只发一句固定欢迎语，不依赖旧数组。
console.log('=== ② 旧步骤代码已删除与欢迎飘字 ===');
ok(!/var TUT_STEPS\b/.test(html) && !/var TUT_TOTAL\b/.test(html) && !/function tutAdvance\(/.test(html) && !/function tutTick\(/.test(html) && !/function tutMark\(/.test(html), '旧任务步骤数组/推进函数已从产物删除（无残留调用）');
T.startTutorial();
var tutFloats = T.getS().floats || [];
var hasWelcome = false, hasUndefined = false;
for (var fi = 0; fi < tutFloats.length; fi++){
  var fTxt = String(tutFloats[fi].txt);
  if (fTxt.indexOf('新兵训练') >= 0) hasWelcome = true;
  if (fTxt.indexOf('undefined') >= 0 || fTxt.indexOf('任务 1/5') >= 0) hasUndefined = true;
}
ok(hasWelcome, '进入教学后出现「新兵训练」欢迎飘字');
ok(!hasUndefined, '教学飘字中没有 undefined / 旧「任务 1/5」残留');

// ③ 绘制配平：在刚进入的教学局里重置计数，跑 600 帧。首只怪会经历 sp<0.9 的出生血条分支；旧版在该分支多调一次 restore，会让栈深度变负。
console.log('=== ③ draw() 逐帧 save/restore 配平 ===');
resetCtxStats();
var maxEnemies = 0;
for (var fr = 0; fr < 600; fr++){
  t0 += 16.7;
  T.frame(t0);
  var fs = T.getS();
  if (fs.enemyCount > maxEnemies) maxEnemies = fs.enemyCount;
}
ok(maxEnemies > 0, '600 帧内真的画过敌人（最大同屏 ' + maxEnemies + '），覆盖出生血条分支');
ok(ctxSaves > 0 && ctxSaves === ctxRestores,
   'save/restore 总次数相等（save ' + ctxSaves + ' / restore ' + ctxRestores + '）');
ok(minCtxDepth >= 0 && ctxDepth === 0,
   '栈深度从未为负且帧末回到 0（最小 ' + minCtxDepth + '，结束 ' + ctxDepth + '）');

// ④ 精通分支：Lv3 塔点 data-spec 后应保留已刷新的只读面板（menuPause 仍冻结、spec 生效）；普通出售仍走统一 hideSel 收起并解冻。
console.log('=== ④ 选精通后保留面板；普通出售仍收起 ===');
T.startLevel(0);
T.setGold(99999);
T.addTower(2, 2, 'fire');
var twList = T.getS().towers;
var tw = twList[twList.length - 1];
tw.lv = 3; tw.spec = null;
T.openTower(tw, 100, 100);
ok(T.el('sel').style.display === 'block' && T.getS().menuPause === true, 'openTower 打开面板并冻结战场');
fireSel({ spec: 'dmg' });
var afterSpec = T.getS();
ok(tw.spec === 'dmg', '选精通后塔的 spec 写入 dmg');
ok(T.el('sel').style.display === 'block' && afterSpec.menuPause === true,
   '选精通后只读面板保持打开、战场仍冻结（旧版会被末尾 hideSel 立刻收起）');
ok(String(T.el('sel').innerHTML).indexOf('精通：') >= 0 && String(T.el('sel').innerHTML).indexOf('强化弹头') >= 0,
   '重开的面板显示刷新后的只读精通结果');
fireSel({ sell: '1' });
var afterSell = T.getS();
ok(afterSell.towers.length === 0, '普通出售仍能删掉塔');
ok(T.el('sel').style.display === 'none' && afterSell.menuPause === false, '普通出售后 hideSel 正常收起并解除冻结');

// ⑤ 选关无尽入口：showLevels 动态创建圆形节点 #endlessBtn 与地图下方宽按钮；两者必须用不同 id，整棵 #lvList 中每个 id 只出现一次。
console.log('=== ⑤ 选关无尽入口 id 唯一 ===');
T.showLevels();
var wrap = T.el('lvList');
var idCount = {};
function walkIds(node){
  if (!node) return;
  if (node.id) idCount[node.id] = (idCount[node.id] || 0) + 1;
  var kids = node.children || [];
  for (var k = 0; k < kids.length; k++) walkIds(kids[k]);
}
walkIds(wrap);
ok(idCount.endlessBtn === 1, '圆形无尽节点 #endlessBtn 只出现 1 次（实际 ' + (idCount.endlessBtn || 0) + '）');
ok(idCount.endlessQuickBtn === 1, '宽按钮 #endlessQuickBtn 只出现 1 次（实际 ' + (idCount.endlessQuickBtn || 0) + '）');
var dupIds = [];
for (var idk in idCount) if (idCount.hasOwnProperty(idk) && idCount[idk] > 1) dupIds.push(idk + '×' + idCount[idk]);
ok(dupIds.length === 0, 'showLevels 生成的整棵 #lvList 无重复 id' + (dupIds.length ? '：' + dupIds.join('、') : ''));

// ⑥ 无尽中途档：明确开新局（非 silent）与失败结算要清旧档；续玩 silent 路径不能提前删档。
console.log('=== ⑥ 无尽中途档清理时机 ===');
T.startEndless();
T.saveEndless(false);
ok(T.loadEndlessSave() !== null, '先写入一份无尽中途档（第 ' + T.getS().wave + ' 波）');
T.startEndless();
ok(T.loadEndlessSave() === null, '明确开新无尽局（非 silent）时清掉旧中途档，避免首页仍提示「继续」');
// 造一份第 7 波旧档，直接调用 resumeEndless：内部是 startEndless(true) 的续玩路径，不能先删档。
global.localStorage.setItem('td_endless_save', JSON.stringify({
  v:1, wave:7, gold:'500', hp:18, maxhp:20, kills:0, built:0, towers:[], cards:[], rifts:[], best:0, t:1
}));
var resumed = T.resumeEndless();
ok(resumed === true && T.getS().wave === 7, 'resumeEndless 从第 7 波旧档成功续玩');
ok(T.loadEndlessSave() !== null, '续玩完成后原中途档仍在（silent 路径没有提前删除）');
T.saveEndless(false);                    // 确认当前无尽局仍可正常写入（覆盖同名键）
T.gameOver();
ok(T.loadEndlessSave() === null, '无尽失败结算 gameOver 清掉中途档');

// ⑦ 全程未捕获异常必须为 0；输出汇总并按 fail 设置退出码。
console.log('=== ⑦ 运行时报错 ===');
ok(errors.length === 0, '全程 0 运行时报错（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ deep54 历史遗留修复回归全部通过（0 失败）' : '  ❌❌ deep54 共 ' + fail + ' 项失败');
process.exit(fail === 0 ? 0 : 1);
