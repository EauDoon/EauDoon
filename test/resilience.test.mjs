import test from 'node:test';
import assert from 'node:assert/strict';
import { coverageResilience } from '../lib/resilience.mjs';
import { normalizeQuery } from '../lib/query.mjs';
import { loadCatalog } from '../lib/catalog.mjs';

function fixture() {
  const catalog = loadCatalog();
  const base = catalog.projects[0];
  catalog.projects = [
    { ...base, id: 'alpha', tasks: ['shared', 'only-alpha'] },
    { ...base, id: 'beta', tasks: ['shared'] },
    { ...base, id: 'gamma', tasks: ['outside'] },
  ];
  return catalog;
}

test('resilience distinguishes pre-existing gaps, unique sources and overlapping coverage', () => {
  const catalog = fixture();
  const query = normalizeQuery({ version: 1, exclude: ['gamma'] }, catalog);
  const request = { tasks: ['shared', 'only-alpha', 'outside'] };
  const result = coverageResilience(catalog, query, request);
  assert.deepEqual(result.missingTasks, ['outside']);
  assert.deepEqual(result.singleSourceTasks, [{ task: 'only-alpha', coveredBy: ['alpha'] }]);
  assert.deepEqual(result.redundantTasks, [{ task: 'shared', coveredBy: ['alpha', 'beta'] }]);
  assert.deepEqual(result.criticalProjects, ['alpha']);
  assert.deepEqual(result.removals, [
    { id: 'alpha', newlyMissingTasks: ['only-alpha'], missingTasks: ['only-alpha', 'outside'] },
    { id: 'beta', newlyMissingTasks: [], missingTasks: ['outside'] },
  ]);
  assert.deepEqual(result, coverageResilience(catalog, query, request));
  assert.equal(catalog.projects.length, 3);
  assert.match(result.note, /do not establish interchangeability/);
});

test('an empty selection keeps all gaps and produces no invented redundancy', () => {
  const catalog = fixture();
  const result = coverageResilience(catalog, normalizeQuery({ version: 1, text: 'not-a-match' }, catalog), { tasks: ['shared'] });
  assert.deepEqual(result.missingTasks, ['shared']);
  for (const key of ['removals', 'criticalProjects', 'singleSourceTasks', 'redundantTasks']) assert.deepEqual(result[key], []);
});

test('resilience keeps coverage input bounds and rejects unknown tasks', () => {
  const catalog = fixture(); const query = normalizeQuery({ version: 1 }, catalog);
  assert.throws(() => coverageResilience(catalog, query, { tasks: ['unknown'] }), /known task/);
  assert.throws(() => coverageResilience(catalog, query, { tasks: ['shared', 'shared'] }), /distinct/);
  catalog.projects = Array.from({ length: 101 }, (_, n) => ({ ...catalog.projects[0], id: 'project-' + n }));
  assert.throws(() => coverageResilience(catalog, query, { tasks: ['shared'] }), /at most 100/);
});

test('pair losses consider surviving sources and skip single losses and prior gaps', () => {
  const catalog = fixture();
  catalog.projects[2].tasks.push('shared');
  const query = normalizeQuery({ version: 1 }, catalog);
  const request = { tasks: ['shared', 'only-alpha', 'outside'] };
  const report = ids => coverageResilience(catalog, query, request, ids, { pairs: true });
  assert.deepEqual(report([]).jointLosses, []);
  assert.deepEqual(report(['gamma']).jointLosses, [{ projects: ['alpha', 'beta'], newlyMissingTasks: ['shared'] }]);
  assert.deepEqual(report(['gamma', 'beta']).jointLosses, []);
});

test('overlapping masks do not displace the first optimal recovery with a later ID', () => {
  const catalog = fixture();
  const [a, b, c] = catalog.projects;
  a.tasks = ['a', 'b']; b.tasks = ['b', 'c']; c.tasks = ['c'];
  const query = normalizeQuery({ version: 1 }, catalog);
  for (const tasks of [['a', 'b', 'c'], ['c', 'b', 'a']]) {
    const report = coverageResilience(catalog, query, { tasks }, ['gamma', 'alpha', 'beta'], { restore: true });
    assert.deepEqual(report.scenario.restoration.projects.map(p => p.id), ['alpha', 'beta']);
  }
});

test('restore solves all losses together and breaks ties by ID even at the catalog limit', () => {
  const catalog = fixture();
  const tasks = Array.from({ length: 10 }, (_, i) => 'task-' + i);
  catalog.projects = Array.from({ length: 100 }, (_, n) => ({
    ...catalog.projects[0], id: 'id-' + String(n).padStart(2, '0'), tasks: [tasks[n % 10]],
  }));
  const query = normalizeQuery({ version: 1 }, catalog);
  const restore = ids => coverageResilience(catalog, query, { tasks }, ids, { restore: true }).scenario.restoration;
  const ids = catalog.projects.map(p => p.id);
  assert.deepEqual(restore(ids.slice(0, 5)), { minimumProjects: 0, projects: [] });
  const plan = restore(ids.slice().reverse());
  assert.equal(plan.minimumProjects, 10);
  assert.deepEqual(plan.projects.map(p => p.id), ids.slice(0, 10));
});
