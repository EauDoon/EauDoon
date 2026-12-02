// Copy this file to the recipient machine. It uses only the Node standard library.
// inspect, verify and restore do not invoke Git or interpret the embedded HTML.
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { closeSync, constants, fstatSync, fsyncSync, linkSync, openSync, readSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MiB = 1024 * 1024;
const usage = `Usage: node recipient.mjs COMMAND
  inspect BUNDLE PIN
  restore BUNDLE PIN NEW.html
  verify BUNDLE PIN READER
  audit BUNDLE PIN READER PROJECT REPOSITORY [PROJECT REPOSITORY ...]
  correction BEFORE OLD-PIN OLD-EDITION AFTER NEW-PIN NEW-EDITION NEW-NOTICE
  apply-correction NOTICE NOTICE-PIN BEFORE OLD-PIN OLD-EDITION OLD.html AFTER NEW-PIN NEW-EDITION NEW.html
  review-packets NOTICE NOTICE-PIN PROJECT OLD-BUNDLE OLD-PIN OLD-EDITION OLD-PACKET NEW-BUNDLE NEW-PIN NEW-EDITION NEW-PACKET README NEW-REPORT
  verify-packet-review NOTICE NOTICE-PIN PROJECT OLD-BUNDLE OLD-PIN OLD-EDITION OLD-PACKET NEW-BUNDLE NEW-PIN NEW-EDITION NEW-PACKET README REPORT REPORT-PIN
  trace-corrections FROM-PIN TO-PIN NEW-ROUTE GROUPS
  catch-up FROM-PIN TO-PIN ROUTE ROUTE-PIN SAVED-START.html NEW-TARGET.html GROUPS
  compare-fork BASE-PIN LEFT-PIN RIGHT-PIN NEW-REPORT GROUPS
  choose-fork BASE-PIN LEFT-PIN RIGHT-PIN CHOSEN-PIN REPORT REPORT-PIN SAVED-BASE.html NEW.html GROUPS
  plan-fork BASE-PIN LEFT-PIN RIGHT-PIN REPORT REPORT-PIN NEW-PLAN GROUPS
  draft-fork BASE-PIN LEFT-PIN RIGHT-PIN REPORT REPORT-PIN PLAN PLAN-PIN AS-OF NEW-DRAFT GROUPS
  accept-resolution BASE-PIN LEFT-PIN RIGHT-PIN REPORT REPORT-PIN PLAN PLAN-PIN AS-OF BUNDLE BUNDLE-PIN EDITION APPROVED-PROPOSAL-PIN NEW.html GROUPS
GROUPS repeat --delivery BUNDLE PIN EDITION and --notice NOTICE PIN in any order.
Fork commands take exactly three deliveries and two notices from their common base.
PIN is the separately retained SHA-256 of the entire bundle.
audit requires a complete local Git repository for every listed project.`;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const oid = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9.-]{0,79}$/.test(value);
const byteCount = value => Number.isSafeInteger(value) && value >= 1 && value <= MiB;

class ReceiptError extends Error {}
function requireValue(ok, message) {
  if (!ok) throw new ReceiptError(message);
}
function exact(object, keys) {
  return object !== null && typeof object === 'object' && !Array.isArray(object)
    && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
}

function readBounded(path, limit, budget) {
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    requireValue(info.isFile() && info.size > 0 && info.size <= limit, 'Choose a nonempty regular file within the documented size limit.');
    if (budget) {
      requireValue(info.size <= budget.remaining,'Supplied archive files exceed the cumulative 32 MiB limit.');
      budget.remaining -= info.size;
    }
    const buffer = Buffer.allocUnsafe(info.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const count = readSync(fd, buffer, length, buffer.length - length, null);
      if (!count) break;
      length += count;
    }
    requireValue(length === info.size, 'The file changed during reading. Use a complete, stable copy.');
    return buffer.subarray(0,length);
  } finally { closeSync(fd); }
}

function parseJson(bytes, format = 'bundle') {
  let text, document;
  try {
    text = new TextDecoder('utf-8', {fatal:true,ignoreBOM:format === 'bundle'}).decode(bytes);
    document = JSON.parse(text);
  } catch {
    throw new ReceiptError('Invalid ' + format + ' JSON. Obtain the original UTF-8 file.');
  }
  // JSON.parse validates the grammar first. Scan the validated quoted tokens
  // separately so that escaped spellings of the same key cannot mask a field.
  const stack = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],]/g)) {
    const token = match[0];
    if (token === '{') stack.push({keys:new Set(),expectsKey:true});
    else if (token === '[') stack.push({});
    else if (token === '}' || token === ']') stack.pop();
    else if (token === ',') {
      if (stack.at(-1)?.keys) stack.at(-1).expectsKey = true;
    } else if (stack.at(-1)?.expectsKey) {
      const name = JSON.parse(token);
      const top = stack.at(-1);
      requireValue(!top.keys.has(name), 'Duplicate JSON field. Obtain the original bundle.');
      top.keys.add(name);
      top.expectsKey = false;
    }
    requireValue(stack.length <= 64, 'Bundle JSON exceeds the nesting limit.');
  }
  return document;
}

