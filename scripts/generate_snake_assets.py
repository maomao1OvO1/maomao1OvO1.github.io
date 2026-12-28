# -*- coding: utf-8 -*-
"""maomaowang.top · 贪吃蛇「星屑软陶」原创素材生成脚本（2026-12-27）。

【这是什么】
  给 games/snake.html 画整套棋格素材：亮/暗棋盘各一张、四个朝向的蛇头、直线蛇身、四个转弯、
  四个朝向的尾巴、一颗星屑莓果食物。全部由本脚本用标准库 + Pillow 的几何/像素绘制原创生成，
  不联网、不读取任何外部图片、不用字体/emoji/AI 生图/现成图标库。

【风格来源】
  延续 scripts/generate_icons.py 与 assets/icons/ 的「星屑软陶徽章」：圆角柔和、上亮下暗、
  深色陶土底沿、奶油白高光与四角星；颜色取自 site-system.css 的 --mm-* 色系
  （紫 / 莓粉 / 薄荷 / 杏金），在亮色与深色棋盘上都用「深色描边 + 亮面主体」保证对比。

【怎么重新生成】
  用带 Pillow 的捆绑 Python（系统 PATH 里的 python 没有 Pillow）：
    & 'C:\\Users\\maomao\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe' scripts\\generate_snake_assets.py
  可选：加 --preview C:\\...\\snake-preview.png 在仓库外额外输出一张预览拼图（绝不写进仓库，
        正式素材目录只有下面这些 PNG）。--preview 的路径如果在仓库内会直接报错退出。

【输出目录与文件】（固定写到仓库的 assets/games/snake/）
  - board_light.png / board_dark.png   640×640 RGBA 不透明棋盘背景（20×20 格，每格 32px）
  - head_up.png / head_down.png / head_left.png / head_right.png   160×160 透明底，蛇头「朝向」对应方向
  - body_h.png / body_v.png            160×160 透明底，水平/竖直直身
  - bend_ur.png / bend_rd.png / bend_dl.png / bend_lu.png
                                       160×160 透明底，蛇身转弯；字母是这条弯管连接的两条相邻边：
                                       ur=上+右、rd=右+下、dl=下+左、lu=左+上（不是“朝向”，是连接方向）
  - tail_up.png / tail_down.png / tail_left.png / tail_right.png   160×160 透明底，尾尖「朝向」对应方向
  - food.png                           160×160 透明底，星屑莓果（食物）
  共 17 张。图片文件名与页面 games/snake.html 里的 CSS 类一一对应，改文件名要同步改页面。
  【2026-12-27 下午增补】新增第 18 张 joint.png（160×160 透明底）：供贪吃蛇平滑渲染层的「关节圆盖」使用——游戏改为用旋转的
  直管 body_h 沿路径摆放后，转弯处两段直管在节点拼接；在节点上盖一枚与管道同宽（外径 2×RIM_RADIUS=69 设计单位、内芯 2×TUBE_RADIUS=61）
  的圆形软陶盖片，遮住接缝并让直角拐角看起来圆润。颜色沿用水平管的竖直截面渐变（上亮薄荷→下深青）+ 左上高光，不加粉珠/星屑（旋转无方向性）。
  其余 17 张素材的像素与文件名不变；页面只在平滑层里多引用一张 joint.png?v=1，sw.js 预缓存需追加这一条（由维护者收尾）。

【格子的坐标与无缝约定】
  - 每个格子素材用 0–100 的设计坐标绘制：中心 (50,50)，x 向右、y 向下；先在 400×400 画布
    （4 倍超采样）上画，再用 LANCZOS 缩到 160×160 RGBA。页面把素材等比铺满每个格子，
    所以格与格之间没有缝：直线的管道、转弯的两端都一直画到画布外（-10 / 110），被画布裁齐，
    相邻两格在公共边上是同一宽度、同一截面着色的“软陶圆管”，拼起来就是一条连续的蛇。
  - 蛇身截面：中心线半径 30.5 设计单位（管宽 61），外面再包 4 单位深青色陶土轮廓（共宽 69）。
    截面的明暗按「圆柱受光」生成两张 400px 的截面颜色图（水平管只随 y 变、竖直管只随 x 变）：
    光从左上方来，左/上亮面偏薄荷白，右/下暗面偏深青，最亮处有奶油色柔和高光；再用 Pillow 的
    圆头粗线蒙版裁出管道形状。因为直身的颜色只随截面变化，相邻格子拼接时颜色完全连续；
    转弯在两个端口分别取竖直/水平截面图、在拐角处顺滑混合，所以接缝与弯头都没有硬色块。
  - 方向约定：head_* 的字母 = 蛇头面朝的移动方向；tail_* 的字母 = 粉珠尾尖指向的方向
    （例如蛇尾在头的左边时用 tail_left）；bend_* 见上。脚本只画「右向」基准，再无损旋转 90°
    得到其它方向，四张成品文件彼此独立、完全对称。
  - 视觉记号：蛇头是大号薄荷软陶脸 + 两只靠前的奶油白大眼（瞳孔偏前）+ 粉腮红 + 向前伸出的小粉信子；
    蛇身是薄荷圆管 + 每格一颗粉色软陶小糖珠；尾巴逐渐收细并以一颗深青描边的粉珠收尾；
    食物是带金色四角星高光、薄荷叶片与柔和光晕的莓粉糖球，在亮/暗棋盘上都一眼可见。

【修改注意点】
  - 本文件只生成 PNG，不改 HTML/CSS/JS；改了配色或形状后，如页面引用带 ?v=N，
    要按仓库惯例同步递增页面里素材 URL 的 ?v=（由维护者按发布流程处理）。
  - 新增/删除素材时同步修改 OUT_DIR 下的文件清单、页面 CSS 与预览拼图的样例摆放。
"""
# ============================================================================
# 补充说明（上面的原 docstring 保持原样，这里只增补现状与用法细节）
# ----------------------------------------------------------------------------
# 一、输出与页面约定（2026-12-29 更新到 18 张；第二阶段：5 张重画素材 ?v=3、其余 13 张沿用 ?v=2）
#   · 共 18 张 PNG 写进仓库 assets/games/snake/：board_light / board_dark（640×640、不透明 RGBA），
#     15 张 160×160 的透明格子素材（4 蛇头 + 2 直身 + 4 转弯 + 4 尾巴 + 1 食物），再加第 18 张 joint.png。
#     2026-12-29 起：4 张蛇头 PNG 只含脸部、不再预画脖子（make_head_right 去掉了那段 tube_layer）；
#     平滑渲染层改用 Canvas 连续蛇身 + 尾巴（不再上屏 body_*/bend_*/tail_*/joint_*，它们只作为 .cell 映射/兼容素材保留）。
#     2026-12-29 第二阶段：按站长反馈重画 4 张 head_*.png 与 food.png（蛇头去掉圆环/圆球脸/头顶星屑，果实去掉尖三角叶），
#     其余 13 张像素保持不变。第二阶段只重画这 5 张时请用 `--only heads,food`，不要整批重写其它 13 张。
#   · games/snake.html 里每个格子的 CSS 变量 --sn-sprite、JS preloadSprites() 与平滑层的素材地址都带 ?v=；
#     2026-12-29 第二阶段起版本按文件区分：4 张蛇头 + food 为 ?v=3，未重画的棋盘/直身/转弯/尾巴/joint 仍为 ?v=2
#     （SPRITE_VERSION="3" 只用于重画的 5 个文件，preloadSprites() 里其余文件显式用旧版 "2"）。
#     sw.js 的 CORE_ASSETS 预缓存清单里也是这 18 个素材地址，必须与页面逐条同版本；重画并替换素材内容后，
#     这些 ?v= 要一起递增，再按维护流程递增 sw.js 的 CACHE_NAME 与 main.js 注册的 /sw.js?v=；
#     只补注释、代码/素材内容不变时不需要 bump。
#   · 页面把素材等比铺进每格（约 15–18 CSS px）；“相邻格在公共边上宽度与截面颜色一致”是本脚本的核心约束，
#     改 TUBE_RADIUS / TUBE_OUTLINE / LIGHT_SIDE / LIGHT_VERTICAL / 色板之前，先读文件头“格子的坐标与无缝约定”。
# 二、命令行参数（在 main() 里定义；文件头的“怎么重新生成”只提了 --preview）
#   --preview <路径>：可选，额外输出一张检查拼图；路径若落在仓库内（等于仓库根或是其子目录）会 SystemExit 拒绝，保护正式素材。
#   --out <目录>：可选，改变正式素材输出目录（默认仓库 assets/games/snake/）；做试验时请指向仓库外或 _tmp，避免覆盖正式素材。
#   --only <分组/文件>：可选，逗号分隔；分组 boards/body/bends/tails/heads/food/joint 或文件名（head_right[.png]、food 等）。
#     例：`--only heads,food` 只写 4 张蛇头 + 食物，其余 13 张不读不写；不带 --only 时仍整批生成 18 张。
#   不带 --only 直接运行会重写仓库里的 18 张正式 PNG——只是改注释/看代码时不要运行它；“注释升级”轮次里禁止执行本脚本。
# 三、入口与自检口径
#   main()：解析参数 → build_all(out_dir, only) 只写选中素材 → validate_outputs(out_dir, only) 只断言选中素材 → 打印清单与体积 → 可选 build_preview()。
#   validate_outputs 只检查：文件能打开、RGBA 模式、棋盘 640×640 且整张不透明、格子 160×160 且四角透明、格子 alpha 极值同时含 0 与 255；
#     它不比较新旧图片是否一样，也不判断画面好坏——改配色/形状后请用 --preview 的拼图人工确认（预览图不要写进仓库）。
#   import 本模块不会生成任何文件（入口在 if __name__ == "__main__" 保护下）；所有随机数都用固定种子，重跑结果可复现。
# 四、2026-12-29 第二阶段重画说明（站长反馈：多余圆环/大圆球脸、食物三角叶子）
#   · 页面根因：games/snake.html 的 .sn-head::after（30% 白圆环+深色圆心）与 .sn-food::after（深色小三角“种子”）
#     原本是 2026-12-27 的无障碍形状标记，但在 17px 格子里盖住了眼睛/果体，看起来就是“大圆球脸/三角叶”。
#     第二阶段在页面里删掉这两条 ::after（蛇靠眼睛+信子、食物靠圆果+圆叶区分形状），并升 5 张素材的 ?v=。
#   · 蛇头（make_head_right + HEAD_* 常量 + head_outer_half/head_mask/head_core_layer/add_head_eye）：
#     后脑 HEAD_BACK=30 处与身体圆管等宽同色（外轮廓 34.5、内芯 30.5，受光用同一 profile_color），
#     往前加宽到 36.5（HEAD_SKULL=50）再按椭圆弧收成圆润吻部（HEAD_TIP=93）；左侧不描陶边，直接盖住
#     Canvas 蛇身的圆头端帽，所以没有“圆环脸框”、也没有预画脖子。只画两只大眼、粉腮红、微笑嘴、分叉信子。
#   · 食物（make_food + rotated_leaf_layer）：圆莓果 + 两片短胖圆叶（半轴 11.5×7.4，圆头、无尖端）+ 小金色四角星（r=7.8），
#     去掉旧版细长斜椭圆叶和 r=13.5 大星；除小四角星外没有任何尖角/三角形；尺寸仍 160×160 RGBA 透明底。
#   · 重画命令：python3 scripts/generate_snake_assets.py --only heads,food（仓库根运行；只会覆盖这 5 张）。
# ============================================================================
from __future__ import annotations

