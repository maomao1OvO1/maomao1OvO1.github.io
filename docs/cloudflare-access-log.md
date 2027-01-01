# Cloudflare 全量请求日志（maomaowang.top 边缘层）

> 作用：在 Cloudflare 边缘用独立 Worker `maomaowang-access-log` 记录**到达 Worker 的 maomaowang.top HTTP(S) 请求**（任意方法、路径、UA、状态码），异步写入 Analytics Engine。页面、`gate.js`、`visit-log.js`、Firestore 访问记录、WAF/反爬、GitHub Pages 源站都不改。
>
> **覆盖边界先说清楚**：本方案不是“字面意义上所有到达 Cloudflare 的请求都进日志”。实测中，**被 Cloudflare 在 Worker 之前拦截/挑战的请求**以及 **HTTP→HTTPS 301 边缘跳转**不会进入 Worker，因此在 Analytics Engine 里没有记录（详见第 6 节）。这些缺口没有用 Logpush 擅自补齐；原因与后续条件见第 6 节。
>
> 站长在线只读查看：`/owner/?tab=requests`「全量请求」面板（后端 `POST /api/edge-log/list`、`POST /api/edge-log/stats`，见第 8 节）；本地只读脚本 `query.mjs` 继续保留。

## 1. 文件与部署结构

目录 `cloudflare/maomaowang-access-log/`：

| 文件 | 作用 |
|---|---|
| `worker.js` | Worker 主程序：`fetch(request, { redirect: "manual" })` 原样回源，`ctx.waitUntil()` 异步写一条 Analytics Engine 数据点 |
| `schema.mjs` | 字段顺序表（20 个 blob、5 个 double）与每字段字节上限；Worker 与查询脚本共用 |
| `wrangler.toml` | Worker 名 `maomaowang-access-log`、入口、兼容日期、Analytics Engine 绑定 `ACCESS_LOG`（数据集 `maomaowang_access_log`）；**不写路由** |
| `worker.test.mjs` | 离线单测（Node 内置 `node:test`，mock fetch 与假绑定，不联网） |
| `query.mjs` | 仅站长本地使用的只读查询脚本（走 Cloudflare Analytics Engine SQL API，不经过站点，不会自记日志） |

线上配置（通过 API 回读确认）：

- Worker 路由：`maomaowang.top/*` → `maomaowang-access-log`
- 路由 `request_limit_fail_open: true`（**过期放行**：Workers 免费日额度用完时绕过 Worker，直接按没有 Worker 处理，站点不返回 1027 错误页）
- 其它已有路由（`cf-kr.maomaowang.top/*`、`api.maomaowang.top/*`）及 Worker（`maomao-counter`、`maomao-api` 等 11 个）均未改动。
- 未改 DNS、未改 WAF/反爬规则、未启用任何付费/自动扣费功能、未创建新凭据。

## 2. 工作流程与不透传原则

1. 请求命中 `maomaowang.top/*` 后进入 Worker。
2. `const response = await fetch(request, { redirect: "manual" })`：
   - 直接传原始 `Request`，不读、不克隆、不消费 `request.body`，不改 method/headers/body/query；
   - `redirect: "manual"` 让源站 3xx 原样返回，不在 Worker 内部跟随重定向；
   - **不开** `global_fetch_strictly_public`：Cloudflare 默认把同区 `fetch()` 直接送到源站，不会再次命中本 Worker 路由（避免递归/死循环）。
3. 把 `response` 原样返回（同一个 Response 对象，body 流未读取；状态码、响应头、重定向、流式内容保持不变）。
4. 日志构建与写入全部在响应路径之外：`ctx.waitUntil()` 调度微任务写 `env.ACCESS_LOG.writeDataPoint(point)`。日志构建失败、绑定缺失、`writeDataPoint` 抛错、`waitUntil` 不可用/抛错，都在内部吞掉，不影响响应。
5. 回源 `fetch` 本身失败时：仍调度一条 `status=0` 的日志，然后把原异常原样抛出（让平台按原行为返回错误）。

## 3. 数据点字段表

