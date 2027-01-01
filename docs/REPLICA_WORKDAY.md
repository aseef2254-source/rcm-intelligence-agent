# Aseef-style browser workday — v3.1

A working local **fictional-only** browser prototype aligned with a preventive RCM workday, not a general-purpose AI clone or a live client login agent. No model API or paid service is used. The deterministic workflow is informed by the user's stated approach; it is not trained on actual work histories or patient information.

1. On a desktop install the optional Playwright and Chromium dependency as described in the pilot guide.
2. Open `Start-Replica-Windows.cmd` or run `npm run replica`.
3. Manually sign in as Viewer in the dedicated fictional Chromium window, then open its billing portal. Sign into the local supervisor console, arm and attach.
4. Click **Run browser workday**. A real Chromium session navigates the fictional worklists, clears supported filters, visits all pages and verifies source records.
5. The panel shows the current prioritized work, specific evidence, work performed, accountable review role, next action, draft internal work note, and an unsent draft message where appropriate. Inspect evidence directly from each item.
6. Review the case using the existing supervisor controls. Advance the scenario to test changed evidence. Re-run the workday; stale, partial, disconnected or wrong-practice state suppresses the handoff.

The workday emphasizes imminent filing/authorization dates, upstream shared root causes, documentation dependency, denial/AR evidence, eligibility and reconciliations. It distinguishes investigation from deferred or waiting work and avoids generating repeat outreach when waiting on evidence. A visible claim status does not prove payer-specific requirements, payment recovery or patient responsibility.

No messages are sent or notes written into an external system. No real claims are submitted, financial or clinical records changed, or external credentials accepted. The session is limited to the original fictional portal. This is not a HIPAA compliance claim or proof of ability to operate arbitrary vendor websites.
