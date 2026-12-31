/* ============================================================================
   文件：site-shell.js —— 全站共享外壳（顶部导航 / 移动抽屉 / 面包屑 / 页脚）
   ----------------------------------------------------------------------------
   用法：在需要统一外壳的页面 </body> 前加一行
         <script src="/site-shell.js?v=36" defer></script>
   它只负责「外壳」：导航、抽屉菜单、主题按钮（页面没有 #theme-toggle 时自动补）、
   面包屑、页脚；不改页面原有业务逻辑。需要沉浸式全屏的页面（塔防画布、太阳系、
   网页 TTS、围棋 Workbench、硬件测试子页）不接入，保留自己的返回入口。
   依赖：site-config.js（已提供 window.SITE_MODE / SITE_IS_LOCAL 与 site-system.css）
   ========================================================================== */
/* ----------------------------------------------------------------------------
   【被谁加载 / 依赖什么】需要共享外壳的页面在末尾加 <script src="/site-shell.js?v=36" defer></script>。
   依赖 site-config.js 先提供 window.SITE_MODE、window.SITE_IS_LOCAL、window.SITE_ANNOUNCEMENT；
   样式主要来自 site-system.css 的 .mm-* 类。本文件只直接操作 DOM 与 localStorage，另向公开的 Firestore REST
   接口读取站点公告；除公告外不会替页面发业务请求。body.mm-no-shell 的沉浸页直接跳过；靠
   window.__MM_SHELL_LOADED 防止重复加载时把同一套导航/页脚建两遍。
   【主要流程】外层立即执行函数（IIFE，定义完马上运行，内部变量不外泄）→ 防重入/白名单检查 →
   构建顶栏（主题按钮、站长/GitHub 链接、可选的首页账号按钮、菜单按钮）和移动抽屉 → 构建面包屑、页脚 →
   先插入 header → 执行公告 IIFE（先插公告栏，读取静态或 Firestore 公告；只有紧急公告才可能弹一次弹窗）→
   插入抽屉/面包屑并把公告栏挪到导航正下方 → 插入“跳到正文”无障碍链接 → 兼容旧页面的内边距/旧返回按钮 →
   追加页脚 → 页脚站点可达性探针（HEAD /status.json，5s 超时/连续 2 次失败才离线/在线 60s、离线 30s）→
   懒加载图片淡入、离线提示条、按钮按触反馈兜底、旧多态按钮的选中态/ARIA 同步。
   【公告记忆三件套，不可合并】2026-12-26 起：
   · mm_ann_modal_ack_<id>：紧急自动弹窗的已读键，右上角 ×、Esc、点遮罩、「知道了」任一关闭方式都写入；
   · mm_ann_closed_<id>：只在用户点公告栏右侧关闭按钮时写入，只管公告条是否显示；
   · mm_ann_urgent_last：最近一次**实际自动弹出**紧急弹窗的毫秒时间戳，用于 7 天冷却（不是关闭时间）。
   确认过弹窗不代表关闭了公告栏，关闭公告栏也不代表弹窗已读。普通公告（无 urgent- 前缀、无 level:"urgent"）只出公告条，
   永不自动弹窗也不写 ack/冷却；手动点「查看详情」不写 ack/冷却。公告对象来自 Firestore site_announcement/current（公开读）；
   请求失败、非 2xx 等异常才回退 site-config.js 的静态公告，线上文档能读到但 enabled 为 false（或 text 为空）时按关闭处理。
   【公告弹窗的友好关闭与无障碍】自动弹窗显示 3 行摘要 +「查看详情 / 知道了」，× / Esc / 点遮罩 / 「知道了」都能关；
   Tab/Shift+Tab 焦点陷阱只在可见控件间循环；打开期间 html 与 body 加 mm-modal-open 锁滚动并停止 body 进页动画，
   关闭时恢复滚动位置（focus 可能引起滚动，所以最后再次 scrollTo）与焦点（回打开前元素，自动弹窗回退到公告条「查看详情」）。
   弹窗不在 /owner/（含其子路径）自动弹出，但公告栏仍按 pages 显示范围（home/all）正常渲染。
   正文与链接标题用 textContent 写入（远程文本当纯文本，避免注入）；链接 href 来自公开数据，本文件不校验协议。
   【修改注意点】改完必须同步递增引用页的 site-shell.js ?v= 与 sw.js 的 CACHE_NAME。不要把 ack 与 closed 合成一个键，
   不要去掉 /owner/ 的静默判断；减弱动效时 JS 不克隆滚动副本、CSS 用单行省略号并停动画，需保持这条无障碍路径。
   公告悬停暂停样式在 site-system.css 里只限定桌面 (hover:hover) and (pointer:fine)，不要再加回 :focus-within 暂停：
   历史上点公告外链后焦点留在公告上会把滚动永久暂停（提交 3da6abd 已为此删掉 focus-within）。
   ============================================================================ */
