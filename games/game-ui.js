/* ============================================================================
   games/game-ui.js —— 2026-12-29 第二阶段：小游戏共享外壳增强
   1) 给 body 加 mmg-page（game-layout.css 的统一样式/弹窗样式作用域）
   2) 给已知顶部操作容器加 mmg-actions（统一按钮高度/排列）
   3) 给缺少可见关闭 X 的旧结算面板（鱼/蛇）和飞行棋规则弹窗注入/转换
      44×44 内联 SVG ×；保留原有按钮事件/DOM id/无障碍，不改任何规则逻辑。
   4) 2026-12-29 第五轮：原生 dialog 点遮罩关闭；鱼/蛇结算面板点遮罩关闭；
      Esc 关闭蛇结算（复用 X），鱼保留已有 Esc 处理；不改页面状态逻辑。
   脚本加载时不发请求、不改游戏状态；DOM 就绪后只做样式/关闭控件增强。
   ========================================================================== */
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__MMG_UI_LOADED__) return;
  window.__MMG_UI_LOADED__ = true;
  var SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
  function mkClose(label, onClick) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "mmg-close";
    b.setAttribute("aria-label", label || "关闭弹窗");
    b.innerHTML = SVG;
    b.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      try { onClick(); } catch (e) {}
    });
    return b;
  }
  function enhance() {
    try { document.body.classList.add("mmg-page"); } catch (e) {}
    // 顶部操作容器：新 4 款 + 已有页面已知类；只加类，不移动 DOM，避免破坏页面脚本的容器查询/禁用逻辑
    var containers = [
      ".mm-hero-actions", ".mp-top-actions", ".ap-top-actions", ".ap-hero-actions",
      ".jq-hero-actions", ".jq-online-slot", ".xq-hero-actions", ".xq-controls", ".ttt-controls",
      ".gk-mode-row", ".gk-controls", ".mode-buttons", ".chess-controls", ".top-actions",
      ".game-actions", ".toolbar", ".fish-actions", ".typing-actions", ".guess-actions"
    ];
    containers.forEach(function (sel) {
      try {
        Array.prototype.forEach.call(document.querySelectorAll(sel), function (el) {
          // 第十一轮：统一模板（gt-actions/gt-controls）自带居中/间距，不再叠加强制 flex-end 的旧 .mmg-actions。
          if (el.closest && el.closest(".gt-actions, .gt-controls")) return;
          el.classList.add("mmg-actions");
        });
      } catch (e) {}
    });
    // 飞行棋规则：原“关闭”文字按钮改成右上角 44px SVG ×（保留 id/事件/焦点；底部“知道了”仍是主按钮）
    try {
      var apClose = document.getElementById("rulesCloseBtn");
      if (apClose) {
        apClose.classList.add("mmg-close");
        apClose.innerHTML = SVG;
        apClose.setAttribute("aria-label", "关闭规则弹窗");
        apClose.setAttribute("title", "关闭");
      }
    } catch (e) {}
    // 大鱼吃小鱼结算面板：固定遮罩 + 共享卡片 + 顶部 X（点击原有 #fishCloseBtn，保留原逻辑）
    try {
      var fish = document.getElementById("fishOverlay");
      if (fish) {
        fish.classList.add("mmg-modal");
        var fCard = fish.querySelector(".fish-dialog-card");
        if (fCard && !fCard.querySelector(".mmg-close")) {
          fCard.appendChild(mkClose("关闭结算面板", function () {
            var b = document.getElementById("fishCloseBtn");
            if (b) b.click();
            else fish.classList.remove("show");
          }));
        }
      }
    } catch (e) {}
    // 贪吃蛇结算面板：共享固定遮罩 + 顶部 X（关闭等价于再来一局，避免停在已结束画面）
    try {
      var panel = document.getElementById("resultPanel");
      if (panel) {
        panel.classList.add("mmg-modal");
        // 2026-12-29 第十轮：共享样式已把它变成全屏固定遮罩（mmg-modal），语义与视觉对齐；
        // 仅对原本声明了模态语义的面板（aria-modal 属性或 role=dialog/alertdialog）改单为 true。
        // 其它页面（如飞行棋 #resultPanel 是普通区域，没有 role=dialog）不能加 aria-modal，
        // 否则 aria-allowed-attr 违规（axe critical）。
        if (panel.hasAttribute("aria-modal") || /^(dialog|alertdialog)$/.test(panel.getAttribute("role") || "")) {
          panel.setAttribute("aria-modal", "true");
        }
        var rCard = panel.querySelector(".result-card");
        if (rCard && !rCard.querySelector(".mmg-close")) {
          rCard.appendChild(mkClose("关闭结算并再来一局", function () {
            var b = rCard.querySelector(".restart");
            if (b) b.click();
          }));
        }
      }
    } catch (e) {}
    // 原生 dialog：统一加 mmg-dialog 标记，并确保已有 close 按钮可见/带 mmg-close 语义样式（不注入第二个）
    try {
      Array.prototype.forEach.call(document.querySelectorAll("dialog"), function (d) {
        d.classList.add("mmg-dialog");
        var closeBtn = d.querySelector("[data-close-dialog], [data-close-rules], .mp-dialog-close, .jq-dialog-close, .xq-dialog__close");
        if (closeBtn) closeBtn.classList.add("mmg-close-inline");
      });
    } catch (e) {}
    // 2026-12-29 第五轮：所有原生 dialog 支持点遮罩关闭（优先走页面自己的关闭按钮，保留其清理/焦点逻辑；Esc 由浏览器默认触发）。
    try {
      document.addEventListener("click", function (ev) {
        var d = ev.target;
        if (!d || d.tagName !== "DIALOG" || !d.open) return;
        var closer = d.querySelector("[data-close-dialog], [data-close-rules], .mp-dialog-close, .jq-dialog-close, .xq-dialog__close, .mmg-close");
        if (closer && !closer.disabled) { try { closer.click(); return; } catch (e) {} }
        if (typeof d.close === "function") { try { d.close(); } catch (e) {} }
      });
    } catch (e) {}
    // 2026-12-29 第五轮：自定义结算遮罩也支持点遮罩/Esc 关闭（复用已注入的 X，保留原有“关闭=再来一局/关闭结算”逻辑）。
    try {
      var rp = document.getElementById("resultPanel");
      if (rp && !rp.__mmgBackdropBound) {
        rp.__mmgBackdropBound = true;
        var closeRp = function () { var x = rp.querySelector(".mmg-close"); if (x && !x.disabled) { try { x.click(); } catch (e) {} } };
        rp.addEventListener("click", function (ev) { if (ev.target === rp) closeRp(); });
        document.addEventListener("keydown", function (ev) {
          if (ev.key !== "Escape" || rp.hidden) return;
          var x = rp.querySelector(".mmg-close");
          if (x && document.activeElement && rp.contains(document.activeElement)) { ev.preventDefault(); closeRp(); }
        });
      }
    } catch (e) {}
    try {
      var fo = document.getElementById("fishOverlay");
      if (fo && !fo.__mmgBackdropBound) {
        fo.__mmgBackdropBound = true;
        fo.addEventListener("click", function (ev) {
          if (ev.target !== fo) return;
          var b = document.getElementById("fishCloseBtn");
          if (b && !b.disabled) { try { b.click(); } catch (e) {} }
        });
      }
    } catch (e) {}
    // 2026-12-29 第十轮：鱼/蛇结算面板已统一为固定遮罩模态（mmg-modal），补上 Tab 焦点圈定；
    // 打开时页面脚本会把焦点移入面板，这里只在面板可见时把 Tab 循环限制在面板内，不改变任何按钮逻辑。
    try {
      document.addEventListener("keydown", function (ev) {
        if (ev.key !== "Tab") return;
        var modal = null;
        var rpEl = document.getElementById("resultPanel");
        if (rpEl && !rpEl.hidden && rpEl.classList.contains("mmg-modal")) modal = rpEl;
        var foEl = document.getElementById("fishOverlay");
        if (foEl && !foEl.hidden && foEl.classList.contains("show")) modal = foEl;
        if (!modal) return;
        var list = Array.prototype.filter.call(
          modal.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'),
          function (n) { return n.offsetParent !== null && getComputedStyle(n).visibility !== "hidden"; }
        );
        if (!list.length) return;
        var first = list[0], last = list[list.length - 1], active = document.activeElement;
        if (!modal.contains(active)) { ev.preventDefault(); (ev.shiftKey ? last : first).focus(); return; }
        if (ev.shiftKey && active === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && active === last) { ev.preventDefault(); first.focus(); }
      });
    } catch (e) {}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", enhance, { once: true });
  else enhance();
})();
