import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { savedCatalog } from './fixture.mjs';
import { replacementCover } from '../lib/discover.mjs';

test('task paths, filtered replacements and saved exclusions use the same CLI selection', t => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-route-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const snapshot = join(dir, 'snapshot.json');
  const query = join(dir, 'query.json');
  const catalog = savedCatalog();
  catalog.projects = catalog.projects.slice(0, 5);
  const tasks = [['first', 'second', 'lost'], ['first', 'middle'], ['second'], ['middle', 'last'], ['last']];
  catalog.projects.forEach((p, i) => { p.tasks = tasks[i]; });
  const [a, b, c, d, e] = catalog.projects.map(p => p.id);
  writeFileSync(snapshot, JSON.stringify(catalog));
  writeFileSync(query, JSON.stringify({ version: 1, exclude: [a, b].map(id => id.toLowerCase()) }));
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../cli.mjs', import.meta.url)),
    '--catalog', snapshot, 'related', a, ...args], { encoding: 'utf8', timeout: 5000 });
  const read = (...args) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const path = read('--path', e).path;
  assert.deepEqual(path.map(x => [x.from, x.to, x.sharedTasks]), [[a, b, ['first']], [b, d, ['middle']], [d, e, ['last']]]);
  assert.equal(path[2].source, catalog.projects[4].source.url);
  assert.equal(read('--path', e, '--query', query).path, null);
  assert.equal(read('--path', catalog.projects[1].repository).path.length, 1);
  assert.deepEqual(read('--cover').group.map(p => p.id).sort(), [b, c].sort());
  const partial = read('--cover', '--query', query);
  assert.deepEqual(partial.group.map(p => p.id), [c]);
  assert.deepEqual(partial.uncoveredTasks, ['first', 'lost']);
  assert.deepEqual(read('--cover', '--task', 'middle').group.map(p => p.id), [b]);
  for (const args of [['--path'], ['--path', a], ['--path', b, '--query', query],
    ['--cover', '--path', e], ['--cover', 'extra'], ['--cover', '--task', 'first', '--query', query]]) {
    assert.equal(run(...args).status, 1);
  }
});

test('a tempting broad match can require more replacements than the minimum', () => {
  const project = (id, tasks) => ({ id, tasks: [...tasks], source: { url: id } });
  const anchor = project('anchor', 'abcdef');
  const alternatives = [anchor, project('wide', 'abcd'), project('one', 'abe'), project('two', 'cdf')];
  assert.deepEqual(replacementCover(anchor, alternatives).group.map(p => p.id), ['one', 'two']);
  assert.deepEqual(replacementCover(anchor, [anchor]), { group: [], uncoveredTasks: anchor.tasks });
});