// 整个文件是一个大 IIFE（立即调用的匿名函数）：定义后马上执行，参数无、显式返回值无；
// 内部变量/函数都包在私有作用域，只把 window.__MM_SHELL_LOADED 写到全局作为“已经装过外壳”的幂等标记。
// 副作用都是构建 DOM、注册事件、读取公告；除公告的 fetch/localStorage 外不碰其它业务状态。
(function () {
  "use strict";

  // 幂等守卫：同一页面万一重复引入本脚本，第二次直接 return，不再重复建顶栏/抽屉/页脚或重复注册事件。
  // 先置 true 再检查 mm-no-shell，是为了豁免页面再次加载时也不再继续执行。
  if (window.__MM_SHELL_LOADED) return;
  window.__MM_SHELL_LOADED = true;
  if (document.body.classList.contains("mm-no-shell")) return;

  // 2026-12-29 第十一轮：后台标签暂停重动画。浏览器会节流 rAF，但 CSS 合成动画仍可能空转；
  // 给 <html> 加 .mm-tab-hidden 后 site-system.css 暂停星屑背景漂移（bg.css body::before）与公告跑马灯，回前台恢复。
  (function () {
    function syncTabHidden() {
      try {
        var hidden = document.visibilityState === "hidden";
        document.documentElement.classList.toggle("mm-tab-hidden", hidden);
        // 离线条只在离线时显示；页脚底部留白由 body.mm-net-offline 控制（见 site-system.css）。
      } catch (e) {}
    }
    document.addEventListener("visibilitychange", syncTabHidden);
    syncTabHidden();
  })();

  // 站点标志（极简星芒）
  // 这里存的是内联 SVG 字符串（可缩放矢量图，不是图片文件）：viewBox 固定 24×24 坐标系，fill="currentColor"
  // 跟随 CSS 文字颜色自动适配明暗主题，aria-hidden 表示纯装饰不读给读屏器。只嵌入到品牌位与页脚，不拼用户输入。
  var logoSvg =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 2.2c.6 5 3.8 8.2 8.8 8.8-5 .6-8.2 3.8-8.8 8.8-.6-5-3.8-8.2-8.8-8.8 5-.6 8.2-3.8 8.8-8.8Z"/>' +
    '<circle cx="19.2" cy="4.8" r="1.4"/>' +
    '<circle cx="4.6" cy="19.2" r="1"/>' +
    "</svg>";

  // 主导航（桌面顶部 + 移动抽屉共用）
  // 每项 { id: 对应 activeId() 的键，用于 aria-current 高亮；label: 可见文字；href: 站点路径 }。
  // 桌面导航与抽屉共用这一份数据，避免两处菜单写歪；改菜单时两处会一起变。
  var NAV = [
    { id: "home", label: "首页", href: "/" },
    { id: "blog", label: "博客", href: "/blog/" },
    { id: "games", label: "游戏", href: "/games.html" },
    { id: "projects", label: "作品", href: "/#projects" }
  ];

  // 抽屉里的补充入口（外链 + 内容角落）。2026-12-26：「站长入口」标记 ownerOnly，默认隐藏，
  // 只有 window.MMOwner.onChange 确认真实站长（UID 匹配且邮箱已验证）后才显示；普通访客/普通登录用户看不到任何站长入口。
  var EXTRA = [
    { label: "站长入口", href: "/owner/", ownerOnly: true },
    { id: "hardware", label: "硬件测试", href: "/hardware-lab/" },
    { id: "ranking", label: "排行榜", href: "/games/ranking.html" },
    { label: "网页 TTS", href: "/tts-web/" },
    { label: "太阳系 3D", href: "/solar-system/" },
    { id: "works", label: "摄影", href: "/photo.html" },
    { label: "视频作品", href: "/video.html" },
    { id: "music", label: "音乐收藏", href: "/music.html" },
    { label: "JS 渲染演示", href: "/render.html" },
    { label: "在线工具站 ↗", href: "https://tools.maomaowang.top/", external: true },
    { label: "GitHub 主页 ↗", href: "https://github.com/maomao1OvO1", external: true }
  ];
  // ↑ 上表 external:true 的项渲染时会加 target="_blank" 与 rel="noopener"：新窗口打开且不让新页通过
  //   window.opener 反向操作本页；站内路径不加 external。抽屉里的额外入口不参与当前页 aria-current 高亮。

  // 读取当前页面路径（不含查询串 ?… 和 #锚点）：location.pathname 为空时兜底 "/"，
  // 并把站点常见的 "/index.html" 归一成 "/"，让首页在两种写法下都算 active 的 home。
  // 参数：无（直接读浏览器 location）；返回：string 路径；无副作用，不发请求。
  function currentPath() {
    var p = location.pathname || "/";
    if (p === "/index.html") p = "/";
    return p;
  }

  // 根据路径算出当前属于哪个主导航项，用来写 aria-current="page"。
  // 参数 path：currentPath() 返回的路径字符串；返回：NAV 里的 id（"home"/"blog"/"games"/"ranking"/"hardware"/"works"/"music"），
  // 都不匹配时返回空字符串（该页没有高亮项）。纯计算，无 DOM/存储副作用。
  // 匹配顺序有讲究：先判断更具体的 /blog、/games/ranking.html，再判断泛前缀；/games.html 在 /games/ 前缀之前单独列出；
  // /hardware-lab* 与旧路径 /camera-test* 都归 hardware，所以硬件测试与相机测试页面亮同一个大类；
  // /photo.html 与 /video.html 都归 works；/index.html 也归 home（兼容未归一的调用）。
  function activeId(path) {
    if (path === "/blog" || path.indexOf("/blog/") === 0) return "blog";
    if (path === "/games/ranking.html") return "ranking";
    if (path === "/games.html" || path.indexOf("/games/") === 0) return "games";
    if (path.indexOf("/hardware-lab") === 0 || path.indexOf("/camera-test") === 0) return "hardware";
    if (path === "/photo.html" || path === "/video.html") return "works";
    if (path === "/music.html") return "music";
    if (path === "/" || path === "/index.html") return "home";
    return "";
  }

  // 创建并返回一个尚未挂到文档的 HTML 元素（DOM：浏览器把页面表示成节点树，这里用 document.createElement 建节点）。
  // 参数 tag：标签名字符串（如 "a"、"button"）；attrs：可选的属性字典，值为 null/undefined/false 的项直接跳过
  //   （所以 aria-current: null 表示不写这个属性），键为 "class" 时写 className、"text" 时写 textContent、"html" 时写 innerHTML，
  //   其余键用 setAttribute 原样写为属性（如 href、aria-label、data-nav）；html：可选的第三个 HTML 字符串，truthy 时覆盖 innerHTML。
  // 返回：新建的 Element；无文档级副作用（调用方 appendChild 后才进入页面）。
  // 安全：innerHTML 只给本文件硬编码的 SVG/导航文字使用，绝不能把远程公告文本传进 attrs.html/html——远程文字走 attrs.text。
  function el(tag, attrs, html) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        // 上面的 forEach 匿名回调：参数 k 是 attrs 的一个键名，无返回值；按 k 的类型把值写到 node 上，null/undefined/false 属性省略。
        if (attrs[k] === null || attrs[k] === undefined || attrs[k] === false) return;
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else if (k === "html") node.innerHTML = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (html) node.innerHTML = html;
    return node;
  }

  // 备用工具：把一组导航数据转成文档片段（DocumentFragment：可容纳多个节点的轻量容器，一次性插入 DOM 时不产生多余包裹层）。
  // 参数 items：形如 NAV 的对象数组 {id?, label, href, external?}；className：原本打算给链接设置的类名，
  //   但当前实现没有使用它（不要以为传了就会加 class）。
  // 返回：DocumentFragment，里面每个 a 带 href、data-nav、按当前 active 标记的 aria-current="page"，external 项带新窗口属性。
  // 当前仓库内没有调用本函数（遗留备用工具）；它读取外层稍后声明的 var active（提升后在赋值前是 undefined），
  // 若将来真要调用，先确保 active 已赋值并决定是否补齐 className 的用途。纯建节点，无副作用。
  function linkList(items, className) {
    var frag = document.createDocumentFragment();
    items.forEach(function (it) {
      // 上面的 forEach 匿名回调：参数 it 是 items 中一条导航记录，无返回值；创建对应的 <a> 并追加到片段末尾（用的还是上面 el()）。
      var a = el("a", {
        href: it.href,
        "data-nav": it.id || "",
        "aria-current": it.id && it.id === active ? "page" : null
      }, it.label);
      if (it.external) {
        a.target = "_blank";
        a.rel = "noopener";
      }
      frag.appendChild(a);
    });
    return frag;
  }

  // 当前页在主菜单的高亮键，桌面导航、抽屉与（若以后调用的）linkList 都读它；只算一次，避免重复读取 location。
  var active = activeId(currentPath());

  /* ------------------------ 顶部导航 ------------------------ */
  // 以下节点先 detached（游离）创建，最后统一 insertBefore 挂到 body；所以下面 getElementById 找的是页面原有元素，
  // 不是这些新节点。header id="mmHeader" 还被后面“跳到正文”兜底路径引用。
  var header = el("header", { class: "mm-header", id: "mmHeader" });
  // 注：若页面已有 #theme-toggle，下面会把它收进新顶栏（保持 main.js 绑定不变）
  var inner = el("div", { class: "mm-header-inner" });

  // 品牌区：整个 a 指向首页，aria-label 给读屏器说明。2026-12-29 起站点显示名统一为「星屑小站」
  // （域名仍保留在 URL、canonical 与页脚必要链接中，不再占顶栏品牌位）。
  // 星芒用的是上面硬编码的 logoSvg，innerHTML 里只有内置 SVG 与静态文字，不含外部输入。
  var brand = el("a", { class: "mm-brand", href: "/", "aria-label": "星屑小站 · 首页" });
  brand.innerHTML =
    '<span class="mm-brand-mark">' + logoSvg + "</span>" +
    '<span>星屑小站</span>';

  var nav = el("nav", { class: "mm-nav", "aria-label": "主导航" });
  NAV.forEach(function (it) {
    // 上面的 forEach 匿名回调：参数 it 是 NAV 中的一条菜单数据，无返回值；在桌面 <nav> 里创建一个链接。
    // aria-current 仅当 it.id === active 时写 "page"，其它项为 null 被 el() 跳过，读屏器能念出当前页。
    var a = el("a", {
      href: it.href,
      "data-nav": it.id,
      "aria-current": it.id === active ? "page" : null
    }, it.label);
    nav.appendChild(a);
  });
  // 桌面「更多」：顶部只留首页/博客/游戏/作品四个主入口，排行榜、硬件测试、音乐等次要页面收进这里；
  // 移动端则直接在抽屉的「更多」组里看到同一批 EXTRA，一页都不少。原生 details/summary 自带键盘操作，无需aria-expanded脚本。
  var navMore = el("details", { class: "mm-nav-more" });
  var navMoreSummary = el("summary", { "aria-label": "更多页面" }, "更多");
  var navMorePanel = el("div", { class: "mm-nav-more-panel" });
  EXTRA.forEach(function (it) {
    if (it.ownerOnly) return; // 站长入口仍只在确认真实站长后由 bindOwnerLinks 插入，不在普通访客「更多」里
    var a = el("a", {
      href: it.href,
      "data-nav": it.id || null,
      "aria-current": it.id && it.id === active ? "page" : null
    }, it.label);
    if (it.external) { a.target = "_blank"; a.rel = "noopener"; }
    navMorePanel.appendChild(a);
  });
  navMore.appendChild(navMoreSummary);
  navMore.appendChild(navMorePanel);
  nav.appendChild(navMore);

  // 2026-12-27：分享入口（顶栏图标 + 抽屉“分享本页”）。share.js 约 64KB，按需加载：第一次点击才注入 share.css/share.js，
  // 不给首屏增加阻塞；加载完成后打开统一分享面板。极端离线加载失败时退化为把当前链接写进剪贴板（失败也不弹错误）。
  // sharePendingTrigger：share.js 还没加载完时先记住是谁触发的分享，加载完打开面板时交还给分享脚本做焦点归还。
  // （顶栏分享按钮 = 自己；抽屉「分享本页」= 那个按钮；抽屉关闭后焦点已回菜单按钮，不能只靠 activeElement。）
  var shareLoading = false;
  var sharePendingTrigger = null;
  function openSharePanel(evOrTrigger) {
    function fallbackCopy() {
      try {
        var u = location.href.split("#")[0];
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).catch(function () {});
      } catch (e) {}
    }
    if (evOrTrigger && evOrTrigger.nodeType === 1) sharePendingTrigger = evOrTrigger;
    // 分享面板关闭后焦点要回到“真正的触发按钮”（顶栏分享图标 / 抽屉「分享本页」），而不是抽屉关闭后 activeElement 指向的菜单按钮。
    // 2026-12-27 起 share.js 支持 opts.trigger；它在已打开时也只更新 lastActive 不重复锁滚动。老的缓存版 share.js 不识别 opts 时
    // 会把 opts 当内容覆盖项，但里面只有 trigger 一个未知键，collect() 会忽略，不会改坏标题/摘要。
    var shareOpts = sharePendingTrigger ? { trigger: sharePendingTrigger } : undefined;
    if (window.MMShare && typeof window.MMShare.open === "function") { window.MMShare.open(shareOpts); return; }
    if (!document.querySelector("link[data-mm-share-css]")) {
      var l = document.createElement("link");
      l.rel = "stylesheet"; l.href = "/share.css?v=3"; l.setAttribute("data-mm-share-css", "");
      (document.head || document.documentElement).appendChild(l);
    }
    if (shareLoading) return;
    shareLoading = true;
    var sc = document.querySelector("script[data-mm-share-js]");
    function onReady() { shareLoading = false; if (window.MMShare && typeof window.MMShare.open === "function") window.MMShare.open(sharePendingTrigger ? { trigger: sharePendingTrigger } : undefined); else fallbackCopy(); }
    if (sc) { sc.addEventListener("load", onReady); sc.addEventListener("error", function () { shareLoading = false; fallbackCopy(); }); return; }
    sc = document.createElement("script");
    sc.src = "/share.js?v=3"; sc.async = true; sc.setAttribute("data-mm-share-js", "");
    sc.onload = onReady;
    sc.onerror = function () { shareLoading = false; fallbackCopy(); };
    (document.head || document.documentElement).appendChild(sc);
  }

  var actions = el("div", { class: "mm-header-actions" });

  // 2026-12-23：把 HTML 里静态的「返回主站」移到顶栏左侧（无 JS 时它仍固定在左上角）
  // 这里只选 body 的直接子元素 .mm-back-home；把已有节点 appendChild 到顶栏是“移动”而非复制，
  // 所以它身上原有事件监听不受影响。加 mm-back-home--in-header 供样式知道它已被收进顶栏；找不到（多数新页）就跳过。
  var staticBack = document.querySelector("body > .mm-back-home");
  if (staticBack) {
    staticBack.classList.add("mm-back-home--in-header");
    // 无障碍（2026-12-27，label-content-name-mismatch 同类）：各页面自带的 .mm-back-home 写成 aria-label="返回主站"，
    // 但宽屏可见文字是「← 返回主站」、≤520px 是「← 主站」，名称不含可见文字。这里把 aria-label 补全为「返回主站 ← 返回主站 ← 主站」
    // 的可见文字变体：改成「返回主站（← 主站）」不够通用 —— 直接取两段 span 的文案拼进 aria-label，保证任何宽度都包含可见文字。
    var backShort = staticBack.querySelector(".mm-back-short");
    var backShortText = backShort ? backShort.textContent.replace(/[←→↑↓]\s*/g, "").trim() : "";
    var backLabel = "返回主站";
    if (backShortText && backLabel.indexOf(backShortText) === -1) backLabel += "（" + backShortText + "）";
    staticBack.setAttribute("aria-label", backLabel);
    actions.appendChild(staticBack);
  }

  // 站长入口（2026-12-26）：默认隐藏，不是“所有人可见的链接”。只有 window.MMOwner 按真实 Firebase 用户
  // （UID === SITE_OWNER_UID 且 emailVerified === true）确认后才显示；普通访客、普通登录用户、游客都看不到。
  // 窄屏仍由 CSS 隐藏顶栏这一枚，改用抽屉里的站长入口；两处共用同一个授权结果。
  var ownerNavLink = el("a", {
    class: "mm-icon-btn mm-owner-link", href: "/owner/", "aria-label": "站长入口", title: "站长入口", text: "站长"
  });
  // 默认先不挂进 DOM（连隐藏节点都不给普通用户/游客）；只有确认真实站长后在下方 bindOwnerLinks 插入 GitHub 图标之前。

  // GitHub 快捷入口（外链）
  // 仅图标按钮需要 aria-label/title；target="_blank" 新标签打开，rel="noopener" 防新页面经 window.opener 操纵本页。
  // html 传的是本文件里硬编码的 GitHub 标志 SVG（aria-hidden 装饰），不是网络内容。
  actions.appendChild(el("a", {
    class: "mm-icon-btn",
    href: "https://github.com/maomao1OvO1",
    target: "_blank",
    rel: "noopener",
    "aria-label": "GitHub 主页（新窗口）",
    title: "GitHub",
    html: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>'
  }));

  // 2026-12-24：首页的账号按钮收进共享顶栏（和主题、菜单同一行），不再固定在左下角压页脚。
  // 只有首页有 #accountBtn；其他页面没有这个元素就跳过。
  // 这里不修改显示状态（首页初值 display:none，由 login.js 的 showUserBox 决定何时 inline-flex 显示），只加布局类并搬进 actions；
  // 把原节点搬到顶栏保留了 index.html 内联 onclick="toggleAccountMenu(event)" 的绑定。
  var accountBtn = document.getElementById("accountBtn");
  if (accountBtn) {
    accountBtn.classList.add("mm-account-btn");
    actions.classList.add("mm-has-account");
    actions.appendChild(accountBtn);
  }

  // 主题按钮：页面已有 #theme-toggle（首页 / main.js）就复用它，没有才新建
  // hasBirth 这个变量名意为“页面原生已有按钮”：有则复用（若首页 HTML 里按钮初始 hidden，这里去掉 hidden 并补无障碍名与 type）；
  // 没有才创建 id="mmThemeBtn" 的新按钮（默认月亮图标，浅色时点它变深色）。两种来源都加 mm-icon-btn 才能共用顶栏图标样式。
  var hasBirth = !!document.getElementById("theme-toggle");
  var themeBtn;
  if (hasBirth) {
    themeBtn = document.getElementById("theme-toggle");
    // 首页旧按钮复用到新顶栏，保留 main.js 绑定的 onclick / 图标逻辑
    themeBtn.classList.add("mm-icon-btn");
    themeBtn.removeAttribute("hidden");
    themeBtn.setAttribute("type", "button");
    if (!themeBtn.getAttribute("aria-label")) themeBtn.setAttribute("aria-label", "切换深浅色主题");
    if (!themeBtn.getAttribute("title")) themeBtn.setAttribute("title", "切换深浅色主题");
  } else {
    themeBtn = el("button", {
      class: "mm-icon-btn",
      id: "mmThemeBtn",
      type: "button",
      "aria-label": "切换深浅色主题",
      title: "切换深浅色主题",
      // 第二阶段：自建主题按钮也使用原创月亮/太阳 PNG；aria-label/title 仍是给读屏和悬停用的可读标签。
      html: (window.MMIcon ? window.MMIcon.img("icon-theme-moon") : "")
    });
  }

  // 同步“自建主题按钮”的图标：无参数、无返回值；仅改 themeBtn 的 textContent，副作用限 DOM 文本。
  // 若 hasBirth 为真（原生 #theme-toggle 存在），直接 return：图标由 main.js 的 onclick 自己维护，避免两边抢着写。
  // 约定：深色时显示太阳 ☀️（点击会切到浅色），浅色时显示月亮 🌙（点击会切到深色），图标表示“点击后去哪里”。
  function applyThemeIcon() {
    var dark = document.body.classList.contains("dark-mode");
    if (hasBirth) return; // 首页的图标由 main.js 自己维护
    // 第二阶段：对应原 ☀️/🌙 换成原创软陶徽章；仍只改图标节点，不写 localStorage，不改按钮可读名称。
    themeBtn.innerHTML = window.MMIcon ? window.MMIcon.img(dark ? "icon-theme-sun" : "icon-theme-moon") : "";
  }
  // 尽早恢复主题（2026-12-26 改为默认深色）：无参数、无返回值；副作用是同步 body.dark-mode、
  // html[data-theme]、color-scheme、theme-color 与按钮图标。
  // 规则与 site-config.js 一致：只有明确保存 "light" 才浅色；没保存、读到其它值或存储被禁用
  // 一律默认深色。优先交给共享 window.MMTheme，旧缓存没加载它时用同样的判断手动同步。
  // 写入存储只在下面用户点击时发生；这里只读。
  function restoreTheme() {
    var dark = true;
    try { dark = localStorage.getItem("theme") !== "light"; } catch (e) { dark = true; }
    if (window.MMTheme) {
      window.MMTheme.apply(dark);
    } else {
      document.body.classList.toggle("dark-mode", dark);
      document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    }
    applyThemeIcon();
  }
  restoreTheme();
  if (!hasBirth) {
    // 自建按钮的点击回调（匿名函数）：无显式参数（忽略 Event）、无返回值；把当前深浅状态取反并落到 body、html、存储、图标四处。
    // 先算 dark = !当前是否深色，再用 classList.toggle(..., dark) 的第二个参数强制加/删，避免“读一次再 toggle”产生竞态。
    // 写 localStorage 用 try/catch 包住：无痕/禁用存储时只影响下次记住偏好的能力，不影响本次切换和图标更新。
    // 原生的 #theme-toggle 不注册这段，继续由 main.js 的 onclick 处理；site-shell.js 把它搬进顶栏时不会丢掉 main.js 绑定的处理函数。
    themeBtn.addEventListener("click", function () {
      var dark = !document.body.classList.contains("dark-mode");
      if (window.MMTheme) {
        // remember 会写显式偏好并同步全部主题状态；手动切到浅色后跨页面都会记住。
        window.MMTheme.remember(dark);
      } else {
        document.body.classList.toggle("dark-mode", dark);
        document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
        try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch (e) {}
      }
      applyThemeIcon();
    });
  }

  var menuBtn = el("button", {
    class: "mm-icon-btn mm-menu-btn",
    id: "mmMenuBtn",
    type: "button",
    "aria-label": "打开菜单",
    "aria-expanded": "false",
    "aria-controls": "mmDrawer",
    // 2026-12-26：三横杠改用三个独立的条形 span，CSS 才能平滑地把上/下两条移到中心并旋转成 ×、
    // 中间一条淡出收起（原来单条 SVG path 无法分段做变形过渡）。aria-hidden 防止读屏器重复朗读装饰线。
    html: '<span class="mm-menu-bars" aria-hidden="true"><span class="mm-menu-bar"></span><span class="mm-menu-bar"></span><span class="mm-menu-bar"></span></span>'
  });
  // 2026-12-27：顶栏“分享本页”图标按钮（窄屏由 CSS 隐藏，改用抽屉里的“分享本页”，避免 320/390 顶栏过挤）
  var shareBtn = el("button", {
    class: "mm-icon-btn mm-share-btn", type: "button", id: "mmShareBtn", "aria-label": "分享本页", title: "分享本页",
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>'
  });
  shareBtn.addEventListener("click", function () { openSharePanel(shareBtn); });
  // 无论旧按钮原来在页面哪个位置，都收进顶栏（移动节点不影响已绑定的事件监听）
  actions.appendChild(themeBtn);
  actions.appendChild(shareBtn);
  actions.appendChild(menuBtn);

  inner.appendChild(brand);
  inner.appendChild(nav);
  inner.appendChild(actions);
  header.appendChild(inner);
  // 点页面别处或按 Esc 收起「更多」；Esc 把焦点还给「更多」按钮，避免键盘用户迷失。
  document.addEventListener("click", function (ev) {
    if (navMore.open && !navMore.contains(ev.target)) navMore.open = false;
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && navMore.open) { navMore.open = false; navMoreSummary.focus(); }
  });

  /* ------------------------ 无障碍：模态层背景 inert 栈（2026-12-27） ------------------------ */
  // 问题来源：无障碍审查 P1-2 —— 登录、紧急公告、分享、抽屉四种弹层打开时，背景控件仍能被 Tab/读屏访问。
  // 做法：所有弹层共用这一套「背景隐藏栈」window.__MMOverlay：
  //   栈项是弹层自身的最外层元素（overlay / 弹层节点），数组顺序即先后（后开 = 在上）。
  //   hide(el)：对 body 每个直接子元素，凡是「不在栈里、也不是栈内某项的祖先、也不是控制这些弹层的 SCRIPT」的，
  //           加上 inert（现代浏览器：整体移出无障碍树与 Tab 顺序）；不支持 inert 的浏览器退化为 aria-hidden="true"。
  //           原先已有的 inert/aria-hidden 会被记住；栈清空时只恢复自己改过的，不覆盖业务自己写的属性。
  //   show(el)：把某弹层出栈（关闭）；栈空时还原全部背景，栈非空时重新收拢新出现的背景节点。
  //   「祖先」规则：弹层嵌在某个容器里时，该容器本身与栈内 overlay 不被隐藏，所以「当前打开的 overlay」始终留在无障碍树里。
  //   嵌套（先开抽屉、点「分享本页」）：drawerShare 的回调先 closeDrawer()（抽屉出栈、背景还原）再 openSharePanel()（分享入栈），
  //   栈里最后只剩分享面板；分享关闭后背景全部还原。
  //   不会把 inert 加到弹层自身、HEAD/BODY/HTML 或 SCRIPT 上。每个弹层打开时必须调用 hide()、关闭时调用 show()（幂等）。
  (function initOverlayInert() {
    if (window.__MMOverlay && window.__MMOverlay.version >= 1) return;
    var supportsInert = "inert" in document.body || (typeof HTMLElement !== "undefined" && "inert" in HTMLElement.prototype);
    var stack = [];
    // 自己改过的节点记录：WeakMap 值 {inert:bool, aria:bool}，表示这两项是不是本次栈加的。
    // 记录在 emitHide 全栈都加完时才写入，避免“半途失败留下永远清不掉的 inert”。
    var touched = typeof WeakMap === "function" ? new WeakMap() : null;
    var touchedList = []; // 不支持 WeakMap 时的降级数组（几乎不会走到）。
    var pending = null; // 本次 emitHide 过程中待记录的节点（成功后写进 touched）。
    function recOf(el) {
      if (touched) return touched.get(el) || null;
      for (var i = 0; i < touchedList.length; i++) if (touchedList[i].el === el) return touchedList[i].rec;
      return null;
    }
    function dropRec(el) {
      if (touched) { touched.delete(el); return; }
      for (var k = 0; k < touchedList.length; k++) if (touchedList[k].el === el) { touchedList.splice(k, 1); break; }
    }
    function isOverlayNode(el) {
      for (var i = 0; i < stack.length; i++) {
        var o = stack[i];
        if (o === el) return true;
        if (!o || o.nodeType !== 1) continue;
        // 弹层嵌在 el 里（el 是它的祖先）：el 不能被 inert，否则弹层也被一起隐藏。
        // 例：某页弹层直接挂在 body>main>…#contactBox；只跳过那个真正“包含弹层”的容器，顶栏/公告条/页脚等外壳兄弟照常被 inert。
        if (el.contains(o)) return true;
        // 同一 overlay 内的兄弟节点（如 .mm-share-backdrop 与 .mm-share-panel）由 o === el 命中。
      }
      return false;
    }
    function emitHide() {
      if (!document.body || !stack.length) return;
      pending = [];
      var kids = document.body.children;
      for (var i = 0; i < kids.length; i++) {
        var ch = kids[i];
        if (/^(SCRIPT|TEMPLATE|LINK|STYLE|NOSCRIPT|HEAD)$/.test(ch.tagName)) continue;
        if (isOverlayNode(ch)) continue;
        if (recOf(ch)) continue;
        var rec = { inert: false, aria: false };
        if (supportsInert) {
          if (!ch.inert) { ch.inert = true; rec.inert = true; }
        } else if (ch.getAttribute("aria-hidden") !== "true") {
          ch.setAttribute("aria-hidden", "true"); rec.aria = true;
        }
        if (rec.inert || rec.aria) pending.push([ch, rec]);
      }
    }
    function commitHide() {
      if (!pending) return;
      for (var i = 0; i < pending.length; i++) {
        var el = pending[i][0], rec = pending[i][1];
        if (touched) touched.set(el, rec);
        else touchedList.push({ el: el, rec: rec });
      }
      pending = null;
    }
    function restoreBackground() {
      pending = null;
      if (!document.body) return;
      var kids = document.body.children;
      for (var i = 0; i < kids.length; i++) {
        var ch = kids[i];
        var rec = recOf(ch);
        if (!rec) continue;
        if (rec.inert && "inert" in ch) ch.inert = false;
        if (rec.aria && ch.getAttribute("aria-hidden") === "true") ch.removeAttribute("aria-hidden");
        dropRec(ch);
      }
    }
    // 栈里可能有已从 body 移除的旧节点（dialog 关闭淡出后被移除/已消失）：入栈前清掉失效项。
    function prune() {
      for (var i = stack.length - 1; i >= 0; i--) {
        var o = stack[i];
        if (!o || (o.nodeType === 1 && !o.isConnected && o.id !== "loginGate")) stack.splice(i, 1);
      }
    }
    window.__MMOverlay = {
      version: 1,
      supportsInert: supportsInert,
      // 打开弹层：入栈并隐藏其余背景；重复入栈同一节点视为幂等（幂等由内部去重保证）。
      hide: function (el) {
        if (!el) return;
        prune();
        if (stack.indexOf(el) === -1) stack.push(el);
        emitHide();
        commitHide();
      },
      // 关闭弹层：出栈；栈空时恢复背景。找不到时也安全。
      show: function (el) {
        var wasEmpty = stack.length <= 1;
        var i = stack.indexOf(el);
        if (i >= 0) stack.splice(i, 1);
        if (!stack.length) {
          restoreBackground();
        } else if (i >= 0 && !wasEmpty) {
          // 还有别的弹层开着：重新收拢背景（之前被单独放出的节点不误恢复，只处理新增的背景节点）。
          emitHide(); commitHide();
        }
      },
      // 当前是否隐藏中（测试/调试用）。
      active: function () { return stack.slice(); }
    };
  })();

  /* ------------------------ 移动抽屉 ------------------------ */
  // 抽屉结构：.mm-drawer 是覆盖整页的容器（含遮罩，点击遮罩关闭），内部 .mm-drawer-panel 是右侧面板；
  // role="dialog"/aria-modal 告诉辅助技术这是模态对话框，aria-label 是它的名称。默认 aria-hidden="true"、靠 is-open 类显示。
  // menuBtn 上的 aria-controls="mmDrawer" 与这里的 id 对应，aria-expanded 会在开关时同步。
  var drawer = el("div", {
    class: "mm-drawer",
    id: "mmDrawer",
    "aria-hidden": "true"
  });
  var panel = el("div", { class: "mm-drawer-panel", role: "dialog", "aria-modal": "true", "aria-label": "站点菜单" });
  var drawerHead = el("div", { class: "mm-drawer-head" });
  drawerHead.appendChild(el("p", { class: "mm-drawer-title", text: "导航" }));
  // 图标按钮：用内联 SVG 画两条交叉线当“关闭”，aria-label 提供文字名；图标本身 aria-hidden 不重复朗读。
  var closeBtn = el("button", {
    class: "mm-icon-btn",
    type: "button",
    "aria-label": "关闭菜单",
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  });
  drawerHead.appendChild(closeBtn);
  panel.appendChild(drawerHead);

  var drawerLinks = el("nav", { class: "mm-drawer-links", "aria-label": "移动端主导航" });
  NAV.forEach(function (it) {
    // 上面的 forEach 匿名回调：参数 it 是 NAV 中的一条记录，无返回值；在移动抽屉里再生成同名链接，并用 aria-current 标出当前页。
    drawerLinks.appendChild(el("a", {
      href: it.href,
      "aria-current": it.id === active ? "page" : null
    }, it.label));
  });
  // 2026-12-27：移动端抽屉里的“分享本页”（与顶栏图标同一功能；手机在抽屉里随时可用）
  var drawerShare = el("button", { type: "button", class: "mm-drawer-share", text: "分享本页" });
  // 无障碍：抽屉里点「分享本页」会先关抽屉（抽屉隐藏后焦点回到菜单按钮），再把真实触发按钮传给分享面板。
  // 分享面板关闭时若按钮已不可见（drawer 关闭且 visibility 过渡后 hidden），share.js 的焦点归还失败会自动退到菜单按钮。
  drawerShare.addEventListener("click", function () { closeDrawer(); openSharePanel(drawerShare); });
  drawerLinks.appendChild(drawerShare);
  panel.appendChild(drawerLinks);
  panel.appendChild(el("p", { class: "mm-drawer-label", text: "更多" }));
  var extraLinks = el("nav", { class: "mm-drawer-links", "aria-label": "更多入口" });
  var ownerDrawerLink = null;
  EXTRA.forEach(function (it) {
    // 上面的 forEach 匿名回调：参数 it 是 EXTRA 的一条补充入口，无返回值；创建普通链接，external:true 的加新窗口与 noopener。
    var a = el("a", { href: it.href }, it.label);
    if (it.external) { a.target = "_blank"; a.rel = "noopener"; }
    if (it.ownerOnly) { ownerDrawerLink = a; return; } // 站长入口检测通过后再插到抽屉最前；其它入口照常公开
    extraLinks.appendChild(a);
  });
  panel.appendChild(extraLinks);
  panel.appendChild(el("p", {
    class: "mm-drawer-foot",
    text: "星屑小站 · 一个学生自己写、自己托管的小站。本地写，出门用手机接着写。"
  }));
  drawer.appendChild(panel);

  // 全站站长入口统一在这里受控：默认两处都 display:none；site-config.js 的 MMOwner 按需复用/加载 Firebase Auth，
  // 每次认证状态变化都重新判定 UID + emailVerified。判定失败/离线/普通用户/游客都保持隐藏；站长本人恢复原位置与样式。
  (function bindOwnerLinks() {
    function applyOwner(ok) {
      var show = ok === true;
      // 顶栏：插到 GitHub 图标前（与旧布局一致）；非站长时从 DOM 移除，不留任何站长链接。
      var gh = actions.querySelector('a[href="https://github.com/maomao1OvO1"]');
      if (show) {
        if (!ownerNavLink.parentNode) {
          if (gh && gh.parentNode === actions) actions.insertBefore(ownerNavLink, gh); else actions.appendChild(ownerNavLink);
        }
        if (ownerDrawerLink && !ownerDrawerLink.parentNode) extraLinks.insertBefore(ownerDrawerLink, extraLinks.firstChild);
      } else {
        if (ownerNavLink.parentNode) ownerNavLink.parentNode.removeChild(ownerNavLink);
        if (ownerDrawerLink && ownerDrawerLink.parentNode) ownerDrawerLink.parentNode.removeChild(ownerDrawerLink);
      }
    }
    try {
      // 2026-12-29：/games/ 下的游戏页不自动订阅 MMOwner —— 否则 site-config 会立刻加载 Firebase SDK；
      // 免登录联机要求从页面加载到进房全程零 Firebase 请求（账号登录由 online 流程显式懒加载）。
      var isGamePage = /^\/games\/(?!ranking\.html$)/.test((location && location.pathname) || "");
      if (!isGamePage && window.MMOwner && typeof window.MMOwner.onChange === "function") window.MMOwner.onChange(applyOwner);
      else applyOwner(false);
    } catch (e) { applyOwner(false); }
  })();

  // 打开移动抽屉：无参数、无返回值。副作用：给 drawer 加 is-open、aria-hidden 改 false、menuBtn aria-expanded 改 true、
  // body 加 mm-menu-open（site-system.css 用它设 overflow:hidden 锁住背景滚动）；先记下当前焦点 restores，30ms 后把焦点移到关闭按钮，
  // 并在 document 捕获阶段注册 onKey 处理 Esc 与 Tab 焦点陷阱。30ms 是给切换留一点时间，避免焦点在面板刚显示前丢失；
  // 先记 restores 再移焦点，关闭后才能回到打开抽屉前的那个元素。
  // 2026-12-26：加“已打开直接返回”守卫，快速连点/键盘重复触发时不会叠层、不会重置 restores 或重复注册监听。
  // openFocusTimer 保存聚焦定时器：若用户在 30ms 内就关闭/再打开，旧回调必须作废，不能把焦点偷回已隐藏的面板。
  var openFocusTimer = 0;
  function openDrawer() {
    if (drawer.classList.contains("is-open")) return;
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    // 无障碍 P1-2：抽屉打开时背景 inert（不支持 inert 时退化为 aria-hidden），关闭时还原。
    if (window.__MMOverlay) window.__MMOverlay.hide(drawer);
    menuBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("mm-menu-open");
    // 2026-12-26：同时给 <html> 加同一个类。页面实际滚动容器常是 html（body 设 overflow:hidden 锁不住
    // 触屏/滚轮/脚本滚动）；html 与 body 都 hidden 才是真正的背景滚动锁，关闭时两处一起移除。
    document.documentElement.classList.add("mm-menu-open");
    restores = document.activeElement;
    if (openFocusTimer) clearTimeout(openFocusTimer);
    // setTimeout 回调无参数、无返回值：延迟 30ms 将焦点送到关闭按钮，键盘/读屏用户进抽屉第一站就是明确的关闭控件。
    openFocusTimer = setTimeout(function () {
      openFocusTimer = 0;
      // 双保险：到点时抽屉仍开着才聚焦，防止快速关闭后焦点落进隐藏面板。
      if (drawer.classList.contains("is-open")) closeBtn.focus();
    }, 30);
    document.addEventListener("keydown", onKey, true);
  }
  // 关闭移动抽屉：无参数、无返回值。若不是打开状态直接 return（幂等，点击遮罩/链接/Esc 重复调用也安全）。
  // 反向恢复三个 aria/class：drawer 移除 is-open、aria-hidden=true、menuBtn aria-expanded=false、body 移除 mm-menu-open 解锁滚动；
  // 移除 document 上的捕获键盘监听（只移除同一个 onKey 引用，不会误删其它监听）；若之前有可聚焦元素就把焦点还回去。
  function closeDrawer() {
    if (!drawer.classList.contains("is-open")) return;
    // 取消还没执行的“聚焦关闭按钮”回调，随后把焦点还给打开前的元素（通常是菜单按钮）。
    if (openFocusTimer) { clearTimeout(openFocusTimer); openFocusTimer = 0; }
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    // 无障碍 P1-2：关闭抽屉后出栈、恢复背景（抽屉里点「分享本页」时先关抽屉再由分享面板入栈，不会叠错）。
    if (window.__MMOverlay) window.__MMOverlay.show(drawer);
    menuBtn.setAttribute("aria-expanded", "false");
    document.body.classList.remove("mm-menu-open");
    document.documentElement.classList.remove("mm-menu-open");
    document.removeEventListener("keydown", onKey, true);
    if (restores && restores.focus) restores.focus();
  }
  // 打开前焦点所在元素（通常是菜单按钮）：抽屉关闭后用它还原键盘位置；初值 null，由 openDrawer 每次覆盖记录。
  var restores = null;
  // 抽屉打开期间的键盘处理：参数 e 是 document 捕获阶段的 KeyboardEvent；无返回值。
  // Esc：调用 closeDrawer() 并返回（不 preventDefault，本事件也不依赖取消浏览器默认动作）。
  // Tab（含 Shift+Tab 反向）：只在面板内找 a[href] 与未禁用的 button:not([disabled])（querySelectorAll 按文档顺序返回）。
  // 焦点在最后一个再按 Tab、或第一个再按 Shift+Tab 时，preventDefault 阻止浏览器把焦点送到页面背景/地址栏，再手动跳到另一端，
  // 形成焦点陷阱；在中间位置不拦截，让浏览器原生移动。只有到达边界时才有动作，所以前提是打开抽屉时已把焦点放进了面板。
  function onKey(e) {
    if (e.key === "Escape") { closeDrawer(); return; }
    if (e.key !== "Tab") return;
    var focusable = panel.querySelectorAll('a[href], button:not([disabled])');
    if (!focusable.length) return;
    var first = focusable[0], last = focusable[focusable.length - 1];
    // 仅在边界处回绕：Shift+Tab 在第一个→跳到最后；Tab 在最后一个→跳回第一个。
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  // 菜单按钮：关闭状态点它打开；若在关闭动画还没结束（遮罩 pointer-events 已放开）时又点到它，
  // 也能接着反向打开，而不是忽略点击或叠出第二层。真正的关闭由关闭按钮/遮罩/Esc/链接负责。
  menuBtn.addEventListener("click", function () {
    if (drawer.classList.contains("is-open")) closeDrawer();
    else openDrawer();
  });
  closeBtn.addEventListener("click", closeDrawer);
  // 点击遮罩关闭：回调参数 e 是 click 事件，无返回值；只有 e.target 正是 drawer 本身（点在面板外遮罩）才关，点在面板内不关。
  drawer.addEventListener("click", function (e) { if (e.target === drawer) closeDrawer(); });
  // 点击抽屉内任意链接先关闭抽屉：回调参数 e，无返回值；e.target.closest 向上找最近的 <a>，旧浏览器没有 closest 时返回 null。
  // 关闭只隐藏抽屉、恢复滚动/焦点，不阻止链接默认跳转，所以随后仍会正常导航。点击面板内非链接区域不会触发。
  drawer.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("a") : null;
    if (a) closeDrawer();
  });

  /* ------------------------ 面包屑 ------------------------ */
  // 面包屑（当前位置导航）：无参数，返回一个尚未插入文档的 <nav class="mm-crumbs"> 元素；根路径 "/" 与 /construction.html 返回 null（不显示）。
  // 数据来源：currentPath() 判断栏目、document.title 作为详情页名称；副作用只创建 DOM 与读取这两个来源，不发请求、不写存储。
  function buildCrumbs() {
    var path = currentPath();
    if (path === "/" || path === "/construction.html") return null;
    var nav = el("nav", { class: "mm-crumbs", "aria-label": "面包屑" });
    // 嵌套函数 add：参数 text 是显示文字，href 是跳转目标（null 表示不可点），isCurrent 为真表示当前页；
    // 无返回值，直接向闭包里的 nav 追加节点。分隔符 "/" 只在已存在子节点时加，并用 aria-hidden 防止读屏器重复念斜杠。
    // 条件 isCurrent || !href 时渲染成当前页文本 span；否则渲染成可点链接 a。文字都经 el() 的 textContent 写入，不解析 HTML。
    function add(text, href, isCurrent) {
      if (nav.childNodes.length) {
        nav.appendChild(el("span", { class: "mm-crumb-sep", "aria-hidden": "true", text: "/" }));
      }
      if (isCurrent || !href) {
        nav.appendChild(el("span", { "aria-current": "page", text: text }));
      } else {
        nav.appendChild(el("a", { href: href, text: text }));
      }
    }
    add("首页", "/", false);
    // 从文档标题生成详情页面包屑：document.title 为空时兜底“页面”；正则 /\s*[·|—]\s*(?:星屑小站|毛毛).*$/ 去掉末尾的
    // “分隔符 + 站点后缀”（如“游戏 · 星屑小站”只留“游戏”，支持 ·、|、— 三种分隔符与两侧空白；旧的“毛毛的网站”标题后缀也兼容），再用 trim() 去首尾空白。
    // 正则对不上就原样保留整个标题；它只处理站点署名后缀，不对标题文字进行转义，输出到 DOM 时由 el() 用 textContent 写入。
    var pageTitle = (document.title || "页面").replace(/\s*[·|—]\s*(?:星屑小站|毛毛).*$/, "").trim();
    // 各栏目分支（add 的参数是：文字、上级链接、是否当前项）：
    // 博客：/blog 或 /blog/ 只到“博客”；更深文章路径 → 可点“博客” + 截取标题前 40 个字符作当前项。
    // 游戏：/games.html 本页；/games/ranking.html 用固定的“排行榜”；其它 /games/ 子页 → “游戏” + 标题前 30 字符。
    // 硬件：/hardware-lab* 的首页只用当前项，子页是“硬件测试”链接 + 标题前 30 字符；
    //       /camera-test* 也归入“硬件测试”栏目，其子页的“硬件测试”链接仍指到 /hardware-lab/（不是 /camera-test/，保持现状）。
    // 其它固定页面：摄影、视频、音乐、JS 渲染、太阳系 3D、网页 TTS 各有固定名称；都不匹配时退回页面前 30 字符的当前项。
    // 40（博客文章）/30（其它详情）是标题截断长度上限，防止超长 title 把导航条挤坏；超过就直接 slice 截断、不补省略号。
    if (path === "/blog" || path.indexOf("/blog/") === 0) {
      if (path === "/blog/" || path === "/blog") { add("博客", null, true); }
      else { add("博客", "/blog/", false); add(pageTitle.slice(0, 40), null, true); }
      return nav;
    }

    if (path === "/games.html") add("游戏", null, true);
    else if (path === "/games/ranking.html") { add("游戏", "/games.html", false); add("排行榜", null, true); }
    else if (path.indexOf("/games/") === 0) { add("游戏", "/games.html", false); add(pageTitle.slice(0, 30), null, true); }
    else if (path.indexOf("/hardware-lab") === 0) {
      if (path === "/hardware-lab/" || path === "/hardware-lab/index.html") add("硬件测试", null, true);
      else { add("硬件测试", "/hardware-lab/", false); add(pageTitle.slice(0, 30), null, true); }
    } else if (path.indexOf("/camera-test") === 0) {
      if (path === "/camera-test/" || path === "/camera-test/index.html") add("硬件测试", null, true);
      else { add("硬件测试", "/hardware-lab/", false); add(pageTitle.slice(0, 30), null, true); }
    } else if (path === "/photo.html") add("作品 · 摄影", null, true);
    else if (path === "/video.html") add("作品 · 视频", null, true);
    else if (path === "/music.html") add("音乐", null, true);
    else if (path === "/render.html") add("JS 渲染演示", null, true);
    else if (path === "/solar-system/") add("太阳系 3D", null, true);
    else if (path === "/tts-web/") add("网页 TTS", null, true);
    else add(pageTitle.slice(0, 30), null, true);
    return nav;
  }
  // 生成一次面包屑并缓存节点；此时还没插入页面，真正插入在文件较后面（在 header/drawer 之后，见“挂到页面”）。
  var crumbs = buildCrumbs();

  /* ------------------------ 页脚 ------------------------ */
  // 页脚：一个常规 <footer class="mm-footer">，innerHTML 由本文件硬编码的静态链接 + logoSvg + 当年年份 + 站点模式拼成，不含外部数据。
  // “© 年份”取 new Date().getFullYear()，跨年自动更新；“当前：<code>window.SITE_MODE || "unknown"</code>”显示 site-config.js
  // 解析后的 live/construction（没加载到就写 unknown）；window.SITE_IS_LOCAL 为真时追加“本地预览”标记，方便分辨环境。
  // 另有一个独立的“站点：在线/离线”状态（data-site-status），由页脚挂载后的探针 IIFE 通过 HEAD /status.json 更新；
  // 它只判断静态站可达性，不代表 Firebase/Render/TTS/联机等后端服务健康，也不沿用 SITE_MODE 的 live 标签。
  // 外链一律 target="_blank" rel="noopener"；以后若要往这段 innerHTML 加动态内容，必须先转义或改用 textContent，不可直接拼不可信值。
  var footer = el("footer", { class: "mm-footer" });
  // 2026-12-29 第九轮：朋友站链接只在首页页脚；按 pathname 去尾斜杠归一化判断（忽略 query/hash），
  // 不靠 CSS 隐藏，其他页面 DOM 里根本没有这条 <li>。file:// 预览也按同名规则处理。
  var footerPath = (window.location && window.location.pathname ? window.location.pathname : "/").replace(/\/+$/, "") || "/";
  var footerFriend = footerPath === "/" || footerPath === "/index.html" || footerPath === "/index.htm";
  footer.innerHTML =
    '<div class="mm-footer-inner">' +
      '<div>' +
        '<a class="mm-footer-brand" href="/"><span class="mm-brand-mark">' + logoSvg + "</span><span>星屑小站</span></a>" +
        '<p class="mm-footer-tagline">一个学生自己写、自己托管的小站。写代码、做游戏，也拍点照、听点歌。</p>' +
        '<p class="mm-footer-tagline">本站会记录访问日志（IP、浏览器/设备等常规信息）用于安全与统计，仅站长可见。</p>' +
      "</div>" +
      "<div><h2>页面</h2><ul>" +
        '<li><a href="/">首页</a></li>' +
        '<li><a href="/blog/">博客</a></li>' +
        '<li><a href="/games.html">游戏大厅</a></li>' +
        '<li><a href="/games/ranking.html">排行榜</a></li>' +
        '<li><a href="/hardware-lab/">硬件测试</a></li>' +
        '<li><a href="/photo.html">摄影</a></li>' +
        '<li><a href="/video.html">视频</a></li>' +
        '<li><a href="/music.html">音乐</a></li>' +
      "</ul></div>" +
      "<div><h2>做的东西</h2><ul>" +
        '<li><a href="https://tools.maomaowang.top/" target="_blank" rel="noopener">Baigong 工具袋 ↗</a></li>' +
        '<li><a href="https://maomaowang.top/nfc-tap-9f3a/" target="_blank" rel="noopener">音乐站 NFC ↗</a></li>' +
        '<li><a href="/solar-system/">太阳系 3D</a></li>' +
        '<li><a href="/tts-web/">网页 TTS</a></li>' +
        '<li><a href="/render.html">JS 渲染演示</a></li>' +
        '<li><a href="https://github.com/maomao1OvO1" target="_blank" rel="noopener">GitHub ↗</a></li>' +
        /* 2026-12-29 第九轮站长更正：朋友站链接只在首页页脚出现。路径按去尾斜杠归一化后仅 /、/index.html、/index.htm 算首页
           （query/hash 不进 pathname，自动兼容）；/blog/、/games.html、/games/*、/owner/、/404.html 等页脚 DOM 不插入该 <li>，
           不用 CSS 隐藏。仍为与相邻页脚链接同款的普通文字链接：不放大/加粗/换主色/加图标动画/进首屏公告推荐位。 */
        (footerFriend
          ? '<li><a href="https://naixudawang.top/" target="_blank" rel="noopener">朋友站：naixudawang.top</a></li>'
          : "") +
      "</ul></div>" +
    "</div>" +
    '<div class="mm-footer-bottom">' +
      "<span>© " + new Date().getFullYear() + " 毛毛 · 自己写、自己托管</span>" +
      "<span>当前：<code>" + (window.SITE_MODE || "unknown") + "</code>" +
      (window.SITE_IS_LOCAL ? " · 本地预览" : "") + "</span>" +
      '<span class="mm-site-status" data-site-status-wrap="1" role="status" aria-live="polite" data-site-status-state="checking">站点：<code data-site-status>检测中</code></span>' +
    "</div>";

  /* ------------------------ 挂到页面 ------------------------ */
  // 到这里才把顶栏插进文档最前面；公告 IIFE 紧接其后执行，需要 header 已在 DOM 中，才能把公告栏插到 header.nextSibling。
  document.body.insertBefore(header, document.body.firstChild);
  // 2026-12-24：全站公告栏。优先读 Firestore site_announcement/current（公开读），失败/未配置回退 site-config.js
  // 这个公告 IIFE（立即执行的匿名函数）：无参数、无返回值；局部状态只在本次页面生命周期存在，不把函数泄漏到全局。
  // 先取静态回退 window.SITE_ANNOUNCEMENT，再请求公开 Firestore REST 文档；请求成功按线上文档 show（即使它 enabled=false 也不回退），
  // 只有网络/解析/非 2xx 等异常在 catch 才 show(静态配置)。show() 内会插公告栏，并在需要时弹出一次公告弹窗。
  (function () {
    // 本次页面加载是否已处理过弹窗机会：第一次 show 时置 true，防止同一页面重复调用 show 再次弹。
    // 它只活到页面卸载；真正跨刷新记忆靠 localStorage 的 ack 键，两者作用不同。
    var annModalDone = false;
    // 本次页面加载内存里的“已读公告 id”表：自动弹窗任何方式关闭时先记这里，再尝试写 localStorage；存储被禁时同页至少不再重复弹。
    // 键名是公告 id（来自配置/数据库）；annModalDone 已经保证一次页面最多走一次此判断，这里再按 id 查 localStorage。
    var annModalAckMemory = {};
    // 公告链接兼容：优先 links 数组 [{url,text}]；旧数据/旧回退配置只有 link/linkText 时当作一条。
    // 参数 a：公告对象或 undefined；返回：规范化后的新数组 [{url:string, text:string}]，不会返回 null。
    // 若 a.links 是数组（哪怕是空数组）就只处理它，不再看旧 link；每项非对象、url 非非空字符串的条目会被忽略，
    // text 不是字符串时统一成空字符串（显示处会兜底“查看详情”）。本函数只整理数据，不校验 URL 协议/域名，也不改原对象。
    function annLinks(a) {
      var out = [];
      a = a || {};
      if (Array.isArray(a.links)) {
        a.links.forEach(function (item) {
          // 上面的 forEach 匿名回调：参数 item 是 links 数组的一项，无返回值；过滤掉非法 url 后把 {url,text} 推进结果数组 out。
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
    // 把 Firestore REST 返回的公告 links 字段或旧单链接字段规范化成 [{url,text}]。
    // 参数 f：Firestore REST 文档对象里的 fields 字段表（每个字段都带类型包装，如 stringValue、arrayValue、mapValue.fields）；可空。
    // 返回：新的链接数组；没有合法链接时为 []。Firestore REST 的 JSON 形态与页面 JS 对象不同：数组在 arrayValue.values，
    // 每个对象在 mapValue.fields；url 只接受非空 stringValue，text 非 stringValue 时为空串。
    // 只要 f.links.arrayValue 存在就只看它（即使 values 为空也直接返回 []），不会回头兼容旧 f.link；旧格式才用 f.link.stringValue
    // 与 f.linkText.stringValue 合成一条。只做类型整理、不做 URL 协议校验或请求，不发副作用。
    function fieldLinks(f) {
      var out = [];
      if (f && f.links && f.links.arrayValue) {
        var vals = f.links.arrayValue.values;
        if (Array.isArray(vals)) {
          vals.forEach(function (v) {
            // 上面的 forEach 匿名回调：参数 v 是数组里一项的 Firestore 包装对象，无返回值；取出它 mapValue.fields 中的 url/text。
            // 包一层 (v && v.mapValue && v.mapValue.fields) || {} 是为了容忍某条数据缺字段，不会对 undefined 取属性而报错。
            var m = (v && v.mapValue && v.mapValue.fields) || {};
            var url = m.url && m.url.stringValue;
            if (typeof url === "string" && url) out.push({ url: url, text: (m.text && m.text.stringValue) || "" });
          });
        }
        return out;
      }
      if (f && f.link && typeof f.link.stringValue === "string" && f.link.stringValue) {
        out.push({ url: f.link.stringValue, text: (f.linkText && f.linkText.stringValue) || "" });
      }
      return out;
    }
    // ===== 2026-12-26 公告便签化：普通公告只出公告条，只有「紧急公告」才允许自动弹一次 =====
    // 级别来源（不新增 Firestore 字段，因为线上 annOk 规则字段白名单严格且本轮不改规则）：
    //   · 主要约定：公告 id 以 "urgent-" 开头（不区分大小写）即紧急；站长中心选择「紧急」时自动生成这个前缀；
    //   · 只读兼容：如果数据里已经有 level:"urgent"（例如站长手动在控制台添加），也按紧急处理；前端从不写 level。
    //   · 旧数据没有前缀、没有 level：一律普通公告 → 只显示顶部公告条，绝不自动弹窗。
    var URGENT_PREFIX = /^urgent-/i;
    var URGENT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 同一访客 7 天内最多被紧急公告自动打扰一次
    var URGENT_LAST_KEY = "mm_ann_urgent_last";        // 最近一次“实际自动弹出”的时间戳（毫秒字符串）
    var ANN_ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';

    // 判断一条公告是不是紧急级别。参数 a：公告对象；id：本次使用的公告 id。返回布尔值。
    // 注意：这里只决定“是否允许自动弹窗”和徽标文案，不代表任何权限；所有访客都能手动点「查看详情」读全文。
    function isUrgentAnnouncement(a, id) {
      if (a && a.level === "urgent") return true;
      return URGENT_PREFIX.test(String(id || ""));
    }

    // 当前是否已经有别的打断层开着（登录弹窗、留言登录提示、已有公告弹窗、原生 dialog 或抽屉）。
    // 用于保证同一时刻最多只有一个打断访客的东西：紧急公告发现已有层时不叠层、本次跳过且不写 ack，下次刷新还有机会。
    function otherDialogOpen() {
      if (document.querySelector(".mm-ann-modal-backdrop, .mm-prompt-backdrop")) return true;
      var gate = document.getElementById("loginGate");
      if (gate && gate.style.display !== "none") {
        try { if (getComputedStyle(gate).display !== "none") return true; } catch (e) { return true; }
      }
      var nativeOpen = document.querySelector("dialog[open]");
      if (nativeOpen) return true;
      // 抽屉打开时也会锁滚动（2026-12-26 抽屉升级后类名是 .mm-drawer/.mm-drawer-panel；保留旧类名兼容）。
      var menuOpen = document.querySelector(".mm-drawer.is-open, .mm-drawer-panel.is-open, .mm-menu.is-open, .mm-menu-panel.is-open");
      if (menuOpen) return true;
      return false;
    }

    // 打开公告弹窗（2026-12-26 便签化重做）。
    // 参数：a 公告对象；links 规范化后的 [{url,text}]；id 公告 id；opts 可选项 {auto:布尔, detail:布尔}。
    //   · auto:true  —— 紧急公告自动弹出：先显示「标题 + 最多 3 行摘要 + 查看详情 / 知道了」，任何关闭方式都写 ack。
    //   · auto:false（用户点公告条「查看详情」）—— 直接展开全文、可滚动、只有「知道了」与右上角 ×；不写 ack、不写冷却时间。
    // 可访问性：role=dialog/aria-modal/aria-labelledby；Tab 焦点陷阱；打开锁 html+body 滚动、关闭恢复滚动位置与焦点；
    // Esc、右上角 ×、点遮罩、「知道了」都能关闭；亮暗主题跟随站点 token，reduced-motion 由 CSS 去掉模糊/过渡。
    function openAnnModal(a, links, id, opts) {
      opts = opts || {};
      var auto = opts.auto === true;
      // auto 只表示「自动弹出」（任何关闭方式要写 ack）；urgentStyle 决定徽标/标题：紧急公告即使从公告条手动点开查看详情，也保留「重要」标识与红色胶囊。
      var urgentStyle = opts.urgent === true || auto;
      var expanded = opts.detail === true || !auto; // 手动打开直接读全文；自动弹窗默认只给摘要
      links = links || [];
      var textAll = String(a.text || "");
      var textFlat = textAll.replace(/\s+/g, " ").trim();
      // 记录打开前的焦点与滚动位置：关闭后把焦点还给原来的元素（或公告条「查看详情」）、把滚动位置还原。
      var previousFocus = document.activeElement;
      var savedY = typeof window.scrollY === "number" ? window.scrollY : (window.pageYOffset || 0);

      var backdrop = el("div", { class: "mm-ann-modal-backdrop" });
      // aria-labelledby 指向下面 h2 的 id（全页同一时刻最多一个公告弹窗）；aria-describedby 指向摘要文字（P2-3，读屏打开弹窗先读标题再读摘要）。
      var dialog = el("div", { class: "mm-ann-modal", role: "dialog", "aria-modal": "true", "aria-labelledby": "mmAnnModalTitle", "aria-describedby": "mmAnnModalSummary" });

      // 头部：级别徽标 + 标题 + 右上角 ×。
      var head = el("div", { class: "mm-ann-modal-head" });
      head.appendChild(el("span", { class: "mm-announcement-pill" + (urgentStyle ? " mm-announcement-pill--urgent" : ""), text: urgentStyle ? "重要" : "公告" }));
      head.appendChild(el("h2", { class: "mm-ann-modal-title", id: "mmAnnModalTitle", text: urgentStyle ? "重要公告" : "站点公告" }));
      var closeX = el("button", { type: "button", class: "mm-icon-btn mm-ann-modal-close", "aria-label": "关闭公告", title: "关闭公告", html: ANN_ICON_CLOSE });
      head.appendChild(closeX);

      // 摘要区：最多 3 行（CSS .mm-ann-modal-text--clamped 做 line-clamp），只展示折叠后的纯文本，避免一大段换行撑满手机。
      var summary = el("div", { class: "mm-ann-modal-summary" });
      summary.appendChild(el("p", { class: "mm-ann-modal-text mm-ann-modal-text--clamped", id: "mmAnnModalSummary", text: textFlat }));
      // 全文区：保留原文换行/空格（CSS white-space:pre-wrap），限高后独立滚动；全部链接排在文末，点击不关闭弹窗。
      var body = el("div", { class: "mm-ann-modal-body", id: "mmAnnModalDetail" });
      body.appendChild(el("p", { class: "mm-ann-modal-text", text: textAll }));
      if (links.length) {
        var linksBox = el("div", { class: "mm-ann-modal-links" });
        links.forEach(function (l, i) {
          if (i > 0) linksBox.appendChild(el("span", { class: "mm-ann-modal-sep", "aria-hidden": "true", text: "·" }));
          var link = el("a", { href: l.url, text: l.text || "查看详情", target: "_blank", rel: "noopener" });
          linksBox.appendChild(link);
        });
        body.appendChild(linksBox);
      }

      // 底部按钮区：自动弹窗才有「查看详情 / 收起」切换；「知道了」始终是明确的关闭按钮。
      var foot = el("div", { class: "mm-ann-modal-foot" });
      var detailBtn = null;
      if (auto) {
        detailBtn = el("button", { type: "button", class: "mm-btn mm-btn--ghost mm-ann-modal-detail-btn", text: expanded ? "收起" : "查看详情", "aria-expanded": expanded ? "true" : "false", "aria-controls": "mmAnnModalDetail" });
        foot.appendChild(detailBtn);
      }
      var ok = el("button", { type: "button", class: "mm-btn mm-ann-modal-ok", text: "知道了" });
      foot.appendChild(ok);

      dialog.appendChild(head); dialog.appendChild(summary); dialog.appendChild(body); dialog.appendChild(foot);
      backdrop.appendChild(dialog);

      // 根据当前展开状态切换摘要/全文显隐；hidden 属性让屏幕阅读器与 Tab 都跳过看不见的区域。
      function renderMode() {
        summary.hidden = expanded;
        body.hidden = !expanded;
        if (detailBtn) {
          detailBtn.textContent = expanded ? "收起" : "查看详情";
          detailBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
        }
      }
      renderMode();
      document.body.appendChild(backdrop);
      // 锁背景滚动：html 与 body 同时 overflow:hidden（CSS html.mm-modal-open, body.mm-modal-open）；滚动位置由 scrollTo 还原。
      // 进页 mmPageIn 会给 body 加 transform（fixed 定位会被影响）；打开模态时取消它并标记 enter-done，关闭后不会重播进页动画。
      document.documentElement.classList.add("mm-enter-done");
      document.documentElement.classList.add("mm-modal-open");
      document.body.classList.add("mm-modal-open");
      // 无障碍 P1-2：弹窗打开时背景 inert（不支持 inert 时退化为 aria-hidden），关闭时还原。
      if (window.__MMOverlay) window.__MMOverlay.hide(backdrop);

      // 弹窗内可见且可聚焦的节点（用于 Tab 焦点陷阱）：过滤掉 hidden 区域里的链接与不可见节点。
      function focusable() {
        return Array.prototype.slice.call(dialog.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (n) {
          if (!n || n.disabled) return false;
          if (n.closest && n.closest("[hidden]")) return false;
          return n.getClientRects().length > 0;
        });
      }
      // 捕获阶段键盘：Esc 关闭（四类关闭方式等价，都算已读）；Tab/Shift+Tab 在弹窗内循环，焦点不会跑到背景页面。
      function onKeydown(e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
        if (e.key !== "Tab") return;
        var f = focusable();
        if (!f.length) { e.preventDefault(); ok.focus(); return; }
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
          e.preventDefault(); first.focus();
        }
      }
      var closing = false; // 淡出期间防重复关闭/重复写记忆
      // 关闭弹窗：所有清理同步完成（不等淡出动画），然后遮罩淡出并移除节点。
      function close() {
        if (closing) return;
        closing = true;
        document.removeEventListener("keydown", onKeydown, true);
        // 无障碍 P1-2：先还原背景 inert，再还原焦点（焦点元素很可能在刚被 inert 的背景里）。
        if (window.__MMOverlay) window.__MMOverlay.show(backdrop);
        // 只有“自动弹出”的关闭才写弹窗确认记忆（mm_ann_modal_ack_<id>）；手动点公告条查看详情不写 ack、不写冷却时间，
        // 也不碰公告条的 mm_ann_closed_<id>，两种记忆互不混用。
        if (auto) {
          annModalAckMemory[id] = true;
          try { localStorage.setItem("mm_ann_modal_ack_" + id, "1"); } catch (e) {}
        }
        document.documentElement.classList.remove("mm-modal-open");
        document.body.classList.remove("mm-modal-open");
        window.scrollTo(0, savedY);
        // 焦点还原：优先打开前的元素（例如公告条上的「查看详情」按钮）；自动弹窗时打开者是 body，则回退到公告条详情按钮。
        var restored = false;
        if (previousFocus && previousFocus !== document.body && previousFocus.focus && document.documentElement.contains(previousFocus)) {
          try { previousFocus.focus(); restored = document.activeElement === previousFocus; } catch (e) {}
        }
        if (!restored) {
          var detailOnBar = document.querySelector(".mm-announcement-detail");
          if (detailOnBar && detailOnBar.getClientRects().length > 0 && !detailOnBar.closest("[hidden]")) {
            try { detailOnBar.focus(); restored = document.activeElement === detailOnBar; } catch (e) {}
          }
        }
        if (!restored && document.activeElement && document.activeElement.blur) {
          try { document.activeElement.blur(); } catch (e) {}
        }
        // 焦点还回某些元素时浏览器可能把它滚进视口（例如从较远滚动位置关闭）；最后再还原一次打开前滚动位置，保证滚动恢复。
        window.scrollTo(0, savedY);
        // 200ms 淡出（.mm-ann-leaving 见 site-system.css）；立即 pointer-events:none 不挡页面，减弱动效下也按时移除节点。
        if (backdrop.classList) backdrop.classList.add("mm-ann-leaving");
        setTimeout(function () { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); }, 200);
      }
      // 关闭入口：右上角 ×、底部「知道了」、点遮罩空白处；点弹窗内部（含文字、链接、按钮）不关闭；Esc 由 onKeydown 处理。
      ok.addEventListener("click", close);
      closeX.addEventListener("click", close);
      backdrop.addEventListener("click", function (e) { if (e.target === backdrop) close(); });
      // 「查看详情 / 收起」只切换摘要与全文，不关闭弹窗、不写 ack；展开后全文区可独立滚动。
      if (detailBtn) {
        detailBtn.addEventListener("click", function () {
          expanded = !expanded;
          renderMode();
          // 收起时如果焦点在全文里的链接上，拉回切换按钮，避免焦点留在被 hidden 的区域里。
          if (!expanded && !detailBtn.contains(document.activeElement)) { try { detailBtn.focus(); } catch (e) {} }
        });
      }
      document.addEventListener("keydown", onKeydown, true);
      // 初始焦点放在「知道了」（最克制的关闭动作），不强迫访客点击链接或登录。
      ok.focus();
      requestAnimationFrame(function () { if (dialog.isConnected && !closing) { try { ok.focus(); } catch (e) {} } });
    }

    // 展示一条公告：参数 a 是公告对象/静态回退（含 enabled/id/text/links/pages/可选 level）；无返回值。
    // 两件事互相独立但受「同屏最多一个打断层」约束：
    //   ① 只有紧急公告才考虑自动弹窗：/owner/ 后台不弹；同 id 写过 ack 永不重复弹；距上次实际自动弹不足 7 天则本次压制
    //      并把该新 id 也记 ack（冷却过后旧 id 不会补弹）；已有其它模态时跳过且不写任何记忆。
    //   ② 公告条只看 mm_ann_closed_<id>：没关过就显示；点「查看详情」手动读全文不写 ack，也不隐藏公告条。
    function show(a) {
      // 早退：对象不存在、enabled 严格等于 false、或正文 text 为空 → 弹窗与公告栏都不展示。
      if (!a || a.enabled === false || !a.text) return;
      // pages 仅特判 "home"：只在根路径 "/" 或 "/index.html" 显示；其它值（如 "all"）不做限制。
      if (a.pages === "home" && !(location.pathname === "/" || location.pathname === "/index.html")) return;
      var annId = String(a.id || "default");
      var links = annLinks(a);
      var urgent = isUrgentAnnouncement(a, annId);
      var isOwnerPage = /^\/owner(?:\/|$)/.test(location.pathname);

      // ① 紧急公告自动弹窗：普通公告永远不进这个分支。
      if (urgent && !annModalDone && !isOwnerPage) {
        var acked = !!annModalAckMemory[annId];
        if (!acked) { try { acked = localStorage.getItem("mm_ann_modal_ack_" + annId) === "1"; } catch (e) {} }
        if (!acked) {
          if (otherDialogOpen()) {
            // 本次已有别的层：不叠层、不写 ack、不更新时间，下次正常访问还能弹；annModalDone 也不置位？本题一次 show 只调用一次，
            // 保持简单：本次页面不再尝试，避免异步重入。
            annModalDone = true;
          } else {
            annModalDone = true;
            var now = Date.now();
            var last = 0;
            try { last = parseInt(localStorage.getItem(URGENT_LAST_KEY) || "0", 10) || 0; } catch (e) {}
            // 冷却期从最近一次“实际自动弹出”的时间算起，7 天内新的紧急 ID 也只显示公告条、不弹窗；
            // 同时给这个被压制的 ID 写 ack（标记已处理），避免冷却结束后它突然补弹打扰老朋友。
            if (last > 0 && (now - last) < URGENT_COOLDOWN_MS) {
              annModalAckMemory[annId] = true;
              try { localStorage.setItem("mm_ann_modal_ack_" + annId, "1"); } catch (e) {}
            } else {
              try { localStorage.setItem(URGENT_LAST_KEY, String(now)); } catch (e) {}
              openAnnModal(a, links, annId, { auto: true, detail: false });
            }
          }
        } else {
          annModalDone = true; // 已读：同 id 永不自动重复弹
        }
      }

      // ② 公告条：按自己的 mm_ann_closed_<id> 记忆独立判断，与 ack / 冷却都无关。
      var key = "mm_ann_closed_" + annId;
      try { if (localStorage.getItem(key) === "1") return; } catch (e) {}
      // 结构：[级别胶囊] [一行摘要：正文 + 外链] [查看详情] [暂停/继续（仅长文）] [关闭]；全部中文注释的新增控件见下。
      var bar = el("div", { class: "mm-announcement" + (urgent ? " mm-announcement--urgent" : ""), role: "region", "aria-label": urgent ? "重要公告" : "站点公告" });
      var txt = el("span", { class: "mm-announcement-text" });
      // 公告条正文用 textContent/DOM 文本节点写纯文本（不把可编辑公告当 HTML）；链接单独创建并加 target=_blank + rel=noopener。
      // 2026-12-29：若链接的完整 URL 已直接写在公告正文里，就把正文中的该 URL 变成可点击链接（显示仍是完整 URL），
      // 不再在末尾重复追加一个同名链接；未出现在正文里的链接仍按旧逻辑追加。
      function appendAnnBarText() {
        var text = String(a.text == null ? "" : a.text);
        var inline = [];
        links.forEach(function (l) { if (l && l.url && text.indexOf(l.url) !== -1) inline.push(l); });
        if (!inline.length) { txt.textContent = text; }
        else {
          var pos = 0;
          while (pos < text.length) {
            var best = -1, bestL = null;
            inline.forEach(function (l) { var i = text.indexOf(l.url, pos); if (i !== -1 && (best === -1 || i < best)) { best = i; bestL = l; } });
            if (best === -1) { txt.appendChild(document.createTextNode(text.slice(pos))); break; }
            if (best > pos) txt.appendChild(document.createTextNode(text.slice(pos, best)));
            var urlLink = el("a", { href: bestL.url, text: bestL.url });
            urlLink.setAttribute("target", "_blank"); urlLink.setAttribute("rel", "noopener");
            txt.appendChild(urlLink);
            pos = best + bestL.url.length;
          }
        }
        var appendedCount = 0;
        links.forEach(function (l) {
          if (!l || !l.url || text.indexOf(l.url) !== -1) return;
          txt.appendChild(document.createTextNode(appendedCount === 0 ? " " : " · "));
          appendedCount++;
          var link = el("a", { href: l.url, text: l.text || "查看详情" });
          link.setAttribute("target", "_blank"); link.setAttribute("rel", "noopener"); txt.appendChild(link);
        });
      }
      appendAnnBarText();
      var viewport = el("div", { class: "mm-announcement-viewport" });
      var track = el("div", { class: "mm-announcement-track" });
      track.appendChild(txt); viewport.appendChild(track);

      // 图标是写死的单色内联 SVG（非用户输入），只赋给按钮的 innerHTML。
      var ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2"></rect><rect x="13.5" y="5" width="4" height="14" rx="1.2"></rect></svg>';
      var ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6L19 12z"></path></svg>';
      var ICON_CLOSE = ANN_ICON_CLOSE;
      var pause = el("button", { type: "button", class: "mm-announcement-btn mm-announcement-pause", "aria-label": "暂停公告滚动", "aria-pressed": "false", title: "暂停公告滚动", html: ICON_PAUSE });
      pause.hidden = true;
      // 暂停/继续：切换 is-paused（CSS 让轨道 animation-play-state:paused），同步 aria-pressed / aria-label / title 与图标；不写存储。
      pause.addEventListener("click", function () {
        var paused = bar.classList.toggle("is-paused");
        pause.setAttribute("aria-pressed", paused ? "true" : "false");
        pause.setAttribute("aria-label", paused ? "继续公告滚动" : "暂停公告滚动");
        pause.setAttribute("title", paused ? "继续公告滚动" : "暂停公告滚动");
        pause.innerHTML = paused ? ICON_PLAY : ICON_PAUSE;
      });
      // 关闭公告条：只写 mm_ann_closed_<id>，不碰弹窗 ack / 冷却；淡出约 190ms 后 hidden（减弱动效直接 hidden）。
      // 无障碍 P2-2：关闭后焦点不能落 body —— 先移回公告条里的「查看详情」按钮；若公告条自身要同时隐藏则移到相邻合理元素（页头品牌）。
      var close = el("button", { type: "button", class: "mm-announcement-btn mm-announcement-close", "aria-label": "关闭公告", title: "关闭公告", html: ICON_CLOSE });
      close.addEventListener("click", function () {
        if (bar.classList && bar.classList.contains("mm-fade-out")) return;
        try { localStorage.setItem(key, "1"); } catch (e) {}
        // 无障碍 P2-2：关闭后焦点不能落 body。
        //  · 公告条会淡出：先立即把焦点移回条内「查看详情」按钮（它随公告条一起淡出，190ms 内仍可见）；
        //  · 随后（淡出结束隐藏时 / 减弱动效立即隐藏时）把焦点交给相邻合理元素：公告条正下方的第一个正文可聚焦元素，
        //    没有就退回页头品牌链接，绝不留在被隐藏的按钮上导致焦点掉到 body。
        function nextFocusTarget() {
          // 只在「可见、非 inert」的元素里找：紧跟公告条的兄弟是 mmDrawer（关闭态 aria-hidden/不可聚焦），
          // 再往后是 main 正文（首屏内的可聚焦元素通常要滚动才可见），所以先试正文，失败再退页头品牌链接。
          var after = bar.nextElementSibling;
          while (after) {
            if (!/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(after.tagName) && !(after.classList && after.classList.contains("mm-drawer"))) {
              var cand = null;
              if (after.matches && after.matches('a[href], button:not([disabled]), [tabindex="0"], input, select, textarea, summary')) cand = after;
              else if (after.querySelector) cand = after.querySelector('a[href], button:not([disabled]), [tabindex="0"], input:not([disabled]), select, textarea, summary');
              if (cand && cand.getClientRects && cand.getClientRects().length > 0 && !(cand.closest && cand.closest("[inert]"))) return cand;
            }
            after = after.nextElementSibling;
          }
          var brandLink = document.querySelector(".mm-header .mm-brand, .mm-header a[href]");
          return brandLink || null;
        }
        function moveFocusAway() {
          // 依次尝试：公告条正下方第一个可聚焦正文元素 → 页头品牌链接 → 页头任意可聚焦元素。只要焦点不是 body 就停。
          var tries = [];
          var t = nextFocusTarget();
          if (t) tries.push(t);
          var bl = document.querySelector(".mm-header a[href], .mm-header button:not([disabled])");
          if (bl) tries.push(bl);
          var hd = document.querySelector(".mm-header button:not([disabled]), .mm-header a[href]");
          if (hd && tries.indexOf(hd) === -1) tries.push(hd);
          for (var ti = 0; ti < tries.length; ti++) {
            var el = tries[ti];
            if (el && el.focus) { try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} } }
            if (document.activeElement && document.activeElement !== document.body) return;
          }
        }
        if (detail && detail.focus) { try { detail.focus({ preventScroll: true }); } catch (e) { try { detail.focus(); } catch (e2) {} } }
        if (bar.classList && window.MMTransition && !window.MMTransition.reduced()) {
          bar.classList.add("mm-fade-out");
          setTimeout(function () { bar.hidden = true; bar.classList.remove("mm-fade-out"); moveFocusAway(); }, 190);
        } else {
          bar.hidden = true;
          moveFocusAway();
        }
      });
      // 「查看详情」：公告条上的显式入口，任何级别都能点；点开前若已有模态（例如正在看登录弹窗）则不叠层，直接忽略这次点击。
      // 无障碍 P1-1：可访问名称必须包含可见文字 —— 去掉写死的 aria-label，让读屏名称就是按钮内可见文字
      // （宽屏「查看详情」、≤360px 显示「详情」），避免 label-content-name-mismatch；title 仍作鼠标悬停提示。
      var detail = el("button", { type: "button", class: "mm-announcement-btn mm-announcement-detail", title: "查看完整公告" });
      var detailLong = el("span", { class: "mm-ann-detail-long", text: "查看详情" });
      var detailShort = el("span", { class: "mm-ann-detail-short", text: "详情" });
      detail.appendChild(detailLong); detail.appendChild(detailShort);
      // 无障碍 P1-1（2026-12-27）：只让「当前真正显示的」文案进入无障碍树（≤360px 显示「详情」，否则「查看详情」）。
      // 靠 CSS 媒体查询切换 display 时两个 span 都会被读屏念到；这里用 hidden 属性让不显示的那个直接移出无障碍树，并监听宽度变化同步。
      function syncAnnDetailLabel() {
        var narrow = (window.innerWidth || document.documentElement.clientWidth || 999) <= 360;
        detailLong.hidden = narrow;
        detailShort.hidden = !narrow;
      }
      syncAnnDetailLabel();
      window.addEventListener("resize", syncAnnDetailLabel);
      detail.addEventListener("click", function () {
        if (otherDialogOpen()) return;
        openAnnModal(a, links, annId, { auto: false, detail: true, urgent: urgent });
      });
      var actions = el("div", { class: "mm-announcement-actions" });
      actions.appendChild(detail); actions.appendChild(pause); actions.appendChild(close);
      bar.appendChild(el("span", { class: "mm-announcement-pill", text: urgent ? "重要" : "公告" })); bar.appendChild(viewport); bar.appendChild(actions);
      // 放在 header 后面：无论静态配置还是 Firestore 异步返回，都在导航下方（不吸顶）；不抢 Hero 的视觉重心。
      document.body.insertBefore(bar, header.nextSibling);
      // 长公告自动横向滚动（短公告保持居中不滚）。减弱动效用户不滚动：CSS 用单行省略号显示，可点「查看详情」读全文与链接。
      // rAF 必须等节点插入后量真实宽度；只有文本真的比视口宽（+2px 亚像素容差）才克隆副本并启动动画。
      requestAnimationFrame(function () {
        if (!bar.isConnected) return;
        var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduce) return;
        if (txt.scrollWidth <= viewport.clientWidth + 2) return;
        var clone = txt.cloneNode(true);
        clone.classList.add("mm-announcement-clone");
        clone.setAttribute("aria-hidden", "true");
        var focusables = clone.querySelectorAll("a, button");
        Array.prototype.forEach.call(focusables, function (n) { n.tabIndex = -1; });
        track.appendChild(clone);
        bar.classList.add("is-scrolling"); track.classList.add("is-scrolling");
        pause.hidden = false;
        var seconds = Math.max(10, txt.scrollWidth / 55);
        track.style.setProperty("--mm-ann-duration", seconds.toFixed(1) + "s");
      });
    }
    var fallback = window.SITE_ANNOUNCEMENT;
    // ===== 2026-12-29 第十一轮：公告先显示、后台超时刷新 =====
    // 旧实现：每页 fetch Firestore 且没有超时；慢网/被墙时公告条要等请求结束才出现，首屏还可能被后到的公告顶下去。
    // 现在：
    //   1) 立即显示「上次成功读到并缓存的公告（7 天内有效）」或 site-config.js 的静态公告，不等网络；
    //   2) 后台用 AbortController 给 Firestore 请求 2500ms 超时；成功且内容变了才替换（先移除旧条再 show，同屏永远最多一条），
    //      线上 enabled:false / text 为空时按线上为准清掉公告条；失败/超时/断网保留已显示的静态或缓存公告；
    //   3) 每个页面只发一次请求；/games/ 游戏页（排行榜除外）仍完全不请求 Firestore。
    // localStorage 缓存只保存经过字段校验的公告对象；正文用 textContent 写入，链接只接受 http(s) 地址，过期/损坏自动忽略。
    var ANN_CACHE_KEY = "mm_ann_cache_v1";
    var ANN_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
    var ANN_FETCH_TIMEOUT_MS = 2500;
    var currentAnn = null; // 当前已显示/已处理公告的指纹 { key }，防止静态条 + 线上条叠成两条
    // 公告指纹：id + 正文 + 链接 + 展示范围 + 级别；任一变化才需要重绘。
    function annKey(a) {
      if (!a) return "";
      return [String(a.id || "default"), String(a.text || ""),
        annLinks(a).map(function (l) { return l.url + "|" + l.text; }).join("~"),
        String(a.pages || "all"), String(a.level || "")].join("\u0001");
    }
    // 读取最近 7 天缓存的上次公告；字段类型不合法、过期、关闭或缺正文都返回 null（回退静态配置）。
    function readAnnCache() {
      try {
        var raw = localStorage.getItem(ANN_CACHE_KEY); if (!raw) return null;
        var o = JSON.parse(raw);
        if (!o || typeof o !== "object" || typeof o.ts !== "number" || !o.a || typeof o.a !== "object") return null;
        if (Date.now() - o.ts > ANN_CACHE_TTL_MS || Date.now() - o.ts < -60000) return null;
        var a = o.a;
        if (a.enabled === false || typeof a.text !== "string" || !a.text) return null;
        var out = {
          enabled: true,
          id: typeof a.id === "string" && a.id ? a.id : "default",
          text: a.text,
          pages: typeof a.pages === "string" ? a.pages : "all",
          level: typeof a.level === "string" ? a.level : "",
          links: []
        };
        if (Array.isArray(a.links)) {
          a.links.forEach(function (l) {
            if (!l || typeof l.url !== "string" || !/^https?:\/\//i.test(l.url)) return;
            out.links.push({ url: l.url, text: typeof l.text === "string" ? l.text : "" });
          });
        }
        return out;
      } catch (e) { return null; }
    }
    // 缓存成功读到的线上公告；写失败（隐私模式/配额）静默忽略，不影响展示。
    function writeAnnCache(a) {
      try {
        if (!a || a.enabled === false || typeof a.text !== "string" || !a.text) return;
        localStorage.setItem(ANN_CACHE_KEY, JSON.stringify({
          ts: Date.now(),
          a: {
            id: String(a.id || "default"), text: a.text, pages: a.pages || "all", level: a.level || "",
            links: annLinks(a).filter(function (l) { return /^https?:\/\//i.test(l.url); })
          }
        }));
      } catch (e) {}
    }
    // 移除当前公告条并把指纹清空（用户点关闭后条只是 hidden，这里用 DOM 移除避免旧内容残留）。
    function removeAnnBar() {
      var old = document.querySelector(".mm-announcement");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      currentAnn = null;
    }
    // 显示一条公告（去重）：同一指纹不重复渲染；不同指纹先移除旧条再 show，绝不叠条。
    function syncAnnouncement(a) {
      if (!a) return;
      var key = annKey(a);
      if (currentAnn && currentAnn.key === key) return;
      var old = document.querySelector(".mm-announcement");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      currentAnn = { key: key };
      show(a); // show 内部仍会处理 enabled/pages/关闭记忆/紧急弹窗
    }
    // 线上文档返回后的应用：可读即以线上为准（关闭/空正文清掉先前静态条）；内容变化才重绘；成功内容写入缓存。
    function applyRemoteAnnouncement(a) {
      if (!a || a.enabled === false || typeof a.text !== "string" || !a.text) { removeAnnBar(); return; }
      if (currentAnn && currentAnn.key === annKey(a)) { writeAnnCache(a); return; }
      var old = document.querySelector(".mm-announcement");
      if (old && old.parentNode) old.parentNode.removeChild(old);
      currentAnn = { key: annKey(a) };
      show(a);
      writeAnnCache(a);
    }
    // 立即显示：优先上次缓存，其次 site-config 静态公告；不等待网络。
    syncAnnouncement(readAnnCache() || fallback);
    // 2026-12-29：/games/ 游戏页不请求 Firestore 公告（免登录联机路径零 Firebase 请求），直接用静态回退公告。
    if (/^\/games\/(?!ranking\.html$)/.test((location && location.pathname) || "")) return;
    // 公开的 Firebase Web API Key（与 firebase-config.js 相同，仅用于公开读 Firestore；不是密钥）
    // 这里的 FS_KEY 是公开的 Firebase Web API Key（只用于公开读 Firestore，不是管理密钥）；安全靠 Firestore 规则限制读写，不要换成服务账号私钥。
    // 请求 Firestore REST 的公开文档 site_announcement/current：路径是 /v1/projects/项目/databases/(default)/documents/site_announcement/current。
    // { cache: "no-store" } 让浏览器 HTTP 缓存不要直接提供旧公告，尽量每次页面加载拿线上最新；它不等于离线缓存，Service Worker 仍是另一层。
    var FS_KEY = "AIzaSyCa7M7dFqDlilAtniesykU97PWb--S_EX8";
    // 带超时的 fetch 选项：不支持 AbortController 的旧浏览器退回纯 no-store（失败由 catch 保留静态公告）。
    var annFetchOpts = { cache: "no-store" };
    var annTimer = null;
    try {
      if (typeof AbortController === "function") {
        var annCtrl = new AbortController();
        annFetchOpts.signal = annCtrl.signal;
        annTimer = setTimeout(function () { try { annCtrl.abort(); } catch (e) {} }, ANN_FETCH_TIMEOUT_MS);
      }
    } catch (e) { annFetchOpts = { cache: "no-store" }; }
    fetch("https://firestore.googleapis.com/v1/projects/maomao-3c9ef/databases/(default)/documents/site_announcement/current?key=" + FS_KEY, annFetchOpts)
      // 第一个 then 回调：参数 r 是 fetch 的 Response，无返回值（返回 json Promise）；HTTP 非 2xx（包括文档不存在）时
      // r.ok 为 false，主动抛错进入下面 catch → 回退静态配置。r.ok 为真则 r.json() 解析 Firestore REST JSON。
      // 注意最后那个 catch 也覆盖后面 .then(doc) 里抛出的解析/映射异常（乃至 show 自身抛错），都会落到同一个 fallback 分支。
      .then(function (r) { if (!r.ok) throw new Error("no announcement"); return r.json(); })
      // 第二个 then 回调：参数 doc 是解析后的 Firestore REST 文档 JSON；无返回值。
      // 把带类型包装的字段（fields.xxx.booleanValue/stringValue/...）映射成普通公告对象：
      //   enabled 有字段且 booleanValue === true 才为 true；有字段但值不为 true 时为 false；整个 enabled 字段缺失时结果是 undefined。
      //   id/text/pages 只取 stringValue；links 交给 fieldLinks(f)。注意 show() 只用严格相等判断 enabled === false，
      //   因此缺 enabled 但 text 非空的线上文档按当前实现仍可能展示（别把注释理解成“缺字段一定关闭”，本次不改逻辑）。
      // 映射完调用 show(a)：若线上文档可读但 enabled=false/text 为空，show 直接返回，不会回退到静态配置（这是设计上的“线上可关闭公告”）。
      .then(function (doc) {
        var f = doc.fields || {};
        var a = {
          enabled: f.enabled && f.enabled.booleanValue === true,
          id: f.id && f.id.stringValue,
          text: f.text && f.text.stringValue,
          links: fieldLinks(f),
          pages: f.pages && f.pages.stringValue,

          // 只读兼容：若数据里已有 level:"urgent" 也按紧急处理；站长中心保存时只写 id 前缀，从不写 level（规则白名单不允许）。

          level: f.level && f.level.stringValue
        };
        // 以线上文档为准更新（同内容不重绘；enabled:false/空正文会移除先前的静态条）
        applyRemoteAnnouncement(a);
      })
      // 整条请求/解析链的失败回调（含 2500ms 超时 abort）：保留已经立即显示的静态/缓存公告，不清空、不弹错。
      .catch(function () { /* keep immediate announcement */ })
      // 无论成功失败都清掉超时计时器，避免页面卸载前残留定时器。
      .then(function () { if (annTimer) { clearTimeout(annTimer); annTimer = null; } });
  })();
  // 插入顺序：公告 IIFE 已把公告栏 bar（若显示）插到 header 正下方。这里把 drawer 插到 header.nextSibling（落在 bar 之前），
  // 紧接着把 crumbs（若有）插到 drawer.nextSibling；随后下面的 annNode 逻辑再把公告栏重新插回 header.nextSibling，
  // 最终顺序是 header → 公告栏（若有）→ drawer → crumbs → 正文，公告栏保持在普通文档流内、不吸顶，也不会被挤出顶栏下方。
  document.body.insertBefore(drawer, header.nextSibling);
  if (crumbs) document.body.insertBefore(crumbs, drawer.nextSibling);
  // 2026-12-24：公告栏放到顶部导航下方、面包屑/正文上方（普通文档流，不吸顶）；必须放在这里，避免被抽屉/面包屑顺序插到下方
  var annNode = document.querySelector(".mm-announcement");
  if (annNode) document.body.insertBefore(annNode, header.nextSibling);

  // 可访问性：正文主区域（新页面自带 <main id="main">；旧页面则尽量找 main）
  // 无障碍“跳到正文”链接（.mm-skip-link，平时由 CSS 视觉隐藏、键盘聚焦时出现）：一个 href="#目标id" 的 a，
  // 让键盘/读屏用户不必逐个 Tab 过全部导航即可直达正文。下面只是普通 DOM 查询与给目标补 id/tabindex，不是函数。
  var skip = el("a", { class: "mm-skip-link", href: "#mmMain" }, "跳到正文");
  var main = document.querySelector("main, [role='main']");
  // 先找语义主区域：页面已有 <main> 或 role="main" 就用它；没有 id 补 id="mmMain"，已有 id 就沿用该 id 写进 href。
  // 找不到就进入下面的旧页面兜底：遍历 body 的直接子元素，跳过刚插入/将插入的 header、drawer、crumbs，
  // 再用正则 /^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/ 跳过这些非正文标签（正则只匹配完整 tagName），剩下的第一个元素就是候选正文首块 cand。
  // 给 cand 补 id="mmMain" 与 tabindex="-1"：-1 不在正常 Tab 顺序里，但可被锚点/脚本聚焦，跳转后键盘可继续阅读；已有 id 不覆盖。
  // 连候选都没有（极端空页）就退回顶栏 #mmHeader。skip 最后会插到 body 最前面；此处查找发生在插入 skip 之前，不会误选它自己。
  // 无障碍 P2-25（2026-12-27）：旧页面无 <main> 时，循环除 header/drawer/crumbs 外还要排除 .mm-announcement（公告条）、
  // error/footer 等外壳元素；否则公告栏先插进 body 后 skip link 会指向公告条而不是正文。
  if (main) {
    if (!main.id) main.id = "mmMain";
    skip.setAttribute("href", "#" + main.id);
  } else {
    // 旧页面没有 <main>：把「第一个正文元素」作为跳转目标（跳过导航与公告条）
    var cand = null;
    for (var ci = 0; ci < document.body.children.length; ci++) {
      var ch = document.body.children[ci];
      if (ch === header || ch === drawer || ch === crumbs || ch === footer) continue;
      if (ch.classList && (ch.classList.contains("mm-announcement") || ch.classList.contains("mm-skip-link") || ch.classList.contains("mm-footer"))) continue;
      if (/^(SCRIPT|STYLE|LINK|NOSCRIPT|TEMPLATE)$/.test(ch.tagName)) continue;
      cand = ch; break;
    }
    if (cand) {
      if (!cand.id) cand.id = "mmMain";
      cand.setAttribute("tabindex", "-1");
      skip.setAttribute("href", "#" + cand.id);
    } else {
      skip.setAttribute("href", "#mmHeader");
    }
  }
  // 无障碍 P2-25：skip link 聚焦时必须出现在视口内（g5 旧页 rect.top=-58）。
  // 除了 CSS .mm-skip-link:focus{transform:none}，这里在键盘聚焦时兜底：若因页面样式/过渡导致不在视口内，直接写内联 transform 与 top 兜底
  // （鼠标点击得到焦点不算 :focus-visible，但 skip link 只有键盘/读屏会碰到，实际按 :focus 处理）。失焦时清掉内联样式，交还 CSS。
  skip.addEventListener("focus", function () {
    if (!skip.getClientRects().length) return;
    var r = skip.getBoundingClientRect();
    if (r.top < 0 || r.bottom > (window.innerHeight || document.documentElement.clientHeight)) {
      skip.style.transform = "none";
      skip.style.top = "12px";
      skip.style.left = "max(12px, env(safe-area-inset-left, 0px))";
      skip.style.zIndex = "3000";
    }
  });
  skip.addEventListener("blur", function () { skip.style.transform = ""; skip.style.top = ""; skip.style.left = ""; skip.style.zIndex = ""; });
  document.body.insertBefore(skip, document.body.firstChild);

  // 旧页面接入：body 原有左右内边距会让顶栏/页脚缩进去，用负边距让外壳通栏
  // 旧页面兼容（legacyShell）：新版页面 body 带 mm-page 类，老页面没有。老页面常在 body 设左右 padding，会让共享顶栏/页脚缩进。
  // 这里读取 getComputedStyle(body) 当前的 paddingLeft/Right（parseFloat 把 "16px" 变 16，解析失败用 ||0），给 header/footer 设等量
  // 负左右 margin 抵消，使外壳通栏。只在加载时测量一次并写内联样式；页面运行中再改 body padding 不会重新计算。
  var legacyShell = !document.body.classList.contains("mm-page");
  if (legacyShell) {
    var cs = window.getComputedStyle(document.body);
    var ml = parseFloat(cs.paddingLeft) || 0;
    var mr = parseFloat(cs.paddingRight) || 0;
    header.style.marginLeft = (-ml) + "px";
    header.style.marginRight = (-mr) + "px";
    footer.style.marginLeft = (-ml) + "px";
    footer.style.marginRight = (-mr) + "px";
  }

  // 旧页面的固定返回按钮与共享导航重复，接入外壳后统一隐藏
  document.body.classList.add("mm-has-shell");
  // 给 body 加 mm-has-shell 标记后动态注入 <style>：只在此标记存在时隐藏旧类 .back-home/.back-games/.hardware-back 与
  // #hardware-theme-toggle（!important 压过页面原样式），避免与共享顶栏重复；.mm-page 设 position:relative 提供定位上下文。
  // 这些规则只在 JS 加上类后才生效，无脚本时静态页面仍保留旧返回按钮作为回退。最后把 footer 追加到 body 末尾。
  var style = document.createElement("style");
  style.textContent =
    "body.mm-has-shell .back-home,body.mm-has-shell .back-games,body.mm-has-shell .hardware-back{display:none!important}body.mm-has-shell #hardware-theme-toggle{display:none!important}" +
    "body.mm-has-shell.mm-page{position:relative}";
  document.head.appendChild(style);

  document.body.appendChild(footer);

  /* ------------------------ 页脚：站点可达性探针 ------------------------ */
  // 只探测静态站是否可达：HEAD /status.json?t=时间戳，5 秒超时；连续失败 2 次才从“在线”切“离线”，
  // 成功一次就把连续失败清零；在线每 60 秒复查一次，离线/首次未成功每 30 秒重试。页面隐藏时暂停计时器，
  // 回到前台立即检查；同一时刻只允许一个请求（inFlight），AbortController 在超时时取消旧请求。
  // 这里不包含鉴权、不读 Cookie、不写存储、不发送任何业务数据，也不检查 Firebase/后端 API。
  // 不放在 SW CORE_ASSETS 里：HEAD 不是 GET，sw.js 的 fetch 分支会直接放行到网络，避免被缓存误判为在线。
  (function () {
    var statusEl = footer.querySelector ? footer.querySelector("[data-site-status]") : null;
    if (!statusEl) return;
    // 上限与阈值集中在这里：60s 在线复查、30s 失败重试、5s 单次超时、连续 2 次失败才算离线。
    var ONLINE_INTERVAL_MS = 60000;
    var OFFLINE_INTERVAL_MS = 30000;
    var TIMEOUT_MS = 5000;
    var FAILS_TO_OFFLINE = 2;
    var state = "checking";
    var fails = 0;
    var timer = null;
    var inFlight = false;

    // 只在状态变化时写 DOM；初始“检测中”与重复结果都不触碰文字，避免读屏器反复播报。
    // 参数 next：'checking' | 'online' | 'offline' | 'local'；无返回值；副作用是改状态文字与 data-site-status-state。
    function setStatus(next) {
      if (next === state) return;
      state = next;
      var text = next === "online" ? "在线" : next === "offline" ? "离线" : next === "local" ? "本地预览" : "检测中";
      statusEl.textContent = text;
      var mark = statusEl.parentNode;
      if (mark && mark.setAttribute) mark.setAttribute("data-site-status-state", next);
    }

    // 统一管理单次计时器；隐藏页面不排程，由 visibilitychange 回到前台时重新触发。
    // 参数 ms：距下一次检查的毫秒数（在线 60000 / 离线或首次失败 30000 / 回到前台 0）；无返回值；副作用是清旧计时器并按可见性排新计时器。
    function schedule(ms) {
      if (timer) { clearTimeout(timer); timer = null; }
      if (document.hidden) return;
      timer = setTimeout(function () { timer = null; check(); }, ms);
    }

    // 发起一次静态可达性检查：无参数、无返回值（异步）；副作用是发 HEAD 请求、按结果更新状态并安排下一次检查。
    // 失败时只增加连续失败计数，达到 2 次才离线；在途标记与 5 秒超时防止请求堆积。
    function check() {
      if (inFlight || document.hidden) return;
      inFlight = true;
      var ctrl = typeof AbortController === "function" ? new AbortController() : null;
      // 同一个 5 秒计时器同时做两件事：中止在途请求 + 让 timeoutPromise 拒绝。
      // 用 Promise.race 保证即使旧浏览器不支持 AbortController 或 fetch 不响应 abort，5 秒也算一次失败。
      var rejectTimeout = null;
      var timeoutPromise = new Promise(function (_, reject) { rejectTimeout = reject; });
      var timeoutId = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        if (rejectTimeout) rejectTimeout(new Error("status timeout"));
      }, TIMEOUT_MS);
      var opts = { method: "HEAD", cache: "no-store", credentials: "omit" };
      if (ctrl) opts.signal = ctrl.signal;
      var req;
      try { req = fetch("/status.json?t=" + Date.now(), opts); }
      catch (e) { req = Promise.reject(e); }
      Promise.race([req, timeoutPromise]).then(function (res) {
        if (!res || !res.ok) throw new Error("status " + (res ? res.status : "bad response"));
        fails = 0;
        setStatus("online");
      }).catch(function () {
        fails += 1;
        if (fails >= FAILS_TO_OFFLINE) setStatus("offline");
      }).then(function () {
        clearTimeout(timeoutId);
        inFlight = false;
        schedule(state === "online" ? ONLINE_INTERVAL_MS : OFFLINE_INTERVAL_MS);
      });
    }

    // file:// 等非 HTTP(S) 预览没有 /status.json，直接显示“本地预览”并且不发网络请求。
    if (!window.location || !/^https?:$/.test(window.location.protocol)) {
      setStatus("local");
      return;
    }
    // 页面加载稳定后再首检，不抢首屏；若 defer 执行时 load 已经结束（旧浏览器/缓存命中）就直接排 0ms。
    if (document.readyState === "complete") schedule(0);
    else window.addEventListener("load", function () { schedule(0); }, { once: true });
    // 页面隐藏暂停下一次；回到前台若没有在途请求则立即检查，不等待剩余 60s/30s 计时。
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (timer) { clearTimeout(timer); timer = null; }
      } else if (!inFlight) {
        schedule(0);
      }
    });
  })();

  /* ------------------------ C：轻量加载/过渡（2026-12-23） ------------------------ */
  // 1) 懒加载图片淡入（图片本来就在加载时，不隐藏已加载/缓存命中的图）
  (function () {
    // 懒加载图片淡入 IIFE：脚本执行时页面已解析，这里只选带原生 loading="lazy" 的图片（滚动接近才下载）。
    // 给尚未完成的图加 mm-img-pending（site-system.css 中 opacity:0），等 load/error 后换成 mm-img-ready 淡入（由 CSS 过渡）。
    // 已 complete 的图（缓存命中、之前已加载或已失败）直接跳过，避免先隐藏再显示造成闪烁或永远透明。
    // 循环里的 (function (img) {...})(imgs[i]) 是一个 IIFE：把该轮 i 的 img 作为实参捕捉住，给这张图单独绑定回调。
    // 若直接在 for(var i...) 里写回调，所有闭包共享最终的 i，监听都会指向最后一张图。该 IIFE 无额外参数声明、无返回值，只改 class。
    var imgs = document.querySelectorAll('img[loading="lazy"]');
    for (var i = 0; i < imgs.length; i++) {
      (function (img) {
        if (img.complete) return;
        img.classList.add('mm-img-pending');
        // ready 是 load/error 共用的完成回调：无参数、无返回值；移除 mm-img-pending 并加 mm-img-ready，让图片显示并淡入。
        // 成功与出错都算“完成”：坏图也要去掉透明状态，不能让它永久占位隐形。
        function ready() {
          img.classList.remove('mm-img-pending');
          img.classList.add('mm-img-ready');
        }
        // 成功加载或失败都调同一个 ready；{ once: true } 让每种监听只生效一次，触发后浏览器自动解绑。
        img.addEventListener('load', ready, { once: true });
        img.addEventListener('error', ready, { once: true });
      })(imgs[i]);
    }
  })();

  // 2) 离线提示条（只提示，不阻塞操作；恢复网络自动收起）
  (function () {
    // 离线提示 IIFE：动态建底部胶囊 .mm-net-banner（固定定位等样式见 site-system.css），role="status" 与 aria-live="polite"
    // 让读屏器在内容变化时温和播报；初始 hidden。只做提示，不拦截任何操作、不缓存数据。
    var banner = document.createElement('div');
    banner.className = 'mm-net-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.hidden = true;
    document.body.appendChild(banner);
    // update：无参数、无返回值；读 navigator.onLine，只有严格为 false 才认定离线，显示横幅并将 textContent 设为提示句；
    // 在线时 hidden=true 且清空文本。onLine 只是浏览器估计（可能有网但后端不可达，或离线状态更新滞后），这里按原行为只作提示。
    function update() {
      var offline = navigator.onLine === false;
      banner.hidden = !offline;
      banner.textContent = offline ? '当前离线 —— 部分内容可能加载失败' : '';
      // 2026-12-29 第十一轮：离线固定胶囊不能盖住页脚底部版权/模式；加类给页脚底部多留胶囊高度。
      try { document.body.classList.toggle('mm-net-offline', offline); } catch (e) {}
    }
    // offline/online 事件由浏览器网络状态变化触发；把同一个 update 直接注册为回调（无参数、无返回值），事件到达后重读状态。
    // 现在立即 update() 一次，处理页面打开时就已经离线或在线的情况；监听挂在 window 上、无清理句柄，在页面生命周期内常驻。
    window.addEventListener('offline', update);
    window.addEventListener('online', update);
    update();
  })();


  /* ------------------------ 按钮按触反馈兜底（Pointer/Mouse/Touch） ------------------------ */
  (function () {
  // 按钮按压反馈兜底 IIFE：某些按钮没有原生 :active 持续感或触屏抬起延迟；本段监听按下给匹配元素加 is-pressed 类（由 CSS 画缩放/颜色），
  // 松开、取消或失焦时移除。同时监听 Pointer、Mouse、Touch 三套事件是兼容不同浏览器/输入设备（老浏览器没有 Pointer Events）。
    // selector：哪些元素算可反馈按钮。包含 button 标签与站点几类按钮 class（.btn/.mm-btn/.mm-icon-btn/.mm-back-home）；
    // pressed 记住当前唯一带 is-pressed 的元素，clear() 时只移除这一个，避免多个按钮同时“按着”。
    var selector = "button, .btn, .mm-btn, .mm-icon-btn, .mm-back-home";
    var pressed = null;
    // clear：无参数、无返回值；如果有记下的 pressed，就移除它的 is-pressed 并清空记录。可重复调用（幂等），无其它副作用。
    function clear() { if (pressed) { pressed.classList.remove("is-pressed"); pressed = null; } }
    // press：按下处理器，参数 e 是 pointerdown/mousedown/touchstart 事件；无返回值。只认主按钮：pointerdown 时 e.button 存在且不为 0
    // （右键/中键）就忽略；触摸/触控笔通常 button=0。用 closest(selector) 从事件目标向上找命中的按钮，找不到或按钮 disabled 就返回。
    // 命中先 clear() 上一次的按压状态，再记 pressed=t 并加 is-pressed；不改按钮的 disabled 或默认点击行为。
    function press(e) {
      if (e.type === "pointerdown" && e.button !== undefined && e.button !== 0) return;
      var t = e.target && e.target.closest ? e.target.closest(selector) : null;
      if (!t || t.disabled) return;
      clear();
      pressed = t;
      t.classList.add("is-pressed");
    }
    // 三套按下事件都用 capture:true 在捕获阶段监听（即使目标脚本阻止冒泡也能先看到），passive:true 表明不会 preventDefault，
    // 让浏览器可优化触屏滚动。同一手势在支持 Pointer 的浏览器可能同时触发 Pointer 与 Mouse/Touch；重复 press 会先 clear 再标记同一元素，结果一致。
    document.addEventListener("pointerdown", press, { passive: true, capture: true });
    document.addEventListener("mousedown", press, { passive: true, capture: true });
    document.addEventListener("touchstart", press, { passive: true, capture: true });
    // 释放事件：三种输入的抬起/取消都调 clear（直接传函数引用，忽略事件参数），取消与失焦也要清，防止按住后拖出/切窗口留下永久 is-pressed。
    // forEach 匿名回调：参数 ev 是事件名字符串，无返回值；为每个事件名注册同一 clear，passive:true + capture:true 与按下阶段对应。
    ["pointerup", "pointercancel", "mouseup", "touchend", "touchcancel"].forEach(function (ev) {
      document.addEventListener(ev, clear, { passive: true, capture: true });
    });
    // window blur 也清一次：窗口失去焦点或切标签时浏览器可能不送 up 事件，避免样式卡在按下的缩放态。
    window.addEventListener("blur", clear);
  })();


  /* ------------------------ 多态按钮：模式/AI先手 选中态与 ARIA（2026-12-23） ------------------------ */
  (function () {
  // 多态按钮 ARIA 同步 IIFE：面向仍在用内联 onclick 的旧页面（围棋/五子棋/国际象棋等的模式选择、开始按钮、AI先手开关）。
  // 用样式类 is-selected（配合 CSS 高亮）和 aria-pressed 告诉读屏器按钮是否按下；不改 onclick 本身的行为。
    // fnName：参数 b 是按钮元素；返回 string：读取它的行内 onclick 属性（不是运行时绑定的 onclick 属性）并匹配
    // /^\s*(setMode|startGame|toggleAIFirst)\s*\(/，只认位于开头的这三类函数名之一，返回函数名字符串；不匹配返回 ""。
    // ^ 锚定开头、s* 容忍前后空白、括号必须紧跟函数名，是为了不误伤 onclick 里普通脚本或别的函数；只针对这三类旧控件。
    function fnName(b) {
      var oc = b.getAttribute("onclick") || "";
      var m = oc.match(/^\s*(setMode|startGame|toggleAIFirst)\s*\(/);
      return m ? m[1] : "";
    }
    // syncGroup：根据被点/默认按钮同步整组选中态与 ARIA。参数 btn 是目标按钮元素；无返回值。副作用是改兄弟按钮的 class 与属性。
    // 按 fnName(btn) 分支：
    //   · "setMode"/"startGame"：这是一组互斥单选项（同一父元素内）；把 btn 同父节点下所有带 onclick 的按钮逐个重置——
    //     只有被点/被选中的这一个加 is-selected 且 aria-pressed="true"，其它全部去掉并设 "false"。注意选择器是“兄弟里所有 button[onclick]”，
    //     不只筛同名函数；页面结构把互不相关的按钮混在同一父容器时要留意这个既有行为。
    //   · "toggleAIFirst"：这是一个二态开关，不是单选组；根据按钮当前可见文字是否含“开启”（正则 /开启/ 的 test）判断它是开还是关，
    //     再同步 is-selected 与 aria-pressed；所以必须在内联 onclick 改完文字之后才调用（下面点击监听用 setTimeout 延迟到之后）。
    //   · 其它名字直接忽略，不碰 DOM。父元素不存在也安全返回。
    function syncGroup(btn) {
      var name = fnName(btn);
      if (name === "setMode" || name === "startGame") {
        var p = btn.parentElement;
        if (!p) return;
        var sib = p.querySelectorAll("button[onclick]");
        for (var i = 0; i < sib.length; i++) {
          var on = sib[i] === btn;
          sib[i].classList.toggle("is-selected", on);
          sib[i].setAttribute("aria-pressed", on ? "true" : "false");
        }
      } else if (name === "toggleAIFirst") {
        var onAI = /开启/.test(btn.textContent || "");
        btn.classList.toggle("is-selected", onAI);
        btn.setAttribute("aria-pressed", onAI ? "true" : "false");
      }
    }
    // initGroups：无参数、无返回值；初始化页面已有按钮的选中态和 ARIA。遍历所有 button[onclick]，用 fnName 筛出三类旧控件：
    //   · toggleAIFirst：每个都 syncGroup（开关按自身文字决定，可多个同时开启）；
    //   · setMode/startGame：用 seen 按函数名去重，每个名字只处理首次出现的那组——在它所在父容器里找第一个同名按钮，
    //     当作默认选中项调用 syncGroup 同步整组。seen 是本次遍历的普通对象（不是 Map）；多组同名按钮中除首个所在容器外不会被初始化，
    //     这是现有页面每组只出现一次时的简化做法；点击时仍会正常同步被点那一组。
    function initGroups() {
      var seen = {};
      var all = document.querySelectorAll("button[onclick]");
      for (var i = 0; i < all.length; i++) {
        var n = fnName(all[i]);
        if (!n) continue;
        if (n === "toggleAIFirst") { syncGroup(all[i]); continue; }
        if (seen[n]) continue;
        seen[n] = true;
        // 只在按钮所在容器里找第一枚未标记的，作为默认选中
        var p = all[i].parentElement;
        var sib = p ? p.querySelectorAll("button[onclick]") : [];
        var picked = null;
        for (var j = 0; j < sib.length; j++) { if (fnName(sib[j]) === n) { picked = sib[j]; break; } }
        if (picked) syncGroup(picked);
      }
    }
    // document 级点击监听（匿名回调：参数 e 是 click 事件，无返回值）：从 e.target 向上找最近的 button[onclick]，
    // 找不到、或它不属于 fnName 认的三类按钮就 return，不干预其它按钮。其它情况用 setTimeout(..., 0) 把同步工作推迟到当前
    // 事件的目标行内 onclick 执行完之后（AI先手会在 onclick 里更新按钮文案，必须等它改完才能按文字同步选中态）。
    // 延迟回调无参数、无返回值；内部只调用 syncGroup(b)，不 preventDefault、不阻止冒泡。
    document.addEventListener("click", function (e) {
      var b = e.target && e.target.closest ? e.target.closest("button[onclick]") : null;
      if (!b) return;
      var n = fnName(b);
      if (!n) return;
      // 等内联 onclick 执行完再同步（AI 先手文案在 onclick 里更新）
      window.setTimeout(function () { syncGroup(b); }, 0);
    });
    // 初始化一次；之后每次点击由上面的延迟回调同步对应按钮组。
    initGroups();
  })();

})();
