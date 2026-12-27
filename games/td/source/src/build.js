#!/usr/bin/env node
/* ============================================================================
 * build.js —— 把 src/ 的多文件源码拼回单文件 game.html
 *
 * 用法：  node build.js [输出路径]        （默认覆盖上级目录的 game.html）
 *
 * 为什么还要单文件：
 *   · test/*.js 测试脚本读的就是单文件；安卓 APK 打包也用它；
 *   · 而且「一个文件双击就能玩」本身就是这个项目对外的卖点之一。
 * 所以规矩是：**src/ 是唯一源码，game.html 是构建产物** —— 要改游戏改 src/，
 * 改完跑一次本脚本；不要再直接编辑 game.html。
 *
 * 运行环境与主流程：
 *   · 这是 Node.js（本机命令行）脚本，浏览器和产物 game.html 都不会加载它。
 *   · 文件从上到下依次完成：读骨架并定位切分点 → 分别拼 CSS 与 JS → 组装单文件
 *     → 注入版本号 → 覆盖写出。这里没有异步流程，也没有额外依赖。
 *   · 版本号只改 games/td/version.json（由 VERSION_INJECT 注入），不要手改产物。
 *   · 改本脚本会改变产物字节；除注释外不要顺手改数组顺序、过滤条件或换行拼接。
 * ==========================================================================*/
/* fs：Node.js 内置文件系统模块（同步读写源码与产物，构建体量小，用同步最直接） */
const fs = require('fs');
/* path：Node.js 内置路径模块；用它拼路径，避免手写斜杠在 Windows / Linux 间不兼容 */
const path = require('path');

/* SRC：本脚本所在目录（Node 自动提供 __dirname），也就是 src/ 源码根目录 */
const SRC = __dirname;
/* OUT：产物输出路径。命令行第 3 个参数（argv[2]）可覆盖；默认取 src/ 的上一级，
 * 即 games/td/source/game.html —— 注意不是 src/ 里面，也不是本站的 games/td/game.html。 */
const OUT = process.argv[2] || path.join(SRC, '..', 'game.html');

/* 文件顺序 = 加载顺序（JS 各文件共享同一作用域，顺序不能乱） */
/* CSS 顺序：01 打底 → 02 响应式 → 03 主界面美术 → 04 像素主题覆盖层。
 * 后加载的同优先级规则能覆盖先加载的，所以 04-pixel.css 必须排最后；
 * 这个数组既决定单文件里 <style> 的顺序，也用来识别 index.html 中该剔除的 4 条外链。 */
const CSS = ['01-base.css', '02-responsive.css', '03-home.css', '04-pixel.css'];
/* JS 顺序：先数据与工具（01~10），再绘制与界面（11~15），最后主循环、流程与启动（16~22）。
 * 这些文件没有 import/export，产物会按数组顺序原样拼进同一个函数作用域：
 * 后一个文件能直接使用前面定义的全局变量和函数，因此重排数组极易造成“未定义”错误。
 * 注意 21-pixel.js 必须在 22-boot.js（启动）之前，启动时才会应用像素美术。 */
const JS = ['01-core.js', '02-map-grid.js', '03-utils.js', '04-towers.js', '05-cards.js',
  '06-upgrades.js', '07-enemies.js', '08-boss.js', '09-fire.js', '10-waves.js', '11-fx.js',
  '12-draw.js', '13-hud.js', '14-input.js', '15-settings.js', '16-loop.js', '17-flow.js',
  '18-stars.js', '19-endless.js', '20-book.js', '21-pixel.js', '22-boot.js'];

