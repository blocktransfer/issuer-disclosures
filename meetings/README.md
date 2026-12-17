# Public meeting record, version 1

Issuers.info is the publication source for `https://issuers.info/meetings/v1.json`. Start with an empty list and `updatedAt: null` because no reviewed notice was supplied for this change. That means **not populated**, not proof that no meetings exist. Issuers Live and its host extension should show whether this exact source loaded and how current it is, rather than treating a rehearsal fixture as an official record.

A publishing reviewer should add a record only after the appropriate issuer has approved public disclosure and the published meeting notice has been checked against the entry. Confirm calendar time and timezone before writing UTC timestamps (`YYYY-MM-DDTHH:MM:SSZ`). Preserve a stable meeting ID across a reschedule or cancellation; retain a cancelled notice when it remains the issuer's approved public record. Update `updatedAt` on each approved publication.

Each record uses `id`, `issuerCik`, `title`, `startsAt`, `status` (`scheduled` or `cancelled`), `issuerPage`, and `noticeUrl`. The issuer page must explicitly be active and public. The PDF must already be linked from that exact issuer page. `watchUrl` is optional, disallowed on cancelled entries, and only permitted for a separately approved public origin. Initially no watch origins are enabled.

Edit `.github/ci/meetings-draft.json` after publication review. It must not declare
`issuerName` or `ticker`. The generator inherits the company name from the
active public issuer page’s existing `Company Name - Issuers.info` title. It
includes `ticker` only when the same page explicitly publishes an approved
`<meta name="issuer:ticker" content="EXAMPLE">` in its head. Correct the issuer
page first, then regenerate; a missing ticker remains absent. Keep the public
feed at `meetings/v1.json` for Issuers Live. Do not use private issuer records
or add identity to archived or non-indexable pages.

From the repository root:

```sh
npm ci --prefix .github/ci
node .github/ci/validate-meetings.js --write
node .github/ci/validate-meetings.js
node --test .github/ci/meetings.test.js
```

The check without `--write` rejects a stale generated feed. Publishing its
contents still requires review of the actual issuer notice and public page.

Use the exact HTTPS source and no credentials. The publisher should verify that its host permits credential-free cross-origin requests before enabling extension fetch. If it does not, link users directly to the official record instead of labeling a cached or copied file as authoritative.

Never include a stream key, private meeting or ingress URL, shareholder credentials, attendance list, contact information, consent detail, or eligibility records. The feed is a distribution aid, not a substitute for the issuer’s official notice or voting instructions.

## Read-only issuer meetings endpoint

Fetch `GET /meetings/by-issuer.v1.json` for a static JSON object keyed
by unpadded issuer CIK in `byIssuer`. Each value is the list of official
meeting records for that issuer, including cancelled records. `updatedAt: null`
means no approved records have been published. An absent CIK means this feed
has no records for it, not that the issuer has no meetings. The existing
`GET /meetings/v1.json` remains the canonical flat feed for Issuers Live.
Both files are generated from the same reviewed draft with no logging or
per-visitor computation in this repository.

An optional `edgarNoticeUrl` may accompany a meeting when the publishing
reviewer confirms that exact [SEC EDGAR archive document](https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data)
contains the same issuer’s meeting notice. Copy the public document URL only
after verifying its issuer, meeting, date and notice text. The validator checks
the URL shape and matching issuer CIK offline; it does not establish that a
filing is authentic, available, or actually contains the notice. Do not infer
a submission or add an EDGAR link solely because the issuer files with the SEC.
The approved on-site notice remains required and primary.
