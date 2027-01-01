# Architecture and milestone plan

The prototype combines a deterministic evidence-based priority engine with an optional advisory AI planner. It is not a production autonomous RCM agent.

1. **Implemented**: independently served original synthetic portal, source record validation, read-only HTTP adapter and optional browser adapter, evidence-linked discovery, practice-scoped grouping, dynamic priority, human review and local audit history. Browser contract tested with a fake page; real rendering/navigation not yet verified.
2. **Implemented adapter, not live-tested**: optional OpenAI Responses API with Structured Outputs; one bounded advisory call, literal fictional fixture allowlist and no external action tools. Test with simulated transport; a paid live call requires explicit opt-in.
3. **Next**: real browser integration test, evaluation scenarios, trace/retry and resumable read-only work sessions. Compare model advice with deterministic baseline and measure errors/latency/cost.
4. **Operations**: server-side tenant enforcement, job scheduler, durable state, append-only audit controls, role-scoped approvals, secrets vault and incident response.
5. **Pilot**: only after independent security review, practice and platform authorization, legal/contractual checks, and required BAAs. Begin read-only; manually validate results.

Source-derived tasks preserve explicit provided deadlines; an unknown deadline remains unknown. Group only same-reason rejections in the same simulated workspace, retaining earliest deadline and disjoint source IDs so exposure is not counted twice. Priority weights in engine.mjs are initial product assumptions, not clinical guidance or payer-specific rules. Real policy evidence would carry source, applicable plan, effective date, and verification timestamp.

The owner must decide which actions can be proposed, executed or never performed. Approval of a recommendation is not authorization to execute a real-world action. Enforce permissions outside the model.
