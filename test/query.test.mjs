import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../lib/catalog.mjs';
import { normalizeQuery, runQuery, facets } from '../lib/query.mjs';
import { taskIndex } from '../lib/discover.mjs';

test('saved query uses alternatives within fields and intersections across fields', () => {
  const c = loadCatalog();
  const q = normalizeQuery({ version: 1, filters: { runtime: ['node', 'python'], privacy: ['local-after-setup'] }, exclude: ['OPERATOR-LABS'] }, c);
  const result = runQuery(c, q);
  assert.ok(result.some(p => p.id === 'mandatebound'));
  assert.ok(result.some(p => p.id === 'constitutional-agent-testbench'));
  assert.ok(result.every(p => p.privacy === 'local-after-setup' && p.id !== 'operator-labs'));
  for (const input of [{ version: 1, filters: { runtime: ['ruby'] } }, { version: 1, secret: true }, { version: 1, filters: { runtime: ['node', 'node'] } }, { version: 1, text: '\u202Ehidden' }]) assert.throws(() => normalizeQuery(input, c));
});

test('saved query length counts Unicode code points', () => {
  const catalog = loadCatalog();
  const query = text => normalizeQuery({ version: 1, text }, catalog);
  for (const word of ['a', '𠮷']) {
    const limit = word.repeat(256);
    assert.equal(query(limit).text, limit);
    assert.throws(() => query(limit + word), /256 visible characters/);
  }
});

test('facets preserve other constraints and show unavailable replacement choices', () => {
  const c = loadCatalog();
  const q = normalizeQuery({ version: 1, filters: { runtime: ['python'], category: ['publishing'] } }, c);
  const result = facets(c, q);
  assert.equal(result.total, 1);
  assert.equal(result.facets.runtime.find(x => x.value === 'python').selected, true);
  assert.equal(result.facets.runtime.find(x => x.value === 'assistant').count, 0);
  assert.equal(result.facets.runtime.find(x => x.value === 'node').count, 1);
  assert.equal(result.facets.category.find(x => x.value === 'decision-methods').count, runQuery(c, { ...q, filters: { ...q.filters, category: ['decision-methods'] } }).length);
});

test('whitespace-only query text cannot silently match every project', () => {
  const c = loadCatalog();
  for (const text of [' ', '   ', '\u00a0']) assert.throws(() => normalizeQuery({ version: 1, text }, c), /visible word/);
  assert.throws(() => normalizeQuery({ version: 1, text: '\u2028' }, c));
  const trimmed = normalizeQuery({ version: 1, text: '  synthetic payment  ' }, c);
  assert.equal(trimmed.text, 'synthetic payment');
  assert.equal(runQuery(c, normalizeQuery({ version: 1, text: '' }, c)).length, c.projects.length);
  assert.equal(runQuery(c, normalizeQuery({ version: 1 }, c)).length, c.projects.length);
});

test('line and paragraph separators are not query text', () => {
  const c = loadCatalog();
  for (const text of ['hello\u2028world', 'hello\u2029world']) assert.throws(() => normalizeQuery({ version: 1, text }, c));
});

test('task tags are listed in case-insensitive catalog order', () => {
  const projects = [
    { id: 'b', summary: 'Second', category: 'discovery', runtimes: ['node'], privacy: 'public-content', fork: false, tasks: ['Zebra', 'apple'] },
    { id: 'a', summary: 'First', category: 'discovery', runtimes: ['node'], privacy: 'public-content', fork: false, tasks: ['gate-actions', 'Apple'] },
  ];
  assert.deepEqual(taskIndex(projects).map(item => item.task), ['Apple', 'apple', 'gate-actions', 'Zebra']);
  const catalog = { assessedOn: '2026-09-23', projects };
  const listed = facets(catalog, normalizeQuery({ version: 1 }, catalog)).facets.task.map(item => item.value);
  assert.deepEqual(listed, ['Apple', 'apple', 'gate-actions', 'Zebra']);
});

test('filter values are stored in case-insensitive catalog order', () => {
  const catalog = { projects: [{ tasks: ['Zebra', 'apple', 'reflect'] }] };
  const query = normalizeQuery({ version: 1, filters: { task: ['Zebra', 'apple'] } }, catalog);
  assert.deepEqual(query.filters.task, ['apple', 'Zebra']);
  assert.deepEqual(query, normalizeQuery({ version: 1, filters: { task: ['apple', 'Zebra'] } }, catalog));
  assert.deepEqual(normalizeQuery({ version: 1, filters: { runtime: ['python', 'node'] } }, loadCatalog()).filters.runtime, ['node', 'python']);
});

test('explicit null fields cannot silently broaden an authored brief', () => {
  const c = loadCatalog();
  for (const field of ['text','filters','exclude']) assert.throws(() => normalizeQuery({ version: 1, [field]: null }, c));
});

test('facet counts agree with independent replacements without re-reading every summary for every choice', () => {
  const c = loadCatalog();
  const q = normalizeQuery({ version: 1, text: 'a', filters: { runtime: ['node','python'], category: ['publishing'] }, exclude: ['stable-desk'] }, c);
  let reads = 0;
  const observed = { ...c, projects: c.projects.map(p => ({ ...p, get summary() { reads++; return p.summary; } })) };
  const result = facets(observed, q);
  assert.equal(result.total, runQuery(c, q).length);
  for (const [key, rows] of Object.entries(result.facets)) {
    for (const row of rows) assert.equal(row.count, runQuery(c, { ...q, filters: { ...q.filters, [key]: [row.value] } }).length);
  }
  assert.ok(reads <= c.projects.length, 'search the catalog at most once across all facet choices');
});

test('toggle counts agree with separately edited briefs including overlapping choices and clearing', () => {
  const catalog = loadCatalog();
  for (const runtime of [[], ['node'], ['node', 'python'], ['browser', 'node', 'python']]) {
    const q = normalizeQuery({ version: 1, text: 'evidence', exclude: ['agent-team-os'], filters: { runtime, privacy: ['local-after-setup'] } }, catalog);
    const report = facets(catalog, q, { toggle: true });
    for (const [key, rows] of Object.entries(report.facets)) {
      for (const row of rows) {
        const old = q.filters[key] ?? [];
        const next = row.selected ? old.filter(v => v !== row.value) : [...old, row.value];
        const edited = normalizeQuery({ ...q, filters: { ...q.filters, [key]: next } }, catalog);
        assert.equal(row.count, runQuery(catalog, edited).length, key + ' ' + row.value);
        assert.equal(row.action, !next.length ? 'clear' : row.selected ? 'remove' : 'add');
      }
    }
  }
  const task = taskIndex(catalog.projects).slice(0, 20).map(t => t.task);
  const q = normalizeQuery({ version: 1, filters: { task } }, catalog);
  const unavailable = facets(catalog, q, { toggle: true }).facets.task.filter(r => !r.selected);
  assert.ok(unavailable.length && unavailable.every(r => r.action === 'limit' && r.count === null));
});

test('task directory visits each project once and keeps ordered case-distinct memberships', () => {
  let reads = 0;
  const projects = ['Zoo', 'air', 'Bay'].map(id => ({
    id, get tasks() { reads++; return [id === 'Zoo' ? 'Task' : 'task', 'audit', 'audit']; },
  }));
  assert.deepEqual(taskIndex(projects), [
    { task: 'audit', projects: ['air', 'Bay', 'Zoo'] },
    { task: 'Task', projects: ['Zoo'] },
    { task: 'task', projects: ['air', 'Bay'] },
  ]);
  assert.equal(reads, projects.length);
});
