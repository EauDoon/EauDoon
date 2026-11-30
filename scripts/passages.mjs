import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readBoundedBytes, readJson, readJsonWithBytes, errorMessage } from '../lib/catalog.mjs';
import { verifyEdition } from '../lib/editions.mjs';
import { saveNew } from '../lib/write-artifact.mjs';
import { outline, makePassages, checkPassages } from '../lib/passage-core.mjs';

const usage = `Usage: node scripts/passages.mjs COMMAND
  check-index
  outline EDITION EDITION-SHA PROJECT
  plan EDITION EDITION-SHA PROJECT NEW-PLAN.json
  capture EDITION EDITION-SHA PROJECT README BLOB-OID README-SHA PLAN NEW-PACKET.json
  capture-git EDITION EDITION-SHA PROJECT REPOSITORY PLAN NEW-PACKET.json
  verify EDITION EDITION-SHA PACKET PACKET-SHA README
  verify-git EDITION EDITION-SHA PACKET PACKET-SHA REPOSITORY`;
const digest = (bytes, algorithm='SHA-256') => createHash(algorithm).update(bytes).digest('hex');
const json = value => JSON.stringify(value,null,2)+'\n';

function repoSource(repo,revision) {
  // Pure object plumbing. No checkout, path filters, hooks, remote helper,
  // replacement objects, or promisor remote access is needed.
  const run = args => {
    const result = spawnSync('git',['--no-replace-objects','-c','protocol.allow=never','-C',repo,...args],{
      env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0'},
      timeout:5000,maxBuffer:1024*1024+1024,windowsHide:true,
    });
    if (result.status !== 0 || result.error) throw new Error('Pinned Git object unavailable. Supply a complete local checkout or verify the original README file.');
    return result.stdout;
  };
  const row = run(['ls-tree','-z',revision,'--','README.md']).toString('utf8');
  const match = /^(?:100644|100755) blob ([0-9a-f]{40})\tREADME\.md\x00$/u.exec(row);
  if (!match) throw new Error('Pinned tree must contain a regular README blob');
  const oid = match[1];
  const size = Number(run(['cat-file','-s',oid]).toString('ascii'));
  if (!Number.isSafeInteger(size) || size <= 0 || size > 1024*1024) throw new Error('Invalid pinned source size');
  return {oid,bytes:run(['cat-file','blob',oid])};
}

// Reconcile the three shipped packet identities with the verified legacy edition.
// Original source bytes stay with the reviewer; this gate checks distribution metadata.
function checkIndex() {
  const base = new URL('../docs/editions/',import.meta.url);
  const index = readJson(new URL('passage-index.json',base));
  const edition = readJsonWithBytes(new URL('edition.json',base));
  const pin = readBoundedBytes(new URL('edition.sha256',base)).toString('ascii').trim();
  verifyEdition(edition.data,edition.bytes,pin);
  const remaining = new Map(edition.data.records.map(r=>[r.id,r]));
  if (!Array.isArray(index) || index.length !== remaining.size) throw new Error('Incomplete passage index');
  for (const entry of index) {
    const r = remaining.get(entry?.project);
    if (!r || !/^[a-z0-9-]+-passages\.json$/.test(entry.file)) throw new Error('Invalid passage index entry');
    remaining.delete(r.id);
    const {data,bytes} = readJsonWithBytes(new URL(entry.file,base));
    if (digest(bytes) !== entry.packetSha256 || data.editionDigest !== pin || data.kind !== 'edition-passage-review'
      || data.project !== r.id || data.revision !== r.source.revision || entry.readme !== r.source.url
      || JSON.stringify(data.source) !== JSON.stringify(entry.source)) throw new Error('Passage index differs from packet or edition');
  }
  return {indexed:index.length,editionDigest:pin};
}

async function run([cmd,...a]) {
  if (!cmd || cmd === '--help') return usage;
  if (cmd === 'check-index' && a.length === 0) return checkIndex();
  const arity = {outline:3,plan:4,capture:8,'capture-git':6,verify:5,'verify-git':5};
  if (arity[cmd] !== a.length) throw new Error(usage);
  const {data:edition,bytes:editionBytes} = readJsonWithBytes(a[0]);
  verifyEdition(edition,editionBytes,a[1]);
  const verifying = cmd === 'verify' || cmd === 'verify-git';
  const input = verifying ? readJsonWithBytes(a[2]) : undefined;
  if (verifying && digest(input.bytes) !== a[3]) throw new Error('Packet bytes differ from retained digest');
  const id = verifying ? input.data?.project : a[2];
  const claims = outline(edition,id);
  if (cmd === 'outline') return claims;
  if (cmd === 'plan') return saveNew(a[3],json(claims.map(c=>({kind:c.kind,parts:c.parts.map(()=>({assessment:'uncited',citations:[]}))}))));
  const record = edition.records.find(r=>r.id===id);
  const path = a[verifying ? 4 : 3];
  const git = cmd.endsWith('-git');
  const source = git ? repoSource(path,record.source.revision) : {bytes:readBoundedBytes(path)};
  if (verifying) {
    const checked = await checkPassages(edition,editionBytes,input.data,input.bytes,a[3],source.bytes,digest);
    if (git && input.data.source.gitBlob !== source.oid) throw new Error('Source differs from the pinned Git tree');
    return {verified:true,gitTreeVerified:git,project:id,revision:checked.revision,
      claims:checked.claims.map(c=>({kind:c.kind,parts:c.parts.map(({assessment,citations})=>({assessment,
        citations:citations.map(({relation,start,end})=>({relation,start,end}))}))}))};
  }
  const packet = await makePassages(edition,a[1],id,source.bytes,git ? source.oid : a[4],
    git ? digest(source.bytes) : a[5],readJson(a.at(-2)),digest);
  return saveNew(a.at(-1),json(packet));
}
try {
  const result = await run(process.argv.slice(2));
  console.log(typeof result === 'string' ? result : json(result).trimEnd());
} catch(error) {
  console.error('passages: ' + errorMessage(error));
  process.exitCode = 1;
}
