export const ordered = projects => [...projects].sort((a, b) => a.id.toLowerCase() < b.id.toLowerCase() ? -1 : 1);
const byText = (a, b) => {
  const x = String(a).toLowerCase();
  const y = String(b).toLowerCase();
  if (x < y) return -1;
  if (x > y) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
};
// The standalone explorer embeds this function too. Compare whole links
// against the selected catalog so an older README pin cannot silently move.
export function matchesProjectLink(project, word) {
  if (!word.includes('/') || !project.repository) return false;
  const repo = project.repository.toLowerCase();
  return word === repo || word === repo + '/' || word === repo + '#readme'
    || word === repo + '.git' || word === repo + '?tab=readme-ov-file'
    || word === repo.slice('https://github.com/'.length)
    || word === project.source?.url?.toLowerCase();
}
export function search(projects, query = '') {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return ordered(projects.filter(p => {
    const text = [p.id, p.name ?? '', p.summary, p.category, ...p.tasks].join(' ').toLowerCase();
    return words.every(word => text.includes(word) || matchesProjectLink(p, word));
  }));
}
export function summarize(projects, includeLive = false) {
  return projects.length ? projects.map(p => `${p.id}${p.fork ? ' (fork)' : ''}\n  ${p.summary}\n  ${p.repository}${includeLive ? '\n  ' + liveText(p) : ''}`).join('\n\n') : 'No projects match.';
}

export function selectProject(projects, id) {
  const key = id.toLowerCase();
  const project = projects.find(p => p.id.toLowerCase() === key || matchesProjectLink(p, key));
  if (!project) throw new Error('Unknown project. Use list or search to find an exact id.');
  return project;
}
// A shared declared task is a reason to compare the sources, not a compatibility test.
export function relatedProjects(catalog, id, candidates = catalog.projects) {
  const selected = selectProject(catalog.projects, id);
  const matches = ordered(candidates.filter(project => project.id !== selected.id))
    .map(project => ({
      id: project.id,
      sharedTasks: selected.tasks.filter(task => project.tasks.includes(task)),
      sharedRuntimes: selected.runtimes.filter(runtime => project.runtimes.includes(runtime)),
      source: project.source.url,
    }))
    .filter(match => match.sharedTasks.length)
    .sort((a, b) => b.sharedTasks.length - a.sharedTasks.length);
  return { assessedOn: catalog.assessedOn, id: selected.id, matches };
}

// Task membership is an undirected connection, not an integration claim.
export function taskPath(anchor, destination, candidates) {
  if (anchor.id === destination.id) throw new Error('Choose two different projects');
  if (!candidates.includes(destination)) throw new Error('Destination is outside the selected projects');
  const eligible = ordered(candidates);
  const parents = new Map([[anchor, null]]);
  const queue = [anchor];
  for (const source of queue) {
    if (parents.has(destination)) break;
    for (const next of eligible) {
      if (parents.has(next) || !next.tasks.some(task => source.tasks.includes(task))) continue;
      parents.set(next, source);
      queue.push(next);
    }
  }
  if (!parents.has(destination)) return { destination: destination.id, path: null };
  const path = [];
  for (let next = destination; next !== anchor; next = parents.get(next)) {
    const from = parents.get(next);
    path.push({ from: from.id, to: next.id, sharedTasks: from.tasks.filter(task => next.tasks.includes(task)),
      source: next.source.url });
  }
  return { destination: destination.id, path: path.reverse() };
}

