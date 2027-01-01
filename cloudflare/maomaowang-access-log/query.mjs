#!/usr/bin/env node
/**
 * 文件：cloudflare/maomaowang-access-log/query.mjs
 * 仅站长在本地运行的只读查询脚本：查询 maomaowang.top 全量请求日志数据集（Analytics Engine SQL API）。
 * 依赖：Node.js 20+（内置 fetch / fs）、同目录 schema.mjs；凭据只从环境变量读取，不写入代码和命令行参数。
 * 环境变量：CLOUDFLARE_API_TOKEN（必需，只读权限即可）或 CLOUDFLARE_API_TOKEN_FILE（可选，指向本机私有文件）；
 *           CLOUDFLARE_ACCOUNT_ID（可选；未设置时用 token 调 /zones?name=maomaowang.top 解析账号）；
 *           CF_ACCESS_LOG_DATASET（可选，默认 schema.mjs 的 DATASET_NAME）。
 * 主流程：解析筛选条件 → 拼装只读 SQL（时间倒序、分页）→ POST Analytics Engine SQL API → 打印表格或 JSON。
 * 安全：脚本只访问 api.cloudflare.com，不访问站点的任何路径，因此查询行为不会被 Worker 记入访问日志。
 * 修改注意：字段别名与 schema.mjs 的 BLOB_FIELDS / DOUBLE_FIELDS 必须对应；不要把 token、账号 ID、Zone ID 写进输出或提交到仓库。
 */

import fs from "node:fs";
import { DATASET_NAME, BLOB_FIELDS, DOUBLE_FIELDS } from "./schema.mjs";

const API_BASE = "https://api.cloudflare.com/client/v4";
const ZONE_NAME = "maomaowang.top";
const DEFAULT_HOURS = 24;
const MAX_LIMIT = 500;
const MAX_FILTER_LENGTH = 200;

/** 打印用法；不访问网络。 */
function printHelp() {
  console.log([
    "maomaowang.top 全量请求日志查询（只读，仅站长本地使用）",
    "",
    "用法：node cloudflare/maomaowang-access-log/query.mjs [选项]",
    "",
    "筛选（可组合，均为精确/子串匹配）：",
    "  --ip <地址>          按客户端 IP 精确筛选（blob8）",
    "  --path <子串>        按路径子串筛选（blob6）",
    "  --ua <子串>          按 User-Agent 子串筛选（blob14，区分大小写）",
    "  --status <数字>      按响应状态码精确筛选（0 表示回源失败）",
    "  --method <方法>      按 HTTP 方法筛选（GET/POST/HEAD/OPTIONS 等）",
    "  --country <代码>     按国家/地区代码筛选（如 CN、US）",
    "  --tag <标签>         按 tags 包含的标签筛选（page/asset/api/bot/no-ua/redirect 等）",
    "",
    "时间与分页：",
    "  --hours <小时>       最近 N 小时（默认 24；与 --since 同时给出时以 --since 为准）",
    "  --since <时间>       起始时间（含）：ISO 8601 或 Unix 毫秒时间戳",
    "  --until <时间>       结束时间（含）：ISO 8601 或 Unix 毫秒时间戳（默认当前时间）",
    "  --limit <条数>       每页条数（默认 50，范围 1-500）",
    "  --offset <条数>      分页偏移（默认 0）",
    "",
    "输出：",
    "  --json               输出 JSON（含筛选条件、分页信息与数据行），便于脚本处理",
    "  --help               显示本帮助",
    "",
    "环境变量：",
    "  CLOUDFLARE_API_TOKEN        必需；具备读取 Analytics Engine 查询权限的 API Token",
    "  CLOUDFLARE_API_TOKEN_FILE   可选；从本机私有文件读取 Token（与上一个变量二选一，文件不得提交到仓库）",
    "  CLOUDFLARE_ACCOUNT_ID       可选；未设置时用 Token 通过 zone 名称解析账号",
    "  CF_ACCESS_LOG_DATASET       可选；默认 " + DATASET_NAME,
    "",
    "说明：日志保存在 Cloudflare Analytics Engine，官方保留约三个月，非永久归档；",
    "      数据库启用自适应采样，正常流量不会触发，但若某行 sample_interval > 1 会在输出中提示。",
  ].join("\n"));
}

/**
 * 读取命令行参数并校验取值范围。
 * @param {string[]} argv process.argv.slice(2)。
 * @returns {object} 解析后的选项对象。
 */
