import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const file = path => new URL('../' + path, import.meta.url);
const read = path => readFileSync(file(path), 'utf8').replaceAll('\r\n', '\n');
const hash = content => createHash('sha256').update(content).digest('base64');
const [mode, ...extra] = process.argv.slice(2);
try {
  if (!['--check', '--write'].includes(mode) || extra.length) throw new Error('Usage: node scripts/passage-reader.mjs --check | --write');
  // The standalone page embeds this exact dependency immediately before its consumer.
  const verifier = read('lib/passage-core.mjs').replace(/^import \{ parseJsonBytes \} from ['"]\.\/json-input\.mjs['"];?$/m, '');
  const core = [read('lib/json-input.mjs'), verifier].join('\n').replace(/^export (?=(?:async )?function |const )/gm, '');
  if (/<\/script/i.test(core)) throw new Error('Passage verifier contains an HTML script terminator');
  const page = read('scripts/passage-reader.template.html').replace('/* PASSAGE_CORE */', () => core);
  const script = /<script>([\s\S]*?)<\/script>/.exec(page)[1];
  const style = /<style>([\s\S]*?)<\/style>/.exec(page)[1];
  const html = page.replace('__SCRIPT_HASH__', hash(script)).replace('__STYLE_HASH__', hash(style));
  const output = 'docs/passage-review.html';
  if (mode === '--write') writeFileSync(file(output), html);
  else if (read(output) !== html) throw new Error('Passage reader is stale. Run node scripts/passage-reader.mjs --write.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
