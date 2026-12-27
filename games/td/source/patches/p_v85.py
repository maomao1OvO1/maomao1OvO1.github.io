# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.5 历史补丁：把单一冰冻 HUD 按钮扩成技能栏，新增冰冻/标记/过载/维修四技能的计时、选目标、HUD 刷新与战斗接线。
# 标记让所有塔索敌加权优先、过载加攻速伤害后眩晕、维修回血并清晕；这些是历史存档内容，不应与当前版本机制混同。
# p 是启动 cwd 下旧单文件 game.html；UTF-8 整读 s，rep 先 assert 每块恰好 cnt 次（开局重置两处 cnt=2），末尾写回，失败不落盘。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.5 主动技能扩展——把 HUD 上的单个「❄️ 冰冻」按钮扩成技能栏，新增冰冻 / 标记 / 过载 / 维修四个各有独立冷却的技能（其中标记、过载需要先点按钮进入选目标模式，再点战场上的敌人或塔）。
# 改了什么（共 9 次 rep() 调用，其中 2 次 cnt=2；每次 assert 旧片段恰好命中 cnt 次）：
#   ① HUD：把 `<button id="skillBtn" …>❄️ 冰冻</button>` 替换为空容器 `<span id="skillBar" style="display:flex;gap:4px;"></span>`，按钮由 renderSkillBar() 动态生成；
#   ② 整块替换旧 `var SKILL = { cd: 0, max: 26 };`：新增 SKILLS 四条——
#      freeze 冰冻（cd 26 秒，need 'none'，全屏冻结：所有敌人减速 92% 持续 3.2 秒）、mark 标记（cd 18 秒，need 'enemy'，标记一个敌人 5 秒、所有塔优先集火它）、
#      overload 过载（cd 22 秒，need 'tower'，指定一座塔 5 秒内攻速 ×2.5、伤害 ×1.5，结束后眩晕 3 秒）、repair 维修（cd 30 秒，need 'none'，立刻回 3 点基地血并清除所有塔的眩晕）；
#      skillMode = null（正在等待选目标：'mark' | 'overload' | null）；函数 skillByKey(k)、skillReady(k)、skillTick(dt)（递减所有 SKILLS[i].t；遍历 towers：overT > 0 递减、到 0 时写 stunT = 3.0 并飘「过载结束 · 眩晕」，stunT > 0 递减；遍历 enemies：markT > 0 递减）、
#      skillResetAll()（所有技能 t 归 0、skillMode = null）、renderSkillBar()（#skillBar 子节点数不等于 SKILLS.length 时清空重建四个按钮：id 为 'sk_' + key、class btn、title=名称+desc、点击 stopPropagation + onSkillBtn(key)；随后逐个更新文字为 icon + 剩余冷却秒数（Math.ceil）、冷却中 opacity .45、被选为目标的技能 outline 金色）、
#      onSkillBtn(key)（未运行/暂停/未就绪直接返回；need !== 'none' 时切换或取消 skillMode 并 showTip、renderSkillBar 后返回；need 为 'none' 则 releaseSkill(key, null)）、
#      releaseSkill(key, target)（freeze：所有敌人 slowF = 0.08、slowT = 3.2、飘「冻结」，burst 40 粒、shakeT = 0.35、SFX.freeze()、showBanner('全屏冻结！')；mark：需要 target，target.markT = 5.0、addRing、飘「已标记 · 集火 5 秒」、SFX.upgrade()、showTip；overload：需要 target，target.overT = 5.0、stunT = 0、addRing、飘「过载 · 攻速×2.5 伤害×1.5」、showTip；repair：hp = Math.min(MAXHP, hp + 3)，所有塔 stunT = 0，飘字、showTip；最后 sk.t = sk.cd、skillMode = null、renderSkillBar()、updateHud()、return true）、
#      pickEnemyAt(px, py, maxPx)（默认 46px 命中半径：遍历存活敌人，在距离平方 <= bd + e.r² 的范围内找最近的一个并返回，没有返回 null）；
#   ③ 主循环：原来 `if (SKILL.cd > 0){ … 更新 skillBtn 文字 }` 整行替换为 `skillTick(dt);`；④ 两处开局重置（cnt=2）：`comboCount = 0; comboT = 0; SKILL.cd = 0; coinFly = []; shakeT = 0;` 中的 `SKILL.cd = 0` 改为 `skillResetAll()`；
#   ⑤ 删除旧的 `on('skillBtn', function(){ … })` 整段监听（原单个冰冻逻辑），换成 `renderSkillBar();`（新栏按钮各自的监听由 renderSkillBar 生成）；
#   ⑥ 画布 pointerdown 监听开头（算出 px/py 后、计算格子 c/r 前）插入选目标分支：skillMode === 'mark' 时 pickEnemyAt(px, py, 52)，命中则 releaseSkill('mark', tgt)，否则提示「没点到敌人…」，一律 return（不再触发建塔/选塔）；skillMode === 'overload' 时按 (px,py) 算格 (c0,r0) 调 towerAt(c0, r0)，命中则 releaseSkill('overload', t0)，否则提示「没点到塔…」，return；
#   ⑦ 索敌：在 `var prog = (e.done || 0) * 1e6 - e.hp;` 之后插入 `if (e.markT > 0) prog += 1e12;`（被标记的敌人在普通候选里绝对优先；高价值分支 def.highValue && vip 仍先选 vip，保持狙击的高价值优先）；
#   ⑧ statAt 在精通分支后追加：过载 t.overT > 0 → twD *= 1.5、twS *= 2.5；眩晕 t.stunT > 0 → 直接 return { dmg: …, range: d.range, rate: 1e9 }（rate 置 1e9 相当于停火，dmg 为不含光环的精简公式）；
#   ⑨ updateHud：在取 #wxBox（`var _wxEl = document.getElementById('wxBox');`）之前调用 renderSkillBar();。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v85.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含更早版本的 `var SKILL = { cd: 0, max: 26 };`、#skillBtn 按钮与监听、开局的 `SKILL.cd = 0` 行、p_a_towers 的索敌 prog 行、p_v82a 的精通分支行、p_v83 的 #wxBox 行等；p_v86 在此之后插入技能解锁表（SKILL_UNLOCK），p_v86b 继续改造技能栏（其旧文本里的 `skillBtns` 数组表明中间还做过一次未单独留档的 renderSkillBar 调整）。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；9 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：技能冷却与过载/眩晕/标记全部是挂在 tower / enemy 上的临时字段（overT、stunT、markT），由 skillTick(dt) 随 dt 递减——必须放在主循环实际推进处，倍速子步不重复递减；选目标模式下 pointerdown 会 return，需按提示再点或点技能按钮取消；pickEnemyAt 用平方距离比较，maxPx 是按像素（不是格）的命中半径。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 把全局 s 中唯一匹配 cnt 次的整段 old 换 new，label 是日志，无返回值；断言失败不写文件。
    # 技能栏/状态计时/目标选择/索敌/数值含多条路径，唯一命中用于防止只替换部分入口而留下旧 SKILL 引用。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① HUD：单个「冰冻」按钮 → 技能栏容器
