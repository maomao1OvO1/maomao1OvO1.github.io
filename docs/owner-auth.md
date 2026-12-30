# 站长通行密钥 / 忘记密码 / 分权限 API Token（2026-12-31）

> 实现范围：主站登录门（`index.html` + `login.js` + `passkey-client.js`）、站长中心（`owner/index.html` + `owner/owner.js` + `owner/owner-security.js` + `owner/api-tokens.js` + `owner/owner-security.css`）、后端（`maomao-admin-api/index.js`，构建 `sec-20261231-1`）。

## 1. 账号规则（不按邮箱/昵称/头像/前端显示状态判定站长）
- 只有“本次用邮箱入口登录”且“账号 UID === 站长 UID”才进入通行密钥流程。后台 `POST /api/owner/passkeys/login/options` 用 Admin SDK 按邮箱查到账号后只比较 UID；普通账号/不存在/无通行密钥统一返回 `{mode:"password"}`。
- 普通账号邮箱+密码登录流程不变；Google/GitHub 登录（包括站长用第三方登录）不探测邮箱方式、不触发 WebAuthn。
- 站长在已注册通行密钥后，邮箱入口不显示密码框；主按钮为“使用通行密钥登录”，验证通过后用 Admin SDK 签发的同 UID Custom Token 调 `signInWithCustomToken`。不读、不传密码。
- 站长尚未注册通行密钥的过渡阶段：后台返回 password，仍允许旧邮箱密码登录，用于首次进入安全设置注册；**代码不会自动移除 password provider**。
- 平台验证器缺失/浏览器不支持/取消/超时/失败：明确中文提示，不自动重试、不静默退回密码；验证通过前不写任何本地登录缓存。
- 提示文案写“系统验证（指纹/面容或设备 PIN，取决于设备）”，不承诺一定是指纹/面容。

## 2. 安全设置（`/owner/?tab=security`）
- 仅站长浏览器 Firebase ID Token 可调用 `/api/owner/passkeys`、注册、删除、移除密码等管理接口；`mm_owner_` API Token 访问这些接口一律 403。
- 注册：`register/options`（`authenticatorAttachment:"platform"`、`residentKey:"preferred"`、`userVerification:"required"`）→ 浏览器 `navigator.credentials.create` → `register/verify`。服务端使用 SimpleWebAuthn 校验挑战、expectedOrigin、expectedRPID、userVerification，并二次核对 clientDataJSON 来源只允许 `https://maomaowang.top`（本地联调需显式 `WEBAUTHN_ORIGINS`）。
- 挑战 5 分钟 TTL、一次消费：验证前先读并删除（生产用 Firestore 事务），失败/过期/错误来源/重放都不能复用；错误来源在调用验证库前拒绝。
- 同一账号可注册多个；重复注册同一 credentialId 返回 409；`excludeCredentials` 带上已注册凭据让平台直接提示“已注册过”。
- 删除：先 `delete/options` 生成只允许目标凭据的 assertion challenge → 系统验证 → `delete/verify` 才删除。删除最后一个且没有 Google/GitHub/密码备用时 409 防锁死。
- 移除站长邮箱密码：要求 ≥2 个通行密钥，或 1 个通行密钥 + Google/GitHub 备用；先页内危险确认 → 系统验证 → 后端 `updateUser(uid,{providersToUnlink:["password"]})` + `revokeRefreshTokens(uid)`；旧 ID Token 因 `requireOwner` 的 `checkRevoked=true` 复核而失效；前端成功后退出登录，用通行密钥重新登录。
- 账号菜单（主站）对站长隐藏“解绑密码 / 修改密码 / 绑定邮箱”，并在 `login.js` 的 `unlinkProvider("password")`、`showBindEmail`、`showChangePassword`、`changePassword`、`linkEmail` 中拦截，统一指向安全设置。

## 3. 忘记密码
- 主站登录门密码框下方新增“忘记密码？”；注册模式或站长通行密钥模式下隐藏。
- `forgotPassword()`：校验邮箱 → `POST /api/auth/password-reset/check`：
  - 站长（按 UID）→ `eligible:false, reason:"owner"`；前端不发重置邮件并提示用通行密钥登录（站长没有忘记密码入口）。
  - 仅 Google/GitHub 账号 → `eligible:false, reason:"oauth"`；前端提示用原登录方式，不发邮件。
  - 普通账号 / 无密码 provider 的其他情况：普通账号 `eligible:true`，未知邮箱也为 `eligible:true`（不细分未注册）；前端调 `firebase.auth().sendPasswordResetEmail()`，无论 `auth/user-not-found` 还是成功都显示“如果该邮箱存在，已发送重置邮件，请查收（也看看垃圾箱）…”，避免邮箱枚举。
- 60 秒冷却（内存计时，按钮显示“重新发送（Ns）”）；`auth/too-many-requests` 提示稍后再试。
- 后端真实防线：站长完成真实通行密钥注册并确认可用后，由安全设置显式移除 password provider；移除后无法通过邮箱重置重新生成站长密码。**在站长执行移除前，password provider 按部署顺序仍存在，属于有意保留的过渡状态，不要提前删除。**

