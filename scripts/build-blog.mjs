#!/usr/bin/env node
/* ============================================================================
 * 文件：scripts/build-blog.mjs —— 静态博客生成器（Node 端 ES Module，只用 Node 标准库）
 * 用法：在仓库根目录运行 node scripts/build-blog.mjs 生成公开静态页；加 --drafts 会把草稿也输出到本地（预览产物不要提交）。
 * 被谁调用：站长发布前的本地构建命令；GitHub Pages 直接托管生成出的静态文件，访问页面时不会执行本脚本。
 * 依赖：node:fs、node:path、node:module（createRequire 用来在 ESM 里 require 公共的 CommonJS 模块 blog/blog-time.js）；
 *   时间解析、展示、排序与阅读时长全部来自 blog-time.js，不在这里另写一套。
 * 数据来源：blog/posts/*.md（front matter 中 title/date/summary 必填；draft: true 默认不发布）。
 * 主要输出：
 *   · blog/index.html（静态文章列表；公开列表的排序/筛选由 blog/blog.js 接管，动态文章由 blog/dynamic.js 追加）；
 *   · blog/<slug>/index.html（每篇已发布静态文章页，含 TOC、上一篇/下一篇、JSON-LD）；
 *   · blog/feed.xml 与根 sitemap.xml 的博客条目（两份都是 XML，不加 HTML 注释）；
 *   · 对 MIGRATED 集合里的旧 slug 生成 noindex 跳转页（当前只有 hello-blog）；
 *   · 清理已删除文章遗留的旧生成目录（只认带 blog-article 标记的目录）。
 * 修改注意：模板字符串里的 HTML 注释会原样进入生成页，是生成物中文注释的来源；模板里的内联脚本注释不能出现 script 结束标签字面量；
 *   改脚本或模板后按仓库惯例更新下方 V 版本表并同步 sw.js 的 CACHE_NAME；不要直接手改生成物。
 *
 * 【2026-12-27 注】运行环境与现状（给第一次读本脚本的读者）：
 *   · 只依赖 Node 标准库；脚本用到 import.meta.dirname，需要 Node.js 20.11+（或 21.2+）才能直接运行，更老的 Node 会得到 undefined 而把 ROOT 算错。
 *   · 当前 blog/posts/ 只有两篇 draft: true 的示例稿：正常构建不生成任何静态文章页，也不会往 feed.xml/sitemap.xml 写文章条目；
 *     实际写出的是 blog/index.html（空列表页）、blog/hello-blog/index.html（迁移重定向页）、blog/feed.xml（无 item）与根 sitemap.xml（只有 /blog/ 一条）。
 *   · 构建不是“全部算完再原子写盘”：解析全部 .md（含草稿）并校验字段在前，写重定向页/列表/文章/feed 与改 sitemap 在后；
 *     中途任何抛错都会终止，但之前写出的文件已经落盘。生成物不要手改，改源或模板后重新构建。
 *   · 重复构建是幂等的（卡片、文章页、feed 由同一输入得到相同文本；sitemap 的 lastmod 是构建当天的 UTC 日期，跨天重跑会变）。
 *   · 本轮（2026-12-27）只补 JS 注释，不动模板字符串；模板里已有面向读者的 HTML 注释，若改动模板字符串必须重新构建并用 check.mjs 单独校验生成物。
 *   · 安全边界：插值进 HTML/XML 的文本都走 esc()/attr()；safeUrl() 只放行 http(s)、站内绝对路径、锚点和相对路径；
 *     Markdown 里的原始 HTML 会被转义成文本而不是原样输出；slug 直接当目录名用（来自文件名或 front matter），不要手写带 / 或 .. 的 slug。
 *   · 纯注释改动不递增 V 表里的版本，也不改 sw.js 的 CACHE_NAME；只有改了脚本/模板/样式的行为时才按仓库惯例 bump。
 * ========================================================================== */
// 博客生成器：读取 blog/posts/*.md → 生成列表/文章页/feed/sitemap（只用 Node 标准库）
// 用法：node scripts/build-blog.mjs    草稿预览：node scripts/build-blog.mjs --drafts
// 只用 Node 内置模块，不依赖 npm 包，任何装了 Node 的机器都能直接构建。
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
// createRequire 让 ESM 脚本能用 CommonJS 的 require 加载 blog-time.js（它是 UMD：浏览器挂 window.BlogTime，Node 走 module.exports）。
const require = createRequire(import.meta.url);
const BlogTime = require("../blog/blog-time.js");
// 路径常量：ROOT 是仓库根，POSTS 是 Markdown 源目录，OUT 是生成的博客输出目录；import.meta.dirname 是本脚本所在的 scripts/ 目录。
const ROOT = path.resolve(import.meta.dirname, "..");
const POSTS = path.join(ROOT, "blog/posts");
const OUT = path.join(ROOT, "blog");
// 是否包含草稿：只有命令行显式带 --drafts 才输出 draft: true 的文章；正常构建与线上都不加，草稿不会发布。
const SHOW_DRAFTS = process.argv.includes("--drafts");
// 已迁移到 Firestore 的旧静态文章：只生成兼容重定向页，不再进静态列表/feed/sitemap。
// 新增迁移时把 slug 加进来，并把原 Markdown 从 blog/posts/ 移除（旧 URL 会 302 到动态文章页）。
const MIGRATED = new Set(["hello-blog"]);
// 【2026-12-27 注】hello-blog 的 Markdown 源 blog/posts/hello-blog.md 已删除；当前 blog/hello-blog/index.html 是下面 migratedPage() 生成的 noindex 跳转页，
// 不是手写的静态文章。往这个集合里加 slug 时，同样要删掉 blog/posts/<slug>.md，否则下方迁移检查会抛错。
// 资源版本集中维护：改脚本/CSS 后在这里一起 bump，避免模板和页面版本不一致。
// 【2026-12-27 注】V 各键对应的引用对象（改哪个文件就 bump 哪个键；同一文件还被别的页面引用时，那些页面的 ?v= 与 sw.js 的 CACHE_NAME 也要同步）：
//   siteSystem → site-system.css（当前 23）      sitePages → site-pages.css（20）       siteShell → site-shell.js（24）
//   blogCss → blog/blog.css（5）                 blogJs → blog/blog.js（4）             dynamicJs → blog/dynamic.js（5）
//   blogTimeJs → blog/blog-time.js（2）          blogAdminJs → blog/blog-admin.js（2）  firebaseConfig → firebase-config.js（2）
//   firebaseSdk → Firebase SDK 版本号 9.23.0：只是记录用的元数据，模板里没有插值引用它
//   gate → gate.js（6）
// 2026-12-27 起 site-config.js、site-icons.css/js、分享卡 og:image 的 ?v= 也收进 V 表（siteConfig/siteIcons/shareCard），模板里不再散落硬编码版本。原先这些是直接写死的；
// 以及固定的 /icon.png、/blog/feed.xml。改这些对应文件时要直接改模板字符串里的数字。
const V = { siteConfig: "8", siteIcons: "1", shareCard: "2", siteSystem: "25", sitePages: "20", siteShell: "26", blogCss: "6", blogJs: "5", dynamicJs: "7", blogTimeJs: "2", blogAdminJs: "2", firebaseConfig: "2", firebaseSdk: "9.23.0", gate: "6" };
// 站点正式域名：用来拼 canonical、og:url、RSS 链接、sitemap 与 JSON-LD 里的绝对地址。
const SITE = "https://maomaowang.top";
/**
 * HTML/XML 转义：把 & < > " ' 换成实体。模板里凡是拼入文本或属性值的动态内容都要经过它。
 * @param {*} s 任意值；null/undefined 当空串
 * @returns {string} 可安全放进 HTML/XML 文本或双引号属性里的字符串
 */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// 【2026-12-27 注】替换表覆盖 5 个字符：& < > " '；它只负责“放进 HTML/XML 文本或双引号属性”的安全转义，不判断 URL 协议是否合法（那是 safeUrl 的活）。
