# 站长通行密钥 / 忘记密码 / 分权限 API Token（2026-12-31 初版；2027-01-02 扩展全量请求日志与全部站长业务 API，后端 `sec-20270102-1`）

> 实现范围：主站登录门（`index.html` + `login.js` + `passkey-client.js`）、站长中心（`owner/index.html` + `owner/owner.js` + `owner/owner-security.js` + `owner/api-tokens.js` + `owner/edge-log.js` + `owner/owner-security.css` + `owner/edge-log.css`）、后端（`maomao-admin-api/index.js`，当前构建 `sec-20270102-1`）。2027-01-02 起博客、公告、排行榜成绩、呼吸灯名单均经后端站长 API 读写，Token 覆盖全部有实际 UI 的站长业务能力。
> 当前真实状态见 §6；Firestore 规则仍是**仓库已改、待发布**，见 [`firestore-rules.md`](./firestore-rules.md)。

## 1. 账号规则（不按邮箱/昵称/头像/前端显示状态判定站长）
- 只有“本次用邮箱入口登录”且“账号 UID === 站长 UID”才进入通行密钥流程。后台 `POST /api/owner/passkeys/login/options` 用 Admin SDK 按邮箱查到账号后只比较 UID；普通账号/不存在/无通行密钥统一返回 `{mode:"password"}`。
- 普通账号邮箱+密码登录流程不变；Google/GitHub 登录（包括站长用第三方登录）不探测邮箱方式、不触发 WebAuthn。
- 站长在已注册通行密钥后，邮箱入口不显示密码框；主按钮为“使用通行密钥登录”，验证通过后用 Admin SDK 签发的同 UID Custom Token 调 `signInWithCustomToken`。不读、不传密码。
- 后端 Passkey 登录成功后，通过 `createCustomToken` 与 `setCustomUserClaims(uid, {ownerPasskey:true,email_verified:true})` 写入两条声明：
  - 后端 `isOwnerClaims` 认可 `ownerPasskey === true`（仍强制 UID），用于 Passkey-only 登录；
  - 前端 `MMOwner.isOwner` 与现有 Firestore `isOwner()` 继续识别 `email_verified === true`（Custom Token 不会自动继承账号的 `email_verified`，所以显式写入声明；`setCustomUserClaims` 让刷新后的 token 保留声明）。
  - Firestore 仓库规则 `isOwner()` 已改为“UID 匹配 +（`email_verified == true || ownerPasskey == true`）”，**该规则尚未发布**；发布前线上仍只认 `email_verified`。`setCustomUserClaims` 失败目前只记录错误日志、不阻断本次 Custom Token 签发；刷新后声明是否持久化需按 §6 验收。
- 站长尚未注册通行密钥的过渡阶段：后台返回 password，仍允许旧邮箱密码登录，用于首次进入安全设置注册；**代码不会自动移除 password provider**。
- 平台验证器缺失/浏览器不支持/取消/超时/失败：明确中文提示，不自动重试、不静默退回密码；验证通过前不写任何本地登录缓存。
- 提示文案写“系统验证（指纹/面容或设备 PIN，取决于设备）”，不承诺一定是指纹/面容。