# 用空 span#skillBar 取代旧 skillBtn 文本；按钮由 renderSkillBar 动态生成，旧监听将由新监听替代，不留失效 #skillBtn。
rep("""    <button id="skillBtn" style="padding:6px 12px;border-radius:9px;border:1px solid rgba(255,180,90,.5);background:rgba(70,45,20,.9);color:#ffd08a;font-size:14px;font-weight:700;">❄️ 冰冻</button>""",
"""    <span id="skillBar" style="display:flex;gap:4px;"></span>""", 'HUD 技能栏容器')

# ② 技能系统：4 个主动技能 + 目标选择
# 整块替换旧 SKILL 定义，插入 SKILLS 四条（need none/enemy/tower）、skillMode，以及技能查找/就绪/计时/重置/渲染/释放等函数。
# skillTick 用传入 dt 递减各技能独立冷却、过载转眩晕并递减塔/怪的临时状态；renderSkillBar 按键创建四个 button、更新文案/冷却/选中描边；
# onSkillBtn 只在运行且未暂停、技能就绪时触发，需要目标先切 skillMode，无目标技能直接 releaseSkill；releaseSkill 按 key 产生效果并设冷却。
# pickEnemyAt 用平方距离选点内最近存活敌人。所有效果仅改游戏运行态/DOM；它们靠后面主循环、点击、数值与 HUD 的替换才接通。
rep("var SKILL = { cd: 0, max: 26 };",
"""/* ===== v8.5 主动技能扩展 =====
   毛毛发的方案里「让玩家有事可做」那一条：后期不该只是看塔打。
   4 个技能各有独立冷却；需要指定目标的技能会先进入「选择模式」，再点战场上的敌人/塔生效。 */
var SKILLS = [
  { key:'freeze',   icon:'❄️', name:'冰冻', cd:26, need:'none',  t:0,
    desc:'全屏冻结：所有敌人减速 92% 持续 3.2 秒' },
  { key:'mark',     icon:'🎯', name:'标记', cd:18, need:'enemy', t:0,
    desc:'标记一个敌人 5 秒：所有塔优先集火它（点敌人释放）' },
  { key:'overload', icon:'⚡', name:'过载', cd:22, need:'tower', t:0,
    desc:'指定一座塔 5 秒内攻速 ×2.5、伤害 ×1.5，结束后眩晕 3 秒（点塔释放）' },
  { key:'repair',   icon:'🔧', name:'维修', cd:30, need:'none',  t:0,
    desc:'立刻回 3 点基地血，并清除所有塔的眩晕' }
];
var skillMode = null;                       /* 正在等待选目标：'mark' | 'overload' | null */
function skillByKey(k){ for (var i = 0; i < SKILLS.length; i++) if (SKILLS[i].key === k) return SKILLS[i]; return null; }
function skillReady(k){ var sk = skillByKey(k); return !!sk && sk.t <= 0; }
function skillTick(dt){
  for (var i = 0; i < SKILLS.length; i++) if (SKILLS[i].t > 0) SKILLS[i].t -= dt;
  for (var j = 0; j < towers.length; j++){
    var t = towers[j];
    if (t.overT > 0){ t.overT -= dt; if (t.overT <= 0){ t.stunT = 3.0; addFloat(cx(t.c), cy(t.r) - CELL * 0.4, '过载结束 · 眩晕', '#ff9a6a'); } }
    if (t.stunT > 0) t.stunT -= dt;
  }
  for (var m = 0; m < enemies.length; m++) if (enemies[m].markT > 0) enemies[m].markT -= dt;
}
function skillResetAll(){ for (var i = 0; i < SKILLS.length; i++) SKILLS[i].t = 0; skillMode = null; }
function renderSkillBar(){
  var bar = document.getElementById('skillBar');
  if (!bar) return;
  if (bar.children.length !== SKILLS.length){
    bar.innerHTML = '';
    for (var i = 0; i < SKILLS.length; i++){
      (function(sk){
        var b = document.createElement('button');
        b.className = 'btn';
        b.id = 'sk_' + sk.key;
        b.style.cssText = 'padding:5px 9px;border-radius:9px;font-size:13px;font-weight:700;'
          + 'border:1px solid rgba(255,180,90,.45);background:rgba(70,45,20,.9);color:#ffd08a;';
        b.title = sk.name + '：' + sk.desc;
        b.addEventListener('click', function(ev){ ev.stopPropagation(); onSkillBtn(sk.key); });
        bar.appendChild(b);
      })(SKILLS[i]);
    }
  }
  for (var k = 0; k < SKILLS.length; k++){
    var el = document.getElementById('sk_' + SKILLS[k].key);
    if (!el) continue;
    var sk2 = SKILLS[k];
    el.textContent = sk2.icon + (sk2.t > 0 ? Math.ceil(sk2.t) + 's' : '');
    el.style.opacity = (sk2.t > 0) ? '.45' : '1';
    el.style.outline = (skillMode === sk2.key) ? '2px solid #ffd76a' : 'none';
  }
}
function onSkillBtn(key){
  if (!running || paused) return;
  var sk = skillByKey(key);
  if (!sk || sk.t > 0) return;
  if (sk.need !== 'none'){
    skillMode = (skillMode === key) ? null : key;
    showTip(skillMode ? (sk.desc) : '已取消选择');
    renderSkillBar();
    return;
  }
  releaseSkill(key, null);
}
function releaseSkill(key, target){
  var sk = skillByKey(key);
  if (!sk || sk.t > 0) return false;
  if (key === 'freeze'){
    for (var i = 0; i < enemies.length; i++){
      var e = enemies[i];
      e.slowF = 0.08; e.slowT = 3.2;
      addFloat(e.x, e.y - e.r, '冻结', '#8ff0ff');
    }
    burst(W / 2, H / 2, '#8ff0ff', 40); shakeT = 0.35;
    SFX.freeze(); showBanner('全屏冻结！');
  } else if (key === 'mark'){
    if (!target) return false;
    target.markT = 5.0;
    addRing(target.x, target.y, '#ffd76a', CELL * 0.9, 0.6);
    addFloat(target.x, target.y - target.r - 8, '已标记 · 集火 5 秒', '#ffd76a');
    SFX.upgrade(); showTip('已标记该敌人：所有塔优先打它');
  } else if (key === 'overload'){
    if (!target) return false;
    target.overT = 5.0; target.stunT = 0;
    addRing(cx(target.c), cy(target.r), '#ffd76a', CELL * 0.8, 0.6);
    addFloat(cx(target.c), cy(target.r) - CELL * 0.5, '过载 · 攻速×2.5 伤害×1.5', '#ffd76a');
    SFX.upgrade(); showTip('过载中：5 秒后该塔会眩晕 3 秒');
  } else if (key === 'repair'){
    hp = Math.min(MAXHP, hp + 3);
    for (var j = 0; j < towers.length; j++) towers[j].stunT = 0;
    addFloat(W / 2, H * 0.45, '基地维修 +3 ｜ 全塔解除眩晕', '#7cf5c0');
    SFX.upgrade(); showTip('紧急维修完成');
  }
  sk.t = sk.cd;
  skillMode = null;
  renderSkillBar(); updateHud();
  return true;
}
/* 选择模式下点战场：找最近的敌人 / 对应的塔 */
function pickEnemyAt(px, py, maxPx){
  var best = null, bd = (maxPx || 46) * (maxPx || 46);
  for (var i = 0; i < enemies.length; i++){
    var e = enemies[i];
    if (e.hp <= 0) continue;
    var dx = e.x - px, dy = e.y - py, d2 = dx * dx + dy * dy;
    if (d2 <= bd + e.r * e.r){ bd = d2; best = e; }
  }
  return best;
}""", '技能系统')

