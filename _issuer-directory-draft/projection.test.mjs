import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./synthetic-demo.mjs";
import { createDirectoryHandler, fields, project, version } from "./projection.mjs";
import { renderDirectory } from "./render.mjs";

const cik = fixture.CIK.N;
const base = "https://example.invalid/api/v1/issuers";
const request = (suffix = "", options) => new Request(base + suffix, options);
const expectIssuer = { cik, issuerName: "Fictional Example Issuer", ticker: "DEMO", description: "Synthetic fixture; not an issuer listing." };

test("current rows project directly with documented types and no unknown fields", () => {
  assert.deepEqual(project(fixture, cik), expectIssuer);
  assert.equal(project({ ...fixture, CIK: { S: cik } }, cik), null);
  assert.equal(project(fixture, "12"), null);
  assert.equal(project({ ...fixture, name: { S: "Bad\nname" } }, cik), null);
  assert.equal(project({ ...fixture, desc: { N: "4" } }, cik), null);
  assert.equal(project({ ...fixture, ticker: { S: "not valid" } }, cik), null);
  const { ticker, ...without } = fixture;
  assert.equal(Object.hasOwn(project(without, cik), "ticker"), false);
  assert.equal(project(null, cik), null);
});

test("exact point lookup separates row removal from malformed data and errors", async () => {
  let row = fixture;
  const calls = [];
  const handler = createDirectoryHandler({ getItem: async args => { calls.push(args); return row; } });
  assert.equal((await handler(request("/0" + cik))).status, 404);
  assert.equal((await handler(request("/" + cik, { method: "POST" }))).status, 405);
  assert.equal(calls.length, 0);
  const response = await handler(request("/" + cik));
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { version, issuer: expectIssuer });
  assert.deepEqual(calls[0], { key: { CIK: { N: cik } }, fields, consistentRead: true });
  row = undefined;
  assert.equal((await handler(request("/" + cik))).status, 404);
  row = {};
  assert.equal((await handler(request("/" + cik))).status, 503);
});

test("bounded listing discovers current rows without a second approval list", async () => {
  let rows = Array.from({ length: 51 }, (_, i) => ({ ...fixture, CIK: { N: String(i + 10) } }));
  const handler = createDirectoryHandler({ listItems: async ({ afterCik, fields: wanted, limit }) => {
    assert.deepEqual(wanted, fields); assert.equal(limit, 51);
    return rows.filter(row => Number(row.CIK.N) > Number(afterCik || 0));
  } });
  const page = await (await handler(request())).json();
  assert.equal(page.issuers.length, 50);
  assert.equal(page.nextAfter, "59");
  const last = await (await handler(request("?after=59"))).json();
  assert.deepEqual(last, { version, issuers: [{ ...expectIssuer, cik: "60" }], nextAfter: null });
  assert.equal((await handler(request("?after=not-a-cik"))).status, 400);
  rows = [];
  assert.deepEqual(await (await handler(request())).json(), { version, issuers: [], nextAfter: null });
});

test("renderer escapes public values and searches without linking archived pages", async () => {
  const get = () => Response.json({ version, issuers: [{ cik, issuerName: "<b>& Fiction", ticker: "DEMO" }], nextAfter: null });
  const html = await renderDirectory(get, "demo");
  assert.match(html, /&lt;b&gt;&amp; Fiction/);
  assert.doesNotMatch(html, /href=/);
  assert.match(await renderDirectory(get, "not-a-match"), /No issuers match/);
  await assert.rejects(renderDirectory(() => Response.json({ version,
    issuers: [{ ...expectIssuer, privateField: false }], nextAfter: null })), /Invalid/);
});

test("disclosed nested documents and insiders preserve only validated public data", () => {
  const href = "https://www.issuers.info/" + cik + "/BAL/synthetic.pdf";
  const document = { M: { href: { S: href }, start: { S: "2026-1-2" }, end: { S: "2026-12-31" },
    unrecognized: { S: "NOT_PUBLIC_FIXTURE" } } };
  const row = { ...fixture, EIN: { N: "000123456" }, phone: { N: "0000000000" }, public: { BOOL: false },
    docs: { M: { BAL: { M: { annual: { L: [document] } } } } },
    insiders: { M: { "Synthetic Person": { M: { director: { BOOL: true },
      male: { BOOL: false }, role: { S: "Example role" }, unrecognized: { S: "NOT_PUBLIC_FIXTURE" } } } } } };
  const projected = project(row, cik);
  assert.equal(projected.EIN, "000123456");
  assert.equal(projected.public, false);
  assert.deepEqual(projected.documents, [{ type: "BAL", frequency: "annual", start: "2026-01-02", end: "2026-12-31", href }]);
  assert.deepEqual(projected.insiders, [{ name: "Synthetic Person", director: true, male: false, role: "Example role" }]);
  assert.doesNotMatch(JSON.stringify(projected), /NOT_PUBLIC_FIXTURE|SYNTHETIC_OMIT/);
  document.M.href.S = href.replace(cik, "9999999992");
  assert.equal(project(row, cik), null);
  document.M.href.S = href;
  document.M.end.S = "2026-02-30";
  assert.equal(project(row, cik), null);
  assert.deepEqual(project({ ...fixture, docs: { M: {} } }, cik).documents, []);
});
