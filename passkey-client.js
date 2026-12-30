/* ============================================================================
 * 文件：passkey-client.js —— 站长通行密钥（WebAuthn）与站长 API 客户端（2026-12-31 新增）
 * 用途：
 *   1) 登录门 / 站长中心登录卡的“邮箱入口”探测登录方式（普通账号仍是邮箱+密码，站长用通行密钥）；
 *   2) 站长安全设置：注册/列出/删除通行密钥、移除邮箱密码 provider；
 *   3) 忘记密码前置检查（站长禁止重置；仅 Google/GitHub 账号提示原方式）；
 *   4) 站长中心 API Token 面板的浏览器 ID Token 请求封装。
 * 安全边界：
 *   · 只在内存中使用一次性挑战与 Custom Token；不写 localStorage/sessionStorage、不打印到控制台；
 *   · API Token 明文只由站长中心面板在创建响应里显示一次，本文件不保存也不读取任何 mm_owner_ 令牌；
 *   · WebAuthn 的 options 转换、序列化与错误映射都在浏览器端完成；验签/UID/RP/来源在服务端完成。
 * 兼容：无构建工具，直接 <script src="/passkey-client.js?v=1" defer>；依赖全局 firebase compat Auth。
 * ========================================================================== */
(function () {
  "use strict";

  var DEFAULT_API_BASE = "https://maomao-admin-api.onrender.com";
  function apiBase() {
    var v = (typeof window !== "undefined" && window.MM_ADMIN_API_BASE) ? String(window.MM_ADMIN_API_BASE) : "";
    return (v || DEFAULT_API_BASE).replace(/\/+$/, "");
  }

  function passkeyError(message, code) {
    var e = new Error(message);
    e.friendly = true;
    e.code = code || "passkey_error";
    return e;
  }

  function bytesToB64url(bytes) {
    var u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    var s = "";
    for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64urlToBytes(value) {
    var s = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    var pad = s.length % 4;
    if (pad) s += "====".slice(0, 4 - pad);
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function descriptor(d) {
    var out = { id: b64urlToBytes(d && d.id), type: (d && d.type) || "public-key" };
    if (d && Array.isArray(d.transports) && d.transports.length) out.transports = d.transports.slice();
    return out;
  }

  /** 服务端返回的注册 options JSON → navigator.credentials.create({publicKey}) 所需结构。 */
  function toCreationOptions(json) {
    var o = json || {};
    var out = {
      challenge: b64urlToBytes(o.challenge),
      rp: o.rp,
      user: {
        id: b64urlToBytes(o.user && o.user.id),
        name: (o.user && o.user.name) || "owner",
        displayName: (o.user && o.user.displayName) || "站长"
      },
      pubKeyCredParams: o.pubKeyCredParams,
      timeout: o.timeout,
      attestation: o.attestation || "none"
    };
    if (o.excludeCredentials) out.excludeCredentials = o.excludeCredentials.map(descriptor);
    if (o.authenticatorSelection) out.authenticatorSelection = o.authenticatorSelection;
    if (o.extensions) out.extensions = o.extensions;
    return out;
  }

  /** 服务端返回的登录/确认 options JSON → navigator.credentials.get({publicKey}) 所需结构。 */
  function toRequestOptions(json) {
    var o = json || {};
    var out = {
      challenge: b64urlToBytes(o.challenge),
      timeout: o.timeout,
      rpId: o.rpId,
      userVerification: o.userVerification || "required"
    };
    out.allowCredentials = Array.isArray(o.allowCredentials) ? o.allowCredentials.map(descriptor) : [];
    if (o.extensions) out.extensions = o.extensions;
    return out;
  }

  function serializeCredential(cred, kind) {
    if (!cred || !cred.response) throw passkeyError("验证失败，请再试一次。", "empty_credential");
    var r = cred.response;
    var out = {
      id: cred.id,
      rawId: bytesToB64url(cred.rawId),
      type: cred.type || "public-key",
      response: {},
      clientExtensionResults: typeof cred.getClientExtensionResults === "function" ? (cred.getClientExtensionResults() || {}) : {}
    };
    if (kind === "registration") {
      out.response.clientDataJSON = bytesToB64url(r.clientDataJSON);
      out.response.attestationObject = bytesToB64url(r.attestationObject);
      if (typeof r.getTransports === "function") {
        try { out.response.transports = r.getTransports(); } catch (e) {}
      }
    } else {
      out.response.clientDataJSON = bytesToB64url(r.clientDataJSON);
      out.response.authenticatorData = bytesToB64url(r.authenticatorData);
      out.response.signature = bytesToB64url(r.signature);
      if (r.userHandle) out.response.userHandle = bytesToB64url(r.userHandle);
    }
    if (cred.authenticatorAttachment) out.authenticatorAttachment = cred.authenticatorAttachment;
    return out;
  }

  async function apiRequest(path, opts) {
    opts = opts || {};
    var headers = {};
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.token) headers.Authorization = "Bearer " + opts.token;
    var res;
    try {
      res = await fetch(apiBase() + path, {
        method: opts.method || "GET",
        headers: headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        credentials: "omit",
        cache: "no-store"
      });
    } catch (e) {
      throw passkeyError("网络连接失败，请检查网络后再试。", "network");
    }
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      var msg = data && typeof data.error === "string" && data.error ? data.error : "请求失败，请稍后再试。";
      throw passkeyError(msg, "http_" + res.status);
    }
    return data || {};
  }

  function currentAuth() {
    try {
      if (window.firebase && typeof window.firebase.auth === "function") return window.firebase.auth();
    } catch (e) {}
    return null;
  }

  async function ownerIdToken() {
    var auth = currentAuth();
    var user = auth && auth.currentUser;
    if (!user) throw passkeyError("请先以站长账号登录。", "no_owner");
    try { return await user.getIdToken(); } catch (e) { throw passkeyError("登录状态已失效，请重新登录。", "token"); }
  }

  function passkeySupported() {
    return !!(window.PublicKeyCredential && navigator.credentials &&
      typeof navigator.credentials.get === "function" && typeof navigator.credentials.create === "function" &&
      window.isSecureContext !== false);
  }

  async function platformAvailable() {
    try {
      if (window.PublicKeyCredential && typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function") {
        return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
    } catch (e) {}
    return false;
  }

  async function requirePlatform() {
    if (!passkeySupported()) {
      throw passkeyError("当前设备或浏览器不支持通行密钥（需要 HTTPS 与支持的浏览器）。可以改用 Google/GitHub 登录。", "unsupported");
    }
    var ok = false;
    try { ok = await platformAvailable(); } catch (e) { ok = false; }
    if (!ok) {
      throw passkeyError("当前设备没有可用的平台验证器（如 Windows Hello、手机锁屏/Touch ID）。请换一台支持通行密钥的设备，或先绑定 Google/GitHub 作为备用登录方式。", "no_platform");
    }
  }

  function credentialErrorMessage(e) {
    var name = e && e.name;
    if (name === "NotAllowedError" || name === "AbortError") return "已取消或超时，操作未完成，请再试一次。";
    if (name === "InvalidStateError") return "这个设备已经注册过本账号的通行密钥，请直接使用或换一台设备。";
    if (name === "NotSupportedError" || name === "SecurityError") return "当前设备或浏览器不支持通行密钥（需要 HTTPS 与支持的浏览器）。可以改用 Google/GitHub 登录。";
    return "通行密钥验证失败，请稍后再试。";
  }

  async function getLoginOptions(email) {
    var data = await apiRequest("/api/owner/passkeys/login/options", { method: "POST", body: { email: email } });
    if (!data || data.mode === "password") return { mode: "password" };
    if (data.mode !== "passkey" || !data.flowId || !data.options) throw passkeyError("登录方式暂时无法确认，请稍后再试。", "bad_options");
    return { mode: "passkey", flowId: data.flowId, options: data.options };
  }

  /** 按 getLoginOptions 的结果继续：mode=passkey 时触发系统验证并用 Custom Token 登录；普通账号不触发 WebAuthn。 */
  async function completeLogin(login) {
    if (!login || login.mode !== "passkey") throw passkeyError("请使用邮箱密码登录。", "not_passkey");
    await requirePlatform();
    var cred;
    try {
      cred = await navigator.credentials.get({ publicKey: toRequestOptions(login.options) });
    } catch (e) {
      throw passkeyError(credentialErrorMessage(e), "credential");
    }
    if (!cred) throw passkeyError("已取消或超时，操作未完成，请再试一次。", "cancelled");
    var verify = await apiRequest("/api/owner/passkeys/login/verify", {
      method: "POST",
      body: { flowId: login.flowId, response: serializeCredential(cred, "authentication") }
    });
    if (!verify || typeof verify.token !== "string" || !verify.token) throw passkeyError("登录失败，请稍后再试。", "verify");
    var auth = currentAuth();
    if (!auth || typeof auth.signInWithCustomToken !== "function") throw passkeyError("登录服务暂不可用，请稍后再试。", "firebase");
    try {
      await auth.signInWithCustomToken(verify.token);
    } catch (e) {
      throw passkeyError("登录失败，请稍后再试，或刷新页面重试。", "signin");
    }
    return { ok: true };
  }

  async function loginWithPasskey(email) {
    var login = await getLoginOptions(email);
    if (login.mode !== "passkey") return { mode: "password" };
    await completeLogin(login);
    return { mode: "passkey", ok: true };
  }

  async function register(deviceName) {
    await requirePlatform();
    var token = await ownerIdToken();
    var opt = await apiRequest("/api/owner/passkeys/register/options", { method: "POST", token: token, body: {} });
    if (!opt || !opt.flowId || !opt.options) throw passkeyError("注册信息不完整，请稍后再试。", "bad_options");
    var cred;
    try {
      cred = await navigator.credentials.create({ publicKey: toCreationOptions(opt.options) });
    } catch (e) {
      throw passkeyError(credentialErrorMessage(e), "credential");
    }
    if (!cred) throw passkeyError("已取消或超时，操作未完成，请再试一次。", "cancelled");
    var body = { flowId: opt.flowId, response: serializeCredential(cred, "registration") };
    if (deviceName) body.deviceName = String(deviceName).slice(0, 60);
    var out = await apiRequest("/api/owner/passkeys/register/verify", { method: "POST", token: token, body: body });
    return out || {};
  }

  async function getSecurityState() {
    var token = await ownerIdToken();
    return await apiRequest("/api/owner/passkeys", { method: "GET", token: token });
  }

  async function withAssertion(pathOptions, pathVerify, idForLog) {
    await requirePlatform();
    var token = await ownerIdToken();
    var opt = await apiRequest(pathOptions, { method: "POST", token: token, body: idForLog ? { id: idForLog } : {} });
    if (!opt || !opt.flowId || !opt.options) throw passkeyError("操作信息不完整，请稍后再试。", "bad_options");
    var cred;
    try {
      cred = await navigator.credentials.get({ publicKey: toRequestOptions(opt.options) });
    } catch (e) {
      throw passkeyError(credentialErrorMessage(e), "credential");
    }
    if (!cred) throw passkeyError("已取消或超时，操作未完成，请再试一次。", "cancelled");
    return await apiRequest(pathVerify, {
      method: "POST",
      token: token,
      body: { flowId: opt.flowId, response: serializeCredential(cred, "authentication") }
    });
  }

  async function deletePasskey(id) {
    if (!id || !/^pk_[a-f0-9]{40}$/.test(String(id))) throw passkeyError("通行密钥参数不正确。", "bad_id");
    return await withAssertion("/api/owner/passkeys/delete/options", "/api/owner/passkeys/delete/verify", id);
  }

  async function removePassword() {
    return await withAssertion("/api/owner/passkeys/password/remove/options", "/api/owner/passkeys/password/remove/verify");
  }

  async function checkPasswordReset(email) {
    return await apiRequest("/api/auth/password-reset/check", { method: "POST", body: { email: email } });
  }

  window.MMAdminApi = {
    base: apiBase,
    request: apiRequest,
    ownerToken: ownerIdToken
  };
  window.MMPasskey = {
    supported: passkeySupported,
    platformAvailable: platformAvailable,
    getLoginOptions: getLoginOptions,
    completeLogin: completeLogin,
    login: loginWithPasskey,
    register: register,
    getSecurityState: getSecurityState,
    deletePasskey: deletePasskey,
    removePassword: removePassword,
    checkPasswordReset: checkPasswordReset,
    errorMessage: function (e) {
      return e && e.friendly && e.message ? e.message : "操作失败，请稍后再试。";
    }
  };
})();
