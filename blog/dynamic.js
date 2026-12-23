// 2026-12-24：在线博客公开读取（Firestore REST）。站长在 /owner/ 发布的文章会出现在列表/动态文章页；
// 旧的静态 Markdown 文章仍由 build-blog 生成、继续可访问。这里只读，不写，公开规则只允许 published==true。
(function () {
  "use strict";
  var cfg = window.FIREBASE_CONFIG; if (!cfg) return;
  var KEY = encodeURIComponent(cfg.apiKey), P = cfg.projectId, BASE = "https://firestore.googleapis.com/v1/projects/" + P + "/databases/(default)/documents";
  function str(f, k) { var v = f[k]; return v && (v.stringValue !== undefined ? v.stringValue : v.booleanValue !== undefined ? v.booleanValue : Array.isArray(v.arrayValue && v.arrayValue.values) ? v.arrayValue.values.map(function (x) { return x.stringValue || ""; }) : ""); }
  function items(docs) { return (docs || []).filter(function (x) { return x.document; }).map(function (x) { var d = x.document, f = d.fields || {}; return { id: d.name.split("/").pop(), title: str(f, "title"), slug: str(f, "slug") || d.name.split("/").pop(), type: str(f, "type") || "article", date: str(f, "date"), summary: str(f, "summary"), tags: str(f, "tags") || [], content: str(f, "content") || "" }; }).filter(function (p) { return p.slug !== "hello-blog"; }); }
  function card(p) {
    var a = document.createElement("a"); a.className = "blog-card"; a.href = "/blog/post.html?slug=" + encodeURIComponent(p.slug); a.setAttribute("data-type", p.type); a.setAttribute("data-tags", p.tags.join("|")); a.setAttribute("data-slug", p.slug); a.setAttribute("data-date", p.date);
    a.innerHTML = '<div class="blog-meta"><time>' + esc(p.date) + '</time><span class="blog-type">' + (p.type === "essay" ? "感言" : "文章") + '</span></div><h2>' + esc(p.title) + '</h2><p>' + esc(p.summary) + '</p><div class="blog-tags">' + p.tags.map(function (t) { return "<span>#" + esc(t) + "</span>"; }).join("") + "</div>";
    return a;
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function md(md) {
    // 安全渲染：先转义再套标签（不解析原始 HTML）；支持标题/代码块/列表/引用/表格/段落与行内格式
    var lines = String(md || "").replace(/\r/g, "").split("\n"), out = [], toc = [], used = {}, code = false, buf = [], lang = "", i = 0;
    function safe(u) { return /^(https?:\/\/|\/|#|\.\.?\/)/i.test(String(u || "")) ? u : "#"; }
    function inl(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (_, a, u) { return '<img src="' + esc(safe(u)) + '" alt="' + esc(a) + '" loading="lazy" decoding="async">'; }).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (_, t, u) { return '<a href="' + esc(safe(u)) + '"' + (/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : "") + ">" + t + "</a>"; }); }
    function flush() { if (buf.length) { out.push("<p>" + buf.join(" ") + "</p>"); buf = []; } }
    while (i < lines.length) { var raw = lines[i++];
      if (raw.trim().indexOf("```") === 0) { flush(); if (!code) { code = true; lang = raw.trim().slice(3).trim(); buf = []; } else { out.push('<pre class="code-block"><span class="code-lang">' + esc(lang || "text") + "</span><code>" + esc(buf.join("\n")) + "</code></pre>"); code = false; buf = []; } continue; }
      if (code) { buf.push(raw); continue; }
      if (!raw.trim()) { flush(); continue; }
      var m = raw.match(/^(#{1,3})\s+(.+)$/);
      if (m) { flush(); var lv = m[1].length, txt = inl(m[2]); if (lv >= 2) { var id = String(m[2]).toLowerCase().replace(/[^\w\u4e00-\u9fff]+/g, "-").replace(/^-+|-+$/g, "") || "section"; var n = id, k = 2; while (used[n]) n = id + "-" + k++; used[n] = 1; toc.push({ lv: lv, id: n, text: m[2] }); out.push("<h" + lv + ' id="' + n + '">' + txt + "</h" + lv + ">"); } else out.push("<h1>" + txt + "</h1>"); continue; }
      if (/^\s*([-*]|\d+\.)\s+/.test(raw)) { flush(); var ol = /^\s*\d+\./.test(raw), items = []; while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push("<li>" + inl(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, "")) + "</li>"); out.push("<" + (ol ? "ol" : "ul") + ">" + items.join("") + "</" + (ol ? "ol" : "ul") + ">"); continue; }
      if (/^>\s?/.test(raw)) { flush(); var q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(inl(lines[i++].replace(/^>\s?/, ""))); out.push("<blockquote><p>" + q.join("</p><p>") + "</p></blockquote>"); continue; }
      // 标准 Markdown 表格（表头 + 分隔线 + 连续数据行）；单元格同样先转义再套行内格式
      if (/^\|.*\|\s*$/.test(raw) && i < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i])) {
        flush(); var head = raw.replace(/^\||\|$/g, "").split("|").map(function (c) { return inl(c.trim()); }); i++; var rows = [];
        while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i++].replace(/^\||\|$/g, "").split("|").map(function (c) { return inl(c.trim()); })); }
        out.push('<div class="table-wrap"><table><thead><tr>' + head.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"); continue;
      }
      buf.push(inl(raw));
    }
    if (code) out.push('<pre class="code-block"><code>' + esc(buf.join("\n")) + "</code></pre>");
    flush(); return { html: out.join("\n"), toc: toc };
  }
  var list = document.getElementById("blogList");
  if (list) {
    fetch(BASE + ":runQuery?key=" + KEY, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "blog_posts" }], where: { fieldFilter: { field: { fieldPath: "published" }, op: "EQUAL", value: { booleanValue: true } } }, limit: 100 } }) })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (rows) { var ps = items(rows); ps.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); }); ps.forEach(function (p) { if (list.querySelector('[data-slug="' + p.slug + '"]')) return; var c = card(p); list.appendChild(c); }); Array.prototype.slice.call(list.querySelectorAll(".blog-card")).sort(function (a, b) { return String(b.getAttribute("data-date") || "").localeCompare(String(a.getAttribute("data-date") || "")); }).forEach(function (c) { list.appendChild(c); }); if (ps.length) { var empty = document.getElementById("blogEmpty"); if (empty) empty.hidden = true; } var sel = document.getElementById("blogTagFilter"); if (sel) ps.forEach(function (p) { p.tags.forEach(function (t) { if (!Array.prototype.some.call(sel.options, function (o) { return o.value === t; })) { var o = document.createElement("option"); o.value = t; o.textContent = "#" + t; sel.appendChild(o); } }); }); })
      .catch(function () { /* 读取失败时保留静态列表，不白屏 */ });
  }
  var live = document.getElementById("livePost");
  if (live) {
    var slug = new URLSearchParams(location.search).get("slug") || "";
    var wrap = document.getElementById("liveContent");
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) { wrap.textContent = "文章不存在或链接有误。"; return; }
    fetch(BASE + "/blog_posts/" + encodeURIComponent(slug) + "?key=" + KEY).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (doc) {
      var f = doc.fields || {}; if (!(f.published && f.published.booleanValue)) throw new Error("not published");
      var title = str(f, "title"), summary = str(f, "summary"), date = str(f, "date"), type = str(f, "type"), tags = str(f, "tags") || [], content = str(f, "content");
      document.title = title + " · 博客 · 毛毛的网站"; var mdEl = document.querySelector('meta[name="description"]'); if (mdEl && summary) mdEl.setAttribute("content", summary);
      live.querySelector("h1").textContent = title; live.querySelector(".blog-lead").textContent = summary || ""; live.querySelector("time").textContent = date; live.querySelector(".blog-type").textContent = type === "essay" ? "感言" : "文章";
      var tagBox = live.querySelector(".blog-tags"); tagBox.innerHTML = tags.map(function (t) { return "<span>#" + esc(t) + "</span>"; }).join("");
      var r = md(content); wrap.innerHTML = r.html; if (r.toc.length) { var toc = document.getElementById("liveToc"); toc.innerHTML = '<h2>目录</h2><ol>' + r.toc.map(function (t) { return '<li class="toc-h' + t.lv + '"><a href="#' + t.id + '">' + esc(t.text) + "</a></li>"; }).join("") + "</ol>"; }
    }).catch(function () { wrap.textContent = "文章不存在、尚未发布，或网络加载失败。"; });
  }
})();
