---
name: decision-record
description: Record enough evidence to distinguish a successful request from an unknown one.
---
# Handoff record: decision and evidence stay separate

For each operation, retain a nonsecret operation ID, method, target label,
request digest, response status, validator observations, retry budget and
deadline. Assess the outcome from the provider's documented read/status
contract. Never store a credential, real request body, user content or private
URL in a reusable public pack. A local receipt about the rule demonstrates what
knowledge was retrieved; it does not prove what the remote API did. Record
confirmed state separately, and treat missing or incompatible evidence as
unknown. Redacting receipt caller details does not remove the query itself.

Decision vocabulary used in the companion synthetic evaluator:
DONE = authoritative matching state confirms success.
RECONCILE = obtain authoritative state and compare; do not send a mutation.
REFRESH = obtain a fresh validator/representation; do not send a mutation yet.
WAIT = retry was independently permitted but the earliest time has not arrived.
RETRY = independently supported repeat of the same operation within its budget.
HOLD = evidence is incomplete, contradictory, malformed, or budget exhausted.

This is original workflow guidance for operators. For HTTP context, see RFC
9110 §9.2.2 at https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2.