function utf8Text(bytes, message) {
  let text;
  try { text = new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
  catch { throw new ReceiptError(message); }
  requireValue(!/[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text) && !/\r(?!\n)/u.test(text), message);
  return text;
}

function unpack(path, pin) {
  requireValue(hash(pin), 'Supply the separately retained 64-character bundle SHA-256.');
  return unpackBytes(readBounded(path,8*MiB),pin);
}
function unpackBytes(bytes, pin) {
  requireValue(sha256(bytes) === pin, 'Bundle digest mismatch. Check the original bundle and independently retained pin.');
  const data = parseJson(bytes);
  requireValue(exact(data,['schemaVersion','kind','editionDigest','proposalDigest','inventoryDigest','reader','projects'])
    && data.schemaVersion === 1 && data.kind === 'publication-handoff'
    && [data.editionDigest,data.proposalDigest,data.inventoryDigest].every(hash), 'Invalid handoff manifest or publication digests.');
  const r = data.reader;
  requireValue(exact(r,['encoding','sha256','bytes','data']) && r.encoding === 'base64' && hash(r.sha256)
    && byteCount(r.bytes) && typeof r.data === 'string' && r.data.length === 4 * Math.ceil(r.bytes / 3),
  'Invalid embedded reader metadata. Obtain a complete handoff bundle.');
  const html = Buffer.from(r.data,'base64');
  requireValue(html.length === r.bytes && html.toString('base64') === r.data && sha256(html) === r.sha256,
    'Embedded reader identity mismatch. Obtain the original bundle.');
  utf8Text(html,'Embedded reader must be UTF-8 text without control characters.');
  requireValue(Array.isArray(data.projects) && data.projects.length >= 1 && data.projects.length <= 1000, 'Invalid project manifest.');
  const ids = new Set();
  for (const project of data.projects) {
    requireValue(exact(project,['id','revision','gitBlob','sourceDigest','sourceBytes','packetDigest','passages'])
      && safeId(project.id) && !ids.has(project.id.toLowerCase()) && oid(project.revision) && oid(project.gitBlob)
      && hash(project.sourceDigest) && byteCount(project.sourceBytes) && hash(project.packetDigest)
      && Array.isArray(project.passages) && project.passages.length >= 1, 'Invalid or duplicate project manifest.');
    ids.add(project.id.toLowerCase());
    const seen = new Set();
    for (const range of project.passages) {
      requireValue(exact(range,['start','end','sha256']) && Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end)
        && range.start >= 1 && range.end >= range.start && range.end - range.start < 48 && hash(range.sha256),
      'Invalid passage manifest. Check the original handoff.');
      const key = range.start + ':' + range.end;
      requireValue(!seen.has(key), 'Duplicate project passage range.');
      seen.add(key);
    }
  }
  return {data,html};
}

function restore(path, html) {
  const tmp = join(dirname(path), '.recipient-' + randomUUID());
  const fd = openSync(tmp,'wx',0o600);
  try {
    try { writeFileSync(fd,html); fsyncSync(fd); }
    finally { closeSync(fd); }
    linkSync(tmp,path);
  } finally { unlinkSync(tmp); }
}