/* 去掉拆分时加的文件头注释（截到注释结束符为止），并吃掉紧跟的那一个空行 */
/* strip() 的约定与坑（CSS 和 JS 共用）：
 *   @param {string} txt 某个源文件的完整文本；@returns {string} 去掉文件头之后的正文。
 *   · 实现只找全文第一个“块注释结束符”的位置，把它（连同上方的文件头注释）全部截掉。
 *     它不检查那是否真在文件最开头，也不区分注释与字符串里偶然出现的结束符。
 *   · 所以每个被拼接的 CSS / JS 源文件都必须以块注释开头，正文要放在该头注释结束之后；
 *     若在头注释前面另加一段注释，第一个结束符会变成新注释的，原头注释就会残留进产物。
 *   · 若全文找不到结束符，则原样返回（不会截掉任何内容）；截取后再用 ^(?:\r?\n)+ 正则去掉紧跟的
 *     空行（LF 与 CRLF 都认），避免多个模块拼起来时在头部位置留下多余空行。2026-12-27 修：
 *     旧版只认 LF，CRLF 工作树里每个文件会多留一个空行、重建产物多 51 行；当前仓库源码是 LF，
 *     所以本次修改不改变现有 game.html 的字节。本函数无副作用。 */
function strip(txt) {
  // 找第一个块注释结束符；找不到时 i 为 -1（用三目运算走“原样保留”分支）
  const i = txt.indexOf('*/');
  // 找到就只取结束符后面的正文；找不到就不动全文
  const b = i >= 0 ? txt.slice(i + 2) : txt;
  // 以正文开头为锚点去掉紧随的空行：LF 或 CRLF（\r?\n）都剥掉，避免 CRLF 工作树在拼接头多出空行
  return b.replace(/^(?:\r?\n)+/, '');
}

/* VERSION_INJECT：版本号单一来源 = ../version.json，注入到 index.html 的 v__VERSION__ 占位符 */
/* 这里用的是立即执行函数表达式（IIFE）：定义完立刻调用，把返回值（版本字符串）赋给 VER。
 * 读取路径是 SRC/../../version.json：SRC 是 src/，向上两级就到 games/td/version.json。
 * 读取与解析都包在 try 里，缺文件或 JSON 不合法时静默回退为 'dev'，让本地也能照常构建。 */
const VER = (function(){
  // 同步读取 UTF-8 的 JSON 文本并解析，取其中 version 字段作为唯一版本来源
  try { return JSON.parse(fs.readFileSync(path.join(SRC, '..', '..', 'version.json'), 'utf8')).version; }
  // 任何读取/解析异常都走这里：返回开发占位版本 'dev'，不中断构建
  catch (e) { return 'dev'; }
})();

/* 把多文件版骨架 index.html 读成文本后按换行切成行数组。下面的定位全部是对“整行文本”
 * 做精确比对或子串查找，所以改骨架时不要改变边界行的写法。 */
const lines = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8').split('\n');
/* iHeadEnd：第一个（正常只有一个）整行内容为 head 结束标签的行号（忽略首尾空白）。
 * 它是 head 区与 body 区的分界；找不到则为 -1，后面统一报错。
 * 匿名回调：findIndex 把 l（当前行文本）逐行传入；去掉首尾空白后整行等于 head 结束标签才命中。 */
const iHeadEnd = lines.findIndex(l => l.trim() === '</head>');
/* 外链脚本可能在 head（site-config.js），这里只认 </head> 之后的第一个 script src，
   否则会把 head + body 前半段当作 JS 起点切掉。 */
let iScript = -1;
/* 从 </head> 的下一行开始线性扫描，找第一条含 JS 外链开始标签的行并停下。
 * 只认 </head> 之后的第一个，是为了跳过 head 里的 /site-config.js（站点的主题配置脚本）；
 * 从这条外链开始到 </body> 之前的内容会被整体替换为内联脚本，不再逐条输出。
 * 注意匹配的是整行子串：若在 </head> 后、第一条外链前新插入的注释里写了同样的标签字样，
 * 扫描就会提前停在注释行，把原本的界面结构当成脚本区截掉。 */