function parseArgs(argv) {
  const opts = {
    ip: "", path: "", ua: "", status: null, method: "", country: "", tag: "",
    hours: DEFAULT_HOURS, since: null, until: null, limit: 50, offset: 0, json: false, help: false,
  };
  const needValue = (index, name) => {
    if (index + 1 >= argv.length) throw new Error(name + " 缺少参数值");
    return argv[index + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--help": case "-h": opts.help = true; break;
      case "--json": opts.json = true; break;
      case "--ip": opts.ip = needValue(i, arg); i += 1; break;
      case "--path": opts.path = needValue(i, arg); i += 1; break;
      case "--ua": opts.ua = needValue(i, arg); i += 1; break;
      case "--method": opts.method = needValue(i, arg).toUpperCase(); i += 1; break;
      case "--country": opts.country = needValue(i, arg).toUpperCase(); i += 1; break;
      case "--tag": opts.tag = needValue(i, arg); i += 1; break;
      case "--status": {
        const raw = needValue(i, arg); i += 1;
        if (!/^\d{1,3}$/.test(raw)) throw new Error("--status 必须是 0-599 的整数");
        opts.status = Number(raw);
        if (opts.status > 599) throw new Error("--status 必须是 0-599 的整数");
        break;
      }
      case "--hours": {
        const raw = needValue(i, arg); i += 1;
        const n = Number(raw);
        if (!Number.isFinite(n) || n <= 0 || n > 24 * 90) throw new Error("--hours 必须是大于 0 且不超过 2160 的数字");
        opts.hours = n;
        break;
      }
      case "--since": opts.since = needValue(i, arg); i += 1; break;
      case "--until": opts.until = needValue(i, arg); i += 1; break;
      case "--limit": {
        const raw = needValue(i, arg); i += 1;
        if (!/^\d+$/.test(raw)) throw new Error("--limit 必须是正整数");
        opts.limit = Number(raw);
        if (opts.limit < 1 || opts.limit > MAX_LIMIT) throw new Error("--limit 必须在 1-" + MAX_LIMIT + " 之间");
        break;
      }
      case "--offset": {
        const raw = needValue(i, arg); i += 1;
        if (!/^\d+$/.test(raw)) throw new Error("--offset 必须是非负整数");
        opts.offset = Number(raw);
        break;
      }
      default:
        throw new Error("未知参数：" + arg + "（使用 --help 查看用法）");
    }
  }
  for (const [name, value] of [["--ip", opts.ip], ["--path", opts.path], ["--ua", opts.ua], ["--method", opts.method], ["--country", opts.country], ["--tag", opts.tag]]) {
    if (value.length > MAX_FILTER_LENGTH) throw new Error(name + " 过长（最多 " + MAX_FILTER_LENGTH + " 个字符）");
  }
  return opts;
}

/**
 * 解析时间参数：接受 ISO 8601 字符串或 Unix 毫秒时间戳，返回毫秒数。
 * @param {string|number} value 时间参数。
 * @returns {number} 毫秒时间戳；非法时抛错。
 */
function parseTime(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("时间参数无效");
    return Math.floor(value);
  }
  const text = String(value).trim();
  if (/^\d{10,16}$/.test(text)) return Number(text);
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) throw new Error("时间格式无效（需 ISO 8601 或毫秒时间戳）：" + text);
  return ms;
}

/**
 * 校验 SQL 字符串筛选值。Analytics Engine SQL 不支持字符串字面量中出现单引号或反斜杠，
 * 因此这里直接拒绝这两类字符与控制字符，避免拼出非法 SQL（也避免注入风险）。
 * @param {string} value 原始筛选值。
 * @returns {string} 可安全放入单引号字面量的内容。
 */
