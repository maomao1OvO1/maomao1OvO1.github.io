#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《共鸣之塔》补丁 p_a1.py  —— A1 路（射程预览 / 低画质开关 / 高刷动画修正）

覆盖三块：
  ① 射程圈预览：建塔面板→候选格中心、升级面板→该塔位置，画半透明填充+虚线描边+轻微脉冲的射程圈；
     建塔时另外 5 种塔的射程用细虚线叠出来，可直观比较 6 种塔射程差异；hideSel() 清空。
     层级：路径之后、塔与敌人之前（不遮挡塔/怪）。
  ② 低画质开关：新增 var LOWFX / function setLowFX(v) / function glow(color, blur)，
     draw()（含 drawTowerBody）里成对的 shadowColor+shadowBlur 全部改为 glow(颜色, 数字)。
  ③ 高刷新率动画过快修正：新增 var frameDt（frame() 每帧写真实 dt，初值 0.016 兜底），
     draw() 里塔的 buildT/flash、敌人的 spawnT 三处写死 0.016 改用 frameDt。

用法：
  python3 patches/p_a1.py                                   # 默认打正式文件（常量 GAME）
  TD_PATCH_TARGET=/path/to/work/a1.html python3 patches/p_a1.py   # 仅在副本上做验证时用

每处替换都要求「精确整段 + 全文唯一（count==1）」，不唯一/找不到就打印标签与匹配数并 exit(1)。
"""
# 历史留档补充：目标路径由 GAME 写死的旧安卓单文件路径提供，可用 TD_PATCH_TARGET 覆盖；
# 脚本只处理这一份 HTML，不是对当前 src/ 的构建工具。它先确认目标存在、按特征拒绝重复应用，
# 再在内存中依次替换，全部命中后才以 UTF-8 写回（默认换行转换，可能把 CRLF 归一化）。
# 下面的 OLD/NEW 是待写入旧版 HTML 的 JS 文本；本文件自身只做字符串替换，不会执行其中的 JS。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：A1 路补丁（《共鸣之塔》早期单文件版本；正文头部已列出三件事：射程预览、低画质开关、高刷动画修正）。
# 改了什么（按代码实际可见的全部替换归纳）：
#   ① GLOBALS：在 cy() 后插入全局开关 LOWFX、setLowFX(v)、glow(color, blur)、frameDt 与预览状态 pvOn/pvC/pvR/pvElem/pvTower/pvLastElem/pvT；
#   ② HIDESEL：hideSel() 末尾调用 pvClear()，关闭建塔/升级面板时收起射程圈；
#   ③ DRAW：draw() 里「基地」文字与「共鸣连线」之间插入射程圈绘制（主圈、建塔时候选 5 种塔的细虚线、候选格高亮、射程数字）；
#   ④ GLOWS：11 处成对的 ctx.shadowBlur/shadowColor 改成 glow(颜色, 半径)；
#   ⑤ FRAMEDT：塔 buildT/flash、敌人 spawnT 三处减去 0.016 改成减去 frameDt，并在 frame() 写入 frameDt = dt；
#   ⑤b PVT：主循环里在 shakeT 衰减后追加 pvT += dt；⑥ MENUS：包装 openBuild/openTower 登记预览目标，并给 #sel 绑定 pointerover/pointermove；
#   ⑦ BUILD：建塔成功分支里记住 pvLastElem（下一次建塔预览默认沿用该塔型）。
# 怎么使用（历史留档）：默认 GAME 是旧安卓手机上的单文件游戏路径；可用环境变量 TD_PATCH_TARGET 指向仓库外的一份旧版 HTML 副本做验证。
#   当前仓库源码已拆到 src/ 多文件，单文件 game.html 是 src/build.js 的生成物；不要对当前 checkout 运行本脚本，也不要靠它改生成物。
# 依赖：Python 3 标准库 io / os / sys；无第三方包、无网络；脚本只做字符串替换，替换文本里的 JS 仅作为文字写入，不会在本进程执行。
# 风险与副作用：整份 UTF-8 读入内存，全部锚点命中后才 open(TARGET, 'w') 覆盖目标（文本模式写出，CRLF 可能被归一化为 LF），没有自动备份；
#   若检测到 'function pvRing(' 或 'function glow(' 会认为已打过并以 exit(1) 退出。失败时均未写盘，不会留下半套改动。
# 改版注意：OLD/NEW 是旧版 JS 的逐字符快照，不要随当前 src/ 源码同步改写；如需把射程预览/低画质带到现版本，请修改 src/ 源文件后重建并跑测试。
import io
import os
import sys

# 默认目标 = 正式文件（主线直接跑就是打正式文件）
GAME = '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
TARGET = os.environ.get('TD_PATCH_TARGET', GAME)

# ---------------------------------------------------------------- ① 全局块
# 这只锚点挂在 cy() 末尾，是新增工具和预览状态的插入点；要求唯一，防止加到别的版本或重复声明。
GLOBALS_OLD = "function cy(r){ return OY + r * CELL + CELL/2; }\n"

GLOBALS_NEW = """function cy(r){ return OY + r * CELL + CELL/2; }

