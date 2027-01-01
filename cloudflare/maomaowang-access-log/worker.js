/**
 * 文件：cloudflare/maomaowang-access-log/worker.js
 * Cloudflare Worker：maomaowang.top 全路径请求日志采集（原样透传 + 异步写入 Analytics Engine）。
 * 加载方式：wrangler.toml 的 main 字段交给 Cloudflare Workers 运行时；路由仅挂 maomaowang.top/*。
 * 依赖：Analytics Engine 绑定 ACCESS_LOG（数据集 maomaowang_access_log）、全局 fetch/Headers/URL/TextEncoder。
 * 主流程：收到请求 → fetch(request, { redirect: "manual" }) 原样回源 → 返回源站响应 → ctx.waitUntil 异步写一条数据点。
 * 修改注意：不得读取或消费 request.body，不得记录 Cookie/Authorization/请求体/响应体；
 *           日志构建、绑定缺失、writeDataPoint 异常都必须隔离在响应之外；字段顺序与 schema.mjs、docs 文档保持一致。
 */

import { BLOB_FIELDS, DOUBLE_FIELDS, FIELD_LIMITS } from "./schema.mjs";

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder("utf-8");
const TRUNCATE_MARKER = "[TRUNCATED]";
const MAX_INDEX_BYTES = 96;

// 敏感参数名识别：只要参数名（解码后）包含这些片段就隐去其值。宁可多隐去，也不让 token/签名进入日志。
const SENSITIVE_KEY_RE = /(token|secret|passw|passwd|pwd|passcode|code|key|sig|sign|auth|session|cookie|credential|ticket|jwt)/i;

// 机器人类 UA 只用于打标签（tags=bot），不参与“是否记录”的判断；每条到达 Worker 的请求都会照常记录。
const BOT_UA_RE = /bot|crawler|spider|crawl|slurp|curl|wget|python|scrapy|httpx|aiohttp|go-http-client|okhttp|java\/|libwww|headless|phantom|selenium|playwright|puppeteer|postman|insomnia|node-fetch|undici|facebookexternalhit|embedly|whatsapp|telegrambot|discordbot|slackbot|bingpreview|applebot|petalbot|bytespider|gptbot|claudebot|anthropic-ai|ccbot|amazonbot|google-extended|perplexitybot|youbot|cohere-ai|meta-externalagent/i;

/**
 * 将字符串按 UTF-8 字节数截断；超出上限时保留前缀并追加截断标记。
 * @param {unknown} value 待处理的值（会转成字符串）。
 * @param {number} maxBytes 允许的最大 UTF-8 字节数。
 * @returns {string} 不超过 maxBytes 字节的字符串。
 */
function truncateUtf8(value, maxBytes) {
  const text = value == null ? "" : String(value);
  if (!text) return "";
  const bytes = UTF8_ENCODER.encode(text);
  if (bytes.length <= maxBytes) return text;
  if (maxBytes <= 0) return "";
  const markerBytes = UTF8_ENCODER.encode(TRUNCATE_MARKER).length;
  if (maxBytes <= markerBytes) return UTF8_DECODER.decode(bytes.subarray(0, maxBytes));
  const prefix = UTF8_DECODER.decode(bytes.subarray(0, maxBytes - markerBytes));
  return prefix + TRUNCATE_MARKER;
}

/**
 * 判断 query 参数名是否属于敏感项。
 * @param {string} rawKey 原始参数名（可能经过 URL 编码）。
 * @returns {boolean} 敏感返回 true。
 */
function isSensitiveKey(rawKey) {
  let decoded = String(rawKey || "");
  try {
    decoded = decodeURIComponent(decoded.replace(/\+/g, " "));
  } catch (error) {
    // 非法百分号编码按原样判断，避免解码异常中断日志构建。
  }
  // 去掉数组写法（key[]）并统一大小写；camelCase 中的大写字母前补分隔符不影响包含式匹配。
  return SENSITIVE_KEY_RE.test(decoded.replace(/\[\]$/, ""));
}

/**
 * 对原始 query 字符串脱敏：保留普通参数与原始编码，敏感参数仅保留参数名、值替换为 [REDACTED]。
 * @param {string} rawQuery 不带问号的原始 query。
 * @returns {string} 脱敏后的 query（未截断）。
 */