Analytics Engine 自动生成列：`timestamp`（写入时间）、`_sample_interval`、`index1`、`blob1..blob20`、`double1..double5`。`index1` 写 `host`（最多 96 字节）。所有字符串按字节截断，超长追加 `[TRUNCATED]`；全部字段上限之和小于 16KB（单点 blob 上限）。

### 3.1 blobs

| 列 | 字段 | 含义 / 处理 |
|---|---|---|
| blob1 | `ts_iso` | 请求到达 Worker 的时间，UTC ISO 8601 带毫秒（`new Date(startedAt).toISOString()`） |
| blob2 | `cf_ray` | 请求头 `CF-Ray`（用于与客户端响应/排障对照） |
| blob3 | `host` | 请求主机名（`url.host`，本 Worker 仅 maomaowang.top） |
| blob4 | `method` | HTTP 方法（GET/POST/HEAD/OPTIONS 等，原样） |
| blob5 | `scheme` | URL 协议（`https` / `http`） |
| blob6 | `path` | 完整路径（`url.pathname`，不含 query） |
| blob7 | `query` | 脱敏后的 query（去掉前导 `?`，不超过 2048 字节）；敏感参数值替换为 `[REDACTED]` |
| blob8 | `ip` | 客户端 IP（请求头 `CF-Connecting-IP`） |
| blob9 | `country` | 国家/地区代码（`request.cf.country`） |
| blob10 | `region_city` | 省/州 + 城市（`request.cf.region` / `city`，可能为空） |
| blob11 | `as_organization` | ASN 归属组织（`request.cf.asOrganization`） |
| blob12 | `colo` | Cloudflare 机房代码（`request.cf.colo`） |
| blob13 | `http_protocol` | HTTP 协议版本（`request.cf.httpProtocol`，如 HTTP/2） |
| blob14 | `ua` | User-Agent 原文；超 2048 字节截断并标注（空 UA 记空串，不过滤、不丢弃） |
| blob15 | `accept` | `Accept` 请求头（上限 1024 字节） |
| blob16 | `accept_language` | `Accept-Language` 请求头（上限 512 字节） |
| blob17 | `referer` | `Referer`：去掉 userinfo 与 hash、query 脱敏后，上限 1024 字节 |
| blob18 | `sec_fetch` | `Sec-Fetch-Dest/Mode/Site/User` 四个请求头拼成 `dest=..;mode=..;site=..;user=..`；没有则为空 |
| blob19 | `cache_status` | 响应头 `cf-cache-status`（如 HIT / MISS / DYNAMIC；源站响应没有则为空） |
| blob20 | `tags` | 事后筛选标签，逗号分隔：`page`/`asset`/`api`/`other`、`bot`（命中机器人/命令行 UA 特征）、`no-ua`（空 UA）、`redirect`（3xx）；仅作标签，不参与采集门槛 |

### 3.2 doubles

| 列 | 字段 | 含义 |
|---|---|---|
| double1 | `status` | 响应状态码；回源异常（`fetch` 抛错）时为 0 |
| double2 | `duration_ms` | 从收到请求到拿到源站响应头的耗时（毫秒，含 Worker 处理时间与源站响应头时间；**不等待/不读取响应体**，因此流式大响应的耗时是首部耗时） |
| double3 | `is_redirect` | 是否 301/302/303/307/308（1 是，0 否） |
| double4 | `ts_ms` | 请求开始的 Unix 毫秒时间戳（用于时间倒序、时间范围过滤） |
| double5 | `asn` | 自治系统编号（数字，未知为 0） |

### 3.3 脱敏与隐私规则

- **绝不记录**：`Cookie`、`Authorization`、任何请求体、响应体、登录凭据/密码、未脱敏的 token/密钥。Worker 从不读取这些请求头/请求体。
- query 脱敏：按 `&` 拆分，参数名（URL 解码后）包含 `token`、`key`、`code`、`sig`/`sign`/`signature`、`secret`、`pass`/`password`/`pwd`/`passcode`、`auth`、`session`、`cookie`、`credential`、`ticket`、`jwt` 等片段时，值一律替换为 `[REDACTED]`（保守策略，宁可多隐去）；普通参数保留原始编码与顺序。
- Referer 脱敏：解析后用 `协议 + host + path + 脱敏 query` 重建，丢弃 `userinfo`（`user:pass@`）和 `#hash`；解析失败时对 `?` 后的 query 做同样脱敏，再截断。
- 日志属于敏感运维数据（含 IP、UA、Referer）；只有站长本地查询脚本可读，不提供公开接口/分享链接。不要把导出的日志提交到仓库或发到公开渠道。

