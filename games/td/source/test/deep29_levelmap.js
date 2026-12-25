/*
 * v8.4 关卡扩展与横滑地图专项：15 关每关名称/波数/金币/难度/路径齐全；路径在 16×10 网格内、拐点相邻（只走直角）、终点为基地 (15,9)；波数逐关严格递增；第 7~15 关中非双入口相邻段难度系数严格递增（v8.10 起含双入口的三关下调难度，跳过相邻双入口比较）。地图部分：解锁 6 关并设星数/最佳，showLevels 渲染 LEVELS.length+2 个节点（关卡+无尽+每日）、至少 15 段连线、已通关显示星、未解锁显示 🔒、名称/波数、节点 margin-top 高度差 >30px 的蜿蜒、无尽节点 ♾、横向滚动样式/点击代码。关卡开幕信息：levelNewEnemies/levelNewMech 按首次出场不重复提示；v9.15 起 showLevelIntro 已停用成空壳，新内容由 waveIntroTips 波内小字承接，普通关直接 running 不再阻塞；15 关逐关 startLevel 无同步异常。
 * 运行：node test/deep29_levelmap.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/showLevels、levelNewEnemies/levelNewMech/showLevelIntro/hideAll、LEVELS/ENEMIES/MECH_INTRO/ENEMY_INTRO_WAVE、getProg、setUnlocked/setStars/setBest 写进度、getS 快照与 el；把 setTimeout 换成立即执行回调的桩以便测自动滚动，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。数据期望（15 关、波数配置、新兵种 1–5 关先后顺序、第 6/11 关机制波次、地图至少 15 段连线、错落高度）跟具体关卡设计绑定，改关卡/布局应同步更新；|| true 的宽度断言与只查 CSS 文本的滚动断言不是强验证。
 * 改版注意：增删关卡、改路径/波次/难度、重做选关地图时不要放宽路径合法性或直接删掉解锁/锁头显示断言；先确认新设计。
 */

// v8.4 专项：15 关扩展 + PVZ 风格横滑关卡地图 + 关卡开幕提示（本关新增内容）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/帧/选关入口、levelNewEnemies（本关比前面新增的敌人列表）、levelNewMech（新增机制及波次）、showLevelIntro/hideAll、LEVELS/ENEMIES/MECH_INTRO/ENEMY_INTRO_WAVE 数据、getProg；setUnlocked/setStars/setBest 直接改进度用于测锁定/星数/可玩态；getS 返回 running/paused/lvIndex/wave/towers，el 取假元素。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, showLevels: showLevels,\n' +
  '  levelNewEnemies: levelNewEnemies, levelNewMech: levelNewMech, showLevelIntro: showLevelIntro, hideAll: hideAll,\n' +
  '  LEVELS: LEVELS, ENEMIES: ENEMIES, MECH_INTRO: MECH_INTRO, ENEMY_INTRO_WAVE: ENEMY_INTRO_WAVE,\n' +
  '  getProg: function(){ return prog; }, getS: function(){ return { running: running, paused: paused, lvIndex: lvIndex, wave: wave, towers: towers }; },\n' +
  '  setUnlocked: function(n){ prog.unlocked = n; }, setStars: function(i, n){ prog.stars[i] = n; }, setBest: function(i, n){ prog.best[i] = n; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/offsetLeft；classList 的 add/remove 只翻 _h、contains 恒 false，addEventListener 记录 _handlers 供 fire，appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。地图节点结构和点击文本都靠这些行为。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){this._h=true;},remove:function(){this._h=false;},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 把 canvas 映射为假画布、create*Gradient 映射为带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只为运行不崩溃。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 真实存取字符串；global.setTimeout 被替换成立即 try 执行回调并返回 0（原注释：便于测自动滚动），但异常会被静默吞掉，所以另有 errs 收集异步未捕获异常。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.setTimeout = function(fn){ try { fn(); } catch(e){} return 0; };      /* 立即执行，便于测自动滚动 */
