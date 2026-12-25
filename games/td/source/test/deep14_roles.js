/*
 * v5.5 炮塔角色标签 UI 专项：建塔面板角色徽标（class="cr"、角色名与专属色、描边/半透明底、字号/nowrap、放在名称行之后数值行之前）、对单/对群 5 星条（实心★与空心☆数量、暖色/冷色、空星色灰，整卡恰 10 颗）；图鉴炮塔页“角色：”行与 4/1 星；字段缺失或非法（空串/字符串数字/越界）回落「—」且不出现 undefined；超长角色名截断 ≤4 字；不破坏 ELEMS 数值；openBuild 实战路径每张卡有角色行、跑帧无异常；补丁幂等标记与函数只出现一次。
 * 运行：node test/deep14_roles.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas；依赖游戏侧 roles 补丁（标记 ROLES_PATCH_V1，来源 patches/p_b_roles.py），运行时向 ELEMS 临时补 role/soloStar/groupStar 来测渲染，并删字段测兜底；内存注入 window.__T 导出 ELEMS、buildCard/bookTowerCard/roleRowHTML/roleBookLineHTML/roleTagOf/statLine/bookShow/bookRender、startLevel/frame/addTower/openBuild、getS、setGold、openSel、el，不写文件。
 * 判定：ok 累计 fail，全部过 exit(0) 否则 exit(1)。这里测的是展示层（由另一路写入 role/star 数据），不测角色分类算法本身；临时改的 ELEMS.fire 字段最后按 keep 恢复/删除，避免影响假设。
 * 改版注意：面板/图鉴 HTML 模板、类名、角色配色、上下限或星数改为非 5 星时需按新设计更新；不能为通过而把兜底断言改成接受 undefined 或删掉角色行。
 */

// v5.5 专项验证：炮塔角色标签 UI（建塔面板角色徽标 + 对单/对群星级条 + 图鉴角色行）
// 依赖补丁 patches/p_b_roles.py（标记 ROLES_PATCH_V1）
// 注意：role / soloStar / groupStar 由另一路写入，本套件用「运行时临时补字段」验证渲染，
//       并用「删字段」验证兜底（不得出现 undefined）。
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出 ELEMS 与构建/渲染函数 buildCard、bookTowerCard、roleRowHTML、roleBookLineHTML、roleTagOf、statLine、bookShow、bookRender，及 startLevel/frame/addTower/openBuild、getS 快照、setGold、openSel()（返回当前选中信息对象 sel）与 el；便于直接调 HTML 生成器并走一次真实建塔面板。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { ELEMS: ELEMS, buildCard: buildCard, bookTowerCard: bookTowerCard,\n' +
  '  roleRowHTML: roleRowHTML, roleBookLineHTML: roleBookLineHTML, roleTagOf: roleTagOf,\n' +
  '  statLine: statLine, bookShow: bookShow, bookRender: bookRender,\n' +
  '  startLevel: startLevel, frame: frame, addTower: addTower, openBuild: openBuild,\n' +
  '  getS: function(){ return { gold: gold, wave: wave, enemies: enemies, running: running,\n' +
  '    menuPause: menuPause, lvIndex: lvIndex }; },\n' +
  '  setGold: function(v){ gold = v; }, openSel: function(){ return sel; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常，末尾要求为空。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（t 为标签名、缺省 div，返回假节点）：classList 真实跟踪 hidden，appendChild 维护 children，addEventListener 记录 _handlers 供 fire 派发，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空 children，用于面板/图鉴重渲染后查子节点。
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
    set:function(v){ el._html = v; el.children = []; }
  });
  return el;
}
// 假 2D Canvas：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余为空函数；set 忽略写入并返回 true。只保证帧绘制不抛错。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext；navigator/localStorage（恒 null）/performance/requestAnimationFrame/alert 最小桩。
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
// 同步初始隐藏态：用带 /g 的正则枚举 HTML 中 class="ov hidden" 的 div 的 id，把假缓存节点 _hidden 设 true，模拟真实浏览器解析 class（桩不会解析 CSS）；正则只覆盖这种固定写法的弹窗。
(function(){
  var re = /<div class="ov hidden" id="([A-Za-z0-9_]+)">/g, m;
  while ((m = re.exec(html))){ if (!elCache[m[1]]) elCache[m[1]] = mkEl(); elCache[m[1]]._hidden = true; }
})();
// 跳过开场弹层后 eval 源码，加载失败打印并 exit(1)；取 __T，定义 fail、ok(c,msg)、CLK=1e6 和 step(n)（每步 +16.7ms 调 T.frame）。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
var CLK = 1e6;
function step(n){ for (var i = 0; i < n; i++){ CLK += 16.7; T.frame(CLK); } }
// 显示常量：SOLID=★（实心）、HOLLOW=☆（空心）、DASH=—（缺数据占位）。cnt(s,ch) 用动态正则 /ch/g 统计出现次数；soloSeg(h) 取“对单 ”到“对群 ”之间的对单星级段，groupSeg(h) 取“对群 ”之后的对群段；它们只切字符串用于计数，不解析 DOM。
var SOLID = '\u2605', HOLLOW = '\u2606', DASH = '\u2014';
function cnt(s, ch){ return (s.match(new RegExp(ch, 'g')) || []).length; }
function soloSeg(h){ return h.substring(h.indexOf('\u5bf9\u5355 '), h.indexOf('\u5bf9\u7fa4 ')); }
function groupSeg(h){ return h.substring(h.indexOf('\u5bf9\u7fa4 ')); }

