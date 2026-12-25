/*
 * v5.7 音效增强专项：用记录型 Fake Web Audio 验证各炮塔和怪物阵亡音的振荡器 type/frequency 签名互不相同；panOf 按屏幕 x 做左右声像（最左约 -0.85、中心 0、最右 +0.85，容差 0.01）；左右塔的开火实际产生的声像一负一正；连杀越高阵亡音调越高；SFX 关闭时振荡器/声像/噪声全为 0；实战跑 900 帧无异常。
 * 运行：node test/deep15_audio.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本自带假 DOM/Canvas、FakeCtx/Param 音频桩；内存注入 window.__T 导出 startLevel/frame/towerShot/enemyDie、panOf、TOWER_VOICE/DIE_VOICE、setSfx/sfxOn、setBudget(n) 写 sfxBudget、w() 取 W 与 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。TOWER_VOICE 有真值键≥7、辅助塔不发声且各塔签名唯一；DIE_VOICE 键≥10、唯一音色≥8；音调方向严格 f25>f0；静音时 OSCS/PANS/NOISES 均无新增。桩只记录振荡器类型/频率、声像值与噪声启动次数，不证明真实音质或可听音量。
 * 改版注意：塔种类/音色表或声像公式变更时按新设计更新；不要删“辅助塔无声”“静音零调用”或调宽容差掩盖回归。
 */

// v5.7 音效增强验证：每塔/每怪专属音色 + 立体声定位 + 静音守卫
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/towerShot/enemyDie、panOf（x→声像 -1..1）、TOWER_VOICE/DIE_VOICE 音色表、setSfx/sfxOn、setBudget(n) 直接补足或设小 sfxBudget 以绕过每帧限流验证单次音色、w() 返回画布 W 与 el；只改内存 code。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, towerShot: towerShot, enemyDie: enemyDie,\n' +
  '  panOf: panOf, TOWER_VOICE: TOWER_VOICE, DIE_VOICE: DIE_VOICE,\n' +
  '  setSfx: function(v){ SFX_ON = v; }, sfxOn: function(){ return SFX_ON; },\n' +
  '  setBudget: function(n){ sfxBudget = n; },\n' +
  '  w: function(){ return W; }, el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集未捕获异步异常（消息与调用位置），最后要求 0。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（t 为标签名、缺省 div，返回假节点）：classList 真实跟踪 hidden，appendChild 维护 children，addEventListener 记录 _handlers 供 fire，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空 children。让选卡/帧 UI 可运行，不模拟布局。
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
/* —— 音频桩：记录每个振荡器的 type/freq 与每次声像 —— */
// OSCS/FakeCtx 记录说明：OSCS 收集每次 createOscillator 返回的振荡器对象（type/frequency 可改，用于按末次振荡器的 type 与取整频率组成音色签名）；PANS 收集 createStereoPanner 的声像对象（pan 是 Param）；NOISES 统计 BufferSource.start() 次数（噪声音）。Param 模拟 AudioParam 的赋值与 ramp 方法并返回 this 支持链式。其余 gain/compressor/buffer/filter 只是最小链式桩，不校验混音结果；FakeCtx.currentTime/sampleRate/destination 满足初始化字段。
var OSCS = [], PANS = [], NOISES = 0;
// 音频参数桩 Param(v)：v 为初值，两个 set/ramp 方法直接覆盖 this.value 并返回 this（不插值/不按时间）。FakeCtx 构造器提供 fake AudioContext 基本字段；createOscillator 每次创建并记录一个可设置 type/frequency 的振荡器，createStereoPanner 记录 pan 桩，createBufferSource.start 递增 NOISES，其余 createX 返回带 connect 的最小对象。
function Param(v){ this.value = v; }
Param.prototype.setValueAtTime = function(v){ this.value = v; return this; };
Param.prototype.exponentialRampToValueAtTime = function(v){ this.value = v; return this; };
function FakeCtx(){ this.currentTime = 0; this.sampleRate = 44100; this.destination = {}; }
FakeCtx.prototype.createOscillator = function(){
  var o = { type:'sine', frequency:new Param(440), connect:function(){}, start:function(){}, stop:function(){} };
  OSCS.push(o); return o;
};
FakeCtx.prototype.createGain = function(){ return { gain:new Param(1), connect:function(){} }; };
FakeCtx.prototype.createStereoPanner = function(){ var p = { pan:new Param(0), connect:function(){} }; PANS.push(p); return p; };
FakeCtx.prototype.createDynamicsCompressor = function(){ return { connect:function(){} }; };
FakeCtx.prototype.createBuffer = function(ch, len){ var d = new Float32Array(len); return { getChannelData:function(){ return d; } }; };
FakeCtx.prototype.createBufferSource = function(){ return { buffer:null, connect:function(){}, start:function(){ NOISES++; } }; };
FakeCtx.prototype.createBiquadFilter = function(){ return { type:'lowpass', frequency:new Param(1000), connect:function(){} }; };
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入并返回 true。只防绘制抛错。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 把 AudioContext 与 webkitAudioContext 都设为 FakeCtx，使游戏音频初始化走记录桩；navigator/localStorage（恒 null）/performance/requestAnimationFrame/alert 最小桩。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){},
  AudioContext:FakeCtx, webkitAudioContext:FakeCtx };
