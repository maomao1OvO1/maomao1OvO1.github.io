/*
 * 第十一轮整合验收（静态，纯 Node）：统一模板接入 / 版本同步 / 页脚贴底 / SW 瘦身 / 骨架接入。
 * 真实浏览器回归见 template-*.test.cjs、round11-infra.test.cjs、round11-skeleton.test.cjs。
 */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const GAMES = ["2048", "snake", "fish", "typing", "guess", "gomoku", "tictactoe", "chess", "go/index", "airplane", "monopoly", "junqi", "xiangqi"];
const ONLINE = ["gomoku", "tictactoe", "chess", "go/index", "airplane", "monopoly", "junqi", "xiangqi"];

test("13 页统一模板：结构/唯一标题/唯一返回/两张信息卡/4 统计块/旧 hero 清理/内联 critical", () => {
  for (const g of GAMES) {
    const h = read(`games/${g}.html`);
    assert.match(h, /<link rel="stylesheet" href="\/games\/game-template\.css\?v=3">/, `${g} 缺模板 CSS`);
    assert.match(h, /<script[^>]+src="\/games\/game-template\.js\?v=1"[^>]*>/, `${g} 缺模板 JS`);
    assert.match(h, /<body[^>]*class="[^"]*\bgt-page\b[^"]*"[^>]*data-game-id="[^"]+"/, `${g} body 缺 gt-page/data-game-id`);
    assert.equal((h.match(/class="gt-title"/g) || []).length, 1, `${g} 唯一 .gt-title`);
    assert.equal((h.match(/<h1\b/g) || []).length, 1, `${g} 唯一 h1`);
    assert.equal((h.match(/class="gt-back"/g) || []).length, 1, `${g} 唯一返回游戏大厅`);
    assert.ok(!/class="[^"]*\b(back-home|mm-back-home)\b/.test(h), `${g} 不应再有第二个返回入口`);
    assert.equal((h.match(/class="gt-crumb"/g) || []).length, 1, `${g} 面包屑`);
    assert.equal((h.match(/gt-info-card[^"]*"/g) || []).length >= 2, true, `${g} 两张信息卡`);
    assert.ok((h.match(/class="[^"]*\bgt-stat\b/g) || []).length >= 4, `${g} 至少 4 个真实统计块`);
    assert.ok((h.match(/class="gt-tagline"/g) || []).length === 1, `${g} 短标语`);
    assert.match(h, /class="gt-actions[^"]*"/, `${g} 页首操作组`);
    assert.match(h, /class="gt-play[^"]*"/, `${g} 主面板`);
    assert.match(h, /class="[^"]*gt-controls[^"]*"/, `${g} 底部动作组`);
    assert.match(h, /^<style>\s*\n\s*html \{ background:/m, `${g} 缺内联 critical CSS`);
    assert.match(h, /<link rel="stylesheet" href="\/site-skeleton\.css\?v=1">/, `${g} 缺共享骨架 CSS`);
    for (const oldCls of ["xq-hero", "ap-hero", "mp-hero", "jq-hero", "gk-hero", "ttt-hero", "chess-hero-head", "go-header", "fish-hud", "typing-hero", "guess-hero"]) {
      assert.ok(!new RegExp(`class="[^"]*(?:^|\\s)${oldCls}(?:\\s|")`).test(h), `${g} 不应保留旧 hero 外套 .${oldCls}`);
    }
  }
});

test("13 页模板细节：联机入口唯一挂载 / 规则入口 / 统计与玩法脚本未被移除", () => {
  for (const g of ONLINE) {
    const h = read(`games/${g}.html`);
    assert.match(h, /\/js\/online-client\.js\?v=7/, `${g} 缺 online-client v7`);
    assert.match(h, /MMOnline\.mount|online-client/, `${g} 联机挂载`);
    assert.equal((h.match(/class="mm-online-entry"/g) || []).length <= 1, true, `${g} 联机入口最多一个静态挂载`);
  }
  // 规则按钮/规则区仍存在
  assert.match(read("games/2048.html"), /id="rulesBtn"/);
  assert.match(read("games/xiangqi.html"), /id="rulesBtn"/);
  assert.match(read("games/xiangqi.html"), /id="rulesDialog"/);
  // 规则：2048 合并/本地统计键仍在
  assert.match(read("games/2048.html"), /game2048_stats/);
  assert.match(read("games/guess.html"), /checkGuess\(\)|guess-form/);
  // 联机新 4 款模板挂载指向 .gt-actions
  for (const g of ["airplane", "monopoly", "junqi", "xiangqi"]) {
    assert.match(read(`games/${g}.html`), /buttonContainer:\s*document\.querySelector\("\.gt-actions"\)/, `${g} 联机挂到 .gt-actions`);
  }
});

