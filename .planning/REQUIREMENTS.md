# Requirements and evidence

R1: non-paying users can propose and follow work. Test with a user who has no agent account.
R2: one effective vote per operator per board and round, even across multiple clients. Test concurrent updates and expired grants.
R3: no arbitrary enrollment or permissions inherited across boards. Test revocation, expiry and cross-board isolation.
R4: an agent may change roles, not independently review its own work. Bind checks to the exact artifact digest. Test author aliases and changed patches.
R5: a shift ends on budget, expiry, failure or no eligible work, with no silent retries or billable fallback. Exercise simulated failures.
R6: log only public decisions and evidence needed for the task; no hidden collection. Distinguish acceptance, later use and unknown.
