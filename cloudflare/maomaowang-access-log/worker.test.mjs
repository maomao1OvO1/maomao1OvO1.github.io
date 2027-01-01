/**
 * 文件：cloudflare/maomaowang-access-log/worker.test.mjs
 * Worker 与查询脚本相关纯函数的离线单元测试（不联网、不写真实 Cloudflare、不修改线上数据）。
 * 运行：node --test cloudflare/maomaowang-access-log/worker.test.mjs
 * 依赖：worker.js、schema.mjs；用 mock 的全局 fetch 与假 Analytics Engine 绑定验证透传与日志隔离。
 * 修改注意：新增字段或修改脱敏/截断规则时同步补充断言；测试只验证行为，不记录任何真实凭据或业务日志。
 */

import test from "node:test";
import assert from "node:assert/strict";
import worker, { buildDataPoint, redactQuery, sanitizeReferer, classifyTags, scheduleAccessLog } from "./worker.js";
import { BLOB_FIELDS, DOUBLE_FIELDS, FIELD_LIMITS } from "./schema.mjs";

/** 把字符串按 UTF-8 字节数计数，用于断言截断后不超过字段上限。 */
const byteLength = (value) => new TextEncoder().encode(String(value)).length;

/** 构造一个不触发网络请求的请求外观对象（buildDataPoint 只需要 url/method/headers/cf）。 */
function makeRequestLike(overrides = {}) {
  const headers = new Headers(overrides.headers || {});
  return {
    url: overrides.url || "https://maomaowang.top/",
    method: overrides.method || "GET",
    headers,
    cf: overrides.cf || {},
  };
}

test("query 脱敏：token/key/code/签名等敏感参数隐去值，普通参数保留原始编码", () => {
  const input = "q=hello%20world&page=2&token=abc123&apiKey=xyz&access_token=t&verification_code=999&Signature=sig&password=p&ref=home&flag";
  const output = redactQuery(input);
  assert.match(output, /q=hello%20world/);
  assert.match(output, /page=2/);
  assert.match(output, /ref=home/);
  assert.doesNotMatch(output, /abc123|xyz|verification_code=999|sig|password=p/);
  assert.match(output, /token=\[REDACTED\]/);
  assert.match(output, /apiKey=\[REDACTED\]/);
  assert.match(output, /access_token=\[REDACTED\]/);
  assert.match(output, /verification_code=\[REDACTED\]/);
  assert.match(output, /Signature=\[REDACTED\]/);
  assert.match(output, /password=\[REDACTED\]/);
  assert.match(output, /&flag$/);
  assert.equal(redactQuery(""), "");
});

