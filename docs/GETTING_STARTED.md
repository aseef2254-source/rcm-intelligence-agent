# Getting started — fictional prototype only

For v2.6, the recommended path is the secure guided launcher: see [START-HERE.txt](../START-HERE.txt) and [Pilot guide](PILOT_GUIDE.md). The older unprotected sandbox instructions below are retained for developers and fictional training only.

RCM Intelligence Agent 1.0 is a runnable local demonstration of an
evidence-first billing workflow. It is not a real billing product or an
autonomous employee. No key, subscription, API usage or dependency download
is needed for the core simulator after installing Node.js. A desktop computer
is recommended; the launcher has not been validated on Android.

## 1. Download and open

Download the repository ZIP from the GitHub Code menu, then extract it into
a folder on your computer. Install Node.js 20 or newer from
[the official Node.js site](https://nodejs.org/); Node 22 is the tested CI
target. Do not install or enter real client credentials.

- Windows: double-click `Start-Windows.cmd`. If automatic browser opening
  fails, open http://127.0.0.1:4173 yourself.
- macOS/Linux: open a terminal in the extracted folder, then run
  `npm start -- --open`. Alternatively run `npm start` and open the address
  above. No `npm install` is necessary for the core demo.

Keep the terminal open; press Ctrl+C when finished. The server is deliberately
local-only and does not run in the cloud. The Windows launcher source is
included but Windows execution has not been tested in our Linux CI.

## 2. Try a normal workday

1. Press **Discover & scan**. Twelve synthetic records form nine tasks,
   of which eight can be reviewed and one is blocked.
2. Inspect priority, facts, root-cause hypothesis, investigation steps and
   previous work. The displayed financial exposure is only fictional.
3. Enter a fictional review rationale and choose **Mark reviewed** or
   **Return for follow-up**. Returning creates an internal reminder rather
   than sending a message or resubmitting a claim.
4. For a single eligible record, **Approve & record marker** writes a
   non-financial investigation marker into the independent fictional portal.
   Verify its receipt in Controlled execution or inspect the portal record.
5. Inspect the daily operations report, audit and six-workflow practice lab.
6. If a marker is uncertain, **Check receipt** first. An explicit retry uses
   the same operation ID. Never assume an unknown result is a success.

## 3. Try multiple fictional days

Stop the usual console, then double-click `Replay-Windows.cmd` on Windows
or run `npm start -- --scenario --open`. The separate replay runs at
http://127.0.0.1:4174. Click Discover & scan, inspect the task list, then
Advance workday and scan again. Four scripted snapshots cover January 1,
2, 4 and 8, 2027. This is a controlled exercise, not real payer responses.
The replay scheduler is disabled.

## 4. Save, restore and troubleshoot

The normal state lives in `.runtime/state.json` and
`.runtime/state.json.portal.json`; replay uses `.runtime/scenario.json`
and `.runtime/scenario.json.portal.json`. These files are ignored by Git.
Stop the server before copying both files together to another local folder.
There is no automated backup, cross-file transaction or production recovery
guarantee. Never upload these files to a public repo.

If start says the port is busy, close the prior instance or set an unused
port locally. If the normal runtime has a stale lock, verify its owner has
stopped, then use `npm run agent:recover`. If a replay or portal-ledger lock
is stale, inspect the local lock with a maintainer; do not delete a live
process lock. If uncertain about state preservation, make a backup first.

For reviewers: `npm run verify` runs the automated unit/integration tests
and a separate end-to-end HTTP acceptance walkthrough in a fresh temporary
directory. Optional Chromium integration is described in the README and
performed by GitHub Actions. No paid AI call is required.

## What this cannot do yet

No live EHR access, actual insurance verification, claim submission, appeals,
funds movement, patient communications, real payer policy decisions, cloud
hosting, or production authorization. The optional AI advisory adapter is
only mock-tested. Do not enter PHI or private client data. HIPAA readiness,
applicable agreements, authorized integrations and independent security
assessment are separate future work.


## Optional browser-operated simulator (v1.2)

This mode uses a separate Chromium window to work through the original fictional billing portal, not the browser containing your real accounts. Install the optional Playwright dependency and Chromium:

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
npm run start:browser -- --visible
```

After installing Playwright and Chromium, Windows users can double-click `Start-Browser-Windows.cmd` instead of running the last command. Open the localhost console URL printed in the terminal. Click **Discover & scan**, inspect a fictional single-record task, enter a fictional rationale, then click **Approve & record marker**. The fresh automation browser follows the source link, fills the approved reference, clicks the native form and reopens the receipt independently. The local console shows the verified marker when confirmed. If verification is uncertain, use **Check receipt** before explicitly retrying the same approved marker. No client logins, claim submissions, payment posting or patient data are supported. The hosted demo is separate and does not operate a Chromium browser.


## Advisory investigation (v1.3)

You can use this without a paid model. After scanning, select a proposed or blocked task and click **Run investigation rehearsal**. A step list shows which source records were reopened, the advisory action or escalation, evidence IDs and remaining uncertainty. Approve an internal investigation marker separately if appropriate. The rehearsal never takes actions for you. Repeating the same current investigation reuses its trace.

An optional, explicitly billable GPT-6.2 Sol mode is available for synthetic fixtures only. Securely configure `OPENAI_API_KEY` and `ENABLE_PAID_AI=yes` in your desktop environment, then launch `npm run start:browser -- --ai --visible`. The button says **Run model investigation (billable)**. It does not run until clicked and will use at most twelve requests in one server session. Live model execution has not been verified; mocked model and real browser transport tests exercise the integration separately. There is no real payer or client access.
