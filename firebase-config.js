// firebase-config.js —— 你的 Firebase Web 配置
// 作用：把 Firebase 的 Web 配置挂到全局 window.FIREBASE_CONFIG，
//       供 login.js (Firebase Auth 登录) 等页面初始化时读取。
// ⚠️ 安全说明：这些是 Firebase Web 端的公开配置（网页直连 Firebase 必须内嵌），
//    不算密钥；真正的安全靠 Firebase 控制台的「安全规则」(Security Rules) 控制。
// 加载方：index.html、owner/index.html、blog/index.html、blog/post.html、tts-web/index.html，
// 以及部分游戏工具页（如 games/users.html、games/admin.html）；以各页实际的 script 引用为准。
// 使用方：各页面引入的 Firebase 兼容版 SDK，以及 login.js（isConfigReady()/initFirebase()）、owner/owner.js、
// blog/dynamic.js 与 blog/blog-admin.js 等脚本；它们读取这个全局对象。本文件自身不初始化 Firebase、不登录、不发请求。
// 修改注意点：改完要同步递增所有引用页的 ?v= 版本参数，并递增 sw.js 的 CACHE_NAME（本轮只补注释，不改数值）。
// 本路径虽不在 sw.js 的 CORE_ASSETS 预缓存清单里，但运行时的同源 GET 仍会被 SW 按 URL 缓存，
// 所以不能跳过 ?v= 递增。新增或替换字段前先确认它属于可公开的 Web 配置：
// 不要放入服务账号私钥、Firestore 管理凭据或第三方密钥；Web API Key 只是项目标识，权限由服务端安全规则把关。
window.FIREBASE_CONFIG = {
    apiKey: "AIzaSyCa7M7dFqDlilAtniesykU97PWb--S_EX8",        // Web API Key：识别项目用（公开值，无需保密）
    authDomain: "maomao-3c9ef.firebaseapp.com",               // 认证域名：登录重定向/邮箱验证邮件显示用
    projectId: "maomao-3c9ef",                                // Firebase 项目 ID（数据路径、规则都挂它下面）
    storageBucket: "maomao-3c9ef.firebasestorage.app",        // 云存储桶：存头像/图片等（本站在用可改）
    messagingSenderId: "596625948370",                        // 消息发送者 ID（FCM 推送用）
    appId: "1:596625948370:web:d0ee0538dfd67b99a2b70b",       // Web 应用实例 ID：Firebase 初始化必填项
    measurementId: "G-5VKVDR13E3"                             // Google Analytics 测量 ID（埋点统计用）
};
