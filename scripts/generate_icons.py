# -*- coding: utf-8 -*-
"""maomaowang.top ·「星屑软陶徽章」全站原创图标生成脚本（第二阶段起纳入主站仓库）。

设计说明（先看这里再改代码）：
- 这套图标是「软陶徽章」：每枚都有圆角小陶牌、上浅下深的紫色系渐变和深色底沿；
  图案使用粗圆的奶油白线条、几何色块和四角星高光，四角星呼应站标，紫/粉/薄荷/杏橙取自 site-system.css 的 --mm-* token。
- 所有形状都由下面 Python + Pillow 的几何绘制代码原创画出，不使用字体/emoji/外链素材/AI 图片。
- 绘制时先在 384×384 画布（96 设计坐标 × 4 倍超采样）上画，再 LANCZOS 缩到 96×96 RGBA PNG；
  96px 文件在网页上分别按 24/32/48px 显示都是高分辨率，透明圆角可直接叠在亮/暗卡片上。

如何重新生成（主站正式脚本，输出到仓库根目录的 assets/icons/）：
    python scripts/generate_icons.py                     # 重新生成全部 107 枚 96×96 RGBA PNG
    python scripts/generate_icons.py --only tower        # 只重画一枚（可写完整 slug 或唯一短名）
    python scripts/generate_icons.py --only icon-game-go # 精确重画一枚
    python scripts/generate_icons.py --scale 2           # 可选：另存 192px 检查大图到仓库外的 _tmp/icons-preview/icons-192/
脚本只依赖 Pillow（本地开发环境；线上只交付生成的 PNG），不联网、不读取图片素材，也不改 HTML/CSS/JS。
只重画一枚后记得递增引用页的 site-icons.js?v=（及其它受影响缓存版本）并同步 sw.js 的 CACHE_NAME。
"""
# ============================================================================
# 给第一次读本脚本的人：文件结构、现状核对与改动范围
# ----------------------------------------------------------------------------
# 一、这个文件在网站里的位置
#   站点页面里的原创图标全部来自本脚本输出的 assets/icons/<slug>.png。Python 只在本地生成 PNG 时运行，
#   线上只交付图片，访问页面不会执行本脚本。site-icons.js 负责把旧 emoji 映射成 slug 并生成 <img>，各页面引用它。
#   因此改图标只改变 PNG 图片内容，不会改 HTML/CSS/JS；反过来改本脚本也不会自动更新页面文案。
# 二、文件从上到下的五个部分
#   1) 常量与色板：PALETTES 的 8 套陶牌配色；CREAM/GOLD/PINK/MINT 等图案常用色；坐标工具 rgb()/mix()/s()
#   2) Painter：给 Pillow 加一层包装，所有坐标统一用 0–96 的“设计坐标”，内部乘 K=4 换算到 384×384 超采样画布
#   3) clay_tile()：画每枚图标共用的圆角陶牌底（深色底沿 + 上浅下深渐变 + 左上柔光），按色板名缓存
#   4) @icon(slug, 色板名) 装饰的 107 个独立绘图函数：每个只负责在陶牌上画自己的图案；BUILDERS 记录登记顺序
#   5) 导出：ICON_TITLES 中文名表、render_icon()/generate_all() 与命令行入口（--only / --scale）
# 三、现状核对（2026-12-27 只读审计，不改任何行为）
#   · 当前登记 107 枚图标，与 assets/icons/ 下 107 个 PNG、ICON_TITLES 的 107 个键一致。
#   · 每个 @icon 函数的说明以函数首行 docstring 为主，函数体内再用 # 注释讲绘制细节。Python 的 docstring 是字符串 token，
#     去注释等价校验不会忽略它，所以本轮只新增 # 注释、不改任何已有 docstring 文本；旧 docstring 与代码有出入时，
#     注释以代码现状为准；docstring 与实现不一致时以函数体内的说明与代码为准。
#   · --only 不是模糊搜索：先要求是完整 slug；不是的话按“子串包含”找候选，恰好一个才采用，0 个或多个都报错退出并列出候选/全部 slug。
#   · --scale 2 的 192px 大图写到 ROOT.parent/_tmp/icons-preview/icons-192/（仓库的父目录下的 _tmp，不是系统临时目录，也不进仓库）；
#     默认 scale=1 才写仓库 assets/icons/。脚本没有输出自检断言（只靠 render_icon 对未知 slug 抛 KeyError），改完要靠人眼/大图检查。
#   · 文件头提到的版本同步：当前页面引用为 site-icons.css?v=3 与 site-icons.js?v=1，sw.js 里也有图标预缓存条目与 CACHE_NAME。
#     只有真正改了 PNG 内容才按维护流程递增；本轮纯注释改动不碰任何版本号。
# ============================================================================
from __future__ import annotations

import argparse
import math
from pathlib import Path

from PIL import Image, ImageDraw

# ---------------------------------------------------------------------------
# 基础常量与颜色工具
# ---------------------------------------------------------------------------
# ROOT 是仓库根目录：本文件位于 scripts/ 下，所以取 parent.parent；下面的 assets/icons 与仓库外预览目录都由它推算。
ROOT = Path(__file__).resolve().parent.parent
# 尺寸约定：FINAL=96 是网站实际使用的 PNG 边长（页面按 24/32/48px 显示，2x/3x 屏也清晰）；
#   K=4 是“超采样”倍率：先在 4 倍大的 384×384 画布（DRAW）上按设计坐标画，再用 LANCZOS 缩到 96×96，边缘因此平滑无锯齿。
#   改 FINAL 或 K 会同时改变所有图标的输出尺寸与坐标换算，必须同步 CSS、页面引用与 sw.js，不要只改这里。
FINAL = 96          # 网站实际拿到的 PNG 边长（px）
K = 4               # 超采样倍率：96 → 384 画布，最后 LANCZOS 缩回 96
DRAW = FINAL * K


def rgb(value: str):
    """把 #RRGGBB 转成 Pillow 需要的整数 RGB 三元组。"""
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    """在两色间线性插值，t=0 取 a，t=1 取 b；用于陶牌从顶部到下方做轻微明暗渐变。"""
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


# 色板：top 是陶牌上部亮面，base 是下部主色，rim 是最底下的深色陶土边，hi 是少量高光/点缀色。
# 这些中间色均由站点的 --mm-brand / --mm-accent / --mm-mint / --mm-warn 等色系延展，适合亮暗两套表面。
# PALETTES 的 8 套色板：violet（紫罗兰）、grape（葡萄紫，整体最深）、orchid（兰花紫粉）、mint（薄荷）、
#   apricot（杏橙）、amber（琥珀金）、berry（莓红）、sky（天蓝）。图标函数通过 @icon(slug, "色板名") 选用其中一套。
#   每套虽然都带了 hi（亮色点缀），但当前代码只读取 top/base/rim（见 clay_tile）；hi 目前只是备查数据，没有绘制代码引用它。
#   想让某枚图标用上 hi，可在该图标函数里写 rgb(PALETTES["色板名"]["hi"])（那属于改行为，需要重新生成并检查画面）。
PALETTES = {
    "violet":  {"top": "#A083EA", "base": "#7656C8", "rim": "#473189", "hi": "#D7C6FF"},
    "grape":   {"top": "#7663D6", "base": "#5143A8", "rim": "#2F236B", "hi": "#BEB0FF"},
    "orchid":  {"top": "#F09AD0", "base": "#D368AF", "rim": "#8E3774", "hi": "#FFD3EB"},
    "mint":    {"top": "#66D2BE", "base": "#2AA58F", "rim": "#13675D", "hi": "#BEF5E8"},
    "apricot": {"top": "#F6C272", "base": "#E19A4D", "rim": "#9A5B29", "hi": "#FFE6B2"},
    "amber":   {"top": "#F6BD56", "base": "#D99138", "rim": "#925423", "hi": "#FFE8A6"},
    "berry":   {"top": "#EC83A1", "base": "#CB547E", "rim": "#862D50", "hi": "#FFC8DA"},
    "sky":     {"top": "#85B0F2", "base": "#5D86DE", "rim": "#36509E", "hi": "#CDE0FF"},
}

# 图案常用色：奶油白是主笔触，深梅色用于小孔/眼睛/小字般的小符号（不是文字），其余为少量糖果色点缀。
CREAM = rgb("#FFF6E7")
PAPER = rgb("#FFEED2")
GOLD = rgb("#FFD56E")
GOLD_DEEP = rgb("#E7A83D")
GOLD_LIGHT = rgb("#FFF0B8")
PINK = rgb("#FFB1D3")
PINK_DEEP = rgb("#E779B1")
MINT = rgb("#9BEFD9")
MINT_DEEP = rgb("#176C62")
TEAL_DARK = rgb("#15645B")
LILAC = rgb("#D7C3FF")
PLUM = rgb("#342346")
PLUM_DEEP = rgb("#251932")
SILVER = rgb("#ECEAF8")
SILVER_RIM = rgb("#A29DC4")
BRONZE = rgb("#F4A66F")
BRONZE_RIM = rgb("#B2603C")
SKY_LIGHT = rgb("#C6E5FF")
TONGUE = rgb("#F07699")
# 上面这些是“图案层”的常用色（不是陶牌色板）：CREAM 奶油白（主笔触/眼白/高光/星屑），PAPER 暖纸色（分层/阴影），
#   GOLD / GOLD_DEEP / GOLD_LIGHT 金色三阶（深、中、浅），PINK / PINK_DEEP 莓粉两阶，MINT / MINT_DEEP / TEAL_DARK 薄荷与深青，
#   LILAC 淡紫，PLUM / PLUM_DEEP 深梅（眼睛、线条、窗孔、孔洞等“深色信息”），SILVER / SILVER_RIM、BRONZE / BRONZE_RIM 预留未用，
#   SKY_LIGHT 浅蓝（眼泪/冰），TONGUE 莓粉（蛇信子）。不同图标复用同一常量，全站配色才一致。


def s(value: float) -> int:
    """96 设计坐标 → 超采样画布像素坐标。"""
    # 所有绘图函数里的坐标都是 0–96 的“设计坐标”（与最终 96px 成品 1:1 对应，可带小数），进 Painter 后统一乘 K=4 画到 384 画布。
    return int(round(value * K))


class Painter:
    """一个很小的 Pillow 画笔包装：所有坐标都用 0–96 的设计单位，内部自动乘超采样倍率。"""

    def __init__(self, image: Image.Image):
        self.image = image
        self.draw = ImageDraw.Draw(image)

    def rounded(self, box, radius, fill, outline=None, width=0):
        """画圆角矩形；radius 是设计像素，width 是描边设计像素。"""
        # box=(左, 上, 右, 下) 用设计坐标；四角圆角半径统一为 radius；width=0 表示不描边，fill=None 表示只描边。
        self.draw.rounded_rectangle(tuple(s(x) for x in box), radius=s(radius), fill=fill, outline=outline, width=s(width) if width else 0)

    def rect(self, box, fill):
        """画普通直角矩形（用于像素风塔身的阶梯块）。"""
        # 直角实心矩形，不支持描边与圆角；像素阶梯、像素星点与色条都用它。
        self.draw.rectangle(tuple(s(x) for x in box), fill=fill)

    def ellipse(self, box, fill=None, outline=None, width=0):
        """画椭圆/正圆；box=(左,上,右,下)。"""
        # box 是外接矩形（设计坐标）；fill 填实、outline 描边、width 描边宽度；不传 fill 就只画空心轮廓线。
        self.draw.ellipse(tuple(s(x) for x in box), fill=fill, outline=outline, width=s(width) if width else 0)

    def dot(self, cx, cy, radius, fill):
        """以 (cx,cy) 为圆心画实心圆点。"""
        # 内部转成外接方框 (cx-r, cy-r, cx+r, cy+r) 再调 ellipse；圆点直径 = 2×radius 设计像素。
        self.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=fill)

    def poly(self, points, fill):
        """画实心多边形；points 为 [(x,y), …]。"""
        # 顶点按给出顺序连接并自动首尾闭合；fill 只能是纯色（渐变/半透明高光由 clay_tile 的图层或调用方叠层完成）。
        self.draw.polygon([(s(x), s(y)) for x, y in points], fill=fill)

    def stroke(self, points, fill, width):
        """画粗圆头折线：Pillow 的 joint='curve' 让拐角圆润，两端再补圆帽。"""
        # width 是设计像素线宽；端点坐标是圆帽的圆心（半径 = 线宽的一半），所以实际着色会比顶点坐标多伸出半个线宽。
        pts = [(s(x), s(y)) for x, y in points]
        w = s(width)
        self.draw.line(pts, fill=fill, width=w, joint="curve")
        r = w / 2
        for x, y in (pts[0], pts[-1]):
            self.draw.ellipse((x - r, y - r, x + r, y + r), fill=fill)

    def arc(self, box, start, end, fill, width):
        """画不闭合圆弧，角度按 Pillow 规则：0° 向右、顺时针增大。"""
        # start/end 是角度（度），从 start 顺时针画到 end；arc 不会自动闭合、两端是平头，
        #   要圆头就由调用方在端点补 dot（本文件里很多声波、光芒、锁梁都是“arc + 端点圆帽”组合出来的）。
        self.draw.arc(tuple(s(x) for x in box), start=start, end=end, fill=fill, width=s(width))

    def star4(self, cx, cy, radius, fill, inner=0.30):
        """本站的四角星母题：四个长尖角 + 四个很短的凹角，和站标/像素塔防的闪光呼应。"""
        # 8 个顶点从正上方（-90°）起顺时针交替排布：偶数顶点在 radius、奇数顶点在 radius×inner；
        #   inner=0.30 是默认凹度（改大更胖、改小更尖），四个长尖角朝上/右/下/左。半径是外尖角到圆心的距离。
        pts = []
        for i in range(8):
            angle = -math.pi / 2 + i * math.pi / 4
            r = radius if i % 2 == 0 else radius * inner
            pts.append((cx + math.cos(angle) * r, cy + math.sin(angle) * r))
        self.poly(pts, fill)

    def plus(self, cx, cy, arm, thick, fill):
        """圆角加号/小闪点：两个圆角短条叠起来，用于提示火花的像素感。"""
        # 横条与竖条都以 (cx,cy) 为中心：臂长 arm 决定半长，臂粗 thick 决定宽度，圆角半径取 thick/2 让四端成半圆。
        self.rounded((cx - arm, cy - thick / 2, cx + arm, cy + thick / 2), thick / 2, fill)
        self.rounded((cx - thick / 2, cy - arm, cx + thick / 2, cy + arm), thick / 2, fill)


# ---------------------------------------------------------------------------
# 陶牌底座：每枚图标共用同一个函数，保证圆角、底沿厚度、渐变方向一致
# ---------------------------------------------------------------------------
# 陶牌底按色板缓存：键是色板名，值是 4 元组 (rim_mask 底沿蒙版, rim 底沿颜色, face_layer 正面渐变图层, gloss 左上高光图层)。
#   同一套色板被多枚图标使用时只算一次渐变与蒙版；缓存里的图层只读，clay_tile 每次都新建一张透明画布再把它们贴上去。
_GRADIENT_CACHE = {}


def clay_tile(palette_name: str) -> tuple[Image.Image, Painter]:
    """生成一块透明圆角陶牌，返回 RGBA 画布与画笔；图案在返回后由各图标函数画上去。"""
    # palette_name 必须是 PALETTES 的键（未知色板名会 KeyError）；返回的 Painter 绑定新画布，供图标函数直接绘制。
    #   陶牌几何（设计坐标 0–96）：深色底沿是圆角矩形 (5,9)-(91,94)、r=26，比正面向下错开 5、下缘多露 4，形成软陶的厚度；
    #   正面是圆角矩形 (5,4)-(91,90)、r=26，填 y=4→90 的 top→base 竖直渐变；左上高光椭圆 (14,8)-(72,35) 为白色 alpha=22，用正面蒙版裁掉溢出部分。
    #   合成顺序：先 paste 底沿（rim_mask 为蒙版）→ alpha_composite 正面渐变 → alpha_composite 左上高光。下面的 image 每次新建，所以各图标互不污染。
    pal = PALETTES[palette_name]
    key = palette_name
    if key not in _GRADIENT_CACHE:
        top, base, rim = rgb(pal["top"]), rgb(pal["base"]), rgb(pal["rim"])
        # ① 先画略微向下错开的深色底沿，形成软陶徽章有厚度的手作感。
        rim_mask = Image.new("L", (DRAW, DRAW), 0)
        ImageDraw.Draw(rim_mask).rounded_rectangle((s(5), s(9), s(91), s(94)), radius=s(26), fill=255)
        # ② 陶牌正面从顶部亮色渐变到下方主色，全部由 Python 逐行插值，不使用任何图片素材。
        grad = Image.new("RGB", (DRAW, DRAW), base)
        gd = ImageDraw.Draw(grad)
        y0, y1 = s(4), s(90)
        for yy in range(DRAW):
            t = min(1.0, max(0.0, (yy - y0) / max(1, y1 - y0)))
            gd.line([(0, yy), (DRAW, yy)], fill=mix(top, base, t))
        face_layer = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
        face_mask = Image.new("L", (DRAW, DRAW), 0)
        ImageDraw.Draw(face_mask).rounded_rectangle((s(5), s(4), s(91), s(90)), radius=s(26), fill=255)
        face_layer.paste(grad, (0, 0), face_mask)
        # ③ 左上角一抹很淡的柔光，像站点的紫色光晕，也让小块面更有软陶质感。
        gloss = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
        ImageDraw.Draw(gloss).ellipse((s(14), s(8), s(72), s(35)), fill=(255, 255, 255, 22))
        # 用陶牌正面的圆角 mask 裁切高光，保证透明角落里不会漏出半透明色。
        ga = gloss.getchannel("A")
        ga = Image.composite(ga, Image.new("L", (DRAW, DRAW), 0), face_mask)
        gloss.putalpha(ga)
        _GRADIENT_CACHE[key] = (rim_mask, rim, face_layer, gloss)
    rim_mask, rim, face_layer, gloss = _GRADIENT_CACHE[key]
    image = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
    image.paste(rim, (0, 0), rim_mask)
    image.alpha_composite(face_layer)
    image.alpha_composite(gloss)
    return image, Painter(image)


# ---------------------------------------------------------------------------
# 下面每个 @icon 函数就是一枚原创图案（当前 107 枚）。每个函数只接收 Painter，全部用 0–96 设计坐标绘制。
# 读图顺序建议：每枚图标“画什么、关键形状与配色”先看函数首行 docstring，逐层绘制细节看函数体内的 # 注释；
#   绘制顺序基本是“从后层到前层”（先大块底色/轮廓，再高光、五官、星星），后画的会盖住先画的。
#   docstring 是字符串 token，注释升级不改写它；与代码有出入的旧措辞以函数体内的说明与代码为准。
# ---------------------------------------------------------------------------
# 图标登记表：slug → {"tile": 陶牌色板名, "draw": 绘图函数}。Python 3.7+ 的 dict 保留插入顺序，
#   所以登记顺序 = 源码里 @icon 出现的顺序；generate_all() 的全量生成顺序与 ICON_TITLES 的排列都按它来。
BUILDERS = {}


def icon(name, tile):
    """装饰器：登记一个图标 slug 与陶牌颜色，稍后按 slug 单独重画/导出。"""
    # name 是图标 slug，同时决定输出文件名 assets/icons/<slug>.png 和 site-icons.js 里的引用名；
    #   tile 是 PALETTES 的键（写错要到真正绘制时才会 KeyError）。内部 register() 登记后原样返回 fn、不做包装，
    #   所以每个绘图函数在 Python 里仍是普通函数。重复的 slug 会静默覆盖前一个，新增图标时注意别重名。
    def register(fn):
        BUILDERS[name] = {"tile": tile, "draw": fn}
        return fn
    return register


# ============================ 作品与站内功能 ============================
@icon("icon-feature-tower", "apricot")
def tower(p):
    """共鸣之塔：像素阶梯塔身 + 粉色小旗；阶梯方块呼应塔防像素美术。"""
    # 旗杆与旗面
    p.stroke([(48, 22), (48, 39)], CREAM, 4)
    p.poly([(50, 23), (69, 29), (50, 35)], PINK)
    p.star4(69, 28.5, 4, GOLD_LIGHT)
    # 像素阶梯塔冠：三个垛口与正中高台，边角略留像素台阶感
    p.rect((32, 39, 40, 47), CREAM)
    p.rect((44, 37, 52, 47), CREAM)
    p.rect((56, 39, 64, 47), CREAM)
    p.rounded((35, 45, 61, 70), 3, PAPER)
    # 右侧/底部的深杏色阴影块，像素块面显得有厚度
    p.rect((56, 47, 61, 68), rgb("#E8B46F"))
    p.rounded((28, 65, 68, 77), 4, CREAM)
    p.rounded((32, 68, 64, 74), 3, PAPER)
    # 塔窗与拱门（深梅色，无文字）
    p.rounded((42, 49, 46, 56), 2, PLUM)
    p.rounded((51, 49, 55, 56), 2, PLUM)
    p.rounded((43, 60, 53, 72), 4, PLUM)
    # 少量像素小星点
    p.rect((23, 26, 27, 30), GOLD_LIGHT)
    p.rect((72, 57, 76, 61), PAPER)
    p.rect((27, 32, 29, 34), PAPER)


