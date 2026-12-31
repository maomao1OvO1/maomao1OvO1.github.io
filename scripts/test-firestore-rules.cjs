#!/usr/bin/env node
// 运行（必须通过 Firebase Emulator，不可指向真实 Firestore）：
//   firebase emulators:exec --only firestore --project demo-maomao --config firebase.json \
//     "node scripts/test-firestore-rules.cjs"
// 说明：优先使用 Firebase CLI + 对应 JDK 启动临时 Firestore Emulator（端口 8089，配置见 firebase.json）；
//   emulators:exec 会自动设置 FIRESTORE_EMULATOR_HOST/GCLOUD_PROJECT。测试只用 Firebase Emulator 接受的无签名
//   JWT（alg:none）模拟站长 email_verified / ownerPasskey 与普通用户，不涉及任何真实密钥、Token 或线上数据。
//   脚本有硬性守卫：只允许 127.0.0.1 的 emulator 与 demo- 项目，任何真实项目/远程地址立即退出。
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const ROOT = path.resolve(__dirname, '..');
const RULES = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8');
const OWNER_UID = (RULES.match(/request\.auth\.uid == "([^"]+)"/) || [])[1];
const OWNER_PASSKEY_UID = OWNER_UID;
const NORMAL_UID = 'rules-test-normal-user';
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '';
const PROJECT = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT || '';
if (!/^127\.0\.0\.1:8089$/.test(HOST)) {
  console.error('拒绝运行：FIRESTORE_EMULATOR_HOST 必须是 127.0.0.1:8089（请使用 firebase emulators:exec 启动本例）。实际=' + HOST);
  process.exit(2);
}
if (!/^demo-[a-z0-9-]+$/.test(PROJECT)) {
  console.error('拒绝运行：GCLOUD_PROJECT 必须是 demo- 开头的模拟项目，实际=' + PROJECT);
  process.exit(2);
}
if (!OWNER_UID) { console.error('无法从 firestore.rules 读取站长 UID'); process.exit(2); }
const BASE = 'http://' + HOST + '/v1/projects/' + PROJECT + '/databases/(default)/documents';
const nowSec = Math.floor(Date.now() / 1000);
// 把 JSON 值编码为 base64url：参数 value 任意可 JSON 序列化值，返回字符串；仅用于模拟器无签名 JWT。
function b64u(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
// 仅 Emulator 接受的无签名 JWT；请求体/命令不打印它。真实环境绝不可复用。
// 生成仅 Emulator 接受的无签名 JWT：参数 uid 用户 ID、extra 额外声明，返回 token 字符串；
// 不写入文件、不打印、不用于真实 Firebase；调用前已由文件顶部守卫限定 demo 项目与本机 emulator。
function fakeIdToken(uid, extra) {
  const payload = Object.assign({
    iss: 'https://securetoken.google.com/' + PROJECT,
    aud: PROJECT,
    sub: uid,
    user_id: uid,
    iat: nowSec,
    exp: nowSec + 3600,
    firebase: { identities: {}, sign_in_provider: 'password' }
  }, extra || {});
  return b64u({ alg: 'none', typ: 'JWT' }) + '.' + b64u(payload) + '.';
}
const TOKENS = {
  ownerEmail: fakeIdToken(OWNER_UID, { email_verified: true, email: 'rules-owner@example.test' }),
  ownerPasskey: fakeIdToken(OWNER_PASSKEY_UID, { email_verified: false, ownerPasskey: true }),
  ownerNeither: fakeIdToken(OWNER_UID, { email_verified: false }),
  normalEmail: fakeIdToken(NORMAL_UID, { email_verified: true }),
  otherUidPasskey: fakeIdToken(NORMAL_UID, { email_verified: false, ownerPasskey: true })
};
const results = [];
// 调用 Firestore Emulator REST API：参数 method/docPath/token/fields，返回 {status,json}；
// 副作用只发生在临时 emulator 数据中，不连接真实项目。
async function request(method, docPath, token, fields) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await fetch(BASE + docPath, { method, headers, body: fields ? JSON.stringify({ fields }) : undefined });
  let json = null;
  try { json = await res.json(); } catch (e) {}
  return { status: res.status, json };
}
// 执行一条规则断言：参数依次为用例名、请求方法、文档路径、token、fields、期望状态（数字或数组）；
// 无返回值，结果写入 results 并打印 PASS/FAIL；失败不抛异常，由末尾汇总统一 exit(1)。
async function expect(name, method, docPath, token, fields, expected) {
  const r = await request(method, docPath, token, fields);
  const ok = Array.isArray(expected) ? expected.includes(r.status) : r.status === expected;
  if (!ok) {
    results.push({ name, ok: false, detail: '期望 ' + expected + '，实际 ' + r.status + ' ' + (r.json && r.json.error ? r.json.error.status : '') });
    console.error('FAIL ' + name + '：期望 ' + expected + '，实际 ' + r.status);
  } else {
    results.push({ name, ok: true });
    console.log('PASS ' + name);
  }
}
function str(v) { return { stringValue: v }; }
function bool(v) { return { booleanValue: v }; }
function integer(v) { return { integerValue: String(v) }; }
function scoreFields(game, score, extra) {
  return Object.assign({ game: str(game), name: str('rules-test'), score: integer(score), ts: integer(Date.now()) }, extra || {});
}
function announcementFields(extra) {
  return Object.assign({
    enabled: bool(true), id: str('rules-test-ann'), text: str('规则单测公告（模拟器内）'),
    pages: str('all'), updatedAt: { timestampValue: new Date().toISOString() }
  }, extra || {});
}
(async () => {
  // 1) 站长两条通道：email_verified 与 ownerPasskey 都能写站长专属集合；普通用户/其它 UID/空通道拒绝。
  await expect('owner email_verified 写公告 200', 'PATCH', '/site_announcement/current', TOKENS.ownerEmail, announcementFields(), 200);
  await expect('owner ownerPasskey 写公告 200', 'PATCH', '/site_announcement/current', TOKENS.ownerPasskey, announcementFields(), 200);
  await expect('普通用户写公告 403', 'PATCH', '/site_announcement/current', TOKENS.normalEmail, announcementFields(), 403);
  await expect('站长无任何身份通道 403', 'PATCH', '/site_announcement/current', TOKENS.ownerNeither, announcementFields(), 403);
  await expect('其它 UID 伪造 ownerPasskey 声明 403', 'PATCH', '/site_announcement/current', TOKENS.otherUidPasskey, announcementFields(), 403);
  await expect('未登录写公告 403', 'PATCH', '/site_announcement/current', null, announcementFields(), 403);
  await expect('公告非法字段 403', 'PATCH', '/site_announcement/current', TOKENS.ownerPasskey, announcementFields({ extra: str('no') }), 403);
  await expect('公告公开读 200', 'GET', '/site_announcement/current', null, null, 200);
  // 2) 站长专属数据：ownerPasskey 可写；公开 special 可读；scores 删除仅站长且 ownerPasskey 可用。
  const special = { names: { arrayValue: { values: [str('rules-test')] } } };
  await expect('ownerPasskey 写 special 200', 'PATCH', '/special/rules-test', TOKENS.ownerPasskey, special, 200);
  await expect('普通用户写 special 403', 'PATCH', '/special/rules-test', TOKENS.normalEmail, special, 403);
  await expect('special 公开读 200', 'GET', '/special/rules-test', null, null, 200);
  await expect('tictactoe 合法成绩公开写 200', 'PATCH', '/scores/rules-test-ttt', null, scoreFields('tictactoe', 3), 200);
  await expect('chess 旧游戏合法成绩公开写 200', 'PATCH', '/scores/rules-test-chess', null, scoreFields('chess', 2), 200);
  await expect('未知游戏成绩 403', 'PATCH', '/scores/rules-test-bad', null, scoreFields('not-a-game', 1), 403);
  await expect('tictactoe 超上限成绩 403', 'PATCH', '/scores/rules-test-big', null, scoreFields('tictactoe', 1000001), 403);
  await expect('成绩额外字段 403', 'PATCH', '/scores/rules-test-extra', null, scoreFields('tictactoe', 3, { extra: str('no') }), 403);
  await expect('普通用户删除成绩 403', 'DELETE', '/scores/rules-test-ttt', TOKENS.normalEmail, null, 403);
  await expect('ownerPasskey 删除成绩 200', 'DELETE', '/scores/rules-test-ttt', TOKENS.ownerPasskey, null, 200);
  // 3) 2026-12-31 新集合：即使站长 ownerPasskey 也必须被显式拒绝（只有 Admin SDK 可管理）。
  for (const doc of ['/visit_logs/rules-test', '/owner_passkeys/rules-test', '/owner_passkey_challenges/rules-test', '/owner_api_tokens/rules-test', '/owner_api_audit/rules-test']) {
    await expect('ownerPasskey 读取 ' + doc + ' 403', 'GET', doc, TOKENS.ownerPasskey, null, 403);
    await expect('ownerPasskey 写入 ' + doc + ' 403', 'PATCH', doc, TOKENS.ownerPasskey, { x: str('no') }, 403);
  }
  // 4) 草稿保护回归：未发布博客仅站长可读，发布后公开可读（postOk 字段齐全）。
  const post = {
    title: str('规则单测'), slug: str('rules-test-post'), type: str('article'), date: str('2026-12-31'), updated: str('2026-12-31'),
    tags: { arrayValue: { values: [] } }, summary: str(''), cover: str(''), content: str('正文'),
    published: bool(false), createdAt: { timestampValue: new Date().toISOString() }, updatedAt: { timestampValue: new Date().toISOString() }
  };
  await expect('ownerPasskey 写博客草稿 200', 'PATCH', '/blog_posts/rules-test-post', TOKENS.ownerPasskey, post, 200);
  await expect('未登录读未发布草稿 403', 'GET', '/blog_posts/rules-test-post', null, null, 403);
  await expect('ownerPasskey 读草稿 200', 'GET', '/blog_posts/rules-test-post', TOKENS.ownerPasskey, null, 200);
  post.published = bool(true);
  await expect('ownerPasskey 发布博客 200', 'PATCH', '/blog_posts/rules-test-post', TOKENS.ownerPasskey, post, 200);
  await expect('未登录读已发布博客 200', 'GET', '/blog_posts/rules-test-post', null, null, 200);
  const bad = Object.assign({}, post, { slug: str('rules-test-post') });
  bad.extra = str('no');
  await expect('博客非法字段 403', 'PATCH', '/blog_posts/rules-test-post', TOKENS.ownerPasskey, bad, 403);
  const failed = results.filter((r) => !r.ok);
  console.log('\n==== Firestore 规则单测：' + (results.length - failed.length) + ' PASS / ' + failed.length + ' FAIL ====');
  if (failed.length) { for (const f of failed) console.error(f.name + '：' + f.detail); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
