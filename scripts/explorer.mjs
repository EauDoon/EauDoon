import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { displayDate, loadCatalog, readJson } from '../lib/catalog.mjs';
import { liveLabels, matchesProjectLink, ordered } from '../lib/discover.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replaceAll('\r\n', '\n');
const esc = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// The catalog keeps short machine terms. These are the words a visitor reads.
export const words = Object.freeze({
  category: {
    'decision-methods': 'Test a decision',
    'agent-workflows': 'Get better work from agents',
    'action-systems': 'Check what an agent does',
    research: 'Research a coin or an address',
    publishing: 'Publish who you are',
    discovery: 'Find a project',
  },
  runtime: { assistant: 'AI assistant', browser: 'Browser', markdown: 'Markdown', node: 'Node.js', python: 'Python' },
  privacy: {
    'local-after-setup': 'Stays on your computer after setup',
    'configuration-dependent': 'Depends on how you set it up',
    'provider-dependent': 'Your AI provider sees your input',
    'public-content': 'Makes content for the public web',
  },
  task: {
    'check-trace-privacy': 'Check telemetry for leaks',
    'compare-decisions': 'Compare the options',
    'compare-payment-routes': 'Compare payment routes',
    'compose-agent-actions': 'Run an agent action end to end',
    'coordinate-agents': 'Split work across agents',
    'export-markdown': 'Export Markdown',
    'forecast-cash': 'Forecast cash',
    'frame-offers': 'Test a new offer',
    'gate-actions': 'Stop an action with no remedy',
    'generate-experiments': 'Get unstuck on a goal',
    'manage-followups': 'Ask while a task runs',
    'match-reference-build': 'Match a reference build',
    'model-liquidity': 'Model weekend liquidity',
    'plan-capacity': 'Size the stock you need',
    'plan-purchases': 'Plan a pooled purchase',
    'publish-profile': 'Build a personal site',
    'record-decisions': 'Record a decision',
    reflect: 'Reflect on your own story',
    'replay-evidence': 'Replay the evidence',
    'research-crypto': 'Research a crypto project',
    'research-stablecoins': 'Review a stablecoin',
    'review-evidence': 'Review evidence',
    'run-agent': 'Run an AI agent',
    'scope-exports': 'Scope an export plan',
    'simulate-holds': 'Simulate a held price',
    'trace-transfers': 'Trace a transfer',
    'validate-policy': 'Check output against rules',
    'verify-claims': 'Verify claims',
    'write-profile': 'Write a profile',
  },
});
const starters = ['compare-decisions', 'validate-policy', 'coordinate-agents', 'verify-claims', 'research-stablecoins', 'trace-transfers', 'frame-offers', 'publish-profile'];
const say = (kind, value) => words[kind][value] ?? value.replaceAll('-', ' ');

// Six columns hold two wide or three narrow cards. Leading cards go wide only
// as often as needed to leave no gap at the end of the last row.
export const spans = count => Array.from({ length: count }, (_, i) => {
  if (count === 1) return 'full';
  return i < [0, 4, 2][count % 3] ? 'half' : 'third';
});
const kindOrder = ['tool', 'demo', 'explainer'];
const readiness = p => p.live ? kindOrder.indexOf(p.live.kind) : kindOrder.length;
const nameOf = p => p.name ?? p.id;
const arranged = projects => ordered(projects).sort((a, b) => readiness(a) - readiness(b) || nameOf(a).localeCompare(nameOf(b), 'en'));

const dataUri = (path, type) => existsSync(new URL(path, root)) ? `data:${type};base64,${readFileSync(new URL(path, root)).toString('base64')}` : '';
const picture = id => dataUri(`scripts/guide/${id}.webp`, 'image/webp');

