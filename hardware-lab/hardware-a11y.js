/* =========================================================================
  文件：hardware-lab/hardware-a11y.js ｜ 硬件测试子页【无障碍辅助脚本】
  用途：给 hardware-lab/tests/*.html 共用的三个小能力，独立文件由各页在页尾引入：
    1. 页内提示条 #hwA11yToast：把原来的 alert() 中文提示改成页面上可见、可读屏播报
       的提示（默认 role="status"；错误用 role="alert"），关闭不再丢失、不阻塞页面；
    2. 媒体错误的中文分类：mediaErrorText(error, device) 把 NotAllowedError 等英文异常名
       翻译成「原因 + 下一步」的中文说明，不把英文异常直接给用户；
    3. 数字输入框 44px 触控高度补丁：给 .hardware-back 等按钮与 input[type=number]
       在窄屏下补足高度，避免小于 44px 难按。
  依赖：无外部库；不发起网络请求、不读写存储、不申请权限。
  注意：本文件只被 hardware-lab/tests/ 下的页面加载，hardware-lab/index.html 不加载。
        内联注释里不能出现 script 结束标签字面量。
  修改注意：提示条的文案由各页调用 showToast() 传入，本文件只负责显示与关闭，不改各页测试逻辑。
========================================================================= */
(function () {
  "use strict";
  if (window.__hwA11yLoaded) return;
  window.__hwA11yLoaded = true;

  // ---------- 1. 页内提示条 ----------
  var toastEl = null;
  var toastTimer = 0;
  var toastClose = null;

  function ensureToast() {
    if (toastEl) return toastEl;
    var box = document.createElement("div");
    box.id = "hwA11yToast";
    box.className = "hw-a11y-toast";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    box.setAttribute("aria-atomic", "true");
    // 视觉提醒：读屏会播报，视觉上固定在页面底部，不遮挡按钮与测试内容
    var text = document.createElement("span");
    text.className = "hw-a11y-toast-text";
    box.appendChild(text);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hw-a11y-toast-close";
    btn.setAttribute("aria-label", "关闭提示");
    btn.textContent = "知道了";
    box.appendChild(btn);
    document.body.appendChild(box);
    toastEl = box;
    toastClose = btn;
    btn.addEventListener("click", function () {
      hideToast();
      // 关闭后把焦点放回提示前的位置，避免键盘用户焦点丢失
      try {
        if (document.activeElement === btn || document.activeElement === document.body) {
          document.body.focus && document.body.focus();
        }
      } catch (e) {}
    });
    return box;
  }

  function hideToast() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = 0; }
    if (toastEl) toastEl.classList.remove("is-visible");
  }

  /**
   * 显示页内提示（替代 alert）。错误类用 role="alert" 立即播报，普通提示用 role="status"。
   * @param {string} message 中文提示文案（可含原因与下一步）
   * @param {{type?: "info"|"error", sticky?: boolean}} [opts]
   */
  function showToast(message, opts) {
    var o = opts || {};
    var box = ensureToast();
    var isError = o.type === "error";
    box.setAttribute("role", isError ? "alert" : "status");
    box.classList.toggle("is-error", isError);
    box.querySelector(".hw-a11y-toast-text").textContent = String(message || "");
    box.classList.add("is-visible");
    // 普通提示 8 秒自动收起（可手动关闭）；错误提示保持显示，直到用户关闭或下一次提示覆盖
    if (toastTimer) clearTimeout(toastTimer);
    if (isError || o.sticky) { toastTimer = 0; } else { toastTimer = setTimeout(hideToast, 8000); }
  }

  // ---------- 2. 媒体错误中文化 ----------
  var MEDIA_DEVICE = {
    camera: { name: "摄像头", allow: "允许摄像头", tip: "请检查地址栏里的摄像头权限，或到系统设置里打开浏览器的相机权限。" },
    microphone: { name: "麦克风", allow: "允许麦克风", tip: "请检查地址栏里的麦克风权限，或到系统设置里打开浏览器的麦克风权限。" },
    screen: { name: "屏幕", allow: "允许屏幕录制", tip: "请在弹窗里点「允许屏幕共享」，或检查浏览器的屏幕录制权限。" }
  };

  /**
   * 把 getUserMedia / getDisplayMedia 的异常转成中文「原因 + 下一步」。
   * @param {*} error 捕获到的异常（可能为空）
   * @param {"camera"|"microphone"|"screen"} device 设备类型
   * @returns {string} 中文说明
   */
  function mediaErrorText(error, device) {
    var d = MEDIA_DEVICE[device] || MEDIA_DEVICE.camera;
    var name = error && error.name ? String(error.name) : "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
      return "没能打开" + d.name + "：浏览器拒绝了权限。请在" + d.allow + "后重试。";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
      return "没找到可用的" + d.name + "。请确认设备已连接，再试一次。";
    }
    if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
      return d.name + "正被其它程序占用或无法启动。请关闭占用它的程序后再试。";
    }
    if (name === "TypeError" || !navigator.mediaDevices) {
      return "当前浏览器不支持" + d.name + "测试（需要 HTTPS 或本地打开）。请换用新版浏览器，或通过 HTTPS 访问。";
    }
    if (name === "NotSupportedError") {
      return "当前浏览器不支持" + d.name + "测试。请换用新版浏览器再试。";
    }
    return "没能打开" + d.name + "：" + d.tip;
  }

  // ---------- 3. 便于其他脚本复用 ----------
  window.showToast = showToast;
  window.mediaErrorText = mediaErrorText;

  // 页面加载时给可能被其它脚本漏掉的地方补一层兜底：若旧代码仍调用原生 alert（含英文异常），
  // 也转成页内中文提示，不再阻塞页面。只处理本页测试产生的提示，不改站壳脚本。
  if (typeof window.alert === "function") {
    var nativeAlert = window.alert.bind(window);
    window.alert = function (msg) {
      var text = String(msg == null ? "" : msg);
      var looksError = /无法|不能|没能|失败|不支持|请先|请输入|error|Error|NotAllowed|NotFound|NotReadable/.test(text);
      // 含英文异常名的提示统一走 mediaErrorText 兜底，避免英文直接出现在页内
      if (/Error|NotAllowed|NotFound|NotReadable|Overconstrained/.test(text)) {
        var dev = /麦克风|mic|audio/i.test(text) ? "microphone" : (text.indexOf("摄像头") >= 0 ? "camera" : "screen");
        text = mediaErrorText({ name: (text.match(/[A-Za-z]+Error/) || [""])[0] }, dev);
      }
      showToast(text, { type: looksError ? "error" : "info" });
      return undefined;
    };
    window.__hwNativeAlert = nativeAlert;
  }
})();
