import { normalizeQuery, runQuery } from './query.mjs';
import { catalogFingerprint, fingerprint } from './identity.mjs';
import { requestedTasks } from './plan.mjs';
import { validDate } from './catalog.mjs';
import { ordered } from './discover.mjs';

export function normalizeBatch(catalog, input) {
  if (!input || Object.keys(input).sort().join(',') !== 'queries,version' || input.version !== 1 || !Array.isArray(input.queries) || input.queries.length < 1 || input.queries.length > 20) throw new Error('Batch requires version 1 and 1 to 20 named queries');
  const names = new Set();
  return input.queries.map(row => {
    if (!row || Object.keys(row).sort().join(',') !== 'id,query' || typeof row.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(row.id) || names.has(row.id.toLowerCase())) throw new Error('Batch query ids must be distinct visible slugs');
    names.add(row.id.toLowerCase());
    return { id: row.id, query: normalizeQuery(row.query, catalog) };
  });
}

export function batchQueries(catalog, input) {
  const queries = normalizeBatch(catalog, input);
  const results = queries.map(({ id, query }) => {
    const ids = runQuery(catalog, query).map(p => p.id);
    return { id, query, queryDigest: fingerprint(query), total: ids.length, ids };
  });
  return { assessedOn: catalog.assessedOn, catalogDigest: catalogFingerprint(catalog), queryCount: results.length, emptyCount: results.filter(row => !row.total).length, results };
}

// Invert the same validated batch, keeping the original brief order within
// each project. Empty briefs must remain visible even when nothing matches.
export function batchByProject(catalog, input) {
  const { results, ...summary } = batchQueries(catalog, input);
  const memberships = new Map();
  const emptyBriefs = [];
  for (const { id, ids } of results) {
    if (!ids.length) emptyBriefs.push(id);
    for (const project of ids) {
      if (!memberships.has(project)) memberships.set(project, []);
      memberships.get(project).push(id);
    }
  }
  const projects = ordered(catalog.projects).filter(p => memberships.has(p.id))
    .map(({ id, source, boundary }) => ({ id, briefs: memberships.get(id), source, boundary }));
  const briefs = results.map(({ id, queryDigest, total }) => ({ id, queryDigest, total }));
  return { ...summary, briefs, emptyBriefs, projectCount: projects.length, projects };
}

export function minimumReadingList(catalog, input) {
  return minimumCover(batchByProject(catalog, input));
}

export function sourceContinuity(before, after, results) {
  const prior = new Map(before.projects.map(p => [p.id.toLowerCase(), p.source.revision]));
  const unchanged = ordered(after.projects).filter(p => prior.get(p.id.toLowerCase()) === p.source.revision);
  const memberships = new Map(unchanged.map(p => [p.id, []]));
  const unmatched = [], replaced = [], repinned = [];
  for (const { id, retained, beforeCount, afterCount } of results) {
    const stable = retained.filter(project => memberships.has(project));
    if (!beforeCount || !afterCount) unmatched.push(id);
    else if (!retained.length) replaced.push(id);
    else if (!stable.length) repinned.push(id);
    for (const project of stable) memberships.get(project).push(id);
  }
  const candidates = unchanged.filter(p => memberships.get(p.id).length)
    .map(({ id, source }) => ({ id, source, briefs: memberships.get(id) }));
  const plan = minimumCover({ briefs: results, projects: candidates, projectCount: candidates.length });
  return { unmatched, replaced, repinned, candidateCount: candidates.length, projects: plan.projects };
}

// A project can cover several briefs. At most 20 briefs fit in a bit mask,
// so solve for remaining briefs, not subsets of up to 1,000 projects.
function minimumCover(batch) {
  const bits = new Map(batch.briefs.map(({ id }, i) => [id, 1 << i]));
  const masks = batch.projects.map(p => p.briefs.reduce((set, id) => set | bits.get(id), 0));
  const unique = [...new Set(masks)];
  const choices = [...bits.values()].map(bit => ({
    bit, covers: unique.filter(mask => mask & bit),
  })).sort((a, b) => a.covers.length - b.covers.length);

  const counts = new Map([[0, 0]]);
  function minimum(remaining) {
    if (counts.has(remaining)) return counts.get(remaining);
    // Any solution must cover the least common outstanding brief.
    const { covers } = choices.find(({ bit }) => remaining & bit);
    let best = Infinity;
    for (const mask of covers) {
      best = Math.min(best, 1 + minimum(remaining & ~mask));
      if (best === 1) break;
    }
    counts.set(remaining, best);
    return best;
  }

  // Reconstruct the first optimal list in catalog ID order. A skipped
  // project cannot belong to an optimal completion of this prefix.
  let remaining = masks.reduce((all, mask) => all | mask, 0);
  const projects = [];
  for (const [index, project] of batch.projects.entries()) {
    if (!remaining) break;
    const next = remaining & ~masks[index];
    if (next !== remaining && minimum(next) + 1 === minimum(remaining)) {
      projects.push(project);
      remaining = next;
    }
  }
  return { ...batch, candidateCount: batch.projectCount, projectCount: projects.length, projects };
}

