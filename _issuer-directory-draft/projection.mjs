// Staged contract only. No SDK, cloud client, or production endpoint.
export const fields = Object.freeze([
  "CIK", "directoryPublicationV1", "directoryIssuerName",
  "directoryTicker", "directoryDescription",
]);
export const version = "issuer-directory/v1";
const publication = "approved-for-publication";
const cikPattern = /^[1-9][0-9]{0,9}$/;
const tickerPattern = /^[A-Z0-9][A-Z0-9.-]{0,15}$/;
const safeText = (value, max) =>
  typeof value === "string" && value.length > 0 && value.length <= max &&
  value === value.trim() && !/[\u0000-\u001f\u007f]/u.test(value);

export function validCik(value) {
  return typeof value === "string" && cikPattern.test(value);
}

export function project(row, cik) {
  if (!validCik(cik) || row?.CIK?.N !== cik ||
      row.directoryPublicationV1?.S !== publication) return null;

  const issuerName = row.directoryIssuerName?.S;
  if (!safeText(issuerName, 200)) return null;
  const ticker = row.directoryTicker?.S;
  const description = row.directoryDescription?.S;
  return Object.freeze({
    cik,
    issuerName,
    ...(typeof ticker === "string" && tickerPattern.test(ticker) ? { ticker } : {}),
    ...(safeText(description, 1000) ? { description } : {}),
  });
}

function answer(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// The injected GetItem adapter must be bound to an approved table by the operator,
// use a strongly consistent read, and request only the attributes in fields.
export function createDirectoryHandler({ getItem }) {
  return async (request) => {
    const path = new URL(request.url).pathname;
    const hit = /^\/api\/v1\/issuers\/([^/]+)$/.exec(path);
    if (!hit || !validCik(hit[1])) return answer(404, { error: "not_found" });
    if (request.method !== "GET") {
      const response = answer(405, { error: "method_not_allowed" });
      response.headers.set("Allow", "GET");
      return response;
    }
    const cik = hit[1];
    try {
      const item = project(await getItem({ key: { CIK: { N: cik } }, fields, consistentRead: true }), cik);
      return item ? answer(200, { version, issuer: item }) : answer(404, { error: "not_found" });
    } catch {
      return answer(503, { error: "directory_unavailable" });
    }
  };
}

// Validate again at the consumer boundary. Reject unexpected fields instead of
// accepting a legacy response or silently carrying over unrelated data.
export function validatePublicResponse(result, cik) {
  if (!validCik(cik) || !result || Object.keys(result).sort().join(",") !== "issuer,version" || result.version !== version) return null;
  const row = result.issuer;
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      Object.keys(row).some(key => !["cik", "issuerName", "ticker", "description"].includes(key)) ||
      row.cik !== cik || !safeText(row.issuerName, 200) ||
      (Object.hasOwn(row, "ticker") && (typeof row.ticker !== "string" || !tickerPattern.test(row.ticker))) ||
      (Object.hasOwn(row, "description") && !safeText(row.description, 1000))) return null;
  return row;
}
