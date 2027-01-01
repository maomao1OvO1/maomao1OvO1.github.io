// ===== 登录系统（Firebase Auth + 账号菜单 + 绑定多个登录方式） =====
/*
 * =========================== 文件级注释 ===========================
 * 本文件：login.js —— 网站「登录系统」核心逻辑
 * 用途：基于 Firebase Authentication 实现用户登录门、账号菜单、
 *       多登录方式绑定/解绑（谷歌/GitHub/邮箱）、修改密码、游客模式，
 *       以及账号按钮 / 金色昵称等展示逻辑。
 *
 * 主要函数清单：
 *   - isConfigReady()              检测 Firebase 配置是否已填写
 *   - initFirebase()               初始化 Firebase 并监听登录状态变化
 *   - showLoginGate / hideLoginGate  显示/隐藏登录门（游客/已登录时跳过）
 *   - gateLogin / gateBack / gateGuest  登录门步骤切换 + 进入游客模式
 *   - loginProvider()              谷歌/GitHub 弹窗登录
 *   - emailLogin()                 邮箱注册/登录（含邮箱验证拦截）
 *   - clearAuthCache()             清本地登录缓存并回登录门
 *   - updateContactEmail()         按账号展示「持有者邮箱」或锁定提示
 *   - pickAvatar()                 按优先级选择头像（谷歌→GitHub→默认）
 *   - showLoginState / showUserBox 渲染登录态 / 账号按钮
 *   - toggleAccountMenu / hideAccountMenu / updateAccountMenu  账号下拉菜单
 *   - unlinkProvider / bindProvider / showBindEmail / linkEmail  绑定/解绑
 *   - showChangePassword / changePassword                    修改密码
 *   - switchAccount / logout         切换账号/退出登录
 *   - toggleEmailMode / togglePassEye 邮箱表单切换、密码显示/隐藏
 *
 * 被哪些页面引用：index.html（首页登录门 + 账号按钮）
 * =================================================================
 */
/* ----------------------------------------------------------------------------
   【被谁加载 / 依赖什么】目前首页 index.html 在文末依次加载兼容版 Firebase SDK、firebase-config.js?v=2、
   login.js?v=31（defer，先解析完 DOM 再执行）。依赖全局 window.firebase（应用与认证模块）、
   window.FIREBASE_CONFIG、window.SITE_OWNER_UID；读写 localStorage 的 guestMode/authUser/__did；
   操作登录门（#loginGate/#gateStep1/#gateStep2）、账号按钮（#accountBtn/#accName/#accPhoto）、
   账号菜单（#accountMenu、#bindList、#bindEmailBox、#changePassBox 等）DOM。index.html 的内联 onclick
   直接按全局函数名调用本文件函数，所以不要随意改函数名或把它们包进模块作用域。
   【与 Turnstile 的分工】本文件不实现 Turnstile，也不校验人机令牌。首页由独立的
   /js/home/08-turnstile-gate.js?v=7 在登录门第二步插入 Cloudflare Turnstile 的“我是真人”框，并在本地
   点住时拦截/放开三个登录按钮；缺 key、官方脚本超时或出错会按该文件策略 fail-open 放行。它只是前端
   挡机器人的体验层，真正的服务端校验（siteverify）不在本文件；不要把通过 Turnstile 当成数据权限。
   【主要流程】DOMContentLoaded：先用本地缓存恢复界面 → initFirebase() 初始化并监听登录态 →
   onAuthStateChanged 以 Firebase 返回的 user 为准刷新账号 UI（登录时另发一次静默上报）→
   用户点击内联 onclick，进入打开菜单、登录、绑定/解绑、改密码、切换账号等函数。
   【安全边界】本文件全部是客户端界面逻辑。站长入口的显示/隐藏只判断 user.uid === OWNER_UID
   且 emailVerified === true，用来控制界面；改 DOM、手写 localStorage 或直接调用函数都能绕过它。
   真正的数据读取/写入由 Firebase 服务端和 Firestore 安全规则（isOwner 同时检查已认证、邮箱已验证、UID）
   强制。不要把这里的判断当授权，也不要把 authUser 缓存当登录凭据：它只供离线/慢网时先显示按钮。
   【修改注意点】改完同步递增引用页 login.js 的 ?v= 与 sw.js 的 CACHE_NAME（本轮只补注释，不改数值与逻辑）；
   改 OWNER_UID 时同步 site-config.js、firestore.rules 与 owner-welcome 的身份判断。不要新增明文保存密码、
   输出令牌或放宽邮箱验证/recent-login 检查。原文件少量旧注释描述历史行为（如联系方式、金色昵称用途），
   补充注释以当前实现为准，没有删除任何旧注释。
   ============================================================================ */

// Firebase Auth 实例引用：由 initFirebase() 成功初始化后赋值；未初始化时各处会判定为空
// 它是模块入口对象（可调用 auth.currentUser、auth.signOut 等）；不是 Firebase 用户对象，也不保证已初始化。
let auth = null;

// 站长 UID（与 site-config.js 的 SITE_OWNER_UID、firestore.rules 的 isOwner 保持一致）
// UID 是 Firebase 给账号的唯一 ID（公开标识，不是口令/令牌）；这里优先读 site-config.js 的全局值，
// 没加载到才用兜底常量。只在后面的界面判断里比较，不能单独当作授权凭据。
const OWNER_UID = window.SITE_OWNER_UID || "33IOWRVpxVVJ7G8j5YI3DWdUjUE2";

// ===== 2026-12-31：邮箱入口登录方式探测 / 站长通行密钥 / 普通账号忘记密码 =====
// 站长判定只用于“界面保护”（如不允许在账号菜单绕过安全设置改密/解绑）；真正授权仍由服务端与 Firestore 规则完成。
let gateEmailAuthMode = "password";   // "password"=普通账号原流程；"passkey"=站长邮箱入口（不读密码框）
let gateEmailProbeSeq = 0;            // 异步探测序号：旧请求回来时若邮箱已变，直接丢弃
let gateEmailProbeTimer = null;
let gateEmailBusy = false;            // 邮箱登录/通行密钥验证进行中，防连点
let resetCooldownUntil = 0;           // 忘记密码 60 秒冷却截止时间（仅内存，不写存储）
let resetCooldownTimer = null;

function isOwnerUser(user){
    if(!user) return false;
    if(window.MMOwner && typeof window.MMOwner.isOwner === "function") return !!window.MMOwner.isOwner(user);
    return user.uid === OWNER_UID && user.emailVerified === true;
}

// 更新“忘记密码？”按钮的冷却文案；隐藏/显示由 setGateEmailMode 负责（注册态或站长通行密钥态不显示）。
function updateForgotButton(){
    const btn = document.getElementById("forgotPassBtn");
    if(!btn) return;
    const remain = Math.max(0, Math.ceil((resetCooldownUntil - Date.now()) / 1000));
    if(remain > 0){
        btn.disabled = true;
        btn.textContent = "重新发送（" + remain + "s）";
    }else{
        btn.disabled = false;
        btn.textContent = "忘记密码？";
        if(resetCooldownTimer){ clearInterval(resetCooldownTimer); resetCooldownTimer = null; }
    }
}
function startResetCooldown(seconds){
    resetCooldownUntil = Date.now() + seconds * 1000;
    if(resetCooldownTimer){ clearInterval(resetCooldownTimer); resetCooldownTimer = null; }
    updateForgotButton();
    resetCooldownTimer = setInterval(updateForgotButton, 1000);
}

// 切换登录门邮箱表单的认证方式：普通账号显示密码框，站长且已有通行密钥时隐藏密码框并改主按钮文案。
function setGateEmailMode(mode){
    gateEmailAuthMode = mode === "passkey" ? "passkey" : "password";
    const emailMode = document.getElementById("emailMode");
    const signup = !!(emailMode && emailMode.getAttribute("data-mode") === "signup");
    const passkey = !signup && gateEmailAuthMode === "passkey";
    const passWrap = document.getElementById("lgPassWrap");
    if(passWrap) passWrap.hidden = passkey;
    const hint = document.getElementById("lgOwnerPasskeyHint");
    if(hint) hint.hidden = !passkey;
    const forgot = document.getElementById("forgotPassBtn");
    if(forgot) forgot.hidden = signup || passkey;
    const submit = document.getElementById("lgSubmit");
    if(submit) submit.textContent = signup ? "邮箱注册" : (passkey ? "使用通行密钥登录" : "邮箱登录");
    updateForgotButton();
}

// 输入邮箱后短暂防抖探测登录方式：普通/不存在/无通行密钥都显示密码框；只有后台确认站长 UID 且已注册通行密钥时才切换为通行密钥。
// 该探测不会触发 WebAuthn，也不会自动登录；真正验证只在用户点“邮箱登录/使用通行密钥登录”后进行。
function scheduleGateEmailProbe(){
    if(gateEmailProbeTimer){ clearTimeout(gateEmailProbeTimer); gateEmailProbeTimer = null; }
    gateEmailProbeSeq++;
    const seq = gateEmailProbeSeq;
    const emailMode = document.getElementById("emailMode");
    if(!emailMode || emailMode.getAttribute("data-mode") === "signup"){ setGateEmailMode("password"); return; }
    const el = document.getElementById("lgEmail");
    const email = el ? String(el.value || "").trim() : "";
    if(!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ setGateEmailMode("password"); return; }
    if(!window.MMPasskey || typeof window.MMPasskey.getLoginOptions !== "function") return;
    gateEmailProbeTimer = setTimeout(function(){
        gateEmailProbeTimer = null;
        window.MMPasskey.getLoginOptions(email).then(function(res){
            if(seq !== gateEmailProbeSeq) return;
            if(gateEmailBusy) return;
            const m = document.getElementById("emailMode");
            if(!m || m.getAttribute("data-mode") === "signup") return;
            setGateEmailMode(res && res.mode === "passkey" ? "passkey" : "password");
        }).catch(function(){ /* 探测失败不提示；点击登录时会重新确认并给出友好错误，普通账号不会被自动改走 WebAuthn */ });
    }, 350);
}

// ===== 2026-12-26：登录从「进门条件」改为「功能工具」=====
// 新访客默认直接逛：showBrowseEntry() 把右上角账号胶囊显示成「登录」，不写 guestMode/authUser、不弹遮罩。
// browseOnly=true 时点击该胶囊由 toggleAccountMenu 拦截，直接打开登录方式选择（Google/GitHub/邮箱）；
// 已登录用户、游客（guestMode）与原有账号菜单逻辑完全不受影响。
let browseOnly = false;
// 打开登录弹窗前的焦点元素：关闭（×/Esc/点遮罩/取消）后把焦点还回去，键盘用户不会丢失位置。
let loginGateOpener = null;
// 需要登录的操作（例如留言）在登录成功后要继续做的事；只在用户主动「去登录」时登记，关闭弹窗即作废。
let pendingLoginAction = null;
// 轻提示弹窗（留言等需要登录时使用）的状态：元素、焦点陷阱监听、确认回调与关闭前的焦点。
let mmPromptState = null;

// 功能：判断 Firebase 配置是否真正填写好（不是模板占位符）
// 参数：无
// 返回：true=可初始化 Firebase；false=还没配置（引导用户先去 firebase-config.js 填）
// 补充：实际只检查 FIREBASE_CONFIG 与 apiKey 是否存在且不等于占位符；缺配置时返回 undefined（falsy），
// 不是严格的布尔 false。它只检查是否缺失占位值，不联网验证 key 是否有效或 authDomain 是否齐全。
function isConfigReady(){
    return window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey && window.FIREBASE_CONFIG.apiKey !== "YOUR_API_KEY";
}

