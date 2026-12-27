# -*- coding: utf-8 -*-
"""p_b_roles.py —— 《共鸣之塔》补丁 B：炮塔角色标签 UI（建塔面板 + 图鉴炮塔页）

用法：python3 patches/p_b_roles.py [target.html]
默认目标：../game.html（相对本脚本）

作用：
  ① 建塔面板 buildCard()：名称行下方、数值行上方插入「角色标签行」（全内联样式，不动 <style>）
     —— 左侧角色徽标（半透明色块 + 1px 描边），右侧「对单 ★★★★☆　对群 ★★☆☆☆」；
  ② 图鉴书页 bookTowerCard()：插入一行「角色：单体 · 对单 ★★★★☆ · 对群 ★☆☆☆☆」；
  ③ 新增只读辅助函数（roleTagOf / starTxtOf / roleRowHTML / roleBookLineHTML 等），
     不修改 ELEMS 任何既有条目与数值。

字段约定（由另一路写入，本补丁只读；**字段可能暂时不存在，一律兜底**）：
  d.role      角色中文（'单体'|'溅射'|'持续'|'链式'|'控场'|'光环'|'点杀'|'范围'）
  d.soloStar  1..5 对单强度星级
  d.groupStar 1..5 对群强度星级
  缺失 / 非数字 / 越界 → 显示「—」，绝不出现 undefined。

规则：
  * 每处「整段精确匹配」替换，匹配数 != 1 时打印标签并 sys.exit(1)，**不写回**；
  * 幂等：已含 ROLES_PATCH_V1 标记则直接跳过（exit 0）；
  * 纯 ES5（var / function），不含 let/const/箭头函数/模板字符串。
"""
# 留档补充：源码用第一个参数，否则按“本脚本目录/../game.html”定位目标并转绝对路径；只读已有 ELEMS，
# 缺字段时显示破折号。执行链：读入 src → 检查 ROLES_PATCH_V1 标记 → 三处 rep 逐段改内存 →
# 全部通过后把旧目标复制为 .pre_roles.bak → UTF-8 覆盖目标。标记来自下面的辅助函数字符串，防重复注入。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：B 路补丁——炮塔角色标签 UI：在建塔面板卡片与图鉴炮塔页展示「角色徽标 + 对单/对群星级」，数据来自 ELEMS 的 role / soloStar / groupStar（由 p_a_towers 一路写入，本补丁只读）。
# 改了什么（3 次 rep()，每次 old 必须全文恰好命中 1 次）：
#   ① 在 function buildCard(k){ 之前插入 HELPERS（以 ROLES_PATCH_V1 注释为标记）：ROLE_DASH='—'、ROLE_COLORS 角色→颜色表、roleTagOf / roleColorOf / roleBgOf /
#      starValOf / starTxtOf / roleRowHTML / roleBookLineHTML 等只读辅助函数（均为旧页面收到的 JS 源码，本 Python 文件不会执行它们）；
#   ② buildCard：在名称/造价行之后、数值行 statLine(k, 1) 之前插入 roleRowHTML(k)（徽标 + 「对单 ☆☆☆☆☆　对群 ☆☆☆☆☆」，样式全内联、单行不撑高）；
#   ③ bookTowerCard：在数值行 line2 之后、特效行之前插入 roleBookLineHTML(k)（「角色：… · 对单 … · 对群 …」）。
# 关键规则与兜底（在 HELPERS 的 JS 里）：roleTagOf 只接受字符串，先用正则 /^[\s\u3000]+|[\s\u3000]+$/g 去掉首尾半角空白与全角空格（U+3000），空串或缺失返回 '—'，超过 4 个字符截断到 4 字（双列卡片窄，防换行）；
#   roleBgOf 把 #rrggbb 拆成 r,g,b 生成 16% 透明度的 rgba 底色，非法色值回退 rgba(120,160,220,.18)；starValOf 只接受 number 且 isFinite，四舍五入后必须在 1..5，否则返回 -1；
#   starTxtOf 对 -1 显示「—」，对 1..5 输出 5 个 span（前 n 个实心 ★ 用 onColor，其余空心 ☆ 用暗灰蓝）；roleRowHTML 对单用 #ffd76a、对群用 #8fe4ff。
# 怎么使用（历史留档）：python3 patches/p_b_roles.py [旧版 html 副本]；不传参数时 TARGET = 脚本目录/../game.html 的绝对路径。
#   当前仓库源码在 src/ 多文件，单文件 game.html 是生成物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / os / shutil / sys；纯字符串替换（HELPERS 是 raw 字符串 r"""..."""，里面的 \u2605 等转义按字面写入 JS，由浏览器 JS 解释）。
# 风险与副作用：启动即 io.open(TARGET) 读取（未做存在性判断，目标不存在会抛 FileNotFoundError）；已含 MARK='/* ==== ROLES_PATCH_V1' 则打印跳过并 exit(0)；
#   rep() 任一处非唯一即 exit(1) 且未写回；三处全部成功后才 shutil.copyfile(TARGET, BAK) 备份为 <目标>.pre_roles.bak 再覆盖写回 TARGET（同名旧备份会被覆盖）。
# 改版注意：字段约定 d.role / d.soloStar / d.groupStar 可能暂时不存在，缺字段 / 非数字 / 越界一律显示「—」，绝不出现 undefined；改角色名请同步 ROLE_COLORS（未知角色回落 #9fc4f0）。
import io
import os
import shutil
import sys

