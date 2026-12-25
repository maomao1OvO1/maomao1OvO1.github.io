/*
 * v7.9 金币精确记账专项：防无尽后期大额金币用 Number 表示时小额收支被浮点精度吃掉。固定 BIG='8017754859530213000' 先展示 Number +22/-200 不变；验证 goldSet/goldAdd/goldSub/goldText 精确逐位加减；真实建塔链路扣 BigInt(cost)；HUD 显示与精确账本一致、大位数会缩字号；无尽存档以字符串保存/读取 BigInt 不丢位；兼容旧数字存档、扣光停在 0、忽略 NaN/Infinity 增量、脏字符串回退 0；普通第 1 关仍从 150 金币按旧公式扣费。
 * 运行：node test/deep23_goldprecision.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 localStorage 字典 LS；内存注入 window.__T 导出 startLevel/startEndless/resumeEndless/saveEndless/loadEndlessSave/clearEndlessSave/frame/addTower/towerCost/upgradeCost/updateHud/goldAdd/goldSub/goldSet/goldText/startWave、getS 快照（同时返回 gold 与 BigInt 账本 goldBig、波次/血量/塔）与 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)；所有大数用十进制字符串逐位比较，不用 Number 相等；BigInt(BIG) 只做期望值计算。数字旧存档 8888 应能读回 '8888'；NaN/Infinity/非数字字符串不得污染账本，set 非数字回退 '0'。
 * 改版注意：金币 API 改名/类型变化、存档序列化方式或 HUD 字号策略变了要同步测试；不要用 Number 比较宽松替代字符串精确校验，否则正事就是防的精度 bug 会漏过。
 */

// v7.9 金币精确记账专项：无尽后期大额金币下，小额收支不再被浮点吃掉（毛毛反馈「钱变化的不太一样」）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前注入 window.__T：导出普通/无尽开局与续玩、存/读/清无尽档、frame、建塔/造价/升级价、updateHud、精确金币 API（goldAdd/goldSub/goldSet/goldText）、startWave、getS（gold 是兼容数值视图，goldBig 应为 BigInt 账本）与 el。注意原文件拼接 marker 的写法是把 marker 写在 replace 之外，保留。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, resumeEndless: resumeEndless,\n' +
  '  saveEndless: saveEndless, loadEndlessSave: loadEndlessSave, clearEndlessSave: clearEndlessSave,\n' +
  '  frame: frame, addTower: addTower, towerCost: towerCost, upgradeCost: upgradeCost, updateHud: updateHud,\n' +
  '  goldAdd: goldAdd, goldSub: goldSub, goldSet: goldSet, goldText: goldText, startWave: startWave,\n' +
  '  getS: function(){ return { gold: gold, goldBig: goldBig, wave: wave, hp: hp, towers: towers };\n' +
  '  }, el: function(id){ return document.getElementById(id); } };\n' + 'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/样式/children/_html/_value/_handlers；classList 空操作，addEventListener 存 _handlers 供 fire，appendChild 返回子节点不入队，innerHTML 存取 _html 不清 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600。HUD 断言读假节点 textContent/style。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:800,height:600};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v;}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回固定 10 宽，其余返回空函数；set 忽略写入并返回 true。不检查绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 为最小桩；localStorage 用内存字典 LS 真实存取字符串，供存档往返与注入旧格式使用。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常并即时打印；NO_INTRO 置真跳过开场，eval 源码后取 window.__T；ok(c,m) 在 c 假时累计 fail。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! 未捕获异常: ' + e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }

// BIG 是用户截图反馈时的真实大额金币，作为回归向量固定下来；以字符串保存避免 JS 数字字面量自身先丢精度。
var BIG = '8017754859530213000';     /* 毛毛截图里那笔钱 */

// ① 背景对照：Number(BIG) 因尾数精度间隔已大于 200，加 22、减 200 仍等于原数；断言这两件事为真，证明为何不能用 Number，不是验证新代码失败。
console.log('=== ① 对比：老式 Number 会在这一档吃掉多少 ===');
var asNum = Number(BIG);
console.log('  Number 表示 : ' + asNum);
console.log('  Number +22  : ' + (asNum + 22) + (asNum + 22 === asNum ? '  ← 完全被吃掉' : ''));
console.log('  Number -200 : ' + (asNum - 200) + ((asNum - 200) === asNum ? '  ← 买塔等于白送' : ''));
ok((asNum + 22) === asNum && (asNum - 200) === asNum, '（背景）Number 在这个量级确实无法表示 ±512 以内的变化');

// ② 精确账本：startLevel(0) 后 goldSet(BIG) 的 goldText 精确等于 BIG；依次加 22 三次，文本依次应为 8017754859530213022、…066；再减 200 得 …2866、减 1 得 …2865。每次输出都按字符串逐位核对，任何 1 的误差都会暴露。
console.log('=== ② v7.9 精确账本：同样的大数，小额收支必须真实生效 ===');
T.startLevel(0);
T.goldSet(BIG);
ok(T.goldText() === BIG, '大额金币设置后精确保持（' + T.goldText() + '）');
T.goldAdd(22);
ok(T.goldText() === '8017754859530213022', '击杀 +22 精确生效 → ' + T.goldText());
T.goldAdd(22); T.goldAdd(22);
ok(T.goldText() === '8017754859530213066', '连加 3 次 +22 → ' + T.goldText());
T.goldSub(200);
ok(T.goldText() === '8017754859530212866', '建塔/升级扣 200 精确生效 → ' + T.goldText());
T.goldSub(1);
ok(T.goldText() === '8017754859530212865', '扣 1 金币也生效（Number 做不到）→ ' + T.goldText());

