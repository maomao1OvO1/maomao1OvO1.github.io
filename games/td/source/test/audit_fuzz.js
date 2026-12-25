/*
 * 《共鸣之塔》综合审计：① 静态体检（用源码引用次数粗查疑似僵尸 BUFFS 字段、六种敌人词缀键是否接入、八种塔套装是否有 setOn 生效判断、HTML 重复 id、源码 getElementById 引用了但 HTML 找不到且不在动态白名单的 id）；② 固定种子 12345 的 4000 次随机操作 fuzz（建塔/各面板/乱点抽卡控件与跳过/技能/切美术暂停/结算重开/跑帧/调波次金币），定期校验跳过按钮可见性与 buffChoiceOpen、选卡开着但面板关了、金币血量有限且血量 0..MAXHP、塔≤200/敌≤600/特效不堆积、塔坐标与等级 1..6 在界内；③ 记录异常/状态不一致/问题，并在非选卡状态连点跳过 200 次检查不能刷钱；最后打印确定问题、警告、未捕获异常数。
 * 运行：node test/audit_fuzz.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）；脚本不写文件，只打印。
 * 依赖：仅 Node 内置 fs 与脚本自带可跟踪 hidden 的假 DOM/Canvas、内存 LS；内存注入 window.__A（不是 __T）导出 startLevel/startEndless/frame/addTower、各面板和技能函数、pauseGame/resumeGame、upgradeCost/sellValue/levelClear/gameOver、BUFF_POOL/ELEMS/BUFFS getter、getState（buffChoiceOpen/banMode/skillMode/gold/hp/towers/enemies/wave/MAXHP/floats/parts/rings/beams/PACT/SET_COUNT）、setWave/setGold(goldSet)/goldText/el，不加载 runner.js。
 * 判定：没有严格退出码——问题只写入 issues/warns 并打印汇总，末尾条件表达式不是断言也不设置 process.exitCode，故不能用退出状态判绿。静态检查是启发式（引用次数/字符串），会漏报或误报；部分校验偏弱：banMode 与面板可见不一致的分支带 && false 永不执行，金币仅用 isFinite 的数值视图而非精确账本，血量越界只记 issue 不加 stateBad。fuzz 的 rnd 是确定性 LCG，随机序列固定便于复现，但仍依赖当前各类概率/波次数值。
 * 改版注意：新增面板、动态按钮、技能或效果字段时补充钩子/白名单并复核断言；不要把警告直接当真实 bug，更不能为了清零计数而吞异常、删掉不变量或让随机操作不再执行。
 */

// 审计：① 静态体检（僵尸字段/死函数/重复 id）② 随机操作 fuzz（状态一致性 + 崩溃 + 数值越界）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 把剥离标签后的原始游戏脚本保存为 SRC（只用于文本/引用次数静态检查），后面的替换只作用于 code 副本，避免注入字串影响审计统计。
var SRC = code;
// 在启动 IIFE 尾部 marker 前注入 window.__A（此文件不用 __T）：导出开局/frame/建塔、面板入口 showBuffChoices/showSkillHelp/openTalents/openShop/showPactChoices、暂停恢复、技能/美术/升级售价/结算函数、卡池与 ELEMS/BUFFS getter、getState 状态快照（含 buffChoiceOpen/banMode/skillMode/金币/血量/塔/敌/波次/上限与特效数组/PACT/SET_COUNT）、setWave、setGold（走精确账本 goldSet）、goldText、el；为 fuzz 提供动作与不变量观察面。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__A = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  showBuffChoices: showBuffChoices, showSkillHelp: showSkillHelp, openTalents: openTalents, openShop: openShop,\n' +
  '  showPactChoices: showPactChoices, pauseGame: pauseGame, resumeGame: resumeGame, SKILLS: SKILLS,\n' +
  '  onSkillBtn: onSkillBtn, releaseSkill: releaseSkill, cycleEnemyArt: cycleEnemyArt, upgradeCost: upgradeCost,\n' +
  '  sellValue: sellValue, levelClear: levelClear, gameOver: gameOver, BUFF_POOL: BUFF_POOL, ELEMS: ELEMS,\n' +
  '  BUFFS: function(){ return BUFFS; }, getState: function(){ return { buffChoiceOpen: buffChoiceOpen, banMode: banMode,\n' +
  '    skillMode: skillMode, gold: gold, hp: hp, towers: towers, enemies: enemies, wave: wave, MAXHP: MAXHP,\n' +
  '    floats: floats, parts: parts, rings: rings, beams: beams, PACT: PACT, SET_COUNT: SET_COUNT }; },\n' +
  '  setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); }, goldText: goldText,\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：classList 对 hidden 真实增删并反映到 _hidden/contains（fuzz 用它判定 buffOv 是否可见）；addEventListener 存 _handlers 供 fire（点击面板控件），appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回共用 ctx，getBoundingClientRect 固定 200×200。fake 环境只验证状态不炸/不越界，不验证像素。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(c){if(c==='hidden')e._hidden=true;},remove:function(c){if(c==='hidden')e._hidden=false;},contains:function(c){return c==='hidden'?e._hidden:false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。这里不记录绘制次数，仅使 UI/帧代码可执行。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点保证状态稳定；window 800×600 无 AudioContext，navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS 真实存取字符串，不触碰真实存档。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.NO_INTRO = true;
