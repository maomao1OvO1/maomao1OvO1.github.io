# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.8 历史补丁，p 是启动 cwd 下旧单文件 game.html；UTF-8 整读 s，rep 先 assert 每块恰好 cnt 次命中，
# 再改内存 s，全部通过才写回。文件名含 ENEMY_AFFIXES，注意与塔随机词条 AFFIX_POOL 区分：前者是敌人词缀，后者是塔词条。
# ① 在 AFFIX_POOL 前插六种词缀与 rollEnemyAffix(w)：按波次门槛/概率选一项或 null，概率后期上升并封顶0.30；
# ② spawnEnemy 对象加 aff（BOSS/spawnOnly 不抽）、hidden:false、stealthT:4.5；生成阶段只记词缀，实际行为由下列分支执行；
# ③ updateEnemies 在毒伤后按真实传入 dt 推进 stealth（显隐交替3/6秒）与 regen（每帧回复1.5%最大血量并封顶），
#    速度合成另加半血狂暴×1.6；两处分别处理计时/移动，不能误把概率表当效果或把 BOSS 纳入；
# ④ 索敌在距离判定前跳过 hidden，所有塔都不能锁定隐身敌；受击在壁垒兵减伤前追加 tough 的25%概率×0.4和 thorn 令攻击塔
#    stunT=0.35（只短暂卡顿，不扣塔或改永久数值）；死亡爆炸在 killEnemy 开头对1.2格内塔写 stunT 至少2秒并加特效；
# ⑤ 绘制在 enemySprite 前画词缀环/图标并 save/restore，hidden 时临时 globalAlpha=0.35、贴图后恢复为1，避免血条等继续透明。
# 所有效果必须是局部/运行时状态；锚点重复可能把效果错误施加到所有敌人、其它塔或静态贴图。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.8 敌人词缀补丁——部分敌人生成时随机带 1 个词缀（越后期越常见），共 6 种：狂暴 / 硬化 / 死亡爆炸 / 隐匿 / 反伤 / 自愈；行为与视觉都跟着变化。注意与塔的随机词条 AFFIX_POOL 区分：本文件的 ENEMY_AFFIXES 是敌人词缀。
# 改了什么（共 9 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 在 var AFFIX_POOL = [ 之前插入 ENEMY_AFFIXES 6 项（key/name/icon/color/minWave/chance/fx/tip）：rage 狂暴（minWave 6，chance 0.10，血量低于 50% 后移速 +60%）、tough 硬化（8，0.12，受击 25% 概率只吃 40% 伤害）、boom 死亡爆炸（9，0.12，死亡时原地爆炸、1.2 格内的塔被眩晕 2 秒）、
#      stealth 隐匿（11，0.10，周期性隐身 3 秒、隐身期间塔无法锁定）、thorn 反伤（13，0.10，被击中时反噬攻击塔使其短暂卡顿）、regen 自愈（15，0.09，每秒回复 1.5% 最大血量）；
#      rollEnemyAffix(w)：按数组顺序遍历，w < minWave 的跳过；ch = Math.min(0.30, a.chance + (w - a.minWave) * 0.004)（每多 1 波概率 +0.4 个百分点、封顶 30%）；Math.random() < ch 时立刻返回该项目（所以最多一个词缀，顺序靠前者优先），全部未中返回 null；
#   ② spawnEnemy 对象追加 aff: (d.boss || d.spawnOnly) ? null : rollEnemyAffix(wave)（BOSS 与分裂幼体不抽词缀）、hidden: false、stealthT: 4.5；
#   ③ updateEnemies：在毒伤结算行（`if (e.dotT > 0){ … }`）之后，若 e.aff：stealth → stealthT -= dt，<= 0 时 hidden = !hidden，并按新状态设 stealthT = hidden ? 3.0 : 6.0（首次 4.5 秒后隐身 3 秒、显形 6 秒循环）；regen → e.hp = Math.min(e.maxhp, e.hp + e.maxhp * 0.015 * dt)；
#   ④ 速度合成：`var spdF = e.auraF || 1;` 之后加 `if (e.aff && e.aff.key === 'rage' && e.hp < e.maxhp * 0.5) spdF *= 1.6;`；
#   ⑤ 索敌：`var e = enemies[j];` 之后、距离判定前加 `if (e.hidden) continue;`（隐身期间所有塔都不能锁定它）；
#   ⑥ hitEnemy 在壁垒兵注释之前加：tough 且 Math.random() < 0.25 → dmg *= 0.4；thorn 且 t.stunT !== undefined && t.stunT <= 0 → t.stunT = 0.35（给攻击塔 0.35 秒短暂卡顿，不叠加、不覆盖更长眩晕）；
#   ⑦ killEnemy 开头（瘟疫套装注释之前）加 boom：br = CELL * 1.2；遍历 towers，若塔中心到死亡点距离平方 <= br²，则 bt.stunT = Math.max(bt.stunT || 0, 2.0) 并计数；随后 addRing(e.x, e.y, '#ffb04a', br, 0.55)、burst(e.x, e.y, '#ffb04a', 18)、有塔被晕时飘「N 座塔被眩晕」、shakeT = Math.max(shakeT, 0.2)；
#   ⑧ 绘制：在 `var _tex = enemySprite(e.color, e.r, e.hitFlash > 0);` 之前，若 e.aff 用 save/restore 画外圈光环（半径 e.r + 5.5、线宽 2、颜色 aff.color，隐身时光环透明度 0.3 否则 0.85）与头顶图标（字号 max(11, round(e.r * 1.05))px bold、fillText(aff.icon, e.x, e.y - e.r - 7)）；随后 `if (e.hidden) ctx.globalAlpha = 0.35;` 让球体贴图半透明；
#   ⑨ 在 `if (e.immuneSlow){` 之前加 `if (e.hidden) ctx.globalAlpha = 1;` 还原透明度（隐身只影响球体，之后画的血条等保持不透明）。
# 怎么使用（历史留档）：在旧单文件游戏所在地目录运行 python3 p_v88.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_v86b（killEnemy 的瘟疫套装注释行）、p_v81（hitEnemy 的壁垒兵注释行）、p_a3 / p_a_towers（速度合成 spdF 行、索敌循环行）、p_v80a（spawnEnemy 的 steal 字段行位置）、p_q_perf（enemySprite 调用行）等前序补丁。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；9 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。词缀只在运行时每个敌人对象上（aff 是 ENEMY_AFFIXES 里的对象引用），不写存档，每局生成时重新抽取。
# 改版注意：隐身只让索敌跳过该敌人，溅射/链式/毒等既有逻辑不受影响（所以 tips 建议用溅射/链式盲打）；rollEnemyAffix 用的是调用时的全局 wave（BOSS 在波次里召唤的怪也用当前波数）；新增词缀字段时要同时在 updateEnemies / hitEnemy / killEnemy / 绘制四处对应位置补上。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 替换全局 s 中恰好 cnt 次的 old 为 new，label 仅日志，无返回值；assert 失败不落盘。
    # 词缀字段/生成/计时/索敌/受击/死亡/绘制多处联动，唯一命中可防止加成误加到 BOSS/幼体或其它逻辑。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 敌人词缀定义
