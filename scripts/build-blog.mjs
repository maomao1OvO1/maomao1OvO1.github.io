#!/usr/bin/env node
// 博客生成器：读取 blog/posts/*.md → 生成列表/文章页/feed/sitemap（只用 Node 标准库）
// 用法：node scripts/build-blog.mjs    草稿预览：node scripts/build-blog.mjs --drafts
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const BlogTime = require("../blog/blog-time.js");
const ROOT = path.resolve(import.meta.dirname, "..");
const POSTS = path.join(ROOT, "blog/posts");
const OUT = path.join(ROOT, "blog");
const SHOW_DRAFTS = process.argv.includes("--drafts");
// 已迁移到 Firestore 的旧静态文章：只生成兼容重定向页，不再进静态列表/feed/sitemap。
// 新增迁移时把 slug 加进来，并把原 Markdown 从 blog/posts/ 移除（旧 URL 会 302 到动态文章页）。
const MIGRATED = new Set(["hello-blog"]);
// 资源版本集中维护：改脚本/CSS 后在这里一起 bump，避免模板和页面版本不一致。
const V = { siteSystem: "17", sitePages: "17", siteShell: "14", blogCss: "4", blogJs: "3", dynamicJs: "4", blogTimeJs: "2", blogAdminJs: "2", firebaseConfig: "2", firebaseSdk: "9.23.0", gate: "6" };
const SITE = "https://maomaowang.top";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const attr = s => esc(s).replace(/\n/g, " ");
const plain = s => String(s).replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, " ").trim();
function parseFront(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) throw new Error("缺少 front matter");
  const data = {}, body = text.slice(m[0].length);
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const i = line.indexOf(":"); if (i < 0) throw new Error("front matter 行格式错误: " + line);
    const k = line.slice(0, i).trim(), v = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    data[k] = k === "tags" ? v.replace(/^\[|\]$/g, "").split(",").map(x => x.trim()).filter(Boolean) : v;
  }
  return { data, body };
}
function inline(s) {
  let out = esc(s);
  out = out.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src, title) => `<img src="${attr(safeUrl(src))}" alt="${attr(alt)}"${title ? ` title="${attr(title)}"` : ""} loading="lazy" decoding="async">`);
  out = out.replace(/\[([^\]]+)\]\((https?:[^)\s]+|\/[^)\s]*)\)/g, (_, t, u) => `<a href="${attr(u)}"${u.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}
// 极简安全 Markdown：先把文本转义，再只生成受控标签（不解析原始 HTML / script）
function safeUrl(u){ u=String(u||"").trim(); return /^(https?:\/\/|\/|#|\.\.?\/)/i.test(u) ? u : "#"; }
function renderMarkdown(md) {
  const lines = md.replace(/\r/g, "").split("\n"), html = [], toc = []; const used = new Set(); let inCode = false, code = [], lang = "";
  let para = [], list = null, listItems = [];
  const flushP = () => { if (para.length) { html.push("<p>" + para.join(" ") + "</p>"); para = []; } };
  const flushList = () => { if (list) { html.push("<" + list + ">" + listItems.join("") + "</" + list + ">"); list = null; listItems = []; } };
  const slug = s => { let id = s.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "") || "section"; let n = id, k = 2; while (used.has(n)) n = id + "-" + k++; used.add(n); return n; };
  const cell = s => inline(s.trim());
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i++];
    if (raw.trim().startsWith("```")) { flushP(); flushList(); if (!inCode) { inCode = true; lang = raw.trim().slice(3).trim(); code = []; } else { html.push('<pre class="code-block"><span class="code-lang">' + esc(lang || "text") + '</span><code>' + esc(code.join("\n")) + '</code></pre>'); inCode = false; } continue; }
    if (inCode) { code.push(raw); continue; }
    if (!raw.trim()) { flushP(); flushList(); continue; }
    let m;
    if ((m = raw.match(/^(#{1,3})\s+(.+)$/))) { flushP(); flushList(); const lv = m[1].length, text = inline(m[2]); if (lv >= 2) { const id = slug(m[2]); toc.push({ lv, id, text: plain(text) }); html.push("<h" + lv + ' id="' + id + '">' + text + "</h" + lv + ">"); } else html.push("<h1>" + text + "</h1>"); continue; }
    if (/^\s*([-*]|\d+\.)\s+/.test(raw)) { flushP(); const ordered = /^\s*\d+\./.test(raw); if (list !== (ordered ? "ol" : "ul")) { flushList(); list = ordered ? "ol" : "ul"; } listItems.push("<li>" + inline(raw.replace(/^\s*([-*]|\d+\.)\s+/, "")) + "</li>"); continue; }
    if (/^>\s?/.test(raw)) { flushP(); flushList(); const q = []; while (i <= lines.length && /^>\s?/.test(lines[i-1] || "")) { q.push(inline((lines[i-1] || "").replace(/^>\s?/, ""))); i++; } html.push("<blockquote><p>" + q.join("</p><p>") + "</p></blockquote>"); continue; }
    if (/^-{3,}\s*$/.test(raw)) { flushP(); flushList(); html.push("<hr>"); continue; }
    if (/^\|.*\|\s*$/.test(raw) && i < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i])) {
      flushP(); flushList(); const head = raw.replace(/^\||\|$/g, "").split("|").map(cell); i++;
      const rows = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i++].replace(/^\||\|$/g, "").split("|").map(cell)); }
      html.push('<div class="table-wrap"><table><thead><tr>' + head.map(c => "<th>" + c + "</th>").join("") + "</tr></thead><tbody>" + rows.map(r => "<tr>" + r.map(c => "<td>" + c + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>");
      continue;
    }
    para.push(inline(raw));
  }
  flushP(); flushList(); if (inCode) html.push('<pre class="code-block"><code>' + esc(code.join("\n")) + "</code></pre>");
  return { html: html.join("\n"), toc };
}
const LEAD = (title, desc, canonical, extraHead = "", bodyClass = "mm-blog-page") => `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><script src="/site-config.js?v=3"></script>
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${attr(desc)}"><link rel="canonical" href="${esc(canonical)}">
<meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary"><meta name="theme-color" content="#7C5CBF"><link rel="icon" type="image/png" href="/icon.png">
<link rel="alternate" type="application/rss+xml" title="毛毛的博客" href="/blog/feed.xml">
<script defer src="/gate.js?v=${V.gate}"></script>
<link rel="stylesheet" href="/site-system.css?v=${V.siteSystem}"><link rel="stylesheet" href="/site-pages.css?v=${V.sitePages}"><link rel="stylesheet" href="/blog/blog.css?v=${V.blogCss}">
${extraHead}</head><body class="mm-page ${bodyClass}">
<a class="mm-back-home" href="/" aria-label="返回主站"><span class="mm-back-long">← 返回主站</span><span class="mm-back-short">← 主站</span></a>
`;
const shells = `<script src="/site-shell.js?v=${V.siteShell}" defer></script></body></html>`;
// 博客页共同的尾部脚本：时间/排序工具、列表交互、Firebase Auth（只给站长快捷操作判断用，不写数据）、动态文章、站长快捷按钮、共享外壳
const BLOG_END = `<script src="/blog/blog-time.js?v=${V.blogTimeJs}" defer></script><script src="/blog/blog.js?v=${V.blogJs}" defer></script><script src="/firebase-config.js?v=${V.firebaseConfig}" defer></script><script src="/blog/dynamic.js?v=${V.dynamicJs}" defer></script><script src="/blog/blog-admin.js?v=${V.blogAdminJs}" defer></script>` + shells;
function pageList(posts) {
  const cards = posts.map(p => `<article class="blog-card" data-type="${attr(p.type)}" data-tags="${attr(p.tags.join("|"))}" data-slug="${attr(p.slug)}" data-date="${attr(p.date)}" data-source="static">
    <div class="blog-meta"><time datetime="${attr(p.dateIso)}" data-date="${attr(p.date)}">${esc(p.dateLabel)}</time><span class="blog-type">${p.type === "essay" ? "感言" : "文章"}</span><span class="blog-readtime">${esc(p.readLabel)}</span></div>
    <h2><a href="/blog/${esc(p.slug)}/">${esc(p.title)}</a></h2><p>${esc(p.summary)}</p>
    <div class="blog-tags">${p.tags.map(t => `<span>#${esc(t)}</span>`).join("")}</div></article>`).join("\n");
  const body = `<main class="mm-main"><div class="mm-container blog-wrap"><header class="blog-head"><p class="mm-eyebrow">BLOG</p><h1>博客</h1><p class="blog-sub">写代码、记想法，也写一点不想忘的感言。</p>
  <div class="blog-top"><div class="blog-toolbar-main"><div class="blog-filters" role="group" aria-label="筛选"><button type="button" class="is-active" data-filter="all">全部</button><button type="button" data-filter="article">文章</button><button type="button" data-filter="essay">感言</button><label class="blog-tag-label">标签 <select id="blogTagFilter" class="blog-tag-select"><option value="all">全部标签</option>${Array.from(new Set(posts.flatMap(p => p.tags))).map(t => `<option value="${attr(t)}">#${esc(t)}</option>`).join("")}</select></label></div><button type="button" id="blogSort" class="blog-sort" aria-pressed="false" aria-label="当前按发布时间从新到旧，点击切换为从旧到新" title="切换时间排序">时间：新 → 旧 ↓</button></div><a class="blog-rss" href="/blog/feed.xml">RSS 订阅</a></div></header>
  <div id="blogList">${cards || ''}</div><div id="blogDynamic"></div><p id="blogEmpty" class="blog-empty"${cards ? ' hidden' : ''}>这里还没有公开的文章，先去看看别的吧。</p><p id="blogFilterMsg" class="blog-empty" role="status" hidden>没有符合筛选的内容。</p></div></main>`;
  return LEAD("博客 · 毛毛的网站", "毛毛的博客：技术文章、读书笔记与生活感言。", SITE + "/blog/") + body + BLOG_END;
}
const posts = fs.readdirSync(POSTS).filter(f => f.endsWith(".md")).map(f => {
  const { data, body } = parseFront(fs.readFileSync(path.join(POSTS, f), "utf8"));
  for (const k of ["title", "date", "summary"]) if (!data[k]) throw new Error(f + " 缺少字段 " + k);
  // 日期兼容：date 可写 "2026-12-24" 或 "2026-12-24 03:12"；也可保留 date + 新增 time: "03:12"
  let rawDate = String(data.date || "").trim();
  if (data.time && !/[T ]\d{2}:\d{2}/.test(rawDate)) rawDate = rawDate + "T" + String(data.time).trim();
  const parsedDate = BlogTime.parse(rawDate);
  if (!parsedDate) throw new Error(f + " 的 date 格式不对（支持 YYYY-MM-DD 或 YYYY-MM-DD HH:mm）");
  const type = data.type === "essay" ? "essay" : "article";
  const rendered = renderMarkdown(body);
  const slug = data.slug || f.replace(/\.md$/, "");
  const minutes = BlogTime.readingMinutes(body);
  return { ...data, date: parsedDate.value, dateLabel: parsedDate.label, dateIso: parsedDate.iso, slug, type, tags: Array.isArray(data.tags) ? data.tags : [], draft: /^true$/i.test(String(data.draft || "")), html: rendered.html, toc: rendered.toc, minutes, readLabel: BlogTime.readingLabel(body) };
}).filter(p => SHOW_DRAFTS || !p.draft);
// 防止把已经迁移到 Firestore 的文章又放回静态目录（否则列表会重复、旧 URL 会被静态页覆盖）
for (const p of posts) if (MIGRATED.has(p.slug)) throw new Error("已迁移到 Firestore 的文章仍留在 blog/posts/：" + p.slug + "（请删除对应 .md）");
posts.sort((a, b) => BlogTime.comparePosts(a, b, "new"));
fs.mkdirSync(OUT, { recursive: true });
// 清理已删除文章留下的旧生成目录（只认带 blog-article 标记的目录，不碰 assets/posts/tests/README）
const keepSlugs = new Set(posts.map(p => p.slug));
for (const name of fs.readdirSync(OUT)) {
  if (["assets", "posts", "tests", "README.md", "blog.css", "blog.js", "feed.xml"].includes(name)) continue;
  const d = path.join(OUT, name);
  if (!fs.statSync(d).isDirectory() || keepSlugs.has(name) || MIGRATED.has(name)) continue;
  const idx = path.join(d, "index.html");
  if (fs.existsSync(idx) && fs.readFileSync(idx, "utf8").includes('class="blog-article"')) { fs.rmSync(d, { recursive: true, force: true }); console.log("清理旧文章目录:", name); }
}
// 给已经迁移到 Firestore 的旧 URL 生成兼容重定向页：不展示旧静态正文，删除后跳转页会显示“文章不存在”
function migratedPage(slug) {
  const target = "/blog/post.html?slug=" + encodeURIComponent(slug);
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="robots" content="noindex, follow"><meta http-equiv="refresh" content="0;url=${attr(target)}"><link rel="canonical" href="${SITE}${attr(target)}"><title>文章已迁移 · 毛毛的博客</title></head><body><p><a class="mm-back-home" href="/">← 返回主站</a></p><p>这篇文章已迁移到 <a href="${attr(target)}">新地址</a>，正在跳转…</p><script>location.replace(${JSON.stringify(target)} + location.hash);</script></body></html>`;
}
for (const slug of MIGRATED) {
  const dir = path.join(OUT, slug); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), migratedPage(slug));
}
fs.writeFileSync(path.join(OUT, "index.html"), pageList(posts));
for (const p of posts) {
  const dir = path.join(OUT, p.slug); fs.mkdirSync(dir, { recursive: true });
  const i = posts.indexOf(p), prev = posts[i - 1], next = posts[i + 1];
  const toc = p.toc.length ? `<nav class="blog-toc" aria-label="文章目录"><h2>目录</h2><ol>${p.toc.map(t => `<li class="toc-${t.lv}"><a href="#${t.id}">${esc(t.text)}</a></li>`).join("")}</ol></nav>` : "";
  const updatedLabel = p.updated && BlogTime.parse(p.updated) ? BlogTime.label(p.updated) : "";
  const jsonld = JSON.stringify({ "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, datePublished: p.dateIso, dateModified: p.updated && BlogTime.parse(p.updated) ? BlogTime.iso(p.updated) : p.dateIso, author: { "@type": "Person", name: "毛毛" }, description: p.summary, mainEntityOfPage: SITE + "/blog/" + p.slug + "/" });
  const body = `<main class="mm-main"><div class="mm-container blog-wrap blog-article-wrap"><p class="blog-crumb"><a href="/blog/">← 返回博客</a><button type="button" id="copyLink" class="blog-copy">复制链接</button></p>
  <div class="blog-progress" aria-hidden="true"><span id="blogProgress"></span></div>
  <div class="blog-layout"><article class="blog-article" data-post-slug="${attr(p.slug)}" data-source="static"><header class="blog-article-head"><div class="blog-meta"><time datetime="${attr(p.dateIso)}" data-date="${attr(p.date)}">${esc(p.dateLabel)}</time><span class="blog-type">${p.type === "essay" ? "感言" : "文章"}</span><span class="blog-readtime">${esc(p.readLabel)}</span></div><h1>${esc(p.title)}</h1>${p.summary ? `<p class="blog-lead">${esc(p.summary)}</p>` : ""}<div class="blog-tags">${p.tags.map(t => `<span>#${esc(t)}</span>`).join("")}</div></header>${p.cover ? `<img class="blog-cover" src="${attr(p.cover)}" alt="" loading="lazy">` : ""}<div class="blog-content">${p.html}</div>
  <footer class="blog-foot"><p>作者：毛毛 · ${p.type === "essay" ? "感言" : "文章"}${updatedLabel ? ` · 更新于 ${esc(updatedLabel)}` : ""}</p><div class="blog-nav">${prev ? `<a class="mm-btn mm-btn--ghost mm-btn--sm" href="/blog/${esc(prev.slug)}/">← ${esc(prev.title)}</a>` : ""}${next ? `<a class="mm-btn mm-btn--ghost mm-btn--sm" href="/blog/${esc(next.slug)}/">${esc(next.title)} →</a>` : ""}</div></footer></article>${toc}</div></div></main><script type="application/ld+json">${jsonld.replace(/</g, "\u003c")}</script>` + BLOG_END;
  fs.writeFileSync(path.join(dir, "index.html"), LEAD(p.title + " · 博客 · 毛毛的网站", p.summary, SITE + "/blog/" + p.slug + "/", '<meta name="author" content="毛毛">') + body);
}
const feedItems = posts.map(p => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${esc(p.slug)}/</link><guid isPermaLink="true">${SITE}/blog/${esc(p.slug)}/</guid><pubDate>${new Date(BlogTime.parseMs(p.date)).toUTCString()}</pubDate><description>${esc(p.summary)}</description></item>`).join("");
fs.writeFileSync(path.join(OUT, "feed.xml"), `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>毛毛的博客</title><link>${SITE}/blog/</link><description>文章与感言</description><language>zh-CN</language>${feedItems}</channel></rss>`);
let sm = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
sm = sm.replace(/\s*<url><loc>https:\/\/maomaowang\.top\/blog\/[^<]*<\/loc>.*?<\/url>/g, "");
const urls = ["/blog/"].concat(posts.map(p => "/blog/" + p.slug + "/"));
let add = urls.map(u => `  <url><loc>${SITE}${u}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>`).join("\n");
if (!sm.includes("</urlset>")) throw new Error("sitemap 缺少 </urlset>");
sm = sm.replace("</urlset>", add + "\n</urlset>"); fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sm);
console.log(`博客构建完成：${posts.length} 篇` + (SHOW_DRAFTS ? "（含草稿）" : "") + "；" + urls.join(" "));