// 功能：初始化 Firebase Auth，并监听登录状态变化（全站登录中枢）
// 参数：无
// 返回：无
// 关键逻辑：
//   - 未填配置 / SDK 未加载时直接跳过（不报错）
//   - firebase.initializeApp 用全局 window.FIREBASE_CONFIG 配置
//   - auth.onAuthStateChanged 是「登录状态」的唯一可信来源：
//     user 存在 → 显示真实登录态；否则按本地缓存恢复（游客或上次登录信息）
// 补充：参数无，返回值 undefined；副作用是初始化名为 [DEFAULT] 的 Firebase 应用、给 auth 赋值并注册登录态监听。
// 未填配置或全局 firebase SDK 不在时直接 return（不抛错、不给用户提示）。通常只在 DOMContentLoaded 调用一次；
// 对同一个已初始化的默认应用重复 initializeApp 会报错，其它脚本不应随意重调。
function initFirebase(){
    // 2026-12-26：用 typeof 检查 SDK 是否存在。离线/拦截第三方脚本时 window.firebase 未定义，
    // 直接写 !firebase 会抛 ReferenceError；现在安静返回，由本地缓存/公开浏览入口兜住界面。
    if(!isConfigReady() || typeof firebase === "undefined") return;
    firebase.initializeApp(window.FIREBASE_CONFIG);
    auth = firebase.auth();
    // 本地站长模式（127.0.0.1 镜像由服务端注入 __LOCAL_MODE__）：不搞在线登录，直接以站长身份渲染
    // 注意：传入 showLoginState 的只是手写普通对象（没有 uid，不是真实 Firebase User）；它只用来在本地镜像
    // 绕过前端登录门显示“毛毛”的界面。这个全局标记应由服务端在本地注入，不能把线上误设置当作权限；
    // 真正的数据访问仍由服务端安全规则决定，绝不能把本地模式扩成线上的免登录后门。
    if(window.__LOCAL_MODE__){
        showLoginState({ displayName:"毛毛", email:"", photoURL:null, isAnonymous:false, providerData:[] }, true);
        return;
    }
    // onAuthStateChanged 回调：参数 user 是 Firebase User 或 null；无返回值。
    // 相比可伪造/可能过期的 localStorage，这里才是 Firebase SDK 恢复出的真实登录态（首次自动恢复会话、
    // 登录成功、退出/令牌失效都会回调）。本回调本身不额外检查 emailVerified：邮箱验证拦截在 emailLogin() 里，
    // 数据权限则由服务端规则把关；不能仅凭 user 非空就认为对方是站长或拥有任意写权限。
    auth.onAuthStateChanged(function(user){
        if(user){
            // 登录上报（静默）：记录 IP / 设备码 / 登录时间 / 游客编号（同 IP 且设备码或浏览器相同=同一游客）；失败不影响使用
            // 只在 SDK 提供 getIdToken 时执行；这是站长自己的统计接口（maomao-admin-api.onrender.com），不是 Firebase 登录本身。
            if(user.getIdToken){
                var did = "";
                // 设备码 __did：浏览器本地生成并保存的随机标识（不是硬件指纹）；没有就生成：
                // Math.random() 转 36 进制取 8 个字符，拼上 Date.now() 的 36 进制表示。随机性只够区分浏览器，不保证防伪。
                // try/catch：localStorage 被禁时 did 留空字符串，上报仍尝试进行；存储异常不会中断登录。
                try{
                    did = localStorage.getItem("__did");
                    if(!did){ did = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem("__did", did); }
                }catch(e){}
                // getIdToken() 是 Firebase SDK 方法，成功回调参数 tk 是短期 ID Token 字符串（身份令牌，不是密码）；
                // 请求后端时放在 Authorization: Bearer 里让服务端核对用户身份。回调返回 fetch 的 Promise，
                // 请求体 { device: did } 是设备码。整个链不检查响应内容，下面的 catch 会吞掉取令牌/网络的所有失败。
                user.getIdToken().then(function(tk){
                    return fetch("https://maomao-admin-api.onrender.com/api/hello", {
                        method: "POST",
                        headers: { "Authorization": "Bearer " + tk, "Content-Type": "application/json" },
                        body: JSON.stringify({ device: did })
                    });
                // ↑ 上面的 .then 回调无显式返回值用途：返回 fetch Promise 交给链等待；空 .catch 是上报失败回调，静默忽略。
                }).catch(function(){});
            }
            // 真实用户（包括 Firebase 匿名账号）：以它为准刷新账号按钮、本地缓存与登录门（匿名会在 showLoginState 里被认作游客）。
            showLoginState(user, true);
        }else{
            // 未登录/已退出：按本地缓存恢复账号按钮(游客或上次登录信息), 不清掉登录门逻辑
            // 先看游客标记：有就显示“游客”按钮；没有再看上次保存的 authUser JSON 恢复姓名/头像。
            // 解析失败说明缓存损坏或被手改：删掉 authUser 并调用 showLoginGate() 回到初始登录门。
            // 恢复缓存时第三参固定传 null（不是可信 Firebase User），因此仅展示，不显示站长入口。
            const guest = localStorage.getItem("guestMode");
            if(guest){
                showUserBox("游客", "", null);
            }else{
                const saved = localStorage.getItem("authUser");
                if(saved){
                    try{
                        const u = JSON.parse(saved);
                        showUserBox(u.name, u.photo, null);
                    }catch(e){
                        // 缓存不是合法 JSON 或缺字段导致的异常在这里清除并回到公开浏览入口；捕获异常后不再向外抛。
                        localStorage.removeItem("authUser");
                        showBrowseEntry();
                    }
                }
                // 2026-12-26：既没有游客标记、也没有登录缓存、Firebase 也确认未登录 —— 保持/恢复公开浏览状态，
                // 顶栏显示「登录」入口，绝不自动弹全屏登录门。
                else if(!browseOnly && !(document.getElementById("loginGate") && document.getElementById("loginGate").style.display !== "none")) {
                    // 注意：若用户刚点「切换账号」或主动打开登录弹窗，signOut 的异步回调可能晚于
                    // openLoginDialog("choose") 到达；此时弹窗是故意开着的，不能再调 showBrowseEntry() 把它藏掉。
                    showBrowseEntry();
                }
            }
        }
    });
}

// ===================== 登录弹窗 / 公开浏览入口（2026-12-26 改） =====================

// 功能：进入「公开浏览」状态（新访客、退出登录后、未登录且无游客标记时使用）。
// 参数：无；返回：undefined。
// 关键逻辑：不写 guestMode / authUser（不冒充游客、不触发匿名登录），只把右上角账号胶囊显示成「登录」，
//   并把站长区/金色装饰重置掉。点击该胶囊由 toggleAccountMenu 拦截，直接打开登录方式选择。
// 副作用：改 #accountBtn 的显示、文字、aria-label/title；隐藏任何已打开的登录弹窗与账号菜单；不写 localStorage。
function showBrowseEntry(){
    const g = document.getElementById("loginGate");
    if(g && g.style.display !== "none") hideLoginGate();
    hideAccountMenu();
    // showUserBox 会先把 browseOnly 置回 false（它面向真实账号/游客）；调用完再切到浏览入口状态。
    showUserBox("登录", "", null);
    browseOnly = true;
    const btn = document.getElementById("accountBtn");
    if(btn){
        btn.classList.add("mm-login-entry");
        // 无障碍（2026-12-27）：可见文字是「登录 ▾」，aria-label 必须包含可见文字（label-content-name-mismatch）。
        btn.setAttribute("aria-label", "登录或注册账号（登录）");
        btn.setAttribute("title", "登录 / 注册（不登录也可以继续逛）");
    }
}

// 功能：打开登录弹窗。默认直接展示「选择登录方式」（Google / GitHub / 邮箱），而不是拦住浏览的欢迎页。
// 参数：
//   - step："choose"（直接到登录方式，右上角登录入口/留言提示用）或 "start"（旧的两步入口页，切换账号/旧缓存降级用）
//   - options（可选）：{ onSuccess: function } —— 登录成功后要接着做的操作（如打开留言箱）；用户关闭弹窗则作废。
// 返回：无。
// 副作用：显示 #loginGate、锁 html/body 滚动、记录打开前焦点、注册 Esc/Tab 焦点陷阱；不改任何权限或凭据判断。
function openLoginDialog(step, options){
    const g = document.getElementById("loginGate");
    if(!g) return;
    options = options || {};
    if(g.style.display !== "flex"){
        // 只在从隐藏变为显示时记录打开者，弹窗内部从第 1 步切第 2 步时不覆盖焦点来源。
        loginGateOpener = (document.activeElement && document.activeElement !== document.body) ? document.activeElement : null;
        if(!loginGateOpener){
            const ab = document.getElementById("accountBtn");
            if(ab && ab.offsetParent !== null) loginGateOpener = ab;
        }
    }
    pendingLoginAction = (typeof options.onSuccess === "function") ? options.onSuccess : null;
    const s1 = document.getElementById("gateStep1");
    const s2 = document.getElementById("gateStep2");
    const choose = step === "choose";
    if(s1) s1.style.display = choose ? "none" : "block";
    if(s2) s2.style.display = choose ? "block" : "none";
    g.style.display = "flex";
    g.setAttribute("aria-hidden", "false");
    // 2026-12-26：和公告/留言提示共用 mm-modal-open 滚动锁（html + body 都锁，避免实际滚动容器是 html 时漏锁）。
    try { document.documentElement.classList.add("mm-enter-done"); document.documentElement.classList.add("mm-modal-open"); document.body.classList.add("mm-modal-open"); } catch(e) {}
    // 无障碍 P1-2（2026-12-27）：弹窗打开时把背景整体 inert（site-shell.js 的 window.__MMOverlay；不支持 inert 的浏览器退化为 aria-hidden），
    // 关闭时 hideLoginGate() 里出栈还原。只隐藏背景，弹窗自身（#loginGate）始终留在无障碍树里。
    try { if (window.__MMOverlay) window.__MMOverlay.hide(g); } catch(e) {}
    // 无障碍 P1-4：每次打开都清掉上次留下的错误提示与输入框 aria-invalid。
    clearLoginError();
    // 2026-12-31：重新打开时先按“普通账号密码模式”展示；若邮箱框里还留着站长邮箱，稍后探测到已注册通行密钥会隐藏密码框。
    gateEmailProbeSeq++;
    setGateEmailMode("password");
    document.addEventListener("keydown", onLoginGateKey, true);
    if(choose) scheduleGateEmailProbe();
    // 延迟到本帧布局完成后聚焦：优先聚焦第一个可用登录方式按钮（Turnstile 尚未放行时它是 disabled，就退回关闭按钮）；
    // 不在聚焦时抢滚动位置；键盘 Enter 可直接发起登录，Esc 随时关闭。
    setTimeout(function(){
        if(g.style.display !== "flex") return;
        const first = choose ? (g.querySelector("#gateStep2 .lg-btn:not([disabled])") || g.querySelector("#loginGateClose")) : (g.querySelector("#gateStep1 .gate-main:not([disabled])") || g.querySelector("#loginGateClose"));
        if(first && typeof first.focus === "function") { try { first.focus(); } catch(e) {} }
    }, 30);
}

// 功能：用户主动取消登录（× / Esc / 点遮罩 / 从两步入口关闭）。参数、返回值：无。
// 不写 guestMode，不改变账号状态；关闭后若仍是未登录且没有游客标记，会恢复右上角「登录」入口（切换账号取消时尤需）。
function closeLoginDialog(){
    pendingLoginAction = null;
    hideLoginGate();
    let guest = null, saved = null;
    try { guest = localStorage.getItem("guestMode"); saved = localStorage.getItem("authUser"); } catch(e) {}
    const current = auth && auth.currentUser;
    if(!guest && !saved && !current) showBrowseEntry();
}

// 功能：隐藏登录弹窗并清理模态状态（不登出、不清理主题/昵称等任何缓存）。
// 参数：无；返回：undefined。登录成功由 showLoginState 调用时也会走这里；待执行的登录后操作由 showLoginState 负责触发。
function hideLoginGate(){
    const g = document.getElementById("loginGate");
    if(g){
        g.style.display = "none";
        g.setAttribute("aria-hidden", "true");
    }
    document.removeEventListener("keydown", onLoginGateKey, true);
    try { document.documentElement.classList.remove("mm-modal-open"); document.body.classList.remove("mm-modal-open"); } catch(e) {}
    // 无障碍 P1-2：出栈并还原背景 inert/aria-hidden（焦点元素多在背景里，必须在还原焦点之前做）。
    try { if (window.__MMOverlay) window.__MMOverlay.show(g); } catch(e) {}
    // 焦点还原：只在打开者仍可见/可聚焦时还给它；若用户已登录（按钮文字/状态变化）同样能落回账号按钮。
    const back = loginGateOpener;
    loginGateOpener = null;
    if(back && back.focus && document.documentElement.contains(back) && back.offsetParent !== null){
        try { back.focus(); } catch(e) {}
    }
}

