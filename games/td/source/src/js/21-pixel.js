/* ══════════════════════════════════════════════════════════════════════════
 * 22-pixel.js —— 像素图标库 + DOM 自动替换层（B 方案 · 2026-09-13）
 *
 * 【为什么要这一层】
 *   游戏里有 400 多个 emoji，但它们 99% 是**数据表里的字段**（{icon:'🔥'} 这种），
 *   真正渲染成界面时才拼进 DOM；canvas 的 fillText 里只有 1 处用 emoji。
 *   所以不需要逐个改那 300 多处数据 —— 只要在**渲染成 DOM 之后**统一替换
 *   文本节点里的 emoji 即可，一次覆盖全游戏：塔、卡牌、图鉴、天气、菜单、结算…
 *
 * 【怎么画的】
 *   每个图标都是代码绘制的【20×20 像素网格】图形（不是 emoji、不是图片素材）：
 *   先在小画布上按 20 格描边，再整数倍放大（关掉平滑），所以边缘是真方块 —— 像素感。
 *   颜色由调用处决定，用 'source-in' 合成给整块图形染色。
 *
 * 【想关掉】删掉本文件 + index.html 里的引用即可，其余代码零改动。
 * ══════════════════════════════════════════════════════════════════════════ */
/* 【模块说明（补充）】
 * 用途：纯代码绘制像素图标，并把 DOM 文本里的 emoji 统一替换为 <img class="pxi">。
 * 原头写的「22-pixel.js」是拆分前旧编号/旧名，实际文件是 21-pixel.js，由 index.html 在
 * 22-boot.js 之前加载并立即执行；末尾暴露 window.PXI 供其它脚本手动 render。自身不依赖
 * 其它游戏模块，但依赖浏览器 DOM/Canvas API：document.createElement('canvas') 创建离屏
 * 画布、getContext('2d')、toDataURL，document.createTreeWalker / MutationObserver 遍历监听。
 * DOM 影响：读取/替换 document.body 子树内文本节点，插入 .pxi 图标（样式来自 04-pixel.css），
 * 不碰主游戏画布、不改数据表中的 emoji。本地存储：不读取也不写任何存储键。
 * 主要流程：DOMContentLoaded（若已就绪立即）→ boot 首次 pxify(body) → MutationObserver
 * 捕捉新增节点并同步 pxify → render 缓存 dataURL。SHAPES 是图形路径，MAP 是字符转换表，
 * COLOR 是语义色；游戏逻辑不依赖它们，它们也没有外部图片/网络/音频请求。
 * 修改注意点：新增图标要同时补 SHAPES、MAP、COLOR（未配色会回退紫），SHAPES 只画路径，
 * 不要自行 beginPath/stroke；改 DOM 替换时勿破坏输入框/文本节点结构，注意全局正则的
 * lastIndex。改机制/数值同步 games/td/docs/manual.md；在 games/td/source 下重跑
 * `node src/build.js`，测试读 game.html，不要直接编辑生成物。音效/音乐不在此层，禁止引入
 * 外部音频文件。文件头必须保持块注释，build.js 会截掉第一个块注释结束符之前的内容。
 */
/* 整个像素层包在 IIFE（立即调用函数表达式：定义后立刻执行，只执行一次）里，避免把
 * SHAPES、缓存等内部名字漏到全局；仅通过末尾 window.PXI 对外公开指定接口。 */
