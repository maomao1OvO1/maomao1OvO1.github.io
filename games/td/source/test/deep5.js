/*
 * v4.0 综合专项：塔的配色/六套造型与毒气泡特效、建塔/塔面板数值透明化、辅助塔只加光环不攻击、难度曲线与 BOSS 前怪物数值、每轮三选一必含元素专精与专属强化生效、普通关卡不显示新手提示（v9.15 只归教学关）、连跑四波稳定性、打开建塔/升级面板时冻结敌人与波次。
 * 运行：node test/deep5.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本自带假 DOM/Canvas；内存源码注入 window.__T 导出关卡/frame/建塔、openBuild/openTower/hideSel、waveComp/pickBuffs/showBuffChoices/statAt/auraBonus/towerStat、ELEMS/LEVELS/ENEMIES、getS 快照与 setGold、el，不写文件。
 * 判定：ok 累计 fail，但本文件没有非零退出处理（fail>0 仍退出 0），需读控制台 ❌ 或汇总。固定数值断言依赖当时的设计（如火塔颜色 #ff5a2a、第一关初始金币 150、normal 血量 72、fast 速度 2.0、1 波≥6 敌、第 2 波有 fast、第 4 波有 armor、成长式含 (wave - 1) * 0.27/lateK/lvDiff）；其中局部强化/专属卡只验“至少一项变化”。
 * 改版注意：塔外观、卡池、经济/平衡数值、提示栏规则或面板 DOM 变了时，应确认真实新设计后更新期望，不要取消辅助塔不攻击/面板冻结等行为断言来掩盖回归。
 */

// v4.0 专项验证：外观数据/面板数值/提示栏/新塔/难度/局部强化
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前注入 window.__T（只改内存 code）：导出被闭包包住的建塔/面板/波次组成/强化抽取/属性计算/辅助光环/BOSS 用到的函数和数据表，以及 getS 状态快照、setGold 和 el；测试借此直接验证数值与 UI 冻结，不必手点全部界面。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, addTower: addTower, openBuild: openBuild,\n' +
  '  openTower: openTower, waveComp: waveComp, pickBuffs: pickBuffs, spawnEnemy: spawnEnemy,\n' +
  '  statAt: statAt, auraBonus: auraBonus, ELEMS: ELEMS, LEVELS: LEVELS, ENEMIES: ENEMIES,\n' +
  '  showBuffChoices: showBuffChoices, towerStat: towerStat, hideSel: hideSel,\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    running: running, kills: kills, WAVES_TOTAL: WAVES_TOTAL, BUFFS: BUFFS, lvIndex: lvIndex }; },\n' +
  '  setGold: function(v){ gold = v; }, el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常（消息与调用位置首行），末尾要求为 0。
var errors = [];
// 假元素工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真实跟踪 hidden，appendChild 维护 children，addEventListener 记录 _handlers 供 fire 调回调，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空子节点，模拟面板整块重渲染。只覆盖测试涉及的 UI 行为。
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
// 假 2D Canvas：Proxy get 把 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余属性都返回空函数；set 拦截写入返回 true。该桩不记录画面，造型检查靠下面原始 HTML 字符串包含。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document.getElementById 按 id 复用同一假元素；window 800×600 且 AudioContext 置空，navigator/localStorage（恒空）/performance/requestAnimationFrame/alert 是最小桩。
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
// 置 NO_INTRO 跳过开场弹层（否则会停在引导），eval 源码；加载报错会打印并 exit(1)。var fail、ok(c,msg) 和下面两个波次分析辅助函数都在全局脚本作用域。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }

// ① 塔外观：want 给四种元素期望色值（火 #ff5a2a 红、冰 #7fe4ff 浅蓝、雷 #ffd21a 黄、毒 #4fe060 绿），forEach 回调 k 为元素名并核对 T.ELEMS[k].color；再按源码字符串验证 drawTowerBody 已接入与火/冰/雷/毒专属造型、毒气泡的绘制片段存在。缺元素会让访问直接抛错，是硬前置。
console.log('=== ① 塔的视觉区分（配色 / 造型数据）===');
var want = { fire:['#ff5a2a','红'], ice:['#7fe4ff','浅蓝'], thunder:['#ffd21a','黄'], poison:['#4fe060','绿'] };
Object.keys(want).forEach(function(k){
  ok(T.ELEMS[k].color === want[k][0], k + ' 用' + want[k][1] + '色 ' + T.ELEMS[k].color);
});
ok(html.indexOf('drawTowerBody') >= 0, '六套专属造型绘制函数已接入');
ok(html.indexOf("elem === 'fire'") >= 0 && html.indexOf("poly(x, y, rad, 4, Math.PI/4)") >= 0, '火塔=方形棱角');
ok(html.indexOf("poly(x, y, rad, 6, -Math.PI/2)") >= 0, '冰塔=六边形');
ok(html.indexOf('rad * 0.26, y - rad * 0.62') >= 0, '雷塔=闪电标志');
ok(html.indexOf('rad * 0.50, 0, 6.3) ; ctx.fill()'.replace(' ;',';')) >= 0 || html.indexOf('y - rad * 0.10, rad * 0.50') >= 0, '毒塔=骷髅头');
ok(html.indexOf('上升毒气泡') >= 0, '毒塔=毒气泡上升特效');

