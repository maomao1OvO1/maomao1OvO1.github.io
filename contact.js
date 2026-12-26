/*
 * 文件：contact.js —— 联系方式留言箱（经站长后台 API 写入 Firestore）
 * 最初设计（2026-08-30，邮箱全下线）：前端零邮箱，需登录后留言；失败自动入本地队列，下次打开自动补发。
 *
 * 当前实现（以本文件代码为准）：
 *   - 留言经 API_BASE 指向的 maomao-admin-api 发送，由后台独立校验登录令牌并用 Admin SDK 写 Firestore。
 *   - 防滥用：隐藏诱饵字段 + 后台蜜罐判定 + 本地 5 分钟限频 + 昵称/留言长度限制。
 *     诱饵在页面上叫 company_url（看起来像普通“公司网址”栏目），真人看不见、Tab 到不了、读屏不读；
 *     正常提交与补发都会把它随 JSON 发给后台。填了诱饵的请求由后台判为机器人并返回与正常成功相同的响应，
 *     后台不写库；前端对这类提交不入队、不重试（网络失败时也只按普通成功关闭，不提醒对方已被识别）。
 *   - 被 index.html 以 contact.js 引入；依赖留言弹窗 DOM（contactBox、contactName、contactText、contactCompanyUrl）、
 *     全局 firebase.auth()、localStorage、fetch；脚本末尾把 openContact / closeContact / subContact 挂到 window。
 *   - 安全提醒：蜜罐只是降噪，不是身份认证；真正权限仍靠后台的登录令牌校验、格式/长度校验与限频。
 *     本地限频、队列与假成功都只是体验辅助，机器人可直接绕过前端；别在留言里收集密码、API Key 等敏感信息，
 *     localStorage 明文可见。
 *   - 修改注意：后台 /api/feedback/send 约定为 Bearer Token + JSON {name,text,company_url}（company_url 可缺省，
 *     旧客户端只传 name/text 仍兼容）；改本脚本后按仓库惯例同步 bump 引用页的 contact.js?v= 与 sw.js 缓存。
 *   - 2026-12-26：未登录点「联系我」改为 login.js 的 MMLoginPrompt 轻提示；登录成功后自动继续打开留言箱。
 *   - 2026-12-26 蜜罐升级：移除“前端命中就在本地直接 return 不发请求”的旧逻辑，诱饵值随请求交给后台统一裁决。
 *
 * 较早的背景说明（保留备查）：
 *   - 前端源码零邮箱（明文/密文/密钥全部移除）；
 *   - 最初曾直连 Firestore，现在浏览器不再直接调用 Google Firestore；历史说明保留在 Git 记录中。
 */
