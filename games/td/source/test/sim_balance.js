/*
 * 《共鸣之塔》数值平衡模拟器（不是通过/失败测试）：用简化“玩家 AI”在假 DOM/Canvas 中跑整关，多轮取样打印通关率、最终血量、逐波掉血/击杀/金币/塔数、最靠前怪走到路径百分比、怪消失时平均路径位置（理想 40~60% 被压在出生点附近）。通常用于改塔/怪/经济/波次后对比压力曲线，不能把输出当成硬断言。
 * 运行：node test/sim_balance.js <html> [关卡索引] [塔数上限系数] [策略] [取样次数]
 *   argv[2]=单文件 HTML 路径（必需，先构建）；argv[3]=关卡索引 LV（缺省 0）；argv[4]=MAXF（缺省 2.2，预期塔数≈波次×MAXF）；argv[5]=LEVEL 策略（normal 缺省=普通玩家，strong=神仙摆位）；argv[6]=RUNS 取样次数（缺省 5，单次随机策略不可靠）。环境变量 TD_ENDLESS=1 时每轮 startEndless() 而非 startLevel(LV)；此时 cleared 仍按 LEVELS[LV].waves 判定，无尽通常不会被算通关。
 * 依赖：仅 Node 内置 fs 与脚本内自带假 DOM/Canvas；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower/openTower/hideSel/upgradeCost、ELEMS/LEVELS/isPath/towerAt/COLS/ROWS/WAYPOINTS getter、cx/cy/cell()、showBuffChoices/pickBuffs、setGold、getS（金币/血量/MAXHP/波次/敌人/塔/运行/击杀/总波数/BUFFS）与 el，不写文件。
 * 随机性：模块设置 Math.random=_rnd（LCG，初始种子 20260912）；每轮 runOnce(idx) 又把 _seed 设为 20260912+idx×7919，idx 是取样轮次（0..RUNS−1），所以同一参数通常可复现、换 RUNS 或策略会影响后续轮次序列。CLK 基准每轮增加 6000000，避免全局 last 使 dt 为负。
 * 输出口径：无 ok/断言、无退出码设置；errors 最后只打印前 3 条。prevWave 初始为 1 而 wave0 未直接用；逐波行按 s2.wave 变化时记录上一波 prevWave 与当前 hp，最后另推一行 fin。前沿百分比按 wp+0.5 除以（航点数−1）近似而非像素路径长，deadDones 包含击杀和到家两种消失，不等于纯击杀位置；frontPct 只在有敌人时采样。AI 普通策略会在覆盖度前 45% 的候选里随机，strong 取最高分；bestSpot 的 maxTowers 参数与 aiSpend 注释“最贵的优先”都和代码不完全一致，保留不改。
 * 改版注意：调整 AI 选址评分/购塔顺序、经济或波次公式时同步更新预期解释，不要把某一次模拟结果当唯一真相；平衡结论要多次取样（真实平衡仍需人工游玩确认）。
 */

