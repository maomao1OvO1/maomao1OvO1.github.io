# -*- coding: utf-8 -*-
# v8.18 收口：信息栏的默认值判定抽成函数 + 兼容测试桩（无 setAttribute 的极简 DOM）
# 留档补充：p 是启动工作目录下的旧版 game.html；UTF-8 整读 s，rep 的 assert 要求每个旧片段恰好 cnt 次命中后改内存，末尾写回。
# 这是对 v8.18d 的小修订：不删功能，只替换默认值表达式、给 setAttribute/classList 加 try/catch，兼容极简 DOM。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.18 收口修订（v8.18d 之后）——把「某一行是否处于默认值」的判定抽成 sideDefOf，并让属性侧栏在缺少 setAttribute/classList 的极简测试 DOM 下不报错。
# 改了什么（5 次 rep()，每次要求旧片段恰好命中 1 次）：
#   ① 在 sideIsDefault 前新增 sideDefOf(row)：row.d === undefined 时按乘法区默认值 1，否则用显式 row.d（含 0）；sideIsDefault 保留原判定（def === 0 用 v === 0，否则 |v-1|<1e-9）；
#   ② SIDE_MAIN 渲染行改用 sideIsDefault(v, sideDefOf(r))，替代原来 r.d || r.d === 0 ? r.d : 1 的绕口表达式；
#   ③ SIDE_EXTRA 的跳过条件同样改用 sideDefOf(r2)；
#   ④ 展开属性写入由 win.setAttribute('data-open', ...) 改为 try { win.dataset.open = ... } catch (e) {}（真实 DOM 里 dataset.open 会同步到 data-open 属性，极简桩缺 dataset 时静默跳过）；
#   ⑤ 角标类切换 ch.classList[...]('dim') 外面包 try/catch。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v818e.py（脚本读写相对路径 p='game.html'）；不接收参数。当前 src/ 多文件版本不适用，不要在当前 checkout 重放。
# 依赖：Python 3 标准库 io；纯字符串替换，不执行 JS。
# 风险与副作用：rep() 断言命中次数后改内存，全部成功才 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）；assert 失败不写回。
# 改版注意：1e-9 是浮点比较容差（区分「几乎等于 1」与「真的不是 1」）；默认值判定错会把有效加成置灰或隐藏，DOM 兼容保护只为测试桩降级。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 用 new 替换全局 s 中的 old，label 定位，cnt 为硬性次数，无返回值；assert 失败不写回。
    # 改动是“哪些值算默认”的判定和 DOM 兼容保护，若命中错，就可能把有效加成置灰或让极简测试桩抛错。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

rep('''function sideIsDefault(v, def){ return def === 0 ? (v === 0) : (Math.abs(v - 1) < 1e-9); }''',
'''/* 某一行是不是「没吃到加成」的默认值（乘区默认 1、加法区默认 0）—— 用来决定是否置灰/隐藏 */
function sideDefOf(row){ return (row.d === undefined) ? 1 : row.d; }
function sideIsDefault(v, def){ return (def === 0) ? (v === 0) : (Math.abs(v - 1) < 1e-9); }''',
    '默认值判定抽函数')
# sideDefOf(row) 返回该行默认值：无 d 按乘法默认 1，否则用显式 d（含 0）；下面两处改用此函数，替代原靠 || 的易错表达式。

rep('''    h += sideRow(r.n, sideFmt(v, r.f), sideIsDefault(v, r.d || r.d === 0 ? r.d : 1) ? 'dim' : '');''',
    '''    h += sideRow(r.n, sideFmt(v, r.f), sideIsDefault(v, sideDefOf(r)) ? 'dim' : '');''',
    'SIDE_MAIN 默认值写法')

rep('''    if (v2 === undefined || sideIsDefault(v2, r2.d || r2.d === 0 ? r2.d : 1)) continue;   /* 没吃到就不列，保持干净 */''',
    '''    if (v2 === undefined || sideIsDefault(v2, sideDefOf(r2))) continue;   /* 没吃到就不列，保持干净 */''',
    'SIDE_EXTRA 默认值写法')
# 测试桩未必实现 setAttribute/classList：将展开属性写入改为 try{win.dataset.open=...}catch{}，真实 DOM 仍同步 data-open；
# 后续给角标类切换也加 try/catch。它们是兼容降级，不改浏览器主路径数值逻辑。

# 测试桩兼容：极简 DOM 没有 setAttribute / classList 也未必齐全
rep('''  win.setAttribute('data-open', sideOpen ? '1' : '0');''',
    '''  try { win.dataset.open = sideOpen ? '1' : '0'; } catch (e) {}      /* dataset 在真实 DOM 里会同步 data-open 属性 */''',
    'setAttribute 改 dataset')

rep('''    ch.innerHTML = chipDefs[c].txt + badge;
    ch.classList[chipDefs[c].n > 0 ? 'remove' : 'add']('dim');''',
    '''    ch.innerHTML = chipDefs[c].txt + badge;
    try { ch.classList[chipDefs[c].n > 0 ? 'remove' : 'add']('dim'); } catch (e) {}''',
    'classList 保护')

io.open(p,'w',encoding='utf-8').write(s)
print('v8.18e 收口完成')