# ③ 主循环：推进技能状态
# 用 skillTick(dt) 代替旧 SKILL.cd 计时与单个按钮文字刷新；丢失这处调用会让冷却不转、过载/眩晕/标记永不过期。
rep("  if (SKILL.cd > 0){ SKILL.cd -= dt; var sb = document.getElementById('skillBtn'); if (sb) sb.textContent = SKILL.cd > 0 ? ('❄️ ' + Math.ceil(SKILL.cd) + 's') : '❄️ 冰冻'; }",
    "  skillTick(dt);          /* v8.5：技能冷却 / 过载 / 眩晕 / 标记计时 */", '主循环技能推进')

# ④ 开局重置
# 将两个开局的重置行中旧 SKILL.cd=0 改为 skillResetAll()（重置四条计时与 skillMode）；cnt=2 要求恰好两处旧行，
# 漏改会使某模式带入旧技能状态，错改超两次则说明其它路径被意外污染。
rep("  comboCount = 0; comboT = 0; SKILL.cd = 0; coinFly = []; shakeT = 0;",
    "  comboCount = 0; comboT = 0; skillResetAll(); coinFly = []; shakeT = 0;", '开局重置技能', cnt=2)

# ⑤ 技能按钮绑定（旧的单个按钮 → 技能栏）
# 删除旧 skillBtn 的整段监听，换为 renderSkillBar() 一次初始化；新按钮各自监听由释放逻辑生成。必整块命中，否则旧逻辑和新栏并存。
rep("""  on('skillBtn', function(){
    if (!running || paused || SKILL.cd > 0) return;
    SKILL.cd = SKILL.max;
    for (var i = 0; i < enemies.length; i++){
      var e = enemies[i];
      e.slowF = 0.08; e.slowT = 3.2;
      addFloat(e.x, e.y - e.r, '冻结', '#8ff0ff');
    }
    burst(W/2, H/2, '#8ff0ff', 40);
    shakeT = 0.35;
    SFX.freeze();
    showBanner('全屏冻结！');
  });""",
"""  renderSkillBar();          /* v8.5：技能栏（4 个主动技能，各自冷却） */""", '技能按钮绑定')

