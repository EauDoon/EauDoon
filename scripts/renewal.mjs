import { isDeepStrictEqual } from 'node:util';
import { readJsonWithBytes, readJson, readBoundedBytes, errorMessage } from '../lib/catalog.mjs';
import { analyzeRenewal, inspectPart, decisionTemplate, extractPacket, finishRenewal, verifyRenewal, digestOf, hashBytes, serialize } from '../lib/renewal.mjs';
import { buildEdition, verifyEdition } from '../lib/editions.mjs';
import { saveNew } from '../lib/write-artifact.mjs';

const usage=`Usage: node scripts/renewal.mjs COMMAND
  compare INPUTS NEW-REPORT.json
  inspect INPUTS summary|boundary ZERO-BASED-PART
  decisions REPORT REPORT-SHA NEW-DECISIONS.json
  finish INPUTS REPORT REPORT-SHA DECISIONS NEW-RECEIPT.json
  verify INPUTS RECEIPT RECEIPT-SHA
  extract RECEIPT RECEIPT-SHA NEW-PACKET.json
  check-example

INPUTS are six explicitly supplied local files, in order:
  PINS.json OLD-EDITION OLD-PACKET OLD-README NEW-EDITION NEW-README
PINS.json contains beforeEdition, afterEdition, oldPacket and newSource SHA-256 values and the newBlob Git blob OID.
inspect prints local source context. Reports, decisions, receipts and packets contain digests and line ranges.`;

function pinned(file,expected) {
  const {bytes,data}=readJsonWithBytes(file);
  if (hashBytes(bytes)!==expected) throw new Error('Artifact differs from retained digest');
  return data;
}

function checkExample() {
  const base=new URL('../docs/renewal/',import.meta.url);
  const read=(file)=>readJson(new URL(file,base));
  const bytes=(file)=>readBoundedBytes(new URL(file,base));
  const pins=read('pins.json'),report=read('comparison.json'),decisions=read('decisions.json'),receipt=read('receipt.json');
  const edition=read('edition.json');
  verifyEdition(edition,bytes('edition.json'),pins.afterEdition);
  if (!isDeepStrictEqual(buildEdition(edition,read('proposal.json')),edition))
    throw new Error('Renewed edition does not reproduce from its proposal');
  extractPacket(receipt);
  const before=new URL('../docs/editions/',import.meta.url);
  if (hashBytes(readBoundedBytes(new URL('edition.json',before)))!==pins.beforeEdition
    || hashBytes(readBoundedBytes(new URL('cold-read-passages.json',before)))!==pins.oldPacket
    || hashBytes(bytes('edition.json'))!==pins.afterEdition || report.from.editionDigest!==pins.beforeEdition
    || report.from.packetDigest!==pins.oldPacket || report.to.editionDigest!==pins.afterEdition
    || report.to.source.sha256!==pins.newSource || report.to.source.gitBlob!==pins.newBlob
    || digestOf(report)!==decisions.reportDigest || receipt.analysisDigest!==decisions.reportDigest
    || !isDeepStrictEqual(receipt.decisions,decisions) || !isDeepStrictEqual(receipt.to,report.to)
    || !isDeepStrictEqual(receipt.from,report.from) || !isDeepStrictEqual(receipt.packet,read('cold-read-passages.json'))
    || receipt.packetDigest!==hashBytes(bytes('cold-read-passages.json'))) throw new Error('Renewal example artifacts differ');
  return {consistent:true,project:report.project,packetDigest:receipt.packetDigest};
}

async function run([cmd,...args]) {
  if (!cmd || cmd==='--help') return usage;
  const arity={compare:7,inspect:8,decisions:3,finish:10,verify:8,extract:3,'check-example':0};
  if (!Object.hasOwn(arity,cmd) || args.length!==arity[cmd]) throw new Error(usage);
  if (cmd==='check-example') return checkExample();
  if (cmd==='decisions') return saveNew(args[2],serialize(decisionTemplate(pinned(args[0],args[1]))));
  if (cmd==='extract') {
    const receipt=pinned(args[0],args[1]);
    return saveNew(args[2],serialize(extractPacket(receipt)));
  }
  const input={pins:readJson(args[0]),before:readBoundedBytes(args[1]),oldPacket:readBoundedBytes(args[2]),
    oldSource:readBoundedBytes(args[3]),after:readBoundedBytes(args[4]),newSource:readBoundedBytes(args[5])};
  if (cmd==='inspect') {
    if (!/^(?:0|[1-9][0-9]{0,3})$/.test(args[7])) throw new Error('Invalid part index');
    return inspectPart(input,args[6],Number(args[7]));
  }
  if (cmd==='compare') return saveNew(args[6],serialize(await analyzeRenewal(input)));
  const artifact=pinned(args[6],args[7]);
  if (cmd==='verify') return verifyRenewal(input,artifact);
  const decisions=readJson(args[8]);
  return saveNew(args[9],serialize(await finishRenewal(input,artifact,decisions)));
}

try {
  const result=await run(process.argv.slice(2));
  console.log(typeof result==='string' ? result : serialize(result).trimEnd());
} catch(error) {
  console.error('renewal: '+errorMessage(error));
  process.exitCode=1;
}
