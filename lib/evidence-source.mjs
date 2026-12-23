import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadCatalog } from './catalog.mjs';

// Edition work reads one catalog and one public inventory. That is the live pair
// unless the command starts with `--evidence DIR`, which selects the pair saved
// with a dated edition. An old edition then still rebuilds after the live
// catalog has moved on.
export function evidenceSource(args, live = new URL('../', import.meta.url)) {
  const saved = args[0] === '--evidence';
  if (saved && !args[1]) throw new Error('--evidence needs a directory with catalog.json and public-inventory.json');
  const base = saved ? pathToFileURL(`${resolve(args[1])}/`) : live;
  return {
    args: saved ? args.slice(2) : args,
    catalog: () => loadCatalog(new URL('catalog.json', base)),
    inventoryFile: new URL('public-inventory.json', base),
  };
}
