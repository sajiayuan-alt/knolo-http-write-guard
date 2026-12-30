---
name: throttle-retry
description: Separate retry timing from mutation safety on 429 and 503.
---
# Throttle guard: delay is not permission

A 429 or 503 can come with Retry-After, expressed as seconds or an HTTP-date.
Interpret it as the earliest permitted retry, not as proof that an earlier
mutation did not occur. A timed-out POST and an identical rejected GET have
different risk even if both receive the same Retry-After. An agent must first
establish that repetition is safe; for an uncertain mutation follow the
duplicate-write guard. Use the current time to calculate a nonnegative delay,
and reject a malformed or missing Retry-After as insufficient evidence for the
strict automated retry policy. For ordinary reads, an application may use its
own bounded backoff when there is no header; this pack deliberately omits it.

Never retry before Retry-After or beyond the operation's retry count and
deadline. If an otherwise safe retry exceeds that deadline, stop rather than
shortening the server delay. A once-passed timestamp is not a permission to
ignore retry limits or uncertainty. No infinite retry loops.

Sources: RFC 9110 §§10.2.3, 15.6.4,
https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.3;
RFC 6585 §4, https://www.rfc-editor.org/rfc/rfc6585.html#section-4.
