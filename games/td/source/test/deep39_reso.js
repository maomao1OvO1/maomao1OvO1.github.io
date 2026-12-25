/*
 * v8.16 四元素共鸣与共鸣图鉴专项：resoAllCombos 枚举两两 21（七座攻击塔取 2）、三元素 35、四元素 35，共 +2 特殊=93 种；buildResoNamed 后 21 个二元素全有专属名，三元素具名≥12、四元素具名≥8，查表名 fire+ice=热震、fire+ice+thunder=⭐元素风暴、fire+ice+phys+sniper=🌌绝对猎杀，未具名 thunder+poison+mortar+phys 走“四元素共鸣”保底且说明含“伤害”。
 * 行为：place 五塔（中心 (8,5)，四邻上下左右）搭十字，中心 fire+ice+thunder+sniper+mortar 应出现 🌌 四元素标签且效果属四元素洪流/灾厄领域/战争矩阵之一；中心邻元素重复 fire+fire+… 或含辅助塔时不得误触发四元素。三塔 L 形仍触发 ⭐ 三元素；图鉴 reso 页渲染四种 data-reso-group（special/two/three/four）折叠组、源码含 resoAllBtn/resoOpenGroups、副标题含 93 或 种组合；密集摆七塔跑 200 帧无异常且首塔 statAt 伤害 >0。
 * 运行：node test/deep39_reso.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__R 导出 startLevel/startEndless/frame/addTower/resonanceOf/resoAllCombos/resoNameOf/buildResoNamed、RESO_NAMED getter/RESO_LIST/ELEMS、bookShow/bookRender/getTab、setGold(goldSet)/statAt、ELEM_KEYS=Object.keys(ELEMS)、getS（塔/关卡索引）与 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。组合数量依赖“7 座攻击塔+最多 4 邻”的机制；具名下限与火冰雷名等是文案/平衡快照，新增塔/改组合表需同步；颜色/效果只是字符串存在检查，place 通过直接 addTower 受控落塔再重新求共鸣。
 * 改版注意：加塔、改共鸣命名/保底或图鉴分组时，先更新真实期望；不要删掉“重复元素/含辅助不触发”或保底路径断言。
 */

// v8.16 专项：四元素共鸣 + 共鸣组合全枚举 + 图鉴树状分组
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__R：导出开局/frame/建塔、resonanceOf（由邻接关系算单塔共鸣）、resoAllCombos 枚举、resoNameOf 查名与说明、buildResoNamed 构建命名表、RESO_NAMED getter/RESO_LIST/ELEMS、bookShow/bookRender/getTab、setGold(goldSet)、statAt、ELEM_KEYS=Object.keys(ELEMS)、getS 返回 towers/lvIndex、el。便于直接枚举组合并在真实摆塔后复算。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__R = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  resonanceOf: resonanceOf, resoAllCombos: resoAllCombos, resoNameOf: resoNameOf, buildResoNamed: buildResoNamed,\n' +
  '  RESO_NAMED: function(){ return RESO_NAMED; }, RESO_LIST: RESO_LIST, ELEMS: ELEMS,\n' +
  '  bookShow: bookShow, bookRender: bookRender, getTab: function(){ return bookTab; },\n' +
  '  setGold: function(v){ goldSet(v); }, statAt: statAt, ELEM_KEYS: Object.keys(ELEMS),\n' +
  '  getS: function(){ return { towers: towers, lvIndex: lvIndex }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/_cls；classList 用 _cls 真增删/contains；appendChild/insertBefore 只是 push 到 children 尾部（不处理参照节点），addEventListener 存 _handlers 供 fire；innerHTML 存取 _html，setter 清空 children；getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。仅用于读图鉴 HTML/文本与滚动类逻辑不崩。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},_cls:{},
  classList:{add:function(c){e._cls[c]=true;},remove:function(c){delete e._cls[c];},contains:function(c){return !!e._cls[c];}},
  appendChild:function(c){e.children.push(c);return c;},insertBefore:function(c){e.children.push(c);return c;},
  addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余为空函数；set 忽略写入返回 true。不验证渲染。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 有 body 假节点、按 id 缓存的懒创建节点与空 querySelectorAll；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 为最小桩；localStorage 用内存 LS，不写磁盘。
