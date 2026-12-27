# 站长中心使用说明（2026-12-24 重做）

> 注：本文件按时间顺序记录站长中心的用法与历次改版，后文出现的 `?v=`、`SW maomao-vNNN`、`tts-web-vNN` 等版本号是**当时**的值；当前版本以根目录 `README.md` 的最近更新、`sw.js` 的 `CACHE_NAME` 与 `main.js` 的注册地址为准。

- 入口：电脑端顶部导航右侧「站长」；手机端点右上角菜单，抽屉里「站长入口」；也可直接打开 `/owner/`。
- 身份：未登录 → 只显示登录卡（Google / GitHub / 邮箱），没有退出按钮；非站长登录 → 只读提示，没有编辑表单；站长（对应 UID 且邮箱已验证）→ 工作台。
- 工作台分三个标签：
  1. **文章**：列表可按状态/类型筛选和搜索；「新建文章」进入编辑视图（一次只做一件事），可填标题/slug/类型/发布时间/标签/摘要/封面/正文；**发布时间是日期+时间控件（`datetime-local`，北京时间、精确到分钟；旧只有日期的文章按当天 00:00 处理）**；支持工具栏和实时预览；草稿可「保存草稿」「发布」，**已发布文章用「保存修改」直接保存并保持发布**，另有「取消发布」「删除」（二次确认）；保存后 slug 锁定，离开未保存内容会提示。
  1.1 **自动打开/快捷操作**：`/owner/?post=<slug>` 会自动打开该文章；`&focus=date` 会把焦点定位到发布时间。博客列表和动态文章页（仅站长登录时）有「编辑 / 改时间 / 删除」快捷按钮；删除走 Firestore ID Token + 规则校验。静态 Markdown 文章不在站长中心管理（《博客开张》已迁移到 Firestore，旧地址保留重定向）。
  2. **公告**：文字（不限字数，仅受 Firestore 单文档大小限制）、任意多条链接（每行 URL + 可选链接文字，可增删）、显示范围、启用开关、**公告级别（普通 / 紧急，2026-12-26 新增）**；保存前实时预览（含级别徽标与说明）；普通只在导航下方出公告条，紧急才自动弹一次克制弹窗；「换新 ID（重新显示公告条）」生成新 ID 让关闭过公告条的访客重新看到公告条，紧急弹窗仍受同访客 7 天冷却与已读记忆限制，不会无脑重弹；「重置为已保存的内容」放弃未保存改动。
  3. **其他工具**：用户管理、站长留言箱、声库实验室、玩家汇总、旧管理页、Firebase 控制台入口（均新窗口/`noopener`）。
- 前台读取：`/blog/` 会合并静态文章与 Firestore 已发布文章；在线文章地址 `/blog/post.html?slug=...`。列表/文章页统一显示发布时间（`YYYY-MM-DD HH:mm`，旧 date-only 保留只显示日期）和「阅读约 X 分钟」；列表可切换按时间新→旧/旧→新。公告由站点外壳优先读 Firestore `site_announcement/current`，失败时回退 `site-config.js` 的默认值。
- 真正权限由 `firestore.rules` 强制，前端隐藏入口只是体验；遇到权限错误会显示中文提示，不会直接显示英文异常。
- 修改代码时：`owner/index.html` 引用的 `owner.css?v=` / `owner.js?v=` 要同步 bump；共用外壳的 `site-shell.js` / `style.css` / `login.js` / `site-pages.css` 版本号也要按仓库惯例更新并更新 `sw.js` 预缓存。


## 站长登录欢迎动画（2026-12-24）
- 触发：只有站长（`uid === window.SITE_OWNER_UID` 且 `emailVerified === true`）在一次**主动登录动作**完成后才会显示一次金色「站长，欢迎回来」。
- 覆盖登录入口：首页登录弹窗（Google/GitHub/邮箱）、`/owner/` 登录（Google/GitHub/邮箱）；各入口在发起登录前调用 `OwnerWelcome.arm()`（位于 `js/owner-welcome.js`）。**2026-12-26 起 `/tts-web/` 对所有人公开，不再有登录入口，也不再加载本模块。**
- 不触发：刷新/重新打开时已登录、普通账号、游客、认证令牌刷新、同一登录动作的重复回调。退出后再次登录会重新触发。
- 文件：`js/owner-welcome.js`、`owner-welcome.css`；在 `index.html`、`owner/index.html`、`tts-web/index.html` 引入；主站 SW (`maomao-v98`) 与 TTS SW (`tts-web-v28`) 已更新预缓存。
- 动画：0.65s 缩放入场 → 停留 3 秒（金色扫光 2 次）→ 0.4s 淡出；总时长约 4.1 秒；`pointer-events:none` 不挡操作；`role=status` 读屏播报一次；`prefers-reduced-motion` 下取消缩放与扫光、约 3 秒后淡出。
- 未来若登录方式改为跳转/刷新，入口可调用 `OwnerWelcome.arm(true)` 写入一次性 `sessionStorage` 标记（2 分钟内有效，消费即删）；当前弹窗登录只使用内存标记，刷新不会误触发。
- 验证记录：本地首页/站长中心/TTS 用站长 UID 自定义令牌（先 arm）触发；普通账号与游客无节点无闪现；刷新/重新打开/令牌刷新不重播；退出再登录可重播；320/390/768/1440 明暗截图在 `重构验证/welcome/`。未用真实站长密码或第三方弹窗完成登录（无凭据、线上自动化被反爬拦）。


## 公告多条链接 / 字数（2026-12-25）