## 2. 安全设置（`/owner/?tab=security`）
- 仅站长浏览器 Firebase ID Token 可调用 `/api/owner/passkeys`、注册、删除、移除密码等管理接口；`mm_owner_` API Token 与普通用户/匿名一律拒绝（Token 403）。
- 注册：`register/options`（`authenticatorAttachment:"platform"`、`residentKey:"preferred"`、`userVerification:"required"`）→ 浏览器 `navigator.credentials.create` → `register/verify`。服务端使用 SimpleWebAuthn 校验挑战、expectedOrigin、expectedRPID、userVerification，并二次核对 clientDataJSON 来源只允许 `https://maomaowang.top`（本地联调仅通过显式白名单 `WEBAUTHN_ORIGINS`）；`credentialId`/`publicKey` 以 base64url 保存。
- 挑战 5 分钟 TTL、一次消费：验证前先读并删除（生产用 Firestore 事务），失败/过期/错误来源/重放都不能复用；错误来源在调用验证库前拒绝。`owner_passkey_challenges` 只由 Admin SDK 访问，后端每 10 分钟清理过期挑战。
- 同一账号可注册多个；重复注册同一 credentialId 返回 409；`excludeCredentials` 带上已注册凭据（ID 必须是 `Uint8Array`；新版 `@simplewebauthn/server` 不再接受 base64url 字符串，否则会生成空 ID）让平台直接提示“已注册过”。
- **删除（2026-12-31 修正，`sec-20261231-4`）**：`delete/options` 生成 assertion challenge，`allowCredentials` 放该站长**任意已注册的通行密钥**，挑战仍绑定目标 `targetId`；`delete/verify` 按响应实际使用的 credentialId 找到并验证该凭据（UID、公钥、origin、RP ID、userVerification、计数），更新使用凭据的 counter/lastUsedAt，再删除目标。这样遗失在旧设备/旧密码管理器里的 key 也能删，不要求用目标凭据本身完成断言。删除最后一个且没有 Google/GitHub/密码备用时 409 防锁死。
- 移除站长邮箱密码：要求 ≥2 个通行密钥，或 1 个通行密钥 + Google/GitHub 备用；先页内危险确认 → 系统验证 → 后端 `updateUser(uid,{providersToUnlink:["password"]})` + `revokeRefreshTokens(uid)`；旧 ID Token 因 `requireOwner` 的 `checkRevoked=true` 复核而失效；前端成功后退出登录，用通行密钥重新登录。若 Firebase 报“唯一登录方式”一类错误，后端返回 409 并提示先绑定 Google/GitHub。
- 账号菜单（主站）对站长隐藏“解绑密码 / 修改密码 / 绑定邮箱”，并在 `login.js` 的 `unlinkProvider("password")`、`showBindEmail`、`showChangePassword`、`changePassword`、`linkEmail` 中拦截，统一指向安全设置。

## 3. 忘记密码
- 主站登录门密码框下方新增“忘记密码？”；注册模式或站长通行密钥模式下隐藏。
- `forgotPassword()`：校验邮箱 → `POST /api/auth/password-reset/check`：
  - 站长（按 UID）→ `eligible:false, reason:"owner"`；前端不发重置邮件并提示用通行密钥登录（站长没有忘记密码入口）。
  - 仅 Google/GitHub 账号 → `eligible:false, reason:"oauth"`；前端提示用原登录方式，不发邮件。
  - 普通账号 / 无密码 provider 的其他情况：普通账号 `eligible:true`，未知邮箱也为 `eligible:true`（不细分未注册）；前端调 `firebase.auth().sendPasswordResetEmail()`，无论 `auth/user-not-found` 还是成功都显示“如果该邮箱存在，已发送重置邮件，请查收（也看看垃圾箱）…”，避免邮箱枚举。
- 60 秒冷却（内存计时，按钮显示“重新发送（Ns）”）；`auth/too-many-requests` 提示稍后再试。
- 后端真实防线：站长完成真实通行密钥注册并确认可用后，由安全设置显式移除 password provider；移除后无法通过邮箱重置重新生成站长密码。**截至 2026-12-31 password provider 尚未移除**，属于有意保留的过渡状态，不要提前删除；仅限制前端/后端检查挡不住直接调用 Firebase SDK，移除 provider 才是强约束。

## 4. API Token（`/owner/?tab=tokens`）
### 数据与安全
- Firestore `owner_api_tokens`：`id/name/tokenHash(SHA-256)/scopes/createdAt/expiresAt/lastUsedAt/revokedAt`；绝不存明文。Token 形如 `mm_owner_` + 32 随机字节 base64url（明文只在创建响应返回一次）。
- `owner_api_audit`：每次已认证 Token 调用记录 `tokenId`、`uidTail`、`scope`、`action`、`allowed/reason`、`at`、`ip`；绝不记明文、请求体或 Authorization。`lastUsedAt` 最多每 60 秒写一次。
- 每 Token 300 次/分钟限频（单实例内存；超限 429 + Retry-After）；同时保留各路由 IP 限频。
- 管理接口（创建/列表/撤销/撤销全部/scopes）只接受站长浏览器 Firebase ID Token；`mm_owner_` Token 一律 403。登录辅助接口与 `/api/auth/password-reset/check` 也拒绝 API Token。
- 校验：名称 1–60 单行；scopes 非空、≤32、不重复、必须属于注册表；有效期默认 30 天、最长 365 天；`expiresAt` 必须是整数毫秒。
- 撤销：`DELETE /api/owner/api-tokens/:id` 写 `revokedAt`（幂等，保留审计）；`POST /api/owner/api-tokens/revoke-all` 撤销全部未撤销 Token。CORS 已允许 `GET,POST,DELETE,OPTIONS`，线上预检已核对（2026-12-31 修复过缺失 DELETE 的问题）。
- 系统只提供创建/列表/撤销/撤销全部；不提供改名、续期、修改 scope 的接口（避免越权修改；需要调整时撤销后重建）。

