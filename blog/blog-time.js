/* ============================================================================
 * 文件：blog/blog-time.js —— 博客时间与阅读时长的唯一规则（2026-12-24）
 * 用法：浏览器里先引入本文件，用 window.BlogTime；Node 构建脚本用 require 引入本文件。
 * 数据约定（详细说明见 blog/README.md）：
 *   · 日期只有一天：YYYY-MM-DD（旧数据兼容；排序/时间线按北京时间当天 00:00 处理，页面仍只显示日期）
 *   · 带时间：YYYY-MM-DDTHH:mm（北京时间 Asia/Shanghai，无时区后缀，新数据都用这个格式）
 *   · 也接受 YYYY-MM-DD HH:mm、带秒、带 Z/±08:00 的 ISO 写法；带时区的会换算成北京时间保存/展示。
 * 为什么集中在这里：列表、文章页、站长中心、构建脚本、RSS/JSON-LD 必须用同一套解析，
 *   否则会出现“列表显示一天、文章页显示另一天”“排序和显示不一致”的问题。
 * 阅读时长：中文按字数 / 400 字每分钟，英文等拉丁文字按词 / 200 词每分钟；
 *   最小 1 分钟、封顶 999 分钟；代码围栏和 Markdown 记号不算字数，代码内容仍算正文。
 * ========================================================================== */