- 数据结构：`site_announcement/current` 新增 `links: [{url, text}]`（`text` 可为空）；空 URL 行不保存。保存时同时把第一条镜像到旧 `link`/`linkText`（旧字段可选，便于旧缓存页面/旧回退读取）；没有链接时不写旧的 `link`/`linkText`。读取优先 `links`；旧文档只有 `link`/`linkText` 时自动当作一条；`site-config.js` 的旧格式回退也兼容。
- 字数/长度：公告文字、链接文字、链接 URL 的长度上限取消（`text` 仍为字符串；Firestore 单文档自然大小限制之外不设硬限制）。客户端计数显示「已输入 N 字」，不再显示 `/300`；`links` 数组不设数量上限。
- 编辑：初始空一行；「＋ 添加链接」追加；每行可删除；添加后聚焦新 URL，删除后聚焦相邻 URL；无效 URL 时报中文行号错误且不写库；空行忽略。`annPreview` 按顺序显示全部有效链接。
- 版本：`owner/owner.js v7`、`owner/owner.css v3`、`site-shell.js v16`、`main.js v18`、`SW v113`（2026-12-25）。
- 验证：见 `ann-multilink-test.out.json`、`ann-multilink-front-test.out.json`；长文/长 URL/长链接文字、多链接、旧数据加载、非站长拒绝、测试后恢复线上公告均有记录。


## 公告弹窗（2026-12-25 的“只能点确定关闭 / 全量首访弹窗”已于 2026-12-26 取消）

以下为 2026-12-26「第一印象调整」后的现行规则（覆盖旧实现与旧验证记录）。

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

### 3. 版本与验证（2026-12-26）
- 版本：`site-shell.js v21`、`site-system.css v23`、`main.js v26`、`login.js v26`、`contact.js v5`、`owner/owner.js v9`、`owner/owner.css v5`、`SW maomao-v121`（注册 `sw.js?v=121`）；`site-config.js v7`、`site-pages.css v18` 未改动。
- 验证：本地真实 Chrome（无头）全新 profile / 清存储的 1440、390、768、320 首屏与登录、留言提示、普通/紧急公告本地 mock Firestore REST 全部分支、冷却/换 ID/独立记忆/不叠层/站长中心 mock 编辑保存/亮暗/reduced/键盘；Pages 构建后线上真实 Chrome 桌面与手机新访客复验。真实线上公告数据与规则均未写入或改动；站长真实登录、真实 OAuth/Turnstile 完整登录提交和真实 TTS 合成仍建议本人用真实账号走一遍。


## 2026-12-26（第二轮）TTS 公开、站长入口统一隐藏、后端安全加固

### 1. TTS 声库实验室对所有人公开
- `/tts-web/` 是纯浏览器本地合成（sherpa-onnx wasm + MeloTTS），不经过 `maomao-admin-api`，不需要也不会拿到任何站长令牌/管理凭据。公开化移除了整页登录遮罩、用户状态条、Firebase app/auth SDK、firebase-config.js 与 owner-welcome 脚本/样式；`tts-web/app.js` 在加载后直接 `startWorker()`，不再有 `__ttsGate*` 回调、3 秒兜底或任何站长 UID 检查。
- 引擎胶水/wasm/.data 改为与页面同源（`tts-web/tts-worker.js` 用 `new URL("./", self.location.href)` 推导，线上即 `https://maomaowang.top/tts-web/`，本地预览即 `http://127.0.0.1:PORT/tts-web/`），不再写死旧 `maomao1ovo1.github.io` 再 301。模型仍只从公开仓库 `maomao-site-assets` 的 `tts/` 原始地址读取；文字只经 postMessage 给同源 Worker、本机合成，不上传。
- 首页作品卡、共享抽屉/页脚、`/tts-web/` 本身都对未登录游客、普通登录用户、站长公开；亮暗主题、加载进度、首次约 170MB 大体积提示/缓存说明保留。旧页面 `/games/tts.html`（原本仅站长且依赖 127.0.0.1:3081 本机服务，公开访客不可用）改为安全跳转到 `/tts-web/`，不再有仅站长门槛或坏掉的合成表单。
- 公开的只有浏览器本地合成能力；`maomao-admin-api` 里遗留的服务端 `/api/tts*`、`/api/prefs`、`/api/tts/lexicon` 仍只供站长使用（未向普通用户/游客开放任何服务器合成额度或凭据）。公开 TTS 输入受 HTML 控件范围与 `tts-web/app.js` 校验约束（文本来自本地 textarea，只进相同源 Worker；读音纠正本地解析/存储）。
- 版本：`tts-web/app.js v28`、`tts-web/tts-worker.js v23`、`tts-web/sw.js VERSION tts-web-v33`（CORE 移除 owner-welcome 资源）；`games/tts.html` 改为纯跳转页。