### Scope 清单（前后端共用）
- 后端 `OWNER_SCOPE_REGISTRY` 为唯一来源，前端从 `GET /api/owner/api-tokens/scopes` 获取，禁止前端自造 scope。共 **22 个**：**20 个可用 + 2 个未接入**（`/api/owner/api-tokens/scopes` 返回 `defaultSelected`）：
  - 全量请求日志：`owner:edgelog.read`（`POST /api/edge-log/list`、`POST /api/edge-log/stats`；含 IP/UA/Referer 等敏感数据，`defaultSelected:false`，Token 面板默认不勾选并显示「敏感 · 默认不勾选」）。
  - 博客：`owner:blog.read`（`POST /api/owner/blog/list`）、`owner:blog.write`（`POST /api/owner/blog/save`、`/delete`）。
  - 公告：`owner:announcement.read`（`POST /api/owner/announcement/get`）、`owner:announcement.write`（`POST /api/owner/announcement/save`）。
  - 排行榜成绩：`owner:scores.read`（`POST /api/owner/scores/list`）、`owner:scores.write`（`POST /api/owner/scores/upsert`、`/delete`、`/delete-player`）。
  - 呼吸灯名单：`owner:special.read`（`POST /api/owner/special/get`）、`owner:special.write`（`POST /api/owner/special/save`）。
  - 原有业务 scope：`owner:users.read`、`owner:feedback.read/.write`、`owner:visitlog.read/.write`、`owner:honeypot.read`、`owner:tts.read/.write`、`owner:nav.read/.write`、`owner:diag.read`。
  - **保持未接入（无实际后端写接口，面板禁选、标“暂未接入后端”）**：仅 `owner:users.write`、`owner:honeypot.write` 两个；现有后台没有对应写操作，不凭空造功能。Token 管理、Passkey、登录/登出/密码、普通用户接口、公开蜜罐诱饵写入是刻意保持 browser-only/公开的边界，不属于 Token 业务范围。
  - `owner:feedback.write` 只保护留言删除；`POST /api/feedback/send` 是普通登录用户接口，Token 不可调用。
- 所有现有可用站长业务接口均使用 `requireOwnerOrToken(scope)` 校验（含新增 13 个接口与 `/api/users`、`/api/feedback/list|delete`、`/api/honeypot/stats`、`/api/visit-log/list|stats|alerts|ip|delete|clear`、`/api/tts`、`/api/tts/progress|audio|lexicon`、`/api/prefs`、`/api/diag`、`/api/owner/nav`、`/api/owner/nav/read`）。浏览器站长 ID Token 不受 scope 限制；Token 只能按 scope 调用业务接口，缺 scope 403、撤销/过期/伪造 401；普通用户/游客/匿名拒绝。所有输入白名单/类型/长度/格式校验，写接口与只读查询均有限频；Token 调用/拒绝自动写 `owner_api_audit`。`firestore.rules` 未放宽，公开读路径与公开成绩上报维持原样。

### 面板
- 创建：名称、有效期（7/30/90/365 天，默认 30 天）、权限清单按只读/写入分组；默认只勾选 `defaultSelected !== false` 的可用只读 scope（`owner:edgelog.read` 等敏感权限默认不勾选，需手动勾选）；未接入 scope 禁选；全选可用时显示“等于站长全部业务功能，请谨慎保管”警告；创建按钮旁注明“管理员本人操作，无需审批”。
- 一次性明文：独立区域 + 警告 + 复制按钮 + “我已保存，关闭”；关闭或切走标签清空；不写 localStorage/sessionStorage/console；列表永不出现明文/哈希。
- 列表：名称、权限中文摘要、创建/有效期/最近使用/撤销时间、状态（有效/已撤销/已过期）；按名称、状态筛选；单个撤销、全部撤销均用 `MMDialog.confirm` 危险确认，取消不发请求；不使用原生 alert/confirm/prompt、不引入 emoji。

