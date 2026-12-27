#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.4 渲染优化：静态层缓存 + 去掉高开销 shadowBlur（治「高画质卡顿」）+ FPS 自检
# 目标路径是第一个参数，不传时用写死的旧手机端 game.html；只存档，不会对当前 src/ 运行。
# 脚本先以 UTF-8 整读 HTML，再通过 sub 依次修改内存 s；每处旧片段必须只出现一次，最后统一写回。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.4 渲染优化——把每帧重复绘制的静态底图（网格 + 路径底色）缓存到离屏 canvas；去掉流动能量带/光束的 shadowBlur 改双层描边；发光半径缩到约 55%；加右下角 FPS 自检。
# 改了什么（共 8 次 sub()，每次旧片段必须恰好命中 1 次，全成功才写回）：
#   ① 在 function draw(){ 之前插入 bgCv/bgKey 与 drawStaticBg()：缓存键 = COLS x ROWS | round(CELL) | round(OX) | round(OY) | lvIndex | DPR；
#      键变化才重建离屏 canvas（宽高 floor(W*DPR) / floor(H*DPR)，至少 1），按 DPR setTransform 后画网格线与两次路径描边（粗底 + 细亮边），平时只 ctx.drawImage(bgCv, 0, 0, W, H)；
#   ② draw() 里原来的网格 + 路径绘制块整段替换为 drawStaticBg(); ③ 流动能量带：去掉 glow('#5ad7ff', 14)，改 lineWidth 8 的半透明外线 + lineWidth 2.4 的亮线双层描边；
#   ④ 光束：去掉每条光束的 save/restore 与 glow(b.color, 14)，改为外层 globalAlpha = a*0.35、宽 8*a+1.4 的彩色线 + 内层 globalAlpha = a、宽 2.2*a+0.5 的白线，末尾恢复 globalAlpha=1；
#   ⑤ glow(color, blur)：低画质仍为 0，高画质由直接用 blur 改为 Math.round(blur * 0.55)（约 55%，旧注释写的“减半”只是口语近似）；⑥ FPS 统计：在 frame 中用真实帧时长 raw 累加 fpsAcc、fpsN++，满 0.5 秒算一次 fpsTxt = round(fpsN / fpsAcc) + ' FPS' 并清零；
#   ⑦ FPS 绘制：受击红闪之后、ctx.restore() 之前，在右下角 (W-8, H-6) 以右对齐 monospace（字号 max(10, CELL*0.24)）半透明 0.7 画出；⑧ 在 'var speedMul = 1;' 之前声明 fpsTxt/fpsAcc/fpsN。
# 怎么使用（历史留档）：python3 p_d_render.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；纯字符串替换，不执行 JS。⑥⑦⑧ 与 ①–⑤ 须与当前主循环变量（raw、draw()、glow、gameT）配套。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；8 处全部通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
# 改版注意：静态层缓存只画不变的网格与路径底图（动态塔/路径光带仍每帧画）；改 COLS/ROWS/CELL/OX/OY/DPR/关卡路径布局时要保证缓存键同步变化，否则底图不会重建。
#   FPS 仅用于自检显示，不参与结算；它累加的是 raw（真实帧时长）而不是游戏 dt，所以暂停/开面板时 FPS 仍反映屏幕刷新情况。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 精确替换一段旧 HTML，tag 是日志定位，无返回值。
    # 命中不是一次即打印次数并 exit(1)，此前改动只在内存中；唯一命中时同步更新全局 s。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 静态层缓存函数（放在 draw 之前）
