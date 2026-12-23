# Maintain the public discovery catalog

This repository is a GitHub profile with a small offline discovery CLI. Preserve the introduction, identity links and original fork attribution. The catalog's job is to help readers find and compare public projects using stated tasks and limits.

## Update evidence before copy

1. Check the public repository's current main revision and read the relevant README and source. Use only public repositories. Do not use private account inventory or credentials to enrich the profile.
2. Review changes since the catalog's pinned revision. A new commit is not proof of a feature, a successful deployment or a privacy guarantee. If source and documentation conflict, record the uncertainty and link the relevant source in the discovery guide.
3. Edit `catalog.json`. Keep the schema version, exact public owner URL, immutable 40-character revision, source README link, concise purpose, task tags, runtime categories and authority/data limits. Confirm fork status from public provenance. Optional fields are `name` (what a reader calls the project), `license` and `live`. Open a `live` address yourself before you add it, and pick its `kind` from what the page does: `tool`, `demo` or `explainer`. Dates use the required JSON `YYYY-MM-DD` format; generated prose shows them as `05 Jan 2027`. Write `assessedOn`, `lastAudited` and `retrievedOn` as UTC calendar dates: the drift and inventory checks compare them with today's UTC date, so a local date that is already ahead of UTC fails as later than the reference date.
4. Review the old and candidate JSON with `node scripts/diff.mjs BEFORE.json AFTER.json --values`, which prints each change's before and after value and a compare link for each re-pin. Review removals, boundary changes and source changes individually. Never fill unavailable fields with a plausible guess.
5. Regenerate `docs/CATALOG.md` with `node scripts/render.mjs --write` and the field guide, `docs/index.html`, with `node scripts/explorer.mjs --write`. A new project needs a 480 by 300 picture at `scripts/guide/<id>.webp`, and a new task needs its plain words in `scripts/explorer.mjs`; the tests name what is missing. Update curated README text only when it materially changes the reader's understanding. Keep machine-readable and human-facing claims consistent.
6. When the public inventory is due (it fails 45 days after `retrievedOn`), save the repository search pages and build a candidate with `node scripts/inventory-build.mjs` as the discovery guide describes. Review the printed changes and issues, then copy the candidate over `public-inventory.json`.
7. Run `npm run check`, inspect the full diff, and preview the Markdown on GitHub or in a Markdown renderer. Check banner assets, table readability, source links, fork labels and the setup path for a new visitor.

Do not edit the generated catalog or field guide directly. No package installation, secrets, live services, account connections or project execution are needed for local checks. CI performs the same checks on Node 22 and 24, Windows and Linux, with read-only repository permissions. Local validation does not establish that CI has run.

## Schema and validation contract

`lib/catalog.mjs` is the executable schema. Unknown fields, duplicate ids, unsupported categories, repeated task/runtime labels, invalid dates, unpinned source URLs, control characters and oversized inputs are rejected. Catalog files are limited to 1 MiB and 1,000 projects. The loader opens one read-only regular-file descriptor, reads at most the byte limit plus one sentinel byte, closes it on every path, and rejects invalid UTF-8. A nonblocking open allows POSIX FIFOs to be rejected without waiting for a writer. Concurrent growth cannot bypass the consumed-byte limit; this is not an atomic snapshot guarantee against concurrent in-place edits. Tests cover descriptor growth and nonregular inputs, the CLI as a real subprocess, malformed input, search/filter behavior, task gaps, snapshot diffs and generated-file parity.

The link checker reads every Markdown file in the repository: inline links, reference definitions, autolinks and HTML `href`, `src` and `srcset` attributes. It validates local file targets, path containment and basic external HTTPS syntax. Fenced code, inline code spans, HTML comments and footnote definitions are skipped, and a query such as `?plain=1` is ignored when resolving a local file. A `#fragment` on the same file or on a local Markdown file must name one of that file's anchors: an ATX or setext heading, slugged and numbered as GitHub does (code spans count as their literal text, and headings inside block quotes and list items count), or an explicit HTML `id` or `name`. Matching is case-insensitive and accepts GitHub's `user-content-` prefix. Fragments on other file types, GitHub line anchors such as `#L12`, links with a query such as `?plain=1` and external fragments are not checked. `test/citations.test.mjs` also requires every pinned `blob` or `tree` link to a catalogued EauDoon project in the hand-written docs to use that project's catalog revision, so re-pinning a project means re-checking and moving its citations. It does not perform network requests, authenticate remote availability or replace a full Markdown parser. Confirm remote links separately during source review. Do not turn a read-only check into an automatic catalog updater or publisher.