MARK = '/* ==== ROLES_PATCH_V1'

TARGET = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), '..', 'game.html')
TARGET = os.path.abspath(TARGET)
BAK = TARGET + '.pre_roles.bak'

src = io.open(TARGET, encoding='utf-8').read()

if MARK in src:
    print('跳过：%s 已包含 ROLES_PATCH_V1（幂等保护）' % os.path.basename(TARGET))
    sys.exit(0)

applied = []


def rep(tag, old, new):
    """整段精确替换；匹配数必须 == 1，否则报标签并退出（不写回任何文件）"""
    global src
    n = src.count(old)
    if n != 1:
        print('❌ 锚点不唯一：[%s] 匹配 %d 次（要求 1 次）——未写回任何文件' % (tag, n))
        sys.exit(1)
    src = src.replace(old, new, 1)
    applied.append(tag)


# ---------------------------------------------------------------- ① 辅助函数（只读，新增不删改）（只读，新增不删改）
# HELPERS 是旧页面最终收到的 JS 源码，不是本文件运行的函数；不能在这段三引号字符串里直接插注释。
# 其函数职责：roleTagOf 取并清理 role（最多四字，否则破折号），roleColorOf/roleBgOf 从角色选徽标色与底色，
# starValOf 只认有限数并取整到 1..5、其余为 -1，starTxtOf 生成五格星条 HTML，roleRowHTML 生建塔徽标行，
# roleBookLineHTML 生图鉴角色行。它们只做展示，不改 ELEMS/金币/面板数据；输入非法值一律显示兜底符。
HELPERS = r"""/* ==== ROLES_PATCH_V1 : 炮塔角色标签（建塔面板 + 图鉴共用；字段缺失一律兜底为「—」，绝不出现 undefined）==== */
/* 本段只新增只读辅助函数，不触碰 ELEMS 任何条目与数值（role/soloStar/groupStar 由另一路写入） */
var ROLE_DASH = '\u2014';                       /* 字段缺失占位符 */
var ROLE_COLORS = {                             /* 角色 → 徽标取色（未知角色回落 #9fc4f0） */
  '单体': '#ffd76a', '溅射': '#ff9a5a', '持续': '#7cf5c0', '链式': '#8fe4ff',
  '控场': '#b98cff', '光环': '#8ff0ff', '点杀': '#ff7a9a', '范围': '#ffc06a'
};
function roleTagOf(k){
  var d = ELEMS[k];
  var r = d ? d.role : null;
  if (typeof r !== 'string') return ROLE_DASH;
  r = r.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
  if (!r) return ROLE_DASH;
  return r.length > 4 ? r.substring(0, 4) : r;  /* 徽标最多 4 字：双列卡片窄，多了会换行 */
}
function roleColorOf(k){
  var c = ROLE_COLORS[roleTagOf(k)];
  return c || '#9fc4f0';
}
function roleBgOf(k){                           /* 由徽标色生成 16% 半透明底色 */
  var c = roleColorOf(k);
  if (c.charAt(0) === '#' && c.length === 7){
    return 'rgba(' + parseInt(c.substr(1, 2), 16) + ',' + parseInt(c.substr(3, 2), 16)
      + ',' + parseInt(c.substr(5, 2), 16) + ',0.16)';
  }
  return 'rgba(120,160,220,.18)';
}
function starValOf(v){                          /* 仅 1..5 的有限数字有效，其余返回 -1（→ 显示「—」） */
  if (typeof v !== 'number' || !isFinite(v)) return -1;
  v = Math.round(v);
  return (v < 1 || v > 5) ? -1 : v;
}
function starTxtOf(v, onColor){                 /* 5 格星级条：实心 ★ 用 onColor，空星 ☆ 用暗灰蓝 */
  var n = starValOf(v), i, h = '';
  if (n < 0) return '<span style="color:rgba(160,180,210,.35);">' + ROLE_DASH + '</span>';
  for (i = 0; i < 5; i++){
    h += '<span style="color:' + (i < n ? onColor : 'rgba(160,180,210,.35)') + ';">'
      + (i < n ? '\u2605' : '\u2606') + '</span>';
  }
  return h;
}
function roleRowHTML(k){                        /* 面板用：徽标 + 对单/对群星级，强制单行不撑高 */
  var d = ELEMS[k] || {};
  /* class="cr" 只是语义钩子；全部样式内联，不依赖 <style> 段（卡片网格/字号由主线调整） */
  return '<div class="cr" style="display:flex;align-items:center;gap:4px;margin-top:2px;font-size:10.5px;'
    + 'line-height:1.3;white-space:nowrap;overflow:hidden;">'
    + '<span style="flex:0 0 auto;font-size:10.5px;line-height:1.3;padding:0 5px;border-radius:6px;'
    + 'border:1px solid ' + roleColorOf(k) + ';background:' + roleBgOf(k) + ';color:' + roleColorOf(k) + ';">'
    + roleTagOf(k) + '</span>'
    + '<span style="font-size:10.5px;line-height:1.3;color:#9fc4f0;white-space:nowrap;overflow:hidden;">'
    + '对单 ' + starTxtOf(d.soloStar, '#ffd76a') + '\u3000对群 ' + starTxtOf(d.groupStar, '#8fe4ff')
    + '</span></div>';
}
function roleBookLineHTML(k){                   /* 图鉴用：与既有行同字号同配色的「角色」行 */
  var d = ELEMS[k] || {};
  return '<div style="font-size:12.5px;color:#9fc4f0;">角色：'
    + '<b style="color:' + roleColorOf(k) + ';">' + roleTagOf(k) + '</b>'
    + ' · 对单 ' + starTxtOf(d.soloStar, '#ffd76a')
    + ' · 对群 ' + starTxtOf(d.groupStar, '#8fe4ff') + '</div>';
}

"""
rep('js: 角色/星级只读辅助函数段', "function buildCard(k){\n  var d = ELEMS[k], cost = towerCost(k), dis = gold < cost;",
    HELPERS + "function buildCard(k){\n  var d = ELEMS[k], cost = towerCost(k), dis = gold < cost;")


