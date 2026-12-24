# Changelog

All notable changes to this repository are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). From 1.0.0 the
repository follows [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html),
and the `version` field in `package.json` is the only version source. Sections
headed `(pre-versioning)` are dated history from before the first release; they
carry no version and no tag. Dates come from `catalog.json` `assessedOn` and
from `git log` for commits that touched `catalog.json`. Project identifiers
match the `id` field in `catalog.json`.

## [Unreleased]

- Trace connections through shared tasks with `related --path` and plan a smallest group of alternatives with `related --cover`.

- List, search and shortlist across multiple categories and filter by the type or availability of a listed browser experience.

- Lay out the profile in full width tables: the nine named projects by group, then the tools that open in the browser. The field guide gets its own heading.

## [2.10.0] - 2026-12-23

- Let the release workflow attach its files to a release that was published on the GitHub website.

- Keep the two Blitz and Gauntlet Verify tiles on one row in a laptop window.

- Rebuild the field guide as the front page of the project site, `docs/index.html`. Start from a task, open any of the 15 projects that run in the browser, filter, and compare up to six side by side. Links keep the view, every card reads without JavaScript, and the page is one offline file with light and dark themes. `docs/explorer.html` forwards to it.

- Add DelayedBuy and Vision to the catalog, re-read every changed README and refresh the pins and descriptions. Entries can now carry a `name`, a `license` and a `live` page; `show`, `compare` and `docs/CATALOG.md` use them. New category: `research`.

- Put the browser tools first on the profile. Remove the constellation art and the link to a private repository, and correct the Stable Desk license and the Hermes plugin description.

- Check each published edition against the catalog and inventory saved with it, in `docs/editions/source/`. Before this, any catalog refresh made `npm run check` fail until the November edition was rebuilt. `editions.mjs`, `publication.mjs` and `resolution.mjs` accept `--evidence DIR` to work on a dated edition again.

- Show dates in `docs/CATALOG.md` as `05 Jan 2027`.

- Point commit references at the current repository histories, which were rewritten on 23-12-2026. File contents at each pinned commit are unchanged. The November edition, passage packets, renewal example and publication handoff are rebuilt on the new commit IDs, so their SHA-256 pins changed; the documented procedures reproduce the new values.

- Break planning ties with preferred tasks and use spare review slots to find backup projects for single-source tasks.

- Recognize pasted HTTPS clone and README-tab links. Show eligible replacements when a selected comparison project falls outside a saved brief.

- Find a smallest covering group after an empty strict shortlist and filter related projects directly by runtime, privacy, category, task or fork status.

- Compare two to six chosen projects within a saved query and limit a shortlist to projects covering every requested task.

- Find the smallest set of sources to reassess across briefs without a current audit.
- Replan a shared reading assignment after losing a project, or see how many readers would lack a slot.

- Jump to the result page containing a project and preview which projects would enter or leave after a filter change.
- Search across runtime alternatives and see which tasks a saved selection leaves uncovered.

- Build the task directory in one pass over sorted projects, skip directory construction for shortlists and reuse one query ID throughout CSV export.

- Reduce repeated project lookups in impact explanations and task scans when comparing groups in the coverage planner.

- Find the lowest per-project capacity that covers nonempty briefs and plan the fewest reassignments when one distinct reading source becomes unavailable.

- Reduce repeated catalog scans during saved query diagnosis and interactive spelling suggestions. The ranked results and counts are unchanged.

- Find the fewest conditions to remove for a target selection size, or shorten a saved query while preserving its exact current matches.

- Explain each lost or gained task source and find a minimum reading list of unchanged source revisions across saved briefs.

- Find when a task loses its last current audit and prioritize overdue sources shared by multiple saved briefs.

- Identify pairs of sources whose joint removal would uncover tasks and find a minimum set of sources to restore after a loss.

- Limit how many briefs can use each source and find groups competing for too few eligible projects.

- Find projects shared by every optimal plan and preview the smallest task deferrals that would fit a fixed project limit.

- Remove the worked examples line under the project tiles on the profile README.

- Rewrite the profile hero copy in both variants: the headline now reads "Systems thinker building decision systems for business operators." over one line that names the three aims of the work, and three columns (accelerants, skills, frameworks) replace the focus, stack and web rows. Add an intro under the hero that links the nine named projects. Remove the fig. 1 caption from the hero and the experimental projects note below the worked examples. The Inter Regular and JetBrains Mono subsets gain the new characters.

- Review task losses across saved briefs and group overlapping project changes into one queue.

- Explain lost and gained selections and compare a revised query during a catalog update.

