# Review a claim against a pinned passage

The [original edition](editions/edition.json) has three projects and six claims.
The [passage index](editions/passage-index.json) lists the corresponding review
packets, their SHA-256 digests, the original README links and the expected Git
blob IDs. A packet stores ranges, hashes and editorial judgments. It contains
no quoted source, source file, filesystem path, reviewer identity or review
notes. Use an independently retained packet digest when you need to detect
substitution. The index and packet from the same untrusted copy share a trust
boundary.

## Read the evidence offline

Download the [standalone reader](passage-review.html), the edition JSON, and the
packet for the project. Retain the original README bytes from the pinned
revision using an existing local repository or the raw file download. GitHub's
rendered page and a working-tree file with converted line endings have different
bytes. Open the HTML, select those three files, paste the packet digest and
verify. An optional independently retained edition digest provides a second
anchor. The reader performs all hashing locally and displays only the selected
source lines. Closing or clearing the view discards its inputs.

Each claim is divided into parts at sentence boundaries and semicolons followed
by whitespace. In cold-read, the passage giving measured token use supports
that part alone. The provider-handling and send/sign/certify statements are
uncited. In Operator Labs, the worked examples give context for fictional inputs
and the limits of comparisons. Those passages establish only part of the
catalog's broader assessment. The site-template packet covers draft creation,
browsing, review, public outputs and hosting/indexing limits.

**Supported** means the packet preparer identified supporting text.
**Partial** identifies a gap or passages that give context or limits.
**Uncited** means there is no supporting passage in the packet.
Verification proves the identity and placement of the returned text. A reader
still judges whether the cited language warrants the stated conclusions.
No source ownership, permission, or reviewer identity is authenticated by a hash.

## Verify from the command line

```sh
node scripts/passages.mjs check-index
node scripts/passages.mjs verify docs/editions/edition.json EDITION-SHA docs/editions/operator-passages.json PACKET-SHA README.md
node scripts/passages.mjs verify-git docs/editions/edition.json EDITION-SHA docs/editions/operator-passages.json PACKET-SHA /path/to/operator-labs
```

Use the retained edition SHA-256 in place of `EDITION-SHA` and the selected
index entry's SHA-256 in place of `PACKET-SHA`. File verification checks the
exact edition and packet, the original source byte count, SHA-256, Git blob
OID and every cited line digest. Git verification also reads the regular README
blob from the pinned commit's tree. It works with a bare or complete local
repository and ignores the checked-out file. It disables replacement objects
and remote protocols and does not run source scripts, filters or textconv.
If a shallow or partial clone lacks the object, supply a complete local copy
or switch to file verification using the original bytes. The JSON report
contains coverage and line numbers. Source text stays in the local reader.

## Prepare a new packet

Start with an existing edition and its retained digest. Inspect the exact parts
first and create a new plan. The generated plan starts every part uncited.

```sh
node scripts/passages.mjs outline EDITION.json EDITION-SHA PROJECT
node scripts/passages.mjs plan EDITION.json EDITION-SHA PROJECT NEW-PLAN.json
```

For each part, set `assessment` to `supported`, `partial` or `uncited`.
Citations are objects such as
`{"relation":"supports","start":8,"end":9}`. Line numbers are one-based and
inclusive. Other relations are `context` and `limits`. A supported part
requires a supporting citation. A partial part requires at least one citation.
An uncited part has none. Keep the plan in the order supplied. Use only passages
you have authority to share or sources the recipient already holds.

```sh
node scripts/passages.mjs capture-git EDITION.json EDITION-SHA PROJECT LOCAL-REPO PLAN.json NEW-PACKET.json
node scripts/passages.mjs capture EDITION.json EDITION-SHA PROJECT LOCAL-README BLOB-OID README-SHA PLAN.json NEW-PACKET.json
```

The raw-file route requires an independently checked Git blob OID and source
SHA-256. It cannot independently establish which commit tree contains those
bytes. The Git route resolves that association locally. Capture never overwrites
an existing packet. Save the printed digest separately. When a source or
edition changes, keep the old packet for replay and review new ranges against
the new bytes. Each input is limited to 1 MiB. At most eight ranges may support
one part, with 48 lines and 16 KiB per range and 64 KiB of excerpts per review.
The full-file digest binds raw bytes, including line endings. The per-range
digest hashes UTF-8 line content joined with LF, without a trailing separator.

Legacy 2.0 editions, readers, receipts and proposal workflows keep their
original formats. Passage review is optional for archived editions. The
checked-in edition, historical HTML and edition digest remain byte-identical.

When a source or claim changes, [renew the evidence across editions](RENEWAL.md).
