# HTTP Write Guard — two-agent ticket handoff

**Your first agent already created the ticket. Its response was lost. What should the second agent do?**

This is a reusable Knolo Lane 3 example for transferring an uncertain HTTP
write between agents without turning uncertainty into a duplicate action.
It pairs **verified knowledge** from a pinned Knowledge Image with
operation-specific evidence from a trusted local demonstration observer.
It does not authorize or execute a retry.

## See the difference in one command

Requirements: Linux, Node 24. Tested on Node 24.24.0/npm 11.21.3. Install
dependencies once; the demonstration itself is offline.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run handoff
```

| Actual synthetic loopback experiment | Blind repeat | Verified handoff |
|---|---:|---:|
| Tickets created after a real lost HTTP response | 2 | 1 |
| Correct rule receipts from independent live MCP SDK sessions | none | 2 |
| Receiver authorized to send another mutation | not modeled | no |
| Two competing consumers of the same local handoff | not modeled | one accepted |
| Wrong-topic valid receipt and foreign/forged observation rejected | not modeled | yes |

One client retrieves the duplicate-write rule; the other retrieves the handoff
rule from the same pinned image. The service has already recorded the request.
The local observer verifies the operation ID and submitted body digest; a
recipient-bound, HMAC-sealed handoff is consumed once in the trusted fixture.
The receiving host replays the rule receipts, refuses mismatched evidence, and
resolves the actual synthetic ticket without creating a second one.

The evidence and receipts are saved under
[`proof/sdk-handoff/`](proof/sdk-handoff/), including
[`comparison.json`](proof/sdk-handoff/comparison.json). The command retraces the
scenario and records fresh results separately under `proof/local-sdk-handoff/`,
leaving the submitted evidence intact.

**Scope:** This is an intentionally unsafe blind-repeat baseline, not a benchmark
against a protected SDK such as Stripe. The service, agents and authority are
simulated; actual MCP sessions and loopback HTTP are real. HMAC and single-use
consumption operate in one trusted process only. No production security,
distributed exactly-once behavior, authenticated MCP identity or real business
transaction is claimed. A portable receipt establishes rule retrieval integrity,
not the truth of an external operation.

[See full experiment, negative cases and precise trust model](HANDOFF-DEMO.md).

## V6: prove the boundary, not merely the happy path

- **Actual process loss:** `npm run recovery` compares separate sender and
  receiver processes against a synthetic loopback service. Blind repeat
  commits **2** tickets; a verified matching readback commits **1**. A 404
  before a delayed commit returns HOLD, not permission to repeat; a later
  matching 200 returns DONE. A same-ID different body also HOLDs.
- **Independent decision model:** `npm run oracle` checks 62,720 finite
  synthetic states and five real disposable source mutants. It verifies
  equality at deadline and key expiry, weak ETag and authority boundaries.
- **Data boundary:** the `guard` / `decide` record boundary refuses accessors
  and proxies without invoking getters or traps; `describe` and the public
  `digest` text helper reject object body/key values before crypto. A verified
  rule still does not authenticate
  business evidence or authorize execution. The local fixture authority uses
  one validated, detached data snapshot for both HMAC verification and
  consumption; no external envelope fields are re-read after authentication.

[See V6 evidence, limits and reproduction details](V6-REVIEW.md).
Existing image and pin are unchanged. The earlier V6 commit passed its
Node 20/22/24 GitHub Actions matrix; this later private revision has been
run locally on Node 24 only. See [FULL-REVIEW.md](FULL-REVIEW.md) for the
review boundaries.

## More ways to use and verify the pack

- `npm test` — 82 tests, including a 96-case cross-product and independent finite model, wire-level
  lost-response/conditional races, evidence-binding failures, and receipt
  substitution and tamper checks.
- `npm run demo` — rebuild twice, reproduce the same pinned V5 bytes, verify
  all four rule procedures through actual MCP, export and replay redacted
  receipts, and reject altered image/pin. Uses public-only skills, checks the
  rebuilt pin against the originally submitted pin, and records fresh output
  under ignored `proof/local-replay/` without overwriting submitted evidence.
- `npm run guard -- fixtures/lost-response.json` — a read-only decision with
  topic-bound rule citations. It uses the supplied snapshot and does not
  authorize execution. A real host must refresh authority and deadlines.

Verify a saved SDK session receipt directly:

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/sdk-handoff/handoff.receipt.json --pack proof/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/sdk-handoff/handoff.receipt.json --pack proof/skills.v5
```