// 登录弹窗的键盘处理（document 捕获阶段，仅在弹窗显示期间注册）：
// Esc = 关闭；Tab / Shift+Tab = 在当前可见步骤内循环焦点，不跑到背后的页面控件上。
function onLoginGateKey(e){
    const g = document.getElementById("loginGate");
    if(!g || g.style.display === "none") return;
    if(e.key === "Escape"){ e.preventDefault(); closeLoginDialog(); return; }
    if(e.key !== "Tab") return;
    const card = g.querySelector(".gate-card");
    if(!card) return;
    const list = Array.prototype.filter.call(card.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])'), function(el){
        return !!(el.getClientRects().length) && getComputedStyle(el).visibility !== "hidden";
    });
    if(!list.length) return;
    const first = list[0], last = list[list.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
}

// 兼容旧调用名：showLoginGate() 仍存在（旧缓存脚本/切换账号/邮箱验证失败会调用），但只作为显式的两步入口，
// 绝不再由页面加载自动触发；游客与登录缓存恢复逻辑保持不变，然后走统一弹窗（带关闭按钮、Esc、遮罩关闭）。
function showLoginGate(){
    const g = document.getElementById("loginGate");
    if(!g) return;
    if(localStorage.getItem("guestMode")){
        hideLoginGate();
        showUserBox("游客", "", null);   // 游客模式显示账号按钮(灰色头像+游客)
        return;
    }
    if(localStorage.getItem("authUser")){
        hideLoginGate();
        const u = JSON.parse(localStorage.getItem("authUser"));
        showUserBox(u.name, u.photo, null);
        return;
    }
    openLoginDialog("start");
}

// ===================== 轻量登录提示（需要登录的操作调用） =====================

// 功能：关闭需要登录的轻提示，移除滚动锁、键盘监听并恢复焦点。参数、返回值：无。
function closeLoginPrompt(){
    const st = mmPromptState;
    if(!st) return;
    mmPromptState = null;
    document.removeEventListener("keydown", st.onKey, true);
    try { document.documentElement.classList.remove("mm-modal-open"); document.body.classList.remove("mm-modal-open"); } catch(e) {}
    if(st.el && st.el.classList) st.el.classList.add("mm-fade-out");
    // 等公共 200ms 淡出结束再移除节点；期间 pointer-events:none 已不挡页面；立即恢复焦点到打开前元素。
    if(st.el) setTimeout(function(){ if(st.el && st.el.parentNode) st.el.parentNode.removeChild(st.el); }, 200);
    // 无障碍 P1-2：轻提示关闭时先还原背景 inert，再把焦点还给打开者。
    try { if (st && st.el && window.__MMOverlay) window.__MMOverlay.show(st.el); } catch(e) {}
    const back = st.opener;
    if(back && back.focus && document.documentElement.contains(back) && back.offsetParent !== null){
        try { back.focus(); } catch(e) {}
    }
}

// 功能：打开礼貌的登录提示（非阻断式：只针对用户刚点的需要登录的操作）。
// 参数 opts：{ icon, title, text, confirmText, cancelText, onConfirm }
// 返回：无。行为：role=dialog/aria-modal；初始焦点在「先继续逛」（安全默认）；Esc / × / 点遮罩 / 先继续逛都关闭；
//   「去登录」先关闭提示再执行 onConfirm（通常是 openLoginDialog("choose",{onSuccess})）；同一时刻只允许一个提示。
function openLoginPrompt(opts){
    opts = opts || {};
    if(mmPromptState) closeLoginPrompt();
    const opener = (document.activeElement && document.activeElement !== document.body) ? document.activeElement : null;
    const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if(cls) n.className = cls;
        if(text != null) n.textContent = text;
        return n;
    };
    const bd = el("div", "mm-prompt-backdrop mm-fade-in");
    const dlg = el("div", "mm-prompt");
    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("aria-modal", "true");
    dlg.setAttribute("aria-labelledby", "mmPromptTitle");
    dlg.setAttribute("aria-describedby", "mmPromptText");
    const closeX = el("button", "mm-icon-btn mm-prompt-close", "");
    closeX.type = "button";
    closeX.setAttribute("aria-label", "关闭提示");
    closeX.setAttribute("title", "关闭提示");
    closeX.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    // 第二阶段：登录/留言提示顶部的图标改成原创软陶徽章（默认消息、可选其它已批准字符），
    // MMIcon.html 会转义普通字符，不把调用方传入的标题/自定义内容当 HTML；aria-hidden 装饰语义不变。
    const icon = el("div", "mm-prompt-icon");
    icon.innerHTML = MMIcon.html(opts.icon || "💬");
    icon.setAttribute("aria-hidden", "true");
    const title = el("h2", "mm-prompt-title", opts.title || "登录一下就可以啦");
    title.id = "mmPromptTitle";
    const text = el("p", "mm-prompt-text", opts.text || "登录只用于确认身份；不登录也可以继续逛。");
    text.id = "mmPromptText";
    const actions = el("div", "mm-prompt-actions");
    const confirm = el("button", "mm-btn mm-prompt-confirm", opts.confirmText || "去登录");
    confirm.type = "button";
    const cancel = el("button", "mm-btn mm-btn--ghost mm-prompt-cancel", opts.cancelText || "先继续逛");
    cancel.type = "button";
    actions.appendChild(confirm); actions.appendChild(cancel);
    dlg.appendChild(closeX); dlg.appendChild(icon); dlg.appendChild(title); dlg.appendChild(text); dlg.appendChild(actions);
    bd.appendChild(dlg);
    const onKey = function(e){
        if(e.key === "Escape"){ e.preventDefault(); closeLoginPrompt(); return; }
        if(e.key !== "Tab") return;
        const list = [closeX, confirm, cancel];
        const first = list[0], last = list[list.length - 1];
        if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
        else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    };
    closeX.addEventListener("click", closeLoginPrompt);
    cancel.addEventListener("click", closeLoginPrompt);
    bd.addEventListener("click", function(e){ if(e.target === bd) closeLoginPrompt(); });
    confirm.addEventListener("click", function(){
        const cb = opts.onConfirm;
        closeLoginPrompt();
        if(typeof cb === "function") cb();
    });
    mmPromptState = { el: bd, opener: opener, onKey: onKey };
    document.body.appendChild(bd);
    // 无障碍 P1-2：轻提示打开时背景 inert（关闭时 closeLoginPrompt 出栈）。
    try { if (window.__MMOverlay) window.__MMOverlay.hide(bd); } catch(e) {}
    document.addEventListener("keydown", onKey, true);
    try { document.documentElement.classList.add("mm-enter-done"); document.documentElement.classList.add("mm-modal-open"); document.body.classList.add("mm-modal-open"); } catch(e) {}
    // 默认焦点给「先继续逛」，避免一个回车就把访客推去登录；Tab 可到「去登录」。
    setTimeout(function(){ if(mmPromptState && cancel.focus) { try { cancel.focus(); } catch(e) {} } }, 30);
}

// 暴露给 contact.js 等需要登录的动作使用；保留旧全局函数名兼容内联 onclick。
window.MMLoginPrompt = { open: openLoginPrompt, close: closeLoginPrompt };

// 功能：登录门第一步 → 第二步（隐藏「开始」步，显示「选择登录方式」步）
// 参数：无；返回：undefined。假定两个步骤节点都存在（缺失会抛错）；只切 DOM，不清空上次输入。
function gateLogin(){
    document.getElementById("gateStep1").style.display = "none";
    document.getElementById("gateStep2").style.display = "block";
}

// 功能：登录门第二步 → 返回第一步
// 参数：无；返回：undefined；只把两步的显示状态翻回来，不清空已填邮箱/密码，也不取消正在进行的登录。
function gateBack(){
    document.getElementById("gateStep1").style.display = "block";
    document.getElementById("gateStep2").style.display = "none";
    clearLoginError();
}

// 功能：进入「游客模式」——不登录就能逛
// 关键逻辑：写 guestMode 标记、清掉登录缓存、隐藏登录门、
//           显示游客账号按钮、并把联系方式设为被锁定状态。
// 补充：无参数，返回 undefined；会写 localStorage.guestMode、删 authUser，并尝试匿名登录 Firebase（发网络请求）。
// 顺序原因：先落本地游客标记并马上切界面，随后异步匿名登录即使因离线失败，catch 吞掉异常后游客仍能逛。
// signInAnonymously 创建的是真实 Firebase 匿名账号（不是假登录）；成功会再触发 onAuthStateChanged 的 user 分支，
// showLoginState 通过 user.isAnonymous 识别为游客。注意匿名账号仍是已认证用户，其数据访问仍受服务端规则约束。
function gateGuest(){
    // 自愿选择游客进入：清掉可能来自留言等提示的“登录后继续”待办，避免以后真正登录时突然自动打开旧留言箱。
    pendingLoginAction = null;
    localStorage.setItem("guestMode", "1");
    localStorage.removeItem("authUser");
    hideLoginGate();
    showUserBox("游客", "", null);
    updateContactEmail(null);
    // 真实游客登录（匿名 Firebase 账号）：触发登录上报（IP/设备码/游客编号），失败不影响游客模式
    // 这里先检查全局 firebase.auth 函数与 signInAnonymously 是否存在，再用 firebase.auth().signInAnonymously()
    // 发起请求；.catch(function(){}) 是无参数、无返回值的静默失败回调；外层 try/catch 防 SDK 缺失时同步抛错。
    try{
        if(auth && firebase.auth && firebase.auth().signInAnonymously){
            firebase.auth().signInAnonymously().catch(function(){});
        }
    }catch(e){}
}

// ===================== 登录方式(登录门第二步) =====================

// 功能：用第三方 Provider（谷歌/GitHub）的「弹窗」方式登录
// 参数：providerName —— "google" 或 "github"
// 返回：无（Promise 链，成功或失败都只弹提示）
// 关键逻辑：new firebase.auth.XxxAuthProvider() 构造对应登录源，
//           signInWithPopup 拉起浏览器弹窗授权；失败统一弹错误消息。
// 2026-12-24：通知共享的站长欢迎动画模块「用户马上要发起一次登录」。
// 只有登录成站长（UID + 邮箱已验证）才会播放；普通账号/游客/刷新不会播放。
// 补充：providerName 严格等于 "google" 才选 GoogleAuthProvider，其他任意值都按 GitHub 分支处理；
// 无显式返回值（undefined）。副作用：armOwnerWelcome() 记标记、signInWithPopup 弹第三方授权窗口；
// 成功后在 then 里什么都不做，等 onAuthStateChanged 的 showLoginState 刷新界面；失败 catch 弹 alert。
function armOwnerWelcome(){
    // 本函数无参数、返回 undefined，只做一件事：如果共享模块已加载并且暴露了 arm 方法就调用它（无需等待）。
    // arm() 只记下“刚发起登录”的时间标记；真正是否播放由 js/owner-welcome.js 在它自己的 Auth 监听里核对：
    // 必须是真实站长（UID === OWNER_UID 且 emailVerified === true）且标记未消费、未过期才播一次。
    // 普通账号、匿名游客、刷新后直接恢复的已登录态不会触发；外层 try/catch 保证这个锦上添花模块绝不挡住登录。
    try { if(window.OwnerWelcome && window.OwnerWelcome.arm) window.OwnerWelcome.arm(); } catch(e) {}
}

function loginProvider(providerName){
    if(!auth){ alert("登录需先在 firebase-config.js 填入你的 Firebase 配置"); return; }
    let p = providerName === "google"
        ? new firebase.auth.GoogleAuthProvider()
        : new firebase.auth.GithubAuthProvider();
    // 必须在 signInWithPopup 发起前调用 arm：标记代表“本次是用户主动发起登录”，不是刷新时的自动恢复。
    armOwnerWelcome();
    firebase.auth().signInWithPopup(p)
    // 成功回调无显式参数、无返回值，故意留空：登录态统一交给 onAuthStateChanged 刷新，避免两个地方重复改 UI。
    // 失败回调参数 err 是 Firebase 错误；alert 只用于提示用户，弹窗被拦截/取消/配置错误都可能到这里。
    .then(function(){})
    .catch(function(err){ alert("登录失败：" + (err.message || err)); });
}

