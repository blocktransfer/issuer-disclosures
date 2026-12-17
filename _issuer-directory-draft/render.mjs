import { validCik, validatePublicIssuer, version } from "./projection.mjs";

const escape = (text) => text.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

// Render only a validated page from the public listing. No automatic links to
// legacy static issuer HTML, whose indexing policy is separate.
export async function renderDirectory(readPage, query = "") {
  const response = await readPage();
  if (response.status !== 200) throw new Error("Directory unavailable");
  const page = await response.json();
  if (!page || page.version !== version || Object.keys(page).sort().join(",") !== "issuers,nextAfter,version"
      || !Array.isArray(page.issuers) || page.issuers.length > 50
      || (page.nextAfter !== null && (!validCik(page.nextAfter) || page.nextAfter !== page.issuers.at(-1)?.cik)))
    throw new Error("Invalid public issuer response");
  let previous = 0;
  const rows = [];
  const search = query.trim().toLowerCase();
  for (const row of page.issuers) {
    const issuer = validatePublicIssuer(row);
    if (!issuer || Number(issuer.cik) <= previous) throw new Error("Invalid public issuer response");
    previous = Number(issuer.cik);
    if (![issuer.issuerName, issuer.cik, issuer.ticker].some(value => value?.toLowerCase().includes(search))) continue;
    rows.push("<li><h2>" + escape(issuer.issuerName) + "</h2><p>CIK " + issuer.cik +
      (issuer.ticker ? " · " + escape(issuer.ticker) : "") + "</p>" +
      (issuer.description ? "<p>" + escape(issuer.description) + "</p>" : "") + "</li>");
  }
  return '<section aria-label="Issuer directory"><h1>Issuer directory</h1>' +
    (rows.length ? "<ul>" + rows.join("") + "</ul>" : "<p>No issuers match this page.</p>") +
    (page.nextAfter ? '<a href="?after=' + page.nextAfter + '">Next issuers</a>' : "") + "</section>\n";
}
