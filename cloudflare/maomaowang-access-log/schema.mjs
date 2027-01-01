/**
 * 文件：cloudflare/maomaowang-access-log/schema.mjs
 * 位置：Cloudflare Analytics Engine「全量请求日志」的数据点字段顺序表，Worker 与只读查询脚本共用。
 * 依赖：无外部依赖；被同目录 worker.js、query.mjs、worker.test.mjs 导入。
 * 主流程：writeDataPoint() 只接收位置数组，Analytics Engine 会自动生成 blob1..blob20、double1..double20；
 *         这里把顺序固定成一份命名清单，查询脚本据此把列名映射成可读字段，避免两端手写错位。
 * 修改注意：只允许在末尾追加字段；调整顺序必须同步改 wrangler.toml 注释、docs/cloudflare-access-log.md 字段表与查询脚本测试；
 *           Analytics Engine 每个数据点最多 20 个 blob、20 个 double、1 个 index，单个 blob 总量不超过 16KB。
 */

/** Analytics Engine 数据集名称；wrangler.toml 中 analytics_engine_datasets[].dataset 必须与它保持一致。 */
export const DATASET_NAME = "maomaowang_access_log";

/** blob 字段顺序：全部是字符串；索引从 1 开始对应 Analytics Engine 的 blob1..blob20。 */
export const BLOB_FIELDS = Object.freeze([
  "ts_iso",          // blob1  请求开始时间（UTC ISO 8601，带毫秒）
  "cf_ray",          // blob2  CF-Ray 请求标识
  "host",            // blob3  请求主机名
  "method",          // blob4  HTTP 方法
  "scheme",          // blob5  协议（http/https）
  "path",            // blob6  完整路径（不含 query）
  "query",           // blob7  脱敏后的 query（敏感参数值替换为 [REDACTED]）
  "ip",              // blob8  客户端 IP（CF-Connecting-IP）
  "country",         // blob9  国家/地区代码（CF 提供的国家代码）
  "region_city",     // blob10 省/州与城市（CF 提供的地区信息，可能为空）
  "as_organization", // blob11 ASN 归属组织名称
  "colo",            // blob12 Cloudflare 边缘节点代码
  "http_protocol",   // blob13 客户端到边缘的 HTTP 协议版本
  "ua",              // blob14 User-Agent 原文（超长时截断并标注）
  "accept",          // blob15 Accept 请求头
  "accept_language", // blob16 Accept-Language 请求头
  "referer",         // blob17 Referer（去 userinfo、脱敏 query、截断）
  "sec_fetch",       // blob18 Sec-Fetch-* 四个请求头拼接（有则记录）
  "cache_status",    // blob19 响应头 cf-cache-status
  "tags",            // blob20 事后筛选标签（page/asset/api/other、bot、no-ua、redirect）
]);

/** double 字段顺序：全部是数字；索引从 1 开始对应 Analytics Engine 的 double1..double5。 */
export const DOUBLE_FIELDS = Object.freeze([
  "status",      // double1 响应状态码；回源异常时为 0
  "duration_ms", // double2 从收到请求到收到响应头的耗时（毫秒）
  "is_redirect", // double3 是否 301/302/303/307/308 重定向（1 是，0 否）
  "ts_ms",       // double4 请求开始的 Unix 毫秒时间戳（用于精确时间倒序排序与范围过滤）
  "asn",         // double5 自治系统编号（数字，未知为 0）
]);

/** 各字符串字段的字节上限；所有上限之和小于 Analytics Engine 单点 16KB 的 blob 总量限制。 */
export const FIELD_LIMITS = Object.freeze({
  ts_iso: 24,
  cf_ray: 64,
  host: 253,
  method: 16,
  scheme: 8,
  path: 4096,
  query: 2048,
  ip: 64,
  country: 8,
  region_city: 256,
  as_organization: 256,
  colo: 16,
  http_protocol: 16,
  ua: 2048,
  accept: 1024,
  accept_language: 512,
  referer: 1024,
  sec_fetch: 256,
  cache_status: 32,
  tags: 128,
});
