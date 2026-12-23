import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../lib/catalog.mjs';
import { normalizeQuery } from '../lib/query.mjs';
import { coveragePlan } from '../lib/plan.mjs';

test('coverage planning finds a complementary pair that greedy first-choice misses', () => {
  const c = loadCatalog();
  c.projects = c.projects.slice(0, 3).map((p, i) => ({ ...p, id: ['a','b','c'][i], tasks: [['one','two'],['one','three'],['two','four']][i] }));
  const q = normalizeQuery({ version: 1 }, c); const request = { tasks: ['one','two','three','four'] };
  const result = coveragePlan(c, q, request, 2);
  assert.deepEqual(result.projects.map(p => p.id), ['b','c']);
  assert.deepEqual(result.missingTasks, []);
  assert.equal(coveragePlan(c, q, request, 1).missingTasks.length, 2);
  assert.throws(() => coveragePlan(c, q, { tasks: ['unknown'] }, 2), /known/);
  assert.throws(() => coveragePlan(c, q, request, 5), /1 to 4/);
  assert.equal(coveragePlan(c, normalizeQuery({ version: 1, exclude: ['a','b','c'] }, c), request, 2).projects.length, 0);
});

test('plan alternatives keep the exact tie count, display cap, project limits and task order', () => {
  const c = loadCatalog();
  const base = c.projects[0];
  // Six equally good alternatives to a. One covers a different requested task.
  c.projects = [...'gfedcba'].map(id => ({ ...base, id, tasks: [id === 'b' ? 'two' : 'one'] }));
  const q = normalizeQuery({ version: 1 }, c);
  const request = { tasks: ['two', 'one'] };
  const one = coveragePlan(c, q, request, 1, { alternatives: true });
  assert.deepEqual(one.projects.map(p => p.id), ['a']);
  assert.equal(one.alternativeCount, 6);
  assert.deepEqual(one.alternatives.map(p => p.projectIds), [['b'], ['c'], ['d'], ['e'], ['f']]);
  assert.deepEqual(one.alternatives[0], { projectIds: ['b'], coveredTasks: ['two'], missingTasks: ['one'] });
  assert.deepEqual(one.alternatives[1].missingTasks, ['two']);

  // Full coverage outranks the single-project ties, but larger groups never qualify.
  const two = coveragePlan(c, q, request, 4, { alternatives: true });
  assert.deepEqual(two.projects.map(p => p.id), ['a','b']);
  assert.equal(two.alternativeCount, 5);
  assert.deepEqual(two.alternatives.at(-1), { projectIds: ['b','g'], coveredTasks: ['two','one'], missingTasks: [] });
  const noB = coveragePlan(c, normalizeQuery({ version: 1, exclude: ['b'] }, c), request, 4, { alternatives: true });
  assert.equal(noB.alternativeCount, 5);
  assert.ok(noB.alternatives.every(p => p.projectIds.length === 1));
  const empty = coveragePlan(c, normalizeQuery({ version: 1, exclude: [...'abcdefg'] }, c), request, 4, { alternatives: true });
  assert.deepEqual([empty.alternativeCount, empty.alternatives], [0, []]);
  const plain = coveragePlan(c, q, request, 1);
  const { alternativeCount, alternatives, ...unchanged } = one;
  assert.deepEqual(plain, unchanged);
});

test('ties and exclusions apply to every group with required coverage', () => {
  const catalog = loadCatalog();
  catalog.projects = [['one'], ['two'], ['two'], ['three']].map((tasks, i) =>
    ({ ...catalog.projects[0], id: 'abcd'[i], tasks }));
  const plan = exclude => coveragePlan(catalog, normalizeQuery({version: 1, exclude}, catalog),
    {tasks: ['one', 'two', 'three']}, 2, {required: ['one'], alternatives: true});
  assert.deepEqual(plan([]).alternatives.map(a => a.projectIds), [['a','c'], ['a','d']]);
  assert.deepEqual(plan(['a']).projects, []);
  assert.equal(plan(['a']).requirementsMet, false);
});

