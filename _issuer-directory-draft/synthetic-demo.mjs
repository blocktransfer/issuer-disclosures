import { createDirectoryHandler } from "./projection.mjs";
import { renderDirectory } from "./render.mjs";

export const approved = {
  CIK: { N: "9999999901" },
  directoryPublicationV1: { S: "approved-for-publication" },
  directoryIssuerName: { S: "Fictional Example Issuer" },
  directoryTicker: { S: "DEMO" },
  directoryDescription: { S: "Synthetic fixture; not an issuer listing." },
  privateFields: { M: { marker: { S: "SYNTHETIC_OMIT" } } },
};

if (process.argv.includes("--demo")) {
  const handler = createDirectoryHandler({ getItem: async () => approved });
  process.stdout.write(await renderDirectory([], () => { throw new Error("Unexpected read"); }));
  process.stdout.write(await renderDirectory([approved.CIK.N], cik =>
    handler(new Request("https://example.invalid/api/v1/issuers/" + cik))));
}
