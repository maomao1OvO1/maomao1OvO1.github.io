# Firestore 规则建议 · 测试用例（未运行 emulator）

> 运行方式建议：`firebase emulators:exec --only firestore "npm test"`（需先安装 firebase-tools / Java）；本轮未安装、未运行，规则未应用线上。

| # | 操作 | 期望 |
|---|------|------|
| 1 | 未登录读取 `scores/{id}` / `special/{id}` | 允许（排行榜/站长名单公开只读） |
| 2 | 任意人 create `scores/x`，`game=2048, score=100, name=毛毛, ts=Date.now()` | 允许 |
| 3 | create `scores/x`，额外字段 `admin:true` | 拒绝（hasOnly） |
| 4 | create `scores/x`，`game="evil"` | 拒绝（白名单） |
| 5 | create `scores/x`，`score=-1` 或 `score=99999999999` 或 `score=1.5` | 拒绝（范围/整数） |
| 6 | create `scores/x`，`name` 24 个字符 | 允许；25 个字符拒绝 |
| 7 | create `scores/x`，`snake score=401` | 拒绝（每游戏上限） |
| 8 | update `scores/x`，把 `name` 改成别人 | 规则只约束字段值，无法证明改名者是本人；见风险说明 |
| 9 | 未登录 create/update/delete `scores/x` | create/update 允许（公开上报设计）；delete 拒绝 |
| 10 | 站长（isOwner）delete `scores/x` / write `special/x` | 允许 |
| 11 | 非站长 write `special/x` 或 `contact_messages/x` | 拒绝 |
| 12 | 任意客户端读 `contact_messages` / `tts_lexicon` / `tts_prefs` / 用户集合 | 拒绝（前端只走 Admin API / 无直读） |

**应用前需确认**：前端目前只直读 `scores`、`special/vips`，直写 `scores`（`games/report.js`）；留言、用户、TTS 词表、偏好都经 `maomao-admin-api`（Admin SDK 绕过规则）。若还有未列出的客户端查询，需要逐个加最小规则，避免排行榜/登录/留言被打断。
