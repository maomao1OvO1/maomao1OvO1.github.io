# Firestore 规则测试用例（2026-12-31 已运行 Emulator；含线上公告回归）

> **2026-12-31 状态**：本机 Linux 环境已安装 Firebase CLI `16.0.1`（需 Java 25，已安装 OpenJDK 25）与 Firestore Emulator；新增依赖无关脚本 `scripts/test-firestore-rules.cjs` 并实跑 **34 PASS / 0 FAIL**。运行：`firebase emulators:exec --only firestore --project demo-maomao --config firebase.json "node scripts/test-firestore-rules.cjs"`（只连接 `127.0.0.1:8089` + `demo-maomao`，不会连真实 Firestore）。
>
> 本文件保留人工用例（#1–#39 及 2026-12-31 ownerPasskey 补充）与历史真实线上回归记录；**规则的线上发布状态仍未改变（最近发布 2026-12-25），仓库改动待发布**，见 [firestore-rules.md](./firestore-rules.md)。2026-12-26 ~ 2026-12-27 未改规则；2026-12-28 新增 `visit_logs` 显式拒绝（未发布）与井字棋 `tictactoe` 白名单（未发布，见 #36–#39）；2026-12-31 新增 `ownerPasskey` 通道与 owner_* 显式拒绝（未发布，见文末）。

| # | 操作 | 期望 |
|---|------|------|
| 1 | 未登录读取 `scores/{id}` / `special/{id}` | 允许（排行榜/站长名单公开只读） |
| 2 | 任意人 create `scores/x`，`game=2048, score=100, name=毛毛, ts=Date.now()` | 允许 |
| 3 | create `scores/x`，额外字段 `admin:true` | 拒绝（hasOnly） |
| 4 | create `scores/x`，`game="evil"` | 拒绝（白名单） |
| 5 | create `scores/x`，`score=-1` 或 `score=99999999999` 或 `score=1.5` | 拒绝（范围/整数） |
| 6 | create `scores/x`，`name` 24 个字符 | 允许；25 个字符拒绝 |
| 7 | create `scores/x`，`snake score=401` | 拒绝（每游戏上限） |
| 8 | update `scores/x`，把 `name` 改成别人 | 规则只约束字段值，无法证明改名者是本人；见风险说明 |
| 9 | 未登录 create/update/delete `scores/x` | create/update 允许（公开上报设计）；delete 拒绝 |
| 10 | 站长（isOwner）delete `scores/x` / write `special/x` | 允许 |
| 11 | 非站长 write `special/x` 或 `contact_messages/x` | 拒绝 |
| 12 | 任意客户端读 `contact_messages` / `tts_lexicon` / `tts_prefs` / 用户集合 | 拒绝（前端只走 Admin API / 无直读） |

**应用前需确认**：前端目前只直读 `scores`、`special/vips`，直写 `scores`（`games/report.js`）；留言、用户、TTS 词表、偏好都经 `maomao-admin-api`（Admin SDK 绕过规则）。若还有未列出的客户端查询，需要逐个加最小规则，避免排行榜/登录/留言被打断。


## 公告 `site_announcement/current` 案例（2026-12-24 补充）

| # | 操作（站长已登录且 emailVerified） | 期望 |
|---|------|------|
| 13 | 写当前公告，字段仅 enabled/id/text/pages/updatedAt（无 link/linkText） | 允许 |
| 14 | 写 `link="https://www.dizzylab.net"`、`linkText="dizzylab"` | 允许（完整 URL 匹配） |
| 15 | 写 `link="/blog/"`、`linkText="博客"` | 允许（站内路径匹配） |
| 16 | 写 `link=""`（空字符串） | 允许（size==0 分支） |
| 17 | 写 `link="javascript:alert(1)"` | 拒绝（非法前缀） |
| 18 | 写 `link="https://www.dizzylab.net/a b"`（含空格） | 拒绝（规则 `[^ ]*`） |
| 19 | 写 501 字符的 link | 2026-12-25 起允许（长度上限取消；仍受 Firestore 单文档大小限制） |
| 20 | 写 41 字符的 linkText | 2026-12-25 起允许（长度上限取消） |
| 21 | 写合法 link，但不提供 linkText | 允许（linkText 可选） |
| 22 | 非站长/未登录写公告 | 拒绝（isOwner） |
| 23 | 写额外字段（如 admin:true） | 拒绝（hasOnly） |
| 24 | 缺少/非 timestamp 的 updatedAt | 拒绝 |

线上回归（2026-12-24 23:43–23:45）：13、14、15、21 保存成功；17 经 UI 被客户端拒绝、绕过 UI 直写被规则拒绝；22 临时非站长账号直写被拒绝；测试后公告精确恢复原字段。


## 2026-12-25 多链接/取消字数限制补充

| # | 操作（站长已登录且 emailVerified） | 期望 |
|---|------|------|
| 25 | 写 396 字公告 text | 允许（text 仅 string，无 300 上限） |
| 26 | 写 `links` 为 4 条 `{url,text}` | 允许（list；数量不设上限） |
| 27 | 写 `links: []` | 允许 |
| 28 | 写 `links` 且同时写 `link`/`linkText` 首条镜像 | 允许（旧字段仍可选） |
| 29 | 旧文档只有 `link`/`linkText`、没有 `links` | 允许；前台/owner 读取兼容为一条 |
| 30 | 写超过 500 字的合法 `links[].url` / 超 40 字 `links[].text` | 规则只检查 `links is list`，允许；元素级格式由站长前端校验 |
| 31 | 非站长/未登录写公告 | 拒绝（isOwner） |
| 32 | 写非法 legacy `link="javascript:alert(1)"` | 拒绝（旧字段 URL 正则仍保留） |
| 33 | 写额外字段 `admin:true` | 拒绝（hasOnly） |
| 34 | `links` 写成 string 而非 list | 拒绝 |
| 35 | 写 0 字 text / 空链接行 | 前端忽略空 URL；规则允许空 text 字符串 |

