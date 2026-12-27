# -*- coding: utf-8 -*-
"""maomaowang.top · 大鱼吃小鱼（games/fish.html）原创素材生成脚本。

用途
----
为《大鱼吃小鱼》用 Python + Pillow 的几何绘制原创生成整套素材，输出到
assets/games/fish/（由 games/fish.html 在运行时通过 /assets/games/fish/... 加载）：
  - 7 张鱼素材（320×320 RGBA 透明 PNG）：玩家鱼、2 种小鱼、2 种中鱼、2 种大鱼；
  - 2 张水下背景（800×800 不透明 RGB PNG）：亮色主题 bg_light.png、暗色主题 bg_dark.png；
  - 1 张动态气泡（64×64 RGBA 透明 PNG）：bubble.png，页面里用它做少量上浮气泡装饰。

设计约定（改素材或改绘制代码前先看）
------------------------------------
1. 风格对齐站内「星屑软陶徽章」：圆润饱满的软陶体块、上亮下深的柔和渐变、
   左上方釉面高光、深色同系描边、金杏色四角星屑点缀；颜色取自 site-system.css
   的 --mm-*（紫罗兰 / 兰花粉 / 薄荷 / 杏橙 / 浆果红）并延伸成软陶色板。
2. 所有图片都由下面的几何形状原创画出，不使用 emoji、字体、外部图片、AI 生图或网络。
3. 鱼素材都朝 +x（向右）：碰撞圆心 = 图像正中心 (160,160)，图像半宽 = 2.2 × 碰撞半径 r，
   也就是整个图像宽度 = 4.4r（常量 ART_SPAN，必须与 games/fish.html 里的 ART_SPAN 一致）。
   因此游戏里按「圆心 (x,y)、目标边长 4.4r」绘制时，图像中心和碰撞圆完全对齐，
   尾巴、背鳍和星屑在透明留白里，不影响碰撞圆大小。
4. 绘制时先在 4 倍超采样画布上画，再 LANCZOS 缩到成品尺寸，边缘柔和没有锯齿。
   背景使用 2 倍超采样（1600→800），细节低对比、把视觉中心让给鱼。
5. 随机只使用固定种子的 random.Random(...)（背景的小星点），每次运行结果稳定可复现。

如何重新生成（只需要标准库 + Pillow，不联网、不读第三方图片）
------------------------------------------------------------
    <捆绑 python> scripts/generate_fish_assets.py
    <捆绑 python> scripts/generate_fish_assets.py --only fish_player,fish_large_berry
    <捆绑 python> scripts/generate_fish_assets.py --preview-dir C:/.../_tmp/fish-verify/preview
--only 写素材名（不含 .png），逗号分隔；--preview-dir 把素材预览拼图写到仓库外的目录（不参与线上）。
只重画素材后，记得让 games/fish.html 的引用 ?v= 与站点的 sw.js 预缓存清单/缓存名同步（由主维护者统一处理）。
"""
# ============================================================================
# 【2026-12-27 注】补充说明（原 docstring 保持原样；这里只增补现状、参数与数据流）
# ----------------------------------------------------------------------------
# 一、输出与页面约定（2026-12-27 核对）
#   · 共 10 张 PNG 输出到 assets/games/fish/：7 张鱼（fish_player、fish_small_mint、fish_small_sky、fish_medium_apricot、
#     fish_medium_orchid、fish_large_berry、fish_large_grape，都是 320×320 RGBA 透明底）、2 张背景（bg_light、bg_dark，800×800 不透明 RGB）、
#     1 张动态气泡（bubble，64×64 RGBA 透明底）。文件名 = FISH_SPECS 的键（或 all_asset_names() 里的固定名）+ “.png”。
#   · games/fish.html 的 initFishAssets() 用 loadFishAsset(key, file) 登记素材：键是 player / small_mint / small_sky / medium_apricot /
#     medium_orchid / large_berry / large_grape / bg_light / bg_dark / bubble，文件是 fish_<键>.png（背景和气泡同名）；
#     FISH_SKIN_COLORS 里 6 种非玩家皮肤的主色与本脚本的 base 色一致，图片没加载出来时页面用它们画椭圆鱼兜底。
#   · games/fish.html 的 ASSET_VERSION = '?v=1'：所有素材地址后面都拼 ?v=1；sw.js 的 CORE_ASSETS 里这 10 张也带 ?v=1。
#     重画并替换素材内容后，要同步递增页面的 ASSET_VERSION、sw.js 里的素材地址与 CACHE_NAME（维护流程另行处理；本轮纯注释不动版本号）。
#   · ART_SPAN 的约定：脚本里的 ART_SPAN=2.2 必须与 games/fish.html 的 const ART_SPAN=2.2 完全一致。页面绘制是
#     drawImage(art.img, -r*ART_SPAN, -r*ART_SPAN, r*ART_SPAN*2, r*ART_SPAN*2)，即“图像中心=碰撞圆心、图像半宽=2.2×碰撞半径”；
#     脚本绘制时用 R = 320/(2×ART_SPAN) ≈ 72.7 作为 1 倍半径、所有部件相对 R 定位。改 ART_SPAN 会改变鱼相对碰撞圆的比例，
#     页面与脚本必须同时改并重新试玩碰撞手感（碰撞逻辑在 fish.html 里，本脚本不管）。
# 二、命令行参数（在 main() 里定义；文件头只列了前两个示例）
#   --only <名字,名字>：只生成指定素材（不含 .png；可用名 = FISH_SPECS 的 7 个键 + bg_light、bg_dark、bubble），逗号分隔、可带空格；
#     空字符串表示全部生成。名字写错会 SystemExit 并列出全部可选名（build_asset 对未知名字也会抛 ValueError）。
#   --out <目录>：改变输出目录（默认仓库 assets/games/fish/）；只有 --out 能改输出位置，不传就是直接覆盖仓库正式素材。
#   --preview-dir <目录>：额外把 4 张检查图（preview_light.png、preview_dark.png、preview_assets.png、preview_backgrounds.png）写进该目录；
#     它不参与线上、也不在 assets/games/fish/ 里。注意：预览的 compose_preview() 会读取 out_dir 里全部 10 张素材，缺任何一张都会报错，
#     所以 --preview-dir 最好和完整生成一起用；目录建议放仓库外（本脚本不像 snake 脚本那样强制拒绝仓库内路径，写进仓库会变成未跟踪文件）。
# 三、结构与自检口径
#   · 从上到下：颜色/渐变工具 → 贝塞尔与正弦采样 → ClayCanvas（超采样 + 分层作画）→ FISH_SPECS 七种鱼的“外观规格 + 色板” →
#     draw_fish_art() 按规格画鱼 → draw_background() 画亮/暗背景 → draw_bubble() 画动态气泡 → build_asset()/save_asset()/compose_preview()/main()。
#   · save_asset() 在保存前做断言（assert；python -O 会跳过，请不要用 -O 运行）：鱼 320×320 RGBA、四角 alpha=0、图像正中心 alpha>200（保证碰撞圆心在鱼身上）；
#     背景 800×800 RGB；气泡 64×64 RGBA 且左上角透明。不合格直接抛 AssertionError，不写出坏文件。
#   · 脚本没有输出数量自检、不做新旧图对比；画面好坏靠 --preview-dir 的检查图（或 read_image）人工看。
#   · import 本模块不会生成文件（入口在 if __name__ == "__main__" 保护下）；背景的随机星屑用固定种子（light=20261226、dark=20261227），重跑结果可复现。
# ============================================================================
from __future__ import annotations

import argparse
import hashlib
import io
import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# 基础常量：路径、尺寸、超采样倍率与“图像半宽 = 多少倍碰撞半径”
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent            # 仓库根目录（本脚本在 scripts/ 下）
OUT_DIR = ROOT / "assets" / "games" / "fish"             # 默认输出目录（仅此目录下的 PNG 会入库）

FISH_SIZE = 320          # 鱼素材成品边长（px）：最大鱼 r=60 时游戏里绘制 4.4×60=264px，320 够清晰不浪费
FISH_SUPER = 4           # 鱼素材超采样倍率：320 → 1280 画布上绘制，最后 LANCZOS 缩回 320
ART_SPAN = 2.2           # 图像半宽 = ART_SPAN × 碰撞半径 r（与 games/fish.html 的 ART_SPAN 保持一致）

BG_SIZE = 800            # 背景成品边长（px），正好等于画布逻辑尺寸 800×800
BG_SUPER = 2             # 背景超采样倍率：800 → 1600 画布上画，再缩回 800

BUBBLE_SIZE = 64         # 气泡素材成品边长（px），页面里按 12~64px 缩放绘制
BUBBLE_SUPER = 4         # 气泡超采样倍率

# 四个方向都保留的“透明安全角”：鱼用 +x 朝向，左右两端分别可能被尾鳍/嘴占用；
# 素材生成后会检查四角完全透明（alpha=0），防止误把背景或矩形底烘焙进素材。
# 【2026-12-27 注】这个常量当前没有被任何代码引用（透明角检查在 save_asset() 里直接列出了四个角的坐标），属于预留的说明性常量。
TRANSPARENT_CORNERS = 4

# ---------------------------------------------------------------------------
# 颜色工具与调色板
# ---------------------------------------------------------------------------


def rgb(value: str) -> tuple[int, int, int]:
    """把 #RRGGBB 十六进制颜色字符串转成 Pillow 用的整数 RGB 三元组。"""
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    """两色线性插值：t=0 返回 a，t=1 返回 b；用来做上亮下暗的软陶渐变。"""
    t = min(1.0, max(0.0, t))
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def interp_stops(stops: list[tuple[float, tuple[int, int, int]]], t: float) -> tuple[int, int, int]:
    """按若干颜色停靠点（位置 0~1 + RGB）求 t 处的颜色；用于一条渐变的多个明暗层次。"""
    if t <= stops[0][0]:
        return stops[0][1]
    for i in range(1, len(stops)):
        p0, c0 = stops[i - 1]
        p1, c1 = stops[i]
        if t <= p1:
            return mix(c0, c1, (t - p0) / max(1e-9, p1 - p0))
    return stops[-1][1]


def make_vgrad(w: int, h: int, stops: list[tuple[float, tuple[int, int, int]]]) -> Image.Image:
    """生成一张 w×h 的竖直渐变 RGB 图（从上到下按 stops 插值）。
    做法：先生成 1×h 的单列像素再横向放大（最近邻），比逐行画线快，也足够平滑。"""
    h = max(1, int(h))
    w = max(1, int(w))
    column = Image.new("RGB", (1, h))
    column.putdata([interp_stops(stops, i / max(1, h - 1)) for i in range(h)])
    return column.resize((w, h), Image.Resampling.NEAREST)


# ---------------------------------------------------------------------------
# 贝塞尔曲线与小工具
# ---------------------------------------------------------------------------


def bez(p0, p1, p2, p3, n: int = 20) -> list[tuple[float, float]]:
    """三次贝塞尔曲线采样成折线点列表（不含起点，含终点；方便多段拼接成一条闭合轮廓）。
    软陶风格里的尾巴、背鳍、鱼鳍都用它画出圆润的弧线，而不是硬邦邦的直线多边形。"""
    out = []
    for i in range(1, n + 1):
        t = i / n
        u = 1 - t
        x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0]
        y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
        out.append((x, y))
    return out


def sine_wave(x0: float, x1: float, y0: float, amp: float, period: float, phase: float, steps: int = 48):
    """生成一条水平正弦波折线（水波/沙丘轮廓用）：y = y0 + amp × sin(2π·x/period + phase)。"""
    pts = []
    for i in range(steps + 1):
        x = x0 + (x1 - x0) * i / steps
        y = y0 + amp * math.sin((x / period) * math.tau + phase)
        pts.append((x, y))
    return pts


_RADIAL_CACHE: dict[tuple[int, int], Image.Image] = {}


def radial_mask(w: int, h: int) -> Image.Image:
    """生成一张 w×h 的 L 模式径向蒙版：中心 255、边缘 0，边缘用 smoothstep 平滑过渡。
    用它给背景叠加很淡的柔光/光晕（不用高斯模糊，速度快且不会出现矩形边界）。
    先在 96×96 小图上逐像素计算再双三次放大，避免大图逐像素循环太慢。"""
    # 【2026-12-27 注】_RADIAL_CACHE 的键是 (w, h)，值是 L 模式图；先在 96×96 网格上把坐标归一化到 [-1,1)，
    #   d=sqrt(dx²+dy²)，v=max(0,1-d) 线性衰减到 0，再做 v²(3-2v) 的 smoothstep 平滑，最后 255×v 四舍五入成灰度；
    #   small.resize((w,h), BICUBIC) 放大后存入缓存。调用方要调强度时用 Image.point 生成新图（不改缓存里的原图）；w/h 至少为 2。
    w = max(2, int(w))
    h = max(2, int(h))
    key = (w, h)
    if key not in _RADIAL_CACHE:
        n = 96
        small = Image.new("L", (n, n))
        vals = []
        for j in range(n):
            for i in range(n):
                dx = (i + 0.5) / n * 2 - 1          # 归一化到 [-1,1)
                dy = (j + 0.5) / n * 2 - 1
                d = math.sqrt(dx * dx + dy * dy)
                v = max(0.0, 1.0 - d)               # 到椭圆边缘线性衰减到 0
                v = v * v * (3 - 2 * v)             # smoothstep 让光斑边缘更柔和
                vals.append(int(round(255 * v)))
        small.putdata(vals)
        _RADIAL_CACHE[key] = small.resize((w, h), Image.Resampling.BICUBIC)
    return _RADIAL_CACHE[key]


# ---------------------------------------------------------------------------
# ClayCanvas：带超采样的小画笔。所有坐标都按“设计坐标”传入，内部乘 k 换算到超采样像素。
# ---------------------------------------------------------------------------


