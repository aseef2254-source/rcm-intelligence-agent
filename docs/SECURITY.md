# Security boundaries

This project is a synthetic demonstration ONLY. Do not store or transmit PHI, credentials, production screenshots, financial data or confidential client records. No external integrations are enabled. Public contributions must be fictional.

The browser's local storage and local audit entries are not suitable for real healthcare data; filtering workspaces is not a tenant security boundary. The demo server binds to loopback only.

Production prerequisites include written practice and EHR/payer authorization, vendor and subcontractor agreements where applicable, verified HIPAA-eligible API configurations, risk analysis, access control, MFA, encryption, secure secret storage, retention policies, tenant isolation, independent security review, logging and incident response. Where applicable evaluate 42 CFR Part 2 obligations. Do not use browser automation to bypass site restrictions or access controls.

No claim of legal compliance or certification is made.

## v0.2.0 adapter boundaries

The portal server rejects non-GET requests. Browser/HTTP adapters accept only explicit HTTP loopback URLs and verify the simulator identity; records are strictly shaped and synthetic. The browser CLI also blocks non-loopback-origin network requests. These are demo controls, not production security isolation.

Model planning is opt-in and bounded to checked-in fictional fixture content, an allowlisted output action and referenced source IDs. It uses no model tools, stores no API state by request, and cannot execute actions. The live API path is not verified; mocked transport tests cover request/response controls. Do not infer that the API's `store:false` request alone is HIPAA compliance. No secret belongs in source control.