- Preview the effect of adding or removing a filter choice with `facets --toggle`. Rescue empty searches by omitting the fewest words with `diagnose --words`.

- Find alternatives and uncovered tasks within a saved brief using `related --query`. Use `freshness --query` to see which selected entries need review and open their pinned sources.

- Review all saved briefs across two snapshots with `impact --batch`. Check which tasks lost or gained sources within one brief with `impact --tasks`.

- Keep previously reviewed projects in every candidate plan with `--include`. Model the loss of several sources together with `resilience --without`.

- Find the fewest projects that match every nonempty brief with `batch --minimum`. The report keeps unmatched briefs visible and links to the selected sources.

- Review each project once across several discovery briefs with `batch --by-project`. See which briefs matched, which were empty and where to read each project’s pinned source.

- Explain why a required-task plan is empty. See the minimum number of projects needed or the required tasks missing from the saved selection.

- Use `plan --require TASK` to keep essential tasks in the selected group and every tied alternative.

- Rank individual projects with `shortlist --query` using a saved brief, including its text, alternative filter values and excluded projects.

- For empty searches, `diagnose` shows the smallest combinations of filters or text to reconsider, including cases where dropping any single constraint still gives no results.

- Compare all two to six matches from a saved query in one command. The comparison honors exclusions and reports the count when the selection is too small or too large.

- Create saved searches with several values per filter and explicit project exclusions from the CLI. No manual JSON editing is needed.

- Find a project offline by pasting its repository URL, owner/name or pinned README link into the CLI or explorer. Saved searches keep the supplied link and existing filters.

- Publish new saved queries, selection exports, and handoff packets only after all bytes have been written. A failed write can be retried at the same destination.

- Saving a discovery brief now counts each Unicode code point once toward the 256-character text limit.

- Combine two partial claim reviews of the same fork-resolution draft, carry holds forward, and identify disagreements before publication.

- Recipients can replay a fork resolution and install a delivered reader only when its edition, sources and approved proposal match the retained selection.

## [2.9.0] - 2026-12-01

- Compose a third edition from two sibling corrections. The operator can resolve individual fields, review every selected claim, and prepare passage packets for ordinary strict publication. See [reconciling two corrections](docs/RECONCILIATION.md).

## [2.8.0] - 2026-12-01

- Add [sibling correction review](docs/SIBLING-CORRECTIONS.md). Recipients can compare two notices from a common predecessor, see conflicts and agreements field by field, and restore their selected successor from a verified report.

## [2.7.0] - 2026-12-01

- Add [offline catch-up across accepted corrections](docs/CATCH-UP.md). A returning recipient can inspect each verified step, including temporary project changes, and restore a target reader atomically from a saved predecessor.

## [2.6.0] - 2026-12-01

- Add [verified packet comparison](docs/PACKET-CHANGES.md) for a project marked packet-only in a correction notice. Recipients can inspect changes to individual claim assessments and citation relationships, verify them against original README bytes, and independently replay a saved report.

## [2.5.0] - 2026-12-01

- Add a [recipient correction workflow](docs/CORRECTIONS.md). It compares two independently pinned handoffs with their original editions, identifies changed claims and evidence, and applies an accepted notice to a verified predecessor reader.

## [2.4.0] - 2026-11-30

- Add a [detached recipient handoff](docs/RECIPIENT.md) to strict publication. A recipient can restore the exact HTML from a pinned bundle, verify a saved copy, and check each historical README and cited range against independent local Git objects.

## [2.3.0] - 2026-11-30

- Add an opt-in [evidence-backed publication gate](docs/PUBLICATION.md). It checks the approved edition and all pinned source packets before emitting a deterministic offline reader. Each summary part needs supporting evidence. Maintainer assessments retain their partial or uncited status. Existing edition and passage workflows keep their formats.

## [2.2.0] - 2026-11-30

- Renew passage evidence across independently pinned editions and sources. Inspect exact relocations, ambiguous or missing matches, and changed claims. Explicit review decisions produce a replayable receipt and a standard 2.1 packet. See [source renewal](docs/RENEWAL.md).

## [2.1.0] - 2026-11-30

- Add portable passage reviews for published catalog claims. Offline readers verify exact source bytes and distinguish fully supported, partial and uncited claim parts. Existing editions and retained digests remain valid. See [passage verification](docs/PASSAGES.md).

## [2.0.0] - 2026-11-30

- Add reviewed public evidence editions, a maintenance queue, reproducible offline readers and digest-checked archive comparison. See [the edition workflow](docs/EDITIONS.md) for migration and the build gate.