@icon("icon-feature-toolbox", "sky")
def toolbox(p):
    """Baigong 工具袋：圆角手提工具盒，金色搭扣与薄荷小闪点。"""
    # 提手：半圆粗线 + 两端圆帽
    p.arc((35, 24, 61, 53), 180, 360, GOLD_LIGHT, 6)
    p.stroke([(35, 40), (35, 42)], GOLD_LIGHT, 6)
    p.stroke([(61, 40), (61, 42)], GOLD_LIGHT, 6)
    # 盒体与盒盖（不同奶油色分层）
    p.rounded((21, 41, 75, 73), 9, CREAM)
    p.rounded((21, 41, 75, 55), 9, PAPER)
    p.rounded((23, 54, 73, 58), 2, rgb("#D8B98C"))
    p.rounded((27, 48, 69, 50.8), 1.4, rgb("#E2C89A"))
    # 金色搭扣和钥匙孔
    p.rounded((41, 50, 55, 63), 4, GOLD)
    p.rounded((44.5, 54, 51.5, 58), 1.5, PLUM)
    p.rounded((46.3, 56, 49.7, 61), 1.6, PLUM)
    # 四角星和右侧小铆钉
    p.star4(70, 30, 6, GOLD_LIGHT)
    p.dot(67, 65, 2.2, rgb("#8DCBE9"))


@icon("icon-feature-planet", "grape")
def planet(p):
    """太阳系 3D：奶油色环带绕过莓粉星球，右上有小星。"""
    # 先画绕行星的椭圆光环（后半圈），再画星球本体，最后补前半圈形成遮挡。
    def ring_points(start, end):
        pts = []
        for i in range(49):
            a = math.radians(start + (end - start) * i / 48)
            x, y = math.cos(a) * 34, math.sin(a) * 15
            rot = math.radians(-24)
            pts.append((48 + x * math.cos(rot) - y * math.sin(rot), 50 + x * math.sin(rot) + y * math.cos(rot)))
        return pts
    p.stroke(ring_points(0, 360), GOLD, 5)
    p.dot(48, 48, 23, PINK)
    # 星球下部略深一层的莓粉色阴影 + 左上奶油高光
    p.ellipse((30, 42, 70, 71), fill=rgb("#E485B6"))
    p.ellipse((28, 32, 60, 56), fill=PINK)
    p.stroke([(31, 36), (36, 33)], PINK, 2.2)
    p.arc((30, 30, 63, 61), 195, 255, rgb("#FFE3F1"), 3.2)
    p.stroke(ring_points(0, 180), GOLD_LIGHT, 6)
    p.star4(69, 25, 7, CREAM)
    p.dot(24, 27, 2.2, GOLD_LIGHT)
    p.dot(75, 61, 2, LILAC)


@icon("icon-feature-voice", "orchid")
def voice(p):
    """网页念文字 / 麦克风测试共用：奶油话筒 + 金色声波 + 粉色拾音头；硬件麦克风卡片复用同一枚。"""
    # 两侧声波弧线（右二左一），用粗圆头弧线表现“在发声”
    p.arc((64, 32, 82, 52), -55, 55, GOLD_LIGHT, 4)
    p.arc((70, 26, 90, 58), -48, 48, GOLD_LIGHT, 3.4)
    p.arc((15, 33, 32, 51), 125, 235, PAPER, 4)
    # 话筒支架与底座
    p.arc((31, 31, 65, 64), 0, 180, CREAM, 5)
    p.stroke([(48, 63), (48, 72)], CREAM, 5)
    p.rounded((34, 70, 62, 77), 3.5, CREAM)
    p.rounded((39, 72, 57, 74.3), 1.1, PAPER)
    # 话筒胶囊和拾音孔
    p.rounded((39, 20, 57, 53), 9, CREAM)
    p.rounded((42, 25, 54, 36), 5, PAPER)
    for yy in (39, 44):
        p.stroke([(43.5, yy), (52.5, yy)], PINK_DEEP, 2.3)
    p.star4(27, 57, 4.5, GOLD_LIGHT)


@icon("icon-feature-lab", "mint")
def lab(p):
    """实验/顺手小东西：奶油锥形烧瓶盛粉色药水，泡泡由下往上冒。"""
    # 玻璃瓶颈与圆口沿
    p.rounded((41, 22, 55, 47), 4, CREAM)
    p.rounded((36, 19, 60, 27), 3.5, PAPER)
    # 锥形瓶体：用圆角多边形近似，底部再垫一个奶油圆角条让轮廓柔和
    p.poly([(40, 37), (56, 37), (74, 68), (77, 75), (72, 81), (24, 81), (19, 75), (22, 68)], CREAM)
    p.rounded((20, 71, 76, 82), 6, CREAM)
    p.poly([(41, 32), (55, 32), (70, 64), (26, 64)], PAPER)
    # 粉色药水与液面高光
    p.poly([(26, 62), (70, 62), (72, 70), (75, 74), (70, 78), (26, 78), (21, 74), (24, 70)], PINK)
    p.stroke([(31, 68), (43, 68)], rgb("#FFD7EA"), 3)
    # 气泡：大小错落，颜色在奶油/金/粉之间变化
    p.dot(63, 35, 4.2, GOLD_LIGHT)
    p.dot(71, 25, 2.8, CREAM)
    p.dot(65, 46, 2.3, PAPER)
    p.star4(25, 45, 4, GOLD)


@icon("icon-feature-home", "violet")
def home(p):
    """个人主页：粉色屋顶 + 奶油小屋 + 金色烟囱，给渲染演示页里的“个人主页”用。"""
    p.rounded((59, 21, 69, 41), 2.5, GOLD)
    # 屋顶：圆角人字形，下面垫一小条深紫阴影表现叠纸感
    p.stroke([(16, 47), (48, 20), (80, 47)], PLUM, 10)
    p.stroke([(16, 47), (48, 20), (80, 47)], PINK, 7)
    p.rounded((25, 44, 71, 77), 7, CREAM)
    p.rounded((26, 46, 70, 51), 3, PAPER)
    p.rounded((41, 55, 55, 77), 4, PLUM)
    p.dot(51.5, 66, 1.8, GOLD)
    p.star4(24, 29, 5.5, GOLD_LIGHT)


# ============================ 八款小游戏 ============================
@icon("icon-game-guess", "sky")
def guess(p):
    """猜数字：两颗奶油骰子，深梅色点数是唯一“数字”信息，不用文字。"""
    p.rounded((22, 26, 49, 53), 8, PAPER)
    p.dot(31, 35, 3.1, PLUM)
    p.dot(40, 44, 3.1, PLUM)
    p.dot(40, 35, 2.2, PINK_DEEP)
    # 前面的大骰子稍向右下错开，形成手放的层次
    p.rounded((45, 42, 74, 71), 9, CREAM)
    for cx, cy in ((52, 49), (67, 49), (59.5, 56.5), (52, 64), (67, 64)):
        p.dot(cx, cy, 3.2, PLUM)
    p.star4(72, 29, 6, GOLD_LIGHT)


@icon("icon-game-typing", "violet")
def typing(p):
    """打字测试 / 输入设备：奶油键盘、圆角键帽，少数键帽用粉/金/薄荷点缀。"""
    # 两行共 11 个键帽（第一行 6 个、第二行 5 个）：每 3 个键帽里只有 1 个用点缀色（keys_colors：粉/金/薄荷/蓝紫/奶油/浅紫），
    #   其余统一填深紫 rgb("#6F58B8")，避免 24px 下颜色太花；底部深紫圆角条是空格键，右侧 GOLD_LIGHT 小圆点是状态指示灯。
    p.rounded((15, 31, 81, 68), 9, CREAM)
    p.rounded((17, 59, 79, 66), 4, PAPER)
    keys_colors = [PINK, GOLD, MINT, rgb("#9AA7EB"), CREAM, rgb("#BFAAFF")]
    for row, yy in enumerate((37, 46)):
        count = 6 if row == 0 else 5
        start = 22 if row == 0 else 25
        for i in range(count):
            xx = start + i * 9.4
            col = rgb("#6F58B8") if (i + row) % 3 != 0 else keys_colors[(i + row) % len(keys_colors)]
            p.rounded((xx, yy, xx + 6.4, yy + 5.8), 1.8, col)
    p.rounded((34, 55, 62, 61), 2.8, rgb("#6F58B8"))
    p.dot(68, 58, 1.6, GOLD_LIGHT)


@icon("icon-game-merge", "berry")
def merge(p):
    """2048 数字合并：两块小软糖一路汇入带四角星的大块，表达“相同数字撞到一起”。"""
    p.rounded((18, 24, 39, 45), 7, PAPER)
    p.star4(28.5, 34.5, 5.2, PINK_DEEP)
    p.rounded((22, 53, 43, 74), 7, PINK)
    p.star4(32.5, 63.5, 5.2, CREAM)
    # 两条短短的汇入光线
    p.stroke([(39, 52), (46, 48)], GOLD_LIGHT, 3.2)
    p.stroke([(43, 41), (50, 42)], GOLD_LIGHT, 3.2)
    p.rounded((45, 35, 77, 67), 12, rgb("#FFCB75"))
    p.rounded((49, 39, 73, 63), 9, GOLD_LIGHT)
    p.star4(61, 51, 12, PLUM)
    p.star4(61, 51, 5.5, GOLD_LIGHT)
    p.star4(75, 27, 4.5, CREAM)


@icon("icon-game-snake", "mint")
def snake(p):
    """贪吃蛇：奶油色小蛇卷成 S 形，深青外描边保证在薄荷陶牌上仍清楚。"""
    body = [(24, 72), (39, 72), (54, 68), (64, 59), (61, 49), (50, 43), (38, 39), (34, 30), (41, 23), (55, 21), (66, 27)]
    p.stroke(body, TEAL_DARK, 14)
    p.stroke(body, CREAM, 9.5)
    # 小蛇背上的几块粉色斑点
    for cx, cy, rr in ((27, 72, 2.4), (43, 70.5, 2.4), (57, 64.5, 2.4), (38.3, 35, 2.4), (46, 24, 2.2)):
        p.dot(cx, cy, rr, PINK)
    # 头部圆润的小眼睛与吐出的粉色信子
    p.ellipse((56, 18, 77, 36), fill=CREAM)
    p.dot(67, 25, 2.3, PLUM_DEEP)
    p.star4(55, 26, 2.2, CREAM)
    p.stroke([(76, 28), (82, 29), (79, 33)], TONGUE, 2.1)
    p.star4(24, 31, 4.5, GOLD_LIGHT)


@icon("icon-game-fish", "grape")
def fish(p):
    """大鱼吃小鱼：一条莓粉圆鱼带着金鳍，前方小气泡里藏一颗小星。"""
    # 鱼尾与上下鱼鳍（深金边让块面更立体）
    p.poly([(27, 49), (12, 34), (15, 49), (12, 65)], PINK)
    p.poly([(40, 35), (48, 23), (56, 36)], GOLD)
    p.poly([(42, 63), (51, 73), (56, 62)], GOLD_DEEP)
    # 大鱼身体与浅色肚皮
    p.ellipse((24, 31, 69, 68), fill=PINK)
    p.ellipse((28, 50, 67, 68), fill=rgb("#FFD2E2"))
    p.arc((27, 31, 66, 66), 200, 258, rgb("#FFD8EB"), 3)
    # 眼睛、腮线、微笑与气泡
    p.dot(57, 45, 5.4, CREAM)
    p.dot(58.2, 45, 2.8, PLUM)
    p.arc((36, 40, 53, 56), 65, 135, PINK_DEEP, 2.3)
    p.dot(73, 34, 3.2, GOLD_LIGHT)
    p.dot(79, 24, 1.9, CREAM)
    p.star4(72, 62, 4.2, GOLD_LIGHT)


@icon("icon-game-gomoku", "apricot")
def gomoku(p):
    """五子棋：暖木色陶牌上的粗网格与一深一浅两颗圆润棋子。"""
    line_col = rgb("#FFE9C4")
    for pos in (28, 48, 68):
        p.stroke([(pos, 20), (pos, 76)], line_col, 2.7)
        p.stroke([(20, pos), (76, pos)], line_col, 2.7)
    # 深梅棋子带淡紫月牙高光；奶油棋子带暖金边，棋盘线从棋子下面穿过。
    p.dot(40, 40, 11.5, PLUM_DEEP)
    p.arc((31, 30, 48, 48), 195, 265, rgb("#7860B4"), 2.8)
    p.dot(57, 57, 11.5, GOLD_DEEP)
    p.dot(57, 57, 9.3, CREAM)
    p.arc((49, 49, 64, 64), 200, 262, rgb("#FFFFFF"), 2.4)
    p.star4(74, 23, 4, CREAM)


@icon("icon-game-tictactoe", "grape")
def tictactoe(p):
    """井字棋：深紫陶牌上的 3×3 奶油细网格，左上粗 X 与正中圆环 O，右上金色四角星、薄荷/粉/金小星屑。"""
    # 棋盘：四条竖线与四条横线围出 3×3 格；网格线用淡紫 LILAC，比奶油白的 X/O 细一号，
    #   24px 下仍能看出九宫格，又不跟棋子抢眼。
    grid = LILAC
    for xx in (19, 37.67, 56.33, 75):
        p.stroke([(xx, 22), (xx, 78)], grid, 2.2)
    for yy in (22, 40.67, 59.33, 78):
        p.stroke([(19, yy), (75, yy)], grid, 2.2)
    # X（左上格）：两条交叉粗线，先垫一层稍向右下错开的深梅色阴影（露出细边，像软陶压印），再叠奶油白。
    shadow = rgb("#3A2B78")
    x_lines = ([(21.9, 24.9), (34.7, 37.7)], [(34.7, 24.9), (21.9, 37.7)])
    for line in x_lines:
        p.stroke([(x + 0.9, y + 1.2) for x, y in line], shadow, 4.9)
    for line in x_lines:
        p.stroke(line, CREAM, 4.4)
    # O（正中格）：粗圆环，同样先垫深色阴影再画奶油白环；左上补一小段白色月牙高光。
    p.ellipse((40, 43.5, 56, 59.5), outline=shadow, width=5.0)
    p.ellipse((39, 42.4, 55, 58.4), outline=CREAM, width=4.6)
    p.arc((41.4, 44.8, 50.2, 53.6), 190, 258, rgb("#FFFFFF"), 1.7)
    # 右上角金色四角星呼应站标；左上/右侧三枚星屑用薄荷、粉、暖金点缀。
    p.star4(79.5, 19.5, 4.6, GOLD_LIGHT)
    p.dot(14.8, 30, 2.1, MINT)
    p.dot(14.8, 39.5, 1.6, PINK)
    p.dot(82, 37, 1.9, GOLD_LIGHT)


@icon("icon-game-chess", "violet")
def chess(p):
    """国际象棋：奶油棋子剪影 + 金色项圈，保留棋类优雅但不使用 emoji 棋子。"""
    # 棋子头部、颈肩、裙身与底座分层绘制，底部留较宽圆角底座。
    p.dot(48, 28, 10.2, CREAM)
    p.ellipse((36, 33, 60, 65), fill=CREAM)
    p.poly([(38, 45), (58, 45), (66, 67), (30, 67)], CREAM)
    p.rounded((24, 67, 72, 80), 6, CREAM)
    p.rounded((30, 70, 66, 74), 2, PAPER)
    # 金色项圈和胸前一枚小四角星，右下暖色阴影让棋子更立体。
    p.rounded((36, 42, 60, 49), 3.5, GOLD)
    p.rounded((42, 44, 54, 46.5), 1.2, GOLD_LIGHT)
    p.star4(48, 58, 5, PLUM)
    p.arc((28, 70, 66, 81), 20, 150, rgb("#E7D8FB"), 2.5)
    p.star4(71, 25, 5.5, GOLD_LIGHT)


@icon("icon-game-go", "orchid")
def go(p):
    """围棋：深梅与奶油两颗圆润棋子斜叠，像刚落到棋罐边的一对黑白子。"""
    p.dot(39, 56, 19.5, PLUM_DEEP)
    p.arc((24, 42, 49, 71), 200, 270, rgb("#7764B0"), 3)
    p.dot(56, 43, 19.5, rgb("#D88C74"))
    p.dot(56, 42, 18, CREAM)
    p.arc((40, 27, 69, 56), 205, 265, rgb("#FFFFFF"), 3)
    # 顶部高光小星与底部弧线表现棋子圆润
    p.star4(32, 30, 5.5, GOLD_LIGHT)
    p.star4(70, 69, 3.5, GOLD)
    p.arc((24, 43, 66, 76), 20, 70, rgb("#F2C5D4"), 2.2)


@icon("icon-game-airplane", "sky")
def airplane(p):
    """飞机棋：天空蓝陶牌上的奶油白软陶小飞机（机身/主翼/尾翼/圆窗），左上迷你骰子、左下跑道点线，右上金色四角星与星屑。"""
    # 深蓝落影：机身/主翼/尾翼先按 (1.6, 2.0) 向右下错开画一层，让软陶小飞机“浮”在陶牌上。
    shadow = rgb("#3A55A8")
    p.stroke([(49.6, 71.6), (49.6, 33)], shadow, 15.0)
    p.poly([(49.6, 48), (24.6, 62), (28.6, 69), (49.6, 57), (70.6, 69), (74.6, 62)], shadow)
    p.poly([(49.6, 64.6), (37.6, 72.6), (40.6, 77.0), (49.6, 70.6), (58.6, 77.0), (61.6, 72.6)], shadow)
    # 机身胶囊（机头朝上，奶油白）；主翼/尾翼先垫一层暖纸色下缘再叠奶油白，做出陶土厚度。
    p.stroke([(48, 70), (48, 31)], CREAM, 14.4)
    wing = [(48, 46), (23, 60), (27, 67), (48, 55), (69, 67), (73, 60)]
    p.poly([(x, y + 1.8) for x, y in wing], rgb("#EFDDBE"))
    p.poly(wing, CREAM)
    tail = [(48, 63), (36, 71), (39, 75), (48, 69), (57, 75), (60, 71)]
    p.poly([(x, y + 1.5) for x, y in tail], rgb("#EFDDBE"))
    p.poly(tail, CREAM)
    # 机头粉色软陶条带（不写文字/标志）+ 深梅圆窗 + 金色玻璃与奶油高光。
    p.rounded((41.6, 28.6, 54.4, 33.2), 2.2, PINK)
    p.dot(48, 40.2, 5.4, PLUM)
    p.dot(48, 40.2, 3.5, GOLD_LIGHT)
    p.dot(46.6, 38.8, 1.1, CREAM)
    # 左上迷你骰子：奶油白方块 + 深梅斜排三点；深蓝落影与机身一致。
    p.rounded((13.6, 18.6, 29.6, 34.6), 5, shadow)
    p.rounded((12, 17, 28, 33), 5, CREAM)
    for dx, dy in ((17.4, 22.4), (20, 25), (22.6, 27.6)):
        p.dot(dx, dy, 1.85, PLUM)
    p.rounded((15.4, 19.4, 24.0, 21.4), 1.0, PAPER)
    # 左下跑道点线：两段金色短划 + 右下一点薄荷跑道灯；右侧两粒星屑。
    p.stroke([(15.5, 81.5), (23, 79.5)], GOLD_LIGHT, 2.6)
    p.stroke([(28, 77.5), (35, 75.6)], GOLD_LIGHT, 2.6)
    p.dot(74.6, 82.2, 1.9, MINT)
    p.star4(79.2, 21, 5.0, GOLD_LIGHT)
    p.dot(83.6, 37, 2.1, PINK)
    p.dot(86, 50.5, 1.5, CREAM)
    p.dot(15.4, 47, 1.8, MINT)


@icon("icon-game-monopoly", "berry")
def monopoly(p):
    """大富翁：莓红陶牌上的奶油白软陶小屋（金屋顶/粉门/深梅窗），左上迷你骰子、右侧地契小牌，右上金色四角星与星屑。"""
    # 落影统一用深莓色，先垫出让骰子/小屋/地契浮起的陶土厚度。
    shadow = rgb("#7E2D4E")
    p.poly([(15, 52), (41.5, 27), (68.5, 52)], shadow)
    p.rounded((22, 50, 62, 78), 6, shadow)
    # 左上迷你骰子（奶油白 + 深梅斜排三点）
    p.rounded((14, 19, 30, 35), 5, shadow)
    p.rounded((12.4, 17.4, 28.4, 33.4), 5, CREAM)
    for dx, dy in ((17.8, 22.8), (20.4, 25.4), (23.0, 28.0)):
        p.dot(dx, dy, 1.85, PLUM)
    p.rounded((15.8, 19.8, 24.4, 21.8), 1.0, PAPER)
    # 小屋：奶油墙体 + 金屋顶（左坡浅金高光、右坡深金压边）+ 莓粉屋檐与门。
    p.rounded((20, 48, 60, 76), 6, CREAM)
    p.rounded((23, 69.5, 57, 75), 2.6, PAPER)
    p.poly([(13, 50), (40, 25), (67, 50)], GOLD)
    p.stroke([(40, 29), (25, 45.5)], GOLD_LIGHT, 3.2)
    p.poly([(40, 25), (67, 50), (64.6, 50), (40, 28.2)], GOLD_DEEP)
    p.rounded((15.4, 47.2, 64.6, 51.6), 2.2, PINK)
    # 山墙小圆窗、两扇方窗（深梅窗芯 + 淡紫反光）、莓粉门与金色门把手。
    p.dot(40, 40.5, 4.0, PLUM)
    p.dot(40, 40.5, 2.1, GOLD_LIGHT)
    for wx in (24.2, 46.2):
        p.rounded((wx, 53.4, wx + 8.4, 61.6), 2.2, PLUM)
        p.rounded((wx + 1.6, 54.9, wx + 3.6, 56.6), 0.9, rgb("#9D7AC4"))
    p.rounded((34.6, 61, 45.4, 76), 4.2, PINK_DEEP)
    p.rounded((36.4, 62.8, 43.6, 73.4), 2.8, PINK)
    p.dot(43.2, 68.6, 1.35, GOLD_LIGHT)
    # 地契小牌（奶油纸面 + 金色标题条 + 淡金字段横条 + 莓粉火漆四角星）
    p.rounded((64.4, 54, 84.4, 82), 4.6, shadow)
    p.rounded((62.4, 52, 82.4, 80), 4.6, CREAM)
    p.rounded((66, 55.6, 79, 59.4), 1.6, GOLD_DEEP)
    p.rounded((66, 62.6, 77.6, 64.4), 0.9, rgb("#D9B27A"))
    p.rounded((66, 66.6, 74.6, 68.4), 0.9, rgb("#D9B27A"))
    p.star4(73.4, 73.2, 4.4, PINK_DEEP)
    # 右上金色四角星与三粒星屑
    p.star4(79.2, 20.4, 5.0, GOLD_LIGHT)
    p.dot(84.6, 38.4, 2.0, PINK)
    p.dot(13.4, 43.4, 1.8, GOLD_LIGHT)
    p.dot(86, 48, 1.4, CREAM)


