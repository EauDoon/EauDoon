import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync,readFileSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkPassages,makePassages,outline } from '../lib/passage-core.mjs';

const digest = (b,alg='SHA-256') => createHash(alg).update(b).digest('hex');
const enc = x => Buffer.from(JSON.stringify(x));
const edition = JSON.parse(readFileSync(new URL('../docs/editions/edition.json',import.meta.url)));
const id='operator-labs';
const record=edition.records.find(r=>r.id===id);
const bytes=Buffer.from('Alpha\r\nBeta\r\nPRIVATE-CANARY\r\n');
const oid = b=>digest(Buffer.concat([Buffer.from('blob '+b.length+'\0'),b]),'SHA-1');
const part=(assessment,...citations)=>({assessment,citations});
const ref={relation:'supports',start:1,end:2};
const plan=[{kind:'summary',parts:[part('supported',ref)]},{kind:'boundary',parts:[part('partial',{...ref,relation:'limits'}),part('uncited')]}];
const make=(p=plan,b=bytes)=>makePassages(edition,digest(enc(edition)),id,b,oid(b),digest(b),p,digest);
const verify=(packet,b=bytes,ed=edition,pin=digest(enc(packet)))=>checkPassages(ed,enc(ed),packet,enc(packet),pin,b,digest);

test('identity binds raw bytes before CRLF decoding, exact line ranges and marked gaps',async()=>{
  const packet=await make();
  assert.ok(!JSON.stringify(packet).includes('Alpha') && !JSON.stringify(packet).includes('CANARY') && !JSON.stringify(packet).includes(record.claims[0].text));
  const result=await verify(packet);
  assert.deepEqual(result.claims[0].citations[0].lines,['Alpha','Beta']);
  assert.equal(result.claims[1].parts[1].assessment,'uncited');
  const changed=Buffer.from(bytes);
  changed[1]=122;
  for (const invalid of [changed,bytes.subarray(0,-1),Buffer.from(bytes.toString().replaceAll('\r\n','\n'))]) await assert.rejects(verify(packet,invalid),/Original source bytes/);
  await assert.rejects(verify(packet,bytes,edition,'0'.repeat(64)),/Packet bytes/);
  await assert.rejects(verify({...packet,editionDigest:'0'.repeat(64)}),/Edition binding/);
  await assert.rejects(verify({...packet,source:{...packet.source,gitBlob:'f'.repeat(40)}}),/Original source bytes/);
  const shifted=structuredClone(packet);
  shifted.claims[0].parts[0].citations[0].end=1;
  await assert.rejects(verify(shifted),/Passage digest/);
  await assert.rejects(checkPassages(edition,enc(edition),shifted,enc(packet),digest(enc(packet)),bytes,digest),/Parsed input/);
  assert.deepEqual(await verify(packet),result);
});

test('incomplete scope, ambiguous relations and unsafe source text fail closed', async()=>{
  for (const p of [[],[plan[0]], [plan[0],{kind:'boundary',parts:[]}], [{kind:'summary',parts:[part('supported',{...ref,relation:'context'})]},plan[1]],
    [{kind:'summary',parts:[part('uncited',ref)]},plan[1]], [{kind:'summary',parts:[part('partial')]},plan[1]],
    [{kind:'summary',parts:[part('partial',ref,ref)]},plan[1]]]) await assert.rejects(make(p));
  for (const bad of [{...ref,start:0},{...ref,end:90},{...ref,extra:'private'},{...ref,relation:'guess'}]) {
    await assert.rejects(make([{kind:'summary',parts:[part('supported',bad)]},plan[1]]),/range or relation/);
  }
  for (const b of [Buffer.alloc(0),Buffer.from('x\ry'),Buffer.from('\u202ehello'),Buffer.from([255])]) await assert.rejects(make(plan,b));
  assert.throws(()=>outline(edition,'../elsewhere'),/project/);
  assert.throws(()=>outline({...edition,records:[record,record]},id),/ambiguous/);
  assert.throws(()=>outline({...edition,records:[{...record,source:{...record.source,url:'file:///private'}}]},id),/source/);
  await assert.rejects(makePassages(edition,digest(enc(edition)),id,bytes,oid(bytes),'a'.repeat(64),plan,digest),/digest/);
});

test('CLI captures raw pinned objects, compares the independent-file workflow and recovers missing local sources', t=>{
  const dir=mkdtempSync(join(tmpdir(),'catalog-passage-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const git=(...args)=>{
    const r=spawnSync('git',args,{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    return r.stdout.trim();
  };
  git('init','--quiet');
  const sourcePath=join(dir,'README.md');
  writeFileSync(sourcePath,bytes);
  git('-c','core.autocrlf=false','add','README.md');
  git('-c','user.name=Synthetic','-c','user.email=fixture@example.invalid','-c','commit.gpgSign=false','commit','-m','offline fixture');
  const revision=git('rev-parse','HEAD');
  const file=join(dir,'edition.json'),p=join(dir,'plan.json'),a=join(dir,'a.json'),b=join(dir,'b.json');
  const draft=structuredClone(edition);
  const project=draft.records.find(r=>r.id===id);
  project.source={revision,url:'https://github.com/EauDoon/'+id+'/blob/'+revision+'/README.md'};
  for(const c of project.claims) c.source=project.source;
  writeFileSync(file,enc(draft));
  const sha=digest(enc(draft));
  const cli=(...args)=>spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/passages.mjs',import.meta.url)),...args],{encoding:'utf8',timeout:8000});
  const ok=(...args)=>{const r=cli(...args);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout)};
  assert.equal(ok('check-index').indexed,3);
  assert.equal(ok('outline',file,sha,id).length,2);
  ok('plan',file,sha,id,p);
  assert.equal(JSON.parse(readFileSync(p)).flatMap(c=>c.parts).filter(v=>v.assessment==='uncited').length,3);
  writeFileSync(p,enc(plan));
  const built=ok('capture',file,sha,id,sourcePath,oid(bytes),digest(bytes),p,a);
  assert.deepEqual(ok('capture-git',file,sha,id,dir,p,b),built);
  assert.equal(ok('verify-git',file,sha,b,built.digest,dir).gitTreeVerified,true);
  assert.equal(ok('verify',file,sha,a,built.digest,sourcePath).gitTreeVerified,false);
  assert.equal(cli('capture',file,sha,id,sourcePath,oid(bytes),digest(bytes),p,a).status,1);
  writeFileSync(sourcePath,'corrupt private marker');
  assert.equal(cli('verify',file,sha,a,built.digest,sourcePath).status,1);
  assert.equal(ok('verify-git',file,sha,a,built.digest,dir).gitTreeVerified,true);
  assert.equal(cli('verify',file,sha,a,'f'.repeat(64),sourcePath).status,1);
  const missing=cli('verify-git',file,sha,a,built.digest,join(dir,'PRIVATE-CANARY'));
  assert.equal(missing.status,1);
  assert.match(missing.stderr,/complete local checkout/);
  assert.doesNotMatch(missing.stderr,/CANARY/);
  writeFileSync(sourcePath,bytes);
  assert.equal(ok('verify',file,sha,a,built.digest,sourcePath).verified,true);
  assert.equal(cli('--help').status,0);
  assert.equal(cli('wrong').status,1);
});