class ClayCanvas:
    """在 RGBA 画布上分层作画的小工具，专门服务软陶风格：
    - 不透明填充用 paste/gradient + 蒙版（形状边缘由蒙版决定，缩小时抗锯齿）；
    - 半透明叠加（高光、腮红、水波、星屑）统一放在临时透明图层里画，再 alpha_composite 融入，
      避免 Pillow 直接往 RGBA 图上画半透明色时“覆盖 alpha”导致颜色发脏；
    - 需要限制在某个形状里的高光/花纹，用 clip 蒙版（L 图）裁剪临时图层的 alpha。"""

    def __init__(self, design_w: int, design_h: int, final_w: int, final_h: int, supersample: int):
        # 【2026-12-27 注】五个参数：design_w/design_h 是设计坐标系尺寸（鱼与背景都等于成品边长，坐标直接用 0–320 / 0–800），
        #   final_w/final_h 是成品像素尺寸，supersample 是超采样倍率（鱼 4、背景 2、气泡 4）。
        #   k = final_w×supersample/design_w：设计坐标 → 超采样像素的倍率；W、H 是超采样画布边长（鱼 1280×1280、背景 1600×1600、气泡 256×256）。
        #   主画布 self.img 是一张全透明 RGBA，所有方法都直接改它；finish() 再缩到 final_w×final_h。
        self.design_w = design_w
        self.design_h = design_h
        self.final_w = final_w
        self.final_h = final_h
        self.k = final_w * supersample / design_w      # 设计单位 → 超采样像素的倍率
        self.W = int(round(design_w * self.k))         # 超采样画布宽
        self.H = int(round(design_h * self.k))         # 超采样画布高
        self.img = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))

    # ---- 坐标换算 ----
    def _v(self, value: float) -> int:
        """单个设计坐标 → 超采样像素坐标（四舍五入）。"""
        return int(round(value * self.k))

    def _p(self, point) -> tuple[int, int]:
        """点 (x,y) 设计坐标 → 超采样像素坐标。"""
        return (self._v(point[0]), self._v(point[1]))

    def _box(self, box) -> tuple[int, int, int, int]:
        """框 (x0,y0,x1,y1) 设计坐标 → 超采样像素框。"""
        return tuple(self._v(value) for value in box)

    def _pts(self, points) -> list[tuple[int, int]]:
        # 【2026-12-27 注】批量把设计坐标点列转成超采样像素点列（给 polygon / line 用）。
        return [self._p(point) for point in points]

    def _w(self, width: float) -> int:
        """线宽（设计像素）→ 超采样像素，至少 1px 以免细线消失。"""
        return max(1, int(round(width * self.k)))

    # ---- 蒙版 ----
    def mask_ellipse(self, box) -> Image.Image:
        """生成椭圆形状的 L 蒙版（255 表示形状内部）。"""
        mask = Image.new("L", (self.W, self.H), 0)
        ImageDraw.Draw(mask).ellipse(self._box(box), fill=255)
        return mask

    def mask_poly(self, points) -> Image.Image:
        """生成多边形/闭合曲线的 L 蒙版。"""
        mask = Image.new("L", (self.W, self.H), 0)
        ImageDraw.Draw(mask).polygon(self._pts(points), fill=255)
        return mask

    # ---- 图层 ----
    def new_layer(self) -> tuple[Image.Image, ImageDraw.ImageDraw]:
        """新建一张与画布同尺寸的全透明 RGBA 临时图层，返回 (图层, 它的 Draw 对象)。
        用法：layer, d = c.new_layer(); d.ellipse(...); c.composite(layer[, clip=蒙版])。"""
        layer = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
        return layer, ImageDraw.Draw(layer)

    def composite(self, layer: Image.Image, clip: Image.Image | None = None) -> None:
        """把临时图层叠回主画布；clip 是一个 L 蒙版，给了就把图层的透明度乘上它（只留在蒙版范围内）。"""
        if clip is not None:
            layer.putalpha(ImageChops.multiply(layer.getchannel("A"), clip))
        self.img.alpha_composite(layer)

    # ---- 渐变填充（不透明）----
    def fill_grad_poly(self, points, stops, y0: float | None = None, y1: float | None = None) -> None:
        """用竖直渐变填满一个多边形/闭合曲线；渐变范围默认取形状的上下边界（设计坐标 y0、y1）。"""
        if y0 is None:
            y0 = min(p[1] for p in points)
        if y1 is None:
            y1 = max(p[1] for p in points)
        mask = self.mask_poly(points)
        self._paste_mask_grad(mask, y0, y1, stops)

    def fill_grad_ellipse(self, box, stops) -> None:
        """用竖直渐变填满一个椭圆；渐变范围取椭圆的上下边界。"""
        mask = self.mask_ellipse(box)
        self._paste_mask_grad(mask, box[1], box[3], stops)

    def _paste_mask_grad(self, mask: Image.Image, y0: float, y1: float, stops) -> None:
        """内部工具：把 y0~y1 范围的竖直渐变按蒙版贴到主画布（蒙版外保持原样）。"""
        # 【2026-12-27 注】先把 y0→y1 换算成画布像素范围并夹在画布内，生成与这段范围等高的整幅渐变竖条；再取蒙版 bbox 与渐变范围的重叠子矩形，
        #   对这块小区域做 img.paste(渐变, 位置, 蒙版)。用 paste（不是 alpha_composite）因为渐变色不透明：蒙版非空处直接覆盖主画布像素，蒙版外不动。
        #   边缘超采样像素由 finish() 的 LANCZOS 缩小抗锯齿；蒙版为空或与范围不相交时直接 return。
        py0 = max(0, self._v(y0))
        py1 = min(self.H, self._v(y1))
        full = make_vgrad(self.W, max(1, py1 - py0), stops)
        # 只处理蒙版的包围盒，避免整幅 paste 做无谓的拷贝：
        bbox = mask.getbbox()
        if not bbox:
            return
        bx0, by0, bx1, by1 = bbox
        bx0, by0 = max(bx0, 0), max(by0, py0)
        bx1, by1 = min(bx1, self.W), min(by1, py1)
        if bx1 <= bx0 or by1 <= by0:
            return
        sub_grad = full.crop((bx0, by0 - py0, bx1, by1 - py0))
        sub_mask = mask.crop((bx0, by0, bx1, by1))
        self.img.paste(sub_grad, (bx0, by0), sub_mask)

    def fill_solid_poly(self, points, color: tuple[int, int, int]) -> None:
        """用纯色不透明地填满多边形（背景沙丘等不需要渐变的大块面用）。"""
        mask = self.mask_poly(points)
        self.img.paste(Image.new("RGB", (self.W, self.H), color), (0, 0), mask)

    # ---- 半透明叠加笔触 ----
    def stroke(self, points, color: tuple[int, int, int, int], width: float, closed: bool = False,
               clip: Image.Image | None = None, caps: bool = True) -> None:
        """画一条或多条圆头折线（半透明颜色也可以）。width 是设计像素线宽。
        caps=True 时在端点补圆点模拟圆头笔触；closed=True 时首尾相连（轮廓线用）。"""
        layer, d = self.new_layer()
        pts = self._pts(points)
        w = self._w(width)
        if closed:
            pts = pts + [pts[0]]
        if len(pts) >= 2:
            d.line(pts, fill=color, width=w, joint="curve")
        if caps or closed:
            r = w / 2.0
            cap_pts = pts if closed else (pts[0], pts[-1])
            for x, y in cap_pts:
                d.ellipse((x - r, y - r, x + r, y + r), fill=color)
        self.composite(layer, clip)

    def fill_ellipse_overlay(self, box, color: tuple[int, int, int, int], clip: Image.Image | None = None) -> None:
        """在临时图层上画一个半透明椭圆并叠回（高光、腮红、肚皮等）。"""
        layer, d = self.new_layer()
        d.ellipse(self._box(box), fill=color)
        self.composite(layer, clip)

    def fill_poly_overlay(self, points, color: tuple[int, int, int, int], clip: Image.Image | None = None) -> None:
        """在临时图层上画一个半透明多边形并叠回（柔光带、色块等）。"""
        layer, d = self.new_layer()
        d.polygon(self._pts(points), fill=color)
        self.composite(layer, clip)

    def star4(self, cx: float, cy: float, radius: float, color: tuple[int, int, int, int],
              inner: float = 0.30, clip: Image.Image | None = None) -> None:
        """本站星屑母题：四角星（四个长尖角 + 四个很短的凹角），用于玩家/鱼身/背景点缀。
        inner 控制凹进去的比例，0.30 看起来像柔和的软陶四角星而不是尖锐十字。"""
        pts = []
        for i in range(8):
            ang = -math.pi / 2 + i * math.pi / 4
            r = radius if i % 2 == 0 else radius * inner
            pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
        self.fill_poly_overlay(pts, color, clip)

    def soft_spot(self, cx: float, cy: float, rx: float, ry: float, color: tuple[int, int, int], alpha: int) -> None:
        """柔光斑：用径向蒙版做出中心较亮、边缘渐隐到透明的大椭圆光晕（背景光场用）。"""
        # 【2026-12-27 注】坐标：中心 (cx,cy) 与半径 rx/ry 都是设计坐标（rx/ry 是横向/纵向半径）；蒙版像素尺寸 = 2×rx×k 等，再按 alpha/255 调强度。
        #   radial_mask 的返回值来自 _RADIAL_CACHE，.point(...) 会新建一张 L 图，不会改坏缓存；光斑可以伸出画布边缘，超出的部分由下面四个 max/min 手动裁掉。
        #   最后把蒙版作为 alpha 贴到纯色透明层（color + (0,)），alpha_composite 到主画布。
        w = max(2, int(round(rx * 2 * self.k)))
        h = max(2, int(round(ry * 2 * self.k)))
        grad = radial_mask(w, h).point(lambda v: int(v * alpha / 255))
        full = Image.new("L", (self.W, self.H), 0)
        x0 = int(round(cx * self.k - w / 2))
        y0 = int(round(cy * self.k - h / 2))
        # 手动裁剪到画布内（光斑允许伸出画布边缘，超出的部分直接丢掉）
        sx0, sy0 = max(0, -x0), max(0, -y0)
        dx0, dy0 = max(0, x0), max(0, y0)
        cw = min(w - sx0, self.W - dx0)
        ch = min(h - sy0, self.H - dy0)
        if cw <= 0 or ch <= 0:
            return
        full.paste(grad.crop((sx0, sy0, sx0 + cw, sy0 + ch)), (dx0, dy0))
        layer = Image.new("RGBA", (self.W, self.H), color + (0,))
        layer.putalpha(full)
        self.img.alpha_composite(layer)

    def finish(self) -> Image.Image:
        """把超采样画布缩小到成品尺寸（LANCZOS 高质量缩小，边缘柔和不锯齿），返回成品 RGBA 图。"""
        img = self.img
        if img.size != (self.final_w, self.final_h):
            img = img.resize((self.final_w, self.final_h), Image.Resampling.LANCZOS)
        return img


