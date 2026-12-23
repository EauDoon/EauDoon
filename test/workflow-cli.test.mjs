import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { loadCatalog } from '../lib/catalog.mjs';
import { diffSnapshots } from '../lib/snapshot.mjs';
import { pinned, savedCatalog } from './fixture.mjs';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...pinned(args)], { encoding: 'utf8', timeout: 5000 });
const parsed = (...args) => { const result = run(...args); assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout); };
function workspace(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'discovery-flow-'));
  try { fn((name, value) => { const file = join(dir, name); if (value !== undefined) writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value)); return file; }); }
  finally { for (const name of readdirSync(dir)) unlinkSync(join(dir, name)); rmdirSync(dir); }
}

function readingBatch(file, choices) {
  const ids = savedCatalog().projects.map(p => p.id);
  return file('briefs.json', { version: 1, queries: choices.map((allowed, index) => ({
    id: 'b' + index, query: { version: 1, exclude: ids.filter(id => !allowed.includes(id)) },
  })) });
}

test('minimum review skips a broad source that would require two more reviews', () => workspace(file => {
  const [a, b, c] = savedCatalog().projects.map(p => p.id).sort().slice(0, 3);
  const input = readingBatch(file, [[a, b], [a, b], [a, c], [a, c], [b], [c], []]);
  const args = ['freshness', '2000-01-01', '1', '--batch', input];
  const { minimumReview, ...base } = parsed(...args, '--minimum');
  assert.deepEqual(base, parsed(...args));
  assert.deepEqual(base.emptyBriefs, ['b6']);
  assert.equal(base.reviewQueue[0].id, a);
  assert.deepEqual(minimumReview.map(p => p.id), [b, c]);
  assert.deepEqual(minimumReview.flatMap(p => p.uncovered).sort(), ['b0', 'b1', 'b2', 'b3', 'b4', 'b5']);
  const empty = readingBatch(file, [[]]);
  assert.deepEqual(parsed('freshness', '2000-01-01', '1', '--batch', empty, '--minimum').minimumReview, []);
  assert.equal(run(...args, '--minimum', 'extra').status, 1);
}));

test('shared reading recovery moves all displaced readers or reports the full shortfall', () => workspace(file => {
  const [a, b, c] = savedCatalog().projects.map(p => p.id).sort().slice(0, 3);
  const input = readingBatch(file, [[a, b], [a, b], [c], [c], [c], []]);
  const args = ['batch', input, '--capacity', '2'];
  const { fallbacks, ...base } = parsed(...args, '--fallbacks');
  assert.deepEqual(base, parsed(...args));
  assert.deepEqual(base.unassigned, ['b4']);
  assert.deepEqual(base.emptyBriefs, ['b5']);
  assert.equal(fallbacks.length, 2);
  const [works, blocked] = fallbacks;
  assert.equal(works.removed, a);
  assert.equal(works.recoverable, true);
  assert.deepEqual(works.moves.map(m => [m.brief, m.id]), [['b0', b], ['b1', b]]);
  assert.equal(blocked.removed, c);
  assert.equal(blocked.recoverable, false);
  assert.equal(blocked.shortfall, 2);
  assert.deepEqual(blocked.moves, []);
  assert.deepEqual(blocked.conflicts.flatMap(group => group.briefs), ['b2', 'b3']);
  assert.deepEqual(parsed('batch', input, '--capacity', '1', '--fallbacks'), parsed('batch', input, '--fallbacks'));
  assert.equal(run('batch', input, '--capacity', '21', '--fallbacks').status, 1);
}));

test('locating a repository returns its normal page with working neighbors', () => workspace(file => {
  const query = file('all.json', { version: 1 });
  const all = parsed('query', query).projects;
  const target = all[5];
  const page = parsed('page', query, '4', '--locate', target.repository);
  assert.equal(page.offset, 4);
  assert.deepEqual(page.projects, all.slice(4, 8));
  assert.deepEqual(parsed('page', query, '4', page.previous).projects, all.slice(0, 4));
  assert.deepEqual(parsed('page', query, '4', page.next).projects, all.slice(8, 12));
  const excluded = file('excluded.json', { version: 1, exclude: [target.id] });
  assert.equal(run('page', excluded, '4', '--locate', target.id).status, 1);
  assert.equal(run('page', query, '4', '--locate').status, 1);
}));