export function coverageMatrix(catalog, query, request) {
  const tasks = requestedTasks(catalog, request);
  const projects = runQuery(catalog, query);
  if (projects.length > 100) throw new Error('Coverage supports at most 100 projects; narrow the query');
  const rows = tasks.map(task => ({ task, coveredBy: projects.filter(p => p.tasks.includes(task)).map(p => p.id) }));
  return { assessedOn: catalog.assessedOn, catalogDigest: catalogFingerprint(catalog), query, rows, missingTasks: rows.filter(row => !row.coveredBy.length).map(row => row.task), projects: projects.map(({ id, boundary, source }) => ({ id, boundary, source })), note: 'Declared task coverage only. Shared tags do not establish integration compatibility or execution authority.' };
}

export function compareQueries(catalog, beforeInput, afterInput) {
  const { results: [before, after], catalogDigest, assessedOn } = batchQueries(catalog, { version: 1, queries: [{ id: 'before', query: beforeInput }, { id: 'after', query: afterInput }] });
  const previous = new Set(before.ids); const next = new Set(after.ids);
  return { assessedOn, catalogDigest, before, after, changedConstraints: ['text', 'filters', 'exclude'].filter(key => fingerprint(before.query[key]) !== fingerprint(after.query[key])), entered: after.ids.filter(id => !previous.has(id)), left: before.ids.filter(id => !next.has(id)), shared: after.ids.filter(id => previous.has(id)), note: 'Compares two briefs against the same static catalog. Membership changes are not a quality ranking or permission to broaden requirements.' };
}

function taskDeadlines(catalog, selected, projects, maximumDays, request) {
  return requestedTasks(catalog, request).map(task => {
    const sources = projects.filter((_, index) => selected[index].tasks.includes(task));
    const current = sources.filter(p => p.status === 'within-threshold');
    const review = sources.filter(p => p.status !== 'within-threshold');
    return {
      task,
      status: current.length ? 'covered' : sources.length ? 'review-needed' : 'missing',
      current: current.map(p => p.id),
      review: review.map(p => p.id),
      // The youngest current entry is the last to age out. Future records
      // are not eligible to extend coverage on the supplied assessment date.
      daysUntilGap: current.length ? maximumDays + 1 - Math.min(...current.map(p => p.ageDays)) : null,
    };
  });
}

export function freshness(catalog, asOf, maximumDays, query, request) {
  if (!validDate(asOf)) throw new Error('As-of date must be a valid YYYY-MM-DD calendar date');
  if (!Number.isInteger(maximumDays) || maximumDays < 0 || maximumDays > 36500) throw new Error('Maximum age must be an integer from 0 to 36500 days');
  const age = date => (Date.parse(asOf) - Date.parse(date)) / 86400000;
  const status = days => days < 0 ? 'future-assessment' : days > maximumDays ? 'stale' : 'within-threshold';
  const ageDays = age(catalog.assessedOn);
  // Each entry's own review date, against the same date and inclusive threshold.
  const selected = query ? runQuery(catalog, query) : ordered(catalog.projects);
  const projects = selected.map(p => {
    if (!Object.hasOwn(p, 'lastAudited')) return { id: p.id, lastAudited: null, ageDays: null, status: 'unrecorded' };
    const days = age(p.lastAudited);
    return { id: p.id, lastAudited: p.lastAudited, ageDays: days, status: status(days) };
  });
  // Keep the snapshot identity intact even for a narrow or empty brief.
  const reviewQueue = query && projects.flatMap(({ id, ageDays, status }, index) =>
    status === 'within-threshold' ? [] : [{
      id, status, daysOverdue: status === 'stale' ? ageDays - maximumDays : null,
      source: selected[index].source.url,
    }]);
  return { assessedOn: catalog.assessedOn, asOf, maximumDays, ageDays, status: status(ageDays), catalogDigest: catalogFingerprint(catalog),
    ...(query ? { query, reviewQueue } : {}),
    ...(request !== undefined ? { taskDeadlines: taskDeadlines(catalog, selected, projects, maximumDays, request) } : {}),
    note: 'Ages of the declared catalog assessment and of each entry\'s last audit. Does not check source changes, availability, project maintenance or security. Entry ages describe when each catalog entry was last reviewed, not project maintenance.',
    projects };
}

