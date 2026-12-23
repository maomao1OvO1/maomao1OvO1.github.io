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
