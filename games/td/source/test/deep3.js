/*
 * 《共鸣之塔》第三遍完整流程测试：开局补足金币自动布 30 座塔，逐帧推进并自动点击第一张强化卡，跑满 10 波检查关卡完成、下一关解锁、强化叠加生效；再连续切到第 2/3 关检查金币、塔、敌人和强化无残留。
 * 运行：node test/deep3.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本自带假 DOM/Canvas；注入 window.__T 暴露 startGame/startLevel/frame/addTower/showLevels、getS 快照（金币/血量/波次/敌人/塔/运行暂停/击杀/总波数/进度/关卡索引/BUFFS/LEVELS）、setGold 与 el，不写文件。
 * 判定：ok 统计 fail；要求自动选卡 ≥9 次、#clearOv 显示通关、prog.unlocked≥2、强化通用或专属至少一项累计生效、切关金币按 LEVELS[1]/[2].gold 重置且塔/敌清空、BUFFS.dmg 回到 1，并无运行时异常。最多 300000 帧，防死循环。脚本末尾始终 exit(0)，通过与否看打印的 fail。
 * 改动塔数/波数/卡池/数值平衡时，通关结果与选卡次数可能变化；先确认真实玩法，不许把门槛降低/删掉自动选卡来使测试通过。
 */

var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前注入 window.__T：导出开战、frame、建塔、showLevels、setGold、getS 的完整状态快照和 el。getS 直接返回闭包变量引用，能观察运行中变化，且暴露 LEVELS 供切关后核对配置金币。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startGame: startGame, startLevel: startLevel, frame: frame, addTower: addTower,\n' +
  '  showLevels: showLevels, getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies,\n' +
  '    towers: towers, running: running, paused: paused, kills: kills, WAVES_TOTAL: WAVES_TOTAL,\n' +
  '    prog: prog, lvIndex: lvIndex, BUFFS: BUFFS, LEVELS: LEVELS }; }, setGold: function(v){ gold = v; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集未捕获异步异常并即时打印。
var errors = [];
// 假元素工厂 mkEl(tag)（tag 为标签名，缺省 div，返回假节点）：classList 如实跟踪 hidden；appendChild 记录 _parent 并追加 children；addEventListener 将回调存进 _handlers，fire(t, ev) 用给定事件或默认 {stopPropagation,target,clientX:0,clientY:0} 调用；getBoundingClientRect 固定 800×600，getContext 返回共用 ctx。支持自动点卡所需事件。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', innerHTML:'',
    value:'', width:800, height:600, offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600, _hidden:false,
    _handlers:{},
    classList:{ add:function(c){ if(c==='hidden') el._hidden=true; }, remove:function(c){ if(c==='hidden') el._hidden=false; },
      contains:function(c){ return c==='hidden'?el._hidden:false; } },
    appendChild:function(c){ c._parent = el; this.children.push(c); return c; },
    addEventListener:function(t, fn){ el._handlers[t] = fn; },
    removeEventListener:function(){}, setPointerCapture:function(){},
    fire:function(t, ev){ if (el._handlers[t]) el._handlers[t](ev || { stopPropagation:function(){}, target:el, clientX:0, clientY:0 }); },
    remove:function(){}, closest:function(){ return null; }, contains:function(){ return false; },
    getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  return el;
}
// 假 Canvas 2D：Proxy get 使 canvas 返回假节点、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余属性返回空函数；set 拦截属性写入返回 true，不验证绘制像素。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document.getElementById 按 id 缓存假节点；window 800×600 无 AudioContext，navigator/localStorage（恒空）/performance/requestAnimationFrame/alert 都是最小桩。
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
global.alert = function(m){ console.log('    [alert] ' + m); };
process.on('uncaughtException', function(e){ errors.push(e.message); console.log('  !!! 未捕获异常: ' + e.message); });
// 置 NO_INTRO 跳过开场弹层后 eval 源码；加载失败直接 exit(1)，否则取 window.__T。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
// t0 是累积帧时钟，fail 计失败断言；ok(c,msg) 打印结果，c 为假时 fail++；run1() 让时钟 +16ms 并推进一帧 T.frame(t0)。
var t0 = 0, fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
function run1(){ t0 += 16; T.frame(t0); }

// 通关场景：第 1 关给 99999 金币，从 c<9、r<14 的格子按 (c+r)%4 轮换四元素，添到 30 座即停。金币与塔造价随版本变化，补足金币是为了让塔的输出足以推进完整流程，而不是验证经济。
console.log('=== 第三遍：完整通关（自动选卡，跑满 10 波）===');
T.startLevel(0);
T.setGold(99999);
var placed = 0, elems = ['fire','ice','thunder','poison'];
for (var c = 0; c < 9 && placed < 30; c++)
  for (var r = 0; r < 14 && placed < 30; r++)
    if (T.addTower(c, r, elems[(c+r)%4])) placed++;
