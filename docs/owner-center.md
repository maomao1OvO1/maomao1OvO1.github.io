# 站长中心使用说明

> 本文件说明站长中心**现行**用法与关键约定；历次改版记录（2026-12-24 ~ 2026-12-27 手机端的版本号、验证轮次与改动细节）已归档到 [`docs/归档-文档长文.md`](./归档-文档长文.md) 第三节，原文保留。
> 文中 `?v=`、`SW maomao-vNNN`、`tts-web-vNN` 是各轮编写时的值；**当前版本以根目录 README、`sw.js` 的 `CACHE_NAME` 与 `main.js` 的注册地址为准**。2027-01-03 当前值：`sw.js` `maomao-v169`、`main.js?v=74`、`site-config.js?v=13`、`js/mm-transitions.js?v=7`、`site-shell.js?v=37`、`owner/visit-log.js?v=5`、`owner/owner.js?v=21`、`owner/owner-nav.js?v=7`、`owner/owner.css?v=8`、`owner/owner-admin.css?v=6`、`owner/owner-security.js?v=1`、`owner/api-tokens.js?v=2`、`owner/edge-log.js?v=1`、`owner/edge-log.css?v=1`、`owner/passkey-client.js?v=1`、`blog/blog-admin.js?v=5`。

## 2027-01-02 · 界面改版（小游戏大厅 / 站长导航 / 站长总览）

### 小游戏大厅（`/games.html`）与首页入口
- **统一网格**：13 张卡集中在限宽 1100px 内容区（`.mm-container` 最大 1132px 含左右 16px 内边距），桌面 5 列（5/5/3，最后一行居中）、平板 ≤900px 3 列、手机 ≤600px 2 列、超窄 ≤350px 1 列；卡片间距 10px、等宽等高（桌面 106px、平板 102px、手机 98px），图标 40/34/30px 统一，标题单行、简介固定两行、模式徽章单行不换行不裁切。
- **分类与筛选**：三组分类仍保留在 DOM（`.mm-games-cat` / `data-category` / `h3` 计数 / 说明，供筛选、读屏与静态/浏览器测试读取），视觉上用 `display:contents` 把分类与内部网格展平进同一容器；分类标题仅读屏可见（不占行），筛选条仍显示「全部 13 / 棋类对弈 6 / 桌面聚会 2 / 休闲单机 5 / 只看可联机 8」。筛选到棋类（6 款）时桌面改 3 列 × 2 行排满，其余筛选沿用统一网格；`#mini-games` 锚点、卡片数量/顺序/名称/图标/简介/模式徽章/链接、塔防《共鸣之塔》与排行榜入口全部保留，数据仍只来自 `games/game-registry.js`（静态 HTML 为无 JS 兜底）。
- **首页小游戏入口**：`index.html` 内联样式只作用于 `#games`：同样 5/3/2/1 列、10px 间距、最后一行居中（13 = 5 + 5 + 3）、悬停不位移、键盘焦点清晰；13 张静态卡片与链接未改。

### 站长后台导航（`owner/owner-nav.js` + `owner/owner-admin.css`）
- **五组重排**：总览（总览）/ 内容（文章、公告）/ 互动与用户（留言、用户与玩家、排行榜）/ 数据与安全（蜜罐、访问记录、全量请求）/ 系统（安全设置、API Token）。`NAV_ITEMS` 的 11 项 key 与 href 不变，`NAV_GROUPS` 只负责视觉分组；组间有细分隔线 + 10px 间距，每组上方为小号分组标签。
- **统一规格**：所有按钮高 40px、水平内边距 10px、圆角 10px、字号 13.5px、文字单行不换行，激活态仍为紫色胶囊；桌面单行展示，≤980px 首行保留标题与「左右滑动查看更多 →」提示，分组区横向滚动且页面不横向溢出。所有引用页（`/owner/`、`owner/honeypot.html`、`games/admin.html`、`games/users.html`、`games/allplayers.html`、`games/contact-manager.html`）统一使用 `owner-admin.css?v=6`、`owner-nav.js?v=7`；`OwnerAdminNav.items/setActive/markRead` 接口与未登录/普通用户不显示规则保持不变。

### 站长总览（`#tabOverview`）
- **紧凑标题栏**：标题「一眼看清，再动手」+ 一句说明，右侧只保留「最后更新：HH:mm:ss」（`#ovUpdatedAt`，四块数据全部结束即更新）与「刷新总览」按钮，不再放一排占宽大按钮；原写新文章/改公告/看留言快捷键移到对应状态块底部（重复的 `ovNewPostBtn2` 已合并移除，其余原 id 保留）。
- **KPI 状态行**：4 个等高紧凑状态块（桌面 1 行 4 列 ≤1020px 2 列 ≤340px 1 列）：文章（总数 + 已发布/草稿 + 最近修改）、当前公告（大号启用状态 `#ovAnnEnabled` + 级别徽章 + 范围/链接数/更新时间）、留言（总数 `#ovMsgNum` + 最近一条时间）、蜜罐（累计/今日 + 最近一次摘要）；底部短按钮统一 44px 高对齐。
- **下方内容区**：桌面 3 张等高内容卡（≤1020px 公告正文占一整行、留言/蜜罐两列；≤620px 单列）：当前公告正文 `#ovAnnText` 默认 CSS 限制 3 行，长文显示 `#ovAnnToggle`「展开全文 / 收起」；最近留言 `#ovMsgList` 最多 3 条单行紧凑摘要（名称/摘要/时间）；蜜罐最近事件 `#ovHpList` 使用现有统计接口返回的 recent 前 3 条单行摘要（类型/来源/时间）。卡片底部操作按钮固定对齐；「更多工具」压缩为桌面 4 列/平板 2 列/手机 1 列。
- **状态保留**：文章/公告/留言/蜜罐仍走原后端接口，独立 loading/成功/空/失败/无权限状态；空数据时列表显示占位说明，接口失败时状态块显示「读取失败」并保留原因，不显示假数据；所有用户/文章/公告/留言文本继续用 `textContent` 写入；`#tabTools` 与原有快捷入口 id 保留。
- **数据与布局度量**：桌面总览高度由改版前约 971px 降到约 562px（KPI 165px、下方内容卡 205px），KPI 与内容卡均等高对齐；手机 390 宽度下无横向溢出、KPI 两列、下方内容单列。详见测试与交付截图。

## 2027-01-02 · 全量请求面板 + 站长功能 API Token 全覆盖

### 全量请求（`/owner/?tab=requests`）
- 与「访问记录」相互独立：访问记录只含执行 JS 并上报 `/api/visit-log` 的浏览器访问；「全量请求」只读 Cloudflare Analytics Engine 边缘请求日志（`maomaowang_access_log`，可能包含静态资源、爬虫等全部到达 Worker 的请求；Worker 之前被 Cloudflare 拦截的请求仍不可见）。
- 懒加载：只有真实站长切到该标签才由 `owner/edge-log.js` 请求 `/api/edge-log/list`（列表、hasMore、sampledRows）与 `/api/edge-log/stats`（命中总数、采样折算总数）；未登录/普通用户看不到工作台也不会请求。接口只接受站长浏览器 ID Token 或带 `owner:edgelog.read` scope 的 API Token；只读，不提供删除/清空。
- 筛选：时间范围预设（最近 1 小时 / 6 小时 / 24 小时 / 7 天 / 30 天）或自定义起止（北京时间，范围 ≤90 天）；IP 精确匹配；路径包含；UA 包含；状态码；方法；国家/地区两位代码；标签；每页 20/50/100/200。查询、清空、上一页/下一页与筛选后的页码重置。
- 状态：加载/空结果/失败/503 未配置（提示在后端 Render 环境变量配置 Cloudflare Analytics Engine 只读凭据，不显示变量值）/401/403 权限/429 限频；采样时显示「部分数据来自采样」及统计折算说明；底部说明日志约保留 3 个月、新日志可能延迟数十秒到 1 分钟。所有日志文本（URL、UA、Referer、IP、标签等）用 `textContent` 渲染，不执行 HTML。

