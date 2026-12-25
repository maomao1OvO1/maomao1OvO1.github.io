/*
 * 《共鸣之塔》v7.4 强化卡诊断：逐项检查“修复无人机”开新波回血、“金库利息”的每波收益标记、“塔位折扣”降低建塔费、“穿甲弹芯”的穿甲加成，以及 BUFF_POOL 的稀有度字段覆盖情况。用来抓加强化卡没有真正接入结算/抽卡表的回归。
 * 运行：node test/diag_regen.js game.html（process.argv[2] 为单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 和文件内假 DOM/Canvas；通过内存注入 window.__T 暴露 startLevel/startEndless/startWave/frame/towerCost/addTower、卡池与状态读写，不引用 runner.js，不写文件。
 * 判定：不是严格退出码测试——各段在控制台打印期望值与 ✅/❌：修复无人机开波后血量严格 +2、折扣后费小于原价；利息仅观察 BUFFS.interest===0.08 并实际跑 6 帧，注释注明需实战验证“一波打完”；穿甲只读 pierceAdd 期望 0.5；稀有度仅统计无 rar 卡数量。
 * 改版可能需更新：卡 id/apply 实现、血量/金币全局名、towerCost 公式或卡池结构变化时，钩子和场景要跟着核对。先确认真实游戏行为，不能为了通过而放宽比较或直接改 BUFFS 假装卡生效。
 */

// 诊断：v7.4 新卡是否真的生效（修复无人机 / 金库利息 / 塔位折扣 / 穿甲弹芯）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 从单文件 HTML 中抓最后一块无属性 script（游戏主体）并去掉首尾标签；正则用非贪婪量词跨行匹配到最近结束标签。
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 把启动 IIFE 尾部标记换成“注入导出钩子 + 原标记”，只改内存 code。window.__T 暴露测试/驱动函数和 setHp/setGold 写状态，applyCard 按 id 在 BUFF_POOL 里找到并调用 apply()，getS 返回血量/金币/波次/BUFFS/塔的只读快照值（对象引用仍可观察）。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, startWave: startWave, frame: frame,\n' +
  '  towerCost: towerCost, addTower: addTower, BUFF_POOL: BUFF_POOL, BUFFSref: function(){ return BUFFS; },\n' +
  '  setHp: function(v){ hp = v; }, setGold: function(v){ gold = v; },\n' +
  '  applyCard: function(id){ for (var i=0;i<BUFF_POOL.length;i++) if (BUFF_POOL[i].id===id){ BUFF_POOL[i].apply(); return true; } return false; },\n' +
  '  getS: function(){ return { hp: hp, gold: gold, wave: wave, MAXHP: MAXHP, BUFFS: BUFFS, towers: towers }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\nrequestAnimationFrame(frame);\n})();');
// 假 DOM 元素构造函数 mkEl(t)：参数 t 是标签名（缺省 div），返回带尺寸、_html、_handlers 的普通对象；“new 出来的”只是测试桩，不接触真实浏览器。addEventListener 存回调、fire 模拟事件并传带 stopPropagation 的假事件；innerHTML 存取器供游戏面板读写。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:800,height:600};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v;}}); return e; }
// 假 Canvas 2D：Proxy get 把未知属性当作可调用函数，canvas 返回假节点、create*Gradient 返回带 addColorStop 的对象、measureText 返回宽度 10；set 接收任意属性写入返回 true。只为让运行帧不报错，不检验绘制。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// 按 id 缓存假元素，让 document.getElementById 多次读取是同一对象；window 固定 800×600，navigator 空手柄，localStorage 用内存 LS，performance.now 回退 Date.now，requestAnimationFrame 返回 0 不自动续帧，alert 静默。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// 登记未捕获异常收集器，避免帧回调或事件里的错误直接杀进程；末尾会打印前 2 条，提醒诊断可能受异常影响。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); });
// 执行带 window.__T 的游戏脚本并取回钩子；这里不 catch 加载错误，让坏代码直接暴露。
eval(code);
var T = global.window.__T;

