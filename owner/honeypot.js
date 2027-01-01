/*
 * 文件：owner/honeypot.js —— 站长中心「蜜罐看板」唯一交互脚本。
 * 数据来源：只用当前登录用户的短期 Firebase ID Token 调站长专用接口 GET /api/honeypot/stats；不直读 Firestore、不硬编码记录。
 * 权限：先用 site-config.js 的 MMOwner.isOwner（真实 User + UID 匹配 + emailVerified === true）决定是否显示看板与发请求；
 *       非站长（未登录、普通用户、站长 UID 但邮箱未验证）只显示「这里只有站长能看」，不发统计请求、不渲染任何数据。
 *       即使有人改前端显示，后端 requireOwner 仍会独立拒绝游客 401 / 普通用户 403，前端隐藏不是安全边界。
 * 渲染：所有记录字段（来源概览/路径等）一律 createElement + textContent 当纯文本写入，不使用 innerHTML，防注入。
 */
/*
 * 补充说明（给新手）：
 *   · 加载方式：只被 owner/honeypot.html 在 Firebase app/auth compat SDK 与 firebase-config.js 之后用 defer 加载；执行时页面 DOM 已解析完。
 *   · 依赖的全局：window.firebase（只用到 auth）、window.FIREBASE_CONFIG、window.MMOwner（site-config.js 提供；缺失时才退回到 UID + emailVerified 的严格兜底）。
 *   · 绑定的 DOM：#hpLoading、#hpGate、#hpBoard、#hpGateTitle、#hpGateMsg、#hpRefresh、#hpNotice、#hpUpdated、#hpTotal、#hpToday、
 *     #hpCountNote、#hpEmpty、#hpTableWrap、#hpRows（改名要同步 honeypot.html）。
 *   · 数据流：onAuthStateChanged → isRealOwner(user)？
 *       否 → showGate()：显示拦截卡，不发任何统计请求，并清空之前可能渲染过的记录；
 *       是 → 先渲染空的“安静看板”占位 → loadStats(false) 取 ID Token → GET 统计接口（Authorization: Bearer）→ 再次确认身份与请求序号 → renderStats()。
 *   · 边界：接口地址只在下方常量出现；前端隐藏/显示只是体验，不是安全边界，后端 requireOwner 对每个请求独立校验。Token 只放请求头，不写 URL、不写本地存储、不打印。
 *   · 修改注意：字段/接口结构与后台同步；新增展示字段仍用 textContent；改本文件后按仓库惯例递增 honeypot.html 的 honeypot.js?v= 与 sw.js 的 CACHE_NAME（纯注释改动不需要）。
 */
