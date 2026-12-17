# Issuer Materials - [Issuers.info](https://issuers.info)

This repository is managed by BlockTransfer and provides a secure and organized way to publicly host disclosure documents, such as financial statements, posted by our transfer agent clients.

## How to Use

Start at the [Issuers.info homepage](https://issuers.info/) to find listed issuer pages and the documents available on this site. When there are no active issuers, the homepage shows an empty state rather than listing archived issuer routes. Issuer pages contain materials provided by those issuers, not a complete record of their filings.

## Document Organization

Documents are organized by client CIK and type for easy access.
Leading zeros are excluded from CIKs and file name months or days.

### Client A (CIK: XXXXXXXXXX)

- Statements of Profit, Loss, and Retained Earnings (`pnl`)
  - YYYY-M-D_quarterly.pdf
  - YYYY-M-D_annual.pdf

- Balance Sheets (`bal`)
  - YYYY-M-D_quarterly.pdf
  - YYYY-M-D_annual.pdf

- Issuer Reports (`doc`)
  - YYYY-M-D_quarterly.pdf
  - YYYY-M-D_annual.pdf
  - YYYY-M-D_other.pdf

- Definitive Proxy Statements (`def`)
  - YYYY-M-D_annual.pdf
  - YYYY-M-D_special.pdf

### Client B (CIK: YYYYYYYYYY)

- Statements of Profit, Loss, and Retained Earnings (`pnl`)
  - YYYY-M-D_quarterly.pdf
  - YYYY-M-D_annual.pdf

- Balance Sheets (`bal`)
  - YYYY-M-D_quarterly.pdf
  - YYYY-M-D_annual.pdf

- Issuer Reports (`doc`)
  - YYYY-M-D_quarterly.pdf
  - YYYY-M-D_annual.pdf
  - YYYY-M-D_other.pdf

- Definitive Proxy Statements (`def`)
  - YYYY-M-D_annual.pdf
  - YYYY-M-D_special.pdf

## Validate public meetings

Run `npm ci --prefix .github/ci` and `node --test .github/ci/meetings.test.js` from the repository root.
See [publishing meetings](meetings/README.md) for regenerating and validating the checked-in manifest.

## Disclaimer

The documents provided here are for informational purposes only and should not be considered as financial advice, an endorsement of any investment opportunity, or a securities offering solicitation. Always consult with qualified financial professionals before making any investment decisions.

## Contact

If you have any questions or need assistance, please contact our support team at support@blocktransfer.com.

---
BlockTrans Syndicate | www.blocktransfer.com
