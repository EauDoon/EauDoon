import { closeSync, fsyncSync, linkSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, dirname } from 'node:path';
import { loadCatalog, readJson, readJsonWithBytes, errorMessage } from '../lib/catalog.mjs';
import { evidenceLedger, reviewQueue, propose, refresh, decide, evaluate, buildEdition, bytesDigest, verifyEdition, editionDiff } from '../lib/editions.mjs';
import { renderReader } from '../lib/edition-reader.mjs';

const root = new URL('../', import.meta.url);
const file = name => new URL(name, root);
const ledgerFor = date => evidenceLedger(loadCatalog(), readJson(file('public-inventory.json')), date);
const encode = value => JSON.stringify(value, null, 2) + '\n';
const usage = `Usage: node scripts/editions.mjs COMMAND
  ledger AS-OF                         Inspect eligible public claims and source pins
  queue AS-OF                          Triage dated source audits
  propose AS-OF NEW.json [ID ...]      Prepare pending decisions for selected evidence
  decide INPUT.json ID summary|boundary approve|hold NEW.json
  refresh INPUT.json AS-OF NEW.json    Carry forward decisions on unchanged eligible claims
  gate PROPOSAL.json                   Explain blockers; exits 1 when blocked
  build PROPOSAL.json NEW-EDITION.json  Emit an approved edition and its byte digest
  verify EDITION.json RETAINED-DIGEST   Check saved bytes and portable schema
  reader EDITION.json RETAINED-DIGEST NEW.html
  diff BEFORE.json DIGEST AFTER.json DIGEST
  check                                Rebuild and check the committed edition`;

function archive(path, expected) {
  const {data, bytes} = readJsonWithBytes(path);
  return {edition:data, receipt:verifyEdition(data, bytes, expected)};
}

// Stage beside the destination, then publish by an exclusive hard link. A
// failed or competing writer cannot replace a previously complete artifact.
function saveNew(path, text) {
  const bytes = Buffer.byteLength(text);
  if (bytes > 1024 * 1024) throw new Error('Edition output exceeds 1 MiB limit');
  const temp = join(dirname(path), '.edition-' + randomUUID());
  const fd = openSync(temp, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, text);
      fsyncSync(fd);
    } finally { closeSync(fd); }
    linkSync(temp, path);
  } finally { unlinkSync(temp); }
  return {bytes, digest:bytesDigest(text)};
}

function run(args) {
  const [cmd, ...a] = args;
  if (!cmd || cmd === '--help') return usage;
  const arity = {ledger:[1,1],queue:[1,1],propose:[2,1002],decide:[5,5],refresh:[3,3],gate:[1,1],build:[2,2],
    verify:[2,2],reader:[3,3],diff:[4,4],check:[0,0]};
  if (!Object.hasOwn(arity,cmd) || a.length < arity[cmd][0] || a.length > arity[cmd][1]) throw new Error(usage);
  if (cmd === 'diff') return editionDiff(archive(a[0],a[1]).edition,archive(a[2],a[3]).edition);
  if (cmd === 'verify' || cmd === 'reader') {
    const {edition, receipt} = archive(a[0],a[1]);
    return cmd === 'verify' ? receipt : saveNew(a[2],renderReader(edition));
  }
  if (cmd === 'check') {
    const proposal = readJson(file('docs/editions/proposal.json'));
    const edition = buildEdition(ledgerFor(proposal.asOf),proposal);
    const json = encode(edition);
    const digest = bytesDigest(json);
    const retained = readFileSync(file('docs/editions/edition.sha256'),'utf8').trim();
    const receipt = archive(file('docs/editions/edition.json'),retained).receipt;
    if (digest !== retained || readFileSync(file('docs/editions/reader.html'),'utf8') !== renderReader(edition)) throw new Error('Published edition is stale; rebuild after reviewing changes');
    return receipt;
  }
  if (['ledger','queue','propose'].includes(cmd)) {
    const ledger = ledgerFor(a[0]);
    if (cmd === 'ledger') return ledger;
    if (cmd === 'queue') return reviewQueue(ledger);
    return saveNew(a[1],encode(propose(ledger,a.slice(2))));
  }
  const proposal = readJson(a[0]);
  if (cmd === 'refresh') return saveNew(a[2],encode(refresh(ledgerFor(a[1]),proposal)));
  const ledger = ledgerFor(proposal?.asOf);
  if (cmd === 'decide') return saveNew(a[4],encode(decide(ledger,proposal,a[1],a[2],a[3])));
  if (cmd === 'build') return saveNew(a[1],encode(buildEdition(ledger,proposal)));
  const result = evaluate(ledger,proposal);
  if (!result.ready) process.exitCode = 1;
  return result;
}
try {
  const out = run(process.argv.slice(2));
  console.log(typeof out === 'string' ? out : JSON.stringify(out,null,2));
} catch (error) {
  console.error('editions: ' + errorMessage(error));
  process.exitCode = 1;
}
