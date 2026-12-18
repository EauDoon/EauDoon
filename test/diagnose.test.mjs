import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../lib/catalog.mjs';
import { normalizeQuery } from '../lib/query.mjs';
import { diagnoseQuery } from '../lib/diagnose.mjs';

test('diagnosis explains no results without changing or relaxing exclusions', () => {
  const c = loadCatalog();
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
  const c = loadCatalog();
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
  const c = loadCatalog();
  const projects = Array.from({length: 60}, (_, i) => ({
    ...c.projects[0], id: 'test-' + i, category: 'publishing', tasks: ['write-profile'],
  }));
  const q = normalizeQuery({version: 1, filters: {category: ['agent-workflows'], task: ['gate-actions']}}, c);
  const result = diagnoseQuery({...c, projects}, q);
  assert.equal(result.nearMisses.length, 50);
  assert.equal(result.minimalRelaxations[0].projects.length, 60);
});