## 4. API Token（`/owner/?tab=tokens`）
### 数据与安全
- Firestore `owner_api_tokens`：`id/name/tokenHash(SHA-256)/scopes/createdAt/expiresAt/lastUsedAt/revokedAt`；绝不存明文。Token 形如 `mm_owner_` + 32 随机字节 base64url（明文只在创建响应返回一次）。
- `owner_api_audit`：每次已认证 Token 调用记录 `tokenId`、`uidTail`、`scope`、`action`、`allowed/reason`、`at`、`ip`；绝不记明文、请求体或 Authorization。`lastUsedAt` 最多每 60 秒写一次。
- 每 Token 300 次/分钟限频（单实例内存；超限 429 + Retry-After）；同时保留各路由 IP 限频。
- 管理接口（创建/列表/撤销/撤销全部/scopes）只接受站长浏览器 Firebase ID Token；`mm_owner_` Token 一律 403。登录辅助接口与 `/api/auth/password-reset/check` 也拒绝 API Token。
- 校验：名称 1–60 单行；scopes 非空、≤32、不重复、必须属于注册表；有效期默认 30 天、最长 365 天；`expiresAt` 必须是整数毫秒。
- 撤销：`DELETE /api/owner/api-tokens/:id` 写 `revokedAt`（幂等，保留审计）；`POST /api/owner/api-tokens/revoke-all` 撤销全部未撤销 Token。

### Scope 清单（前后端共用）
- 后端 `OWNER_SCOPE_REGISTRY` 为唯一来源，前端从 `GET /api/owner/api-tokens/scopes` 获取，禁止前端自造 scope。21 个：
  - 有实际接口：`owner:users.read`、`owner:feedback.read/.write`、`owner:visitlog.read/.write`、`owner:honeypot.read`、`owner:tts.read/.write`、`owner:nav.read/.write`、`owner:diag.read`。
  - **明确不覆盖（无后端接口，面板禁选、标“暂未接入后端（本次不覆盖）”）**：`owner:users.write`、`owner:honeypot.write`、`owner:scores.read/.write`、`owner:special.read/.write`、`owner:blog.read/.write`、`owner:announcement.read/.write`。这些功能目前仍是站长浏览器直读/直写 Firestore；没有为 Token 新增直写规则，也没有放宽任何 Firestore 规则。
  - `owner:feedback.write` 只保护留言删除；`POST /api/feedback/send` 是普通登录用户接口，Token 不可调用。
- 所有现有站长业务接口已迁移到 `requireOwnerOrToken(scope)`（`/api/users`、`/api/feedback/list|delete`、`/api/honeypot/stats`、`/api/visit-log/list|stats|alerts|ip|delete|clear`、`/api/tts`、`/api/tts/progress|audio|lexicon`、`/api/prefs`、`/api/diag`、`/api/owner/nav`、`/api/owner/nav/read`）。浏览器站长 ID Token 不受 scope 限制；Token 必须包含接口 scope，缺失 403、无效/撤销/过期 401。

### 面板
- 创建：名称、有效期（7/30/90/365 天，默认 30 天）、权限清单按只读/写入分组；默认只勾选可用只读 scope；未接入 scope 禁选；全选可用时显示“等于站长全部业务功能，请谨慎保管”警告；创建按钮旁注明“管理员本人操作，无需审批”。
- 一次性明文：独立区域 + 警告 + 复制按钮 + “我已保存，关闭”；关闭或切走标签清空；不写 localStorage/sessionStorage/console；列表永不出现明文/哈希。
- 列表：名称、权限中文摘要、创建/有效期/最近使用/撤销时间、状态（有效/已撤销/已过期）；按名称、状态筛选；单个撤销、全部撤销均用 `MMDialog.confirm` 危险确认，取消不发请求；不使用原生 alert/confirm/prompt、不引入 emoji。

## 5. 部署顺序与回滚注意
1. 先部署后端 `sec-20261231-1`（Render 自动 `npm install` 安装 `@simplewebauthn/server@^9.0.3`；`WEBAUTHN_RP_ID` 默认 `maomaowang.top`、`WEBAUTHN_ORIGINS` 默认 `https://maomaowang.top`，生产不需额外环境变量）。
2. 部署前端并清 SW 缓存（`maomao-v163`）；站长用旧邮箱密码登录过渡，进入「安全设置」注册至少一个、建议两个通行密钥；用邮箱入口实际登录一次验证通行密钥成功。
3. 满足条件后由站长在「安全设置」点击“移除站长邮箱密码登录”并完成系统验证；**不要在此之前移除 Firebase password provider**，否则可能锁死。
4. Token 创建/使用不影响站长浏览器 ID Token 与普通用户流程；如怀疑 Token 泄露，立即撤销单个或全部。

## 6. 本次测试（本地，无真实凭据）
- 后端 `test/owner-auth.test.js`（13 项）：scope 注册表、注册成功/失败/错误来源/过期/重放、邮箱探测不泄露细分、登录成功签发同 UID Custom Token、删除前二次验证与最后一个保护、移除密码前置条件/验证/撤销旧会话、旧 ID Token `checkRevoked`、忘记密码检查、Token 创建/列表/明文只一次、哈希存储、审计不含明文、撤销/过期/伪造/普通/游客/无 token、全部站长接口 scope 矩阵、Token 不能调用管理/登录接口。全部通过；原 5 个后端测试文件回归通过。
- 前端 `games/test/owner-auth-v17.test.cjs`（8 项 Playwright）：登录门站长/普通/取消/无平台验证器/Google·GitHub 回归、忘记密码普通/站长/OAuth/未知/冷却、站长中心登录卡（passkey 与过渡密码）、安全设置注册/删除/再注册/移除密码/取消/无平台、Token 面板默认只读/禁选/警告/一次性明文/复制/清空/筛选/撤销取消与确认/全部撤销。全部通过。
- 未验证项：真实浏览器平台验证器（Windows Hello / Android 锁屏）与真实 https 线上通行密钥登录、真实 Firebase Custom Token、真实 Render 部署后密码 provider 移除（需站长本人操作）；本地后端用 mock SimpleWebAuthn/firebase-admin 验证路由与协议参数，密码学验签由 `@simplewebauthn/server` 在生产执行。需站长真实注册并确认后再执行第 3 步移除密码。