test('minimum group size handles overlapping coverage and requirements beyond the planner limit', () => {
  const catalog = loadCatalog();
  const project = catalog.projects[0];
  const tasks = [...'abcdefghij'];
  const diagnose = (groups, required, limit) => {
    catalog.projects = groups.map((group, index) => ({ ...project, id: 'p' + index, tasks: [...group] }));
    return coveragePlan(catalog, normalizeQuery({ version: 1 }, catalog), { tasks }, limit, { required });
  };
  // Picking the widest matching project first needs three. Two complementary ones suffice.
  const overlap = diagnose(['abcd', 'abe', 'cdf', 'ghij'], [...'abcdef'], 1);
  assert.deepEqual(overlap.requirementGap, { minimumProjects: 2, unavailableTasks: [] });
  const beyond = diagnose(tasks, tasks, 4);
  assert.deepEqual(beyond.requirementGap, { minimumProjects: 10, unavailableTasks: [] });
  assert.deepEqual(beyond.projects, []);
  assert.equal(beyond.combinationsExamined, 385);
});

test('coverage planning bounds task reads while preserving all tied optima', () => {
  let reads = 0;
  const tasks = ['one', 'two', 'three', 'four', 'five'];
  const projects = Array.from({length: 15}, (_, i) => ({
    id: 'entry' + i, summary: 'Fixture', category: 'discovery', get tasks() { reads++; return [tasks[i % 5]]; },
  }));
  const c = { projects };
  const plan = coveragePlan(c, normalizeQuery({version: 1}, c), {tasks}, 4, {
    guarantees: true, members: true, alternatives: true,
  });
  assert.ok(reads < 100);
  assert.equal(plan.alternativeCount, 5 * 3 ** 4 - 1);
  assert.equal(plan.guarantees.planCount, 5 * 3 ** 4);
  assert.deepEqual(plan.guarantees.sometimes, tasks);
  assert.ok(plan.members.projects.every(p => p.plans === 4 * 3 ** 3));
});

test('reserve projects maximize second sources together and respect exclusions, existing overlap and fixed slots', () => {
  const c = loadCatalog();
  const tasks = [...'abcdef'];
  c.projects = ['abcdef', 'abcd', 'abe', 'cdf', 'ab'].map((row, i) =>
    ({ ...c.projects[i], id: 'p' + i, tasks: [...row] }));
  const plan = (n, exclude = [], include = []) => coveragePlan(c, normalizeQuery({version: 1, exclude}, c),
    { tasks }, n, { backups: true, include }).backups;
  assert.deepEqual(plan(3), {projectIds: ['p2', 'p3'], alreadyBacked: [], newlyBacked: tasks, singleSource: []});
  assert.deepEqual(plan(2).projectIds, ['p1']);
  assert.deepEqual(plan(4, ['p3']).projectIds, ['p1', 'p2']);
  assert.deepEqual(plan(4, ['p3']).singleSource, ['f']);
  assert.deepEqual(plan(3, [], ['p0', 'p4']), {
    projectIds: ['p3'], alreadyBacked: ['a','b'], newlyBacked: ['c','d','f'], singleSource: ['e'] });
  assert.deepEqual(plan(4, [], ['p0','p2','p3']).projectIds, []);
});

test('preferences are soft, score each requested task once and include every remaining tie', () => {
  const c = loadCatalog();
  c.projects = ['ab', 'ab', 'cd', 'cd', 'c'].map((row, i) =>
    ({ ...c.projects[i], id: 'p' + i, tasks: [...row] }));
  const q = normalizeQuery({version: 1}, c);
  const plan = coveragePlan(c, q, { tasks: [...'abcd'] }, 1,
    { preferred: ['c','d'], alternatives: true, members: true, guarantees: true });
  assert.deepEqual(plan.projects.map(p => p.id), ['p2']);
  assert.deepEqual(plan.alternatives.map(p => p.projectIds), [['p3']]);
  assert.equal(plan.members.planCount, 2);
  assert.deepEqual(plan.guarantees.always, ['c','d']);
  const all = coveragePlan(c, q, { tasks: [...'abcd'] }, 2, {preferred: ['a'], guarantees: true});
  assert.equal(all.guarantees.planCount, 4);
  assert.deepEqual(all.coveredTasks, [...'abcd']);
});
