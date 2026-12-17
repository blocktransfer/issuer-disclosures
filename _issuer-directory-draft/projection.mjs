// Offline contract only: caller binds an adapter to the authoritative issuer data table.
const extraNumbers = ["EIN", "NAICS", "SIC", "phone"];
const extraStrings = ["addr", "citizen", "email", "execAddr", "FY", "type"];
const extraBooleans = ["pub90days", "public", "shell"];
export const fields = Object.freeze(["CIK", "name", "ticker", "desc",
  ...extraNumbers, ...extraStrings, ...extraBooleans, "docs", "insiders"]);
export const version = "issuer-directory/v1";
const cikPattern = /^[1-9][0-9]{0,9}$/;
const tickerPattern = /^[A-Z0-9][A-Z0-9.-]{0,15}$/;
const safeText = (value, max) =>
  typeof value === "string" && value.length > 0 && value.length <= max &&
  value === value.trim() && !/[\u0000-\u001f\u007f]/u.test(value);
const scalar = (item, type) => item && typeof item === "object" &&
  !Array.isArray(item) && Object.keys(item).length === 1 && Object.hasOwn(item, type) ? item[type] : undefined;

const object = value => value && typeof value === "object" && !Array.isArray(value);
const numberText = value => typeof value === "string" && /^[0-9]{1,32}$/.test(value);
const publicText = (value, max) =>
  typeof value === "string" && value.length <= max &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
const docPaths = Object.freeze({ BAL: ["BAL", "bal"], PNL: ["PNL", "pnl"] });
const frequencies = new Set(["annual", "quarterly"]);
function calendarDate(value) {
  const date = typeof value === "string" && /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!date) return null;
  const iso = date[1] + "-" + date[2].padStart(2, "0") + "-" + date[3].padStart(2, "0");
  const when = new Date(iso + "T00:00:00Z");
  return Number.isFinite(+when) && when.toISOString().slice(0, 10) === iso ? iso : null;
}
function validDoc(d, cik, type) {
  if (!object(d) || !Object.hasOwn(docPaths, type) ||
      typeof d.start !== "string" || calendarDate(d.start) !== d.start ||
      typeof d.end !== "string" || calendarDate(d.end) !== d.end || d.start > d.end
      || typeof d.href !== "string") return false;
  const filename = d.href.match(/(?:^|\/)([a-zA-Z0-9][a-zA-Z0-9_.-]{0,159}\.pdf)$/)?.[1];
  if (!filename || filename.includes("..")) return false;
  return docPaths[type].some(directory => ["https://issuers.info/", "https://www.issuers.info/"]
    .some(origin => d.href === origin + cik + "/" + directory + "/" + filename));
}
function collectDocs(value, cik) {
  if (!object(value) || Object.keys(value).length > 8) return null;
  const out = [];
  for (const [kind, item] of Object.entries(value).sort()) {
    if (!Object.hasOwn(docPaths, kind)) return null;
    const periods = scalar(item, "M");
    if (!object(periods)) return null;
    for (const [period, records] of Object.entries(periods).sort()) {
      const dates = scalar(records, "L");
      if (!frequencies.has(period) || !Array.isArray(dates) || dates.length + out.length > 250) return null;
      for (const each of dates) {
        const doc = scalar(each, "M");
        if (!object(doc)) return null;
        const entry = { type: kind, frequency: period, start: calendarDate(scalar(doc.start, "S")),
          end: calendarDate(scalar(doc.end, "S")), href: scalar(doc.href, "S") };
        if (!validDoc(entry, cik, kind)) return null;
        out.push(entry);
      }
    }
  }
  return out;
}
function collectInsiders(value) {
  if (!object(value) || Object.keys(value).length > 100) return null;
  const out = [];
  for (const [name, item] of Object.entries(value).sort()) {
    const map = scalar(item, "M");
    if (!object(map)) return null;
    const insider = { name, director: scalar(map.director, "BOOL"),
      male: scalar(map.male, "BOOL"), role: scalar(map.role, "S") };
    if (!validInsider(insider)) return null;
    out.push(insider);
  }
  return out;
}
const validInsider = row => object(row) && safeText(row.name, 200) &&
  typeof row.director === "boolean" && typeof row.male === "boolean" && safeText(row.role, 180);

export function validCik(value) {
  return typeof value === "string" && cikPattern.test(value);
}

