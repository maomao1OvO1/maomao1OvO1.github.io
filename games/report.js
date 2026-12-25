// ============================================================================
// report.js v3 —— 小游戏排行榜成绩上报脚本（Firestore 云数据库直连版）
// 这是全站「比分上报」的核心：小游戏打完一局时会调用 reportScore(游戏id, 分数)，
// 把成绩写进 Google Firestore 云数据库，供 games/ranking.html 排行榜页读取展示。
// 玩家名取自网站本地保存的昵称 localStorage["playerName"]，没有则叫「匿名玩家」。
//
// 【站长专属逻辑】本脚本本身不做站长校验（上报是公开的，任何人都能写成绩）；
//   站长/管理员校验只出现在 admin.html / users.html 等「管理页」，那里才会用
//   Firebase Auth + isMaoMao 判定。因此在 report.js 里看不到登录判断。
//
// 【数据来源】游戏结束后玩家成绩直连 Firestore REST API 写入（不再经过自建服务器），
//   排行榜页 ranking.html 也直读同一份 Firestore，两端数据天然一致。
//
// 【安全点】Firestore REST 走 Web API 密钥（记为「密钥」，实际值在 FS_KEY 常量里），
//   该密钥仅能访问「成绩写入」这一层；真正的「删除/改名」这类敏感操作需要站长
//   登录后的 ID token（见 admin.html）。展示时由 ranking.html 做 XSS 转义。
//
// 【v3 改动记录】保留 v2 的大核心——失败自动重试 + 待传队列(localStorage 补传)
//   + 15s 超时，这是本文件最值得讲透的机制（详见下方 flushQueue 注释）。
// ============================================================================
// 【补充说明：用途、加载与权限】
// 用途：提供全局 reportScore(game, score)，供各小游戏结束时上报一局成绩；同时把待传队列存到浏览器
// localStorage 并在页面加载、网络恢复后的重试里补传。加载方（均为 game 脚本，引用带 ?v=4）：
// 2048.html、snake.html、typing.html、guess.html、gomoku.html、chess.html、fish.html、go/index.html；
// Node 回归由 games/test/report.test.cjs 通过 require 加载（只测纯函数与常量，不走上传流程）。
// 依赖：浏览器 localStorage（键 playerName、reportPending）、fetch、TextEncoder、AbortController（可选）、
// setTimeout/clearTimeout、document 与 showToast 自己创建的浮动提示；没有第三方库或管理员凭据。
// 主要流程：① reportScore 校验分数、清洗昵称 → ② 读队列并与同游戏同名待传项合并（最多 50 条）→
// ③ 先 saveQueue 落盘，再 flushQueue → ④ 取队首 POST 创建，409 用 PATCH 只改 score/ts；成功/被拒绝都出队，
// 网络失败或超时递增 fail，最多 3 次、隔 3 秒重试，用尽后留给下一次页面加载 → ⑤ load 时清零 fail 再补传。
// 权限与安全：scores 的公开 create/update 由 firestore.rules 的 goodScore 检查字段白名单和分数范围，
// 本脚本不登录也不带 ID token；FS_KEY 是随前端公开的 Firebase Web API key，不是管理密钥。上面的前端校验
// 只能挡住误填和随手污染，不能证明成绩真实（可直接调用 REST 伪造合法范围），不是防作弊；禁止用前端校验
// 或隐藏入口当权限，不要放宽规则。删除与 special 写入的站长权限由规则/后台 API 校验，不在本脚本内。
// 修改注意：字段名（game/name/score/ts）、分段十六进制 docId、与 firestore.rules goodScore 及
// ranking.html/GAMES 对齐的分数界限、队列键与重试常量都不能随意改；纯函数是 Node 测试入口，保持无 DOM
// 依赖和 module.exports。改本文件后要按项目流程更新引用页的 report.js?v=4 与 sw.js 的 CACHE_NAME；
// 本地测试不得发真实 Firestore 请求，也不要把真实凭据写进代码或注释。以上是对旧注释的补充与现状说明。