### 站长业务功能全部接入后端 API 与 scope
- 博客（`/owner/?tab=posts` 与 `/blog/blog-admin.js` 删除）：`POST /api/owner/blog/list`、`/save`、`/delete`，scope `owner:blog.read` / `owner:blog.write`；列表含草稿，保存保留原 `createdAt` 并由后端写 `updatedAt`；删除文章按钮仍只对站长显示。
- 站点公告（`/owner/?tab=ann`）：`POST /api/owner/announcement/get`、`/save`，scope `owner:announcement.read` / `owner:announcement.write`；保存只提交 `enabled/id/text/pages/links`，旧字段 `link/linkText` 镜像与 `updatedAt` 由后端生成，绝不写 `level`。
- 排行榜成绩与呼吸灯名单（`/games/admin.html`）：`POST /api/owner/scores/list`、`/upsert`、`/delete`、`/delete-player`（`owner:scores.read` / `owner:scores.write`）与 `POST /api/owner/special/get`、`/save`（`owner:special.read` / `owner:special.write`）；列表、改分、删分、按玩家批量删除、呼吸灯名单增删的界面与弹窗保持原样，HTTP 请求全部带 Bearer ID Token，不再直连 Firestore REST。
- `owner:edgelog.read` 为敏感 scope（含 IP/UA/Referer 等数据），Token 面板默认不勾选并标注「敏感 · 默认不勾选」；其余可用只读 scope 默认勾选，写入与未接入 scope 不勾选。共 22 个 scope：20 个可用，只有 `owner:users.write`、`owner:honeypot.write` 保持未接入（无实际 UI 写操作）。Token 管理、Passkey、登录/登出/密码、普通用户接口、公开蜜罐写入继续拒绝 API Token。
- `firestore.rules` 未放宽；公开读路径（如站点外壳读取公告、博客公开文章、排行榜查询）保持原样。博客列表页/文章页的站长删除按钮改调站长后台删除接口（`blog-admin.js?v=5`）。
- 测试与上线核对（2027-01-02）：后端 `npm test` 64/64 通过；前端 `owner-edge-log.test.cjs` 4/4、`owner-auth-v17.test.cjs` 10/10、`dialog-public-v16.test.cjs` 5/5、`registry-consumers.test.cjs` 5/5、`visit-log-v20.test.cjs` 5/5、`build-blog-v19.test.cjs` 3/3 等通过。线上 `GET /api/health` 返回 `{"ok":true,"build":"sec-20270102-1"}`；未授权访问 edge-log 与内容管理接口均 401，无效 API Token 401，CORS 预检 204；线上 `/owner/?tab=requests` 已加载新版本资源与「全量请求」标签。真实站长 Token 查询/写接口与浏览器查看真实日志待站长本人验收（见 [`owner-auth.md`](./owner-auth.md) §6）。

## 2026-12-31 · 站长通行密钥 + 忘记密码 + API Token

> 完整交付与覆盖清单见 [`owner-auth.md`](./owner-auth.md)。本节给站长中心使用者速查。
> **2026-12-31 真实验收状态**：Passkey 真实登录已由站长确认可进入（修复 Custom Token 声明与 credential ID 编码后）；旧通行密钥删除功能已修复并部署（`sec-20261231-4`，允许任意已注册站长 Passkey 授权删除），**是否删除成功尚待站长确认**；邮箱密码 provider **尚未移除**；Firestore 规则仍待站长发布（含 ownerPasskey 通道，见 [firestore-rules.md](./firestore-rules.md)）。API Token 只读业务调用与撤销后 401 有真实记录；写接口与 Token 管理 UI 全流程尚未真实验收。

### 登录门（主站）
- 邮箱输入框保留；输入邮箱后前台会问后台“这个账号是不是站长 UID 且已注册通行密钥”：
  - **已注册通行密钥的站长**：密码框隐藏，主按钮变为“使用通行密钥登录”，点击后由系统验证（指纹/面容或设备 PIN，取决于设备），验证通过后换 Firebase Custom Token 登录；不再读取/提交密码。
  - **普通账号**：仍显示密码框并走原 Firebase 邮箱+密码登录，不触发 WebAuthn（只会多一次后台登录方式探测）。
  - **站长尚未注册通行密钥（过渡阶段）**：后台返回 password，仍可用旧密码登录一次，进入站长中心注册通行密钥。
- Google/GitHub 登录完全不触发登录方式探测/WebAuthn（站长用 Google/GitHub 也一样）。
- 设备不支持/没有平台验证器/取消/超时：显示明确友好提示，不自动重试、不静默退回密码。
- 站长在“邮箱 + 通行密钥”模式下不显示“忘记密码？”；账号菜单里的站长密码解绑/修改/绑定邮箱入口也已隐藏并在 `login.js` 里拦截，统一到「站长中心 → 安全设置」。

### 忘记密码（普通账号）
- 登录门邮箱表单下方新增“忘记密码？”：先调用后台 `/api/auth/password-reset/check`，再决定是否调用 Firebase `sendPasswordResetEmail`。
- 普通账号：统一显示“如果该邮箱存在，已发送重置邮件，请查收（也看看垃圾箱）…”，60 秒冷却；`auth/too-many-requests` 提示稍后再试。
- 仅 Google/GitHub 账号：不发邮件，提示使用原来的登录方式；站长账号：不发邮件，提示用通行密钥登录（后台按 UID 强制判定）。未注册邮箱与普通账号响应一致，不细分原因。
- 前端只作体验约束；真正防止站长被邮箱重置的是后续移除 password provider（见安全设置）。

### 安全设置（`/owner/?tab=security`）
- 列出当前账号的通行密钥（名称/注册时间/最近使用/验证方式），可注册多个、删除；**删除前会再要求一次系统验证**（WebAuthn assertion），取消则不删。删除授权可用任意一把已注册的站长通行密钥（不要求使用要删的那把本人验证），所以遗失在旧设备的 key 也能删除；最后一个登录方式（无 Google/GitHub/密码）仍拒绝删除。
- “移除站长邮箱密码登录”：只在已有 **≥2 个通行密钥**，或 **1 个通行密钥 + Google/GitHub 备用** 时可用；点击后页内危险确认 + 再完成一次系统验证 → 后端移除 password provider 并 `revokeRefreshTokens`，前端退出登录，之后只能用通行密钥/Google/GitHub。本次**不会自动移除**，必须站长真实注册通行密钥并确认登录可用后手动执行。
- 设备没有平台验证器时注册会明确提示，不会退回密码流程。

### API Token（`/owner/?tab=tokens`）
- 名称 + 有效期（7/30/90/365 天，默认 30 天，最长 365 天）+ 权限清单；**默认只勾选可用只读 scope**（`defaultSelected:false` 的 `owner:edgelog.read` 敏感日志权限除外，默认不勾选）；写入需手动勾选；未接入后端的 scope 禁选并标“暂未接入后端”；全选可用时出现“等于站长全部业务功能，请谨慎保管”警告。提供“全选可用 / 清空”。
- 创建成功明文 `mm_owner_…` **只显示一次**：可复制，点“我已保存，关闭”或切走标签即清空；不写 localStorage/sessionStorage/console/隐藏字段；列表永远不返回明文/哈希。页面内注明确“管理员本人操作，无需审批”。
- 列表可按名称、状态（全部/有效/已撤销/已过期）筛选；显示名称、权限中文摘要、创建/有效期/最近使用/撤销时间；单个撤销、全部撤销均页内危险确认，取消不发请求。
- Token 只能按已授予 scope 调用业务站长 API；**不能**创建/查看/撤销 Token、不能管理通行密钥/登录，也不能调用普通用户接口。管理接口只接受站长浏览器 Firebase ID Token。

### 原未覆盖范围现已迁移（2027-01-02 更新）
- 排行榜成绩（`owner:scores.read/.write`）、呼吸灯/特殊名单（`owner:special.*`）、博客文章（`owner:blog.*`）、公告（`owner:announcement.*`）已全部改为后端 Admin SDK 接口 + scope，前端不再直连 Firestore；详细接口见本节顶部与 [`owner-auth.md`](./owner-auth.md)。`firestore.rules` 没有放宽。
- 仍保持未接入：`owner:users.write`、`owner:honeypot.write`（没有实际 UI 写操作，不凭空造功能）。Token 管理、Passkey、登录/登出/密码、普通用户接口、公开蜜罐诱饵写入继续不接受 API Token。