## 5. 部署顺序与回滚注意
1. 后端当前构建 `sec-20270102-1`（全量请求日志与站长内容管理 API）；前端当前收口：`sw.js` `maomao-v168`、`main.js?v=73`、`site-config.js?v=12`、`js/mm-transitions.js?v=6`、`site-shell.js?v=37`、`owner/owner.js?v=21`、`owner/owner.css?v=8`、`owner/owner-nav.js?v=7`、`owner/owner-admin.css?v=6`、`owner/api-tokens.js?v=2`、`owner/edge-log.js?v=1`、`owner/edge-log.css?v=1`、`blog/blog-admin.js?v=5`。Render 自动 `npm install` 安装现有依赖（本次未新增依赖）；全量请求日志使用 Render 环境变量 `CLOUDFLARE_AE_API_TOKEN`（仅 Account → Account Analytics → Read）、`CLOUDFLARE_ACCOUNT_ID`、可选 `CLOUDFLARE_AE_DATASET`（只写名称，值不进入前端或仓库；缺失时接口返回 503 未配置提示）。
2. **真实状态（据项目记录）**：站长已确认 Passkey 登录恢复、可进入站长中心（`sec-20261231-3` 修复后）；旧通行密钥删除修复（`2cbafad` / `sec-20261231-4`）已部署，但站长是否删除成功**尚未确认**；站长邮箱密码 provider **仍未移除**。
3. 站长下一步：在「安全设置」用另一把 Passkey 删除旧 key 并确认列表；注册第二个 Passkey 或绑定 Google/GitHub 备用；再执行“移除站长邮箱密码登录”并完成系统验证；验证仅 Passkey 登录、刷新/重登、Google/GitHub 备用、旧会话失效、站长中心直写 Firestore；随后由有权限者在 Firebase 控制台发布 Firestore 规则（见 [`firestore-rules.md`](./firestore-rules.md)）。
4. Token 创建/使用不影响站长浏览器 ID Token 与普通用户流程；如怀疑 Token 泄露，立即撤销单个或全部。**不要**在未验证前自动移除 password provider 或删除站长通行密钥。

## 6. 测试与真实验收状态
### 2027-01-02 增量验证（全量请求日志 + 站长内容管理 API + Token 全覆盖）
- 自动测试：后端 `owner-auth.test.js` 20/20 通过（新增全量请求日志筛选/分页/采样/503/注入拒绝/上游失败/认证矩阵，以及博客、公告、排行榜成绩、呼吸灯的读写、校验与 scope 边界；`npm test` 全量 64/64 通过）。前端 `owner-edge-log.test.cjs` 4/4 通过（面板懒加载/筛选/分页/采样/空/403/503/XSS 文本化；普通/未登录不请求；文章保存/删除与公告保存走 API 且字段白名单；排行榜管理页读成绩/呼吸灯、添加成绩、保存名单走 API）；`owner-auth-v17.test.cjs` 10/10（含 `owner:edgelog.read` 默认不勾选、敏感标记、其余只读默认勾选）；`dialog-public-v16.test.cjs` 5/5、`registry-consumers.test.cjs` 5/5、`visit-log-v20.test.cjs` 5/5、`build-blog-v19.test.cjs` 3/3。
- 线上核对（2027-01-02，部署后）：`GET https://maomao-admin-api.onrender.com/api/health` 返回 `{"ok":true,"build":"sec-20270102-1"}`；未授权 `POST /api/edge-log/list`、`/api/edge-log/stats`、`/api/owner/blog/list`、`/api/owner/announcement/get`、`/api/owner/scores/list`、`/api/owner/special/get` 均返回 401；无效 API Token 调 `/api/edge-log/list` 返回 401「API Token 无效」；`OPTIONS /api/edge-log/list` 预检 204，允许 `GET,POST,DELETE,OPTIONS` 与 `Authorization,Content-Type`。线上 `/owner/?tab=requests` 已加载 `owner.js?v=20`、`owner-nav.js?v=6`、`api-tokens.js?v=2`、`edge-log.js?v=1`、`edge-log.css?v=1`，且不再加载 `firebase-firestore-compat.js`；`blog-admin.js?v=5` 使用 `/api/owner/blog/delete`，`games/admin.html` 使用 `maomao-admin-api.onrender.com` 与 `/api/owner/scores/list`，无 `FS_BASE`；`/blog/` 引用 `blog-admin.js?v=5`。
- 待站长本人验收：在 `/owner/?tab=tokens` 创建带 `owner:edgelog.read`（及按需内容管理 scope）的 API Token，真实调用 `/api/edge-log/list`、`/api/edge-log/stats` 与内容管理读写接口；验证缺 scope 403、撤销后 401。Token 明文不写入聊天、日志或仓库。

