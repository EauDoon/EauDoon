import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { loadCatalog, readJson } from '../lib/catalog.mjs';
import { renderExplorer } from '../scripts/explorer.mjs';
const read = name=>readFileSync(new URL('../'+name,import.meta.url),'utf8').replaceAll('\r\n','\n');
const cat=loadCatalog(), inv=readJson(new URL('../public-inventory.json',import.meta.url));
test('single-file explorer has a complete static fallback, safe embedded JSON and no external scripts',()=>{
 const html=read('docs/explorer.html');
 assert.equal(html,renderExplorer(cat,inv,read('scripts/explorer.template.html')));
 const data=JSON.parse(html.match(/<script type="application\/json" id="catalog">([^<]+)<\/script>/)[1]);
 assert.ok(data.projects.length); for(const p of data.projects)assert.ok(html.includes('<a href="'+p.source.url+'">'+p.id+'</a>'));
 assert.doesNotMatch(html,/<script[^>]+src=|\bfetch\(/);
});
test('private entries never enter either published rendering and text is escaped',()=>{
 const p=cat.projects[0], changed={...p,summary:'a & "quotes" </script>'};
 let s=renderExplorer({...cat,projects:[changed]}, {privateEntries:[]},'<!--LIST--> <!--DATA-->');
 assert.ok(!s.includes('</script>'));assert.match(s,/&lt;\/script&gt;/);
 s=renderExplorer({...cat,projects:[p]},{privateEntries:[{id:p.id.toUpperCase()}]},'<!--LIST--> <!--DATA-->');
 assert.ok(!s.includes(p.source.url));
});
test('generation has an explicit check-only mode and rejects bad flags',()=>{
 for(const [flag,status] of [['--check',0],['--bad',1]]) assert.equal(spawnSync(process.execPath,['scripts/explorer.mjs',flag]).status,status);
});