import argparse
import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

# ---------------------------------------------------------------------------
# 路径与尺寸常量（改这些数字前先看文件头的约定）
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parent.parent          # 仓库根目录：本脚本位于 scripts/ 下
OUT_DIR = ROOT / "assets" / "games" / "snake"          # 正式素材只写这里
CELL_FINAL = 160                                       # 网站用格子素材边长（px）；页面每格显示约 15–18 CSS px，160 足够 3x 屏清晰
BOARD_FINAL = 640                                      # 网站用棋盘边长（px）：20 格 × 32px，缩小显示仍清晰
BOARD_CELLS = 20                                       # 棋盘 20×20，与 ArcadeRules 的 size=20 一致
DESIGN = 100.0                                         # 格子素材的设计坐标范围 0..100
SS = 4                                                 # 格子素材超采样倍率：100 设计单位 → 400px 画布，最后 LANCZOS 缩到 160
CANVAS = int(DESIGN * SS)                              # 400
BOARD_SS = 2                                           # 棋盘超采样倍率：把每格 32px 画成 64px 再缩回，细线和圆点更干净
BOARD_CANVAS = BOARD_FINAL * BOARD_SS                  # 1280

# 管道尺寸（设计单位）：所有蛇身素材共用，保证拼接处宽度一致
TUBE_RADIUS = 30.5                                     # 内芯半宽：管宽 61，占一格约 61%
TUBE_OUTLINE = 4.0                                     # 深青外轮廓厚度：加到内芯外侧，总宽 69
RIM_RADIUS = TUBE_RADIUS + TUBE_OUTLINE                # 外轮廓半宽 = 34.5
LIGHT_SIDE = 0.58                                      # 光源方向的水平分量大小（光从左上来，左侧更亮）
LIGHT_VERTICAL = 0.81                                  # 光源方向的竖直分量大小（光从上来，上侧更亮）
# 把光照公式一次说清：截面位置 u∈[-1,1]（-1 朝左上光源一侧，+1 朝右下背光侧），
#   受光强度 lit = -方向分量 × u + 0.56 × sqrt(1-u²)。前一项是“左上方向平行光”的投影（u=-1 时水平管取 +0.81、竖直管取 +0.58），
#   后一项 0.56 是“朝观察者（屏幕外）”的正面光分量，让管子中段也有体积感，而不是只在最上/最下一条线才亮。
#   0.58 / 0.81 是经验分量（竖直略强于水平，合起来光大致来自左上约 54°）：调大 → 明暗反差更强，调小 → 更平；
#   水平管、竖直管、弯头三处公式必须用同一组数才统一。0.56 写在 lit_horizontal / lit_vertical / bend_profile_image 的函数体里，改它要三处一起改。


# ---------------------------------------------------------------------------
# 颜色工具与色板（取自 generate_icons.py 同款 --mm-* 延展色）
# ---------------------------------------------------------------------------
def rgb(value: str) -> tuple[int, int, int]:
    """把 #RRGGBB 十六进制颜色转为 (r, g, b) 三元组。value 必须以 # 开头、共 7 个字符。"""
    # docstring 是调用约定；实现只做 lstrip("#") 再每两位取十六进制，没有校验长度——传错格式会抛 ValueError/IndexError。
    #   本文件里所有调用都传 7 个字符的 #RRGGBB，返回不含 alpha 的 (r, g, b)。
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t: float):
    """在两色之间线性插值：t=0 返回 a，t=1 返回 b；用于渐变与边缘过渡。"""
    t = max(0.0, min(1.0, t))
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def alpha(color, a: float) -> tuple[int, int, int, int]:
    """给 RGB 三元组加一个透明度（0–255），返回 RGBA 四元组；超出范围自动夹紧。"""
    return (color[0], color[1], color[2], max(0, min(255, int(round(a)))))


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    """把数值夹到 [lo, hi] 之间（画边界抗锯齿与光照强度时反复用到）。"""
    return max(lo, min(hi, v))


def smoothstep(t: float) -> float:
    """平滑插值 3t²-2t³：让渐变/高光边缘不出现生硬的折线。"""
    t = clamp(t)
    return t * t * (3 - 2 * t)


# 蛇的薄荷软陶色：top 亮面、base 主色、shade 暗面、rim 深青轮廓、hilite 奶油高光、pink 系用于粉糖珠
MINT_TOP = rgb("#A9F3E3")
MINT_BASE = rgb("#4FC9B2")
MINT_SHADE = rgb("#21877D")
MINT_RIM = rgb("#10514B")
MINT_HILITE = rgb("#FFF6E7")
MINT_HEAD_TOP = rgb("#C2F8EC")                        # 头顶受光面比身体更亮，突出“头”
MINT_HEAD_MID = rgb("#6ADBC4")
MINT_HEAD_BOTTOM = rgb("#2B9A8D")

PINK_DEEP = rgb("#B84C86")                             # 粉糖珠底部暗面
PINK_BASE = rgb("#FF9FC9")                             # 粉糖珠主色
PINK_LIGHT = rgb("#FFD3E8")                            # 粉糖珠左上亮面
CREAM = rgb("#FFF6E7")                                 # 奶油白：眼白、高光、星屑
PLUM_DEEP = rgb("#2B1E3E")                             # 深梅色：瞳孔
TONGUE = rgb("#FF7FA8")                                # 蛇信子的莓粉色
TONGUE_RIM = rgb("#8A2B54")                            # 信子的深莓描边，浅色背景上也看得清

# 食物（星屑莓果）色板
FOOD_TOP = rgb("#FFC4DF")
FOOD_MID = rgb("#F58BB6")
FOOD_BASE = rgb("#DC5F97")
FOOD_RIM = rgb("#7A2853")
FOOD_HILITE = rgb("#FFF0F6")
LEAF_TOP = rgb("#A4F0DF")
LEAF_BASE = rgb("#3CB7A0")
LEAF_RIM = rgb("#17665C")
GOLD = rgb("#FFD56E")
GOLD_LIGHT = rgb("#FFF0B8")
GOLD_DEEP = rgb("#E7A83D")

# 棋盘色板：light 是近白的浅紫棋盘，dark 是深紫棋盘；两套都刻意压低了装饰对比，避免抢蛇与食物
# 色板字典的键：bg_top / bg_bottom 是整块底色竖直渐变的两端；cell_a / cell_b 是 20×20 格子按 (x+y) 奇偶交替的两种底色；
#   line 是网格线颜色；dot 是每格中心小圆点（“星屑落点”）；glow_a / glow_b 是左上与右下两团柔光的颜色；
#   stars 是随机星屑依次可选的 4 种颜色；star_alpha=(lo, hi) 是星屑透明度的随机下/上限（深色棋盘上限更高，更明显一些）。
BOARD_LIGHT = {
    "bg_top": rgb("#FCF9FF"), "bg_bottom": rgb("#F0E9FA"),
    "cell_a": rgb("#FBF8FF"), "cell_b": rgb("#F3EDFB"),
    "line": rgb("#DCD0EF"), "dot": rgb("#D3C5EC"),
    "glow_a": rgb("#FFFFFF"), "glow_b": rgb("#E6D9FF"),
    "stars": [rgb("#C6B4EA"), rgb("#E7A7C8"), rgb("#8FD6C6"), rgb("#E8BE7A")],
    "star_alpha": (34, 70),
}
BOARD_DARK = {
    "bg_top": rgb("#221A38"), "bg_bottom": rgb("#171126"),
    "cell_a": rgb("#231B3A"), "cell_b": rgb("#1D1631"),
    "line": rgb("#33294F"), "dot": rgb("#3D3259"),
    "glow_a": rgb("#8B7AFF"), "glow_b": rgb("#56C6FF"),
    "stars": [rgb("#B8A3FF"), rgb("#FF9FCF"), rgb("#8FE6D3"), rgb("#FFD98A")],
    "star_alpha": (34, 78),
}


# ---------------------------------------------------------------------------
# 通用小画笔：坐标单位都是设计单位（0–100），内部统一乘 SS 换成 400 画布像素
# ---------------------------------------------------------------------------
def s(value: float) -> int:
    """设计坐标 → 400 画布像素坐标（四舍五入到整数，交给 Pillow 绘制）。"""
    return int(round(value * SS))


def box_px(box) -> tuple[int, int, int, int]:
    """把设计坐标的 (左, 上, 右, 下) 矩形框换算成画布像素框。"""
    return tuple(s(v) for v in box)


def new_layer() -> Image.Image:
    """新建一张 400×400 的全透明 RGBA 图层，所有形状先画在它上面再合成。"""
    return Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))


def finish_cell(layer: Image.Image) -> Image.Image:
    """把 400×400 的绘制图层用 LANCZOS 缩小到网站使用的 160×160 RGBA（透明背景保留）。"""
    return layer.resize((CELL_FINAL, CELL_FINAL), Image.Resampling.LANCZOS)


def rotated(img: Image.Image, turns: int) -> Image.Image:
    """把 160×160 成品顺时针旋转 turns 个 90°（0–3）。90° 整数倍旋转不重采样，像素完全无损。"""
    k = turns % 4
    if k == 1:
        return img.transpose(Image.Transpose.ROTATE_270)   # Pillow 的 ROTATE_270 = 逆时针 270° = 顺时针 90°
    if k == 2:
        return img.transpose(Image.Transpose.ROTATE_180)
    if k == 3:
        return img.transpose(Image.Transpose.ROTATE_90)    # 逆时针 90° = 顺时针 270°
    return img.copy()


def stroke_round(draw: ImageDraw.ImageDraw, points, width: float, fill):
    """在设计坐标里画一条圆头圆角粗折线：joint='curve' 让拐角圆润，两端再补圆帽。"""
    pts = [(s(x), s(y)) for x, y in points]
    w = max(1, s(width))
    draw.line(pts, fill=fill, width=w, joint="curve")
    r = w / 2
    for x, y in (pts[0], pts[-1]):
        draw.ellipse((x - r, y - r, x + r, y + r), fill=fill)


def star4(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float, fill, alpha_value: int = 255, inner: float = 0.30):
    """画本站的四角星母题（四个长尖角 + 四个短凹角），用于食物高光与头顶点缀；fill 为 RGB。"""
    pts = []
    for i in range(8):
        ang = -math.pi / 2 + i * math.pi / 4
        rr = radius if i % 2 == 0 else radius * inner
        pts.append((s(cx + math.cos(ang) * rr), s(cy + math.sin(ang) * rr)))
    draw.polygon(pts, fill=alpha(fill, alpha_value))


