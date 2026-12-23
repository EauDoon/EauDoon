# Renewing the cold-read evidence on 30 November 2026

The earlier [catalog edition](../editions/edition.json) described the cold-read review skill before its operator case workflow appeared. The [renewed edition](edition.json) adds local case records and updates who controls sharing. The three projects remain in the edition. Only cold-read’s source, review date, summary and boundary changed.

## Source provenance

On 30 November 2026, GitHub listed EauDoon/cold-read as a public non-fork. The previously assessed commit is an ancestor of the later `main` commit. Git tree inspection yielded the following README identities. The source files remain in the reviewer’s local checkout. [Before README](https://github.com/EauDoon/cold-read/blob/f523e6d9086f2bb90db5b0e2338c72be7810fd85/README.md) · [After README](https://github.com/EauDoon/cold-read/blob/ba33e7e21c64d753d40831bdd0dde67da9a9e7dd/README.md)

| README | Commit | Git blob | Bytes | SHA-256 |
| --- | --- | --- | ---: | --- |
| Before | `f523e6d9086f2bb90db5b0e2338c72be7810fd85` | `aa43eb4614dcbecaea82991c33c3b07f6db45db9` | 12,992 | `2c0c2c90f043c5dac55268b4fbb25240e25571963a2012c4d834f98768125ed3` |
| After | `ba33e7e21c64d753d40831bdd0dde67da9a9e7dd` | `ed0dce3fd15aa9d54250f9672386545f0a3270b5` | 13,417 | `d5b494822ee0a9f0f28873ec1354b12bc8c3bb55efa6de9ef5d1b2d3d09d7794` |

## Review decisions

The edition was built in a disposable checkout of the [2.1.0 profile source](https://github.com/EauDoon/EauDoon/tree/2b13d2f7f22f6813d954678bedd976ff7c576c1c). The catalog assessment date and cold-read audit date were set to 2026-11-30. The updated source and claim texts are in the edition. Refreshing the previous proposal reset both cold-read decisions. The edition gate passed after explicit approval of both claims. The [approved proposal](proposal.json) records their evidence digests.

| Renewed part | Decision | Source basis |
| --- | --- | --- |
| Catalog summary, blind review protocol | Replace citations | The old excerpt at lines 103–108 no longer matched byte for byte. Line 7 still names the skill. Lines 28–30 describe the operator handoff, quoted failure, rubric and two-round limit. |
| Catalog summary, durable cases | Add supporting citation | Lines 174–176 introduce the operator case guide and list what a case keeps together. |
| Maintainer assessment, sharing | Replace assessment and citation | Line 34 gives the operator control over sharing. The previous runtime requirement and the two uncited assertions about authority and provider access were retired. |
| Maintainer assessment, measured cost | Confirm | The sentence moved from fourth to second in the boundary assessment. Its supporting line 133 was byte-identical and describes one reported FULL run. |

The [comparison](comparison.json) records old citation identities and matching outcomes. The [decisions](decisions.json) bind these four judgments to that comparison. The [receipt](receipt.json) reproduces the ordinary [2.1 passage packet](cold-read-passages.json).

## Reproduce the review

Retain these SHA-256 values separately when distributing the sample. The [input pins](pins.json) identify both editions, the old packet, and the new source.

| Artifact | SHA-256 |
| --- | --- |
| Old edition | `bfb8c3cbdf65bf70cfa5a1f20b982c11df44ebd08b910fc4ad7c24526935c832` |
| Old passage packet | `aaecb1ac47af8f2c88b367f169b3571f32a77f40df2e29b40dda320dc30b378c` |
| Renewed edition | `3613211043a1ae8ebabb3a04d16a9c4f2fb9733f30f71ec27f867446cda52846` |
| Renewal receipt | `a52810ae7e0523578f4fcc3e03c7eb87521daacd151f9a8bce68b44158aa4487` |
| Renewed passage packet | `a1093a1c5fa84bcc03c55d579fb9bd762f3824a66a36f343c646630a906ab9cb` |

From the profile repository root, use a complete local cold-read clone containing both revisions. Run the following in a POSIX shell. Replace `/path/to/cold-read` with the clone’s location.

```sh
sample_dir=$(mktemp -d)
git -C /path/to/cold-read show f523e6d9086f2bb90db5b0e2338c72be7810fd85:README.md > "$sample_dir/before.md"
git -C /path/to/cold-read show ba33e7e21c64d753d40831bdd0dde67da9a9e7dd:README.md > "$sample_dir/after.md"
node scripts/renewal.mjs verify docs/renewal/pins.json \
  docs/editions/edition.json docs/editions/cold-read-passages.json "$sample_dir/before.md" \
  docs/renewal/edition.json "$sample_dir/after.md" docs/renewal/receipt.json \
  a52810ae7e0523578f4fcc3e03c7eb87521daacd151f9a8bce68b44158aa4487
```

For a visual check, open the [offline passage reader](../passage-review.html) and select the renewed edition, renewed passage packet, and original after-README. Enter the renewed packet digest above. The reader shows four parts and five cited ranges. The [renewal guide](../RENEWAL.md) covers comparisons, local context inspection, decision files, and receipt verification.
