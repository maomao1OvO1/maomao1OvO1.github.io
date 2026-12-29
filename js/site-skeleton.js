/* ============================================================================
 * js/site-skeleton.js —— 全站共享骨架屏控制器（第十一轮，2026-12-29）
 *
 * 【用途】给任何数据容器提供“延迟显示、形状匹配、可超时、可重试、不叠加”的骨架占位：
 *   MMSkeleton.show(el, { kind, rows, delay, timeout, onTimeout, onRetry, message })
 *   MMSkeleton.hide(el)              —— 真实内容/空态已渲染，清掉骨架与 aria-busy
 *   MMSkeleton.error(el, { message, onRetry, retryLabel, retryHref })
 *   MMSkeleton.isActive(el)         —— 当前是否仍由骨架/错误态占用（测试与调试用）
 *   MMSkeleton.page(selector, opts) —— 按 CSS 选择器批量 show（可选）
 *
 * 【关键行为】
 *   · delay 默认 120ms（100–150ms 防闪）：先追加待揭晓节点（CSS 隐藏），到点才显示；期间 hide 就整个移除，
 *     快速加载不会闪一下骨架。
 *   · timeout 默认 9000ms（8–10s，符合本轮要求）：到点仍未 hide 就移除骨架、显示带“重试”的错误态；
 *     传入 timeout:false 交给页面自己的请求超时（例如排行榜保留 12s/15s 语义）。
 *   · 重复调用 show 会先清掉旧骨架/旧定时器再新建，不会叠加；18 个骨架容器也不用复制真实 DOM id。
 *   · 纯装饰：骨架根节点和子节点都 aria-hidden="true"、pointer-events:none；容器只加 aria-busy，
 *     不移动焦点、不拦截容器内按钮；真实内容由页面原逻辑写入。
 *   · 不引用第三方库、不加载图片，全部 DOM 由原生 API 创建；未加载时页面可先显示 HTML 里的静态骨架。
 *
 * 【被谁加载】games/ranking.html、blog/index.html、index.html 等在页面脚本之前同步引入；games.html 只用于
 *   大厅筛选骨架的收尾。13 游戏页由模板统一接入（online-client.js 自带联机骨架，不强依赖本文件）。
 * 【修改注意】本文件不写业务数据、不发请求；改 kind/rows 时同步 site-skeleton.css 与 round11-skeleton.test.cjs。
 *   不要用 innerHTML 拼 options 里的文本（message 用 textContent），避免把调用方的错误文本当 HTML。
 * ========================================================================== */
