import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadCatalog, readJson } from '../lib/catalog.mjs';
import { matchesProjectLink } from '../lib/discover.mjs';
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
const esc = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function renderExplorer(catalog, inventory, template) {
  const unavailable = new Set(inventory.privateEntries.map(x => (typeof x === 'string' ? x : x.id).toLowerCase()));
  const projects = catalog.projects.filter(p => !unavailable.has(p.id.toLowerCase()));
  const rows = projects.map(p => '<li><a href="' + esc(p.source.url) + '">' + esc(p.id) + '</a>: ' + esc(p.summary) + '</li>').join('\n');
  const data = JSON.stringify({ assessedOn: catalog.assessedOn, assessment: catalog.assessment, projects }).replaceAll('<', '\\u003c');
  return template.replace('/*MATCH_PROJECT_LINK*/', () => matchesProjectLink.toString().replaceAll('\r\n', '\n'))
    .replace('<!--DATA-->', () => data).replace('<!--LIST-->', () => rows).replace('<!--DATE-->', catalog.assessedOn);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const opt = process.argv.slice(2);
    if (opt.length !== 1 || !['--write','--check'].includes(opt[0])) throw new Error('Usage: node scripts/explorer.mjs --write|--check');
    const html = renderExplorer(loadCatalog(), readJson(new URL('public-inventory.json',root)), read('scripts/explorer.template.html'));
    if (opt[0] === '--write') writeFileSync(new URL('docs/explorer.html',root),html);
    else if (read('docs/explorer.html') !== html) throw new Error('Explorer snapshot differs. Run node scripts/explorer.mjs --write and review.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
