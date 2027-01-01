# RCM Intelligence Agent

**Version 3.1.0 — Aseef-style browser workday and preventive RCM handoff**, focused on preventive revenue cycle operations. Discover fictional billing work, prioritize deadlines and illustrative exposure, propose evidence-linked investigations, record decisions and verified simulator-only markers.

**New to coding?** Read [Getting started](docs/GETTING_STARTED.md). Windows launchers are included; desktop use is recommended. See [release notes](docs/RELEASE_1_0.md).

## Aseef-style browser workday (v3.1)

Install the optional Playwright/Chromium dependency per the pilot guide, then run `npm run replica` or double-click `Start-Replica-Windows.cmd`. Sign in to the dedicated fictional browser, arm and attach it, then click **Run browser workday**. The agent scans and investigates the fictional browser, produces strict-priority work notes, role-specific unsent communication drafts, and preventive next actions grounded in source evidence. See [replica workflow](docs/REPLICA_WORKDAY.md).

## Integration readiness (v3.0)

The secure console reports measured local rehearsal checks and separately lists unverified external prerequisites. No status, checkbox or config can enable external access in this release. The browser authority is bound to the supervisor session and arm generation, and requests also check the initiating user session. Stop, expiry or logout invalidate the attachment. See [integration readiness and vendor approval](docs/INTEGRATION_READINESS.md).

## Browser-session attachment rehearsal (v3.1)

New opt-in `node scripts/pilot.mjs --attach` uses a separately launched, temporary Chromium profile rather than a fresh automation page or any existing personal Chrome session. Sign in manually as Viewer in the dedicated window, open its fictional billing portal, then arm and attach from the Supervisor console. The agent attaches using Chromium DevTools Protocol to that exact already-open tab and uses its authenticated session to recognize the local fictional billing home, click through four worklists, clear supported filters, visit every page, reconcile counts and revisions, and verify record details. See [billing navigation](docs/BILLING_NAVIGATION.md). It does not receive login credentials, write portal records, perform unattended scheduled work, or attach to live SimplePractice. Unexpected navigation, session expiry or additional tabs block further reads. See [Browser attachment guide](docs/BROWSER_ATTACHMENT.md).

## Start without coding (v2.6)

Download the source release ZIP, extract it, and read [START-HERE.txt](START-HERE.txt). With Node.js already installed, Windows users can double-click `Start-Pilot-Windows.cmd`; macOS/Linux users can open the supplied launcher or run `node scripts/pilot.mjs`. This starts a secure, offline fictional pilot with an automatic available local port, fresh local role keys and an easy guided practice panel. It does not require a paid AI key, code editing, npm install or a hosted server. Default transport is the local simulator API; optional restricted Chromium requires installation as described below. See [Pilot guide](docs/PILOT_GUIDE.md).

```sh
npm run pilot
npm run pilot -- --client=practice-b --mode=replay --fresh
```

The new pilot uses separate `.runtime/pilot/<profile>/` paths, never replaces legacy state, and rejects paid-model or external destination options. On every launch, the supervisor must arm the stopped fictional instance. Linux end-to-end launch is covered by automated tests; Windows/macOS and Android desktop support are not verified beyond the supplied desktop launcher scripts (Android is unsupported). The complete set of planned **prototype** milestones is implemented. Live production remains blocked pending separate authorization, security/compliance work and real EHR integration.

## Secure pilot rehearsal (v2.5)

This is an **opt-in, loopback-only, fictional-data** profile, separate from the unprotected training sandbox and earlier dedicated instances. It does not grant access to a real EHR or claim HIPAA compliance.

For a local Bash rehearsal, generate three distinct cryptographically random 256-bit keys (do not put these into source control or a chat):

```sh
export RCM_SUPERVISOR_KEY="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
export RCM_OPERATOR_KEY="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
export RCM_VIEWER_KEY="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
RCM_CLIENT=practice-a PORT=4176 npm start -- --secure
```