// 功能：邮箱「注册」或「登录」（登录门邮箱表单提交入口）
// 参数：
//   - email     —— 邮箱字符串
//   - pass      —— 密码字符串
//   - isSignup  —— true=注册；false=登录
// 返回：无（Promise 流程，全部通过弹窗提示结果）
// 关键逻辑：
//   - 注册：校验密码≥6位、两次密码一致 → createUserWithEmailAndPassword
//   - 注册成功：发验证邮件并登出（未验证前不能登录）→ 回登录门
//   - 登录：signInWithEmailAndPassword；若邮箱未验证则拦截登录、重发验证邮件并登出
//   - 错误统一按 Firebase 错误码（auth/xxx）给出友好中文提示
// 补充：无显式返回值（undefined）；异步结果通过 alert 与最终界面反馈。副作用含 alert、Firebase 创建/登录/发信/登出、
// 清本地缓存。邮箱只 trim；密码不 trim（前后空格也是密码的一部分）。空邮箱或空密码直接 alert 并返回。
// 注册时再读确认密码框 #lgPass2；不足 6 位提示“至少 6 位”（本地体验下限，实际强度由 Firebase 项目策略决定），
// 两次输入必须完全一致。用错误码而不是文案分支判断，因为 code 稳定、message 随语言/SDK 变；错误映射只改善提示，不是权限判断。
// 安全说明：u.emailVerified 的检查只在这个客户端流程里做拦截并尝试 signOut；从 signIn 成功到登出之间是异步的，
// 不能把这里当作服务端强制措施。真正的写权限必须靠 Firestore 规则/后端验证已验证邮箱与身份。
// ===================== 登录弹窗可见错误提示（2026-12-27 无障碍 P1-4） =====================
// 功能：把登录/注册表单的校验错误显示到弹窗内可见的 role=status 区域（#loginGateMsg），并把焦点移到对应输入框。
// 参数 msg：中文错误文案；focusId：可选的输入框 id（缺省聚焦错误区本身）。
// 返回：无。副作用：写 #loginGateMsg 的 textContent（不存在时动态创建并插到登录按钮上方）、取消 hidden、
//       给输入框设 aria-invalid + aria-describedby 指向错误区、聚焦。区域本身是空的 role=status（aria-live=polite），
//       读屏会播报新文案；同时它可见，认知/键盘用户不再只看到“按钮没反应”。
// 注意：不弹 alert（原生 alert 会打断且不可被读屏/视觉保留），只更新页面内元素。
function showLoginError(msg, focusId){
    const g = document.getElementById("loginGate");
    if(!g) return;
    let box = document.getElementById("loginGateMsg");
    if(!box){
        box = document.createElement("div");
        box.id = "loginGateMsg";
        box.className = "lg-error";
        box.setAttribute("role", "status");
        box.setAttribute("aria-live", "polite");
        box.setAttribute("aria-atomic", "true");
        box.hidden = true;
        const anchor = document.getElementById("emailMode") || document.getElementById("lgSubmit");
        if(anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor);
        else g.appendChild(box);
    }
    // 先清空再写：同一句错误连续提交两次也能被读屏重新播报。
    box.textContent = "";
    box.hidden = false;
    // 清掉上次的 aria-invalid / aria-describedby
    ["lgEmail", "lgPass", "lgPass2"].forEach(function(id){
        const el = document.getElementById(id);
        if(!el) return;
        el.removeAttribute("aria-invalid");
        el.removeAttribute("aria-describedby");
    });
    if(msg){
        const target = focusId ? document.getElementById(focusId) : null;
        if(target){
            target.setAttribute("aria-invalid", "true");
            target.setAttribute("aria-describedby", "loginGateMsg");
        }
        // 下一帧写文字，确保屏幕阅读器把“从空到有”的变化当作新播报；同时保留可见文本。
        setTimeout(function(){ if(box) box.textContent = msg; }, 30);
        if(target && typeof target.focus === "function") {
            try { target.focus(); } catch(e) {}
        } else {
            // 错误区不是可聚焦元素：给它 tabindex=-1 临时可聚焦？不——用 focus 落到正文字段更自然（邮箱框）。
            const em = document.getElementById("lgEmail");
            if(em && typeof em.focus === "function"){ try { em.focus(); } catch(e) {} }
        }
    }
}

// 功能：清空登录弹窗的错误提示与输入框错误态（每次打开弹窗、切换步骤时调用）。
function clearLoginError(){
    const box = document.getElementById("loginGateMsg");
    if(box){ box.textContent = ""; box.hidden = true; }
    ["lgEmail", "lgPass", "lgPass2"].forEach(function(id){
        const el = document.getElementById(id);
        if(!el) return;
        el.removeAttribute("aria-invalid");
        el.removeAttribute("aria-describedby");
    });
}

async function emailLogin(email, pass, isSignup){
    if(!auth){ showLoginError("登录服务暂时不可用，请稍后刷新页面再试", "lgEmail"); return; }
    email = String(email||"").trim();
    // 无障碍 P1-4：空提交/格式错误不再静默 return（或弹 alert），而是在弹窗内显示可见错误并聚焦第一个出错的输入框。
    // 邮箱格式用简单的本地校验（含 @ 和域名点）；真正的合法性仍由 Firebase 判定。
    if(!email){
        showLoginError("请先填写邮箱", "lgEmail");
        return;
    }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
        showLoginError("邮箱格式不正确，请检查后再试（例如 name@example.com）", "lgEmail");
        return;
    }
    if(isSignup){
        if(!pass){
            showLoginError("请填写密码", "lgPass");
            return;
        }
        // 注册：两遍输入确认（新网页软件通用样式）
        // 确认框 #lgPass2 不存在时按空字符串处理，随后“两次输入不一致”会拦截；修改登录门 HTML 时不能改这个 id。
        const pass2 = document.getElementById("lgPass2");
        const p2 = pass2 ? pass2.value : "";
        if(pass.length < 6){ showLoginError("密码太短啦：至少 6 位", "lgPass"); return; }
        if(pass !== p2){ showLoginError("两次输入的密码不一致，请重新确认", "lgPass2"); return; }
    }else{
        // 2026-12-31：邮箱登录先问后台该邮箱账号的登录方式（只按 UID 判定是否站长，且站长需已注册通行密钥）。
        // 普通账号：后台返回 mode=password，继续原来的 Firebase 邮箱+密码流程，不触发 WebAuthn。
        // 站长账号：后台返回 mode=passkey，隐藏密码框，只走系统验证 + Custom Token；绝不把密码交给 Firebase。
        if(gateEmailBusy) return;
        gateEmailProbeSeq++;
        if(gateEmailProbeTimer){ clearTimeout(gateEmailProbeTimer); gateEmailProbeTimer = null; }
        if(!window.MMPasskey || typeof window.MMPasskey.getLoginOptions !== "function"){
            showLoginError("登录服务暂时不可用，请刷新页面后再试。", "lgEmail");
            return;
        }
        const submitBtn = document.getElementById("lgSubmit");
        gateEmailBusy = true;
        if(submitBtn) submitBtn.disabled = true;
        try {
            const login = await window.MMPasskey.getLoginOptions(email);
            if(login && login.mode === "passkey"){
                setGateEmailMode("passkey");
                clearLoginError();
                const passEl = document.getElementById("lgPass");
                if(passEl) passEl.value = "";
                armOwnerWelcome();
                showLoginError("请完成系统验证（指纹/面容或设备 PIN）…", null);
                await window.MMPasskey.completeLogin(login);
                return;
            }
            setGateEmailMode("password");
        } catch (e) {
            showLoginError(window.MMPasskey.errorMessage ? window.MMPasskey.errorMessage(e) : "登录失败，请稍后再试。", "lgEmail");
            return;
        } finally {
            gateEmailBusy = false;
            if(submitBtn) submitBtn.disabled = false;
        }
        if(!pass){
            showLoginError("请填写密码", "lgPass");
            return;
        }
    }
    // 校验通过：清掉上一次的错误提示，再继续登录流程。
    clearLoginError();
    // 只有基本表单校验通过才 arm；普通账号或最终失败时，owner-welcome 自己核对 UID/验证状态/时效，不会误播。
    armOwnerWelcome();
    // f 是 Firebase 创建账号或邮箱登录的 Promise；两条路都异步，先挂回调，不阻塞页面。
    const f = isSignup
        ? firebase.auth().createUserWithEmailAndPassword(email, pass)
        : firebase.auth().signInWithEmailAndPassword(email, pass);
    // f 的成功回调：参数 cred 是 UserCredential；cred.user 才是 Firebase User 对象，无返回值。
    // 注册支路发信并登出后 return，不走登录检查；登录支路只有 u.emailVerified 为真才直接 return，让 onAuthStateChanged 接管。
    // 每条内部支路自带 catch 并弹提示，所以外层 catch 主要接的是 f 本身失败（创建账号/登录失败）。
    f.then(function(cred){
        const u = cred.user;
        if(isSignup){
            // 注册成功：必须先到邮箱点「确认」链接，验证通过才算真正可用（否则用不了）。
            // 顺序固定为：尝试发验证邮件（SDK 没有该方法就跳过）→ 无论发信成功与否都 auth.signOut() → 回登录门提示。
            // 发信失败不能跳过 signOut，否则未验证账号仍保留登录态；这里先记下 sendErr，再在登出后的 then 里准确提示。
            var sendErr = null;
            return (u.sendEmailVerification ? u.sendEmailVerification() : Promise.resolve())
                .catch(function(err){ sendErr = err; })
                .then(function(){ return auth.signOut(); })
                .then(function(){
                    clearAuthCache();
                    if(sendErr){
                        showLoginError("注册成功，但验证邮件发送失败（" + (sendErr.message||sendErr) + "）。已退出登录；请稍后重新登录再试，邮箱验证前暂时登不进。");
                    } else {
                        showLoginError("注册成功！已往 " + email + " 发送验证邮件，请去邮箱点「确认」链接，验证通过后再回来登录。");
                    }
                })
                .catch(function(err){
                    // 只有 auth.signOut() 等登出链步骤失败才会到这里；此时不能谎称已退出，提示用户刷新/手动退出。
                    clearAuthCache();
                    showLoginError("注册成功，但退出登录状态失败（" + (err.message||err) + "）。请刷新页面并手动退出后再登录；邮箱验证前暂时登不进。");
                });
        }
        if(u.emailVerified){
            // 邮箱已验证，正常登录（onAuthStateChanged 会接管后续）
            return;
        }
        // 邮箱还没验证：拦截登录，重发验证邮件并登出，回到登录门。
        // 发信失败也要先 signOut，避免未验证账号继续挂在登录态；用 sendErr 区分“发信失败”与“登出失败”。
        var verifySendErr = null;
        return (u.sendEmailVerification ? u.sendEmailVerification() : Promise.resolve())
            .catch(function(err){ verifySendErr = err; })
            .then(function(){ return auth.signOut(); })
            .then(function(){
                clearAuthCache();
                if(verifySendErr){
                    showLoginError("该邮箱还没验证，暂时不能登录。重新发送验证邮件失败（" + (verifySendErr.message||verifySendErr) + "）。已退出登录；请稍后再试。");
                } else {
                    showLoginError("该邮箱还没验证，暂时不能登录。已重新发送验证邮件，请到邮箱点「确认」链接后再来登录。");
                }
            })
            .catch(function(err){
                clearAuthCache();
                showLoginError("邮箱还没验证，暂时不能登录；退出登录状态失败（" + (err.message||err) + "）。请刷新页面后重试。");
            });
    })
    .catch(function(err){
        // 外层错误回调：err 是 Firebase 错误对象（err.code 为稳定的 auth/xxx 错误码）；无返回值，只 alert。
// 注册：邮箱已用 / 密码太弱 / 其它兜底；登录：凭据错误码（wrong-password/invalid-credential/invalid-login-credentials
// 统一提示邮箱或密码不正确、或该邮箱没设密码）、账号未注册、尝试太频繁、邮箱格式错等。
        // 注意提示里把 invalid-credential / invalid-login-credentials 与 wrong-password 合并，是为了兼容新版 SDK 不再泄露具体原因。
        if(isSignup){
            if(err.code === "auth/email-already-in-use") showLoginError("该邮箱已注册，请直接登录");
            else if(err.code === "auth/weak-password") showLoginError("密码太弱：至少 6 位", "lgPass");
            else showLoginError("邮箱注册失败：" + (err.message || err));
        }else{
            if(err.code === "auth/wrong-password" || err.code === "auth/invalid-credential" || err.code === "auth/invalid-login-credentials") showLoginError("邮箱或密码不正确，或该邮箱还没设密码（若是谷歌/GitHub 账号，请用对应方式登录）", "lgPass");
            else if(err.code === "auth/user-not-found") showLoginError("该邮箱还没注册，请先注册", "lgEmail");
            else if(err.code === "auth/too-many-requests") showLoginError("尝试次数太多，请稍后再试");
            else if(err.code === "auth/invalid-email") showLoginError("邮箱格式不正确", "lgEmail");
            else showLoginError("邮箱登录失败：" + (err.message || err));
        }
    });
}