### 2. 站长/管理入口只对真实站长显示
- 统一判定：`site-config.js` 暴露 `window.MMOwner.isOwner(user)` = 真实 Firebase User、`user.uid === SITE_OWNER_UID` 且 `user.emailVerified === true`，严格布尔；同时提供 `MMOwner.onChange(cb)` 按需复用/加载公开 Firebase Auth SDK（页面已有 SDK 则复用；否则异步加载公开 `firebase-config.js` 与官方 compat app/auth；失败/离线保持非站长、不抛未捕获异常）。
- 共享外壳 `site-shell.js`：顶栏「站长」和抽屉「站长入口」默认**不插入 DOM**；只有 `MMOwner.onChange` 报告真实站长才插回原位置，退出/降权立即移除。游客与普通登录用户页面中没有任何站长/管理链接，手机抽屉同样不可见。
- 首页账号菜单 `#accOwnerSection`、登录欢迎动画 `js/owner-welcome.js`、博客快捷操作 `blog/blog-admin.js` 全部走 `MMOwner.isOwner`（或同款严格兜底）；缓存 `authUser` 恢复时第三参传 null，不显示站长入口；普通用户主动登录不会播放金色欢迎动画，只有站长主动登录才播放一次。
- 管理页统一：`games/admin.html` 删除“显示名含毛毛/maomao1ovo1就放行”的危险旧逻辑，改 `MMOwner.isOwner`；`games/users.html`、`games/allplayers.html` 删除可逆混淆的邮箱匹配，改 `MMOwner.isOwner`；`games/contact-manager.html` 不再“只要登录就显示面板”，改仅真实站长显示/请求；`games/ranking.html` 删除读可篡改 `localStorage.authUser` 邮箱/昵称正则显示「管理」的逻辑，改 `MMOwner.onChange`，站长当前昵称高亮也只在真实站长时添加。
- 直接访问处理：`/owner/` 加载态不显示后台标题（`#ownerHead` 默认 hidden，仅 `ownerWork` 时显示）；未登录只显示「这里是站长自留地」登录卡 + 回首页/去读博客；普通登录用户（含站长 UID 但邮箱未验证）只显示「这里是站长自留地，你不是站长哦」+ 回首页 + 退出当前账号，不加载文章/公告，不显示任何后台表单、工具或数据；站长本人显示原完整工作台。
- 其他管理页（排行榜管理、用户管理、玩家汇总、站长留言箱）：页面标题默认中性友好文案，真正管理标题 `#adminPageTitle` 默认 `display:none`，`#panel` 默认隐藏且只有真实站长才展示；未登录显示友好登录引导与「回首页」，普通登录用户显示「这里是站长自留地，你不是站长哦」+「回首页」；普通用户不会调用 `/api/users`、`/api/feedback/list` 等后台接口，登出时清空已渲染的表格/留言/令牌引用；异步请求返回时再次确认仍是真实站长才渲染，防止加载中途退出后旧数据残留。
- 前端隐藏只是体验：Firestore `isOwner()`（UID + `email_verified`）与后台 API 的独立令牌校验仍是真正边界；本次未放宽任何规则。

### 3. 后端 maomao-admin-api 安全加固（2026-12-26，独立私有仓库）
- 站长判定统一 `OWNER_UID`（默认与 `site-config.js` / `firestore.rules` 相同）+ `email_verified === true`（若配置 `OWNER_EMAIL` 还要求已验邮箱匹配）；不再只比邮箱，更不认显示名/本地缓存/客户端 uid/role。每个敏感接口独立 `verifyIdToken`（8 秒超时）；未登录 401、非站长/未验证 403。
- 全局：`trust proxy`、安全响应头（nosniff/DENY/Referrer-Policy/Permissions-Policy/CSP/HSTS/no-store/自定义构建号）、`x-powered-by` 关闭、JSON 仅普通对象（拒绝数组/null/异常类型/原型污染字段）、512KB 请求体上限、25 秒请求超时；统一中文错误且不返回堆栈/路径/第三方原文；日志只记错误码。
- 输入校验：留言发送 `{name,text}` 仅这两个字段，必须字符串、trim 后非空、昵称 ≤20/正文 ≤500、拒绝 NUL/控制字符与昵称换行；uid 只取已验 token；同 IP 或同 uid 60 秒内最多 1 条；每 IP 另有分钟级限频。留言删除仅 `{id}` 字符串 1–64 位安全字符且拒绝 `__proto__`/`constructor`/`prototype`；留言列表只接受空对象；`/api/hello` 仅 `{device}` 字符串 ≤64 安全字符且按 token uid 节流；`/api/users` 仅固定官方 Admin SDK `listUsers(1000)` 与固定集合读取；`/api/tts` 仅站长且文字 ≤50000/数值必须有限 number 并按白名单范围夹紧；`/api/prefs` 严格数值类型/范围；`/api/tts/lexicon` 限 20000 字符/2000 行。
- `/api/diag` 改为仅站长可读的脱敏状态；公开 `/api/health` 只返回 `{ok,build}`；新增未知接口统一 404 JSON；TTS 任务 ID 继续用 16 字节密码学随机值，并定期清理超 1 小时任务/临时音频。
- 本地攻击测试（真实 Express + 假 firebase-admin/假 TTS，79 项全通过）覆盖：未登录/普通用户/未验证站长/错误邮箱站长访问 `/api/users`、`/api/feedback/*`、`/api/tts*`、`/api/prefs`、`/api/diag`；伪造 `uid/role/email` 多余字段；数组/null/畸形 JSON/超 512KB/原型污染字段；非字符串/超长/控制字符/注入型留言 ID、设备码、任务 ID；错误类型/越界数值；限频 429；异常日志脱敏。线上匿名只读攻击面复验见本轮最终汇报；无真实站长/普通测试账号凭据，线上正向登录接口回归由本地 mock 覆盖并如实说明。

### 4. 版本（2026-12-26 第二轮）
- `site-config.js v8`、`site-shell.js v22`、`login.js v27`、`owner/owner.js v10`、`js/owner-welcome.js v2`、`blog/blog-admin.js v3`、`main.js v27`（仅 SW 注册地址随缓存更新）、`SW maomao-v122`（注册 `sw.js?v=122`）；`tts-web/app.js v28`、`tts-web/tts-worker.js v23`、`tts-web/sw.js VERSION tts-web-v33`。其它未改资源（site-system v23、site-pages v18、owner.css v5、contact.js v5 等）不回退。


