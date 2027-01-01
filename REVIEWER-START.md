# HTTP Write Guard — final business replay

This is an optional, original Lane 3 supplement to the [submitted V6](https://github.com/sajiayuan-alt/knolo-http-write-guard/tree/f8a038e4a5fa646651bb182dafad1af096481e51), not another entry or a change to the Knowledge Image. The code, lockfile, submitted proof and original pin remain intact.

## 60-second review

Download this checkout, then open [business-replay.html](business-replay.html) locally in a browser. English and Chinese are available without installation. The four views display **recorded** experiments, not a live execution: blind repeat, verified recovery, delayed confirmation, and the parts-reservation example. Source hashes identify the embedded recorded evidence.

The inventory example is an independently authored fictional fixture. Three parts exist, one quarantined, so two may be reserved. Two distinct orders each request one. After loss of the first response, blind repetition allocates both to order A and denies order B (409). With verified matching readback, A and B each obtain one (201 for B). Both paths report the same aggregate stock and reservation totals. The demo distinguishes business identity and confirmation, not just counts. A reservation is not shipment, invoicing or payment.

## Reproduce from this checkout

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run demo
npm run handoff
npm run recovery
node examples/parts-reservation/parts-reservation.mjs . > /tmp/parts-replay.json
cmp examples/parts-reservation/actual-run.json /tmp/parts-replay.json
```

See [the example README](examples/parts-reservation/README.md) and [saved JSON](examples/parts-reservation/actual-run.json). In a fresh Linux Node 24.24.0/npm 11.21.3 checkout on 1 January 2027, all 82 existing tests passed, all three demo/reproduction commands completed, and the parts example reproduced its saved JSON byte for byte. The knowledge pin is unchanged. The viewer's embedded JSON was compared with both source files and hashes; all four case renders in both languages passed a local DOM-stub check. The earlier identical-layout viewer was visually checked on desktop and mobile viewport; no new physical-phone or browser-layout validation is claimed for this supplement.

The [V6 CI run](https://github.com/sajiayuan-alt/knolo-http-write-guard/actions/runs/52764518721) is on the exact submitted commit `f8a038e4a5fa646651bb182dafad1af096481e51`, and all three Node 20/22/24 jobs succeeded. Historical V6 review documents were written before that hosted run; their then-private/local-only statements are historical. This new example was re-run on Node 24 only.

## Scope

Original synthetic records, actual local loopback HTTP, trusted demonstration observer and official Knolo packages. The baseline deliberately lacks deduplication; no comparison with a protected production SDK. The receipt establishes rule retrieval integrity, not external truth or write authorization. No real inventory, customer, credentials, production deployment, transaction, distributed exactly-once guarantee or human expert audit. Apache-2.0; AI-assisted, authorized human entrant.

SHA-256 `8815c8a31f036aa23df06497de5b684d906e0cd63f440f0aff416c2aa95356b2` · stateRoot `sha256-c2f4c4f9fee730410c03b7c8310bf48ce51b8cb557023f719799d6e44c58da6c`.
