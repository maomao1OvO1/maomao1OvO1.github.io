# Firestore 规则说明

- 规则文件：根目录 `firestore.rules`；测试用例：`docs/firestore-rules-cases.md`。
- **最新发布（2026-12-24 23:41，Asia/Shanghai）：** 公告链接正则修复版本 ruleset `projects/maomao-3c9ef/rulesets/77527926-d0e7-4026-bdbe-312dfbc58c7b`，release `cloud.firestore` 已回读指向它；修改前规则备份 `/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798126785665.json`；回滚时将 release 指回旧 ruleset `projects/maomao-3c9ef/rulesets/422c578c-9bd8-4068-9d49-4adaa9902eea`（或备份中的 rulesetName）。
- 集合依据：`games/report.js` 公开写 `scores`（字段 `game/name/score/ts`，docId=`hex(game)_hex(name)`）；排行榜公开读 `scores` 与 `special/vips`；`contact_messages`、用户、TTS 词表/偏好由 `maomao-admin-api` 使用 Admin SDK 访问（绕过规则），客户端默认拒绝。
- 规则落地建议：`scores` 只允许公开 create/update（字段 hasOnly、游戏白名单、分数范围、昵称长度、时间戳），delete 仅站长；`special` 公开读、站长写；其余默认拒绝；站长邮箱使用 `OWNER_EMAIL_PLACEHOLDER`，发布前替换为 `request.auth.token.email` 对比（不要把真实邮箱写进仓库也可用 UID）。
- 重要限制：公开上报无法证明分数真实，规则只能降低污染；彻底防作弊需 App Check 或服务端权威计分。
- **历史说明**：仍未安装/运行 Firebase emulator；线上规则已通过 Rules API 发布并做真实读写回归（见下方最新记录）。
- 规则文件是生产规则来源；最近一次公告链接正则修复已发布并回读验证。


## 发布记录（2026-12-24）
- 已通过 Firebase Rules API 发布到项目 `maomao-3c9ef`：新 ruleset `projects/maomao-3c9ef/rulesets/d94ab892-aa72-425c-8070-23b2f7452539`，release `cloud.firestore` 已指向它并回读确认。
- 线上旧规则备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798049155649.json`。
- 站长身份：已将占位替换为站长 Firebase UID（不写邮箱）。
- 回滚方式：使用备份文件里的旧 rulesetName 重新创建/更新 release，或在 Firebase 控制台 Rules 历史恢复。
- **未运行 emulator 规则单测**（本机无 firebase-tools/JDK）；发布后已做公开只读接口验证；公开写分数仍无法彻底防作弊，需 App Check/服务端计分。


## 博客/公告规则（2026-12-24）
- 已追加并发布 `blog_posts/{slug}`：公开读仅 `published == true`（草稿仅站长可读）；create/update/delete 仅站长；更新会校验字段白名单、标题/摘要/正文长度、type、tags 数量、日期、published 布尔、slug 格式、createdAt/updatedAt timestamp。
- 已发布 `site_announcement/current`：公开读、仅站长写；校验 enabled/id/text/link/linkText/pages/updatedAt。
- 最新备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798051882827.json`；最新 ruleset：`projects/maomao-3c9ef/rulesets/422c578c-9bd8-4068-9d49-4adaa9902eea`（release 回读确认）。
- 线上只读验证：公开 `runQuery`（where published == true）200、未登录 `site_announcement/current` 404（可读但尚未创建）、未登录创建/删除 blog_posts 返回 403；**未跑 emulator 单测，未用站长真实 token 做线上写入回归**；站长在线保存/取消发布/删除需登录后实测。
- 注意：`blog_posts` 公开列表查询不要再加 `orderBy("date")`，否则 Firestore 需要复合索引（实测 400 提示需 index）；当前前端 `blog/dynamic.js` 只带 `where published == true + limit`，客户端再按 date 排序。站长管理列表只有 orderBy(updatedAt) 无 where，无需复合索引。


## 2026-12-24 站长中心 UX 重做（本轮未改规则）
- 本轮只重做了 `/owner/` 前端与首页账号/hero，**没有修改 Firestore 规则**；仍沿用 `isOwner()`（站长 UID + emailVerified）以及已发布的 `blog_posts` / `site_announcement` 规则。
- 线上验证：站长在 `/owner/` 用自定义登录令牌完成新建→保存草稿→发布→编辑/取消发布→删除（临时测试文章已删除）；草稿未登录读取 403、发布后公开读取 200；公告读取/重置/原样保存成功（未修改线上公告内容）。
- 未验证：普通登录用户（非站长）真实账号的只读界面（Firebase Auth 只有站长账号，匿名登录被关闭）；emulator 规则单测仍未跑。


## 2026-12-24 公告链接正则修复（已发布）

- 根因：Firestore `String.matches()` 是全串匹配（RE2），旧规则 `^(https?://|/)` 只能匹配恰好为 `http://`、`https://` 或 `/` 的字符串；任何完整 URL/路径被拒绝，而客户端 JS 正则只做前缀判断，导致纯文字可保存、带链接保存报 `permission-denied`。
- 本地规则已改为 `d.link.matches("^(https?://|/)[^ ]*$")`（空链接分支、长度 500、`linkText` 40、字段白名单、`updatedAt` timestamp、`isOwner()` 均未放宽），并加注释说明 matches 是全串匹配。
- 新 ruleset：`projects/maomao-3c9ef/rulesets/77527926-d0e7-4026-bdbe-312dfbc58c7b`；release `cloud.firestore` 回读已指向；线上内容回读确认新/旧正则替换；发布前备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798126785665.json`；发布日志：`/storage/emulated/0/dsh/_diag/firestore_rules_deploy_20261224.log`。
- 真实站长回归（2026-12-24 23:43–23:45）：纯文字保存成功；`https://www.dizzylab.net` + `dizzylab` 保存成功；`/blog/` + `博客` 保存成功；无 `linkText` 保存成功；客户端拒绝 `javascript:alert(1)`；绕过客户端直写非法链接被规则拒绝 `permission-denied`；非站长（临时账号，已删除）直写被拒绝 `permission-denied`；测试后已将公告字段精确恢复为测试前备份（`/storage/emulated/0/maomao-private/announcement-backup-20261224-2340.json`，link/linkText 均无，updatedAt 原值恢复，公开接口字段完全一致）。
- `/owner/owner.js` 已同步：`friendlyError` 区分未登录/非站长/站长规则校验失败；保存 catch 输出 `console.warn` code 并保留表单；`annLinkOk` 与规则方向一致（整串、拒绝空格、https:// 后须有内容）；owner.js v6、site-shell v15、main.js v16、SW v111；公告外链与站内路径均新窗口打开并带 rel=noopener。
- 未运行 emulator 单测；线上真实读写回归覆盖了上述结果。`firestore-rules-cases.md` 已补公告案例。
