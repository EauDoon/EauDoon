# Maintaining public evidence editions

An edition is a dated selection of public catalog claims for people who need
the original wording, its limitation and a pinned README while working offline.
The [November edition](editions/reader.html) covers cold-read, the site template
and Operator Labs. It reproduces six claims from the existing catalog against
the November 27 public inventory. Each record retains its historical audit
date. Each summary is a catalog paraphrase. Each boundary is a maintainer assessment and can include interpretations beyond the pinned README. For example, the cold-read boundary includes the catalog's assessment of provider handling and authority to send or certify work. The recorded decisions select that wording for inclusion. They do not
identify a human approver or assert a new upstream audit.

## Migration from 1.x

Existing catalog snapshots, CLI commands, field guides and receipts continue
to use the same formats. Maintainers previously edited the catalog and rebuilt
the discovery guide. In 2.0 they can create a smaller edition, review individual
claims against pinned evidence, publish once, and inspect or recover it without
the checkout that created it. A 1.x receipt cannot authorize an edition. Make a
new proposal against the intended edition date. Node 22+ is sufficient.

## Prepare and review

Run from the checkout. A ledger lists only assessed, active, explicitly public
non-forks present in the saved owner inventory. The queue orders missing,
future and expired audit dates before upcoming review dates. Claims older than
90 days block publication. The queue flags claims after 60 days for review.
The edition date must be on or after the assessment and within the inventory's
45-day validity window. Inventory completeness and visibility are dated
assertions. The commands do not contact GitHub to confirm current visibility.

```sh
node scripts/editions.mjs queue 2026-12-24
node scripts/editions.mjs ledger 2026-12-24
node scripts/editions.mjs propose 2026-12-24 pending.json cold-read
node scripts/editions.mjs gate pending.json
```

The gate lists both claims as pending and exits 1. Read the source pin for
each summary and boundary and check its public wording. Select `hold` if a
claim needs work. Each decision creates a new file, leaving the input available
for comparison or recovery.

```sh
node scripts/editions.mjs decide pending.json cold-read summary approve first.json
node scripts/editions.mjs decide first.json cold-read boundary approve ready.json
node scripts/editions.mjs gate ready.json
node scripts/editions.mjs build ready.json edition.json
```

Removing the IDs from `propose` selects the entire eligible ledger. Each
decision binds the exact claim text, citation, common context and source-audit
date. A revision change invalidates both claims. Editing only a summary leaves
its companion boundary decision reusable. After editing the originating catalog
or refreshing the inventory, run `refresh ready.json AS-OF next.json`, then
inspect the new gate. Refresh drops newly ineligible records, carries forward
holds and approvals only for matching evidence, and flags changed claims for
review. Start a new proposal to add newly eligible projects. Source changes
and approval file edits should pass normal Git review. Local digests protect
integrity, not reviewer identity.

To publish an edition, also copy the `catalog.json` and `public-inventory.json`
it was built from into `docs/editions/source/`. `node scripts/editions.mjs check`
rebuilds the published edition from those two saved files. The live catalog can
then be refreshed at any time without a new edition. To work on a dated edition
again, start any `editions.mjs`, `publication.mjs` or `resolution.mjs` command
with `--evidence docs/editions/source`.

## Verify and recover

Keep the digest printed by `build` in an independently retained record. All
output commands require a new filename. A failed write leaves the previous
artifact intact. A retry after success should verify the existing destination
or use a fresh name. Filesystems must support same-directory hard links.

```sh
node scripts/editions.mjs verify edition.json RETAINED-SHA256
node scripts/editions.mjs reader edition.json RETAINED-SHA256 restored.html
node scripts/editions.mjs diff older.json OLDER-SHA256 edition.json RETAINED-SHA256
```

Open the restored HTML in a browser. The cards, filters and search run from
the file. Only opening a citation navigates to an external site. Archive
verification checks the original bytes and the expected pinned-source format.
A matching hash from the same untrusted sender cannot establish provenance.
Restore damaged JSON from a verified backup or build it from the matching
source checkout and saved proposal, then check it against the retained hash.
Comparison verifies both archives and reports added or withdrawn records,
changed claims, audit dates, classifications and source pins.

## Update the committed edition

Build a candidate in a temporary directory and compare it with the saved
edition before replacing `docs/editions/proposal.json`, `edition.json`,
`edition.sha256` and `reader.html` together in a reviewed commit. The digest
file contains the edition's SHA-256 in lowercase hexadecimal and a newline.
`npm run edition -- check` reconstructs the publication from source, verifies
the saved bytes and compares the reader to the deterministic renderer.
`npm run check` includes this gate. The normal offline commands use the
explicit edition date for historical reproducibility. The repository's
existing inventory check separately checks freshness against today's date.
