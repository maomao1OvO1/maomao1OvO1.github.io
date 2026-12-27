#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.4 出生护盾：怪刚出生 2.2 秒内受伤大减 —— 治「被压在出生点打」
# 目标来源：第一个命令行参数或默认写死的旧手机端单文件 game.html；本脚本仅作为旧版文本补丁折页留档。
# 流程：UTF-8 读入，sub 以整段旧文唯一匹配为条件修改全局 s；中途失败不写回，全部生效后一次覆盖。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.4 出生护盾——新出生的怪刚落地一段时间内受到的伤害大减，解决「被压在出生点打」的问题；末尾顺带把连杀提示字号缩小一点，减少对右侧塔位遮挡。
# 改了什么（5 次 sub()，每次要求旧片段恰好命中 1 次）：
#   ① spawnEnemy 对象追加 shieldT: d.boss ? 1.2 : 2.2（普通怪 2.2 秒、BOSS 1.2 秒，BOSS 更短以免过肉）；
#   ② updateEnemies 在 hitFlash 递减之后按 dt 递减 shieldT 并夹到 0（跟随实际子步 dt，高倍速不会拉长/缩短护盾）；
#   ③ hitEnemy 在伤害乘区（dmg = st.dmg * armor * breakMul * comboMul * 暴击）之后追加 if (e.shieldT > 0) dmg *= 0.25，即护盾期间只造成 25% 伤害（减伤 75%）；
#   ④ draw 在 v5.5 新怪造型标记注释之前插入青色脉冲护罩环（仅当 e.shieldT > 0；透明度 0.35 + 0.35*|sin(gameT*7)|、半径 e.r + 4 + sin(gameT*9)*1.3、线宽 2.2）；
#   ⑤ 连杀提示主字号系数由 W*0.058 改为 W*0.050（档位放大与弹入缩放照旧）。
# 怎么使用（历史留档）：python3 p_e_shield.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；纯字符串替换，不执行 JS。
#   注意 ④ 的锚点是 p_c_mobs（v5.5 新怪绘制注释）写入的字符串，因此历史重放顺序必须在 p_c_mobs 之后，单独对一份没有 v5.5 新怪标记的旧 HTML 运行会因命中 0 次而中止。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；5 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查、文本模式写出）。
# 改版注意：出生护盾只在 hitEnemy 的基础伤害里乘 0.25，持续毒伤等其它扣血路径不一定经过这里，不能把它当通用无敌；1.2 / 2.2 秒与 0.25 倍率是配套数值，改一个要同步测试。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 替换内存 HTML 的一处精确片段，无返回值；old/new 是旧文与新文，tag 是日志标签。
    # 必须恰好命中一次，否则打印后 exit(1)，防止护盾字段/递减/伤害乘区错接或重复应用。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 敌人出生带护盾计时（BOSS 短一些，避免太肉）
# 在生成敌人时把倒计时写入 shieldT：普通怪 2.2 秒、BOSS 1.2 秒。锚点使用完整对象尾部，保证只改生成对象。
sub("    slowT: 0, slowF: 1, dotT: 0, dotD: 0, hitFlash: 0, dir: 0, spawnT: 0.36, walk: Math.random()*6.28,",
    "    slowT: 0, slowF: 1, dotT: 0, dotD: 0, hitFlash: 0, dir: 0, spawnT: 0.36, walk: Math.random()*6.28,\n"
    "    shieldT: d.boss ? 1.2 : 2.2,   // 出生护盾：刚落地时受伤仅 25%，逼它走出起点区（治「被压在出生点打」）", '出生护盾字段')

# ② 护盾计时递减
# 与现有受伤闪白计时同处按 dt 递减并夹到 0；必须随实际 sim dt 走，高倍速子步下才不会延长/缩短护盾。
sub("    if (e.hitFlash > 0) e.hitFlash -= dt;",
    "    if (e.hitFlash > 0) e.hitFlash -= dt;\n"
    "    if (e.shieldT > 0){ e.shieldT -= dt; if (e.shieldT < 0) e.shieldT = 0; }", '护盾计时')

# ③ 护盾期间减伤 75%
# 在基础伤害、护甲/破甲、连杀与暴击乘区之后追加 0.25 倍率：护盾存在时只造成四分之一伤害；
# 持续毒伤等其它扣血路径不一定走这里，不能把出生护盾当作通用无敌。
sub("  var dmg = st.dmg * armor * breakMul * comboMul * (crit ? 2.5 : 1);",
    "  var dmg = st.dmg * armor * breakMul * comboMul * (crit ? 2.5 : 1);\n"
    "  if (e.shieldT > 0) dmg *= 0.25;             // 出生护盾：减伤 75%", '护盾减伤')

# ④ 护罩视觉（画在新怪标记之前，任何怪通用）
# 依赖 v5.5 新怪造型的既有注释锚点；护罩只在 shieldT > 0 画青色环，不写敌人属性，不能误改其后的绘制标记。
sub("""    /* —— v5.5 新怪专属造型标记（沿用渐变球体+描边，不引入任何图片资源）—— */""",
"""    if (e.shieldT > 0){                            // 出生护罩：青色脉冲环
      ctx.strokeStyle = 'rgba(150,240,255,' + (0.35 + 0.35 * Math.abs(Math.sin(gameT * 7))) + ')';
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 4 + Math.sin(gameT * 9) * 1.3, 0, 6.3); ctx.stroke();
    }
    /* —— v5.5 新怪专属造型标记（沿用渐变球体+描边，不引入任何图片资源）—— */""", '护罩绘制')

# ⑤ 连杀字号收一点，减少对右侧塔位的遮挡
# 只把主字号系数从 W*0.058 缩到 W*0.050；保留后面按档位放大与弹入缩放，不改变连杀逻辑或文字。
sub("  var fz = W * 0.058 * (1 + tier * 0.05) * sc;",
    "  var fz = W * 0.050 * (1 + tier * 0.05) * sc;   // 字号收一点，少遮右侧塔位", '连杀字号')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_e_shield 完成')