def ellipse_mask(box) -> Image.Image:
    """返回 400 画布的 L 蒙版：box（设计坐标）范围内的椭圆为白，其余为黑；用来裁切渐变/高光。"""
    mask = Image.new("L", (CANVAS, CANVAS), 0)
    ImageDraw.Draw(mask).ellipse(box_px(box), fill=255)
    return mask


def soft_ellipse(layer: Image.Image, box, fill, alpha_value: float, blur_units: float = 0.0, clip_mask: Image.Image | None = None):
    """在 layer 上叠一块柔边椭圆（高光/腮红/阴影）：blur_units 是设计单位的高斯模糊半径；
    clip_mask 非空时先乘上它，保证模糊后的高光不会漏出蛇头/果体轮廓。"""
    overlay = new_layer()
    ImageDraw.Draw(overlay).ellipse(box_px(box), fill=alpha(fill, alpha_value))
    if blur_units > 0:
        overlay = overlay.filter(ImageFilter.GaussianBlur(blur_units * SS))
    if clip_mask is not None:
        overlay.putalpha(ImageChops.multiply(overlay.getchannel("A"), clip_mask))
    layer.alpha_composite(overlay)


def vertical_gradient(top, mid, bottom, y_top: float = 12.0, y_bottom: float = 88.0, mid_pos: float = 0.45) -> Image.Image:
    """生成一整张 400 画布的竖直三段渐变（顶→中→底）；头/果体用它填充椭圆蒙版，模拟软陶受光。"""
    img = Image.new("RGBA", (CANVAS, CANVAS), alpha(bottom, 255))
    draw = ImageDraw.Draw(img)
    y0, y1 = y_top * SS, y_bottom * SS
    for yy in range(CANVAS):
        t = clamp((yy - y0) / max(1.0, y1 - y0))
        if t < mid_pos:
            col = mix(top, mid, smoothstep(t / mid_pos))
        else:
            col = mix(mid, bottom, smoothstep((t - mid_pos) / (1 - mid_pos)))
        draw.line([(0, yy), (CANVAS, yy)], fill=alpha(col, 255))
    return img


def gradient_through_mask(top, mid, bottom, mask: Image.Image, y_top: float = 12.0, y_bottom: float = 88.0, mid_pos: float = 0.45) -> Image.Image:
    """返回一张只有蒙版内部不透明的 RGBA 图层（竖直渐变被椭圆 mask 裁切），供 alpha_composite 叠底。"""
    grad = vertical_gradient(top, mid, bottom, y_top, y_bottom, mid_pos)
    grad.putalpha(ImageChops.multiply(grad.getchannel("A"), mask))
    return grad


def add_pink_bead(layer: Image.Image, cx: float, cy: float, r: float):
    """在 layer 上画一颗粉色软陶小糖珠（深粉底圆 + 亮粉主体 + 左上白色高光 + 右下小反光）。
    (cx,cy) 是设计坐标圆心，r 是主色半径；调用方保证它落在管道/头部内部，不会碰外轮廓。"""
    d = ImageDraw.Draw(layer)
    d.ellipse(box_px((cx - r * 1.08, cy - r * 1.04, cx + r * 1.08, cy + r * 1.04)), fill=alpha(PINK_DEEP, 255))
    d.ellipse(box_px((cx - r * 0.95, cy - r * 1.0, cx + r * 0.86, cy + r * 0.82)), fill=alpha(PINK_BASE, 255))
    # 上方亮面：一个略偏左上的浅粉椭圆，制造“圆润凸起”的软陶感
    d.ellipse(box_px((cx - r * 0.62, cy - r * 0.72, cx + r * 0.28, cy + r * 0.05)), fill=alpha(PINK_LIGHT, 205))
    # 奶油白小高光点（两点：一大一小）
    d.ellipse(box_px((cx - r * 0.52, cy - r * 0.62, cx - r * 0.12, cy - r * 0.24)), fill=alpha(CREAM, 235))
    d.ellipse(box_px((cx + r * 0.34, cy + r * 0.34, cx + r * 0.56, cy + r * 0.54)), fill=alpha(PINK_LIGHT, 220))


def add_cream_sparkle(layer: Image.Image, cx: float, cy: float, r: float, a: int = 220, fill=CREAM):
    """在 layer 上画一颗奶油色四角星小高光（软陶徽章同款星屑母题），a 为透明度。"""
    overlay = new_layer()
    star4(ImageDraw.Draw(overlay), cx, cy, r, fill, a)
    layer.alpha_composite(overlay)


# ---------------------------------------------------------------------------
# 圆柱软陶质感：截面受光颜色图 + 蒙版拼接（蛇身/转弯/尾巴/蛇颈共用）
# ---------------------------------------------------------------------------
def profile_color(lit: float) -> tuple[int, int, int]:
    """把「受光强度」lit（约 -1 到 1，1 表示正对左上光源）换算成软陶管截面的 RGB。
    暗部由深青过渡到主色薄荷，再过渡到亮薄荷；最靠光源的一条截面叠奶油白柔和高光。
    颜色随 lit 连续变化，所以截面上是平滑渐变，不会出现一条条硬色带。"""
    # 逐段：t=clamp(0.5+0.5×lit) 把 lit 映射到 0..1；t<0.5 在 MINT_SHADE→MINT_BASE 插值，t≥0.5 在 MINT_BASE→MINT_TOP 插值；
    #   spec=clamp((lit-0.35)/0.65) 只在受光超过 0.35 的截面开始叠奶油高光，最多混入 0.62×spec² 的 MINT_HILITE。
    #   改这里的色标/阈值会让所有蛇身、脖子与尾巴的明暗一起变；直身、转弯、尾巴共用这一个函数，拼接处颜色才一致。
    t = clamp(0.5 + 0.5 * lit)
    if t < 0.5:
        col = mix(MINT_SHADE, MINT_BASE, smoothstep(t / 0.5))
    else:
        col = mix(MINT_BASE, MINT_TOP, smoothstep((t - 0.5) / 0.5))
    spec = clamp((lit - 0.35) / 0.65)                    # 仅最亮的一小条截面带出奶油高光
    if spec > 0:
        col = mix(col, MINT_HILITE, (spec ** 2.0) * 0.62)
    return col


def lit_horizontal(u: float) -> float:
    """水平圆管截面上、位置 u=(y-50)/R（-1 最上，+1 最下）的受光强度。
    上侧最亮（-LIGHT_VERTICAL × -1 = +0.81）；中间靠“朝屏幕外”的分量保持柔和过渡；下侧背光最暗。
    0.56 是朝观察者的光分量：让管子中段也有体积感，而不是只在最上/最下一条线才亮或暗。"""
    return -LIGHT_VERTICAL * u + 0.56 * math.sqrt(max(0.0, 1.0 - u * u))


def lit_vertical(u: float) -> float:
    """竖直圆管截面上、位置 u=(x-50)/R（-1 最左，+1 最右）的受光强度；左侧靠光源更亮。"""
    return -LIGHT_SIDE * u + 0.56 * math.sqrt(max(0.0, 1.0 - u * u))


def h_profile_image() -> Image.Image:
    """生成 400×400 的「水平管截面颜色图」：每一整行同色（只随 y 变化），
    所以水平相邻两格拼接时，公共边上的颜色完全连续。"""
    img = Image.new("RGBA", (CANVAS, CANVAS), alpha(MINT_SHADE, 255))
    draw = ImageDraw.Draw(img)
    r_px = TUBE_RADIUS * SS                              # 122px：管半径在设计画布上的像素值
    for yy in range(CANVAS):
        u = clamp(((yy + 0.5) - 50.0 * SS) / r_px, -1.0, 1.0)
        draw.line([(0, yy), (CANVAS, yy)], fill=alpha(profile_color(lit_horizontal(u)), 255))
    return img


def v_profile_image() -> Image.Image:
    """生成 400×400 的「竖直管截面颜色图」：每一整列同色（只随 x 变化），
    所以竖直相邻两格拼接时颜色连续。"""
    # 当前脚本里没有调用点：竖直直身 body_v 是把水平直身 body_h 顺时针旋转 90° 得到的（旋转会带上自己的明暗方向），
    #   转弯用 bend_profile_image()，尾巴/脖子各自复用 h_profile_image()。本函数保留作与 h_profile_image 对称的参考实现（左侧亮）；
    #   若以后要直接画竖直管，可传 tube_layer(竖直中心线, color_map=v_profile_image())，但要先确认它与旋转版 body_v 的受光方向是否一致。
    img = Image.new("RGBA", (CANVAS, CANVAS), alpha(MINT_SHADE, 255))
    draw = ImageDraw.Draw(img)
    r_px = TUBE_RADIUS * SS
    for xx in range(CANVAS):
        u = clamp(((xx + 0.5) - 50.0 * SS) / r_px, -1.0, 1.0)
        draw.line([(xx, 0), (xx, CANVAS)], fill=alpha(profile_color(lit_vertical(u)), 255))
    return img


