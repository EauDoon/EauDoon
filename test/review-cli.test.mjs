import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readJson } from '../lib/catalog.mjs';
import { pinned, savedCatalog } from './fixture.mjs';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...pinned(args)], { encoding: 'utf8', timeout: 5000 });
const parsed = (...args) => { const result = run(...args); assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout); };
function workspace(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-review-'));
  try { fn((name, value) => { const path = join(dir, name); if (value !== undefined) writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value)); return path; }); }
  finally { for (const name of readdirSync(dir)) unlinkSync(join(dir, name)); rmdirSync(dir); }
}

test('global catalog selection reproduces discovery and receipts from a supplied snapshot', () => workspace(file => {
  const catalog = savedCatalog(); catalog.projects = catalog.projects.filter(p => p.id === 'operator-labs');
  const snapshot = file('snapshot.json', catalog);
  assert.deepEqual(parsed('--catalog', snapshot, 'list', '--json').projects.map(p => p.id), ['operator-labs']);
  assert.equal(parsed('--catalog', snapshot, 'receipt').projectCount, 1);
  assert.equal(run('--catalog', snapshot, 'show', 'mandatebound').status, 1);
  assert.equal(run('--catalog').status, 1);
  assert.equal(run('--catalog', file('bad.json', {}), 'list').status, 1);
}));

test('workflow help is command-specific and needs no readable catalog or output', () => workspace(file => {
  for (const args of [['export', '--help'], ['help', 'export'], ['--catalog', file('missing.json'), 'export', '--help']]) {
    const result = run(...args); assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /export QUERY.json FORMAT NEW-OUTPUT/);
  }
  assert.equal(run('help', 'unknown').status, 1);
  assert.equal(run('export', '--help', 'extra').status, 1);
}));

// `--help export` used to exit 1 with "Help accepts at most one command",
// although `help export` and `export --help` both printed the usage line.
test('--help before a command prints the same usage as help and COMMAND --help', () => {
  const expected = run('help', 'export');
  for (const args of [['--help', 'export'], ['--help', 'list'], ['--help', 'validate']]) {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, run('help', args[1]).stdout);
    assert.equal(result.stderr, '');
  }
  assert.equal(run('--help', 'export').stdout, expected.stdout);
  assert.equal(run('--help', 'unknown').status, 1);
  assert.equal(run('--help', 'export', 'extra').status, 1);
  assert.doesNotMatch(run('--help', 'PRIVATE_MARKER').stderr, /PRIVATE_MARKER/);
});

test('CLI diagnostics do not reveal paths or terminal control arguments', () => workspace(file => {
  for (const args of [['query', file('PRIVATE_MARKER.json')], ['show', '\u001b[31mPRIVATE_MARKER'], ['list', '--PRIVATE_MARKER']]) {
    const result = run(...args); assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /PRIVATE_MARKER|\u001b|catalog-review-/);
    assert.match(result.stderr, /^catalog: /);
  }
  const query = file('query.json', { version: 1 }); const output = file('PRIVATE_MARKER.csv', 'keep');
  assert.doesNotMatch(run('export', query, 'csv', output).stderr, /PRIVATE_MARKER/);
  assert.equal(readFileSync(output, 'utf8'), 'keep');
}));

test('JSON inputs reject excessive nesting before recursive receipt processing', () => workspace(file => {
  const nested = depth => '['.repeat(depth) + '0' + ']'.repeat(depth);
  assert.ok(Array.isArray(readJson(file('allowed.json', nested(64)))));
  assert.throws(() => readJson(file('deep.json', nested(65))), /nesting exceeds 64/);
  const result = run('verify-receipt', file('receipt.json', nested(10000)));
  assert.equal(result.status, 1); assert.match(result.stderr, /nesting exceeds 64/);
  assert.doesNotMatch(result.stderr, /call stack|RangeError/);
  assert.equal(readJson(file('string.json', JSON.stringify('['.repeat(1000)))), '['.repeat(1000));
}));

