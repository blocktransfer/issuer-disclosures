import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { inspectIssuer, readFeed, visibleRecords } from "../../activity/model.mjs";
const origin = "https://issuers.info";
const stamp = "2026-12-10T12:00:00Z";
const active = '<html><head><title>Fixture - Issuers.info</title></head><body data-tad-status="active"><a href="doc/fixture.pdf">Notice</a></body></html>';
const disclosure = { issuerCik: "9999999901", issuerPage: origin + "/9999999901/", publishedAt: stamp,
  title: "Synthetic document", documentUrl: origin + "/9999999901/doc/fixture.pdf" };
const feed = disclosures => ({ schemaVersion: 1, updatedAt: stamp, disclosures });

test("actual bundled sources list no records and archived pages cannot supply names", () => {
  for (const [file, kind] of [["activity/v1.json","disclosure"],["meetings/v1.json","meeting"]])
    assert.equal(readFeed(JSON.parse(readFileSync(file)), kind).records.length, 0);
  for (const cik of ["1846058","1984803"])
    assert.equal(inspectIssuer(readFileSync(cik + "/index.html", "utf8")), null);
});

test("requires active pages and allowlisted same-issuer links, despite malformed seeds", () => {
  assert.equal(inspectIssuer(active)?.name, "Fixture");
  assert(inspectIssuer(active)?.links.has("doc/fixture.pdf"));
  assert.equal(inspectIssuer(active, "googlebot: noindex"), null);
  assert.equal(inspectIssuer(active.replace('="active"', '="archived"')), null);
  assert.equal(inspectIssuer(active.replace("<title>", '<meta name="robots" content="noindex"><title>')), null);
  assert.throws(() => readFeed(feed([{ ...disclosure, documentUrl: "https://example.invalid/fixture.pdf" }]), "disclosure"));
  assert.throws(() => readFeed(feed([{ ...disclosure, documentUrl: origin + "/9999999902/doc/fixture.pdf" }]), "disclosure"));
  assert.throws(() => readFeed(feed([{ ...disclosure, publishedAt: "2026-02-30T00:00:00Z" }]), "disclosure"));
});

test("comparison filters by issuer, type, and time without discarding cancellations", () => {
  const main = readFeed(feed([disclosure]), "disclosure").records[0];
  const meeting = { ...main, kind: "meeting", date: "2026-12-26T13:00:00Z", status: "cancelled" };
  const now = Date.parse("2026-12-17T00:00:00Z");
  assert.deepEqual(visibleRecords([main,meeting], { issuer: main.cik, kind: "meeting", period: "upcoming" }, now), [meeting]);
  assert.deepEqual(visibleRecords([main,meeting], { period: "30" }, now), [main]);
  assert.deepEqual(visibleRecords([main,meeting], { issuer: "9999999902" }, now), []);
});
