# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.6 阶段 A-1 历史补丁：只在技能系统新增 SKILL_UNLOCK（冰冻第1关、标记第3关、过载第6关、维修第10关）与
# skillUnlockLv/skillUnlockedAt/skillUnlocked。前者按关卡表返回解锁关，skillUnlockedAt 在无尽恒真、普通按 lvIndex+1 比较，
# skillUnlocked 取运行时 lvIndex；目标 p 是启动 cwd 下旧单文件 game.html，不是当前 src/。UTF-8 整读 s，rep 两次计数后写回。
# 第一处插表在 skillMode 之前；第二处 cnt=0 且新旧文本相同，是验证旧片段不存在而不产生改动的占位，实际提示在 p_v86b。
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