@icon("icon-game-junqi", "mint")
def junqi(p):
    """军旗：薄荷陶牌上的抽象原创小旗——奶油旗杆与金球、金色波浪燕尾旗面，旗上奶油四角星与两条军衔横条（不用真实军徽）。"""
    # 旗面先垫深金错位落影（五点燕尾旗），再叠金色旗面；旗面高光由奶油四角星与两条军衔横条承担。
    p.poly([(33.6, 24.6), (83.6, 27.6), (74.6, 38.2), (84.6, 50.2), (33.6, 46.2)], GOLD_DEEP)
    p.poly([(32, 22), (82, 25), (73, 36), (83, 48), (32, 44)], GOLD)
    p.star4(51.4, 32.4, 5.4, CREAM)
    p.stroke([(44, 38.6), (71, 40.2)], CREAM, 2.3)
    p.stroke([(44, 42.2), (62, 43.2)], CREAM, 2.3)
    # 旗杆（深梅底 + 奶油面）、金色杆顶圆球、金色底座与高光；底座落影垫深青。
    p.rounded((19.4, 80, 41.4, 87), 3.6, rgb("#0F5A52"))
    p.stroke([(29, 19), (29, 80)], PLUM, 7.0)
    p.stroke([(29, 19), (29, 79)], CREAM, 4.0)
    p.dot(29, 18.4, 4.8, GOLD_LIGHT)
    p.rounded((18, 78, 40, 85), 3.6, GOLD)
    p.rounded((21, 79.6, 37, 81.8), 1.1, GOLD_LIGHT)
    # 右上角站标星与三粒星屑
    p.star4(80.4, 16.4, 4.2, GOLD_LIGHT)
    p.dot(14.4, 31, 2.2, CREAM)
    p.dot(14.4, 49.4, 1.6, PINK)
    p.dot(84.4, 63.4, 2.0, GOLD_LIGHT)


@icon("icon-game-xiangqi", "amber")
def xiangqi(p):
    """中国象棋：琥珀陶牌上的九宫棋盘线与两枚软陶圆子——红棕边“帅”与深梅边“将”，右上奶油四角星与星屑。"""
    # 九宫棋盘：圆角边框 + 3×3 宫格 + 两条对角斜线，用浅金细线压在最底层，不抢圆子的奶油面。
    board = rgb("#FFE2A2")
    p.rounded((15, 15, 81, 81), 9, None, outline=board, width=2.0)
    for pos in (31, 48, 65):
        p.stroke([(pos, 21.5), (pos, 74.5)], board, 1.9)
        p.stroke([(21.5, pos), (74.5, pos)], board, 1.9)
    p.stroke([(31, 31), (65, 65)], board, 1.9)
    p.stroke([(65, 31), (31, 65)], board, 1.9)

    # 自绘“帅/将”简化笔画（不依赖任何系统字体）：左“帅”五笔、右“将”按 丬+夕+寸 简化。
    def glyph_shuai(cx, cy):
        ink = rgb("#9E3D29")
        p.stroke([(cx - 6.9, cy - 4.3), (cx - 6.9, cy + 4.8)], ink, 2.3)   # 左竖
        p.stroke([(cx - 2.8, cy - 4.9), (cx + 7.1, cy - 4.9)], ink, 2.3)   # 巾·上横
        p.stroke([(cx - 2.8, cy - 4.9), (cx - 2.8, cy + 5.0)], ink, 2.3)   # 巾·左竖
        p.stroke([(cx + 7.1, cy - 4.9), (cx + 7.1, cy + 4.4), (cx + 5.7, cy + 5.0)], ink, 2.3)  # 巾·右竖钩
        p.stroke([(cx + 2.2, cy - 6.3), (cx + 2.2, cy + 6.3)], ink, 2.3)   # 巾·中竖

    def glyph_jiang(cx, cy):
        ink = PLUM_DEEP
        # 左“丬”：竖 + 点、提
        p.stroke([(cx - 6.6, cy - 5.6), (cx - 6.6, cy + 5.4)], ink, 2.3)
        p.dot(cx - 9.2, cy - 3.9, 1.35, ink)
        p.stroke([(cx - 9.2, cy + 4.6), (cx - 7.2, cy + 2.6)], ink, 2.1)
        # 右上“夕”：撇、横撇、点
        p.stroke([(cx + 1.9, cy - 6.0), (cx - 1.5, cy - 2.4)], ink, 2.1)
        p.stroke([(cx - 0.2, cy - 4.8), (cx + 6.9, cy - 4.9), (cx + 2.3, cy - 1.4)], ink, 2.1)
        p.dot(cx + 4.7, cy - 1.5, 1.3, ink)
        # 右下“寸”：横、竖钩、点
        p.stroke([(cx - 0.6, cy + 1.2), (cx + 7.9, cy + 1.2)], ink, 2.3)
        p.stroke([(cx + 3.9, cy - 0.7), (cx + 3.9, cy + 5.8), (cx + 5.6, cy + 5.1)], ink, 2.3)
        p.dot(cx + 7.0, cy + 3.4, 1.35, ink)

    # 两枚圆子的公共画法：暖褐落影 → 深色陶土外沿 → 亮一层的陶土身 → 奶油面 → 细环 → 左上高光弧。
    def piece(cx, cy, rim, body, ring, light):
        p.dot(cx + 1.1, cy + 1.7, 20.4, rgb("#7E4B1F"))
        p.dot(cx, cy, 19.3, rim)
        p.dot(cx - 0.2, cy - 0.4, 17.9, body)
        p.dot(cx, cy, 15.0, CREAM)
        p.ellipse((cx - 12.6, cy - 12.6, cx + 12.6, cy + 12.6), outline=ring, width=1.7)
        p.arc((cx - 16.4, cy - 16.4, cx + 16.4, cy + 16.4), 200, 248, light, 2.2)

    # 深梅“黑将”在右下先画，红棕“帅”在左上压住它的边缘。
    piece(60, 58.5, PLUM_DEEP, rgb("#3E2D56"), PLUM_DEEP, rgb("#7A639F"))
    glyph_jiang(60, 58.5)
    piece(35, 37, rgb("#8E3524"), rgb("#B55038"), rgb("#9E3D29"), rgb("#E08A6A"))
    glyph_shuai(35, 37)
    # 右上站标星与三粒星屑
    p.star4(80.4, 19.8, 4.8, CREAM)
    p.dot(84.6, 40.2, 1.9, PINK)
    p.dot(12.8, 62.4, 1.8, CREAM)
    p.dot(22, 83, 1.6, MINT)


@icon("icon-game-gamepad", "sky")
def gamepad(p):
    """游戏手柄：奶油圆润手柄、莓粉方向十字键、金色与薄荷按键。"""
    # 握把和主体用同色叠成一体；深色底影增加层次。
    p.rounded((19, 32, 77, 65), 16, rgb("#4170C8"))
    p.ellipse((23, 48, 46, 76), fill=rgb("#4170C8"))
    p.ellipse((50, 48, 73, 76), fill=rgb("#4170C8"))
    p.rounded((18, 30, 78, 63), 16, CREAM)
    p.ellipse((24, 46, 46, 73), fill=CREAM)
    p.ellipse((50, 46, 72, 73), fill=CREAM)
    p.rounded((26, 56, 44, 69), 7, PAPER)
    p.rounded((52, 56, 72, 69), 7, PAPER)
    # 左侧圆角十字键（莓粉），右侧金/薄荷/粉色圆按钮
    p.rounded((25, 44, 44, 52), 4, PINK_DEEP)
    p.rounded((30.5, 38, 38.5, 58), 4, PINK_DEEP)
    p.rounded((32.5, 41.5, 36.5, 54.5), 1.5, PINK)
    p.dot(59, 44, 4.3, GOLD)
    p.dot(68, 50, 4.3, MINT_DEEP)
    p.dot(68, 50, 3, MINT)
    p.dot(59, 44, 2.4, GOLD_LIGHT)
    p.dot(50, 43, 2.8, LILAC)
    p.rounded((43, 34, 53, 37), 1.5, PAPER)
    p.star4(74, 23, 5.5, GOLD_LIGHT)


# ============================ 个人角落 / 音乐 / 视频 ============================
@icon("icon-media-camera", "orchid")
def camera(p):
    """摄影与摄像头共用：奶油相机 + 莓粉镜头 + 金色闪光灯。"""
    # 顶部取景器凸起与机身
    p.rounded((32, 24, 56, 39), 6, PAPER)
    p.rounded((24, 28, 38, 35), 3, CREAM)
    p.rounded((18, 31, 78, 74), 11, CREAM)
    p.rounded((21, 61, 75, 72), 8, PAPER)
    p.rounded((24, 34, 72, 38), 2, rgb("#FFEFE4"))
    # 镜头：深梅外圈 + 莓粉镜片 + 两层奶油高光
    p.dot(48, 53, 15.2, PLUM)
    p.dot(48, 53, 10.4, PINK_DEEP)
    p.dot(48, 53, 6.5, rgb("#6B3A77"))
    p.dot(44, 49, 2.7, CREAM)
    p.arc((40, 45, 57, 62), 200, 260, rgb("#FFD4E8"), 2.3)
    # 金色闪光灯与小星
    p.dot(66, 42, 3.4, GOLD)
    p.star4(27, 28, 4.8, GOLD_LIGHT)
    p.rounded((26, 63, 38, 66), 1.5, rgb("#E4C9AB"))


@icon("icon-media-clapper", "violet")
def clapper(p):
    """视频作品：奶油场记板 + 莓粉拍板条与斜纹，放在紫色陶牌上。"""
    # 下板是暖奶油场记板，顶部留出铰链阴影
    p.rounded((19, 41, 77, 75), 8, CREAM)
    p.rounded((22, 44, 74, 48), 2, PAPER)
    p.rounded((22, 66, 74, 72), 5, rgb("#F2DDBF"))
    # 拍板条：莓粉底 + 三条奶油斜纹，限制在圆角条内部，不溢出
    p.rounded((18, 24, 78, 42), 6, PINK_DEEP)
    for x0 in (24, 42, 60):
        p.poly([(x0, 39), (x0 + 8.5, 27), (x0 + 15.5, 27), (x0 + 7, 39)], CREAM)
    p.rounded((20, 27, 76, 29), 1, rgb("#F5A7C8"))
    # 板身中央不放文字，放一枚金色四角星和两颗小铆钉
    p.star4(48, 58, 10.5, GOLD)
    p.star4(48, 58, 4.6, GOLD_LIGHT)
    p.dot(27, 58, 2.1, PINK_DEEP)
    p.dot(69, 58, 2.1, PINK_DEEP)
    p.star4(71, 20, 4.8, GOLD_LIGHT)


@icon("icon-media-music", "mint")
def music(p):
    """dizzylab 收藏：两枚相连的奶油八分音符，顶部横梁带暖金色。"""
    # 两根符杆与横梁（同一奶油色，横梁略微向右上抬起）
    p.stroke([(36, 61), (36, 28)], CREAM, 5.2)
    p.stroke([(68, 55), (68, 22)], CREAM, 5.2)
    p.poly([(34, 29), (70, 20), (70, 32), (34, 41)], GOLD_LIGHT)
    p.stroke([(36, 28), (68, 21.5)], GOLD_LIGHT, 5)
    # 两个倾斜的椭圆音符头（用圆润的椭圆叠出）
    p.ellipse((21, 54, 44, 70), fill=CREAM)
    p.ellipse((53, 48, 76, 64), fill=CREAM)
    p.arc((24, 57, 40, 68), 190, 250, GOLD_LIGHT, 2.4)
    p.arc((56, 51, 72, 62), 190, 250, GOLD_LIGHT, 2.4)
    p.star4(23, 35, 5.2, PINK)
    p.dot(78, 43, 2.5, GOLD_LIGHT)


# ============================ 硬件测试（共用图形也复用到游戏/提示） ============================
@icon("icon-hw-audio", "mint")
def audio(p):
    """音频分析：奶油喇叭 + 金色声波弧线 + 粉色低音点。"""
    # 喇叭箱与喇叭锥
    p.rounded((17, 36, 34, 60), 6, CREAM)
    p.poly([(31, 40), (49, 25), (53, 28), (53, 68), (49, 71), (31, 56)], CREAM)
    p.rounded((35, 39, 44, 57), 4, PAPER)
    # 由内到外的声波弧线，粗细略有主次
    p.arc((48, 34, 69, 62), -48, 48, GOLD_LIGHT, 4.2)
    p.arc((55, 25, 82, 71), -46, 46, GOLD, 3.8)
    p.dot(24, 31, 2.8, PINK)
    p.star4(72, 27, 3.6, PAPER)


@icon("icon-hw-flashlight", "grape")
def flashlight(p):
    """手电筒测试：奶油手电身体向右打出暖金锥形光束，按钮为莓粉。"""
    # 光束（暖金主束 + 浅奶油内束），在深紫底上很醒目
    p.poly([(47, 39), (84, 21), (84, 75), (47, 57)], GOLD)
    p.poly([(50, 43), (79, 29), (79, 67), (50, 53)], GOLD_LIGHT)
    # 手电身体与灯头
    p.rounded((16, 39, 43, 57), 8, CREAM)
    p.rounded((20, 42, 42, 46), 2, PAPER)
    p.rounded((38, 32, 53, 64), 7, CREAM)
    p.rounded((40, 35, 50, 61), 4, PAPER)
    # 按钮、尾绳孔与光点
    p.rounded((26, 34, 37, 40), 3, PINK_DEEP)
    p.dot(21, 48, 2.2, PLUM)
    p.star4(71, 48, 8.5, CREAM)
    p.dot(64, 26, 2.2, PINK)
    p.dot(77, 65, 2.1, PAPER)


@icon("icon-hw-sensors", "mint")
def sensors(p):
    """手机传感器：奶油外圈的指南针，深青表盘上金/粉双色指针。"""
    p.dot(48, 48, 27, CREAM)
    p.dot(48, 48, 21.5, TEAL_DARK)
    # 四个方向刻度
    for x1, y1, x2, y2 in ((48, 29, 48, 34), (48, 62, 48, 67), (29, 48, 34, 48), (62, 48, 67, 48)):
        p.stroke([(x1, y1), (x2, y2)], MINT, 3)
    # 指针北半金、南半粉，中心奶油圆点
    p.poly([(48, 27), (56, 50), (40, 50)], GOLD_LIGHT)
    p.poly([(48, 69), (56, 46), (40, 46)], PINK)
    p.dot(48, 48, 4.2, CREAM)
    p.dot(48, 48, 1.8, PLUM)
    p.star4(73, 23, 4.5, GOLD_LIGHT)


@icon("icon-hw-touch", "violet")
def touch(p):
    """触摸屏测试：圆头手指轻点，指尖外两圈金色/粉色涟漪。"""
    # 涟漪只画上半圆，避免被手掌挡住；以指尖 (48,25) 为圆心。
    p.arc((35, 10, 61, 38), 198, 342, GOLD_LIGHT, 3.8)
    p.arc((26, 3, 70, 45), 205, 335, PINK, 3.2)
    # 手掌：食指长胶囊 + 下方圆润手掌和左侧拇指，整体奶油色。
    p.rounded((39, 56, 67, 81), 12, CREAM)
    p.rounded((41, 24, 55, 67), 7, CREAM)
    p.ellipse((34, 55, 47, 72), fill=CREAM)
    p.rounded((52, 52, 60, 67), 4, PAPER)
    # 指尖淡粉指甲和掌纹小线
    p.rounded((44.5, 25.5, 51.5, 35), 3.5, PINK)
    p.stroke([(55, 55), (55, 63)], rgb("#D6C4EE"), 2)
    p.stroke([(61, 57), (61, 65)], rgb("#D6C4EE"), 2)
    p.star4(71, 70, 4, GOLD_LIGHT)


@icon("icon-hw-vibration", "grape")
def vibration(p):
    """震动测试 / 硬件大厅：奶油手机两侧各有金色震动弧线，屏幕内一颗粉星。"""
    # 左右各两段粗圆角弧线表示“嗡嗡”震动
    p.arc((18, 23, 38, 73), 118, 242, GOLD_LIGHT, 4)
    p.arc((9, 29, 31, 67), 122, 238, GOLD, 3.4)
    p.arc((58, 23, 78, 73), -62, 62, GOLD_LIGHT, 4)
    p.arc((65, 29, 87, 67), -58, 58, GOLD, 3.4)
    # 手机外壳与屏幕
    p.rounded((34, 19, 62, 77), 8.5, CREAM)
    p.rounded((38, 26, 58, 66), 4.5, PLUM)
    p.star4(48, 45, 8.5, PINK)
    p.star4(48, 45, 3.7, GOLD_LIGHT)
    p.rounded((45, 70, 51, 72.5), 1.3, GOLD)
    p.dot(48, 23, 1.4, PLUM)
    p.star4(68, 24, 4.2, PAPER)


@icon("icon-hw-screen", "sky")
def screen(p):
    """屏幕 / 全屏测试：奶油边框显示器，深梅屏幕里一颗莓粉四角星。"""
    p.rounded((16, 23, 80, 64), 9, CREAM)
    p.rounded((21, 28, 75, 59), 5.5, PLUM)
    p.star4(48, 43.5, 12, PINK)
    p.star4(48, 43.5, 5.2, GOLD_LIGHT)
    p.dot(68, 34, 1.8, MINT)
    p.dot(28, 52, 1.6, LILAC)
    # 支架与圆角底座
    p.rounded((43, 63, 53, 74), 3, PAPER)
    p.rounded((30, 72, 66, 80), 4.5, CREAM)
    p.stroke([(38, 76), (58, 76)], rgb("#ABC8F4"), 2)
    p.star4(72, 20, 4.8, GOLD_LIGHT)


@icon("icon-hw-network", "mint")
def network(p):
    """网络测试：奶油地球配深青色经纬线，右上角一颗金色小节点。"""
    p.dot(48, 48, 27, CREAM)
    # 经线椭圆与赤道、回归线用深青色粗线，保证 24px 还能看出是地球。
    p.ellipse((34, 21, 62, 75), outline=TEAL_DARK, width=3.2)
    p.ellipse((21, 34, 75, 62), outline=TEAL_DARK, width=3.2)
    p.stroke([(24, 48), (72, 48)], TEAL_DARK, 3.2)
    p.arc((25, 26, 71, 70), 22, 158, rgb("#7AD9C7"), 2)
    # 右上金色小地球节点，外面加奶油光圈
    p.dot(73, 24, 8.6, CREAM)
    p.dot(73, 24, 5.8, GOLD)
    p.star4(73, 24, 3.4, CREAM)
    p.star4(22, 29, 4.2, GOLD_LIGHT)


@icon("icon-hw-speed", "berry")
def speed(p):
    """性能压力测试：奶油与暖金双层闪电 + 左侧速度线，块面粗壮不纤细。"""
    # 三道速度线
    p.stroke([(19, 34), (29, 34)], GOLD_LIGHT, 4)
    p.stroke([(15, 48), (25, 48)], CREAM, 4)
    p.stroke([(20, 62), (29, 62)], GOLD_LIGHT, 4)
    # 主闪电采用实体金块与奶油亮面叠层，拐角略圆
    bolt = [(57, 17), (32, 49), (47, 49), (39, 80), (69, 41), (53, 41)]
    p.poly(bolt, GOLD_LIGHT)
    p.poly([(57, 21), (40, 45), (51, 45), (45, 65), (67, 38), (56, 38)], GOLD)
    p.star4(71, 25, 5.5, CREAM)
    p.dot(30, 74, 2.3, GOLD_LIGHT)


@icon("icon-hw-battery", "violet")
def battery(p):
    """电池检测：奶油电池壳、深梅内窗与由粉到金的三格电量，正极朝右。"""
    # 右侧正极与外部奶油壳
    p.rounded((72, 41, 83, 55), 4, PAPER)
    p.rounded((17, 32, 75, 64), 10, CREAM)
    p.rounded((19, 56, 73, 63), 7, PAPER)
    # 内部深梅色电量窗
    p.rounded((24, 38, 68, 58), 4.5, PLUM)
    # 三格电量：莓粉、金、薄荷，圆角短条，像三颗软糖
    p.rounded((28, 42, 37, 54), 2.8, PINK)
    p.rounded((40.5, 42, 49.5, 54), 2.8, GOLD)
    p.rounded((53, 42, 62, 54), 2.8, MINT)
    p.dot(64, 48, 1.5, LILAC)
    p.star4(69, 23, 5.5, GOLD_LIGHT)
    p.star4(26, 27, 3.8, LILAC)


@icon("icon-privacy-lock", "grape")
def privacy_lock(p):
    """隐私 / 锁：奶油圆润挂锁，深梅钥匙孔，金色锁梁小亮点；隐私测试、Key 提示共用。"""
    # 锁梁：粗圆弧 + 两侧向下延伸的短柱，圆帽收尾
    p.arc((30, 19, 66, 57), 180, 360, GOLD_LIGHT, 7)
    p.stroke([(30, 37), (30, 46)], GOLD_LIGHT, 7)
    p.stroke([(66, 37), (66, 46)], GOLD_LIGHT, 7)
    p.arc((34, 23, 62, 52), 205, 335, GOLD, 2)
    # 锁体与钥匙孔
    p.rounded((24, 43, 72, 79), 12, CREAM)
    p.rounded((27, 69, 69, 78), 8, PAPER)
    p.rounded((32, 46, 64, 49), 1.5, rgb("#FFF0D2"))
    p.dot(48, 58, 7, PLUM)
    p.rounded((44.5, 59, 51.5, 71), 3.2, PLUM)
    p.dot(46, 56, 2, rgb("#75618F"))
    p.star4(72, 24, 5, PINK)
    p.star4(24, 65, 3, PINK)


