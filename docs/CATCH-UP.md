# Catch up a saved reader through several corrections

A returning recipient may have the original reader and several accepted correction notices. A comparison of the first and last editions can hide what happened between them. For example, a project withdrawn in the middle and restored in the last edition appears at both ends. A correction route keeps both events and lets you recover the final reader without saving intermediate HTML.

## Trace the accepted notices

Use a trusted copy of [recipient.mjs](../scripts/recipient.mjs) version 2.7 or later. Choose the independently retained bundle digests of your starting delivery and intended target. Gather each delivery with its edition JSON and bundle pin, and each [accepted correction notice](CORRECTIONS.md) with its pin. Supply only local files you chose.

In this three-delivery example, the recipient has saved reader A and intends to recover C. The two notices and the deliveries can be supplied in any order.

```sh
node recipient.mjs trace-corrections "$A_PIN" "$C_PIN" route.json \
  --notice bc.json "$BC_PIN" \
  --delivery c.json "$C_PIN" c-edition.json \
  --delivery a.json "$A_PIN" a-edition.json \
  --notice ab.json "$AB_PIN" \
  --delivery b.json "$B_PIN" b-edition.json
```

The command verifies the handoffs and matching editions, regenerates each notice byte for byte, and requires exactly one continuous path through every supplied item. The route shows each step's before and after identities, notice digest, project changes and affected claim kinds. Open the original notice for the exact wording. To investigate a project marked `packet-only`, use the [packet comparison](PACKET-CHANGES.md).

Check the order and the project history, then retain the SHA-256 of the route you accept. A separately chosen shortcut from A to C represents a different review history. Trusted pins identify the supplied artifacts and their chosen direction. Publication dates, file order and the available collection cannot establish that you have received every notice ever issued.

## Restore the target reader

Supply the same delivery and notice groups with the accepted route, its retained digest, the reader you have and a fresh output name.

```sh
node recipient.mjs catch-up "$A_PIN" "$C_PIN" route.json "$ROUTE_PIN" \
  saved-a.html recovered-c.html \
  --delivery a.json "$A_PIN" a-edition.json \
  --delivery b.json "$B_PIN" b-edition.json \
  --delivery c.json "$C_PIN" c-edition.json \
  --notice ab.json "$AB_PIN" --notice bc.json "$BC_PIN"

node recipient.mjs verify c.json "$C_PIN" recovered-c.html
```

Catch-up recomputes the entire itinerary and checks the saved reader against A. It writes C to the new destination only after those checks succeed. Existing files are preserved. A missing link requires the original notice and corresponding delivery. If exactly two notices propose different successors to the same base, [compare the two proposals before choosing](SIBLING-CORRECTIONS.md). A join, cycle, duplicate or unrelated item requires an explicit choice of the intended chain. Verify the intended pins before resubmitting a smaller collection. If the saved reader differs, [restore it from the accepted starting delivery](RECIPIENT.md#receive-the-reader) to a fresh name.

A route supports 1–16 notices and 2–17 deliveries. The handoffs, editions and notices together can total up to 32 MiB. A saved route and the starting HTML are each limited to 1 MiB. Every file must also fit its original format limit. The [historical source audit](RECIPIENT.md#check-the-historical-source) is available separately for any delivery on the route.

## Reproduce the examples

The repository ships one detached handoff. For a one-step check with real archived inputs, use the [earlier and renewed handoffs and notice](PACKET-CHANGES.md#archived-examples). Restore the earlier reader from its handoff. Trace the one notice between the two retained bundle pins, then run catch-up. The route SHA-256 is `e4072101b85ae5b5b2ebd5defd8a6e83a0c3e1227ee5382f51dd78ed4e022f38`. The resulting reader is the shipped 12,637-byte publication with SHA-256 `9050917d481a028c05a0615e8d6bdd197d5668449d149648434c47bf2c659a6c`.

The chain regression builds three synthetic editions through the strict publisher to demonstrate temporary withdrawal and restoration. Run `node --test test/correction.test.mjs` from a source checkout to reproduce it.