test('NDJSON export retains provenance for both matching and empty selections', () => workspace(file => {
  for (const text of ['', 'unmatched-query-value']) {
    const query = file('query.json', { version: 1, text }); const target = file(text ? 'empty.ndjson' : 'all.ndjson');
    parsed('export', query, 'ndjson', target);
    const records = readFileSync(target, 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(records[0].kind, 'selection'); assert.equal(records[0].total, records.length - 1);
    assert.equal(records[0].query.text, text); assert.equal(records[0].assessedOn, savedCatalog().assessedOn);
    assert.ok(records.slice(1).every(row => row.kind === 'project' && row.project.source.revision.length === 40 && row.project.boundary));
    const again = file(text ? 'empty-again.ndjson' : 'all-again.ndjson'); parsed('export', query, 'ndjson', again);
    assert.deepEqual(readFileSync(target), readFileSync(again));
    assert.equal(run('export', query, 'ndjson', target).status, 1);
  }
}));

test('save-query carries an interactive search into reusable workflows without overwrites', () => workspace(file => {
  const target = file('brief.json');
  const result = parsed('save-query', target, 'synthetic', 'payment', '--runtime', 'python');
  assert.equal(result.status, 'written');
  const saved = JSON.parse(readFileSync(target, 'utf8'));
  assert.deepEqual(saved, { version: 1, text: 'synthetic payment', filters: { runtime: ['python'] }, exclude: [] });
  assert.deepEqual(parsed('query', target).projects, parsed('search', 'synthetic', 'payment', '--runtime', 'python', '--json').projects);
  assert.equal(run('save-query', target).status, 1);
  assert.deepEqual(JSON.parse(readFileSync(target, 'utf8')), saved);
  const invalid = file('invalid.json'); assert.equal(run('save-query', invalid, '--runtime', 'unsupported').status, 1);
  assert.throws(() => readFileSync(invalid));
  assert.equal(run('save-query', invalid, '--json').status, 1);
}));

test('save-query combines alternatives and resolves exclusions before writing', () => workspace(file => {
  const target = file('review.json');
  const args = ['--runtime', 'python', '--runtime', 'browser', '--fork', 'no',
    '--exclude', 'stable-desk', '--exclude', 'EauDoon/crypto-research-desk'];
  const saved = parsed('save-query', target, ...args).query;
  assert.deepEqual(saved, { version: 1, text: '', filters: { runtime: ['browser', 'python'], fork: ['no'] },
    exclude: ['crypto-research-desk', 'stable-desk'] });
  const expected = savedCatalog().projects.filter(p => !p.fork && !saved.exclude.includes(p.id)
    && p.runtimes.some(value => ['browser', 'python'].includes(value)));
  assert.deepEqual(parsed('query', target).projects.map(p => p.id).sort(), expected.map(p => p.id).sort());
  const invalid = file('invalid.json');
  for (const more of [['--runtime', 'python'], ['--exclude'], ['--exclude', 'not-listed-here'],
    ['--exclude', 'https://github.com/EauDoon/stable-desk']]) {
    assert.equal(run('save-query', invalid, ...args, ...more).status, 1);
    assert.throws(() => readFileSync(invalid));
  }
  assert.equal(run('list', '--runtime', 'python', '--runtime', 'browser').status, 1);
  assert.equal(run('search', 'local', '--exclude', 'stable-desk').status, 1);
}));

test('batch evaluates named briefs atomically and exposes empty results', () => workspace(file => {
  const request = { version: 1, queries: [{ id: 'payments', query: { version: 1, text: 'synthetic payment' } }, { id: 'empty', query: { version: 1, text: 'no-matching-value' } }] };
  const input = file('batch.json', request); const result = parsed('batch', input);
  assert.equal(result.emptyCount, 1); assert.equal(result.catalogDigest.length, 64);
  assert.deepEqual(result.results.map(row => row.ids), [['operator-labs'], []]);
  assert.deepEqual(result, parsed('batch', input));
  for (const invalid of [{ ...request, extra: true }, { ...request, queries: [] }, { ...request, queries: Array(21).fill(request.queries[0]) }, { ...request, queries: [...request.queries, request.queries[0]] }, { ...request, queries: [request.queries[0], { id: 'bad', query: { version: 2 } }] }]) {
    const failure = run('batch', file('bad.json', invalid)); assert.equal(failure.status, 1); assert.equal(failure.stdout, '');
  }
}));

test('coverage matrix exposes task owners and uncovered requirements without inventing integration', () => workspace(file => {
  const query = file('query.json', { version: 1, text: 'mandatebound' });
  const tasks = file('tasks.json', { tasks: ['replay-evidence', 'gate-actions'] });
  const result = parsed('coverage', query, tasks);
  assert.deepEqual(result.rows.map(row => row.coveredBy), [['mandatebound'], []]);
  assert.deepEqual(result.missingTasks, ['gate-actions']); assert.ok(result.projects[0].boundary);
  const excluded = file('none.json', { version: 1, text: 'mandatebound', exclude: ['mandatebound'] });
  assert.deepEqual(parsed('coverage', excluded, tasks).missingTasks, ['replay-evidence', 'gate-actions']);
  assert.equal(run('coverage', query, file('bad.json', { tasks: ['unknown-task'] })).status, 1);
}));

test('brief comparison separates requirement changes from resulting membership changes', () => workspace(file => {
  const before = file('before.json', { version: 1, text: 'synthetic payment' });
  const after = file('after.json', { version: 1, text: 'mandatebound' });
  const result = parsed('compare-queries', before, after);
  assert.deepEqual(result.entered, ['mandatebound']); assert.deepEqual(result.left, ['operator-labs']); assert.deepEqual(result.shared, []);
  assert.deepEqual(result.changedConstraints, ['text']); assert.notEqual(result.before.queryDigest, result.after.queryDigest);
  const same = parsed('compare-queries', before, before);
  assert.deepEqual(same.entered, []); assert.deepEqual(same.left, []); assert.deepEqual(same.shared, ['operator-labs']);
  assert.equal(same.before.queryDigest, same.after.queryDigest);
  assert.equal(run('compare-queries', before, file('bad.json', { version: 1, filters: { unsupported: [] } })).status, 1);
}));

test('freshness uses explicit calendar dates with inclusive thresholds and future detection', () => workspace(file => {
  const catalog = savedCatalog(); catalog.assessedOn = '2024-02-28'; const snapshot = file('snapshot.json', catalog);
  const check = (date, maximum) => parsed('--catalog', snapshot, 'freshness', date, maximum);
  assert.equal(check('2024-02-29', '1').status, 'within-threshold');
  assert.equal(check('2024-03-01', '1').status, 'stale'); assert.equal(check('2024-03-01', '1').ageDays, 2);
  assert.equal(check('2024-02-27', '1').status, 'future-assessment');
  assert.deepEqual(check('2024-03-01', '1'), check('2024-03-01', '1'));
  for (const [date, max] of [['2024-02-30', '1'], ['today', '1'], ['2024-03-01', '-1'], ['2024-03-01', '1.5'], ['2024-03-01', '36501']]) assert.equal(run('--catalog', snapshot, 'freshness', date, max).status, 1);
}));

test('freshness reports each entry audit age against the same date and threshold', () => workspace(file => {
  const catalog = savedCatalog(); catalog.assessedOn = '2024-02-28';
  const ids = catalog.projects.map(p => p.id).sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1);
  const set = (id, date) => { const p = catalog.projects.find(x => x.id === id); if (date === undefined) delete p.lastAudited; else p.lastAudited = date; };
  for (const id of ids) set(id, '2024-02-28');
  const [inside, edge, stale, future, missing] = ids;
  set(inside, '2024-02-27'); set(edge, '2024-01-31'); set(stale, '2024-01-30'); set(future, '2024-03-02'); set(missing, undefined);
  const snapshot = file('snapshot.json', catalog);
  const result = parsed('--catalog', snapshot, 'freshness', '2024-03-01', '30');
  // The catalog-wide fields are what 1.0.0 printed.
  assert.deepEqual({ ...result, projects: undefined, note: undefined }, { assessedOn: '2024-02-28', asOf: '2024-03-01', maximumDays: 30, ageDays: 2, status: 'within-threshold', catalogDigest: result.catalogDigest, projects: undefined, note: undefined });
  assert.equal(result.catalogDigest, parsed('--catalog', snapshot, 'receipt').digest);
  assert.match(result.note, /^Ages of the declared catalog assessment and of each entry's last audit\. .*Entry ages describe when each catalog entry was last reviewed, not project maintenance\.$/);
  assert.doesNotMatch(result.note, /assessment only/, 'the report covers each entry too');
  assert.deepEqual(result.projects.map(p => p.id), ids, 'catalog id order');
  const entry = id => result.projects.find(p => p.id === id);
  assert.deepEqual(entry(inside), { id: inside, lastAudited: '2024-02-27', ageDays: 3, status: 'within-threshold' });
  assert.deepEqual(entry(edge), { id: edge, lastAudited: '2024-01-31', ageDays: 30, status: 'within-threshold' }, 'the threshold is inclusive');
  assert.deepEqual(entry(stale), { id: stale, lastAudited: '2024-01-30', ageDays: 31, status: 'stale' });
  assert.deepEqual(entry(future), { id: future, lastAudited: '2024-03-02', ageDays: -1, status: 'future-assessment' });
  assert.deepEqual(entry(missing), { id: missing, lastAudited: null, ageDays: null, status: 'unrecorded' });
  assert.ok(result.projects.every(p => p.ageDays === null || Number.isInteger(p.ageDays)));
}));

test('large piped receipts and batch reports remain complete JSON', () => workspace(file => {
  const catalog = savedCatalog(); const prototype = catalog.projects.find(p => p.id === 'operator-labs');
  catalog.projects = Array.from({ length: 1000 }, (_, i) => {
    const id = `synthetic-project-${String(i).padStart(4, '0')}`; const repository = `https://github.com/EauDoon/${id}`;
    return { ...prototype, id, repository, source: { revision: prototype.source.revision, url: `${repository}/blob/${prototype.source.revision}/README.md` } };
  });
  const snapshot = file('large.json', catalog);
  assert.equal(parsed('--catalog', snapshot, 'receipt').sources.length, 1000);
  const briefs = file('briefs.json', { version: 1, queries: Array.from({ length: 20 }, (_, i) => ({ id: `brief-${i}`, query: { version: 1 } })) });
  const result = parsed('--catalog', snapshot, 'batch', briefs);
  assert.equal(result.results.length, 20); assert.ok(result.results.every(row => row.ids.length === 1000));
}));

test('resilience CLI preserves exclusions, baseline gaps and its help contract', () => workspace(file => {
  const query = file('query.json', { version: 1, text: 'mandatebound' });
  const tasks = file('tasks.json', { tasks: ['replay-evidence', 'gate-actions'] });
  const result = parsed('resilience', query, tasks);
  assert.deepEqual(result.missingTasks, ['gate-actions']);
  assert.deepEqual(result.criticalProjects, ['mandatebound']);
  assert.deepEqual(result.removals, [{ id: 'mandatebound', newlyMissingTasks: ['replay-evidence'], missingTasks: ['replay-evidence', 'gate-actions'] }]);
  assert.match(run('resilience', '--help').stdout, /resilience QUERY.json TASKS.json/);
  assert.equal(run('resilience', query).status, 1);
  assert.equal(run('resilience', query, tasks, 'extra').status, 1);
}));

test('a project batch combines overlapping briefs and keeps exclusions and empty briefs visible', () => workspace(file => {
  const brief = (id, task, exclude = []) => ({ id, query: { version: 1, filters: { task: [task] }, exclude } });
  const queries = [brief('Replay', 'replay-evidence'), brief('Gate', 'gate-actions'),
    brief('Narrow', 'replay-evidence', ['mandatebound']), brief('Empty', 'gate-actions', ['consequence-rail'])];
  const input = file('briefs.json', { version: 1, queries });
  const before = readFileSync(input);
  const original = parsed('batch', input);
  const grouped = parsed('batch', input, '--by-project');
  assert.equal(grouped.projectCount, 3);
  assert.deepEqual(grouped.projects.map(p => [p.id, p.briefs]), [
    ['agent-action-stack', ['Replay', 'Narrow']],
    ['consequence-rail', ['Replay', 'Gate', 'Narrow']],
    ['mandatebound', ['Replay']],
  ]);
  for (const project of grouped.projects) {
    const entry = savedCatalog().projects.find(p => p.id === project.id);
    assert.deepEqual(project.source, entry.source);
    assert.equal(project.boundary, entry.boundary);
  }
  assert.deepEqual(grouped.emptyBriefs, ['Empty']);
  assert.deepEqual(grouped.briefs, original.results.map(({ id, total, queryDigest }) => ({ id, total, queryDigest })));
  const empty = file('empty.json', { version: 1, queries: queries.slice(-1) });
  assert.deepEqual(parsed('batch', empty, '--by-project').projects, []);
  assert.deepEqual(readFileSync(input), before);
  assert.match(run('batch', '--help').stdout, /--by-project/);
  const duplicate = file('duplicate.json', { version: 1, queries: [...queries, brief('GATE', 'gate-actions')] });
  for (const args of [[duplicate, '--by-project'], [input, '--by-project', '--by-project'], [input, '--unknown']]) {
    const failed = run('batch', ...args);
    assert.equal(failed.status, 1);
    assert.equal(failed.stdout, '');
  }
}));

test('minimum reading list covers every nonempty brief with stable ties and per-brief exclusions', () => workspace(file => {
  const brief = (id, task, exclude = []) => ({ id, query: { version: 1, filters: { task: [task] }, exclude } });
  const queries = [brief('Replay', 'replay-evidence'), brief('Review', 'review-evidence'),
    brief('Empty', 'gate-actions', ['consequence-rail'])];
  const input = file('briefs.json', { version: 1, queries });
  const before = readFileSync(input);
  const all = parsed('batch', input, '--by-project');
  const result = parsed('batch', input, '--minimum');
  assert.equal(result.candidateCount, all.projectCount);
  assert.equal(result.projectCount, 1);
  assert.deepEqual(result.projects, all.projects.filter(p => p.id === 'mandatebound'));
  assert.deepEqual(result.briefs, all.briefs);
  assert.deepEqual(result.emptyBriefs, ['Empty']);
  assert.deepEqual(readFileSync(input), before);
  assert.match(run('batch', '--help').stdout, /--minimum/);
  const narrow = file('narrow.json', { version: 1, queries: [
    brief('Replay', 'replay-evidence', ['MANDATEBOUND']), queries[1],
  ] });
  assert.deepEqual(parsed('batch', narrow, '--minimum').projects.map(p => p.id), ['agent-action-stack', 'agent-team-os']);
  const empty = file('empty.json', { version: 1, queries: queries.slice(-1) });
  assert.deepEqual(parsed('batch', empty, '--minimum').projects, []);
  const duplicate = file('duplicate.json', { version: 1, queries: [...queries, queries[0]] });
  for (const args of [[input, '--minimum', '--by-project'], [duplicate, '--minimum']]) {
    const failure = run('batch', ...args);
    assert.equal(failure.status, 1);
    assert.equal(failure.stdout, '');
  }
}));

test('minimum list avoids a greedy dead end and keeps a match in the twentieth brief', () => workspace(file => {
  const catalog = savedCatalog();
  const template = catalog.projects[0];
  // A matches four tasks, but then E and F need separate sources. B and C cover all six.
  catalog.projects = ['abcd', 'abe', 'cdf', 'e', 'f', 'abe'].map((tasks, i) => {
    const id = 'abcdef'[i];
    const repository = 'https://github.com/EauDoon/' + id;
    const source = { revision: template.source.revision, url: repository + '/blob/' + template.source.revision + '/README.md' };
    return { ...template, id, tasks: [...tasks], repository, source };
  }).reverse();
  const snapshot = file('catalog.json', catalog);
  const queries = Array.from({ length: 20 }, (_, i) => ({
    id: 'brief-' + i, query: { version: 1, filters: { task: [i === 19 ? 'f' : 'abcde'[i % 5]] } },
  }));
  const input = file('briefs.json', { version: 1, queries });
  const result = parsed('--catalog', snapshot, 'batch', input, '--minimum');
  assert.deepEqual(result.projects.map(p => p.id), ['b', 'c']);
  assert.equal(result.projects[1].briefs.at(-1), 'brief-19');
  assert.equal(result.candidateCount, 6);
}));

test('reserve planning slots before choosing additions and explaining a shortfall', () => workspace(file => {
  const query = 'docs/examples/local-evidence.query.json';
  const tasks = 'docs/examples/evidence.tasks.json';
  const args = ['plan', query, tasks, '2', '--include', 'EauDoon/mandatebound'];
  const plan = parsed(...args, '--require', 'gate-actions');
  assert.deepEqual(plan.projects.map(p => p.id), ['consequence-rail', 'mandatebound']);
  const tied = parsed(...args, '--alternatives');
  assert.deepEqual(tied.alternatives.map(row => row.projectIds), [['constitutional-agent-testbench', 'mandatebound']]);
  const empty = parsed(...args, '--require', 'validate-policy', '--require', 'gate-actions');
  assert.deepEqual(empty.projects, []);
  assert.deepEqual(empty.requirementGap, { minimumProjects: 3, unavailableTasks: [] });
  assert.equal(run(...args, '--include', 'MANDATEBOUND').status, 1);
  const excluded = file('q.json', { version: 1, exclude: ['mandatebound'] });
  assert.equal(run('plan', excluded, tasks, '1', '--include', 'mandatebound').status, 1);
}));

test('joint source losses preserve pre-existing gaps and identify the last remaining source', () => workspace(file => {
  const query = 'docs/examples/local-evidence.query.json';
  const tasks = file('tasks.json', { tasks: ['gate-actions', 'publish-profile', 'replay-evidence', 'validate-policy'] });
  const args = ['resilience', query, tasks, '--without', 'agent-action-stack', '--without', 'consequence-rail'];
  const pair = parsed(...args);
  assert.deepEqual(pair.scenario.newlySingleSource, [{ task: 'replay-evidence', coveredBy: ['mandatebound'] }]);
  const all = parsed(...args, '--without', 'mandatebound');
  assert.deepEqual(all.scenario.newlyMissingTasks, ['gate-actions', 'replay-evidence']);
  assert.deepEqual(all.scenario.missingTasks, ['gate-actions', 'publish-profile', 'replay-evidence']);
  assert.deepEqual(all.removals, pair.removals);
  assert.equal(run(...args, '--without', 'EauDoon/agent-action-stack').status, 1);
  assert.equal(run(...args, '--without', 'stable-desk').status, 1);
  assert.equal(run(...args, '--without').status, 1);
}));

test('resilience finds joint risks and the minimum recovery set without widening the brief', () => workspace(file => {
  const c = savedCatalog();
  c.projects = c.projects.slice(0, 7);
  const rows = [['a','b','c','d'], ['a','b','e'], ['c','d','f'], ['e'], ['f'], ['z'], ['a','b','c','d','e','f','gap']];
  c.projects.forEach((p, i) => { p.tasks = rows[i]; });
  const ids = c.projects.map(p => p.id);
  const args = ['--catalog', file('local.json', c), 'resilience',
    file('q.json', { version: 1, exclude: [ids[6]] }), file('t.json', { tasks: [...'abcdefz', 'gap'] })];
  const pairs = parsed(...args, '--pairs').jointLosses;
  assert.deepEqual(pairs.map(p => p.newlyMissingTasks), [['a','b'], ['c','d'], ['e'], ['f']]);
  const lost = ids.slice(0, 5).flatMap(id => ['--without', id]);
  const result = parsed(...args, '--restore', ...lost, '--pairs');
  assert.deepEqual(result.jointLosses, []);
  assert.deepEqual(result.missingTasks, ['gap']);
  assert.deepEqual(result.scenario.restoration.projects.map(p => p.id), ids.slice(1, 3).sort());
  assert.equal(run(...args, '--restore').status, 1);
  assert.equal(run(...args, '--pairs', '--pairs').status, 1);
  assert.equal(run(...args, ...lost, '--restore', '--restore').status, 1);
}));

test('diagnose finds every smallest expansion and shortest equivalent query while preserving exclusions', () => workspace(file => {
  const c = savedCatalog();
  c.projects = c.projects.slice(0, 5);
  const rows = [[true, 'node', 'core', 'opal'], [true, 'python', 'side', 'opal'],
    [false, 'node', 'side', 'opal'], [true, 'python', 'core', 'silver'], [true, 'node', 'core', 'opal']];
  for (const [index, [fork, runtime, task, summary]] of rows.entries()) {
    Object.assign(c.projects[index], { fork, runtimes: [runtime], tasks: [task], summary });
  }
  const excluded = c.projects[4].id;
  const brief = { version: 1, text: 'opal', filters: { fork: ['yes'], runtime: ['node'], task: ['core'] }, exclude: [excluded] };
  const args = ['--catalog', file('catalog.json', c), 'diagnose', file('query.json', brief)];
  const original = parsed(...args);
  assert.deepEqual(original.matchingIds, [c.projects[0].id]);
  const { target, ...base } = parsed(...args, '--at-least', '3');
  assert.deepEqual(base, original);
  assert.equal(target.maximum, 4);
  assert.equal(target.choices.length, 2);
  assert.ok(target.choices.every(c => c.omittedConstraints.length === 3 && c.matchingIds.length === 3));
  const simplified = parsed(...args, '--simplify').equivalentQueries;
  assert.equal(simplified.length, 3);
  for (const row of simplified) {
    assert.deepEqual(row.matchingIds, original.matchingIds);
    assert.equal(row.omittedConstraints.length, 2);
  }
  for (const row of [...target.choices, ...simplified]) {
    assert.deepEqual(row.query.exclude, [excluded.toLowerCase()]);
    const rerun = parsed(...args.slice(0, 2), 'query', file('proposal.json', row.query));
    assert.deepEqual(rerun.projects.map(p => p.id), row.matchingIds);
  }
  assert.deepEqual(parsed(...args, '--at-least', '5').target.choices, []);
  assert.deepEqual(parsed(...args, '--at-least', '1').target.choices[0].omittedConstraints, []);
  assert.deepEqual(parsed(...args), original);
  for (const value of ['0', '03', '-1', '1.5', '1001', '10000']) assert.equal(run(...args, '--at-least', value).status, 1);
  assert.equal(run(...args, '--simplify', '--at-least', '2').status, 1);
}));

test('diagnosis includes candidates beyond the near-miss display limit', () => workspace(file => {
  const c = savedCatalog();
  c.projects = Array.from({ length: 52 }, (_, index) => {
    const id = 'item-' + index, repository = 'https://github.com/EauDoon/' + id, revision = 'd'.repeat(40);
    return { ...c.projects[0], id, repository, source: { revision, url: repository + '/blob/' + revision + '/README.md' } };
  });
  const args = ['--catalog', file('catalog.json', c), 'diagnose', file('q.json', { version: 1, text: 'no-match-zz' })];
  const report = parsed(...args, '--at-least', '52');
  assert.equal(report.nearMisses.length, 50);
  assert.equal(report.target.choices[0].matchingIds.length, 52);
  assert.deepEqual(parsed(...args, '--simplify').equivalentQueries[0].omittedConstraints, []);
}));

function impactFixture(file) {
  const snapshot = rows => {
    const catalog = savedCatalog();
    catalog.projects = Object.entries(rows).map(([id, tasks]) => {
      const repository = 'https://github.com/EauDoon/' + id;
      const revision = 'a'.repeat(40);
      return { ...catalog.projects[0], id, tasks, repository, source: { revision, url: repository + '/blob/' + revision + '/README.md' } };
    });
    return catalog;
  };
  const before = file('before.json', snapshot({ Alpha: ['ingest', 'review'], Beta: ['review'], Skipped: ['track'] }));
  const after = file('after.json', snapshot({ alpha: ['review'], Gamma: ['publish'], Skipped: ['track'] }));
  return { before, after, query: { version: 1, exclude: ['skipped'] } };
}

test('task explanations separate missing tags, filter changes and project removal', () => workspace(file => {
  const { before, after, query } = impactFixture(file);
  const tasks = file('tasks.json', { tasks: ['review', 'ingest', 'publish', 'track'] });
  const args = ['impact', before, after, file('q.json', query), '--tasks', tasks];
  const result = parsed(...args, '--explain');
  assert.deepEqual(result.coverage, parsed(...args).coverage);
  assert.deepEqual(result.taskExplanations, [
    { task: 'review', id: 'Beta', change: 'lost', reasons: ['absent'] },
    { task: 'ingest', id: 'Alpha', change: 'lost', reasons: ['tag-missing'] },
    { task: 'publish', id: 'Gamma', change: 'gained', reasons: ['absent'] },
  ]);
  const filtered = file('filtered.json', { ...query, filters: { task: ['ingest'] } });
  const lost = parsed('impact', before, after, filtered, '--tasks', tasks, '--explain').taskExplanations;
  assert.deepEqual(lost.map(r => r.reasons), [['task'], ['task', 'tag-missing']]);
  assert.equal(run(...args, '--explain', '--explain').status, 1);
}));

test('continuity shares pins only across briefs matched by the same source on both sides', () => workspace(file => {
  const { before, after, query } = impactFixture(file);
  const queries = [{ id: 'all', query }, { id: 'read', query: { ...query, filters: { task: ['review'] } } },
    { id: 'swap', query: { ...query, exclude: ['alpha', 'skipped'] } },
    { id: 'missing', query: { ...query, filters: { task: ['track'] } } }];
  const batch = file('batch.json', { version: 1, queries });
  const compare = path => parsed('impact', before, path, '--batch', batch, '--continuity').continuity;
  const stable = compare(after);
  assert.deepEqual(stable.projects.map(p => [p.id, p.briefs]), [['alpha', ['all', 'read']]]);
  assert.deepEqual(stable.replaced, ['swap']);
  assert.deepEqual(stable.unmatched, ['missing']);
  const edited = JSON.parse(readFileSync(after, 'utf8'));
  const pin = edited.projects[0].source;
  pin.url = pin.url.replace(pin.revision, 'b'.repeat(40));
  pin.revision = 'b'.repeat(40);
  const changed = compare(file('changed.json', edited));
  assert.deepEqual(changed.projects, []);
  assert.deepEqual(changed.repinned, ['all', 'read']);
  assert.equal(run('impact', before, after, '--batch', batch, '--continuity', '--by-project').status, 1);
}));

test('batch impact keeps disappeared task tags and excluded sources separate', () => workspace(file => {
  const { before, after, query } = impactFixture(file);
  const queries = ['review', 'ingest', 'publish', 'track'].map(id => ({ id, query: { ...query, filters: { task: [id] } } }));
  const batch = file('batch.json', { version: 1, queries });
  const args = ['impact', before, after, '--batch'];
  const report = parsed(...args, batch);
  assert.deepEqual([report.newlyEmpty, report.newlyMatched, report.stillEmpty], [['ingest'], ['publish'], ['track']]);
  assert.deepEqual(report.results.map(r => r.id), queries.map(q => q.id));
  assert.deepEqual(report.results[0].retained, ['alpha']);
  assert.deepEqual(report.results[0].left, ['Beta']);
  assert.deepEqual(report.results[3].entered, []);
  const bad = file('bad.json', { version: 1, queries: [...queries, { id: 'REVIEW', query }] });
  const rejected = run(...args, bad);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, '');
}));

