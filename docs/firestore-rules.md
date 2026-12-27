# Firestore 规则说明

- 规则文件：根目录 `firestore.rules`；测试用例：`docs/firestore-rules-cases.md`。
- **最新发布（2026-12-25 01:46，Asia/Shanghai）：** 公告多链接 + 取消字数限制 ruleset `projects/maomao-3c9ef/rulesets/8577dca0-ebe4-4661-a9e7-3f831ce5cc6c`，release `cloud.firestore` 已回读指向它；修改前备份 `/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798134298191.json`（旧 ruleset `77527926-d0e7-4026-bdbe-312dfbc58c7b`）；回滚时把 release 指回旧 ruleset 或 2026-12-24 的 `422c578c-9bd8-4068-9d49-4adaa9902eea`（按备份文件）。
- 集合依据：`games/report.js` 公开写 `scores`（字段 `game/name/score/ts`，docId=`hex(game)_hex(name)`）；排行榜公开读 `scores` 与 `special/vips`；`contact_messages`、用户、TTS 词表/偏好由 `maomao-admin-api` 使用 Admin SDK 访问（绕过规则），客户端默认拒绝。
- 规则落地建议：`scores` 只允许公开 create/update（字段 hasOnly、游戏白名单、分数范围、昵称长度、时间戳），delete 仅站长；`special` 公开读、站长写；其余默认拒绝；站长邮箱使用 `OWNER_EMAIL_PLACEHOLDER`，发布前替换为 `request.auth.token.email` 对比（不要把真实邮箱写进仓库也可用 UID）。
- 重要限制：公开上报无法证明分数真实，规则只能降低污染；彻底防作弊需 App Check 或服务端权威计分。
- **历史说明**：仍未安装/运行 Firebase emulator；线上规则已通过 Rules API 发布并做真实读写回归（见下方最新记录）。
- 规则文件是生产规则来源；最近一次公告多链接/去限制版本已发布并回读验证。


## 发布记录（2026-12-24）
- 已通过 Firebase Rules API 发布到项目 `maomao-3c9ef`：新 ruleset `projects/maomao-3c9ef/rulesets/d94ab892-aa72-425c-8070-23b2f7452539`，release `cloud.firestore` 已指向它并回读确认。
- 线上旧规则备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798049155649.json`。
- 站长身份：已将占位替换为站长 Firebase UID（不写邮箱）。
- 回滚方式：使用备份文件里的旧 rulesetName 重新创建/更新 release，或在 Firebase 控制台 Rules 历史恢复。
- **未运行 emulator 规则单测**（本机无 firebase-tools/JDK）；发布后已做公开只读接口验证；公开写分数仍无法彻底防作弊，需 App Check/服务端计分。


## 博客/公告规则（2026-12-24）
- 已追加并发布 `blog_posts/{slug}`：公开读仅 `published == true`（草稿仅站长可读）；create/update/delete 仅站长；更新会校验字段白名单、标题/摘要/正文长度、type、tags 数量、日期、published 布尔、slug 格式、createdAt/updatedAt timestamp。
- 已发布 `site_announcement/current`：公开读、仅站长写；校验 enabled/id/text/link/linkText/pages/updatedAt。
- 当时（2026-12-24 博客规则上线时）备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798051882827.json`；当时 ruleset：`projects/maomao-3c9ef/rulesets/422c578c-9bd8-4068-9d49-4adaa9902eea`（release 回读确认；后续公告版本见顶部最新记录）。
- 线上只读验证：公开 `runQuery`（where published == true）200、未登录 `site_announcement/current` 404（可读但尚未创建）、未登录创建/删除 blog_posts 返回 403；**未跑 emulator 单测，未用站长真实 token 做线上写入回归**；站长在线保存/取消发布/删除需登录后实测。
- 注意：`blog_posts` 公开列表查询不要再加 `orderBy("date")`，否则 Firestore 需要复合索引（实测 400 提示需 index）；当前前端 `blog/dynamic.js` 只带 `where published == true + limit`，客户端再按 date 排序。站长管理列表只有 orderBy(updatedAt) 无 where，无需复合索引。


