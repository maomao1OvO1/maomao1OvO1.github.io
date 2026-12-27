/* 博客前端交互：类型/标签筛选、按时间排序（新→旧 ↔ 旧→新）、阅读进度、复制链接/代码、TOC 高亮、回到顶部
   依赖：blog/blog-time.js（window.BlogTime，统一解析日期、阅读时长）；无外部依赖。 */
/* ============================================================================
 * 文件：blog/blog.js —— 博客公开页的前端交互（列表筛选/排序、阅读进度、复制、TOC 高亮、回到顶部）
 * 被谁加载：blog/index.html 与静态文章页（scripts/build-blog.mjs 的 BLOG_END 模板）在页面末尾引入；
 *   必须在 blog/blog-time.js 之后加载（这里只读 window.BlogTime，不自己解析日期）。
 * 依赖的 DOM：#blogList（卡片容器）、.blog-filters（类型按钮）、#blogTagFilter（标签下拉）、#blogSort（排序按钮）、
 *   #blogFilterMsg（筛选无结果提示）、#blogEmpty（空列表提示）、#blogProgress（阅读进度条）、#copyLink（复制链接）、
 *   #blogTop（回到顶部）、.blog-toc（文章目录）以及 .blog-content .code-block（代码块）。
 * 对外接口：window.MM_BlogRefresh —— 重新排序、套用筛选、更新空状态；dynamic.js 加载/删除文章、blog-admin.js 删除后调用。
 * 主要流程：读地址栏 sort 参数决定顺序 → 画好排序按钮 → 绑定筛选/排序事件 → 用卡片上的 data-date/data-slug 排序
 *   → 按类型与标签过滤 → 再绑定阅读进度、复制链接、回到顶部、目录点击、代码块复制、TOC 高亮。
 * 修改注意：改本文件后按仓库惯例递增引用页的 ?v= 与 sw.js 的 CACHE_NAME；
 *   新增或改名 DOM id 时要同步模板；本脚本不读取 Firestore（那是 dynamic.js 的事），也不做站长权限判断。
 * ========================================================================== */