## 4. 只读查询脚本（仅站长本地使用）

前置：Node.js 20+（使用内置 fetch 与 fs）；一个具备读取 Analytics Engine 查询权限的 Cloudflare API Token（只在环境变量/私有文件中，不写入命令历史、代码或仓库）。

环境变量：

- `CLOUDFLARE_API_TOKEN`：API Token（必需；权限至少能读 Analytics Engine SQL；若脚本自动解析账号，还需 Zone:Read）。
- `CLOUDFLARE_API_TOKEN_FILE`：可选；本机私有文件路径，若未设 `CLOUDFLARE_API_TOKEN` 则从该文件读取。
- `CLOUDFLARE_ACCOUNT_ID`：可选；未设置时脚本用 token 调 `/zones?name=maomaowang.top` 在内存中解析账号（不打印 ID）。
- `CF_ACCESS_LOG_DATASET`：可选，默认 `maomaowang_access_log`。

用法举例（以下均为占位符）：

```bash
# 最近 24 小时最新 50 条
node cloudflare/maomaowang-access-log/query.mjs

# 最近 2 小时、按 IP 精确筛选
node cloudflare/maomaowang-access-log/query.mjs --hours 2 --ip 203.0.113.9

# 按路径子串 + 状态码，倒序分页（每页 50，第二页 offset 50）
node cloudflare/maomaowang-access-log/query.mjs --path /api/ --status 404 --limit 50 --offset 50

# 按 UA 子串筛选，输出 JSON（便于脚本处理）
node cloudflare/maomaowang-access-log/query.mjs --ua GPTBot --json

# 指定时间范围（ISO 8601 或毫秒时间戳）
node cloudflare/maomaowang-access-log/query.mjs --since 2027-01-01T00:00:00Z --until 2027-01-01T12:00:00Z
```

选项：`--ip`（精确）、`--path`（子串）、`--ua`（子串，区分大小写）、`--status`（0–599）、`--method`、`--country`、`--tag`、`--hours`、`--since`、`--until`、`--limit`（1–500，默认 50）、`--offset`、`--json`、`--help`。

说明：
- 查询按 `ts_ms DESC` 倒序，返回 `limit+1` 行判断是否有下一页；`--json` 输出包含 `since/until/offset/limit/hasMore/sampledRows/rows`。
- 筛选值不能包含英文单引号 `'`、反斜杠 `\` 或控制字符（Analytics Engine SQL 限制，脚本会直接报错，不会拼出非法 SQL）。
- 每次调用 SQL API 消耗 1 次读取查询（免费 10,000 次/天）；脚本只访问 `api.cloudflare.com`，不访问 maomaowang.top，不会产生新访问日志。
- 输出出现 `sample_interval > 1` 时脚本会提示“不是逐条全量明细”；正常小流量下应为 1。

## 5. 部署、回滚与验证步骤

### 5.1 部署（不写死凭据、ID）

以下命令在 `cloudflare/maomaowang-access-log/` 执行；`wrangler` 可用项目本地/临时工具目录安装，不需要全局安装。先确保环境变量 `CLOUDFLARE_API_TOKEN`（含 Workers Scripts:Edit 等权限）与 `CLOUDFLARE_ACCOUNT_ID` 已从本机安全来源设置好（**不要把值写入命令历史、文件或聊天**）：

```bash
# 离线打包检查（可选，不需要网络凭据）
wrangler deploy --dry-run --outdir ../../../_tmp/dryrun