const FS_BASE = "https://firestore.googleapis.com/v1/projects/maomao-3c9ef/databases/(default)/documents"; // Firestore REST API 基础地址（项目+数据库路径）
const FS_KEY = "AIzaSyCa7M7dFqDlilAtniesykU97PWb--S_EX8"; // Web API 密钥，拼接在 query 上做只读/写入放行（记为「密钥」，勿外泄）
// 说明：FS_KEY 是公开 Web API key，前端源码里可见；它不是管理员密钥，分数写入仍要过 rules 校验。
const PENDING_KEY = "reportPending";   // localStorage 里「待传队列」的键名：一个数组，每项 {game,score,name,ts,fail}
const MAX_RETRY = 3;    // 单条成绩最多自动重试的次数（超过就不再自动发，保留在本地待下次页面打开再补传）
const RETRY_DELAY = 3000; // 重试失败后，隔 3 秒再试下一次（单位 ms）
const REQ_TIMEOUT = 15000; // 单次 HTTP 请求超时上限 15 秒，超时用 AbortController 中断，避免卡死
// 失败计数按队首条目的 fail 记录（只在新会话 load 时归零）；REQ_TIMEOUT 是每次请求单次超时，
// 不是整条重试总时长。被规则拒绝等收到 HTTP 响应的失败不会进入自动重试，详见 flushQueue 注释。

// ============================================================================
// 上报入口 reportScore(game, score)——「待传队列」机制的入口
// 游戏结束时调用它提交一局成绩。它不直接发请求，而是先把成绩塞进 localStorage 队列，
// 再触发一次尝试发送。即使当前没网，成绩也已经安全落在本地，等网络恢复后会自动补传。
//   参数：game  —— 游戏 id（如 "snake"、"2048"）
//         score —— 本局分数（数字）
//   返回：无返回值；传入非法分数（非数字 / NaN）时直接忽略。
// ============================================================================
// 2026-12-23 安全加固：只接受白名单游戏 + 有限整数 + 合理范围，昵称清洗/限长
// GAME_LIMITS：每款游戏的闭区间 [min, max]（包含两端），必须与 firestore.rules 的 goodScore 一致，
// 并覆盖 gameOk/排行榜 GAMES 的全部八个 id；新增游戏要三处一起评估，不要只改前端。
// 强调：这些上下限与 normalizeScore 的归一化只能减少明显异常数据，前端可被绕过、分数真实性无法由
// 公开上报证明；彻底反作弊需要服务端权威计分或 App Check（应用来源验证），不要把这里当安全防线。
const GAME_LIMITS = {
    "2048":   { min: 0, max: 10000000 },
    "snake":  { min: 0, max: 400 },
    "typing": { min: 0, max: 3000 },
    "guess":  { min: 0, max: 100000 },
    "gomoku": { min: 0, max: 1000000 },
    "chess":  { min: 0, max: 1000000 },
    "fish":   { min: 0, max: 10000000 },
    "go":     { min: 0, max: 1000000 }
};
const MAX_NAME_CHARS = 24;   // 玩家名最多 24 个字符（按码点，emoji 不会被截半）
const MAX_QUEUE_LEN = 50;    // 本地待传队列上限，防止被塞爆 localStorage

/**
 * 清洗玩家昵称：仅保留字符串，去掉控制字符、把连续空白合成一个空格并 trim，空则匿名，过长截断。
 * @param {*} raw 原始昵称（来自 localStorage.playerName 或本地队列条目中的 name）。
 * @returns {string} 清洗后的昵称；非字符串/空字符串/只剩控制字符时返回「匿名玩家」。
 * 纯函数，不改入参、不访问存储与 DOM。控制字符（U+0000–U+001F 与 U+007F）会干扰显示/存储，先剔除；
 * 用 Array.from 按 Unicode 码点计数/截断，避免把 emoji 等代理对截半产生乱码，最多 MAX_NAME_CHARS 个码点。
 */
function sanitizeName(raw) {
    var str = typeof raw === "string" ? raw : "";
    str = str.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
    if (!str) return "匿名玩家";
    var chars = Array.from(str);
    return chars.length > MAX_NAME_CHARS ? chars.slice(0, MAX_NAME_CHARS).join("") : str;
}

/**
 * 校验并归一化一局分数：游戏必须在白名单里，分数必须是有限数字，再四舍五入为整数并检查上下限。
 * @param {*} game 游戏 id（必须精确等于 GAME_LIMITS 的自有键）。
 * @param {*} score 原始分数（只接受 number 类型的有限值；字符串数字不算合法）。
 * @returns {number|null} 合法时返回 Math.round 后的整数分数，非法返回 null。
 * 纯函数；不写 DOM/存储。用 hasOwnProperty 而不是 game in GAME_LIMITS，防止 "__proto__" 等原型键绕过；
 * 拒绝 Infinity/NaN/非数字，避免 JSON 序列化后变 null 或写入非法 Firestore 值；区间由 GAME_LIMITS 决定。
 */
