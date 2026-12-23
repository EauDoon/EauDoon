import test from 'node:test';
import assert from 'node:assert/strict';
import { displayDate, loadCatalog, validate } from '../lib/catalog.mjs';

test('the published catalog holds 20 distinct pinned projects', () => {
  const c = loadCatalog();
  assert.equal(c.projects.length, 20);
  assert.equal(c.projects.filter(p => p.fork).length, 3);
  assert.deepEqual(validate(c), []);
});
test('rejects malformed, unknown, duplicate and injected catalog values', () => {
  for (const mutate of [
    c => c.projects.push(c.projects[0]), c => c.projects[0].repository = 'https://example.com',
    c => c.projects[0].source.revision = 'main', c => c.projects[0].summary = '\u001b[31m',
    c => c.projects[0].runtimes = ['unknown'], c => c.projects[0].secret = 'unexpected',
    c => c.assessedOn = '2026-02-31', c => c.projects[0].source = null,
    c => c.projects[0].summary = 'hidden\u202Etext', c => c.projects[0].boundary = 'x'.repeat(1001),
    c => c.projects[0].summary = ' ', c => c.projects[0].boundary = '  \t', c => c.assessment = '   ',
    c => c.projects[0].summary = 'hello\u2028world', c => c.projects[0].boundary = 'limit\u2029here', c => c.assessment = 'note\u2028today',
    c => c.projects[0].summary = ' ', c => c.projects[0].summary = ' ',
  ]) { const c = loadCatalog(); mutate(c); assert.ok(validate(c).length); }
  assert.ok(validate(null).length);
});
test('task tags that differ only by case are one tag', () => {
  const c = loadCatalog();
  const tasks = c.projects[0].tasks;
  c.projects[0].tasks = ['reflect', 'Reflect'];
  assert.ok(validate(c).some(error => error.includes('classification')));
  c.projects[0].tasks = ['REFLECT', 'reflect'];
  assert.ok(validate(c).some(error => error.includes('classification')));
  c.projects[0].tasks = tasks;
  assert.deepEqual(validate(c), []);
});
test('name, license and live page are optional and checked', () => {
  const base = loadCatalog();
  const bare = structuredClone(base);
  for (const p of bare.projects) { delete p.name; delete p.license; delete p.live; }
  assert.deepEqual(validate(bare), []);
  const id = base.projects[0].id;
  for (const live of [
    { url: `https://eaudoon.github.io/${id}/`, kind: 'tool' },
    { url: `https://eaudoon.github.io/${id}/demo.html`, kind: 'demo' },
    { url: 'https://some-app.vercel.app', kind: 'explainer' },
  ]) {
    const c = structuredClone(base); c.projects[0].live = live;
    assert.deepEqual(validate(c), [], live.url);
  }
  for (const live of [
    'https://eaudoon.github.io/', null, {}, { url: `https://eaudoon.github.io/${id}/` },
    { url: `https://eaudoon.github.io/${id}/`, kind: 'video' },
    ...[`http://eaudoon.github.io/${id}/`, 'https://eaudoon.github.io/another-project/', `https://eaudoon.github.io/${id}/../other/`,
      `https://eaudoon.github.io/${id}/?q=1`, `https://eaudoon.github.io/${id}/#top`, `https://user@eaudoon.github.io/${id}/`,
      `https://eaudoon.github.io:8443/${id}/`, 'https://vercel.app', 'https://a.b.vercel.app', 'https://app.vercel.app.example.com', 'javascript:alert(1)',
    ].map(url => ({ url, kind: 'tool' })),
  ]) {
    const c = structuredClone(base); c.projects[0].live = live;
    assert.equal(validate(c).length, 1, JSON.stringify(live));
  }
  for (const [key, value] of [['name', ''], ['name', 'x'.repeat(61)], ['name', 'a\u202Eb'], ['license', 7], ['license', '<b>MIT</b>']]) {
    const c = structuredClone(base); c.projects[0][key] = value;
    assert.equal(validate(c).length, 1, `${key} ${value}`);
  }
});
test('dates show as day, month name and year', () => {
  assert.equal(displayDate('2027-01-05'), '05 Jan 2027');
  assert.equal(displayDate('2026-12-31'), '31 Dec 2026');
});
