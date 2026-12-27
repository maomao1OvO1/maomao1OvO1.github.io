#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v7.6 无尽性能：敌人渐变改贴图缓存（去每帧 createRadialGradient）+ 共鸣连线/塔光环去 shadowBlur
# 目标取第一个参数，否则用写死的旧手机端单文件；这是无尽卡顿的渲染性能历史补丁，不运行在当前代码上。
# 读入整份 HTML 后，sub 逐段校验旧文恰好出现一次并改内存 s，全部成功才覆盖写回；任何失败不落盘。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v7.6 无尽模式渲染性能优化——敌人球体的径向渐变预渲染成离屏贴图缓存（不再每帧每个敌人 createRadialGradient）；共鸣连线与塔的共鸣光环去掉 shadowBlur 改双层/细描边；场上有超过 40 座塔时自动关掉塔身发光。
# 改了什么（5 次 sub()，每次旧片段必须恰好命中 1 次）：
#   ① 在 function draw(){ 之前插入 enemyTex = {} 与 enemySprite(color, r, flash)：缓存键 = color + '|' + Math.round(r * 10) + '|' + (flash ? 1 : 0)（颜色、保留 1 位小数的半径、是否受击白闪），
#      未命中时建一个 size×size 的离屏 canvas（rr = Math.max(6, r) * 1.3，size = Math.ceil(rr * 2.3)），用 createRadialGradient(cc - rr*0.35, cc - rr*0.35, rr*0.15, cc, cc, rr) + 色标（0 '#ffffff'、0.35 受击色或原色、1 'rgba(10,16,30,.9)'）画圆并描边（c1、线宽 1.6），
#      返回并缓存 { cv, size, r: rr, base: r }（base 是原始半径，用于绘制时缩放换算）；不依赖任何图片/网络资源；
#   ② draw 中原来的「渐变球体」块整体换成：_tex = enemySprite(e.color, e.r, e.hitFlash > 0)、_k = (e.r * sp * wob) / _tex.base、_ds = _tex.size * _k、ctx.drawImage(_tex.cv, e.x - _ds / 2, e.y - _ds / 2, _ds, _ds)——保留原 e.r*sp*wob 的大小变化与受击白闪；
#   ③ 共鸣连线：去掉 glow(...) 与后面的 shadowBlur = 0，改为外层宽半透明描边（alpha 0.35，线宽 (same ? 7.5 : 11) * pulse）+ 内层亮线（same 时 'rgba(255,225,140,1)' 宽 (same ? 2.2 : 3.4) * pulse，否则蓝白 'rgba(180,245,255,1)'）；
#   ④ 塔的共鸣光环：去掉 glow('#78f0ff', 16) 与 shadowBlur = 0，只保留 rgba(140,240,255,.9)、线宽 2.4 的脉冲圆（pr = rad + 4 + sin(gameT * 5 + k) * 2.6 不变）；
#   ⑤ drawTowerBody 开头：由 glow(color, 16); 改为 if (towers.length > 40) ctx.shadowBlur = 0; else glow(color, 16);（只影响本帧画笔，不改永久 LOWFX 开关与塔/伤害数值）。
# 怎么使用（历史留档）：python3 p_q_perf.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标需已包含 p_a1（glow 封装）、p_a_towers/p_n_upgrade 等前序改动后的 draw / 共鸣连线 / drawTowerBody 旧文本。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；5 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
#   贴图缓存 enemyTex 是整页生命周期的内存字典，键随「颜色|半径(0.1 精度)|白闪」增长，页面刷新即清空；若以后改敌人颜色/半径或渐变样式，需要同步改 enemySprite 的绘制逻辑（缓存键不会感知渐变色标变化）。
# 改版注意：>40 座塔的降级只跳过塔身 glow（不要误删共鸣圈/辅助圈的绘制）；remove shadowBlur 的地方记得原先 glow 同时设置了 shadowColor 与 shadowBlur，替换后不应残留未清零的阴影状态。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
hits = []
def sub(old, new, tag):
    # 替换全局 s 中唯一 old 为 new，tag 用来标识失败段落，无返回值。
    # 不唯一就 exit(1)；渲染微调虽不改伤害，却必须配套替换定义/绘制，否则可能引用不存在的贴图接口。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); hits.append(tag)

