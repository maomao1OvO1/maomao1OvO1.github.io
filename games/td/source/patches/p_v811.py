# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.11 历史补丁：给敌人贴图增加 orbs（发光球）/shapes（几何）/faces（表情）/armored（装甲）
# 四套程序绘制风格；重写 enemySprite、渲染调用时带风格与怪种，新增设置按钮、切换函数和保存设置里的 art 字段。
# 目标 p 是启动工作目录下的旧单文件 game.html；UTF-8 整读 s，rep 以 assert 要求 cnt 次命中后改内存，末尾统一写入。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.11 补丁——敌人美术风格可切换：提供 orbs（发光球，原版）/ shapes（几何派）/ faces（表情派）/ armored（装甲派）四套纯 Canvas 程序绘制风格（零图片资源，仍走 enemyTex 贴图缓存）；新增设置面板按钮与切换函数 cycleEnemyArt()。
# 改了什么（共 6 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 整块替换 enemySprite：新增 ENEMY_ART = 'orbs'、ENEMY_ART_LIST 四套风格（key/name/tip）、ENEMY_SHAPE 把 16 种敌人映射到形状（normal circle、fast tri、armor hex、shield ring、boss star、healer cross、splitter blob、spawn2 circle、bomber spike、elite star、charger rect、thief diamond、phase ring、bulwark hex、airdrop tri）、
#      enemyShapePath(g, shape, cc, rad)（按 shape 构建 Canvas 路径：tri 三顶点、hex 六顶点、star 10 顶点交替换半径 rad 与 rad*0.52、rect 方形、diamond 菱形、spike 16 顶点锯齿、cross 十字、blob 12 顶点半径带 sin 扰动、ring 内外两圆、其余整圆，最后 closePath）；
#      新 enemySprite(color, r, flash, style, type)：style 默认 ENEMY_ART || 'orbs'；缓存键扩展为 color|Math.round(r*10)|flash|style|type；rr = Math.max(6, r) * 1.3，size = Math.ceil(rr * 2.6)（旧版 2.3，为装饰留出边距）；
#      按 style 分支绘制：shapes 用几何路径 + 渐变填充 + 描边（线宽 max(1.6, rr*0.14)）+ 左上白色高光；faces 为球体 + 双眼（眼白与瞳孔）+ 嘴（boss/elite/charger 画锯齿凶嘴，其余画微笑弧）；armored 画半径 rr*0.84 球体 + 6 段外圈装甲弧（步长 1.047 rad）+ 内圈白弧 + 中心亮点；其余走原版发光球；
#   ② 调用点：`var _tex = enemySprite(e.color, e.r, e.hitFlash > 0);` 改为多传 ENEMY_ART 与 e.type；
#   ③ 设置面板在 #setFxBtn 之后新增 #setArtBtn「🎨 敌人美术：发光球」（背景 rgba(60,40,100,.85)）；
#   ④ 在 var ENEMY_ART = 'orbs'; 之后紧跟 enemyArtName(key)（查 ENEMY_ART_LIST 返回 name，未知 key 回落第一个名称）与 cycleEnemyArt()（按当前 ENEMY_ART 在列表中的下标取下一项、更新 ENEMY_ART、清空 enemyTex = {} 让贴图按新风格重建、更新 #setArtBtn 文案、showTip 介绍、try saveSettings()、若 draw 存在则立即重绘、返回新 key）；
#   ⑤ saveSettings 的 td_settings JSON 增加 art: ENEMY_ART 字段；紧接的 ⑥ 是相同文本的占位 rep（`var raw = localStorage.getItem('td_settings');` 新旧相同），没有真正从存档恢复 ENEMY_ART。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v811.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_q_perf（旧 enemySprite/enemyTex 与新调用点 `_tex = enemySprite(e.color, e.r, e.hitFlash > 0)`）、p_l_music（saveSettings 三元 JSON 行与 #setFxBtn 行）、p_a5（loadSettings 的 `var raw = ...` 行）等前序补丁。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；6 处都通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 阅读提示（仅按代码可见行为）：本文件没有给 #setArtBtn 绑定 click 监听，cycleEnemyArt() 在可见代码中没有调用点；同时 ⑥ 是占位，loadSettings 没有读取 art 字段——所以「保存美术设置」写了键但重进游戏不会自动恢复风格，按钮点击也不会触发切换（这些缺口旧注释已指出，本轮只记录不改代码）。
# 改版注意：四套风格共用 enemyTex 缓存字典，切风格必须清缓存（cycleEnemyArt 已做）；「装甲派」只是外观，和壁垒兵/重甲等战斗机制无关；ENEMY_SHAPE 漏掉的新怪会回落 circle；改绘制只影响贴图，不改变敌人半径/速度/血量等战斗数值。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 替换全局 s 中的整段 old 为 new，label 供日志，cnt 为严格匹配次数（默认全文一次），无返回值。
    # 断言不过会抛错止于内存阶段；由于函数/缓存键/调用点有联动，不能将某个 cnt 当宽松检查。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 敌人贴图：支持 4 套美术风格（全部程序绘制、无图片资源，仍然走贴图缓存所以不损性能）