# 在 draw 定义前注入 bgCv/bgKey 与 drawStaticBg。缓存键由网格、格长、原点、关卡和 DPR 拼成；
# 尺寸/布局切换才重建离屏 canvas，平时只 drawImage；缓存的是不变底图，动态塔与路径光带仍要每帧画。
sub("""function draw(){
  ctx.save();
  if (shakeT > 0){""",
"""/* 静态层（网格 + 路径底色）：只在布局/关卡变化时重画一次，之后每帧只 drawImage
   —— 原来每帧要画 20+ 条网格线 + 3 次路径描边，是移动端最浪费的一块 */
var bgCv = null, bgKey = '';
function drawStaticBg(){
  var key = COLS + 'x' + ROWS + '|' + Math.round(CELL) + '|' + Math.round(OX) + '|' + Math.round(OY) + '|' + lvIndex + '|' + DPR;
  if (!bgCv || bgKey !== key){
    if (!bgCv) bgCv = document.createElement('canvas');
    bgCv.width = Math.max(1, Math.floor(W * DPR));
    bgCv.height = Math.max(1, Math.floor(H * DPR));
    var g = bgCv.getContext('2d');
    if (g.setTransform) g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.strokeStyle = 'rgba(60,100,160,.16)'; g.lineWidth = 1;
    for (var c = 0; c <= COLS; c++){
      g.beginPath(); g.moveTo(OX + c*CELL, OY); g.lineTo(OX + c*CELL, OY + ROWS*CELL); g.stroke();
    }
    for (var r = 0; r <= ROWS; r++){
      g.beginPath(); g.moveTo(OX, OY + r*CELL); g.lineTo(OX + COLS*CELL, OY + r*CELL); g.stroke();
    }
    g.lineWidth = CELL * 0.86; g.strokeStyle = 'rgba(28,42,70,.95)';
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath();
    for (var i = 0; i < WAYPOINTS.length; i++){
      var p = waypointPx(i);
      if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
    }
    g.stroke();
    g.lineWidth = 2; g.strokeStyle = 'rgba(90,160,255,.35)';
    g.stroke();
    bgKey = key;
  }
  ctx.drawImage(bgCv, 0, 0, W, H);
}
function draw(){
  ctx.save();
  if (shakeT > 0){""", '静态层函数')

# ② draw 里用缓存层替换每帧的网格+路径绘制
# 只有原网格与路径块的顺序和内容精确匹配才可换成 drawStaticBg；漏换会重复绘制，错换则可能丢路径。
sub("""  // 网格
  ctx.strokeStyle = 'rgba(60,100,160,.16)'; ctx.lineWidth = 1;
  for (var c = 0; c <= COLS; c++){
    ctx.beginPath(); ctx.moveTo(OX + c*CELL, OY); ctx.lineTo(OX + c*CELL, OY + ROWS*CELL); ctx.stroke();
  }
  for (var r = 0; r <= ROWS; r++){
    ctx.beginPath(); ctx.moveTo(OX, OY + r*CELL); ctx.lineTo(OX + COLS*CELL, OY + r*CELL); ctx.stroke();
  }
  // 路径
  ctx.lineWidth = CELL * 0.86; ctx.strokeStyle = 'rgba(28,42,70,.95)';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  for (var i = 0; i < WAYPOINTS.length; i++){
    var p = waypointPx(i);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(90,160,255,.35)';
  ctx.stroke();""",
"""  drawStaticBg();          // 网格 + 路径（缓存层，每帧一次 drawImage）""", 'draw 用缓存层')

# ③ 流动能量带：去 shadowBlur，改双层描边
# 把昂贵的发光阴影改为宽淡外线与较窄亮线的组合；描边完成后 restore，保留外层 save 的原状态。
sub("""  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(120,220,255,.5)';
  glow('#5ad7ff', 14);
  ctx.beginPath();
  for (var wi = 0; wi < WAYPOINTS.length; wi++){
    var wp2 = waypointPx(wi);
    if (wi === 0) ctx.moveTo(wp2.x, wp2.y); else ctx.lineTo(wp2.x, wp2.y);
  }
  ctx.stroke();
  ctx.restore();""",
"""  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(120,220,255,.22)';
  ctx.beginPath();
  for (var wi = 0; wi < WAYPOINTS.length; wi++){
    var wp2 = waypointPx(wi);
    if (wi === 0) ctx.moveTo(wp2.x, wp2.y); else ctx.lineTo(wp2.x, wp2.y);
  }
  ctx.stroke();
  ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(180,240,255,.7)';
  ctx.stroke();
  ctx.restore();""", '能量带双层描边')