# ① 敌人球体贴图缓存（原来每帧每个敌人都 createRadialGradient → 大开销）
# 在 draw 前新增 enemyTex 与 enemySprite(color,r,flash)：按颜色/半径（保留一位）/受击白闪做键缓存 canvas；
# 只生成一次渐变球与描边，命中直接返回。返回对象含 cv、size、rr 与原始半径 base，无图片/网络依赖。
# 绘制处改用 enemySprite 并在目标直径上缩放 drawImage，保留原 e.r*sp*wob 大小变化，不能再每帧创建渐变。
sub("""function draw(){""",
"""/* ===== v7.6 性能：敌人球体预渲染成贴图（原来每帧每个敌人都 createRadialGradient，
   塔多敌人多时单帧耗时飙升 → 帧数看着正常但动画一顿一顿）===== */
var enemyTex = {};
function enemySprite(color, r, flash){
  var key = color + '|' + Math.round(r * 10) + '|' + (flash ? 1 : 0);
  if (enemyTex[key]) return enemyTex[key];
  var rr = Math.max(6, r) * 1.3;                 // 球半径（留出描边余量）
  var size = Math.ceil(rr * 2.3);
  var c = document.createElement('canvas');
  c.width = c.height = size;
  var g = c.getContext('2d');
  var cc = size / 2;
  var c1 = flash ? '#ffffff' : color;
  var gd = g.createRadialGradient(cc - rr * 0.35, cc - rr * 0.35, rr * 0.15, cc, cc, rr);
  gd.addColorStop(0, '#ffffff');
  gd.addColorStop(0.35, c1);
  gd.addColorStop(1, 'rgba(10,16,30,.9)');
  g.fillStyle = gd;
  g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.fill();
  g.strokeStyle = c1; g.lineWidth = 1.6;
  g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.stroke();
  var o = { cv: c, size: size, r: rr, base: r };
  enemyTex[key] = o;
  return o;
}
function draw(){""", '敌人贴图函数')

sub("""    // 渐变球体
    var grd = ctx.createRadialGradient(e.x - e.r*0.35, e.y - e.r*0.35, e.r*0.15, e.x, e.y, e.r*sp*wob);
    var c1 = e.hitFlash > 0 ? '#ffffff' : e.color;
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.35, c1);
    grd.addColorStop(1, 'rgba(10,16,30,.9)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r*sp*wob, 0, 6.3); ctx.fill();
    ctx.strokeStyle = c1; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r*sp*wob, 0, 6.3); ctx.stroke();""",
"""    // 渐变球体（v7.6：用预渲染贴图，不再每帧建渐变）
    var _tex = enemySprite(e.color, e.r, e.hitFlash > 0);
    var _k = (e.r * sp * wob) / _tex.base;
    var _ds = _tex.size * _k;
    ctx.drawImage(_tex.cv, e.x - _ds / 2, e.y - _ds / 2, _ds, _ds);""", '敌人绘制改贴图')

# ② 共鸣连线去掉 shadowBlur（改双层描边，视觉接近但便宜很多）
# 用外层宽半透明有色线 + 内层窄亮线替代 glow/白色叠线，并从原分支删除阴影清零；lineWidth 仍随 pulse 缩放。
sub("""      ctx.strokeStyle = same ? 'rgba(255,215,106,.95)' : 'rgba(120,240,255,1)';
      glow(same ? '#ffd76a' : '#78f0ff', 22);
      ctx.stroke();
      ctx.lineWidth = (same ? 1 : 2);
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.stroke();
      ctx.shadowBlur = 0;""",
"""      ctx.strokeStyle = same ? 'rgba(255,215,106,.35)' : 'rgba(120,240,255,.35)';   // v7.6：外层宽描边代替发光
      ctx.lineWidth = (same ? 7.5 : 11) * pulse;
      ctx.stroke();
      ctx.strokeStyle = same ? 'rgba(255,225,140,1)' : 'rgba(180,245,255,1)';
      ctx.lineWidth = (same ? 2.2 : 3.4) * pulse;
      ctx.stroke();""", '共鸣连线去发光')

# ③ 塔的发光：塔多时整体降级（塔身保留少量发光，共鸣圈/辅助圈改细描边）
# 共鸣光环这里去掉 glow 与随后的 shadowBlur=0（该属性本来由 glow 设置）；保留圆半径脉动与半透明描边。
sub("""      var pr = rad + 4 + Math.sin(gameT * 5 + k) * 2.6;
      ctx.strokeStyle = 'rgba(140,240,255,.85)'; ctx.lineWidth = 2.4;
      glow('#78f0ff', 16);
      ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.3); ctx.stroke(); ctx.shadowBlur = 0;""",
"""      var pr = rad + 4 + Math.sin(gameT * 5 + k) * 2.6;
      ctx.strokeStyle = 'rgba(140,240,255,.9)'; ctx.lineWidth = 2.4;      // v7.6：共鸣光环不再开发光
      ctx.beginPath(); ctx.arc(x, y, pr, 0, 6.3); ctx.stroke();""", '共鸣光环去发光')

# ④ 塔多时自动降低塔身发光（超过 40 座）
# 只在 drawTowerBody 原 glow(color,16) 前添加门槛：塔数>40 时将本帧 shadowBlur 设 0，否则原统一发光。
# 不改永久 LOWFX 开关，也不减少塔或伤害；阈值是字符串里的魔法数，改错会让低端机仍发光或所有塔长期失去光效。
sub("""function drawTowerBody(x, y, rad, elem, color, k){
  ctx.save();
  glow(color, 16);""",
"""function drawTowerBody(x, y, rad, elem, color, k){
  ctx.save();
  /* v7.6：塔多了（>40 座）就省掉塔身发光 —— 帧稳优先，视觉差异很小 */
  if (towers.length > 40) ctx.shadowBlur = 0; else glow(color, 16);""", '塔多降级')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_q_perf 完成，共 %d 项：' % len(hits))
for h in hits: print('   -', h)
