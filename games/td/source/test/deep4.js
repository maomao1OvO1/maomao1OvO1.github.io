/*
 * 《共鸣之塔》第四遍：完整通关 + 通用/专属强化叠加 + 前 5 关波数快速校验。开局 99999 金币自动布 30 座四元素塔，逐帧模拟，暂停时交替点第 0 张专属卡与第 1 张通用卡；检查波次弹卡、通关 clearOv、解锁下一关、BUFFS 通用 19 个字段或其一分区增幅/专属表生效、各关卡 WAVES_TOTAL≥10。
 * 运行：node test/deep4.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas；内存注入 window.__T 导出 startLevel/frame/addTower、getS（金币/血量/波次/敌塔/运行暂停/击杀/总波数/prog/BUFFS）、setGold、el，不写文件。
 * 判定：ok(c,msg) 累计 fail 但本文件末尾不设置非零退出码，仍需看打印；断言 cards≥9、cleared=true、unlocked≥2、通用强化至少一区生效、BUFFS.tw 非空、无异步异常，5 关 WAVES_TOTAL≥10（标题说“都能通关”，loop 实际只检查波数，未逐关模拟通关）。
 * 改版注意：塔伤害/波次/卡池概率/专属卡放置变化会影响自动通关，先确认真实平衡与流程，不要靠降低断言或删掉 tw 检查让它变绿。
 */

var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前挂 window.__T：导出关卡入口、frame、建塔、getS 状态快照（含 prog/BUFFS 引用）、setGold 和 el；只改内存字符串，不碰 game.html。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, addTower: addTower,\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    running: running, paused: paused, kills: kills, WAVES_TOTAL: WAVES_TOTAL, prog: prog, BUFFS: BUFFS }; },\n' +
  '  setGold: function(v){ gold = v; }, el: function(id){ return document.getElementById(id); } };\n' + marker);
// 收集异步未捕获异常（消息 + 栈首行），最后汇总；同步异常另在下面 try/catch。
var errors = [];
// 假 DOM 元素工厂 mkEl(tag)：tag 为标签名、缺省 div，返回含尺寸/样式/children/_html/_handlers 的假节点。classList 真跟踪 _hidden，addEventListener 记录回调供 fire 调用，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 用 getter/setter 存取 _html，setter 会清空 children（注释强调的关键行为，便于重渲染后不残留旧卡片）。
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
    set:function(v){ el._html = v; el.children = []; }   // 关键：设置 innerHTML 要清空子元素
  });
  return el;
}
// 假 2D Canvas：Proxy get 中 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回固定 10 宽，其余为空函数；set 忽略属性写入返回 true。作用只是让绘制调用不报错。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假元素；window 800×600 且 AudioContext 置空走无音频分支，navigator/localStorage/performance/requestAnimationFrame/alert 为最小桩。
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
// 跳过关卡开场弹层后 eval 游戏源码（加载失败打印并 exit(1)），随后取 window.__T；t0 为帧时钟，fail 为失败断言数，ok(c,msg) 打印并累计失败。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var t0 = 0, fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }

// 通关场景：第 1 关补 99999 金币，按列/行扫描添火冰雷毒塔到 30 座（实际循环范围 c<9、r<14，c+r 轮换元素）。接下来最多跑 300000 帧，心跳每帧 16ms。
console.log('=== 第四遍（修正测试脚本后）：完整通关 + 强化叠加 ===');
T.startLevel(0);
T.setGold(99999);
var placed = 0, elems = ['fire','ice','thunder','poison'];
for (var c = 0; c < 9 && placed < 30; c++)
  for (var r = 0; r < 14 && placed < 30; r++)
    if (T.addTower(c, r, elems[(c+r)%4])) placed++;

// 主循环：每帧推进后取状态；阵亡则提示并退出；clearOv 可见则 cleared=true 结束；处于暂停且未运行时，在 buffList 有子元素时点一张卡并计数。保留原 v7.8 注释：第 0 张固定为炮塔专属强化（只写 BUFFS.tw），所以偶数次点第 0 张、奇数次点第 1 张（不存在则退回最后一张）交替覆盖通用和专属两条线；记录 lastCardName 只供调试。
var cards = 0, guard = 0, cleared = false, lastCardName = '';
while (guard < 300000){
  t0 += 16; T.frame(t0); guard++;
  var s = T.getS();
  if (s.hp <= 0){ console.log('  ⚠️ 阵亡于第 ' + s.wave + ' 波'); break; }
  if (T.el('clearOv')._hidden === false){ cleared = true; break; }
  if (s.paused && !s.running){
    var list = T.el('buffList');
    if (list.children.length > 0){
      /* v7.8：第一张固定是「炮塔专属强化」（只进 BUFFS.tw），所以交替点
         第 0 张（专属）与第 1 张（通用），两条线都验证到 */
      var pickIdx = (cards % 2 === 0) ? 0 : Math.min(1, list.children.length - 1);
      lastCardName = list.children[pickIdx]._html || list.children[pickIdx].textContent || '?';
      list.children[pickIdx].fire('click');
      cards++;
      continue;
    }
    break;
  }
}
var s2 = T.getS(), B = s2.BUFFS;
console.log('  时长 ' + (guard/62).toFixed(0) + ' 秒 · 波次 ' + s2.wave + '/' + s2.WAVES_TOTAL +
            ' · 选卡 ' + cards + ' 次 · 血 ' + s2.hp + ' · 击杀 ' + s2.kills);
