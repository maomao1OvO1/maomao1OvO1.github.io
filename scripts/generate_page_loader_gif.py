# -*- coding: utf-8 -*-
"""星屑小站页面切换加载动画 page-loader.gif 的原创生成脚本（只依赖 Python 标准库与 Pillow）。

用途：生成 288×288 高清源图（页面按 96px / ≤520px 时 80px 显示）、20fps（48 帧 × 50ms）、2.4 秒循环的透明圆角软陶陶牌 GIF；画面沿用
      scripts/generate_icons.py 的 violet 色板与 clay_tile 几何：夜紫→紫罗兰渐变正面、深色陶土底沿
      #473189、左上柔光与奶油色内沿高光；中心沿用 site-shell.js 站点标志的内凹星芒与两枚圆点，每 2.4 秒缓慢
      呼吸一次并带淡入淡出；细星轨上三颗彩珠与淡紫尾迹每循环转两圈（1.2 秒一圈）保持原有转速。
依赖：Python 3.9+ 与 Pillow（只在本地生成时运行）；全部图形由几何绘制完成，不联网、不读取外部图片、不使用字体或 AI 素材。
输出：assets/gif/page-loader.gif；预览帧、浅/深底拼图与 report.json 写到仓库外 ROOT.parent/_tmp/page-loader-preview/。
运行：python scripts/generate_page_loader_gif.py            # 重新生成 GIF、自检并输出预览
      python scripts/generate_page_loader_gif.py --check    # 只重新打开校验已有 GIF
主流程：在 768×768 画布（96 设计坐标 × 8 倍超采样）构建陶牌底稿与二值蒙版 → 逐帧重新计算角度与呼吸系数并绘制
      中心星、细环、尾迹与小星屑 → LANCZOS 缩到 288×288 → 统一带透明索引的全局调色板映射 → 保存 GIF → 重新打开校验。
修改注意：生成物不手改，只改本脚本后重新生成；本脚本只写 assets/gif/ 与仓库外预览目录，不修改页面代码、sw.js 或版本号。
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:  # pragma: no cover - 个别运行环境不支持 reconfigure 时保持原输出
    pass

# ---------------------------------------------------------------------------
# 一、路径、尺寸与调色板预算常量
# ---------------------------------------------------------------------------
# ROOT 是仓库根目录；正式输出只写 assets/gif/page-loader.gif，预览目录必须在仓库外，避免检查用图片混入站点资源。
ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "assets" / "gif" / "page-loader.gif"
PREVIEW_DIR = ROOT.parent / "_tmp" / "page-loader-preview"

DESIGN = 96               # 设计坐标边长（全部几何使用 0–96 坐标）
SIZE = 288                # 高清成品边长（页面 CSS 显示尺寸仍为 96px，≤520px 时 80px）
PREVIEW_SIZE = 96         # 预览图模拟的页面显示尺寸
K = 8                     # 绘制倍率：96 设计坐标 → 768 画布，最后 LANCZOS 缩到 288×288
DRAW = DESIGN * K         # 768×768 超采样画布边长
OUT_SCALE = SIZE / float(DESIGN)  # 输出帧像素与设计坐标的比例（校验旋转角度时使用）
N_FRAMES = 48             # 20fps × 48 帧 = 2.4 秒；覆盖“呼吸一次、星轨两圈”的完整周期，不复制首帧充当尾帧
FRAME_MS = 50             # 每帧 50ms，48 × 50ms = 2400ms，即 20fps
ORBIT_TURNS = 2           # 每个循环星轨转两圈，保持 1.2 秒一圈的原有转速；呼吸则一个循环只做一次（2.4 秒）
SIZE_BUDGET = 700 * 1024  # 288×288、48 帧加半透明过渡颜色目标 ≤ 700KB；超出时逐档减色重试
COLOR_ATTEMPTS = (127, 111, 95, 79, 63, 55, 47, 39, 31)  # 量化调色板颜色数上限（不含透明索引）；超出预算时逐档减色

# GIF 只能声明一个索引为完全透明；透明索引 0 在调色板中占一个品红占位色，该色不会用于不透明像素。
TRANSPARENT_INDEX = 0
TRANSPARENT_PLACEHOLDER = (255, 0, 255)

# 预览与检查用底色：与站点浅色/深色页面底色一致，方便观察圆角边缘有无色边或残留。
LIGHT_BG = (244, 241, 249)   # #F4F1F9
DARK_BG = (21, 18, 28)       # #15121C

# ---------------------------------------------------------------------------
# 二、色板：与 scripts/generate_icons.py 的 violet 色板、图案常用色同源
# ---------------------------------------------------------------------------
def rgb(value: str) -> tuple[int, int, int]:
    """把 #RRGGBB 转成整数 RGB 三元组；只接受 6 位十六进制颜色。"""
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t: float) -> tuple[int, int, int]:
    """在两色间线性插值：t=0 取 a，t=1 取 b；用于陶牌正面的竖直渐变。"""
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


VIOLET_TOP = rgb("#A083EA")      # 正面顶部亮面
VIOLET_BASE = rgb("#7656C8")     # 正面底部主色
VIOLET_RIM = rgb("#473189")      # 深色陶土底沿
CREAM = rgb("#FFF6E7")           # 中心站标与奶油高光
LILAC = rgb("#D7C3FF")           # 星轨尾迹与淡紫星点
GOLD = rgb("#FFD56E")            # 金黄主星屑
APRICOT = rgb("#E19A4D")         # 桃橙小星屑
ORCHID = rgb("#D368AF")          # 兰花粉圆珠
EDGE_FILL = VIOLET_RIM           # 超采样画布外部填充色：缩小时把边缘颜色向外延展，避免白边或黑边
# 轨道细环用固定不透明的浅紫（淡紫与陶牌主色各半混合）；固定色每帧都出现，统一色板不会把它当作偶发混色剔除。
RING_COLOR = mix(LILAC, VIOLET_BASE, 0.45)

# 固定在调色板末尾的强调色：样本中前景只占很小像素，显式保留可保证星、星屑、尾迹与星轨不被渐变颜色吞掉。
FIXED_COLORS = (CREAM, GOLD, APRICOT, ORCHID, LILAC, RING_COLOR, VIOLET_RIM)

# ---------------------------------------------------------------------------
# 三、96 设计坐标下的陶牌几何、星轨与动态元素参数
# ---------------------------------------------------------------------------
# 陶牌几何沿用 generate_icons.py 的 clay_tile：底沿 (5,9)-(91,94)、正面 (5,4)-(91,90)，圆角半径都是 26。
RIM_BOX = (5.0, 9.0, 91.0, 94.0)
RIM_RADIUS = 26.0
FACE_BOX = (5.0, 4.0, 91.0, 90.0)
FACE_RADIUS = 26.0
GLOSS_ELLIPSE = (14.0, 8.0, 72.0, 35.0)   # 左上柔光椭圆，裁在正面圆角内
GLOSS_ALPHA = 34
EDGE_INSET = 1.5                           # 内沿奶油细描边离正面边界的距离（设计像素）
EDGE_WIDTH = 1.35
EDGE_ALPHA = 60
UPPER_ARC_BOX = (7.6, 6.6, 88.4, 87.4)     # 左上亮弧的外接框（内接圆半径约 40.4，贴边但不越界）
UPPER_ARC_START = 190.0                    # Pillow 角度：0° 向右、顺时针增大；190°→266° 即左上弧
UPPER_ARC_END = 266.0
UPPER_ARC_WIDTH = 1.5
UPPER_ARC_ALPHA = 140

CENTER = (48.0, 47.2)                      # 陶牌正面视觉中心，也是星轨与中心星的圆心
ORBIT_RADIUS = 28.0                        # 同心星轨半径（设计像素）；三颗星屑的圆心都落在该圆上
RING_WIDTH = 1.35                          # 细轨道环线宽
TRAIL_SPAN_DEG = 80.0                      # 淡紫尾迹长度：拖在主星屑后方，用来一眼看出顺时针方向
TRAIL_SEGMENTS = 8                         # 尾迹分段数：由尾到头逐渐加粗，段端带圆头
TRAIL_WIDTH_TAIL = 1.4                     # 尾端线宽（设计像素）
TRAIL_WIDTH_HEAD = 3.4                     # 头端线宽（设计像素）
TRAIL_COLOR = LILAC                        # 尾迹固定用淡紫（不透明），不使用随位置变化的半透明混色

