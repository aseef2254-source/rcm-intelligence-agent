# Knowledge reference

The nine original RCM investigative playbooks are defined in `src/knowledge.mjs`.
They are deliberately separate from payer rules and focus on evidence-first
investigation, root-cause hypotheses, preventive controls and human review.

`src/policy-research.mjs` contains a primary-source directory, checked January 1,
2027, for Medicare fee-for-service and Oregon Medicaid fee-for-service research.
These are starting points, not evidence of a specific payer decision. The OHA
directory must not be applied automatically to a CCO or commercial plan.
Official documents can change; verify the current version and applicable date
of service before use. The prototype neither downloads nor applies live policy
text. Its evidence assessment accepts only fictional entries and cannot certify
a payer requirement. It declines incomplete/non-matching scope and flags
conflicting findings.

Primary references:
- [CMS professional billing guide](https://www.cms.gov/files/document/mln006976-medicare-billing-cms-1500-837p.pdf)
- [CMS Claims Processing Manual, chapter 29](https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/clm104c29.pdf)
- [CMS HETS](https://www.cms.gov/data-research/cms-information-technology/hipaa-eligibility-transaction-system)
- [Oregon Health Authority billing](https://www.oregon.gov/oha/HSD/OHP/pages/billing.aspx)
- [OHA fee-for-service fee schedule](https://www.oregon.gov/oha/hsd/ohp/pages/fee-schedule.aspx)

Never put patient data, private contracts, practice SOPs or credential details
in this public repository.