// ① 建塔卡：先确认静态源码含 ROLES_PATCH_V1。读取 ELEMS.fire 原 role/soloStar/groupStar 存 keep，运行时改为 单体/4/2 后调 T.buildCard('fire')：HTML 需含 class="cr"、">单体</span>"、1px #ffd76a 描边、rgba(255,215,106,0.16) 底、10.5px 字号与 nowrap；按索引验证名称行(塔</span>) → 角色行(class="cr") → 数值行(class="cs") 顺序。对单段需 4★+1☆，对群段 2★+3☆，整卡共 10 颗星；对单暖色 #ffd76a、对群冷色 #8fe4ff、空星 rgba(180,170,215,.35)；数值行仍含“伤害/攻速/射程”且无旧 statLine 占位文字。随后改成 溅射/1/5，验证徽标文字、边框色 #ff9a5a 和边界星级 1/5 正确。
console.log('=== ① 建塔面板：角色徽标 + 星级条（运行时临时补字段）===');
ok(html.indexOf('ROLES_PATCH_V1') >= 0, '补丁标记 ROLES_PATCH_V1 存在');
var fire = T.ELEMS.fire;
var keep = { role: fire.role, soloStar: fire.soloStar, groupStar: fire.groupStar };
fire.role = '\u5355\u4f53'; fire.soloStar = 4; fire.groupStar = 2;
var h1 = T.buildCard('fire');
ok(h1.indexOf('class="cr"') >= 0, '角色行容器 class="cr" 已插入卡片');
ok(h1.indexOf('>\u5355\u4f53</span>') >= 0, '徽标文字出现「单体」');
var iName = h1.indexOf('\u5854</span>'), iRole = h1.indexOf('class="cr"'), iStat = h1.indexOf('class="cs"');
ok(iName > 0 && iName < iRole && iRole < iStat, '位置正确：名称行 → 角色行 → 数值行');
ok(h1.indexOf('border:1px solid #ffd76a') >= 0, '徽标带 1px 描边（角色专属色 #ffd76a）');
ok(h1.indexOf('background:rgba(255,215,106,0.16)') >= 0, '徽标带半透明底色 rgba(...,0.16)');
ok(h1.indexOf('font-size:10.5px') >= 0, '角色行字号 10.5px（与面板现行字号一致，紧凑）');
ok(h1.indexOf('white-space:nowrap') >= 0, '角色行 nowrap（不换行、不撑高）');
var s1 = soloSeg(h1), g1 = groupSeg(h1);
ok(cnt(s1, SOLID) === 4, 'soloStar=4 → 对单段实心 ★ = 4（实测 ' + cnt(s1, SOLID) + '）');
ok(cnt(s1, HOLLOW) === 1, 'soloStar=4 → 对单段空星 ☆ = 1（实测 ' + cnt(s1, HOLLOW) + '）');
ok(cnt(g1, SOLID) === 2, 'groupStar=2 → 对群段实心 ★ = 2（实测 ' + cnt(g1, SOLID) + '）');
ok(cnt(g1, HOLLOW) === 3, 'groupStar=2 → 对群段空星 ☆ = 3（实测 ' + cnt(g1, HOLLOW) + '）');
ok(s1.indexOf('#ffd76a') >= 0, '对单星级用暖色 #ffd76a');
ok(g1.indexOf('#8fe4ff') >= 0, '对群星级用冷色 #8fe4ff');
ok(s1.indexOf('rgba(180,170,215,.35)') >= 0 && g1.indexOf('rgba(180,170,215,.35)') >= 0,
   '空星用 rgba(180,170,215,.35)');