## Acceptance examples

```text
node cli.mjs list --fork yes --json
node cli.mjs search synthetic payment --json
node cli.mjs list --runtime python --privacy local-after-setup
node cli.mjs compare consequence-rail mandatebound
node cli.mjs shortlist replay-evidence gate-actions --json
node cli.mjs show reflection-engine
```

## Versioning and releases

The package follows [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). The `version` field in `package.json` is the only version source: `node cli.mjs --version` and the help header read it, and no other file repeats the number.

- MAJOR: a removed or renamed command, flag, exit code or JSON field, or a new catalog `schemaVersion` or a new query, batch, receipt or handoff format version.
- MINOR: a new command, flag, optional field or vocabulary value.
- PATCH: fixes, documentation and catalog data refreshes.

The data formats keep their own version numbers (catalog `schemaVersion`; query, batch, receipt and handoff `version`; the `sha256-key-sorted-json-v1` digest algorithm), independent of the package version.

Every pull request with a user-visible change adds a line under `## [Unreleased]` in `CHANGELOG.md` and leaves the version alone. `node scripts/version-check.mjs`, part of `npm run check`, requires a SemVer version, one `[Unreleased]` section above every release, release headings of the form `## [X.Y.Z] - YYYY-MM-DD` in descending order with link references, and a version that equals the newest release or is a prerelease above it.

To release:

1. In one commit, set `version` in `package.json`, rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD` with the UTC date, add a new empty `## [Unreleased]` above it, and update the link references at the end of the changelog.
2. Merge the pull request with a merge commit once every check is green.
3. Optionally dry-run the release workflow: `gh workflow run release.yml --ref main -f tag=vX.Y.Z`.
4. Tag the merge commit on `main` and push the tag: `git tag -a vX.Y.Z -m vX.Y.Z <merge-commit>` then `git push origin vX.Y.Z`. Or publish the release on the GitHub website with that tag and commit, and paste the output of `node scripts/version-check.mjs --notes vX.Y.Z` as its notes.

The tag push runs `.github/workflows/release.yml`. It refuses a tag that is not on `main`, runs `npm run check`, checks the tag with `node scripts/version-check.mjs --tag vX.Y.Z`, and creates the GitHub Release with the changelog section as notes and the `npm pack` tarball plus `SHA256SUMS` attached. When the release already exists, it keeps the notes and attaches the two files. Nothing is published to npm, and historical commits are not retro-tagged.

## Portfolio license and copyright policy

The portfolio applies a single rule across its public repositories, written
here so it does not drift per repo.

**Default license: MIT.** MIT is the default for any new public repository
unless the rule below says otherwise.

**Exception: Apache License 2.0** is used for repositories that handle signed
evidence, settlement receipts, recourse-gated execution, or policy evaluation
that gates actions. The current Apache-2.0 cluster is:

- `agent-action-stack` (orchestrates the cluster)
- `consequence-rail` (recourse-gated execution)
- `mandatebound` (evidence readiness)
- `constitutional-agent-testbench` (policy evaluation that gates actions)

The patent grant in Apache-2.0 is the reason this cluster uses it; consumers
who run policy evaluation or evidence handling downstream benefit from the
explicit patent license. Move a repo into this cluster only when its README
names signed evidence, settlement receipts, recourse-gated execution, or
policy gating as a load-bearing claim.

**Other licenses in use.** `gauntlet-verify` and `cold-read` use CC BY 4.0,
`llms-txt-personal-site` adds CC0-1.0 for its content, and `blitz` uses its own
internal use license. `catalog.json` records the license of every project.

**Copyright string: `Copyright (c) 2026 EauDoon`** for every owned
repository, regardless of the license family above. Personal-name forms
(`Copyright (c) 2026 Daniel Oon`, `Copyright (c) 2026 Daniel Oon
(danieloon.ai)`) are retired. Upstream attributions in derivative works
remain in place and are not affected by this rule.

**How to add a new repository.** New public repositories inherit MIT and
the `Copyright (c) 2026 EauDoon` string by default. Re-license to Apache-2.0
only when the README names a load-bearing claim from the exception list
above. Add a `NOTICE` file when adopting Apache-2.0 so the project copyright
survives downstream NOTICE propagation.

**How to change an existing repository's license.** Treat a license change
as a public, irreversible event. Update `LICENSE` (and add `NOTICE` for
Apache-2.0), update the catalog entry's `license`, `boundary` and `lastAudited`, and
note the change in the repository's `CHANGELOG.md` Unreleased section.
