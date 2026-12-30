# Evidence-bound review and loopback demo (v2)

This revision leaves the four public source skills and their existing pin
unchanged. The independent demonstration is now stronger. Run `npm test`
to execute original policy tests, evidence-binding tests and loopback HTTP
scenarios. The adapter in evidence.mjs compares immutable request descriptors,
matches observations and contracts to them, checks observation age, validates
strict Retry-After values, and rejects inconsistent outcomes. Separate tests
exercise actual HTTP on 127.0.0.1: server applies a mutation and drops response;
a naive replay duplicates the write, while reconciliation confirms the matching
body digest without resending; a later concurrent write makes the original
strong ETag stale and the actual server returns 412, with no overwrite.

The original low-level assess() API requires already normalized trusted input;
for demonstration use decide() with descriptors produced by describe().
Authority remains an external requirement: this adapter does not authenticate
observations, contracts or remote behavior. It does not issue network requests,
store durable state, enforce permissions, implement a provider SDK, protect
against forged trusted evidence, or guarantee exactly-once delivery. The HTTP
server fixture is synthetic, not production. Receipt integrity is not proof of
remote operation success. No production safety claims or full upstream CI.

Benchmark methods: stripe-node documents provider-aware safe retries and
idempotency keys (https://github.com/stripe/stripe-node#network-retries);
p-retry documents bounded retries and cancellation
(https://github.com/sindresorhus/p-retry#api); challenge #294's published RG-1
and Remittance Desk entries demonstrate distinguishing evidence from outcomes.
These are comparisons of methods, not a claim of superiority or award status.
All v2 code is original and Apache-2.0, developed with disclosed AI assistance.
