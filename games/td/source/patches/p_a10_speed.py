#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.3 无尽模式倍率：1/2/5/10/100x（子步推进保证判定不失真）
# 目标路径来自第一个命令行参数，缺省为旧手机端单文件 game.html；这里不改当前 src/ 或构建产物。
# 工作方式：把主循环“世界更新”抽成 stepSim(d) 并按时长拆子步，speedSteps 决定子步数；每处 sub 都要求
# 旧片段唯一命中，全部成功才 UTF-8 写回。速度档位只在普通 1/2 与无尽多档之间切换，并在开局重置。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 在当前内存 HTML 中替换唯一旧片段，失败不落盘，成功无返回值。
    # old/new 为完整匹配文本，tag 为日志标签；全局 s 被更新。命中数不是 1 即 exit(1)，
    # 防止普通循环与无尽循环重复替换、改错 BOSS 调用或漏改倍速重置点。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 倍速档位 + 子步推进：把主循环的"世界更新"抽成 stepSim(d)，高倍速用多个子步跑
# 这是最大的一块：保留原刷新、奖励、反击与结算顺序，只把每步时长交给步进器，并在中断条件下停止后续子步。
# 子步避免高倍速下敌人一帧越过射程、塔来不及开火；若把原循环与抽出的 stepSim 改出分叉，两套玩法会不一致。
sub("""  if (running && !paused && !menuPause){
    gameT += dt;
    if (waveActive){
      if (curGroup){
        spawnTimer -= dt;
        if (spawnTimer <= 0){
          spawnEnemy(curGroup.type);
          curGroup.n--;
          spawnTimer = curGroup.gap * (0.88 + Math.random() * 0.28);
          if (curGroup.n <= 0){ curGroup = null; spawnTimer = spawnQueue.length ? 1.8 : 0; }
        }
      } else if (spawnQueue.length){
        curGroup = spawnQueue.shift();
        spawnTimer = 0.5;
      } else if (enemies.length === 0){
        waveActive = false; waveBreak = 2.2;
        var bonus = 22 + Math.min(70, wave * 5); gold += bonus;   // 后期收入封顶，避免钱多到无脑堆塔
        addFloat(W / 2, H * 0.45, '+' + bonus + ' 波次奖励', '#ffd76a');
        updateHud();
        if (!endless && wave >= WAVES_TOTAL){ levelClear(); return; }   // 无尽模式永不结算，继续下一波
        showBuffChoices(); return;
      }
    } else {
      waveBreak -= dt;
      if (waveBreak <= 0){ wave++; startWave(); }
    }
    updateEnemies(dt);
    updateBossSkills(dt);            // BOSS 三技能（普通波自动空转）
    flushPendingSpawn();             // 安全点：把召唤的步兵真正放进战场
    if (running) updateTowers(dt);
    updateHud();
  }""",
"""  if (running && !paused && !menuPause){
    var simSteps = speedSteps();          // 高倍速拆成多个子步，避免「一帧跨过塔的射程」
    var simSub = dt / simSteps;
    for (var si = 0; si < simSteps; si++){
      gameT += simSub;
      stepSim(simSub);
      if (!running || paused || menuPause) break;   // 波次结算 / 防线失守等中断
    }
    updateHud();
  }""", '主循环改子步推进')

