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
      var shown = 0;
      Array.prototype.forEach.call(list.querySelectorAll(".blog-card"), function (card) {
        var show = f === "all" || card.getAttribute("data-type") === f;
        card.classList.toggle("blog-filter-hidden", !show); if (show) shown++;
      });
      var msg = document.getElementById("blogFilterMsg"); if (msg) msg.hidden = shown > 0;
    });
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
})();