// ① 修复无人机：重开第 1 关重置状态，直接调用卡 apply 验证卡池确实能找到该 id；然后设 10 血、记录开波前 hp0，再调 startWave() 触发波次开始结算，检查 hp1 是否恰好 hp0+2（严格相等，不放过少加或重复加）。
console.log('=== ① 修复无人机（每波开始回血）===');
T.startLevel(0);
ok(T.applyCard('regen'), '抽到「修复无人机」并应用 → BUFFS.regen = ' + T.getS().BUFFS.regen);
// 设低血量 10 再开新波，避免满血/上限夹断导致看不出 +2；MAXHP 与回血上限仍由游戏真实代码处理。
T.setHp(10);
var hp0 = T.getS().hp;
T.startWave();
var hp1 = T.getS().hp;
console.log('   第 10 血 → 开新波后 = ' + hp1 + '（期望 12）');
// 关键断言是 hp1===hp0+2（开波实际增加 2 点）；失败只打印 ❌，不改变脚本退出码。
console.log('   ' + (hp1 === hp0 + 2 ? '✅ 生效' : '❌ 没生效'));

// ② 金库利息：重开第 1 关并直接应用 bank 卡，设金币 1000 让利息基数足够大便于观察；打印 BUFFS.interest 期望 0.08（每波结算比例）。
console.log('=== ② 金库利息（每波结束按金币结算）===');
T.startLevel(0);
T.applyCard('bank');
T.setGold(1000);
console.log('   BUFFS.interest = ' + T.getS().BUFFS.interest + '（期望 0.08）');
// 模拟波次结束（清空敌人 → 跑帧触发结算）
// 注意这里并没有清空敌人或真正打完一波：只推进 6 帧观察金币是否变化，当前金币输出仅供参考。脚本原有提示说明利息要到“一波打完”才结算，因此这一段是诊断观察，不足以证明入账正确。
var CLK = 5e7, g0 = T.getS().gold;
for (var i = 0; i < 6; i++){ T.frame(CLK += 16.7); }
console.log('   注意：利息在「一波打完」时结算，需实战验证（当前金币 ' + T.getS().gold + '）');

// ③ 塔位折扣：先取无折扣火塔费用 c0，应用 cost 卡后再取 c1；只检查 c1<c0 且打印“约 -10%”，没有精确断言恰为九折，所以这是接入性诊断而非费率精确测试。
console.log('=== ③ 塔位折扣（建塔 -10%）===');
T.startLevel(0);
var c0 = T.towerCost('fire');
T.applyCard('cost');
var c1 = T.towerCost('fire');
console.log('   火塔原价 ' + c0 + ' → 折扣后 ' + c1 + '（期望约 -10%）');
console.log('   ' + (c1 < c0 ? '✅ 生效' : '❌ 没生效'));

// ④ 穿甲弹芯：应用 pierce 后读取 BUFFS.pierceAdd，期望值 0.5 对应“无视 50% 护甲”；这里只验证卡把加成写进状态，没有跑伤害结算验证实际穿甲。
console.log('=== ④ 穿甲弹芯（无视 50% 护甲）===');
T.startLevel(0);
T.applyCard('pierce');
console.log('   BUFFS.pierceAdd = ' + T.getS().BUFFS.pierceAdd + '（期望 0.5）');

// ⑤ 卡池与稀有度概览：遍历 BUFF_POOL 按 rar 计数并统计缺少 rar 的卡；这两项是信息输出，没有硬性通过条件，改卡池/加新卡后可观察稀有度是否漏填。
console.log('=== ⑤ 卡池与稀有度 ===');
var byRar = {};
T.BUFF_POOL.forEach(function(b){ byRar[b.rar] = (byRar[b.rar] || 0) + 1; });
console.log('   卡池共 ' + T.BUFF_POOL.length + ' 张：' + JSON.stringify(byRar));
console.log('   无稀有度的卡：' + T.BUFF_POOL.filter(function(b){ return !b.rar; }).length + ' 张');
// 最后汇总前 2 条异步异常；若这里有输出，上面的读数和结论可能不可靠。
if (errs.length) console.log('运行时报错：' + errs.slice(0,2).join(' | '));
// 小型打印辅助 ok(c, m)：c 是布尔判断结果，m 是说明文字；返回 undefined，仅向控制台写 ✅/❌，不抛错也不改退出码（函数声明会提升，可在定义前调用）。
function ok(c, m){ console.log((c ? '  ✅ ' : '  ❌ ') + m); }
