# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.6 阶段 A-1 历史补丁：只在技能系统新增 SKILL_UNLOCK（冰冻第1关、标记第3关、过载第6关、维修第10关）与
# skillUnlockLv/skillUnlockedAt/skillUnlocked。前者按关卡表返回解锁关，skillUnlockedAt 在无尽恒真、普通按 lvIndex+1 比较，
# skillUnlocked 取运行时 lvIndex；目标 p 是启动 cwd 下旧单文件 game.html，不是当前 src/。UTF-8 整读 s，rep 两次计数后写回。
# 第一处插表在 skillMode 之前；第二处 cnt=0 且新旧文本相同，是验证旧片段不存在而不产生改动的占位，实际提示在 p_v86b。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.6 阶段 A-1——技能按关卡逐个解锁（毛毛要求「每关增加一个，到后期才全部有」）。
# 改了什么（2 次 rep()）：
#   ① cnt=1：在 var skillMode 之前插入 SKILL_UNLOCK = { freeze:1, mark:3, overload:6, repair:10 }（键是技能 key，值是首次可用的关卡序号，从 1 开始）、
#      skillUnlockLv(key)（查表，未登记默认返回 1）、skillUnlockedAt(key, levelIdx)（endless 时恒 true；否则 levelIdx + 1 >= 解锁关）与
#      skillUnlocked(key)（用运行时全局 lvIndex | 0 作为当前关卡下标）；
#   ② cnt=0：old 与 new 完全相同，只断言这段「未解锁提示」旧代码尚不存在，不会真的插入任何内容；真正把 if (!skillUnlocked(key)) 提示插进技能施放逻辑的是 p_v86b.py。
# 怎么使用（历史留档）：python3 p_v86.py（从旧单文件游戏所在目录运行，脚本读取当前工作目录下 game.html，即相对路径 p='game.html'）；不接收命令行参数。
#   当前仓库源码在 src/ 多文件，game.html 是构建产物；不要在当前 checkout 运行。
# 依赖：Python 3 标准库 io；纯字符串替换，不执行 JS。
# 风险与副作用：rep(old, new, label, cnt=1) 先断言旧片段出现次数严格等于 cnt 再 replace；任一失败会抛 AssertionError 且未写回；
#   两处都通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：技能解锁关卡表、endless 恒真规则与当前版本的技能/关卡系统耦合；不要把 cnt=0 的占位误改成 cnt=1 或删掉。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 用 new 替换全局 s 中匹配 cnt 次的 old，label 仅日志，无返回值；计数不满足即 assert 失败且未写回。
    # 本文件第二处期望 cnt=0，不能把它误读为成功新增了一段未解锁提示。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ========== A. 技能按关卡逐个解锁 + 用法说明 ==========
rep("""var skillMode = null;                       /* 正在等待选目标：'mark' | 'overload' | null */""",
"""/* 技能解锁进度：第几关开始有这个技能（毛毛要求「每关增加一个，到后期才全部有」）
   无尽模式视为「后期」→ 4 个技能全开 */
var SKILL_UNLOCK = { freeze:1, mark:3, overload:6, repair:10 };
function skillUnlockLv(key){ return SKILL_UNLOCK[key] || 1; }
function skillUnlockedAt(key, levelIdx){
  if (endless) return true;
  return (levelIdx + 1) >= skillUnlockLv(key);
}
function skillUnlocked(key){ return skillUnlockedAt(key, lvIndex | 0); }
var skillMode = null;                       /* 正在等待选目标：'mark' | 'overload' | null */""", '技能解锁表')

rep("""    if (!sk || sk.t > 0) return;
  if (sk.need !== 'none'){""",
"""    if (!sk || sk.t > 0) return;
  if (!skillUnlocked(key)){ showTip(sk.icon + ' ' + sk.name + ' 还没解锁：第 ' + skillUnlockLv(key) + ' 关开始可用'); return; }
  if (sk.need !== 'none'){""", '未解锁提示', cnt=0)
io.open(p,'w',encoding='utf-8').write(s)
print('阶段 A-1 完成')
