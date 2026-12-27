// ===== AI 余额（自助查询） =====
/*
 * =========================== 文件级注释 ===========================
 * 本文件：tokens.js —— 「AI 余额自助查询」小部件
 * 用途：访客选择 AI 厂商（DeepSeek / Moonshot-Kimi / OpenAI），填入自己的 API Key，
 *       在浏览器端直接向各家官方余额接口发请求，显示剩余额度。
 *
 * 隐私说明：Key 只保存在访客自己的浏览器 localStorage，不上传任何服务器、
 *           不经任何中转，也没有人能看到（仅浏览器本地使用）。
 *           【2026-12-27 注】上面“不上传任何服务器”应按“不经过本站或任何第三方中转服务器”来理解：
 *           点击查询时，Key 会被放进 Authorization 请求头直接发往访客所选厂商的官方余额接口（见下方
 *           PROVIDERS 与 checkBalance），接收方是厂商的服务器；本站没有接收 Key 的接口，也不做代理。
 *           “仅浏览器本地使用”指本地保存、只与所选官方接口通信，不代表 Key 永远不离开浏览器或已被加密。
 *
 * 主要函数清单：
 *   - getByPath(obj, path)      按路径从对象里取值，支持 a.b[0].c
 *   - saveState()               把当前选的厂商 + Key 存到 localStorage
 *   - restoreState()            从 localStorage 恢复上次的厂商 + Key
 *   - clearTokensState()        清空本地保存的 Key/厂商，重置输入框
 *   - checkBalance()            构造请求头并调用对应厂商余额接口，展示结果
 *
 * 被哪些页面引用：index.html（AI 余额卡片）
 *
 * 【新手补充：运行方式与边界】
 *   - index.html 首屏后由 js/home/04-lazy-load-weather-tokens.js 在 load 事件里动态注入本文件，
 *     不是一开始就同步加载。查询/刷新/清除按钮的 onclick 分别调用全局 checkBalance / clearTokensState；
 *     本文件不自带按钮监听，也没有构建步骤。
 *   - 依赖的 DOM id：tokens-provider（厂商下拉框）、tokens-key（密码型输入框，粘贴 API Key）、
 *     tokens-result（结果区）。依赖浏览器 localStorage、fetch、document；不依赖本站后端。
 *   - 主要流程：saveState 保存选择 → restoreState 回填 → checkBalance 校验/读取本地状态/带 Authorization
 *     直连所选厂商 → getByPath 从返回 JSON 里取余额 → 用 textContent 显示；清除按钮删本地键并重置界面。
 *   - 隐私准确表述：Key 只发往所选厂商的官方地址；本站没有接收 Key 的接口，但浏览器 localStorage 是
 *     明文而非保险箱，同源脚本、能操作这台设备或浏览器配置的人可能读到。共用电脑别保存，用完点清除。
 *   - 修改注意：不要新增任何把 Key 发往非官方域名的逻辑；不要把厂商返回内容改回 innerHTML（有注入风险）。
 *     修改后需要同步引用页的 `?v=`（当前在 04 延迟加载器里）和 sw.js 的缓存版本；本任务只加注释不改版本号。
 * =================================================================
 */