// ② 数值面板：开第 1 关给 9999 金币，在 (2,2) 调 openBuild(2,2,100,100) 生成建造面板，检查 #sel.innerHTML 含伤害/攻速/射程、升级增量文案、data-mk 数量等于塔种数（且≥6）、含物理/辅助名称。然后真建火/辅助/物理三座塔，逐个 openTower：首塔面板需有「下一级」，辅助邻塔使面板出现「辅助光环生效中」，辅助塔自身面板显示「光环：相邻塔伤害」。只查文本，不测像素布局。
console.log('=== ② 面板数值透明化 ===');
T.startLevel(0);
T.setGold(9999);
T.openBuild(2, 2, 100, 100);
var h = T.el('sel').innerHTML;
ok(h.indexOf('伤害') >= 0 && h.indexOf('攻速') >= 0 && h.indexOf('射程') >= 0, '建塔面板显示 伤害/攻速/射程');
ok(h.indexOf('升级 +30% 伤害 / +12% 攻速 / +8% 射程') >= 0, '面板标明升一级的增量');
ok((h.match(/data-mk=/g) || []).length === Object.keys(T.ELEMS).length && Object.keys(T.ELEMS).length >= 6, '面板列出全部塔（当前 ' + Object.keys(T.ELEMS).length + ' 种）');
ok(h.indexOf('物理') >= 0 && h.indexOf('辅助') >= 0, '物理塔 / 辅助塔已加入面板');
T.addTower(2, 2, 'fire'); T.addTower(2, 3, 'support'); T.addTower(3, 2, 'phys');
var tw = T.getS().towers;
ok(tw.length === 3, '三种塔都能建造');
T.openTower(tw[0], 100, 100);
var h2 = T.el('sel').innerHTML;
ok(h2.indexOf('下一级') >= 0, '塔面板显示「下一级」具体数值');
ok(h2.indexOf('辅助光环生效中') >= 0, '塔面板显示辅助塔光环加成');
T.openTower(tw[1], 100, 100);
ok(T.el('sel').innerHTML.indexOf('光环：相邻塔伤害') >= 0, '辅助塔面板显示自身光环数值');

// ③ 辅助塔定位：先用 statAt 求 (0,0) 火塔的基准伤害，塔旁 (1,0) 建辅助后重算，要求 withAura.dmg > base.dmg×1.2（证明光环真进属性）。随后重开第 1 关，只在远离路径的 (4,2) 放辅助塔并 spawn normal，推进 240 帧（i×16.7ms 当作递增时间戳），要求敌人血量不低于 maxhp−0.001，证明辅助塔自身不攻击。
console.log('=== ③ 策略选项：辅助塔不攻击、只加光环 ===');
T.startLevel(0); T.setGold(9999);
var base = T.statAt({ c:0, r:0, elem:'fire', lv:1, res:null }, 1);
T.addTower(1, 0, 'support');
var withAura = T.statAt({ c:0, r:0, elem:'fire', lv:1, res:null }, 1);
ok(withAura.dmg > base.dmg * 1.2, '辅助塔让相邻塔伤害提升（' + base.dmg.toFixed(1) + ' → ' + withAura.dmg.toFixed(1) + '）');
T.startLevel(0); T.setGold(9999); T.addTower(4, 2, 'support');
T.spawnEnemy('normal');
var e0 = T.getS().enemies[0];
for (var i = 0; i < 240; i++) T.frame(i * 16.7);
ok(e0.hp >= e0.maxhp - 0.001, '辅助塔自身不攻击（敌人未掉血 ' + e0.hp.toFixed(0) + '/' + e0.maxhp.toFixed(0) + '）');

