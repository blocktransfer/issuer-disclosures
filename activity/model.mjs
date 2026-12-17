const origin = "https://issuers.info";
const day = 86400000;
const timestamp = value => typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().replace(".000Z", "Z") === value;

export function readFeed(source, kind) {
  const meeting = kind === "meeting";
  const rows = source?.[meeting ? "meetings" : "disclosures"];
  if (source?.schemaVersion !== 1 || !Array.isArray(rows) || rows.length > 150 ||
      (meeting && source.source !== origin + "/meetings/v1.json") ||
      (!timestamp(source.updatedAt) && !(source.updatedAt === null && rows.length === 0)))
    throw Error("Invalid activity source");
  const records = rows.map(row => {
    const cik = row?.issuerCik;
    const date = meeting ? row?.startsAt : row?.publishedAt;
    const url = meeting ? row?.noticeUrl : row?.documentUrl;
    const prefix = origin + "/" + cik + "/";
    if (typeof cik !== "string" || !/^[1-9]\d{0,9}$/.test(cik) ||
        row.issuerPage !== prefix || !timestamp(date) ||
        typeof row.title !== "string" || !row.title.trim() || row.title.length > 140 ||
        typeof url !== "string" || !url.startsWith(prefix) ||
        !/^(doc|def)\/[A-Za-z0-9_-]+\.pdf$/.test(url.slice(prefix.length)) ||
        (meeting && !["scheduled", "cancelled"].includes(row.status))) throw Error("Invalid public record");
    return { kind, cik, url: url.slice(origin.length), title: row.title, date,
      status: meeting ? row.status : null };
  });
  return { updatedAt: source.updatedAt, records };
}

export function inspectIssuer(html, robots = "") {
  if (/\b(?:noindex|none)\b/i.test(robots) || /\bnoindex\b/i.test(html) ||
      /<meta\b[^>]*\bnone\b/i.test(html) || /<base\b/i.test(html)) return null;
  const bodies = [...html.matchAll(/<body\b([^>]*)>/gi)];
  if (bodies.length !== 1) return null;
  const status = [...bodies[0][1].matchAll(/(?:^|\s)data-tad-status\s*=\s*(["'])(.*?)\1/gi)];
  if (status.length !== 1 || status[0][2] !== "active") return null;
  const names = [...html.matchAll(/<title>([^<]{1,160}) - Issuers\.info<\/title>/gi)];
  if (names.length !== 1 || !names[0][1].trim()) return null;
  const links = [...html.matchAll(/<a\s[^>]*?\shref\s*=\s*(["'])([^"'<>]*)\1/gi),
    ...html.matchAll(/<a\s+href\s*=\s*(["'])([^"'<>]*)\1/gi)].map(match => match[2]);
  return { name: names[0][1].trim(), links: new Set(links) };
}

export function visibleRecords(rows, filtering, now) {
  const { issuer, kind, period } = filtering;
  return rows.filter(row => (!issuer || row.cik === issuer) && (!kind || row.kind === kind) &&
    (!period || (period === "upcoming" ? Date.parse(row.date) >= now :
      Date.parse(row.date) >= now - Number(period) * day && Date.parse(row.date) <= now)))
    .sort((a,b) => b.date.localeCompare(a.date) || a.cik.localeCompare(b.cik) || a.url.localeCompare(b.url));
}