for (let k = iHeadEnd + 1; k < lines.length; k++) {
  // 命中第一条 JS 模块外链就记录行号并结束循环
  if (lines[k].indexOf('<script src=') >= 0) { iScript = k; break; }
}
/* iBodyEnd：整行内容为 body 结束标签的行号（忽略首尾空白）；它是脚本区与文档收尾的分界。
 * 匿名回调同 iHeadEnd：l 是当前行文本，trim 后整行等于 body 结束标签才命中。 */
const iBodyEnd = lines.findIndex(l => l.trim() === '</body>');
/* 三个定位点缺一不可：骨架若被改得找不到 head / JS 外链 / body 端点，就抛错拒绝写出，
 * 避免悄悄生成一份缺头少尾的 game.html（抛错发生在写文件之前，不会覆盖旧产物）。 */
if (iHeadEnd < 0 || iScript < 0 || iBodyEnd < 0) throw new Error('src/index.html 缺少 head/script/body 端点');

/* head 区 = <head> 的全部内容，只剔除那 4 条外部样式表引用（CSS 已内联进下面的 <style>）。
 * ⚠️ 这里原来写的是 `lines.slice(0, iLink)`（切到第一条 stylesheet 为止），会把
 *    「第一条 stylesheet 之后、</head> 之前」的内容**静默丢弃** —— 正是那几行
 *    preconnect / dns-prefetch 性能提示，导致按本脚本重建出来的 game.html 与已发布版
 *    差 4 行、构建不可复现（2026-09-15 定位并修复）。改 head 时请保留此过滤写法。 */
/* 只剔除被内联的 4 个本地 CSS；/responsive.css、/site-system.css 保持在内联 style 之后，
   与站点集成后的旧 game.html 顺序一致（避免站点样式覆盖游戏样式的层叠被改变）。 */
/* headAll：head 区（</head> 之前的全部行），此时尚未剔除任何一行。 */
const headAll = lines.slice(0, iHeadEnd);
/* siteExtras：从 headAll 里单独挑出的三条“站点集成”内容（两条全站公共样式表 + 页面描述 meta）。
 * 用整行子串匹配而不是写死行号，是为了 head 中其它注释、meta 调整时仍能准确挑出它们。
 * 它们不留在 headTop 里，而是等到内联 <style> 之后再按原相对顺序放回：
 * 全站公共样式与游戏内联样式谁后加载决定层叠结果，必须保持与旧版集成页面一致。
 * 因为这些条件是宽松的 includes，别在 head 里写包含同样片段的说明行，否则也会被搬走。
 * 匿名回调：filter 把 l（head 的当前行）传入，只要包含下面三条片段之一就返回 true、保留该行。 */
const siteExtras = headAll.filter(l =>
  l.indexOf('href="/responsive.css') >= 0 ||
  l.indexOf('href="/site-system.css') >= 0 ||
  l.indexOf('<meta name="description"') >= 0
);
/* headTop：真正保留在产物 head 最前面的行 = headAll 去掉两类内容：
 *   ① 已被内联进 <style> 的 4 条本地样式表外链（按 CSS 数组里的文件名逐一匹配 href 片段）；
 *   ② 刚刚挑出的 siteExtras。
 * 用“过滤”而不是“按第一条 stylesheet 的位置截断”，这样 </head> 前的所有其它内容
 * （含 preconnect / dns-prefetch 等性能提示）都能完整保留。见上方 2026-09-15 的修复说明。
 * 匿名回调：l 是 head 当前行，返回 true 表示保留（不含本地 CSS 外链且不在 siteExtras 里）；
 * 内层 CSS.some 的回调 f 是 CSS 数组里的一个文件名，用来拼出应从该行剔除的 href 片段。 */
const headTop = headAll.filter(l =>
  !CSS.some(f => l.indexOf('href="css/' + f + '"') >= 0) && siteExtras.indexOf(l) < 0
);
/* bodyMid：从 </head> 那一行起（含）到第一条 JS 外链之前的所有行，即 body 开头的界面结构；
 * 后面 22 条外链脚本所在的行不在这一段里，它们会被替换成一段内联脚本。 */