Open http://127.0.0.1:4176. Use a securely issued role key from the local environment (not a patient-system password). The process stores only hashes of the keys in memory; the session tokens and internal agent credential are generated at runtime. Do not expose the port via tunneling, proxy, or hosting. Add `--browser` for isolated Chromium, or `--scenario` for a scripted offline scenario. The secure launcher uses separate `secure-*` state files under the selected client profile. Unprotected launchers remain training-only, not a way to operate the secure instance.

| Local rehearsal role | Permission |
|---|---|
| Viewer | Read own fictional status, records and reports; cannot run work or approve anything |
| Operator | Scan, investigate, run offline workloads, manage reminders, pause or emergency-stop; no approvals or schedules |
| Supervisor | Operator permissions, plus explicit approvals, schedules, receipt recovery, scenario progression, security log and re-arm |

Sessions expire after 15 minutes of inactivity or one hour total; periodic status polling does not renew inactivity. Logout revokes the session. Authentication is role-key based, not unique real workforce identities or MFA. Browser cookie is HttpOnly and SameSite Strict; HTTP is strictly local loopback, not a secure public transport. A separate internal capability is restricted to the synthetic portal and never grants access to management APIs. The secure instance is stopped on startup, including restart. A supervisor must deliberately re-arm it, which clears the prior schedule. Stop invalidates in-flight run authorization and blocks new portal mutations; an already-committing local operation cannot be undone. Confirm any uncertain receipt after re-arming. The security log stores a bounded latest 1000 authorization/security events (not a tamper-proof compliance log, and authorization is not evidence of action success). It excludes keys, session tokens, request content and clinical data.

See [Security readiness and production blockers](docs/SECURITY_READINESS.md). Do not use real patient information, credentials or production client accounts.

## Dedicated client instances (v2.4)

The default launch remains a shared **fictional training sandbox**, including the practice labs and a display-only workspace filter. For dedicated client instances, launch two separate local processes on different ports:

```sh
RCM_CLIENT=practice-a PORT=4173 npm start
RCM_CLIENT=practice-b PORT=4175 npm start
```

Open http://127.0.0.1:4173 for Demo Practice A and http://127.0.0.1:4175 for Demo Practice B. On Windows PowerShell, set `$env:RCM_CLIENT="practice-a"; $env:PORT="4173"; npm start` (use a second terminal for B). Add `-- --scenario` for a separate multi-day replay, or `-- --browser` for optional restricted Chromium transport. The dedicated launches use fixed paths under `.runtime/clients/<profile>/` and separate portal receipt ledgers, ignoring shared runtime path overrides. Offline rehearsal only; shared labs are deliberately unavailable.

Each instance serves only its own fixture worklist; foreign record routes, report scopes and workload schedules are rejected. State is bound to the selected profile; a copied snapshot from another profile or the shared sandbox is refused. Each scan requires the exact scoped fixture, including identity, revision and record contents, before publishing. Priorities, follow-ups, source observations, audit logs, receipts, schedules and reports are persisted independently. A separate server process and browser context are used for each browser-operated instance.

**Limitations:** this is local fictional data separation, NOT production multi-tenant security, identity management, role-based access, encryption, or HIPAA compliance. Anyone with access to the local machine can open both local ports or inspect fixture code and files. The shared sandbox intentionally still contains both demo practices. Do not put real client credentials, PHI, or patient information into this prototype. No live EHR or payer access and no clinical or financial writes are enabled. Production requires client authorization, a security architecture, access control, compliance assessment and controlled integration testing. CLI commands still operate on the shared sandbox unless separately configured by developers; use the dedicated launcher.

## Guided workflow lifecycle (v2.3)

Run a managed shift, open a case from the lifecycle panel, and inspect its evidence and investigative advice. Guided approval is available only for a current, exact-scope, independently checked offline recommendation aligned with the risk-based decision; a conflicting recommendation, quality hold, dependency, stale source or pending receipt blocks guided approval. A human can approve an internal review or a single-record fictional marker, or return the proposal for more evidence. The action token binds the source revision, generation, proposal, evidence, quality checks and allowed decisions; the locked action re-reads each record and source revision before proceeding. The existing execution journal independently verifies receipts; uncertain writes require manual recovery. Case state is derived from durable events, including returned-work reminders, reviewed-case source monitoring, changed-source reopening and historical retirement. No marker, review or retirement proves resolution or recovery. Legacy manual proposal controls remain available for operator-led review. No actual claim submission, appeal, payer contact, payment posting or client-system action is enabled.

