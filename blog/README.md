# 博客写作与管理说明（2026-12-24 更新）

## 两种内容来源

| 来源 | 存在哪里 | 谁生成/管理 | 备注 |
|---|---|---|---|
| **动态文章**（推荐） | Firestore `blog_posts/{slug}` | 站长在 `/owner/` 编辑；公开列表由 `blog/dynamic.js` 读取 | 支持精确到分钟的发布时间、草稿/发布、在线删除；动态文章 `noindex,follow`，不进 sitemap/feed |
| **静态文章** | `blog/posts/*.md` → `scripts/build-blog.mjs` 生成 `/blog/<slug>/` | 本地 Markdown 构建 | 适合历史 SEO 文章；**静态文章不会出现在站长中心里**，也不能在博客页快捷删除；需要管理请迁移到 Firestore |

- 旧的静态文章 **《博客开张》（`hello-blog`）已在 2026-12-24 迁移到 Firestore**，保留同 slug/内容；原静态源 `blog/posts/hello-blog.md` 已移除，旧地址 `/blog/hello-blog/` 现在是一个 `noindex` 重定向页，跳到 `/blog/post.html?slug=hello-blog`。
- 迁移后的文章在公开列表只出现一次（不再有 `dynamic.js` 写死排除 `hello-blog` 的逻辑）；它不在静态 `feed.xml`/`sitemap.xml` 里。站长删除它后，旧地址会跳到动态文章页并显示「文章不存在、已删除…」，不是旧静态内容“诈尸”。
- 公开列表 = 静态文章 + Firestore 已发布文章，统一按发布时间排序；草稿（`draft: true` 或 Firestore `published=false`）不会出现在公开列表。

## 时间与阅读时长（统一规则）

时间解析/展示/排序唯一实现：**`blog/blog-time.js`**（浏览器 `window.BlogTime`，构建脚本 `require` 同一文件）。

- **存储/展示时区**：北京时间 `Asia/Shanghai`（固定 UTC+8，不随设备时区改变）。
- **旧数据**：`date: 2026-12-24`（只有日期）。展示仍只显示日期；排序/时间线按北京时间当天 `00:00` 处理，不会丢数据。
- **新数据推荐**：`date: 2026-12-24T03:12`（分钟级，无时区后缀 = 北京时间）。也接受 `2026-12-24 03:12`、带秒、带 `Z`/`±08:00` 的 ISO；带时区的值会换算成北京时间展示/保存。**站长中心保存时统一写 `YYYY-MM-DDTHH:mm`**。
- 静态 Markdown front matter：`date` 可写日期或“日期 时间”；也可保留 `date: 2026-12-24` + 新增 `time: "03:12"`。构建脚本会归一化后写入列表/文章页/RSS/JSON-LD；格式不对会直接构建报错。
- 阅读时长：**中文按 400 字/分钟，英文等拉丁文字按 200 词/分钟**，合计后四舍五入；最小 1 分钟、封顶 999 分钟；代码围栏/Markdown 记号/图片/URL 不算，代码内容算正文。页面明确写「阅读约 X 分钟」，与发布时间分开显示。
- 列表卡片/文章页的 `<time datetime>` 用含 `+08:00` 的 ISO；显示文本是 `YYYY-MM-DD HH:mm`（有时间的文章）或 `YYYY-MM-DD`（只有日期的旧文章）。

## 站长中心在线编辑（动态文章）

