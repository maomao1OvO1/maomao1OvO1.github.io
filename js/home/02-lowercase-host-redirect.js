/* ════════════════════════════════════════════════════════════════
   文件：js/home/02-lowercase-host-redirect.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：域名大小写统一：GitHub Pages 大小写同站，Firebase 授权域名区分大小写 → 一律跳小写
   注意：页面里用 <script src> 同步引入（无 defer），保证与拆分前完全相同的执行时机
   【新手补充】
   - 被谁加载：index.html 的 head 里紧接着 01 兜底脚本同步加载（当前 ?v=1）；不依赖 DOM，也不发数据请求。
   - 原因：例如 Maomao1OvO1.github.io 在 GitHub Pages 仍能打开同一站点，但 Firebase Auth 的授权域名按字面匹配，
     大小写不同可能导致登录/弹窗被拒（auth/unauthorized-domain）；所以在页面最早阶段把默认域名规范成小写。
   - 主要流程：确认 hostname 含 github.io 且存在大写字母 → 在完整 href 里定位 authority（主机+可选端口）那一段 →
     只把其中的 hostname 换成小写，保留协议、路径、查询参数与 #hash → 用 location.replace 同址跳转。
   - 注意：自定义域名 maomaowang.top 不含 github.io，不走此分支；该脚本只归一化主机名，不负责登录授权逻辑。
     改它要同步 index.html 的 ?v= 与 sw.js 缓存版本，保持页面最早执行时机，别改成异步延后。
   ═══════════════════════════════════════════════════════════════ */

// #maomao-lc-redirect 域名大小写统一：GitHub Pages 大小写同站，但 Firebase 授权域名区分大小写 → 强制全小写
// location.hostname 是不含端口的域名，location.host 可能还带 :port；href.indexOf(location.host) 找到 authority 区块在整条 URL 的位置。
// 条件同时限定 github.io 与“不等于自己的小写形式”，没有大写时不会反复跳转。__i 是旧内联脚本留下的全局变量名，原样保留。
// 若条件成立，slice 前段（协议与 //）+ 小写主机名 + 从 location.host 之后开始的后段（路径/查询/hash）拼出新地址，location.replace 不留历史记录。
// 注意后段是从 host（含可能的端口）之后开始切，替换时只写回 hostname，因此本逻辑适合 GitHub Pages 默认的无显式端口地址；
// 若将来在显式非默认端口预览还出现大写主机名，端口会被丢掉，这属原实现边界，只标注不修改。
if (location.hostname.indexOf("github.io") >= 0 && location.hostname !== location.hostname.toLowerCase()) {
  var __i = location.href.indexOf(location.host);
  location.replace(location.href.slice(0, __i) + location.hostname.toLowerCase() + location.href.slice(__i + location.host.length));
}
