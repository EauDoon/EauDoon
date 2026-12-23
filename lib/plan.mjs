import { runQuery } from './query.mjs';

export function requestedTasks(catalog, request) {
  const known = new Set(catalog.projects.flatMap(p => p.tasks));
  if (!request || Object.keys(request).join(',') !== 'tasks' || !Array.isArray(request.tasks) || !request.tasks.length || request.tasks.length > 10 || new Set(request.tasks).size !== request.tasks.length || request.tasks.some(t => !known.has(t))) throw new Error('Plan requires 1 to 10 distinct known task ids in a tasks array');
  return request.tasks;
}

// Diagnose an empty plan without relaxing the saved query or returning an
// over-budget group. Ten required tasks give at most 1,024 coverage masks.
function requirementGap(candidates, required, included) {
  // Reserve slots for fixed projects and solve only for still-missing tasks.
  required = required.filter(task => !included.some(p => p.tasks.includes(task)));
  const unavailableTasks = required.filter(task => !candidates.some(p => p.tasks.includes(task)));
  if (unavailableTasks.length) return { unavailableTasks, minimumProjects: null };
  const sizes = Array(1 << required.length).fill(Infinity);
  sizes[0] = 0;
  for (const project of candidates) {
    const mask = required.reduce((bits, task, i) => project.tasks.includes(task) ? bits | (1 << i) : bits, 0);
    // Walk backwards so each project is used at most once.
    for (let previous = sizes.length - 1; previous >= 0; previous--) {
      const combined = previous | mask;
      sizes[combined] = Math.min(sizes[combined], sizes[previous] + 1);
    }
  }
  return { unavailableTasks, minimumProjects: included.length + sizes.at(-1) };
}

// Leave the chosen plan fixed. Find second sources only for tasks it
// covers once. With at least one primary project, at most three slots remain.
function backupPlan(candidates, best, covered, maximum) {
  if (!best.length) return null;
  const alreadyBacked = covered.filter(t => best.filter(p => p.tasks.includes(t)).length > 1);
  const need = covered.filter(t => !alreadyBacked.includes(t));
  const pool = candidates.filter(p => !best.includes(p) && p.tasks.some(t => need.includes(t)));
  let projectIds = [], newlyBacked = [];
  function visit(start, group, size) {
    if (group.length === size) {
      const extra = need.filter(t => group.some(p => p.tasks.includes(t)));
      if (extra.length > newlyBacked.length) {
        projectIds = group.map(p => p.id);
        newlyBacked = extra;
      }
      return;
    }
    for (let i = start; i <= pool.length - (size - group.length); i++) {
      visit(i + 1, [...group, pool[i]], size);
    }
  }
  for (let size = 1; size <= maximum - best.length && newlyBacked.length < need.length; size++) {
    visit(0, [], size);
  }
  return { projectIds, alreadyBacked, newlyBacked, singleSource: need.filter(t => !newlyBacked.includes(t)) };
}

