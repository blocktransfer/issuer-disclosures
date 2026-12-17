import assert from "node:assert/strict";
import test from "node:test";
import { approved } from "./synthetic-demo.mjs";
import { createDirectoryHandler, fields, project, version } from "./projection.mjs";
import { renderDirectory } from "./render.mjs";

const cik = approved.CIK.N;
const fixture = new URL("https://example.invalid/api/v1/issuers/" + cik);
test("requires independent approval and an exact typed CIK; never reflects private or legacy fields", () => {
  const legacy = { ...approved, directoryPublicationV1: undefined, public: { BOOL: true } };
  assert.equal(project(legacy, cik), null);
  assert.equal(project({ ...approved, directoryPublicationV1: { S: "withdrawn" } }, cik), null);
  assert.equal(project({ ...approved, CIK: { S: cik } }, cik), null);
  assert.equal(project(approved, "9999999902"), null);
  assert.equal(project({ ...approved, directoryIssuerName: { S: "Bad\nname" } }, cik), null);
  assert.deepEqual(project(approved, cik), {
    cik, issuerName: "Fictional Example Issuer", ticker: "DEMO", description: "Synthetic fixture; not an issuer listing.",
  });
});

test("handler reads only approved projection fields, without leaking outage details", async () => {
  const calls = [];
  const handler = createDirectoryHandler({ getItem: async (input) => { calls.push(input); return approved; } });
  assert.equal((await handler(new Request("https://example.invalid/9999999901"))).status, 404);
  assert.equal((await handler(new Request("https://example.invalid/api/v1/issuers/0" + cik))).status, 404);
  assert.equal((await handler(new Request(fixture, { method: "POST" }))).status, 405);
  assert.deepEqual(calls, []);
  const response = await handler(new Request(fixture));
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).version, version);
  assert.deepEqual(calls, [{ key: { CIK: { N: cik } }, fields, consistentRead: true }]);
  const unavailable = createDirectoryHandler({ getItem: async () => { throw new Error("INTERNAL_FIXTURE"); } });
  const failed = await unavailable(new Request(fixture));
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "directory_unavailable" });
});

test("directory is empty by default, escapes markup, and rejects unknown data", async () => {
  assert.match(await renderDirectory([], () => assert.fail("unexpected read")), /No issuers/);
  assert.match(await renderDirectory([cik], () => new Response(null, { status: 404 })), /No issuers/);
  const html = await renderDirectory([cik, cik], () =>
    Response.json({ version, issuer: { cik, issuerName: "<b>& Fiction" } }));
  assert.match(html, /&lt;b&gt;&amp; Fiction/);
  assert.equal(html.match(/<li>/g).length, 1);
  await assert.rejects(renderDirectory([cik], () =>
    Response.json({ version, issuer: { cik, issuerName: "Fixture", privateField: false } })), /Invalid/);
  await assert.rejects(renderDirectory([cik], () => new Response(null, { status: 503 })), /unavailable/);
});