test('task impact distinguishes last-source loss, recovery, reduced choices and persistent gaps', () => workspace(file => {
  const { before, after, query } = impactFixture(file);
  const brief = file('q.json', query);
  const tasks = file('tasks.json', { tasks: ['review', 'ingest', 'publish', 'track'] });
  const args = ['impact', before, after, brief];
  const { coverage, ...ordinary } = parsed(...args, '--tasks', tasks);
  assert.deepEqual(ordinary, parsed(...args));
  assert.deepEqual(coverage.rows[0], { task: 'review', before: ['Alpha', 'Beta'], after: ['alpha'] });
  assert.deepEqual([coverage.newlyMissing, coverage.restored, coverage.newlySingleSource, coverage.stillMissing],
    [['ingest'], ['publish'], ['review'], ['track']]);
  const same = parsed('impact', before, before, brief, '--tasks', file('same.json', { tasks: ['review'] }));
  assert.deepEqual(same.coverage.newlySingleSource, []);
  assert.equal(run(...args, '--tasks', file('bad.json', { tasks: ['unknown'] })).status, 1);
  assert.equal(run(...args, '--tasks').status, 1);
}));

test('related alternatives respect exclusions even when the named project is excluded', () => workspace(file => {
  const anchor = 'EauDoon/consequence-rail';
  const brief = file('brief.json', { version: 1, filters: { task: ['replay-evidence'] }, exclude: ['AGENT-action-stack', 'consequence-rail'] });
  const result = parsed('related', anchor, '--query', brief);
  assert.deepEqual(result.matches.map(row => row.id), ['mandatebound']);
  assert.deepEqual(result.uncoveredTasks, ['gate-actions']);
  assert.deepEqual(result.completeMatches, []);
  const empty = parsed('related', anchor, '--query', file('none.json', { version: 1, text: 'unmatched-example' }));
  assert.deepEqual(empty.uncoveredTasks, ['gate-actions', 'replay-evidence']);
  const catalog = savedCatalog();
  catalog.projects.find(p => p.id === 'mandatebound').tasks = ['gate-actions', 'replay-evidence'];
  const complete = parsed('--catalog', file('snapshot.json', catalog), 'related', anchor, '--query', brief);
  assert.deepEqual(complete.completeMatches, ['mandatebound']);
  assert.deepEqual(complete.uncoveredTasks, []);
  assert.equal(run('related', anchor, '--query').status, 1);
  assert.equal(run('related', anchor, '--query', file('bad.json', {})).status, 1);
}));