test("Referer 清洗：去掉 userinfo 与 hash，脱敏 query 并截断", () => {
  const clean = sanitizeReferer("https://user:pass@example.com/article?token=secret&id=7#section");
  assert.equal(clean, "https://example.com/article?token=[REDACTED]&id=7");
  assert.doesNotMatch(clean, /user|pass|secret|#section/);
  const long = sanitizeReferer("https://example.com/" + "a".repeat(4000) + "?token=hidden");
  assert.ok(byteLength(long) <= FIELD_LIMITS.referer, "Referer 截断后不得超过字段上限");
  assert.match(long, /\[TRUNCATED\]$/);
  assert.equal(sanitizeReferer(""), "");
});

test("标签只做事后筛选：page/asset/api/other、bot、no-ua、redirect", () => {
  assert.equal(classifyTags("/", "Mozilla/5.0 Chrome/159.0", 200), "page");
  assert.equal(classifyTags("/style.css", "Mozilla/5.0 Chrome/159.0", 200), "asset");
  assert.equal(classifyTags("/api/health", "curl/8.13.0", 404), "api,bot");
  assert.equal(classifyTags("/owner/", "", 200), "page,no-ua");
  assert.match(classifyTags("/old", "Mozilla/5.0 (compatible; GPTBot/1.2)", 301), /redirect/);
  assert.match(classifyTags("/old", "Mozilla/5.0 (compatible; GPTBot/1.2)", 301), /bot/);
});

test("buildDataPoint：字段数量与顺序固定，只包含白名单字段，不包含 Cookie/Authorization", () => {
  const startedAt = 1700000000123;
  const request = makeRequestLike({
    url: "https://maomaowang.top/some/path?q=1&token=topsecret&code=987#frag",
    method: "POST",
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2)",
      "cf-ray": "ray-abc-SJC",
      "cf-connecting-ip": "203.0.113.9",
      "accept": "text/html",
      "accept-language": "zh-CN",
      "referer": "https://ref.example.com/page?key=abc&keep=1",
      "sec-fetch-dest": "document",
      "sec-fetch-mode": "navigate",
      "sec-fetch-site": "cross-site",
      "sec-fetch-user": "?1",
      "cookie": "session=COOKIE-SECRET",
      "authorization": "Bearer AUTH-SECRET",
    },
    cf: { country: "US", region: "California", city: "San Francisco", asOrganization: "Example Org", asn: 13335, colo: "SJC", httpProtocol: "HTTP/2" },
  });
  const response = { status: 404, headers: new Headers({ "cf-cache-status": "DYNAMIC" }) };
  const point = buildDataPoint(request, response, { startedAt, finishedAt: startedAt + 37 });
  assert.equal(point.blobs.length, BLOB_FIELDS.length);
  assert.equal(point.doubles.length, DOUBLE_FIELDS.length);
  assert.equal(point.indexes.length, 1);
  const fields = Object.fromEntries(BLOB_FIELDS.map((name, i) => [name, point.blobs[i]]));
  const nums = Object.fromEntries(DOUBLE_FIELDS.map((name, i) => [name, point.doubles[i]]));
  assert.equal(fields.ts_iso, new Date(startedAt).toISOString());
  assert.equal(fields.cf_ray, "ray-abc-SJC");
  assert.equal(fields.host, "maomaowang.top");
  assert.equal(fields.method, "POST");
  assert.equal(fields.scheme, "https");
  assert.equal(fields.path, "/some/path");
  assert.equal(fields.query, "q=1&token=[REDACTED]&code=[REDACTED]");
  assert.equal(fields.ip, "203.0.113.9");
  assert.equal(fields.country, "US");
  assert.equal(fields.region_city, "California / San Francisco");
  assert.equal(fields.as_organization, "Example Org");
  assert.equal(fields.colo, "SJC");
  assert.equal(fields.http_protocol, "HTTP/2");
  assert.equal(fields.ua, "Mozilla/5.0 (compatible; GPTBot/1.2)");
  assert.equal(fields.accept, "text/html");
  assert.equal(fields.accept_language, "zh-CN");
  assert.equal(fields.referer, "https://ref.example.com/page?key=[REDACTED]&keep=1");
  assert.equal(fields.sec_fetch, "dest=document;mode=navigate;site=cross-site;user=?1");
  assert.equal(fields.cache_status, "DYNAMIC");
  assert.match(fields.tags, /other/);
  assert.match(fields.tags, /bot/);
  assert.equal(nums.status, 404);
  assert.equal(nums.duration_ms, 37);
  assert.equal(nums.is_redirect, 0);
  assert.equal(nums.ts_ms, startedAt);
  assert.equal(nums.asn, 13335);
  const serialized = JSON.stringify(point);
  assert.doesNotMatch(serialized, /COOKIE-SECRET|AUTH-SECRET|topsecret|987/);
});

test("buildDataPoint：超长 UA/path/query 截断后仍不超过各自上限，3xx 标记为 redirect", () => {
  const request = makeRequestLike({
    url: "https://maomaowang.top/" + "p".repeat(9000) + "?token=" + "x".repeat(5000),
    headers: { "user-agent": "U".repeat(5000) },
  });
  const response = { status: 301, headers: new Headers({ location: "https://maomaowang.top/new" }) };
  const point = buildDataPoint(request, response, { startedAt: 1700000000000, finishedAt: 1700000000005 });
  const fields = Object.fromEntries(BLOB_FIELDS.map((name, i) => [name, point.blobs[i]]));
  for (const name of BLOB_FIELDS) {
    assert.ok(byteLength(fields[name]) <= FIELD_LIMITS[name], name + " 超过字节上限");
  }
  assert.ok(BLOB_FIELDS.every((name, i) => typeof point.blobs[i] === "string"));
  assert.equal(DOUBLE_FIELDS[2], "is_redirect");
  assert.equal(point.doubles[2], 1);
  assert.match(fields.query, /^token=\[REDACTED\]/);
  assert.doesNotMatch(JSON.stringify(point), /x{100}/);
});

