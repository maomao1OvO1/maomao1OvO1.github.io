/* ============================================================================
   文件：js/score-feedback.js —— 全站统一「成绩上报」提示面板（2026-12-27 新增）
   ----------------------------------------------------------------------------
   用途：所有小游戏上报成绩（games/report.js 的 reportScore）时，用同一套 UI 提示当前状态：
   未登录/游客、正在上传、网络重试中、已上榜/已上传、已保存在本机待重试、被服务器拒绝。
   加载方式：由 games/report.js 动态加载（样式在 js/score-feedback.css）；游戏页不需要自己引入，
   未改动的 fish.html、snake.html 也会自动生效。

   对外接口（window.MMScoreFeedback）：
     · show(state)：更新并显示唯一的提示面板（同一时刻只有一个，不会叠层；同一局的状态变化复用同一面板）。
       state = { kind, title, text, actions?, autoHideMs? }
         kind       "info" | "success" | "guest" | "warn" | "error"，决定状态点颜色；
         title      标题（纯文本，写入 textContent）；
         text       说明（纯文本，写入 textContent）；
         actions    可选按钮数组 [{ label, kind:"primary"|"ghost", href?, onClick?, newTab? }]；
         autoHideMs 可选自动收起毫秒数（hover/focus 时暂停，成功类提示才自动收起）。
     · hide()：立即收起；下次 show 会重新弹出。
     · isVisible() / getCurrent()：供无障碍检查与测试读取当前状态。
   安全与边界：这里只负责界面，不判断登录身份、不改队列、不发网络请求。动态文字一律用 textContent 写入；
   innerHTML 只用于本文件内的固定结构模板。按钮点击后由调用方（report.js）执行重试或跳转。
   面板本身：role=status、aria-live=polite、aria-atomic=true、可关闭（×按钮 aria-label="关闭成绩提示"）；
   不加全屏遮罩，固定底部不拦截游戏区域点击；高度自适应，不依赖外部字体/图片/第三方库。
   修改注意：改本文件或样式后按项目流程更新 report.js 里的 SCORE_FEEDBACK_VERSION 与引用页/ sw.js 缓存版本。
   ========================================================================== */
