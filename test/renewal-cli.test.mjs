import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = name => fileURLToPath(new URL('../scripts/' + name + '.mjs', import.meta.url));
const json = object => JSON.stringify(object, null, 2) + '\n';
const read = path => JSON.parse(readFileSync(path));
const digest = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
const oid = bytes => digest(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'),bytes]), 'sha1');

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(),'source-renewal-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  const path = name => join(dir,name);
  const run = (tool,...args) => spawnSync(process.execPath,[script(tool),...args],{cwd:dir,encoding:'utf8',timeout:10000});
  const ok = (tool,...args) => {
    const result = run(tool,...args);
    assert.equal(result.status,0,result.stderr);
    assert.equal(result.stderr,'');
    return JSON.parse(result.stdout);
  };
  const refuse = (...args) => {
    const result = run('renewal',...args);
    assert.equal(result.status,1);
    assert.equal(result.stdout,'');
    assert.doesNotMatch(result.stderr,/WITHHELD/);
    return result.stderr;
  };
  return {path,ok,refuse};
}

function prepare({path,ok}) {
  const id = 'renewal-cli-fixture';
  const context = ['pins','before','old-packet','old-source','after','new-source'].map(path);
  const [pinsFile,before,oldPacket,oldSource,after,newSource] = context;
  // The on-disk 2.0 archive supplies the legacy edition shape. Fixture records
  // and the old review packet are built from synthetic data only.
  const base = read(new URL('../docs/editions/edition.json',import.meta.url));
  for (const [revision,output] of [['a'.repeat(40),before],['b'.repeat(40),after]]) {
    const source = {revision,url:'https://github.com/EauDoon/' + id + '/blob/' + revision + '/README.md'};
    const record = {...base.records[0], id, source, claims:[
      {kind:'summary',basis:'catalog-summary',text:'The fixture includes evidence.',source},
      {kind:'boundary',basis:'maintainer-assessment',text:'Only a fixture.',source},
    ]};
    writeFileSync(output,json({...base,records:[record]}));
  }
  const old = Buffer.from('Heading\nWITHHELD-LINE\nOriginal ending\n');
  const next = Buffer.from('Inserted heading\n' + old.toString());
  writeFileSync(oldSource,old);
  writeFileSync(newSource,next);
  const oldPlan = [{kind:'summary',parts:[{assessment:'supported',citations:[{relation:'supports',start:2,end:2}]}]},
    {kind:'boundary',parts:[{assessment:'uncited',citations:[]}]}];
  writeFileSync(path('old-plan'),json(oldPlan));
  const beforeEdition = digest(readFileSync(before));
  const captured = ok('passages','capture',before,beforeEdition,id,oldSource,oid(old),digest(old),path('old-plan'),oldPacket);
  const pins = {beforeEdition,afterEdition:digest(readFileSync(after)),oldPacket:captured.digest,newSource:digest(next),newBlob:oid(next)};
  writeFileSync(pinsFile,json(pins));
  return {id,context,pins};
}

