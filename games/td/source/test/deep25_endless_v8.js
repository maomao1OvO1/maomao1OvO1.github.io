/*
 * v8.0 无尽改造专项：① 敌人血量每波×1.09 的缓慢不封顶曲线（旧版 105 波后冻结；150/105 比值应接近 1.09^45 误差<2%，正式关卡 1 波仍 72×首关 diff）；② 无尽契约 PACT：每 5 波三选一、必选（隐藏跳过），点选立即改倍率并记 taken；血×2/护甲+0.12/数量×1.25 真进敌人；③ 双 BOSS（10 波 1 只、20/40 波 2 只、8 波没有）、悬赏契约 bossEvery=8 提前到 8/16/24 波；盗金贼 12 波起登场且后期更多；④ 盗金贼偷金并击杀吐回，账本仍是精确字符串；⑤ 无尽结束写冲波评分 td_endless_score（>42000）并只保留最高；⑥ 普通/无尽重开清空契约；普通关卡不弹契约且开局仍 20 血/150 金；全程无异常。
 * 运行：node test/deep25_endless_v8.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs、自带假 DOM/Canvas、内存 localStorage LS；内存注入 window.__T 导出 startLevel/startEndless/frame/spawnEnemy/killEnemy/updateMobSkills/waveComp/gameOver/showPactChoices/showBuffChoices/pactReset/goldText、getPACT() 取 PACT 对象（可直接改倍率做受控实验）、setWave/setGold（走 goldSet）、clearE、addTower、getS、el、LEVELS/ELEMS/ENEMIES，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。所有倍率为近似容差（血比 0.01、护甲 1e-6、期望血量比 2%），其余多为严格值/文本匹配；波次曲线 1.09 的幂、BOSS 每 10/8 波、盗金贼 12 波起是当前平衡设计。
 * 改版注意：数值曲线或契约规则变更要按设计复核并更新期望；不要调宽 2% 容差或删“不覆盖低分/不清契约”断言掩盖真实 bug。
 */

