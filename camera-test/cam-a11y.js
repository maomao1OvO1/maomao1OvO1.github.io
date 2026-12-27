/* =========================================================================
  文件：camera-test/cam-a11y.js ｜ camera-test 测试子页【无障碍辅助脚本】
  用途：给 camera-test/tests/*.html 共用的小工具，由各测试页在页尾用普通 script 引入（非 defer，
        保证页内脚本调用 camSay/camLocalizeAlert 时已经就绪）：
    1. camSay(el, message)：把中文提示写到页内状态区（已有 #status 等），按需要设置 role=status/alert；
       不阻断、不丢失，读屏可播报。
    2. camMediaError(error, device)：把 NotAllowedError 等英文异常名翻译成「原因 + 下一步」中文说明。
    3. camLocalizeAlert()：兜底拦截仍在调用的原生 alert（不含英文异常名），转写到页内状态区，
       避免把用户卡在系统弹窗里；只影响本页，不改站壳脚本。
  依赖：无外部库；不发起网络请求、不读写存储、不申请权限。
  修改注意：只服务 camera-test 目录，不要和 hardware-lab/ 混用；注释里不能出现 script 结束标签字面量。
========================================================================= */
(function () {
  "use strict";
  if (window.__camA11yLoaded) return;
  window.__camA11yLoaded = true;

  var DEVICE = {
    camera: { name: "摄像头", allow: "允许使用摄像头", tip: "请检查浏览器地址栏里的摄像头权限，或到系统设置里允许本浏览器使用摄像头后重试。" },
    microphone: { name: "麦克风", allow: "允许使用麦克风", tip: "请检查浏览器地址栏里的麦克风权限，或到系统设置里允许本浏览器使用麦克风后重试。" }
  };

  /** 媒体错误中文化：不把英文异常名直接给用户，统一给出原因与下一步。 */
  function mediaErrorText(error, device) {
    var d = DEVICE[device] || DEVICE.camera;
    var name = error && error.name ? String(error.name) : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
      return "没能打开" + d.name + "：浏览器拒绝了权限。请在地址栏或系统设置里" + d.allow + "，然后再点一次按钮重试。";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
      return "没找到可用的" + d.name + "。请确认设备已连接或被系统允许，然后再试一次。";
    }
    if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
      return d.name + "正被其它程序占用或无法启动。请关闭占用它的程序后再试一次。";
    }
    if (name === "TypeError" || !navigator.mediaDevices) {
      return "当前浏览器不支持" + d.name + "测试（需要 HTTPS 或本地打开）。请换用新版浏览器，或通过 HTTPS 访问后再试。";
    }
    if (name === "NotSupportedError") {
      return "当前浏览器不支持" + d.name + "测试。请换用新版浏览器后再试。";
    }
    return "没能打开" + d.name + "：" + d.tip;
  }

  /** 写页内状态区。opts.isError=true 时用 role=alert 立即播报（失败/校验），否则 role=status。 */
  function say(el, message, opts) {
    if (!el) return;
    var o = opts || {};
    el.textContent = String(message == null ? "" : message);
    el.setAttribute("role", o.isError ? "alert" : "status");
    el.setAttribute("aria-live", o.isError ? "assertive" : "polite");
    el.setAttribute("aria-atomic", "true");
    if (o.isError) el.classList.add("cam-is-error"); else el.classList.remove("cam-is-error");
  }

  /** 兜底：把原生 alert 转成页内状态文字（写进页面里第一个 role=status/alert 状态区或动态建的提示区）。 */
  function fallbackBox() {
    var el = document.querySelector("[data-cam-status]");
    if (el) return el;
    var box = document.createElement("div");
    box.setAttribute("data-cam-status", "");
    box.id = "camFallbackStatus";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    box.style.cssText = "margin:12px auto;max-width:640px;padding:10px 14px;border-radius:12px;background:#eee;color:#222;font-size:15px;line-height:1.6;";
    var anchor = document.getElementById("mmMain") || document.body;
    anchor.appendChild(box);
    return box;
  }
  function localizeAlert() {
    if (typeof window.alert !== "function" || window.__camNativeAlert) return;
    window.__camNativeAlert = window.alert.bind(window);
    window.alert = function (msg) {
      var t = String(msg == null ? "" : msg);
      var looksError = /无法|不能|没能|失败|不支持|请先|请输入|不允许|error|Error/.test(t);
      if (/Error|NotAllowed|NotFound|NotReadable|Overconstrained/.test(t)) {
        var dev = /麦克风|mic|audio/i.test(t) ? "microphone" : "camera";
        t = mediaErrorText({ name: (t.match(/[A-Za-z]+Error/) || [""])[0] }, dev);
      }
      say(fallbackBox(), t, { isError: looksError });
    };
  }

  window.camSay = say;
  window.camMediaError = mediaErrorText;
  window.mediaErrorText = mediaErrorText;
  window.camLocalizeAlert = localizeAlert;
  // 页面脚本加载后若仍有 alert 调用，自动转页内提示
  localizeAlert();
})();
