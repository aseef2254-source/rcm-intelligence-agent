# Contributing

This project welcomes improvements to fictional, evidence-first RCM workflows.
Work on one specific issue, reproduce it using synthetic data, add a test,
and explain the impact and any limitations in your pull request.

1. Fork or clone the public repository.
2. Use Node.js 20+; CI targets Node 22.
3. Run `npm run verify` before and after changes. If changing UI or portal
   navigation, run the optional Chromium test described in the README.
4. Keep rules separate from payer policy. Do not infer coverage, filing
   deadlines, liabilities or payment results from another payer or product.
5. Never include PHI, private contracts, passwords, credentials, patient
   screenshots, or protected software assets. Add fictional fixtures instead.

Use GitHub issues for non-sensitive bugs and improvement proposals. A useful
issue includes steps to reproduce, expected behavior, observed behavior,
version and a synthetic example. Do not manufacture contributor, usage or
deployment statistics. The project is an early open-source prototype.