rep("var AFFIX_POOL = [",
"""/* ===== v8.8 敌人词缀 =====
   毛毛发的方案里「敌人必须有变化，不能一套阵容到底」那一条。
   部分敌人生成时会随机带 1 个词缀（越到后期越常见），行为和应对方式都要跟着变，
   而不是单纯加血 —— 逼玩家调整塔种与站位。 */
var ENEMY_AFFIXES = [
  { key:'rage',    name:'狂暴', icon:'💢', color:'#ff5a2a', minWave:6,  chance:0.10,
    fx:'血量低于 50% 后移速 +60%', tip:'留减速塔，或提前集火点掉' },
  { key:'tough',   name:'硬化', icon:'🛡', color:'#c8a24a', minWave:8,  chance:0.12,
    fx:'受击时有 25% 概率只吃 40% 伤害', tip:'用多段/持续伤害磨，别赌单发爆发' },
  { key:'boom',    name:'死亡爆炸', icon:'💥', color:'#ffb04a', minWave:9, chance:0.12,
    fx:'死亡时原地爆炸，1.2 格内的塔被眩晕 2 秒', tip:'别把主力塔堆在它的必经之路上' },
  { key:'stealth', name:'隐匿', icon:'👻', color:'#9fd0ff', minWave:11, chance:0.10,
    fx:'周期性隐身 3 秒，隐身期间塔无法锁定它', tip:'用溅射/链式盲打，或等它现身再集火' },
  { key:'thorn',   name:'反伤', icon:'🌵', color:'#7cf5c0', minWave:13, chance:0.10,
    fx:'被击中时反噬攻击塔（该塔短暂卡顿）', tip:'别用单发高伤硬砸，分散火力' },
  { key:'regen',   name:'自愈', icon:'♻️', color:'#4fe060', minWave:15, chance:0.09,
    fx:'每秒回复 1.5% 最大血量', tip:'需要爆发或毒伤压制，拖久了打不死' }
];
function rollEnemyAffix(w){
  for (var i = 0; i < ENEMY_AFFIXES.length; i++){
    var a = ENEMY_AFFIXES[i];
    if (w < a.minWave) continue;
    var ch = Math.min(0.30, a.chance + (w - a.minWave) * 0.004);   /* 越后期越常见（封顶 30%） */
    if (Math.random() < ch) return a;
  }
  return null;
}
var AFFIX_POOL = [""", '词缀定义')

