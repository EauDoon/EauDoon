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
`--evidence` selects the November catalog and inventory saved with the edition, because the live catalog has moved on since.

```sh
node scripts/publication.mjs --evidence docs/editions/source verify \
  docs/renewal/edition.json 3613211043a1ae8ebabb3a04d16a9c4f2fb9733f30f71ec27f867446cda52846 \
  docs/renewal/proposal.json 348b01c53a73f054d25b8d00a02d1678a8f5543f5a65df32cde26f287a3123be \
  docs/publication/reader.html \
  docs/renewal/cold-read-passages.json a1093a1c5fa84bcc03c55d579fb9bd762f3824a66a36f343c646630a906ab9cb cold-read.md \
  docs/publication/site-passages.json 90f9b152aee6f98d583b65f5221e17703d1396047d95a6fa452e934c8d3b4d33 site.md \
  docs/publication/operator-passages.json 4d2a523d4183d4aa520ab0e83186e386c2f9dd56e67f76249c14f12fdb13cfd9 operator.md
```

The expected result is three projects, eight supported parts, two partial
assessments, and reader SHA-256
`6d772823f59d983d7324e27131d05e1aaf5ba15e46717135a15e061039a43655`.
The HTML includes approved edition wording, assessment labels, source links and
digests. Original source excerpts and local file paths remain outside the page.
Keep a trusted copy of the input fingerprints or the corresponding commit.
The 2.0 edition, 2.1 passage and 2.2 renewal formats remain supported.

For distribution to someone outside the publishing checkout, [create a detached handoff](RECIPIENT.md). The recipient can check each source against the historical Git tree and recover the same reader bytes.
