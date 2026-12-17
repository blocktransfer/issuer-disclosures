import { inspectIssuer, readFeed, visibleRecords } from "./model.mjs";

const $ = id => document.getElementById(id);
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const get = async url => {
  const response = await fetch(url, { credentials: "omit", redirect: "error", cache: "no-store",
    signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw Error("Unavailable");
  return response;
};
let records = [];
let complete = false;
function render() {
  const rows = visibleRecords(records, { issuer: $("issuer").value, kind: $("kind").value,
    period: $("period").value }, Date.now());
  $("records").replaceChildren(...rows.map(row => {
    const item = el("li", "");
    const title = el("h2", "");
    const link = el("a", row.title);
    link.href = row.url;
    title.append(link);
    const time = el("time", date.format(new Date(row.date)) + " UTC");
    time.dateTime = row.date;
    item.append(el("p", row.name + " · " + (row.status ? "Meeting · " + row.status : "Disclosure")), title, time);
    return item;
  }));
  $("record-status").textContent = rows.length ? rows.length + (rows.length === 1 ? " record" : " records") :
    records.length ? "No published records match these filters." :
    complete ? "No approved activity is listed. This does not mean no disclosures or meetings exist." : "No activity could be verified.";
}
async function start() {
  const results = await Promise.allSettled([
    get("./v1.json").then(r => r.json()).then(feed => readFeed(feed, "disclosure")),
    get("../meetings/v1.json").then(r => r.json()).then(feed => readFeed(feed, "meeting")),
  ]);
  const feeds = results.filter(r => r.status === "fulfilled").map(r => r.value);
  complete = feeds.length === results.length;
  const rows = feeds.flatMap(feed => feed.records);
  const ciks = [...new Set(rows.map(row => row.cik))];
  const names = new Map();
  for (let i = 0; i < ciks.length; i += 8) {
    await Promise.all(ciks.slice(i,i+8).map(async cik => {
      try {
        const page = await get("/" + cik + "/");
        const issuer = inspectIssuer(await page.text(), page.headers.get("X-Robots-Tag") || "");
        if (!issuer) return;
        for (const row of rows.filter(row => row.cik === cik)) {
          if (!issuer.links.has(row.url.slice(cik.length+2)) &&
              !issuer.links.has(row.url) && !issuer.links.has(location.origin + row.url) &&
              !issuer.links.has("https://issuers.info" + row.url)) continue;
          names.set(cik, issuer.name);
          records.push({ ...row, name: issuer.name });
        }
      } catch { complete = false; }
    }));
  }
  for (const [cik, name] of [...names].sort((a,b) => a[1].localeCompare(b[1]))) {
    const option = el("option", name); option.value = cik; $("issuer").append(option);
  }
  const dates = feeds.map(feed => feed.updatedAt).filter(Boolean).sort();
  $("source-status").textContent =
    (complete ? "Publication records checked. " : "Some publication records could not be checked. ") +
    (dates.length ? "Most recent source update: " + date.format(new Date(dates.at(-1))) + " UTC." :
      "No publication update has been recorded.") +
    (dates.some(value => Date.now() - Date.parse(value) > 30 * 86400000) ? " At least one source has not been updated in 30 days." : "");
  render();
}
for (const id of ["issuer","kind","period"]) $(id).addEventListener("change", render);
start();
