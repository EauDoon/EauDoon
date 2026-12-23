import { readBoundedBytes, errorMessage } from '../lib/catalog.mjs';
import { evidenceSource } from '../lib/evidence-source.mjs';
import { saveNew } from '../lib/write-artifact.mjs';
import { hashBytes } from '../lib/renewal.mjs';
import { assessPublication } from '../lib/publication.mjs';
import { renderPublication } from '../lib/publication-reader.mjs';

const usage=`Usage: node scripts/publication.mjs [--evidence DIR] COMMAND
  check EDITION EDITION-SHA PROPOSAL PROPOSAL-SHA [PACKET PACKET-SHA README ...]
  build EDITION EDITION-SHA PROPOSAL PROPOSAL-SHA NEW.html [PACKET PACKET-SHA README ...]
  handoff EDITION EDITION-SHA PROPOSAL PROPOSAL-SHA NEW-HANDOFF.json [PACKET PACKET-SHA README ...]
  verify EDITION EDITION-SHA PROPOSAL PROPOSAL-SHA SAVED.html [PACKET PACKET-SHA README ...]
Use one explicit packet, retained digest and original source per edition record.
Every factual summary part needs supporting evidence. Maintainer assessments keep their recorded coverage.
--evidence DIR reads catalog.json and public-inventory.json from DIR, not the live pair.`;

function* readEvidence(args) {
  for (let i=0;i<args.length;i+=3) {
    yield {packetBytes:readBoundedBytes(args[i]),packetDigest:args[i+1],sourceBytes:readBoundedBytes(args[i+2])};
  }
}

async function run(input) {
  const source=evidenceSource(input);
  const [cmd,...args]=source.args;
  if (!cmd || cmd==='--help') return usage;
  const start=cmd==='check' ? 4 : 5;
  if (!['check','build','verify','handoff'].includes(cmd) || args.length<start || (args.length-start)%3!==0) throw new Error(usage);
  const assessment=await assessPublication({
    editionBytes:readBoundedBytes(args[0]),editionDigest:args[1],proposalBytes:readBoundedBytes(args[2]),proposalDigest:args[3],
    catalog:source.catalog(),inventoryBytes:readBoundedBytes(source.inventoryFile),
  },readEvidence(args.slice(start)));
  if (!assessment.ready) {
    process.exitCode=1;
    return assessment;
  }
  const data=assessment.publication;
  const html=renderPublication(data);
  const expected=Buffer.from(html,'utf8');
  if (expected.length>1024*1024) throw new Error('Verified publication exceeds 1 MiB limit');
  if (cmd==='handoff') {
    const {editionDigest,proposalDigest,inventoryDigest}=data;
    const projects=data.projects.map(({id,revision,gitBlob,sourceDigest,sourceBytes,packetDigest,claims})=>{
      // A source range can support several claim parts. Preserve one digest per range.
      const ranges=new Map();
      for (const claim of claims) for (const part of claim.parts) for (const {start,end,sha256} of part.citations) {
        ranges.set(start+':'+end,{start,end,sha256});
      }
      const passages=[...ranges.values()].sort((a,b)=>a.start-b.start || a.end-b.end);
      return {id,revision,gitBlob,sourceDigest,sourceBytes,packetDigest,passages};
    });
    const reader={encoding:'base64',sha256:hashBytes(expected),bytes:expected.length,data:expected.toString('base64')};
    const bundle={schemaVersion:1,kind:'publication-handoff',editionDigest,proposalDigest,inventoryDigest,reader,projects};
    const written=saveNew(args[4],JSON.stringify(bundle,null,2)+'\n',8);
    return {ready:true,bundleDigest:written.digest,bundleBytes:written.bytes,readerDigest:reader.sha256,projects:projects.length};
  }
  if (cmd==='build') saveNew(args[4],html);
  if (cmd==='verify' && !readBoundedBytes(args[4]).equals(expected)) throw new Error('Saved reader differs from the reconstructed publication');
  const count={supported:0,partial:0,uncited:0};
  for (const project of data.projects) for (const claim of project.claims) for (const part of claim.parts) count[part.assessment]++;
  return {ready:true,projects:data.projects.length,assessments:count,editionDigest:data.editionDigest,proposalDigest:data.proposalDigest,
    inventoryDigest:data.inventoryDigest,readerDigest:hashBytes(expected)};
}

try {
  const result=await run(process.argv.slice(2));
  console.log(typeof result==='string' ? result : JSON.stringify(result,null,2));
} catch (error) {
  console.error('publication: '+errorMessage(error));
  process.exitCode=1;
}
