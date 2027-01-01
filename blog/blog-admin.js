/* ============================================================================
 * 文件：blog/blog-admin.js —— 博客列表/文章页的「站长快捷操作」（2026-12-24）
 * 作用：站长登录后，在 Firestore 动态文章卡片和文章页显示「编辑 / 改时间 / 删除」按钮。
 * 权限：未登录、游客、非站长、邮箱未验证的站长完全不创建按钮；删除请求带 Firebase ID Token 调用站长后台
 *       POST /api/owner/blog/delete，真正是否允许删除由后端校验站长身份（或 owner:blog.write scope），前端隐藏只是体验层。
 * 加载：Firebase Auth SDK 按需动态加载（不阻塞博客正文/动态文章读取；SDK 加载失败时只是不显示按钮）。
 * 依赖：firebase-config.js、window.SITE_OWNER_UID、window.BlogTime；编辑/改时间跳到 /owner/?post=slug（改时间加 &focus=date）。
 * ========================================================================== */
/* 补充说明（加载与维护）：
 *   · 被谁加载：blog/index.html、blog/post.html 与静态文章页尾部脚本组里的 blog-admin.js；本文件没有导出，只做页面副作用。
 *   · 依赖：window.FIREBASE_CONFIG（apiKey、projectId）、window.SITE_OWNER_UID、window.BlogTime（不直接调用，由页面显示时间用）；
 *     DOM：#blogList、#livePost 或 article.blog-article，以及删除后 blog.js 提供的 window.MM_BlogRefresh。
 *   · 主要流程：DOM 就绪 → 按需加载 Firebase Auth SDK → 初始化 → 订阅登录状态（严格判断站长 UID 与邮箱已验证）
 *     → 用 MutationObserver 监听动态文章与按钮注入 → 只给 data-source=firestore 的卡片/文章加按钮 → 删除走站长后台 API + ID Token。
 *   · 修改注意：权限判断（uid 相等且 emailVerified === true）三处要保持一致，不能放宽；改本文件后同步引用页 ?v= 与 sw.js CACHE_NAME。
 * ========================================================================== */
