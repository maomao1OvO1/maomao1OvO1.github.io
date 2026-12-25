/*
 * v6.4 背景音乐与倍速音效限流专项：用假 Web Audio 统计 createOscillator 次数与节拍 MUSIC.beat；验证音乐在响且 BPM 在 90–130、关闭音乐后不再产生振荡器、音乐与 SFX 开关独立；倍速越高每帧音效预算越低（1x>10x≥100x），100x 连续请求 20 次音效只实际振荡 ≤4 次；音乐按真实时间推进，不随 100x 加速；暂停/开面板时节拍不推进且无振荡器；最后开音乐音效实战跑 3 波无异常。
 * 运行：node test/deep19_music.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本内假 DOM/Canvas/FakeCtx；内存注入 window.__T 导出 startLevel/startEndless/frame/towerShot/enemyDie、MUSIC/musicTick、setMusic/musicOn/setSfx/sfxOn/setSpeed/speed、budget()（读 sfxBudget）、setPaused、getS、el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。b1>b10 且 b10≥b100；限流后的实际 OSC≤4（b100 为 100x 单次音效预算）；120 帧约 2 秒真实时间下 1x/100x 节拍差 ≤4；暂停时 OSC===0 且 beat===0。假音频只数振荡器不测实际声音。
 * 改版注意：音符/节拍调度、预算公式、节拍 BPM 范围、静音开关字段或 UI 暂停语义变化需按设计更新阈值；不能直接删限流或把 BPM 范围 arbitrarily 放大。
 */

// v6.4 背景音乐 + 倍速音效限流验证
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// OSC 统计 FakeCtx.createOscillator 被调用的次数（不是实际声音输出）；先定义计数器，下面 eval 后通过 window.AudioContext=FakeCtx 让游戏 Web Audio 走假实现。
var OSC = 0;
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame、towerShot/enemyDie 触发音效、MUSIC/musicTick、setMusic/musicOn 读 MUSIC_ON、setSfx/sfxOn 读 SFX_ON、setSpeed/speed 读写 speedMul、budget() 读 sfxBudget 每帧可用音效预算、setPaused 设 paused、getS 快照与 el；直接操作状态隔离音乐/音效/速度变量。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, towerShot: towerShot,\n' +
  '  enemyDie: enemyDie, MUSIC: MUSIC, musicTick: musicTick,\n' +
  '  setMusic: function(v){ MUSIC_ON = v; }, musicOn: function(){ return MUSIC_ON; },\n' +
  '  setSfx: function(v){ SFX_ON = v; }, sfxOn: function(){ return SFX_ON; },\n' +
  '  setSpeed: function(v){ speedMul = v; }, speed: function(){ return speedMul; },\n' +
  '  budget: function(){ return sfxBudget; },\n' +
  '  getS: function(){ return { wave: wave, hp: hp, running: running, paused: paused }; },\n' +
  '  setPaused: function(v){ paused = v; }, el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// Fake AudioParam：构造参数 v 为初始值，提供 setValueAtTime/exponentialRampToValueAtTime 仅更新 this.value 并返回 this（链式调用）；不模拟时间曲线，避免游戏调度音频参数时报错。