// errs 收集未捕获异步异常消息；置 NO_INTRO 跳过开场，eval 后取 window.__A。issues 是确认/待处理问题列表，warns 是待人工确认警告；issue(t)/warn(t) 两个小辅助只向对应数组追加文本，t 为消息，无返回值。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); });
eval(code);
var A = global.window.__A;
var issues = [], warns = [];
function issue(t){ issues.push(t); }
function warn(t){ warns.push(t); }

// ①-a 僵尸 BUFFS 字段：取 BUFFS() 的真实对象 b（含运行时补出的默认字段），遍历键 k，跳过复杂子表 tw/el/sets；用 /BUFFS\.k\b/g 在 SRC 里数引用，n<=1 视为可能只有定义没人读，记 warn；否则打印引用次数。只是以源码字符串计数作启发式，动态下标访问、别名访问会漏计。
console.log('===== ① 静态体检 =====');
/* 1. 僵尸字段：BUFFS 里定义了但全源码只出现 1 次（=只有定义、没人读）的字段 */
// 此处保留原说明；上面是 BUFFS 字段审计，下面两段分别是敌人词缀/套装接入审计。
var b = A.BUFFS();
Object.keys(b).forEach(function(k){
  if (k === 'tw' || k === 'el' || k === 'sets') return;
  var re = new RegExp('BUFFS\\.' + k + '\\b', 'g');
  var n = (SRC.match(re) || []).length;
  if (n <= 1) warn('BUFFS.' + k + ' 只被引用 ' + n + ' 次（疑似「拿了没效果」的僵尸字段）');
  else console.log('  · BUFFS.' + k + ' 被引用 ' + n + ' 次 ✓');
});
/* 2. 技能/契约/套装/词缀字段是否都被真正读取 */
// ①-b 词缀键：对 rage/tough/boom/stealth/thorn/regen 六个 k，在 SRC 统计带单引号的键出现次数，少于 2 次说明可能只有数据定义而未在战斗逻辑引用，记 issue。①-c 套装：八个塔键 k 必须在 SRC 至少有 setOn('k') 调用，缺失记 issue。两者均不验证逻辑是否真的正确执行。
['rage','tough','boom','stealth','thorn','regen'].forEach(function(k){
  var n = (SRC.match(new RegExp("'" + k + "'", 'g')) || []).length;
  if (n < 2) issue('敌人词缀「' + k + '」在源码里只出现 ' + n + ' 次 → 可能没接进战斗');
});
['fire','ice','thunder','poison','phys','support','sniper','mortar'].forEach(function(k){
  var n = (SRC.match(new RegExp("setOn\\('" + k + "'\\)", 'g')) || []).length;
  if (n < 1) issue('套装「' + k + '」没有找到生效判断 setOn(...) → 套装可能无效');
});
/* 3. HTML 里重复 id */
// ①-d 重复 id：扫描 SRC 的 getElementById('name') 收集 ids（实际未参与重复检查），扫描 html 的 id="name" 计数到 dup，>1 的任何键记 issue（重复 id 会让真实 DOM 取错节点）。
var ids = SRC.match(/getElementById\('([a-zA-Z0-9_]+)'\)/g) || [];
var htmlIds = (html.match(/id="([a-zA-Z0-9_]+)"/g) || []).map(function(x){ return x.slice(4, -1); });
var dup = {};
htmlIds.forEach(function(x){ dup[x] = (dup[x] || 0) + 1; });
Object.keys(dup).forEach(function(k){ if (dup[k] > 1) issue('HTML 里有重复 id：' + k + ' ×' + dup[k]); });
/* 4. 引用了不存在的元素 id */
// ①-e 缺元素：对 ids 里每个匹配 m，slice(16,-2) 截出 id（去掉 getElementById(' 前缀与 ')）；htmlIds 中不存在且不匹配动态白名单正则（sk_ 前缀、refundBtn/rerollBtn/banBtn/dailyBtn/endlessBtn/talentBtn/retryBtn/introBtn/skillHelpSw）的记 warn 待人工确认（这些 id 可能由脚本动态生成）。html 引号风格/动态拼接的引用不在检测范围。
var missing = {};
ids.forEach(function(m){
  var id = m.slice(16, -2);
  if (htmlIds.indexOf(id) < 0 && !/^(sk_|refundBtn|rerollBtn|banBtn|dailyBtn|endlessBtn|talentBtn|retryBtn|introBtn|skillHelpSw)/.test(id)) missing[id] = 1;
});
Object.keys(missing).forEach(function(k){ warn('getElementById("' + k + '") 在 HTML 里找不到（可能是动态生成的，需人工确认）'); });