test('CLI carries a reviewed migration between independent directories and rejects stale or partial work', t => {
  const original = workspace(t);
  const portable = workspace(t);
  const {ok,path,refuse} = original;
  const {id,context,pins} = prepare(original);
  const [pinsFile,,,,after,newSource] = context;
  const [report,decisions,receipt] = ['report','decisions','receipt'].map(path);
  const reportPin = ok('renewal','compare',...context,report).digest;
  const reportBytes = readFileSync(report);
  assert.equal(reportPin,digest(reportBytes));
  assert.match(refuse('compare',...context,report),/exists/i);
  assert.deepEqual(readFileSync(report),reportBytes);

  const inspected = ok('renewal','inspect',...context,'summary','0');
  assert.equal(inspected.references[0].state,'relocated');
  assert.ok(inspected.references[0].original.lines.includes('WITHHELD-LINE'));
  assert.ok(inspected.references[0].candidateContext[0].lines.includes('WITHHELD-LINE'));
  refuse('inspect',...context,'summary','WITHHELD');
  refuse('decisions',report,'0'.repeat(64),decisions);
  assert.equal(existsSync(decisions),false);
  ok('renewal','decisions',report,reportPin,decisions);
  const actions = read(decisions);
  assert.deepEqual(actions.reviews.map(r=>r.action),['pending','pending']);
  refuse('finish',...context,report,reportPin,decisions,receipt);
  assert.equal(existsSync(receipt),false);

  const accepted = path('accepted');
  for (const r of actions.reviews) r.action = 'confirm';
  writeFileSync(accepted,json(actions));
  writeFileSync(pinsFile,json({...pins,newSource:'0'.repeat(64)}));
  refuse('finish',...context,report,reportPin,accepted,receipt);
  writeFileSync(pinsFile,json(pins));
  const changedReport = structuredClone(read(report));
  changedReport.claims[0].parts[0].priorIndex = 99;
  const stale = path('stale');
  writeFileSync(stale,json(changedReport));
  refuse('finish',...context,stale,digest(readFileSync(stale)),accepted,receipt);
  assert.equal(existsSync(receipt),false);
  const receiptPin = ok('renewal','finish',...context,report,reportPin,accepted,receipt).digest;
  const verified = ok('renewal','verify',...context,receipt,receiptPin);
  assert.equal(verified.verified,true);
  assert.equal(verified.project,id);
  assert.equal(verified.analysisDigest,reportPin);
  assert.match(refuse('finish',...context,report,reportPin,accepted,receipt),/exists/i);
  for (const artifact of [report,decisions,accepted,receipt]) assert.doesNotMatch(readFileSync(artifact,'utf8'),/WITHHELD-LINE|The fixture includes evidence/);

  // The recipient only has the new edition, the new README, the receipt and its retained digest.
  const bundle = portable.path('received-receipt');
  const published = portable.path('edition');
  const source = portable.path('README');
  const packet = portable.path('extracted');
  for (const [from,to] of [[receipt,bundle],[after,published],[newSource,source]]) copyFileSync(from,to);
  portable.refuse('extract',bundle,'0'.repeat(64),packet);
  assert.equal(existsSync(packet),false);
  const extracted = portable.ok('renewal','extract',bundle,receiptPin,packet);
  assert.equal(extracted.digest,verified.packetDigest);
  assert.equal(portable.ok('passages','verify',published,pins.afterEdition,packet,extracted.digest,source).verified,true);
  const intact = readFileSync(packet);
  assert.doesNotMatch(intact.toString(),/WITHHELD-LINE/);
  assert.match(portable.refuse('extract',bundle,receiptPin,packet),/exists/i);
  assert.deepEqual(readFileSync(packet),intact);
  const tampered = read(bundle);
  tampered.packet.claims[0].parts[0].citations[0].start = 100;
  writeFileSync(bundle,json(tampered));
  portable.refuse('extract',bundle,digest(readFileSync(bundle)),portable.path('corrupt'));
  assert.equal(existsSync(portable.path('corrupt')),false);
  // Recomputing both hashes cannot turn unknown private fields, conflicting
  // revision pins or malformed citation ranges into a valid portable packet.
  for (const mutate of [
    packet => { packet.claims[0].privateNote = 'WITHHELD-REVIEW-NOTE'; },
    packet => { packet.revision = 'f'.repeat(40); },
    packet => { packet.claims[0].parts[0].citations[0].start = 0; },
  ]) {
    const malformed = read(receipt);
    mutate(malformed.packet);
    malformed.packetDigest = digest(json(malformed.packet));
    writeFileSync(bundle,json(malformed));
    portable.refuse('extract',bundle,digest(readFileSync(bundle)),portable.path('invalid'));
    assert.equal(existsSync(portable.path('invalid')),false);
  }
  copyFileSync(receipt,bundle);
  assert.equal(portable.ok('renewal','extract',bundle,receiptPin,portable.path('recovered')).digest,extracted.digest);
});

test('shipped comparison, explicit decisions and renewed packet have consistent retained hashes', t => {
  const {ok} = workspace(t);
  const result = ok('renewal','check-example');
  assert.equal(result.consistent,true);
  assert.equal(result.project,'cold-read');
  const archive = readFileSync(new URL('../docs/renewal/cold-read-passages.json',import.meta.url));
  assert.equal(result.packetDigest,digest(archive));
});
