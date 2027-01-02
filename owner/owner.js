/* ============================================================================
 * 文件：owner/owner.js —— 站长中心交互脚本；仅 owner/index.html 加载（带 defer，执行时 DOM 已就绪，Firebase SDK 与 firebase-config.js 已先加载）。
 * 用途：/owner/ 的登录门、只读提示、总览卡片、文章增删改/发布/草稿、Markdown 预览、公告编辑、留言查看/删除、用户与玩家入口；主导航由 owner/owner-nav.js 另行渲染。
 * 依赖：浏览器全局 window.firebase（Auth，只用于登录与取 ID Token）、window.FIREBASE_CONFIG、window.SITE_OWNER_UID、window.BlogTime、window.SITE_ANNOUNCEMENT、
 *   window.OwnerWelcome、window.MMOwner、window.OwnerAdminNav、window.MMTransition；DOM：四个身份区块、总览卡片、文章列表/编辑器、公告表单、留言列表、
 *   #ownerDialog 确认框、所有带 data-md 的工具栏按钮。
 * 流程：等 Firebase 登录状态 → 未登录显示登录卡、非站长显示只读卡、站长才显示工作台；工作台默认「总览」，四张卡片分别读文章（POST /api/owner/blog/list）、
 *   公告（POST /api/owner/announcement/get）、留言（POST /api/feedback/list）、蜜罐（GET /api/honeypot/stats），各有 loading/成功/空/失败状态，卡片按钮一步切到对应标签；
 *   「文章」列表可筛选/搜索，新建或编辑进入编辑器（状态徽章 + rAF 节流的实时预览 + sticky 保存条）；「公告」编辑全站公告（主区文字/级别/链接，高级设置折叠），
 *   保存前实时预览，保存后外壳下次加载读新内容；「留言」读取/逐条删除（二次确认 + 结果提示）；「用户与玩家」进入统一皮肤的旧管理页。
 * 安全：前端只决定显示什么、请求什么；博客、公告、留言、蜜罐的全部读写都经站长后台接口，由后端校验站长身份与字段规则。前端隐藏与只读锁定只是体验层；
 *   后台请求只在 state.isOwner 为真且当前用户仍是真实站长时发出；
 *   退出/降权立即清空数据。后台 ID Token 只放 Authorization 请求头，不写入 URL、localStorage、页面或控制台。身份切换（state.epoch 自增）后在途异步响应一律丢弃。
 * 修改注意：改脚本后同步 owner/index.html 的 owner.js?v= 与 sw.js 的 CACHE_NAME（纯注释不递增）；错误提示不要直接输出英文异常。
 * ============================================================================ */
