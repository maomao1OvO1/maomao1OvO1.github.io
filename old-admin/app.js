/*
 * 文件：old-admin/app.js —— 假旧后台诱饵页的唯一脚本（完全独立，不加载真实登录/后台脚本）。
 * 它只做三件事：
 *   1) 页面加载时向蜜罐后端 /api/honeypot/visit 发一个轻量 beacon（失败不影响页面，也不影响稍后的登录尝试记录）；
 *   2) 拦截表单提交，把账号/密码作为 JSON 只发给 /api/honeypot/login（不写 localStorage/sessionStorage/cookie，不打印控制台）；
 *   3) 后端永远返回失败（正常形状统一 401「账号或密码错误」）；本页也永远只显示失败，不跳转、不发令牌、不保存登录状态。
 * 安全提醒：账号与密码只存在于提交瞬间的局部变量和本次 JSON 请求中；请求结束立即清空密码框，页面不提供任何回显或存储。
 */
/*
 * 补充说明（给新手）：
 *   · 加载方式：old-admin/index.html 末尾用 script 标签 defer 加载本文件，执行时表单 DOM 已就绪。
 *   · 依赖的 DOM：#legacyLoginForm、#legacyUsername、#legacyPassword、#legacySubmit（及其内部的 .legacy-submit-text）、
 *     #legacyMessage、#legacyForgot；不依赖站点任何公共脚本、Firebase SDK 或全局配置，整段包在 IIFE（立即执行函数）里，不向 window 暴露变量。
 *   · 数据流：打开页面 → sendVisitBeacon() 发一次访问记录 → 用户提交表单 → 本地判空 → setBusy(true) → POST 两个字段 → 只按 HTTP 状态显示固定失败提示
 *     → 清理阶段恢复按钮、清空密码框。整个过程没有“登录成功”分支，不产生令牌，也不跳转到任何后台地址。
 *   · 修改注意：本页只是独立静态页面，没有真实认证或数据写入；不要把真实站长登录脚本、令牌读取或后台跳转接进来。
 *     请求参数结构与提示分支要和公开蜜罐接口约定保持一致；改动后按仓库惯例递增 index.html 的 app.js?v=（注释不改版本号）。
 */
