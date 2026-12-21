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

// Invert the batch once so a reviewer can check each affected source just once.
function projectQueue(before, after, changes, results) {
  const byId = catalog => new Map(catalog.projects.map(p => [p.id.toLowerCase(), p]));
  const left = byId(before), right = byId(after);
  const fields = new Map(changes.changed.map(p => [p.id.toLowerCase(), p.fields]));
  const queue = new Map();
  for (const result of results) {
    for (const kind of ['entered', 'left', 'retained']) {
      for (const id of result[kind]) {
        const key = id.toLowerCase();
        if (!queue.has(key)) {
          const old = left.get(key), next = right.get(key);
          queue.set(key, {
            id: (next ?? old).id, entered: [], left: [], retained: [],
            fields: fields.get(key) ?? [],
            beforeRevision: old?.source?.revision ?? null, afterRevision: next?.source?.revision ?? null,
          });
        }
        queue.get(key)[kind].push(result.id);
      }
    }
  }
  return [...queue.keys()].sort().map(key => queue.get(key))
    .filter(row => row.entered.length || row.left.length || row.fields.length);
}

function coverageChanged(result) {
  // IDs may change case or order without any source actually entering or leaving.
  const key = id => id.toLowerCase();
  return result.coverage.rows.some(({ before, after }) => {
    const previous = new Set(before.map(key));
    return before.length !== after.length || after.some(id => !previous.has(key(id)));
  });
}

export function batchImpact(before, after, queries, { tasks, byProject } = {}) {
  const changes = diffSnapshots(before, after);
  const results = queries.map(({ id, query }) => ({ id, ...matches(before, after, changes, query, tasks) }));
  return {
    beforeDigest: catalogFingerprint(before), afterDigest: catalogFingerprint(after),
    metadataChanged: changes.metadataChanged,
    newlyEmpty: results.filter(r => r.beforeCount && !r.afterCount).map(r => r.id),
    newlyMatched: results.filter(r => !r.beforeCount && r.afterCount).map(r => r.id),
    stillEmpty: results.filter(r => !r.beforeCount && !r.afterCount).map(r => r.id),
    results,
    ...(tasks ? { affectedBriefs: results.filter(coverageChanged).map(r => r.id) } : {}),
    ...(byProject ? { projects: projectQueue(before, after, changes, results) } : {}),
  };
}

// Inspect individual failed conditions using exactly the same matching rules as query.
function failures(records, id, query) {
  const record = records.get(id.toLowerCase());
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

// Inspect the opposite snapshot for each lost or gained source. A project
// can remain in the selection and lose a requested tag, or fail both tests.
function explainTasks(before, after, query, coverage) {
  function reasonsIn(records) {
    const cache = new Map();
    return (id, task) => {
      const key = id.toLowerCase();
      if (!cache.has(key)) cache.set(key, failures(records, id, query));
      const record = records.get(key);
      const reasons = [...cache.get(key)];
      if (record && !record.tasks.includes(task)) reasons.push('tag-missing');
      return reasons;
    };
  }
  const previous = reasonsIn(before), current = reasonsIn(after);
  const changes = [];
  for (const row of coverage.rows) {
    const { task } = row;
    const old = new Set(row.before.map(id => id.toLowerCase()));
    const next = new Set(row.after.map(id => id.toLowerCase()));
    for (const id of row.before) {
      if (!next.has(id.toLowerCase())) changes.push({ task, id, change: 'lost', reasons: current(id, task) });
    }
    for (const id of row.after) {
      if (!old.has(id.toLowerCase())) changes.push({ task, id, change: 'gained', reasons: previous(id, task) });
    }
  }
  return changes;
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
  // The two explanation views share the same case-insensitive project index.
  const index = catalog => options.explain && new Map(catalog.projects.map(p => [p.id.toLowerCase(), p]));
  const prior = index(before), current = index(after);
  return {
    beforeDigest: catalogFingerprint(before), afterDigest: catalogFingerprint(after),
    ...outcome,
    ...(tasks && options.explain ? { taskExplanations: explainTasks(prior, current, query, outcome.coverage) } : {}),
    ...(changed ? { afterQuery: nextQuery, attribution: attribution(before, after, query, nextQuery) } : {}),
    ...(options.explain ? { explanations: [
      ...outcome.entered.map(id => ({ id, change: 'entered', reasons: failures(prior, id, query) })),
      ...outcome.left.map(id => ({ id, change: 'left', reasons: failures(current, id, nextQuery) })),
    ] } : {}),
    metadataChanged: changes.metadataChanged,
    note: changed ? 'Membership compared with both queries on both catalogs. Effects describe selection only.' : 'Same normalized query applied to both supplied snapshots. No catalog update or source promotion was performed.',
  };
}
