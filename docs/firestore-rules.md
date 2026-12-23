# Firestore 规则说明（本地建议，未发布线上）

- 规则文件：根目录 `firestore.rules`；测试用例：`docs/firestore-rules-cases.md`。
- 集合依据：`games/report.js` 公开写 `scores`（字段 `game/name/score/ts`，docId=`hex(game)_hex(name)`）；排行榜公开读 `scores` 与 `special/vips`；`contact_messages`、用户、TTS 词表/偏好由 `maomao-admin-api` 使用 Admin SDK 访问（绕过规则），客户端默认拒绝。
- 规则落地建议：`scores` 只允许公开 create/update（字段 hasOnly、游戏白名单、分数范围、昵称长度、时间戳），delete 仅站长；`special` 公开读、站长写；其余默认拒绝；站长邮箱使用 `OWNER_EMAIL_PLACEHOLDER`，发布前替换为 `request.auth.token.email` 对比（不要把真实邮箱写进仓库也可用 UID）。
- 重要限制：公开上报无法证明分数真实，规则只能降低污染；彻底防作弊需 App Check 或服务端权威计分。
- **未执行**：未安装/未运行 Firebase emulator，规则未发布到 Firebase 控制台；应用前需用 emulator 验证并确认现有前端查询（当前线上只直读 `scores`、`special/vips`）。
- 注意规则文件是我们按客户端代码写的建议稿，不是已生效的生产规则。


## 发布记录（2026-12-24）
- 已通过 Firebase Rules API 发布到项目 `maomao-3c9ef`：新 ruleset `projects/maomao-3c9ef/rulesets/d94ab892-aa72-425c-8070-23b2f7452539`，release `cloud.firestore` 已指向它并回读确认。
- 线上旧规则备份：`/storage/emulated/0/dsh/_diag/firestore_rules_backup_1798049155649.json`。
- 站长身份：已将占位替换为站长 Firebase UID（不写邮箱）。
- 回滚方式：使用备份文件里的旧 rulesetName 重新创建/更新 release，或在 Firebase 控制台 Rules 历史恢复。
- **未运行 emulator 规则单测**（本机无 firebase-tools/JDK）；发布后已做公开只读接口验证；公开写分数仍无法彻底防作弊，需 App Check/服务端计分。