- Refresh `public-inventory.json` from the public repository search retrieved on 2026-11-27 (18 public non-fork repositories). `blitz` is public again, so it moves from `privateEntries` into the repository list. `DelayedBuy` and `Vision` are new public repositories that have no catalog entry; each is recorded as an explicit exclusion until it is assessed. No catalog entry or pin changes.
- Fix `node cli.mjs --help COMMAND`, which exited 1 with "Help accepts at most one command". It now prints the same usage line as `help COMMAND` and `COMMAND --help`.
- `node scripts/inventory-check.mjs --help` prints the usage line and exits 0. It used to open `--help` as a snapshot file and report a missing input. Any other option is a usage error that is not echoed.

- Replace the Stable Desk tile with a Cold Read tile that links to the new public `cold-read` repository. The tile shows a document in a glass chamber read by three orbiting lenses; one beam turns red on the flawed line. Stable Desk stays in the project index and the catalog.
- Register `cold-read` in the pinned public catalog and inventory, add it to the project index, and add its star to the constellation in light, dark and mobile variants (fourteen to fifteen catalogued projects). The catalog `assessedOn` moves to 2026-11-26, the date of this entry; every other entry keeps its own `lastAudited`. Tests that pin the project count move from 17 to 18.

- Add a downloadable, offline 3D map of the discovery CLI, with module links, directed import neighborhoods, shortest paths from the entry point and JSON exports. The static table and command-line query use the same parsed source.
- Find related projects by shared tasks and pinned sources with `related PROJECT-ID`. Review a module change from the terminal with transitive importer paths, shortest routes between two files and an external-module inventory.
- Correct CLI help and discovery instructions to describe the existing case-insensitive substring search.

- Next catalog patch: compute all replacement facet counts from a single text search. The offline CLI keeps its original output contract, including counts for unselected alternatives and zero-result choices. Release gate: compare every count against an independent saved-query run and confirm each searchable summary is read at most once. No catalog or profile claims change.

- Handoffs label private and unlisted sources using the saved public inventory. Selections containing only explicitly public sources keep their previous digests.

- Add optional `plan --alternatives` reporting for equally small, equally covering project groups. It counts every tie and shows the first five with their individual task gaps.

- Add `resilience QUERY.json TASKS.json`, an offline single-project-removal review that distinguishes existing gaps, unique task sources and overlapping declared coverage without claiming runtime failover or interchangeability.

