# Renew passage evidence against a new edition

Use renewal when an assessed README, the edition wording or both change.
The [worked cold-read renewal](renewal/README.md) compares two public commits.
It preserves a measured finding, retires two uncited statements and checks new
wording against a newer README. The resulting packet opens in the existing
[offline passage reader](passage-review.html).

## Gather the two snapshots

Keep the old edition JSON, old packet and its original README. Prepare the new
edition through the [edition review gate](EDITIONS.md) and retain the exact new
README bytes. Check the new README blob against the new project commit's tree
independently. A local clone with the objects is sufficient. In a shell that
preserves bytes, `git --no-replace-objects cat-file blob COMMIT:README.md`
returns the committed contents. The [passage guide](PASSAGES.md) also covers
using a raw file or a complete local repository.

Prepare a JSON file of **independently obtained pins**. Its fields are
`beforeEdition` and `afterEdition` (SHA-256 of each edition), `oldPacket`
(SHA-256 of the old packet), `newSource` (SHA-256 of the new README) and
`newBlob` (its Git blob OID). The old packet already pins the old source.
The [worked pins](renewal/pins.json) show the file shape. Retaining a hash
separately matters when files may come from an untrusted sender. A raw-file
check establishes correspondence with the supplied pins. Git-tree verification
independently associates those bytes with a commit.

## Compare and inspect

Run from the profile checkout. This POSIX shell example keeps the six input
paths in positional arguments. Choose new output filenames for each attempt.

```sh
set -- pins.json old-edition.json old-packet.json old-README.md new-edition.json new-README.md
node scripts/renewal.mjs compare "$@" comparison.json
node scripts/renewal.mjs inspect "$@" summary 0
node scripts/renewal.mjs decisions comparison.json COMPARISON-SHA decisions.json
```

Use the digest printed by `compare` in place of `COMPARISON-SHA`.
`inspect` displays claim text and up to two surrounding lines beside each
candidate. Inspect this output locally. The portable comparison stores claim
digests, indices, source pins, citation ranges and match counts.

The comparator matches exact claim parts within the same claim kind. It
identifies reordering, reports old parts without a unique successor, and flags
new, edited or ambiguous wording. For each matched part, it searches the whole
new README for the old citation's complete line sequence. An exact match can
move. A second occurrence makes the result ambiguous even if the first is
still at its original line number. The report retains the total count and
displays the first eight candidates. Line matching follows the 2.1 UTF-8 rules.
Whole-file hashes still distinguish LF and CRLF.

When the old text disappears, unique preceding and following lines can bound a
possible edit or deletion. Reports mark those as hints. Blank or nonunique
neighbors may leave the result `not-found`. Duplicated, edited and missing
evidence always requires a new assessment. The comparator accepts sources
through 65,536 lines and up to five million candidate line comparisons. The
2.1 input-size limits also apply.

## Record decisions and verify the migration

In the generated decisions file, replace each `pending` action after examining
its claim and evidence. Use `confirm` on a confirmable part only after checking
the surrounding **new** context. A different edition or source requires this
decision even if its claim text and every cited line stayed in place. Exact
byte replay of the same edition and source preserves its old decisions.

Choose `replace` for an ambiguous or edited part, or to change any earlier
assessment. Supply an `assessment` of `supported`, `partial` or `uncited`
and a `citations` array. Each citation names a relation and one-based inclusive
line numbers in the new source. A supported part requires a supporting passage.
An uncited part uses an empty array. The following example uses synthetic
values. Keep the generated kind, zero-based index and claim digest.

```json
{
  "kind": "summary",
  "index": 0,
  "claimDigest": "RETAIN-THE-GENERATED-DIGEST",
  "action": "replace",
  "assessment": "partial",
  "citations": [{"relation":"context","start":12,"end":13}]
}
```

```sh
node scripts/renewal.mjs finish "$@" comparison.json COMPARISON-SHA decisions.json receipt.json
node scripts/renewal.mjs verify "$@" receipt.json RECEIPT-SHA
node scripts/renewal.mjs extract receipt.json RECEIPT-SHA renewed-packet.json
node scripts/passages.mjs verify new-edition.json NEW-EDITION-SHA renewed-packet.json PACKET-SHA new-README.md
```

`finish` reproduces the comparison from both snapshots before it accepts
decisions. Each decision binds to that comparison and its target claim part.
`verify` reproduces the receipt and the entire 2.1 packet from the inputs. A
recipient with a trusted receipt digest can extract the canonical packet without
the old checkout and verify it with the new edition and source. To check the
pinned commit locally, use `scripts/passages.mjs verify-git`.

A missing input, bad hash, incomplete decision set or output collision fails
without replacing the destination. Restore the original input from its pinned
source and retry. After a deliberate change, generate a fresh comparison and
refresh the decisions against its digest. Keep prior receipts for historical
replay. The checked-in 2.0 edition and three 2.1 packets remain available.

A receipt records the supplied editorial decisions and their inputs. Verifying
it cannot establish the reviewer's identity or decide whether a passage truly
supports the surrounding claim.

To distribute the renewed edition with passage-level coverage visible, [run the evidence-backed publication gate](PUBLICATION.md).