// 所有页面标题、摘要、标签、正文与 feed 字段都必须先过这里，再拼进模板。
/**
 * 属性值转义：先做 HTML 转义，再把换行替换成空格，保证属性只占一行、不会截断标签。
 * @param {*} s 原始值
 * @returns {string} 可放进双引号属性的字符串
 */
const attr = s => esc(s).replace(/\n/g, " ");
// 【2026-12-27 注】esc 之后只把 \n 换成空格（front matter 的值是逐行解析的，不会带换行；\r 已在解析前按行切掉），这样属性不会跨行截断标签。
/**
 * 粗略去标签：把 HTML 标签与常见实体替换成空格后 trim，用于目录文字等纯文本展示。
 * @param {string} s HTML 片段
 * @returns {string} 纯文本
 */
const plain = s => String(s).replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, " ").trim();
// 【2026-12-27 注】顺序是：先去标签（<[^>]+> 换成空串），再把常见实体（&...;）换成空格，最后 trim。它不解码实体（&amp; 不会还原成 &），
// 只用于目录文字等纯文本展示；锚点 id 由下方 slug() 从原始 Markdown 生成，不走这里。
/**
 * 解析静态 Markdown 文件开头的 front matter（两条分隔线之间的元数据块）。
 * @param {string} text 整个 .md 文件内容（UTF-8）
 * @returns {{data: Record<string,string|string[]>, body: string}} data 是字段表（tags 拆成数组，其余保留字符串）；body 是去掉 front matter 的正文。
 * @throws {Error} 缺少 front matter 或某一行没有冒号时抛出中文错误（构建直接失败，提示出错内容）。
 * 只支持单行 key: value 形式；值两侧成对的引号会被去掉；# 开头的行视为注释。
 */
function parseFront(text) {
  // front matter 必须在文件最开头：开头一行 ---、下一处独立的 --- 结束（兼容 CRLF 与 LF），结束行后可紧跟正文。
  // 【2026-12-27 注】逐段看正则 /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/：
  //   ^---        文件第一个字符起就是三个连字符（前面有 BOM 或空行就匹配不到，会报“缺少 front matter”）；
  //   \r?\n       第一行结尾，CRLF 或 LF 都行；
  //   ([\s\S]*?)  非贪婪捕获两条分隔线之间的全部内容（[\s\S] 让换行也被捕获）；
  //   \r?\n---\r?\n?  要求结束分隔线另起一行、独占一行，后面可跟一个换行；body 从整个匹配结束处切下去（text.slice(m[0].length)）。
  // 逐行解析：先跳过空行和 # 开头的注释行；用第一个冒号切 key/value（值里允许再有冒号，例如时间 03:12）；
  // 值两侧的首尾引号会被去掉；没有冒号的非空行直接抛错，报错带原文便于定位。
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) throw new Error("缺少 front matter");
  const data = {}, body = text.slice(m[0].length);
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const i = line.indexOf(":"); if (i < 0) throw new Error("front matter 行格式错误: " + line);
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    // 字段名与值都 trim，值去掉首尾成对引号；tags 接受 [a, b] 或 a, b，用逗号拆分并去空，其余字段保留原始字符串。
    data[k] = k === "tags" ? v.replace(/^\[|\]$/g, "").split(",").map(x => x.trim()).filter(Boolean) : v;
  }
  return { data, body };
}
/**
 * 行内 Markdown → HTML（先 esc 再套受控标签）。支持反引号代码、图片（可带 title）、链接、双星粗体、单星斜体。
 * @param {string} s 一行内的原始文本
 * @returns {string} HTML 片段
 * 安全：顺序很关键——先整体 esc，后面的正则只匹配已转义文本，不会解析原始 HTML；链接只接受 http(s) 或站内 / 开头的地址。
 * 图片懒加载 + 异步解码；正则里的 &quot; 是因为整行已先转义过。
 */