export function redactQuery(rawQuery) {
  const text = rawQuery == null ? "" : String(rawQuery);
  if (!text) return "";
  return text.split("&").map((pair) => {
    if (!pair) return pair;
    const equals = pair.indexOf("=");
    if (equals < 0) {
      return isSensitiveKey(pair) ? pair + "=[REDACTED]" : pair;
    }
    const rawKey = pair.slice(0, equals);
    return isSensitiveKey(rawKey) ? rawKey + "=[REDACTED]" : pair;
  }).join("&");
}

/**
 * 清洗 Referer：去掉 userinfo 与 hash，对 query 脱敏，并按上限截断。
 * @param {string} rawReferer 原始 Referer 请求头。
 * @returns {string} 可安全记录的 Referer；解析失败时退化为按原文脱敏并截断。
 */
export function sanitizeReferer(rawReferer) {
  const text = rawReferer == null ? "" : String(rawReferer);
  if (!text) return "";
  let output = text;
  try {
    const parsed = new URL(text);
    const query = parsed.search ? "?" + redactQuery(parsed.search.slice(1)) : "";
    // 使用 protocol + host + pathname 重建，丢弃 username/password（userinfo）与 hash（通常不发给服务端）。
    output = parsed.host
      ? parsed.protocol + "//" + parsed.host + parsed.pathname + query
      : parsed.protocol + parsed.pathname + query;
  } catch (error) {
    // 不是合法 URL 时只对 ? 之后的片段按 & 分隔做敏感项脱敏。
    const mark = text.indexOf("?");
    if (mark >= 0) {
      const hashMark = text.indexOf("#", mark);
      const end = hashMark < 0 ? text.length : hashMark;
      output = text.slice(0, mark + 1) + redactQuery(text.slice(mark + 1, end)) + text.slice(end);
    }
  }
  return truncateUtf8(output, FIELD_LIMITS.referer);
}

/**
 * 读取 Sec-Fetch-* 四个请求头并拼成一个字符串。
 * @param {Headers} headers 请求头。
 * @returns {string} 形如 dest=document;mode=navigate;site=same-origin;user=?1；没有这些头时返回空串。
 */
function readSecFetch(headers) {
  const pairs = [];
  const mapping = [
    ["sec-fetch-dest", "dest"],
    ["sec-fetch-mode", "mode"],
    ["sec-fetch-site", "site"],
    ["sec-fetch-user", "user"],
  ];
  for (const [header, shortName] of mapping) {
    const value = headers.get(header);
    if (value) pairs.push(shortName + "=" + value);
  }
  return truncateUtf8(pairs.join(";"), FIELD_LIMITS.sec_fetch);
}

/**
 * 为日志生成事后筛选标签；标签不参与采集门槛，任何命中路由的请求都会写日志。
 * @param {string} pathname 请求路径。
 * @param {string} ua User-Agent。
 * @param {number} status 响应状态码（回源失败为 0）。
 * @returns {string} 逗号分隔的标签串。
 */
export function classifyTags(pathname, ua, status) {
  const tags = [];
  const path = String(pathname || "");
  if (/^\/api(\/|$)/.test(path)) {
    tags.push("api");
  } else if (path === "/" || path.endsWith("/") || /\.(?:html?|xml)$/i.test(path)) {
    tags.push("page");
  } else if (/\.(?:js|mjs|css|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|mp3|mp4|webm|json|txt|webmanifest)$/i.test(path)) {
    tags.push("asset");
  } else {
    tags.push("other");
  }
  if (BOT_UA_RE.test(String(ua || ""))) tags.push("bot");
  if (!ua) tags.push("no-ua");
  if (Number(status) >= 300 && Number(status) < 400) tags.push("redirect");
  return tags.join(",");
}

/**
 * 把一次请求与响应折叠成 Analytics Engine 数据点。
 * @param {Request} request 原始请求；只读取 URL 与请求头，不读取请求体。
 * @param {Response|null} response 源站响应；回源抛错时为 null。
 * @param {{startedAt: number, finishedAt: number}} timing 请求开始与收到响应头的毫秒时间戳。
 * @returns {{indexes: string[], blobs: string[], doubles: number[]}} 可直接交给 writeDataPoint 的数据点。
 */