## 2026-12-28 · 后台三栏真实未读角标 + API 余额卡片隐私提示条颜色修复

- **导航角标**：`owner/owner-nav.js` v4 只对真实站长调用 `POST /api/owner/nav`（返回 `messages/honeypot/visits` 各自 `{count,capped}`）与 `POST /api/owner/nav/read`（只接受 `{section:"messages"|"honeypot"|"visits"}`，其他/多余字段 400）；旧 `/api/visit-log/alerts` 的 `alertsToday` 不再用于导航。0 不显示，1–99 显示真实数字，只有真实 >99 才显示 `99+`，不再出现两个栏目共用一个数字或刷新回 99+。
- **已读存储与基线**：已读时间存 Firestore `owner_state/nav`（`messagesReadAt/honeypotReadAt/visitsReadAt`，服务器 `Date.now()` 毫秒；只由 Admin SDK 读写，客户端规则默认拒绝，未改 `firestore.rules`）。**首次无标记时三栏都初始化为当前服务端时刻，历史视为已读、只算之后新增**（留言首次也是 0，有新留言才显示真实数）；标记只更新该栏，其他栏不变；删除记录后未读数自然减少。三栏时间字段分别是 `visit_logs.tsMs`（毫秒）、`honeypot_events.ts`（serverTimestamp/Timestamp）、`contact_messages.ts`（Timestamp），查询严格 `>`。
- **已读触发**：`/owner/` 留言标签在 `/api/feedback/list` 成功且标签正在显示时记 `messages`（总览后台预加载留言不标记）；访问记录在 `/api/visit-log/list` 成功显示后记 `visits`（`/owner/?tab=visits` 与蜜罐页的「访问记录」子标签共用同一组件）；蜜罐看板在 `/api/honeypot/stats` 成功且蜜罐面板可见时记 `honeypot`（隐藏时返回不标记，切回蜜罐且已有成功数据才标记）；旧留言箱 `/games/contact-manager.html` 列表成功记 `messages`；加载失败/401/403 不标记。`markRead` 先乐观清 0，失败恢复旧数；首次未读拉取完成前先排队，避免与首次拉取/失败回滚竞态。
- **无障碍**：数字 span 仍 `aria-hidden`；链接 `aria-label` 以可见文本开头（1–99：`留言2（2 条未读）`；>99：`访问记录99+（超过 99 条未读）`），满足 WCAG 2.5.3 Label in Name；`owner-admin.css` v4 让亮色深红底白字（5.04:1）、暗色浅红底深字（7.64:1），两套都过 4.5:1。
- **风险规则修正**：`classifyVisitRisk()` 中“24 小时内同 IP 蜜罐关联”只作辅助信号：该访问此前已有 medium/high 可疑信号（可疑路径、扫描 UA、高频、多路径/试探等）才升 high，否则普通/低风险访问仅 low；真实敏感路径/高频等仍 high；`alertsToday` 回归真实值。旧 `/api/visit-log/alerts` 兼容保留，但导航不再使用。
- **API 余额卡片颜色**：`site-pages.css` 的 `.mm-key-note` 由整块 `--mm-brand-soft` 紫底改为透明底（直接落在卡片同一表面，去掉独立背景/圆角层），保留左侧 3px 品牌线、锁图标与 `--mm-ink-2` 正文；不改 `#tokens-box` 的 `backdrop-filter` 与天气等其它卡片。亮/暗 390/768/1080/1440 截图、改前/改后对比与像素采样见仓库外 `/storage/emulated/0/dsh/owner-badge-token-fix-20261228/`（提示条底部与下方卡片色差：改前暗 39 / 亮 19，改后 0）。
- **版本**：`site-pages.css?v=23`（全部引用页同步）、`owner/owner-nav.js?v=4`、`owner/owner.js?v=15`、`owner/visit-log.js?v=4`、`owner/honeypot.js?v=4`、`owner/owner-admin.css?v=5`、`sw.js` `CACHE_NAME=maomao-v143`、`main.js?v=48`（注册 `/sw.js?v=143`）、`CORE_ASSETS` 仍 213 项；`owner/visit-log.css?v=2` 未改。
- **验证与未验证**：后端假 Firestore 6/6；前端 Playwright Firefox mock 站长 9/9；导航 axe（暗/亮 390、亮 1440）0 违规；API 卡片隐私提示 `color-contrast` 与整卡 WCAG 0 违规；Render `/api/health` 已返回 `build:"sec-20261228-4"`。**未验证**：真实站长账号登录后的角标加载/点击清 0/刷新保持与线上 `/api/owner/nav*` 200 响应（无真实凭据，仅 mock + 线上 401/health 核对）；真机 Android WebView 的提示条颜色需站长刷新页面后确认。

## 2026-12-28 · 访问日志 v2：风险标记、按 IP 关联与安全告警

> 在 v1「访问记录」基础上增加安全分析；v1 的采集字段、隐私说明、90 天保留、两处入口全部保留不动。**风险标记只提醒站长，不自动封 IP、不自动删除，也不修改蜜罐/留言原数据。**

### 风险规则（后端读时统一计算，旧记录无需迁移）

- `riskLevel`：`high` / `medium` / `low` / `normal`；`reasons` 为中文短标签，随每条列表/详情记录返回。
- **敏感路径（high）**：`/owner`、`/old-admin`、`/.env`、`/.git`、`/wp-`、`/xmlrpc`、`/phpmyadmin`、`/actuator`、`/server-status` 前缀（原因「敏感路径探测」）。
- **可疑路径（medium）**：`/admin`、`/backup`、`/config`、`/api/`、`/cgi-bin/`、`/vendor/`、`/.aws`、`/.svn`、`/phpinfo`（「可疑路径探测」）。
- **高频**：同 IP 10 分钟 ≥30 次或 1 小时 ≥100 次 → medium；10 分钟 ≥60 次或 1 小时 ≥200 次 → high（「高频访问」）。同 IP 10 分钟 ≥15 个不同路径 → medium「短时间内访问多个路径」。
- **蜜罐关联（high）**：该 IP 的任一条访问与 `honeypot_events` 命中相隔 ≤24 小时（「24小时内蜜罐关联」）。
- **脚本/异常客户端**：curl/wget/python/scrapy/无头浏览器/扫描器 UA → medium「脚本/扫描器客户端」；缺少 UA → low；客户端 payload 6 组字段 ≤1 组 → low「客户端字段缺失」（正常无 JS 访问不会上报，不会误伤）。
- **反复试探**：同 IP 10 分钟 ≥3 个未知/可疑路径 → medium「短时间内试探多个未知路径」；单个未知路径 → low「访问未知路径」；`.php/.zip/.bak/.sql` 等可疑扩展名 → medium「可疑文件探测」。
- **阈值环境变量**（Render，可选；括号为默认值）：`VISIT_RISK_MEDIUM_10M`(30)、`VISIT_RISK_HIGH_10M`(60)、`VISIT_RISK_MEDIUM_1H`(100)、`VISIT_RISK_HIGH_1H`(200)、`VISIT_RISK_PATHS_10M`(15)、`VISIT_RISK_PROBE_PATHS_10M`(3)、`VISIT_RISK_HONEYPOT_HOURS`(24)、`VISIT_RISK_ACTIVITY_SAMPLE`(1000)、`VISIT_LOG_IP_QUERY_LIMIT`(2000)、`VISIT_LOG_ALERTS_SAMPLE`(500)。后端 README 有完整说明。
- **样本边界**：列表风险统计最近 `VISIT_RISK_ACTIVITY_SAMPLE` 条（默认 1000）；stats 基于今日最近 1000 条 + 最近 500 条；alerts 只读今日最近 500 条；超过样本时计数为样本内值，响应带 `sampled/todaySampled/activitySampled`。

