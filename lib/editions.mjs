import { createHash } from 'node:crypto';
import { validate, validDate } from './catalog.mjs';
import { fingerprint } from './identity.mjs';
import { checkInventory } from '../scripts/inventory-check.mjs';

const basis = kind => kind === 'summary' ? 'catalog-summary' : 'maintainer-assessment';
const age = (asOf, date) => (Date.parse(asOf) - Date.parse(date)) / 86400000;
const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const exact = (x, keys) => x && typeof x === 'object' && !Array.isArray(x)
  && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
const sorted = rows => [...rows].sort((a, b) => a.id.localeCompare(b.id, 'en'));
export const bytesDigest = bytes => createHash('sha256').update(bytes).digest('hex');

// Only allowlisted fields from explicitly public, assessed, active owner records
// cross this boundary. Never include inventory reasons or a rejected identifier.
export function evidenceLedger(catalog, inventory, asOf) {
  requireValue(!validate(catalog).length && validDate(asOf), 'Invalid catalog or edition date');
  const publicInventory = checkInventory(catalog, inventory, asOf);
  requireValue(!publicInventory.issues.length && asOf >= catalog.assessedOn, 'Refresh the assessment or public inventory for the edition date');
  const eligible = new Set(inventory.repositories.filter(r => r.public && !r.fork && !r.archived).map(r => r.id.toLowerCase()));
  const records = sorted(catalog.projects.filter(p => !p.fork && eligible.has(p.id.toLowerCase()))).map(p => ({
    id: p.id, category: p.category, tasks: p.tasks, source: {revision: p.source.revision, url: p.source.url},
    reviewedOn: p.lastAudited ?? null,
    claims: ['summary', 'boundary'].map(kind => ({kind, basis:basis(kind), text: p[kind], source: {revision:p.source.revision, url:p.source.url}})),
  }));
  return {asOf, inventoryDate: inventory.retrievedOn, records};
}

function maintenance(record, asOf) {
  if (!record.reviewedOn) return 'missing-audit';
  const days = age(asOf, record.reviewedOn);
  if (days < 0) return 'future-audit';
  if (days > 90) return 'expired-audit';
  if (days > 60) return 'due-soon';
  return 'current';
}
export function reviewQueue(ledger) {
  const order = ['missing-audit', 'future-audit', 'expired-audit', 'due-soon', 'current'];
  return ledger.records.map(r => ({id: r.id, status: maintenance(r, ledger.asOf), reviewedOn: r.reviewedOn,
    dueOn: r.reviewedOn && new Date(Date.parse(r.reviewedOn) + 90 * 86400000).toISOString().slice(0, 10),
    source: r.source.url})).sort((a,b) => order.indexOf(a.status) - order.indexOf(b.status)
      || (a.reviewedOn ?? '').localeCompare(b.reviewedOn ?? '') || a.id.localeCompare(b.id));
}

export function propose(ledger, ids = []) {
  const selected = ids.length ? ids : ledger.records.map(r => r.id);
  const records = ledger.records.filter(r => selected.includes(r.id));
  requireValue(records.length && records.length === selected.length, 'Select distinct eligible public project IDs');
  return {schemaVersion: 1, kind: 'edition-proposal', asOf: ledger.asOf, inventoryDate: ledger.inventoryDate,
    reviews: records.map(({claims, ...context}) => ({id: context.id, claims: claims.map(claim => ({
      kind: claim.kind, evidenceDigest: fingerprint({context, claim}), decision: 'pending',
    }))}))};
}

function validateProposal(proposal) {
  requireValue(exact(proposal, ['schemaVersion','kind','asOf','inventoryDate','reviews'])
    && proposal.schemaVersion === 1 && proposal.kind === 'edition-proposal' && validDate(proposal.asOf)
    && validDate(proposal.inventoryDate) && Array.isArray(proposal.reviews) && proposal.reviews.length > 0
    && proposal.reviews.length <= 1000, 'Invalid proposal');
  for (const row of proposal.reviews) {
    requireValue(exact(row,['id','claims']) && typeof row.id === 'string' && Array.isArray(row.claims)
      && row.claims.length === 2 && row.claims.every((c,i) => exact(c,['kind','evidenceDigest','decision'])
      && c.kind === ['summary','boundary'][i] && hash(c.evidenceDigest) && ['pending','approve','hold'].includes(c.decision)), 'Invalid proposal review');
  }
  requireValue(new Set(proposal.reviews.map(r => r.id)).size === proposal.reviews.length, 'Duplicate project review');
}

