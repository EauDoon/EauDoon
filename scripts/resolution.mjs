import { isDeepStrictEqual } from 'node:util';
import { readBoundedBytes, errorMessage } from '../lib/catalog.mjs';
import { evidenceSource } from '../lib/evidence-source.mjs';
import { parseJsonBytes } from '../lib/json-input.mjs';
import { bytesDigest, verifyEdition, evidenceLedger, propose, decide, buildEdition } from '../lib/editions.mjs';
import { saveNew } from '../lib/write-artifact.mjs';

const usage = `Usage: node scripts/resolution.mjs [--evidence DIR] COMMAND
  start DRAFT DRAFT-SHA NEW-REVIEW
  decide DRAFT DRAFT-SHA REVIEW REVIEW-SHA PROJECT summary|boundary approve|hold NEW-REVIEW
  combine DRAFT DRAFT-SHA LEFT-REVIEW LEFT-SHA RIGHT-REVIEW RIGHT-SHA NEW-REVIEW
  export DRAFT DRAFT-SHA REVIEW REVIEW-SHA edition|proposal NEW-FILE
Retain each output digest. Review every claim before exporting an edition or proposal.
--evidence DIR reads catalog.json and public-inventory.json from DIR, not the live pair.`;

const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const pin = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

function pinnedJson(path, digest) {
  const bytes = readBoundedBytes(path);
  if (!pin(digest) || bytesDigest(bytes) !== digest) throw new Error('File differs from the retained digest');
  return parseJsonBytes(bytes);
}

function readDraft(path, digest, source) {
  const draft = pinnedJson(path, digest);
  if (!exact(draft, ['schemaVersion', 'kind', 'forkDigest', 'planDigest', 'inventoryDigest', 'ledger'])
    || draft.schemaVersion !== 1 || draft.kind !== 'fork-resolution-draft'
    || !pin(draft.forkDigest) || !pin(draft.planDigest) || !pin(draft.inventoryDigest)
    || !exact(draft.ledger, ['asOf', 'inventoryDate', 'records'])) throw new Error('Invalid resolution draft');

  const ledger = draft.ledger;
  const edition = {schemaVersion: 1, kind: 'public-evidence-edition', ...ledger};
  const bytes = Buffer.from(JSON.stringify(edition));
  verifyEdition(edition, bytes, bytesDigest(bytes));
  const inventory = pinnedJson(source.inventoryFile, draft.inventoryDigest);
  const eligible = evidenceLedger(source.catalog(), inventory, ledger.asOf);
  const publicIds = new Set(eligible.records.map(record => record.id));
  if (eligible.inventoryDate !== ledger.inventoryDate || ledger.records.some(record => !publicIds.has(record.id))) {
    throw new Error('Draft does not match the current eligible public inventory');
  }
  return ledger;
}

function readReview(path, digest, draftDigest, ledger) {
  const review = pinnedJson(path, digest);
  if (!exact(review, ['schemaVersion', 'kind', 'draftDigest', 'proposal'])
    || review.schemaVersion !== 1 || review.kind !== 'fork-resolution-review'
    || review.draftDigest !== draftDigest) throw new Error('Review does not bind this draft');

  // Reconstruct the full review. Only the per-claim operator decisions may differ.
  const expected = propose(ledger);
  for (const [index, row] of expected.reviews.entries()) {
    for (const [part, claim] of row.claims.entries()) {
      const decision = review.proposal?.reviews?.[index]?.claims?.[part]?.decision;
      if (!['pending', 'hold', 'approve'].includes(decision)) throw new Error('Incomplete claim decisions');
      claim.decision = decision;
    }
  }
  if (!isDeepStrictEqual(review.proposal, expected)) throw new Error('Review coverage or evidence differs from this draft');
  return expected;
}

// Both proposals have already been reconstructed against the same ordered draft.
function combineReviews(left, right) {
  const counts = {pending:0, approve:0, hold:0};
  const disagreements = [];
  for (const [i, row] of left.reviews.entries()) {
    for (const [j, claim] of row.claims.entries()) {
      const a = claim.decision, b = right.reviews[i].claims[j].decision;
      if (a !== 'pending' && b !== 'pending' && a !== b) disagreements.push({project:row.id, kind:claim.kind});
      if (a === 'hold' || b === 'hold') claim.decision = 'hold';
      else if (b === 'approve') claim.decision = 'approve';
      counts[claim.decision]++;
    }
  }
  return {counts, disagreements};
}

function run(input) {
  const source = evidenceSource(input);
  const [mode, ...args] = source.args;
  if (!mode || mode === '--help') return usage;
  const counts = {start: 3, decide: 8, combine: 7, export: 6};
  if (!Object.hasOwn(counts, mode) || args.length !== counts[mode]) throw new Error(usage);
  const [draftPath, draftDigest, reviewPath, reviewDigest] = args;
  const ledger = readDraft(draftPath, draftDigest, source);
  let proposal = mode === 'start' ? propose(ledger) : readReview(reviewPath, reviewDigest, draftDigest, ledger);
  if (mode === 'decide') proposal = decide(ledger, proposal, args[4], args[5], args[6]);
  let combination;
  if (mode === 'combine') {
    const right = readReview(args[4], args[5], draftDigest, ledger);
    combination = combineReviews(proposal, right);
  }
  let output = {schemaVersion: 1, kind: 'fork-resolution-review', draftDigest, proposal};
  if (mode === 'export') {
    if (!['edition', 'proposal'].includes(args[4])) throw new Error('Select edition or proposal to export');
    const edition = buildEdition(ledger, proposal);
    output = args[4] === 'edition' ? edition : proposal;
  }
  const written = saveNew(args.at(-1), JSON.stringify(output, null, 2) + '\n');
  return {mode, draftDigest, ...written, projects: ledger.records.length, ...combination};
}

try {
  const result = run(process.argv.slice(2));
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
} catch (error) {
  console.error('resolution: ' + errorMessage(error));
  process.exitCode = 1;
}
