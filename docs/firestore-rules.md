# Firestore 规则说明

> 本文件说明**当前**规则文件、集合权限与关键限制；2026-12-24 ~ 2026-12-26 的发布规则集、备份文件、逐轮回归与未改规则的说明已归档到 [`docs/归档-文档长文.md`](./归档-文档长文.md) 第七节（原文保留）。

- 规则文件：根目录 [`firestore.rules`](../firestore.rules)；规则单测脚本：[`scripts/test-firestore-rules.cjs`](../scripts/test-firestore-rules.cjs)；Emulator 配置：[`firebase.json`](../firebase.json)；测试用例说明：[`docs/firestore-rules-cases.md`](./firestore-rules-cases.md)。
- **最近一次线上发布记录（2026-12-25 01:46，Asia/Shanghai）**：公告多链接 + 取消字数限制 ruleset `projects/maomao-3c9ef/rulesets/8577dca0-ebe4-4661-a9e7-3f831ce5cc6c`，release `cloud.firestore` 指向它；修改前备份 `/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798134298191.json`（旧 ruleset `77527926-d0e7-4026-bdbe-312dfbc58c7b`）。回滚时把 release 指回旧 ruleset。
- **自 2026-12-25 之后没有再次发布任何 ruleset**。本机没有 Firebase 项目发布凭据；仓库规则与线上发布版存在以下差异，**均待站长或有 Firebase 权限的人发布**：
  1. `isOwner()` 在保留 `email_verified == true` 通道的同时增加 `ownerPasskey == true` 通道（2026-12-31）；
  2. `gameOk()` 白名单增加 `tictactoe`（2026-12-28），使 `games/tictactoe.html` 的本地胜场可以写 `scores`；
  3. `visit_logs` 与 `owner_passkeys` / `owner_passkey_challenges` / `owner_api_tokens` / `owner_api_audit` 的显式 `allow read, write: if false`（与现有默认兜底等效，不改变线上实际权限）。
- **发布前影响提示**：按旧线上规则（`gameOk` 不含 `tictactoe`），tictactoe 人机玩家胜利后的本地分数上报会被 Firestore 拒绝；本次没有向真实 `scores` 写测试成绩，不能把“发布后应可用”写成“已验证可用”。发布后用真实游戏走一局并核对榜单，或用 Emulator 单测验证规则本身。

## 当前规则要点