function normalizeScore(game, score) {
    if (typeof game !== "string" || !Object.prototype.hasOwnProperty.call(GAME_LIMITS, game)) return null;
    if (typeof score !== "number" || !Number.isFinite(score)) return null;
    var n = Math.round(score);
    var rule = GAME_LIMITS[game];
    if (n < rule.min || n > rule.max) return null;
    return n;
}

// 队列里的每一条都逐项重建：不信任 localStorage（可能被手动改过或注入额外字段）
/**
 * 把本地队列里的任意一项重建为干净的待传条目，非法条目丢弃。
 * @param {*} raw 从 localStorage 解析出的候选元素，可能是任意类型。
 * @returns {{game:string,score:number,name:string,ts:number,fail:number}|null} 仅含五个白名单字段的新对象；不合法返回 null。
 * 纯函数：不修改 raw。因为开发者工具或旧版本都能改 localStorage，必须逐字段验证重建，extra 字段不拷贝
 * （剥离 __proto__ 等注入，避免原型污染，也不会把恶意属性写回队列）；无效分数/对象直接丢弃。
 * ts 要求有限正数则向下取整为整数，否则补 Date.now()；fail 须为非负整数并夹到 MAX_RETRY，否则归零。
 */
function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object") return null;
    var game = typeof raw.game === "string" ? raw.game : "";
    var score = normalizeScore(game, raw.score);
    if (score === null) return null;
    var name = sanitizeName(raw.name);
    var ts = (typeof raw.ts === "number" && Number.isFinite(raw.ts) && raw.ts > 0) ? Math.floor(raw.ts) : Date.now();
    var fail = (Number.isInteger(raw.fail) && raw.fail >= 0) ? Math.min(raw.fail, MAX_RETRY) : 0;
    return { game: game, score: score, name: name, ts: ts, fail: fail };
}

/**
 * 上报一局成绩的公开入口：校验分数、清洗昵称、把条目并入本地待传队列并立即尝试发送。
 * @param {*} game 游戏 id（应由游戏页传入 GAME_LIMITS 内的字符串）。
 * @param {*} score 本局分数（应为有限数字）。
 * @returns {void} 无返回值；非法游戏/非有限数字/越界分数直接忽略（不写队列也不发请求）。
 * 副作用：读 localStorage.playerName、读并写 localStorage.reportPending（saveQueue），随后启动 flushQueue
 * 的异步网络请求。先落盘再发送：即使此刻离线或页面被关，刷新后仍可从队列补传（前提是本地存储可写）。
 * 同一游戏同名已在待传队列时原位更新为最新一局（不在末尾重复堆积），对应 Firestore 同文档覆盖语义；
 * 超过 MAX_QUEUE_LEN 时从队首丢弃最旧的条目，给存储留上限。前端校验可通过直接调用接口绕过，不能防作弊。
 */
function reportScore(game, score) {
    var cleanScore = normalizeScore(game, score);
    if (cleanScore === null) return;                          // 非法游戏 / 非有限数字 / 越界分数直接丢弃
    var name = sanitizeName(localStorage.getItem("playerName") || ""); // 取本地昵称并清洗，无则匿名
    var q = loadQueue();
    // 同名同游戏还在待传队列里：更新为最新一局，不重复堆积（与 Firestore 同文档覆盖语义一致）
    var idx = -1;
    for (var i = 0; i < q.length; i++) {
        if (q[i].game === game && q[i].name === name) { idx = i; break; }
    }
    var item = { game: game, score: cleanScore, name: name, ts: Date.now(), fail: 0 };
    if (idx >= 0) q[idx] = item; else q.push(item);
    if (q.length > MAX_QUEUE_LEN) q.splice(0, q.length - MAX_QUEUE_LEN);
    saveQueue(q);                                             // 先写回本地（关键：先落盘再发）
    // 触发一次串行发送；flushQueue 内部有全局锁 `flushing` 和错误兜底，这里不等待、不处理返回的 Promise。
    flushQueue();                                             // 尝试发送队首：有网立刻发，没网留在队列
}

