/*
 * games/game-template.js —— 统一游戏页面模板小助手（2026-12-29 第十一轮）
 * 只做元数据补齐，不搬动/不创建游戏 DOM，不碰玩法/事件：
 *   1) 给 body 补 gt-page 类（HTML 已写也可）；
 *   2) 若页首 .gt-mode 为空，从 games/game-registry.js 的 modes 生成（本地多人 · AI · 联机）；
 *   3) 若 .gt-crumb 当前名称为空，填注册表显示名；
 *   4) .gt-icon 缺 src 时用注册表图标；图标失败时隐藏（不破布局）。
 * 页面自己的规则/联机/按钮/棋盘仍由各页脚本按原 DOM id 管理；本文件不读写游戏状态。
 */
(function () {
  "use strict";
  function enhance() {
    var body = document.body;
    if (!body) return;
    if (!/\bgt-page\b/.test(body.className)) body.classList.add("gt-page");
    var id = body.getAttribute("data-game-id");
    var reg = (typeof window !== "undefined" && window.MMGameRegistry) || null;
    var game = (id && reg && typeof reg.get === "function") ? reg.get(id) : null;
    var modeEl = document.querySelector(".gt-mode");
    if (modeEl && !modeEl.textContent.trim() && game && typeof reg.modesText === "function") {
      modeEl.textContent = reg.modesText(game);
    }
    var crumb = document.querySelector(".gt-crumb [data-gt-current]");
    if (crumb && !crumb.textContent.trim() && game) crumb.textContent = game.name;
    var icon = document.querySelector(".gt-title .gt-icon");
    if (icon && game) {
      if (!icon.getAttribute("src")) icon.setAttribute("src", game.icon);
      if (!icon.getAttribute("data-gt-icon-fallback")) {
        icon.setAttribute("data-gt-icon-fallback", "1");
        icon.addEventListener("error", function () { icon.hidden = true; }, { once: true });
      }
    }
    var mode = document.querySelector(".gt-mode");
    if (mode && !mode.hasAttribute("aria-label")) {
      mode.setAttribute("aria-label", "本页支持：" + mode.textContent.trim());
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", enhance, { once: true });
  else enhance();
  window.MMGameTemplate = { enhance: enhance };
})();
