// 运行：node --test-isolation=none --test games/test/build-blog-v19.test.cjs
/* ============================================================================
   文件：games/test/build-blog-v19.test.cjs —— 2026-12-31 build-blog 生成器对齐/幂等回归
   【钉住】
     1) 在临时副本运行 node scripts/build-blog.mjs 后，blog/index.html、已迁移跳转页、feed.xml 与仓库当前
        线上生成页逐字节一致；sitemap 除构建当天 /blog/ lastmod（本来就按当天 UTC 生成）外与仓库一致；
     2) 连续运行两次输出哈希完全一致；不发布 blog/posts 里的草稿，不删除 blog/post.html 等非生成物；
     3) 临时加入一篇静态测试文章时：列表生成卡片、标签选项、aria-busy=false 且不输出骨架 DOM；
        文章页含当前 head/图标/脚本/BLOG_END/shells 各一次；feed 与 sitemap 收录该文章；草稿仍不发布；
     4) 生成器源码模板与线上页保持一致：不读取仓库外文件、不联网、不写真实 Firestore。
   【不做什么】不在仓库里加测试文章、不提交临时目录；临时副本用后清理。
   ========================================================================== */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..', '..');

function copyFixture() {
  // 复制生成器所需最小范围到系统临时目录；返回 temp 根路径；不触碰仓库文件。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-bloggen-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'scripts/build-blog.mjs'), path.join(dir, 'scripts/build-blog.mjs'));
  fs.cpSync(path.join(ROOT, 'blog'), path.join(dir, 'blog'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'sitemap.xml'), path.join(dir, 'sitemap.xml'));
  return dir;
}
// 运行临时副本生成器：参数 cwd，返回 stdout；失败由 execFileSync 抛出并带 stderr。
function runBuild(cwd) {
  // 注意：Android/Termux 下 process.execPath 是 linker64 而非 node；用 PATH 里的 node 包装器，脚本传绝对路径。
  return execFileSync('node', [path.join(cwd, 'scripts/build-blog.mjs')], { cwd, encoding: 'utf8', timeout: 30000 });
}
// 计算一个目录/文件集合的内容哈希（仅用于幂等比较）；参数 list 为相对路径数组，返回 sha256 hex。
function hashSet(cwd, list) {
  const h = crypto.createHash('sha256');
  for (const rel of list.slice().sort()) { h.update(rel + '\0'); h.update(fs.readFileSync(path.join(cwd, rel))); h.update('\0'); }
  return h.digest('hex');
}
// 列出 temp/blog 下所有文件相对路径（排序）；排除 tests/posts 等非生成内容由调用方决定。
function walkFiles(dir, base = dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(p, base));
    else out.push(path.relative(base, p));
  }
  return out.sort();
}
// 把 sitemap 中 /blog/ 条目的 lastmod 屏蔽为 <DATE>：它按构建当天 UTC 生成，跨天变化是预期行为；其它条目必须逐字节一致。
function normSitemap(s) {
  return s.replace(/(<loc>https:\/\/maomaowang\.top\/blog\/[^<]*<\/loc><lastmod>)\d{4}-\d{2}-\d{2}(<\/lastmod>)/g, '$1<DATE>$2');
}
// 清理临时副本；测试自身创建的临时目录，不涉及仓库文件。
function cleanup(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }

test('build-blog：默认构建结果与仓库当前生成页一致，草稿不发布，post.html 不被改写', () => {
  const dir = copyFixture();
  try {
    const out = runBuild(dir);
    assert.match(out, /博客构建完成：0 篇/);
    for (const rel of ['blog/index.html', 'blog/hello-blog/index.html', 'blog/site-review-2026-12-27/index.html', 'blog/2026-12-29-site-art/index.html', 'blog/feed.xml']) {
      assert.deepEqual(fs.readFileSync(path.join(dir, rel)), fs.readFileSync(path.join(ROOT, rel)), rel + ' 应与仓库当前生成页逐字节一致');
    }
    assert.equal(normSitemap(fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8')), normSitemap(fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8')));
    for (const draft of ['draft-essay-example', 'draft-long-example']) {
      assert.ok(!fs.existsSync(path.join(dir, 'blog', draft)), '草稿不应生成目录：' + draft);
    }
    assert.ok(fs.existsSync(path.join(dir, 'blog/posts/draft-essay-example.md')), '草稿源文件不应被删除');
    assert.deepEqual(fs.readFileSync(path.join(dir, 'blog/post.html')), fs.readFileSync(path.join(ROOT, 'blog/post.html')), '手写动态文章壳不应被构建改写');
    const index = fs.readFileSync(path.join(dir, 'blog/index.html'), 'utf8');
    assert.match(index, /id="blogList" aria-busy="true"/);
    assert.match(index, /id="blogSkeleton"/);
    assert.match(index, /@keyframes blogSkeleton/);
  } finally { cleanup(dir); }
});

