# Public meeting record, version 1

Issuers.info is the publication source for `https://issuers.info/meetings/v1.json`. Start with an empty list and `updatedAt: null` because no reviewed notice was supplied for this change. That means **not populated**, not proof that no meetings exist. Issuers Live and its host extension should show whether this exact source loaded and how current it is, rather than treating a rehearsal fixture as an official record.

A publishing reviewer should add a record only after the appropriate issuer has approved public disclosure and the published meeting notice has been checked against the entry. Confirm calendar time and timezone before writing UTC timestamps (`YYYY-MM-DDTHH:MM:SSZ`). Preserve a stable meeting ID across a reschedule or cancellation; retain a cancelled notice when it remains the issuer's approved public record. Update `updatedAt` on each approved publication.

Each record uses `id`, `issuerCik`, `title`, `startsAt`, `status` (`scheduled` or `cancelled`), `issuerPage`, and `noticeUrl`. The issuer page must explicitly be active and public. The PDF must already be linked from that exact issuer page. `watchUrl` is optional, disallowed on cancelled entries, and only permitted for a separately approved public origin. Initially no watch origins are enabled.

For name search, an active issuer's public page must explicitly publish one identity block with the issuer-approved name and, only if applicable, its current ticker. Use this exact element, with the approved values replacing the illustrative example:

```html
<script id="issuer-search-identity" type="application/json">
{"issuerName":"Example Company","ticker":"EXAMPLE"}
</script>
```

Copy those values into the meeting record as optional `issuerName` and `ticker` fields. Omit both when no identity is published. An issuer with no approved ticker omits `ticker` in both places. A ticker cannot be published without the company name. When a ticker changes, correct the issuer page and all of its meeting records together. Do not derive names from meeting titles or assume a ticker exists.

```sh
node .github/ci/validate-meetings.js
node --test .github/ci/*.test.js
```

Use the exact HTTPS source and no credentials. The publisher should verify that its host permits credential-free cross-origin requests before enabling extension fetch. If it does not, link users directly to the official record instead of labeling a cached or copied file as authoritative.

Never include a stream key, private meeting or ingress URL, shareholder credentials, attendance list, contact information, consent detail, or eligibility records. The feed is a distribution aid, not a substitute for the issuer’s official notice or voting instructions.