// ④ 难度设计值：第一波总数≥6（对比原 4）、第五波≥第一波×2、第二波已有 fast、第四波已有 armor；LEVELS[0].gold===150；火/雷造价是正数（火造价数值在消息中展示，不锁死金额）；normal.hp===72、fast.speed===2.00；源码需含血量线性成长式片段、二次封顶 lateK 与关卡难度 lvDiff；物理塔 antiArmor 或 pierce 至少一个大于 0。都是数值/文本回归断言，改平衡需按策划值复核。
console.log('=== ④ 难度调整 ===');
// 波次组成辅助：cnt(c) 把波次分组数组每组的数量 g.n 求和并返回总数；has(c,t) 用 some 判断是否存在 type===t 的分组。它们是检查 waveComp 的只读工具，不修改波次。
function cnt(c){ var s = 0; c.forEach(function(g){ s += g.n; }); return s; }
function has(c, t){ return c.some(function(g){ return g.type === t; }); }
ok(cnt(T.waveComp(1)) >= 6, '第 1 波敌人数 = ' + cnt(T.waveComp(1)) + '（原 4）');
ok(cnt(T.waveComp(5)) >= cnt(T.waveComp(1)) * 2, '第 5 波数量明显增长 = ' + cnt(T.waveComp(5)));
ok(has(T.waveComp(2), 'fast'), '第 2 波就出现快速怪（原第 3 波）');
ok(has(T.waveComp(4), 'armor'), '第 4 波出现装甲（原第 5 波）');
ok(T.LEVELS[0].gold === 150, '第 1 关初始金币 150');
ok(typeof T.ELEMS.fire.cost === 'number' && T.ELEMS.fire.cost > 0 && typeof T.ELEMS.thunder.cost === 'number', '建塔费用正常（火 ' + T.ELEMS.fire.cost + ' / 雷 ' + T.ELEMS.thunder.cost + '）');
ok(T.ENEMIES.normal.hp === 72 && T.ENEMIES.fast.speed === 2.00, '怪物血量/速度（步兵 72 / 疾行 2.0）');
ok(html.indexOf('(wave - 1) * 0.27') >= 0 && html.indexOf('lateK') >= 0 && html.indexOf('lvDiff') >= 0, '血量成长 0.27 + 二次项封顶(lateK) + 关卡难度系数');
ok((T.ELEMS.phys.antiArmor || 0) > 0 || (T.ELEMS.phys.pierce || 0) > 0, '物理塔有破甲能力（antiArmor=' + T.ELEMS.phys.antiArmor + ' / pierce=' + T.ELEMS.phys.pierce + '）');

// ⑤ 局部强化：pickBuffs(3) 抽样 30 次，每轮三张里必须至少有一张带 elKey 的元素专精卡（这里用 some 回调 b 检查，概率性测试，种子未固定）。另开局给金币后 showBuffChoices()，按 v8.1 结构断言 #buffList.children 长度为 4（三张卡+底部工具行），工具行 children===3（换一批/禁卡/商店）；点第一张卡后要求 BUFFS.el 至少一个 >1、或 aura>1、或 BUFFS.tw 有专属强化键——兼容 v7.8 首张可能是专属强化，不是精确数量断言。
console.log('=== ⑤ 局部强化（元素专精）===');
var allOk = true;
for (var k = 0; k < 30; k++){ if (!T.pickBuffs(3).some(function(b){ return b.elKey; })) allOk = false; }
ok(allOk, '每轮三选一必含一个局部强化（30 次抽样）');
T.startLevel(0); T.setGold(9999);
T.showBuffChoices();
var cards = T.el('buffList').children;
/* v8.1：强化卡界面末尾追加了「进波间商店」入口按钮 → 断言改为 3 张卡 + 商店按钮 */
ok(cards.length === 4 && cards[3].children && cards[3].children.length === 3,
   '强化卡片 3 张 + 底部工具行（换一批/禁卡/商店，children=' + cards.length + '）');
var before = T.getS().BUFFS.el.fire;
cards[0].fire('click');
var s3 = T.getS();
var boosted = Object.keys(s3.BUFFS.el).filter(function(k2){ return s3.BUFFS.el[k2] > 1; });
var twK = Object.keys(s3.BUFFS.tw || {});
ok(boosted.length > 0 || s3.BUFFS.aura > 1 || twK.length > 0,
   '点击局部强化确实生效（' + (twK.length ? 'v7.8 专属强化 → ' + twK.join(',') : '专精 ' + JSON.stringify(s3.BUFFS.el)) + '）');

console.log('=== ⑥ 新手提示栏只归「新手教学」（v9.15 起：普通关卡含第 1 关都不显示）===');
// 原变更记录保留：v4.0 只测第 1 关不显示，v9.15 起普通关卡全部隐藏、仅教学关 startTutorial() 才 hintBar(true)；本节改守四个普通关卡入口 #tip.style.display==='none'（第 1/2/5 关及重玩第 1 关），并确认提示栏文案仍在源码中供教学关展示。教学关显示验证另见 deep43_quietintro.js。
/* 变更记录：v4.0 时本节的预期是「只在 1-1 显示」；毛毛在 v9.15 明确要求「新手提示 100% 只存在于新手教学」，
   于是 HINT_ON 默认改为 false、startLevel 里一律 hintBar(false)，教学关 startTutorial() 才 hintBar(true)。
   本节断言随之改为验证「普通关卡都不显示」，教学关显示由 deep43_quietintro.js 覆盖。 */
