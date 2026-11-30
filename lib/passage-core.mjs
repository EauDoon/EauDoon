import { parseJsonBytes } from './json-input.mjs';

const cap = 1024 * 1024;
const check = (ok, message) => { if (!ok) throw new Error(message); };
const isHash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const keys = (o, fields) => o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).length === fields.length && fields.every(k => Object.hasOwn(o,k));
const encode = text => new TextEncoder().encode(text);

export function splitClaim(text) {
  return text.split(/(?<=[.!?;])\s+/u);
}

function recordFor(edition, id) {
  check(edition?.schemaVersion === 1 && edition.kind === 'public-evidence-edition'
    && Array.isArray(edition.records) && edition.records.length <= 1000, 'Unsupported edition');
  check(typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(id), 'Invalid project');
  const records = edition.records.filter(r => r?.id === id);
  check(records.length === 1,'Project absent or ambiguous in edition');
  const r = records[0];
  check(typeof r.source?.revision === 'string' && /^[a-f0-9]{40}$/.test(r.source.revision)
    && r.source.url === 'https://github.com/EauDoon/' + id + '/blob/' + r.source.revision + '/README.md','Invalid edition source');
  check(Array.isArray(r.claims) && r.claims.length === 2 && r.claims.every((c,i) => c
    && c.kind === ['summary','boundary'][i] && c.basis === ['catalog-summary','maintainer-assessment'][i]
    && typeof c.text === 'string' && c.text.trim().length > 0 && c.text.length <= 1000
    && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>|]/u.test(c.text) && c.source?.revision === r.source.revision && c.source.url === r.source.url),
  'Invalid edition claims');
  return r;
}

export function outline(edition,id) {
  return recordFor(edition,id).claims.map(c => ({kind:c.kind,parts:splitClaim(c.text)}));
}

export function sourceLines(source) {
  check(source.byteLength > 0 && source.byteLength <= cap, 'Source must be between 1 byte and 1 MiB');
  const text = new TextDecoder('utf-8',{fatal:true}).decode(source);
  check(!/[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text) && !/\r(?!\n)/u.test(text),
    'Source must be UTF-8 text with LF or CRLF lines');
  const lines = text.split(/\r?\n/u);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

async function inspectClaims(record, reviews, lines, sha256, creating) {
  check(Array.isArray(reviews) && reviews.length === record.claims.length, 'Include every claim in order');
  let total = 0;
  const claims = [];
  for (const [i,claim] of record.claims.entries()) {
    const review = reviews[i];
    const fragments = splitClaim(claim.text);
    check(keys(review,['kind','parts']) && review.kind === claim.kind && Array.isArray(review.parts)
      && review.parts.length === fragments.length, 'Include every claim part in order');
    const parts = [];
    for (const [j,part] of review.parts.entries()) {
      check(keys(part,['assessment','citations']) && ['supported','partial','uncited'].includes(part.assessment)
        && Array.isArray(part.citations) && part.citations.length <= 8, 'Invalid claim assessment');
      const citations = [];
      const seen = new Set();
      for (const c of part.citations) {
        check(keys(c,creating ? ['relation','start','end'] : ['relation','start','end','sha256'])
          && ['supports','context','limits'].includes(c.relation)
          && Number.isInteger(c.start) && Number.isInteger(c.end) && c.start >= 1 && c.end >= c.start
          && c.end <= lines.length && c.end - c.start < 48, 'Invalid passage range or relation');
        const key = c.start + ':' + c.end;
        check(!seen.has(key), 'Duplicate passage range for one claim part');
        seen.add(key);
        const selected = lines.slice(c.start-1,c.end);
        const bytes = encode(selected.join('\n'));
        total += bytes.length;
        check(bytes.length > 0 && bytes.length <= 16384 && total <= 65536, 'Passage text exceeds review limits or is empty');
        const digest = await sha256(bytes);
        if (!creating) check(c.sha256 === digest, 'Passage digest mismatch');
        citations.push({...c,sha256:digest,lines:selected});
      }
      check(part.assessment === 'uncited' ? !citations.length : citations.length > 0, 'Assessment does not match available citations');
      if (part.assessment === 'supported') check(citations.some(c => c.relation === 'supports'), 'Support requires a supporting citation');
      parts.push({text:fragments[j],assessment:part.assessment,citations});
    }
    claims.push({kind:claim.kind,text:claim.text,basis:claim.basis,parts,citations:parts.flatMap(p=>p.citations)});
  }
  return claims;
}

export async function blobId(bytes, digest) {
  const header = encode('blob ' + bytes.length + '\0');
  const framed = new Uint8Array(header.length + bytes.length);
  framed.set(header);
  framed.set(bytes,header.length);
  return digest(framed,'SHA-1');
}

export async function makePassages(edition,editionDigest,id,sourceBytes,gitBlob,expectedSourceDigest,plan,sha256) {
  check(isHash(editionDigest) && isHash(expectedSourceDigest) && typeof gitBlob === 'string' && /^[a-f0-9]{40}$/.test(gitBlob), 'Supply valid source anchors');
  check(sourceBytes.byteLength <= cap && await sha256(sourceBytes) === expectedSourceDigest && await blobId(sourceBytes,sha256) === gitBlob,'Source bytes differ from retained digest');
  const record = recordFor(edition,id);
  const claims = await inspectClaims(record,plan,sourceLines(sourceBytes),sha256,true);
  return {schemaVersion:1,kind:'edition-passage-review',project:id,editionDigest,revision:record.source.revision,
    source:{gitBlob,sha256:expectedSourceDigest,bytes:sourceBytes.byteLength},
    claims:claims.map(c=>({kind:c.kind,parts:c.parts.map(p=>({assessment:p.assessment,
      citations:p.citations.map(({relation,start,end,sha256})=>({relation,start,end,sha256}))}))}))};
}

export async function checkPassages(edition,editionBytes,packet,packetBytes,expectedPacketDigest,sourceBytes,sha256) {
  check(isHash(expectedPacketDigest) && packetBytes.byteLength <= cap && editionBytes.byteLength <= cap
    && await sha256(packetBytes) === expectedPacketDigest, 'Packet bytes differ from retained digest');
  check(JSON.stringify(parseJsonBytes(packetBytes)) === JSON.stringify(packet)
    && JSON.stringify(parseJsonBytes(editionBytes)) === JSON.stringify(edition), 'Parsed input differs from retained bytes');
  check(keys(packet,['schemaVersion','kind','project','editionDigest','revision','source','claims'])
    && packet.schemaVersion === 1 && packet.kind === 'edition-passage-review' && isHash(packet.editionDigest)
    && await sha256(editionBytes) === packet.editionDigest,'Edition binding or packet format is invalid');
  const record = recordFor(edition,packet.project);
  check(packet.revision === record.source.revision && keys(packet.source,['gitBlob','sha256','bytes'])
    && typeof packet.source.gitBlob === 'string' && /^[a-f0-9]{40}$/.test(packet.source.gitBlob)
    && sourceBytes.byteLength <= cap && sourceBytes.byteLength === packet.source.bytes
    && await sha256(sourceBytes) === packet.source.sha256 && await blobId(sourceBytes,sha256) === packet.source.gitBlob,'Original source bytes or pinned revision differ');
  const claims = await inspectClaims(record,packet.claims,sourceLines(sourceBytes),sha256,false);
  return {project:record.id,revision:record.source.revision,claims};
}
