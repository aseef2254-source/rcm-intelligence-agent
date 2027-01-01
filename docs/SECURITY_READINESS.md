# Security readiness — v2.5 (synthetic pilot)
This is an engineering readiness checklist, not a HIPAA compliance determination or legal advice. No actual PHI, client credentials, actual portal login, or live writes are permitted. Secure mode is a local rehearsal; default training mode intentionally remains unauthenticated.

## Implemented and tested in simulation
- Dedicated client binding for source, persisted runtime, portal receipts and security log.
- Local role-key access, server-side role authorization, login throttling, revocable short-lived sessions, same-origin mutation checks.
- Restricted agent capability, distinct from human management access; only an explicitly approved fictional marker can be written.
- Deny new work and marker writes on stop; restart begins stopped; supervisor re-arm clears old schedules. Already-committing actions may complete, and uncertain receipt recovery remains essential.
- Single-process security-ledger lease; a stale lock after abrupt termination requires verified local recovery.
- Bounded authorization event history with local file permissions; operational audit and receipt journal remain independent. No login keys, tokens or payloads stored in security log. This is not immutable storage or a forensic audit system.
- No external transport or paid model mode in secure client profile.

## Required before any real healthcare use
| Area | Evidence still required |
|---|---|
| Authorization and contracts | Written client permission, approved software/system access method, applicable BAAs (including subcontractors), reviewed permitted uses and disclosures, any applicable 42 CFR Part 2 obligations |
| Risk management | Documented organization-specific risk analysis; independent security review and remediation; clear accountable security contact |
| Identity and authorization | Unique accountable user identities, MFA, centrally managed lifecycle and revocation, role review, least privilege, client tenant authorization on every request; secure service identities |
| Data protection | Approved hosting/jurisdiction, TLS, encryption at rest and managed keys, secret manager, approved retention/deletion and minimum necessary data, backups and restore testing; no PHI in logs or unauthorized model calls |
| Monitoring | Protected audit retention with actual outcomes, alerting and incident response/breach workflows; independent penetration testing and vulnerability management |
| Safety of workflows | Authorized vendor access, nonproduction or approved test tenant, source provenance, explicit write approval, reconciliation, rollback/recovery, monitoring and human escalation |
| Workforce and continuity | Training, device and access policies, disaster recovery and contingency plan, risk review of overseas access and support |

## Official references
- HHS: [Guidance on HIPAA & Cloud Computing](https://www.hhs.gov/hipaa/for-professionals/special-topics/health-information-technology/cloud-computing/index.html)
- HHS: [Cloud service processing of ePHI and BAAs](https://www.hhs.gov/hipaa/for-professionals/faq/may-a-hipaa-covered-entity-or-business-associate-use-cloud-service-to-store-or-process-ephi/index.html)
- HHS: [Overseas storage or processing risk considerations](https://www.hhs.gov/hipaa/for-professionals/faq/do-hipaa-rules-allow-a-covered-entity-or-business-associate-to-use-a-csp-that-stores-ephi-outside-of-the-united-states/index.html)
- eCFR: [45 CFR Part 164](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164)

HHS explains that using cloud services for ePHI requires applicable compliant agreements as well as compliance with the HIPAA rules and risk analysis. Encryption alone does not make a cloud provider exempt. These are not met merely by passing prototype tests. The secure mode must not be exposed on a network.