# ============================ 首页小部件与共享操作 ============================
@icon("icon-tool-weather", "sky")
def weather(p):
    """天气：暖金太阳从奶油云朵后探出来，右下有粉色小光点。"""
    # 太阳与短粗光芒，放在左上偏中，让云朵遮住右下形成前后层次。
    for angle in (-90, -45, 0, 45, 90, 135, 180, 225):
        r1, r2 = 24.5, 31
        cx, cy = 40, 39
        a = math.radians(angle)
        p.stroke([(cx + math.cos(a) * r1, cy + math.sin(a) * r1), (cx + math.cos(a) * r2, cy + math.sin(a) * r2)], GOLD_LIGHT, 4)
    p.dot(40, 39, 18.5, GOLD)
    p.dot(40, 39, 15.5, GOLD_LIGHT)
    p.dot(35, 34, 4.2, CREAM)
    # 奶油云朵：三个圆叠成蓬松云团，底部用圆角条收边
    p.dot(37, 58, 16.5, CREAM)
    p.dot(55, 51, 15.5, CREAM)
    p.dot(66, 61, 11.5, CREAM)
    p.rounded((24, 55, 76, 76), 10.5, CREAM)
    p.rounded((29, 68, 71, 76), 4, rgb("#E8DFF5"))
    p.arc((28, 44, 52, 63), 205, 260, rgb("#FFFFFF"), 2.4)
    p.star4(74, 32, 5, PINK)
    p.dot(78, 73, 2.2, GOLD_LIGHT)


@icon("icon-tool-api-key", "amber")
def api_key(p):
    """API 余额：深梅色钥匙配金色高光，斜向放置，头在左上、齿在右下。"""
    # 斜向钥匙：用一串粗圆头折线当钥匙杆，头部是深梅圆盘加奶油/金色双环，辨识度高于细金线。
    p.dot(34, 37, 20.5, PLUM)
    p.dot(34, 36, 17.5, GOLD_LIGHT)
    p.dot(34, 37, 10, PLUM)
    p.dot(31.5, 33.5, 3.2, CREAM)
    p.stroke([(48, 51), (75, 74)], PLUM, 10)
    p.stroke([(57, 60), (65, 52)], PLUM, 8)
    p.stroke([(65, 67), (73, 59)], PLUM, 8)
    p.stroke([(51, 54), (72, 72)], GOLD_LIGHT, 3.3)
    p.stroke([(58, 58), (63, 53)], GOLD_LIGHT, 2.6)
    p.stroke([(66, 65), (71, 60)], GOLD_LIGHT, 2.6)
    p.star4(70, 27, 6.5, CREAM)
    p.dot(25, 64, 2.7, PINK)


@icon("icon-stat-visitors", "mint")
def visitors(p):
    """访问人数：一前一后两个圆润小人，奶油与浅薄荷配色，带粉色小星。"""
    # 后方偏右的小人（浅薄荷 + 深青描边不另加，靠色差分层）
    p.dot(61, 35, 10.5, rgb("#B7F5E5"))
    p.rounded((48, 47, 78, 77), 14, rgb("#B7F5E5"))
    p.rounded((56, 60, 73, 68), 4, rgb("#8EE5D1"))
    # 前方偏左小人（奶油白 + 暖色阴影）
    p.dot(37, 34, 12, CREAM)
    p.rounded((18, 48, 58, 79), 15, CREAM)
    p.rounded((26, 60, 50, 70), 5, PAPER)
    p.arc((27, 22, 45, 42), 205, 260, rgb("#FFFFFF"), 2.4)
    p.star4(24, 25, 5.5, GOLD_LIGHT)
    p.dot(72, 24, 2.8, PINK)
    p.star4(74, 69, 4, PINK)


@icon("icon-ui-refresh", "violet")
def refresh(p):
    """检查更新 / 刷新：两段奶油圆弧组成循环，金色和粉色箭头头指向旋转方向。"""
    # docstring 说“金色和粉色箭头头”，实际两段弧是 CREAM（205°→325°）与 GOLD_LIGHT（25°→145°），两个箭头也分别是 CREAM 与 GOLD_LIGHT；
    #   粉色只出现在中心：PINK 圆点 r=4.5 + PINK 大四角星 r=10.5 + GOLD_LIGHT 小星 r=4.5。弧的缺口在箭尾处，三角箭头补在缺口另一端，形成循环方向。
    # 两段粗圆弧留出缺口，箭头头用小三角补上；不使用文字或外部箭头字体。
    p.arc((21, 21, 75, 75), 205, 325, CREAM, 7)
    p.arc((21, 21, 75, 75), 25, 145, GOLD_LIGHT, 7)
    # 右上箭头（奶油色）指向右下；左下箭头（金色）指向左上
    p.poly([(68, 17), (80, 34), (60, 35)], CREAM)
    p.poly([(28, 79), (16, 61), (36, 61)], GOLD_LIGHT)
    p.dot(48, 48, 4.5, PINK)
    p.star4(48, 48, 10.5, PINK)
    p.star4(48, 48, 4.5, GOLD_LIGHT)


@icon("icon-theme-sun", "grape")
def theme_sun(p):
    """深色模式按钮里的太阳：葡萄紫陶牌上的暖金太阳与八道圆头光芒。"""
    # 八道光芒每 45° 一道、从半径 25 伸到 33（线宽 5，GOLD_LIGHT 圆头短棒）；圆盘由 GOLD 外盘 + GOLD_LIGHT 内盘叠亮，
    #   左上 CREAM 高光点、中心深一档的 rgb("#FFC85C") 四角星延续星屑母题，右上 PINK 小星破形。
    #   实际用法见 main.js / site-shell.js 的 dark ? "icon-theme-sun" : "icon-theme-moon"：深色模式下按钮显示太阳（点击后切到浅色）。
    for angle in range(0, 360, 45):
        a = math.radians(angle)
        p.stroke([(48 + math.cos(a) * 25, 48 + math.sin(a) * 25), (48 + math.cos(a) * 33, 48 + math.sin(a) * 33)], GOLD_LIGHT, 5)
    p.dot(48, 48, 20.5, GOLD)
    p.dot(48, 48, 17.2, GOLD_LIGHT)
    p.dot(42, 41, 4.8, CREAM)
    p.star4(48, 48, 8.2, rgb("#FFC85C"))
    p.star4(74, 22, 4.5, PINK)


