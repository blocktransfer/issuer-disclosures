const assert = require("node:assert/strict");
const test = require("node:test");
const { checkManifest } = require("./validate-meetings");
const src = "https://issuers.info/meetings/v1.json";
const notice = "def/test-meeting.pdf";
const sample = {
  id: "demo-scheduled", title: "Synthetic annual meeting", issuerCik: "9999999999",
  startsAt: "2027-01-20T13:00:00Z", status: "scheduled",
  issuerPage: "https://issuers.info/9999999999/",
  noticeUrl: "https://issuers.info/9999999999/" + notice,
};
const input = (...meetings) => ({ schemaVersion: 1, source: src, updatedAt: "2026-12-17T12:00:00Z", meetings });
const context = {
  readIssuer: () => '<body data-tad-status="active"><a href="' + notice + '">Notice</a></body>',
  hasNotice: () => true,
};
test("empty unpublished record and synthetic approved notice validate", () => {
  checkManifest({ ...input(), updatedAt: null }, context);
  checkManifest(input(sample), context);
});
test("archived or noindex issuers and unpublished notices cannot appear", () => {
  for (const overrides of [
    { readIssuer: () => '<body data-tad-status="archived">' },
    { readIssuer: () => '<meta content="noindex"><body data-tad-status="active">' },
    { readIssuer: () => '<body data-tad-status="active">' },
    { readIssuer: () => '<body data-tad-status="active"><!-- <a href="' + notice + '">draft</a> -->' },
    { hasNotice: () => false },
  ]) assert.throws(() => checkManifest(input(sample), { ...context, ...overrides }));
});
test("duplicate, invalid and cross-issuer records are rejected", () => {
  assert.throws(() => checkManifest(input(sample, sample), context), /duplicate/);
  assert.throws(() => checkManifest(input({ ...sample, startsAt: "2027-02-30T13:00:00Z" }), context), /Invalid/);
  assert.throws(() => checkManifest(input({ ...sample, noticeUrl: "https://issuers.info/123/" + notice }), context));
  assert.throws(() => checkManifest(input({ ...sample, privateEmail: "not-a-real-address" }), context), /Invalid/);
});
test("watch origin must be approved and a cancelled meeting cannot have a watch link", () => {
  const watchUrl = "https://watch.example.test/meeting";
  assert.throws(() => checkManifest(input({ ...sample, watchUrl }), context), /approved/);
  checkManifest(input({ ...sample, watchUrl }), { ...context, approvedWatchOrigins: ["https://watch.example.test"] });
  assert.throws(() => checkManifest(input({ ...sample, status: "cancelled", watchUrl }), context), /Cancelled/);
});