# ⑥ 战场点击：优先处理技能的目标选择
# 在画布 pointerdown 计算格子前插目标模式：mark 找 52px 内最近存活敌人，overload 找对应格塔；未点到有提示并直接 return。
# 成功时 releaseSkill 并继续 return，避免点目标同时触发建塔/选塔；须与原事件开头完全匹配，否则交互可能同时消费两次。
rep("""cv.addEventListener('pointerdown', function(ev){
  if (!running) return;
  var rect = cv.getBoundingClientRect();
  var px = ev.clientX - rect.left, py = ev.clientY - rect.top;
  var c = Math.floor((px - OX) / CELL), r = Math.floor((py - OY) / CELL);""",
"""cv.addEventListener('pointerdown', function(ev){
  if (!running) return;
  var rect = cv.getBoundingClientRect();
  var px = ev.clientX - rect.left, py = ev.clientY - rect.top;
  /* v8.5：技能目标选择模式（点敌人 / 点塔），优先于建塔与查看 */
  if (skillMode === 'mark'){
    var tgt = pickEnemyAt(px, py, 52);
    if (tgt) releaseSkill('mark', tgt);
    else showTip('没点到敌人 —— 再点一次它，或点技能按钮取消');
    return;
  }
  if (skillMode === 'overload'){
    var c0 = Math.floor((px - OX) / CELL), r0 = Math.floor((py - OY) / CELL);
    var t0 = towerAt(c0, r0);
    if (t0) releaseSkill('overload', t0);
    else showTip('没点到塔 —— 点一座已建好的塔，或点技能按钮取消');
    return;
  }
  var c = Math.floor((px - OX) / CELL), r = Math.floor((py - OY) / CELL);""", '战场点击技能目标')

