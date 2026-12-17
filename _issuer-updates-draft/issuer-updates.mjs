import { createHash, randomBytes, verify } from "node:crypto";

export const origin = "https://issuers.info";
export const audience = origin + "/api/v1/issuer-updates";
const operation = "issuer.update-public-profile";
const challengeTTL = 120_000;
const cikPattern = /^[1-9][0-9]{0,9}$/;
const tickerPattern = /^[A-Z0-9][A-Z0-9.-]{0,15}$/;
const token = /^[a-zA-Z0-9_-]{43}$/;
const shape = (value, keys) => value && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const text = (value, bound) => typeof value === "string" && value.length > 0 && value.length <= bound
  && value === value.trim() && !/[\u0000-\u001f\u007f]/u.test(value);
const sha256 = value => createHash("sha256").update(value).digest();

export function sep53Hash(message) {
  return sha256("Stellar Signed Message:\n" + message);
}

function proposal(input) {
  if (!shape(input, ["cik", "revision", "payload"]) || typeof input.cik !== "string" || !cikPattern.test(input.cik)
      || !Number.isSafeInteger(input.revision) || input.revision < 0 || input.revision >= Number.MAX_SAFE_INTEGER
      || !shape(input.payload, ["name", "desc", "ticker"]) || !text(input.payload.name, 200)
      || !text(input.payload.desc, 1000)
      || (input.payload.ticker !== null && (typeof input.payload.ticker !== "string" || !tickerPattern.test(input.payload.ticker))))
    return null;
  const { cik, revision, payload: { name, desc, ticker } } = input;
  return { cik, revision, payload: { name, desc, ticker } };
}

function digest(payload) {
  return sha256(JSON.stringify(payload)).toString("hex");
}

function signingText(challenge) {
  return ["Issuers.info issuer profile update v1", "Origin: " + origin, "Audience: " + audience,
    "Issuer CIK: " + challenge.cik, "Operation: " + operation, "Revision: " + challenge.revision,
    "Payload SHA-256: " + challenge.digest, "Nonce: " + challenge.nonce,
    "Expires: " + new Date(challenge.expiresAt).toISOString()].join("\n");
}

const result = (status, data = {}) => ({ status, ...data });
const forbidden = () => result(403, { error: "forbidden" });
const unavailable = () => result(503, { error: "authority_unavailable" });

// auth derives the employee identity from a trusted authenticated request;
// requests never carry their own roles, authority, or selected signing key.
export function createIssuerUpdates({ auth, store, clock = Date.now }) {
  function currentGrant(grant, employeeId, cik) {
    return grant?.employeeId === employeeId && grant.cik === cik && grant.role === "issuer-manager"
      && grant.active === true && typeof grant.version === "string" && grant.version.length > 0
      && grant.key?.type === "public" && grant.key.asymmetricKeyType === "ed25519";
  }

  async function issue(context, input) {
    if (context?.origin !== origin) return forbidden();
    const info = proposal(input);
    if (!info) return result(400, { error: "invalid_proposal" });
    try {
      const employeeId = await auth.employee(context);
      if (typeof employeeId !== "string" || !employeeId) return forbidden();
      const grant = await store.grant(employeeId, info.cik);
      if (!currentGrant(grant, employeeId, info.cik)) return forbidden();
      const now = clock();
      const challenge = { nonce: randomBytes(32).toString("base64url"), employeeId, cik: info.cik,
        revision: info.revision, digest: digest(info.payload), grantVersion: grant.version, expiresAt: now + challengeTTL };
      // Store must enforce insert-if-absent and a TTL, not replace a nonce.
      if (await store.issue(challenge) !== true) return unavailable();
      return result(200, { nonce: challenge.nonce, expiresAt: challenge.expiresAt,
        proposal: info, message: signingText(challenge) });
    } catch { return unavailable(); }
  }

  async function apply(context, input) {
    if (context?.origin !== origin) return forbidden();
    if (!shape(input, ["proposal", "nonce", "signature"]) || typeof input.nonce !== "string" || !token.test(input.nonce)
        || typeof input.signature !== "string" || !/^[a-zA-Z0-9_-]{86}$/.test(input.signature))
      return result(400, { error: "invalid_submission" });
    const info = proposal(input.proposal);
    if (!info) return result(400, { error: "invalid_proposal" });
    const signature = Buffer.from(input.signature, "base64url");
    if (signature.length !== 64 || signature.toString("base64url") !== input.signature)
      return result(400, { error: "invalid_submission" });
    try {
      const employeeId = await auth.employee(context);
      if (typeof employeeId !== "string" || !employeeId) return forbidden();
      const challenge = await store.challenge(input.nonce);
      const now = clock();
      if (!challenge || challenge.nonce !== input.nonce || challenge.employeeId !== employeeId
          || challenge.cik !== info.cik || challenge.revision !== info.revision || challenge.digest !== digest(info.payload)
          || !Number.isSafeInteger(challenge.expiresAt) || challenge.expiresAt <= now) return forbidden();
      const grant = await store.grant(employeeId, info.cik);
      if (!currentGrant(grant, employeeId, info.cik) || grant.version !== challenge.grantVersion
          || !verify(null, sep53Hash(signingText(challenge)), grant.key, signature)) return forbidden();
      // One trusted transaction: assert the same unused challenge, current live
      // grant/version and expiry, and exact row revision, then consume + update.
      const outcome = await store.commit({ challenge, expectedGrantVersion: grant.version,
        proposal: info, employeeId, expectedRevision: info.revision });
      if (outcome === "applied") return result(200, { revision: info.revision + 1 });
      if (outcome === "stale") return result(409, { error: "stale_revision" });
      return forbidden();
    } catch { return unavailable(); }
  }

  return { issue, apply };
}