export function coveragePlan(catalog, query, request, maximum, options = {}) {
  const tasks = requestedTasks(catalog, request);
  if (!Number.isInteger(maximum) || maximum < 1 || maximum > 4) throw new Error('Maximum projects must be from 1 to 4');
  const required = options.required ?? [];
  if (!Array.isArray(required) || new Set(required).size !== required.length || required.some(task => !tasks.includes(task))) {
    throw new Error('Each required task must be distinct and listed in the requested tasks');
  }
  const preferred = options.preferred ?? [];
  if (!Array.isArray(preferred) || new Set(preferred).size !== preferred.length || preferred.some(t => !tasks.includes(t))) {
    throw new Error('Each preferred task must be distinct and listed in the requested tasks');
  }
  let bestPreference = 0;
  const candidates = runQuery(catalog, query).filter(p => p.tasks.some(t => tasks.includes(t)));
  if (candidates.length > 25) throw new Error('More than 25 candidates: narrow the query before planning');
  const include = options.include ?? [];
  const included = candidates.filter(p => include.includes(p.id));
  if (included.length !== include.length || include.length > maximum) {
    throw new Error('Included projects must be distinct, fit the budget, match the brief and cover a requested task');
  }
  // At most ten requested tasks fit in a bit mask. Read each candidate
  // once and carry the union down the existing ordered search.
  const masks = candidates.map(({ tasks: available }) =>
    tasks.reduce((mask, task, index) => available.includes(task) ? mask | (1 << index) : mask, 0));
  let best = []; let covered = []; let examined = 0;
  let alternativeCount = 0; const alternatives = [];
  const budgets = [];
  const frequency = new Map();
  const membership = new Map();
  const relaxations = new Map();
  let minimumMisses = Infinity;
  let planCount = 0;
  function visit(start, selected, size, mask = 0) {
    if (selected.length === size) {
      if (!included.every(p => selected.includes(p))) return;
      examined++;
      const matches = tasks.filter((_, index) => mask & (1 << index));
      // Requirements apply to the group. A complementary project can
      // still be useful even when it supplies none of the required tasks.
      const missing = required.filter(task => !matches.includes(task));
      if (missing.length) {
        if (options.relaxations && !best.length && missing.length <= minimumMisses) {
          if (missing.length < minimumMisses) {
            minimumMisses = missing.length;
            relaxations.clear();
          }
          // Keep one witness per smallest deferral set. Prefer greater
          // coverage, then the first group in size and project id order.
          const key = JSON.stringify(missing);
          const previous = relaxations.get(key);
          if (!previous || previous.coveredTasks.length < matches.length) {
            relaxations.set(key, { defer: missing, projectIds: selected.map(p => p.id), coveredTasks: matches });
          }
        }
        return;
      }
      // Use preferences only within ties on coverage and minimum group size.
      // This also keeps summaries, counts and budget rows on the same objective.
      if (matches.length < covered.length || (matches.length === covered.length && size > best.length)) return;
      const preference = preferred.filter(t => matches.includes(t)).length;
      if (matches.length === covered.length && preference < bestPreference) return;
      if (matches.length > covered.length || preference > bestPreference) {
        bestPreference = preference;
        best = [...selected]; covered = matches;
        alternativeCount = 0; alternatives.length = 0;
        frequency.clear();
        membership.clear();
        planCount = 0;
      } else if (options.alternatives) {
        // Sizes and ids are visited in preference order; never report a larger
        // group just because it ties on coverage. Only five summaries are kept.
        alternativeCount++;
        if (alternatives.length < 5) alternatives.push({
          projectIds: selected.map(p => p.id), coveredTasks: matches,
          missingTasks: tasks.filter(t => !matches.includes(t)),
        });
      }
      // Count every tied optimum, including choices beyond the displayed sample.
      if (options.guarantees || options.members) {
        planCount++;
        if (options.guarantees) {
          for (const task of matches) frequency.set(task, (frequency.get(task) ?? 0) + 1);
        }
        if (options.members) {
          for (const { id } of selected) membership.set(id, (membership.get(id) ?? 0) + 1);
        }
      }
      return;
    }
    for (let i = start; i <= candidates.length - (size - selected.length); i++) visit(i + 1, [...selected, candidates[i]], size, mask | masks[i]);
  }
  for (let size = 1; size <= maximum; size++) {
    if (size <= candidates.length && covered.length < tasks.length) visit(0, [], size);
    if (options.budgets && size >= included.length) {
      const previous = budgets.at(-1)?.coveredTasks ?? [];
      budgets.push({ maximumProjects: size, feasible: best.length > 0,
        projectIds: best.map(p => p.id), coveredTasks: covered,
        addedTasks: covered.filter(t => !previous.includes(t)),
        lostTasks: previous.filter(t => !covered.includes(t)) });
    }
  }
  const guarantees = planCount ? {
    planCount,
    always: tasks.filter(t => frequency.get(t) === planCount),
    sometimes: tasks.filter(t => frequency.has(t) && frequency.get(t) < planCount),
    never: tasks.filter(t => !frequency.has(t)),
  } : null;
  const members = options.members && planCount ? {
    planCount,
    projects: candidates.map(({ id }) => ({
      id, plans: membership.get(id) ?? 0, inEveryPlan: membership.get(id) === planCount,
    })),
  } : null;
  return { assessedOn: catalog.assessedOn, query, requestedTasks: tasks, maximumProjects: maximum, candidateCount: candidates.length, combinationsExamined: examined, coveredTasks: covered, missingTasks: tasks.filter(t => !covered.includes(t)), projects: best,
    ...(include.length ? { includedProjects: included.map(p => p.id) } : {}),
    ...(required.length ? { requiredTasks: required, requirementsMet: best.length > 0 } : {}),
    ...(required.length && !best.length ? { requirementGap: requirementGap(candidates, required, included) } : {}),
    ...(preferred.length ? { preferredTasks: preferred } : {}),
    ...(options.backups ? { backups: backupPlan(candidates, best, covered, maximum) } : {}),
    ...(options.budgets ? { budgets } : {}),
    ...(options.guarantees ? { guarantees } : {}),
    ...(options.members ? { members } : {}),
    ...(options.relaxations ? { relaxations: best.length ? [] : [...relaxations.values()] } : {}),
    ...(options.alternatives ? { alternativeCount, alternatives } : {}),
    note: 'Enumerates bounded combinations: most declared task coverage, then fewest projects, ' +
      (preferred.length ? 'then most preferred tasks, ' : '') + 'then id order. Shared tags do not establish integration compatibility, safety or authority.' };
}