test('facet preview identifies swaps and respects exclusions when clearing the last choice', () => workspace(file => {
  const { projects } = savedCatalog();
  const excluded = projects[0].id;
  const q = file('query.json', { version: 1, filters: { runtime: ['python'] }, exclude: [excluded] });
  const eligible = projects.filter(p => p.id !== excluded);
  const only = (a, b) => eligible.filter(p => p.runtimes.includes(a) && !p.runtimes.includes(b)).map(p => p.id).sort();
  const swap = parsed('facets', q, '--preview', 'runtime', 'node').preview;
  assert.deepEqual(swap.added, only('node', 'python'));
  assert.deepEqual(swap.removed, only('python', 'node'));
  const clear = parsed('facets', q, '--toggle', '--preview', 'runtime', 'python').preview;
  assert.deepEqual(clear.added, eligible.filter(p => !p.runtimes.includes('python')).map(p => p.id).sort());
  assert.deepEqual(clear.removed, []);
  assert.deepEqual(clear.query.filters, {});
  for (const args of [['runtime', 'ruby'], ['unknown', 'node'], ['runtime']]) {
    assert.equal(run('facets', q, '--preview', ...args).status, 1);
  }
}));

test('runtime alternatives produce a single filtered union', () => {
  const { projects } = savedCatalog();
  const eligible = projects.filter(p => p.runtimes.includes('node') || p.runtimes.includes('python'));
  const union = parsed('list', '--runtime', 'node,python', '--json').projects;
  assert.deepEqual(union, eligible);
  assert.deepEqual(parsed('list', '--runtime', 'python,node', '--privacy', 'local-after-setup', '--json').projects,
    eligible.filter(p => p.privacy === 'local-after-setup'));
  assert.deepEqual(parsed('search', 'evidence', '--runtime', 'node,python', '--json').projects,
    parsed('search', 'evidence', '--json').projects.filter(p => eligible.some(q => q.id === p.id)));
  for (const invalid of ['node,', 'node,node', 'python,ruby']) {
    assert.equal(run('list', '--runtime', invalid).status, 1);
  }
});

test('task coverage keeps gaps visible after saved filters and exclusions', () => workspace(file => {
  const catalog = savedCatalog();
  const python = catalog.projects.filter(p => p.runtimes.includes('python'));
  const query = file('selection.json', { version: 1, filters: { runtime: ['python'] }, exclude: [python[0].id] });
  const tasks = parsed('tasks', '--json');
  const expected = tasks.map(({ task }) => ({
    task, projects: python.slice(1).filter(p => p.tasks.includes(task)).map(p => p.id).sort(),
  }));
  assert.deepEqual(parsed('tasks', '--query', query, '--json'), expected);
  const empty = file('empty.json', { version: 1, text: 'no-fixture-here' });
  assert.deepEqual(parsed('tasks', '--json', '--query', empty), tasks.map(({ task }) => ({ task, projects: [] })));
  assert.match(run('tasks', '--query', empty).stdout, /no matching projects/);
  for (const args of [['--query'], ['--query', query, '--query', empty], ['--query', query, '--fork', 'yes']]) {
    assert.equal(run('tasks', ...args).status, 1);
  }
}));

test('real CLI completes discovery, review and handoff without losing existing outputs', () => workspace(file => {
  const c = savedCatalog();
  const query = file('query.json', { version: 1, text: 'synthetic payment' });
  const all = file('all.json', { version: 1 });
  const inventory = file('inventory.json', { owner: 'EauDoon', repositories: c.projects.map(p => ({ id: p.id, public: true })) });
  assert.equal(parsed('inventory', inventory).matched, c.projects.length);
  assert.equal(parsed('query', query).projects[0].id, 'operator-labs');
  assert.equal(parsed('facets', query).total, 1);
  const page = parsed('page', all, '3');
  assert.equal(parsed('page', all, '3', page.next).offset, 3);
  const tasks = file('tasks.json', { tasks: ['gate-actions','replay-evidence'] });
  assert.deepEqual(parsed('plan', all, tasks, '1').missingTasks, []);
  const csv = file('selection.csv');
  parsed('export', query, 'csv', csv); const initialCsv = readFileSync(csv);
  assert.equal(run('export', all, 'csv', csv).status, 1);
  assert.deepEqual(readFileSync(csv), initialCsv);
  const receipt = parsed('receipt');
  const receiptFile = file('receipt.json', receipt);
  assert.equal(parsed('verify-receipt', receiptFile, receipt.digest).matches, true);
  assert.equal(run('verify-receipt', receiptFile, '0'.repeat(64)).status, 1);
  const catalog = file('catalog.json', c);
  assert.deepEqual(parsed('impact', catalog, catalog, query).entered, []);
  const packet = file('packet.json'); const created = parsed('handoff', query, packet);
  assert.equal(parsed('verify-handoff', packet, created.digest).projectCount, 1);
  const impossible = file('none.json', { version: 1, text: 'unmatched-synthetic-query' });
  const before = readFileSync(impossible);
  assert.deepEqual(parsed('diagnose', impossible).matchingIds, []);
  assert.deepEqual(readFileSync(impossible), before);
}));

