import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { displayDate, loadCatalog, readJson, vocab } from '../lib/catalog.mjs';
import { renderExplorer, spans, words } from '../scripts/explorer.mjs';

const at = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(at(name), 'utf8').replaceAll('\r\n', '\n');
const catalog = loadCatalog();
const inventory = readJson(at('public-inventory.json'));
const html = read('docs/index.html');
const attribute = text => text.replaceAll('&', '&amp;');

test('the field guide matches the catalog and carries every card without scripts', () => {
  assert.equal(html, renderExplorer(catalog, inventory, read('scripts/explorer.template.html')));
  const data = JSON.parse(html.match(/<script type="application\/json" id="catalog">([^<]+)<\/script>/)[1]);
  assert.equal(data.projects.length, catalog.projects.length);
  for (const p of data.projects) {
    const card = html.split('<article ').find(part => part.includes(`data-id="${p.id}"`));
    assert.ok(card, `${p.id} has no card`);
    assert.ok(card.includes(`href="${attribute(p.source.url)}"`), `${p.id} does not link its reviewed README`);
    assert.ok(card.includes(`href="${attribute(p.live?.url ?? `${p.repository}#readme`)}"`), `${p.id} has no way in`);
    if (p.lastAudited) assert.ok(card.includes(displayDate(p.lastAudited)));
  }
  assert.doesNotMatch(html, /<!--[A-Z]+-->|\/\*(?:FONTS|SHARED)\*\//, 'a template slot was left empty');
});

test('the field guide loads nothing from the network', () => {
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:;/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link\b|<iframe\b|\bfetch\(|XMLHttpRequest|sendBeacon|@import|url\((?!data:)/);
  for (const [, src] of html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)) assert.match(src, /^data:image\/webp;base64,/);
});

test('every catalogued project has its picture and every term has plain words', () => {
  for (const p of catalog.projects) {
    assert.ok(existsSync(at(`scripts/guide/${p.id}.webp`)), `add scripts/guide/${p.id}.webp`);
    for (const task of p.tasks) assert.ok(words.task[task], `add plain words for the task ${task} in scripts/explorer.mjs`);
  }
  for (const [kind, list] of [['category', vocab.category], ['runtime', vocab.runtimes], ['privacy', vocab.privacy]]) {
    assert.deepEqual(Object.keys(words[kind]).sort(), [...list].sort(), `${kind} words differ from the schema`);
  }
  for (const text of Object.values(words).flatMap(Object.values)) assert.doesNotMatch(text, /[\u2013\u2014]/);
});

test('cards fill each row of the six column grid for any count', () => {
  const width = { third: 2, half: 3, full: 6 };
  for (let count = 0; count <= 40; count += 1) {
    const layout = spans(count);
    assert.equal(layout.length, count);
    let row = 0;
    for (const span of layout) { row += width[span]; assert.ok(row <= 6, `${count} cards overflow a row`); row %= 6; }
    assert.equal(row, 0, `${count} cards leave a gap`);
  }
});

test('private entries never enter the page and catalog text is escaped', () => {
  const p = catalog.projects[0];
  const changed = { ...p, name: 'A <b>', summary: 'a & "quotes" </script>' };
  let page = renderExplorer({ ...catalog, projects: [changed] }, { privateEntries: [] }, '<!--CARDS--> <!--DATA-->');
  assert.ok(!page.includes('</script>') && !page.includes('<b>'));
  assert.match(page, /&lt;\/script&gt;/);
  page = renderExplorer({ ...catalog, projects: [p] }, { privateEntries: [{ id: p.id.toUpperCase() }] }, '<!--CARDS--> <!--DATA-->');
  assert.ok(!page.includes(p.source.url));
});

test('the old address forwards to the field guide and keeps the view', () => {
  const old = read('docs/explorer.html');
  assert.match(old, /location\.replace\('index\.html' \+ location\.hash\)/);
  assert.match(old, /<a href="index\.html">/);
});

test('generation has an explicit check-only mode and rejects bad flags', () => {
  for (const [flag, status] of [['--check', 0], ['--bad', 1]]) assert.equal(spawnSync(process.execPath, ['scripts/explorer.mjs', flag]).status, status);
});
