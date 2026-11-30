import { readBoundedBytes, loadCatalog, errorMessage } from '../lib/catalog.mjs';
import { saveNew } from '../lib/write-artifact.mjs';
import { hashBytes } from '../lib/renewal.mjs';
import { assessPublication } from '../lib/publication.mjs';
import { renderPublication } from '../lib/publication-reader.mjs';

const usage=`Usage: node scripts/publication.mjs COMMAND
  check EDITION EDITION-SHA PROPOSAL PROPOSAL-SHA [PACKET PACKET-SHA README ...]
  build EDITION EDITION-SHA PROPOSAL PROPOSAL-SHA NEW.html [PACKET PACKET-SHA README ...]
  verify EDITION EDITION-SHA PROPOSAL PROPOSAL-SHA SAVED.html [PACKET PACKET-SHA README ...]
Use one explicit packet, retained digest and original source per edition record.
Every factual summary part needs supporting evidence. Maintainer assessments keep their recorded coverage.`;

function* readEvidence(args) {
  for (let i=0;i<args.length;i+=3) {
    yield {packetBytes:readBoundedBytes(args[i]),packetDigest:args[i+1],sourceBytes:readBoundedBytes(args[i+2])};
  }
}

async function run([cmd,...args]) {
  if (!cmd || cmd==='--help') return usage;
  const start=cmd==='check' ? 4 : 5;
  if (!['check','build','verify'].includes(cmd) || args.length<start || (args.length-start)%3!==0) throw new Error(usage);
  const assessment=await assessPublication({
    editionBytes:readBoundedBytes(args[0]),editionDigest:args[1],proposalBytes:readBoundedBytes(args[2]),proposalDigest:args[3],
    catalog:loadCatalog(),inventoryBytes:readBoundedBytes(new URL('../public-inventory.json',import.meta.url)),
  },readEvidence(args.slice(start)));
  if (!assessment.ready) {
    process.exitCode=1;
    return assessment;
  }
  const data=assessment.publication;
  const html=renderPublication(data);
  const expected=Buffer.from(html,'utf8');
  if (expected.length>1024*1024) throw new Error('Verified publication exceeds 1 MiB limit');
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
