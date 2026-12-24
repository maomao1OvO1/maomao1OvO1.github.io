/* ============================================================================
 * 文件：blog/blog-admin.js —— 博客列表/文章页的「站长快捷操作」（2026-12-24）
 * 作用：站长登录后，在 Firestore 动态文章卡片和文章页显示「编辑 / 改时间 / 删除」按钮。
 * 权限：未登录、游客、非站长、邮箱未验证的站长完全不创建按钮；删除请求带 Firebase ID Token，
 *       真正是否允许删除仍由 firestore.rules 判断，前端隐藏只是体验层。
 * 加载：Firebase Auth SDK 按需动态加载（不阻塞博客正文/动态文章读取；SDK 加载失败时只是不显示按钮）。
 * 依赖：firebase-config.js、window.SITE_OWNER_UID、window.BlogTime；编辑/改时间跳到 /owner/?post=slug（改时间加 &focus=date）。
 * ========================================================================== */
(function () {
  "use strict";
  var cfg = window.FIREBASE_CONFIG;
  if (!cfg || !window.SITE_OWNER_UID) return;
  var KEY = encodeURIComponent(cfg.apiKey);
  var DOCS_BASE = "https://firestore.googleapis.com/v1/projects/" + cfg.projectId + "/databases/(default)/documents/blog_posts/";
  var auth, currentUser = null, isOwner = false, toastTimer = null, scanTimer = null, booted = false;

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
  function ensureFirebase() {
    if (window.firebase && window.firebase.auth) return Promise.resolve();
    if (window.__mmAdminFirebaseLoading) return window.__mmAdminFirebaseLoading;
    var base = "https://www.gstatic.com/firebasejs/9.23.0/";
    window.__mmAdminFirebaseLoading = loadScript(base + "firebase-app-compat.js")
      .then(function () { return loadScript(base + "firebase-auth-compat.js"); });
    return window.__mmAdminFirebaseLoading;
  }

  function initAdmin() {
    if (!window.firebase || !window.firebase.auth) return;
    try {
      if (!firebase.apps.length) firebase.initializeApp(cfg);
      auth = firebase.auth();
    } catch (e) { return; }

    // 统一提示条（中文成功/失败提示，4.2 秒后自动隐藏）
    function toast(text, isError) { /* 由外层调用，见下方赋值 */ }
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

    function postTitleFromCard(card) { var h = card.querySelector("h2, h3"); return h ? h.textContent.trim() : (card.getAttribute("data-slug") || ""); }
    function postTitleFromArticle(article) { var h = article.querySelector("h1"); return h ? h.textContent.trim() : (article.getAttribute("data-post-slug") || ""); }
    function removeActions() { Array.prototype.forEach.call(document.querySelectorAll(".blog-admin-actions"), function (n) { n.remove(); }); }

    // 真正删除：用当前登录用户的 ID Token 调 REST（Firestore 安全规则仍会校验 isOwner()）
    function deletePost(slug, title, opts) {
      if (!slug) return;
      if (!window.confirm("确定删除《" + (title || slug) + "》吗？删除后不能恢复。")) return;
      if (opts.btn) { opts.btn.disabled = true; opts.btn.textContent = "删除中…"; }
      currentUser.getIdToken().then(function (token) {
        return fetch(DOCS_BASE + encodeURIComponent(slug) + "?key=" + KEY, { method: "DELETE", headers: { Authorization: "Bearer " + token } });
      }).then(function (res) {
        if (res.ok) {
          if (opts.article) {
            toast("已删除《" + (title || slug) + "》，正在返回博客列表…");
            setTimeout(function () { location.href = "/blog/"; }, 500);
            return;
          }
          if (opts.card) opts.card.remove();
          if (typeof window.MM_BlogRefresh === "function") window.MM_BlogRefresh();
          toast("已删除《" + (title || slug) + "》");
          return;
        }
        if (res.status === 403 || res.status === 401) throw new Error("当前账号没有删除权限（或登录/邮箱验证已过期）");
        if (res.status === 404) throw new Error("文章不存在，可能已经被删除");
        throw new Error("服务器返回 " + res.status);
      }).catch(function (err) {
        if (opts.btn) { opts.btn.disabled = false; opts.btn.textContent = "删除"; }
        toast("删除失败：" + (err && err.message ? err.message : "网络错误，请稍后重试"), true);
      });
    }

    function makeActionLink(href, text) {
      var a = document.createElement("a");
      a.className = "mm-btn mm-btn--ghost mm-btn--sm blog-admin-btn";
      a.href = href; a.textContent = text; return a;
    }
    function makeDeleteButton(title, slug, opts) {
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "mm-btn mm-btn--ghost mm-btn--sm blog-admin-btn blog-admin-btn--danger";
      btn.textContent = "删除";
      btn.addEventListener("click", function () { deletePost(slug, title, { btn: btn, card: opts.card || null, article: opts.article || null }); });
      return btn;
    }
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
    function scan() {
      if (!isOwner) { removeActions(); return; }
      var list = document.getElementById("blogList");
      if (list) Array.prototype.forEach.call(list.querySelectorAll(".blog-card"), addCardActions);
      var article = document.getElementById("livePost") || document.querySelector("article.blog-article");
      if (article) addArticleActions(article);
    }
    function scheduleScan() {
      if (!isOwner || scanTimer) return;
      scanTimer = setTimeout(function () { scanTimer = null; scan(); }, 40);
    }
    // 动态文章由 dynamic.js 异步插入/填充，所以监听 DOM 变化；自身插入按钮后 scan 会发现已存在而停止。
    if (window.MutationObserver) new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
    auth.onAuthStateChanged(function (user) {
      currentUser = user || null;
      isOwner = !!(currentUser && currentUser.uid === window.SITE_OWNER_UID && currentUser.emailVerified === true);
      if (isOwner) scan(); else removeActions();
    });
    if (auth.currentUser) {
      currentUser = auth.currentUser;
      isOwner = !!(currentUser && currentUser.uid === window.SITE_OWNER_UID && currentUser.emailVerified === true);
      if (isOwner) scan();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
  function start() {
    if (booted) return; booted = true;
    ensureFirebase().then(initAdmin).catch(function () { /* Firebase 加载失败：不显示快捷按钮，不影响博客阅读 */ });
  }
})();