(function () {
  "use strict";
  // 缺少 Firebase 配置或站长 UID 时直接退出（没有可用的判断依据，宁可不显示按钮）。
  // DELETE_API 是站长后台删除文章接口完整地址（POST {slug}，Bearer 当前站长 ID Token）。
  var cfg = window.FIREBASE_CONFIG;
  if (!cfg || !window.SITE_OWNER_UID) return;
  var DELETE_API = "https://maomao-admin-api.onrender.com/api/owner/blog/delete";
  // auth：Firebase Auth 实例；currentUser：当前登录用户；isOwner：是否「站长 UID 且邮箱已验证」，所有按钮显示都以它为前提。
  // toastTimer / scanTimer：提示条自动隐藏与 DOM 扫描的定时器句柄（再次触发时先清旧的，避免堆叠）；booted：防止重复启动。
  var auth, currentUser = null, isOwner = false, toastTimer = null, scanTimer = null, booted = false;

  /**
   * 动态创建 script 标签加载外部脚本（Firebase SDK），避免阻塞博客正文与动态文章读取。
   * @param {string} src 脚本地址（https://www.gstatic.com/...）
   * @returns {Promise<void>} 加载成功 resolve、失败 reject；副作用：向 document.head 追加 script 标签。
   */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("script load failed")); };
      document.head.appendChild(s);
    });
  }
  // 注入 app/auth 两个 compat 脚本；如果页面已加载（例如未来复用）则直接返回。
  /**
   * 按需加载 Firebase compat 版 app/auth 两个脚本；已加载或正在加载时复用同一个 Promise（幂等，防止重复插入脚本）。
   * @returns {Promise<void>} 两个脚本都加载完才 resolve；任一失败 reject。
   * 版本 9.23.0 与 owner/index.html 里的 Firebase SDK 保持一致；compat 版直接挂 window.firebase，写法是旧版全局 API。
   */
  function ensureFirebase() {
    if (window.firebase && window.firebase.auth) return Promise.resolve();
    if (window.__mmAdminFirebaseLoading) return window.__mmAdminFirebaseLoading;
    var base = "https://www.gstatic.com/firebasejs/9.23.0/";
    window.__mmAdminFirebaseLoading = loadScript(base + "firebase-app-compat.js")
      .then(function () { return loadScript(base + "firebase-auth-compat.js"); });
    return window.__mmAdminFirebaseLoading;
  }

  /**
   * 初始化快捷操作：创建/复用 Firebase App 与 Auth 实例，注册 toast、扫描函数，监听登录状态与 DOM 变化。
   * @returns {void}；SDK 未就绪或初始化抛错时直接返回（页面其它功能不受影响）。
   * 副作用：注册 auth.onAuthStateChanged、MutationObserver，按身份追加/移除按钮。
   */
  function initAdmin() {
    if (!window.firebase || !window.firebase.auth) return;
    try {
      if (!firebase.apps.length) firebase.initializeApp(cfg);
      auth = firebase.auth();
    } catch (e) { return; }

    // 统一提示条（中文成功/失败提示，4.2 秒后自动隐藏）
    // 占位函数声明（会提升到 initAdmin 顶部），紧接着用同名赋值写入真正实现；保留这种写法是原有结构，不要删掉占位。
    function toast(text, isError) { /* 由外层调用，见下方赋值 */ }
    // 统一中文提示条：首次调用时按需创建 #blogAdminToast（role=status、aria-live=polite 让读屏播报）；
    // @param {string} text 提示文字；@param {boolean} isError 为真时加 .is-error 红色样式；
    // 副作用：改 DOM 文本/类名/显隐；每次重新计时，4200ms（4.2 秒）后自动隐藏，足够读完一行提示又不会久留。
    toast = function (text, isError) {
      var el = document.getElementById("blogAdminToast");
      if (!el) {
        el = document.createElement("div"); el.id = "blogAdminToast"; el.className = "blog-admin-toast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
        document.body.appendChild(el);
      }
      el.textContent = text;
      el.classList.toggle("is-error", !!isError);
      el.hidden = false;
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { el.hidden = true; }, 4200);
    };

    // 从列表卡片的 h2/h3 取文章标题用于确认弹窗与提示；取不到时退回 data-slug，避免显示 undefined。
    // @param {HTMLElement} card .blog-card 元素；@returns {string}
    function postTitleFromCard(card) { var h = card.querySelector("h2, h3"); return h ? h.textContent.trim() : (card.getAttribute("data-slug") || ""); }
    // 从文章页的 h1 取标题；取不到时退回 data-post-slug。@param {HTMLElement} article；@returns {string}
    function postTitleFromArticle(article) { var h = article.querySelector("h1"); return h ? h.textContent.trim() : (article.getAttribute("data-post-slug") || ""); }
    // 失去站长身份（退出、切换账号、邮箱不再已验证）时移除页面上的全部快捷按钮；幂等，按钮不存在时什么也不做。
    function removeActions() { Array.prototype.forEach.call(document.querySelectorAll(".blog-admin-actions"), function (n) { n.remove(); }); }

    // 真正删除：用当前登录用户的 ID Token 调站长后台接口（后端校验站长身份或 owner:blog.write scope）
    /**
     * 真正删除一篇 Firestore 动态文章（只由列表卡片 / 动态文章页的站长快捷按钮调用）。
     * @param {string} slug 文档 id（= slug）；空值直接返回
     * @param {string} title 弹窗与提示里显示的文章名
     * @param {{btn?:HTMLButtonElement, card?:HTMLElement, article?:HTMLElement}} opts 要禁用/恢复的按钮与要移除的卡片
     * @returns {undefined} 不返回 Promise 给调用方（空 slug 时同步返回）。
     * 副作用：确认弹窗 → 取当前用户 ID Token → 发 POST /api/owner/blog/delete → 成功时移除卡片或跳回列表、调用 MM_BlogRefresh；
     *   失败时恢复按钮并把中文原因写进 toast。真正的权限由后端校验，前端隐藏只是体验。
     */
    async function deletePost(slug, title, opts) {
      if (!slug) return;
      if (opts.btn && opts.btn.disabled) return;
      // 站内危险红二次确认：删除不可恢复；取消就完全不发请求。弹窗打开前禁用触发按钮，防连点。
      if (opts.btn) opts.btn.disabled = true;
      var ok = false;
      try {
        ok = await window.MMDialog.confirm("确定删除《" + (title || slug) + "》吗？删除后不能恢复。", { tone: "danger" });
      } finally {
        if (!ok && opts.btn) opts.btn.disabled = false;
      }
      if (!ok) return;
      if (opts.btn) { opts.btn.disabled = true; opts.btn.textContent = "删除中…"; }
      // 用当前登录用户的 ID Token（Firebase 签发的身份令牌）作 Bearer 凭据；SDK 会在过期前自动刷新，后端会核对站长身份。
      // 请求体只含 slug；后端 Admin SDK 删除 blog_posts/<slug> 文档；静态文章没有这些按钮。
      currentUser.getIdToken().then(function (token) {
        return fetch(DELETE_API, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
          body: JSON.stringify({ slug: slug }),
          cache: "no-store"
        });
      // 根据 HTTP 状态处理：成功就把界面同步到删除后的状态，失败就把状态码翻成中文异常交给下一个 catch。
      }).then(function (res) {
        if (res.ok) {
          // 文章页删的是当前正在读的这篇：提示后等 500ms 再跳回列表，让用户看清提示；不等请求返回其它结果。
          if (opts.article) {
            toast("已删除《" + (title || slug) + "》，正在返回博客列表…");
            setTimeout(function () { location.href = "/blog/"; }, 500);
            return;
          }
          // 列表页：直接把卡片从 DOM 移除，再让 blog.js 重新排序/套筛选/维护空状态。
          if (opts.card) opts.card.remove();
          if (typeof window.MM_BlogRefresh === "function") window.MM_BlogRefresh();
          toast("已删除《" + (title || slug) + "》");
          return;
        }
        // 401/403：未登录、Token 过期、邮箱未验证或不是站长；404：文档已不存在。其它状态优先显示后端中文错误。
        if (res.status === 403 || res.status === 401) throw new Error("当前账号没有删除权限（或登录/邮箱验证已过期）");
        if (res.status === 404) throw new Error("文章不存在，可能已经被删除");
        return res.json().catch(function () { return null; }).then(function (body) {
          throw new Error((body && typeof body.error === "string" && body.error) || ("服务器返回 " + res.status));
        });
      // 统一失败处理：恢复删除按钮的可用状态与文字，把 err.message 拼成中文提示（没有 message 的网络异常给兜底文案）。
      }).catch(function (err) {
        if (opts.btn) { opts.btn.disabled = false; opts.btn.textContent = "删除"; }
        toast("删除失败：" + (err && err.message ? err.message : "网络错误，请稍后重试"), true);
      });
    }

    // 生成站长快捷链接（编辑 / 改时间）：指向站长中心的 /owner/?post=<slug>，改时间再带 &focus=date。
    // @param {string} href 目标地址；@param {string} text 按钮文字；@returns {HTMLAnchorElement} 尚未插入页面的 a.mm-btn 元素。
    function makeActionLink(href, text) {
      var a = document.createElement("a");
      a.className = "mm-btn mm-btn--ghost mm-btn--sm blog-admin-btn";
      a.href = href; a.textContent = text; return a;
    }
    // 生成红色「删除」按钮并绑定 deletePost：点击才发请求，调用时把 btn 自身与卡片/文章上下文传进去。
    // @param {string} title 文章名；@param {string} slug 文档 id；@param {{card?:HTMLElement, article?:HTMLElement}} opts 上下文；
    // @returns {HTMLButtonElement} 按钮节点（尚未插入页面）。
    function makeDeleteButton(title, slug, opts) {
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "mm-btn mm-btn--ghost mm-btn--sm blog-admin-btn blog-admin-btn--danger";
      btn.textContent = "删除";
      btn.addEventListener("click", function () { deletePost(slug, title, { btn: btn, card: opts.card || null, article: opts.article || null }); });
      return btn;
    }
    // 给一张动态文章卡片加「编辑 / 改时间 / 删除」三个按钮：只有站长且 data-source=firestore 才加；
    // 已经有 .blog-admin-actions 就跳过（幂等，MutationObserver 多次扫描不会重复插入）。slug 用 encodeURIComponent 拼进链接。
    function addCardActions(card) {
      if (!isOwner || card.getAttribute("data-source") !== "firestore") return;
      if (card.querySelector(".blog-admin-actions")) return;
      var slug = card.getAttribute("data-slug"); if (!slug) return;
      var title = postTitleFromCard(card);
      var box = document.createElement("div"); box.className = "blog-admin-actions"; box.setAttribute("aria-label", "站长快捷操作");
      box.appendChild(makeActionLink("/owner/?post=" + encodeURIComponent(slug), "编辑"));
      box.appendChild(makeActionLink("/owner/?post=" + encodeURIComponent(slug) + "&focus=date", "改时间"));
      box.appendChild(makeDeleteButton(title, slug, { card: card }));
      card.appendChild(box);
    }
    // 给动态文章页加同一组按钮（只加一次，class 带 --article 用于样式与去重）；静态文章 data-source 不是 firestore，不显示。
    // 插入位置：优先放在 .blog-crumb 面包屑后面，找不到面包屑就放在 article 之前，保证按钮在正文上方可见。
    function addArticleActions(article) {
      if (!isOwner || article.getAttribute("data-source") !== "firestore") return;
      if (document.querySelector(".blog-admin-actions--article")) return;
      var slug = article.getAttribute("data-post-slug"); if (!slug) return;
      var title = postTitleFromArticle(article);
      var box = document.createElement("div"); box.className = "blog-admin-actions blog-admin-actions--article"; box.setAttribute("aria-label", "站长快捷操作");
      box.appendChild(makeActionLink("/owner/?post=" + encodeURIComponent(slug), "编辑"));
      box.appendChild(makeActionLink("/owner/?post=" + encodeURIComponent(slug) + "&focus=date", "改时间"));
      box.appendChild(makeDeleteButton(title, slug, { article: article }));
      var wrap = article.closest(".blog-article-wrap");
      var crumb = wrap && wrap.querySelector(".blog-crumb");
      if (crumb && crumb.parentNode) crumb.parentNode.insertBefore(box, crumb.nextSibling);
      else if (article.parentNode) article.parentNode.insertBefore(box, article);
    }
    // 扫描页面并按身份补齐/清理按钮：不是站长就移除；是站长则处理 #blogList 的每张卡片与文章页容器（#livePost 或 article.blog-article）。
    // 两个 add* 都幂等，所以可以反复调用；异步加载的动态文章/文章正文填充后，这里会把按钮补到新节点上。
    function scan() {
      if (!isOwner) { removeActions(); return; }
      var list = document.getElementById("blogList");
      if (list) Array.prototype.forEach.call(list.querySelectorAll(".blog-card"), addCardActions);
      var article = document.getElementById("livePost") || document.querySelector("article.blog-article");
      if (article) addArticleActions(article);
    }
    // 把 MutationObserver 短时间内的多次回调合并成一次扫描：延迟 40ms（约一帧多一点），避免插入一批节点时反复全量扫描。
    // scanTimer 非空表示已排期，直接返回；定时器触发时先清空标记再 scan()，这样扫描过程中再触发的新变化还能重新排期。
    function scheduleScan() {
      if (!isOwner || scanTimer) return;
      scanTimer = setTimeout(function () { scanTimer = null; scan(); }, 40);
    }
    // 动态文章由 dynamic.js 异步插入/填充，所以监听 DOM 变化；自身插入按钮后 scan 会发现已存在而停止。
    if (window.MutationObserver) new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
    // 订阅登录状态变化（登录/退出/切换账号/Token 刷新/邮箱验证刷新）：只有 uid 严格等于站长 UID 且 emailVerified === true 才显示按钮；
    // 其它情况一律视为无权限并移除按钮。这只是体验层，删除请求最终仍由后端站长接口校验。
    auth.onAuthStateChanged(function (user) {
      currentUser = user || null;
      // 统一站长判定：site-config.js 的 MMOwner.isOwner（真实 User、UID 相等、邮箱已验证）；缺失时保留同款兜底。
      isOwner = !!(currentUser && (window.MMOwner && window.MMOwner.isOwner ? window.MMOwner.isOwner(currentUser) : (currentUser.uid === window.SITE_OWNER_UID && currentUser.emailVerified === true)));
      if (isOwner) scan(); else removeActions();
    });
    // 注册订阅时 SDK 可能已恢复上次登录（onAuthStateChanged 稍后才回调）：先按当前用户立刻扫一次，减少按钮出现的延迟。
    if (auth.currentUser) {
      currentUser = auth.currentUser;
      isOwner = !!(currentUser && (window.MMOwner && window.MMOwner.isOwner ? window.MMOwner.isOwner(currentUser) : (currentUser.uid === window.SITE_OWNER_UID && currentUser.emailVerified === true)));
      if (isOwner) scan();
    }
  }

  // 启动入口：DOM 还在解析就等 DOMContentLoaded，否则直接启动；start 内用 booted 保证只启动一次。
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  // 启动：按需加载 Firebase → 初始化快捷操作。加载失败（离线、被拦截）只静默放弃按钮，不影响博客阅读。
  function start() {
    if (booted) return; booted = true;
    // 异步加载 SDK：成功后 initAdmin；失败（离线、被拦截）走空 catch，不显示任何按钮，也不影响正文。
    ensureFirebase().then(initAdmin).catch(function () { /* Firebase 加载失败：不显示快捷按钮，不影响博客阅读 */ });
  }
})();