// 忘记密码（普通账号）：先问后台检查，站长禁止重置；仅 Google/GitHub 专属账号提示用原方式；
// 其余按 Firebase sendPasswordResetEmail 发送，并统一显示“如果该邮箱存在，已发送重置邮件”以减少账号枚举。
// 60 秒冷却只存在内存；不记录邮箱/令牌到控制台或存储。
async function forgotPassword(){
    clearLoginError();
    const emailEl = document.getElementById("lgEmail");
    const btn = document.getElementById("forgotPassBtn");
    const email = emailEl ? String(emailEl.value || "").trim() : "";
    if(!email){ showLoginError("请先填写邮箱，再点忘记密码", "lgEmail"); return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ showLoginError("邮箱格式不正确，请检查后再试（例如 name@example.com）", "lgEmail"); return; }
    if(Date.now() < resetCooldownUntil) return;
    if(!window.MMPasskey || typeof window.MMPasskey.checkPasswordReset !== "function"){
        showLoginError("暂时无法确认邮箱状态，请刷新页面后再试。", "lgEmail");
        return;
    }
    if(!auth){ showLoginError("登录服务暂时不可用，请稍后刷新页面再试", "lgEmail"); return; }
    if(btn) btn.disabled = true;
    try {
        const check = await window.MMPasskey.checkPasswordReset(email);
        if(check && check.ok === true && check.eligible === false){
            if(check.reason === "owner"){
                showLoginError("站长账号使用通行密钥登录，不支持邮箱密码重置。请用邮箱入口的通行密钥登录；忘记通行密钥时可用已绑定的 Google/GitHub 登录。", "lgEmail");
            }else{
                showLoginError("该邮箱使用 Google/GitHub 登录，请用原来的登录方式登录，无需重置密码。", "lgEmail");
            }
            return;
        }
        if(!check || check.ok !== true){
            showLoginError("暂时无法确认邮箱状态，请稍后再试。", "lgEmail");
            return;
        }
        startResetCooldown(60);
        try {
            await auth.sendPasswordResetEmail(email);
            showLoginError("如果该邮箱存在，已发送重置邮件，请查收（也看看垃圾箱）。重置后请按邮件链接设置新密码，再回来登录。");
        } catch (e) {
            if(e && e.code === "auth/too-many-requests"){
                showLoginError("发送太频繁，请稍后再试。");
            }else if(e && e.code === "auth/invalid-email"){
                showLoginError("邮箱格式不正确，请检查后再试。", "lgEmail");
            }else if(e && e.code === "auth/user-not-found"){
                showLoginError("如果该邮箱存在，已发送重置邮件，请查收（也看看垃圾箱）。");
            }else{
                showLoginError("暂时无法发送重置邮件，请稍后再试。");
            }
        }
    } catch (e) {
        showLoginError(window.MMPasskey.errorMessage ? window.MMPasskey.errorMessage(e) : "暂时无法确认邮箱状态，请稍后再试。", "lgEmail");
    } finally {
        updateForgotButton();
    }
}

// 邮箱验证拦截/强制登出时清本地登录缓存并回登录门（配合 onAuthStateChanged）
// 参数：无；返回：undefined。只移除 localStorage 的 authUser 与 guestMode、隐藏账号菜单并重新显示登录门；
// 它不调用 Firebase signOut（登出由调用方先发起或已由验证流程完成），也不清玩家昵称、主题等无关缓存。
// try/catch 包住整个流程，存储被禁用或节点缺失时不会把异常抛给异步链；代价是失败时静默，界面可能停在旧状态。
function clearAuthCache(){
    try{
        localStorage.removeItem("authUser");
        localStorage.removeItem("guestMode");
        hideAccountMenu();
        showLoginGate();
    }catch(e){}
}

// ===================== 登录状态 =====================

// 灰色默认头像（未登录/无头像时显示，通用软件风格：灰底+白色人形剪影）
// 这里是内联 SVG 经过 encodeURIComponent 转成 data URL 的字符串：浏览器直接按图片地址渲染，不用额外发请求。
// encodeURIComponent 把 #、<、> 等保留字符编码进 URL；灰底白色人形的配色是通用默认头像风格，
// 并不代表真实用户照片。密码、邮箱验证等逻辑与这个装饰常量无关。
const DEFAULT_AVATAR = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' +
    '<circle cx="64" cy="64" r="64" fill="#c9c9c9"/>' +
    '<circle cx="64" cy="48" r="22" fill="#FBF9FE"/>' +
    '<path d="M64 76c-22 0-40 14-40 31v21h80v-21c0-17-18-31-40-31z" fill="#FBF9FE"/>' +
    '</svg>');

// 联系方式 = 留言箱方案（2026-08-30 站长决定：邮箱不再展示/不再存放于前端，规避风险）
// 前端源码彻底无邮箱（明文/密文/密钥全部下线）；留言见 contact.js（Firestore 直连，国内不可达=天然筛选）
// 历史背景补充：旧版的“持有者邮箱”展示功能已经下线，下面 updateContactEmail 保留原函数名与参数签名，
// 只是为了防止旧调用方报错；不要再依据旧注释恢复 Base64/倒序邮箱解码，也不要把真实邮箱写回仓库。

// 功能：更新「持有者邮箱」显示区域
// 参数：user —— 当前登录用户对象（含 email），null 表示未登录/游客
// 返回：无
// 关键逻辑：把邮箱编码（Base64+倒序）解码成明文，仅在「毛毛」账号登录时展示，
//           其他情况显示「🔒 请登录后查看」并加锁定样式（保护隐私）。
// 补充：上面“关键逻辑”是旧实现说明，现已不适用。当前参数 user 被忽略（可传 Firebase User 或 null），
// 返回 undefined；若页面没有 #contactEmail 直接 return，有则只移除 contact-locked 这个样式类。
// 它不写邮箱文字、不读存储、不发请求；整体 try/catch 静默，不显示任何邮箱，也不构成隐私权限控制。
function updateContactEmail(user){
    // 邮箱已下线（2026-08-30）：联系方式改为「💬 联系我」留言箱（content contact.js），
    // 此函数仅负责给按钮容器一个登录状态文案（不再含任何邮箱信息）。
    try{
        const el = document.getElementById("contactEmail");
        if(!el) return;
        el.classList.remove("contact-locked");
    }catch(e){}
}


// 「开发者 ▾」折叠子菜单：点一下展开/收起「用户管理 / 站长留言箱」（仅站长可见）
// 参数 e：可选的点击事件对象；返回 undefined。副作用：切换 #devSubMenu 的 display、#accDevCaret 的文字（▾/▴）。

// 头像选择：Google 优先 → GitHub 其次 → 邮箱(无头像) → 灰色默认
// 参数 user：Firebase User（或带 providerData/photoURL 的对象），可空；返回 string（可用头像 URL，绝不返回空值）。
// 两个 .find 的匿名回调参数 p 是 providerData 的一条登录方式，返回 boolean：只看 providerId 是否完全相等，
// 并配合外面的 && p.photoURL 确认有头像。顺序是 Google → GitHub → user.photoURL → DEFAULT_AVATAR。
// 纯计算无副作用、不发请求；try/catch 防异常字段直接把整个读取过程兜回默认头像。返回的 URL 不保证仍可访问。
function pickAvatar(user){
    try{
        if(!user) return DEFAULT_AVATAR;
        // 1) Google
        const google = (user.providerData || []).find(function(p){ return p.providerId === "google.com"; });
        if(google && google.photoURL) return google.photoURL;
        // 2) GitHub
        const github = (user.providerData || []).find(function(p){ return p.providerId === "github.com"; });
        if(github && github.photoURL) return github.photoURL;
        // 3) 当前 photoURL（邮箱绑定等）
        if(user.photoURL) return user.photoURL;
    }catch(e){}
    return DEFAULT_AVATAR;
}

// 功能：进入真实登录态时刷新整个界面（账号按钮 + 联系方式 + 缓存）
// 参数：
//   - user     —— Firebase 用户对象
//   - loggedIn —— 是否已登录的标记
// 返回：无
// 关键逻辑：取昵称与头像（pickAvatar），把登录信息写入 localStorage(authUser) 供下次恢复，
//           移除游客标记，渲染账号按钮并恢复联系方式；最后强制隐藏登录门。
// 补充：显式无返回值；只有 loggedIn 为真且 user 为真才处理并更新 UI，否则直接执行最后的 hideLoginGate()。
// isGuest 取 user.isAnonymous（Firebase 匿名账号，即 gateGuest 走真实匿名登录后产生的用户）：匿名者昵称固定“游客”，
// authUser 缓存里 email 留空并保留 guestMode 标记；普通账号则移除 guestMode。loggedIn 是调用方给的布尔，不在此校验。
// 副作用：写/删 localStorage.authUser、guestMode（无 try/catch），改按钮/联系方式 DOM，隐藏登录门。
// 仅做展示映射：不检查 emailVerified、不保存密码或 ID Token；authUser 只有 name/email/photo，可被用户手改，不能当登录凭据。
function showLoginState(user, loggedIn){
    // 待执行的登录后操作（如留言提示里点「去登录」）：在 hideLoginGate 后取走并异步触发，避免丢失。
    const afterLogin = pendingLoginAction;
    pendingLoginAction = null;
    if(loggedIn && user){
        // isAnonymous 为真表示这是 Firebase 的匿名会话（游客），不是普通注册账号；它仍会在 onAuthStateChanged 里以 user 身份到来。
        const isGuest = !!(user.isAnonymous);          // 匿名账号 = 游客
        const name = isGuest ? "游客" : (user.displayName || user.email);
        const photo = pickAvatar(user);
        localStorage.setItem("authUser", JSON.stringify({name: name, email: isGuest ? "" : user.email, photo: photo}));
        if(isGuest){ localStorage.setItem("guestMode", "1"); } else { localStorage.removeItem("guestMode"); }
        showUserBox(name, photo, user);
        updateContactEmail(user);
    }
    hideLoginGate();
    if(typeof afterLogin === "function"){
        setTimeout(function(){ try { afterLogin(); } catch(e) {} }, 0);
    }
}

// ===================== 账号按钮 + 菜单 =====================

// 功能：渲染账号按钮（昵称 + 头像 + 金色昵称/管理员标记）
// 参数：
//   - name  —— 显示昵称（游客/已登录）
//   - photo —— 头像 URL（可空）
//   - user  —— Firebase 用户对象（可空，游客时 null）
// 返回：无
// 关键逻辑：通过正则判断是否「毛毛」账号（名字/邮箱匹配），命中则加金色昵称、
//           显示角色徽标与管理员入口；否则去掉这些特权，头像回退默认灰头像。
// 补充：无返回值；页面没有 #accountBtn 时直接 return。旧注释里的“邮箱匹配/命中即给角色徽标和管理入口”已是历史说明：
// 现在两个正则只检查传入的显示名 name（不检查邮箱、不检查 UID），命中仅加金色昵称的视觉类 gold-name，是装饰不是权限。
// 站长入口 #accOwnerSection 只由第三参 user 决定：必须是真实 Firebase User、uid === OWNER_UID 且 emailVerified === true。
// 本地缓存恢复时第三参固定传 null，所以缓存里的名字/头像再像站长也不会露出这个入口；当然改 DOM 仍能骗过界面，授权靠服务端规则。
// 副作用：改按钮 display/aria-label、#accName 的 textContent 与 class、#accOwnerSection 的 display、
// #accPhoto 的 src 与 avatar-default；函数自身不调用网络接口、不写存储（若设置新的头像 URL，由浏览器自行加载图片）。
function showUserBox(name, photo, user){
    const btn = document.getElementById("accountBtn");
    if(!btn) return;
    // 真实账号 / 游客状态覆盖公开浏览入口状态；去掉「登录」入口的临时类与 title。
    browseOnly = false;
    btn.classList.remove("mm-login-entry");
    btn.removeAttribute("title");
    btn.style.display = "inline-flex";
    btn.setAttribute("aria-label", "账号菜单：" + (name || "游客"));
    const n = document.getElementById("accName");
    if(n){
        n.textContent = name;
        // 金色用户名仅作视觉装饰：只按显示名称判断；真正的站长工具入口按 UID + 邮箱验证判断
        const isMaoMao = /毛毛/i.test(String(name || ""))
            || /maomao1ovo1/i.test(String(name || ""));
        // 两个 /…/i 正则都只对显示名做不区分大小写的包含测试；只是金色姓名装饰。别把它改成站长入口判断或权限条件。
        if(isMaoMao){
            n.classList.add("gold-name");
        }else{
            n.classList.remove("gold-name");
        }
    }
// 站长中心入口：统一调用 site-config.js 的 MMOwner.isOwner（真实 User、UID 相等且 emailVerified === true）。
// 缺省兜底保持同款严格比较；缓存展示调用 showUserBox 时第三参传 null，因此缓存里改昵称/头像也永远不会露出站长入口。
const isOwnerNow = !!(window.MMOwner && window.MMOwner.isOwner ? window.MMOwner.isOwner(user) : (user && user.uid === OWNER_UID && user.emailVerified === true));
    const ownerSec = document.getElementById("accOwnerSection");
    if(ownerSec) ownerSec.style.display = isOwnerNow ? "block" : "none";
    const img = document.getElementById("accPhoto");
    if(img){
        img.classList.remove("avatar-default");
        // photo 为空/falsy 时用内联默认灰头像并加 avatar-default，避免空 src 让浏览器重复请求当前页或留下裂图。
        if(photo){
            img.src = photo;
        }else{
            img.src = DEFAULT_AVATAR;
            img.classList.add("avatar-default");
        }
    }
}

