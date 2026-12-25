// ===== tokens-server.js —— 本地静态预览服务器 =====
// 用途：在手机上直接用 Node 起一个静态网站服务器，预览「毛毛的个人主页」。
// ⚠️ 现状说明：AI 余额查询已改为「浏览器直连」（不再走后端接口），所以这个文件
//    只是纯静态托管（index.html/css/js 等），不包含任何接口逻辑。
// 运行：node tokens-server.js  （默认端口 3000，可用 PORT 环境变量改）
//
// 【文件头：用途与边界】
//   - 谁在用：仅开发者本机/局域网做静态预览，用 `node tokens-server.js` 启动；线上 GitHub Pages
//     不运行这段 Node 代码。它不托管 Firebase 登录后台，也不提供 /api 留言接口。
//   - 依赖：Node 自带的 http、fs、path；__dirname 是本文件所在目录，作为静态根目录。
//     访客不需要安装额外包，也不依赖浏览器 DOM。
//   - 主要流程：收到 HTTP 请求 → 按 ? 前的路径解码 → 拼出根目录内的文件路径并做目录穿越检查
//     → 目录补 index.html → 仓库里找不到 TTS 模型时尝试仓库外的本地备用目录 → 读文件并按扩展名回 Content-Type。
//   - 【修改注意】这里只适合本机开发预览，未做限流、鉴权，也不应直接暴露到公网。改静态路径/回退规则时
//     别跳过根目录前缀校验，否则形如 ../ 的请求可能读到网站目录外的系统文件；不要往这里搬 API Key。

const http = require("http");      // Node 自带 HTTP 模块：创建服务器
const fs = require("fs");          // 文件系统模块：读文件
const path = require("path");      // 路径模块：拼接/解析路径

const ROOT = __dirname;            // 网站根目录 = 本文件所在目录
const PORT = process.env.PORT || 3000;   // 监听端口（默认 3000）
// PORT 来自启动进程的环境变量（字符串）；没设置就用数字 3000，由 listen 自动转换。

// 扩展名 → Content-Type 映射表（浏览器按它正确渲染文件类型）
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".wasm": "application/wasm",
  ".bin": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8"
};

// 创建 HTTP 服务器：每次请求都走这里
// 参数：req 是 Node 的 IncomingMessage（方法、URL、请求头等），res 是 ServerResponse（写状态码/响应头/响应体）。
// 返回：无；每个分支都必须以 res.end 收尾，避免客户端一直等待。副作用是读取本地磁盘并通过 HTTP 回传。
const server = http.createServer((req, res) => {
  const rawRoute = req.url.split("?")[0];                    // 去掉 ? 后的查询参数，只要路径
  let route;
  // 非法百分号编码（例如不完整的 %E0）会让 decodeURIComponent 抛 URIError：返回 400 并停止处理。
  try { route = decodeURIComponent(rawRoute); }               // 浏览器会把中文/空格等编码成 %XX，必须解码
  catch (e) { res.writeHead(400); res.end("bad request"); return; }
  let filePath = path.resolve(ROOT, route === "/" ? "index.html" : route.replace(/^\/+/, "")); // 拼出要读的文件
  // 安全防线：防止目录穿越（../ 逃出网站根目录偷读系统文件；用 resolve + 根目录前缀校验）
  // path.resolve 会先归一化 .. 和 .；随后要求结果就是 ROOT 本身，或以“ROOT + 路径分隔符”开头。
  // 末尾的分隔符很关键：只写 startsWith(ROOT) 会让同级的 maomao-site-secret 之类目录也误被视为在站内。
  // 校验失败统一回 403 forbidden，并且不进入后面的 stat/readFile。注意这是开发者本地预览的防线，不是线上 WAF。
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    res.end("forbidden");
    return;
  }
  // 目录路径：自动找目录里的 index.html（例如访问 /games/ → 读 games/index.html）
  // statSync 抛错多半是不存在；这里故意不立刻报错，而是留到 readFile 的 404 分支。
  try {
    const stats = fs.statSync(filePath);
    if (stats.isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
  } catch (e) { /* 文件不存在则交给下面处理 */ }
  // 2026-12-23 资源瘦身：TTS 模型不再入库；本地预览时从仓库外 _offsite-assets/tts/models 提供
  // 只在“网站根目录下没有该文件”且请求的是 /tts-web/models/ 前缀时回退；仓库内已存在的资源优先。
  // altRoot 是允许访问的模型目录边界，下面同样用 altRoot + 分隔符做前缀校验，避免 ../ 读取仓库外其他文件。
  // 注意：这里只处理静态模型文件的缺失回退，不会改变任何接口、也不代表线上部署也走这个备用目录。
  if (!fs.existsSync(filePath) && route.startsWith('/tts-web/models/')) {
    const alt = path.resolve(ROOT, '..', '_offsite-assets', 'tts', 'models', route.slice('/tts-web/models/'.length));
    const altRoot = path.resolve(ROOT, '..', '_offsite-assets', 'tts', 'models');
    if (alt.startsWith(altRoot + path.sep) && fs.existsSync(alt)) filePath = alt;
  }
  // 读文件并返回
  // readFile 回调是异步的：err 非空（例如不存在、无权限）时返回 404；否则按扩展名选 MIME。
  // 这里没有单独区分 500，也不缓存 ETag；属于最简单的本地预览用途，别当生产静态服务器使用。
  fs.readFile(filePath, (err, content) => {
    if (err) {                                               // 文件不存在 → 404
      res.writeHead(404);
      res.end("404 Not Found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();        // 拿扩展名
    // 未登记扩展名一律按二进制流（application/octet-stream）返回，避免浏览器把未知文本当 HTML 执行。
    // 若线上新增字体/媒体类型，再往 MIME 表补对应项；不要把用户可控内容标成 text/html。
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" }); // 按类型给响应头
    res.end(content);
  });
});

// 启动监听：打印地址
// 回调只在端口成功绑定后执行；这里只是方便人看的两行提示，不表示服务已经通过公网验收。
server.listen(PORT, () => {
  console.log("预览服务器已启动：http://localhost:" + PORT);
  console.log("打开 http://localhost:" + PORT + "/ 查看效果");
});