global.navigator = { getGamepads:function(){ return []; } };
global.localStorage = { getItem:function(){ return null; }, setItem:function(){}, removeItem:function(){} };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
// 登记未捕获异步异常；置 NO_INTRO 跳过开场，eval 后取 window.__T；ok(c,msg) 在 c 假时累计 fail。
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }

// ① 塔音色：startLevel(0) 初始化音频（注释说建立 AC）；过滤 TOWER_VOICE 中真值的元素键 elems（辅助塔无音色）。对每个 e，清空 OSCS、setBudget(9) 后调用 towerShot(e, 画布中心 x) 确保不被预算拦，取最后创建的振荡器，把 type+'/'+用 Math.round 的频率做签名。要求有音色的塔≥7、各签名唯一（种数等于 elems 数），并且 sig.support 不存在（辅助塔不攻击不发声）。只比 type+整数频率，不检查波形包络/增益。
console.log('=== ① 八座塔有各自的专属开火音 ===');
T.startLevel(0);                          // 触发 initAudio → 建立 AC
var elems = Object.keys(T.TOWER_VOICE).filter(function(k){ return T.TOWER_VOICE[k]; });
var sig = {};
elems.forEach(function(e){
  OSCS.length = 0;
  T.setBudget(9);
  T.towerShot(e, T.w() / 2);
  var o = OSCS[OSCS.length - 1];
  sig[e] = o ? (o.type + '/' + Math.round(o.frequency.value)) : 'none';
});
var uniq = {};
Object.keys(sig).forEach(function(k){ uniq[sig[k]] = 1; });
ok(elems.length >= 7, '定义了 ' + elems.length + ' 种塔的专属音色（' + elems.join('/') + '）');
ok(Object.keys(uniq).length === elems.length, '每种塔的音色参数互不相同（' + Object.keys(uniq).length + ' 种唯一组合）');
console.log('   音色签名：' + JSON.stringify(sig));
ok(!sig.support, '辅助塔不发声（它不攻击）');

