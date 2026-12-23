# Firestore 规则说明（本地建议，未发布线上）

- 规则文件：根目录 `firestore.rules`；测试用例：`docs/firestore-rules-cases.md`。
- 集合依据：`games/report.js` 公开写 `scores`（字段 `game/name/score/ts`，docId=`hex(game)_hex(name)`）；排行榜公开读 `scores` 与 `special/vips`；`contact_messages`、用户、TTS 词表/偏好由 `maomao-admin-api` 使用 Admin SDK 访问（绕过规则），客户端默认拒绝。
- 规则落地建议：`scores` 只允许公开 create/update（字段 hasOnly、游戏白名单、分数范围、昵称长度、时间戳），delete 仅站长；`special` 公开读、站长写；其余默认拒绝；站长邮箱使用 `OWNER_EMAIL_PLACEHOLDER`，发布前替换为 `request.auth.token.email` 对比（不要把真实邮箱写进仓库也可用 UID）。
- 重要限制：公开上报无法证明分数真实，规则只能降低污染；彻底防作弊需 App Check 或服务端权威计分。
- **未执行**：未安装/未运行 Firebase emulator，规则未发布到 Firebase 控制台；应用前需用 emulator 验证并确认现有前端查询（当前线上只直读 `scores`、`special/vips`）。
- 注意规则文件是我们按客户端代码写的建议稿，不是已生效的生产规则。
