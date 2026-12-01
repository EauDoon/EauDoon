# Choose between two corrections to the same reader

Two notices can both refer to your saved publication and propose different successors. Use this workflow to compare the two proposals against their common predecessor before choosing which complete reader to keep. To follow consecutive notices, use [correction catch-up](CATCH-UP.md).

## Compare both proposals

Use a trusted copy of [recipient.mjs](../scripts/recipient.mjs) from version 2.8 or later. Obtain the base and both successor handoffs with their matching edition JSON files. Retain all three handoff pins and both [correction notice](CORRECTIONS.md) pins independently of the received files. Assign the two successors to left and right for your review.

```sh
node recipient.mjs compare-fork "$BASE_PIN" "$LEFT_PIN" "$RIGHT_PIN" review.json \
  --delivery base.json "$BASE_PIN" base-edition.json \
  --delivery left.json "$LEFT_PIN" left-edition.json \
  --delivery right.json "$RIGHT_PIN" right-edition.json \
  --notice base-to-left.json "$LEFT_NOTICE_PIN" \
  --notice base-to-right.json "$RIGHT_NOTICE_PIN"
```

The command regenerates each notice from its original handoffs and editions and verifies that both notices start at the specified base. The delivery and notice groups can be passed in any order. You choose the column order through the three leading pins.

Look up a project in the report. Each changed field shows its original value and its value in each successor. A `left-only` or `right-only` field changed on that side. For `agreed`, both successors made the same change. A `conflict` means the successors changed the same field to different values.

For example, both successors can revise a summary differently while agreeing on a new boundary. Two edits to different fields remain distinguishable. The report flags `withdrawal-vs-edit` when one successor removes a project and the other changes its observable content or evidence. It flags `divergent-addition` when both successors introduce the same project with different observable values. Packet fingerprints appear separately. A different fingerprint alone cannot establish that an assessment changed. To investigate, inspect the original packets; [packet review](PACKET-CHANGES.md) is available when the corresponding correction row is packet-only.

## Restore the chosen reader

After reviewing the values, retain the SHA-256 of the accepted report and select the exact bundle digest of one displayed successor. Supply your current base reader and a fresh output filename.

```sh
node recipient.mjs choose-fork "$BASE_PIN" "$LEFT_PIN" "$RIGHT_PIN" "$CHOSEN_PIN" \
  review.json "$REPORT_PIN" accepted-base.html chosen.html \
  --delivery base.json "$BASE_PIN" base-edition.json \
  --delivery left.json "$LEFT_PIN" left-edition.json \
  --delivery right.json "$RIGHT_PIN" right-edition.json \
  --notice base-to-left.json "$LEFT_NOTICE_PIN" \
  --notice base-to-right.json "$RIGHT_NOTICE_PIN"
```

The recipient independently reconstructs the report, checks the saved base reader byte for byte, and restores the exact reader from the selected handoff. To keep fields from both successors, [compose and review a third edition](RECONCILIATION.md). The labels left and right carry no priority, recency or authorship judgment.

If a notice came from another base, recover the notice that links the displayed predecessor to the intended successor. For a changed report, compare again from the independently pinned inputs and review the fresh result before choosing. A saved reader mismatch can be resolved by [restoring the base from its handoff](RECIPIENT.md#receive-the-reader). An existing output requires a different filename. Git provenance and the interpretation of supporting passages can be checked separately.

The repository ships one real detached handoff. The sibling-correction regression generates its own synthetic strict publications and checks both outcomes against the original one-step correction command. From a source checkout, run `node --test test/correction.test.mjs`.