export function batchFreshness(catalog, asOf, maximumDays, input, minimum = false) {
  const { projects, ...summary } = freshness(catalog, asOf, maximumDays);
  const batch = batchByProject(catalog, input);
  const dates = new Map(projects.map(p => [p.id, p]));
  const covered = new Set();
  for (const p of batch.projects) {
    if (dates.get(p.id).status === 'within-threshold') {
      for (const brief of p.briefs) covered.add(brief);
    }
  }
  const noCurrentSources = batch.briefs.filter(b => b.total && !covered.has(b.id)).map(b => b.id);
  const queue = [];
  for (const { id, briefs, source } of batch.projects) {
    const audit = dates.get(id);
    if (audit.status === 'within-threshold') continue;
    queue.push({ ...audit, source: source.url, briefs, uncovered: briefs.filter(b => !covered.has(b)) });
  }
  const report = { ...summary, briefs: batch.briefs, emptyBriefs: batch.emptyBriefs, noCurrentSources, reviewQueue: queue };
  if (minimum) {
    // Cover only the gaps. Resolve ties in project ID order before ranking the queue.
    const candidates = queue.filter(row => row.uncovered.length).map(row => ({ id: row.id, briefs: row.uncovered }));
    const selected = minimumCover({
      briefs: noCurrentSources.map(id => ({ id })), projects: candidates, projectCount: candidates.length,
    });
    const ids = new Set(selected.projects.map(p => p.id));
    report.minimumReview = queue.filter(row => ids.has(row.id));
  }
  // Stable sort preserves catalog ID order for entries tied on both counts.
  queue.sort((a, b) => b.uncovered.length - a.uncovered.length || b.briefs.length - a.briefs.length);
  return report;
}

// Follow candidate projects to their current readers from each unmatched
// brief. A maximum assignment has no spare slot reachable this way.
function conflicts(unassigned, eligible, readers, capacity) {
  const groups = [];
  for (const start of unassigned) {
    const briefs = new Set([start]);
    const projects = new Set();
    for (const brief of briefs) {
      for (const project of eligible.get(brief)) {
        if (projects.has(project)) continue;
        projects.add(project);
        for (const reader of readers.get(project)) briefs.add(reader);
      }
    }
    // Several unmet requests can compete for the same pool. Count it once.
    for (let i = groups.length - 1; i >= 0; i--) {
      const other = groups[i];
      if (![...other.projects].some(project => projects.has(project))) continue;
      for (const p of other.projects) projects.add(p);
      for (const b of other.briefs) briefs.add(b);
      groups.splice(i, 1);
    }
    groups.push({ briefs, projects });
  }
  return groups.map(({ briefs, projects }) => ({
    briefs: [...eligible.keys()].filter(id => briefs.has(id)),
    projects: [...readers.keys()].filter(p => projects.has(p)).map(p => p.id),
    slots: projects.size * capacity,
    shortfall: briefs.size - projects.size * capacity,
  }));
}

function checkCapacity(capacity) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20) {
    throw new Error('Use a capacity of 1 to 20 briefs per project');
  }
}

// Move a previous brief only after finding a complete reassignment path.
export function distinctReadings(catalog, input, { capacity = 1, explain = false } = {}) {
  checkCapacity(capacity);
  return assign(batchByProject(catalog, input), capacity, explain);
}