// 数值平衡模拟器：用「中等水平玩家」AI 跑完整关卡，输出逐波压力曲线
// 用法：node test/sim_balance.js <html> [关卡索引] [塔数上限系数]
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 命令行参数：LV=parseInt(argv[3]||'0') 是要模拟的关卡索引（传给 startLevel）；MAXF=parseFloat(argv[4]||'2.2') 是每波预期塔数上限系数（预算 maxTowers≈wave×MAXF+1）；LEVEL=argv[5]||'normal' 决定普通随机选址或 strong 最优选址；RUNS=parseInt(argv[6]||'5') 是取样次数。
var LV = parseInt(process.argv[3] || '0', 10);
var MAXF = parseFloat(process.argv[4] || '2.2');   // 玩家预期塔数 ≈ 波次 × MAXF
var LEVEL = process.argv[5] || 'normal';           // normal=普通玩家 / strong=神仙摆位
var RUNS = parseInt(process.argv[6] || '5', 10);   // 取样次数（策略随机，单次不可靠）
// 确定性随机：_seed 初值 20260912，_rnd() 用 LCG（乘 1103515245 加 12345，& 0x7fffffff 截到 31 位正数）再除 0x7fffffff 返回 [0,1)；随即覆盖 Math.random=_rnd，让游戏抽卡/词条/AI 随机选址都用可复现序列。之后 runOnce 每轮会重置 _seed=20260912+idx×7919。
var _seed = 20260912;
function _rnd(){ _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }
Math.random = _rnd;                                // 可复现随机
// 抽取所有无属性 script 块，取最后一个（游戏主体）并去掉首尾标签得到可 eval 的 code；下面只在内存 code 注入钩子，不修改 HTML 源文件。
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/无尽/frame/建塔/openTower/hideSel/upgradeCost、塔表与关卡表 ELEMS/LEVELS、寻路格子 isPath/towerAt/COLS/ROWS/WAYPOINTS getter、cx/cy/cell() 像素坐标与格宽、showBuffChoices/pickBuffs 抽卡、setGold 写金币、getS 状态快照（金币/血量/MAXHP/波次/敌人/塔/running/击杀/WAVES_TOTAL/BUFFS）与 el；供 AI 选址、购塔、升级并读取结果。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower, openTower: openTower,\n' +
  '  hideSel: hideSel, upgradeCost: upgradeCost, ELEMS: ELEMS, LEVELS: LEVELS, isPath: isPath,\n' +
  '  towerAt: towerAt, COLS: COLS, ROWS: ROWS, WAYPOINTS: function(){ return WAYPOINTS; },\n' +
  '  cx: cx, cy: cy, cell: function(){ return CELL; },\n' +
  '  showBuffChoices: showBuffChoices, pickBuffs: pickBuffs,\n' +
  '  setGold: function(v){ gold = v; },\n' +
  '  getS: function(){ return { gold: gold, hp: hp, MAXHP: MAXHP, wave: wave, enemies: enemies,\n' +
  '    towers: towers, running: running, kills: kills, WAVES_TOTAL: WAVES_TOTAL, BUFFS: BUFFS };\n' +
  '  }, el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集未捕获异步异常（消息+调用位置），模拟结束只打印前 3 条，不设置退出码。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真跟踪 hidden，appendChild 追加 children，addEventListener 记录 _handlers 供 fire 模拟点击，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空 children。用于技能按钮、选卡弹层和面板 HTML 的可运行桩，不模拟真实排版。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'', value:'',
    width:800, height:600, offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600,
    _hidden:false, _handlers:{},
    classList:{ add:function(c){ if(c==='hidden') el._hidden=true; }, remove:function(c){ if(c==='hidden') el._hidden=false; },
      contains:function(c){ return c==='hidden'?el._hidden:false; } },
    appendChild:function(c){ this.children.push(c); return c; },
    addEventListener:function(t, fn){ el._handlers[t] = fn; },
    fire:function(t){ if (el._handlers[t]) el._handlers[t]({ stopPropagation:function(){}, target:el }); },
    removeEventListener:function(){}, setPointerCapture:function(){}, remove:function(){},
    closest:function(){ return null; }, contains:function(){ return false; }, getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  Object.defineProperty(el, 'innerHTML', { get:function(){ return el._html; },
    set:function(v){ el._html = v; el.children = []; } });
  return el;
}
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。只让每帧绘制不抛错，不测性能。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/localStorage（恒 null，本模拟不读写真实存档）/performance/requestAnimationFrame/alert 为最小桩。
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
// 登记未捕获异步异常（消息+栈首行）；global.NO_INTRO=true（保留原注释：跳过关卡开幕弹层，避免测试时被暂停），eval 后取 window.__T。
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code);
var T = global.window.__T;

