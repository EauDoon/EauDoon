#!/usr/bin/env node
// encoding: utf-8, LF, no BOM
import { loadCatalog, errorMessage } from './lib/catalog.mjs';
import { workflows } from './lib/workflows.mjs';
import { search, summarize, parseOptions, filterProjects, selectProject, detail, renderDetail, compare, renderComparison, relatedProjects, taskIndex, shortlist, shortlistRecovery } from './lib/discover.mjs';
import { packageVersion } from './lib/version.mjs';
import { searchHints, renderHints } from './lib/suggest.mjs';

// Built on demand inside main(), so a bad package.json is reported as a CLI
// error instead of throwing at import time.
const helpText = () => `Offline public project discovery ${packageVersion()} (Node.js 22+)
  node cli.mjs --version
  node cli.mjs validate
  node cli.mjs list [--json]
  node cli.mjs search <words...> [--json]
  node cli.mjs show <project-id> [--json]
  node cli.mjs compare <id> <id> [up to 6 ids] [--json]
  node cli.mjs compare --query QUERY.json [--select ID ID ...] [--json]
  node cli.mjs tasks [--query QUERY.json] [--json]
  node cli.mjs related PROJECT-ID [--path DESTINATION | --cover] [filters | --query QUERY.json]
  node cli.mjs shortlist <task-id...> [filters | --query QUERY.json] [--require-all] [--json]
List/search filters: --category VALUE --runtime VALUE --privacy VALUE --task VALUE --fork yes|no
Use --live tool|demo|explainer|yes|no to select by listed browser experience.
Filters intersect. Use --runtime node,python for either runtime or --category publishing,research for either category. Invalid values print the available choices.
Search matches ordinary words as case-insensitive substrings. Hints suggest close terms and filters.
Search, show, compare and related accept owner/name, repository URLs and exact assessed README links.
No installs, network calls, telemetry or project execution.`;

const usage = {
  validate: '', list: '[filters] [--json]', search: '<words...> [filters] [--json]',
  show: '<project-id> [--json]', compare: '(<id> <id> [up to 6 ids] | --query QUERY.json [--select ID ID ...]) [--json]', tasks: '[--query QUERY.json] [--json]', shortlist: '<task-id...> [filters | --query QUERY.json] [--require-all] [--json]',
  diagnose: 'QUERY.json [--words | --simplify | --at-least N]', handoff: 'QUERY.json NEW-PACKET.json', 'verify-handoff': 'PACKET.json EXPECTED-DIGEST',
  impact: 'BEFORE.json AFTER.json (QUERY.json [--tasks TASKS.json [--explain] | --explain | --after-query NEXT.json] | --batch BRIEFS.json [--tasks TASKS.json | --by-project | --continuity])', receipt: '', 'verify-receipt': 'RECEIPT.json [EXPECTED-DIGEST]',
  export: 'QUERY.json FORMAT NEW-OUTPUT (json, ndjson, csv, markdown, catalog or task-audit)', plan: 'QUERY.json TASKS.json MAX-PROJECTS [--require TASK]... [--prefer TASK]... [--backups] [--include PROJECT]... [--alternatives] [--budgets] [--guarantees] [--members] [--relaxations]', page: 'QUERY.json SIZE [CURSOR | --locate PROJECT]',
  related: 'PROJECT-ID [--path DESTINATION | --cover] [filters | --query QUERY.json]', facets: 'QUERY.json [--toggle] [--preview FIELD VALUE]', query: 'QUERY.json', inventory: 'PUBLIC-INVENTORY.json',
  'save-query': 'NEW-QUERY.json [words...] [filters] [--exclude PROJECT]...',
  batch: 'BRIEFS.json [--by-project | --minimum | --distinct | --overlap | --fallbacks | --conflicts | --capacity auto | --capacity N [--conflicts | --fallbacks]]',
  coverage: 'QUERY.json TASKS.json',
  resilience: 'QUERY.json TASKS.json [--without PROJECT]... [--pairs] [--restore]',
  'compare-queries': 'BEFORE-QUERY.json AFTER-QUERY.json',
  freshness: 'AS-OF-DATE MAXIMUM-DAYS [--batch BRIEFS.json [--minimum] | --query QUERY.json [--tasks TASKS.json]]',
};

