#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.9 无尽模式中途存档/续玩 + 玩法说明详细化
# 目标由第一个参数指定，否则为写死的旧手机端 game.html；v5.9 的中途存档只操作这份旧单文件，不是当前工具。
# 读入 s 后由 sub 逐段要求唯一命中，全部在内存成功后末尾写回；保存的是运行目标页面里的 localStorage 数据。
# 注意本文件自标“阶段一”：确有读取存档函数与两处取快照的插入，但这里未见其展示/续玩绑定，详见汇报而不改逻辑。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.9 无尽模式中途存档/续玩（自标「阶段一」）；头部提到的「玩法说明详细化」在本文件的替换内容中并未出现，实际改的只有无尽存档与暂停面板的保存退出入口。
# 改了什么（共 6 次 sub()，每次旧片段必须恰好命中 1 次）：
#   ① 在 function startEndless(){ 之前插入存档核心：ENDLESS_SAVE_KEY = 'td_endless_save'；
#      saveEndless(silent)：仅当 endless && running 时，把每座塔的 { c, r, e, lv, paid: t.paid || 0 } 与 wave / gold / hp / maxhp / kills / built / buffs: BUFFS / best: 0 / t: Date.now() 以 { v: 1, ... } JSON 写入 localStorage，
#        !silent 时提示「💾 进度已保存（第 N 波）」；localStorage 异常被 try/catch 静默吞掉；
#      loadEndlessSave()：读 td_endless_save 并 JSON.parse，无内容或无 wave 返回 null，解析异常返回 null；clearEndlessSave()：removeItem 该键（本文件中没有调用点）；
#      resumeEndless()：先 load，再 startEndless() 开局，然后覆盖 wave/gold/MAXHP/hp（夹到 MAXHP）/kills/built；若 sv.buffs && sv.buffs.el 则恢复 BUFFS；清空 towers 与 grid，按存档逐塔校验元素存在、非路径格 isPath、不重复格后重建塔对象（fresh:0、paid 回退 def.cost），
#        调用 recalcResonance()；清空 enemies / spawnQueue / curGroup / beams / floats / parts，waveActive=false、waveBreak=1.2；刷新 #wave 文本、updateHud()、updateWaveInfo()，飘横幅「继续无尽 · 第 N 波」，调用 startWave() 从该波开头重新开始，返回 true；
#   ② 在无尽回血注释之前插入 if (endless) saveEndless(true);（无尽模式每波清场后自动静默存档，保存的是回血前的快照）；
#   ③ 暂停面板在 #setBtn2 前插入默认 display:none 的 #endSaveBtn「💾 保存并退出」；打开暂停面板时按 endless 显示 block / none；在 on('resumeBtn', resumeGame) 之后绑定 #endSaveBtn：非 endless 直接 return，否则 saveEndless(false) → running=false; paused=false; endless=false; showLevels()；
#   ④ 两处只读取快照的「占位」改动：在 eb2.id = 'endlessBtn'; 之后加 var svNow = loadEndlessSave();、在 var eb2 = document.createElement('button'); 之后加 var _sv = loadEndlessSave(); —— 后续代码没有使用 svNow / _sv，也没有据此改按钮文案（所以「继续无尽（第 N 波）」的展示与 resumeEndless 的 UI 入口在本文件中尚未接上）。
# 怎么使用（历史留档）：python3 p_j_save.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标 HTML 需已包含 p_a4（endless / startEndless / startLevel）、p_a11（无尽回血注释锚点）、p_a2（updateWaveInfo）、p_a5（setBtn2 / pauseOv）、p_a9（t.paid）、p_a_towers（isPath 等全局）等前序补丁。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；7 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）；游戏运行时存档只写到玩家浏览器 localStorage（键 td_endless_save）。
# 改版注意：存档结构不含敌人、刷怪队列和当前波进行态（也没有读取 v 字段做版本迁移），resumeEndless 会从该波开头重新 startWave()；它清空 beams/floats/parts 但未清 rings 等后续补丁新增特效池，阅读时留意；
#   「阶段一」遗留的 svNow/_sv 与 clearEndlessSave 目前都没有实际使用，后续接续功能时再补 UI 绑定与清档调用。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 替换内存 HTML 中唯一的一处片段，tag 是日志辨识；无返回值。
    # old/new 为整段旧文与新文；不唯一时 exit(1) 不写回，命中后更新全局 s。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 存档核心（放在 startEndless 之前）
