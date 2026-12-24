import { readJson, loadCatalog } from './catalog.mjs';
import { normalizeQuery, queryReport, facets, runQuery } from './query.mjs';
import { pageResults } from './page.mjs';
import { coveragePlan, requestedTasks } from './plan.mjs';
import { renderSelection, writeNewOutput } from './export.mjs';
import { catalogReceipt, verifyReceipt } from './identity.mjs';
import { queryImpact, batchImpact } from './impact.mjs';
import { createHandoff, verifyHandoff } from './handoff.mjs';
import { diagnoseQuery } from './diagnose.mjs';
import { filterProjects, parseOptions, relatedProjects, replacementCover, selectProject, taskPath } from './discover.mjs';
import { normalizeBatch, batchByProject, batchQueries, minimumReadingList, distinctReadings, minimumCapacity, readingFallbacks, overlappingBriefs, coverageMatrix, compareQueries, freshness, batchFreshness, sourceContinuity } from './review.mjs';
import { coverageResilience } from './resilience.mjs';

export function requireArgs(args, count, usage) {
  if (args.length !== count) throw new Error(`Usage: node cli.mjs ${usage}`);
}
export function inventoryDiff(catalog, inventory) {
  if (!inventory || inventory.owner !== 'EauDoon' || !Array.isArray(inventory.repositories) || inventory.repositories.length > 1000 || Object.keys(inventory).sort().join(',') !== 'owner,repositories') throw new Error('Expected a public-only inventory with owner and repositories');
  const names = new Set();
  for (const row of inventory.repositories) {
    if (!row || Object.keys(row).sort().join(',') !== 'id,public' || row.public !== true || typeof row.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(row.id) || names.has(row.id.toLowerCase())) throw new Error('Inventory rows must be unique public repository ids');
    names.add(row.id.toLowerCase());
  }
  const catalogIds = new Set(catalog.projects.map(p => p.id.toLowerCase()));
  const byId = (a, b) => {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  };
  return {
    note: 'Comparison with a supplied public-only snapshot; no network lookup or reason for absence is inferred.',
    absentFromSnapshot: catalog.projects.filter(p => !names.has(p.id.toLowerCase())).map(p => p.id).sort(byId),
    unassessed: inventory.repositories.filter(p => !catalogIds.has(p.id.toLowerCase())).map(p => p.id).sort(byId),
    matched: catalog.projects.filter(p => names.has(p.id.toLowerCase())).length,
  };
}
function optionalBrief(catalog, args, count, usage) {
  if (args.length === count) return undefined;
  if (args.length !== count + 2 || args[count] !== '--query' || args[count + 1].startsWith('--')) {
    throw new Error('Usage: node cli.mjs ' + usage + ' [--query QUERY.json]');
  }
  return normalizeQuery(readJson(args[count + 1]), catalog);
}

