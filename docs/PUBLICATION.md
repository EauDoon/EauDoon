# Publish an edition with checked evidence

The [published reader](publication/reader.html) contains the three projects in
the November 30 renewed edition. Each catalog summary has verified citation
ranges. The two partial Operator Labs assessments remain labeled, with their
context and limiting passages. You can search the page offline. Following a
citation opens the exact GitHub commit and line range.

The 2.2 renewal receipt establishes how one project's evidence changed. To
distribute the full edition, collect a passage packet and original source for
**every** project, then run the publication check. An approved edition by itself
can still be rendered with `scripts/editions.mjs reader`. Use the strict
publication build when distributing a reader as evidence-backed.

## Publish or verify a reader

Run from a matching checkout of the profile. Supply the edition JSON and its
independently retained SHA-256, then the approved proposal and its SHA-256.
Supply one triple per project, in any order. Each triple consists of a passage
packet, its retained SHA-256 and the exact original README bytes.

```sh
node scripts/publication.mjs check EDITION ED-SHA PROPOSAL PROPOSAL-SHA PACKET PACKET-SHA README
node scripts/publication.mjs build EDITION ED-SHA PROPOSAL PROPOSAL-SHA NEW.html PACKET PACKET-SHA README
node scripts/publication.mjs verify EDITION ED-SHA PROPOSAL PROPOSAL-SHA SAVED.html PACKET PACKET-SHA README
```

The commands above illustrate one project. Append additional triples for every
other project. Each command checks the approval decisions, their claim digests
and the completeness of the approved edition. It checks public eligibility
against the checkout's catalog and dated owner inventory. It verifies packet
and edition digests, source SHA-256, Git blob identity and the actual cited
lines. A packet for an earlier edition requires renewal or fresh capture, even
when its individual project did not change.

Every part of a catalog summary must be marked supported with at least one
supporting citation. A context-only, partial or uncited summary blocks the
build. Maintainer assessments may be supported, partial or uncited. Their
recorded status and citation relation appear on the page. These judgments
come from the evidence reviewer. A digest check cannot establish reviewer
identity, live source visibility or whether an unrelated line was incorrectly
judged supportive.

`check` lists blocked summary part indices (zero-based) and missing project
packets. Correct the underlying review or supply the missing evidence, then
rerun the check. A malformed or mismatched input exits with an error.
`build` writes a new destination only after every project passes. It reports the
HTML SHA-256 along with the edition, approval and inventory fingerprints.
`verify` regenerates the page and compares its exact bytes. A changed page
fails verification. Restore or rebuild it in a new file.

## Reproduce the published example

The [input fingerprints and pinned READMEs](publication/inputs.json) identify
the complete example. The edition and its approved proposal are the actual
[2.2 renewal](renewal/README.md). The cold-read packet came from its renewal
receipt. For the other two projects, the reviewer inspected the pinned original
passages and captured fresh packets bound to the renewed edition. Their claim
judgments and source pins match the earlier packets.

Save the original README files as `cold-read.md`, `site.md` and `operator.md` in
your working directory. Download raw files at the listed commits or read them
from complete local clones using `git --no-replace-objects cat-file blob COMMIT:README.md`.
Preserve the exact bytes, including line endings. Run the verification command from the profile root.

```sh
node scripts/publication.mjs verify \
  docs/renewal/edition.json a9b2a654c3effc779ca57a3122953490042b2dc0abcd3c94db4c30b420fab341 \
  docs/renewal/proposal.json 02d0a3f9d3d4cddec26df324138d58b6a9af1e650571b0acf71ea8f12f8fdb87 \
  docs/publication/reader.html \
  docs/renewal/cold-read-passages.json 844d0b758c55253e07eae505cf211d0d06b124ef4d565a8364d133a7d6e0e27c cold-read.md \
  docs/publication/site-passages.json b880ccb219dc738862a2db249804450d9debd74d7385feab30f5967e3cd76697 site.md \
  docs/publication/operator-passages.json fbddb7134b5a507e73f69b88f946d069134cce17b0a020e3eda8c0ac5d3f8df2 operator.md
```

The expected result is three projects, eight supported parts, two partial
assessments, and reader SHA-256
`9050917d481a028c05a0615e8d6bdd197d5668449d149648434c47bf2c659a6c`.
The HTML includes approved edition wording, assessment labels, source links and
digests. Original source excerpts and local file paths remain outside the page.
Keep a trusted copy of the input fingerprints or the corresponding commit.
The 2.0 edition, 2.1 passage and 2.2 renewal formats remain supported.

For distribution to someone outside the publishing checkout, [create a detached handoff](RECIPIENT.md). The recipient can check each source against the historical Git tree and recover the same reader bytes.
