import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash, webcrypto } from 'node:crypto';

const page = readFileSync(new URL('../docs/passage-review.html', import.meta.url), 'utf8');
const script = /<script>([\s\S]*?)<\/script>/.exec(page)[1];
const hash = (value, encoding = 'hex') => createHash('sha256').update(value).digest(encoding);

test('checked-in passage reader is reproducible and permits only the generated script and style', () => {
  const generator = fileURLToPath(new URL('../scripts/passage-reader.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [generator, '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const style = /<style>([\s\S]*?)<\/style>/.exec(page)[1];
  assert.ok(page.includes("script-src 'sha256-" + hash(script, 'base64') + "'"));
  assert.ok(page.includes("style-src 'sha256-" + hash(style, 'base64') + "'"));
  assert.ok(page.includes("default-src 'none'"));
  assert.doesNotMatch(page, /<script[^>]+src=|\bfetch\(|\blocalStorage\b|innerHTML|import \{/);
  assert.equal(spawnSync(process.execPath, [generator, '--wrong']).status, 1);
});

class Element {
  constructor(tag) {
    this.tag = tag;
    this.value = '';
    this.files = [];
    this.children = [];
    this.textContent = '';
    this.events = {};
  }
  addEventListener(name, fn) { this.events[name] = fn; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  all(tag) {
    return this.children.flatMap(child => [...(child.tag === tag ? [child] : []), ...child.all(tag)]);
  }
}
function view() {
  const nodes = new Map();
  const document = {
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, new Element(id));
      return nodes.get(id);
    },
    createElement: tag => new Element(tag),
    createDocumentFragment: () => new Element('fragment'),
  };
  const context = vm.createContext({ document, TextEncoder, TextDecoder, crypto:webcrypto });
  vm.runInContext(script, context);
  const get = document.getElementById;
  const submit = () => get('review').events.submit({ preventDefault() {} });
  const supply = (id, value) => {
    const bytes = new TextEncoder().encode(value);
    get(id + '-file').files = [{ size:bytes.length, arrayBuffer:async () => bytes.buffer }];
    return hash(bytes);
  };
  return { context, get, submit, supply };
}

test('each source line remains literal text within the assessment of its own claim part', () => {
  const {context, get} = view();
  const text = '<example data-note="marker">example & boundary</example>';
  context.report = {project:'demo', revision:'a'.repeat(40), claims:[{
    basis:'catalog-summary', text:'One composite statement.',
    parts:[
      {text:'The documented limit.',assessment:'supported',citations:[{relation:'supports',start:8,end:8,lines:[text]}]},
      {text:'A qualified statement.',assessment:'partial',citations:[{relation:'limits',start:11,end:11,lines:['Context required.']}]},
      {text:'An assumption.',assessment:'uncited',citations:[]},
    ],
  }]};
  vm.runInContext('present(report)', context);
  const results = get('results');
  assert.deepEqual(results.all('h4').map(e => e.textContent), ['Supported','Partial support','Uncited']);
  assert.deepEqual(results.all('p').slice(-3).map(e => e.textContent), ['The documented limit.','A qualified statement.','An assumption.']);
  assert.deepEqual(results.all('ol').map(e => e.start), [8,11]);
  assert.deepEqual(results.all('li').map(e => e.textContent), [text,'Context required.']);
  assert.equal(results.all('example').length, 0);
});

test('file changes, bad pins, ambiguous JSON and oversized inputs clear all displayed evidence', async () => {
  const {get, submit, supply} = view();
  const reset = () => get('results').append(new Element('old-review'));
  const fail = async message => {
    reset();
    await submit();
    assert.match(get('status').textContent, message);
    assert.equal(get('results').children.length, 0);
  };
  await fail(/retained 64-character packet/);
  get('packet-pin').value = 'a'.repeat(64);
  await fail(/Choose an edition/);
  supply('edition', '{"ok":true}');
  supply('source', 'Original public source.');
  const pin = supply('packet', '{"name":"WITHHELD-MARKER","name":0}');
  await fail(/Packet digest mismatch/);
  get('packet-pin').value = pin;
  get('edition-pin').value = 'b'.repeat(64);
  await fail(/Edition digest mismatch/);
  get('edition-pin').value = '';
  await fail(/unique fields/);
  assert.doesNotMatch(get('status').textContent, /WITHHELD-MARKER/);
  get('source-file').files[0].size = 1024 * 1024 + 1;
  await fail(/one MiB/);
  reset();
  get('review').events.input();
  assert.equal(get('results').children.length, 0);
  assert.equal(get('status').textContent, '');
});

test('work finishing after a new file selection cannot restore the previous result or error', async () => {
  const {get, submit, supply} = view();
  supply('edition', '{}');
  get('packet-pin').value = supply('packet','{}');
  let release;
  get('source-file').files = [{size:1, arrayBuffer:() => new Promise(resolve => { release = resolve; })}];
  const pending = submit();
  assert.match(get('status').textContent, /Verifying/);
  get('review').events.change();
  release(new Uint8Array([65]).buffer);
  await pending;
  assert.equal(get('results').children.length, 0);
  assert.equal(get('status').textContent, '');
});

test('an intact source opens bounded cited lines and recovering its bytes restores the same reader', async () => {
  const {get, submit, supply} = view();
  const id = 'reader-fixture';
  const revision = 'a'.repeat(40);
  const source = {revision, url:`https://github.com/EauDoon/${id}/blob/${revision}/README.md`};
  const excerpt = '<sample>Literal source text.</sample>';
  const raw = excerpt + '\nExtra paragraph.\n';
  const asOf = '2026-11-30';
  const edition = {schemaVersion:1, kind:'public-evidence-edition', asOf, inventoryDate:asOf, records:[{
    id, category:'publishing', reviewedOn:asOf, tasks:['publish-profile'], source,
    claims:[{kind:'summary',basis:'catalog-summary',text:'The source contains a sample.',source},
      {kind:'boundary',basis:'maintainer-assessment',text:'A future use is uncertain.',source}],
  }]};
  const editionDigest = supply('edition', JSON.stringify(edition));
  const content = Buffer.from(raw);
  const gitBlob = createHash('sha1').update(Buffer.from('blob ' + content.length + '\0')).update(content).digest('hex');
  const packet = {schemaVersion:1, kind:'edition-passage-review', project:id, editionDigest, revision,
    source:{gitBlob,sha256:hash(raw),bytes:content.length},
    claims:[{kind:'summary',parts:[{assessment:'supported',citations:[{relation:'supports',start:1,end:1,sha256:hash(excerpt)}]}]},
      {kind:'boundary',parts:[{assessment:'uncited',citations:[]}]}]};
  get('packet-pin').value = supply('packet', JSON.stringify(packet));
  supply('source', raw);
  await submit();
  assert.match(get('status').textContent, /Verified the packet/);
  assert.deepEqual(get('results').all('li').map(e => e.textContent), [excerpt]);
  assert.deepEqual(get('results').all('section').map(section => section.all('li').length), [1,0]);
  assert.equal(get('results').all('sample').length, 0);
  supply('source', raw + 'Changed');
  await submit();
  assert.match(get('status').textContent, /Verification failed/);
  assert.equal(get('results').children.length, 0);
  supply('source', raw);
  get('edition-pin').value = editionDigest.toUpperCase();
  await submit();
  assert.match(get('status').textContent, /Verified the packet/);
  assert.deepEqual(get('results').all('li').map(e => e.textContent), [excerpt]);
});
