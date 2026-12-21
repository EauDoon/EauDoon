import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCatalog } from '../lib/catalog.mjs';
import { workflows } from '../lib/workflows.mjs';
import { normalizeQuery } from '../lib/query.mjs';
import { csvCell, renderSelection, writeNewOutput } from '../lib/export.mjs';

test('selection exports quote formulas and preserve explicit authority limits', () => {
  const c = loadCatalog(); const q = normalizeQuery({ version: 1, text: 'synthetic payment' }, c);
  assert.equal(csvCell(' =HYPERLINK("bad")'), '"\' =HYPERLINK(""bad"")"');
  const csv = renderSelection(c, q, 'csv');
  assert.equal(csv.split('\r\n').filter(Boolean).length, 2);
  assert.match(csv, /no live routing/);
  assert.equal(JSON.parse(renderSelection(c, q, 'json')).total, 1);
  assert.match(renderSelection(c, q, 'markdown'), /No project was executed/);
  assert.throws(() => renderSelection(c, q, 'html'), /format/);
});
test('exclusive export never replaces an existing file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-export-')); const file = join(dir, 'out.csv');
  try { writeNewOutput(file, 'first'); assert.throws(() => writeNewOutput(file, 'second'), /EEXIST/); assert.equal(readFileSync(file, 'utf8'), 'first'); }
  finally { unlinkSync(file); rmdirSync(dir); }
});

test('a partial write never publishes a query, selection or handoff', t => {
  const directory = mkdtempSync(join(tmpdir(), 'discovery-output-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const destination = join(directory, 'output.json');
  const query = fileURLToPath(new URL('../docs/examples/local-evidence.query.json', import.meta.url));
  const catalog = loadCatalog();
  const write = fs.writeFileSync;
  const fault = Object.assign(new Error('simulated storage failure'), { code: 'ENOSPC' });
  const partialWrite = t.mock.method(fs, 'writeFileSync', (target, content, options) => {
    write(target, content.slice(0, 8), options);
    assert.equal(fs.existsSync(destination), false, 'the final name exposed a partial write');
    throw fault;
  });
  syncBuiltinESMExports();
  try {
    for (const [command, args] of [
      ['save-query', [destination, 'payment']],
      ['export', [query, 'json', destination]],
      ['handoff', [query, destination]],
    ]) {
      assert.throws(() => workflows[command](catalog, args), error => error === fault);
      assert.deepEqual(fs.readdirSync(directory), [], command + ' left a partial output');
    }
  } finally {
    partialWrite.mock.restore();
    syncBuiltinESMExports();
  }
  const receipt = workflows['save-query'](catalog, [destination, 'payment']);
  const contents = readFileSync(destination);
  assert.equal(receipt.bytes, contents.length);
  assert.deepEqual(JSON.parse(contents), receipt.query);
});

test('competing CLI writers publish exactly one complete saved query', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'discovery-race-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const destination = join(directory, 'query.json');
  const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
  const run = promisify(execFile);
  const words = ['first', 'second'];
  const results = await Promise.allSettled(words.map(word =>
    run(process.execPath, [cli, 'save-query', destination, word], { encoding: 'utf8' })));
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  const winner = results.findIndex(result => result.status === 'fulfilled');
  const loser = results[1 - winner].reason;
  assert.equal(loser.code, 1);
  assert.equal(loser.stdout, '');
  assert.match(loser.stderr, /already exists/);
  const expected = { version: 1, text: words[winner], filters: {}, exclude: [] };
  const bytes = readFileSync(destination);
  assert.equal(bytes.toString(), JSON.stringify(expected, null, 2) + '\n');
  assert.equal(JSON.parse(results[winner].value.stdout).bytes, bytes.length);
  assert.deepEqual(fs.readdirSync(directory), ['query.json']);
});

test('spreadsheet export computes the selection identity once across all rows', () => {
  const c = loadCatalog();
  const q = normalizeQuery({ version: 1, exclude: [c.projects[0].id] }, c);
  const expected = renderSelection(c, q, 'csv');
  let reads = 0;
  const query = { ...q, get version() { reads++; return 1; } };
  assert.equal(renderSelection(c, query, 'csv'), expected);
  assert.equal(reads, 1);
});
