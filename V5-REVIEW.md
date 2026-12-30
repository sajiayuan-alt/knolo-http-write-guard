# V5: external-perspective fixes before contest submission

A separate AI reviewer that did not author the source extracted V4 into a fresh
temporary directory and reproduced its installation, 58 tests and two-client
handoff experiment. The reviewer also supplied a concrete semantic boundary
counterexample: an otherwise identical deduplication-protected operation with
extra `tenant` properties differing between original and candidate was accepted
by the V4 adapter because the six core fields matched. This was a real gap for
host integrators, even though V4 declared its inputs normalized and trusted.

V5 requires a caller-specified `scopeDigest` representing the already
normalized non-secret tenant/account, authenticated principal, relevant API
version and all other behavior-changing headers or request semantics. The
descriptor rejects missing scopes and extra fields. Observations, contracts and
budgets reject unknown fields rather than silently ignore them. Binding now
includes the digest, so a scope mismatch cannot yield RETRY. The local
one-time-handoff test also checks a swapped scope. This is field binding, not
identity authentication, and a malicious host can still fabricate inputs.
Never include raw credentials or secrets; a host must establish and reliably
canonicalize its scope.

The observation status is the independent observation's status when the
outcome is marked confirmed. A missing response cannot by itself return DONE,
even when paired with a claimed authoritative flag; the trusted matched
observation must have a successful 2xx status. V4 accepted null in that case.
The normal real loopback readback remains valid and is checked by the tests.

The scripts invoke actual JS package bin paths via the running Node executable
rather than shell-specific .bin scripts. This removes an obvious Windows
launch portability barrier; Windows and macOS have NOT been run. The stated
test environment remains Linux Node 24.24.0. The README now leads with the
real two-actor experiment instead of general HTTP rules. No underlying source
skill or existing image pin was changed; the scope policy is implementation
and host-adapter guidance, not an extra normative RFC claim.

Reviewer assistance, development and tests are AI-assisted; no separate human
technical review, production support, independent host deployment, or award
is claimed.

Following the corrections, the independent AI reviewer repeated 54 evidence
and policy cases in a fresh directory and separately constructed 13 additional
boundary cases; all behaved as expected. It found no further material issue
in the targeted changes. This is separate from the author's complete V5 replay:
fresh pinned dependency install, 62 tests, two official SDK client sessions,
scope swap rejection, four-rule byte-identical rebuild and verify/cite,
and read-only guard example all exited successfully on Linux.
