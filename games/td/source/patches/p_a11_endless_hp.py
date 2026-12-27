#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.4 无尽模式：基地血量随波次成长 + 每波回血（治「怪压着家打」一波掏空）
# 目标来源：第一个命令行参数，否则为写死的旧安卓单文件 game.html；本脚本是历史修订，不调用当前版本。
# 以 UTF-8 读入后，sub 要求在内存文本中恰好匹配一次，全部替换成功才覆盖写回目标。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.4 无尽模式补丁——给无尽模式的基地加「随波次提升血量上限 + 每波回血」，解决后期怪群压家一波打空 20 点血的问题。
# 改了什么（2 次 sub()，每次旧片段须恰好命中 1 次）：
#   ① 在清波奖励（waveActive=false; waveBreak=2.2; 金币奖励；飘字）之后追加 if (endless){...}：
#      capHP = 20 + Math.floor(wave / 5) * 5，封顶 60；上限只升不降（if capHP > MAXHP 才赋值）；若 hp < MAXHP 则 hp = min(MAXHP, hp + 2) 并飘「基地修复 +2」；
#   ② 关卡开局赋值序列前插入 MAXHP = 20，保证普通关 / 新一轮开局不会残留无尽模式升高后的上限（20 是基地初始上限，60 是无尽上限，+5 每 5 波、+2 每波治疗）。
# 怎么使用（历史留档）：python3 p_a11_endless_hp.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前版本源码已重构到 src/，本脚本不对当前 checkout 生效。
# 依赖：Python 3 标准库 io / sys；纯字符串替换，不执行 JS。
# 风险与副作用：sub 命中≠1 时打印并 exit(1) 且尚未写回；两处都成功后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
#   第一处锚点包含清波奖励整段，第二处只改开局赋值行；两处要一起生效，只改一半会出现上限升高但普通关被继承的问题。
# 改版注意：20 / 60 / 5 / 2 是无尽回血曲线参数，调整时考虑与普通关 BASE 血量及关卡难度测试的关系；改当前版本请编辑 src/ 源文件后重建。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 替换一处唯一片段，tag 仅用于日志，无返回值。
    # old/new 是整段旧文与新文；命中不唯一时打印并 exit(1)，不写回。否则更新全局 s。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 无尽模式：波次结束提升血上限并回血（普通关卡不受影响）
# 将回血插在清波奖励之后，只在 endless 为真时运行：每 5 波提高上限 5，封顶 60，每清一波回 2，
# 上限提升与回血分别判断，避免当前 hp 已满时仍刷修复飘字。普通关不进入该分支。
# 超大锚点用于锁定波次收束处，不能误把这段逻辑放进开局、每帧或失守分支。
sub("""      waveActive = false; waveBreak = 2.2;
      var bonus = 22 + Math.min(70, wave * 5); gold += bonus;   // 后期收入封顶，避免钱多到无脑堆塔
      addFloat(W / 2, H * 0.45, '+' + bonus + ' 波次奖励', '#ffd76a');""",
"""      waveActive = false; waveBreak = 2.2;
      var bonus = 22 + Math.min(70, wave * 5); gold += bonus;   // 后期收入封顶，避免钱多到无脑堆塔
      addFloat(W / 2, H * 0.45, '+' + bonus + ' 波次奖励', '#ffd76a');
      /* 无尽模式：基地血量随波次成长（每 5 波 +5，上限 60）并每波回 2 血
         —— 否则后期怪海一起压到终点，一波就能把 20 血掏空 */
      if (endless){
        var capHP = 20 + Math.floor(wave / 5) * 5;
        if (capHP > 60) capHP = 60;
        if (capHP > MAXHP) MAXHP = capHP;
        if (hp < MAXHP){
          hp = Math.min(MAXHP, hp + 2);
          addFloat(W / 2, H * 0.52, '基地修复 +2（上限 ' + MAXHP + '）', '#7cf5c0');
        }
      }""", '无尽基地血量成长')

# ② 开新关卡/普通关卡一律把血上限复位（避免带着 60 上限进普通关）
# 在给 hp 赋值前先把 MAXHP 重置成 20；只改这个开局赋值序列，否则主界面显示或普通关血条会沿用无尽上限。
sub("""  gold = LEVELS[i].gold; hp = MAXHP; wave = 1; kills = 0; built = 0;""",
    """  MAXHP = 20; hp = MAXHP; gold = LEVELS[i].gold; wave = 1; kills = 0; built = 0;""", 'MAXHP 复位')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_a11_endless_hp 完成')