// ============================================================================
// 待传队列读写（localStorage 持久化）
// loadQueue / saveQueue 负责把「还没发出去的成绩」存在浏览器本地。localStorage 不是内存，
// 关页、断网、刷新都不丢——这正是「没网也能存成绩」的根基。
// ============================================================================
/**
 * 从 localStorage 读取待传队列，并用 normalizeEntry 逐项清洗重建，只保留前 MAX_QUEUE_LEN 个合法条目。
 * @returns {object[]} 干净的待传条目数组；键不存在、JSON 损坏、值不是数组或存储不可读时返回空数组。
 * 副作用仅读取 localStorage；try/catch 保证异常不冒泡，避免坏数据让游戏页面脚本崩溃。
 * 注意上限按“已接受的合法条目数”截断，不是只检查 raw 的前 50 项；多出的旧条目会被忽略。
 */
function loadQueue() {  // 读队列：逐项校验/重建，丢弃非法条目（防 localStorage 被改坏或塞入任意字段）。
    // localStorage.getItem 不存在该键时返回 null，JSON.parse(null) 为 null，随后 Array.isArray(null) 为假 → []。
    // 解析 JSON 语法错误或访问 localStorage 抛异常，都由最外层 catch 兜底返回空数组。
    try {
        var raw = JSON.parse(localStorage.getItem(PENDING_KEY));
        if (!Array.isArray(raw)) return [];
        var out = [];
        // 逐项重建：normalizeEntry 返回全新对象或 null；非法条目跳过，达到队列上限即停止扫描。
        for (var i = 0; i < raw.length && out.length < MAX_QUEUE_LEN; i++) {
            var it = normalizeEntry(raw[i]);
            if (it) out.push(it);
        }
        return out;
    }
    catch (e) { return []; }   // JSON 损坏或键不存在 → 返回空数组，避免脚本崩掉
}
/**
 * 把整个待传队列序列化为 JSON 后写回 localStorage[PENDING_KEY]。
 * @param {object[]} q 要保存的待传条目数组（通常来自 loadQueue 或 reportScore）。
 * @returns {void} 无返回值；写入失败（存储已满、被禁用、隐私模式限制等）静默忽略、不抛错。
 * 副作用为本地持久化写入；失败时队列不会持久保存，本页重启后可能丢失，但不会打断正在进行的小游戏。
 */
function saveQueue(q) {  // 写回队列。参数：q（数组）。返回：无。写失败静默忽略（localStorage 满/禁用），绝不抛错影响游戏。
    try { localStorage.setItem(PENDING_KEY, JSON.stringify(q)); } catch (e) {}
}

// ============================================================================
// 文档 ID 生成 docId(item)
// Firestore 文档 ID 只能含 ASCII 字符，中文名不能直接当 ID，所以把「游戏」和「名字」各自
// 转成 UTF-8 十六进制字符串（纯 ASCII），用下划线连接。同名玩家得到同一文档 ID → 自动覆盖为最新。
//   参数：item —— {game, name}。返回：文档 ID 字符串。
// 注意：Firestore REST「路径式 /scores/{id} 创建」不被识别，必须用 ?documentId= 查询参数。
// ============================================================================
/**
 * 由游戏 id 与玩家名生成 scores 文档 ID，两段各自 UTF-8 十六进制后由下划线连接。
 * @param {{game:string,name:string}} item 含游戏 id 和已清洗昵称的待传/成绩条目。
 * @returns {string} 全 ASCII 的文档 ID；同游戏同名总得到同一 ID，写入因此落到同一文档并覆盖。
 * 纯函数，无副作用。与 ranking.html/admin.html 的解码约定必须一致，改名或换编码会让旧成绩变孤儿。
 * 旧示例注释更正：两段都编码成十六进制，snake 这一段实际是 736e616b65（不是字面 snake），
 * 例如 snake + 毛毛 得到 736e616b65_e6af9be6af9b。
 */
function docId(item) {
    /**
     * 内部箭头函数：把一段字符串按 UTF-8 编成小写十六进制 ASCII 串。
     * @param {string} s 游戏 id 或玩家名。
     * @returns {string} 每字节固定两位的十六进制串；空串得到空串。
     * 纯函数；中文名由 TextEncoder 编为多字节 UTF-8，padStart(2,"0") 确保每字节两位，防止前导零丢失。
     */
    const hex = (s) => {
        const bytes = new TextEncoder().encode(s);                 // 字符串 → UTF-8 字节
        let h = "";
        // 匿名回调：b 是当前字节（0–255），转十六进制并补足两位后追加到 h；forEach 只借助它累积字符串。
        bytes.forEach(b => h += b.toString(16).padStart(2, "0")); // 每字节转成 2 位十六进制
        return h;
    };
    return hex(item.game) + "_" + hex(item.name);                 // 例：snake_e6af9be6af9b（毛毛 的 UTF-8 hex）
}