(function () {
    "use strict";

    // 站长专用后台 API 的基地址（与站长中心其它页面共用同一服务）；本页只拼出蜜罐统计的读取接口路径。
    // 地址值只保留在代码里、注释不复述；它属于公开前端配置，不是密钥。迁移后台域名时全站调用方要一起改。
    var API_BASE = "https://maomao-admin-api.onrender.com";
    var STATS_URL = API_BASE + "/api/honeypot/stats";
    // 后端统计接口返回的 type 枚举 → 页面中文标签；未知类型在 buildRow() 里回退为“未知事件”。
    var TYPE_LABELS = { "visit": "打开了假后台", "login_attempt": "试了登录" };

    /**
     * 按 id 取 DOM 元素的简写。
     * @param {string} id 元素 id；@returns {HTMLElement|null} 找不到时返回 null（页面结构固定，正常不会缺）。
     */
    function $(id) { return document.getElementById(id); }
    // 三个状态区块与看板内部节点的引用：脚本只通过它们更新界面，不再查询其它节点。
    var elLoading = $("hpLoading"), elGate = $("hpGate"), elBoard = $("hpBoard");
    var elGateTitle = $("hpGateTitle"), elGateMsg = $("hpGateMsg");
    var elRefresh = $("hpRefresh"), elNotice = $("hpNotice"), elUpdated = $("hpUpdated");
    var elTotal = $("hpTotal"), elToday = $("hpToday"), elCountNote = $("hpCountNote");
    var elEmpty = $("hpEmpty"), elTableWrap = $("hpTableWrap"), elRows = $("hpRows");

    var statsSeq = 0;       // 只接受最后一次请求的响应，防止退出/连续刷新时旧响应回写页面
    var loading = false;    // 防手动刷新连点
    var ownerReady = false; // 当前是否已确认真实站长
    var statsLoaded = false; // 是否已至少成功加载过一次蜜罐统计（仅成功后才允许记蜜罐已读）

    // 严格的站长判断：优先用全站统一 MMOwner；若助手缺失则用同款 UID + emailVerified 兜底，绝不只看“已登录”。
    /**
     * 判断一个 Firebase 用户对象是否为“真实站长”。
     * @param {object|null} user firebase.auth().currentUser（或 null）。
     * @returns {boolean} 只有真实 User、UID 与站点配置一致且 emailVerified === true 才返回 true；未验证、普通用户、游客一律 false。
     * Passkey 登录的 Custom Token 由后端显式写入 email_verified:true 自定义声明，因此这里仍按 emailVerified 识别；
     * 该判断只用于前端体验层，即使被绕过，后端 requireOwner 仍会独立校验并拒绝无权限请求。
     */
    function isRealOwner(user) {
        if (!user) return false;
        if (window.MMOwner && typeof window.MMOwner.isOwner === "function") return window.MMOwner.isOwner(user) === true;
        var ownerUid = window.SITE_OWNER_UID;
        return !!(ownerUid && user.uid === ownerUid && user.emailVerified === true);
    }

    // 北京时间显示：后端给 ISO UTC；无效/缺失给“时间未知”。只用于显示，不参与权限。
    /**
     * 把接口返回的 ISO 时间（UTC）格式化为北京时间中文显示。
     * @param {string} iso 例如带 Z 的 ISO 字符串；缺失或无法解析时返回“时间未知”。
     * @returns {string} 年-月-日 时:分:秒（24 小时制、北京时间）；Intl 不可用时退回浏览器本地格式。
     * 纯函数，只影响展示文案，不参与任何权限或排序。
     */
    function formatTime(iso) {
        var d = new Date(String(iso || ""));
        if (isNaN(d.getTime())) return "时间未知";
        try {
            return new Intl.DateTimeFormat("zh-CN", {
                timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
                hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
            }).format(d);
        } catch (e) {
            return d.toLocaleString("zh-CN");
        }
    }

    // 记录区清空：退出/降权/401/403 时立即移除已渲染内容，避免旧数据留在隐藏页面里。
    /**
     * 清空看板里的数字、行内容与提示文本，并隐藏空状态和表格（不动 #hpBoard 外壳的显隐）。
     * @returns {void}；副作用是改 #hpRows 等节点的 textContent 与隐藏状态；用于退出、降权、拦截与 401/403。
     */
    function clearRecords() {
        elRows.textContent = "";
        elTotal.textContent = "0";
        elToday.textContent = "0";
        elCountNote.textContent = "";
        elTableWrap.hidden = true;
        elEmpty.hidden = true;
    }

    // 隐藏看板与所有数据，显示友好拦截卡；非站长不会触发任何网络请求。
    /**
     * 切到“非站长”拦截状态：停用看板、清空记录、作废在途统计响应，并按是否已登录给出不同中文提示。
     * @param {object|null} user 当前 Firebase 用户；已登录但不是站长时提示当前账号不是站长，未登录时提示先登录站长账号。
     * @returns {void}；副作用：改隐藏状态/按钮/提示；statsSeq++ 让旧请求即使稍后返回也被丢弃；不发请求。
     */
    function showGate(user) {
        ownerReady = false;
        statsLoaded = false;
        statsSeq++; // 让在途的旧统计响应失效
        loading = false;
        elRefresh.disabled = false;
        elRefresh.textContent = "刷新数据";
        clearRecords();
        elNotice.hidden = true;
        elNotice.textContent = "";
        elBoard.hidden = true;
        elLoading.hidden = true;
        elGate.hidden = false;
        if (user) {
            elGateTitle.textContent = "这里只有站长能看";
            elGateMsg.textContent = "这里只有站长能看，你不是站长哦。普通访客请回首页继续逛。";
        } else {
            elGateTitle.textContent = "这里只有站长能看";
            elGateMsg.textContent = "请先使用站长账号登录。普通访客请回首页继续逛。";
        }
    }

    // 显示页面提示条：kind = "error" / "ok" / ""；隐藏时同时清空文本。
    /**
     * 显示或隐藏 #hpNotice 提示条。
     * @param {string} text 提示文字；空文本等价于清空并隐藏提示条。
     * @param {string} [kind] "error"（红）或 "ok"（绿）；空串为中性样式。使用 textContent 写入，纯文本安全。
     * @returns {void}；只改 #hpNotice 的文本、className 与 hidden。
     */
    function showNotice(text, kind) {
        if (!text) { elNotice.hidden = true; elNotice.textContent = ""; elNotice.className = "hp-notice"; return; }
        elNotice.textContent = text;
        elNotice.className = "hp-notice" + (kind ? " is-" + kind : "");
        elNotice.hidden = false;
    }

    // 设置刷新按钮忙碌态，防止重复点击，并给出明确中文文案。
    /**
     * 切换看板“读取中”状态。
     * @param {boolean} next true=请求进行中（loading 标志为真、按钮禁用、文案“刷新中…”），false=恢复正常。
     * @returns {void}；也同步内存标志 loading，loadStats() 用它拦截连点。
     */
    function setLoading(next) {
        loading = !!next;
        elRefresh.disabled = loading;
        elRefresh.textContent = loading ? "刷新中…" : "刷新数据";
    }

    /** 是否是可用于 IP 详情查询的 IP 文本（粗校验；真正校验在后端）。 */
    function isIpLike(raw) {
        var s = String(raw || "").trim();
        if (!s || s === "unknown") return false;
        if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) return s.split(".").every(function (n) { var x = Number(n); return x >= 0 && x <= 255; });
        return s.indexOf(":") > 0 && /^[0-9a-fA-F:]+$/.test(s);
    }

    /** 把来源概览里的 IP 做成可点击按钮：点击打开共用组件的 IP 详情（2026-12-28 v2）。 */
    function appendSourceCell(td, item, text) {
        var ip = (item && typeof item.ip === "string" && isIpLike(item.ip)) ? item.ip.trim() : "";
        var rest = text;
        if (!ip) {
            var first = text.split(/ · |\s+/)[0];
            if (isIpLike(first)) ip = first;
        }
        if (!ip || !window.MMVisitLog || typeof window.MMVisitLog.openIp !== "function") {
            td.textContent = text;
            return;
        }
        if (text.indexOf(ip) === 0) rest = text.slice(ip.length);
        else rest = text.replace(ip, "");
        rest = rest.replace(/^\s*(?:·\s*)?/, "");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vl-ip-link hp-ip-link";
        btn.textContent = ip;
        btn.setAttribute("aria-label", "查看 IP " + ip + " 的关联记录");
        btn.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();
            try { window.MMVisitLog.openIp(ip); } catch (err) {}
        });
        td.appendChild(btn);
        if (rest) td.appendChild(document.createTextNode(" · " + rest));
    }

    // 用纯 DOM API 创建一条记录行；桌面是表格行，手机由 CSS 改为堆叠卡片（td[data-label] 为字段名）。
    /**
     * 把一条最近记录转成 <tr>（4 个 td：时间、类型、来源概览、路径）。
     * @param {{time?:string,type?:string,source?:string,path?:string}} item 接口返回的最近记录项；字段缺失/类型不对都有中文回退。
     * @returns {HTMLTableRowElement} 未插入页面的行节点。type 只认 "login_attempt"，其余一律按 "visit" 渲染；来源/路径用 textContent，
     *   不使用 innerHTML；每个 td 都带 data-label，手机断点靠它显示字段名（见 honeypot.css 的 td::before）。
     */
    function buildRow(item) {
        var tr = document.createElement("tr");
        var type = item && item.type === "login_attempt" ? "login_attempt" : "visit";
        var cells = [
            { label: "时间", text: formatTime(item && item.time), cls: "hp-time" },
            { label: "类型", text: TYPE_LABELS[type] || "未知事件", cls: "hp-tag-cell", tag: type },
            { label: "来源概览", text: (item && typeof item.source === "string" && item.source) ? item.source : "未知来源", cls: "hp-source", source: true },
            { label: "路径", text: (item && typeof item.path === "string" && item.path) ? item.path : "/old-admin/", cls: "hp-path" }
        ];
        cells.forEach(function (c) {
            var td = document.createElement("td");
            td.setAttribute("data-label", c.label);
            if (c.cls) td.className = c.cls;
            if (c.tag) {
                // 类型用带颜色的小标签，便于一眼区分“打开了假后台”和“试了登录”。
                var tag = document.createElement("span");
                tag.className = "hp-tag " + (c.tag === "login_attempt" ? "hp-tag--login" : "hp-tag--visit");
                tag.textContent = c.text;
                td.appendChild(tag);
            } else if (c.source) {
                appendSourceCell(td, item, c.text);
            } else {
                td.textContent = c.text;
            }
            tr.appendChild(td);
        });
        return tr;
    }

    // 把接口返回的 {total,today,recent} 填进看板；只接受数组与有限数字，字段全部按纯文本渲染。
    /**
     * 把统计接口响应渲染到看板。
     * @param {{total?:*,today?:*,recent?:Array}} data 接口 JSON；total/today 用 Number 转换，只接受非负有限数字并向下取整（否则 0）；
     *   recent 不是数组或缺失时按空数组处理。
     * @returns {void}；副作用：更新 #hpTotal/#hpToday/#hpUpdated，清空并重建 #hpRows（DocumentFragment 批量插入），在“安静空状态”和表格之间切换，
     *   并写 #hpCountNote（有记录显示“显示最近 N 条”，空则不显示）。空数组不会显示空表格。
     */
    function renderStats(data) {
        var total = Number(data && data.total);
        var today = Number(data && data.today);
        var recent = data && Array.isArray(data.recent) ? data.recent : [];
        elTotal.textContent = String(Number.isFinite(total) && total >= 0 ? Math.floor(total) : 0);
        elToday.textContent = String(Number.isFinite(today) && today >= 0 ? Math.floor(today) : 0);
        elRows.textContent = "";
        if (!recent.length) {
            elEmpty.hidden = false;
            elTableWrap.hidden = true;
            elCountNote.textContent = "";
        } else {
            elEmpty.hidden = true;
            elTableWrap.hidden = false;
            var frag = document.createDocumentFragment();
            recent.forEach(function (item) { frag.appendChild(buildRow(item)); });
            elRows.appendChild(frag);
            elCountNote.textContent = "显示最近 " + recent.length + " 条";
        }
        elUpdated.textContent = "更新于 " + formatTime(new Date().toISOString()) + "（北京时间）";
    }

    // 手动刷新失败时保留上一次成功的数据，只显示友好的中文错误，不把原始异常/令牌写到页面或控制台。
    /**
     * 把 HTTP 状态码翻成中文失败提示（只用于手动刷新时的提示条，不渲染到日志或控制台）。
     * @param {number} status HTTP 响应状态码；429=太频繁，500=后台暂时不可用，503=请求超时，其余走通用兜底。
     * @returns {string} 固定中文文案。
     */
    function messageForStatus(status) {
        if (status === 429) return "刷新太频繁，请稍后再试。";
        if (status === 500) return "读取失败：后台服务暂时不可用，请稍后再试。";
        if (status === 503) return "读取失败：请求超时，请稍后再试。";
        return "读取失败：后台服务暂时不可用，请稍后再试。";
    }

    /*
     * 拉取统计。manual=true 表示用户点击了刷新；无论自动首次加载还是手动，都只向站长接口发一个 GET。
     * 副作用：按钮忙碌、提示条、数据表更新；若身份期间失效/被降权，立即转回拦截卡并丢弃响应。
     * @param {boolean} manual 是否用户手动点“刷新数据”（手动成功会显示“已刷新。”，失败才显示错误提示；自动首次加载静默失败，仅写提示条）。
     * @returns {void}；loading 中或未确认为站长时直接返回。每次请求先取 seq=++statsSeq，任何 await 之后都先比较 seq 是否仍是最新、再确认当前用户还是真实站长；
     *   401/403 立即 showGate() 并覆盖拦截卡提示为“登录状态已过期/没有查看权限”；其它非 2xx 与网络失败都显示中文错误并保留上一次成功的数据。
     *   链尾的 then 只在 seq 仍最新时调用 setLoading(false)，旧请求不会把新请求的忙碌态提前清掉。
     */
    function loadStats(manual) {
        if (loading || !ownerReady) return;
        var user = window.firebase && firebase.auth ? firebase.auth().currentUser : null;
        if (!isRealOwner(user)) { showGate(user); return; }
        var seq = ++statsSeq;
        setLoading(true);
        if (manual) showNotice("", "");
        user.getIdToken().then(function (token) {
            // ID Token 只放 Authorization 请求头，不写 URL、不写存储、不打印。
            return fetch(STATS_URL, {
                method: "GET",
                headers: { "Authorization": "Bearer " + token },
                mode: "cors",
                credentials: "omit",
                cache: "no-store"
            });
        }).then(function (res) {
            if (seq !== statsSeq) return null;
            // 异步返回时再次确认仍是同一真实站长；若已退出/切换普通账号，丢弃响应不渲染。
            if (!isRealOwner(window.firebase && firebase.auth ? firebase.auth().currentUser : null)) { showGate(null); return null; }
            if (res.status === 401) { showGate(window.firebase.auth().currentUser); elGateMsg.textContent = "登录状态已过期，请重新登录站长账号。"; return null; }
            if (res.status === 403) { showGate(window.firebase.auth().currentUser); elGateMsg.textContent = "这里只有站长能看，当前账号没有查看权限。"; return null; }
            if (!res.ok) {
                showNotice(messageForStatus(res.status), "error");
                return null;
            }
            return res.json().then(function (data) {
                if (seq !== statsSeq) return;
                renderStats(data || {});
                statsLoaded = true;
                if (manual) showNotice("已刷新。", "ok");
                markHoneypotRead(); // 仅真实成功响应且蜜罐面板可见时记已读；占位渲染/失败不标记
            });
        }).catch(function () {
            if (seq !== statsSeq) return;
            showNotice("读取失败：暂时连不上后台服务，请检查网络后重试。", "error");
        }).then(function () {
            if (seq === statsSeq) setLoading(false);
        });
    }

    // “刷新数据”按钮：只在 ownerReady 且不在 loading 时真正发请求（loadStats 内部会检查），成功后显示“已刷新。”。
    if (elRefresh) elRefresh.addEventListener("click", function () { loadStats(true); });

    // 初始化 Firebase Auth：本页只加载 app + auth compat（无 firestore SDK），与全站同一份 firebase-config.js。
    try {
        if (!window.firebase || !firebase.initializeApp || !firebase.auth) throw new Error("firebase unavailable");
        if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
        var auth = firebase.auth();
        // 登录状态回调（首次注册时异步触发一次，之后登录/退出/Token 刷新/邮箱验证变化都会再触发）：
        // 是真实站长 → 显示看板、先渲染空占位并调 loadStats(false) 拉取；否则 → showGate(user) 只显示友好拦截卡。
        auth.onAuthStateChanged(function (user) {
            if (isRealOwner(user)) {
                ownerReady = true;
                elGate.hidden = true;
                elLoading.hidden = true;
                elBoard.hidden = false;
                showNotice("", "");
                renderStats({ total: 0, today: 0, recent: [] }); // 先显示安静空状态，真实数据由紧接着的接口返回替换
                elUpdated.textContent = "正在读取最新记录…";
                loadStats(false);
            } else {
                showGate(user);
            }
        });
    } catch (e) {
        // 初始化失败时绝不显示看板；只给友好中文提示，不向页面/控制台泄露内部错误对象。
        ownerReady = false;
        elLoading.hidden = true;
        elBoard.hidden = true;
        elGate.hidden = false;
        elGateTitle.textContent = "这里只有站长能看";
        elGateMsg.textContent = "登录组件加载失败，请稍后刷新页面，或回站长中心重试。";
    }

    /**
     * 蜜罐看板成功显示后记「蜜罐」已读（owner-nav.js v4）：仅在真实站长且蜜罐面板可见时调用；
     * 访问记录标签页（#hpVisitsPanel）显示时不标记蜜罐，只由 visit-log.js 标记访问记录。
     */
    function markHoneypotRead() {
        if (!ownerReady || !statsLoaded) return;
        var panelHoney = $("hpHoneyPanel");
        if (panelHoney && panelHoney.hidden) return;
        try { if (window.OwnerAdminNav && typeof window.OwnerAdminNav.markRead === "function") window.OwnerAdminNav.markRead("honeypot"); } catch (e) {}
    }

    /**
     * 蜜罐看板 / 访问记录 两个标签页的显隐切换（2026-12-28 新增）。
     * 只改 #hpHoneyPanel、#hpVisitsPanel 的 hidden 与两个按钮的 aria-selected / tabindex；
     * 不触碰蜜罐原有统计、表格、权限与请求逻辑。切到访问记录时才调用共用组件 MMVisitLog.activate()（懒加载）。
     * 蜜罐与访问记录都只对真实站长显示：外层 #hpBoard 仍由上面的 owner 判断控制。
     */
    function setupVisitTabs() {
        var tabHoney = $("hpTabHoney"), tabVisits = $("hpTabVisits");
        var panelHoney = $("hpHoneyPanel"), panelVisits = $("hpVisitsPanel");
        if (!tabHoney || !tabVisits || !panelHoney || !panelVisits) return;
        function select(which) {
            var visits = which === "visits";
            panelHoney.hidden = visits;
            panelVisits.hidden = !visits;
            tabHoney.classList.toggle("is-active", !visits);
            tabVisits.classList.toggle("is-active", visits);
            tabHoney.setAttribute("aria-selected", visits ? "false" : "true");
            tabVisits.setAttribute("aria-selected", visits ? "true" : "false");
            tabHoney.tabIndex = visits ? -1 : 0;
            tabVisits.tabIndex = visits ? 0 : -1;
            if (visits) {
                try { if (window.MMVisitLog && typeof window.MMVisitLog.activate === "function") window.MMVisitLog.activate(); } catch (e) {}
            } else if (ownerReady && statsLoaded) {
                // 切回蜜罐标签：若看板已成功加载过，现在才记蜜罐已读（进访问记录标签不会误清蜜罐角标）。
                markHoneypotRead();
            }
        }
        tabHoney.addEventListener("click", function () { select("honey"); });
        tabVisits.addEventListener("click", function () { select("visits"); });
        // 键盘左右方向键切换标签（WAI-ARIA tabs 常见行为；不改变其它按键）。
        [tabHoney, tabVisits].forEach(function (btn) {
            btn.addEventListener("keydown", function (e) {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                var other = btn === tabHoney ? tabVisits : tabHoney;
                other.focus();
                other.click();
            });
        });
    }
    setupVisitTabs();
})();