(function () {
  "use strict";
  if (window.MMSkeleton && window.MMSkeleton.__mmSkeletonLoaded) return;

  var DEFAULT_DELAY = 120;
  var DEFAULT_TIMEOUT = 9000;
  var KINDS = {
    rows: { rows: 4 },
    online: { rows: 8 },
    rank: { rows: 3, inner: 3 },
    cards: { rows: 3, inner: 3 },
    articles: { rows: 3 },
    seats: { rows: 4 },
    chips: { rows: 5 },
    toolbar: { rows: 1 },
    buttons: { rows: 2 },
    board: { rows: 1 },
    text: { rows: 3 }
  };
  var hasWeakMap = typeof WeakMap === "function";
  var states = hasWeakMap ? new WeakMap() : null;
  var UID = 0;

  function getState(el) {
    var st;
    if (states) {
      st = states.get(el);
      if (!st) { st = makeState(); states.set(el, st); }
      return st;
    }
    st = el.__mmSkelState;
    if (!st) { st = el.__mmSkelState = makeState(); }
    return st;
  }
  function makeState() { return { wrapper: null, errorEl: null, delayTimer: 0, timeoutTimer: 0, opts: null }; }
  function clearTimers(st) {
    if (st.delayTimer) { clearTimeout(st.delayTimer); st.delayTimer = 0; }
    if (st.timeoutTimer) { clearTimeout(st.timeoutTimer); st.timeoutTimer = 0; }
  }
  function resolve(el) {
    if (!el) return null;
    if (typeof el === "string") { try { return document.querySelector(el); } catch (e) { return null; } }
    return el.nodeType === 1 ? el : null;
  }
  function setBusy(el, on) {
    if (!el || !el.setAttribute) return;
    if (on) el.setAttribute("aria-busy", "true");
    else el.setAttribute("aria-busy", "false");
  }
  function el(tag, cls) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    n.setAttribute("aria-hidden", "true");
    return n;
  }
  function line(cls) { return el("span", "mm-skel-line" + (cls ? " " + cls : "")); }
  function removeNode(n) { if (n && n.parentNode) n.parentNode.removeChild(n); }

  /** 构建指定形状的纯装饰骨架节点；kind 未知时退回文字行。所有文本/属性都是常量，不接收调用方 HTML。 */
  function build(kind, rows, inner) {
    var count = typeof rows === "number" && rows > 0 ? Math.min(Math.floor(rows), 30) : (KINDS[kind] ? KINDS[kind].rows : 3);
    var innerCount = typeof inner === "number" && inner > 0 ? Math.min(Math.floor(inner), 8) : (KINDS[kind] && KINDS[kind].inner ? KINDS[kind].inner : 3);
    var wrap = el("div", "mm-skel mm-skel--" + kind);
    wrap.setAttribute("data-mm-skel", kind);
    var i, j, n, row, main, head;
    if (kind === "rows" || kind === "online" || kind === "seats") {
      for (i = 0; i < count; i++) {
        if (kind === "seats") {
          row = el("div", "mm-skel-seat");
          row.appendChild(el("span", "mm-skel-avatar"));
          main = el("span", "mm-skel-seat-main");
          main.appendChild(line("mm-skel-line--name"));
          main.appendChild(line("mm-skel-line--sub"));
          row.appendChild(main);
          wrap.appendChild(row);
        } else {
          row = el("div", "mm-skel-row");
          row.appendChild(el("span", "mm-skel-dot"));
          main = el("span", "mm-skel-row-main");
          main.appendChild(line("mm-skel-line--name"));
          main.appendChild(line("mm-skel-line--sub"));
          row.appendChild(main);
          row.appendChild(el("span", "mm-skel-value"));
          wrap.appendChild(row);
        }
      }
      return wrap;
    }
    if (kind === "rank" || kind === "cards") {
      for (i = 0; i < count; i++) {
        n = el("div", "mm-skel-card");
        head = el("div", "mm-skel-card-head");
        head.appendChild(line("mm-skel-line--title"));
        head.appendChild(el("span", "mm-skel-chip"));
        n.appendChild(head);
        for (j = 0; j < innerCount; j++) {
          row = el("div", "mm-skel-card-row");
          row.appendChild(el("span", "mm-skel-dot"));
          row.appendChild(line("mm-skel-line--name"));
          row.appendChild(line("mm-skel-line--score"));
          n.appendChild(row);
        }
        wrap.appendChild(n);
      }
      return wrap;
    }
    if (kind === "articles") {
      for (i = 0; i < count; i++) {
        n = el("div", "mm-skel-article");
        n.appendChild(line("mm-skel-line--meta"));
        n.appendChild(line("mm-skel-line--title"));
        n.appendChild(line(""));
        n.appendChild(line("mm-skel-line--short"));
        wrap.appendChild(n);
      }
      return wrap;
    }
    if (kind === "chips") {
      for (i = 0; i < count; i++) wrap.appendChild(el("span", "mm-skel-chip"));
      return wrap;
    }
    if (kind === "toolbar") {
      wrap.appendChild(line(""));
      wrap.appendChild(el("span", "mm-skel-btn"));
      return wrap;
    }
    if (kind === "buttons") {
      for (i = 0; i < count; i++) wrap.appendChild(el("span", "mm-skel-btn"));
      return wrap;
    }
    if (kind === "board") {
      wrap.appendChild(el("div", "mm-skel-board"));
      row = el("div", "mm-skel-row");
      row.appendChild(el("span", "mm-skel-dot"));
      main = el("span", "mm-skel-row-main");
      main.appendChild(line("mm-skel-line--name"));
      main.appendChild(line("mm-skel-line--sub"));
      row.appendChild(main);
      wrap.appendChild(row);
      return wrap;
    }
    // text / lines 及未知 kind
    for (i = 0; i < count; i++) wrap.appendChild(line(i === 0 ? "mm-skel-line--title" : (i === count - 1 ? "mm-skel-line--short" : "")));
    return wrap;
  }

  function normalize(opts) {
    opts = opts || {};
    var kind = typeof opts.kind === "string" && opts.kind ? opts.kind : "rows";
    return {
      kind: kind,
      rows: opts.rows,
      inner: opts.inner,
      delay: typeof opts.delay === "number" && opts.delay >= 0 ? opts.delay : DEFAULT_DELAY,
      timeout: opts.timeout === false ? false : (typeof opts.timeout === "number" && opts.timeout > 0 ? opts.timeout : DEFAULT_TIMEOUT),
      onTimeout: typeof opts.onTimeout === "function" ? opts.onTimeout : null,
      onRetry: typeof opts.onRetry === "function" ? opts.onRetry : null,
      message: opts.message || "内容加载超时，请检查网络后重试。",
      retryLabel: opts.retryLabel || "重试"
    };
  }

  function removeSkeleton(el, st) {
    if (st.wrapper) { removeNode(st.wrapper); st.wrapper = null; }
  }
  function removeError(el, st) {
    if (st.errorEl) { removeNode(st.errorEl); st.errorEl = null; }
  }

  /**
   * 在容器里显示骨架；重复调用会替换旧骨架，不叠加。
   * @param {Element|string} target 数据容器
   * @param {{kind?:string, rows?:number, delay?:number, timeout?:number|false, onTimeout?:Function, onRetry?:Function, message?:string, retryLabel?:string}} [opts]
   * @returns {Element|null} 骨架根节点（延迟揭晓由定时器控制）；容器不存在返回 null。
   */
  function show(target, opts) {
    var container = resolve(target);
    if (!container) return null;
    var st = getState(container);
    var o = normalize(opts);
    var uid = ++UID;
    clearTimers(st);
    removeSkeleton(container, st);
    removeError(container, st);
    var wrapper = build(o.kind, o.rows, o.inner);
    wrapper.setAttribute("data-mm-skel-uid", String(uid));
    wrapper.setAttribute("data-mm-skel-pending", "");
    container.appendChild(wrapper);
    setBusy(container, true);
    container.setAttribute("data-mm-skel-state", "loading");
    st.wrapper = wrapper;
    st.opts = o;
    st.delayTimer = setTimeout(function () {
      st.delayTimer = 0;
      if (st.wrapper === wrapper) wrapper.removeAttribute("data-mm-skel-pending");
    }, o.delay);
    if (o.timeout !== false) {
      st.timeoutTimer = setTimeout(function () {
        st.timeoutTimer = 0;
        if (st.wrapper !== wrapper) return; // 已被 hide 或新的 show 替换
        removeSkeleton(container, st);
        setBusy(container, false);
        container.setAttribute("data-mm-skel-state", "error");
        if (o.onTimeout) {
          try { o.onTimeout(container); } catch (e) { /* 页面回调异常不影响骨架收尾 */ }
          return;
        }
        var retry = o.onRetry || function () { try { window.location.reload(); } catch (e) { /* ignore */ } };
        error(container, { message: o.message, onRetry: retry, retryLabel: o.retryLabel });
      }, o.timeout);
    }
    return wrapper;
  }

  /**
   * 隐藏骨架（真实内容/空态已渲染）。只移除本 API 创建的骨架/错误节点，不动容器里的真实内容。
   * @param {Element|string} target 数据容器
   * @param {{keepBusy?:boolean}} [opts] keepBusy=true 时不改 aria-busy（页面自己继续标忙）
   */
  function hide(target, opts) {
    var container = resolve(target);
    if (!container) return;
    var st = getState(container);
    clearTimers(st);
    removeSkeleton(container, st);
    removeError(container, st);
    if (!(opts && opts.keepBusy)) setBusy(container, false);
    container.removeAttribute("data-mm-skel-state");
    st.opts = null;
  }

  /**
   * 显示错误态（可带“重试”）。重复调用替换旧错误；不会叠加多个错误块。
   * @param {Element|string} target 数据容器
   * @param {{message?:string, title?:string, onRetry?:Function, retryLabel?:string, retryHref?:string}} [opts]
   * @returns {Element|null} 错误块节点
   */
  function error(target, opts) {
    var container = resolve(target);
    if (!container) return null;
    opts = opts || {};
    var st = getState(container);
    clearTimers(st);
    removeSkeleton(container, st);
    removeError(container, st);
    setBusy(container, false);
    container.setAttribute("data-mm-skel-state", "error");
    var box = document.createElement("div");
    box.className = "mm-skel-error";
    box.setAttribute("data-mm-skel-error", "1");
    box.setAttribute("role", "status");
    if (opts.title) {
      var title = document.createElement("strong");
      title.className = "mm-skel-error-title";
      title.textContent = String(opts.title);
      box.appendChild(title);
    }
    var msg = document.createElement("p");
    msg.className = "mm-skel-error-msg";
    msg.textContent = String(opts.message || "内容没加载出来，请稍后重试。");
    box.appendChild(msg);
    if (typeof opts.onRetry === "function") {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mm-skel-retry";
      btn.textContent = String(opts.retryLabel || "重试");
      btn.addEventListener("click", function (ev) {
        ev.preventDefault();
        opts.onRetry(ev);
      });
      box.appendChild(btn);
    } else if (typeof opts.retryHref === "string" && opts.retryHref) {
      var a = document.createElement("a");
      a.className = "mm-skel-retry";
      a.href = opts.retryHref;
      a.textContent = String(opts.retryLabel || "重试");
      box.appendChild(a);
    }
    container.appendChild(box);
    st.errorEl = box;
    return box;
  }

  /** 当前容器是否仍显示骨架/错误态（页面脚本/测试用于确认没有永久骨架）。 */
  function isActive(target) {
    var container = resolve(target);
    if (!container) return false;
    var st = states ? states.get(container) : container.__mmSkelState;
    if (!st) return !!(container.querySelector("[data-mm-skel],[data-mm-skel-error]"));
    return !!((st.wrapper && st.wrapper.parentNode === container) || (st.errorEl && st.errorEl.parentNode === container));
  }

  window.MMSkeleton = {
    __mmSkeletonLoaded: true,
    version: 1,
    config: { delay: DEFAULT_DELAY, timeout: DEFAULT_TIMEOUT },
    kinds: Object.keys(KINDS),
    show: show,
    hide: hide,
    error: error,
    isActive: isActive
  };
})();