## Semantic browser operation (v2.2)

The restricted Chromium execution transport reads visible, accessible links and labeled evidence tables rather than relying on the JSON record panel or machine-only selectors. Two original fictional layouts exercise reordered fields, renamed labels, a revised list layout, and alternate form labels. Unknown/missing/duplicate fields and unexpected links or controls stop the operation. The approved marker form uses a one-use, exact-record and exact-operation POST permit in addition to the existing server-side approval, fingerprint and receipt checks. Scenario browser mode changes layout across fictional workdays. No arbitrary websites, real accounts, credentials, desktop control, or clinical/financial actions are enabled. The older read-only portal demo remains available for compatibility with the classic UI.

## Policy evidence research (v2.1)

The policy lab offers 13 fictional cases and a versioned corpus of 14 fictional documents. Screen by exact topic, payer, product, jurisdiction, service code, network, provider type, publication date, service-date effective interval and source-copy freshness. Explicit applicable replacements suppress superseded versions; stale newer versions or potentially relevant stale peers block review. Conflicts block acknowledgment. Source-screening traces include content fingerprints. An operator can acknowledge only a review-ready evidence set using its current fingerprint-bound token; the local review ledger survives restart. This is acknowledgment of fictional evidence, not payer-policy approval or actual eligibility, filing, reimbursement or medical guidance. The existing real primary-source link directory remains separate; no automated live retrieval or real policy ingestion is enabled. Current task reports identify missing policy applicability scope without borrowing fictional findings.

## Adaptive investigation (v2.0)

The adaptive lab contains 30 fictional cases, including six unfamiliar or chained scenarios. The bounded offline engine requests missing source types, reassesses after every response, changes from rejection to payer-status investigation and from reported payment to reconciliation when supported, and stops on scope conflicts, missing records, duplicate candidates, unknown workflows or exhausted request budget. The trace explains each request and handoff. Current queue details and exported reports also expose task-specific evidence strategy derived from verified fictional decision plans. The lab has no connection to the active worklist, external portal, or paid model. It does not execute claims, establish payer policy, learn unrestricted workflows or certify HIPAA readiness.

## Operations manager (v1.9)

Choose a capacity of 1–12 new offline investigations and run a managed shift. Strict priority tiers precede fair allocation across practices within each tier. Verified existing recommendations are reused, unresolved dependencies and quality/receipt holds are routed for supervisor review, and deferred tasks stay open. The consolidated plan and actual workload results are separate and practice-scoped in the exported daily report. A local, opt-in managed schedule uses the same scope and capacity while the server is running. No staff notifications, live patient data, production billing actions or paid API calls.

## Preventive intelligence (v1.8)

After a complete scan that matches the exact shipped fictional source, the portfolio view flags rejection/denial reason families, missing pre-submission documentation, filing and appeal reminders, authorization expiry, unverified upcoming coverage, older outstanding claims and unmatched payment references. The deadline watch window is seven days (two or fewer days critical), and the aging demonstration threshold is 45 days. These are fixed demonstration assumptions, not payer rules.

Compare current signals with the most recent earlier **observed** source revision, distinguishing persistent, new, reappearing and fewer flagged records. A new record in the same reason family can signal recurrence even if the total count is unchanged. No rate or loss forecast is inferred from the small fictional dataset. Signals no longer flagged are not proven resolved. Each signal includes a proposed owner role, preventive control, evidence IDs and verification checklist. Claim source balances are deduplicated across overlapping risks; unmatched payments are shown separately. Reviewed tasks may still carry source risk until evidence changes.

The current panel, scoped operations export and saved workload handoff contain preventive signals. Stale, incomplete or mismatched source suspends the current report, and an older v1.7 state needs one fresh exact scan. All recommendations require authorized review; no new execution permissions, paid calls, or live records are introduced.

## Experience memory (v1.7)