# 中心站标：与 site-shell.js 的 logoSvg 同形，由四段三次贝塞尔弧围成内凹四芒星，并带右上、左下两枚圆点。
# LOGO_CURVES 保留 SVG 原始 24×24 视框的绝对坐标，绘制时以 (12, 11) 为中心等比缩放到 STAR_RADIUS。
STAR_RADIUS = 16.2
LOGO_VIEWBOX_CENTER = (12.0, 11.0)
LOGO_VIEWBOX_HALF = 8.8
LOGO_CURVES = (
    ((12.0, 2.2), (12.6, 7.2), (15.8, 10.4), (20.8, 11.0)),   # 顶点 → 右尖
    ((20.8, 11.0), (15.8, 11.6), (12.6, 14.8), (12.0, 19.8)),  # 右尖 → 底点
    ((12.0, 19.8), (11.4, 14.8), (8.2, 11.6), (3.2, 11.0)),    # 底点 → 左尖
    ((3.2, 11.0), (8.2, 10.4), (11.4, 7.2), (12.0, 2.2)),      # 左尖 → 顶点
)
LOGO_DOTS = ((19.2, 4.8, 1.4), (4.6, 19.2, 1.0))                # SVG 中两枚装饰圆点：(cx, cy, 半径)
LOGO_CURVE_STEPS = 24                                           # 每段贝塞尔采样点数；超采样后足以保持弧线平滑
# 站标每个循环（2.4 秒）做一次缓慢呼吸：0.90 吸气到 1.08 再回到 0.90，保持正立不旋转；
# 同时透明度从 50% 平滑升到 100% 再淡回 50%，在紫色陶牌上呈现由淡到实、再逐渐隐去的呼吸感。
BREATH_MIN = 0.90
BREATH_MAX = 1.08
BREATH_ALPHA_MIN = 0.50
BREATH_ALPHA_MAX = 1.0
STAR_SHADOW_OFFSET = 1.5                   # 星下方深陶土色底边向下偏移，增加厚度感；只在陶牌内部
STAR_SHADOW_COLOR = VIOLET_RIM

# 三颗绕行星屑按 120° 均匀分布，颜色与形态各不相同；phase 是相对主轨道的固定相位（弧度）。
SATELLITES = (
    {"kind": "star", "color": GOLD, "radius": 5.2, "phase": 0.0, "inner": 0.34, "tip": 0.18},
    {"kind": "star", "color": APRICOT, "radius": 4.5, "phase": math.tau / 3.0, "inner": 0.36, "tip": 0.20},
    {"kind": "dot", "color": ORCHID, "radius": 3.4, "phase": math.tau * 2.0 / 3.0},
)

# 三颗小闪点位于轨道外侧、陶牌角落内侧（距圆心约 35～37 设计像素），互不重叠且避开星屑扫过的环带。
# 闪点用固定不透明色与大小起伏表现闪烁：相位错开 1/3 周期，尺寸在 r_min～r_max 之间平滑变化。
SPARKLES = (
    {"pos": (22.5, 20.5), "r_min": 0.9, "r_max": 2.4, "phase": 0.00, "color": CREAM},
    {"pos": (73.5, 22.5), "r_min": 0.8, "r_max": 2.1, "phase": 0.33, "color": LILAC},
    {"pos": (73.0, 72.0), "r_min": 0.9, "r_max": 2.3, "phase": 0.66, "color": CREAM},
)


# ---------------------------------------------------------------------------
# 四、通用坐标与绘制工具（所有坐标均为 96 设计坐标，内部乘 K）
# ---------------------------------------------------------------------------
def sp(value: float) -> int:
    """把设计坐标换算为 384 超采样画布像素坐标（四舍五入到整数）。"""
    return int(round(value * K))


def box_px(box) -> tuple[int, int, int, int]:
    """把 (左, 上, 右, 下) 设计坐标框换算成画布像素框。"""
    return tuple(sp(v) for v in box)


def draw_puffy_star4(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float, fill,
                     inner: float = 0.44, tip: float = 0.20) -> None:
    """在超采样画布上画四角略圆的实心四芒星，无返回值（原地写入 draw）。

    cx/cy 为星心设计坐标；radius 为外尖到星心的设计像素半径；inner 是四条凹边到星心的比例，
    越大越饱满；tip 是尖端圆帽半径占 radius 的比例，用来把四个尖角磨圆。fill 为 RGB 或 RGBA 元组；
    调用方需保证 fill 的透明度模式与 draw 所在图像模式一致。
    """
    outer_r = radius * (1.0 - tip)
    inner_r = radius * inner
    pts = []
    for i in range(8):
        ang = -math.pi / 2.0 + i * math.pi / 4.0
        rr = outer_r if i % 2 == 0 else inner_r
        pts.append((sp(cx + math.cos(ang) * rr), sp(cy + math.sin(ang) * rr)))
    draw.polygon(pts, fill=fill)
    tip_r = radius * tip
    for k in range(4):
        ang = -math.pi / 2.0 + k * math.pi / 2.0
        tx = cx + math.cos(ang) * outer_r
        ty = cy + math.sin(ang) * outer_r
        draw.ellipse((sp(tx - tip_r), sp(ty - tip_r), sp(tx + tip_r), sp(ty + tip_r)), fill=fill)


def draw_site_logo(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float, fill) -> None:
    """在超采样画布上绘制站点标志的内凹星芒与两枚圆点，无返回值（原地写入 draw）。

    cx/cy 为站标中心的设计坐标；radius 为外尖到中心的距离，对应 SVG 24×24 视框半宽 8.8 的缩放比例。
    fill 为 RGB 或 RGBA 元组，透明度模式需与 draw 所在图像一致；四段贝塞尔曲线按固定步数采样成闭合多边形，
    星芒与两枚圆点按同一比例缩放，保持站点标志的相对位置与正立朝向。
    """
    scale = radius / LOGO_VIEWBOX_HALF
    vx0, vy0 = LOGO_VIEWBOX_CENTER
    pts = []
    for (x0, y0), (x1, y1), (x2, y2), (x3, y3) in LOGO_CURVES:
        for step in range(LOGO_CURVE_STEPS):
            t = step / float(LOGO_CURVE_STEPS)
            u = 1.0 - t
            # 三次贝塞尔插值：每段不取 t=1，下一段从相同起点继续，闭合时不会产生重复点。
            x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3
            y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3
            pts.append((sp(cx + (x - vx0) * scale), sp(cy + (y - vy0) * scale)))
    draw.polygon(pts, fill=fill)
    for dx, dy, dr in LOGO_DOTS:
        px = cx + (dx - vx0) * scale
        py = cy + (dy - vy0) * scale
        r = dr * scale
        draw.ellipse(box_px((px - r, py - r, px + r, py + r)), fill=fill)


def draw_arc_segment(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float,
                     start_rad: float, end_rad: float, width: float, fill) -> None:
    """在超采样画布上画一段带圆头的圆弧（平均半径 radius，线宽 width，fill 为 RGBA 元组）。

    角度为屏幕坐标弧度：0 向右、正角顺时针增大（y 轴向下）；Pillow 的 arc 角度口径与此一致，
    这里把弧度换算成度后分段绘制，并在两个端点补半径 width/2 的圆帽。
    """
    bbox = box_px((cx - radius, cy - radius, cx + radius, cy + radius))
    draw.arc(bbox, start=math.degrees(start_rad), end=math.degrees(end_rad), fill=fill, width=sp(width))
    cap_r = width / 2.0
    for ang in (start_rad, end_rad):
        ex = cx + radius * math.cos(ang)
        ey = cy + radius * math.sin(ang)
        draw.ellipse(box_px((ex - cap_r, ey - cap_r, ex + cap_r, ey + cap_r)), fill=fill)


