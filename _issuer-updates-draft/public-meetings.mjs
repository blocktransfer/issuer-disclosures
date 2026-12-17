import { readFile } from "node:fs/promises";

const route = "/meetings/v1.json";
const source = "https://issuers.info" + route;
const publishedArtifact = new URL("../meetings/v1.json", import.meta.url);
const date = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().replace(".000Z", "Z") === value;
function publicRecord(row) {
  if (!row || typeof row.issuerCik !== "string" || !/^[1-9]\d{0,9}$/.test(row.issuerCik)
      || typeof row.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,95}$/.test(row.id)
      || typeof row.title !== "string" || !row.title.trim() || row.title.length > 140
      || !date(row.startsAt) || !["scheduled", "cancelled"].includes(row.status)) throw Error();
  const issuerPage = "https://issuers.info/" + row.issuerCik + "/";
  if (row.issuerPage !== issuerPage || typeof row.noticeUrl !== "string" || !row.noticeUrl.startsWith(issuerPage)
      || !/^(?:doc|def)\/[a-zA-Z0-9_-]+\.pdf$/.test(row.noticeUrl.slice(issuerPage.length))) throw Error();
  const { id, issuerCik, title, startsAt, status, noticeUrl } = row;
  return { id, issuerCik, title, startsAt, status, noticeUrl, issuerPage };
}
function reply(status, body) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8",
    ...(status === 405 ? { Allow: "GET" } : {}),
  } });
}

// Host-facing prototype: serve only the canonical CI-validated static file.
// Never fall back to private draft, manager requests, or stored issuer rows.
export function createPublicMeetingsHandler({ readPublished = () => readFile(publishedArtifact, "utf8") } = {}) {
  return async request => {
    const url = new URL(request.url);
    if (url.origin !== "https://issuers.info" || url.pathname !== route || url.search) return reply(404, { error: "not_found" });
    if (request.method !== "GET") return reply(405, { error: "method_not_allowed" });
    try {
      const raw = await readPublished();
      if (typeof raw !== "string" || Buffer.byteLength(raw) > 512 * 1024) throw Error();
      const data = JSON.parse(raw);
      if (!data || data.source !== source || data.schemaVersion !== 1 || !Array.isArray(data.meetings)
          || data.meetings.length > 500 || (!date(data.updatedAt) && !(data.updatedAt === null && !data.meetings.length))) throw Error();
      const meetings = data.meetings.map(publicRecord);
      if (new Set(meetings.map(row => row.id)).size !== meetings.length) throw Error();
      return reply(200, { source, schemaVersion: 1, updatedAt: data.updatedAt, meetings });
    } catch { return reply(503, { error: "meetings_unavailable" }); }
  };
}
