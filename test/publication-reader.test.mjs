import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { renderPublication } from '../lib/publication-reader.mjs';

const revision = 'b'.repeat(40);
const pin = 'a'.repeat(64);
const url = `https://github.com/EauDoon/example/blob/${revision}/README.md`;
function sample() {
  return {editionDigest:pin, proposalDigest:'c'.repeat(64), inventoryDigest:'d'.repeat(64),
    editionDate:'2026-11-30', inventoryDate:'2026-11-27',
    projects:[{id:'example', revision, reviewedOn:'2026-11-29', packetDigest:'e'.repeat(64), sourceDigest:'f'.repeat(64), sourceUrl:url,
      claims:[{kind:'summary', basis:'catalog-summary', parts:[{text:'Runs a local index.',assessment:'supported',citations:[
        {relation:'supports',start:3,end:3}, {relation:'context',start:7,end:9},
      ]}]}, {kind:'boundary',basis:'maintainer-assessment',parts:[
        {text:'Only one example uses the index.',assessment:'partial',citations:[{relation:'limits',start:15,end:16}]},
        {text:'Observed demand remains unknown.',assessment:'uncited',citations:[]},
      ]}]}]};
}
const scriptOf = html => /<script>([\s\S]*?)<\/script>/.exec(html)[1];

test('standalone publication preserves every basis, judgment, range and byte identity in static HTML', () => {
  const data = sample();
  const html = renderPublication(data);
  assert.equal(html, renderPublication(structuredClone(data)));
  for (const value of [data.editionDate,data.inventoryDate,data.editionDigest,data.inventoryDigest,data.proposalDigest,
    data.projects[0].reviewedOn,data.projects[0].packetDigest,data.projects[0].sourceDigest,revision,
    'Catalog summary','Maintainer assessment','Supported','Partial support','Uncited','Supporting passage','Context','Limiting passage']) {
    assert.ok(html.includes(value), value);
  }
  for (const claim of data.projects[0].claims) {
    for (const part of claim.parts) assert.ok(html.includes(part.text));
  }
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
    [url, url + '#L3', url + '#L7-L9', url + '#L15-L16']);
  const style = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
  for (const [directive,content] of [['script-src',scriptOf(html)],['style-src',style]]) {
    const hash = createHash('sha256').update(content).digest('base64');
    assert.ok(html.includes(`${directive} 'sha256-${hash}'`));
  }
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|\bfetch\(|innerHTML|localStorage/);
});

test('free text stays escaped and unexpected source bytes never enter the publication', () => {
  const data = sample();
  const part = data.projects[0].claims[0].parts[0];
  part.text = 'Terms & conditions <sample data-title="example">item</sample>';
  part.citations[0].lines = ['WITHHELD-SOURCE-BYTES'];
  data.projects[0].sourceText = 'WITHHELD-SOURCE-BYTES';
  const html = renderPublication(data);
  assert.ok(html.includes('Terms &amp; conditions &lt;sample data-title=&quot;example&quot;&gt;item&lt;/sample&gt;'));
  assert.doesNotMatch(html, /WITHHELD-SOURCE-BYTES|<sample /);
});

test('malformed source pins, citations and claim labels cannot generate misleading links or labels', () => {
  const changes = [
    p => { p.id = '../somewhere'; }, p => { p.revision = 'main'; }, p => { p.sourceUrl = 'https://other.example/'; },
    p => { p.claims[0].kind = 'other'; }, p => { p.claims[0].basis = 'maintainer-assessment'; },
    p => { p.claims[0].parts[0].assessment = 'unknown'; },
    ...[{start:0},{start:2.5},{end:2},{end:'3'},{relation:'guarantees'}].map(change =>
      p => Object.assign(p.claims[0].parts[0].citations[0],change)),
  ];
  for (const change of changes) {
    const data = sample();
    change(data.projects[0]);
    assert.throws(() => renderPublication(data), /publication/i);
  }
});

test('interactive search and assessment intersect at each individual part and clear restores focus', () => {
  const nodes = Object.fromEntries(['filters','search','assessment','result-count','clear'].map(id =>
    [id, {value:'', addEventListener(type,fn) { this[type] = fn; }, focus() { this.focused = true; }}]));
  const part = (assessment, text) => ({ dataset:{assessment}, querySelector:() => ({textContent:text}) });
  const verified = part('supported','Local index');
  const partial = part('partial','No independent use of this local index');
  const uncited = part('uncited','Demand remains unknown');
  const claim = parts => ({querySelectorAll:() => parts});
  const summary = claim([verified]), limit = claim([partial]), demand = claim([uncited]);
  const project = (id,claims) => ({dataset:{project:id},querySelectorAll:() => claims});
  const projects = [project('alpha',[summary,limit]),project('beta',[demand])];
  const document = {getElementById:id=>nodes[id], querySelectorAll:()=>projects};
  vm.runInNewContext(scriptOf(renderPublication(sample())), { document });
  assert.equal(nodes.filters.hidden,false);
  assert.equal(nodes['result-count'].textContent,'2 projects · 3 claim parts');
  nodes.search.value = 'INDEX alpha';
  nodes.search.input();
  nodes.assessment.value = 'partial';
  nodes.assessment.change();
  assert.equal(nodes['result-count'].textContent,'1 project · 1 claim part');
  assert.deepEqual([verified,partial,uncited].map(row=>row.hidden),[true,false,true]);
  assert.deepEqual([summary,limit,demand].map(row=>row.hidden),[true,false,true]);
  assert.deepEqual(projects.map(row=>row.hidden),[false,true]);
  nodes.assessment.value = 'uncited';
  nodes.assessment.change();
  assert.match(nodes['result-count'].textContent,/No matching claim parts/);
  nodes.clear.click();
  assert.equal(nodes.search.focused,true);
  assert.equal(nodes['result-count'].textContent,'2 projects · 3 claim parts');
});