// 支持查询的 AI 厂商配置表
// 每项包含：url=余额接口地址；auth=认证前缀; path=余额字段提取路径;
//          unit=单位(可为空); note=给用户的提示(可为空)。
// 选择下拉框的 value 与这里的键一一对应；新增厂商须同时有对应选项，未知键会被 checkBalance 拒绝。
// auth 的 "Bearer " 末尾空格是 HTTP 认证方案与凭证之间的分隔，Authorization 拼接时不要再省掉。
// path 指向各家不同的 JSON 结构；接口字段一旦变化可能取不到，届时显示“未找到余额字段”而不是伪造 0。
const PROVIDERS = {
  // DeepSeek 官方余额接口：返回 balance_infos[0].total_balance
  "DeepSeek": {
    url: "https://api.deepseek.com/user/balance",
    auth: "Bearer ",
    path: "balance_infos[0].total_balance",
    unit: "",
    note: ""
  },
  // Moonshot/Kimi 余额接口：返回 data.available_balance
  "Moonshot/Kimi": {
    url: "https://api.moonshot.cn/v1/users/me/balance",
    auth: "Bearer ",
    path: "data.available_balance",
    unit: "",
    note: ""
  },
  // OpenAI 信用额度接口：返回 total_available；官方无稳定余额接口，可能查不到
  "OpenAI": {
    url: "https://api.openai.com/v1/dashboard/billing/credit_grants",
    auth: "Bearer ",
    path: "total_available",
    unit: "",
    note: "OpenAI 官方无稳定余额接口，可能查不到"
  }
};

// 按路径取值，支持 a.b[0].c
// 参数 obj：任意 JSON 值（通常为接口响应对象）；p：字符串路径，可用点号访问属性、用 [数字] 访问数组。
// 返回值：路径上的值；空路径或中途遇到 null/undefined 返回 null，末级属性本身不存在时会得到 undefined。
// 值本身可能就是 0、false、""，调用方不能把 falsy 一律当成“没取到”（checkBalance 只把 null/undefined 显示为缺失）。
// 副作用：无，不修改 obj。逐层判断 null/undefined，避免中途访问空对象的属性抛 TypeError。
function getByPath(obj, p) {
  if (!p) return null;
  // 正则 /\[(\d+)\]/g：把形如 [0]、[12] 的数组下标改写为 ".0"、".12"，再按点号拆段；
  // g 表示全局替换所有下标；括号捕获数字，$1 在替换串里回填它。例如 "a.b[0].c" → ["a","b","0","c"]。
  const parts = String(p).replace(/\[(\d+)\]/g, ".$1").split(".");
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined) return null;
    cur = cur[part];
  }
  return cur;
}

// 把当前选择的厂商 + Key 存到访客自己的浏览器本地
// key 只在 localStorage，绝不上传服务器。清除按钮随时可删。
// 这两个是 localStorage 的键名（不是输入框的 id）：前者存所选厂商，后者存去掉首尾空白后的 Key。
const SK_PROVIDER = "tokens_provider";
const SK_KEY = "tokens_key";

// 把当前厂商与 Key 写入 localStorage。参数、返回值：无。
// 副作用：读 #tokens-provider / #tokens-key 的值并写浏览器本地存储；任一输入元素不存在就静默返回。
// 未包 try/catch：隐私模式或存储被禁用时 setItem 可能抛错；Key 保存的是用户输入去掉首尾空白后的值，未加密。
function saveState() {
    const p = document.getElementById("tokens-provider");
    const k = document.getElementById("tokens-key");
    if (!p || !k) return;
    localStorage.setItem(SK_PROVIDER, p.value);
    localStorage.setItem(SK_KEY, k.value.trim());
}

// 从 localStorage 恢复上次选择并回填输入框。参数、返回值：无。
// 副作用：读存储、写 #tokens-provider 与 #tokens-key；输入元素不存在则返回，存储为空则保持页面默认值。
// 只有厂商名仍是 PROVIDERS 中的合法项才回填，避免旧版本/损坏数据让下拉框进入未知状态；
// 不校验 Key 的格式或有效性，是否有效由点击查询后的官方接口响应判定。
function restoreState() {
    const p = document.getElementById("tokens-provider");
    const k = document.getElementById("tokens-key");
    if (!p || !k) return;
    const sp = localStorage.getItem(SK_PROVIDER);
    const sk = localStorage.getItem(SK_KEY);
    if (sp && PROVIDERS[sp]) p.value = sp;
    if (sk) k.value = sk;
}