/* ================= 全局开关 / 工具（A1 路） ================= */
var LOWFX = false;                          // 低画质模式：关闭所有发光（shadowBlur），低端机提帧
function setLowFX(v){ LOWFX = !!v; }        // 设置面板只调这一个接口
function glow(color, blur){                 // 统一发光设置：低画质时 blur 归零（语义等价于不开发光）
  ctx.shadowColor = color;
  ctx.shadowBlur = LOWFX ? 0 : blur;
}
var frameDt = 0.016;   // 真实帧间隔（秒）：frame() 每帧写入；draw() 读取（测试台可能先调 draw，故给默认值）

/* —— 射程圈预览状态：建塔/升级面板打开时点亮，hideSel() 清空 —— */
var pvOn = false, pvC = -1, pvR = -1, pvElem = '', pvTower = null, pvLastElem = 'fire';
var pvT = 0;    // 预览专用计时：面板打开时战场冻结（gameT 不动），但射程圈仍要呼吸/流动
function pvAt(c, r, elem, tower){           // 预览目标：建塔=空格(c,r)，升级=已有塔
  pvOn = true; pvC = c; pvR = r; pvElem = elem || ''; pvTower = tower || null;
}
function pvClear(){ pvOn = false; pvC = -1; pvR = -1; pvElem = ''; pvTower = null; }
function pvRGBA(hex, a){                    // #rrggbb → rgba(...)：用于半透明填充
  var h = String(hex).replace('#', '');
  if (h.length === 3) h = h.charAt(0)+h.charAt(0)+h.charAt(1)+h.charAt(1)+h.charAt(2)+h.charAt(2);
  var n = parseInt(h, 16) || 0;
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}
function pvRangePx(elem, tower){            // 射程像素：与 statAt 口径一致（等级/共鸣/BUFFS.range）
  if (tower) return statAt(tower, tower.lv).range * CELL;
  return ELEMS[elem].range * (BUFFS.range || 1) * CELL;
}
function pvRing(x, y, rad, color, alpha, lw, fill){
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.3);
  if (fill){ ctx.fillStyle = pvRGBA(color, 0.13); ctx.fill(); }
  ctx.setLineDash([CELL * 0.20, CELL * 0.16]);
  ctx.lineDashOffset = -(pvT * CELL * 0.5) % (CELL * 0.36);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  ctx.stroke();
  ctx.restore();
}
"""

# ---------------------------------------------------------------- ② hideSel 清空预览
# 关闭选择面板时必须同时清掉预览状态，否则射程圈会残留到下一次打开面板。
HIDESEL_OLD = "function hideSel(){ sel.style.display = 'none'; menuPause = false; }"
HIDESEL_NEW = "function hideSel(){ sel.style.display = 'none'; menuPause = false; pvClear(); }"

# ---------------------------------------------------------------- ③ draw() 里插射程圈（路径后 / 塔前）
# 用“基地文字 + 共鸣连线”夹住绘制顺序；顺序错了会遮塔或盖住路径，旧版格式不同则宁可中止。
DRAW_OLD = """  ctx.fillText('基地', s1.x, s1.y + CELL*0.12);

  // 共鸣连线
