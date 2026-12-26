/*
 * 文件：owner/honeypot.js —— 站长中心「蜜罐看板」唯一交互脚本。
 * 数据来源：只用当前登录用户的短期 Firebase ID Token 调站长专用接口 GET /api/honeypot/stats；不直读 Firestore、不硬编码记录。
 * 权限：先用 site-config.js 的 MMOwner.isOwner（真实 User + UID 匹配 + emailVerified === true）决定是否显示看板与发请求；
 *       非站长（未登录、普通用户、站长 UID 但邮箱未验证）只显示「这里只有站长能看」，不发统计请求、不渲染任何数据。
 *       即使有人改前端显示，后端 requireOwner 仍会独立拒绝游客 401 / 普通用户 403，前端隐藏不是安全边界。
 * 渲染：所有记录字段（来源概览/路径等）一律 createElement + textContent 当纯文本写入，不使用 innerHTML，防注入。
 */
(function () {
    "use strict";

    var API_BASE = "https://maomao-admin-api.onrender.com";
    var STATS_URL = API_BASE + "/api/honeypot/stats";
    var TYPE_LABELS = { "visit": "打开了假后台", "login_attempt": "试了登录" };

    function $(id) { return document.getElementById(id); }
    var elLoading = $("hpLoading"), elGate = $("hpGate"), elBoard = $("hpBoard");
    var elGateTitle = $("hpGateTitle"), elGateMsg = $("hpGateMsg");
    var elRefresh = $("hpRefresh"), elNotice = $("hpNotice"), elUpdated = $("hpUpdated");
    var elTotal = $("hpTotal"), elToday = $("hpToday"), elCountNote = $("hpCountNote");
    var elEmpty = $("hpEmpty"), elTableWrap = $("hpTableWrap"), elRows = $("hpRows");

    var statsSeq = 0;       // 只接受最后一次请求的响应，防止退出/连续刷新时旧响应回写页面
    var loading = false;    // 防手动刷新连点
    var ownerReady = false; // 当前是否已确认真实站长

    // 严格的站长判断：优先用全站统一 MMOwner；若助手缺失则用同款 UID + emailVerified 兜底，绝不只看“已登录”。
    function isRealOwner(user) {
        if (!user) return false;
        if (window.MMOwner && typeof window.MMOwner.isOwner === "function") return window.MMOwner.isOwner(user) === true;
        var ownerUid = window.SITE_OWNER_UID;
        return !!(ownerUid && user.uid === ownerUid && user.emailVerified === true);
    }

    // 北京时间显示：后端给 ISO UTC；无效/缺失给“时间未知”。只用于显示，不参与权限。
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
    function clearRecords() {
        elRows.textContent = "";
        elTotal.textContent = "0";
        elToday.textContent = "0";
        elCountNote.textContent = "";
        elTableWrap.hidden = true;
        elEmpty.hidden = true;
    }

    // 隐藏看板与所有数据，显示友好拦截卡；非站长不会触发任何网络请求。
    function showGate(user) {
        ownerReady = false;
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
    function showNotice(text, kind) {
        if (!text) { elNotice.hidden = true; elNotice.textContent = ""; elNotice.className = "hp-notice"; return; }
        elNotice.textContent = text;
        elNotice.className = "hp-notice" + (kind ? " is-" + kind : "");
        elNotice.hidden = false;
    }

    // 设置刷新按钮忙碌态，防止重复点击，并给出明确中文文案。
    function setLoading(next) {
        loading = !!next;
        elRefresh.disabled = loading;
        elRefresh.textContent = loading ? "刷新中…" : "刷新数据";
    }

    // 用纯 DOM API 创建一条记录行；桌面是表格行，手机由 CSS 改为堆叠卡片（td[data-label] 为字段名）。
    function buildRow(item) {
        var tr = document.createElement("tr");
        var type = item && item.type === "login_attempt" ? "login_attempt" : "visit";
        var cells = [
            { label: "时间", text: formatTime(item && item.time), cls: "hp-time" },
            { label: "类型", text: TYPE_LABELS[type] || "未知事件", cls: "hp-tag-cell", tag: type },
            { label: "来源概览", text: (item && typeof item.source === "string" && item.source) ? item.source : "未知来源", cls: "hp-source" },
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
            } else {
                td.textContent = c.text;
            }
            tr.appendChild(td);
        });
        return tr;
    }

    // 把接口返回的 {total,today,recent} 填进看板；只接受数组与有限数字，字段全部按纯文本渲染。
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
    function messageForStatus(status) {
        if (status === 429) return "刷新太频繁，请稍后再试。";
        if (status === 500) return "读取失败：后台服务暂时不可用，请稍后再试。";
        if (status === 503) return "读取失败：请求超时，请稍后再试。";
        return "读取失败：后台服务暂时不可用，请稍后再试。";
    }

    /*
     * 拉取统计。manual=true 表示用户点击了刷新；无论自动首次加载还是手动，都只向站长接口发一个 GET。
     * 副作用：按钮忙碌、提示条、数据表更新；若身份期间失效/被降权，立即转回拦截卡并丢弃响应。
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
                if (manual) showNotice("已刷新。", "ok");
            });
        }).catch(function () {
            if (seq !== statsSeq) return;
            showNotice("读取失败：暂时连不上后台服务，请检查网络后重试。", "error");
        }).then(function () {
            if (seq === statsSeq) setLoading(false);
        });
    }

    if (elRefresh) elRefresh.addEventListener("click", function () { loadStats(true); });

    // 初始化 Firebase Auth：本页只加载 app + auth compat（无 firestore SDK），与全站同一份 firebase-config.js。
    try {
        if (!window.firebase || !firebase.initializeApp || !firebase.auth) throw new Error("firebase unavailable");
        if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
        var auth = firebase.auth();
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
})();