// ② 声像：panOf(0) 应在 -0.85±0.01、panOf(W/2) 在 0±0.01、panOf(W) 在 +0.85±0.01（声像范围夹在 ±0.85，中央不偏）。再清 PANS、预算置 9，分别让火塔在 x=0 与 x=W 开火，至少记录 2 次，首声像值<-0.5、末声像值>0.5，确认塔的屏幕位置真传进声像（不是仅测试纯函数）。
console.log('=== ② 立体声定位（按屏幕左右）===');
var w = T.w();
ok(Math.abs(T.panOf(0) + 0.85) < 0.01, '最左侧 → 声像 ' + T.panOf(0).toFixed(2));
ok(Math.abs(T.panOf(w / 2)) < 0.01, '正中 → 声像 ' + T.panOf(w / 2).toFixed(2));
ok(Math.abs(T.panOf(w) - 0.85) < 0.01, '最右侧 → 声像 ' + T.panOf(w).toFixed(2));
PANS.length = 0;
T.setBudget(9);
T.towerShot('fire', 0); T.towerShot('fire', w);
ok(PANS.length >= 2 && PANS[0].pan.value < -0.5 && PANS[PANS.length - 1].pan.value > 0.5,
   '左塔声音偏左（' + PANS[0].pan.value.toFixed(2) + '）、右塔偏右（' + PANS[PANS.length - 1].pan.value.toFixed(2) + '）');

// ③ 怪物阵亡音：遍历 DIE_VOICE 每个键 k，清 OSCS、补预算后 enemyDie(k, 0, W/2)（连杀 0、中心位置），取末次振荡器签入 dieSig。要求至少有 10 种怪配置、去重音色≥8（允许部分共用），防全部退化成同一声。
console.log('=== ③ 十一种怪有各自的阵亡音 ===');
var dieSig = {};
Object.keys(T.DIE_VOICE).forEach(function(k){
  OSCS.length = 0;
  T.setBudget(9);
  T.enemyDie(k, 0, T.w() / 2);
  var o = OSCS[OSCS.length - 1];
  dieSig[k] = o ? (o.type + '/' + Math.round(o.frequency.value)) : 'none';
});
var dieUniq = {};
Object.keys(dieSig).forEach(function(k){ dieUniq[dieSig[k]] = 1; });
ok(Object.keys(T.DIE_VOICE).length >= 10, '定义了 ' + Object.keys(T.DIE_VOICE).length + ' 种怪的阵亡音');
ok(Object.keys(dieUniq).length >= 8, '阵亡音有明显区分（' + Object.keys(dieUniq).length + ' 种唯一音色）');

// ④ 连杀音高：预算 9 下，normal 怪在 x=400、连杀 0 的首次振荡器频率 f0；同样连杀 25 的 f25 必须严格大于 f0（只验方向，不锁具体频率或公式）。
console.log('=== ④ 连杀升调（保留老手感）===');
OSCS.length = 0; T.setBudget(9); T.enemyDie('normal', 0, 400); var f0 = OSCS[0].frequency.value;
OSCS.length = 0; T.setBudget(9); T.enemyDie('normal', 25, 400); var f25 = OSCS[0].frequency.value;
ok(f25 > f0, '连杀越高音调越高（' + Math.round(f0) + ' → ' + Math.round(f25) + '）');

// ⑤ 静音零调用：setSfx(false)，清 OSCS/PANS 并记 NOISES 基线，预算 9 后触发火塔开火与 armor 阵亡（本应发声）；要求振荡器 0、声像 0、噪声新增 0，证明静音守卫在创建音频节点前就拦住。随后恢复 SFX。
console.log('=== ⑤ 设置里的静音开关仍然有效 ===');
T.setSfx(false);
OSCS.length = 0; PANS.length = 0; var nBefore = NOISES;
T.setBudget(9);
T.towerShot('fire', 100); T.enemyDie('armor', 3, 100);
ok(OSCS.length === 0 && PANS.length === 0 && NOISES === nBefore, '静音时完全不发声（振荡器 0 / 噪声 0）');
T.setSfx(true);

// ⑥ 实战：CLK 从 5e7ms 起跑 900 帧（每帧 +16.7ms≈15 秒），在音乐开启下覆盖动态配乐与音效，只要求 errors 为空（标题“3 波”未强制到达），最后按 fail 汇总，>0 时 exit(1)。
console.log('=== ⑥ 实战跑 3 波无报错（含动态配乐）===');
var CLK = 5e7;
for (var i = 0; i < 900; i++) T.frame(CLK += 16.7);
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v5.7 音效增强验证全部通过（0 失败）' : '  ❌ v5.7 音效增强 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
