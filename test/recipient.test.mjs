import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { propose, decide, buildEdition } from '../lib/editions.mjs';
import { makePassages, blobId } from '../lib/passage-core.mjs';
import { evidenceDir } from './fixture.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const pin = (bytes,algorithm='SHA-256') => createHash(algorithm).update(bytes).digest('hex');
const encode = value => JSON.stringify(value,null,2)+'\n';
const run = (exe,args,cwd) => spawnSync(exe,args,{cwd,encoding:'utf8',timeout:15000});
function ok(result) {
  assert.equal(result.status,0,result.stderr);
  return result.stdout;
}
function rejected(result) {
  assert.equal(result.status,1,result.stdout);
  assert.equal(result.stdout,'');
  assert.doesNotMatch(result.stderr,/PRIVATE-LOCAL/);
}
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'recipient-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  return dir;
}

test('separated recipient restores the reader and checks the historical tree, working files and replacement refs cannot substitute evidence',async t=>{
  const dir=fixture(t),receiver=join(dir,'receiver'),project=join(dir,'PRIVATE-LOCAL-GIT'),publisher=join(dir,'publisher');
  for (const p of [receiver,project,publisher]) mkdirSync(p);
  const git=(...args)=>ok(run('git',['-c','core.autocrlf=false','-c','commit.gpgSign=false','-c','user.name=Fixture','-c','user.email=fixture@example.invalid',...args],project)).trim();
  git('init','--quiet');
  const source=Buffer.from('Synthetic fixture description.\r\nPRIVATE-LOCAL-UNCITED\r\n');
  const second=Buffer.from('Different historical fixture.\n');
  function commit(b,message) {
    writeFileSync(join(project,'README.md'),b);
    git('add','README.md'); git('commit','--quiet','-m',message);
    return git('rev-parse','HEAD');
  }
  const original=commit(source,'first'), later=commit(second,'second');
  git('replace',original,later);
  const id='operator-labs';
  async function publish(sourceBytes,revision,assessment='supported') {
    const location={revision,url:'https://github.com/EauDoon/'+id+'/blob/'+revision+'/README.md'};
    const record={id,category:'publishing',tasks:['review-evidence'],reviewedOn:'2026-11-28',source:location,
      claims:[{kind:'summary',basis:'catalog-summary',text:'Synthetic statement.',source:location},
        {kind:'boundary',basis:'maintainer-assessment',text:'Unknown reach.',source:location}]};
    const ledger={asOf:'2026-11-30',inventoryDate:'2026-11-27',records:[record]};
    let proposal=propose(ledger);
    for (const c of record.claims) proposal=decide(ledger,proposal,id,c.kind,'approve');
    const edition=buildEdition(ledger,proposal);
    const evidence=await makePassages(edition,pin(encode(edition)),id,sourceBytes,await blobId(sourceBytes,pin),pin(sourceBytes),
      [{kind:'summary',parts:[{assessment,citations:[{relation:assessment==='supported'?'supports':'context',start:1,end:1}]}]},
        {kind:'boundary',parts:[{assessment:'uncited',citations:[]}]}],pin);
    const args=[];
    for (const [path,value] of [['edition',edition],['proposal',proposal]]) {
      writeFileSync(join(publisher,path),encode(value));args.push(path,pin(encode(value)));
    }
    writeFileSync(join(publisher,'packet'),encode(evidence));writeFileSync(join(publisher,'source'),sourceBytes);
    return run(process.execPath,[join(root,'scripts/publication.mjs'),'--evidence',evidenceDir,'handoff',...args,'bundle','packet',pin(encode(evidence)),'source'],publisher);
  }
  const result=JSON.parse(ok(await publish(source,original)));
  const b=readFileSync(join(publisher,'bundle')),bundleDigest=pin(b);
  assert.equal(result.bundleDigest,bundleDigest);
  assert.doesNotMatch(b.toString(),/PRIVATE-LOCAL/);
  copyFileSync(join(root,'scripts/recipient.mjs'),join(receiver,'recipient.mjs'));
  writeFileSync(join(receiver,'delivery'),b);
  const cli=(cmd,...args)=>run(process.execPath,['recipient.mjs',cmd,'delivery',bundleDigest,...args],receiver);
  ok(cli('inspect'));
  ok(cli('restore','reader.html'));
  const reader=readFileSync(join(receiver,'reader.html'));
  assert.equal(pin(reader),result.readerDigest);
  assert.doesNotMatch(reader.toString(),/PRIVATE-LOCAL/);
  rejected(cli('restore','reader.html'));
  ok(cli('verify','reader.html'));
  ok(cli('audit','reader.html',id,project));
  for(const extra of [[],[id,project,id,project],['unknown',project],[id,join(dir,'PRIVATE-LOCAL-missing')]]) rejected(cli('audit','reader.html',...extra));
  writeFileSync(join(receiver,'reader.html'),'changed');
  rejected(cli('verify','reader.html'));
  ok(cli('restore','restored.html'));
  ok(cli('audit','restored.html',id,project));
  rmSync(join(publisher,'bundle'));
  const held=await publish(source,original,'partial');
  assert.equal(held.status,1);
  assert.equal(existsSync(join(publisher,'bundle')),false);

  // These exact source bytes pass the publisher's portable packet checks,
  // but belong to a different Git commit. Retaining this handoff's own digest
  // establishes delivery identity only. The independent Git audit must fail.
  const inconsistent=JSON.parse(ok(await publish(source,later)));
  copyFileSync(join(publisher,'bundle'),join(receiver,'delivery'));
  rejected(cli('inspect'));
  const received=(cmd,...args)=>run(process.execPath,['recipient.mjs',cmd,'delivery',inconsistent.bundleDigest,...args],receiver);
  ok(received('restore','other.html'));
  rejected(received('audit','other.html',id,project));
  writeFileSync(join(receiver,'delivery'),b);
  ok(cli('audit','restored.html',id,project));
});

