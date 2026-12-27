#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v6.4 背景音乐（纯合成）+ 倍速下音效节流
# 目标来自第一个命令行参数，否则是旧手机端默认单文件 game.html；本脚本只留档给旧版本使用。
# 读取后逐段精确替换内存 s，每段必须恰好命中一次，全部成功才覆盖写回；不加载任何外部音频资料。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v6.4 音效与配乐升级——新增纯 Web Audio 合成的背景音乐引擎（独立「音乐」开关）与暂停/开面板静音行为；并给倍速战斗加每帧音效预算，防止高倍速下几十个音效同帧叠响爆音。
# 改了什么（共 13 次 sub()，每次旧片段必须恰好命中 1 次）：
#   ① tone(o)：静音守卫由 if (!SFX_ON) return; 改为 if (!SFX_ON && !o.music) return;，让带 o.music 标志的合成音绕过「音效」开关，由音乐开关单独控制；
#   ② 在 SFX_ON 旁新增 MUSIC_ON = true、sfxBudget = 10（每帧允许播放的音效数）；
#   ③ 在 var SFX = { 之前插入 MUSIC = { t: 0, beat: 0, bpm: 92 }、M_CHORDS 四小节和弦表（Am [220,261.63,329.63] / F [174.61,220,261.63] / C [196,246.94,329.63] / G [196,246.94,293.66]）、
#      M_BASS [110,87.31,98,98] 与 musicTick(rawDt)：无 AC 或 !MUSIC_ON 或 !running || paused || menuPause 时直接 return（暂停/开面板不推进节拍）；
#      bpm = 92 + min(22, wave * 1.2)，hp <= 6 时再 +10；每拍秒数 spb = 60 / bpm；MUSIC.t += rawDt（真实帧时长，倍速不加速配乐）；while (MUSIC.t >= spb && guard++ < 8) 每帧最多补 8 拍防卡顿后爆音；
#      beat 取 b % 4 为拍内位置、floor(b / 4) % 4 为小节序号；小节头（inBar === 0）叠三音和弦（triangle，1.4 秒，各延迟 0.025*i）、低音 sine 与 62→42Hz 底鼓；第 3 拍（inBar === 2）五度低音 + 6200Hz 轻镲；其余拍 7000Hz 轻镲；
#      wave % 10 === 0 且小节头加 44→30Hz 低频；hp <= 6 且奇数拍加 1500Hz；comboCount >= 10 且 inBar === 3 加 (300 + comboCount * 5)Hz；每个音带 music: true，最后 MUSIC.beat = (b + 1) % 16（4 小节 × 4 拍循环）；
#   ④ 用一行 musicTick(raw); 替换旧 frame 里的「环境低音脉冲」整块（旧版按 dt 计 bgmT、0.62 秒鼓点、残血 ×0.82、BOSS 波低鼓、combo 节奏点）；因为传的是 raw 而非 dt，倍速战斗时配乐速度不变；
#   ⑤ frame 中 frameDt = dt; 之后追加 sfxBudget = speedMul >= 20 ? 2 : (speedMul >= 5 ? 4 : 10);（每帧重置预算，倍速越高允许的音效越少：100x 只给 2 次、5x/10x 给 4 次、其余 10 次）；
#   ⑥ towerShot(elem, x) 与 enemyDie(type, combo, x) 开头各加 if (sfxBudget <= 0) return; sfxBudget--;（不改音色/概率/连杀公式，只限制每帧次数，超出即静默）；
#   ⑦ 设置面板：在 #setFxBtn 之前插入 #setMusBtn「🎵 音乐：开」；loadSettings 读取 td_settings 的 mus 字段写入 MUSIC_ON；saveSettings 写回 { sfx, fx, mus }；
#      在 toggleFx 前新增 toggleMus()（翻转、saveSettings、syncSetBtns、setMsg、SFX.click）；syncSetBtns 同步 setMusBtn 文案（开 / 🔕 关）；在 on('setSfxBtn', toggleSfx) 之后绑定 on('setMusBtn', toggleMus)。
# 怎么使用（历史留档）：python3 p_l_music.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标需已包含 p_a1（frameDt = dt 行）、p_a5（SFX_ON、tone 静音守卫、设置面板 loadSettings/saveSettings/syncSetBtns/toggleFx/on('setSfxBtn')）、
#   p_a10（speedMul）、p_g_audio（towerShot/enemyDie 与旧配乐块）等前序补丁文本；不加载外部音频文件，全部由旧版 tone() 合成。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；13 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）；游戏内开关状态只写到玩家浏览器 localStorage 的 td_settings。
# 改版注意：MUSIC_ON 与 SFX_ON 独立——音乐合成音必须带 music:true；musicTick 必须用真实帧时长 raw，暂停时直接 return、恢复后不会补拍；改 BPM/和弦/拍数时注意 beat 循环长度 16 与 inBar 分支；预算只在 frame 中重置，别在别处清零或漏掉消耗点。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 替换全局 s 中唯一一处 old 为 new，tag 是日志标签，无返回值。
    # 找不到或出现多次都会 exit(1) 且不写回，避免音频通道/设置读写漏配一边造成音乐关不掉或报错。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① tone() 支持音乐通道（音乐有独立开关，不受「音效」开关影响）