# ---------------------------------------------------------------------------
# 五、384×384 陶牌底稿：底沿、正面渐变、左上柔光与奶油色内沿高光
# ---------------------------------------------------------------------------
def build_tile_base() -> tuple[Image.Image, Image.Image]:
    """绘制 384×384 陶牌底稿与陶牌蒙版，返回 (RGB 底稿, L 蒙版)。

    底稿外部先用深陶土色 EDGE_FILL 填满，再画底沿与正面；缩小到 96 时外部填色会把边界颜色向外延展，
    规避透明像素被 LANCZOS 混入黑/白而产生的色边。蒙版只用两个圆角矩形的并集表示陶牌实际范围。
    不修改任何输入（本函数没有输入），可在每次生成时重复调用。
    """
    canvas = Image.new("RGBA", (DRAW, DRAW), EDGE_FILL + (255,))
    cd = ImageDraw.Draw(canvas)
    # 1) 深色陶土底沿：向下错开 5、下缘比正面多露 4，形成软陶徽章的厚度。
    cd.rounded_rectangle(box_px(RIM_BOX), radius=sp(RIM_RADIUS), fill=VIOLET_RIM + (255,))

    # 2) 正面竖直渐变：逐行在 VIOLET_TOP→VIOLET_BASE 之间插值，再用正面圆角蒙版贴到画布。
    grad = Image.new("RGB", (DRAW, DRAW), VIOLET_BASE)
    gd = ImageDraw.Draw(grad)
    y0, y1 = sp(FACE_BOX[1]), sp(FACE_BOX[3])
    for yy in range(DRAW):
        t = min(1.0, max(0.0, (yy - y0) / max(1, y1 - y0)))
        gd.line([(0, yy), (DRAW, yy)], fill=mix(VIOLET_TOP, VIOLET_BASE, t))
    face_mask = Image.new("L", (DRAW, DRAW), 0)
    ImageDraw.Draw(face_mask).rounded_rectangle(box_px(FACE_BOX), radius=sp(FACE_RADIUS), fill=255)
    canvas.paste(grad, (0, 0), face_mask)

    # 3) 左上柔光（沿用 clay_tile 的椭圆位置，改用奶油白）：用正面蒙版裁切，透明角落不会漏出半点柔光。
    gloss = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
    ImageDraw.Draw(gloss).ellipse(box_px(GLOSS_ELLIPSE), fill=CREAM + (GLOSS_ALPHA,))
    gloss.putalpha(ImageChops.multiply(gloss.getchannel("A"), face_mask))
    canvas = Image.alpha_composite(canvas, gloss)

    # 4) 奶油色内沿高光：贴边细描边 + 左上较亮的短弧，全部控制在正面蒙版之内。
    edge = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
    ed = ImageDraw.Draw(edge)
    inset_box = (FACE_BOX[0] + EDGE_INSET, FACE_BOX[1] + EDGE_INSET,
                 FACE_BOX[2] - EDGE_INSET, FACE_BOX[3] - EDGE_INSET)
    ed.rounded_rectangle(box_px(inset_box), radius=sp(FACE_RADIUS - EDGE_INSET),
                         outline=CREAM + (EDGE_ALPHA,), width=sp(EDGE_WIDTH))
    ed.arc(box_px(UPPER_ARC_BOX), start=UPPER_ARC_START, end=UPPER_ARC_END,
           fill=CREAM + (UPPER_ARC_ALPHA,), width=sp(UPPER_ARC_WIDTH))
    # 亮弧两端补圆头：圆心在 bbox 中心，半径取 bbox 半宽。
    acx = (UPPER_ARC_BOX[0] + UPPER_ARC_BOX[2]) / 2.0
    acy = (UPPER_ARC_BOX[1] + UPPER_ARC_BOX[3]) / 2.0
    arx = (UPPER_ARC_BOX[2] - UPPER_ARC_BOX[0]) / 2.0
    ary = (UPPER_ARC_BOX[3] - UPPER_ARC_BOX[1]) / 2.0
    cap = UPPER_ARC_WIDTH / 2.0
    for deg in (UPPER_ARC_START, UPPER_ARC_END):
        rad = math.radians(deg)
        ex = acx + arx * math.cos(rad)
        ey = acy + ary * math.sin(rad)
        ed.ellipse(box_px((ex - cap, ey - cap, ex + cap, ey + cap)), fill=CREAM + (UPPER_ARC_ALPHA,))
    edge.putalpha(ImageChops.multiply(edge.getchannel("A"), face_mask))
    canvas = Image.alpha_composite(canvas, edge)

    # 5) 陶牌蒙版：底沿与正面的并集（384 L 模式 0/255）。外部保持 0，留给缩小时二值化透明。
    tile_mask = Image.new("L", (DRAW, DRAW), 0)
    md = ImageDraw.Draw(tile_mask)
    md.rounded_rectangle(box_px(RIM_BOX), radius=sp(RIM_RADIUS), fill=255)
    md.rounded_rectangle(box_px(FACE_BOX), radius=sp(FACE_RADIUS), fill=255)
    return canvas.convert("RGB"), tile_mask


# ---------------------------------------------------------------------------
# 六、逐帧动态层：呼吸中心星、星轨细环与尾迹、三颗绕行星屑、错峰小闪点
# ---------------------------------------------------------------------------
def render_frame(idx: int, tile_rgb: Image.Image) -> Image.Image:
    """渲染第 idx 帧（0..47）的 384×384 RGB 画面，返回新图，不修改 tile_rgb。

    轨道相位 orbit_phase = (idx/48 × 2) mod 1，即星轨每循环转两圈、每帧 +15°，屏幕坐标下角度递增即顺时针；
    三颗星屑固定在轨道相位 + 0、+120°、+240°。中心站标呼吸相位 phase = idx/48，每循环只呼吸一次：
    缩放 0.90→1.08→0.90，透明度 50%→100%→50%，形成缓慢的“淡出缩小→淡入充满”节奏。
    外围轨道、尾迹、彩珠与闪点使用固定不透明色；中心站标先画在透明图层再按透明度合成到陶牌上，
    使站标与陶牌底色混合出半透明淡出感；最终输出仍是不透明 RGB 帧，透明只保留在陶牌四角的外蒙版里。
    """
    phase = idx / float(N_FRAMES)
    orbit_phase = (phase * ORBIT_TURNS) % 1.0
    theta = math.tau * orbit_phase
    frame = tile_rgb.convert("RGBA")
    fd = ImageDraw.Draw(frame)
    cx, cy = CENTER
    orbit = ORBIT_RADIUS

    # 1) 细同心星轨圆环：固定浅紫色，线宽 1.35 设计像素；不旋转，托在尾迹与星屑下面。
    fd.ellipse(box_px((cx - orbit, cy - orbit, cx + orbit, cy + orbit)),
               outline=RING_COLOR + (255,), width=sp(RING_WIDTH))

    # 2) 淡紫尾迹：从 theta - span 到 theta 分 8 段，线宽由尾端渐增到头端，每段带圆头；
    #    尾迹始终拖在主星屑后方，指向顺时针前进方向。
    span = math.radians(TRAIL_SPAN_DEG)
    seg = span / TRAIL_SEGMENTS
    for s in range(TRAIL_SEGMENTS):
        a0 = theta - span + s * seg
        a1 = a0 + seg
        t_mid = (s + 0.5) / TRAIL_SEGMENTS
        w = TRAIL_WIDTH_TAIL + (TRAIL_WIDTH_HEAD - TRAIL_WIDTH_TAIL) * t_mid
        draw_arc_segment(fd, cx, cy, orbit, a0, a1, w, TRAIL_COLOR + (255,))

    # 3) 三颗绕行星屑：固定相位差 120°，圆心都在轨道圆上；坐标由 theta + 相位通过 sin/cos 重新计算。
    for sat in SATELLITES:
        ang = theta + sat["phase"]
        sx = cx + orbit * math.cos(ang)
        sy = cy + orbit * math.sin(ang)
        if sat["kind"] == "star":
            draw_puffy_star4(fd, sx, sy, sat["radius"], sat["color"] + (255,),
                             inner=sat.get("inner", 0.38), tip=sat.get("tip", 0.20))
        else:
            r = sat["radius"]
            fd.ellipse(box_px((sx - r, sy - r, sx + r, sy + r)), fill=sat["color"] + (255,))

    # 4) 三颗小闪点：与星轨同为每循环两轮，按轨道相位错峰，尺寸在 r_min～r_max 间平滑起伏；颜色固定不透明。
    for spark in SPARKLES:
        t = 0.5 + 0.5 * math.sin(math.tau * (orbit_phase + spark["phase"]))
        r = spark["r_min"] + (spark["r_max"] - spark["r_min"]) * t
        sx, sy = spark["pos"]
        fd.ellipse(box_px((sx - r, sy - r, sx + r, sy + r)), fill=spark["color"] + (255,))

    # 5) 中心站标缓慢呼吸并带透明淡出：呼吸系数 0.5-0.5cos 在一周期内 0→1→0（首尾最淡最小、中间最实最大）；
    #    两端变化慢、中间变化快，形成自然的吸气—停顿—呼气节奏；始终保持正立，下一周期起点与首帧一致。
    #    在透明图层上先画向下偏移的深陶土色站标底边，再盖奶油白站标，两者共用同一透明度后合成到画面。
    breath = 0.5 - 0.5 * math.cos(math.tau * phase)
    star_r = STAR_RADIUS * (BREATH_MIN + (BREATH_MAX - BREATH_MIN) * breath)
    opacity = BREATH_ALPHA_MIN + (BREATH_ALPHA_MAX - BREATH_ALPHA_MIN) * breath
    logo_alpha = int(round(255 * opacity))
    logo_layer = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
    ld = ImageDraw.Draw(logo_layer)
    draw_site_logo(ld, cx, cy + STAR_SHADOW_OFFSET, star_r, STAR_SHADOW_COLOR + (logo_alpha,))
    draw_site_logo(ld, cx, cy, star_r, CREAM + (logo_alpha,))
    frame = Image.alpha_composite(frame, logo_layer)
    return frame.convert("RGB")