@icon("icon-theme-moon", "grape")
def theme_moon(p):
    """浅色模式按钮里的月亮：粗圆弧金奶油弯月 + 几颗小星星，和太阳共用葡萄紫底。"""
    # 用一个透明图层画大圆再擦去右上圆，得到干净的弯月透明形状，不会在不同渐变位置出现色块补丁。
    layer = Image.new("RGBA", (DRAW, DRAW), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.ellipse((s(24), s(19), s(74), s(69)), fill=GOLD_LIGHT)
    ld.ellipse((s(39), s(11), s(84), s(57)), fill=(0, 0, 0, 0))
    p.image.alpha_composite(layer)
    p.arc((27, 22, 71, 66), 135, 235, GOLD_LIGHT, 3)
    p.star4(67, 30, 7, CREAM)
    p.star4(76, 47, 4.3, PINK)
    p.star4(54, 71, 3.2, CREAM)
    p.dot(27, 30, 2.2, LILAC)


@icon("icon-ui-message", "orchid")
def message(p):
    """留言 / 联系：奶油圆角对话气泡，里面是一颗暖金四角星，尾部朝左下。"""
    p.rounded((17, 22, 79, 66), 15, CREAM)
    p.poly([(30, 59), (27, 80), (48, 64)], CREAM)
    p.rounded((31, 26, 65, 32), 3, PAPER)
    # 气泡中间的金色小星与外圈浅粉光晕
    p.star4(48, 44.5, 15.5, GOLD_LIGHT)
    p.star4(48, 44.5, 10.5, GOLD)
    p.star4(48, 44.5, 4.8, CREAM)
    p.dot(29, 46, 2.8, PINK_DEEP)
    p.dot(67, 46, 2.8, PINK_DEEP)
    p.star4(73, 80, 4.8, GOLD_LIGHT)


# ============================ 排行榜 / 成就 ============================
@icon("icon-rank-trophy", "grape")
def trophy(p):
    """排行榜入口：葡萄紫底上的暖金奖杯，双耳把手、杯身嵌奶油小星。"""
    # 双耳：左右各一段圆弧，金色，用粗线保持小尺寸清楚
    p.arc((15, 26, 43, 55), 95, 270, GOLD, 5)
    p.arc((53, 26, 81, 55), -90, 85, GOLD, 5)
    # 杯身：上宽下圆的暖金渐层块，杯口横条略亮
    p.poly([(28, 25), (68, 25), (64, 43), (57, 52), (52, 55), (44, 55), (39, 52), (32, 43)], GOLD)
    p.ellipse((28, 37, 68, 63), fill=GOLD)
    p.rounded((27, 21, 69, 30), 4.5, GOLD_LIGHT)
    p.ellipse((32, 30, 64, 51), fill=GOLD_LIGHT)
    # 杯柄与底座
    p.rounded((44, 52, 52, 67), 3, GOLD)
    p.rounded((34, 64, 62, 72), 4, GOLD_LIGHT)
    p.rounded((29, 70, 67, 79), 4.5, GOLD)
    p.rounded((36, 72, 60, 74.5), 1.3, GOLD_LIGHT)
    # 杯身中央的站标四角星与两侧小光点
    p.star4(48, 39, 9.5, PLUM)
    p.star4(48, 39, 4.5, CREAM)
    p.star4(71, 30, 4.5, PINK)
    p.dot(24, 68, 2.4, LILAC)


def _draw_medal(p, metal, rim, inner_highlight, ribbon, ribbon_light):
    """绘制奖牌的公共骨架：两条燕尾绶带在陶牌后方，下接圆形奖章；四角星为本站统一功勋符号。"""
    # 参数含义：metal 金属主色、rim 外圈/描边色、inner_highlight 内盘高光色、ribbon / ribbon_light 左深右浅的绶带色。
    #   四枚奖牌图标（金/银/铜/普通）只换这五个颜色，图层顺序完全一样；改这个公共骨架要对四枚一起回归检查。
    # 两条斜向下汇合的燕尾带，左深右浅，像挂在胸前的奖牌。
    p.poly([(35, 14), (47, 14), (51, 43), (40, 38)], ribbon)
    p.poly([(60, 14), (48, 14), (45, 43), (56, 38)], ribbon_light)
    p.stroke([(53, 19), (51, 36)], rgb("#FFFFFF"), 2.2)
    # 奖章外圈与内盘
    p.dot(48, 54, 24, rim)
    p.dot(48, 52.5, 22.8, metal)
    p.dot(48, 52.5, 17.4, inner_highlight)
    p.arc((29, 31, 67, 70), 196, 258, rgb("#FFFFFF"), 2.5)
    p.star4(48, 53, 11.5, rim)
    p.star4(48, 53, 8.5, metal)
    p.star4(48, 53, 3.7, CREAM)
    # 边缘少量圆点，像手压出来的花边和闪粉
    for angle in (10, 75, 120, 185, 250, 320):
        a = math.radians(angle)
        p.dot(48 + math.cos(a) * 20.2, 52.5 + math.sin(a) * 20.2, 1.25, rim)
    p.star4(74, 25, 4.2, ribbon_light)


@icon("icon-rank-medal-gold", "grape")
def medal_gold(p):
    """金牌🥇：暖金盘、深金边与莓粉绶带。"""
    # 与另外三枚奖牌共用 _draw_medal 骨架（两条燕尾绶带 → 深色外圈 → 金属盘 → 内盘 → 白色高光弧 → 三层四角星 → 6 颗边点），
    #   这一枚只传配色：盘 #FFD56E、边 #D29030、内盘高光 #FFE6A2、绶带 #E779B1 / #FFC0DC（莓粉）；改骨架要四枚一起复查。
    _draw_medal(p, rgb("#FFD56E"), rgb("#D29030"), rgb("#FFE6A2"), rgb("#E779B1"), rgb("#FFC0DC"))


@icon("icon-rank-medal-silver", "grape")
def medal_silver(p):
    """银牌🥈：月光银盘、蓝紫边与薄荷绶带。"""
    # 沿用 _draw_medal 骨架，配色为月光银盘 #E9E8F8、蓝紫边 #8D8DB8、纯白内盘高光 #FFFFFF、薄荷绶带 #4FBFAE / #A6F0DE；
    #   与金牌同在葡萄紫陶牌（grape）上，靠盘色与绶带色区分名次。
    _draw_medal(p, rgb("#E9E8F8"), rgb("#8D8DB8"), rgb("#FFFFFF"), rgb("#4FBFAE"), rgb("#A6F0DE"))


@icon("icon-rank-medal-bronze", "grape")
def medal_bronze(p):
    """铜牌🥉：杏橙铜盘、焦糖边与奶油金绶带。"""
    # 沿用 _draw_medal 骨架，配色为杏橙铜盘 #F3A76F、焦糖边 #AB5D3A、浅铜内盘高光 #FFD0AD、奶油金绶带 #D99A4B / #FFE0A6。
    _draw_medal(p, rgb("#F3A76F"), rgb("#AB5D3A"), rgb("#FFD0AD"), rgb("#D99A4B"), rgb("#FFE0A6"))


@icon("icon-rank-medal-generic", "grape")
def medal_generic(p):
    """参与的普通奖牌🏅：淡紫水晶盘、浅蓝紫绶带，用来替代普通小奖牌。"""
    # 沿用 _draw_medal 骨架，配色为淡紫水晶盘 #C9B4FF、紫边 #765BC4、浅紫内盘高光 #E8DCFF、浅蓝紫绶带 #5D86DE / #A5C8FF；
    #   代表“参与奖 / 普通小奖牌”，是四枚里唯一不以金属命名的。
    _draw_medal(p, rgb("#C9B4FF"), rgb("#765BC4"), rgb("#E8DCFF"), rgb("#5D86DE"), rgb("#A5C8FF"))


@icon("icon-rank-crown", "grape")
def crown(p):
    """榜上特别标注的皇冠👑：暖金三尖冠、莓粉中央宝石、薄荷与粉色小珠。"""
    # 冠身三尖：中间高、两侧略低，金色主体配浅金边缘高光。
    p.poly([(21, 63), (16, 33), (34, 47), (48, 21), (62, 47), (80, 33), (75, 63)], GOLD)
    p.poly([(26, 59), (21, 39), (36, 51), (48, 30), (60, 51), (75, 39), (70, 59)], GOLD_LIGHT)
    # 三个尖端圆珠：中珠莓粉、两侧暖金
    p.dot(48, 22, 6.3, PINK)
    p.dot(46.8, 20.8, 2.2, rgb("#FFE1EE"))
    p.dot(16, 33, 5, GOLD_LIGHT)
    p.dot(80, 33, 5, GOLD_LIGHT)
    # 冠带和宝石
    p.rounded((22, 59, 74, 73), 6, GOLD)
    p.rounded((25, 61, 71, 65), 2, GOLD_LIGHT)
    p.dot(35, 67.5, 3.6, MINT)
    p.dot(48, 67.5, 4.3, PINK_DEEP)
    p.dot(61, 67.5, 3.6, LILAC)
    p.dot(34, 66.5, 1.2, rgb("#E2FFF8"))
    p.dot(46.7, 65.8, 1.5, rgb("#FFE1EE"))
    p.star4(74, 23, 4.2, CREAM)
    p.dot(23, 52, 1.9, GOLD_LIGHT)


# ============================ 提示语 / 状态 ============================
@icon("icon-status-warning", "amber")
def warning(p):
    """警告提示：奶油圆角三角警示牌 + 深梅感叹号；不是黄黑危险带，仍保持站点柔和配色。"""
    # 粗线圆角三角形：先画略大的深金底边再叠奶油面，顶点用圆帽柔化。
    p.poly([(48, 20), (84, 75), (12, 75)], rgb("#A86320"))
    p.stroke([(17, 75), (48, 21), (79, 75), (17, 75)], rgb("#A86320"), 7)
    p.poly([(48, 23), (81, 73), (15, 73)], CREAM)
    p.stroke([(16.5, 74), (48, 23.5), (79.5, 74)], CREAM, 4.5)
    # 感叹号：圆角竖条 + 圆点
    p.rounded((43.5, 37, 52.5, 56), 4.5, PLUM)
    p.dot(48, 64.5, 4.7, PLUM)
    p.star4(23, 28, 4.8, PAPER)
    p.dot(74, 30, 2.2, rgb("#FFF1C2"))


@icon("icon-status-success", "mint")
def success(p):
    """成功提示：奶油圆润对勾 + 两点金色闪光，像手盖的小印章。"""
    # 对勾用三层叠出来：深青 TEAL_DARK 13px 底笔 → 奶油 CREAM 9px 面笔 → 左上白色 2.8px 一小段高光，
    #   缩小后仍有软陶的厚度感；另外两颗四角星在右上 (72,23) 与左上 (26,29)，两枚圆点一粉一金收尾。
    p.stroke([(22, 51), (40, 68), (74, 29)], TEAL_DARK, 13)
    p.stroke([(22, 49), (40, 66), (74, 27)], CREAM, 9)
    p.stroke([(23, 49), (40, 65)], rgb("#FFFFFF"), 2.8)
    p.star4(72, 23, 6, GOLD_LIGHT)
    p.star4(26, 29, 4.2, PAPER)
    p.dot(77, 69, 2.7, PINK)
    p.dot(23, 71, 2.1, GOLD_LIGHT)


@icon("icon-status-error", "berry")
def error(p):
    """错误提示：奶油粗圆叉号，右下一点淡紫闪粉；红色陶牌来自 --mm-danger 色系。"""
    # 叉号两条笔画都先画深莓红 rgb("#922B50") 13px 底笔，再叠奶油 9px 面笔并加左上白色高光；
    #   点缀是右上 GOLD_LIGHT 四角星、右下 PINK 圆点 (72,72) 与左下暖纸色圆点 (23,72)。docstring 里说的“淡紫闪粉”就是这些柔和点缀色的观感。
    p.stroke([(25, 25), (71, 71)], rgb("#922B50"), 13)
    p.stroke([(71, 25), (25, 71)], rgb("#922B50"), 13)
    p.stroke([(25, 23), (71, 69)], CREAM, 9)
    p.stroke([(71, 23), (25, 69)], CREAM, 9)
    p.stroke([(27, 22), (38, 33)], rgb("#FFFFFF"), 2.5)
    p.star4(73, 22, 5.5, GOLD_LIGHT)
    p.dot(72, 72, 2.4, PINK)
    p.dot(23, 72, 2, PAPER)


@icon("icon-status-info", "sky")
def info(p):
    """信息提示 / 设备信息卡片：奶油圆角信息卡，深梅圆头像与两条资料线，无文字。"""
    p.rounded((20, 24, 76, 73), 10, CREAM)
    p.rounded((23, 27, 73, 32), 2, PAPER)
    p.rounded((23, 66, 73, 72), 6, rgb("#D7E7FF"))
    # 资料卡：左上小圆头像、右侧两行圆头短线、下方一道较长短线，都是色块不是字。
    p.dot(36, 45, 6.8, PLUM)
    p.dot(34, 43, 2.1, LILAC)
    p.rounded((48, 39, 63, 43), 2, PLUM)
    p.rounded((48, 48, 58, 52), 2, PINK_DEEP)
    p.rounded((31, 58, 63, 61), 1.5, rgb("#B9A7E6"))
    p.star4(72, 23, 5.5, GOLD_LIGHT)
    p.star4(23, 29, 3.5, PINK)
    p.dot(78, 65, 2.3, GOLD)


@icon("icon-status-loading", "violet")
def loading(p):
    """加载中：奶油圆角上下盖的沙漏，中间金色沙流与落沙，替代 ⏳。"""
    # 上下圆角横盖
    p.rounded((27, 21, 69, 29), 4, CREAM)
    p.rounded((29, 69, 67, 77), 4, CREAM)
    # 上半玻璃与下半玻璃：用奶油轮廓弧线 + 浅紫内腔，沙粒为金色。
    p.ellipse((31, 28, 65, 49), fill=PLUM, outline=CREAM, width=3.5)
    p.poly([(35, 33), (61, 33), (52, 46), (44, 46)], GOLD)
    p.poly([(36, 34), (60, 34), (55, 41), (41, 41)], GOLD_LIGHT)
    p.ellipse((31, 48, 65, 70), fill=PLUM, outline=CREAM, width=3.5)
    p.poly([(45, 50), (51, 50), (60, 65), (36, 65)], GOLD)
    p.poly([(42, 63), (54, 63), (58, 68), (38, 68)], GOLD_LIGHT)
    # 细沙流与高光
    p.stroke([(48, 44), (48, 63)], GOLD_LIGHT, 2.4)
    p.dot(50, 54, 1.8, GOLD_LIGHT)
    p.star4(71, 27, 5.2, PINK)
    p.dot(23, 67, 2.2, PAPER)


# ============================ 第二稿扩充：账号、共享操作与站内提示 ============================
@icon("icon-account-user", "sky")
def account_user(p):
    """账号 / 游客（👤）：奶油圆头与自然肩线，右下小星。"""
    # 不画五官：奶油圆头（r=13.2）+ 头顶白色弧高光 + 圆角肩块 (23,50)-(73,82) + PAPER 领口，靠“头 + 肩”两大块轮廓读成“人”；
    #   肩部下方一条浅蓝弧线收边，右上 GOLD_LIGHT 小星与左侧 PINK 圆点打破对称（docstring 写“右下小星”是早期描述，代码在右上 (72,27)）。
    p.dot(48, 32.5, 13.2, CREAM)
    p.arc((37, 20, 59, 44), 200, 260, rgb("#FFFFFF"), 2.5)
    p.rounded((23, 50, 73, 82), 22, CREAM)
    p.rounded((37, 55, 59, 65), 5, PAPER)
    p.arc((33, 56, 63, 83), 35, 145, rgb("#D7E8FF"), 2.4)
    p.star4(72, 27, 5.3, GOLD_LIGHT)
    p.dot(23, 60, 2.3, PINK)


@icon("icon-mail-envelope", "violet")
def mail_envelope(p):
    """验证邮件 / 邮箱提示（📩）：奶油信封、金色折线与四角星封口。"""
    # 层次从后到前：左上露出的 PINK 三角信纸 → 奶油信封圆角主体 (16,30)-(80,72) → GOLD_LIGHT 倒三角封舌 → 两条 PAPER 折痕与一条 PINK_DEEP 封口折线
    #   → GOLD/GOLD_LIGHT 两层四角星当封口贴 → 右上角 GOLD_LIGHT 小星；全程不用文字或邮件客户端 emoji 图形。
    p.poly([(18, 26), (39, 27), (28, 45)], PINK)
    p.rounded((16, 30, 80, 72), 9, CREAM)
    p.poly([(19, 35), (48, 55), (77, 35)], GOLD_LIGHT)
    p.stroke([(20, 67), (39, 49)], PAPER, 3.2)
    p.stroke([(76, 67), (57, 49)], PAPER, 3.2)
    p.stroke([(22, 37), (48, 54), (74, 37)], PINK_DEEP, 2.8)
    p.star4(48, 53, 8.5, GOLD)
    p.star4(48, 53, 3.8, CREAM)
    p.star4(72, 22, 4.6, GOLD_LIGHT)


@icon("icon-ui-sliders", "grape")
def ui_sliders(p):
    """绑定方式 / 频段能量（🎛️、🎚️）：三根粗滑轨与金、粉、薄荷旋钮。"""
    # 三条奶油滑轨（y=31/48/65，线宽 5.2）上各放一颗旋钮：位置 x=37/60/45，颜色依次 GOLD_LIGHT / PINK / MINT（对应上/中/下三轨）；
    #   旋钮统一是 PLUM 深梅外圈 r=8.6 + 彩色主盘 r=6.5 + 左上 CREAM 高光点，三颗只是位置和颜色不同，右上角还有一颗 GOLD_LIGHT 小星。
    for i, (y, x, col) in enumerate(((31, 37, GOLD_LIGHT), (48, 60, PINK), (65, 45, MINT))):
        p.stroke([(21, y), (75, y)], CREAM, 5.2)
        p.dot(x, y, 8.6, PLUM)
        p.dot(x, y, 6.5, col)
        p.dot(x - 2, y - 2, 1.8, CREAM)
    p.star4(75, 24, 4.4, GOLD_LIGHT)


@icon("icon-ui-recycle", "mint")
def ui_recycle(p):
    """循环 / 重复（♻️）：三支奶油圆弧箭头首尾相接，结合站点柔光色。"""
    for k in range(3):
        start = -84 + k * 120
        end = start + 78
        p.arc((24, 24, 72, 72), start, end, CREAM, 6.4)
        # 在弧末端按切线方向放一枚三角箭头，形成清楚的循环方向。
        a = math.radians(end + 3)
        cx, cy = 48 + math.cos(a) * 24, 48 + math.sin(a) * 24
        tang = a + math.pi / 2
        bx, by = cx - math.cos(tang) * 4, cy - math.sin(tang) * 4
        nx, ny = -math.sin(tang), math.cos(tang)
        p.poly([(cx + math.cos(tang) * 9, cy + math.sin(tang) * 9),
                (bx + nx * 8, by + ny * 8), (bx - nx * 8, by - ny * 8)], GOLD_LIGHT if k == 0 else CREAM)
    p.dot(48, 48, 4.2, GOLD_LIGHT)


@icon("icon-ui-download", "sky")
def ui_download(p):
    """下载（📥、⬇️、404 下载按钮）：金色下箭头落进奶油托盘。"""
    # 上箭头由 7px 的 GOLD_LIGHT 竖线 (48,19)→(48,51) + 实心金三角 (32,44)(64,44)(48,63) 组成；
    #   下方托盘是一条 CREAM 粗折线（左竖、底横、右竖，6px 圆帽）加一条短横线；右上是奶油小星、左侧是 PINK 圆点。
    p.stroke([(48, 19), (48, 51)], GOLD_LIGHT, 7)
    p.poly([(32, 44), (64, 44), (48, 63)], GOLD_LIGHT)
    p.stroke([(22, 55), (22, 70), (74, 70), (74, 55)], CREAM, 6)
    p.stroke([(35, 77), (61, 77)], CREAM, 3.4)
    p.star4(70, 25, 5.2, CREAM)
    p.dot(24, 37, 2.5, PINK)


@icon("icon-ui-settings", "violet")
def ui_settings(p):
    """设置 / 管理（⚙️）：八齿奶油齿轮，深梅轴心，只给站长看的入口也统一语言。"""
    # 齿轮不画多边形：每 45° 一条从半径 18 伸到 28 的 9px 奶油短线当八颗齿，再叠 CREAM 大圆（r=23）、PLUM 轴心（r=14.5）、
    #   GOLD_LIGHT 四角星（r=7.5）与左上白色高光弧；右上 PINK 圆点是点缀。齿画在圆盘后面，所以看起来是从盘边长出来的。
    for angle in range(0, 360, 45):
        a = math.radians(angle)
        p.stroke([(48 + math.cos(a) * 18, 48 + math.sin(a) * 18), (48 + math.cos(a) * 28, 48 + math.sin(a) * 28)], CREAM, 9)
    p.dot(48, 48, 23, CREAM)
    p.dot(48, 48, 14.5, PLUM)
    p.star4(48, 48, 7.5, GOLD_LIGHT)
    p.arc((29, 28, 67, 68), 198, 255, rgb("#FFFFFF"), 2.3)
    p.dot(74, 24, 2.5, PINK)


@icon("icon-ui-wrench", "apricot")
def ui_wrench(p):
    """维修 / 施工 / 串口工具（🔧、🛠️）：斜放的奶油开口扳手，握柄带粉色环，右上扳口朝外张开。"""
    # 握柄上的“粉色环”实际是一段 PINK_DEEP 5.4px 的斜向短带 (36,60)→(43,67)，像缠在握柄上的防滑带，而不是闭合圆环；
    #   扳手头是外半径 16、内半径 6.3 的 C 形环（圆心 (66,30)），开口朝右上（方向 -45°，半角 29°），内外两圈按 31 个采样点连成多边形，两端补圆帽防尖角。
    # 握柄从陶牌左下斜向扳手头；深梅底沿 + 奶油主体形成软陶厚度。
    p.stroke([(26, 72), (58, 38)], PLUM, 14)
    p.stroke([(26, 72), (58, 38)], CREAM, 9.5)
    # 扳手头是开口的 C 形环：从外圆沿逆时针画到另一端，再沿内圆返回；留出的扇形缺口就是扳口。
    cx, cy, r_out, r_in = 66, 30, 16, 6.3
    a_open, half_gap = math.radians(-45), math.radians(29)
    start, end = a_open + half_gap, a_open - half_gap + 2 * math.pi
    outer = [(cx + r_out * math.cos(start + (end - start) * i / 30), cy + r_out * math.sin(start + (end - start) * i / 30)) for i in range(31)]
    inner = [(cx + r_in * math.cos(end - (end - start) * i / 30), cy + r_in * math.sin(end - (end - start) * i / 30)) for i in range(31)]
    p.poly(outer + inner, CREAM)
    # 两端加圆帽，和全站粗圆笔触一致，也避免小尺寸下扳口出现尖角。
    for a in (start, end):
        p.dot(cx + r_out * math.cos(a), cy + r_out * math.sin(a), 3.4, CREAM)
        p.dot(cx + r_in * math.cos(a), cy + r_in * math.sin(a), 3.0, CREAM)
    p.stroke([(36, 60), (43, 67)], PINK_DEEP, 5.4)
    p.star4(72, 68, 5.2, GOLD_LIGHT)
    p.dot(23, 28, 2.7, PINK)


@icon("icon-ui-search", "violet")
def ui_search(p):
    """搜索 / 查看 UA（🔎）：金边放大镜，深梅镜片内有奶油小星。"""
    # 放大镜手柄是两层圆头线（PLUM 12px 底 + GOLD_LIGHT 8px 金面），镜片是同心三层圆（深梅外圈 r=23.5、金环 r=20、深梅镜面 r=13.5）；
    #   镜面中心放 CREAM 四角星、左上白色高光弧，右上 PINK 小星破形——金边让它在深色陶牌上更醒目。
    p.stroke([(57, 57), (77, 77)], PLUM, 12)
    p.stroke([(56, 55), (72, 72)], GOLD_LIGHT, 8)
    p.dot(41, 41, 23.5, PLUM)
    p.dot(41, 41, 20, GOLD_LIGHT)
    p.dot(41, 41, 13.5, PLUM)
    p.star4(41, 40, 7.3, CREAM)
    p.arc((29, 24, 54, 49), 205, 260, rgb("#FFFFFF"), 2.4)
    p.star4(72, 23, 5, PINK)


@icon("icon-ui-clipboard", "apricot")
def ui_clipboard(p):
    """事件记录 / 剪贴板（📋）：奶油记录板、金色夹子与两行色条。"""
    # 奶油记录板 (26,24)-(70,81) 是主体；金色夹子 (37,17)-(59,32) 叠在板顶，内有 GOLD_LIGHT 高光条与 PLUM 铆点；
    #   实际有三条短色条（PINK_DEEP、#8BB7EE、MINT_DEEP，长度不一）代替文字行，docstring 写的“两行色条”是早期描述；右下角一颗 PINK 四角星。
    p.rounded((26, 24, 70, 81), 8, CREAM)
    p.rounded((37, 17, 59, 32), 5, GOLD)
    p.rounded((42, 21, 54, 25), 2, GOLD_LIGHT)
    p.dot(48, 29, 2.2, PLUM)
    p.rounded((34, 41, 53, 46), 2.5, PINK_DEEP)
    p.rounded((34, 52, 62, 57), 2.5, rgb("#8BB7EE"))
    p.rounded((34, 63, 57, 68), 2.5, MINT_DEEP)
    p.star4(71, 71, 5.5, PINK)


@icon("icon-ui-broom", "berry")
def ui_broom(p):
    """清除记录 / 清除轨迹（🧹）：金色长柄 + 奶油扇形扫帚，粉色束带。"""
    # docstring 说的“粉色束带”实际是扫帚头上三条 PINK_DEEP 2.3px 扫帚纹；金色 GOLD 5px 的一笔 (35,47)→(46,51) 才是把扫帚头缠在柄上的束带；
    #   长柄是 PLUM 8px 底 + GOLD_LIGHT 5px 面，扫帚头是 CREAM 多边形 + PAPER 圆角底块，右上 GOLD_LIGHT 小星、左上 CREAM 圆点。
    p.stroke([(69, 19), (45, 46)], PLUM, 8)
    p.stroke([(69, 19), (45, 46)], GOLD_LIGHT, 5)
    # 扇形扫帚头：底部圆角块面加几根深一点的扫帚纹
    p.poly([(41, 44), (53, 48), (42, 77), (18, 76), (24, 55)], CREAM)
    p.rounded((18, 71, 44, 80), 4.5, PAPER)
    p.stroke([(25, 63), (26, 74)], PINK_DEEP, 2.3)
    p.stroke([(33, 61), (34, 74)], PINK_DEEP, 2.3)
    p.stroke([(40, 61), (39, 73)], PINK_DEEP, 2.3)
    p.stroke([(35, 47), (46, 51)], GOLD, 5)
    p.star4(68, 60, 5.2, GOLD_LIGHT)
    p.dot(24, 32, 2.4, CREAM)


@icon("icon-ui-rocket", "grape")
def ui_rocket(p):
    """开始测试（🚀）：向上冲的奶油小火箭，粉头锥、薄荷舷窗与暖金尾焰。"""
    # 从后往前：GOLD 尾焰多边形 → 两片 PINK 尾翼 → 奶油箭体（尖顶 (48,15)）→ PINK 头锥 → PAPER 圆角底沿；
    #   舷窗是 PLUM 外圈 r=9 + GOLD_LIGHT 玻璃 r=6.2 + CREAM 小亮点（docstring 写的“薄荷舷窗”为早期描述，实际是金色玻璃）；右上 GOLD_LIGHT 小星、左侧 PINK 圆点。
    p.poly([(31, 67), (22, 80), (37, 74)], PINK)
    p.poly([(65, 67), (74, 80), (59, 74)], PINK)
    p.poly([(48, 67), (58, 76), (53, 86), (48, 79), (43, 86), (38, 76)], GOLD)
    p.poly([(48, 15), (62, 36), (62, 66), (34, 66), (34, 36)], CREAM)
    p.poly([(48, 15), (62, 36), (54, 38), (48, 29), (42, 38), (34, 36)], PINK)
    p.rounded((35, 55, 61, 70), 6, PAPER)
    p.dot(48, 43, 9, PLUM)
    p.dot(48, 43, 6.2, GOLD_LIGHT)
    p.dot(46, 41, 1.9, CREAM)
    p.star4(72, 24, 5.2, GOLD_LIGHT)
    p.dot(24, 45, 2.5, PINK)


@icon("icon-ui-bell", "grape")
def ui_bell(p):
    """通知（🔔）：暖金圆顶小铃铛、奶油高光、莓粉铃舌。"""
    # 铃身由三个 GOLD 形状叠成：顶部小圆球 (48,23, r=5.4) → 椭圆 (27,25)-(69,67) → 下方圆角块 (25,52)-(71,68)；
    #   铃口横条用 GOLD_LIGHT，左上白色弧作高光，下面 PINK 圆球 r=5.2 是铃舌；右上 CREAM 小星、左侧 LILAC 圆点。
    p.dot(48, 23, 5.4, GOLD)
    p.ellipse((27, 25, 69, 67), fill=GOLD)
    p.rounded((25, 52, 71, 68), 8, GOLD)
    p.rounded((21, 65, 75, 74), 4.5, GOLD_LIGHT)
    p.arc((35, 27, 61, 55), 208, 252, rgb("#FFF6D5"), 3)
    p.dot(48, 79, 5.2, PINK)
    p.dot(46, 77.5, 1.7, rgb("#FFE2EE"))
    p.star4(72, 28, 5.5, CREAM)
    p.dot(24, 40, 2.5, LILAC)


@icon("icon-ui-plug", "sky")
def ui_plug(p):
    """USB / 插头（🔌）：横向的奶油插体、朝右的两根金色扁插脚，莓粉线缆从尾端垂下，机械轮廓不会像兔子。"""
    # ① 线缆从插体左尾端向左出线，再弯向下方；线芯是莓粉，外围深梅描边。
    curve = [(30, 52), (21, 52), (16, 60), (19, 73), (31, 82)]
    p.stroke(curve, PLUM, 9.6)
    p.stroke(curve, PINK, 5.4)
    # ② 横向插体做成偏方的手作电源块：小圆角、深梅底沿、奶油外壳，造型保持机械感。
    p.rounded((25, 31, 71, 69), 11, PLUM)
    p.rounded((26.5, 32.5, 69.5, 65.5), 9.5, CREAM)
    p.rounded((22, 43, 31, 61), 4.5, CREAM)
    # ③ 右侧暖金护线环与两根朝右的金属扁脚；插体上有三条竖向防滑纹，而不是拟人五官。
    p.rounded((60, 35, 68, 63), 4, GOLD)
    p.rounded((61, 37, 65.5, 61), 2.2, GOLD_LIGHT)
    for x in (35.5, 40, 44.5):
        p.rounded((x, 43, x + 2.8, 56), 1.4, rgb("#E6CCA5"))
    for y0, y1 in ((38.5, 47.5), (52.5, 61.5)):
        p.rounded((64, y0, 85, y1), 4.2, GOLD_DEEP)
        p.rounded((65, y0 + 1.2, 84.5, y1 - 2.4), 3.0, GOLD_LIGHT)
    p.star4(25, 25, 5, GOLD_LIGHT)
    p.star4(76, 75, 4, LILAC)


@icon("icon-ui-folder", "violet")
def ui_folder(p):
    """本地文件（📁）：奶油文件夹内夹金色纸页与小星，正面微微错开。"""
    # 从后到前：后层是金色文件夹（含左上标签页凸起）→ 夹在中间的 PAPER 纸页 → 最前面的奶油封面，三层错开形成“文件夹鼓起来”的厚度；
    #   封面上 PINK + GOLD 两层四角星是装饰徽记，不是文字；右上角 GOLD_LIGHT 小星与全站一致。
    p.rounded((17, 29, 49, 51), 7, GOLD)
    p.rounded((18, 37, 78, 75), 9, GOLD)
    p.rounded((22, 42, 74, 68), 6, PAPER)
    p.rounded((21, 46, 78, 77), 9, CREAM)
    p.rounded((25, 50, 74, 54), 2, rgb("#FFF0D2"))
    p.star4(48, 62, 8.5, PINK)
    p.star4(48, 62, 3.8, GOLD)
    p.star4(72, 25, 5.2, GOLD_LIGHT)


@icon("icon-ui-link", "mint")
def ui_link(p):
    """网页分享 / 链接（🔗）：奶油与暖金两个圆润链环相扣。"""
    p.ellipse((14, 34, 55, 62), outline=CREAM, width=7)
    p.ellipse((41, 34, 82, 62), outline=GOLD_LIGHT, width=7)
    # 中间相扣的小连接桥，视觉上让两枚椭圆环成为链条。
    p.stroke([(46, 48), (50, 48)], CREAM, 6)
    p.star4(70, 25, 5.2, PINK)
    p.dot(23, 26, 2.4, GOLD_LIGHT)


@icon("icon-ui-stopwatch", "orchid")
def ui_stopwatch(p):
    """性能计时（⏱️）：奶油表圈、深梅表盘与金/粉指针，顶部按钮和侧边按钮。"""
    # 顶部表冠 (42,15)-(54,28) 与侧边按钮（PLUM 底 + GOLD_LIGHT 面）都在表盘外；表盘是 CREAM r=26 / PLUM r=20.5 两层圆 + 左上淡紫高光弧；
    #   金针向上指 12 点、粉针向右下，8 颗 rgb("#A998CE") 小点当刻度，中心 CREAM 轴心 r=4.2，右下 GOLD_LIGHT 小星。
    p.rounded((42, 15, 54, 28), 3, CREAM)
    p.rounded((44, 25, 52, 33), 2, CREAM)
    p.stroke([(67, 27), (73, 21)], PLUM, 7)
    p.stroke([(67, 27), (73, 21)], GOLD_LIGHT, 4)
    p.dot(48, 53, 26, CREAM)
    p.dot(48, 53, 20.5, PLUM)
    p.arc((32, 37, 64, 69), 198, 252, rgb("#D7C6FF"), 2.8)
    p.stroke([(48, 53), (48, 39)], GOLD_LIGHT, 4)
    p.stroke([(48, 53), (60, 57)], PINK, 4)
    p.dot(48, 53, 4.2, CREAM)
    for a in (30, 60, 120, 150, 210, 240, 300, 330):
        r = math.radians(a)
        p.dot(48 + math.cos(r) * 17.2, 53 + math.sin(r) * 17.2, 1.3, rgb("#A998CE"))
    p.star4(72, 69, 4.5, GOLD_LIGHT)


@icon("icon-ui-fullscreen", "sky")
def ui_fullscreen(p):
    """全屏（⛶）：四个向外张开的奶油圆角取景框，中心一颗金粉小星。"""
    # 四个角各由 6.5px 奶油折线组成：左上、左下、右下在循环里画，右上角在循环内画了一次、循环后又单独补画一次（效果相同）；
    #   中心是 GOLD_LIGHT 大四角星 r=10.5 叠 PINK 小星 r=5，“取景框 + 中心星”一眼能认成全屏。
    for pts in ([(25, 40), (25, 25), (40, 25)], [(72, 25), (72, 40), (72, 25), (57, 25)], [(25, 57), (25, 72), (40, 72)], [(57, 72), (72, 72), (72, 57)]):
        p.stroke(pts, CREAM, 6.5)
    p.stroke([(72, 40), (72, 25), (57, 25)], CREAM, 6.5)
    p.star4(48, 48, 10.5, GOLD_LIGHT)
    p.star4(48, 48, 5, PINK)


@icon("icon-ui-play", "grape")
def ui_play(p):
    """播放 / 继续（▶️、▶）：葡萄紫陶牌上一枚圆角奶油右向播放键，配暖金小星与莓粉闪点。"""
    # 先画略大的深梅圆角三角做底沿，再叠略小的奶油三角；三个顶点补圆，避免细尖在小尺寸下发虚。
    outer = [(37, 25), (74, 48), (37, 71)]
    p.poly(outer, PLUM)
    for x, y in outer:
        p.dot(x, y, 4.2, PLUM)
    inner = [(38, 30.5), (67.5, 48), (38, 65.5)]
    p.poly(inner, CREAM)
    for x, y in inner:
        p.dot(x, y, 3.8, CREAM)
    p.star4(71, 26, 4.8, GOLD_LIGHT)
    p.dot(25, 70, 2.4, PINK)


@icon("icon-ui-pause", "violet")
def ui_pause(p):
    """暂停（⏸️、⏸）：两枚并排的奶油圆角竖条，左莓粉小点 / 右上暖金小星呼应播放键的反转配色。"""
    # 两条竖条：左 (27..43)、右 (53..69)，每条先画略大 1px 的 PLUM 深梅底（y 25..73），再叠奶油面（y 24..69，高 45），
    #   顶部一条白色小竖条是釉面高光；右上 GOLD_LIGHT 小星、左下 PINK 圆点与 ui_play 的星/点位置大致呼应（两者陶牌分别是 grape / violet）。
    for x0, x1 in ((27, 43), (53, 69)):
        p.rounded((x0 - 1, 25, x1 + 1, 73), 7, PLUM)
        p.rounded((x0, 24, x1, 69), 6.5, CREAM)
        p.rounded((x0 + 4, 29, x0 + 7, 46), 1.5, rgb("#FFFFFF"))
    p.star4(73, 25, 4.8, GOLD_LIGHT)
    p.dot(24, 69, 2.4, PINK)


@icon("icon-privacy-unlock", "mint")
def privacy_unlock(p):
    """请求传感器权限（🔓）：打开的金色锁梁 + 奶油锁体，深梅钥匙孔。"""
    # “开锁”靠锁梁开口表达：GOLD_LIGHT 粗弧只从 180° 画到 332°、左侧补一截短柱，右端用圆点 (67,30, r=3.7) 收尾，留下缺口；
    #   锁体是奶油圆角块 (24,45)-(72,80) + PAPER 底部阴影 + 深梅钥匙孔（圆 r=7 + 圆角条 r=3.2），右上 PINK 小星、左侧 CREAM 圆点。
    p.arc((31, 20, 69, 59), 180, 332, GOLD_LIGHT, 7.4)
    p.stroke([(31, 38), (31, 48)], GOLD_LIGHT, 7.4)
    p.dot(67, 30, 3.7, GOLD_LIGHT)
    p.rounded((24, 45, 72, 80), 12, CREAM)
    p.rounded((27, 70, 69, 79), 8, PAPER)
    p.dot(48, 59, 7, PLUM)
    p.rounded((44.5, 60, 51.5, 72), 3.2, PLUM)
    p.star4(73, 23, 5.2, PINK)
    p.dot(25, 31, 2.4, CREAM)


@icon("icon-ui-flame", "berry")
def ui_flame(p):
    """高刷新 / 强 AI / 热门（🔥）：奶油外焰 + 暖金内焰 + 小火星。"""
    # 外焰是 14 个顶点的 CREAM 多边形（顶部 (48,17)、左侧有凹口、底部圆收），内焰是 8 点 GOLD 多边形，焰心是 GOLD_LIGHT 五边形；
    #   没有用渐变，靠三层由浅到深的纯色嵌套出火焰感；右上 GOLD_LIGHT 四角星、左上 CREAM 圆点是火星。
    flame = [(48, 17), (56, 31), (64, 27), (68, 43), (66, 58), (58, 71), (48, 79), (37, 78), (27, 68), (23, 55), (29, 43), (36, 36), (38, 49), (43, 34)]
    p.poly(flame, CREAM)
    p.poly([(48, 43), (57, 55), (58, 64), (53, 73), (46, 76), (38, 72), (34, 64), (38, 53)], GOLD)
    p.poly([(48, 56), (53, 64), (50, 71), (45, 71), (42, 64)], GOLD_LIGHT)
    p.star4(70, 23, 5.2, GOLD_LIGHT)
    p.dot(25, 35, 2.6, CREAM)


@icon("icon-ui-target", "sky")
def ui_target(p):
    """猜中 / 刷新纪录（🎯）：奶油、暖金、莓粉同心靶，中心嵌入小星。"""
    p.dot(48, 48, 27, CREAM)
    p.dot(48, 48, 21.5, GOLD)
    p.dot(48, 48, 16, CREAM)
    p.dot(48, 48, 10.7, PINK_DEEP)
    p.dot(48, 48, 6.2, CREAM)
    p.star4(48, 48, 6.2, GOLD_LIGHT)
    # 右上方小箭尾，提示这是“命中靶心”的目标而不是普通圆环。
    p.stroke([(55, 41), (72, 24)], MINT_DEEP, 4.5)
    p.poly([(66, 20), (78, 18), (76, 30)], PINK)
    p.dot(72, 70, 2.5, PAPER)


@icon("icon-ui-flag", "sky")
def ui_flag(p):
    """结束棋局 / 停手（🏳️）：奶油小旗迎风起伏，杆顶金色星饰。"""
    # 旗杆是 PLUM 8px 底 + CREAM 4.6px 面（双线让杆在浅色陶牌上有边）；旗面是五点折线多边形（右缘有燕尾缺口），
    #   上面白色弧线作高光、PINK_DEEP 四角星作旗面徽记；杆顶是 GOLD_LIGHT 圆球 (30,19, r=5.2)，右下另有一颗 GOLD_LIGHT 四角星（docstring 所说“杆顶金色星饰”即这两处金饰）。
    p.stroke([(30, 19), (30, 80)], PLUM, 8)
    p.stroke([(30, 19), (30, 79)], CREAM, 4.6)
    p.poly([(34, 22), (75, 24), (66, 34), (75, 46), (34, 43)], CREAM)
    p.arc((38, 27, 59, 42), 205, 265, rgb("#FFFFFF"), 2.2)
    p.star4(53, 33.5, 5.5, PINK_DEEP)
    p.dot(30, 19, 5.2, GOLD_LIGHT)
    p.star4(72, 63, 5, GOLD_LIGHT)


@icon("icon-ui-heart", "grape")
def ui_heart(p):
    """感谢 / 喜欢（❤️）：莓粉圆润爱心、奶油高光和一颗金色小星。"""
    # docstring 说的“奶油高光”实际是左上瓣一块浅粉椭圆 rgb("#FFC6DC") + 一颗 CREAM 小圆点（(33,37), r=2.4）；爱心本体是同一心形参数方程采 120 点的两层多边形，
    #   底层 PINK_DEEP 整体下移 1.2（做厚度），上层亮粉 rgb("#FF8FBC") 上移 0.2；右上 GOLD_LIGHT 四角星、右下 PINK 圆点。
    # 用经典心形参数方程密集取样成多边形（不是 emoji 轮廓）：两瓣圆顶、中央凹口和下方尖端一次成形。
    def heart_points(scale, offset_y, count=120):
        pts = []
        for i in range(count):
            t = 2 * math.pi * i / count
            x = 16 * math.sin(t) ** 3
            y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
            pts.append((48 + scale * x, 45.1 - scale * y + offset_y))
        return pts
    # 底层略深的莓粉做厚度，上层亮粉整体上移 1.4；两瓣宽度约 58px，24px 下轮廓也清楚。
    p.poly(heart_points(1.82, 1.2), PINK_DEEP)
    p.poly(heart_points(1.76, -0.2), rgb("#FF8FBC"))
    # 左上瓣弧形高光与圆点，延续陶牌的柔光方向。
    p.ellipse((27.5, 32.5, 38.5, 45), fill=rgb("#FFC6DC"))
    p.dot(33, 37, 2.4, CREAM)
    p.star4(68, 28, 5.5, GOLD_LIGHT)
    p.dot(73, 65, 2.4, PINK)


@icon("icon-status-stop", "berry")
def status_stop(p):
    """停止分析 / 停止授权（⏹️、🛑）：莓红陶牌与奶油圆角停止方块，颜色取自 --mm-danger 色系。"""
    # 停止方块是 CREAM 圆角块 (28,25)-(68,66)，后面垫一层向下错位的深莓红 rgb("#8B2D4F") 圆角块 (26,26)-(70,70) 做厚度；
    #   顶部 PAPER 圆角条是釉面高光，右上 GOLD_LIGHT 小星、左下 PINK 圆点；红/莓色系和 icon-status-error 呼应（--mm-danger 语义）。
    p.rounded((26, 26, 70, 70), 13, rgb("#8B2D4F"))
    p.rounded((28, 25, 68, 66), 11, CREAM)
    p.rounded((33, 30, 63, 36), 3, PAPER)
    p.star4(71, 25, 4.8, GOLD_LIGHT)
    p.dot(23, 70, 2.4, PINK)


@icon("icon-status-celebrate", "orchid")
def status_celebrate(p):
    """完成 / 新纪录庆祝（🎉、🎊）：暖金礼花筒 + 粉、金、薄荷彩纸与小星。"""
    # 礼花筒从左下喷口朝右上打开
    p.poly([(19, 78), (30, 45), (61, 67)], GOLD_LIGHT)
    p.poly([(23, 67), (27, 85), (54, 70), (57, 67), (46, 62), (31, 74)], PAPER)
    p.poly([(21, 66), (45, 80), (35, 86), (16, 77)], GOLD)
    p.stroke([(31, 49), (44, 62)], PINK_DEEP, 3.4)
    p.stroke([(28, 58), (39, 69)], PINK_DEEP, 3.4)
    p.star4(66, 26, 8.2, CREAM)
    p.star4(49, 24, 5.2, GOLD_LIGHT)
    p.dot(75, 44, 3.4, MINT)
    p.dot(68, 57, 2.8, PAPER)
    p.stroke([(73, 67), (78, 74)], PINK, 3.2)
    p.stroke([(60, 39), (66, 43)], GOLD, 3)
    p.dot(25, 32, 2.5, GOLD_LIGHT)


@icon("icon-status-handshake", "mint")
def status_handshake(p):
    """和棋 / 握手（🤝）：莓粉左袖、暖金右袖从下方向中间抬起，两只奶油手在胸口紧握，指节清楚。"""
    # ① 两条从下角抬起的粗圆手臂：外层深色轮廓让手臂从薄荷底上清晰分离。
    for pts, outline, fill in (
        ([(16, 79), (37, 61)], PLUM, PINK),
        ([(80, 79), (59, 61)], PLUM, GOLD_LIGHT),
    ):
        p.stroke(pts, outline, 19)
        p.stroke(pts, fill, 14.5)
    # 腕口处各压一条相反颜色的小袖扣，让两色袖子和手掌的交界更明确。
    p.stroke([(31, 68), (38, 73)], GOLD_LIGHT, 4.2)
    p.stroke([(65, 68), (58, 73)], PINK, 4.2)
    # ② 两只手：左手从莓粉袖口伸向右上，右手从暖金袖口伸向左上，叠成宽厚的“握手结”。
    # 右手在下、左手在上；每只手都用深梅描边 + 奶油内芯，避免细线交叉的错觉。
    p.stroke([(60, 59), (48, 51), (41, 54)], PLUM, 20)
    p.stroke([(60, 59), (48, 51), (41, 54)], GOLD_LIGHT, 15.5)
    p.stroke([(35, 61), (47, 47), (57, 43)], PLUM, 20)
    p.stroke([(35, 61), (47, 47), (57, 43)], CREAM, 15.5)
    # ③ 右手拇指压到左手背上，是三枚并拢的圆头小手指。
    for y, x0, x1 in ((44, 51, 63), (50, 50, 62), (56, 47, 58)):
        p.stroke([(x0, y), (x1, y + 1)], PLUM, 6.4)
        p.stroke([(x0, y), (x1, y + 1)], rgb("#FFE6B0"), 3.4)
    # ④ 握手处小星与角落闪点。
    p.star4(73, 31, 5.4, CREAM)
    p.star4(24, 43, 4.0, GOLD_LIGHT)
    p.dot(72, 48, 2.4, PINK)


@icon("icon-mood-smile", "amber")
def mood_smile(p):
    """开心 / 友好提示（😊）：暖杏底奶油圆脸、弯弯笑眼、莓粉腮红和金色小星。"""
    p.dot(48, 49, 26.5, GOLD_DEEP)
    p.dot(48, 48, 24.5, CREAM)
    # 笑眼是两段粗圆上弯弧线
    p.arc((28, 36, 45, 54), 205, 325, PLUM, 4.8)
    p.arc((51, 36, 68, 54), 215, 335, PLUM, 4.8)
    p.dot(31.5, 57, 4.2, PINK)
    p.dot(64.5, 57, 4.2, PINK)
    p.arc((36, 48, 60, 67), 18, 162, PLUM, 4.8)
    p.arc((41, 63, 55, 69), 15, 165, PINK_DEEP, 2.2)
    p.star4(71, 23, 5.2, PINK)
    p.dot(24, 29, 2.3, GOLD_LIGHT)


@icon("icon-mood-sad", "grape")
def mood_sad(p):
    """游戏结束 / 低落反馈（😢）：奶油圆脸、下弯嘴、两滴浅蓝眼泪与粉腮红。"""
    p.dot(48, 49, 26.5, rgb("#7663D6"))
    p.dot(48, 48, 24.5, CREAM)
    p.dot(36, 43, 3.2, PLUM)
    p.dot(60, 43, 3.2, PLUM)
    p.stroke([(28, 36), (40, 32)], PLUM, 3.4)
    p.stroke([(56, 32), (68, 36)], PLUM, 3.4)
    p.dot(30, 54, 3.8, PINK)
    p.dot(66, 54, 3.8, PINK)
    p.arc((37, 54, 59, 71), 198, 342, PLUM, 4.8)
    # 两滴浅蓝眼泪带奶油高光
    p.poly([(29, 54), (35, 63), (31, 70), (26, 65)], SKY_LIGHT)
    p.dot(29.5, 64.5, 3.3, SKY_LIGHT)
    p.dot(28.3, 63, 1.1, CREAM)
    p.star4(70, 70, 4.4, GOLD_LIGHT)


@icon("icon-mood-dizzy", "violet")
def mood_dizzy(p):
    """游戏失败 / 晕乎乎反馈（😵）：奶油圆脸、深梅叉叉眼、小圆嘴与绕头小星。"""
    # 圆脸：rgb("#7A5AD0") 深紫外圈 r=26.5 + CREAM 脸 r=24.5（微微上移）；两只叉叉眼各由两条 4.2px 的 PLUM 对角线组成，
    #   嘴是 PLUM 椭圆 (41,57)-(55,70) 内嵌 rgb("#B8A7E6") 小椭圆；左上是两段 GOLD_LIGHT 小弧（晕眩线），右下金四角星、左下粉四角星。
    p.dot(48, 49, 26.5, rgb("#7A5AD0"))
    p.dot(48, 48, 24.5, CREAM)
    for cx in (36, 60):
        p.stroke([(cx - 5, 38), (cx + 5, 48)], PLUM, 4.2)
        p.stroke([(cx + 5, 38), (cx - 5, 48)], PLUM, 4.2)
    p.dot(30, 57, 3.8, PINK)
    p.dot(66, 57, 3.8, PINK)
    p.ellipse((41, 57, 55, 70), fill=PLUM)
    p.ellipse((44, 61, 52, 67), fill=rgb("#B8A7E6"))
    p.stroke([(24, 27), (29, 24), (34, 26)], GOLD_LIGHT, 3.2)
    p.stroke([(62, 24), (68, 26), (72, 30)], GOLD_LIGHT, 3.2)
    p.star4(71, 69, 5.8, GOLD_LIGHT)
    p.star4(24, 69, 4.6, PINK)


@icon("icon-mood-yummy", "berry")
def mood_yummy(p):
    """彩蛋 / 贪吃俏皮（😋）：奶油圆脸、弯弯笑眼、粉色腮红和舔嘴的小舌头。"""
    # 结构与 mood_smile 相同（深色外圈 + 奶油圆脸 + 上弯笑眼 + 两团 PINK 腮红），外圈换成莓红 rgb("#D45A88")；
    #   嘴弧用 PLUM 4.8px（15°→165° 下半弧），再在右下叠一颗亮粉舌头（椭圆 rgb("#F26B9A")、PLUM 2.2px 描边、中间一条 rgb("#FFC3D9") 高光竖线）；右上 GOLD_LIGHT 小星。
    p.dot(48, 49, 26.5, rgb("#D45A88"))
    p.dot(48, 48, 24.5, CREAM)
    p.arc((28, 35, 45, 52), 205, 325, PLUM, 4.8)
    p.arc((51, 35, 68, 52), 215, 335, PLUM, 4.8)
    p.dot(31.5, 55, 4.0, PINK)
    p.dot(64.5, 55, 4.0, PINK)
    p.arc((33, 49, 61, 68), 15, 165, PLUM, 4.8)
    p.ellipse((51, 58, 64, 73), fill=rgb("#F26B9A"), outline=PLUM, width=2.2)
    p.stroke([(57.5, 61), (57.5, 67)], rgb("#FFC3D9"), 1.8)
    p.star4(71, 24, 5.3, GOLD_LIGHT)
    p.dot(25, 31, 2.3, GOLD_LIGHT)


@icon("icon-drink-coffee", "apricot")
def drink_coffee(p):
    """赞赏页请喝咖啡（☕）：奶油咖啡杯、深梅咖啡液、粉色蒸汽与暖金碟子。"""
    p.stroke([(38, 22), (34, 29), (39, 35)], PINK, 3.6)
    p.stroke([(52, 20), (48, 27), (53, 33)], CREAM, 3.6)
    # 杯耳在右侧
    p.arc((58, 37, 83, 62), -85, 85, GOLD_DEEP, 7)
    p.arc((58, 37, 83, 62), -85, 85, GOLD_LIGHT, 4)
    p.rounded((23, 33, 64, 67), 11, CREAM)
    p.ellipse((27, 32, 60, 43), fill=PLUM)
    p.ellipse((30, 34, 54, 40), fill=rgb("#8A5B59"))
    p.arc((35, 35, 52, 43), 205, 265, rgb("#C9A596"), 2)
    p.rounded((19, 64, 68, 76), 5, GOLD_LIGHT)
    p.rounded((25, 66, 56, 70), 2, PAPER)
    p.star4(70, 25, 5.2, CREAM)
    p.dot(24, 50, 2.2, PINK)


@icon("icon-drink-tea", "mint")
def drink_tea(p):
    """赞赏页请喝茶（🍵）：薄荷底下无柄茶碗、暖绿茶汤、金色茶梗与奶油热汽。"""
    # docstring 里的“金色茶梗”实际是右上角一颗 GOLD_LIGHT 四角星（(67,27), r=5.2）作茶香/星屑点缀，不是用笔画出的茶梗；
    #   茶碗从后到前：两缕热汽（CREAM、PINK 折线）→ 奶油碗身椭圆 (22,41)-(74,80) → 碗底 PAPER 圆角条 → GOLD_LIGHT 碗口椭圆 → TEAL_DARK 外圈 + rgb("#78C9A0") 茶汤 + 高光弧；左下 PAPER 圆点。
    p.stroke([(36, 21), (33, 29), (37, 35)], CREAM, 3.4)
    p.stroke([(52, 20), (49, 27), (53, 33)], PINK, 3.2)
    # 茶碗圆润：碗身半椭圆 + 宽口沿
    p.ellipse((22, 41, 74, 80), fill=CREAM)
    p.rounded((27, 75, 69, 81), 3, PAPER)
    p.ellipse((24, 36, 72, 52), fill=GOLD_LIGHT)
    p.ellipse((28, 38, 68, 50), fill=TEAL_DARK)
    p.ellipse((32, 39, 64, 47), fill=rgb("#78C9A0"))
    p.arc((38, 41, 58, 48), 200, 260, rgb("#B9EDD2"), 2)
    p.star4(67, 27, 5.2, GOLD_LIGHT)
    p.dot(23, 66, 2.3, PAPER)


@icon("icon-ui-robot", "sky")
def ui_robot(p):
    """电脑 AI 思考（🤖）：奶油小机器人、深梅屏幕眼、金色天线与侧耳。"""
    # 头部是奶油圆角块 (21,29)-(75,72) r=13；深梅屏幕眼窗 (27,37)-(69,60) 里两只 GOLD_LIGHT 圆眼各含 PLUM 瞳孔 r=2.2；
    #   头顶是 GOLD_DEEP 天线杆 + GOLD_LIGHT 圆球 r=5.6，两侧 GOLD 耳块，嘴是 PLUM 圆角条 (36,65)-(60,69)，下巴一颗 PINK_DEEP 圆点，右上 GOLD_LIGHT 小星。
    p.stroke([(48, 20), (48, 29)], GOLD_DEEP, 5)
    p.dot(48, 18.5, 5.6, GOLD_LIGHT)
    p.rounded((15, 39, 25, 58), 5, GOLD)
    p.rounded((71, 39, 81, 58), 5, GOLD)
    p.rounded((21, 29, 75, 72), 13, CREAM)
    p.rounded((27, 37, 69, 60), 8, PLUM)
    p.dot(39, 47.5, 5, GOLD_LIGHT)
    p.dot(57, 47.5, 5, GOLD_LIGHT)
    p.dot(39, 47.5, 2.2, PLUM)
    p.dot(57, 47.5, 2.2, PLUM)
    p.rounded((36, 65, 60, 69), 2, PLUM)
    p.dot(48, 73, 2.2, PINK_DEEP)
    p.star4(72, 24, 4.8, GOLD_LIGHT)


@icon("icon-ui-help", "violet")
def ui_help(p):
    """未知 / 帮助（❓）：奶油圆徽与深梅手绘感问号，圆点粗壮不复用字体。"""
    p.dot(48, 48, 26.5, rgb("#7A5AD0"))
    p.dot(48, 47.5, 24.5, CREAM)
    # 问号上半部用宽圆弧接竖弯线，下方单独圆点，全部是几何笔画。
    p.arc((31, 24, 63, 55), 190, 450, PLUM, 7)
    p.stroke([(60, 44), (52, 53), (48, 58)], PLUM, 7)
    p.dot(48, 66, 4.8, PLUM)
    p.star4(72, 25, 5.2, PINK)
    p.dot(23, 31, 2.4, GOLD_LIGHT)


@icon("icon-ui-mouse", "violet")
def ui_mouse(p):
    """鼠标输入（🖱️）：奶油双键鼠标、金色滚轮与薄荷小闪点。"""
    # 外形靠三层圆角矩形叠成：CREAM 外壳 (32,17)-(64,80) r=17 → PAPER 内层 (35,20)-(61,77) → 上半颗 CREAM 按键壳 (32,17)-(64,39)；
    #   横线 (33,39)-(63,41.5) 与竖线 (48,22)-(48,39) 把左右键分开，GOLD 圆角条是滚轮，(42,49)-(54,71) PAPER 块是掌托；右上 GOLD_LIGHT 小星、左侧 MINT 圆点。
    p.rounded((32, 17, 64, 80), 17, CREAM)
    p.rounded((35, 20, 61, 77), 14, PAPER)
    p.rounded((32, 17, 64, 39), 17, CREAM)
    p.rounded((33, 39, 63, 41.5), 1.2, rgb("#E2D5C4"))
    p.stroke([(48, 22), (48, 39)], rgb("#E2D5C4"), 2.4)
    p.rounded((44.5, 24, 51.5, 37), 3.5, GOLD)
    p.rounded((42, 49, 54, 71), 5, PAPER)
    p.star4(70, 25, 5.4, GOLD_LIGHT)
    p.dot(24, 43, 2.5, MINT)


# ============================ 第二稿扩充：硬件子页内部功能图标 ============================
@icon("icon-hw-waveform", "mint")
def hw_waveform(p):
    """实时波形（📈）：奶油坐标轴与一条向上跃动的暖金/莓粉折线，节点是四角星。"""
    # 奶油坐标轴是一条 5px 圆头折线 (21,22)→(21,73)→(78,73)；主波形是 5.8px GOLD_LIGHT 折线，依次经过
    #   (27,59)(38,48)(48,54)(59,36)(71,28)；终点是 CREAM 大四角星 r=7.2，中间的 PINK 小星 (38,48) 与 CREAM 圆点 (48,54) 当数据节点，
    #   左上两条 MINT/PAPER 短横线只是“读数/刻度”的色块，不是文字。
    p.stroke([(21, 22), (21, 73), (78, 73)], CREAM, 5)
    p.stroke([(27, 59), (38, 48), (48, 54), (59, 36), (71, 28)], GOLD_LIGHT, 5.8)
    p.star4(71, 28, 7.2, CREAM)
    p.star4(38, 48, 4.4, PINK)
    p.dot(48, 54, 2.8, CREAM)
    p.stroke([(29, 30), (37, 30)], MINT, 2.6)
    p.stroke([(29, 37), (34, 37)], PAPER, 2.6)


@icon("icon-hw-stats", "violet")
def hw_stats(p):
    """音量统计 / 测试报告（📊）：三根由矮到高的圆角奶油、暖金、莓粉柱子，底下一颗小星。"""
    # 实际画了四根柱子而不是三根：PAPER 矮柱 (25,57)、GOLD_LIGHT 中柱 (39,40)、PINK 最高柱 (53,25)、MINT 第四根 (67,49)；
    #   前三根柱子内部各有一条深色竖线当“数据线”（第四根 MINT 柱没有），底部是 CREAM 横条 (22,76)-(74,80)，右上 CREAM 四角星、左上 GOLD_LIGHT 圆点。docstring 的“三根”为早期描述，保留原文。
    p.rounded((22, 76, 74, 80), 2, CREAM)
    p.rounded((25, 57, 37, 74), 4, PAPER)
    p.rounded((39, 40, 51, 74), 4, GOLD_LIGHT)
    p.rounded((53, 25, 65, 74), 4, PINK)
    p.rounded((67, 49, 76, 74), 3.5, MINT)
    p.stroke([(29, 62), (29, 68)], GOLD_DEEP, 2.2)
    p.stroke([(43, 45), (43, 69)], PINK_DEEP, 2.2)
    p.stroke([(57, 31), (57, 68)], PLUM, 2.2)
    p.star4(72, 24, 5.4, CREAM)
    p.dot(23, 33, 2.4, GOLD_LIGHT)


@icon("icon-hw-storage", "sky")
def hw_storage(p):
    """浏览器存储能力（💾、💽）：奶油软盘、金色金属滑片、莓粉标签与白色星标。"""
    # 软盘轮廓是 CREAM 圆角块 (19,18)-(77,80)，右上 PLUM 三角是折角；GOLD 金属滑片 (53,20)-(69,43) 内含 PLUM_DEEP 竖槽；
    #   下半部标签是 PINK_DEEP 底 + rgb("#FFC4DA") 亮面，中间奶油四角星 r=7.8 叠 PINK_DEEP 小星 r=3.4；左上 PAPER 块是写保护片/贴纸，右下 GOLD_LIGHT 小星。
    p.rounded((19, 18, 77, 80), 8, CREAM)
    p.poly([(77, 18), (77, 25), (70, 18)], PLUM)
    p.rounded((53, 20, 69, 43), 3, GOLD)
    p.rounded((60, 23, 64, 38), 1.6, PLUM_DEEP)
    p.rounded((30, 47, 67, 72), 4, PINK_DEEP)
    p.rounded((32, 46, 65, 71), 3.5, rgb("#FFC4DA"))
    p.star4(48.5, 58.5, 7.8, CREAM)
    p.star4(48.5, 58.5, 3.4, PINK_DEEP)
    p.rounded((25, 23, 45, 37), 3, PAPER)
    p.star4(72, 72, 4.2, GOLD_LIGHT)


@icon("icon-hw-cpu", "grape")
def hw_cpu(p):
    """CPU 持续压力 / 处理器（🧠）：奶油芯片体、深梅内核与金色四角星，四周粗引脚。"""
    # 四周各三根 MINT 4.2px 引脚（位置 34/48/62，内侧端点在 26 与 70）；芯片体是 CREAM 圆角块 (23,23)-(73,73) r=11，
    #   内核是 PLUM 圆角块 (29,29)-(67,67) r=8，上面叠 GOLD_LIGHT 大四角星 r=12.5 + PINK 小星 r=5.5，两颗 rgb("#7860B4") 圆点是釉面反光。
    for pos in (34, 48, 62):
        p.stroke([(pos, 16), (pos, 26)], MINT, 4.2)
        p.stroke([(pos, 70), (pos, 80)], MINT, 4.2)
        p.stroke([(16, pos), (26, pos)], MINT, 4.2)
        p.stroke([(70, pos), (80, pos)], MINT, 4.2)
    p.rounded((23, 23, 73, 73), 11, CREAM)
    p.rounded((29, 29, 67, 67), 8, PLUM)
    p.star4(48, 48, 12.5, GOLD_LIGHT)
    p.star4(48, 48, 5.5, PINK)
    p.dot(35, 34, 2.2, rgb("#7860B4"))
    p.dot(61, 62, 2.2, rgb("#7860B4"))


@icon("icon-hw-thread", "apricot")
def hw_thread(p):
    """Web Worker 后台线程（🧵）：奶油上下线轴、莓粉绕线与一缕伸出的薄荷线头。"""
    # 线轴上下两个 CREAM 圆角块当轴盖，中间是 PINK_DEEP 底 + PINK 亮面圆角块，5 条 rgb("#FFD3E7") 横线表现绕线；
    #   右侧一缕线头用双层折线（TEAL_DARK 描边 + MINT 线芯）从 (60,55) 弯到 (72,40)；右下 GOLD_LIGHT 小星，左侧 PAPER 圆点。
    p.rounded((31, 21, 65, 31), 4.5, CREAM)
    p.rounded((31, 69, 65, 80), 4.5, CREAM)
    p.rounded((35, 27, 61, 72), 8, PINK_DEEP)
    p.rounded((37, 29, 59, 70), 6, PINK)
    for yy in (35, 43, 51, 59, 66):
        p.stroke([(38, yy), (58, yy + 1.2)], rgb("#FFD3E7"), 2.5)
    p.stroke([(60, 55), (70, 57), (76, 48), (72, 40)], TEAL_DARK, 4.6)
    p.stroke([(60, 55), (70, 57), (76, 48), (72, 40)], MINT, 2.6)
    p.star4(72, 68, 5.2, GOLD_LIGHT)
    p.dot(23, 36, 2.5, PAPER)


@icon("icon-hw-palette", "violet")
def hw_palette(p):
    """Canvas 绘制 / 系统偏好（🎨）：奶油调色盘、深梅拇指孔与粉/金/薄荷/蓝四色颜料。"""
    # 奶油椭圆调色盘 (17,22)-(80,75) 上：左下 PAPER 圆角块 (23,50)-(42,71) 与中右 PLUM 圆孔 (59,59, r=7.2) 两处合起来读作“拇指孔”；
    #   四色颜料 PINK(r=6.3)、GOLD(r=5.4)、MINT(r=5.4)、rgb("#8BB7EE")(r=4.5) 从左上排到右中，每颗都点一个 CREAM 高光；顶端 GOLD_LIGHT 小三角是挤出的颜料，右上小星。
    p.ellipse((17, 22, 80, 75), fill=CREAM)
    p.rounded((23, 50, 42, 71), 9, PAPER)
    p.dot(59, 59, 7.2, PLUM)
    for cx, cy, r, col in ((34, 38, 6.3, PINK), (48, 33, 5.4, GOLD), (62, 38, 5.4, MINT), (68, 49, 4.5, rgb("#8BB7EE"))):
        p.dot(cx, cy, r, col)
        p.dot(cx - r * 0.3, cy - r * 0.3, max(1.2, r * 0.22), CREAM)
    p.poly([(56, 22), (61, 12), (66, 22)], GOLD_LIGHT)
    p.star4(74, 25, 4.6, GOLD_LIGHT)


@icon("icon-hw-film", "berry")
def hw_film(p):
    """浏览器实际 FPS（🎞️）：奶油胶片条、深梅画格与上下金/薄荷齿孔。"""
    # 奶油胶片条 (14,30)-(82,66)；四个画格（x0=22/36/50/64，宽 11）颜色依次 PLUM、rgb("#7656C8")、GOLD_DEEP、PLUM，
    #   每格一个圆点（金格用 PLUM、其余用 CREAM）；上下各 5 个齿孔实际是 PINK_DEEP（docstring 写的“金/薄荷齿孔”为早期描述，薄荷色只出现在左下角圆点），右上 GOLD_LIGHT 小星。
    p.rounded((14, 30, 82, 66), 6, CREAM)
    for x0, col in ((22, PLUM), (36, rgb("#7656C8")), (50, GOLD_DEEP), (64, PLUM)):
        p.rounded((x0, 36, x0 + 11, 60), 2.5, col)
        p.dot(x0 + 5.5, 45, 2.1, CREAM if col != GOLD_DEEP else PLUM)
    for x in (22, 33, 44, 55, 66):
        p.rounded((x, 31.5, x + 5, 34.5), 1.2, PINK_DEEP)
        p.rounded((x, 61.5, x + 5, 64.5), 1.2, PINK_DEEP)
    p.star4(72, 23, 5.5, GOLD_LIGHT)
    p.dot(24, 72, 2.2, MINT)


@icon("icon-hw-measure", "apricot")
def hw_measure(p):
    """屏幕信息 / 设备方向（📐）：奶油三角尺，深梅镂空与刻度，斜边嵌莓粉小圆点。"""
    p.poly([(20, 77), (20, 21), (77, 77)], CREAM)
    p.poly([(29, 68), (29, 44), (53, 68)], PLUM)
    p.stroke([(29, 68), (29, 44), (53, 68)], GOLD_LIGHT, 3)
    # 尺边刻度
    for x in (33, 41, 49, 57, 65):
        p.stroke([(x, 72), (x, 77)], PINK_DEEP, 2.2)
    for y in (65, 57, 49):
        p.stroke([(24, y), (28, y)], PINK_DEEP, 2.2)
    p.dot(23, 22, 3, PINK)
    p.star4(71, 26, 5.2, GOLD_LIGHT)


def _draw_status_lamp(p, color, glow):
    """状态灯公共图案：深紫陶牌上嵌奶油外环与彩色圆灯，高光一点在上方。"""
    # 参数：color 是圆灯主色（半径 20.5），glow 是外圈亮芯（半径 15.5）；绘制顺序为
    #   PLUM_DEEP 底影（向下错位 1.5）→ CREAM 外环 → color 主灯 → glow 亮芯 → 顶部 CREAM 椭圆高光 → 右上 PAPER 小星与左下 glow 小圆点。
    p.dot(48, 51, 27, PLUM_DEEP)
    p.dot(48, 49.5, 26, CREAM)
    p.dot(48, 49.5, 20.5, color)
    p.dot(48, 49.5, 15.5, glow)
    p.ellipse((37, 37, 55, 43), fill=CREAM)
    p.star4(72, 24, 5.2, PAPER)
    p.dot(23, 70, 2.3, glow)


@icon("icon-status-dot-green", "grape")
def status_dot_green(p):
    """正常 / 已开启 / 在线（🟢）：葡萄紫陶牌里的薄荷绿圆灯。"""
    # 与另外三盏状态灯共用 _draw_status_lamp 骨架（PLUM_DEEP 底影、CREAM 外环、左上 CREAM 椭圆高光、右上 PAPER 四角星），
    #   这盏只传两个颜色：主灯 rgb("#22A884")、亮芯 rgb("#76F0BA")（主灯半径 20.5、亮芯 15.5）。改骨架要四盏一起复查，并核对 hardware-lab 页面里的状态色语义。
    _draw_status_lamp(p, rgb("#22A884"), rgb("#76F0BA"))


@icon("icon-status-dot-red", "grape")
def status_dot_red(p):
    """离线 / 错误 / 低刷新率（🔴）：葡萄紫陶牌里的莓红圆灯。"""
    # 与另外三盏状态灯共用 _draw_status_lamp 骨架（PLUM_DEEP 底影、CREAM 外环、左上 CREAM 椭圆高光、右上 PAPER 四角星），
    #   这盏只传两个颜色：主灯 rgb("#D24C62")、亮芯 rgb("#FF8D9F")（主灯半径 20.5、亮芯 15.5）。改骨架要四盏一起复查，并核对 hardware-lab 页面里的状态色语义。
    _draw_status_lamp(p, rgb("#D24C62"), rgb("#FF8D9F"))


@icon("icon-status-dot-yellow", "grape")
def status_dot_yellow(p):
    """一般 / 未询问 / 中等状态（🟡）：葡萄紫陶牌里的暖金圆灯。"""
    # 与另外三盏状态灯共用 _draw_status_lamp 骨架（PLUM_DEEP 底影、CREAM 外环、左上 CREAM 椭圆高光、右上 PAPER 四角星），
    #   这盏只传两个颜色：主灯 rgb("#D89A2F")、亮芯 rgb("#FFE187")（主灯半径 20.5、亮芯 15.5）。改骨架要四盏一起复查，并核对 hardware-lab 页面里的状态色语义。
    _draw_status_lamp(p, rgb("#D89A2F"), rgb("#FFE187"))


@icon("icon-status-dot-orange", "grape")
def status_dot_orange(p):
    """延迟较高 / 提醒（🟠）：葡萄紫陶牌里的杏橙圆灯。"""
    # 与另外三盏状态灯共用 _draw_status_lamp 骨架（PLUM_DEEP 底影、CREAM 外环、左上 CREAM 椭圆高光、右上 PAPER 四角星），
    #   这盏只传两个颜色：主灯 rgb("#E0793E")、亮芯 rgb("#FFC38B")（主灯半径 20.5、亮芯 15.5）。改骨架要四盏一起复查，并核对 hardware-lab 页面里的状态色语义。
    _draw_status_lamp(p, rgb("#E0793E"), rgb("#FFC38B"))


@icon("icon-privacy-dna", "grape")
def privacy_dna(p):
    """浏览器指纹 / Canvas 指纹（🧬）：两股奶油与暖金螺旋链，中间莓粉横档。"""
    # 两条螺旋主链各 25 个采样点（y 从 18 到 75.6，x=±sin((i/24)·2.6π)·16）；先画 7 条横档（MINT/PINK/GOLD_LIGHT 轮换，
    #   只画两链距离 > 2 的位置），再画 CREAM 与 GOLD_LIGHT 两条 5px 主链盖在横档端点上；三颗 PINK 圆点、右上 CREAM 小星、左下 MINT 圆点。
    pts1, pts2 = [], []
    for i in range(25):
        y = 18 + i * 2.4
        x = math.sin((i / 24) * math.pi * 2.6) * 16
        pts1.append((48 + x, y))
        pts2.append((48 - x, y))
    for y, col in ((25, MINT), (33, PINK), (41, GOLD_LIGHT), (49, MINT), (57, PINK), (65, GOLD_LIGHT), (72, MINT)):
        t = (y - 18) / 60
        x = abs(math.sin(t * math.pi * 2.6) * 16)
        if x > 2:
            p.stroke([(48 - x, y), (48 + x, y)], col, 2.8)
    p.stroke(pts1, CREAM, 5)
    p.stroke(pts2, GOLD_LIGHT, 5)
    for cx, cy in ((pts1[2][0], pts1[2][1]), (pts2[9][0], pts2[9][1]), (pts1[17][0], pts1[17][1])):
        p.dot(cx, cy, 2.8, PINK)
    p.star4(72, 24, 5.3, CREAM)
    p.dot(23, 70, 2.4, MINT)


@icon("icon-hw-latency", "berry")
def hw_latency(p):
    """网络延迟 / 信号（📡）：左下奶油发射点向右上扩散三道金、奶油、粉粗弧。"""
    # 发射点在左下 (24,68) r=6.2 CREAM；三道弧以它为圆心、半径 14/24/34，角度 284°→362°（朝右上的扇形段），
    #   颜色依次 GOLD_LIGHT(4.4px)、CREAM(4px)、rgb("#FFD0E1")(3.6px)；右上 GOLD_LIGHT 大星、右下 CREAM 圆点。
    ox, oy = 24, 68
    p.dot(ox, oy, 6.2, CREAM)
    for r, col, w in ((14, GOLD_LIGHT, 4.4), (24, CREAM, 4), (34, rgb("#FFD0E1"), 3.6)):
        p.arc((ox - r, oy - r, ox + r, oy + r), 284, 362, col, w)
    p.star4(70, 26, 6.2, GOLD_LIGHT)
    p.dot(70, 72, 2.7, CREAM)


@icon("icon-hw-wireless", "mint")
def hw_wireless(p):
    """Wi-Fi / 蓝牙连接提示（📶）：奶油底点上方三道对称的暖金/奶油无线波纹。"""
    # 底点 CREAM r=6.1 在 (48,69)；三道向上张开的弧（222°→318°）半径 15/25/35、颜色 GOLD_LIGHT / CREAM / rgb("#FFF0C6")、
    #   线宽 4.8/4.4/4；右上 CREAM 四角星、左上 PINK 圆点。这是 Wi-Fi 符号的软陶化版本。
    p.dot(48, 69, 6.1, CREAM)
    for r, col, w in ((15, GOLD_LIGHT, 4.8), (25, CREAM, 4.4), (35, rgb("#FFF0C6"), 4)):
        p.arc((48 - r, 69 - r, 48 + r, 69 + r), 222, 318, col, w)
    p.star4(72, 23, 5.6, CREAM)
    p.dot(24, 27, 2.6, PINK)


# ============================ 第二稿扩充：动态天气与定位（weather.js 实际输出的整组状态） ============================
@icon("icon-weather-cloud", "sky")
def weather_cloud(p):
    """阴天（☁️）：奶油蓬松云团，淡紫底部阴影与两颗小星点。"""
    # 云团由三个 CREAM 圆 (34,52 r17)、(53,42 r20)、(68,54 r14) 加圆角底条 (23,47)-(78,74) 拼成；底部 rgb("#DCE7FB") 圆角条是阴影，
    #   左上白色弧是云顶高光；左上 GOLD_LIGHT 星、右上 PINK 星、右下 PAPER 圆点作星屑氛围。
    p.dot(34, 52, 17, CREAM)
    p.dot(53, 42, 20, CREAM)
    p.dot(68, 54, 14, CREAM)
    p.rounded((23, 47, 78, 74), 13, CREAM)
    p.rounded((28, 65, 73, 75), 5, rgb("#DCE7FB"))
    p.arc((39, 26, 66, 53), 205, 260, rgb("#FFFFFF"), 3)
    p.star4(25, 30, 5.3, GOLD_LIGHT)
    p.star4(73, 30, 4.5, PINK)
    p.dot(76, 71, 2.2, PAPER)


@icon("icon-weather-fog", "violet")
def weather_fog(p):
    """雾 / 雾凇（🌫️）：奶油云团前横着三条淡紫与暖金的圆头雾带。"""
    # 云团比 weather_cloud 更小更靠上（圆心 y=34–43），高光是 2.5px 白弧；三条圆头雾带 y=62/71/80：
    #   上下两条 PAPER（4.8 / 4px），中间一条 GOLD_LIGHT（4.8px），长度依次 60 / 47 / 32 单位，越往下越短形成雾的层次；右上 GOLD_LIGHT 小星。
    p.dot(34, 41, 14, CREAM)
    p.dot(51, 34, 16, CREAM)
    p.dot(65, 43, 12, CREAM)
    p.rounded((25, 37, 74, 59), 11, CREAM)
    p.arc((42, 20, 63, 43), 205, 260, rgb("#FFFFFF"), 2.5)
    for y, x0, x1, col, w in ((62, 18, 78, PAPER, 4.8), (71, 25, 72, GOLD_LIGHT, 4.8), (80, 32, 64, PAPER, 4)):
        p.stroke([(x0, y), (x1, y)], col, w)
    p.star4(72, 23, 4.8, GOLD_LIGHT)


@icon("icon-weather-rain", "grape")
def weather_rain(p):
    """下雨（🌧️）：奶油雨云下三滴圆头暖金雨滴。"""
    # 云团由三个圆 + 圆角条 (21,34)-(79,56) 组成，底部 rgb("#E5DEF5") 是云底阴影；三滴雨是略向左下倾斜的 GOLD_LIGHT 4.6px 圆头短线，
    #   长度 9 / 12 / 9，分别在 x=31/49/67；右上 PINK 四角星、右下 MINT 圆点。
    p.dot(33, 38, 15, CREAM)
    p.dot(52, 31, 17, CREAM)
    p.dot(67, 40, 12, CREAM)
    p.rounded((21, 34, 79, 56), 11, CREAM)
    p.rounded((29, 46, 73, 56), 5, rgb("#E5DEF5"))
    p.star4(72, 22, 4.5, PINK)
    for x, y, ln in ((31, 64, 9), (49, 62, 12), (67, 64, 9)):
        p.stroke([(x, y), (x - 3, y + ln)], GOLD_LIGHT, 4.6)
    p.dot(74, 53, 2.2, MINT)


@icon("icon-weather-drizzle", "sky")
def weather_drizzle(p):
    """毛毛雨 / 太阳雨（🌦️）：暖金小太阳探头，奶油云挡住右下半，下面几滴粉色细雨。"""
    # 太阳圆心 (34,33) r=16 GOLD_LIGHT，只有左上四方（160°/200°/235°/300°）画光芒——右下会被云遮住所以不画；
    #   奶油云（两圆 + 圆角条）叠在太阳右下方，云底 rgb("#E7E5FA")；三滴 PINK 3.8px 细雨线在云下 (39,69)(53,70)(66,69)，右上 GOLD_LIGHT 小星。
    p.dot(34, 33, 16, GOLD_LIGHT)
    for a in (160, 200, 235, 300):
        r = math.radians(a)
        p.stroke([(34 + math.cos(r) * 20, 33 + math.sin(r) * 20), (34 + math.cos(r) * 26, 33 + math.sin(r) * 26)], GOLD_LIGHT, 4)
    p.dot(46, 47, 15, CREAM)
    p.dot(61, 52, 13, CREAM)
    p.rounded((33, 45, 77, 65), 10, CREAM)
    p.rounded((39, 58, 71, 65), 4, rgb("#E7E5FA"))
    for x, y in ((39, 69), (53, 70), (66, 69)):
        p.stroke([(x, y), (x - 2.5, y + 6)], PINK, 3.8)
    p.star4(72, 26, 4.5, GOLD_LIGHT)


@icon("icon-weather-snow", "sky")
def weather_snow(p):
    """下雪 / 雪粒（❄️、🌨️）：奶油云团下三朵四角形小冰晶，其中一朵暖金。"""
    # 奶油云（三圆 + 圆角条 (21,33)-(79,55)）下沿 rgb("#E0ECFF") 是阴影；三朵冰晶都是四角星：左 (30,66) GOLD_LIGHT r=6、
    #   中 (49,71) CREAM r=5.4、右 (67,65) PINK r=6，每朵中心补 1.6px 白点当冰晶反光；右上 GOLD_LIGHT 小星、左侧 PAPER 圆点。
    p.dot(34, 37, 15, CREAM)
    p.dot(52, 30, 17, CREAM)
    p.dot(67, 39, 12, CREAM)
    p.rounded((21, 33, 79, 55), 11, CREAM)
    p.rounded((29, 45, 73, 55), 5, rgb("#E0ECFF"))
    for cx, cy, rr, col in ((30, 66, 6, GOLD_LIGHT), (49, 71, 5.4, CREAM), (67, 65, 6, PINK)):
        p.star4(cx, cy, rr, col)
        p.dot(cx, cy, 1.6, rgb("#FFFFFF"))
    p.star4(72, 22, 4.2, GOLD_LIGHT)
    p.dot(23, 45, 2.1, PAPER)


@icon("icon-weather-storm", "violet")
def weather_storm(p):
    """雷雨 / 雷雨伴小冰雹（⛈️、⛈⚡）：深紫底上的奶油雷云与暖金主闪电，侧边粉/金小冰点。"""
    # 奶油雷云（三圆 + 圆角条 (21,31)-(79,54)）底边 rgb("#E2DAF7")；GOLD_LIGHT 闪电是 7 点多边形，从云底 (50,53) 向左下折到 (39,84) 再回到 (56,53)；
    #   两侧三颗冰点（左 PINK r=3.0、左 GOLD_LIGHT r=2.4、右 PINK r=2.8），右上 GOLD_LIGHT 小星。
    p.dot(32, 35, 15, CREAM)
    p.dot(51, 28, 17, CREAM)
    p.dot(67, 37, 12, CREAM)
    p.rounded((21, 31, 79, 54), 11, CREAM)
    p.rounded((29, 44, 73, 54), 5, rgb("#E2DAF7"))
    p.poly([(50, 53), (34, 70), (46, 70), (39, 84), (63, 63), (50, 63), (56, 53)], GOLD_LIGHT)
    p.dot(27, 66, 3.0, PINK)
    p.dot(24, 77, 2.4, GOLD_LIGHT)
    p.dot(72, 65, 2.8, PINK)
    p.star4(73, 23, 4.5, GOLD_LIGHT)


@icon("icon-weather-ice", "sky")
def weather_ice(p):
    """冻雨 / 冰冻（🧊）：三面可见的等距手作冰块，亮冰面 + 深蓝底沿、霜白高光和暖金冰晶。"""
    # 外层深蓝轮廓略大一圈，像软陶底沿一样托起整块冰。
    p.poly([(48, 13), (80, 30), (80, 68), (48, 85), (16, 68), (16, 30)], rgb("#24529B"))
    # 顶面（最亮）、左侧面（中间调）、右侧面（较深）各是一整块纯色，靠明度区分三个面。
    p.poly([(48, 18), (76, 32), (48, 46), (20, 32)], rgb("#EBFAFF"))
    p.poly([(20, 34), (47, 47), (47, 80), (20, 66)], rgb("#A9E2FF"))
    p.poly([(49, 47), (76, 34), (76, 66), (49, 80)], rgb("#69BDF0"))
    # 冰面反光的斜向白光与两条棱线，只画少量，保证 24px 下仍是一块清楚的方冰。
    p.stroke([(29, 53), (38, 58)], CREAM, 3.2)
    p.stroke([(29, 60), (34, 63)], CREAM, 2.4)
    p.stroke([(50, 50), (50, 78)], rgb("#4B9FE4"), 2.2)
    p.star4(62, 58, 6.6, CREAM)
    p.star4(62, 58, 2.9, GOLD)
    p.dot(72, 44, 2.4, rgb("#FFF7D2"))
    p.star4(76, 21, 4.6, GOLD_LIGHT)


@icon("icon-weather-temperature", "grape")
def weather_temperature(p):
    """温度（🌡️）：奶油温度计外壳、莓粉液柱与圆泡、右侧三道暖金刻度。"""
    # 温度计外管 CREAM 圆角块 (36,18)-(58,72) r=11；下面是圆泡（CREAM 外圈 r=12.5、亮粉 rgb("#FF93BC") 内圆 r=9.2、左上 CREAM 高光点），
    #   液柱为 rgb("#FF93BC") 5.2px 竖线 (47,66)→(47,29)；右侧实际是四道 GOLD_LIGHT 刻度（y=31/42/53/63，长 8/11/8/10）而不是 docstring 写的三道，保留原文并在此注明；右上 CREAM 小星、左侧 PINK 圆点。
    p.rounded((36, 18, 58, 72), 11, CREAM)
    p.rounded((40, 42, 54, 72), 7, rgb("#FF93BC"))
    p.dot(47, 70, 12.5, CREAM)
    p.dot(47, 70, 9.2, rgb("#FF93BC"))
    p.dot(42, 66, 2.3, CREAM)
    p.stroke([(47, 66), (47, 29)], rgb("#FF93BC"), 5.2)
    for y, ln in ((31, 8), (42, 11), (53, 8), (63, 10)):
        p.stroke([(63, y), (63 + ln, y)], GOLD_LIGHT, 3.8)
    p.star4(72, 24, 4.7, CREAM)
    p.dot(25, 35, 2.4, PINK)


@icon("icon-weather-humidity", "mint")
def weather_humidity(p):
    """湿度（💧）：奶油水滴形，右上金粉高光，底下薄荷涟漪。"""
    # 水滴由顶部 CREAM 三角 (48,17)(66,47)(30,47) + 下方 CREAM 圆 (48,55, r=19.5) 合成，左上白色弧是釉面高光；
    #   水滴内部下方 rgb("#D3F3FF") 椭圆是透亮的“水芯”，右上 GOLD_LIGHT 小星、底下一左一右两条 PAPER / MINT_DEEP 弧线是涟漪，左上 PINK 圆点。
    # 一滴圆润水滴：顶部尖、下半圆，外加独立高光。
    p.poly([(48, 17), (66, 47), (30, 47)], CREAM)
    p.dot(48, 55, 19.5, CREAM)
    p.arc((32, 37, 58, 63), 205, 260, rgb("#FFFFFF"), 3.2)
    p.ellipse((39, 55, 55, 67), fill=rgb("#D3F3FF"))
    p.star4(67, 35, 5.2, GOLD_LIGHT)
    p.arc((25, 72, 50, 82), 25, 135, PAPER, 2.8)
    p.arc((50, 72, 74, 82), 45, 155, MINT_DEEP, 2.8)
    p.dot(24, 28, 2.4, PINK)


@icon("icon-ui-location", "orchid")
def ui_location(p):
    """定位标记（📍）：奶油地图图钉，中心深梅圆孔与暖金小星，底下莓粉落点椭圆。"""
    # 从后到前：底部莓粉落点椭圆 rgb("#A7487F") (25,70)-(71,82) → 奶油图钉（圆 r=21 在 (48,38) + 向下三角到 y=79 的尖）→ PLUM 圆孔 r=10.5 → GOLD_LIGHT 四角星 r=6.5；
    #   左上白色弧线是釉面高光，右上 GOLD_LIGHT 小星、左侧 PAPER 圆点。
    p.ellipse((25, 70, 71, 82), fill=rgb("#A7487F"))
    p.dot(48, 38, 21, CREAM)
    p.poly([(29, 46), (67, 46), (48, 79)], CREAM)
    p.dot(48, 38, 10.5, PLUM)
    p.star4(48, 38, 6.5, GOLD_LIGHT)
    p.arc((34, 23, 59, 49), 205, 260, rgb("#FFFFFF"), 2.8)
    p.star4(72, 27, 5.2, GOLD_LIGHT)
    p.dot(24, 38, 2.5, PAPER)


# ---------------------------------------------------------------------------
# 导出：按登记顺序生成 96×96 RGBA PNG，文件名即 slug；也可只重画一个
# ---------------------------------------------------------------------------
# 中文名称与设计说明供 README/预览页生成脚本读取；与原 emoji 的映射在 preview 脚本中维护。
# 现状核对：在仓库内检索不到读取 ICON_TITLES 的脚本（README 生成/预览页脚本不在本仓库或已不再读取它），
#   所以这张表目前是“slug → 中文展示名”的维护者元数据。新增/删除图标时仍应与 BUILDERS 同步更新（当前两边都是 107 项）。
#   表名里的 emoji 只是给维护者对照旧图标用，不会出现在生成的 PNG 里；原 emoji → slug 的映射实际维护在 site-icons.js。
#   主题两枚的读法：theme-sun 是“深色模式下按钮显示的太阳（点击后切到浅色）”，theme-moon 是“浅色模式下显示的月亮（点击后切到深色）”，
#   见 main.js / site-shell.js 的 dark ? "icon-theme-sun" : "icon-theme-moon"；下面表里“浅色主题的太阳 / 深色主题的月亮”是从“切换目标”角度写的，指的是同一对图标。
ICON_TITLES = {
    "icon-feature-tower": "共鸣之塔", "icon-feature-toolbox": "Baigong 工具袋", "icon-feature-planet": "太阳系 3D",
    "icon-feature-voice": "网页念文字 / 麦克风", "icon-feature-lab": "顺手小实验", "icon-feature-home": "个人主页",
    "icon-game-guess": "猜数字", "icon-game-typing": "打字测试 / 输入设备", "icon-game-merge": "2048", "icon-game-snake": "贪吃蛇",
    "icon-game-fish": "大鱼吃小鱼", "icon-game-gomoku": "五子棋", "icon-game-tictactoe": "井字棋", "icon-game-chess": "国际象棋", "icon-game-go": "围棋",
    "icon-game-airplane": "飞机棋", "icon-game-monopoly": "大富翁", "icon-game-junqi": "军旗", "icon-game-xiangqi": "中国象棋", "icon-game-gamepad": "游戏手柄",
    "icon-media-camera": "摄影 / 摄像头", "icon-media-clapper": "视频作品", "icon-media-music": "音乐收藏",
    "icon-hw-audio": "音频分析", "icon-hw-flashlight": "手电筒", "icon-hw-sensors": "手机传感器", "icon-hw-touch": "触摸屏",
    "icon-hw-vibration": "震动 / 手机硬件", "icon-hw-screen": "屏幕测试", "icon-hw-network": "网络测试", "icon-hw-speed": "性能测试",
    "icon-hw-battery": "电池检测", "icon-privacy-lock": "隐私 / 锁", "icon-tool-weather": "天气", "icon-tool-api-key": "API 余额",
    "icon-stat-visitors": "访问人数", "icon-ui-refresh": "刷新 / 检查更新", "icon-theme-sun": "浅色主题的太阳", "icon-theme-moon": "深色主题的月亮",
    "icon-ui-message": "留言 / 联系", "icon-rank-trophy": "排行榜奖杯", "icon-rank-medal-gold": "金牌", "icon-rank-medal-silver": "银牌",
    "icon-rank-medal-bronze": "铜牌", "icon-rank-medal-generic": "普通奖牌", "icon-rank-crown": "皇冠", "icon-status-warning": "警告",
    "icon-status-success": "成功", "icon-status-error": "错误", "icon-status-info": "信息 / 设备信息", "icon-status-loading": "加载中",
    # 第二稿补齐：账号、共享操作、游戏反馈、硬件子页内部与整组天气状态
    "icon-account-user": "账号 / 游客", "icon-mail-envelope": "邮件验证", "icon-ui-sliders": "绑定方式 / 频段调节",
    "icon-ui-recycle": "循环 / 重复", "icon-ui-download": "下载", "icon-ui-settings": "设置 / 管理", "icon-ui-wrench": "维修 / 串口工具",
    "icon-ui-search": "搜索 / 查看", "icon-ui-clipboard": "事件记录 / 剪贴板", "icon-ui-broom": "清除记录", "icon-ui-rocket": "开始测试",
    "icon-ui-bell": "通知", "icon-ui-plug": "USB / 插头", "icon-ui-folder": "本地文件", "icon-ui-link": "网页分享 / 链接",
    "icon-ui-stopwatch": "性能计时", "icon-ui-fullscreen": "全屏", "icon-ui-play": "播放 / 继续", "icon-ui-pause": "暂停", "icon-privacy-unlock": "请求权限 / 开锁", "icon-ui-flame": "高刷新 / 强 AI / 热门",
    "icon-ui-target": "猜中 / 新纪录靶心", "icon-ui-flag": "结束棋局 / 停手", "icon-ui-heart": "感谢 / 爱心",
    "icon-status-stop": "停止", "icon-status-celebrate": "庆祝 / 完成", "icon-status-handshake": "握手 / 和棋",
    "icon-mood-smile": "开心 / 友好", "icon-mood-sad": "失落 / 游戏结束", "icon-mood-dizzy": "晕乎乎 / 失败", "icon-mood-yummy": "俏皮彩蛋",
    "icon-drink-coffee": "请喝咖啡", "icon-drink-tea": "请喝茶", "icon-ui-robot": "AI 思考", "icon-ui-help": "未知 / 帮助", "icon-ui-mouse": "鼠标输入",
    "icon-hw-waveform": "实时波形", "icon-hw-stats": "音量统计 / 测试报告", "icon-hw-storage": "浏览器存储", "icon-hw-cpu": "CPU / 处理器",
    "icon-hw-thread": "Web Worker 线程", "icon-hw-palette": "Canvas / 系统偏好", "icon-hw-film": "FPS / 胶片", "icon-hw-measure": "屏幕尺 / 方向",
    "icon-status-dot-green": "状态灯 · 正常 / 在线", "icon-status-dot-red": "状态灯 · 离线 / 较低", "icon-status-dot-yellow": "状态灯 · 一般 / 未询问",
    "icon-status-dot-orange": "状态灯 · 延迟较高", "icon-privacy-dna": "浏览器指纹 / DNA", "icon-hw-latency": "延迟 / 信号发射", "icon-hw-wireless": "Wi-Fi / 连接",
    "icon-weather-cloud": "阴天", "icon-weather-fog": "雾", "icon-weather-rain": "下雨", "icon-weather-snow": "下雪 / 雪粒",
    "icon-weather-drizzle": "太阳雨 / 毛毛雨", "icon-weather-storm": "雷雨 / 冰雹", "icon-weather-ice": "冻雨 / 冰冻", "icon-weather-temperature": "温度",
    "icon-weather-humidity": "湿度", "icon-ui-location": "位置标记",
}


def render_icon(slug: str, scale: int = 1, out_dir: Path | None = None) -> Path:
    """画出一枚图标并保存 PNG；scale=1 输出 96px，scale=2 输出 192px 大图。"""
    # 参数与副作用：
    #   slug：必须是 BUILDERS 里登记的完整 slug（如 "icon-feature-tower"），未知时抛 KeyError；
    #   scale：1 → 96px（网站正式用，写仓库 assets/icons/）；2 → 192px（只供检查，写仓库外目录）；
    #   out_dir：可选，指定输出目录，会覆盖下面按 scale 选的默认目录。
    # 流程：clay_tile(色板) 新建一张带陶牌底的大画布 → 把 Painter 交给该图标的绘制函数画图案（返回值忽略，直接画在 image 上）→
    #   缩放到目标边长 → mkdir -p → 保存 <slug>.png；返回写入的完整路径。每个图标的绘制互不影响。
    if slug not in BUILDERS:
        raise KeyError(f"未知图标：{slug}")
    image, painter = clay_tile(BUILDERS[slug]["tile"])
    BUILDERS[slug]["draw"](painter)
    size = FINAL * scale
    # DRAW=384 是超采样画布边长；只有目标边长不等于 384 时才需要 LANCZOS 缩小：scale=1 → 96，scale=2 → 192。
    #   当前命令行只开放 scale 1/2；如果以后在代码里传 scale=4，size 正好等于 DRAW，就不会再缩放（直接保存 384px 原图）。
    if size != DRAW:
        # 96 的整数倍放大用 LANCZOS，保持原边缘干净；默认 FINAL=96 时直接缩到 96。
        image = image.resize((size, size), Image.Resampling.LANCZOS) if scale != 1 else image.resize((FINAL, FINAL), Image.Resampling.LANCZOS)
    # 默认 PNG 已压缩且轻量；optimize=True 让透明边缘调色板更小。
    # 正式图标统一写入 assets/icons/；192px 只作检查用，另存在仓库外预览目录，绝不会覆盖网站使用的 96px 文件。
    # 默认输出目录：scale==1 写仓库 assets/icons/（正式素材）；其它倍率写 ROOT.parent/_tmp/icons-preview/icons-<边长>/，
    #   即仓库父目录下的 _tmp（不是系统临时目录，但同样在仓库之外），所以 192px 检查图绝不会覆盖网站使用的 96px 文件。
    target_dir = out_dir or ((ROOT / "assets" / "icons") if scale == 1 else (ROOT.parent / "_tmp" / "icons-preview" / f"icons-{FINAL * scale}"))
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{slug}.png"
    image.save(target, "PNG", optimize=True)
    return target


def generate_all(only: str | None = None, scale: int = 1) -> list[Path]:
    """生成所有图标，或按 slug 精确重画一枚。"""
    # only 为 None 时按 BUILDERS 的登记顺序生成全部；传字符串时它必须是完整 slug（短名解析只在命令行入口做，
    #   直接调用本函数传短名会由 render_icon 抛 KeyError）。返回每个图标的写入路径列表，顺序与生成顺序一致。
    targets = [only] if only else list(BUILDERS)
    output = []
    for slug in targets:
        output.append(render_icon(slug, scale=scale))
    return output


# 命令行入口：只有直接运行本文件才会执行（被 import 时不会生成任何文件）。参数只有下面两个：
#   --only <slug 或唯一子串>：只重画一枚；--scale 1|2：96px 正式图 / 192px 检查大图；没有其它参数。
#   短名解析：先把字符串当成完整 slug 试；不是的话用 `only_slug in name` 做子串匹配，恰好 1 个候选才采用，
#   0 个或多个都 SystemExit 并打印候选（无候选时打印全部 slug）。argparse 帮助文字里的“icon-game-2048”只是说明
#   2048 对应的图标叫 icon-game-merge，实际并不存在 icon-game-2048 这个 slug（帮助文字保留原文，本轮不改字符串）。
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="生成 maomaowang.top「星屑软陶徽章」原创图标：正式输出到 assets/icons/，大图检查输出到仓库外 _tmp/")
    parser.add_argument("--only", help="只重画一枚，例如 icon-game-2048 对应的 icon-game-merge 或 icon-feature-tower")
    parser.add_argument("--scale", type=int, default=1, choices=[1, 2], help="1=96px 网站用；2=192px 检查大图")
    args = parser.parse_args()
    # 常见短名纠错：如果只记得 slug 关键字，给出明确候选而不是误写文件。
    only_slug = args.only
    # 这一分支就是“短名纠错”：matches 是包含该子串的全部 slug（例如 tower → icon-feature-tower）。
    #   唯一命中才替换成完整 slug；没有或多于一个都直接退出，不会误写文件。
    if only_slug and only_slug not in BUILDERS:
        matches = [name for name in BUILDERS if only_slug in name]
        if len(matches) == 1:
            only_slug = matches[0]
        else:
            raise SystemExit(f"未知图标 {only_slug!r}；候选：" + ", ".join(matches or list(BUILDERS)))
    # 到这里 only_slug 要么是 None（全部生成），要么已经是 BUILDERS 里的完整 slug。脚本只打印数量与输出目录，
    #   不写 HTML/CSS/JS、不递增任何版本号——素材更新后的 ?v=/CACHE_NAME 由维护流程另行处理。
    files = generate_all(only_slug, args.scale)
    print(f"已生成 {len(files)} 枚 → {files[0].parent}")
