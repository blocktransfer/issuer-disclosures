# Draft: Authorized issuer profile updates and published meeting reads

This is an offline prototype. It does not register routes, modify AWS, alter
production access, or change the canonical public meeting file. Run the tests
with `node --test _issuer-updates-draft/issuer-updates.test.mjs`.

## Issuer-manager update

1. A trusted server validates the caller’s session and origin. The injected
   employee-management authority binds that employee to the issuer-manager
   grant for this CIK and a verified Ed25519 public key. The request supplies
   no role, public key, or trusted identity. Nothing here presumes an Investor
   App endpoint or the shape of its production credentials.
2. Request a short-lived challenge for the exact proposed current row revision
   and the name, description, and explicit ticker value to set. A null ticker
   removes it; no other issuer, archive, regulated flag, or document field is
   writable. Display the full proposed values to the manager before they sign.
3. Sign the challenge message with the enrolled wallet under
   [SEP-53](https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0053.md).
   The versioned text binds the exact origin and audience, issuer, operation,
   revision, digest of fixed-order UTF-8 JSON, unique nonce and expiry. This is
   an off-chain signature, not a Stellar transaction. Submit the proposal,
   nonce and canonical base64url signature with the same employee session.
4. The authority and write store must support one conditional transaction:
   require the same unused nonce and immutable challenge, unexpired at the
   transaction’s trusted clock; recheck the current issuer-specific grant,
   enrolled key version and employee; require the exact current issuer
   revision; consume the nonce and update the allowlisted fields and revision
   together. Increment the authority version on revocation, signer rotation
   or role changes. Bind it to the exact signing key. If the external system
   cannot give the transaction a revocation-safe binding, do not enable writes.
   The test adapter illustrates the atomic contract; there is no cloud adapter.
   Use bounded request bodies/quotas, TTL for outstanding challenges, audited
   session/CSRF integration and a minimal write role before rollout.
5. Row creation is still the publication decision; this workflow updates an
   existing current row and adds no second publication flag. Never log signing
   challenges or submitted descriptions in public systems.

## Published meetings

The read-only handler prototype reads the canonical CI-validated static
`/meetings/v1.json` artifact, exposes only core public meeting fields, and
rejects invalid or unavailable artifacts. It has no manager write, draft,
or investor-data route. It does not replace the static feed, approve a filing,
or introduce alternate meeting sources. A production gateway must serve or bind
to the verified published artifact only, not the unreviewed input directory.