def bend_profile_image() -> Image.Image:
    """生成「上+右」转弯专用的内芯颜色图（400×400 RGBA）。
    做法：对每个像素求它到弯管中心线（上方竖直段 (50,t≤26)、半径 24 的圆弧（圆心 (74,26)）、右方水平段
    (t≥74,50)）的最近点 Q，再用与直身相同的圆柱截面光照公式着色：
        u = 到中心线的距离 / 管半径，n = 从 Q 指向该像素的单位方向，
        lit = u × (n · 指向左上光源的方向) + 0.56 × √(1-u²)（最后一项是朝观察者的受光分量）。
    这样入口/出口处的截面颜色与 body_v / body_h 严格一致（相邻格拼接无缝），弯头外侧由亮渐暗、内侧由暗渐亮，
    是连续自然的立体渐变，不会出现把两种渐变硬混出来的“X 形亮带”。粗管拐角内侧的中轴法线翻转处
    （圆弧半径 24 小于管半径 30.5）可能有一条很细的跳变，最后用 3px 高斯模糊把颜色图柔化（形状由蒙版决定，
    不受模糊影响）。只会给内芯半径 30.5 以内的像素填色，其余透明。"""
    # 实现提示：这是脚本里最耗时的一步——对 400×400 共 16 万个像素逐个计算到三段中心线的最近点与光照（纯 Python 循环）；
    #   整份脚本只调用一次（make_bend_ur），结果再被四张转弯图旋转复用。只为内芯半径 30.5 以内的像素着色；最后 3px 高斯模糊只柔化颜色，
    #   不改变管道形状（形状由 tube_layer 里的硬边蒙版决定）。改光照常量 LIGHT_SIDE/LIGHT_VERTICAL 或 0.56 时，这里与 lit_horizontal / lit_vertical 要一起改。
    cx, cy, rc = 74.0, 26.0, 24.0                        # 中心线圆弧的圆心与半径（设计坐标）
    r = TUBE_RADIUS
    pixels = [(0, 0, 0, 0)] * (CANVAS * CANVAS)
    for py in range(CANVAS):
        y = (py + 0.5) / SS
        for px in range(CANVAS):
            x = (px + 0.5) / SS
            # 候选 1：上方竖直中心线 (50, t)，t 最大到 26；y>26 时最近点是端点 (50,26)
            q1x, q1y = 50.0, min(y, cy)
            d1 = (x - q1x) ** 2 + (y - q1y) ** 2
            # 候选 2：右方水平中心线 (t, 50)，t 最小从 74 开始；x<74 时最近点是端点 (74,50)
            q2x, q2y = max(x, cx), 50.0
            d2 = (x - q2x) ** 2 + (y - q2y) ** 2
            # 候选 3：圆弧只覆盖圆心的左下方 90°–180°（x≤74 且 y≥26）；范围外时最近点必为两个端点之一
            dx, dy = x - cx, y - cy
            if dx <= 0.0 and dy >= 0.0:
                rr = math.hypot(dx, dy)
                if rr < 1e-9:
                    q3x, q3y = cx - rc, cy               # 兜底：圆心不在圆弧上，实际不会走到
                else:
                    q3x, q3y = cx + dx / rr * rc, cy + dy / rr * rc   # 把像素方向投影到圆弧半径上
                d3 = (x - q3x) ** 2 + (y - q3y) ** 2
            else:
                da = (x - 50.0) ** 2 + (y - cy) ** 2  # 到弧起点 (50,26) 的距离平方
                db = (x - cx) ** 2 + (y - 50.0) ** 2  # 到弧终点 (74,50) 的距离平方
                if da <= db:
                    q3x, q3y, d3 = 50.0, cy, da
                else:
                    q3x, q3y, d3 = cx, 50.0, db
            # 三个候选取最近的中心线点
            if d1 <= d2 and d1 <= d3:
                qx, qy, dist2 = q1x, q1y, d1
            elif d2 <= d3:
                qx, qy, dist2 = q2x, q2y, d2
            else:
                qx, qy, dist2 = q3x, q3y, d3
            d = math.sqrt(dist2)
            if d > r + 0.02:
                continue
            u = clamp(d / r)                             # 截面上的相对位置：0=轴心，1=内芯表面
            if d < 1e-9:
                lit = 0.56                               # 正好在中心线上：取中间受光
            else:
                nx, ny = (x - qx) / d, (y - qy) / d      # 从中心轴指向像素的屏幕内法线
                lit = u * (-LIGHT_SIDE * nx - LIGHT_VERTICAL * ny) + 0.56 * math.sqrt(max(0.0, 1.0 - u * u))
            col = profile_color(lit)
            pixels[py * CANVAS + px] = (col[0], col[1], col[2], 255)
    img = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    img.putdata(pixels)
    img = img.filter(ImageFilter.GaussianBlur(3.0))      # 柔化内侧中轴的细跳变；后面还会用硬边蒙版裁出管道形状
    return img


def stroke_mask(points, half_width: float) -> Image.Image:
    """在 400 画布上把折线画成一条宽 2×half_width（设计单位）的粗圆头线，返回 L 蒙版（255=管道内部）。
    Pillow 的宽线 joint='curve' 自动把拐角画成圆角；每个顶点再补一个圆，端点因此是圆帽，弯头也更圆润。
    蒙版只用来裁形状、不直接显示，颜色由截面颜色图提供。"""
    mask = Image.new("L", (CANVAS, CANVAS), 0)
    draw = ImageDraw.Draw(mask)
    pts = [(s(x), s(y)) for x, y in points]
    width = max(1, int(round(half_width * 2 * SS)))
    draw.line(pts, fill=255, width=width, joint="curve")
    r = width / 2
    for x, y in pts:
        draw.ellipse((x - r, y - r, x + r, y + r), fill=255)
    return mask


def tube_layer(points, color_map: Image.Image | None = None) -> Image.Image:
    """把一条中心线折线画成完整的「软陶圆管」图层（400 画布 RGBA）：
    ① 用 stroke_mask 画出半径 34.5（内芯 30.5 + 轮廓 4）的外轮廓蒙版并填深青色；
    ② 用半径 30.5 的内芯蒙版裁出颜色图（默认水平截面图；转弯传 bend_profile_image()，尾巴自行处理）；
    ③ 把内芯叠在外轮廓上。蒙版边缘的锯齿会在 400→160 的 LANCZOS 缩小里被平滑掉。"""
    # 默认颜色图 h_profile_image() 只随 y 变化，适合中心线水平的管段。（历史说明：2026-12-29 前头部模板曾用它在头部素材里拼一段“脖子”，
    #   现在头部不再预画脖子，平滑渲染层用 Canvas 连续蛇身直接画到头部下方，不再依赖素材左边缘拼接。）
    #   转弯必须显式传 color_map=bend_profile_image()，否则水平截面图会在弯头画出横向色带；传别的颜色图时也要保证它的光照方向与相邻直身一致。
    outer_mask = stroke_mask(points, RIM_RADIUS)
    core_mask = stroke_mask(points, TUBE_RADIUS)
    cmap = color_map if color_map is not None else h_profile_image()
    layer = new_layer()
    rim_layer = Image.new("RGBA", (CANVAS, CANVAS), alpha(MINT_RIM, 255))
    rim_layer.putalpha(outer_mask)
    layer.alpha_composite(rim_layer)
    core = cmap.copy()
    core.putalpha(ImageChops.multiply(core.getchannel("A"), core_mask))
    layer.alpha_composite(core)
    return layer


# ---------------------------------------------------------------------------
# 蛇身：直身 / 四个转弯（只需画一份基准，再旋转出其余方向）
# ---------------------------------------------------------------------------
def bend_ur_points():
    """「连接上边与右边」的转弯中心线：从上边外 (50,-10) 向下，到拐角处以半径 24 的圆弧
    顺时针转到右边，再从 (76,50) 水平走到右边外 (110,50)。返回设计坐标点列。"""
    rc = 24.0
    cx, cy = 50.0 + rc, 50.0 - rc                        # 圆心 (74,26)：弧的起点 (50,26)、终点 (74,50)
    pts = [(50.0, -10.0), (50.0, cy)]
    # 从 180° 到 90° 采样 13 段（每段 7.5°），Pillow 的圆头折线会把这些小段连成光滑的圆弧
    for i in range(1, 13):
        ang = math.radians(180.0 - i * 7.5)
        pts.append((cx + rc * math.cos(ang), cy + rc * math.sin(ang)))
    pts.extend([(50.0 + rc, 50.0), (110.0, 50.0)])
    return pts


def make_body_h() -> Image.Image:
    """水平直身：一根从画布左外贯穿到右外的软陶圆管，中心一颗粉色软陶糖珠。返回 160×160 成品。"""
    layer = tube_layer([(-12.0, 50.0), (112.0, 50.0)])
    add_pink_bead(layer, 50.0, 50.0, 6.4)
    return finish_cell(layer)


def make_bend_ur() -> Image.Image:
    """「上+右」转弯基准：粗软陶圆管拐 90°，在圆弧中点 (57.6,42.4) 放一颗粉糖珠。返回 160×160 成品。"""
    # docstring 里的“圆弧中点 (57.6,42.4)”与几何/代码不符：圆心是 (74,26)、半径 24，
    #   中点 = (74+24·cos135°, 26+24·sin135°) ≈ (57.03, 42.97)；代码实际把糖珠放在 (57.0, 43.0)（下方原注释也算出同一坐标）。以代码为准，旧 docstring 保留原文。
    layer = tube_layer(bend_ur_points(), color_map=bend_profile_image())
    # 圆弧中点 = 圆心 + 半径 × (cos135°, sin135°) = (74-16.97, 26+16.97) ≈ (57.0, 43.0)；略内收一点放在管道中心
    add_pink_bead(layer, 57.0, 43.0, 6.4)
    return finish_cell(layer)


def make_tail_right() -> Image.Image:
    """尾尖朝右的尾巴（连接身体的接口在左侧）：左边保持与直身完全相同的 61 宽圆管与截面颜色，
    在 x=36 处接一个右半椭圆，平滑收细到 x=84；外轮廓用同样的几何再整体放大 4 单位（深青包边）。
    内芯颜色直接取 h_profile_image()（只随 y 变化），所以左边缘与 body_h 的右边缘像素一致、无缝衔接。
    最后在 (86,50) 放一颗深青描边的粉色软陶尾珠，明确标出尾尖方向。返回 160×160 成品。"""
    core_px = int(round(TUBE_RADIUS * SS))               # 内芯半宽（像素）
    rim_px = int(round(RIM_RADIUS * SS))                 # 外轮廓半宽（像素）
    extra_px = rim_px - core_px                          # 轮廓厚度（像素）：外轮廓形状比内芯大 4 设计单位
    cy = int(round(50.0 * SS))                           # 管道中心 y（像素）
    x_start = int(round(-12.0 * SS))                     # 左端放到画布外
    x_join = int(round(36.0 * SS))                       # 直管与收尖椭圆的衔接处
    x_tip = int(round(84.0 * SS))                        # 内芯收尖到一点的位置

    def tail_mask(half_px: int, grow_px: int) -> Image.Image:
        """返回尾巴形状的 L 蒙版：直管（-12 到 36，宽 2×half_px）+ 右半收尖椭圆（x 从 36 到 84，半径多 grow_px）。"""
        m = Image.new("L", (CANVAS, CANVAS), 0)
        md = ImageDraw.Draw(m)
        md.line([(x_start, cy), (x_join, cy)], fill=255, width=half_px * 2)
        for ex in (x_start, x_join):
            md.ellipse((ex - half_px, cy - half_px, ex + half_px, cy + half_px), fill=255)
        # 完整椭圆：中心在 x=36（衔接处最宽，恰好等于管道半宽），水平半径 48 设计单位 → 右半从 x=36 平滑收尖到 x=84。
        # 左半（x<36）都落在直管内部、被直管覆盖；外轮廓 grow_px>0 时中心不变、半径和右端各多出 grow_px，包住内芯。
        md.ellipse((x_join - (x_tip - x_join) - grow_px, cy - half_px, x_tip + grow_px, cy + half_px), fill=255)
        return m

    core_mask = tail_mask(core_px, 0)
    outer_mask = tail_mask(rim_px, extra_px)
    layer = new_layer()
    rim_layer = Image.new("RGBA", (CANVAS, CANVAS), alpha(MINT_RIM, 255))
    rim_layer.putalpha(outer_mask)
    layer.alpha_composite(rim_layer)
    core = h_profile_image()
    core.putalpha(ImageChops.multiply(core.getchannel("A"), core_mask))
    layer.alpha_composite(core)
    # 尾珠：先把深青圆当外轮廓（包住收尖后的管口），再叠粉色渐变圆、左上高光和奶油白小星
    d = ImageDraw.Draw(layer)
    bead_cx, bead_cy = 86.0, 50.0
    d.ellipse(box_px((bead_cx - 10.4, bead_cy - 10.4, bead_cx + 10.4, bead_cy + 10.4)), fill=alpha(MINT_RIM, 255))
    bead_mask = ellipse_mask((bead_cx - 6.9, bead_cy - 6.9, bead_cx + 6.9, bead_cy + 6.9))
    layer.alpha_composite(gradient_through_mask(PINK_LIGHT, PINK_BASE, PINK_DEEP, bead_mask, y_top=43.1, y_bottom=56.9))
    # 尾珠左上高光（裁剪在小圆内）与小亮点
    bead_clip = ellipse_mask((bead_cx - 6.9, bead_cy - 6.9, bead_cx + 6.9, bead_cy + 6.9))
    soft_ellipse(layer, (bead_cx - 4.6, bead_cy - 5.2, bead_cx - 0.2, bead_cy - 1.0), (255, 255, 255), 170, 0.4, bead_clip)
    add_cream_sparkle(layer, bead_cx - 2.6, bead_cy - 2.8, 2.5, 235)
    return finish_cell(layer)