/* 加载方式与修改注意（补充说明）：
 *   · 浏览器：blog/index.html、静态文章页和 owner/index.html 用 script 标签加载，得到全局 window.BlogTime。
 *   · Node：scripts/build-blog.mjs 用 require("../blog/blog-time.js") 加载同一份实现，生成列表时间、RSS、JSON-LD。
 *   · 依赖：不读写 DOM、不读 localStorage、不发网络请求，只用 Date 与字符串方法，所以浏览器和 Node 通用。
 *   · 主要流程：parse() 是唯一入口，先把各种输入归一化成北京时间字段，再派生出 label/iso/ms/value；
 *     展示、排序、表单回填、阅读时长都调用它，改规则只需改这一处。
 *   · 修改注意：规则变动后要同时检查博客列表、静态/动态文章页、站长中心、构建脚本、RSS 与 JSON-LD，
 *     并按仓库惯例递增引用页的 ?v= 与 sw.js 的 CACHE_NAME。
 *   · 下一行是 UMD 包装：一种让同一份 JS 在浏览器（挂到 window）和 Node（module.exports）都能用的写法。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BlogTime = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000; // 北京时间固定 UTC+8（中国不实行夏令时）

  /**
   * 把 1 位数字补成 2 位字符串（日期/时间展示用）。
   * @param {number} n 要补零的整数（0–99）
   * @returns {string} 例如 3 → "03"，12 → "12"；纯函数，无副作用。
   */
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // 把一个毫秒时间戳换算成北京时间的年月日时分（用 UTC getter + 加 8 小时，避免设备时区影响）
  /**
   * 把毫秒时间戳拆成北京时间的年月日时分秒。
   * 做法是把时间戳加 8 小时后再用 getUTC* 读取，所以无论访客电脑设在哪个时区，得到的都是北京时间。
   * @param {number} ms 自 1970-01-01T00:00:00Z 起的毫秒数
   * @returns {{y:number,mo:number,d:number,hh:number,mi:number,ss:number}} 北京时间各字段（mo 为 1–12）
   */
  function partsFromMs(ms) {
    var d = new Date(ms + SHANGHAI_OFFSET_MS);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mi: d.getUTCMinutes(), ss: d.getUTCSeconds() };
  }

  /**
   * @param {string|number|null|undefined} value 待解析的日期文本；null、undefined、空串都按空值处理
   * 解析博客日期。返回值：
   * { ok, hasTime, date:'YYYY-MM-DD', time:'HH:mm'|'', value:'YYYY-MM-DD'或'YYYY-MM-DDTHH:mm',
   *   label:'YYYY-MM-DD HH:mm' 或 'YYYY-MM-DD', iso:含 +08:00 的 ISO, ms:毫秒时间戳 }
   * 解析失败返回 null。旧数据 "2026-12-24" 的 hasTime=false、ms 按北京时间 00:00。
   */
  function parse(value) {
    var s = String(value == null ? "" : value).trim();
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
    if (!m) return null;
    // 正则各捕获组：1 年、2 月、3 日；可选的 4 时、5 分、6 秒（日期与时间之间用 T 或空格）；7 是可选的时区（Z 或 ±HH:mm）。
    // 只接受补零的固定格式，避免不同浏览器的 Date 解析器各说各话；匹配不上就直接返回 null 表示无效。
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    var hh = m[4] !== undefined ? parseInt(m[4], 10) : null;
    var mi = m[5] !== undefined ? parseInt(m[5], 10) : 0;
    var ss = m[6] !== undefined ? parseInt(m[6], 10) : 0;
    var tz = m[7] || "";
    // 先做范围检查（时 0–23、分秒 0–59），再用「UTC 回环」校验日期真实存在：
    // 例如 2026-02-31 会被 Date 自动滚到 3 月，回读的年月日对不上就判无效，避免写入不存在的日期。
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || (hh !== null && (hh > 23 || mi > 59 || ss > 59))) return null;
    var check = new Date(Date.UTC(y, mo - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
    // 没有时分却带时区（如 "2026-12-24Z"）在语义上不成立，一律判为无效。
    if (hh === null && tz) return null; // "2026-12-24Z" 这种没有时间却带时区的值不接受
    var ms, local, hasTime;
    if (hh === null) {
      // 只有日期：旧数据。按北京时间当天 00:00（UTC 前一天 16:00）参与排序；展示仍只用日期。
      ms = Date.UTC(y, mo - 1, d) - SHANGHAI_OFFSET_MS;
      local = { y: y, mo: mo, d: d, hh: 0, mi: 0 };
      hasTime = false;
    } else {
      hasTime = true;
      // 情况 A：带时区。先把 ±HHmm 规范成 ±HH:mm（Date.parse 认识的形式），按绝对时刻解析，
      // 再用 partsFromMs 换算回北京时间；例如带 +09:00 的值可能落到北京时间的另一天。
      if (tz) {
        // 带 Z 或 ±HH:mm 的 ISO：按绝对时刻解析，再换算成北京时间
        var z = tz === "Z" ? "Z" : (tz.length === 5 ? tz.slice(0, 3) + ":" + tz.slice(3) : tz);
        ms = Date.parse(y + "-" + pad(mo) + "-" + pad(d) + "T" + pad(hh) + ":" + pad(mi) + ":" + pad(ss) + z);
        if (isNaN(ms)) return null;
        local = partsFromMs(ms);
      } else {
        // 无时区：明确按北京时间解释（与站长 datetime-local 的输入一致）
        ms = Date.UTC(y, mo - 1, d, hh, mi, ss) - SHANGHAI_OFFSET_MS;
        local = { y: y, mo: mo, d: d, hh: hh, mi: mi };
      }
    }
    // 统一输出：date 是北京日期；time 仅当原值带时间时非空；value 给 Firestore 与日期控件，
    // label 给人看，iso 给 time 标签的 datetime 属性（旧 date-only 文章补 00:00:00，时区固定 +08:00）。
    var date = local.y + "-" + pad(local.mo) + "-" + pad(local.d);
    var time = hasTime ? pad(local.hh) + ":" + pad(local.mi) : "";
    var value = hasTime ? date + "T" + time : date;
    return {
      ok: true, hasTime: hasTime, date: date, time: time, value: value, ms: ms,
      label: hasTime ? date + " " + time : date,
      iso: date + "T" + (hasTime ? time + ":00" : "00:00:00") + "+08:00"
    };
  }

  // 以下都是给页面/构建脚本直接调用的小工具，全部走同一个 parse()
  /**
   * 取毫秒时间戳，用于排序/生成 RSS 日期。
   * @param {string} value 日期文本
   * @returns {number} 毫秒数；空值或无法解析时返回 0（排序当作最旧），不抛异常。
   */
  function parseMs(value) { var p = parse(value); return p ? p.ms : 0; }
  /**
   * 生成给读者看的日期文本。
   * @param {string} value 日期文本
   * @returns {string} 有时间为 YYYY-MM-DD HH:mm，旧 date-only 只有 YYYY-MM-DD；
   *   解析失败时原样返回输入文本（空值返回空串），保持旧数据可见而不是显示 1970。
   */
  function label(value) { var p = parse(value); return p ? p.label : String(value == null ? "" : value); }
  /**
   * 生成带 +08:00 的 ISO 时间，写入 time 标签的 datetime 属性供 SEO/读屏使用。
   * @param {string} value 日期文本
   * @returns {string} 例如 2026-12-24T03:12:00+08:00；解析失败返回空字符串。
   */
  function iso(value) { var p = parse(value); return p ? p.iso : ""; }

  // 站长中心 datetime-local 的值：旧 date-only 打开编辑时显示当天 00:00（用户保存后才会带上时间）
  // @param {string} value 日期文本；@returns {string} 可直接赋给 datetime-local 输入框的值：
  //   有时间的保持 HH:mm，旧 date-only 补 T00:00（用户保存后才写回带时间的格式），无效输入返回空串。
  function toInputValue(value) { var p = parse(value); if (!p) return ""; return p.date + "T" + (p.hasTime ? p.time : "00:00"); }
  // datetime-local 保存前归一化为 "YYYY-MM-DDTHH:mm"；无效输入返回空字符串（由调用方提示错误）
  // @param {string} value datetime-local 的值（无时区，按北京时间理解）
  // @returns {string} 归一化为 YYYY-MM-DDTHH:mm；无效输入返回空串，由调用方提示错误并阻止保存。
  function fromInputValue(value) { var p = parse(value); if (!p) return ""; return (p.hasTime ? p.value : p.date + "T00:00"); }
  // 新建文章的默认时间：当前北京时间（分钟级）
  /**
   * 新建文章的默认发布时间：此刻的北京时间，精确到分钟。
   * @returns {string} YYYY-MM-DDTHH:mm；每次调用都取当前时间，无副作用。
   */
  function nowInputValue() { var q = partsFromMs(Date.now()); return q.y + "-" + pad(q.mo) + "-" + pad(q.d) + "T" + pad(q.hh) + ":" + pad(q.mi); }

  // Firestore Timestamp（updatedAt 等）→ 北京时间 "YYYY-MM-DD HH:mm"；解析失败返回空字符串
  // @param {object|Date|number|string} ts Firestore 的 Timestamp（带 toDate()）、Date、毫秒数或日期文本
  // @returns {string} 北京时间 "YYYY-MM-DD HH:mm"；空值、无法解析或 toDate() 抛错时返回空串，不向页面抛异常。
  // 依次兼容四种输入：兼容版/模块版 SDK 的 Timestamp、JS Date、毫秒数、字符串（交给 parse）。
  function formatTimestamp(ts) {
    try {
      var ms = null;
      if (ts && typeof ts.toDate === "function") ms = ts.toDate().getTime();
      else if (ts instanceof Date) ms = ts.getTime();
      else if (typeof ts === "number") ms = ts;
      else if (typeof ts === "string") { var p = parse(ts); if (p) ms = p.ms; }
      if (ms == null || isNaN(ms)) return "";
      var q = partsFromMs(ms);
      return q.y + "-" + pad(q.mo) + "-" + pad(q.d) + " " + pad(q.hh) + ":" + pad(q.mi);
    } catch (e) { return ""; }
  }

  // 阅读时长：先去掉 Markdown 记号/链接地址/图片，再统计中文汉字数 + 拉丁词数；最小 1 分钟
  /**
   * 估算 Markdown 正文的阅读时长。
   * @param {string} content 文章正文（Markdown 原文）
   * @returns {number} 整数分钟：最少 1、最多 999；纯函数，不修改 DOM 或存储。
   * 统计前先剥掉 Markdown 记号、图片、链接地址、HTML 标签、URL、HTML 实体，围栏代码行只去掉标记而保留代码内容。
   */
  function readingMinutes(content) {
    var s = String(content == null ? "" : content).replace(/\r/g, "");
    s = s.replace(/^```[^\n]*$/gm, " ");            // 代码围栏行不算字数，但代码内容仍算正文
    s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");      // 图片不算阅读文字
    s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, " $1 ");  // 链接只保留链接文字
    s = s.replace(/<[^>]*>/g, " ");                   // 原始 HTML 标签不算字数
    s = s.replace(/https?:\/\/[^\s)]+/g, " ");        // URL 不算字数
    s = s.replace(/[#>*_`~|\[\]()!]/g, " ");          // Markdown 记号
    s = s.replace(/^\s*\d+\.\s+/gm, " ");             // 有序列表编号
    s = s.replace(/&[a-z]+;/gi, " ");                 // HTML 实体
    // 中文按 400 字/分钟、英文等拉丁文字按 200 词/分钟估算：汉字与拉丁词分别计数后相加，再四舍五入。
    // 下限 1 分钟保证极短文章不会显示“0 分钟”；上限 999 防止异常超长文本把卡片布局撑坏。
    // 拉丁词的匹配允许词中间带撇号或连字符（例如 don't、well-known），整段仍只算 1 个词。
    var cjk = (s.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    var latin = s.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, " ");
    var words = (latin.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length;
    return Math.min(999, Math.max(1, Math.round(cjk / 400 + words / 200)));
  }
  /**
   * 生成「阅读约 X 分钟」文案（博客卡片、文章页、站长中心字数提示共用同一口径）。
   * @param {string} content Markdown 正文
   * @returns {string} 例如「阅读约 3 分钟」
   */
  function readingLabel(content) { return "阅读约 " + readingMinutes(content) + " 分钟"; }

  // 合并列表的稳定排序：order='new' 新→旧，'old' 旧→新；时间相同固定按 slug 升序（与方向无关）。
  /**
   * Array.prototype.sort 用的比较函数：静态 + 动态文章合并排序时共用。
   * @param {{date?:string,slug?:string}} a 文章 A（至少有 date、slug）
   * @param {{date?:string,slug?:string}} b 文章 B
   * @param {"new"|"old"|string} order "old" 为旧→新，其余值（默认 "new"）为新→旧
   * @returns {number} 负 / 0 / 正，分别表示 A 排在 B 前 / 同序 / 后；纯计算，无副作用。
   * 注意：时间相同时固定按 slug 升序，与 order 无关，保证来回切换排序时同时间文章不抖动。
   */
  function comparePosts(a, b, order) {
    var diff = parseMs(a && a.date) - parseMs(b && b.date); // 先按时间升序（旧→新）
    if (order !== "old") diff = -diff;                      // 默认 new：降序（新→旧）；old：升序
    if (diff === 0) diff = String((a && a.slug) || "").localeCompare(String((b && b.slug) || ""));
    return diff;
  }

  return { parse: parse, parseMs: parseMs, label: label, iso: iso, toInputValue: toInputValue, fromInputValue: fromInputValue, nowInputValue: nowInputValue, formatTimestamp: formatTimestamp, readingMinutes: readingMinutes, readingLabel: readingLabel, comparePosts: comparePosts };
});