// ── 玩家 AI ────────────────────────────────────────────────
// AI 的指针桩：给 #sel 挂 firePointer(btn)，若绑定了 click 委托处理器，就用假事件 {target:{closest:()=>({dataset:btn})}} 调用它，模拟点击带 dataset 的升级按钮；没绑定直接返回。ELEM_CYCLE=Object.keys(ELEMS)，注释说明动态纳入以后新增的塔（狙击/榴弹等）让 AI 会把所有塔都纳入候选购买顺序。
var selEl = T.el('sel');
selEl.firePointer = function(btn){
  var h = selEl._handlers['click'];
  if (!h) return;
  h({ stopPropagation:function(){}, target:{ closest:function(){ return { dataset: btn }; } } });
};
var ELEM_CYCLE = Object.keys(T.ELEMS);   // 动态：以后加塔（狙击/榴弹）自动纳入模拟
// pathLenPx() 逐段取 WAYPOINTS 相邻两格航点转成像素坐标 (cx,cy)，用 Math.hypot 求欧氏长度并累加，返回整条路径像素长度；只用于最后把死/漏位置换算成路径百分比。
function pathLenPx(){
  var wps = T.WAYPOINTS(), sum = 0;
  for (var i = 0; i < wps.length - 1; i++){
    var a = { x: T.cx(wps[i][0]), y: T.cy(wps[i][1]) }, b = { x: T.cx(wps[i+1][0]), y: T.cy(wps[i+1][1]) };
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}
// pathCellsNear(c,r,range) 枚举塔格 (c,r) 在 range 格范围内能覆盖的路径格：遍历每段航点 a→b（列/行），按 Math.sign 得到的 dx/dy 从 a 走到 b，若当前路径格 (x,y) 距塔格欧氏距离≤range，就把 i×1000+（离 a 的曼哈顿步数）记入 list；返回数组。编码 1000 让调用方用除以 1000 的小数部分反推段内进度（这里只用于 late 评分）。直线路径格，不含真实塔射程的阻挡/地形细节。
function pathCellsNear(c, r, range){
  var list = [], wps = T.WAYPOINTS(), CELL = T.cell();
  for (var i = 0; i < wps.length - 1; i++){
    var a = wps[i], b = wps[i+1];
    var dx = Math.sign(b[0]-a[0]), dy = Math.sign(b[1]-a[1]);
    var x = a[0], y = a[1];
    while (true){
      if (Math.hypot(x - c, y - r) <= range) list.push(i * 1000 + (Math.abs(x-a[0]) + Math.abs(y-a[1])));
      if (x === b[0] && y === b[1]) break;
      x += dx; y += dy;
    }
  }
  return list;
}
// bestSpot(elem,maxTowers) 为塔元素 elem 选址（maxTowers 参数在函数体内没有使用），返回 {c,r} 或 null。对每个网格 c<COLS、r<ROWS，跳过 isPath 或已有 towerAt 的格；cover=pathCellsNear(c,r,def.range)，为空跳过（射程不覆盖任何道路的格不用）。late 是所有覆盖格编码之和（越大表示离出生段越远、越接近基地）；reso 遍历四邻 [[1,0],[-1,0],[0,1],[0,-1]]，有邻塔 o 时同元素 +0.2、不同元素 +1.0，空邻跳过。score=cover.length×1.0+late×0.25+reso×1.4，即覆盖路径格越多、越靠后、有异元素邻接得分越高。strong 只跟踪最高分并返回；normal 把所有候选收进 pool。
function bestSpot(elem, maxTowers){
  var def = T.ELEMS[elem], best = null, bestScore = -1e9, pool = [], wps = T.WAYPOINTS();
  var totalSeg = wps.length - 1;
  for (var c = 0; c < T.COLS; c++){
    for (var r = 0; r < T.ROWS; r++){
      if (T.isPath(c, r) || T.towerAt(c, r)) continue;
      var cover = pathCellsNear(c, r, def.range);
      if (!cover.length) continue;
      // 覆盖路径格数 + 越靠后（离基地近）越好 + 与邻居元素不同（触发共鸣）加分
      var late = 0;
      for (var k = 0; k < cover.length; k++) late += cover[k] / 1000;
      var reso = 0;
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(d){
        var o = T.towerAt(c + d[0], r + d[1]);
        if (!o) return;
        reso += (o.elem === elem) ? 0.2 : 1.0;
      });
      var score = cover.length * 1.0 + late * 0.25 + reso * 1.4;
      if (LEVEL === 'strong'){
        if (score > bestScore){ bestScore = score; best = { c:c, r:r }; }
      } else {
        pool.push({ c:c, r:r, score:score });
      }
    }
  }
  if (LEVEL === 'strong') return best;
  if (!pool.length) return null;
  // 普通玩家：在「还不错的候选」（覆盖度前 45%）里随机选，摆位次优、不刻意凑共鸣
  // 普通玩家选址：按 score 从高到低排序（回调 a,b 两项比较返回 b−a），截取前 max(1,floor(pool.length×0.45)) 个“还不错的候选”，再用 Math.random 从中随机一个返回——模拟摆位次优、不刻意凑共鸣的普通玩家，而不是总选最优。strong 在 b 为 null 时直接返回 null；没有任何候选也返回 null。随机取值会消耗 _rnd 序列，影响同轮之后游戏的随机结果。
  pool.sort(function(a, b){ return b.score - a.score; });
  var top = pool.slice(0, Math.max(1, Math.floor(pool.length * 0.45)));
  return top[Math.floor(Math.random() * top.length)];
}
// aiSpend(maxTowers) 是玩家消费循环（最多 guard 40 次迭代，防止无限花钱）：取当前 s=getS()；若 s.towers.length<maxTowers，尝试买塔——strong 用一份 ELEM_CYCLE，normal 用两份拼接；顺序遍历 el，造价 cost=ELEMS[el].cost，金币不足跳过（注释说先尝试最贵的，但实际代码只是按 ELEM_CYCLE 顺序两份，并未按价格排序，保留不改），再调 bestSpot 找出位置并 addTower，成功就 bought=true 并 break 内层循环；bought 后 continue 外层（还会继续买或升级直到次数用完/买不起）。
function aiSpend(maxTowers){
  var guard = 0;
  while (guard++ < 40){
    var s = T.getS();
    if (s.towers.length < maxTowers){
      var bought = false;
      // 先尝试最贵的能买的塔，制造强度；买不起就挑便宜的
      var order = (LEVEL === 'strong') ? ELEM_CYCLE.slice() : ELEM_CYCLE.concat(ELEM_CYCLE);
      for (var i = 0; i < order.length; i++){
        var el = order[i], cost = T.ELEMS[el].cost;
        if (s.gold < cost) continue;
        // 保留一点余钱给下一波（不希望 AI 花光导致卡死）
        var spot = bestSpot(el, maxTowers);
        if (spot && T.addTower(spot.c, spot.r, el)){ bought = true; break; }
      }
      if (bought) continue;
    }
    // 升级最便宜的塔（模拟玩家「补强」行为）
    // 买不了（塔数达上限或无可买塔）就升级补强：cand 记录目标塔、candCost 初值 1e9；遍历 s.towers[j]=t，跳过满级 lv>=6，算 uc=upgradeCost(t)。strong 选 uc 最小者；normal 只考虑 lv<3 且优先当前等级最低（t.lv<cand.lv）者，不比较同等级塔的升级价。若找到 cand 且金币≥candCost+20（保留 20 金余钱防花光卡死），openTower(cand,0,0) 打开塔面板并用 selEl.firePointer({up:'1'}) 走真实升级按钮 click 委托，然后 continue；否则 break 结束消费。注意 s 是循环开始时快照，循环内只刷新到下一次迭代才 getS。
    var cand = null, candCost = 1e9;
    for (var j = 0; j < s.towers.length; j++){
      var t = s.towers[j];
      if (t.lv >= 6) continue;
      var uc = T.upgradeCost(t);
      if (LEVEL === 'strong'){ if (uc < candCost){ candCost = uc; cand = t; } }
      else if (t.lv < 3 && (cand === null || t.lv < cand.lv)){ cand = t; candCost = uc; }   // 普通玩家：先升低级的
    }
    if (cand && s.gold >= candCost + 20){
      T.openTower(cand, 0, 0);
      selEl.firePointer({ up: '1' });
      continue;
    }
    break;
  }
}
// ── 跑关卡 ────────────────────────────────────────────────
// runOnce(idx) 模拟一局完整关卡，idx 是取样轮次 0..RUNS-1；返回统计对象。开头 _seed=20260912+idx×7919 使每轮随机种子不同且可复现；TD_ENDLESS==='1' 时 startEndless()，否则 T.startLevel(LV)（用命令行关卡 LV，不用 idx）。
function runOnce(idx){
_seed = 20260912 + idx * 7919;
if (process.env.TD_ENDLESS === '1') T.startEndless(); else T.startLevel(LV);
// 每轮基准时间必须递增：游戏内 last 是全局的，重置时间轴会让 dt 变负（敌人倒退）
// 保留原注释：CLK 基准 1e7+idx×6000000 每轮递增，因为游戏内 last 是全局的，如果重置时间轴会让 dt 为负、敌人倒退；wave0 取开局波（后续未用）。状态变量：rows 逐波统计、prevKills=0、prevHp=开局血量、prevWave=1；frontPct/frontN 累计“最靠前敌人走到哪”的百分比采样；livePrev 上一帧敌人引用清单，deadDones/deadTotal/deadN 记录消失（击杀或漏过都算）敌人的已走距离和数量；guard 为帧数。
var CLK = 1e7 + idx * 6000000, wave0 = T.getS().wave;
var rows = [], prevKills = 0, prevHp = T.getS().hp, prevWave = 1;
var frontPct = 0, frontN = 0;   // 「怪能推到哪」：每帧最靠前敌人的路径进度采样
var livePrev = [], deadDones = [], deadTotal = 0, deadN = 0;   // 消失（击杀/漏过）时的已走距离
var guard = 0;
// 主模拟循环最多 200000 帧：guard++，取 s=getS()，若 !s.running（阵亡或通关结算停住）则立即 break。若当前没有敌人且塔数<60，调用 aiSpend(Math.floor(s.wave×MAXF)+1) 给 AI 花钱（每波塔数上限随波次增长，60 是绝对上限防阻塞）。若 s.wave%10===0，每帧对 #skillBtn 派发 click（模拟玩家在 BOSS 波放第一个主动技能，可能实际是冰冻；没有判断技能是否就绪/哪个技能）。然后推进一帧 CLK+=16.7ms 调 T.frame，若 buffOv 可见就 fire 点 buffList 第一张卡（自动选卡，不做策略选择）。
while (guard < 200000){
  guard++;
  var s = T.getS();
  if (!s.running) break;
  if (!s.enemies.length && s.towers.length < 60) aiSpend(Math.floor(s.wave * MAXF) + 1);
  // BOSS 波用冰冻技能（模拟玩家操作）
  if (s.wave % 10 === 0) T.el('skillBtn').fire('click');
  T.frame(CLK += 16.7);
  if (T.el('buffOv')._hidden === false){
    var b = T.el('buffList').children[0];
    if (b) b.fire('click');
  }
  // 帧后状态 s2；击杀位置统计原注释：复制当前敌人 s2.enemies.slice() 为 curList，遍历上一帧 livePrev 里每个敌对象，若已不在 curList（消失，可能是被杀也可能是到家，无法区分）就取 done||0 推入 deadDones、累加 deadTotal 并 deadN++；然后把 livePrev 更新为 curList。这个统计包含两种消失，所以最后“怪被清掉平均位置”只是近似指标。
  var s2 = T.getS();
  /* 击杀位置统计：对比上一帧的敌人集合，消失的即「被杀或到家」 */
  var curList = s2.enemies.slice();
  for (var lp = 0; lp < livePrev.length; lp++){
    if (curList.indexOf(livePrev[lp]) < 0){
      var dd = livePrev[lp].done || 0;
      deadDones.push(dd); deadTotal += dd; deadN++;
    }
  }
  livePrev = curList;
  // 前沿统计：front 为本帧最大 wp+0.5，totalP 设为 (航点总数−1)×1.0 的近似路径“总段数”（原代码空 for 循环 q 是残留无操作，totalP 不是像素长度也不是格子长度）；遍历 s2.enemies，取每个的 pr=wp+0.5（航点索引中点近似为该怪所处进度），取最大 front；若有敌人则 frontPct+=min(1,front/totalP) 并 frontN++。wp 是折线拐点索引，所以该百分比是粗略代理，不是真实路程比例。
  var front = 0, totalP = 0;
  if (s2.enemies.length){
    var wps = T.WAYPOINTS(), lastI = wps.length - 2;
    for (var q = 0; q < wps.length; q++){ /* 路径总长（格） */ }
    totalP = (wps.length - 1) * 1.0;
    for (var q2 = 0; q2 < s2.enemies.length; q2++){
      var pr = s2.enemies[q2].wp + 0.5;
      if (pr > front) front = pr;
    }
    frontPct += Math.min(1, front / totalP);
    frontN++;
  }
  // 逐波结算记录：当波次变化，把上一波 prevWave 的统计行推入 rows：{w:prevWave,hp:s2.hp(当前剩余血),gold:s2.gold(当前金币),towers:s2.towers.length(当前塔数),kills:s2.kills−prevKills(上一波击杀),leak:s2.hp−prevHp(上一波掉血)}；再更新 prevKills/prevHp=s2.kills/血，prevWave=s2.wave。循环结束后 fin=getS()，再推最后一行 w=fin.wave 等。返回 rows/fin/frontPct/frontN/deadTotal/deadN、pathLenPx()、guard 与 cleared 判定：fin.wave>=LEVELS[LV].waves 且 fin.running===false 且 #clearOv._hidden===false。忽略 wave0；TD_ENDLESS 下仍拿普通 LV 波数判定，因此通常 cleared 为假。
  if (s2.wave !== prevWave){
    rows.push({ w: prevWave, hp: s2.hp, gold: s2.gold, towers: s2.towers.length, kills: s2.kills - prevKills, leak: s2.hp - prevHp });
    prevKills = s2.kills; prevHp = s2.hp; prevWave = s2.wave;
  }
}
var fin = T.getS();
rows.push({ w: fin.wave, hp: fin.hp, gold: fin.gold, towers: fin.towers.length, kills: fin.kills - prevKills, leak: fin.hp - prevHp });
return { rows: rows, fin: fin, frontPct: frontPct, frontN: frontN, deadTotal: deadTotal, deadN: deadN, pathLen: pathLenPx(), cleared: (fin.wave >= T.LEVELS[LV].waves && fin.running === false && T.el('clearOv')._hidden === false), guard: guard };
}
// 多轮取样：for run=0..RUNS−1 调 runOnce(run) 收集到 results；okN=filter(r0.cleared) 的通关轮数；avgHp 是所有轮次 Math.max(0,fin.hp) 的总和/RUNS（阵亡血可能负，用 0 截断再平均）；hpList 把每轮最终血以 / 分隔为文本。RUNS 是命令行参数，缺省 5，取不同值会改变后续随机序列和结果。
var results = [];
for (var run = 0; run < RUNS; run++) results.push(runOnce(run));
var okN = results.filter(function(r0){ return r0.cleared; }).length;
var avgHp = results.reduce(function(a, r0){ return a + Math.max(0, r0.fin.hp); }, 0) / results.length;
var hpList = results.map(function(r0){ return Math.max(0, r0.fin.hp); }).join('/');
// 汇总打印：关卡名/策略/取样数；通关率 okN/RUNS、各轮最终血量、平均血量与 results[0].fin.MAXHP 上限。参考曲线取最后一轮 rows/fin/guard（guard 取出但未再打印）；先打印表头“波次 | 剩余血 | 该波掉血 | 该波击杀 | 金币 | 塔数”，再用 forEach 回调 r2 每项打印左侧 padStart 对齐的六列；最后打印最后一轮最终血、塔数、击杀数。
console.log('══ 关卡 ' + T.LEVELS[LV].name + ' · 策略=' + LEVEL + ' · ' + RUNS + ' 次取样 ══');
console.log('通关率 ' + okN + '/' + RUNS + ' · 最终血量 ' + hpList + '（平均 ' + avgHp.toFixed(1) + '/' + results[0].fin.MAXHP + '）');
console.log('参考曲线（最后一轮）:');
var rows = results[results.length - 1].rows, fin = results[results.length - 1].fin, guard = results[results.length - 1].guard;
console.log('波次 | 剩余血 | 该波掉血 | 该波击杀 | 金币 | 塔数');
rows.forEach(function(r2){
  console.log(String(r2.w).padStart(4) + ' |' + String(r2.hp).padStart(6) + ' |' +
    String(r2.leak).padStart(8) + ' |' + String(r2.kills).padStart(8) + ' |' +
    String(r2.gold).padStart(5) + ' |' + String(r2.towers).padStart(5));
});
console.log('（最后一轮）最终血 ' + fin.hp + '/' + fin.MAXHP + ' · 塔 ' + fin.towers.length + ' · 击杀 ' + fin.kills);
// 最后一轮的可读指标：最靠前怪平均能到路径 frontPct/frontN×100%（frontN 为 0 显示 0）；怪消失时平均位置 = deadTotal/deadN/pathLen×100%（deadN 或 pathLen 为 0 显示 0），注释“越低=越被压在出生点打，理想 40~60%”；两者都是采样近似。若 errors 非空仅打印前 3 条。脚本没有任何断言或非零退出逻辑：它是平衡诊断输出，不能把打印完成当作数值正确或平衡合格。
var _lr = results[results.length - 1];
console.log('  最靠前的怪能到路径 ' + (_lr.frontN ? (_lr.frontPct / _lr.frontN * 100).toFixed(0) : '0') + '% 处');
console.log('  ★ 怪被清掉时的平均位置 = 路径 ' + (_lr.deadN && _lr.pathLen ? (_lr.deadTotal / _lr.deadN / _lr.pathLen * 100).toFixed(0) : '0') + '% 处（越低=越被压在出生点打，理想 40~60%）');
if (errors.length){ console.log('运行时报错 ' + errors.length + '：'); errors.slice(0, 3).forEach(function(x){ console.log('  ' + x); }); }