### 新接口（全部仅站长；未登录 401、普通用户 403）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/visit-log/ip` | Body `{ip, limit?}`；`ip` 只接受合法 IPv4/IPv6（服务端 `normalizeIpText` 规范化），`limit` 1–200（默认 100）；返回 `{ok, ip, visits, honeypotHits, messages, summary}`。每类最多返回 200 条（访问按 IP 最近 `VISIT_LOG_IP_QUERY_LIMIT` 条样本，蜜罐按现有 200 条上限，留言按现有集合查询）；字段全部白名单化。 |
| POST | `/api/visit-log/alerts` | 仅空对象；返回 `{ok, alertsToday, highRiskToday, mediumRiskToday, lowRiskToday, suspiciousToday, honeypotHitsToday, sampled, generatedAt}`；给 owner-nav 角标用，只读今日最近样本。 |
| POST | `/api/visit-log/list`（v2 增强） | 新增 `risk=high|medium|low|normal`、`onlySuspicious=true|1`；每条返回 `riskLevel/reasons`；响应带 `risk/onlySuspicious/activitySampled`。 |
| POST | `/api/visit-log/stats`（v2 增强） | 新增 `suspiciousToday/highRiskToday/mediumRiskToday/lowRiskToday/honeypotHitsToday/alertsToday/topSuspiciousIps/securityEvents/riskThresholds`。`securityEvents` 为最近 20 条高/中风险访问 + 蜜罐命中（`{time,tsMs,ip,type,riskLevel,reasons,path,title,label,id}`）。 |

- `GET /api/honeypot/stats` 的 `recent[]` 只追加一个 `ip` 字段（从现有 `source` 解析，不改变原结构/原表）；蜜罐原有统计、登录诱饵、清理全部不变。
- **IP 详情摘要**：`{visitsCount, visitsSampled, uniquePaths, honeypotHits, messages, highestRisk, firstSeenTs, lastSeenTs, firstSeen, lastSeen}`。首次/最近时间取访问、蜜罐、留言三类中的最早/最晚；有蜜罐命中时 `highestRisk` 至少为 `high`。不存在/空数据 IP 返回空数组与零摘要（兼容旧数据）。
- 留言在 IP 详情里按现有 `contact_messages` 字段返回（`name/text/ip/ts/tsMs`，与现有站长留言箱一致），只读；删除留言复用既有 `POST /api/feedback/delete`。蜜罐命中在 IP 详情里**只读**（不新增/不修改蜜罐表，也不在此删除）。

### 前端两处后台

- **`/owner/?tab=visits` 与 `/owner/honeypot.html` 的「访问记录」标签**（共用 `owner/visit-log.js`）：
  - 列表每条显示风险徽标（普通/低风险/中风险/高风险）、原因小标签、「蜜罐命中」标记（有蜜罐关联时）；IP 变成可点击按钮。
  - 筛选新增「风险等级」下拉与「只看可疑（含低/中/高风险）」复选框；请求带 `risk` / `onlySuspicious`。
  - 顶部安全概览新增卡片：今日可疑访问（高/中/低拆分）、今日蜜罐命中、最新安全事件数；原有今日访问/独立 IP/保留记录总数/保留周期保留。
  - **热门可疑 IP（今日 Top 5）**：每项 IP 可点击打开详情；**最新安全事件**：蜜罐命中高亮，列出时间、类型、IP、风险、路径/标题/原因，IP 可点击。
  - **IP 详情弹层**（原生 `<dialog>`，只对真站长开放）：摘要 7 卡（首次/最近出现、访问次数、独立路径、蜜罐命中、留言、最高风险）；筛选按钮「全部 / 访问 / 蜜罐命中 / 留言」带计数；合并时间线按时间倒序；访问记录可删除（二次确认 + `visit-log/delete`，成功后重载详情并刷新主列表）；留言可删除（二次确认 + `feedback/delete`）；蜜罐命中只读不删。关闭/换 IP/退出站长时清空弹层 DOM 并作废在途响应。390/1440 亮暗无横向溢出。
  - CSV 导出新增「风险等级」「风险原因」列，仍本地生成、BOM、转义、防公式注入。
- **`/owner/honeypot.html` 蜜罐记录**：来源概览里的 IP 变成可点击按钮，点击直接打开同一个 IP 详情弹层，看它在访问日志里的轨迹；蜜罐原统计/表格/标签切换/数字不受影响。
- **告警角标**（`owner/owner-nav.js`）：真站长进入后台页面时调用一次 `/api/visit-log/alerts`，在「访问记录」「蜜罐」旁显示 `今日高风险访问 + 今日蜜罐命中` 数量（>99 显示 99+）；只对真站长渲染，不轮询、不落盘；接口 404/401/网络失败静默不显示角标，不影响导航与原页面。v1 默认打开总览不请求 `/api/visit-log/list|stats` 的行为保留（仅多一个 alert 摘要请求）。
- 所有新渲染仍只用 `createElement` + `textContent`，不使用 `innerHTML`；IP/路径/UA/标题/原因/留言均不可信输入。

### 可选外部 webhook

- 环境变量 `ALERT_WEBHOOK_URL`，**默认未设置 = 不发送**；只在**高风险访问**或**蜜罐命中**时 POST 最小 JSON：`{time, ip, type, reason, path}`（`type` = `visit` / `honeypot`；不含 UA、请求头、账号、密码或令牌）。
- 5 秒超时、失败只记错误码、不重试、不阻塞访问/蜜罐写入；地址只允许 `https://` 或本机 `http://127.0.0.1`/`http://localhost`；不写死第三方平台、不打印 URL。由站长自行在 Render 后台配置，本轮未设置。

### 验证与收尾

- 后端本地（假 Firestore + 真 express/cors）：**72/72 通过**（v1 的 33 项继续通过 + 风险单元 14 项 + IP 关联/参数/权限/空数据/上限 + stats/alerts + webhook 本地 HTTP 捕获）。
- 前端本地 Playwright Firefox（真实页面 + mock v2 API，不写线上）：**v2 45/45 + v1 回归 51/51 通过**；覆盖风险徽标/原因/只看可疑/风险筛选、安全概览卡/安全事件/可疑 IP Top、IP 详情（三类合并/筛选/删除访问与留言/关闭清空/403）、蜜罐页 IP 点击与原有面板保留、告警角标（真站长显示/401 静默）、游客与普通用户无入口无数据无请求、XSS、390+1440 亮暗弹层/页面无横向溢出、按钮 ≥44px、无 pageerror/console.error。
- 现有小游戏规则测试 21/21 通过；`node --check` 通过；`build-blog` 重建无异常。
- **未完成/待站长**：
  1. 删除 v1 线上测试记录：路径 `/_visit_log_deploy_check_`、标题「部署验证测试记录（站长可删）」；本轮没有站长登录凭据，未删除；请登录 `/owner/?tab=visits` 找到并删除。
  2. 发布 `firestore.rules`：仓库已含 `match /visit_logs/{docId} { allow read, write: if false; }`，本机仍无 Firebase Rules 发布凭据，未发布；线上默认拒绝已生效。不要为看板放开客户端读写。
  3. 真实站长登录后的线上查看/删除/清空与告警角标验证；真实公网页面受 Cloudflare 反爬拦截，无头浏览器只验证到 `ab-blocked.html` 的采集脚本；`ALERT_WEBHOOK_URL` 未配置（默认不发）；`VISIT_LOG_RETENTION_DAYS` 未配置（默认 90 天）。

## 2026-12-28 · 访问记录（全站访问日志）

> 站长要求：只要有人访问公开页面，就静默记录 IP 与浏览器能静默收集的常规字段；站长在 `/owner/` 与 `/owner/honeypot.html` 两处后台查看。数据只站长可见，不公开暴露。

### 两处入口

