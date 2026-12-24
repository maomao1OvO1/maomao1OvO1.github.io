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
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BlogTime = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000; // 北京时间固定 UTC+8（中国不实行夏令时）

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // 把一个毫秒时间戳换算成北京时间的年月日时分（用 UTC getter + 加 8 小时，避免设备时区影响）
  function partsFromMs(ms) {
    var d = new Date(ms + SHANGHAI_OFFSET_MS);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mi: d.getUTCMinutes(), ss: d.getUTCSeconds() };
  }

  /**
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
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    var hh = m[4] !== undefined ? parseInt(m[4], 10) : null;
    var mi = m[5] !== undefined ? parseInt(m[5], 10) : 0;
    var ss = m[6] !== undefined ? parseInt(m[6], 10) : 0;
    var tz = m[7] || "";
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || (hh !== null && (hh > 23 || mi > 59 || ss > 59))) return null;
    var check = new Date(Date.UTC(y, mo - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
    if (hh === null && tz) return null; // "2026-12-24Z" 这种没有时间却带时区的值不接受
    var ms, local, hasTime;
    if (hh === null) {
      // 只有日期：旧数据。按北京时间当天 00:00（UTC 前一天 16:00）参与排序；展示仍只用日期。
      ms = Date.UTC(y, mo - 1, d) - SHANGHAI_OFFSET_MS;
      local = { y: y, mo: mo, d: d, hh: 0, mi: 0 };
      hasTime = false;
    } else {
      hasTime = true;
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
  function parseMs(value) { var p = parse(value); return p ? p.ms : 0; }
  function label(value) { var p = parse(value); return p ? p.label : String(value == null ? "" : value); }
  function iso(value) { var p = parse(value); return p ? p.iso : ""; }

  // 站长中心 datetime-local 的值：旧 date-only 打开编辑时显示当天 00:00（用户保存后才会带上时间）
  function toInputValue(value) { var p = parse(value); if (!p) return ""; return p.date + "T" + (p.hasTime ? p.time : "00:00"); }
  // datetime-local 保存前归一化为 "YYYY-MM-DDTHH:mm"；无效输入返回空字符串（由调用方提示错误）
  function fromInputValue(value) { var p = parse(value); if (!p) return ""; return (p.hasTime ? p.value : p.date + "T00:00"); }
  // 新建文章的默认时间：当前北京时间（分钟级）
  function nowInputValue() { var q = partsFromMs(Date.now()); return q.y + "-" + pad(q.mo) + "-" + pad(q.d) + "T" + pad(q.hh) + ":" + pad(q.mi); }

  // Firestore Timestamp（updatedAt 等）→ 北京时间 "YYYY-MM-DD HH:mm"；解析失败返回空字符串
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
    var cjk = (s.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
    var latin = s.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, " ");
    var words = (latin.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length;
    return Math.min(999, Math.max(1, Math.round(cjk / 400 + words / 200)));
  }
  function readingLabel(content) { return "阅读约 " + readingMinutes(content) + " 分钟"; }

  // 合并列表的稳定排序：order='new' 新→旧，'old' 旧→新；时间相同固定按 slug 升序（与方向无关）。
  function comparePosts(a, b, order) {
    var diff = parseMs(a && a.date) - parseMs(b && b.date); // 先按时间升序（旧→新）
    if (order !== "old") diff = -diff;                      // 默认 new：降序（新→旧）；old：升序
    if (diff === 0) diff = String((a && a.slug) || "").localeCompare(String((b && b.slug) || ""));
    return diff;
  }

  return { parse: parse, parseMs: parseMs, label: label, iso: iso, toInputValue: toInputValue, fromInputValue: fromInputValue, nowInputValue: nowInputValue, formatTimestamp: formatTimestamp, readingMinutes: readingMinutes, readingLabel: readingLabel, comparePosts: comparePosts };
});