# ---------------------------------------------------------------------------
# 蛇头：朝右基准（圆润楔形软陶蛇头 + 大眼睛 + 腮红 + 小粉信子），旋转得到另外三个朝向
# 2026-12-29 第二阶段重画：按站长反馈去掉“圆环/大圆球脸/头顶星屑/预画脖子”的观感。
#   · 轮廓不再是“一颗圆球 + 深青圆环”：后脑与身体圆管等宽同色（外轮廓 34.5、内芯 30.5），往前平滑收成
#     圆润的楔形吻部（最宽处 36.5，吻端收尖），所以头身像同一根软陶条自然变宽再收尖，没有圆形脸框。
#   · 左侧起点 HEAD_BACK=30 处故意不留陶边、直接用与身体相同的截面渐变：这一截正好盖在 Canvas 蛇身的
#     圆头端帽上，公共边同色同宽，因此透明底与连续蛇身之间看不到接缝，也没有单独的“脖子”段。
#   · 只保留五官：两只大眼（奶油白眼白 + 深梅瞳孔 + 白高光）、粉腮红、深青微笑嘴、粉色分叉信子；
#     不画圆环、圆球腮、头顶小星、四角星高光等任何装饰（星屑母题留给蛇身糖珠与食物）。
# ---------------------------------------------------------------------------
HEAD_BACK = 30.0                                        # 后脑起点 x；此处外轮廓半高 = RIM_RADIUS，与身体外轮廓等宽
HEAD_SKULL = 50.0                                       # 头骨最宽处 x
HEAD_TIP = 93.0                                         # 吻端 x（信子继续伸到 x≈99）
HEAD_MAX_HALF = 36.5                                    # 头骨最宽处外轮廓半高：比身体外轮廓 34.5 宽 2 单位，头略宽于颈
HEAD_SKULL_LEN = HEAD_SKULL - HEAD_BACK


def head_outer_half(x: float) -> float:
    """右向蛇头外轮廓在 x 处的半高（设计单位）；不在 [HEAD_BACK, HEAD_TIP] 内返回 0。
    后脑段用 smoothstep 从 34.5（= RIM_RADIUS，与身体等宽）加宽到 36.5；吻部是一段椭圆弧，平滑收尖到 0。
    两段在 HEAD_SKULL 处导数都为 0，所以头上缘/下缘是一条圆润连续的曲线，没有折角。"""
    if x < HEAD_BACK or x > HEAD_TIP:
        return 0.0
    if x <= HEAD_SKULL:
        return RIM_RADIUS + (HEAD_MAX_HALF - RIM_RADIUS) * smoothstep((x - HEAD_BACK) / HEAD_SKULL_LEN)
    t = (x - HEAD_SKULL) / (HEAD_TIP - HEAD_SKULL)
    return HEAD_MAX_HALF * math.sqrt(max(0.0, 1.0 - t * t))


def head_mask(inset: float = 0.0) -> Image.Image:
    """蛇头轮廓的 400 画布 L 蒙版。inset=0 是外轮廓（深青陶边），inset=TUBE_OUTLINE 是内芯。
    沿 x 每 1/SS 设计单位采样 head_outer_half，拼成上下对称的闭合多边形；左边缘在 HEAD_BACK 处竖直切开
    且不另加陶边——那条边要与身后身体圆管的截面重合（见文件头本段说明）。"""
    mask = Image.new("L", (CANVAS, CANVAS), 0)
    top, bottom = [], []
    steps = int(round((HEAD_TIP - HEAD_BACK) * SS))
    for i in range(steps + 1):
        x = HEAD_BACK + i / SS
        half = max(0.0, head_outer_half(x) - inset)
        top.append((s(x), s(50.0 - half)))
        bottom.append((s(x), s(50.0 + half)))
    ImageDraw.Draw(mask).polygon(top + bottom[::-1], fill=255)
    return mask


def head_core_layer(core_mask: Image.Image) -> Image.Image:
    """生成蛇头内芯（薄荷软陶）的受光 RGBA 图层，只保留 core_mask 内像素。
    与身体同款光照：u = (y-50)/h_local 是像素在“局部截面”里的相对位置，lit = -LIGHT_VERTICAL×u + 0.56×√(1-u²)，
    颜色用 profile_color()（与 h_profile_image() 完全同一函数）。后脑处 h_local = 30.5，所以 x=HEAD_BACK 的
    截面颜色和 Canvas 连续蛇身逐像素一致；吻部变细时明暗跟着局部粗细走，不会整段发白或出现硬色带。"""
    img = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    out = img.load()
    for py in range(CANVAS):
        y = (py + 0.5) / SS
        for px in range(CANVAS):
            x = (px + 0.5) / SS
            half = head_outer_half(x) - TUBE_OUTLINE
            if half <= 0.0:
                continue
            u = clamp((y - 50.0) / half, -1.0, 1.0)
            lit = -LIGHT_VERTICAL * u + 0.56 * math.sqrt(max(0.0, 1.0 - u * u))
            col = profile_color(lit)
            out[px, py] = (col[0], col[1], col[2], 255)
    img.putalpha(ImageChops.multiply(img.getchannel("A"), core_mask))
    return img


def add_head_eye(layer: Image.Image, ex: float, ey: float, rx: float, ry: float, gaze_x: float, gaze_y: float):
    """在蛇头画一只大眼睛（设计坐标圆心 ex,ey，内眼白 rx×ry）：深青细陶边、奶油白眼白、下缘淡紫釉面反光、
    深梅瞳孔（朝 gaze_x/gaze_y 偏，朝前看）+ 左上大高光 + 右下粉色小反光。全部是实心椭圆，不用模糊。"""
    d = ImageDraw.Draw(layer)
    d.ellipse(box_px((ex - rx - 1.5, ey - ry - 1.5, ex + rx + 1.5, ey + ry + 1.5)), fill=alpha(MINT_RIM, 255))
    d.ellipse(box_px((ex - rx, ey - ry, ex + rx, ey + ry)), fill=alpha(CREAM, 255))
    # 眼白下缘的淡紫阴影（软陶釉面反光），只落在眼白内部
    d.ellipse(box_px((ex - rx * 0.72, ey + ry * 0.16, ex + rx * 0.74, ey + ry * 0.90)), fill=alpha(rgb("#F3E3FA"), 185))
    px, py = ex + gaze_x, ey + gaze_y
    prx, pry = rx * 0.60, ry * 0.62
    d.ellipse(box_px((px - prx, py - pry, px + prx, py + pry)), fill=alpha(PLUM_DEEP, 255))
    d.ellipse(box_px((px - prx * 0.66, py - pry * 0.72, px - prx * 0.08, py - pry * 0.14)), fill=(255, 255, 255, 255))
    d.ellipse(box_px((px + prx * 0.30, py + pry * 0.32, px + prx * 0.64, py + pry * 0.68)), fill=alpha(rgb("#FFD6E8"), 215))


def make_head_right() -> Image.Image:
    """蛇头朝右基准（160×160 RGBA 透明底）：圆润楔形软陶头 + 两只大眼睛 + 两团粉腮红 + 深青微笑嘴 + 粉色分叉信子。

    结构：① 外轮廓深青陶边（head_outer_half 形状）；② 内芯用 head_core_layer（与身体同款截面受光）；
    ③ 柔和高光/下颌暗部（都裁剪在内芯里）；④ 腮红；⑤ 两只大眼睛；⑥ 小微笑嘴；⑦ 分叉信子。
    不画星屑/圆环/圆球腮/预画脖子；左侧 HEAD_BACK 处与身体同宽同色，供 Canvas 蛇身无缝接上。"""
    layer = new_layer()

    # ① 外轮廓：深青陶边整块填充；② 内芯：受光渐变叠在上面（左侧起点与身体截面一致）
    outer_mask = head_mask()
    core_mask = head_mask(inset=TUBE_OUTLINE)
    rim = Image.new("RGBA", (CANVAS, CANVAS), alpha(MINT_RIM, 255))
    rim.putalpha(outer_mask)
    layer.alpha_composite(rim)
    layer.alpha_composite(head_core_layer(core_mask))

    # ③ 软陶高光与暗部（裁剪在内芯里，模糊后不会溢出深青陶边；椭圆都从 x≥38 开始，不碰后脑接缝区）
    soft_ellipse(layer, (38.0, 21.0, 72.0, 39.0), (255, 255, 255), 80, 3.4, core_mask)        # 头顶左侧柔光
    soft_ellipse(layer, (46.0, 23.5, 62.0, 29.5), (255, 255, 255), 125, 1.6, core_mask)       # 头顶一条更亮的高光
    soft_ellipse(layer, (38.0, 64.0, 93.0, 88.0), MINT_RIM, 95, 4.6, core_mask)               # 下颌与吻部下缘的陶土暗影
    soft_ellipse(layer, (76.0, 30.0, 95.0, 80.0), MINT_RIM, 45, 5.0, core_mask)               # 吻部右侧内部的环境暗部

    # ④ 粉腮红：两团柔边粉色椭圆（位于眼睛下方；裁剪在内芯里；粉要够亮才不会被薄荷底色压成灰斑）
    soft_ellipse(layer, (47.0, 50.5, 59.0, 57.5), (255, 112, 168), 190, 1.6, core_mask)
    soft_ellipse(layer, (69.5, 53.0, 79.5, 59.5), (255, 112, 168), 175, 1.6, core_mask)

    # ⑤ 两只大眼睛（右眼略靠前、略小一点；瞳孔都偏向右前方）
    add_head_eye(layer, 60.0, 36.5, 7.2, 8.4, 1.8, 0.6)
    add_head_eye(layer, 79.0, 38.5, 6.7, 7.8, 1.6, 0.5)

    # ⑥ 小微笑嘴：一条深青圆头曲线（在右眼下方、吻部前段）；信子从嘴的中间伸出
    d = ImageDraw.Draw(layer)
    stroke_round(d, [(81.8, 56.6), (86.0, 59.8), (90.2, 57.0)], 2.4, alpha(MINT_RIM, 255))

    # ⑦ 分叉信子：深莓描边 + 亮粉丝带，从嘴中间向前伸出，先直后分两叉（Y 形）；最右 x=96.2 + 2.9 仍留在画布内
    for color, width in ((TONGUE_RIM, 5.8), (TONGUE, 3.4)):
        stroke_round(d, [(86.4, 59.9), (94.0, 61.4)], width, alpha(color, 255))
        stroke_round(d, [(94.0, 61.4), (96.2, 56.8)], width, alpha(color, 255))
        stroke_round(d, [(94.0, 61.4), (96.2, 65.8)], width, alpha(color, 255))
    return finish_cell(layer)