function Param(v){ this.value = v; }
Param.prototype.setValueAtTime = function(v){ this.value = v; return this; };
Param.prototype.exponentialRampToValueAtTime = function(v){ this.value = v; return this; };
// Fake Web Audio 上下文构造器：currentTime/sampleRate/destination 最小字段；下面各 create* 方法返回带 connect 的桩，createOscillator 每次递增 OSC，其 frequency/type 可设置；createBuffer 给 Float32Array 通道数据，为游戏合成 BGM/音效提供可运行对象，但不发出真实声音或校验音高。
function FakeCtx(){ this.currentTime = 0; this.sampleRate = 44100; this.destination = {}; }
FakeCtx.prototype.createOscillator = function(){ OSC++; return { type:'sine', frequency:new Param(440), connect:function(){}, start:function(){}, stop:function(){} }; };
FakeCtx.prototype.createGain = function(){ return { gain:new Param(1), connect:function(){} }; };
FakeCtx.prototype.createStereoPanner = function(){ return { pan:new Param(0), connect:function(){} }; };
FakeCtx.prototype.createDynamicsCompressor = function(){ return { connect:function(){} }; };
FakeCtx.prototype.createBuffer = function(c,len){ return { getChannelData:function(){ return new Float32Array(len); } }; };
FakeCtx.prototype.createBufferSource = function(){ return { buffer:null, connect:function(){}, start:function(){} }; };
FakeCtx.prototype.createBiquadFilter = function(){ return { type:'lowpass', frequency:new Param(1000), connect:function(){} }; };
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：classList 是空操作且 contains 恒 false，addEventListener 保存 _handlers 供 fire 派发，appendChild 返回子节点但不入队；innerHTML 存取 _html 不清 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600。只够跑音频/波次 UI 调用。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:800,height:600};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v;}}); return e; }
// 假 Canvas 2D：Proxy get 对 canvas 返回假节点、create*Gradient 返回带 addColorStop 的假对象、measureText 返回 10 宽，其余返回空函数；set 忽略写入并返回 true。不度量绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存并复用假节点；window 提供 AudioContext 与 webkitAudioContext 都指向 FakeCtx，让音频代码能创建假合成器；navigator/localStorage（内存 LS）/performance/requestAnimationFrame/alert 为最小桩。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){},AudioContext:FakeCtx,webkitAudioContext:FakeCtx};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常；置 NO_INTRO 跳过开场，eval 源码后取 window.__T，ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ console.log((c ? '  ✅ ' : '  ❌ ') + m); if (!c) fail++; }
// 帧时钟从 3e8ms 起，frames(n) 推进 n 帧，每帧 +16.7ms（60Hz 的真实时间近似）；n 为帧数无返回值。先用 startLevel(0) 让游戏进入可运行状态。
var CLK = 3e8;
function frames(n){ for (var i=0;i<n;i++) T.frame(CLK += 16.7); }

T.startLevel(0);
// ① 音乐运行：先关音效再单独开音乐，把 MUSIC.beat 与 OSC 清零，推 180 帧（原注释 3 秒真实时间）；要求 OSC>0 且 MUSIC.beat>0，证明音乐节拍调度真的创建了振荡器；BPM 必须在 90–130 的设计区间。
console.log('=== ① 背景音乐真的在响 ===');
T.setSfx(false); T.setMusic(false);            // 先只测音乐：关掉音效、开音乐
T.setMusic(true);
T.MUSIC.beat = 0; OSC = 0; frames(180);        // 3 秒真实时间
ok(OSC > 0 && T.MUSIC.beat > 0, '音乐在推进（节拍 ' + T.MUSIC.beat + '，振荡器 ' + OSC + ' 次）');
var bpm = T.MUSIC.bpm;
ok(bpm >= 90 && bpm <= 130, 'BPM 随波次动态调整（当前 ' + bpm.toFixed(0) + '）');

// ② 关闭音乐后跑 120 帧，OSC 必须为 0，不能只是停节拍还在发声。
console.log('=== ② 音乐开关真的能关 ===');
T.setMusic(false); OSC = 0; frames(120);
ok(OSC === 0, '关掉音乐后不再发声（振荡器 ' + OSC + '）');

// ③ 开关独立：音效关、音乐开，清节拍与计数后 120 帧 OSC>0，证明静音 SFX 不会误关 BGM；随后开回音效。
console.log('=== ③ 音乐与「音效」开关相互独立 ===');
T.setSfx(false); T.setMusic(true); T.MUSIC.beat = 0; OSC = 0; frames(120);
ok(OSC > 0, '音效关闭时音乐照样播放（振荡器 ' + OSC + '）');
T.setSfx(true);