# ② 生成敌人时附加词缀
rep("    steal: !!d.steal, stealT: d.steal ? 2.0 : 0, stolen: 0,          // v8.0 盗金贼：偷金计时 + 已偷走的钱（击杀归还）",
"""    steal: !!d.steal, stealT: d.steal ? 2.0 : 0, stolen: 0,          // v8.0 盗金贼：偷金计时 + 已偷走的钱（击杀归还）
    /* —— v8.8 敌人词缀（BOSS 与分裂幼体不参与，避免叠加过复杂）—— */
    aff: (d.boss || d.spawnOnly) ? null : rollEnemyAffix(wave),
    hidden: false, stealthT: 4.5,                                     // 隐匿：计时切换可见性""", '生成时附加词缀')

# ③ updateEnemies：狂暴提速 / 隐匿切换 / 自愈
rep("""    if (e.dotT > 0){ e.dotT -= dt; e.hp -= e.dotD * dt; if (e.hp <= 0){ killEnemy(e, i); continue; } }""",
"""    if (e.dotT > 0){ e.dotT -= dt; e.hp -= e.dotD * dt; if (e.hp <= 0){ killEnemy(e, i); continue; } }
    /* —— v8.8 词缀：隐匿（周期性隐身）/ 自愈（每秒回血）—— */
    if (e.aff){
      if (e.aff.key === 'stealth'){
        e.stealthT -= dt;
        if (e.stealthT <= 0){ e.hidden = !e.hidden; e.stealthT = e.hidden ? 3.0 : 6.0; }
      } else if (e.aff.key === 'regen'){
        e.hp = Math.min(e.maxhp, e.hp + e.maxhp * 0.015 * dt);
      }
    }""", '词缀状态推进')
rep("""    var spdF = e.auraF || 1;""",
"""    var spdF = e.auraF || 1;
    if (e.aff && e.aff.key === 'rage' && e.hp < e.maxhp * 0.5) spdF *= 1.6;   /* v8.8 狂暴：半血后提速 */""", '狂暴提速')