# ---------------------------------------------------------------------------
# 关节圆盖（2026-12-27 下午新增，第 18 张素材）
# ---------------------------------------------------------------------------
def make_joint() -> Image.Image:
    """圆形软陶关节盖片：外轮廓半径 RIM_RADIUS(34.5)、内芯半径 TUBE_RADIUS(30.5)，与 body_h/body_v 的管截面同宽。
    先在 400×400 超采样画布上画、再缩到 160×160。中心 (50,50)；深青外圈 + 竖直渐变内芯（上亮下暗，与水平管截面一致）+
    左上一团柔和高光与一小条亮弧 + 右下很淡的环境暗部；不画粉珠、不画星屑（它在转弯时会随节点旋转/缩放，保持无方向性最稳）。
    返回 160×160 RGBA 透明底成品；页面 .sn-joint 用它盖住旋转直管在节点处的接缝。"""
    layer = new_layer()
    cx = cy = 50.0
    d = ImageDraw.Draw(layer)
    # ① 深青外轮廓整圆（与直管外轮廓同色同宽）
    d.ellipse(box_px((cx - RIM_RADIUS, cy - RIM_RADIUS, cx + RIM_RADIUS, cy + RIM_RADIUS)), fill=alpha(MINT_RIM, 255))
    # ② 内芯整圆：竖直渐变（上亮薄荷白 → 薄荷 → 深青），色板与 body_h 的截面一致
    inner_mask = ellipse_mask((cx - TUBE_RADIUS, cy - TUBE_RADIUS, cx + TUBE_RADIUS, cy + TUBE_RADIUS))
    layer.alpha_composite(gradient_through_mask(MINT_TOP, MINT_BASE, MINT_SHADE, inner_mask, y_top=cy - TUBE_RADIUS, y_bottom=cy + TUBE_RADIUS, mid_pos=0.42))
    # ③ 软陶高光与暗部（都裁剪在内芯里，模糊后不溢到深青轮廓上）
    soft_ellipse(layer, (cx - 24.0, cy - 26.0, cx + 2.0, cy - 8.0), (255, 255, 255), 120, 3.2, inner_mask)   # 左上柔光
    soft_ellipse(layer, (cx - 15.0, cy - 24.0, cx - 5.0, cy - 16.0), (255, 255, 255), 150, 1.4, inner_mask)   # 左上更亮的小弧
    soft_ellipse(layer, (cx + 2.0, cy + 12.0, cx + 30.0, cy + 32.0), MINT_RIM, 80, 4.0, inner_mask)           # 右下环境暗部
    return finish_cell(layer)


# ---------------------------------------------------------------------------
# 食物：星屑莓果（2026-12-29 第二阶段重画：圆润莓果 + 两片圆叶，无尖角/三角叶）
# ---------------------------------------------------------------------------
def rotated_leaf_layer(cx: float, cy: float, rx: float, ry: float, angle: float, layers) -> Image.Image:
    """在 400 画布上画一片“圆叶”：先用 layers 里的 (dx, dy, rx, ry, fill) 列表在未旋转的局部坐标里
    叠出陶边/叶肉/高光/叶脉，再整张绕叶心 (cx, cy) 逆时针旋转 angle 度。返回独立 RGBA 图层。
    layers 里每项的 (dx, dy) 是相对叶心的偏移、fill 是 RGBA；叶子长短轴都画得短胖（约 23×15 设计单位），
    旋转后两端仍是圆头，不会像三角叶/尖叶。"""
    tmp = new_layer()
    d = ImageDraw.Draw(tmp)
    for dx, dy, lrx, lry, fill in layers:
        d.ellipse(box_px((cx + dx - lrx, cy + dy - lry, cx + dx + lrx, cy + dy + lry)), fill=fill)
    if angle:
        tmp = tmp.rotate(angle, resample=Image.Resampling.BICUBIC, center=(cx * SS, cy * SS))
    return tmp


def make_food() -> Image.Image:
    """星屑莓果（160×160 RGBA 透明底）：圆润莓果 + 顶部两片圆叶 + 小金色四角星与几粒星屑。
    2026-12-29 第二阶段按站长反馈重画：
      · 去掉旧版两片细长斜椭圆叶（在小尺寸下像“三角叶子”）：改成两片短胖圆叶（圆头、无尖端），
        叶脉也只用圆头短线；整张图除小四角星外没有任何尖角/三角形。
      · 莓果更圆：外轮廓 (22,28)-(78,86)、内芯 (26.5,32.5)-(73.5,81.5)，深莓陶边 + 上亮下暗软陶渐变。
      · 金色四角星从 r=13.5 缩到 r=7.8（只作星屑亮点，不再抢主体），外围小星/圆点同步收敛。
    光晕/高光/暗部沿用旧版思路；绘制顺序：光晕 → 圆叶 → 莓果 → 高光/暗部 → 四角星与星屑。"""
    layer = new_layer()
    # ① 光晕：22 层由大到小的浅粉圆叠出径向柔光，再高斯模糊让边缘化开（与旧版同法，中心略上移到叶/果之间）
    glow = new_layer()
    gd = ImageDraw.Draw(glow)
    for i in range(22):
        rr = 42.0 - i * 1.35
        gd.ellipse(box_px((50 - rr, 54 - rr, 50 + rr, 54 + rr)), fill=alpha(rgb("#FF9FC9"), 4.0))
    glow = glow.filter(ImageFilter.GaussianBlur(2.2 * SS))
    layer.alpha_composite(glow)

    # ② 两片圆叶：短胖椭圆（半轴 11.5×7.4）绕自身中心旋转；深青陶边 + 薄荷叶肉 + 叶尖高光 + 圆头短叶脉。
    #    左叶逆时针 28°、右叶顺时针 32°（Pillow rotate 正角为逆时针），两片叶尖朝上向中间靠拢成“圆叶冠”。
    leaf_specs = (
        (40.0, 26.0, 11.5, 7.4, 28.0),
        (60.0, 23.5, 11.5, 7.4, -32.0),
    )
    for lcx, lcy, lrx, lry, lang in leaf_specs:
        leaf = rotated_leaf_layer(lcx, lcy, lrx, lry, lang, [
            (0.0, 0.0, lrx + 2.0, lry + 2.0, alpha(LEAF_RIM, 255)),          # 深青陶边
            (0.0, 0.0, lrx, lry, alpha(LEAF_BASE, 255)),                     # 薄荷叶肉
            (-lrx * 0.22, -lry * 0.30, lrx * 0.56, lry * 0.42, alpha(LEAF_TOP, 230)),  # 左上高光
            (0.0, -0.3, lrx * 0.58, 0.9, alpha(LEAF_RIM, 120)),              # 圆头短叶脉（不是尖三角）
        ])
        layer.alpha_composite(leaf)

    # ③ 莓果主体：深莓外轮廓椭圆 + 竖直渐变内芯（上亮下暗）
    draw = ImageDraw.Draw(layer)
    draw.ellipse(box_px((22.0, 28.0, 78.0, 86.0)), fill=alpha(FOOD_RIM, 255))
    body_mask = ellipse_mask((26.5, 32.5, 73.5, 81.5))
    layer.alpha_composite(gradient_through_mask(FOOD_TOP, FOOD_MID, FOOD_BASE, body_mask, y_top=32.5, y_bottom=81.5, mid_pos=0.42))

    # ④ 果体的软陶高光与暗部（裁剪在果体内）
    soft_ellipse(layer, (29.5, 35.5, 66.0, 56.0), (255, 255, 255), 72, 3.2, body_mask)       # 左上半透明柔光
    soft_ellipse(layer, (32.5, 38.5, 48.0, 46.0), (255, 255, 255), 170, 1.3, body_mask)      # 左上一条椭圆高光
    soft_ellipse(layer, (40.5, 38.7, 43.6, 42.5), (255, 255, 255), 235, 0.25, body_mask)     # 高光里的亮点
    soft_ellipse(layer, (36.0, 66.5, 80.0, 89.0), FOOD_RIM, 95, 4.0, body_mask)              # 右下的深莓暗部
    soft_ellipse(layer, (57.0, 61.0, 72.0, 75.0), FOOD_HILITE, 50, 3.0, body_mask)           # 右下一小片反光（软糖透光感）

    # ⑤ 小金色四角星（星屑亮点，r=7.8）：深金底星 + 亮金内星 + 奶油小亮点
    star_draw = ImageDraw.Draw(layer)
    star4(star_draw, 64.5, 49.5, 9.0, GOLD_DEEP, 255)
    star4(star_draw, 64.5, 49.0, 7.8, GOLD, 255)
    star4(star_draw, 64.0, 48.3, 4.6, GOLD_LIGHT, 255)
    draw = ImageDraw.Draw(layer)
    draw.ellipse(box_px((62.6, 46.0, 64.2, 47.6)), fill=(255, 255, 255, 235))
    # 果体外围的小星屑：左上奶油四角星、右上金小星、左侧金点与右下奶油点（都很小，只作氛围）
    add_cream_sparkle(layer, 19.0, 39.5, 3.2, 220, GOLD_LIGHT)
    star4(draw, 81.5, 35.0, 2.6, GOLD_LIGHT, 230)
    draw = ImageDraw.Draw(layer)
    draw.ellipse(box_px((14.5, 52.0, 18.0, 55.5)), fill=alpha(GOLD_LIGHT, 205))
    draw.ellipse(box_px((80.0, 66.0, 83.5, 69.5)), fill=alpha(CREAM, 200))
    return finish_cell(layer)


