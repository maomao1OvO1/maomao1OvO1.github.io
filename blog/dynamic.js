// 2026-12-24：在线博客公开读取（Firestore REST）。站长在 /owner/ 发布的文章会出现在列表/动态文章页；
// 旧的静态 Markdown 文章仍由 build-blog 生成、继续可访问。这里只读，不写，公开规则只允许 published==true。
/* ============================================================================
 * 文件：blog/dynamic.js —— 公开页读取 Firestore 在线文章（只读，不写）
 * 被谁加载：blog/index.html、blog/post.html 与静态文章页模板 BLOG_END 在 blog/blog-time.js、blog/blog.js、
 *   firebase-config.js 之后加载（都带 defer，按书写顺序执行）；本文件没有导出，靠全局约定协作。
 * 依赖：window.FIREBASE_CONFIG（firebase-config.js 提供 apiKey、projectId）、window.BlogTime（可选，缺了退回原始文本）、
 *   window.MM_BlogRefresh（blog.js 提供，排序/筛选/空状态）；列表页 DOM #blogList、#blogTagFilter；
 *   文章页 DOM #livePost、#liveContent、#liveToc，以及地址栏查询参数 ?slug=。
 * 数据来源：Firestore 集合 blog_posts。列表用 REST runQuery 只取 published == true、最多 100 条；
 *   文章页直接取单文档后再检查 published（真正的读权限由 firestore.rules 强制，前端检查只是双保险）。
 * 主要流程：① 列表页：请求 → 转成普通对象 → 追加卡片（去重）→ 补标签选项 → 调 MM_BlogRefresh；
 *   ② 文章页：校验 slug → 请求单篇 → 确认已发布 → 填充标题/时间/标签/正文/TOC。
 * 安全与兼容：写入 DOM 的文本先 esc() 转义，Markdown 只生成受控标签，链接/图片地址走 safe() 白名单；
 *   请求失败一律保留静态内容或显示中文提示，不把英文异常抛给读者；写接口不在本文件（在 owner/ 与 blog-admin.js）。
 * 修改注意：字段名必须与站长中心保存的结构一致；改脚本后同步引用页 ?v= 与 sw.js CACHE_NAME。
 * ========================================================================== */
