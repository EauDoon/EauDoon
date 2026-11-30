import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog, readJson } from '../lib/catalog.mjs';
import { renderReader } from '../lib/edition-reader.mjs';
import { evidenceLedger, reviewQueue, propose, refresh, decide, evaluate, buildEdition, bytesDigest, verifyEdition, editionDiff } from '../lib/editions.mjs';

const date = '2026-11-30';
const fixture = () => ({catalog:loadCatalog(), inventory:readJson(new URL('../public-inventory.json',import.meta.url))});
const approved = (l,p) => p.reviews.reduce((result,r) => ['summary','boundary'].reduce((v,k) => decide(l,v,r.id,k,'approve'), result),p);

test('every new public derivative drops private and unlisted fields, ids and reasons', () => {
  const {catalog,inventory} = fixture();
  const privateId = 'unpublished-canary';
  const sample = structuredClone(catalog.projects.find(p => !p.fork));
  sample.id = privateId;
  sample.repository = 'https://github.com/EauDoon/' + privateId;
  sample.source.url = sample.repository + '/blob/' + sample.source.revision + '/README.md';
  sample.summary = 'personal-canary-text';
  sample.boundary = 'personal-canary-limits';
  catalog.projects.push(sample);
  catalog.assessment = 'personal-canary-text';
  (inventory.privateEntries ??= []).push({id:privateId, reason:'personal-canary-reason'});
  inventory.exclusions[0].reason = 'personal-canary-exclusion';
  const ledger = evidenceLedger(catalog,inventory,date);
  assert.equal(ledger.records.length,15);
  const proposal = approved(ledger,propose(ledger));
  const edition = buildEdition(ledger,proposal);
  for (const artifact of [ledger,reviewQueue(ledger),proposal,evaluate(ledger,proposal),edition,renderReader(edition),editionDiff(edition,edition)]) {
    assert.doesNotMatch(JSON.stringify(artifact), /canary/);
  }
  assert.throws(() => propose(ledger,[privateId]),e => !e.message.includes(privateId));
  assert.throws(() => propose(ledger,['blitz','blitz']),/distinct/);
  const withdrawn = structuredClone(ledger);
  withdrawn.records.pop();
  assert.throws(() => evaluate(withdrawn,proposal),/no longer eligible/);
  assert.equal(refresh(withdrawn,proposal).reviews.length,ledger.records.length-1);
  assert.throws(() => refresh({...ledger, records:[]},proposal), /No selected/);
});

test('changed claim must be reviewed again and an unchanged approval survives refresh', () => {
  const {catalog,inventory} = fixture();
  const ledger = evidenceLedger(catalog,inventory,date);
  const initial = propose(ledger,['cold-read']);
  const ready = approved(ledger,initial);
  const held = decide(ledger,ready,'cold-read','boundary','hold');
  assert.deepEqual(evaluate(ledger,held).results.map(r => r.reasons),[[],['hold']]);
  assert.throws(() => buildEdition(ledger,held),/blocked/);
  catalog.projects.find(p => p.id === 'cold-read').summary += ' Revised.';
  const updated = evidenceLedger(catalog,inventory,date);
  assert.deepEqual(evaluate(updated,ready).results.map(r => r.reasons),[['evidence-changed'],[]]);
  assert.throws(() => decide(updated,ready,'cold-read','summary','approve'),/changed/);
  const revised = refresh(updated,ready);
  assert.deepEqual(revised.reviews[0].claims.map(c => c.decision),['pending','approve']);
  const after = buildEdition(updated,approved(updated,revised));
  const before = buildEdition(ledger,ready);
  assert.deepEqual(editionDiff(before,after).changed[0].fields,['summary']);
  assert.deepEqual(editionDiff({...before,records:[]},after).added,['cold-read']);
  assert.deepEqual(editionDiff(after,{...before,records:[]}).withdrawn,['cold-read']);
  const repin = structuredClone(updated);
  repin.records.find(r=>r.id==='cold-read').reviewedOn = date;
  assert.ok(refresh(repin,ready).reviews[0].claims.every(c=>c.decision==='pending'));
  assert.throws(() => evaluate({...ledger, inventoryDate:date},ready), /inventory or date/);
  assert.throws(() => decide(ledger,ready,'cold-read','summary','execute'), /approve or hold/);
  assert.throws(() => evaluate(ledger,{...ready,actor:'private'}),/Invalid proposal/);
  assert.throws(() => evaluate(ledger,{...ready,reviews:[ready.reviews[0],ready.reviews[0]]}),/Duplicate/);
  assert.throws(() => evaluate(ledger,{...ready,reviews:[{id:'cold-read',claims:[]}]}),/Invalid proposal/);
});

test('missing, future and expired evidence blocks publication; near-due entries stay visible', () => {
  const {catalog, inventory} = fixture();
  const ids = ['cold-read','blitz','operator-labs','decision-labs'];
  const dates = [null,'2026-12-01','2026-01-01','2026-09-23'];
  for (const [i,id] of ids.entries()) {
    const p = catalog.projects.find(p=>p.id===id);
    if (dates[i]) p.lastAudited=dates[i];
    else delete p.lastAudited;
  }
  const l=evidenceLedger(catalog,inventory,date);
  assert.deepEqual(reviewQueue(l).slice(0,4).map(r=>r.status),['missing-audit','future-audit','expired-audit','due-soon']);
  const result=evaluate(l,approved(l,propose(l,ids)));
  assert.equal(result.ready,false);
  assert.deepEqual(result.results.filter(r=>r.id==='decision-labs')[0].reasons,[]);
  assert.throws(()=>evidenceLedger(catalog,inventory,'2027-02-15'),/Refresh/);
  assert.throws(()=>evidenceLedger(catalog,inventory,'bad'),/Invalid/);
});

test('portable verification requires the independent byte digest and validates every link', () => {
  const {catalog, inventory}=fixture();
  const l=evidenceLedger(catalog,inventory,date);
  const edition=buildEdition(l,approved(l,propose(l,['cold-read'])));
  const verify = x => {
    const bytes=Buffer.from(JSON.stringify(x));
    return verifyEdition(x,bytes,bytesDigest(bytes));
  };
  assert.equal(verify(edition).projects,1);
  assert.throws(()=>verifyEdition(edition,Buffer.alloc(0),'0'.repeat(64)),/digest/);
  assert.throws(()=>verify({...edition,notes:'extra'}),/Invalid edition/);
  const r=edition.records[0];
  for (const change of [{claims:[r.claims[1],r.claims[0]]},{reviewedOn:null},{claims:[]},{extra:'private'}]) {
    assert.throws(()=>verify({...edition,records:[{...r,...change}]}),/Invalid edition evidence/);
  }
  const mislabeled=structuredClone(edition);
  mislabeled.records[0].claims[1].basis='catalog-summary';
  assert.throws(()=>verify(mislabeled),/Invalid edition evidence/);
  const bad=structuredClone(edition);
  bad.records[0].source.url='file:///etc/passwd';
  for (const c of bad.records[0].claims) c.source.url=bad.records[0].source.url;
  assert.throws(()=>verify(bad),/Invalid edition records/);
});
