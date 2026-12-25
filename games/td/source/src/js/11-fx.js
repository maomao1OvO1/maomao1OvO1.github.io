/* ══════════════════════════════════════════════════════════════════════════
 * 11-fx.js —— 特效池：飘字 / 爆炸 / 弹道对象的复用管理
 *
 * 来源：game.html 第 3877-3897 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】纯视觉特效的数据池与“投放”接口：光束、上浮飘字、爆炸粒子、命中圈，以及
 *         屏幕横幅/受击红闪的计时状态。这里只登记对象、不画图也不删对象；真正的
 *         按帧老化/移除在 16-loop.js，绘制在 12-draw.js。特效不参与伤害结算。
 * 【加载顺序 / 被谁调用】第 11 个加载（在 09-fire.js 等战斗逻辑之后、12-draw.js
 *         与 16-loop.js 之前）。addBeam() 主要由 09-fire.js 的 hitEnemy() 调用；
 *         addHealBeam() 由 08-boss.js 的医疗兵治疗逻辑调用；addFloat()/burst()/
 *         showBanner()/flashHurt() 被战斗、技能、经济与 UI 等多个模块调用。
 * 【依赖】不直接访问 DOM 或 canvas；只维护全局数组 beams/floats/parts/rings、banner、
 *         bannerT、hurtT。调用方传入的坐标是逻辑像素、颜色是 CSS 字符串；消费者为
 *         12-draw.js 的绘制函数与 16-loop.js 的 frame() 更新循环。
 * 【主要流程】调用方产生事件 → 对应 add* 函数 push 一个带 life/max 秒数的对象（或设置
 *         计时变量）→ frame() 每帧按 dt 扣 life 并移除到期项 → draw() 按剩余寿命绘制。
 * 【修改注意点】生命周期/字段名与 draw()/frame() 的读取端必须同步；数组随事件增长，
 *         09-fire.js 的 addRing() 另有硬上限防怪海膨胀。改数值/机制须同步
 *         games/td/docs/manual.md，改完重新构建 `node src/build.js` 并跑 `test/` 测试
 *         （测试读 `game.html`）。只改源码，不要直接编辑 game.html，也不要碰外部音频。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 特效池 ================= */
/* TOWERS_V6_PATCH：rings = 溅射/范围命中圈特效池（每发子弹只产生 1 个对象，不每帧新建）*/
// 特效池（均只存数据，绘制/老化在外部）：
// beams 光束 {x1,y1,x2,y2,color,life,max}；floats 飘字 {x,y,txt,color,life,max}；
// parts 粒子 {x,y,vx,vy,color,life,max,r}；rings 命中圈 {x,y,color,rad,life,max}（由 09-fire.js 的 addRing 添加）。
// banner 是当前横幅文案、bannerT 为剩余秒数；hurtT 是受击红屏剩余秒数。寿命单位均为秒。
var beams = [], floats = [], parts = [], rings = [], banner = '', bannerT = 0, hurtT = 0;
/* 添加一条短暂的光束特效（炮塔射击的视觉反馈）*/
// @param {number} x1/y1 起点像素；@param {number} x2/y2 终点像素；@param {string} color CSS 颜色；
// @returns {undefined}。副作用：往 beams 追加一条寿命 0.13 秒的光束（max 仅作淡出基准）；不判重、不设上限。
function addBeam(x1, y1, x2, y2, color){ beams.push({ x1:x1, y1:y1, x2:x2, y2:y2, color:color, life:0.13, max:0.13 }); }
/* 添加一条绿色治疗光束（奶妈怪给队友回血时用）*/
// @param {number} x1/y1/x2/y2 起终点像素；@returns {undefined}。往 beams 追加绿色、寿命 0.45 秒的
// 治疗光束（颜色固定 rgba(140,255,180,.95)）；纯视觉副作用，不直接改变血量。
function addHealBeam(x1, y1, x2, y2){ beams.push({ x1:x1, y1:y1, x2:x2, y2:y2, color:'rgba(140,255,180,.95)', life:0.45, max:0.45 }); }
/* 添加一个上浮文字（伤害数字/金币/提示语）*/
// @param {number} x/y 起始像素；@param {*} txt 文本，内部 String() 转换后保存；@param {string} color CSS 颜色。
// @returns {undefined}。副作用：往 floats 追加一条寿命 0.9 秒的飘字；无参校验、无长度上限。
function addFloat(x, y, txt, color){ floats.push({ x:x, y:y, txt:String(txt), color:color, life:0.9, max:0.9 }); }
/* 在指定位置炸开 n 个粒子（命中、死亡、爆炸都用它做视觉反馈）*/
// @param {number} x/y 发散中心像素；@param {string} color CSS 颜色；@param {number} n 要生成的粒子数。
// @returns {undefined}。副作用：向 parts 追加 n 个随机方向的粒子（角度 0~2π、速度 40~170 像素/秒、
// 寿命 0.45~0.80 秒、半径 1.5~4.0 逻辑像素）；无上限，n 由调用处控制，纯装饰不影响伤害。
function burst(x, y, color, n){
  for (var i = 0; i < n; i++){
    var a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 130;
    parts.push({ x:x, y:y, vx:Math.cos(a)*s, vy:Math.sin(a)*s, color:color, life:0.45+Math.random()*0.35, max:0.8, r:1.5+Math.random()*2.5 });
  }
}
/* 屏幕中央显示一条横幅提示（如 BOSS 来袭、套装激活），1.7 秒后自动消失 */
// @param {*} t 横幅内容（按原样保存，绘制端转字符串）；@returns {undefined}。
// 副作用：覆盖全局 banner 与 bannerT=1.7（新的横幅会顶掉旧横幅）；计时由 frame()/draw() 消费。
function showBanner(t){ banner = t; bannerT = 1.7; }
/* 触发受击红屏闪烁（漏怪扣血时调用）*/
// 无参数、无返回值；副作用：把全局 hurtT 设为 0.32 秒，让 frame 递减并在 draw 里产生短暂红屏提醒。
function flashHurt(){ hurtT = 0.32; }