(function () {
    "use strict";

    // 与站长后台一致的后端基地址；这里只调用公开蜜罐接口，不带 Authorization、不带 Cookie（credentials: "omit"）。
    // 说明：该地址只以代码常量形式出现，此处不重复书写；它属于公开前端配置，不是 Secret。本页的所有 fetch 都只发往它下面的蜜罐路径。
    var API_BASE = "https://maomao-admin-api.onrender.com";
    var form = document.getElementById("legacyLoginForm");
    var usernameEl = document.getElementById("legacyUsername");
    var passwordEl = document.getElementById("legacyPassword");
    var submitBtn = document.getElementById("legacySubmit");
    var messageEl = document.getElementById("legacyMessage");
    var forgotBtn = document.getElementById("legacyForgot");
    var submitText = submitBtn ? submitBtn.querySelector(".legacy-submit-text") : null;
    var busy = false; // 防止连点重复提交；仅内存标志，刷新即消失

    // 只写固定/服务端固定中文提示，绝不把用户输入当 HTML。kind 可为 is-error / is-info / is-warn / 空。
    /**
     * 更新表单下方的状态提示（#legacyMessage）。
     * @param {string} text 要显示的文字；空值会清空提示。
     * @param {string} [kind] 追加的样式类（is-error / is-info / is-warn），不传则只保留基础类 legacy-message。
     * @returns {void}；副作用是写 textContent 与 className。用 textContent 写入，响应里的文本也只当纯文本显示。
     */
    function setMessage(text, kind) {
        if (!messageEl) return;
        messageEl.textContent = text || "";
        messageEl.className = "legacy-message" + (kind ? " " + kind : "");
    }

    // 页面加载 beacon：空对象、不带凭据、keepalive 让即将关闭的页面也能尽力送达；任何网络/CORS 错误都静默忽略。
    /**
     * 页面加载时上报一次“有人打开了此页”的访问事件（公开蜜罐接口，空 JSON 对象，无凭据）。
     * @returns {void}；不读取或保存响应，失败静默吞掉。try/catch 用于极旧浏览器没有 fetch 的情况，
     * 保证这部分失败不会影响稍后的表单提交与「忘记密码」按钮。
     */
    function sendVisitBeacon() {
        try {
            fetch(API_BASE + "/api/honeypot/visit", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: "{}",
                mode: "cors",
                credentials: "omit",
                cache: "no-store",
                keepalive: true
            }).catch(function () {});
        } catch (e) { /* 极旧环境没有 fetch 时也不阻断假登录表单 */ }
    }

    // 设置提交中的按钮文案/禁用态，仅影响外观与防连点。
    /**
     * 切换“提交中”的界面状态。
     * @param {boolean} next true=正在请求（禁用按钮、文案改为“正在验证…”），false=恢复可点击。
     * @returns {void}；副作用是同步内存标志 busy 以及按钮的 disabled / 文案；不发送任何请求。
     */
    function setBusy(next) {
        busy = !!next;
        if (submitBtn) submitBtn.disabled = busy;
        if (submitText) submitText.textContent = busy ? "正在验证…" : "登录后台";
    }

    if (form && usernameEl && passwordEl && submitBtn) {
        // 提交处理流程（所有分支最终都停留在本页，永远不会进入或跳转到真实后台）：
        //   1) preventDefault 阻止原生表单提交；busy 时直接忽略，防止连点重复发送；
        //   2) 账号或密码任一为空 → 黄色警告提示，不联网；
        //   3) 进入忙碌态，显示“正在验证…”，把两个字段 JSON 发给公开蜜罐接口（credentials: "omit"，不带 Cookie/Authorization）；
        //   4) 按 HTTP 状态显示固定中文失败提示：401/429/400/其他 各自分支，2xx 也只显示“登录失败，请稍后重试”；
        //   5) 链尾的清理 then 在成功与失败后都会执行：恢复按钮并清空密码框，账号框保留方便重输。
        form.addEventListener("submit", function (ev) {
            ev.preventDefault(); // 绝不原生提交/跳转；只发 AJAX 到蜜罐接口
            if (busy) return;
            var username = String(usernameEl.value || "");
            var password = String(passwordEl.value || "");
            if (!username || !password) {
                setMessage("请输入管理员账号和密码。", "is-warn");
                return;
            }
            setBusy(true);
            setMessage("正在验证管理员身份…", "is-info");

            // 只发送两个字段；不附带时间戳、设备信息、令牌或额外参数。账号密码不写入任何日志或浏览器存储。
            fetch(API_BASE + "/api/honeypot/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: username, password: password }),
                mode: "cors",
                credentials: "omit",
                cache: "no-store"
            }).then(function (r) {
                // 只读取固定错误文本用于展示；不读取/保存任何令牌，也不根据响应跳转。
                return r.json().catch(function () { return {}; }).then(function (data) {
                    return { status: r.status, data: data || {} };
                });
            }).then(function (res) {
                // 无论后端返回什么，这里都不会进入任何“成功后台”。只有 401 才显示统一的账号或密码错误。
                // 这里的 res.status 是 HTTP 状态码，res.data 只用来取 error 字段里的固定中文文案；不读取或保存任何令牌字段，也不据此跳转。
                if (res.status === 401) {
                    setMessage(typeof res.data.error === "string" && res.data.error ? res.data.error : "账号或密码错误", "is-error");
                } else if (res.status === 429) {
                    setMessage("登录尝试过于频繁，请稍后重试。", "is-error");
                } else if (res.status === 400) {
                    setMessage("账号或密码格式不正确。", "is-error");
                } else {
                    setMessage("登录失败，请稍后重试。", "is-error");
                }
            }).catch(function () {
                // 网络失败/CORS/后端暂不可用：统一友好失败提示，不泄露内部信息，不重试、不缓存凭据。
                setMessage("登录服务暂时不可用，请稍后重试。", "is-error");
            }).then(function () {
                // 结束清理：恢复按钮，清空密码；账号框保留方便输错重试（像普通后台），但什么都不存储。
                // 该回调位于 catch 之后，所以无论请求成功、HTTP 失败还是网络失败都会执行；它不发请求，只复位按钮与密码框。
                setBusy(false);
                passwordEl.value = "";
            });
        });
    }

    // “忘记密码”只是装饰，不提供任何找回账号/跳真实后台的通道；点击只给固定提示。
    // 点击处理：阻止默认行为（按钮本身是 type=button，不会提交表单），只调用 setMessage 显示静态中文提示。
    if (forgotBtn) {
        forgotBtn.addEventListener("click", function (ev) {
            ev.preventDefault();
            setMessage("请联系站点维护人员重置管理员密码。", "is-info");
        });
    }

    // 脚本一到就发一次访问记录（见 sendVisitBeacon）；它与表单是否成功提交完全独立。
    sendVisitBeacon();
})();
