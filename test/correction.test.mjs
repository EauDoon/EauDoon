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
import { evidenceDir } from './fixture.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const encode = value => JSON.stringify(value,null,2)+'\n';
const hash = (bytes,algorithm='sha256') => createHash(algorithm).update(bytes).digest('hex');
const read = path => JSON.parse(readFileSync(path));
function command(script,args,dir) {
  const evidence=/(?:publication|resolution)\.mjs$/.test(script) ? ['--evidence',evidenceDir] : [];
  return spawnSync(process.execPath,[script,...evidence,...args],{cwd:dir,encoding:'utf8',timeout:15000});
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

async function publish(dir,name,{updated=false,alternatePacket=false,bom=false,packetReview,editRecords}={}) {
  const p = join(dir,name);
  mkdirSync(p);
  const selected = updated ? [added,stable,revised] : [withdrawn,stable,revised];
  const initialRecords = selected.map(id => {
    const changed = updated && id === revised;
    const revision = (changed?'e':('abcd'[ids.indexOf(id)])).repeat(40);
    const source={revision,url:`https://github.com/EauDoon/${id}/blob/${revision}/README.md`};
    return {id,category:'publishing',tasks:['review-evidence'],reviewedOn:changed?'2026-11-30':'2026-11-28',source,
      claims:[
        {kind:'summary',basis:'catalog-summary',text:changed?'Synthetic corrected wording.':'Synthetic original wording.',source},
        {kind:'boundary',basis:'maintainer-assessment',text:packetReview && id===stable ? 'Repeated synthetic qualification. Repeated synthetic qualification.' : 'Synthetic coverage limitation.',source},
      ]};
  });
  const records=editRecords ? editRecords(initialRecords) : initialRecords;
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
    if (packetReview && record.id===stable) {
      const line=(relation,start)=>({relation,start,end:start});
      const oldCitations=[line('limits',2),line('context',1)];
      const amended=packetReview==='amended';
      const first=amended ? [line('context',1),line('supports',2)] :
        packetReview==='reordered' ? oldCitations.toReversed() : oldCitations;
      plan[1].parts=[{assessment:'partial',citations:first},amended
        ? {assessment:'supported',citations:[line('supports',2)]}
        : {assessment:'uncited',citations:[]}];
    }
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

// Supply a detached recipient with a pinned correction, both editions and packets,
// and exactly one local README. All handoffs below came from the strict publisher.
function reviewInputs(cli, dir, name, before, after, id=stable) {
  const notice=join(dir,name+'-notice.json');
  const {noticeDigest}=ok(cli('correction',...before.ref,...after.ref,notice));
  const artifact=(version,suffix)=>join(version.bundle,'..',id+suffix);
  const oldPacket=artifact(before,'.packet.json'), newPacket=artifact(after,'.packet.json');
  const readme=artifact(before,'.source.md');
  return {notice,noticeDigest,oldPacket,newPacket,readme,
    args:[notice,noticeDigest,id,...before.ref,oldPacket,...after.ref,newPacket,readme]};
}

test('verified packet reviews distinguish per-part changes, citation order, edition rebinding and packet encoding',async t=>{
  const {dir,receiver,cli}=workspace(t);
  const old=await publish(dir,'original',{packetReview:'baseline'});
  const cases=[
    ['judgments',{packetReview:'amended'},'judgment-changed'],
    ['order',{packetReview:'reordered'},'citation-order-only'],
    ['encoding',{alternatePacket:true},'encoding-only'],
    ['edition',{updated:true},'edition-rebound'],
  ];
  for (const [name,options,classification] of cases) {
    const next=await publish(dir,name,{packetReview:'baseline',...options});
    const {args,noticeDigest}=reviewInputs(cli,dir,name,old,next);
    const output=join(receiver,name+'.json');
    const result=ok(cli('review-packets',...args,output));
    const bytes=readFileSync(output);
    const report=JSON.parse(bytes);
    assert.equal(result.reportDigest,hash(bytes));
    assert.equal(result.classification,classification);
    assert.equal(report.classification,classification);
    assert.equal(report.sourceBytesVerified,true);
    assert.equal(report.gitHistoryAudited,false);
    assert.equal(report.project,stable);
    assert.equal(report.noticeDigest,noticeDigest);
    assert.equal(report.editionRebound,name==='edition');
    assert.equal(report.source.sourceDigest,hash(readFileSync(args.at(-1))));
    assert.deepEqual(report.parts.map(p=>[p.kind,p.index]),[['summary',0],['boundary',0],['boundary',1]]);
    const [summary,first,second]=report.parts;
    assert.equal(first.claimPartDigest,second.claimPartDigest);
    assert.deepEqual(summary.withdrawn,[]);
    assert.deepEqual(summary.added,[]);
    const line2=hash(Buffer.from('Original fixture evidence.'));
    if (name==='judgments') {
      assert.deepEqual(first.assessment,{before:'partial',after:'partial'});
      assert.deepEqual(second.assessment,{before:'uncited',after:'supported'});
      assert.deepEqual(first.withdrawn,[{relation:'limits',start:2,end:2,sha256:line2}]);
      assert.deepEqual(first.added,[{relation:'supports',start:2,end:2,sha256:line2}]);
      assert.deepEqual(second.added,[{relation:'supports',start:2,end:2,sha256:line2}]);
    } else {
      assert.ok(report.parts.every(p=>p.assessment.before===p.assessment.after && p.added.length===0 && p.withdrawn.length===0));
      assert.equal(first.citationOrderChanged,name==='order');
    }
    assert.doesNotMatch(bytes.toString(),/PRIVATE-CANARY|Private source for fixture|Original fixture evidence|Repeated synthetic qualification|Synthetic original wording/);
    const verified=ok(command(join(root,'scripts/recipient.mjs'),['verify-packet-review',...args,output,result.reportDigest],dir));
    assert.equal(verified.verified,true);
    assert.equal(verified.reportDigest,result.reportDigest);
    rejected(cli('review-packets',...args,output));
    assert.deepEqual(readFileSync(output),bytes);
  }
});

test('stale notice, mismatched sidecars, substituted reports and false passage identities fail closed',async t=>{
  const {dir,receiver,cli}=workspace(t);
  const before=await publish(dir,'before',{packetReview:'baseline'});
  const after=await publish(dir,'after',{packetReview:'amended'});
  const input=reviewInputs(cli,dir,'semantic',before,after);
  const {args,notice,oldPacket,newPacket,readme}=input;
  const output=join(receiver,'review.json');
  function refuses(altered) {
    rejected(cli('review-packets',...altered,output));
    assert.equal(existsSync(output),false);
  }
  function substitute(index,value) {
    const altered=[...args];
    altered[index]=value;
    return altered;
  }
  refuses(substitute(1,'0'.repeat(64)));
  refuses(substitute(4,'0'.repeat(64)));
  refuses(substitute(6,newPacket));
  refuses(substitute(10,oldPacket));
  refuses(substitute(2,'operator-labs'));
  const modifiedSource=join(dir,'PRIVATE-CANARY-source.md');
  writeFileSync(modifiedSource,Buffer.concat([readFileSync(readme),Buffer.from('extra\n')]));
  refuses(substitute(11,modifiedSource));
  const forgedNotice=join(dir,'false-notice.json');
  const lie=read(notice);
  lie.projects[0].change='updated';
  writeFileSync(forgedNotice,encode(lie));
  const amended=[...args];
  amended[0]=forgedNotice;
  amended[1]=hash(readFileSync(forgedNotice));
  refuses(amended);

  // These handoffs have consistent packet pins and still have exactly the
  // same aggregate ranges. Local README bytes independently contradict a
  // cited digest even after the edited files and their notice are re-pinned.
  function rebind(version,filename,replaceDigest) {
    const bundle=read(version.bundle), packet=read(join(version.bundle,'..',stable+'.packet.json'));
    const project=bundle.projects.find(p=>p.id===stable);
    replaceDigest(project,packet);
    const packetFile=join(dir,filename+'.json');
    writeFileSync(packetFile,encode(packet));
    project.packetDigest=hash(readFileSync(packetFile));
    const bundleFile=join(dir,filename+'-handoff.json');
    writeFileSync(bundleFile,encode(bundle));
    return {ref:[bundleFile,hash(readFileSync(bundleFile)),version.archive],packetFile};
  }
  function badPair(label,edit) {
    const old=rebind(before,label+'-old',edit);
    const next=rebind(after,label+'-new',edit);
    const bogusNotice=join(dir,label+'-notice.json');
    const {noticeDigest}=ok(cli('correction',...old.ref,...next.ref,bogusNotice));
    refuses([bogusNotice,noticeDigest,stable,...old.ref,old.packetFile,...next.ref,next.packetFile,readme]);
  }
  badPair('false-digest',(project,packet)=>{
    project.passages.find(p=>p.start===1).sha256='a'.repeat(64);
    for(const claim of packet.claims) for(const part of claim.parts) for(const cite of part.citations) {
      if (cite.start===1) cite.sha256='a'.repeat(64);
    }
  });
  badPair('truncated-manifest',project=>{project.passages=project.passages.filter(p=>p.start!==1);});

  const outside=await publish(dir,'other-edition',{updated:true,packetReview:'baseline'});
  const changed=reviewInputs(cli,dir,'changed-project',before,outside,revised);
  refuses(changed.args);

  const {reportDigest}=ok(cli('review-packets',...args,output));
  const original=readFileSync(output);
  const forged=join(dir,'PRIVATE-CANARY-forged-report.json');
  const report=JSON.parse(original);
  report.parts[2].assessment.after='uncited';
  writeFileSync(forged,encode(report));
  rejected(cli('verify-packet-review',...args,forged,hash(readFileSync(forged))));
  rejected(cli('verify-packet-review',...args,output,'f'.repeat(64)));
  assert.equal(ok(cli('verify-packet-review',...args,output,reportDigest)).verified,true);
  const recovered=join(receiver,'recovered.json');
  ok(cli('review-packets',...args,recovered));
  assert.deepEqual(readFileSync(recovered),original);
});

test('a returning recipient can recover the whole accepted correction path, including temporary withdrawals',async t=>{
  const {dir,receiver,cli}=workspace(t);
  const a=await publish(dir,'stage-a');
  const b=await publish(dir,'stage-b',{updated:true});
  const c=await publish(dir,'stage-c',{alternatePacket:true});
  const d=await publish(dir,'stage-d',{bom:true});
  const e=await publish(dir,'stage-e',{bom:true,alternatePacket:true});
  function notice(from,to,label) {
    const path=join(dir,label+'.json');
    const {noticeDigest}=ok(cli('correction',...from.ref,...to.ref,path));
    return ['--notice',path,noticeDigest];
  }
  const ab=notice(a,b,'ab'),bc=notice(b,c,'bc'),ac=notice(a,c,'ac'),ba=notice(b,a,'ba');
  const de=notice(d,e,'de'),ed=notice(e,d,'ed');
  const delivery=version=>['--delivery',...version.ref];
  const [da,db,dc,dd,ee]=[a,b,c,d,e].map(delivery);
  const shuffled=[...bc,...dc,...da,...ab,...db];
  const from=a.bundleDigest,to=c.bundleDigest;
  const route=join(receiver,'route.json'),clean=join(receiver,'fresh.html');
  const startBytes=readFileSync(a.reader);
  const {routeDigest}=ok(cli('trace-corrections',from,to,route,...shuffled));
  const itinerary=read(route);
  assert.equal(routeDigest,hash(readFileSync(route)));
  assert.equal(itinerary.from,from);
  assert.equal(itinerary.to,to);
  assert.deepEqual(itinerary.hops.map(h=>[h.before.bundleDigest,h.after.bundleDigest,h.noticeDigest]),[
    [from,b.bundleDigest,ab[2]],[b.bundleDigest,to,bc[2]],
  ]);
  for (const [i,edge] of [ab,bc].entries()) {
    const expected=read(edge[1]).projects.map(p=>({id:p.id,change:p.change,claimKinds:p.claims.map(c=>c.kind)}));
    assert.deepEqual(itinerary.hops[i].projects,expected);
  }
  assert.deepEqual(itinerary.hops.map(h=>h.projects.find(p=>p.id===withdrawn).change),['withdrawn','added']);
  assert.equal(read(ac[1]).projects.some(p=>p.id===withdrawn),false);
  assert.doesNotMatch(readFileSync(route,'utf8'),/PRIVATE-CANARY|Synthetic original|Synthetic corrected|source\.md/);

  const publisher=join(root,'scripts/recipient.mjs');
  const replay=join(dir,'independent-route.json');
  ok(command(publisher,['trace-corrections',from,to,replay,...da,...db,...dc,...ab,...bc],dir));
  assert.deepEqual(readFileSync(replay),readFileSync(route));
  rejected(cli('trace-corrections',from,to,route,...shuffled));
  assert.equal(hash(readFileSync(route)),routeDigest);

  const groupsRejected=(groups,first=from,last=to)=>{
    const unused=join(receiver,'invalid-route.json');
    rejected(cli('trace-corrections',first,last,unused,...groups));
    assert.equal(existsSync(unused),false);
  };
  groupsRejected([...da,...db,...dc,...ab]);                    // Missing B to C.
  groupsRejected([...da,...db,...dc,...ab,...ac]);              // Fork at A.
  groupsRejected([...da,...db,...dc,...ac,...bc]);              // Join at C.
  groupsRejected([...da,...db,...ab,...ba],from,b.bundleDigest);
  groupsRejected([...shuffled,...dd,...ee,...de,...ed]);        // Disconnected cycle.
  groupsRejected([...shuffled,...dd]);                           // Unused delivery.
  groupsRejected([...shuffled,...ab]);                           // Duplicate notice.
  groupsRejected([...shuffled,...da]);                           // Duplicate delivery.
  groupsRejected(shuffled,to,from);
  groupsRejected(shuffled,from,from);
  groupsRejected(shuffled,from,d.bundleDigest);
  // Unique notice pins hit the count bound before file contents are opened.
  const unavailable=join(receiver,'PRIVATE-CANARY-unavailable');
  const tooMany=Array.from({length:17},(_,i)=>['--notice',unavailable,hash(String(i))]).flat();
  const oversized=cli('trace-corrections',from,to,join(receiver,'invalid-route.json'),...da,...db,...tooMany);
  rejected(oversized);
  assert.match(oversized.stderr,/16 distinct pinned notices/);
  const padded=join(dir,'large.json');
  writeFileSync(padded,Buffer.alloc(8*1024*1024,32));
  const largeDeliveries=[a,b,c,d,e].flatMap(v=>['--delivery',padded,v.bundleDigest,v.archive]);
  const overBudget=cli('trace-corrections',from,to,join(receiver,'invalid-route.json'),...largeDeliveries,...ab,...bc,...de,...ed);
  rejected(overBudget);
  assert.match(overBudget.stderr,/cumulative 32 MiB/);
  assert.equal(existsSync(join(receiver,'invalid-route.json')),false);
  const falseStep=read(bc[1]);
  falseStep.projects=falseStep.projects.filter(p=>p.id!==withdrawn);
  const altered=join(dir,'PRIVATE-CANARY-notice.json');
  writeFileSync(altered,encode(falseStep));
  groupsRejected([...da,...db,...dc,...ab,'--notice',altered,hash(readFileSync(altered))]);

  const catchUp=(file,pin,start,output,groups=shuffled)=>
    cli('catch-up',from,to,file,pin,start,output,...groups);
  rejected(catchUp(route,'0'.repeat(64),a.reader,clean));
  rejected(catchUp(route,routeDigest,b.reader,clean));
  // A fresh, genuine shortcut cannot silently replace an already accepted itinerary.
  rejected(catchUp(route,routeDigest,a.reader,clean,[...da,...dc,...ac]));
  const misleading=join(receiver,'misleading.json');
  const falseRoute=structuredClone(itinerary);
  falseRoute.hops[0].projects=[];
  writeFileSync(misleading,encode(falseRoute));
  rejected(catchUp(misleading,hash(readFileSync(misleading)),a.reader,clean));
  assert.equal(existsSync(clean),false);
  const middle=join(dir,'legacy-middle.html');
  const final=join(dir,'legacy-final.html');
  ok(cli('apply-correction',ab[1],ab[2],...a.ref,a.reader,...b.ref,middle));
  ok(cli('apply-correction',bc[1],bc[2],...b.ref,middle,...c.ref,final));
  ok(command(publisher,['catch-up',from,to,route,routeDigest,a.reader,clean,...shuffled],dir));
  assert.deepEqual(readFileSync(clean),readFileSync(final));
  assert.deepEqual(readFileSync(clean),readFileSync(c.reader));
  ok(cli('verify',...c.ref.slice(0,2),clean));
  rejected(catchUp(route,routeDigest,a.reader,clean));
  assert.deepEqual(readFileSync(clean),readFileSync(c.reader));
  assert.deepEqual(readFileSync(a.reader),startBytes);
});

function forkRecords(side) {
  return records=>{
    function extra(id) {
      const record=structuredClone(records.find(r=>r.id===stable));
      record.id=id;
      const source={revision:record.source.revision,url:'https://github.com/EauDoon/'+id+'/blob/'+record.source.revision+'/README.md'};
      record.source=source;
      for(const claim of record.claims) claim.source=source;
      return record;
    }
    const unchanged=extra('stable-desk'), independent=extra('decision-labs');
    const base=[...records,unchanged,independent];
    if(side==='base') return base;
    const left=side==='left';
    const subject=base.find(r=>r.id===revised);
    subject.claims[0].text=left ? 'Synthetic amber revision.' : 'Synthetic blue revision.';
    subject.claims[1].text='Synthetic shared boundary revision.';
    if(left) independent.reviewedOn='2026-11-29';
    else {
      independent.category='discovery';
      base.find(r=>r.id===withdrawn).claims[0].text='Synthetic retained and amended.';
    }
    const newlyAdded=extra(added);
    newlyAdded.claims[1].text=left ? 'Synthetic narrow boundary.' : 'Synthetic broad boundary.';
    base.push(newlyAdded);
    return left ? base.filter(r=>r.id!==withdrawn && r.id!==unchanged.id) : base;
  };
}

test('review competing corrections against their common parent and restore either complete successor',async t=>{
  const {dir,receiver,cli}=workspace(t);
  const base=await publish(dir,'parent',{editRecords:forkRecords('base')});
  const left=await publish(dir,'amber',{editRecords:forkRecords('left')});
  const right=await publish(dir,'blue',{editRecords:forkRecords('right')});
  const notice=(from,to,label)=>{
    const path=join(dir,label+'.json');
    return ['--notice',path,ok(cli('correction',...from.ref,...to.ref,path)).noticeDigest];
  };
  const l=notice(base,left,'left'),r=notice(base,right,'right'),other=notice(left,right,'linear');
  const pins=[base.bundleDigest,left.bundleDigest,right.bundleDigest];
  const d=stage=>['--delivery',...stage.ref];
  const groups=[...r,...d(right),...d(base),...l,...d(left)];
  const path=join(receiver,'review.json');
  const {reportDigest}=ok(cli('compare-fork',...pins,path,...groups));
  const bytes=readFileSync(path),report=read(path);
  assert.equal(hash(bytes),reportDigest);
  assert.doesNotMatch(bytes.toString(),/PRIVATE-CANARY|Private source for fixture/);
  assert.deepEqual([report.base.bundleDigest,report.left.bundleDigest,report.right.bundleDigest],pins);
  assert.deepEqual([report.leftNoticeDigest,report.rightNoticeDigest],[l[2],r[2]]);
  const row=id=>report.projects.find(p=>p.id===id);
  const field=(id,name)=>row(id).fields.find(f=>f.field===name);
  assert.deepEqual(field(revised,'summary'),{field:'summary',state:'conflict',base:'Synthetic original wording.',
    left:'Synthetic amber revision.',right:'Synthetic blue revision.'});
  assert.equal(field(revised,'boundary').state,'agreed');
  assert.equal(field('decision-labs','category').state,'right-only');
  assert.equal(field('decision-labs','reviewedOn').state,'left-only');
  assert.deepEqual(row('decision-labs').flags,[]);
  assert.ok(row(withdrawn).flags.includes('withdrawal-vs-edit'));
  assert.deepEqual(row('stable-desk').flags,[]);
  assert.equal(field('stable-desk','presence').state,'left-only');
  assert.ok(row(added).flags.includes('divergent-addition'));
  assert.equal(field(added,'boundary').state,'conflict');
  assert.deepEqual(row(stable).fields,[]);
  assert.deepEqual(row(stable).flags,[]);
  assert.equal(row(stable).packets.assessmentCompared,false);
  assert.notEqual(row(stable).packets.left,row(stable).packets.right);
  const installed=join(root,'scripts/recipient.mjs');
  const copy=join(dir,'independent.json');
  ok(command(installed,['compare-fork',...pins,copy,...d(base),...d(left),...d(right),...l,...r],dir));
  assert.deepEqual(readFileSync(copy),bytes);
  const badReport=join(receiver,'invalid-report.json');
  const compare=(artifacts,which=pins)=>cli('compare-fork',...which,badReport,...artifacts);
  rejected(compare([...d(base),...d(left),...d(right),...l,...other]));
  rejected(compare([...d(base),...d(left),...d(right),...l,...l]));
  rejected(compare([...groups,...other]));
  rejected(compare(groups,[base.bundleDigest,left.bundleDigest,left.bundleDigest]));
  const altered=read(l[1]);altered.projects=altered.projects.filter(p=>p.id!==revised);
  const falseNotice=join(dir,'PRIVATE-CANARY-omitted-notice.json');
  writeFileSync(falseNotice,encode(altered));
  rejected(compare([...d(base),...d(left),...d(right),...r,'--notice',falseNotice,hash(readFileSync(falseNotice))]));
  assert.equal(existsSync(badReport),false);
  const failed=join(receiver,'unwritten.html');
  const choose=(pin,file=path,digest=reportDigest,saved=base.reader,out=failed)=>
    cli('choose-fork',...pins,pin,file,digest,saved,out,...groups);
  rejected(choose(base.bundleDigest));
  rejected(choose('0'.repeat(64)));
  rejected(choose(left.bundleDigest,path,'0'.repeat(64)));
  rejected(choose(left.bundleDigest,path,reportDigest,right.reader));
  const lie=structuredClone(report);lie.projects.find(p=>p.id===revised).fields=[];
  writeFileSync(badReport,encode(lie));
  rejected(choose(right.bundleDigest,badReport,hash(readFileSync(badReport))));
  assert.equal(existsSync(failed),false);
  for(const [target,edge,label] of [[left,l,'left'],[right,r,'right']]) {
    const destination=join(receiver,label+'-chosen.html'),legacy=join(dir,label+'-legacy.html');
    const choice=ok(command(installed,['choose-fork',...pins,target.bundleDigest,path,reportDigest,base.reader,destination,...groups],dir));
    assert.equal(choice.readerDigest,target.readerDigest);
    ok(cli('apply-correction',edge[1],edge[2],...base.ref,base.reader,...target.ref,legacy));
    assert.deepEqual(readFileSync(destination),readFileSync(legacy));
    assert.deepEqual(readFileSync(destination),readFileSync(target.reader));
    rejected(choose(target.bundleDigest,path,reportDigest,base.reader,destination));
    assert.deepEqual(readFileSync(destination),readFileSync(target.reader));
  }
  // The linear catch-up command keeps rejecting both siblings together.
  rejected(cli('trace-corrections',base.bundleDigest,right.bundleDigest,join(receiver,'linear.json'),...groups));
  assert.equal(hash(readFileSync(base.reader)),base.readerDigest);
});

test('resolve a verified fork, require new claim decisions, and restore the independently published third reader',async t=>{
  const {dir,receiver,cli}=workspace(t);
  const at=name=>join(receiver,name);
  function save(name,document) {
    const file=at(name);
    writeFileSync(file,encode(document));
    return [file,hash(readFileSync(file))];
  }
  const parent=await publish(dir,'base',{editRecords:forkRecords('base')});
  const amber=await publish(dir,'amber',{editRecords:forkRecords('left')});
  const blue=await publish(dir,'blue',{editRecords:records=>{
    const result=forkRecords('right')(records);
    result.find(p=>p.id===revised).claims[1].text='Synthetic blue scope only.';
    // Even with identical bytes a different commit is a different source.
    const addedRecord=result.find(p=>p.id===added);
    const revision='f'.repeat(40);
    const source={revision,url:'https://github.com/EauDoon/'+added+'/blob/'+revision+'/README.md'};
    addedRecord.source=source;
    for(const claim of addedRecord.claims) claim.source=source;
    return result;
  }});
  const pins=[parent.bundleDigest,amber.bundleDigest,blue.bundleDigest];
  const groups=[];
  for (const [label,delivery] of [['amber',amber],['blue',blue]]) {
    const file=at(label+'-notice.json');
    const notice=ok(cli('correction',...parent.ref,...delivery.ref,file));
    groups.push('--notice',file,notice.noticeDigest);
  }
  for (const delivery of [blue,parent,amber]) groups.push('--delivery',...delivery.ref);
  const forkFile=at('fork.json');
  const forkPin=ok(cli('compare-fork',...pins,forkFile,...groups)).reportDigest;
  const pendingFile=at('worksheet.json');
  const worksheet=ok(cli('plan-fork',...pins,forkFile,forkPin,pendingFile,...groups));
  assert.equal(worksheet.planDigest,hash(readFileSync(pendingFile)));
  const pending=read(pendingFile);
  assert.ok(pending.projects.length>=6 && pending.projects.every(p=>p.record==='pending'));
  const plan=structuredClone(pending);
  for(const row of plan.projects) {
    row.record=row.id===added || row.id===revised ? 'right' : 'left';
    if(row.id===revised) row.overrides={summary:'left'};
    if(row.id==='decision-labs') row.overrides={category:'right'};
  }
  const planRef=save('decisions.json',plan);
  const draftPath=at('draft.json'), asOf='2026-11-30';
  function draft(file,pin,report=forkFile,reportPin=forkPin,output=draftPath,date=asOf) {
    return cli('draft-fork',...pins,report,reportPin,file,pin,date,output,...groups);
  }
  rejected(draft(pendingFile,worksheet.planDigest));
  rejected(draft(planRef[0],'0'.repeat(64)));
  rejected(draft(...save('missing.json',{...plan,projects:plan.projects.slice(1)})));
  const wrongSource=structuredClone(plan);
  wrongSource.projects.find(p=>p.id===added).overrides={boundary:'left'};
  rejected(draft(...save('wrong-source.json',wrongSource)));
  const forgedFork=read(forkFile);
  forgedFork.projects.find(p=>p.id===revised).fields=[];
  const forgedRef=save('false-fork.json',forgedFork);
  rejected(cli('plan-fork',...pins,...forgedRef,at('false-plan.json'),...groups));
  rejected(draft(...planRef,...forgedRef));
  assert.equal(existsSync(draftPath),false);
  assert.equal(existsSync(at('false-plan.json')),false);

  const draftPin=ok(draft(...planRef)).draftDigest;
  assert.equal(draftPin,hash(readFileSync(draftPath)));
  const installed=join(root,'scripts/recipient.mjs');
  const installedPlan=ok(command(installed,['plan-fork',...pins,forkFile,forkPin,at('installed-plan.json'),...groups],dir));
  const installedDraft=ok(command(installed,['draft-fork',...pins,forkFile,forkPin,...planRef,asOf,at('installed-draft.json'),...groups],dir));
  assert.equal(installedPlan.planDigest,worksheet.planDigest);
  assert.equal(installedDraft.draftDigest,draftPin);
  rejected(draft(...planRef));
  const resolved=read(draftPath);
  assert.equal(resolved.forkDigest,forkPin);
  assert.equal(resolved.planDigest,planRef[1]);
  const rows=new Map(resolved.ledger.records.map(p=>[p.id,p]));
  assert.deepEqual([...rows.keys()].sort(),[added,'decision-labs',stable,revised].sort());
  assert.deepEqual(rows.get(revised).claims.map(c=>c.text),['Synthetic amber revision.','Synthetic blue scope only.']);
  assert.deepEqual([rows.get('decision-labs').reviewedOn,rows.get('decision-labs').category],['2026-11-29','discovery']);
  assert.equal(rows.get(added).source.revision,'f'.repeat(40));
  assert.doesNotMatch(readFileSync(draftPath,'utf8'),/PRIVATE-CANARY/);

  const resolver=join(root,'scripts/resolution.mjs');
  // A re-pinned draft can be structurally valid yet use a project spelling
  // outside the strict publisher's dated inventory. Refuse before review.
  const mismatched=structuredClone(resolved);
  const renamed=mismatched.ledger.records.find(record=>record.id===revised);
  renamed.id=revised.toUpperCase();
  renamed.source.url=renamed.source.url.replace('/'+revised+'/', '/'+renamed.id+'/');
  for(const claim of renamed.claims) claim.source=renamed.source;
  const invalidRef=save('unpublishable-draft.json',mismatched);
  rejected(command(resolver,['start',...invalidRef,at('bad-review.json')],dir));
  assert.equal(existsSync(at('bad-review.json')),false);
  const run=(mode,...args)=>command(resolver,[mode,draftPath,draftPin,...args],dir);
  const reviewFile=at('review-0.json');
  const start=ok(run('start',reviewFile));
  const initialReview=read(reviewFile);
  assert.equal(start.digest,hash(readFileSync(reviewFile)));
  assert.deepEqual(initialReview.proposal.reviews.map(p=>p.id).sort(),[...rows.keys()].sort());
  for(const review of initialReview.proposal.reviews) {
    assert.deepEqual(review.claims.map(c=>[c.kind,c.decision]),[['summary','pending'],['boundary','pending']]);
  }
  const editionFile=at('resolved-edition.json'), proposalFile=at('resolved-proposal.json');
  let reviewRef=[reviewFile,start.digest], ordinal=0;
  function decide(id,kind,decision) {
    const next=at('review-'+(++ordinal)+'.json');
    const written=ok(run('decide',...reviewRef,id,kind,decision,next));
    assert.equal(written.digest,hash(readFileSync(next)));
    reviewRef=[next,written.digest];
  }
  // Two desks independently start from the same original draft. One reviews wording,
  // the other boundaries and one overlapping claim that needs a hold.
  for(const id of rows.keys()) decide(id,'summary','approve');
  const left=[...reviewRef];
  reviewRef=[reviewFile,start.digest];
  for(const id of rows.keys()) decide(id,'boundary','approve');
  decide(revised,'summary','hold');
  const right=[...reviewRef], merged=at('combined-review.json');
  function combine(a,b,out) { return run('combine',...a,...b,out); }
  rejected(combine(left,[right[0],left[1]],merged));
  assert.equal(existsSync(merged),false);
  const joined=ok(combine(left,right,merged));
  assert.deepEqual(joined.counts,{pending:0,approve:rows.size*2-1,hold:1});
  assert.deepEqual(joined.disagreements,[{project:revised,kind:'summary'}]);
  const reversed=ok(combine(right,left,at('reverse-review.json')));
  assert.equal(reversed.digest,joined.digest);
  const partial=ok(combine(left,left,at('partial-review.json')));
  assert.deepEqual(partial.counts,{pending:rows.size,approve:rows.size,hold:0});
  assert.equal(partial.digest,left[1]);
  assert.equal(hash(readFileSync(left[0])),left[1]);
  assert.equal(hash(readFileSync(right[0])),right[1]);
  rejected(combine(left,right,merged));
  reviewRef=[merged,joined.digest];
  rejected(run('export',...reviewRef,'edition',editionFile));
  rejected(run('export',...reviewRef,'proposal',proposalFile));
  assert.equal(existsSync(editionFile),false);
  assert.equal(existsSync(proposalFile),false);
  const otherDraft=at('later-draft.json');
  const later=ok(draft(...planRef,forkFile,forkPin,otherDraft,'2026-12-01'));
  const otherReview=at('later-review.json');
  const otherPin=ok(command(resolver,['start',otherDraft,later.draftDigest,otherReview],dir)).digest;
  const mixed=at('stale-combination.json');
  rejected(combine(left,[otherReview,otherPin],mixed));
  assert.equal(existsSync(mixed),false);
  rejected(command(resolver,['decide',otherDraft,later.draftDigest,...reviewRef,revised,'summary','approve',at('stale.json')],dir));
  rejected(run('decide',reviewRef[0],start.digest,revised,'summary','approve',at('stale.json')));
  assert.equal(existsSync(at('stale.json')),false);
  decide(revised,'summary','approve');
  const allApproved=read(reviewRef[0]);
  for(const corrupt of [
    proposal=>{proposal.reviews.pop();},
    proposal=>{proposal.reviews[0].claims.shift();},
    proposal=>{proposal.reviews[0].claims[0].evidenceDigest='a'.repeat(64);},
  ]) {
    const incomplete=structuredClone(allApproved);
    corrupt(incomplete.proposal);
    const misleading=save('misleading-review.json',incomplete);
    rejected(run('export',...misleading,'edition',editionFile));
    assert.equal(existsSync(editionFile),false);
  }
  const editionPin=ok(run('export',...reviewRef,'edition',editionFile)).digest;
  const proposalPin=ok(run('export',...reviewRef,'proposal',proposalFile)).digest;
  const edition=read(editionFile), proposal=read(proposalFile);
  assert.equal(editionPin,hash(readFileSync(editionFile)));
  assert.equal(proposalPin,hash(readFileSync(proposalFile)));
  assert.deepEqual(edition.records,resolved.ledger.records);
  assert.ok(proposal.reviews.every(r=>r.claims.every(c=>c.decision==='approve')));
  for(const sibling of [amber,blue]) assert.notEqual(editionPin,hash(readFileSync(sibling.archive)));

  const fixed=[editionFile,editionPin,proposalFile,proposalPin];
  const evidence=[], inherited=[];
  for(const record of edition.records) {
    const branch=plan.projects.find(p=>p.id===record.id).record==='right' ? 'blue' : 'amber';
    const sourceFile=join(dir,branch,record.id+'.source.md'),bytes=readFileSync(sourceFile);
    const original=join(dir,branch,record.id+'.packet.json');
    inherited.push(original,hash(readFileSync(original)),sourceFile);
    const packet=await makePassages(edition,editionPin,record.id,bytes,await blobId(bytes,hash),hash(bytes),
      [{kind:'summary',parts:[{assessment:'supported',citations:[{relation:'supports',start:2,end:2}]}]},
        {kind:'boundary',parts:[{assessment:'uncited',citations:[]}]}],hash);
    const packetRef=save(record.id+'-fresh-packet.json',packet);
    evidence.push(...packetRef,sourceFile);
  }
  const publisher=join(root,'scripts/publication.mjs');
  const bundle=at('third-handoff.json');
  assert.equal(command(publisher,['handoff',...fixed,bundle,...inherited],dir).status,1);
  assert.equal(existsSync(bundle),false);
  const handoff=ok(command(publisher,['handoff',...fixed,bundle,...evidence],dir));
  assert.ok(!pins.includes(handoff.bundleDigest));
  const reader=at('third-reader.html');
  ok(cli('restore',bundle,handoff.bundleDigest,reader));
  assert.equal(ok(cli('verify',bundle,handoff.bundleDigest,reader)).readerVerified,true);
  assert.equal(hash(readFileSync(reader)),handoff.readerDigest);
  assert.ok(![amber.readerDigest,blue.readerDigest].includes(handoff.readerDigest));
  assert.match(readFileSync(reader,'utf8'),/Synthetic amber revision/);
  assert.match(readFileSync(reader,'utf8'),/Synthetic blue scope only/);
  assert.doesNotMatch(readFileSync(reader,'utf8'),/PRIVATE-CANARY/);
  assert.equal(hash(readFileSync(parent.reader)),parent.readerDigest);
  const output=at('accepted-resolution.html');
  function accept(plan,delivery,proposalDigest=proposalPin,date=asOf) {
    return cli('accept-resolution',...pins,forkFile,forkPin,...plan,date,...delivery,proposalDigest,output,...groups);
  }
  const third=[bundle,handoff.bundleDigest,editionFile];
  rejected(accept(planRef,amber.ref));
  rejected(accept(planRef,third,'0'.repeat(64)));
  rejected(accept(planRef,third,proposalPin,'2026-12-01'));
  const differentChoices=structuredClone(plan);
  differentChoices.projects.find(p=>p.id==='decision-labs').overrides={};
  rejected(accept(save('different-choices.json',differentChoices),third));
  assert.equal(existsSync(output),false);
  // A strict local publisher can capture a new file without checking out the historical Git tree.
  // Its valid handoff must still match the README retained with the selected sibling.
  const alteredSource=at('alternate-source.md');
  const alteredBytes=Buffer.concat([readFileSync(evidence[2]),Buffer.from('\nSynthetic appendix.\n')]);
  writeFileSync(alteredSource,alteredBytes);
  const changedPacket=await makePassages(edition,editionPin,edition.records[0].id,alteredBytes,
    await blobId(alteredBytes,hash),hash(alteredBytes),
    [{kind:'summary',parts:[{assessment:'supported',citations:[{relation:'supports',start:2,end:2}]}]},
      {kind:'boundary',parts:[{assessment:'uncited',citations:[]}]}],hash);
  const changedRef=save('alternate-packet.json',changedPacket);
  const alteredBundle=at('alternate-handoff.json');
  const alternate=ok(command(publisher,['handoff',...fixed,alteredBundle,...changedRef,alteredSource,...evidence.slice(3)],dir));
  ok(cli('restore',alteredBundle,alternate.bundleDigest,at('ordinary-restore.html')));
  rejected(accept(planRef,[alteredBundle,alternate.bundleDigest,editionFile]));
  assert.equal(existsSync(output),false);
  const accepted=ok(accept(planRef,third));
  assert.equal(accepted.readerDigest,handoff.readerDigest);
  assert.deepEqual(readFileSync(output),readFileSync(reader));
  rejected(accept(planRef,third));
  assert.deepEqual(readFileSync(output),readFileSync(reader));
  const incumbent=at('incumbent.html');
  ok(cli('restore',parent.bundle,parent.bundleDigest,incumbent));
  assert.deepEqual(readFileSync(incumbent),readFileSync(parent.reader));
});