# ---------------------------------------------------------------- ② 建塔面板：名称行 → 角色行 → 数值行
# 插在既有名称/造价行之后、数值行之前；保留旧列宽数据，仅多一行徽标与对单/对群星级。
OLD_CARD = ("    + '<span class=\"cp\">' + cost + ' 金</span></div>'\n"
            "    + '<div class=\"cs\">' + statLine(k, 1) + '</div>'")
NEW_CARD = ("    + '<span class=\"cp\">' + cost + ' 金</span></div>'\n"
            "    + roleRowHTML(k)\n"
            "    + '<div class=\"cs\">' + statLine(k, 1) + '</div>'")
rep('js: buildCard 插入角色标签行', OLD_CARD, NEW_CARD)


# ---------------------------------------------------------------- ③ 图鉴炮塔页：数值行下方插入角色行
# 仅让图鉴炮塔卡多一行角色信息，放在原数值行与特效行之间，既有卡片布局仍由原代码生成。
OLD_BOOK = ("    + '<div style=\"font-size:12.5px;color:#9fc4f0;\">' + line2 + '</div>'\n"
            "    + '<div style=\"font-size:12.5px;color:#7cf5c0;\">特效：' + d.fx + '</div>'")
NEW_BOOK = ("    + '<div style=\"font-size:12.5px;color:#9fc4f0;\">' + line2 + '</div>'\n"
            "    + roleBookLineHTML(k)\n"
            "    + '<div style=\"font-size:12.5px;color:#7cf5c0;\">特效：' + d.fx + '</div>'")
rep('js: bookTowerCard 插入角色行', OLD_BOOK, NEW_BOOK)


# ---------------------------------------------------------------- 写回（全部锚点通过后才落盘）
# 前两段替换会先在内存里生效；最后三处都唯一命中才走到复制备份与覆盖，不能在别处抢先写文件。
if os.path.exists(TARGET):
    shutil.copyfile(TARGET, BAK)
io.open(TARGET, 'w', encoding='utf-8').write(src)
print('✅ p_b_roles 完成：%s（替换 %d 处）' % (os.path.basename(TARGET), len(applied)))
for t in applied:
    print('   ·', t)
print('   备份：%s' % os.path.basename(BAK))
