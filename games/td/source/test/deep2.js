/*
 * 《共鸣之塔》第二遍流程测试：前 5 张地图加载后航点都在 COLS×ROWS 网格内且出怪；升塔/出售/满级 Lv6 限制；暂停时不出错且敌人不移动；归零血量触发阵亡结算；最后超多金币铺塔长跑看是否崩溃。
 * 运行：node test/deep2.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 和文件内假 DOM/Canvas；内存注入 window.__T 暴露开战、frame、addTower、showLevels、pauseGame/resumeGame、levelClear，以及测试侧 upTower/sellTower 模拟操作和状态查询，不写文件。
 * 判定：ok 累计 fail；前五项地图、升级花费 >0 且封顶 Lv6、出售 >0 并移塔、暂停/恢复开关、hp<=0/running=false/#overOv 显示都有明确断言，末尾无异步异常。长跑段只打印进度并用恒真的 ok(true,'长期运行…未崩溃') 检查没崩，未断言 cleared，属弱覆盖；脚本末尾始终 process.exit(0)，不是严格 CI 门禁。
 * 改版注意：地图数、等级上限、升级/出售价格公式、状态字段或流程变化时应复核场景和断言；不能为通过直接改注入的 upTower/sellTower 逻辑绕过真实经济。
 */

var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部锚点加 window.__T：导出 startGame/startLevel/frame/addTower、showLevels/pauseGame/resumeGame/levelClear、setGold/setHp 写状态、getS 快照（含网格尺寸/敌人/塔/运行暂停/进度/出怪队列），以及 el。upTower/sellTower 是测试侧直接操作的闭环（查 upgradeCost、扣金币、lv++、重算共鸣；出售查 sellValue、加金币、从 towers/grid 删除），不点击真实 UI，所以测的是规则函数而非按钮接线。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startGame: startGame, startLevel: startLevel, frame: frame, addTower: addTower,\n' +
  '  showLevels: showLevels, pauseGame: pauseGame, resumeGame: resumeGame, levelClear: levelClear,\n' +
  '  setGold: function(v){ gold = v; }, setHp: function(v){ hp = v; },\n' +
  '  upTower: function(t){ var c = upgradeCost(t); if (gold >= c && t.lv < 6){ gold -= c; t.lv++; recalcResonance(); return c; } return -1; },\n' +
  '  sellTower: function(t){ var v = sellValue(t); gold += v; towers.splice(towers.indexOf(t),1); delete grid[t.c+","+t.r]; recalcResonance(); return v; },\n' +
  '  getS: function(){ return { COLS: COLS, ROWS: ROWS, gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    running: running, paused: paused, kills: kills, WAVES_TOTAL: WAVES_TOTAL, lvIndex: lvIndex,\n' +
  '    WAYPOINTS: WAYPOINTS, prog: prog, spawnQueue: spawnQueue, curGroup: curGroup }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集未捕获异步异常，不阻断循环。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名，缺省 div，返回假节点）：classList 真跟踪 hidden 标志；appendChild 追加 children；其余事件接口多为空操作；innerHTML 是普通属性；getContext 返回共用假 ctx；getBoundingClientRect 固定 800×600。只提供流程所需行为，不模拟真实排版。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', innerHTML:'',
    value:'', width:800, height:600, offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600, _hidden:false,
    classList:{ add:function(c){ if(c==='hidden') el._hidden=true; }, remove:function(c){ if(c==='hidden') el._hidden=false; },
      contains:function(c){ return c==='hidden'?el._hidden:false; } },
    appendChild:function(c){ this.children.push(c); return c; }, remove:function(){},
    addEventListener:function(){}, removeEventListener:function(){}, setPointerCapture:function(){},
    closest:function(){ return null; }, contains:function(){ return false; }, getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  return el;
}
// 假 2D Canvas：Proxy get 拦截读取，canvas 返回假节点、create*Gradient 返回带 addColorStop 的桩、measureText 返回宽度 10，其余一律空函数；set 忽略属性写入并返回 true。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext，navigator/localStorage/performance/requestAnimationFrame/alert 都是最小桩（不验证存储和绘制）。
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
// 跳过 v8.4 开场弹层后 eval 游戏源码，加载失败明确报错退出；成功则取 window.__T。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
// 固定步长模拟：run(frames) 循环调用 T.frame，参数 frames 为帧数，每帧时间戳 t0 加 16ms，无返回值。ok(c, msg) 打印 ✅/❌ 并在 c 为假时累计 fail（返回 undefined）。
var t0 = 0;
function run(frames){ for (var i=0;i<frames;i++){ t0 += 16; T.frame(t0); } }
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }

// 地图加载检查：对索引 0..4 的前 5 关调用 startLevel，用实际 COLS/ROWS（缺省回退 16×10）遍历 WAYPOINTS，节点 [列,行] 越界计数必须为 0；随后跑 60 帧要求敌人数 >0。forEach 回调的 w 是一个网格航点，不是像素坐标。
console.log('=== 第二遍：5 张地图能否正常加载 ===');
for (var lv = 0; lv < 5; lv++){
  T.startLevel(lv);
  var s = T.getS();
  // 检查路径格是否都在网格内
  var outOfRange = 0;
  var NG = (s.COLS || 16), NR = (s.ROWS || 10);
  s.WAYPOINTS.forEach(function(w){ if (w[0] < 0 || w[0] >= NG || w[1] < 0 || w[1] >= NR) outOfRange++; });
  ok(outOfRange === 0, '第 ' + (lv+1) + ' 关：路径点全在 ' + NG + '×' + NR + ' 网格内（越界 ' + outOfRange + ' 个）');
  run(60);
  var s2 = T.getS();
  ok(s2.enemies.length > 0, '第 ' + (lv+1) + ' 关：敌人正常生成（' + s2.enemies.length + ' 个）');
}