var cache={};
global.document={body:mkEl('body'), getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.NO_INTRO = true;
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 后取 window.__R；ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var R = global.window.__R;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 枚举数量：调用 resoAllCombos(2/3/4) 得 c2/c3/c4，长度必须分别 21/35/35（7 种攻击塔取 2/3/4 的组合数；四元素为单塔最多四邻上限）。合计 c2+c3+c4+2 特殊（同元素共振、增幅场）=93。buildResoNamed() 后从 RESO_NAMED() 取表：c2 每项 list 排序后 join('+') 作键，21 种全部有专属名（缺项进 missTwo）；统计 c3/c4 具名数要求 ≥12≥8；resoNameOf 返回 [名称,说明]，火冰='热震'、火冰雷='⭐元素风暴'、火冰物理狙击='🌌绝对猎杀'，未具名 thunder/poison/mortar/phys 名称匹配 /四元素共鸣/ 且说明匹配 /伤害/（走保底）。
console.log('=== ① 组合枚举：把「能组合出来的」全部列全 ===');
var c2 = R.resoAllCombos(2), c3 = R.resoAllCombos(3), c4 = R.resoAllCombos(4);
ok(c2.length === 21, '两两组合 ' + c2.length + ' 种（7 座攻击塔取 2）');
ok(c3.length === 35, '三元素组合 ' + c3.length + ' 种（取 3）');
ok(c4.length === 35, '四元素组合 ' + c4.length + ' 种（取 4，即一座塔最多连 4 座的上限）');
var total = c2.length + c3.length + c4.length + 2;
ok(total === 93, '合计 ' + total + ' 种组合（含共振 / 增幅场 2 种特殊）');
R.buildResoNamed();
var named = R.RESO_NAMED();
var namedAll = true, missTwo = [];
c2.forEach(function(list){ if (!named[list.slice().sort().join('+')]) { namedAll = false; missTwo.push(list.join('+')); } });
ok(namedAll, '两两组合 21 种**全部有专属名字与效果**（缺 ' + missTwo.length + ' 种）');
var named3 = 0, named4 = 0;
c3.forEach(function(l){ if (named[l.slice().sort().join('+')]) named3++; });
c4.forEach(function(l){ if (named[l.slice().sort().join('+')]) named4++; });
ok(named3 >= 12 && named4 >= 8, '三元素具名 ' + named3 + ' 种、四元素具名 ' + named4 + ' 种，其余走保底收益');
var n2 = R.resoNameOf(['fire','ice']), n3 = R.resoNameOf(['fire','ice','thunder']), n4 = R.resoNameOf(['fire','ice','phys','sniper']);
ok(n2[0] === '热震' && n3[0] === '⭐元素风暴' && n4[0] === '🌌绝对猎杀', '查表正确：' + n2[0] + ' / ' + n3[0] + ' / ' + n4[0]);
var nUn = R.resoNameOf(['thunder','poison','mortar','phys']);
ok(/四元素共鸣/.test(nUn[0]) && /伤害/.test(nUn[1]), '未具名组合走保底：' + nUn[0] + ' → ' + nUn[1]);

// ② 十字五塔：place(list) 重开第 1 关给 999999 金币，在中心 (8,5) 放 list[0]，四邻 (7,5)=list[1]、(9,5)=list[2]、(8,4)=list[3]、(8,6)=list[4]；从 getS().towers 按 c=8/r=5 找中心塔返回（参数 list 的五种元素顺序即四邻分配，找不到返回 null 会让后续抛错暴露建塔失败）。对 ['fire','ice','thunder','sniper','mortar'] 求得 res.tags 至少一项以 🌌 开头且整串匹配 /元素洪流|灾厄领域|战争矩阵|四元素共鸣/（四元素效果已生效）。对照 place(['fire','fire','thunder','sniper','mortar']) 有重复邻元素、place(['fire','ice','thunder','sniper','support']) 四邻含辅助：两者的 resonanceOf 都不得出现 🌌 标签（不误触发；辅助走增幅场）。
console.log('=== ② 四元素共鸣（上限组合）真的能触发 ===');
function place(list){
  R.startLevel(0); R.setGold(999999);
  /* 中心塔放 (8,5)，四邻各放一种元素 */
  R.addTower(8, 5, list[0]);
  R.addTower(7, 5, list[1]);
  R.addTower(9, 5, list[2]);
  R.addTower(8, 4, list[3]);
  R.addTower(8, 6, list[4]);
  var tw = R.getS().towers, center = null;
  tw.forEach(function(t){ if (t.c === 8 && t.r === 5) center = t; });
  return center;
}
var center = place(['fire','ice','thunder','sniper','mortar']);
var res = R.resonanceOf(center);
ok(res.tags.some(function(t){ return t.indexOf('🌌') === 0; }), '十字五塔 → 触发四元素共鸣：' + res.tags.join(' / '));
ok(/元素洪流|灾厄领域|战争矩阵|四元素共鸣/.test(res.tags.join(' ')), '四元素效果已生效（' + res.tags.filter(function(t){ return t.indexOf('🌌') === 0; }).join('') + '）');
/* 元素重复不该触发四元素 */
var c2b = place(['fire','fire','thunder','sniper','mortar']);
var res2 = R.resonanceOf(c2b);
ok(!res2.tags.some(function(t){ return t.indexOf('🌌') === 0; }), '相邻元素重复时不会误触发四元素共鸣');
/* 含辅助塔也不该触发（辅助走增幅场） */
var c3b = place(['fire','ice','thunder','sniper','support']);
var res3 = R.resonanceOf(c3b);
ok(!res3.tags.some(function(t){ return t.indexOf('🌌') === 0; }), '四邻含辅助塔时不触发四元素（辅助走增幅场）');

// ③ 三元素：新关补金币在中心 (8,5) 火塔，左边 (7,5) 冰、上面 (8,4) 雷，构成 L 形三元素，找中心 cen3 求共鸣 r3，其 tags 至少一项以 ⭐ 开头（三元素标签仍保留，不与四元素冲突；这里没有同时摆四元素）。
console.log('=== ③ 三元素仍然有效（且不与四元素冲突）===');
R.startLevel(0); R.setGold(999999);
R.addTower(8, 5, 'fire'); R.addTower(7, 5, 'ice'); R.addTower(8, 4, 'thunder');
var cen3 = null;
R.getS().towers.forEach(function(t){ if (t.c === 8 && t.r === 5) cen3 = t; });
var r3 = R.resonanceOf(cen3);
ok(r3.tags.some(function(t){ return t.indexOf('⭐') === 0; }), 'L 形三元素触发：' + r3.tags.join(' / '));

// ④ 图鉴（保留原 v8.18 注释：旧断言错用变量/引号搜索字符串，现在直接查渲染出的 DOM）：bookShow('reso') 后取 listEl 与 #bookList._html，四个 data-reso-group="special|two|three|four" 必须都存在（特殊/两两/三/四组）；原始 htmlSrc 含 resoAllBtn 全部展开按钮与 resoOpenGroups 展开状态控制；再 bookShow('reso') 后 #bookSub.textContent 匹配 /93|种组合/。只验静态按钮 id 和文本，不点击验证折叠交互。
console.log('=== ④ 图鉴：树状分组（点哪个看哪个 + 全部展开）===');
R.bookShow('reso');
var listEl = R.el('bookList');
var htmlSrc = String(html);
/* v8.18 修：原断言写错了（用了别的脚本里的变量 code，并且把引号拼进了搜索串 →
   实际在找 data-reso-group="'two'" 这种不存在的文本）。改成直接查**渲染出来的图鉴 DOM**，
   比查源码更贴近真实行为。 */
var _grp = String(R.el('bookList')._html || '');
var _grpAll = ['special', 'two', 'three', 'four'].every(function(g){
  return _grp.indexOf('data-reso-group="' + g + '"') >= 0;
});
ok(_grpAll, '图鉴有 4 个可折叠分组（特殊 / 两两 / 三元素 / 四元素）');
ok(/resoAllBtn/.test(htmlSrc), '有「全部展开」按钮（一次看完 100+ 种）');
ok(htmlSrc.indexOf('resoOpenGroups') >= 0, '分组展开状态可控（点标题展开/收起）');
R.bookShow('reso');
var subText = String(R.el('bookSub').textContent);
ok(/93|种组合/.test(subText), '副标题显示组合总数：' + subText);

// ⑤ 稳定性：startLevel(0) 给 999999，从 i=0..6 在 (i+4,5) 连续摆七座塔，元素按 ELEM_KEYS 循环取；跑 200 帧（t0 每帧 +16ms），要求 errs 为空且首塔 statAt(t,1).dmg>0（经过共鸣计算仍是有效正数，不是 NaN/零）；最后再验 errs 并汇总 fail，失败则 exit(1)。
console.log('=== ⑤ 稳定性 ===');
R.startLevel(0); R.setGold(999999);
for (var i = 0; i < 7; i++) R.addTower(i + 4, 5, R.ELEM_KEYS[i % R.ELEM_KEYS.length]);
var t0 = 0;
for (i = 0; i < 200; i++){ t0 += 16; R.frame(t0); }
ok(errs.length === 0, '密集摆塔 + 跑 200 帧无报错（' + errs.length + '）');
ok(R.statAt(R.getS().towers[0], 1).dmg > 0, '共鸣计算后的伤害仍是有效数值（无 NaN）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.16 共鸣扩充专项全部通过（0 失败）' : '  ❌ v8.16 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