# ⑦ 索敌：被标记的敌人优先（狙击的高价值优先保留在第一顺位）
# 在原 prog 计算后给 markT>0 的怪加 1e12 权重，保持高价值分支不变，因此只在正常评分生效且与原排序精度兼容；
# 若插错别的循环，可能把仅标记的优先级施加到塔或丢失狙击的高价值优先。
rep("""      var prog = (e.done || 0) * 1e6 - e.hp;
      if (def.highValue && (e.heal || e.aura || e.boss)){""",
"""      var prog = (e.done || 0) * 1e6 - e.hp;
      if (e.markT > 0) prog += 1e12;      /* v8.5：被「标记」的敌人绝对优先（所有塔集火） */
      if (def.highValue && (e.heal || e.aura || e.boss)){""", '标记优先索敌')

# ⑧ 过载 / 眩晕 对塔数值的影响
# 在精通乘区后：overT>0 时 twD×1.5、twS×2.5；stunT>0 时返回 rate:1e9 使塔无法按正常射速开火。
# 过载结束的 3 秒眩晕由 skillTick 写入、维修可清，两者依赖塔对象上的字段；不能改动无关塔的永久射速/伤害。
rep("""  if (sp === 'dmg')       twD *= 1.40;      /* 精通「强化弹头」：伤害 +40% */
  else if (sp === 'rate') twS *= 1.35;      /* 精通「超载循环」：攻速 +35% */""",
"""  if (sp === 'dmg')       twD *= 1.40;      /* 精通「强化弹头」：伤害 +40% */
  else if (sp === 'rate') twS *= 1.35;      /* 精通「超载循环」：攻速 +35% */
  /* v8.5 主动技能：过载（攻速×2.5、伤害×1.5）/ 眩晕（完全停火） */
  if (t.overT > 0){ twD *= 1.5; twS *= 2.5; }
  if (t.stunT > 0){ return { dmg: d.dmg * lvMul * resoK * BUFFS.dmg * elK * twD, range: d.range, rate: 1e9 }; }""", '过载与眩晕')

# ⑨ HUD 刷新技能栏
# 在 updateHud 取 wxBox 前调用 renderSkillBar 同步冷却/选中态；离开这处每帧刷新，按钮会停在旧秒数/旧高亮。
rep("""  var _wxEl = document.getElementById('wxBox');""",
"""  renderSkillBar();          /* v8.5：技能栏冷却/选择态同步 */
  var _wxEl = document.getElementById('wxBox');""", 'HUD 刷技能栏')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.5 主动技能补丁完成 ---')