test('task deadlines follow the last current source and keep excluded evidence out', () => workspace(file => {
  const c = savedCatalog();
  c.projects = c.projects.slice(0, 6);
  const [a,b,d,e,f,x] = c.projects;
  Object.assign(a, { tasks: ['shared', 'edge'], lastAudited: '2024-02-23' });
  Object.assign(b, { tasks: ['shared'], lastAudited: '2024-02-29' });
  Object.assign(d, { tasks: ['old'], lastAudited: '2024-02-22' });
  e.tasks = ['old']; delete e.lastAudited;
  Object.assign(f, { tasks: ['old', 'edge'], lastAudited: '2024-03-02' });
  Object.assign(x, { tasks: ['old', 'missing'], lastAudited: '2024-03-01' });
  const args = ['--catalog', file('snapshot.json', c), 'freshness', '2024-03-01', '7'];
  const query = file('q.json', { version: 1, exclude: [x.id] });
  const tasks = file('t.json', { tasks: ['edge', 'shared', 'old', 'missing'] });
  const report = parsed(...args, '--query', query, '--tasks', tasks);
  assert.deepEqual(report.taskDeadlines.map(r => r.daysUntilGap), [1, 7, null, null]);
  assert.deepEqual(report.taskDeadlines.map(r => r.status), ['covered', 'covered', 'review-needed', 'missing']);
  assert.deepEqual(report.taskDeadlines[0].current, [a.id]);
  assert.deepEqual(report.taskDeadlines[0].review, [f.id]);
  assert.deepEqual(report.taskDeadlines[2].review, [d.id, e.id, f.id]);
  assert.equal(run(...args, '--tasks', tasks).status, 1);
  assert.equal(run(...args, '--query', query, '--tasks', file('bad.json', null)).status, 1);
}));

