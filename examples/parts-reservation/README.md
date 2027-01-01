# When your second order disappears
## Synthetic parts-reservation use case for HTTP Write Guard

This is an **optional standalone example**, not a new release or an inventory system. Use it with the existing f8a038e4a5fa646651bb182dafad1af096481e51 repository revision. The original pinned knowledge image is not changed.

A fictional dismantler has three door modules: two passed inspection, one quarantined. Two unrelated legitimate orders each request one passed unit. The first write's response is dropped. Blindly retrying a non-idempotent legacy reservation endpoint allocates both eligible units to the same order. The next valid order is denied even though there should have been one unit for it.

| Actual local HTTP result | Blind repeat | Guard handoff | Delayed commit + guard |
| --- | ---: | ---: | ---: |
| Order A allocations | 2 | 1 | 1 |
| Order B allocations | 0 | 1 | 1 |
| Order B API result | 409 | 201 | 201 |
| Physical stock at end | 3 | 3 | 3 |
| Quarantined stock | 1 | 1 | 1 |
| Reserved total at end | 2 | 2 | 2 |
| Reservation POSTs | 3 | 2 | 2 |

**The stock counts agree even when fulfillment is wrong.** The differentiation is not a generic retry library or an inventory reconciliation engine: the guard binds a handoff to one operation's evidence, still permits the host's independent normal order workflow, and distinguishes unknown pending outcome from verified matching fixture readback. In delayed commit, GET 404 yields HOLD; after pending work is committed, GET 200 yields DONE. No extra retry was sent by the fixture.

## Reproduce

Extract this example separately. In the existing guard checkout, install the exact locked dependencies as its README specifies. No paid services are necessary.

    node /path/to/parts-reservation.mjs /path/to/v6-reviewed-checkout

The process prints JSON, including initial and final counters, per-order allocations, statuses, real saved Knolo rule receipt IDs, and evidence decisions. Any unexpected outcome throws and fails the process. The checked-in actual-run.json is output from Node 24.24.0. The engine itself is unchanged. The script is only tested locally on this runtime.

## Limits

Actual loopback HTTP; fictional in-memory service, trusted demo observer, explicit normal synthetic order workflow. The service intentionally lacks deduplication for the illustrative baseline. This does not compare against idempotent production inventory systems, guarantee that externally supplied evidence is true, authenticate a remote operation, authorize a mutation, or guarantee durable distributed transactions. A reservation is not removal, shipment, invoice or payment. No actual customer, vehicle, product ID, price, credential or transaction is included. No real commercial workflow or inventory has been accessed.
