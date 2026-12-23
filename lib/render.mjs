import { ordered, markdown, taskIndex, liveLabels } from './discover.mjs';
import { displayDate } from './catalog.mjs';

export function renderCatalog(catalog) {
  const date = displayDate(catalog.assessedOn);
  const waves = Array.isArray(catalog.portfolioWavesCompleted) ? catalog.portfolioWavesCompleted.join(', ') : 'unset';
  const lines = [
    '<!--',
    '  Generated catalog guide. Edits here are overwritten by `node scripts/render.mjs --write`.',
    '  Encoding: UTF-8, LF, no BOM.',
    `  Catalog waves recorded: ${waves}.`,
    `-->`,
    '# Public project catalog', '',
    `Assessed ${date}. ${catalog.assessment}`, '',
    'Each entry under [Limits and assessed instructions](#limits-and-assessed-instructions) states its own last audit date, which can be earlier than the catalog assessment.', '',
    'Generated from [catalog.json](../catalog.json). For search, filters, comparison and task coverage, see the [discovery guide](DISCOVERY.md).', '',
    'Runtime labels list supported workflows or prerequisites, not interchangeable runtimes. Read each assessed README for versions and setup.', '',
    '## Data boundary labels', '',
    '- `local-after-setup`: documented core workflow runs locally; obtaining dependencies may need a network. Local files can still be sensitive.',
    '- `provider-dependent`: the selected assistant/model provider and enabled tools determine data handling.',
    '- `configuration-dependent`: different workflows or optional integrations have different boundaries.',
    '- `public-content`: the workflow reads or builds content intended for publication; publishing remains a separate action.', '',
    '## Browse projects'];
  for (const [heading, fork] of [['Owned projects', false], ['Forks and upstream contributions', true]]) {
    lines.push('', `### ${heading}`, '', '| Project | Purpose | In your browser | Runtime | Data boundary | License |', '| --- | --- | --- | --- | --- | --- |');
    for (const p of ordered(catalog.projects).filter(p => p.fork === fork)) lines.push(`| [${markdown(p.name ?? p.id)}](${p.repository})${p.fork ? ' (fork)' : ''} | ${markdown(p.summary)} | ${p.live ? `[${liveLabels[p.live.kind]}](${p.live.url})` : ''} | ${p.runtimes.join(', ')} | ${p.privacy} | ${markdown(p.license ?? 'Read the repository')} |`);
  }
  lines.push('', '## Start with a task', '', '| Task | Projects |', '| --- | --- |');
  for (const item of taskIndex(catalog.projects)) lines.push(`| ${item.task} | ${item.projects.map(id => `[${markdown(id)}](https://github.com/EauDoon/${id})`).join(', ')} |`);
  lines.push('', '## Limits and assessed instructions', '');
  const audited = p => Object.hasOwn(p, 'lastAudited') ? `Last audited ${displayDate(p.lastAudited)}.` : 'Last audit not recorded.';
  for (const p of ordered(catalog.projects)) lines.push(`### ${p.id}`, '', p.boundary, '', `Category: ${p.category}. [Assessed README](${p.source.url}) at ${p.source.revision}. [Current README](${p.repository}#readme). ${audited(p)}`, '');
  return lines.join('\n');
}