- Redesign the profile README around a 3D hero and a grid of linked 3D project tiles. The hero shows a gimbal whose three rails turn around a core that never moves, beside the profile line, focus, stack and links; a stacked variant serves narrow screens. Six tiles (Blitz, Gauntlet Verify, Stable Desk, Consequence Rail, Decision Labs, Agent Team OS) each show the project's own mechanism as a small 3D loop. The scenes are rendered offline with three.js and embedded as animated WebP; every word stays vector text in subset JetBrains Mono and Inter (SIL OFL 1.1). Under reduced motion each artwork shows a still frame.
- Move the constellation and the Scout line into the collapsed project index, and keep the worked example links and the synthetic-cases note under the tiles.
- Remove the banner and the four Selected work cards in light, dark and mobile variants (18 files), which the new hero and tiles replace. The artwork test now expects 12 files, and the link-check fixtures point at the constellation instead of the removed banner.
- Register Blitz in the pinned public catalog and inventory, feature it first in Selected work, and update the constellation and catalog counts.
- Give Blitz a project card in light, dark and mobile variants, matching the existing three cards.
- Add a fourth constellation group, Speed launches, above the other three. Blitz is its only star, drawn in red with a launch trail and a red spark where the other groups run green, and leaves its node in the Decision tools cluster. The tagline names the new group. The animation stops under reduced motion.
- Feature Gauntlet Verify and Agent Team OS in Selected work in place of MandateBound and Hermes Parallel Follow-ups, with new cards in light, dark and mobile variants. MandateBound and Hermes Parallel Follow-ups move into the project index in place of Agent Team, and their card artwork is removed.
- Draw the Blitz card's stars and rules in the constellation's red, keeping every text colour.
- Retitle the Gauntlet Verify card tagline to "Eval the evals, two modes".
- Drop the upstream link and fork wording from the Gauntlet Verify card and its alt text; GitHub marks the repository as a fork and the repository keeps its own attribution.
- Add Scout, the private repository, beside Blitz in the Speed launches group, with a README line and an alt text that name Scout alongside the fourteen catalogued projects.
- Connect Scout and Blitz in the constellation with matching red stars, and record the connection in the artwork's accessible name.
- Add a subtle red shooting star that travels from Blitz to Scout in the constellation. The animation stops under reduced motion.
- Refresh the catalog assessment to 2026-10-30: re-pin the thirteen owned public projects to their current `main` revisions after reviewing the changes since each earlier pin, and set their `lastAudited` to the same date. Blitz and the three historical forks keep their earlier pins. Regenerate `docs/CATALOG.md`.
- Add an optional `privateEntries` list to `public-inventory.json`. It names owned catalog projects that the owner keeps while their repository is private, each with a public reason, so the coverage check no longer reports them absent. The check flags a private entry that appears in the public snapshot again. Snapshots without the field validate as before.
- Refresh `public-inventory.json` to 2026-10-30 from the public repository search, which returned 14 of 14 results. Blitz is private, so it moves from `repositories` to `privateEntries`.
- Replace "No license selected" in the stable-desk boundary with the repository's stated terms: all rights reserved, public for reading only, no reuse permission granted.
- `node scripts/version-check.mjs --tag vX.Y.Z` now fails when the `## [X.Y.Z]` section is empty, and `--notes` exits 1 instead of printing a blank line, so the release workflow can no longer publish a GitHub Release with empty notes. An empty `[Unreleased]` section stays valid.
- `node cli.mjs validate` prints `Valid catalog: 17 projects (14 owned, 3 forks)` instead of `17 public projects`, because an owned entry can be catalogued while its repository is private.
- The README's Stable Desk line now states the same terms as its catalog boundary (all rights reserved, public for reading only, no reuse permission granted) instead of the retired "No license has been selected" wording, and a profile test keeps README licence statements bound to the catalog.
- `node scripts/diff.mjs BEFORE.json AFTER.json --values` reviews a catalog update in place: every changed field prints its before and after value (`(absent)` for a side without it), each re-pin prints a `review:` compare link from the old to the new revision (an id casing fix that keeps the revision prints the moved README links and no compare link), metadata changes print both values, and added or removed projects print their summary, boundary and assessed README. `--json --values` adds the same detail as optional fields (`values`, `review`, `metadataValues`, `addedProjects`, `removedProjects`). Flags may come in either order. Without `--values` the text and JSON output are byte-identical to 1.0.0.
- `node cli.mjs search` adds hints without changing its results. A word that finds no project gets up to three close catalog terms with their match counts (`search payments` suggests `payment`), and a word that names a runtime, category, privacy or task value gets the filter that would change the result (`search python` points to `list --runtime python`, which matches 10 projects where the text search finds 1; with other words left, the hint says to replace the word with the filter). Every count keeps all the other words and filters. `--json` adds a `hints` array only when there are hints, each filter hint naming the `command` (`list` or `search`) that reaches its count, and `diagnose` adds `textSuggestions` for a saved query's text. Matching stays exact, exit codes are unchanged, and only plain words are echoed.
- Each catalog entry's own audit date is now visible where readers choose a project. `node cli.mjs freshness` adds a `projects` array with every entry's `lastAudited`, age in days and status (`within-threshold`, `stale`, `future-assessment` or `unrecorded`) against the same date and inclusive threshold; the catalog-wide fields are unchanged. Human `show` prints `Last audited:`, `compare` adds a `lastAudited` row, and `docs/CATALOG.md` ends each entry's line with its last audit date, since four entries (three historical forks and one owned entry) were last audited before the 30-10-2026 assessment.
- The link check (`node scripts/links.mjs`, part of `npm run check`) now checks heading anchors: a `#fragment` on the same file or on a local Markdown file must name one of its ATX or setext headings, slugged and numbered as GitHub does (a code span counts as its literal text, and headings inside block quotes and list items count too), or an explicit HTML `id` or `name`. Fragments on other file types, GitHub line anchors, `?plain=1` links and external pages are not checked. `checkLinks` takes an optional fourth argument, a per-run anchor cache.
- A new test binds pinned source citations in the hand-written docs to the catalog: a `blob` or `tree` link pinned to a catalogued EauDoon project, including one that ends at the revision, must use that project's catalog revision. It caught the connect.md middleware link in `docs/DISCOVERY.md`, which still cited 7c3fae2 "at the same revision" as the assessed README after the catalog moved to aa26a9a; the link now cites aa26a9a, where the middleware file is unchanged.
- `node scripts/inventory-build.mjs --output NEW.json PAGE.json [...]` turns saved GitHub repository search pages (one response per file, or a `gh api --paginate --slurp` array) into a candidate `public-inventory.json` in the checked-in format, carrying exclusions and private entries from the base snapshot. It makes no network call and rejects the whole build, writing nothing, when a page is incomplete, the pages disagree on `total_count`, the total exceeds the 1,000 results the search can return, a repository is missing, or any item is not explicitly public, non-fork, owned and archive-flagged. It prints the added, removed and archive-changed repositories, dropped exclusions, carried private entries and the coverage check's issues, and writes only to a new file. `docs/DISCOVERY.md` and `CONTRIBUTING.md` replace the hand refresh with it, and `docs/WORKFLOWS.md` points the complete snapshot format to `node scripts/inventory-check.mjs` rather than `cli.mjs inventory`.