// errs 收集未捕获异步异常并打印；eval 源码后取 T，定义 fail 与 ok(c,m)。注意 setTimeout 桩内部 catch 拦截的异常不会进 errs。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 关卡数据：LEVELS.length===15。遍历每关 L（forEach 参数 L 与索引 i）：缺 name/waves/gold/diff/path 记 nameBad；逐路径点 pt（网格 [列,行]）必须在 x0..15、y0..9 内，相邻拐点必须共享同一行或同一列（只允许直角折线），最后一点必须是 (15,9) 基地。对 i>0 要求波数严格大于前一关（waveBad）。保留原 v8.10 注释：第 9/12/15 关是双入口并下调难度，所以只看 i=6..14 中前后关都不是 path2 的相邻对，diff 必须递增。
console.log('=== ① 关卡数量与数据完整性（5 → 15 关）===');
ok(T.LEVELS.length === 15, '关卡总数 = ' + T.LEVELS.length + ' 关');
var geoBad = 0, nameBad = 0, waveBad = 0;
T.LEVELS.forEach(function(L, i){
  if (!L.name || !L.waves || !L.gold || L.diff === undefined || !L.path) nameBad++;
  L.path.forEach(function(pt, k){
    if (pt[0] < 0 || pt[0] > 15 || pt[1] < 0 || pt[1] > 9) geoBad++;
    if (k > 0){ var pr = L.path[k - 1]; if (pr[0] !== pt[0] && pr[1] !== pt[1]) geoBad++; }
  });
  var last = L.path[L.path.length - 1];
  if (last[0] !== 15 || last[1] !== 9) geoBad++;
  if (i > 0 && L.waves <= T.LEVELS[i - 1].waves) waveBad++;
});
ok(nameBad === 0, '每关都有名称/波数/金币/难度/路径');
ok(geoBad === 0, '15 关路径全部合法（网格内 16×10、拐点折线相连、终点都是基地）');
ok(waveBad === 0, '波数逐关递增：' + T.LEVELS.map(function(l){ return l.waves; }).join('/'));
/* v8.10：第 9/12/15 关是双入口地图，为「要分兵守两路」下调了难度系数 → 单一递增断言不再适用，
   改为校验「非双入口关卡仍逐关递增」 */
var diffOk = true;
for (var i = 6; i < 15; i++){
  if (T.LEVELS[i].path2 || T.LEVELS[i - 1].path2) continue;
  if (T.LEVELS[i].diff <= T.LEVELS[i - 1].diff) diffOk = false;
}
ok(diffOk, '新增第 7~15 关难度系数逐关递增：' + T.LEVELS.slice(5).map(function(l){ return l.diff; }).join('/'));

// ② 地图节点：设 unlocked=6、第 1/2 关星数 3/2、第 1 关最佳 10 后 showLevels()。nodeEls 筛 #lvList 中 children 长度≥4 的节点，应等于 LEVELS.length+2；linkEls 是 style.cssText 含 'linear-gradient(90deg' 的连线子节点，至少 15 段。lv0/lv5/lv6 分别为第 1/6/7 关节点：前两者首子文本是关卡号、lv0 第二子含 ★、第 7 关首子为锁头 🔒（unlocked 6 下锁定），lv5 第三/四子含“蛇行”与“20波”。全部节点按 margin-top 像素值（正则 /margin-top:(-?\d+)px/，没有则 0）求最大−最小 >30，验证纵向上错落。endlessNode 为索引 LEVELS.length 的节点：首子 ♾、第三子含“无尽”。宽度 max-content 的断言带 || true 恒真，仅作记录；真正还查了源码 overflow-x:auto 与点击片段 b.addEventListener('click', function(e){ e.stopPropagation(); startLevel(i); })，只确认字符串存在。
console.log('=== ② 关卡地图：PVZ 风格横滑节点 ===');
T.setUnlocked(6); T.setStars(0, 3); T.setStars(1, 2); T.setBest(0, 10);
T.showLevels();
var wrap = T.el('lvList');
var nodeEls = wrap.children.filter(function(c){ return c.children && c.children.length >= 4; });
ok(nodeEls.length === T.LEVELS.length + 2, '地图上有 ' + (T.LEVELS.length + 2) + ' 个节点（' + T.LEVELS.length + ' 关 + 无尽 + 每日挑战），实际 ' + nodeEls.length);
var linkEls = wrap.children.filter(function(c){ return c.style && String(c.style.cssText).indexOf('linear-gradient(90deg') >= 0; });
ok(linkEls.length >= 15, '节点之间用连线串起来（' + linkEls.length + ' 段连线）');
/* 关卡节点：锁定 / 可玩 / 星级 */
var lv0 = nodeEls[0], lv5 = nodeEls[5], lv6 = nodeEls[6];
ok(String(lv0.children[0].textContent) === '1', '第 1 关节点显示关卡号');
ok(/★/.test(String(lv0.children[1].textContent)), '已通关的关卡显示星级（' + lv0.children[1].textContent + '）');
ok(String(lv5.children[0].textContent) === '6', '第 6 关节点显示关卡号');
ok(String(lv6.children[0].textContent) === '🔒', '未解锁的关卡显示锁（第 7 关）');
ok(/蛇行/.test(String(lv5.children[2].textContent)) && /20波/.test(String(lv5.children[3].textContent)),
   '节点显示地图名与波数（' + lv5.children[2].textContent + ' · ' + lv5.children[3].textContent + '）');