# 新增 saveEndless/loadEndlessSave/clearEndlessSave/resumeEndless。saveEndless 只在 endless && running 时
# 收塔坐标/元素/等级/实付、波次/血量/金币/击杀/增益等 JSON 存入 td_endless_save，空值异常被吞掉；
# 读档检查 wave，续玩重建塔前跳过非法/路径/重复格，再重建共鸣和 HUD。这个整块必须连同调用点成组命中。
# 注意存档中没有敌人/刷怪队列/当前波进行态，恢复后从该波开头继续；只理解此处行为，不顺手重写。
sub("""function startEndless(){""",
"""/* ===== v5.9 无尽模式中途存档：每波结束自动存一次，也可手动「保存并退出」 ===== */
var ENDLESS_SAVE_KEY = 'td_endless_save';
function saveEndless(silent){
  if (!endless || !running) return;
  try {
    var list = [];
    for (var i = 0; i < towers.length; i++){
      var t = towers[i];
      list.push({ c:t.c, r:t.r, e:t.elem, lv:t.lv, paid:t.paid || 0 });
    }
    localStorage.setItem(ENDLESS_SAVE_KEY, JSON.stringify({
      v: 1, wave: wave, gold: gold, hp: hp, maxhp: MAXHP, kills: kills, built: built,
      towers: list, buffs: BUFFS, best: 0, t: Date.now()
    }));
    if (!silent) showTip('💾 进度已保存（第 ' + wave + ' 波）');
  } catch (e) {}
}
function loadEndlessSave(){
  try {
    var raw = localStorage.getItem(ENDLESS_SAVE_KEY);
    if (!raw) return null;
    var d = JSON.parse(raw);
    if (!d || !d.wave) return null;
    return d;
  } catch (e) { return null; }
}
function clearEndlessSave(){ try { localStorage.removeItem(ENDLESS_SAVE_KEY); } catch (e) {} }
/* 从存档续玩：重建塔、金币、血量、强化 */
function resumeEndless(){
  var sv = loadEndlessSave();
  if (!sv) return false;
  startEndless();
  wave = sv.wave || 1;
  gold = sv.gold || 0;
  MAXHP = sv.maxhp || 20;
  hp = Math.min(sv.hp || MAXHP, MAXHP);
  kills = sv.kills || 0; built = sv.built || 0;
  if (sv.buffs && sv.buffs.el){ BUFFS = sv.buffs; }
  towers = []; grid = {};
  var list = sv.towers || [];
  for (var i = 0; i < list.length; i++){
    var d = list[i], def = ELEMS[d.e];
    if (!def || isPath(d.c, d.r) || grid[d.c + ',' + d.r]) continue;
    var t = { c:d.c, r:d.r, elem:d.e, lv:d.lv || 1, exp:0, cd:0, ang:-Math.PI/2, res:null,
              buildT:0, flash:0, fresh:0, paid:d.paid || def.cost };
    towers.push(t); grid[d.c + ',' + d.r] = t;
  }
  recalcResonance();
  enemies = []; spawnQueue = []; curGroup = null; beams = []; floats = []; parts = [];
  waveActive = false; waveBreak = 1.2;
  document.getElementById('wave').textContent = wave;
  updateHud(); updateWaveInfo();
  showBanner('继续无尽 · 第 ' + wave + ' 波');
  startWave();
  return true;
}
function startEndless(){""", '存档核心')

# ② 每波结束自动存档（无尽模式）
# 在旧的无尽回血注释前插静默保存：只有 endless 模式的清波路径执行；保存的是回血前的快照，故不能误插到开局或失守处。
sub("""      /* 无尽模式：基地血量随波次成长（每 5 波 +5，上限 60）并每波回 2 血""",
"""      if (endless) saveEndless(true);   // 无尽模式：每波结束自动存档（静默）
      /* 无尽模式：基地血量随波次成长（每 5 波 +5，上限 60）并每波回 2 血""", '自动存档')

# ③ 暂停面板加「保存并退出」（仅无尽显示）
# 三个锚点分别加隐藏按钮、暂停展示时按 endless 显示、绑定点击：先保存再退出到选关；缺一按钮就无法触发。
sub("""  <button class="btn" id="setBtn2" style="margin-top:6px;padding:11px 32px;font-size:15px;background:rgba(40,60,100,.85)">⚙ 设置</button>
</div>""",
"""  <button class="btn" id="endSaveBtn" style="margin-top:6px;padding:11px 32px;font-size:15px;background:rgba(30,80,60,.9);display:none;">💾 保存并退出</button>
  <button class="btn" id="setBtn2" style="margin-top:6px;padding:11px 32px;font-size:15px;background:rgba(40,60,100,.85)">⚙ 设置</button>
</div>""", '暂停页保存按钮')
sub("""  document.getElementById('pauseOv').classList.remove('hidden');
  hideSel();""",
"""  document.getElementById('pauseOv').classList.remove('hidden');
  var esb = document.getElementById('endSaveBtn');
  if (esb) esb.style.display = endless ? 'block' : 'none';
  hideSel();""", '暂停页显示保存按钮')
sub("""  on('resumeBtn', resumeGame);""",
"""  on('resumeBtn', resumeGame);
  on('endSaveBtn', function(){
    if (!endless) return;
    saveEndless(false);
    running = false; paused = false; endless = false;
    showLevels();
  });""", '保存并退出绑定')

# ④ 无尽入口显示「继续无尽（第 N 波）」
# 这两处仅取负载到 svNow/_sv，未改后续按钮标签；本阶段没有把快照用进界面，历史补丁的拼接边界需如实注明。
sub("""    eb2.id = 'endlessBtn';""",
"""    eb2.id = 'endlessBtn';
    var svNow = loadEndlessSave();""", '读取存档')
sub("""  var eb2 = document.createElement('button');""",
"""  var eb2 = document.createElement('button');
  var _sv = loadEndlessSave();""", '提前读档')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_j_save 完成（阶段一）')