export function buildDataPoint(request, response, timing) {
  const startedAt = Number(timing && timing.startedAt) || 0;
  const finishedAt = Number(timing && timing.finishedAt) || startedAt;
  const url = new URL(request.url);
  const headers = request.headers;
  const cf = request.cf || {};
  const host = truncateUtf8(url.host || headers.get("host") || "", FIELD_LIMITS.host);
  const rawQuery = url.search ? url.search.slice(1) : "";
  const ua = headers.get("user-agent") || "";
  const status = response ? Number(response.status) || 0 : 0;
  const durationMs = Math.max(0, finishedAt - startedAt);
  const isRedirect = [301, 302, 303, 307, 308].includes(status) ? 1 : 0;
  const regionCity = truncateUtf8(
    [cf.region, cf.city].filter(Boolean).join(" / "),
    FIELD_LIMITS.region_city
  );
  const values = {
    ts_iso: new Date(startedAt).toISOString(),
    cf_ray: headers.get("cf-ray") || "",
    host,
    method: request.method || "GET",
    scheme: url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol,
    path: url.pathname,
    query: redactQuery(rawQuery),
    ip: headers.get("cf-connecting-ip") || "",
    country: cf.country || "",
    region_city: regionCity,
    as_organization: cf.asOrganization || "",
    colo: cf.colo || "",
    http_protocol: cf.httpProtocol || "",
    ua,
    accept: headers.get("accept") || "",
    accept_language: headers.get("accept-language") || "",
    referer: sanitizeReferer(headers.get("referer") || ""),
    sec_fetch: readSecFetch(headers),
    cache_status: response ? (response.headers.get("cf-cache-status") || "") : "",
    tags: classifyTags(url.pathname, ua, status),
  };
  const blobs = BLOB_FIELDS.map((field) => truncateUtf8(values[field], FIELD_LIMITS[field]));
  const doubles = DOUBLE_FIELDS.map((field) => {
    switch (field) {
      case "status": return status;
      case "duration_ms": return durationMs;
      case "is_redirect": return isRedirect;
      case "ts_ms": return startedAt;
      case "asn": return Number(cf.asn) || 0;
      default: return 0;
    }
  });
  const indexHost = truncateUtf8(host || "maomaowang.top", MAX_INDEX_BYTES);
  return { indexes: [indexHost], blobs, doubles };
}

/**
 * 把一条日志挂到 ctx.waitUntil 上异步写入 Analytics Engine。
 * 所有异常（绑定缺失、writeDataPoint 抛错、waitUntil 不可用或异常）都在内部吞掉，调用方的响应不受影响。
 * @param {object} env Worker 环境对象（含 ACCESS_LOG 绑定）。
 * @param {object} ctx Worker 执行上下文（含 waitUntil 方法）。
 * @param {object} point buildDataPoint 返回的数据点。
 * @returns {void} 无返回值。
 */
export function scheduleAccessLog(env, ctx, point) {
  const binding = env && env.ACCESS_LOG;
  if (!binding || typeof binding.writeDataPoint !== "function") return;
  let task;
  try {
    // 用微任务异步执行写入，确保响应先返回、写入在 waitUntil 的宽限期内完成。
    task = Promise.resolve().then(() => {
      try {
        binding.writeDataPoint(point);
      } catch (error) {
        // 写入失败（包括额度耗尽）时静默丢弃日志，不影响站点响应。
      }
    });
  } catch (error) {
    return;
  }
  try {
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(task);
  } catch (error) {
    // waitUntil 不可用时保持响应正常，放弃该条日志。
  }
}

export default {
  /**
   * 处理命中路由的全部 HTTP(S) 请求：原样回源并返回，同时异步记录一条日志。
   * @param {Request} request 客户端原始请求；不读取、不消费请求体。
   * @param {object} env Worker 环境对象。
   * @param {object} ctx Worker 执行上下文。
   * @returns {Promise<Response>} 源站原始响应对象；回源异常时原样抛出异常。
   */
  async fetch(request, env, ctx) {
    const startedAt = Date.now();
    let response = null;
    let failure = null;
    try {
      // redirect: "manual" 保证 3xx 响应原样返回；直接传递 request，保持 method/headers/body/query 不变。
      // 不启用 global_fetch_strictly_public：同区 fetch 默认直达源站，不会递归命中本 Worker 路由。
      response = await fetch(request, { redirect: "manual" });
    } catch (error) {
      failure = error;
    }
    const finishedAt = Date.now();
    try {
      const point = buildDataPoint(request, response, { startedAt, finishedAt });
      scheduleAccessLog(env, ctx, point);
    } catch (error) {
      // 日志构建失败不影响源站响应。
    }
    if (failure) throw failure;
    return response;
  },
};