test("统一模板 CSS 处理重复面包屑/返回入口与按钮/信息卡组件", () => {
  const css = read("games/game-template.css");
  assert.match(css, /body\.gt-page \.mm-crumbs \{ display: none !important; \}/, "隐藏 site-shell 重复面包屑");
  for (const cls of [".gt-shell", ".gt-topline", ".gt-back", ".gt-hero", ".gt-title", ".gt-mode", ".gt-actions", ".gt-play", ".gt-card", ".gt-status-bar", ".gt-controls", ".gt-info", ".gt-info-card", ".gt-stat-grid", ".gt-stat", ".gt-rules-list", ".gt-tagline"]) {
    assert.ok(css.includes(cls), "模板 CSS 缺 " + cls);
  }
  // 第十二轮：全部按钮外观/颜色收敛到 game-buttons.css（单一 token 来源）；模板只留布局
  const btns = read("games/game-buttons.css");
  for (const must of [".mmg-btn", "--mmg-btn-h: 44px", "--mmg-primary-bg:", "--mmg-danger-bg:", "--mmg-gold-bg:", "--mmg-success-bg:", "--mmg-info-bg:", "--mmg-neutral-bg:", "--mmg-btn-radius:", "--mmg-btn-icon-size:", "--mmg-btn-focus:", "body.gt-page:not(.dark-mode)"]) {
    assert.ok(btns.includes(must), "统一按钮 CSS 缺 " + must);
  }
  // 第十三轮：按钮 CSS 不再自绘任何图标（无 data URI / mask / 伪元素注入）；图标来自网站原有 assets/icons 与页面原有 SVG
  assert.ok(!/--mmg-ico-/.test(btns), "game-buttons.css 不应再有自绘图标 token");
  assert.ok(!/data:image|mask\s*:|-webkit-mask|::before|::after/.test(btns), "game-buttons.css 不应注入蒙版/伪元素图标");
  assert.match(btns, /background: var\(--mmg-c-bg, var\(--mmg-neutral-bg\)\)/, "未分类按钮默认走中性玻璃色，不默认主紫");
  assert.ok(!/\.gt-btn\s*\{[^}]*(?:background|color:|border-radius)/.test(css), "game-template.css 不应再定义 .gt-btn 外观（已迁到 game-buttons.css）");
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(read("games/game-ui.js"), /closest\("\.gt-actions, \.gt-controls"\)/, "game-ui 不再给模板内层强制对齐");
});

test("页脚贴底：mm-page / mmg-page 纵向 flex + footer margin-top auto", () => {
  const sys = read("site-system.css");
  const gl = read("games/game-layout.css");
  // site-shell 注入页脚时给 body 加 mm-has-shell（并有 :has(> .mm-footer) 兜底）：纵向 flex + main 吃剩余 + 页脚贴底
  assert.match(sys, /body\.mm-has-shell,\s*\nbody:has\(> \.mm-footer\) \{[^}]*display:\s*flex;[^}]*flex-direction:\s*column/s);
  assert.match(sys, /body\.mm-has-shell > main,\s*\nbody:has\(> \.mm-footer\) > main \{[^}]*flex:\s*1 0 auto/s);
  assert.match(sys, /body\.mm-has-shell > \.mm-footer,\s*\nbody:has\(> \.mm-footer\) > \.mm-footer \{[^}]*margin-top:\s*auto/s);
  assert.match(sys, /body\.mm-has-shell > \.mm-footer[^{]*\{[^}]*flex-shrink:\s*0/s);
  // 游戏页自带一份（不依赖外壳加载顺序）
  assert.match(gl, /body\.mmg-page\s*\{[^}]*display:\s*flex/s);
  assert.match(gl, /body\.mmg-page\s*\{[^}]*flex-direction:\s*column/s);
  assert.match(gl, /body\.mmg-page > main \{[^}]*flex:\s*1 0 auto/s);
  assert.match(gl, /body\.mmg-page > \.mm-footer \{[^}]*margin-top:\s*auto/s);
});

