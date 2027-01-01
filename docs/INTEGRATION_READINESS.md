# Integration-readiness gate — v3.0
## Decision
**Do not connect this software to a real SimplePractice account or a test account without vendor authorization.** SimplePractice's published terms section 15.3 restricts automated programs. Its support FAQ states there is no public API. A practice's permission, paid subscription, ordinary billing login, or manually signing in is not vendor permission for automated access. No external URL, operational credential, non-fictitious record, or live write is supported by this release. Do not try to bypass these restrictions with a different profile, extension, private endpoint, or lower request rate.

Official references reviewed January 2, 2027:
- [SimplePractice Terms of Service, section 15.3](https://www.simplepractice.com/terms/)
- [SimplePractice features and public API FAQ](https://support.simplepractice.com/hc/en-us/articles/360034957931-Comparing-SimplePractice-features-by-plan)
- [HHS Business Associate guidance](https://www.hhs.gov/hipaa/for-professionals/privacy/guidance/business-associates/index.html)
- [HHS cloud security and BAA guidance](https://www.hhs.gov/hipaa/for-professionals/faq/do-the-hipaa-rules-require-csps/index.html)
- [HHS minimum necessary guidance](https://www.hhs.gov/hipaa/for-professionals/faq/may-covered-entity-rely-on-a-request-from-a-business-associate/index.html)

## Local verified rehearsal
Run the documented dedicated local fictional attachment pilot. The secure console reports scoped practice, session/ledger health, deliberate arm state, browser session authority, disabled scheduler, offline model mode and current verified scan. All must pass for the label “verified read-only rehearsal”. This is **not** evidence of HIPAA compliance or vendor integration. External and production permission remain false even if every local check passes. External readiness requirements are intentionally not editable in this prototype.

The attached browser holds an in-memory authorization callback bound to the supervisor's session and emergency-stop generation. Each initiated browser operation is also bound to the active management request's authority. Check these at read entry, navigation, request interception, and completion. Stop, re-arm, session expiry or logout invalidates an old attachment; detach, manually restore the authorized fictional tab, and attach again. An in-flight request already sent cannot be recalled. Human browsing before attachment or after detachment is not controlled. There is no production identity provider, secure browser sandbox, or compliance certification.

## Vendor approval request checklist (no patient information)
Ask SimplePractice through its official support or partnership channel whether it offers an approved third-party integration method or synthetic-only testing environment for read-only billing review. Explain the proposed workflows: claim status and filing readiness, eligibility and authorization exceptions, payment reconciliation, prioritized human-reviewed recommendations. Request written requirements on authentication, least privilege, rate limits, automation permissions, test access, data handling and contractual terms. Do not disclose practice credentials or records. If no approved access is available, use manually reviewed, authorized data workflows only after a separate design and security review; this prototype accepts fictional data only.

## Controlled onboarding
1. Written vendor-approved method and test environment, and client-specific authorization.
2. Unique restricted workforce/service identity, reviewed MFA, revocation and supervision.
3. Privacy/security review, applicable BAAs and Part 2 obligations, minimum necessary boundaries, approved deployment and independent risk review.
4. Test using synthetic-only data in approved environment. Verify source completeness, identity, status interpretation, total reconciliation, stop/revocation and negative cases.
5. Review proposed action and intended effect with the billing lead. No financial or clinical action in the existing attached transport. Any future permitted writes need independently tested approval, idempotency, resulting-state verification, reconciliation and recovery.
6. Separate production approval and deployment review; do not interpret a successful local test as permission.

If vendor approval is not available, stop external integration work rather than trying to bypass restrictions. See [security readiness](SECURITY_READINESS.md).
