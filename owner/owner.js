/* ============================================================================
 * 文件：owner/owner.js —— 站长中心交互（2026-12-24 重做）
 * 用途：/owner/ 的登录门、只读提示、文章增删改/发布/草稿、Markdown 预览、公告编辑
 * 依赖：Firebase Auth/Firestore 兼容版 SDK、window.FIREBASE_CONFIG、window.SITE_OWNER_UID
 * 被谁用：owner/index.html
 * 新手流程：
 *   1. 等 Firebase 登录状态 → 未登录显示登录卡；不是站长显示只读卡；站长才显示工作台
 *   2. 工作台默认「文章」：列表可筛选/搜索；点新建或编辑进入第二视图（一次只做一件事）
 *   3. 编辑器里改内容 → 实时预览（转义后的安全 Markdown）；保存草稿/发布/取消发布/删除
 *   4. 「公告」标签编辑全站公告，保存后外壳下次加载就会读取新内容
 * 安全：前端只决定显示什么；真正的权限由 firestore.rules 的 isOwner() 强制。
 * 修改注意：改脚本后同步 owner.js?v= 版本与 sw.js 缓存；错误提示不要直接输出英文异常。
 * ========================================================================== */
(function () {
  "use strict";

  var OWNER_UID = window.SITE_OWNER_UID || "33IOWRVpxVVJ7G8j5YI3DWdUjUE2";
  function $(id) { return document.getElementById(id); }
  var dialog = $("ownerDialog");
  var dialogText = $("dialogText");
  var dialogOk = $("dialogOk");
  var dialogCancel = $("dialogCancel");

  // 页面状态：集中放在一个对象里，避免散落的全局变量导致不同身份串数据
  var state = {
    user: null,
    isOwner: false,
    docs: [],
    current: null,
    editingSlug: null,
    isNew: false,
    slugTouched: false,
    autoSlug: "",
    dirty: false,
    saving: false,
    activeTab: "posts",
    annSaved: null,
    annDirty: false,
    confirmResolve: null,
    openedFromQuery: null
  };

  var auth = null;
  var db = null;
  var booted = false;

  function friendlyError(err, action) {
    var code = String((err && (err.code || err.message)) || "");
    var authMap = {
      "auth/invalid-credential": "邮箱或密码不正确",
      "auth/wrong-password": "密码不正确",
      "auth/user-not-found": "找不到这个账号",
      "auth/invalid-email": "邮箱格式不正确",
      "auth/popup-closed-by-user": "登录窗口被关闭了，请再试一次",
      "auth/cancelled-popup-request": "上一次登录还没完成",
      "auth/popup-blocked": "浏览器拦住了登录窗口，请允许弹窗后再试",
      "auth/account-exists-with-different-credential": "这个邮箱已用其他方式注册，请改用对应方式登录",
      "auth/too-many-requests": "尝试次数太多，请稍等一会儿再试",
      "auth/network-request-failed": "网络连接失败，请检查网络后重试",
      "auth/unauthorized-domain": "当前域名未在 Firebase 登录设置中授权",
      "auth/operation-not-allowed": "这个登录方式还没在 Firebase 后台开启"
    };
    if (authMap[code]) return authMap[code];
    if (code.indexOf("permission-denied") >= 0 || code.indexOf("Missing or insufficient") >= 0) {
      if (!state.user) return "登录已过期，请重新登录后再试。";
      if (!state.isOwner) return "当前账号没有站长权限，无法修改内容。";
      return (action || "操作") + "失败：数据没有通过权限规则校验（请检查字段/链接格式，或规则未更新）。";
    }
    if (code.indexOf("unavailable") >= 0) return "网络暂时不可用，请稍后重试";
    if (code.indexOf("unauthenticated") >= 0) return "登录已过期，请重新登录";
    if (code.indexOf("invalid-argument") >= 0) return "填写的内容不符合要求，请检查后再保存";
    if (code.indexOf("not-found") >= 0) return "要操作的内容不存在了，请刷新列表";
    if (code.indexOf("resource-exhausted") >= 0) return "操作太频繁了，请稍等一会儿";
    if (code.indexOf("already-exists") >= 0) return "同名内容已经存在";
    return "操作没有成功，请稍后再试；如果一直失败，请刷新页面或检查网络";
  }

  function msg(el, text, cls) {
    if (!el) return;
    el.textContent = text || "";
    el.className = (el.id === "editorMsg" || el.id === "annMsg" || el.id === "loginMsg") ? "owner-msg" + (cls ? " " + cls : "") : el.className;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) {
    u = String(u || "").trim();
    return /^(https?:\/\/|\/|#|\.\.?\/)/i.test(u) ? u : "#";
  }

  // 安全 Markdown → HTML：先转义全文，再套受控标签；原始 HTML/脚本一律当普通文字显示。
  // 支持标题、段落、加粗/斜体、行内代码、链接、图片、列表、引用、代码块、表格、分隔线。
  function renderMarkdown(md) {
    var lines = String(md || "").replace(/\r/g, "").split("\n"), out = [], para = [], list = null, items = [], code = false, buf = [], lang = "", i = 0, used = {};
    function inline(s) {
      return esc(s)
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*]+)\*/g, "<em>$1</em>")
        .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (_, alt, u, title) {
          return '<img src="' + esc(safeUrl(u)) + '" alt="' + esc(alt) + '"' + (title ? ' title="' + esc(title) + '"' : "") + ' loading="lazy" decoding="async">';
        })
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) {
          var href = safeUrl(u);
          return '<a href="' + esc(href) + '"' + (/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : "") + ">" + t + "</a>";
        });
    }
    function flushP() { if (para.length) { out.push("<p>" + para.join(" ") + "</p>"); para = []; } }
    function flushList() { if (list) { out.push("<" + list + ">" + items.join("") + "</" + list + ">"); list = null; items = []; } }
    function slug(s) {
      var base = String(s).toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "") || "section";
      var id = base, n = 2; while (used[id]) id = base + "-" + n++; used[id] = true; return id;
    }
    while (i < lines.length) {
      var raw = lines[i++];
      if (raw.trim().indexOf("```") === 0) {
        flushP(); flushList();
        if (!code) { code = true; lang = raw.trim().slice(3).trim(); buf = []; }
        else { out.push('<pre class="code-block"><span class="code-lang">' + esc(lang || "text") + '</span><code>' + esc(buf.join("\n")) + "</code></pre>"); code = false; buf = []; }
        continue;
      }
      if (code) { buf.push(raw); continue; }
      if (!raw.trim()) { flushP(); flushList(); continue; }
      var m = raw.match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        flushP(); flushList();
        var lv = m[1].length, text = inline(m[2]);
        if (lv >= 2) out.push("<h" + lv + ' id="' + slug(m[2]) + '">' + text + "</h" + lv + ">");
        else out.push("<h1>" + text + "</h1>");
        continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(raw)) {
        flushP();
        var ordered = /^\s*\d+\./.test(raw);
        if (list !== (ordered ? "ol" : "ul")) { flushList(); list = ordered ? "ol" : "ul"; }
        items.push("<li>" + inline(raw.replace(/^\s*([-*]|\d+\.)\s+/, "")) + "</li>");
        continue;
      }
      if (/^>\s?/.test(raw)) {
        flushP(); flushList();
        var q = [];
        while (i <= lines.length && /^>\s?/.test(lines[i - 1] || "")) { q.push(inline((lines[i - 1] || "").replace(/^>\s?/, ""))); i++; }
        out.push("<blockquote><p>" + q.join("</p><p>") + "</p></blockquote>");
        continue;
      }
      if (/^-{3,}\s*$/.test(raw)) { flushP(); flushList(); out.push("<hr>"); continue; }
      if (/^\|.*\|\s*$/.test(raw) && i < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i])) {
        flushP(); flushList();
        var head = raw.replace(/^\||\|$/g, "").split("|").map(function (c) { return inline(c.trim()); });
        i++; var rows = [];
        while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i++].replace(/^\||\|$/g, "").split("|").map(function (c) { return inline(c.trim()); })); }
        out.push('<div class="table-wrap"><table><thead><tr>' + head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>");
        continue;
      }
      para.push(inline(raw));
    }
    flushP(); flushList();
    if (code) out.push('<pre class="code-block"><code>' + esc(buf.join("\n")) + "</code></pre>");
    return out.join("\n");
  }

  function plainText(md) { return String(md || "").replace(/```[\s\S]*?```/g, " ").replace(/[#>*_`\[\]()!|-]/g, " ").replace(/\s+/g, "").length; }
  function localDate() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  // 时间相关统一走 /blog/blog-time.js（北京时间、旧 date-only 兼容、阅读时长）
  function dateLabel(v) { return window.BlogTime ? window.BlogTime.label(v) : String(v || "未填日期"); }
  function dateToInput(v) { return window.BlogTime ? window.BlogTime.toInputValue(v) : ""; }
  function dateFromInput(v) { return window.BlogTime ? window.BlogTime.fromInputValue(v) : String(v || ""); }
  function nowInput() { return window.BlogTime ? window.BlogTime.nowInputValue() : localDate(); }
  function fmtTime(ts) { return window.BlogTime ? window.BlogTime.formatTimestamp(ts) : ""; }
  function sortMs(p) {
    try { if (p.updatedAt && p.updatedAt.toMillis) return p.updatedAt.toMillis(); } catch (e) {}
    var d = Date.parse(p.date || ""); return isNaN(d) ? 0 : d;
  }

  // ---------- 登录 / 身份状态 ----------
  function setView(name) {
    ["ownerLoading", "ownerLogin", "ownerReadonly", "ownerWork"].forEach(function (id) { $(id).hidden = id !== name; });
  }

  function armWelcome() {
    // 只在用户主动点登录时调用；是否播放由共享模块按站长 UID + 邮箱验证再判断
    try { if (window.OwnerWelcome && window.OwnerWelcome.arm) window.OwnerWelcome.arm(); } catch (e) {}
  }

  function bindLogin(btn) {
    btn.disabled = true;
    armWelcome();
    auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).then(function () {
      btn.disabled = false;
    }).catch(function (err) {
      btn.disabled = false; msg($("loginMsg"), friendlyError(err), "owner-msg--error");
    });
  }

  function enterIdentity(user) {
    if (!booted) return;
    var prevUser = state.user;
    state.user = user || null;
    var uidOk = !!(user && user.uid === OWNER_UID);
    state.isOwner = !!(uidOk && user.emailVerified === true);
    // 同一站长可能会因为 token 刷新/重新校验触发多次 onAuthStateChanged；
    // 如果还是同一个站长，保持当前页面不动，避免正在编辑的文章被意外收起或丢改动。
    if (user && prevUser && prevUser.uid === user.uid && state.isOwner) return;
    if (!user) {
      state.isOwner = false; state.dirty = false;
      ["ownerGoogle", "ownerGithub", "ownerEmailBtn"].forEach(function (id) { $(id).disabled = false; });
      msg($("loginMsg"), "");
      setView("ownerLogin"); return;
    }
    if (!state.isOwner) {
      var who = $("readonlyWho");
      if (who) who.textContent = uidOk && !user.emailVerified
        ? "当前账号是站长账号，但邮箱还没有验证完成；验证邮箱后才能编辑。"
        : "当前登录：" + (user.email || user.displayName || "已登录账号") + "（不是站长账号）";
      setView("ownerReadonly"); return;
    }
    $("workWho").textContent = "站长：" + (user.displayName || user.email || "已登录");
    $("workWhoSub").textContent = "邮箱已验证 · 只在这里编辑，其他页面保持只读";
    setView("ownerWork");
    if (!$("postEditor").hidden) leaveEditor();
    state.activeTab = "posts";
    switchTab("posts");
    loadPosts();
    loadAnnouncement(false);
  }

  function initAuth() {
    if (!window.firebase || !window.FIREBASE_CONFIG) {
      $("ownerLoading").textContent = "Firebase 没有加载成功，请刷新页面再试。";
      return;
    }
    try {
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
      auth = firebase.auth();
      db = firebase.firestore();
    } catch (e) {
      $("ownerLoading").textContent = "登录服务初始化失败，请刷新页面再试。";
      return;
    }
    booted = true;
    auth.onAuthStateChanged(function (user) {
      enterIdentity(user);
    });
  }

  // ---------- 文章列表 ----------
  function loadPosts() {
    $("postCount").textContent = "正在加载文章…";
    return db.collection("blog_posts").get().then(function (snap) {
      var arr = [];
      snap.forEach(function (doc) {
        var d = doc.data() || {};
        d.__id = doc.id;
        d.__sort = sortMs(d);
        arr.push(d);
      });
      arr.sort(function (a, b) { return b.__sort - a.__sort; });
      state.docs = arr;
      renderPosts();
      openFromQuery();
      return arr;
    }).catch(function (err) {
      $("postCount").textContent = "";
      msg($("editorMsg"), friendlyError(err), "owner-msg--error");
      $("postsEmpty").hidden = false;
      $("postsEmpty").textContent = "文章加载失败：" + friendlyError(err);
    });
  }

  // 博客卡片/文章页的「编辑 / 改时间」会带 ?post=<slug>（改时间再加 &focus=date）打开这里：
  // 等文章列表加载完后自动进入该文章编辑；focus=date 时把焦点放到时间输入框并滚动到可见位置。
  function openFromQuery() {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return; }
    var slug = q.get("post"); if (!slug) return;
    if (state.openedFromQuery === slug) return;
    var p = state.docs.filter(function (x) { return x.__id === slug; })[0];
    if (!p) { $("postCount").textContent = "没有找到这篇文章：" + slug; return; }
    state.openedFromQuery = slug;
    openEdit(p.__id);
    if (q.get("focus") === "date") {
      setTimeout(function () {
        var f = $("pDate");
        if (!f) return;
        try { f.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
        f.focus();
      }, 180);
    }
  }

  function renderPosts() {
    var list = $("postsList");
    list.innerHTML = "";
    var status = $("statusFilter").value, type = $("typeFilter").value;
    var q = ($("postSearch").value || "").trim().toLowerCase();
    var visible = state.docs.filter(function (p) {
      if (status === "published" && !p.published) return false;
      if (status === "draft" && p.published) return false;
      if (type !== "all" && p.type !== type) return false;
      if (q && (String(p.title || "").toLowerCase().indexOf(q) < 0 && String(p.slug || "").toLowerCase().indexOf(q) < 0)) return false;
      return true;
    });
    visible.forEach(function (p) {
      var card = document.createElement("article"); card.className = "owner-post";
      var main = document.createElement("div"); main.className = "owner-post-main";
      var info = document.createElement("div");
      var h = document.createElement("h3"); h.className = "owner-post-title";
      var titleText = document.createElement("span"); titleText.textContent = p.title || p.slug || "未命名";
      h.appendChild(titleText);
      var badges = document.createElement("div"); badges.className = "owner-badges";
      var st = document.createElement("span"); st.className = "owner-badge " + (p.published ? "owner-badge--published" : "owner-badge--draft"); st.textContent = p.published ? "已发布" : "草稿";
      var ty = document.createElement("span"); ty.className = "owner-badge"; ty.textContent = p.type === "essay" ? "感言" : "文章";
      badges.appendChild(st); badges.appendChild(ty);
      (Array.isArray(p.tags) ? p.tags : []).forEach(function (t) { var b = document.createElement("span"); b.className = "owner-badge"; b.textContent = "#" + t; badges.appendChild(b); });
      var meta = document.createElement("p"); meta.className = "owner-post-meta";
      meta.textContent = dateLabel(p.date) + " · slug：" + (p.slug || p.__id) + (p.updatedAt && fmtTime(p.updatedAt) ? " · 更新于 " + fmtTime(p.updatedAt) : "");
      info.appendChild(h); info.appendChild(badges); info.appendChild(meta);
      var acts = document.createElement("div"); acts.className = "owner-post-actions";
      var edit = document.createElement("button"); edit.type = "button"; edit.className = "owner-btn owner-btn--small"; edit.textContent = "编辑";
      edit.addEventListener("click", function () { openEdit(p.__id); });
      acts.appendChild(edit);
      if (p.published) {
        var view = document.createElement("a"); view.className = "owner-btn owner-btn--small"; view.textContent = "查看";
        view.href = "/blog/post.html?slug=" + encodeURIComponent(p.slug || p.__id); view.target = "_blank"; view.rel = "noopener";
        acts.appendChild(view);
      }
      var del = document.createElement("button"); del.type = "button"; del.className = "owner-btn owner-btn--small owner-btn--danger"; del.textContent = "删除";
      del.addEventListener("click", function () { askDelete(p.__id, p.title || p.slug); });
      acts.appendChild(del);
      main.appendChild(info); main.appendChild(acts);
      card.appendChild(main); list.appendChild(card);
    });
    $("postCount").textContent = "共 " + state.docs.length + " 篇" + (visible.length !== state.docs.length ? "，当前显示 " + visible.length + " 篇" : "");
    $("postsEmpty").hidden = state.docs.length > 0;
    $("postsEmpty").textContent = state.docs.length ? "" : "还没有文章。点右上角「新建文章」写第一篇吧。";
  }

  // ---------- 编辑器 ----------
  function slugify(title) {
    return String(title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 81);
  }
  function parseTags(v) {
    var seen = {};
    return String(v || "").split(/[,，\s]+/).map(function (x) { return x.trim(); }).filter(function (x) {
      if (!x || seen[x]) return false; seen[x] = true; return true;
    });
  }
  function setEditorMode(preview) {
    var layout = $("editorLayout");
    layout.classList.toggle("owner-preview-mode", !!preview);
    $("modeEditBtn").classList.toggle("is-active", !preview); $("modeEditBtn").setAttribute("aria-pressed", preview ? "false" : "true");
    $("modePreviewBtn").classList.toggle("is-active", !!preview); $("modePreviewBtn").setAttribute("aria-pressed", preview ? "true" : "false");
    if (preview) renderPreview();
  }
  function renderPreview() {
    var html = renderMarkdown($("pContent").value);
    $("postPreview").innerHTML = html;
    $("postPreview").hidden = !html;
    $("previewEmpty").hidden = !!html;
    $("summaryCount").textContent = $("pSummary").value.length + "/300";
    $("wordCount").textContent = window.BlogTime ? window.BlogTime.readingLabel($("pContent").value) : "阅读时长计算中";
  }
  function setLockState() {
    $("pSlug").readOnly = !state.isNew;
    $("deleteBtn").hidden = state.isNew;
    $("viewPostLink").hidden = !(state.current && state.current.published && state.editingSlug);
    if (state.current && state.current.published) $("viewPostLink").href = "/blog/post.html?slug=" + encodeURIComponent(state.editingSlug);
    // 已发布文章也能直接保存修改（例如只改发布时间），不会被迫先取消发布；草稿/新文章仍显示「发布」。
    var isPublished = !!(state.current && state.current.published);
    $("publishBtn").hidden = false;
    $("publishBtn").textContent = isPublished ? "保存修改" : "发布";
    var ub = $("unpublishBtn"); if (ub) ub.hidden = !isPublished;
    $("slugHint").textContent = state.isNew ? "小写字母、数字和连字符；保存后不能修改。" : "已发布/已保存的文章不能改 slug（避免产生重复文章）。";
  }
  function markDirty() {
    state.dirty = true;
    $("editorState").textContent = "有未保存的修改";
  }
  function openNew() {
    state.current = null; state.editingSlug = null; state.isNew = true; state.slugTouched = false;
    state.autoSlug = "post-" + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
    $("postForm").reset();
    $("pTitle").value = ""; $("pSlug").value = ""; $("pType").value = "article"; $("pDate").value = nowInput();
    $("pTags").value = ""; $("pSummary").value = ""; $("pCover").value = ""; $("pContent").value = "";
    $("editorTitle").textContent = "新建文章";
    $("editorMsg").textContent = ""; $("editorState").textContent = "新文章";
    state.dirty = false; state.saving = false;
    setLockState(); setEditorMode(false); renderPreview();
    $("postListView").hidden = true; $("postEditor").hidden = false;
    $("pTitle").focus(); $("postEditor").scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function openEdit(id) {
    var p = state.docs.filter(function (x) { return x.__id === id; })[0];
    if (!p) return;
    state.current = p; state.editingSlug = p.__id; state.isNew = false; state.slugTouched = true;
    $("pTitle").value = p.title || ""; $("pSlug").value = p.slug || p.__id; $("pType").value = p.type === "essay" ? "essay" : "article";
    $("pDate").value = dateToInput(p.date) || nowInput(); $("pTags").value = (Array.isArray(p.tags) ? p.tags : []).join(", ");
    $("pSummary").value = p.summary || ""; $("pCover").value = p.cover || ""; $("pContent").value = p.content || "";
    $("editorTitle").textContent = "编辑文章";
    $("editorMsg").textContent = ""; $("editorState").textContent = p.published ? "已发布" : "草稿";
    state.dirty = false; state.saving = false;
    setLockState(); setEditorMode(false); renderPreview();
    $("postListView").hidden = true; $("postEditor").hidden = false;
    $("pTitle").focus(); $("postEditor").scrollIntoView({ block: "start", behavior: "smooth" });
  }
  function leaveEditor() {
    state.dirty = false; state.current = null; state.editingSlug = null; state.isNew = false;
    $("postEditor").hidden = true; $("postListView").hidden = false;
    $("editorMsg").textContent = "";
    $("newPostBtn").focus();
  }
  function askBack() {
    if (!state.dirty) { leaveEditor(); return; }
    askConfirm("有还没保存的修改，返回列表会丢掉这些修改。确定离开吗？", "离开").then(function (ok) { if (ok) leaveEditor(); });
  }

  function validatePost() {
    var title = $("pTitle").value.trim(), slug = $("pSlug").value.trim(), content = $("pContent").value;
    var summary = $("pSummary").value.trim(), tags = parseTags($("pTags").value), cover = $("pCover").value.trim();
    var date = $("pDate").value;
    if (!title) return "标题不能为空";
    if (title.length > 120) return "标题最多 120 个字";
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) return "Slug 只能用小写字母、数字和连字符，最长 81 个字符";
    if (!content.trim()) return "正文不能为空";
    if (summary.length > 300) return "摘要最多 300 个字";
    if (tags.length > 10) return "标签最多 10 个";
    if (!dateFromInput(date) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dateFromInput(date))) return "请选择正确的发布日期和时间";
    if (cover && !/^(https?:\/\/|\/)/.test(cover)) return "封面 URL 只能是 http(s):// 或 / 开头的站内路径";
    if (!state.isNew && slug !== state.editingSlug) return "已保存的文章不能修改 slug";
    return "";
  }
  function setSaving(on) {
    state.saving = on;
    ["saveDraftBtn", "publishBtn", "unpublishBtn", "deleteBtn"].forEach(function (id) { var b = $(id); if (b) b.disabled = on; });
  }
  function savePost(published, label) {
    if (state.saving) return;
    var err = validatePost();
    if (err) { msg($("editorMsg"), err, "owner-msg--error"); return; }
    var title = $("pTitle").value.trim(), slug = $("pSlug").value.trim();
    var tags = parseTags($("pTags").value), cover = $("pCover").value.trim();
    var summary = $("pSummary").value.trim(), content = $("pContent").value, date = dateFromInput($("pDate").value);
    var type = $("pType").value === "essay" ? "essay" : "article";
    var data = { title: title, slug: slug, type: type, date: date, tags: tags, summary: summary, content: content, published: !!published };
    if (cover) data.cover = cover;
    var currentCreatedAt = state.current && state.current.createdAt ? state.current.createdAt : null;
    data.createdAt = currentCreatedAt || firebase.firestore.FieldValue.serverTimestamp();
    data.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
    setSaving(true); msg($("editorMsg"), "保存中…");
    var precheck = state.isNew ? db.collection("blog_posts").doc(slug).get().then(function (d) {
      if (d.exists) throw { code: "already-exists" };
    }) : Promise.resolve();
    precheck.then(function () {
      return db.collection("blog_posts").doc(slug).set(data);
    }).then(function () {
      state.isNew = false; state.editingSlug = slug; state.slugTouched = true; state.dirty = false;
      return loadPosts();
    }).then(function (arr) {
      state.current = (arr || state.docs).filter(function (x) { return x.__id === slug; })[0] || state.current;
      setLockState(); renderPreview();
      $("editorTitle").textContent = "编辑文章";
      $("editorState").textContent = label || (published ? "已发布" : "草稿");
      msg($("editorMsg"), (label ? label + "。" : (published ? "发布成功。" : "草稿已保存。")) + "刷新博客即可看到最新内容。", "owner-msg--ok");
      setSaving(false);
    }).catch(function (e) {
      setSaving(false);
      console.warn("[owner] post save failed:", (e && (e.code || e.message)) || "unknown");
      msg($("editorMsg"), friendlyError(e, "保存文章"), "owner-msg--error");
    });
  }

  function askDelete(id, title) {
    askConfirm("确定删除《" + (title || id) + "》吗？删除后不能恢复。", "删除").then(function (ok) {
      if (!ok) return;
      db.collection("blog_posts").doc(id).delete().then(function () {
        if (state.editingSlug === id) leaveEditor();
        loadPosts();
        $("postCount").textContent = "已删除，正在刷新列表…";
        if (state.user) $("postCount").setAttribute("role", "status");
      }).catch(function (e) { msg($("editorMsg"), friendlyError(e), "owner-msg--error"); });
    });
  }

  // ---------- Markdown 工具栏 ----------
  function insertMd(kind) {
    var ta = $("pContent"), start = ta.selectionStart, end = ta.selectionEnd, sel = ta.value.slice(start, end);
    var pre = "", post = "", middle = sel;
    if (kind === "bold") { pre = "**"; post = "**"; middle = sel || "加粗文字"; }
    else if (kind === "heading") { pre = "## "; middle = sel || "小标题"; }
    else if (kind === "link") { pre = "["; post = "](https://)"; middle = sel || "链接文字"; }
    else if (kind === "list") { pre = "- "; middle = sel || "列表项"; }
    else if (kind === "quote") { pre = "> "; middle = sel || "引用内容"; }
    else if (kind === "code") { pre = "```js\n"; post = "\n```"; middle = sel || "// 代码"; }
    else if (kind === "table") { pre = "\n| 列1 | 列2 |\n| --- | --- |\n| 内容 | 内容 |\n"; middle = ""; post = ""; }
    ta.value = ta.value.slice(0, start) + pre + middle + post + ta.value.slice(end);
    var pos = start + pre.length + middle.length;
    ta.focus(); ta.selectionStart = ta.selectionEnd = pos;
    markDirty(); renderPreview();
  }

  // ---------- 公告 ----------
  // 与 firestore.rules 的 annOk 方向一致：整串校验，https:// 后必须有内容，不能有空格；空链接仍允许。
  function annLinkOk(link) {
    link = String(link || "");
    if (!link) return true;
    return /^(https?:\/\/\S+|\/\S*)$/.test(link);
  }
  // 读取兼容：优先 links 数组；旧文档没有 links 时用 link/linkText 当作一条。
  function annNormalizedLinks(a) {
    var out = [];
    a = a || {};
    if (Array.isArray(a.links)) {
      a.links.forEach(function (item) {
        if (!item || typeof item.url !== "string" || !item.url) return;
        out.push({ url: item.url, text: typeof item.text === "string" ? item.text : "" });
      });
      return out;
    }
    if (typeof a.link === "string" && a.link) {
      out.push({ url: a.link, text: typeof a.linkText === "string" ? a.linkText : "" });
    }
    return out;
  }
  var annLinkRowSeq = 0;
  function getAnnLinkRows() {
    return Array.prototype.slice.call($("annLinkRows").children).filter(function (row) {
      return row && row.classList && row.classList.contains("owner-link-row");
    });
  }
  function createAnnLinkRow(link, focus) {
    link = link || {};
    var row = document.createElement("div");
    row.className = "owner-link-row";
    var seq = ++annLinkRowSeq;
    var urlId = "annLinkUrl-" + seq, textId = "annLinkText-" + seq;
    var urlField = document.createElement("div"); urlField.className = "owner-field";
    var urlLabel = document.createElement("label"); urlLabel.htmlFor = urlId; urlLabel.textContent = "链接网址"; urlField.appendChild(urlLabel);
    var urlInput = document.createElement("input"); urlInput.type = "text"; urlInput.className = "owner-link-url"; urlInput.id = urlId;
    urlInput.placeholder = "/blog/ 或 https://…"; urlInput.autocapitalize = "off"; urlInput.autocomplete = "off"; urlInput.value = link.url || "";
    urlInput.setAttribute("aria-label", "链接网址"); urlField.appendChild(urlInput);
    var textField = document.createElement("div"); textField.className = "owner-field";
    var textLabel = document.createElement("label"); textLabel.htmlFor = textId; textLabel.textContent = "链接文字（可选）"; textField.appendChild(textLabel);
    var textInput = document.createElement("input"); textInput.type = "text"; textInput.className = "owner-link-text"; textInput.id = textId;
    textInput.placeholder = "例如：查看详情"; textInput.autocapitalize = "off"; textInput.autocomplete = "off"; textInput.value = link.text || "";
    textInput.setAttribute("aria-label", "链接文字（可选）"); textField.appendChild(textInput);
    var del = document.createElement("button"); del.type = "button"; del.className = "owner-btn owner-link-del"; del.textContent = "删除";
    del.setAttribute("aria-label", "删除这条链接");
    row.appendChild(urlField); row.appendChild(textField); row.appendChild(del);
    $("annLinkRows").appendChild(row);
    if (focus !== false) urlInput.focus();
    return row;
  }
  function readAnnLinkRows() {
    return getAnnLinkRows().map(function (row) {
      var urlInput = row.querySelector(".owner-link-url"), textInput = row.querySelector(".owner-link-text");
      return { row: row, urlInput: urlInput, textInput: textInput, url: (urlInput.value || "").trim(), text: (textInput.value || "").trim() };
    });
  }
  function updateAnnTextCount() {
    $("aTextCount").textContent = "已输入 " + $("aText").value.length + " 字";
  }
  function annPreview() {
    var box = $("annPreview"), hint = $("annPreviewHint");
    var text = $("aText").value.trim();
    var enabled = $("aEnabled").checked, pages = $("aPages").value;
    box.innerHTML = "";
    if (!enabled || !text) {
      box.className = "owner-ann-preview owner-ann-preview--off";
      box.textContent = "公告已关闭或没有文字，前台不会显示公告栏。";
      hint.textContent = "";
      return;
    }
    box.className = "owner-ann-preview";
    var pill = document.createElement("span"); pill.className = "owner-ann-preview-pill"; pill.textContent = "公告"; box.appendChild(pill);
    var t = document.createElement("span"); t.textContent = text; box.appendChild(t);
    var links = readAnnLinkRows().filter(function (l) { return l.url && annLinkOk(l.url); });
    links.forEach(function (l, i) {
      box.appendChild(document.createTextNode(i === 0 ? " " : " · "));
      var a = document.createElement("a"); a.href = l.url; a.textContent = l.text || "查看详情"; a.target = "_blank"; a.rel = "noopener"; box.appendChild(a);
    });
    hint.textContent = "保存后刷新页面生效；字体等细节以线上真实页面为准。" + (pages === "home" ? "（仅首页显示）" : "（全站显示）");
  }
  function fillAnnouncement(a) {
    a = a || {};
    $("aText").value = a.text || "";
    var box = $("annLinkRows");
    while (box.firstChild) box.removeChild(box.firstChild);
    var links = annNormalizedLinks(a);
    if (!links.length) createAnnLinkRow(null, false);
    else links.forEach(function (l) { createAnnLinkRow(l, false); });
    $("aPages").value = a.pages === "home" ? "home" : "all"; $("aEnabled").checked = a.enabled !== false && !!a.text;
    $("aId").value = a.id || ("ann-" + Date.now().toString(36));
    updateAnnTextCount();
    state.annDirty = false; annPreview();
  }
  function loadAnnouncement(showMsg) {
    return db.collection("site_announcement").doc("current").get().then(function (doc) {
      if (doc.exists) {
        var d = doc.data() || {}; state.annSaved = d; fillAnnouncement(d);
      } else {
        var fallback = window.SITE_ANNOUNCEMENT || {};
        state.annSaved = fallback; fillAnnouncement(fallback);
      }
      if (showMsg) msg($("annMsg"), "已重置为已保存的内容。");
    }).catch(function (e) {
      msg($("annMsg"), "读取公告失败：" + friendlyError(e), "owner-msg--error");
    });
  }
  function saveAnnouncement() {
    var text = $("aText").value.trim();
    var id = $("aId").value.trim();
    if (!/^[^\s].{0,79}$/.test(id)) { msg($("annMsg"), "公告 ID 不能为空，最长 80 个字符，且不能以空格开头。", "owner-msg--error"); return; }
    var rows = readAnnLinkRows(), links = [];
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].url) continue;
      if (!annLinkOk(rows[i].url)) {
        msg($("annMsg"), "第 " + (i + 1) + " 行链接格式不正确：只能填 https:// 开头的完整网址（例如 https://www.dizzylab.net），或站内 / 开头的路径（例如 /blog/），且不能有空格。", "owner-msg--error");
        rows[i].urlInput.focus(); return;
      }
      links.push({ url: rows[i].url, text: rows[i].text });
    }
    var data = { enabled: $("aEnabled").checked, id: id, text: text, pages: $("aPages").value === "home" ? "home" : "all", links: links, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    if (links.length) { data.link = links[0].url; if (links[0].text) data.linkText = links[0].text; }
    var btn = $("saveAnnBtn"); btn.disabled = true; msg($("annMsg"), "保存中…");
    db.collection("site_announcement").doc("current").set(data).then(function () {
      btn.disabled = false; state.annDirty = false; state.annSaved = data;
      msg($("annMsg"), "公告已保存。刷新首页/博客页面即可看到新的公告。", "owner-msg--ok");
    }).catch(function (e) {
      btn.disabled = false;
      console.warn("[owner] announcement save failed:", (e && (e.code || e.message)) || "unknown");
      msg($("annMsg"), friendlyError(e, "保存公告"), "owner-msg--error");
    });
  }

  // ---------- Tabs ----------
  function goTab(tab) {
    state.activeTab = tab;
    ["posts", "ann", "tools"].forEach(function (t) {
      var btn = $("tabBtn" + t.charAt(0).toUpperCase() + t.slice(1));
      var panel = $("tab" + t.charAt(0).toUpperCase() + t.slice(1));
      if (btn) btn.setAttribute("aria-selected", t === tab ? "true" : "false");
      if (panel) panel.hidden = t !== tab;
    });
  }
  function switchTab(tab) {
    if (tab === state.activeTab) return;
    var editing = !$("postEditor").hidden;
    if (editing && state.dirty) {
      askConfirm("文章还有未保存的修改，切换标签会丢掉它们。确定切换吗？", "丢弃修改").then(function (ok) {
        if (!ok) return;
        state.dirty = false; leaveEditor(); goTab(tab);
      });
      return;
    }
    if (editing) leaveEditor();
    goTab(tab);
  }

  // ---------- 二次确认弹窗 ----------
  function askConfirm(text, okLabel) {
    return new Promise(function (resolve) {
      if (!dialog || typeof dialog.showModal !== "function") { resolve(window.confirm(text)); return; }
      dialogText.textContent = text;
      dialogOk.textContent = okLabel || "确认";
      state.confirmResolve = resolve;
      if (!dialog.open) dialog.showModal();
    });
  }
  function closeConfirm(ok) {
    var r = state.confirmResolve; state.confirmResolve = null;
    if (dialog && dialog.open) dialog.close();
    if (r) r(!!ok);
  }

  // ---------- 绑定事件 ----------
  function bindEvents() {
    $("ownerGoogle").addEventListener("click", function () { msg($("loginMsg"), "正在打开 Google 登录…"); bindLogin(this); });
    $("ownerGithub").addEventListener("click", function () {
      var btn = this; btn.disabled = true; msg($("loginMsg"), "正在打开 GitHub 登录…");
      armWelcome();
      auth.signInWithPopup(new firebase.auth.GithubAuthProvider()).catch(function (err) { btn.disabled = false; msg($("loginMsg"), friendlyError(err), "owner-msg--error"); });
    });
    $("ownerEmailForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var email = $("ownerEmail").value.trim(), pass = $("ownerPass").value;
      if (!email || !pass) { msg($("loginMsg"), "请填写邮箱和密码。", "owner-msg--error"); return; }
      var btn = $("ownerEmailBtn"); btn.disabled = true; msg($("loginMsg"), "正在登录…");
      armWelcome();
      auth.signInWithEmailAndPassword(email, pass).catch(function (err) { btn.disabled = false; msg($("loginMsg"), friendlyError(err), "owner-msg--error"); });
    });
    $("readonlyLogout").addEventListener("click", function () { auth.signOut(); });
    $("workLogout").addEventListener("click", function () {
      if (state.dirty) askConfirm("文章还有未保存的修改，退出登录会丢掉它们。确定退出吗？", "退出登录").then(function (ok) { if (ok) { state.dirty = false; auth.signOut(); } });
      else auth.signOut();
    });
    ["tabBtnPosts", "tabBtnAnn", "tabBtnTools"].forEach(function (id) {
      var tab = id.replace("tabBtn", "").toLowerCase();
      $(id).addEventListener("click", function () { switchTab(tab); });
    });
    $("newPostBtn").addEventListener("click", openNew);
    $("backToList").addEventListener("click", askBack);
    $("publishBtn").addEventListener("click", function () { savePost(true, state.current && state.current.published ? "已保存修改" : "发布成功"); });
    $("saveDraftBtn").addEventListener("click", function () { savePost(false, state.current && state.current.published ? "已取消发布（转为草稿）" : "草稿已保存"); });
    var ub = $("unpublishBtn"); if (ub) ub.addEventListener("click", function () { savePost(false, "已取消发布（转为草稿）"); });
    $("deleteBtn").addEventListener("click", function () {
      if (!state.editingSlug) return;
      askConfirm("确定删除《" + ($("pTitle").value || state.editingSlug) + "》吗？删除后不能恢复。", "删除").then(function (ok) {
        if (!ok) return;
        db.collection("blog_posts").doc(state.editingSlug).delete().then(function () {
          leaveEditor(); loadPosts(); $("postCount").textContent = "已删除，列表已刷新。";
        }).catch(function (e) { msg($("editorMsg"), friendlyError(e), "owner-msg--error"); });
      });
    });
    $("postForm").addEventListener("input", function (e) {
      markDirty(); renderPreview();
      if (e.target === $("pTitle") && state.isNew && !state.slugTouched) {
        $("pSlug").value = slugify($("pTitle").value) || state.autoSlug;
      }
    });
    $("pSlug").addEventListener("input", function () { state.slugTouched = true; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-md]"), function (b) {
      b.addEventListener("click", function () { insertMd(b.getAttribute("data-md")); });
    });
    $("modeEditBtn").addEventListener("click", function () { setEditorMode(false); });
    $("modePreviewBtn").addEventListener("click", function () { setEditorMode(true); });
    ["statusFilter", "typeFilter", "postSearch"].forEach(function (id) {
      $(id).addEventListener("input", renderPosts); $(id).addEventListener("change", renderPosts);
    });
    $("postSearch").addEventListener("input", renderPosts);
    $("annForm").addEventListener("submit", function (e) { e.preventDefault(); saveAnnouncement(); });
    $("annForm").addEventListener("input", function () {
      state.annDirty = true; updateAnnTextCount(); annPreview();
    });
    $("addAnnLinkBtn").addEventListener("click", function () {
      state.annDirty = true; createAnnLinkRow(null, true); annPreview();
    });
    $("annLinkRows").addEventListener("click", function (e) {
      var del = e.target && e.target.closest ? e.target.closest(".owner-link-del") : null;
      if (!del) return;
      var row = del.closest(".owner-link-row");
      if (!row) return;
      var rows = getAnnLinkRows();
      var idx = rows.indexOf(row);
      row.remove();
      var left = getAnnLinkRows();
      if (!left.length) createAnnLinkRow(null, true);
      else {
        var next = left[Math.min(idx, left.length - 1)];
        var urlInput = next.querySelector(".owner-link-url");
        if (urlInput) urlInput.focus();
      }
      state.annDirty = true; annPreview();
    });
    $("newAnnIdBtn").addEventListener("click", function () {
      $("aId").value = "ann-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6);
      state.annDirty = true; msg($("annMsg"), "已生成新 ID；保存后，之前关闭过公告的访客会重新看到。", "owner-msg--ok");
    });
    $("saveAnnBtn").addEventListener("click", saveAnnouncement);
    $("resetAnnBtn").addEventListener("click", function () { loadAnnouncement(true); });
    $("dialogOk").addEventListener("click", function () { closeConfirm(true); });
    $("dialogCancel").addEventListener("click", function () { closeConfirm(false); });
    if (dialog) dialog.addEventListener("cancel", function (e) { e.preventDefault(); closeConfirm(false); });
    window.addEventListener("beforeunload", function (e) {
      if (state.dirty || state.annDirty) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  function boot() {
    bindEvents();
    initAuth();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
