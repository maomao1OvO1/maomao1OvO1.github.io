/* 博客前端交互：类型/标签筛选、按时间排序（新→旧 ↔ 旧→新）、阅读进度、复制链接/代码、TOC 高亮、回到顶部
   依赖：blog/blog-time.js（window.BlogTime，统一解析日期、阅读时长）；无外部依赖。 */
(function () {
  "use strict";
  var list = document.getElementById("blogList");
  var filters = document.querySelector(".blog-filters");
  var tagSel = document.getElementById("blogTagFilter");
  var sortBtn = document.getElementById("blogSort");
  var BlogTime = window.BlogTime;
  var order = "new"; // new = 新→旧（默认）；old = 旧→新

  function orderFromUrl() {
    try { return new URLSearchParams(location.search).get("sort") === "old" ? "old" : "new"; } catch (e) { return "new"; }
  }
  // 把当前排序状态同步到按钮：文字、箭头、高亮（is-old）、aria-pressed、aria-label 全部变化
  function paintSort() {
    if (!sortBtn) return;
    var old = order === "old";
    sortBtn.textContent = old ? "时间：旧 → 新 ↑" : "时间：新 → 旧 ↓";
    sortBtn.classList.toggle("is-old", old);
    sortBtn.setAttribute("aria-pressed", old ? "true" : "false");
    sortBtn.setAttribute("aria-label", old
      ? "当前按发布时间从旧到新，点击切换为从新到旧"
      : "当前按发布时间从新到旧，点击切换为从旧到新");
    sortBtn.title = "切换时间排序";
  }
  function writeUrl() {
    try {
      var u = new URL(location.href);
      if (order === "old") u.searchParams.set("sort", "old"); else u.searchParams.delete("sort");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (e) { /* 老浏览器忽略 URL 状态 */ }
  }
  // 排序：基于真实发布时间（含时分；旧 YYYY-MM-DD 按北京时间 00:00）；静态 + 动态卡片一起排。
  // 同一时间固定按 slug 升序，保证来回切换时顺序稳定。
  function sortCards() {
    if (!list || !BlogTime) return;
    var cards = Array.prototype.slice.call(list.querySelectorAll(".blog-card"));
    cards.sort(function (a, b) {
      return BlogTime.comparePosts(
        { date: a.getAttribute("data-date"), slug: a.getAttribute("data-slug") || "" },
        { date: b.getAttribute("data-date"), slug: b.getAttribute("data-slug") || "" },
        order
      );
    });
    cards.forEach(function (card) { list.appendChild(card); });
  }
  function applyFilters() {
    if (!list || !filters) return;
    var active = filters.querySelector("button[data-filter].is-active");
    var f = active ? active.getAttribute("data-filter") : "all";
    var tag = tagSel ? tagSel.value : "all";
    var cards = list.querySelectorAll(".blog-card");
    var shown = 0;
    Array.prototype.forEach.call(cards, function (card) {
      var tags = (card.getAttribute("data-tags") || "").split("|");
      var show = (f === "all" || card.getAttribute("data-type") === f) && (tag === "all" || tags.indexOf(tag) >= 0);
      card.classList.toggle("blog-filter-hidden", !show);
      if (show) shown++;
    });
    var msg = document.getElementById("blogFilterMsg");
    if (msg) msg.hidden = !(cards.length > 0 && shown === 0); // 只有已有文章但被筛完时才提示
  }
  // 动态文章/删除/排序后统一调用：重新排序、套用筛选、维护空状态
  function refreshList() {
    sortCards();
    applyFilters();
    var empty = document.getElementById("blogEmpty");
    if (empty) empty.hidden = !!(list && list.querySelector(".blog-card"));
  }
  window.MM_BlogRefresh = refreshList;

  if (list && filters) {
    filters.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-filter]");
      if (!btn) return;
      Array.prototype.forEach.call(filters.querySelectorAll("button[data-filter]"), function (b) { b.classList.toggle("is-active", b === btn); });
      refreshList();
    });
    if (tagSel) tagSel.addEventListener("change", refreshList);
  }
  order = orderFromUrl();
  paintSort();
  if (sortBtn) sortBtn.addEventListener("click", function () {
    order = order === "old" ? "new" : "old";
    paintSort();
    writeUrl();
    refreshList();
  });
  refreshList();

  var bar = document.getElementById("blogProgress");
  if (bar) {
    var update = function () {
      var h = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (h > 0 ? Math.min(100, Math.max(0, scrollY / h * 100)) : 0) + "%";
    };
    addEventListener("scroll", update, { passive: true }); addEventListener("resize", update); update();
  }
  var copy = document.getElementById("copyLink");
  if (copy) copy.addEventListener("click", function () {
    var done = function () { copy.textContent = "已复制"; setTimeout(function () { copy.textContent = "复制链接"; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(done, done); else done();
  });
  var top = document.getElementById("blogTop");
  if (top) top.addEventListener("click", function () { scrollTo({ top: 0, behavior: "smooth" }); });
  var toc = document.querySelector(".blog-toc"); if (toc) toc.addEventListener("click", function (e) { var a = e.target.closest("a[href^='#']"); if (!a) return; e.preventDefault(); var t = document.getElementById(a.getAttribute("href").slice(1)); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); });
  // 代码块复制按钮（动态创建，避免复制脚本自身进 HTML）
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
  var links = Array.prototype.slice.call(document.querySelectorAll(".blog-toc a[href^='#']"));
  if (links.length && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) { entries.forEach(function (en) { if (en.isIntersecting) { links.forEach(function (a) { a.classList.toggle("is-current", a.getAttribute("href") === "#" + en.target.id); }); } }); }, { rootMargin: "-20% 0px -70% 0px" });
    links.forEach(function (a) { var id = a.getAttribute("href").slice(1); var el = document.getElementById(id); if (el) io.observe(el); });
  }
})();