## 2026-12-26（第三轮）留言箱端到端蜜罐

### 1. 旧实现为什么不够
- 旧 `index.html` 里的 `#contactHoney` 只是前端隐藏输入框；`contact.js` 发现它有值就在本地直接 `closeContact(); return;`，**请求根本不发**。
- 后端 `/api/feedback/send` 当时白名单只有 `name,text`，没有蜜罐判定。机器人只要绕过前端直接 POST，旧蜜罐完全无效；同时旧字段 id 直接叫 contactHoney，容易暴露。

### 2. 前端改造（真实浏览器无感、机器人仍会被送进后端裁决）
- `index.html` 留言弹窗：移除旧 `#contactHoney`；新诱饵是 `<input id="contactCompanyUrl" name="company_url" type="text">`，伪装成普通“公司网址”栏目，无 label / placeholder / aria-label / title。
- 隐藏与防误填：绝对定位到屏幕左侧之外（测试实测 rect.left 约 -9486/-9979，1×1 px、opacity:0、overflow 裁剪、pointer-events:none），不占布局、不改弹窗外观/手机布局；`tabindex="-1"` 使真实 Tab/Shift+Tab 不经过它；`aria-hidden="true"` 使其在 Chrome 无障碍树中被忽略（读屏不读）；`autocomplete="off"`、`autocapitalize/autocorrect="off"`、`spellcheck="false"`，并加常见密码管理器忽略标记 `data-lpignore` / `data-1p-ignore` / `data-bwignore`。
- `contact.js`（v6）：实时提交不再在前端直接 return 丢弃；总是读取诱饵（截到 ≤200 字符、不 trim）并把 `company_url` 一并放进发往 `/api/feedback/send` 的 JSON。攻击脚本即使能填写诱饵并点击发送，也会把值真实送到后端；后端返回与正常成功完全相同的 200 `{"ok":true}`，前端照常显示「留言已发送」并关闭。
- 待补发队列：真人空诱饵失败入队条目同样带 `company_url:""`；命中诱饵的提交（无论成功响应还是网络失败）**不入队、不补发**，网络失败时对外仍只给正常成功提示。`flushQueue` 启动时再用 `filterQueueForFlush` 兜底：任何被污染的 `company_url` 非空/非空串异常条目直接丢弃、不取令牌、不发请求；旧客户端没有 `company_url` 字段的真人队列条目照常补发，并在补发请求里归一化为空串。旧版/损坏的非数组队列安全按空处理。

### 3. 后端改造（maomao-admin-api/index.js，构建 sec-20261226-2）
- `/api/feedback/send` 白名单扩展为可选 `company_url`，并在 `requireUser` 独立验签后校验：缺省视为空串；出现必须是字符串且 ≤200 个 UTF-16 码元，否则 400「参数不正确」。旧客户端只传 `{name,text}` 完全兼容。
- 非空（含仅空白字符、仅诱饵没有 name/text 也按“只要非空”处理）：在每 IP 全局 `rateLimit("feedback",20,60000)` 之后、留言 `fbAllow` 与 Firestore 写入之前，累计内存计数并返回与正常成功一模一样的 HTTP 200 + `{"ok":true}`（Content-Type 相同）。不调用 Firestore、不进留言箱、不触发任何通知、无入队/重试；正常 `company_url` 为空或没传时原令牌、类型/长度/控制字符校验、同 uid/IP 60 秒限频与写入流程不变，且诱饵字段永不写进 Firestore。
- 日志只输出 `[feedback-honeypot] hit count=N`（进程重启归零的内存计数），绝不记录诱饵值、昵称、正文、令牌、IP 或 uid；异常仍只记错误码。内置计数不新增公开接口。
- /api/feedback/list、/api/feedback/delete、/api/users、/api/tts*、/api/prefs 等鉴权与限频均未放宽。

### 4. 测试与版本
- 后端隔离攻击测试（真实 Express + 假 firebase-admin/假 TTS）：90/90。新增覆盖：蜜罐命中与正常成功响应逐字段一致、零 Firestore add/write、日志仅计数；空白也算非空；缺 name/text 仍假成功；200 字符边界；201 字符/数字/null/数组/对象/布尔全部 400；夹带 role/uid 多余字段 400；未登录带蜜罐 401；蜜罐不消耗正常留言限频名额；`company_url:""` 正常写入且不落库该字段；原有 60 秒限频仍 429。
- 真实 Chrome + 本地预览真实前端 + 本地真实 Express（假 firebase-admin/内存 Firestore，不连真实 Render/Google/生产数据）：端到端验收 53/53。覆盖 1440/390 × 亮暗四组合下诱饵屏幕外不可见/不可点/不可 Tab/无障碍树 ignored/视觉布局与零异常；普通登录账号（本地 mock SDK 身份）真实点击发送后后端写一条、站长留言箱真实 UI 显示并真实点击删除、数据库清空；手机 390 亮色真实浏览器机器人填诱饵提交 → 收到与正常成功完全相同的 200 与成功提示，但留言箱/数据库零新增零日志泄内容；诱饵+断网不入队不重试；队列污染条目绝不补发而旧客户端条目照常补发成功；真人断网入队重开页面自动补发成功；普通用户调管理接口 403、游客（含带诱饵）401。另回归原有留言登录提示测试 23/23。
- 版本：`contact.js v6`、`main.js v28`（仅 SW 注册地址随缓存同步，引用页与 SW CORE 同步）、`SW maomao-v123`（注册 `sw.js?v=123`）；`index.html` 同步引用；`firestore.rules` 未改动。
- 边界与限制：蜜罐是降噪手段不是身份认证，高级机器人可以不填；无真实普通账号/站长 OAuth 凭据，所以本地端到端用真实产品代码 + mock 身份 + 假云服务验证，未在生产写入测试留言；线上部署后做真实浏览器只读/拒绝类复验（真实线上访客，身份仍用 mock SDK）。
- 未做可选“假后台登录/备份导出”诱饵入口：它会新增公网接口与统计视图，扩大攻击面和维护成本；本轮优先把必需的留言表单端到端蜜罐做扎实，暂不增加。