## 2026-12-24 站长中心 UX 重做（本轮未改规则）
- 本轮只重做了 `/owner/` 前端与首页账号/hero，**没有修改 Firestore 规则**；仍沿用 `isOwner()`（站长 UID + emailVerified）以及已发布的 `blog_posts` / `site_announcement` 规则。
- 线上验证：站长在 `/owner/` 用自定义登录令牌完成新建→保存草稿→发布→编辑/取消发布→删除（临时测试文章已删除）；草稿未登录读取 403、发布后公开读取 200；公告读取/重置/原样保存成功（未修改线上公告内容）。
- 未验证：普通登录用户（非站长）真实账号的只读界面（Firebase Auth 只有站长账号，匿名登录被关闭）；emulator 规则单测仍未跑。


## 2026-12-24 公告链接正则修复（已发布）

- 根因：Firestore `String.matches()` 是全串匹配（RE2），旧规则 `^(https?://|/)` 只能匹配恰好为 `http://`、`https://` 或 `/` 的字符串；任何完整 URL/路径被拒绝，而客户端 JS 正则只做前缀判断，导致纯文字可保存、带链接保存报 `permission-denied`。
- 本地规则已改为 `d.link.matches("^(https?://|/)[^ ]*$")`（空链接分支、长度 500、`linkText` 40、字段白名单、`updatedAt` timestamp、`isOwner()` 均未放宽），并加注释说明 matches 是全串匹配。
  - 注：这里记录的是 2026-12-24 当天的版本；2026-12-25 已按新需求取消公告 text/link/linkText 长度上限并新增 links（见下节）。
- 新 ruleset：`projects/maomao-3c9ef/rulesets/77527926-d0e7-4026-bdbe-312dfbc58c7b`；release `cloud.firestore` 回读已指向；线上内容回读确认新/旧正则替换；发布前备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798126785665.json`；发布日志：`/storage/emulated/0/dsh/_diag/firestore_rules_deploy_20261224.log`。
- 真实站长回归（2026-12-24 23:43–23:45）：纯文字保存成功；`https://www.dizzylab.net` + `dizzylab` 保存成功；`/blog/` + `博客` 保存成功；无 `linkText` 保存成功；客户端拒绝 `javascript:alert(1)`；绕过客户端直写非法链接被规则拒绝 `permission-denied`；非站长（临时账号，已删除）直写被拒绝 `permission-denied`；测试后已将公告字段精确恢复为测试前备份（`/storage/emulated/0/maomao-private/announcement-backup-20261224-2340.json`，link/linkText 均无，updatedAt 原值恢复，公开接口字段完全一致）。
- `/owner/owner.js` 已同步：`friendlyError` 区分未登录/非站长/站长规则校验失败；保存 catch 输出 `console.warn` code 并保留表单；`annLinkOk` 与规则方向一致（整串、拒绝空格、https:// 后须有内容）；owner.js v6、site-shell v15、main.js v16、SW v111；公告外链与站内路径均新窗口打开并带 rel=noopener。
- 未运行 emulator 单测；线上真实读写回归覆盖了上述结果。`firestore-rules-cases.md` 已补公告案例。


## 2026-12-25 公告多链接 + 取消字数限制（已发布）