export function replacementCover(anchor, candidates) {
  const alternatives = ordered(candidates.filter(p => p.id !== anchor.id));
  const choices = new Map(anchor.tasks.map(task => [task, alternatives.filter(p => p.tasks.includes(task))]));
  const uncoveredTasks = anchor.tasks.filter(t => !choices.get(t).length);
  // Cover only the reachable tasks. At most 20 tasks per catalog entry.
  // Every valid cover must use one of the choices for the rarest task.
  const memo = new Map();
  function smallest(tasks) {
    if (!tasks.length) return [];
    const key = tasks.join(',');
    if (memo.has(key)) return memo.get(key);
    const rarest = tasks.reduce((a, b) => choices.get(a).length <= choices.get(b).length ? a : b);
    let best;
    for (const project of choices.get(rarest)) {
      const rest = tasks.filter(t => !project.tasks.includes(t));
      const result = [project, ...smallest(rest)];
      if (!best || result.length < best.length) best = result;
      if (best.length === 1) break;
    }
    memo.set(key, best);
    return best;
  }
  const group = smallest(anchor.tasks.filter(t => choices.get(t).length));
  return { uncoveredTasks, group: ordered(group).map(p => ({ id: p.id, source: p.source.url,
    matchedTasks: anchor.tasks.filter(t => p.tasks.includes(t)) })) };
}

// What the live address opens, in the words the field guide uses.
export const liveLabels = Object.freeze({ tool: 'Open the tool', demo: 'See a demo', explainer: 'See how it works' });
export const liveText = p => p.live ? `${liveLabels[p.live.kind]}: ${p.live.url}` : 'none; follow the README';
export function detail(project, assessedOn) {
  return {
    ...project, assessedOn,
    start: [
      `Read the assessed README: ${project.source.url}`,
      `Compare current instructions before setup: ${project.repository}#readme`,
      'Review the documented prerequisites, data handling and verification commands before installing or running the project.',
    ],
  };
}
export function renderDetail(p) {
  return `${p.id}${p.fork ? ' (fork)' : ''}${p.name && p.name !== p.id ? `\n${p.name}` : ''}\n${p.summary}\n\nCategory: ${p.category}\nRuntime choices/requirements: ${p.runtimes.join(', ')}\nData boundary: ${p.privacy}\nTasks: ${p.tasks.join(', ')}\nLicense: ${p.license ?? 'read the repository'}\nIn the browser: ${liveText(p)}\n\nLimit: ${p.boundary}\n\nStatic assessment: ${p.assessedOn}\nLast audited: ${p.lastAudited ?? 'not recorded'}\nSource revision: ${p.source.revision}\n\nStart here:\n${p.start.map((step, i) => `${i + 1}. ${step}`).join('\n')}`;
}
import { vocab } from './catalog.mjs';