// Reuse a single evaluated snapshot for every capacity trial.
function assign({ projects, projectCount, ...batch }, capacity, explain = false) {
  const eligible = new Map(batch.briefs.map(({ id }) =>
    [id, projects.filter(p => p.briefs.includes(id))]));
  const readers = new Map(projects.map(p => [p, new Set()]));
  function place(brief, tried) {
    for (const p of eligible.get(brief)) {
      if (tried.has(p)) continue;
      tried.add(p);
      const current = readers.get(p);
      if (current.size < capacity) {
        current.add(brief);
        return true;
      }
      for (const previous of current) {
        if (!place(previous, tried)) continue;
        current.delete(previous);
        current.add(brief);
        return true;
      }
    }
    return false;
  }
  const unassigned = [];
  for (const { id, total } of batch.briefs) {
    if (total && !place(id, new Set())) unassigned.push(id);
  }
  const chosen = new Map();
  for (const [project, briefs] of readers) {
    for (const brief of briefs) chosen.set(brief, project);
  }
  const assignments = [];
  for (const { id: brief } of batch.briefs) {
    if (!chosen.has(brief)) continue;
    const { id, source, boundary } = chosen.get(brief);
    assignments.push({ brief, id, source, boundary });
  }
  return { ...batch, candidateCount: projectCount, assignments, unassigned,
    ...(capacity > 1 || explain ? { capacity } : {}),
    ...(explain ? { conflicts: conflicts(unassigned, eligible, readers, capacity) } : {}) };
}

export function minimumCapacity(catalog, input) {
  const batch = batchByProject(catalog, input);
  const count = batch.queryCount - batch.emptyCount;
  if (!count) return { ...assign(batch, 1), capacity: null, lowerLimit: null };

  // A feasible assignment stays feasible when more slots are available.
  let low = 1, high = count;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (assign(batch, mid).unassigned.length) low = mid + 1;
    else high = mid;
  }
  const lowerLimit = low === 1 ? null : {
    capacity: low - 1, conflicts: assign(batch, low - 1, true).conflicts,
  };
  return { ...assign(batch, low), capacity: low, lowerLimit };
}

export function readingFallbacks(catalog, input, capacity = 1) {
  checkCapacity(capacity);
  const batch = batchByProject(catalog, input);
  const plan = assign(batch, capacity);
  if (capacity > 1) {
    // Removing a shared project can displace several readers at once.
    // Solve for the original readers together. Never sacrifice one for a waiting brief.
    const prior = new Map(plan.assignments.map(row => [row.brief, row.id]));
    const briefs = batch.briefs.filter(b => prior.has(b.id));
    const fallbacks = [...new Set(prior.values())].map(removed => {
      const projects = batch.projects.filter(p => p.id !== removed);
      const trial = assign({ briefs, projects, projectCount: projects.length }, capacity, true);
      const shortfall = trial.unassigned.length;
      const moves = shortfall ? [] : trial.assignments.filter(row => prior.get(row.brief) !== row.id);
      return { removed, recoverable: !shortfall, shortfall, conflicts: trial.conflicts, moves };
    });
    return { ...plan, fallbacks };
  }
  const occupied = new Map(plan.assignments.map(row => [row.id, row]));
  // Each trial loses one source from the original assignment. Follow
  // occupied alternatives breadth-first to move the fewest readers.
  const fallbacks = plan.assignments.map(({ id: removed, brief }) => {
    const reached = new Set([removed]);
    const queue = [{ brief, moves: [] }];
    for (const path of queue) {
      for (const { id, source, boundary, briefs } of batch.projects) {
        if (reached.has(id) || !briefs.includes(path.brief)) continue;
        reached.add(id);
        const moves = [...path.moves, { brief: path.brief, id, source, boundary }];
        const holder = occupied.get(id);
        if (!holder) return { removed, recoverable: true, moves, blockedBriefs: [] };
        queue.push({ brief: holder.brief, moves });
      }
    }
    // All alternatives lead back to a reader in this closed group.
    return { removed, recoverable: false, moves: [], blockedBriefs: queue.map(row => row.brief) };
  });
  return { ...plan, fallbacks };
}

export function overlappingBriefs(catalog, input) {
  const { projects, projectCount, ...batch } = batchByProject(catalog, input);
  const pairs = [];
  for (const [index, left] of batch.briefs.entries()) {
    for (const right of batch.briefs.slice(index + 1)) {
      const shared = projects.filter(p => p.briefs.includes(left.id) && p.briefs.includes(right.id)).map(p => p.id);
      if (!shared.length) continue;
      const allLeft = shared.length === left.total;
      const allRight = shared.length === right.total;
      const relation = allLeft && allRight ? 'same' : allLeft ? 'left subset' : allRight ? 'right subset' : 'partial';
      pairs.push({ left: left.id, right: right.id, relation, shared });
    }
  }
  return { ...batch, candidateCount: projectCount, pairs };
}