function sqlString(value) {
  const text = String(value);
  if (/['\\\u0000-\u001f]/.test(text)) {
    throw new Error("筛选值不能包含英文单引号、反斜杠或控制字符");
  }
  return text;
}

/**
 * 构造只读 SQL。列别名取自 schema.mjs，筛选均使用参数化后的常量片段（数字经校验、字符串经转义）。
 * @param {object} opts parseArgs 的返回值，sinceMs/untilMs 已解析。
 * @param {number} sinceMs 起始毫秒。
 * @param {number} untilMs 结束毫秒。
 * @returns {string} Analytics Engine SQL 语句。
 */
export function buildSql(opts, sinceMs, untilMs) {
  const dataset = (process.env.CF_ACCESS_LOG_DATASET || DATASET_NAME).trim();
  if (!/^[A-Za-z0-9_]+$/.test(dataset)) throw new Error("CF_ACCESS_LOG_DATASET 含非法字符");
  const columns = [
    "timestamp AS event_timestamp",
    "_sample_interval AS sample_interval",
    ...BLOB_FIELDS.map((name, index) => `blob${index + 1} AS ${name}`),
    ...DOUBLE_FIELDS.map((name, index) => `double${index + 1} AS ${name}`),
  ];
  const where = ["double4 >= " + Math.trunc(sinceMs), "double4 <= " + Math.trunc(untilMs)];
  if (opts.ip) where.push("blob8 = '" + sqlString(opts.ip) + "'");
  // Analytics Engine SQL 的 position 采用标准写法 position(子串 IN 列)；且排序需使用 SELECT 里的别名 ts_ms。
  if (opts.path) where.push("position('" + sqlString(opts.path) + "' IN blob6) > 0");
  if (opts.ua) where.push("position('" + sqlString(opts.ua) + "' IN blob14) > 0");
  if (opts.status !== null) where.push("double1 = " + Math.trunc(opts.status));
  if (opts.method) where.push("blob4 = '" + sqlString(opts.method) + "'");
  if (opts.country) where.push("blob9 = '" + sqlString(opts.country) + "'");
  if (opts.tag) where.push("position('" + sqlString(opts.tag) + "' IN blob20) > 0");
  return "SELECT " + columns.join(", ") + " FROM " + dataset +
    " WHERE " + where.join(" AND ") +
    " ORDER BY ts_ms DESC LIMIT " + Math.trunc(opts.limit + 1) + " OFFSET " + Math.trunc(opts.offset);
}

/**
 * 从环境变量或私有文件读取 API Token（只放内存，不打印）。
 * @returns {string} Token；缺失时抛错。
 */
function readToken() {
  if (process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_API_TOKEN.trim()) return process.env.CLOUDFLARE_API_TOKEN.trim();
  const tokenFile = process.env.CLOUDFLARE_API_TOKEN_FILE;
  if (tokenFile) {
    try {
      return fs.readFileSync(tokenFile, "utf8").trim();
    } catch (error) {
      throw new Error("无法读取 CLOUDFLARE_API_TOKEN_FILE 指向的文件");
    }
  }
  throw new Error("缺少 CLOUDFLARE_API_TOKEN（或 CLOUDFLARE_API_TOKEN_FILE）；请设置环境变量后重试");
}

/**
 * 解析 Cloudflare 账号 ID：优先使用 CLOUDFLARE_ACCOUNT_ID，否则用 token 按 zone 名称查询。
 * 账号 ID 只在内存中使用，不打印。
 * @param {string} token API Token。
 * @returns {Promise<string>} 账号 ID。
 */
async function resolveAccountId(token) {
  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_ACCOUNT_ID.trim()) return process.env.CLOUDFLARE_ACCOUNT_ID.trim();
  const response = await fetch(API_BASE + "/zones?name=" + encodeURIComponent(ZONE_NAME), {
    headers: { "Authorization": "Bearer " + token, "Accept": "application/json" },
  });
  let data = null;
  try { data = await response.json(); } catch (error) { data = null; }
  if (!response.ok || !data || !data.success) {
    const message = data && data.errors ? data.errors.map((e) => e.message).join("; ") : ("HTTP " + response.status);
    throw new Error("无法解析 Cloudflare 账号（需 Zone:Read 或直接设置 CLOUDFLARE_ACCOUNT_ID）：" + message);
  }
  const zone = data.result && data.result[0];
  const accountId = zone && zone.account && zone.account.id;
  if (!accountId) throw new Error("未找到 maomaowang.top 对应的账号，请设置 CLOUDFLARE_ACCOUNT_ID");
  return accountId;
}

/**
 * 调用 Analytics Engine SQL API（只读查询），返回行数组。
 * @param {string} token API Token。
 * @param {string} accountId 账号 ID。
 * @param {string} sql 已构造好的 SQL。
 * @returns {Promise<Array<object>>} 查询结果行。
 */