test('batch audit queues shared due sources once and prioritizes briefs without a current entry', () => workspace(file => {
  const c = savedCatalog();
  c.projects = c.projects.slice(0, 4);
  const [a,b,d,x] = c.projects;
  a.lastAudited = '2024-02-23';
  delete b.lastAudited;
  d.lastAudited = '2024-03-01';
  x.lastAudited = '2024-03-02';
  const args = ['--catalog', file('snapshot.json', c), 'freshness', '2024-03-01', '0'];
  const batch = file('batch.json', { version: 1, queries: [
    { id: 'shared', query: { version: 1, exclude: [x.id] } },
    { id: 'both', query: { version: 1, exclude: [d.id, x.id] } },
    { id: 'only-b', query: { version: 1, exclude: [a.id, d.id, x.id] } },
    { id: 'none', query: { version: 1, text: 'zz-no-match' } },
  ] });
  const result = parsed(...args, '--batch', batch);
  assert.deepEqual(result.emptyBriefs, ['none']);
  assert.deepEqual(result.noCurrentSources, ['both', 'only-b']);
  assert.deepEqual(result.reviewQueue.map(r => r.id), [b.id, a.id]);
  assert.deepEqual(result.reviewQueue[0].uncovered, ['both', 'only-b']);
  assert.deepEqual(result.reviewQueue[1].briefs, ['shared', 'both']);
  assert.equal(result.reviewQueue[0].source, b.source.url);
  assert.equal(result.catalogDigest, parsed(...args).catalogDigest);
  assert.equal(run(...args, '--batch', batch, '--query', batch).status, 1);
  assert.equal(run(...args, '--batch', file('bad.json', { version: 1, queries: [] })).status, 1);
}));