# 整块替换原 enemySprite；新增 ENEMY_ART_LIST、ENEMY_SHAPE、enemyShapePath、多风格 enemySprite。缓存键加入 style/type，
# 每种风格用同一 canvas 程序画渐变、表情或装甲块，不请求网络；新函数只有静态表和局部绘制，不修改敌人数值。
rep("""function enemySprite(color, r, flash){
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
}""",
"""/* ===== v8.11 敌人美术风格（可切换）=====
   毛毛要求「敌人美术优化，多准备几版」→ 这里做 4 套完全程序绘制的风格（零图片资源），
   在设置面板里一键切换、随时对比；仍然走贴图缓存，所以多套风格不会拖慢性能。 */
var ENEMY_ART = 'orbs';
var ENEMY_ART_LIST = [
  { key:'orbs',    name:'发光球（原版）', tip:'渐变发光球体，最省性能' },
  { key:'shapes',  name:'几何派',         tip:'每种敌人一种几何外形，辨识度最高' },
  { key:'faces',   name:'表情派',         tip:'球体 + 眼睛嘴巴，更可爱有生命感' },
  { key:'armored', name:'装甲派',         tip:'球体 + 装甲片与尖刺，硬核质感' }
];
/* 每种敌人对应的几何形状（几何派用）*/
var ENEMY_SHAPE = {
  normal:'circle', fast:'tri', armor:'hex', shield:'ring', boss:'star',
  healer:'cross', splitter:'blob', spawn2:'circle', bomber:'spike',
  elite:'star', charger:'rect', thief:'diamond', phase:'ring',
  bulwark:'hex', airdrop:'tri'
};
function enemyShapePath(g, shape, cc, rad){
  g.beginPath();
  if (shape === 'tri'){
    for (var i = 0; i < 3; i++){ var a = -Math.PI / 2 + i * 2.094; var x = cc + Math.cos(a) * rad, y = cc + Math.sin(a) * rad; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  } else if (shape === 'hex'){
    for (var j = 0; j < 6; j++){ var a2 = -Math.PI / 2 + j * 1.047; var x2 = cc + Math.cos(a2) * rad, y2 = cc + Math.sin(a2) * rad; j ? g.lineTo(x2, y2) : g.moveTo(x2, y2); }
  } else if (shape === 'star'){
    for (var k = 0; k < 10; k++){ var a3 = -Math.PI / 2 + k * 0.628, rr2 = (k % 2) ? rad * 0.52 : rad; var x3 = cc + Math.cos(a3) * rr2, y3 = cc + Math.sin(a3) * rr2; k ? g.lineTo(x3, y3) : g.moveTo(x3, y3); }
  } else if (shape === 'rect'){
    g.rect(cc - rad * 0.86, cc - rad * 0.86, rad * 1.72, rad * 1.72);
  } else if (shape === 'diamond'){
    g.moveTo(cc, cc - rad); g.lineTo(cc + rad * 0.82, cc); g.lineTo(cc, cc + rad); g.lineTo(cc - rad * 0.82, cc);
  } else if (shape === 'spike'){
    for (var m = 0; m < 16; m++){ var a4 = m * 0.393, r4 = (m % 2) ? rad * 0.62 : rad * 1.12; var x4 = cc + Math.cos(a4) * r4, y4 = cc + Math.sin(a4) * r4; m ? g.lineTo(x4, y4) : g.moveTo(x4, y4); }
  } else if (shape === 'cross'){
    var w1 = rad * 0.34;
    g.moveTo(cc - w1, cc - rad); g.lineTo(cc + w1, cc - rad); g.lineTo(cc + w1, cc - w1); g.lineTo(cc + rad, cc - w1);
    g.lineTo(cc + rad, cc + w1); g.lineTo(cc + w1, cc + w1); g.lineTo(cc + w1, cc + rad); g.lineTo(cc - w1, cc + rad);
    g.lineTo(cc - w1, cc + w1); g.lineTo(cc - rad, cc + w1); g.lineTo(cc - rad, cc - w1); g.lineTo(cc - w1, cc - w1);
  } else if (shape === 'blob'){
    for (var n = 0; n < 12; n++){ var a5 = n * 0.524, r5 = rad * (0.86 + Math.sin(n * 1.9) * 0.14); var x5 = cc + Math.cos(a5) * r5, y5 = cc + Math.sin(a5) * r5; n ? g.lineTo(x5, y5) : g.moveTo(x5, y5); }
  } else if (shape === 'ring'){
    g.arc(cc, cc, rad * 0.78, 0, 6.3); g.moveTo(cc + rad, cc); g.arc(cc, cc, rad, 0, 6.3, true);
  } else {
    g.arc(cc, cc, rad, 0, 6.3);
  }
  g.closePath();
}
function enemySprite(color, r, flash, style, type){
  style = style || ENEMY_ART || 'orbs';
  var key = color + '|' + Math.round(r * 10) + '|' + (flash ? 1 : 0) + '|' + style + '|' + (type || '');
  if (enemyTex[key]) return enemyTex[key];
  var rr = Math.max(6, r) * 1.3;                 // 球半径（留出描边余量）
  var size = Math.ceil(rr * 2.6);
  var c = document.createElement('canvas');
  c.width = c.height = size;
  var g = c.getContext('2d');
  var cc = size / 2;
  var c1 = flash ? '#ffffff' : color;
  var gd = g.createRadialGradient(cc - rr * 0.35, cc - rr * 0.35, rr * 0.15, cc, cc, rr);
  gd.addColorStop(0, '#ffffff');
  gd.addColorStop(0.35, c1);
  gd.addColorStop(1, 'rgba(10,16,30,.9)');
  if (style === 'shapes'){
    /* —— 几何派：每种敌人一个外形（三角/六边/星形/菱形/十字/锯齿…）—— */
    enemyShapePath(g, ENEMY_SHAPE[type] || 'circle', cc, rr);
    g.fillStyle = gd; g.fill();
    g.strokeStyle = c1; g.lineWidth = Math.max(1.6, rr * 0.14); g.stroke();
    g.globalAlpha = 0.5; g.fillStyle = 'rgba(255,255,255,.35)';
    g.beginPath(); g.arc(cc - rr * 0.3, cc - rr * 0.3, rr * 0.18, 0, 6.3); g.fill();
    g.globalAlpha = 1;
  } else if (style === 'faces'){
    /* —— 表情派：球体 + 眼睛 + 嘴（眼睛带高光，看起来有生命）—— */
    g.fillStyle = gd;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.fill();
    g.strokeStyle = c1; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.stroke();
    var er = rr * 0.24, ex = rr * 0.36, ey = -rr * 0.12;
    [-1, 1].forEach(function(sgn){
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(cc + sgn * ex, cc + ey, er, 0, 6.3); g.fill();
      g.fillStyle = '#101828';
      g.beginPath(); g.arc(cc + sgn * ex + sgn * er * 0.18, cc + ey + er * 0.12, er * 0.55, 0, 6.3); g.fill();
    });
    g.strokeStyle = 'rgba(16,24,40,.85)'; g.lineWidth = Math.max(1.4, rr * 0.11);
    g.beginPath();
    if (type === 'boss' || type === 'elite' || type === 'charger'){
      g.moveTo(cc - rr * 0.34, cc + rr * 0.42);           /* 凶：咧嘴 */
      g.lineTo(cc - rr * 0.12, cc + rr * 0.26);
      g.lineTo(cc + rr * 0.12, cc + rr * 0.46);
      g.lineTo(cc + rr * 0.34, cc + rr * 0.28);
    } else {
      g.arc(cc, cc + rr * 0.30, rr * 0.28, 0.25, Math.PI - 0.25);   /* 呆萌：微笑弧 */
    }
    g.stroke();
  } else if (style === 'armored'){
    /* —— 装甲派：球体 + 装甲环 + 外圈装甲片（硬核质感）—— */
    g.fillStyle = gd;
    g.beginPath(); g.arc(cc, cc, rr * 0.84, 0, 6.3); g.fill();
    g.strokeStyle = c1; g.lineWidth = Math.max(2, rr * 0.18);
    for (var p2 = 0; p2 < 6; p2++){
      var ap = p2 * 1.047 + 0.3;
      g.beginPath();
      g.arc(cc, cc, rr, ap - 0.28, ap + 0.28);
      g.stroke();
    }
    g.lineWidth = Math.max(2, rr * 0.22); g.strokeStyle = 'rgba(255,255,255,.5)';
    g.beginPath(); g.arc(cc, cc, rr * 0.46, 0.6, 2.4); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.beginPath(); g.arc(cc, cc, rr * 0.16, 0, 6.3); g.fill();
  } else {
    g.fillStyle = gd;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.fill();
    g.strokeStyle = c1; g.lineWidth = 1.6;
    g.beginPath(); g.arc(cc, cc, rr, 0, 6.3); g.stroke();
  }
  var o = { cv: c, size: size, r: rr, base: r };
  enemyTex[key] = o;
  return o;
}""", '敌人多风格贴图')

