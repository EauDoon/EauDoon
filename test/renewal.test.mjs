import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makePassages, checkPassages, splitClaim } from '../lib/passage-core.mjs';
import { analyzeRenewal, decisionTemplate, finishRenewal, inspectPart, verifyRenewal } from '../lib/renewal.mjs';

const id = 'renewal-fixture';
const originalSummary = 'The synthetic fixture has a documented feature.';
const originalBoundary = 'The synthetic fixture has an uncited limitation.';
const oldLines = ['Heading', 'Source line A', 'Source line B', 'Uncited private marker'];
const digest = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
const encode = object => Buffer.from(JSON.stringify(object, null, 2) + '\n');
const file = (lines, eol = '\n') => Buffer.from(lines.join(eol) + eol);
const oid = bytes => digest(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'), bytes]), 'sha1');
const ref = (start, end = start, relation = 'supports') => ({ start, end, relation });
const supported = (...citations) => ({ assessment: 'supported', citations });
const uncited = () => ({ assessment: 'uncited', citations: [] });

function edition(revision, summary, boundary) {
  const source = { revision, url: 'https://github.com/EauDoon/' + id + '/blob/' + revision + '/README.md' };
  return {
    schemaVersion: 1, kind: 'public-evidence-edition', asOf: '2026-11-30', inventoryDate: '2026-11-27',
    records: [{ id, category: 'publishing', tasks: ['review-evidence'], reviewedOn: '2026-11-30', source,
      claims: [
        { kind: 'summary', basis: 'catalog-summary', text: summary, source },
        { kind: 'boundary', basis: 'maintainer-assessment', text: boundary, source },
      ] }],
  };
}

async function fixture(options = {}) {
  const oldSummary = options.oldSummary ?? originalSummary;
  const newSummary = options.newSummary ?? oldSummary;
  const before = encode(edition('a'.repeat(40), oldSummary, originalBoundary));
  const after = encode(edition(options.sameRevision ? 'a'.repeat(40) : 'b'.repeat(40), newSummary, originalBoundary));
  const oldSource = file(options.oldLines ?? oldLines);
  const newSource = file(options.newLines ?? oldLines, options.eol);
  const plan = [{kind: 'summary', parts: options.oldParts ?? [supported(ref(2, 3))]},
    {kind: 'boundary', parts: [uncited()]}];
  const oldPacket = encode(await makePassages(JSON.parse(before), digest(before), id, oldSource, oid(oldSource),
    digest(oldSource), plan, digest));
  const pins = {beforeEdition: digest(before), afterEdition: digest(after), oldPacket: digest(oldPacket),
    newSource: digest(newSource), newBlob: oid(newSource)};
  return {before, after, oldSource, newSource, oldPacket, pins};
}

const summary = report => report.claims.find(c => c.kind === 'summary');
const boundary = report => report.claims.find(c => c.kind === 'boundary');
function decisions(report, overrides = []) {
  const confirmations = report.claims.flatMap(claim => claim.parts
    .filter(part => part.disposition === 'confirm')
    .map(part => ({kind: claim.kind, index: part.index, claimDigest: part.claimDigest, action: 'confirm'})));
  return {reportDigest: digest(encode(report)), reviews: [...confirmations, ...overrides]};
}
const decide = (part, assessment, citations) => ({
  kind: 'summary', index: part.index, claimDigest: part.claimDigest, action: 'replace', assessment, citations,
});

test('unique multiline passage relocates, preserves uncited judgments, and reproduces direct 2.1 capture', async () => {
  const inputs = await fixture({newLines: ['Inserted heading', ...oldLines], eol: '\r\n'});
  const report = await analyzeRenewal(inputs);
  const part = summary(report).parts[0];
  assert.equal(part.claimStatus, 'unchanged');
  assert.equal(part.disposition, 'confirm');
  await assert.rejects(finishRenewal(inputs,report,{reportDigest:digest(encode(report)),reviews:[]}));
  assert.equal(part.references[0].state, 'relocated');
  assert.deepEqual(part.references[0].candidates.map(({start,end}) => [start,end]), [[3,4]]);
  assert.equal(boundary(report).parts[0].assessment, 'uncited');
  const result = await finishRenewal(inputs, report, decisions(report));
  const plan = [{kind:'summary', parts:[supported(ref(3,4))]}, {kind:'boundary', parts:[uncited()]}];
  const expected = await makePassages(JSON.parse(inputs.after), inputs.pins.afterEdition, id, inputs.newSource,
    inputs.pins.newBlob, inputs.pins.newSource, plan, digest);
  assert.deepEqual(result.packet, expected);
  assert.equal(result.packetDigest, digest(encode(expected)));
  const checked = await checkPassages(JSON.parse(inputs.after), inputs.after, result.packet, encode(result.packet),
    result.packetDigest, inputs.newSource, digest);
  assert.deepEqual(checked.claims[0].citations[0].lines, oldLines.slice(1,3));
  const verified = await verifyRenewal(inputs,result);
  assert.equal(verified.verified,true);
  assert.equal(verified.packetDigest,result.packetDigest);
  const altered = structuredClone(result);
  altered.packet.claims[0].parts[0].citations[0].start = 1;
  await assert.rejects(verifyRenewal(inputs,altered));
  const draft = decisionTemplate(report);
  assert.ok(draft.reviews.every(r=>r.action==='pending'));
  await assert.rejects(finishRenewal(inputs,report,draft));
  assert.deepEqual(await analyzeRenewal(inputs), report);
  assert.deepEqual(await finishRenewal(inputs, report, decisions(report)), result);
  for (const artifact of [report, result]) {
    const text = JSON.stringify(artifact);
    for (const hidden of [originalSummary, originalBoundary, ...oldLines.slice(1)]) assert.ok(!text.includes(hidden));
  }
});

test('same editions reproduce the existing 2.1 packet without moving ranges', async () => {
  const inputs = await fixture({sameRevision:true});
  const report = await analyzeRenewal(inputs);
  assert.equal(summary(report).parts[0].references[0].state, 'unchanged');
  assert.equal(summary(report).parts[0].disposition,'carry');
  const {packet,packetDigest} = await finishRenewal(inputs,report,decisions(report));
  assert.deepEqual(encode(packet),inputs.oldPacket);
  assert.equal(packetDigest, inputs.pins.oldPacket);
});

test('overlapping exact matches need a decision even if one remains at the original line', async () => {
  const inputs = await fixture({oldLines:['Echo','Echo','Tail'], newLines:['Echo','Echo','Echo','Tail'],
    oldParts:[supported(ref(1,2))]});
  const report = await analyzeRenewal(inputs);
  const part = summary(report).parts[0];
  assert.equal(part.disposition, 'review');
  assert.equal(part.references[0].state, 'ambiguous');
  assert.deepEqual(part.references[0].candidates.map(({start,end}) => [start,end]), [[1,2],[2,3]]);
  await assert.rejects(finishRenewal(inputs,report,decisions(report)));
  const invalid = {kind:'summary', index:part.index, claimDigest:part.claimDigest, action:'confirm'};
  await assert.rejects(finishRenewal(inputs,report,decisions(report,[invalid])));
  const selected = decide(part,'supported',[ref(2,3)]);
  const {packet} = await finishRenewal(inputs,report,decisions(report,[selected]));
  const cite = packet.claims[0].parts[0].citations[0];
  assert.deepEqual([cite.start,cite.end],[2,3]);
});

test('edited or deleted evidence cannot carry support; explicit uncited or replacement citations recover', async () => {
  const cases = [
    {lines:[oldLines[0],'Edited line A',oldLines[2],oldLines[3]], expected:'edited-between-anchors'},
    {lines:[oldLines[0],oldLines[3]], expected:'missing-between-anchors'},
    {lines:['Unrelated heading'], expected:'not-found'},
  ];
  for (const {lines, expected} of cases) {
    const inputs = await fixture({newLines:lines});
    const report = await analyzeRenewal(inputs);
    const part = summary(report).parts[0];
    assert.equal(part.references[0].state,expected);
    assert.equal(part.references[0].matchCount,0);
    await assert.rejects(finishRenewal(inputs,report,decisions(report)));
    const resolved = decide(part,'uncited',[]);
    const {packet} = await finishRenewal(inputs,report,decisions(report,[resolved]));
    assert.deepEqual(packet.claims[0].parts[0],uncited());
    if (expected === 'edited-between-anchors') {
      const {packet:repaired} = await finishRenewal(inputs,report,decisions(report,[decide(part,'supported',[ref(2)])]));
      assert.equal(repaired.claims[0].parts[0].citations[0].sha256,digest(Buffer.from('Edited line A')));
    }
  }
});

test('moves preserve unique claim identities; rewritten or duplicated claim parts ask for judgment', async () => {
  const first = 'First synthetic assertion.';
  const second = 'Second synthetic assertion.';
  const oldSummary = first + ' ' + second;
  const oldParts = [supported(ref(2)),supported(ref(3))];
  const inputs = await fixture({oldSummary,oldParts,newSummary:second + ' ' + first});
  const moved = await analyzeRenewal(inputs);
  assert.deepEqual(summary(moved).parts.map(p => p.claimStatus),['reordered','reordered']);
  const {packet} = await finishRenewal(inputs,moved,decisions(moved));
  assert.deepEqual(packet.claims[0].parts.map(p => p.citations[0].start),[3,2]);

  for (const [newSummary, expected] of [['An edited assertion.','new-or-edited'],[first+' '+first,'ambiguous']]) {
    const changed = await fixture({oldSummary,oldParts,newSummary});
    const report = await analyzeRenewal(changed);
    assert.equal(summary(report).parts.length,splitClaim(newSummary).length);
    assert.ok(summary(report).parts.every(p => p.disposition === 'review' && p.claimStatus === expected));
    assert.ok(summary(report).removed.length > 0);
    await assert.rejects(finishRenewal(changed,report,decisions(report)));
  }
});

test('pins, review scope and reconstructed report reject stale or altered evidence without disclosing inputs', async () => {
  const inputs = await fixture({newSummary:'An edited assertion.'});
  const report = await analyzeRenewal(inputs);
  const part = summary(report).parts[0];
  const review = decide(part,'uncited',[]);
  const good = decisions(report,[review]);
  for (const key of Object.keys(inputs.pins)) {
    const pins = {...inputs.pins,[key]:'0'.repeat(inputs.pins[key].length)};
    await assert.rejects(analyzeRenewal({...inputs,pins}),e=>!e.message.includes(originalSummary));
  }
  await assert.rejects(analyzeRenewal({...inputs,oldSource:Buffer.from('private source marker')}),
    e=>!e.message.includes('private source marker'));
  const forged = structuredClone(report);
  summary(forged).parts[0].disposition = 'carry';
  await assert.rejects(finishRenewal(inputs,forged,decisions(forged)));
  for (const invalid of [
    {...good,reportDigest:'f'.repeat(64)}, decisions(report,[review,review]),
    decisions(report,[{...review,claimDigest:'0'.repeat(64)}]),
    decisions(report,[{...review,index:1000}]), decisions(report,[{...review,kind:'boundary'}]),
    decisions(report,[{...review,assessment:'supported',citations:[ref(200)]}]),
  ]) await assert.rejects(finishRenewal(inputs,report,invalid));
  const recovered = await finishRenewal(inputs,report,good);
  assert.equal(recovered.analysisDigest,good.reportDigest);
});

test('exact replay preserves the originally selected range even when passages and claim text repeat', async () => {
  const fragment = 'Repeated synthetic claim.';
  const inputs = await fixture({sameRevision:true, oldSummary:fragment+' '+fragment,
    oldParts:[supported(ref(1)),supported(ref(2))], oldLines:['Repeated','Repeated'],newLines:['Repeated','Repeated']});
  const report = await analyzeRenewal(inputs);
  assert.deepEqual(summary(report).parts.map(p=>p.priorIndex),[0,1]);
  const result = await finishRenewal(inputs,report,decisions(report));
  assert.deepEqual(encode(result.packet),inputs.oldPacket);
});

test('many candidates report total ambiguity while limiting the source context opened for inspection', async () => {
  const repeated = 'Repeated evidence line';
  const inputs = await fixture({oldLines:[repeated], newLines:Array(40).fill(repeated),
    oldParts:[supported(ref(1))]});
  const report = await analyzeRenewal(inputs);
  const part = summary(report).parts[0];
  const reference = part.references[0];
  assert.equal(reference.matchCount,40);
  assert.equal(reference.candidates.length,8);
  assert.equal(reference.state,'ambiguous');
  const local = await inspectPart(inputs,'summary',part.index);
  assert.equal(local.claim,originalSummary);
  assert.deepEqual(local.references[0].original.lines,[repeated]);
  assert.equal(local.references[0].candidateContext.length,8);
  await assert.rejects(inspectPart(inputs,'boundary',50));
  const last = decide(part,'supported',[ref(40)]);
  const receipt = await finishRenewal(inputs,report,decisions(report,[last]));
  assert.equal(receipt.packet.claims[0].parts[0].citations[0].start,40);
});

test('one pinned commit cannot identify two distinct README blobs', async () => {
  const inputs = await fixture({sameRevision:true,newLines:['Other content at the same purported commit']});
  await assert.rejects(analyzeRenewal(inputs));
});
