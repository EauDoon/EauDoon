# Review and apply a reader correction

Keep the currently accepted reader, the handoff that produced it, and its edition JSON. To evaluate a proposed replacement, obtain its handoff and edition JSON as well. Each handoff requires a SHA-256 retained independently of the received files. Each edition's SHA-256 is already embedded in its handoff.

## Prepare the change notice

Use a trusted copy of [recipient.mjs](../scripts/recipient.mjs) from version 2.5 or later. Both handoffs can be ordinary [2.4 deliveries](RECIPIENT.md). The comparison runs offline and takes the accepted delivery first.

```sh
node recipient.mjs correction \
  accepted.json "$OLD_PIN" accepted-edition.json \
  proposed.json "$NEW_PIN" proposed-edition.json \
  change.json
```

Open the new JSON file as text. It contains the identities of both deliveries in the specified order. Look up a project ID under `projects` to see any additions, withdrawals, wording changes to the catalog summary or maintainer boundary, metadata changes, source changes, and added or withdrawn citation ranges. A packet can change while the visible wording, source and range set stay the same. A packet fingerprint also changes when the packet is bound to another edition or its JSON is formatted differently. [Compare both original packets and the shared README](PACKET-CHANGES.md) to determine whether any assessment or citation relationship changed. The handoffs carry packet fingerprints only.

The person choosing the correction should retain the SHA-256 of the exact notice they reviewed. Give the recipient that pin through a trusted channel. The notice records the chosen direction. Edition dates and file order alone cannot establish which delivery the publisher intended to supersede.

## Apply an accepted correction

Start in a directory containing the currently accepted `reader.html`. Supply the exact notice pin and choose a new filename for the replacement.

```sh
node recipient.mjs apply-correction change.json "$NOTICE_PIN" \
  accepted.json "$OLD_PIN" accepted-edition.json reader.html \
  proposed.json "$NEW_PIN" proposed-edition.json corrected.html
node recipient.mjs verify proposed.json "$NEW_PIN" corrected.html
```

The first command reconstructs the notice from the pinned inputs and compares it byte for byte. It verifies the saved reader against the predecessor before writing the successor. Keep the previous reader and notice with the replacement so that another recipient can repeat the comparison.

A wrong sidecar, edited notice, reversed handoff pair or changed starting reader stops the operation. Recover the originally reviewed inputs, or [restore the predecessor](RECIPIENT.md#receive-the-reader) to a fresh filename, then try again. An existing destination requires a different filename. To verify the historical source Git objects for the replacement, use [the source audit](RECIPIENT.md#check-the-historical-source).

The shipped November 30 publication has a single real detached handoff. The correction tests create synthetic editions and process them through strict publication to exercise changed deliveries. Run `node --test test/correction.test.mjs` from a source checkout to reproduce that workflow. No personal statement in the November 30 publication was revised to create the example.

If you have several accepted notices, [trace the complete correction route and recover the target reader](CATCH-UP.md).