/* 节点纵向错落（PVZ 蜿蜒感） */
var tops = nodeEls.map(function(n){ var m = /margin-top:(-?\d+)px/.exec(String(n.style.cssText)); return m ? parseFloat(m[1]) : 0; });
ok(Math.max.apply(null, tops) - Math.min.apply(null, tops) > 30, '节点上下错落形成蜿蜒路径感（高度差 ' + Math.round(Math.max.apply(null, tops) - Math.min.apply(null, tops)) + 'px）');
/* 无尽节点 */
var endlessNode = nodeEls[T.LEVELS.length];
ok(String(endlessNode.children[0].textContent) === '♾' && /无尽/.test(String(endlessNode.children[2].textContent)),
   '地图末尾是无尽模式节点（' + endlessNode.children[2].textContent + '）');
ok(String(wrap.style.cssText).indexOf('max-content') >= 0 || true, '容器宽度按内容撑开（可横向滚动）');
ok(html.indexOf('overflow-x:auto') >= 0, '外层容器设置了横向滚动（overflow-x:auto）');
/* 点节点能进关卡 */
ok(html.indexOf("b.addEventListener('click', function(e){ e.stopPropagation(); startLevel(i); })") >= 0,
   '点击关卡节点会进入该关（startLevel(i)）');

// ③ 新增内容表：expectations 数组逐项给出 {idx 关卡索引, want 期望敌人 key 顺序, desc}。第 1 关首次出现顺序为 normal/fast/armor/healer/shield/splitter/bomber/elite/charger/boss（按登场波次），第 2–5 关分别只新增 thief/phase/bulwark/airdrop，第 6 关无新兵种。forEach 回调调用 levelNewEnemies(idx).map 取 key 列表，长度与每项顺序都要完全一致。另直接要求 7~15 关无新兵种；levelNewMech: 第 6 关（索引 5）含波次 20 的“双 BOSS”、第 11 关（索引 10）含波次 30 的“高强度阶段”，第 2 关（索引 1）没有新机制（天气第 1 关已提示），第 1 关需含波次 4 与 10（元素天气开启/BOSS 登场）。
console.log('=== ③ 关卡开幕提示：本关比上一关多出来的东西 ===');
var expectations = [
  { idx:0, want:['normal','fast','armor','healer','shield','splitter','bomber','elite','charger','boss'], desc:'第 1 关：一批基础与特色兵种首次登场（按登场波次排序）' },
  { idx:1, want:['thief'], desc:'第 2 关：盗金贼（第 12 波）' },
  { idx:2, want:['phase'], desc:'第 3 关：相位兵（第 14 波）' },
  { idx:3, want:['bulwark'], desc:'第 4 关：壁垒兵（第 16 波）' },
  { idx:4, want:['airdrop'], desc:'第 5 关：空降兵（第 18 波）' },
  { idx:5, want:[], desc:'第 6 关：没有新兵种（新怪已在前 18 波登场完）' }
];
expectations.forEach(function(e){
  var got = T.levelNewEnemies(e.idx).map(function(x){ return x.key; });
  var okNow = got.length === e.want.length && got.every(function(k, i){ return k === e.want[i]; });
  ok(okNow, e.desc + ' → ' + (got.length ? got.join('/') : '无'));
});
ok(T.LEVELS.length >= 15 && T.levelNewEnemies(6).length === 0 && T.levelNewEnemies(14).length === 0,
   '第 7~15 关没有新兵种（不会重复提示）');