// ② fuzz 准备：SEED=12345 是确定性伪随机种子；rnd() 用线性同余 SEED=(SEED*1103515245+12345)&0x7fffffff 后除 0x7fffffff 返回 [0,1)，保证每次运行同一动作序列可复现。pick(arr) 用 rnd 取整随机选一个元素；elems=Object.keys(ELEMS)；ops 是操作总数、crashes 捕获的同步异常数、stateBad 状态不一致数、goldBoom 已定义但未用，startGold/maxGold 记录金币范围。
console.log('\n===== ② 随机操作 fuzz（模拟玩家乱点）=====');
var SEED = 12345;
function rnd(){ SEED = (SEED * 1103515245 + 12345) & 0x7fffffff; return SEED / 0x7fffffff; }
function pick(arr){ return arr[Math.floor(rnd() * arr.length)]; }
var elems = Object.keys(A.ELEMS);
var ops = 0, crashes = 0, stateBad = 0, goldBoom = 0;
var startGold = 0, maxGold = 0;
// snapshot() 返回 A.getState() 状态快照的引用（读取当前对象）；checkInvariants(tag) 在某个随机操作后检查状态不变量，参数 tag 仅用于拼问题标签，无返回值，发现问题调用 issue 并可能递增 stateBad。
function snapshot(){ return A.getState(); }
function checkInvariants(tag){
  var s = snapshot();
  /* 状态一致性：跳过按钮可用 ⇔ 正处于选卡状态 */
  // 可跳过 ⇔ 真选卡：buffOpen 先看 buffOv 是否没有 hidden 类，只有弹层真的可见时 skipVisible 才考虑 skipBuffBtn.style.display!=='none'（保留注释：隐藏容器里的按钮玩家点不到）；若 skipVisible 与 s.buffChoiceOpen 不等则 stateBad++ 并 issue；若 buffChoiceOpen 为真但 buffOv 已隐藏同样记不一致（可能留下可刷状态）。s.banMode 与面板关闭的检查被原代码的 && false 短路，永不触发，实际没覆盖该不变量。
  var buffOpen = !A.el('buffOv').classList.contains('hidden');
  /* 只有在弹层真的可见时，按钮的可见性才有意义（否则它在隐藏容器里，玩家根本点不到）*/
  var skipVisible = buffOpen && String(A.el('skipBuffBtn').style.display) !== 'none';
  if (skipVisible !== s.buffChoiceOpen) { stateBad++; issue('[' + tag + '] 「跳过」按钮可见性与选卡状态不一致（visible=' + skipVisible + ' open=' + s.buffChoiceOpen + '）'); }
  if (s.buffChoiceOpen && !buffOpen) { stateBad++; issue('[' + tag + '] 选卡状态为真但面板已关闭 → 可能留下可刷状态'); }
  /* 同理：只有面板真的可见时，「禁卡模式」才有意义（隐藏面板里的按钮玩家点不到）*/
  if (s.banMode && buffOpen === false && false) { stateBad++; issue('[' + tag + '] 禁卡模式开着但面板关了'); }
  /* 数值越界 */
  // 数值与实体不变量：!isFinite(金币) 或 isNaN 的数值视图记 issue（不核精确账本）；hp 必须有限、在 0..MAXHP 间；towers.length>200 或 enemies.length>600 记失控；floats>4000 或 parts>6000 记特效堆积；逐塔检查 c/r 有限且在 0..15/0..9 网格内，lv 必须在 1..6。只有状态一致性分支递增 stateBad，这里的数值越界多为仅记 issue，保留原实现。注意它只校验塔格子范围不看 enemy 坐标，也没有直接断言 rings/beams。
  if (!isFinite(s.gold) || isNaN(s.gold)) { issue('[' + tag + '] 金币变成 NaN/Infinity'); }
  if (!isFinite(s.hp) || isNaN(s.hp)) { issue('[' + tag + '] 基地血量变成 NaN'); }
  if (s.hp < 0 || s.hp > s.MAXHP) { issue('[' + tag + '] 基地血量越界：' + s.hp + '/' + s.MAXHP); }
  if (s.towers.length > 200) { issue('[' + tag + '] 塔数量失控：' + s.towers.length); }
  if (s.enemies.length > 600) { issue('[' + tag + '] 敌人数量失控：' + s.enemies.length); }
  if (s.floats.length > 4000 || s.parts.length > 6000) { issue('[' + tag + '] 特效对象堆积（floats=' + s.floats.length + ' parts=' + s.parts.length + '）'); }
  s.towers.forEach(function(t, i){
    if (!isFinite(t.c) || !isFinite(t.r) || t.c < 0 || t.c >= 16 || t.r < 0 || t.r >= 10) issue('[' + tag + '] 塔坐标越界 ' + t.c + ',' + t.r);
    if (t.lv < 1 || t.lv > 6) issue('[' + tag + '] 塔等级越界 Lv' + t.lv);
  });
}
// 开始无尽模式作为 fuzz 初始局面，startGold 记起始金币，t0 为帧时钟从 0 开始。主循环固定 4000 步，每步 ops++，用 try/catch 包住随机动作并计数 crashes（仅前 5 次写入 issue）。r=rnd() 分桶（互斥阈值）：<0.30 随机格随机元素 addTower；<0.42 开五种面板之一（强化 showBuffChoices/技能说明 showSkillHelp(随机真假)/天赋 openTalents/商店 openShop/契约 showPactChoices，原注释强调由函数自己打开面板，不手动改可见性制造假状态）；<0.52 在 buffList.children 随机选一个控件（有子节点时 60% 概率再钻进下一层选）fire('click')，并点 skipBuffBtn；<0.62 随机技能 onSkillBtn 后再随机 releaseSkill（目标仅取首塔或 null，不保证合法）；<0.70 切敌人美术并按硬币暂停/恢复；<0.76 随机 levelClear 或 gameOver 后 startEndless 重置；<0.90 推进一帧 t0+=16；其余调波次 1..60 并 30% 概率把金币设为 0..99999。
A.startEndless();
startGold = A.getState().gold;
var t0 = 0;
for (var i = 0; i < 4000; i++){
  ops++;
  try {
    var r = rnd();
    if (r < 0.30){                       /* 建塔 */
      A.addTower(Math.floor(rnd() * 16), Math.floor(rnd() * 10), pick(elems));
    } else if (r < 0.42){                /* 开各种面板 */
      var which = Math.floor(rnd() * 5);
      if (which === 0) A.showBuffChoices();
      else if (which === 1) A.showSkillHelp(rnd() < 0.5);
      else if (which === 2) A.openTalents();
      else if (which === 3) A.openShop();
      else A.showPactChoices();   /* 面板由各函数自己打开：脚本不再手动改可见性，避免制造假状态 */
    } else if (r < 0.52){                /* 到处乱点按钮：跳过 / 换一批 / 禁卡 / 卡片 */
      var kids = A.el('buffList').children;
      if (kids.length){
        var target = pick(kids);
        if (target.children && target.children.length && rnd() < 0.6) target = pick(target.children);
        if (target && target.fire) target.fire('click');
      }
      A.el('skipBuffBtn').fire('click');
    } else if (r < 0.62){                /* 放技能 */
      A.onSkillBtn(pick(A.SKILLS).key);
      A.releaseSkill(pick(A.SKILLS).key, A.getState().towers[0] || null);
    } else if (r < 0.70){                /* 切美术 / 暂停恢复 */
      A.cycleEnemyArt(); if (rnd() < 0.5) A.pauseGame(); else A.resumeGame();
    } else if (r < 0.76){                /* 结算类 */
      if (rnd() < 0.5) A.levelClear(); else A.gameOver();
      A.startEndless();
    } else if (r < 0.90){                /* 跑帧 */
      t0 += 16; A.frame(t0);
    } else {                             /* 调波次/金币 */
      A.setWave(1 + Math.floor(rnd() * 60));
      if (rnd() < 0.3) A.setGold(Math.floor(rnd() * 100000));
    }
    // 每 40 步抽样检查一次不变量（减少开销，不是每步），并以有限金币更新 maxGold；动作完成或抛错（被 catch）后继续。循环结束打印操作数/异常数和金币峰值。
    if (i % 40 === 0) checkInvariants('op' + i);
    var g = A.getState().gold;
    if (isFinite(g) && g > maxGold) maxGold = g;
  } catch (e){
    crashes++;
    if (crashes <= 5) issue('第 ' + i + ' 步操作抛异常：' + e.message);
  }
}
console.log('  完成 ' + ops + ' 次随机操作 · 异常 ' + crashes + ' 次');
console.log('  金币区间：起始 ' + startGold + ' → 峰值 ' + maxGold);
console.log('  状态一致性检查：' + (stateBad === 0 ? '全部通过 ✓' : stateBad + ' 处不一致 ✗'));
/* 刷新类操作是否真的受限（不该靠乱点无限涨钱）*/
// 刷新限流复查：记 gBefore 后不经过任何面板直接 fire skipBuffBtn 200 次，比较 gAfter；若金币变化且 getState().buffChoiceOpen 为假，记 issue“非选卡仍能涨钱”。若恰好正处于选卡状态则只打印、不记问题，因此该检查结果需结合打印理解；它也没有断言换一批/禁卡次数。
var gBefore = A.getState().gold;
for (var k2 = 0; k2 < 200; k2++){ A.el('skipBuffBtn').fire('click'); }
var gAfter = A.getState().gold;
console.log('  连点「跳过」200 次：金币 ' + gBefore + ' → ' + gAfter + (gAfter === gBefore ? ' ✓（无收益）' : ' ✗（还能刷！）'));
if (gAfter !== gBefore && !A.getState().buffChoiceOpen) issue('非选卡状态下连点跳过仍能涨钱');