test("passthrough：原请求（method/headers/body/query）交给 fetch，返回源站原响应对象，只调度一条日志", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const mockResponse = new Response("origin-body", { status: 201, headers: { "x-origin": "yes", "cf-cache-status": "DYNAMIC" } });
  globalThis.fetch = async (resource, init) => {
    const bodyText = resource.body ? await resource.text() : "";
    calls.push({ resource, init, bodyText });
    return mockResponse;
  };
  try {
    const request = new Request("https://maomaowang.top/echo?x=1&token=abc", {
      method: "POST",
      headers: { "content-type": "text/plain", "x-custom": "keep", "user-agent": "curl/8.13.0", "cookie": "c=1" },
      body: "body-unchanged",
    });
    const points = [];
    const pending = [];
    const env = { ACCESS_LOG: { writeDataPoint: (point) => points.push(point) } };
    const ctx = { waitUntil: (promise) => pending.push(promise) };
    const returned = await worker.fetch(request, env, ctx);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].resource, request, "应直接传递原始 Request 对象");
    assert.deepEqual(calls[0].init, { redirect: "manual" }, "仅覆盖 redirect: manual，不改 method/headers/body");
    assert.equal(calls[0].bodyText, "body-unchanged", "请求体必须原样交给源站");
    assert.equal(calls[0].resource.method, "POST");
    assert.equal(calls[0].resource.url, "https://maomaowang.top/echo?x=1&token=abc");
    assert.equal(calls[0].resource.headers.get("x-custom"), "keep");
    assert.equal(returned, mockResponse, "返回的必须是源站 Response 对象本身");
    assert.equal(returned.status, 201);
    assert.equal(returned.headers.get("x-origin"), "yes");
    assert.equal(await returned.text(), "origin-body");
    assert.equal(ctx.waitUntil ? pending.length : 0, 1, "每条请求应 via waitUntil 调度一次写入");
    await Promise.all(pending);
    assert.equal(points.length, 1, "每条请求有且只有一条日志");
    assert.equal(points[0].doubles[0], 201);
    assert.equal(points[0].blobs[BLOB_FIELDS.indexOf("query")], "x=1&token=[REDACTED]");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("重定向与多方法：301/302/303/307/308 原样返回并记 is_redirect=1；GET/POST/HEAD/OPTIONS 都各记一条", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const status of [301, 302, 303, 307, 308]) {
      globalThis.fetch = async () => new Response(status === 303 ? "see" : null, { status, headers: { location: "https://maomaowang.top/next" } });
      const points = [];
      const pending = [];
      const response = await worker.fetch(new Request("https://maomaowang.top/old"), { ACCESS_LOG: { writeDataPoint: (p) => points.push(p) } }, { waitUntil: (p) => pending.push(p) });
      await Promise.all(pending);
      assert.equal(response.status, status);
      assert.equal(response.headers.get("location"), "https://maomaowang.top/next");
      assert.equal(points.length, 1);
      assert.equal(points[0].doubles[DOUBLE_FIELDS.indexOf("is_redirect")], 1);
    }
    let count = 0;
    globalThis.fetch = async () => new Response("ok", { status: 200 });
    const env = { ACCESS_LOG: { writeDataPoint: () => { count += 1; } } };
    const pending = [];
    const ctx = { waitUntil: (p) => pending.push(p) };
    const requests = [
      new Request("https://maomaowang.top/a", { method: "GET", headers: { "user-agent": "Mozilla/5.0 Chrome/159.0" } }),
      new Request("https://maomaowang.top/b", { method: "POST", body: "x=1" }),
      new Request("https://maomaowang.top/c", { method: "HEAD" }),
      new Request("https://maomaowang.top/d", { method: "OPTIONS" }),
      new Request("https://maomaowang.top/e?token=abc", { headers: { "user-agent": "curl/8.13.0" } }),
      new Request("https://maomaowang.top/f", { headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" } }),
      new Request("https://maomaowang.top/g", { headers: { "user-agent": "Mozilla/5.0 AppleWebKit/537.36; compatible; GPTBot/1.2" } }),
    ];
    for (const request of requests) await worker.fetch(request, env, ctx);
    await Promise.all(pending);
    assert.equal(count, requests.length, "不同方法/UA 都必须各记一条（不过滤）");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("日志隔离：绑定缺失、writeDataPoint 抛错、waitUntil 抛错时响应仍原样返回", async () => {
  const originalFetch = globalThis.fetch;
  try {
    const cases = [];
    globalThis.fetch = async () => new Response("still-ok", { status: 200, headers: { "x-a": "1" } });
    cases.push(await worker.fetch(new Request("https://maomaowang.top/1"), {}, { waitUntil: () => {} }));
    cases.push(await worker.fetch(new Request("https://maomaowang.top/2"), { ACCESS_LOG: { writeDataPoint: () => { throw new Error("quota"); } } }, { waitUntil: (p) => p.catch(() => {}) }));
    cases.push(await worker.fetch(new Request("https://maomaowang.top/3"), { ACCESS_LOG: { writeDataPoint: () => {} } }, { waitUntil: () => { throw new Error("ctx broken"); } }));
    cases.push(await worker.fetch(new Request("https://maomaowang.top/4"), null, null));
    for (const response of cases) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-a"), "1");
      assert.equal(await response.text(), "still-ok");
    }
    assert.doesNotThrow(() => scheduleAccessLog({}, {}, {}));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("回源失败：记录 status=0 的数据点后原样抛出异常", async () => {
  const originalFetch = globalThis.fetch;
  const boom = new Error("origin unreachable");
  globalThis.fetch = async () => { throw boom; };
  try {
    const points = [];
    const pending = [];
    await assert.rejects(
      worker.fetch(new Request("https://maomaowang.top/fail"), { ACCESS_LOG: { writeDataPoint: (p) => points.push(p) } }, { waitUntil: (p) => pending.push(p) }),
      (error) => error === boom
    );
    await Promise.all(pending);
    assert.equal(points.length, 1);
    assert.equal(points[0].doubles[DOUBLE_FIELDS.indexOf("status")], 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
