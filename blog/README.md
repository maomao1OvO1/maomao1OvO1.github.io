# 博客写作与管理说明（2026-12-29 更新）

## 默认发布规则（2026-12-29 起，也是给写作/上传 AI 的固定说明）

- 站长的博客默认发布为 **Firestore 在线文章**：`/owner/` →「文章」新建/编辑，站长之后可以保存修改、改时间、取消发布、删除。
- **不要默认发静态 Markdown**。只有站长明确要求做 SEO 静态文章时，才走 `blog/posts/*.md` + `node scripts/build-blog.mjs`；静态文章不会出现在站长中心，也不能在博客页快捷删除。
- 流程：先写草稿交站长审核（草稿可放在仓库外，front matter 写 `draft: true`）→ 审核通过后发成在线文章（站长在 `/owner/` 发布，或由有站长合法权限的操作写入 Firestore `blog_posts/{slug}`）→ 确认能打开、可编辑。
- **发布时间必须精确到分钟 `YYYY-MM-DDTHH:mm`（北京时间）**：新建文章默认当前北京时间；不要存/显示无依据的 `00:00`，不要只写日期。写完先看公开列表和文章页不是 `00:00`，再核对 `<time datetime>` 带 `+08:00`；站长中心新建/改过日期的文章会拒绝 `T00:00`。旧 date-only 只作旧数据兼容（未改日期时保留原格式，显示只有日期）。
- **拿不到站长登录态 / Firestore 写权限时**：不要伪造站长身份，不要改用静态发布，不要先删现有静态稿；保留当前线上内容，把可直接粘贴的正文和 `/owner/` 发布步骤交给站长。
- 已审核的标题、摘要、正文、标签、日期、观点不重写；只有错别字或标点可修，并逐条在汇报里列出。

## 两种内容来源

| 来源 | 存在哪里 | 谁生成/管理 | 备注 |
|---|---|---|---|
| **动态文章**（默认） | Firestore `blog_posts/{slug}` | 站长在 `/owner/` 编辑；公开列表由 `blog/dynamic.js` 读取 | 支持精确到分钟的发布时间、草稿/发布、在线删除；动态文章 `noindex,follow`，不进 sitemap/feed |
| **静态文章**（仅站长明确要求 SEO 时为例外） | `blog/posts/*.md` → `scripts/build-blog.mjs` 生成 `/blog/<slug>/` | 本地 Markdown 构建 | 适合历史 SEO 文章；**静态文章不会出现在站长中心里**，也不能在博客页快捷删除；需要管理请迁移到 Firestore |

- 旧的静态文章 **《博客开张》（`hello-blog`）已在 2026-12-24 迁移到 Firestore**，保留同 slug/内容；原静态源 `blog/posts/hello-blog.md` 已移除，旧地址 `/blog/hello-blog/` 现在是一个 `noindex` 重定向页，跳到 `/blog/post.html?slug=hello-blog`。
- **《星屑软陶：三版图标，最后留下的还是第一版》（`2026-12-29-site-art`）已在 2026-12-29 从静态 Markdown 迁移为 Firestore 在线文章**：正文/标题/摘要/标签/日期保持不变，旧地址 `/blog/2026-12-29-site-art/` 只保留 `noindex` 重定向，静态 feed/sitemap 里不再有它；博客列表只显示在线版一次。
- 迁移后的文章在公开列表只出现一次（不再有 `dynamic.js` 写死排除 `hello-blog` 的逻辑）；它不在静态 `feed.xml`/`sitemap.xml` 里。站长删除它后，旧地址会跳到动态文章页并显示「文章不存在、已删除…」，不是旧静态内容“诈尸”。
- 公开列表 = 静态文章 + Firestore 已发布文章，统一按发布时间排序；草稿（`draft: true` 或 Firestore `published=false`）不会出现在公开列表。

## 时间与阅读时长（统一规则）

时间解析/展示/排序唯一实现：**`blog/blog-time.js`**（浏览器 `window.BlogTime`，构建脚本 `require` 同一文件）。

- **时区**：北京时间 `Asia/Shanghai`（固定 UTC+8，不随设备时区改变）。
- **旧数据**：只有日期（`date: 2026-12-24`）仍只显示日期；排序 / 时间线按当天 `00:00` 处理，不丢数据。**新数据推荐**分钟级 `date: 2026-12-24T03:12`（无时区后缀 = 北京时间；带 `Z`/`±08:00` 会换算成北京时间）；**站长中心保存统一写 `YYYY-MM-DDTHH:mm`**。
- 静态 Markdown front matter：`date` 可写日期或「日期 时间」，也可 `date` + `time: "03:12"`；格式不对构建直接报错。
- 阅读时长：**中文 400 字/分钟、英文等拉丁文字 200 词/分钟**，四舍五入，最小 1 分钟、封顶 999 分钟；代码围栏 / Markdown 记号 / 图片 / URL 不算，代码内容算正文。页面写「阅读约 X 分钟」，与发布时间分开显示。
- 列表卡片 / 文章页 `<time datetime>` 用含 `+08:00` 的 ISO；显示文本 `YYYY-MM-DD HH:mm` 或旧文章 `YYYY-MM-DD`。