# 只改静音守卫：o.music 为真时绕过 SFX_ON；其余声音仍受音效开关控制，不能把整条总线无条件放行。
sub("""function tone(o){
  if (!SFX_ON) return;""",
"""function tone(o){
  if (!SFX_ON && !o.music) return;      // 音乐走 music 标志，与「音效」开关互不影响""", 'tone 音乐通道')

# ② 音效总开关 + 音乐开关 + 每帧音效预算（倍速防爆音）
# 保留旧 SFX_ON 声明并新增 MUSIC_ON 与 sfxBudget=10，预算不是防连击播报，而是限制塔开火/怪阵亡的每帧调用数。
sub("var SFX_ON = true;   // 音效总开关（设置面板可关；持久化到 td_settings）",
"""var SFX_ON = true;    // 音效总开关（设置面板可关；持久化到 td_settings）
var MUSIC_ON = true;  // 背景音乐开关（独立于音效）
var sfxBudget = 10;   // 每帧允许播放的音效数量：倍速越高给得越少，
                      // 否则 100x 时一帧内几十个子步同时开火 → 音效叠在一起爆响""", '音乐/预算变量')

# ③ 背景音乐引擎（插在 enemyDie 之后）
# 紧贴 SFX 对象前插入 MUSIC 计时/节拍、四和弦及低音表、musicTick(rawDt)。它用原始真实帧时长推进节拍，
# 暂停/开面板时不推进；每帧最多补 8 拍防止卡顿后爆音，小节的合成音都带 music:true；此大块字符串须作为整体命中。
sub("""var SFX = {""",
"""/* ===== v6.4 背景音乐：纯 Web Audio 合成（无素材），4 小节循环 Am-F-C-G + 动态变化 ===== */
var MUSIC = { t: 0, beat: 0, bpm: 92 };
var M_CHORDS = [
  [220.00, 261.63, 329.63],   // Am
  [174.61, 220.00, 261.63],   // F
  [196.00, 246.94, 329.63],   // C
  [196.00, 246.94, 293.66]    // G
];
var M_BASS = [110.00, 87.31, 98.00, 98.00];
function musicTick(rawDt){
  if (!AC || !MUSIC_ON) return;
  if (!running || paused || menuPause) return;      // 暂停 / 开面板时安静（不推进节拍）
  var bpm = 92 + Math.min(22, wave * 1.2);          // 波次越高越急
  if (hp <= 6) bpm += 10;                           // 残血：紧张
  MUSIC.bpm = bpm;
  var spb = 60 / bpm;
  MUSIC.t += rawDt;                                 // 用真实时间 → 倍速下音乐不跟着发疯
  var guard = 0;
  while (MUSIC.t >= spb && guard++ < 8){
    MUSIC.t -= spb;
    var b = MUSIC.beat, inBar = b % 4, bar = Math.floor(b / 4) % 4;
    if (inBar === 0){                               // 小节头：和弦 + 低音 + 底鼓
      var ch = M_CHORDS[bar], i;
      for (i = 0; i < ch.length; i++) tone({ freq: ch[i], dur: 1.4, vol: 0.016, type: 'triangle', delay: i * 0.025, music: true });
      tone({ freq: M_BASS[bar], freq2: M_BASS[bar] * 0.98, dur: 0.7, vol: 0.040, type: 'sine', music: true });
      tone({ freq: 62, freq2: 42, dur: 0.16, vol: 0.030, type: 'sine', music: true });
    } else if (inBar === 2){                        // 第 3 拍：五度低音 + 轻镲
      tone({ freq: M_BASS[bar] * 1.5, dur: 0.35, vol: 0.024, type: 'sine', music: true });
      tone({ freq: 6200, dur: 0.035, vol: 0.005, type: 'triangle', music: true });
    } else {                                        // 其余拍：轻镲
      tone({ freq: 7000, dur: 0.03, vol: 0.004, type: 'triangle', music: true });
    }
    if (wave % 10 === 0 && inBar === 0) tone({ freq: 44, freq2: 30, dur: 0.6, vol: 0.045, type: 'sine', music: true });
    if (hp <= 6 && inBar % 2 === 1) tone({ freq: 1500, dur: 0.04, vol: 0.010, type: 'square', music: true });
    if (comboCount >= 10 && inBar === 3) tone({ freq: 300 + comboCount * 5, dur: 0.06, vol: 0.012, type: 'square', music: true });
    MUSIC.beat = (b + 1) % 16;                      // 4 小节 × 4 拍
  }
}
var SFX = {""", '音乐引擎')

