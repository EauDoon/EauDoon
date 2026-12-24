import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { search, summarize } from '../lib/discover.mjs';
import { pinned, savedCatalog } from './fixture.mjs';
export const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../cli.mjs', import.meta.url)), ...pinned(args)], { encoding: 'utf8', timeout: 5000 });
test('search is case-insensitive, intersects words and returns parseable provenance', () => {
  const result = run('search', 'SYNTHETIC', 'payment', '--json');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).projects.map(p => p.id), ['operator-labs']);
  assert.match(run('search', 'unmatched-value').stdout, /No projects match/);
});
test('search hints follow unchanged results in text and JSON', () => {
  const text = run('search', 'payments');
  assert.equal(text.status, 0, text.stderr);
  assert.equal(text.stdout, 'No projects match.\n\nHints (results are unchanged):\n  payments: did you mean payment (1 match)?\n');
  const json = run('search', 'payments', '--json');
  assert.equal(json.status, 0, json.stderr);
  const parsed = JSON.parse(json.stdout);
  assert.deepEqual(parsed.projects, []);
  assert.equal(parsed.hints[0].suggestions[0].term, 'payment');
  assert.deepEqual(Object.keys(parsed), ['assessedOn', 'assessment', 'projects', 'hints']);
  const python = run('search', 'python');
  assert.equal(python.status, 0, python.stderr);
  assert.ok(python.stdout.startsWith(`${summarize(search(savedCatalog().projects, 'python'))}\n\nHints (results are unchanged):\n`), python.stdout);
  assert.match(python.stdout, /\n {2}python: list --runtime python matches 10 projects\n$/);
  // The hint is runnable as shown: list reaches the count it names.
  assert.equal(JSON.parse(run('list', '--runtime', 'python', '--json').stdout).projects.length, 10);
  assert.match(run('search', 'python', 'synthetic').stdout, /\n {2}python: replacing the word with --runtime python matches \d+ projects?\n$/);
  assert.doesNotMatch(run('search', 'python', '--runtime', 'python').stdout, /Hints/);
  // No hint, no key: a search with results keeps its 1.0.0 output.
  const matched = JSON.parse(run('search', 'SYNTHETIC', 'payment', '--json').stdout);
  assert.deepEqual(Object.keys(matched), ['assessedOn', 'assessment', 'projects']);
  assert.equal(run('search', 'unmatched-value').stdout, 'No projects match.\n');
  assert.doesNotMatch(run('list').stdout, /Hints/);
  const hostile = run('search', 'pay\u001b[31mments', 'pay‮ments');
  assert.equal(hostile.stdout, 'No projects match.\n');
});
test('validate counts owned entries and forks instead of calling every entry public', () => {
  const projects = savedCatalog().projects;
  const forks = projects.filter(p => p.fork).length;
  const result = run('validate');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `Valid catalog: ${projects.length} projects (${projects.length - forks} owned, ${forks} forks)\n`);
  assert.doesNotMatch(result.stdout, /public/);
  const dir = mkdtempSync(join(tmpdir(), 'catalog-validate-'));
  try {
    const catalog = savedCatalog();
    catalog.projects = [catalog.projects.find(p => p.fork), catalog.projects.find(p => !p.fork)];
    const snapshot = join(dir, 'snapshot.json');
    writeFileSync(snapshot, JSON.stringify(catalog));
    assert.equal(run('--catalog', snapshot, 'validate').stdout, 'Valid catalog: 2 projects (1 owned, 1 fork)\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('CLI fails on misspelled commands and options', () => {
  for (const args of [['seach'], ['list', '--jsno'], ['search'], ['validate', 'extra']]) assert.equal(run(...args).status, 1);
  assert.match(run('--help').stdout, /No installs/);
});
test('a whitespace-only search is rejected instead of matching every project', () => {
  for (const args of [['search', ' '], ['search', '   ', '--json'], ['search', '\u00a0'], ['search', '\t']]) {
    const result = run(...args);
    assert.equal(result.status, 1, `${args.join(' ')} should fail: ${result.stdout}`);
    assert.doesNotMatch(result.stdout, /operator-labs|agent-action-stack|No projects match/);
  }
  const listed = run('list', '--json');
  assert.equal(listed.status, 0, listed.stderr);
  assert.equal(JSON.parse(listed.stdout).projects.length, 18);
});
test('a single-dash flag is rejected instead of searched as a word', () => {
  for (const args of [['search', '-jsno'], ['list', '-json'], ['shortlist', '-replay-evidence'], ['search', '-'], ['search', '--']]) {
    const result = run(...args);
    assert.equal(result.status, 1, `${args.join(' ')} should fail`);
    assert.doesNotMatch(result.stdout, /No projects match/);
  }
  assert.match(run('search', '-jsno').stderr, /Unknown option/);
  assert.equal(run('search', 'reflection', '--json').status, 0);
});
test('filters intersect and never silently broaden invalid requests', () => {
  const result = run('list', '--runtime', 'python', '--privacy', 'local-after-setup', '--json');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).projects.map(p => p.id), ['agent-action-stack', 'constitutional-agent-testbench', 'operator-labs']);
  for (const args of [['list', '--runtime', 'ruby'], ['list', '--fork'], ['list', '--json', '--json'], ['list', '--runtime', 'node', '--runtime', 'python']]) assert.equal(run(...args).status, 1);
  assert.equal(JSON.parse(run('list', '--fork', 'yes', '--json').stdout).projects.length, 3);
});
test('detail binds setup guidance to a reviewed source without running it', () => {
  const result = run('show', 'MANDATEBOUND', '--json');
  assert.equal(result.status, 0, result.stderr);
  const p = JSON.parse(result.stdout);
  assert.equal(p.id, 'mandatebound');
  assert.match(p.start[0], new RegExp(p.source.revision));
  assert.match(p.boundary, /not determined/);
  assert.equal(run('show', 'unknown').status, 1);
  assert.equal(run('show', 'mandatebound', '--runtime', 'node').status, 1);
});
test('command help has no trailing space and task choices follow the task index', () => {
  const help = run('help', 'validate');
  assert.equal(help.status, 0, help.stderr);
  assert.equal(help.stdout.split('\n')[0], 'Usage: node cli.mjs [--catalog SNAPSHOT.json] validate');
  assert.equal(run('help', 'receipt').stdout.split('\n')[0], 'Usage: node cli.mjs [--catalog SNAPSHOT.json] receipt');
  const invalid = run('list', '--task', 'zz');
  assert.equal(invalid.status, 1);
  const choices = /Invalid --task\. Choose: (.+)$/m.exec(invalid.stderr)?.[1].split(', ');
  assert.deepEqual(choices, JSON.parse(run('tasks', '--json').stdout).map(x => x.task));
});
test('plain show prints the documented human detail', () => {
  const project = savedCatalog().projects.find(p => p.id === 'operator-labs');
  const result = run('show', 'operator-labs');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.ok(result.stdout.startsWith(`operator-labs\n${project.summary}\n`), result.stdout);
  assert.match(result.stdout, /\nStart here:\n1\. Read the assessed README: /);
  assert.ok(result.stdout.includes(`1. Read the assessed README: ${project.source.url}\n`));
  assert.match(result.stdout, /\nSource revision: [0-9a-f]{40}\n/);
  assert.ok(result.stdout.includes(`\nLimit: ${project.boundary}\n`));
  assert.match(result.stdout, /\n3\. Review the documented prerequisites/);
  assert.ok(result.stdout.includes(`\nStatic assessment: ${savedCatalog().assessedOn}\nLast audited: ${project.lastAudited}\nSource revision: `), result.stdout);
});
test('show and compare state each entry last audit, or that none is recorded', () => {
  const catalog = savedCatalog();
  const compared = run('compare', 'operator-labs', 'connect.md');
  assert.equal(compared.status, 0, compared.stderr);
  const rows = compared.stdout.split('\n');
  const audited = rows.findIndex(line => line.startsWith('| lastAudited |'));
  assert.ok(audited > rows.findIndex(line => line.startsWith('| fork |')));
  const date = id => catalog.projects.find(p => p.id === id).lastAudited;
  assert.equal(rows[audited], `| lastAudited | ${date('operator-labs')} | ${date('connect.md')} |`);
  const dir = mkdtempSync(join(tmpdir(), 'catalog-audit-'));
  try {
    delete catalog.projects.find(p => p.id === 'operator-labs').lastAudited;
    const snapshot = join(dir, 'snapshot.json');
    writeFileSync(snapshot, JSON.stringify(catalog));
    assert.match(run('--catalog', snapshot, 'show', 'operator-labs').stdout, /\nLast audited: not recorded\n/);
    assert.match(run('--catalog', snapshot, 'compare', 'operator-labs', 'connect.md').stdout, /\n\| lastAudited \| not recorded \| /);
    assert.equal(JSON.parse(run('--catalog', snapshot, 'show', 'operator-labs', '--json').stdout).lastAudited, undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('comparison preserves requested order and exposes limits', () => {
  const result = run('compare', 'mandatebound', 'consequence-rail', '--json');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).projects.map(p => p.id), ['mandatebound', 'consequence-rail']);
  assert.match(run('compare', 'hermes-agent', 'operator-labs').stdout, /provider-dependent/);
  for (const ids of [['mandatebound'], ['mandatebound', 'MANDATEBOUND'], ['missing', 'EauDoon']]) assert.equal(run('compare', ...ids).status, 1);
});
test('shortlist explains coverage and gaps without implying readiness', () => {
  const result = run('shortlist', 'replay-evidence', 'gate-actions', '--json');
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.matches[0].project.id, 'consequence-rail');
  assert.deepEqual(output.matches[0].missingTasks, []);
  assert.deepEqual(output.matches.find(m => m.project.id === 'mandatebound').missingTasks, ['gate-actions']);
  assert.match(output.note, /not a quality score/);
  assert.equal(run('shortlist', 'trade-money').status, 1);
  assert.equal(run('shortlist', 'replay-evidence', 'replay-evidence').status, 1);
  assert.ok(JSON.parse(run('tasks', '--json').stdout).some(x => x.task === 'reflect'));
});

test('related projects share declared tasks, retain source pins and exclude themselves', () => {
  const catalog = savedCatalog();
  const report = JSON.parse(run('related', 'CONSEQUENCE-RAIL').stdout);
  const selected = catalog.projects.find(project => project.id === report.id);
  const expected = catalog.projects.filter(project => project !== selected && project.tasks.some(t => selected.tasks.includes(t)));
  assert.deepEqual(report.matches.map(row => row.id).sort(), expected.map(project => project.id).sort());
  assert.ok(report.matches.length);
  for (const row of report.matches) {
    const project = expected.find(p => p.id === row.id);
    assert.deepEqual(row.sharedTasks, selected.tasks.filter(t => project.tasks.includes(t)));
    assert.equal(row.source, project.source.url);
  }
  assert.equal(run('related', 'missing-project').status, 1);
  assert.equal(run('related').status, 1);
});

test('copied GitHub links select one assessed entry and intersect with search terms', () => {
  const projects = savedCatalog().projects;
  for (const project of projects) {
    for (const word of [project.repository, project.repository + '/', project.repository + '#readme', project.repository + '.git',
      project.repository + '?tab=readme-ov-file',
      'EAUDOON/' + project.id, project.source.url]) {
      assert.deepEqual(search(projects, word), [project], word);
    }
  }
  const entry = projects.find(p => p.id === 'connect.md');
  assert.deepEqual(JSON.parse(run('search', entry.repository, entry.tasks[0], '--json').stdout).projects, [entry]);
  assert.deepEqual(JSON.parse(run('search', entry.repository, 'no-such-keyword', '--json').stdout).projects, []);
  assert.deepEqual(JSON.parse(run('search', entry.repository, '--fork', 'yes', '--json').stdout).projects, []);
  assert.equal(run('show', entry.source.url, '--json').stdout, run('show', entry.id, '--json').stdout);
  assert.equal(run('related', 'EauDoon/connect.md').stdout, run('related', entry.id).stdout);
  assert.equal(run('compare', entry.id, entry.repository).status, 1);
  assert.equal(run('compare', entry.repository, 'EauDoon/stable-desk').stdout, run('compare', entry.id, 'stable-desk').stdout);
});

test('partial paths, unrelated owners and stale README revisions cannot select a project', () => {
  const projects = savedCatalog().projects;
  const entry = projects.find(p => p.id === 'connect.md');
  const otherPin = entry.source.url.replace(entry.source.revision, '0'.repeat(40));
  for (const word of ['Other/connect.md', 'EauDoon/connect', entry.repository + '/issues', entry.repository + '.git/more', 'https://github.com/Other/connect.md.git', otherPin]) {
    assert.deepEqual(search(projects, word), []);
    assert.equal(run('show', word).status, 1);
  }
  assert.deepEqual(search(projects, 'connect'), projects.filter(p => [p.id, p.summary, p.category, ...p.tasks]
    .some(field => field.toLowerCase().includes('connect'))));
});

test('combine category results once and intersect with the remaining filters', () => {
  const ids = (category, ...args) => {
    const result = run('list', '--category', category, ...args, '--json');
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).projects.map(p => p.id);
  };
  const [a, b] = [...new Set(savedCatalog().projects.map(p => p.category))];
  const choices = [a, b].join(',');
  assert.deepEqual(ids(choices).sort(), [...ids(a), ...ids(b)].sort());
  const other = ['--fork', 'no'];
  assert.deepEqual(ids(choices, ...other).sort(), [...ids(a, ...other), ...ids(b, ...other)].sort());
  for (const value of [a + ',', a + ',' + a, a + ',typo']) {
    assert.match(run('list', '--category', value).stderr, /Invalid --category/);
  }
});