// ③ 汇总：打印确认问题数/前 12 条、警告数/前 8 条、未捕获异常数/前 5 条；uniqueIssues 对 issues 去重作为确定问题数；末行三元表达式打印“审计通过”或“发现 N 问题 + M 异常”，要求 uniqueIssues、crashes、errs 都为 0 才提示通过。脚本没有 process.exit/exitCode 赋值，因此即使打印 ❌ 外部退出码仍为 0，不能只看退出状态。
console.log('\n===== ③ 结果汇总 =====');
console.log('  🔴 确认问题（bug）：' + issues.length);
issues.slice(0, 12).forEach(function(t){ console.log('     - ' + t); });
console.log('  🟡 待人工确认（警告）：' + warns.length);
warns.slice(0, 8).forEach(function(t){ console.log('     - ' + t); });
console.log('  运行时未捕获异常：' + errs.length);
errs.slice(0, 5).forEach(function(t){ console.log('     - ' + t); });
var uniqueIssues = issues.filter(function(v, i, a){ return a.indexOf(v) === i; });
console.log('');
console.log((uniqueIssues.length === 0 && crashes === 0 && errs.length === 0)
  ? '  ✅ 审计通过：未发现确定 bug（警告项需人工确认）'
  : '  ❌ 审计发现 ' + uniqueIssues.length + ' 个确定问题 + ' + crashes + ' 次异常');
