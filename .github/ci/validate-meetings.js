const fs = require("node:fs");
const path = require("node:path");

const origin = "https://issuers.info";
const source = origin + "/meetings/v1.json";
const root = path.resolve(__dirname, "../..");
const date = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value))
    return false;
  const parsed = new Date(value);
  return !Number.isNaN(+parsed) && parsed.toISOString().replace(".000Z", "Z") === value;
};
const fields = (x, keys) => x && typeof x === "object" && !Array.isArray(x)
  && Object.keys(x).every(key => keys.includes(key));

function checkManifest(x, { readIssuer, hasNotice, approvedWatchOrigins = [] }) {
  if (!fields(x, ["schemaVersion", "source", "updatedAt", "meetings"])
      || x.schemaVersion !== 1 || x.source !== source || !Array.isArray(x.meetings)
      || x.meetings.length > 500 || (!date(x.updatedAt) && !(x.updatedAt === null && !x.meetings.length))) {
    throw Error("Invalid meetings v1 envelope");
  }

  const seen = new Set();
  for (const row of x.meetings) {
    if (!fields(row, ["id", "issuerCik", "title", "startsAt", "status", "issuerPage", "noticeUrl", "watchUrl", "issuerName", "ticker"])
        || typeof row.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,95}$/.test(row.id) || seen.has(row.id)
        || typeof row.issuerCik !== "string" || !/^[1-9]\d{0,9}$/.test(row.issuerCik)
        || typeof row.title !== "string" || !row.title.trim() || row.title.length > 140
        || !date(row.startsAt) || !["scheduled", "cancelled"].includes(row.status)) {
      throw Error("Invalid or duplicate public meeting record");
    }
    seen.add(row.id);
    const issuerPath = "/" + row.issuerCik + "/";
    if (row.issuerPage !== origin + issuerPath) throw Error("Expected the canonical issuer page");
    const sourceHtml = readIssuer(row.issuerCik);
    const html = typeof sourceHtml === "string" ? sourceHtml.replace(/<!--[\s\S]*?-->/g, "") : null;
    // Publication must be affirmative. An existing GitHub file or an omitted archive marker is not approval.
    if (typeof html !== "string" || !/<body\b[^>]*\sdata-tad-status=["']active["']/i.test(html)
        || /\bnoindex\b/i.test(html)) {
      throw Error("The issuer page is not explicitly active and publicly indexable");
    }
    if (row.issuerName !== undefined || row.ticker !== undefined) {
      const matches = [...html.matchAll(/<script id="issuer-search-identity" type="application\/json">([\s\S]*?)<\/script>/g)];
      let identity;
      try { if (matches.length === 1) identity = JSON.parse(matches[0][1]); } catch {}
      const name = row.issuerName;
      const ticker = row.ticker;
      if (!fields(identity, ["issuerName", "ticker"])
          || typeof name !== "string" || !name || name !== name.trim() || name.length > 140
          || identity.issuerName !== name
          || (ticker !== undefined && (typeof ticker !== "string" || !/^[A-Z][A-Z0-9.-]{0,15}$/.test(ticker)))
          || identity.ticker !== ticker) {
        throw Error("Search identity must match the active issuer's published identity");
      }
    }
    if (typeof row.noticeUrl !== "string" || !row.noticeUrl.startsWith(origin + issuerPath))
      throw Error("Meeting notice must be in the issuer's public disclosure path");
    const notice = row.noticeUrl.slice((origin + issuerPath).length);
    const linked = [...html.matchAll(/<a\b[^>]*\shref=(["'])([^"'<>]+)\1/gi)]
      .some(([, , href]) => href === notice);
    if (!/^(?:doc|def)\/[a-zA-Z0-9_-]+\.pdf$/.test(notice)
        || !linked
        || !hasNotice(row.issuerCik, notice)) {
      throw Error("Meeting notice must already be linked from the issuer page and exist");
    }

    if (row.watchUrl !== undefined) {
      if (row.status !== "scheduled") throw Error("Cancelled meetings cannot have a watch link");
      const u = new URL(row.watchUrl);
      if (u.protocol !== "https:" || u.username || u.password || u.hash || u.search || u.href !== row.watchUrl
          || !approvedWatchOrigins.includes(u.origin)) {
        throw Error("Watch URLs require an explicitly approved public origin");
      }
    }
  }
}
function containedFile(file) {
  try {
    const real = fs.realpathSync(path.join(root, file));
    return real.startsWith(root + path.sep) && fs.statSync(real).isFile() ? real : null;
  } catch { return null; }
}

if (require.main === module) {
  checkManifest(JSON.parse(fs.readFileSync(path.join(root, "meetings/v1.json"), "utf8")), {
    readIssuer(cik) {
      const file = containedFile(cik + "/index.html");
      return file && fs.readFileSync(file, "utf8");
    },
    hasNotice(cik, notice) { return Boolean(containedFile(cik + "/" + notice)); },
    // Add an origin only after its public meeting host and publication process are approved.
    approvedWatchOrigins: [],
  });
  console.log("Public meeting manifest validated.");
}

module.exports = { checkManifest };
