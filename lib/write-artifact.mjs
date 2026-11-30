import { closeSync, fsyncSync, linkSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, dirname } from 'node:path';
import { bytesDigest } from './editions.mjs';

// Stage beside the destination, then publish by an exclusive hard link. A
// failed or competing writer cannot replace a previously complete artifact.
export function saveNew(path, text, limitMiB=1) {
  const bytes = Buffer.byteLength(text);
  if (bytes > limitMiB * 1024 * 1024) throw new Error(`Edition output exceeds ${limitMiB} MiB limit`);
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