// 功能：打开/关闭账号下拉菜单
// 参数：event —— 触发点击事件（阻止冒泡，避免被“点击菜单外关闭”逻辑误关）
// 返回：无
// 关键逻辑：切 menu 的 display；打开时给账号按钮加“卡片收起”样式，
//           并调用 updateAccountMenu 刷新菜单内容；关闭时恢复正常。
// 补充：event 可省略；无返回值。stopPropagation 在开头，防这次点击冒泡到 document 的“点菜单外关闭”监听而立刻关掉刚打开的菜单。
// 副作用：改 #accountMenu 的 display、#accountBtn 的 aria-expanded 与 card-hide 类；只有打开时才刷新内容。
// 刷新时把 auth && auth.currentUser 传给 updateAccountMenu：auth 未初始化或没有当前用户就是空值，会渲染游客/未登录空态。
function toggleAccountMenu(event){
    if(event) event.stopPropagation();
    // 2026-12-26：公开浏览状态下右上角胶囊只是一个「登录」入口 —— 点击直接打开登录方式选择，
    // 而不是先弹出写着“游客/未登录”的账号菜单再让访客多点一次。已登录/游客仍走原有菜单。
    if(browseOnly){ openLoginDialog("choose"); return; }
    const m = document.getElementById("accountMenu");
    if(!m) return;
    // 当前 display 不是 "block" 就视为关闭，本次点击打开；已经是 block 则关闭。display 受内联样式控制，不能用 hidden 属性替代。
    const show = m.style.display !== "block";
    m.style.display = show ? "block" : "none";
    const ab = document.getElementById("accountBtn");
    if(ab) ab.setAttribute("aria-expanded", show ? "true" : "false");
    // 菜单打开时收起账号卡片（从大变小+淡出），关闭时恢复（从小变大+淡入）
    const btn = document.getElementById("accountBtn");
    if(btn) btn.classList.toggle("card-hide", show);
    // 只有打开时刷新内容；关闭时保持原 DOM 不动，下次打开会再调用 updateAccountMenu。
    if(show) updateAccountMenu(auth && auth.currentUser);
}

// 功能：关闭账号菜单，并还原界面状态
// 参数：无
// 返回：无
// 关键逻辑：隐藏 menu、去掉账号按钮“收起”样式、收起展开的“改密码/绑定邮箱”表单，
//           避免下次打开时残留。
// 补充：无参数、无返回值；只改 DOM，不调用 Firebase signOut、不删除本地登录缓存，也不清空这两个表单里的输入值。
function hideAccountMenu(){
    const m = document.getElementById("accountMenu");
    if(m) m.style.display = "none";
    const ab = document.getElementById("accountBtn");
    if(ab) ab.setAttribute("aria-expanded", "false");
    // 关闭菜单时恢复账号卡片显示（从小变大+淡入）
    const btn = document.getElementById("accountBtn");
    if(btn) btn.classList.remove("card-hide");
    // 收起展开的表单（更改密码/绑定邮箱），避免下次打开残留
    // forEach 匿名回调：参数 id 是表单容器的 id（changePassBox 或 bindEmailBox），无返回值；存在就把 display 设为 none。
    ["changePassBox","bindEmailBox"].forEach(function(id){
        const box = document.getElementById(id);
        if(box) box.style.display = "none";
    });
}

// 功能：刷新账号菜单内容（昵称/邮箱/绑定列表/特权按钮）
// 参数：user —— 当前登录用户对象；null=游客/未登录
// 返回：无
// 关键逻辑：
//   - 每次打开都先收起展开的表单，防残留
//   - 未登录：显示“游客 / 未登录” + 登录/切换按钮
//   - 已登录：按 providerData 判断已绑定哪些登录方式（google/github/password），
//     没绑定的给「绑定」按钮，已绑定的给「解绑」按钮；
//     密码方式存在时才显示「修改密码」入口。
// 补充：无返回值；副作用是重写 #menuName/#menuEmail/#menuPhoto/#bindList 等 DOM，不发网络请求、不写存储。
// 参数 user 为空（null/undefined）或 isAnonymous === true（Firebase 匿名游客）时都只显示“游客/未登录”的空态；
// 否则才走“已登录”资料分支。匿名游客不显示账号绑定/改密入口（避免把游客误当成可绑定账号）。
// 安全：站长区同样只由 uid + emailVerified 控制显隐；绑定/改密按钮只是入口，实际动作仍由 Firebase 校验。
function updateAccountMenu(user){
    const menu = document.getElementById("accountMenu");
    if(!menu) return;
    // 每次刷新菜单（含重新打开）都先收起展开的表单，防止残留
    // forEach 匿名回调：参数 id 是表单容器 id，无返回值；把存在的容器 display 设为 none，但保留其中未提交的输入值。
    ["changePassBox","bindEmailBox"].forEach(function(id){
        const box = document.getElementById(id);
        if(box) box.style.display = "none";
    });
    const nameEl = document.getElementById("menuName");
    const emEl = document.getElementById("menuEmail");
    const photoEl = document.getElementById("menuPhoto");
    const list = document.getElementById("bindList");
    const ownerSec = document.getElementById("accOwnerSection");
// 与 showUserBox 相同的统一站长区判断（MMOwner.isOwner）：只认真实 User 的 UID 与 emailVerified === true；这里只管显示，不是授权。
const ownerNow = isOwnerUser(user);
if(ownerSec) ownerSec.style.display = ownerNow ? "block" : "none";
    var bottomButtons = document.querySelector("#accountMenu .acc-btns");
    // .acc-btns 是菜单底部“切换账号/退出登录”按钮的容器；它的父区块只在传入的 user 为 truthy 时显示。
    // user 为空时底部按钮隐藏，只由下面 bindList 的空态内容提供“登录 / 切换账号”。
    if(bottomButtons && bottomButtons.parentElement) bottomButtons.parentElement.style.display = user ? "block" : "none";
    if(!user || user.isAnonymous){
        // 空态：未登录或 Firebase 匿名游客都显示“游客/未登录”和固定的登录引导，innerHTML 是硬编码常量（不含用户输入），点击走全局 switchAccount()。
        if(nameEl) nameEl.textContent = "游客";
        if(emEl) emEl.textContent = "未登录";
        if(list) list.innerHTML =
            '<div class="acc-row"><button class="acc-small" onclick="switchAccount()">登录 / 切换账号</button></div>' +
            '<div class="acc-note">游客模式不关联任何登录方式</div>';
        return;
    }
    // 有用户时先填文字与头像：显示名优先 displayName，再邮箱，最后“用户”；邮箱下面还会被 providerData 汇总覆盖。
    if(nameEl) nameEl.textContent = user.displayName || user.email || "用户";
    if(emEl) emEl.textContent = user.email || "";
    if(photoEl){
        const p = pickAvatar(user);
        photoEl.classList.remove("avatar-default");
        // pickAvatar 理论上总返回 URL（最差是内联灰头像）；这里的 else 是双保险，防其实现将来变化后留空 src。
        if(p){
            photoEl.src = p;
        }else{
            photoEl.src = DEFAULT_AVATAR;
            photoEl.classList.add("avatar-default");
        }
    }

    const linked = {};
    // forEach 匿名回调：参数 p 是 providerData 中一条登录方式，无返回值；把它的 providerId 记进 linked 集合，便于 O(1) 查询。
    (user.providerData || []).forEach(function(p){ linked[p.providerId] = true; });
    // 当前账号绑定的邮箱(展示)
    if(emEl){
        // filter 匿名回调：参数 p 是登录方式，返回它是否有 email；map 匿名回调：参数 p，返回其 email 字符串。
        // 多个登录方式各带邮箱时用 " · " 连成一串展示；一个都没有就退回 user.email（纯 OAuth 账号可能为空），用 textContent 写入防注入。
        const emails = (user.providerData||[])
            .filter(function(p){ return p.email; })
            .map(function(p){ return p.email; });
        emEl.textContent = (emails.length ? emails.join(" · ") : (user.email || ""));
    }

    let html = "";
    // 以下按登录方式的 providerId 拼固定 HTML 模板：已绑定显示徽章和“解绑”，未绑定显示“绑定”。
    // Google/GitHub 的 providerId 分别是 "google.com"/"github.com"；邮箱密码方式在 Firebase 固定叫 "password"。
    // 已绑邮箱密码才把“更改密码”按钮显示为 inline-block，否则隐藏（纯第三方账号没有旧密码可改）。
    // 拼好的 html 只含硬编码函数名、固定 providerId 与按钮文案；用户资料（姓名/邮箱/头像）都走 textContent 或 src，不拼进这里。
    if(linked["google.com"]){
        html += '<div class="acc-row"><span class="acc-badge">Google ✓</span><button class="acc-small danger" onclick="unlinkProvider(\'google.com\')">解绑</button></div>';
    }else{
        html += '<div class="acc-row"><button class="acc-small" onclick="bindProvider(\'google\')">绑定 Google</button></div>';
    }
    if(linked["github.com"]){
        html += '<div class="acc-row"><span class="acc-badge">GitHub ✓</span><button class="acc-small danger" onclick="unlinkProvider(\'github.com\')">解绑</button></div>';
    }else{
        html += '<div class="acc-row"><button class="acc-small" onclick="bindProvider(\'github\')">绑定 GitHub</button></div>';
    }
    if(linked["password"]){
        // 2026-12-31：站长不能再从账号菜单解绑/修改邮箱密码；统一到站长中心「安全设置」按条件移除 provider。
        if(ownerNow){
            html += '<div class="acc-row"><span class="acc-badge">邮箱 ✓</span><a class="acc-small acc-link" href="/owner/?tab=security">密码登录由安全设置管理</a></div>';
        }else{
            html += '<div class="acc-row"><span class="acc-badge">邮箱 ✓</span><button class="acc-small danger" onclick="unlinkProvider(\'password\')">解绑</button></div>';
        }
        const cpBtn = document.getElementById("changePassBtn");
        if(cpBtn) cpBtn.style.display = ownerNow ? "none" : "inline-block";
    }else{
        // 站长即使已没有密码 provider，也不显示“绑定邮箱”，避免在账号菜单绕过安全设置重新创建邮箱密码登录。
        if(ownerNow){
            html += '<div class="acc-row"><a class="acc-small acc-link" href="/owner/?tab=security">通行密钥与邮箱密码设置</a></div>';
        }else{
            html += '<div class="acc-row"><button class="acc-small" onclick="showBindEmail()">绑定邮箱</button></div>';
        }
        const cpBtn = document.getElementById("changePassBtn");
        if(cpBtn) cpBtn.style.display = "none";
    }
    if(list) list.innerHTML = html;
}

// ===================== 解绑(取消绑定)登录方式 =====================

