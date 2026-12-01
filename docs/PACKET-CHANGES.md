# Explain a packet-only correction

A reader correction can show `packet-only` when a project's wording, source and cited line ranges stay the same but its packet fingerprint changes. The publisher might have reformatted the JSON, associated the packet with a new edition, or changed which lines support or limit a claim. Use this review to distinguish those cases before accepting the correction.

## Collect the inputs

Start with the two handoffs, matching edition files and independently pinned [correction notice](CORRECTIONS.md). Select one project whose entry says `packet-only`. Obtain both of its original passage packets and the original bytes of its shared README. The handoffs supply the expected packet and source hashes. A fresh checkout can have different bytes from the cited revision, including different line endings.

From a directory containing a trusted copy of `recipient.mjs` version 2.6 or later, run:

```sh
node recipient.mjs review-packets change.json "$NOTICE_PIN" "$PROJECT" \
  accepted.json "$OLD_PIN" accepted-edition.json accepted-packet.json \
  proposed.json "$NEW_PIN" proposed-edition.json proposed-packet.json \
  README.original.md review.json
```

The command reconstructs the ordered notice, binds each packet to its handoff and edition, and verifies the README's byte length, Git blob ID and SHA-256. It recomputes cited line-range digests from the original bytes and checks the complete range set against each handoff. The report identifies claim parts by kind and zero-based position. Repeated wording within a claim can carry different judgments.

## Read the result

| Classification | What to review |
| --- | --- |
| `judgment-changed` | A part's recorded assessment or one of its citation relationships changed. Compare the before and after assessment and the added or withdrawn references. |
| `citation-order-only` | A part retains its assessment and references, but their order changed. |
| `edition-rebound` | The packet is bound to a different edition. Its recorded assessments, references and their order agree. |
| `encoding-only` | The same edition and recorded evidence have different serialized packet bytes. |

An edition can change alongside a judgment or citation order. Check the edition identities and rebinding indicator as well as the classification. The report records editorial decisions. A reviewer still has to judge whether the cited lines support them.

## Replay a saved report

Retain the reported SHA-256 with the review you accepted. To check a saved copy, repeat the command using `verify-packet-review`, with its expected digest after the report filename.

```sh
node recipient.mjs verify-packet-review change.json "$NOTICE_PIN" "$PROJECT" \
  accepted.json "$OLD_PIN" accepted-edition.json accepted-packet.json \
  proposed.json "$NEW_PIN" proposed-edition.json proposed-packet.json \
  README.original.md review.json "$REPORT_PIN"
```

Verification regenerates the result from the inputs. A changed report fails even if someone supplies a new digest for their edited file. Recover the original packet, README, notice or report indicated by the error and rerun. Generating a report requires a new filename. Source text and local paths stay out of the report.

The check establishes which exact README bytes were reviewed. Use the [recipient Git audit](RECIPIENT.md#check-the-historical-source) to verify that the historical commit's tree points to that blob. Projects with changed wording, source or aggregate ranges remain in the [full correction](CORRECTIONS.md) and [source renewal](RENEWAL.md) workflows.

## Archived examples

The [earlier edition](editions/edition.json) and [renewed edition](renewal/edition.json) contain two projects whose wording, source and recorded judgments carried forward. The repository ships the [renewed handoff](publication/handoff.json). To reconstruct the earlier handoff, run the [strict publisher](RECIPIENT.md#make-a-handoff) with the earlier edition and proposal, the three packets in its [passage index](editions/passage-index.json), and exact README bytes at those commits. It produces handoff SHA-256 `69aee8008996c583fa1b632fef93060912773091ddad95ca92300214384f3d70`. Comparing that handoff with the renewed one produces notice SHA-256 `ca5795145673fc4bc00d3f81ed979e1a1e6e8aa83202fe0565bf95d41b2eed93`.

| Project | Earlier and renewed packets | Expected classification | Verified report SHA-256 |
| --- | --- | --- | --- |
| llms-txt-personal-site | [Earlier](editions/site-passages.json) · [Renewed](publication/site-passages.json) | `edition-rebound` | `3b6a3b386183b2dc16c1bb7dfafcd02c90a13d3fd88719d8a736a95078f0a263` |
| operator-labs | [Earlier](editions/operator-passages.json) · [Renewed](publication/operator-passages.json) | `edition-rebound` | `ed581ec71254dc17acd869455a58cbf263f962a663e48190655133863ae28439` |

The regression suite generates separate synthetic publications for changed judgments, reordered references, formatting and rebinding. From a source checkout, run `node --test test/correction.test.mjs`.
