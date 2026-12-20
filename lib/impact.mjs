import { normalizeQuery, runQuery } from './query.mjs';
import { catalogFingerprint } from './identity.mjs';
import { diffSnapshots } from './snapshot.mjs';

function taskChanges(left, right, tasks) {
  const sources = (projects, task) => projects.filter(p => p.tasks.includes(task)).map(p => p.id);
  const rows = tasks.map(task => ({ task, before: sources(left, task), after: sources(right, task) }));
  const names = predicate => rows.filter(predicate).map(row => row.task);
  return {
    rows,
    newlyMissing: names(row => row.before.length && !row.after.length),
    restored: names(row => !row.before.length && row.after.length),
    stillMissing: names(row => !row.before.length && !row.after.length),
    newlySingleSource: names(row => row.before.length > 1 && row.after.length === 1),
  };
}

function matches(before, after, changes, query, tasks, nextQuery = query) {
  const left = runQuery(before, query); const right = runQuery(after, nextQuery);
  const previousIds = new Set(left.map(p => p.id.toLowerCase())); const nextIds = new Set(right.map(p => p.id.toLowerCase()));
  return {
    query, beforeCount: left.length, afterCount: right.length,
    entered: right.filter(p => !previousIds.has(p.id.toLowerCase())).map(p => p.id),
    left: left.filter(p => !nextIds.has(p.id.toLowerCase())).map(p => p.id),
    retained: right.filter(p => previousIds.has(p.id.toLowerCase())).map(p => p.id),
    changedRetained: changes.changed.filter(p => previousIds.has(p.id.toLowerCase()) && nextIds.has(p.id.toLowerCase())),
    ...(tasks ? { coverage: taskChanges(left, right, tasks) } : {}),
  };
}

export function batchImpact(before, after, queries) {
  const changes = diffSnapshots(before, after);
  const results = queries.map(({ id, query }) => ({ id, ...matches(before, after, changes, query) }));
  return {
    beforeDigest: catalogFingerprint(before), afterDigest: catalogFingerprint(after),
    metadataChanged: changes.metadataChanged,
    newlyEmpty: results.filter(r => r.beforeCount && !r.afterCount).map(r => r.id),
    newlyMatched: results.filter(r => !r.beforeCount && r.afterCount).map(r => r.id),
    stillEmpty: results.filter(r => !r.beforeCount && !r.afterCount).map(r => r.id),
    results,
  };
}

// Inspect individual failed conditions using exactly the same matching rules as query.
function failures(catalog, id, query) {
  const record = catalog.projects.find(project => project.id.toLowerCase() === id.toLowerCase());
  if (!record) return ['absent'];
  const reasons = [];
  const matchesOne = options => runQuery({ projects: [record] }, { filters: {}, text: '', exclude: [], ...options }).length;
  if (!matchesOne({ text: query.text })) reasons.push('text');
  if (!matchesOne({ exclude: query.exclude })) reasons.push('excluded');
  for (const key of Object.keys(query.filters).sort()) {
    if (!matchesOne({ filters: { [key]: query.filters[key] } })) reasons.push(key);
  }
  return reasons;
}

function attribution(before, after, query, nextQuery) {
  const members = (catalog, brief) => new Set(runQuery(catalog, brief).map(p => p.id.toLowerCase()));
  const original = members(before, query);
  const changedCatalog = members(after, query);
  const changedQuery = members(before, nextQuery);
  const final = members(after, nextQuery);
  const names = new Map([...before.projects, ...after.projects].map(p => [p.id.toLowerCase(), p.id]));
  const rows = [];
  for (const key of [...names.keys()].sort()) {
    const start = original.has(key), end = final.has(key);
    const catalogOnly = changedCatalog.has(key), queryOnly = changedQuery.has(key);
    if (start === end && start === catalogOnly && start === queryOnly) continue;
    let effect = 'offsetting';
    if (start !== end) {
      if (catalogOnly === end) effect = queryOnly === end ? 'either' : 'catalog-only';
      else effect = queryOnly === end ? 'query-only' : 'both';
    }
    rows.push({ id: names.get(key), before: start, catalogOnly, queryOnly, after: end, effect });
  }
  return rows;
}

export function queryImpact(before, after, input, tasks, options = {}) {
  // A previously valid task can disappear from the new catalog. Validate against
  // their combined vocabulary, then report lost matches instead of broadening.
  const vocabulary = { projects: [...before.projects, ...after.projects] };
  const query = normalizeQuery(input, vocabulary);
  const changed = Object.hasOwn(options, 'afterQuery');
  const nextQuery = changed ? normalizeQuery(options.afterQuery, vocabulary) : query;
  const changes = diffSnapshots(before, after);
  const outcome = matches(before, after, changes, query, tasks, nextQuery);
  return {
    beforeDigest: catalogFingerprint(before), afterDigest: catalogFingerprint(after),
    ...outcome,
    ...(changed ? { afterQuery: nextQuery, attribution: attribution(before, after, query, nextQuery) } : {}),
    ...(options.explain ? { explanations: [
      ...outcome.entered.map(id => ({ id, change: 'entered', reasons: failures(before, id, query) })),
      ...outcome.left.map(id => ({ id, change: 'left', reasons: failures(after, id, nextQuery) })),
    ] } : {}),
    metadataChanged: changes.metadataChanged,
    note: changed ? 'Membership compared with both queries on both catalogs. Effects describe selection only.' : 'Same normalized query applied to both supplied snapshots. No catalog update or source promotion was performed.',
  };
}
