import { bytesDigest } from './editions.mjs';
import { publishNewFile } from './publish-file.mjs';

export function saveNew(path, text, limitMiB=1) {
  const bytes = Buffer.byteLength(text);
  if (bytes > limitMiB * 1024 * 1024) throw new Error(`Edition output exceeds ${limitMiB} MiB limit`);
  publishNewFile(path, text);
  return {bytes, digest:bytesDigest(text)};
}