(function(){
'use strict';

/* ── 图标几何：统一画在 24×24 坐标系里（中心 0,0，半径 ~11），下面再像素化 ── */
/* 图标路径表：每个属性名是图标 key，值是绘制函数(c)。
 * @param {CanvasRenderingContext2D} c render 提供的临时画布 2D 上下文；调用前已 translate
 *   到中心并 scale 到 20/24，因此这里按 24×24、中心原点、y 向下（屏幕坐标）写坐标。
 * @returns {void} 只往当前路径追加子路径（moveTo/lineTo/quadraticCurveTo/arc/rect），
 *   不 beginPath、不 stroke/fill、不改样式、不返回路径对象。stroke 与染色由 render 统一做。
 * @description 同一图标里不连续笔画靠 moveTo 断开；修改路径时保持大致在 ±11.5 半径内，
 *   别超出 20×20 像素网格，否则会被裁切。 */
var SHAPES = {
  /* 九座塔 */
  /* 火焰：顶部尖、底部圆的外焰轮廓，内部再画一枚小水滴状内焰。 */
  fire: function(c){
    c.moveTo(0,-11); c.quadraticCurveTo(6.5,-4, 6,2.5);
    c.quadraticCurveTo(5.5,8.5, 0,9.5); c.quadraticCurveTo(-5.5,8.5, -6,2.5);
    c.quadraticCurveTo(-6.5,-4, 0,-11); c.closePath();
    c.moveTo(0,-3); c.quadraticCurveTo(2.8,1.5, 0,6.2); c.quadraticCurveTo(-2.8,1.5, 0,-3); c.closePath();
  },
  /* 冰：六辐雪花。循环 i=0..5、每 60° 画一条主轴，并在半径 4.5 与 8 处各画一对斜分叉。 */
  ice: function(c){
    for (var i=0;i<6;i++){ var a=i*Math.PI/3, dx=Math.cos(a), dy=Math.sin(a);
      c.moveTo(0,0); c.lineTo(dx*11,dy*11);
      c.moveTo(dx*4.5,dy*4.5); c.lineTo(dx*4.5-dy*3.2, dy*4.5+dx*3.2);
      c.moveTo(dx*4.5,dy*4.5); c.lineTo(dx*4.5+dy*3.2, dy*4.5-dx*3.2);
      c.moveTo(dx*8,dy*8);   c.lineTo(dx*8-dy*2.4, dy*8+dx*2.4);
      c.moveTo(dx*8,dy*8);   c.lineTo(dx*8+dy*2.4, dy*8-dx*2.4);
    }
  },
  /* 闪电：上部宽、折向右再劈向左下的单个闭合闪电多边形。 */
  bolt: function(c){
    c.moveTo(-2,-11); c.lineTo(7.5,-11); c.lineTo(2.5,-2.5);
    c.lineTo(8.5,-2.5); c.lineTo(-4.5,11); c.lineTo(0.5,1.5); c.lineTo(-6,1.5); c.closePath();
  },
  /* 毒：圆顶骷髅/毒瓶轮廓加下齿，内部两个小圆像眼窝；用六个坐标组成主体。 */
  poison: function(c){
    c.moveTo(-8,-2.5); c.quadraticCurveTo(-8,-11, 0,-11); c.quadraticCurveTo(8,-11, 8,-2.5);
    c.lineTo(8,3.5); c.lineTo(4.5,3.5); c.lineTo(4.5,7.5);
    c.lineTo(-4.5,7.5); c.lineTo(-4.5,3.5); c.lineTo(-8,3.5); c.closePath();
    c.moveTo(-1.2,-4.2); c.arc(-3.6,-4.2,2.4,0,6.284);
    c.moveTo(6,-4.2);    c.arc(3.6,-4.2,2.4,0,6.284);
  },
  /* 物理：一把锤子，上面横向矩形锤头，下面窄竖矩形锤柄。 */
  phys: function(c){ c.rect(-10,-9.5,20,7.5); c.rect(-2.5,-2,5,11.5); },
  /* 辅助：盾形外轮廓，中间加号（十字两笔）表示增益光环。盾形与 shield 的轮廓相近。 */
  aura: function(c){
    c.moveTo(0,-11); c.lineTo(9,-7.5); c.lineTo(9,1);
    c.quadraticCurveTo(9,8, 0,11); c.quadraticCurveTo(-9,8, -9,1);
    c.lineTo(-9,-7.5); c.closePath();
    c.moveTo(-2.4,-1); c.lineTo(2.4,-1); c.moveTo(0,-3.4); c.lineTo(0,1.4);
  },
  /* 狙击：瞄准准星——两个同心圆、中心一小圆点，以及穿过圆心向上下左右伸出的十字刻线。 */
  snipe: function(c){
    c.moveTo(7.5,0); c.arc(0,0,7.5,0,6.284);
    c.moveTo(11,0);  c.arc(0,0,11,0,6.284);
    c.moveTo(-11.5,0); c.lineTo(-5,0); c.moveTo(5,0); c.lineTo(11.5,0);
    c.moveTo(0,-11.5); c.lineTo(0,-5); c.moveTo(0,5); c.lineTo(0,11.5);
    c.moveTo(1.6,0); c.arc(0,0,1.6,0,6.284);
  },
  /* 迫击炮/炸弹：上半圆顶、下方直筒的弹体剪影，腰部一条横线代表引信分界。 */
  bomb: function(c){
    c.moveTo(0,-11); c.quadraticCurveTo(5.2,-6.5, 5.2,2.5);
    c.lineTo(5.2,7.5); c.lineTo(-5.2,7.5); c.lineTo(-5.2,2.5);
    c.quadraticCurveTo(-5.2,-6.5, 0,-11); c.closePath();
    c.moveTo(-8.5,-3.5); c.lineTo(8.5,-3.5);
  },
  /* 机枪：循环 i=-1、0、1 并排画三枚尖顶子弹/弹药条，每个宽约 4.8、高 17.5。 */
  mg: function(c){
    for (var i=-1;i<=1;i++){ var x=i*7;
      c.moveTo(x-2.4,-10); c.lineTo(x+2.4,-10); c.lineTo(x+2.4,1.5);
      c.lineTo(x,7.5); c.lineTo(x-2.4,1.5); c.closePath();
    }
  },
  /* 界面通用 */
  /* 金币：两个同心圆，外圈像硬币边缘、内圈增加币面层次。 */
  coin:  function(c){ c.moveTo(11,0); c.arc(0,0,11,0,6.284); c.moveTo(5,0); c.arc(0,0,5,0,6.284); },
  /* 星：从圆心向外画 5 片尖芒（半径 0→11），起点从正上方并每次转 2.513 弧度，像五角星芒。 */
  star:  function(c){ for(var i=0;i<5;i++){ var a=-Math.PI/2+i*2.513;
             c.moveTo(0,0); c.lineTo(11*Math.cos(a),11*Math.sin(a));
             c.lineTo(11*Math.cos(a+1.257),11*Math.sin(a+1.257)); } },
  /* 奖杯：上宽下窄的杯身、两侧弧形杯耳、竖直杯脚、底座横线。 */
  trophy:function(c){ c.moveTo(-7,-10); c.lineTo(7,-10); c.lineTo(5,1); c.lineTo(-5,1); c.closePath();
             c.moveTo(-7,-8); c.quadraticCurveTo(-12,-6,-7,-1);
             c.moveTo(7,-8);  c.quadraticCurveTo(12,-6,7,-1);
             c.moveTo(0,1); c.lineTo(0,7); c.moveTo(-5,7); c.lineTo(5,7); c.moveTo(-6,10); c.lineTo(6,10); },
  /* 锁：矩形锁体加向上拱起的 U 形锁梁（未锁图标也沿用此图，仅换颜色）。 */
  lock:  function(c){ c.rect(-8,-1,16,11);
             c.moveTo(-5,-1); c.lineTo(-5,-6); c.quadraticCurveTo(-5,-11,0,-11);
             c.quadraticCurveTo(5,-11,5,-6); c.lineTo(5,-1); },
  /* 对勾：三点的折线勾，用于已完成状态。 */
  check: function(c){ c.moveTo(-10,1); c.lineTo(-3,8); c.lineTo(10,-8); },
  /* 盾牌：顶部尖角、左右竖边、底部弧收拢的盾形。 */
  shield:function(c){ c.moveTo(0,-11); c.lineTo(9,-7.5); c.lineTo(9,1);
             c.quadraticCurveTo(9,8, 0,11); c.quadraticCurveTo(-9,8, -9,1); c.lineTo(-9,-7.5); c.closePath(); },
  /* 书：展开书本的左右页外轮廓（下缘弧线）与中间竖直书脊。 */
  book:  function(c){ c.moveTo(0,-8); c.quadraticCurveTo(-5,-10.5,-10,-8.5); c.lineTo(-10,8.5);
             c.quadraticCurveTo(-5,6.5,0,9); c.quadraticCurveTo(5,6.5,10,8.5); c.lineTo(10,-8.5);
             c.quadraticCurveTo(5,-10.5,0,-8); c.closePath(); c.moveTo(0,-8); c.lineTo(0,9); },
  /* 文档：右上折角的矩形页，折角内线画出翻折三角，页身两条横线代表正文。 */
  page:  function(c){ c.moveTo(-8,-11); c.lineTo(4,-11); c.lineTo(8,-7); c.lineTo(8,11); c.lineTo(-8,11); c.closePath();
             c.moveTo(4,-11); c.lineTo(4,-7); c.lineTo(8,-7);
             c.moveTo(-4,-2); c.lineTo(4,-2); c.moveTo(-4,3); c.lineTo(4,3); },
  /* 日历：矩形页框、顶部横分隔线、左右两个装订环，下面一条日期横线。 */
  calendar:function(c){ c.rect(-9.5,-7.5,19,16); c.moveTo(-9.5,-2); c.lineTo(9.5,-2);
             c.moveTo(-5.5,-11); c.lineTo(-5.5,-7.5); c.moveTo(5.5,-11); c.lineTo(5.5,-7.5);
             c.moveTo(-5,3); c.lineTo(5,3); },
  /* 学士帽：上面菱形帽顶，下面一条 U 形帽围弧线。 */
  grad:  function(c){ c.moveTo(0,-10); c.lineTo(11,-4); c.lineTo(0,2); c.lineTo(-11,-4); c.closePath();
             c.moveTo(-6,-0.5); c.lineTo(-6,6); c.quadraticCurveTo(0,9.5,6,6); c.lineTo(6,-0.5); },
  /* 星图/星系：外圆内数段不规则连线，表示星座。 */
  galax: function(c){ c.moveTo(11,0); c.arc(0,0,11,0,6.284);
             c.moveTo(1.5,-8); c.lineTo(4,4); c.moveTo(1.5,-8); c.lineTo(-4.5,2);
             c.moveTo(-8,-1); c.lineTo(-2,3); c.moveTo(8,6); c.lineTo(3,8); },
  /* 无穷：左右并排两个半径 5 的圆，圆心分别在 (-5,0)、(5,0)，组成 ♾ 横八轮廓。 */
  inf:   function(c){ c.moveTo(-1,0); c.arc(-5,0,5,0,6.284);
             c.moveTo(9,0); c.arc(5,0,5,0,6.284); },
  /* 云/天气：两个不等大的圆弧云团加底部水平线。 */
  cloud: function(c){ c.moveTo(-4,-1); c.arc(-4,-3,4.5,0,6.284);
             c.moveTo(2,-2); c.arc(2,-3,5.5,0,6.284);
             c.moveTo(-11,3); c.lineTo(9,3); },
  /* 保存/存储：软盘外框、下方标签面板和上方缺口的滑片轮廓。 */
  disk:  function(c){ c.rect(-11,-11,22,22); c.rect(-5,-2,10,11);
             c.moveTo(-6,-11); c.lineTo(-6,-5); c.lineTo(6,-5); c.lineTo(6,-11); },
  /* 购物车：左边把手折到车斗，右开口的车篮线条与两个小圆轮。 */
  cart:  function(c){ c.moveTo(-11,-8); c.lineTo(-7,-8); c.lineTo(-3,4); c.lineTo(8,4);
             c.lineTo(11,-4); c.lineTo(-6,-4);
             c.moveTo(1.6,8); c.arc(0,8,1.6,0,6.284); c.moveTo(7.6,8); c.arc(6,8,1.6,0,6.284); },
  /* 地图：矩形地图内的折线路线，以及左上方伸出框外的图钉杆。 */
  map:   function(c){ c.rect(-10,-8,20,16); c.moveTo(-10,-2.5); c.lineTo(-3.5,-2.5); c.lineTo(-3.5,2.5);
             c.lineTo(3.5,2.5); c.lineTo(3.5,-2.5); c.lineTo(10,-2.5); c.moveTo(-6,-8); c.lineTo(-6,-11.5); },
  /* 刷新：一段约 292° 的环形弧线，配左上角折线箭头，表示重新检查/换一批。 */
  refresh:function(c){ c.moveTo(7,-7); c.arc(0,0,10,-0.9,4.2);
             c.moveTo(-8,-7.5); c.lineTo(-7.5,-2.5); c.lineTo(-2.8,-3.6); },
  /* 设置齿轮：六条向外放射的齿线、外圆轮廓与中心小圆孔。 */
  gear:  function(c){ for(var i=0;i<6;i++){ var a=i*Math.PI/3+0.26;
             c.moveTo(5.6*Math.cos(a),5.6*Math.sin(a)); c.lineTo(10*Math.cos(a),10*Math.sin(a)); }
             c.moveTo(7.5,0); c.arc(0,0,7.5,0,6.284); c.moveTo(3,0); c.arc(0,0,3,0,6.284); },
  /* 播放：向右指的三角形，用于继续/开始。 */
  play:  function(c){ c.moveTo(-6,-9.5); c.lineTo(8.5,0); c.lineTo(-6,9.5); c.closePath(); },
  /* 暂停：左右两条等高的竖矩形。 */
  pause: function(c){ c.rect(-7,-9,5,18); c.rect(2,-9,5,18); },
  /* 帮助：问号的弯钩与竖尾，下方另一点；整体是问号轮廓。 */
  help:  function(c){ c.moveTo(-4.5,-4.5); c.quadraticCurveTo(-4.5,-9,0,-9);
             c.quadraticCurveTo(5,-9,5,-4); c.quadraticCurveTo(5,0.5,0,1.5); c.lineTo(0,5);
             c.moveTo(1.7,8.5); c.arc(0,8.5,1.7,0,6.284); },
  /* 心：左右对称的爱心双瓣与底部收尖，用于支持作者等正向入口。 */
  heart: function(c){ c.moveTo(0,9); c.quadraticCurveTo(-11,1,-11,-4);
             c.quadraticCurveTo(-11,-10,-5.5,-10); c.quadraticCurveTo(-1.5,-10,0,-5);
             c.quadraticCurveTo(1.5,-10,5.5,-10); c.quadraticCurveTo(11,-10,11,-4);
             c.quadraticCurveTo(11,1,0,9); },
  /* 波次：上方水滴/浪花状弧线，下方一根底线横线。 */
  wave:  function(c){ c.moveTo(0,-9); c.quadraticCurveTo(6,-2,0,5); c.quadraticCurveTo(-6,-2,0,-9);
             c.moveTo(0,5); c.lineTo(0,11); c.moveTo(-6,11); c.lineTo(6,11); },
  /* 主动技能：四方向短光芒（上下左右各一短线）加一个圆环，表示可释放的技能脉冲。 */
  skill: function(c){ for(var i=0;i<4;i++){ var a=i*Math.PI/2;
             c.moveTo(9*Math.cos(a),9*Math.sin(a)); c.lineTo(11.5*Math.cos(a),11.5*Math.sin(a)); }
             c.moveTo(7,0); c.arc(0,0,7,0,6.284); },
  /* 卡牌：竖直矩形卡片边框，内部三条横线（最后一条略短）代表卡面说明。 */
  card:  function(c){ c.rect(-8,-11,16,22); c.moveTo(-4,-5); c.lineTo(4,-5); c.moveTo(-4,0); c.lineTo(4,0); c.moveTo(-4,5); c.lineTo(2,5); },
  /* 骰子/随机：方框内两个点（左上与右下）表示随机选项或换牌。 */
  dice:  function(c){ c.rect(-9,-9,18,18); c.moveTo(-3.5,-3.5); c.arc(-3.5,-3.5,1.8,0,6.284);
             c.moveTo(5.3,3.5); c.arc(3.5,3.5,1.8,0,6.284); },
  /* 加号：横竖两条等长交叉线，用于获得/增益。 */
  plus:  function(c){ c.moveTo(-9,0); c.lineTo(9,0); c.moveTo(0,-9); c.lineTo(0,9); },
  /* 上升：尖端向上的实心三角。 */
  up:    function(c){ c.moveTo(0,-9); c.lineTo(8,2); c.lineTo(-8,2); c.closePath(); },
  /* 下降：尖端向下的实心倒三角，警示用。 */
  down:  function(c){ c.moveTo(0,9); c.lineTo(8,-2); c.lineTo(-8,-2); c.closePath(); }
};

/* ── emoji → 图标名（覆盖游戏里实际用到的全部）── */
/* emoji 到 SHAPES key 的转换表。键是界面/数据表里出现的字符，值必须是 SHAPES 已有的图标名；
 * 同一个图标常收多种同义字符（例如 💰/💵/🪙 都是 coin，⭐/🌟/✨ 都是 star）。带 U+FE0F
 * （emoji 呈现变体选择符，不可见）和不带的写法要同时列入，因为浏览器/源文件里的 emoji
 * 不一定带这个字符；漏了就会出现有的地方变成像素图、有的仍显示原 emoji。替换后的 img
 * 保留原字符作 alt，既便于可访问性也便于识别/回退。改表后同步补 SHAPES 和 COLOR。 */
var MAP = {
  '🔥':'fire','❄️':'ice','❄':'ice','⚡':'bolt','☠️':'poison','☠':'poison','💥':'bomb','🔨':'phys','📡':'aura','🎯':'snipe','🔫':'mg',
  '💰':'coin','💵':'coin','🪙':'coin','🌟':'star','⭐':'star','✨':'star','🏆':'trophy','🔒':'lock','🔓':'lock',
  '✅':'check','✔️':'check','☑️':'check','🛡️':'shield','🛡':'shield',
  '📖':'book','📚':'book','📄':'page','📝':'page','📅':'calendar','🎓':'grad','🌌':'galax','♾️':'inf','♾':'inf',
  '🌤️':'cloud','🌤':'cloud','💾':'disk','🛒':'cart','🗺️':'map','🗺':'map','🔄':'refresh','⚙️':'gear','⚙':'gear',
  '▶️':'play','▶':'play','⏸️':'pause','⏸':'pause','❓':'help','❔':'help','💛':'heart','❤️':'heart','❤':'heart',
  '🌊':'wave','🌀':'wave','🧩':'card','🎴':'card','🎲':'dice','➕':'plus','⬆️':'up','🔺':'up','🔻':'down','🔽':'down'
};

/* render 生成的 PNG dataURL 缓存与淘汰顺序：CACHE 的键是「图标名|边长|颜色」，
 * CACHE_ORDER 按写入先后保存键名，超过上限时删最旧一项。只放内存、不写 localStorage，
 * 刷新页面即清空；同一图标不同尺寸/颜色各占一项。 */
var CACHE = {}, CACHE_ORDER = [];

/* ── 渲染：小网格描边 → 整数倍放大 → 染色 → dataURL ── */
/* 生成并缓存指定图标的像素风 dataURL。
 * @param {string} name SHAPES 的图标 key；不认识时返回 null（不抛错）
 * @param {number} [size] 输出正方形边长（像素），假值/省略按 40；如 44 是 pxify 的默认显示边长
 * @param {string} [color] 填充色（CSS 颜色字符串），假值/省略用 '#bb9cff'
 * @returns {string|null} 'data:image/png;base64,…' 可直接作为 img.src；未知 name 返回 null。
 * @description 副作用：创建两张离屏 canvas（不挂进 DOM）、写入内存缓存，超过 200 项 FIFO
 *   淘汰。先在一个 20×20 小画布上把 SHAPES 的 24×24 路径缩放后描白线（lineWidth=2.8 是
 *   缩放前单位）；再用关闭平滑的 drawImage 放大到 size×size，得到方块边缘；最后用
 *   'source-in' 只把已有不透明像素整体染成目标色（透明区保持透明）。toDataURL 默认 PNG。
 *   canvas/编码异常未被捕获，由调用方兜底。尺寸不做上限校验，调用方应传合理值。 */
function render(name, size, color){
  if (!SHAPES[name]) return null;
  color = color || '#bb9cff';
  size = size || 40;
  var key = name + '|' + size + '|' + color;
  if (CACHE[key]) return CACHE[key];

  var N = 20;                                  /* 像素网格：20×20 */
  var t = document.createElement('canvas'); t.width = t.height = N;
  var tc = t.getContext('2d');
  tc.save(); tc.translate(N/2, N/2); tc.scale(N/24, N/24);
  tc.lineJoin = 'miter'; tc.lineCap = 'butt'; tc.lineWidth = 2.8; tc.strokeStyle = '#FBF9FE';
  tc.beginPath(); SHAPES[name](tc); tc.stroke(); tc.restore();

  var cv = document.createElement('canvas'); cv.width = cv.height = size;
  var c = cv.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.drawImage(t, 0, 0, N, N, 0, 0, size, size);
  c.globalCompositeOperation = 'source-in';    /* 整块染色 */
  c.fillStyle = color; c.fillRect(0, 0, size, size);

  var url = cv.toDataURL();
  CACHE[key] = url; CACHE_ORDER.push(key);
  if (CACHE_ORDER.length > 200){ delete CACHE[CACHE_ORDER.shift()]; }
  return url;
}

/* 图标配色：v9.3 起「一个图标一个颜色」——
   之前 17 个图标共用 #bb9cff、6 个共用 #e6b95c，整版图标看起来就是「一片紫」；
   毛毛的原话是「美术会从彩色卡成紫色」。现在按语义给每个图标独立色，既好认又丰富。 */
/* 语义色表：key 与 SHAPES 对应，值是十六进制 CSS 颜色；用来在替换 DOM 时调用 colorOf。
 * 塔用元素语义色、货币用金橙、正向反馈用绿、信息和中性用冷/灰紫、警示用红。未登记的
 * key（比如当前没有专门的 skill 色）统一由 colorOf 回退到 #bb9cff；表中 ice2 暂无同名
 * SHAPES，仅保留旧数据，不会导致渲染失败。 */
var COLOR = {
  /* 九座塔：元素语义色，必须一眼区分 */
  fire:'#ff7a45', ice:'#5ad2f0', bolt:'#ffd23f', poison:'#7ed957', phys:'#c8b8a0',
  aura:'#b48cff', snipe:'#ff6b9d', bomb:'#ff9f45', mg:'#8fb8d8',
  /* 货币与荣誉：金橙系 */
  coin:'#ffd23f', star:'#ffc93c', trophy:'#ffb347', grad:'#e8c44a', cart:'#ffc04d',
  /* 正向反馈：绿系 */
  check:'#5ad48a', plus:'#7fe0a0', up:'#8fdf6a', play:'#66d98a', disk:'#8fd48a', map:'#6fd06f',
  /* 信息与冷色：青蓝系 */
  shield:'#5ad2f0', inf:'#6fb8e8', cloud:'#a8d8f0', refresh:'#66d9e8', wave:'#7fd8e8', ice2:'#7fd4e8',
  /* 道具与中性：紫/橙/灰各不同 */
  lock:'#9a94b8', gear:'#a89cc8', page:'#e0d8f0', book:'#f0a060', calendar:'#ff8a65',
  galax:'#9b7fff', help:'#c8a8ff', card:'#d0a8ff', dice:'#ffb86b', pause:'#e6c85a',
  /* 警示 */
  down:'#ff6b5a', heart:'#ff5c8a'
};
/* 返回图标语义色：@param {string} name 图标 key；@returns {string} COLOR 中的颜色，未配则
 * '#bb9cff'。只读常量，无 DOM/存储副作用。 */
function colorOf(name){ return COLOR[name] || '#bb9cff'; }

/* ── DOM 替换 ── */
/* KEYS/RE 是预编译的 emoji 匹配器：KEYS 把 MAP 的键按长度从长到短排，保证带变体选择符的
 * 长序列先匹配，不被它的短前缀截胡；构建 RE 时逐字符转义正则元字符。RE 带 g 标志供 test/
 * split 复用，二者都会改动 lastIndex，所以每次 test 前和整批处理结束都要手动归零，否则
 * 会从错误位置继续匹配、漏图标。匿名排序/转义回调分别负责长度降序和转义；KEYS 和 RE
 * 都在加载时确定，改 MAP 后需重新加载页面。 */
var KEYS = Object.keys(MAP).sort(function(a,b){ return b.length - a.length; });
var RE = new RegExp('(' + KEYS.map(function(k){ return k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }).join('|') + ')', 'g');

/* 把一段 DOM 子树里文本节点的 emoji 替换为像素图标。
 * @param {Node} root 扫描根节点（通常是 body 或本次新插入的节点）；为空则直接返回
 * @returns {void} 无返回值；会创建/插入 <img class="pxi"> 和文本片段替换原文本节点，
 *   并间接向 render 缓存写入 dataURL。内部不 catch，绘制/编码异常由 boot 等调用方吞掉。
 * @description 分两步：先只读地遍历收集命中的文本节点，再统一改 DOM。先收集后修改避免
 *   在 TreeWalker 遍历途中替换节点导致游标失效；TreeWalker 只访问 SHOW_TEXT 文本节点。
 *   每个文本用带捕获组的 RE.split：命中的 emoji 成为奇数位分隔项，其他文字原样保留。
 *   命中项按 MAP 换名交给 render(MAP[p],44,colorOf(...))，未命中片段重建为文本节点；
 *   一整个 DocumentFragment 一次性替换，减少重排且不会丢失 emoji 两侧的文字/空格。
 *   没有命中 emoji 的节点完全不动；只处理文本节点，不碰属性、输入框的 value 或已生成的
 *   img（其 alt 是属性，不是文本子节点，避免自递归）。 */
function pxify(root){
  if (!root) return;
  var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
  var hit = [], n;
  while ((n = walker.nextNode())) {
    var v = n.nodeValue;
    if (!v || !v.length) continue;
    RE.lastIndex = 0;
    if (RE.test(v)) hit.push(n);
  }
  RE.lastIndex = 0;
  for (var i=0;i<hit.length;i++){
    var tn = hit[i], txt = tn.nodeValue;
    RE.lastIndex = 0;
    var parts = txt.split(RE);
    if (parts.length < 2) continue;
    var frag = document.createDocumentFragment();
    for (var j=0;j<parts.length;j++){
      var p = parts[j];
      if (!p) continue;
      if (MAP[p]) {
        var src = render(MAP[p], 44, colorOf(MAP[p]));
        var img = document.createElement('img');
        img.className = 'pxi';
        img.src = src; img.alt = p;
        frag.appendChild(img);
      } else {
        frag.appendChild(document.createTextNode(p));
      }
    }
    if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
  }
}

/* ── v9.1 性能：游戏里金币/波次之类的文本每帧都在变，若每次变动都全树扫描会卡。
   改成「攒到下一帧统一处理」，一帧最多扫一次；并只监听 childList（设置 textContent
   同样会产生 childList 变动），不再监听 characterData，触发次数再降一档。 ── */
/* 下列延迟批处理是 v9.1 的旧方案，当前 boot 已改同步处理、不再调用它们，仅保留兼容/回退。
 * pxPending 保存待处理根节点队列，pxRaf 保存待执行的帧/定时器 id，0 表示未预约。 */
var pxPending = [], pxRaf = 0;
/* rAF/定时器到点的批处理刷新：先清空 pxRaf 标记，交换队列再逐个 try pxify，单点失败
 * 不阻塞其它根节点。返回 void，副作用是替换这些根节点中的 DOM。 */
function pxFlush(){
  pxRaf = 0;
  var list = pxPending; pxPending = [];
  for (var i = 0; i < list.length; i++){
    try { pxify(list[i]); } catch (e) {}
  }
}
/* 预约延迟处理某个根节点：已入队不重复加入；若已有预约直接返回；否则优先 rAF，回退
 * setTimeout(pxFlush,16)。返回 void；不立即扫描。当前 boot 不使用该批处理。 */
function pxSchedule(root){
  if (!root) return;
  if (pxPending.indexOf(root) < 0) pxPending.push(root);
  if (pxRaf) return;
  pxRaf = (typeof requestAnimationFrame === 'function')
    ? requestAnimationFrame(pxFlush) : setTimeout(pxFlush, 16);
}

/* ── 启动：先扫一遍，再用 MutationObserver 跟进后续动态内容 ── */
/* 像素层启动器：首次把整份 document.body 中的 emoji 替换掉，并安装 DOM 变更监听。
 * @returns {void} 无返回值；DOM 未就绪前不会调用（底部绑定 DOMContentLoaded）。首次扫描失败
 *   被静默忽略；没有 MutationObserver 的旧环境到此为止，只保留首次替换。
 * @description 监听器兼容较新浏览器：只观察 childList + subtree；在回调内同步处理本次
 *   新增节点（元素节点直接 pxify，新增文本节点则扫描其父节点），每个节点独立 try/catch，
 *   避免一个特殊节点坏了整批。没有监听 characterData，因为设置 textContent 会新增文本
 *   节点，同样产生 childList 记录。同步替换而不是等下一帧，是防止掉帧时 emoji 长时间
 *   露出（旧方案导致「卡一下美术就没了」）；observe 调用失败也静默。 */
function boot(){
  try { pxify(document.body); } catch(e){}
  if (typeof MutationObserver === 'undefined') return;
  /* MutationObserver 的回调：参数 muts 是本批 DOM 变更记录数组；只处理 childList 新增节点，
   * 每个节点独立 try/catch 立即 pxify，避免等下一帧露出 emoji。无返回值。 */
  var mo = new MutationObserver(function(muts){
    /* v9.3：改回「同步替换」。之前为了省性能改成攒到下一帧，结果游戏一卡顿
       （帧率掉到 10fps）emoji 会明显露出 100ms 以上 —— 毛毛看到的「卡一下美术就没了」就是这个。
       同步只处理「本次新增的节点」，量很小，不会拖慢。 */
    for (var i=0;i<muts.length;i++){
      var m = muts[i];
      if (m.type !== 'childList') continue;
      for (var j=0;j<m.addedNodes.length;j++){
        var nd = m.addedNodes[j];
        try {
          if (nd.nodeType === 1) pxify(nd);
          else if (nd.nodeType === 3 && nd.parentNode) pxify(nd.parentNode);
        } catch (e) {}
      }
    }
  });
  try { mo.observe(document.body, { childList:true, subtree:true }); } catch(e){}
}

/* 启动时机：脚本在 body 末尾加载通常 readyState 已不是 loading，立即 boot；若还在解析则
 * 等 DOMContentLoaded 一次再 boot，避免扫描不完整。回调无参数，返回 void。 */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

/* 暴露出去，方便别处直接画到 canvas 上 */
/* window.PXI 是像素层唯一对外接口：render 供离屏/直接绘制取 dataURL，pxify 可手动处理某个
 * 容器，colorOf 取语义色，SHAPES 与 MAP 便于读取/扩展。不暴露缓存和旧调度函数；主要给
 * 外部脚本/canvas 绘制按需使用，DOM 自动替换本身不依赖外部调用。 */
window.PXI = { render: render, pxify: pxify, colorOf: colorOf, SHAPES: SHAPES, MAP: MAP };
})();
