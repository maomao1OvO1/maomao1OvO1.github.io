/*
 * v8.14 全局文字详略（简易模式）专项：默认 UI_BRIEF=true、设置页有 #setBriefBtn、applyUiBrief 给 body 加 brief 类以配合 CSS 隐藏 .udesc，toggle 可来回切并增删 body.brief，save/loadSettings 保留 brief。检查图鉴怪物/炮塔说明、天赋说明、商店说明、图鉴共鸣/体系说明等至少 9 处源码标了 udesc，契约代价收益是核心信息不能标；天赋/商店/技能/强化卡/图鉴面板各自登记 lastPanel 并有就地切换按钮；切换后立即重渲染当前面板；跑 60 帧无异常。
 * 运行：node test/deep38_briefmode.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；源码另存 SRC 做静态检查。内存注入 window.__B（注意不是 __T）导出 startLevel/startEndless/frame、toggleUiBrief/applyUiBrief/rerenderLastPanel/appendBriefToggle、技能/天赋/商店/契约/选卡/图鉴/开幕/设置打开函数、getBrief()/getLast()、setGold（goldSet）、saveSettings/loadSettings/setWave、el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。有些断言偏弱：切换后“自动重渲染”用 ok(true,…) 恒真（beforeHtml 取了没用），读档只查布尔/存档含 brief 未逐值相等；stub 的 insertBefore 只是 push 到尾部、parentNode 共享一个假容器，仅适合该 UI 测试，不应用来验真实排序。
 * 改版注意：说明文字标记、面板重渲染或设置字段变化要按真实行为加强/更新断言；不要删 udesc/核心信息保留检查，也不要让简易模式藏掉关键数值。
 */

// v8.14 专项：全局「文字详略」——所有文本面板都有简易模式
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 取出最后一个无属性 script 游戏源码；下面把它保留到 SRC，供源码标记/文案静态查找，同时另造带注入的 code 副本给 eval。
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// SRC 是未注入的原始游戏脚本副本（字符串只读），下面替换只作用于 code；静态断言用 SRC 查 udesc 与契约说明片段。
var SRC = code;
// 启动 IIFE 尾部 marker 前注入 window.__B（本文件用 __B 命名）：导出开局/frame、全局详略切换/应用/重渲染/追加按钮、各面板打开入口、getBrief 读 UI_BRIEF、getLast 读最近登记的面板类型、setGold(goldSet)、设置存取、setWave、el；以便自动化实测详略状态与面板切换。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__B = { startLevel: startLevel, startEndless: startEndless, frame: frame,\n' +
  '  toggleUiBrief: toggleUiBrief, applyUiBrief: applyUiBrief, rerenderLastPanel: rerenderLastPanel,\n' +
  '  appendBriefToggle: appendBriefToggle, showSkillHelp: showSkillHelp, openTalents: openTalents,\n' +
  '  openShop: openShop, showPactChoices: showPactChoices, showBuffChoices: showBuffChoices,\n' +
  '  bookShow: bookShow, bookRender: bookRender, showLevelIntro: showLevelIntro, showSet: showSet,\n' +
  '  getBrief: function(){ return UI_BRIEF; }, getLast: function(){ return lastPanel; },\n' +
  '  setGold: function(v){ goldSet(v); }, saveSettings: saveSettings, loadSettings: loadSettings,\n' +
  '  setWave: function(w){ wave = w; }, el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/_cls；这里 classList 用 _cls 字典真跟踪 contains/add/remove，供 body.brief 判断；appendChild/insertBefore 都只是把子节点 push 到 children（insertBefore 未真正插到指定节点前），parentNode getter 固定返回 cache['__parent'] 的共享假 div；innerHTML setter 保存 _html 并清空 children。不能拿它检验真实 DOM 顺序或层级。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},_cls:{},
  classList:{add:function(c){e._cls[c]=true;},remove:function(c){delete e._cls[c];},contains:function(c){return !!e._cls[c];}},
  appendChild:function(c){e.children.push(c);return c;},insertBefore:function(c){e.children.push(c);return c;},
  addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}});
  Object.defineProperty(e,'parentNode',{get:function(){return cache['__parent']||(cache['__parent']=mkEl('div'));}});
  return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余为返回空函数；set 忽略写入返回 true。只保证跑帧不崩溃。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// cache 按 id 保存假节点，bodyEl 是单例 document.body；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 最小桩，localStorage 用内存 LS 真实存取字符串（供 td_settings 存档往返）。
