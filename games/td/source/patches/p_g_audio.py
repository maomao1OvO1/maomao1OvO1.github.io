#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.7 音效增强：立体声定位 + 每塔/每怪专属音色 + 动态配乐 + UI 音
# 目标路径取第一个参数，否则用写死的旧手机端 game.html；脚本只写那份单文件，不改当前源码或音频资源。
# 以 UTF-8 读取，sub 逐段要求旧片段恰好命中一次，先改内存 s，全部通过后覆盖写回；任何写回的拒绝都不改文件。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.7 音效增强——用 Web Audio 合成实现：左右声像定位、每座塔专属开火音、每种怪专属阵亡音、按波次/血量/连杀变化的动态配乐，以及面板/图鉴/无尽里程碑 UI 音。
#   全部音色仍由旧版 tone() / noiseSfx() / chord() 实时合成，不加载任何外部音频文件。
# 改了什么（共 12 次 sub()，每次旧片段必须恰好命中 1 次）：
#   ① tone()：osc.connect(g) 之后，若传了 o.pan 且浏览器支持 AC.createStereoPanner，则经 StereoPanner（pan.value = o.pan）再连主输出，否则直连；原增益包络不变；
#   ② noiseSfx() 签名扩为 (dur, vol, cut, delay, pan)，并把连接改为可选经过第二个 StereoPanner；旧调用只传 4 个实参时 pan 为 undefined，走直连；
#   ③ 在 var SFX = { 之前插入：panOf(x)（画布 x → 声像：p = (x / W) * 1.7 - 0.85，限幅 [-0.85, 0.85]，W 为 0 时返回 0）、TOWER_VOICE 八种塔音色表（support: null 表示辅助塔不攻击不开火音）、
#      towerShot(elem, x)（未知塔直接 return；先按 v.n 播噪声再播扫频 tone）、DIE_VOICE 十一种怪阵亡音表（BOSS 不在表内）、enemyDie(type, combo, x)（BOSS 走 SFX.bossKill()；未知怪回落 DIE_VOICE.normal；
#      连杀音高 k = 1 + min(combo || 0, 25) * 0.03，即最多 +75%；有 v.n 时叠噪声）；
#   ④ 开火音：保留 if (Math.random() < 0.35) 的 35% 随机限流，把 SFX.shoot() 改为 towerShot(t.elem, cx(t.c))；
#   ⑤ 阵亡音：把 if (e.boss) SFX.bossKill(); else SFX.kill(comboCount); 整体换成 enemyDie(e.type, comboCount, e.x)；
#   ⑥ 动态配乐：鼓点间隔 beat = 0.62 - min(0.24, wave * 0.012)（波次越高越快，最快 0.38 秒）；hp <= 6 时 beat *= 0.82；base = 62 + (wave % 5) * 4；
#      wave % 10 === 0 加 44→30Hz 低沉鼓；hp <= 6 加 1400Hz 心跳点缀；comboCount >= 10 加 (240 + comboCount * 6)Hz 节奏点；
#   ⑦ UI 音：openBuild 末尾加 SFX.panelOpen()；hideSel 末尾加 SFX.panelClose()；startWave 里若 endless && wave % 10 === 0 则 chord([392, 523, 659, 784], 0.5, 0.05, 'triangle') 并飘「♾ 第 N 波」；
#      SFX 对象在 click 之后新增 panelOpen / panelClose / bookTab 三个合成音；on('bookTabMob', ...) 的回调把 SFX.click() 改成 SFX.bookTab()。
# 怎么使用（历史留档）：python3 p_g_audio.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标页面需支持 Web Audio（旧版已用 AC / StereoPanner 的能力检测）；纯字符串替换，不执行 JS。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；12 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
# 阅读提示（仅按代码可见行为）：本文件只把「图鉴怪物页签」bookTabMob 的点击音换成 SFX.bookTab()，炮塔页签 on('bookTabTower', ...) 在旧文本里仍是 SFX.click()；辅助塔（support）与 BOSS 阵亡有各自的空音/保留旧 bossKill 分支。
# 改版注意：开火 35% 限流是为了避免后期爆音；声像由画布 x 相对 W 计算，改画布布局/宽度时 panOf 随之变化；改音色只动 TOWER_VOICE / DIE_VOICE 数值表即可，别动函数签名与旧调用点的参数个数兼容。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 用 new 替换全局内存 s 中唯一的 old，tag 仅作日志，无返回值。
    # 命中不是一次即打印并 exit(1)，防止接入错函数、重复改签名或漏改配对调用导致 Web Audio 报错。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① tone(): 支持立体声声像 o.pan
# 不改变原增益包络；o.pan 为真且浏览器支持 StereoPanner 时把原主输出多走一个左右定位节点，
# 否则照样 g.connect(m)。所有发声仍是 Web Audio 合成，不加载外部音频文件。
sub("""    var v = o.vol || 0.05;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g); g.connect(m);""",
"""    var v = o.vol || 0.05;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g);
    if (o.pan && AC.createStereoPanner){                 // 按屏幕位置做声像（左/右）
      var pn = AC.createStereoPanner(); pn.pan.value = o.pan; g.connect(pn); pn.connect(m);
    } else g.connect(m);""", 'tone 声像')