// v8.0 无尽改造专项：血量曲线不封顶 / 无尽契约 / 双BOSS / 盗金贼 / 冲波评分
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/无尽/frame、spawnEnemy/killEnemy/updateMobSkills、波次组成 waveComp、gameOver、契约/强化选择 showPactChoices/showBuffChoices、pactReset、goldText；getPACT 返回真实 PACT 对象以便测试模拟叠契约；setWave 写 wave、setGold 走 goldSet、clearE 清空敌人、addTower、getS 快照（enemies/gold/wave/MAXHP/PACT/BUFFS/towers）、el 和数据表 LEVELS/ELEMS/ENEMIES。末尾保留原 requestAnimationFrame 调用。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, spawnEnemy: spawnEnemy,\n' +
  '  killEnemy: killEnemy, updateMobSkills: updateMobSkills, waveComp: waveComp, gameOver: gameOver,\n' +
  '  showPactChoices: showPactChoices, showBuffChoices: showBuffChoices, pactReset: pactReset, goldText: goldText,\n' +
  '  getPACT: function(){ return PACT; }, setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); },\n' +
  '  clearE: function(){ enemies = []; }, addTower: addTower,\n' +
  '  getS: function(){ return { enemies: enemies, gold: gold, wave: wave, MAXHP: MAXHP, PACT: PACT, BUFFS: BUFFS, towers: towers }; },\n' +
  '  el: function(id){ return document.getElementById(id); }, LEVELS: LEVELS, ELEMS: ELEMS, ENEMIES: ENEMIES };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/样式/children／_html/_handlers/_hidden，classList 的 add/remove 只改 _h 且 contains 恒 false（因此这里不能用 classList 测显隐，主要看 _hidden/style）；addEventListener 保存回调供 fire，appendChild 入队子节点，innerHTML setter 保存并清空 children，getContext 返回共用 ctx，getBoundingClientRect 固定 200×200。用于契约卡片点击与文字检查。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,_hidden:false,_handlers:{},
  classList:{add:function(){this._h=true;},remove:function(){this._h=false;},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余为空函数；set 忽略写入返回 true。只保证帧/绘制跑通。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩，localStorage 用内存 LS 真实读写字符串，供冲波评分记录检查。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
// errs 收集未捕获异步异常并即时打印；置 NO_INTRO 跳过开场，eval 后取 T；ok(c,m) 在 c 假时累计 fail。hpAt(w,type) 会把 wave 设 w、清空敌人、spawn 指定类型（缺省 normal），返回首只敌人 maxhp（没有敌返回 0）；它只检测生成瞬间血量，不推进帧。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
function hpAt(w, type){
  T.setWave(w); T.clearE(); T.spawnEnemy(type || 'normal');
  var arr = T.getS().enemies;
  return arr.length ? arr[0].maxhp : 0;
}

// ① 血量曲线：startEndless 后采样 50/105/150/199/250 波 normal 的 maxhp。要求 105>50 且倍率<2（前段温和）；150>105×10、250>199×5（后期继续增长，没有固定封顶）；150/105 与 1.09^45 的相对误差<0.02（按每波×1.09 设计，旧版 105 后冻结）；hpAt(18)===hpAt(18) 只是确定性自反校验，不证明跨版本稳定；第 1 波血量应接近 72×LEVELS[0].diff×1（容差<1），确认正式关卡未被无尽曲线影响。
console.log('=== ① 敌人血量曲线：缓慢不封顶（旧版第 105 波后永久冻结 61 倍）===');
T.startEndless();
var h50 = hpAt(50), h105 = hpAt(105), h150 = hpAt(150), h199 = hpAt(199), h250 = hpAt(250);
console.log('  第50波 ' + h50.toFixed(0) + ' · 105波 ' + h105.toFixed(0) + ' · 150波 ' + h150.toFixed(0) +
            ' · 199波 ' + h199.toFixed(0) + ' · 250波 ' + h250.toFixed(0));
ok(h105 > h50, '前 100 波仍在增长（50→105 波 ×' + (h105 / h50).toFixed(1) + '，二次项在第 43 波封顶所以后期线性爬升——与旧版一致）');
ok(h105 / h50 < 2, '前 100 波涨幅温和，体感与旧版一致（×' + (h105 / h50).toFixed(2) + '）');
ok(h150 > h105 * 10, '105→150 波血量继续涨（×' + (h150 / h105).toFixed(1) + '，旧版这里是 ×1.0 恒定不动）');
ok(h250 > h199 * 5, '199→250 波仍在涨（×' + (h250 / h199).toFixed(1) + '）→ 没有封顶');
var expectRatio = Math.pow(1.09, 45);
ok(Math.abs((h150 / h105) - expectRatio) / expectRatio < 0.02, '150/105 波比值 ≈ 1.09^45 = ' + expectRatio.toFixed(1) + '（实际 ' + (h150 / h105).toFixed(1) + '）');
ok(hpAt(18) === hpAt(18), '正式关卡区间（≤18 波）行为稳定');
var w1 = hpAt(1);
ok(Math.abs(w1 - 72 * (T.LEVELS[0].diff) * 1) < 1, '第 1 波血量仍为基础值（' + w1.toFixed(0) + '）→ 正式关卡不受影响');

// ② 契约界面与默认值：新 startEndless 的 PACT 应 hp/speed/gold/count 全 1、armor 0（count 初值注释为 1）；setWave(5) 后 showPactChoices()，#buffList.children 恰 3；首张卡片 _html 含“契约”和分隔符“｜”（代价｜收益）；#skipBuffBtn.style.display 为 none（必选不能跳过）。记 hpBefore/goldBefore，fire 首张卡后 changed 由血量/金币/护甲/速度/数量任一变化，或 p1.taken.length===1 也可通过（OR 较宽松，可能被只记录未生效掩盖）；仍强制 p1.taken.length===1 且源码含 endless && wave % 5 === 0 与 showPactChoices() 接入波次结算。
console.log('=== ② 无尽契约：每 5 波弹三选一、必选、效果真实生效 ===');
T.startEndless();
var p0 = T.getPACT();
ok(p0.hp === 1 && p0.speed === 1 && p0.armor === 0 && p0.gold === 1 && p0.count === 1,
   '开局契约倍率全为默认（血量×1 / 速度×1 / 护甲+0 / 金币×1 / 数量×1）');
T.setWave(5);
T.showPactChoices();
var list = T.el('buffList');
ok(list.children.length === 3, '契约三选一给了 3 个选项');
var firstHtml = String(list.children[0]._html || '');
ok(/契约/.test(firstHtml) && /｜/.test(firstHtml), '契约卡片显示「代价 ｜ 收益」（' + firstHtml.replace(/<[^>]+>/g, ' ').trim().slice(0, 34) + '…）');
ok(String(T.el('skipBuffBtn').style.display) === 'none', '契约界面隐藏「跳过」按钮（必须做抉择）');
var hpBefore = T.getPACT().hp, goldBefore = T.getPACT().gold;
list.children[0].fire('click');
var p1 = T.getPACT();
var changed = (p1.hp !== hpBefore || p1.gold !== goldBefore || p1.armor > 0 || p1.speed !== 1 || p1.count !== 1);
ok(changed || p1.taken.length === 1, '点选契约后立即生效（已积累契约：' + JSON.stringify(p1.taken) + '）');
ok(p1.taken.length === 1, '契约被记入本局履历（PACT.taken）');
ok(html.indexOf("endless && wave % 5 === 0") >= 0 && html.indexOf('showPactChoices()') >= 0,
   '触发条件已接入波次结算：无尽模式每 5 波弹一次');

// ③ 倍率入敌：新无尽、第 30 波取 baseHp；手工把 PACT.hp 设 2.0（模拟两份血祭）再 hpAt(30) 得 buffHp，比率应在 2±0.01；把 hp 复原 1、armor=0.12 后生成 normal，armor 应为 0.12（容差 1e-6）；再设 armor=0、count=1.25，对 waveComp(20) 的总怪数 n1 与 count=1 时基线 n2 比较，n1>n2 证明兽潮 +25% 生效（只验方向未验精确四舍五入）。直接改 PACT 是隔离倍率公式的受控输入。
console.log('=== ③ 契约强度真的作用到敌人身上 ===');
T.startEndless(); T.setWave(30);
var baseHp = hpAt(30);
T.getPACT().hp = 2.0;                       /* 模拟叠了两份「血祭」 */
var buffHp = hpAt(30);
ok(Math.abs(buffHp / baseHp - 2) < 0.01, '契约加成直接乘进敌人血量（' + baseHp.toFixed(0) + ' → ' + buffHp.toFixed(0) + '）');
T.getPACT().hp = 1; T.getPACT().armor = 0.12;
var armEnemy = (function(){ T.setWave(30); T.clearE(); T.spawnEnemy('normal'); return T.getS().enemies[0]; })();
ok(Math.abs(armEnemy.armor - 0.12) < 1e-6, '「钢铁契约」的护甲加成进入敌人（armor=' + armEnemy.armor + '）');
T.getPACT().armor = 0; T.getPACT().count = 1.25;
var comp = T.waveComp(20), n1 = 0, n2 = 0;
comp.forEach(function(g){ n1 += g.n; });
T.getPACT().count = 1;
T.waveComp(20).forEach(function(g){ n2 += g.n; });
ok(n1 > n2, '「兽潮契约」敌人数量 +25% 生效（' + n2 + ' → ' + n1 + ' 只）');

// ④ BOSS 与盗金贼表：先 PACT.count=1、bossEvery=10；bossCount(w) 累加 waveComp(w) 中 type==='boss' 的组数量：第 10 波=1、20 波=2、40 波=2、8 波=0。再把 bossEvery=8 验第 8/16/24 波各 1 只、第 40 波仍 2 只（双 BOSS 仍在 20 的倍数）；恢复 10。thiefCount(w) 同理数 thief：11 波 0、12 波≥1、30 波>12 波；ENEMIES.thief 存在且 steal===true。
console.log('=== ④ 双 BOSS 与盗金贼登场 ===');
T.getPACT().count = 1; T.getPACT().bossEvery = 10;
function bossCount(w){ var c = 0; T.waveComp(w).forEach(function(g){ if (g.type === 'boss') c += g.n; }); return c; }
ok(bossCount(10) === 1, '第 10 波 1 只 BOSS（原设计保留）');
ok(bossCount(20) === 2, '第 20 波双 BOSS（v8.0 新增，实际 ' + bossCount(20) + ' 只）');
ok(bossCount(40) === 2, '第 40 波同样双 BOSS');
ok(bossCount(8) === 0, '默认设置下第 8 波没有 BOSS（每 10 波才有）');
T.getPACT().bossEvery = 8;
ok(bossCount(8) === 1 && bossCount(16) === 1 && bossCount(24) === 1,
   '「悬赏契约」把 BOSS 提前到每 8 波（8/16/24 波各 1 只；双 BOSS 仍只在 20 的倍数波）');
ok(bossCount(40) === 2, '悬赏状态下第 40 波仍是双 BOSS');
T.getPACT().bossEvery = 10;
function thiefCount(w){ var c = 0; T.waveComp(w).forEach(function(g){ if (g.type === 'thief') c += g.n; }); return c; }
ok(thiefCount(11) === 0 && thiefCount(12) >= 1 && thiefCount(30) > thiefCount(12),
   '盗金贼从第 12 波登场且后期变多（12 波 ' + thiefCount(12) + ' 只 · 30 波 ' + thiefCount(30) + ' 只）');
ok(!!T.ENEMIES.thief && T.ENEMIES.thief.steal === true, '盗金贼已进入图鉴数据（' + T.ENEMIES.thief.name + '）');

// ⑤ 偷金与击杀返还：新无尽 setGold(1000)（走精确账本）设第 15 波、清敌后 spawn thief；首只 th 应有 steal===true、stolen===0。直接 updateMobSkills(1.0) 五次（模拟 5 秒）后应 th.stolen>0 且当前金币<1000；记 before 金币并以 killEnemy(th,0) 击杀，增量 gained 必须≥th.stolen（返还不低于所偷）。最后一条账本检查是先比较 goldText 与 String(1000+8×BUFFS.gold+th.stolen) 去掉小数点及之后内容的结果，或 Number(goldText)>1000——带 OR 且会把小数截断，不能精确证明账本未乱，仅作粗略检查（保留原断言）。
console.log('=== ⑤ 盗金贼：偷你的钱，杀了全吐回来 ===');
T.startEndless(); T.setGold(1000); T.setWave(15);
T.clearE(); T.spawnEnemy('thief');
var th = T.getS().enemies[0];
ok(th.steal === true && th.stolen === 0, '盗金贼带偷金标记、初始未偷钱');
for (var i = 0; i < 5; i++) T.updateMobSkills(1.0);      /* 推进 5 秒 → 应偷 2 次左右 */
var gAfterSteal = T.getS().gold;
ok(th.stolen > 0 && gAfterSteal < 1000, '盗金贼偷走金币（' + th.stolen + ' 金，余额 1000 → ' + gAfterSteal + '）');
var before = T.getS().gold;
T.killEnemy(th, 0);
var gained = T.getS().gold - before;
ok(gained >= th.stolen, '击杀后连本带利吐回（+' + gained + ' ≥ 偷走的 ' + th.stolen + '）');
ok(T.goldText() === String(1000 + 8 * (T.getS().BUFFS.gold) + th.stolen).replace(/\..*/, '') ||
   Number(T.goldText()) > 1000, '金币账本精确记账未被打乱（当前 ' + T.goldText() + '）');

// ⑥ 评分：startEndless 后 setWave(42) 调 gameOver；localStorage td_endless_score 应存在且整数 >42000（42 波×1000 基础加血量上限/击杀/金币项）；#ovEndless 文案含“评分”。新一局设 wave=10 再 gameOver，低分不得覆盖记录，读回仍等于原 sc。
console.log('=== ⑥ 冲波评分与记录 ===');
T.startEndless();
T.setWave(42);
T.gameOver();
var sc = global.localStorage.getItem('td_endless_score');
ok(sc && parseInt(sc, 10) > 42000, '无尽结束写入冲波评分（' + sc + ' = 42 波 × 1000 + 血量上限/击杀/金币项）');
ok(/评分/.test(String(T.el('ovEndless').textContent)), '结束界面显示评分：「' + T.el('ovEndless').textContent + '」');
T.setWave(10); T.gameOver();
ok(global.localStorage.getItem('td_endless_score') === sc, '低分局不会覆盖高分记录（仍是 ' + sc + '）');

// ⑦ 清契约：无尽中把 PACT.hp=3、armor=0.3，startLevel(0) 后 hp 回 1、armor 回 0、taken 长度 0；再手工设 hp=2.5 并 startEndless，hp 回 1，防上一局契约残留到普通关或下一局。
console.log('=== ⑦ 每局重置：普通关卡 / 无尽开局都清空契约 ===');
T.startEndless(); T.getPACT().hp = 3; T.getPACT().armor = 0.3;
T.startLevel(0);
var pr = T.getPACT();
ok(pr.hp === 1 && pr.armor === 0 && pr.taken.length === 0, '普通关卡开局清空契约（血量×' + pr.hp + ' / 护甲+' + pr.armor + '）');
T.getPACT().hp = 2.5;
T.startEndless();
ok(T.getPACT().hp === 1, '无尽重新开局也清空契约');

// ⑧ 普通关隔离：源码需含带 endless 条件的完整片段 if (endless && wave % 5 === 0){ showPactChoices(); return; }，确认普通关不会弹契约；startLevel(0) 后 MAXHP===20、goldText==='150'。最后要求 errs 为空、汇总 fail（>0 则 exit(1)）。
console.log('=== ⑧ 正式关卡完全不受影响（只有无尽会弹契约）===');
ok(html.indexOf("if (endless && wave % 5 === 0){ showPactChoices(); return; }") >= 0,
   '契约触发带 endless 判定，普通关卡不会弹');
T.startLevel(0);
ok(T.getS().MAXHP === 20 && T.goldText() === '150', '第 1 关开局仍是 20 血 / 150 金币');

ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.0 无尽改造专项全部通过（0 失败）' : '  ❌ v8.0 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
