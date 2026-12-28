# -*- coding: utf-8 -*-
"""maomaowang.top · 全站分享卡片（og:image）原创生成脚本。

这套卡片是什么
- 站点主要页面各有一张 1200×630 的 PNG 分享图，放在 assets/share/og-<key>.png；
  页面 <meta property="og:image"> 指向它，别人把链接发到聊天/社交平台时能看到统一封面。
- 风格延续站内「星屑软陶」设计系统：夜紫色渐变底、四角星屑、上浅下深的软陶圆角窗与深色陶土底沿；
  主视觉直接复用 assets/icons/ 的原创陶牌图标，或 assets/games/ 的原创游戏美术（贪吃蛇食物、大鱼玩家鱼），
  全部文件都在本仓库内由 Pillow 几何绘制而来，不使用 AI 生图、外网素材、emoji 或第三方字体文件。

版式（所有预设卡共用，内容各不相同）
- 左上：四角星站标 + 「毛毛的网站」品牌小字。
- 左侧：强调色胶囊（分类/副标签）→ 大号奶油白标题（自动缩字号，保证不越过文字区右界）→ 淡紫副标题（最多两行，超出截断）
  → 底部具体页面 URL 小字。
- 右侧：大号软陶圆角「展示窗」（带底部陶土沿与柔光），窗内放原创图标或游戏美术；
  窗边漂浮 1–3 枚小图标（饱和的卫星徽章）或游戏素材，背后有同心星轨细环和强调色柔光。
- 星屑：固定随机种子（由卡片 key 计算）散布四角星与小圆点，避开左侧文字区，所以每张布局稳定、可重复、互不遮挡。

如何运行（只依赖 Pillow；Python 3.9+）
    python scripts/generate_share_cards.py                      # 重新生成全部预设卡到 assets/share/
    python scripts/generate_share_cards.py --only snake,td     # 只重画指定 key（逗号分隔）
    python scripts/generate_share_cards.py --list              # 列出全部预设 key、标题与对应页面 URL
    python scripts/generate_share_cards.py --preview <目录>     # 输出到仓库外的预览目录，不写 assets/share/
    python scripts/generate_share_cards.py --only home --preview ../_tmp/share-preview

静态博客文章如何有各自的分享卡（供 build-blog.mjs 调用；当前仓库只有草稿，不会自动生成文章卡）
    python scripts/generate_share_cards.py --article <slug> --title "文章标题" --summary "文章摘要" [--cover blog/assets/xx.jpg]
    # 输出 assets/share/blog-<slug>.png（slug 只保留字母数字下划线连字符，其它字符的 slug 改用短哈希文件名）；
    # 右侧展示窗铺满文章封面（居中裁切），没有封面时用默认的原创图标；标题/摘要自动换行与截断，保证不溢出。

维护注意
- 预设卡的文字（标题/副标题/胶囊/页面 URL/用哪个图标与色板）都在下方 CARDS 表里，改文案只改表。
- 改了图片内容要按仓库惯例递增页面 og:image 的 ?v=、assets/share 在 sw.js 的预缓存条目与 CACHE_NAME；
  新增/删除卡片时同步更新 CARDS 表、页面 meta、sw.js 与 docs（见仓库 docs/ 与 README 的版本说明）。
- 脚本每次生成都会做文字边界自检（标题/副标题/URL 不得越过文字区右界、副标题底部不得压到 URL 行），
  失败直接抛错，避免把溢出的坏图提交进仓库。
- 输出编码：先试 RGB PNG（optimize=True），再试 128 色量化版（MEDIANCUT + Floyd–Steinberg 抖动），取字节更小者；
  量化后仍保持 1200×630 与文字清晰，单张目标 ≤ 约 130KB（2026-12-27 起实测 20 张从 4.9MB 压到约 1.6MB）。
"""
from __future__ import annotations

import argparse
import io
import math
import random
import re
import sys
import zlib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

# Windows 控制台默认可能是 GBK：尽量把中文输出切到 UTF-8，避免重定向/管道下 UnicodeEncodeError。
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:  # pragma: no cover - 个别环境不支持 reconfigure 时保持原样
    pass

# ---------------------------------------------------------------------------
# 一、路径与尺寸常量
# ---------------------------------------------------------------------------
# ROOT 是仓库根目录：本脚本位于 scripts/ 下。ICON_DIR / GAME_ART_DIR 只读复用站内原创美术；
# 默认输出只写 assets/share/（预览模式写 --preview 指定的仓库外目录）。
ROOT = Path(__file__).resolve().parent.parent
ICON_DIR = ROOT / "assets" / "icons"
GAME_ART_DIR = ROOT / "assets" / "games"
OUT_DIR = ROOT / "assets" / "share"
SITE = "https://maomaowang.top"

W, H = 1200, 630      # 成品尺寸（Open Graph 推荐的 1.91:1 大图）
SS = 2                # 超采样倍率：所有图形/文字先画在 2400×1260 画布，再 LANCZOS 缩到成品
BIG = (W * SS, H * SS)

# 文字区右界：标题/副标题/胶囊/URL 的右边缘不得超过这里，才能和右侧展示窗（左缘约 738）保持呼吸空间。
TEXT_X = 72           # 左侧文字统一左边界
TEXT_MAX_RIGHT = 704  # 文字区右界（逻辑像素）
TITLE_TOP = 220       # 标题块视觉顶部
TITLE_MAX_SIZE = 100  # 标题最大字号（4 个汉字左右时最舒展）
TITLE_MIN_SIZE = 62   # 单行标题最小字号；再长才改用两行版式
TITLE_MIN_SIZE_TWO_LINES = 56
SUB_SIZE = 29         # 副标题字号
SUB_LINE_H = 43       # 副标题行距
SUB_MAX_LINES = 2
SUB_MAX_BOTTOM = 538  # 副标题最后一行视觉底部的上限（URL 行顶部约 556）
URL_BASELINE = 580    # 底部页面 URL 的基线

