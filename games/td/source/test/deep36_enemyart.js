/*
 * v8.11 敌人美术多风格专项：ENEMY_ART_LIST 4 套（默认 orbs 发光球，另几何/表情/装甲派等）且每套有 key/name/tip；每套都用离屏画布 enemySprite 程序绘制贴图（size>0、r>0、Proxy 记录 drawCalls>2，零图片资源）；几何派至少 6 种外形，BOSS=star、fast=tri、armor=hex，所有 ENEMY_SHAPE 类型都能创建贴图；按风格/敌人类型隔离缓存（同参不增、faces 另增 1、shapes boss 再增 1、切换风格清缓存）；cycleEnemyArt 循环 4 套回到起点；saveSettings 后 td_settings 含 armored，loadSettings 能恢复 armored、非法 poses 被忽略；设置面板 setArtBtn 文案含敌人美术且静态已绑定，绘制调用传入当前 ENEMY_ART/e.type；真实开局 12 波刷前 6 种敌人，四套风格各跑 40 帧无新增异常。
 * 运行：node test/deep36_enemyart.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas 及离屏 canvas 桩、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower/enemySprite、ENEMY_ART_LIST/ENEMY_SHAPE/enemyShapePath/cycleEnemyArt/enemyArtName/showSet/saveSettings/loadSettings、getArt/setArt(重置 enemyTex)、texCount/enemies 计数、ENEMIES、setWave/setGold(goldSet)、spawnEnemy/clearE/getS/el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。drawCalls 是 Proxy 对所有非特殊属性返回函数时的调用计数（仅代理指标，不检验像素造型）；缓存计数依赖 setArt 清空 enemyTex 的实现；风格切换/设置键按当前设计。
 * 改版注意：美术风格列表、几何映射、缓存键或设置恢复校验变化时同步测试；不要删缓存隔离/非法值忽略断言，也不要为凑 drawCalls 在桩里伪造绘图。
 */

// v8.11 专项：敌人美术多风格（发光球/几何派/表情派/装甲派）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/建塔、enemySprite 绘制入口、ENEMY_ART_LIST/ENEMY_SHAPE/enemyShapePath/cycleEnemyArt/enemyArtName、设置 UI showSet/saveSettings/loadSettings、getArt/setArt（写 ENEMY_ART 并清 enemyTex）、texCount 数 enemyTex 键、ENEMIES、setWave/setGold(goldSet)、spawnEnemy/clearE、getS（敌人/塔）与 el；测试可切风格洗缓存作受控检查。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  enemySprite: enemySprite, ENEMY_ART_LIST: ENEMY_ART_LIST, ENEMY_SHAPE: ENEMY_SHAPE, enemyShapePath: enemyShapePath,\n' +
  '  cycleEnemyArt: cycleEnemyArt, enemyArtName: enemyArtName, showSet: showSet, saveSettings: saveSettings,\n' +
  '  loadSettings: loadSettings, getArt: function(){ return ENEMY_ART; }, setArt: function(k){ ENEMY_ART = k; enemyTex = {}; },\n' +
  '  texCount: function(){ var n = 0; for (var k in enemyTex) n++; return n; }, ENEMIES: ENEMIES,\n' +
  '  setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); },\n' +
  '  spawnEnemy: spawnEnemy, clearE: function(){ enemies = []; },\n' +
  '  getS: function(){ return { enemies: enemies, towers: towers }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/offsetLeft；classList 空操作，addEventListener 存 _handlers 供 fire，appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回共用 ctx，getBoundingClientRect 固定 200×200。只用于设置面板文本与事件，不能验证真实像素。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// drawCalls 计数假 ctx 的方法调用数；Proxy get 对 canvas/渐变/measureText 做特殊返回，其余属性都返回一个先递增 drawCalls 的函数，set 忽略写入。它衡量离屏绘制是否执行了若干步，不等于实际画出了正确形状或成本。
var drawCalls = 0;
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};};
  return function(){ drawCalls++; }; }, set:function(){return true;} });