## 站长中心在线编辑（动态文章）

1. 站长登录后进 `/owner/`，文章列表自动加载全部 Firestore 文章（含草稿）。
2. **发布时间用 `datetime-local` 控件**（日期+时间，精确到分钟）；新建默认当前北京时间，不默认 `00:00`。旧 date-only 文章打开显示当天 `00:00`，未改日期时保存保留原 date-only 兼容格式；新文章或改过日期的文章若停在 `T00:00` 会被拒绝并提示改到具体分钟。保存写回带分钟的 `YYYY-MM-DDTHH:mm`；草稿 / 新文章有「保存草稿」「发布」，**已发布文章显示「保存修改」**（改完仍保持已发布），另有「取消发布」「删除这篇文章」（二次确认）；`/owner/?post=<slug>` 自动打开该文章，再加 `&focus=date` 聚焦发布时间。
3. 站长登录后，动态文章卡片和文章页显示「编辑 / 改时间 / 删除」（触控 44px）；未登录、游客、非站长、未验证站长不显示。删除走 Firestore REST + ID Token，真实权限仍由 `firestore.rules` 的 `isOwner()` 校验；静态文章不显示这些按钮、也不在站长中心管理。

## 排序按钮

- `/blog/` 列表上方「时间：新 → 旧 ↓」按钮点击切为「时间：旧 → 新 ↑」再点切回；文案 / 箭头 / 高亮（`.is-old`）/ `aria-pressed` / `aria-label` 同步变化，卡片按真实发布时间重排。排序覆盖静态 + 动态合并后的整个列表；同一时间固定按 slug 升序；与类型 / 标签筛选兼容且筛选状态不丢；`?sort=old` 可分享 / 刷新保持旧→新，默认新→旧；无 JS 时静态顺序仍是新→旧。
- 排序由 `blog/blog.js` 统一处理（`window.MM_BlogRefresh`）；动态文章加载 / 删除后会调用它重新排序 + 套用筛选。

## 写静态 Markdown 文章（仅在站长明确要求做 SEO 时）

默认不要使用本节；站长只要求普通发布时，走上面的在线文章。以下步骤只在站长明确要 SEO 静态文章时使用：

1. 在 `blog/posts/` 新建 `.md`；可复制 `draft-essay-example.md` 或 `draft-long-example.md` 改文件名（去掉 `draft: true` 才会正式生成）。
2. front matter：`title`、`date`（必填；`YYYY-MM-DD` 或 `YYYY-MM-DD HH:mm`，或 `date` + `time`）、`summary`（必填）、`type`（`article` / `essay`）、`tags`、可选 `updated`、`cover`、`draft`。`draft: true` 不进列表 / feed / sitemap。
3. 正文写 Markdown（标题、链接、图片、列表、引用、代码块、表格等）；原始 HTML 被转义、不执行脚本；文章页自动 TOC、阅读进度、复制代码 / 链接，列表页有类型 + 标签筛选和排序。
4. 构建：`node scripts/build-blog.mjs`；草稿预览 `--drafts`（产物不要提交）。构建会更新 `/blog/index.html`、静态文章页、`/blog/feed.xml` 与 `sitemap.xml` 博客条目。
5. 迁移到 Firestore（静态→在线）：**先**写入 `blog_posts/<slug>` 并确认公开页能打开、站长中心能编辑；**确认之后**再把 slug 加进 `scripts/build-blog.mjs` 的 `MIGRATED` 集合、删除 `blog/posts/` 对应 `.md` 并重新构建（脚本会为旧 URL 生成 `noindex` 重定向页；`MIGRATED` 里仍有 md 时直接报错提醒）。不要先删静态稿，避免线上文章消失；最终博客列表只出现一次，不要静态+在线两份。
6. 配图放 `blog/assets/`，正文写 `![说明](/blog/assets/文件名.jpg)`。构建幂等；删除旧静态文章后脚本会清理带文章标记的旧生成目录（`assets/posts/tests` 不受影响）。
7. 上线：确认草稿不提交、构建完成，`git add/commit/push main`；常规改动记得 bump 资源版本号与 SW `CACHE_NAME`。

## 测试与权限提醒

- 修改 `blog-time.js` 后同时检查列表、文章页、站长中心、构建脚本、RSS/JSON-LD、`?sort=old`。
- 迁移/删除真实文章前先备份 Firestore 对应文档（或确认可恢复）；不要删除其它文章/数据。
- 多篇文章排序/阅读时长用 `sort-test-*` 之类的临时 Firestore 文档测试，测完删除，避免留在公开列表。