(function () {
  "use strict";

  // 站长后台 API 基地址（与旧留言箱、蜜罐看板、用户管理同一服务）；本页只拼出留言列表/删除与蜜罐统计路径。
  // 这是公开的前端地址，不是密钥；令牌只放 Authorization 请求头，不打印、不存储。
  var API_BASE = "https://maomao-admin-api.onrender.com";

  // 站长 UID 优先取 site-config.js 里的全局值；兜底值不会让普通账号通过，因为还要求 emailVerified === true。
  // 前端判断只是体验层，最终权限仍由 Firestore 规则与后台接口校验；不要为了方便放宽条件。
  var OWNER_UID = window.SITE_OWNER_UID || "33IOWRVpxVVJ7G8j5YI3DWdUjUE2";
  /**
   * document.getElementById 的简写。
   * @param {string} id 元素 id；@returns {HTMLElement|null} 找不到返回 null（调用处需自行判空）。
   */
  function $(id) { return document.getElementById(id); }
  // 二次确认对话框的四个固定节点，askConfirm() / closeConfirm() 与 bindEvents() 使用；
  // dialog 可能为 null（很老的浏览器没有原生 dialog 时改用统一页内 MMDialog.confirm）。
  var dialog = $("ownerDialog");
  var dialogText = $("dialogText");
  var dialogOk = $("dialogOk");
  var dialogCancel = $("dialogCancel");

  // 页面状态：集中放在一个对象里，避免散落的全局变量导致不同身份串数据。
  // user 当前用户；isOwner 是否站长且邮箱已验证；wasOwner 上一次回调是否站长（邮箱刚验证时不被“同一用户”早退吞掉）；
  // epoch 身份代数：每次身份变化自增，在途响应回来时代数不同就丢弃；
  // docs 文章数组（每项带 __id、__sort）；docsStatus idle/loading/ok/error；docsSeq 文章请求序号；
  // messages 留言数组、messagesStatus idle/loading/ok/error/forbidden、messagesError、messagesSeq、messagesAt；
  // hpTotal/hpToday/hpRecent/hpStatus/hpError/hpSeq 蜜罐总览数据与状态；
  // annSaved 已保存公告原文、annLoaded、annStatus、annError、annSeq、annDirty、annSaving、annExists（Firestore 是否已有文档）；
  // current 正在编辑的原文文档；editingSlug 正在编辑的文档 id；isNew 是否新建未保存；slugTouched 用户手改过 slug 否；
  // autoSlug 新建时的兜底 slug；dirty 文章表单未保存；saving 正在保存；activeTab 当前标签（overview/posts/ann/messages/people）；
  // confirmResolve 等待对话框结果的 Promise resolve；openedFromQuery 已因地址栏参数自动打开过的 slug（防止重复打开）。
  var state = {
    user: null,
    isOwner: false,
    wasOwner: false,
    epoch: 0,
    docs: [],
    docsStatus: "idle",
    docsError: "",
    docsSeq: 0,
    messages: [],
    messagesStatus: "idle",
    messagesError: "",
    messagesSeq: 0,
    messagesAt: 0,
    hpTotal: 0,
    hpToday: 0,
    hpRecent: [],
    hpStatus: "idle",
    hpError: "",
    hpSeq: 0,
    annSaved: null,
    annStatus: "idle",
    annError: "",
    annSeq: 0,
    annExists: false,
    current: null,
    editingSlug: null,
    isNew: false,
    slugTouched: false,
    autoSlug: "",
    dirty: false,
    saving: false,
    activeTab: "overview",
    annDirty: false,
    annSaving: false,
    confirmResolve: null,
    openedFromQuery: null
  };

  // auth 是 Firebase Auth 实例（initAuth() 里赋值）；booted 表示 SDK 已就绪、可以处理登录回调。
  var auth = null;
  var booted = false;

  // 工作台内置的九个标签（导航键与面板 id 一一对应：overview→tabOverview、posts→tabPosts…）。
  // 「访问记录」由共用组件 owner/visit-log.js 渲染，「全量请求」由 owner/edge-log.js 渲染；排行榜（/games/admin.html）与蜜罐（/owner/honeypot.html）是独立页面，不在这个数组里。
  var TABS = ["overview", "posts", "ann", "messages", "people", "visits", "requests", "security", "tokens"];

  /**
   * 把 Firebase 的英文错误码翻译成新手/站长能看懂的中文，绝不直接显示原始异常。
   * @param {*} err Firebase 异常或自定义错误（读取 err.code 或 err.message）
   * @param {string} [action] 正在做什么（如「保存文章」「保存公告」），用于权限错误时拼出「XX失败：…」
   * @returns {string} 中文提示；不认识的情况返回通用兜底文案（建议刷新或检查网络），本函数不抛异常。
   */
  function friendlyError(err, action) {
    var code = String((err && (err.code || err.message)) || "");
    // 常见登录错误码 → 中文文案：错误码来自 Firebase Auth（带 auth/ 前缀）；以后新增登录方式时在这里补条目。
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
    // 先精确匹配登录错误；下面按子串归类 Firestore 权限、网络等错误，因为不同 SDK 版本的 code 可能带额外前缀。
    if (authMap[code]) return authMap[code];
    // 权限被拒时按身份分别提示：没登录 → 登录已过期；登录了但不是站长 → 没有站长权限；是站长仍被拒 → 多半是字段/链接不符合规则或规则未更新。
    if (code.indexOf("permission-denied") >= 0 || code.indexOf("Missing or insufficient") >= 0) {
      if (!state.user) return "登录已过期，请重新登录后再试。";
      if (!state.isOwner) return "当前账号没有站长权限，无法修改内容。";
      return (action || "操作") + "失败：数据没有通过权限规则校验（请检查字段/链接格式，或规则未更新）。";
    }
    // 以下按子串匹配 Firestore / Auth 的常见错误：服务暂不可用、未认证、参数非法、不存在、操作太频繁、文档已存在。
    if (code.indexOf("unavailable") >= 0) return "网络暂时不可用，请稍后重试";
    if (code.indexOf("unauthenticated") >= 0) return "登录已过期，请重新登录";
    if (code.indexOf("invalid-argument") >= 0) return "填写的内容不符合要求，请检查后再保存";
    if (code.indexOf("not-found") >= 0) return "要操作的内容不存在了，请刷新列表";
    if (code.indexOf("resource-exhausted") >= 0) return "操作太频繁了，请稍等一会儿";
    if (code.indexOf("already-exists") >= 0) return "同名内容已经存在";
    return "操作没有成功，请稍后再试；如果一直失败，请刷新页面或检查网络";
  }

  /**
   * 给提示元素设置文本，并按需追加样式类。只有三个约定的提示元素（editorMsg、annMsg、loginMsg）会把 class 重置为 owner-msg，
   * 其它元素保持原有类不变（避免误清掉别的样式）。
   * @param {HTMLElement|null} el 目标元素；@param {string} text 要显示的文字（空值即清空）；@param {string} [cls] 追加的类，如 owner-msg--error。
   * @returns {void}；副作用：写 textContent 与 className。元素不存在时直接返回。
   */
  function msg(el, text, cls) {
    if (!el) return;
    el.textContent = text || "";
    el.className = (el.id === "editorMsg" || el.id === "annMsg" || el.id === "loginMsg") ? "owner-msg" + (cls ? " " + cls : "") : el.className;
  }

  /**
   * 设置留言页操作结果提示条的文本与状态色（成功/失败/中性）。
   * @param {HTMLElement|null} el 提示条元素（#msgNotice）；@param {string} text 文案；@param {string} [kind] "ok" / "error" / 空串。
   * @returns {void}；副作用：改 textContent 与 className（owner-msg--ok/--error）；元素为空时无操作。
   */
  function setNotice(el, text, kind) {
    if (!el) return;
    el.textContent = text || "";
    el.className = "owner-msg owner-msg--notice" + (kind ? " owner-msg--" + kind : "");
  }

  /**
   * HTML 转义：把 & < > " ' 五个字符换成实体，防止文章/公告里的文本被当成标签或属性执行。
   * @param {*} s 任意值（null/undefined 当空串）
   * @returns {string} 可以安全拼进 innerHTML 或属性值的字符串
   */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  /**
   * 链接地址白名单：仅允许 http(s)://、站内绝对路径 /、页内锚点 #、相对路径 ./ 或 ../；其它（例如 javascript:、data:）一律返回 #。
   * 用于 Markdown 预览里用户输入的链接与图片地址。
   * @param {string} u 原始地址；@returns {string} 安全的地址或 #。
   */
  function safeUrl(u) {
    u = String(u || "").trim();
    return /^(https?:\/\/|\/|#|\.\.?\/)/i.test(u) ? u : "#";
  }

  // 安全 Markdown → HTML：先转义全文，再套受控标签；原始 HTML/脚本一律当普通文字显示。
  // 支持标题、段落、加粗/斜体、行内代码、链接、图片、列表、引用、代码块、表格、分隔线。
  /**
   * 把站长输入的 Markdown 渲染为安全 HTML（仅用于实时预览；公开文章页由 blog/dynamic.js 自己的渲染器输出）。
   * @param {string} md Markdown 原文
   * @returns {string} HTML 字符串；调用方 renderPreview() 把它写进 #postPreview。
   * 安全：先对全文 esc()，之后只生成受控标签，所以原始 HTML 或脚本只会作为文字显示；链接/图片地址还要过 safeUrl()。
   * 支持：h1–h3 标题、段落、粗体/斜体、行内代码、图片、链接、列表、引用、代码围栏、表格、分隔线。
   */
  function renderMarkdown(md) {
    var lines = String(md || "").replace(/\r/g, "").split("\n"), out = [], para = [], list = null, items = [], code = false, buf = [], lang = "", i = 0, used = {};
    // 行内格式（段落、列表项、表格单元格、引用都会用）：先 esc 再依次替换行内代码、粗体、斜体、图片、链接。
    // 图片支持可选 title（正则里的 &quot; 是因为整段已先转义过）；外链补 target=_blank 与 rel=noopener；href 过 safeUrl。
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
    // 把攒起来的连续普通行合并成一个段落，并清空缓冲；只在有内容时输出。
    function flushP() { if (para.length) { out.push("<p>" + para.join(" ") + "</p>"); para = []; } }
    // 把当前列表（ul 或 ol）连同已收集的 li 输出，并重置列表状态；切换列表类型或遇到其它块级语法前都会调用。
    function flushList() { if (list) { out.push("<" + list + ">" + items.join("") + "</" + list + ">"); list = null; items = []; } }
    // 给 h2/h3 标题生成唯一锚点 id：小写、去 HTML 标签、非字母数字/汉字转连字符、去首尾连字符；
    // 空标题兜底为 section；重复时依次加 -2、-3…（used 记录用过的 id），保证目录/锚点不冲突。
    function slug(s) {
      var base = String(s).toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "") || "section";
      var id = base, n = 2; while (used[id]) id = base + "-" + n++; used[id] = true; return id;
    }
    // 逐行扫描；代码围栏内原样收进 buf 不解析 Markdown，其它行按块级语法优先顺序判断：围栏 → 空行 → 标题 → 列表 → 引用 → 分隔线 → 表格 → 普通段落。
    while (i < lines.length) {
      var raw = lines[i++];
      if (raw.trim().indexOf("```") === 0) {
        flushP(); flushList();
        // 围栏行（三个反引号开头）：先收尾段落和列表；开围栏进入代码模式并记住语言名，闭围栏输出 pre/code（语言标签也 esc）；未闭合时后面会按普通代码块收尾。
        if (!code) { code = true; lang = raw.trim().slice(3).trim(); buf = []; }
        else { out.push('<pre class="code-block"><span class="code-lang">' + esc(lang || "text") + '</span><code>' + esc(buf.join("\n")) + "</code></pre>"); code = false; buf = []; }
        continue;
      }
      // 代码模式中：保留代码原样（空白、缩进、特殊字符最后整体 esc），不做 Markdown 解析。
      if (code) { buf.push(raw); continue; }
      // 空行结束段落和列表；代码模式里的空行已被上一行接住。
      if (!raw.trim()) { flushP(); flushList(); continue; }
      var m = raw.match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        flushP(); flushList();
        // 标题：只认 1–3 个 #；h1 不放进目录；h2/h3 用 slug() 生成唯一 id 再输出，供目录锚点使用。
        var lv = m[1].length, text = inline(m[2]);
        if (lv >= 2) out.push("<h" + lv + ' id="' + slug(m[2]) + '">' + text + "</h" + lv + ">");
        else out.push("<h1>" + text + "</h1>");
        continue;
      }
      if (/^\s*([-*]|\d+\.)\s+/.test(raw)) {
        flushP();
        var ordered = /^\s*\d+\./.test(raw);
        // 列表：连续列表行收集成一个 ul 或 ol；有序（数字.）与无序切换时先 flushList() 输出上一组，避免两种列表混进同一个标签。
        if (list !== (ordered ? "ol" : "ul")) { flushList(); list = ordered ? "ol" : "ul"; }
        items.push("<li>" + inline(raw.replace(/^\s*([-*]|\d+\.)\s+/, "")) + "</li>");
        continue;
      }
      if (/^>\s?/.test(raw)) {
        flushP(); flushList();
        var q = [];
        while (i <= lines.length && /^>\s?/.test(lines[i - 1] || "")) { q.push(inline((lines[i - 1] || "").replace(/^>\s?/, ""))); i++; }
        // 引用：把连续以 > 开头的行合并成一个 blockquote，每行一个 p（引用里也可以有多段）；用 i-1 回看是因为上一轮已经取走了当前行。
        out.push("<blockquote><p>" + q.join("</p><p>") + "</p></blockquote>");
        continue;
      }
      // 分隔线：独立一行的三个及以上连字符（前后可有空白）转成 hr。
      if (/^-{3,}\s*$/.test(raw)) { flushP(); flushList(); out.push("<hr>"); continue; }
      if (/^\|.*\|\s*$/.test(raw) && i < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i])) {
        flushP(); flushList();
        var head = raw.replace(/^\||\|$/g, "").split("|").map(function (c) { return inline(c.trim()); });
        // 表格：当前行是 |...| 且下一行是分隔线（至少三个 -，可带 : 对齐符）才认定为表格；
        // 表头、分隔行与后续数据行按 | 拆格，每格走 inline()；表格外包 .table-wrap 让窄屏可以横向滚动。
        i++; var rows = [];
        while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i++].replace(/^\||\|$/g, "").split("|").map(function (c) { return inline(c.trim()); })); }
        out.push('<div class="table-wrap"><table><thead><tr>' + head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>");
        continue;
      }
      // 普通文本行：过行内格式后加入段落缓冲，等空行、块级语法或文末时再由 flushP() 合并成段。
      para.push(inline(raw));
    }
    flushP(); flushList();
    // 文末收尾：冲掉最后的段落和列表；若围栏一直没闭合，剩余 buf 按普通代码块输出。
    if (code) out.push('<pre class="code-block"><code>' + esc(buf.join("\n")) + "</code></pre>");
    return out.join("\n");
  }

  // 取设备本地日期 YYYY-MM-DD，仅在 BlogTime 没加载时作为新建文章默认日期的兜底。@returns {string}
  function localDate() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  // 时间相关统一走 /blog/blog-time.js（北京时间、旧 date-only 兼容、阅读时长）
  // 以下 5 个薄封装把时间规则统一委托给 blog-time.js（window.BlogTime）：
  // dateLabel 显示文案；dateToInput 回填 datetime-local；dateFromInput 归一化待保存值；nowInput 新建默认北京时间；fmtTime 格式化 Firestore 更新时间戳。
  // BlogTime 缺失时分别退回原始值或空串，不让页面直接崩。
  /** 生成发布时间显示文案（有时间为 YYYY-MM-DD HH:mm，旧 date-only 为 YYYY-MM-DD）。@param {string} v 日期文本；@returns {string} 展示文案，BlogTime 缺失时退回原值或“未填日期”；不抛异常。 */
  function dateLabel(v) { return window.BlogTime ? window.BlogTime.label(v) : String(v || "未填日期"); }
  /** 把保存值转成 datetime-local 可显示的值（旧 date-only 补 00:00）。@param {string} v 日期文本；@returns {string} 控件值，BlogTime 缺失时返回空串。 */
  function dateToInput(v) { return window.BlogTime ? window.BlogTime.toInputValue(v) : ""; }
  /** 把 datetime-local 的值归一化成保存格式 YYYY-MM-DDTHH:mm（按北京时间）。@param {string} v 控件值；@returns {string} 归一化结果，无效输入为空串（由 validatePost 拦下并提示）。 */
  function dateFromInput(v) { return window.BlogTime ? window.BlogTime.fromInputValue(v) : String(v || ""); }
  /** 新建文章的默认发布时间（北京时间、分钟级）。@returns {string} YYYY-MM-DDTHH:mm；BlogTime 缺失时退回设备本地日期。 */
  function nowInput() { return window.BlogTime ? window.BlogTime.nowInputValue() : localDate(); }
  /** 把 Firestore 时间戳（如 updatedAt）格式化成北京时间 YYYY-MM-DD HH:mm，用于列表的「更新于」展示。@param {object|Date|number|string} ts 任意支持的时间值；@returns {string} 文案，无法解析或 BlogTime 缺失时为空串。 */
  function fmtTime(ts) { return window.BlogTime ? window.BlogTime.formatTimestamp(ts) : ""; }
  /**
   * 取一篇文章的排序时间戳（毫秒），用于站长中心列表「最近修改优先」。
   * @param {object} p Firestore 文章数据（可能带 updatedAt 时间戳或 date 字符串）
   * @returns {number} 毫秒数；没有可用时间时返回 0（排最后），不抛异常。
   * 优先用 updatedAt 的 toMillis()；try/catch 防止不完整对象抛错，否则退回 Date.parse(date)。
   */
  function sortMs(p) {
    try {
      if (typeof p.updatedAt === "number" && isFinite(p.updatedAt)) return p.updatedAt;
      if (typeof p.updatedAt === "string") { var u = Date.parse(p.updatedAt); if (!isNaN(u)) return u; }
      if (p.updatedAt && p.updatedAt.toMillis) return p.updatedAt.toMillis();
    } catch (e) {}
    var d = Date.parse(p.date || ""); return isNaN(d) ? 0 : d;
  }

  // ---------- 登录 / 身份状态 ----------
  /**
   * 按身份切换四个互斥视图的显隐：只让 name 对应的区块显示（其余 hidden=true）。
   * @param {"ownerLoading"|"ownerLogin"|"ownerReadonly"|"ownerWork"} name 目标区块 id
   * @returns {void}；副作用：改四个 section 的 hidden 属性（owner.css 的 [hidden] 规则带 display:none !important 保证生效）。
   */
  function setView(name) {
    ["ownerLoading", "ownerLogin", "ownerReadonly", "ownerWork"].forEach(function (id) { $(id).hidden = id !== name; });
    // 页面大标题「站长中心」只在真实站长工作台显示；登录卡/普通用户提示/加载态都不显示后台标题，
    // 直接访问 /owner/ 的普通用户只会看到一张友好的提示卡与「回首页」按钮，不会看到半截后台。
    var head = $("ownerHead"); if (head) head.hidden = name !== "ownerWork";
    // 登录卡/只读提示/工作台这些身份视图切换后，让刚显示的内容轻淡入一次。
    // 初始的加载占位不另加动画（整页进入已有公共 mmPageIn）；过渡脚本尚未加载或用户减弱动效时直接保持可见，不阻塞登录判断。
    if (name !== "ownerLoading") {
      var next = $(name), T = window.MMTransition;
      if (next && T && typeof T.fadeIn === "function") T.fadeIn(next);
    }
  }

  /**
   * 用全站公共的淡出→改 DOM→淡入助手，缺少脚本/旧浏览器时直接执行 mutate（保持原功能可用）。
   * 公共 swap 会按同一元素只保留最后一次未完成的回调；隐藏元素或减弱动效时同步执行，不留下透明或不可点的界面。
   * @param {HTMLElement|null} el 要淡出的容器；@param {Function} mutate 在淡出到最暗时同步修改界面；@returns {void}
   */
  function swapOrRun(el, mutate) {
    var T = window.MMTransition;
    if (!T || typeof T.swap !== "function" || !el) { mutate(); return; }
    T.swap(el, mutate);
  }

  // 只应在用户主动点击登录（Google / GitHub / 邮箱提交）时调用：通知 js/owner-welcome.js 的 OwnerWelcome.arm() 下一次登录成功要播欢迎动画。
  // 刷新页面时 SDK 自动恢复登录不会调用这里；模块缺失或抛错都静默忽略，不影响登录。@returns {void}
  function armWelcome() {
    // 只在用户主动点登录时调用；是否播放由共享模块按站长 UID + 邮箱验证再判断
    try { if (window.OwnerWelcome && window.OwnerWelcome.arm) window.OwnerWelcome.arm(); } catch (e) {}
  }

  /**
   * 用弹窗方式发起 Google 登录。
   * @param {HTMLButtonElement} btn 被点击的按钮（登录期间禁用防连点）
   * @returns {void}；副作用：禁用/恢复按钮，成功由 onAuthStateChanged 接管视图切换；失败把中文错误写进 #loginMsg。
   * armWelcome() 必须在发起登录前调用，让欢迎模块知道这是用户主动登录。
   */
  function bindLogin(btn) {
    btn.disabled = true;
    armWelcome();
    auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).then(function () {
      btn.disabled = false;
    }).catch(function (err) {
      btn.disabled = false; msg($("loginMsg"), friendlyError(err), "owner-msg--error");
    });
  }

  // ---------- 状态徽章（编辑器 / 公告 / 留言） ----------
  /**
   * 统一设置编辑器状态徽章与旁边的纯文字状态。
   * @param {string} kind 状态键：new/draft/published/saved/dirty/saving/error（决定徽章圆点与浅底色）
   * @param {string} text 徽章短文案（如「草稿」「有未保存的修改」「保存中…」）
   * @param {string} [detail] 徽章右侧的补充说明（如「仅站长可见」）
   * @returns {void}；副作用：改 #editorBadge 的 data-state/textContent 与 #editorState.textContent。
   */
  function setEditorStatus(kind, text, detail) {
    var b = $("editorBadge"), s = $("editorState");
    if (b) { b.setAttribute("data-state", kind); b.textContent = text || ""; }
    if (s) s.textContent = detail || "";
  }
  /**
   * 设置公告状态徽章（#annBadge）。
   * @param {string} kind saved/dirty/saving/error；@param {string} text 徽章文案
   * @returns {void}；副作用：改 #annBadge 的 data-state/textContent。
   */
  function setAnnStatus(kind, text) {
    var b = $("annBadge");
    if (b) { b.setAttribute("data-state", kind); b.textContent = text || ""; }
  }
  /**
   * 设置留言页状态徽章（#msgBadge）。
   * @param {string} kind loading/ok/error；@param {string} text 徽章文案
   * @returns {void}；副作用：改 #msgBadge 的 data-state/textContent。
   */
  function setMsgBadge(kind, text) {
    var b = $("msgBadge");
    if (b) { b.setAttribute("data-state", kind); b.textContent = text || ""; }
  }

  // ---------- 站长后台接口（只读留言 / 删留言 / 蜜罐统计） ----------
  /**
   * 带 Firebase ID Token 请求站长专用后台接口（只在 state.isOwner 且当前 Firebase 用户仍为真实站长时才会发请求）。
   * @param {string} path 以 /api/ 开头的路径（如 /api/feedback/list）
   * @param {string} method HTTP 方法（GET 或 POST）
   * @param {*} [body] 需要 JSON 请求体时传入对象；GET 请求请省略（不发送 body）
   * @returns {Promise<Response>} fetch 的响应；未登录/非站长/已退出时 reject 一个带 code 的对象（no-user / not-owner），
   *   由调用方用 apiErrorText() 翻成中文。ID Token 只放 Authorization 请求头，不写 URL、不写存储、不打印。
   * @throws {object} {code:"no-user"|"not-owner"} —— 非 Error 实例的轻量对象，调用方统一 catch。
   */
  function apiFetch(path, method, body) {
    var user = auth && auth.currentUser;
    if (!user) return Promise.reject({ code: "no-user" });
    if (!state.isOwner) return Promise.reject({ code: "not-owner" });
    var epoch = state.epoch;
    return user.getIdToken().then(function (tk) {
      // 取令牌期间身份可能已变化（退出/降权/换号）：再次确认后才发请求，且令牌绝不离开本请求头。
      if (!state.isOwner || epoch !== state.epoch || !auth.currentUser) throw { code: "not-owner" };
      var headers = { "Authorization": "Bearer " + tk };
      var init = { method: method, headers: headers, cache: "no-store" };
      if (body !== undefined) { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
      return fetch(API_BASE + path, init);
    });
  }
  /**
   * 调用站长后台 JSON 接口并解析响应体（POST 为主，ID Token 只放 Authorization 头）。
   * @param {string} path 以 /api/ 开头的接口路径；@param {string} method HTTP 方法；@param {*} [body] 可选 JSON 请求体
   * @returns {Promise<object>} 2xx 时返回解析后的对象（空响应按空对象）；失败时 reject {code:"http-<状态码>"|"bad-json", server?:服务端中文错误}。
   * 副作用：发起一次网络请求；不写本地存储、不打印令牌。调用方仍用 apiErrorText() 转成中文提示。
   */
  function apiJson(path, method, body) {
    return apiFetch(path, method, body).then(function (res) {
      return res.text().then(function (txt) {
        var data = null, parseFailed = false;
        if (txt) {
          try { data = JSON.parse(txt); } catch (e) { parseFailed = true; }
        }
        if (!res.ok) {
          var err = { code: "http-" + res.status };
          if (data && typeof data.error === "string" && data.error) err.server = data.error;
          throw err;
        }
        if (parseFailed || (data !== null && typeof data !== "object")) throw { code: "bad-json" };
        return data || {};
      });
    });
  }
  /**
   * 把后台接口请求失败翻成中文提示（不显示英文异常、不包含任何令牌或服务端内部细节）。
   * @param {*} e catch 到的错误（apiFetch 的 {code} 或 http-状态码/bad-json）；@param {string} [action] 动作名（如「读取留言」）
   * @returns {string} 中文提示。
   */
  function apiErrorText(e, action) {
    var code = String((e && e.code) || "");
    if (code === "no-user" || code === "not-owner") return "登录状态已变化，请重新登录站长账号后再试。";
    if (code === "http-401") return "登录状态已过期，请重新登录站长账号后再试。";
    if (code === "http-403") return "当前账号没有权限（仅站长可用）。";
    if (code === "http-429") return "操作太频繁，请稍后再试。";
    if (code === "bad-json") return (action || "操作") + "失败：返回的数据格式不正确，请稍后再试。";
    if (code.indexOf("http-") === 0) {
      // 400/409/503 等业务错误由后端返回中文说明（已受长度限制）；其余状态仍用通用提示，避免暴露内部细节。
      if (e && typeof e.server === "string" && e.server && e.server.length <= 160) return e.server;
      return (action || "操作") + "失败：后台服务暂时不可用，请稍后再试。";
    }
    return (action || "操作") + "失败：暂时连不上后台服务，请检查网络后重试。";
  }
  /**
   * 把留言/蜜罐记录里的时间值格式化成北京时间「YYYY-MM-DD HH:mm」；缺失或无法解析时给出可读回退。
   * @param {string|number|Date|object} v ISO 字符串、毫秒时间戳、Date 或 Firestore Timestamp；@returns {string} 展示文案。
   */
  function formatMsgTime(v) {
    if (v === null || v === undefined || v === "") return "时间未知";
    if (typeof v === "object" && typeof v.toDate === "function") { try { v = v.toDate(); } catch (e) {} }
    var d = v instanceof Date ? v : new Date(v);
    if (isNaN(d.getTime())) return String(v);
    try {
      return new Intl.DateTimeFormat("zh-CN", {
        timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false
      }).format(d);
    } catch (e) { return d.toLocaleString("zh-CN"); }
  }

  // ---------- 清空敏感数据（退出 / 降权 / 换号） ----------
  /**
   * 把工作台里已加载的文章/公告/留言/蜜罐数据和表单内容全部清空，并把总览卡片复位为未加载态。
   * @returns {void}；副作用：改 state 字段与多个 DOM 节点的 textContent/value/hidden；不发任何请求。
   * 用途：未登录、普通用户、退出或身份切换时调用，确保旧数据不在隐藏的 DOM 里残留。
   */
  function clearSensitiveData() {
    state.docs = []; state.docsStatus = "idle"; state.docsError = ""; state.docsSeq++;
    state.messages = []; state.messagesStatus = "idle"; state.messagesError = ""; state.messagesAt = 0; state.messagesSeq++;
    state.hpTotal = 0; state.hpToday = 0; state.hpRecent = []; state.hpStatus = "idle"; state.hpError = ""; state.hpSeq++;
    state.annSaved = null; state.annStatus = "idle"; state.annError = ""; state.annSeq++; state.annExists = false;
    state.annDirty = false; state.annSaving = false;
    state.current = null; state.editingSlug = null; state.isNew = false; state.slugTouched = false; state.autoSlug = "";
    state.dirty = false; state.saving = false; state.openedFromQuery = null;
    var setText = function (id, text) { var el = $(id); if (el) el.textContent = text; };
    var setVal = function (id, val) { var el = $(id); if (el) el.value = val; };
    // 总览卡片复位
    setText("ovPostsTotal", "—"); setText("ovPostsSplit", ""); setText("ovPostsMeta", "");
    setText("ovAnnEnabled", "—"); setText("ovAnnMeta", ""); setText("ovAnnText", ""); setText("ovMsgCount", ""); setText("ovMsgNum", "—");
    setText("ovHpTotal", "—"); setText("ovHpToday", "—"); setText("ovHpRecent", "");
    setText("ovUpdatedAt", "最后更新：—");
    var ovHpList = $("ovHpList"); if (ovHpList) ovHpList.textContent = "";
    var ovAnnTextEl = $("ovAnnText"); if (ovAnnTextEl) ovAnnTextEl.classList.remove("is-expanded");
    var ovAnnToggleEl = $("ovAnnToggle"); if (ovAnnToggleEl) { ovAnnToggleEl.hidden = true; ovAnnToggleEl.setAttribute("aria-expanded", "false"); ovAnnToggleEl.textContent = "展开全文"; }
    ["ovPostsState", "ovAnnState", "ovMessagesState", "ovHpState"].forEach(function (id) {
      var el = $(id); if (el) { el.setAttribute("data-state", "loading"); el.textContent = "正在读取…"; }
    });
    var ol = $("ovMsgList"); if (ol) ol.textContent = "";
    var lv = $("ovAnnLevel"); if (lv) { lv.textContent = "—"; lv.className = "owner-badge"; }
    // 文章列表 / 编辑器
    var pl = $("postsList"); if (pl) pl.textContent = "";
    setText("postCount", ""); var pe = $("postsEmpty"); if (pe) { pe.hidden = true; pe.textContent = ""; }
    ["pTitle", "pSlug", "pTags", "pSummary", "pCover", "pContent", "pDate"].forEach(function (id) { setVal(id, ""); });
    var pr = $("postPreview"); if (pr) { pr.hidden = true; pr.textContent = ""; }
    var pvEmpty = $("previewEmpty"); if (pvEmpty) pvEmpty.hidden = false;
    setText("summaryCount", "0/300"); setText("wordCount", "");
    setText("editorMsg", ""); setText("slugHint", "小写字母、数字和连字符；保存后不能修改。");
    setText("editorTitle", "新建文章");
    var pw = $("publishBtn"); if (pw) pw.textContent = "发布";
    ["unpublishBtn", "deleteBtn", "viewPostLink"].forEach(function (id) { var el = $(id); if (el) el.hidden = true; });
    var slugEl = $("pSlug"); if (slugEl) slugEl.readOnly = false;
    var pfl = $("postForm"); if (pfl && pfl.reset) pfl.reset();
    var pf = $("postEditor"); if (pf) pf.hidden = true;
    var plv = $("postListView"); if (plv) plv.hidden = false;
    var ms = $("statusFilter"); if (ms) ms.value = "all"; var mt = $("typeFilter"); if (mt) mt.value = "all"; var ps = $("postSearch"); if (ps) ps.value = "";
    setEditorStatus("new", "新文章", "");
    // 公告
    setVal("aText", ""); setVal("aId", "");
    var ae = $("aEnabled"); if (ae) ae.checked = false;
    var al = $("aLevel"); if (al) al.value = "normal";
    var ap = $("aPages"); if (ap) ap.value = "all";
    var np = $("annLinkRows"); if (np) np.textContent = "";
    var apv = $("annPreview"); if (apv) { apv.textContent = ""; apv.className = "owner-ann-preview"; }
    setText("annPreviewHint", ""); setText("aTextCount", "已输入 0 字"); setText("annMsg", "");
    var ad = $("annAdvanced"); if (ad) ad.open = false;
    setAnnStatus("saved", "已保存");
    // 留言
    var ml = $("msgList"); if (ml) ml.textContent = "";
    var me = $("msgEmpty"); if (me) me.hidden = true;
    setText("msgNotice", ""); if ($("msgNotice")) $("msgNotice").className = "owner-msg owner-msg--notice";
    setMsgBadge("loading", "正在读取…");
    // 全量请求日志面板独立维护数据：退出/降权时通知组件清空内存与表格，避免旧日志残留。
    try { if (window.MMEdgeLog && typeof window.MMEdgeLog.reset === "function") window.MMEdgeLog.reset(); } catch (e) {}
  }

  // ---------- 标签与导航 ----------
  /**
   * 把标签键转成面板元素 id：overview→tabOverview、posts→tabPosts、ann→tabAnn…。
   * @param {string} tab 标签键；@returns {string} 面板 id。
   */
  function panelIdFor(tab) { return "tab" + tab.charAt(0).toUpperCase() + tab.slice(1); }
  /**
   * 从地址栏推导站长登录后应打开的初始标签：带 ?post= 时打开文章（随后自动打开该文章编辑器）；
   * 带 ?tab=posts|ann|messages|people|visits 时打开对应标签；其它一律总览。
   * @returns {string} 标签键（TABS 之一）。
   */
  function tabFromLocation() {
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return "overview"; }
    if (q.get("post")) return "posts";
    var t = q.get("tab");
    if (t === "posts" || t === "ann" || t === "messages" || t === "people" || t === "visits" || t === "requests" || t === "security" || t === "tokens") return t;
    return "overview";
  }
  /**
   * 不带动画地立即显示某个标签面板（登录完成后的初始布局用；避免加载瞬间闪动）。
   * @param {string} tab 标签键；@returns {void}；副作用：设置各面板 hidden 与 state.activeTab。
   */
  function showPanelImmediate(tab) {
    state.activeTab = tab;
    TABS.forEach(function (t) { var panel = $(panelIdFor(t)); if (panel) panel.hidden = t !== tab; });
  }
  /**
   * 告诉统一导航组件当前高亮哪个标签（不触发页面跳转）。
   * @param {string} tab 标签键；@returns {void}；OwnerAdminNav 缺失时静默忽略。
   */
  function syncNavActive(tab) {
    try { if (window.OwnerAdminNav && typeof window.OwnerAdminNav.setActive === "function") window.OwnerAdminNav.setActive(tab); } catch (e) {}
  }
  /**
   * 把某栏记已读（owner-nav.js v4）：只在对应列表/看板成功加载且该栏正在显示时调用；
   * 乐观清零该栏角标并让服务端记录已读时间；失败静默恢复，不打扰页面。
   * @param {"messages"|"visits"} section 栏目键；@returns {Promise<boolean>|null}；组件缺失时返回 null。
   */
  function markNavRead(section) {
    try { if (window.OwnerAdminNav && typeof window.OwnerAdminNav.markRead === "function") return window.OwnerAdminNav.markRead(section); } catch (e) {}
    return null;
  }
  /**
   * 用户切换标签后把地址栏同步为 ?tab=…（去掉一次性的 ?post= 与 ?focus=，保留其它参数与 hash）；
   * 用 history.replaceState 不新增历史记录，刷新页面时仍停在同一个标签。
   * @param {string} tab 标签键；@returns {void}；副作用：改地址栏查询串（不重新加载页面）。
   */
  function syncUrlTab(tab) {
    if (!window.history || typeof history.replaceState !== "function") return;
    try {
      var q = new URLSearchParams(location.search);
      q.delete("post"); q.delete("focus");
      if (tab === "overview") q.delete("tab"); else q.set("tab", tab);
      var qs = q.toString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    } catch (e) {}
  }
  /**
   * 切到某个标签后按需补拉数据：文章加载失败时重试；公告读取失败时重试；留言还没加载或上次失败时自动读取；
   * 总览总是按当前 state 重绘一遍。forbidden（401/403）不自动重试，交给「刷新留言」按钮让站长主动再试。
   * @param {string} tab 标签键；@returns {void}；可能触发只读网络请求（仅在 state.isOwner 时）。
   */
  function onTabShown(tab) {
    if (!state.isOwner) return;
    if (tab === "overview") renderOverview();
    if (tab === "posts" && state.docsStatus === "error") loadPosts();
    if (tab === "ann" && state.annStatus === "error") loadAnnouncement(false);
    if (tab === "messages") {
      if (state.messagesStatus === "idle" || state.messagesStatus === "error") loadMessages(false);
      else if (state.messagesStatus === "ok") markNavRead("messages"); // 已加载过留言：切回/重复点当前栏也记已读
    }
    // 访问记录由共用组件按需加载：只有真站长本人切到这个标签时才发列表/统计请求。
    if (tab === "visits") {
      try { if (window.MMVisitLog && typeof window.MMVisitLog.activate === "function") window.MMVisitLog.activate(); } catch (e) {}
    }
    // 全量请求由独立组件按需加载：只有真站长本人切到这个标签时才向后台查询边缘请求日志。
    if (tab === "requests") {
      try { if (window.MMEdgeLog && typeof window.MMEdgeLog.activate === "function") window.MMEdgeLog.activate(); } catch (e) {}
    }
    // 2026-12-31：安全设置与 API Token 面板按需加载；同样只在真站长切到该标签时由组件用当前 ID Token 取数。
    if (tab === "security") {
      try { if (window.MMOwnerSecurity && typeof window.MMOwnerSecurity.activate === "function") window.MMOwnerSecurity.activate(); } catch (e) {}
    }
    if (tab === "tokens") {
      try { if (window.MMOwnerApiTokens && typeof window.MMOwnerApiTokens.activate === "function") window.MMOwnerApiTokens.activate(); } catch (e) {}
    }
  }
  /**
   * 切换标签的界面状态（不处理未保存确认，那由 switchTab 做）。
   * @param {string} tab 目标标签（TABS 之一）
   * @returns {void}；副作用：立即更新 state.activeTab、导航高亮与地址栏，待 #ownerPanels 淡出到最暗再更新面板 hidden、
   *   淡入新内容，随后 onTabShown() 按需补拉数据。
   * 对同一个 #ownerPanels 连续 swap 时，公共助手会取消上一次定时器并丢弃较早的 applyPanels，所以快速连点只会显示最后选中的标签；
   * 缺少 MMTransition 时同步完成，不会留下透明或不可点的界面。
   */
  function goTab(tab) {
    state.activeTab = tab;
    var panels = $("ownerPanels");
    function applyPanels() {
      TABS.forEach(function (t) { var panel = $(panelIdFor(t)); if (panel) panel.hidden = t !== tab; });
    }
    if (!panels) { applyPanels(); } else { swapOrRun(panels, applyPanels); }
    syncNavActive(tab);
    syncUrlTab(tab);
    onTabShown(tab);
  }
  /**
   * 用户点击导航/按钮时切标签：处理文章编辑器未保存、公告未保存的二次确认后再 goTab。
   * @param {string} tab 目标标签；已在当前标签时直接 resolve(true)。
   * @returns {Promise<boolean>} 真正切换/留在目标标签 resolve(true)；用户在确认框点了取消 resolve(false)。
   * 副作用：可能弹出确认框；若离开编辑器会先 leaveEditor()（清 dirty 标记）。
   */
  function switchTab(tab) {
    if (tab === state.activeTab) return Promise.resolve(true);
    var editing = !$("postEditor").hidden;
    if (editing && state.dirty) {
      return askConfirm("文章还有未保存的修改，切换页面会丢掉它们。确定切换吗？", "丢弃修改").then(function (ok) {
        if (!ok) return false;
        state.dirty = false; leaveEditor(); goTab(tab); return true;
      });
    }
    if (state.activeTab === "ann" && state.annDirty) {
      return askConfirm("公告还有未保存的修改，离开公告页会丢掉它们。确定离开吗？", "丢弃修改").then(function (ok) {
        if (!ok) return false;
        state.annDirty = false;
        if (editing) leaveEditor();
        goTab(tab); return true;
      });
    }
    if (editing) leaveEditor();
    goTab(tab);
    return Promise.resolve(true);
  }
  /**
   * 总览/导航的「写新文章」入口：先切到文章标签（处理未保存确认），成功后再打开空白编辑器。
   * @returns {void}；副作用：可能弹确认框、切标签并 openNew()。
   */
  function startNewPost() {
    switchTab("posts").then(function (ok) { if (ok) openNew(); });
  }

  // ---------- 登录 / 身份状态 ----------
  /**
   * 根据 Firebase 登录用户切换页面身份视图（auth.onAuthStateChanged 的回调）。
   * @param {object|null} user Firebase User 或 null（退出）
   * @returns {void}；只负责显示/隐藏与加载数据，不返回值。
   * 站长判定：uid 必须严格等于 OWNER_UID，且 emailVerified === true（邮箱验证过）；二者缺一只显示只读提示。
   * 副作用：写身份文案、清空或重载数据；每次身份变化 state.epoch 自增，使在途响应失效；
   *   站长进入时按地址栏决定初始标签（默认总览），并行读取文章、公告、留言与蜜罐统计。
   */
  function enterIdentity(user) {
    if (!booted) return;
    var prevUser = state.user;
    state.user = user || null;
    // 身份判定：UID 匹配只是第一步，还必须邮箱已验证；state.isOwner 是所有编辑/删除/后台请求的前置条件。
    var uidOk = !!(user && user.uid === OWNER_UID);
    // 统一走 site-config.js 的 MMOwner.isOwner（UID 相等 + emailVerified === true）；无该助手时保持同款严格兜底。
    state.isOwner = !!(window.MMOwner && window.MMOwner.isOwner ? window.MMOwner.isOwner(user) : (uidOk && user && user.emailVerified === true));
    // 同一站长可能会因为 token 刷新/重新校验触发多次 onAuthStateChanged；
    // 只有“上一次也是站长、这次仍是同一站长”时才保持当前页面不动，避免正在编辑的文章被收起或丢改动。
    // 上一次不是站长时不能早退，否则同一账号邮箱刚验证通过后不会进入工作台。
    if (user && prevUser && prevUser.uid === user.uid && state.wasOwner && state.isOwner) return;
    state.wasOwner = state.isOwner;
    // 身份已变化：作废所有在途请求（旧响应回来时会因 epoch 不一致被丢弃）。
    state.epoch++;
    // 情况一：未登录（主动退出或会话过期）。清掉 isOwner 与已加载内容，恢复三个登录按钮可点，清空登录提示，只显示登录卡。
    if (!user) {
      state.isOwner = false; state.dirty = false;
      clearSensitiveData();
      ["ownerGoogle", "ownerGithub", "ownerEmailBtn"].forEach(function (id) { var b = $(id); if (b) b.disabled = false; });
      ownerAuthBusy = false;
      setOwnerLoginMode("password");
      msg($("loginMsg"), "");
      setView("ownerLogin"); return;
    }
    // 情况二：已登录但不是「UID 匹配且邮箱已验证」的站长。清空后台数据，只显示友好的中文提示卡（无任何后台表单/数据/入口）。
    if (!state.isOwner) {
      clearSensitiveData();
      var who = $("readonlyWho");
      if (who) who.textContent = uidOk && !user.emailVerified
        ? "你登录的是站长账号，但邮箱还没有验证完成；验证邮箱后才能进入后台。"
        : "当前登录：" + (user.email || user.displayName || "已登录账号") + "。这里是站长自留地，只有站长本人可以进入。";
      setView("ownerReadonly"); return;
    }
    // 情况三：确认站长。重置旧内容 → 写身份条 → 显示工作台 → 按地址栏决定初始标签（默认总览）→ 并行加载四块数据。
    clearSensitiveData();
    $("workWho").textContent = "站长：" + (user.displayName || user.email || "已登录");
    $("workWhoSub").textContent = "邮箱已验证 · 只在这里编辑，其他页面保持只读";
    setView("ownerWork");
    var startTab = tabFromLocation();
    showPanelImmediate(startTab);
    syncNavActive(startTab);
    // 直接带 ?tab=visits 打开时，访问记录组件按需加载；其它标签不触发它的请求。
    if (startTab === "visits") {
      try { if (window.MMVisitLog && typeof window.MMVisitLog.activate === "function") window.MMVisitLog.activate(); } catch (e) {}
    }
    if (startTab === "requests") {
      try { if (window.MMEdgeLog && typeof window.MMEdgeLog.activate === "function") window.MMEdgeLog.activate(); } catch (e) {}
    }
    if (startTab === "security") {
      try { if (window.MMOwnerSecurity && typeof window.MMOwnerSecurity.activate === "function") window.MMOwnerSecurity.activate(); } catch (e) {}
    }
    if (startTab === "tokens") {
      try { if (window.MMOwnerApiTokens && typeof window.MMOwnerApiTokens.activate === "function") window.MMOwnerApiTokens.activate(); } catch (e) {}
    }
    // 四块数据并行读取，各自维护 loading/ok/error 状态并重绘总览与对应面板；全部是真实请求，不写假数据。
    loadPosts();
    loadAnnouncement(false);
    loadMessages(false);
    loadHoneypot();
  }

  /**
   * 初始化 Firebase：校验 SDK 与配置是否存在 → 复用或创建 Firebase App → 取得 Auth 实例 → 订阅登录状态。
   * @returns {void}；失败时把中文提示写进 #ownerLoading 并停在加载视图；成功设置 booted，之后由 enterIdentity 接管。
   * 副作用：firebase.initializeApp、auth.onAuthStateChanged；不主动发起登录。
   */
  function initAuth() {
    // SDK 或配置缺失（离线、被拦截、脚本加载失败）时不能假装已登录：直接把加载卡改成中文错误，请用户刷新。
    // 这里用 textContent 覆盖是安全的：错误文案是固定的，不含用户输入。
    if (!window.firebase || !window.FIREBASE_CONFIG) {
      $("ownerLoading").textContent = "Firebase 没有加载成功，请刷新页面再试。";
      return;
    }
    try {
      // 若页面已有默认 App 就复用，避免重复初始化报错；初始化失败（配置非法等）同样停在加载视图并提示刷新。
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
      auth = firebase.auth();
    } catch (e) {
      $("ownerLoading").textContent = "登录服务初始化失败，请刷新页面再试。";
      return;
    }
    booted = true;
    // 订阅登录状态变化（登录成功、退出、Token 刷新、邮箱验证状态变化都会回调）；首次注册时也会异步回调一次当前用户。
    auth.onAuthStateChanged(function (user) {
      enterIdentity(user);
    });
  }

  // ---------- 文章列表 ----------
  /**
   * 通过站长接口 POST /api/owner/blog/list 读取全部文章（含草稿），排好序后存进 state.docs 并渲染列表与总览。
   * @returns {Promise<Array>} 成功 resolve 归一化并按修改时间新→旧排序的文章数组（每项带 __id 与 __sort）；失败或过期 resolve []。
   * 副作用：更新 state.docsStatus/docsError 与 #postCount、渲染 #postsList 与总览文章卡片；成功后调用 openFromQuery() 处理 ?post=<slug> 自动打开；
   *   失败把中文提示写进 #editorMsg 与 #postsEmpty。请求序号 docsSeq 与身份代数 epoch 保证只接受最新一次、当前身份的响应。
   * 返回文章由后端按站长身份或 scope 校验后读出（含草稿）；前端只负责排序与显示。
   */
  function loadPosts() {
    if (!state.isOwner || !auth) return Promise.resolve([]);
    var epoch = state.epoch, seq = ++state.docsSeq;
    state.docsStatus = "loading"; state.docsError = "";
    $("postCount").textContent = "正在加载文章…";
    renderOverview();
    return apiJson("/api/owner/blog/list", "POST", {}).then(function (data) {
      if (epoch !== state.epoch || seq !== state.docsSeq) return [];
      var arr = [];
      // 每篇文章转成普通对象；额外挂 __id（文档 id，即 slug）和 __sort（排序时间戳），不改接口返回的数据。
      (Array.isArray(data.posts) ? data.posts : []).forEach(function (item) {
        var d = item || {};
        d.__id = d.id || d.slug || "";
        d.__sort = sortMs(d);
        arr.push(d);
      });
      // 站长列表固定按「更新时间新→旧」排（b - a 降序）；与公开博客的排序规则无关。
      arr.sort(function (a, b) { return b.__sort - a.__sort; });
      state.docs = arr; state.docsStatus = "ok";
      renderPosts();
      renderOverview();
      openFromQuery();
      return arr;
    }).catch(function (err) {
      if (epoch !== state.epoch || seq !== state.docsSeq) return [];
      // 读取失败：清空计数，把翻译后的中文错误显示在编辑器提示区、空列表位置与总览卡片。
      var why = apiErrorText(err, "读取文章列表");
      state.docsStatus = "error"; state.docsError = why;
      $("postCount").textContent = "";
      msg($("editorMsg"), why, "owner-msg--error");
      $("postsEmpty").hidden = false;
      $("postsEmpty").textContent = "文章加载失败：" + why;
      renderOverview();
      return [];
    });
  }

  // 博客卡片/文章页的「编辑 / 改时间」会带 ?post=<slug>（改时间再加 &focus=date）打开这里：
  // 等文章列表加载完后自动进入该文章编辑；focus=date 时把焦点放到时间输入框并滚动到可见位置。
  /**
   * 处理地址栏的快捷入口 ?post=<slug>[&focus=date]（博客卡片/文章页的「编辑 / 改时间」会带过来）。
   * @returns {void}；没有 post 参数直接返回。副作用：找到文章后调用 openEdit() 进入编辑；focus=date 时延迟滚动并聚焦 #pDate。
   * 用 state.openedFromQuery 防止同一 slug 重复打开（loadPosts 重载后不会再强行打断正在进行的编辑）。
   */
  function openFromQuery() {
    // 老浏览器可能没有 URLSearchParams：解析失败就当作没有快捷参数，不影响正常使用。
    var q;
    try { q = new URLSearchParams(location.search); } catch (e) { return; }
    // 只有带 ?post=<slug> 才自动打开；普通进入 /owner/ 只显示总览/列表。
    var slug = q.get("post"); if (!slug) return;
    if (state.openedFromQuery === slug) return;
    var p = state.docs.filter(function (x) { return x.__id === slug; })[0];
    // slug 不存在（文章已删除或输错）：只在计数位置提示，不打开编辑器。
    if (!p) { $("postCount").textContent = "没有找到这篇文章：" + slug; return; }
    // 记下已自动打开过的 slug，随后即使列表刷新也不会再次强行进入编辑。
    state.openedFromQuery = slug;
    openEdit(p.__id);
    // 「改时间」入口额外带 &focus=date：等编辑器渲染完（延时 180ms，约两帧）再滚动到 #pDate 并聚焦，让键盘/手机直接弹出日期时间选择。
    if (q.get("focus") === "date") {
      setTimeout(function () {
        var f = $("pDate");
        if (!f) return;
        try { f.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {}
        f.focus();
      }, 180);
    }
  }

  /**
   * 按当前筛选条件重新渲染站长中心的文章列表卡片（数据来自 state.docs）。
   * @returns {void}；副作用：清空并重建 #postsList、更新 #postCount 文案、切换 #postsEmpty 空状态。
   * 筛选规则：状态（all / published 已发布 / draft 草稿）、类型（all / article / essay）、搜索词（标题或 slug 包含，不区分大小写）；条件之间是「且」关系。
   * 卡片全部用 createElement/textContent 写入（标题与标签来自数据库，不能当 HTML 解析）；只有已发布文章才有「查看」链接。
   */
  function renderPosts() {
    var list = $("postsList");
    list.innerHTML = "";
    var status = $("statusFilter").value, type = $("typeFilter").value;
    var q = ($("postSearch").value || "").trim().toLowerCase();
    // 先过滤出可见文章：三个条件依次判断，任一不满足就排除。
    var visible = state.docs.filter(function (p) {
      // 状态筛选：published 只留已发布，draft 只留草稿；p.published 缺失按假（草稿）处理。
      if (status === "published" && !p.published) return false;
      if (status === "draft" && p.published) return false;
      if (type !== "all" && p.type !== type) return false;
      if (q && (String(p.title || "").toLowerCase().indexOf(q) < 0 && String(p.slug || "").toLowerCase().indexOf(q) < 0)) return false;
      return true;
    });
    // 逐篇创建卡片：左侧信息区（标题、状态/类型/标签徽标、时间与 slug），右侧操作区（编辑、查看、删除）。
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
      // 元信息：发布时间用 BlogTime.label() 统一展示；有 updatedAt 时再附「更新于」；slug 缺失退回文档 id。
      meta.textContent = dateLabel(p.date) + " · slug：" + (p.slug || p.__id) + (p.updatedAt && fmtTime(p.updatedAt) ? " · 更新于 " + fmtTime(p.updatedAt) : "");
      info.appendChild(h); info.appendChild(badges); info.appendChild(meta);
      var acts = document.createElement("div"); acts.className = "owner-post-actions";
      var edit = document.createElement("button"); edit.type = "button"; edit.className = "owner-btn owner-btn--small"; edit.textContent = "编辑";
      // 编辑按钮：点击直接进入该文章的编辑视图（传入的是不可变的文档 id __id）。
      edit.addEventListener("click", function () { openEdit(p.__id); });
      acts.appendChild(edit);
      // 已发布的文章才有公开地址可看：新窗口打开动态文章页 /blog/post.html?slug=...，rel=noopener 防止新窗口操作本页。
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
    // 计数始终显示总数；筛选后可见数变少时额外附上「当前显示 N 篇」。
    $("postCount").textContent = "共 " + state.docs.length + " 篇" + (visible.length !== state.docs.length ? "，当前显示 " + visible.length + " 篇" : "");
    // 只有一篇都没有时才显示空状态提示；有文章但筛选结果为空由计数说明，不显示空状态（避免误以为没有文章）。
    $("postsEmpty").hidden = state.docs.length > 0;
    $("postsEmpty").textContent = state.docs.length ? "" : "还没有文章。点右上角「新建文章」写第一篇吧。";
  }

  // ---------- 编辑器 ----------
  /**
   * 把标题转成网址 slug 的建议值：先去音标（NFD 分解再删组合符，如 é → e），转小写，非 a-z0-9 的连续字符换成一个连字符，去首尾连字符，最长 81。
   * @param {string} title 文章标题（可含中文，中文会被移除，只剩英文字母数字）
   * @returns {string} 建议 slug；可能为空串（纯中文标题），调用方会用 state.autoSlug 兜底。
   */
  function slugify(title) {
    return String(title || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 81);
  }
  /**
   * 把标签输入框的文本拆成去重后的标签数组。
   * @param {string} v 用户输入（英文逗号、中文逗号或任意空白分隔）
   * @returns {string[]} 去空、去重（保留第一次出现的顺序）后的标签；最多数量由 validatePost() 检查（10 个）。
   */
  function parseTags(v) {
    var seen = {};
    return String(v || "").split(/[,，\s]+/).map(function (x) { return x.trim(); }).filter(function (x) {
      if (!x || seen[x]) return false; seen[x] = true; return true;
    });
  }
  /**
   * 切换编辑/预览模式（主要给 <=900px 的手机/平板用；宽屏由 CSS 两栏并排，忽略这个类）。
   * @param {boolean} preview true=预览，false=编辑
   * @returns {void}；副作用：切换 #editorLayout 的 owner-preview-mode 类、两个模式按钮的 is-active 与 aria-pressed；进入预览时立即 renderPreview()。
   */
  function setEditorMode(preview) {
    var layout = $("editorLayout");
    layout.classList.toggle("owner-preview-mode", !!preview);
    $("modeEditBtn").classList.toggle("is-active", !preview); $("modeEditBtn").setAttribute("aria-pressed", preview ? "false" : "true");
    $("modePreviewBtn").classList.toggle("is-active", !!preview); $("modePreviewBtn").setAttribute("aria-pressed", preview ? "true" : "false");
    if (preview) renderPreview();
  }
  /**
   * 刷新实时预览与计数：把正文 Markdown 用 renderMarkdown() 转成安全 HTML 写入 #postPreview，空则显示 #previewEmpty；
   * 同时更新摘要字数 #summaryCount 与阅读时长 #wordCount。
   * @returns {void}；副作用：改 #postPreview.innerHTML 与隐藏态、两个计数文案；不写数据库。打开编辑器、切换预览或工具栏插入后同步调用。
   */
  function renderPreview() {
    var html = renderMarkdown($("pContent").value);
    $("postPreview").innerHTML = html;
    $("postPreview").hidden = !html;
    $("previewEmpty").hidden = !!html;
    $("summaryCount").textContent = $("pSummary").value.length + "/300";
    $("wordCount").textContent = window.BlogTime ? window.BlogTime.readingLabel($("pContent").value) : "阅读时长计算中";
  }
  // 输入时用 requestAnimationFrame 把 Markdown 预览合并到下一帧（schedulePreview），不每个按键都同步重排整篇。
  // 长文连续输入/粘贴时只渲染最后一帧的内容，避免卡顿；打开编辑器和切换「预览」仍用同步 renderPreview（立即看到结果）。
  var previewRaf = 0;
  /**
   * 安排下一帧刷新预览（同一帧内多次调用只渲染一次）。
   * @returns {void}；副作用：通过 requestAnimationFrame（或 16ms setTimeout 兜底）稍后调用 renderPreview()。
   */
  function schedulePreview() {
    if (previewRaf) return;
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    previewRaf = raf(function () { previewRaf = 0; renderPreview(); });
  }
  /**
   * 根据「是否新建 / 是否已发布」刷新编辑器里按钮与字段的状态（幂等，不依赖 DOM 初始值）。
   * @returns {void}；副作用：切换 #pSlug 只读、#deleteBtn/#viewPostLink/#unpublishBtn 的 hidden、#publishBtn 文案、#slugHint 说明、#viewPostLink 的 href。
   * 关键规则：已保存文章 slug 锁定（防重复文章）；已发布文章仍显示发布按钮但文案改成「保存修改」，避免误以为必须先取消发布才能改时间。
   */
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
  // 标记文章表单有未保存修改：置 state.dirty 并更新状态徽章；用于离开、切换标签、退出登录与关闭页面前的提醒。副作用：写 #editorBadge/#editorState。
  function markDirty() {
    state.dirty = true;
    setEditorStatus("dirty", "有未保存的修改", "离开或刷新前会先问你");
  }
  /**
   * 打开「新建文章」编辑器：清空并重置表单，填好默认值（类型 article、发布时间为当前北京时间、临时 slug），进入编辑视图。
   * @returns {void}；副作用：改多个输入值、state 字段与 DOM 显隐，最后聚焦标题并平滑滚动到编辑器顶部。
   * autoSlug 是按 UTC 时间戳生成的兜底 slug：中文标题无法转成英文字母时，避免 slug 为空导致校验失败；
   * 输入标题会触发 slugify 覆盖它，直到用户手动改过 slug（slugTouched）。
   */
  function openNew() {
    // 重置编辑上下文：新建没有原文文档、没有 slug；slugTouched=false 表示 slug 仍跟随标题自动生成。
    state.current = null; state.editingSlug = null; state.isNew = true; state.slugTouched = false;
    // 兜底 slug：取 UTC 时间的 YYYYMMDDHHmmss（去掉了连字符、冒号与 T），例如 post-20261225...，保证唯一可用。
    state.autoSlug = "post-" + new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
    // 先重置整张表单，再显式清空关键字段并写默认值（日期用 nowInput() 取当前北京时间，精确到分钟）；下面把 dirty/saving 复位，刷新锁定态/预览并显示编辑器。
    $("postForm").reset();
    $("pTitle").value = ""; $("pSlug").value = ""; $("pType").value = "article"; $("pDate").value = nowInput();
    $("pTags").value = ""; $("pSummary").value = ""; $("pCover").value = ""; $("pContent").value = "";
    $("editorTitle").textContent = "新建文章";
    $("editorMsg").textContent = ""; setEditorStatus("new", "新文章 · 未保存", "还没保存到草稿或发布");
    state.dirty = false; state.saving = false;
    setLockState(); setEditorMode(false); renderPreview();
    // 列表 ↔ 编辑器是同一标签内的两个视图。#tabPosts 淡出到最暗时再互换 hidden，然后淡入编辑器。
    // 焦点和滚动必须放在切换完成之后，否则 pTitle 还在隐藏的编辑器里无法聚焦；快速连点由同一个 #tabPosts 的 swap 只保留最后一次。
    swapOrRun($("tabPosts"), function () {
      $("postListView").hidden = true; $("postEditor").hidden = false;
      $("pTitle").focus(); $("postEditor").scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }
  /**
   * 打开已有文章的编辑视图（从列表的编辑按钮、或 openFromQuery 自动入口调用）。
   * @param {string} id 文章文档 id（即 slug，对应 state.docs 里的 __id）；找不到则直接返回。
   * @returns {void}；副作用：把原文回填到表单（时间走 BlogTime.toInputValue）、更新 state（current/editingSlug/isNew=false/slugTouched=true）、
   *   重置 dirty/saving、刷新按钮锁定态与预览、显示编辑器并滚动到顶部。
   */
  function openEdit(id) {
    // 从已加载的 state.docs 找文档，不额外请求网络；以文档 id（__id）为准而不是 slug 字段。
    var p = state.docs.filter(function (x) { return x.__id === id; })[0];
    if (!p) return;
    // 记录当前原文与文档 id；已有文章 slug 一律视为「用户已定」（slugTouched=true），新建文章才会自动生成；随后回填全部字段。
    state.current = p; state.editingSlug = p.__id; state.isNew = false; state.slugTouched = true;
    $("pTitle").value = p.title || ""; $("pSlug").value = p.slug || p.__id; $("pType").value = p.type === "essay" ? "essay" : "article";
    // 时间回填：旧 date-only 的 date 在日期控件里显示为当天 00:00（BlogTime.toInputValue）；解析失败时用当前北京时间兜底。
    $("pDate").value = dateToInput(p.date) || nowInput(); $("pTags").value = (Array.isArray(p.tags) ? p.tags : []).join(", ");
    $("pSummary").value = p.summary || ""; $("pCover").value = p.cover || ""; $("pContent").value = p.content || "";
    $("editorTitle").textContent = "编辑文章";
    $("editorMsg").textContent = "";
    if (p.published) setEditorStatus("published", "已发布", "公开可见 · 改完点「保存修改」");
    else setEditorStatus("draft", "草稿", "仅站长可见 · 发布后博客才显示");
    state.dirty = false; state.saving = false;
    setLockState(); setEditorMode(false); renderPreview();
    // 与新建文章相同：淡出列表、切到已回填的编辑视图后再淡入并聚焦标题；无过渡助手/减弱动效时 swapOrRun 会同步切好，逻辑不分叉。
    swapOrRun($("tabPosts"), function () {
      $("postListView").hidden = true; $("postEditor").hidden = false;
      $("pTitle").focus(); $("postEditor").scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }
  /**
   * 离开编辑器回到文章列表视图：清空编辑上下文与 dirty 标记，隐藏 #postEditor、显示 #postListView，并把焦点还给「新建文章」按钮。
   * @returns {void}；副作用：改 state.current/editingSlug/isNew/dirty 与 DOM 显隐/焦点；不保存、不删除任何数据（是否确认由 askBack 等调用方先处理）。
   */
  function leaveEditor() {
    state.dirty = false; state.current = null; state.editingSlug = null; state.isNew = false;
    // 状态先同步清掉，淡出期间调用方（如切换标签/退出）仍能立即看到“已离开编辑器”；只有 DOM 显隐、清提示和还焦点在淡出后执行。
    // 反复返回/打开都作用在 #tabPosts，由公共 swap 丢弃过期回调；减弱动效或缺少 MMTransition 时同步完成，绝不留在透明状态。
    swapOrRun($("tabPosts"), function () {
      $("postEditor").hidden = true; $("postListView").hidden = false;
      $("editorMsg").textContent = "";
      var nb = $("newPostBtn");
      if (nb && nb.offsetParent !== null) nb.focus();
      else if ($("ovNewPostBtn")) $("ovNewPostBtn").focus();
    });
  }
  /**
   * 点击「返回文章列表」时的处理：没有未保存修改直接离开；有改动先 askConfirm 二次确认，用户同意才 leaveEditor()。
   * @returns {void}；副作用：可能弹出确认框并离开编辑器；不会自动保存。
   */
  function askBack() {
    if (!state.dirty) { leaveEditor(); return; }
    askConfirm("有还没保存的修改，返回列表会丢掉这些修改。确定离开吗？", "离开").then(function (ok) { if (ok) leaveEditor(); });
  }

  /**
   * 保存前的全部表单校验（novalidate 后由这里负责，服务端规则另有约束）。
   * @returns {string} 第一条错误的中文提示；全部通过返回空串。
   * 规则与契约：标题非空且 <=120 字；slug 匹配 ^[a-z0-9][a-z0-9-]{0,80}$（小写字母/数字开头，后面可跟小写、数字、连字符，最长 81）；
   * 正文非空；摘要 <=300 字；标签 <=10 个；发布时间经 BlogTime.fromInputValue 归一化后必须是 YYYY-MM-DDTHH:mm；
   * 封面可选，填了只能以 http(s):// 或 / 开头（防 javascript: 等协议）；已保存文章不允许改 slug（与 setLockState 的只读锁定双保险）。
   */
  function validatePost() {
    var title = $("pTitle").value.trim(), slug = $("pSlug").value.trim(), content = $("pContent").value;
    var summary = $("pSummary").value.trim(), tags = parseTags($("pTags").value), cover = $("pCover").value.trim();
    // datetime-local 的值是不带时区的字符串（按北京时间理解）；dateFromInput 归一化后再校验格式，非法返回空串。
    var date = $("pDate").value;
    // 先读并修剪输入，再按「必填 → 长度/格式 → 业务规则 → 发布时间 → 封面 URL → slug 锁定」顺序校验，遇到第一个问题就返回。
    if (!title) return "标题不能为空";
    if (title.length > 120) return "标题最多 120 个字";
    // slug 必须是小写字母或数字开头，后接 0–80 个 a-z0-9 或连字符：保证能安全用作 Firestore 文档 id 与 /blog/<slug>/ 路径。
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) return "Slug 只能用小写字母、数字和连字符，最长 81 个字符";
    if (!content.trim()) return "正文不能为空";
    if (summary.length > 300) return "摘要最多 300 个字";
    if (tags.length > 10) return "标签最多 10 个";
    var normalizedDate = dateFromInput(date);
    if (!normalizedDate || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalizedDate)) return "请选择正确的发布日期和时间";
    // 以后不再把无依据的 00:00 当发布时间：新建文章/改过日期的文章不允许停在 T00:00；只有恰好当前北京时间就是 00:00 的新建默认值，或旧 date-only 未改日期时例外。
    // 旧 date-only 数据只做兼容：只有原文档本来就只有日期、且这次没改日期输入框时，才允许按旧格式保留（savePost 同样处理）。
    var originalDateOnly = !state.isNew && state.current && typeof state.current.date === "string" && !/[T ]\d{2}:\d{2}/.test(state.current.date);
    var legacyDateOnlyUnchanged = !!(originalDateOnly && date === dateToInput(state.current.date));
    if (/T00:00$/.test(normalizedDate) && !legacyDateOnlyUnchanged && normalizedDate !== nowInput()) return "发布时间请精确到分钟，不要停在 00:00";
    if (cover && !/^(https?:\/\/|\/)/.test(cover)) return "封面 URL 只能是 http(s):// 或 / 开头的站内路径";
    // 非新建文章禁止改 slug：文档 id 是文章的永久身份，改地址会造成重复文章与旧链接失效。
    if (!state.isNew && slug !== state.editingSlug) return "已保存的文章不能修改 slug";
    return "";
  }
  /**
   * 保存/删除进行中时统一禁用或恢复四个操作按钮，防止重复提交。
   * @param {boolean} on true=禁用，false=恢复
   * @returns {void}；副作用：改 #saveDraftBtn、#publishBtn、#unpublishBtn、#deleteBtn 的 disabled（不存在的按钮跳过）。
   */
  function setSaving(on) {
    state.saving = on;
    ["saveDraftBtn", "publishBtn", "unpublishBtn", "deleteBtn"].forEach(function (id) { var b = $(id); if (b) b.disabled = on; });
  }
  /**
   * 保存文章（新建或更新）到站长接口 POST /api/owner/blog/save（后端 Admin SDK 写 blog_posts/<slug>，字段与旧版一致）。
   * @param {boolean} published true=发布/保持发布，false=保存为草稿或取消发布
   * @param {string} [label] 成功后状态与提示里的动作名（如「发布成功」「已保存修改」「已取消发布（转为草稿）」）；缺省按 published 取文案
   * @returns {void}；副作用：校验失败在 #editorMsg 显示中文错误；保存中禁用按钮并把状态徽章设为「保存中…」；
   *   成功后更新 state、重新加载列表、锁定 slug、刷新预览与按钮，徽章显示「已保存/已发布/已保存修改」；失败恢复按钮、徽章显示「保存失败」并写中文提示。
   *   请求体只含可编辑字段（slug/title/type/date/tags/summary/cover/content/published）；createdAt 由后端保留原值，updatedAt 由后端写服务器时间戳。
   */
  function savePost(published, label) {
    // saving 标志防重入：即使按钮被绕过（键盘连按）也不会并发写两份；校验不通过只提示，不改状态。
    if (state.saving) return;
    if (!state.isOwner) { msg($("editorMsg"), "当前账号没有站长权限，无法修改内容。", "owner-msg--error"); return; }
    var err = validatePost();
    if (err) { msg($("editorMsg"), err, "owner-msg--error"); return; }
    var title = $("pTitle").value.trim(), slug = $("pSlug").value.trim();
    var tags = parseTags($("pTags").value), cover = $("pCover").value.trim();
    var summary = $("pSummary").value.trim(), content = $("pContent").value;
    var dateInput = $("pDate").value, date = dateFromInput(dateInput);
    // 旧 date-only 文章未改日期时保持原 date-only 字符串，避免把 00:00 写回线上；新建/改过日期一律写带分钟的 YYYY-MM-DDTHH:mm。
    var originalDate = state.current && typeof state.current.date === "string" ? state.current.date.trim() : "";
    if (!state.isNew && originalDate && !/[T ]\d{2}:\d{2}/.test(originalDate) && dateInput === dateToInput(originalDate)) date = originalDate;
    var type = $("pType").value === "essay" ? "essay" : "article";
    // 组装要写入的文档字段：date 已归一化为 YYYY-MM-DDTHH:mm（北京时间；旧 date-only 未改日期时例外保留）；published 为布尔；cover 只在有值时写入（空则不写）。
    var data = { title: title, slug: slug, type: type, date: date, tags: tags, summary: summary, content: content, published: !!published };
    if (cover) data.cover = cover;
    setSaving(true); setEditorStatus("saving", "保存中…", "正在写入后台，请稍等"); msg($("editorMsg"), "保存中…");
    // 新建前用已加载的文章列表检查文档 id 是否已存在，已存在就抛 already-exists（保持与旧版一致的中文提示）；已存在文章直接保存。
    // 注意判断与写入之间不是原子事务，并发靠后端最后写入生效（前端已用 saving 防重入）。
    var exists = state.isNew && state.docs.some(function (x) { return x.__id === slug; });
    var req = exists ? Promise.reject({ code: "already-exists" }) : apiJson("/api/owner/blog/save", "POST", data);
    // 后端整篇写入（createdAt 保留原值，updatedAt 写服务器时间戳）。
    req.then(function () {
      // 写成功：slug 从此锁定（isNew=false、slugTouched=true），清除 dirty；接着重新加载列表取回带服务器时间戳的新文档。
      state.isNew = false; state.editingSlug = slug; state.slugTouched = true; state.dirty = false;
      return loadPosts();
    // 列表刷新后用最新文档更新 state.current，再刷新按钮锁定态与预览，标题改为「编辑文章」并显示成功提示（提醒刷新博客即可看到最新内容）。
    }).then(function (arr) {
      state.current = (arr || state.docs).filter(function (x) { return x.__id === slug; })[0] || state.current;
      setLockState(); renderPreview();
      $("editorTitle").textContent = "编辑文章";
      setSaving(false);
      // 徽章短文案：发布成功→已发布；保存修改→已保存修改；取消发布→已取消发布；其余→草稿已保存。
      var shortBadge = published
        ? ((label === "已保存修改") ? "已保存修改" : "已发布")
        : ((label && label.indexOf("取消") >= 0) ? "已取消发布" : "草稿已保存");
      setEditorStatus("saved", shortBadge, published ? "已写入 Firestore · 刷新博客即可看到最新内容" : "草稿已保存 · 仅站长可见");
      msg($("editorMsg"), (label ? label + "。" : (published ? "发布成功。" : "草稿已保存。")) + "刷新博客即可看到最新内容。", "owner-msg--ok");
      renderOverview();
    }).catch(function (e) {
      setSaving(false);
      // 任何一步失败（写入、刷新）都恢复按钮；控制台留一行便于排查，界面只显示中文提示，不暴露英文堆栈。
      console.warn("[owner] post save failed:", (e && (e.code || e.message)) || "unknown");
      setEditorStatus("error", "保存失败", "修改还在表单里；看下方原因后重试");
      msg($("editorMsg"), e && e.code === "already-exists" ? friendlyError(e, "保存文章") : apiErrorText(e, "保存文章"), "owner-msg--error");
    });
  }

  /**
   * 从文章列表删除一篇文章：先 askConfirm 二次确认，同意后调用 POST /api/owner/blog/delete（slug 为文章文档 id）。
   * @param {string} id 文档 id（slug）；@param {string} title 提示里显示的文章名（缺省用 id）
   * @returns {void}；副作用：弹确认框；成功时若正编辑该篇先 leaveEditor()，再 loadPosts() 刷新列表并显示「已删除，正在刷新列表…」；
   *   失败把中文错误写到 #editorMsg。真正能否删除由后端鉴权与 scope 校验；删除不可恢复。
   */
  function askDelete(id, title) {
    askConfirm("确定删除《" + (title || id) + "》吗？删除后不能恢复。", "删除").then(function (ok) {
      if (!ok) return;
      if (!state.isOwner) return;
      // 用户已确认：按 slug 删除；删除不可恢复，此处不再二次确认。
      apiJson("/api/owner/blog/delete", "POST", { slug: id }).then(function () {
        // 若恰好正在编辑被删除的文章，先离开编辑器回到列表，避免继续编辑已不存在的文档。
        if (state.editingSlug === id) leaveEditor();
        loadPosts();
        $("postCount").textContent = "已删除，正在刷新列表…";
        if (state.user) $("postCount").setAttribute("role", "status");
      }).catch(function (e) { msg($("editorMsg"), apiErrorText(e, "删除文章"), "owner-msg--error"); });
    });
  }

  // ---------- Markdown 工具栏 ----------
  /**
   * 在正文 textarea 的光标/选区处插入一段 Markdown 语法（工具栏 [data-md] 按钮调用）。
   * @param {string} kind 语法类型：bold、heading、link、list、quote、code、table
   * @returns {void}；副作用：改 #pContent 的 value、把选区定位到插入内容之后并聚焦、markDirty()、renderPreview()。
   * 选区规则：有选中文字就用它替换片段中间；没有选区则填默认占位文案。表格是整块模板插入（不依赖选区）。
   */
  function insertMd(kind) {
    var ta = $("pContent"), start = ta.selectionStart, end = ta.selectionEnd, sel = ta.value.slice(start, end);
    // pre / post 是插在选区前后的标记，middle 默认是选中文字（各语法没选中时给占位文案）；表格例外：整块插在光标处，不替换选中内容。
    var pre = "", post = "", middle = sel;
    if (kind === "bold") { pre = "**"; post = "**"; middle = sel || "加粗文字"; }
    else if (kind === "heading") { pre = "## "; middle = sel || "小标题"; }
    else if (kind === "link") { pre = "["; post = "](https://)"; middle = sel || "链接文字"; }
    else if (kind === "list") { pre = "- "; middle = sel || "列表项"; }
    else if (kind === "quote") { pre = "> "; middle = sel || "引用内容"; }
    else if (kind === "code") { pre = "```js\n"; post = "\n```"; middle = sel || "// 代码"; }
    else if (kind === "table") { pre = "\n| 列1 | 列2 |\n| --- | --- |\n| 内容 | 内容 |\n"; middle = ""; post = ""; }
    // 用「光标前原文 + pre + middle + post + 光标后原文」重组文本，保持其余内容一字不动；插入后把光标放到新内容末尾，方便继续输入，同时标脏并刷新预览。
    ta.value = ta.value.slice(0, start) + pre + middle + post + ta.value.slice(end);
    var pos = start + pre.length + middle.length;
    ta.focus(); ta.selectionStart = ta.selectionEnd = pos;
    markDirty(); renderPreview();
  }

  // ---------- 公告 ----------
  // 与 firestore.rules 的 annOk 方向一致：整串校验，https:// 后必须有内容，不能有空格；空链接仍允许。
  /**
   * 校验公告链接地址（与 firestore.rules 的 annOk 方向一致，前端用于提前给出带行号的中文提示）。
   * @param {string} link 地址；空串视为允许（空行不保存）
   * @returns {boolean} 必须是 http:// 或 https:// 开头且后面紧跟非空白内容，或以 / 开头的站内路径且不含空白；其它返回 false。
   */
  function annLinkOk(link) {
    link = String(link || "");
    if (!link) return true;
    return /^(https?:\/\/\S+|\/\S*)$/.test(link);
  }
  // ===== 公告分级辅助（普通 / 紧急）=====
  // 为什么用 ID 前缀而不是新增 level 字段：线上 firestore.rules 的 annOk 严格限制字段白名单（keys().hasOnly(...)），
  // 不改规则、不写线上测试数据；所以把级别编码到规则本来就允许的 id 里：紧急公告 id 以 "urgent-" 开头。
  // 旧数据没有前缀一律按普通公告；若数据里已经有 level:"urgent"（只读兼容）也视为紧急。保存时绝不写 level。
  var URGENT_ID_PREFIX = "urgent-";
  /**
   * 判断一份公告数据是否紧急（只读判断，不修改数据）。
   * @param {object} a 公告对象
   * @returns {boolean} level === "urgent" 或 id 以 urgent- 开头（不区分大小写）时为 true。
   */
  function annIsUrgentData(a) {
    a = a || {};
    return a.level === "urgent" || /^urgent-/i.test(String(a.id || ""));
  }
  /**
   * 去掉公告 ID 的紧急前缀，得到「基础 ID」。用于切换普通/紧急时保留同一段随机 ID。
   * @param {string} id 原 ID
   * @returns {string} 不含开头 urgent- 的 ID（trim 后返回）。
   */
  function annBaseId(id) {
    return String(id || "").replace(/^urgent-/i, "").trim();
  }
  /**
   * 按级别给基础 ID 加上或去掉紧急前缀。基础 ID 为空时返回空串（让保存校验去报错）。
   * @param {string} base 基础 ID（不含前缀）
   * @param {boolean} urgent 是否紧急
   * @returns {string} 最终写入 #aId 的 ID；紧急时是 "urgent-" + base。
   */
  function annIdWithLevel(base, urgent) {
    base = String(base || "").trim();
    if (!base) return "";
    return urgent ? (URGENT_ID_PREFIX + base) : base;
  }
  // 读取兼容：优先 links 数组；旧文档没有 links 时用 link/linkText 当作一条。
  /**
   * 把公告文档或默认配置归一化成统一的链接数组。
   * @param {object} [a] 公告文档（可能含新字段 links，或旧字段 link 与 linkText）
   * @returns {Array<{url:string,text:string}>} 每条含 url 与非空字符串 text（无则空串）；优先新字段 links，没有时才用旧字段兼容为一条。
   * 纯函数，不修改入参；无效条目（缺 url 或类型不对）跳过。
   */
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
  // 自增序号用于生成唯一的输入框 id（annLinkUrl-N 与 annLinkText-N），让每行的 label for 对得上对应控件；只增不减，删行后不回收已用 id。
  var annLinkRowSeq = 0;
  /**
   * 取当前公告链接行的 DOM 数组（只含 .owner-link-row，过滤文本节点等）。
   * @returns {HTMLElement[]} 按页面顺序排列的行元素；每次直接读实时 DOM，不缓存，删除或新增后总是最新。
   */
  function getAnnLinkRows() {
    return Array.prototype.slice.call($("annLinkRows").children).filter(function (row) {
      return row && row.classList && row.classList.contains("owner-link-row");
    });
  }
  /**
   * 新建一条公告链接行（网址输入框 + 可选链接文字输入框 + 删除按钮）并追加到 #annLinkRows。
   * @param {{url?:string,text?:string}|null} [link] 初始值（旧数据回填或空白新行）
   * @param {boolean} [focus] 是否自动聚焦网址输入框（默认 true；回填已保存数据时传 false，避免页面加载抢焦点）
   * @returns {HTMLElement} 新建的 .owner-link-row 元素。
   * 副作用：改 DOM 并可能移动焦点；不写 state.annDirty（由调用方决定）。全部用 DOM API 创建、值用 .value 赋，不拼 HTML。
   */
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
  /**
   * 读取所有公告链接行的当前值（供预览与保存使用）。
   * @returns {Array<{row:HTMLElement,urlInput:HTMLInputElement,textInput:HTMLInputElement,url:string,text:string}>} 已 trim 的快照；保留控件引用，便于报错时聚焦。
   */
  function readAnnLinkRows() {
    return getAnnLinkRows().map(function (row) {
      var urlInput = row.querySelector(".owner-link-url"), textInput = row.querySelector(".owner-link-text");
      return { row: row, urlInput: urlInput, textInput: textInput, url: (urlInput.value || "").trim(), text: (textInput.value || "").trim() };
    });
  }
  // 更新公告文字计数文案 #aTextCount（已输入 N 字，按 JavaScript 字符串长度统计；公告不限字数，仅受 Firestore 文档大小限制）。
  function updateAnnTextCount() {
    $("aTextCount").textContent = "已输入 " + $("aText").value.length + " 字";
  }
  // 标记公告有未保存修改并同步状态徽章/字数/预览（公告文字输入、级别、链接行增删、换新 ID、启用开关、显示范围变化时调用）。
  function markAnnDirty() {
    state.annDirty = true;
    setAnnStatus("dirty", "有未保存的修改");
    updateAnnTextCount();
    annPreview();
  }
  /**
   * 按表单当前值重建公告前台效果预览（纯视觉，不写数据库、不发请求）。
   * @returns {void}；副作用：重写 #annPreview 的子节点与类名、设置 #annPreviewHint 文案。
   * 未启用或没有文字时显示「已关闭/不会显示」的离线占位（--off 类）；否则依次渲染「公告」胶囊、文字、所有合法且非空的链接
   * （链接文字为空显示「查看详情」，新窗口 rel=noopener）。无效链接不会出现在预览里（保存时才会被校验拦下并提示行号）。
   */
  function annPreview() {
    var box = $("annPreview"), hint = $("annPreviewHint");
    // 预览是 aria-hidden 的视觉检查区：用 inert 把其中链接移出 Tab 顺序，避免读屏隐藏区里出现可聚焦元素（P1-23）；
    // 旧浏览器不支持 inert 时，下面创建每个链接也手动 tabIndex=-1 兜底。
    if (box) box.inert = true;
    var text = $("aText").value.trim();
    var enabled = $("aEnabled").checked, pages = $("aPages").value;
    // 预览按所选级别显示不同徽标与说明；普通只出公告条，紧急才自动弹窗（且有 7 天冷却）。
    var urgent = $("aLevel").value === "urgent";
    var levelHint = urgent
      ? "当前为「紧急公告」：首次访问自动弹出一次（标题 + 最多 3 行摘要 + 查看详情 / 知道了），点右上角 ×、按 Esc、点遮罩或「知道了」都能关闭，全文在弹窗内可滚动。同一访客同一条只自动弹一次，且 7 天内最多被打扰一次；换新 ID 主要让公告条重新出现，冷却期内不会重复弹。"
      : "当前为「普通公告」：只在导航下方显示一行轻量公告条，访客点「查看详情」才看全文，绝不自动弹窗。";
    box.innerHTML = "";
    // 与前台一致：enabled 为假或文字为空时都不展示；预览用灰底占位提示说明原因。
    if (!enabled || !text) {
      box.className = "owner-ann-preview owner-ann-preview--off";
      box.textContent = "公告已关闭或没有文字，前台不会显示公告栏（当前级别：" + (urgent ? "紧急" : "普通") + "）。";
      hint.textContent = levelHint;
      return;
    }
    box.className = "owner-ann-preview";
    // 有效状态：用 DOM API 创建胶囊与文字节点（textContent，不拼 HTML）；链接逐条追加，第一条前用空格、之后用中点分隔。
    var pill = document.createElement("span"); pill.className = "owner-ann-preview-pill" + (urgent ? " owner-ann-preview-pill--urgent" : ""); pill.textContent = urgent ? "重要" : "公告"; box.appendChild(pill);
    var t = document.createElement("span"); t.textContent = text; box.appendChild(t);
    var links = readAnnLinkRows().filter(function (l) { return l.url && annLinkOk(l.url); });
    links.forEach(function (l, i) {
      box.appendChild(document.createTextNode(i === 0 ? " " : " · "));
      var a = document.createElement("a"); a.href = l.url; a.textContent = l.text || "查看详情"; a.target = "_blank"; a.rel = "noopener"; a.tabIndex = -1; box.appendChild(a);
    });
    hint.textContent = "保存后刷新页面生效；" + (pages === "home" ? "仅首页显示。" : "全站显示。") + levelHint + "（字体等细节以线上真实页面为准）";
  }
  /**
   * 用一份公告数据填充公告表单（作为编辑初始值，不写库）。
   * @param {object} [a] Firestore 文档或 site-config.js 的默认公告（字段：text、pages、enabled、id、links 或旧 link/linkText）
   * @returns {void}；副作用：重写各输入值、清空并重建链接行（没有链接时保留一个空白行方便输入）、重置 annDirty 并刷新计数与预览。
   * 兼容：enabled 缺省视为开启（仅当有文字才算开启）；pages 只认 home 与 all；id 缺失时用 ann-<时间36进制> 生成；
   *   旧文档没有 links 时用 link/linkText 当作一条。
   */
  function fillAnnouncement(a) {
    a = a || {};
    $("aText").value = a.text || "";
    var box = $("annLinkRows");
    while (box.firstChild) box.removeChild(box.firstChild);
    var links = annNormalizedLinks(a);
    if (!links.length) createAnnLinkRow(null, false);
    else links.forEach(function (l) { createAnnLinkRow(l, false); });
    // 默认开启（只有显式 enabled === false 才关）；没有文字时复选框不勾选，与前台「无文字不显示」一致。
    $("aPages").value = a.pages === "home" ? "home" : "all"; $("aEnabled").checked = a.enabled !== false && !!a.text;
    // 由 id 的 urgent- 前缀（或只读兼容的 level:"urgent"）恢复级别选择；ID 显示时规范化成带/不带前缀的形式。
    var savedId = a.id || ("ann-" + Date.now().toString(36));
    var urgent = annIsUrgentData(a);
    $("aLevel").value = urgent ? "urgent" : "normal";
    $("aId").value = annIdWithLevel(annBaseId(savedId), urgent) || savedId;
    updateAnnTextCount();
    state.annDirty = false; annPreview();
  }
  /**
   * 通过 POST /api/owner/announcement/get 读取当前公告并回填表单；文档不存在时退回 site-config.js 的 SITE_ANNOUNCEMENT 默认值。
   * @param {boolean} showMsg 是否在成功后显示「已重置为已保存的内容。」（重置按钮传 true，首次加载传 false）
   * @returns {Promise<void>}；副作用：写 state.annSaved / annExists / annStatus（总览据此显示「线上已保存」或「内置默认」）、
   *   回填表单并刷新总览公告卡片；失败在 #annMsg 写中文错误并把徽章设为「读取失败」。只读，不写数据库。
   *   请求序号 annSeq 与身份代数 epoch 保证较晚返回的旧响应被丢弃。
   */
  function loadAnnouncement(showMsg) {
    if (!state.isOwner || !auth) return Promise.resolve();
    var epoch = state.epoch, seq = ++state.annSeq;
    state.annStatus = "loading"; state.annError = "";
    renderOverview();
    return apiJson("/api/owner/announcement/get", "POST", {}).then(function (res) {
      if (epoch !== state.epoch || seq !== state.annSeq) return;
      // 有线上文档就以它为准（含站长刚保存的内容）；不存在（从未发布过公告）才用配置脚本里的默认公告。
      if (res && res.exists && res.announcement) {
        var d = res.announcement; state.annSaved = d; state.annExists = true; state.annStatus = "ok"; fillAnnouncement(d);
      } else {
        var fallback = window.SITE_ANNOUNCEMENT || {};
        state.annSaved = fallback; state.annExists = false; state.annStatus = "ok"; fillAnnouncement(fallback);
      }
      setAnnStatus("saved", state.annExists ? "已保存" : "内置默认");
      renderOverview();
      // 重置入口传 showMsg=true 才提示；首次加载不打扰用户。
      if (showMsg) msg($("annMsg"), "已重置为已保存的内容。");
    }).catch(function (e) {
      if (epoch !== state.epoch || seq !== state.annSeq) return;
      var why = apiErrorText(e, "读取公告");
      state.annStatus = "error"; state.annError = why;
      setAnnStatus("error", "读取失败");
      msg($("annMsg"), why, "owner-msg--error");
      renderOverview();
    });
  }
  /**
   * 校验并通过 POST /api/owner/announcement/save 保存公告（后端写 site_announcement/current：enabled、id、text、pages、links、updatedAt 及旧字段镜像 link/linkText；绝不写 level）。
   * @returns {void}；副作用：校验失败在 #annMsg 写中文错误（链接出错时聚焦对应网址框）；保存期间禁用 #saveAnnBtn/#resetAnnBtn 并把徽章设为「保存中…」；
   *   成功更新 state.annSaved、annExists、清除 annDirty、徽章「已保存」并刷新总览公告卡片；失败恢复按钮、徽章「保存失败」并显示中文错误。
   * 规则：ID 不能为空、最长 80（紧急公告的 urgent- 前缀也计入）、不能以空格开头；普通/紧急级别通过 id 前缀体现，数据里不新增字段（现有 Firestore 规则白名单严格）；
   *   每行链接必须过 annLinkOk，空网址行直接忽略；链接行号按所有行（含空行）计数；
   *   请求只发送白名单字段，第一条链接的镜像字段与 updatedAt 由后端生成；真正的写权限由后端校验，失败时显示中文提示。
   */
  function saveAnnouncement() {
    if (state.annSaving) return;
    if (!state.isOwner) { msg($("annMsg"), "当前账号没有站长权限，无法修改公告。", "owner-msg--error"); return; }
    var text = $("aText").value.trim();
    // 级别来自下拉框；最终 ID = 基础 ID +（紧急时）"urgent-" 前缀。先规范化只读输入，让站长看到真正保存的 ID。
    var urgent = $("aLevel").value === "urgent";
    var id = annIdWithLevel(annBaseId($("aId").value), urgent);
    $("aId").value = id;
    // 公告 ID：非空白开头、总长 1–80（含紧急前缀）；它决定访客本地记忆键与前台是否自动弹窗，格式错会让记忆/分级失效。
    if (!/^[^\s].{0,79}$/.test(id)) { msg($("annMsg"), "公告 ID 不能为空，最长 80 个字符（紧急公告的 urgent- 前缀也计入），且不能以空格开头。", "owner-msg--error"); return; }
    var rows = readAnnLinkRows(), links = [];
    // 逐行收集有效链接：空网址行直接跳过（不保存）；有网址则校验格式，错误提示里的行号 i+1 是按页面上所有行算的。
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].url) continue;
      if (!annLinkOk(rows[i].url)) {
        msg($("annMsg"), "第 " + (i + 1) + " 行链接格式不正确：只能填 https:// 开头的完整网址（例如 https://www.dizzylab.net），或站内 / 开头的路径（例如 /blog/），且不能有空格。", "owner-msg--error");
        rows[i].urlInput.focus(); return;
      }
      links.push({ url: rows[i].url, text: rows[i].text });
    }
    // 组装请求体：只含可编辑字段（links 数组）；旧字段 link/linkText 镜像与 updatedAt 由后端保存时生成。
    var data = { enabled: $("aEnabled").checked, id: id, text: text, pages: $("aPages").value === "home" ? "home" : "all", links: links };
    // 提交中禁用保存/重置按钮防重复点击并显示「保存中…」；成功后恢复按钮、更新 annSaved 并清除未保存标记，失败恢复按钮并显示中文错误。
    var btn = $("saveAnnBtn"), resetBtn = $("resetAnnBtn");
    state.annSaving = true;
    btn.disabled = true; if (resetBtn) resetBtn.disabled = true;
    setAnnStatus("saving", "保存中…");
    msg($("annMsg"), "保存中…");
    apiJson("/api/owner/announcement/save", "POST", data).then(function (res) {
      state.annSaving = false;
      btn.disabled = false; if (resetBtn) resetBtn.disabled = false;
      state.annDirty = false; state.annSaved = (res && res.announcement) || data; state.annExists = true; state.annStatus = "ok";
      setAnnStatus("saved", "已保存");
      renderOverview();
      msg($("annMsg"), "公告已保存为" + (urgent ? "紧急公告" : "普通公告") + "。刷新首页/博客页面即可看到新的公告。", "owner-msg--ok");
    }).catch(function (e) {
      state.annSaving = false;
      btn.disabled = false; if (resetBtn) resetBtn.disabled = false;
      setAnnStatus("error", "保存失败");
      console.warn("[owner] announcement save failed:", (e && (e.code || e.message)) || "unknown");
      msg($("annMsg"), apiErrorText(e, "保存公告"), "owner-msg--error");
    });
  }

  // ---------- 留言（站长后台接口，内嵌在总览与「留言」标签） ----------
  /**
   * 读取访客留言列表（POST /api/feedback/list，Bearer ID Token；与旧留言箱同一接口、同一字段：messages:[{id,name,ts,ip,text}]）。
   * @param {boolean} [manual] 是否用户主动点「刷新留言」（成功时在 #msgNotice 显示「留言已刷新。」；自动加载不打扰）
   * @returns {void}；副作用：置 state.messagesStatus=loading 并立即重绘留言页与总览卡片；成功后写 state.messages/messagesStatus=ok/at 并重绘；
   *   401/403 → messagesStatus="forbidden" + 中文原因；其它失败 → messagesStatus="error" + apiErrorText；旧响应（epoch/seq 不匹配）一律丢弃。
   *   只在 state.isOwner 时调用；未登录/普通用户不会触发本函数。
   */
  function loadMessages(manual) {
    if (!state.isOwner || !auth) return;
    var epoch = state.epoch, seq = ++state.messagesSeq;
    state.messagesStatus = "loading"; state.messagesError = "";
    if (manual) setNotice($("msgNotice"), "", "");
    renderMessages(); renderOverview();
    apiFetch("/api/feedback/list", "POST", {}).then(function (res) {
      if (epoch !== state.epoch || seq !== state.messagesSeq) return null;
      if (res.status === 401 || res.status === 403) {
        state.messagesStatus = "forbidden"; state.messages = [];
        state.messagesError = res.status === 401 ? "登录状态已过期，请重新登录站长账号后再试。" : "当前账号没有查看留言的权限（仅站长可用）。";
        renderMessages(); renderOverview(); return null;
      }
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json().catch(function () { throw { code: "bad-json" }; }).then(function (d) {
        if (epoch !== state.epoch || seq !== state.messagesSeq) return;
        if (!state.isOwner) return;
        state.messages = (d && Array.isArray(d.messages) ? d.messages : []).filter(function (m) { return m && typeof m === "object"; });
        state.messagesStatus = "ok"; state.messagesError = ""; state.messagesAt = Date.now();
        renderMessages(); renderOverview();
        if (manual) setNotice($("msgNotice"), state.messages.length ? "留言已刷新。" : "留言已刷新，目前没有留言。", "ok");
        // 只有「留言」标签正在显示时才算已读；总览页后台预加载留言不标记（避免只进总览就把留言角标清掉）。
        if (state.activeTab === "messages") markNavRead("messages");
      });
    }).catch(function (e) {
      if (epoch !== state.epoch || seq !== state.messagesSeq) return;
      state.messagesStatus = "error"; state.messagesError = apiErrorText(e, "读取留言");
      renderMessages(); renderOverview();
    });
  }
  /**
   * 渲染「留言」标签：按 state.messagesStatus 显示加载中 / 空 / 失败 / 无权限 / 留言卡片列表。
   * @returns {void}；副作用：清空并重建 #msgList、切换 #msgEmpty 的文案与 hidden、更新 #msgBadge。
   * 安全：昵称、时间、IP、正文全部由 createElement + textContent 写入（访客可写内容，绝不当 HTML 解析）。
   * 手机 390：每条是一张卡片；超过 140 字或超过 3 行的正文默认折叠 4 行，可点「展开全文 / 收起」。
   */
  function renderMessages() {
    var list = $("msgList"), empty = $("msgEmpty"), title = $("msgEmptyTitle"), text = $("msgEmptyText");
    if (!list) return;
    list.textContent = "";
    var status = state.messagesStatus;
    if (status === "loading" || status === "idle") {
      setMsgBadge("loading", "正在读取…");
      if (empty) { empty.hidden = false; empty.setAttribute("data-state", "loading"); }
      if (title) title.textContent = "正在读取留言…";
      if (text) text.textContent = "稍等一下，正在从站长后台取最新留言。";
      return;
    }
    if (status === "error" || status === "forbidden") {
      setMsgBadge("error", status === "forbidden" ? "没有权限" : "读取失败");
      if (empty) { empty.hidden = false; empty.setAttribute("data-state", "error"); }
      if (title) title.textContent = status === "forbidden" ? "现在看不了留言" : "留言加载失败";
      if (text) text.textContent = (state.messagesError || "留言读取失败。") + " 可以点右上角「刷新留言」再试一次。";
      return;
    }
    // status === "ok"
    setMsgBadge("ok", state.messages.length ? "共 " + state.messages.length + " 条" : "暂无留言");
    if (!state.messages.length) {
      if (empty) { empty.hidden = false; empty.setAttribute("data-state", "empty"); }
      if (title) title.textContent = "还没有留言";
      if (text) text.textContent = "访客在「联系我」里发来的留言会出现在这里；有新留言时点「刷新留言」。";
      return;
    }
    if (empty) empty.hidden = true;
    var frag = document.createDocumentFragment();
    state.messages.forEach(function (m) {
      var card = document.createElement("article"); card.className = "owner-msg-card";
      var head = document.createElement("div"); head.className = "owner-msg-head";
      var name = document.createElement("strong"); name.className = "owner-msg-name"; name.textContent = m.name || "(匿名)";
      var time = document.createElement("time"); time.className = "owner-msg-time"; time.textContent = formatMsgTime(m.ts);
      head.appendChild(name); head.appendChild(time); card.appendChild(head);
      var ip = document.createElement("p"); ip.className = "owner-msg-ip"; ip.textContent = "IP：" + (m.ip || "未记录"); card.appendChild(ip);
      var bodyText = String(m.text == null ? "" : m.text);
      var p = document.createElement("p"); p.className = "owner-msg-text"; p.textContent = bodyText || "（空留言）"; card.appendChild(p);
      var actions = document.createElement("div"); actions.className = "owner-msg-actions";
      // 长留言折叠：字符数或换行超过阈值才出现「展开全文」，短留言不增加多余按钮。
      var isLong = bodyText.length > 140 || (bodyText.match(/\n/g) || []).length > 3;
      if (isLong) {
        p.classList.add("is-clamped");
        var toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "owner-btn owner-msg-toggle";
        toggle.setAttribute("aria-expanded", "false"); toggle.textContent = "展开全文";
        toggle.addEventListener("click", function () {
          var clamped = p.classList.toggle("is-clamped");
          toggle.setAttribute("aria-expanded", clamped ? "false" : "true");
          toggle.textContent = clamped ? "展开全文" : "收起";
        });
        actions.appendChild(toggle);
      }
      var del = document.createElement("button"); del.type = "button"; del.className = "owner-btn owner-btn--danger owner-msg-del"; del.textContent = "删除";
      del.addEventListener("click", function () { if (del.disabled) return; deleteMessage(m, del); });
      actions.appendChild(del);
      card.appendChild(actions);
      frag.appendChild(card);
    });
    list.appendChild(frag);
  }
  /**
   * 删除一条留言：先弹 #ownerDialog 二次确认，确认后带 Bearer ID Token 调 POST /api/feedback/delete（请求体只有 {id}，与旧留言箱完全一致）。
   * @param {object} m 留言对象（至少含 id、name；来自刚读取的列表）；@param {HTMLButtonElement|null} btn 触发删除的按钮（请求期间禁用防连点）
   * @returns {void}；副作用：确认框、网络请求、成功后提示「已删除…」并重新拉取列表（不做本地乐观删除，避免与服务器不一致）；
   *   失败恢复按钮、保留列表并在 #msgNotice 显示中文原因（401/403 提示重新登录或无权限）。真正权限由后台 requireOwner 判定。
   */
  function deleteMessage(m, btn) {
    var name = (m && m.name) ? m.name : "(匿名)";
    var id = m && m.id;
    if (!id) { setNotice($("msgNotice"), "这条留言缺少编号，刷新后再试。", "error"); return; }
    askConfirm("确定删除「" + name + "」的这条留言吗？删除后不能恢复。", "删除").then(function (ok) {
      if (!ok) return;
      if (!state.isOwner) return;
      var epoch = state.epoch;
      if (btn) { btn.disabled = true; btn.textContent = "删除中…"; }
      setNotice($("msgNotice"), "正在删除这条留言…", "");
      apiFetch("/api/feedback/delete", "POST", { id: id }).then(function (res) {
        if (epoch !== state.epoch) return;
        if (!res.ok) throw { code: "http-" + res.status };
        setNotice($("msgNotice"), "已删除「" + name + "」的留言。", "ok");
        loadMessages(false);
      }).catch(function (e) {
        if (epoch !== state.epoch) return;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = "删除"; }
        setNotice($("msgNotice"), apiErrorText(e, "删除留言"), "error");
      });
    });
  }

  // ---------- 蜜罐总览（/api/honeypot/stats，仅站长） ----------
  /**
   * 读取蜜罐统计（GET /api/honeypot/stats，带 Bearer ID Token；与 honeypot.js 同一接口、同一字段 {total,today,recent}）。
   * @returns {void}；副作用：置 state.hpStatus=loading 并重绘总览蜜罐卡片；成功写入 hpTotal/hpToday/hpRecent（只保留最近 3 条）并重绘；
   *   401/403 → hpStatus="forbidden" + 中文原因；其它失败 → hpStatus="error" + apiErrorText；过期响应丢弃。只在 state.isOwner 时调用。
   */
  function loadHoneypot() {
    if (!state.isOwner || !auth) return;
    var epoch = state.epoch, seq = ++state.hpSeq;
    state.hpStatus = "loading"; state.hpError = "";
    renderOvHp();
    apiFetch("/api/honeypot/stats", "GET").then(function (res) {
      if (epoch !== state.epoch || seq !== state.hpSeq) return null;
      if (res.status === 401 || res.status === 403) {
        state.hpStatus = "forbidden";
        state.hpError = res.status === 401 ? "登录状态已过期，请重新登录站长账号。" : "当前账号没有查看蜜罐统计的权限（仅站长可用）。";
        renderOvHp(); return null;
      }
      if (!res.ok) throw { code: "http-" + res.status };
      return res.json().catch(function () { throw { code: "bad-json" }; }).then(function (d) {
        if (epoch !== state.epoch || seq !== state.hpSeq) return;
        var total = Number(d && d.total), today = Number(d && d.today);
        state.hpTotal = Number.isFinite(total) && total >= 0 ? Math.floor(total) : 0;
        state.hpToday = Number.isFinite(today) && today >= 0 ? Math.floor(today) : 0;
        state.hpRecent = (d && Array.isArray(d.recent)) ? d.recent.slice(0, 3) : [];
        state.hpStatus = "ok"; state.hpError = "";
        renderOvHp();
      });
    }).catch(function (e) {
      if (epoch !== state.epoch || seq !== state.hpSeq) return;
      state.hpStatus = "error"; state.hpError = apiErrorText(e, "读取蜜罐统计");
      renderOvHp();
    });
  }

  // ---------- 总览 ----------
  /**
   * 设置总览卡片右上角的小状态文字（正在读取… / 已更新 / 读取失败 / 没有权限）。
   * @param {string} id 状态元素 id（ovPostsState 等）；@param {string} kind loading/ok/error；@param {string} text 文案
   * @returns {void}；副作用：改 data-state 与 textContent（样式见 owner.css .owner-ov-state）。
   */
  function setOvState(id, kind, text) {
    var el = $(id);
    if (!el) return;
    el.setAttribute("data-state", kind);
    el.textContent = text;
  }
  // 在总览「最近留言」列表里放一条安静的占位说明（空/加载/失败时使用），纯文本写入。
  function addOvMsgEmpty(text) {
    var ul = $("ovMsgList"); if (!ul) return;
    var li = document.createElement("li"); li.className = "owner-ov-empty"; li.textContent = text; ul.appendChild(li);
  }
  /**
   * 渲染总览「文章」卡片：总数、已发布/草稿拆分、最近修改的一篇；按 state.docsStatus 显示 loading/失败/成功。
   * @returns {void}；副作用：改 #ovPostsState/#ovPostsTotal/#ovPostsSplit/#ovPostsMeta。
   */
  function renderOvPosts() {
    var total = $("ovPostsTotal"), split = $("ovPostsSplit"), meta = $("ovPostsMeta");
    if (!total) return;
    if (state.docsStatus === "idle" || state.docsStatus === "loading") {
      setOvState("ovPostsState", "loading", "正在读取…");
      total.textContent = "—"; split.textContent = ""; meta.textContent = "正在读取文章列表（含草稿）…";
      return;
    }
    if (state.docsStatus === "error") {
      setOvState("ovPostsState", "error", "读取失败");
      total.textContent = "—"; split.textContent = ""; meta.textContent = state.docsError || "文章列表读取失败。";
      return;
    }
    var published = state.docs.filter(function (p) { return !!p.published; }).length;
    var drafts = state.docs.length - published;
    setOvState("ovPostsState", "ok", "已更新");
    total.textContent = String(state.docs.length);
    split.textContent = state.docs.length ? "已发布 " + published + " · 草稿 " + drafts : "";
    if (!state.docs.length) { meta.textContent = "还没有文章。点「写新文章」开始第一篇。"; return; }
    var latest = state.docs[0];
    meta.textContent = "最近修改：《" + (latest.title || latest.__id) + "》· " + (latest.published ? "已发布" : "草稿") + (latest.date ? " · " + dateLabel(latest.date) : "");
  }
  /**
   * 渲染总览「当前公告」：状态块显示级别徽标、启用/范围/链接数/更新时间；正文完整写入 #ovAnnText（默认 CSS 限制 3 行），
   * 文字较长或含换行时显示 #ovAnnToggle 展开/收起按钮；区分「线上已保存」与「内置默认」。
   * @returns {void}；副作用：改 #ovAnnState/#ovAnnLevel/#ovAnnMeta/#ovAnnText 以及 #ovAnnToggle 的 hidden/aria-expanded。
   */
  function renderOvAnn() {
    var level = $("ovAnnLevel"), enabledEl = $("ovAnnEnabled"), meta = $("ovAnnMeta"), text = $("ovAnnText"), toggle = $("ovAnnToggle");
    if (!level) return;
    if (text) text.classList.remove("is-expanded");
    if (toggle) { toggle.hidden = true; toggle.setAttribute("aria-expanded", "false"); toggle.textContent = "展开全文"; }
    if (state.annStatus === "idle" || state.annStatus === "loading") {
      setOvState("ovAnnState", "loading", "正在读取…");
      level.textContent = "—"; level.className = "owner-badge"; if (enabledEl) enabledEl.textContent = "—"; meta.textContent = ""; text.textContent = "正在读取当前公告…";
      return;
    }
    if (state.annStatus === "error") {
      setOvState("ovAnnState", "error", "读取失败");
      level.textContent = "—"; level.className = "owner-badge"; if (enabledEl) enabledEl.textContent = "—"; meta.textContent = ""; text.textContent = state.annError || "公告读取失败。";
      return;
    }
    var a = state.annSaved || {};
    var urgent = annIsUrgentData(a);
    var enabled = a.enabled !== false && !!a.text;
    setOvState("ovAnnState", "ok", state.annExists ? "线上已保存" : "内置默认");
    level.textContent = urgent ? "紧急" : "公告";
    level.className = "owner-badge" + (urgent ? " owner-badge--urgent" : "");
    var links = annNormalizedLinks(a);
    var updated = (a.updatedAt && fmtTime(a.updatedAt)) ? " · 更新于 " + fmtTime(a.updatedAt) : "";
    if (enabledEl) enabledEl.textContent = enabled ? "已启用" : "未启用";
    meta.textContent = (a.pages === "home" ? "仅首页" : "全站") + " · 链接 " + links.length + " 条" + updated;
    var fullText = a.text ? String(a.text) : "";
    if (fullText) {
      // 正文完整写入 DOM，由 CSS line-clamp 控制在 3 行内；按钮只在可能超过三行时出现，展开/收起不修改数据。
      text.textContent = fullText;
      if (toggle && (fullText.length > 70 || fullText.indexOf("\n") >= 0)) toggle.hidden = false;
    } else {
      text.textContent = state.annExists ? "公告文字为空（前台不显示公告条）。" : "线上还没有公告文档，前台使用 site-config.js 的内置默认公告。点「编辑公告」可修改并保存。";
    }
  }
  /**
   * 渲染总览「最近留言」：状态块显示总数 #ovMsgNum 与最近一条时间 #ovMsgCount；下方内容区列出最近 3 条紧凑摘要。
   * @returns {void}；副作用：改 #ovMessagesState/#ovMsgCount/#ovMsgNum 并重建 #ovMsgList（全部 textContent 写入）。
   */
  function renderOvMessages() {
    var count = $("ovMsgCount"), numEl = $("ovMsgNum"), ul = $("ovMsgList");
    if (!ul) return;
    ul.textContent = "";
    if (state.messagesStatus === "idle" || state.messagesStatus === "loading") {
      setOvState("ovMessagesState", "loading", "正在读取…");
      if (numEl) numEl.textContent = "—";
      if (count) count.textContent = "正在读取最新留言…";
      addOvMsgEmpty("读取中…"); return;
    }
    if (state.messagesStatus === "error" || state.messagesStatus === "forbidden") {
      setOvState("ovMessagesState", "error", state.messagesStatus === "forbidden" ? "没有权限" : "读取失败");
      if (numEl) numEl.textContent = "—";
      if (count) count.textContent = state.messagesError || "留言读取失败。";
      addOvMsgEmpty("留言暂时没有加载出来，点下方按钮到「留言」里重试。"); return;
    }
    setOvState("ovMessagesState", "ok", "已更新");
    if (numEl) numEl.textContent = String(state.messages.length);
    if (!state.messages.length) {
      if (count) count.textContent = "还没有留言";
      addOvMsgEmpty("还没有留言。"); return;
    }
    if (count) count.textContent = "最近一条 " + formatMsgTime(state.messages[0].ts);
    state.messages.slice(0, 3).forEach(function (m) {
      var li = document.createElement("li");
      var name = document.createElement("strong"); name.className = "owner-ov-msg-name"; name.textContent = m.name || "(匿名)";
      var body = document.createElement("span"); body.className = "owner-ov-msg-text"; body.textContent = m.text || "（空留言）";
      var t = document.createElement("time"); t.textContent = formatMsgTime(m.ts);
      li.appendChild(name); li.appendChild(body); li.appendChild(t); ul.appendChild(li);
    });
  }
  /**
   * 渲染总览「蜜罐捕获」：状态块显示累计/今日与最近一条摘要，下方内容区 #ovHpList 列出最近 3 条事件；
   * 按 hpStatus 显示读取中/失败/无权限，全部用 createElement/textContent 写入。
   * @returns {void}；副作用：改 #ovHpState/#ovHpTotal/#ovHpToday/#ovHpRecent 并重建 #ovHpList。
   */
  function renderOvHp() {
    var total = $("ovHpTotal"), today = $("ovHpToday"), recent = $("ovHpRecent"), list = $("ovHpList");
    function emptyHpList(text) {
      if (!list) return;
      list.textContent = "";
      var li = document.createElement("li"); li.className = "owner-ov-empty"; li.textContent = text; list.appendChild(li);
    }
    if (!total) return;
    if (state.hpStatus === "idle" || state.hpStatus === "loading") {
      setOvState("ovHpState", "loading", "正在读取…");
      total.textContent = "—"; today.textContent = "—"; recent.textContent = "正在从站长后台读取蜜罐统计…";
      emptyHpList("读取中…");
      return;
    }
    if (state.hpStatus === "error" || state.hpStatus === "forbidden") {
      setOvState("ovHpState", "error", state.hpStatus === "forbidden" ? "没有权限" : "读取失败");
      total.textContent = "—"; today.textContent = "—"; recent.textContent = state.hpError || "蜜罐统计读取失败。";
      emptyHpList("最近事件暂时没有加载出来。");
      return;
    }
    setOvState("ovHpState", "ok", "已更新");
    total.textContent = String(state.hpTotal); today.textContent = String(state.hpToday);
    if (!state.hpRecent.length) {
      recent.textContent = state.hpTotal ? "目前没有可显示的最近记录（累计 " + state.hpTotal + " 条）。" : "目前还没有捕获记录。";
      emptyHpList(state.hpTotal ? "最近事件列表为空。" : "还没有捕获记录。");
      return;
    }
    var r = state.hpRecent[0] || {};
    var typ = r.type === "login_attempt" ? "试了登录" : "打开了假后台";
    var src = (typeof r.source === "string" && r.source) ? r.source : "未知来源";
    recent.textContent = "最近一次：" + typ + " · " + formatMsgTime(r.time) + " · " + src;
    if (list) {
      list.textContent = "";
      state.hpRecent.slice(0, 3).forEach(function (ev) {
        var item = ev || {};
        var li = document.createElement("li");
        var b = document.createElement("strong"); b.className = "owner-ov-hp-type"; b.textContent = item.type === "login_attempt" ? "试了登录" : "打开了假后台";
        var srcEl = document.createElement("span"); srcEl.className = "owner-ov-hp-src";
        srcEl.textContent = (typeof item.source === "string" && item.source) ? item.source : "未知来源";
        var t = document.createElement("time"); t.textContent = formatMsgTime(item.time);
        li.appendChild(b); li.appendChild(srcEl); li.appendChild(t); list.appendChild(li);
      });
    }
  }
  /**
   * 更新总览标题栏的最后更新时间（#ovUpdatedAt）：任一数据块还在加载/空闲时显示「正在更新…」，
   * 全部结束（成功或失败）后写入本地时钟「最后更新：HH:mm:ss」。仅在页面内显示，不参与权限或数据存储。
   * @returns {void}；副作用：改 #ovUpdatedAt 的 textContent。
   */
  function updateOvUpdatedAt() {
    var el = $("ovUpdatedAt"); if (!el) return;
    var statuses = [state.docsStatus, state.annStatus, state.messagesStatus, state.hpStatus];
    var loading = false;
    for (var i = 0; i < statuses.length; i++) if (statuses[i] === "idle" || statuses[i] === "loading") loading = true;
    if (loading) { el.textContent = "正在更新…"; return; }
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    el.textContent = "最后更新：" + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }
  /**
   * 按当前 state 重绘总览（不发起请求）：四个 KPI 状态块、下方公告/留言/蜜罐内容区与标题栏更新时间。
   * @returns {void}；副作用：依次调用四个 renderOv*、updateOvUpdatedAt 与 addOvMsgEmpty 等 DOM 写入。
   */
  function renderOverview() {
    renderOvPosts(); renderOvAnn(); renderOvMessages(); renderOvHp();
    updateOvUpdatedAt();
  }
  /**
   * 点「刷新总览」：重新读取文章、公告、留言、蜜罐四块数据（各卡片立刻进入「正在读取…」状态并各自处理成功/失败）。
   * @returns {void}；仅在 state.isOwner 时触发请求。
   */
  function refreshOverview() {
    if (!state.isOwner) return;
    loadPosts();
    loadAnnouncement(false);
    loadMessages(false);
    loadHoneypot();
  }

  // ---------- 二次确认弹窗 ----------
  /**
   * 显示原生二次确认对话框并返回用户的决定（Promise 形式便于串联）。
   * @param {string} text 对话框正文（必须是纯文本，用 textContent 写入）
   * @param {string} [okLabel] 确认按钮的文字（如「删除」「离开」），缺省「确认」
   * @returns {Promise<boolean>} 用户点确认 resolve(true)，取消或 Esc resolve(false)。
   * 浏览器不支持 dialog.showModal 时改用统一页内 MMDialog.confirm（Promise<boolean>）；同一时刻只保留一个待处理确认。
   */
  function askConfirm(text, okLabel) {
    return new Promise(function (resolve) {
      if (!dialog || typeof dialog.showModal !== "function") {
        // 旧浏览器没有 <dialog>：改用全站统一页内确认层 MMDialog（不再调用原生 confirm）；
        // 没有 site-icons.js 的极端情况下按取消处理（不执行危险操作）。
        if (window.MMDialog && typeof window.MMDialog.confirm === "function") { window.MMDialog.confirm(text, { tone: "danger" }).then(resolve); }
        else resolve(false);
        return;
      }
      dialogText.textContent = text;
      dialogOk.textContent = okLabel || "确认";
      state.confirmResolve = resolve;
      if (!dialog.open) dialog.showModal();
      // 初始焦点固定落在「取消」上，避免依赖浏览器对 dialog 首焦点的实现差异。
      try { (dialogCancel || dialog).focus(); } catch (e) {}
    });
  }
  /**
   * 关闭确认对话框并兑现 askConfirm 的 Promise（只兑现一次：先取出再清空 state.confirmResolve）。
   * @param {boolean} ok 用户选择 true=确认、false=取消
   * @returns {void}；副作用：dialog.close() 并调用保存的 resolve。
   */
  function closeConfirm(ok) {
    var r = state.confirmResolve; state.confirmResolve = null;
    if (dialog && dialog.open) dialog.close();
    if (r) r(!!ok);
  }

  // ---------- 2026-12-31：站长邮箱入口通行密钥登录 ----------
  // 站长中心只服务站长；邮箱提交先问后台（按 UID 判断）：已注册通行密钥就用 WebAuthn + Custom Token；
  // 尚未注册的过渡阶段才允许旧邮箱密码（之后在安全设置注册并确认，再显式移除 password provider）。
  var ownerAuthBusy = false;
  var ownerEmailProbeSeq = 0;
  var ownerEmailProbeTimer = null;

  function setOwnerLoginMode(mode) {
    var passkey = mode === "passkey";
    var field = $("ownerPassField");
    var hint = $("ownerPasskeyHint");
    var btn = $("ownerEmailBtn");
    var pass = $("ownerPass");
    if (field) field.hidden = passkey;
    if (hint) hint.hidden = !passkey;
    if (btn) btn.textContent = passkey ? "使用通行密钥登录" : "用邮箱登录";
    if (pass) {
      if (passkey) pass.value = "";
      else pass.setAttribute("autocomplete", "current-password");
      if (passkey) pass.removeAttribute("required"); else pass.setAttribute("required", "");
    }
  }
  function scheduleOwnerEmailProbe() {
    if (ownerEmailProbeTimer) { clearTimeout(ownerEmailProbeTimer); ownerEmailProbeTimer = null; }
    ownerEmailProbeSeq++;
    var seq = ownerEmailProbeSeq;
    var email = ($("ownerEmail") && $("ownerEmail").value || "").trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setOwnerLoginMode("password"); return; }
    if (!window.MMPasskey || typeof window.MMPasskey.getLoginOptions !== "function") return;
    ownerEmailProbeTimer = setTimeout(function () {
      ownerEmailProbeTimer = null;
      window.MMPasskey.getLoginOptions(email).then(function (res) {
        if (seq !== ownerEmailProbeSeq || ownerAuthBusy) return;
        setOwnerLoginMode(res && res.mode === "passkey" ? "passkey" : "password");
      }).catch(function () {});
    }, 350);
  }

  // ---------- 绑定事件 ----------
  /**
   * 集中绑定页面上的所有事件监听（只绑一次，boot 时调用）。
   * @returns {void}；副作用：为登录、统一导航拦截、总览快捷按钮、文章编辑器、公告表单、留言按钮、确认对话框与 beforeunload 注册处理器。
   * 所有按钮都是 type=button 或由脚本 preventDefault，提交与保存全部走 owner.js，不刷新页面。
   */
  function bindEvents() {
    // Google 登录：先在提示区显示「正在打开…」，再由 bindLogin(this) 禁用按钮并弹窗；this 指向被点击的按钮。
    $("ownerGoogle").addEventListener("click", function () { msg($("loginMsg"), "正在打开 Google 登录…"); bindLogin(this); });
    // GitHub 登录：同样在发起前 armWelcome()；成功后由 onAuthStateChanged 的 enterIdentity 切视图，失败恢复按钮并显示中文错误。
    $("ownerGithub").addEventListener("click", function () {
      var btn = this; btn.disabled = true; msg($("loginMsg"), "正在打开 GitHub 登录…");
      armWelcome();
      auth.signInWithPopup(new firebase.auth.GithubAuthProvider()).catch(function (err) { btn.disabled = false; msg($("loginMsg"), friendlyError(err), "owner-msg--error"); });
    });
    // 2026-12-31：邮箱入口先探测登录方式；站长已注册通行密钥时只走系统验证，不再读取/提交密码；普通/过渡阶段才走原密码登录。
    $("ownerEmail").addEventListener("input", scheduleOwnerEmailProbe);
    $("ownerEmailForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      if (ownerAuthBusy) return;
      var email = $("ownerEmail").value.trim(), pass = $("ownerPass").value;
      if (!email) { msg($("loginMsg"), "请填写邮箱。", "owner-msg--error"); return; }
      var btn = $("ownerEmailBtn");
      ownerEmailProbeSeq++;
      if (ownerEmailProbeTimer) { clearTimeout(ownerEmailProbeTimer); ownerEmailProbeTimer = null; }
      if (!window.MMPasskey || typeof window.MMPasskey.getLoginOptions !== "function") {
        msg($("loginMsg"), "登录服务暂时不可用，请刷新页面后再试。", "owner-msg--error");
        return;
      }
      ownerAuthBusy = true; btn.disabled = true;
      try {
        var login = await window.MMPasskey.getLoginOptions(email);
        if (login && login.mode === "passkey") {
          setOwnerLoginMode("passkey");
          msg($("loginMsg"), "请完成系统验证（指纹/面容或设备 PIN）…");
          armWelcome();
          await window.MMPasskey.completeLogin(login);
          return;
        }
        setOwnerLoginMode("password");
        if (!pass) { msg($("loginMsg"), "请填写邮箱和密码。", "owner-msg--error"); return; }
        msg($("loginMsg"), "正在登录…");
        armWelcome();
        await auth.signInWithEmailAndPassword(email, pass);
      } catch (err) {
        var isPasskeyErr = !!(err && err.friendly && window.MMPasskey && typeof window.MMPasskey.errorMessage === "function");
        msg($("loginMsg"), isPasskeyErr ? window.MMPasskey.errorMessage(err) : friendlyError(err), "owner-msg--error");
      } finally {
        ownerAuthBusy = false;
        btn.disabled = false;
      }
    });
    // 只读提示卡的退出按钮：直接退出，onAuthStateChanged 收到 null 后回到登录卡。
    $("readonlyLogout").addEventListener("click", function () { auth.signOut(); });
    // 工作台退出：文章或公告有未保存修改时先 askConfirm，确认后才清 dirty/annDirty 并 signOut；没有修改就直接退出。
    $("workLogout").addEventListener("click", function () {
      if (state.dirty || state.annDirty) {
        askConfirm("还有没保存的修改，退出登录会丢掉它们。确定退出吗？", "退出登录").then(function (ok) {
          if (ok) { state.dirty = false; state.annDirty = false; auth.signOut(); }
        });
      } else auth.signOut();
    });

    // 统一后台导航：由 owner-nav.js 渲染 <a class="adm-nav-item" data-nav="…">；这里拦截 /owner/ 内的六个标签链接，
    // 不刷新页面直接切换（有未保存修改会先走 switchTab 的二次确认）；「排行榜」「蜜罐」是独立页面，照常整页跳转。
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a.adm-nav-item[data-nav]") : null;
      if (!a) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var key = a.getAttribute("data-nav");
      if (TABS.indexOf(key) < 0) return;
      if (a.pathname !== "/owner/" && a.pathname !== "/owner/index.html") return;
      e.preventDefault();
      switchTab(key);
    });

    // 总览快捷按钮：写新文章（先切标签处理未保存确认，再打开空白编辑器）、改公告、看留言、刷新总览。
    var ovNew = $("ovNewPostBtn"); if (ovNew) ovNew.addEventListener("click", startNewPost);
    // 总览公告正文展开/收起：只切换 #ovAnnText 的 is-expanded 类与按钮 aria-expanded/文案，不改数据。
    var ovAnnToggle = $("ovAnnToggle");
    if (ovAnnToggle) ovAnnToggle.addEventListener("click", function () {
      var t = $("ovAnnText"); if (!t) return;
      var expanded = t.classList.toggle("is-expanded");
      ovAnnToggle.setAttribute("aria-expanded", expanded ? "true" : "false");
      ovAnnToggle.textContent = expanded ? "收起" : "展开全文";
    });
    var ovGoPosts = $("ovGoPosts"); if (ovGoPosts) ovGoPosts.addEventListener("click", function () { switchTab("posts"); });
    var ovGoAnn = $("ovGoAnn"); if (ovGoAnn) ovGoAnn.addEventListener("click", function () { switchTab("ann"); });
    var ovEditAnn = $("ovEditAnnBtn"); if (ovEditAnn) ovEditAnn.addEventListener("click", function () { switchTab("ann"); });
    var ovGoMessages = $("ovGoMessages"); if (ovGoMessages) ovGoMessages.addEventListener("click", function () { switchTab("messages"); });
    var ovMessagesBtn = $("ovMessagesBtn"); if (ovMessagesBtn) ovMessagesBtn.addEventListener("click", function () { switchTab("messages"); });
    var ovRefreshBtn = $("ovRefreshBtn"); if (ovRefreshBtn) ovRefreshBtn.addEventListener("click", refreshOverview);

    // 留言页「刷新留言」：主动重读列表（成功/失败都会更新徽章、提示条与总览卡片）。
    var msgRefreshBtn = $("msgRefreshBtn"); if (msgRefreshBtn) msgRefreshBtn.addEventListener("click", function () { loadMessages(true); });

    // 「新建文章」直接打开空白编辑器。
    $("newPostBtn").addEventListener("click", openNew);
    // 「返回文章列表」经过 askBack：有改动先确认。
    $("backToList").addEventListener("click", askBack);
    // 发布/保存修改：published 恒为 true；原本已发布的文章沿用「已保存修改」的成功文案（按钮文字由 setLockState 决定）。
    $("publishBtn").addEventListener("click", function () { savePost(true, state.current && state.current.published ? "已保存修改" : "发布成功"); });
    // 保存草稿：published=false；对已发布的文章来说这等同取消发布，所以成功标签区分「草稿已保存」与「已取消发布」。
    $("saveDraftBtn").addEventListener("click", function () { savePost(false, state.current && state.current.published ? "已取消发布（转为草稿）" : "草稿已保存"); });
    // 取消发布：只对已发布文章显示（setLockState 控制 hidden）；复用 savePost(false) 把 published 置 false 并保留正文作为草稿。
    var ub = $("unpublishBtn"); if (ub) ub.addEventListener("click", function () { savePost(false, "已取消发布（转为草稿）"); });
    // 编辑器里的删除：有 editingSlug 才继续；确认框显示表单当前标题；删除成功后 leaveEditor() 并重新加载列表，失败在 #editorMsg 显示中文错误。
    $("deleteBtn").addEventListener("click", function () {
      if (!state.editingSlug) return;
      askConfirm("确定删除《" + ($("pTitle").value || state.editingSlug) + "》吗？删除后不能恢复。", "删除").then(function (ok) {
        if (!ok) return;
        if (!state.isOwner) return;
        apiJson("/api/owner/blog/delete", "POST", { slug: state.editingSlug }).then(function () {
          leaveEditor(); loadPosts(); $("postCount").textContent = "已删除，列表已刷新。";
        }).catch(function (e) { msg($("editorMsg"), apiErrorText(e, "删除文章"), "owner-msg--error"); });
      });
    });
    // 文章表单任意输入：标脏（更新状态徽章）+ 下一帧刷新预览；若是新建文章、还没手改过 slug、且正在编辑标题，就跟着标题自动生成 slug（slugify 结果为空时用 autoSlug 兜底）。
    $("postForm").addEventListener("input", function (e) {
      markDirty(); schedulePreview();
      if (e.target === $("pTitle") && state.isNew && !state.slugTouched) {
        $("pSlug").value = slugify($("pTitle").value) || state.autoSlug;
      }
    });
    // 下拉框（类型）在部分浏览器只稳定触发 change：补一次标脏 + 预览，确保状态徽章不会漏更新。
    $("postForm").addEventListener("change", function (e) {
      if (e.target && e.target.tagName === "SELECT") { markDirty(); schedulePreview(); }
    });
    // 用户手改 slug 后置 slugTouched=true：之后改标题不再覆盖用户自己定的网址。
    $("pSlug").addEventListener("input", function () { state.slugTouched = true; });
    // Markdown 工具栏按钮（data-md 标识语法类型）：逐个绑定点击，交给 insertMd() 在当前光标处插入。
    Array.prototype.forEach.call(document.querySelectorAll("[data-md]"), function (b) {
      b.addEventListener("click", function () { insertMd(b.getAttribute("data-md")); });
    });
    // 手机端模式切换：编辑按钮 = 关预览模式；下一行预览按钮 = 开预览模式。
    $("modeEditBtn").addEventListener("click", function () { setEditorMode(false); });
    $("modePreviewBtn").addEventListener("click", function () { setEditorMode(true); });
    // 文章列表筛选（状态、类型、搜索）：input 与 change 都接 renderPosts（select 用 change，搜索框输入时用 input）。
    ["statusFilter", "typeFilter", "postSearch"].forEach(function (id) {
      $(id).addEventListener("input", renderPosts); $(id).addEventListener("change", renderPosts);
    });
    // 公告表单提交：阻止刷新，走 saveAnnouncement()（按钮是 type=button，这里是防止在输入框里回车提交绕过按钮禁用）。
    $("annForm").addEventListener("submit", function (e) { e.preventDefault(); saveAnnouncement(); });
    // 公告任一输入变化：置 annDirty、更新状态徽章、刷新字数计数与实时预览。
    $("annForm").addEventListener("input", function () { markAnnDirty(); });
    // 下拉框/复选框的 change 兜底（aLevel 有单独处理，这里跳过避免重复提示）：确保显示范围、启用开关也能标脏。
    $("annForm").addEventListener("change", function (e) {
      if (e.target && e.target.id === "aLevel") return;
      markAnnDirty();
    });
    // 「公告级别」切换：自动给只读 #aId 加/去 urgent- 前缀（保留原基础 ID），标脏并刷新预览与提示；保存后才生效。
    $("aLevel").addEventListener("change", function () {
      var urgent = this.value === "urgent";
      var normalized = annIdWithLevel(annBaseId($("aId").value), urgent);
      if (normalized) $("aId").value = normalized;
      state.annDirty = true; setAnnStatus("dirty", "有未保存的修改"); annPreview();
      msg($("annMsg"), urgent
        ? "已切换为紧急公告：ID 已加 urgent- 前缀。保存后首次访问会弹出一次；同一访客 7 天内最多被打扰一次。"
        : "已切换为普通公告：ID 已去掉 urgent- 前缀。保存后只显示公告条，不会自动弹窗。", "owner-msg--ok");
    });
    // 「＋ 添加链接」：追加一个新的空链接行并聚焦其网址框，标脏并刷新预览。
    $("addAnnLinkBtn").addEventListener("click", function () {
      state.annDirty = true; setAnnStatus("dirty", "有未保存的修改"); createAnnLinkRow(null, true); annPreview();
    });
    // 链接行的删除按钮用事件委托（行是动态生成的）：删掉整行；若删空就补一个空行保持可输入，否则把焦点移到相邻（被删位置或最后一行）的网址框；标脏并刷新预览。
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
      state.annDirty = true; setAnnStatus("dirty", "有未保存的修改"); annPreview();
    });
    // 「换新 ID」：生成 ann-<时间36进制>-<4位随机>，按当前级别保留/添加 urgent- 前缀，只改只读输入 #aId 并置 annDirty（保存后才生效）。
    // 文案明确「主要让公告条重新出现」；紧急弹窗仍受同访客 7 天冷却与已读记忆约束，不会反复弹。
    $("newAnnIdBtn").addEventListener("click", function () {
      var urgent = $("aLevel").value === "urgent";
      $("aId").value = annIdWithLevel("ann-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6), urgent);
      state.annDirty = true; setAnnStatus("dirty", "有未保存的修改"); annPreview();
      msg($("annMsg"), "已生成新 ID；保存后公告条会重新显示。" + (urgent
        ? "紧急弹窗仍受每位访客 7 天冷却与已读记忆限制，不会反复打扰老朋友。"
        : "普通公告只显示公告条，不会自动弹窗。"), "owner-msg--ok");
    });
    // 保存公告按钮与表单 submit 共用 saveAnnouncement（按钮 type=button 不会触发 submit，所以两处都要绑）。
    $("saveAnnBtn").addEventListener("click", saveAnnouncement);
    // 「重置为已保存的内容」：有未保存修改先 askConfirm 二次确认，确认后重新读库并回填（showMsg=true 会提示），线上数据不变。
    $("resetAnnBtn").addEventListener("click", function () {
      if (state.annDirty) {
        askConfirm("公告还有未保存的修改，重置会丢掉它们。确定重置为已保存的内容吗？", "重置").then(function (ok) { if (ok) loadAnnouncement(true); });
      } else loadAnnouncement(true);
    });
    // 确认对话框：确认按钮 resolve(true)，下一行取消按钮 resolve(false)。
    $("dialogOk").addEventListener("click", function () { closeConfirm(true); });
    $("dialogCancel").addEventListener("click", function () { closeConfirm(false); });
    // 无障碍 P2-6：确认框内 Tab 循环兜底（Firefox 无头下偶发把焦点丢到 body）；
    // 正常时浏览器原生 dialog 会处理，这里只兜住边界与焦点跑出 dialog 的情况。
    if (dialog) {
      dialog.addEventListener("keydown", function (e) {
        if (e.key !== "Tab" || !dialog.open) return;
        var f = Array.prototype.slice.call(dialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(function (el) { return !el.disabled && el.offsetParent !== null; });
        if (!f.length) { e.preventDefault(); dialog.focus(); return; }
        var first = f[0], last = f[f.length - 1], a = document.activeElement;
        if (e.shiftKey) { if (a === first || !dialog.contains(a)) { e.preventDefault(); last.focus(); } }
        else if (a === last || !dialog.contains(a)) { e.preventDefault(); first.focus(); }
      });
      document.addEventListener("focusin", function (e) {
        if (dialog.open && e.target && !dialog.contains(e.target)) { try { (dialogCancel || dialog).focus(); } catch (err) {} }
      });
    }
    // 原生 dialog 按 Esc 会触发 cancel：阻止默认关闭并手动按「取消」收尾，确保待处理的 Promise 一定被兑现，不留下挂起的确认。
    if (dialog) dialog.addEventListener("cancel", function (e) { e.preventDefault(); closeConfirm(false); });
    // 关闭、刷新或跳转页面前：文章或公告有未保存修改时触发浏览器的离开确认（returnValue 设为空串只是启用提示，提示文案由浏览器决定）。
    window.addEventListener("beforeunload", function (e) {
      if (state.dirty || state.annDirty) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  // 启动：先绑定事件（按钮立即可用，即使 Firebase 加载慢），再初始化 Firebase 登录状态。
  function boot() {
    bindEvents();
    initAuth();
  }
  // DOM 还在解析就等 DOMContentLoaded，否则立即 boot；owner.js 本身带 defer，通常走立即 boot。
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