export function project(row, cik) {
  if (!validCik(cik) || !row || typeof row !== "object" || scalar(row.CIK, "N") !== cik) return null;
  const issuerName = scalar(row.name, "S");
  const ticker = scalar(row.ticker, "S");
  const description = scalar(row.desc, "S");
  if (!safeText(issuerName, 200)
      || (Object.hasOwn(row, "ticker") && (typeof ticker !== "string" || !tickerPattern.test(ticker)))
      || (Object.hasOwn(row, "desc") && !publicText(description, 1000))) return null;

  const publicRow = { cik, issuerName,
    ...(ticker !== undefined ? { ticker } : {}),
    ...(description !== undefined ? { description } : {}) };
  for (const [names, type, valid] of [
    [extraNumbers, "N", numberText],
    [extraStrings, "S", value => publicText(value, 1000)],
    [extraBooleans, "BOOL", value => typeof value === "boolean"],
  ]) for (const name of names) {
    if (!Object.hasOwn(row, name)) continue;
    const value = scalar(row[name], type);
    if (!valid(value)) return null;
    publicRow[name] = value;
  }
  if (Object.hasOwn(row, "docs")) {
    const docs = collectDocs(scalar(row.docs, "M"), cik);
    if (!docs) return null;
    publicRow.documents = docs;
  }
  if (Object.hasOwn(row, "insiders")) {
    const insiders = collectInsiders(scalar(row.insiders, "M"));
    if (!insiders) return null;
    publicRow.insiders = insiders;
  }
  return Object.freeze(publicRow);
}

function answer(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// Discovery is a bounded read from the same current rows, not an approval list.
// The adapter may return up to limit + 1 rows, in numeric CIK order after afterCik.
export function createDirectoryHandler({ getItem, listItems }) {
  return async (request) => {
    const url = new URL(request.url);
    const list = url.pathname === "/api/v1/issuers";
    const hit = /^\/api\/v1\/issuers\/([^/]+)$/.exec(url.pathname);
    if (!list && (!hit || !validCik(hit[1]))) return answer(404, { error: "not_found" });
    if (request.method !== "GET") {
      const response = answer(405, { error: "method_not_allowed" });
      response.headers.set("Allow", "GET");
      return response;
    }
    if (list) {
      const afterCik = url.searchParams.get("after");
      if ([...url.searchParams.keys()].some(k => k !== "after") ||
          url.searchParams.getAll("after").length > 1 || (afterCik !== null && !validCik(afterCik))) {
        return answer(400, { error: "invalid_query" });
      }
      try {
        const limit = 50;
        const rows = await listItems({ fields, afterCik, limit: limit + 1 });
        if (!Array.isArray(rows) || rows.length > limit + 1) throw Error();
        const issuers = [];
        let previous = Number(afterCik || 0);
        for (const row of rows) {
          const cik = scalar(row?.CIK, "N");
          const issuer = project(row, cik);
          if (!issuer || Number(cik) <= previous) throw Error();
          previous = Number(cik);
          issuers.push(issuer);
        }
        return answer(200, { version, issuers: issuers.slice(0, limit),
          nextAfter: issuers.length > limit ? issuers[limit - 1].cik : null });
      } catch { return answer(503, { error: "directory_unavailable" }); }
    }
    if (url.search) return answer(400, { error: "invalid_query" });
    const cik = hit[1];
    try {
      const row = await getItem({ key: { CIK: { N: cik } }, fields, consistentRead: true });
      if (row == null) return answer(404, { error: "not_found" });
      const item = project(row, cik);
      return item ? answer(200, { version, issuer: item }) : answer(503, { error: "directory_unavailable" });
    } catch { return answer(503, { error: "directory_unavailable" }); }
  };
}

export function validatePublicIssuer(row) {
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      Object.keys(row).some(key => !["cik", "issuerName", "ticker", "description", ...extraNumbers, ...extraStrings, ...extraBooleans, "documents", "insiders"].includes(key)) ||
      !validCik(row.cik) || !safeText(row.issuerName, 200) ||
      (Object.hasOwn(row, "ticker") && (typeof row.ticker !== "string" || !tickerPattern.test(row.ticker))) ||
      (Object.hasOwn(row, "description") && !publicText(row.description, 1000)) ||
      extraNumbers.some(key => Object.hasOwn(row, key) && !numberText(row[key])) ||
      extraStrings.some(key => Object.hasOwn(row, key) && !publicText(row[key], 1000)) ||
      extraBooleans.some(key => Object.hasOwn(row, key) && typeof row[key] !== "boolean") ||
      (Object.hasOwn(row, "documents") && (!Array.isArray(row.documents) || row.documents.length > 250 ||
        row.documents.some(d => !validDoc(d, row.cik, d?.type) || !Object.hasOwn(docPaths, d.type)
          || !frequencies.has(d.frequency) || Object.keys(d).sort().join(",") !== "end,frequency,href,start,type"))) ||
      (Object.hasOwn(row, "insiders") && (!Array.isArray(row.insiders) || row.insiders.length > 100 ||
        row.insiders.some(i => !validInsider(i) || Object.keys(i).sort().join(",") !== "director,male,name,role")))) return null;
  return row;
}