export const workflows = {
  related(catalog, args) {
    if (args[1] === '--path' || args[1] === '--cover') {
      const anchor = selectProject(catalog.projects, args[0]);
      const path = args[1] === '--path';
      if (path && (!args[2] || args[2].startsWith('-'))) throw new Error('Supply a destination after --path');
      const remaining = args.slice(path ? 3 : 2);
      const query = remaining.includes('--query') ? optionalBrief(catalog, remaining, 0, 'related') : undefined;
      let candidates;
      if (query) {
        candidates = runQuery(catalog, query);
      } else {
        const { positional, options } = parseOptions(remaining, catalog.projects);
        if (positional.length || options.json) throw new Error('Choose filters or a saved query');
        candidates = filterProjects(catalog.projects, options);
      }
      const result = path ? taskPath(anchor, selectProject(catalog.projects, args[2]), candidates)
        : replacementCover(anchor, candidates);
      return { assessedOn: catalog.assessedOn, id: anchor.id, source: anchor.source.url,
        ...(query && { query }), ...result };
    }
    if (!args.includes('--query')) {
      const { positional, options } = parseOptions(args, catalog.projects);
      if (positional.length !== 1 || options.json) throw new Error('Usage: node cli.mjs related PROJECT-ID [filters | --query QUERY.json]');
      return relatedProjects(catalog, positional[0], filterProjects(catalog.projects, options));
    }
    const query = optionalBrief(catalog, args, 1, 'related PROJECT-ID');
    if (!query) throw new Error('Supply a project before --query');
    // The project being replaced may be explicitly excluded from its own alternatives.
    const anchor = selectProject(catalog.projects, args[0]);
    const result = relatedProjects(catalog, anchor.id, runQuery(catalog, query));
    const covered = new Set(result.matches.flatMap(row => row.sharedTasks));
    return { ...result, query,
      uncoveredTasks: anchor.tasks.filter(task => !covered.has(task)),
      completeMatches: result.matches.filter(row => row.sharedTasks.length === anchor.tasks.length).map(row => row.id),
    };
  },
  resilience(catalog, args) {
    const usage = 'Usage: node cli.mjs resilience QUERY.json TASKS.json [--without PROJECT]... [--pairs] [--restore]';
    if (args.length < 2) throw new Error(usage);
    const without = [];
    const options = {};
    for (let i = 2; i < args.length; i++) {
      if (args[i] === '--without' && args[i + 1]) {
        without.push(selectProject(catalog.projects, args[++i]).id);
      } else if (['--pairs', '--restore'].includes(args[i]) && !options[args[i].slice(2)]) {
        options[args[i].slice(2)] = true;
      } else throw new Error(usage);
    }
    return coverageResilience(catalog, normalizeQuery(readJson(args[0]), catalog), readJson(args[1]), without, options);
  },
  freshness(catalog, args) {
    const usage = 'freshness AS-OF-DATE MAXIMUM-DAYS [--batch BRIEFS.json [--minimum] | --query QUERY.json [--tasks TASKS.json]]';
    if (args.length < 2) throw new Error('Usage: node cli.mjs ' + usage);
    if (!/^(0|[1-9][0-9]{0,4})$/.test(args[1])) throw new Error('Maximum age must be an integer from 0 to 36500 days');
    const [date, age, flag, path, extra, taskPath] = args;
    if (args.length === 2) return freshness(catalog, date, Number(age));
    if (flag === '--batch' && path && !path.startsWith('--') &&
        (args.length === 4 || (args.length === 5 && extra === '--minimum'))) {
      return batchFreshness(catalog, date, Number(age), readJson(path), extra === '--minimum');
    }
    if (flag !== '--query' || !path || path.startsWith('--') ||
        !(args.length === 4 || (args.length === 6 && extra === '--tasks' && !taskPath.startsWith('--')))) {
      throw new Error('Usage: node cli.mjs ' + usage);
    }
    const query = normalizeQuery(readJson(path), catalog);
    return freshness(catalog, date, Number(age), query, taskPath === undefined ? undefined : readJson(taskPath));
  },
  'compare-queries'(catalog, args) {
    requireArgs(args, 2, 'compare-queries BEFORE-QUERY.json AFTER-QUERY.json');
    return compareQueries(catalog, readJson(args[0]), readJson(args[1]));
  },
  coverage(catalog, args) {
    requireArgs(args, 2, 'coverage QUERY.json TASKS.json');
    return coverageMatrix(catalog, normalizeQuery(readJson(args[0]), catalog), readJson(args[1]));
  },
  batch(catalog, args) {
    if (args.length === 2 && args[1] === '--distinct') return distinctReadings(catalog, readJson(args[0]));
    if (args.length === 2 && args[1] === '--conflicts') {
      return distinctReadings(catalog, readJson(args[0]), { explain: true });
    }
    if (args.length === 2 && args[1] === '--fallbacks') return readingFallbacks(catalog, readJson(args[0]));
    if (args.length === 3 && args[1] === '--capacity' && args[2] === 'auto') {
      return minimumCapacity(catalog, readJson(args[0]));
    }
    if (args[1] === '--capacity' && (args.length === 3 || (args.length === 4 && ['--conflicts', '--fallbacks'].includes(args[3])))) {
      if (!/^[1-9][0-9]?$/.test(args[2])) throw new Error('Use a capacity of 1 to 20 briefs per project');
      if (args[3] === '--fallbacks') return readingFallbacks(catalog, readJson(args[0]), Number(args[2]));
      return distinctReadings(catalog, readJson(args[0]), { capacity: Number(args[2]), explain: args.length === 4 });
    }
    if (args.length === 2 && args[1] === '--overlap') return overlappingBriefs(catalog, readJson(args[0]));
    if (args.length === 2 && args[1] === '--by-project') return batchByProject(catalog, readJson(args[0]));
    if (args.length === 2 && args[1] === '--minimum') return minimumReadingList(catalog, readJson(args[0]));
    requireArgs(args, 1, 'batch BRIEFS.json [--by-project | --minimum | --distinct | --overlap | --fallbacks | --conflicts | --capacity auto | --capacity N [--conflicts | --fallbacks]]');
    return batchQueries(catalog, readJson(args[0]));
  },
  'save-query'(catalog, args) {
    if (!args.length || args[0].startsWith('--')) throw new Error('Usage: node cli.mjs save-query NEW-QUERY.json [words...] [filters] [--exclude PROJECT]...');
    const { options, positional, exclude } = parseOptions(args.slice(1), catalog.projects, { saved: true });
    if (options.json) throw new Error('save-query already writes JSON; omit --json');
    const query = normalizeQuery({ version: 1, text: positional.join(' '), filters: options, exclude }, catalog);
    return { status: 'written', query, ...writeNewOutput(args[0], JSON.stringify(query, null, 2) + '\n') };
  },
  diagnose(catalog, args) {
    const words = args.length === 2 && args[1] === '--words';
    const simplify = args.length === 2 && args[1] === '--simplify';
    const target = args.length === 3 && args[1] === '--at-least' && /^[1-9][0-9]{0,3}$/.test(args[2]);
    if (!words && !simplify && !target) requireArgs(args, 1, 'diagnose QUERY.json [--words | --simplify | --at-least N]');
    return diagnoseQuery(catalog, normalizeQuery(readJson(args[0]), catalog),
      { words, simplify, minimum: target ? Number(args[2]) : undefined });
  },
  handoff(catalog, args) {
    requireArgs(args, 2, 'handoff QUERY.json NEW-PACKET.json');
    const packet = createHandoff(catalog, normalizeQuery(readJson(args[0]), catalog));
    return { status: 'written', digest: packet.digest, ...writeNewOutput(args[1], JSON.stringify(packet, null, 2) + '\n') };
  },
  'verify-handoff'(catalog, args) {
    requireArgs(args, 2, 'verify-handoff PACKET.json EXPECTED-DIGEST');
    return verifyHandoff(catalog, readJson(args[0]), args[1]);
  },
  impact(_catalog, args) {
    const byProject = args.length === 5 && args[4] === '--by-project';
    const batchTasks = args.length === 6 && args[4] === '--tasks';
    const continuity = args.length === 5 && args[4] === '--continuity';
    const batch = args[2] === '--batch' && (args.length === 4 || byProject || batchTasks || continuity);
    const explainTasks = args.length === 6 && args[5] === '--explain' && args[3] === '--tasks' && args[2] !== '--batch';
    const withTasks = explainTasks || (args.length === 5 && args[3] === '--tasks' && args[2] !== '--batch');
    const explain = explainTasks || (args.length === 4 && args[3] === '--explain' && args[2] !== '--batch');
    const changed = args.length === 5 && args[3] === '--after-query' && args[2] !== '--batch';
    if (!batch && !explain && !changed && !withTasks && (args.length !== 3 || args[2] === '--batch')) {
      throw new Error('Usage: node cli.mjs impact BEFORE.json AFTER.json (QUERY.json [--tasks TASKS.json [--explain] | --explain | --after-query NEXT.json] | --batch BRIEFS.json [--tasks TASKS.json | --by-project | --continuity])');
    }
    const before = loadCatalog(args[0]); const after = loadCatalog(args[1]);
    const vocabulary = { projects: [...before.projects, ...after.projects] };
    if (batch) {
      const queries = normalizeBatch(vocabulary, readJson(args[3]));
      const tasks = batchTasks ? requestedTasks(vocabulary, readJson(args[5])) : undefined;
      const result = batchImpact(before, after, queries, { tasks, byProject });
      if (continuity) result.continuity = sourceContinuity(before, after, result.results);
      return result;
    }
    const tasks = withTasks ? requestedTasks(vocabulary, readJson(args[4])) : undefined;
    return queryImpact(before, after, readJson(args[2]), tasks, changed ? { afterQuery: readJson(args[4]) } : { explain });
  },
  receipt(catalog, args) {
    requireArgs(args, 0, 'receipt');
    return catalogReceipt(catalog);
  },
  'verify-receipt'(catalog, args) {
    if (args.length < 1 || args.length > 2) throw new Error('Usage: node cli.mjs verify-receipt RECEIPT.json [EXPECTED-DIGEST]');
    return verifyReceipt(catalog, readJson(args[0]), args[1]);
  },
  export(catalog, args) {
    requireArgs(args, 3, 'export QUERY.json FORMAT NEW-OUTPUT');
    const query = normalizeQuery(readJson(args[0]), catalog);
    const content = renderSelection(catalog, query, args[1]);
    return { status: 'written', format: args[1], ...writeNewOutput(args[2], content) };
  },
  plan(catalog, args) {
    const usage = 'Usage: node cli.mjs plan QUERY.json TASKS.json MAX-PROJECTS [--require TASK]... [--prefer TASK]... [--backups] [--include PROJECT]... [--alternatives] [--budgets] [--guarantees] [--members] [--relaxations]';
    if (args.length < 3) throw new Error(usage);
    let alternatives = false, budgets = false, guarantees = false, members = false, relaxations = false, backups = false;
    const required = []; const include = []; const preferred = [];
    for (let i = 3; i < args.length; i++) {
      if (args[i] === '--alternatives' && !alternatives) alternatives = true;
      else if (args[i] === '--budgets' && !budgets) budgets = true;
      else if (args[i] === '--guarantees' && !guarantees) guarantees = true;
      else if (args[i] === '--members' && !members) members = true;
      else if (args[i] === '--backups' && !backups) backups = true;
      else if (args[i] === '--prefer' && args[i + 1]) preferred.push(args[++i]);
      else if (args[i] === '--relaxations' && !relaxations) relaxations = true;
      else if (args[i] === '--include' && args[i + 1]) include.push(selectProject(catalog.projects, args[++i]).id);
      else if (args[i] === '--require' && args[i + 1]) required.push(args[++i]);
      else throw new Error(usage);
    }
    if (!/^[1-4]$/.test(args[2])) throw new Error('Maximum projects must be from 1 to 4');
    return coveragePlan(catalog, normalizeQuery(readJson(args[0]), catalog), readJson(args[1]), Number(args[2]),
      { alternatives, required, include, budgets, guarantees, members, relaxations, backups, preferred });
  },
  page(catalog, args) {
    const locate = args[2] === '--locate';
    if ((locate ? args.length !== 4 : args.length < 2 || args.length > 3) || !/^[1-9][0-9]{0,2}$/.test(args[1])) {
      throw new Error('Usage: node cli.mjs page QUERY.json SIZE [CURSOR | --locate PROJECT]');
    }
    const id = locate ? selectProject(catalog.projects, args[3]).id : undefined;
    return pageResults(catalog, normalizeQuery(readJson(args[0]), catalog), Number(args[1]),
      locate ? undefined : args[2], id);
  },
  facets(catalog, args) {
    const toggle = args[1] === '--toggle';
    const options = args.slice(toggle ? 2 : 1);
    if (!args.length || (options.length && (options.length !== 3 || options[0] !== '--preview'))) {
      throw new Error('Usage: node cli.mjs facets QUERY.json [--toggle] [--preview FIELD VALUE]');
    }
    const query = normalizeQuery(readJson(args[0]), catalog);
    const report = facets(catalog, query, { toggle });
    if (!options.length) return report;
    const [, field, value] = options;
    const choice = Object.hasOwn(report.facets, field) && report.facets[field].find(row => row.value === value);
    if (!choice) throw new Error('Choose an available facet field and value');
    if (choice.action === 'limit') throw new Error('This change exceeds the 20-choice limit');
    const active = query.filters[field] ?? [];
    let values = [value];
    if (toggle) values = choice.selected ? active.filter(v => v !== value) : [...active, value];
    const next = { ...query, filters: { ...query.filters, [field]: values } };
    const { entered, left, after } = compareQueries(catalog, query, next);
    return { ...report, preview: { field, value, query: after.query, added: entered, removed: left } };
  },
  query(catalog, args) {
    requireArgs(args, 1, 'query QUERY.json');
    return queryReport(catalog, normalizeQuery(readJson(args[0]), catalog));
  },
  inventory(catalog, args) {
    requireArgs(args, 1, 'inventory PUBLIC-INVENTORY.json');
    return inventoryDiff(catalog, readJson(args[0]));
  },
};