## [1.0.0] - 2026-10-09

First versioned release. Earlier changes are kept below as dated
pre-versioning history.

### Added
- `stable-desk` is catalogued as an owned project (34949f0).
- `public-inventory.json` records a dated public non-fork inventory (retrieved
  2026-10-02) with explicit exclusions, and `scripts/inventory-check.mjs`
  compares the catalog against it. `npm run check` and `drift.yml` run the
  check, and `docs/DISCOVERY.md` documents the refresh procedure (34949f0).
- The profile shows a project constellation and three project cards
  (`mandatebound`, `decision-labs` and `hermes-parallel-followups`), each in
  light, dark and mobile variants. The constellation animation stops under
  `prefers-reduced-motion` (7a0783c, 0b6d85a).
- `npm run coverage` runs the test suite with coverage thresholds of 95%
  lines, 85% branches and 90% functions, and CI runs it on the Ubuntu and
  Node 24 job. New tests run the documented paths that no test reached: the
  human `show` output, the text report of `node scripts/diff.mjs`, the exit
  codes of `node scripts/inventory-check.mjs` on a snapshot dated today, and
  drift's empty-catalog issue.
- `test/profile.test.mjs` binds the profile README to `catalog.json`: every
  owned project must be linked from the project index, every linked EauDoon
  repository must be catalogued or an explicit inventory exclusion, the
  constellation's alt text, `aria-label` and `<title>` must state the number
  of owned projects in words, and the fork contribution section may link
  only catalogued forks.
- `node cli.mjs --version` prints the version from `package.json`, the only
  version source, without reading a catalog; help shows the same version.
  `lib/version.mjs` reads it and checks it against the SemVer 2.0.0 grammar.
  Receipts, handoffs and exports are unchanged, so retained digests stay
  valid.
- The package is packable: `package.json` gains `license`, `repository`,
  `homepage`, `bugs`, an `eaudoon-catalog` bin and a `files` list limited to
  the CLI, `lib/`, `scripts/`, the catalog and inventory data, `docs/` and
  this changelog, so profile artwork, audits and tests stay out. `cli.mjs`
  starts with a `#!/usr/bin/env node` line. CI runs `npm pack --dry-run`.
  Nothing is published to npm.
- `scripts/version-check.mjs`, run by `npm run check`, requires that the
  `package.json` version, this changelog and, with `--tag`, a release tag
  agree; `--notes` prints one release's section. A new release workflow turns
  a pushed `vX.Y.Z` tag on `main` into a GitHub Release with those notes, the
  `npm pack` tarball and `SHA256SUMS`, and a manual run dry-runs the same
  steps. `CONTRIBUTING.md` documents the versioning policy and release steps,
  and the pull request checklist asks for a changelog entry and an untouched
  version.

### Changed
- The profile README restores the original banner, simplifies the
  introduction, and adds the constellation and a collapsible project index
  (95f7fe9, 7a0783c).
- Profile artwork font sizes are reduced by one-third and the typography is
  rebalanced (a81671b, 0b6d85a).
- `docs/CATALOG.md` lists owned projects and forks in separate tables
  (34949f0).
- Twelve owned project source pins and the `connect.md` middleware citation in
  `docs/DISCOVERY.md` are refreshed to reviewed revisions (50cc726).
- `agent-team-os` is re-assessed against its slimmed README: its summary,
  boundary, `lastAudited` and source pin (`8ea8789`) are updated, and
  `catalog.json` `assessedOn` moves to 2026-10-04 (24f6ace).
- `SECURITY.md` scope describes the offline CLI and lists parser,
  path-handling, resource-limit and output-overwrite bugs as in scope
  (34949f0).
- `CONTRIBUTING.md` records the portfolio license and copyright policy, and the
  `LICENSE` copyright holder is normalised to match it (8f4333a).
- `.gitattributes` pins LF line endings for every text file whatever
  `core.autocrlf` says, and `.gitignore` covers local and CI scratch output.
  The UTF-8 guard reads the files git tracks instead of every file on disk,
  so an untracked UTF-16 `drift-report.json` no longer fails `npm test`, and
  a new test fails on any file committed with CRLF line endings.
