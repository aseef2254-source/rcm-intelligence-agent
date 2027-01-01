# Architecture and milestone plan

The prototype is a deterministic proposal engine. It is not an AI agent yet.

1. **Current**: rank synthetic work, generate proposals, preserve local audit trail and human review.
2. **Next**: original mock billing portal, browser adapter, action schema, simulator, retry and idempotency tests.
3. **AI**: model adapter with explicit allowed actions, evidence references, constrained output and token budgets. No PHI. Benchmark accuracy, missed deadlines, and cost against deterministic baseline.
4. **Operations**: server-side tenant enforcement, job scheduler, durable state, append-only audit controls, role-scoped approvals, secrets vault and incident response.
5. **Pilot**: only after independent security review, practice and platform authorization, legal/contractual checks, and required BAAs. Begin read-only; manually validate results.

Priority weights in engine.mjs are initial product assumptions, not clinical guidance or payer-specific rules. No deadlines are generated from payer policy; fixture deadlines are explicit synthetic inputs. An unknown deadline remains unknown. Real policy evidence would carry source, applicable plan, effective date, and verification timestamp.

The intended owner decides which actions the system may propose, execute, or never perform. Approved recommendations should be separate from external execution, with policy checks enforced outside the model.