test('build-blog：同一天连续运行两次输出完全一致', () => {
  const dir = copyFixture();
  try {
    runBuild(dir);
    const generated = walkFiles(path.join(dir, 'blog')).filter((f) => !f.startsWith('posts/') && !f.startsWith('tests/'));
    const list = generated.map((f) => 'blog/' + f).concat(['sitemap.xml']);
    const h1 = hashSet(dir, list);
    const out2 = runBuild(dir);
    assert.match(out2, /博客构建完成：0 篇/);
    const h2 = hashSet(dir, list);
    assert.equal(h2, h1, '连续构建两次的生成文件哈希必须相同');
  } finally { cleanup(dir); }
});

test('build-blog：临时静态文章生成卡片/文章页/feed/sitemap，不破坏动态页且草稿不发布', () => {
  const dir = copyFixture();
  try {
    fs.writeFileSync(path.join(dir, 'blog/posts/zz-fixture-static.md'), `---\ntitle: 生成器夹具文章\ndate: 2026-12-31 12:00\nsummary: 仅用于临时副本验证\ntags: [测试, 构建]\n---\n\n## 小标题\n\n正文**粗体**。\n`);
    const out = runBuild(dir);
    assert.match(out, /博客构建完成：1 篇/);
    assert.ok(fs.existsSync(path.join(dir, 'blog/zz-fixture-static/index.html')));
    const index = fs.readFileSync(path.join(dir, 'blog/index.html'), 'utf8');
    assert.match(index, /data-slug="zz-fixture-static"/);
    assert.match(index, /aria-busy="false"/);
    assert.match(index, /value="测试"/);
    assert.doesNotMatch(index, /<div id="blogSkeleton"/, '有静态卡片时列表不输出骨架 DOM');
    const article = fs.readFileSync(path.join(dir, 'blog/zz-fixture-static/index.html'), 'utf8');
    assert.match(article, /class="blog-article"/);
    assert.match(article, /<title>生成器夹具文章 · 博客 · 星屑小站<\/title>/);
    assert.match(article, /<meta property="og:site_name" content="星屑小站">/);
    assert.match(article, /site-icons\.css\?v=4/);
    assert.match(article, /site-icons\.js\?v=2/);
    assert.equal((article.match(/\/site-shell\.js\?v=36/g) || []).length, 1, '文章页只加载一次 site-shell');
    assert.equal((article.match(/\/blog\/blog-time\.js\?v=2/g) || []).length, 1, '文章页只加载一次 blog-time');
    assert.match(article, /id="blogProgress"/);
    const feed = fs.readFileSync(path.join(dir, 'blog/feed.xml'), 'utf8');
    assert.match(feed, /生成器夹具文章/);
    assert.match(feed, /\/blog\/zz-fixture-static\//);
    const sm = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8');
    assert.match(sm, /https:\/\/maomaowang\.top\/blog\/zz-fixture-static\//);
    const drafts = ['draft-essay-example', 'draft-long-example'];
    for (const d of drafts) assert.ok(!fs.existsSync(path.join(dir, 'blog', d)), '草稿不应生成：' + d);
    assert.doesNotMatch(index, /draft-essay-example|draft-long-example/);
    // 再跑一次，含静态文章分支也幂等
    const gen = walkFiles(path.join(dir, 'blog')).filter((f) => !f.startsWith('posts/') && !f.startsWith('tests/'));
    const list = gen.map((f) => 'blog/' + f).concat(['sitemap.xml']);
    const h1 = hashSet(dir, list);
    runBuild(dir);
    assert.equal(hashSet(dir, list), h1);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'blog/post.html')), fs.readFileSync(path.join(ROOT, 'blog/post.html')));
  } finally { cleanup(dir); }
});