// ============================================================================
// 构造 Firestore 文档 buildDoc(item)
// 把一条成绩组装成 Firestore REST 期望的 JSON 结构（fields 包裹 + 类型标签）。
// Firestore 数字必须写成字符串形式的 integerValue。
//   参数：item —— {game,score,name,ts}。返回：可作为请求 body 的对象。
// ============================================================================
/**
 * 把一条成绩转换成 Firestore REST 的文档 JSON 结构（fields 包裹 + 类型标签）。
 * @param {{game:string,score:number,name:string,ts:number}} item 已归一化的条目。
 * @returns {{fields:{game:{stringValue:string},name:{stringValue:string},score:{integerValue:string},ts:{integerValue:string}}}}
 * 可作为 POST/PATCH 请求体；纯函数，不修改 item。score/ts 是数值但 REST 的 integerValue 规定写十进制字符串；
 * 这四字段正好匹配 firestore.rules goodScore 的 hasOnly 白名单，缺少或多写字段会被拒绝。
 */
function buildDoc(item) {
    return {
        fields: {
            game:  { stringValue: item.game },            // 游戏 id（字符串）
            name:  { stringValue: item.name },            // 玩家名（字符串）
            score: { integerValue: String(item.score) },  // 分数（数字，Firestore 需转字符串）
            ts:    { integerValue: String(item.ts) }      // 时间戳（数字）
        }
    };
}

// ============================================================================
// ★★ 发送队列 flushQueue() —— 本文件最核心的「断网补传」机制 ★★
// 设计思路：所有成绩先落地到 localStorage 队列，然后「一次只发队首一条」；
// 发成功就出队；发失败就累加次数，能重试就隔 3 秒重试；重试 3 次仍不行就保留在本地，
// 等用户下次打开页面自动补传。因此哪怕完全没网，成绩也不会丢失。
// 流程：①全局锁防并发 → ②读队列、队空或失败次数用尽则停 → ③AbortController 15s 超时
// → ④POST 创建，遇 409（同名已存在）改 PATCH 覆盖 score/ts → ⑤成功出队并继续下一条；
// 失败则 fail+1，未到上限隔 3 秒重试，到上限弹 toast 并留给下次页面加载补传。
// ============================================================================
let flushing = false;   // 发送锁：true 表示正在发一条，防止 flushQueue 被并发重复触发
/**
 * 尝试把待传队列的队首一条发送到 Firestore：先 POST 创建，遇 409 改 PATCH 只覆盖 score/ts。
 * @returns {void} 不返回 Promise 或数据；异步结果由内部 doWrite 的 Promise 链处理，不向调用方抛错。
 * 副作用：读/写 localStorage[PENDING_KEY]（失败计数、出队）、发公开写请求、失败时重试或提示、成功/被拒后
 * 自动继续下一条。全局锁 flushing 保证同一时间只有一条在途；队首 fail 达到 MAX_RETRY 时本轮直接不发送。
 * 重试边界：只有 fetch 被拒绝（断网、超时中止等网络层异常）才进入 catch 计数重试；收到 HTTP 响应但
 * d.ok 为假（规则 403/400、500 等）会走 then 的另一支直接出队，不重试——这是现有行为，只说明不改。
 */