# ② 调用点带上风格与类型
# 若只替换生成风格却漏改 drawImage 的调用，新增 type 分支与切换按钮都不会生效；所以要求这条调用唯一。
rep("    var _tex = enemySprite(e.color, e.r, e.hitFlash > 0);",
    "    var _tex = enemySprite(e.color, e.r, e.hitFlash > 0, ENEMY_ART, e.type);   /* v8.11：按当前美术风格取贴图 */", '调用点带风格')

# ③ 设置面板加「敌人美术」按钮
# 在设置面板既有 setFxBtn 下方放 setArtBtn；按钮仅负责触发（本文件没有单独绑定它的点击），不能误删别的设置控件。
rep("""  <button class="btn" id="setFxBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(40,60,100,.85)">✨ 画质：高</button>""",
"""  <button class="btn" id="setFxBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(40,60,100,.85)">✨ 画质：高</button>
  <button class="btn" id="setArtBtn" style="margin-top:6px;padding:13px 30px;font-size:15px;background:rgba(60,40,100,.85)">🎨 敌人美术：发光球</button>""", '设置面板加美术按钮')

# ④ 美术切换逻辑 + 持久化
# 在 ENEMY_ART 初始声明紧跟 enemyArtName（未知名回落第一套）与 cycleEnemyArt（循环风格、清 enemyTex、更新按钮、
# 提示、保存设置、重画并返回新 key）。清缓存用来避免沿用旧风格贴图；若漏掉会按钮变了但画面不变。
rep("""var ENEMY_ART = 'orbs';""",
"""var ENEMY_ART = 'orbs';
function enemyArtName(key){
  for (var i = 0; i < ENEMY_ART_LIST.length; i++) if (ENEMY_ART_LIST[i].key === key) return ENEMY_ART_LIST[i].name;
  return ENEMY_ART_LIST[0].name;
}
function cycleEnemyArt(){
  var i0 = 0;
  for (var i = 0; i < ENEMY_ART_LIST.length; i++) if (ENEMY_ART_LIST[i].key === ENEMY_ART) i0 = i;
  var next = ENEMY_ART_LIST[(i0 + 1) % ENEMY_ART_LIST.length];
  ENEMY_ART = next.key;
  enemyTex = {};                     /* 清贴图缓存：换风格后要重新生成 */
  var b = document.getElementById('setArtBtn');
  if (b) b.textContent = '🎨 敌人美术：' + next.name;
  showTip('敌人美术：' + next.name + ' —— ' + next.tip);
  try { saveSettings(); } catch (e) {}
  if (typeof draw === 'function') draw();
  return next.key;
}""", '美术切换逻辑')

# ⑤ 存读设置里带上 art
# 保存时只多写 art 字段；紧接着“读档恢复”是相同文本的占位，不提供读取 art 的逻辑，不能误以为已持久化恢复。
# 此外本文件没有为 setArtBtn 添加事件监听；这两处是历史留档边界，仅报告，不在本轮修改原逻辑。
rep("  try { localStorage.setItem('td_settings', JSON.stringify({ sfx: SFX_ON, fx: LOW_FX, mus: MUSIC_ON })); } catch (e) {}",
    "  try { localStorage.setItem('td_settings', JSON.stringify({ sfx: SFX_ON, fx: LOW_FX, mus: MUSIC_ON, art: ENEMY_ART })); } catch (e) {}", '保存美术设置')
rep("""    var raw = localStorage.getItem('td_settings');""",
"""    var raw = localStorage.getItem('td_settings');""", '占位')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.11 敌人美术补丁完成 ---')