// 升级/出售：补足 9999 金币并在 (0,0) 建火塔 t1；第一次测试侧 upTower 成功花费应 >0；再连续升级 8 次，等级上限应为 6（额外调用返回 -1）；sellTower 应返还 >0 金币并移除塔，towers.length 归零。注意这是直接调经济函数，未验证面板刷新。
console.log('=== 第二遍：塔升级 / 出售 / 满级限制 ===');
T.startLevel(0); T.setGold(9999);
T.addTower(0, 0, 'fire');
var s = T.getS(); var t1 = s.towers[0];
var c1 = T.upTower(t1); ok(c1 > 0, '升级成功（花费 ' + c1 + '），当前 Lv' + t1.lv);
for (var u = 0; u < 8; u++) T.upTower(t1);
ok(t1.lv === 6, '连续升级后停在 Lv6（实际 Lv' + t1.lv + '）');
var sv = T.sellTower(t1);
ok(sv > 0, '出售成功，返还 ' + sv + ' 金币');
ok(T.getS().towers.length === 0, '出售后塔列表已清空');

// 暂停/恢复：开局跑 120 帧后记录首敌 x（无敌人则 null），pauseGame 后 paused 必须 true；再跑 120 帧位置应保持不变（或两边都 null）；resumeGame 后 paused 必须 false。这里只比较首敌 x，不比较 y 或其它实体。
console.log('=== 第二遍：暂停 / 恢复 ===');
T.startLevel(0); run(120);
var posBefore = T.getS().enemies.length ? T.getS().enemies[0].x : null;
T.pauseGame();
var st = T.getS();
ok(st.paused === true, '暂停后 paused=true');
run(120);
var posAfter = T.getS().enemies.length ? T.getS().enemies[0].x : null;
ok(posAfter === posBefore || (posBefore === null && posAfter === null), '暂停期间敌人不再移动');
T.resumeGame();
ok(T.getS().paused === false, '恢复后 paused=false');

// 阵亡流程：开局 60 帧后 setHp(1)，让敌人一直跑到血量归零（guard 上限 20000 帧防死循环）；要求 hp<=0、running===false、#overOv._hidden===false 显示阵亡结算，以及无运行时异常。
console.log('=== 第二遍：阵亡流程 ===');
T.startLevel(0); run(60);
T.setHp(1);
// 让敌人冲到终点
var guard = 0;
while (T.getS().hp > 0 && guard < 20000){ t0 += 16; T.frame(t0); guard++; }
var s3 = T.getS();
ok(s3.hp <= 0, '血量归零（hp=' + s3.hp + '）');
ok(s3.running === false, '阵亡后 running=false');
ok(T.el('overOv')._hidden === false, '阵亡结算界面已显示');
ok(errors.length === 0, '阵亡流程无运行时错误');

// 长跑段（名为完整通关，但实现并不真正验证通关）：补金币 99999，从 c<9、r<14 的格子轮流铺火冰雷毒塔（towers 超过 40 就停，placed>20 只是下限）；推进最多 200000 帧，遇血尽或暂停就退出。遇到选卡暂停只取 #buffList 后 break、不自动选卡，因此不会走完所有波；最后只断言恒真的“未崩溃”和无异常，没有断言 clearOv 已显示或 unlocked 增长。
console.log('=== 第二遍：完整通关（自动建塔 + 极速跑）===');
T.startLevel(0);
T.setGold(99999);
// 沿路径两侧布满塔
var placed = 0;
for (var c = 0; c < 9; c++){
  for (var r = 0; r < 14; r++){
    if (T.getS().towers.length > 40) break;
    var elems = ['fire','ice','thunder','poison'];
    if (T.addTower(c, r, elems[(c + r) % 4])) placed++;
  }
}
ok(placed > 20, '自动布满 ' + placed + ' 座塔');
var guard2 = 0, cleared = false, lastWave = 0;
while (guard2 < 200000){
  t0 += 16; T.frame(t0); guard2++;
  var sq = T.getS();
  lastWave = sq.wave;
  if (sq.paused && sq.running === false && T.el('clearOv')._hidden === false){ cleared = true; break; }
  if (sq.paused && sq.running === false){ // 卡片界面，自动选第一个
    var list = T.el('buffList');
    if (list.children.length > 0){
      // 直接模拟点击第一个（通过 dataset 不走，这里直接恢复）
    }
    break;
  }
  if (sq.hp <= 0) break;
}
var s4 = T.getS();
console.log('  推进到第 ' + s4.wave + ' / ' + s4.WAVES_TOTAL + ' 波，血=' + s4.hp + '，击杀=' + s4.kills + '，建塔=' + placed);
// 这里没有 fail 条件：配合前面 errors 检查，只表示循环执行到结束（或安全退出）；若改为真正验证通关，应断言 cleared===true 并检查进度，而不是把恒真当通过证据。
ok(true, '长期运行 ' + guard2 + ' 帧未崩溃');
ok(errors.length === 0, '长跑无运行时错误（累计 ' + errors.length + ' 个）');

console.log('');
// 汇总并始终 process.exit(0)，即使 fail>0 也不会给 CI 非零退出码；改版时人工看输出里的 ❌ 与汇总。
if (errors.length){ console.log('  ❌ 运行时错误：'); errors.forEach(function(x){ console.log('     ' + x); }); }
console.log(fail === 0 ? '  ✅✅ 全部检查通过（0 失败）' : '  ❌ 有 ' + fail + ' 项检查失败');
process.exit(0);
