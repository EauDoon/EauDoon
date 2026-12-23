import { fileURLToPath } from 'node:url';
import { loadCatalog, readJson } from '../lib/catalog.mjs';

// Behaviour tests run on the catalog saved with the November edition. Its
// contents never change, so refreshing the live catalog cannot break them.
// Tests about the published catalog itself load catalog.json instead.
export const evidenceDir = fileURLToPath(new URL('../docs/editions/source', import.meta.url));
export const catalogFile = fileURLToPath(new URL('../docs/editions/source/catalog.json', import.meta.url));
export const savedCatalog = () => loadCatalog(catalogFile);
export const savedInventory = () => readJson(new URL('../docs/editions/source/public-inventory.json', import.meta.url));

// Global options and explicit snapshots pass through unchanged.
export const pinned = args => ['--catalog', '--help', '--version', 'help'].includes(args[0]) || !args.length ? args : ['--catalog', catalogFile, ...args];