T.startLevel(0); ok(T.el('tip').style.display === 'none', '第 1 关不显示提示栏（v9.15：只归教学关）');
T.startLevel(1); ok(T.el('tip').style.display === 'none', '第 2 关隐藏提示栏');
T.startLevel(4); ok(T.el('tip').style.display === 'none', '第 5 关隐藏提示栏');
T.startLevel(0); ok(T.el('tip').style.display === 'none', '重玩 1-1 同样不显示提示栏');
ok(html.indexOf('点空地建塔 · 点塔升级/出售 · 相邻不同元素会共鸣') >= 0, '提示栏文字仍保留在源码（教学关 hintBar(true) 时才展示）');

// ⑦ 连续推进：第 1 关给 99999 金币，c<9、r<14 的格子轮换六元素建塔到 24 座；最多 12000 帧（guard 同时充当时间步），遇到 buffOv 可见就点 buffList 第一项并计 cards2，直到选过 4 次或超时。要求 cards2≥3、无异步异常，并打印最终波次/血量；标题“4 波”实际由弹卡次数近似，不是严格关卡完成断言。
console.log('=== ⑦ 稳定性：连跑 4 波无报错 ===');
T.startLevel(0); T.setGold(99999);
var placed = 0, elems = ['fire','ice','thunder','poison','phys','support'];
for (var c2 = 0; c2 < 9 && placed < 24; c2++)
  for (var r2 = 0; r2 < 14 && placed < 24; r2++)
    if (T.addTower(c2, r2, elems[(c2 + r2) % 6])) placed++;
var guard = 0, cards2 = 0;
while (guard < 12000 && cards2 < 4){
  guard++;
  T.frame(guard * 16.7);
  if (T.el('buffOv')._hidden === false){
    var b = T.el('buffList').children[0];
    if (b) b.fire('click');
    cards2++;
  }
}
var s4 = T.getS();
console.log('  建塔 ' + placed + ' · 波次 ' + s4.wave + ' · 选卡 ' + cards2 + ' 次 · 血 ' + s4.hp);
ok(cards2 >= 3, '波次结束正常弹强化卡（' + cards2 + ' 次）');
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
// ⑧ 面板冻结：CLK 从 1e6 每步加 16.7ms，step(n) 推进 n 帧。新开第 1 关刷 normal，先跑 30 帧记录坐标 mx0/my0；openBuild 后要求 #sel 文案含「已暂停」，再跑 300 帧坐标严格不变；hideSel 后 30 帧必须恢复移动。随后建火塔打开升级面板，同样验证 300 帧不动、关闭后恢复；再 openBuild 后跑 600 帧，wave 不变，证明暂停期间波次也不偷跑。
console.log('=== ⑧ 打开面板时战场冻结（怪不动）===');
var CLK = 1e6;
function step(n){ for (var i = 0; i < n; i++){ CLK += 16.7; T.frame(CLK); } }
T.startLevel(0); T.setGold(9999);
T.spawnEnemy('normal');
var eM = T.getS().enemies[0];
step(30);
var mx0 = eM.x, my0 = eM.y;
T.openBuild(2, 2, 100, 100);
ok(T.el('sel').innerHTML.indexOf('已暂停') >= 0, '建塔面板显示「已暂停」标识');
step(300);
ok(eM.x === mx0 && eM.y === my0, '建塔面板打开期间敌人坐标纹丝不动');
T.hideSel();
step(30);
ok(eM.x !== mx0 || eM.y !== my0, '关掉面板后敌人恢复移动');
T.addTower(3, 3, 'fire');
T.openTower(T.getS().towers[0], 100, 100);
var tx0 = eM.x, ty0 = eM.y;
step(300);
ok(eM.x === tx0 && eM.y === ty0, '点塔（升级面板）打开期间敌人也不动');
T.hideSel();
step(30);
ok(eM.x !== tx0 || eM.y !== ty0, '关闭升级面板后恢复移动');
// 波次不会在面板打开时偷偷推进
var wBefore = T.getS().wave;
T.openBuild(4, 4, 100, 100); step(600); T.hideSel();
ok(T.getS().wave === wBefore, '面板打开期间波次不推进');

console.log('');
// 末尾按 fail 打印总结；本文件没有 process.exit 非零分支，因此自动跑批不能只看退出码，要看这里及前面的 ❌。
console.log(fail === 0 ? '  ✅✅ v4.0 专项验证全部通过（0 失败）' : '  ❌ v4.0 专项验证 ' + fail + ' 项失败');