test('malformed and duplicate JSON fail without echoing input content', () => workspace(file => {
  const malformed = file('malformed.json', 'SENSITIVE_DEMO');
  const result = run('query', malformed);
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr, /SENSITIVE_DEMO/);
  const duplicate = file('duplicate.json', '{"version":1,"filters":null,"filters":{}}');
  const repeated = run('query', duplicate);
  assert.equal(repeated.status, 1);
  assert.match(repeated.stderr, /Duplicate JSON/);
}));

test('snapshot and CLI impact retain repository identity across casing changes', () => workspace(file => {
  const before = savedCatalog();
  before.projects = before.projects.filter(p => p.id === 'operator-labs');
  before.projects[0].category = 'discovery';
  const beforeFile = file('before.json', before);
  const query = file('query.json', { version: 1 });
  for (const changeSummary of [false, true]) {
    const after = structuredClone(before); const project = after.projects[0];
    project.id = 'OPERATOR-LABS';
    project.repository = 'https://github.com/EauDoon/OPERATOR-LABS';
    project.source.url = `${project.repository}/blob/${project.source.revision}/README.md`;
    if (changeSummary) project.summary = 'Changed public discovery summary';
    const afterFile = file('after.json', after);
    loadCatalog(afterFile); // The differently cased snapshot must still satisfy strict validation.
    const fields = ['id', 'repository', ...(changeSummary ? ['summary'] : []), 'source'];
    const diff = diffSnapshots(before, after);
    assert.deepEqual(diff.added, []); assert.deepEqual(diff.removed, []);
    assert.deepEqual(diff.changed, [{ id: 'OPERATOR-LABS', fields }]);
    const impact = parsed('impact', beforeFile, afterFile, query);
    assert.deepEqual(impact.entered, []); assert.deepEqual(impact.left, []);
    assert.deepEqual(impact.retained, ['OPERATOR-LABS']);
    assert.deepEqual(impact.changedRetained, [{ id: 'OPERATOR-LABS', fields }]);
    const excluded = file('excluded.json', { version: 1, exclude: ['operator-LABS'] });
    assert.deepEqual(parsed('impact', beforeFile, afterFile, excluded).retained, []);
    project.category = 'publishing'; file('after.json', after);
    const discovery = file('discovery.json', { version: 1, filters: { category: ['discovery'] } });
    assert.deepEqual(parsed('impact', beforeFile, afterFile, discovery).left, ['operator-labs']);
  }
}));

test('plan --alternatives is optional, discoverable, and refuses unknown or repeated flags', () => workspace(file => {
  const query = file('query.json', { version: 1 });
  const tasks = file('tasks.json', { tasks: ['gate-actions'] });
  const args = ['plan', query, tasks, '2'];
  const { alternativeCount, alternatives, ...base } = parsed(...args, '--alternatives');
  assert.deepEqual(base, parsed(...args));
  assert.ok(alternativeCount >= alternatives.length);
  assert.match(run('plan', '--help').stdout, /\[--alternatives\]/);
  assert.equal(run(...args, '--wrong').status, 1);
  assert.equal(run(...args, '--alternatives', '--alternatives').status, 1);
}));

test('a saved README link replays with its exact pin, filters and exclusions', () => workspace(file => {
  const entry = savedCatalog().projects.find(p => p.id === 'stable-desk');
  const query = file('link.json');
  parsed('save-query', query, entry.source.url, '--fork', 'no');
  const result = parsed('query', query);
  assert.equal(result.query.text, entry.source.url);
  assert.deepEqual(result.projects, [entry]);
  assert.equal(parsed('facets', query).total, 1);
  const excluded = file('excluded.json', { ...result.query, exclude: [entry.id] });
  assert.deepEqual(parsed('query', excluded).projects, []);
  const packet = file('packet.json');
  const { digest } = parsed('handoff', query, packet);
  assert.equal(parsed('verify-handoff', packet, digest).projectCount, 1);
}));