# ④ 光束：去 shadowBlur，改双层描边
# 取消每条光束 save/restore 和 shadowBlur，先画淡色宽线再同路径画白色亮线，最后重置 alpha；
# 注意这是旧绘制路径的替代品，不改变光束数据、命中或伤害。
sub("""  for (var bi = 0; bi < beams.length; bi++){
    var b = beams[bi], a = b.life / b.max;
    ctx.save(); ctx.globalAlpha = a;
    ctx.strokeStyle = b.color; ctx.lineWidth = 3 * a + 0.6;
    glow(b.color, 14);
    ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    ctx.restore();
  }""",
"""  ctx.lineCap = 'round';
  for (var bi = 0; bi < beams.length; bi++){
    var b = beams[bi], a = b.life / b.max;
    ctx.globalAlpha = a * 0.35;
    ctx.strokeStyle = b.color; ctx.lineWidth = 8 * a + 1.4;
    ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    ctx.globalAlpha = a;
    ctx.lineWidth = 2.2 * a + 0.5; ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;""", '光束双层描边')

# ⑤ 发光半径减半（视觉几乎不变，开销显著下降）
# 按代码实际是 Math.round(blur * 0.55)，约为原半径 55%，不精确是 50%；低画质时仍先归零。
# 只改统一封装，所有先前的 glow 调用点自动采用新半径，不能改调用点传参来误伤视觉等级。
sub("""function glow(color, blur){                 // 统一发光设置：低画质时 blur 归零（语义等价于不开发光）
  ctx.shadowColor = color;
  ctx.shadowBlur = LOWFX ? 0 : blur;""",
    """function glow(color, blur){                 // 统一发光设置：低画质归零；正常画质半径减半（观感接近、开销大降）
  ctx.shadowColor = color;
  ctx.shadowBlur = LOWFX ? 0 : Math.round(blur * 0.55);""", 'glow 半径减半')

# ⑥ FPS 自检（右下角小字，方便毛毛自己看卡不卡）
# 采样累加真实帧时长 raw 与帧数，约半秒更新一次 fpsTxt 后清零；绘制时独立保存/恢复笔刷，别影响受击层。
# 变量声明及帧内统计、绘制三处配套，少任一处就可能引用未声明变量；FPS 仅供自检，不参与游戏结算。
sub("""  if (tipT > 0){
    tipT -= dt;""",
"""  fpsAcc += raw; fpsN++;
  if (fpsAcc >= 0.5){ fpsTxt = Math.round(fpsN / fpsAcc) + ' FPS'; fpsAcc = 0; fpsN = 0; }
  if (tipT > 0){
    tipT -= dt;""", 'FPS 统计')

sub("""  // 受击红闪
  if (hurtT > 0){
    ctx.fillStyle = 'rgba(255,60,80,' + (hurtT * 0.5) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();""",
"""  // 受击红闪
  if (hurtT > 0){
    ctx.fillStyle = 'rgba(255,60,80,' + (hurtT * 0.5) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  // FPS（右下角自检用，不占 UI 位置）
  if (fpsTxt){
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#7cf5c0';
    ctx.font = 'bold ' + Math.max(10, CELL * 0.24) + 'px monospace';
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(fpsTxt, W - 8, H - 6);
    ctx.globalAlpha = 1;
  }
  ctx.restore();""", 'FPS 绘制')

sub("var speedMul = 1;             // 倍速档位",
    "var fpsTxt = '', fpsAcc = 0, fpsN = 0;   // FPS 自检（右下角小字）\nvar speedMul = 1;             // 倍速档位", 'FPS 变量')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_d_render 完成')