console.log('  自动布置 ' + placed + ' 座塔');

// 主模拟循环：最多 300000 帧；血量归零则打印阵亡并退出循环；以 clearOv 可见作为通关证据（v7.8 起不再依赖弹窗时机）；若处于暂停且未运行，就 fire('click') 第一个 buffList 子项自动选卡并计数，continue 继续下一帧；没有可选卡则退出。
var cards = 0, guard = 0, cleared = false;
while (guard < 300000){
  run1(); guard++;
  var s = T.getS();
  if (s.hp <= 0){ console.log('  ⚠️ 中途中阵亡（第 ' + s.wave + ' 波）'); break; }
  if (T.el('clearOv')._hidden === false){ cleared = true; break; }   /* v7.8：不依赖选卡弹窗时机 */
  if (s.paused && !s.running){
    var list = T.el('buffList');
    if (list.children.length > 0){
      list.children[0].fire('click');
      cards++;
      continue;
    } else break;
  }
}
var s2 = T.getS();
console.log('  模拟时长 ' + (guard/62).toFixed(0) + ' 秒 · 波次 ' + s2.wave + '/' + s2.WAVES_TOTAL +
            ' · 选了 ' + cards + ' 次强化 · 血 ' + s2.hp + ' · 击杀 ' + s2.kills);
// 通关断言：至少自动选卡 9 次（10 波之间的强化节点）、cleared 为 true、prog.unlocked≥2，以及异步错误为 0。若中徒阵亡，这些断言会失败并打印，不是成功。
ok(cards >= 9, '每波结束都弹卡片（选了 ' + cards + ' 次，应为 ≥9 次）');
ok(cleared === true, '打完最后一波触发「关卡完成」界面');
ok(T.getS().prog.unlocked >= 2, '通关后第 2 关已解锁（unlocked=' + T.getS().prog.unlocked + '）');
ok(errors.length === 0, '通关全程无运行时错误');

// 强化叠加：读取 BUFFS，打印通用乘区（伤害/攻速/射程/金币/暴击），判定只要任一通用乘区 >1、暴击 >0，或专属强化表 BUFFS.tw 有键即认为叠加生效。该判定是“至少一项”，不逐张核对选到的卡。
console.log('=== 第三遍：强化叠加是否真的生效 ===');
var B = T.getS().BUFFS;
console.log('  当前强化: 伤害×' + B.dmg.toFixed(2) + ' 攻速×' + B.rate.toFixed(2) +
            ' 射程×' + B.range.toFixed(2) + ' 金币×' + B.gold.toFixed(2) + ' 暴击' + (B.crit*100).toFixed(0) + '%');
ok(B.dmg > 1 || B.rate > 1 || B.range > 1 || B.gold > 1 || B.crit > 0 || Object.keys(B.tw || {}).length > 0,
   '强化确实叠加生效（通用 + 专属 ' + Object.keys(B.tw || {}).join(',') + '）');

// 切关隔离：连续 startLevel(1)、startLevel(2)，要求各自金币严格等于关卡配置 LEVELS[1].gold / LEVELS[2].gold（针对上局有强化/遗迹残留），towers 与 enemies 长度为 0，通用 BUFFS.dmg 重置回 1；不验证所有 BUFFS 字段。
console.log('=== 第三遍：连续开 3 关不残留状态 ===');
T.startLevel(1); var g1 = T.getS().gold;
T.startLevel(2); var g2 = T.getS().gold;
var LVG = T.getS().LEVELS;
ok(g1 === LVG[1].gold && g2 === LVG[2].gold,
   '切关后金币按关卡重置（' + g1 + ' / ' + g2 + '，配置 ' + LVG[1].gold + ' / ' + LVG[2].gold + '）');
ok(T.getS().towers.length === 0, '切关后塔已清空');
ok(T.getS().enemies.length === 0, '切关后敌人已清空');
ok(T.getS().BUFFS.dmg === 1, '切关后强化已重置');

console.log('');
// 输出错误与技术性汇总后无条件 process.exit(0)；CI 必须看 fail 文本，不可只看退出码。
if (errors.length){ console.log('  ❌ 错误：'); errors.forEach(function(x){ console.log('     ' + x); }); }
console.log(fail === 0 ? '  ✅✅ 第三遍全部通过（0 失败）' : '  ❌ 第三遍 ' + fail + ' 项失败');
process.exit(0);