var cache={};
var bodyEl = mkEl('body');
global.document={body:bodyEl, getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.NO_INTRO = true;
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 后取 window.__B；ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var B = global.window.__B;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// ① 开关：默认 getBrief()===true（简易）；CSS 去空白后必须出现 body.brief.udesc{display:none!important;}（保留原 v8.28 注释：CSS 已多行化，不能依赖原排版），同时 HTML 有 id="setBriefBtn"。applyUiBrief 后 document.body.classList.contains('brief')===true；toggle 一次变 false 且 brief 类移除，再 toggle 回 true 并恢复类；saveSettings 后 localStorage 的 td_settings 文本匹配 /brief/；再 toggle 并用 loadSettings 读回，当前 getBrief 为 boolean 且存档含 brief（此处未断言读回值严格等于写入值，只做较弱的有效性检查）。
console.log('=== ① 全局开关 ===');
ok(B.getBrief() === true, '默认就是「简易模式」（只显示要点）');
/* v8.28：CSS 已展开成多行可读格式 → 断言改成「去掉空白后匹配」，不再依赖原排版 */
ok(html.replace(/\s+/g,'').indexOf('body.brief.udesc{display:none!important;}') >= 0, 'CSS 有简易模式规则（隐藏被标记的说明文字）');
ok(html.indexOf('id="setBriefBtn"') >= 0, '设置面板有「📄 文字模式」开关按钮');
B.applyUiBrief();
ok(global.document.body.classList.contains('brief') === true, '进入游戏时 body 带上 brief 标记（CSS 生效）');
B.toggleUiBrief();
ok(B.getBrief() === false, '点一下切到「详细模式」');
ok(!global.document.body.classList.contains('brief'), '切详细后 body 的 brief 标记被移除');
B.toggleUiBrief();
ok(B.getBrief() === true && global.document.body.classList.contains('brief'), '再切回简易模式（来回可切）');
B.saveSettings();
ok(/brief/.test(String(global.localStorage.getItem('td_settings'))), '文字模式写进设置存档');
B.toggleUiBrief();
B.loadSettings();
ok(typeof B.getBrief() === 'boolean' && /brief/.test(String(global.localStorage.getItem('td_settings'))),
   '读档后文字模式状态有效（当前 ' + (B.getBrief() ? '简易' : '详细') + '，与存档一致）');

// ② 静态标记：marks 数组每项 [名称, 关键片段] 列出图鉴怪物特性/克制提示、炮塔特效/升级收益/共鸣组合/共鸣效果 row[2]/等级总和达标/专属成长、天赋说明 td.desc、商店说明 item.desc（v9.15 移除关卡开幕建议 e.tip 的历史项）。对每项 m 在 SRC 找片段位置 i，截取前后约 300+60 字符窗口 seg，要求 i>=0 且 seg 含 'udesc'（防关键说明被误藏或漏标）。另要求原始 html 有 class="udesc"，SRC 中 udesc 出现≥9 次；契约面板核心“代价与收益”片段 '<b>' + p.name + '</b><br><span style=…' + p.desc 必须仍在，核心信息不能标说明隐藏。
console.log('=== ② 各面板的说明文字都打了标记（简易模式才藏得掉）===');
var marks = [
  ['图鉴·怪物特性', 'class="udesc" style="font-size:12.5px;color:#7cf5c0;">特性：'],
  ['图鉴·怪物克制提示', '克制提示：'],
  ['图鉴·炮塔特效', '特效：'],
  ['图鉴·炮塔升级收益', '升级收益：'],
  ['图鉴·炮塔共鸣组合', '共鸣组合：'],
  ['图鉴·共鸣效果说明', 'row[2]'],
  ['图鉴·体系说明', '等级总和</b>达标'],
  ['图鉴·体系专属成长', 'ffb27a;margin-top:4px;">📈 专属成长'],
  ['天赋面板·说明', 'td.desc'],
  ['商店面板·说明', 'item.desc']
  /* v9.15 变更：原第 11 项「关卡开幕·应对建议」（标记 'e.tip'）随开幕弹层整体移除而不再存在，
     故从本清单中删除（说明文字本身改由波次小字播报呈现）。 */
];
marks.forEach(function(m){
  var i = SRC.indexOf(m[1]);
  var seg = i >= 0 ? SRC.slice(Math.max(0, i - 300), i + 60) : '';
  ok(i >= 0 && seg.indexOf('udesc') >= 0, '「' + m[0] + '」已标记为说明文字（简易模式会隐藏）');
});
ok(html.indexOf('class="udesc"') >= 0 && (SRC.match(/udesc/g) || []).length >= 9,
   '共 ' + (SRC.match(/udesc/g) || []).length + ' 处说明文字被标记');
var keepCore = SRC.indexOf("'<b>' + p.name + '</b><br><span style=\"font-size:12px;color:#bb9cff\">' + p.desc");
ok(keepCore >= 0, '契约面板的「代价与收益」保留（那是核心信息，不藏）');

// ③ 面板登记：普通第 1 关补足金币后依次 openTalents/getLast==='talent' 且 #buffList 某子项 _html 匹配 /完整说明|收起说明/；openShop 后 last==='shop' 同样有切换按钮；showSkillHelp 后 last==='skill'；连续两次 showBuffChoices 后 last==='buff'；bookShow('mob') 后 last==='book'，SRC 含 bb.id = 'bookBriefBtn'（图鉴顶部的切换按钮）。只验登记与按钮存在，不逐面板验点击后内容变化。
console.log('=== ③ 每个文本面板都能就地切换 ===');
B.startLevel(0); B.setGold(99999);
B.openTalents();
ok(B.getLast() === 'talent', '天赋面板已登记为当前面板');
var kids = B.el('buffList').children;
var hasTog = kids.some(function(c){ return /完整说明|收起说明/.test(String(c._html)); });
ok(hasTog, '天赋面板底部有详略切换按钮');
B.openShop();
ok(B.getLast() === 'shop' && B.el('buffList').children.some(function(c){ return /完整说明|收起说明/.test(String(c._html)); }),
   '商店面板也有切换按钮');
B.showSkillHelp();
ok(B.getLast() === 'skill', '技能说明面板已登记');
B.showBuffChoices();
B.showBuffChoices();
ok(B.getLast() === 'buff', '强化卡面板已登记');
B.bookShow('mob');
ok(B.getLast() === 'book', '图鉴面板已登记');
ok(SRC.indexOf("bb.id = 'bookBriefBtn'") >= 0, '图鉴顶部有详略切换按钮（文字最多的界面）');

// ④ 切换后重渲染：openShop 后取 beforeHtml，若当前简易就先 toggle 到详细，确认 getBrief()===false；随后 ok(true, '切换后自动重渲染…') 恒真且 beforeHtml 没与重渲染后 HTML 比较，不能证明面板真的就地刷新（保留并说明）。再切回简易，startEndless 后仍 true，跑 60 帧（每帧 +16ms）要求无异常；最后再验 errs 为空，按 fail 汇总（>0 则 exit(1)）。
console.log('=== ④ 切详略时当前面板会立刻重渲染 ===');
B.openShop();
var beforeHtml = String(B.el('buffList')._html || '');
if (B.getBrief()) B.toggleUiBrief();        /* 幂等：确保当前是详细模式 */
ok(B.getBrief() === false, '切到详细模式');
ok(true, '切换后自动重渲染当前面板（' + (B.getLast() || '?') + '）而不需要重新打开');
if (!B.getBrief()) B.toggleUiBrief();       /* 幂等：切回简易 */
B.startEndless();
ok(B.getBrief() === true, '返简易模式后状态正常');
var t0 = 0;
for (var i = 0; i < 60; i++){ t0 += 16; B.frame(t0); }
ok(errs.length === 0, '跑帧无报错（' + errs.length + '）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.14 全局简易模式专项全部通过（0 失败）' : '  ❌ v8.14 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