"""

DRAW_NEW = """  ctx.fillText('基地', s1.x, s1.y + CELL*0.12);

  // 射程圈预览（画在路径之上、塔与敌人之下：既看得清范围，又不遮挡塔和怪）
  if (pvOn){
    var pvx = cx(pvC), pvy = cy(pvR);
    var pvPulse = 1 + Math.sin(pvT * 3.2) * 0.035;          // 轻微脉冲（pvT：面板打开时也继续呼吸）
    var pvMain = ELEMS[pvElem] ? pvElem : pvLastElem;
    if (!ELEMS[pvMain]) pvMain = 'fire';
    // 建塔时把其余 5 种塔的射程用细虚线叠出来 → 一眼比较射程差异（不填充，避免糊成一片）
    if (!pvTower){
      var pvKeys = ['fire','ice','thunder','poison','phys','support'];
      for (var pk = 0; pk < pvKeys.length; pk++){
        if (pvKeys[pk] === pvMain) continue;
        pvRing(pvx, pvy, pvRangePx(pvKeys[pk], null) * pvPulse, ELEMS[pvKeys[pk]].color, 0.30, 1.1, false);
      }
    }
    // 主射程圈：半透明填充 + 虚线描边
    var pvRad = pvRangePx(pvMain, pvTower) * pvPulse;
    pvRing(pvx, pvy, pvRad, ELEMS[pvMain].color, 1, 2.2, true);
    // 候选格/该塔所在格高亮
    ctx.save();
    ctx.strokeStyle = pvRGBA(ELEMS[pvMain].color, 0.85); ctx.lineWidth = 2;
    roundRect(OX + pvC * CELL + 2, OY + pvR * CELL + 2, CELL - 4, CELL - 4, CELL * 0.14);
    ctx.stroke();
    ctx.restore();
    // 射程数值（压不住屏幕时下压到格子附近）
    ctx.save();
    ctx.fillStyle = ELEMS[pvMain].color;
    ctx.font = 'bold ' + (CELL*0.26) + 'px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(ELEMS[pvMain].icon + ' 射程 ' + (pvRangePx(pvMain, pvTower) / CELL).toFixed(1) + ' 格',
                 pvx, Math.max(CELL * 0.30, pvy - pvRad - CELL * 0.14));
    ctx.restore();
  }

  // 共鸣连线
