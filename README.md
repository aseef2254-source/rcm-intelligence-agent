# RCM Intelligence Agent

An early open-source prototype for preventive healthcare revenue cycle operations: identifying work, prioritizing deadlines and financial exposure, proposing next actions and recording human decisions.

## Run locally

Requires Node.js 20+; no dependencies, API key or paid service.

```sh
npm test
npm run demo
npm run serve
```

Open http://127.0.0.1:4173. Run the scan, inspect priority reasoning, review proposals with a rationale, filter by synthetic practice, and export the activity log. Data is fictional. Browser storage persists demo state only.

## Implemented today

- Dynamic priority ordering by deadline, illustrative revenue exposure and systemic impact.
- Evidence/uncertainty labels, blocked-dependency detection and draft recommendations.
- Workspace filtering, review gate, audit history and duplicate-proposal prevention.
- Local web console and CLI, with automated tests.

## Not implemented

No AI model, autonomous browser driver, real payer policy retrieval, scheduled background execution, live EHR integration, credential storage, actual payments or claim submission. Workspace filtering is **not** security isolation; local audit history is **not** tamper-proof. This is not a HIPAA-compliant product and must never ingest real patient data. Do not run it against SimplePractice or any real site without written authorization and applicable agreements.

## Roadmap

See [architecture](docs/ARCHITECTURE.md) and [security boundaries](docs/SECURITY.md). The next increment is an original simulated portal and browser-action adapter, then measured AI decision integration with structured guardrails.

## Contributing

Use fictional fixtures only. Explain the workflow and add a reproducible test. Never submit PHI, credentials, private client materials or protected software assets. Open an issue for proposals or defects. License: MIT.