(function () {
  "use strict";
  // ---- DOM 引用与状态：脚本在页面末尾执行（或 defer），此时静态 HTML 已解析完；动态文章由 dynamic.js 稍后追加 ----
  // blogList：静态/动态卡片共同的容器；filters：类型按钮组；tagSel：标签下拉；sortBtn：时间排序按钮。
  // BlogTime：来自 blog-time.js，是日期解析/排序/阅读时长的唯一实现；缺失时排序会被跳过，页面仍能正常阅读。
  var list = document.getElementById("blogList");
  var filters = document.querySelector(".blog-filters");
  var tagSel = document.getElementById("blogTagFilter");
  var sortBtn = document.getElementById("blogSort");
  var BlogTime = window.BlogTime;
  var order = "new"; // new = 新→旧（默认）；old = 旧→新

  /**
   * 从地址栏 ?sort= 读取初始排序，让「旧→新」可以分享、刷新后保持。
   * @returns {"old"|"new"} 只有明确等于 old 才是旧→新；缺省或非法值一律 new（新→旧）。
   * 纯读取；用 try/catch 包住，老浏览器缺 URLSearchParams 时退回默认顺序而不是报错白屏。
   */
  function orderFromUrl() {
    try { return new URLSearchParams(location.search).get("sort") === "old" ? "old" : "new"; } catch (e) { return "new"; }
  }
  // 把当前排序状态同步到按钮：文案、箭头、高亮（is-old）、aria-pressed 一起变化
  /**
   * 把当前 order 同步到排序按钮：文案、箭头、高亮类 is-old、aria-pressed 一起改。
   * @returns {void}；副作用：写 #blogSort 的文本与属性（页面没有该按钮时直接返回）。
   * 2026-12-27 无障碍修复（P1-18，WCAG 2.5.3）：不再写 aria-label——按钮的可访问名称就是可见文字
   *   「时间：新 → 旧 ↓」/「时间：旧 → 新 ↑」（旧→新时 aria-pressed=true 且整块高亮），避免名称与可见文字不一致；
   *   补充说明只用 title（鼠标悬停提示，不参与名称计算）。
   */
  function paintSort() {
    if (!sortBtn) return;
    var old = order === "old";
    sortBtn.textContent = old ? "时间：旧 → 新 ↑" : "时间：新 → 旧 ↓";
    sortBtn.classList.toggle("is-old", old);
    sortBtn.setAttribute("aria-pressed", old ? "true" : "false");
    sortBtn.removeAttribute("aria-label");
    sortBtn.title = old ? "当前按发布时间从旧到新，点击切换为从新到旧" : "当前按发布时间从新到旧，点击切换为从旧到新";
  }
  /**
   * 把当前排序写回地址栏：old 时带 ?sort=old，new 时删掉该参数（保持默认地址干净）。
   * @returns {void}；副作用：history.replaceState 改写当前历史条目，不新增记录，点返回不会一步步退回旧排序。
   * 只拼 pathname + search + hash，保留其它查询参数；旧浏览器不支持时静默忽略。
   */
  function writeUrl() {
    try {
      var u = new URL(location.href);
      if (order === "old") u.searchParams.set("sort", "old"); else u.searchParams.delete("sort");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (e) { /* 老浏览器忽略 URL 状态 */ }
  }
  // 排序：基于真实发布时间（含时分；旧 YYYY-MM-DD 按北京时间 00:00）；静态 + 动态卡片一起排。
  // 同一时间固定按 slug 升序，保证来回切换时顺序稳定。
  /**
   * 按真实发布时间重排 #blogList 里的全部 .blog-card（静态 + 动态一起排）。
   * @returns {void}；副作用：逐个 appendChild 移动卡片节点，DOM 顺序改变。
   * 为什么用 appendChild：对已存在的节点它只是移动、不会重建，卡片上的事件监听与站长快捷按钮都能保留。
   * 排序键取自卡片自己的 data-date（原始日期文本）与 data-slug，保证排序依据和卡片显示的是同一份数据。
   */
  function sortCards() {
    if (!list || !BlogTime) return;
    var cards = Array.prototype.slice.call(list.querySelectorAll(".blog-card"));
    // sort 的比较回调：从两张卡片读出 data-date 与 data-slug，交给 BlogTime.comparePosts 决定先后；
    // 不直接把节点文本拿来比，避免格式化后的显示文字影响排序。
    cards.sort(function (a, b) {
      return BlogTime.comparePosts(
        { date: a.getAttribute("data-date"), slug: a.getAttribute("data-slug") || "" },
        { date: b.getAttribute("data-date"), slug: b.getAttribute("data-slug") || "" },
        order
      );
    });
    cards.forEach(function (card) { list.appendChild(card); });
  }
  /**
   * 按「类型按钮 + 标签下拉」过滤卡片：两个条件同时满足才显示，否则加 .blog-filter-hidden（CSS 里 display:none）。
   * @returns {void}；副作用：切换卡片隐藏类、更新 #blogFilterMsg 的 hidden 属性。
   * 类型筛选读当前 .blog-filters button[data-filter].is-active；data-tags 用竖线拼接，拆开后做精确匹配（避免前缀误伤）。
   */
  function applyFilters() {
    if (!list || !filters) return;
    var active = filters.querySelector("button[data-filter].is-active");
    var f = active ? active.getAttribute("data-filter") : "all";
    var tag = tagSel ? tagSel.value : "all";
    var cards = list.querySelectorAll(".blog-card");
    var shown = 0;
    Array.prototype.forEach.call(cards, function (card) {
      var tags = (card.getAttribute("data-tags") || "").split("|");
      // 类型与标签是「且」关系：类型、标签都可以是 all；两关都过才显示这张卡片。
      var show = (f === "all" || card.getAttribute("data-type") === f) && (tag === "all" || tags.indexOf(tag) >= 0);
      card.classList.toggle("blog-filter-hidden", !show);
      if (show) shown++;
    });
    var msg = document.getElementById("blogFilterMsg");
    // 只在「本来有卡片、但全被筛掉」时提示无结果；列表本身为空由 #blogEmpty 负责，避免两个提示同时出现。
    if (msg) msg.hidden = !(cards.length > 0 && shown === 0); // 只有已有文章但被筛完时才提示
  }
  // 动态文章/删除/排序后统一调用：重新排序、套用筛选、维护空状态
  /**
   * 只更新列表本身：先排序、再套筛选、最后维护空状态；不触发淡出淡入，供初始化与公共过渡回调调用。
   * @returns {void}；副作用：改 DOM 顺序、隐藏类与 #blogEmpty 的 hidden；不返回值。
   * 顺序有讲究：先排序把新文章放到正确位置，筛选只切换可见性，不会破坏排序。
   */
  function renderListNow() {
    sortCards();
    applyFilters();
    var empty = document.getElementById("blogEmpty");
    var errBox = document.getElementById("blogLoadError");
    // 2026-12-27：骨架占位（#blogSkeleton）还在时先不要显示“还没有公开的文章”，否则加载中会闪出空状态再被文章顶掉；
    // dynamic.js 拉取结束/失败会移除骨架并再次调用 refreshList，此时才按真实卡片数量决定空状态。
    var loading = !!document.getElementById("blogSkeleton");
    var hasCards = !!(list && list.querySelector(".blog-card"));
    // 2026-12-27 无障碍修复（P2-10）：空态与失败态分开——dynamic.js 请求失败时给 #blogList 设 data-load-error="1"，
    // 这里据此显示「文章列表没加载出来…」（#blogLoadError），空态 #blogEmpty 只在成功但没有文章时显示，两者不会同时出现。
    var failed = !!(list && list.getAttribute("data-load-error") === "1");
    if (empty) empty.hidden = loading || hasCards || failed;
    if (errBox) errBox.hidden = loading || hasCards || !failed;
    var sub = document.getElementById("blogSub");
    // 失败且没有任何静态文章时，页头副标题与下方失败提示保持一致（不写「暂无文章」之类会与失败态矛盾的话）。
    if (sub) sub.textContent = failed && !hasCards ? "文章列表没加载出来，稍后刷新再试试。" : "写代码、记想法，也写一点不想忘的感言。";
  }
  /**
   * 列表统一刷新入口：2026-12-26 起用公共 MMTransition.swap 先让 #blogList 淡出，再按“此刻最新”的类型/标签/排序更新卡片，最后淡入。
   * 为什么不直接在每个事件里分别做动画：筛选按钮、标签下拉、排序按钮、动态加载和删除都汇到 refreshList；
   * 只对同一个 #blogList 调 swap，连续快速点按/下拉变化时公共助手只保留最后一次回调，过期筛选不会回写；动态加载中途也不会把正在淡出的静态/动态卡片清空。
   * @returns {void}；状态/按钮/地址栏已由事件或调用方更新，真正的卡片排序与显示在淡出到最暗时由 renderListNow() 应用。
   * 降级：没有 MMTransition（或较早的页面缓存）时直接调用 renderListNow()，筛选排序照旧；减弱动效/列表不可见时公共 swap 也会同步执行。
   */
  function refreshList() {
    if (!list) { renderListNow(); return; }
    var T = window.MMTransition;
    if (!T || typeof T.swap !== "function") { renderListNow(); return; }
    T.swap(list, renderListNow);
  }
  window.MM_BlogRefresh = refreshList;

  // 只有列表页才同时有卡片容器和筛选按钮组；文章页没有它们，下面这组绑定整段跳过。
  if (list && filters) {
    // 事件委托：类型按钮由构建脚本生成，统一监听按钮组；点到按钮时切换 .is-active（单选互斥）再刷新。
    filters.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-filter]");
      if (!btn) return;
      // 2026-12-27 无障碍修复（P2-10）：选中的类型按钮同步 aria-pressed（true/false），不只靠底色区分。
      Array.prototype.forEach.call(filters.querySelectorAll("button[data-filter]"), function (b) {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      refreshList();
    });
    // 标签下拉变化：直接复用刷新入口，当前排序状态不会丢。
    if (tagSel) tagSel.addEventListener("change", refreshList);
  }
  // 初始化：读地址栏排序 → 画按钮 → 绑定点击 → 首次直接套用（不额外淡出淡入，整页进入由公共 mmPageIn 负责）；动态文章到达后会再调用 MM_BlogRefresh 带动画重排。
  order = orderFromUrl();
  paintSort();
  // 点击排序按钮：new ↔ old 来回切；这里只改 order、按钮状态和地址栏，真正的卡片重排交给 refreshList。
  if (sortBtn) sortBtn.addEventListener("click", function () {
    order = order === "old" ? "new" : "old";
    paintSort();
    writeUrl();
    refreshList();
  });
  renderListNow();

  // ---- 阅读进度条（仅文章页有 #blogProgress；列表页没有，整段跳过）----
  // 进度 = 已滚动距离 / (文档总高 - 视口高)，夹在 0%–100%；文档不可滚动时（h <= 0）固定 0%，避免除以 0 得到 NaN。
  // scroll 事件用 passive（只读滚动位置，不阻止滚动，浏览器可优化）；resize 时也重算（窗口变矮会改变可滚动高度），首次立即算一遍。
  var bar = document.getElementById("blogProgress");
  if (bar) {
    var update = function () {
      var h = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (h > 0 ? Math.min(100, Math.max(0, scrollY / h * 100)) : 0) + "%";
    };
    addEventListener("scroll", update, { passive: true }); addEventListener("resize", update); update();
  }
  // ---- 复制当前文章链接（#copyLink；列表页没有这个按钮）----
  // navigator.clipboard 只在安全上下文（HTTPS 或本机 localhost）才有；没有时也调用 done，至少给按钮一个反馈。
  // 按钮文字 1600ms 后恢复：让人看清「已复制」，又不会一直停在成功状态。
  var copy = document.getElementById("copyLink");
  if (copy) copy.addEventListener("click", function () {
    var done = function () { copy.textContent = "已复制"; setTimeout(function () { copy.textContent = "复制链接"; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(done, done); else done();
  });
  // ---- 回到顶部按钮（#blogTop）：平滑滚回页面顶端；是否减弱动效由浏览器按系统设置处理 ----
  var top = document.getElementById("blogTop");
  if (top) top.addEventListener("click", function () { scrollTo({ top: 0, behavior: "smooth" }); });
  // ---- 目录点击（.blog-toc 内 href 以 # 开头的链接）----
  // 事件委托拦截默认跳转，改用 scrollIntoView 平滑滚动并让标题贴到顶部；找不到目标元素时不拦截。
  var toc = document.querySelector(".blog-toc"); if (toc) toc.addEventListener("click", function (e) { var a = e.target.closest("a[href^='#']"); if (!a) return; e.preventDefault(); var t = document.getElementById(a.getAttribute("href").slice(1)); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
  // 代码块复制按钮（动态创建，避免复制脚本自身进 HTML）
  // 为每段渲染出的代码块动态加一个「复制代码」按钮：按钮不写进 HTML 源，避免文章正文里混入按钮文字。
  // 点击时只读取该代码块内 code 元素的 textContent（不取语言标签）；同样 1600ms 后恢复文字，剪贴板 API 缺失也会反馈。
  Array.prototype.forEach.call(document.querySelectorAll(".blog-content .code-block"), function (pre) {
    var btn = document.createElement("button"); btn.type = "button"; btn.className = "blog-code-copy"; btn.textContent = "复制代码"; btn.setAttribute("aria-label", "复制这段代码");
    btn.addEventListener("click", function () {
      var code = pre.querySelector("code"); var text = code ? code.textContent : "";
      var done = function () { btn.textContent = "已复制"; setTimeout(function () { btn.textContent = "复制代码"; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done); else done();
    });
    pre.appendChild(btn);
  });
  // 目录当前章节高亮（仅视觉辅助）
  // IntersectionObserver（浏览器提供的「元素进入视口」观察器）：只把视口上部的一条窄带当作命中区，
  // 标题进入这条带时才把对应目录项标成 is-current。负的 rootMargin 用来向内收窄根区域：-20% 上边留白、-70% 下边留白。
  // 不支持该 API 时只少了目录高亮，不影响阅读；只观察确实有对应元素的目录链接。
  var links = Array.prototype.slice.call(document.querySelectorAll(".blog-toc a[href^='#']"));
  if (links.length && "IntersectionObserver" in window) {
    // 观察回调：entries 是本轮进入/离开视口的标题元素；只处理 isIntersecting 的标题，逐个目录链接比较 href 与 #id 更新高亮。
    var io = new IntersectionObserver(function (entries) { entries.forEach(function (en) { if (en.isIntersecting) { links.forEach(function (a) { a.classList.toggle("is-current", a.getAttribute("href") === "#" + en.target.id); }); } }); }, { rootMargin: "-20% 0px -70% 0px" });
    links.forEach(function (a) { var id = a.getAttribute("href").slice(1); var el = document.getElementById(id); if (el) io.observe(el); });
  }
})();