1. 站长登录后进 `/owner/`，文章列表自动加载全部 Firestore 文章（含草稿）。
2. 新建/编辑：**发布时间使用 `datetime-local` 控件**（可改日期+时间，精确到分钟），旧 date-only 文章打开时显示当天 `00:00`；保存后写回 `YYYY-MM-DDTHH:mm`。
3. 按钮：草稿/新文章有「保存草稿」「发布」；**已发布文章显示「发布」按钮为「保存修改」**，改时间/内容可直接保存并保持已发布，另有「取消发布」「删除这篇文章」。删除有二次确认，成功后列表刷新。
4. `/owner/?post=<slug>` 会自动打开该文章编辑；再带 `&focus=date` 会自动把焦点定位到发布时间输入框（博客卡片/文章页的「改时间」就是用这个入口）。
5. 「博客列表/文章页的站长快捷操作」：站长登录后，Firestore 动态文章卡片和文章页显示「编辑 / 改时间 / 删除」（触控 44px）；未登录、游客、非站长、邮箱未验证的站长完全不显示。删除走 Firestore REST + 当前用户 ID Token，真实权限仍由 `firestore.rules` 的 `isOwner()` 校验；静态文章不显示这些按钮。
6. 编辑/发布/取消发布/删除权限不变：`firestore.rules` 中 `blog_posts` 公开只能读 `published == true`，读写都要求站长 UID 且邮箱已验证；不要为了方便放宽规则。

## 排序按钮

- `/blog/` 列表上方有「时间：新 → 旧 ↓」按钮；点击切为「时间：旧 → 新 ↑」，再点切回。按钮文案、箭头、高亮（`.is-old`）、`aria-pressed`、`aria-label` 同步变化，卡片顺序按真实发布时间重新排列（不是只改文字）。
- 排序覆盖静态 + 动态合并后的整个列表；同一时间固定按 slug 升序（与方向无关），来回切不抖动。与类型/标签筛选兼容，排序时筛选状态不丢；`?sort=old` 可分享/刷新保持旧→新，默认新→旧；无 JS 时构建出的静态顺序仍是新→旧。
- 排序由 `blog/blog.js` 统一处理（`window.MM_BlogRefresh`）；动态文章加载/删除后会调用它重新排序 + 套用筛选。

## 写静态 Markdown 文章（兼容模式）

1. 在 `blog/posts/` 新建 `.md`；可复制 `draft-essay-example.md` 或 `draft-long-example.md` 改文件名（去掉 `draft: true` 才会正式生成）。不要再复制 `hello-blog.md`（已迁移，文件不存在）。
2. front matter：`title`、`date`（必填；`YYYY-MM-DD` 或 `YYYY-MM-DD HH:mm`；也可 `date` + `time`）、`summary`（必填）、`type`（`article` 或 `essay`）、`tags`、可选 `updated`、`cover`、`draft`。`draft: true` 不进列表/feed/sitemap。
3. 正文写 Markdown（标题、粗体/斜体、链接、图片、列表、引用、代码块、表格、分隔线、行内代码）。原始 HTML 会被转义，不执行脚本；文章页自动 TOC、阅读进度、复制代码/链接，列表页有类型 + 标签筛选和排序。
4. 构建：`node scripts/build-blog.mjs`；草稿预览：`node scripts/build-blog.mjs --drafts`（预览产物不要提交）。构建会更新 `/blog/index.html`、静态文章页、`/blog/feed.xml`、`sitemap.xml` 的博客条目。
5. 迁移到 Firestore 的静态文章：把 slug 加进 `scripts/build-blog.mjs` 的 `MIGRATED` 集合，删除 `blog/posts/` 对应 `.md`，重新构建；脚本会为旧 URL 生成兼容重定向页，并不再把该 slug 写进静态列表/feed/sitemap。构建发现 `MIGRATED` slug 仍有 md 时会直接报错提醒。
6. 配图放 `blog/assets/`；正文写 `![说明](/blog/assets/文件名.jpg)`。构建幂等；删除旧静态文章后，脚本会清理带文章标记的旧生成目录（`assets/posts/tests` 不受影响）。
7. 上线：确认草稿不提交、构建完成，`git add/commit/push main`。常规改动记得 bump 资源版本号与 SW `CACHE_NAME`。

## 测试与权限提醒

- 修改 `blog-time.js` 后同时检查列表、文章页、站长中心、构建脚本、RSS/JSON-LD、`?sort=old`。
- 迁移/删除真实文章前先备份 Firestore 对应文档（或确认可恢复）；不要删除其它文章/数据。
- 多篇文章排序/阅读时长用 `sort-test-*` 之类的临时 Firestore 文档测试，测完删除，避免留在公开列表。