// 清除浏览器里保存的厂商与 Key，并把界面恢复到初始状态。参数、返回值：无。
// 副作用：localStorage.removeItem 两个键；清空输入；厂商改回 "DeepSeek"；结果区恢复默认 class 并清空内容。
// 只清本地保存和界面，不会让已经发出去的网络请求或已经拿到结果的账户失效，也不能代替去厂商后台吊销泄露的 Key。
// 已发出但尚未返回的查询不会被取消，返回时仍可能重新写入结果区；这是现状，加注释不改流程。
function clearTokensState() {
    localStorage.removeItem(SK_PROVIDER);
    localStorage.removeItem(SK_KEY);
    const p = document.getElementById("tokens-provider");
    const k = document.getElementById("tokens-key");
    const r = document.getElementById("tokens-result");
    if (p) p.value = "DeepSeek";
    if (k) k.value = "";
    if (r) { r.className = "tokens-result"; r.innerHTML = ""; }
}

// 查询当前所选厂商的余额并更新结果区。参数、返回值：无（异步由 Promise 链驱动，不返回 Promise）。
// 副作用：写 localStorage（saveState）、向厂商官方 URL 发 GET、改 #tokens-result 的 class/文字/子节点；
// 输入校验失败时在结果区用 tokens-error 样式显示红字；缺少任一 DOM 则直接返回。
// 打码的 Key 输入框 type=password 只防止旁观者直接看到明文，仍会进内存和 localStorage，不能当加密保险库。
function checkBalance() {

    const providerSel = document.getElementById("tokens-provider");
    const keyInput = document.getElementById("tokens-key");
    const resultBox = document.getElementById("tokens-result");

    if(!providerSel || !keyInput || !resultBox) return;

    const provider = providerSel.value;
    // Key 去掉首尾空白；有人会把整段“Bearer sk-...”一起粘贴，这里不区分大小写剥掉前缀，避免拼成双重 Bearer。
    // 正则 /^Bearer\s+/i：^ 从开头匹配，\s+ 至少一个空白，i 忽略大小写；只剥开头，不删中间字符。
    const key = keyInput.value.trim().replace(/^Bearer\s+/i, "");

    if(!key){
        // 这里是固定文案，使用 innerHTML 不会插入用户数据；下面的动态接口结果必须继续用 textContent。
        resultBox.className = "tokens-result tokens-error";
        resultBox.innerHTML = "请输入你的 API Key";
        return;
    }

    // 记下这次的厂商 + Key（存到访客自己浏览器，刷新还在）
    saveState();

    const cfg = PROVIDERS[provider];
    if(!cfg){
        // 防止手动篡改下拉框值选到配置表中没有的厂商，避免读 cfg.url 抛错；此时本地可能已保存该值。
        resultBox.className = "tokens-result tokens-error";
        resultBox.innerHTML = "请选择 AI 厂商";
        return;
    }

    resultBox.className = "tokens-result";
    // 第二阶段：加载/成功/失败前缀都换成原创软陶徽章；MMIcon.set 只加白名单图标并转义其它文字，接口结果仍是纯文本。
    MMIcon.set(resultBox, "⏳ 正在查询...");

    // 直连官方余额接口：fetch 不传 method 默认 GET；Authorization 存放该访客的 Key，Accept 要求 JSON。
    // 浏览器跨域能否成功取决于厂商 CORS（跨域资源共享）策略；本页既不经本站代理，也没有其他中转。不要把 Key 拼进 URL，
    // 因为 URL 更容易落入历史记录/日志；这里只放请求头。请求并未带 credentials/cookies，身份仅靠该 Key。
    fetch(cfg.url, {
        headers: {
            "Authorization": cfg.auth + key,
            "Accept": "application/json"
        }
    })

    .then(response => {
        // 先看 HTTP 状态码：401 表示 Key 不对/过期，403 表示该 Key 无权访问，两者提示不同方便排查；
        // 其他 >=400 统一显示状态码，不把可能很长的响应正文直接塞到页面。throw 后由下方 catch 统一展示。
        if(response.status >= 400){
            if(response.status === 401) throw new Error("Key 无效或已过期（401）");
            if(response.status === 403) throw new Error("无权限（403）");
            throw new Error("请求失败（HTTP " + response.status + "）");
        }
        // 余额接口约定返回 JSON；若返回 HTML 错误页/空响应，response.json() 拒绝后同样落到 catch。
        return response.json();
    })

    .then(data => {
        const balance = getByPath(data, cfg.path);
        // 2026-12-23：接口返回文本不再直接拼进 innerHTML；第二阶段改用 MMIcon.set 生成图标 + 已转义文字，防 XSS 的边界不变。
        // 原因：接口内容可能含 HTML/脚本字符，直接拼 innerHTML 会被浏览器当标记解析，形成 XSS（跨站脚本）风险。
        // 下面先建 span/b/small 节点再赋 textContent：只把余额当成纯文字，哪怕含 `<img ...>` 也只显示不执行。
        // 注意 class 先标为 tokens-ok，但取不到余额字段时也只是显示提示文字，不代表一定有余额（现状保留）。
        resultBox.className = "tokens-result tokens-ok";
        resultBox.textContent = "";
        const line = document.createElement("span");
        MMIcon.set(line, "✅ " + provider + " 余额：");
        const b = document.createElement("b");
        b.textContent = (balance === null || balance === undefined ? "未找到余额字段" : balance) + (cfg.unit ? " " + cfg.unit : "");
        line.appendChild(b);
        resultBox.appendChild(line);
        if(cfg.note){
            // 部分厂商接口不稳定（见 cfg.note），在结果下方用较小字号附注，提醒用户“查不到”不一定是 Key 错。
          const br = document.createElement("br"), small = document.createElement("small");
          small.textContent = cfg.note;
          resultBox.appendChild(br); resultBox.appendChild(small);
        }
    })

    .catch(error => {
        // error 可能是网络/CORS 失败、上面主动抛的提示、或 JSON 解析失败；优先展示其 message，没有就给通用文案。
        // 用 textContent 同样避免把异常内容当 HTML；清理错误不会清掉本地保存的 Key，方便用户修正后重试。
        resultBox.className = "tokens-result tokens-error";
        // 错误消息可能来自网络/接口，由 MMIcon.set 先做 HTML 转义；只有固定的 ❌ 会变成原创错误徽章。
        MMIcon.set(resultBox, "❌ " + (error && error.message ? error.message : "查询失败"));
    });

}

