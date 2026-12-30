---
name: ambiguous-write
description: Diagnose an interrupted HTTP write before the agent acts again.
---
# Duplicate-write guard: timeout is not rejection

When an HTTP mutation loses its response, mark the operation **UNKNOWN**, not failed.
A server might have applied the change before the connection was lost. Do not send
another POST or PATCH on the assumption that it failed. Retrieve the operation or
resource using the service's documented status/read endpoint. Look for a matching
operation ID, target, intended content and confirmed state, not merely a similar
timestamp. Ambiguous or conflicting findings require review.

For methods that have repeatable intended effects under HTTP (e.g. PUT and DELETE),
a second call may be possible, but an intervening writer can make an unconditional
retry unsafe in a real application. Prefer a fresh read and a conditional update.
Only repeat an identical operation under a documented service-specific
deduplication contract if its scope, expiry, target, request digest and reuse of
the original key are all known. A random new key is not evidence of deduplication.
No contract or stale contract means reconcile, not retry. A read may also fail;
do not equate that failure to nonexistence.

Source: RFC 9110 §9.2.2, https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2.
The checks above add a deliberately stricter local agent policy, not a claim that
HTTP itself requires an operation ID or supports an idempotency key on every API.