function flushQueue() {
    if (flushing) return;                      // 已在发送则直接返回，避免并发
    // 每次调用重新读存储里的最新队列，而不是复用进入前的内存数组，避免覆盖其他调用刚入队的成绩。
    const q = loadQueue();                     // 读最新队列
    if (q.length === 0) return;                // 没有待传，结束
    const head = q[0];                         // 只看队首（一次只发一条）
    if ((head.fail || 0) >= MAX_RETRY) return; // 这条已重试到头，本轮放弃，等下次页面 load 清 fail 后再试
    // 上锁：此后直到 finishQueue 或 catch 中的定时器释放前，其他 flushQueue 调用都会在上面的 if 返回。
    flushing = true;                           // 上锁
    const item = head;                         // 取待发这条

    // 超时控制：能用 AbortController 就建一个，超时后 abort() 中断；老浏览器退化为无超时
    // 不支持 AbortController 时 ctrl/timer 都为 null，请求不带 signal，也就没有 15 秒自动中止（旧环境退化）。
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), REQ_TIMEOUT) : null;

    // Firestore REST: 创建用 ?documentId= ; 存在(409)则 PATCH /scores/{id} 覆盖字段
    const id = docId(item);                    // 同名同游戏 → 同文档 ID，天然去重覆盖
    const url = FS_BASE + "/scores?documentId=" + id + "&key=" + FS_KEY; // POST 创建地址
    const body = buildDoc(item);               // 组装 fields 结构

    // 发送逻辑：先 POST 创建，遇 409 再 PATCH 覆盖
    /**
     * 内部箭头函数（闭包）：执行本次写入——POST 创建文档；只有收到 HTTP 409 才改用 PATCH 覆盖 score/ts。
     * @returns {Promise<{ok:boolean,status?:number}>} 收到 HTTP 响应后成功返回：POST 200/201 或 PATCH 200 为 ok:true，
     * 其他 HTTP 状态为 ok:false（POST 带 status；PATCH 非 200 不带）；网络错误或超时中止时 Promise 拒绝。
     * 副作用：发公开写网络请求；不改队列/本地存储（由外层根据返回结果决定出队或重试）。
     */
    const doWrite = () => fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: true,                       // 允许页面关闭的一瞬也把请求发完
        signal: ctrl ? ctrl.signal : undefined // 挂上超时信号
    }).then(r => {
        // POST 创建只把 200/201 当成功（Firestore REST 新建文档）；其他状态下面另处理，不解析响应体。
        if (r.status === 200 || r.status === 201) return { ok: true }; // 创建成功
        // 已存在(409) → 用 PATCH 覆盖(score/ts)，只更新分数和时间
        // 这个分支的请求仍带同一个超时 signal；先 POST 失败(409) 再 PATCH 是正常覆盖流程，不增加 fail 计数。
        if (r.status === 409) {
            const patchUrl = FS_BASE + "/scores/" + id + "?key=" + FS_KEY +
                "&updateMask.fieldPaths=score&updateMask.fieldPaths=ts";
            const patchBody = { fields: { score: { integerValue: String(item.score) }, ts: { integerValue: String(item.ts) } } };
            return fetch(patchUrl, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(patchBody),
                keepalive: true,
                signal: ctrl ? ctrl.signal : undefined
            }).then(p => ({ ok: p.status === 200 })); // PATCH 成功才算 ok
            // 注：PATCH 分支仅认 HTTP 200 为成功（与 POST 的 200/201 略有不同），其他状态一律 ok:false；
            // 不检查响应体，也不在这里重试；外层收到 ok:false 会把条目录视为“不会被记录”而出队。
        }
        // 其它 HTTP 状态（如规则校验 403、请求格式 400、服务端 5xx）：返回 ok:false，而不是抛异常；
        // 因此会走下面 then 的失败出队分支，不会进入 catch 的退避重试。
        return { ok: false, status: r.status }; // 其它状态码：发送未成功但不视为网络错
    });

    // 启动写入；下面的 then 处理已收到的 HTTP 结果，catch 处理网络/超时异常，finally 负责清理超时定时器。
    doWrite()
    .then(d => {
        // 匿名回调 d：d.ok 为真（创建成功或 PATCH 返回 200）时记成功日志并出队；
        // d.ok 为假（服务端拒绝/5xx/未预期的 HTTP 状态）也出队，仅记录“不会被记录”，避免坏条目永远堵住队列；
        // 这一“拒绝即出队”的现状意味着该条成绩不再自动补传，控制台日志是唯一的服务端拒绝诊断。
        if (d.ok) {
            console.log("[排行榜] 成绩已上传 Firestore:", d); // 成功：出队
            finishQueue();
        } else {
            console.log("[排行榜] 该成绩不会被记录:", d);     // Firestore 拒绝（规则/状态码）也出队，避免卡住
            finishQueue();
        }
    })
    .catch(e => {
        // 走到这里 = 「网络错误 / 超时 abort / 服务器 5xx」等真正没发出去的异常
        // 现状更正：fetch 对 HTTP 5xx 并不会拒绝，而是正常返回 ok:false 的响应结果；5xx 实际走上面的 then 分支直接出队，
        // 不会到这里重试。这里只接收断网、DNS/连接失败、超时 abort 等导致 doWrite 返回的 Promise 被拒绝的异常。
        item.fail = (item.fail || 0) + 1;      // 累加重试次数
        q[0].fail = item.fail;                 // 同步回队列
        saveQueue(q);                          // 写回本地，保证这条数据不丢
        console.log("[排行榜] 上传失败(" + item.fail + "/" + MAX_RETRY + "):", e.message);
        if (item.fail < MAX_RETRY) {
            // 未达 3 次上限：延时 RETRY_DELAY（3 秒）释放全局锁后再调 flushQueue 重试同一条；
            // 等待期间 flushing 仍为 true，其他触发不会并发发这条。
            setTimeout(() => { flushing = false; flushQueue(); }, RETRY_DELAY); // 未满：隔 3 秒重试
        } else {
            console.log("[排行榜] 网络重试已尽, 成绩保留本地, 下次打开页面再试"); // 次数用尽
            showToast("⚠️ 成绩上传失败，稍后自动重试");  // 轻提示，不打断游戏
            // 达到 3 次后：500ms 后释放锁并再调用 flushQueue，但队首 fail 仍 >= MAX_RETRY，会被入口直接拦住，
            // 不会立刻再发；条目保留在本地，等下一次整页 load 清零 fail（见下方 load 监听）才有新机会。
            setTimeout(() => { flushing = false; flushQueue(); }, 500); // 释放锁，交给下次页面加载补传
        }
    })
    // 匿名回调：无论成功、被拒还是网络失败，都清掉本次请求的超时定时器，避免旧定时器之后误中止别的事；
    // 没有 AbortController 的旧环境 timer 为 null，于是不调用 clearTimeout。重试用的延时定时器不在这里清。
    .finally(() => { if (timer) clearTimeout(timer); }); // 无论成败都清掉超时定时器

    // 出队函数：移除队首并保存，然后继续发下一条（间隔 100ms）
    /**
     * 出队并推进队列：重新读最新队列，移掉队首一条，保存后延时 100ms 释放全局锁并尝试发送下一条。
     * @returns {void} 无返回值；副作用为写 localStorage[PENDING_KEY] 并安排下一次 flushQueue。
     * 重新 loadQueue 可保留本次请求在途期间新追加/更新的待传项；成功和 HTTP 拒绝两条路径都调用它，
     * 所以被 Firestore 规则拒绝的成绩也会从此待传队列移除（不被记录、不再重试）。
     */
    function finishQueue() {
        const q2 = loadQueue();
        // shift 去掉数组第一项（队首，即刚处理完的条目）；原数组被修改后立即 saveQueue 写回本地。
        q2.shift();                            // 扔掉已成功/已被拒的队首
        saveQueue(q2);
        // 匿名回调：100ms 后把全局锁放掉，再触发下一次发送，形成一条一条的串行队列；100ms 给浏览器留出让出
        // 事件循环的间隙，也避免连续请求过于密集，并非服务端限频。
        setTimeout(() => { flushing = false; flushQueue(); }, 100);
    }
}