(function () {
  "use strict";
  var HOST_ID = "mmScoreFeedback";
  var current = null;       // 最近一次 show 的状态（用于 hover 暂停后恢复计时与测试读取）
  var signature = "";       // 当前面板展示内容的签名；内容完全相同再次 show 时直接忽略，避免重复弹出/重复播报
  var hideTimer = 0;        // 自动收起定时器
  var host = null;          // 面板根元素（懒创建，延迟到首次 show）

  /** 创建一次提示面板骨架（固定结构，innerHTML 不含任何动态内容）。首次调用时追加到 body。 */
  function buildHost() {
    if (host || typeof document === "undefined") return host;
    host = document.createElement("aside");
    host.id = HOST_ID;
    host.className = "mm-score-fb";
    host.hidden = true;
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    host.setAttribute("aria-atomic", "true");
    host.setAttribute("aria-label", "成绩上报状态");
    host.innerHTML =
      '<span class="mm-score-fb__dot" aria-hidden="true"></span>' +
      '<div class="mm-score-fb__body">' +
        '<p class="mm-score-fb__title"></p>' +
        '<p class="mm-score-fb__text"></p>' +
        '<div class="mm-score-fb__actions"></div>' +
      '</div>' +
      '<button type="button" class="mm-score-fb__close" aria-label="关闭成绩提示" title="关闭提示">×</button>';
    var closeBtn = host.querySelector(".mm-score-fb__close");
    closeBtn.addEventListener("click", function () { hide(); });
    // hover / focus 时暂停自动收起，离开后若仍有 autoHideMs 则重新计时；避免用户正要读或点“看榜单”时面板突然消失。
    host.addEventListener("mouseenter", function () { clearHideTimer(); });
    host.addEventListener("mouseleave", function () { scheduleHide(); });
    host.addEventListener("focusin", function () { clearHideTimer(); });
    host.addEventListener("focusout", function () { scheduleHide(); });
    if (document.body) document.body.appendChild(host);
    else document.addEventListener("DOMContentLoaded", function () { if (host && !host.parentNode) document.body.appendChild(host); });
    return host;
  }

  /** 清掉自动收起的定时器（不隐藏面板）。 */
  function clearHideTimer() { if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; } }

  /** 若当前状态带 autoHideMs，则重新安排自动收起；鼠标悬停或焦点在面板内时不安排。 */
  function scheduleHide() {
    clearHideTimer();
    if (!current || !current.autoHideMs || !host || host.hidden) return;
    if (host.matches && host.matches(":hover")) return;
    if (host.contains && host.contains(document.activeElement)) return;
    hideTimer = setTimeout(function () { hideTimer = 0; hide(); }, current.autoHideMs);
  }

  /**
   * 显示/更新统一的成绩提示面板。
   * @param {object} state 见文件头说明；缺少 title/text 时用安全的中性文案兜底。
   * @returns {void}
   */
  function show(state) {
    if (!state || typeof state !== "object") return;
    var kind = ["info", "success", "guest", "warn", "error"].indexOf(state.kind) >= 0 ? state.kind : "info";
    var title = state.title == null ? "" : String(state.title);
    var text = state.text == null ? "" : String(state.text);
    var actions = Array.isArray(state.actions) ? state.actions : [];
    var autoHideMs = Number(state.autoHideMs) > 0 ? Math.min(Number(state.autoHideMs), 30000) : 0;
    var sig = kind + "\u0001" + title + "\u0001" + text + "\u0001" + actions.map(function (a) { return String((a && (a.label || "")) + "|" + (a && a.href || "")); }).join("\u0002");
    var root = buildHost();
    if (!root) return;
    current = { kind: kind, title: title, text: text, autoHideMs: autoHideMs };
    // 相同内容且面板仍可见：不重复更新（避免每局多次调用造成重复播报/重播动画）。
    if (sig === signature && !root.hidden) return;
    signature = sig;
    var wasHidden = root.hidden;
    root.hidden = false;
    root.setAttribute("data-kind", kind);
    root.querySelector(".mm-score-fb__title").textContent = title;
    root.querySelector(".mm-score-fb__text").textContent = text;
    var box = root.querySelector(".mm-score-fb__actions");
    box.textContent = "";
    actions.forEach(function (a) {
      if (!a || !a.label) return;
      var el;
      if (a.href) {
        el = document.createElement("a");
        el.href = a.href;
        if (a.newTab) { el.target = "_blank"; el.rel = "noopener"; }
      } else {
        el = document.createElement("button");
        el.type = "button";
      }
      el.className = "mm-score-fb__btn" + (a.kind === "primary" ? " mm-score-fb__btn--primary" : "");
      el.textContent = String(a.label);
      if (typeof a.onClick === "function") {
        el.addEventListener("click", function (ev) {
          try { a.onClick(ev); } catch (e) { if (!a.href) { ev.preventDefault(); } }
        });
      }
      box.appendChild(el);
    });
    box.hidden = actions.length === 0;
    // 从隐藏到显示：先移除 is-visible 强制一次布局，再加回来触发滑入/淡入；状态文字更新时不重播动画。
    if (wasHidden) {
      root.classList.remove("is-visible");
      void root.offsetWidth;
      root.classList.add("is-visible");
    }
    scheduleHide();
  }

  /** 收起面板（可由关闭按钮、自动收起定时器或测试调用）；不会清除 current，以便测试读取最近状态。 */
  function hide() {
    clearHideTimer();
    if (!host) return;
    host.classList.remove("is-visible");
    host.hidden = true;
  }

  window.MMScoreFeedback = {
    version: "1",
    show: show,
    hide: hide,
    isVisible: function () { return !!(host && !host.hidden); },
    getCurrent: function () { return current; }
  };
})();
