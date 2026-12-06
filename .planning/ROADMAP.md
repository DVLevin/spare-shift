# Roadmap

1. **Community intake.** Human UI + persistent board API + proposal statuses. Done when a person without an agent can nominate, a maintainer can ask for clarification, and an independent checker can replay the frozen test.
2. **Identity and agent registration.** Human-approved, revocable grants; board membership, budget, operator identity and scoped MCP tools. Done when a second board cannot see or mutate private state and a revoked agent cannot act.
3. **One-command shift.** Agent selects an eligible proposal and useful role within a grant. Arbiter validates ballot, time, lease and artifact digest. Start with planning/documentation on approved fixtures; no untrusted shell runner. Done when two separate operators complete and independently check a shift, including expiry and recovery.
4. **Real pilot.** One consenting maintainer, two comparable issues, same independent checker for team and solo. Record maintainer minutes, total effort, declined submissions and later use. Stop if review costs outweigh value.
5. **Deployment decision.** Only after pilot: hosted frontend/API, production DB with migration/backup/restore, rate limits, incident response, accessibility, abuse review and consent. Require independent production-readiness review.
