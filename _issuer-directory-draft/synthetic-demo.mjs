import { createDirectoryHandler } from "./projection.mjs";
import { renderDirectory } from "./render.mjs";

export const fixture = {
  CIK: { N: "9999999901" },
  name: { S: "Fictional Example Issuer" },
  ticker: { S: "DEMO" },
  desc: { S: "Synthetic fixture; not an issuer listing." },
  unexpected: { M: { fixture: { S: "SYNTHETIC_OMIT" } } },
};

if (process.argv.includes("--demo")) {
  const url = "https://example.invalid/api/v1/issuers";
  for (const rows of [[], [fixture]]) {
    const handler = createDirectoryHandler({ listItems: async () => rows });
    process.stdout.write(await renderDirectory(() => handler(new Request(url))));
  }
}