A complete scan records an observation of the exact shipped fictional source revision (timestamp and digest). The bounded memory recognizes only observed revisions, never fabricates skipped workdays, and counts distinct matching records rather than repeat scans. Historical cases are matched by practice and workflow/reason family. Status changes and disappearance from the source are separate signals, not proof of successful recovery or that the agent caused an outcome.

During ordinary proposal review, the supervisor can optionally rate the displayed first step: useful (approve), needs more evidence (return), unsuitable approach (return), or not assessed. Feedback is bound to the exact current revision, evidence, and decision preference; stale preference feedback is rejected. The free-text rationale stays in the audit log and is not treated as a policy instruction. A matching prior unsuitable approach can change a later otherwise actionable recommendation to supervisor escalation (urgent source checks are preserved); missing-evidence feedback adds a prerequisite check. Useful feedback only supports reusing a checklist after checking current evidence. Receipt, quality, source and existing review/deadline gates always take precedence. The simulator marker path is not rated as successful. Memory is advisory-only, not model training, and no API or live payer access is introduced.

Older snapshots without observations are not backfilled; scan the current fictional workday to start recording experience. Memory is visible in the task comparison, saved workload plan and report export. The local workspace filter is not a production tenant/security boundary.

## Decision intelligence (v1.6)

Every current fictional task receives a rule-based comparison of investigative alternatives, their benefits, trade-offs, dependencies and recommended first step. The order of precedence is: current complete source, uncertain receipt, advisory quality hold, reviewed/awaiting evidence state, blocked or escalated advisory/expired source date, urgent authorization continuity risk, then workflow-specific evidence checks. A reviewed task is not repeated, an outstanding claim is not treated as unsubmitted, and an imminent source deadline can override routine waiting. An advisory that recommends escalation is preserved conservatively; a different permitted investigative recommendation is displayed for supervisor comparison.

Task inspection shows source-date urgency (unverified payer rule), possible downstream risks, number of affected fictional records, and source balance. These are not expected recovery, losses, actual payer rules or probabilities. All options are read-only recommendations, and the proposed first choice never changes the original queue order, review token or simulator permissions. Current comparison plans are scoped in the operations report and saved as historical recommendations in workload handoffs; a stale or incomplete source suspends current decision comparison. No paid model calls or external actions are introduced.

## Quality control (v1.5)

A separate deterministic verifier checks the current exact fictional fixture, workspace, source revision, proposal token, evidence digest, complete unique record visits, final-step consistency, permitted action, required human review, and explicit uncertainty. A recommendation that simultaneously marks the source incomplete is held. It is not an independent clinical or payer-policy expert and a pass does not establish claim correctness or permission to execute.

An unverified advisory is hidden and places the current proposal on quality hold. Approval and a new simulator marker are blocked until a fresh investigation passes for the affected mode, or the supervisor returns the task for follow-up. Receipt verification is still available. An unchanged valid cache is reused; a bad or legacy offline trace can be replaced by a fresh bounded rehearsal on the next workload run. Both the hold and successful repair remain in the audit log. A model investigation is never automatically retried, and no paid transport is used by the workload. Explicit model investigation may be run again by the operator. Manual review without any advisory remains possible; this is not an enforced production QA process.

## Daily workload manager (v1.4)

Select a fictional practice (or all) and click **Run workload**. It refreshes the complete synthetic source, ranks open tasks, investigates eligible items using the offline rehearsal transport, remembers verified advisory traces for the same source revision and investigation token, and saves a priority-ordered handoff. The maximum is 12 new investigations per shift; cached investigations and waiting items do not use that allowance. Uncertain receipts and missing dependencies go to supervisor review, and failed source validation stops subsequent investigations. No claim changes, paid model calls, or approval decisions occur.

Use **Enable workload schedule** and the Daily interval for automatic local shifts (first run is due immediately). The selected practice is captured when scheduling. Pause stops future scheduled runs; no always-on cloud worker is provided. Use the local server scheduler, not a simultaneous CLI watcher. The last 30 workload reports are saved locally; interrupted runs retain the last handoff checkpoint and require another run. All source data is fictional, and the workspace filter is not a production tenant boundary. The optional explicit paid-model task investigation remains separate.

