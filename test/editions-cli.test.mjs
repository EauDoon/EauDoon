import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evidenceDir } from './fixture.mjs';

const script = fileURLToPath(new URL('../scripts/editions.mjs', import.meta.url));
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const inventory = read(new URL('../public-inventory.json', import.meta.url));
const catalog = read(new URL('../catalog.json', import.meta.url));
const date = [inventory.retrievedOn, catalog.assessedOn].sort().at(-1);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'edition-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = name => join(dir, name);
  const run = (...args) => spawnSync(process.execPath, [script, ...args], {
    cwd: dir, encoding: 'utf8', timeout: 15000,
  });
  const ok = (...args) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    return JSON.parse(result.stdout);
  };
  return { dir, path, run, ok };
}

test('review decisions gate publication and both archive and offline reader reproduce', t => {
  const { ok, run, dir, path } = workspace(t);
  const ledger = ok('ledger', date);
  const queue = ok('queue', date);
  const eligible = queue.filter(row => ['current', 'due-soon'].includes(row.status));
  assert.ok(eligible.length >= 2, 'sample needs two reviewable public projects');
  const [project, next] = eligible;
  const original = ledger.records.find(record => record.id === project.id);
  const names = ['pending.json', 'held.json', 'summary.json', 'approved.json', 'fresh.json',
    'edition.json', 'rebuilt.json', 'reader.html', 'other.json'];
  const [pending, held, summary, approved, fresh, archive, rebuilt, reader, other] = names.map(path);
  ok('propose', date, pending, project.id);
  assert.ok(read(pending).reviews[0].claims.every(claim => claim.decision === 'pending'));
  ok('decide', pending, project.id, 'summary', 'hold', held);
  const gate = run('gate', held);
  assert.equal(gate.status, 1);
  assert.equal(gate.stderr, '');
  assert.deepEqual(JSON.parse(gate.stdout).results.map(r => r.reasons), [['hold'], ['pending']]);
  const blocked = run('build', held, archive);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /gate blocked/i);
  assert.equal(existsSync(archive), false);

  ok('decide', held, project.id, 'summary', 'approve', summary);
  ok('decide', summary, project.id, 'boundary', 'approve', approved);
  assert.equal(ok('gate', approved).ready, true);
  ok('refresh', approved, date, fresh);
  assert.deepEqual(read(fresh), read(approved));
  const receipt = ok('build', fresh, archive);
  const built = read(archive);
  assert.deepEqual(built.records, [original]);
  assert.equal(receipt.digest, digest(readFileSync(archive)));
  assert.deepEqual(ok('verify', archive, receipt.digest), { verified: true, digest: receipt.digest, projects: 1 });
  assert.deepEqual(ok('build', approved, rebuilt), receipt);
  assert.deepEqual(readFileSync(archive), readFileSync(rebuilt));
  const readerReceipt = ok('reader', archive, receipt.digest, reader);
  const html = readFileSync(reader, 'utf8');
  assert.equal(readerReceipt.digest, digest(html));
  assert.ok(html.includes('<h2>' + project.id + '</h2>'));
  assert.ok(html.includes('href="' + original.source.url + '"'));
  assert.ok(html.includes(original.reviewedOn));
  assert.doesNotMatch(html, /<script[^>]+src=|\bfetch\(/);
  assert.ok(!html.includes('<h2>' + next.id + '</h2>'));
  assert.equal(run('reader', archive, receipt.digest, reader).status, 1);
  assert.equal(readFileSync(reader, 'utf8'), html);

  const second = ['p2.json', 's2.json', 'a2.json'].map(path);
  ok('propose', date, second[0], next.id);
  ok('decide', second[0], next.id, 'summary', 'approve', second[1]);
  ok('decide', second[1], next.id, 'boundary', 'approve', second[2]);
  const nextReceipt = ok('build', second[2], other);
  const diff = ok('diff', archive, receipt.digest, other, nextReceipt.digest);
  assert.deepEqual(diff.added, [next.id]);
  assert.deepEqual(diff.withdrawn, [project.id]);
  assert.deepEqual(diff.changed, []);
  assert.equal(readdirSync(dir).some(name => name.startsWith('.edition-')), false);
});

test('bad digests, malformed archives and private-looking input fail without leaking values', t => {
  const { run, ok, path } = workspace(t);
  const sensitive = 'synthetic-withheld-marker';
  const missing = path(sensitive + '.json');
  const reread = path('reader.html');
  const bad = path('bad.json');
  const unknown = run('propose', date, path('out.json'), sensitive);
  const absent = run('gate', missing);
  writeFileSync(bad, '{"' + sensitive + '":');
  const malformed = run('verify', bad, 'a'.repeat(64));
  for (const result of [unknown, absent, malformed]) {
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr && !result.stderr.includes(sensitive));
  }
  assert.equal(existsSync(path('out.json')), false);
  const sample = ok('ledger', date);
  const record = sample.records.find(r => r.reviewedOn && Date.parse(date) - Date.parse(r.reviewedOn) <= 90 * 86400000);
  const edition = { schemaVersion: 1, kind: 'public-evidence-edition', asOf: date,
    inventoryDate: sample.inventoryDate, records: [record] };
  const pristine = JSON.stringify(edition);
  writeFileSync(bad, pristine + ' ');
  assert.match(run('verify', bad, digest(pristine)).stderr, /digest/i);
  edition.records[0].claims[0].source = { revision: 'b'.repeat(40), url: sensitive };
  const bytes = JSON.stringify(edition);
  writeFileSync(bad, bytes);
  const corrupt = run('reader', bad, digest(bytes), reread);
  assert.equal(corrupt.status, 1);
  assert.equal(corrupt.stdout, '');
  assert.match(corrupt.stderr, /Invalid edition/);
  assert.ok(!corrupt.stderr.includes(sensitive));
  assert.equal(existsSync(reread), false);
  writeFileSync(bad, pristine);
  assert.equal(ok('verify', bad, digest(pristine)).verified, true);
});

test('help works without state and rejects extra arguments without echoing input', t => {
  const { run } = workspace(t);
  assert.match(run('--help').stdout, /gate PROPOSAL/);
  assert.match(run().stdout, /verify EDITION/);
  const rejected = run('check', 'withheld-marker');
  assert.equal(rejected.status, 1);
  assert.doesNotMatch(rejected.stderr, /withheld-marker/);
});

test('--evidence selects the catalog and inventory saved with a dated edition', t => {
  const { path, run, ok } = workspace(t);
  const saved = ok('--evidence', evidenceDir, 'ledger', '2026-11-30');
  assert.equal(saved.inventoryDate, '2026-11-27');
  assert.equal(saved.records.length, 15);
  for (const args of [['--evidence'], ['--evidence', path('missing'), 'ledger', '2026-11-30']]) {
    const result = run(...args);
    assert.equal(result.status, 1, result.stdout);
    assert.equal(result.stdout, '');
  }
});