- **`/owner/` 站长中心**：统一导航新增第 8 项「访问记录」（`/owner/?tab=visits`），标签面板 `#tabVisits` 内挂载 `[data-visit-log]`；`owner.js` 在切到该标签时调用 `window.MMVisitLog.activate()`。默认打开总览**不会**发访问日志请求；直接用 `?tab=visits` 打开会自动加载。
- **`/owner/honeypot.html` 蜜罐看板**：保留原「蜜罐捕获」统计、表格、刷新、空/错/无权限状态不变，新增「访问记录」标签页（`#hpTabVisits` / `#hpVisitsPanel`），复用同一份 `owner/visit-log.js` + `owner/visit-log.css`，切到该标签时才懒加载；两页共用同一 API、同一套 `MMOwner` 判断。
- 两处组件的界面：概览（今日访问、今日独立 IP、保留记录总数、保留周期；热门页面/来源主机/设备/浏览器/系统/国家 Top 列表）、筛选（开始/结束时间、IP/访客标识、路径/标题、设备/浏览器/系统、每页 20/50/100/200 条）、分页（「加载更早记录」用 `beforeTs`）、每条展开完整 JSON、单条删除（二次确认）、清空（二次确认 + 后端 `confirm:true`）、本地 CSV 导出（BOM、转义、防公式注入）、刷新、加载/空/失败/无权限状态。
- 安全与体验：所有不可信字段（IP、UA、URL、标题、来源、分类名等）只用 `createElement` + `textContent` 写入，JSON 详情也在 `<pre>` 文本里；从不 `innerHTML`。`/owner/`、`/old-admin/` 是后台页，不加载也不上报公开访问日志（访客在 `/old-admin/` 的尝试仍只进原 `honeypot_events`，不合并）。按钮 ≥44px；390 手机卡片化、1440 桌面多列；亮/暗沿用 `--mm-*` token，无横向溢出。

### 前端采集（`visit-log.js`，`?v=1`）

- 加载方式：`site-config.js` 在非后台页面动态插入 `/visit-log.js?v=2`（`async`，不阻塞首屏）；没有 `site-config.js` 的公开跳转页/源码页在页面里显式带 `defer`。每页每次加载只发 **1 次** `POST /api/visit-log`；`pageshow(persisted)` 不重发；未做页面停留/滚动二次 beacon。失败静默、不重试、不写 `console.error`。
- 发送：优先 `fetch(..., { keepalive:true, credentials:"omit", mode:"cors" })` + `Content-Type: application/json`；fetch 不可用/异常时退回 `navigator.sendBeacon` 的 `Blob(text/plain)`（后端会安全 JSON.parse）。请求体上限 16KB。
- **最终字段清单**（有则记，没有就省略；后端白名单同名）：
  - `page`：`href / origin / pathname / search / hash / title / referrer / type`（type 取值：`home / games / game / game-go / ranking / blog / blog-post / tts / tts-redirect / td-redirect / td-game / hardware / camera-test / solar-system / media / blocked / other`）。
  - `browser`：`userAgent`、`uaData{brands[{brand,version}], mobile, platform}`（仅 UA-CH 低熵字段，不调用 getHighEntropyValues）、`platform`、`language`、`languages[]`、`hardwareConcurrency`、`deviceMemory`、`maxTouchPoints`、`cookieEnabled`、`onLine`、`doNotTrack`、`pdfViewerEnabled`、`plugins{count,names[≤20]}`。
  - `screen`：`width / height / availWidth / availHeight / colorDepth / pixelDepth / innerWidth / innerHeight / outerWidth / outerHeight / dpr / orientationType / orientationAngle`。
  - `locale`：`timeZone`、`locale`、`timezoneOffset`。
  - `env`：`colorScheme`、`reducedMotion`、`contrast`、`pointer`、`hover`、`anyPointer`、`connection{effectiveType, downlink, rtt, saveData}`（Network Information 支持才记）。
  - `fingerprint`：`canvasHash`（canvas 小样本渲染后只取 `toDataURL` 的哈希，不记原图）、`webglVendor`、`webglRenderer`（`WEBGL_debug_renderer_info` 可用时才读）、`visitorHash`（上述稳定字段 + 本地随机标识的哈希）。
  - `local`：`vid`（`localStorage.mm_vid`，首次随机生成）、`firstSeen`（`mm_first_seen`）、`visits`（`mm_visits`，每次公开页加载 +1）、`sid`（`sessionStorage.mm_sid`，本次会话随机）。
  - `perf`：`redirect / dns / tcp / tls / ttfb / domContentLoaded / load`（毫秒）、`transferSize`、`visibilityState`、`historyLength`。load 后稍等 250ms 发送，让 `loadEventEnd` 落值；4 秒兜底。
  - 不发送：输入框/密码/登录 token/Authorization/Cookie 值/剪贴板/摄像头/麦克风/精确位置/第三方追踪或广告标识；浏览器不弹任何权限。
- 本地标识键：`mm_vid`、`mm_first_seen`、`mm_visits`、`mm_sid`，只用于匿名统计，不读任何业务/登录数据。

### 后端接口与集合（`maomao-admin-api`，构建 `sec-20261228-1`）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | `/api/visit-log` | 公开 | 采集入口：请求体 ≤16KB；按 IP 40 次/分钟；JSON 或 `text/plain` JSON 文本；顶层字段白名单、嵌套字段类型/范围校验、字符串截断（href/referrer 2048、UA 1024、header 1024、title 512 等）。成功 204，不返回数据。 |
| POST | `/api/visit-log/list` | 站长 | Body `{limit?, beforeTs?, fromTs?, toTs?, path?, ip?, device?}`；按 `tsMs` 倒序，默认 50、最大 200；返回 `{ok, items, nextCursor, limit, hasFilter}`。path/ip/device 为不区分大小写的包含匹配（服务端从最近最多 500 条扫描后过滤）；时间范围用 `tsMs`。 |
| POST | `/api/visit-log/stats` | 站长 | 返回 `{today, todayUniqueIps, total, topPages, topReferrers, topDevices, topBrowsers, topOs, topCountries, retentionDays, sampled...}`；今日按北京时间零点切分。 |
| POST | `/api/visit-log/delete` | 站长 | Body `{id}`（仅字母数字 `_` `-`，1–128）；不存在 404。 |
| POST | `/api/visit-log/clear` | 站长 | Body `{confirm:true, beforeTs?}`；不传 `confirm:true` 返回 400；单次最多删 5000 条，返回 `{deleted, hasMore}`；只动 `visit_logs`。 |

- **鉴权**：`list/stats/delete/clear` 全部复用 `requireOwner`（Firebase ID Token 验签 + 站长 UID + `email_verified === true`，若配 `OWNER_EMAIL` 还需邮箱匹配）；未登录 401、普通用户 403。公开采集接口不返回任何已存数据。
- **服务端记录结构**（集合 `visit_logs`，字段白名单）：`ts`（`serverTimestamp()`）、`tsMs`（单调递增的毫秒数字，用于排序/分页）、`source:"server"`、`ip`（优先 `cf-connecting-ip` → `x-forwarded-for` 第一段 → `req.ip`，仅合法 IPv4/IPv6）、`ipChain`（原样 XFF，截断 1024）、`headers`（小写键、最多 80 个、每个 ≤1024；**丢弃** `authorization`、`cookie`、`proxy-authorization`、`set-cookie`）、`method`、`protocol`、`host`、`origin`、`userAgent`、`ua{browser,browserVersion,os,osVersion,deviceType}`、`cf{cf-ipcountry,cf-region,cf-region-code,cf-ipcity,cf-timezone,cf-ipcontinent,cf-asn,cf-ray,cf-visitor,cf-worker,cf-connecting-ip}`（存在才写）、`requestId`（`cf-ray` 或 `x-request-id`）、`client`（校验后的前端 payload）、`schemaVersion:1`。
- **保留/清理**：默认保留 **90 天**；`VISIT_LOG_RETENTION_DAYS` 可在 Render 环境变量调整（夹紧 1–365）。每次成功写入后最多每 10 分钟清理一批（≤100 条）过期记录，失败不影响写入。站长可单条删除或二次确认清空；清空只删 `visit_logs`，不碰 `honeypot_events`、`visitors`、`contact_messages`、用户/TTS 等数据。**不会写入或覆盖**现有 `visitors`（`/api/hello` 游客编号）、`contact_messages`、`special`。
- **Firestore 规则**：`firestore.rules` 末尾默认 `/{document=**}` 已全部拒绝；本轮另加显式 `match /visit_logs/{docId} { allow read, write: if false; }`。**本机没有 Firebase Rules 发布凭据，未发布线上**；线上现有默认拒绝已能阻止客户端直读/直写，后台通过 Admin SDK 访问。不要为了看板放开规则。
- **隐私说明位置**：主站页脚（`site-shell.js` 注入）、`tts-web/index.html` 页脚、`solar-system/index.html` 页脚均写了「本站会记录访问日志（IP、浏览器/设备等常规信息）用于安全与统计，仅站长可见。」`README` 的「登录、安全与隐私」也有说明；不新增弹窗/同意条/打断层。

