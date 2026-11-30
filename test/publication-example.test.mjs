import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root=new URL('../',import.meta.url);
const index=JSON.parse(readFileSync(new URL('docs/publication/inputs.json',root)));
const read=file=>readFileSync(new URL(file,root));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('published example retains the approved edition, distribution and per-project evidence fingerprints',()=>{
  for (const item of [index.edition,index.proposal,index.reader,index.inventory]) assert.equal(hash(read(item.file)),item.sha256);
  const edition=JSON.parse(read(index.edition.file));
  assert.deepEqual(index.evidence.map(e=>e.project),edition.records.map(r=>r.id));
  for (const [i,row] of index.evidence.entries()) {
    const bytes=read(row.packet);
    assert.equal(hash(bytes),row.packetSha256);
    const packet=JSON.parse(bytes);
    assert.equal(packet.project,row.project);
    assert.equal(packet.editionDigest,index.edition.sha256);
    assert.equal(packet.source.sha256,row.sourceSha256);
    assert.equal(edition.records[i].source.url,row.readme);
  }
});