test('shipped bundle fails closed on malformed or oversized inputs and protects an existing recipient file',t=>{
  const dir=fixture(t);
  const example=readFileSync(join(root,'docs/publication/handoff.json'));
  const expected='894e1a2988b04d11371ca9a20eed09d9fa3abf0738a9823db3d7d99b38d6e104';
  assert.equal(pin(example),expected);
  const reader=readFileSync(join(root,'docs/publication/reader.html'));
  const bundle=JSON.parse(example);
  assert.deepEqual(Buffer.from(bundle.reader.data,'base64'),reader);
  const exec=(cmd,sha,...args)=>run(process.execPath,[join(root,'scripts/recipient.mjs'),cmd,'delivery',sha,...args],dir);
  const file=join(dir,'delivery');
  writeFileSync(file,example);
  ok(exec('restore',expected,'saved'));
  rejected(exec('inspect','0'.repeat(64)));
  const corrupt=[];
  for (const edit of [
    b=>{b.projects[0].commitMessage='PRIVATE-LOCAL-notes';},
    b=>{b.projects.push(b.projects[0]);},
    b=>{b.reader.data+=' ';}, b=>{b.reader.bytes++;},
    b=>{b.reader.sha256='0'.repeat(64);},b=>{b.projects[0].passages[0].start=0;},
    b=>{b.projects[0].passages.push(b.projects[0].passages[0]);},
  ]) {
    const changed=structuredClone(bundle);edit(changed);corrupt.push(Buffer.from(encode(changed)));
  }
  corrupt.push(Buffer.from(example.toString().replace('"schemaVersion": 1','"schemaVersion": 1, "schemaVersion": 1')),Buffer.alloc(8*1024*1024+1,32));
  for(const bad of corrupt) {
    writeFileSync(file,bad);
    rejected(exec('inspect',pin(bad)));
    assert.deepEqual(readFileSync(join(dir,'saved')),reader);
  }
  writeFileSync(file,example);
  ok(exec('verify',expected,'saved'));
});