// 功能：解绑(取消绑定)某个登录方式
// 参数：providerId —— 如 "google.com" / "github.com" / "password"
// 返回：无
// 关键逻辑：先 confirm 二次确认；auth.currentUser.unlink 解绑；
//           auth/requires-recent-login 错误提示“需近期重新登录”（Firebase 安全限制）。
// 补充：参数 providerId 是 Firebase 的登录方式 id 字符串，菜单只传固定值 "google.com"/"github.com"/"password"；
// 返回 undefined。auth 未初始化或没有当前用户时 alert 并早退。label 三元只用于提示文案，未知值也会显示“邮箱”。
// 先 confirm 二次确认，用户取消就 return；随后 currentUser.unlink(providerId) 发远端请求，成功与否由 Firebase 判定。
// 失败若不是 requires-recent-login 就在兜底里显示 err.message；这里不检查“最后一个登录方式”，也没有本地自动登出/清缓存。
let unlinkBusy = false;
async function unlinkProvider(providerId){
    if (unlinkBusy) return;
    if(!auth || !auth.currentUser){ alert("请先登录"); return; }
    // 2026-12-31：站长密码 provider 只能在安全设置完成通行密钥验证并按条件移除；账号菜单不允许直接解绑。
    if(providerId === "password" && isOwnerUser(auth.currentUser)){
        if(window.MMDialog && typeof window.MMDialog.alert === "function"){
            await window.MMDialog.alert("站长账号的邮箱密码登录请在站长中心「安全设置」中管理：先注册至少两个通行密钥，或保留 Google/GitHub 备用，再通过系统验证移除。", { title: "站长安全设置" });
        }
        return;
    }
    const label = providerId === "google.com" ? "Google" : providerId === "github.com" ? "GitHub" : "邮箱";
    const uid = auth.currentUser.uid;
    unlinkBusy = true;
    try {
        // 站内危险红确认：取消返回 false，不发 unlink 请求；确认期间防连点。
        if(!(await window.MMDialog.confirm("确定解除绑定的 " + label + " 吗?", { tone: "danger" }))) { unlinkBusy = false; return; }
        // 弹窗期间账号可能已变化：确认后再核对仍是同一登录用户。
        if(!auth || !auth.currentUser || auth.currentUser.uid !== uid) { unlinkBusy = false; return; }
        auth.currentUser.unlink(providerId)
        .then(function(){
            // unlink 的成功回调：无参数、无返回值；先重绘账号菜单再弹成功提示，保证提示出现前状态已稳定。
            updateAccountMenu(auth.currentUser);
            alert("已解绑 " + label);
        })
        .catch(function(err){
            // unlink 的失败回调：参数 err 是 Firebase 错误对象（含 code）；无返回值，只 alert。
            // auth/requires-recent-login 表示敏感操作要求近期重新认证（防止被盗会话直接解绑），提示退出重登再试；
            // 其它错误（例如该登录方式本来未绑定等）原样显示 err.message 或 err。
            if(err.code === "auth/requires-recent-login"){
                alert("安全起见：请先退出登录，重新登录一次，再解绑（解绑需要近期登录）");
            }else{
                alert("解绑失败：" + (err.message || err));
            }
        })
        .finally(function(){ unlinkBusy = false; });
    } catch (e) {
        unlinkBusy = false;
        throw e;
    }
}


// ===================== 绑定其他登录方式(账号关联) =====================

// 功能：绑定一个新的第三方登录方式到当前账号（账号关联）
// 参数：providerName —— "google" 或 "github"
// 返回：无
// 关键逻辑：linkWithPopup 弹出授权；auth/credential-already-in-use 提示该方式已被占用。
// 补充：仅严格等于 "google" 时构造 GoogleAuthProvider，其它值都按 GitHub 分支；无显式返回值。
// 未初始化或未登录先 alert 再返回。linkWithPopup 是把新第三方凭据关联到当前账号，不会把当前用户切换成另一个账号。
// 成功回调无参数、无返回值：alert 原样拼入参 providerName 并刷新菜单；这里不额外清缓存，auth.onAuthStateChanged 可能随用户资料更新触发。
// 失败回调参数 err 为 Firebase 错误：auth/credential-already-in-use 说明该第三方账号已属于其他用户（不能强行合并），其余显示原始信息。
function bindProvider(providerName){
    if(!auth || !auth.currentUser){ alert("请先登录"); return; }
    let p = providerName === "google"
        ? new firebase.auth.GoogleAuthProvider()
        : new firebase.auth.GithubAuthProvider();
    auth.currentUser.linkWithPopup(p)
    .then(function(){ updateAccountMenu(auth.currentUser); alert("已绑定 " + providerName); })
    .catch(function(err){
        if(err.code === "auth/credential-already-in-use") alert("该登录方式已绑定到其他账号");
        else alert("绑定失败：" + (err.message || err));
    });
}

// 功能：显示「绑定邮箱」表单
// 参数：无；返回 undefined；只把 #bindEmailBox 的 display 设为 block。不校验是否已登录、不清空/提交表单，真正提交由 linkEmail() 负责。
function showBindEmail(){
    // 2026-12-31：站长不能再通过绑定邮箱创建密码 provider（防止绕过安全设置/旧密码后门）。
    if(auth && auth.currentUser && isOwnerUser(auth.currentUser)){
        if(window.MMDialog && typeof window.MMDialog.alert === "function") window.MMDialog.alert("站长账号不再绑定邮箱密码登录方式；请使用通行密钥或 Google/GitHub，并在站长中心「安全设置」管理通行密钥。", { title: "站长安全设置" });
        return;
    }
    const box = document.getElementById("bindEmailBox");
    if(box) box.style.display = "block";
}

// ===================== 更改密码（邮箱密码账号） =====================

// 功能：显示「修改密码」表单
// 参数：无；返回 undefined；只把 #changePassBox 的 display 设为 block。不检查当前登录方式/清空旧输入，校验在 changePassword() 里。
function showChangePassword(){
    // 2026-12-31：站长不再通过旧密码修改登录凭据；统一使用通行密钥。
    if(auth && auth.currentUser && isOwnerUser(auth.currentUser)){
        if(window.MMDialog && typeof window.MMDialog.alert === "function") window.MMDialog.alert("站长账号请使用通行密钥登录，不再支持邮箱密码修改；请到站长中心「安全设置」管理通行密钥。", { title: "站长安全设置" });
        return;
    }
    const box = document.getElementById("changePassBox");
    if(box) box.style.display = "block";
}

// 功能：修改邮箱密码（需旧密码验证）
// 参数：无（从页面表单读取旧/新密码两遍）
// 返回：无
// 关键逻辑：
//   - 校验旧密码/新密码非空、新密码≥6位、两遍一致、新旧不同
//   - 先 reauthenticateWithCredential 验证当前密码（防他人登录后改密）
//   - 再 updatePassword 更新；成功后清空表单并关闭弹窗
//   - 错误码分别给出“密码不对 / 太弱 / 需近期重新登录”等提示
// 补充：参数无，显式返回值无（undefined）；副作用：alert、Firebase 重认证/改密请求、清空密码框并收起表单。
// 从 #changeOldPass/#changeNewPass/#changeNewPass2 读取输入，找不到元素时按空字符串（随后非空校验会拦截）；密码都不 trim。
// 校验顺序：已登录有 auth.currentUser → 当前用户有 email（无 email 的账号会提示无法修改；纯 Google/GitHub 账号可能仍有 email，
// 不会在此处被拦，后续的邮箱密码重认证会由 Firebase 拒绝，正常入口也只在已绑定 password 时显示改密按钮）→ 旧/新密码非空 →
// 新密码至少 6 位 → 两遍一致 → 新旧不能相同。6 位只是本地体验下限，更强密码策略与服务端限制仍由 Firebase 执行。
// 安全：先 reauthenticateWithCredential 用旧密码重新证明本人（防别人拿到已登录会话后直接改密），成功才 updatePassword；
// Firebase 还可能以 requires-recent-login 要求重新登录。改密成功后本页不 signOut，其他设备会话是否失效由 Firebase 决定。
function changePassword(){
    if(!auth || !auth.currentUser){ alert("请先登录"); return; }
    if(isOwnerUser(auth.currentUser)){
        if(window.MMDialog && typeof window.MMDialog.alert === "function") window.MMDialog.alert("站长账号请使用通行密钥登录，不再支持邮箱密码修改；请到站长中心「安全设置」管理通行密钥。", { title: "站长安全设置" });
        return;
    }
    const oldPass = document.getElementById("changeOldPass") ? document.getElementById("changeOldPass").value : "";
    const newPass = document.getElementById("changeNewPass") ? document.getElementById("changeNewPass").value : "";
    const newPass2 = document.getElementById("changeNewPass2") ? document.getElementById("changeNewPass2").value : "";
    const email = auth.currentUser.email || "";
    if(!email){ alert("当前账号没有绑定邮箱密码，无法修改密码"); return; }
    if(!oldPass || !newPass){ alert("请填写当前密码和新密码"); return; }
    if(newPass.length < 6){ alert("新密码至少 6 位"); return; }
    if(newPass !== newPass2){ alert("两次输入的新密码不一致"); return; }
    if(newPass === oldPass){ alert("新密码不能和当前密码相同"); return; }
    // 先验证当前密码（防他人登录后改密），再更新
    const cred = firebase.auth.EmailAuthProvider.credential(email, oldPass);
    auth.currentUser.reauthenticateWithCredential(cred)
    .then(function(){
        // 旧密码重认证成功回调：无参数、无返回值用途；返回 updatePassword(newPass) 的 Promise，下一步等它完成后才提示成功。
        return auth.currentUser.updatePassword(newPass);
    })
    .then(function(){
        // 改密成功回调：无参数、无返回值；先提示用户，再清空三个密码框并强制 type="password"（复位之前可能点开的“显示密码”眼睛），
        // 最后隐藏 changePassBox。下面的 forEach 回调参数 id 是这三个输入框的 id，无返回值；只清 DOM，不碰 localStorage。
        ["changeOldPass","changeNewPass","changeNewPass2"].forEach(function(id){
            const el = document.getElementById(id);
            if(el){ el.value = ""; el.type = "password"; }
        });
        const box = document.getElementById("changePassBox");
        if(box) box.style.display = "none";
        // 先清空密码框并收起面板，再弹成功提示（页内提示不阻塞，避免关闭后补执行一次状态修改）。
        alert("🎉 密码修改成功！下次请用新密码登录");
    })
    .catch(function(err){
        // 失败回调：参数 err 是 Firebase 错误，无返回值；按 err.code 区分：旧密码错（含新版 invalid-credential）、
        // 新密码太弱、近期未重新登录（requires-recent-login）以及其它兜底；危险操作是否允许最终由 Firebase 判定。
        if(err.code === "auth/wrong-password" || err.code === "auth/invalid-credential"){
            alert("当前密码不正确，请重新输入");
        }else if(err.code === "auth/weak-password"){
            alert("新密码太弱：至少 6 位，别用太简单的");
        }else if(err.code === "auth/requires-recent-login"){
            alert("安全起见：请退出后重新登录一次，再改密码");
        }else{
            alert("修改失败：" + (err.message || err));
        }
    });
}

// 功能：把「邮箱+密码」作为新的登录方式绑定到当前账号
// 参数：无（从页面表单读取邮箱/密码）
// 返回：无
// 关键逻辑：构造 EmailAuthProvider 凭据 → linkWithCredential 绑定；
//           绑定后向该邮箱发验证邮件确认归属；错误码提示该邮箱已被占用。
// 补充：无参数、无显式返回值；假定 #bindEmail 与 #bindPass 存在（缺失时 .value/.trim 会抛错）。
// 读取时 #bindEmail 会 trim()，#bindPass 原样不 trim；任一为空就 alert 并 return。这里不做本地长度/确认密码检查，弱密码由 Firebase 拒绝后走兜底提示。
// EmailAuthProvider.credential(email, pass) 只是打包凭据，linkWithCredential 才真正请求 Firebase 把该邮箱密码方式关联到当前账号。
// 绑定成功不代表已证明邮箱属于当前用户：接着向该邮箱发验证信（不等待，外层链立即刷新菜单）；发信失败只提示检查邮件模板/发件域名。
// 若该邮箱已属于另一账号，Firebase 返回 auth/credential-already-in-use；不要静默合并两个账号，只提示用户。
function linkEmail(){
    if(!auth || !auth.currentUser){ alert("请先登录"); return; }
    if(isOwnerUser(auth.currentUser)){
        if(window.MMDialog && typeof window.MMDialog.alert === "function") window.MMDialog.alert("站长账号不再绑定邮箱密码登录方式；请使用通行密钥或 Google/GitHub，并在站长中心「安全设置」管理通行密钥。", { title: "站长安全设置" });
        return;
    }
    const email = document.getElementById("bindEmail").value.trim();
    const pass = document.getElementById("bindPass").value;
    if(!email || !pass){ alert("请填邮箱和密码"); return; }
    const cred = firebase.auth.EmailAuthProvider.credential(email, pass);
    auth.currentUser.linkWithCredential(cred)
    .then(function(){
        // 外层绑定成功回调：无参数、无返回值用途；先启动发验证邮件，再立即 updateAccountMenu(auth.currentUser) 刷新绑定列表。
        // 发信 Promise 在内层自行处理 then/catch，不被这里 return，所以外层不会等它完成；也不在成功/失败后清空输入框。
        // 发一封验证邮件到该邮箱，确认邮箱归属（防止乱绑）
        auth.currentUser.sendEmailVerification()
        .then(function(){
            // 发信成功回调：无参数、无返回值；只提示已发验证邮件并说明要到邮箱点链接确认。
            alert("已绑定该邮箱；已往 " + email + " 发送验证邮件，请到邮箱点链接确认，才算验证通过。");
        })
        .catch(function(){
            // 发信失败回调：无参数、无返回值；不撤销已完成的绑定，只提示发信失败并建议检查 Firebase 的邮件模板/发件域名配置。
            alert("已绑定该邮箱，但验证邮件发送失败（可在 Firebase → 认证 → 电子邮件模板 配置发件域名）。");
        });
        updateAccountMenu(auth.currentUser);
    })
    .catch(function(err){
        // 外层绑定失败回调：参数 err 是 Firebase 错误；无返回值。code 为 auth/credential-already-in-use 时提示邮箱已被其他账号占用，
        // 否则直接显示 err.message/err（例如 auth/weak-password 等会走这里）。
        if(err.code === "auth/credential-already-in-use") alert("该邮箱已绑定到其他账号，无法再次绑定");
        else alert("绑定失败：" + (err.message || err));
    });
}