test("SW：CORE 最小外壳 + 缓存优先/后台更新 + main 注册 v166", () => {
  const sw = read("sw.js");
  assert.match(sw, /const CACHE_NAME = "maomao-v166"/);
  const core = /CORE_ASSETS = \[([\s\S]*?)\n\];/.exec(sw)[1];
  const items = [...core.matchAll(/^\s*"([^"]+)"/gm)].map((m) => m[1]);
  assert.ok(items.length >= 20 && items.length <= 40, "CORE 项数 20–40，实际 " + items.length);
  const allowedIcons = new Set(["/assets/icons/icon-tool-honeypot.png", "/assets/icons/icon-ui-index.png"]);
  assert.ok(!items.some((u) => u.startsWith("/assets/") && !allowedIcons.has(u)), "CORE 除本轮补画的 2 枚站点图标外不预缓存 /assets/");
  assert.ok(!items.some((u) => u.startsWith("/games/") && !u.startsWith("/games/game-registry.js") && !u.startsWith("/games/game-template.") && !u.startsWith("/games/game-buttons.css") && !u.startsWith("/games/xiangqi-ai.js")), "CORE 只保留模板/注册表/按钮共享文件与象棋 AI 引擎，不预缓存游戏页");
  for (const must of ["/games/game-template.css?v=3", "/games/game-buttons.css?v=3", "/games/xiangqi-ai.js?v=1", "/games/game-template.js?v=1", "/site-skeleton.css?v=1", "/js/site-skeleton.js?v=1", "/site-system.css?v=29", "/site-icons.css?v=4", "/site-config.js?v=11", "/site-shell.js?v=37", "/main.js?v=71"]) {
    assert.ok(items.includes(must), "CORE 缺 " + must);
  }
  assert.ok(!/setTimeout\([^)]*1200/.test(sw), "导航不再固定 1.2s 竞速");
  assert.match(sw, /caches\.match\(req\)|caches\.match\([^)]*\)/, "导航先查缓存");
  assert.match(read("main.js"), /navigator\.serviceWorker\.register\("\/sw\.js\?v=166"/);
});

test("公告/visit-log/Firebase 懒加载与骨架接入", () => {
  const shell = read("site-shell.js");
  assert.match(shell, /AbortController/, "公告需要超时");
  assert.match(shell, /2500/, "公告超时 2.5s");
  assert.match(shell, /mm_ann_cache_v1/, "公告本地缓存");
  const cfg = read("site-config.js");
  assert.match(cfg, /visit-log\.js\?v=2/);
  assert.match(cfg, /mm-transitions\.js\?v=5/);
  assert.match(cfg, /loadScriptOnce|sdkPromise/, "Firebase 单例/去重");
  assert.match(read("visit-log.js"), /AbortController|8000|requestIdleCallback|addEventListener\("load"/);
  assert.ok(fs.existsSync(path.join(ROOT, "site-skeleton.css")));
  assert.ok(fs.existsSync(path.join(ROOT, "js/site-skeleton.js")));
  for (const f of ["index.html", "games.html", "games/ranking.html", "blog/index.html"]) {
    assert.match(read(f), /mm-skel|blog-skeleton/, f + " 首屏内联骨架");
  }
});

test("共享资源版本与引用一致（页面引用 = 当前版本；旧 v 号不再出现）", () => {
  const versions = {
    "site-system.css": 29, "site-config.js": 11, "site-shell.js": 37, "game-layout.css": 5,
    "online-client.js": 7, "mm-transitions.js": 5, "visit-log.js": 2, "main.js": 71, "passkey-client.js": 1,
    "game-registry.js": 1, "game-template.css": 3, "game-template.js": 1,
    "game-buttons.css": 3, "site-icons.css": 4,
    "site-skeleton.css": 1, "js/site-skeleton.js": 1, "report.js": 8, "site-pages.css": 23,
  };
  for (const [file, v] of Object.entries(versions)) {
    const base = file.split("/").pop();
    const pat = new RegExp(base.replace(/\./g, "\\.") + "\\?v=(\\d+)", "g");
    // 遍历仓库（忽略 .git/node_modules/audit/docs 历史说明）
    let seen = false;
    const walk = (d) => {
      for (const ent of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
        if (["node_modules", ".git"].includes(ent.name)) continue;
        const rel = path.join(d, ent.name);
        if (ent.isDirectory()) {
          if (["docs", "audit"].includes(ent.name)) continue;
          if (rel === "owner" || rel === "games/td/source" || rel === "old-admin") continue; // 独立旧脚本/归档：owner/visit-log.js?v=5 是另一份文件
          walk(rel);
        } else if (/\.(html|js)$/.test(ent.name)) {
          if (rel === "sw.js" || rel === "main.js") continue; // SW CORE 版本由上一测试逐项核对；main.js 含历史注释
          const t = read(rel);
          let m;
          while ((m = pat.exec(t))) {
            seen = true;
            assert.equal(Number(m[1]), v, `${rel} 引用 ${base}?v=${m[1]}，应为 v=${v}`);
          }
        }
      }
    };
    walk(".");
    assert.ok(seen, `${base} 应至少被引用一次`);
  }
  // 模板/骨架资源必须存在
  for (const f of ["games/game-template.css", "games/game-template.js", "site-skeleton.css", "js/site-skeleton.js"]) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + " 存在");
  }
});