function inline(s) {
  // 【2026-12-27 注】替换顺序有讲究，后面每一步都基于前面已转义的文本：
  //   ① 先整行 esc，原文里的 < > & " ' 变成实体，所以 Markdown 中写原始 HTML 只会显示成文字；
  //   ② 反引号包裹的 code → <code>…</code>（里面的内容不再做粗体/链接解析，保持已转义文本）；
  //   ③ 图片 ![alt](src "title")：正则里写的是 &quot;，因为原始双引号在第 ① 步已经变成 &quot;；
  //      title 组用 [^&]* 防止跨过下一个实体；src 只取非空白、非 ) 的字符串，再经 safeUrl 白名单后用 attr 转义写进 src/alt/title；
  //   ④ 链接 [文字](地址)：正则本身只放行 http(s)://… 或站内 /… 两种地址，所以 javascript: 之类根本匹配不上；
  //      只有 http 开头的链接才加 target="_blank" rel="noopener"（新窗口且不向目标页暴露 window.opener）；
  //   ⑤ **粗体** 先于 *斜体* 替换，避免粗体被斜体规则先吃掉；两者都不跨行、不处理转义星号，也不支持嵌套。
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src, title) => `<img src="${attr(safeUrl(src))}" alt="${attr(alt)}"${title ? ` title="${attr(title)}"` : ""} loading="lazy" decoding="async">`);
  out = out.replace(/\[([^\]]+)\]\((https?:[^)\s]+|\/[^)\s]*)\)/g, (_, t, u) => `<a href="${attr(u)}"${u.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}
// 极简安全 Markdown：先把文本转义，再只生成受控标签（不解析原始 HTML / script）
/**
 * 链接/图片地址白名单：只允许 http(s)://、站内绝对路径 /、锚点 #、相对路径 ./ 或 ../；其它（javascript:、data: 等）一律换成 #，防止脚本注入。
 * @param {string} u 原始地址
 * @returns {string} 安全的地址或 #
 */
function safeUrl(u){ u=String(u||"").trim(); return /^(https?:\/\/|\/|#|\.\.?\/)/i.test(u) ? u : "#"; }
// 【2026-12-27 注】白名单正则逐段解释：/^ https?:\/\/ | \/ | # | \.\.?\/ /i
//   https?:// 外链；/ 站内绝对路径（如 /blog/assets/a.png）；# 页内锚点；./ 或 ../ 相对路径；i 表示大小写不敏感。
//   其它一切（javascript:、data:、vbscript:、mailto: 等）一律返回 "#"。
//   目前只有 inline() 的图片语法调用它；链接语法 [文字](地址) 由正则自己限定 http(s) 或 / 开头，没走 safeUrl，但同样经 attr 转义。
/**
 * 把一篇静态文章的 Markdown 正文渲染成 HTML，同时收集 h2/h3 标题生成目录。
 * @param {string} md 正文 Markdown 原文
 * @returns {{html:string, toc:Array<{lv:number,id:string,text:string}>}} html 给文章正文；toc 给文章页目录（lv、唯一 id、纯文本标题）。
 * 安全：与 inline() 一样先转义、只生成受控标签，原始 HTML/script 不执行。纯函数，不读写文件。
 * 支持：围栏代码块、h1–h3 标题、无序/有序列表、引用、分隔线、表格、普通段落。
 */
function renderMarkdown(md) {
  // 状态：html 输出缓冲，toc 目录数组；used 记录已用标题 id 防重复；inCode/code/lang 记录代码围栏；para 段落缓冲；list/listItems 当前列表类型与条目。
  const lines = md.replace(/\r/g, "").split("\n"), html = [], toc = []; const used = new Set(); let inCode = false, code = [], lang = "";
  let para = [], list = null, listItems = [];
  // flushP：把攒起来的普通段落行合并成一个 p 并清空缓冲。flushList：输出当前列表（ul/ol）及各项并重置；两者在遇到新块级语法、空行或文末时调用。
  // slug：给 h2/h3 生成唯一 id（去 HTML 标签、小写、非字母数字/汉字转连字符、去首尾连字符，空则 section，重复追加 -2/-3…）；cell：表格单元格先 trim 再走 inline。
  const flushP = () => { if (para.length) { html.push("<p>" + para.join(" ") + "</p>"); para = []; } };
  const flushList = () => { if (list) { html.push("<" + list + ">" + listItems.join("") + "</" + list + ">"); list = null; listItems = []; } };
  const slug = s => { let id = s.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "") || "section"; let n = id, k = 2; while (used.has(n)) n = id + "-" + k++; used.add(n); return n; };
  // 【2026-12-27 注】slug 逐段：先转小写 → 去掉 <...> 标签 → 把“不属于 \w 或汉字区 \u4e00–\u9fff”的连续字符压成一个 - → 去掉首尾 -；结果为空就用 "section"。
  //   注意 \w 在 JS 正则里只含 ASCII 字母数字下划线，所以空格、标点、其它 Unicode 字符都会变成 -；同名标题用 used 集合追加 -2、-3…，保证页内 id 唯一。
  //   这套 slug 规则同时用于目录锚点与 HTML id，改它会让旧链接的 #锚点 失效。
  const cell = s => inline(s.trim());
  // 逐行扫描：围栏内原样收进 code 不解析 Markdown；其它行按「围栏 → 空行 → 标题 → 列表 → 引用 → 分隔线 → 表格 → 普通段落」的顺序判断。
  // 【2026-12-27 注】按行线性扫描：每轮先用 raw = lines[i++] 取走当前行，再按下面的顺序判断；“引用”分支里会从 i-1 开始回看并把连续引用行一次吃完。
  //   不支持的写法（按现状如实说明）：#### 及更深的标题（只认 1–3 个 #）会落入普通段落；列表只有一层、不解析嵌套；表格不处理单元格内转义的 |
  //   与 :--- 对齐符（只用来识别分隔行，不输出对齐样式）；围栏只认三反引号开头（不认 ~~~），且除显示语言名外没有高亮逻辑。
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i++];
    // 围栏行（三个反引号开头）：先收尾段落与列表；开围栏进入代码模式并记住语言名；闭围栏输出 pre/code（语言名也 esc）。
    if (raw.trim().startsWith("```")) { flushP(); flushList(); if (!inCode) { inCode = true; lang = raw.trim().slice(3).trim(); code = []; } else { html.push('<pre class="code-block"><span class="code-lang">' + esc(lang || "text") + '</span><code>' + esc(code.join("\n")) + '</code></pre>'); inCode = false; } continue; }
    // 代码模式：这一行原样收进代码缓冲，不做 Markdown 解析。
    if (inCode) { code.push(raw); continue; }
    // 空行：结束当前段落与列表。
    if (!raw.trim()) { flushP(); flushList(); continue; }
    let m;
    // 标题：只认 1–3 个 #；h2/h3 用 slug() 生成唯一 id 并记进目录（文字用 plain() 去标签），h1 不生成 id、不进目录。
    if ((m = raw.match(/^(#{1,3})\s+(.+)$/))) { flushP(); flushList(); const lv = m[1].length, text = inline(m[2]); if (lv >= 2) { const id = slug(m[2]); toc.push({ lv, id, text: plain(text) }); html.push("<h" + lv + ' id="' + id + '">' + text + "</h" + lv + ">"); } else html.push("<h1>" + text + "</h1>"); continue; }
    // 列表：连续同类型列表行收进同一个 ul/ol；有序与无序切换或遇到其它块级语法时先 flushList() 输出上一组。
    if (/^\s*([-*]|\d+\.)\s+/.test(raw)) { flushP(); const ordered = /^\s*\d+\./.test(raw); if (list !== (ordered ? "ol" : "ul")) { flushList(); list = ordered ? "ol" : "ul"; } listItems.push("<li>" + inline(raw.replace(/^\s*([-*]|\d+\.)\s+/, "")) + "</li>"); continue; }
    // 引用：连续以 > 开头的行合并成一个 blockquote，每行一个 p；从 i-1 开始回看，因为当前行已先被取走。
    if (/^>\s?/.test(raw)) { flushP(); flushList(); const q = []; while (i <= lines.length && /^>\s?/.test(lines[i-1] || "")) { q.push(inline((lines[i-1] || "").replace(/^>\s?/, ""))); i++; } html.push("<blockquote><p>" + q.join("</p><p>") + "</p></blockquote>"); continue; }
    // 分隔线：独立一行的三个及以上连字符（前后可有空白）输出 hr 标签。
    if (/^-{3,}\s*$/.test(raw)) { flushP(); flushList(); html.push("<hr>"); continue; }
    if (/^\|.*\|\s*$/.test(raw) && i < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i])) {
      // 表格：当前行是 |...| 且下一行是分隔线（至少三个 -，可带 : 对齐符）才认定；表头与后续数据行按 | 拆格，每格 trim 后走 inline，外包 .table-wrap 让窄屏可横向滚动。
      flushP(); flushList(); const head = raw.replace(/^\||\|$/g, "").split("|").map(cell); i++;
      const rows = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i++].replace(/^\||\|$/g, "").split("|").map(cell)); }
      html.push('<div class="table-wrap"><table><thead><tr>' + head.map(c => "<th>" + c + "</th>").join("") + "</tr></thead><tbody>" + rows.map(r => "<tr>" + r.map(c => "<td>" + c + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>");
      continue;
    }
    // 普通文本：走行内格式后放进段落缓冲，等空行、块级语法或文末时由 flushP 合并成段。
    para.push(inline(raw));
  }
  // 文末收尾：冲掉最后的段落与列表；未闭合的代码围栏按普通代码块兜底输出，返回 html 与目录数据。
  flushP(); flushList(); if (inCode) html.push('<pre class="code-block"><code>' + esc(code.join("\n")) + "</code></pre>");
  return { html: html.join("\n"), toc };
}
/**
 * 生成所有博客页共用的文档头部（DOCTYPE 到 html 打开、meta 信息、样式与返回主站链接）。
 * @param {string} title 页面标题（写入 title 标签与 og:title）
 * @param {string} desc 页面描述（meta description 与 og:description）
 * @param {string} canonical 规范地址（link canonical 与 og:url）
 * @param {string} [extraHead] 追加进 head 的额外标签（如文章页的 author meta）
 * @param {string} [bodyClass] body 的第二个类名，默认 mm-blog-page；列表页与文章页共用
 * @returns {string} HTML 头部字符串片段；不读写文件，由调用方拼上正文与尾部脚本后写出。
 * 模板里的 HTML 注释会原样出现在每个生成的博客页开头；引用的版本号全部来自上方 V 表，不在这里写死数字。
 */
