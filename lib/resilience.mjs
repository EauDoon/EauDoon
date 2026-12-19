import { coverageMatrix } from './review.mjs';

// A source-review aid, not a runtime failover or compatibility claim.
export function coverageResilience(catalog, query, request, without = []) {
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
    ...(removed.size ? { scenario: {
      removedProjects, remaining, missingTasks,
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
