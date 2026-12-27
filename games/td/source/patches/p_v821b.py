# -*- coding: utf-8 -*-
# v8.21 补：给第 9 座塔（机枪）配 4 张专属强化卡，保持「每座塔都有专属卡」的一致性
# 留档补充：p 是启动 cwd 下的旧单文件 game.html；UTF-8 读 s，用正则找到 t_mortar_4 整条结束位置，然后在它之后
# 插入机枪专精四卡（common×2/rare×1/epic×1），末尾写回原 HTML。注意此处不是全篇唯一次数校验，而是 re.search 找首处。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.21 补丁——给第 9 座塔「机枪塔（gatling）」补 4 张专属强化卡，维持「每座塔都有专属卡」的设计一致性。
# 改了什么：在 t_mortar_4（迫击炮第 4 张专属卡）对象之后的同一卡池数组内插入 4 张卡：
#   t_gatling_1 枪管散热（common，rate +12%）、t_gatling_2 穿甲弹链（common，dmg +15%）、t_gatling_3 精密校枪（rare，range +18%）、
#   t_gatling_4 金属风暴（epic，dmg +40%，注释写「高频低伤，专治单次减伤」）。四张卡的 elKey 都是 'gatling'，apply 只通过 twAdd(塔型, 属性, 增量) 改该塔专精数值。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v821b.py（脚本读写相对路径 p='game.html'）；不接收参数。当前仓库源码在 src/ 多文件，不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / re；纯字符串替换，不执行 JS。
# 正则逐段说明：r"\{ id:'t_mortar_4',[\s\S]*?\} \}," 中，\{ 是字面左花括号；id:'t_mortar_4', 锁定迫击炮第 4 张卡的对象开头；
#   [\s\S]*? 非贪婪地匹配任意字符（包括换行，因为普通 . 默认不匹配换行）；\} \}, 匹配对象结尾的「} }」（内层 } 结束卡对象、外层 } 结束数组）。
#   re.search 只取第一次命中，m.end() 位于这张卡之后、数组结束符之前，所以新卡与原卡处在同一个数组里。
# 风险与副作用：只断言 re.search 找到（assert m），不校验全篇出现次数；若旧文件没有 t_mortar_4 或其对象格式变了会中止、未写回。
#   成功后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：插入依赖旧版卡池的字段结构（id/elKey/rar/name/desc/apply）与 twAdd 签名；现在要加卡请改 src/ 源文件并同步图鉴/测试。
import io, re
p='game.html'; s=io.open(p,encoding='utf-8').read()
# 匹配从 t_mortar_4 的 id 到第一个 "} }," 结束的对象片段；assert m 只确认找到一处，旧版无该卡或结构变化就中止。
# 保留旧卡，不重写；插入的四张 apply 只通过 twAdd 改机枪专精 rate/dmg/range，不直接改塔数组、血量或全局数值。
m = re.search(r"\{ id:'t_mortar_4',[\s\S]*?\} \},", s)
assert m, '找不到 t_mortar_4'
NEW = '''
  /* ===== v8.21 机枪塔（第 9 座）专属卡 4 张：common×2 / rare×1 / epic×1 ===== */
  { id:'t_gatling_1', elKey:'gatling', rar:'common', name:'枪管散热',
    desc:'🔫 机枪塔攻速 +12%', apply:function(){ twAdd('gatling','rate',0.12); } },
  { id:'t_gatling_2', elKey:'gatling', rar:'common', name:'穿甲弹链',
    desc:'🔫 机枪塔伤害 +15%', apply:function(){ twAdd('gatling','dmg',0.15); } },
  { id:'t_gatling_3', elKey:'gatling', rar:'rare', name:'精密校枪',
    desc:'🔫 机枪塔射程 +18%', apply:function(){ twAdd('gatling','range',0.18); } },
  { id:'t_gatling_4', elKey:'gatling', rar:'epic', name:'金属风暴',
    desc:'🔫 机枪塔伤害 +40%（高频低伤，专治单次减伤）', apply:function(){ twAdd('gatling','dmg',0.40); } },'''
s = s[:m.end()] + NEW + s[m.end():]
io.open(p,'w',encoding='utf-8').write(s)
print('OK 机枪塔专属卡 4 张已加入')