# ② noiseSfx(): 第 5 个参数 = 声像
# 先改签名再接可选 pan；旧调用只传四参时 pan 为 undefined，走原直连输出分支。两处必须都命中才算兼容新音色。
sub("""function noiseSfx(dur, vol, cut, delay){""",
    """function noiseSfx(dur, vol, cut, delay, pan){""", 'noiseSfx 签名')
sub("""    var g = AC.createGain(); g.gain.value = vol || 0.08;
    src.connect(f); f.connect(g); g.connect(m); src.start(t0);""",
"""    var g = AC.createGain(); g.gain.value = vol || 0.08;
    src.connect(f); f.connect(g);
    if (pan && AC.createStereoPanner){
      var pn2 = AC.createStereoPanner(); pn2.pan.value = pan; g.connect(pn2); pn2.connect(m);
    } else g.connect(m);
    src.start(t0);""", 'noiseSfx 声像')

# ③ 音色表 + 定位工具（插在 SFX 对象定义之前）
# 插入 panOf（按画布 x 限幅到 -0.85..0.85）、TOWER_VOICE/towerShot（逐塔噪声+扫频音色）、DIE_VOICE/enemyDie
# （逐怪阵亡音，BOSS 保留旧爆炸尾音，连杀最多抬高 25 档音高）。表是数据，未知塔静音、未知怪回落普通音。
sub("var SFX = {",
"""/* ===== v5.7 音效增强 ===== */
/* 屏幕 x → 声像（-0.85 左 ←→ +0.85 右） */
function panOf(x){
  if (!W) return 0;
  var p = (x / W) * 1.7 - 0.85;
  return p < -0.85 ? -0.85 : (p > 0.85 ? 0.85 : p);
}
/* 八种塔各自的「开火音」：音色/音高完全不同，闭眼也能听出哪座塔在打 */
var TOWER_VOICE = {
  fire:    { n:[0.14, 0.045, 900],  f1:300,  f2:90,   dur:0.16, vol:0.045, type:'sawtooth' },
  ice:     { n:[0.06, 0.02, 4200],  f1:2300, f2:1500, dur:0.12, vol:0.026, type:'sine' },
  thunder: { n:[0.06, 0.04, 3200],  f1:1400, f2:380,  dur:0.09, vol:0.030, type:'square' },
  poison:  { n:[0.10, 0.02, 600],   f1:220,  f2:165,  dur:0.22, vol:0.030, type:'sine' },
  phys:    { n:null,                f1:520,  f2:180,  dur:0.08, vol:0.040, type:'square' },
  sniper:  { n:[0.20, 0.055, 2600], f1:1800, f2:260,  dur:0.20, vol:0.055, type:'triangle' },
  mortar:  { n:[0.10, 0.05, 500],   f1:140,  f2:48,   dur:0.26, vol:0.060, type:'sine' },
  support: null
};
function towerShot(elem, x){
  var v = TOWER_VOICE[elem];
  if (!v) return;
  var pan = panOf(x);
  if (v.n) noiseSfx(v.n[0], v.n[1], v.n[2], 0, pan);
  tone({ freq:v.f1, freq2:v.f2, dur:v.dur, vol:v.vol, type:v.type, pan:pan });
}
/* 十一种怪各自的「阵亡音」 */
var DIE_VOICE = {
  normal:  { n:null,                 f1:620,  f2:1320, dur:0.10, vol:0.045, type:'triangle' },
  fast:    { n:null,                 f1:900,  f2:1900, dur:0.08, vol:0.040, type:'triangle' },
  armor:   { n:[0.14, 0.05, 900],    f1:260,  f2:90,   dur:0.18, vol:0.060, type:'square' },
  shield:  { n:null,                 f1:1500, f2:2600, dur:0.14, vol:0.045, type:'sine' },
  healer:  { n:null,                 f1:1200, f2:1750, dur:0.16, vol:0.040, type:'sine' },
  splitter:{ n:[0.12, 0.04, 1400],   f1:400,  f2:150,  dur:0.20, vol:0.055, type:'sawtooth' },
  spawn2:  { n:null,                 f1:800,  f2:1500, dur:0.07, vol:0.030, type:'triangle' },
  bomber:  { n:[0.25, 0.07, 700],    f1:160,  f2:60,   dur:0.28, vol:0.075, type:'sawtooth' },
  elite:   { n:null,                 f1:700,  f2:1400, dur:0.22, vol:0.060, type:'square' },
  charger: { n:[0.18, 0.06, 800],    f1:200,  f2:70,   dur:0.24, vol:0.065, type:'square' }
};
function enemyDie(type, combo, x){
  var pan = panOf(x);
  if (type === 'boss'){ SFX.bossKill(); return; }        // BOSS 保留原有的爆炸尾音
  var v = DIE_VOICE[type] || DIE_VOICE.normal;
  var k = 1 + Math.min(combo || 0, 25) * 0.03;           // 连杀越多音调越高（保留老手感）
  if (v.n) noiseSfx(v.n[0], v.n[1], v.n[2], 0, pan);
  tone({ freq:v.f1 * k, freq2:v.f2 * k, dur:v.dur, vol:v.vol, type:v.type, pan:pan });
}
var SFX = {""", '音色表 + towerShot/enemyDie')

