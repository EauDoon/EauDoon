// Copy this file to the recipient machine. It uses only the Node standard library.
// inspect, verify and restore do not invoke Git or interpret the embedded HTML.
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { closeSync, constants, fstatSync, fsyncSync, linkSync, openSync, readSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MiB = 1024 * 1024;
const usage = `Usage: node recipient.mjs COMMAND
  inspect BUNDLE PIN
  restore BUNDLE PIN NEW.html
  verify BUNDLE PIN READER
  audit BUNDLE PIN READER PROJECT REPOSITORY [PROJECT REPOSITORY ...]
PIN is the separately retained SHA-256 of the entire bundle.
audit requires a complete local Git repository for every listed project.`;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const oid = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9.-]{0,79}$/.test(value);
const byteCount = value => Number.isSafeInteger(value) && value >= 1 && value <= MiB;

class ReceiptError extends Error {}
function requireValue(ok, message) {
  if (!ok) throw new ReceiptError(message);
}
function exact(object, keys) {
  return object !== null && typeof object === 'object' && !Array.isArray(object)
    && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
}

function readBounded(path, limit) {
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    requireValue(info.isFile() && info.size > 0 && info.size <= limit, 'Choose a nonempty regular file within the documented size limit.');
    const buffer = Buffer.allocUnsafe(info.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const count = readSync(fd, buffer, length, buffer.length - length, null);
      if (!count) break;
      length += count;
    }
    requireValue(length === info.size, 'The file changed during reading. Use a complete, stable copy.');
    return buffer.subarray(0,length);
  } finally { closeSync(fd); }
}

function parseBundle(bytes) {
  let text, document;
  try {
    text = new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(bytes);
    document = JSON.parse(text);
  } catch { throw new ReceiptError('Invalid bundle JSON. Obtain the original UTF-8 bundle.'); }
  // JSON.parse validates the grammar first. Scan the validated quoted tokens
  // separately so that escaped spellings of the same key cannot mask a field.
  const stack = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\],]/g)) {
    const token = match[0];
    if (token === '{') stack.push({keys:new Set(),expectsKey:true});
    else if (token === '[') stack.push({});
    else if (token === '}' || token === ']') stack.pop();
    else if (token === ',') {
      if (stack.at(-1)?.keys) stack.at(-1).expectsKey = true;
    } else if (stack.at(-1)?.expectsKey) {
      const name = JSON.parse(token);
      const top = stack.at(-1);
      requireValue(!top.keys.has(name), 'Duplicate JSON field. Obtain the original bundle.');
      top.keys.add(name);
      top.expectsKey = false;
    }
    requireValue(stack.length <= 64, 'Bundle JSON exceeds the nesting limit.');
  }
  return document;
}

function utf8Text(bytes, message) {
  let text;
  try { text = new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
  catch { throw new ReceiptError(message); }
  requireValue(!/[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text) && !/\r(?!\n)/u.test(text), message);
  return text;
}

function unpack(path, pin) {
  requireValue(hash(pin), 'Supply the separately retained 64-character bundle SHA-256.');
  const bytes = readBounded(path, 8 * MiB);
  requireValue(sha256(bytes) === pin, 'Bundle digest mismatch. Check the original bundle and independently retained pin.');
  const data = parseBundle(bytes);
  requireValue(exact(data,['schemaVersion','kind','editionDigest','proposalDigest','inventoryDigest','reader','projects'])
    && data.schemaVersion === 1 && data.kind === 'publication-handoff'
    && [data.editionDigest,data.proposalDigest,data.inventoryDigest].every(hash), 'Invalid handoff manifest or publication digests.');
  const r = data.reader;
  requireValue(exact(r,['encoding','sha256','bytes','data']) && r.encoding === 'base64' && hash(r.sha256)
    && byteCount(r.bytes) && typeof r.data === 'string' && r.data.length === 4 * Math.ceil(r.bytes / 3),
  'Invalid embedded reader metadata. Obtain a complete handoff bundle.');
  const html = Buffer.from(r.data,'base64');
  requireValue(html.length === r.bytes && html.toString('base64') === r.data && sha256(html) === r.sha256,
    'Embedded reader identity mismatch. Obtain the original bundle.');
  utf8Text(html,'Embedded reader must be UTF-8 text without control characters.');
  requireValue(Array.isArray(data.projects) && data.projects.length >= 1 && data.projects.length <= 1000, 'Invalid project manifest.');
  const ids = new Set();
  for (const project of data.projects) {
    requireValue(exact(project,['id','revision','gitBlob','sourceDigest','sourceBytes','packetDigest','passages'])
      && safeId(project.id) && !ids.has(project.id.toLowerCase()) && oid(project.revision) && oid(project.gitBlob)
      && hash(project.sourceDigest) && byteCount(project.sourceBytes) && hash(project.packetDigest)
      && Array.isArray(project.passages) && project.passages.length >= 1, 'Invalid or duplicate project manifest.');
    ids.add(project.id.toLowerCase());
    const seen = new Set();
    for (const range of project.passages) {
      requireValue(exact(range,['start','end','sha256']) && Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end)
        && range.start >= 1 && range.end >= range.start && range.end - range.start < 48 && hash(range.sha256),
      'Invalid passage manifest. Check the original handoff.');
      const key = range.start + ':' + range.end;
      requireValue(!seen.has(key), 'Duplicate project passage range.');
      seen.add(key);
    }
  }
  return {data,html};
}

