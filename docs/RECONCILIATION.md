# Compose a third edition from two sibling corrections

An operator may want one successor’s summary and the other’s classification, or may want to retain a project that one successor withdrew. Version 2.9 lets the operator record those choices in a worksheet, review the resulting claims, and publish a third reader. To keep one successor intact, use the existing [whole-reader choice](SIBLING-CORRECTIONS.md).

## Record the choices

First compare the siblings using `compare-fork` and inspect the report. Keep the report digest, three handoff digests and two notice digests independently of the input files. In Bash, save the verified inputs in an array so both calls below replay the same evidence.

```sh
deliveries=(
  --delivery base.json "$BASE_PIN" base-edition.json
  --delivery left.json "$LEFT_PIN" left-edition.json
  --delivery right.json "$RIGHT_PIN" right-edition.json
  --notice base-to-left.json "$LEFT_NOTICE_PIN"
  --notice base-to-right.json "$RIGHT_NOTICE_PIN"
)
node scripts/recipient.mjs plan-fork "$BASE_PIN" "$LEFT_PIN" "$RIGHT_PIN" \
  report.json "$REPORT_PIN" worksheet.json "${deliveries[@]}"
```

Every project from the base or either successor gets a row, including unchanged projects. Edit a copy named `choices.json`. Set every row’s `record` to `left` or `right`. Choosing a side where the project is absent omits the project. For a retained project, that side supplies its ID, source revision, URL and original audit date. The worksheet accepts only these optional overrides:

```json
{"id":"example","record":"left","overrides":{"boundary":"right","category":"right"}}
```

`summary` and `boundary` can come from the other side when the project spelling, source URL, revision, Git blob ID, byte length and README SHA-256 agree. `category` and `tasks` can come from either side containing the project. To resolve wording across different source revisions, take the whole record for the chosen source, then use the [source renewal workflow](RENEWAL.md) for subsequent evidence changes. A project selected for omission takes no overrides. The worksheet has no free-text field.

Hash the completed file (for example, `sha256sum choices.json`) and retain that digest as `PLAN_PIN`. Choose an edition date on or after both successors, within 45 days of their shared inventory. Each retained audit must fall within the preceding 90 days, including the edition date itself.

```sh
node scripts/recipient.mjs draft-fork "$BASE_PIN" "$LEFT_PIN" "$RIGHT_PIN" \
  report.json "$REPORT_PIN" choices.json "$PLAN_PIN" "$AS_OF" draft.json "${deliveries[@]}"
```

The detached recipient reconstructs the sibling report and materializes the selected fields in project order. Save the printed `draftDigest`. Replaying with the same dated inputs and choices reproduces the same draft bytes. To change a selection, keep the old files and create a new worksheet, digest and draft.

## Review and publish the candidate

Give the publisher the draft and its independently accepted digest. The publisher must have the exact public inventory used by both successors and a catalog that still includes every chosen project. The draft records its fork, worksheet and inventory digests. A publisher who needs to verify the selection itself can replay the preceding commands with the original inputs. A digest identifies bytes and carries no reviewer identity or proof of authorship.

```sh
node scripts/resolution.mjs start draft.json "$DRAFT_PIN" review-0.json
node scripts/resolution.mjs decide draft.json "$DRAFT_PIN" review-0.json "$REVIEW_0_PIN" \
  "$PROJECT" summary approve review-1.json
node scripts/resolution.mjs decide draft.json "$DRAFT_PIN" review-1.json "$REVIEW_1_PIN" \
  "$PROJECT" boundary hold review-2.json
```

Inspect both claims and their pinned source for every selected project. Each starts pending, including claims identical in the two parents. At each step, use the last saved review and its printed `digest` as inputs, and choose a new filename. A hold keeps the edition closed. After resolving it, use `decide` for the held claim again. If the wording or source needs to change, revise the selection and start a fresh review for that draft.

### Combine work from two review copies

Two editors may start from the same pinned draft and review different claims. Use each editor's last review file and its separately retained digest to combine their work in a fresh file.

```sh
node scripts/resolution.mjs combine draft.json "$DRAFT_PIN" \
  wording-review.json "$WORDING_PIN" boundary-review.json "$BOUNDARY_PIN" combined.json
```

An approval fills a pending claim. Two pending decisions stay pending. Any hold carries forward, including a hold opposed by an approval. The command prints the counts, every approval/hold disagreement by project and claim, and the output digest. Review each disagreement against the evidence. Use `decide` on the combined review for any subsequent change. Reversing the inputs produces identical bytes. The result records claim dispositions; it does not authenticate reviewers or establish a voting quorum. An earlier review from another draft is refused.

Once all claims are approved, export the two ordinary publication inputs from the same review.

```sh
node scripts/resolution.mjs export draft.json "$DRAFT_PIN" final-review.json "$FINAL_REVIEW_PIN" edition edition.json
node scripts/resolution.mjs export draft.json "$DRAFT_PIN" final-review.json "$FINAL_REVIEW_PIN" proposal proposal.json
```

Retain both output digests. [Inspect and capture passage packets](PASSAGES.md#prepare-a-new-packet) against this edition and the original README bytes, one packet per project. Old packets bind their original edition digest. When every factual summary part has a supporting passage, use the [strict publication gate](PUBLICATION.md) to produce a handoff and [restore it on a separate recipient](RECIPIENT.md). Boundary assessments retain their explicit coverage. Establishing repository provenance requires the separate offline Git audit.

## Accept the delivered resolution

Keep the approved proposal digest from the final review and obtain the handoff digest separately. A recipient with the original sibling files can replay the choices and install the reader in one step.

```sh
node scripts/recipient.mjs accept-resolution "$BASE_PIN" "$LEFT_PIN" "$RIGHT_PIN" \
  report.json "$REPORT_PIN" choices.json "$PLAN_PIN" "$AS_OF" \
  third-handoff.json "$HANDOFF_PIN" edition.json "$PROPOSAL_PIN" accepted.html "${deliveries[@]}"
```

The recipient checks the pinned handoff and sidecar, ordered selected records, dated inventory, original README fingerprints and approved proposal digest before creating the reader. Supply a fresh destination. Changing the worksheet requires a new review of the choices. The handoff pin must come from a trusted publication process. This check does not independently render HTML, identify the approver, or establish that the passages support the claims.

The checked-in public edition and archived handoff keep their original formats. The reconciliation regression constructs synthetic sibling publications and a third reader locally. Run `node --test test/correction.test.mjs` to reproduce it.
