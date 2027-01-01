# Local pilot guide — v2.7

For the new read-only browser handoff see [Browser attachment guide](BROWSER_ATTACHMENT.md).

Start with [START-HERE.txt](../START-HERE.txt). This is a completed **prototype release**, not a production medical billing product or approved EHR integration.

## Launch choices

Open the entire extracted folder on a Windows, macOS or Linux computer with Node.js 20+ installed. The default startup asks for the fictional practice and mode. A secure instance opens on a free port on 127.0.0.1 only; no hosting, tunneling, network binding, client login, AI gateway or paid model calls are enabled. Random 256-bit role keys are generated for that launch, displayed in the private local terminal, and not stored in project files. Keep the terminal private; do not share the credentials or use them for anything else. The same fictional client and mode retain their own state under `.runtime/pilot/`. Secure access starts stopped every time. Use the Supervisor key to sign in and deliberately arm the agent.

| Choice | What happens |
|---|---|
| Practice A | Filing deadlines, authorization, repeated rejection, denials, AR |
| Practice B | Coverage, reconciliation, signature, rejection and filing exceptions |
| Guided replay | Four scripted source snapshots, scheduler disabled |
| Operations console | Daily worklist, optional explicit local schedule |
| Temporary fresh run | Separate temporary directory removed on normal exit; no existing state deleted |

The default transport is offline HTTP against the fictional portal. For the optional real Chromium agent navigation, install the documented Playwright/Chromium dependency in the extracted folder, then use:

```sh
node scripts/pilot.mjs --browser
```

No dependency installer is run automatically. The restricted browser only visits the local simulator; it cannot import your ordinary browser session or visit an EHR. If you lack Chromium use the default launcher. On macOS, if the `.command` is blocked or not executable, run `node scripts/pilot.mjs` from Terminal instead. Windows and macOS launchers are supplied; the end-to-end automated launch is tested on Linux. Android is not currently supported or tested.

## What to practice

1. Supervisor signs in and arms the fictional agent. Viewer and operator roles cannot arm it.
2. Prepare prioritized work. The managed shift performs a complete source scan, builds priorities, investigates current evidence and saves recommendations. No claim or payment is sent.
3. Inspect the next highest-priority review-ready case. Verify the source, reason, dependencies, suggested next action and policy uncertainty.
4. Write your own fictional rationale. Review, return, or explicitly approve an eligible internal investigation marker. Approval is not a clinical or financial write. The agent independently checks a receipt; an uncertain result must be reviewed, not blindly repeated.
5. View the report. Do not treat a changed or absent source record as recovered money.
6. In the replay, click the next fictional workday when ready; then prepare the updated work. Priorities and source evidence are recalculated.
7. Emergency stop, sign out, then close the terminal normally with Ctrl+C. Stop invalidates new runs and marker authorization; an already-committing action cannot be undone.

The guided panel is a navigation helper and does not grant permissions or automatically approve anything. You may advance with open cases; this deliberately models monitoring and unresolved dependencies across workdays.

## Restore / troubleshooting

- If you close the terminal unexpectedly, verify that no previous process is still running. The secure ledger refuses a second process on the same saved state. Contact the maintainer if a stale lock remains; do not delete a live lock.
- Keys are generated fresh at startup and expire as sessions. Sign in again with the current terminal key if a session expires.
- If the browser does not open, enter the local address shown in the terminal on the **same computer**. Do not forward the port or expose it publicly.
- For a fresh isolated replay, use `node scripts/pilot.mjs --fresh`. Existing saved state is never reset or deleted by this option. Abrupt termination may leave temporary fictional files.
- If data is corrupt or belongs to another practice, startup refuses to proceed. Preserve the files before requesting troubleshooting.
- The operation console runs only while the terminal process is open. Closing the browser alone is not a shutdown.
- For a backup, stop all pilot processes and copy the complete relevant fictional state directory to a private local folder. This is manual copy only, not a production disaster-recovery solution.

## Before a real pilot can be authorized

See [Security readiness and production blockers](SECURITY_READINESS.md). A qualified security/compliance review, approved client/vendor access, unique workforce identities, protected credentials, appropriate agreements, minimum-necessary access, actual EHR integration in an approved environment, and observed safe workflow validation are separate work. This prototype does not have real patient-data processing approval, cloud deployment, actual payer policies, or live EHR credentials. Do not test with production data.
