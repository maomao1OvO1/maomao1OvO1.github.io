#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
maomaowang.top · 第二阶段：新 4 款游戏专属原创合成音效（飞机棋 / 大富翁 / 军旗 / 中国象棋）
==========================================================================================
全部声音由本脚本从零数学合成（固定随机种子），不含任何采样、录音、现成音乐/音效库或 AI 音频生成。
合成工具与风格承接第一阶段（2026-12-28 原创音效试听包 v2）的软陶/木质/玻璃/星屑/骰子语言，
但本脚本内全部配方与音色均为 4 款游戏新写，不复制旧 55 个音；旧 55 个 MP3 与旧试听包保持原样。

运行环境：Debian glibc（numpy / scipy / Pillow / ffmpeg / ffprobe；Playwright 验证见证据目录 qa/）。
用法（仓库根目录）：
    python3 scripts/generate_game_sfx.py            # 合成全部新音 + 生成证据 pack + 质检
    python3 scripts/generate_game_sfx.py verify     # 只重跑质检（不重新合成，不重写 MP3/manifest）
    python3 scripts/generate_game_sfx.py --evidence-root /path/to/pack   # 自定义证据包目录
输出：
    仓库 sfx/{airplane,monopoly,junqi,xiangqi}/<event>.mp3       38 个生产音（mono 44.1kHz 128kbps）
    证据 pack（默认 ../site-phase2-20261229/sfx/）:
        sfx/... masters/... audition-all.mp3 manifest.json preview.html LICENSE.txt README.md
        qa/audio_report.json qa/waveforms-<game>.png qa/old55-before.sha256 qa/old55-after.sha256
        qa/old55_check.json
设计：飞机棋=软陶骰子+纸翼气声+螺旋桨；大富翁=木骰+金币铃+纸卡+小木槌；
      军旗=木质棋牌+软鼓+短号角；中国象棋=檀木棋子+玉磬+古琴式拨弦+低磬。
      所有音控制高频、首尾淡入淡出、去直流、统一 RMS 目标并留峰值余量。
许可：全部新音由本项目（毛毛的网站 / 站长）原创合成，按 CC0 1.0 与站点自有许可提供（见证据 pack LICENSE.txt）。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from scipy import signal

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_EVIDENCE_ROOT = REPO_ROOT.parent / "site-phase2-20261229" / "sfx"
OLD_MANIFEST = REPO_ROOT.parent / "site-sfx-v2-20261228" / "manifest.json"

SR = 44100
RNG_SEED = 20261229
TARGET_RMS_DB = -18.5       # 与第一阶段一致：各音统一 RMS 目标（dBFS）
PEAK_CEILING_DB = -2.2      # 母版峰值上限（dBFS）；低于 -1 dBFS，给 MP3 编码留裕量
AUDITION_GAP = 0.42         # 串烧每音间隔（秒）
GENERATED = "2026-12-29"
NEW_GAMES = ["airplane", "monopoly", "junqi", "xiangqi"]
TRACK_COUNT = 38
PACK_NAME = "site-phase2-sfx-new4-20261229"
PACK_TITLE = "毛毛的网站 · 新 4 款游戏专属原创音效试听包（第二阶段 2026-12-29）"

# 音高（Hz）
N = {
    "G3": 196.00, "A3": 220.00, "B3": 246.94,
    "C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.00, "A4": 440.00, "B4": 493.88,
    "C5": 523.25, "D5": 587.33, "E5": 659.25, "F5": 698.46, "G5": 783.99, "A5": 880.00, "B5": 987.77,
    "C6": 1046.50, "D6": 1174.66, "E6": 1318.51, "G6": 1567.98,
}

# =====================================================================================
# 一、分组与事件目录（PREVIEW / README / manifest 共用）
# =====================================================================================
GROUPS = [
    {"id": "airplane", "name": "飞机棋", "en": "Aeroplane Chess", "accent": "#ffb86b",
     "subtitle": "软陶骰子 · 纸翼螺旋桨 · 星屑终点",
     "summary": "三次软陶骰点起手，滑行是轻木与短气声，起飞用螺旋桨颤动接三音上行，同色跳/虚线飞是纸翼上行木琴；撞子是闷陶下坠，到达与胜利是暖木玻璃星，失败/和棋柔和下行/中性收束。"},
    {"id": "monopoly", "name": "大富翁", "en": "Monopoly", "accent": "#f2c14e",
     "subtitle": "木骰 · 金币铃 · 纸卡 · 小木槌",
     "summary": "木骰落板、金币铃买地与收租、木槌盖房与拍卖、纸卡机会命运、低音短号角破产、金币星屑胜利；监狱是木栏轻碰与门闩，交易是一升一降两音。页面接入映射见交付报告，monopoly.html 尚待 root 统一修改。"},
    {"id": "junqi", "name": "军旗", "en": "Junqi (Army Chess)", "accent": "#f08a7a",
     "subtitle": "木质棋牌 · 软鼓 · 短号角",
     "summary": "木牌走子/吃子，翻牌亮牌是短木翻面与纸气，工兵挖雷用两下轻挖与排雷小铃，炸弹是低频软爆，夺旗是短号角上行，胜利鼓点加号角与木琴，失败低鼓下行。本页没有翻棋玩法，flip 用于暗棋亮牌。"},
    {"id": "xiangqi", "name": "中国象棋", "en": "Xiangqi (Chinese Chess)", "accent": "#d9b382",
     "subtitle": "檀木棋子 · 玉磬 · 古琴式拨弦",
     "summary": "檀木落盘/吃子双击，将军是低鼓加玻璃小二度紧张二音，将死是深磬与下行拨弦，胜利是五声上行拨弦加木琴玻璃，失败/和棋温和收束，非法是低木双响、不用蜂鸣。"},
]

# 事件目录：game, event, title, role(角色), desc, trigger, dur, recipe, gain, air(wet, decay), focus
TRACKS = []


def T(game, event, title, role, desc, trigger, dur, recipe, gain=0.7, air=None, focus=False):
    TRACKS.append({"game": game, "event": event, "title": title, "role": role, "desc": desc,
                   "trigger": trigger, "dur": float(dur), "recipe": recipe, "gain": gain,
                   "air": air or (0.0, 0.15), "focus": bool(focus)})


# ---- 飞机棋 ----
T("airplane", "roll", "掷骰 · 软陶骰点", "骰子",
  "三次软陶骰点落在软垫上，短木托与纸气，尾音一点玻璃星。",
  "掷骰：本地点掷骰，或联机服务端 room 出现 roll 事件（勿与本地重复播放）。", 0.42, "airplane_roll", 0.68)
T("airplane", "move", "滑行一步 · 轻木纸翼", "滑行",
  "轻木一步加短气声上滑，像纸飞机贴着桌面滑过。",
  "普通走子（move 事件，且没有跳/飞/撞子/到达）。", 0.24, "airplane_move", 0.58)
T("airplane", "takeoff", "起飞 · 螺旋桨上行", "起飞",
  "柔和螺旋桨颤动与三音上行马林巴，顶端一颗小玻璃星。",
  "掷出 6 起飞（takeoff 事件）。", 0.58, "airplane_takeoff", 0.72)
T("airplane", "jump", "同色跳 / 虚线飞", "跳跃/飞",
  "木琴 C5-E5-G5 上行加纸翼气声与小星；jump 与 fly 共用。",
  "jump 或 fly 事件（同色跳、虚线飞）。", 0.42, "airplane_jump", 0.70)
T("airplane", "crash", "撞子 · 闷陶下坠", "撞子",
  "软陶闷撞加飞机下坠滑音与轻气声，不刺耳。",
  "capture 事件（撞子/把对方送回机场）。", 0.52, "airplane_crash", 0.78)
T("airplane", "arrive", "到达终点 · 暖木双铃", "到达",
  "暖木与两枚玻璃铃的到达音，短混响收束。",
  "finish 事件（飞机到达终点）。", 0.60, "airplane_arrive", 0.76, air=(0.10, 0.16))
T("airplane", "win", "胜利 · 星屑航线", "胜利",
  "C5-E5-G5-A5-C6 五音上行，暖底与玻璃星屑收尾。",
  "win 事件；联机自己获胜。", 1.15, "airplane_win", 0.86, air=(0.17, 0.22), focus=True)
T("airplane", "lose", "失败 · 柔和退场", "失败",
  "G4-E4-C4 下行木琴，低陶与暖底柔和收束。",
  "联机自己落败，或本地点认输。", 0.85, "airplane_lose", 0.72, air=(0.12, 0.16))
T("airplane", "draw", "和棋 · 中性两音", "和棋",
  "G4-A4 两音中性木琴加和声玻璃，平和收束。",
  "联机和棋（room.result.reason = draw）。", 0.72, "airplane_draw", 0.70, air=(0.10, 0.15))

# ---- 大富翁 ----
T("monopoly", "roll", "掷骰 · 木骰落板", "骰子",
  "木骰在硬纸棋盘上四次轻敲，纸面噪声加一点玻璃星。",
  "掷骰：本地点击或联机服务端 roll 事件。", 0.44, "monopoly_roll", 0.66)
T("monopoly", "buy", "买地 · 金币盖章", "买地",
  "地契纸声、两枚金币铃与暖木盖章。",
  "买下地产（buy 事件）。", 0.48, "monopoly_buy", 0.72, air=(0.08, 0.14))
T("monopoly", "build", "盖房 · 三下木槌", "盖房/旅馆",
  "三下上行木槌加一点玻璃，像搭起小房子。",
  "盖房或旅馆（build 事件）。", 0.42, "monopoly_build", 0.70)
T("monopoly", "rent", "收租 · 金币串", "收租/付款",
  "金币铃下行一串、纸钞气声与暖木收束。",
  "收租/付款（rent 事件）。", 0.48, "monopoly_rent", 0.74, air=(0.08, 0.14))
T("monopoly", "card", "机会 / 命运 · 抽卡", "机会/命运",
  "抽卡气声加神秘两音玻璃木琴与暖底。",
  "机会/命运卡（card 事件）。", 0.58, "monopoly_card", 0.70, air=(0.10, 0.16))
T("monopoly", "auction", "拍卖 · 木槌加价", "拍卖/竞价",
  "木槌两响、加价两音上行与成交小铃。",
  "拍卖/竞价（auction 或 bid 事件）。", 0.46, "monopoly_auction", 0.72)
T("monopoly", "bankrupt", "破产 · 下行短号角", "破产",
  "低鼓、下行三音短号角、闷陶与最后一枚钱铃。",
  "破产（bankrupt 事件）；也可作为自己出局的失败音。", 0.92, "monopoly_bankrupt", 0.78, air=(0.12, 0.16))
T("monopoly", "win", "胜利 · 金币星屑", "胜利",
  "四音上行木琴、金币玻璃星点、暖底与低鼓。",
  "胜利（win 事件）。", 1.15, "monopoly_win", 0.86, air=(0.17, 0.22), focus=True)
T("monopoly", "jail", "监狱 · 木栏门闩", "监狱",
  "木栏/铁栏轻碰加门闩闷响，短而低。",
  "入狱或探监（jail 事件）。", 0.52, "monopoly_jail", 0.66)
T("monopoly", "trade", "交易 · 一来一往", "交易",
  "纸卡气声加一升一降两音木琴与玻璃，交换感。",
  "交易（trade 事件）。", 0.46, "monopoly_trade", 0.68)

# ---- 军旗 ----
T("junqi", "flip", "翻牌 / 亮牌 · 木牌翻面", "翻牌/亮牌",
  "短木牌翻面加纸气与一点玻璃亮光。",
  "暗棋遮屏后的「查看棋盘」亮牌；本页没有翻棋玩法，flip 用于亮牌/揭晓（联机由服务器暗棋视角，无此动作）。", 0.22, "junqi_flip", 0.58)
T("junqi", "move", "走子 · 厚木牌落位", "走子",
  "厚实木牌落位、低频托与短布噪声。",
  "move 事件（没有碰子的走子）。", 0.20, "junqi_move", 0.64)
T("junqi", "capture", "吃子 · 双木牌连敲", "吃子",
  "双木牌连敲加低陶闷响，普通碰子吃子。",
  "碰子且不是工兵挖雷/炸弹/夺旗。", 0.36, "junqi_capture", 0.74)
T("junqi", "engineer", "工兵挖雷 · 轻挖排雷", "工兵挖雷",
  "两下轻挖布气加排雷上行小铃。",
  "工兵碰地雷并存活（attacker engineer vs mine）。", 0.58, "junqi_engineer", 0.74, air=(0.08, 0.14))
T("junqi", "bomb", "炸弹 · 低频软爆", "炸弹",
  "低频软爆加短噪声余波，不轰头。",
  "碰子任一方是炸弹（bomb）。", 0.62, "junqi_bomb", 0.80, air=(0.08, 0.14))
T("junqi", "flag", "夺旗 · 短号角上行", "夺旗",
  "短号角两音上行、轻旗风与玻璃星。",
  "battle.flagCaptured = true（夺走军旗）。", 0.66, "junqi_flag", 0.80, air=(0.10, 0.16))
T("junqi", "win", "胜利 · 鼓点号角", "胜利",
  "鼓点、短号角二音、木琴上行与星屑。",
  "本局获胜（本地终局，或联机自己获胜）。", 1.15, "junqi_win", 0.86, air=(0.17, 0.22), focus=True)
T("junqi", "lose", "失败 · 低鼓下行", "失败",
  "低鼓、下行短号角与闷陶。",
  "联机自己落败，或本地点认输。", 0.85, "junqi_lose", 0.72, air=(0.12, 0.16))
T("junqi", "draw", "和棋 · 木牌两音", "和棋",
  "木牌两音上行加短号角，平和对称。",
  "联机和棋（offerDraw/acceptDraw 且无胜者）。", 0.72, "junqi_draw", 0.70, air=(0.10, 0.15))

# ---- 中国象棋 ----
T("xiangqi", "move", "走子 · 檀木落盘", "走子",
  "檀木棋子落盘、低频盘共鸣与短布声。",
  "move 事件（普通走子）。", 0.22, "xiangqi_move", 0.66)
T("xiangqi", "capture", "吃子 · 檀木双击", "吃子",
  "檀木双击、低陶与短噪声。",
  "capture 事件（吃子）。", 0.36, "xiangqi_capture", 0.76)