## Advisory investigation (v1.3)

In the local Operations console, scan the current fictional workday, select a proposed or blocked task, and select **Run investigation rehearsal**. The agent reopens each required source record, validates the entire record against the exact shipped scenario fixture, chooses an allowed investigative recommendation (or escalates a blocked dependency), and records a structured advisory trace. It does not mark the task reviewed or issue any write. The deterministic priority score remains authoritative; the decision transport chooses a bounded record-visit order and investigative action. The trace is tied to the current source revision, task token and advisory mode so old evidence cannot silently be reused. The offline rehearsal is deterministic, not a generative AI.

Optional model mode: with an OpenAI API key configured securely in your local environment, explicitly set `ENABLE_PAID_AI=yes` and launch `npm run start:browser -- --ai --visible`. Click **Run model investigation (billable)** on a task to request model-guided read-only investigation instead of rehearsal. It uses the Responses API, GPT-6.2 Sol, strict structured output and local decision validation. Maximum six requests per investigation (at most five fictional record visits plus one decision); maximum 12 paid requests per server session, including failed requests. There is no background model use, blind retry or automatic fallback. Do not put any keys or credentials in source control, browser storage, forms or chat. Model calls accept only exact built-in scenario records; do not enter actual patient or practice data. Model transport was tested with mocked responses; no paid request or live-model accuracy test has been performed.

API references: [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) and [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol). Structured output limits the shape of a completed response; local validation still rejects unsafe or incomplete decisions. This is not general-purpose computer use, payer-policy verification, HIPAA compliance or permission to take actions on any live account.

## Browser-operated mode (v1.2)

The local agent can now operate the fictional billing portal through a fresh Chromium browser, rather than sending direct record/marker API requests. The agent opens the visible worklist, follows record links, reads source evidence and revision, and, only after you approve an eligible single-record proposal, fills and submits the native HTML investigation-marker form. It then reopens the separate receipt page to verify the result. The approval journal and portal ledger remain durable. The form cannot modify claims, patient balances, diagnoses, payments, coverage, or authorization.

