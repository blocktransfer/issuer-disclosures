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
const document = (body, head = "") =>
  '<!doctype html><html><head><title>Issuer</title>' + head +
  '</head><body data-tad-status="active">' + body + '</body></html>';
const context = {
  readIssuer: () => document('<a href="' + notice + '">Notice</a>'),
  hasNotice: () => true,
};
test("empty unpublished record and synthetic approved notice validate", () => {
  checkManifest({ ...input(), updatedAt: null }, context);
  checkManifest(input(sample), context);
});
test("archived or noindex issuers and unpublished notices cannot appear", () => {
  for (const overrides of [
    { readIssuer: () => document('<a href="' + notice + '">Notice</a>').replace('active', 'archived') },
    { readIssuer: () => document('<a href="' + notice + '">Notice</a>', '<meta name="robots" content="noindex">') },
    { readIssuer: () => document('') },
    { readIssuer: () => document('<!-- Draft notice, not a published link. -->') },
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

test("only parsed links in valid issuer documents count", () => {
  const verify = html => checkManifest(input(sample), { ...context, readIssuer: () => html });
  verify(document('<a class="notice" href="' + notice + '">Meeting notice</a>'));
  assert.throws(() => verify(document('<p>Meeting notice is being prepared.</p>')), /linked/);
  assert.throws(() => verify(document('<p>Meeting notice is being prepared.</p>').slice(0, -7) + '<'), /indexable/);
});

test("public identity is inherited, changes with the page, and never guessed", () => {
  const fromPage = (ticker, name = "Example Company") => {
    const html = document('<a href="' + notice + '">Notice</a>',
      ticker ? '<meta name="issuer:ticker" content="' + ticker + '">' : '')
      .replace('<title>Issuer</title>', '<title>' + name + ' - Issuers.info</title>');
    return checkManifest(input(sample), { ...context, readIssuer: () => html }).meetings[0];
  };
  assert.deepEqual(fromPage("EXM"), { ...sample, issuerName: "Example Company", ticker: "EXM" });
  assert.deepEqual(fromPage("NEW", "New Company"), { ...sample, issuerName: "New Company", ticker: "NEW" });
  assert.deepEqual(fromPage(), { ...sample, issuerName: "Example Company" });
  assert.throws(() => checkManifest(input({ ...sample, ticker: "EXM" }), context), /Invalid/);
  assert.throws(() => checkManifest(input({ ...sample, issuerName: "Manually entered" }), context), /Invalid/);
});
