---
name: conditional-write
description: Avoid overwrites and stale retries with strong validators.
---
# Lost-update guard: strong validator and conditional writes

When the API supports conditional changes, record the original resource ID and
strong ETag from a successful read. A conditional PUT or DELETE can carry
If-Match with the exact tag, so a changed resource will not be unintentionally
overwritten. A weak ETag (W/ prefix) is not enough for a strong comparison.
If-Match: * is an existence condition, not a version guard. Never strip a weak
prefix or synthesize a tag. For a creation at a known URI, a supported
If-None-Match: * can guard absence; it does not create an idempotency guarantee
for an arbitrary POST endpoint.

A 412 means the precondition failed, not that another unconditional write
should follow. Re-read and compare the current content with the intended change.
A 428 is a request for a precondition: obtain the validator before resubmitting.
The agent policy is conservative: do not retry a pending mutation until a
documented protection is demonstrated. If the API does not document conditional
writes, escalate instead of assuming headers are enforced.

Sources: RFC 9110 §§8.8.3.2, 13.1.1, 13.1.2, 15.5.13,
https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.1;
RFC 6585 §3, https://www.rfc-editor.org/rfc/rfc6585.html#section-3.
