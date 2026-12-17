# Draft: Issuers.info public directory contract

This is a standalone synthetic prototype, not a site page, AWS client, live
function, or deployment configuration. It uses no AWS credentials, real table
records, network requests, or existing issuer routes.

```sh
node --test _issuer-directory-draft/projection.test.mjs
node _issuer-directory-draft/synthetic-demo.mjs --demo
```

## One current row, one publication decision

A row in the authoritative DynamoDB issuer `data` table is the publication
decision for the current directory. No second approval marker, copied identity
field, or manual list of CIKs is consulted. The v1 projection emits the documented
public attributes: numeric `CIK` as canonical decimal text, `name` as
`issuerName`, optional `ticker` unchanged when present, and `desc` as
`description`. Rows with invalid public field types are not displayed. A valid
row without a ticker publishes no ticker. Private, unexpected, or unrecognized
attributes are not passed through. Confirm the schema of any additional public
attributes before adding them to the projection and consumer.

The proposed read-only routes are `GET /api/v1/issuers/<CIK>` and the bounded
listing `GET /api/v1/issuers?after=<CIK>`. Listing discovery comes from current
rows, sorted by numeric CIK with an exclusive cursor. The first page has no
cursor. The sample renderer filters a retrieved page by name, CIK or ticker;
it does not claim full-table search. It escapes values, starts empty when there
are no rows, and fails closed on unavailability or invalid projected data.

A current directory row does not reclassify, link to or alter the indexability
of a separate archived or noindex static issuer page. The prototype emits no
issuer page URLs and changes no legacy routes or directives.

## Deployment decisions still open

- Bind a read-only adapter to the authoritative table and project the declared
  attributes only. Validate point reads against the exact numeric key with
  consistent reads. Select an appropriate bounded, ordered source for discovery;
  this prototype does not assume that a raw DynamoDB Scan is sorted, fully
  consistent, or suitable for the public listing.
- Use no-store and publish only responses from current source data. Test source
  removal, listing freshness and cache behavior before rollout. DynamoDB TTL
  deletion is asynchronous: do not promise instant withdrawal when TTL alone
  is used. A service-level deadline would need a documented field and contract.
  If using static generation, define a rebuild and cache-purge procedure before
  launch. Existing issuer records and archive directives are outside this PR.
- Verify the prototype directory is excluded from the built site. Use a separate
  reviewed change for AWS wiring, production rollout, and rollback.
