# 博客写作说明

1. 新建文章：复制 `blog/posts/hello-blog.md`（文章）或 `draft-essay-example.md`（感言），文件改成稳定英文名，例如 `blog/posts/my-note.md`；URL 会是 `/blog/my-note/`。
2. 修改 front matter：`title`、`date`（YYYY-MM-DD，必填）、`summary`（必填）、`type`（article 或 essay）、`tags`（`[标签1, 标签2]`）、可选 `updated`、`cover`、`draft`。`draft: true` 不生成页面、不进列表、feed、sitemap。
3. 正文写 Markdown：#/##/### 标题、**加粗**、*斜体*、链接、图片、列表、引用、代码块（三个反引号+语言）、表格、分隔线、行内代码。原始 HTML 会被转义，不执行脚本。
4. 构建：`node scripts/build-blog.mjs`；草稿预览：`node scripts/build-blog.mjs --drafts`（预览产物不要提交）。每次构建会更新 `/blog/index.html`、文章页、`/blog/feed.xml` 与根 `sitemap.xml` 的博客条目。
5. 预览：`PORT=3001 node tokens-server.js`，打开 `http://localhost:3001/blog/`。
6. 配图：放到 `blog/assets/`，正文写 `![说明](/blog/assets/文件名.jpg)`。
7. 上线：确认草稿不提交、构建完成，`git add`、commit、push `main`（不要 force）。
8. 删除示例文章：删掉 `blog/posts/` 对应 md 后重新构建（生成目录中旧 slug 需手动删）。