# 展示窗（右侧大软陶窗）几何：中心、边长、圆角、底沿厚度
WIN_CX, WIN_CY = 930, 312
WIN_SIZE = 384
WIN_RADIUS = 104
WIN_RIM = 14
WIN_BOX = (WIN_CX - WIN_SIZE // 2, WIN_CY - WIN_SIZE // 2, WIN_CX + WIN_SIZE // 2, WIN_CY + WIN_SIZE // 2)

# ---------------------------------------------------------------------------
# 二、色板与基础色
# ---------------------------------------------------------------------------
# 软陶色板与 assets/icons 共用同一套语义：top 上亮面、base 主色、rim 深色陶土底沿、hi 高光/点缀。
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

CREAM = (255, 246, 231)       # 奶油白：主标题、主要文字
SUBTLE = (214, 202, 240)      # 淡紫：副标题、次要文字（深紫底上对比约 8:1）
MUTED_URL = (203, 190, 233)   # 底部 URL 文字
GOLD = (255, 213, 110)        # 站标金星/四角星主色
PINK = (255, 177, 211)
MINT = (155, 239, 217)
LILAC = (215, 195, 255)
SPARK_COLORS = [GOLD, CREAM, LILAC, PINK, MINT]

# 背景四角颜色（左上偏亮紫 → 右下最深夜紫）：150×79 小图双线性插值再放大，渐变平滑、无逐像素抖动。
BG_TL, BG_TR = (58, 42, 112), (41, 29, 84)
BG_BL, BG_BR = (34, 24, 68), (24, 17, 48)


def rgb(value: str):
    """把 #RRGGBB 字符串转成 (R, G, B) 整数三元组。颜色表里的色值都用这种写法，便于和 CSS token 对照。"""
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


# ---------------------------------------------------------------------------
# 三、字体：本机中文字体 + 多平台 fallback
# ---------------------------------------------------------------------------
# 只用系统已装字体来栅格化文字到 PNG（不随仓库分发字体文件，和站点页面一样依赖系统字体）。
# 依次尝试：Windows 微软雅黑粗体/常规（首选，与站点 Windows 观感一致）→ 等线/黑体 → macOS 苹方 → Linux Noto/文泉驿。
def _font_candidates(bold: bool):
    """返回 [(字体文件路径, ttc 序号), ...] 的候选列表：粗体与常规各一套，按平台常见位置排序。
    【2026-12-27 手机补充】Android 系统自带 /system/fonts/NotoSansCJK-Regular.ttc（TTC 合集，序号 2 是简体中文 SC），
    加入候选后手机上的 Termux/Python 也能直接生成；Android 只有常规字重，粗体档也退回复用它（同一字重观感）。"""
    win_fonts = Path(r"C:\Windows\Fonts")
    android_noto = (Path("/system/fonts/NotoSansCJK-Regular.ttc"), 2)
    if bold:
        return [
            (win_fonts / "msyhbd.ttc", 0), (win_fonts / "msyh.ttc", 0), (win_fonts / "simhei.ttf", 0),
            (win_fonts / "Dengb.ttf", 0), (win_fonts / "simsun.ttc", 0),
            (Path("/System/Library/Fonts/PingFang.ttc"), 0), (Path("/System/Library/Fonts/STHeiti Medium.ttc"), 0),
            (Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"), 0),
            (Path("/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc"), 0),
            (Path("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"), 0),
            (Path("/usr/share/fonts/wqy-zenhei/wqy-zenhei.ttc"), 0),
            android_noto,
        ]
    return [
        (win_fonts / "msyh.ttc", 0), (win_fonts / "Deng.ttf", 0), (win_fonts / "simhei.ttf", 0),
        (win_fonts / "simsun.ttc", 0),
        (Path("/System/Library/Fonts/PingFang.ttc"), 0), (Path("/System/Library/Fonts/STHeiti Light.ttc"), 0),
        (Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"), 0),
        (Path("/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc"), 0),
        (Path("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"), 0),
        (Path("/usr/share/fonts/wqy-zenhei/wqy-zenhei.ttc"), 0),
        android_noto,
    ]


_FONT_FILES: dict = {}
_FONT_CACHE: dict = {}


def _resolve_font_file(bold: bool):
    """找到第一个真实存在且能加载出中文字形的字体文件，返回 (路径, ttc 序号)；全部失败时给出中文报错。"""
    if bold in _FONT_FILES:
        return _FONT_FILES[bold]
    for path, index in _font_candidates(bold):
        try:
            if not path.exists():
                continue
            probe = ImageFont.truetype(str(path), 32, index=index)
            # 试渲染一个汉字，确认不是「缺字形」的方框字体（此时 getbbox 仍会有宽度，所以只排除加载异常）。
            probe.getbbox("毛毛")
            _FONT_FILES[bold] = (path, index)
            return _FONT_FILES[bold]
        except Exception:
            continue
    raise SystemExit(
        "找不到可用的中文字体：请先安装微软雅黑（Windows 自带）、苹方（macOS 自带）或 Noto Sans CJK / 文泉驿，"
        "再运行本脚本。脚本不会联网下载字体，也不会把字体文件写进仓库。"
    )


def font(size: int, bold: bool = False):
    """取指定逻辑字号的字体对象（内部按 SS 超采样放大）。size 是 1x 设计像素；结果按 (size,bold) 缓存。"""
    key = (size, bold)
    if key not in _FONT_CACHE:
        path, index = _resolve_font_file(bold)
        _FONT_CACHE[key] = ImageFont.truetype(str(path), size * SS, index=index)
    return _FONT_CACHE[key]


def text_width(text: str, fnt) -> float:
    """测量文字在 2x 画布上的像素宽度（float）；用于自适应字号、胶囊宽度与换行。"""
    return fnt.getlength(text)


# ---------------------------------------------------------------------------
# 四、卡片内容表：每张卡的文字、页面 URL、主视觉图标与配色
# ---------------------------------------------------------------------------
# 字段说明：
#   key        预设卡短名，也是 --only 的参数与输出文件名 og-<key>.png 的一部分
#   title      主标题（大号奶油白；过长会自动缩字号/换行）
#   subtitle   副标题（淡紫；最多两行，超出截断加 …）
#   eyebrow    标题上方的胶囊标签（分类/副标签）
#   url        对应页面的正式绝对地址（写进卡片底部，也用于报告的 meta 建议）
#   icon       展示窗里的原创图标 slug（assets/icons/<slug>.png，必须是已存在的 icon-*.png）
#   palette    展示窗/光晕/胶囊的软陶色板名（PALETTES 的键）
#   satellites 展示窗周围漂浮的小图标 slug 列表（最多 3 个：右上、右下、左下）
#   float_art  （可选）展示窗周围漂浮的游戏原创美术：[(相对 assets/games 的路径, 是否放右上)]
#   art       （可选）"fish" 表示展示窗里改放原创「大鱼吃小鱼」玩家鱼与气泡（而不是图标）
CARDS = [
    dict(key="home", title="毛毛的个人主页", subtitle="写前端、小游戏和工具的学生。摄影、音乐、游戏、硬件测试、太阳系 3D。",
         eyebrow="个人主页", url=SITE + "/", icon="icon-feature-home", palette="violet",
         satellites=["icon-feature-voice", "icon-feature-tower", "icon-feature-planet"]),
    dict(key="blog", title="毛毛的博客", subtitle="写代码、记想法，也写一点不想忘的感言。",
         eyebrow="博客", url=SITE + "/blog/", icon="icon-ui-folder", palette="violet", satellites=[]),
    dict(key="blog-post", title="博客文章", subtitle="代码笔记、折腾记录和不想忘的感言。",
         eyebrow="博客 · 文章", url=SITE + "/blog/post.html", icon="icon-media-clapper", palette="orchid", satellites=[]),
    dict(key="games", title="小游戏大厅", subtitle="塔防、2048、贪吃蛇、五子棋、象棋……浏览器打开就能玩。",
         eyebrow="小游戏", url=SITE + "/games.html", icon="icon-game-gamepad", palette="sky",
         satellites=["icon-game-snake", "icon-game-merge", "icon-feature-tower"]),
    dict(key="ranking", title="大家的成绩", subtitle="小游戏全站成绩榜——看看你的名字排在第几。",
         eyebrow="排行榜", url=SITE + "/games/ranking.html", icon="icon-rank-trophy", palette="amber",
         satellites=["icon-rank-medal-gold", "icon-rank-crown"]),
    dict(key="hardware", title="硬件测试大厅", subtitle="摄像头、麦克风、传感器、电池与网络，在浏览器里直接测，不用装 App。",
         eyebrow="硬件测试", url=SITE + "/hardware-lab/", icon="icon-hw-screen", palette="sky",
         satellites=["icon-feature-lab", "icon-hw-network", "icon-hw-audio"]),
    dict(key="tts", title="把文字念出来", subtitle="浏览器里的中文语音合成：调语速、换音色，还能下载 WAV。文字不会上传。",
         eyebrow="网页 TTS", url=SITE + "/tts-web/", icon="icon-feature-voice", palette="orchid", satellites=[]),
    dict(key="snake", title="贪吃蛇", subtitle="经典玩法换新装：吃果子，一口长一格。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/snake.html", icon="icon-game-snake", palette="mint",
         satellites=[], float_art=["snake/food.png"]),
    dict(key="fish", title="大鱼吃小鱼", subtitle="从小鱼开始，吞下比自己小的，躲开更大的。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/fish.html", icon="icon-game-fish", palette="grape",
         satellites=["icon-game-fish"], art="fish"),
    dict(key="2048", title="2048", subtitle="滑动方格子，把相同的数字合成更大的方块。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/2048.html", icon="icon-game-merge", palette="berry", satellites=[]),
    dict(key="gomoku", title="五子棋", subtitle="横竖斜连成五子——和电脑或朋友下一盘。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/gomoku.html", icon="icon-game-gomoku", palette="amber", satellites=[]),
    dict(key="tictactoe", title="井字棋", subtitle="三连获胜，但每人最多 3 颗——下第 4 颗时，最早的那颗会消失。",
         eyebrow="小游戏 · 消失版", url=SITE + "/games/tictactoe.html", icon="icon-game-tictactoe", palette="mint", satellites=[]),
    dict(key="go", title="围棋", subtitle="落子、提子、数地，在浏览器里下一局围棋。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/go/", icon="icon-game-go", palette="orchid", satellites=[]),
    dict(key="chess", title="国际象棋", subtitle="和引擎对弈，或与朋友同屏下一盘国际象棋。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/chess.html", icon="icon-game-chess", palette="violet", satellites=[]),
    dict(key="airplane", title="飞机棋", subtitle="经典飞行棋 · 2–4 人，掷骰子、走棋盘，先把小飞机送回终点。",
         eyebrow="小游戏 · 2–4 人", url=SITE + "/games/airplane.html", icon="icon-game-airplane", palette="sky", satellites=[]),
    dict(key="monopoly", title="大富翁", subtitle="经典地产经营 · 2–8 人，掷骰子、买地产、盖房子，看谁更会经营。",
         eyebrow="小游戏 · 2–8 人", url=SITE + "/games/monopoly.html", icon="icon-game-monopoly", palette="berry", satellites=[]),
    dict(key="junqi", title="军旗", subtitle="经典二人陆战棋 · 暗棋，排兵布阵、暗棋对碰，争夺对方军旗。",
         eyebrow="小游戏 · 双人暗棋", url=SITE + "/games/junqi.html", icon="icon-game-junqi", palette="mint", satellites=[]),
    dict(key="xiangqi", title="中国象棋", subtitle="经典中国象棋 · 红黑对弈，马走日、象走田，将军取胜。",
         eyebrow="小游戏 · 红黑对弈", url=SITE + "/games/xiangqi.html", icon="icon-game-xiangqi", palette="amber", satellites=[]),
    dict(key="guess", title="猜数字", subtitle="在一次次“大了、小了”里锁定那个数字。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/guess.html", icon="icon-game-guess", palette="sky", satellites=[]),
    dict(key="typing", title="打字测试", subtitle="测测手速与准确率，看看一分钟能敲多少字。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/typing.html", icon="icon-game-typing", palette="violet", satellites=[]),
    dict(key="td", title="共鸣之塔", subtitle="布塔、配招，迎战一波波敌人。",
         eyebrow="原创塔防 · 浏览器直接玩", url=SITE + "/maomao-td/source/game.html", icon="icon-feature-tower", palette="apricot", satellites=[]),
    dict(key="orbit", title="星轨 · 引力弹弓", subtitle="拖拽发射飞船，让星球的引力替你转弯。",
         eyebrow="小游戏 · 浏览器直接玩", url=SITE + "/games/orbit.html", icon="icon-ui-rocket", palette="grape",
         satellites=["icon-feature-planet"]),
    dict(key="solar", title="太阳系 3D", subtitle="行星公转自转、可缩放细看，还附科普资料。",
         eyebrow="科普模型", url=SITE + "/solar-system/", icon="icon-feature-planet", palette="sky", satellites=[]),
    dict(key="music", title="我的 dizzylab 收藏", subtitle="5 张已购专辑的官方链接与徽章。",
         eyebrow="音乐收藏", url=SITE + "/music.html", icon="icon-media-music", palette="mint",
         satellites=["icon-ui-heart"]),
    dict(key="photo", title="摄影作品", subtitle="毛毛的原创摄影集。",
         eyebrow="摄影", url=SITE + "/photo.html", icon="icon-media-camera", palette="orchid",
         satellites=["icon-ui-heart"]),
]
CARDS_BY_KEY = {c["key"]: c for c in CARDS}


# ---------------------------------------------------------------------------
# 五、绘图小工具（全部在 2x 超采样画布上按逻辑坐标绘制）
# ---------------------------------------------------------------------------
def new_layer():
    """新建一张与超采样画布同尺寸的全透明 RGBA 图层（半透明装饰先画在它上面再合成，才能得到真正的混合效果）。"""
    return Image.new("RGBA", BIG, (0, 0, 0, 0))


def make_background() -> Image.Image:
    """生成 1200×630（2x）夜紫渐变底：150×79 小图四角色双线性插值后 LANCZOS 放大，避免色带与逐像素开销。"""
    sw, sh = 150, 79
    small = Image.new("RGB", (sw, sh))
    px = small.load()
    for y in range(sh):
        ty = y / (sh - 1)
        for x in range(sw):
            tx = x / (sw - 1)
            top = [BG_TL[i] + (BG_TR[i] - BG_TL[i]) * tx for i in range(3)]
            bot = [BG_BL[i] + (BG_BR[i] - BG_BL[i]) * tx for i in range(3)]
            px[x, y] = tuple(int(round(top[i] + (bot[i] - top[i]) * ty)) for i in range(3))
    return small.resize(BIG, Image.Resampling.LANCZOS).convert("RGBA")


def add_glow(canvas: Image.Image, color, cx, cy, diameter, strength):
    """在画布 (cx,cy)（逻辑坐标）叠一团径向柔光：中心 color 最亮、向边缘按 gamma 2.4 平滑衰减到透明。

    参数：color=(R,G,B)；diameter 为光晕直径（逻辑像素）；strength=0..1 中心最大不透明度。
    返回 None（原地 alpha 混合到 canvas）。只创建光晕自身大小的透明小图（不是整幅画布），并用 256 项 LUT
    一次性完成衰减映射，避免大图上逐像素 Python 回调导致生成一张卡要几十秒。
    """
    d = max(2, int(round(diameter * SS)))
    grad = ImageOps.invert(Image.radial_gradient("L")).resize((d, d), Image.Resampling.BILINEAR)
    lut = [int(((v / 255.0) ** 2.4) * 255 * strength) for v in range(256)]
    blob = Image.new("RGBA", (d, d), tuple(color) + (0,))
    blob.putalpha(grad.point(lut))
    _paste_clipped(canvas, blob, int(round(cx * SS - d / 2)), int(round(cy * SS - d / 2)))


def _paste_clipped(dst: Image.Image, src: Image.Image, x: int, y: int):
    """把 RGBA 图 src 以 alpha 混合贴到 dst 的 (x,y)，允许 src 有一部分在画布外（自动裁剪）。"""
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(dst.width, x + src.width), min(dst.height, y + src.height)
    if x1 <= x0 or y1 <= y0:
        return
    crop = src.crop((x0 - x, y0 - y, x1 - x, y1 - y))
    dst.alpha_composite(crop, (x0, y0))


def blend(a, b, t):
    """两个 RGB 元组按 t 线性混合（t=0 得 a，t=1 得 b）。"""
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def draw_sparkle(draw, cx, cy, r, color, alpha=255):
    """在 overlay 的画笔上画一颗四角星（站点星标形状：四个尖角 + 内凹腰）。

    参数：cx,cy 为中心（逻辑坐标）；r 为外接半径；color=(R,G,B)；alpha=0..255。
    四角星由 8 个顶点组成（上、右上内凹、右、右下内凹、下……），内凹半径取 0.24r，尖角更细长。
    """
    i = 0.24 * r
    pts = [(0, -r), (i, -i), (r, 0), (i, i), (0, r), (-i, i), (-r, 0), (-i, -i)]
    draw.polygon([((cx + px) * SS, (cy + py) * SS) for px, py in pts], fill=tuple(color) + (alpha,))


def draw_soft_disc(dst: Image.Image, cx, cy, rx, ry, color, alpha, blur=0, clip_box=None):
    """在 RGBA 图上画一个半透明椭圆（可高斯模糊）。参数为逻辑坐标；blur 为模糊半径（逻辑像素）。

    只创建“椭圆 + 模糊余量”大小的局部小图再混合到 dst（大画布整幅高斯模糊非常慢，这里刻意避免）。
    clip_box 可选 (x0,y0,x1,y1,radius)：把柔光裁剪在圆角矩形内（如展示窗的内部高光），不会溢出色板。
    """
    pad = blur + 2
    lw = max(2, int(math.ceil((rx + pad) * 2 * SS)))
    lh = max(2, int(math.ceil((ry + pad) * 2 * SS)))
    stamp = Image.new("RGBA", (lw, lh), (0, 0, 0, 0))
    ImageDraw.Draw(stamp).ellipse(
        ((rx + pad - rx) * SS, (ry + pad - ry) * SS, (rx + pad + rx) * SS, (ry + pad + ry) * SS),
        fill=tuple(color) + (alpha,))
    if blur:
        stamp = stamp.filter(ImageFilter.GaussianBlur(blur * SS))
    left, top = int(round((cx - rx - pad) * SS)), int(round((cy - ry - pad) * SS))
    if clip_box is not None:
        x0, y0, x1, y1, rad = clip_box
        local = Image.new("L", (lw, lh), 0)
        ImageDraw.Draw(local).rounded_rectangle(
            (int(round(x0 * SS - left)), int(round(y0 * SS - top)), int(round(x1 * SS - left)),
             int(round(y1 * SS - top))), radius=int(round(rad * SS)), fill=255)
        stamp.putalpha(Image.composite(stamp.getchannel("A"), Image.new("L", (lw, lh), 0), local))
    _paste_clipped(dst, stamp, left, top)


def rounded_mask(box, radius):
    """生成与整幅 2x 画布同尺寸的 L 蒙版：box（逻辑坐标）内的圆角矩形为白 255，其余为黑 0。"""
    mask = Image.new("L", BIG, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        tuple(int(round(v * SS)) for v in box), radius=int(round(radius * SS)), fill=255
    )
    return mask


def draw_soft_window(canvas: Image.Image, palette: dict, box=WIN_BOX, radius=WIN_RADIUS, rim=WIN_RIM,
                     top=None, base=None, hi=None):
    """画右侧的大软陶展示窗：下方柔和投影 + 深色陶土底沿 + 上浅下深渐变面 + 顶部柔光。

    参数：canvas 为 2x RGBA 画布（原地修改）；palette 是 PALETTES 的一项；box 逻辑坐标 (x0,y0,x1,y1)；
    radius 圆角；rim 底沿厚度；top/base/hi 可覆盖渐变色（默认取色板）。返回 None（副作用：改 canvas）。
    层次顺序很重要：投影在最底 → 深色底沿 → 渐变主体 → 内部柔光，缩到成品后才像一块有厚度的软陶牌。
    """
    top = top or rgb(palette["top"])
    base = base or rgb(palette["base"])
    hi = hi or rgb(palette["hi"])
    rim_col = rgb(palette["rim"])
    x0, y0, x1, y1 = box
    cx = (x0 + x1) / 2

    # 1) 落在“地面”上的柔和椭圆投影（在窗口正下方略偏宽）
    draw_soft_disc(canvas, cx, y1 + rim + 4, (x1 - x0) * 0.40, 22, (8, 5, 18), 150, blur=16)

    # 2) 深色陶土底沿：比主体下移 rim 像素，露出底部厚边
    dr = ImageDraw.Draw(canvas)
    b_rim = tuple(int(round(v * SS)) for v in (x0, y0 + rim, x1, y1 + rim))
    dr.rounded_rectangle(b_rim, radius=int(round(radius * SS)), fill=rim_col + (255,))

    # 3) 主体：垂直渐变（top→base→略压暗的 base）裁成圆角矩形贴上去
    bw, bh = int(round((x1 - x0) * SS)), int(round((y1 - y0) * SS))
    grad = Image.new("RGB", (1, 256))
    for i in range(256):
        t = i / 255.0
        if t < 0.62:
            col = blend(top, base, t / 0.62)
        else:
            col = blend(base, blend(base, rim_col, 0.28), (t - 0.62) / 0.38)
        grad.putpixel((0, i), col)
    grad = grad.resize((bw, bh), Image.Resampling.BILINEAR).convert("RGBA")
    rpx = int(round(radius * SS))
    mask_small = Image.new("L", (bw, bh), 0)
    ImageDraw.Draw(mask_small).rounded_rectangle((0, 0, bw - 1, bh - 1), radius=rpx, fill=255)
    canvas.paste(grad, (int(round(x0 * SS)), int(round(y0 * SS))), mask_small)

    # 4) 顶部/左上柔光与底部内侧压暗：用 clip_box 限制在窗口圆角内，避免溢出色板
    clip = (x0, y0, x1, y1, radius)
    draw_soft_disc(canvas, cx - 26, y0 + 52, 150, 46, (255, 255, 255), 40, blur=22, clip_box=clip)
    draw_soft_disc(canvas, x0 + 44, y0 + 96, 34, 70, tuple(hi), 46, blur=22, clip_box=clip)
    draw_soft_disc(canvas, cx + 10, y1 - 8, 150, 36, tuple(rim_col), 80, blur=20, clip_box=clip)

    # 5) 上边缘一条细亮线（取窗口蒙版上沿的内侧描边），给软陶牌一点釉面高光
    full_mask = rounded_mask(box, radius)
    edge = new_layer()
    ImageDraw.Draw(edge).rounded_rectangle(
        (int(round((x0 + 7) * SS)), int(round((y0 + 6) * SS)), int(round((x1 - 7) * SS)), int(round((y1 - 7) * SS))),
        radius=int(round((radius - 7) * SS)), outline=tuple(hi) + (86,), width=int(round(2.2 * SS)))
    edge.putalpha(Image.composite(edge.getchannel("A"), Image.new("L", BIG, 0), full_mask))
    canvas.alpha_composite(edge)


def load_icon(slug: str, size_px: int) -> Image.Image:
    """读取 assets/icons/<slug>.png 并 LANCZOS 缩放到 size_px（2x 画布像素）的 RGBA 图；文件缺失时抛中文错误。"""
    path = ICON_DIR / (slug + ".png")
    if not path.exists():
        raise SystemExit("缺少原创图标：%s（应为 assets/icons/ 下已存在的 icon-*.png）" % path)
    return Image.open(path).convert("RGBA").resize((size_px, size_px), Image.Resampling.LANCZOS)


def place_image(canvas: Image.Image, img: Image.Image, cx, cy, rotate=0.0, shadow=True):
    """把一张 RGBA 图以中心 (cx,cy)（逻辑坐标）贴到画布上；可选旋转角度（顺时针为正，度）与柔和落影。"""
    if rotate:
        img = img.rotate(-rotate, resample=Image.Resampling.BICUBIC, expand=True)
    w, h = img.size
    x = int(round(cx * SS - w / 2))
    y = int(round(cy * SS - h / 2))
    if shadow:
        draw_soft_disc(canvas, cx, cy + (h / SS) * 0.42, (w / SS) * 0.34, (h / SS) * 0.12, (8, 5, 18), 120, blur=8)
    _paste_clipped(canvas, img, x, y)


def wrap_tokens(text: str, fnt, max_w: float):
    """按宽度把文字切成多行（返回行列表，不截断）。中文逐字可断；英文/数字/URL 等连续串尽量整段不拆开。"""
    tokens = re.findall(r"[A-Za-z0-9][A-Za-z0-9._:/?=&%#+\-]*|\s+|.", text)
    lines, cur = [], ""
    for tok in tokens:
        if tok == "":
            continue
        trial = cur + tok
        if cur and text_width(trial, fnt) > max_w:
            lines.append(cur.rstrip())
            cur = tok.lstrip() if tok.isspace() else tok
            # 单个 token 比整行还宽（超长英文串）：退化为逐字符切
            while cur and text_width(cur, fnt) > max_w:
                cut = len(cur) - 1
                while cut > 1 and text_width(cur[:cut], fnt) > max_w:
                    cut -= 1
                lines.append(cur[:cut])
                cur = cur[cut:]
        else:
            cur = trial
    if cur.strip():
        lines.append(cur.rstrip())
    return lines or [""]


def ellipsize(line: str, fnt, max_w: float) -> str:
    """把一行文字截到 max_w 以内，并在末尾补「…」（若能放下）；用于副标题第二行与标题兜底。"""
    if text_width(line, fnt) <= max_w:
        return line
    ell = fnt.getlength("…")
    out = line
    while out and text_width(out, fnt) + ell > max_w:
        out = out[:-1]
    return out.rstrip("，。、；：,.;: ") + "…"


def fit_title(title: str, max_w: float):
    """为标题找到既大又不溢出文字区的最优版式：返回 (字体, 行列表, 字号, 行高)。

    规则：先尝试单行，字号从 TITLE_MAX_SIZE 逐级减到 TITLE_MIN_SIZE；仍放不下才改用两行（字号从 84 减到 56，
    第二行放不下就截断补 …）。这样短标题尽量大，长标题（如静态博客文章标题）也绝不越界。
    """
    for size in range(TITLE_MAX_SIZE, TITLE_MIN_SIZE - 1, -1):
        f = font(size, bold=True)
        if text_width(title, f) <= max_w:
            return f, [title], size, int(round(size * 1.16))
    for size in range(84, TITLE_MIN_SIZE_TWO_LINES - 1, -1):
        f = font(size, bold=True)
        lines = wrap_tokens(title, f, max_w)
        if len(lines) <= 2:
            return f, lines, size, int(round(size * 1.16))
    f = font(TITLE_MIN_SIZE_TWO_LINES, bold=True)
    lines = wrap_tokens(title, f, max_w)[:2]
    lines[-1] = ellipsize(lines[-1], f, max_w)
    return f, lines, TITLE_MIN_SIZE_TWO_LINES, int(round(TITLE_MIN_SIZE_TWO_LINES * 1.16))


def fit_subtitle(sub: str, max_w: float):
    """副标题固定字号、最多两行：返回 (字体, 行列表)；第二行放不下时截断补 …。空串返回空列表。"""
    if not sub:
        return font(SUB_SIZE), []
    f = font(SUB_SIZE)
    lines = wrap_tokens(sub, f, max_w)
    if len(lines) > SUB_MAX_LINES:
        lines = lines[:SUB_MAX_LINES]
        lines[-1] = ellipsize(lines[-1], f, max_w)
    return f, lines


def short_url(url: str) -> str:
    """卡片底部显示的短 URL：去掉 https:// 与末尾斜杠（根路径除外）。仅用于显示，不用于 meta 的绝对地址。"""
    out = re.sub(r"^https?://", "", url)
    if out.endswith("/") and out.count("/") > 1:
        out = out[:-1]
    return out


def draw_text_tracked(draw, x, y, text, fnt, fill, bold_tracking=0):
    """按基线左对齐画一行文字（逻辑坐标 x,y；2x 画布内部换算）。返回文字的 ink 边界（逻辑坐标 (l,t,r,b)）。"""
    draw.text((x * SS, y * SS), text, font=fnt, fill=fill + (255,) if len(fill) == 3 else fill, anchor="ls")
    bb = draw.textbbox((x * SS, y * SS), text, font=fnt, anchor="ls")
    return (bb[0] / SS, bb[1] / SS, bb[2] / SS, bb[3] / SS)


# ---------------------------------------------------------------------------
# 六、渲染一张卡片
# ---------------------------------------------------------------------------
def render_card(spec: dict, cover_path: Path | None = None) -> tuple:
    """渲染一张分享卡：返回 (PIL.Image RGB 1200×630, 指标 dict)。

    spec 字段见 CARDS 注释；cover_path 非空时（静态文章卡）右侧展示窗改铺封面图（居中裁成方形）。
    步骤：背景 → 光晕/星轨/星屑 → 品牌 → 胶囊 → 标题/副标题/URL（同时自检边界）→ 展示窗与图标/封面
    → 漂浮的卫星图标/游戏美术 → 缩小到成品尺寸。任何文字越界都会抛 RuntimeError，避免生成坏图。
    """
    key = spec["key"]
    palette = PALETTES[spec["palette"]]
    accent_top, accent_base, accent_hi = rgb(palette["top"]), rgb(palette["base"]), rgb(palette["hi"])
    canvas = make_background()

    # ---- 1) 背景光晕：左上淡紫 + 右侧强调色主光晕 + 右下强调色弱光晕 ----
    add_glow(canvas, (139, 122, 255), 110, 20, 820, 0.34)
    add_glow(canvas, accent_top, WIN_CX, WIN_CY, 940, 0.50)
    add_glow(canvas, accent_hi, 1210, 640, 620, 0.16)
    add_glow(canvas, PINK, 1080, 40, 420, 0.10)

    # ---- 2) 星轨细环与右下大圆弧（强调色的淡层，托在展示窗后面）----
    ring = new_layer()
    rd = ImageDraw.Draw(ring)
    for radius, alpha in ((250, 46), (332, 34), (428, 26)):
        rd.ellipse(((WIN_CX - radius) * SS, (WIN_CY - radius) * SS, (WIN_CX + radius) * SS, (WIN_CY + radius) * SS),
                   outline=(accent_hi) + (alpha,), width=int(round(1.6 * SS)))
    canvas.alpha_composite(ring)
    add_glow(canvas, accent_base, 1180, 640, 560, 0.30)

    # ---- 3) 星屑：固定种子，四角星避开左侧文字区，小圆点自由散布（会被后画文字覆盖）----
    rng = random.Random(20261227 + zlib.crc32(key.encode("utf-8")))
    stars = new_layer()
    sd = ImageDraw.Draw(stars)
    placed_stars = 0
    for _ in range(60):
        if placed_stars >= 9:
            break
        x, y = rng.uniform(30, W - 30), rng.uniform(26, H - 26)
        if 30 < x < 722 and 118 < y < 606:  # 文字区（含一点余量）：不放四角星
            continue
        if ((x - WIN_CX) ** 2 + (y - WIN_CY) ** 2) ** 0.5 < 196:  # 展示窗内部：会被盖住，不浪费
            continue
        r = rng.choice([7, 8, 9, 10, 12, 14, 16, 18])
        col = rng.choice(SPARK_COLORS)
        draw_sparkle(sd, x, y, r, col, rng.randint(150, 235))
        placed_stars += 1
    for _ in range(46):
        x, y = rng.uniform(16, W - 16), rng.uniform(14, H - 14)
        r = rng.uniform(1.1, 2.7)
        col = rng.choice([LILAC, CREAM, PINK, MINT, GOLD])
        a = rng.randint(55, 140)
        sd.ellipse(((x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS), fill=tuple(col) + (a,))
    canvas.alpha_composite(stars)

    # ---- 4) 左上品牌行：金星站标 + 「毛毛的网站」 ----
    text_draw = ImageDraw.Draw(canvas)
    brand_layer = new_layer()
    draw_sparkle(ImageDraw.Draw(brand_layer), 90, 86, 15, GOLD, 255)
    canvas.alpha_composite(brand_layer)
    draw_text_tracked(text_draw, 118, 96, "毛毛的网站", font(27, bold=True), CREAM)
    # 品牌右侧的分隔线与域名小字
    sep = new_layer()
    ImageDraw.Draw(sep).rounded_rectangle((278 * SS, 76 * SS, 280 * SS, 96 * SS), radius=1 * SS, fill=(215, 195, 255, 90))
    canvas.alpha_composite(sep)
    draw_text_tracked(text_draw, 294, 95, "maomaowang.top", font(21), (203, 190, 233))

    # ---- 5) 胶囊标签 ----
    eye = spec["eyebrow"]
    eye_font = font(24, bold=True)
    eye_w = text_width(eye, eye_font) / SS
    pill_x, pill_y, pill_h = TEXT_X, 140, 46
    star_w = 18
    pill_w = 18 + star_w + 10 + eye_w + 22
    pill = new_layer()
    pd = ImageDraw.Draw(pill)
    pd.rounded_rectangle((pill_x * SS, pill_y * SS, (pill_x + pill_w) * SS, (pill_y + pill_h) * SS),
                         radius=(pill_h / 2) * SS, fill=(255, 255, 255, 22), outline=tuple(accent_hi) + (150,),
                         width=int(round(1.6 * SS)))
    draw_sparkle(pd, pill_x + 18 + star_w / 2, pill_y + pill_h / 2, 8.5, accent_hi, 255)
    canvas.alpha_composite(pill)
    draw_text_tracked(text_draw, pill_x + 18 + star_w + 10, pill_y + 32, eye, eye_font, blend(accent_hi, CREAM, 0.25))

    # ---- 6) 标题、副标题（自动字号/换行）与边界自检 ----
    # 注意单位：字体用 2x 字号创建，getlength 返回 2x 画布像素，所以这里的最大宽度也要乘 SS。
    max_text_w = (TEXT_MAX_RIGHT - TEXT_X) * SS
    title_font, title_lines, title_size, title_lh = fit_title(spec["title"], max_text_w)
    title_top = TITLE_TOP
    first_base = title_top + round(title_size * 0.90)
    metrics = {"key": key, "titleSize": title_size, "titleLines": len(title_lines), "subLines": 0,
               "textRight": 0.0, "subBottom": 0.0}
    for idx, line in enumerate(title_lines):
        bb = draw_text_tracked(text_draw, TEXT_X - 2, first_base + idx * title_lh, line, title_font, CREAM)
        metrics["textRight"] = max(metrics["textRight"], bb[2])
    # 标题最后一行视觉底部：基线 + 字号 * 0.16（汉字下沿的余量）
    title_bottom = first_base + (len(title_lines) - 1) * title_lh + round(title_size * 0.16)

    sub_font, sub_lines = fit_subtitle(spec.get("subtitle", ""), max_text_w)
    metrics["subLines"] = len(sub_lines)
    sub_first_base = title_bottom + 34 + round(SUB_SIZE * 0.90)
    last_sub_bottom = 0.0
    for idx, line in enumerate(sub_lines):
        bb = draw_text_tracked(text_draw, TEXT_X, sub_first_base + idx * SUB_LINE_H, line, sub_font, SUBTLE)
        metrics["textRight"] = max(metrics["textRight"], bb[2])
        last_sub_bottom = max(last_sub_bottom, bb[3])
    metrics["subBottom"] = round(last_sub_bottom, 1)

    # ---- 7) 底部页面 URL 行：小四角星 + 短地址 ----
    url_font = font(22)
    url_text = short_url(spec["url"])
    url_layer = new_layer()
    draw_sparkle(ImageDraw.Draw(url_layer), TEXT_X + 8, URL_BASELINE - 8, 7.5, accent_hi, 235)
    canvas.alpha_composite(url_layer)
    bb = draw_text_tracked(text_draw, TEXT_X + 26, URL_BASELINE, url_text, url_font, MUTED_URL)
    metrics["textRight"] = max(metrics["textRight"], bb[2])

    # 文字边界自检：右界不越过 TEXT_MAX_RIGHT 留 2px 容差；副标题底部不压到 URL 行（顶部约 560）
    if metrics["textRight"] > TEXT_MAX_RIGHT + 2:
        raise RuntimeError("卡片 %s 文字越界：右边缘 %.1f > %d（标题 %dpx / %d 行；副标题 %d 行）"
                           % (key, metrics["textRight"], TEXT_MAX_RIGHT, title_size, len(title_lines), len(sub_lines)))
    if last_sub_bottom > SUB_MAX_BOTTOM:
        raise RuntimeError("卡片 %s 副标题底部 %.1f 超过上限 %d，会压到底部 URL 行" % (key, last_sub_bottom, SUB_MAX_BOTTOM))

    # ---- 8) 展示窗 + 主视觉（原创图标 / 原创游戏美术 / 文章封面）----
    is_fish = spec.get("art") == "fish"
    if is_fish:
        # 大鱼吃小鱼：展示窗换成水下蓝紫渐变，窗内放玩家鱼与气泡（素材 320px，放大到 2x 后仍清晰）
        draw_soft_window(canvas, palette, top=blend(accent_top, (120, 200, 240), 0.30),
                         base=blend(accent_base, (40, 110, 170), 0.42), hi=accent_hi)
    else:
        draw_soft_window(canvas, palette)

    if cover_path is not None:
        # 静态文章封面：居中裁成正方形铺满展示窗（圆角蒙版由原图 + 圆角 alpha 合成）
        try:
            cover = Image.open(cover_path).convert("RGB")
            side = min(cover.size)
            left, top = (cover.width - side) // 2, (cover.height - side) // 2
            cover = cover.crop((left, top, left + side, top + side)).resize(
                (WIN_SIZE * SS, WIN_SIZE * SS), Image.Resampling.LANCZOS).convert("RGBA")
            mask = Image.new("L", (WIN_SIZE * SS, WIN_SIZE * SS), 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, WIN_SIZE * SS - 1, WIN_SIZE * SS - 1),
                                                   radius=WIN_RADIUS * SS, fill=255)
            cover.putalpha(mask)
            canvas.alpha_composite(cover, (WIN_BOX[0] * SS, WIN_BOX[1] * SS))
            # 封面上叠一层很淡的紫色渐变罩与顶部高光，和整体紫夜风格融合
            draw_soft_disc(canvas, WIN_CX, WIN_BOX[3] - 10, 190, 60, accent_base, 54, blur=26,
                           clip_box=(WIN_BOX[0], WIN_BOX[1], WIN_BOX[2], WIN_BOX[3], WIN_RADIUS))
        except Exception as exc:  # 封面读不出来时不让整批构建失败：退回默认图标
            print("  ! 封面读取失败，改用默认图标：%s（%s）" % (cover_path, exc), file=sys.stderr)
            cover_path = None
    if cover_path is None:
        if is_fish:
            # 玩家鱼：320px 原图 → 逻辑 292px（2x 目标 584px）
            fish = Image.open(GAME_ART_DIR / "fish" / "fish_player.png").convert("RGBA").resize(
                (292 * SS, 292 * SS), Image.Resampling.LANCZOS)
            canvas.alpha_composite(fish, (WIN_CX * SS - 146 * SS, WIN_CY * SS - 146 * SS - 4 * SS))
            # 气泡：窗内三颗递增的半透明圆环，呼应游戏的水下场景
            bub = new_layer()
            bd = ImageDraw.Draw(bub)
            for bx, by, br in ((WIN_BOX[0] + 74, WIN_BOX[1] + 92, 11), (WIN_BOX[0] + 104, WIN_BOX[1] + 62, 6),
                               (WIN_BOX[2] - 70, WIN_BOX[1] + 250, 8)):
                bd.ellipse(((bx - br) * SS, (by - br) * SS, (bx + br) * SS, (by + br) * SS),
                           outline=(255, 255, 255, 120), width=int(round(1.8 * SS)))
                bd.ellipse(((bx - br * 0.45) * SS, (by - br * 0.55) * SS, (bx - br * 0.05) * SS, (by - br * 0.15) * SS),
                           fill=(255, 255, 255, 110))
            canvas.alpha_composite(bub)
        else:
            icon = load_icon(spec["icon"], 284 * SS)
            # 图标自带的软陶底与展示窗同色系：居中放上去像图案直接浮在软陶窗里
            canvas.alpha_composite(icon, (WIN_CX * SS - 142 * SS, WIN_CY * SS - 142 * SS))

    # 展示窗右下角贴一枚小高光四角星，增加“釉面反光”的层次
    gloss = new_layer()
    draw_sparkle(ImageDraw.Draw(gloss), WIN_BOX[2] - 46, WIN_BOX[3] - 44, 13, accent_hi, 170)
    canvas.alpha_composite(gloss)

    # ---- 9) 漂浮的卫星图标（右上 / 右下 / 左下）与游戏美术 ----
    sat_slots = [(1102, 102, 78, 10.0), (1114, 548, 66, -8.0), (722, 552, 60, 7.0)]
    for idx, slug in enumerate(spec.get("satellites", [])[:3]):
        cx, cy, size, rot = sat_slots[idx]
        place_image(canvas, load_icon(slug, size * SS), cx, cy, rotate=rot)
    for idx, rel in enumerate(spec.get("float_art", [])[:2]):
        cx, cy, size, rot = [(1114, 96, 104, 12.0), (722, 552, 74, -10.0)][idx]
        art_path = GAME_ART_DIR / rel
        if art_path.exists():
            art = Image.open(art_path).convert("RGBA").resize((size * SS, size * SS), Image.Resampling.LANCZOS)
            place_image(canvas, art, cx, cy, rotate=rot)

    # ---- 10) 缩小到成品尺寸并转 RGB ----
    out = canvas.resize((W, H), Image.Resampling.LANCZOS).convert("RGB")
    return out, metrics


def save_card(img: Image.Image, path: Path) -> int:
    """把成品卡写到 path（PNG，自动建目录）。先试 RGB optimize，再试 128 色量化版，取更小者。

    返回：最终写入的字节数。副作用：写文件。量化只为压体积（1200×630 与版式不变）；若量化后反而更大则保留 RGB 版。
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    raw = buf.getvalue()
    idx = img.convert("RGB").quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    buf_q = io.BytesIO()
    idx.save(buf_q, format="PNG", optimize=True)
    if len(buf_q.getvalue()) < len(raw):
        raw = buf_q.getvalue()
    path.write_bytes(raw)
    return len(raw)


# ---------------------------------------------------------------------------
# 七、静态博客文章卡：--article 模式
# ---------------------------------------------------------------------------
def safe_slug(slug: str) -> str:
    """把文章 slug 变成安全的文件名片段：只保留字母数字下划线连字符；若含中文等字符则改用 8 位 CRC 短哈希。

    这样 build-blog.mjs 可以直接用返回值拼 assets/share/blog-<片段>.png，不会出现路径分隔符或 URL 编码问题。
    """
    cleaned = re.sub(r"[^A-Za-z0-9_-]+", "-", slug.strip()).strip("-").lower()
    if cleaned and re.fullmatch(r"[a-z0-9_-]+", cleaned):
        return cleaned[:60]
    return "x" + format(zlib.crc32(slug.encode("utf-8")) & 0xFFFFFFFF, "08x")


def article_spec(slug: str, title: str, summary: str, url: str | None = None) -> dict:
    """根据文章 slug/标题/摘要拼出一张文章卡的 spec（右侧展示窗用默认原创图标，封面由 render_card 单独处理）。"""
    from urllib.parse import quote
    return dict(key="blog-" + safe_slug(slug), title=title, subtitle=summary,
                eyebrow="毛毛的博客 · 文章", url=url or (SITE + "/blog/" + quote(slug) + "/"),
                icon="icon-media-clapper", palette="orchid", satellites=[])


# ---------------------------------------------------------------------------
# 八、命令行入口
# ---------------------------------------------------------------------------
def build_parser():
    """构造 argparse 解析器：--only / --preview / --list / --article 及其配套参数。"""
    p = argparse.ArgumentParser(
        description="生成 maomaowang.top 全站 1200×630 原创分享卡片（og:image）。默认输出到仓库 assets/share/。",
        epilog="示例：python scripts/generate_share_cards.py --only snake,td --preview ../_tmp/share-preview")
    p.add_argument("--only", default="", help="只生成这些预设卡（key 逗号分隔，如 home,snake,td）；默认生成全部")
    p.add_argument("--preview", default="", help="输出到指定目录（可相对当前目录；仓库外预览用，不写 assets/share/）")
    p.add_argument("--list", action="store_true", help="只列出预设卡清单（key/标题/文件/页面 URL），不生成图片")
    p.add_argument("--article", default="", metavar="SLUG", help="为静态博客文章生成一张专属分享卡（blog-<slug>.png）")
    p.add_argument("--title", default="", help="配合 --article：文章标题")
    p.add_argument("--summary", default="", help="配合 --article：文章摘要（可空）")
    p.add_argument("--cover", default="", help="配合 --article：文章封面路径（仓库相对或绝对路径；可空）")
    p.add_argument("--article-url", default="", help="配合 --article：文章正式绝对地址（默认 https://maomaowang.top/blog/<slug>/）")
    return p


def main(argv=None) -> int:
    """命令行主流程：解析参数 → 选择输出目录 → 逐张渲染保存并打印尺寸/大小；返回进程退出码（0 成功，2 参数错误）。"""
    args = build_parser().parse_args(argv)

    if args.list:
        print("key          文件                    大小目标   对应页面")
        for c in CARDS:
            print("%-12s %-22s 1200×630  %s" % (c["key"], "og-%s.png" % c["key"], c["url"]))
        print("（另有 --article 模式为静态博客文章生成 assets/share/blog-<slug>.png）")
        return 0

    out_dir = Path(args.preview).expanduser().resolve() if args.preview else OUT_DIR
    if args.article and args.only:
        print("错误：--article 与 --only 不能同时使用。", file=sys.stderr)
        return 2

    jobs = []  # [(spec, cover_path, out_path)]
    if args.article:
        if not args.title.strip():
            print("错误：--article 模式必须提供 --title。", file=sys.stderr)
            return 2
        slug = args.article.strip()
        spec = article_spec(slug, args.title.strip(), args.summary.strip(), args.article_url.strip() or None)
        cover = None
        if args.cover.strip():
            cover = Path(args.cover)
            if not cover.is_absolute():
                cover = (ROOT / cover).resolve()
        jobs.append((spec, cover, out_dir / (spec["key"] + ".png")))
    else:
        keys = [k.strip() for k in args.only.split(",") if k.strip()] or [c["key"] for c in CARDS]
        unknown = [k for k in keys if k not in CARDS_BY_KEY]
        if unknown:
            print("错误：未知卡片 key：%s\n可用 key：%s" % ("、".join(unknown), "、".join(CARDS_BY_KEY)), file=sys.stderr)
            return 2
        for k in dict.fromkeys(keys):  # dict.fromkeys 去重且保持给定顺序
            jobs.append((CARDS_BY_KEY[k], None, out_dir / ("og-%s.png" % k)))

    total = 0
    for spec, cover, out_path in jobs:
        img, metrics = render_card(spec, cover_path=cover)
        if img.size != (W, H):
            raise RuntimeError("内部错误：输出尺寸 %r 不是 %dx%d" % (img.size, W, H))
        size = save_card(img, out_path)
        total += size
        print("✓ %-12s → %s  %dx%d  %.1f KB  标题 %dpx/%d行 副标题 %d行"
              % (spec["key"], out_path, img.size[0], img.size[1], size / 1024.0,
                 metrics["titleSize"], metrics["titleLines"], metrics["subLines"]))
    print("完成：%d 张，共 %.1f KB，输出目录 %s" % (len(jobs), total / 1024.0, out_dir))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
