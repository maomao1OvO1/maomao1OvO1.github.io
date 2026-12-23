# 博客写作说明

1. 新建文章：复制 `blog/posts/hello-blog.md`（文章）或 `draft-essay-example.md`（感言），文件改成稳定英文名，例如 `blog/posts/my-note.md`；URL 会是 `/blog/my-note/`。
2. 修改 front matter：`title`、`date`（YYYY-MM-DD，必填）、`summary`（必填）、`type`（article 或 essay）、`tags`（`[标签1, 标签2]`）、可选 `updated`、`cover`、`draft`。`draft: true` 不生成页面、不进列表、feed、sitemap。
3. 正文写 Markdown：#/##/### 标题、**加粗**、*斜体*、链接、图片、列表、引用、代码块（三个反引号+语言）、表格（标准 Markdown 表格即可）、分隔线、行内代码。原始 HTML 会被转义，不执行脚本；文章页会自动生成目录、阅读进度、复制代码/复制链接按钮，列表页有类型 + 标签筛选。
4. 构建：`node scripts/build-blog.mjs`；草稿预览：`node scripts/build-blog.mjs --drafts`（预览产物不要提交）。每次构建会更新 `/blog/index.html`、文章页、`/blog/feed.xml` 与根 `sitemap.xml` 的博客条目。
5. 预览：`PORT=3001 node tokens-server.js`，打开 `http://localhost:3001/blog/`。
6. 配图：放到 `blog/assets/`，正文写 `![说明](/blog/assets/文件名.jpg)`。
7. 上线：确认草稿不提交、构建完成，`git add`、commit、push `main`（不要 force）。
8. 删除示例文章：删掉 `blog/posts/` 对应 md 后重新构建，脚本会自动清理带文章的旧生成目录（assets/posts/tests 不受影响）。
9. 重新构建是幂等的：同一天连续构建不会重复写 sitemap；草稿只有在 `--drafts` 预览时才会生成，跑正常构建会把草稿产物清掉。
10. 设计参考（只借鉴原则，未使用任何外部素材/字体）：Overreacted 的单列文章列表与短摘要、Josh W. Comeau 的代码块与社交分享细节、Paul Graham 的窄栏长文/克制排版、Maggie Appleton 的固定目录与说明性细节、astro-sage 类阅读型主题的 66–71 字符栏宽/粘性目录实践；本站落地为 17px 正文、约 1.9 行高、粘性目录、类型/标签筛选与紫色主题 token。