# ④ 索敌跳过隐身敌人
rep("""      var e = enemies[j];
      if (towerDist(t, e) > st.range) continue;""",
"""      var e = enemies[j];
      if (e.hidden) continue;                       /* v8.8 隐匿词缀：隐身期间无法被锁定 */
      if (towerDist(t, e) > st.range) continue;""", '索敌跳过隐身')

# ⑤ hitEnemy：硬化减伤 / 反伤
rep("""  /* —— v8.1 壁垒兵：单次伤害超过其血量 25% 时减免 65%（专治「露头就秒」）—— */""",
"""  /* —— v8.8 词缀：硬化（概率减伤）/ 反伤（反噬攻击塔）—— */
  if (e.aff && e.aff.key === 'tough' && Math.random() < 0.25) dmg *= 0.4;
  if (e.aff && e.aff.key === 'thorn' && t.stunT !== undefined && t.stunT <= 0){
    t.stunT = 0.35;                               /* 反噬：该塔短暂卡顿（不是永久，避免体验过差） */
  }
  /* —— v8.1 壁垒兵：单次伤害超过其血量 25% 时减免 65%（专治「露头就秒」）—— */""", '硬化与反伤')

# ⑥ killEnemy：死亡爆炸眩晕附近的塔
rep("""function killEnemy(e, idx){
  /* v8.6 瘟疫套装：中毒而死的敌人，把毒传播给 1.5 格内的其他敌人 */""",
"""function killEnemy(e, idx){
  /* v8.8 词缀「死亡爆炸」：原地炸开，1.2 格内的塔被眩晕 2 秒 */
  if (e.aff && e.aff.key === 'boom'){
    var br = CELL * 1.2, n2 = 0;
    for (var bi = 0; bi < towers.length; bi++){
      var bt = towers[bi];
      var bdx = cx(bt.c) - e.x, bdy = cy(bt.r) - e.y;
      if (bdx * bdx + bdy * bdy <= br * br){ bt.stunT = Math.max(bt.stunT || 0, 2.0); n2++; }
    }
    addRing(e.x, e.y, '#ffb04a', br, 0.55);
    burst(e.x, e.y, '#ffb04a', 18);
    if (n2) addFloat(e.x, e.y - e.r - 16, n2 + ' 座塔被眩晕', '#ffb04a');
    shakeT = Math.max(shakeT, 0.2);
  }
  /* v8.6 瘟疫套装：中毒而死的敌人，把毒传播给 1.5 格内的其他敌人 */""", '死亡爆炸')

# ⑦ 绘制：词缀光环 + 头顶图标 + 隐身半透明
rep("""    var _tex = enemySprite(e.color, e.r, e.hitFlash > 0);""",
"""    /* v8.8 词缀视觉：外圈彩色光环 + 头顶图标；隐身时整体半透明 */
    if (e.aff){
      ctx.save();
      ctx.globalAlpha = e.hidden ? 0.3 : 0.85;
      ctx.strokeStyle = e.aff.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 5.5, 0, 6.3); ctx.stroke();
      ctx.font = 'bold ' + Math.max(11, Math.round(e.r * 1.05)) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.fillStyle = e.aff.color;
      ctx.fillText(e.aff.icon, e.x, e.y - e.r - 7);
      ctx.restore();
    }
    if (e.hidden) ctx.globalAlpha = 0.35;
    var _tex = enemySprite(e.color, e.r, e.hitFlash > 0);""", '词缀视觉')
rep("""    if (e.immuneSlow){
      ctx.strokeStyle = 'rgba(180,140,255,.9)'; ctx.lineWidth = 2.2;""",
"""    if (e.hidden) ctx.globalAlpha = 1;              /* v8.8：还原透明度（隐身只影响球体） */
    if (e.immuneSlow){
      ctx.strokeStyle = 'rgba(180,140,255,.9)'; ctx.lineWidth = 2.2;""", '还原透明度')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.8 敌人词缀补丁完成 ---')