## 2026-12-26（第四轮）假旧后台诱饵入口与站长蜜罐看板

### 1. 诱饵入口（只给扫描器/自动化踩，不服务真实业务）
- 地址：`https://maomaowang.top/old-admin/`（目录 `old-admin/index.html`、`style.css?v=1`、`app.js?v=1`）。**正常导航、页脚、首页、站长中心、sitemap、普通错误页均没有任何指向它的链接**；`robots.txt` 的 User-agent * / Googlebot / Baiduspider / Bingbot 四组都加了 `Disallow: /old-admin/`，页面自身 `meta robots="noindex, nofollow, noarchive"`、`referrer=no-referrer`。只有知道地址的站长或扫描器能直接进入；正常访客不误入。
- 外观：独立的旧式深蓝灰“站长管理登录 / 数据维护入口”卡片，有管理员账号输入框、登录密码框、记住登录状态装饰、忘记密码装饰、登录后台按钮与安全提示。页面可见文案**不出现“蜜罐/诱饵/honeypot”**等暴露词；样式完全独立内联文件，不加载全站 CSS/字体/图标库，手机 390 与桌面 1440 都正常。
- 隔离：不加载 site-config.js、login.js、owner/owner.js、owner-welcome.js、contact.js、site-shell.js、gate.js、firebase SDK、firebase-config.js 或任何真实后台脚本；`window.firebase`/`OwnerWelcome` 均不存在。不调用 Firebase Auth、不签发/保存 token、不写 localStorage/sessionStorage/cookie、不打印控制台、不触碰真实用户/文章/公告/留言。
- 行为：加载时 `fetch(API_BASE + "/api/honeypot/visit", {body:"{}", credentials:"omit", keepalive:true})` 发轻量 beacon（失败静默，不影响假登录记录）；提交表单只把 `{username,password}` POST 到 `/api/honeypot/login`（无 Authorization、无 Cookie）。后端正常形状永远 401「账号或密码错误」；前端无论返回什么都只显示失败提示，不跳转真实后台、不进入成功状态；请求结束清空密码框。页面代码注释里有中文说明（源码中的 API 路径/注释不等同于可见文案）。

### 2. 后端蜜罐接口与最小化记录（maomao-admin-api，构建 sec-20261226-4）
- `POST /api/honeypot/visit`：公开 beacon，仅接受空对象 `{}`（白名单拒绝多余字段/查询参数）；按 IP 限频 30 次/分钟；写一条 `visit` 事件，返回 204 无内容。
- `POST /api/honeypot/login`：公开假登录，仅接受 `{username,password}`，两者必须是字符串，账号 1–128、密码 1–256 个 UTF-16 码元；多余字段/非字符串/空值/超长返回 400「请求参数不正确」，但通过限频的这次请求仍只记一条最小 `login_attempt` 事件（恶意类型/超长也能被看板看到，不存任何内容）。正常形状在写入事件后固定/随机延迟 200–449ms，统一返回 `401 {"error":"账号或密码错误"}`；**从不返回成功、不发 token、不设 Set-Cookie、不写 Location、不查询真实 Firebase 用户**。按 IP 限频 10 次/分钟；请求体仍受全局 512KB 上限（超限 413，不写事件）。
- 记录集合 `honeypot_events`，每条形如 `{ ts: serverTimestamp, type: "visit"|"login_attempt", source: "198.51.100.42 · Chrome / Windows", path: "/old-admin/" }`。`source` 由服务端从可信客户端 IP 与 UA 推：**按站长要求完整保存来源 IP，不再掩码或哈希**——IPv4 为点分十进制原样（如 `198.51.100.42`），IPv6 为小写规范化后的完整地址；UA 仍只归类浏览器（Edge/Opera/Firefox/Chrome/Safari/curl/脚本客户端/其他）与系统（Windows/Android/iOS/macOS/Linux/其他）大类。**不存 username、password、原文、完整请求体、完整 UA、Cookie、Authorization、令牌或其它业务数据**；后端不记录含凭据的日志（出错只记错误码）。
- 自动清理：每次成功写入后删除最多 50 条超过 30 天的旧记录，并把集合总量压回最多 200 条（按 ts 新→旧保留）；统计接口只读最多 200 条、最近最多返回 50 条。高并发可能短暂略超，但每次写入都会继续清理。无公开删除接口，只有 Admin SDK 可管理。
- `GET /api/honeypot/stats`：只允许站长。`requireOwner` 独立验 Firebase ID Token：无令牌/假令牌 401，普通用户/未验证站长/错邮箱 403，且拒绝统计前不会查询 honeypot_events；多余额外查询参数 400。站长返回 `{ok:true,total,today,recent:[{time,type,source,path}]}`，total 为当前保留记录数，today 为按北京时间（UTC+8）今日零点起算数量，recent 新→旧最多 50 条；仅白名单字段，不把 Firestore 文档其它字段/ID 原样透出。按 IP 限频 60 次/分钟。`honeypot_events` 不增加任何客户端规则，沿用 firestore.rules 兜底默认拒绝。