def downscale_frames(frames_big: list[Image.Image], mask_big: Image.Image):
    """把 768×768 的全部帧与陶牌蒙版 LANCZOS 缩到 288×288，返回 (RGB 帧列表, 二值 L 蒙版)。

    蒙版缩到 288 后以 128 为阈值二值化（≥128 为不透明 255，否则透明 0），保证 GIF 透明只有两档、
    陶牌四角外没有半透明光晕；全部帧共享同一张蒙版，所以陶牌外形与透明区域每帧完全一致。
    """
    mask96 = mask_big.resize((SIZE, SIZE), Image.Resampling.LANCZOS).point(lambda v: 255 if v >= 128 else 0)
    frames96 = [f.resize((SIZE, SIZE), Image.Resampling.LANCZOS) for f in frames_big]
    return frames96, mask96


# ---------------------------------------------------------------------------
# 七、统一调色板（带透明索引）、GIF 保存与预算重试
# ---------------------------------------------------------------------------
def build_palette(frames96: list[Image.Image], colors: int):
    """用全部帧拼接的样本图求一套共享调色板，返回 (palette 列表, 色表项数, 颜色数, 颜色列表)。

    colors 是调色板颜色总数（不含透明索引）；其中固定的 FIXED_COLORS 保留精确强调色，剩余名额由
    MEDIANCUT 对全部帧拼图量化得到。调色板索引 0 为透明占位色，1..N 为实际颜色，长度补齐到 2 的幂项，
    保证 GIF 只写一张紧凑色表；本函数不写文件。
    """
    fixed = list(FIXED_COLORS)
    auto = max(8, colors - len(fixed))
    sample = Image.new("RGB", (SIZE * len(frames96), SIZE))
    for i, f in enumerate(frames96):
        sample.paste(f, (i * SIZE, 0))
    quant = sample.quantize(colors=auto, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    raw = quant.getpalette() or []
    auto_colors = [tuple(raw[i:i + 3]) for i in range(0, min(len(raw), auto * 3), 3)]
    merged = []
    seen = set()
    for c in auto_colors + fixed:
        if c not in seen:
            seen.add(c)
            merged.append(c)
    merged = merged[:colors]
    table_size = 1
    while table_size < len(merged) + 1:
        table_size *= 2
    flat = [v for c in merged for v in c]
    padding = [0] * (table_size * 3 - 3 - len(flat))
    palette = list(TRANSPARENT_PLACEHOLDER) + flat + padding
    return palette, table_size, len(merged), merged


def map_frames_to_palette(frames96: list[Image.Image], mask96_bin: Image.Image,
                          palette: list[int], table_size: int):
    """把全部 RGB 帧映射到同一调色板，返回 (P 模式帧列表, 调色板 P 小图)。

    每帧用 quantize(palette=pal_img, dither=NONE) 做最近色映射、不做抖动；随后把 mask 为 0 的透明区域
    强制写成 TRANSPARENT_INDEX。所有帧共用同一调色板对象内容，避免逐帧重新量化造成闪色。
    """
    pal_img = Image.new("P", (1, 1))
    pal_img.putpalette(palette[:table_size * 3])
    transparent_mask = mask96_bin.point(lambda v: 255 if v == 0 else 0)
    out = []
    for f in frames96:
        p = f.quantize(palette=pal_img, dither=Image.Dither.NONE)
        p.paste(TRANSPARENT_INDEX, mask=transparent_mask)
        out.append(p)
    return out, pal_img


def converge_palette(frames96: list[Image.Image], mask96_bin: Image.Image, colors: int):
    """在初始候选调色板基础上迭代求“每帧都使用全部条目”的统一色板，供保存阶段调用。

    Pillow 以 optimize=True 保存小尺寸 P 帧时，如果某帧存在未用色或使用色不超过色表一半，会为该帧裁掉或
    重排色表（remap），造成各帧颜色表内容不同。这里反复做：把全部帧映射到当前色板 → 求各帧使用索引的交集
    → 只保留交集中的颜色并重新编号 → 再映射，直到每帧都使用全部颜色（含透明索引 0）。
    返回 (palette 列表, 色表项数, 颜色列表, P 模式帧列表, 迭代次数, 是否每帧均使用全部色板)；
    收敛失败时最后一帧标记为 False，由保存后的字节级校验兜底并报错，不会静默输出不一致的色表。
    """
    palette, table_size, n_colors, color_list = build_palette(frames96, colors)
    iterations = 0
    p_frames = []
    complete = False
    while iterations < 12:
        iterations += 1
        current = list(TRANSPARENT_PLACEHOLDER) + [v for c in color_list for v in c]
        table_size = 1
        while table_size < len(color_list) + 1:
            table_size *= 2
        palette = current + [0] * (table_size * 3 - len(current))
        p_frames, _ = map_frames_to_palette(frames96, mask96_bin, palette, table_size)
        common = None
        for p in p_frames:
            hist = p.histogram()
            used = {i for i, count in enumerate(hist) if count}
            common = used if common is None else (common & used)
        common = set() if common is None else common
        common.discard(TRANSPARENT_INDEX)
        new_colors = [color_list[i - 1] for i in sorted(common) if 1 <= i <= len(color_list)]
        if len(new_colors) == len(color_list):
            complete = True
            break
        if not new_colors:
            break
        color_list = new_colors
    return palette, table_size, color_list, p_frames, iterations, complete


def save_gif_budget(frames96: list[Image.Image], mask96_bin: Image.Image, out_path: Path) -> dict:
    """按 SIZE_BUDGET 预算依次用 COLOR_ATTEMPTS 的色数保存 GIF，返回实际规格、字节数与尝试记录。

    每次保存参数固定为 save_all=True、loop=0、duration=50、disposal=2、optimize=True、transparency=0；
    写文件到 out_path，超出预算继续尝试更少色数，采用首个 ≤ SIZE_BUDGET 的结果；全部超预算时保留最后一次。
    """
    out_path.parent.mkdir(parents=True, exist_ok=True)
    attempts = []
    last = None
    for colors in COLOR_ATTEMPTS:
        palette, table_size, color_list, p_frames, iterations, complete = converge_palette(frames96, mask96_bin, colors)
        n_colors = len(color_list)
        p_frames[0].save(
            out_path, format="GIF", save_all=True, append_images=p_frames[1:],
            duration=FRAME_MS, loop=0, disposal=2, optimize=True, transparency=TRANSPARENT_INDEX,
        )
        size = out_path.stat().st_size
        attempts.append({"colors_requested": colors, "colors": n_colors, "table_entries": table_size,
                         "iterations": iterations, "uniform": complete, "bytes": size})
        last = {
            "width": SIZE, "height": SIZE, "frames": N_FRAMES, "frame_ms": FRAME_MS,
            "colors": n_colors, "palette_table_entries": table_size, "bytes": size,
            "budget_ok": size <= SIZE_BUDGET, "budget_bytes": SIZE_BUDGET, "attempts": attempts,
        }
        if size <= SIZE_BUDGET:
            break
    if last is None:
        raise RuntimeError("未能生成 GIF")
    return last


# ---------------------------------------------------------------------------
# 八、重开自检：字节结构、透明二值、透明蒙版恒定、连续性、旋转方向与边缘颜色
# ---------------------------------------------------------------------------
def inspect_gif_structure(path: Path) -> dict:
    """按 GIF 二进制块结构读取颜色表、透明索引、disposal、延时、循环值与帧矩形，返回字典。

    延时单位按 GIF 规范为 1/100 秒，这里换算成毫秒；tables 收集全局色表与所有局部色表的原始字节。
    不依赖解码器对 P/RGB 模式的切换，可准确核对全部帧是否共用同一张色表以及透明索引是否一致。
    """
    data = path.read_bytes()
    if len(data) < 13 or data[:6] not in (b"GIF87a", b"GIF89a"):
        raise RuntimeError("文件不是有效的 GIF：%s" % path)
    width = int.from_bytes(data[6:8], "little")
    height = int.from_bytes(data[8:10], "little")
    packed = data[10]
    pos = 13
    tables = []
    if packed & 0x80:
        n = 3 * (1 << ((packed & 7) + 1))
        tables.append(data[pos:pos + n])
        pos += n
    loop = None
    frames = []
    delays_ms = []
    disposals = []
    trans_flags = []
    trans_indices = []
    pending = None
    while pos < len(data):
        marker = data[pos]
        if marker == 0x21:  # 扩展块
            label = data[pos + 1]
            pos += 2
            if label == 0xF9:  # 图形控制扩展：控制延时、disposal 与透明索引
                block_size = data[pos]
                g_packed = data[pos + 1]
                delay_cs = data[pos + 2] | (data[pos + 3] << 8)
                trans_index = data[pos + 4]
                pending = {
                    "delay_ms": delay_cs * 10,
                    "disposal": (g_packed >> 2) & 0x07,
                    "transparency_flag": g_packed & 0x01,
                    "transparency_index": trans_index if g_packed & 0x01 else None,
                }
                pos += 1 + block_size
                while data[pos] != 0:
                    pos += 1 + data[pos]
                pos += 1
            else:
                if label == 0xFF and data[pos] >= 11 and data[pos + 1:pos + 12] == b"NETSCAPE2.0":
                    sub = pos + 1 + data[pos]
                    if data[sub] >= 3 and data[sub + 1] == 0x01:
                        loop = data[sub + 2] | (data[sub + 3] << 8)
                while data[pos] != 0:
                    pos += 1 + data[pos]
                pos += 1
        elif marker == 0x2C:  # 图像描述符
            left = int.from_bytes(data[pos + 1:pos + 3], "little")
            top = int.from_bytes(data[pos + 3:pos + 5], "little")
            fw = int.from_bytes(data[pos + 5:pos + 7], "little")
            fh = int.from_bytes(data[pos + 7:pos + 9], "little")
            flags = data[pos + 9]
            pos += 10
            if flags & 0x80:
                n = 3 * (1 << ((flags & 7) + 1))
                tables.append(data[pos:pos + n])
                pos += n
            pos += 1  # LZW 最小码长
            while data[pos] != 0:
                pos += 1 + data[pos]
            pos += 1
            frames.append([left, top, fw, fh])
            gce = pending or {"delay_ms": 0, "disposal": 0, "transparency_flag": 0, "transparency_index": None}
            delays_ms.append(gce["delay_ms"])
            disposals.append(gce["disposal"])
            trans_flags.append(gce["transparency_flag"])
            trans_indices.append(gce["transparency_index"])
            pending = None
        elif marker == 0x3B:  # 文件结束
            break
        else:
            raise RuntimeError("GIF 块结构无法识别：偏移 %d 标记 0x%02X" % (pos, marker))
    return {
        "width": width, "height": height, "loop": loop, "tables": tables,
        "distinct_tables": len(set(tables)), "frames": len(frames),
        "delays_ms": delays_ms, "disposals": disposals,
        "transparency_flags": trans_flags, "transparency_indices": trans_indices,
        "frame_boxes": frames,
    }


def validate_gif(path: Path, collect_frames: bool = False) -> dict:
    """重新打开 GIF，逐项核对规格、透明背景与帧内容，返回校验信息；任何一项失败抛 RuntimeError。

    collect_frames=True 时在返回字典附加 frames_rgba（全部帧 288×288 RGBA，alpha 只有 0 与 255）。
    检查项：288×288、N_FRAMES 帧、每帧 50ms、总 N_FRAMES×50ms、loop=0、disposal=2、透明标志与透明索引一致、
    全部帧颜色表内容一致、透明蒙版恒定且四角透明、中心像素不透明、帧间有运动。palette_colors 为
    全部帧不透明像素实际出现的不重复 RGB 数（不含透明索引），palette_table_entries 为色表条目数。
    """
    if not path.exists():
        raise RuntimeError("GIF 不存在：%s" % path)
    struct = inspect_gif_structure(path)
    errors = []
    if (struct["width"], struct["height"]) != (SIZE, SIZE):
        errors.append("尺寸 %dx%d 不是 %dx%d" % (struct["width"], struct["height"], SIZE, SIZE))
    if struct["frames"] != N_FRAMES:
        errors.append("帧数 %d ≠ %d" % (struct["frames"], N_FRAMES))
    if any(d != FRAME_MS for d in struct["delays_ms"]):
        errors.append("存在非 %dms 的帧延时：%s" % (FRAME_MS, struct["delays_ms"]))
    if sum(struct["delays_ms"]) != N_FRAMES * FRAME_MS:
        errors.append("总时长 %dms ≠ %dms" % (sum(struct["delays_ms"]), N_FRAMES * FRAME_MS))
    if struct["loop"] != 0:
        errors.append("loop=%r（应为 0 无限循环）" % (struct["loop"],))
    if any(d != 2 for d in struct["disposals"]):
        errors.append("存在非 disposal=2 的帧：%s" % (struct["disposals"],))
    if not all(f == 1 for f in struct["transparency_flags"]):
        errors.append("存在未声明透明色的帧：%s" % (struct["transparency_flags"],))
    if set(i for i in struct["transparency_indices"] if i is not None) != {TRANSPARENT_INDEX}:
        errors.append("透明索引不一致：%s" % (struct["transparency_indices"],))
    if struct["distinct_tables"] != 1:
        errors.append("颜色表内容不一致（%d 张不同调色板），会导致帧间闪色" % struct["distinct_tables"])
    if not struct["tables"]:
        errors.append("GIF 中没有颜色表")

    durations = []
    frames_rgba = []
    used_rgb_colors = set()
    alpha_sets = set()
    transparent_masks = set()
    transparent_counts = []
    corners_ok = True
    mid_opaque = True
    with Image.open(path) as im:
        if im.format != "GIF":
            errors.append("文件格式 %s 不是 GIF" % im.format)
        n = getattr(im, "n_frames", 1)
        if n != N_FRAMES:
            errors.append("解码帧数 %d ≠ %d" % (n, N_FRAMES))
        if im.info.get("loop") != 0:
            errors.append("Pillow 读取 loop=%r（应为 0）" % (im.info.get("loop"),))
        for idx in range(n):
            im.seek(idx)
            durations.append(int(im.info.get("duration", 0)))
            rgba = im.convert("RGBA")
            frames_rgba.append(rgba)
            alpha = rgba.getchannel("A")
            hist = alpha.histogram()
            alpha_sets.add(tuple(v for v in range(256) if hist[v] > 0))
            transparent_counts.append(hist[0])
            transparent_masks.add(alpha.point(lambda v: 255 if v == 0 else 0).tobytes())
            if any(alpha.getpixel(pt) != 0 for pt in ((0, 0), (SIZE - 1, 0), (0, SIZE - 1), (SIZE - 1, SIZE - 1))):
                corners_ok = False
            if alpha.getpixel((SIZE // 2, SIZE // 2)) != 255:
                mid_opaque = False
            pixels = rgba.get_flattened_data() if hasattr(rgba, "get_flattened_data") else rgba.getdata()
            for r, g, b, a in pixels:
                if a:
                    used_rgb_colors.add((r, g, b))
    if any(d != FRAME_MS for d in durations):
        errors.append("Pillow 读取的帧时长异常：%s" % (durations,))
    if sum(durations) != N_FRAMES * FRAME_MS:
        errors.append("Pillow 读取的总时长 %dms ≠ %dms" % (sum(durations), N_FRAMES * FRAME_MS))
    if alpha_sets != {(0, 255)}:
        errors.append("帧 alpha 不是只有 0/255 两档：%s" % (sorted(alpha_sets),))
    if len(transparent_masks) != 1:
        errors.append("各帧透明区域不一致（透明蒙版有 %d 种）" % len(transparent_masks))
    if not corners_ok:
        errors.append("至少一帧的陶牌四角不是透明的")
    if not mid_opaque:
        errors.append("至少一帧的中心像素不是不透明的")
    if TRANSPARENT_PLACEHOLDER in used_rgb_colors:
        errors.append("不透明像素出现透明占位色 %s，说明调色板映射错误" % (TRANSPARENT_PLACEHOLDER,))
    if len(frames_rgba) >= 2:
        # RGBA 图像的 getbbox 默认只看 alpha 通道；两帧 alpha 分布相同会误判为无运动，这里先合成到 RGB 底再比较。
        if ImageChops.difference(composite_on(frames_rgba[0], LIGHT_BG),
                                 composite_on(frames_rgba[N_FRAMES // 2], LIGHT_BG)).getbbox() is None:
            errors.append("首帧与中间帧完全相同，未检测到动画变化")
    if errors:
        raise RuntimeError("GIF 自检失败：" + "；".join(errors))
    entries = len(struct["tables"][0]) // 3 if struct["tables"] else 0
    meta = {
        "width": struct["width"], "height": struct["height"], "format": "GIF",
        "frames": struct["frames"], "frame_duration_ms": FRAME_MS, "durations_ms_all_equal": True,
        "total_duration_ms": sum(struct["delays_ms"]),
        "fps": round(N_FRAMES * 1000.0 / sum(struct["delays_ms"]), 3),
        "loop": struct["loop"], "disposal": 2, "optimize": True,
        "has_transparency": all(f == 1 for f in struct["transparency_flags"]),
        "transparency_indices": sorted({i for i in struct["transparency_indices"] if i is not None}),
        "alpha_values": sorted({a for s in alpha_sets for a in s}),
        "transparent_mask_constant": len(transparent_masks) == 1,
        "transparent_pixels": transparent_counts[0] if transparent_counts else 0,
        "opaque_pixels": SIZE * SIZE - (transparent_counts[0] if transparent_counts else 0),
        "corners_transparent": corners_ok, "center_opaque": mid_opaque,
        "palette_colors": len(used_rgb_colors),
        "palette_table_entries": entries,
        "palette_tables": len(struct["tables"]),
        "distinct_palette_tables": struct["distinct_tables"],
        "shared_palette": struct["distinct_tables"] == 1,
        "frame_boxes": struct["frame_boxes"],
        "bytes": path.stat().st_size, "size_kb": round(path.stat().st_size / 1024.0, 1),
        "size_mb": round(path.stat().st_size / (1024.0 * 1024.0), 3),
    }
    if collect_frames:
        meta["frames_rgba"] = frames_rgba
    return meta


def composite_on(frame_rgba: Image.Image, bg_rgb) -> Image.Image:
    """把 RGBA 帧叠在不透明纯色底 bg_rgb 上，返回 RGB 图；透明像素显示底色。不修改输入帧。"""
    base = Image.new("RGBA", frame_rgba.size, tuple(bg_rgb) + (255,))
    return Image.alpha_composite(base, frame_rgba).convert("RGB")


def continuity_metrics(frames_rgba: list[Image.Image]) -> dict:
    """计算全部相邻帧与末帧→首帧的平均绝对像素差（0–255），返回各项统计。

    比较前把每帧合成到浅色底；透明区域固定不变，叠底颜色不影响差值。seam 是末帧到第 0 帧的差，
    其余相邻步不含接缝；接缝与普通步接近说明旋转与呼吸的周期函数在循环处连续、无停顿。
    """
    rgb_frames = [composite_on(f, LIGHT_BG) for f in frames_rgba]
    diffs = []
    for i in range(len(rgb_frames)):
        a = rgb_frames[i]
        b = rgb_frames[(i + 1) % len(rgb_frames)]
        diffs.append(sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3.0)
    non_wrap = diffs[:-1]
    mean_adj = sum(non_wrap) / len(non_wrap) if non_wrap else 0.0
    seam = diffs[-1] if diffs else 0.0
    return {
        "frame_diffs_mean_abs": [round(v, 4) for v in diffs],
        "adjacent_mean": round(mean_adj, 4),
        "adjacent_min": round(min(non_wrap), 4) if non_wrap else 0.0,
        "adjacent_max": round(max(non_wrap), 4) if non_wrap else 0.0,
        "first_step_0_to_1": round(diffs[0], 4) if diffs else 0.0,
        "last_step_before_seam": round(diffs[-2], 4) if len(diffs) > 1 else 0.0,
        "seam_last_to_0": round(seam, 4),
        "seam_over_adjacent_mean": round(seam / mean_adj, 3) if mean_adj else 0.0,
    }


def rotation_metrics(frames_rgba: list[Image.Image]) -> dict:
    """用金黄主星屑的像素质心核对旋转方向与每帧角度步进，返回角度序列、步进增量与最大偏差。

    筛选条件只匹配 #FFD56E 金黄（高红、高绿、低蓝），不匹配桃橙 #E19A4D、兰花粉或奶油白；
    屏幕坐标 y 向下，角度 atan2(dy, dx) 递增即顺时针。每帧质心相对 CENTER 求角度；
    星轨每个循环转 ORBIT_TURNS 圈，因此每帧步进期望值为 360×ORBIT_TURNS/N_FRAMES（当前 15°）。
    """
    angles = []
    for f in frames_rgba:
        xs = ys = w = 0.0
        for y in range(SIZE):
            for x in range(SIZE):
                r, g, b, a = f.getpixel((x, y))
                if a >= 128 and r >= 205 and g >= 175 and b <= 170 and r - b >= 70 and g - b >= 50:
                    xs += x
                    ys += y
                    w += 1.0
        if w == 0:
            raise RuntimeError("未找到金黄主星屑像素，无法核对旋转方向")
        mx, my = xs / w, ys / w
        ang = math.degrees(math.atan2(my - CENTER[1] * OUT_SCALE, mx - CENTER[0] * OUT_SCALE)) % 360.0
        angles.append(ang)
    deltas = [(angles[(i + 1) % N_FRAMES] - angles[i]) % 360.0 for i in range(N_FRAMES)]
    expected = 360.0 * ORBIT_TURNS / N_FRAMES
    deviations = [((d - expected + 180.0) % 360.0) - 180.0 for d in deltas]
    return {
        "gold_spark_angles_deg": [round(a, 2) for a in angles],
        "step_deltas_deg": [round(d, 2) for d in deltas],
        "expected_step_deg": expected,
        "max_step_error_deg": round(max(abs(v) for v in deviations), 2),
        "clockwise": all(0.0 < d < 180.0 for d in deltas),
    }


def edge_metrics(frames_rgba: list[Image.Image]) -> dict:
    """统计陶牌不透明边界像素的颜色与纯白/纯黑残留，返回边缘检查数据。

    边界像素定义为四邻域中至少有一个透明像素的不透明像素；坐标取自第 0 帧（校验阶段已确认全部帧
    透明蒙版相同）。逐帧取这些坐标的颜色，统计均值、最亮/最暗值与纯白（各通道≥245）、
    纯黑（各通道≤10）像素数量，用于确认外扩填色没有产生黑白描边。
    """
    first = frames_rgba[0]
    coords = []
    for y in range(SIZE):
        for x in range(SIZE):
            if first.getpixel((x, y))[3] != 255:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if nx < 0 or ny < 0 or nx >= SIZE or ny >= SIZE or first.getpixel((nx, ny))[3] == 0:
                    coords.append((x, y))
                    break
    sum_rgb = [0, 0, 0]
    white = black = 0
    brightest = (0, 0, 0)
    darkest = (255, 255, 255)
    for f in frames_rgba:
        for x, y in coords:
            c = f.getpixel((x, y))[:3]
            sum_rgb[0] += c[0]
            sum_rgb[1] += c[1]
            sum_rgb[2] += c[2]
            if c[0] >= 245 and c[1] >= 245 and c[2] >= 245:
                white += 1
            if c[0] <= 10 and c[1] <= 10 and c[2] <= 10:
                black += 1
            if sum(c) > sum(brightest):
                brightest = c
            if sum(c) < sum(darkest):
                darkest = c
    total = max(1, len(coords) * len(frames_rgba))
    return {
        "boundary_pixels_per_frame": len(coords),
        "boundary_samples": total,
        "boundary_mean_rgb": [round(v / total, 1) for v in sum_rgb],
        "boundary_brightest_rgb": list(brightest),
        "boundary_darkest_rgb": list(darkest),
        "white_fringe_pixels": white,
        "black_fringe_pixels": black,
    }


# ---------------------------------------------------------------------------
# 九、仓库外预览图：浅/深底上的 96px、40px 与放大帧
# ---------------------------------------------------------------------------
_LABEL_FONTS: dict[int, object] = {}


def label_font(size: int):
    """返回预览标签用的 ASCII 字体对象（按字号缓存）；内置默认字体无中文，只写数字与英文避免方框。"""
    if size not in _LABEL_FONTS:
        try:
            _LABEL_FONTS[size] = ImageFont.load_default(size=size)
        except Exception:
            _LABEL_FONTS[size] = ImageFont.load_default()
    return _LABEL_FONTS[size]


def _write_sheet(frames_rgba: list[Image.Image], bg, title_fill, label_fill, title: str,
                 cols: int, src_size: int, zoom: int, gap_x: int, gap_y: int, label_h: int,
                 name: str, preview_dir: Path, written: list[str]) -> None:
    """把全部帧合成到底色并排成网格预览图，写入 preview_dir/name；src_size 是每格实际尺寸，zoom 为最近邻放大倍率。"""
    display = src_size * zoom
    rows = (len(frames_rgba) + cols - 1) // cols
    margin = 16
    title_h = 30
    width = margin * 2 + cols * display + (cols - 1) * gap_x
    height = title_h + rows * (display + label_h) + (rows - 1) * gap_y + margin
    canvas = Image.new("RGB", (width, height), bg)
    draw = ImageDraw.Draw(canvas)
    draw.text((margin, 9), title, font=label_font(11), fill=title_fill)
    for i, f in enumerate(frames_rgba):
        comp = composite_on(f, bg)
        if src_size != f.size[0]:
            comp = comp.resize((src_size, src_size), Image.Resampling.LANCZOS)
        if zoom > 1:
            comp = comp.resize((display, display), Image.Resampling.NEAREST)
        r, c = divmod(i, cols)
        x = margin + c * (display + gap_x)
        y = title_h + r * (display + label_h + gap_y)
        canvas.paste(comp, (x, y))
        draw.text((x + 2, y + display + 2), "%02d" % i, font=label_font(9 if display <= 40 else 10), fill=label_fill)
    canvas.save(preview_dir / name, format="PNG", optimize=True)
    written.append(name)


def write_previews(frames_rgba: list[Image.Image], preview_dir: Path, report: dict) -> list[str]:
    """输出关键帧原图与 4x 放大图、浅/深底预览与全帧拼图、report.json 到仓库外 preview_dir；返回文件名列表。"""
    preview_dir.mkdir(parents=True, exist_ok=True)
    written: list[str] = []
    # 48 帧为一周期：取 0、1/4、1/2、3/4 四处，分别对应最淡最小、回升、最实最大、再淡出。
    key_indices = [0, 12, 24, 36]

    # 关键帧高清原图（288×288 RGBA，保留透明）与按页面 96px 显示等效的 4x 最近邻预览（浅底，便于检查圆角与像素边缘）。
    for idx in key_indices:
        name = "frame-%02d.png" % idx
        frames_rgba[idx].save(preview_dir / name, format="PNG", optimize=True)
        written.append(name)
    for idx in key_indices:
        comp = composite_on(frames_rgba[idx], LIGHT_BG)
        big = comp.resize((PREVIEW_SIZE * 4, PREVIEW_SIZE * 4), Image.Resampling.NEAREST)
        name = "frame-%02d-light-4x.png" % idx
        big.save(preview_dir / name, format="PNG", optimize=True)
        written.append(name)

    # 浅色/深色底预览：关键帧分别按页面 96px 显示等效、40px 显示等效、40px 显示等效再放大 4 倍三种方式呈现。
    for bg_name, bg in (("light", LIGHT_BG), ("dark", DARK_BG)):
        if bg_name == "light":
            title_fill, sub_fill = (58, 42, 84), (106, 94, 128)
        else:
            title_fill, sub_fill = (237, 231, 247), (178, 168, 198)
        comp96 = [composite_on(frames_rgba[i], bg).resize((PREVIEW_SIZE, PREVIEW_SIZE), Image.Resampling.LANCZOS) for i in key_indices]
        comp40 = [c.resize((40, 40), Image.Resampling.LANCZOS) for c in comp96]
        comp40x4 = [c.resize((160, 160), Image.Resampling.NEAREST) for c in comp40]
        width, height = 800, 506
        canvas = Image.new("RGB", (width, height), bg)
        d = ImageDraw.Draw(canvas)
        d.text((40, 16), "page-loader.gif  -  %s background  #%02X%02X%02X" % (
            bg_name.upper(), bg[0], bg[1], bg[2]), font=label_font(16), fill=title_fill)
        d.text((40, 42),
               "key frames 00 / 12 / 24 / 36   |   rows: 96 px actual, 40 px actual, 40 px actual enlarged 4x (nearest)",
               font=label_font(11), fill=sub_fill)
        d.text((40, 64), "96 px actual", font=label_font(11), fill=title_fill)
        for i, img in enumerate(comp96):
            x, y = 40 + i * 124, 82
            canvas.paste(img, (x, y))
            d.text((x + 2, y + 100), "%02d" % key_indices[i], font=label_font(10), fill=sub_fill)
        d.text((40, 208), "40 px actual", font=label_font(11), fill=title_fill)
        for i, img in enumerate(comp40):
            x, y = 40 + i * 60, 226
            canvas.paste(img, (x, y))
            d.text((x + 2, y + 44), "%02d" % key_indices[i], font=label_font(9), fill=sub_fill)
        d.text((40, 292), "40 px actual, enlarged 4x (nearest neighbor, showing real 40 px pixels)",
               font=label_font(11), fill=title_fill)
        for i, img in enumerate(comp40x4):
            x, y = 40 + i * 180, 310
            canvas.paste(img, (x, y))
            d.text((x + 2, y + 164), "%02d  (40 -> 160 px)" % key_indices[i], font=label_font(9), fill=sub_fill)
        name = "%s-preview.png" % bg_name
        canvas.save(preview_dir / name, format="PNG", optimize=True)
        written.append(name)

    # 全部 N_FRAMES 帧按 96px / 40px 显示等效的拼图（各含浅/深底），以及 40px 显示等效的 3x 最近邻放大拼图。
    for bg_name, bg in (("light", LIGHT_BG), ("dark", DARK_BG)):
        if bg_name == "light":
            title_fill, label_fill = (58, 42, 84), (106, 94, 128)
        else:
            title_fill, label_fill = (237, 231, 247), (178, 168, 198)
        _write_sheet(frames_rgba, bg, title_fill, label_fill,
                     "all %d frames  -  96 px actual  -  %s bg  -  50 ms per frame" % (N_FRAMES, bg_name),
                     6, PREVIEW_SIZE, 1, 8, 16, 15, "%s-sheet-96.png" % bg_name, preview_dir, written)
        _write_sheet(frames_rgba, bg, title_fill, label_fill,
                     "all %d frames  -  40 px actual  -  %s bg  -  50 ms per frame" % (N_FRAMES, bg_name),
                     12, 40, 1, 8, 12, 13, "%s-sheet-40.png" % bg_name, preview_dir, written)
        _write_sheet(frames_rgba, bg, title_fill, label_fill,
                     "all %d frames  -  40 px actual enlarged 3x (nearest)  -  %s bg" % (N_FRAMES, bg_name),
                     8, 40, 3, 10, 14, 14, "%s-sheet-40-zoom.png" % bg_name, preview_dir, written)

    report_path = preview_dir / "report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    written.append("report.json")
    return written


# ---------------------------------------------------------------------------
# 十、命令行入口
# ---------------------------------------------------------------------------
def build_parser():
    """构造命令行参数解析器：--check 只校验已有 GIF；--out / --preview-dir 可覆盖默认输出与仓库外预览目录。"""
    parser = argparse.ArgumentParser(
        description="生成星屑小站页面加载旋转 GIF（288×288 高清源图、CSS 显示 96px、48 帧 × 50ms、2.4 秒循环，透明软陶陶牌，纯 Python + Pillow 几何绘制）。",
        epilog="示例：python scripts/generate_page_loader_gif.py；python scripts/generate_page_loader_gif.py --check",
    )
    parser.add_argument("--check", action="store_true", help="只重新打开并校验已有 GIF，不重新绘制")
    parser.add_argument("--out", default=str(OUT_PATH), help="GIF 输出路径（默认 assets/gif/page-loader.gif）")
    parser.add_argument("--preview-dir", default=str(PREVIEW_DIR), help="仓库外预览目录（默认 ROOT.parent/_tmp/page-loader-preview）")
    return parser


def ensure_preview_outside_repo(preview_dir: Path) -> None:
    """确认预览目录不在仓库目录内；违反时退出，避免预览图混入站点资源。"""
    root_res = ROOT.resolve()
    prev_res = preview_dir.resolve()
    try:
        prev_res.relative_to(root_res)
    except ValueError:
        return
    raise SystemExit("预览目录必须位于仓库外（当前解析到仓库内）：%s" % preview_dir)


def main(argv=None) -> int:
    """命令行主流程：解析参数 → 校验或渲染 → 保存并重新打开自检 → 输出预览与摘要；返回进程退出码。"""
    args = build_parser().parse_args(argv)
    out_path = Path(args.out).expanduser().resolve()
    preview_dir = Path(args.preview_dir).expanduser().resolve()
    ensure_preview_outside_repo(preview_dir)

    if args.check:
        meta = validate_gif(out_path, collect_frames=False)
        print("GIF 自检通过：%s" % out_path)
        print("规格：%d×%d · %d 帧 · %dms/帧 · %dms · %.3ffps · loop=%s · disposal=2 · 透明索引=%s · %.1f KB" % (
            meta["width"], meta["height"], meta["frames"], meta["frame_duration_ms"], meta["total_duration_ms"],
            meta["fps"], meta["loop"], meta["transparency_indices"], meta["size_kb"]))
        return 0

    tile_rgb, tile_mask = build_tile_base()
    frames_big = [render_frame(idx, tile_rgb) for idx in range(N_FRAMES)]
    frames96, mask96_bin = downscale_frames(frames_big, tile_mask)
    saved = save_gif_budget(frames96, mask96_bin, out_path)
    meta = validate_gif(out_path, collect_frames=True)
    frames_rgba = meta.pop("frames_rgba")
    continuity = continuity_metrics(frames_rgba)
    rotation = rotation_metrics(frames_rgba)
    edges = edge_metrics(frames_rgba)

    if not saved["budget_ok"]:
        print("警告：GIF 体积 %.1fKB 超过 %dKB 目标，已保留最少色数的结果。" % (
            saved["bytes"] / 1024.0, SIZE_BUDGET // 1024))
    if continuity["seam_last_to_0"] > max(continuity["adjacent_max"] * 1.35 + 0.5, 0.8):
        print("警告：末帧→首帧像素差 %.4f 高于普通相邻帧上限 %.4f，请检查周期函数。" % (
            continuity["seam_last_to_0"], continuity["adjacent_max"]))

    report = {
        "script": "scripts/generate_page_loader_gif.py",
        "output": str(out_path),
        "constraints": {
            "engine": "Python stdlib + Pillow only; no AI images, no external images, no fonts, no emoji",
            "design_size": [DESIGN, DESIGN], "output_size": [SIZE, SIZE], "supersample": K, "draw_canvas": [DRAW, DRAW],
            "frames": N_FRAMES, "frame_ms": FRAME_MS, "cycle_seconds": round(N_FRAMES * FRAME_MS / 1000.0, 3),
            "fps": round(1000.0 / FRAME_MS, 3),
            "transparent_index": TRANSPARENT_INDEX, "transparent_placeholder": list(TRANSPARENT_PLACEHOLDER),
            "orbit_center": list(CENTER), "orbit_radius": ORBIT_RADIUS,
            "center_star_radius": STAR_RADIUS, "breath_scale": [BREATH_MIN, BREATH_MAX],
            "breath_alpha": [BREATH_ALPHA_MIN, BREATH_ALPHA_MAX],
            "center_motif": "site-shell.js logoSvg concave four-point logo with two dots",
            "sparkle_count": len(SPARKLES),
            "motion": {"orbit_direction": "clockwise in screen coordinates (angle increases with frame index)",
                       "orbit_turns_per_cycle": ORBIT_TURNS, "center_star_breaths_per_cycle": 1,
                       "orbit_seconds_per_turn": round(N_FRAMES * FRAME_MS / (1000.0 * ORBIT_TURNS), 3),
                       "breath_seconds_per_cycle": round(N_FRAMES * FRAME_MS / 1000.0, 3)},
        },
        "saved": saved,
        "gif_validation": meta,
        "continuity": continuity,
        "rotation": rotation,
        "edges": edges,
    }
    written = write_previews(frames_rgba, preview_dir, report)

    print("已生成：%s" % out_path)
    print("规格：%d×%d · %d 帧 · %dms/帧 · %dms · %.3ffps · loop=%s · disposal=2 · 透明背景 · 实际用色 %d（色表 %d 项，含透明索引）" % (
        meta["width"], meta["height"], meta["frames"], meta["frame_duration_ms"], meta["total_duration_ms"],
        meta["fps"], meta["loop"], meta["palette_colors"], meta["palette_table_entries"]))
    print("体积：%.1f KB（目标 ≤ %dKB：%s；尝试：%s）" % (
        meta["size_kb"], SIZE_BUDGET // 1024, "是" if saved["budget_ok"] else "否",
        " → ".join("%d 色/%.1fKB" % (a["colors"], a["bytes"] / 1024.0) for a in saved["attempts"])))
    print("自检：帧数=%d、总时长=%dms、每帧=%dms、loop=%s、透明索引=%s、透明像素=%d、alpha=%s、四角透明=%s、调色板表一致=%s" % (
        meta["frames"], meta["total_duration_ms"], meta["frame_duration_ms"], meta["loop"],
        meta["transparency_indices"], meta["transparent_pixels"], meta["alpha_values"],
        meta["corners_transparent"], meta["shared_palette"]))
    print("连续性：相邻帧平均差=%.4f（范围 %.4f–%.4f），首步(0→1)=%.4f，末步(倒数第2→末帧)=%.4f，末帧→首帧=%.4f（为平均的 %.2f 倍）" % (
        continuity["adjacent_mean"], continuity["adjacent_min"], continuity["adjacent_max"],
        continuity["first_step_0_to_1"], continuity["last_step_before_seam"],
        continuity["seam_last_to_0"], continuity["seam_over_adjacent_mean"]))
    print("旋转：金黄主星屑每步角度 %s°，最大步进偏差 %.2f°（期望 %.2f°），顺时针=%s" % (
        " / ".join("%.1f" % d for d in rotation["step_deltas_deg"]), rotation["max_step_error_deg"],
        rotation["expected_step_deg"], rotation["clockwise"]))
    print("边缘：每帧边界像素 %d 个，纯白残留 %d、纯黑残留 %d，边界平均色 %s" % (
        edges["boundary_pixels_per_frame"], edges["white_fringe_pixels"], edges["black_fringe_pixels"],
        edges["boundary_mean_rgb"]))
    print("预览：%s（%s）" % (preview_dir, "、".join(written)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