export function parseOptions(args, projects, { saved = false } = {}) {
  const options = {};
  const positional = [];
  const exclude = [];
  const allowed = { category: vocab.category, runtime: vocab.runtimes, privacy: vocab.privacy, task: [...new Set(projects.flatMap(p => p.tasks))].sort(byText), fork: ['yes', 'no'] };
  if (!saved) allowed.live = [...vocab.live, 'yes', 'no'];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('--')) { if (arg.startsWith('-')) throw new Error('Unknown option'); positional.push(arg); continue; }
    const key = arg.slice(2);
    if (saved && key === 'exclude') {
      if (!args[i + 1] || args[i + 1].startsWith('-')) throw new Error('Supply a project id or link after --exclude');
      exclude.push(selectProject(projects, args[++i]).id);
      continue;
    }
    if (Object.hasOwn(options, key) && (!saved || key === 'json')) throw new Error('Repeated option');
    if (key === 'json') { options.json = true; continue; }
    if (!Object.hasOwn(allowed, key)) throw new Error('Unknown option');
    const value = args[++i];
    const values = (key === 'runtime' || key === 'category') && !saved && value ? value.split(',') : [value];
    if (new Set(values).size !== values.length || values.some(v => !allowed[key].includes(v))) {
      throw new Error(`Invalid ${arg}. Choose: ${allowed[key].join(', ')}`);
    }
    if (saved) (options[key] ??= []).push(value);
    else options[key] = values.length === 1 ? value : values;
  }
  return saved ? { options, positional, exclude } : { options, positional };
}
export function filterProjects(projects, options) {
  const runtimes = options.runtime && [options.runtime].flat();
  const categories = options.category && [options.category].flat();
  return projects.filter(p => (!categories || categories.includes(p.category))
    && (!options.live || (options.live === 'yes' ? !!p.live : options.live === 'no' ? !p.live : p.live?.kind === options.live))
    && (!runtimes || runtimes.some(runtime => p.runtimes.includes(runtime)))
    && (!options.privacy || p.privacy === options.privacy)
    && (!options.task || p.tasks.includes(options.task))
    && (!options.fork || p.fork === (options.fork === 'yes')));
}
export const markdown = value => String(value).replace(/[\\`*_{}\[\]()#+.!|<>]/g, '\\$&');
export function compare(projects, ids) {
  if (ids.length < 2 || ids.length > 6) throw new Error('Compare requires 2 to 6 distinct project ids');
  const chosen = ids.map(id => selectProject(projects, id));
  if (new Set(chosen.map(p => p.id)).size !== chosen.length) throw new Error('Compare requires distinct project ids');
  return chosen;
}
export function renderComparison(projects) {
  const row = values => `| ${values.map(markdown).join(' | ')} |`;
  return [row(['Field', ...projects.map(p => p.id)]), row(['---', ...projects.map(() => '---')]),
    ...['summary', 'category', 'runtimes', 'privacy', 'tasks', 'boundary', 'fork'].map(key => row([key, ...projects.map(p => Array.isArray(p[key]) ? p[key].join(', ') : p[key])])),
    row(['license', ...projects.map(p => p.license ?? 'read the repository')]),
    row(['In the browser', ...projects.map(liveText)]),
    row(['lastAudited', ...projects.map(p => p.lastAudited ?? 'not recorded')]),
    row(['Assessed README', ...projects.map(p => p.source.url)]),
  ].join('\n');
}
export function taskIndex(projects, eligible) {
  // Sorting once keeps every membership list in project order.
  const membership = new Map();
  for (const { id, tasks } of ordered(projects)) {
    for (const task of new Set(tasks)) {
      if (!membership.has(task)) membership.set(task, []);
      // Retain the full vocabulary even when no eligible project covers a task.
      if (!eligible || eligible.has(id)) membership.get(task).push(id);
    }
  }
  return [...membership.keys()].sort(byText).map(task => ({ task, projects: membership.get(task) }));
}
export function shortlist(projects, tasks, options = {}) {
  const known = new Set(projects.flatMap(p => p.tasks));
  if (!tasks.length || tasks.length > 10 || new Set(tasks).size !== tasks.length || tasks.some(task => !known.has(task))) throw new Error('Shortlist requires 1 to 10 distinct known task ids. Use tasks to see choices.');
  const matches = ordered(filterProjects(projects, options)).map(p => ({ project: p, matchedTasks: tasks.filter(task => p.tasks.includes(task)), missingTasks: tasks.filter(task => !p.tasks.includes(task)) })).filter(p => p.matchedTasks.length);
  return matches.sort((a, b) => b.matchedTasks.length - a.matchedTasks.length);
}

// The shortlist already bounds the request to ten tasks. Keep a smallest
// project group for each attainable subset, using only eligible matches.
export function shortlistRecovery(matches, tasks) {
  const groups = new Map([[0, []]]);
  for (const { project, matchedTasks } of matches) {
    const added = matchedTasks.reduce((mask, task) => mask | (1 << tasks.indexOf(task)), 0);
    for (const [mask, ids] of [...groups]) {
      const combined = mask | added;
      const best = groups.get(combined);
      if (!best || ids.length + 1 < best.length) groups.set(combined, [...ids, project.id]);
    }
  }
  const projects = groups.get((1 << tasks.length) - 1);
  if (!projects) return { unavailableTasks: tasks.filter(task => !matches.some(m => m.matchedTasks.includes(task))) };
  return { group: projects.map(id => {
    const row = matches.find(m => m.project.id === id);
    return { id, matchedTasks: row.matchedTasks };
  }) };
}
