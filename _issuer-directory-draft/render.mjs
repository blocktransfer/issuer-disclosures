import { validCik, validatePublicResponse } from "./projection.mjs";

const escape = (text) => text.replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

// Inject a function already bound to the reviewed v1 endpoint. No scan or request
// is made when the explicit, separately approved CIK list is empty.
export async function renderDirectory(ciks, readPublicIssuer) {
  if (!Array.isArray(ciks) || ciks.some(cik => !validCik(cik)))
    throw new TypeError("Expected canonical CIK strings");
  const rows = [];
  for (const cik of [...new Set(ciks)].sort((a, b) => a.length - b.length || a.localeCompare(b))) {
    const response = await readPublicIssuer(cik);
    if (response.status === 404) continue;
    if (response.status !== 200) throw new Error("Directory unavailable; discard this candidate build");
    const issuer = validatePublicResponse(await response.json(), cik);
    if (!issuer) throw new Error("Invalid public issuer response; discard this candidate build");
    rows.push("<li><h2>" + escape(issuer.issuerName) + "</h2><p>CIK " + cik +
      (issuer.ticker ? " · " + escape(issuer.ticker) : "") + "</p>" +
      (issuer.description ? "<p>" + escape(issuer.description) + "</p>" : "") + "</li>");
  }
  return '<section aria-label="Issuer directory"><h1>Issuer directory</h1>' +
    (rows.length ? "<ul>" + rows.join("") + "</ul>" : "<p>No issuers are listed.</p>") + "</section>\n";
}