### 验证与未验证

- 后端本地（假 Firestore + 真 express/cors）**33/33 通过**：正常写入、IP 优先级/XFF 回退、text/plain 兜底、凭据头不入库、字段保留、未知字段/数组/类型错误拒绝、超长截断、16KB 413、CORS 白名单预检、40/分钟限流、list/stats/delete/clear 未登录 401 / 普通用户 403 / 站长 200、筛选与分页、清空只动 `visit_logs`。
- 前端本地 Playwright Firefox 162（真实页面 + mock Firebase/API，**不写线上**）**51/51 通过**：公开页只发 1 次且字段/体积正确、后台页 0 次、pageshow 不重发、同上下文 `mm_vid` 稳定/`visits` 递增；`/owner/` 默认总览不请求访问日志、切标签后 8 项导航与 50 条列表/统计；分页/筛选/展开/删除取消与确认/清空取消与确认；401/403/500 中文状态；游客/普通用户零请求；蜜罐页原有统计不受影响且切回仍保留；`<script>/<img>` 注入均未执行；390 亮/暗与 1440 亮/暗无横向溢出、按钮 ≥44px、无 pageerror/日志 console.error。
- **未验证**：真实站长登录后的线上查看/删除/清空（本机无真实凭据）；Render 真实写入与自动清理（推送后看 `/api/health` 与真实页面）；`firestore.rules` 发布与回读（无凭据）。站长最小验证：登录 `/owner/` → 访问记录 → 刷新/筛选/展开/删除一条测试记录/清空（二次确认）；线上访问一个公开页后回后台确认出现记录。

- 入口：电脑端顶部导航右侧「站长」；手机端点右上角菜单，抽屉里「站长入口」；也可直接打开 `/owner/`。
- 身份：未登录 → 只显示登录卡（Google / GitHub / 邮箱），没有退出按钮；非站长登录 → 只读提示，没有编辑表单；站长（对应 UID 且邮箱已验证）→ 工作台。
- 工作台标签（后续重做后为总览 / 文章 / 公告 / 留言 / 用户与玩家，2026-12-28 新增访问记录；下面是最初三个标签的说明，以新章节为准）：
  1. **文章**：列表可按状态/类型筛选和搜索；「新建文章」进入编辑视图（一次只做一件事），可填标题/slug/类型/发布时间/标签/摘要/封面/正文；**发布时间是日期+时间控件（`datetime-local`，北京时间、精确到分钟；旧只有日期的文章按当天 00:00 处理）**；支持工具栏和实时预览；草稿可「保存草稿」「发布」，**已发布文章用「保存修改」直接保存并保持发布**，另有「取消发布」「删除」（二次确认）；保存后 slug 锁定，离开未保存内容会提示。
  1.1 **自动打开/快捷操作**：`/owner/?post=<slug>` 会自动打开该文章；`&focus=date` 会把焦点定位到发布时间。博客列表和动态文章页（仅站长登录时）有「编辑 / 改时间 / 删除」快捷按钮；删除走 Firestore ID Token + 规则校验。静态 Markdown 文章不在站长中心管理（《博客开张》已迁移到 Firestore，旧地址保留重定向）。
  2. **公告**：文字（不限字数，仅受 Firestore 单文档大小限制）、任意多条链接（每行 URL + 可选链接文字，可增删）、显示范围、启用开关、**公告级别（普通 / 紧急，2026-12-26 新增）**；保存前实时预览（含级别徽标与说明）；普通只在导航下方出公告条，紧急才自动弹一次克制弹窗；「换新 ID（重新显示公告条）」生成新 ID 让关闭过公告条的访客重新看到公告条，紧急弹窗仍受同访客 7 天冷却与已读记忆限制，不会无脑重弹；「重置为已保存的内容」放弃未保存改动。
  3. **其他工具**：用户管理、站长留言箱、声库实验室、玩家汇总、旧管理页、Firebase 控制台入口（均新窗口/`noopener`）。
- 前台读取：`/blog/` 会合并静态文章与 Firestore 已发布文章；在线文章地址 `/blog/post.html?slug=...`。列表/文章页统一显示发布时间（`YYYY-MM-DD HH:mm`，旧 date-only 保留只显示日期）和「阅读约 X 分钟」；列表可切换按时间新→旧/旧→新。公告由站点外壳优先读 Firestore `site_announcement/current`，失败时回退 `site-config.js` 的默认值。
- 真正权限由 `firestore.rules` 强制，前端隐藏入口只是体验；遇到权限错误会显示中文提示，不会直接显示英文异常。
- 修改代码时：`owner/index.html` 引用的 `owner.css?v=` / `owner.js?v=` 要同步 bump；共用外壳的 `site-shell.js` / `style.css` / `login.js` / `site-pages.css` 版本号也要按仓库惯例更新并更新 `sw.js` 预缓存。

---

## 2026-12-27 下午 · 站长中心重做收尾（手机端验收版）

### 打开后先看总览
- `/owner/` 默认落在「总览」：文章（总数/已发布/草稿/最近修改）、当前公告（线上已保存或内置默认、级别、启用/范围/链接数/更新时间）、最近留言（共几条 + 最近 3 条）、蜜罐捕获（累计/今日/最近一条）。每张卡有加载/成功/空/失败/无权限状态，点卡片按钮一步进入对应标签；「更多工具」保留声库实验室、Firebase 控制台、排行榜管理、蜜罐看板。
- 顶部「刷新总览」会并行重读四块数据（文章与公告来自 Firestore，留言与蜜罐来自站长后台 API）。

### 统一导航（7 项）
- 总览 / 文章 / 公告 / 留言 / 用户与玩家 / 排行榜 / 蜜罐，由 `owner/owner-nav.js?v=1` 渲染，**只在 MMOwner 确认真实站长（UID 匹配 + 邮箱已验证）时出现**，普通用户/游客/退出时不会渲染任何后台链接。
- `/owner/` 内 5 个标签无刷新切换并同步地址栏 `?tab=`；排行榜（`/games/admin.html`）与蜜罐（`/owner/honeypot.html`）整页跳转；旧 5 个管理页保留原 URL，套用 `owner/owner-admin.css?v=2` 统一皮肤并高亮对应导航项。
- 旧页：`games/admin.html`（排行榜管理）、`games/users.html`（用户）、`games/allplayers.html`（玩家汇总）、`games/contact-manager.html`（留言箱）、`owner/honeypot.html`（蜜罐看板）。**这些页面的脚本、接口、权限判断没有改动**，只加了皮肤与导航引用及少量布局包装。

### 文章编辑器
- 状态徽章 `#editorBadge`：新文章·未保存 / 草稿 / 已发布 / 有未保存的修改 / 保存中… / 草稿已保存 / 已保存修改 / 已取消发布 / 保存失败；旁边 `#editorState` 给一句说明。
- 工具栏分组（文字格式 / 插入），按钮 ≥44px；Markdown 预览用 requestAnimationFrame 合并刷新；手机端有「编辑 / 预览」切换；sticky 保存条（发布/保存草稿/取消发布/删除/查看）始终可达；返回列表、切标签、退出登录、关闭页面在有未保存修改时都会二次确认；保存失败保留表单并给中文原因。
- 写入契约不变：`blog_posts/<slug>` 整篇 `set()`，`createdAt` 保留原值、`updatedAt` 每次写 `serverTimestamp()`；删除前 `askConfirm`。

