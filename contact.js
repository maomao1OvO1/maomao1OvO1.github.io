/*
 * 文件：contact.js —— 联系方式留言箱（Firestore 直连，与排行榜同款架构）
 * 设计（2026-08-30 站长要求：邮箱全下线，用「国内不可达」服务规避风险）：
 *   - 前端源码零邮箱（明文/密文/密钥全部移除）；
 *   - 留言写入 Firestore（Google 直连：国内无梯子环境写不进去 = 天然筛选，与排行榜/登录行为一致）；
 *   - 需登录后留言（登录本身需要 Google 可达，双重筛选）；
 *   - 防滥用：蜜罐字段（机器人必填，填了静默失败）+ 本地 5 分钟限频 + 昵称/留言长度限制；
 *   - 失败自动入本地队列，下次打开页面自动补发（与排行榜「失败成绩待传队列」同款）。
 *
 * 【新手补充：以当前代码为准】
 *   - 上面“Firestore 直连”是最初设计背景；现在的实现已改为通过 API_BASE 指向的站长后台 API 发送，
 *     由后台用 Firebase Admin SDK 写 Firestore，浏览器不再直接调用 Google Firestore。原说明保留作背景。
 *   - 被 index.html 以 contact.js 引入；依赖留言弹窗的 DOM id（contactBox、contactHoney、contactName、
 *     contactText）、全局 firebase.auth()、localStorage、fetch；脚本末尾把 openContact / closeContact /
 *     subContact 挂到 window 供 onclick 调用，不主动初始化 Firebase。
 *   - 主要流程：点“打开留言箱” → 检查已登录才显示 → 提交时做蜜罐/必填/截断/本地限频 → 取 Firebase
 *     ID Token 放进 Authorization 请求头调后台 → 成功就关闭；认证过期要求重登，其余失败进本地队列。
 *     页面加载时若已登录，会尝试按顺序补发本地队列。
 *   - 安全提醒：蜜罐、长度截断、5 分钟限频、队列都只是浏览器端防误触/降低垃圾量的辅助，用户可以绕过；
 *     真正的身份校验和限流必须由后台完成。别在留言里收集密码、API Key 等敏感信息，localStorage 明文可见。
 *   - 修改注意：不要改动后台接口约定（/api/feedback/send、Bearer Token、{name,text}）；改本脚本后按仓库惯例同步 bump 引用页的 contact.js?v= 与 sw.js 缓存。
 *   - 2026-12-26：未登录点「联系我」不再 alert，改用 login.js 提供的 MMLoginPrompt 轻提示（去登录 / 先继续逛）；登录成功后自动继续打开留言箱；已登录/游客逻辑与后台接口不变。
 */