# ---------------------------------------------------------------------------
# 棋盘背景：亮 / 暗两套 640×640（2x 超采样后 LANCZOS 缩回）
# ---------------------------------------------------------------------------
def make_board(dark: bool) -> Image.Image:
    """生成一整张 20×20 棋盘背景（640×640 RGBA，不透明）。dark=False 是浅色主题，True 是深色主题。
    画法（在 1280×1280 画布上）：竖直底色渐变 → 逐格交替两种极接近的底色（方便数格子又不干扰蛇）
    → 细网格线 → 每格中心一个小圆点（星屑落点）→ 固定随机种子的低对比星屑（小圆点/四角星）
    → 左上与右下两团很淡的柔光。全部几何原创，固定种子保证每次重新生成结果一致。"""
    # 参数 dark 只决定选 BOARD_DARK 还是 BOARD_LIGHT 色板；返回值最后由 BOARD_FINAL（640）做 LANCZOS 缩小，alpha 通道全为 255。
    #   随机性只有一处：random.Random(20261227) 用于 74 次星屑撒点（i%3==0 画四角星、其余画小圆点）；种子是固定日期数字，保证每次生成逐像素一致。
    #   实现顺序：底色渐变/格子/网格/中心点直接画在主画布 img；星屑与两团柔光各画在透明 overlay 上再 alpha_composite（柔光是 26 层同心椭圆、每层 alpha 2.2，最后 GaussianBlur 10 化开）。
    pal = BOARD_DARK if dark else BOARD_LIGHT
    W = BOARD_CANVAS
    cell = W / BOARD_CELLS                               # 2x 画布上每格 64px
    # ① 底色：上浅下深的细微渐变（逐行画线，1280 行，很快）
    img = Image.new("RGBA", (W, W), alpha(pal["bg_bottom"], 255))
    d = ImageDraw.Draw(img)
    for yy in range(W):
        t = yy / (W - 1)
        d.line([(0, yy), (W, yy)], fill=alpha(mix(pal["bg_top"], pal["bg_bottom"], smoothstep(t)), 255))
    # ② 20×20 格：两种底色按 (x+y) 的奇偶交替，模拟极柔和的格纹
    for gy in range(BOARD_CELLS):
        for gx in range(BOARD_CELLS):
            col = pal["cell_a"] if (gx + gy) % 2 == 0 else pal["cell_b"]
            x0, y0 = round(gx * cell), round(gy * cell)
            x1, y1 = round((gx + 1) * cell), round((gy + 1) * cell)
            d.rectangle((x0, y0, x1 - 1, y1 - 1), fill=alpha(col, 255))
    # ③ 网格线：极细（2x 下的 2px，缩回 640 后约 1px），颜色只比底色略深/略亮，用来帮助“数格子”
    for i in range(BOARD_CELLS + 1):
        pos = round(i * cell)
        d.line([(pos, 0), (pos, W)], fill=alpha(pal["line"], 255), width=2)
        d.line([(0, pos), (W, pos)], fill=alpha(pal["line"], 255), width=2)
    # ④ 每格中心一个小圆点：像落在棋盘上的星屑；半径约为格宽 5%，很淡
    dot_r = cell * 0.055
    for gy in range(BOARD_CELLS):
        for gx in range(BOARD_CELLS):
            cx, cy = (gx + 0.5) * cell, (gy + 0.5) * cell
            d.ellipse((cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r), fill=alpha(pal["dot"], 255))
    # ⑤ 随机的低对比星屑：固定种子 20261227（站点图标的日期），每次生成都完全相同
    rng = random.Random(20261227)
    overlay = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    lo, hi = pal["star_alpha"]
    for i in range(74):
        cx = rng.uniform(cell * 0.35, W - cell * 0.35)
        cy = rng.uniform(cell * 0.35, W - cell * 0.35)
        col = pal["stars"][rng.randrange(len(pal["stars"]))]
        a = rng.randint(lo, hi)
        if i % 3 == 0:
            # 四角小星（只用一种很简单的 8 点多边形，尖角较长）：尺寸约 0.10–0.22 格
            rr = cell * rng.uniform(0.10, 0.22)
            pts = []
            for k in range(8):
                ang = -math.pi / 2 + k * math.pi / 4
                r2 = rr if k % 2 == 0 else rr * 0.3
                pts.append((cx + math.cos(ang) * r2, cy + math.sin(ang) * r2))
            od.polygon(pts, fill=alpha(col, a))
        else:
            rr = cell * rng.uniform(0.035, 0.085)
            od.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=alpha(col, a))
    img.alpha_composite(overlay)
    # ⑥ 两团低透明度柔光：由 26 层同心椭圆叠出径向过渡（层数多所以看不出色带），只画在 overlay 再合成
    for (cx, cy, base_r, col) in ((W * 0.20, W * 0.16, W * 0.52, pal["glow_a"]), (W * 0.84, W * 0.88, W * 0.50, pal["glow_b"])):
        glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        for i in range(26):
            rr = base_r * (1.0 - i / 26.0)
            gd.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=alpha(col, 2.2))
        glow = glow.filter(ImageFilter.GaussianBlur(10))
        img.alpha_composite(glow)
    return img.resize((BOARD_FINAL, BOARD_FINAL), Image.Resampling.LANCZOS)


# ---------------------------------------------------------------------------
# 保存与校验
# ---------------------------------------------------------------------------
def save_png(img: Image.Image, name: str, out_dir: Path) -> Path:
    """把一张 RGBA 图保存为 PNG（optimize=True 压缩，不改变像素）；返回写入的完整路径。"""
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / name
    img.save(target, "PNG", optimize=True)
    return target


# 分组与文件清单：--only 用分组名（boards/body/bends/tails/heads/food/joint）或文件名（可带/不带 .png）选择；
# 顺序与完整生成的写出顺序一致，便于核对。2026-12-29 第二阶段起支持只重画部分素材（如 heads,food），
# 避免为了重画 5 张而重写其它 13 张（即使像素没变也不动文件，git 里干净）。
SNAKE_GROUPS = {
    "boards": ("board_light.png", "board_dark.png"),
    "body": ("body_h.png", "body_v.png"),
    "bends": ("bend_ur.png", "bend_rd.png", "bend_dl.png", "bend_lu.png"),
    "tails": ("tail_right.png", "tail_down.png", "tail_left.png", "tail_up.png"),
    "heads": ("head_right.png", "head_down.png", "head_left.png", "head_up.png"),
    "food": ("food.png",),
    "joint": ("joint.png",),
}
SNAKE_ALL_NAMES = tuple(name for group in SNAKE_GROUPS.values() for name in group)


def resolve_only(only_spec: str) -> list[str]:
    """把 --only 的逗号分隔参数解析成按清单顺序排列的文件名列表。
    每项可以是分组名（heads/food/...）或文件名（head_right 或 head_right.png）；不认识的项直接 SystemExit，
    避免“参数打错却悄悄生成全部/什么都没生成”。返回的清单已去重、顺序固定。"""
    chosen = set()
    for raw in only_spec.split(","):
        token = raw.strip()
        if not token:
            continue
        if token in SNAKE_GROUPS:
            chosen.update(SNAKE_GROUPS[token])
            continue
        name = token if token.endswith(".png") else token + ".png"
        if name not in SNAKE_ALL_NAMES:
            raise SystemExit(f"--only 不认识 {token!r}；可用分组: {', '.join(SNAKE_GROUPS)}；或文件名如 head_right.png / food.png")
        chosen.add(name)
    if not chosen:
        raise SystemExit("--only 没有选中任何素材")
    return [name for name in SNAKE_ALL_NAMES if name in chosen]


def build_all(out_dir: Path = OUT_DIR, only: list[str] | None = None) -> list[Path]:
    """按固定清单生成正式素材，返回写入的文件路径列表（顺序与清单一致，方便核对）。
    only=None 生成全部 18 张（旧行为）；only 传文件名列表（通常来自 resolve_only）时只生成选中的文件，
    未选中的文件不读不写（2026-12-29 第二阶段只重画 4 蛇头 + 食物时用它，保证其它 13 张素材及其哈希不变）。
    清单顺序：2 张棋盘 → body_h / body_v → bend_ur / bend_rd / bend_dl / bend_lu → tail_right / tail_down / tail_left / tail_up
    → head_right / head_down / head_left / head_up → food → joint，共 18 张。旋转对应：body_v 是 body_h 顺时针 90°；
    bend_* 基准是“上+右（ur）”；tail_* / head_* 基准都是“朝右”，enumerate 的 turns=0/1/2/3 依次顺时针旋转 90° 得到 右→下→左→上。
    out_dir 会被每个 save_png 自动 mkdir -p；默认 OUT_DIR 就是仓库正式素材目录，覆盖前想清楚。"""
    selected = set(SNAKE_ALL_NAMES) if only is None else set(only)
    unknown = selected.difference(SNAKE_ALL_NAMES)
    if unknown:
        raise ValueError(f"未知素材名: {sorted(unknown)}")

    def want(*names: str) -> bool:
        """这组文件里只要有一个被选中就返回 True（让昂贵的绘制只做一次，再按名写出）。"""
        return any(name in selected for name in names)

    files: list[Path] = []
    # ① 棋盘两套（不透明 RGBA）：按需只画被选中的那张
    for dark, name in ((False, "board_light.png"), (True, "board_dark.png")):
        if name in selected:
            files.append(save_png(make_board(dark), name, out_dir))

    # ② 蛇身：水平直身画一份；顺时针 90° 得到竖直直身
    if want("body_h.png", "body_v.png"):
        body_h = make_body_h()
        if "body_h.png" in selected:
            files.append(save_png(body_h, "body_h.png", out_dir))
        if "body_v.png" in selected:
            files.append(save_png(rotated(body_h, 1), "body_v.png", out_dir))

    # ③ 转弯：基准「上+右」；顺时针 90° 依次是「右+下」「下+左」「左+上」
    bend_names = ("bend_ur.png", "bend_rd.png", "bend_dl.png", "bend_lu.png")
    if want(*bend_names):
        bend_ur = make_bend_ur()
        for turns, name in enumerate(bend_names):
            if name in selected:
                files.append(save_png(rotated(bend_ur, turns), name, out_dir))

    # ④ 尾巴：基准尾尖朝右；顺时针 90° 依次朝下、朝左、朝上
    tail_names = ("tail_right.png", "tail_down.png", "tail_left.png", "tail_up.png")
    if want(*tail_names):
        tail_right = make_tail_right()
        for turns, name in enumerate(tail_names):
            if name in selected:
                files.append(save_png(rotated(tail_right, turns), name, out_dir))

    # ⑤ 蛇头：基准朝右；顺时针 90° 依次朝下、朝左、朝上（四张都从同一张基准旋转，朝向严格一致）
    head_names = ("head_right.png", "head_down.png", "head_left.png", "head_up.png")
    if want(*head_names):
        head_right = make_head_right()
        for turns, name in enumerate(head_names):
            if name in selected:
                files.append(save_png(rotated(head_right, turns), name, out_dir))

    # ⑥ 食物只有一张，不随方向变化
    if "food.png" in selected:
        files.append(save_png(make_food(), "food.png", out_dir))
    # ⑦ 关节圆盖（2026-12-27 下午新增，第 18 张）：仅兼容占位；不改其他素材的生成方式
    if "joint.png" in selected:
        files.append(save_png(make_joint(), "joint.png", out_dir))
    return files


