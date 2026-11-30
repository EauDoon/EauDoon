import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { parseJsonBytes } from './json-input.mjs';
import { verifyEdition } from './editions.mjs';
import { outline, checkPassages, makePassages, sourceLines, blobId } from './passage-core.mjs';

export const serialize = value => JSON.stringify(value,null,2) + '\n';
export const hashBytes = (bytes,algorithm='SHA-256') => createHash(algorithm).update(bytes).digest('hex');
export const digestOf = value => hashBytes(serialize(value));
const requireValue = (ok,msg) => { if (!ok) throw new Error(msg); };
const fields = (x,names) => x && typeof x === 'object' && !Array.isArray(x)
  && Object.keys(x).length === names.length && names.every(k=>Object.hasOwn(x,k));
const positionKey = (kind,index) => kind + ':' + index;

function lineIndex(lines) {
  requireValue(lines.length <= 65536,'Renewal source exceeds the 65,536-line limit');
  const positions = new Map();
  for (const [i,line] of lines.entries()) {
    if (!positions.has(line)) positions.set(line,[]);
    positions.get(line).push(i);
  }
  return positions;
}

function locator(before,after) {
  const oldPositions = lineIndex(before);
  const positions = lineIndex(after);
  let comparisons = 0;
  const cache = new Map();
  // A missing exact passage has a bounded edit candidate only if its nearest
  // preceding and following lines are unique on both sides. BOF/EOF count as anchors.
  function anchoredGap(start,end) {
    function anchor(i) {
      if (i < 0) return -1;
      if (i === before.length) return after.length;
      const line = before[i];
      const occurrences = positions.get(line);
      if (line.trim() && oldPositions.get(line).length === 1 && occurrences?.length === 1) return occurrences[0];
      return null;
    }
    const a = anchor(start-2);
    const b = anchor(end);
    if (a === null || b === null || b <= a || b-a > 49) return {state:'not-found'};
    return b === a+1 ? {state:'missing-between-anchors'} : {state:'edited-between-anchors',hint:{start:a+2,end:b}};
  }
  return citation => {
    const {start,end,sha256,relation} = citation;
    const key = start+':'+end;
    if (!cache.has(key)) {
      const needle = before.slice(start-1,end);
      let matchCount = 0;
      const candidates = [];
      for (const offset of positions.get(needle[0]) ?? []) {
        comparisons += needle.length;
        requireValue(comparisons <= 5000000,'Relocation comparison limit reached; split the source review');
        if (needle.every((s,i)=>after[offset+i] === s)) {
          matchCount++;
          if (candidates.length < 8) candidates.push({start:offset+1,end:offset+needle.length});
        }
      }
      const outcome = matchCount === 0 ? anchoredGap(start,end) : {state:
        matchCount > 1 ? 'ambiguous' : candidates[0].start === start ? 'unchanged' : 'relocated'};
      cache.set(key,{...outcome,matchCount,candidates});
    }
    return {old:{relation,start,end,sha256},...cache.get(key)};
  };
}

