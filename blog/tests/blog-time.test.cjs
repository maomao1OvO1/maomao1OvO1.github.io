// 博客时间规则单元测试：日期-only 旧数据兼容、带分钟日期、跨时区转换、新建默认时间。
// 运行：node --test blog/tests/blog-time.test.cjs
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const BT = require("../blog-time.js");

test("旧 date-only 兼容：只显示日期，补齐 ISO 时按北京时间 00:00", () => {
  const p = BT.parse("2026-12-29");
  assert.equal(p.hasTime, false);
  assert.equal(p.value, "2026-12-29");
  assert.equal(p.label, "2026-12-29");
  assert.equal(p.iso, "2026-12-29T00:00:00+08:00");
  assert.equal(BT.toInputValue("2026-12-29"), "2026-12-29T00:00");
});

test("带分钟的日期：保存/显示/ISO 不丢分钟", () => {
  const p = BT.parse("2026-12-29T16:43");
  assert.equal(p.hasTime, true);
  assert.equal(p.value, "2026-12-29T16:43");
  assert.equal(p.label, "2026-12-29 16:43");
  assert.equal(p.iso, "2026-12-29T16:43:00+08:00");
  assert.equal(BT.fromInputValue("2026-12-29T16:43"), "2026-12-29T16:43");
});

test("跨时区转换：UTC 当天 08:43 是北京时间 16:43；跨日也按北京时间", () => {
  assert.equal(BT.parse("2026-12-29T08:43:00Z").label, "2026-12-29 16:43");
  assert.equal(BT.parse("2026-12-29T16:43:00+08:00").label, "2026-12-29 16:43");
  assert.equal(BT.parse("2026-12-29T03:43:00-05:00").label, "2026-12-29 16:43");
  assert.equal(BT.parse("2026-12-28T16:30:00Z").label, "2026-12-29 00:30");
});

test("新建文章默认时间：按北京时间当前分钟，不是 date-only 或固定 00:00", () => {
  const realNow = Date.now;
  Date.now = () => Date.parse("2026-12-29T08:43:24Z");
  try {
    const v = BT.nowInputValue();
    assert.equal(v, "2026-12-29T16:43");
    assert.match(v, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    assert.notEqual(v.slice(11), "00:00");
  } finally {
    Date.now = realNow;
  }
});

test("toInputValue/fromInputValue 对带时间值不改成 00:00", () => {
  assert.equal(BT.toInputValue("2026-12-29T16:43"), "2026-12-29T16:43");
  assert.equal(BT.fromInputValue("2026-12-29T16:43"), "2026-12-29T16:43");
});

test("站长中心：新建文章默认用 nowInput，且保存校验拒绝无依据的 T00:00", () => {
  const src = fs.readFileSync(path.join(__dirname, "../../owner/owner.js"), "utf8");
  assert.match(src, /\$\("pDate"\)\.value = nowInput\(\)/);
  assert.match(src, /发布时间请精确到分钟，不要停在 00:00/);
});
