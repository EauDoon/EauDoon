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

function matches(before, after, changes, query, tasks) {
  const left = runQuery(before, query); const right = runQuery(after, query);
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

export function queryImpact(before, after, input, tasks) {
  // A previously valid task can disappear from the new catalog. Validate against
  // their combined vocabulary, then report lost matches instead of broadening.
  const query = normalizeQuery(input, { projects: [...before.projects, ...after.projects] });
  const changes = diffSnapshots(before, after);
  return {
    beforeDigest: catalogFingerprint(before), afterDigest: catalogFingerprint(after),
    ...matches(before, after, changes, query, tasks),
    metadataChanged: changes.metadataChanged,
    note: 'Same normalized query applied to both supplied snapshots. No catalog update or source promotion was performed.',
  };
}