T("xiangqi", "check", "将军 · 玉磬小二度", "将军",
  "低鼓、玻璃小二度紧张二音与木托。",
  "check 事件 / lastMove.check。", 0.55, "xiangqi_check", 0.78, air=(0.10, 0.16))
T("xiangqi", "checkmate", "将死 · 深磬定音", "将死",
  "深磬、下行拨弦三音与低鼓，一锤定音。",
  "将死/困毙终局（本地终局主音）。", 0.95, "xiangqi_checkmate", 0.86, air=(0.16, 0.22), focus=True)
T("xiangqi", "win", "胜利 · 五声拨弦", "胜利",
  "G4-A4-C5-D5-G5 五声上行拨弦，加木琴、玻璃与暖底。",
  "联机自己获胜（winnerSeats 含自己）。", 1.15, "xiangqi_win", 0.86, air=(0.17, 0.22), focus=True)
T("xiangqi", "lose", "失败 · 下行拨弦", "失败",
  "下行三音拨弦加低陶与暖底。",
  "联机自己落败，或本地点认输。", 0.85, "xiangqi_lose", 0.72, air=(0.12, 0.16))
T("xiangqi", "draw", "和棋 · 玉磬拨弦", "和棋",
  "E5-G5 玻璃两音加 A4-C5 拨弦与暖底。",
  "三次重复、双方同意和棋，或联机和棋。", 0.72, "xiangqi_draw", 0.70, air=(0.10, 0.15))
T("xiangqi", "invalid", "非法 · 低木双响", "非法",
  "低木双响，闷而短，不用蜂鸣。",
  "非法选子/落子，或服务器拒绝动作。", 0.20, "xiangqi_invalid", 0.56)

# ---- 大富翁补充（追加在目录末尾，保证前 36 个音的随机种子/字节不变）----
T("monopoly", "lose", "失败 · 收摊退场", "失败",
  "金币铃下行两枚、短号角 D4→B3 下行与闷陶暖底。",
  "联机自己落败，或本地点认输（非终局破产用 bankrupt）。", 0.85, "monopoly_lose", 0.72, air=(0.12, 0.16))
T("monopoly", "draw", "和棋 · 平分秋色", "和棋",
  "D4-E4 木琴与 D5-E5 玻璃两音，加纸卡气声与暖底。",
  "联机和棋（无胜者 / 双方同意和棋）。", 0.72, "monopoly_draw", 0.70, air=(0.10, 0.15))


# =====================================================================================
# 二、基本合成工具（全部数学波形；无采样；固定种子）
# 说明：以下基础工具沿用本项目第一阶段试听包 v2 的 scripts/generate_sfx.py（同项目 CC0），
#       第三、四节的 38 个配方是本阶段新写；旧 55 个音不被重新生成或覆盖。
# =====================================================================================
def ns(d):
    return max(1, int(round(float(d) * SR)))


def fit(x, dur):
    n = ns(dur)
    x = np.asarray(x, dtype=np.float64)
    if len(x) >= n:
        return x[:n].copy()
    return np.concatenate([x, np.zeros(n - len(x))])


def layer(dur, events):
    """把 (起始秒, 波形, 增益) 叠加进 dur 长度的单声道缓冲。"""
    n = ns(dur)
    y = np.zeros(n, dtype=np.float64)
    for at, x, gain in events:
        if x is None or gain == 0:
            continue
        i = int(round(float(at) * SR))
        if i >= n or i + len(x) <= 0:
            continue
        if i < 0:
            x = x[-i:]; i = 0
        j = min(n, i + len(x))
        y[i:j] += float(gain) * np.asarray(x[:j - i], dtype=np.float64)
    return y


def _attack(n, attack):
    tt = np.arange(n, dtype=np.float64) / SR
    return 1.0 - np.exp(-tt / max(attack / 2.2, 1e-5))


def modal(f0, dur, ratios, amps, decays, attack=0.003, pitch_drop=0.0, drop_tau=0.012, max_freq=8200.0):
    """带轻微起音下坠/不谐和泛音的模态合成：软陶、木、玻璃、马林巴、号角、磬的骨架。"""
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    fm = 1.0 + float(pitch_drop) * np.exp(-tt / max(drop_tau, 1e-4))
    base = 2.0 * math.pi * np.cumsum(f0 * fm) / SR
    y = np.zeros(n, dtype=np.float64)
    att = _attack(n, attack)
    for j, (r, a, dc) in enumerate(zip(ratios, amps, decays)):
        f = float(f0) * float(r)
        if a == 0 or f > max_freq:
            continue
        y += float(a) * np.sin(base * float(r) + 0.35 * j) * np.exp(-tt / max(float(dc), 1e-4))
    return y * att


def band_noise(dur, low, high, tau, seed, attack=0.002, order=2):
    """带通噪声瞬态（木击的“点”、气流、水声、纸卡）；峰值归一化到 1。"""
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(int(seed) & 0xFFFFFFFF)
    x = rng.standard_normal(n)
    low = max(20.0, float(low)); high = min(SR * 0.45, float(high))
    if high <= low * 1.02:
        high = min(SR * 0.45, low * 1.8)
    sos = signal.butter(order, [low, high], btype="bandpass", fs=SR, output="sos")
    x = signal.sosfilt(sos, x)
    env = (1.0 - np.exp(-tt / max(attack / 2.2, 1e-5))) * np.exp(-tt / max(float(tau), 1e-4))
    x = x * env
    p = float(np.max(np.abs(x))) or 1.0
    return x / p


def thud(f0, dur, tau=0.05, amp=1.0, attack=0.003):
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    env = (1.0 - np.exp(-tt / max(attack / 2.2, 1e-5))) * np.exp(-tt / max(tau, 1e-4))
    return float(amp) * np.sin(2.0 * math.pi * float(f0) * tt) * env


def clay(f0, dur, ring=0.06, bright=0.35, amp=1.0, seed=0, thump=0.32, attack=0.003):
    """软陶/陶土敲击：温暖基频 + 少量不谐和泛音 + 低托 + 短噪声“手触点”。"""
    y = modal(f0, dur, [1.0, 2.02, 2.86, 4.12],
              [1.0, 0.26 * bright, 0.12 * bright, 0.055 * bright],
              [ring, ring * 0.62, ring * 0.42, ring * 0.30], attack=attack, pitch_drop=0.011)
    if thump:
        y += thump * modal(f0 * 0.5, dur, [1.0, 2.0], [1.0, 0.10],
                           [ring * 0.95, ring * 0.42], attack=attack)
    nb = band_noise(dur, 500, min(4200, max(1300, f0 * 8)), 0.018, seed + 101, attack=0.0016)
    y += 0.085 * bright * nb
    return amp * y


def wood(f0, dur, ring=0.045, bright=0.5, amp=1.0, seed=0, thump=0.30, attack=0.003):
    """木质/象牙敲击：比软陶更清楚的基频与短促指板噪声。"""
    y = modal(f0, dur, [1.0, 2.24, 3.55, 5.02],
              [1.0, 0.30 * bright, 0.15 * bright, 0.065 * bright],
              [ring, ring * 0.58, ring * 0.35, ring * 0.22], attack=attack, pitch_drop=0.008)
    if thump:
        y += thump * modal(f0 * 0.45, dur, [1.0, 2.0], [1.0, 0.10],
                           [ring * 0.85, ring * 0.38], attack=attack)
    nb = band_noise(dur, 900, min(5000, max(2200, f0 * 10)), 0.012, seed + 113, attack=0.0012)
    y += 0.06 * bright * nb
    return amp * y


def glass(f0, dur, ring=0.25, bright=0.5, amp=1.0, attack=0.005):
    """玻璃/小铃：不谐和泛音（1, 2.76, 5.40, 8.93）+ 高频快速衰减，限制最高频率。"""
    ratios = [1.0, 2.76, 5.40, 8.93]
    amps = [1.0, 0.26 * bright, 0.115 * bright, 0.045 * bright]
    decays = [ring, ring * 0.55, ring * 0.32, ring * 0.20]
    y = modal(f0, dur, ratios, amps, decays, attack=attack, pitch_drop=0.0035, max_freq=8000)
    return amp * y


def marimba(f0, dur, ring=0.10, bright=0.45, amp=1.0, seed=0, attack=0.004):
    """软木马林巴：基频 + 4 次泛音，短促圆润，作为“暖木旋律”主色。"""
    y = modal(f0, dur, [1.0, 3.93, 8.0],
              [1.0, 0.15 * bright, 0.035 * bright],
              [ring, ring * 0.24, ring * 0.12], attack=attack, pitch_drop=0.007, max_freq=7800)
    y += 0.20 * modal(f0 * 0.5, dur, [1.0], [1.0], [ring * 0.9], attack=attack)
    nb = band_noise(dur, 800, 3200, 0.014, seed + 127, attack=0.0015)
    y += 0.035 * bright * nb
    return amp * y


def pluck(f0, dur, ring=0.14, bright=0.5, amp=1.0, seed=0, attack=0.004):
    """柔和合成拨弦（本阶段用于古琴式音色）：低阶泛音列 + 轻微不谐和。"""
    ratios = [1.0, 2.0, 3.01, 4.02, 5.04, 6.06]
    amps = [1.0, 0.34 * bright, 0.20 * bright, 0.12 * bright, 0.075 * bright, 0.045 * bright]
    decays = [ring / (k + 1) ** 0.42 for k in range(6)]
    y = modal(f0, dur, ratios, amps, decays, attack=attack, pitch_drop=0.004, max_freq=7000)
    nb = band_noise(dur, 700, 2600, 0.012, seed + 131, attack=0.0015)
    y += 0.025 * bright * nb
    return amp * y


def pad(freqs, dur, amp=0.16, attack=0.07, release=0.28, vib=0.0012):
    """很轻的暖底长音（仅 win/lose/checkmate 等少量使用；无长混响）。"""
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    env = (1.0 - np.exp(-tt / max(attack / 2.2, 1e-4))) * (1.0 - np.exp(-np.maximum(dur - tt, 0.0) / max(release / 2.2, 1e-4)))
    y = np.zeros(n, dtype=np.float64)
    for f in freqs:
        y += np.sin(2.0 * math.pi * f * tt) + 0.18 * np.sin(2.0 * math.pi * f * 1.002 * tt + 0.6) + 0.07 * np.sin(2.0 * math.pi * f * 2.0 * tt + 1.1)
    if vib:
        y *= 1.0 + vib * np.sin(2.0 * math.pi * 4.3 * tt)
    return amp * y * env


def bounce(f0, f1, f2, dur, tau=0.11, amp=1.0, attack=0.003, vib=0.0, first=0.42, harmonics=0.08):
    """带一次回弹的滑音（果冻/软陶弹跳/纸飞机）：f0→f1 再落回 f2，相位连续。"""
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    u = np.clip(tt / max(dur, 1e-4), 0, 1)
    f = np.where(u < first,
                 float(f0) * (float(f1) / float(f0)) ** (u / max(first, 1e-4)),
                 float(f1) * (float(f2) / float(f1)) ** ((u - first) / max(1.0 - first, 1e-4)))
    if vib:
        f *= 1.0 + vib * np.sin(2.0 * math.pi * 6.5 * tt) * np.exp(-tt / max(dur * 0.55, 1e-4))
    ph = 2.0 * math.pi * np.cumsum(f) / SR
    env = (1.0 - np.exp(-tt / max(attack / 2.2, 1e-5))) * np.exp(-tt / max(tau, 1e-4))
    return float(amp) * (np.sin(ph) + harmonics * np.sin(2.0 * ph + 0.4)) * env


def whoosh(dur, low, high, seed, attack=0.02, tau=0.07, amp=1.0, order=2):
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    x = band_noise(dur, low, high, 1.0, seed, attack=attack, order=order)  # 长包络，再乘自定义包络
    env = (1.0 - np.exp(-tt / max(attack, 1e-4))) * np.exp(-tt / max(tau, 1e-4))
    p = float(np.max(np.abs(x))) or 1.0
    return float(amp) * (x / p) * env


def brass(f0, dur, amp=1.0, attack=0.022, release=0.12, bright=0.4):
    """短促温和的合成号角（军旗/大富翁）：奇偶泛音列 + 低八度托 + 起落包络，不用真实铜管采样。"""
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    y = modal(f0, dur, [1.0, 2.0, 3.0, 4.0, 5.0],
              [1.0, 0.36, 0.18 + 0.12 * bright, 0.075, 0.035],
              [0.38, 0.26, 0.18, 0.12, 0.085], attack=attack, pitch_drop=0.006, max_freq=4800)
    y += 0.26 * modal(f0 * 0.5, dur, [1.0, 2.0], [1.0, 0.15], [0.42, 0.26], attack=attack)
    env = (1.0 - np.exp(-tt / max(attack, 1e-4))) * (1.0 - np.exp(-np.maximum(dur - tt, 0.0) / max(release / 2.2, 1e-4)))
    return float(amp) * y * env


def gong(f0, dur, amp=1.0, ring=0.55, seed=0):
    """深磬/低锣：不谐和模态 + 少量高频微光，用于将军/将死。"""
    y = modal(f0, dur, [1.0, 2.02, 2.76, 3.48, 4.25, 5.1],
              [1.0, 0.42, 0.26, 0.16, 0.09, 0.05],
              [ring, ring * 0.8, ring * 0.62, ring * 0.5, ring * 0.38, ring * 0.3],
              attack=0.008, pitch_drop=0.004, max_freq=4200)
    y += 0.10 * band_noise(dur, 500, 2600, ring * 0.35, seed + 5, attack=0.01)
    return float(amp) * y


def reverb_ir(decay=0.18, seed=0, lowpass=3800.0):
    m = ns(decay * 3.2)
    tt = np.arange(m, dtype=np.float64) / SR
    rng = np.random.default_rng((int(seed) + 7919) & 0xFFFFFFFF)
    ir = rng.standard_normal(m) * np.exp(-tt / max(decay * 0.55, 1e-4))
    sos = signal.butter(2, min(lowpass, SR * 0.4), btype="lowpass", fs=SR, output="sos")
    ir = signal.sosfilt(sos, ir)
    ir[0] = 0.0
    e = math.sqrt(float(np.sum(ir * ir))) or 1.0
    return ir / e


