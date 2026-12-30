# Firestore 规则说明

> 本文件说明**当前**规则文件、集合权限与关键限制；2026-12-24 ~ 2026-12-26 的发布规则集、备份文件、逐轮回归与未改规则的说明已归档到 [`docs/归档-文档长文.md`](./归档-文档长文.md) 第七节（原文保留）。

- 规则文件：根目录 [`firestore.rules`](../firestore.rules)；测试用例：[`docs/firestore-rules-cases.md`](./firestore-rules-cases.md)。
- **最新发布（2026-12-25 01:46，Asia/Shanghai）**：公告多链接 + 取消字数限制 ruleset `projects/maomao-3c9ef/rulesets/8577dca0-ebe4-4661-a9e7-3f831ce5cc6c`，release `cloud.firestore` 已回读指向它；修改前备份 `/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798134298191.json`（旧 ruleset `77527926-d0e7-4026-bdbe-312dfbc58c7b`）。回滚：把 release 指回旧 ruleset，或在 Firebase 控制台 Rules 历史恢复。
- **之后的轮次（2026-12-26 公告分级 / 第二轮安全加固 / 第三轮留言蜜罐 / 第四轮 honeypot 事件 / 2026-12-27 站长后台重做 / 2026-12-28 访问日志）都没有发布任何 ruleset** —— 线上仍是上面那一份；本机没有可用的 Firebase Rules 发布凭据，现有规则已强制 UID + 邮箱验证与最小权限，不要为了隐藏按钮、公开 TTS 或访问日志看板放宽规则。2026-12-28 在仓库 `firestore.rules` 中追加了 `match /visit_logs/{docId} { allow read, write: if false; }`（显式拒绝，尚未发布）；即使不发布，根规则末尾默认拒绝也已阻止客户端访问 `visit_logs`。**同一天稍后新增井字棋（`tictactoe`）时，又在 `gameOk` 白名单加入 `"tictactoe"`（成绩走默认 `int 0..1000000` 分支）——这一改动同样尚未发布**；未发布期间线上规则仍会拒绝给 `tictactoe` 写成绩，前端页面/本地统计/本地排行榜读取不受影响，但不谎称井字棋能上榜。

## 当前规则要点