// ===================== 切换账号 / 退出 =====================

// 功能：退出并回到登录门（供“切换账号”使用）
// 补充：无参数、无返回值。当前实现与 logout() 相同：若 auth 已存在就调用 auth.signOut()（返回 Promise，这里不等待、不捕获），
// 随即移除本地 authUser 与 guestMode、收起菜单并隐藏账号按钮、showLoginGate() 回登录门第一步。
// 清掉本地标记后，之后异步到达的 onAuthStateChanged(null) 不会再从缓存显示旧账号；Firebase 会话撤销以 SDK 结果为准。
// 不清 playerName、theme、__did 等无关数据；localStorage 移除失败无 try/catch，会导致后面的 UI 收尾中断。
function switchAccount(){
    if(auth) auth.signOut();
    localStorage.removeItem("authUser");
    localStorage.removeItem("guestMode");
    hideAccountMenu();
    const btn = document.getElementById("accountBtn");
    if(btn) btn.style.display = "none";
    // 切换账号：直接呈现 Google / GitHub / 邮箱选择；右上角关闭后 closeLoginDialog 会恢复「登录」入口。
    openLoginDialog("choose");
}

// 功能：正式退出登录（清缓存、隐藏账号按钮、回登录门）
// 补充：无参数、无返回值；副作用与 switchAccount() 完全一致（当前是相同实现）：请求 Firebase 异步 signOut、清本地展示缓存、
// 重置菜单与按钮状态并显示登录门。不删除留言/游戏记录、昵称、主题等其它本地数据；不捕获 signOut 或存储异常。
function logout(){
    if(auth) auth.signOut();
    localStorage.removeItem("authUser");
    localStorage.removeItem("guestMode");
    hideAccountMenu();
    pendingLoginAction = null;
    // 2026-12-26：退出后回到公开浏览状态（顶栏显示「登录」入口），不再立刻弹出登录弹窗打扰。
    showBrowseEntry();
}

// ===================== 邮箱表单切换(登录门) =====================

// 功能：在「邮箱登录 / 邮箱注册」之间切换表单 UI
// 参数：无
// 返回：无
// 关键逻辑：读 data-mode 判断当前模式并翻转；注册模式显示“两遍密码”和不同文案，
//           同时把谷歌/GitHub 按钮文案切换为“注册/登录”。
// 补充：无参数、无返回值；纯 DOM 更新。data-mode 的 "signup"/"login" 是登录门提交按钮内联 onclick 传给 emailLogin 的第三参依据；
// 所以文字与 data-mode 要一起翻转。处于注册态时切换链接显示“已有账号?登录”（点了会切回登录），反之显示“没有账号?注册”。
// #lgPass2Wrap、#lgPassHint 在注册时显示 block，登录时 none；#lgSubmit 文案改成“邮箱注册/邮箱登录”；
// 两个第三方按钮 .lg-btn.google/.lg-btn.github 的文案也跟随写“注册/登录”。不清空已填输入、不改变 auth 状态、不控制 Turnstile。
function toggleEmailMode(){
    const t = document.getElementById("emailMode");
    if(!t) return;
    const isSignupNow = t.getAttribute("data-mode") === "signup";
    const newMode = isSignupNow ? "login" : "signup";
    t.setAttribute("data-mode", newMode);
    const signup = newMode === "signup";
    // 链接文案：显示「点它会切到哪个模式」（当前模式决定）
    t.textContent = signup ? "已有账号?登录" : "没有账号?注册";
    // 邮箱表单：注册要填两遍密码，登录只填一次
    const wrap = document.getElementById("lgPass2Wrap");
    const hint = document.getElementById("lgPassHint");
    if(wrap) wrap.style.display = signup ? "block" : "none";
    if(hint) hint.style.display = signup ? "block" : "none";
    // 2026-12-31：切换模式后回到普通密码界面（清掉站长通行密钥态/探测序号）；注册模式绝不触发 WebAuthn。
    gateEmailProbeSeq++;
    setGateEmailMode("password");
    // 无障碍 P1-3/1.3.5：密码框的 autocomplete 随登录/注册模式切换（登录 current-password、注册 new-password），方便密码管理器识别。
    var lp = document.getElementById("lgPass");
    if(lp) lp.setAttribute("autocomplete", signup ? "new-password" : "current-password");
    var l2 = document.getElementById("lgPass2");
    if(l2) l2.setAttribute("autocomplete", signup ? "new-password" : "off");
    // 谷歌/GitHub 按钮：跟随模式显示 登录/注册
    // 无障碍 P2-8（2026-12-27）：第三方登录按钮文案与站长中心登录卡统一为「使用 Google 登录 / 使用 GitHub 登录」，
    // 注册态「使用 Google 注册 / 使用 GitHub 注册」；不再写「谷歌 登录」。
    var gb = document.querySelector(".lg-btn.google");
    var ghb = document.querySelector(".lg-btn.github");
    if(gb) gb.textContent = signup ? "使用 Google 注册" : "使用 Google 登录";
    if(ghb) ghb.textContent = signup ? "使用 GitHub 注册" : "使用 GitHub 登录";
    // 切换模式时清掉旧错误提示（避免“请填写密码”留在注册态里误导）。
    clearLoginError();
}

// 密码显示/隐藏（眼睛按钮：隐藏时闭眼划线，显示时睁眼，两态外观明确不同）
// 参数 inputId：要切换的密码输入框元素 id；btn：可选的眼睛按钮元素（内联 onclick 第二参 this）。返回 undefined。
// 无显式返回值；副作用是一次只改目标的 type：password（掩码）↔ text（明文）。若 btn 存在，还同步 class "on"、
// aria-pressed、aria-label 与 title，让图标和无障碍朗读与明文/掩码状态一致。
// 它不读取、不复制、不保存密码到任何地方；只是让当事人临时看清输入。页面重新加载后输入框恢复 HTML 的 password 掩码。
function togglePassEye(inputId, btn){
    const el = document.getElementById(inputId);
    if(!el) return;
    el.type = el.type === "password" ? "text" : "password";
    const show = el.type === "text";
    if(btn){
        btn.classList.toggle("on", show);
        btn.setAttribute("aria-pressed", show ? "true" : "false");
        const label = show ? "隐藏密码" : "显示密码";
        btn.setAttribute("aria-label", label);
        btn.setAttribute("title", label);
    }
}

// 点击菜单外关闭
// 下面两个 document 级监听是匿名回调，注册一次后服务整个页面；都只处理账号菜单，不阻止默认行为、不影响其它组件。
// 键盘回调：参数 e 是 KeyboardEvent，无返回值；当 e.key 为 "Escape" 且 #accountMenu 当前 display 是 block 时调用 hideAccountMenu()。
// 菜单未打开时什么都不做；不调用 preventDefault/stopPropagation，以免占用其它 Escape（例如公告弹窗的捕获阶段处理）。
document.addEventListener("keydown", function(e){
    if(e.key === "Escape"){
        const m = document.getElementById("accountMenu");
        if(m && m.style.display === "block") hideAccountMenu();
    }
});
// 点击回调：参数 e 是 MouseEvent，无返回值；菜单未打开直接 return；若点击目标既不在 #accountMenu 内也不在 #accountBtn 内就关闭菜单。
// 点在菜单内部（包括按钮/链接）不关闭；点账号按钮本身由 toggleAccountMenu 的 stopPropagation 处理，不会冒泡到这里。
// 用 Node.contains(e.target) 判断包含关系，即使点在子元素文字/图标上也能正确识别。
document.addEventListener("click", function(e){
    const m = document.getElementById("accountMenu");
    const b = document.getElementById("accountBtn");
    if(!m || m.style.display !== "block") return;
    if(!m.contains(e.target) && !(b && b.contains(e.target))){
        hideAccountMenu();
    }
});
// 登录弹窗点遮罩关闭：只有点到 #loginGate 这一层（卡片外面）才关，点卡片内部/输入框不关。
// × 按钮用内联 onclick="closeLoginDialog()" 调用；Esc/Tab 焦点陷阱在上面的 onLoginGateKey 统一处理。
(function(){
    const g = document.getElementById("loginGate");
    if(g) g.addEventListener("click", function(e){ if(e.target === g) closeLoginDialog(); });
})();

// DOMContentLoaded 回调：无参数（收到 Event 但未使用）、无返回值；脚本以 defer 加载，此时 DOM 已解析完，可查询下方所有元素。
// 它负责两件事：① 先用本地缓存恢复首屏（游客/已登录显示对应账号胶囊；新访客显示「登录」入口并直接公开浏览）；② 再异步初始化 Firebase，用真实 user 刷新。
document.addEventListener("DOMContentLoaded", function(){
    // 1) 先用本地缓存立即恢复界面(无网/慢网也能看到账号入口或游客/账号按钮)
    const guest = localStorage.getItem("guestMode");
    const saved = localStorage.getItem("authUser");
    if(guest){
        // 有游客标记：恢复“游客”按钮并调用 updateContactEmail(null)（现在它只移除 #contactEmail 的 contact-locked 类，不显示邮箱）。
        showUserBox("游客", "", null);
        updateContactEmail(null);
    }else if(saved){
        try{
            const u = JSON.parse(saved);
            // 缓存只用于先显示姓名/头像：第三参传 null，不当作真实 Firebase User，因此不会露出站长入口。
            // updateContactEmail 收到一个仅带 email 的普通对象（若缓存有 email）也只是保留旧调用约定，当前实现忽略参数。
            showUserBox(u.name, u.photo, null);
            updateContactEmail(u && u.email ? { email: u.email } : null);
        }catch(e){
            // authUser 损坏（JSON.parse 失败等）：删掉缓存并回到公开浏览入口（右上角「登录」），不再用遮罩拦住页面。
            localStorage.removeItem("authUser");
            showBrowseEntry();
        }
    }else{
        showBrowseEntry();   // 2026-12-26：首次访问/已退出 —— 直接公开浏览，右上角只放「登录」入口
    }
    // 2026-12-31：邮箱输入防抖探测登录方式；初始状态为普通邮箱密码（站长探测到通行密钥后才隐藏密码框）。
    const gateEmailInput = document.getElementById("lgEmail");
    if(gateEmailInput) gateEmailInput.addEventListener("input", scheduleGateEmailProbe);
    setGateEmailMode("password");
    // 2) Firebase 异步初始化, 有用户则刷新为真实登录态
    initFirebase();
    // 某些浏览器在 initializeApp 后已能同步读到恢复的 currentUser；这里立刻用真实 User 再刷新一次，避免干等稍后的回调。
    // 若 initFirebase 因缺配置/SDK 缺席提前返回，auth 仍为 null，这里会跳过；后续登录/退出变化由 initFirebase 注册的回调接管。
    if(auth && auth.currentUser){ showLoginState(auth.currentUser, true); }
});