async function runQuery(token, accountId, sql) {
  const response = await fetch(API_BASE + "/accounts/" + encodeURIComponent(accountId) + "/analytics_engine/sql", {
    method: "POST",
    headers: { "Authorization": "Bearer " + token, "Content-Type": "text/plain; charset=utf-8" },
    body: sql,
  });
  let data = null;
  try { data = await response.json(); } catch (error) { data = null; }
  if (!response.ok || !data || data.errors) {
    const errors = data && data.errors ? data.errors.map((e) => (e.code || "") + " " + (e.message || "")).join("; ") : ("HTTP " + response.status);
    throw new Error("Analytics Engine 查询失败：" + errors);
  }
  return Array.isArray(data.data) ? data.data : [];
}

/** 将一行结果整理为表格显示的紧凑文本；只用于终端阅读，不落盘。 */
function formatRow(row) {
  const target = (row.host || "") + (row.path || "") + (row.query ? "?" + row.query : "");
  const ua = row.ua ? row.ua.replace(/\s+/g, " ").slice(0, 90) : "";
  return [
    row.ts_iso || "",
    String(row.status ?? ""),
    String(row.duration_ms ?? "") + "ms",
    (row.method || "") + " " + target,
    "ip=" + (row.ip || ""),
    "geo=" + [row.country, row.region_city].filter(Boolean).join("/"),
    "asn=" + [row.asn, row.as_organization].filter(Boolean).join(" "),
    "colo=" + (row.colo || "") + " proto=" + (row.http_protocol || ""),
    "cache=" + (row.cache_status || "-") + " redirect=" + (row.is_redirect || 0) + " tags=" + (row.tags || ""),
    "ray=" + (row.cf_ray || ""),
    "ua=" + ua,
    "referer=" + (row.referer || "") + " accept=" + (row.accept || "") + " lang=" + (row.accept_language || "") + " sec-fetch=" + (row.sec_fetch || ""),
  ].join(" | ");
}

/** 主流程：解析参数、读取凭据、执行查询并输出；错误只输出简洁信息，不打印 token 或账号 ID。 */
async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (error) { console.error("参数错误：" + error.message); process.exitCode = 2; return; }
  if (opts.help) { printHelp(); return; }
  const now = Date.now();
  let sinceMs;
  let untilMs;
  try {
    const hourMode = opts.since === null;
    sinceMs = hourMode ? now - opts.hours * 3600 * 1000 : parseTime(opts.since);
    untilMs = opts.until === null ? now : parseTime(opts.until);
    if (sinceMs > untilMs) throw new Error("--since 不能晚于 --until");
  } catch (error) { console.error("时间参数错误：" + error.message); process.exitCode = 2; return; }
  let sql;
  try { sql = buildSql(opts, sinceMs, untilMs); } catch (error) { console.error("查询构造错误：" + error.message); process.exitCode = 2; return; }
  try {
    const token = readToken();
    const accountId = await resolveAccountId(token);
    const rows = await runQuery(token, accountId, sql);
    const hasMore = rows.length > opts.limit;
    const page = hasMore ? rows.slice(0, opts.limit) : rows;
    const sampled = page.filter((row) => Number(row.sample_interval) > 1);
    if (opts.json) {
      console.log(JSON.stringify({
        dataset: process.env.CF_ACCESS_LOG_DATASET || DATASET_NAME,
        since: new Date(sinceMs).toISOString(),
        until: new Date(untilMs).toISOString(),
        offset: opts.offset,
        limit: opts.limit,
        hasMore,
        sampledRows: sampled.length,
        rows: page,
      }, null, 2));
    } else {
      console.log("数据集：" + (process.env.CF_ACCESS_LOG_DATASET || DATASET_NAME) + "；时间范围：" + new Date(sinceMs).toISOString() + " ~ " + new Date(untilMs).toISOString() + "；offset=" + opts.offset + " limit=" + opts.limit + "；本页 " + page.length + " 条" + (hasMore ? "（还有下一页）" : "（到尾）"));
      for (const row of page) console.log(formatRow(row));
      if (sampled.length > 0) console.log("注意：本页有 " + sampled.length + " 行的 _sample_interval > 1，说明查询命中了采样数据，不能当作逐条全量明细。");
      console.log("下一页：--offset " + (opts.offset + page.length) + (hasMore ? "" : "（当前已到末页）"));
    }
    if (hasMore === false && page.length === 0 && opts.offset > 0) {
      console.error("提示：当前 offset 没有返回数据，可能已超过结果末尾。");
    }
  } catch (error) {
    console.error(error && error.message ? error.message : "查询失败");
    process.exitCode = 1;
  }
}

main();