(function () {
  "use strict";
  // 没有 Firebase 配置（配置脚本没加载）就直接退出：静态文章与页面其它功能不受影响。
  // KEY 是 URL 编码后的 API Key；P 是项目 ID；BASE 是 Firestore REST 的文档根地址（规则仍会对每次请求做权限校验）。
  var cfg = window.FIREBASE_CONFIG; if (!cfg) return;
  var KEY = encodeURIComponent(cfg.apiKey), P = cfg.projectId, BASE = "https://firestore.googleapis.com/v1/projects/" + P + "/databases/(default)/documents";
  /**
   * 读取 Firestore REST 格式里的一个字段值（REST 把类型包在 stringValue/booleanValue/arrayValue 等对象里，不是普通 JSON）。
   * @param {object} f 文档的 fields 对象
   * @param {string} k 字段名
   * @returns {string|boolean|string[]} 字符串、布尔或字符串数组（tags）；字段缺失或不认识的类型返回空字符串 ""。
   */
  function str(f, k) { var v = f[k]; return v && (v.stringValue !== undefined ? v.stringValue : v.booleanValue !== undefined ? v.booleanValue : Array.isArray(v.arrayValue && v.arrayValue.values) ? v.arrayValue.values.map(function (x) { return x.stringValue || ""; }) : ""); }
  /**
   * 把 Firestore runQuery 的响应行（每行形如 { document: {...} }）转成卡片要用的普通文章对象。
   * @param {Array<{document?:object}>} docs runQuery 返回的数组（可能夹着没有 document 的空行）
   * @returns {Array<{id:string,title:string,slug:string,type:string,date:string,summary:string,tags:string[],content:string}>}
   * 纯数据转换，不发请求；id 取文档路径最后一段，slug 缺失时退回 id，type 缺失按 article，tags 缺失为空数组。
   */
  function items(docs) { return (docs || []).filter(function (x) { return x.document; }).map(function (x) { var d = x.document, f = d.fields || {}; return { id: d.name.split("/").pop(), title: str(f, "title"), slug: str(f, "slug") || d.name.split("/").pop(), type: str(f, "type") || "article", date: str(f, "date"), summary: str(f, "summary"), tags: str(f, "tags") || [], content: str(f, "content") || "" }; }); }
  /**
   * 为一条 Firestore 文章创建列表卡片 DOM（尚未插入页面）。
   * @param {{slug:string,title:string,type:string,date:string,summary:string,tags:string[],content:string}} p 已归一化的文章
   * @returns {HTMLElement} article.blog-card；data-type/data-tags/data-slug/data-date 供 blog.js 排序筛选，
   *   data-source=firestore 供站长快捷按钮识别（静态文章不显示按钮）。
   * 副作用：只创建脱离文档的节点，不直接改页面；所有动态文本都用 esc() 转义后再拼进 innerHTML。
   */
  function card(p) {
    // 列表卡片统一用 <article>，标题里的 <a> 才是链接：这样站长快捷按钮可以安全放在卡片底部，不会出现 <button> 套在 <a> 里的非法结构。
    var BT = window.BlogTime;
    var a = document.createElement("article");
    a.className = "blog-card"; a.setAttribute("data-type", p.type); a.setAttribute("data-tags", p.tags.join("|"));
    a.setAttribute("data-slug", p.slug); a.setAttribute("data-date", p.date); a.setAttribute("data-source", "firestore");
    // 时间、阅读时长统一走 BlogTime；万一 blog-time.js 没加载（BT 为空）就退回原始日期文本、不显示时长，保证卡片仍能渲染。
    var dateLabel = BT ? BT.label(p.date) : p.date;
    var dateIso = BT ? BT.iso(p.date) : p.date;
    var readLabel = BT ? BT.readingLabel(p.content) : "";
    var href = "/blog/post.html?slug=" + encodeURIComponent(p.slug);
    // 拼 HTML 时每个来自数据库的字段都先 esc()：标题/摘要/标签虽然是站长写的，仍按不可信文本处理，防止破坏标签结构。
    a.innerHTML = '<div class="blog-meta"><time datetime="' + esc(dateIso) + '" data-date="' + esc(p.date) + '">' + esc(dateLabel) + '</time><span class="blog-type">' + (p.type === "essay" ? "感言" : "文章") + '</span><span class="blog-readtime">' + esc(readLabel) + '</span></div><h2><a href="' + esc(href) + '">' + esc(p.title) + '</a></h2><p>' + esc(p.summary) + '</p><div class="blog-tags">' + p.tags.map(function (t) { return "<span>#" + esc(t) + "</span>"; }).join("") + "</div>";
    return a;
  }
  /**
   * HTML 转义：把 & < > " ' 换成实体；任何来自数据库/URL 的文本进 innerHTML 前都必须经过它。
   * @param {*} s 任意值（null/undefined 当空串）
   * @returns {string} 可安全嵌入 HTML 文本或双引号属性里的字符串
   */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /**
   * 把在线文章的 Markdown 正文渲染成受控 HTML（文章页专用；列表页不需要正文）。
   * @param {string} md Markdown 原文
   * @returns {{html:string, toc:Array<{lv:number,id:string,text:string}>}} html 可直接写进 #liveContent；toc 为 h2/h3 标题列表（给 #liveToc）。
   * 安全模型：先转义所有原文，再只生成这里写死的标签；原始 HTML 不会生效，链接/图片只接受白名单开头的地址。
   * 纯计算不写 DOM（调用方负责写入）；未闭合的代码围栏在结尾按普通代码块收尾，不会吞掉后文。
   */
  function md(md) {
    // 安全渲染：先转义再套标签（不解析原始 HTML）；支持标题/代码块/列表/引用/表格/段落与行内格式
    var lines = String(md || "").replace(/\r/g, "").split("\n"), out = [], toc = [], used = {}, code = false, buf = [], lang = "", i = 0;
    // 链接/图片地址白名单：只允许 http(s)://、站内绝对路径 /、页内锚点 #、相对路径 ./ 或 ../；
    // 其它协议（例如 javascript: 或 data:）一律换成 #。后面放进属性前还会再 esc 一次，双重保险。
    function safe(u) { return /^(https?:\/\/|\/|#|\.\.?\/)/i.test(String(u || "")) ? u : "#"; }
    // 行内格式：输入这里再转义一次（防止外部直接调用）；依次处理反引号代码、双星粗体、单星斜体、图片、链接。
    // 图片加载用 lazy（懒加载）+ async（异步解码）；外链自动加 target=_blank 与 rel=noopener，避免新窗口拿到 window.opener 操作原页面。
    function inl(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (_, a, u) { return '<img src="' + esc(safe(u)) + '" alt="' + esc(a) + '" loading="lazy" decoding="async">'; }).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) { return '<a href="' + esc(safe(u)) + '"' + (/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : "") + ">" + t + "</a>"; }); }
    // 把攒在 buf 里的连续普通行合成一个段落；只在有内容时输出，并清空缓冲。
    function flush() { if (buf.length) { out.push("<p>" + buf.join(" ") + "</p>"); buf = []; } }
    // 逐行解析：每轮取一行 raw；代码围栏内的行原样收进 buf（不再解析 Markdown），所以代码里的 # 或 * 不会被误当成标题/强调。
    while (i < lines.length) { var raw = lines[i++];
      // 围栏行（以三个反引号开头）：只在开围栏时收尾已有段落并进入代码模式；闭围栏时不能先 flush，否则会把已收集的代码行当成普通段落输出，pre 里只剩语言标签。
      if (raw.trim().indexOf("```") === 0) {
        if (!code) { flush(); code = true; lang = raw.trim().slice(3).trim(); buf = []; }
        else { out.push('<pre class="code-block"><span class="code-lang">' + esc(lang || "text") + "</span><code>" + esc(buf.join("\n")) + "</code></pre>"); code = false; buf = []; }
        continue;
      }
      // 代码模式中：这一行属于代码内容，原样收集（最后整体转义输出）。
      if (code) { buf.push(raw); continue; }
      // 空行：结束当前段落；代码模式里的空行已被上面的 if (code) 接住，不会走到这里。
      if (!raw.trim()) { flush(); continue; }
      // 标题只认 1–3 个 #。正文里的 # 一级标题降成 h2（2026-12-27 无障碍：文章页 h1 已经是文章标题，不能出现第二个 h1），
      // 与 h2 一样生成锚点 id 并进目录；h2/h3 生成唯一锚点 id 并记进 toc。
      // id 取标题文本：小写、非字母数字/汉字转连字符、去首尾连字符；重复时追加 -2、-3…（used 记录已用过的 id），保证目录链接不撞车。
      var m = raw.match(/^(#{1,3})\s+(.+)$/);
      if (m) { flush(); var lv = m[1].length, txt = inl(m[2]); if (lv === 1) lv = 2; var id = String(m[2]).toLowerCase().replace(/[^\w\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "") || "section"; var n = id, k = 2; while (used[n]) n = id + "-" + k++; used[n] = 1; toc.push({ lv: lv, id: n, text: m[2] }); out.push("<h" + lv + ' id="' + n + '">' + txt + "</h" + lv + ">"); continue; }
      // 列表：连续列表行合成一个 ul 或 ol（按第一行是 -/* 还是 数字. 决定）；每项去掉列表符号后继续走 inl()。
      if (/^\s*([-*]|\d+\.)\s+/.test(raw)) { flush(); var ol = /^\s*\d+\./.test(raw), items = []; while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push("<li>" + inl(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, "")) + "</li>"); out.push("<" + (ol ? "ol" : "ul") + ">" + items.join("") + "</" + (ol ? "ol" : "ul") + ">"); continue; }
      // 引用块：连续以 > 开头的行合并成一个 blockquote，每行一个 p；引用块也可以有多段。
      if (/^>\s?/.test(raw)) { flush(); var q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(inl(lines[i++].replace(/^>\s?/, ""))); out.push("<blockquote><p>" + q.join("</p><p>") + "</p></blockquote>"); continue; }
      // 标准 Markdown 表格（表头 + 分隔线 + 连续数据行）；单元格同样先转义再套行内格式
      // 表格：当前行以 | 开头结尾，且下一行是分隔线（可带 : 对齐符、至少三个 -）；
      // 表头与后续连续的 |...| 行按 | 拆成单元格，各自走 inl()；表格外包 .table-wrap 以便窄屏横向滚动。
      if (/^\|.*\|\s*$/.test(raw) && i < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i])) {
        flush(); var head = raw.replace(/^\||\|$/g, "").split("|").map(function (c) { return inl(c.trim()); }); i++; var rows = [];
        while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i++].replace(/^\||\|$/g, "").split("|").map(function (c) { return inl(c.trim()); })); }
        out.push('<div class="table-wrap"><table><thead><tr>' + head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"); continue;
      }
      // 其余普通文本：按行过行内格式，先攒进段落缓冲；等遇到空行、块级语法或文末时由 flush() 合并成段。
      buf.push(inl(raw));
    }
    // 文末兜底：如果围栏一直没闭合，剩余内容按普通代码块输出；再冲掉最后一段，返回 html 与目录数组。
    if (code) out.push('<pre class="code-block"><code>' + esc(buf.join("\n")) + "</code></pre>");
    flush(); return { html: out.join("\n"), toc: toc };
  }
  // ================= 列表页分支：只有 #blogList 才发起列表请求 =================
  // runQuery 是 Firestore REST 的结构化查询：只查 blog_posts，where published == true，limit 100（一次最多 100 条）。
  // 公开规则只允许读已发布文档；这里再加 where 条件可少传草稿。超过 100 篇时本页只显示前 100 篇（现状）。
  var list = document.getElementById("blogList");
  /**
   * 列表读取结束（成功或失败）后的收尾：移除 #blogSkeleton 骨架占位，再让 blog.js 统一刷新排序/筛选/空状态。
   * @returns {void}；无骨架元素或 blog.js 未加载时静默跳过，不抛错。
   */
  function finishList(failed) {
    var sk = document.getElementById("blogSkeleton");
    if (sk && sk.parentNode) sk.parentNode.removeChild(sk);
    // 2026-12-27 无障碍修复（P2-10）：把「这是失败」标在 #blogList 上，blog.js 的 renderListNow 据此显示
    // #blogLoadError「文章列表没加载出来…」而不是和空态共用的 #blogEmpty；成功路径显式清掉标记，避免重试后残留。
    if (list) { if (failed) list.setAttribute("data-load-error", "1"); else list.removeAttribute("data-load-error"); }
    if (typeof window.MM_BlogRefresh === "function") window.MM_BlogRefresh();
  }
  if (list) {
    // 1) POST 结构化查询；HTTP 非 2xx 转成异常，交给最后的 catch 保留静态列表。
    fetch(BASE + ":runQuery?key=" + KEY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "blog_posts" }], where: { fieldFilter: { field: { fieldPath: "published" }, op: "EQUAL", value: { booleanValue: true } } }, limit: 100 } }) })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      // 2) 成功拿到响应行：items() 归一化后逐篇追加；若同 slug 的卡片已存在就跳过，避免重复（例如迁移前的静态卡片）。
      .then(function (rows) {
        var ps = items(rows);
        // 动态卡片追加到同一列表；顺序、筛选、空状态统一交给 blog.js 的 MM_BlogRefresh 处理（静态 + 动态一起排序）。
        ps.forEach(function (p) { if (list.querySelector('[data-slug="' + p.slug + '"]')) return; list.appendChild(card(p)); });
        // 把动态文章里出现的新标签补进标签下拉，已存在的不重复添加；选项 value 是纯标签名，页面显示为 #标签。
        var sel = document.getElementById("blogTagFilter");
        if (sel) ps.forEach(function (p) { p.tags.forEach(function (t) { if (!Array.prototype.some.call(sel.options, function (o) { return o.value === t; })) { var o = document.createElement("option"); o.value = t; o.textContent = "#" + t; sel.appendChild(o); } }); });
        // 合并完成后移除骨架占位，并交给 blog.js 统一排序、套用当前筛选、维护空状态（避免静态/动态各自排序）。
        finishList(false);
      })
      // 4) 读取失败（断网、规则、配额等）不提示也不清空列表：静态文章继续可读，等下次刷新再试；
      //    骨架占位仍要移除并刷新状态；2026-12-27 起失败会显示独立的「文章列表没加载出来…」提示（P2-10），
      //    h1 保持「博客」不变，不与正文矛盾。
      .catch(function () { finishList(true); });
  }
  // ================= 文章页分支：只有 #livePost 才读取单篇在线文章 =================
  // 地址形如 /blog/post.html?slug=<slug>；读取成功后填充壳里预留的标题、元信息、正文与目录。
  var live = document.getElementById("livePost");
  if (live) {
    // slug 只允许小写字母/数字开头、后跟小写字母数字与连字符、总长 1–81（与站长中心 validatePost 的规则一致）；
    // 先校验再拼 URL：不合法就不发请求，直接显示中文提示，避免把任意字符带进 REST 路径。
    var slug = new URLSearchParams(location.search).get("slug") || "";
    var wrap = document.getElementById("liveContent");
    // 2026-12-27 无障碍（P2-10）：失败/链接不对时 h1 也从「加载中…」改成与正文一致的「没找到这篇文章」。
    function failPost(msg) { wrap.textContent = msg; var h = live.querySelector("h1"); if (h) h.textContent = "没找到这篇文章"; }
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) { failPost("这篇文章的链接好像不太对。回博客列表看看别的吧。"); return; }
    // 读取单篇文档：HTTP 非 2xx（不存在/无权限）抛异常；拿到后再确认 published，未发布的文档即使被返回也当失败。
    // 这里只是体验层的双保险，真正的读权限由 firestore.rules 的 blog_posts read 规则强制（公开只能读 published == true）。
    fetch(BASE + "/blog_posts/" + encodeURIComponent(slug) + "?key=" + KEY).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (doc) {
      // 防御：没有已发布标记的文档一律按失败处理，页面显示统一的“不存在/未发布”文案，不泄露草稿内容。
      var f = doc.fields || {}; if (!(f.published && f.published.booleanValue)) throw new Error("not published");
      var title = str(f, "title"), summary = str(f, "summary"), date = str(f, "date"), type = str(f, "type"), tags = str(f, "tags") || [], content = str(f, "content");
      var BT = window.BlogTime;
      // 标记给站长快捷操作脚本用：只有 Firestore 动态文章支持在文章页编辑/改时间/删除
      live.setAttribute("data-post-slug", slug); live.setAttribute("data-source", "firestore");
      // 填充页面元信息：浏览器标题、meta description，以及分享面板会读取的 og/twitter 标题与描述。
      // 2026-12-27：同时把 canonical/og:url 更新为当前动态文章的真实地址（?slug=...），否则分享面板会按静态壳里的
      // canonical 分享成 /blog/post.html，丢掉具体文章；爬虫仍拿不到动态正文（页面 noindex），这里只影响浏览器内分享。
      var pageTitle = title + " · 博客 · 毛毛的网站";
      document.title = pageTitle;
      function setMeta(sel, attr, val) { var el = document.querySelector(sel); if (el && val) el.setAttribute(attr, val); }
      setMeta('meta[name="description"]', "content", summary);
      setMeta('meta[property="og:title"]', "content", pageTitle);
      setMeta('meta[name="twitter:title"]', "content", pageTitle);
      setMeta('meta[property="og:description"]', "content", summary);
      setMeta('meta[name="twitter:description"]', "content", summary);
      // 规范地址沿用全站约定：固定生产域名（https://maomaowang.top），本地预览也指向线上，和静态页面的 canonical 一致。
      var articleUrl = "https://maomaowang.top" + location.pathname + "?slug=" + encodeURIComponent(slug);
      var canonicalEl = document.querySelector('link[rel="canonical"]'); if (canonicalEl) canonicalEl.setAttribute("href", articleUrl);
      setMeta('meta[property="og:url"]', "content", articleUrl);
      live.querySelector("h1").textContent = title || "文章"; live.querySelector(".blog-lead").textContent = summary || "";
      // 时间与阅读时长都走 BlogTime：显示文本给人看，datetime 放 +08:00 的 ISO，data-date 保留原始值供排序/编辑回填。
      var timeEl = live.querySelector("time"); timeEl.textContent = BT ? BT.label(date) : date; timeEl.setAttribute("datetime", BT ? BT.iso(date) : date); timeEl.setAttribute("data-date", date);
      live.querySelector(".blog-type").textContent = type === "essay" ? "感言" : "文章";
      var readEl = live.querySelector(".blog-readtime"); if (readEl) readEl.textContent = BT ? BT.readingLabel(content) : "";
      var tagBox = live.querySelector(".blog-tags"); tagBox.innerHTML = tags.map(function (t) { return "<span>#" + esc(t) + "</span>"; }).join("");
      // 渲染安全的 Markdown 并写入正文容器；h2/h3 至少有一个时才生成目录，目录文字经 esc() 转义，id 与标题锚点一致。
      var r = md(content); wrap.innerHTML = r.html; if (r.toc.length) { var toc = document.getElementById("liveToc"); toc.innerHTML = '<h2>目录</h2><ol>' + r.toc.map(function (t) { return '<li class="toc-h' + t.lv + '"><a href="#' + t.id + '">' + esc(t.text) + "</a></li>"; }).join("") + "</ol>"; }
    // 统一失败文案：不区分“不存在 / 已删除 / 未发布 / 网络失败”，避免向访客暴露草稿是否存在；
    // 用 textContent 写入（不是 innerHTML），错误信息里没有任何 HTML 被解释的机会。
    }).catch(function () { failPost("没找到这篇文章。可能已经被删掉、还没发布，或者刚才网络没连上。"); });
  }
})();