test('brief freshness separates a current catalog from overdue, future and undated sources', () => workspace(file => {
  const catalog = savedCatalog();
  catalog.projects = catalog.projects.slice(0, 5);
  catalog.assessedOn = '2024-03-01';
  const [late, edge, missing, future, excluded] = catalog.projects;
  late.lastAudited = '2024-02-22';
  edge.lastAudited = '2024-02-23';
  delete missing.lastAudited;
  future.lastAudited = '2024-03-02';
  excluded.lastAudited = '2024-02-01';
  const args = ['--catalog', file('snapshot.json', catalog), 'freshness', '2024-03-01', '7'];
  const result = parsed(...args, '--query', file('selection.json', { version: 1, exclude: [excluded.id] }));
  assert.equal(result.catalogDigest, parsed(...args).catalogDigest);
  assert.equal(result.status, 'within-threshold');
  assert.equal(result.projects.length, 4);
  const queue = Object.fromEntries(result.reviewQueue.map(row => [row.id, [row.status, row.daysOverdue, row.source]]));
  assert.deepEqual(queue, {
    [late.id]: ['stale', 1, late.source.url],
    [missing.id]: ['unrecorded', null, missing.source.url],
    [future.id]: ['future-assessment', null, future.source.url],
  });
  const none = parsed(...args, '--query', file('none.json', { version: 1, text: 'unmatched-example' }));
  assert.deepEqual([none.projects, none.reviewQueue], [[], []]);
  assert.equal(run(...args, '--query').status, 1);
}));

test('word repairs preserve filters and exclusions, including tied multiword omissions', () => workspace(file => {
  const catalog = savedCatalog();
  catalog.projects = ['red blue', 'blue green', 'green red', 'red blue green', 'red blue green'].map((summary, i) =>
    ({ ...catalog.projects[i], summary, runtimes: [i === 4 ? 'python' : 'node'] }));
  const snapshot = file('snapshot.json', catalog);
  const brief = { version: 1, text: 'red BLUE red green purple', exclude: [catalog.projects[3].id], filters: { runtime: ['node'] } };
  const query = file('brief.json', brief);
  const args = ['--catalog', snapshot];
  const { wordRepairs, ...original } = parsed(...args, 'diagnose', query, '--words');
  assert.deepEqual(original, parsed(...args, 'diagnose', query));
  assert.deepEqual(wordRepairs.map(r => r.text).sort(), ['BLUE green', 'red BLUE', 'red green']);
  for (const row of wordRepairs) {
    assert.equal(row.omittedWords.length, 2);
    const edited = file('edited.json', { ...brief, text: row.text });
    assert.deepEqual(row.projects, parsed(...args, 'query', edited).projects.map(p => p.id));
  }
  for (const text of ['red blue', 'nothere nothereeither']) {
    assert.deepEqual(parsed(...args, 'diagnose', file('other.json', { ...brief, text }), '--words').wordRepairs, []);
  }
  assert.equal(parsed(...args, 'facets', query, '--toggle').facets.runtime.find(r => r.value === 'node').action, 'clear');
  assert.equal(run(...args, 'facets', query, '--toggle', '--toggle').status, 1);
  assert.equal(run(...args, 'diagnose', query, '--unknown').status, 1);
  assert.deepEqual(JSON.parse(readFileSync(query)), brief);
}));

test('distinct readings move flexible briefs and separate competition from empty results', () => workspace(file => {
  const [a, b] = ['agent-action-stack', 'agent-team-os'];
  const row = (id, keep) => ({ id, query: { version: 1, exclude: savedCatalog().projects.filter(p => !keep.includes(p.id)).map(p => p.id) } });
  const input = file('briefs.json', { version: 1, queries: [row('flex', [a, b]), row('first', [a]), row('late', [a]), row('nil', [])] });
  const r = parsed('batch', input, '--distinct');
  assert.deepEqual(r.assignments.map(p => [p.brief, p.id]), [['flex', b], ['first', a]]);
  assert.deepEqual(r.unassigned, ['late']);
  assert.deepEqual(r.emptyBriefs, ['nil']);
  assert.equal(run('batch', input, '--minimum', '--distinct').status, 1);
}));