线上回归（2026-12-25）：25–29、30 的 links 保存成功；32/31 被拒绝；`links` 元素格式不是规则校验范围（Firestore Rules 不能遍历 list），由 `/owner/` 前端负责。各轮完整回归记录见 [`docs/归档-文档长文.md`](./归档-文档长文.md) 第七节。


## 2026-12-26 ~ 2026-12-27：规则未改

- 2026-12-26 公告分级（`urgent-` 前缀）、第二轮安全加固、第三轮留言箱蜜罐（`company_url`）、第四轮 `honeypot_events`、2026-12-27 站长后台重做，**都没有修改 `firestore.rules`**，也没有写入生产 Firestore 测试数据；公告分级仍然编码在 `id` 前缀，不写 `level`。
- 当前线上规则与发布状态见 [firestore-rules.md](./firestore-rules.md)；截至 2026-12-30 emulator 未运行，2026-12-31 已安装并运行（见文末），此前“规则单测仍待补”的状态已结束。

## 2026-12-28：井字棋 `tictactoe` 白名单（仓库已改，未发布、未运行 emulator）

| # | 操作 | 期望 |
|---|------|------|
| 36 | 任意（未登录）create `scores/x`，`game="tictactoe", score=0, name="测试名", ts=Date.now()` | 允许（白名单 + 0..1000000 范围） |
| 37 | create `scores/x`，`game="tictactoe", score=1000000` / `score=1000001` | 后者拒绝（上限 1000000） |
| 38 | create `scores/x`，`game="tictactoe"` 且 `score=-1` / `1.5` / `"3"` / 额外字段 | 全部拒绝（非负整数、类型、字段 hasOnly） |
| 39 | create `scores/x`，额外字段 `admin=true` 或 `game="evil"` | 拒绝（hasOnly / gameOk） |

说明：以上是规则文件改后的预期；**尚未发布到线上**，也未创建测试账号或写入测试分数。发布后按 [firestore-rules.md](./firestore-rules.md) 的待发布步骤回读并验证。前端只上报人机模式玩家累计胜场（`reportScore("tictactoe", wins)`），但规则层仍只验证字段形状与范围，不能证明分数真实。


## 2026-12-31：`ownerPasskey` 通道、owner_* 显式拒绝与 Emulator 实跑

`isOwner()` 仓库版本允许两条通道：`request.auth.token.email_verified == true`（旧通道）或 `request.auth.token.ownerPasskey == true`（仅后端 WebAuthn 登录后写入 Custom Token/自定义声明）；两者都必须 `request.auth.uid` 等于站长 UID。**规则只改在仓库，尚未发布线上**。

| # | 操作（token 声明） | 期望 | Emulator 结果 |
|---|------|------|------|
| 40 | 站长 email_verified=true 写 `site_announcement/current` | 允许 | 200 PASS |
| 41 | 站长 email_verified=false + ownerPasskey=true 写公告 | 允许 | 200 PASS |
| 42 | 普通用户 email_verified=true 写公告 | 拒绝 | 403 PASS |
| 43 | 站长两条通道都为 false | 拒绝 | 403 PASS |
| 44 | 其它 UID 带 ownerPasskey=true 写公告 | 拒绝（UID 不匹配） | 403 PASS |
| 45 | ownerPasskey 写 `special/x` / 读公开 `special` | 写允许 / 公开读允许 | 200 PASS |
| 46 | tictactoe 合法成绩公开写 / chess 合法成绩公开写 | 允许 | 200 PASS |
| 47 | 未知游戏 / tictactoe 1,000,001 / 额外字段 | 拒绝 | 403 PASS |
| 48 | 普通用户删除成绩 / ownerPasskey 删除成绩 | 拒绝 / 允许 | 403 / 200 PASS |
| 49 | ownerPasskey 读或写 `visit_logs` / `owner_passkeys` / `owner_passkey_challenges` / `owner_api_tokens` / `owner_api_audit` | 全部拒绝（仅 Admin SDK） | 全 403 PASS |
| 50 | ownerPasskey 写未发布博客草稿 / 未登录读草稿 / 发布后未登录读 | 允许 / 拒绝 / 允许 | 200 / 403 / 200 PASS |
| 51 | 博客非法字段（多余字段） | 拒绝 | 403 PASS |

- 脚本 `scripts/test-firestore-rules.cjs` 对未登录/普通用户/站长/其它 UID 都只使用 Firebase Emulator 接受的无签名 JWT；输出只显示 PASS/FAIL 名称，不显示 Token、邮箱或 UID。Emulator 每次由 `emulators:exec` 新建，不触碰真实 Firestore。
- 发布后的真实回归仍必须做：真实站长分别用 email_verified（密码/Google/GitHub）与 ownerPasskey（Passkey-only）写公告/博客/呼吸灯；未登录与普通用户被拒；tictactoe 真实游戏成绩写入。**不要向真实 `scores` 写测试成绩**。
