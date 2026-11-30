# Renewing the cold-read evidence on 30 November 2026

The earlier [catalog edition](../editions/edition.json) described the cold-read review skill before its operator case workflow appeared. The [renewed edition](edition.json) adds local case records and updates who controls sharing. The three projects remain in the edition. Only cold-read’s source, review date, summary and boundary changed.

## Source provenance

On 30 November 2026, GitHub listed EauDoon/cold-read as a public non-fork. The previously assessed commit is an ancestor of the later `main` commit. Git tree inspection yielded the following README identities. The source files remain in the reviewer’s local checkout. [Before README](https://github.com/EauDoon/cold-read/blob/f523e6d9086f2bb90db5b0e2338c72be7810fd85/README.md) · [After README](https://github.com/EauDoon/cold-read/blob/ba33e7e21c64d753d40831bdd0dde67da9a9e7dd/README.md)

| README | Commit | Git blob | Bytes | SHA-256 |
| --- | --- | --- | ---: | --- |
| Before | `f523e6d9086f2bb90db5b0e2338c72be7810fd85` | `aa43eb4614dcbecaea82991c33c3b07f6db45db9` | 12,992 | `2c0c2c90f043c5dac55268b4fbb25240e25571963a2012c4d834f98768125ed3` |
| After | `ba33e7e21c64d753d40831bdd0dde67da9a9e7dd` | `ed0dce3fd15aa9d54250f9672386545f0a3270b5` | 13,417 | `d5b494822ee0a9f0f28873ec1354b12bc8c3bb55efa6de9ef5d1b2d3d09d7794` |

## Review decisions

The edition was built in a disposable checkout of the [2.1.0 profile source](https://github.com/EauDoon/EauDoon/tree/e314212037b6798fdcd8d282aaa4989822bf452e). The catalog assessment date and cold-read audit date were set to 2026-11-30. The updated source and claim texts are in the edition. Refreshing the previous proposal reset both cold-read decisions. The edition gate passed after explicit approval of both claims. The [approved proposal](proposal.json) records their evidence digests.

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
| Old edition | `573294fb927f04bc0c22ac1a5551ad75adddfb90528be9c9a510170a46e52e45` |
| Old passage packet | `7b69c220ae09ca28283d79f78a6e68ea9c927a9e1da7b96c53dce89466066e8d` |
| Renewed edition | `a9b2a654c3effc779ca57a3122953490042b2dc0abcd3c94db4c30b420fab341` |
| Renewal receipt | `b0d0c52831f580731dcd227f97417b57498b2575426ad6477155cdfee6cd2721` |
| Renewed passage packet | `844d0b758c55253e07eae505cf211d0d06b124ef4d565a8364d133a7d6e0e27c` |

From the profile repository root, use a complete local cold-read clone containing both revisions. Run the following in a POSIX shell. Replace `/path/to/cold-read` with the clone’s location.

```sh
sample_dir=$(mktemp -d)
git -C /path/to/cold-read show f523e6d9086f2bb90db5b0e2338c72be7810fd85:README.md > "$sample_dir/before.md"
git -C /path/to/cold-read show ba33e7e21c64d753d40831bdd0dde67da9a9e7dd:README.md > "$sample_dir/after.md"
node scripts/renewal.mjs verify docs/renewal/pins.json \
  docs/editions/edition.json docs/editions/cold-read-passages.json "$sample_dir/before.md" \
  docs/renewal/edition.json "$sample_dir/after.md" docs/renewal/receipt.json \
  b0d0c52831f580731dcd227f97417b57498b2575426ad6477155cdfee6cd2721
```

For a visual check, open the [offline passage reader](../passage-review.html) and select the renewed edition, renewed passage packet, and original after-README. Enter the renewed packet digest above. The reader shows four parts and five cited ranges. The [renewal guide](../RENEWAL.md) covers comparisons, local context inspection, decision files, and receipt verification.