def validate_outputs(out_dir: Path, names: list[str] | None = None) -> None:
    """自检输出：文件齐全、RGBA 模式、尺寸正确、格子素材四角透明、棋盘不透明。不合格直接抛错，避免坏素材进仓库。
    names=None 检查全部 18 张；传文件名列表（--only 生成时传实际写出的清单）时只检查这些文件，方便写到仓库外的临时目录。"""
    # 这里用的是 assert，触发即抛 AssertionError 中断（python -O 会跳过 assert，请不要用 -O 运行本脚本）。
    #   检查对象分两组：
    #     · 两张棋盘（board_light / board_dark）：RGBA、640×640、alpha 极值必须恰好 (255, 255) 即整张不透明；
    #     · cell_names 里 16 张（4 头 + 2 直身 + 4 弯 + 4 尾 + 1 食物 + joint）：RGBA、160×160、四个角像素 alpha 为 0、整张 alpha 极值同时包含 0 与 255。
    #   为什么格子只查“四角透明 + alpha 同时含 0/255”：每张格子的外轮廓/尾珠/食物本来就有透明留白，不能用“中心必须不透明”来判断；
    #   四角全透明能挡住“把整块矩形底色或棋盘背景误烘焙进素材”的回归；alpha 同时含 0 与 255 能挡住空图与全透明图。
    #   局限：只抽样四角而不是全部留白区，也不做像素级对比；画面细节仍需 --preview 拼图肉眼确认。
    cell_names = ["head_up.png", "head_down.png", "head_left.png", "head_right.png", "body_h.png", "body_v.png",
                  "bend_ur.png", "bend_rd.png", "bend_dl.png", "bend_lu.png",
                  "tail_up.png", "tail_down.png", "tail_left.png", "tail_right.png", "food.png", "joint.png"]
    target = set(SNAKE_ALL_NAMES) if names is None else set(names)
    for name in ("board_light.png", "board_dark.png"):
        if name not in target:
            continue
        with Image.open(out_dir / name) as im:
            assert im.mode == "RGBA", f"{name} 必须是 RGBA，实际 {im.mode}"
            assert im.size == (BOARD_FINAL, BOARD_FINAL), f"{name} 尺寸应为 {BOARD_FINAL}，实际 {im.size}"
            assert im.getchannel("A").getextrema() == (255, 255), f"{name} 棋盘应整张不透明"
    for name in cell_names:
        if name not in target:
            continue
        with Image.open(out_dir / name) as im:
            assert im.mode == "RGBA", f"{name} 必须是 RGBA，实际 {im.mode}"
            assert im.size == (CELL_FINAL, CELL_FINAL), f"{name} 尺寸应为 {CELL_FINAL}，实际 {im.size}"
            a = im.getchannel("A")
            # 四个角（2×2 像素）必须完全透明：证明素材是透明底，不是带底色的整块图
            for x, y in ((0, 0), (CELL_FINAL - 1, 0), (0, CELL_FINAL - 1), (CELL_FINAL - 1, CELL_FINAL - 1)):
                assert a.getpixel((x, y)) == 0, f"{name} 的角 ({x},{y}) 不是透明的（alpha={a.getpixel((x, y))}）"
            # 中间区域必须有不透明像素（防止画出空白素材）；尾巴尾珠、食物的透明边距大，因此只要求存在不透明像素
            lo, hi = a.getextrema()
            assert hi == 255 and lo == 0, f"{name} 的 alpha 范围应包含 0 和 255，实际 {lo}..{hi}"


# ---------------------------------------------------------------------------
# 可选预览拼图（只写到仓库外，例如 _tmp；不进仓库、不被页面引用）
# ---------------------------------------------------------------------------
def build_preview(out_dir: Path, preview_path: Path) -> None:
    """把正式素材拼成一张检查图：上方左右两块棋盘（亮/暗）各摆一条示例蛇和食物；
    下方在亮/暗底带上各排一遍 16 张格子素材（每张 72px），用来肉眼检查高光、描边、接缝与透明度。
    预览图里的 “light / dark” 字样只出现在检查图，不会进入任何正式素材。"""
    # docstring 里“每张 72px”“16 张格子素材”与当前代码不符：底部素材条常量 tile=64（不是 72），
    #   names 列表是 15 项（不是 16：17 张素材去掉两张棋盘），每张 64px、间隔 gap=6；亮/暗底带各排两行（第一行 8 张、第二行 7 张，每行 8 张是排版上限）。
    #   其余布局：画布 1320×990、底色 (244,241,249,255)；上方亮/暗棋盘各缩到 480px、裁成 radius=26 的圆角，x=160 与 x=680、y=44；
    #   棋盘里按 sample_a / sample_b 的 20×20 格坐标摆示例蛇与食物，每格 = 480/20 = 24px；预览里的英文标签用 Pillow 默认位图字体绘制，只存在于检查图。
    #   开头第一件事是拒绝把预览写进仓库：preview_path == ROOT 或是 ROOT 的子路径就 SystemExit；父目录不存在会自动 mkdir。
    #   素材从 out_dir 里所有非 board_ 开头的 PNG 读取（名字去掉 .png 当键），目录里缺素材会在拼图时 KeyError；--preview 最好与完整生成一起用。
    preview_path = preview_path.resolve()
    if preview_path == ROOT or ROOT in preview_path.parents:
        raise SystemExit("预览图不能写进仓库（assets 素材会随站点发布）；请把 --preview 指到仓库外，例如 _tmp/ 下。")
    preview_path.parent.mkdir(parents=True, exist_ok=True)
    cell_assets = {p.name[:-4]: Image.open(p).convert("RGBA") for p in sorted(out_dir.glob("*.png")) if not p.name.startswith("board_")}
    names = ["head_right", "head_down", "head_left", "head_up", "body_h", "body_v",
             "bend_ur", "bend_rd", "bend_dl", "bend_lu", "tail_right", "tail_down", "tail_left", "tail_up", "food"]
    names.append("joint")   # 【2026-12-27 下午】第 18 张：关节圆盖；加入后素材条正好两行各 8 张

    canvas = Image.new("RGBA", (1320, 990), (244, 241, 249, 255))
    d = ImageDraw.Draw(canvas)

    def place_snake(board_img: Image.Image, board_size: int, items) -> None:
        """把一份示例蛇（角色名, x, y 列表）贴到已经缩到 board_size 的棋盘图上；每格 = board_size/20。"""
        step = board_size / BOARD_CELLS
        for role, gx, gy in items:
            tile = cell_assets[role].resize((round(step), round(step)), Image.Resampling.LANCZOS)
            board_img.alpha_composite(tile, (round(gx * step), round(gy * step)))

    sample_a = [
        ("food", 4, 3), ("food", 12, 6),
        ("tail_down", 6, 8), ("body_v", 6, 7), ("body_v", 6, 6), ("body_v", 6, 5), ("bend_rd", 6, 4),
        ("body_h", 7, 4), ("body_h", 8, 4), ("body_h", 9, 4), ("head_right", 10, 4),
    ]
    sample_b = [
        ("food", 9, 9),
        ("tail_up", 16, 9), ("body_v", 16, 10), ("bend_lu", 16, 11), ("body_h", 15, 11), ("body_h", 14, 11), ("head_left", 13, 11),
        ("tail_left", 11, 15), ("body_h", 12, 15), ("bend_ur", 13, 15), ("body_v", 13, 16), ("body_v", 13, 17), ("head_down", 13, 18),
    ]
    for i, (name, dark, sample) in enumerate((("board_light.png", False, sample_a), ("board_dark.png", True, sample_b))):
        board_size = 480
        board = Image.open(out_dir / name).convert("RGBA").resize((board_size, board_size), Image.Resampling.LANCZOS)
        # 棋盘在预览里也裁成圆角，接近网页上的真实观感
        mask = Image.new("L", (board_size, board_size), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, board_size - 1, board_size - 1), radius=26, fill=255)
        board.putalpha(mask)
        place_snake(board, board_size, sample)
        x, y = 160 + i * (board_size + 40), 44             # 两块棋盘并排居中：x=160 与 x=680
        canvas.alpha_composite(board, (x, y))
        d.text((x + 6, 18), f"{'dark' if dark else 'light'} board + sample snake (480px)", fill=(40, 30, 60, 255))

    # 底部素材条：亮底与暗底各一条，每张 64px（16 张一行放不下就折成两行，每行 8 张）
    tile = 64
    gap = 6
    for row, (bg, is_dark) in enumerate((((248, 245, 253, 255), False), ((28, 22, 48, 255), True))):
        y0 = 556 + row * 202
        d.rounded_rectangle((40, y0, 1280, y0 + 186), radius=22, fill=bg)
        x0 = 72
        for i, nm in enumerate(names):
            if i == 8:
                x0 = 72
                y = y0 + 98
            else:
                y = y0 + 14 if i < 8 else y0 + 98
            im = cell_assets[nm].resize((tile, tile), Image.Resampling.LANCZOS)
            canvas.alpha_composite(im, (x0, y))
            d.text((x0, y + tile + 2), nm, fill=(210, 200, 230, 255) if is_dark else (80, 66, 110, 255))
            x0 += tile + gap
        d.text((52, y0 + 4), "dark tiles on dark" if is_dark else "light tiles on light", fill=(60, 48, 86, 255))
    canvas.convert("RGB").save(preview_path, "PNG", optimize=True)


def main() -> None:
    """命令行入口：解析 --preview/--out/--only（均可选），生成素材、自检并打印清单与体积。"""
    # 步骤：① argparse 解析 --preview（默认 None；仓库外检查图路径）、--out（默认 OUT_DIR，会 resolve 成绝对路径）
    #   与 --only（默认 None = 全部 18 张；可用分组 heads/food/... 或文件名，逗号分隔）；
    #   ② build_all(out_dir, only) 只写选中的文件；③ validate_outputs(out_dir, only) 只断言选中的文件；
    #   ④ 统计总字节并逐张打印 名称/宽高/模式/体积；⑤ 只有给了 --preview 才调用 build_preview（需 out_dir 已齐 18 张）。
    #   注意：--preview 保护只针对预览图；--out 没有“必须在仓库外”的限制（它可以指向任意目录），不传 --out 时就是直接重写仓库正式素材。
    #   2026-12-29 第二阶段新增 --only：例如只重画 4 蛇头 + 食物用 `--only heads,food`，其余 13 张不读不写、哈希保持不变；
    #   不带 --only 时仍整批生成 18 张（旧行为，旋转得到的其它方向一起写出）。
    parser = argparse.ArgumentParser(description="生成 maomaowang.top 贪吃蛇「星屑软陶」原创素材（Pillow）")
    parser.add_argument("--preview", type=Path, default=None, help="可选：在仓库外另存一张预览拼图，例如 C:\\Users\\maomao\\dsh\\_tmp\\snake-preview.png")
    parser.add_argument("--out", type=Path, default=OUT_DIR, help="正式素材输出目录（默认仓库 assets/games/snake/，一般不需要改）")
    parser.add_argument("--only", type=str, default=None, help="可选：只生成指定分组/文件（逗号分隔），如 heads,food；可用分组 boards/body/bends/tails/heads/food/joint，默认全部 18 张")
    args = parser.parse_args()
    out_dir = args.out.resolve()
    only = resolve_only(args.only) if args.only else None
    files = build_all(out_dir, only=only)
    validate_outputs(out_dir, names=only)
    total = sum(p.stat().st_size for p in files)
    print(f"已生成 {len(files)} 张贪吃蛇素材 → {out_dir}（合计 {total / 1024:.1f} KB）")
    for p in files:
        with Image.open(p) as im:
            print(f"  {p.name:<18} {im.width}×{im.height} {im.mode:<4} {p.stat().st_size / 1024:6.1f} KB")
    if args.preview is not None:
        build_preview(out_dir, args.preview)
        print(f"预览拼图（仅检查用，勿提交）→ {args.preview}")


if __name__ == "__main__":
    main()
