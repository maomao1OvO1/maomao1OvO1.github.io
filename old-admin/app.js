/*
 * 文件：old-admin/app.js —— 假旧后台诱饵页的唯一脚本（完全独立，不加载真实登录/后台脚本）。
 * 它只做三件事：
 *   1) 页面加载时向蜜罐后端 /api/honeypot/visit 发一个轻量 beacon（失败不影响页面，也不影响稍后的登录尝试记录）；
 *   2) 拦截表单提交，把账号/密码作为 JSON 只发给 /api/honeypot/login（不写 localStorage/sessionStorage/cookie，不打印控制台）；
 *   3) 后端永远返回失败（正常形状统一 401「账号或密码错误」）；本页也永远只显示失败，不跳转、不发令牌、不保存登录状态。
 * 安全提醒：账号与密码只存在于提交瞬间的局部变量和本次 JSON 请求中；请求结束立即清空密码框，页面不提供任何回显或存储。
 */
(function () {
    "use strict";

    // 与站长后台一致的后端基地址；这里只调用公开蜜罐接口，不带 Authorization、不带 Cookie（credentials: "omit"）。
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
    function setMessage(text, kind) {
        if (!messageEl) return;
        messageEl.textContent = text || "";
        messageEl.className = "legacy-message" + (kind ? " " + kind : "");
    }

    // 页面加载 beacon：空对象、不带凭据、keepalive 让即将关闭的页面也能尽力送达；任何网络/CORS 错误都静默忽略。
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
    function setBusy(next) {
        busy = !!next;
        if (submitBtn) submitBtn.disabled = busy;
        if (submitText) submitText.textContent = busy ? "正在验证…" : "登录后台";
    }

    if (form && usernameEl && passwordEl && submitBtn) {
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
                setBusy(false);
                passwordEl.value = "";
            });
        });
    }

    // “忘记密码”只是装饰，不提供任何找回账号/跳真实后台的通道；点击只给固定提示。
    if (forgotBtn) {
        forgotBtn.addEventListener("click", function (ev) {
            ev.preventDefault();
            setMessage("请联系站点维护人员重置管理员密码。", "is-info");
        });
    }

    sendVisitBeacon();
})();