(function () {
    // IIFE（立即执行函数）：包住私有辅助函数和队列变量，只把三个按钮回调暴露到全局。
    "use strict";

    var API_BASE = "https://maomao-admin-api.onrender.com";   // 留言收发走官方后台 API（服务端 Admin SDK 连 Firestore，前端不再直连 Google）
    var KEY_QUEUE = "mm_contact_queue";   // 本地待发队列
    var KEY_LIMIT = "mm_contact_last";    // 上次发送时间戳（限频用）
    var LIMIT_MS = 5 * 60 * 1000;         // 5 分钟 1 条
    // 本地限频只防正常用户误触连点：时间戳存在自己的浏览器，清存储/换浏览器即可绕过，不是后台配额。

    // 读取待发队列；无返回值异常时用空数组兜底，避免 localStorage 里的旧/损坏 JSON 让留言入口整体报错。
    // 返回值：解析出的数组（理论上是 [{name,text,ts}, ...]）；副作用：无。若存的是非数组 JSON 这里原样返回，由调用处使用。
    function getQueue() {
        try { return JSON.parse(localStorage.getItem(KEY_QUEUE) || "[]"); } catch (e) { return []; }
    }
    // 写回待发队列。参数 q：要保存的留言数组；无返回值。
    // 副作用：把数组 JSON 序列化写入 localStorage；写满/隐私模式抛错时静默忽略，不阻断当前提示。
    function saveQueue(q) {
        try { localStorage.setItem(KEY_QUEUE, JSON.stringify(q)); } catch (e) {}
    }

    /* ── 打开/关闭弹窗 ── */
    // 打开留言弹窗。参数、返回值：无。
    // 副作用：已登录时把 #contactBox 的 display 改为 flex 以显示；未登录时不再用 alert 训人，
    // 而是弹出礼貌的轻量提示（说明好处 + 「去登录」/「先继续逛」出口），不阻断继续浏览。
    // 这里查 firebase.auth().currentUser 只是界面层门槛，不能替代后台对 Token 的验证。
    function openContact() {
        var box = document.getElementById("contactBox");
        if (!box) return;
        // 需登录：登录本身要能访问 Google（国外/挂梯子用户），符合站长「国内不可达」筛选意图
        if (!window.firebase || !firebase.auth || !firebase.auth().currentUser) {
            // 2026-12-26：friendly login prompt. 点「去登录」打开登录选择方式弹窗；登录成功后自动再调用 openContact()
            // 打开留言箱（此时 currentUser 已存在）。点「先继续逛」/×/Esc/遮罩只关闭提示，留言箱保持关闭，可继续逛首页。
            if (window.MMLoginPrompt && typeof window.MMLoginPrompt.open === "function") {
                window.MMLoginPrompt.open({
                    icon: "💬",
                    title: "发留言需要登录一下～",
                    text: "这样毛毛才知道你是谁，也能避免留言被冒名或刷屏。登录只用于确认身份；不登录也可以继续逛。",
                    confirmText: "去登录",
                    cancelText: "先继续逛",
                    onConfirm: function () {
                        if (typeof window.openLoginDialog === "function") {
                            window.openLoginDialog("choose", { onSuccess: function () { openContact(); } });
                        }
                    }
                });
            } else {
                // 极旧缓存没有提示组件时的兜底：仍不自动跳转或强制登录，只说明一下。
                alert("发留言需要登录一下（登录需访问 Google 服务）；不登录也可以继续逛。");
            }
            return;
        }
        box.style.display = "flex";
    }
    // 关闭留言弹窗。参数、返回值：无；只改 #contactBox 的 style.display，不清空已输入内容，也不写存储。
    function closeContact() {
        var box = document.getElementById("contactBox");
        if (box) box.style.display = "none";
    }

    /* ── 发送一条留言（含校验/蜜罐/限频） ── */
    // 提交一条留言。参数、返回值：无（异步流程，结果通过弹窗/alert 和 DOM 反馈）。
    // 副作用：可能 alert、写 localStorage 限频时间/待发队列、取登录 Token、POST 到后台、关闭弹窗。
    // 注意：该函数被 inline onclick 调用，失败分支各自 return，避免继续走到 fetch；切勿删掉 await/return 链的控制。
    function subContact() {
        var honey = document.getElementById("contactHoney");
        // 蜜罐（honeypot）：页面上用样式藏起来的诱饵输入框，真人看不见不会填，自动脚本常给所有字段填值。
        // 命中后不告诉机器人“被识别了”，而是假装成功直接关闭弹窗，减少它变换策略重试的线索。
        // 不是可靠身份验证：高级机器人可以不填；正常用户若自动填充误命中也会静默失败，故字段需要合理隐藏。
        if (honey && honey.value) { closeContact(); return; }   // 蜜罐命中 → 静默失败（不提示机器人）
        var name = (document.getElementById("contactName") || {}).value || "";
        var text = (document.getElementById("contactText") || {}).value || "";
        // 去除首尾空白并截断：昵称最多 20 个 UTF-16 码元、留言最多 500 个（emoji 可能占 2 个）。
        // 这只是给正常输入设边界，后台仍应独立校验；不自动把截断结果写回输入框。
        name = String(name).trim().slice(0, 20);
        text = String(text).trim().slice(0, 500);
        if (!name || !text) { alert("请填写昵称和留言内容"); return; }
        // 本地 5 分钟限频：记录的是点击提交的时间，而不是服务器确认成功的时间；读不出/被篡改都按 0 处理。
        // 这个时间写在检查登录状态之前，所以即便随后发现没登录或请求失败，本次也会占用一次名额（现状保留）。
        var now = Date.now();
        var last = parseInt(localStorage.getItem(KEY_LIMIT) || "0", 10) || 0;
        if (now - last < LIMIT_MS) { alert("留言太频繁啦，请 5 分钟后再试；或者点“取消”先逛逛 😊"); return; }
        localStorage.setItem(KEY_LIMIT, String(now));

        // 这段 fields 是早期直写 Firestore 时的字段形状（stringValue / timestampValue 是 Firestore REST 的包装）。
        // 当前网络请求只发送 { name, text }，ts 由服务端处理；fields 目前未参与 fetch，保留原样、不借补注释改动。
        var fields = {
            name: { stringValue: name },
            text: { stringValue: text },
            ts:   { timestampValue: new Date().toISOString() }
        };
        var cu = (window.firebase && firebase.auth && firebase.auth().currentUser) ? firebase.auth().currentUser : null;
        if (!cu) { alert("登录状态已失效，请重新登录后再留言"); return; }
        // getIdToken()：取得 Firebase 当前登录用户的短期身份令牌（JWT），作为 Bearer 凭证交给后台核验身份。
        // 令牌由 Firebase SDK 刷新，不在本文件保存/记录；这里只放请求头，绝不能拿来当可公开的 API Key。
        cu.getIdToken().then(function (tk) {
            // 回调参数 tk：刚取得的 ID Token。向后台发送留言；身份凭证放在 Authorization 请求头，内容在 JSON body。
            return fetch(API_BASE + "/api/feedback/send", {
                method: "POST",
                headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
                body: JSON.stringify({ name: name, text: text })
            });
        }).then(function (r) {
            // 回调参数 r：fetch 的 Response。401 单独标为 auth_fail，稍后不塞队列而让用户重新登录。
            // 其他非 2xx（含限流/5xx）统一抛错，交给下面 catch 进本地待发队列；r.json() 的格式错误也会进 catch。
            if (r.status === 401) { throw new Error("auth_fail"); }
            if (!r.ok) throw new Error("http_" + r.status);
            return r.json();
        }).then(function () {
            // 成功回调：后台已接受，提示成功并关闭弹窗。注意没有清空两个输入框，也没有清除本地限频时间。
            alert("✅ 留言已发送，站长后台可见。");
            closeContact();
        }).catch(function (e) {
            // 错误回调：e 是失败原因（可能是 Error、网络 TypeError 等）。
            // 401 重登后让用户重新主动发送，不把“登录失效”的留言悄悄排队，避免重复或长期滞留。
            if (e && e.message === "auth_fail") { alert("登录已过期，请重新登录后再留言"); return; }
            // 其余失败（断网/服务暂时不可用等）把清理后的昵称、正文和时间记进 localStorage 队列，随后页面加载会重试。
            // 隐私提醒：队列是明文存在当前浏览器，换设备看不到，同设备其他使用该浏览器的人可能看到；成功补发后会移出队列。
            // 注意：非 401 的永久拒绝（如 400 参数错误）也会被排入并反复重试，属现状，不在补注释任务里调整。
            var q = getQueue();
            q.push({ name: name, text: text, ts: new Date().toISOString() });
            saveQueue(q);
            alert("⚠️ 暂时连不上留言服务（网络波动），已存本机，下次打开页面会自动补发。");
            closeContact();
        });
    }

    /* ── 自动补发本地队列（页面加载时尝试，经后台 API） ── */
    // 按先进先出补发队列。参数、返回值：无（异步递归，不返回 Promise）；不触发时保持原队列。
    // 副作用：取 ID Token、POST 后台；每条成功后 shift+saveQueue 持久化；失败则什么都不删，只捕获并等下次页面加载。
    function flushQueue() {
        var q = getQueue();
        if (!q.length) return;
        // 没登录就不发，也不删队列，等以后已登录再打开；这说明补发只是“尽力而为”，不是可靠消息投递。
        var cu2 = (window.firebase && firebase.auth && firebase.auth().currentUser) ? firebase.auth().currentUser : null;
        if (!cu2) return;
        // 回调参数 tk 是当前用户的 ID Token。每次只发送队首 q[0]，保留原始时间 ts 不上送，由后台发时盖时间。
        cu2.getIdToken().then(function (tk) {
            return fetch(API_BASE + "/api/feedback/send", {
                method: "POST",
                headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
                body: JSON.stringify({ name: q[0].name, text: q[0].text })
            });
        // 回调参数 r：Response。非 2xx 抛错进入 catch，保留队首等下次再试；成功时解析 JSON，格式坏也会进 catch 保留队列。
        }).then(function (r) { if (!r.ok) throw new Error("http_" + r.status); return r.json(); })
        .then(function () {
            // 仅在后台返回 2xx 且 JSON 解析成功后移除队首并持久化，再递归发下一条；防止没送出的留言被误删。
            // 注意这是严格队首阻塞：若队首因永久性错误一直失败，后面的条目不会被跳过，会一起等到下次页面加载再试。
            q.shift();
            saveQueue(q);
            if (q.length) flushQueue();
        }).catch(function () { /* 连不上就下次再试 */ });
    }

    // 页面 DOM 就绪时自动尝试补发一次。flushQueue 的引用可直接当事件回调：事件对象会被忽略，无返回值。
    // 只监听一次 DOMContentLoaded，不是轮询；若此时 Firebase 还没恢复登录态，currentUser 为空则会等到下次打开。
    document.addEventListener("DOMContentLoaded", flushQueue);

    // 暴露到全局（index.html 按钮 onclick 使用）
    window.openContact = openContact;
    window.closeContact = closeContact;
    window.subContact = subContact;
})();