const missingGit = 'Git evidence unavailable. Supply a complete local clone containing the exact commit, tree and README blob.';
function git(repo,args) {
  // Ignore inherited Git selectors, config injection and object replacements.
  // Use raw object plumbing only. Disable pagers, transports and lazy fetching.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(path|systemroot|windir|systemdrive|pathext)$/i.test(k)));
  // Git for Windows recognizes /dev/null here, including when launched by Node.
  Object.assign(env,{GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_NO_LAZY_FETCH:'1',
    GIT_ALLOW_PROTOCOL:'',GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0',LC_ALL:'C'});
  const proc = spawnSync('git',['--no-pager','--no-replace-objects','-c','protocol.allow=never','-c','core.fsmonitor=false',
    '-C',repo,...args],{env,windowsHide:true,timeout:5000,maxBuffer:MiB + 1024});
  requireValue(!proc.error && proc.status === 0, missingGit);
  return proc.stdout;
}

function auditProject(project, repository) {
  const repo = resolve(repository);
  requireValue(git(repo,['rev-parse','--show-prefix']).toString().trim() === '', 'Select the root of the local repository or its bare Git directory.');
  requireValue(git(repo,['cat-file','-t',project.revision]).toString().trim() === 'commit', 'Revision must identify a Git commit. Check the original handoff and clone.');
  const row = git(repo,['ls-tree','-z',project.revision,'--','README.md']).toString('utf8');
  const entry = /^(?:100644|100755) blob ([a-f0-9]{40})\tREADME\.md\0$/.exec(row);
  requireValue(entry && entry[1] === project.gitBlob, 'The pinned commit has a different README entry. Check the project mapping and original handoff.');
  const size = git(repo,['cat-file','-s',entry[1]]).toString().trim();
  requireValue(size === String(project.sourceBytes), 'README size mismatch. Check the local object store.');
  const raw = git(repo,['cat-file','blob',entry[1]]);
  sourceRanges(project,raw);
}

function sourceRanges(project, raw) {
  const blob = createHash('sha1').update('blob ' + raw.length + '\0').update(raw).digest('hex');
  requireValue(raw.length === project.sourceBytes && blob === project.gitBlob && sha256(raw) === project.sourceDigest,
    'README byte identity mismatch. Recover the original commit and blob.');
  const lines = utf8Text(raw,'README must be UTF-8 text with LF or CRLF lines.').split(/\r?\n/u);
  if (lines.at(-1) === '') lines.pop();
  let total = 0;
  const ranges = new Map();
  for (const range of project.passages) {
    requireValue(range.end <= lines.length, 'Cited range is outside the pinned README. Recover the original handoff.');
    const excerpt = Buffer.from(lines.slice(range.start - 1,range.end).join('\n'),'utf8');
    total += excerpt.length;
    requireValue(excerpt.length > 0 && excerpt.length <= 16384 && total <= 65536 && sha256(excerpt) === range.sha256,
      'Passage bytes differ from the manifest. Check the original handoff and pinned source.');
    ranges.set(coordinate(range),{sha256:range.sha256,bytes:excerpt.length});
  }
  return ranges;
}

// The correction verifier travels as a single file. Validate edition-v1
// sidecars locally before any field is copied into a notice.
const categories = new Set(['action-systems','agent-workflows','decision-methods','discovery','publishing']);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const safeWording = text => typeof text === 'string' && text.trim().length > 0 && text.length <= 1000
  && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>|]/u.test(text);
function recent(date, asOf, days) {
  return validDate(date) && date <= asOf && Date.parse(asOf) - Date.parse(date) <= days * 86400000;
}
function matchesSource(source, project) {
  return exact(source,['revision','url']) && source.revision === project.revision
    && source.url === `https://github.com/EauDoon/${project.id}/blob/${project.revision}/README.md`;
}

function correctionEndpoint(file, pin, sidecar) {
  const {data,html} = unpack(file,pin);
  return editionEndpoint({data,html},pin,readBounded(sidecar,MiB));
}
function editionEndpoint({data,html}, pin, raw) {
  requireValue(sha256(raw) === data.editionDigest,'Edition digest mismatch. Use the original sidecar for this handoff.');
  // Edition-v1 accepts a UTF-8 BOM, and the pin covers those exact bytes.
  const edition = parseJson(raw,'edition');
  requireValue(exact(edition,['schemaVersion','kind','asOf','inventoryDate','records'])
    && edition.schemaVersion === 1 && edition.kind === 'public-evidence-edition' && validDate(edition.asOf)
    && recent(edition.inventoryDate,edition.asOf,45) && Array.isArray(edition.records)
    && edition.records.length === data.projects.length,'Invalid edition header or project coverage.');
  const manifests = new Map(data.projects.map(project=>[project.id,project]));
  const rows = new Map();
  for (const record of edition.records) {
    requireValue(exact(record,['id','category','tasks','source','reviewedOn','claims'])
      && categories.has(record.category) && recent(record.reviewedOn,edition.asOf,90)
      && Array.isArray(record.tasks) && record.tasks.length > 0 && record.tasks.length <= 20
      && record.tasks.every(safeId) && new Set(record.tasks.map(t=>t.toLowerCase())).size === record.tasks.length,
    'Invalid edition project fields. Recover the original edition.');
    const project = manifests.get(record.id);
    requireValue(project && !rows.has(record.id.toLowerCase()) && matchesSource(record.source,project),
      'Edition and handoff project identities differ. Use the matching sidecar.');
    requireValue(Array.isArray(record.claims) && record.claims.length === 2 && record.claims.every((claim,i)=>
      exact(claim,['kind','basis','text','source']) && claim.kind === ['summary','boundary'][i]
      && claim.basis === ['catalog-summary','maintainer-assessment'][i] && safeWording(claim.text)
      && matchesSource(claim.source,project)), 'Invalid edition claim text, basis or source.');
    rows.set(record.id.toLowerCase(),{record,project});
  }
  const identity = {bundleDigest:pin,readerDigest:data.reader.sha256,editionDigest:data.editionDigest,
    proposalDigest:data.proposalDigest,inventoryDigest:data.inventoryDigest,editionDate:edition.asOf,inventoryDate:edition.inventoryDate};
  return {identity,rows,html};
}

function sortedRanges(ranges) {
  return [...ranges].sort((a,b)=>a.start-b.start || a.end-b.end)
    .map(({start,end,sha256})=>({start,end,sha256}));
}

function rangeChanges(previous, next) {
  // Compare the triples as a set. In particular, fresh hashes at the same
  // coordinates withdraw the former evidence and add the replacement.
  const key = r=>r.start+':'+r.end+':'+r.sha256;
  const before = new Set(previous.map(key)), after = new Set(next.map(key));
  const difference = (ranges, others) => sortedRanges(ranges.filter(r=>!others.has(key(r))));
  return {withdrawn:difference(previous,after),added:difference(next,before)};
}

function sourceIdentity(project) {
  if (!project) return null;
  const {revision,gitBlob,sourceDigest,sourceBytes} = project;
  return {revision,gitBlob,sourceDigest,sourceBytes};
}

function projectChange(previous, next) {
  const oldRecord = previous?.record, newRecord = next?.record;
  const oldProject = previous?.project, newProject = next?.project;
  const claims = [];
  for (const [i,kind] of ['summary','boundary'].entries()) {
    const before = oldRecord?.claims[i].text ?? null, after = newRecord?.claims[i].text ?? null;
    if (before !== after) claims.push({kind,before,after});
  }
  const id = newRecord?.id ?? oldRecord.id;
  const metadata = [];
  if (oldRecord && newRecord && oldRecord.id !== newRecord.id) {
    metadata.push({field:'id',before:oldRecord.id,after:newRecord.id});
  }
  for (const field of ['category','tasks','reviewedOn']) {
    const before = oldRecord?.[field] ?? null, after = newRecord?.[field] ?? null;
    if (JSON.stringify(before) !== JSON.stringify(after)) metadata.push({field,before,after});
  }
  const oldSource = sourceIdentity(oldProject), newSource = sourceIdentity(newProject);
  const source = JSON.stringify(oldSource) === JSON.stringify(newSource) ? null : {before:oldSource,after:newSource};
  const passages = rangeChanges(oldProject?.passages ?? [],newProject?.passages ?? []);
  const packet = oldProject?.packetDigest === newProject?.packetDigest ? null :
    {before:oldProject?.packetDigest ?? null,after:newProject?.packetDigest ?? null};
  const observed = claims.length || metadata.length || source || passages.added.length || passages.withdrawn.length;
  if (!observed && !packet) return null;
  // A changed packet alone does not reveal whether it was simply rebound to
  // the edition, or whether an assessment or citation relation was revised.
  const change = !previous ? 'added' : !next ? 'withdrawn' : observed ? 'updated' : 'packet-only';
  return {id,change,claims,metadata,source,passages,packet};
}

function correctionDocument(before, after) {
  requireValue(before.identity.bundleDigest !== after.identity.bundleDigest && before.identity.readerDigest !== after.identity.readerDigest,
    'The two deliveries contain the same handoff or reader. Choose distinct readers.');
  const ids = [...new Set([...before.rows.keys(),...after.rows.keys()])].sort();
  const projects = [];
  for (const id of ids) {
    const change = projectChange(before.rows.get(id),after.rows.get(id));
    if (change) projects.push(change);
  }
  return {schemaVersion:1,kind:'publication-correction',before:before.identity,after:after.identity,projects};
}

function correctionBytes(notice) {
  const bytes = Buffer.from(JSON.stringify(notice,null,2)+'\n');
  requireValue(bytes.length <= 8*MiB,'Correction notice exceeds the 8 MiB limit.');
  return bytes;
}

function writeCorrection(args) {
  requireValue(args.length === 7,usage);
  const [oldBundle,oldPin,oldEdition,newBundle,newPin,newEdition,destination] = args;
  const before = correctionEndpoint(oldBundle,oldPin,oldEdition);
  const after = correctionEndpoint(newBundle,newPin,newEdition);
  const bytes = correctionBytes(correctionDocument(before,after));
  restore(destination,bytes);
  return {mode:'correction',noticeDigest:sha256(bytes),noticeBytes:bytes.length,sourceAudit:'not-run'};
}

function pinnedNotice(notice, pin) {
  requireValue(hash(pin),'Supply the independently retained correction notice SHA-256.');
  const bytes = readBounded(notice,8*MiB);
  requireValue(sha256(bytes) === pin,'Correction notice digest mismatch. Recover the retained notice and pin.');
  return bytes;
}

function matchNotice(bytes, before, after) {
  const notice = correctionDocument(before,after);
  requireValue(bytes.equals(correctionBytes(notice)),
    'Correction differs from the independently reconstructed change notice. Check the ordered deliveries and original notice.');
  return notice;
}

function applyCorrection(args) {
  requireValue(args.length === 10,usage);
  const [notice,pin,oldBundle,oldPin,oldEdition,oldReader,newBundle,newPin,newEdition,destination] = args;
  const bytes = pinnedNotice(notice,pin);
  const before = correctionEndpoint(oldBundle,oldPin,oldEdition);
  requireValue(readBounded(oldReader,MiB).equals(before.html),'Prior reader mismatch. Recover the exact before reader.');
  const after = correctionEndpoint(newBundle,newPin,newEdition);
  // The receiver never interprets assertions made by a notice. Even a notice
  // with a matching supplied hash must equal the canonical independent replay.
  matchNotice(bytes,before,after);
  restore(destination,after.html);
  return {mode:'apply-correction',noticeDigest:pin,readerDigest:after.identity.readerDigest,readerBytes:after.html.length,
    restored:true,sourceAudit:'not-run'};
}

const coordinate = r => r.start + ':' + r.end;

// sourceRanges() verified the manifest's normalized passage hashes from the
// supplied bytes. Require every packet reference to come from exactly that
// set, including when a passage is reused by different parts.
function reviewedPacket(path, endpoint, row, ranges) {
  const {project,record} = row;
  const bytes = readBounded(path,MiB);
  requireValue(sha256(bytes) === project.packetDigest,'Packet digest mismatch. Recover the packet belonging to this delivery.');
  const packet = parseJson(bytes,'packet');
  requireValue(exact(packet,['schemaVersion','kind','project','editionDigest','revision','source','claims'])
    && packet.schemaVersion === 1 && packet.kind === 'edition-passage-review'
    && packet.project === project.id && packet.revision === project.revision && packet.editionDigest === endpoint.identity.editionDigest
    && exact(packet.source,['gitBlob','sha256','bytes']) && packet.source.gitBlob === project.gitBlob
    && packet.source.sha256 === project.sourceDigest && packet.source.bytes === project.sourceBytes
    && Array.isArray(packet.claims) && packet.claims.length === record.claims.length,
  'Packet header differs from the handoff or edition. Supply its original packet.');
  let totalBytes = 0;
  const used = new Set();
  const parts = [];
  for (const [i,claim] of record.claims.entries()) {
    const review = packet.claims[i];
    const texts = claim.text.split(/(?<=[.!?;])\s+/u);
    requireValue(exact(review,['kind','parts']) && review.kind === claim.kind && Array.isArray(review.parts)
      && review.parts.length === texts.length,'Packet claims or part counts differ from the edition.');
    for (const [index,part] of review.parts.entries()) {
      requireValue(exact(part,['assessment','citations']) && ['supported','partial','uncited'].includes(part.assessment)
        && Array.isArray(part.citations) && part.citations.length <= 8
        && (part.assessment === 'uncited' ? !part.citations.length : part.citations.length > 0),
      'Invalid assessment or citations for a claim part.');
      // A published catalog summary passed the publication gate.
      requireValue(claim.kind !== 'summary' || part.assessment === 'supported','A published summary part requires supporting evidence.');
      const seen = new Set();
      const citations = [];
      for (const ref of part.citations) {
        requireValue(exact(ref,['relation','start','end','sha256']) && ['supports','context','limits'].includes(ref.relation)
          && Number.isSafeInteger(ref.start) && Number.isSafeInteger(ref.end),'Invalid typed citation.');
        const key = coordinate(ref);
        const range = ranges.get(key);
        requireValue(range && ref.sha256 === range.sha256 && !seen.has(key),'Packet citation differs from the verified range or repeats it within a part.');
        seen.add(key);
        used.add(key);
        totalBytes += range.bytes;
        requireValue(totalBytes <= 65536,'Packet citations exceed the per-project review limit.');
        citations.push({relation:ref.relation,start:ref.start,end:ref.end,sha256:ref.sha256});
      }
      requireValue(part.assessment !== 'supported' || citations.some(c=>c.relation === 'supports'),
        'Supported parts require a supporting citation.');
      parts.push({kind:claim.kind,index,claimPartDigest:sha256(texts[index]),assessment:part.assessment,citations});
    }
  }
  requireValue(used.size === ranges.size,'Packet does not account for every range in its handoff.');
  return parts;
}

const typedKey = r => r.relation + ':' + coordinate(r) + ':' + r.sha256;
function comparePart(before, after) {
  requireValue(before.kind === after.kind && before.index === after.index && before.claimPartDigest === after.claimPartDigest,
    'The edition claim parts do not match.');
  const oldKeys = new Set(before.citations.map(typedKey));
  const newKeys = new Set(after.citations.map(typedKey));
  const difference = (refs,other) => refs.filter(r=>!other.has(typedKey(r))).sort((a,b)=>a.start-b.start || a.end-b.end);
  // Compare only retained typed citations when deciding whether their order
  // changed. Added or removed references cannot imply a reordering.
  const oldRetained = [...oldKeys].filter(key=>newKeys.has(key));
  const newRetained = [...newKeys].filter(key=>oldKeys.has(key));
  return {kind:before.kind,index:before.index,claimPartDigest:before.claimPartDigest,
    assessment:{before:before.assessment,after:after.assessment},
    withdrawn:difference(before.citations,newKeys),added:difference(after.citations,oldKeys),
    citationOrderChanged:oldRetained.some((key,i)=>key !== newRetained[i])};
}

function packetReview(args, verify) {
  requireValue(args.length === (verify ? 14 : 13),usage);
  const [notice,pin,id,oldBundle,oldPin,oldEdition,oldPacket,newBundle,newPin,newEdition,newPacket,source,path,reportPin] = args;
  requireValue(safeId(id),'Choose a project listed as packet-only in the correction.');
  const reviewedNotice = pinnedNotice(notice,pin);
  const before = correctionEndpoint(oldBundle,oldPin,oldEdition);
  const after = correctionEndpoint(newBundle,newPin,newEdition);
  matchNotice(reviewedNotice,before,after);
  const oldRow = before.rows.get(id.toLowerCase()), newRow = after.rows.get(id.toLowerCase());
  requireValue(oldRow && newRow && projectChange(oldRow,newRow)?.change === 'packet-only',
    'This project has no packet-only change in the verified correction.');
  // Eligibility includes exact project, revision, blob, SHA-256, byte count
  // and range-set equality. Verify these shared source bytes once.
  const ranges = sourceRanges(oldRow.project,readBounded(source,MiB));
  const oldParts = reviewedPacket(oldPacket,before,oldRow,ranges);
  const newParts = reviewedPacket(newPacket,after,newRow,ranges);
  const parts = oldParts.map((part,i)=>comparePart(part,newParts[i]));
  const editionRebound = before.identity.editionDigest !== after.identity.editionDigest;
  const judgmentChanged = parts.some(p=>p.assessment.before !== p.assessment.after || p.withdrawn.length || p.added.length);
  const classification = judgmentChanged ? 'judgment-changed' : parts.some(p=>p.citationOrderChanged) ? 'citation-order-only'
    : editionRebound ? 'edition-rebound' : 'encoding-only';
  const delivery = (endpoint,row) => ({bundleDigest:endpoint.identity.bundleDigest,editionDigest:endpoint.identity.editionDigest,
    packetDigest:row.project.packetDigest});
  const report = {schemaVersion:1,kind:'publication-packet-review',noticeDigest:pin,project:newRow.project.id,
    source:sourceIdentity(newRow.project),sourceBytesVerified:true,gitHistoryAudited:false,
    before:delivery(before,oldRow),after:delivery(after,newRow),classification,editionRebound,parts};
  const bytes = Buffer.from(JSON.stringify(report,null,2)+'\n');
  requireValue(bytes.length <= 8*MiB,'Packet review exceeds the 8 MiB limit.');
  const result = {classification,reportDigest:sha256(bytes),reportBytes:bytes.length,sourceBytesVerified:true,gitHistoryAudited:false};
  if (verify) {
    requireValue(hash(reportPin),'Supply the independently retained packet review SHA-256.');
    const saved = readBounded(path,8*MiB);
    requireValue(sha256(saved) === reportPin && bytes.equals(saved),'Saved packet review differs from its pin or replay. Recover the reviewed inputs.');
    return {mode:'verify-packet-review',...result,verified:true};
  }
  restore(path,bytes);
  return {mode:'review-packets',...result};
}

// Correction archives accept explicit local files only. Stage bounded bytes once so a
// file cannot change between the aggregate size check and notice replay.
const maxHops = 16;
function readCorrectionArchive(args) {
  const deliveries = new Map(), notices = new Map();
  for (let i = 0; i < args.length;) {
    const flag = args[i++];
    requireValue(flag === '--delivery' || flag === '--notice',usage);
    const file = args[i++], pin = args[i++];
    requireValue(file && hash(pin),'Each archive group needs an explicit file and retained SHA-256.');
    if (flag === '--delivery') {
      const edition = args[i++];
      requireValue(edition && !deliveries.has(pin) && deliveries.size < maxHops + 1,
        'Supply up to 17 distinct handoffs, each with its edition sidecar.');
      deliveries.set(pin,{file,edition});
    } else {
      requireValue(!notices.has(pin) && notices.size < maxHops,'Supply one to 16 distinct pinned notices.');
      notices.set(pin,{file});
    }
  }
  requireValue(notices.size >= 1 && deliveries.size === notices.size + 1,
    'A complete route requires one more delivery than notice and at least one notice.');
  const budget = {remaining:32*MiB};
  for (const delivery of deliveries.values()) {
    delivery.bundleBytes = readBounded(delivery.file,8*MiB,budget);
    delivery.editionBytes = readBounded(delivery.edition,MiB,budget);
  }
  for (const notice of notices.values()) notice.bytes = readBounded(notice.file,8*MiB,budget);
  return {deliveries,notices};
}

function verifiedDeliveries(archive) {
  const deliveries = new Map();
  for (const [pin,item] of archive.deliveries) {
    const handoff = unpackBytes(item.bundleBytes,pin);
    deliveries.set(pin,editionEndpoint(handoff,pin,item.editionBytes));
  }
  return deliveries;
}

function orderedRoute(archive, from, to) {
  const deliveries = verifiedDeliveries(archive);
  requireValue(deliveries.has(from) && deliveries.has(to),'Supply the named start and target handoffs.');
  const successors = new Map(), hasPredecessor = new Set();
  for (const [pin,item] of archive.notices) {
    requireValue(sha256(item.bytes) === pin,'Notice digest mismatch. Recover the original notice and pin.');
    // Only routing hints are needed from the untrusted notice. Both fixed-size
    // delivery identities precede projects in canonical 2.5 notices. The full
    // bytes are independently reconstructed below before using any change.
    const header = item.bytes.subarray(0,2048).toString('utf8');
    const start = /\n  "before": \{\n    "bundleDigest": "([a-f0-9]{64})",/.exec(header)?.[1];
    const end = /\n  "after": \{\n    "bundleDigest": "([a-f0-9]{64})",/.exec(header)?.[1];
    requireValue(deliveries.has(start) && deliveries.has(end) && start !== end,
      'Notice endpoints must identify distinct supplied deliveries.');
    requireValue(!successors.has(start) && !hasPredecessor.has(end),
      'The supplied notices fork or join. Supply one unambiguous route.');
    successors.set(start,{end,pin,bytes:item.bytes});
    hasPredecessor.add(end);
  }
  requireValue(!hasPredecessor.has(from) && !successors.has(to),'Start and target must be the ends of the supplied route.');
  const visited = new Set([from]), hops = [];
  let current = from;
  const identity = ({bundleDigest,readerDigest,editionDigest}) => ({bundleDigest,readerDigest,editionDigest});
  while (current !== to) {
    const edge = successors.get(current);
    requireValue(edge && !visited.has(edge.end),'The supplied route has a gap or cycle.');
    const before = deliveries.get(current), after = deliveries.get(edge.end);
    // Header values select candidate endpoints only. Copy transition metadata
    // only once the entire notice equals the independent canonical replay.
    const notice = matchNotice(edge.bytes,before,after);
    hops.push({before:identity(before.identity),after:identity(after.identity),noticeDigest:edge.pin,
      projects:notice.projects.map(p=>({id:p.id,change:p.change,claimKinds:p.claims.map(c=>c.kind)}))});
    current = edge.end;
    visited.add(current);
  }
  requireValue(hops.length === archive.notices.size && visited.size === deliveries.size,
    'Unrelated deliveries or disconnected notices remain. Supply only the complete route.');
  return {route:{schemaVersion:1,kind:'publication-correction-route',from,to,hops},
    start:deliveries.get(from).html,target:deliveries.get(to).html};
}

function routeCommand(args, catchUp) {
  const [from,to,routeFile,routePin,savedReader,destination] = args;
  const groupStart = catchUp ? 6 : 3;
  requireValue(args.length > groupStart && hash(from) && hash(to) && from !== to,
    'Supply distinct retained start and target handoff digests and the complete archive.');
  // The saved route and starting reader are distinct from the archive and
  // limited to one MiB each. Neither can supply a path or authorize a hop.
  let saved;
  if (catchUp) {
    requireValue(hash(routePin),'Supply the independently retained route SHA-256.');
    saved = readBounded(routeFile,MiB);
    requireValue(sha256(saved) === routePin,'Saved route digest mismatch. Recover the reviewed route and pin.');
  }
  const archive = readCorrectionArchive(args.slice(groupStart));
  const {route,start,target} = orderedRoute(archive,from,to);
  const bytes = Buffer.from(JSON.stringify(route,null,2)+'\n');
  requireValue(bytes.length <= MiB,'Generated route exceeds the 1 MiB report limit.');
  const result = {routeDigest:sha256(bytes),routeBytes:bytes.length,hops:route.hops.length,sourceAudit:'not-run'};
  if (!catchUp) {
    restore(routeFile,bytes);
    return {mode:'trace-corrections',...result};
  }
  requireValue(saved.equals(bytes),'Route differs from independent replay. Recover the original inputs and saved route.');
  requireValue(readBounded(savedReader,MiB).equals(start),'Starting reader mismatch. Recover the exact accepted reader.');
  restore(destination,target);
  return {mode:'catch-up',...result,restored:true,readerDigest:sha256(target),readerBytes:target.length};
}

function forkValues(row) {
  const record = row?.record, project = row?.project;
  return {
    presence: Boolean(row),
    id: record?.id ?? null,
    summary: record?.claims[0].text ?? null,
    boundary: record?.claims[1].text ?? null,
    category: record?.category ?? null,
    tasks: record?.tasks ?? null,
    reviewedOn: record?.reviewedOn ?? null,
    source: sourceIdentity(project),
    passages: project ? sortedRanges(project.passages) : null
  };
}

function forkProject(id, baseRow, leftRow, rightRow) {
  const base = forkValues(baseRow), left = forkValues(leftRow), right = forkValues(rightRow);
  const fields = [];
  for (const field of Object.keys(base)) {
    const original = JSON.stringify(base[field]);
    const leftValue = JSON.stringify(left[field]), rightValue = JSON.stringify(right[field]);
    if (leftValue === original && rightValue === original) continue;
    let state;
    if (leftValue === original) state = 'right-only';
    else if (rightValue === original) state = 'left-only';
    else state = leftValue === rightValue ? 'agreed' : 'conflict';
    fields.push({field,state,base:base[field],left:left[field],right:right[field]});
  }
  // Different packet bytes can merely rebind a packet to its edition. Treat
  // packet identity separately even if both successors changed their pins.
  const packets = {base:baseRow?.project.packetDigest ?? null,left:leftRow?.project.packetDigest ?? null,
    right:rightRow?.project.packetDigest ?? null,assessmentCompared:false};
  if (!fields.length && packets.base === packets.left && packets.base === packets.right) return null;
  const flags = [];
  const conflict = fields.some(f=>f.state === 'conflict');
  if (conflict && base.presence && left.presence !== right.presence) flags.push('withdrawal-vs-edit');
  if (conflict && !base.presence && left.presence && right.presence) flags.push('divergent-addition');
  return {id,flags,fields,packets};
}

function siblingNotice(archive, base, child) {
  // Both endpoints are named independently. Reconstruct their required
  // notice and locate it by its digest, without trusting any notice header.
  const expected = correctionBytes(correctionDocument(base,child));
  const digest = sha256(expected);
  requireValue(archive.notices.get(digest)?.bytes.equals(expected),
    'Missing or incorrect sibling notice. Supply the exact base-to-child notices and their retained pins.');
  return digest;
}

function replayFork(args, groupStart) {
  const [basePin,leftPin,rightPin] = args;
  requireValue(args.length === groupStart + 18 && [basePin,leftPin,rightPin].every(hash)
    && new Set([basePin,leftPin,rightPin]).size === 3,
  'Supply three distinct retained delivery pins, three --delivery groups and two --notice groups.');
  const archive = readCorrectionArchive(args.slice(groupStart));
  requireValue(archive.deliveries.size === 3 && archive.notices.size === 2
    && [basePin,leftPin,rightPin].every(pin=>archive.deliveries.has(pin)),
  'Supply exactly the named base and successor deliveries and both sibling notices.');
  const deliveries = verifiedDeliveries(archive);
  const base = deliveries.get(basePin), left = deliveries.get(leftPin), right = deliveries.get(rightPin);
  const leftNoticeDigest = siblingNotice(archive,base,left);
  const rightNoticeDigest = siblingNotice(archive,base,right);
  const projects = [];
  const ids = [...new Set([...base.rows.keys(),...left.rows.keys(),...right.rows.keys()])].sort();
  for (const id of ids) {
    const change = forkProject(id,base.rows.get(id),left.rows.get(id),right.rows.get(id));
    if (change) projects.push(change);
  }
  const report = {schemaVersion:1,kind:'publication-correction-fork',base:base.identity,left:left.identity,right:right.identity,
    leftNoticeDigest,rightNoticeDigest,projects};
  const bytes = Buffer.from(JSON.stringify(report,null,2)+'\n');
  requireValue(bytes.length <= 8*MiB,'Fork report exceeds the 8 MiB limit.');
  return {base,left,right,ids,bytes,digest:sha256(bytes),changedProjects:projects.length};
}

function matchForkReport(fork, file, pin) {
  requireValue(hash(pin),'Supply the separately retained fork report SHA-256.');
  const saved = readBounded(file,8*MiB);
  requireValue(sha256(saved) === pin,'Fork report digest mismatch. Recover the original report and pin.');
  requireValue(saved.equals(fork.bytes),'Fork report differs from replay. Recover the original reviewed report and ordered delivery pins.');
}

function forkCommand(args, choose) {
  const fork = replayFork(args,choose ? 8 : 4);
  const result = {reportDigest:fork.digest,reportBytes:fork.bytes.length,projects:fork.changedProjects,sourceAudit:'not-run'};
  if (!choose) {
    restore(args[3],fork.bytes);
    return {mode:'compare-fork',...result};
  }

  const choice = args[3];
  requireValue(choice === args[1] || choice === args[2],'Choose one named successor by its exact handoff digest.');
  matchForkReport(fork,args[4],args[5]);
  requireValue(readBounded(args[6],MiB).equals(fork.base.html),'Saved base reader differs. Restore the exact base delivery and retry.');
  const chosen = choice === args[1] ? fork.left : fork.right;
  restore(args[7],chosen.html);
  return {mode:'choose-fork',...result,chosenDigest:choice,restored:true,readerDigest:chosen.identity.readerDigest,readerBytes:chosen.html.length};
}

const sideName = value => value === 'left' || value === 'right';
const overrideFields = ['summary','boundary','category','tasks'];

function resolutions(plan, fork) {
  requireValue(exact(plan,['schemaVersion','kind','forkDigest','projects']) && plan.schemaVersion === 1
    && plan.kind === 'fork-resolution-plan' && plan.forkDigest === fork.digest && Array.isArray(plan.projects)
    && plan.projects.length === fork.ids.length,'Invalid resolution plan. Use the worksheet for this verified fork.');
  const decisions = new Map();
  const ids = new Set(fork.ids);
  for (const decision of plan.projects) {
    requireValue(exact(decision,['id','record','overrides']) && ids.has(decision.id) && !decisions.has(decision.id)
      && sideName(decision.record),'Select left or right exactly once for every ID on the worksheet.');
    const overrides = decision.overrides;
    requireValue(overrides !== null && typeof overrides === 'object' && !Array.isArray(overrides)
      && Object.entries(overrides).every(([field,side])=>overrideFields.includes(field) && sideName(side)),
    'Use only summary, boundary, category or tasks overrides and name one sibling per field.');
    decisions.set(decision.id,decision);
  }
  return decisions;
}

function resolvedRecord(decision, fork, asOf) {
  const {id,record:side,overrides} = decision;
  const selected = fork[side].rows.get(id);
  if (!selected) {
    requireValue(Object.keys(overrides).length === 0,'The selected side omits the project. Remove its overrides or select the present side.');
    return null;
  }
  const {record,project} = selected;
  requireValue(recent(record.reviewedOn,asOf,90),'A selected record has a future or expired audit. Review the dates or choose another eligible record.');
  const source = {revision:record.source.revision,url:record.source.url};
  const result = {id:record.id,category:record.category,tasks:record.tasks,source,reviewedOn:record.reviewedOn,
    claims:record.claims.map(({kind,basis,text})=>({kind,basis,text,source}))};
  for (const [field,donorSide] of Object.entries(overrides)) {
    const donor = fork[donorSide].rows.get(id);
    requireValue(donor,'The named override donor omits this project. Choose a present donor.');
    if (field === 'category' || field === 'tasks') {
      result[field] = donor.record[field];
    } else {
      // Keep the selected record's audit and exact pinned repository spelling.
      // A second copy of the README at another revision is a different source.
      requireValue(record.id === donor.record.id && source.url === donor.record.source.url
        && project.revision === donor.project.revision && project.gitBlob === donor.project.gitBlob
        && project.sourceDigest === donor.project.sourceDigest && project.sourceBytes === donor.project.sourceBytes,
      'Claim wording has a different pinned source or repository identity. Keep the whole record from one side.');
      const index = field === 'summary' ? 0 : 1;
      result.claims[index].text = donor.record.claims[index].text;
    }
  }
  return result;
}

function forkResolution(args, mode) {
  const accepting = mode === 'accept-resolution';
  const fork = replayFork(args,accepting ? 13 : mode === 'draft-fork' ? 9 : 6);
  matchForkReport(fork,args[3],args[4]);
  const forkDigest = fork.digest;
  if (mode === 'plan-fork') {
    const projects = fork.ids.map(id=>({id,record:'pending',overrides:{}}));
    const plan = {schemaVersion:1,kind:'fork-resolution-plan',forkDigest,projects};
    const bytes = Buffer.from(JSON.stringify(plan,null,2)+'\n');
    requireValue(bytes.length <= MiB,'Resolution worksheet exceeds the 1 MiB limit.');
    restore(args[5],bytes);
    return {mode:'plan-fork',forkDigest,planDigest:sha256(bytes),planBytes:bytes.length,projects:projects.length};
  }

  const planDigest = args[6], asOf = args[7];
  requireValue(hash(planDigest),'Supply the separately retained SHA-256 of the completed worksheet.');
  const planBytes = readBounded(args[5],MiB);
  requireValue(sha256(planBytes) === planDigest,'Worksheet digest mismatch. Recover the completed plan and its pin.');
  const decisions = resolutions(parseJson(planBytes,'worksheet'),fork);
  const {inventoryDigest,inventoryDate} = fork.left.identity;
  requireValue(inventoryDigest === fork.right.identity.inventoryDigest && inventoryDate === fork.right.identity.inventoryDate,
    'Successors have different inventory baselines. Prepare successors from the same dated inventory.');
  requireValue(validDate(asOf) && asOf >= fork.left.identity.editionDate && asOf >= fork.right.identity.editionDate
    && recent(inventoryDate,asOf,45),
  'Choose a valid AS-OF on or after both successor editions and within 45 days of their inventory.');
  const records = [];
  for (const id of fork.ids) {
    const record = resolvedRecord(decisions.get(id),fork,asOf);
    if (record) records.push(record);
  }
  requireValue(records.length >= 1 && records.length <= 1000,'A draft needs between one and 1000 selected records.');
  if (accepting) {
    const [bundle,pin,edition,proposalPin,destination] = args.slice(8,13);
    const delivered = correctionEndpoint(bundle,pin,edition);
    const {identity,rows,html} = delivered;
    requireValue(identity.proposalDigest === proposalPin && identity.inventoryDigest === inventoryDigest
      && identity.editionDate === asOf && identity.inventoryDate === inventoryDate,
    'Delivered review, inventory or dates differ from the accepted resolution.');
    requireValue(isDeepStrictEqual(records,[...rows.values()].map(row=>row.record)),
      'The delivered edition differs from the selected project records or their order.');
    for (const record of records) {
      const id = record.id.toLowerCase();
      const original = fork[decisions.get(id).record].rows.get(id).project;
      const received = rows.get(id).project;
      requireValue(original.gitBlob === received.gitBlob && original.sourceDigest === received.sourceDigest
        && original.sourceBytes === received.sourceBytes,'The delivered README identity differs from the selected source.');
    }
    restore(destination,html);
    return {mode,forkDigest,planDigest,...identity,projects:records.length,restored:true,sourceAudit:'not-run'};
  }
  const document = {schemaVersion:1,kind:'fork-resolution-draft',forkDigest,planDigest,inventoryDigest,ledger:{asOf,inventoryDate,records}};
  const bytes = Buffer.from(JSON.stringify(document,null,2)+'\n');
  requireValue(bytes.length <= MiB,'Resolution draft exceeds the 1 MiB limit of the publication workflow.');
  restore(args[8],bytes);
  return {mode:'draft-fork',forkDigest,planDigest,draftDigest:sha256(bytes),draftBytes:bytes.length,projects:records.length};
}

function run([mode,...args]) {
  if (!mode || mode === '--help') return usage;
  if (['plan-fork','draft-fork','accept-resolution'].includes(mode)) return forkResolution(args,mode);
  if (mode === 'compare-fork' || mode === 'choose-fork') return forkCommand(args,mode === 'choose-fork');
  if (mode === 'trace-corrections' || mode === 'catch-up') return routeCommand(args,mode === 'catch-up');
  if (mode === 'review-packets' || mode === 'verify-packet-review') return packetReview(args,mode === 'verify-packet-review');
  if (mode === 'correction') return writeCorrection(args);
  if (mode === 'apply-correction') return applyCorrection(args);
  const arity = {inspect:2,restore:3,verify:3};
  const isAudit = mode === 'audit';
  requireValue(isAudit ? args.length >= 5 && args.length % 2 === 1 : Object.hasOwn(arity,mode) && args.length === arity[mode], usage);
  const [file,pin,path,...bindings] = args;
  const {data,html} = unpack(file,pin);
  const result = {mode,bundleDigest:pin,readerDigest:data.reader.sha256,readerBytes:html.length,
    projects:data.projects.length,passages:data.projects.reduce((n,p)=>n+p.passages.length,0),sourceAudit:'not-run'};
  if (mode === 'inspect') return {...result,editionDigest:data.editionDigest,proposalDigest:data.proposalDigest,inventoryDigest:data.inventoryDigest,
    requirements:data.projects.map(({id,revision,gitBlob,sourceDigest,sourceBytes,packetDigest,passages}) =>
      ({id,revision,gitBlob,sourceDigest,sourceBytes,packetDigest,passages:passages.length}))};
  if (mode === 'restore') { restore(path,html); return {...result,restored:true}; }
  requireValue(readBounded(path,MiB).equals(html), 'Reader bytes differ. Restore a new reader from the verified bundle.');
  if (mode === 'verify') return {...result,readerVerified:true};
  const repos = new Map();
  for (let i=0;i<bindings.length;i+=2) {
    const [id,repo] = bindings.slice(i,i+2);
    requireValue(safeId(id) && repo && !repos.has(id), 'Supply exactly one local repository per project shown by inspect.');
    repos.set(id,repo);
  }
  requireValue(repos.size === data.projects.length && data.projects.every(p=>repos.has(p.id)),
    'Project mapping is incomplete or unexpected. Use inspect and supply every listed project exactly once.');
  for (const p of data.projects) auditProject(p,repos.get(p.id));
  return {...result,readerVerified:true,sourceAudit:'verified'};
}

try {
  const result = run(process.argv.slice(2));
  console.log(typeof result === 'string' ? result : JSON.stringify(result,null,2));
} catch (error) {
  const reason = error instanceof ReceiptError ? error.message : error.code === 'EEXIST'
    ? 'Destination exists. Restore to a new filename.' : 'File operation failed. Check local file access, the destination parent, and input paths.';
  console.error('recipient: ' + reason);
  process.exitCode = 1;
}
