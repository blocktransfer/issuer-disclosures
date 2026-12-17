import test from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { createIssuerUpdates, origin, sep53Hash } from "./issuer-updates.mjs";
import { createPublicMeetingsHandler } from "./public-meetings.mjs";

const cik = "9999999901";
const context = { origin, account: "synthetic-employee" };
const input = { cik, revision: 1, payload: { name: "Synthetic Company", desc: "Fixture", ticker: null } };
function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  let now = 1_800_000_000_000;
  let grant = { employeeId: context.account, cik, role: "issuer-manager", active: true, version: "first", key: publicKey };
  let revision = 1;
  const storage = new Map();
  let beforeCommit = () => {};
  const store = {
    grant: async (id, issuer) => (id === grant.employeeId && issuer === grant.cik ? { ...grant } : null),
    issue: async c => {
      if (storage.has(c.nonce)) return false;
      storage.set(c.nonce, { ...c });
      return true;
    },
    challenge: async n => storage.get(n),
    commit: async ({ challenge, expectedGrantVersion, proposal, employeeId, expectedRevision }) => {
      beforeCommit();
      const current = storage.get(challenge.nonce);
      if (!current || current !== challenge || now >= current.expiresAt ||
          employeeId !== grant.employeeId || proposal.cik !== grant.cik ||
          !grant.active || grant.role !== "issuer-manager" || grant.version !== expectedGrantVersion) return "denied";
      if (revision !== expectedRevision) return "stale";
      storage.delete(challenge.nonce);
      revision++;
      return "applied";
    },
  };
  const auth = { employee: async authContext => authContext.account };
  const api = createIssuerUpdates({ auth, store, clock: () => now });
  async function start() {
    const challenge = await api.issue(context, input);
    assert.equal(challenge.status, 200);
    return { proposal: input, nonce: challenge.nonce,
      signature: sign(null, sep53Hash(challenge.message), privateKey).toString("base64url") };
  }
  return { api, start, store, auth, revoke: () => { grant.active = false; },
    role: value => { grant.role = value; }, advance: () => { now += 120000; },
    setRevision: value => { revision = value; }, race: hook => { beforeCommit = hook; } };
}

test("authorized reviewed proposal commits once, even with concurrent replay", async () => {
  const f = fixture();
  const submission = await f.start();
  const answers = await Promise.all([f.api.apply(context, submission), f.api.apply(context, submission)]);
  assert.deepEqual(answers.map(x => x.status).sort(), [200, 403]);
  assert.equal(answers.find(x => x.status === 200).revision, 2);
});

test("issuer, role, client-supplied roles and origin cannot authorize changes", async () => {
  const f = fixture();
  assert.equal((await f.api.issue(context, { ...input, cik: "9999999902" })).status, 403);
  assert.equal((await f.api.issue({ ...context, origin: "https://example.invalid" }, input)).status, 403);
  assert.equal((await f.api.issue(context, { ...input, role: "issuer-manager" })).status, 400);
  f.role("viewer");
  assert.equal((await f.api.issue(context, input)).status, 403);
});

test("wrong digest, signature, employee and expired challenges are rejected", async () => {
  const f = fixture();
  const submission = await f.start();
  const proposal = { ...input, payload: { ...input.payload, desc: "Different fixture" } };
  assert.equal((await f.api.apply(context, { ...submission, proposal })).status, 403);
  const bad = Buffer.alloc(64).toString("base64url");
  assert.equal((await f.api.apply(context, { ...submission, signature: bad })).status, 403);
  assert.equal((await f.api.apply({ ...context, account: "other-employee" }, submission)).status, 403);
  f.advance();
  assert.equal((await f.api.apply(context, submission)).status, 403);
});

test("stale revision and revocation during an atomic commit fail closed", async () => {
  const f = fixture();
  const old = await f.start();
  f.setRevision(2);
  assert.equal((await f.api.apply(context, old)).status, 409);
  f.setRevision(1);
  f.race(f.revoke);
  assert.equal((await f.api.apply(context, old)).status, 403);
  const broken = createIssuerUpdates({ auth: f.auth, store: { grant: async () => { throw Error("stored details"); } } });
  assert.deepEqual(await broken.issue(context, input), { status: 503, error: "authority_unavailable" });
});

test("public meeting response is read-only, ignores private fields and rejects invalid provenance", async () => {
  const source = origin + "/meetings/v1.json";
  const envelope = { schemaVersion: 1, source, updatedAt: null, meetings: [] };
  const row = { id: "synthetic", issuerCik: cik, title: "Synthetic notice",
    startsAt: "2027-01-01T13:00:00Z", status: "cancelled", issuerPage: origin + "/" + cik + "/",
    noticeUrl: origin + "/" + cik + "/def/synthetic.pdf", unexpected: "PRIVATE_FIXTURE" };
  let feed = envelope;
  const handler = createPublicMeetingsHandler({ readPublished: async () => JSON.stringify(feed) });
  assert.deepEqual(await (await handler(new Request(source))).json(), envelope);
  assert.equal((await handler(new Request(source, { method: "POST" }))).status, 405);
  assert.equal((await handler(new Request(origin + "/api/v1/issuer-updates"))).status, 404);
  feed = { ...envelope, updatedAt: "2026-12-17T13:00:00Z", meetings: [row] };
  const publicResult = await handler(new Request(source));
  assert.equal(publicResult.status, 200);
  assert.doesNotMatch(await publicResult.text(), /PRIVATE_FIXTURE/);
  feed.meetings[0].noticeUrl = "https://example.invalid/def/synthetic.pdf";
  assert.equal((await handler(new Request(source))).status, 503);
});

test("verifies the published SEP-53 ASCII signature independently", () => {
  const raw = Buffer.from("6e5bb46baf172b03950ff085f4c11fc356c75a918331a98ed4839c9c7792b381", "hex");
  const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]),
    format: "der", type: "spki" });
  const sig = Buffer.from("fO5dbYhXUhBMhe6kId/cuVq/AfEnHRHEvsP8vXh03M1uLpi5e46yO2Q8rEBzu3feXQewcQE5GArp88u6ePK6BA==", "base64");
  assert.equal(verify(null, sep53Hash("Hello, World!"), key, sig), true);
});