- CI runs on the Node 24 majors of `actions/checkout` (v7.0.1),
  `actions/setup-node` (v7.0.0) and `actions/upload-artifact` (v7.0.1), still
  pinned by commit SHA, so jobs no longer warn about the deprecated Node 20
  action runtime. A newer push to a pull request cancels its superseded runs;
  runs on `main` are never cancelled. `drift.yml` watches the same paths on
  push and pull request, including all of `lib/` and the workflow itself, and
  writes `drift-report.json` through bash on every OS. Dependabot proposes one
  grouped weekly update to the action pins.
- `node scripts/drift.mjs` usage errors exit 2 instead of 1 and print the
  usage line: an unknown argument, an option with no value, and a repeated
  option. An invalid `--today` or `--max-age-days` value still exits 1.
  `--help` prints the usage line and exits 0. `docs/DISCOVERY.md` and
  `CONTRIBUTING.md` state that the drift and inventory checks compare UTC
  calendar dates.
- The profile banner honours `prefers-reduced-motion`: the sweep, the pulse
  ring and the pulsing dot are hidden and a static dot is shown, while default
  motion is unchanged. Its footer meets WCAG AA contrast (light 2.58:1 to
  4.97:1, dark 3.93:1 to 5.39:1), and both variants carry a `<title>` equal to
  their `aria-label`, like the other artworks. A new test pins the accessible
  name, title, reduced-motion handling, text contrast and dark/light text
  parity of every `assets/*.svg`.

### Removed
- The `EauDoon` profile entry in `catalog.json`. The profile is presentation
  infrastructure, not a project, and is now an exclusion in
  `public-inventory.json` (34949f0).

### Fixed
- `node scripts/drift.mjs` rejects an `assessedOn` later than the reference
  date in both text and JSON modes. A future-dated assessment previously
  skipped the age check (50cc726).
- The link checker skips fenced code blocks, inline code spans, HTML comments
  and GitHub footnote definitions, none of which GitHub renders as a link. A
  documentation example such as `[x](not-a-real-file.md)` in a code block, or
  any footnote, previously failed `npm run check`. A query string is ignored
  when resolving a local target, so `docs/CATALOG.md?plain=1` is no longer
  reported missing. `CONTRIBUTING.md` now describes the full scope.
- `node scripts/drift.mjs --today YYYY-MM-DD` without a mode runs the check,
  as the usage line always promised; it previously exited with the usage
  line. `--today` with no value reports a missing value instead of an unknown
  argument, and a repeated option is rejected instead of the last value
  silently winning.
- `node scripts/drift.mjs` no longer echoes an unknown argument, so a terminal
  escape sequence in an argument cannot reach stderr.
- Public inventory exclusion reasons reject Unicode line and paragraph
  separators, as catalog text already did.
- Two drift tests passed only until 45 days after their fixture's
  `assessedOn` and would have failed `npm test` from 2026-11-08. They now pin
  the reference date.
- `node cli.mjs help COMMAND` no longer prints a trailing space after a
  command that takes no arguments, and `Invalid --task. Choose:` lists tasks
  in the same case-insensitive order as `tasks` and facets instead of catalog
  insertion order.

### Security
- The link checker reads HTML `href`, `src` and `srcset` attributes in any
  letter case and with double, single or no quotes. A credentialed or
  `javascript:` link in a single-quoted or uppercase `HREF` attribute, and an
  unquoted or empty `src`, previously passed unchecked in the raw-HTML profile
  README. Each `srcset` candidate is checked separately, so a valid
  `1x, 2x` list is no longer reported missing, and `data-src` attributes or
  prose that mentions an `href` outside a tag are no longer read as links.
- `SECURITY.md` sent reporters to a Security tab button that does not exist
  while private vulnerability reporting is off. It now links the private
  advisory form directly and gives a concrete fallback that carries no
  details: a public `Security contact request` issue, answered with a private
  channel. It states that the latest release and `main` are supported and
  asks for `node cli.mjs --version`. The bug and feature issue templates gain
  the front matter GitHub needs to list them, and the issue chooser links the
  security policy so vulnerabilities are steered away from public issues.

## 2026-09-29 (pre-versioning)

### Added
- `gauntlet-verify` is catalogued. The repository is featured in the profile
  README but had no `catalog.json` entry, so it was absent from every generated
  view. Classification is taken from the repository itself: a Claude skill
  (`.claude/skills/gauntlet-verify`) with `node` and `python` tooling in
  `evals/` and `scripts/`, forked from `robonuggets/gauntlet-loop`, and pinned
  to README revision `4c0f066`. The `boundary` records the documented limits:
  isolated subagents, a browser or screenshot tool and web access are required,
  one full-formation round cost about 325k subagent tokens when measured, and
  enabling it alongside upstream `gauntlet-loop` can make both answer the same
  request.