(function () {
    // IIFE（立即执行函数）：包住私有辅助函数和队列变量，只把三个按钮回调暴露到全局。
    "use strict";

    var API_BASE = "https://maomao-admin-api.onrender.com";   // 留言收发走官方后台 API（服务端 Admin SDK 连 Firestore，前端不再直连 Google）
    var KEY_QUEUE = "mm_contact_queue";   // 本地待发队列
    var KEY_LIMIT = "mm_contact_last";    // 上次发送时间戳（限频用）
    var LIMIT_MS = 5 * 60 * 1000;         // 5 分钟 1 条
    // 本地限频只防正常用户误触连点：时间戳存在自己的浏览器，清存储/换浏览器即可绕过，不是后台配额。
    var DECOY_INPUT_ID = "contactCompanyUrl";  // 页面诱饵输入框的 id
    var DECOY_FIELD = "company_url";            // 发给后台的 JSON 字段名，必须与后台白名单完全一致
    var DECOY_MAX_LEN = 200;                    // 与后台长度上限一致；超长只截断上送，非空性质不变

    // 读取页面上的诱饵字段值。真人不会填写（CSS 藏到屏幕外、tabindex=-1、aria-hidden、pointer-events:none），
    // 只有自动填表机器人或极少数自动填充误触才可能给它赋值。返回值：字符串（最多 200 个 UTF-16 码元）；
    // 输入框不存在时返回空串。注意：这里绝不 trim，空白字符也算“填过”，交给后台按非空判定。
    function readDecoyValue() {
        var el = document.getElementById(DECOY_INPUT_ID);
        if (!el || typeof el.value !== "string") return "";
        return el.value.slice(0, DECOY_MAX_LEN);
    }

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

    /* ── 发送一条留言（含本地校验/限频；诱饵值一并上送，由后台独立判定） ── */
    // 提交一条留言。参数、返回值：无（异步流程，结果通过弹窗/alert 和 DOM 反馈）。
    // 副作用：可能 alert、写 localStorage 限频时间/待发队列、取登录 Token、POST 到后台、关闭弹窗。
    // 注意：该函数被 inline onclick 调用，失败分支各自 return，避免继续走到 fetch；切勿删掉 Promise 链的控制。
    function subContact() {
        // 读取诱饵字段（页面上的 company_url）。旧版本在这里直接 return、请求根本不发，机器人绕过前端即可；
        // 现在无论是否填写都照常上送，让后台统一识别并静默丢弃，前端不再单独拦截。
        var decoyValue = readDecoyValue();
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
        // 实际网络请求只发送 { name, text, company_url }，ts 由服务端生成；fields 未参与 fetch，保留作历史参考。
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
            // company_url 是诱饵字段：真人界面里为空通常发空串；填过值也原样发给后台，由后台返回与成功相同的响应。
            var payload = { name: name, text: text };
            payload[DECOY_FIELD] = decoyValue;
            return fetch(API_BASE + "/api/feedback/send", {
                method: "POST",
                headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
                body: JSON.stringify(payload)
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
            // 命中诱饵：即使网络失败也绝不入队、绝不重试；对外仍给与正常发送相同的成功提示，
            // 不告诉自动填表程序“已被识别”，也避免误触诱饵的真人看到莫名其妙的“你是机器人”提示。
            if (decoyValue.length > 0) {
                alert("✅ 留言已发送，站长后台可见。");
                closeContact();
                return;
            }
            // 其余失败（断网/服务暂时不可用等）把清理后的昵称、正文和时间记进 localStorage 队列，随后页面加载会重试。
            // 隐私提醒：队列是明文存在当前浏览器，换设备看不到，同设备其他使用该浏览器的人可能看到；成功补发后会移出队列。
            // 注意：非 401 的永久拒绝（如 400 参数错误）也会被排入并反复重试，属现状，不在补注释任务里调整。
            var q = getQueue();
            if (!Array.isArray(q)) q = [];   // 本地存储损坏/被改成非数组时重新开始，避免 q.push 抛错
            var queued = { name: name, text: text, ts: new Date().toISOString() };
            queued[DECOY_FIELD] = decoyValue;   // 真人走到这里时诱饵必为空串；一并保存保持补发请求结构一致
            q.push(queued);
            saveQueue(q);
            alert("⚠️ 暂时连不上留言服务（网络波动），已存本机，下次打开页面会自动补发。");
            closeContact();
        });
    }

    // 过滤待发队列里的诱饵命中条目。正常流程根本不会把命中诱饵的留言写进队列；这里再兜底一次，
    // 防止旧缓存/被手工改写的 localStorage 带着 company_url 非空条目进入补发。参数 q 是队列数组；
    // 返回值是过滤后的新数组；只有确实丢弃了条目才写回 localStorage，旧客户端留下的无此字段条目保持兼容。
    function filterQueueForFlush(q) {
        if (!Array.isArray(q)) return [];
        var kept = [];
        for (var i = 0; i < q.length; i++) {
            var item = q[i];
            if (!item || typeof item !== "object") continue;
            var v = item[DECOY_FIELD];
            // 旧队列条目没有 company_url（undefined）或为空串才算正常；任何非空字符串/空白/异常类型一律丢弃。
            if (v === undefined || v === "") kept.push(item);
        }
        if (kept.length !== q.length) saveQueue(kept);
        return kept;
    }

    /* ── 自动补发本地队列（页面加载时尝试，经后台 API） ── */
    // 按先进先出补发队列。参数、返回值：无（异步递归，不返回 Promise）；不触发时保持原队列。
    // 副作用：取 ID Token、POST 后台；每条成功后 shift+saveQueue 持久化；失败则什么都不删，只捕获并等下次页面加载。
    function flushQueue() {
        // 命中诱饵的条目直接丢弃，不取令牌、不发请求、不重试；旧版无 company_url 的真人队列照常补发。
        var q = filterQueueForFlush(getQueue());
        if (!q.length) return;
        // 没登录就不发，也不删队列，等以后已登录再打开；这说明补发只是“尽力而为”，不是可靠消息投递。
        var cu2 = (window.firebase && firebase.auth && firebase.auth().currentUser) ? firebase.auth().currentUser : null;
        if (!cu2) return;
        // 回调参数 tk 是当前用户的 ID Token。每次只发送队首 q[0]，保留原始时间 ts 不上送，由后台发时盖时间。
        // 补发请求同样带 company_url（旧条目缺省按空串），与实时提交保持完全相同的接口结构。
        cu2.getIdToken().then(function (tk) {
            var payload = { name: q[0].name, text: q[0].text };
            payload[DECOY_FIELD] = typeof q[0][DECOY_FIELD] === "string" ? q[0][DECOY_FIELD].slice(0, DECOY_MAX_LEN) : "";
            return fetch(API_BASE + "/api/feedback/send", {
                method: "POST",
                headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
                body: JSON.stringify(payload)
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