"""

# 图中 / 下面 GLOWS 每项是 (标签, 旧片段, 新片段)：数字 16/14/18/22/10/20/24 是各处原先写死的 Canvas shadowBlur 光晕半径（像素），
# 改写成 glow(颜色, 同一半径) 后数值不变，只是低画质（LOWFX=true）时由 glow() 把 shadowBlur 置 0，省掉昂贵的模糊绘制；
# 因此这里一个数字都不能改，否则高画质画面的发光强弱会变。
# ---------------------------------------------------------------- ④ 发光：成对 shadowColor+shadowBlur → glow()
# 每项只替换一对现有发光赋值，改由统一封装处理低画质。少改会让低画质仍发光，误伤则影响对应绘制。
GLOWS = [
    ('塔身发光(drawTowerBody)',
     "  ctx.shadowBlur = 16; ctx.shadowColor = color;",
     "  glow(color, 16);"),
    ('路径能量带发光',
     "  ctx.shadowBlur = 14; ctx.shadowColor = '#5ad7ff';",
     "  glow('#5ad7ff', 14);"),
    ('基地圈发光',
     "  ctx.shadowBlur = 18; ctx.shadowColor = '#ff5a78';",
     "  glow('#ff5a78', 18);"),
    ('共鸣连线发光',
     "      ctx.shadowBlur = 22; ctx.shadowColor = same ? '#ffd76a' : '#78f0ff';",
     "      glow(same ? '#ffd76a' : '#78f0ff', 22);"),
    ('开炮闪光发光',
     "      ctx.shadowBlur = 18; ctx.shadowColor = def.color;",
     "      glow(def.color, 18);"),
    ('共鸣光环脉冲发光',
     "      ctx.shadowBlur = 16; ctx.shadowColor = '#78f0ff';",
     "      glow('#78f0ff', 16);"),
    ('BOSS 发光',
     "    if (e.boss){ ctx.shadowBlur = 22; ctx.shadowColor = e.color; }",
     "    if (e.boss){ glow(e.color, 22); }"),
    ('光束发光',
     "    ctx.shadowBlur = 14; ctx.shadowColor = b.color;",
     "    glow(b.color, 14);"),
    ('金币飞行发光',
     "    ctx.fillStyle = '#ffd76a'; ctx.shadowBlur = 10; ctx.shadowColor = '#ffcf4a';",
     "    ctx.fillStyle = '#ffd76a'; glow('#ffcf4a', 10);"),
    ('连杀提示发光',
     "    ctx.shadowBlur = 20; ctx.shadowColor = 'rgba(255,140,60,.9)';",
     "    glow('rgba(255,140,60,.9)', 20);"),
    ('波次横幅发光',
     "    ctx.shadowBlur = 24; ctx.shadowColor = 'rgba(90,200,255,.9)';",
     "    glow('rgba(90,200,255,.9)', 24);"),
]

# ---------------------------------------------------------------- ⑤ 高刷动画：写死 0.016 → frameDt
# 旧版把每次动画扣减写死为约 60Hz；高刷屏帧更多导致动画偏快。必须逐处替换旧表达式，不能用全局搜索误改其它计时。
# 0.016 秒约等于 60Hz 屏幕一帧（1/60≈0.0167 秒）：旧代码假设每帧都隔 0.016 秒，120Hz/144Hz 屏每秒回调更多次，动画就会快一倍左右。
# FRAMEDT 每项是 (标签, 旧片段, 新片段)，其中最后一项同时给 frame() 里写 frameDt = dt（游戏时间，含倍速/暂停保护），供 draw() 读取。
FRAMEDT = [
    ('塔建造弹出用真实帧间隔',
     "    if (tw.buildT > 0) tw.buildT -= 0.016;",
     "    if (tw.buildT > 0) tw.buildT -= frameDt;"),
    ('塔开炮闪光用真实帧间隔',
     "    if (tw.flash > 0) tw.flash -= 0.016;",
     "    if (tw.flash > 0) tw.flash -= frameDt;"),
    ('敌人出生弹出用真实帧间隔',
     "    if (e.spawnT > 0) e.spawnT -= 0.016;",
     "    if (e.spawnT > 0) e.spawnT -= frameDt;"),
    ('frame() 写入真实帧间隔',
     """  var raw = Math.min((now - last) / 1000, 0.05);
  var dt = raw * speedMul;                        // 2 倍速：整体时间缩放
  if (!running || paused || menuPause) dt = raw;  // 暂停/面板冻结：战场不推进，特效也不加速
  last = now;
""",
     """  var raw = Math.min((now - last) / 1000, 0.05);
  var dt = raw * speedMul;                        // 2 倍速：整体时间缩放
  if (!running || paused || menuPause) dt = raw;  // 暂停/面板冻结：战场不推进，特效也不加速
  last = now;
  frameDt = dt;   // 真实帧间隔交给 draw()：120Hz 屏上建造弹出/开炮闪光/出生弹出不再快一倍
