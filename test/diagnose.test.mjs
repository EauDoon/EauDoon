import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuery, runQuery } from '../lib/query.mjs';
import { diagnoseQuery } from '../lib/diagnose.mjs';
import { savedCatalog } from './fixture.mjs';

test('diagnosis explains no results without changing or relaxing exclusions', () => {
  const c = savedCatalog();
  const q = normalizeQuery({ version: 1, filters: { runtime: ['python'], category: ['publishing'] }, exclude: ['llms-txt-personal-site'] }, c);
  const original = JSON.stringify(q); const result = diagnoseQuery(c, q);
  assert.deepEqual(result.matchingIds, []);
  assert.equal(result.excludedCount, 1);
  assert.equal(JSON.stringify(q), original);
  assert.ok(result.nearMisses.every(p => p.id !== 'llms-txt-personal-site'));
  assert.ok(result.singleConstraintRelaxations.every(p => !p.additionalProjects.includes('llms-txt-personal-site')));
  assert.equal(result.singleConstraintRelaxations.find(p => p.omittedConstraint === 'runtime').matchCount, 1);
  assert.deepEqual(result.nearMisses.find(p => p.id === 'connect.md').failedConstraints, ['runtime']);
});

test('empty queries group all minimum changes without exposing excluded projects', () => {
  const c = savedCatalog();
  const filters = {category: ['publishing'], privacy: ['provider-dependent'], task: ['gate-actions']};
  const q = normalizeQuery({version: 1, filters, exclude: ['llms-txt-personal-site']}, c);
  const result = diagnoseQuery(c, q);
  assert.ok(result.singleConstraintRelaxations.every(row => !row.matchCount));
  assert.deepEqual(result.minimalRelaxations, [
    {omittedConstraints: ['category', 'task'], projects: ['cold-read', 'gauntlet-verify', 'hermes-agent']},
    {omittedConstraints: ['privacy', 'task'], projects: ['connect.md']},
    {omittedConstraints: ['category', 'privacy'], projects: ['consequence-rail']},
  ]);
  assert.deepEqual(diagnoseQuery(c, normalizeQuery({version: 1}, c)).minimalRelaxations, []);
  assert.deepEqual(diagnoseQuery(c, {...q, exclude: c.projects.map(p => p.id)}).minimalRelaxations, []);
});

test('minimum changes account for projects beyond the first 50 near misses', () => {
  const c = savedCatalog();
  const projects = Array.from({length: 60}, (_, i) => ({
    ...c.projects[0], id: 'test-' + i, category: 'publishing', tasks: ['write-profile'],
  }));
  const q = normalizeQuery({version: 1, filters: {category: ['agent-workflows'], task: ['gate-actions']}}, c);
  const result = diagnoseQuery({...c, projects}, q);
  assert.equal(result.nearMisses.length, 50);
  assert.equal(result.minimalRelaxations[0].projects.length, 60);
});

test('all repair choices use the full ordered cohort without rescanning each subset', () => {
  const seed = savedCatalog().projects[0];
  let reads = 0;
  const projects = Array.from({ length: 100 }, (_, n) => ({
    ...seed, id: 'item-' + (99 - n), tasks: [n % 3 ? 'study' : 'edit'],
    fork: n % 2 === 0, get summary() { reads++; return n % 5 ? 'guide' : 'book'; },
  }));
  const c = { projects };
  const q = normalizeQuery({ version: 1, text: 'book', exclude: ['ITEM-0'], filters: {
    fork: ['yes'], category: [seed.category], runtime: [seed.runtimes[0]],
    privacy: [seed.privacy], task: ['edit'],
  } }, c);
  const result = diagnoseQuery(c, q, { minimum: 90, simplify: true });
  assert.ok(reads < 1200);
  assert.equal(result.nearMisses.length, 50);
  assert.equal(result.target.choices[0].matchingIds.length, 99);
  for (const choice of [...result.target.choices, ...result.equivalentQueries]) {
    assert.deepEqual(choice.matchingIds, runQuery(c, choice.query).map(p => p.id));
  }
});