// ④ 倍速限流：关音乐，把 speed 依次设 1/10/100 各跑 2 帧读取 budget() 为 b1/b10/b100；要求 b1>b10 且 b10≥b100（100 与 10 可相等，至少不反增）。再在 100x 跑 1 帧刷新预算，OSC 清零后触发 10 次塔射击与 10 次敌人死亡音效（共 20 次请求），实测振荡器不得 >4；不限流会是 20+。最后恢复 1x。
console.log('=== ④ 倍速越高，每帧音效越少（防爆音）===');
T.setMusic(false);
T.setSpeed(1);  frames(2); var b1 = T.budget();
T.setSpeed(10); frames(2); var b10 = T.budget();
T.setSpeed(100); frames(2); var b100 = T.budget();
ok(b1 > b10 && b10 >= b100, '每帧音效预算随倍速下降（1x=' + b1 + ' → 10x=' + b10 + ' → 100x=' + b100 + '）');
T.setSpeed(100); frames(1);                    // 重置为 100x 的预算
OSC = 0;
for (var i = 0; i < 10; i++) T.towerShot('fire', 100);
for (var j = 0; j < 10; j++) T.enemyDie('normal', 0, 100);
ok(OSC <= 4, '100x 下一帧最多放 ' + b100 + '+' + b100 + ' 次音效（实测 ' + OSC + '，不限流会是 20+）');
T.setSpeed(1);

// ⑤ 音乐按真实时间：开音乐、节拍清零、1x 下跑 120 帧（CLK 由外层加 16.7ms → 约 2 秒）取 c1；再将 speed=100、清零 MUSIC.beat 与 MUSIC.t 再跑 120 帧取 c100，两者拍数差绝对值 ≤4，允许调度取整误差，但 100x 不应把节拍乘倍。
console.log('=== ⑤ 音乐不随倍速加速（用真实时间）===');
T.setMusic(true); T.MUSIC.beat = 0; T.setSpeed(1);
var c1 = 0; for (var k = 0; k < 120; k++){ T.frame(CLK += 16.7); } c1 = T.MUSIC.beat + 0;
T.setSpeed(100); T.MUSIC.beat = 0; T.MUSIC.t = 0;
for (var k2 = 0; k2 < 120; k2++){ T.frame(CLK += 16.7); } var c100 = T.MUSIC.beat;
ok(Math.abs(c1 - c100) <= 4, '同样 2 秒真实时间，1x 推进 ' + c1 + ' 拍 / 100x 推进 ' + c100 + ' 拍（音乐不该被倍速带跑）');

// ⑥ 暂停静音：恢复 1x、reset beat=0，setPaused(true) 后跑 120 帧，OSC 必须 0 且 beat 保持 0（暂停期间既不推进也不出声）；之后恢复 paused=false。
console.log('=== ⑥ 暂停 / 开面板时音乐静下来 ===');
T.setSpeed(1); T.MUSIC.beat = 0; T.setPaused(true); OSC = 0; frames(120);
ok(OSC === 0 && T.MUSIC.beat === 0, '暂停时不推进节拍、不发声');
T.setPaused(false);

// ⑦ 实战：开音乐与音效，最多跑 9000 帧；遇 buffOv 可见就 fire 点击 buffList 第一项，直到波次≥3 或超时；只断言 errs 为空，不强制必须打到第 3 波。末尾 fail>0 时 exit(1)。
console.log('=== ⑦ 实战 3 波无报错 ===');
T.setMusic(true); T.setSfx(true);
var guard = 0;
while (guard < 9000 && T.getS().wave < 3){
  guard++;
  T.frame(CLK += 16.7);
  if (T.el('buffOv')._hidden === false){ var b = T.el('buffList'); if (b && b.children[0] && b.children[0].fire) b.children[0].fire('click'); }
}
ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
if (errs.length) errs.slice(0,3).forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v6.4 背景音乐 + 音效限流验证全部通过（0 失败）' : '  ❌ v6.4 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