function main() {
  const args = process.argv.slice(2);
  let catalogPath;
  if (args[0] === '--catalog') {
    args.shift(); catalogPath = args.shift();
    if (!catalogPath || catalogPath.startsWith('--') || !args.length) throw new Error('Usage: node cli.mjs --catalog SNAPSHOT.json COMMAND [ARGS]');
  }
  const command = args.shift() || 'help';
  // Like help, the version needs no readable catalog.
  if (command === '--version') {
    if (args.length) throw new Error('--version takes no arguments');
    console.log(packageVersion()); return;
  }
  // help COMMAND, --help COMMAND and COMMAND --help all print one command's usage.
  const helpCommand = ['help', '--help'].includes(command) && args.length === 1 ? args[0] : args.length === 1 && args[0] === '--help' ? command : undefined;
  if (helpCommand !== undefined) {
    if (!Object.hasOwn(usage, helpCommand)) throw new Error('Unknown help command');
    const line = ['Usage: node cli.mjs [--catalog SNAPSHOT.json]', helpCommand, usage[helpCommand]].filter(Boolean).join(' ');
    console.log(`${line}\nSee docs/WORKFLOWS.md and docs/DISCOVERY.md for input contracts.`); return;
  }
  if ((command === 'help' || command === '--help') && args.length) throw new Error('Help accepts at most one command');
  if (Object.hasOwn(workflows, command)) { console.log(JSON.stringify(workflows[command](loadCatalog(catalogPath), args), null, 2)); return; }
  if (command === 'help' || command === '--help') { console.log(helpText() + '\nArtifact workflows (JSON output): ' + Object.keys(workflows).join(', ') + '\nSee docs/WORKFLOWS.md for contracts and examples.'); return; }
  if (!['validate', 'list', 'search', 'show', 'compare', 'tasks', 'shortlist'].includes(command)) throw new Error(`Unknown command.\n${helpText()}`);
  const catalog = loadCatalog(catalogPath);
  const queryIndex = ['compare', 'shortlist', 'tasks'].includes(command) ? args.indexOf('--query') : -1;
  let queryFile;
  if (queryIndex !== -1) {
    queryFile = args[queryIndex + 1];
    if (!queryFile || queryFile.startsWith('-')) throw new Error('Supply a saved query file after --query');
    args.splice(queryIndex, 2);
  }
  const select = command === 'compare' && args.includes('--select');
  const requireAll = command === 'shortlist' && args.includes('--require-all');
  if (select) {
    if (!queryFile) throw new Error('--select requires a saved query');
    args.splice(args.indexOf('--select'), 1);
  }
  if (requireAll) args.splice(args.indexOf('--require-all'), 1);
  const { options, positional } = parseOptions(args, catalog.projects);
  if (['validate', 'list'].includes(command) && positional.length || command === 'validate' && Object.keys(options).length || command === 'search' && !positional.join(' ').trim() || command === 'show' && (positional.length !== 1 || Object.keys(options).some(k => k !== 'json'))) throw new Error(`Invalid arguments.\n${helpText()}`);
  if (command === 'validate') {
    // An owned entry can be catalogued while its repository is private
    // (public-inventory.json privateEntries), so the count does not say public.
    const forks = catalog.projects.filter(p => p.fork).length;
    console.log(`Valid catalog: ${catalog.projects.length} projects (${catalog.projects.length - forks} owned, ${forks} fork${forks === 1 ? '' : 's'})`);
  }
  else if (command === 'tasks') {
    if (positional.length || Object.keys(options).some(k => k !== 'json')) throw new Error('Tasks accepts only --query and --json');
    const eligible = queryFile && new Set(workflows.query(catalog, [queryFile]).projects.map(p => p.id));
    const tasks = taskIndex(catalog.projects, eligible);
    console.log(options.json ? JSON.stringify(tasks, null, 2)
      : tasks.map(x => `${x.task}: ${x.projects.join(', ') || 'no matching projects'}`).join('\n'));
  }
  else if (command === 'shortlist') {
    if (options.task) throw new Error('Supply shortlist tasks as positional ids, not --task');
    if (queryFile && Object.keys(options).some(k => k !== 'json')) throw new Error('Choose either a saved query or shortlist filters');
    const selection = queryFile ? workflows.query(catalog, [queryFile]) : null;
    const eligible = selection && new Set(selection.projects.map(project => project.id));
    // Validate task IDs against the full catalog. A known task missing
    // from the selected projects is a coverage gap, even in an empty brief.
    const candidates = shortlist(catalog.projects, positional, options)
      .filter(match => !eligible || eligible.has(match.project.id));
    const matches = requireAll ? candidates.filter(match => !match.missingTasks.length) : candidates;
    const recovery = requireAll && !matches.length ? shortlistRecovery(candidates, positional) : undefined;
    const fallback = !recovery ? '' : recovery.group
      ? '\nSmallest group covering all tasks within these filters:\n' +
        recovery.group.map(row => '  ' + row.id + ': ' + row.matchedTasks.join(', ')).join('\n')
      : '\nUnavailable within these filters: ' + recovery.unavailableTasks.join(', ');
    const note = 'Ordered by declared task coverage, then id. Matching is not a quality score or deployment recommendation.';
    console.log(options.json ? JSON.stringify({ assessedOn: catalog.assessedOn, ...(selection && { query: selection.query }), ...(requireAll && { requiredTasks: positional }), note, matches, recovery }, null, 2) : `${note}\n\n${matches.length ? matches.map(m => `${m.project.id}\n  Matches: ${m.matchedTasks.join(', ')}\n  Missing: ${m.missingTasks.join(', ') || 'none'}\n  Limit: ${m.project.boundary}`).join('\n\n') : 'No projects match.' + fallback}`);
  }
  else if (command === 'compare') {
    if (Object.keys(options).some(k => k !== 'json')) throw new Error('Compare accepts only --query and --json');
    if (queryFile && positional.length && !select) throw new Error('Use --select to compare members of a query');
    const selection = queryFile ? workflows.query(catalog, [queryFile]) : null;
    const available = selection?.projects ?? catalog.projects;
    const ids = queryFile && !select ? available.map(p => p.id) : positional;
    if (queryFile && !select && (ids.length < 2 || ids.length > 6)) {
      throw new Error(`Query matched ${ids.length} projects. Adjust the query to compare 2 to 6 projects.`);
    }
    const projects = compare(catalog.projects, ids);
    if (select) {
      const outside = projects.filter(project => !available.includes(project));
      if (outside.length) {
        const alternatives = available.filter(project => !projects.includes(project));
        const reasons = outside.map(project => {
          const reason = selection.query.exclude.includes(project.id.toLowerCase())
            ? 'explicitly excluded' : 'outside the saved search and filters';
          const related = relatedProjects(catalog, project.id, alternatives).matches.slice(0, 3);
          const choices = related.map(row => row.id + ' (' + row.sharedTasks.join(', ') + ')');
          return project.id + ' is ' + reason + '. ' + (choices.length
            ? 'Eligible alternatives by shared task: ' + choices.join(', ')
            : 'No unused match shares a task.');
        });
        throw new Error(reasons.join(' '));
      }
    }
    console.log(options.json ? JSON.stringify({ assessedOn: catalog.assessedOn, projects }, null, 2) : `Static assessment: ${catalog.assessedOn}\n\n${renderComparison(projects)}`);
  }
  else if (command === 'show') {
    const project = detail(selectProject(catalog.projects, positional[0]), catalog.assessedOn);
    console.log(options.json ? JSON.stringify(project, null, 2) : renderDetail(project));
  }
  else {
    const projects = search(filterProjects(catalog.projects, options), positional.join(' '));
    // Hints never change the results; list keeps its exact output.
    const hints = command === 'search' ? searchHints(catalog.projects, positional.join(' '), options) : [];
    console.log(options.json ? JSON.stringify({ assessedOn: catalog.assessedOn, assessment: catalog.assessment, projects, ...(hints.length ? { hints } : {}) }, null, 2) : summarize(projects, Boolean(options.live)) + renderHints(hints, options));
  }
}

try { main(); } catch (error) {
  console.error(`catalog: ${errorMessage(error)}`);
  process.exitCode = 1;
}