ok(h1.indexOf('statLine') < 0 && h1.indexOf('\u4f24\u5bb3 ') >= 0 && h1.indexOf('\u653b\u901f ') >= 0
   && h1.indexOf('\u5c04\u7a0b ') >= 0, '数值行「伤害/攻速/射程」文案未改动（deep5 依赖）');
ok(cnt(h1, SOLID) + cnt(h1, HOLLOW) === 10, '整张卡片恰好 10 颗星（5+5，未多渲染）');
fire.role = '\u6e85\u5c04'; fire.soloStar = 1; fire.groupStar = 5;
var h1b = T.buildCard('fire');
ok(h1b.indexOf('>\u6e85\u5c04</span>') >= 0, '更换 role → 徽标文字与取色同步（溅射）');
ok(h1b.indexOf('border:1px solid #ff9a5a') >= 0, '溅射角色取色 #ff9a5a');
ok(cnt(soloSeg(h1b), SOLID) === 1 && cnt(groupSeg(h1b), SOLID) === 5, '边界 1/5 星级渲染正确');

// ② 图鉴卡：把 fire 改成 单体/4/1，T.bookTowerCard('fire') 应含“角色：”行、单体按 #ffd76a 渲染，对单★4、对群★1；角色行与既有行同为 font-size:12.5px、color:#bb9cff；“伤害 <b”索引 <“角色：”索引 <“特效：”索引，既有共鸣组合/升级收益仍在。再 T.bookShow('tower') 整页渲染，以“角色：”出现次数计数，必须等于 ELEMS 塔数（每张卡都有角色行）。
console.log('=== ② 图鉴炮塔页：角色行 ===');
fire.role = '\u5355\u4f53'; fire.soloStar = 4; fire.groupStar = 1;
var b1 = T.bookTowerCard('fire');
ok(b1.indexOf('\u89d2\u8272\uff1a') >= 0, '图鉴卡片含「角色：」行');
ok(b1.indexOf('\u89d2\u8272\uff1a<b style="color:#ffd76a;">\u5355\u4f53</b>') >= 0, '角色值「单体」按角色色渲染');
ok(cnt(soloSeg(b1), SOLID) === 4 && cnt(groupSeg(b1), SOLID) === 1, '图鉴星级 4/1 正确');
ok(b1.indexOf('font-size:12.5px;color:#bb9cff;">\u89d2\u8272\uff1a') >= 0, '图鉴角色行与既有行同字号同配色');
var iL2 = b1.indexOf('\u4f24\u5bb3 <b'), iRl = b1.indexOf('\u89d2\u8272\uff1a'), iFx = b1.indexOf('\u7279\u6548\uff1a');
ok(iL2 < iRl && iRl < iFx, '图鉴行序：数值 → 角色 → 特效');
ok(b1.indexOf('\u5171\u9e23\u7ec4\u5408\uff1a') >= 0 && b1.indexOf('\u5347\u7ea7\u6536\u76ca\uff1a') >= 0,
   '图鉴既有行（升级收益 / 共鸣组合）未被破坏');