### 3. 站长蜜罐看板（/owner/honeypot.html）
- 入口：真实站长登录 `/owner/` →「其他工具」→「蜜罐看板」卡片（`#ownerToolHoneypot`，位于仅站长工作台 #ownerWork 内）；直达 `https://maomaowang.top/owner/honeypot.html`。不在全站共享导航/抽屉/普通用户任何可见区域出现；看板页不链接诱饵地址。
- 三层权限：① 站长中心入口对游客/普通用户不可见；② 看板页默认只显示“正在确认站长身份”，用 `MMOwner.isOwner`（真实 User + UID + emailVerified）确认后才显示看板并请求数据，非站长（含未登录/普通用户/未验证站长）只显示「这里只有站长能看」，不发任何统计请求、不渲染数据，退出/降权立即清空；③ 数据只来自带 Bearer 的站长接口 `GET /api/honeypot/stats`，后端 requireOwner 永远独立拦截。前端不直读 Firestore、不硬编码记录。
- 展示：累计命中、今日命中两张大数字卡；最近记录桌面为表格（时间/类型/来源概览/路径），<=640px 手机自动变为每条一张堆叠卡片；类型颜色标签区分「打开了假后台」「试了登录」；时间按北京时间显示；无记录显示安静空状态「这里还很安静」；有手动「刷新数据」按钮（忙碌时「刷新中…」、禁用防连点、完成后短暂提示「已刷新。」）；网络/500/503 等加载失败显示中文「读取失败…」提示并保留上次成功数据，401/403 立即收回看板转拦截卡。全部记录内容由 createElement + textContent 纯文本渲染。
- 样式：复用 site-system.css / site-pages.css 的亮暗 --mm-* token，新增 `owner/honeypot.css?v=1`；桌面 1440 居中宽版、手机 390 单列；不引入外部依赖。默认深色与全站一致，主题切换/刷新保持。

### 4. 验证与版本（2026-12-26 第四轮）
- 后端隔离安全/回归测试（真实 Express + 假 firebase-admin/假 TTS/内存 Firestore）：113/113。新增覆盖：visit/login 存储字段白名单与完整 IPv4/IPv6 来源（IPv6 小写规范化完整显示）、假登录统一延迟 401 无 token/Cookie、特殊字符/中文/emoji/边界长度安全、10 类恶意类型/超长/空值/多余字段400、原型污染/畸形JSON/超512KB、IP 限频 visit30/login10、stats 游客401/假token401/普通403/未验证403/多余参数400/站长200白名单、今日数按北京时间与旧记录不计今日、超30天清理+200条上限、日志/存储无账号密码哨兵、不调用真实验签/留言集合。
- 真实 Chrome 端到端（本地真实前端 + 本地真实 Express + 假云服务，全部仓库外夹具）：32/32。覆盖站长空状态→游客桌面打开诱饵页 beacon 记录 visit→提交明显假账号密码收到统一401且页面仅显示失败→站长点击刷新看到2条且类型/来源/时间/路径正确→模拟500显示友好中文并保留旧数据→手机390亮色普通登录身份打开/提交诱饵仍不加载Firebase→站长刷新4条→游客/普通用户直达看板只见拦截卡且零统计请求→站长看板 1440暗/1440亮/390暗/390亮表格/堆叠卡/主题/零溢出→站长中心真实/普通/游客三身份入口显隐与工作台正常→清理后看板恢复空状态。诱饵页桌面/手机均截图检查外观，无“蜜罐/诱饵”可见字样。
- 既有功能回归：留言表单 company_url 端到端蜜罐 53/53 仍通过；后端原 90 项均在113项中通过；真实站长中心工作台显示/游客登录卡/普通用户只读提示正常（身份用本地 mock SDK 模拟）；未改动 contact.js/index.html 表单/owner.js/login.js/Firestore 规则。
- 版本：`main.js v30`（SW 注册地址随缓存同步）、`SW maomao-v125`（注册 `sw.js?v=125`，CORE `/main.js?v=30`）；新增 `old-admin/style.css?v=1`、`old-admin/app.js?v=1`、`owner/honeypot.css?v=1`、`owner/honeypot.js?v=1`；`owner/index.html` 仅添加站长工具卡片；`contact.js v6` 未改。主站其它旧版本未回退。
- 边界：无真实普通账号/站长 OAuth 凭据，因此所有数据写入/读取/清理/捕获看板完整链路均在本地真实产品代码 + mock 身份 + 假 Firestore 验证；线上仅做真实页面/资源/权限拒绝类只读复验，不向生产 honeypot_events 写入无法清理的测试命中。站长上线后可亲自打开 `/old-admin/` 提交任意明显假账号密码，再进看板刷新即可看到真实记录（生产记录会按 30 天/200 条自动清理，也可在 Firebase 控制台用 Admin 权限手动清除测试数据）。

- 2026-12-26 第四轮修订：按站长明确要求，假后台蜜罐的 `source` 改为保存并展示完整 IP（IPv4 原样、IPv6 规范化），不再掩码或短散列；看板文案同步更新，后端构建 `sec-20261226-4`、`main.js v30`、`SW maomao-v125`。此前旧版本已写入的掩码/散列记录不可逆、无法还原成完整 IP；新版本起新写入的记录才完整显示。账号、密码原文、请求正文、完整 UA/令牌仍不保存。


## 2026-12-26（第五轮）访客文案去模板腔与页面主次梳理