# 部署脚本与 Analytics Engine 绑定（wrangler.toml 未配置 routes，不会改现有路由）
wrangler deploy
```

路由单独创建/回读（Cloudflare API 或面板；**必须**保证过期放行）：

- 面板：Workers & Pages → `maomaowang-access-log` → Settings → Domains & Routes → Add route：Zone 选 maomaowang.top（对应域名），Route 填 `maomaowang.top/*`，**Request limit failure mode 选 Fail open**。
- API（`$ZONE_ID` 为占位符，从环境变量读取，不要写进仓库）：

```bash
# 新建路由（body 必须带 request_limit_fail_open: true）
curl -sS -X POST "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/workers/routes" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  --data '{"pattern":"maomaowang.top/*","script":"maomaowang-access-log","request_limit_fail_open":true}'

# 回读确认（应看到 pattern=maomaowang.top/*、script=maomaowang-access-log、request_limit_fail_open=true）
curl -sS "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/workers/routes" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN"
```

注意：
- `wrangler deploy` 创建的路由默认是 **fail closed**（`request_limit_fail_open: false`，超额时全站返回 1027 错误页），且 wrangler 不能设置该开关；因此路由不写进 `wrangler.toml`，由上面步骤单独创建并把开关设为 true，回读确认。**每次重新部署后都应再回读一次该字段**，若被改回 false 必须改回 true。
- 验收前请确认其他路由与 Worker 列表未变化（只看不改）。
- 首次写入后 Analytics Engine 自动创建数据集；新数据集入库/查询可能有数十秒到分钟级延迟。
- 没有改动 DNS/WAF/反爬/其它 Worker/子域名/GitHub Pages 回源地址；没有版本号或 SW 变更（本 Worker 不参与页面运行时加载与预缓存）。

### 5.2 回滚

优先只删除路由（立即停止 Edge 日志采集并恢复无 Worker 的直连行为；保留 Worker 脚本与已有日志数据集）：

1. 在 Cloudflare 面板：Workers & Pages → `maomaowang-access-log` → Settings → Domains & Routes 删除 `maomaowang.top/*` 路由；
   或 API：先 `GET /zones/$ZONE_ID/workers/routes` 找到 `pattern === "maomaowang.top/*"` 的路由 id，再 `DELETE /zones/$ZONE_ID/workers/routes/$ROUTE_ID`。
2. 确认路由列表只剩原有路由（`cf-kr.maomaowang.top/*`、`api.maomaowang.top/*`），`maomaowang.top/*` 不存在。
3. 如确需彻底移除脚本：在 `cloudflare/maomaowang-access-log/` 执行 `wrangler delete`（或在面板删除 Worker）。Analytics Engine 数据集不会因删 Worker 自动删除；旧日志按保留期自动过期，也可在 Cloudflare 面板手动删除数据集。
4. 回滚不改 DNS/WAF/其他 Worker；若只删路由，站点访问立即回到加入 Worker 前的状态（已实测加入前后页面/静态资源/API 的状态码与正文一致）。

### 5.3 验收命令（可复现）

```bash
# 1) 离线单测（不联网）
node --test cloudflare/maomaowang-access-log/worker.test.mjs

# 2) 语法检查
node --check cloudflare/maomaowang-access-log/worker.js
node --check cloudflare/maomaowang-access-log/query.mjs

# 3) 线上冒烟（Chrome UA 应 200；记录响应头 CF-Ray）
curl -sS --max-time 30 -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36" \
  -D - -o /dev/null https://maomaowang.top/ | grep -Ei '^(HTTP/|cf-ray|cf-cache-status|x-github-request-id|content-type|content-length)'

# 4) 等几秒到 1 分钟后用查询脚本找刚才的请求
node cloudflare/maomaowang-access-log/query.mjs --hours 1 --limit 20
```

## 6. 实测结果、覆盖边界与已知缺口

验收时间：2027-01-02 凌晨（Asia/Shanghai）；环境：本机 curl 8.13 / Node 24，Cloudflare 边缘 NRT；Analytics Engine 入库有延迟（实测观察到约数秒到数十秒，最长约 1 分钟，查询时需稍等）。

### 6.1 到达 Worker 的请求：每条请求恰好一条日志，原样透传

对每个响应头里的 `CF-Ray`（去掉机房后缀后在数据集的 `blob2` 精确匹配）查询，结果如下（摘要）：

| 用例 | 改动前 / 改动后状态 | 响应体（改前后） | Worker 日志条数 |
|---|---|---|---|
| Chrome UA `GET /` | 200 / 200 | 一致（74899 字节） | 1 |
| `GET /cf-log-probe-nonexistent-20270102.html` | 404 / 404 | 一致 | 1 |
| `POST /cf-log-probe-post-20270102` | 405 / 405 | 一致 | 1 |
| `GET /style.css` | 200 / 200 | 一致（缓存 HIT，Worker 仍记录） | 1 |
| `GET /main.js` | 200 / 200 | 一致（缓存 HIT，Worker 仍记录） | 1 |
| `GET /owner/` | 200 / 200 | 一致 | 1 |
| Chrome UA `GET /robots.txt` | 200 / 200 | 一致 | 1 |
| `GET /api/health` | 404 / 404 | 一致 | 1 |
| `POST /api/visit-log`（主域路径，非后端域名） | 405 / 405 | 一致 | 1 |
| `OPTIONS /` | 405 / 405 | 一致 | 1 |
| `HEAD /` | 200 / 200 | 0 字节（正确 HEAD 用 `curl -I`） | 1 |
| `GET /blog`（GitHub Pages 目录跳转） | 301 / 301（`Location: https://maomaowang.top/blog/`，无额外跳转） | — | 1（`is_redirect=1`） |
| `GET /cf-log-probe-secrets-20270102?token=...` | 404 / 404 | 一致 | 1（query 中 token 已脱敏） |

- 对比状态码、响应头与正文：状态码全部一致；正文一致（HTML/CSS/JS/404/405/301 等）；稳定响应头一致。差异只出现在正常的 CDN 缓存/边缘字段（`age`、`x-served-by`、`x-github-edge-region`、`x-timer`、`x-cache`、缓存冷热导致的 `cf-cache-status` MISS/EXPIRED→HIT）与源站 `expires`/`last-modified` 秒级变化；没有新增重定向。`cf-cache-status` 仍正常出现，静态资源在 Worker 下仍为 HIT 且仍被记录。
- 验收期间数据集累计 17 行，`sum(_sample_interval)=17`，全部 `_sample_interval=1`；按 `CF-Ray` 对照，到达 Worker 的每条请求恰好 1 行（包括两次 `/blog` 的 301 重定向请求与 `HEAD /`）。查询脚本只访问 Cloudflare API，不访问站点，验收期间查询行为没有增加数据集行数。
- 回源仍是原来 GitHub Pages 源站：改动后响应保留 `x-github-request-id`、`Via`、`Server` 等；未改 DNS/回源配置。
- 递归检查：多次请求 `/`、静态资源、`/owner/`、`/blog` 等均正常返回且每次 `CF-Ray` 不同；每条请求只有一条日志；`wrangler tail` 显示 `GET ... - Ok`，无 Worker 异常，没有自调用/死循环。
- 敏感信息：带 `Cookie`、`Authorization`、`Referer` 中含 `code=`、URL 中含 `token=` 的探测请求，日志行中原始值全部不存在；对应字段为 `token=[REDACTED]&q=ok`、`https://ref.example/callback?code=[REDACTED]&page=2`；数据集字段表里没有 Cookie/Authorization/请求体/响应体列。
- 离线单测（`worker.test.mjs`）：9/9 通过，覆盖 query/Referer 脱敏、截断上限、标签、字段顺序、POST body 与请求头透传、5 种 3xx、GET/POST/HEAD/OPTIONS、日志隔离（绑定缺失 / writeDataPoint 抛错 / waitUntil 抛错仍返回原响应）、回源失败 `status=0`。
- 观察到的日志字段示例：`country`、`region_city`、`asn` + `as_organization`、`colo`、`http_protocol`、`ip`、`ua`、`accept`、`accept_language`、`referer`、`sec_fetch`、`cache_status`、`tags`、`status`、`duration_ms`、`is_redirect`、`ts_ms`、`asn` 均有值（空值字段按实际为空）；`_sample_interval` 在已测行中均为 1。

### 6.2 未进入 Worker、因此没有日志的请求（实测确认，属于缺口）

以下请求返回正常/原有响应，但在 Analytics Engine 中按 `CF-Ray` 查询为 0 条：

| 请求 | 改动前后结果 | 原因 |
|---|---|---|
| 默认 curl UA `GET /` | 403 / 403（Cloudflare 403，响应头无 `x-github-request-id`） | Cloudflare WAF/Bot 规则在 Worker 之前处理 |
| GPTBot UA `GET /` | 403 / 403 | 同上（AI 爬虫 UA 在边缘被挡） |
| 伪造 Googlebot UA `GET /` | 403 / 403 | 同上（未通过机器人验证的 UA 被挑战/拒绝） |
| Googlebot UA `GET /robots.txt` | 200 / 200，但响应头 `Cf-Mitigated: challenge`，正文是 Cloudflare 挑战页（前后 sha256 一致） | 边缘挑战在 Worker 之前完成，返回的不是源站 robots 内容 |
| 空 UA / 无 UA 的 `GET /` | 403 / 403 | Cloudflare 在 Worker 之前处理 |
| `GET http://maomaowang.top/`（HTTP） | 301 / 301 → `https://maomaowang.top/` | Cloudflare 的 HTTP→HTTPS 跳转在 Worker 之前完成 |
| 其它主机名：`maomao1OvO1.github.io`、`*.maomaowang.top` 子域等 | 按各自原行为 | 不在 `maomaowang.top/*` 路由范围（`github.io` 的 301 发生在 GitHub Pages，后续跳到 maomaowang.top 的那次请求才会被记录） |

也就是说：

- **能到达 Worker 的请求全覆盖**：HTML、静态资源（含 Cloudflare 缓存 HIT）、`/owner/`、`/robots.txt`、`/api/*`、404、POST、HEAD、OPTIONS、401/403 等由源站返回的状态、3xx 源站重定向，以及 Chrome 以外的 Python/curl 等客户端 **只要没被 Cloudflare 在边缘提前拦截/挑战**，都会记录。
- **被 Cloudflare 在 Worker 之前拦下/挑战/重定向的请求不会进入本数据集**。不修改 WAF/反爬/HTTPS 跳转规则是任务范围约定，因此不绕过它们去“补齐”。

### 6.3 补缺口评估：Cloudflare HTTP 请求日志 / Logpush（未启用）

- Cloudflare Logpush 现已在 Free 计划提供自助按量计费：每账户每月含 25GB 导出额度（内部目标如 R2/Pipelines；外部目标同为 25GB），超出部分内部目标约 $0.03/GB、外部目标约 $0.10/GB；另有转换用量计费。**超出 25GB 会自动产生费用**，不是免费硬上限。
- 它属于账户级/区域级日志配置，需要相应 Logpush 写权限和一个目标（R2/Pipelines 或外部 HTTP）；当前可用凭据没有区域 Logpush 权限（只读尝试被 403 拒绝）。
- 因为无法确认“永远不会超过 25GB 且不产生费用”（没有找到免费额度内的硬性封顶开关），**未启用 Logpush**，也没有创建 R2 桶或新凭据（创建目的地/开通 R2 可能涉及绑卡或计费设置，需站长确认）。
- 如后续要补齐边缘拦截/挑战/HTTP 跳转等请求：需要站长确认是否接受 Logpush 按量计费风险并授权相应权限（Zone Logs/Logpush 编辑 + 目标存储/写入；可用筛选条件只导出边缘拦截/挑战/重定向请求以压低体积，但仍需自行监控 25GB）。在获批前，本数据集不宣称“字面全量”。

### 6.4 其它理论缺口

- Workers 免费额度用尽时：路由已设 `request_limit_fail_open: true`，Cloudflare 会**绕过 Worker** 直接按无 Worker 处理（站点正常，但当天后续请求不再有日志，直到 UTC 次日重置）；需通过账户用量监控避免长期超限。
- Analytics Engine 写入失败/超出每日数据点额度时：日志可能缺失（Worker 内静默吞掉，不影响响应）；本方案不做静默采样/丢弃，也没有设置过滤条件，但存储侧额度本身有限制。
- Analytics Engine 的官方限制：保留期 **约三个月**，不是永久归档；在极高写入速率下 Analytics Engine 自身可能进行自适应采样（官方文档称写入过快时按 index 采样，常见无采样写到约百万点/分钟量级）；查询大时间范围时也可能读时下采样，行会带 `_sample_interval`（查询脚本会显示提示）。本次实测所有行的 `_sample_interval = 1`；本方案不额外采样/过滤/按 UA/状态/资源类型丢弃。
- Cloudflare 平台级防护（DDoS/L7 拦截、对 IP/ASN 的拦截等）在 Worker 前处理的请求同样不会进入本数据集。
- 部署/回滚/路由传播期间的短暂请求可能不经过 Worker；Worker 被删除或路由变更后自然停止记录。

## 7. 免费额度、用量与保留期

| 项目 | 免费额度 | 超额行为 |
|---|---|---|
| Workers 请求 | 100,000 次/天（**按账户共享**，UTC 重置；上线前观测到现有 11 个 Worker 在当日 UTC 已有约 1,939 次；验收时数据库记录本 Worker 17 次） | Worker 返回 1027 错误（若 fail closed）；本路由设为 **fail open**：绕过 Worker，站点源站照常服务，只停止记录到次日重置 |
| Workers CPU | 10ms/次（免费） | 超 CPU 限制会报错（本 Worker 仅读请求头/URL 与写数据点，打包约 9.8 KiB，CPU 开销很小；无法通过实测耗尽证明余量） |
| Analytics Engine 写入 | 100,000 个数据点/天（Free） | 超出后写入/存储受限，可能丢日志；不影响站点响应（日志在 waitUntil 内、异常吞掉） |
| Analytics Engine 查询 | 10,000 次读取查询/天（Free） | 超出后查询失败（本脚本报错）；不影响站点 |
| 保留期 | 约 3 个月（Analytics Engine 官方限制） | 自动过期；需长期保存请自行定期用查询脚本导出，不要放进 Firestore 或仓库 |

全量记录会按资源请求计：一次普通页面访问通常伴随几十个静态资源请求（HTML/CSS/JS/图片/字体等）。按每页约 20–30 个请求估算，100k 请求/日约可承载 3,000–5,000 次页面访问/日；如果实际流量接近该量级，Workers 与 Analytics Engine 的每日额度都可能先于月底用尽，届时由 fail-open 保护站点但日志会停。建议关注 Cloudflare 的 Workers 用量与数据集行数；如果长期接近上限，再商量是否升级套餐或改用其它存储（不擅自升级/不绑卡）。

## 8. 只读查看方式（2027-01-02 已实现后台面板与只读接口）

**采集 + 后台只读接口 + 站长面板 + 本地脚本**均已提供，不提供任何公开接口或分享链接：

1. **后端代理**：`maomao-admin-api` 提供 `POST /api/edge-log/list`（分页）与 `POST /api/edge-log/stats`（命中总数与采样折算总数），由 `requireOwnerOrToken("owner:edgelog.read")` 保护：站长浏览器 ID Token（不受 scope 限制）或带 `owner:edgelog.read` 的 `mm_owner_` API Token 可调用；普通用户/游客 401/403，Token 缺 scope 403、无效/撤销/过期 401。该 scope 标注敏感（含 IP/UA 等数据），Token 创建面板默认不勾选。
2. **凭据与查询**：后端只从 Render 环境变量读取 `CLOUDFLARE_AE_API_TOKEN`（仅 Account → Account Analytics → Read）、`CLOUDFLARE_ACCOUNT_ID`、可选 `CLOUDFLARE_AE_DATASET`（默认 `maomaowang_access_log`）；用 `POST https://api.cloudflare.com/client/v4/accounts/{accountId}/analytics_engine/sql` 以 `SELECT ... ORDER BY ts_ms DESC LIMIT/OFFSET` 查询（字段映射与 `schema.mjs` 一致）。客户端只能传白名单筛选字段（hours/since/until、ip 精确、path/ua 子串、status、method、country、tag、limit 1–200、offset），服务端构造 SQL，拒绝原始 SQL、英文单引号、反斜杠、控制字符与超过 90 天范围。缺配置返回 503「全量请求日志查询未配置」，上游失败 502 通用提示；凭据与上游原文绝不回显或写入日志。接口为只读，没有删除/清空。
3. **站长面板**：`/owner/?tab=requests`「全量请求」标签由 `owner/edge-log.js` 懒加载（未切到该标签不请求；普通用户/未登录看不到工作台也不会请求）。支持时间范围预设/自定义、IP、路径包含、UA 包含、状态码、方法、国家/地区、标签、每页 20/50/100/200、查询/清空、上一页/下一页；显示加载、空结果、错误、503 未配置、采样提示与约 3 个月保留说明；所有字段用 `textContent` 渲染，提供约 3 个月保留说明与 `Cache-Control: no-store`。旧「访问记录」面板（`owner/visit-log.js` + `/api/visit-log/*` + Firestore）保持独立，未改动。
4. **本地脚本**：`cloudflare/maomaowang-access-log/query.mjs` 继续作为站长本地只读工具，筛选参数与面板/接口等价。

验收记录与部署步骤见主站 [`docs/owner-center.md`](./owner-center.md) 与后端 `README.md`；测试：后端 `test/owner-auth.test.js` 覆盖筛选/分页/采样/503/注入/认证矩阵，前端 `games/test/owner-edge-log.test.cjs` 覆盖面板懒加载/筛选/分页/状态/XSS/普通用户拒绝。Logpush 与 Worker 之前的拦截盲区仍未启用任何新服务（见第 6 节）。

2027-01-02 上线核对：后端线上 `GET /api/health` 为 `sec-20270102-1`；未授权 `POST /api/edge-log/list|stats` 返回 401，无效 API Token 返回 401「API Token 无效」；线上 `/owner/?tab=requests` 已包含「全量请求」标签并加载 `owner/edge-log.js?v=1`、`owner/edge-log.css?v=1`。真实站长 API Token/浏览器查询真实日志的数据结果待站长本人验收；未打印任何环境变量值或 Token 明文。

## 9. 修改注意（维护者）

- 字段顺序：只修改 `schema.mjs` 与 `worker.test.mjs` 对应断言，并同步本文档第 3 节；Analytics Engine 表已有列固定为 `blob1..bloben`，追加字段须更新查询脚本；不要删除旧字段含义（历史数据仍按旧顺序）。
- 不要读取 `request.body`/`response.body`；不要把 Cookie/Authorization 或密钥字段加进日志；不要把任何真实 Token/Account ID/Zone ID 写进代码、文档、测试、日志或提交。
- 若修改 Worker 后重新 `wrangler deploy`，再次确认路由 `request_limit_fail_open === true`（当前 `wrangler.toml` 故意不写 routes）。
- 不要把新 Worker 加入主站 `sw.js` 预缓存或页面 `?v=`；它不参与页面加载，改版本号没有意义且会牵连全站缓存。
- `cloudflare/` 目录不提供任何公开查询入口；查询脚本仅在本地运行，凭据来自环境变量。

## 10. 参考文档

- Workers 限额与路由 fail-open：https://developers.cloudflare.com/workers/platform/limits/
- Analytics Engine 定价（Free 每日 100,000 写入数据点 + 10,000 读取查询）：https://developers.cloudflare.com/analytics/analytics-engine/pricing/
- Analytics Engine 限制（保留期三个月、单点字段/体积上限）：https://developers.cloudflare.com/analytics/analytics-engine/limits/
- Analytics Engine 采样（写入/读取自适应采样与 `_sample_interval`）：https://developers.cloudflare.com/analytics/analytics-engine/sampling/
- Logpush 按量定价（Free 含 25GB/月，超出计费）：https://developers.cloudflare.com/logs/logpush/pricing/
- Workers Fetch 与同区回源说明：https://developers.cloudflare.com/workers/runtime-apis/fetch/