### 公告
- 主区为文字/级别/链接行 + 顶部启用开关；显示范围、只读 ID、换新 ID 收进「高级设置」`<details id="annAdvanced">`（默认折叠）。
- 徽章 `#annBadge`：已保存 / 内置默认 / 有未保存的修改 / 保存中… / 保存失败 / 读取失败；保存/失败/重置（有修改先确认）/离开公告页（未保存先确认）。
- 保存字段与旧版一致（`enabled/id/text/pages/links/updatedAt`，**不写 `level`**，紧急级别由 `urgent-` ID 前缀表达）。

### 留言（内嵌）
- 留言卡片显示昵称/北京时间/IP/正文；长留言（>140 字或 >3 行）默认折叠 4 行 + 「展开全文 / 收起」；删除按钮 ≥44px，删除前 `#ownerDialog` 二次确认。
- 接口不变：`POST /api/feedback/list`（body `{}`）与 `POST /api/feedback/delete`（body 只有 `{id}`），Bearer ID Token 只放 Authorization 头；只在 `state.isOwner` 为真且当前用户仍是真实站长时请求。401/403 显示「登录过期 / 没有权限」，其它失败显示中文原因与重试引导。

### 权限、清理与验证
- 权限判断仍走 `site-config.js` 的 `MMOwner.isOwner(user)`（uid === SITE_OWNER_UID 且 emailVerified === true），未改后台接口、Firestore 规则或角色逻辑；身份切换用 `state.epoch` 作废旧响应，退出/降权调用 `clearSensitiveData()` 清空文章/公告/留言/蜜罐/表单 DOM 并移除导航。
- 版本：`owner/owner.css?v=7`、`owner/owner.js?v=13`、新增 `owner/owner-admin.css?v=2`、`owner/owner-nav.js?v=1`；主站 `sw.js` `CACHE_NAME=maomao-v130` 已同步预缓存。

---

## 登录与公告：2026-12-26「第一印象调整」后的现行规则

### 1. 登录：从「城门」降级为「门把手」
- 新访客（无 `guestMode`、无 `authUser`）打开首页/全站默认直接看到完整内容：**不再自动弹 `#loginGate`、不再模糊背景、不自动写 `guestMode` 或匿名登录**。全站只有这一个登录弹窗；**2026-12-26 起 TTS 声库实验室已公开、不再有登录/站长门禁**；`/owner/` 与用户管理、留言管理、玩家汇总、排行榜管理等真正的站长工具仍是功能门禁（未登录/普通用户只显示友好引导）。
- 顶栏右上角始终有清晰的「登录」入口（`#accountBtn.mm-login-entry`）：点击直接进入登录方式选择（Google / GitHub / 邮箱登录与注册），不需要先点「登录」再走到第二步；Turnstile、Firebase Auth、站长 UID + 邮箱验证、Firestore 规则等安全机制全部保持原样。
- 登录弹窗可以关闭：右上角 ×、`Esc`、点遮罩均可；带 `role=dialog`、`aria-modal=true`、焦点陷阱和滚动锁；关闭后不写身份标记、焦点回到打开前的元素（或顶栏登录入口），「登录」入口恢复。
- 游客能力保留：通过登录弹窗里的「不登录，直接进入」仍可写入 `guestMode` 并显示游客账号；也可直接用右上角入口选择登录。已登录用户的头像、昵称、退出、站长入口（仅站长 UID 且 `emailVerified === true` 真实账号）照旧；退出后回到公开浏览状态（右上角「登录」），不立刻弹窗。
- 需要身份的操作才提示登录：目前是「发留言（`openContact()`）」。未登录点「联系我」不再 `alert` 训人，而是弹出轻量礼貌提示（`.mm-prompt-backdrop` / `.mm-prompt`）：「发留言需要登录一下～」+ 说明好处（让毛毛知道你是谁、避免冒名刷屏）+「去登录 / 先继续逛」；×、`Esc`、点遮罩、「先继续逛」都能取消且不写任何身份标记，可继续浏览；点「去登录」关闭提示并直接打开登录方式选择，登录成功后自动接着打开留言箱；若中途关闭登录弹窗，待办作废，不会突然弹出留言箱。提示同样有焦点陷阱、滚动锁与焦点恢复，初始焦点在「先继续逛」。
- 游戏成绩上报（`games/report.js`）原本就是匿名公开上报（`playerName` 本地昵称），未改变；不新增登录门槛。

### 2. 公告级别、展示与记忆
- **普通公告**（缺省/旧数据一律普通）：只显示导航下方的轻量公告条（中性表面色、一行 44px 左右、级别胶囊「公告」），不自动弹窗。公告条右侧依次是「查看详情 / 暂停继续（仅长文滚动时出现）/ 关闭」。点「查看详情」直接展开全文与全部链接（不写任何记忆、不隐藏公告条），弹窗标题「站点公告」、胶囊「公告」。长文在公告条自动横向滚动，可暂停/继续；关闭公告条写 `mm_ann_closed_<id> = "1"` 并按 id 记忆。`/owner/` 不自动弹任何公告弹窗；公告条仍按 `pages` 显示范围（`home` 仅首页 / `all` 全站，包含后台路径时也照常显示）。
- **紧急公告**：`id` 以 `urgent-` 开头（不区分大小写）即为紧急；若数据中已有 `level:"urgent"` 也按紧急只读兼容。旧数据没有前缀一律当普通。紧急公告首次访问（有 `text`、`enabled !== false`、`pages` 匹配：`all` 全站 / `home` 仅首页；`/owner/` 除外）才可能自动弹窗，标题「重要公告」、深红胶囊「重要」。
- **克制的自动弹窗**：头部胶囊 + 标题 + 右上角 ×；正文默认只显示**扁平化后的最多 3 行摘要**（CSS `-webkit-line-clamp:3`），底部「查看详情」+「知道了」；点「查看详情」在同一弹窗内展开全文（保留换行、全部 `links` 新窗口 + `rel=noopener`、无 `links` 时兼容旧 `link/linkText`，点击链接不关弹窗），按钮变「收起」；全文区有最大高度并独立滚动（桌面约 `min(46dvh,380px)`，小屏更矮），弹窗整体不超过约 86dvh，不占满手机屏。手动从公告条「查看详情」打开时直接是全文视图，只有「知道了」和 ×。
- **全部友好关闭**：右上角 ×、`Esc`、点遮罩空白处、底部「知道了」（展开时同样可用）都可关闭紧急自动弹窗，取消上一轮「只能点确定关闭」的强制设计。点弹窗内部/链接/文字不会误关。Tab/Shift+Tab 焦点陷阱（只在可见控件间循环）、`role=dialog`、`aria-modal=true`、`aria-labelledby`；打开时同时给 `html`/`body` 加 `mm-modal-open` 锁背景滚动（`overflow:hidden`），关闭恢复滚动位置（`window.scrollTo` 回打开前位置）与焦点：优先还回打开前元素；自动弹窗打开者是 `body` 时回退到公告条「查看详情」按钮。淡出 200ms 期间已允许页面操作；减弱动效下无模糊/过渡。
- **弹窗记忆**：自动弹窗的任何关闭方式（×/Esc/遮罩/知道了）都写 `mm_ann_modal_ack_<id> = "1"`；同 id 以后任何页面加载都不再自动弹。手动从公告条打开/关闭不写 ack、不写冷却、不隐藏公告条。存储读取异常按未读处理，写入失败静默不挡关闭。
- **7 天冷却**：`mm_ann_urgent_last` 记录最近一次**实际自动弹出**的 `Date.now()` 毫秒时间戳。自动弹窗显示之前先检查：若 `now - last < 7 天`，本次新的紧急 id 不弹窗，只显示公告条，同时给该 id 写 ack（`mm_ann_modal_ack_<id> = "1"`，标记已处理）且**不更新** `mm_ann_urgent_last`，冷却结束后旧 id 也不会补弹。冷却过期后，新的紧急 id 才可再次自动弹一次并更新 `mm_ann_urgent_last`；同 id 因 ack 仍永不重弹。因此「换新 ID」主要让公告条重新出现，不会让老朋友每次被弹窗打断；站长若想再次紧急提醒，需要等冷却结束并发布新的紧急 id。旧数据已读/未读键完全兼容。
- **公告条与弹窗记忆独立**：`mm_ann_closed_<id>` 只管公告条；`mm_ann_modal_ack_<id>` 只管自动弹窗；`mm_ann_urgent_last` 只管冷却。点公告条 × 不写 ack，自动弹窗关闭不写 closed；已读弹窗后公告条仍在，直到访客单独关闭。
- **同屏最多一个打断层**：自动弹紧急公告前若检测到已有公告弹窗、留言登录提示、可见登录弹窗、原生 `dialog[open]` 或打开中的抽屉，则本次直接跳过自动弹窗且**不写任何记忆**（下次加载仍可提示）；手动点公告条「查看详情」时若已有别的层也忽略本次点击，不叠层。
- **公告条样式与行为**：中性 `--mm-surface` 背景、轻量不抢 Hero；长文才滚动（约 55px/s、最低 10s）；暂停按钮切换 `is-paused` / `aria-pressed` 与图标；桌面精确指针 hover 暂停；外链全部 `target=_blank rel=noopener`，滚动克隆副本 `aria-hidden` 且 `tabindex=-1`；关闭条 190ms 淡出并写 closed；≤360px 详情按钮显示短文案「详情」。`prefers-reduced-motion: reduce` 下不滚动、不克隆、不显示暂停按钮，公告条保持**单行省略号**（`text-overflow:ellipsis`），完整内容与链接通过「查看详情」阅读。
- **级别存储约定（未改 Firestore 规则）**：线上 `annOk` 字段白名单严格（`enabled/id/text/link/linkText/links/pages/updatedAt`），本轮没有可用的 Firebase 发布凭据，也不应为了体验放宽规则，因此不新增 `level` 字段：紧急级别编码到规则本就允许的 `id` 字符串前缀 `urgent-`（仍受 `id` 长度 1–80 限制，前缀也计入）。站长中心保存的数据只包含原白名单字段，绝不写 `level`；旧数据/无前缀一律普通。详见 `docs/firestore-rules.md`。
- **站长中心**：「公告」标签新增「公告级别」下拉（普通/紧急），说明普通只出公告条、紧急才弹一次且 7 天内最多一次；切换级别自动给只读 `#aId` 加/去 `urgent-` 前缀并刷新预览与提示；「换新 ID（重新显示公告条）」按当前级别生成带/不带前缀的新 ID，提示明确冷却限制；保存前校验最终 ID（含前缀）非空、≤80 字符、不以空白开头，仍校验每行链接；预览按级别显示「公告」/红色「重要」徽标与说明；`fillAnnouncement` 从已保存数据恢复级别与 ID；只改 `owner.js`/`owner.css`/`owner/index.html` 引用版本，权限判断与写入白名单字段不变。

