const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("parse5");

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

const htmlNamespace = "http://www.w3.org/1999/xhtml";
const attr = (node, name) => node.attrs?.find(attribute => attribute.name === name && !attribute.namespace)?.value;

function inspectIssuer(html, notice) {
  const inactive = { indexable: false, linked: false };
  if (typeof html !== "string" || /\bnoindex\b/i.test(html)) return inactive;

  let malformed = false;
  const document = parse(html, { sourceCodeLocationInfo: true, onParseError: () => { malformed = true; } });
  if (malformed) return inactive;
  const elements = (parent, tag) => parent?.childNodes?.find(node =>
    node.namespaceURI === htmlNamespace && node.tagName === tag);
  const body = elements(elements(document, "html"), "body");
  if (!body?.sourceCodeLocation?.startTag?.attrs?.["data-tad-status"] || attr(body, "data-tad-status")?.toLowerCase() !== "active")
    return inactive;

  const head = elements(elements(document, "html"), "head");
  const title = elements(head, "title")?.childNodes?.map(node => node.value || "").join("").trim();
  const name = /^(.*?) - Issuers\.info$/u.exec(title || "")?.[1]?.trim();
  const tickers = (head?.childNodes || []).filter(node => node.namespaceURI === htmlNamespace
    && node.tagName === "meta" && attr(node, "name")?.toLowerCase() === "issuer:ticker");
  const ticker = tickers.length === 1 ? attr(tickers[0], "content") : undefined;
  const issuer = {};
  if (name && name.length <= 140 && !/[\u0000-\u001f\u007f]/u.test(name)) issuer.issuerName = name;
  if (tickers.length) {
    if (!issuer.issuerName || typeof ticker !== "string" || !/^[A-Z][A-Z0-9.-]{0,15}$/.test(ticker))
      throw Error("Invalid or ambiguous public issuer ticker");
    issuer.ticker = ticker;
  }
  let linked = false;
  const stack = [[document, false]];
  while (stack.length) {
    const [node, inBody] = stack.pop();
    if (node.namespaceURI === htmlNamespace) {
      if (node.tagName === "meta" && /\b(?:noindex|none)\b/i.test(attr(node, "content") || ""))
        return inactive;
      // Relative disclosure links must resolve against the canonical page URL.
      if (node.tagName === "base" && attr(node, "href") !== undefined) return inactive;
      if (inBody && node.tagName === "a" && attr(node, "href") === notice) linked = true;
    }
    for (const child of node.childNodes || []) stack.push([child, inBody || node === body]);
  }
  return { indexable: true, linked, issuer };
}

function checkManifest(x, { readIssuer, hasNotice, approvedWatchOrigins = [] }) {
  if (!fields(x, ["schemaVersion", "source", "updatedAt", "meetings"])
      || x.schemaVersion !== 1 || x.source !== source || !Array.isArray(x.meetings)
      || x.meetings.length > 500 || (!date(x.updatedAt) && !(x.updatedAt === null && !x.meetings.length))) {
    throw Error("Invalid meetings v1 envelope");
  }

  const seen = new Set();
  const meetings = [];
  for (const row of x.meetings) {
    if (!fields(row, ["id", "issuerCik", "title", "startsAt", "status", "issuerPage", "noticeUrl", "watchUrl"])
        || typeof row.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,95}$/.test(row.id) || seen.has(row.id)
        || typeof row.issuerCik !== "string" || !/^[1-9]\d{0,9}$/.test(row.issuerCik)
        || typeof row.title !== "string" || !row.title.trim() || row.title.length > 140
        || !date(row.startsAt) || !["scheduled", "cancelled"].includes(row.status)) {
      throw Error("Invalid or duplicate public meeting record");
    }
    seen.add(row.id);
    const issuerPath = "/" + row.issuerCik + "/";
    if (row.issuerPage !== origin + issuerPath) throw Error("Expected the canonical issuer page");
    if (typeof row.noticeUrl !== "string" || !row.noticeUrl.startsWith(origin + issuerPath))
      throw Error("Meeting notice must be in the issuer's public disclosure path");
    const notice = row.noticeUrl.slice((origin + issuerPath).length);
    // Publication must be affirmative on the actual issuer document.
    const { indexable, linked, issuer } = inspectIssuer(readIssuer(row.issuerCik), notice);
    if (!indexable) throw Error("The issuer page is not explicitly active and publicly indexable");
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
    meetings.push({ ...row, ...issuer });
  }
  return { ...x, meetings };
}
function containedFile(file) {
  try {
    const real = fs.realpathSync(path.join(root, file));
    return real.startsWith(root + path.sep) && fs.statSync(real).isFile() ? real : null;
  } catch { return null; }
}

if (require.main === module) {
  const draft = JSON.parse(fs.readFileSync(path.join(root, ".github/ci/meetings-draft.json"), "utf8"));
  const publishedPath = path.join(root, "meetings/v1.json");
  const manifest = checkManifest(draft, {
    readIssuer(cik) {
      const file = containedFile(cik + "/index.html");
      return file && fs.readFileSync(file, "utf8");
    },
    hasNotice(cik, notice) { return Boolean(containedFile(cik + "/" + notice)); },
    // Add an origin only after its public meeting host and publication process are approved.
    approvedWatchOrigins: [],
  });
  const expected = JSON.stringify(manifest, null, 2) + "\n";
  if (process.argv[2] === "--write" && process.argv.length === 3) {
    fs.writeFileSync(publishedPath, expected);
  } else if (process.argv.length !== 2) {
    throw Error("Use --write to regenerate the public meeting manifest.");
  } else if (fs.readFileSync(publishedPath, "utf8") !== expected) {
    throw Error("Public meeting manifest is stale. Regenerate it from the verified draft and issuer pages.");
  }
  console.log("Public meeting manifest validated.");
}

module.exports = { checkManifest };
