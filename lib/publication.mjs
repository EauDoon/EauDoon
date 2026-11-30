import { isDeepStrictEqual } from 'node:util';
import { parseJsonBytes } from './json-input.mjs';
import { verifyEdition, buildEdition, evidenceLedger } from './editions.mjs';
import { checkPassages } from './passage-core.mjs';
import { hashBytes } from './renewal.mjs';

// The caller supplies explicit bytes and retained digests. Only approved
// catalog text, public pins and range metadata cross into the rendered model.
export async function assessPublication({editionBytes,editionDigest,proposalBytes,proposalDigest,catalog,inventoryBytes}, evidence) {
  const edition=parseJsonBytes(editionBytes);
  verifyEdition(edition,editionBytes,editionDigest);
  if (hashBytes(proposalBytes)!==proposalDigest) throw new Error('Approval proposal differs from retained digest');
  const approved=buildEdition(edition,parseJsonBytes(proposalBytes));
  if (!isDeepStrictEqual(approved,edition)) throw new Error('Approved proposal does not reproduce every record in this edition');

  const inventory=parseJsonBytes(inventoryBytes);
  const ledger=evidenceLedger(catalog,inventory,edition.asOf);
  const eligible=new Set(ledger.records.map(r=>r.id));
  if (edition.inventoryDate!==ledger.inventoryDate || edition.records.some(r=>!eligible.has(r.id))) {
    throw new Error('Edition is outside the dated public publication inventory');
  }
  const byId=new Map(edition.records.map(record=>[record.id,record]));
  const seen=new Map();
  const blockers=[];
  for (const {packetBytes,packetDigest,sourceBytes} of evidence) {
    if (hashBytes(packetBytes)!==packetDigest) throw new Error('Packet differs from retained digest');
    const packet=parseJsonBytes(packetBytes);
    const record=byId.get(packet?.project);
    if (!record || seen.has(record.id)) throw new Error('Supply exactly one packet for each edition project');
    const checked=await checkPassages(edition,editionBytes,packet,packetBytes,packetDigest,sourceBytes,hashBytes);
    const claims=checked.claims.map(c=>({
      kind:c.kind,basis:c.basis,parts:c.parts.map((part,index)=>{
        if (c.kind==='summary' && part.assessment!=='supported') {
          blockers.push({project:record.id,kind:c.kind,index,assessment:part.assessment,reason:'summary-requires-support'});
        }
        return {text:part.text,assessment:part.assessment,citations:part.citations.map(({relation,start,end,sha256})=>({relation,start,end,sha256}))};
      }),
    }));
    seen.set(record.id,{id:record.id,revision:checked.revision,reviewedOn:record.reviewedOn,
      packetDigest,sourceDigest:packet.source.sha256,sourceBytes:packet.source.bytes,gitBlob:packet.source.gitBlob,sourceUrl:record.source.url,claims});
  }
  for (const r of edition.records) if (!seen.has(r.id)) blockers.push({project:r.id,reason:'missing-packet'});
  if (blockers.length) return {ready:false,blockers};
  return {ready:true,publication:{editionDigest,proposalDigest,inventoryDigest:hashBytes(inventoryBytes),editionDate:edition.asOf,
    inventoryDate:edition.inventoryDate,projects:edition.records.map(r=>seen.get(r.id))}};
}
