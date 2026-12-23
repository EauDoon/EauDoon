# Repeatable project discovery

These offline commands print JSON for inspection or redirection. They never query accounts or run a project. All input files use UTF-8 JSON, reject duplicate object members and share the regular-file 1 MiB limit. Existing discovery commands are unchanged.

Use `node cli.mjs help export`, `node cli.mjs --help export` or `node cli.mjs export --help` for a command's argument order. Command help performs no catalog reads or output writes, so it remains available when a supplied snapshot is missing or invalid.

Malformed JSON errors do not echo source text. Output artifacts may include the normalized query you supplied, so review them before sharing.

JSON object and array nesting is limited to 64 levels before any digest or workflow processing. Brackets inside strings do not count. This applies to every supplied snapshot, query, receipt and handoff packet.

Prefix any command with `--catalog SNAPSHOT.json` to use a previously saved, validated catalog instead of this checkout's catalog. For example, `node cli.mjs --catalog SNAPSHOT.json receipt` reproduces that snapshot's receipt. Relative input and output paths resolve from your working directory. This reads supplied files only; it never retrieves source repositories. The `impact` command still uses its two explicit snapshots.

## Compare a public inventory

`node cli.mjs inventory PUBLIC-INVENTORY.json` compares a supplied public-only snapshot with the assessed catalog. It lists catalog entries absent from that snapshot and public ids that need assessment. It never infers why a name is absent or changes the catalog.

Input shape: `{"owner":"EauDoon","repositories":[{"id":"example-project","public":true}]}`. Every row must explicitly be public. Supply a complete public-only inventory for a complete comparison; the tool does not authenticate its completeness or truth. Keep your source inventory outside the repository. Do not supply private records.

