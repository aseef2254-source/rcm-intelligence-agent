# Security boundaries

This project is a synthetic demonstration ONLY. Do not store or transmit PHI, credentials, production screenshots, financial data or confidential client records. No external integrations are enabled. Public contributions must be fictional.

The browser's local storage and local audit entries are not suitable for real healthcare data; filtering workspaces is not a tenant security boundary. The demo server binds to loopback only.

Production prerequisites include written practice and EHR/payer authorization, vendor and subcontractor agreements where applicable, verified HIPAA-eligible API configurations, risk analysis, access control, MFA, encryption, secure secret storage, retention policies, tenant isolation, independent security review, logging and incident response. Where applicable evaluate 42 CFR Part 2 obligations. Do not use browser automation to bypass site restrictions or access controls.

No claim of legal compliance or certification is made.

## v0.2.0 adapter boundaries

The portal server rejects non-GET requests. Browser/HTTP adapters accept only explicit HTTP loopback URLs and verify the simulator identity; records are strictly shaped and synthetic. The browser CLI also blocks non-loopback-origin network requests. These are demo controls, not production security isolation.

Model planning is opt-in and bounded to checked-in fictional fixture content, an allowlisted output action and referenced source IDs. It uses no model tools, stores no API state by request, and cannot execute actions. The live API path is not verified; mocked transport tests cover request/response controls. Do not infer that the API's `store:false` request alone is HIPAA compliance. No secret belongs in source control.

## v0.3 runtime boundaries

Single-host local JSON checkpoints use temporary-file replacement with
restricted file mode; no claim of power-loss durability is made. The local
lock is advisory and PID-based; never run recovery while another process is
active. The persisted file is deliberately ignored by git. Local state is
not a secure multi-tenant store, and CLI review actor names are not authenticated
identities. Never use real patient information, even in reviewer rationale.
The local watcher executes only read-only synthetic scans and does not call
OpenAI, a payer portal or a real EHR.

## v0.4 local management API

The API binds through the loopback-only simulator server, validates the exact
loopback Host and same-origin POSTs, constrains JSON bodies and rejects
unexpected fields. Review tokens prevent stale UI approvals. This is defense
in depth for an isolated local demo, **not** authentication, access control,
multi-tenant isolation or permission to connect to a live EHR. A paused
schedule prevents future timed work but may not interrupt a run that already
holds the local lock. The recent audit export is limited to 200 events; the
ignored local file retains the full local audit history. No real PHI belongs
in this application.

### v0.5 decision quality and reporting

No actual payer rules, patient-level data, or private payer contracts should
be supplied. The source directory links to public official sites only; the
app does not fetch policy text or transmit records to those sites. Reports
are synthetic local exports, not financial statements or claim-resolution
evidence. The advisory gate permits only listed investigative actions with
source IDs, uncertainty and review. The gate does not prove semantic
correctness or make the prototype suitable for HIPAA-regulated data.

Follow-up memory records fictional notes and reminders in the same local file.
Do not enter real patient communications or clinical/financial records.
Reminder dates, notes and reviews are not proof of sending a message, verified
payer policy or resolving a claim. The local file is not an authenticated,
encrypted, multi-tenant production database.

v0.7 permits one fictional, append-only internal marker after explicit supervisor
approval. The marker endpoint requires local origin, exact structured command,
matching persisted intent and source identity; it cannot accept arbitrary text,
change claims or send messages. Local origin is not authentication; this is not
production authorization. Uncertain writes require receipt verification before
retrying the same operation ID. No automatic rollback or live-system adapter is
provided. Preserve both runtime and portal files; do not publish either.

The v0.8 practice lab only serves fixed fictional examples through a read-only
endpoint. The evaluator accepts structured synthetic inputs, not arbitrary
text or uploaded claim files. Scope checks prevent a different practice,
service, product or future observation from being treated as applicable
evidence. This is not a tenant isolation system, payer verification service,
clinical-documentation validator or release-to-bill control.

Multi-day replay is explicitly enabled through a separate local runner.
The only source changes are fixed, fictional scripted snapshots; arbitrary
claim uploads, live credentials and real payer data are unsupported. Marker
execution still requires approval and receipt verification and cannot
modify billing fields. Stage guards reject stale action requests; source
retirement or a fictional paid status is not proof of actual revenue recovery.