# ② 新增 stepSim / speedSteps（放在 frame 之前）
# 只接在旧版 speedMul 声明处，插入档位表与辅助函数；100x 用 20 个子步，单步仍放大约 5 倍时间。
# 每个子步都执行完整更新，故怪物移动、BOSS 和塔开火按相同时间尺度推进；不可只乘一次 dt 代替。
sub("""var speedMul = 1;             // 倍速：1 = 正常，2 = 2 倍速（#speedBtn 切换）""",
"""var speedMul = 1;             // 倍速档位：#speedBtn 切换（普通关卡 1/2，无尽模式 1/2/5/10/100）
/* 倍速档位表：无尽模式后期怪海太磨人，给到 5/10/100 倍快进 */
var SPEED_LIST_NORMAL = [1, 2];
var SPEED_LIST_ENDLESS = [1, 2, 5, 10, 100];
function speedSteps(){
  if (speedMul <= 2) return Math.max(1, Math.round(speedMul));
  if (speedMul <= 5) return 5;
  if (speedMul <= 10) return 10;
  return 20;                    // 100x：20 个子步 × 5 倍，保证塔照常开火、怪不会瞬移穿过射程
}
function updateSpeedBtn(){
  var sb = document.getElementById('speedBtn');
  if (sb) sb.textContent = '⏩ ' + speedMul + 'x';
}
/* 一「子步」的世界更新：波次生成 + 敌人 + BOSS 技能 + 塔开火 */
function stepSim(d){
  if (waveActive){
    if (curGroup){
      spawnTimer -= d;
      if (spawnTimer <= 0){
        spawnEnemy(curGroup.type);
        curGroup.n--;
        spawnTimer = curGroup.gap * (0.88 + Math.random() * 0.28);
        if (curGroup.n <= 0){ curGroup = null; spawnTimer = spawnQueue.length ? 1.8 : 0; }
      }
    } else if (spawnQueue.length){
      curGroup = spawnQueue.shift();
      spawnTimer = 0.5;
    } else if (enemies.length === 0){
      waveActive = false; waveBreak = 2.2;
      var bonus = 22 + Math.min(70, wave * 5); gold += bonus;   // 后期收入封顶，避免钱多到无脑堆塔
      addFloat(W / 2, H * 0.45, '+' + bonus + ' 波次奖励', '#ffd76a');
      if (!endless && wave >= WAVES_TOTAL){ levelClear(); return; }   // 无尽模式永不结算
      showBuffChoices(); return;
    }
  } else {
    waveBreak -= d;
    if (waveBreak <= 0){ wave++; startWave(); }
  }
  updateEnemies(d);
  updateBossSkills(d);            // BOSS 三技能（普通波自动空转）
  flushPendingSpawn();            // 安全点：把召唤的步兵真正放进战场
  if (running) updateTowers(d);
}""", 'speedSteps + stepSim')

# ③ 按钮循环档位（无尽模式多档）
# 普通关只循环 [1,2]，无尽循环 [1,2,5,10,100]；indexOf 找不到旧值时从 0 开始，避免卡在非法档。
# last=0 的复位不能删：跨倍速若仍用旧帧间隔会跳时间；按钮显示委托 updateSpeedBtn 保持同步。
sub("""  on('speedBtn', function(){
    speedMul = (speedMul === 2) ? 1 : 2;
    var sb = document.getElementById('speedBtn');
    if (sb) sb.textContent = (speedMul === 2) ? '⏩ 2x' : '⏩ 1x';
    last = 0;                                  // 清掉上一帧时间戳，避免切换瞬间 dt 跳变
    showTip(speedMul === 2 ? '⏩ 2 倍速' : '⏩ 1 倍速');
    SFX.click();
  });""",
"""  on('speedBtn', function(){
    var list = endless ? SPEED_LIST_ENDLESS : SPEED_LIST_NORMAL;
    var idx = list.indexOf(speedMul);
    if (idx < 0) idx = 0;
    speedMul = list[(idx + 1) % list.length];
    updateSpeedBtn();
    last = 0;                                  // 清掉上一帧时间戳，避免切换瞬间 dt 跳变
    showTip(speedMul >= 5 ? ('⏩ ' + speedMul + ' 倍速（无尽快进）') : ('⏩ ' + speedMul + ' 倍速'));
    SFX.click();
  });""", '按钮循环档位')

# ④ 进关卡/退出时把倍速重置回 1x（避免带着 100x 进普通关卡）
# 必须在 startLevel 内重置并刷新按钮；否则退出无尽后会把 100x 带入普通关，影响难度和结算节奏。
sub("""  hideSel();
  document.getElementById('lvName').textContent = LEVELS[i].name;""",
"""  hideSel();
  speedMul = 1; updateSpeedBtn();      // 每次开新关卡回到 1x
  document.getElementById('lvName').textContent = LEVELS[i].name;""", 'startLevel 重置倍速')

# ⑤ 进入无尽模式时把档位提示出来
# 只匹配一处 “endless = true;” 并紧随初始化；从 1x 起步，避免继承上一场的倍速档。
sub("""  endless = true;""",
"""  endless = true;
  speedMul = 1; updateSpeedBtn();      // 无尽模式从 1x 起步，点按钮可切 2/5/10/100x""", '无尽模式倍速提示')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_a10_speed 完成')
