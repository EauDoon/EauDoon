import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { propose, decide, buildEdition } from '../lib/editions.mjs';
import { makePassages } from '../lib/passage-core.mjs';
import { evidenceDir } from './fixture.mjs';

const json = value => JSON.stringify(value, null, 2) + '\n';
const digest = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
const oid = bytes => digest(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'), bytes]), 'sha1');
const supported = (start, end = start) => ({assessment:'supported',citations:[{start,end,relation:'supports'}]});
const partial = (line, relation) => ({assessment:'partial',citations:[{start:line,end:line,relation}]});
const uncited = () => ({assessment:'uncited',citations:[]});

function project(id, revision) {
  const source = {revision,url:'https://github.com/EauDoon/' + id + '/blob/' + revision + '/README.md'};
  return {id,category:'publishing',tasks:['review-evidence'],reviewedOn:'2026-11-28',source,
    claims:[{kind:'summary',basis:'catalog-summary',text:'The fixture includes a reader. It includes a verifier.',source},
      {kind:'boundary',basis:'maintainer-assessment',text:'Coverage is limited. Ownership is unverified.',source}]};
}

async function setup(t, {ids = ['operator-labs', 'llms-txt-personal-site'], inventoryDate = '2026-11-27'} = {}) {
  const dir = mkdtempSync(join(tmpdir(),'public-edition-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = name => join(dir,name);
  function write(name, content) {
    const bytes = typeof content === 'string' ? content : json(content);
    writeFileSync(path(name),bytes);
    return [path(name),digest(bytes)];
  }
  function call(tool,...args) {
    const entry = fileURLToPath(new URL('../scripts/'+tool+'.mjs',import.meta.url));
    return spawnSync(process.execPath,[entry,...(tool==='publication' ? ['--evidence',evidenceDir] : []),...args],{cwd:dir,encoding:'utf8',timeout:15000});
  }
  function ok(tool,...args) {
    const result = call(tool,...args);
    assert.equal(result.status,0,result.stderr || result.stdout);
    assert.equal(result.stderr,'');
    return result.stdout;
  }
  function refuse(...args) {
    const result = call('publication',...args);
    assert.equal(result.status,1,result.stdout);
    assert.doesNotMatch(result.stdout+result.stderr,/WITHHELD/);
  }
  const projects = [project(ids[0],'a'.repeat(40)),project(ids[1],'b'.repeat(40))];
  const ledger = {asOf:'2026-11-30',inventoryDate,records:projects};
  let proposal = propose(ledger);
  for (const record of projects) {
    for (const claim of record.claims) proposal = decide(ledger,proposal,record.id,claim.kind,'approve');
  }
  const edition = buildEdition(ledger,proposal);
  const editionRef = write('edition.json',edition);
  const proposalRef = write('proposal.json',proposal);
  async function packet(id, name, summaryParts = [supported(1),supported(2)]) {
    const bytes = Buffer.from('WITHHELD-ORIGINAL-LINE-'+id+'\nWITHHELD-SECOND-LINE\nWITHHELD-CONTEXT\n');
    const [sourceName] = write('WITHHELD-'+id+'.md',bytes.toString());
    const value = await makePassages(edition,editionRef[1],id,bytes,oid(bytes),digest(bytes),
      [{kind:'summary',parts:summaryParts},{kind:'boundary',parts:[partial(3,'limits'),uncited()]}],digest);
    return [...write(name,value),sourceName];
  }
  const one = await packet(projects[0].id,'one.json');
  const two = await packet(projects[1].id,'two.json');
  return {path,write,ok,refuse,edition,editionRef,proposal,proposalRef,packet,one,two,
    inputs:[...editionRef,...proposalRef]};
}

test('complete approved evidence produces reproducible offline output and explicitly labeled boundaries', async t => {
  const {path,ok,refuse,inputs,one,two} = await setup(t);
  const published = path('published.html');
  ok('publication','check',...inputs,...one,...two);
  ok('publication','build',...inputs,published,...one,...two);
  const original = readFileSync(published);
  const html = original.toString();
  assert.match(html,/operator-labs/);
  assert.match(html,/llms-txt-personal-site/);
  assert.match(html,/partial/i);
  assert.match(html,/uncited/i);
  assert.doesNotMatch(html,/WITHHELD/);
  ok('publication','verify',...inputs,published,...one,...two);
  const again = path('rebuilt.html');
  ok('publication','build',...inputs,again,...two,...one);
  assert.deepEqual(readFileSync(again),original);
  refuse('build',...inputs,published,...one,...two);
  assert.deepEqual(readFileSync(published),original);
  writeFileSync(published,Buffer.concat([original,Buffer.from('<!-- stale output -->')]));
  refuse('verify',...inputs,published,...one,...two);
  writeFileSync(published,original);
  ok('publication','verify',...inputs,published,...two,...one);
});

test('valid 2.1 context-only and uncited summary parts each fail the strict publication gate', async t => {
  const {path,ok,refuse,inputs,editionRef,packet,two} = await setup(t);
  for (const [name,claimPart] of [['partial',partial(2,'context')],['uncited',uncited()]]) {
    const oldCompatible = await packet('operator-labs',name+'.json',[supported(1),claimPart]);
    const legacy = JSON.parse(ok('passages','verify',...editionRef,...oldCompatible));
    assert.equal(legacy.verified,true);
    assert.equal(legacy.claims[0].parts[1].assessment,name);
    const dest = path(name+'.html');
    refuse('check',...inputs,...oldCompatible,...two);
    refuse('build',...inputs,dest,...oldCompatible,...two);
    assert.equal(existsSync(dest),false);
  }
});

test('wrong pin, source or packet cannot satisfy completeness and proposal approval requirements', async t => {
  const {path,write,ok,refuse,editionRef,proposal,proposalRef,one,two,inputs} = await setup(t);
  const output = path('blocked.html');
  const bad = 'f'.repeat(64);
  const cutoff = {...proposal,reviews:proposal.reviews.slice(0,1)};
  const held = structuredClone(proposal);
  held.reviews[0].claims[1].decision = 'hold';
  const altered = structuredClone(proposal);
  altered.reviews[0].claims[0].evidenceDigest = bad;
  const heldRef = write('held.json',held);
  const shortRef = write('only-one-project.json',cutoff);
  const staleRef = write('old-approval.json',altered);
  const malformed = JSON.parse(readFileSync(one[0]));
  malformed.claims[0].privateText = 'WITHHELD-FIELD';
  const malformedRef = write('malformed.json',malformed);
  const outside = JSON.parse(readFileSync(two[0]));
  outside.project = 'cold-read';
  const outsideRef = write('outside-edition.json',outside);
  for (const args of [
    [...inputs], [...inputs,...one], [...inputs,...one,...one], [...inputs,...one,...two,...one],
    [editionRef[0],bad,...proposalRef,...one,...two], [...editionRef,proposalRef[0],bad,...one,...two],
    [...inputs,one[0],bad,one[2],...two], [...inputs,one[0],one[1],two[2],...two],
    [...inputs,...malformedRef,one[2],...two], [...inputs,...one,...outsideRef,two[2]],
    [...editionRef,...heldRef,...one,...two],
    [...editionRef,...shortRef,...one,...two], [...editionRef,...staleRef,...one,...two],
  ]) {
    const fixed = args.slice(0,4);
    const triples = args.slice(4);
    refuse('build',...fixed,output,...triples);
    assert.equal(existsSync(output),false);
  }
  ok('publication','build',...inputs,output,...one,...two);
  assert.ok(existsSync(output));
});

test('self-consistent proposals and packets for unknown projects or mismatched inventory dates cannot publish', async t => {
  for (const options of [{ids:['operator-labs','WITHHELD-unknown']},{inventoryDate:'2026-11-26'}]) {
    const {path,inputs,one,two,refuse} = await setup(t,options);
    const output = path('blocked.html');
    refuse('build',...inputs,output,...one,...two);
    assert.equal(existsSync(output),false);
  }
});
