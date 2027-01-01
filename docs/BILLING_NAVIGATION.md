# Billing navigation rehearsal — v2.9

The manually attached read-only browser now traverses an original fictional billing dashboard, rather than a single flat list. Its workflow categories were informed by publicly documented SimplePractice insurance workflows, not by copying any vendor screen or reverse-engineering actual selectors.

| Fictional section | Evidence investigated |
| --- | --- |
| Filing readiness | Unsubmitted claims; diagnosis/signature evidence and filing deadlines |
| Claim follow-up | Rejected, denied, outstanding and paid claims; rejection is distinct from denial |
| Coverage and authorization | Upcoming coverage checks and authorization expiry |
| Payment reconciliation | Unmatched payment references |

The classic layout uses three rows per page and the revised layout two. The revised claim worklist defaults to open records only; paid claims are still included in the all-records source total. The agent recognizes the supported filter, clicks Show all records, verifies the resulting unfiltered state, then follows the visible Next page controls in strict order. It reconciles all page counts, validates page size and page position, and refuses incomplete or duplicated records. A known filter is recoverable; an unknown or ambiguous screen is not. In that case the agent blocks until the supervisor detaches it and the human manually restores the fictional billing home.

At attachment and each full scan the agent verifies a unique supported heading, exact practice and revision, all four navigation links, section record counts, explicit empty-state confirmation, and unique record coverage across the home total. It clicks visible links and checks exact destinations; unknown screens, ambiguous links, wrong practice, count changes, cross-section duplicates or inconsistent revisions stop the agent. Record details must agree with the section, identity, revision and practice. A later stage can move a paid claim from filing into follow-up. Only supported fictional statuses are accepted; no unknown real-world status is guessed.

Public workflow references (reviewed January 1, 2027):
- [SimplePractice Insurance Essentials](https://support.simplepractice.com/hc/en-us/articles/48486971924621-Insurance-Essentials): claim filing, insurance status checks, pre-submission checks and electronic payment reports.
- [Understanding claim statuses](https://support.simplepractice.com/hc/en-us/articles/207622986-Understanding-claim-statuses): status interpretation and payment report review.
- [Handling claim denials](https://support.simplepractice.com/hc/en-us/articles/360015927851-Handling-claim-denials): distinction between payer denial and rejection and need to confirm payer requirements.

This is a **simulator-only navigation contract**. No SimplePractice production site, customer account or patient data was accessed. Actual vendor screen recognition, vendor-specific pagination, real payer statuses, and approved live integration remain unimplemented. The visible count checks are consistency checks against the simulator, not proof of completeness on any real EHR. No actions that change claims, eligibility, payments or clinical records are available. See [browser attachment](BROWSER_ATTACHMENT.md) for limitations.
