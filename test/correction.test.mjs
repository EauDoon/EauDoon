import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEdition, decide, propose } from '../lib/editions.mjs';
import { blobId, makePassages } from '../lib/passage-core.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const encode = value => JSON.stringify(value,null,2)+'\n';
const hash = (bytes,algorithm='sha256') => createHash(algorithm).update(bytes).digest('hex');
const read = path => JSON.parse(readFileSync(path));
function command(script,args,dir) {
  return spawnSync(process.execPath,[script,...args],{cwd:dir,encoding:'utf8',timeout:15000});
}
function ok(result) {
  assert.equal(result.status,0,result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}
function rejected(result) {
  assert.equal(result.status,1,result.stdout);
  assert.equal(result.stdout,'');
  assert.doesNotMatch(result.stderr,/PRIVATE-CANARY/);
}

const stable = 'llms-txt-personal-site';
const revised = 'operator-labs';
const withdrawn = 'cold-read';
const added = 'agent-team-os';
const ids = [stable,revised,withdrawn,added];

async function publish(dir,name,{updated=false,alternatePacket=false,bom=false}={}) {
  const p = join(dir,name);
  mkdirSync(p);
  const selected = updated ? [added,stable,revised] : [withdrawn,stable,revised];
  const records = selected.map(id => {
    const changed = updated && id === revised;
    const revision = (changed?'e':('abcd'[ids.indexOf(id)])).repeat(40);
    const source={revision,url:`https://github.com/EauDoon/${id}/blob/${revision}/README.md`};
    return {id,category:'publishing',tasks:['review-evidence'],reviewedOn:changed?'2026-11-30':'2026-11-28',source,
      claims:[
        {kind:'summary',basis:'catalog-summary',text:changed?'Synthetic corrected wording.':'Synthetic original wording.',source},
        {kind:'boundary',basis:'maintainer-assessment',text:'Synthetic coverage limitation.',source},
      ]};
  });
  const ledger={asOf:updated?'2026-11-30':'2026-11-29',inventoryDate:'2026-11-27',records};
  let proposal=propose(ledger);
  for(const record of records) {
    for(const c of record.claims) proposal=decide(ledger,proposal,record.id,c.kind,'approve');
  }
  const edition=buildEdition(ledger,proposal);
  const archive=join(p,'edition.json'), approvals=join(p,'proposal.json'), bundle=join(p,'handoff.json'), reader=join(p,'reader.html');
  writeFileSync(archive,(bom?'\uFEFF':'')+encode(edition));
  writeFileSync(approvals,encode(proposal));
  const fixed=[archive,hash(readFileSync(archive)),approvals,hash(readFileSync(approvals))];
  const evidence=[];
  for(const record of records) {
    const changed=updated && record.id===revised;
    const bytes=Buffer.from('Private source for fixture '+record.id+'\n'+(changed?'Updated fixture evidence.':'Original fixture evidence.')+'\nPRIVATE-CANARY-UNCITED\n');
    const range={relation:'supports',start:2,end:2};
    const plan=[{kind:'summary',parts:[{assessment:'supported',citations:[range]}]},
      {kind:'boundary',parts:[{assessment:'uncited',citations:[]}]}];
    const packet=await makePassages(edition,fixed[1],record.id,bytes,await blobId(bytes,hash),hash(bytes),plan,hash);
    // A valid alternate serialization has its own retained byte digest.
    const packetText = alternatePacket && record.id===stable ? JSON.stringify(packet)+'\n' : encode(packet);
    const packetFile=join(p,record.id+'.packet.json'), readme=join(p,record.id+'.source.md');
    writeFileSync(packetFile,packetText);
    writeFileSync(readme,bytes);
    evidence.push(packetFile,hash(packetText),readme);
  }
  const publisher=join(root,'scripts/publication.mjs');
  const handoff=ok(command(publisher,['handoff',...fixed,bundle,...evidence],p));
  ok(command(publisher,['build',...fixed,reader,...evidence],p));
  assert.equal(handoff.readerDigest,hash(readFileSync(reader)));
  assert.equal(handoff.bundleDigest,hash(readFileSync(bundle)));
  return {bundle,archive,reader,bundleDigest:handoff.bundleDigest,readerDigest:handoff.readerDigest,ref:[bundle,handoff.bundleDigest,archive]};
}

function workspace(t) {
  const dir=mkdtempSync(join(tmpdir(),'publication-correction-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const receiver=join(dir,'receiver');
  mkdirSync(receiver);
  const script=join(receiver,'recipient.mjs');
  copyFileSync(join(root,'scripts/recipient.mjs'),script);
  return {dir,receiver,cli:(...args)=>command(script,args,receiver)};
}

test('detached correction describes exact changes and restores only the verified replacement reader',async t=>{
  const {dir,receiver,cli}=workspace(t);
  const before=await publish(dir,'before');
  const after=await publish(dir,'after',{updated:true});
  const notice=join(receiver,'notice.json');
  const version=ok(cli('correction',...before.ref,...after.ref,notice));
  const exact=readFileSync(notice);
  assert.equal(version.noticeDigest,hash(exact));
  assert.doesNotMatch(exact.toString(),/PRIVATE-CANARY|Private source for fixture/);
  const document=JSON.parse(exact);
  assert.equal(document.before.bundleDigest,before.bundleDigest);
  assert.equal(document.after.readerDigest,after.readerDigest);
  const changes=new Map(document.projects.map(p=>[p.id,p]));
  assert.equal(changes.get(added).change,'added');
  assert.equal(changes.get(withdrawn).change,'withdrawn');
  assert.equal(changes.get(stable).change,'packet-only');
  const updated=changes.get(revised);
  assert.equal(updated.change,'updated');
  assert.deepEqual(updated.claims,[{kind:'summary',before:'Synthetic original wording.',after:'Synthetic corrected wording.'}]);
  assert.ok(updated.metadata.some(c=>c.field==='reviewedOn' && c.before==='2026-11-28' && c.after==='2026-11-30'));
  assert.equal(updated.source.before.revision,'b'.repeat(40));
  assert.equal(updated.source.after.revision,'e'.repeat(40));
  assert.equal(updated.passages.withdrawn.length,1);
  assert.equal(updated.passages.added.length,1);
  assert.notEqual(updated.passages.withdrawn[0].sha256,updated.passages.added[0].sha256);
  rejected(cli('correction',...before.ref,...after.ref,notice));
  assert.deepEqual(readFileSync(notice),exact);

  const destination=join(receiver,'updated.html');
  const previous=readFileSync(before.reader);
  const expect=readFileSync(after.reader);
  const apply=(file,receiptPin,from=before,oldReader=before.reader,to=after,dest=destination)=>
    cli('apply-correction',file,receiptPin,...from.ref,oldReader,...to.ref,dest);
  rejected(apply(notice,version.noticeDigest,after,after.reader,before));
  rejected(apply(notice,version.noticeDigest,before,after.reader,after));
  rejected(apply(notice,'0'.repeat(64)));
  rejected(apply(notice,version.noticeDigest,before,before.reader,before));
  const unchanged=join(receiver,'unchanged.json');
  rejected(cli('correction',...before.ref,...before.ref,unchanged));
  assert.equal(existsSync(unchanged),false);

  const alteredFile=join(receiver,'changed-edition.json');
  const substituted=read(after.archive);
  substituted.records[0].claims[0].text='PRIVATE-CANARY-FALSE';
  writeFileSync(alteredFile,encode(substituted));
  const alteredEdition={...after,ref:[after.bundle,after.bundleDigest,alteredFile]};
  rejected(apply(notice,version.noticeDigest,before,before.reader,alteredEdition));
  assert.equal(existsSync(destination),false);
  const forged=join(receiver,'forged.json');
  for (const edit of [
    d=>{ d.projects.find(p=>p.id===revised).claims[0].after='Misleading correction.'; },
    d=>{ d.projects=d.projects.filter(p=>p.id!==withdrawn); },
    d=>{ d.after.bundleDigest=d.before.bundleDigest; },
    d=>{ d.projects[0].privateNote='PRIVATE-CANARY-NOTE'; },
  ]) {
    const fake=structuredClone(document);
    edit(fake);
    writeFileSync(forged,encode(fake));
    // Trusting the digest of a substituted file still requires exact regeneration.
    rejected(apply(forged,hash(readFileSync(forged))));
    assert.equal(existsSync(destination),false);
  }
  writeFileSync(destination,'saved prior contents');
  rejected(apply(notice,version.noticeDigest));
  assert.equal(readFileSync(destination,'utf8'),'saved prior contents');
  assert.deepEqual(readFileSync(before.reader),previous);
  const recovered=join(receiver,'recovered.html');
  const restored=ok(apply(notice,version.noticeDigest,before,before.reader,after,recovered));
  assert.equal(restored.readerDigest,after.readerDigest);
  assert.equal(restored.sourceAudit,'not-run');
  assert.equal(restored.restored,true);
  assert.deepEqual(readFileSync(recovered),expect);
  assert.deepEqual(readFileSync(before.reader),previous);
  assert.equal(ok(cli('verify',after.bundle,after.bundleDigest,recovered)).readerVerified,true);
  rejected(cli('verify',before.bundle,before.bundleDigest,recovered));
  const replay=join(receiver,'notice-rebuilt.json');
  // The publisher checkout and the detached recipient must agree byte for byte.
  ok(command(join(root,'scripts/recipient.mjs'),['correction',...before.ref,...after.ref,replay],dir));
  assert.deepEqual(readFileSync(replay),exact);
});

test('a changed packet alone does not become a claim edit or a new source assessment',async t=>{
  const {dir,receiver,cli}=workspace(t);
  // UTF-8 BOM is accepted by the strict publisher. The independently pinned
  // edition sidecars and their verified digests include these three bytes.
  const before=await publish(dir,'before',{bom:true});
  const after=await publish(dir,'after',{alternatePacket:true,bom:true});
  assert.deepEqual(readFileSync(before.archive).subarray(0,3),Buffer.from([0xef,0xbb,0xbf]));
  assert.deepEqual(readFileSync(before.archive),readFileSync(after.archive));
  assert.notEqual(before.readerDigest,after.readerDigest);
  const notice=join(receiver,'packet-notice.json');
  const {noticeDigest}=ok(cli('correction',...before.ref,...after.ref,notice));
  const rows=read(notice).projects;
  assert.equal(rows.length,1);
  const row=rows[0];
  assert.equal(row.id,stable);
  assert.equal(row.change,'packet-only');
  assert.deepEqual(row.claims,[]);
  assert.deepEqual(row.metadata,[]);
  assert.equal(row.source,null);
  assert.deepEqual(row.passages,{withdrawn:[],added:[]});
  assert.notEqual(row.packet.before,row.packet.after);
  const dest=join(receiver,'packet-reader.html');
  ok(cli('apply-correction',notice,noticeDigest,...before.ref,before.reader,...after.ref,dest));
  assert.deepEqual(readFileSync(dest),readFileSync(after.reader));
});