# ---------------------------------------------------------------------------
# 鱼的色板与外观规格
# 每个槽位的含义：
#   top/base/bottom  身体从上到下的软陶渐变（顶部受光最亮，腹部最沉）
#   outline          深色同系描边（亮/暗背景下都能把鱼从水里“抠”出来）
#   belly            肚皮浅色；cheek 腮红；star 星屑/亮点；pattern 花纹色
#   fin_top/fin_bottom/fin_hi  背鳍/腹鳍/胸鳍的渐变与高光；tail_* 是尾鳍专用颜色
#   eye_white/pupil/eye_glint/brow/mouth  眼睛与表情
# 所有颜色都是 6 位十六进制，统一用 rgb() 转成整数三元组再参与渐变。
# 【2026-12-27 注】结构字段逐项含义（数值单位都是“R”，即 1 倍碰撞半径；R = FISH_SIZE/(2×ART_SPAN) ≈ 72.7 个设计坐标单位）：
#   kind        "player"（玩家鱼）/ "small" / "medium" / "large"（大鱼）：决定体型层级与若干分支（玩家专属金冠、星屑、金色虹膜；large 肚皮更透明；大鱼背鳍走 dorsal=="spiky" 分支）
#   body_len    身体椭圆的横向半轴（X 方向，朝右为正）；body_h 纵向半轴
#   tail_len    尾叶最远伸到 x=-tail_len（相对圆心）；tail_spread 上下尾叶尖端到中心的竖直距离
#   dorsal      背鳍类型：只有 "spiky" 有专门代码分支（大鱼三根尖刺）；"crown" 与 "soft" 都走圆润背鳍分支，玩家与其它鱼的区别由 kind 判断
#   eye_style   眼睛类型：只有 "fierce" 有专门分支（半眯凶眼 + 粗斜眉 + 小尖牙）；"bright" 与 "round" 都走圆亮大眼分支（玩家额外加金色虹膜与额前小星，由 kind 判断）
#   eye_r       眼白半径（相对 R）；瞳孔半径 pr = eye_r×系数×R（系数见 draw_fish_art 的眼睛分支）
#   pattern     身上花纹："stars"（玩家：有星星标记；花纹循环里不匹配任何分支，玩家星屑在下面的 kind=="player" 分支里画）、
#               "stripes"（三条竖条纹）、"dots" / "dots_small"（奶油小圆点，数量与大小由分支里的表决定）、"scales"（三组鱼鳞弧线）
#   star_scale  非玩家鱼身侧那一颗四角星屑的缩放（玩家分支不使用它，玩家固定画三颗小点 + 一颗大星）
# 颜色槽（colors 字典）在上面注释块里已逐项说明。字段写错/缺键会在绘制对应鱼时 KeyError 或走不到预期分支——改规格后请用 --only 单独重画并看预览。
# ---------------------------------------------------------------------------
FISH_SPECS: dict[str, dict] = {
    # 玩家鱼：紫罗兰身体 + 金色背鳍/胸鳍/尾尖 + 身侧四角星屑 + 大亮眼，辨识度最高
    "fish_player": {
        "kind": "player", "body_len": 1.38, "body_h": 0.97, "tail_len": 2.00, "tail_spread": 0.86,
        "dorsal": "crown", "eye_style": "bright", "eye_r": 0.255, "pattern": "stars", "star_scale": 1.0,
        "colors": {
            "top": rgb("#C4ABFF"), "base": rgb("#906EEC"), "bottom": rgb("#6747CB"),
            "outline": rgb("#38246E"), "belly": rgb("#F1E6FF"), "cheek": rgb("#FF8FC8"),
            "fin_top": rgb("#FFE9A6"), "fin_bottom": rgb("#F3AE52"), "fin_hi": rgb("#FFF8DA"),
            "tail_top": rgb("#A688F4"), "tail_bottom": rgb("#6F50D2"), "tail_hi": rgb("#FFE18A"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#2B1746"), "eye_glint": rgb("#FFD978"),
            "brow": rgb("#38246E"), "mouth": rgb("#3A2365"), "star": rgb("#FFE07A"),
            "pattern": rgb("#E3D4FF"), "shade": rgb("#5B3FB0"),
        },
    },
    # 小鱼 A：薄荷绿圆滚滚的小鱼（薄荷取自 --mm-mint，深薄荷描边保证亮底可读）
    "fish_small_mint": {
        "kind": "small", "body_len": 1.30, "body_h": 0.98, "tail_len": 1.86, "tail_spread": 0.76,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.275, "pattern": "dots_small", "star_scale": 0.72,
        "colors": {
            "top": rgb("#A7F5E4"), "base": rgb("#57D8C2"), "bottom": rgb("#2BA792"),
            "outline": rgb("#11544D"), "belly": rgb("#E2FCF5"), "cheek": rgb("#FFA9CF"),
            "fin_top": rgb("#66DCC8"), "fin_bottom": rgb("#1D8679"), "fin_hi": rgb("#D2FAF1"),
            "tail_top": rgb("#57D2BF"), "tail_bottom": rgb("#1B7E73"), "tail_hi": rgb("#C9F7EE"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#1C2B33"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#11544D"), "mouth": rgb("#135E56"), "star": rgb("#FFF4C2"),
            "pattern": rgb("#DFFCF5"), "shade": rgb("#177668"),
        },
    },
    # 小鱼 B：天蓝奶油条纹小鱼（同一体型的小变体，让小鱼群不千篇一律）
    "fish_small_sky": {
        "kind": "small", "body_len": 1.30, "body_h": 0.98, "tail_len": 1.86, "tail_spread": 0.76,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.275, "pattern": "stripes", "star_scale": 0.72,
        "colors": {
            "top": rgb("#BBDDFF"), "base": rgb("#7CBBF4"), "bottom": rgb("#4D91DE"),
            "outline": rgb("#24437D"), "belly": rgb("#ECF6FF"), "cheek": rgb("#FFA9CF"),
            "fin_top": rgb("#8FC5F7"), "fin_bottom": rgb("#3B76C4"), "fin_hi": rgb("#E4F3FF"),
            "tail_top": rgb("#74B2EE"), "tail_bottom": rgb("#3168B4"), "tail_hi": rgb("#D7ECFF"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#1E2A4A"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#24437D"), "mouth": rgb("#26467E"), "star": rgb("#FFF4C2"),
            "pattern": rgb("#FFF1D2"), "shade": rgb("#3268AE"),
        },
    },
    # 中鱼 A：杏橙/金鱼（取自 PALETTES["apricot"] 的暖色，身上有奶油小圆点）
    "fish_medium_apricot": {
        "kind": "medium", "body_len": 1.40, "body_h": 0.97, "tail_len": 1.98, "tail_spread": 0.84,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.235, "pattern": "dots", "star_scale": 0.85,
        "colors": {
            "top": rgb("#FFDDA6"), "base": rgb("#F5AC62"), "bottom": rgb("#DD833E"),
            "outline": rgb("#7A4524"), "belly": rgb("#FFEDD0"), "cheek": rgb("#FF9AA6"),
            "fin_top": rgb("#FFC77C"), "fin_bottom": rgb("#D96F3E"), "fin_hi": rgb("#FFF0CD"),
            "tail_top": rgb("#F2A25D"), "tail_bottom": rgb("#C25E36"), "tail_hi": rgb("#FFE3B5"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#3A2118"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#7A4524"), "mouth": rgb("#7A3E22"), "star": rgb("#FFF6D8"),
            "pattern": rgb("#FFF2D9"), "shade": rgb("#B9682F"),
        },
    },
    # 中鱼 B：兰花粉中鱼（取自 PALETTES["orchid"]，和杏橙中鱼同为“可吃”层次）
    "fish_medium_orchid": {
        "kind": "medium", "body_len": 1.40, "body_h": 0.97, "tail_len": 1.98, "tail_spread": 0.84,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.235, "pattern": "dots", "star_scale": 0.85,
        "colors": {
            "top": rgb("#FFC2E2"), "base": rgb("#EE86C1"), "bottom": rgb("#CB5CA0"),
            "outline": rgb("#6E2456"), "belly": rgb("#FFE5F2"), "cheek": rgb("#FFE08C"),
            "fin_top": rgb("#F6A2D2"), "fin_bottom": rgb("#A8468F"), "fin_hi": rgb("#FFE6F3"),
            "tail_top": rgb("#E784C0"), "tail_bottom": rgb("#993C82"), "tail_hi": rgb("#FFD4EA"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#3A1A35"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#6E2456"), "mouth": rgb("#6E2456"), "star": rgb("#FFF4C2"),
            "pattern": rgb("#FFE9F4"), "shade": rgb("#A6438B"),
        },
    },
    # 大鱼 A：浆果红/莓紫大鱼（威胁层）：长身、尖刺背鳍、眯眼斜眉、露一颗小尖牙、暖色凶光
    "fish_large_berry": {
        "kind": "large", "body_len": 1.46, "body_h": 1.00, "tail_len": 2.04, "tail_spread": 0.90,
        "dorsal": "spiky", "eye_style": "fierce", "eye_r": 0.175, "pattern": "scales", "star_scale": 0.9,
        "colors": {
            "top": rgb("#E27A99"), "base": rgb("#AD3B64"), "bottom": rgb("#75274B"),
            "outline": rgb("#2C0F2B"), "belly": rgb("#E995AB"), "cheek": rgb("#D24C6C"),
            "fin_top": rgb("#8A3A78"), "fin_bottom": rgb("#43194C"), "fin_hi": rgb("#D07AA2"),
            "tail_top": rgb("#8C3A76"), "tail_bottom": rgb("#3E1845"), "tail_hi": rgb("#D987AC"),
            "eye_white": rgb("#FFEBD9"), "pupil": rgb("#2A0E26"), "eye_glint": rgb("#FFB86B"),
            "brow": rgb("#2A0E26"), "mouth": rgb("#2A0E26"), "star": rgb("#FFD6C2"),
            "pattern": rgb("#F0A3B9"), "shade": rgb("#5B1C3E"),
        },
    },
    # 大鱼 B：葡萄紫大鱼（威胁层的第二种皮肤），深紫身体 + 蓝紫鳍，表情同样凶
    "fish_large_grape": {
        "kind": "large", "body_len": 1.46, "body_h": 1.00, "tail_len": 2.04, "tail_spread": 0.90,
        "dorsal": "spiky", "eye_style": "fierce", "eye_r": 0.175, "pattern": "dots", "star_scale": 0.9,
        "colors": {
            "top": rgb("#9A7EEB"), "base": rgb("#6346C1"), "bottom": rgb("#3B2487"),
            "outline": rgb("#1B1140"), "belly": rgb("#AC96EF"), "cheek": rgb("#C65CA0"),
            "fin_top": rgb("#4B3AA2"), "fin_bottom": rgb("#24185E"), "fin_hi": rgb("#9A88E4"),
            "tail_top": rgb("#4E3CA6"), "tail_bottom": rgb("#221656"), "tail_hi": rgb("#B0A0F0"),
            "eye_white": rgb("#FFEBD9"), "pupil": rgb("#1E123A"), "eye_glint": rgb("#FFD56E"),
            "brow": rgb("#1B1140"), "mouth": rgb("#1B1140"), "star": rgb("#FFE08A"),
            "pattern": rgb("#C2AEF7"), "shade": rgb("#30206E"),
        },
    },
    # 【2026-12-27 下午新增 6 种原创鱼种】下面 6 条与上面 7 条使用同一套软陶几何画法、同一 320×320 透明 PNG 约定
    # （中心=碰撞圆心、半宽=2.2×r），文件名与体型分层沿用 fish_<small|medium|large>_<颜色>。
    # 新增的 pattern（waves 波浪 / chevron 人字纹 / bubbles 泡泡环）、dorsal（wave 圆帆背鳍）与 eye_style（gentle 温柔垂眼皮）
    # 都只在下面的 draw_fish_art() 里新增分支，不改旧 7 条的坐标与颜色，所以旧素材重生成后保持逐字节一致。
    # 每条新鱼在页面里的“性格”（temper）由 games/fish.html 的 FISH_TEMPER 决定，这里只管外观：
    #   small_lemon  柠檬黄 + 奶油人字纹（页面：合群 schooler，不追猎）
    #   small_coral  珊瑚粉 + 奶白泡泡环（页面：胆小 skittish，遇险短促快逃、不追猎）
    #   medium_jade  翡翠绿 + 金色波浪纹（页面：温和 gentle，不捕食）
    #   medium_cobalt 靛蓝 + 奶油人字纹（页面：悠闲 glider，慢巡游、不捕猎）
    #   large_ember  琥珀橙红 + 金色波浪纹 + 尖背鳍/凶眼（页面：普通 normal，保留原有追猎与 600 帧冷静期）
    #   large_tide   深海蓝 + 圆帆背鳍 + 温柔垂眼皮 + 奶白泡泡环（页面：悠闲 glider，慢巡游、不追玩家）
    "fish_small_lemon": {
        "kind": "small", "body_len": 1.32, "body_h": 1.00, "tail_len": 1.82, "tail_spread": 0.72,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.285, "pattern": "chevron", "star_scale": 0.72,
        "colors": {
            "top": rgb("#FFF4A8"), "base": rgb("#F6D34C"), "bottom": rgb("#E0A92A"),
            "outline": rgb("#75530F"), "belly": rgb("#FFF9DC"), "cheek": rgb("#FF8E86"),
            "fin_top": rgb("#FFE98A"), "fin_bottom": rgb("#E89A2B"), "fin_hi": rgb("#FFFBE0"),
            "tail_top": rgb("#F5CE4A"), "tail_bottom": rgb("#D4951F"), "tail_hi": rgb("#FFF2B0"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#3A2B10"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#75530F"), "mouth": rgb("#75530F"), "star": rgb("#FFFDF0"),
            "pattern": rgb("#FFFDF0"), "shade": rgb("#C08A1E"),
        },
    },
    "fish_small_coral": {
        "kind": "small", "body_len": 1.28, "body_h": 0.96, "tail_len": 1.90, "tail_spread": 0.78,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.275, "pattern": "bubbles", "star_scale": 0.72,
        "colors": {
            "top": rgb("#FFC7BD"), "base": rgb("#FF8E84"), "bottom": rgb("#E2636B"),
            "outline": rgb("#7A2C3A"), "belly": rgb("#FFE9E2"), "cheek": rgb("#FFD27A"),
            "fin_top": rgb("#FFA49A"), "fin_bottom": rgb("#D95762"), "fin_hi": rgb("#FFF0EA"),
            "tail_top": rgb("#FF9A8E"), "tail_bottom": rgb("#D35462"), "tail_hi": rgb("#FFE2DA"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#3A1A26"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#7A2C3A"), "mouth": rgb("#7A2C3A"), "star": rgb("#FFF6D8"),
            "pattern": rgb("#FFF3EC"), "shade": rgb("#C34A57"),
        },
    },
    "fish_medium_jade": {
        "kind": "medium", "body_len": 1.42, "body_h": 0.98, "tail_len": 2.00, "tail_spread": 0.84,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.235, "pattern": "waves", "star_scale": 0.85,
        "colors": {
            "top": rgb("#8BE8D2"), "base": rgb("#2FAD93"), "bottom": rgb("#16786F"),
            "outline": rgb("#0B3F3B"), "belly": rgb("#DDFBF1"), "cheek": rgb("#FFB0C8"),
            "fin_top": rgb("#58D2BB"), "fin_bottom": rgb("#0F625C"), "fin_hi": rgb("#D5FBF0"),
            "tail_top": rgb("#35B89E"), "tail_bottom": rgb("#0E5B55"), "tail_hi": rgb("#BFF5E7"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#0F2A2A"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#0B3F3B"), "mouth": rgb("#0E4A45"), "star": rgb("#FFE38A"),
            "pattern": rgb("#FFE08A"), "shade": rgb("#0F6A63"),
        },
    },
    "fish_medium_cobalt": {
        "kind": "medium", "body_len": 1.38, "body_h": 0.95, "tail_len": 2.02, "tail_spread": 0.86,
        "dorsal": "soft", "eye_style": "round", "eye_r": 0.235, "pattern": "chevron", "star_scale": 0.85,
        "colors": {
            "top": rgb("#9DB9FF"), "base": rgb("#4C6FE0"), "bottom": rgb("#2C43A6"),
            "outline": rgb("#131E5A"), "belly": rgb("#E4ECFF"), "cheek": rgb("#FF9CCB"),
            "fin_top": rgb("#7C9BF5"), "fin_bottom": rgb("#223489"), "fin_hi": rgb("#E0EAFF"),
            "tail_top": rgb("#5679E6"), "tail_bottom": rgb("#1F2F82"), "tail_hi": rgb("#C9D9FF"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#0D1330"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#131E5A"), "mouth": rgb("#18225E"), "star": rgb("#FFE38A"),
            "pattern": rgb("#FFE9B8"), "shade": rgb("#24388E"),
        },
    },
    "fish_large_ember": {
        "kind": "large", "body_len": 1.46, "body_h": 1.00, "tail_len": 2.04, "tail_spread": 0.90,
        "dorsal": "spiky", "eye_style": "fierce", "eye_r": 0.175, "pattern": "waves", "star_scale": 0.9,
        "colors": {
            "top": rgb("#FFC07A"), "base": rgb("#F07A3E"), "bottom": rgb("#B9402A"),
            "outline": rgb("#4A1614"), "belly": rgb("#FFE0BC"), "cheek": rgb("#FF6B5E"),
            "fin_top": rgb("#FFB25A"), "fin_bottom": rgb("#A8321F"), "fin_hi": rgb("#FFE7C4"),
            "tail_top": rgb("#F08A44"), "tail_bottom": rgb("#A3321F"), "tail_hi": rgb("#FFD9A8"),
            "eye_white": rgb("#FFEBD9"), "pupil": rgb("#2E120E"), "eye_glint": rgb("#FFD56E"),
            "brow": rgb("#2E120E"), "mouth": rgb("#2E120E"), "star": rgb("#FFE7B0"),
            "pattern": rgb("#FFE9A8"), "shade": rgb("#8E2C1C"),
        },
    },
    "fish_large_tide": {
        "kind": "large", "body_len": 1.50, "body_h": 1.08, "tail_len": 1.92, "tail_spread": 0.80,
        "dorsal": "wave", "eye_style": "gentle", "eye_r": 0.255, "pattern": "bubbles", "star_scale": 0.9,
        "colors": {
            "top": rgb("#8AD8EE"), "base": rgb("#3A8FC0"), "bottom": rgb("#1C4F7E"),
            "outline": rgb("#0B2644"), "belly": rgb("#DDF4FB"), "cheek": rgb("#FF9BC5"),
            "fin_top": rgb("#6CCBE8"), "fin_bottom": rgb("#1A4D7C"), "fin_hi": rgb("#D5F3FC"),
            "tail_top": rgb("#4AA4D2"), "tail_bottom": rgb("#184674"), "tail_hi": rgb("#BDE8F5"),
            "eye_white": rgb("#FFF9EE"), "pupil": rgb("#0B1F35"), "eye_glint": rgb("#FFFFFF"),
            "brow": rgb("#0B2644"), "mouth": rgb("#0B2644"), "star": rgb("#FFE7A6"),
            "pattern": rgb("#FFF2D0"), "shade": rgb("#1A4A74"),
        },
    },
}

# 【2026-12-27 下午新增】下午这一轮新增的 6 种鱼（顺序 = 生成/预览展示顺序）。
# 旧 7 种（玩家 + 6 种 AI 鱼）的名字、外观规格与绘制分支都没有改动，所以重新生成时旧 7 张 PNG 保持逐字节一致；
# 这 6 张是新文件，页面里与旧皮肤并存（不替换任何旧文件）。--group new 与预览里的 [NEW] 标记都读这个元组。
NEW_SPECIES: tuple[str, ...] = (
    "fish_small_lemon", "fish_small_coral",
    "fish_medium_jade", "fish_medium_cobalt",
    "fish_large_ember", "fish_large_tide",
)
assert all(n in FISH_SPECS for n in NEW_SPECIES), "NEW_SPECIES 里有不在 FISH_SPECS 的名字"


# ---------------------------------------------------------------------------
# 鱼素材绘制：以 (160,160) 为碰撞圆心，R = 160 / ART_SPAN ≈ 72.7 为“1 倍半径”的设计单位
# ---------------------------------------------------------------------------


def draw_fish_art(name: str, spec: dict) -> Image.Image:
    """按规格绘制一条鱼并返回 320×320 RGBA 成品图（透明背景，朝 +x，碰撞圆心=图像中心）。
    步骤（从后到前）：尾鳍 → 背鳍/腹鳍 → 身体渐变 → 肚皮/花纹/星屑 → 釉面高光 → 身体描边
    → 胸鳍 → 腮红与鳃线 → 眼睛/眉毛/嘴 → 前景星屑。每个部件的形状都由坐标相对圆心与 R 计算，
    这样不同体型只改相对比例，视觉大小始终与碰撞半径 r 对齐。"""
    # 【2026-12-27 注】坐标系：ClayCanvas 的设计画布 320×320、k=320×4/320=4（超采样 1280×1280，最后 LANCZOS 缩回 320）。
    #   cx=cy=160 是碰撞圆心；R=size/(2×ART_SPAN)≈72.73 是“1 倍碰撞半径”的设计长度。下面 X(dx)=160+dx×R、Y(dy)=160+dy×R，
    #   所以所有坐标都是“相对碰撞圆的倍数”：改体型只改 FISH_SPECS 里的倍数，不必动这些坐标。
    #   各节画法：半透明高光/花纹走 ClayCanvas 的 overlay 方法并传 clip=body_mask（身体椭圆蒙版），所以不会涂到身体外面；
    #   身体描边与眼睛描边用临时 RGBA 图层画 outline 再 composite（ClayCanvas 没有专门的 ellipse 描边方法）；所有颜色都是 spec 里的 RGB 或内联的补色。
    size = FISH_SIZE
    c = ClayCanvas(size, size, size, size, FISH_SUPER)
    cx = cy = size / 2.0                       # 设计坐标里的鱼身圆心 = 碰撞圆心
    R = size / (2.0 * ART_SPAN)               # 设计坐标里的 1 倍碰撞半径
    col = spec["colors"]
    kind = spec["kind"]

    def X(dx: float) -> float:
        """相对圆心横向偏移（单位：R）→ 设计坐标 x；正数朝鱼头方向。"""
        return cx + dx * R

    def Y(dy: float) -> float:
        # 【2026-12-27 注】相对圆心纵向偏移（单位 R）→ 设计坐标 y；正数向下（屏幕坐标），所以背鳍/头顶用负的 dy，肚皮/腹鳍用正的 dy。
        return cy + dy * R

    body_len, body_h = spec["body_len"], spec["body_h"]
    tail_len, tail_spread = spec["tail_len"], spec["tail_spread"]

    # ---------------- ① 尾鳍：从尾根分叉出上下两片圆润尾叶，中间凹入 ----------------
    # 轮廓由四段三次贝塞尔组成：上尾叶外弧、上尾叶内弧回凹口、下尾叶内弧、下尾叶外弧回尾根。
    tail = []
    tail.append((X(-0.98), Y(-0.22)))                                     # 尾根上侧（会被身体盖住）
    tail += bez((X(-0.98), Y(-0.22)), (X(-1.34), Y(-0.46)), (X(-(tail_len - 0.18)), Y(-(tail_spread + 0.14))), (X(-tail_len), Y(-tail_spread)))
    tail += bez((X(-tail_len), Y(-tail_spread)), (X(-(tail_len - 0.20)), Y(-(tail_spread - 0.30))), (X(-1.62), Y(-0.16)), (X(-1.68), Y(0.0)))
    tail += bez((X(-1.68), Y(0.0)), (X(-1.62), Y(0.16)), (X(-(tail_len - 0.20)), Y(tail_spread - 0.30)), (X(-tail_len), Y(tail_spread)))
    tail += bez((X(-tail_len), Y(tail_spread)), (X(-(tail_len - 0.18)), Y(tail_spread + 0.14)), (X(-1.34), Y(0.46)), (X(-0.98), Y(0.22)))
    tail.append((X(-0.86), Y(0.0)))                                       # 尾根内侧闭合点（在身体后面，看不见）
    c.fill_grad_poly(tail, [(0.0, col["tail_top"]), (1.0, col["tail_bottom"])], Y(-(tail_spread + 0.14)), Y(tail_spread + 0.14))
    # 尾鳍外轮廓：深色同系描边，让尾叶在亮/暗水里都利落；再画两道鳍条亮线增加手作层次。
    c.stroke(tail + [tail[0]], col["outline"] + (235,), 0.050, closed=True)
    c.stroke(bez((X(-1.16), Y(-0.04)), (X(-1.42), Y(-0.22)), (X(-1.66), Y(-0.52)), (X(-(tail_len - 0.10)), Y(-(tail_spread - 0.12)))),
             col["tail_hi"] + (120,), 0.052)
    c.stroke(bez((X(-1.16), Y(0.04)), (X(-1.42), Y(0.22)), (X(-1.66), Y(0.52)), (X(-(tail_len - 0.10)), Y(tail_spread - 0.12))),
             col["tail_bottom"] + (150,), 0.045)
    # 玩家尾叶上额外缀一颗很小金星（与身体星屑呼应，但不影响碰撞圆）
    if kind == "player":
        c.star4(X(-(tail_len - 0.24)), Y(-(tail_spread - 0.06)), 0.105 * R, col["star"] + (235,))

    # ---------------- ② 背鳍与腹鳍（位于身体后方，根部被身体遮住）----------------
    if spec["dorsal"] == "spiky":
        # 大鱼：锯齿状尖背鳍，三枚尖刺，颜色比身体更深 → 第一眼就“不好惹”
        dorsal = [(X(-0.82), Y(-0.70)), (X(-0.64), Y(-1.34)), (X(-0.42), Y(-0.92)), (X(-0.20), Y(-1.40)),
                  (X(0.02), Y(-0.88)), (X(0.22), Y(-1.14)), (X(0.34), Y(-0.72))]
        c.fill_grad_poly(dorsal, [(0.0, col["fin_top"]), (1.0, col["fin_bottom"])], Y(-1.40), Y(-0.70))
        c.stroke(dorsal, col["outline"] + (245,), 0.055, closed=True)
        # 尖刺受光的小亮线
        c.stroke([(X(-0.60), Y(-1.16)), (X(-0.62), Y(-1.26))], col["fin_hi"] + (120,), 0.045)
        c.stroke([(X(-0.16), Y(-1.20)), (X(-0.19), Y(-1.32))], col["fin_hi"] + (120,), 0.045)
        # 腹鳍（大鱼尖一些）
        belly_fin = [(X(0.26), Y(0.82)), (X(-0.02), Y(1.08)), (X(-0.46), Y(1.30)), (X(-0.34), Y(1.04)), (X(-0.16), Y(0.76))]
        c.fill_grad_poly(belly_fin, [(0.0, col["fin_top"]), (1.0, col["fin_bottom"])], Y(0.76), Y(1.30))
        c.stroke(belly_fin, col["outline"] + (240,), 0.050, closed=True)
    elif spec["dorsal"] == "wave":
        # 【2026-12-27 下午新增】深海蓝大鱼（fish_large_tide）的“圆帆背鳍”：一整片圆鼓鼓的帆形背鳍 + 一个小圆峰，
        # 配合同样圆胖的身体（body_h 1.08）和温柔垂眼皮，让大鱼层也有不靠尖刺/凶眼就能一眼认出的成员。
        # 造型仍由贝塞尔曲线围成（与玩家金冠/普通圆鳍同一画法），颜色取该鱼色板的鳍色。
        dorsal = bez((X(-0.76), Y(-0.78)), (X(-0.80), Y(-1.22)), (X(-0.42), Y(-1.42)), (X(-0.06), Y(-1.34)))
        dorsal += bez((X(-0.06), Y(-1.34)), (X(0.24), Y(-1.26)), (X(0.40), Y(-1.06)), (X(0.30), Y(-0.88)))
        dorsal += bez((X(0.30), Y(-0.88)), (X(0.24), Y(-0.78)), (X(0.14), Y(-0.74)), (X(0.08), Y(-0.72)))
        dorsal.append((X(-0.52), Y(-0.62)))
        c.fill_grad_poly(dorsal, [(0.0, col["fin_top"]), (1.0, col["fin_bottom"])], Y(-1.42), Y(-0.62))
        c.stroke(dorsal, col["outline"] + (240,), 0.052, closed=True)
        # 帆面上一道柔和高光弧 + 两颗小水珠亮点（仍是软陶手作感，不画硬尖角）
        c.stroke(bez((X(-0.46), Y(-1.02)), (X(-0.30), Y(-1.24)), (X(-0.08), Y(-1.30)), (X(0.08), Y(-1.24))),
                 col["fin_hi"] + (165,), 0.055)
        c.fill_ellipse_overlay((X(-0.30) - 0.045 * R, Y(-1.16) - 0.045 * R, X(-0.30) + 0.045 * R, Y(-1.16) + 0.045 * R), col["fin_hi"] + (185,))
        c.fill_ellipse_overlay((X(0.02) - 0.032 * R, Y(-1.22) - 0.032 * R, X(0.02) + 0.032 * R, Y(-1.22) + 0.032 * R), col["fin_hi"] + (165,))
        # 圆润的大腹鳍（与尖刺大鱼的腹鳍同位置，但改成圆角轮廓）
        belly_fin = bez((X(0.26), Y(0.84)), (X(0.10), Y(1.06)), (X(-0.22), Y(1.24)), (X(-0.44), Y(1.26)))
        belly_fin += bez((X(-0.44), Y(1.26)), (X(-0.44), Y(1.08)), (X(-0.34), Y(0.90)), (X(-0.18), Y(0.78)))
        c.fill_grad_poly(belly_fin, [(0.0, col["fin_top"]), (1.0, col["fin_bottom"])], Y(0.74), Y(1.30))
        c.stroke(belly_fin, col["outline"] + (235,), 0.048, closed=True)
        c.stroke(bez((X(0.02), Y(0.96)), (X(-0.12), Y(1.06)), (X(-0.26), Y(1.14)), (X(-0.36), Y(1.16))),
                 col["fin_hi"] + (150,), 0.046)
    else:
        # 玩家：金色“小帆冠”背鳍（顶部圆润带一颗小星）；小鱼/中鱼：圆润单峰背鳍
        if kind == "player":
            # 玩家专属的“金冠”背鳍：比普通鳍更高、更饱满，顶部正中再缀一颗小金星（见下方）
            dorsal = bez((X(-0.68), Y(-0.78)), (X(-0.72), Y(-1.20)), (X(-0.36), Y(-1.44)), (X(-0.04), Y(-1.40)))
            dorsal += bez((X(-0.04), Y(-1.40)), (X(0.20), Y(-1.36)), (X(0.37), Y(-1.16)), (X(0.33), Y(-0.96)))
            dorsal += bez((X(0.33), Y(-0.96)), (X(0.27), Y(-0.84)), (X(0.17), Y(-0.76)), (X(0.10), Y(-0.72)))
        else:
            dorsal = bez((X(-0.58), Y(-0.80)), (X(-0.56), Y(-1.16)), (X(-0.14), Y(-1.36)), (X(0.12), Y(-1.24)))
            dorsal += bez((X(0.12), Y(-1.24)), (X(0.26), Y(-1.14)), (X(0.26), Y(-0.94)), (X(0.12), Y(-0.76)))
        dorsal.append((X(-0.52), Y(-0.62)))
        c.fill_grad_poly(dorsal, [(0.0, col["fin_top"]), (1.0, col["fin_bottom"])], Y(-1.40), Y(-0.62))
        c.stroke(dorsal, col["outline"] + (235,), 0.048, closed=True)
        c.stroke(bez((X(-0.40), Y(-1.04)), (X(-0.26), Y(-1.20)), (X(-0.06), Y(-1.26)), (X(0.06), Y(-1.18))),
                 col["fin_hi"] + (150,), 0.050)
        if kind == "player":
            # 金冠上的小星：位于背鳍外露的顶部（y < -0.9R，不会被身体遮住），是玩家鱼的第二处辨识标记
            # 星星用奶油白而不是金色：金底上的金星对比太弱，缩到游戏小小一条时几乎看不见。
            c.star4(X(-0.14), Y(-1.15), 0.125 * R, rgb("#FFFDF5") + (245,))
            c.fill_ellipse_overlay((X(0.16) - 0.045 * R, Y(-1.06) - 0.045 * R, X(0.16) + 0.045 * R, Y(-1.06) + 0.045 * R), rgb("#FFFDF5") + (225,))
        # 腹鳍（玩家金色，中/小鱼用鳍色）
        belly_fin = bez((X(0.14), Y(0.84)), (X(-0.04), Y(1.00)), (X(-0.26), Y(1.16)), (X(-0.42), Y(1.24)))
        belly_fin += bez((X(-0.42), Y(1.24)), (X(-0.40), Y(1.06)), (X(-0.32), Y(0.88)), (X(-0.18), Y(0.74)))
        c.fill_grad_poly(belly_fin, [(0.0, col["fin_top"]), (1.0, col["fin_bottom"])], Y(0.74), Y(1.26))
        c.stroke(belly_fin, col["outline"] + (235,), 0.042, closed=True)

    # ---------------- ③ 身体：三段渐变椭圆（上亮、中段主色、下腹沉）----------------
    body_box = (X(-body_len), Y(-body_h), X(body_len), Y(body_h))
    c.fill_grad_ellipse(body_box, [(0.0, col["top"]), (0.50, col["base"]), (1.0, col["bottom"])])
    body_mask = c.mask_ellipse(body_box)       # 后续肚皮、花纹、高光都用它裁剪，保证不涂出身体

    # 肚皮：下半部的浅色椭圆，裁剪在身体内，像软陶鱼鼓鼓的浅色小肚子。
    belly_box = (X(-0.98), Y(0.10), X(1.08), Y(1.08))
    c.fill_ellipse_overlay(belly_box, col["belly"] + (150 if kind != "large" else 105,), clip=body_mask)
    # 肚皮上沿一条很淡的亮弧（软陶过渡），让浅色肚皮和主色之间有柔和边界
    c.stroke(bez((X(-0.74), Y(0.34)), (X(-0.28), Y(0.60)), (X(0.30), Y(0.62)), (X(0.82), Y(0.30))),
             col["belly"] + (95,), 0.055, clip=body_mask)

    # ---------------- ④ 花纹（都在身体蒙版内，不影响外形）----------------
    pattern = spec["pattern"]
    if pattern == "stripes":
        # 天蓝小鱼：三条奶油色圆润竖纹（微弯），像软陶上的糖霜条纹
        for dx0 in (-0.62, -0.10, 0.42):
            band = bez((X(dx0 + 0.10), Y(-0.96)), (X(dx0 - 0.12), Y(-0.40)), (X(dx0 - 0.12), Y(0.40)), (X(dx0 + 0.08), Y(0.96)), n=16)
            back = bez((X(dx0 + 0.08), Y(0.96)), (X(dx0 + 0.03), Y(0.40)), (X(dx0 + 0.03), Y(-0.40)), (X(dx0 + 0.10), Y(-0.96)), n=16)
            c.fill_poly_overlay(band + back, col["pattern"] + (185,), clip=body_mask)
    elif pattern in ("dots", "dots_small"):
        # 中鱼/葡萄紫大鱼：身侧几颗奶油色小圆点；小鱼：一颗小圆点 + 星屑，点到为止
        dot_r = 0.075 if pattern == "dots" else 0.055
        dots = [(-0.50, -0.30, 1.0), (-0.08, -0.42, 0.78), (0.24, -0.06, 0.62), (-0.32, 0.16, 0.55)] if pattern == "dots" else [(-0.28, -0.34, 1.0)]
        for dx, dy, k in dots:
            rr = dot_r * k * R
            c.fill_ellipse_overlay((X(dx) - rr, Y(dy) - rr, X(dx) + rr, Y(dy) + rr), col["pattern"] + (165,), clip=body_mask)
    elif pattern == "scales":
        # 浆果红大鱼：三组浅色鱼鳞弧线（比底色略亮、透明度低），只做暗示不抢眼睛
        for dx, dy in ((-0.36, -0.30), (0.02, -0.44), (-0.10, -0.02)):
            arc = bez((X(dx - 0.20), Y(dy - 0.10)), (X(dx - 0.06), Y(dy + 0.16)), (X(dx + 0.12), Y(dy + 0.16)), (X(dx + 0.24), Y(dy - 0.10)), n=12)
            c.stroke(arc, col["pattern"] + (105,), 0.045, clip=body_mask)
    elif pattern == "waves":
        # 【2026-12-27 下午新增】横向波浪纹（翡翠绿中鱼、琥珀橙红大鱼）：三条平行的圆头正弦软陶糖霜线。
        # 每条线用 33 个采样点连成折线，振幅 0.085R、周期约 1.2R；clip=body_mask 保证线不涂出身体椭圆。
        for dy0 in (-0.50, -0.08, 0.34):
            wavy = [(X(-0.96 + 1.92 * i / 32), Y(dy0 + 0.085 * math.sin((i / 32) * math.tau * 1.7 + dy0 * 4.0))) for i in range(33)]
            c.stroke(wavy, col["pattern"] + (160,), 0.060, clip=body_mask)
    elif pattern == "chevron":
        # 【2026-12-27 下午新增】人字纹（柠檬黄小鱼、靛蓝中鱼）：三条上下折返的“V”形软陶糖霜线，圆头笔触。
        for dx0 in (-0.68, -0.22, 0.24):
            zig = [(X(dx0), Y(-0.64)), (X(dx0 + 0.24), Y(-0.22)), (X(dx0), Y(0.22)), (X(dx0 + 0.24), Y(0.64))]
            c.stroke(zig, col["pattern"] + (175,), 0.072, clip=body_mask)
    elif pattern == "bubbles":
        # 【2026-12-27 下午新增】泡泡环（珊瑚粉小鱼、深海蓝大鱼）：五枚空心小圆环，像软陶上压出的水泡印。
        # 每枚环先在透明临时图层上画 outline，再用 composite(layer, body_mask) 只保留身体内部的部分。
        for dx, dy, rr in ((-0.54, -0.24, 0.105), (-0.22, -0.46, 0.070), (-0.04, -0.10, 0.125), (0.34, -0.40, 0.060), (-0.46, 0.20, 0.070)):
            ring_layer, ring_draw = c.new_layer()
            ring_draw.ellipse(c._box((X(dx) - rr * R, Y(dy) - rr * R, X(dx) + rr * R, Y(dy) + rr * R)),
                              outline=col["pattern"] + (185,), width=c._w(0.048))
            c.composite(ring_layer, body_mask)

    # 星屑圆点/四角星（玩家：身体左侧两颗小点 + 上缘一颗金色大星；其他鱼按 star_scale 小缀一颗）
    star_scale = spec["star_scale"]
    if kind == "player":
        for dx, dy, rr in ((-0.62, 0.20, 0.070), (-0.36, 0.42, 0.050), (0.10, 0.38, 0.045)):
            c.fill_ellipse_overlay((X(dx) - rr * R, Y(dy) - rr * R, X(dx) + rr * R, Y(dy) + rr * R), col["star"] + (215,), clip=body_mask)
        # 玩家身侧的大星屑：外圈浅金星晕 + 实心金四角星，是玩家鱼最醒目的标记
        c.fill_ellipse_overlay((X(-0.06) - 0.22 * R, Y(-0.44) - 0.22 * R, X(-0.06) + 0.22 * R, Y(-0.44) + 0.22 * R), col["star"] + (70,), clip=body_mask)
        c.star4(X(-0.06), Y(-0.44), 0.17 * R, col["star"] + (250,), clip=body_mask)
        c.star4(X(-0.06), Y(-0.44), 0.07 * R, rgb("#FFFBEF") + (245,), clip=body_mask)
    elif pattern not in ("stripes",):
        c.star4(X(-0.44), Y(-0.36), 0.11 * R * star_scale, col["star"] + (215,), clip=body_mask)
    if pattern == "stripes":
        # 条纹小鱼身侧的小星放在条纹上方、近背部，避免和奶油条纹混在一起
        c.star4(X(-0.20), Y(-0.50), 0.11 * R * star_scale, col["star"] + (225,), clip=body_mask)

    # ---------------- ⑤ 软陶釉面高光（都裁剪在身体里）----------------
    # 左上大块柔光（alpha 38）+ 上缘一条弧形亮带（alpha 95）+ 额头小亮点，模拟软陶表面的柔和反光
    c.fill_ellipse_overlay((X(-0.96), Y(-0.82), X(0.22), Y(-0.42)), (255, 255, 255, 36), clip=body_mask)
    c.stroke(bez((X(-0.90), Y(-0.48)), (X(-0.56), Y(-0.80)), (X(-0.10), Y(-0.86)), (X(0.28), Y(-0.76))),
             (255, 255, 255, 92), 0.070, clip=body_mask)
    c.fill_ellipse_overlay((X(0.42), Y(-0.60), X(0.62), Y(-0.48)), (255, 255, 255, 70), clip=body_mask)

    # 身体轮廓：深色同系描边（alpha 245，宽 0.050R），让鱼在亮色浅底也有清楚边缘
    outline_layer = Image.new("RGBA", (c.W, c.H), (0, 0, 0, 0))
    od = ImageDraw.Draw(outline_layer)
    od.ellipse(c._box(body_box), outline=col["outline"] + (245,), width=c._w(0.050))
    c.composite(outline_layer)

    # ---------------- ⑥ 胸鳍（身体前的小鳍，向后下方伸）----------------
    pect = bez((X(0.26), Y(0.24)), (X(0.08), Y(0.26)), (X(-0.38), Y(0.48)), (X(-0.58), Y(0.76)))
    pect += bez((X(-0.58), Y(0.76)), (X(-0.34), Y(0.88)), (X(0.04), Y(0.72)), (X(0.24), Y(0.42)))
    pect.append((X(0.26), Y(0.24)))
    c.fill_grad_poly(pect, [(0.0, col["fin_top"]), (1.0, col["fin_bottom"])], Y(0.24), Y(0.88))
    c.stroke(pect, col["outline"] + (225,), 0.045, closed=True)
    c.stroke(bez((X(0.08), Y(0.36)), (X(-0.10), Y(0.44)), (X(-0.30), Y(0.58)), (X(-0.44), Y(0.72))),
             col["fin_hi"] + (150,), 0.050)

    # ---------------- ⑦ 腮红与鳃线 ----------------
    c.fill_ellipse_overlay((X(0.24), Y(0.12), X(0.62), Y(0.42)), col["cheek"] + (105,), clip=body_mask)
    c.stroke(bez((X(0.40), Y(-0.26)), (X(0.32), Y(-0.04)), (X(0.32), Y(0.10)), (X(0.40), Y(0.26))),
             col["shade"] + (105,), 0.040, clip=body_mask)

    # ---------------- ⑧ 眼睛、眉毛、嘴 ----------------
    style = spec["eye_style"]
    er = spec["eye_r"]                              # 眼白半径（相对 R）
    ex, ey = 0.60, -0.20                            # 眼睛中心相对圆心 (dx, dy)
    # 眼睛背后一圈很淡的同系暗影，让眼睛从身体上“浮”出来（软陶贴片感）
    c.fill_ellipse_overlay((X(ex) - (er + 0.06) * R, Y(ey) - (er + 0.06) * R, X(ex) + (er + 0.06) * R, Y(ey) + (er + 0.06) * R),
                           col["shade"] + (70,), clip=body_mask)
    if style == "fierce":
        # 大鱼：半眯凶眼 —— 眼白只露下半，上眼睑压低，粗斜眉向鼻梁下压，瞳孔小、带暖色反光
        c.fill_ellipse_overlay((X(ex) - er * R, Y(ey) - er * 0.86 * R, X(ex) + er * R, Y(ey) + er * 0.82 * R), col["eye_white"] + (255,))
        # 上眼睑：斜切的深色眼皮只盖住眼白上半（不超出眼白范围），前侧（靠鼻梁）压得更低 → 眼睛看起来在向下瞪人
        lid = [(X(ex) - er * 1.02 * R, Y(ey) - er * 1.00 * R), (X(ex) + er * 1.02 * R, Y(ey) - er * 1.00 * R),
               (X(ex) + er * 1.02 * R, Y(ey) + er * 0.06 * R), (X(ex) - er * 0.98 * R, Y(ey) - er * 0.34 * R)]
        c.fill_poly_overlay(lid, col["outline"] + (255,))
        # 眼睑下缘的深色压线，让眯眼更明确
        c.stroke([(X(ex) - er * 0.98 * R, Y(ey) - er * 0.34 * R), (X(ex) + er * 0.20 * R, Y(ey) - er * 0.14 * R), (X(ex) + er * 1.02 * R, Y(ey) + er * 0.06 * R)],
                 col["outline"] + (255,), 0.050)
        # 瞳孔：小而靠前，暖色小亮点像捕食者的反光
        pr = er * 0.54 * R
        px, py = X(ex + 0.08), Y(ey + 0.30 * er)
        c.fill_ellipse_overlay((px - pr, py - pr, px + pr, py + pr), col["pupil"] + (255,))
        c.fill_ellipse_overlay((px - pr * 0.28, py - pr * 0.66, px + pr * 0.06, py - pr * 0.24), col["eye_glint"] + (245,))
        # 粗斜眉：单独一笔悬在眼睑上方（中间露一条身体底色），从眼后上方斜压向前下方，是“凶”的主要来源
        c.stroke([(X(ex - 0.40), Y(ey - 0.56)), (X(ex - 0.02), Y(ey - 0.44)), (X(ex + 0.26), Y(ey - 0.30))],
                 col["brow"] + (250,), 0.115)
        # 眼下小眼袋弧线
        c.stroke(bez((X(ex - 0.08), Y(ey + 0.34)), (X(ex + 0.04), Y(ey + 0.42)), (X(ex + 0.16), Y(ey + 0.40)), (X(ex + 0.26), Y(ey + 0.28))),
                 col["shade"] + (140,), 0.035)
    elif style == "gentle":
        # 【2026-12-27 下午新增】温柔大眼（只用于 fish_large_tide）：圆亮眼白 + 稍微下垂的上眼皮 + 眼尾两根小翘睫毛。
        # 与 fierce 的区别：不压斜眉、不露牙，瞳孔仍是圆的；上眼皮是身体同系 shade 色、半透明叠在眼白上缘，
        # 所以看起来像在安静地看人，而不是瞪人。眼睛位置/大小仍按 ex=0.60、ey=-0.20、eye_r 计算，只影响造型不影响碰撞。
        c.fill_ellipse_overlay((X(ex) - er * R, Y(ey) - er * R, X(ex) + er * R, Y(ey) + er * R), col["eye_white"] + (255,))
        eye_outline = Image.new("RGBA", (c.W, c.H), (0, 0, 0, 0))
        ImageDraw.Draw(eye_outline).ellipse(c._box((X(ex) - er * R, Y(ey) - er * R, X(ex) + er * R, Y(ey) + er * R)),
                                            outline=col["outline"] + (230,), width=c._w(0.036))
        c.composite(eye_outline)
        pr = er * 0.60 * R
        px, py = X(ex + 0.06), Y(ey + 0.04)
        c.fill_ellipse_overlay((px - pr, py - pr, px + pr, py + pr), col["pupil"] + (255,))
        c.fill_ellipse_overlay((px - pr * 0.52, py - pr * 0.64, px - pr * 0.02, py - pr * 0.14), rgb("#FFFFFF") + (248,))
        c.fill_ellipse_overlay((px + pr * 0.14, py + pr * 0.18, px + pr * 0.46, py + pr * 0.50), rgb("#FFFFFF") + (205,))
        # 温柔的上眼皮：只盖住眼白最上面一小条（高度约 0.22×眼球半径），颜色用 shade 的半透明；clip 到眼睛椭圆里
        lid_layer, lid_draw = c.new_layer()
        lid_draw.ellipse(c._box((X(ex) - er * 1.02 * R, Y(ey - er * 1.06), X(ex) + er * 1.02 * R, Y(ey + er * 0.10))),
                         fill=col["shade"] + (120,))
        eye_disk = c.mask_ellipse((X(ex) - er * 0.94 * R, Y(ey - er * 0.94), X(ex) + er * 0.94 * R, Y(ey + er * 0.94)))
        c.composite(lid_layer, eye_disk)
        # 眼尾两根小翘睫毛（从眼睛左上缘向外上方翘起，圆头短线）
        c.stroke([(X(ex - 0.74 * er), Y(ey - 0.78 * er)), (X(ex - 1.02 * er), Y(ey - 1.04 * er))], col["outline"] + (235,), 0.040)
        c.stroke([(X(ex - 0.92 * er), Y(ey - 0.44 * er)), (X(ex - 1.24 * er), Y(ey - 0.58 * er))], col["outline"] + (225,), 0.036)
    else:
        # 玩家/小鱼/中鱼：圆亮大眼 —— 奶油白眼白 + 深梅色瞳孔 + 一主一副两颗白色高光
        c.fill_ellipse_overlay((X(ex) - er * R, Y(ey) - er * R, X(ex) + er * R, Y(ey) + er * R), col["eye_white"] + (255,))
        eye_outline = Image.new("RGBA", (c.W, c.H), (0, 0, 0, 0))
        ImageDraw.Draw(eye_outline).ellipse(c._box((X(ex) - er * R, Y(ey) - er * R, X(ex) + er * R, Y(ey) + er * R)),
                                            outline=col["outline"] + (230,), width=c._w(0.036))
        c.composite(eye_outline)
        pr = er * (0.56 if kind != "player" else 0.58) * R
        px, py = X(ex + 0.075), Y(ey + 0.02)
        # 玩家是紫金眼：瞳孔外层带一圈淡淡金色虹膜，别的鱼是纯深色瞳孔
        if kind == "player":
            ir = pr * 1.28
            c.fill_ellipse_overlay((px - ir, py - ir, px + ir, py + ir), col["eye_glint"] + (210,))
        c.fill_ellipse_overlay((px - pr, py - pr, px + pr, py + pr), col["pupil"] + (255,))
        # 高光：左上方大亮点 + 右下方小亮点（让眼睛水汪汪）
        c.fill_ellipse_overlay((px - pr * 0.52, py - pr * 0.64, px - pr * 0.02, py - pr * 0.14), rgb("#FFFFFF") + (248,))
        c.fill_ellipse_overlay((px + pr * 0.14, py + pr * 0.18, px + pr * 0.46, py + pr * 0.50), rgb("#FFFFFF") + (205,))
        if kind == "player":
            # 玩家鱼额前再加一颗很小的金色星屑，强调“主角”
            c.star4(X(ex - 0.02), Y(ey - er - 0.14), 0.095 * R, col["star"] + (245,))

    # 嘴：普通鱼是上扬微笑弧；大鱼向下撇嘴并露出奶油色小尖牙（有威胁感但不凶残）
    if style == "fierce":
        c.stroke(bez((X(1.38), Y(0.20)), (X(1.30), Y(0.44)), (X(1.08), Y(0.50)), (X(0.90), Y(0.38))),
                 col["mouth"] + (240,), 0.058)
        # 小尖牙：圆角三角，奶油色
        tooth = [(X(1.20), Y(0.34)), (X(1.04), Y(0.34)), (X(1.13), Y(0.58))]
        c.fill_poly_overlay(tooth, col["eye_white"] + (250,))
        c.stroke([tooth[0], tooth[1], tooth[2], tooth[0]], col["mouth"] + (220,), 0.030, closed=True)
    else:
        c.stroke(bez((X(1.36), Y(0.10)), (X(1.28), Y(0.30)), (X(1.06), Y(0.32)), (X(0.94), Y(0.18))),
                 col["mouth"] + (235,), 0.050)
        # 嘴角一点腮红高光（圆润感）
        c.fill_ellipse_overlay((X(1.04) - 0.035 * R, Y(0.40) - 0.025 * R, X(1.04) + 0.035 * R, Y(0.40) + 0.025 * R), col["cheek"] + (110,))

    return c.finish()


# ---------------------------------------------------------------------------
# 背景素材：亮色 = 淡薰衣草/雾蓝浅水；暗色 = 深紫/靛蓝静水
# 整体原则：低对比、低频、四角留白，仅用柔和光斑、细细水波、底部沙丘/水草/静态气泡/少量星屑点缀；
# 画面中央尽量干净（玩家从中心出生），把高饱和的鱼与状态光环让出来。
# ---------------------------------------------------------------------------


def draw_background(theme: str) -> Image.Image:
    """绘制 800×800 不透明背景（theme 只能是 'light' 或 'dark'），返回 RGB 成品图。"""
    # 【2026-12-27 注】theme 参数：传 "dark" 走深色（随机种子 20261227），传其它任何字符串都按浅色处理（随机种子 20261226）——
    #   docstring 说“只能是 light/dark”是调用约定，代码没有校验；build_asset() 只会传 "light"/"dark"。
    #   背景中央留干净给玩家出生，装饰都在四周/底部，步骤：①基础水色渐变 ②四个 soft_spot 柔光斑 ③六条正弦水波（深/浅色透明度不同）
    #   ④两层沙丘 ⑤八丛水草（左侧三株 + 右侧三株高草 + 中间两丛矮草）⑥12 个静态小气泡 ⑦26 次尝试的随机星屑（跳过距中心 <200px 的点）
    #   ⑧底部一层压暗/柔光；最后 finish() 缩到 800×800 再 convert("RGB")（不透明，不带 alpha 通道）。
    dark = theme == "dark"
    size = BG_SIZE
    c = ClayCanvas(size, size, size, size, BG_SUPER)
    rng = random.Random(20261227 if dark else 20261226)   # 固定随机种子：每次重画结果一致

    # ① 整幅基础水色渐变：顶部透光、越往下越深
    stops = ([(0.0, rgb("#191331")), (0.36, rgb("#221B40")), (0.72, rgb("#2B2154")), (1.0, rgb("#33275F"))]
             if dark else
             [(0.0, rgb("#F2EDFD")), (0.36, rgb("#E5DEF9")), (0.72, rgb("#D5D5F5")), (1.0, rgb("#C5CAF0"))])
    c.img.paste(make_vgrad(c.W, c.H, stops), (0, 0))

    # ② 柔光场：顶部有光从水面照下来，形成几个大而淡的紫色/粉色光斑（不画硬边）
    if dark:
        c.soft_spot(400, -60, 560, 330, rgb("#8B77E8"), 82)
        c.soft_spot(140, 110, 280, 200, rgb("#EC8BC6"), 30)
        c.soft_spot(690, 70, 260, 190, rgb("#58A6E8"), 34)
        c.soft_spot(400, 800, 560, 210, rgb("#0D0A1D"), 105)
    else:
        c.soft_spot(180, -50, 420, 280, rgb("#FFFFFF"), 120)
        c.soft_spot(660, 10, 340, 230, rgb("#FFE7F4"), 95)
        c.soft_spot(430, 330, 460, 300, rgb("#FFFFFF"), 48)
        c.soft_spot(400, 810, 560, 180, rgb("#B7B8E8"), 60)

    # ③ 细水波光带：6 条横跨画面的低透明正弦线，错开相位与周期，像水面折射的柔光
    wave_layer, wd = c.new_layer()
    for i, (y0, amp, period, phase, alpha) in enumerate([
        (92, 11, 330, 0.4, 62 if not dark else 26), (150, 14, 420, 1.9, 48 if not dark else 20),
        (225, 10, 300, 3.1, 40 if not dark else 18), (318, 16, 470, 0.8, 34 if not dark else 14),
        (425, 12, 380, 2.4, 28 if not dark else 12), (552, 15, 440, 4.0, 24 if not dark else 10),
    ]):
        pts = sine_wave(-20, size + 20, y0, amp, period, phase, steps=56)
        color = ((196, 180, 255, alpha) if dark else (255, 255, 255, alpha))
        wd.line(c._pts(pts), fill=color, width=c._w(2.2), joint="curve")
    c.composite(wave_layer)

    # ④ 底部沙丘：两层柔和起伏的圆丘，颜色只比水色深浅差一点（暗色更暗、亮色略偏紫）
    if dark:
        dune_far, dune_near = rgb("#2C2355"), rgb("#1D163A")
    else:
        dune_far, dune_near = rgb("#CFC5EF"), rgb("#BDB2E5")
    far_top = sine_wave(-30, size + 30, 688, 26, 430, 0.5, steps=32)
    c.fill_solid_poly(far_top + [(size + 30, size + 10), (-30, size + 10)], dune_far)
    near_top = sine_wave(-30, size + 30, 742, 18, 330, 2.3, steps=32)
    c.fill_solid_poly(near_top + [(size + 30, size + 10), (-30, size + 10)], dune_near)
    # 沙丘上沿一条柔光描边（低 alpha），让丘线利落但不抢戏
    c.stroke(far_top, (rgb("#A999E6") if dark else rgb("#F4EFFD")) + ((85,) if dark else (150,)), 2.6)

    # ⑤ 水草：只在左下、右下和右侧靠边生长（高度 70~250px，颜色与背景同系略深/略亮），
    # 中间底部只放矮小的两丛，绝不盖住中央游动区。每株是一条向上弯曲的圆头带子 + 几片圆叶。
    grass_layer, gd = c.new_layer()
    stalk_colors = ([rgb("#463A82"), rgb("#3A2F6C"), rgb("#52448F")] if dark
                    else [rgb("#A99BDD"), rgb("#B7A9E4"), rgb("#9C8ED3")])
    leaf_colors = ([rgb("#514397"), rgb("#453782")] if dark else [rgb("#B9A9E6"), rgb("#ABA0DE")])

    def grass_cluster(x0: float, base_y: float, height: float, lean: float, width: float, col_i: int):
        """画一丛水草：主茎是一条 S 形圆头粗线，两侧点缀 3~5 片圆润叶片。"""
        # 【2026-12-27 注】参数：x0/base_y 是根部起点（base_y≈790–798 在底边附近）；height 是主茎高度；
        #   lean 是顶端横向偏移 = lean×height（正右负左）；width 是主茎线宽（设计单位）；col_i 决定茎/叶从 stalk_colors / leaf_colors 里取哪一色。
        #   叶片实际固定 4 片（取主茎采样序列的 28%/46%/64%/80% 位置、左右交替、长度递减），docstring 写“3~5 片”是概数；
        #   叶子是旋转后的椭圆临时小图层，超出画布的部分手动裁剪后再 alpha_composite 进 grass_layer（整层最后一次性合成到背景）。
        sway = lean * height
        stalk = bez((x0, base_y), (x0 + sway * 0.35, base_y - height * 0.35), (x0 + sway * 0.55, base_y - height * 0.68), (x0 + sway, base_y - height), n=18)
        stalk = [(x0, base_y)] + stalk
        gd.line(c._pts(stalk), fill=stalk_colors[col_i % 3] + (185,), width=c._w(width), joint="curve")
        tip = c._p(stalk[-1])
        r = c._w(width) / 2
        gd.ellipse((tip[0] - r, tip[1] - r, tip[0] + r, tip[1] + r), fill=stalk_colors[col_i % 3] + (185,))
        # 叶片：沿茎的不同高度长出小椭圆叶（旋转后贴到临时小图层再合成，保持圆润方向）
        for frac, side, length in ((0.28, -1, 0.34), (0.46, 1, 0.30), (0.64, -1, 0.26), (0.80, 1, 0.20)):
            idx = min(len(stalk) - 1, int(len(stalk) * frac))
            bx, by = stalk[idx]
            ang = math.radians(-90 + side * (46 + frac * 16))       # 叶片从茎向上侧方伸出
            lw, lh = length * height, width * 0.62
            leaf = Image.new("RGBA", (c._w(lw * 1.3), c._w(lh * 1.8)), (0, 0, 0, 0))
            ld = ImageDraw.Draw(leaf)
            ld.ellipse((0, 0, leaf.width - 1, leaf.height - 1), fill=leaf_colors[(col_i + int(frac * 10)) % 2] + (150,))
            leaf = leaf.rotate(-math.degrees(ang), resample=Image.Resampling.BICUBIC, expand=True)
            px = int(round((bx + math.cos(ang) * length * height * 0.42) * c.k - leaf.size[0] / 2))
            py = int(round((by + math.sin(ang) * length * height * 0.42) * c.k - leaf.size[1] / 2))
            # 手动限制粘贴范围在画布内
            sx0, sy0 = max(0, -px), max(0, -py)
            dx0, dy0 = max(0, px), max(0, py)
            cw = min(leaf.size[0] - sx0, grass_layer.width - dx0)
            ch = min(leaf.size[1] - sy0, grass_layer.height - dy0)
            if cw > 0 and ch > 0:
                grass_layer.alpha_composite(leaf.crop((sx0, sy0, sx0 + cw, sy0 + ch)), (dx0, dy0))

    # 左侧三株高草 + 右侧三株高草（错落高度与倾斜方向）
    grass_cluster(42, 790, 232, 0.14, 15, 0)
    grass_cluster(78, 792, 168, -0.10, 13, 1)
    grass_cluster(112, 794, 118, 0.22, 11, 2)
    grass_cluster(760, 792, 246, -0.13, 16, 1)
    grass_cluster(722, 794, 176, 0.10, 13, 0)
    grass_cluster(688, 796, 108, -0.20, 11, 2)
    # 中间偏左/右各一丛矮草（不超过 84px），只做底部层次
    grass_cluster(250, 798, 76, 0.18, 10, 2)
    grass_cluster(566, 798, 64, -0.18, 9, 0)
    c.composite(grass_layer)

    # ⑥ 静态小气泡：两两成组、稀疏分布在画面两侧与上方，越靠上越透明（会被中央的鱼群盖过）
    bubble_layer, bd = c.new_layer()
    bubble_pos = [(92, 462, 7), (122, 418, 4), (706, 370, 8), (678, 332, 4.5), (742, 520, 5), (60, 250, 5),
                  (236, 132, 6), (262, 108, 3.5), (608, 84, 4.5), (56, 640, 4), (748, 680, 3.5), (392, 70, 3.5)]
    for bx, by, br in bubble_pos:
        alpha = 92 if dark else 130
        ring = (rgb("#CFC3FF") if dark else rgb("#FFFFFF")) + (alpha,)
        bd.ellipse(c._box((bx - br, by - br, bx + br, by + br)), outline=ring, width=c._w(1.9))
        # 左上小高光
        hr = br * 0.26
        bd.ellipse(c._box((bx - br * 0.46 - hr, by - br * 0.46 - hr, bx - br * 0.46 + hr, by - br * 0.46 + hr)),
                   fill=(rgb("#E9E2FF") if dark else rgb("#FFFFFF")) + (min(255, alpha + 90),))
    c.composite(bubble_layer)

    # ⑦ 星屑微点：少量四角星与小圆点散布在上方和两侧，颜色很淡（金色只在暗色主题稍微亮一点）
    for _ in range(26):
        x = rng.uniform(26, size - 26)
        y = rng.uniform(24, 560)
        # 避开画面中央的游动区：离中心太近的点不画，防止和鱼身/光环混在一起
        if math.hypot(x - size / 2, y - size / 2) < 200:
            continue
        if rng.random() < 0.42:
            r = rng.uniform(3.2, 6.4)
            gold = rng.random() < 0.35
            if dark:
                color = (rgb("#FFE09A") if gold else rgb("#E2D6FF")) + (rng.randint(80, 150),)
            else:
                color = (rgb("#FFFFFF") if not gold else rgb("#FFE9B8")) + (rng.randint(120, 190),)
            c.star4(x, y, r, color)
        else:
            r = rng.uniform(1.4, 2.8)
            color = ((rgb("#CFC1FF") if dark else rgb("#FFFFFF")) + (rng.randint(60, 120),))
            c.fill_ellipse_overlay((x - r, y - r, x + r, y + r), color)

    # ⑧ 底部极淡的一层柔光/压暗，把水草和沙丘融进背景，减少“贴上去”的生硬感
    if dark:
        c.soft_spot(400, 812, 560, 150, rgb("#120E26"), 90)
    else:
        c.soft_spot(400, 815, 560, 130, rgb("#EFEAFC"), 80)

    return c.finish().convert("RGB")


# ---------------------------------------------------------------------------
# 动态气泡素材：64×64 RGBA，页面里用 drawImage 做少量上浮气泡装饰
# ---------------------------------------------------------------------------


def draw_bubble() -> Image.Image:
    """画一枚圆润的半透明气泡：淡蓝紫内芯 + 淡白圆环 + 左上高光弧与亮点，四角透明。"""
    # 【2026-12-27 注】尺寸：BUBBLE_SIZE=64、BUBBLE_SUPER=4 → ClayCanvas 在 256×256 超采样画布上画、finish() 缩回 64；半径 r=25 设计单位、圆心 (32,32)。
    #   次序：两枚叠圆的内芯（rgb("#BBD8FF") alpha 58 与白色 alpha 36）→ 外环（rgb("#F4F0FF") alpha 190、3.2px）→ 左上两段高光弧（196°–250° 225 与 160°–175° 150）
    #   → 右下淡反光弧（30°–65°，rgb("#E8DCFF") alpha 120）；四角保持透明（save_asset 只检查左上角 (0,0) 的 alpha 为 0）。
    size = BUBBLE_SIZE
    c = ClayCanvas(size, size, size, size, BUBBLE_SUPER)
    cx = cy = size / 2.0
    r = 25.0
    # 内芯：很淡的蓝紫色、中心稍亮（两枚叠加同心圆模拟球面）
    c.fill_ellipse_overlay((cx - r, cy - r, cx + r, cy + r), rgb("#BBD8FF") + (58,))
    c.fill_ellipse_overlay((cx - r * 0.62, cy - r * 0.66, cx + r * 0.36, cy + r * 0.28), rgb("#FFFFFF") + (36,))
    # 外环
    ring_layer, rd = c.new_layer()
    rd.ellipse(c._box((cx - r, cy - r, cx + r, cy + r)), outline=rgb("#F4F0FF") + (190,), width=c._w(3.2))
    c.composite(ring_layer)
    # 左上高光弧（两条不同长度的圆弧，圆头）
    c.stroke([(cx + r * math.cos(math.radians(a)) * 0.78, cy + r * math.sin(math.radians(a)) * 0.78) for a in range(196, 251, 5)],
             rgb("#FFFFFF") + (225,), 3.4)
    c.stroke([(cx + r * math.cos(math.radians(a)) * 0.82, cy + r * math.sin(math.radians(a)) * 0.82) for a in range(160, 176, 4)],
             rgb("#FFFFFF") + (150,), 2.2)
    # 右下淡反光弧
    c.stroke([(cx + r * math.cos(math.radians(a)) * 0.80, cy + r * math.sin(math.radians(a)) * 0.80) for a in range(30, 66, 6)],
             rgb("#E8DCFF") + (120,), 2.4)
    return c.finish()


# ---------------------------------------------------------------------------
# 生成、清单与自检
# ---------------------------------------------------------------------------

# 所有需要生成的素材（名字 → 生成函数）。dict 保持插入顺序，main 按此顺序汇报。
def build_asset(name: str) -> Image.Image:
    """按素材名生成对应的 PIL 图片对象（尚未保存）。名字不存在时抛出 ValueError，防止拼错名字静默跳过。"""
    # 【2026-12-27 注】名字到绘制函数的映射：FISH_SPECS 的 7 个键 → draw_fish_art(name, FISH_SPECS[name])；
    #   "bg_light" / "bg_dark" → draw_background("light" / "dark")；"bubble" → draw_bubble()。返回的是内存里的 PIL Image（还没写盘）；
    #   未知名字抛 ValueError，错误信息里带上全部可选名。
    # 【2026-12-27 下午注】FISH_SPECS 已扩到 13 个键（原 7 + 新 6），这里不用改：所有鱼都走 draw_fish_art(name, spec) 同一入口。
    if name in FISH_SPECS:
        return draw_fish_art(name, FISH_SPECS[name])
    if name == "bg_light":
        return draw_background("light")
    if name == "bg_dark":
        return draw_background("dark")
    if name == "bubble":
        return draw_bubble()
    raise ValueError(f"未知素材名: {name}（可选: {', '.join(all_asset_names())}）")


def all_asset_names() -> list[str]:
    """全部素材名（不含 .png）：7 张鱼 + 2 张背景 + 1 张气泡。
    【2026-12-27 下午注】现在是 13 张鱼（原 7 + 新 6）+ 2 张背景 + 1 张气泡 = 16 张；顺序仍为 FISH_SPECS 的定义顺序在前、背景/气泡在后。"""
    # 【2026-12-27 注】顺序 = FISH_SPECS 的 7 个键（按定义顺序）+ ["bg_light", "bg_dark", "bubble"]，共 10 项；
    #   main() 的全量生成、名字校验与未知名字的错误提示都用这个列表。
    return list(FISH_SPECS.keys()) + ["bg_light", "bg_dark", "bubble"]


def asset_groups() -> dict[str, list[str]]:
    """【2026-12-27 下午新增】把 16 个素材名按体型/用途分组，供 --group 批量生成与 --list 打印使用。
    返回 {分组名: [素材名...]}：
      player（玩家鱼）/ small（4 条小鱼）/ medium（4 条中鱼）/ large（4 条大鱼）/ bg（亮暗背景）/ bubble（气泡）
      fish（= FISH_SPECS 全部 13 条鱼）/ new（下午新增的 6 种鱼）/ all（全部 16 个素材）。
    分组按 FISH_SPECS 的 kind 字段自动归类，所以以后往 FISH_SPECS 加鱼不用手工改这里。
    """
    groups: dict[str, list[str]] = {"player": [], "small": [], "medium": [], "large": [], "bg": ["bg_light", "bg_dark"], "bubble": ["bubble"]}
    for name, spec in FISH_SPECS.items():
        kind = spec["kind"]
        if kind == "player":
            groups["player"].append(name)
        elif kind in ("small", "medium", "large"):
            groups[kind].append(name)
    groups["fish"] = list(FISH_SPECS.keys())
    groups["new"] = list(NEW_SPECIES)
    groups["all"] = all_asset_names()
    return groups


def resolve_names(only: str, group_arg: str) -> list[str]:
    """【2026-12-27 下午新增】把命令行里的 --only 与 --group 解析成最终要处理的素材名列表。
    @param only 逗号分隔的精确素材名（不含 .png），例如 "fish_player,fish_large_tide"。
    @param group_arg 逗号分隔的分组名，例如 "small,new" 或 "all"（可选名见 asset_groups()）。
    @returns list[str]：去重后的素材名，顺序固定为 all_asset_names() 的定义顺序；两者都为空时返回全部 16 项。
    错误处理：未知素材名或未知分组名 → SystemExit 并列出全部可选项（避免拼错后静默跳过）。不读写文件。
    """
    groups = asset_groups()
    only_names = [n.strip() for n in only.split(",") if n.strip()]
    group_names = [g.strip().lower() for g in group_arg.split(",") if g.strip()]
    if not only_names and not group_names:
        return all_asset_names()
    known = set(all_asset_names())
    unknown = [n for n in only_names if n not in known]
    if unknown:
        raise SystemExit(f"未知素材名: {', '.join(unknown)}；可选: {', '.join(all_asset_names())}")
    unknown_groups = [g for g in group_names if g not in groups]
    if unknown_groups:
        raise SystemExit(f"未知素材分组: {', '.join(unknown_groups)}；可选: {', '.join(groups.keys())}")
    chosen: set[str] = set(only_names)
    for g in group_names:
        chosen.update(groups[g])
    return [n for n in all_asset_names() if n in chosen]


def print_asset_list() -> None:
    """【2026-12-27 下午新增】--list 的实现：把分组与逐项规格打印到标准输出，不读写任何文件。"""
    groups = asset_groups()
    print(f"《大鱼吃小鱼》原创素材共 {len(all_asset_names())} 项（鱼 {len(FISH_SPECS)}：原 7 + 新 {len(NEW_SPECIES)}；背景 2；气泡 1）")
    print("分组（--group 可用名）：")
    for g in ("player", "small", "medium", "large", "new", "fish", "bg", "bubble", "all"):
        print(f"  {g:7s} ({len(groups[g]):2d}): {', '.join(groups[g])}")
    print("逐项：")
    for name in all_asset_names():
        if name in FISH_SPECS:
            sp = FISH_SPECS[name]
            mark = " [NEW]" if name in NEW_SPECIES else ""
            print(f"  {name:20s} 320x320 RGBA  fish   kind={sp['kind']:6s} pattern={sp['pattern']:10s} dorsal={sp['dorsal']:5s} eye={sp['eye_style']:6s}{mark}")
        elif name == "bubble":
            print(f"  {name:20s} 64x64   RGBA  bubble")
        else:
            print(f"  {name:20s} 800x800 RGB   background")


def save_asset(name: str, img: Image.Image, out_dir: Path) -> Path:
    """保存素材并做自检（尺寸/模式/透明角），返回写入的文件路径；不合规直接抛错，避免坏素材入库。"""
    # 【2026-12-27 注】先断言、后保存（断言失败不会留下坏文件）；断言用 assert，python -O 会跳过——不要用 -O 运行。
    #   检查清单：鱼 → 320×320 RGBA、四角像素 alpha=0、图像正中心 (160,160) alpha>200（保证鱼身盖住碰撞圆心）；
    #   背景 → 800×800 RGB（不透明）；气泡 → 64×64 RGBA 且左上角 (0,0) alpha=0。其它名字不做检查（正常流程不会出现）。
    #   输出到 out_dir/<name>.png（name 不含扩展名），out_dir 不存在会自动 mkdir -p；返回写入路径。
    out_dir.mkdir(parents=True, exist_ok=True)
    if name in FISH_SPECS:
        assert img.size == (FISH_SIZE, FISH_SIZE) and img.mode == "RGBA", f"{name} 尺寸/模式不符: {img.size} {img.mode}"
        # 四角必须完全透明（alpha=0）；顺便检查中间碰撞圆心位置有内容（alpha>200），避免素材画偏
        for x, y in ((0, 0), (FISH_SIZE - 1, 0), (0, FISH_SIZE - 1), (FISH_SIZE - 1, FISH_SIZE - 1)):
            assert img.getpixel((x, y))[3] == 0, f"{name} 角 ({x},{y}) 不是透明的"
        assert img.getpixel((FISH_SIZE // 2, FISH_SIZE // 2))[3] > 200, f"{name} 图像中心没有鱼身"
    elif name in ("bg_light", "bg_dark"):
        assert img.size == (BG_SIZE, BG_SIZE) and img.mode == "RGB", f"{name} 尺寸/模式不符: {img.size} {img.mode}"
    elif name == "bubble":
        assert img.size == (BUBBLE_SIZE, BUBBLE_SIZE) and img.mode == "RGBA", f"bubble 尺寸/模式不符: {img.size} {img.mode}"
        assert img.getpixel((0, 0))[3] == 0, "bubble 左上角不是透明的"
    path = out_dir / f"{name}.png"
    img.save(path, format="PNG", optimize=True)
    return path


# ---------------------------------------------------------------------------
# 预览拼图（可选，写到仓库外目录，仅供人工/read_image 检查，不参与线上）
# ---------------------------------------------------------------------------


def _preview_font(size: int):
    """【2026-12-27 下午新增】预览图标签字体：优先用 Pillow 自带的默认字体（支持 size 参数的版本），老版本回退到固定字号。
    不读取任何外部字体文件；这些文字只出现在仓库外的预览拼图里，线上 PNG 素材本身不含文字。"""
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _fish_sheet(order: list[str], loader, out_path: Path, dark: bool, title: str = "") -> Path:
    """【2026-12-27 下午新增】把若干鱼素材排成圆角卡片一览图并保存（亮/暗两套配色），返回写出的路径。
    @param order 鱼素材名列表；@param loader 读取素材 RGBA 图的函数；@param out_path 输出 PNG 路径；
    @param dark True=深色底（#1E1929 底 + 深紫卡片 + 浅色字），False=浅紫底（#EEE8FA + 奶白卡片 + 深紫字）；
    @param title 可选英文标题（默认字体只保证 ASCII 清晰，所以标题用英文）。
    布局：5 列，每格 320×226；鱼图缩到 190×190 居中偏上，底部一行小字写素材短名（新鱼加 [NEW]）。
    只用于仓库外预览（--preview-dir），不写 assets/，不在线上出现。"""
    cols, cell_w, cell_h, art_px, pad, gap = 5, 320, 226, 190, 14, 12
    rows = (len(order) + cols - 1) // cols
    top = 34 if title else 0
    width = pad * 2 + cols * cell_w + (cols - 1) * gap
    height = pad * 2 + top + rows * cell_h + (rows - 1) * gap
    bg = rgb("#1E1929") if dark else rgb("#EEE8FA")
    card_fill = (39, 31, 72, 255) if dark else (251, 249, 254, 235)
    card_outline = (255, 255, 255, 34) if dark else (56, 35, 98, 34)
    text_fill = (244, 238, 255) if dark else (56, 42, 96)
    sheet = Image.new("RGBA", (width, height), bg + (255,))
    if title:
        ImageDraw.Draw(sheet).text((pad + 4, pad - 2), title, fill=text_fill, font=_preview_font(19))
    label_font = _preview_font(15)
    for i, name in enumerate(order):
        cx = pad + (i % cols) * (cell_w + gap)
        cy = pad + top + (i // cols) * (cell_h + gap)
        cell = Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0))
        cd = ImageDraw.Draw(cell)
        cd.rounded_rectangle((1, 1, cell_w - 2, cell_h - 2), radius=26, fill=card_fill, outline=card_outline, width=2)
        art = loader(name).resize((art_px, art_px), Image.Resampling.LANCZOS)
        cell.alpha_composite(art, ((cell_w - art_px) // 2, 8))
        label = name.replace("fish_", "") + ("  [NEW]" if name in NEW_SPECIES else "")
        tw = cd.textlength(label, font=label_font)
        cd.text(((cell_w - tw) / 2, cell_h - 28), label, fill=text_fill, font=label_font)
        sheet.alpha_composite(cell, (cx, cy))
    sheet.convert("RGB").save(out_path, format="PNG")
    return out_path


def _new_species_sheet(out_path: Path, loader) -> Path:
    """【2026-12-27 下午新增】新增 6 种鱼的亮底（上排）/暗底（下排）对照图：检查新鱼在两种主题下水里的辨识度。
    每格 300×216，鱼图缩到 164×164；上排奶白卡片，下排深紫卡片，底部标注素材短名与 (light)/(dark)。"""
    cols, cell_w, cell_h, art_px, pad, gap = len(NEW_SPECIES), 300, 216, 164, 14, 12
    width = pad * 2 + cols * cell_w + (cols - 1) * gap
    height = pad * 2 + cell_h * 2 + gap
    sheet = Image.new("RGBA", (width, height), rgb("#E9E2FA") + (255,))
    label_font = _preview_font(15)
    for row, dark in enumerate((False, True)):
        card_fill = (34, 27, 60, 255) if dark else (251, 249, 254, 240)
        card_outline = (255, 255, 255, 36) if dark else (56, 35, 98, 36)
        text_fill = (245, 240, 255) if dark else (48, 34, 80)
        for col, name in enumerate(NEW_SPECIES):
            cell = Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0))
            cd = ImageDraw.Draw(cell)
            cd.rounded_rectangle((1, 1, cell_w - 2, cell_h - 2), radius=24, fill=card_fill, outline=card_outline, width=2)
            art = loader(name).resize((art_px, art_px), Image.Resampling.LANCZOS)
            cell.alpha_composite(art, ((cell_w - art_px) // 2, 6))
            label = name.replace("fish_", "") + ("  (light)" if not dark else "  (dark)")
            tw = cd.textlength(label, font=label_font)
            cd.text(((cell_w - tw) / 2, cell_h - 28), label, fill=text_fill, font=label_font)
            sheet.alpha_composite(cell, (pad + col * (cell_w + gap), pad + row * (cell_h + gap)))
    sheet.convert("RGB").save(out_path, format="PNG")
    return out_path


def compose_preview(out_dir: Path, preview_dir: Path, fallback_dir: Path | None = None) -> list[Path]:
    """用刚生成的素材拼出便于肉眼检查的预览图（亮/暗游戏画面 + 透明素材一览），返回写出的文件列表。"""
    # 【2026-12-27 注】产出 4 张图到 preview_dir（不是 out_dir），返回它们的路径列表：
    #   · preview_light.png / preview_dark.png：800×800 模拟游戏画面——背景 + 3 枚动态气泡（三个三元组依次是 中心 x、中心 y、边长像素：(238,336,26)(520,250,18)(430,690,14)）+ layout 里的 8 条鱼 + 玩家鱼（r=26，圆心 (400,440)）；
    #   · preview_assets.png：1560×560、浅紫底 rgb("#EEE8FA")，7 张鱼按 4 列×2 行排在 360×250 的圆角卡片里（每张缩到 224×224）；
    #   · preview_backgrounds.png：840×420，亮/暗背景各缩到 400×400 并排（底色 rgb("#1E1929")）。
    #   预览里的鱼按“边长 = round(4.4×r)、图像中心对准圆心”贴上去，正是页面 drawImage 的实际尺寸关系；layout 每项是 (素材名, 圆心 x, 圆心 y, 碰撞半径 r)。
    #   它只读 out_dir 里的 PNG（load() 用 Image.open），所以 --only 只生成一部分素材时预览可能因缺其它素材而 FileNotFoundError；
    #   preview_dir 不做“必须在仓库外”的检查（与 snake 脚本不同），请自己放在仓库外或 _tmp。
    # 【2026-12-27 下午注】现状更新（上面旧注释保留作历史）：
    #   · 现在产出 6 张：preview_light.png / preview_dark.png（重新排布为 13 条 AI 鱼 + 玩家，圆心互不压住）、
    #     preview_assets.png（亮底 13 张鱼一览，5 列×3 行）、preview_assets_dark.png（同排布暗底一览，检查亮暗主题都可读）、
    #     preview_new_species.png（下午新增 6 种鱼，上排亮底/下排暗底对照）、preview_backgrounds.png（亮暗背景并排）。
    #   · 新增 fallback_dir 参数（默认 OUT_DIR）：out_dir 缺文件时按顺序到 fallback_dir 只读查找，两处都没有才抛 FileNotFoundError
    #     （错误信息带缺失素材名）。所以“--only / --group 部分生成 + --preview-dir”也能拼出完整预览。
    preview_dir.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    fallback = fallback_dir if fallback_dir is not None else OUT_DIR

    def load(name: str) -> Image.Image:
        for folder in (out_dir, fallback):
            candidate = folder / f"{name}.png"
            if candidate.exists():
                return Image.open(candidate).convert("RGBA")
        raise FileNotFoundError(f"预览需要素材 {name}.png，但 {out_dir} 与 {fallback} 里都没有；请先完整生成一次")

    # 预览 A/B：模拟 800×800 游戏里的实际大小（边长 = 4.4×r，圆心对齐），亮/暗各一张
    layout = [  # (素材名, 圆心 x, 圆心 y, 碰撞半径 r)
        ("fish_small_mint", 150, 196, 11.5), ("fish_small_sky", 655, 132, 12.5),
        ("fish_small_lemon", 258, 618, 10.5), ("fish_small_coral", 556, 704, 11.5),
        ("fish_medium_apricot", 688, 470, 20), ("fish_medium_orchid", 130, 438, 21),
        ("fish_medium_jade", 548, 228, 20), ("fish_medium_cobalt", 300, 128, 19),
        ("fish_large_berry", 660, 318, 38), ("fish_large_grape", 138, 618, 33),
        ("fish_large_ember", 430, 690, 32), ("fish_large_tide", 360, 330, 36),
        ("fish_small_coral", 470, 530, 9.5),
    ]
    for theme in ("light", "dark"):
        canvas = load(f"bg_{theme}")
        bubble = load("bubble")
        # 先放三枚动态气泡示意
        for bx, by, bs in ((238, 336, 26), (520, 250, 18), (430, 690, 14)):
            b = bubble.resize((bs, bs), Image.Resampling.LANCZOS)
            canvas.alpha_composite(b, (bx - bs // 2, by - bs // 2))
        for name, x, y, r in layout:
            size = int(round(4.4 * r))
            art = load(name).resize((size, size), Image.Resampling.LANCZOS)
            canvas.alpha_composite(art, (int(round(x - size / 2)), int(round(y - size / 2))))
        # 玩家鱼：放在下方中央偏上（r=26），与其他鱼保持距离
        size = int(round(4.4 * 26))
        art = load("fish_player").resize((size, size), Image.Resampling.LANCZOS)
        canvas.alpha_composite(art, (int(round(400 - size / 2)), int(round(440 - size / 2))))
        out = preview_dir / f"preview_{theme}.png"
        canvas.convert("RGB").save(out, format="PNG")
        saved.append(out)

    # 预览 C：素材一览（亮底 + 暗底各一张），直观检查透明背景、描边与颜色在两种主题下的可读性
    order = ["fish_player", "fish_small_mint", "fish_small_sky", "fish_small_lemon", "fish_small_coral",
             "fish_medium_apricot", "fish_medium_orchid", "fish_medium_jade", "fish_medium_cobalt",
             "fish_large_berry", "fish_large_grape", "fish_large_ember", "fish_large_tide"]
    assert sorted(order) == sorted(FISH_SPECS.keys()), "预览清单与 FISH_SPECS 不一致"
    saved.append(_fish_sheet(order, load, preview_dir / "preview_assets.png", False, "Star-clay fish assets - light"))
    saved.append(_fish_sheet(order, load, preview_dir / "preview_assets_dark.png", True, "Star-clay fish assets - dark"))
    # 预览 C2：下午新增 6 种鱼在亮/暗底的对照
    saved.append(_new_species_sheet(preview_dir / "preview_new_species.png", load))

    # 预览 D：亮/暗背景并排（缩成各 400 高），快速看水波/水草/气泡是否太抢戏
    pair = Image.new("RGB", (840, 420), rgb("#1E1929"))
    pair.paste(load("bg_light").convert("RGB").resize((400, 400), Image.Resampling.LANCZOS), (10, 10))
    pair.paste(load("bg_dark").convert("RGB").resize((400, 400), Image.Resampling.LANCZOS), (430, 10))
    out = preview_dir / "preview_backgrounds.png"
    pair.save(out, format="PNG")
    saved.append(out)
    return saved


def _png_bytes(img: Image.Image) -> bytes:
    """【2026-12-27 下午新增】把 PIL 图片按与 save_asset() 完全相同的参数（PNG、optimize=True）编码成字节，内存中完成、不写盘。
    --check 用它和磁盘上的 PNG 做逐字节比较，从而确认“同一脚本重复生成结果一致”。"""
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def check_assets(names: list[str], out_dir: Path) -> int:
    """【2026-12-27 下午新增】--check 的实现：把 names 在内存里重新生成，与 out_dir 里已入库的 PNG 逐字节比较（不写任何文件）。
    @param names 要核对的素材名；@param out_dir 已入库 PNG 所在目录（通常就是仓库 assets/games/fish）。
    @returns int：缺失或像素不一致的条目数（0 = 全部通过）。副作用：只读磁盘 + 在内存里画图，不改任何文件。
    每行输出：SAME（字节一致 + sha256 前 12 位）/ PIXEL（字节不同但解码后像素完全一致）/ DIFF（像素不同）/ MISSING（文件不存在）。
    【2026-12-27 手机端补充】PNG 编码器（zlib/Pillow 版本）不同会造成“像素一致但文件字节不同”：
    在手机 Pillow 13 上重生成 16 张素材时，旧 10 张与新 6 张全部像素一致、仅压缩字节相差几十到几百字节。
    因此判定标准改为“像素完全一致即通过”，字节不一致单独标 PIXEL；只有缺失或像素不同才计入失败（退出码非 0）。
    """
    diffs = 0
    for name in names:
        path = out_dir / f"{name}.png"
        img = build_asset(name)
        fresh = _png_bytes(img)
        digest = hashlib.sha256(fresh).hexdigest()[:12]
        if not path.exists():
            print(f"MISSING {name:20s} 期望 {len(fresh)} bytes (sha256 {digest})，但 {path} 不存在")
            diffs += 1
            continue
        disk = path.read_bytes()
        if disk == fresh:
            print(f"SAME    {name:20s} {len(fresh):>7d} bytes  sha256 {digest}")
        else:
            same_pixels = False
            try:
                same_pixels = Image.open(io.BytesIO(disk)).convert("RGBA").tobytes() == img.convert("RGBA").tobytes()
            except Exception:
                same_pixels = False
            if same_pixels:
                print(f"PIXEL   {name:20s} 磁盘 {len(disk)} bytes / 重新生成 {len(fresh)} bytes (sha256 {digest})，像素一致（仅编码字节不同）")
            else:
                print(f"DIFF    {name:20s} 磁盘 {len(disk)} bytes / 重新生成 {len(fresh)} bytes (sha256 {digest})，像素不一致")
                diffs += 1
    print(f"CHECK {len(names) - diffs}/{len(names)} 通过（像素一致；字节差异标 PIXEL，目录：{out_dir}）")
    return diffs


def main() -> None:
    """命令行入口：解析参数 → 逐个生成素材 → 自检并打印清单 → 可选输出预览拼图。"""
    # 【2026-12-27 注】步骤：① argparse 解析 --only / --out / --preview-dir；② names = --only 按逗号拆分、去空格、丢掉空项，空则 all_asset_names()；
    #   ③ 逐个校验名字（未知 → SystemExit 列出全部可选名）；④ 逐个 build_asset() → save_asset() → 打印 “OK 名字 宽x高 模式 字节数 -> 路径”；
    #   ⑤ 如果给了 --preview-dir 就 compose_preview(out_dir, preview_dir) 并打印 “PREVIEW 路径”。
    #   注意：--out 没有“必须在仓库外”的保护，不传就是直接覆盖仓库 assets/games/fish/ 的正式素材；试验时请用 --out 指到 _tmp 或仓库外。
    # 【2026-12-27 下午注】CLI 扩展（旧参数行为不变）：
    #   单张：--only fish_large_tide
    #   批量：--group small / --group new / --group fish / --group small,medium / --group all（分组名见 --list）；--only 与 --group 可同时给（取并集，去重）
    #   清单：--list（只打印分组 + 逐项规格，不生成）
    #   预览：--preview-dir <仓库外目录>（6 张拼图；缺的素材会从仓库默认目录只读回退，所以 --only/--group 后也能预览）
    #   校验：--check（把 out_dir 里的 PNG 与“当前脚本内存重生成”的结果逐字节比较，不写盘；全一致退出码 0，否则非 0）
    #   可复现：背景的随机星屑用固定种子；画面不使用任何未固定种子的随机数，同一 Pillow 版本下重复生成字节一致。
    parser = argparse.ArgumentParser(description="生成《大鱼吃小鱼》原创 PNG 素材（Pillow 几何绘制，不联网）")
    parser.add_argument("--only", default="", help="只生成指定素材，多个用逗号分隔（如 fish_player,bg_dark）")
    parser.add_argument("--group", default="", help="按分组批量生成，逗号分隔：player/small/medium/large/new/fish/bg/bubble/all（清单用 --list 查看）")
    parser.add_argument("--out", default=str(OUT_DIR), help="输出目录（默认仓库 assets/games/fish）")
    parser.add_argument("--preview-dir", default="", help="额外输出预览拼图到该目录（建议放仓库外的 _tmp 下）")
    parser.add_argument("--list", action="store_true", help="只打印分组与逐项素材清单后退出（不生成文件）")
    parser.add_argument("--check", action="store_true", help="不写文件：校验 out_dir 中已入库 PNG 是否与当前脚本重新生成的结果逐字节一致")
    args = parser.parse_args()

    if args.list:
        print_asset_list()
        return
    names = resolve_names(args.only, args.group)
    out_dir = Path(args.out)
    if args.check:
        # 退出码 = 不一致/缺失数量；0 表示全部一致。注意这里不会创建目录或写任何素材。
        raise SystemExit(check_assets(names, out_dir))
    for name in names:
        img = build_asset(name)
        path = save_asset(name, img, out_dir)
        print(f"OK {name:22s} {img.size[0]}x{img.size[1]} {img.mode:4s} {path.stat().st_size:>8d} bytes  -> {path}")
    if args.preview_dir:
        # 预览要用到全部素材；compose_preview 会先找 out_dir，缺的再只读回退到仓库默认目录 OUT_DIR（原“缺文件直接报错”已放宽，见函数注释）。
        for p in compose_preview(out_dir, Path(args.preview_dir)):
            print(f"PREVIEW {p}")


if __name__ == "__main__":
    main()