The checked-in [public-inventory.json](../public-inventory.json) and candidates from `node scripts/inventory-build.mjs` use the complete snapshot format, with retrieval date, source, archive flags, exclusions and private entries. Check those with `node scripts/inventory-check.mjs FILE`, not with this command, which takes only the minimal shape above. See [the refresh procedure](DISCOVERY.md#check-public-inventory-coverage) for building a candidate from saved search pages.

## Save a discovery brief

`node cli.mjs save-query NEW-QUERY.json synthetic payment --runtime python` saves the same search and single-value filters used interactively as a normalized brief. Omit words and filters to save an unconstrained brief. It validates before writing, never replaces a file, and returns the saved query for review. The saved brief works with query, facets, page, plan, export and handoff.

To include Python or browser projects, keep only non-forks and omit two known projects, run the following command.

```sh
node cli.mjs save-query review.json --runtime python --runtime browser --fork no --exclude stable-desk --exclude EauDoon/crypto-research-desk
```

Repeat a filter to allow any of its values. Different filters still intersect. Repeat `--exclude` once per project, using an ID or link accepted by `show`. The command resolves each exclusion against the selected catalog and stores its ID. Unknown projects, duplicate IDs and duplicate filter values stop the save before writing. Interactive `list` and `search` still take one value per filter.

`node cli.mjs query docs/examples/local-evidence.query.json` runs a reusable query. Copy [the example](examples/local-evidence.query.json) outside the repository to adapt it. A query requires `version: 1`; optional `text`, `filters` and `exclude` default to empty. Text uses the same all-words search and accepts up to 256 Unicode code points.

Filters accept arrays: `runtime`, `category`, `privacy`, `task`, and `fork` (`yes`/`no`). Values within one field are alternatives (OR); different fields intersect (AND). Empty arrays impose no constraint. `exclude` removes exact ids case-insensitively, even if an id is absent from the current snapshot. Unknown fields, unsupported values and duplicate values fail. Results echo the normalized brief so exclusions and selection logic remain inspectable.

## Evaluate a set of briefs

`node cli.mjs batch BRIEFS.json` evaluates 1 to 20 named briefs against one catalog. Input: `{"version":1,"queries":[{"id":"payments","query":{"version":1,"text":"synthetic payment"}}]}`. Ids must be unique case-insensitively. All briefs validate before any result is printed. Output preserves input brief order, each normalized query and digest, stable matching ids, empty-result count and the catalog digest. An empty result is valid and explicit; malformed entries fail the entire request. Nothing is saved or run.

When you need one example per brief, run `node cli.mjs batch BRIEFS.json --minimum`. It finds the smallest set of projects that gives each nonempty brief at least one match. For example, one project matching both a replay brief and a policy brief can cover both. Each match still respects that brief’s exclusions. Ties go to the first list in case-insensitive project ID order.

Compare `candidateCount` (all distinct matches) with `projectCount` (your reading list). The `briefs` totals still count all matches. Each selected project lists the briefs it covers, its pinned source and its limits. Check `emptyBriefs` for requests that no selected project could satisfy. If all briefs are empty, the list is empty too. A short list says nothing about project quality or compatibility.

Use `node cli.mjs batch BRIEFS.json --by-project` to review each matching project once. Each project lists its matching brief ids in input order, its pinned source and its stated limits. A project excluded by one brief can still appear under another. Projects are sorted by id. Check `emptyBriefs` for briefs without any matches, and compare the digest and total in `briefs` with the ordinary batch report. `projectCount` counts distinct projects across the batch.

Use `node cli.mjs batch BRIEFS.json --distinct` for a reading assignment where each project can be used once. The command matches as many briefs as possible. It considers briefs in file order and projects in catalog ID order. A later brief may move an earlier one to a different project without leaving it unmatched. Each assignment keeps its source and limits. Check `unassigned` for briefs that competed for the same projects and `emptyBriefs` for searches that returned nothing.

Use `node cli.mjs batch BRIEFS.json --capacity 2` when one source may serve two briefs. Choose a whole number from 1 to 20. The assignment maximizes the number of matched briefs within that limit. It can move a flexible brief to another eligible source to make room for a narrower one. A limit of one gives the same result as `--distinct`.

Run `node cli.mjs batch BRIEFS.json --capacity auto` to find the smallest limit that assigns every nonempty brief. The result includes an assignment at that capacity. If the limit exceeds one, `lowerLimit` shows which briefs compete for too few slots at the next lower limit. An entirely empty batch of results has no capacity requirement and returns `null`.

For an existing one-use plan, run `node cli.mjs batch BRIEFS.json --fallbacks`. Each trial removes one assigned project from the original distinct plan. A successful trial lists the fewest moves needed to keep every assigned brief covered. Replace the listed assignments together and leave other readers in place. For example, if the first reader can use A or B and the second can use B or C, losing A can move the first to B and the second to C. If recovery fails, `blockedBriefs` lists the group with too few alternatives. Empty and previously unassigned briefs stay separate. Trials are independent and cannot be combined.

If several readers share a project, run `node cli.mjs batch BRIEFS.json --capacity 2 --fallbacks` with the same limit as the original plan. For limits above one, each trial removes an entire project and tries to place **all** its readers while keeping the other assigned briefs covered. On success, apply the listed moves together. The plan respects the limit and may rearrange more readers than strictly necessary. On failure, check `shortfall` for the number of readers left out and `conflicts` for the groups with too few slots. There are no partial moves. Empty and waiting briefs stay separate.

Run `node cli.mjs batch BRIEFS.json --conflicts` to find the groups competing for too few projects. Each group lists the affected briefs, all their eligible sources, the available slots and the shortfall. Empty searches stay separate. For example, two briefs limited to the same source compete for one slot even if a third brief can move to another project. Append `--conflicts` after `--capacity 2` to see which groups still need another option when each source can serve two briefs.

Use `node cli.mjs batch BRIEFS.json --overlap` to spot redundant searches before distributing the list. Each nonempty intersection lists both brief IDs and the shared projects. A pair can match the same projects, one side can be a strict subset of the other, or the overlap can be partial. Results describe this snapshot only. Empty briefs are listed separately.

## See available filter choices

`node cli.mjs facets QUERY.json` shows query-specific counts for runtimes, categories, privacy labels, task tags and fork status, including zero-count choices. Each count means replacing that field with the named value while preserving all other filters, text and exclusions. A selected flag records the current brief; the command does not change it. Counts describe catalog matches, not compatibility or quality.

When a brief already accepts several values, run `node cli.mjs facets docs/examples/local-evidence.query.json --toggle` before editing. Each count now predicts the total after adding or removing just that choice. A project matching both Node and Python stays in the results when you remove Python. Removing the last choice clears the field. Adding the first choice narrows an unrestricted field. At 20 choices the remaining options show `action: "limit"` and a null count. Other fields, text and exclusions stay in force.

A count can stay the same while the projects change. Run `node cli.mjs facets QUERY.json --preview runtime node` to see the IDs in `preview.added` and `preview.removed` alongside the resulting normalized query. This replaces the runtime filter. Put `--toggle` before `--preview` to add or remove just one value. The saved file stays unchanged.

## Read results a page at a time

`node cli.mjs page QUERY.json 5` returns up to five projects in stable id order, total count and `next`/`previous` cursors. Pass the returned cursor as the third argument to move pages. Sizes from 1 to 100 are accepted. A cursor is tied to the exact catalog content, normalized brief and page size; changing any of those requires starting again. Cursors are navigation hints, not signatures or authorization tokens. No result state is stored on disk.

If you know a project in the selection, use `node cli.mjs page QUERY.json 5 --locate mandatebound` to open its page directly. The command also accepts a repository link and preserves the usual page boundaries and both navigation directions. A project outside the brief gives exit 1. Use either a cursor or `--locate` in a single request.

## Find alternatives within a brief

Use `node cli.mjs related consequence-rail --query docs/examples/local-evidence.query.json` to see which other projects in your selection declare the same tasks. The project you name stays outside the alternatives, even when your brief includes it. You can also name a project you excluded. Check `completeMatches` for individual projects that share all its tasks. Check `uncoveredTasks` for tasks absent even across all alternatives combined. In this example other projects declare replay-evidence, but none declares gate-actions. Read the pinned sources before deciding whether one project could replace another.

## Find complementary projects

Run `node cli.mjs shortlist replay-evidence gate-actions --query docs/examples/local-evidence.query.json` to rank individual projects within a saved brief. The brief applies its text, filter alternatives and exclusions. Use either a brief or interactive filters. Add `--json` to see the normalized brief alongside the matches. Tasks come from the full catalog, so a task missing from every selected project can still appear as a gap. Projects covering none of the requested tasks stay off the shortlist.

`node cli.mjs coverage QUERY.json TASKS.json` shows every selected project's declared coverage of your requested tasks before choosing a combination. It accepts the same 1 to 10 known task ids as `plan`, retains requested task order, and lists each task's matching project ids and missing tasks. Selected source links and boundaries remain available for review. At most 100 projects are accepted; empty selections explicitly leave every task uncovered. This matrix does not establish that projects integrate.

`node cli.mjs plan QUERY.json docs/examples/evidence.tasks.json 3` searches combinations of up to three matching projects for the [requested task set](examples/evidence.tasks.json). It prefers the most declared task coverage, then fewer projects, then stable id order. Missing tasks stay explicit. Unlike `shortlist`, it considers coverage across a group rather than ranking projects individually.

To build on a project you already reviewed, use `--include PROJECT` once per project. For example, `node cli.mjs plan docs/examples/local-evidence.query.json docs/examples/evidence.tasks.json 2 --include mandatebound --require gate-actions` chooses a second project that covers gate-actions. Included projects consume budget and stay in every alternative. Each must match the brief and cover a requested task. Repeating an ID, even via a repository link, fails. If requirements cannot fit, the reported minimum includes these reserved places.

Use `--require TASK` for each task the group must cover. For example, `node cli.mjs plan docs/examples/local-evidence.query.json docs/examples/evidence.tasks.json 2 --require validate-policy --alternatives` keeps only groups that cover `validate-policy`. Other projects in the group may supply different tasks. The command reports `requiredTasks` and `requirementsMet`. If no group fits the brief and project limit, it returns false for `requirementsMet`, no projects or alternatives, and all requested tasks as missing. Each required task must appear in the task file and can be required only once.

When no group qualifies, check `requirementGap` before changing the brief. For example, run `node cli.mjs plan docs/examples/local-evidence.query.json docs/examples/evidence.tasks.json 1 --require gate-actions --require validate-policy`. The two tasks need separate projects, so `minimumProjects` is 2. If that fits your budget, rerun with 2. A minimum above 4 exceeds the planner’s limit. The minimum covers only the required tasks.

If no candidate in your saved query covers a required task, `unavailableTasks` lists those tasks in requirement order and `minimumProjects` is `null`. Raising the limit alone cannot help. The planner keeps the query and project limit intact. Successful plans and plans without requirements omit `requirementGap`.

Use `--prefer TASK` when a task matters but can be deferred. The planner maximizes requested coverage, chooses the smallest group, then favors groups covering more preferred tasks before breaking ties by ID. Give each preferred task once and list it in the task file. Required tasks and included projects still take precedence. Alternatives, guarantees, membership counts and budget rows follow this ranking. Infeasible plans keep their original requirement diagnostics.

Use `--backups` to examine spare review slots after choosing the primary group. The report keeps that group fixed. It finds the fewest additional projects that give as many covered tasks as possible a second source within the same cap. Ties use project ID order. The report lists those extra IDs, tasks that already had two sources, tasks gaining a second source and tasks that would still have just one. Missing tasks remain separate. If no primary group qualifies, `backups` is null. Sharing a task label alone does not establish that two projects are interchangeable.

For a local example, put `{"tasks":["validate-policy","gate-actions","replay-evidence","review-evidence"]}` in `review.tasks.json`.

```sh
node cli.mjs plan docs/examples/local-evidence.query.json review.tasks.json 1 --prefer validate-policy
node cli.mjs plan docs/examples/local-evidence.query.json review.tasks.json 3 --backups
```

With one slot, `constitutional-agent-testbench` wins a tie on two covered tasks. With three slots, a primary pair covers all four tasks and `mandatebound` provides a second source for replay and review.

Append `--alternatives` to see whether id order broke a tie. `alternativeCount` counts other groups that cover as many requested tasks with as few projects as the chosen group; `alternatives` lists the first five in stable id order. Each includes project ids, covered tasks and missing tasks: two groups can tie on count but leave different gaps. Larger or lower-coverage groups do not count. Without the flag, the original output is unchanged.

Add **--budgets** to compare every limit up to the selected maximum, starting at one or the number of included projects, whichever is greater. Each row shows the best selection at that cap. Added and lost tasks compare it with the preceding row, starting with empty coverage. A larger cap may replace earlier projects and lose an individual task. A row with no eligible nonempty plan has feasible set to false.

Add **--guarantees** to classify tasks at the final limit across all equally optimal groups, including those outside the alternatives sample. Review tasks covered by every group, only some groups or none. If no eligible nonempty plan exists, the report returns null for this field. Both modes honor required tasks and included projects.

The search is bounded to 25 relevant candidates, 10 known tasks and a maximum of 1 to 4 projects. Narrow the query if too many candidates remain. This is catalog set coverage, not proof that packages integrate, are compatible, or are appropriate to deploy. No code is executed and no task is authorized by a plan.

Use `--members` to check which projects you would need to read regardless of how a tie breaks. For each relevant project, the report counts optimal groups that include it and flags projects in every optimum. This includes ties beyond the displayed alternatives. A null result means no group meets the requirements.

If the project limit is fixed, add `--relaxations` to a plan with required tasks. For an infeasible plan, each option lists a smallest set of requirements to defer and one group that covers the rest. The example group respects the query, fixed projects and cap. Ties prefer greater overall coverage, then fewer projects, then ID order. No requirements change automatically. An empty list means the plan already works or the brief has no relevant projects.

### Adjust a saved brief without changing its file

Use `node cli.mjs diagnose QUERY.json --at-least 3` when the current selection has too few choices. The report lists every way to reach the target by dropping the fewest conditions. The target can be 1 to 1,000. If already met, the original query is returned. If impossible, `target.choices` is empty and `target.maximum` shows how many projects remain after exclusions.

Use `node cli.mjs diagnose QUERY.json --simplify` to find the shortest forms that preserve exactly the same matching IDs on this snapshot. Inspect `equivalentQueries` before reusing one. A later catalog may produce different matches.

Both modes treat the entire text as one condition and each filter group as one. Explicit exclusions always stay in place. Every choice includes a complete query and its matching IDs, even beyond the near-miss display limit.

## Export a selection

`node cli.mjs export QUERY.json csv NEW-FILE.csv` writes the selected rows for a spreadsheet. `json` preserves the complete result and normalized query; `markdown` produces a shareable comparison table. Every format retains assessment provenance and project limits. CSV quotes every cell and prefixes formula-like leading characters with an apostrophe; spreadsheet import settings can still affect display.

The destination must not exist, its parent must already exist, and output is limited to 4 MiB. Existing files and symlinks are never replaced. The save-query, export and handoff commands stage and flush the complete file in the destination directory, then publish it with an exclusive hard link. The destination filesystem must support hard links. A write failure leaves the destination available for retry. If two writers use the same name, one complete file wins. An abrupt process stop can leave a private staging file named `.catalog-output-…` beside the destination. Review the output before sharing, especially query text that may contain your own context.

Use `ndjson` to consume an export one JSON record per line. The first record has `kind: "selection"`, assessment metadata, normalized query and total count. Each following `kind: "project"` record contains a complete `project`, including source and boundary. An empty selection still emits its metadata record. Generation is bounded in memory by the same catalog and output limits.

### Reuse a selection offline

~~~sh
node cli.mjs export QUERY.json catalog selected.json
node cli.mjs --catalog selected.json list --json
node cli.mjs --catalog selected.json receipt
~~~

The smaller catalog preserves each matched record, including source pins and limits, and the original assessment metadata. An empty selection cannot form a valid catalog. Keep the query separately if you want to repeat the selection. The selected snapshot does not change the public inventory or establish current source access.

### Audit tasks in a spreadsheet

~~~sh
node cli.mjs export QUERY.json task-audit task-coverage.csv
~~~

Each row lists a task from the input catalog, how many projects declare it before and after filtering, and the IDs still in scope. Filter the status column for **missing** to find gaps or **single** to find dependence on one match. A query returning no projects still gives a row for every task. The date and query fingerprint identify the assessment and selection. Inspect the selected catalog for project limits and pinned sources before drawing conclusions.

## Record the assessed catalog

`node cli.mjs freshness 2026-09-11 30` compares the catalog's declared assessment date with an explicit UTC calendar date and a maximum age from 0 to 36500 days. The threshold is inclusive. Output reports `within-threshold`, `stale`, or `future-assessment`, elapsed days and catalog digest. All three are successful reports with exit code 0; consumers choose their own acceptance policy. A `projects` array, in catalog id order, gives each entry's `lastAudited` date, its age in days and a status against the same date and inclusive threshold, or `unrecorded` with null age when the entry has no audit date. Entries can be last audited before the catalog assessment, so check the entries you intend to use. Entry ages describe when each catalog entry was last reviewed, not project maintenance. No local clock, network check or per-project maintenance claim is involved. Reusing the same snapshot and arguments reproduces the result.

For a focused review, use `node cli.mjs freshness 2026-12-01 7 --query docs/examples/local-evidence.query.json`. The top-level status and digest still describe the whole catalog. The project rows now follow the saved brief. Open the pinned sources in `reviewQueue` for entries older than seven days, missing a date or dated in the future. Only stale entries have a numeric `daysOverdue`. Entries exactly seven days old stay off the queue. Check `projects` to tell an empty selection from an up-to-date one.

`node cli.mjs receipt` prints a semantic SHA-256 receipt with the assessment date and every pinned source revision. Save its JSON and retain the digest separately if you need a substitution check. `node cli.mjs verify-receipt RECEIPT.json EXPECTED-DIGEST` verifies it against this checkout and the independently retained digest. Omitting the digest checks only consistency with this checkout and explicitly reports `independentlyPinned: false`.

The digest ignores object-key and project ordering; other array ordering remains significant. It binds summaries, limits, classifications and source revisions, not just project names. A matching receipt is not a signature, authentic source, live-availability check or endorsement. Editing both an unanchored catalog and its receipt can produce another internally consistent pair.

## Review how an update affects your brief

`node cli.mjs compare-queries BEFORE-QUERY.json AFTER-QUERY.json` reviews an edit to your requirements against one unchanged catalog. It reports changed text/filter/exclusion fields, both normalized briefs and digests, and entering, leaving and shared project ids in stable order. It never applies either brief or weakens exclusions. Use `impact` below when the catalog itself changes instead.

`node cli.mjs impact BEFORE.json AFTER.json QUERY.json` applies the same brief to two validated catalog snapshots. It reports entering, leaving and retained matches, changed fields within retained matches, metadata changes and both digests. A task present only in the older snapshot remains a constraint, so its disappearing matches are visible. Unknown task tags absent from both snapshots still fail validation. Nothing is promoted or overwritten.

To review up to 20 saved briefs at once, use `node cli.mjs impact BEFORE.json AFTER.json --batch BRIEFS.json` with the same file as `batch`. Start with `newlyEmpty`, `newlyMatched` and `stillEmpty`. Each row in `results` shows project changes for one brief, in input order. A task filter may refer to a tag present in just one snapshot. Every brief must validate before you get a report.

A project can stay in the results while losing the only tag you need. Run `node cli.mjs impact BEFORE.json AFTER.json QUERY.json --tasks TASKS.json` to compare the sources for each of 1 to 10 tasks in the same format as `plan`. Check `coverage` for tasks that lost their last source, gained one from zero, stayed missing or dropped from several sources to one. Inspect the before and after IDs in `rows` to see which sources changed. Both modes preserve exclusions. These counts describe the catalog’s declared tags only.

## Hand off a selection for review

`node cli.mjs handoff QUERY.json NEW-PACKET.json` creates a self-contained readable packet with the normalized query, complete matching project records, pinned source links, review steps and an explicit no-execution authority boundary. Keep the reported digest separately. The packet must contain 1 to 100 projects and uses the same exclusive-output rules as exports.

`handoff` reads the checkout's [saved public inventory](../public-inventory.json), including when using `--catalog`. If any selected source lacks a public listing, the packet includes `sourceAccess.retrievedOn` and a status for each selected project. `public` means the inventory listed the repository as public on that date. `private` means the owner documented that the pinned source was private. `unlisted` means the inventory records neither status, as can happen for forks outside its scope. Each project keeps its original pin and workflow privacy label.

`node cli.mjs verify-handoff PACKET.json EXPECTED-DIGEST` checks that retained digest, the entire packet and the selection reconstructed from this checkout's catalog. It rejects stale catalogs, omitted matches and changed instructions even if an internal digest was recomputed. Verification needs the matching catalog snapshot; reading the packet does not. A digest taken from the same untrusted packet is not an independent trust anchor. No signer identity, factual claim or external action is authenticated.

Verification also reconstructs the access labels from the bundled inventory. A packet with `sourceAccess` needs the matching retrieval date and selected statuses. Regenerate older packets that described a private or unlisted source as public and retain the new digest. Selections containing only explicitly public sources keep their existing packet and digest.

## Understand an empty result

To rescue a multiword search without clearing the entire text, run `node cli.mjs diagnose QUERY.json --words`. Each entry in `wordRepairs` gives a shorter search text, the omitted words and all matching project IDs with your filters and exclusions intact. The report shows every tie for the fewest distinct words removed. Repeated words count once, ignoring case. The list stays empty if the query already matches or if no word can be kept. The command leaves the brief untouched.

When a saved query has no matches, `minimalRelaxations` in the diagnosis groups projects by the fewest constraints you would need to drop to find a match. Each group lists `omittedConstraints` and the complete set of resulting project IDs in `projects`. The calculation includes eligible projects beyond the 50 displayed near misses. If the query already matches or every project is excluded, the list is empty. The original query and exclusions stay intact.

`node cli.mjs diagnose QUERY.json` reports which constraints each near miss fails and what would match if one text/filter constraint were omitted. It preserves explicit exclusions in every diagnostic and never edits or reruns a broadened request automatically. At most 50 near misses are shown, ordered by failed-constraint count then id, with the total stated. `textSuggestions` lists close catalog terms for each text word that no project allowed by the query's filters and exclusions contains, using the same rules as search hints; each count reruns the whole query with that one word replaced, and the list is empty when there is nothing to suggest. This explains selection mechanics, not project quality or a recommendation to relax your requirements.

CLI file errors report a stable reason without disclosing the supplied path. Unknown project ids and options are not echoed, including terminal control characters. Existing output files remain untouched on failure.

CLI output drains normally before process exit, including large JSON receipts and batch reports redirected through pipes. The catalog remains limited to 1000 entries; batch output is limited to 20 briefs.

## Review single-source coverage risks

```sh
node cli.mjs resilience QUERY.json TASKS.json
```

Uses the same saved query and task request as `coverage`. The report retains
provenance, project boundaries and existing gaps, then simulates removing each
selected project once. `singleSourceTasks` names tasks with exactly one source;
`redundantTasks` names tasks with multiple tagged sources; `criticalProjects`
identifies removals that create a new gap. Each `removals` row distinguishes
`newlyMissingTasks` from all `missingTasks`, including pre-existing gaps.

Filters and exclusions remain unchanged. Empty selections report all requested
tasks as missing, not as redundant. The existing limit of 100 selected projects
and 1 to 10 distinct known tasks applies. The command is read-only and offline.
Overlapping tags are not evidence that projects are interchangeable or that a
working integration has failover support.

To see which tasks would lose all their sources together, run
`node cli.mjs resilience docs/examples/local-evidence.query.json docs/examples/evidence.tasks.json --without agent-action-stack --without consequence-rail`.
The ordinary results stay intact. Under `scenario`, check `remaining` for each task’s surviving project IDs and `newlySingleSource` for tasks down to one source, such as replay-evidence here. The scenario separates new gaps from all gaps. Repeat `--without` for each distinct project in the brief. Both this option and `plan --include` accept the same IDs and links as `show`.

Use `resilience QUERY.json TASKS.json --pairs` to find tasks that would disappear only if two sources were lost together. Each `jointLosses` row names the pair and the tasks that need both losses to disappear. If you also pass `--without`, the pairs describe the surviving selection.

Add `--restore` to a removal scenario to see the smallest set of removed sources that would cover every newly missing task. Check `scenario.restoration.projects` for the task tags each would bring back. Ties use ascending project IDs. Existing gaps stay open. This models a reading list and leaves the catalog, query and sources unchanged.

### Trace changes to task coverage and source pins

Add `--explain` after `impact BEFORE.json AFTER.json QUERY.json --tasks TASKS.json` to trace each lost or gained source. The `taskExplanations` rows check the opposite snapshot for absent projects, failed query conditions and a missing task tag. A retained project can lose a tag. A change in ID capitalization alone does not count as turnover.

Use `impact BEFORE.json AFTER.json --batch BRIEFS.json --continuity` to find the shortest reading list of projects matching each brief in both snapshots with the same source revision. A brief without a stable source is listed separately. Check `unmatched` for a brief empty on either side, `replaced` for complete project turnover and `repinned` when all retained matches changed revision. A stable pin says nothing about whether the catalog description changed.

### Schedule source reviews

Run `node cli.mjs freshness 2026-12-01 7 --query docs/examples/local-evidence.query.json --tasks docs/examples/evidence.tasks.json`. Each `taskDeadlines` row lists current sources and sources needing review. A task tagged by no selected project is missing. A task with only stale, undated or future entries needs review. For a covered task, `daysUntilGap` counts days until the last currently eligible entry exceeds the age limit. An entry at the limit has one day left. This projection assumes no updates and gives no credit for future records.

Use `node cli.mjs freshness 2026-12-01 7 --batch BRIEFS.json` to organize a shared review queue. `emptyBriefs` have no matches. `noCurrentSources` have matches but no current audit. Each due source appears once with its pinned link and matching briefs. Sources serving more briefs without a current audit come first. Ties use total matching briefs, then project ID.

When review time is limited, append `--minimum` to that command. The `minimumReview` list gives the fewest pinned sources to reassess so that every brief without a current audit gets at least one review. Ties use project ID order. Briefs with no matches still need a different query. If every matching brief has a current source, the list is empty. The full queue stays available, and selecting a source does not change its audit date.

### Explain a selection change

Use `impact BEFORE.json AFTER.json QUERY.json --explain` to find every condition
that failed on the nonmatching side of each entry or exit. A missing project
is reported as `absent`. A retained record can fail several filters and text
at once. Excluded projects remain outside the results.

Use `impact BEFORE.json AFTER.json QUERY.json --after-query NEXT.json` when
the criteria changed too. The endpoint lists use the old query on the old
snapshot and the revised one on the new snapshot. For each project whose
membership differs in any scenario, `attribution` also shows what happens if
only the catalog or only the query changes. The effect tells which change
alone produces the final membership, whether either suffices, or whether both
are necessary. An offsetting row has identical endpoints and at least one
different intermediate result. This compares catalog matches only.

### Review changes across saved briefs

Run the first command to find which briefs gained or lost a source for any
requested task, including briefs whose total match count stayed the same.
The affectedBriefs list ignores ordering and ID casing. Each result includes
its own coverage rows, losses, recoveries and single-source warnings.

    node cli.mjs impact BEFORE.json AFTER.json --batch BRIEFS.json --tasks TASKS.json
    node cli.mjs impact BEFORE.json AFTER.json --batch BRIEFS.json --by-project

Use the second command to assign one review per affected project. The projects
list groups entered, left and retained brief IDs, changed fields and source
revisions on both sides. A null revision means that side has no recorded pin.
Unchanged memberships with unchanged records stay out of the queue.