# ④ 开火：按塔种发声（保留 35% 限流，避免后期爆音）
# 只替换开火随机门内的调用；保留 35% 概率，towerShot 使用塔的格中心换算左右声像，不再统一 SFX.shoot。
sub("    if (Math.random() < 0.35) SFX.shoot();",
    "    if (Math.random() < 0.35) towerShot(t.elem, cx(t.c));   // 按塔种发声 + 左右定位", '开火音')

# ⑤ 阵亡：按怪种发声
# 旧“BOSS 特殊、其它 SFX.kill”分支整体交给 enemyDie；它内部仍保留 BOSS 处理，改错会让 BOSS 双响或漏音。
sub("  if (e.boss) SFX.bossKill(); else SFX.kill(comboCount);",
    "  enemyDie(e.type, comboCount, e.x);   // 按怪种发声 + 左右定位", '阵亡音')

# ⑥ 动态配乐：后期更快、残血更紧张、BOSS 波加低沉鼓
# 仍用原有 bgmT 累加与节拍阈值，只把固定 0.62 秒改由波次缩短（最多 0.24 秒）、残血再乘 0.82；
# 同时保留主音，按波次/boss 条件叠低鼓、残血点缀、连杀节奏音。所有值是历史合成音色，不是文件路径。
sub("""    bgmT = (bgmT || 0) + dt;
    if (bgmT >= 0.62){
      bgmT = 0;
      tone({ freq: 62 + (wave % 5) * 4, freq2: 48, dur: 0.26, vol: 0.035, type:'sine' });
      tone({ freq: 124, dur: 0.1, vol: 0.012, type:'triangle' });
    }""",
"""    bgmT = (bgmT || 0) + dt;
    var beat = 0.62 - Math.min(0.24, wave * 0.012);      // 波次越高，鼓点越急
    if (hp <= 6) beat *= 0.82;                            // 残血：心跳加快
    if (bgmT >= beat){
      bgmT = 0;
      var base = 62 + (wave % 5) * 4;
      tone({ freq: base, freq2: base * 0.75, dur: 0.26, vol: 0.035, type:'sine' });
      tone({ freq: base * 2, dur: 0.1, vol: 0.012, type:'triangle' });
      if (wave % 10 === 0) tone({ freq: 44, freq2: 30, dur: 0.5, vol: 0.05, type:'sine' });   // BOSS 波：低沉鼓
      if (hp <= 6) tone({ freq: 1400, dur: 0.05, vol: 0.012, type:'square' });                // 残血：心跳点缀
      if (comboCount >= 10) tone({ freq: 240 + comboCount * 6, dur: 0.07, vol: 0.014, type:'square' });  // 连杀：节奏点
    }""", '动态配乐')

# ⑦ UI 音：面板开/关、无尽里程碑
# 这些替换只加声音或显示提示，未改面板/波次规则；里程碑必须由无尽模式且 10 的倍数条件门控。
sub("""  sel.innerHTML = html;
  sel._refundShown = false;
  sel.style.display = 'block'; placeMenu(px, py);
}""",
"""  sel.innerHTML = html;
  sel._refundShown = false;
  sel.style.display = 'block'; placeMenu(px, py);
  SFX.panelOpen();
}""", '建塔面板开启音')
sub("function hideSel(){ sel.style.display = 'none'; menuPause = false; pvClear(); }",
    "function hideSel(){ sel.style.display = 'none'; menuPause = false; pvClear(); SFX.panelClose(); }", '面板关闭音')
sub("""  showBanner('第 ' + wave + ' 波');
  SFX.wave();""",
"""  showBanner('第 ' + wave + ' 波');
  SFX.wave();
  if (endless && wave % 10 === 0){            // 无尽模式每 10 波：里程碑音
    chord([392, 523, 659, 784], 0.5, 0.05, 'triangle');
    addFloat(W / 2, H * 0.4, '♾ 第 ' + wave + ' 波', '#8ff0ff');
  }""", '无尽里程碑音')
sub("""  click:   function(){ tone({ freq:880, dur:0.035, vol:0.035, type:'square' }); },""",
"""  click:   function(){ tone({ freq:880, dur:0.035, vol:0.035, type:'square' }); },
  panelOpen:  function(){ tone({ freq:520, freq2:880, dur:0.09, vol:0.026, type:'triangle' }); },
  panelClose: function(){ tone({ freq:760, freq2:420, dur:0.08, vol:0.022, type:'triangle' }); },
  bookTab:    function(){ tone({ freq:1040, freq2:1320, dur:0.07, vol:0.026, type:'sine' }); },""", 'UI 音效')
sub("""  on('bookTabMob', function(){ bookTab = 'mob'; bookRender(); SFX.click(); });""",
    """  on('bookTabMob', function(){ bookTab = 'mob'; bookRender(); SFX.bookTab(); });""", '图鉴页签音 A')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_g_audio 完成')
