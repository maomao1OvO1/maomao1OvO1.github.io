# 站长中心使用说明（2026-12-24 重做）

- 入口：电脑端顶部导航右侧「站长」；手机端点右上角菜单，抽屉里「站长入口」；也可直接打开 `/owner/`。
- 身份：未登录 → 只显示登录卡（Google / GitHub / 邮箱），没有退出按钮；非站长登录 → 只读提示，没有编辑表单；站长（对应 UID 且邮箱已验证）→ 工作台。
- 工作台分三个标签：
  1. **文章**：列表可按状态/类型筛选和搜索；「新建文章」进入编辑视图（一次只做一件事），可填标题/slug/类型/发布时间/标签/摘要/封面/正文；**发布时间是日期+时间控件（`datetime-local`，北京时间、精确到分钟；旧只有日期的文章按当天 00:00 处理）**；支持工具栏和实时预览；草稿可「保存草稿」「发布」，**已发布文章用「保存修改」直接保存并保持发布**，另有「取消发布」「删除」（二次确认）；保存后 slug 锁定，离开未保存内容会提示。
  1.1 **自动打开/快捷操作**：`/owner/?post=<slug>` 会自动打开该文章；`&focus=date` 会把焦点定位到发布时间。博客列表和动态文章页（仅站长登录时）有「编辑 / 改时间 / 删除」快捷按钮；删除走 Firestore ID Token + 规则校验。静态 Markdown 文章不在站长中心管理（《博客开张》已迁移到 Firestore，旧地址保留重定向）。
  2. **公告**：文字（不限字数，仅受 Firestore 单文档大小限制）、任意多条链接（每行 URL + 可选链接文字，可增删）、显示范围、启用开关；保存前实时预览；「换新 ID」会生成新 ID 让关闭过公告条/确认过弹窗的人重新看到公告条与新弹窗；「重置为已保存的内容」放弃未保存改动。
  3. **其他工具**：用户管理、站长留言箱、声库实验室、玩家汇总、旧管理页、Firebase 控制台入口（均新窗口/`noopener`）。
- 前台读取：`/blog/` 会合并静态文章与 Firestore 已发布文章；在线文章地址 `/blog/post.html?slug=...`。列表/文章页统一显示发布时间（`YYYY-MM-DD HH:mm`，旧 date-only 保留只显示日期）和「阅读约 X 分钟」；列表可切换按时间新→旧/旧→新。公告由站点外壳优先读 Firestore `site_announcement/current`，失败时回退 `site-config.js` 的默认值。
- 真正权限由 `firestore.rules` 强制，前端隐藏入口只是体验；遇到权限错误会显示中文提示，不会直接显示英文异常。
- 修改代码时：`owner/index.html` 引用的 `owner.css?v=` / `owner.js?v=` 要同步 bump；共用外壳的 `site-shell.js` / `style.css` / `login.js` / `site-pages.css` 版本号也要按仓库惯例更新并更新 `sw.js` 预缓存。


## 站长登录欢迎动画（2026-12-24）
- 触发：只有站长（`uid === window.SITE_OWNER_UID` 且 `emailVerified === true`）在一次**主动登录动作**完成后才会显示一次金色「站长，欢迎回来」。
- 覆盖登录入口：首页登录门（Google/GitHub/邮箱）、`/owner/` 登录（Google/GitHub/邮箱）、`/tts-web/` 登录（Google/GitHub）；各入口在发起登录前调用 `OwnerWelcome.arm()`（位于 `js/owner-welcome.js`）。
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


## 公告弹窗（2026-12-25）

- 首次进入任意带 `site-shell.js` 的页面（`/owner/` 除外）且公告 `enabled !== false`、有 `text`、`pages` 匹配（`all` 全站 / `home` 仅首页）时，若 `localStorage["mm_ann_modal_ack_<id>"] !== "1"`，会弹出「站点公告」弹窗。
- 弹窗只有「确定」一个关闭按钮：点遮罩/正文空白、按 Esc、点击外部都不会关；没有倒计时。点击或键盘 Enter/Space 激活确定后写入 `mm_ann_modal_ack_<id> = "1"`，关闭并恢复 body 滚动与焦点；之后同 ID 不再弹，新 ID（站长中心「换新 ID」）会重新弹。
- 弹窗确认与公告条关闭完全分开：`mm_ann_closed_<id>` 只管顶部公告条；点公告条 × 不会写确认键，点弹窗确定也不会关闭公告条。
- 内容：标题「站点公告」，正文公告全文（保留换行、长 URL 自动换行、内部可滚动，标题/底部按钮固定）；有 `links` 时全部渲染，无则兼容旧 `link/linkText`；链接全部新窗口 + `rel=noopener`，点击链接不关闭弹窗。
- 可访问性：`role=dialog`、`aria-modal=true`、`aria-labelledby`；初始焦点在确定按钮；Tab 焦点限制在弹窗内；`prefers-reduced-motion` 下不使用放大/淡入动画；打开时记录并锁定 `body` 滚动，关闭恢复。
- 版本：`site-shell.js v17`、`site-system.css v19`、`main.js v19`、`SW v114`（2026-12-25）；`site-config.js` 旧回退仍兼容。
- 验证脚本/记录：`重构验证/ann-modal-test.js` / `ann-modal-test.out.json`。