- `annOk` 字段白名单：`enabled/id/text/link/linkText/links/pages/updatedAt`。`links` 可选，存在时只要求 `links is list`（空数组允许，不设数量/长度上限；Firestore Rules 不能遍历数组，元素级 `{url,text}` 校验由站长前端负责）。`text` 只要求 string；`link/linkText` 继续可选，用于旧数据/旧客户端兼容；`linkText` 只要求 string；`link` 仍要求 string、空串或整串 URL 正则 `^(https?://|/)[^ ]*$`。`id` 1–80、`pages in ["all","home"]`、`updatedAt is timestamp`、`isOwner()` 全部保留。
- 新 ruleset：`projects/maomao-3c9ef/rulesets/8577dca0-ebe4-4661-a9e7-3f831ce5cc6c`；旧 ruleset：`77527926-d0e7-4026-bdbe-312dfbc58c7b`；发布前备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798134298191.json`；发布日志：`/storage/emulated/0/dsh/_diag/firestore_rules_deploy_20261225.log`；release 回读确认 `links` 字段、去限制、旧 URL 正则。
- 真实站长回归（2026-12-25，本地 `/owner/` + 生产 Firestore/新规则）：旧单链接公告加载为一行；396 字文字、>500 字符合法 URL、>40 字链接文字保存成功；4 条 links 保存且 `link/linkText` 镜像首条；空行忽略；无效 URL 中文报错且不写库；删除/添加行保留其他输入并正确聚焦；刷新后 3 条 links 仍在；非站长写 `permission-denied`；未登录 PATCH 403；测试后原公告字段逐字段恢复（见备份 `/storage/emulated/0/maomao-private/announcement-backup-20261225-014500.json`）。
- 前台（本地 mock 长公告 + 4 链接）：`links` 4 条按顺序渲染、全部 `target=_blank rel=noopener`、无 label 显示“查看详情”、克隆链接 `tabIndex=-1`/`aria-hidden`；长文滚动时长约 132s（不再 28s 上限）；暂停/继续、焦点不暂停、外链返回继续滚动、`prefers-reduced-motion`、旧 link/linkText、静态 fallback、短公告均有回归记录。详情见 `重构验证/ann-multilink-test.out.json`、`ann-multilink-front-test.out.json`。
- 未用 emulator；`links` 元素级校验属于前端职责（规则无法遍历 list），旧 `link` 的 URL 正则仍在线上规则中。


## 2026-12-26 公告分级：未修改规则

- **现行线上规则未动**：`annOk` 仍严格要求字段白名单 `keys().hasOnly(["enabled","id","text","link","linkText","links","pages","updatedAt"])`，`isOwner()`、未登录/普通用户权限、`id` 1–80、`pages in ["all","home"]`、`link` URL 正则等全部保持原样。本轮没有发布或回读任何 ruleset，也没有写入线上公告数据。
- **为什么不用 `level` 字段**：本机没有可用的 Firebase/gcloud 发布凭据（无 CLI、无 configstore/gcloud 凭据或服务账号文件），而增加 `level` 字段必须改并发布规则，否则新规则下发前的写入会被 `annOk` 白名单拒绝、旧规则也不允许 level；不应为了界面体验放宽或绕过规则。因此级别只编码在规则本就允许的 `id` 字符串里：**id 以 `urgent-` 开头 = 紧急公告**，其余（含所有旧数据）一律普通公告。站长中心保存前把所选级别规范化为 `urgent-` 前缀，写入对象只含上述白名单字段，**绝不写 `level`**；`urgent-` 前缀计入 `id` 的 1–80 字符限制，由站长中心前端校验、线上规则照常强制。
- **只读兼容**：前台（`site-shell.js`）与站长中心（`owner/owner.js`）判断紧急时兼容读取已有的 `level === "urgent"`（例如站长日后在 Firebase 控制台手动添加），但读取 Firestore REST 时只映射现有字段并可选读 `level.stringValue`，不写回、不依赖它。
- **测试方式与边界**：公告分级、冷却、独立记忆、站长中心编辑保存均用本地真实 Chrome + 本地 mock Firestore REST / mock Firebase SDK 验证，不接触生产凭据；未对线上规则/公告做真实写入测试，因此不存在需要恢复的线上测试字段。真实站长登录保存回归建议本人在已发布规则下用原字段验证（`id` 带 `urgent-` 前缀仍在原规则范围内，无需改规则）。


## 2026-12-26（第二轮）安全加固：规则未修改

- 本轮审查确认现行线上 `isOwner()` 已是 `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == "33IOWRVpxVVJ7G8j5YI3DWdUjUE2"`（UID + 邮箱已验证），与前端统一的 `MMOwner.isOwner`、后端 `OWNER_UID` + `email_verified` 判定完全一致；`scores` 公开创建/更新受 `goodScore` 限制、删除仅 `isOwner()`；`special` 公开读、写仅 `isOwner()`；`blog_posts` 草稿仅站长可读、写/删仅 `isOwner()`；`site_announcement/current` 公开读、写仅 `isOwner() && annOk()`；其余默认拒绝。
- 本轮**没有修改、发布或回读任何 ruleset**，也没有写入生产 Firestore 数据；因此不需要备份/恢复线上规则或数据。原因仍是没有可用的 Firebase Rules 发布凭据，且现有规则已经强制 UID + 邮箱验证与最小权限，无需为了隐藏按钮或公开 TTS 放宽任何规则。
- 公开 TTS（`/tts-web/`）是浏览器本地合成，不读写 Firestore，模型只来自公开静态仓库；TTS 云同步遗留接口继续通过后台 Admin SDK 访问仅站长可用的 `/api/tts*`、`/api/prefs`，未将任何 Firestore 集合向普通用户开放。


## 2026-12-26（第三轮）留言箱蜜罐：规则未修改

- 留言箱仍由 `maomao-admin-api` 用 Firebase Admin SDK 写入 `contact_messages`（绕过客户端规则）；`contact.js` 只调用后台 API，不直连 Firestore。本轮新增的 `company_url` 只是 `/api/feedback/send` 的请求诱饵字段，不写进 Firestore，也不改变任何集合/字段权限。
- 本轮**没有修改、发布或回读任何 ruleset**，没有放宽或收紧 Firestore 规则，也没有在本地/线上写入生产 Firestore 测试留言。本地真实浏览器端到端验收全部使用仓库外假 firebase-admin 与内存假 Firestore，测试留言在假库内真实新增并由站长 UI 删除；生产数据始终未触碰。
- 现行 `isOwner()`（站长 UID + 邮箱已验证）、公开读/仅站长写、草稿隔离、默认拒绝规则等全部保持上一轮现状。没有可用的 Firebase Rules 发布凭据；蜜罐属于后端业务降噪，不需要也不应该靠修改规则来实现。


## 2026-12-26（第四轮）蜜罐事件集合：规则未修改

- 新增集合 `honeypot_events` 只由 `maomao-admin-api` 使用 Firebase Admin SDK 读写（Admin SDK 绕过客户端规则）。根规则末尾 `match /{document=**}/ { allow read, write: if false; }` 已兜底拒绝它，不需要新增规则，更不能为了看板直读而放开。
- 本轮**没有修改、发布或回读任何 ruleset**，也没有读写生产 Firestore；本地真实浏览器端到端测试使用仓库外假 firebase-admin 与内存假 Firestore，测试生成的 honeypot_events 仅存在夹具内存并在测试末尾清空。
- 每条蜜罐事件只有 `ts/type/source/path`，来源为完整 IP（按站长要求不再掩码/哈希）与浏览器/系统大类，绝无账号密码原文；自动清理/200条上限由后端 Admin SDK 执行。原有 isOwner、contact_messages 客户端拒绝、留言/公告/游戏/博客规则全部保持现状。


---

## 2026-12-27 下午 · 本轮未改规则

- 站长后台重做、统一成绩提示、排行榜修复均**没有修改 `firestore.rules`**，也没有写任何线上测试数据/假分数；`scores` 集合仍按 `goodScore` 允许公开写入（含未登录请求）。
- 新加的“游客/未登录不提交成绩”是 `games/report.js` 的**前端行为层**：优先用 Firebase Auth 真实用户（`isAnonymous` 视为游客），离线时回退 `localStorage.guestMode/authUser`；缓存可被篡改，**不是权限边界**，直接调用 REST 仍可能写入合法范围的数据，真正的防滥用仍要靠后续服务端方案（规则/App Check/服务端权威计分）。
- 排行榜页只做只读 GET（分页最多 60 页/约 18000 条，超限给出“可能不完整”提示并补拉当前昵称的 8 个成绩文档），不写任何数据。


---

## 2026-12-27 傍晚 · 排行榜展示种子不经过 Firestore

- 站长授权的排行榜展示种子保存在仓库静态文件 `games/leaderboard-seed.js`，由 `games/ranking.html` 在浏览器内合并展示；**不向 `scores` 写入任何种子数据**，规则、字段白名单、`special/vips`、后台 API 均未改。
- 种子不是真实玩家成绩；同 `game + name` 已有真实成绩时真实数据优先；`games/admin.html` 只显示云端真实成绩。详见 [`leaderboard-seed.md`](./leaderboard-seed.md)。