export function evaluate(ledger, proposal) {
  validateProposal(proposal);
  requireValue(proposal.asOf === ledger.asOf && proposal.inventoryDate === ledger.inventoryDate, 'Proposal inventory or date changed; regenerate proposal');
  const byId = new Map(ledger.records.map(r => [r.id,r]));
  const results = proposal.reviews.flatMap(review => {
    const record = byId.get(review.id);
    requireValue(record, 'Project no longer eligible; refresh proposal');
    const {claims, ...context} = record;
    return review.claims.map((item,i) => {
      const reasons = [];
      if (item.evidenceDigest !== fingerprint({context, claim:claims[i]})) reasons.push('evidence-changed');
      if (item.decision !== 'approve') reasons.push(item.decision);
      const status = maintenance(record, ledger.asOf);
      if (!['current','due-soon'].includes(status)) reasons.push(status);
      return {id:record.id, kind:item.kind, reasons};
    });
  });
  return {ready: results.every(r => !r.reasons.length), results};
}

export function refresh(ledger, old) {
  validateProposal(old);
  const byId = new Map(old.reviews.map(r => [r.id, r]));
  const ids = ledger.records.filter(r => byId.has(r.id)).map(r => r.id);
  requireValue(ids.length, 'No selected public evidence remains');
  const proposal = propose(ledger,ids);
  for (const review of proposal.reviews) {
    for (const [i, item] of review.claims.entries()) {
      const previous = byId.get(review.id).claims[i];
      if (item.evidenceDigest === previous.evidenceDigest) item.decision = previous.decision;
    }
  }
  return proposal;
}

export function decide(ledger, proposal, id, kind, decision) {
  const gate = evaluate(ledger, proposal);
  const row = gate.results.find(r => r.id === id && r.kind === kind);
  requireValue(row && ['approve','hold'].includes(decision), 'Select a proposed claim and approve or hold');
  requireValue(!row.reasons.includes('evidence-changed'), 'Evidence changed; refresh and inspect before deciding');
  return {...proposal, reviews: proposal.reviews.map(r => r.id === id
    ? {...r, claims:r.claims.map(c => c.kind === kind ? {...c,decision} : c)} : r)};
}

export function buildEdition(ledger, proposal) {
  requireValue(evaluate(ledger, proposal).ready, 'Publication gate blocked; inspect gate results');
  const ids = new Set(proposal.reviews.map(r => r.id));
  return {schemaVersion: 1, kind: 'public-evidence-edition', asOf: ledger.asOf, inventoryDate: ledger.inventoryDate,
    records: ledger.records.filter(r => ids.has(r.id))};
}

export function verifyEdition(edition, bytes, expected) {
  requireValue(hash(expected) && bytesDigest(bytes) === expected, 'Retained edition digest does not match');
  requireValue(exact(edition,['schemaVersion','kind','asOf','inventoryDate','records'])
    && edition.schemaVersion === 1 && edition.kind === 'public-evidence-edition'
    && validDate(edition.asOf) && validDate(edition.inventoryDate)
    && age(edition.asOf, edition.inventoryDate) >= 0 && age(edition.asOf, edition.inventoryDate) <= 45
    && Array.isArray(edition.records) && edition.records.length > 0 && edition.records.length <= 1000, 'Invalid edition');
  // Reuse the catalog's pinned-link, public text, id and classification rules.
  const projects = edition.records.map(r => {
    requireValue(exact(r,['id','category','tasks','source','reviewedOn','claims']) && validDate(r.reviewedOn)
      && ['current','due-soon'].includes(maintenance(r,edition.asOf)) && Array.isArray(r.claims) && r.claims.length === 2
      && r.claims.every((c,i) => exact(c,['kind','basis','text','source']) && c.basis === basis(c.kind) && fingerprint(c.source) === fingerprint(r.source) && c.kind === ['summary','boundary'][i]), 'Invalid edition evidence');
    return {id:r.id, repository:'https://github.com/EauDoon/' + r.id, summary:r.claims[0].text, boundary:r.claims[1].text,
      category:r.category, tasks:r.tasks, source:r.source, lastAudited:r.reviewedOn, fork:false, privacy:'public-content', runtimes:['markdown']};
  });
  requireValue(!validate({schemaVersion:1, assessedOn:edition.asOf, assessment:'Archived edition', projects}).length, 'Invalid edition records');
  return {verified:true, digest:expected, projects:projects.length};
}

export function editionDiff(before, after) {
  const old = new Map(before.records.map(r => [r.id,r]));
  const next = new Map(after.records.map(r => [r.id,r]));
  return {from:before.asOf,to:after.asOf,added:[...next.keys()].filter(id => !old.has(id)),
    withdrawn:[...old.keys()].filter(id => !next.has(id)), changed:after.records.filter(r => old.has(r.id)).flatMap(r => {
      const previous = old.get(r.id);
      const fields = ['source','reviewedOn','tasks','category'].filter(k => fingerprint(previous[k]) !== fingerprint(r[k]));
      for (const [i,c] of r.claims.entries()) if (previous.claims[i].text !== c.text) fields.push(c.kind);
      return fields.length ? [{id:r.id, fields, from:previous.source.url, to:r.source.url}] : [];
    })};
}
