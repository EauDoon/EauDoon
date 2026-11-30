import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import { renderReader } from '../lib/edition-reader.mjs';

const revision = 'a'.repeat(40);
const record = {
  id: 'first-project', category: 'publishing', tasks: ['export-data'], reviewedOn: '2026-11-28',
  source: { revision, url: `https://github.com/EauDoon/first-project/blob/${revision}/README.md` },
  claims: [{ kind: 'summary', text: 'Local publishing' }, { kind: 'boundary', text: 'Synthetic fixtures' }],
};
const edition = records => ({ asOf: '2026-11-30', inventoryDate: '2026-11-27', records });
const scriptOf = html => /<script>([\s\S]*?)<\/script>/.exec(html)[1];

test('offline reader exposes evidence and dates before JavaScript runs', () => {
  const html = renderReader(edition([record]));
  for (const value of ['Synthetic fixtures', 'Local publishing', 'export-data', ...['27', '28', '30'].map(day => '2026-11-' + day)]) {
    assert.ok(html.includes(value));
  }
  assert.ok(html.includes(`href="${record.source.url}"`));
  const digest = createHash('sha256').update(scriptOf(html)).digest('base64');
  assert.ok(html.includes(`script-src 'sha256-${digest}'`));
  assert.doesNotMatch(html, /<script[^>]+src=|\bfetch\(/);
  assert.equal(html, renderReader(edition([record])));
});

test('markup, attribute injections and non-pinned sources stay inert', () => {
  const trap = '" onfocus="alert(1)"><script>bad()</script>';
  const html = renderReader(edition([{ ...record, id: trap, reviewedOn: trap, category: trap, tasks: [trap],
    claims: [{ kind: 'summary', text: trap }], source: { revision, url: 'javascript:alert(1)' } }]));
  assert.ok(html.includes('&quot; onfocus=&quot;alert(1)&quot;&gt;&lt;script&gt;'));
  assert.ok(!html.includes(trap));
  assert.equal(html.match(/<script>/g).length, 1);
  for (const source of [ { revision: 'head', url: record.source.url }, { revision, url: 'https://example.com' } ]) {
    assert.ok(!renderReader(edition([{ ...record, source }])).includes('<a href='));
  }
});

test('search intersects category with all words and clear restores focus', () => {
  const nodes = Object.fromEntries(['filters', 'category', 'keyword', 'status', 'clear'].map(key =>
    [key, { value: '', addEventListener(type, cb) { this[type] = cb; }, focus() { this.focused = true; } }]));
  const records = [
    { textContent: 'Alpha reporting local only', dataset: { category: 'reports' } },
    { textContent: 'Beta local index', dataset: { category: 'index' } },
  ];
  const document = { getElementById: id => nodes[id], querySelectorAll: () => records };
  vm.runInNewContext(scriptOf(renderReader(edition([record]))), { document });
  assert.equal(nodes.filters.hidden, false);
  nodes.keyword.value = '  ONLY alpha ';
  nodes.keyword.input();
  assert.deepEqual(records.map(row => row.hidden), [false, true]);
  nodes.category.value = 'index';
  nodes.category.change();
  assert.ok(records.every(row => row.hidden));
  assert.match(nodes.status.textContent, /No matching records/);
  nodes.clear.click();
  assert.ok(nodes.keyword.focused);
  assert.ok(records.every(row => !row.hidden));
  assert.equal(nodes.status.textContent, '2 of 2 records shown.');
});
