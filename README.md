# RCM Intelligence Agent

An early open-source prototype for preventive healthcare revenue cycle operations: discover billing work, prioritize deadlines and financial exposure, propose evidence-linked next actions and record human decisions.

## Try the simulator

Requires Node.js 20+; the standard demo uses no dependencies, API key or paid service.

```sh
npm test
npm run serve
```

Open http://127.0.0.1:4173 for the agent console. Select **Discover & scan** to read an independent, fictional billing worklist, group related rejections and inspect evidence. Open the original synthetic portal at http://127.0.0.1:4173/portal. Review proposals with a rationale, filter by fictional practice, and export the activity log. Data is fictional. Browser storage persists demo state only.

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

No real payer policy retrieval, scheduled background execution, actual claim or payment actions, live EHR integration or production credential storage. Workspace filtering is **not** security isolation; local audit history is **not** tamper-proof. This is not a HIPAA-compliant product and must never ingest real patient data. Do not run it against SimplePractice or any real site without written authorization and applicable agreements.

See [architecture](docs/ARCHITECTURE.md) and [security boundaries](docs/SECURITY.md) for the roadmap and limitations.

## Contributing

Use fictional fixtures only. Explain the workflow and add a reproducible test. Never submit PHI, credentials, private client materials or protected software assets. Open an issue for proposals or defects. License: MIT.

## Version 0.3.0 — durable runtime and scheduler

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

The scheduler operates only while the local watcher and simulator are running.
Stop the watcher with Ctrl+C. No recurring cloud task has been created.
For a local manual run use `npm run agent:run`. The state file defaults to
`.runtime/state.json`, ignored by Git; set `RCM_RUNTIME_FILE` to a separate
local file for another test. The original browser console still maintains its
own demo-only browser storage; the durable runtime is a separate local CLI.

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