// ============================================================================
// ★ 断网补传核心：页面加载时自动重发历史遗留成绩 ★
// 每次页面重开都会执行：读本地待传队列，把每条的重试计数 fail 清零（上次失败可能只是当时没网，
// 现在重新给机会），再延迟 800ms 触发一次 flushQueue 把遗留成绩补传上去。
// 这就是「没网络时成绩存本地待传队列、开梯子/恢复网络后自动补传」的完整闭环。
// ============================================================================
if (typeof window !== "undefined" && window.addEventListener) {
    // 匿名 load 回调（在浏览器整页 load 后调用一次，并延迟 800ms 启动队列）：
    // ① 读本地队列；② 把所有条目的 fail 重置为 0，给上次重试用尽的历史成绩新一轮机会；
    // ③ 保存回本地；④ 等 800ms 让首屏资源先加载，再触发 flushQueue 逐条补传。
    // @returns {void} 不返回数据；副作用是写 localStorage 并安排发送。Node 下 window 未定义，不注册此监听。
    window.addEventListener("load", () => {
        const q = loadQueue();
        // 匿名回调：it 是队列条目（normalizeEntry 重建的对象），把它的失败次数归零。重置后再 saveQueue 持久化，
        // 这样即使上次已用尽 3 次重试，页面重开后也能再次尝试；注意这会让超出本次会话的持久条目每次重开都重试。
        q.forEach(it => { it.fail = 0; });     // 清零重试计数，给历史成绩新一轮重试机会
        saveQueue(q);
        // 传函数引用 flushQueue，延时 800ms 调度；不在 load 当刻立即抢占首屏带宽。若队列为空会自行返回。
        setTimeout(flushQueue, 800);           // 等页面稳定后再补发，避免一进来抢带宽
    });
}