test('compare an explicit subset without crossing saved exclusions', () => workspace(file => {
  const query = file('all.json', {version:1, exclude:['hermes-parallel-followups']});
  const args = ['compare','--query',query,'--select'];
  const ids = ['operator-labs','agent-team-os'];
  assert.deepEqual(parsed(...args, ...ids, '--json').projects.map(p => p.id), ids);
  assert.equal(run(...args, ...ids).stdout, run('compare', ...ids).stdout);
  for (const choices of [[], [ids[0]], [ids[0], ids[0]], [ids[0], 'hermes-parallel-followups']]) {
    const result = run(...args, ...choices);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
  assert.equal(run('compare', '--select', ...ids).status, 1);
}));

test('shortlist can require one project to cover every requested task', () => workspace(file => {
  const tasks = ['replay-evidence', 'gate-actions'];
  const args = ['shortlist', ...tasks, '--require-all'];
  const result = parsed(...args, '--json');
  assert.deepEqual(result.requiredTasks, tasks);
  assert.deepEqual(result.matches.map(m => m.project.id), ['consequence-rail']);
  const query = file('exclude.json', {version:1, exclude:['consequence-rail']});
  assert.deepEqual(parsed(...args, '--query', query, '--json').matches, []);
  assert.match(run(...args, '--query', query).stdout, /No projects match/);
  assert.equal(run(...args, '--require-all').status, 1);
  assert.equal(run(...args, 'no-such-task').status, 1);
}));

test('compare uses the entire saved selection or refuses it', () => workspace(file => {
  const query = file('publishing.json', { version: 1, filters: { category: ['publishing'] } });
  const ids = ['connect.md', 'llms-txt-personal-site'];
  assert.equal(run('compare', '--query', query).stdout, run('compare', ...ids).stdout);
  assert.deepEqual(parsed('compare', '--json', '--query', query), parsed('compare', ...ids, '--json'));
  const one = file('one.json', { ...JSON.parse(readFileSync(query)), exclude: ['connect.md'] });
  for (const args of [['--query', one], ['--query', file('all.json', {version: 1})],
    ['--query', file('none.json', {version: 1, text: 'no-fixture-here'})],
    ['--query', query, ...ids], ['--query'], ['--query', '--json'], ['--query', query, '--query', one]]) {
    const result = run('compare', ...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
}));

test('shortlist ranks within a saved brief and keeps catalog-wide task gaps', () => workspace(file => {
  const query = file('brief.json', {
    version: 1, text: 'evidence', filters: { runtime: ['python', 'node'], privacy: ['local-after-setup'] },
    exclude: ['CONSEQUENCE-RAIL'],
  });
  const original = readFileSync(query);
  const tasks = ['replay-evidence', 'gate-actions'];
  const result = parsed('shortlist', ...tasks, '--query', query, '--json');
  assert.deepEqual(result.query, parsed('query', query).query);
  assert.deepEqual(result.matches.map(m => m.project.id), ['agent-action-stack', 'mandatebound']);
  assert.ok(result.matches.every(m => m.missingTasks.join() === 'gate-actions'));
  const text = run('shortlist', '--query', query, ...tasks);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /Missing: gate-actions/);
  assert.doesNotMatch(text.stdout, /consequence-rail/);
  const empty = file('empty.json', { version: 1, text: 'no-example-here' });
  assert.deepEqual(parsed('shortlist', ...tasks, '--query', empty, '--json').matches, []);
  for (const args of [['unknown-task', '--query', empty], [...tasks, '--query', query, '--fork', 'no'],
    [...tasks, '--query'], [...tasks, '--query', query, '--query', query]]) {
    const failed = run('shortlist', ...args);
    assert.equal(failed.status, 1);
    assert.equal(failed.stdout, '');
  }
  assert.deepEqual(readFileSync(query), original);
}));

test('plan honors group requirements even when a higher-scoring group omits them', () => workspace(file => {
  const query = file('brief.json', { version: 1 });
  const tasks = file('tasks.json', { tasks: ['forecast-cash', 'frame-offers', 'record-decisions',
    'gate-actions', 'replay-evidence', 'publish-profile'] });
  const args = ['plan', query, tasks, '2'];
  const plain = parsed(...args);
  assert.deepEqual(plain.missingTasks, ['publish-profile']);
  assert.ok(!Object.hasOwn(plain, 'requirementsMet'));
  const result = parsed(...args, '--alternatives', '--require', 'publish-profile');
  assert.equal(result.requirementsMet, true);
  assert.deepEqual(result.requiredTasks, ['publish-profile']);
  assert.deepEqual(result.projects.map(p => p.id), ['blitz', 'llms-txt-personal-site']);
  assert.deepEqual(result.missingTasks, ['gate-actions', 'replay-evidence']);
  const required = ['--require', 'gate-actions', '--require', 'publish-profile'];
  const pair = parsed(...args, ...required);
  assert.deepEqual(pair.projects.map(p => p.id), ['consequence-rail', 'llms-txt-personal-site']);
  const impossible = parsed('plan', query, tasks, '1', ...required, '--alternatives');
  assert.deepEqual([impossible.requirementsMet, impossible.projects, impossible.alternatives], [false, [], []]);
  assert.deepEqual(impossible.missingTasks, JSON.parse(readFileSync(tasks)).tasks);
  assert.deepEqual(impossible.requirementGap, { unavailableTasks: [], minimumProjects: 2 });
  assert.ok(!Object.hasOwn(pair, 'requirementGap'));
  assert.ok(!Object.hasOwn(plain, 'requirementGap'));
  const excluded = file('excluded.json', { version: 1, exclude: ['consequence-rail'] });
  const blocked = parsed('plan', excluded, tasks, '4', ...required);
  assert.deepEqual(blocked.requirementGap, { unavailableTasks: ['gate-actions'], minimumProjects: null });
  assert.deepEqual(blocked.projects, []);
  for (const flags of [['--require'], ['--require', 'verify-claims'], [...required, '--require', 'gate-actions']]) {
    const invalid = run(...args, ...flags);
    assert.equal(invalid.status, 1);
    assert.equal(invalid.stdout, '');
  }
}));

test('strict shortlist explains a minimum covering group or names unavailable tasks', () => workspace(file => {
  const args = ['shortlist', 'validate-policy', 'gate-actions', 'replay-evidence', '--require-all'];
  const query = 'docs/examples/local-evidence.query.json';
  const result = parsed(...args, '--query', query, '--json');
  assert.deepEqual(result.matches, []);
  assert.deepEqual(result.recovery.group.map(p => p.id), ['consequence-rail', 'constitutional-agent-testbench']);
  assert.deepEqual(new Set(result.recovery.group.flatMap(p => p.matchedTasks)), new Set(args.slice(1, -1)));
  assert.match(run(...args, '--query', query).stdout, /Smallest group/);
  const exclude = file('excluded.json', {version:1, exclude:['consequence-rail']});
  assert.deepEqual(parsed(...args, '--query', exclude, '--json').recovery, { unavailableTasks: ['gate-actions'] });
  assert.match(run(...args, '--runtime', 'python').stdout, /Unavailable within these filters: gate-actions/);
  assert.equal(parsed('shortlist', 'gate-actions', '--require-all', '--json').recovery, undefined);
}));

test('filter related alternatives independently from the anchor', () => {
  const matches = parsed('related', 'cold-read', '--runtime', 'node').matches;
  assert.deepEqual(matches.map(p => p.id), ['crypto-research-desk', 'gauntlet-verify', 'mandatebound', 'stable-desk']);
  assert.deepEqual(parsed('related', 'cold-read', '--runtime', 'node,python', '--task', 'verify-claims').matches.map(p => p.id), ['gauntlet-verify']);
  assert.equal(run('related', 'cold-read', '--runtime', 'other').status, 1);
  assert.equal(run('related', 'cold-read', '--runtime', 'node', '--query', 'docs/examples/local-evidence.query.json').status, 1);
});

test('recover an outside selection with eligible shared-task alternatives only', () => workspace(file => {
  const q = file('brief.json', { version: 1, exclude: ['stable-desk', 'blitz'], filters: {runtime:['node']} });
  const args = ['compare', '--query', q, '--select', 'mandatebound'];
  const outside = run(...args, 'https://github.com/EauDoon/stable-desk.git', '--json');
  assert.equal(outside.status, 1);
  assert.equal(outside.stdout, '');
  assert.match(outside.stderr, /stable-desk is explicitly excluded/);
  assert.match(outside.stderr, /crypto-research-desk \(review-evidence\)/);
  assert.doesNotMatch(outside.stderr, /blitz|mandatebound|cold-read/);
  assert.match(run(...args, 'cold-read').stderr, /outside the saved search/);
  assert.match(run(...args, 'unknown-project').stderr, /Unknown project/);
  assert.match(run(...args, 'llms-txt-personal-site').stderr, /No unused match/);
  assert.deepEqual(parsed(...args, 'crypto-research-desk', '--json').projects.map(p => p.id),
    ['mandatebound', 'crypto-research-desk']);
}));
