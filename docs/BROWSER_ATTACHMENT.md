# Manually authenticated browser attachment — v3.0

This rehearsal connects the agent to a tab that is **already open and signed into the fictional portal**, rather than having the agent create a fresh automation page or inject an internal portal access key. The real browser transport uses Chromium DevTools Protocol. This is not integration with an existing personal Chrome profile, SimplePractice, TherapyNotes, BestNotes or any payer system.

## Prerequisites
Install Node.js and the optional Playwright/Chromium dependency described in the repository README. Use a desktop with a graphical browser. No paid API is required.

Run from the extracted folder:
```sh
node scripts/pilot.mjs --attach
```
Choose Practice A and replay, or Practice B. A dedicated Chromium window will open, using a new temporary browser profile and randomly assigned loopback debugging port. The launcher also opens the console in your ordinary browser. It never searches for, attaches to, or imports cookies from your everyday Chrome windows. No custom Chrome path, remote debugger address, profile, client system URL or credential is accepted. Do not visit actual EHRs in the dedicated browser.

1. In the dedicated Chromium window, choose **Viewer**, paste the temporary fictional Viewer key shown in the local launcher, and click **Sign in**. Open the billing portal using the console's **Open billing portal** link. Keep this window on that fictional worklist, with exactly one tab.
2. In your normal browser, sign in to the local console as **Supervisor**, using the separate temporary fictional Supervisor key.
3. Click **Arm fictional agent**.
4. Click **Attach fictional browser**. This explicitly authorizes the agent to use the dedicated tab. The agent verifies the genuine loopback simulator response and worklist before reading anything.
5. Click **Prepare prioritized work**. The agent identifies the billing home, visits each of four visible billing sections, clears supported filters, visits every page, reconciles their counts and snapshot revisions, then scrolls to and clicks visible record links. It verifies the record screen, practice, identity and category before reading evidence. It uses the existing viewer session, without requesting or copying login secrets.
6. Inspect recommendations in the supervisor console. Approving an internal review updates local fictional task history only. The attached mode does not support even fictional portal marker writes; all portal writes and unattended scheduling are blocked server-side.
7. To end, emergency-stop the agent, detach, sign out and close the launcher with Ctrl+C. The launcher closes its dedicated browser and deletes that temporary profile on normal shutdown. It must never close or modify your ordinary Chrome instance.

## Fail closed

Attachment only accepts the launcher-owned, single-tab fictional worklist on its specific loopback origin. A login screen, another URL, extra tab, expired session, failed page, record identity mismatch or unexpected network request causes the agent to refuse attachment or block further activity. The agent does not automatically reauthenticate, switch tabs or find a different browser. A supervisor must deliberately detach and reattach after restoring the fictional worklist; supervisor logout, session expiry, or emergency stop also invalidate the authorization, and re-arming alone cannot restore it; if the dedicated window closed, restart the launcher. A browser interruption can leave a local scan retry checkpoint: explicitly retry it once the browser is available. Previously published work is not replaced by partial scans.

## Limits

- Chrome-compatible Chromium/CDP is being tested with the fictional portal; the normal Chrome profile and live SimplePractice are intentionally unsupported.
- The desktop attachment launcher uses a separate profile and loopback debugging endpoint. CDP is a powerful local capability; another process with local machine access could interact with it. This is **not** a hardened browser sandbox, protected real-client session, or appropriate interface for PHI. The attached page is restricted during agent operation; the human can navigate independently before attachment or after detachment. Do not use sensitive information even in that window.
- The explicit role authorization and session controls remain prototype-only. Production integration would require an approved vendor-supported access approach, unique workforce identity, client authorization, independently reviewed isolation, managed secrets, minimum-necessary access, applicable agreements and an approved test environment.
- The default pilot continues using local simulator API. The previous isolated browser transport remains available with `--browser`; it is separate from this read-only handoff mode. No model call is made in attachment mode.