def add_air(y, wet=0.15, decay=0.18, seed=0):
    if not wet:
        return y
    ir = reverb_ir(decay, seed)
    wetsig = signal.fftconvolve(y, ir, mode="full")[:len(y)]
    return y + float(wet) * wetsig


def fade_edges(x, fade_in=0.004, fade_out=0.012):
    y = np.array(x, dtype=np.float64, copy=True)
    n = len(y)
    ni = min(n // 2, max(0, int(round(fade_in * SR))))
    no = min(n // 2, max(0, int(round(fade_out * SR))))
    if ni > 1:
        y[:ni] *= np.sin(np.linspace(0.0, math.pi / 2, ni)) ** 2
    if no > 1:
        y[-no:] *= np.sin(np.linspace(math.pi / 2, 0.0, no)) ** 2
    return y


_HP_SOS = signal.butter(2, 28.0, btype="highpass", fs=SR, output="sos")


def soft_limit(x, ceiling):
    """只在 0.78×ceiling 之上做 tanh 软限幅；避免硬削波/爆音，保留瞬态形状。"""
    thr = ceiling * 0.78
    a = np.abs(x)
    over = a > thr
    if not np.any(over):
        return x
    y = x.copy()
    y[over] = np.sign(x[over]) * (thr + (ceiling - thr) * np.tanh((a[over] - thr) / (ceiling - thr)))
    return y


def finalize(x, dur, air=(0.0, 0.15), target_rms_db=TARGET_RMS_DB, ceiling_db=PEAK_CEILING_DB,
             fade_in=0.004, fade_out=0.012, seed=0, highpass=True):
    """统一母带：修齐时长 → 短混响（可选）→ 去直流/高通 → 淡入淡出 → RMS 归一与软限幅 → 再淡出。"""
    y = fit(x, dur)
    if air and air[0] > 0:
        y = add_air(y, wet=air[0], decay=air[1], seed=seed)
        y = fit(y, dur)
    if highpass:
        y = signal.sosfilt(_HP_SOS, y)
    y = y - float(np.mean(y))
    y = fade_edges(y, fade_in, fade_out)
    target = 10.0 ** (float(target_rms_db) / 20.0)
    ceiling = 10.0 ** (float(ceiling_db) / 20.0)
    for _ in range(8):
        rms = math.sqrt(float(np.mean(y * y)))
        if rms < 1e-12:
            break
        y *= target / rms
        y = soft_limit(y, ceiling)
    peak = float(np.max(np.abs(y)))
    if peak > ceiling:
        y *= ceiling / peak
    for _ in range(2):
        y = y - float(np.mean(y))
        y = fade_edges(y, fade_in, fade_out)
    peak = float(np.max(np.abs(y)))
    if peak > ceiling:
        y *= ceiling / peak
    return y


def db(x):
    return 20.0 * math.log10(max(abs(float(x)), 1e-12))


def stats_of(y):
    y = np.asarray(y, dtype=np.float64)
    peak = float(np.max(np.abs(y))) if len(y) else 0.0
    rms = math.sqrt(float(np.mean(y * y))) if len(y) else 0.0
    return {"peak_db": round(db(peak), 2), "rms_db": round(db(rms), 2),
            "dc": float(np.mean(y)) if len(y) else 0.0,
            "first": float(y[0]) if len(y) else 0.0, "last": float(y[-1]) if len(y) else 0.0}


def ffmpeg_bin(name):
    # 本机 Debian 的 ffmpeg 需要把 pulseaudio 子目录加入动态库搜索路径（libpulsecommon-17.0.so）
    env = os.environ.copy()
    pulse = "/usr/lib/aarch64-linux-gnu/pulseaudio"
    if os.path.isdir(pulse):
        cur = env.get("LD_LIBRARY_PATH", "")
        env["LD_LIBRARY_PATH"] = pulse + ((":" + cur) if cur else "")
    b = shutil.which(name) or shutil.which(name, path=env.get("PATH", "")) or f"/usr/bin/{name}"
    return b, env


def run_cmd(argv, env):
    p = subprocess.run(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    if p.returncode != 0:
        raise RuntimeError(f"cmd failed ({p.returncode}): {' '.join(argv[:3])}\n{p.stderr.decode('utf-8', 'replace')[-1200:]}")


def write_wav(path, y, seed=0, dither=True):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    y = np.asarray(y, dtype=np.float64)
    if dither:
        rng = np.random.default_rng((int(seed) + 31337) & 0xFFFFFFFF)
        d = (rng.random(len(y)) - rng.random(len(y))) / 32768.0
        y = y + d
    ints = np.clip(np.round(y * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(ints.tobytes())


def encode_mp3(wav_path, mp3_path, bitrate="128k"):
    Path(mp3_path).parent.mkdir(parents=True, exist_ok=True)
    b, env = ffmpeg_bin("ffmpeg")
    run_cmd([b, "-y", "-v", "error", "-i", str(wav_path), "-vn", "-map_metadata", "-1",
             "-ac", "1", "-ar", str(SR), "-codec:a", "libmp3lame", "-b:a", bitrate,
             "-id3v2_version", "0", str(mp3_path)], env)


def decode_mp3_to_pcm(mp3_path):
    b, env = ffmpeg_bin("ffmpeg")
    p = subprocess.run([b, "-v", "error", "-i", str(mp3_path), "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    if p.returncode != 0:
        raise RuntimeError("decode failed: " + p.stderr.decode("utf-8", "replace")[-500:])
    return np.frombuffer(p.stdout, dtype="<i2").astype(np.float64) / 32768.0


def decode_mp3_stats(mp3_path):
    """用 ffmpeg 解码 MP3 成 s16le，统计真实可听峰值/RMS/DC/时长，确保编码后不超峰值。"""
    raw = decode_mp3_to_pcm(mp3_path)
    return {"duration_s": round(len(raw) / SR, 3), **{k: (round(v, 6) if k == "dc" else v) for k, v in stats_of(raw).items()}}


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# =====================================================================================
# 三、38 个专属音的合成配方（每个函数写清怎么合成/为什么这样设计）
# =====================================================================================
# ---- 飞机棋 ----
def r_airplane_roll(dur, seed):
    # 三次软陶骰点落在软垫上 + 纸气，尾部一点玻璃星确认；不用旧 common/toggle 双响。
    ev = []
    for i, (at, f, g) in enumerate([(0.00, 330.0, 0.80), (0.065, 410.0, 0.62), (0.125, 300.0, 0.72), (0.185, 370.0, 0.50)]):
        ev.append((at, clay(f, 0.09, ring=0.028, bright=0.55, thump=0.25, seed=seed + i * 13), g))
        ev.append((at, whoosh(0.07, 700, 2600, seed + 50 + i, attack=0.003, tau=0.018, amp=0.5), 0.35 * g))
    ev.append((0.215, glass(1046.5, 0.22, ring=0.09, bright=0.30), 0.22))
    return layer(dur, ev)


def r_airplane_move(dur, seed):
    # 轻木一步 + 短气声上滑（330→392→370），纸飞机贴桌滑行。
    return layer(dur, [
        (0.00, whoosh(0.16, 500, 2400, seed + 1, attack=0.02, tau=0.055, amp=1.0), 0.55),
        (0.015, wood(392.0, 0.16, ring=0.035, bright=0.35, thump=0.20, seed=seed + 3), 0.55),
        (0.05, bounce(330.0, 392.0, 370.0, 0.16, tau=0.05, amp=1.0, harmonics=0.05), 0.25),
    ])


def r_airplane_takeoff(dur, seed):
    # 螺旋桨 = 带通噪声（180–1400Hz）乘 13.5Hz 振幅颤动；三音上行马林巴 + 顶端玻璃星。
    n = ns(dur)
    tt = np.arange(n, dtype=np.float64) / SR
    prop = band_noise(dur, 180, 1400, 0.22, seed + 1, attack=0.03)
    prop = prop * (0.55 + 0.45 * np.sin(2.0 * math.pi * 13.5 * tt + 0.5))
    return layer(dur, [
        (0.00, prop, 0.35),
        (0.02, marimba(261.63, 0.30, ring=0.10, bright=0.40, seed=seed + 2), 0.50),
        (0.14, marimba(329.63, 0.30, ring=0.10, bright=0.40, seed=seed + 3), 0.50),
        (0.26, marimba(392.00, 0.32, ring=0.12, bright=0.45, seed=seed + 4), 0.55),
        (0.36, glass(783.99, 0.25, ring=0.12, bright=0.35), 0.28),
    ])


def r_airplane_jump(dur, seed):
    # 同色跳 / 虚线飞共用：纸翼气声 + C5-E5-G5 上行木琴 + 高一点的小星。
    return layer(dur, [
        (0.00, whoosh(0.22, 700, 3600, seed + 1, attack=0.012, tau=0.06, amp=1.0), 0.35),
        (0.01, marimba(523.25, 0.20, ring=0.08, bright=0.45, seed=seed + 2), 0.55),
        (0.085, marimba(659.25, 0.20, ring=0.08, bright=0.45, seed=seed + 3), 0.55),
        (0.16, marimba(783.99, 0.22, ring=0.10, bright=0.50, seed=seed + 4), 0.60),
        (0.24, glass(1046.5, 0.22, ring=0.10, bright=0.30), 0.25),
    ])


def r_airplane_crash(dur, seed):
    # 撞子/回机场：软陶闷撞 + 下坠回弹滑音（392→233→165）+ 轻气声，不尖不爆。
    return layer(dur, [
        (0.00, clay(146.83, 0.40, ring=0.11, bright=0.25, thump=0.50, seed=seed + 1), 0.90),
        (0.00, band_noise(0.30, 120, 900, 0.07, seed + 2, attack=0.004), 0.50),
        (0.03, bounce(392.0, 233.0, 165.0, 0.36, tau=0.12, amp=1.0, vib=0.02, harmonics=0.10), 0.45),
        (0.12, whoosh(0.25, 300, 1600, seed + 3, attack=0.03, tau=0.09, amp=1.0), 0.22),
    ])


def r_airplane_arrive(dur, seed):
    # 到达终点：暖木 G4/C5 + 玻璃 G5/D6，短混响收束；"叮"的一声但不刺耳。
    return layer(dur, [
        (0.00, glass(783.99, 0.40, ring=0.22, bright=0.40), 0.55),
        (0.11, glass(1174.66, 0.42, ring=0.26, bright=0.35), 0.45),
        (0.00, marimba(392.00, 0.30, ring=0.10, bright=0.35, seed=seed + 1), 0.45),
        (0.11, marimba(523.25, 0.32, ring=0.12, bright=0.40, seed=seed + 2), 0.42),
        (0.22, pad([261.63, 392.00], 0.35, amp=0.08, attack=0.05, release=0.12), 0.80),
    ])


def r_airplane_win(dur, seed):
    # 胜利：C5-E5-G5-A5-C6 五音木琴 + 高八度玻璃星 + 暖底 + 顶端星屑。
    notes = [(0.00, 523.25), (0.11, 659.25), (0.22, 783.99), (0.33, 880.00), (0.46, 1046.50)]
    ev = []
    for i, (at, f) in enumerate(notes):
        ev.append((at, marimba(f, 0.50, ring=0.13, bright=0.45, seed=seed + i), 0.55))
        ev.append((at, glass(f * 2, 0.40, ring=0.12, bright=0.22), 0.16))
    ev.append((0.00, pad([130.81, 196.00, 261.63], 0.95, amp=0.07, attack=0.09, release=0.35), 1.00))
    ev.append((0.46, glass(1567.98, 0.50, ring=0.22, bright=0.25), 0.15))
    return layer(dur, ev)


def r_airplane_lose(dur, seed):
    # 失败：G4-E4-C4 下行暖木 + 低陶 + 柔和暖底。
    ev = []
    for i, (at, f) in enumerate([(0.00, 392.00), (0.16, 329.63), (0.32, 261.63)]):
        ev.append((at, marimba(f, 0.40, ring=0.13, bright=0.28, seed=seed + i), 0.50))
        ev.append((at, clay(f * 0.5, 0.35, ring=0.10, bright=0.20, thump=0.28, seed=seed + 10 + i), 0.28))
    ev.append((0.05, pad([130.81, 164.81], 0.70, amp=0.06, attack=0.08, release=0.30), 1.00))
    return layer(dur, ev)


def r_airplane_draw(dur, seed):
    # 和棋：G4-A4 中性两音木琴 + 温和玻璃 + 暖底。
    return layer(dur, [
        (0.00, marimba(392.00, 0.35, ring=0.12, bright=0.35, seed=seed + 1), 0.50),
        (0.16, marimba(440.00, 0.35, ring=0.12, bright=0.35, seed=seed + 2), 0.48),
        (0.00, glass(587.33, 0.35, ring=0.18, bright=0.25), 0.22),
        (0.16, glass(659.25, 0.40, ring=0.20, bright=0.25), 0.22),
        (0.05, pad([196.00, 220.00], 0.60, amp=0.05, attack=0.08, release=0.25), 1.00),
    ])


# ---- 大富翁 ----
def r_monopoly_roll(dur, seed):
    # 木骰在硬纸棋盘：四次木/纸轻敲 + 一点玻璃星；与飞机棋的软陶骰不同。
    ev = []
    for i, (at, f, g) in enumerate([(0.00, 523.25, 0.72), (0.075, 392.00, 0.60), (0.15, 466.16, 0.66), (0.225, 349.23, 0.48)]):
        ev.append((at, wood(f, 0.10, ring=0.025, bright=0.55, thump=0.28, seed=seed + i), g))
        ev.append((at, band_noise(0.08, 900, 3000, 0.018, seed + 20 + i, attack=0.002), 0.25 * g))
    ev.append((0.27, glass(1046.5, 0.20, ring=0.08, bright=0.25), 0.16))
    return layer(dur, ev)


def r_monopoly_buy(dur, seed):
    # 买地：地契纸声 + 两枚金币铃（E6/G6）+ 盖章木点 + 暖木收束。
    return layer(dur, [
        (0.00, band_noise(0.16, 700, 2600, 0.04, seed + 1, attack=0.004), 0.28),
        (0.02, glass(1318.51, 0.24, ring=0.10, bright=0.40), 0.40),
        (0.09, glass(1567.98, 0.28, ring=0.12, bright=0.40), 0.42),
        (0.18, marimba(523.25, 0.28, ring=0.12, bright=0.45, seed=seed + 2), 0.50),
        (0.00, wood(392.00, 0.12, ring=0.03, bright=0.35, thump=0.25, seed=seed + 3), 0.40),
    ])


def r_monopoly_build(dur, seed):
    # 盖房/旅馆：三下上行木槌（D4-F4-A4）+ 一点玻璃；像搭起小房子。
    ev = []
    for i, (at, f, g) in enumerate([(0.00, 293.66, 0.65), (0.10, 349.23, 0.68), (0.20, 440.00, 0.72)]):
        ev.append((at, wood(f, 0.14, ring=0.035, bright=0.45, thump=0.36, seed=seed + i), g))
        ev.append((at, band_noise(0.09, 350, 1600, 0.02, seed + 10 + i, attack=0.002), 0.30 * g))
    ev.append((0.30, glass(880.00, 0.22, ring=0.09, bright=0.28), 0.20))
    return layer(dur, ev)


def r_monopoly_rent(dur, seed):
    # 收租/付款：金币铃由高到低一串 + 纸钞气声 + 暖木收束。
    ev = []
    for i, (at, f, g) in enumerate([(0.00, 1567.98, 0.36), (0.07, 1318.51, 0.38), (0.14, 1174.66, 0.40), (0.21, 1046.50, 0.42)]):
        ev.append((at, glass(f, 0.22, ring=0.085, bright=0.42), g))
        ev.append((at, band_noise(0.06, 1500, 4200, 0.012, seed + 10 + i, attack=0.0015), 0.12))
    ev.append((0.28, marimba(659.25, 0.26, ring=0.10, bright=0.40, seed=seed + 2), 0.42))
    ev.append((0.28, glass(1318.51, 0.24, ring=0.12, bright=0.30), 0.24))
    ev.append((0.02, band_noise(0.16, 800, 3000, 0.05, seed + 3, attack=0.01), 0.16))
    return layer(dur, ev)


def r_monopoly_card(dur, seed):
    # 机会/命运：抽卡气声 + 神秘两音玻璃/木琴（G4→A4）+ 暖底。
    return layer(dur, [
        (0.00, whoosh(0.22, 600, 3200, seed + 1, attack=0.012, tau=0.06, amp=1.0), 0.42),
        (0.10, glass(783.99, 0.35, ring=0.18, bright=0.35), 0.30),
        (0.20, glass(880.00, 0.36, ring=0.20, bright=0.35), 0.32),
        (0.10, marimba(392.00, 0.35, ring=0.14, bright=0.35, seed=seed + 2), 0.38),
        (0.20, marimba(440.00, 0.36, ring=0.14, bright=0.35, seed=seed + 3), 0.38),
        (0.08, pad([174.61, 220.00], 0.45, amp=0.05, attack=0.06, release=0.20), 1.00),
    ])


def r_monopoly_auction(dur, seed):
    # 拍卖：木槌两响 + 加价两音上行（D5→E5）+ 成交小玻璃铃。
    return layer(dur, [
        (0.00, wood(293.66, 0.16, ring=0.035, bright=0.45, thump=0.40, seed=seed + 1), 0.70),
        (0.09, wood(246.94, 0.16, ring=0.040, bright=0.40, thump=0.42, seed=seed + 2), 0.72),
        (0.00, glass(880.00, 0.22, ring=0.09, bright=0.30), 0.22),
        (0.14, marimba(587.33, 0.24, ring=0.10, bright=0.40, seed=seed + 3), 0.42),
        (0.22, marimba(659.25, 0.26, ring=0.11, bright=0.42, seed=seed + 4), 0.45),
        (0.29, glass(1174.66, 0.28, ring=0.12, bright=0.30), 0.24),
    ])


def r_monopoly_bankrupt(dur, seed):
    # 破产：低鼓 + 短号角下行三音（D4-B3-G3）+ 闷陶 + 最后一枚钱铃 + 暖底。
    return layer(dur, [
        (0.00, thud(73.42, 0.50, 0.14, 0.80, attack=0.006), 0.50),
        (0.02, brass(293.66, 0.35, amp=0.55), 0.40),
        (0.20, brass(246.94, 0.35, amp=0.55), 0.42),
        (0.38, brass(196.00, 0.42, amp=0.55), 0.44),
        (0.38, clay(98.00, 0.40, ring=0.13, bright=0.20, thump=0.38, seed=seed + 2), 0.45),
        (0.50, glass(587.33, 0.30, ring=0.20, bright=0.20), 0.15),
        (0.05, pad([130.81, 164.81], 0.78, amp=0.06, attack=0.10, release=0.32), 1.00),
    ])


def r_monopoly_win(dur, seed):
    # 胜利：四音上行木琴（C5-E5-G5-C6）+ 金币玻璃星点 + 暖底 + 低鼓。
    return layer(dur, [
        (0.00, marimba(523.25, 0.42, ring=0.14, bright=0.45, seed=seed + 1), 0.52),
        (0.11, marimba(659.25, 0.42, ring=0.14, bright=0.45, seed=seed + 2), 0.54),
        (0.22, marimba(783.99, 0.44, ring=0.15, bright=0.48, seed=seed + 3), 0.56),
        (0.34, marimba(1046.50, 0.46, ring=0.16, bright=0.50, seed=seed + 4), 0.58),
        (0.00, glass(1318.51, 0.40, ring=0.16, bright=0.35), 0.24),
        (0.11, glass(1567.98, 0.40, ring=0.16, bright=0.35), 0.24),
        (0.34, glass(2093.00, 0.42, ring=0.18, bright=0.28), 0.20),
        (0.46, glass(1567.98, 0.50, ring=0.26, bright=0.28), 0.26),
        (0.00, pad([130.81, 196.00, 261.63, 392.00], 1.00, amp=0.075, attack=0.09, release=0.35), 1.00),
        (0.30, thud(98.00, 0.30, 0.09, 0.60, attack=0.004), 0.32),
    ])


def r_monopoly_jail(dur, seed):
    # 监狱：木栏/铁栏轻碰 + 门闩闷响，短而低。
    return layer(dur, [
        (0.00, wood(220.00, 0.18, ring=0.050, bright=0.30, thump=0.35, seed=seed + 1), 0.55),
        (0.07, glass(659.25, 0.30, ring=0.15, bright=0.25), 0.24),
        (0.16, glass(493.88, 0.34, ring=0.18, bright=0.25), 0.26),
        (0.26, wood(164.81, 0.20, ring=0.060, bright=0.22, thump=0.40, seed=seed + 2), 0.50),
        (0.02, band_noise(0.18, 300, 1400, 0.04, seed + 3, attack=0.006), 0.16),
    ])


def r_monopoly_trade(dur, seed):
    # 交易：纸卡气声 + 一升一降两音木琴与玻璃，交换感。
    return layer(dur, [
        (0.00, band_noise(0.16, 700, 2800, 0.045, seed + 1, attack=0.01), 0.30),
        (0.02, marimba(440.00, 0.26, ring=0.10, bright=0.40, seed=seed + 2), 0.42),
        (0.10, marimba(587.33, 0.26, ring=0.10, bright=0.40, seed=seed + 3), 0.44),
        (0.18, glass(880.00, 0.26, ring=0.12, bright=0.32), 0.26),
        (0.22, glass(659.25, 0.28, ring=0.14, bright=0.30), 0.24),
        (0.00, wood(329.63, 0.12, ring=0.03, bright=0.35, thump=0.25, seed=seed + 4), 0.38),
    ])


def r_monopoly_lose(dur, seed):
    # 失败：金币铃下行（G6-D6-G5）+ 短号角 D4→B3 下行 + 闷陶 + 暖底；与破产的“低鼓爆点”区分。
    return layer(dur, [
        (0.00, glass(1567.98, 0.25, ring=0.10, bright=0.35), 0.30),
        (0.09, glass(1174.66, 0.28, ring=0.12, bright=0.32), 0.32),
        (0.18, glass(783.99, 0.34, ring=0.16, bright=0.28), 0.34),
        (0.02, brass(293.66, 0.35, amp=0.55), 0.40),
        (0.20, brass(246.94, 0.42, amp=0.55), 0.42),
        (0.30, clay(123.47, 0.40, ring=0.13, bright=0.20, thump=0.35, seed=seed + 2), 0.42),
        (0.05, pad([130.81, 164.81], 0.72, amp=0.06, attack=0.09, release=0.30), 1.00),
    ])


def r_monopoly_draw(dur, seed):
    # 和棋：D4-E4 木琴 + D5-E5 玻璃两音，加纸卡气声与暖底，平和对称。
    return layer(dur, [
        (0.00, band_noise(0.16, 700, 2600, 0.045, seed + 1, attack=0.01), 0.22),
        (0.00, glass(587.33, 0.34, ring=0.18, bright=0.30), 0.34),
        (0.14, glass(659.25, 0.36, ring=0.20, bright=0.30), 0.36),
        (0.00, marimba(293.66, 0.34, ring=0.12, bright=0.35, seed=seed + 2), 0.42),
        (0.14, marimba(329.63, 0.36, ring=0.13, bright=0.35, seed=seed + 3), 0.44),
        (0.05, pad([146.83, 196.00], 0.60, amp=0.05, attack=0.08, release=0.25), 1.00),
    ])


# ---- 军旗 ----
def r_junqi_flip(dur, seed):
    # 翻牌/亮牌：短木牌翻面 + 纸气 + 一点玻璃亮光。
    return layer(dur, [
        (0.00, wood(523.25, 0.18, ring=0.030, bright=0.40, thump=0.18, seed=seed + 1), 0.55),
        (0.00, whoosh(0.16, 900, 4200, seed + 2, attack=0.008, tau=0.045, amp=1.0), 0.35),
        (0.055, glass(1318.51, 0.16, ring=0.07, bright=0.22), 0.18),
    ])


def r_junqi_move(dur, seed):
    # 走子：厚实木牌落位（F4）+ 低八度托 + 短布噪声。
    return layer(dur, [
        (0.00, wood(349.23, 0.20, ring=0.045, bright=0.40, thump=0.34, seed=seed + 1), 0.75),
        (0.00, wood(174.61, 0.18, ring=0.060, bright=0.20, thump=0.20, seed=seed + 2), 0.30),
        (0.00, band_noise(0.12, 400, 1800, 0.022, seed + 3, attack=0.002), 0.16),
    ])


def r_junqi_capture(dur, seed):
    # 吃子：双木牌连敲（A4→D4）+ 低陶闷响 + 短噪声。
    return layer(dur, [
        (0.00, wood(440.00, 0.24, ring=0.050, bright=0.55, thump=0.36, seed=seed + 1), 0.80),
        (0.055, wood(293.66, 0.24, ring=0.055, bright=0.40, thump=0.32, seed=seed + 2), 0.62),
        (0.00, clay(110.00, 0.30, ring=0.09, bright=0.22, thump=0.40, seed=seed + 3), 0.40),
        (0.03, band_noise(0.16, 300, 1500, 0.03, seed + 4, attack=0.003), 0.18),
    ])


def r_junqi_engineer(dur, seed):
    # 工兵挖雷：两下轻挖布气 + 排雷成功上行小铃（D5→G5→D6）。
    return layer(dur, [
        (0.00, whoosh(0.16, 250, 1300, seed + 1, attack=0.02, tau=0.045, amp=1.0), 0.50),
        (0.11, whoosh(0.16, 300, 1500, seed + 2, attack=0.02, tau=0.045, amp=1.0), 0.45),
        (0.20, glass(880.00, 0.30, ring=0.16, bright=0.35), 0.30),
        (0.20, marimba(587.33, 0.30, ring=0.10, bright=0.40, seed=seed + 3), 0.45),
        (0.30, glass(1174.66, 0.30, ring=0.18, bright=0.30), 0.25),
    ])


def r_junqi_bomb(dur, seed):
    # 炸弹：低频软爆（62Hz 正弦 + 70–700Hz 带通噪声 + 轻纸裂），不轰头。
    return layer(dur, [
        (0.00, thud(62.00, 0.50, 0.16, 1.00, attack=0.006), 0.90),
        (0.00, band_noise(0.45, 70, 700, 0.13, seed + 1, attack=0.006, order=2), 0.60),
        (0.00, whoosh(0.30, 500, 2200, seed + 2, attack=0.004, tau=0.04, amp=1.0), 0.25),
        (0.04, clay(98.00, 0.35, ring=0.12, bright=0.20, thump=0.40, seed=seed + 3), 0.40),
        (0.14, band_noise(0.20, 1200, 4000, 0.05, seed + 4, attack=0.004), 0.12),
    ])


def r_junqi_flag(dur, seed):
    # 夺旗：轻旗风 + 短号角 G4→C5 + 玻璃星 + 木托。
    return layer(dur, [
        (0.00, whoosh(0.25, 600, 2800, seed + 1, attack=0.02, tau=0.07, amp=1.0), 0.30),
        (0.02, brass(392.00, 0.35, amp=0.60), 0.55),
        (0.17, brass(523.25, 0.42, amp=0.65), 0.55),
        (0.34, glass(1046.50, 0.30, ring=0.18, bright=0.30), 0.25),
        (0.00, clay(196.00, 0.30, ring=0.10, bright=0.25, thump=0.35, seed=seed + 2), 0.35),
    ])


def r_junqi_win(dur, seed):
    # 胜利：鼓点 + 短号角 G4/C5 + 木琴 E5/G5 + 玻璃 C6 + 暖底。
    return layer(dur, [
        (0.00, thud(98.00, 0.35, 0.09, 0.70, attack=0.004), 0.35),
        (0.00, brass(392.00, 0.30, amp=0.60), 0.42),
        (0.12, brass(523.25, 0.30, amp=0.65), 0.45),
        (0.25, marimba(659.25, 0.40, ring=0.14, bright=0.45, seed=seed + 2), 0.50),
        (0.38, marimba(783.99, 0.42, ring=0.15, bright=0.48, seed=seed + 3), 0.52),
        (0.52, glass(1046.50, 0.50, ring=0.25, bright=0.35), 0.28),
        (0.00, pad([130.81, 196.00, 261.63], 1.00, amp=0.07, attack=0.10, release=0.35), 1.00),
    ])


def r_junqi_lose(dur, seed):
    # 失败：低鼓 + 下行短号角 E4→C4 + 闷陶 + 暖底。
    return layer(dur, [
        (0.00, thud(87.00, 0.35, 0.10, 0.80, attack=0.005), 0.45),
        (0.02, brass(329.63, 0.30, amp=0.55), 0.38),
        (0.18, brass(261.63, 0.32, amp=0.55), 0.40),
        (0.34, clay(130.81, 0.40, ring=0.14, bright=0.20, thump=0.32, seed=seed + 2), 0.50),
        (0.05, pad([130.81, 164.81], 0.72, amp=0.06, attack=0.09, release=0.30), 1.00),
    ])


def r_junqi_draw(dur, seed):
    # 和棋：木牌两音 F4→A4 + 短号角 + 暖底，平和对称。
    return layer(dur, [
        (0.00, brass(349.23, 0.30, amp=0.50), 0.42),
        (0.16, brass(440.00, 0.34, amp=0.50), 0.42),
        (0.00, wood(523.25, 0.25, ring=0.040, bright=0.35, thump=0.20, seed=seed + 1), 0.35),
        (0.16, wood(659.25, 0.25, ring=0.040, bright=0.35, thump=0.20, seed=seed + 2), 0.35),
        (0.05, pad([174.61, 220.00], 0.60, amp=0.05, attack=0.08, release=0.25), 1.00),
    ])


# ---- 中国象棋 ----
def r_xiangqi_move(dur, seed):
    # 走子：檀木落盘（D5）+ 低盘共鸣（D3）+ 短布声。
    return layer(dur, [
        (0.00, wood(587.33, 0.22, ring=0.055, bright=0.42, thump=0.38, seed=seed + 1), 0.75),
        (0.00, wood(146.83, 0.20, ring=0.070, bright=0.18, thump=0.25, seed=seed + 2), 0.32),
        (0.00, band_noise(0.14, 450, 1900, 0.024, seed + 3, attack=0.002), 0.15),
    ])


def r_xiangqi_capture(dur, seed):
    # 吃子：檀木双击（E5→G4）+ 低陶 + 短噪声。
    return layer(dur, [
        (0.00, wood(659.25, 0.24, ring=0.050, bright=0.60, thump=0.40, seed=seed + 1), 0.78),
        (0.06, wood(392.00, 0.26, ring=0.070, bright=0.45, thump=0.36, seed=seed + 2), 0.62),
        (0.00, clay(116.54, 0.30, ring=0.10, bright=0.22, thump=0.42, seed=seed + 3), 0.42),
        (0.045, band_noise(0.18, 280, 1500, 0.035, seed + 4, attack=0.003), 0.20),
    ])


def r_xiangqi_check(dur, seed):
    # 将军：低鼓 + 玻璃 A5/Bb5 小二度紧张二音 + 木托 + D6 一点。
    return layer(dur, [
        (0.00, thud(82.41, 0.35, 0.09, 0.80, attack=0.005), 0.50),
        (0.00, glass(880.00, 0.40, ring=0.20, bright=0.40), 0.45),
        (0.10, glass(932.33, 0.42, ring=0.22, bright=0.42), 0.48),
        (0.00, wood(220.00, 0.30, ring=0.060, bright=0.30, thump=0.30, seed=seed + 1), 0.35),
        (0.20, glass(1174.66, 0.30, ring=0.18, bright=0.30), 0.22),
    ])


def r_xiangqi_checkmate(dur, seed):
    # 将死：深磬 A2 + 低鼓 + 下行拨弦 D4→A3→F#3，一锤定音。
    return layer(dur, [
        (0.00, gong(110.00, 0.90, amp=0.70, seed=seed + 1), 0.55),
        (0.00, thud(55.00, 0.60, 0.20, 0.80, attack=0.008), 0.45),
        (0.10, pluck(293.66, 0.50, ring=0.22, bright=0.35, seed=seed + 2), 0.50),
        (0.30, pluck(220.00, 0.55, ring=0.24, bright=0.32, seed=seed + 3), 0.50),
        (0.52, pluck(185.00, 0.50, ring=0.28, bright=0.28, seed=seed + 4), 0.45),
    ])


def r_xiangqi_win(dur, seed):
    # 胜利：G4-A4-C5-D5-G5 五声上行拨弦 + 木琴 + 高八度玻璃 + 暖底 + 星屑。
    notes = [(0.00, 392.00), (0.11, 440.00), (0.22, 523.25), (0.33, 587.33), (0.46, 783.99)]
    ev = []
    for i, (at, f) in enumerate(notes):
        ev.append((at, pluck(f, 0.50, ring=0.17, bright=0.55, seed=seed + i), 0.55))
        ev.append((at, marimba(f, 0.40, ring=0.12, bright=0.35, seed=seed + 10 + i), 0.28))
        ev.append((at, glass(f * 2, 0.40, ring=0.14, bright=0.20), 0.12))
    ev.append((0.00, pad([130.81, 196.00, 261.63], 1.00, amp=0.07, attack=0.10, release=0.35), 1.00))
    ev.append((0.46, glass(1567.98, 0.50, ring=0.22, bright=0.25), 0.15))
    return layer(dur, ev)


def r_xiangqi_lose(dur, seed):
    # 失败：E4→D4→A3 下行拨弦 + 低陶 + 暖底。
    return layer(dur, [
        (0.00, pluck(329.63, 0.45, ring=0.20, bright=0.35, seed=seed + 1), 0.50),
        (0.17, pluck(293.66, 0.45, ring=0.20, bright=0.32, seed=seed + 2), 0.48),
        (0.35, pluck(220.00, 0.48, ring=0.24, bright=0.28, seed=seed + 3), 0.48),
        (0.00, clay(110.00, 0.45, ring=0.14, bright=0.20, thump=0.35, seed=seed + 4), 0.35),
        (0.05, pad([130.81, 164.81], 0.72, amp=0.06, attack=0.09, release=0.30), 1.00),
    ])


def r_xiangqi_draw(dur, seed):
    # 和棋：E5-G5 玻璃两音 + A4-C5 拨弦，加暖底。
    return layer(dur, [
        (0.00, glass(659.25, 0.40, ring=0.20, bright=0.30), 0.38),
        (0.16, glass(783.99, 0.42, ring=0.22, bright=0.30), 0.38),
        (0.00, pluck(440.00, 0.40, ring=0.18, bright=0.35, seed=seed + 1), 0.40),
        (0.16, pluck(523.25, 0.42, ring=0.20, bright=0.35, seed=seed + 2), 0.42),
        (0.05, pad([196.00, 261.63], 0.60, amp=0.05, attack=0.08, release=0.25), 1.00),
    ])


def r_xiangqi_invalid(dur, seed):
    # 非法：低木双响 G3→D#3（下行大三度）+ 短带通噪声，闷而短、不用蜂鸣。
    return layer(dur, [
        (0.00, wood(196.00, 0.14, ring=0.035, bright=0.25, thump=0.30, seed=seed + 1), 0.65),
        (0.065, wood(155.56, 0.15, ring=0.040, bright=0.22, thump=0.30, seed=seed + 2), 0.60),
        (0.00, band_noise(0.12, 250, 1100, 0.025, seed + 3, attack=0.002), 0.18),
    ])


RECIPES = {
    "airplane_roll": r_airplane_roll, "airplane_move": r_airplane_move, "airplane_takeoff": r_airplane_takeoff,
    "airplane_jump": r_airplane_jump, "airplane_crash": r_airplane_crash, "airplane_arrive": r_airplane_arrive,
    "airplane_win": r_airplane_win, "airplane_lose": r_airplane_lose, "airplane_draw": r_airplane_draw,
    "monopoly_roll": r_monopoly_roll, "monopoly_buy": r_monopoly_buy, "monopoly_build": r_monopoly_build,
    "monopoly_rent": r_monopoly_rent, "monopoly_card": r_monopoly_card, "monopoly_auction": r_monopoly_auction,
    "monopoly_bankrupt": r_monopoly_bankrupt, "monopoly_win": r_monopoly_win, "monopoly_jail": r_monopoly_jail,
    "monopoly_trade": r_monopoly_trade, "monopoly_lose": r_monopoly_lose, "monopoly_draw": r_monopoly_draw,
    "junqi_flip": r_junqi_flip, "junqi_move": r_junqi_move, "junqi_capture": r_junqi_capture,
    "junqi_engineer": r_junqi_engineer, "junqi_bomb": r_junqi_bomb, "junqi_flag": r_junqi_flag,
    "junqi_win": r_junqi_win, "junqi_lose": r_junqi_lose, "junqi_draw": r_junqi_draw,
    "xiangqi_move": r_xiangqi_move, "xiangqi_capture": r_xiangqi_capture, "xiangqi_check": r_xiangqi_check,
    "xiangqi_checkmate": r_xiangqi_checkmate, "xiangqi_win": r_xiangqi_win, "xiangqi_lose": r_xiangqi_lose,
    "xiangqi_draw": r_xiangqi_draw, "xiangqi_invalid": r_xiangqi_invalid,
}


# =====================================================================================
# 四、质检（ffprobe 容器 + ffmpeg 解码统计 + 旧 55 哈希 + 波形图）
# =====================================================================================
def ffprobe_json(path):
    b, env = ffmpeg_bin("ffprobe")
    p = subprocess.run([b, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    if p.returncode != 0:
        raise RuntimeError(p.stderr.decode("utf-8", "replace"))
    return json.loads(p.stdout.decode("utf-8"))


def wav_stats(path):
    with wave.open(str(path), "rb") as w:
        ch, sw, sr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    x = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    rms = math.sqrt(float(np.mean(x * x))) if len(x) else 0.0
    return {"channels": ch, "sampwidth": sw, "sr": sr, "frames": n, "duration": round(n / sr, 4),
            "peak_db": round(db(peak), 2), "rms_db": round(db(rms), 2),
            "dc": float(np.mean(x)) if len(x) else 0.0,
            "clip_samples": int(np.sum(np.abs(x) >= 0.9999)), "max_abs": peak}


def edge_metrics(x):
    n = max(1, int(SR * 0.003))
    return {"head_peak_db": round(db(float(np.max(np.abs(x[:n])))), 2),
            "tail_peak_db": round(db(float(np.max(np.abs(x[-n:])))), 2),
            "first_abs": float(abs(x[0])), "last_abs": float(abs(x[-1]))}


def old_mp3_hashes():
    """旧 55 个 = 仓库 sfx/ 下除本阶段 4 个新游戏目录外的全部 MP3。"""
    out = {}
    for p in sorted((REPO_ROOT / "sfx").rglob("*.mp3")):
        rel = p.relative_to(REPO_ROOT).as_posix()
        parts = rel.split("/")
        if len(parts) == 3 and parts[0] == "sfx" and parts[1] not in NEW_GAMES:
            out[rel] = sha256_file(p)
    return out


def read_hash_file(path):
    out = {}
    if Path(path).exists():
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            h, name = line.split(None, 1)
            out[name.strip()] = h
    return out


def old_hash_report(qa_dir):
    before_path = qa_dir / "old55-before.sha256"
    after_path = qa_dir / "old55-after.sha256"
    before = read_hash_file(before_path)
    if not before:
        before = old_mp3_hashes()
        before_path.write_text("".join(f"{v}  {k}\n" for k, v in before.items()), encoding="utf-8")
    after = old_mp3_hashes()
    after_path.write_text("".join(f"{v}  {k}\n" for k, v in after.items()), encoding="utf-8")
    mismatches = []
    for name, h in before.items():
        if after.get(name) != h:
            mismatches.append({"file": name, "before": h, "after": after.get(name)})
    extra = sorted(set(after) - set(before))
    rep = {"old_tracks": len(before), "count_ok": len(before) == 55, "unchanged": not mismatches and not extra,
           "mismatches": mismatches, "unexpected_old_like_files": extra,
           "before_sha256": "qa/old55-before.sha256", "after_sha256": "qa/old55-after.sha256"}
    (qa_dir / "old55_check.json").write_text(json.dumps(rep, ensure_ascii=False, indent=2), encoding="utf-8")
    return rep


def make_waveform_sheet(rows, accent_hex, title, out_path, game_id):
    """用 Pillow 画每款游戏的波形/峰值/响度联络表（仅本地文件）。"""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except Exception as e:  # Pillow 缺失时不阻塞音频质检
        print("WARN: Pillow unavailable, skip waveform:", e)
        return
    def hexrgb(h):
        h = h.lstrip("#")
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    accent = hexrgb(accent_hex)
    font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    try:
        f_title = ImageFont.truetype(font_path, 26)
        f_id = ImageFont.truetype(font_path, 15)
        f_small = ImageFont.truetype(font_path, 11)
    except Exception:
        f_title = ImageFont.load_default(); f_id = ImageFont.load_default(); f_small = ImageFont.load_default()
    cols = 2
    cell_w, cell_h = 470, 132
    margin, header, gap = 28, 74, 10
    nrows = (len(rows) + cols - 1) // cols
    W = margin * 2 + cols * cell_w + gap
    H = header + nrows * cell_h + margin
    img = Image.new("RGB", (W, H), (18, 14, 27))
    d = ImageDraw.Draw(img)
    d.text((margin, 22), title, font=f_title, fill=(247, 241, 232))
    d.text((W - margin - 330, 32), "waveform / peak / RMS (decoded MP3)", font=f_small, fill=(160, 150, 185))
    for i, r in enumerate(rows):
        cx = margin + (i % cols) * (cell_w + gap)
        cy = header + (i // cols) * cell_h
        d.rounded_rectangle([cx, cy, cx + cell_w, cy + cell_h - 10], radius=12, fill=(27, 20, 41), outline=(64, 52, 86))
        dec = r["decoded"]
        d.text((cx + 12, cy + 8), r["id"], font=f_id, fill=(255, 226, 160))
        d.text((cx + 12, cy + 28), f"{dec['duration_s']:.2f}s · peak {dec['peak_db']:.1f} dBFS · rms {dec['rms_db']:.1f} dBFS · gain {r['gain']}",
               font=f_small, fill=(184, 174, 203))
        x0, x1 = cx + 14, cx + cell_w - 14
        y_mid = cy + 82
        half = 26
        d.line([x0, y_mid, x1, y_mid], fill=(58, 48, 80), width=1)
        pcm = r["_pcm"]
        step = max(1, len(pcm) // max(1, (x1 - x0)))
        for px in range(x0, x1):
            s = pcm[(px - x0) * step: (px - x0 + 1) * step]
            if len(s) == 0:
                break
            lo, hi = float(np.min(s)), float(np.max(s))
            d.line([px, y_mid - hi * half, px, y_mid - lo * half], fill=accent, width=1)
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path)


def build_qa(evidence_root, manifest):
    qa_dir = evidence_root / "qa"
    qa_dir.mkdir(parents=True, exist_ok=True)
    rows, failures = [], []

    def fail(msg):
        failures.append(msg)

    by_game = {g: [] for g in NEW_GAMES}
    total_mp3 = 0
    for t in manifest["tracks"]:
        mp3 = evidence_root / t["file"]
        wav = evidence_root / t["master"]
        if not mp3.exists():
            fail("missing mp3 " + t["file"]); continue
        if not wav.exists():
            fail("missing master " + t["master"]); continue
        total_mp3 += mp3.stat().st_size
        pr = ffprobe_json(mp3)
        streams = [s for s in pr["streams"] if s.get("codec_type") == "audio"]
        if len(streams) != 1:
            fail(f"{t['file']}: audio streams != 1"); continue
        s = streams[0]; fmt = pr["format"]
        info = {"codec": s.get("codec_name"), "channels": s.get("channels"),
                "sample_rate": int(s.get("sample_rate", 0)), "bit_rate": int(s.get("bit_rate", 0)),
                "stream_duration": float(s.get("duration", 0)), "format_duration": float(fmt.get("duration", 0)),
                "format_bit_rate": int(fmt.get("bit_rate", 0)), "size_bytes": mp3.stat().st_size}
        if info["codec"] != "mp3": fail(f"{t['file']}: codec {info['codec']}")
        if info["channels"] != 1: fail(f"{t['file']}: channels {info['channels']}")
        if info["sample_rate"] != 44100: fail(f"{t['file']}: sr {info['sample_rate']}")
        if info["bit_rate"] != 128000: fail(f"{t['file']}: stream bitrate {info['bit_rate']} != 128000")
        pcm = decode_mp3_to_pcm(mp3)
        st = stats_of(pcm)
        dec = {"duration_s": round(len(pcm) / SR, 3), **{k: (round(v, 6) if k == "dc" else v) for k, v in st.items()}}
        ed = edge_metrics(pcm)
        # 与第一阶段同样的阈值：峰值留余量、统一 RMS、无直流、时长贴合、首尾无爆音
        if dec["peak_db"] > -1.0: fail(f"{t['file']}: peak {dec['peak_db']} dBFS > -1")
        if dec["rms_db"] < -20.0 or dec["rms_db"] > -18.0: fail(f"{t['file']}: rms {dec['rms_db']} outside -20..-18")
        if abs(dec["dc"]) > 1e-3: fail(f"{t['file']}: DC {dec['dc']}")
        if not (-0.04 <= (dec["duration_s"] - float(t["dur"])) <= 0.06):
            fail(f"{t['file']}: duration {dec['duration_s']} vs {t['dur']}")
        if not (0.15 <= float(t["dur"]) <= 1.2): fail(f"{t['file']}: nominal dur {t['dur']} outside 0.15–1.2")
        if ed["head_peak_db"] > -8.0 or ed["head_peak_db"] > dec["peak_db"] - 3.0 or ed["tail_peak_db"] > -20.0:
            fail(f"{t['file']}: edge peak {ed} (peak {dec['peak_db']})")
        if abs(ed["first_abs"]) > 0.01 or abs(ed["last_abs"]) > 0.01: fail(f"{t['file']}: edge sample {ed}")
        clip_samples = int(np.sum(np.abs(pcm) >= 0.9999))
        if clip_samples: fail(f"{t['file']}: decoded clip samples {clip_samples}")
        ws = wav_stats(wav)
        if ws["channels"] != 1 or ws["sampwidth"] != 2 or ws["sr"] != 44100: fail(f"{t['file']}: wav format")
        if ws["peak_db"] > -1.0 or ws["clip_samples"] > 0: fail(f"{t['file']}: wav peak/clip {ws['peak_db']}/{ws['clip_samples']}")
        if ws["duration"] and abs(ws["duration"] - float(t["dur"])) > 0.01: fail(f"{t['file']}: wav duration {ws['duration']} vs {t['dur']}")
        if sha256_file(mp3) != t.get("sha256"): fail(f"{t['file']}: sha256 differs from manifest")
        row = {"id": t["id"], "game": t["game"], "file": t["file"], "title": t["title"], "gain": t["gain"],
               "nominal_dur": t["dur"], "probe": info, "decoded": dec, "edges": ed,
               "wav": ws, "clip_samples": clip_samples, "_pcm": pcm}
        rows.append(row)
        by_game[t["game"]].append(row)

    # 串烧
    aud = manifest["audition"]
    aud_mp3 = evidence_root / aud["file"]
    aud_pcm = decode_mp3_to_pcm(aud_mp3)
    aud_st = stats_of(aud_pcm)
    aud_with = {"duration_s": round(len(aud_pcm) / SR, 3), **{k: (round(v, 6) if k == "dc" else v) for k, v in aud_st.items()}}
    aud_ed = edge_metrics(aud_pcm)
    aud_probe = ffprobe_json(aud_mp3)
    aud_s = [s for s in aud_probe["streams"] if s.get("codec_type") == "audio"][0]
    aud_info = {"codec": aud_s.get("codec_name"), "channels": aud_s.get("channels"),
                "sample_rate": int(aud_s.get("sample_rate", 0)), "bit_rate": int(aud_s.get("bit_rate", 0)),
                "format_duration": float(aud_probe["format"].get("duration", 0)),
                "size_bytes": aud_mp3.stat().st_size, "decoded": aud_with, "edges": aud_ed}
    if aud_info["channels"] != 1 or aud_info["sample_rate"] != 44100: fail("audition format")
    if aud_info["bit_rate"] != 128000: fail("audition bitrate")
    if aud_with["peak_db"] > -1.0: fail(f"audition peak {aud_with['peak_db']}")
    if abs(aud_with["dc"]) > 5e-4: fail(f"audition DC {aud_with['dc']}")
    if not (20.0 <= aud_with["duration_s"] <= 45.0): fail(f"audition duration {aud_with['duration_s']} outside 20–45")
    total_mp3 += aud_mp3.stat().st_size

    old_rep = old_hash_report(qa_dir)
    if not old_rep["unchanged"] or not old_rep["count_ok"]:
        fail("old 55 mp3 hash check failed: " + json.dumps(old_rep, ensure_ascii=False)[:300])

    # 波形图（每款一张）
    for g in NEW_GAMES:
        grp = next(x for x in GROUPS if x["id"] == g)
        make_waveform_sheet(by_game[g], grp["accent"], f"{g} — phase 2 exclusive SFX", qa_dir / f"waveforms-{g}.png", g)

    rms_vals = [r["decoded"]["rms_db"] for r in rows]
    peak_vals = [r["decoded"]["peak_db"] for r in rows]
    durs = [r["decoded"]["duration_s"] for r in rows]
    report = {
        "pack": manifest["pack"], "generated": GENERATED,
        "checked": "local ffprobe + ffmpeg decode + numpy analysis + Pillow waveform",
        "summary": {
            "tracks": len(rows), "failures": failures,
            "mp3_total_bytes_incl_audition": total_mp3,
            "mp3_total_kib": round(total_mp3 / 1024, 1),
            "rms_min_db": min(rms_vals), "rms_max_db": max(rms_vals),
            "rms_spread_db": round(max(rms_vals) - min(rms_vals), 3),
            "peak_max_db": max(peak_vals), "duration_min_s": min(durs), "duration_max_s": max(durs),
            "nominal_duration_range": [min(float(t["dur"]) for t in manifest["tracks"]), max(float(t["dur"]) for t in manifest["tracks"])],
            "max_nominal_duration_ok": all(0.15 <= float(t["dur"]) <= 1.2 for t in manifest["tracks"]),
            "all_44100": all(r["probe"]["sample_rate"] == 44100 for r in rows),
            "all_mono": all(r["probe"]["channels"] == 1 for r in rows),
            "all_128kbps": all(r["probe"]["bit_rate"] == 128000 for r in rows),
            "all_no_clipping": all(r["clip_samples"] == 0 and r["wav"]["clip_samples"] == 0 for r in rows),
            "audition": aud_info,
            "old55": old_rep,
        },
        "tracks": [{k: v for k, v in r.items() if k != "_pcm"} for r in rows],
    }
    (qa_dir / "audio_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"QA: tracks={len(rows)} failures={len(failures)} rms={min(rms_vals):.2f}..{max(rms_vals):.2f} dBFS "
          f"peak_max={max(peak_vals):.2f} dBFS dur={min(durs):.2f}..{max(durs):.2f}s "
          f"audition={aud_with['duration_s']}s peak={aud_with['peak_db']} old55_unchanged={old_rep['unchanged']}")
    if failures:
        for f in failures[:40]:
            print(" FAIL:", f)
        raise SystemExit(1)
    return report


# =====================================================================================
# 五、证据 pack：preview.html / manifest.json / README.md / LICENSE.txt
# =====================================================================================
PREVIEW_CSS = """
:root{
  --bg:#120e1b; --panel:#1b1429; --panel2:#211932; --ink:#f7f1e8; --muted:#b8aecb;
  --gold:#ffd88a; --line:rgba(255,255,255,.12); --softline:rgba(255,255,255,.075);
  --radius:20px;
  --font: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
  color-scheme: dark;
}
@media (prefers-color-scheme: light){
  :root{ --bg:#f7f2e8; --panel:#fffdf8; --panel2:#f3ecdd; --ink:#2a2233; --muted:#6c6179;
         --gold:#9a6b13; --line:rgba(42,34,51,.14); --softline:rgba(42,34,51,.08); color-scheme: light; }
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%; scroll-behavior:smooth}
body{margin:0; min-height:100vh; color:var(--ink); font-family:var(--font); line-height:1.55;
  background:
    radial-gradient(1000px 560px at 6% -10%, rgba(124,92,191,.42), transparent 62%),
    radial-gradient(820px 480px at 102% 2%, rgba(255,190,120,.16), transparent 64%),
    radial-gradient(700px 620px at 50% 106%, rgba(255,143,178,.10), transparent 62%),
    var(--bg);
  background-attachment:fixed; overflow-x:clip;}
@media (prefers-color-scheme: light){
  body{background:
    radial-gradient(1000px 560px at 6% -10%, rgba(185,162,255,.30), transparent 62%),
    radial-gradient(820px 480px at 102% 2%, rgba(255,200,120,.22), transparent 64%),
    var(--bg);}
}
a{color:var(--gold)}
.wrap{width:min(1120px,100%); margin:0 auto; padding:26px 18px 64px}
.eyebrow{display:inline-flex; align-items:center; gap:8px; font-size:11px; letter-spacing:.16em; font-weight:750; color:var(--gold); text-transform:uppercase}
.eyebrow .sp{display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--gold); box-shadow:0 0 14px rgba(255,216,138,.7)}
h1{margin:10px 0 10px; font-size:clamp(27px,4.6vw,44px); line-height:1.12; letter-spacing:-.025em; font-weight:850; text-wrap:balance}
h1 em{font-style:normal; color:var(--gold); white-space:nowrap}
.lede{margin:0; max-width:860px; color:var(--muted); font-size:14.5px; line-height:1.75}
.pills{display:flex; flex-wrap:wrap; gap:8px; margin-top:14px}
.pill{font-size:12px; line-height:1.3; padding:5px 10px; border-radius:999px; border:1px solid var(--line); background:rgba(128,128,128,.08); white-space:nowrap}
.notice{margin:16px 0 0; padding:12px 14px; border-radius:16px; border:1px solid rgba(255,216,138,.28); border-left:3px solid var(--gold); background:rgba(255,216,138,.07); color:var(--ink); font-size:13px; line-height:1.7}
.notice strong{color:var(--gold)}
.audition{margin:18px 0 0; padding:14px 16px; border-radius:var(--radius); border:1px solid var(--line); background:var(--panel); display:flex; flex-wrap:wrap; gap:12px; align-items:center}
.audition audio{flex:1 1 320px; min-width:220px; height:40px}
.links{display:flex; flex-wrap:wrap; gap:8px}
.link{display:inline-flex; align-items:center; min-height:38px; padding:5px 12px; border-radius:11px; border:1px solid var(--line); background:rgba(128,128,128,.07); color:var(--ink); font-size:12.5px; text-decoration:none; font-weight:650; white-space:nowrap}
.link:hover{background:rgba(128,128,128,.14)}
a:focus-visible,audio:focus-visible{outline:2px solid var(--gold); outline-offset:2px}
.group{margin:30px 0 0; scroll-margin-top:16px}
.group-head{padding:0 2px 12px; border-bottom:1px solid var(--line); margin-bottom:12px}
.group-kicker{font-size:11px; letter-spacing:.14em; text-transform:uppercase; font-weight:750; color:var(--accent)}
.group h2{margin:4px 0 4px; font-size:clamp(21px,3vw,28px); line-height:1.2; letter-spacing:-.01em}
.group-sub{margin:0; color:var(--muted); font-size:13.5px; line-height:1.65; max-width:880px}
.group-meta{display:inline-flex; gap:6px; align-items:center; margin-left:8px; font-size:11.5px; color:var(--muted); font-weight:600; vertical-align:middle}
.track{display:flex; flex-wrap:wrap; gap:10px 18px; align-items:center; padding:13px 14px; margin:9px 0; border-radius:16px; border:1px solid var(--softline); background:var(--panel); border-left:3px solid var(--accent)}
.track-main{flex:1 1 420px; min-width:240px}
.track-title{display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:0; font-size:15.5px; font-weight:750; line-height:1.35}
.track-id{font-family:var(--mono); font-size:11.5px; font-weight:600; color:var(--accent); background:rgba(128,128,128,.12); border-radius:7px; padding:2px 6px}
.role{font-size:11px; font-weight:700; color:var(--muted); border:1px solid var(--line); border-radius:999px; padding:2px 8px}
.track-desc{margin:5px 0 0; color:var(--muted); font-size:12.5px; line-height:1.65}
.track-trigger{margin:3px 0 0; color:var(--muted); font-size:11.5px; line-height:1.55; opacity:.92}
.track-side{flex:0 1 300px; min-width:210px}
.track-side audio{width:100%; height:36px}
.track-meta{display:flex; flex-wrap:wrap; gap:4px 10px; margin:6px 0 0; color:var(--muted); font-family:var(--mono); font-size:10.5px; line-height:1.5}
.track-meta b{color:var(--ink); font-weight:600}
.foot{margin-top:40px; padding-top:18px; border-top:1px solid var(--line); color:var(--muted); font-size:12px; line-height:1.8}
.foot p{margin:4px 0}
code{font-family:var(--mono); font-size:.92em}
@media (max-width:560px){
  .wrap{padding:18px 12px 44px}
  .track{padding:11px 12px; border-radius:14px}
  .track-side{flex-basis:100%}
}
"""


def build_preview(manifest):
    groups = {g["id"]: g for g in GROUPS}
    parts = []
    for gid in NEW_GAMES:
        g = groups[gid]
        trs = [t for t in manifest["tracks"] if t["game"] == gid]
        rows = []
        for t in trs:
            rows.append(
                '<article class="track" id="t-' + t["id"].replace("/", "-") + '" data-id="' + t["id"] + '">'
                '<div class="track-main">'
                '<h3 class="track-title"><span class="track-id">' + t["id"] + '</span>' + t["title"] +
                '<span class="role">' + t["role"] + '</span></h3>'
                '<p class="track-desc">' + t["desc"] + '</p>'
                '<p class="track-trigger">触发：' + t["trigger"] + '</p>'
                '</div>'
                '<div class="track-side">'
                '<audio controls preload="none" src="' + t["file"] + '" aria-label="试听 ' + t["id"] + ' ' + t["title"] + '"></audio>'
                '<div class="track-meta"><span>gain <b>' + f'{t["gain"]:.2f}' + '</b></span>'
                '<span>时长 <b>' + f'{t["duration_s"]:.2f}' + 's</b></span>'
                '<span>峰值 <b>' + f'{t["peak_db"]:.1f}' + ' dBFS</b></span>'
                '<span>RMS <b>' + f'{t["rms_db"]:.1f}' + ' dBFS</b></span>'
                '<span>CC0 / 站点自有</span></div>'
                '</div></article>'
            )
        parts.append(
            '<section class="group" id="' + gid + '" style="--accent:' + g["accent"] + '" aria-labelledby="h-' + gid + '">'
            '<div class="group-head">'
            '<div class="group-kicker">' + g["en"] + ' · ' + str(len(trs)) + ' 个新音</div>'
            '<h2 id="h-' + gid + '">' + g["name"] + '<span class="group-meta">' + g["subtitle"] + '</span></h2>'
            '<p class="group-sub">' + g["summary"] + '</p>'
            '</div>' + "".join(rows) + '</section>'
        )
    total = len(manifest["tracks"])
    html_doc = (
        '<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
        '<meta name="color-scheme" content="dark light">\n<link rel="icon" href="data:,">\n'
        '<title>新 4 款专属原创音效 · 试听包（第二阶段） · 毛毛的网站</title>\n'
        '<meta name="description" content="飞机棋 / 大富翁 / 军旗 / 中国象棋 专属原创合成音效试听包：' + str(total) + ' 个数学合成新音，旧 55 个音效包保持不动。">\n'
        '<style>' + PREVIEW_CSS + '</style>\n</head>\n<body>\n<div class="wrap">\n'
        '<header class="hero">\n'
        '<div class="eyebrow"><span class="sp"></span>Mini Games · Original Synth SFX · Phase 2</div>\n'
        '<h1>新 4 款游戏的<em>专属原创音效</em></h1>\n'
        '<p class="lede">飞机棋、大富翁、军旗、中国象棋各有一整套专属音效：' + str(total) +
        ' 个从零数学合成的新声音（软陶 / 木质 / 玻璃 / 金币铃 / 短号角 / 檀木 / 玉磬），全部 mono 44.1 kHz、128 kbps MP3，'
        '时长 0.15–1.2 s；不使用任何采样、录音、现成音效库、版权音或 AI 音频。旧试听包 v2 的 55 个音与旧 manifest 原样保留、不重生成。</p>\n'
        '<div class="pills"><span class="pill">' + str(total) + ' 个新音 · 4 款游戏</span><span class="pill">44.1 kHz · mono · 128 kbps</span>'
        '<span class="pill">gain 0.56–0.86</span><span class="pill">RMS 目标 −18.5 dBFS</span><span class="pill">CC0 + 站点自有</span>'
        '<span class="pill">旧 55 个哈希校验未变</span></div>\n'
        '<div class="notice"><strong>范围：</strong>这是第二阶段新 pack（试听 + 证据），生产目录只新增 <code>sfx/{airplane,monopoly,junqi,xiangqi}/*.mp3</code> 与 <code>js/game-sfx.js</code> 的 GAINS 新表。'
        '飞机棋 / 军旗 / 中国象棋页面已接入；<strong>大富翁页面接入待 root 统一修改</strong>（映射清单见 README 与交付报告）。</div>\n'
        '<div class="audition"><audio controls preload="metadata" src="audition-all.mp3" aria-label="全部新音串烧试听"></audio>'
        '<div class="links"><a class="link" href="manifest.json">manifest.json</a><a class="link" href="README.md">README.md</a>'
        '<a class="link" href="qa/audio_report.json">QA 音频报告</a><a class="link" href="LICENSE.txt">许可</a>'
        '<a class="link" href="qa/old55_check.json">旧 55 校验</a></div></div>\n'
        '</header>\n' + "\n".join(parts) + '\n'
        '<footer class="foot">\n'
        '<p><strong>旧包：</strong><code>site-sfx-v2-20261228/</code>（55 个音、旧 manifest、旧 preview、旧串烧）未被本阶段修改；本包 <code>qa/old55-before.sha256</code> 与 <code>qa/old55-after.sha256</code> 对比一致。</p>\n'
        '<p><strong>生成：</strong><code>python3 scripts/generate_game_sfx.py</code>（仓库根目录；固定随机种子 20261229，可复现全部 MP3 / 母版 / 串烧 / manifest / 本页）。</p>\n'
        '<p><strong>质检：</strong>ffprobe 容器参数 + ffmpeg 解码后的峰值 / RMS / 直流 / 首尾淡入 / 削波 / 时长；波形图见 <code>qa/waveforms-*.png</code>，逐音数据见 <code>qa/audio_report.json</code>。</p>\n'
        '<p><strong>未验证：</strong>真实扬声器/耳机出声、真机浏览器手势与联机双设备实测；本页与证据为本地合成/本地质检结果。</p>\n'
        '<p>毛毛的网站 · 新 4 款专属音效试听包（第二阶段，' + GENERATED + '） · CC0 1.0 + 站点自有许可。</p>\n'
        '</footer>\n</div>\n</body>\n</html>\n'
    )
    return html_doc


def build_readme(manifest, qa_report, old_rep):
    groups = {g["id"]: g for g in GROUPS}
    lines = []
    A = lines.append
    A("# 毛毛的网站 · 新 4 款游戏专属原创音效试听包（第二阶段 2026-12-29）")
    A("")
    A("本目录是**第二阶段新 pack**：飞机棋 / 大富翁 / 军旗 / 中国象棋 的专属原创合成音效，共 **%d 个**。" % len(manifest["tracks"]))
    A("全部声音由仓库脚本 [`scripts/generate_game_sfx.py`](../../maomao1OvO1.github.io/scripts/generate_game_sfx.py) 从零数学合成（固定随机种子 `20261229`），")
    A("不使用任何采样、录音、现成音乐/音效库、游戏/影视/系统音效、版权音或 AI 音乐/音频生成模型；不含人声/TTS。")
    A("")
    A("- 范围：飞机棋、大富翁、军旗、中国象棋（新 4 款）专属事件。")
    A("- 未改动：旧试听包 `site-sfx-v2-20261228/`（55 个音、旧 manifest、旧 preview、旧串烧）、旧 55 个生产 MP3、旧游戏音效。")
    A("- 旧 55 个哈希校验：**%s**（%d 个；`qa/old55-before.sha256` vs `qa/old55-after.sha256`，详见 `qa/old55_check.json`）。" % ("未变" if old_rep["unchanged"] and old_rep["count_ok"] else "有变化，请查看 qa/old55_check.json", old_rep["old_tracks"]))
    A("- 生产目录只新增 `sfx/{airplane,monopoly,junqi,xiangqi}/*.mp3`；仓库 `sfx/` 原先没有 manifest，因此没有生产 manifest 需要追加。")
    A("")
    A("## 一、目录结构")
    A("")
    A("```")
    A("site-phase2-20261229/sfx/")
    A("├── sfx/<game>/<event>.mp3        %d 个新音（mono 44.1kHz 128kbps，与仓库生产文件字节一致）" % len(manifest["tracks"]))
    A("├── masters/<game>/<event>.wav    16-bit mono 44.1kHz 母版（TPDF dither）")
    A("├── audition-all.mp3              全部新音串烧（间隔 %.2fs，无旁白）" % AUDITION_GAP)
    A("├── masters/audition-all.wav      串烧母版")
    A("├── manifest.json                 新 pack 清单 + 旧 55 项元数据副本（旧项未改）")
    A("├── preview.html                  试听页（暗/亮随系统，无外部资源，无 JS）")
    A("├── LICENSE.txt                   原创合成声明 + CC0 / 站点自有许可")
    A("├── README.md                     本文件")
    A("└── qa/                           audio_report.json / waveforms-*.png / old55*.sha256 / old55_check.json / 页面与试听页验证产物")
    A("```")
    A("")
    A("试听：在本目录运行 `python3 -m http.server 3000 --bind 127.0.0.1`，打开 `http://127.0.0.1:3000/preview.html`。")
    A("")
    A("## 二、新事件清单")
    A("")
    for gid in NEW_GAMES:
        g = groups[gid]
        trs = [t for t in manifest["tracks"] if t["game"] == gid]
        A("### %s（%s）— %d 个" % (g["name"], g["en"], len(trs)))
        A("")
        A("| 事件 | 标题 | 角色 | 时长 | gain | 峰值 | RMS | 说明 / 触发 |")
        A("| --- | --- | --- | --- | --- | --- | --- | --- |")
        for t in trs:
            A("| `%s` | %s | %s | %.2fs | %.2f | %.2f dBFS | %.2f dBFS | %s 触发：%s |" % (
                t["id"], t["title"], t["role"], t["dur"], t["gain"], t["peak_db"], t["rms_db"], t["desc"], t["trigger"]))
        A("")
    A("## 三、生产接入（仓库改动）")
    A("")
    A("- `sfx/{airplane,monopoly,junqi,xiangqi}/<event>.mp3`：新增 %d 个文件；旧 55 个未改。" % len(manifest["tracks"]))
    A("- `js/game-sfx.js`：只在 `GAINS` 增加 4 个游戏的专属事件增益（按 manifest `gain`），旧表/旧事件/静音/首次手势/池/限流逻辑不动；预载仍由各页 `GameSFX.preload([...])` 显式列出。")
    A("- `games/airplane.html`：音效调用改为 `airplane/roll|move|takeoff|jump|crash|arrive|win|lose|draw`，预载表替换；联机由服务端 room 变化触发（`hasRoll` / `playActionSfx`），重连基线不补播；通用 `common/ui-click|toggle|error` 按钮保留。")
    A("- `games/junqi.html`：音效调用改为 `junqi/flip|move|capture|engineer|bomb|flag|win|lose|draw`，预载表替换；`flip` 用于暗棋亮牌（本页没有翻棋玩法）；联机 `playOnlineMoveSfx`/`playOnlineResultSfx` 改为专属事件，重连不补播。")
    A("- `games/xiangqi.html`：音效调用改为 `xiangqi/move|capture|check|checkmate|win|lose|draw|invalid`，预载表替换；联机 `onlineApplyRoom` / `onlineResultSfx` 改为专属事件，重连不补播；选择/取消/按钮保留 `common/ui-click`。")
    A("- **大富翁 `games/monopoly.html` 尚未修改**（另一代理修复中，按任务约定留给 root 统一接入）；建议映射见交付报告与 manifest。")
    A("- 未修改：`sw.js`、`js/main.js`、站点 README/docs、旧 `games/test` 之外的共享逻辑；Service Worker 缓存清单与版本号由 root 统一更新。")
    A("")
    A("## 四、合成与复现")
    A("")
    A("```bash")
    A("cd /storage/emulated/0/dsh/maomao1OvO1.github.io")
    A("python3 scripts/generate_game_sfx.py            # 重新合成全部新音 + 证据 pack + 质检")
    A("python3 scripts/generate_game_sfx.py verify     # 只重跑质检（不重写 MP3/manifest）")
    A("```")
    A("")
    A("- 依赖（仅工具，不改变原创合成性质）：Debian glibc + Python3 + numpy + scipy + Pillow + ffmpeg/ffprobe（libmp3lame）。")
    A("- 母带：`.78 × ceiling` 之上 tanh 软限幅、去直流、首尾淡入淡出、统一 RMS −18.5 dBFS、峰值上限 −2.2 dBFS。")
    A("- 单音合成：软陶/木/玻璃/马林巴/拨弦/号角/磬等模态或带通噪声叠加，配方见脚本第三节（每个函数有注释）。")
    A("- 旧 55 个音不会被本脚本读写；hash 校验只读旧文件。")
    A("")
    A("## 五、质检结果摘要")
    A("")
    s = qa_report["summary"]
    A("- 新音 %d 个 + 串烧 1 条；失败项：**%d**。" % (s["tracks"], len(s["failures"])))
    A("- 时长（解码后）：%.2f–%.2f s（名义 %.2f–%.2f s，全部在 0.15–1.2 s）。" % (s["duration_min_s"], s["duration_max_s"], s["nominal_duration_range"][0], s["nominal_duration_range"][1]))
    A("- 峰值最大 %.2f dBFS（全部 ≤ −1 dBFS，无削波）；RMS %.2f–%.2f dBFS（目标 −18.5）；全部 mono / 44.1 kHz / 128 kbps。" % (s["peak_max_db"], s["rms_min_db"], s["rms_max_db"]))
    A("- 串烧：%.2f s，峰值 %.2f dBFS，RMS %.2f dBFS。" % (s["audition"]["decoded"]["duration_s"], s["audition"]["decoded"]["peak_db"], s["audition"]["decoded"]["rms_db"]))
    A("- 旧 55 个 MP3：%d 个，哈希未变（%s）。" % (s["old55"]["old_tracks"], "是" if s["old55"]["unchanged"] else "否"))
    A("- 逐音报告：`qa/audio_report.json`；波形图：`qa/waveforms-airplane.png`、`qa/waveforms-monopoly.png`、`qa/waveforms-junqi.png`、`qa/waveforms-xiangqi.png`。")
    A("")
    A("## 六、许可")
    A("")
    A("全部新音与脚本为本项目（毛毛的网站 / 站长）原创合成，按 **CC0 1.0 Universal** 贡献至公有领域，并同时作为站点自有素材授予免费使用、修改、再编码、分发许可（无需署名/付费）；详见 `LICENSE.txt`。")
    A("许可仅覆盖本项目原创合成的音频与脚本，不涉及任何第三方商标、角色或素材。")
    A("")
    A("## 七、未验证项")
    A("")
    A("- 真实扬声器/耳机/真机听感（本轮只能做数值与波形质检，无法试听）；音色主观偏好需站长试听后定夺。")
    A("- 真机浏览器首次手势音频解锁与联机双设备同时在线 QA（Playwright 无头 Firefox 仅验证事件触发与无报错，无音频输出）。")
    A("- 大富翁页面接入（`games/monopoly.html` 文件尚未修改，映射待 root 落地）。")
    A("- Service Worker 缓存新增 MP3、版本号、README/docs 的同步由 root 统一处理。")
    A("")
    return "\n".join(lines) + "\n"


def build_license():
    return """毛毛的网站 · 新 4 款游戏专属原创音效试听包（第二阶段 2026-12-29）
====================================================================

一、原创合成声明
----------------
本包内全部声音（sfx/airplane、sfx/monopoly、sfx/junqi、sfx/xiangqi 下 __N__ 个 MP3，
对应 masters/**/*.wav 与 audition-all.mp3 / masters/audition-all.wav）均为原创合成，
无第三方采样/录音/素材/版权音；全部由仓库脚本 scripts/generate_game_sfx.py 从零数学合成：
  · 模态合成（软陶、木、玻璃、马林巴、拨弦、短号角、深磬）、带通噪声、滑音/回弹、包络与短卷积混响；
  · 随机种子固定为 20261229；混响脉冲响应由合成噪声生成，不来自任何录音；
  · 不使用任何 AI 音乐/音频生成模型；不含任何人声或 TTS。
所有可辨识的音乐/音效内容均系本项目独创的简单音型（音阶、两音/三音/五音动机与噪声/模态瞬态），
不复制任何现有游戏、影视、流行音乐或系统提示音的完整旋律或可识别片段，也不复制旧 55 个音效。

旧试听包 site-sfx-v2-20261228/ 的 55 个音、旧 manifest、旧 preview 与旧串烧均未修改；
旧 55 个生产 MP3 的 SHA-256 在生成前后一致（见 qa/old55-before.sha256、qa/old55-after.sha256）。

二、使用许可（CC0 / 站点自有自由使用）
--------------------------------------
在适用法律允许的最大范围内，本项目（毛毛的网站 / 站长）将本包全部新声音与脚本贡献至
公有领域，按 CC0 1.0 Universal（Public Domain Dedication）提供，并同时作为站点自有素材
授予任何人不限时间、地域、用途的免费使用权：
  · 可商业与非商业使用、复制、修改、混音、再编码、随网站/应用/游戏分发；
  · 无需署名、无需申请授权、无需支付费用；
  · 无任何担保（按“现状”提供；使用风险自负）。
若某些司法辖区不承认公有领域贡献，则上述站点自有许可作为兜底：允许永久、不可撤销、
全球范围、免版税的使用、修改与再分发。
本许可仅覆盖本包内由本项目原创合成的音频与脚本，不涉及任何第三方商标、角色或素材。

三、工具与依赖
--------------
生成与质检使用 Python（numpy / scipy / Pillow）、ffmpeg / ffprobe（libmp3lame 编码）
与 Playwright / Firefox（页面验证）；这些仅是工具/编码器，其许可证不改变本包音频的原创合成性质；
本包不包含这些工具的代码或任何音频素材。本包不含任何密钥、账号、令牌或个人信息。
""".replace("__N__", str(TRACK_COUNT))


# =====================================================================================
# 六、主流程
# =====================================================================================
def synth_all(evidence_root):
    ids = [t["game"] + "/" + t["event"] for t in TRACKS]
    assert len(ids) == len(set(ids)), "duplicate track id"
    assert len(TRACKS) == TRACK_COUNT, f"expected {TRACK_COUNT} tracks, got {len(TRACKS)}"
    for t in TRACKS:
        assert t["recipe"] in RECIPES, t
        assert 0.15 <= t["dur"] <= 1.2, t

    # 证据 pack 内的 sfx/ 与 masters/ 全部重建（仅本阶段新音目录；旧包在别的目录，不触碰）
    assert evidence_root.name == "sfx" and "site-phase2-20261229" in str(evidence_root), \
        f"refuse to clean unexpected evidence root: {evidence_root}"
    for d in [evidence_root / "sfx", evidence_root / "masters"]:
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True, exist_ok=True)

    wavs, tracks_out = [], []
    total_mp3 = total_wav = 0
    for idx, t in enumerate(TRACKS):
        seed = RNG_SEED + idx * 131
        dur = t["dur"]
        raw = RECIPES[t["recipe"]](dur, seed)
        y = finalize(raw, dur, air=t["air"], seed=seed)
        st_master = stats_of(y)
        wav_path = evidence_root / "masters" / t["game"] / (t["event"] + ".wav")
        mp3_path = evidence_root / "sfx" / t["game"] / (t["event"] + ".mp3")
        write_wav(wav_path, y, seed=seed)
        encode_mp3(wav_path, mp3_path)
        st_mp3 = decode_mp3_stats(mp3_path)
        if st_mp3["peak_db"] > -1.0:
            raise RuntimeError(f"MP3 peak too hot: {mp3_path.name} {st_mp3['peak_db']} dBFS")
        # 生产目录：只新增 4 个新游戏目录；旧目录/旧 55 个文件绝不触碰
        prod_dir = REPO_ROOT / "sfx" / t["game"]
        prod_dir.mkdir(parents=True, exist_ok=True)
        prod_path = prod_dir / (t["event"] + ".mp3")
        shutil.copyfile(mp3_path, prod_path)
        if sha256_file(prod_path) != sha256_file(mp3_path):
            raise RuntimeError("copy mismatch: " + str(prod_path))
        total_mp3 += mp3_path.stat().st_size
        total_wav += wav_path.stat().st_size
        rec = {
            "id": t["game"] + "/" + t["event"], "game": t["game"], "event": t["event"],
            "group": t["game"], "title": t["title"], "role": t["role"], "desc": t["desc"],
            "trigger": t["trigger"], "dur": dur, "file": f"sfx/{t['game']}/{t['event']}.mp3",
            "master": f"masters/{t['game']}/{t['event']}.wav", "gain": t["gain"], "focus": t["focus"],
            "license": "CC0-1.0 + site-owned (maomaowang.top)", "site_owned": True,
            "duration_s": st_mp3["duration_s"], "peak_db": st_mp3["peak_db"], "rms_db": st_mp3["rms_db"],
            "dc": st_mp3["dc"], "master_peak_db": st_master["peak_db"], "master_rms_db": st_master["rms_db"],
            "bytes": mp3_path.stat().st_size, "sha256": sha256_file(mp3_path),
        }
        tracks_out.append(rec)
        wavs.append((rec, y))
        print(f"[{idx + 1:02d}/{TRACK_COUNT}] {rec['id']:22s} dur={st_mp3['duration_s']:.3f}s "
              f"peak={st_mp3['peak_db']:6.2f} rms={st_mp3['rms_db']:6.2f}")

    # 串烧：按飞机棋→大富翁→军旗→中国象棋顺序，每音间隔 AUDITION_GAP，无旁白
    gap = AUDITION_GAP
    lead, tail = 0.20, 0.20
    total_dur = lead + sum(tr["dur"] for tr in TRACKS) + gap * (len(TRACKS) - 1) + tail
    n = ns(total_dur)
    aud = np.zeros(n, dtype=np.float64)
    cursor = lead
    for rec, y in wavs:
        i = int(round(cursor * SR)); j = min(n, i + len(y))
        aud[i:j] += y[:j - i]
        cursor += rec["dur"] + gap
    aud = fade_edges(aud, 0.01, 0.06)
    aud = soft_limit(aud, 10.0 ** (PEAK_CEILING_DB / 20.0))
    aud_wav = evidence_root / "masters" / "audition-all.wav"
    aud_mp3 = evidence_root / "audition-all.mp3"
    write_wav(aud_wav, aud, seed=RNG_SEED + 777)
    encode_mp3(aud_wav, aud_mp3)
    aud_st = decode_mp3_stats(aud_mp3)
    if aud_st["peak_db"] > -1.0:
        raise RuntimeError(f"audition mp3 peak too hot: {aud_st['peak_db']}")
    total_mp3 += aud_mp3.stat().st_size
    total_wav += aud_wav.stat().st_size
    audition = {
        "file": "audition-all.mp3", "master": "masters/audition-all.wav",
        "duration_s": aud_st["duration_s"], "peak_db": aud_st["peak_db"], "rms_db": aud_st["rms_db"],
        "gap_s": gap, "lead_s": lead, "tail_s": tail, "order": [rec["id"] for rec in tracks_out],
        "note": "按 飞机棋 → 大富翁 → 军旗 → 中国象棋 顺序串烧；每音间隔 %.2fs，无旁白人声。" % gap,
    }

    # 旧 55 项元数据副本（只读旧 manifest；旧文件不改）
    legacy = {"pack": "site-sfx-v2-20261228", "source_manifest": str(OLD_MANIFEST),
              "note": "旧 55 项与旧试听包原样保留，本阶段不修改、不重生成；以下仅为旧 manifest 元数据副本，便于对照。"}
    if OLD_MANIFEST.exists():
        try:
            om = json.loads(OLD_MANIFEST.read_text(encoding="utf-8"))
            legacy.update({"count": len(om.get("tracks", [])), "tracks": om.get("tracks", []),
                           "audition": om.get("audition"), "groups": om.get("groups")})
        except Exception as e:
            legacy["error"] = f"cannot read old manifest: {e}"
    else:
        legacy["count"] = 0
        legacy["error"] = f"old manifest not found: {OLD_MANIFEST}"

    manifest = {
        "pack": PACK_NAME, "title": PACK_TITLE, "generated": GENERATED, "seed": RNG_SEED,
        "sample_rate": SR, "channels": 1, "mp3_bitrate": "128k",
        "target_rms_db": TARGET_RMS_DB, "peak_ceiling_db": PEAK_CEILING_DB,
        "license": "CC0-1.0 + site-owned (maomaowang.top)", "site_owned": True,
        "scope": "phase 2: exclusive original synthesized SFX for airplane / monopoly / junqi / xiangqi; legacy 55 tracks untouched",
        "groups": GROUPS, "tracks": tracks_out, "audition": audition,
        "legacy": legacy,
        "totals": {"tracks": len(tracks_out), "mp3_bytes": total_mp3, "wav_bytes": total_wav},
        "reproduce": "python3 scripts/generate_game_sfx.py (run at repo root)",
    }
    (evidence_root / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    (evidence_root / "preview.html").write_text(build_preview(manifest), encoding="utf-8")
    (evidence_root / "LICENSE.txt").write_text(build_license(), encoding="utf-8")

    # 质检（内部会写旧 hash 对比、波形图、audio_report.json）
    qa_report = build_qa(evidence_root, manifest)
    (evidence_root / "README.md").write_text(build_readme(manifest, qa_report, qa_report["summary"]["old55"]), encoding="utf-8")

    print("\n==== SUMMARY ====")
    print(f"tracks={len(tracks_out)}  mp3_total={total_mp3 / 1024:.1f} KiB  wav_total={total_wav / 1024 / 1024:.2f} MiB")
    print("evidence:", evidence_root)
    print("manifest:", evidence_root / "manifest.json")
    print("preview:", evidence_root / "preview.html")


def cmd_verify(evidence_root):
    manifest_path = evidence_root / "manifest.json"
    if not manifest_path.exists():
        raise SystemExit(f"manifest not found: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    report = build_qa(evidence_root, manifest)
    # 同时确认生产副本与证据文件字节一致
    mism = []
    for t in manifest["tracks"]:
        prod = REPO_ROOT / "sfx" / t["game"] / (t["event"] + ".mp3")
        ev = evidence_root / t["file"]
        if not prod.exists():
            mism.append(str(prod) + " missing")
        elif sha256_file(prod) != sha256_file(ev):
            mism.append(str(prod) + " differs")
    if mism:
        print("PRODUCTION COPY MISMATCH:", mism)
        raise SystemExit(1)
    print("verify OK: audio QA pass + production copies match evidence (", len(manifest["tracks"]), "files )")
    return report


def main():
    ap = argparse.ArgumentParser(description="Generate phase-2 exclusive synthesized SFX for airplane/monopoly/junqi/xiangqi")
    ap.add_argument("command", nargs="?", default="generate", choices=["generate", "verify"])
    ap.add_argument("--evidence-root", default=str(DEFAULT_EVIDENCE_ROOT), help="evidence pack root (default: ../site-phase2-20261229/sfx)")
    args = ap.parse_args()
    evidence_root = Path(args.evidence_root).resolve()
    evidence_root.mkdir(parents=True, exist_ok=True)
    if args.command == "verify":
        cmd_verify(evidence_root)
    else:
        synth_all(evidence_root)


if __name__ == "__main__":
    main()