"""),
]

# ---------------------------------------------------------------- ⑦b 预览计时推进（面板打开时战场冻结，gameT 不动）
# 只在已有震动计时衰减后追加预览时钟，保证面板冻结战场时射程圈仍能自己呼吸、流动。
PVT_OLD = "  if (shakeT > 0) shakeT -= dt;\n"
PVT_NEW = ("  if (shakeT > 0) shakeT -= dt;\n"
           "  pvT += dt;   // 射程圈预览计时：面板打开时 gameT 冻结，脉冲/虚线流动仍要继续\n")

# ---------------------------------------------------------------- ⑥ 面板包装器：设置预览目标 + 卡牌划动切换元素
# 包装旧版 openBuild/openTower 的启动钩子，保留原面板流程，仅在前后登记目标并添加卡牌悬停监听。
MENUS_OLD = """(function patchMenus(){
  var ob = openBuild, ot = openTower;
  openBuild = function(c, r, px, py){ sel.dataset.c = c; sel.dataset.r = r; menuPause = true; ob(c, r, px, py); placeMenu(px, py); };
  openTower = function(t, px, py){ sel._tower = t; menuPause = true; ot(t, px, py); placeMenu(px, py); };
})();
"""

MENUS_NEW = """(function patchMenus(){
  var ob = openBuild, ot = openTower;
  openBuild = function(c, r, px, py){
    sel.dataset.c = c; sel.dataset.r = r; menuPause = true;
    pvAt(c, r, pvLastElem, null);            // 建塔面板：候选格中心亮射程圈（默认沿用上次建的塔型）
    ob(c, r, px, py); placeMenu(px, py);
  };
  openTower = function(t, px, py){
    sel._tower = t; menuPause = true;
    pvAt(t.c, t.r, t.elem, t);               // 升级面板：该塔位置亮射程圈（按当前等级/共鸣算）
    ot(t, px, py); placeMenu(px, py);
  };
})();
// 面板里划动/悬停卡牌 → 切换预览元素，直观比较 6 种塔的射程差异
function pvFocusFrom(ev){
  var el = ev && ev.target;
  var b = (el && el.closest) ? el.closest('button[data-mk]') : null;
  if (b && b.dataset && b.dataset.mk){ pvElem = b.dataset.mk; pvLastElem = pvElem; }
}
sel.addEventListener('pointerover', pvFocusFrom);
sel.addEventListener('pointermove', pvFocusFrom);
"""

# ---------------------------------------------------------------- ⑦ 建塔成功后记住塔型（下次预览默认它）
# 只改成功分支：花币建成后把该塔型记作默认预览；失败仍提示金币不足，不应更新选择记忆。
BUILD_OLD = """    if (!addTower(cm, rm, b.dataset.mk)) showTip('金币不足');
    else showTip('已建造 · 相邻不同元素会共鸣');"""

BUILD_NEW = """    if (!addTower(cm, rm, b.dataset.mk)) showTip('金币不足');
    else { pvLastElem = b.dataset.mk; showTip('已建造 · 相邻不同元素会共鸣'); }"""


def build_reps():
    # 汇总本补丁的全部 (标签, 旧片段, 新片段)，无参数。
    # 返回替换清单，顺序决定内存中的应用顺序；只准备字符串，不读写文件、也不执行 JS。
    # 修改旧片段时必须保持与对应历史版本逐字符一致，否则唯一匹配会失败。
    reps = [('① 全局块：LOWFX/setLowFX/glow/frameDt/射程预览状态', GLOBALS_OLD, GLOBALS_NEW)]
    reps.append(('② hideSel 清空射程预览', HIDESEL_OLD, HIDESEL_NEW))
    reps.append(('③ draw() 插入射程圈绘制块（路径后/塔前）', DRAW_OLD, DRAW_NEW))
    for label, old, new in GLOWS:
        reps.append(('④ 发光统一 glow()：' + label, old, new))
    for label, old, new in FRAMEDT:
        reps.append(('⑤ ' + label, old, new))
    reps.append(('⑤b 预览计时 pvT 每帧推进', PVT_OLD, PVT_NEW))
    reps.append(('⑥ patchMenus 包装器设置预览目标 + 卡牌划动切换', MENUS_OLD, MENUS_NEW))
    reps.append(('⑦ 建塔后记住塔型 pvLastElem', BUILD_OLD, BUILD_NEW))
    return reps


def main():
    # 检查目标并应用补丁，无返回值。
    # 读取 TARGET（默认 GAME，可被环境变量覆盖）；缺文件或已含 pvRing/glow 标记时以 1 退出。
    # 每段要求全文恰好命中一次，任何一段失败都在写回前退出；成功后覆盖目标 HTML 并打印替换清单。
    if not os.path.isfile(TARGET):
        print('❌ 目标文件不存在：' + TARGET)
        sys.exit(1)
    s = io.open(TARGET, encoding='utf-8').read()
    if 'function pvRing(' in s or 'function glow(' in s:
        print('⚠️ 目标文件看起来已经打过本补丁，未做任何修改：' + TARGET)
        sys.exit(1)

    reps = build_reps()
    done = []
    for label, old, new in reps:
        n = s.count(old)
        if n != 1:
            print('❌ 替换失败 [' + label + ']：全文匹配数 = %d（要求恰好 1）' % n)
            print('   待匹配片段：' + repr(old[:120]))
            sys.exit(1)
        s = s.replace(old, new)
        done.append(label)

    io.open(TARGET, 'w', encoding='utf-8').write(s)
    print('✅ 补丁已应用：' + TARGET)
    print('   共替换 %d 处：' % len(done))
    for i, label in enumerate(done, 1):
        print('   %2d. %s' % (i, label))


if __name__ == '__main__':
    main()
