# 站长中心使用说明（2026-12-24 重做）

- 入口：电脑端顶部导航右侧「站长」；手机端点右上角菜单，抽屉里「站长入口」；也可直接打开 `/owner/`。
- 身份：未登录 → 只显示登录卡（Google / GitHub / 邮箱），没有退出按钮；非站长登录 → 只读提示，没有编辑表单；站长（对应 UID 且邮箱已验证）→ 工作台。
- 工作台分三个标签：
  1. **文章**：列表可按状态/类型筛选和搜索；「新建文章」进入编辑视图（一次只做一件事），可填标题/slug/类型/日期/标签/摘要/封面/正文;支持工具栏和实时预览；保存草稿、发布、取消发布、删除（有二次确认）；保存后 slug 锁定，离开未保存内容会提示。
  2. **公告**：文字（≤300 字）、链接、链接文字、显示范围、启用开关；保存前实时预览；「换新 ID」会生成新 ID 让关闭过的人重新看到；「重置为已保存的内容」放弃未保存改动。
  3. **其他工具**：用户管理、站长留言箱、声库实验室、玩家汇总、旧管理页、Firebase 控制台入口（均新窗口/`noopener`）。
- 前台读取：`/blog/` 会合并静态文章与 Firestore 已发布文章；在线文章地址 `/blog/post.html?slug=...`。公告由站点外壳优先读 Firestore `site_announcement/current`，失败时回退 `site-config.js` 的默认值。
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