The commands use exact contest Box, CLI and MCP versions plus the official
MCP client from the pinned lockfile. Receipt IDs and timings can vary on
different runs. See [V5-REVIEW.md](V5-REVIEW.md) for independent review corrections and [V2-REVIEW.md](V2-REVIEW.md) for the independent policy
evaluator's scope.

## Explicit operation identity and scope

`describe()` accepts **primitive UTF-8 strings** as `body` and `key` (absent body defaults to an empty string; absent or null key means no key). The public `digest()` text helper also requires a primitive string. Binary objects and object coercion are deliberately rejected before crypto. Hosts using arbitrary binary requests must supply externally computed SHA-256 descriptors over the exact bytes and their trusted scope, rather than coerce bytes into text. The descriptor produced by `describe()` requires a `scopeDigest` of a
caller-normalized, non-secret scope label covering tenant/account, authorized
principal and every additional request-semantic header or custom field.
Include all behavior-changing URL components in target through a safe canonical
representation or non-secret alias; never expose credentials or secret URL
parameters in target, scope labels, or artifacts. Example:
`digest('tenant-A|principal-A|api-version-v1|currency-USD')` is synthetic.
A deployed integration must define unambiguous canonical encoding, avoid
low-entropy sensitive values, and supply a trusted context-bound digest.
Unknown descriptor, contract, observation or budget properties fail closed.
A changed scope digest invalidates equality; a valid-looking digest alone does
not authenticate that scope. Operation status represents the independent
observation when an outcome is marked confirmed: only a trusted matched 2xx
may yield DONE; a missing response alone cannot. The original lost response
remains unknown until an independent status read.

## Additional supported decision cases

| Synthetic incident | Evidence | Local policy |
|---|---|---|
| POST sent; connection drops | No contract, no confirmation | RECONCILE (do not repeat) |
| PUT lost response | Same request and target, supported strong matching ETag | RETRY (conditionally only) |
| 429 for deduplicated POST | Retry-After reaches the key expiration | HOLD (no safe window) |
| GET gets 429 with time remaining | Retry-After in future, bounded retry budget | WAIT |
| 412 after retry | Current resource version not established | REFRESH |

The evaluator is an educational policy over **normalized, trusted evidence**:
it does not determine the outcome from a live API, authenticate a source,
issue network calls, or guarantee an application's implementation. The companion adapter parses a conservative Retry-After subset.
A real agent still needs permission to act, documented request semantics and
authoritative reconciliation. Unknown evidence must not become success.
The policy's status, ETag support and deduplication flags are explicit inputs,
not inferred automatically. A `RETRY` for PUT/DELETE means repeat with the same
If-Match, never issue an unconditional mutation. The policy intentionally limits
strong tags to an ASCII subset. The timeout branch accepts only null status,
and the response branches only 429/503/412/428; other status handling is outside scope.

## Public pin

- SHA-256: `8815c8a31f036aa23df06497de5b684d906e0cd63f440f0aff416c2aa95356b2`
- stateRoot: `sha256-c2f4c4f9fee730410c03b7c8310bf48ce51b8cb557023f719799d6e44c58da6c`

Saved receipt verification reports contain `ok: true`, `decision: allow`,
`integrity: record-and-replay`, `redactedCaller: true`; the cite output uses
`knolo-verified-answer-v1`. These establish replay and artifact integrity only.
They are not evidence of a real API change, a true answer, product or security
certification, upstream CI, production readiness, or a prize award.

## Procedure sources and license

The four Markdown instructions are original summaries and conservative policy
choices; no source documents or customer data are redistributed.

- [RFC 9110: HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110.html), §§8.8.3.2, 9.2.2, 10.2.3, 13.1.1, 13.1.2, 15.5.13, 15.6.4.
- [RFC 6585: Additional HTTP Status Codes](https://www.rfc-editor.org/rfc/rfc6585.html), §§3–4.

Both standards are normative context, not an endorsement of this pack.
Original pack, scripts and synthetic fixtures are offered under Apache-2.0;
the copied repository license text is included. Source URLs are embedded
within each relevant procedure.

Built and tested with AI coding assistance. No human-only authorship or
independent expert review is claimed. All cases are fictional and contain no
private data. Submission and Apache-2.0 contribution authorization belong to the human entrant.


## Reviewer preview (optional, no dependencies)

Open [review.html](review.html) for a static, no-install summary of the actual saved V5 loopback comparison, all six verified receipt records and rejection controls. It does not run tests or make new verification claims; the commands above reproduce the evidence.

Additional local check: [missing required rule receipt, HOLD](proof/supplemental-partial-evidence.json). This includes the exact reproduction command using a temporary proof copy; it was recorded separately from the original V5 62-test run.
