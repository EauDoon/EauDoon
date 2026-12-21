import { coverageMatrix } from './review.mjs';

// Exactly two remaining sources means neither single loss exposes this gap.
function jointLosses(rows) {
  const pairs = new Map();
  for (const { task, coveredBy } of rows) {
    if (coveredBy.length !== 2) continue;
    const key = JSON.stringify(coveredBy);
    if (!pairs.has(key)) pairs.set(key, { projects: coveredBy, newlyMissingTasks: [] });
    pairs.get(key).newlyMissingTasks.push(task);
  }
  return [...pairs.values()];
}

// Consider removed sources only. At most 10 requested tasks means at most
// 1,024 states, even if all 100 selected projects have been removed.
function restoration(removedProjects, lost) {
  const plans = Array(1 << lost.length);
  plans[0] = [];
  // Prepend in reverse ID order so equal-size ties favor the first ID.
  for (const id of [...removedProjects].sort().reverse()) {
    const mask = lost.reduce((bits, row, i) => row.coveredBy.includes(id) ? bits | (1 << i) : bits, 0);
    if (!mask) continue;
    // Solve for tasks still needed. Each target has one predecessor for
    // this project, even when several subsets would overlap its tags.
    for (let target = plans.length - 1; target > 0; target--) {
      const rest = plans[target & ~mask];
      if (rest && (!plans[target] || plans[target].length >= rest.length + 1)) {
        plans[target] = [id, ...rest];
      }
    }
  }
  const ids = plans.at(-1);
  return {
    minimumProjects: ids.length,
    projects: ids.map(id => ({ id, tasks: lost.filter(row => row.coveredBy.includes(id)).map(row => row.task) })),
  };
}

// A source-review aid, not a runtime failover or compatibility claim.
export function coverageResilience(catalog, query, request, without = [], { pairs = false, restore = false } = {}) {
  if (restore && !without.length) throw new Error('--restore requires at least one --without PROJECT');
  const matrix = coverageMatrix(catalog, query, request);
  const removed = new Set(without);
  const removedProjects = matrix.projects.map(p => p.id).filter(id => removed.has(id));
  if (removedProjects.length !== without.length) throw new Error('Removed projects must be distinct and selected by the brief');
  const singleSourceTasks = matrix.rows.filter(row => row.coveredBy.length === 1);
  const removals = matrix.projects.map(project => {
    const newlyMissingTasks = singleSourceTasks
      .filter(row => row.coveredBy[0] === project.id).map(row => row.task);
    return {
      id: project.id,
      newlyMissingTasks,
      missingTasks: matrix.rows.filter(row => row.coveredBy.every(id => id === project.id)).map(row => row.task),
    };
  });
  const remaining = matrix.rows.map(({ task, coveredBy }) => ({
    task, coveredBy: coveredBy.filter(id => !removed.has(id)),
  }));
  const missingTasks = remaining.filter(row => !row.coveredBy.length).map(row => row.task);
  return {
    ...matrix,
    ...(pairs ? { jointLosses: jointLosses(remaining) } : {}),
    ...(removed.size ? { scenario: {
      removedProjects, remaining, missingTasks,
      ...(restore ? { restoration: restoration(removedProjects,
        matrix.rows.filter(row => row.coveredBy.length && missingTasks.includes(row.task))) } : {}),
      newlyMissingTasks: missingTasks.filter(task => !matrix.missingTasks.includes(task)),
      newlySingleSource: remaining.filter((row, i) => row.coveredBy.length === 1 && matrix.rows[i].coveredBy.length > 1),
    } } : {}),
    singleSourceTasks,
    redundantTasks: matrix.rows.filter(row => row.coveredBy.length > 1),
    criticalProjects: removals.filter(row => row.newlyMissingTasks.length > 0).map(row => row.id),
    removals,
    note: (removed.size ? 'The scenario removes the named projects together. ' : '') + 'Simulates removing one selected project at a time using declared task tags only. Existing gaps remain visible. Multiple tagged sources do not establish interchangeability, runtime failover, compatibility or execution authority.',
  };
}