const LEAD = (title, desc, canonical, extraHead = "", bodyClass = "mm-blog-page", ogImage = "og-blog.png") => `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><script src="/site-config.js?v=${V.siteConfig}"></script><!-- 站点公共配置脚本：提供 window.FIREBASE_CONFIG、window.SITE_OWNER_UID 与默认公告等，先于其它业务脚本加载 -->
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<!-- 区块：页面标题、描述、canonical 与社交分享卡片（og/twitter）—— 2026-12-27 补齐 og:site_name/og:image/twitter summary_large_image，
     og:image 指向 1200×630 的原创分享卡 assets/share/<ogImage>；标题和描述都从本函数参数转义后写出 -->
<title>${esc(title)}</title><meta name="description" content="${attr(desc)}"><link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="毛毛的网站">
<meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(desc)}"><meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${SITE}/assets/share/${attr(ogImage)}?v=${V.shareCard}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${attr(title)} 分享图"><meta property="og:locale" content="zh_CN">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${attr(title)}"><meta name="twitter:description" content="${attr(desc)}"><meta name="twitter:image" content="${SITE}/assets/share/${attr(ogImage)}?v=${V.shareCard}">
<meta name="theme-color" content="#15121C"><link rel="icon" type="image/png" href="/icon.png">
<!-- RSS 订阅自动发现；下面按版本表 V 引入 gate.js 与三个公共样式表 -->
<link rel="alternate" type="application/rss+xml" title="毛毛的博客" href="/blog/feed.xml">
<script defer src="/gate.js?v=${V.gate}"></script>
<link rel="stylesheet" href="/site-system.css?v=${V.siteSystem}"><link rel="stylesheet" href="/site-pages.css?v=${V.sitePages}"><link rel="stylesheet" href="/blog/blog.css?v=${V.blogCss}">
<!-- 区块：全站原创图标显示层与助手（星屑软陶徽章）——主题按钮等站点自有图标用本地 PNG；博客正文/评论里的用户表情不扫描 -->
<link rel="stylesheet" href="/site-icons.css?v=${V.siteIcons}"><script defer src="/site-icons.js?v=${V.siteIcons}"></script>
<!-- extraHead：文章页可追加 author meta 等；body 上的 mm-page 是通用页面钩子，第二个类由 bodyClass 参数决定（默认 mm-blog-page） -->${extraHead}</head><body class="mm-page ${bodyClass}">
<!-- 主题首帧同步（2026-12-26，默认深色）：放在 body 开头，在正文绘制前按 <head> 的 site-config.js 已定好的主题给旧页面样式加上 body.dark-mode；只有明确保存 light 才不加，避免先浅色再变深。 -->
<script data-mm-theme-sync>if(document.documentElement.getAttribute("data-theme")!=="light")document.body.classList.add("dark-mode");</script>
<!-- 公共返回主站链接（.mm-back-home，窄屏显示短文案）；之后由各页面模板拼接正文 -->
<a class="mm-back-home" href="/" aria-label="返回主站"><span class="mm-back-long">← 返回主站</span><span class="mm-back-short">← 主站</span></a>
`;
// shells：所有博客页最末尾的公共外壳脚本（site-shell.js：全站导航、公告条与弹窗、登录状态），跟在 BLOG_END 的业务脚本之后、页面结束标签之前。
// 版本号写在上方 V 表里；模板字符串中的 HTML 注释会进入生成物。
const shells = `<!-- 全站外壳脚本 site-shell.js：顶部导航、公告条与弹窗、登录状态；defer 表示解析完页面后按顺序执行 -->
<script src="/site-shell.js?v=${V.siteShell}" defer></script></body></html>`;
// 博客页共同的尾部脚本：时间/排序工具、列表交互、Firebase Auth（只给站长快捷操作判断用，不写数据）、动态文章、站长快捷按钮、共享外壳
// BLOG_END 的加载顺序不能乱：blog-time.js（唯一时间规则，必须最先）→ blog.js（列表交互，暴露 MM_BlogRefresh）→ firebase-config.js（Firebase 配置）→
// dynamic.js（读 Firestore 已发布文章，依赖 BlogTime 与 MM_BlogRefresh）→ blog-admin.js（站长快捷按钮，依赖 SITE_OWNER_UID）→ 公共 shells。
// 全部 defer，按书写顺序在 DOM 解析后执行；模板里的 HTML 注释会进入生成物。
const BLOG_END = `<script src="/blog/blog-time.js?v=${V.blogTimeJs}" defer></script><!-- blog-time.js：时间解析与阅读时长的唯一实现（window.BlogTime），必须最先加载 --><script src="/blog/blog.js?v=${V.blogJs}" defer></script><!-- blog.js：筛选、时间排序、目录、阅读进度与复制，暴露 window.MM_BlogRefresh --><script src="/firebase-config.js?v=${V.firebaseConfig}" defer></script><!-- firebase-config.js：window.FIREBASE_CONFIG（公开的前端配置） --><script src="/blog/dynamic.js?v=${V.dynamicJs}" defer></script><!-- dynamic.js：读取 Firestore 已发布文章并合并进公开列表 / 填充动态文章页 --><script src="/blog/blog-admin.js?v=${V.blogAdminJs}" defer></script><!-- blog-admin.js：只有站长 UID 且邮箱已验证才显示快捷按钮；删除请求仍由 Firestore 规则校验 -->` + shells;
/**
 * 生成博客列表页 /blog/index.html 的完整 HTML：静态卡片在构建时写入，公开列表的筛选、排序由 blog.js 接管，动态文章由 dynamic.js 追加。
 * @param {Array<object>} posts 已过滤（不含草稿）、已按发布时间新→旧排好的静态文章数组（含 slug/title/summary/type/tags/date/dateIso/dateLabel/readLabel）
 * @returns {string} 整页 HTML 字符串；纯函数，写文件由调用处负责。
 * 模板里的 HTML 注释会原样出现在生成物中；卡片上的 data-type/data-tags/data-slug/data-date 供前端筛选排序，data-source=static 表示静态来源。
 */