test('browser experience can be selected by kind or presence on a saved catalog', t => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-live-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const catalog = savedCatalog();
  const kinds = ['demo', 'tool', 'explainer'];
  kinds.forEach((kind, i) => {
    const p = catalog.projects[i];
    p.live = { kind, url: 'https://eaudoon.github.io/' + p.id + '/' };
  });
  const file = join(dir, 'catalog.json');
  writeFileSync(file, JSON.stringify(catalog));
  const list = (value, ...args) => {
    const result = run('--catalog', file, 'list', '--live', value, ...args, '--json');
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).projects.map(p => p.id);
  };
  kinds.forEach((kind, i) => assert.deepEqual(list(kind), [catalog.projects[i].id]));
  assert.deepEqual(list('yes').sort(), catalog.projects.slice(0, 3).map(p => p.id).sort());
  assert.deepEqual(list('no').sort(), catalog.projects.slice(3).map(p => p.id).sort());
  const first = catalog.projects[0];
  assert.deepEqual(list('demo', '--category', first.category), [first.id]);
  assert.deepEqual(list('demo', '--fork', first.fork ? 'no' : 'yes'), []);
  const search = run('--catalog', file, 'search', first.id, '--live', 'demo');
  assert.ok(search.stdout.includes('See a demo: ' + first.live.url), search.stderr);
  assert.match(run('list', '--live', 'site').stderr, /Invalid --live/);
  assert.match(run('save-query', join(dir, 'invalid.json'), '--live', 'tool').stderr, /Unknown option/);
});