test('batch capacity reassigns flexible briefs and locates competing groups without empty searches', () => workspace(file => {
  const projects = savedCatalog().projects;
  const [a, b, c] = projects.slice(0, 3).map(p => p.id);
  const row = (id, keep) => ({ id, query: { version: 1, exclude: projects.filter(p => !keep.includes(p.id)).map(p => p.id) } });
  const queries = [row('flex', [a, b]), row('first', [a]), row('late', [a]), row('other', [c]), row('nil', [])];
  const input = file('briefs.json', { version: 1, queries });
  const one = parsed('batch', input, '--conflicts');
  assert.deepEqual(one.conflicts, [{ briefs: ['first', 'late'], projects: [a], slots: 1, shortfall: 1 }]);
  assert.deepEqual(parsed('batch', input, '--capacity', '1'), parsed('batch', input, '--distinct'));
  const two = parsed('batch', input, '--capacity', '2', '--conflicts');
  assert.deepEqual(two.assignments.map(p => p.id), [b, a, a, c]);
  assert.deepEqual(two.conflicts, []);
  assert.deepEqual(two.unassigned, []);
  assert.deepEqual(two.emptyBriefs, ['nil']);
  const more = file('more.json', { version: 1, queries: [...queries, row('again', [a]), row('third', [c])] });
  const blocked = parsed('batch', more, '--conflicts');
  assert.deepEqual(blocked.conflicts.map(g => g.shortfall), [2, 1]);
  assert.deepEqual(blocked.conflicts[0].briefs, ['first', 'late', 'again']);
  assert.deepEqual(parsed('batch', more, '--capacity', '2', '--conflicts').conflicts,
    [{ briefs: ['first', 'late', 'again'], projects: [a], slots: 2, shortfall: 1 }]);
  for (const invalid of [[], ['0'], ['2.5'], ['21'], ['2', '--distinct']]) {
    const result = run('batch', input, '--capacity', ...invalid);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
}));

test('overlap compares nonempty pairs in order and retains exact shared project ids', () => workspace(file => {
  const [a, b, c] = ['agent-action-stack', 'agent-team-os', 'blitz'];
  const queries = [[a], [a, b], [a], [b, c], []].map((keep, i) => ({
    id: 'q' + i, query: { version: 1, exclude: savedCatalog().projects.filter(p => !keep.includes(p.id)).map(p => p.id) },
  }));
  const input = file('pairs.json', { version: 1, queries });
  const report = parsed('batch', input, '--overlap');
  assert.deepEqual(report.pairs.map(p => [p.left, p.right, p.relation, p.shared]), [
    ['q0', 'q1', 'left subset', [a]], ['q0', 'q2', 'same', [a]],
    ['q1', 'q2', 'right subset', [a]], ['q1', 'q3', 'partial', [b]],
  ]);
  assert.deepEqual(report.emptyBriefs, ['q4']);
}));

test('budget comparisons show replaced projects and individual task losses', () => workspace(file => {
  const catalog = savedCatalog();
  const groups = ['abc', 'ade', 'bfg'];
  catalog.projects = catalog.projects.slice(0, 3).map((p, i) => ({ ...p, tasks: [...groups[i]] }));
  const args = ['--catalog', file('snapshot.json', catalog), 'plan', file('brief.json', { version: 1 }),
    file('tasks.json', { tasks: [...'abcdefg'] }), '3', '--budgets'];
  const { budgets } = parsed(...args);
  assert.deepEqual(budgets.map(row => row.coveredTasks.length), [3, 6, 7]);
  assert.deepEqual(budgets[1].lostTasks, ['c']);
  assert.deepEqual(budgets[1].addedTasks, [...'defg']);
  assert.equal(parsed(...args, '--require', 'd', '--require', 'f').budgets[0].feasible, false);
  assert.equal(run(...args, '--budgets').status, 1);
}));

test('guarantees account for ties beyond the five alternative limit', () => workspace(file => {
  const catalog = savedCatalog();
  catalog.projects = catalog.projects.slice(0, 8).map((p, i) => ({
    ...p, tasks: i === 7 ? ['spare'] : ['core', i === 6 ? 'blue' : 'red'],
  }));
  const args = ['--catalog', file('snapshot.json', catalog), 'plan', file('brief.json', { version: 1 }),
    file('tasks.json', { tasks: ['core', 'red', 'blue', 'spare'] }), '1', '--guarantees', '--alternatives'];
  const report = parsed(...args);
  assert.equal(report.alternatives.length, 5);
  assert.deepEqual(report.guarantees, { planCount: 7, always: ['core'], sometimes: ['red', 'blue'], never: ['spare'] });
  assert.equal(parsed(...args, '--require', 'red', '--require', 'blue').guarantees, null);
}));

test('plan identifies unavoidable projects and minimal task deferrals under the same cap', () => workspace(file => {
  const catalog = savedCatalog();
  catalog.projects = catalog.projects.slice(0, 8).map((p, i) => ({ ...p, tasks: [i ? 'beta' : 'alpha'] }));
  const fixed = catalog.projects[0].id;
  const args = ['--catalog', file('snapshot.json', catalog), 'plan', file('brief.json', { version: 1 }),
    file('tasks.json', { tasks: ['alpha', 'beta'] })];
  const { members, ...base } = parsed(...args, '2', '--members');
  assert.deepEqual(base, parsed(...args, '2'));
  assert.equal(members.planCount, 7);
  assert.deepEqual(members.projects.filter(p => p.inEveryPlan), [{ id: fixed, plans: 7, inEveryPlan: true }]);
  assert.equal(members.projects.filter(p => p.plans === 1).length, 7);
  const blocked = ['1', '--require', 'alpha', '--require', 'beta', '--relaxations', '--members'];
  const report = parsed(...args, ...blocked);
  assert.equal(report.requirementsMet, false);
  assert.deepEqual(report.projects, []);
  assert.equal(report.members, null);
  assert.deepEqual(report.relaxations.map(r => r.defer[0]).sort(), ['alpha', 'beta']);
  assert.deepEqual(parsed(...args, ...blocked, '--include', fixed).relaxations,
    [{ defer: ['beta'], projectIds: [fixed], coveredTasks: ['alpha'] }]);
  assert.deepEqual(parsed(...args, '2', '--require', 'beta', '--relaxations').relaxations, []);
  assert.equal(run(...args, ...blocked, '--members').status, 1);
  assert.equal(run(...args, ...blocked, '--relaxations').status, 1);
}));

test('selection catalogs round trip through the installed command and require a match', () => workspace(file => {
  const catalog = savedCatalog();
  const query = file('q.json', { version: 1, exclude: catalog.projects.slice(1).map(p => p.id) });
  const output = file('out.json');
  parsed('export', query, 'catalog', output);
  assert.deepEqual(readJson(output), { ...catalog, projects: [catalog.projects[0]] });
  assert.equal(parsed('--catalog', output, 'receipt').projectCount, 1);
  assert.equal(run('export', query, 'catalog', output).status, 1);
  const none = file('empty.json', { version: 1, text: 'no-matches-zzzzzz' });
  assert.equal(run('export', none, 'catalog', file('blank.json')).status, 1);
  assert.throws(() => readFileSync(file('blank.json')));
}));

test('task audit keeps tasks with no selected work and counts overlapping owners', () => workspace(file => {
  const catalog = savedCatalog();
  catalog.projects = catalog.projects.slice(0, 3).map((p, i) => ({
    ...p, tasks: [['alpha', 'shared'], ['shared'], ['hidden', 'shared']][i],
  }));
  const snapshot = file('source.json', catalog);
  const query = file('q.json', { version: 1, exclude: [catalog.projects[2].id] });
  const output = file('grid.csv');
  parsed('--catalog', snapshot, 'export', query, 'task-audit', output);
  const rows = readFileSync(output, 'utf8').trim().split('\r\n');
  assert.equal(rows.length, 4);
  assert.ok(rows[1].startsWith('"alpha","single","1","1"'));
  assert.ok(rows[2].startsWith('"hidden","missing","0","1",""'));
  assert.ok(rows[3].startsWith('"shared","multiple","2","3"'));
}));

test('impact explains removed records and every failed condition', () => workspace(file => {
  const catalog = savedCatalog();
  const [a, b] = catalog.projects.slice(0, 2).map(p => ({ ...p, runtimes: ['node'], tasks: ['read'], summary: 'Oriole' }));
  const left = file('a.json', { ...catalog, projects: [a, b] });
  const right = file('b.json', { ...catalog, projects: [{ ...a, runtimes: ['python'], tasks: ['other'], summary: 'Gone' }] });
  const q = file('q.json', { version: 1, text: 'Oriole', filters: { task: ['read'], runtime: ['node'] } });
  const result = parsed('impact', left, right, q, '--explain');
  assert.deepEqual(result.explanations.find(row => row.id === a.id).reasons, ['text', 'runtime', 'task']);
  assert.deepEqual(result.explanations.find(row => row.id === b.id).reasons, ['absent']);
}));

test('impact separates simultaneous query and snapshot changes including offsetting matches', () => workspace(file => {
  const catalog = savedCatalog();
  const snap = (name, runtimes) => file(name, { ...catalog,
    projects: runtimes.map((values, i) => ({ ...catalog.projects[i], runtimes: values.split(' ') })) });
  const old = snap('old.json', ['markdown', 'python', 'markdown', 'python', 'node']);
  const next = snap('next.json', ['node python', 'python', 'python', 'node python', 'python']);
  const q = runtime => file(runtime + '.json', { version: 1, filters: { runtime: [runtime] } });
  const args = ['impact', old, next, q('node'), '--after-query'];
  const { attribution } = parsed(...args, q('python'));
  assert.deepEqual(catalog.projects.slice(0, 5).map(p => attribution.find(row => row.id === p.id).effect),
    ['catalog-only', 'query-only', 'both', 'either', 'offsetting']);
  assert.equal(run(...args, q('unknown')).status, 1);
}));

test('batch task impact sees source losses inside surviving briefs', () => workspace(file => {
  const { before, after, query } = impactFixture(file);
  const queries = [{ id: 'all', query }, { id: 'hidden', query: { ...query, filters: { task: ['track'] } } }];
  const batch = file('batch.json', { version: 1, queries });
  const tasks = file('tasks.json', { tasks: ['ingest', 'publish', 'review', 'track'] });
  const args = ['impact', before, after, '--batch', batch, '--tasks'];
  const report = parsed(...args, tasks);
  assert.deepEqual(report.affectedBriefs, ['all']);
  const { coverage } = report.results[0];
  assert.deepEqual([coverage.newlyMissing, coverage.restored, coverage.newlySingleSource, coverage.stillMissing],
    [['ingest'], ['publish'], ['review'], ['track']]);
  const bad = run(...args, file('invalid.json', { tasks: ['review', 'unknown'] }));
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
}));

test('batch project impact groups overlap and keeps changed sources that still match', () => workspace(file => {
  const { before, after, query } = impactFixture(file);
  const queries = [{ id: 'all', query }, { id: 'review', query: { ...query, filters: { task: ['review'] } } }];
  const batch = file('batch.json', { version: 1, queries });
  const { projects } = parsed('impact', before, after, '--batch', batch, '--by-project');
  assert.deepEqual(projects.map(row => row.id), ['alpha', 'Beta', 'Gamma']);
  const [alpha, beta, gamma] = projects;
  assert.deepEqual(alpha.retained, ['all', 'review']);
  assert.ok(alpha.fields.includes('tasks'));
  assert.deepEqual(beta.left, ['all', 'review']);
  assert.equal(beta.afterRevision, null);
  assert.deepEqual(gamma.entered, ['all']);
  assert.equal(gamma.beforeRevision, null);
  assert.deepEqual(parsed('impact', before, before, '--batch', batch, '--by-project').projects, []);
}));

test('automatic capacity explains the lower limit and separates empty searches', () => workspace(file => {
  const projects = savedCatalog().projects;
  const [a, b] = projects.map(p => p.id);
  const row = (id, keep) => ({ id, query: { version: 1, exclude: projects.filter(p => !keep.includes(p.id)).map(p => p.id) } });
  const fixed = Array.from({ length: 5 }, (_, i) => row('read' + i, [a]));
  const nil = row('nil', []);
  const input = file('auto.json', { version: 1, queries: [row('flex', [a, b]), ...fixed, nil] });
  const result = parsed('batch', input, '--capacity', 'auto');
  assert.equal(result.capacity, 5);
  assert.deepEqual(result.emptyBriefs, ['nil']);
  assert.deepEqual(result.assignments.map(p => p.id), [b, a, a, a, a, a]);
  assert.equal(result.lowerLimit.capacity, 4);
  assert.deepEqual(result.lowerLimit.conflicts, parsed('batch', input, '--capacity', '4', '--conflicts').conflicts);
  for (const [brief, cap] of [[nil, null], [fixed[0], 1]]) {
    const one = file('one-' + brief.id + '.json', { version: 1, queries: [brief] });
    const answer = parsed('batch', one, '--capacity', 'auto');
    assert.equal(answer.capacity, cap);
    assert.equal(answer.lowerLimit, null);
  }
}));

test('fallbacks preserve original assignments through a chain and identify blocked pairs', () => workspace(file => {
  const projects = savedCatalog().projects;
  const [a, b, c, d, e] = projects.map(p => p.id).sort((x, y) => x.toLowerCase() < y.toLowerCase() ? -1 : 1);
  const queries = [[a,b], [b,c], [d,e], [d,e], [e], []].map((keep, i) => ({
    id: 'brief' + i, query: { version: 1, exclude: projects.filter(p => !keep.includes(p.id)).map(p => p.id) },
  }));
  const input = file('read.json', { version: 1, queries });
  const { fallbacks, ...base } = parsed('batch', input, '--fallbacks');
  assert.deepEqual(base, parsed('batch', input, '--distinct'));
  assert.equal(fallbacks.length, 4);
  assert.deepEqual(fallbacks[0].moves.map(m => [m.brief, m.id]), [['brief0', b], ['brief1', c]]);
  assert.deepEqual(fallbacks[1].moves.map(m => m.id), [c]);
  for (const row of fallbacks.slice(2)) {
    assert.equal(row.recoverable, false);
    assert.deepEqual(row.moves, []);
    assert.deepEqual(row.blockedBriefs.sort(), ['brief2', 'brief3']);
  }
  assert.equal(run('batch', input, '--fallbacks', '--capacity', '2').status, 1);
}));

test('plan breaks ties by preferred tasks and sizes a backup group inside the same cap', () => workspace(file => {
  const tasks = ['validate-policy', 'gate-actions', 'replay-evidence', 'review-evidence'];
  const args = ['plan', 'docs/examples/local-evidence.query.json', file('review.tasks.json', {tasks})];
  const ordinary = parsed(...args, '1');
  assert.deepEqual(ordinary.projects.map(p => p.id), ['consequence-rail']);
  assert.equal('backups' in ordinary || 'preferredTasks' in ordinary, false);
  const preferred = parsed(...args, '1', '--prefer', 'validate-policy', '--members', '--guarantees', '--alternatives');
  assert.deepEqual(preferred.projects.map(p => p.id), ['constitutional-agent-testbench']);
  assert.deepEqual(preferred.preferredTasks, ['validate-policy']);
  assert.equal(preferred.members.planCount, 1);
  assert.equal(preferred.alternativeCount, 0);
  assert.deepEqual(preferred.guarantees.always, ['validate-policy', 'review-evidence']);
  const plan = parsed(...args, '3', '--backups', '--budgets', '--prefer', 'validate-policy');
  assert.deepEqual(plan.budgets[0].projectIds, ['constitutional-agent-testbench']);
  assert.deepEqual(plan.projects.map(p => p.id), ['consequence-rail', 'constitutional-agent-testbench']);
  assert.deepEqual(plan.backups, {
    projectIds: ['mandatebound'], alreadyBacked: [], newlyBacked: ['replay-evidence', 'review-evidence'],
    singleSource: ['validate-policy', 'gate-actions'],
  });
  assert.deepEqual(parsed(...args, '2', '--backups').backups.singleSource, tasks);
  assert.equal(parsed(...args, '1', '--require', 'gate-actions', '--require', 'validate-policy', '--backups').backups, null);
  assert.deepEqual(parsed(...args, '1', '--prefer', 'validate-policy', '--require', 'gate-actions').projects,
    ordinary.projects);
  for (const flags of [['--backups', '--backups'], ['--prefer'], ['--prefer', 'other'],
    ['--prefer', 'validate-policy', '--prefer', 'validate-policy']]) {
    assert.equal(run(...args, '2', ...flags).status, 1);
  }
}));