# ④ 用音乐替换原来的「环境低音脉冲」
# 旧 BGM 的整块节拍分支换成 musicTick(raw)；raw 不受倍速缩放，所以倍速战斗不加速配乐。不能错传 dt。
sub("""  // 环境低音脉冲（有节奏感）
  if (running && !paused && AC){
    bgmT = (bgmT || 0) + dt;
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
    }
  }""",
"""  musicTick(raw);   // v6.4 背景音乐（真实时间驱动，不随倍速加速）""", '替换旧 BGM')

# ⑤ 每帧重置音效预算（倍速越高越少，防爆音）
# 只在已有 frameDt=dt 行后追加预算赋值：>=20x 为 2 次、>=5x 为 4 次、其余 10 次；另处不重置预算。
sub("""  frameDt = dt;   // 真实帧间隔交给 draw()：120Hz 屏上建造弹出/开炮闪光/出生弹出不再快一倍""",
"""  frameDt = dt;   // 真实帧间隔交给 draw()：120Hz 屏上建造弹出/开炮闪光/出生弹出不再快一倍
  /* 倍速越高，每帧允许的音效越少：100x 时一帧跑 20 子步，不限流会有几十个音效同时爆响 */
  sfxBudget = speedMul >= 20 ? 2 : (speedMul >= 5 ? 4 : 10);""", '每帧音效预算')

# ⑥ 开火音 / 阵亡音走预算
# 两个入口各先检查并消耗 sfxBudget，再走原各自发声；不改它们的音色/概率，但用完本帧预算就静默。
sub("""function towerShot(elem, x){
  var v = TOWER_VOICE[elem];
  if (!v) return;""",
"""function towerShot(elem, x){
  var v = TOWER_VOICE[elem];
  if (!v) return;
  if (sfxBudget <= 0) return;      // 倍速限流：超出本帧预算就静默
  sfxBudget--;""", '开火音限流')
sub("""function enemyDie(type, combo, x){
  var pan = panOf(x);""",
"""function enemyDie(type, combo, x){
  if (sfxBudget <= 0) return;      // 倍速限流
  sfxBudget--;
  var pan = panOf(x);""", '阵亡音限流')

# ⑦ 设置面板：音乐开关
# 按钮 id=setMusBtn、设置存档 mus 字段、toggleMus、按钮文案/事件绑定须成组生效；音乐开关保存独立于 SFX_ON。
# load/save 仍是 td_settings JSON，只扩展键；若只写不读或只绑按钮不改显示，会令玩家看到的状态与实际不符。
sub("""  <button class="btn" id="setFxBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(40,60,100,.85)">✨ 画质：高</button>""",
"""  <button class="btn" id="setMusBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(40,60,100,.85)">🎵 音乐：开</button>
  <button class="btn" id="setFxBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(40,60,100,.85)">✨ 画质：高</button>""", '设置面板音乐按钮')
sub("""    if (o && typeof o.fx === 'boolean') LOW_FX = o.fx;""",
"""    if (o && typeof o.fx === 'boolean') LOW_FX = o.fx;
    if (o && typeof o.mus === 'boolean') MUSIC_ON = o.mus;""", '读取音乐设置')
sub("""  try { localStorage.setItem('td_settings', JSON.stringify({ sfx: SFX_ON, fx: LOW_FX })); } catch (e) {}""",
"""  try { localStorage.setItem('td_settings', JSON.stringify({ sfx: SFX_ON, fx: LOW_FX, mus: MUSIC_ON })); } catch (e) {}""", '保存音乐设置')
sub("""function toggleFx(){""",
"""function toggleMus(){
  MUSIC_ON = !MUSIC_ON;
  saveSettings();
  syncSetBtns();
  setMsg(MUSIC_ON ? '背景音乐已开启' : '背景音乐已关闭', '#7cf5c0');
  SFX.click();
}
function toggleFx(){""", 'toggleMus')
sub("""  var b = document.getElementById('setFxBtn');
  if (b) b.textContent = LOW_FX ? '🐢 画质：低（关光效）' : '✨ 画质：高（开光效）';""",
"""  var b = document.getElementById('setFxBtn');
  if (b) b.textContent = LOW_FX ? '🐢 画质：低（关光效）' : '✨ 画质：高（开光效）';
  var m = document.getElementById('setMusBtn');
  if (m) m.textContent = MUSIC_ON ? '🎵 音乐：开' : '🔕 音乐：关';""", '同步音乐按钮')
sub("""  on('setSfxBtn', toggleSfx);""",
"""  on('setSfxBtn', toggleSfx);
  on('setMusBtn', toggleMus);""", '绑定音乐按钮')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_l_music 完成')
