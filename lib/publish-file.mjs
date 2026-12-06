import { closeSync, fsyncSync, linkSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, dirname } from 'node:path';

// Stage beside the destination; publish complete bytes without replacing a competing writer.
export function publishNewFile(path, text) {
  const temp = join(dirname(path), '.catalog-output-' + randomUUID());
  const fd = openSync(temp, 'wx', 0o600);
  try {
    try {
      writeFileSync(fd, text);
      fsyncSync(fd);
    } finally { closeSync(fd); }
    linkSync(temp, path);
  } finally { unlinkSync(temp); }
}