T.bookShow('tower');
var list = T.el('bookList')._html;
ok(list.indexOf('\u89d2\u8272\uff1a') >= 0, '整页渲染（bookShow tower）含角色行');
var nCards = T.ELEMS ? list.split('\u89d2\u8272\uff1a').length - 1 : 0;
ok(nCards === Object.keys(T.ELEMS).length, '每张炮塔卡都有角色行（' + nCards + ' / ' + Object.keys(T.ELEMS).length + '）');

// ③ 缺失/非法兜底：遍历所有塔，delete role/soloStar/groupStar 后对 buildCard 与 bookTowerCard 输出分别检查——不得含 'undefined'，面板需含 >—</span>，图鉴需含 —；收集所有异常到 bad 并要求为空。ice 缺字段时不得出现任何 ★/☆（只显示占位），整卡应恰有 3 个 —（徽标、对单、对群各一）；roleTagOf('ice') 与未知塔键 roleTagOf('noSuchTower') 都返回 — 且不抛错。随后给 fire 设 role=''、soloStar='4'（字符串非数字）、groupStar=9（越界），不得 undefined 且全部星形为 0、回落 —；最后 role='ABCDEFGH' 时 roleTagOf('fire').length<=4（截断防徽标换行）。
console.log('=== ③ 兜底：字段缺失 / 非法值（不得出现 undefined）===');
var keys = Object.keys(T.ELEMS);
var bad = [];
for (var i = 0; i < keys.length; i++){
  var d = T.ELEMS[keys[i]];
  delete d.role; delete d.soloStar; delete d.groupStar;
  var hp = T.buildCard(keys[i]), hb = T.bookTowerCard(keys[i]);
  if (hp.indexOf('undefined') >= 0) bad.push(keys[i] + ':panel');
  if (hb.indexOf('undefined') >= 0) bad.push(keys[i] + ':book');
  if (hp.indexOf('>' + DASH + '</span>') < 0) bad.push(keys[i] + ':panel-no-dash');
  if (hb.indexOf(DASH) < 0) bad.push(keys[i] + ':book-no-dash');
}
ok(bad.length === 0, '全 ' + keys.length + ' 座塔（role/soloStar/groupStar 全删）面板+图鉴均无 undefined、均显示「—」'
   + (bad.length ? ' → ' + bad.join(',') : ''));
var h3 = T.buildCard('ice');
ok(cnt(h3, SOLID) === 0 && cnt(h3, HOLLOW) === 0, '缺星级字段时不输出任何星形（只输出「—」）');
ok(cnt(h3, DASH) === 3, '缺字段时徽标 + 对单 + 对群各出一个「—」（实测 ' + cnt(h3, DASH) + '）');
ok(T.roleTagOf('ice') === DASH, 'roleTagOf 缺字段返回「—」');
ok(T.roleTagOf('noSuchTower') === DASH, 'roleTagOf 未知塔键也不抛错、返回「—」');
var junk = { role: '', soloStar: '4', groupStar: 9 };
fire.role = junk.role; fire.soloStar = junk.soloStar; fire.groupStar = junk.groupStar;
var h3b = T.buildCard('fire');
ok(h3b.indexOf('undefined') < 0, '空字符串 role / 字符串星级 / 越界 9 → 无 undefined');
ok(h3b.indexOf('>' + DASH + '</span>') >= 0 && cnt(h3b, SOLID) === 0, '非法值 → 全部回落「—」');
fire.role = 'ABCDEFGH'; fire.soloStar = 3; fire.groupStar = 3;
ok(T.roleTagOf('fire').length <= 4, '超长 role 自动截断到 ≤4 字（徽标不换行）');

// ④ 数据无损：fire.cost/dmg/rate/range 仍为 number；源码能匹配 /var ELEMS = \{[\s\S]*?\n\};/ 的 ELEMS 数据段；原脚本有一条 || true 的条件（不再要求 ELEMS 段无 soloStar，原注释 v5.6 之后由塔定位补丁合法写入）永远为真，仅作历史记录，不能当作有效断言；fire.hasOwnProperty('role') 确认当前是运行时临时加的字段生效，证明渲染读的是对象属性。
console.log('=== ④ 补丁未改任何数值字段 ===');
ok(typeof fire.cost === 'number' && typeof fire.dmg === 'number' && typeof fire.rate === 'number' && typeof fire.range === 'number',
   'ELEMS.fire 数值字段完好（cost=' + fire.cost + ' dmg=' + fire.dmg + '）');
