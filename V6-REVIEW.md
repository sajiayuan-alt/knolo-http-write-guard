# V6 validation candidate — same pinned knowledge image

V6 is a candidate adapter/validation upgrade, not a new version of the
knowledge image. The previously submitted code baseline is commit
e47fc939667b35f445833f2b49802e3f21609f75; the recovered V5 Review Edition archive
matched the checked-out public files byte for byte. The image byte SHA-256 and
stateRoot remain unchanged (see proof/pin.json).

## What actually improved

- V5 direct `decide()` allowed a user-defined candidate property getter to run
  and yield RETRY; a revoked Proxy threw instead of returning a decision.
  V6 snapshots bounded plain-data records before access, refuses getters,
  proxies (including revoked), exotic prototypes, hidden/symbol fields and
  cyclic or excessively deep records. Actual negative tests assert zero getter
  or trap invocations. This is a local data-boundary hardening, not a sandbox;
  same-process malicious JavaScript with access to the module remains outside
  the trust model. Independent review found a nested Proxy(Buffer)/Proxy(Uint8Array) or a constructor getter could still reach crypto in the first candidate. The sealed revision restricts public describe body/key and digest helper to primitive UTF-8 strings (null key allowed), rejecting those object values without inspecting them; existing project calls all use strings. Binary hosts can use externally precomputed byte digests in the explicit descriptor. Recipients should supply plain immutable data and authenticate
  operation context independently.
- Run `npm run oracle`: a separate declarative model imports none of the
  production decision helpers. It enumerates combinations of HTTP method,
  response, outcome, protection, budget/deadline, delay, authority. Actual
  test output: 62,720 finite synthetic states, zero differences, all six
  decision categories represented. These are deliberately discrete
  equivalence classes, not exhaustive network behaviors. Five real targeted
  code mutants in disposable source copies are detected, including a retry
  allowed exactly at deadline. The first oracle draft missed that boundary:
  the mutation test made the missing state visible, and we corrected the
  model with an exact equality class rather than inflating the count.
- Run `npm run recovery`: actual distinct Node child processes and loopback
  HTTP, separate from two-live-MCP-client handoff. First synthetic sender
  process loses response and exits. Blind repeat yields two writes; verified
  recovery process reads the original record and yields DONE, with one write.
  A changed payload with the same logical ID HOLDs. A controlled delayed
  commit then gives a 404/HOLD before release and 200/DONE after release,
  across distinct reader processes; only the original request commits.
  The 404 is not affirmative absence. This extends V5's single-process
  authority experiment; it does not claim distributed exactly-once semantics
  or durable server-crash recovery. The fixture knows the round-trip operation;
  no live service or credential is used. The HMAC observer is local, not
  third-party authentication.
- Proposed GitHub Actions matrix for Node 20/22/24. Local evidence must
  distinguish the precise runtimes actually tested from any CI not yet run.

## Reviewer commands

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run oracle
npm run recovery
npm run demo
npm run handoff
```

Existing skill image, pin, receipt fixtures, guard policy and source-rule corpus
are byte-identical. The earlier V6 branch exists publicly; this later private
review revision is not yet published and no competition update was sent.
The 77-test earlier revision passed the Node 20/22/24 CI matrix. The later
private revision ran 82/82 tests on Node 24.24.0 / npm 11.21.3, including the
additional local handoff regression cases. See FULL-REVIEW.md for scope. See proof/v6-oracle.txt (the oracle and mutant lines extracted from the final full regression) and proof/v6-process-recovery.json for local
reproduction results. The snapshot supports JSON-like records; arrays,
accessors and custom runtime objects are not supported by the adapter.