### Changed
- `catalog.json` `assessedOn` moves to `2026-09-29` and `lastAudited` is recorded
  for `connect.md`, `hermes-agent` and `hermes-parallel-followups`, which were
  the three entries without one. Each was re-checked against its live repository
  before the date was written, and all three descriptions still hold:
  `connect.md`'s README names the browser Markdown builder as the active
  product with the network routes as separately configured optional extras, and
  `hermes-parallel-followups` still documents exactly one supported upstream
  snapshot. `drift.mjs` rejects a `lastAudited` newer than `assessedOn`, so the
  two dates had to move together.

### Fixed
- The drift test that asserts the report names entries with no `lastAudited` now
  holds in both directions. It compared the report against an empty string when
  the catalog had no gaps, while the report omits the line entirely, so `''`
  never equalled `undefined`. The report line is still checked exactly when gaps
  exist.

## 2026-09-18 (pre-versioning)

### Changed
- `node scripts/links.mjs` now checks every Markdown file in the repository
  instead of a fixed list of four. `CHANGELOG.md`, `CONTRIBUTING.md`,
  `SECURITY.md`, the issue and pull-request templates and the `audits/` notes
  are covered, and a new document is picked up without editing the script.
  `lib/links.mjs` exports the walk as `markdownFiles`.

### Fixed
- Importing `scripts/diff.mjs` no longer runs the snapshot review. Loading the module parsed `process.argv`, printed a usage error, and set a failing exit code. `node scripts/diff.mjs` is unchanged.
- Drift audit dates must be real calendar dates. `2026-02-31` counted toward `projectsWithAudit`, and the string `9999` was reported as newer than `assessedOn` because it sorts later.
- `node scripts/drift.mjs --max-age-days` accepts only a plain decimal integer from 1 to 36500. `45.0`, `0x2d`, `045`, `+45`, and `1e2` were coerced by `Number` and could exit 0.
- `detectDrift` rejects a maximum age that is not a safe positive integer up to 36500 days. `0`, a fraction, and `1e21` previously became the 45-day default or disabled the age check, so a stale catalog could be reported as fresh.
- Snapshot changed-field lists follow schema order. Reversing object keys listed `boundary` before `summary` for the same edit.
- Saved query filters sort values case-insensitively. `['Zebra', 'apple']` was stored as `Zebra` then `apple`, so two briefs for the same tags did not share a normalized order.
- Task indexes and facet lists use case-insensitive catalog order. Code-unit sort put `Zebra` before `apple` and `gate-actions`.
- Catalog task tags are unique case-insensitively, matching project ids. `reflect` and `Reflect` on one project validated as two tags, so search, shortlist, and the task index could treat one tag as two.
- The link checker reads CommonMark reference definitions, including a destination on the following line. `[id]: https://user:secret@github.com` was ignored, while the same URL in an inline link or autolink was rejected. Missing and out-of-scope reference targets are rejected too.
- The link checker skips spaces, tabs, and one line ending between `(` and an inline destination. `[catalog]( docs/CATALOG.md)` was reported as an empty destination, so the real target was never checked.
- Public inventory comparison lists absent and unassessed ids in catalog id
  order. Code-unit sort put `EauDoon` before `agent-action-stack`.
- The link checker reads autolinks. A credentialed `https` autolink was
  accepted, while the same URL written as a Markdown link was rejected.
  Non-`https` autolinks are unsupported, matching inline links.
- Catalog `summary`, `boundary`, and `assessment`, and saved query text, reject
  Unicode line and paragraph separators. U+2028 in a summary validated and was
  copied into a catalog-guide table cell. Newlines were already rejected.
- Snapshot added, removed, and changed ids use the catalog's case-insensitive
  id order. Code-unit sort listed `EauDoon` before `agent-action-stack`.
- The drift detector treats project ids as case-insensitive. `Fixture-A` and
  `fixture-a` were not reported as duplicates, even though search, diff, and
  validation treat that pair as one id.
- Importing `scripts/drift.mjs` no longer runs the drift check. Loading the
  module parsed `process.argv`, printed a report, and would set a failing exit
  code once `assessedOn` aged past the limit. `node scripts/drift.mjs` is
  unchanged.
- The UTF-8 guard now checks `LICENSE`. The walk compared file extensions to
  the string `LICENSE`, so the extensionless license was never read and a
  UTF-16 copy would have passed.
- Page cursors use the catalog receipt identity. Reordering projects or object
  keys invalidated `next` even though the page contents were unchanged. A real
  content change still invalidates the cursor.