function restore(path, html) {
  const tmp = join(dirname(path), '.recipient-' + randomUUID());
  const fd = openSync(tmp,'wx',0o600);
  try {
    try { writeFileSync(fd,html); fsyncSync(fd); }
    finally { closeSync(fd); }
    linkSync(tmp,path);
  } finally { unlinkSync(tmp); }
}

const missingGit = 'Git evidence unavailable. Supply a complete local clone containing the exact commit, tree and README blob.';
function git(repo,args) {
  // Ignore inherited Git selectors, config injection and object replacements.
  // Use raw object plumbing only. Disable pagers, transports and lazy fetching.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(path|systemroot|windir|systemdrive|pathext)$/i.test(k)));
  // Git for Windows recognizes /dev/null here, including when launched by Node.
  Object.assign(env,{GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_NO_LAZY_FETCH:'1',
    GIT_ALLOW_PROTOCOL:'',GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0',LC_ALL:'C'});
  const proc = spawnSync('git',['--no-pager','--no-replace-objects','-c','protocol.allow=never','-c','core.fsmonitor=false',
    '-C',repo,...args],{env,windowsHide:true,timeout:5000,maxBuffer:MiB + 1024});
  requireValue(!proc.error && proc.status === 0, missingGit);
  return proc.stdout;
}

function auditProject(project, repository) {
  const repo = resolve(repository);
  requireValue(git(repo,['rev-parse','--show-prefix']).toString().trim() === '', 'Select the root of the local repository or its bare Git directory.');
  requireValue(git(repo,['cat-file','-t',project.revision]).toString().trim() === 'commit', 'Revision must identify a Git commit. Check the original handoff and clone.');
  const row = git(repo,['ls-tree','-z',project.revision,'--','README.md']).toString('utf8');
  const entry = /^(?:100644|100755) blob ([a-f0-9]{40})\tREADME\.md\0$/.exec(row);
  requireValue(entry && entry[1] === project.gitBlob, 'The pinned commit has a different README entry. Check the project mapping and original handoff.');
  const size = git(repo,['cat-file','-s',entry[1]]).toString().trim();
  requireValue(size === String(project.sourceBytes), 'README size mismatch. Check the local object store.');
  const raw = git(repo,['cat-file','blob',entry[1]]);
  const blob = createHash('sha1').update('blob ' + raw.length + '\0').update(raw).digest('hex');
  requireValue(raw.length === project.sourceBytes && blob === entry[1] && sha256(raw) === project.sourceDigest,
    'README byte identity mismatch. Recover the original commit and blob.');
  const lines = utf8Text(raw,'README must be UTF-8 text with LF or CRLF lines.').split(/\r?\n/u);
  if (lines.at(-1) === '') lines.pop();
  let total = 0;
  for (const range of project.passages) {
    requireValue(range.end <= lines.length, 'Cited range is outside the pinned README. Recover the original handoff.');
    const excerpt = Buffer.from(lines.slice(range.start - 1,range.end).join('\n'),'utf8');
    total += excerpt.length;
    requireValue(excerpt.length > 0 && excerpt.length <= 16384 && total <= 65536 && sha256(excerpt) === range.sha256,
      'Passage bytes differ from the manifest. Check the original handoff and pinned source.');
  }
}

function run([mode,...args]) {
  if (!mode || mode === '--help') return usage;
  const arity = {inspect:2,restore:3,verify:3};
  const isAudit = mode === 'audit';
  requireValue(isAudit ? args.length >= 5 && args.length % 2 === 1 : Object.hasOwn(arity,mode) && args.length === arity[mode], usage);
  const [file,pin,path,...bindings] = args;
  const {data,html} = unpack(file,pin);
  const result = {mode,bundleDigest:pin,readerDigest:data.reader.sha256,readerBytes:html.length,
    projects:data.projects.length,passages:data.projects.reduce((n,p)=>n+p.passages.length,0),sourceAudit:'not-run'};
  if (mode === 'inspect') return {...result,editionDigest:data.editionDigest,proposalDigest:data.proposalDigest,inventoryDigest:data.inventoryDigest,
    requirements:data.projects.map(({id,revision,gitBlob,sourceDigest,sourceBytes,packetDigest,passages}) =>
      ({id,revision,gitBlob,sourceDigest,sourceBytes,packetDigest,passages:passages.length}))};
  if (mode === 'restore') { restore(path,html); return {...result,restored:true}; }
  requireValue(readBounded(path,MiB).equals(html), 'Reader bytes differ. Restore a new reader from the verified bundle.');
  if (mode === 'verify') return {...result,readerVerified:true};
  const repos = new Map();
  for (let i=0;i<bindings.length;i+=2) {
    const [id,repo] = bindings.slice(i,i+2);
    requireValue(safeId(id) && repo && !repos.has(id), 'Supply exactly one local repository per project shown by inspect.');
    repos.set(id,repo);
  }
  requireValue(repos.size === data.projects.length && data.projects.every(p=>repos.has(p.id)),
    'Project mapping is incomplete or unexpected. Use inspect and supply every listed project exactly once.');
  for (const p of data.projects) auditProject(p,repos.get(p.id));
  return {...result,readerVerified:true,sourceAudit:'verified'};
}

try {
  const result = run(process.argv.slice(2));
  console.log(typeof result === 'string' ? result : JSON.stringify(result,null,2));
} catch (error) {
  const reason = error instanceof ReceiptError ? error.message : error.code === 'EEXIST'
    ? 'Destination exists. Restore to a new filename.' : 'File operation failed. Check local file access, the destination parent, and input paths.';
  console.error('recipient: ' + reason);
  process.exitCode = 1;
}