function card(p, span) {
  const name = esc(nameOf(p));
  const art = picture(p.id);
  const open = p.live
    ? `<a class="button primary" href="${esc(p.live.url)}">${liveLabels[p.live.kind]}<span class="sr">: ${name}</span></a><a class="button" href="${esc(p.repository)}">Source<span class="sr"> of ${name}</span></a>`
    : `<a class="button" href="${esc(p.repository)}#readme">Set it up<span class="sr">: ${name}</span></a>`;
  const facts = [
    ['Runs in', p.runtimes.map(x => say('runtime', x)).join(', ')],
    ['Your data', say('privacy', p.privacy)],
    ...(p.license ? [['License', p.license]] : []),
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  return `<article class="card ${span}" data-id="${esc(p.id)}" aria-labelledby="t-${esc(p.id)}">
${art ? `<img src="${art}" width="480" height="300" alt="">` : ''}
<div class="body"><h3 id="t-${esc(p.id)}">${name}${p.fork ? ' <small>Fork</small>' : ''}</h3>
<p>${esc(p.summary)}</p>
<dl>${facts}</dl>
<details><summary>Limits<span class="sr"> of ${name}</span></summary><p>${esc(p.boundary)}</p><p><a href="${esc(p.source.url)}">Read the reviewed README</a>${p.lastAudited ? `, <span class="keep">${displayDate(p.lastAudited)}</span>` : ''}</p></details>
<div class="actions">${open}</div></div></article>`;
}

function groups(projects) {
  return Object.keys(words.category).map(category => {
    const members = arranged(projects.filter(p => p.category === category));
    if (!members.length) return '';
    const layout = spans(members.length);
    return `<section class="group" data-category="${category}" aria-labelledby="g-${category}"><h2 id="g-${category}">${words.category[category]}</h2>
<div class="cards">${members.map((p, i) => card(p, layout[i])).join('\n')}</div></section>`;
  }).filter(Boolean).join('\n');
}

const options = (kind, values) => [...new Set(values)].map(v => [say(kind, v), v]).sort((a, b) => a[0].localeCompare(b[0], 'en'))
  .map(([text, value]) => `<option value="${esc(value)}">${esc(text)}</option>`).join('');

export function renderExplorer(catalog, inventory, template) {
  const unavailable = new Set(inventory.privateEntries.map(x => (typeof x === 'string' ? x : x.id).toLowerCase()));
  const projects = catalog.projects.filter(p => !unavailable.has(p.id.toLowerCase()));
  const tasks = projects.flatMap(p => p.tasks);
  const parts = {
    '/*FONTS*/': () => [['regular', 400], ['semibold', 600]].map(([file, weight]) =>
      `@font-face{font-family:Inter;font-weight:${weight};font-display:swap;src:url(${dataUri(`scripts/guide/inter-${file}.woff2`, 'font/woff2')}) format("woff2")}`).join('\n'),
    '/*SHARED*/': () => `const matchesProjectLink=${matchesProjectLink.toString().replaceAll('\r\n', '\n')};\nconst spans=${spans.toString().replaceAll('\r\n', '\n')};`,
    '<!--DATA-->': () => JSON.stringify({ assessedOn: catalog.assessedOn, assessment: catalog.assessment, words, projects }).replaceAll('<', '\\u003c'),
    '<!--CARDS-->': () => groups(projects),
    '<!--GIMBAL-->': () => picture('gimbal'),
    '<!--STARTERS-->': () => starters.filter(t => tasks.includes(t)).map(t => `<button type="button" class="chip" data-task="${t}" aria-pressed="false">${say('task', t)}</button>`).join(''),
    '<!--CATEGORIES-->': () => Object.entries(words.category).filter(([c]) => projects.some(p => p.category === c)).map(([c, text]) => `<option value="${c}">${text}</option>`).join(''),
    '<!--RUNTIMES-->': () => options('runtime', projects.flatMap(p => p.runtimes)),
    '<!--PRIVACY-->': () => options('privacy', projects.map(p => p.privacy)),
    '<!--TASKS-->': () => options('task', tasks),
  };
  let html = template;
  for (const [slot, fill] of Object.entries(parts)) html = html.replace(slot, fill);
  return html.replaceAll('<!--DATE-->', displayDate(catalog.assessedOn))
    .replaceAll('<!--TOTAL-->', String(projects.length))
    .replaceAll('<!--LIVE-->', String(projects.filter(p => p.live).length));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const opt = process.argv.slice(2);
    if (opt.length !== 1 || !['--write', '--check'].includes(opt[0])) throw new Error('Usage: node scripts/explorer.mjs --write|--check');
    const html = renderExplorer(loadCatalog(), readJson(new URL('public-inventory.json', root)), read('scripts/explorer.template.html'));
    if (opt[0] === '--write') writeFileSync(new URL('docs/index.html', root), html);
    else if (read('docs/index.html') !== html) throw new Error('The field guide differs from the catalog. Run node scripts/explorer.mjs --write and review.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