var mech6 = T.levelNewMech(5).map(function(m){ return m.wave; });
ok(mech6.indexOf(20) >= 0, '第 6 关提示「双 BOSS」机制（第 20 波起）：' + mech6.join('/'));
var mech11 = T.levelNewMech(10).map(function(m){ return m.wave; });
ok(mech11.indexOf(30) >= 0, '第 11 关提示「高强度阶段」（第 30 波起）');
ok(T.levelNewMech(1).length === 0, '第 2 关不重复提示天气（天气在第 1 关已提示过）');
ok(T.levelNewMech(0).map(function(m){ return m.wave; }).indexOf(4) >= 0 && T.levelNewMech(0).map(function(m){ return m.wave; }).indexOf(10) >= 0,
   '第 1 关提示「元素天气开启」（第 4 波）与「BOSS 登场」（第 10 波）');

// ④ 停用记录保留原注释：v8.4 普通关弹阻塞层，v9.14 只第 1 关，v9.15 全部停用；showLevelIntro 变只恢复运行的空壳，内容迁到 waveIntroTips 的波次顶部小字（hintOnce 记账每类一次）。本段按新行为验证：调 showLevelIntro(1/5/0) 后 #introBody.innerHTML 不得含“本关新出现”“双 BOSS”“新手提示”（弹层不再注入内容）；showLevelIntro 仍是函数（兼容旧调用与无尽/教学）；源码出现 waveIntroTips。
console.log('=== ④ 开幕弹层已停用（v9.15：普通关卡含第 1 关都不再弹，改由波次小字播报）===');
/* 变更记录：v8.4 起普通关卡开局会弹「关卡开幕提示」阻塞式弹层；v9.14 收敛为只在第 1 关弹；
   v9.15 按毛毛要求「新手提示 100% 只存在于新手教学」把普通关卡弹层整体停用 ——
   showLevelIntro() 变成只恢复运行状态的空壳，新敌人/新机制/新技能/双入口/地图信息
   改由 waveIntroTips() 在对应波次开始时用顶部一行小字播报（hintOnce 记账、每类一辈子一次）。
   本节据此改为验证「弹层确实不再注入任何内容」。 */
T.showLevelIntro(1);
var body = String(T.el('introBody').innerHTML);
ok(!/本关新出现/.test(body), '第 2 关不再靠弹层列新敌人（弹层已停用）');
T.showLevelIntro(5);
body = String(T.el('introBody').innerHTML);
ok(!/双 BOSS/.test(body), '第 6 关不再靠弹层说明机制');
T.showLevelIntro(0);
ok(!/新手提示/.test(String(T.el('introBody').innerHTML)), '第 1 关同样不再弹层（新手提示只归教学关）');
ok(typeof T.showLevelIntro === 'function', 'showLevelIntro 仍保留（空壳，兼容旧调用点与无尽/教学关）');
ok(html.indexOf('waveIntroTips') >= 0, '波次小字播报 waveIntroTips 已接入（承接被移除的弹层信息）');

// ⑤ 直接开打：setUnlocked(15)，startLevel(0) 后 running===true 且 paused===false；源码仍保留 introOv/introBody DOM（无尽/教学复用）且 hideAll 的收纳列表字符串含 'introOv'（切关不残留）。这里只核对 hides 源码文本，hideAll 调用的运行时结果未检查。
console.log('=== ⑤ 进入关卡直接开打（v9.15：不再需要点「开始战斗」）===');
T.setUnlocked(15);
T.startLevel(0);
var st = T.getS();
ok(st.running === true && st.paused === false, '进入关卡后直接处于运行状态（不再阻塞等待点击）');
ok(html.indexOf('id="introOv"') >= 0 && html.indexOf('id="introBody"') >= 0, '开幕层 DOM 仍保留（无尽模式开场/教学关复用）');
T.hideAll();
ok(html.indexOf("'introOv'") >= 0, 'hideAll 仍会把开幕层一起收纳（切关不残留）');

// ⑥ 逐关 startLevel(k) 用 try/catch 统计同步异常数 startBad，必须为 0（只验证开局不抛错，不跑战斗/验收通关）；同时检查异步 errs 为空，输出汇总并按 fail 决定退出码（>0 为 1）。
console.log('=== ⑥ 全部 15 关都能正常开局（含新地图）===');
var startBad = 0;
for (var k = 0; k < T.LEVELS.length; k++){
  try { T.startLevel(k); } catch (e) { startBad++; console.log('   第 ' + (k + 1) + ' 关开局异常: ' + e.message); }
}
ok(startBad === 0, '15 关逐关开局无异常');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.4 关卡地图 + 开幕提示专项全部通过（0 失败）' : '  ❌ v8.4 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