async function inspectInputs(input) {
  const {before,after,oldPacket,oldSource,newSource,pins} = input;
  requireValue(fields(pins,['beforeEdition','afterEdition','oldPacket','newSource','newBlob']), 'Invalid independent renewal pins');
  for (const bytes of [before,after,oldPacket,oldSource,newSource]) requireValue(bytes instanceof Uint8Array && bytes.byteLength <= 1048576, 'Renewal inputs must be bounded byte arrays');
  const oldEdition = parseJsonBytes(before);
  const newEdition = parseJsonBytes(after);
  verifyEdition(oldEdition,before,pins.beforeEdition);
  verifyEdition(newEdition,after,pins.afterEdition);
  const packet = parseJsonBytes(oldPacket);
  const prior = await checkPassages(oldEdition,before,packet,oldPacket,pins.oldPacket,oldSource,hashBytes);
  requireValue(hashBytes(newSource) === pins.newSource && await blobId(newSource,hashBytes) === pins.newBlob,'Renewal source differs from independent anchors');
  const target = outline(newEdition,prior.project);
  const nextRecord = newEdition.records.find(r=>r.id===prior.project);
  requireValue(nextRecord.source.revision !== prior.revision || packet.source.sha256 === pins.newSource && packet.source.gitBlob === pins.newBlob,
    'One pinned revision cannot identify two different README sources');
  const oldLines=sourceLines(oldSource),newLines=sourceLines(newSource);
  const locate = locator(oldLines,newLines);
  const identical = pins.beforeEdition === pins.afterEdition && packet.source.sha256 === pins.newSource;
  const claims = target.map((nextClaim,claimIndex)=>{
    const previous = prior.claims[claimIndex].parts;
    const reused = new Set();
    const parts = nextClaim.parts.map((text,index)=>{
      const matches = previous.flatMap((p,i)=>p.text === text ? [i] : []);
      const ambiguous = matches.length > 1 || nextClaim.parts.filter(t=>t===text).length > 1;
      // Byte-identical replay binds original ordinals, even for duplicate sentences.
      const priorIndex = identical ? index : matches.length === 1 && !ambiguous ? matches[0] : null;
      const claimStatus = priorIndex === null ? (ambiguous ? 'ambiguous' : 'new-or-edited')
        : priorIndex === index ? 'unchanged' : 'reordered';
      if (priorIndex !== null) reused.add(priorIndex);
      const oldPart = previous[priorIndex] ?? null;
      const references = oldPart?.citations.map(locate) ?? [];
      const exact = oldPart && references.every(r=>r.state === 'unchanged' || r.state === 'relocated');
      const disposition = identical ? 'carry' : exact ? 'confirm' : 'review';
      return {index,claimStatus,priorIndex,claimDigest:hashBytes(text),references,disposition,assessment:oldPart?.assessment ?? null};
    });
    return {kind:nextClaim.kind,removed:previous.flatMap((p,index)=>reused.has(index)?[]:[{index,claimDigest:hashBytes(p.text),assessment:p.assessment,references:p.citations.map(locate)}]),parts};
  });
  const report = {schemaVersion:1,kind:'source-renewal-comparison',project:prior.project,
    from:{editionDigest:pins.beforeEdition,packetDigest:pins.oldPacket,revision:prior.revision,source:packet.source},
    to:{editionDigest:pins.afterEdition,revision:nextRecord.source.revision,source:{gitBlob:pins.newBlob,sha256:pins.newSource,bytes:newSource.length}},claims};
  return {prior,target,report,newEdition,oldLines,newLines,packet};
}

export async function analyzeRenewal(input) {
  return (await inspectInputs(input)).report;
}

// Local-only inspection. Portable reports retain digests and line numbers.
export async function inspectPart(input,kind,index) {
  const {prior,target,report,oldLines,newLines} = await inspectInputs(input);
  const row = report.claims.find(c=>c.kind===kind)?.parts[index];
  requireValue(row && Number.isSafeInteger(index) && index>=0,'Select a target claim kind and part index');
  const previous=prior.claims.find(c=>c.kind===kind).parts;
  const next=target.find(c=>c.kind===kind).parts;
  const excerpt=(lines,r)=>({start:Math.max(1,r.start-2),end:Math.min(lines.length,r.end+2),
    lines:lines.slice(Math.max(0,r.start-3),Math.min(lines.length,r.end+2))});
  return {kind,index,claim:next[index],previousParts:previous.map(p=>p.text),disposition:row.disposition,references:row.references.map(r=>({
    ...r,original:excerpt(oldLines,r.old),candidateContext:r.candidates.map(range=>excerpt(newLines,range)),editHint:r.hint ? excerpt(newLines,r.hint) : null
  }))};
}

export function decisionTemplate(report) {
  requireValue(report?.kind==='source-renewal-comparison' && Array.isArray(report.claims),'Invalid renewal comparison');
  return {reportDigest:digestOf(report),reviews:report.claims.flatMap(c=>c.parts.filter(p=>p.disposition!=='carry')
    .map(p=>({kind:c.kind,index:p.index,claimDigest:p.claimDigest,action:'pending'})))};
}