On a desktop with Node.js 20+, install the optional browser dependency from its official package registry:

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
npm run start:browser -- --visible
```

Open http://127.0.0.1:4173 and select **Discover & scan**. On a single-record proposed task, enter a fictional review rationale and select **Approve & record marker**. Verify the receipt in Controlled execution. Omit `--visible` to run the isolated browser headlessly. Add `--scenario` for the multi-day fictional replay (port 4174). Browser mode defaults to separate local runtime files and never uses your signed-in browser profile, client credentials, real EHR or model API. A restricted browser context permits only the original loopback portal paths and native marker form. The browser transport is deterministic, not a general-purpose vision or model-based agent.

The public project also retains the default dependency-free simulator (`npm start`) and the private hosted practice demonstration; the hosted website remains browser-local and does **not** run Chromium automation. Run `npm run verify` for unit and acceptance tests and `npm run test:browser` for both real Chromium suites. A missing local browser executable requires installation; the GitHub Actions browser job installs one separately.

## Practice shift (v1.1)

Run `npm run practice:shift` to see the agent select the highest-priority work, re-open each fictional record, verify source evidence, apply a non-financial internal investigation marker to eligible single-record proposals, independently check its receipt, and escalate grouped or blocked tasks. Repeated source evidence does not create duplicate markers. All actual reviews, claims, payments and payer decisions remain unchanged. The practice portal is independent of the durable runtime; this training-only session is in-memory and never connects to an EHR, model or external system.

The hosted practice demo offers a one-click version of the same exercise. It is private, browser-local, and resets on reload.

## Try the simulator

Requires Node.js 20+; the standard demo uses no dependencies, API key or paid service.

```sh
npm run verify
npm start
```

Open http://127.0.0.1:4173 for the agent console. Select **Discover & scan** to read an independent, fictional billing worklist, group related rejections and inspect evidence. Open the original synthetic portal at http://127.0.0.1:4173/portal. Review proposals with a rationale, filter by fictional practice, and export the recent activity log. Data is fictional. The management console uses the local durable runtime, not browser storage.

While the server is running, use `npm run portal:scan` for a dependency-free CLI scan through the read-only simulated API. `npm run demo` runs the original rule-engine fixtures.

## Version 0.2.0

- Independent read-only simulated billing portal with 12 fictional records.
- Discovery adapter and evidence mapping derive nine tasks; group matching issues within one workspace, preserve real source deadlines and exclude paid records.
- Eight reviewable proposals, one blocked documentation dependency. Human review and audit history, no external execution.
- Optional browser adapter that navigates only the local simulator and reads visible records. Contract-tested with a fake browser; full browser execution requires installing Playwright and Chromium.
- Optional OpenAI Responses advisory adapter with strict structured outputs, verified fixture-only input, action allowlist and local validation. No API call is made by the default demo or tests.

To try the optional browser path on your own development machine, install Playwright from npm (`npm install --no-save playwright`, `npx playwright install chromium`), start the local server, then run `npm run portal:browser`. No live EHR is supported.

The optional model demo makes one **billable** request only with `ENABLE_PAID_AI=yes` and an `OPENAI_API_KEY` set securely in the local environment: `npm run ai:plan`. Do not put keys in code, files or chat. The adapter uses only the checked-in fictional records, never clinical data. It has mock transport tests; actual model execution has not been verified. The model cannot change priority or execute any action.

## Boundaries

No real payer policy retrieval, unattended cloud scheduling, actual claim or payment actions, live EHR integration or production credential storage. Local synthetic scheduling runs only while the enabled server is active. Workspace filtering is **not** security isolation; local audit history is **not** tamper-proof. This is not a HIPAA-compliant product and must never ingest real patient data. Do not run it against SimplePractice or any real site without written authorization and applicable agreements.

See [architecture](docs/ARCHITECTURE.md) and [security boundaries](docs/SECURITY.md) for the roadmap and limitations.

## Contributing

Read [contributing guidelines](CONTRIBUTING.md). Use fictional fixtures only. Explain the workflow and add a reproducible test. Never submit PHI, credentials, private client materials or protected software assets. Open an issue for proposals or defects. License: MIT.

## Version 0.3.1 — durable runtime and scheduler

The independent command-line runtime is now persistent. It reads the synthetic
portal, checkpoints each record, remembers reviewed or returned recommendations,
and reconciles a complete source scan before replacing the working queue. It
runs without a model, API key, paid service or browser dependency.

With the synthetic portal server running (`npm run serve` in another terminal):

```sh
npm run agent:run
npm run agent:status
npm run agent:review -- TASK-SIM-101 approve "Reviewed fictional source evidence"
npm run agent:schedule -- 15
npm run agent:watch
```

The scheduler operates only while the simulator server or CLI watcher is running.
Stop the watcher or server with Ctrl+C. No recurring cloud task has been created.
For a local manual run use `npm run agent:run`. The state file defaults to
`.runtime/state.json`, ignored by Git; set `RCM_RUNTIME_FILE` to a separate
local file for another test. As of v0.4, the browser console and CLI share this local runtime file. Use one local scheduler at a time.

A failed source read checkpoints progress and retries after a delay. A stopped
worker resumes from existing records; if its process was killed abruptly,
confirm the worker has stopped and run `npm run agent:recover` to remove its
stale local lock, then run again. A live or unknown lock owner is not evicted.
Once retry attempts are exhausted, use `npm run agent:retry` to explicitly
begin a fresh snapshot. Only a complete source scan updates the work queue.
Returned recommendations wait for changed evidence, and reviewed work stays
reviewed until evidence changes. Source IDs are verified before commit; the
static simulator does not provide a transactionally consistent production
snapshot.

Local JSON storage, single-machine PID locks and the CLI review actor are
prototype mechanisms, not production access control, tamper-proof auditing,
or disaster recovery. Keep all data fictional.

## Version 0.4.0 — unified operations console

The browser dashboard and CLI now share the same local persistent state.
Start `npm run serve` and open **http://127.0.0.1:4173**. No API key or dependency
is needed for the basic demo.

- **Discover & scan**: reads the local simulator, commits evidence-linked work,
  and preserves previous completed work if the source becomes unavailable.
- **Agent status**: shows last completion, next scan, retry count and record
  checkpoint. Enable a local interval or pause future scans from the console.
- **Escalations**: urgent source deadlines, blocked dependencies, returned
  work, overdue schedules and exhausted retries; inspect the linked task.
- **Review**: make a simulated review decision with a rationale. The server
  rejects stale proposal tokens, so a refreshed task cannot silently inherit
  an outdated review. No external action is executed.
- The console updates its status periodically and retains drafts during polling.

The local scheduler is explicitly enabled from the interface; it runs only while
the local server is active. Pausing disables future scheduled scans; it does not
cancel an in-progress read. No hosted or cloud process is running. Use one
scheduler/watch process per state file.

Optional browser integration test: install Playwright and Chromium as described
above, then run `npm run test:browser`. The test uses the real synthetic browser
adapter, scans through the UI, reviews a recommendation, reloads and checks
persisted state, verifies workspace filtering and mobile overflow. The GitHub
Actions workflow defines a browser test job; local execution was blocked by
the missing Chromium executable. The v0.4.0 GitHub Actions test and real Chromium browser jobs subsequently passed.

The browser API accepts localhost requests only, limits JSON request size,
checks exact allowed fields and requires same-origin POSTs. These controls are
not authentication or production authorization. All data and notes must remain
fictional. The audit export includes the latest 200 events; full local history
remains in the ignored runtime file.

## Version 0.5.0 — investigative intelligence

- Nine workflow-specific investigative playbooks separate source facts,
  unconfirmed root-cause hypotheses, checklists and prevention controls.
- A primary-source directory provides Medicare FFS and Oregon Medicaid FFS
  research starting points. It does not establish applicable rules on claims.
  Exact payer, product, jurisdiction, service date, code and network/provider
  context must be established. Fictional evidence checks flag scope mismatch,
  date mismatch and conflicting findings. See [knowledge reference](knowledge/READ_ME.md).
- An advisory quality gate rejects actions outside the investigative allowlist,
  unsupported evidence IDs, omitted uncertainty and missing human review.
  Grouped recommendations must reference every affected source record.
- The operations report shows UTC-date activity, current backlog, illustrative
  exposure, workflow distribution and escalations. Export structured JSON
  from the console. Reviewed recommendations are not recovered revenue.
  Scan history is bounded to the latest 100 retained runs; workspace-specific
  scan counts are not attributed because each scan is global.
- Run `npm test` for the regression and decision-quality tests. They evaluate
  synthetic fixtures and guardrails, not real-world clinical, billing or model
  accuracy. No model API call, actual payer verification or external action
  is required to run the demo. The optional advisory model remains mock-tested.

## Version 0.6.0 — follow-up memory

- Blocked dependencies and returned reviews create a persistent **internal**
  reminder automatically, normally two UTC days ahead. This is a demo
  operational default, not a payer requirement. The reminder is capped at
  the source deadline when one is present; an expired deadline escalates today.
- Due and overdue reminders increase queue priority (without removing P0
  source urgency). Unchanged source data never creates another proposal or
  resets the reminder. The agent does not call, email, submit or post payments.
- Inspect a task's memory: previous review rationale, proposal count, recent
  history, reminder status and postponements. Historical reviews are labeled
  when source evidence changes. Changes or retirement close the reminder
  without implying claim resolution; changed blocked evidence gets a new one.
- For simulated work, change a reminder from the task detail with a reason.
  Stale reminder tokens are rejected. Dates must be within today and the
  earlier of 30 days or the source deadline (today if expired).
- Daily operational reports distinguish scheduled, rescheduled and closed
  reminders from actual resolutions, and show the current due/overdue count.
- Existing v0.5 runtime files remain readable; missing reminders are created
  on the next completed scan. The full audit remains local, with the latest
  12 per-task events shown on open tasks. This is deterministic workflow
  memory, not a trained model, continuous unattended cloud worker or a
  production patient-level database.

## Version 0.7.0 — controlled simulator execution

The first supported execution is **recording an internal investigation marker**
on one fictional portal record. In the console, select an unblocked single-record
proposal, enter a fictional rationale, and click **Approve & record marker**.
This is an explicit approval; scheduled scans never perform writes.
Grouped work and blocked dependencies are not eligible.

The agent verifies the source identity, workspace and exact evidence fingerprint,
persists a unique approved intent, invokes the loopback simulator's restricted
marker endpoint, then independently reads the receipt. Only a matching receipt
marks the proposal reviewed. Open the portal record to see its marker count.
The portal uses a separate local ledger (runtime filename plus
`.portal.json`), and the claim's source fields and amount remain unchanged.

If a response is lost, the journal shows an uncertain operation. **Check receipt**
does not write; **Retry same approved marker** reuses its operation ID, first
checks the receipt and then revalidates the current approved source. If the source
changed, recovery will not approve the new proposal. An unresolved operation
blocks further execution and ordinary review for that task. No automatic retry
or rollback is performed; markers are append-only for auditability.

The local HTTP adapter performs the action; the optional real Chromium test
exercises the console approval and inspects the marker in the rendered portal.
The browser-reading adapter itself remains read-only. There is no live billing
system connection, patient data, claim submission, payer communication, payment
posting, or autonomous clinical/financial action. Keep both local state files
together for recovery; neither should be committed or used for production data.

## Version 0.8.0 — evidence-based RCM practice lab

Open **RCM practice lab** in the console and select a workflow and a case.
The 24 fictional cases cover six workflows (four examples each):

| Workflow | Investigations |
|---|---|
| Insurance verification | active response, inactive service date, unknown network, wrong product |
| Rejections | matching missing field, discrepancy, clearinghouse acceptance without payer receipt, missing acknowledgement |
| Denials | matching authorization evidence, service mismatch, missing remittance, contradictory authorization responses |
| AR follow-up | wait for response, due follow-up, unknown payer receipt, payment reported |
| Documentation | signature missing, diagnosis unknown, fields present, different practice |
| Payment reconciliation | exact-reference/amount candidate, cent-level mismatch, duplicate candidates, unmatched reference |

Assessments are deterministic and derive from structured fictional evidence,
not the case ID or an embedded expected answer. The evaluator checks explicit
workspace, product, service, record and date scope, requires known evidence
types, rejects malformed or non-fictional schema inputs, distinguishes missing
and conflicting evidence, and cites the records used. Exact amount comparisons
use integer cents; a matching candidate does not imply posting or receipt of
funds. Read the investigation result and inspect the source facts in the lab.

Six unchanged worklist fixtures link to a **separate** related practice case;
the examples are not additional evidence for the operational task. A changed
source fingerprint removes the link. The lab API is read-only and cannot
modify a claim, operational task or policy. No real payer policies or provider
contracts are encoded. This is a scenario regression suite, not measured
real-world billing accuracy or a trained model. The tests include altered
evidence and scope conflicts as well as the 24 named cases.

## Version 0.9.0 — multi-day scenario replay

Run `npm run scenario:serve` and open http://127.0.0.1:4174.
This uses a separate local state file (`.runtime/scenario.json` plus its
portal ledger) and a fictional UTC clock. The standard console remains
unchanged. Replay mode uses manual scans, not the real-time scheduler.

1. Scan the initial January 1 fictional worklist.
2. Inspect, review or return proposals as appropriate.
3. Click **Advance workday** to reveal the next scripted source snapshot.
4. Scan again before reviewing, rescheduling or recording a marker.
5. Repeat for January 2, 4 and 8. Stage progression is durable and sequential.

The four snapshots introduce changed balances, a newly complete signature,
new rejections, changing aging, source-paid statuses, removal from an
unmatched list and urgent new work. They are scripted external source
events, not agent-caused financial outcomes. The runtime preserves unchanged
reviews, reopens changed evidence, retires missing tasks and retains audit
history. No retirement is represented as money collected. The earlier queue
is visibly stale after advancing, and action requests are blocked until a
fresh scan. Source revision checks detect same-ID data revisions during a
scan and after checkpoint restart. Portal markers validate against the
current scenario snapshot. Scenario clocks are fictional and not payer
deadlines or real operating dates.