- The link checker reads CommonMark inline destinations. An angle-bracket
  destination was checked as a literal filename, so a link to an existing file
  was reported missing. A destination followed by a title was ignored, and an
  empty destination was accepted.
- A whitespace-only `search` or saved-query `text` is rejected. Spaces, a
  non-breaking space, or a line separator previously trimmed to no words and
  matched every project with exit code 0. An omitted or empty query text is
  still an unconstrained brief.
- `node scripts/drift.mjs --today` rejects a value that is not a real
  `YYYY-MM-DD` date. `not-a-date` and `2026-02-31` previously skipped the age
  check and printed `no drift detected.`
- `node scripts/diff.mjs` and `cli.mjs impact` now report a change to
  `portfolioWavesCompleted` or `schemaVersion`. Previously only `assessedOn`
  and `assessment` were compared, so a completed portfolio wave could be added,
  removed, or reordered and the review still said metadata was unchanged.
- `lib/catalog.mjs` now rejects `summary`, `boundary` and `assessment` values
  that are only whitespace. They previously validated and rendered as an empty
  Purpose cell and an empty Limit paragraph in `docs/CATALOG.md`.
- An argument beginning with a single `-` is now rejected as `Unknown option`
  instead of being treated as a search word or project id. `node cli.mjs search
  -jsno` previously printed `No projects match.` and exited 0.
- `node scripts/diff.mjs` and `cli.mjs impact` now report a field that was
  dropped from a retained project. Previously only fields still present in the
  newer snapshot were compared, so a deleted `source` pin, `boundary` or
  `lastAudited` value was reported as "no change".
- A UTF-16 catalog is now rejected as an encoding fault instead of being
  reported as `Invalid JSON input`. UTF-16LE bytes decode as valid UTF-8 (NUL is
  a legal code point), so only a UTF-16 file carrying a BOM was previously
  recognised.

### Added
- `node scripts/drift.mjs --check` reports per-project audit coverage
  (`audited=12/15`) and names the entries with no `lastAudited` date. The
  `--json` report already carried `projectsWithAudit`; the human-readable
  summary line did not, so the gap was invisible outside the artifact.
- `SECURITY.md` describing the private vulnerability reporting flow for this
  static profile repository.

### Changed
- `package.json` `private` flag flipped from `true` to `false` so the
  provenance catalog is publishable.

## 2026-09-11 (pre-versioning) - Catalog refreshed against reviewed public releases

### Changed
- Catalog `assessedOn` set to 2026-09-11.
- All project entries refreshed to source-bound revision pins against reviewed
  public releases (commit 268fd5e).
- MandateBound operator validation repair pinned to its final reviewed revision
  (commit 3ca28c0).

## 2026-09-10 (pre-versioning) - Catalog reconciled with reviewed product releases

### Changed
- Catalog reconciled with reviewed product releases; site rendering and search
  fixes pinned to reviewed revisions (commits 02bacae, 068c9e5).

### Added
- Public inventory snapshot comparison and discoverable project reconciliation
  (commit b6c8687).

## 2026-09-09 (pre-versioning) - Initial provenance-pinned public project catalog

### Added
- First version of `catalog.json` with 15 provenance-pinned entries
  (commit f478959). The following projects were introduced in this release:
  - `agent-action-stack`
  - `agent-team-os`
  - `connect.md`
  - `consequence-rail`
  - `constitutional-agent-testbench`
  - `crypto-research-desk`
  - `decision-labs`
  - `EauDoon`
  - `hermes-agent`
  - `hermes-parallel-followups`
  - `llms-txt-personal-site`
  - `mandatebound`
  - `operator-labs`
  - `reflection-engine`
  - `unconventional-moves`

## Notes

- Dates prior to 2026-09-09 cover pre-catalog portfolio and profile work that
  pre-dated the provenance catalog. See `git log` for the full history.
- This changelog tracks the catalog and repository metadata. It does not
  release-version the projects listed in `catalog.json`; those projects track
  their own changes in their own repositories.

[Unreleased]: https://github.com/EauDoon/EauDoon/compare/v2.10.0...HEAD
[2.10.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.10.0
[2.9.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.9.0
[2.8.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.8.0
[2.7.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.7.0
[2.6.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.6.0
[2.5.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.5.0
[2.4.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.4.0
[2.3.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.3.0
[2.2.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.2.0
[2.1.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.1.0
[2.0.0]: https://github.com/EauDoon/EauDoon/releases/tag/v2.0.0
[1.0.0]: https://github.com/EauDoon/EauDoon/releases/tag/v1.0.0