const bodyMid = lines.slice(iHeadEnd, iScript);   /* 从 </head> 起，含 </head> */     // <body> ... 界面结构
/* tail：从 </body> 行到文件结尾，原样保留文档收尾（body 结束标签与 html 结束标签等）。 */
const tail = lines.slice(iBodyEnd);                     // </body></html>

/* 依次读入每个 CSS 文件，先用 strip() 去掉它自己的文件头块注释，再按 CSS 数组顺序拼接。
 * join('') 中间没有额外分隔符，靠的是每个源文件正文末尾自带换行，所以别删文件末尾换行；
 * 最后的 replace(/\n$/, '') 只去掉整个 CSS 文本末尾的一个换行，避免在 </style> 前多出空行。
 * 正文里的模块注释不会被删，仍会随样式一起进入产物。
 * 匿名回调：map 的 f 是 CSS 数组里的一个文件名，函数读出 src/css/ 下该文件的整段文本并交给 strip()。 */
const cssText = CSS.map(f => strip(fs.readFileSync(path.join(SRC, 'css', f), 'utf8')))
  .join('').replace(/\r?\n$/, '');
/* 同样按 JS 数组顺序读入各模块、去头注释、直接连接；各模块末尾的换行负责分隔前后代码。
 * 整个 jsText 最后只去掉一个末尾换行，稍后放进同一个立即执行函数里。
 * 匿名回调：map 的 f 是 JS 数组里的一个文件名，函数读出 src/js/ 下该模块的整段文本并交给 strip()。 */
const jsText = JS.map(f => strip(fs.readFileSync(path.join(SRC, 'js', f), 'utf8')))
  .join('').replace(/\r?\n$/, '');

/* 组装单文件输出。段的顺序就是浏览器看到的顺序，不能调换：
 *   headTop（骨架头部，已剔除内联样式外链）→ 一个内联 <style>（所有 CSS）
 *   → siteExtras（站点公共样式/描述，保持内联样式之后的旧层叠）→ bodyMid（界面 DOM）
 *   → 一个内联 <script>（所有 JS 被包在同一个 (function(){ ... })(); 里，互不污染全局）
 *   → tail（文档收尾）。各段用换行拼接；数组里的标签字符串是产物结构的一部分，别改。 */
let out = [
  ...headTop,
  '<style>' + cssText,
  '</style>',
  ...siteExtras,
  ...bodyMid,
  '<script>',
  '(function(){',
  jsText,
  '})();',
  '</script>',
  /* 2026-12-27：首页「分享本页」按钮用 /share-lazy.js 懒加载全站分享面板；脚本区外链会被整体替换，所以产物里单独保留这一条。 */
  '<script src="/share-lazy.js?v=1" defer></script>',
  ...tail,
].join('\n');

/* VERSION_INJECT：对整份产物做全局替换，把所有 v__VERSION__ 占位符换成 'v' + VER（如 v8.23）。
 * 正则的 g 标志保证每一处（例如首页的版本号按钮）都被注入；没有匹配就保持原样。
 * 只替换这一种占位符，不会碰 URL 里的 ?v= 查询参数，版本号也不要从这里改。 */
out = out.replace(/v__VERSION__/g, 'v' + VER);   /* 注入真实版本号 */
/* 把拼好的字符串按 UTF-8 同步写出并覆盖 OUT；写失败会抛异常（此时不会打印成功日志）。
 * 这里打印的 out.length 是 JavaScript 字符串长度（UTF-16 码元数），中文/emoji 等字符
 * 的磁盘 UTF-8 字节数与之不同，所以数字只是报告，不是严格的“字节”统计。 */
fs.writeFileSync(OUT, out);
console.log('已生成 ' + OUT + '（' + out.length + ' 字节）');
