# Draft: Issuers.info public directory contract

This folder is a standalone prototype, not a site page, live function, database client, or deployment configuration. It uses no AWS credentials, stored records, network requests, or existing issuer routes. The underscore-prefixed directory is not intended as a Jekyll output path; confirm its exclusion in a preview before any integration.

Run the synthetic contract tests with Node 22 or later:

```sh
node --test _issuer-directory-draft/projection.test.mjs
node _issuer-directory-draft/synthetic-demo.mjs --demo
```

## One source, one public contract

Keep approved issuer information with the existing authoritative DynamoDB issuer row. The draft expects dedicated, reviewed publication fields: `directoryPublicationV1`, `directoryIssuerName`, `directoryTicker`, and `directoryDescription`. No field is backfilled from legacy values automatically. The publication marker is unrelated to the existing issuer regulatory classification; missing or withdrawn approval yields the same 404 as a missing issuer. Use field-level review to keep identifiers, contact details, and nonpublic text out of the approved values. The output never serializes the row, nested maps, or unreviewed fields.

The proposed versioned GET route is `/api/v1/issuers/<canonical CIK>`. New reads are constrained to a numeric CIK key and a five-attribute projection. The site’s example uses only the v1 contract; it refuses unexpected fields and escapes public strings. The CIK list is discovery input, not publication authority, and starts empty. No URLs are emitted because this proposal does not establish a reviewed map of eligible public pages; archived or noindex pages must not be linked or reclassified.

## Deployment sequence, subject to review

1. Approve the field ownership, reviewer workflow, and eligible directory scope. Keep current archive directives and regulatory flags unchanged. Prohibit publication approval for preserved archive or noindex entries. Start with no approved rows and no discovery list.
2. In an isolated nonproduction environment, add a separate handler role limited to GetItem on the intended table with a ProjectionExpression mapping aliases to exactly the five declared fields. Verify the IAM attributes constraint and strongly consistent read against that deployment. Do not grant Scan, table writes, or invoke permissions to the site renderer. Do not adapt the existing public serializer.
3. Verify missing, ineligible, withdrawn, and mismatched CIKs; errors, malformed responses, and attempted reads of nonapproved attributes; and empty site output. Verify built output does not contain this folder, raw records, or fixtures, and existing legacy routes and archive directives are unchanged.
4. Enable a reviewed public pilot only through a separate change. Serve the API directly with no-store. Prefer rendering against it at request time so revocation takes effect immediately; the static example is a deterministic test only. If a static build is chosen later, revocation also requires immediate rebuild and cache purge. Do not promote a candidate build after a lookup/schema failure.
5. Roll back by disabling the site consumer and the separate v1 route first, then removing pilot publication approvals using the approved record workflow. If any listing was published statically, purge it and verify it is absent from served HTML and indexes. Leave the existing issuer data and legacy routes as they were. Remediation for existing public API exposure is a separate security-reviewed change and is not implemented here.