function pageList(posts) {
  const cards = posts.map(p => `<!-- 静态文章卡片：data-type / data-tags / data-slug / data-date 供 blog.js 筛选（类型、标签）与排序（真实发布时间 + slug）；data-source=static 表示静态来源（不显示站长快捷按钮）；时间、类型、阅读时长在构建时写入 -->
    <article class="blog-card" data-type="${attr(p.type)}" data-tags="${attr(p.tags.join("|"))}" data-slug="${attr(p.slug)}" data-date="${attr(p.date)}" data-source="static">
    <div class="blog-meta"><time datetime="${attr(p.dateIso)}" data-date="${attr(p.date)}">${esc(p.dateLabel)}</time><span class="blog-type">${p.type === "essay" ? "感言" : "文章"}</span><span class="blog-readtime">${esc(p.readLabel)}</span></div>
    <h2><a href="/blog/${esc(p.slug)}/">${esc(p.title)}</a></h2><p>${esc(p.summary)}</p>
    <div class="blog-tags">${p.tags.map(t => `<span>#${esc(t)}</span>`).join("")}</div></article>`).join("\n");
  const body = `<main class="mm-main"><div class="mm-container blog-wrap"><header class="blog-head"><!-- 区块：博客列表页主内容（/blog/index.html 的 body 模板）：页头 + 筛选排序工具条 + 文章列表容器 --><h1>博客</h1><p class="blog-sub">写代码、记想法，也写一点不想忘的感言。</p>
  <!-- 区块：筛选与排序工具条。类型按钮 data-filter=all/article/essay、标签下拉 #blogTagFilter、排序按钮 #blogSort 都由 blog/blog.js 绑定并更新文案与 aria 状态；RSS 链接指向静态 feed.xml。列表数据：静态卡片由构建脚本写入 #blogList，动态文章由 blog/dynamic.js 追加到同一容器并调用 MM_BlogRefresh 统一排序/筛选；#blogEmpty 是完全无文章时的提示（默认 hidden，由 blog.js 在确认无卡片后显示；避免加载瞬间闪出空状态造成布局抖动）；#blogFilterMsg 是有文章但筛选无结果时的提示；没有静态文章时模板输出 #blogSkeleton 骨架占位，dynamic.js 拉取结束/失败后移除 -->
  <div class="blog-top"><div class="blog-toolbar-main"><div class="blog-filters" role="group" aria-label="筛选"><button type="button" class="is-active" data-filter="all">全部</button><button type="button" data-filter="article">文章</button><button type="button" data-filter="essay">感言</button><label class="blog-tag-label">标签 <select id="blogTagFilter" class="blog-tag-select"><option value="all">全部标签</option>${Array.from(new Set(posts.flatMap(p => p.tags))).map(t => `<option value="${attr(t)}">#${esc(t)}</option>`).join("")}</select></label></div><button type="button" id="blogSort" class="blog-sort" aria-pressed="false" aria-label="当前按发布时间从新到旧，点击切换为从旧到新" title="切换时间排序">时间：新 → 旧 ↓</button></div><a class="blog-rss" href="/blog/feed.xml">RSS 订阅</a></div></header>
  <div id="blogList">${cards || ''}</div>${cards ? '' : `<div id="blogSkeleton" class="blog-skeleton" aria-hidden="true">${[1, 2, 3].map(() => `<div class="blog-skeleton-card"><div class="blog-skeleton-line is-meta"></div><div class="blog-skeleton-line is-title"></div><div class="blog-skeleton-line"></div><div class="blog-skeleton-line is-short"></div></div>`).join("")}</div>`}<div id="blogDynamic"></div><p id="blogEmpty" class="blog-empty" hidden>这里还没有公开的文章。先去首页或游戏大厅逛逛吧。</p><p id="blogFilterMsg" class="blog-empty" role="status" hidden>这几个筛选条件下暂时没有内容，换个筛选试试。</p></div></main>`;
  // 拼装整页：公共头部 LEAD + 列表正文 body + 尾部脚本 BLOG_END（已含 shells 外壳）。
  return LEAD("博客 · 毛毛的网站", "毛毛的博客：代码笔记、折腾记录，还有一些不想忘的感言。", SITE + "/blog/") + body + BLOG_END;
}
// —— 第一步：读取 blog/posts/*.md 并解析为文章对象 ——
// 只处理 .md 文件；先把所有文章都解析出来（front matter 格式错误即使草稿也会报错，方便作者及时发现）。
// 【2026-12-27 注】readdirSync(POSTS) 只读 blog/posts 顶层、不递归子目录；readFileSync 统一按 UTF-8 读；map 回调里 f 是文件名（含 .md）。
const posts = fs.readdirSync(POSTS).filter(f => f.endsWith(".md")).map(f => {
  const { data, body } = parseFront(fs.readFileSync(path.join(POSTS, f), "utf8"));
  // 必填字段缺失直接抛错（带文件名），避免生成半成品页面。
  for (const k of ["title", "date", "summary"]) if (!data[k]) throw new Error(f + " 缺少字段 " + k);
  // 日期兼容：date 可写 "2026-12-24" 或 "2026-12-24 03:12"；也可保留 date + 新增 time: "03:12"
  // 日期兼容：date 可写 "2026-12-24" 或 "2026-12-24 03:12"，也支持 date 加单独的 time 字段；如果 date 里已经有时间就不再拼 time。
  let rawDate = String(data.date || "").trim();
  if (data.time && !/[T ]\d{2}:\d{2}/.test(rawDate)) rawDate = rawDate + "T" + String(data.time).trim();
  // 交给唯一实现 BlogTime 解析（北京时间、旧 date-only 兼容）；格式不对直接抛错终止构建，不默默丢文章。
  const parsedDate = BlogTime.parse(rawDate);
  if (!parsedDate) throw new Error(f + " 的 date 格式不对（支持 YYYY-MM-DD 或 YYYY-MM-DD HH:mm）");
  // 归一化：type 只认 essay，其它都当 article；渲染正文、slug 默认取文件名（去掉 .md）、阅读时长由 BlogTime 计算。
  // 【2026-12-27 注】slug 优先级：front matter 的 slug 字段 > 文件名去 .md；它会被直接拼成 blog/<slug>/ 目录与 URL，手写时只用安全字符。
  // 阅读时长有两个函数：BlogTime.readingMinutes(body) 给结构化分钟数（minutes，模板没直接显示），BlogTime.readingLabel(body) 给“阅读约 X 分钟”展示文案（readLabel）。
  const type = data.type === "essay" ? "essay" : "article";
  const rendered = renderMarkdown(body);
  const slug = data.slug || f.replace(/\.md$/, "");
  const minutes = BlogTime.readingMinutes(body);
  // 展开原始元数据并补上计算好的字段：date 归一化存储值、dateLabel 展示文案、dateIso 含时区的 ISO、slug、type、tags 数组、draft 布尔、html/toc、minutes、readLabel。
  return { ...data, date: parsedDate.value, dateLabel: parsedDate.label, dateIso: parsedDate.iso, slug, type, tags: Array.isArray(data.tags) ? data.tags : [], draft: /^true$/i.test(String(data.draft || "")), html: rendered.html, toc: rendered.toc, minutes, readLabel: BlogTime.readingLabel(body) };
// 草稿过滤：只有命令行带 --drafts 时才保留 draft: true 的文章；正常构建不发布草稿。
// 【2026-12-27 注】draft 的判定写在上面返回对象里：/^true$/i.test(String(data.draft || ""))，只有 true（不分大小写）才算草稿，
// 写 yes / 1 / 空都不会被当草稿；但无论是否草稿，正文渲染与字段校验都已执行，所以草稿格式坏了构建一样报错。
// 过滤发生在排序与所有写盘之前：--drafts 的预览产物可能包含草稿文章页，绝不提交。
}).filter(p => SHOW_DRAFTS || !p.draft);
// 防止把已经迁移到 Firestore 的文章又放回静态目录（否则列表会重复、旧 URL 会被静态页覆盖）
for (const p of posts) if (MIGRATED.has(p.slug)) throw new Error("已迁移到 Firestore 的文章仍留在 blog/posts/：" + p.slug + "（请删除对应 .md）");
// 【2026-12-27 注】这道检查在草稿过滤之后；只有“会被本次构建发布”的文章才触发报错，草稿状态里残留已迁移 slug 不会中断构建。
// 静态文章按真实发布时间新→旧排序（与公开列表默认一致，无 JS 时静态列表也是这个顺序）；同一时间固定按 slug 升序。
posts.sort((a, b) => BlogTime.comparePosts(a, b, "new"));
// 确保输出目录存在（已存在时不报错）。
fs.mkdirSync(OUT, { recursive: true });
// 清理已删除文章留下的旧生成目录（只认带 blog-article 标记的目录，不碰 assets/posts/tests/README）
const keepSlugs = new Set(posts.map(p => p.slug));
// 清理旧文章目录的遍历：白名单跳过非文章目录/文件与已迁移的 slug；只删除带 blog-article 标记的旧文章目录，避免误删 assets、posts、tests 等。
// 【2026-12-27 注】这是整份脚本唯一会删除仓库文件的地方，保护有三层：
//   ① 跳过白名单 assets / posts / tests / README.md / blog.css / blog.js / feed.xml，遇到非目录也跳过；
//   ② 跳过本次要生成的 slug（keepSlugs）与 MIGRATED 里的 slug（重定向页由第二步重新写出）；
//   ③ 目录里必须同时有 index.html 且内容含 class="blog-article" 才 fs.rmSync 递归删除——手动维护的页面或测试目录不会被误删。
//   name 是 blog/ 下的直接子项名；被删的是“曾经由本脚本生成、现在已没有对应文章”的旧文章目录。
for (const name of fs.readdirSync(OUT)) {
  if (["assets", "posts", "tests", "README.md", "blog.css", "blog.js", "feed.xml"].includes(name)) continue;
  const d = path.join(OUT, name);
  if (!fs.statSync(d).isDirectory() || keepSlugs.has(name) || MIGRATED.has(name)) continue;
  const idx = path.join(d, "index.html");
  // 仅当目录里有 index.html 且含文章标记时才删，双重防呆（不会碰手工页面或测试资源）。
  if (fs.existsSync(idx) && fs.readFileSync(idx, "utf8").includes('class="blog-article"')) { fs.rmSync(d, { recursive: true, force: true }); console.log("清理旧文章目录:", name); }
}
// 给已经迁移到 Firestore 的旧 URL 生成兼容重定向页：不展示旧静态正文，删除后跳转页会显示“文章不存在”
/**
 * 生成已迁移到 Firestore 的旧 URL 兼容跳转页（极简单行 HTML，noindex）。
 * @param {string} slug 已迁移文章的 slug（当前只有 hello-blog）
 * @returns {string} 整页 HTML：meta refresh 立即跳转 + canonical + 一小段内联脚本用 location.replace 保留 hash 跳转。
 * 不展示旧静态正文，所以站长在 Firestore 删除文章后，旧地址会跳到动态页并显示不存在，而不是旧内容“诈尸”。
 */
function migratedPage(slug) {
  const target = "/blog/post.html?slug=" + encodeURIComponent(slug);
  // 第二阶段：极简跳转页也保持全站图标助手/样式引用一致；跳转目标 blog/post.html 再显示主题图标，本页不发业务请求。
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="robots" content="noindex, follow"><meta http-equiv="refresh" content="0;url=${attr(target)}"><link rel="canonical" href="${SITE}${attr(target)}"><title>文章已迁移 · 毛毛的博客</title><link rel="stylesheet" href="/site-icons.css?v=${V.siteIcons}"><script defer src="/site-icons.js?v=${V.siteIcons}"></script></head><body><p><a class="mm-back-home" href="/">← 返回主站</a></p><p>这篇文章已迁移到 <a href="${attr(target)}">新地址</a>，正在跳转…</p><script>/* 已迁移到 Firestore 的旧文章地址兼容跳转页：本页 noindex，只负责跳转；location.replace 不新增历史记录，并保留原地址的 #hash 锚点；真正的文章内容由 blog/post.html 向 Firestore 读取，删除后不会显示旧静态正文。 */location.replace(${JSON.stringify(target)} + location.hash);</script></body></html>`;
}
// —— 第二步：为每个已迁移的旧 slug 生成重定向页（不会进静态列表、feed、sitemap）——
// 【2026-12-27 注】MIGRATED 里的每一项都会写出 blog/<slug>/index.html，重复构建只是覆盖；页面内容见下方 migratedPage()。
for (const slug of MIGRATED) {
  const dir = path.join(OUT, slug); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), migratedPage(slug));
}
// —— 第三步：写出博客列表页 /blog/index.html（pageList 已包含公共头部、正文与尾部脚本）——
fs.writeFileSync(path.join(OUT, "index.html"), pageList(posts));
// —— 第四步：为每篇已发布静态文章生成 /blog/<slug>/index.html ——
// posts 已按新→旧排序：prev 是更新的一篇，next 是更早的一篇，页脚导航按此顺序；i 是当前下标。
// 【2026-12-27 注】posts 为空（当前只有草稿时）整个循环不执行；非空时 indexOf(p) 按对象引用找到下标（数组里是同一批对象），
// 首篇 prev 为 undefined、末篇 next 为 undefined，模板里有则渲染按钮、没有就不渲染。
for (const p of posts) {
  const dir = path.join(OUT, p.slug); fs.mkdirSync(dir, { recursive: true });
  const i = posts.indexOf(p), prev = posts[i - 1], next = posts[i + 1];
  // 目录：有 h2/h3 才渲染 nav.blog-toc，lv 决定 toc-h2/toc-h3 缩进，id 与正文标题锚点一致。
  // 【2026-12-27 注】toc 条目来自 renderMarkdown() 收集的 {lv, id, text}；text 已经过 plain() 去标签，再用 esc() 放进链接文字；id 来自 slug()（只含字母数字汉字与连字符），直接进 href="#…"。
  const toc = p.toc.length ? `<nav class="blog-toc" aria-label="文章目录"><h2>目录</h2><ol>${p.toc.map(t => `<li class="toc-${t.lv}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ol></nav>` : "";
  // 可选 updated 字段由 BlogTime 解析成显示文案；JSON-LD 的 dateModified 使用 +08:00 ISO，缺失时与 datePublished 相同。
  // 【2026-12-27 注】BlogTime.parse 对格式不对的 updated 返回空，这里用 && 短路当作“没有更新于”；updated 不是必填，写错不会让构建失败，只是不显示。
  const updatedLabel = p.updated && BlogTime.parse(p.updated) ? BlogTime.label(p.updated) : "";
  // 结构化数据（Schema.org BlogPosting）：标题、发布/修改时间、作者、摘要与主页面地址；末尾把小于号转成 Unicode 转义，防止正文里的标签提前结束脚本块。
  // 【2026-12-27 注】JSON.stringify 默认不转义 <；模板里用 jsonld.replace(/</g, "\u003c") 把所有 < 换成字符串里的 \u003c 写法，
  // 这样即使标题/摘要里有 </script> 也不会提前结束 <script type="application/ld+json"> 块。author 是写死的 "毛毛"，与页面署名一致。
  const jsonld = JSON.stringify({ "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, datePublished: p.dateIso, dateModified: p.updated && BlogTime.parse(p.updated) ? BlogTime.iso(p.updated) : p.dateIso, author: { "@type": "Person", name: "毛毛" }, description: p.summary, mainEntityOfPage: SITE + "/blog/" + p.slug + "/" });
  // 文章页正文模板：面包屑与复制链接、阅读进度条、文章头（时间/类型/时长/标题/导语/标签/可选封面）、渲染好的正文、页脚（作者、可选更新于、上一篇/下一篇）。
  const body = `<main class="mm-main"><div class="mm-container blog-wrap blog-article-wrap"><!-- 区块：文章页主内容（/blog/<slug>/index.html 由 build-blog.mjs 生成；时间、类型、阅读时长在构建时写入；data-post-slug 与 data-source=static 供 blog.js、blog-admin.js 使用） --><p class="blog-crumb"><a href="/blog/">← 返回博客</a><button type="button" id="copyLink" class="blog-copy">复制链接</button></p>
  <!-- 阅读进度条：#blogProgress 由 blog.js 按滚动位置写 width 百分比；aria-hidden 因为纯视觉 -->
  <div class="blog-progress" aria-hidden="true"><span id="blogProgress"></span></div>
  <div class="blog-layout"><!-- 区块：静态文章正文容器（data-source=static 不会出现站长快捷按钮）；h1、导语、标签、可选封面之后是构建时渲染好的 Markdown 正文 -->
  <article class="blog-article" data-post-slug="${attr(p.slug)}" data-source="static"><header class="blog-article-head"><div class="blog-meta"><time datetime="${attr(p.dateIso)}" data-date="${attr(p.date)}">${esc(p.dateLabel)}</time><span class="blog-type">${p.type === "essay" ? "感言" : "文章"}</span><span class="blog-readtime">${esc(p.readLabel)}</span></div><h1>${esc(p.title)}</h1>${p.summary ? `<p class="blog-lead">${esc(p.summary)}</p>` : ""}<div class="blog-tags">${p.tags.map(t => `<span>#${esc(t)}</span>`).join("")}</div></header>${p.cover ? `<img class="blog-cover" src="${attr(p.cover)}" alt="" loading="lazy">` : ""}<div class="blog-content">${p.html}</div>
  <!-- 文章页脚：作者、类型、可选「更新于」；上一篇/下一篇按钮由 posts 中的相邻文章生成（没有就不渲染） -->
  <footer class="blog-foot"><p>作者：毛毛 · ${p.type === "essay" ? "感言" : "文章"}${updatedLabel ? ` · 更新于 ${esc(updatedLabel)}` : ""}</p><div class="blog-nav">${prev ? `<a class="mm-btn mm-btn--ghost mm-btn--sm" href="/blog/${esc(prev.slug)}/">← ${esc(prev.title)}</a>` : ""}${next ? `<a class="mm-btn mm-btn--ghost mm-btn--sm" href="/blog/${esc(next.slug)}/">${esc(next.title)} →</a>` : ""}</div></footer></article>${toc}</div></div></main><script type="application/ld+json">${jsonld.replace(/</g, "\u003c")}</script>` + BLOG_END;
  // 写文件：LEAD(标题、摘要、canonical、额外的 author meta) + 文章正文（其中已拼接尾部脚本 BLOG_END）。
  // 【2026-12-27 注】注意 body 模板末尾已经拼了 BLOG_END（含 shells 的 </body></html>），不要再重复追加；LEAD 只负责 <head> 到 <body> 开头的公共头部。
  // 每篇文章写 blog/<slug>/index.html（UTF-8）；目录名就是 slug，写之前 mkdirSync(recursive) 确保存在。
  fs.writeFileSync(path.join(dir, "index.html"), LEAD(p.title + " · 博客 · 毛毛的网站", p.summary, SITE + "/blog/" + p.slug + "/", '<meta name="author" content="毛毛">', "mm-blog-page", "og-blog-post.png") + body);
}
// —— 第五步：生成 RSS（blog/feed.xml）并更新根 sitemap.xml 的博客条目 ——
// feed 的 pubDate 用同一个 BlogTime.parseMs 转成 UTC 字符串。
// 【2026-12-27 注】RSS 2.0 只收静态文章（posts 数组，不含 Firestore 动态文章与已迁移文章）；没有正文，只有标题/链接/guid/时间/摘要，全部字段经 esc() 转义。
// pubDate 是 RFC 1123 格式的 UTC 时间（toUTCString），阅读器自己换算时区；guid 用文章永久链接并标 isPermaLink="true"。
const feedItems = posts.map(p => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${esc(p.slug)}/</link><guid isPermaLink="true">${SITE}/blog/${esc(p.slug)}/</guid><pubDate>${new Date(BlogTime.parseMs(p.date)).toUTCString()}</pubDate><description>${esc(p.summary)}</description></item>`).join("");
// RSS 2.0 XML：标题、链接、guid、发布时间与摘要都经 esc()；这是 XML 模板，不能写 HTML 注释。
fs.writeFileSync(path.join(OUT, "feed.xml"), `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>毛毛的博客</title><link>${SITE}/blog/</link><description>文章与感言</description><language>zh-CN</language>${feedItems}</channel></rss>`);
// sitemap.xml：先删掉旧的 /blog/ 条目（只匹配 /blog/ 开头的 url 块，保留其它页面），再补上列表页与每个静态文章地址；lastmod 用构建当天的 UTC 日期。
// 这是 XML 文本处理，不加 HTML 注释。
// 【2026-12-27 注】删除正则 /\s*<url><loc>https:\/\/maomaowang\.top\/blog\/[^<]*<\/loc>.*?<\/url>/g 逐段：
//   \s* 先吃掉条目前的空白换行；<url><loc> 要求两个标签紧挨着；https:\/\/maomaowang\.top\/blog\/ 固定域名+路径前缀；[^<]* 到 </loc> 前；.*? 非贪婪到最近的 </url>。
//   它只删“/blog/ 开头的 url 块”，首页等其它页面保留；如果以后手工把 sitemap 里的博客条目改成多行或换了属性顺序，这个正则会匹配不到，导致重复条目——要同步改正则。
//   后面 lastmod 用 new Date().toISOString().slice(0, 10)：toISOString 是 UTC，所以日期不是北京时间的“今天”；
//   每次构建都会把全部 /blog/ 条目的 lastmod 改成当天——只是重跑构建也可能看到 sitemap.xml 的日期 diff，提交前确认是不是自己想要的，不要顺手提交无关日期改动。
//   写入前先检查存在 </urlset>（防止文件被破坏后静默写坏）。
let sm = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
sm = sm.replace(/\s*<url><loc>https:\/\/maomaowang\.top\/blog\/[^<]*<\/loc>.*?<\/url>/g, "");
const urls = ["/blog/"].concat(posts.map(p => "/blog/" + p.slug + "/"));
// 【2026-12-27 注】urls 的顺序就是 sitemap 里写入的顺序：先是博客列表页 /blog/，再按 posts 的新→旧顺序列静态文章；已迁移文章不会出现在这里。
let add = urls.map(u => `  <url><loc>${SITE}${u}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>`).join("\n");
if (!sm.includes("</urlset>")) throw new Error("sitemap 缺少 </urlset>");
sm = sm.replace("</urlset>", add + "\n</urlset>"); fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sm);
// 构建结果摘要：文章数、是否含草稿与写出的路径（--drafts 预览产物不要提交）。
// 【2026-12-27 注】这里打印的“篇”是 posts 数组长度（当前无已发布静态文章时为 0 篇）；含草稿时会追加“（含草稿）”提醒不要提交预览产物。
console.log(`博客构建完成：${posts.length} 篇` + (SHOW_DRAFTS ? "（含草稿）" : "") + "；" + urls.join(" "));
