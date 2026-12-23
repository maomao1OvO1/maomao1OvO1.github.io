/* 博客前端交互：类型筛选、阅读进度、复制链接、回到顶部、TOC 平滑滚动（无外部依赖） */
(function () {
  "use strict";
  var list = document.getElementById("blogList");
  var filters = document.querySelector(".blog-filters");
  if (list && filters) {
    filters.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-filter]");
      if (!btn) return;
      var f = btn.getAttribute("data-filter");
      Array.prototype.forEach.call(filters.querySelectorAll("button"), function (b) { b.classList.toggle("is-active", b === btn); });
      applyFilters();
    });
    var tagSel = document.getElementById("blogTagFilter");
    function applyFilters() {
      var active = filters.querySelector("button.is-active");
      var f = active ? active.getAttribute("data-filter") : "all";
      var tag = tagSel ? tagSel.value : "all";
      var shown = 0;
      Array.prototype.forEach.call(list.querySelectorAll(".blog-card"), function (card) {
        var tags = (card.getAttribute("data-tags") || "").split("|");
        var show = (f === "all" || card.getAttribute("data-type") === f) && (tag === "all" || tags.indexOf(tag) >= 0);
        card.classList.toggle("blog-filter-hidden", !show); if (show) shown++;
      });
      var msg = document.getElementById("blogFilterMsg"); if (msg) msg.hidden = shown > 0;
    }
    if (tagSel) tagSel.addEventListener("change", applyFilters);
  }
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