---

## 旧版记录（2026-12-24 ~ 2026-12-26）

下面这些是早先留下的「历史记录」段落，**已被上面的现行规则覆盖**；完整原文与历次改版详见 [`docs/归档-文档长文.md`](./归档-文档长文.md) 第三节（含 2026-12-25 公告多链接、2026-12-26 第二～六轮的版本号、后端加固、留言蜜罐、假后台看板等）。

### 站长登录欢迎动画（2026-12-24）

- 触发：只有站长（`uid === window.SITE_OWNER_UID` 且 `emailVerified === true`）在一次**主动登录动作**完成后才会显示一次金色「站长，欢迎回来」。
- 覆盖登录入口：首页登录弹窗（Google/GitHub/邮箱）、`/owner/` 登录（Google/GitHub/邮箱）；各入口在发起登录前调用 `OwnerWelcome.arm()`（位于 `js/owner-welcome.js`）。**2026-12-26 起 `/tts-web/` 对所有人公开，不再有登录入口，也不再加载本模块。**
- 不触发：刷新/重新打开时已登录、普通账号、游客、认证令牌刷新、同一登录动作的重复回调。退出后再次登录会重新触发。
- 文件：`js/owner-welcome.js`、`owner-welcome.css`；在 `index.html`、`owner/index.html`、`tts-web/index.html` 引入；主站 SW (`maomao-v98`) 与 TTS SW (`tts-web-v28`) 已更新预缓存。
- 动画：0.65s 缩放入场 → 停留 3 秒（金色扫光 2 次）→ 0.4s 淡出；总时长约 4.1 秒；`pointer-events:none` 不挡操作；`role=status` 读屏播报一次；`prefers-reduced-motion` 下取消缩放与扫光、约 3 秒后淡出。
- 未来若登录方式改为跳转/刷新，入口可调用 `OwnerWelcome.arm(true)` 写入一次性 `sessionStorage` 标记（2 分钟内有效，消费即删）；当前弹窗登录只使用内存标记，刷新不会误触发。
- 验证记录：本地首页/站长中心/TTS 用站长 UID 自定义令牌（先 arm）触发；普通账号与游客无节点无闪现；刷新/重新打开/令牌刷新不重播；退出再登录可重播；320/390/768/1440 明暗截图在 `重构验证/welcome/`。未用真实站长密码或第三方弹窗完成登录（无凭据、线上自动化被反爬拦）。

### 公告弹窗的旧说明（2026-12-25，已于 2026-12-26 取消「只能点确定关闭 / 全量首访弹窗」）

这一节的原始文字只保留标题级别的事实要点，完整原文见归档第三节对应小节：
- 旧设计：公告弹窗只能点「确定」关闭、全量首访自动弹窗；2026-12-26 起改为上面的现行规则（普通公告只出公告条、仅紧急公告自动弹一次、× / Esc / 遮罩 /「知道了」都能关、同 id 只弹一次 + 7 天冷却）。

---

## 验证与边界

- **2026-12-28 访问日志轮**：后端假 Firestore 33/33、前端 Playwright mock 后台 51/51 通过；覆盖采集/权限/分页/筛选/删除/清空/蜜罐面板/非站长/390 与 1440 亮暗/注入防护，详见上节。
- 手机端验收（2026-12-27，Playwright Firefox 162，本地预览 + mock Firebase / Firestore / 后台 API，**不是真实线上写入**）`owner-verify.cjs` **65/65 通过**（当时统一导航 7 项；2026-12-28 新增「访问记录」后为 8 项）：游客 / 普通用户 / 未验证站长的只读拦截与零后台请求；站长总览四卡；7 项导航与高亮；文章编辑保存、公告保存（不写 `level`）、留言删除确认；390 亮色与 320 暗色无横向溢出、导航与按钮 ≥44px；API 403/500 与 Firestore 读取失败的中文状态；旧 5 页统一导航 / 高亮 / 皮肤。
- **未验证**：真实站长登录后的线上写入（文章 / 公告 / 留言删除 / 旧页改分 / 访问记录查看、删除、清空）以及 Render 线上访问日志写入与自动清理需要站长本人真机走一遍；Passkey 真实登录与 Token 只读/撤销已有成功记录，但不等于上述写入已验收；本机无真实凭据，自动测试仍是前端 mock 或本地假 Firestore。
- **2026-12-31 仍待站长**：① 删除旧通行密钥并确认结果；② 注册第二把 Passkey 或绑定 Google/GitHub 备用后手动移除密码 provider，并验证 Passkey-only 登录、刷新、Google/GitHub 备用、旧会话失效与 Firestore 直写；③ 发布 Firestore 规则（含 ownerPasskey 与 tictactoe），见 [firestore-rules.md](./firestore-rules.md)；④ 用真实普通账号验证重置邮件；⑤ 用临时 Token 验证写 scope/管理 UI；⑥ 2026-12-28 文档提到的线上测试访问记录 `/_visit_log_deploy_check_` 尚未删除（需站长在访问记录里删除）；⑦ 真机 TTS/读屏器/分享/性能与真实账号联机胜局仍按 README 未验证清单验收。
- 真正权限由 `firestore.rules` 与后台 API 强制校验；前端隐藏入口只是体验。规则发布/备份记录见 [`docs/firestore-rules.md`](./firestore-rules.md)。