- **集合依据**：`games/report.js` 公开写 `scores`（字段 `game/name/score/ts`，docId=`hex(game)_hex(name)`）；排行榜公开读 `scores` 与 `special/vips`；`contact_messages`、用户、TTS 词表/偏好、`honeypot_events`、`visit_logs`、`owner_passkeys`、`owner_passkey_challenges`、`owner_api_tokens`、`owner_api_audit` 由 `maomao-admin-api` 用 Admin SDK 访问（绕过规则），客户端默认拒绝。
- **`isOwner()`（仓库版本，尚未发布）**：已登录且 `request.auth.uid` 等于站长 UID，并满足 `request.auth.token.email_verified == true || request.auth.token.ownerPasskey == true`。两条通道都强制 UID；普通用户、未验证邮箱、其它 UID 即使带同名声明都不算站长。
  - `email_verified` 通道：普通邮箱/密码、Google/GitHub 登录，与旧线上规则兼容；若后端配置 `OWNER_EMAIL`，后端 `isOwnerClaims` 还会核对邮箱，Firestore 规则只按 UID + 已验证邮箱判断。
  - `ownerPasskey` 通道：仅由后端 Passkey 登录验证通过后，通过 `createCustomToken` 与 `setCustomUserClaims(ownerPasskey:true,email_verified:true)` 写入；Firestore 只信任 Firebase 验签后的 token，前端脚本无法伪造。发布前线上仍只认 `email_verified`；Passkey Custom Token 也显式带 `email_verified:true` 以兼容旧线上规则和前端 `MMOwner.isOwner`。
  - 修改 `isOwner()` 必须同时核对后端 [`index.js`](https://github.com/maomao1OvO1/maomao-admin-api) 的 `isOwnerClaims`、前端 `site-config.js` 的 `MMOwner.isOwner` 与本文件；不要把真实邮箱写进仓库。
- **`scores`**：公开 create/update 受字段白名单、游戏白名单、分数范围、昵称长度、时间戳约束；`tictactoe` 新加入白名单；delete 仅站长（ownerPasskey 或 email_verified 均可）。**`special`**：公开读、仅站长写。**`blog_posts/{slug}`**：公开读仅 `published == true`（草稿仅站长可读），create/update/delete 仅站长并校验字段白名单 / 标题摘要正文长度 / type / tags / 日期 / slug / `createdAt`/`updatedAt`。
- **`site_announcement/current`**：公开读、仅站长写。`annOk` 字段白名单 `enabled/id/text/link/linkText/links/pages/updatedAt`；`links` 可选、只要求 list（元素级校验由 `owner/` 前端负责，Firestore Rules 不能遍历数组）；`text` / `linkText` 只要求 string（2026-12-25 起取消长度上限）；`link` 可选，空串或整串 URL 正则 `^(https?://|/)[^ ]*$`；`id` 1–80、`pages in ["all","home"]`、`updatedAt` 为 timestamp。
- **`honeypot_events`**：只由 `maomao-admin-api` 用 Admin SDK 读写；根规则末尾兜底 `match /{document=**}/ { allow read, write: if false; }` 已拒绝它，**不要为了看板直读而放开**。
- **`visit_logs`（2026-12-28 新增）**：全站访问日志，只由后台 Admin SDK 写/读；客户端默认拒绝，仓库规则另有显式 `allow read, write: if false`（未发布）。公开采集走 `POST /api/visit-log`，查询/统计/删除/清空走后端 `/api/visit-log/*` 并由 `requireOwner` / `requireOwnerOrToken` 独立鉴权；不要给客户端开放任何读写。**访问日志 v2（风险标记/按 IP 关联/告警）没有新增任何集合或规则改动**，风险与关联查询全部由后台接口用 Admin SDK 完成；`/api/visit-log/ip`、`/api/visit-log/alerts` 等仅站长或对应 scope Token 可调用。
- **`owner_passkeys` / `owner_passkey_challenges` / `owner_api_tokens` / `owner_api_audit`（2026-12-31 新增）**：站长通行密钥（公钥/计数器/设备名/挑战）与 API Token（仅 SHA-256 哈希、scopes、有效期、撤销/最近使用）及 Token 审计，只由后台 Admin SDK 读写。仓库规则已显式 `allow read, write: if false`（与默认兜底一致，**未放宽任何规则、未发布新 ruleset**）；线上现有末尾 `match /{document=**}` 已默认拒绝这四个集合。站长浏览器和 API Token 都不能直接读写这些集合，管理只走站长浏览器 ID Token + 后端接口。
- **`blog_posts` 公开列表查询不要再加 `orderBy("date")`**（会要求复合索引，实测 400）；`blog/dynamic.js` 只带 `where published == true + limit`，客户端再按 date 排序；站长管理列表只有 `orderBy(updatedAt)` 无 where，无需复合索引。
- **重要限制**：公开上报无法证明分数真实，规则只能降低污染；彻底防作弊需 App Check 或服务端权威计分。
- **待发布：tictactoe + ownerPasskey（2026-12-28 / 2026-12-31）**：本机已安装 Firebase CLI 与 Firestore Emulator（Linux 环境，Firebase CLI 16.0.1 要求 Java 25；此前无 CLI/Java 25 的状态已改变），但**仍没有发布凭据**，未执行 `firebase deploy`，未回读线上 release。站长发布步骤：① 在 Firebase 控制台 Rules 历史或 Rules API 备份当前线上 ruleset（`projects/maomao-3c9ef/releases/cloud.firestore` → 对应 ruleset）；② 用控制台粘贴仓库 `firestore.rules` 发布，或在已登录有权限的电脑执行 `firebase deploy --only firestore:rules`；③ 回读 release 指向新 ruleset；④ 按“未登录 / 普通用户 / 站长 email_verified / 站长 ownerPasskey”四类身份回归；⑤ 用真实游戏核对 tictactoe 本地榜。详细三种身份用例见 [`firestore-rules-cases.md`](./firestore-rules-cases.md)。

## Emulator 规则单测（2026-12-31 已安装并实跑）

环境：Linux Debian（Firebase CLI `16.0.1`，OpenJDK `25.0.5.1`），`firebase.json` 指定规则与 `127.0.0.1:8089`、`demo-maomao` 模拟项目。命令：

```bash
firebase emulators:exec --only firestore --project demo-maomao --config firebase.json \
  "node scripts/test-firestore-rules.cjs"
```

- 脚本只用 Emulator 接受的无签名 JWT（`alg:none`）模拟 `email_verified`、`ownerPasskey` 与普通用户；硬性守卫只允许 `127.0.0.1:8089` + `demo-` 项目，**绝不会连接真实 Firestore**，不输出 Token/邮箱。
- 2026-12-31 结果：**34 PASS / 0 FAIL**。覆盖：email_verified 与 ownerPasskey 双通道写公告；普通用户/其它 UID 伪造 ownerPasskey/无通道/未登录拒绝；公告非法字段；special 读写；tictactoe 与 chess 合法成绩；未知游戏/超上限/额外字段；成绩删除仅站长；visit_logs 与 owner_* 客户端读写全部拒绝；博客草稿/发布/非法字段。日志：`/storage/emulated/0/dsh/tmp/rules-emulator-20261231.log`（本轮执行记录）。
- Emulator 通过不代表线上已发布；发布后仍需用真实线上身份做同类回归，且**不要向真实 `scores`/联机榜写测试成绩**。

## 维护约定

- 改 `firestore.rules` 前：先在测试环境 / Emulator 回归，发布前备份当前 ruleset，发布后回读 release 并做未登录 / 普通用户 / 站长三类身份验证；不要放宽白名单与 `isOwner()`。
- 不要为了界面体验新增字段绕过：优先用规则本就允许的字段（例如公告级别编码进 `id` 前缀），而不是放宽 `annOk`。
- 前端只做显示层：`games/report.js` 的「游客 / 未登录不提交成绩」是前端行为，缓存可被篡改，**不是权限边界**；直接调用 REST 仍可能写入合法范围的数据。
- 规则测试用例与发布/备份记录：当前用例见 [`firestore-rules-cases.md`](./firestore-rules-cases.md)；历史轮次原文见 [`docs/归档-文档长文.md`](./归档-文档长文.md) 第七节。