// 页面加载后：恢复上次的厂商 + Key；若已存有 Key，则自动再查一次（刷新后余额也在）
// 2026-09-14 性能优化：本脚本改为「页面加载完成后才注入」（不抢首屏带宽），
// 那时 DOMContentLoaded 已经触发过，故这里必须兼容「事件已过」的情况，否则初始化不会执行。
// 初始化：恢复上次选择的厂商/Key；如果恢复出了非空 Key，就立即调用 checkBalance 发一次查询（刷新后自动查余额）。
// 副作用同 restoreState/checkBalance；不会主动保存，也不会把 Key 发给除所选官方厂商外的地址。
// 自动查询是这里原有的用户预期；若以后要改成必须手动点查询，需要另行评审，不能在补注释时悄悄改。
function tokensInit(){
    restoreState();
    const k = document.getElementById("tokens-key");
    if(k && k.value.trim()){
        checkBalance();
    }
}
// 以 document.readyState 决定初始化时机：“loading”说明 DOM 还没解析完，挂一次性 DOMContentLoaded；
// 否则（interactive/complete）事件可能已经错过，立即初始化。这是为动态注入脚本保留的兼容路径，不是重复调用。
if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", tokensInit);
    // 这里的 tokensInit 是 DOMContentLoaded 一次性回调；事件参数不会被它使用。
}else{
    tokensInit();
}