// document.getElementById 按 id 缓存假节点；createElement(t) 对 canvas 特殊处理：额外给 getContext 返回共用 ctx、width/height 初始 0、__seq 递增标识不同离屏画布（enemySprite 创建的贴图 canvas）。其他标签仍是普通假节点；window/navigator/performance/requestAnimationFrame/alert 为最小桩，localStorage 用内存 LS 真实存取设置串。
var cache={};
var canvasSeq = 0;
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },
  createElement:function(t){
    var el = mkEl(t);
    if (t === 'canvas'){ el.getContext = function(){ return ctx; }; el.width = 0; el.height = 0; el.__seq = ++canvasSeq; }
    return el;
  },
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.NO_INTRO = true;
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 后取 T；ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 风格清单：ENEMY_ART_LIST.length===4；每个 a 必有 key/name/tip 且打印名称/提示（tip）；默认第一项 key==='orbs'（保留老玩家原来的发光球观感）。
console.log('=== ① 4 套美术风格都在 ===');
ok(T.ENEMY_ART_LIST.length === 4, '共 ' + T.ENEMY_ART_LIST.length + ' 套敌人美术风格');
T.ENEMY_ART_LIST.forEach(function(a){ ok(a.key && a.name && a.tip, '「' + a.name + '」：' + a.tip); });
ok(T.ENEMY_ART_LIST[0].key === 'orbs', '默认是原版「发光球」（不改变老玩家观感）');

// ② 绘制入口：types=Object.keys(ENEMIES)；每套风格 setArt(key) 清缓存、drawCalls 清零，再以颜色 '#ff5a2a'、半径 12、非受击(false)、风格 key、敌种 normal 调 enemySprite，返回的 tex 必须有 cv（离屏画布）、size>0、r>0 且 drawCalls>2。只验证确有离屏创建和若干绘制调用，不比对图像；没有 new Image 等断言，靠 Fake 环境和源码风格保证程序绘制。
console.log('=== ② 每套风格都能生成贴图（程序绘制、零图片资源）===');
var types = Object.keys(T.ENEMIES);
T.ENEMY_ART_LIST.forEach(function(a){
  T.setArt(a.key);
  drawCalls = 0;
  var tex = T.enemySprite('#ff5a2a', 12, false, a.key, 'normal');
  ok(tex && tex.cv && tex.size > 0 && tex.r > 0 && drawCalls > 2,
     '「' + a.name + '」能画出贴图（画布 ' + tex.size + 'px，绘制调用 ' + drawCalls + ' 次）');
});

// ③ 几何外形：用 ENEMY_SHAPE 对每个敌人类型取值（缺省 'circle'）收进 shapes，去重后≥6 种；重点映射 boss→star、fast→tri、armor→hex 一眼可辨。再对 ENEMY_SHAPE 每个类型 t3：drawCalls 清零、setArt('shapes')，以同一颜色和形状模式 enemySprite(...,'shapes',t3)，返回 tex 非空且 drawCalls≥2，任何失败累计 shapeBad 并要求 0。
console.log('=== ③ 几何派：每种敌人一种外形 ===');
var shapes = {};
types.forEach(function(t2){ shapes[T.ENEMY_SHAPE[t2] || 'circle'] = 1; });
ok(Object.keys(shapes).length >= 6, '共用到 ' + Object.keys(shapes).length + ' 种几何外形（' + Object.keys(shapes).join('/') + '）');
ok(T.ENEMY_SHAPE.boss === 'star' && T.ENEMY_SHAPE.fast === 'tri' && T.ENEMY_SHAPE.armor === 'hex',
   'BOSS=星形 / 疾行者=三角 / 装甲=六边形（一眼能分辨）');
var shapeBad = 0;
Object.keys(T.ENEMY_SHAPE).forEach(function(t3){
  drawCalls = 0;
  T.setArt('shapes');
  var tex = T.enemySprite('#9a8cd0', 12, false, 'shapes', t3);
  if (!tex || drawCalls < 2) shapeBad++;
});
ok(shapeBad === 0, '所有敌人类型都能画出对应几何外形（' + Object.keys(T.ENEMY_SHAPE).length + ' 种，0 失败）');

// ④ 缓存隔离：setArt('orbs') 后先生成一个 normal orbs 贴图记 n1=texCount；相同参数再调一次，texCount 必须仍 n1（命中缓存）；用 '#ff5a2a',12,false,'faces','normal' 生成，计数必须 n1+1（faces 不能复用 orbs 图）；再生成 'shapes','boss'（新风格），计数 n1+2 且 >n1（不同风格/类型各有自己的键）。这里以 enemyTex 键数量作为缓存命中代理。
console.log('=== ④ 贴图缓存按风格隔离（切风格不会用旧图）===');
T.setArt('orbs');
T.enemySprite('#ff5a2a', 12, false, 'orbs', 'normal');
var n1 = T.texCount();
T.enemySprite('#ff5a2a', 12, false, 'orbs', 'normal');
ok(T.texCount() === n1, '同风格同参数命中缓存（贴图数不变 = ' + n1 + '）');
T.enemySprite('#ff5a2a', 12, false, 'faces', 'normal');
ok(T.texCount() === n1 + 1, '换风格会生成新贴图（缓存按风格隔离，' + n1 + ' → ' + T.texCount() + '）');
T.enemySprite('#ff5a2a', 12, false, 'shapes', 'boss');
ok(T.texCount() === n1 + 2 && T.texCount() > n1, '同风格不同敌人类型也各自独立缓存');