// ③ 真实建塔链路：第 1 关 goldSet(BIG)，取火塔当前造价 cost 后 addTower(0,0,'fire') 应返回 true，且扣后 goldText 严格等于 String(BigInt(BIG)-BigInt(cost))；用 BigInt 算期望只因为两边都是整数，实际游戏账本也必须是精确值。
console.log('=== ③ 真实链路：大额状态下建塔 / 击杀金币 ===');
T.startLevel(0); T.goldSet(BIG);
var cost = T.towerCost('fire');
var okBuild = T.addTower(0, 0, 'fire');
ok(okBuild === true && T.goldText() === String(BigInt(BIG) - BigInt(cost)),
   '大额下建火焰塔（造价 ' + cost + '）→ ' + T.goldText());

// ④ HUD：updateHud() 后 #gold 文本框必须严格等于 goldText() 且等于建塔后的 BigInt 差；用 30 位字符串 set 后再刷新也能逐位显示，并且 #gold.style.fontSize 存在且 parseFloat <15，表示位数增多时字体自动缩小防撑爆状态栏。
console.log('=== ④ HUD 显示的就是精确账本（不是 Number 近似值）===');
T.updateHud();
ok(String(T.el('gold').textContent) === T.goldText(), 'HUD 显示 = 精确账本（' + T.el('gold').textContent + '）');
ok(String(T.el('gold').textContent) === String(BigInt(BIG) - BigInt(cost)), 'HUD 与实际金币逐位一致');
T.goldSet('123456789012345678901234567890');
T.updateHud();
ok(T.el('gold').textContent === '123456789012345678901234567890', '30 位金币也能完整精确显示');
var fs2 = T.el('gold').style.fontSize;
ok(!!fs2 && parseFloat(fs2) < 15, '位数变多时字号自动缩小，顶部状态条不会被撑爆（font-size=' + fs2 + '）');

// ⑤ 存档：清旧档后开无尽、goldSet(BIG)、建火塔和榴弹塔记 beforeTxt；saveEndless 后读 sv，sv.gold 必须严格等于 beforeTxt 且 typeof 为 string（JSON 不支持 BigInt，存档转十进制字符串防序列化报错）。再 resumeEndless 续玩后 goldText 仍逐位等于 beforeTxt。
console.log('=== ⑤ 存档往返：大额金币不许丢精度 ===');
T.clearEndlessSave();
T.startEndless(); T.goldSet(BIG);
T.addTower(0, 0, 'fire'); T.addTower(0, 1, 'mortar');
var beforeTxt = T.goldText();
T.saveEndless();
var sv = T.loadEndlessSave();
ok(String(sv.gold) === beforeTxt, '存档里的金币是精确值（' + sv.gold + '）');
ok(typeof sv.gold === 'string', 'BigInt 账本以字符串存档（JSON 不支持 BigInt，避免序列化报错）');
T.resumeEndless();
ok(T.goldText() === beforeTxt, '续玩后金币逐位不变 → ' + T.goldText());

// ⑥ 旧格式兼容：复制刚保存的存档对象并改 gold=8888（老版本 Number 类型），重新写入内存 localStorage 的 td_endless_save 后 resumeEndless，goldText 应回 '8888'，防升级后读旧档崩溃/变成 0。
console.log('=== ⑥ 兼容旧存档（金币是数字的老格式）===');
var old = JSON.parse(JSON.stringify(sv));
old.gold = 8888;                       /* 老玩家存档里是 Number */
global.localStorage.setItem('td_endless_save', JSON.stringify(old));
T.resumeEndless();
ok(T.goldText() === '8888', '旧格式（数字）存档正常读取 → ' + T.goldText());

// ⑦ 边界：goldSet(100) 后 goldSub(500) 应夹到非负且 goldText==='0'；接着 goldAdd(NaN)、goldAdd(Infinity) 必须被安全忽略仍为 '0'；goldSet('不是数字') 走脏数据兜底回 '0' 不抛错。
console.log('=== ⑦ 边界：金币不会被扣成负数 / 不会出现 NaN ===');
T.goldSet(100); T.goldSub(500);
ok(T.getS().gold >= 0 && T.goldText() === '0', '扣光后停在 0（' + T.goldText() + '），不变负数');
T.goldAdd(NaN); T.goldAdd(Infinity);
ok(T.goldText() === '0', 'NaN / Infinity 增量被安全忽略（' + T.goldText() + '）');
T.goldSet('不是数字');
ok(T.goldText() === '0', '脏数据兜底不崩（' + T.goldText() + '）');

// ⑧ 普通关兼容：startLevel(0) 后 goldText==='150' 且兼容视图 getS().gold===150；取火塔当前造价 c0 建塔后 goldText 必须为 String(150-c0)，小额下与旧逻辑一致。最后要求 errs 为空、汇总 fail（>0 则 exit(1)）。
console.log('=== ⑧ 普通关卡流程仍然正常（不因精确记账改变玩法）===');
T.startLevel(0);
ok(T.goldText() === '150' && T.getS().gold === 150, '第 1 关开局 150 金币');
var c0 = T.towerCost('fire');
T.addTower(0, 0, 'fire');
ok(T.goldText() === String(150 - c0), '小额下扣费与原逻辑一致（150 → ' + T.goldText() + '）');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v7.9 金币精确记账专项全部通过（0 失败）' : '  ❌ v7.9 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