### 自动测试
- 后端 `test/owner-auth.test.js`（15 项，2026-12-31 本轮 `npm test` 实跑 15/15 通过；后端全量 59/59）：scope 注册表、注册成功/失败/错误来源/过期/重放、邮箱探测不泄露细分、登录成功签发同 UID Custom Token 与 `ownerPasskey/email_verified` 声明、删除前二次验证、任意站长通行密钥授权删除遗失 key、最后一个登录方式保护、移除密码前置条件/验证/撤销旧会话、旧 ID Token `checkRevoked`、忘记密码检查、Token 创建/列表/明文只一次、哈希存储、审计不含明文、撤销/过期/伪造/普通/游客/无 token、全部站长接口 scope 矩阵、Token 不能调用管理/登录接口、CORS DELETE 预检。
- 前端 `games/test/owner-auth-v17.test.cjs`（10 项 Playwright，2026-12-31 本轮实跑 10/10 通过）：登录门站长/普通/取消/无平台验证器/Google·GitHub 回归、忘记密码普通/站长/OAuth/未知/冷却、站长中心登录卡（passkey 与过渡密码）、安全设置注册/删除/再注册/移除密码/取消/无平台、Token 面板默认只读/禁选/警告/一次性明文/复制/清空、匿名游客只显示“游客/未登录”空态不显示绑定/改密入口/筛选/撤销取消与确认/全部撤销；另含注册验证邮件失败也先 signOut 的回归。
- Firestore 规则单测（新增 `scripts/test-firestore-rules.cjs`，Firebase Emulator）：**34/34 PASS**（2026-12-31 本地实跑）。覆盖 email_verified 与 ownerPasskey 双通道、普通用户/其它 UID/空通道拒绝、tictactoe/chess 成绩、非法字段/范围、special 公开读、visit_logs/owner_* 客户端拒绝、博客草稿/发布权限。运行方式见 [`firestore-rules.md`](./firestore-rules.md)。

### 真实环境验证（2026-12-31 记录）
- 线上 `GET https://maomao-admin-api.onrender.com/api/health` 返回 build `sec-20261231-4`；线上 `/owner/` 加载 `owner.js?v=19`、`owner-nav.js?v=5`、`owner-security.js?v=1`、`api-tokens.js?v=1`、`passkey-client.js?v=1`；`/sw.js` 为 `maomao-v166`；2026-12-31 部署后实测主页 `site-shell.js?v=37`、`main.js?v=71`，页脚探针 `HEAD /status.json` 返回 200 且显示“站点：在线”。
- Passkey 登录：项目记忆记录站长已确认真实指纹登录成功；allowCredentials/excludeCredentials 非空修复并部署。该记录不等于所有设备矩阵通过。
- API Token：有记录的真实站长 Token 只读调用 9 个业务接口均 200，`/api/owner/api-tokens`、`/api/owner/passkeys` 等管理接口 403；站长撤销后 `/api/users`、`/api/diag` 返回 401；**写接口、全部撤销、过期及 Token 管理 UI 全流程未做真实线上验收**（本次只读盘点未重放）。

### 仍未验证 / 需站长确认
- 旧通行密钥删除最终结果（列表是否减少、旧 key 是否失效）；站长密码 provider 移除后的真实登录；Google/GitHub 备用进入；旧会话是否全部失效；Passkey-only 下 `setCustomUserClaims` 刷新/重登与 Firestore 直写；发布后的 ownerPasskey 规则。
- 普通账号真实邮箱登录与重置邮件送达；API Token 写 scope/过期/全部撤销/管理 UI；真实设备多平台验证器。
- 2027-01-02 新增：真实站长 API Token 调用全量请求日志查询与内容管理读写接口、缺 scope 403、撤销后 401；真实站长浏览器访问 `/owner/` 全量请求面板并看到真实日志。
- 本地后端用 mock SimpleWebAuthn/firebase-admin 验证路由与协议参数；本地规则单测用 Emulator 无签名 JWT（不是线上）。真实密码学验签与 Firebase Admin 调用仍以生产记录为准。