- 范围：只改面向访客的文字、按钮/标题、区块分组顺序和实现主次的 CSS；业务脚本、路由、数据、账号权限、公告系统、登录、过渡动画、留言/蜜罐、游戏玩法、站长后台功能均未改。保留原句「把脑子里的点子，做成真能用的东西。」「也拍照、听歌、折腾硬件。」「写代码、记想法，也写一点不想忘的感言。」等。
- 首页：首屏「先看代表作」为主按钮，「玩小游戏」「读博客」为次入口；精选作品收成 4 个代表（共鸣之塔/ Baigong 工具袋 / 太阳系 3D / 网页 TTS）+ 更轻的「还在折腾」实验链接卡（硬件测试大厅、JS 渲染演示、GitHub）；删掉重复的 Baigong 工具卡、单独的音乐大节、旧内容角落的太阳系/音乐重复卡；摄影、视频、dizzylab 收藏合成「随便逛逛」个人角落（保留 #works/#music 锚点），常听专辑与 dizzylab 账号外链保留；常用工具只留天气（改叫「顺手查一下」）与 API 余额两个小部件；关于区保留自述和技能标签，联系卡只留「去留言」主按钮及《共鸣之塔》致谢页，重复 GitHub/工具站入口交给导航/页脚/作品区。
- 共享外壳：NAV 主入口缩成 首页/博客/游戏/作品(/#projects)；排行榜、硬件测试、网页 TTS、太阳系 3D、摄影（原「作品」标签修正为摄影）、视频作品、音乐收藏、JS 渲染演示、在线工具站、GitHub 收进 EXTRA，桌面新增原生 details「更多」下拉（点外部/Esc 关闭并还焦点），手机抽屉「更多」继续全部可点；站长入口默认不插入的结构保持不变。页脚简介改为更口语的「写代码、做游戏，也拍点照、听点歌。」，第三列标题改「做的东西」，所有原页脚链接保留。
- 子页：博客列表去掉英文 BLOG 小标，压缩页头留白、筛选工具条改成轻边框次要主次，空状态/筛选无结果改口语，动态文章失败提示改友好中文；游戏大厅去掉 GAMES/MINI GAMES/FEATURED 装饰标，首屏主按钮改为「先挑个小游戏」并锚到列表，排行榜变次按钮，游戏说明写具体玩法，塔防文案更直白；打字测试示范句换成站长口吻；硬件测试去掉英文装饰小标，一屏先看标题+15项说明+测试卡，去游戏大厅链接降为底部小链接，电池副标题说人话；网页 TTS 标题改「把文字念出来」，顶部提示、滑杆说明、读音纠正和底部说明去掉技术堆砌/过多 emoji，保留引擎 MeloTTS(MIT)、模型约170MB、首次约10~30秒、调整后约10~15秒等事实；音乐收藏去掉英文小标，标题「我的 dizzylab 收藏」，说明/底部徽章解释改口语，保留五张专辑和官方链接。
- 版本：site-pages.css v19（追加 More 下拉、首页三列精选/工具 pair/内容三列，不改旧规则语义）、site-shell.js v23、blog.css v5、blog/dynamic.js v5、main.js v31（仅 SW 注册地址随缓存同步）、SW maomao-v126（注册 sw.js?v=126，CORE 同步）、tts-web/sw.js VERSION tts-web-v34（TTS index HTML 改变）；scripts/build-blog.mjs V 表已同步 sitePages19/siteShell23/blogCss5/dynamicJs5。
- 验证边界：无真实凭据的登录/站长功能仅做本地 mock 回归；真实浏览器巡检与截图保存在仓库外 _tmp。业务 DOM id（如 #projects/#games/#tools/#works/#music/#about、#tdUpdateBtn、#weather-box、#tokens-box、#blogList/#blogEmpty、游戏 hooks）与链接保留。


## 2026-12-26（第六轮）音乐官方徽章补齐与游客细节修复

- 音乐：逐张访问官方专辑页并读取官方生成的嵌入代码，确认为五个 slug：manmanchangye、dwu、wuchuanfang、STXH1、DLCD06。观察：无斜杠 `/embed.svg?id=…` 对五张（甚至不存在 ID）都返回同一张《漫漫长夜》SVG（含 CDN HIT）；带尾斜杠 `/embed.svg/?id=…` 在同一官方域名返回各自正确标题的 SVG。页面使用 `https://www.dizzylab.net/embed.svg/?id=…` 外链图片，五张全部补齐；真实 Chrome 渲染核对标题，徽章只显示标题与 dB 数值，不显示作者；作者字段与官方页元数据逐一核对。仓库未新增任何 SVG/封面/音频，仅改 `music.html` 外链引用与排版。
- `music.html`：五张等宽等高（明确 5/3/2/1 列 + `grid-auto-rows:1fr`）、徽章在按钮前、按钮 `margin-top:auto` 沉底；加载失败保留 alt 与不破版；底部开发排查话改为一句游客说明；`music/README.md`、`NOTICE.md`、README 的许可/功能叙述同步。
- 首页：`index.html` 副标题改「这几样…」、小实验卡改名「硬件测试和 JS 小实验」；塔防技术链接和 `#tdUpdateBtn` 保留但收进 `details.mm-dev-links`「开发者入口」，普通入口仅「试玩《共鸣之塔》」「下载 APK」；昵称文案改「想上榜？先起个名」并说明不填也能玩（id/保存逻辑不变）；`#tokens-privacy` 明示 Key 只在本机浏览器且不上传站长；视频卡加暂未上线标注，`video.html` 去掉「持续更新中，敬请期待」预告口吻。
- 排行榜：`games/ranking.html` 标题/文案改「大家的成绩 / 全站小游戏的上榜记录」，收紧标题区与面板间距；默认总览全部游戏（各前 3），保留单游戏前 20；公开显示层 `isPublicScore` 仅保留正数、非空且非站长默认名 OWNER 的记录，避免把 666/2 分和 0 分空记录当门面。未删除或改动 Firestore 任何成绩，管理页/上报/规则未改。
- 天气与时长：`weather.js v5` 不再用 region 或硬编码北京替代真实城市，IP 返回 Tokyo 时显示层本地化「东京」，缺城市换下一源，全失败（含点网络定位失败）统一显示「没认出你的城市，直接输入城市名…」；手动城市仍优先并用 encodeURIComponent。当前开发机出口 IP 的定位结果确为 Tokyo，这是 IP 定位优先的真实结果而非默认值。`06-uptime-counter.js v3` 从第一个非零单位显示（当前「149 天…」），负差按0秒。
- TTS：`tts-web/index.html` 默认只突出文本框、语速/音色及预设、合成并试听（下载为次要按钮），音量/情绪/韵律/停顿/读音纠正收进原生 details「更多设置」，全部原 DOM id/功能保留，placeholder 改「欢迎来到毛毛的网站」；`app.js v29`、`tts-worker.js v24` 把阶段、进度、错误、合成结果显示改成自然中文（技术详情只 console.warn），失败后忽略迟到阶段消息；模型 URL、170MB 说明、进度计算、合成/下载逻辑未改。
- 版本：`site-pages.css v19→v20`（所有引用同步）、`main.js v31→v32`（仅注册地址/注释随缓存）、主 `sw.js CACHE_NAME maomao-v126→v127`（CORE 同步 site-pages v20/main v32）、`weather.js v4→v5`、加载器 v6→v7、`06-uptime-counter.js v2→v3`、TTS app v28→v29 / worker v23→v24 / TTS SW v34→v35；`scripts/build-blog.mjs` V.sitePages→20；未改 site-shell/site-system/tokens.js/业务权限/后端/Firestore 规则。
- 验证与证据（均仓库外 `_tmp`）：官方徽章真实 Chrome 直接渲染与 SVG 响应证据在 `_tmp/music-badge-audit`；本地真实外网/只读成绩巡检 56/56、可控网络夹具回归 45/45、TTS 主按钮亮暗计算样式专项均通过；截图在 `_tmp/comment-audit/play/shots/round6-after`，JSON/日志在 `_tmp/comment-audit/copy-audit/round6-*`。


---

## 2026-12-27 下午 · 站长中心重做收尾（手机端验收版）

### 打开后先看总览
- `/owner/` 默认落在「总览」：文章（总数/已发布/草稿/最近修改）、当前公告（线上已保存或内置默认、级别、启用/范围/链接数/更新时间）、最近留言（共几条 + 最近 3 条）、蜜罐捕获（累计/今日/最近一条）。每张卡有加载/成功/空/失败/无权限状态，点卡片按钮一步进入对应标签；「更多工具」保留声库实验室、Firebase 控制台、排行榜管理、蜜罐看板。
- 顶部「刷新总览」会并行重读四块数据（文章与公告来自 Firestore，留言与蜜罐来自站长后台 API）。

### 统一导航（7 项）
- 总览 / 文章 / 公告 / 留言 / 用户与玩家 / 排行榜 / 蜜罐，由 `owner/owner-nav.js?v=1` 渲染，**只在 MMOwner 确认真实站长（UID 匹配 + 邮箱已验证）时出现**，普通用户/游客/退出时不会渲染任何后台链接。
- `/owner/` 内 5 个标签无刷新切换并同步地址栏 `?tab=`；排行榜（`/games/admin.html`）与蜜罐（`/owner/honeypot.html`）整页跳转；旧 5 个管理页保留原 URL，套用 `owner/owner-admin.css?v=1` 统一皮肤并高亮对应导航项。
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
- 版本：`owner/owner.css?v=6`、`owner/owner.js?v=11`、新增 `owner/owner-admin.css?v=1`、`owner/owner-nav.js?v=1`；主站 `sw.js` `CACHE_NAME=maomao-v130` 已同步预缓存（2026-12-27 排行榜种子轮后当前为 `maomao-v131`）。
- 手机端验收（2026-12-27，Playwright Firefox 162，本地预览 + mock Firebase/Firestore/后台 API，**不是真实线上写入**）`owner-verify.cjs` **65/65 通过**：游客/普通用户/未验证站长的只读拦截与零后台请求；站长总览四卡数据；7 项导航与高亮；文章搜索/编辑/工具栏插入/未保存确认/保存修改/取消发布/删除；公告读取/未保存确认/重置/保存（写入 mock Firestore，links/updatedAt 正确、未写 level）；留言列表/长留言展开/删除确认与 `{id}` 请求；用户与玩家入口；刷新总览；退出清空敏感数据；390 亮色与 320 暗色无横向溢出、导航与按钮 ≥44px；API 403/500 与 Firestore 读取失败的「没有权限/读取失败」中文状态；旧 5 页统一导航/高亮/皮肤与游客门禁（390 与 1440）。
- **未验证**：真实站长登录后的线上写入（文章/公告/留言删除/旧页改分等）需要站长本人真机走一遍；本机无真实凭据，全部是前端 mock；390 验证中曾出现过一次测量瞬间的 32px 溢出（淡入过渡期间），复测稳定后无溢出，已如实记录。