export async function finishRenewal(input,report,decisions) {
  const checked=await inspectInputs(input);
  requireValue(isDeepStrictEqual(checked.report,report),'Comparison differs from independent pinned inputs');
  requireValue(fields(decisions,['reportDigest','reviews']) && decisions.reportDigest === digestOf(report)
    && Array.isArray(decisions.reviews) && decisions.reviews.length <= 2000,'Invalid or stale renewal decisions');
  const reviews = new Map();
  for (const d of decisions.reviews) {
    const basic=['kind','index','claimDigest','action'];
    requireValue((d?.action==='confirm' && fields(d,basic) || d?.action==='replace' && fields(d,[...basic,'assessment','citations']))
      && Number.isSafeInteger(d.index) && d.index>=0 && ['summary','boundary'].includes(d.kind),'Every pending part needs an explicit confirm or replacement');
    const key=positionKey(d.kind,d.index);
    requireValue(!reviews.has(key),'Duplicate part decision');
    reviews.set(key,d);
  }
  const plan=report.claims.map(c=>({kind:c.kind,parts:c.parts.map(p=>{
    const decision = reviews.get(positionKey(c.kind,p.index));
    if (p.disposition==='carry') {
      requireValue(!decision,'Exact replay does not accept changed decisions');
      const prior=checked.packet.claims.find(v=>v.kind===c.kind).parts[p.priorIndex];
      return {assessment:prior.assessment,citations:prior.citations.map(({relation,start,end})=>({relation,start,end}))};
    }
    requireValue(decision && decision.claimDigest===p.claimDigest,'Missing or stale claim-part decision');
    reviews.delete(positionKey(c.kind,p.index));
    if (decision.action==='replace') return {assessment:decision.assessment,citations:decision.citations};
    requireValue(p.disposition==='confirm','Ambiguous, edited or missing evidence requires a replacement assessment');
    return {assessment:p.assessment,citations:p.references.map(r=>({relation:r.old.relation,...r.candidates[0]}))};
  })}));
  requireValue(!reviews.size,'Decision names a part outside the renewal');
  const packet=await makePassages(checked.newEdition,input.pins.afterEdition,report.project,input.newSource,input.pins.newBlob,input.pins.newSource,plan,hashBytes);
  return {schemaVersion:1,kind:'source-renewal-receipt',from:report.from,to:report.to,analysisDigest:digestOf(report),decisions,packetDigest:digestOf(packet),packet};
}

export async function verifyRenewal(input,receipt) {
  const result=await finishRenewal(input,await analyzeRenewal(input),receipt?.decisions);
  requireValue(isDeepStrictEqual(receipt,result),'Renewal receipt differs from reproduced migration');
  return {verified:true,project:result.packet.project,analysisDigest:result.analysisDigest,packetDigest:result.packetDigest};
}

// Detached extraction has no source text. Verify the envelope and enforce the
// portable packet's exact, text-free field schema before writing a public derivative.
export function extractPacket(receipt) {
  const hex = (s,n) => typeof s==='string' && s.length===n && /^[0-9a-f]+$/.test(s);
  const validSource = s => fields(s,['gitBlob','sha256','bytes']) && hex(s.gitBlob,40) && hex(s.sha256,64)
    && Number.isSafeInteger(s.bytes) && s.bytes>0 && s.bytes<=1048576;
  requireValue(fields(receipt,['schemaVersion','kind','from','to','analysisDigest','decisions','packetDigest','packet'])
    && receipt.schemaVersion===1 && receipt.kind==='source-renewal-receipt' && hex(receipt.analysisDigest,64)
    && receipt.decisions?.reportDigest===receipt.analysisDigest
    && fields(receipt.from,['editionDigest','packetDigest','revision','source']) && hex(receipt.from.editionDigest,64)
    && hex(receipt.from.packetDigest,64) && hex(receipt.from.revision,40) && validSource(receipt.from.source)
    && fields(receipt.to,['editionDigest','revision','source']) && hex(receipt.to.editionDigest,64)
    && hex(receipt.to.revision,40) && validSource(receipt.to.source), 'Invalid renewal receipt envelope');
  const p=receipt.packet;
  requireValue(fields(p,['schemaVersion','kind','project','editionDigest','revision','source','claims'])
    && p.schemaVersion===1 && p.kind==='edition-passage-review' && typeof p.project==='string'
    && /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(p.project) && p.editionDigest===receipt.to.editionDigest
    && p.revision===receipt.to.revision && isDeepStrictEqual(p.source,receipt.to.source)
    && Array.isArray(p.claims) && p.claims.length===2 && digestOf(p)===receipt.packetDigest,'Invalid receipt packet binding');
  for (const [i,c] of p.claims.entries()) {
    requireValue(fields(c,['kind','parts']) && c.kind===['summary','boundary'][i]
      && Array.isArray(c.parts) && c.parts.length>0 && c.parts.length<=1000,'Invalid receipt packet claim');
    for (const part of c.parts) {
      requireValue(fields(part,['assessment','citations']) && ['supported','partial','uncited'].includes(part.assessment)
        && Array.isArray(part.citations) && part.citations.length<=8 && (part.assessment==='uncited')===(part.citations.length===0)
        && part.citations.every(r=>fields(r,['relation','start','end','sha256']) && ['supports','context','limits'].includes(r.relation)
          && hex(r.sha256,64) && Number.isSafeInteger(r.start) && Number.isSafeInteger(r.end) && r.start>0
          && r.end>=r.start && r.end-r.start<48 && r.end<=p.source.bytes)
        && new Set(part.citations.map(r=>r.start+':'+r.end)).size===part.citations.length
        && (part.assessment!=='supported'||part.citations.some(r=>r.relation==='supports')), 'Invalid receipt packet citations');
    }
  }
  return p;
}
