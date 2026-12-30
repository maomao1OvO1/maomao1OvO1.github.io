/* ════════════════════════════════════════════════════════════════
   文件：js/home/07-td-update-button.js
   来源：2026-09-18 从 index.html 内联脚本原样拆分（内容逐字节未改，只搬了位置）
   用途：塔防更新日志按钮交互
   注意：页面里用 <script src> 同步引入（无 defer），保证与拆分前完全相同的执行时机
   【新手补充】
   - 被谁加载：index.html 底部同步引入（当前 ?v=7）；页面里靠上的 id="tdUpdateBtn" 是塔防更新按钮，脚本只操作它。
   - 依赖：DOM 元素、浏览器 fetch/confirm/alert、新仓库 https://maomaowang.top/maomao-td/version.json 发布的版本清单（含 version、versionCode、
     可选的 date、size、note、url）。无外网 API、无 storage、无账号权限；数据是静态 JSON，不是用户可编辑输入。
   - 额外依赖 MMIcon：按钮文案不是直接写 textContent，而是调用 MMIcon.set(按钮, 文案)——site-icons.js 提供的全局工具，
     会把普通文字安全转义写入，并把文案里已批准的图标字符换成原创 PNG。site-icons.js 在 index.html 头部同步加载、早于本脚本；
     若它缺失或加载失败，点击时第一句 MMIcon.set 会抛 ReferenceError，后面的 fetch 不会发出（这一句不在 fetch 的 catch 内）。
   - 主要流程：点按钮 → 临时显示“正在检查…” → 请求带时间戳且禁用缓存的版本清单 → 成功恢复按钮文字并弹出 confirm
     展示版本/日期/大小/说明 → 用户点确定才跳去清单里的下载地址（没有 url 时落到默认 APK 相对路径）；取消则不发下载。
   - 失败回退：HTTP 非 2xx、网络错误或 JSON 解析失败都进入 catch，恢复按钮文案并 alert 原因；不会自动下载或跳转。
   - 修改注意：本文件只负责检查更新，不改 APK 文件；发布新版本应改对应版本清单本身。`?t=`+Date.now() 只是打破 URL 缓存，
     不改清单版本号；改本脚本后要同步引用页 ?v= 与 sw.js 缓存版本。按钮请求期间没有禁用，重复点击可能并发发多次请求（现状）。
   ═══════════════════════════════════════════════════════════════ */

// 立即执行函数（IIFE）：把按钮引用、回调等局部变量封住，不向 window 添加新名字。
(function(){
  // getElementById('tdUpdateBtn') 只找本页的更新按钮；如果当前页面没有塔防更新卡片（null），立即退出，其他页面不报错。
  var b = document.getElementById('tdUpdateBtn');
  if (!b) return;
  // click 事件回调（无显式参数、无返回值；事件对象不使用）：副作用是改按钮文案、发请求，并可能打开 confirm/alert 或跳转。
  // 点击后先显示“正在检查…”给反馈；此时并没有禁用按钮，用户连点仍可再进一次回调，每次都是独立请求链，属原样保留的行为。
  b.addEventListener('click', async function(){
    // 第二阶段：搜索/加载标识复用已批准的 icon-ui-search（原 🔎 与按钮里的写法 🔍 是同概念），
    // 用 MMIcon.set 输出 PNG + 纯文字，检查期间按钮仍保持原来的可读文案与点击区域。
    MMIcon.set(b, '🔍 正在检查…');
    // 请求塔防更新清单：?t=当前毫秒时间戳让 URL 每次不同，cache:'no-store' 告诉浏览器不要读/写 HTTP 缓存，
    // 两层一起避免拿到旧版本清单。改为绝对地址，指向独立仓库 maomao-td 的 GitHub Pages（与主站同域 /maomao-td/ 路径）。
    fetch('https://maomaowang.top/maomao-td/version.json?t=' + Date.now(), { cache: 'no-store' })
      // 回调参数 r：fetch 的 Response。非 2xx 当失败抛错误；否则解析为 JSON，解析失败或 HTML 错误页同样去 catch。
      .then(function(r){ if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      // 回调参数 j：解析后的版本清单对象。先恢复按钮文字，再拼提示文案；version/versionCode 必填，日期/大小/更新说明若缺/空则省略对应行。
      // 用 confirm 让用户明确决定是否现在下载：取消什么都不做；确定才让 location.href 导航到 j.url（由静态清单配置），
      // 未配置 url 时退回同目录默认 APK。j 里字段来自本站清单而非用户输入，但仍需保证发布清单可信，别把 url 指向恶意文件。
      .then(async function(j){
        MMIcon.set(b, '🔄 检查更新（看是否已是最新版）');
        var msg = '最新版本：v' + j.version + '（' + j.versionCode + '）'
                + (j.date ? '\n发布时间：' + j.date : '')
                + (j.size ? '\n安装包大小：' + j.size : '')
                + (j.note ? '\n更新内容：' + j.note : '')
                + '\n\n要现在下载吗？';
        if (await window.MMDialog.confirm(msg, { title: '检查更新', okText: '现在下载', cancelText: '取消' })){
          location.href = j.url || 'https://github.com/maomao1OvO1/maomao-td/releases/download/td-v9.22/maomao-td-latest.apk';
        }
      })
      // 失败回调参数 e：Error/其他异常。恢复原按钮文案并用 alert 给出 e.message（没有就用通用网络文案），无自动重试；不跳转。
      .catch(function(e){
        MMIcon.set(b, '🔄 检查更新（看是否已是最新版）');
        alert('检查更新失败：' + (e && e.message ? e.message : '网络不可用'));
      });
  });
})();