// ⑤ 切换与存档：记 start=getArt()，cycleEnemyArt() 后当前风格应改变且 texCount()===0（重置贴图缓存）。setArt('orbs') 定起点后连续 cycle 四次，每次收集 seq；去重 4 种且最终回到 'orbs'（四项闭环）。setArt('armored') 后 saveSettings()，内存 localStorage 'td_settings' 文本应匹配 /armored/；再 setArt('orbs') 后 loadSettings() 应恢复 'armored'。setArt('poses')（非法风格）后 loadSettings 仍保持 'armored' 不变、不抛错。
console.log('=== ⑤ 切换与持久化 ===');
var start = T.getArt();
T.cycleEnemyArt();
ok(T.getArt() !== start, '切换后风格变了（' + T.enemyArtName(start) + ' → ' + T.enemyArtName(T.getArt()) + '）');
ok(T.texCount() === 0, '切换时清空贴图缓存（下次绘制用新风格重生成）');
T.setArt('orbs');                 /* 显式定起点，保证这段断言可复现 */
var seq = [];
for (var i = 0; i < 4; i++){ T.cycleEnemyArt(); seq.push(T.getArt()); }
var seenArt = {};
seq.forEach(function(k){ seenArt[k] = 1; });
ok(Object.keys(seenArt).length === 4, '连续切 4 次会轮遍全部 4 种风格（' + seq.map(function(k){ return T.enemyArtName(k); }).join(' → ') + '）');
ok(T.getArt() === 'orbs', '切满 4 次正好回到起点（形成循环）');
T.setArt('armored');
T.saveSettings();
var raw = global.localStorage.getItem('td_settings');
ok(/armored/.test(String(raw)), '风格写进了设置存档（td_settings 含 armored）');
T.setArt('orbs');
T.loadSettings();
ok(T.getArt() === 'armored', '重新读设置能恢复上次选的美术（' + T.enemyArtName(T.getArt()) + '）');
T.setArt('poses');
T.loadSettings();
ok(T.getArt() === 'armored', '存档里的非法风格值会被忽略（不会崩）');

// ⑥ 入口与实战：showSet('start') 后 #setArtBtn.textContent 必须匹配 /敌人美术/；源码包含 on('setArtBtn'（按钮已有绑定，只查文本不实际点）；源码必须出现 enemySprite(e.color, e.r, e.hitFlash > 0, ENEMY_ART, e.type)，确认绘制把当前风格和敌种传给贴图函数，而不仅是设置页可用。最后 startLevel(0)、给 99999 金币、setWave(12)、clearE，然后 spawn 前 6 个敌人类型；每套或形状 ['orbs','shapes','faces','armored'] 设 setArt 后跑 40 帧（t0 每帧 +16ms），新增异步异常必须为 0。收尾再验 errs 为空并按 fail 退出（>0 为 1）。
console.log('=== ⑥ 设置面板入口 + 实战绘制 ===');
T.showSet('start');
ok(/敌人美术/.test(String(T.el('setArtBtn').textContent)), '设置面板有「' + T.el('setArtBtn').textContent + '」按钮');
ok(html.indexOf("on('setArtBtn'") >= 0, '按钮已绑定点击事件（点击即切换）');
ok(html.indexOf('enemySprite(e.color, e.r, e.hitFlash > 0, ENEMY_ART, e.type)') >= 0,
   '战场绘制时把当前风格与敌人类型传进贴图函数');
T.startLevel(0); T.setGold(99999); T.setWave(12);
T.clearE();
types.slice(0, 6).forEach(function(t4){ T.spawnEnemy(t4); });
var t0 = 0, err0 = errs.length;
['orbs', 'shapes', 'faces', 'armored'].forEach(function(a){
  T.setArt(a);
  for (var f = 0; f < 40; f++){ t0 += 16; T.frame(t0); }
});
ok(errs.length === err0, '4 套风格各跑 40 帧无报错（新增 ' + (errs.length - err0) + ' 条）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.11 敌人美术多风格专项全部通过（0 失败）' : '  ❌ v8.11 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