- **集合依据**：`games/report.js` 公开写 `scores`（字段 `game/name/score/ts`，docId=`hex(game)_hex(name)`）；排行榜公开读 `scores` 与 `special/vips`；`contact_messages`、用户、TTS 词表/偏好、`honeypot_events` 由 `maomao-admin-api` 用 Admin SDK 访问（绕过规则），客户端默认拒绝。
- **`isOwner()`**：`request.auth != null && request.auth.token.email_verified == true && request.auth.uid == "33IOWRVpxVVJ7G8j5YI3DWdUjUE2"`（UID + 邮箱已验证），与前端 `MMOwner.isOwner`、后端 `OWNER_UID` + `email_verified` 判定一致。
- **`scores`**：公开 create/update 受字段白名单、游戏白名单、分数范围、昵称长度、时间戳约束；delete 仅站长。**`special`**：公开读、仅站长写。**`blog_posts/{slug}`**：公开读仅 `published == true`（草稿仅站长可读），create/update/delete 仅站长并校验字段白名单 / 标题摘要正文长度 / type / tags / 日期 / slug / `createdAt`/`updatedAt`。
- **`site_announcement/current`**：公开读、仅站长写。`annOk` 字段白名单 `enabled/id/text/link/linkText/links/pages/updatedAt`；`links` 可选、只要求 list（元素级校验由 `owner/` 前端负责，Firestore Rules 不能遍历数组）；`text` / `linkText` 只要求 string（2026-12-25 起取消长度上限）；`link` 可选，空串或整串 URL 正则 `^(https?://|/)[^ ]*$`；`id` 1–80、`pages in ["all","home"]`、`updatedAt is timestamp`、`isOwner()`。**公告级别不改字段**：紧急公告用 `id` 前缀 `urgent-` 表达（旧数据无前缀一律普通），保存时**绝不写 `level`**。
- **`honeypot_events`**：只由 `maomao-admin-api` 用 Admin SDK 读写；根规则末尾兜底 `match /{document=**}/ { allow read, write: if false; }` 已拒绝它，**不要为了看板直读而放开**。
- **`visit_logs`（2026-12-28 新增）**：全站访问日志，只由后台 Admin SDK 写/读；客户端默认拒绝，仓库规则另有显式 `allow read, write: if false`（未发布）。公开采集走 `POST /api/visit-log`，查询/统计/删除/清空走后端 `/api/visit-log/*` 并由 `requireOwner` 独立鉴权；不要给客户端开放任何读写。**访问日志 v2（风险标记/按 IP 关联/告警）没有新增任何集合或规则改动**，风险与关联查询全部由后台接口用 Admin SDK 完成；`/api/visit-log/ip`、`/api/visit-log/alerts` 同样只允许站长。
- **`owner_passkeys` / `owner_passkey_challenges` / `owner_api_tokens` / `owner_api_audit`（2026-12-31 新增）**：站长通行密钥（公钥/计数器/设备名/挑战）与 API Token（仅 SHA-256 哈希、scopes、有效期、撤销/最近使用）及 Token 审计，只由后台 Admin SDK 读写。仓库规则已显式 `allow read, write: if false`（与默认兜底一致，**未放宽任何规则、未发布新 ruleset**）；线上现有末尾 `match /{document=**}` 已默认拒绝这四个集合。站长浏览器只能通过 `/api/owner/passkeys*` 与 `/api/owner/api-tokens*`（站长 ID Token）管理，客户端直接读库永远失败。
- **`blog_posts` 公开列表查询不要再加 `orderBy("date")`**（会要求复合索引，实测 400）；`blog/dynamic.js` 只带 `where published == true + limit`，客户端再按 date 排序；站长管理列表只有 `orderBy(updatedAt)` 无 where，无需复合索引。
- **重要限制**：公开上报无法证明分数真实，规则只能降低污染；彻底防作弊需 App Check 或服务端权威计分。
- **待发布：tictactoe（2026-12-28）**：仓库规则已改（`gameOk` 白名单 + 默认 0..1000000 范围），本机没有 Firebase CLI / 发布凭据，未发布、未做 emulator（至今仍未安装）。站长发布步骤：① 在 Firebase 控制台 Rules 历史或 Rules API 备份当前线上 ruleset（`projects/maomao-3c9ef/releases/cloud.firestore` → 对应 ruleset）；② 用控制台粘贴仓库 `firestore.rules` 发布，或在已登录有权限的电脑执行 `firebase deploy --only firestore:rules`（`firebase.json` 缺失时以控制台为准）；③ 回读 `projects/maomao-3c9ef/releases/cloud.firestore` 确认指向新 ruleset，且 `gameOk` 含 `"tictactoe"`；④ 发布后按 [`firestore-rules-cases.md`](./firestore-rules-cases.md) 的 #36–#39 做未登录/普通用户合法上报与非法范围验证。未发布前不要用任何测试账号往线上写分数，也不要把公开 FS_KEY 当管理凭据。
- **未安装 / 未运行 Firebase emulator**：线上规则通过 Firebase Rules API 发布并做真实读写回归；规则单测用例见 [`firestore-rules-cases.md`](./firestore-rules-cases.md)（尚未在 emulator 中运行）。

## 维护约定

- 改 `firestore.rules` 前：先在测试环境 / 控制台确认，发布前备份当前 ruleset，发布后回读 release 并做未登录 / 普通用户 / 站长三类验证；不要放宽白名单与 `isOwner()`。
- 不要为了界面体验新增字段绕过：优先用规则本就允许的字段（例如公告级别编码进 `id` 前缀），而不是放宽 `annOk`。
- 前端只做显示层：`games/report.js` 的「游客 / 未登录不提交成绩」是前端行为，缓存可被篡改，**不是权限边界**；直接调用 REST 仍可能写入合法范围的数据。
- 规则测试用例与发布/备份记录：历史轮次原文见 [`docs/归档-文档长文.md`](./归档-文档长文.md) 第七节。
