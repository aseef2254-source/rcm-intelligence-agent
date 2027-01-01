# Architecture and milestone plan

The prototype combines a deterministic evidence-based priority engine with an optional advisory AI planner. It is not a production autonomous RCM agent.

1. **Implemented**: independently served original synthetic portal, source record validation, read-only HTTP adapter and optional browser adapter, evidence-linked discovery, practice-scoped grouping, dynamic priority, human review and local audit history. Browser contract tested with a fake page; real rendering/navigation not yet verified.
2. **Implemented adapter, not live-tested**: optional OpenAI Responses API with Structured Outputs; one bounded advisory call, literal fictional fixture allowlist and no external action tools. Test with simulated transport; a paid live call requires explicit opt-in.
3. **Next**: real browser integration test, evaluation scenarios, trace/retry and resumable read-only work sessions. Compare model advice with deterministic baseline and measure errors/latency/cost.
4. **Operations**: server-side tenant enforcement, job scheduler, durable state, append-only audit controls, role-scoped approvals, secrets vault and incident response.
5. **Pilot**: only after independent security review, practice and platform authorization, legal/contractual checks, and required BAAs. Begin read-only; manually validate results.

Source-derived tasks preserve explicit provided deadlines; an unknown deadline remains unknown. Group only same-reason rejections in the same simulated workspace, retaining earliest deadline and disjoint source IDs so exposure is not counted twice. Priority weights in engine.mjs are initial product assumptions, not clinical guidance or payer-specific rules. Real policy evidence would carry source, applicable plan, effective date, and verification timestamp.

The owner must decide which actions can be proposed, executed or never performed. Approval of a recommendation is not authorization to execute a real-world action. Enforce permissions outside the model.

## v0.3 durable execution

The local runtime implements the previously proposed durable-state and
scheduling increment: one atomic JSON snapshot, exclusive single-host writer
lock, per-record checkpoints, retry limits, resumable runs, source-ID
revalidation, evidence-sensitive reconciliation and local timed watcher.
Unchanged reviewed or returned tasks are not re-proposed. A changed source
record reopens its previous task, and disappeared records are retired only
after a complete scan. Tests include interruption, real abrupt subprocess
termination, stale-lock recovery, overlapping workers, retry limits and
review persistence. This was initially exposed by CLI; v0.4 connects the browser console to this runtime. No external scheduler or production database is deployed.

Production still requires a transactional database, authenticated review
actors, multi-tenant authorization, robust distributed locking and job leases,
immutable audit storage, monitoring, source revision controls and verified
compliance. Local scheduler polls every two seconds while the watcher runs;
missed periods are not replayed in bulk. This is intentional to avoid
duplicated work after a restart.

## v0.4 operations interface

The browser console uses a narrow local HTTP runtime API sharing the same
atomic checkpoint file as the CLI. Status is a derived read model including
priority queue, counts, alerts, last completion, next due time and active
checkpoint details. Mutations are limited to synthetic scan, review,
configure/pause schedule and reset exhausted retry; no real-world execution.
A review carries the current proposal audit event ID, checked under the same
writer lock to reject stale decisions. The local server runs the configured
schedule every two seconds; persisted schedule config is disabled by default.
Monitoring is deterministic and read-only, with explicit uncertainty and
synthetic source evidence. Local HTTP integration tests cover restarts,
same-origin enforcement, stale reviews and timer execution. A real browser
test is included, but the current execution environment has no installed
Chromium binary and its result is not verified.

### Investigative intelligence (v0.5)

Deterministic task discovery and priority remain the source of the work queue.
The knowledge module enriches each task with original investigation guidance
and source facts; it cannot change the queue or act on a claim. The advisory
gate separately checks the optional model's structured response; it is a
guardrail, not an assessment of all real-world correctness. The policy
research module is an offline directory with synthetic evidence scope checks.
No live research or policy interpretation is automated. Daily reporting
reads persisted audit and current queue data without changing either.

### Follow-up memory (v0.6)

`followup.mjs` owns the internal date window, reminder lifecycle, audit-backed
update tokens, and task history projection. Reminder initialization and
closure are committed atomically with the completed source snapshot and
review updates. The ranking engine checks due status at read time, so date
progression does not write duplicate events. The local API exposes only a
specific reschedule operation with a rationale and current token; no
external action interface is introduced. Existing snapshots are upgraded
on successful scans; malformed persisted reminder tokens fail closed.

### Controlled execution (v0.7)

A local supervisor approves a single synthetic proposal with its current audit
token. The execution journal is saved before any write. Only the exact allowlisted
marker command with matching task evidence fingerprint is accepted by the
separate portal receipt ledger. Operation IDs are idempotency keys. The runtime
verifies a receipt independently instead of relying on the mutation response;
unknown outcomes are persisted and recovered manually, not by scheduled scans.
Current proposed evidence is rechecked before recording a marker and before
applying review; historical receipts do not approve later evidence. The two
local files are separate durability boundaries, not a distributed transaction.

### Evidence practice lab (v0.8)

A separate, read-only scenario evaluator validates typed synthetic case
envelopes and evidence kinds, then evaluates six workflow families. It returns
a structured result code, cited source IDs, missing evidence, investigative next
step and mandatory-review/no-execution qualification. Case titles and inputs
are defined separately from the test expectations. The practice lab does not
modify persistent task, follow-up, execution or portal ledgers. Example links
in the task detail are gated by the original fixture fingerprint and are
explicitly labeled as distinct fictional cases, not supplemental evidence.

### Multi-day replay (v0.9)

The scenario runner uses a separate persisted runtime and portal ledger. Four
predefined source snapshots are derived from a durable sequential stage number.
Advance requires a completed scan of the previous revision and no active
checkpoint; it is an operator action, not the agent simulating payments.
Runtime and portal locks are ordered runtime then portal for stage progression.
Revision-aware adapters check the source revision before, during resume and
after collection; mismatches reset partial results and retain the last
completed queue. Stage guards are rechecked inside the runtime lock before
review, follow-up or execution. Scenario timestamps are fixed to the selected
fictional day, so scheduling is intentionally disabled.


### Restricted browser transport (v1.2)
`BrowserExecutionAdapter` uses an isolated Playwright context with service workers disabled and a loopback-only path/method allowlist. It follows visible source links, validates simulation headers, exact routes and visible IDs, reads revision and evidence, and fills a native form with an already-approved operation reference. The server derives the authoritative command from the durable journal, validates source and workspace, and redirects to an independent portal receipt. The execution engine separately reads that receipt and retains uncertainty on failure. The direct HTTP transport remains the dependency-free default. The browser path is not arbitrary-site navigation, a credential store, a production security boundary, a learned policy engine, or a model-directed computer-use system.


### Model-guided advisory investigation (v1.3)

The orchestrator selects an existing open task and compares it with the canonical shipped scenario. The transport receives only the workflow, deterministic priority, allowed investigative actions, unread synthetic IDs and previously revalidated fictional records. It returns a strict enumerated next-record decision until all source records are checked; then it can recommend an allowlisted action or escalate. The local state machine rejects unknown fields, invented IDs, group evidence omissions, duplicate reads, skipped evidence and approval-free decisions. The write adapter is never invoked. A source revision guard and current task token block stale results; the validated trace is stored with the audit event, and same-mode repeats reuse the verified trace. Model mode is opt-in, bounded to twelve API requests per server process, and never used by the scheduler. Default mode is deterministic rehearsal. This is not a general-purpose navigation model.