// ============================================================================
// 右上角轻提示 showToast(msg, ms)——不阻塞游戏的非模态提示，用于「上传失败稍后重试」等提醒
//   参数：msg —— 文案；ms —— 显示时长毫秒（默认 2600ms）。返回：无。
//   逻辑：复用已有浮层，首次调用时动态创建右上角浮层，文本 / 淡入淡出用 CSS transition。
// ============================================================================
/**
 * 在视口右上角展示非模态、不拦截点击的轻提示，到时长后淡出；用于上传重试用尽等不会打断游戏的提醒。
 * @param {string} msg 要显示的文本，写入 textContent，按纯文本显示而不是 HTML。
 * @param {number} [ms=2600] 保持可见多少毫秒后开始淡出（0 或省略时用默认 2600）。
 * @returns {void} 无返回值；副作用是在首次调用时向 body 追加 #rToast 浮层，之后复用并改文字/透明度与定时器。
 * 浮层只是界面提示，不改变上传状态；是否真的保留/重试由 flushQueue 的队列逻辑决定。
 */
function showToast(msg, ms) {
    ms = ms || 2600;                           // 默认显示 2.6 秒
    let box = document.getElementById("rToast"); // 复用已存在浮层
    if (!box) {
        // 首次调用：创建固定右上角、半透明黑底白字、圆角的浮层
        // cssText 一次写入内联样式：position:fixed 固定在视口；top/right 12px 不遮挡中央游戏区；
        // z-index:99999 高于页面内容；max-width:70vw 防窄屏溢出，padding/圆角/浅色字与全站紫黑主题一致；
        // transition:opacity .25s 让显示/淡出平滑；pointer-events:none 让提示不拦鼠标/触摸，游戏可继续操作。
        box = document.createElement("div");
        box.id = "rToast";
        box.style.cssText =
            "position:fixed;top:12px;right:12px;z-index:99999;max-width:70vw;" +
            "background:rgba(30, 25, 41,0.82);color:#FBF9FE;padding:10px 14px;border-radius:10px;" +
            "font-size:15px;line-height:1.4;box-shadow:0 4px 14px rgba(30, 25, 41,0.3);" +
            "transition:opacity .25s;pointer-events:none;font-family:Arial,sans-serif;";
        document.body.appendChild(box);
    }
    // 复用同一个浮层：更新文字（纯文本防注入）、把透明度设回 1（从 0 淡入）并清除上一次的隐藏定时器，
    // 避免连续提示时上一条的旧定时器提前把新提示隐藏。box._t 是挂在 DOM 节点上的自定义定时器编号。
    box.textContent = msg;                     // 写入文案
    box.style.opacity = "1";                   // 立即显示
    clearTimeout(box._t);                      // 清掉上一次隐藏定时器（连续提示不互相干扰）
    // 匿名回调：ms 毫秒后把 opacity 改为 0，由 transition 淡出；不删除浮层，下一次 showToast 可再次复用。
    box._t = setTimeout(() => { box.style.opacity = "0"; }, ms); // 到时淡出
}

// Node 单元测试入口（浏览器里 module 未定义，不会执行）
// 仅导出测试所需的纯函数/常量（sanitizeName、normalizeScore、normalizeEntry、GAME_LIMITS、MAX_NAME_CHARS、
// MAX_QUEUE_LEN）；docId、buildDoc、flushQueue、showToast 等未导出，require 时 window 未定义也不注册
// load 监听，所以测试不会发上传请求、读写本地队列或操作 DOM。
if (typeof module !== "undefined" && module.exports) {
    module.exports = { sanitizeName: sanitizeName, normalizeScore: normalizeScore, normalizeEntry: normalizeEntry, GAME_LIMITS: GAME_LIMITS, MAX_NAME_CHARS: MAX_NAME_CHARS, MAX_QUEUE_LEN: MAX_QUEUE_LEN };
}