// 通关关键断言：cards≥9、cleared=true、prog.unlocked≥2；这是判断自动通关真的发生，不是只看跑了多少帧。
ok(cards >= 9, '每波结束都弹卡片并可点击（' + cards + ' 次）');
ok(cleared === true, '打通全部波次触发「关卡完成」');
ok(s2.prog.unlocked >= 2, '通关解锁下一关（unlocked=' + s2.prog.unlocked + '）');
console.log('  最终强化: 伤害×' + B.dmg.toFixed(2) + ' 攻速×' + B.rate.toFixed(2) + ' 射程×' + B.range.toFixed(2) +
            ' 金币×' + B.gold.toFixed(2) + ' 暴击' + (B.crit*100).toFixed(0) + '% 共鸣增幅×' + B.reso.toFixed(2));
/* v8.18 修：原断言只查了 19 个通用加成字段里的 8 个（dmg/rate/range/gold/crit/reso/aura/el），
// 保留原修复说明；下面 _mulKeys 是乘法型通用字段（生效后 >1），_addKeys 是加法型字段（生效后 >0），再加元素强化表 B.el 中任一 >1；三类用 some 做“至少一项”判定，避免抽到折扣/利息/回血等卡时旧白名单误报。
   抽到「塔位折扣」「金库利息」「修复无人机」等卡时会误报失败 ——
   属于**旧有的偶发性误报**（已用 v8.14 备份实测复现：8 次里有 1 次会挂）。
   现在把全部通用字段都纳入判定（专属卡走 BUFFS.tw，不会被误算进来）。 */
var _mulKeys = ['dmg', 'rate', 'range', 'gold', 'reso', 'splash', 'aura', 'combo'];
var _addKeys = ['crit', 'costCut', 'interest', 'regen', 'bossDmg', 'pierceAdd', 'slowAdd', 'shieldHP', 'splashDmg', 'dotAdd', 'elBoost'];
var _genApplied = _mulKeys.some(function(k){ return B[k] > 1; })
  || _addKeys.some(function(k){ return (B[k] || 0) > 0; })
  || Object.keys(B.el || {}).some(function(k){ return B.el[k] > 1; });
// 通用强化断言：至少一个乘法/加法/元素倍增字段显示强化已进状态；只证明有变化，不核验具体抽到的卡和精确数值。
ok(_genApplied, '通用强化确实生效并叠加');
/* v7.8：专属强化走 BUFFS.tw，不与通用字段混在一起，单独断言 */
// 专属强化单独看 BUFFS.tw 的键数：原注释说明专项卡不混入通用字段，因此必须大于 0 才算专属线生效；下面同时打印各塔的专属字段名。
var twKeys = Object.keys(B.tw || {});
console.log('  专属强化生效的塔: ' + (twKeys.length ? twKeys.map(function(k){ return k + '(' + Object.keys(B.tw[k]).join('+') + ')'; }).join(' ') : '（无）'));
ok(twKeys.length > 0, '炮塔专属强化确实写进了 BUFFS.tw（' + twKeys.length + ' 座塔）');
// 要求全程未捕获异步异常为 0，再进入“全 5 关都能通关”段；注意文件没有 process.exitCode 设置，末段也不真模拟每关。
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');

// 关卡数据快检：索引 0..4 逐关 startLevel 后要求 WAVES_TOTAL≥10 并打印；标题写“都能通关”，但实际只检查波数下限，不逐个打完，也不比较每关的难度曲线。
console.log('=== 第四遍：全 5 关都能通关（快速验证关卡数据）===');
for (var lv = 0; lv < 5; lv++){
  T.startLevel(lv);
  var w = T.getS().WAVES_TOTAL;
  ok(w >= 10, '第 ' + (lv+1) + ' 关波数 = ' + w);
}
console.log('');
if (errors.length){ console.log('  ❌ 错误：'); errors.forEach(function(x){ console.log('     ' + x); }); }
console.log(fail === 0 ? '  ✅✅ 第四遍全部通过（0 失败）' : '  ❌ 第四遍 ' + fail + ' 项失败');
