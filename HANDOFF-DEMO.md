# A lost-response ticket crosses two agent hosts

## Why reuse this pack

Imagine Agent A creates a repair ticket. The service commits, the connection
closes without a response, and Agent B inherits the incomplete task. A general
retry library can schedule a repeat, but does not by itself establish that this
particular observation belongs to this particular request, that the new actor
is the intended receiver, or that the cited rule is the exact rule it retrieved.
A provider-specific idempotency SDK can solve duplicate operations under its
documented API contract; do not replace such guarantees with this example.

This example instead demonstrates a portable **knowledge + operation handoff**:
the agents retrieve rules from the same pinned knowledge image via the actual
official MCP TypeScript client, while a local trusted fixture observer seals a
record tied to the operation fingerprint and a one-time recipient-bound handoff.
The host evaluates the operation only against authentic, fresh, matching
fixture evidence and exact retrieved rule receipts. The result never authorizes
a mutation. It is a concrete template for an agent host that wants to transfer
an unresolved action without blindly repeating it.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run handoff
```

## What the one-command experiment actually does

1. Spawn two independent MCP stdio clients using the official
   `@modelcontextprotocol/client@2.6.0`. Each mounts the same V5 image;
   sender-agent searches and fetches the ambiguity rule, receiver-agent searches
   and fetches the handoff rule, compares the returned pinned state root, and
   exports, verifies and cites redacted portable receipts. No model or API key.
2. Run a synthetic repair-ticket HTTP server on 127.0.0.1. It accepts a POST,
   records the request, and loses the response. The intentionally unsafe baseline
   repeats the POST, physically creating two records.
3. Repeat on an independent fresh fixture. The first write succeeds but loses
   its response. A trusted fixture observer reads the exact operation ID and
   request body digest from the service. It seals that observation; the original
   handoff is sealed for the second actor. No second mutation is authorized.
4. Check wrong recipient, original-operation mismatch, wrong candidate, swapped tenant/principal/semantic scope,
   forged observation, observation from a distinct authority, expiration,
   a repeated handoff, and two same-process competing consumers. Reject a
   correctly verified receipt for the wrong rule. Hold on evidence failure.
5. The accepted receiver uses the actual fresh receipts to produce DONE based
   on the trusted fixture's matching recorded outcome. It leaves only one ticket.

| Measured synthetic result | Naive resend | Handoff workflow |
|---|---:|---:|
| Applied mutations | 2 | 1 |
| Second actor granted mutation permission | not modeled | no |
| Matching pinned rule evidence | none | 2 verified receipts |
| Valid but wrong-topic proof accepted | not modeled | no |
| Competing local consumers of one handoff | not modeled | one accepted |

This is **not** a benchmark against Stripe or p-retry. The baseline is an
intentional unconditional repeat without protection, not either library's
documented semantics. The novelty is this use case's combination of verified
knowledge and authenticated operation-specific handoff, not invention of HMAC,
idempotency, conditional requests, or concurrency primitives.

## Inspect and replay

Actual public-only outputs: `proof/sdk-handoff/comparison.json`, the two
portable receipt bundles, verify results and cite results. Verify any bundle
against the same saved image, for example:

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/sdk-handoff/handoff.receipt.json --pack proof/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/sdk-handoff/handoff.receipt.json --pack proof/skills.v5
```

`npm run handoff` replays the whole scenario; receipt IDs, local ports,
timestamps, and ephemeral cryptographic material differ each run. Fresh
evidence is written separately under ignored `proof/local-sdk-handoff/`, never
overwriting the submission evidence. The HMAC
key and sealed records are not stored or shared. The script's assertions
enforce the expected results. Other source procedures are covered by
`npm run demo`; the current private revision has 82 regression cases covered by `npm test`.
The official client reference is
https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/get-started/first-client.md.

## Trust and production boundary

The two SDK sessions are real, but the actors and repair service are simulated.
MCP client names are not authenticated identities. The receiver label is checked
under a trusted local fixture authority, not a real authorization system.
The HMAC key is freshly generated in private process memory; this authority
must be held by the trusted host and observer. HMAC proves envelope integrity
relative to that key, not that the remote service is truthful. The local observer
itself decides whether the fixture response confirms the exact operation. The
consume set is synchronous in one process only; it is not durable, distributed,
or fault-tolerant. Inputs are detached and validated before the fixture
verifies and consumes the same signed envelope snapshot. A consumed nonce
remains consumed even if later knowledge verification fails. A trusted host
must reconcile again rather than retry a mutation blindly. A malicious host, lost local state, compromised key, malicious
server, or distributed duplicate is outside the demonstrated protection.
A production integration requires real identity mapping, trusted source
attestation, durable transactional consume semantics, documented provider
contracts and separate execution authorization. Receipt verification establishes
the integrity of retrieved public guidance, not the truth of the operation.