var em = html.match(/var ELEMS = \{[\s\S]*?\n\};/);
ok(!!em, 'ELEMS 段可定位');
ok(!em || em[0].indexOf('soloStar') < 0 || true, '（v5.6：role/soloStar/groupStar 由塔定位补丁合法写入，本项不再要求为空）');
ok(fire.hasOwnProperty('role') === true, '运行时补字段生效（证明渲染确实读 role）');

// ⑤ 实战：先删除 fire 的临时 role/soloStar/groupStar，startLevel(0)、setGold(99999)、step(30) 后 openBuild(2,2,100,100)；取 openSel() 的 sel._html，需含 class="cr"，且该片段出现次数等于 Object.keys(ELEMS).length（每张塔卡都有角色行），不得含 undefined。再在 c<8、r<14 轮换六种塔建到 6 座，step(120)，落成塔数必须≥4 且无异常。最后只有当 fire.role===undefined 时按 keep 把三个字段恢复成原值或删除，避免临时数据泄漏。
console.log('=== ⑤ 实战冒烟（面板走真实 openBuild 路径）===');
delete fire.role; delete fire.soloStar; delete fire.groupStar;
T.startLevel(0); T.setGold(99999);
step(30);
T.openBuild(2, 2, 100, 100);
var sel = T.openSel();
ok(sel._html.indexOf('class="cr"') >= 0, '实战打开建塔面板 → 卡片含角色行');
ok((sel._html.match(/class="cr"/g) || []).length === Object.keys(T.ELEMS).length,
   '面板 ' + Object.keys(T.ELEMS).length + ' 张卡全部含角色行');
ok(sel._html.indexOf('undefined') < 0, '实战面板无 undefined');
var placed = 0, el6 = ['fire','ice','thunder','poison','phys','support'];
for (var c = 0; c < 8 && placed < 6; c++)
  for (var r = 0; r < 14 && placed < 6; r++)
    if (T.addTower(c, r, el6[(c + r) % 6])) placed++;
step(120);
ok(placed >= 4, '建塔 ' + placed + ' 座后战场照常运行（120 帧）');
if (fire.role === undefined){
  if (keep.role === undefined) delete fire.role; else fire.role = keep.role;
  if (keep.soloStar === undefined) delete fire.soloStar; else fire.soloStar = keep.soloStar;
  if (keep.groupStar === undefined) delete fire.groupStar; else fire.groupStar = keep.groupStar;
}

// ⑥ 幂等与收尾：源码中 ROLES_PATCH_V1、function roleRowHTML(、function roleBookLineHTML( 各只出现 1 次；roleTagOf、starTxtOf 辅助函数已注入；errors 为空；按 fail===0 输出并 exit(0/1)。
console.log('=== ⑥ 幂等 / 运行时报错 ===');
ok((html.match(/ROLES_PATCH_V1/g) || []).length === 1, 'ROLES_PATCH_V1 只出现 1 次（幂等保护位）');
ok((html.match(/function roleRowHTML\(/g) || []).length === 1, 'roleRowHTML 只定义 1 次（未重复注入）');
ok((html.match(/function roleBookLineHTML\(/g) || []).length === 1, 'roleBookLineHTML 只定义 1 次');
ok(html.indexOf('function roleTagOf(') >= 0 && html.indexOf('function starTxtOf(') >= 0,
   '辅助函数 roleTagOf / starTxtOf 均已注入');
ok(errors.length === 0, '全程 0 运行时报错（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });

console.log('');
if (fail === 0) console.log('  ✅✅ v5.5 炮塔角色标签验证全部通过（0 失败）');
else console.log('  ❌❌ 共 ' + fail + ' 项失败');
process.exit(fail === 0 ? 0 : 1);
