// encoding: utf-8, LF, no BOM
import { parseJsonBytes } from './json-input.mjs';
import { openSync, fstatSync, readSync, closeSync, constants } from 'node:fs';

export const vocab = Object.freeze({
  category: ['action-systems', 'agent-workflows', 'decision-methods', 'discovery', 'publishing', 'research'],
  runtimes: ['assistant', 'browser', 'markdown', 'node', 'python'],
  privacy: ['configuration-dependent', 'local-after-setup', 'provider-dependent', 'public-content'],
  // What a visitor gets at a project's live address: the working tool, a demo
  // on sample or recorded data, or a page that explains it.
  live: ['demo', 'explainer', 'tool'],
});
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
const exactWithOptional = (x, keys, optional) => {
  if (!plain(x)) return false;
  const allKeys = [...keys, ...optional];
  for (const k of Object.keys(x)) if (!allKeys.includes(k)) return false;
  for (const k of keys) if (!Object.hasOwn(x, k)) return false;
  return true;
};
const safeText = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 1000 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>|]/u.test(x);
const slug = x => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(x);
const list = (x, allowed) => Array.isArray(x) && x.length > 0 && x.length <= 20 && new Set(x.map(v => typeof v === 'string' ? v.toLowerCase() : v)).size === x.length && x.every(v => allowed ? allowed.includes(v) : slug(v));
// A live page is an HTTPS address on one of the two hosts the projects publish
// to, without credentials, port, query or fragment. A GitHub Pages address must
// sit under the project's own path, so one entry cannot point at another.
function liveUrl(value, id) {
  if (typeof value !== 'string' || value.length > 200 || !/^https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9._/-]*)?$/.test(value)) return false;
  const { hostname, pathname, href } = new URL(value);
  if (href !== value && href !== `${value}/`) return false;
  if (hostname === 'eaudoon.github.io') return pathname.startsWith(`/${id}/`);
  return /^[a-z0-9-]+\.vercel\.app$/.test(hostname);
}
const live = (value, id) => exact(value, ['url', 'kind']) && vocab.live.includes(value.kind) && liveUrl(value.url, id);
const intList = x => Array.isArray(x) && x.length > 0 && x.length <= 20 && new Set(x).size === x.length && x.every(v => Number.isInteger(v) && v >= 1 && v <= 99);


export const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Dates are stored as YYYY-MM-DD and shown to readers as 05 Jan 2027.
export const displayDate = value => { const [y, m, d] = value.split('-'); return `${d} ${months[m - 1]} ${y}`; };

export function validate(catalog) {
  const errors = [];
  if (!exactWithOptional(catalog, ['schemaVersion', 'assessedOn', 'assessment', 'projects'], ['portfolioWavesCompleted'])) return ['Invalid catalog fields'];
  if (catalog.schemaVersion !== 1) errors.push('Unsupported schemaVersion');
  if (!validDate(catalog.assessedOn)) errors.push('Invalid assessedOn date');
  if (!safeText(catalog.assessment)) errors.push('Invalid assessment');
  if (Object.hasOwn(catalog, 'portfolioWavesCompleted') && !intList(catalog.portfolioWavesCompleted)) errors.push('Invalid portfolioWavesCompleted');
  if (!Array.isArray(catalog.projects) || catalog.projects.length > 1000 || catalog.projects.length === 0) return [...errors, 'Invalid projects'];
  const seen = new Set();
  for (const [index, p] of catalog.projects.entries()) {
    const prefix = `projects[${index}]`;
    if (!exactWithOptional(p, ['id', 'repository', 'summary', 'category', 'runtimes', 'privacy', 'tasks', 'boundary', 'fork', 'source'], ['name', 'license', 'live', 'wavesTouched', 'lastAudited'])) { errors.push(`${prefix}: invalid fields`); continue; }
    if (!slug(p.id) || seen.has(String(p.id).toLowerCase())) errors.push(`${prefix}: invalid or duplicate id`);
    seen.add(String(p.id).toLowerCase());
    if (p.repository !== `https://github.com/EauDoon/${p.id}`) errors.push(`${prefix}: repository must be an explicit public owner URL`);
    if (!safeText(p.summary) || !safeText(p.boundary)) errors.push(`${prefix}: invalid descriptive text`);
    if (!vocab.category.includes(p.category) || !vocab.privacy.includes(p.privacy) || !list(p.runtimes, vocab.runtimes) || !list(p.tasks)) errors.push(`${prefix}: invalid classification`);
    if (Object.hasOwn(p, 'name') && !(safeText(p.name) && p.name.length <= 60)) errors.push(`${prefix}: invalid name`);
    if (Object.hasOwn(p, 'license') && !(safeText(p.license) && p.license.length <= 60)) errors.push(`${prefix}: invalid license`);
    if (Object.hasOwn(p, 'live') && !live(p.live, p.id)) errors.push(`${prefix}: live must be an https project page with a known kind`);
    if (typeof p.fork !== 'boolean') errors.push(`${prefix}: invalid fork flag`);
    if (Object.hasOwn(p, 'wavesTouched') && !intList(p.wavesTouched)) errors.push(`${prefix}: invalid wavesTouched`);
    if (Object.hasOwn(p, 'lastAudited') && !validDate(p.lastAudited)) errors.push(`${prefix}: invalid lastAudited`);
    if (!exact(p.source, ['revision', 'url']) || typeof p.source.revision !== 'string' || !/^[a-f0-9]{40}$/.test(p.source.revision) || p.source.url !== `${p.repository}/blob/${p.source.revision}/README.md`) errors.push(`${prefix}: source must pin a README revision`);
  }
  return errors;
}

export function readBoundedBytes(path) {
  const limit = 1024 * 1024;
  // Nonblocking open prevents a POSIX FIFO from waiting for a writer before
  // fstat can reject it. All inspection and reads use this one descriptor.
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) throw new Error('Catalog must be a regular file');
    if (info.size > limit) throw new Error('Catalog exceeds 1 MiB limit');
    const bytes = Buffer.allocUnsafe(limit + 1);
    let length = 0;
    while (length < bytes.length) {
      const count = readSync(fd, bytes, length, bytes.length - length, null);
      if (count === 0) break;
      length += count;
    }
    if (length > limit) throw new Error('Catalog exceeds 1 MiB limit');
    return bytes.subarray(0,length);
  } finally { closeSync(fd); }
}

export function readJsonWithBytes(path) {
  const bytes = readBoundedBytes(path);
  return {data:parseJsonBytes(bytes), bytes};
}

export function readJson(path) {
  return readJsonWithBytes(path).data;
}

export function loadCatalog(path = new URL('../catalog.json', import.meta.url)) {
  const catalog = readJson(path);
  const errors = validate(catalog);
  if (errors.length) throw new Error(errors.join('\n'));
  return catalog;
}

export function errorMessage(error) {
  if (error?.code) return ({ ENOENT: 'Input or destination parent does not exist', EEXIST: 'Output already exists; choose a new destination', EACCES: 'File access denied', EPERM: 'File access denied', EISDIR: 'Expected a regular file', ERR_ENCODING_INVALID_ENCODED_DATA: 'Input must be valid UTF-8' })[error.code] ?? 'File operation failed';
  return error.message;
}
