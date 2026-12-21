import { runQuery } from './query.mjs';
import { textSuggestions } from './suggest.mjs';

// A project becomes a match exactly when all of its missing words are
// omitted. Group the shortest such lists without enumerating word subsets.
function wordRepairs(catalog, query) {
  const words = new Map();
  for (const word of query.text.split(/\s+/)) {
    const key = word.toLowerCase();
    if (!words.has(key)) words.set(key, word);
  }
  if (words.size < 2) return [];
  const eligible = runQuery(catalog, { ...query, text: '' });
  const missing = new Map(eligible.map(p => [p.id, []]));
  for (const word of words.values()) {
    const found = runQuery({ projects: eligible }, { ...query, text: word, filters: {}, exclude: [] });
    const ids = new Set(found.map(p => p.id));
    for (const [id, list] of missing) if (!ids.has(id)) list.push(word);
  }
  let shortest = words.size;
  for (const list of missing.values()) shortest = Math.min(shortest, list.length);
  if (shortest === words.size) return [];
  const groups = new Map();
  for (const [id, omittedWords] of missing) {
    if (omittedWords.length !== shortest) continue;
    const key = JSON.stringify(omittedWords);
    if (!groups.has(key)) {
      const text = [...words.values()].filter(word => !omittedWords.includes(word)).join(' ');
      groups.set(key, { text, omittedWords, projects: [] });
    }
    groups.get(key).projects.push(id);
  }
  return [...groups.values()];
}

// There are at most six constraints (text and five filter groups). Removing
// a group can only add matches. Exclusions never participate in this search.
function proposals(rows, query, constraints, current, minimum) {
  const simplify = minimum === undefined;
  let best = Infinity;
  const choices = [];
  for (let mask = 0; mask < 2 ** constraints.length; mask++) {
    const omitted = constraints.filter((_, index) => mask & (1 << index));
    const cost = simplify ? constraints.length - omitted.length : omitted.length;
    if (cost > best) continue;
    const candidate = { ...query, filters: { ...query.filters } };
    for (const key of omitted) {
      if (key === 'text') candidate.text = '';
      else delete candidate.filters[key];
    }
    // Rows retain catalog search order, including every project beyond
    // the first 50 near misses. Excluded projects never enter this list.
    const ids = rows.filter(row => row.failedConstraints.every(key => omitted.includes(key))).map(row => row.id);
    if (simplify ? ids.length !== current : ids.length < minimum) continue;
    if (cost < best) {
      choices.length = 0;
      best = cost;
    }
    choices.push({ omittedConstraints: omitted, query: candidate, matchingIds: ids });
  }
  return choices;
}

export function diagnoseQuery(catalog, query, { words = false, simplify = false, minimum } = {}) {
  if (minimum !== undefined && (!Number.isInteger(minimum) || minimum < 1 || minimum > 1000)) {
    throw new Error('Choose a minimum of 1 to 1000 matches');
  }
  const matches = runQuery(catalog, query); const matched = new Set(matches.map(p => p.id));
  const eligible = runQuery(catalog, { ...query, text: '', filters: {} });
  const constraints = [...(query.text ? ['text'] : []), ...Object.keys(query.filters).sort()];
  const rows = eligible.map(p => ({
    id: p.id,
    failedConstraints: matched.has(p.id) ? [] : constraints.filter(key => runQuery({ projects: [p] }, { version: 1, text: key === 'text' ? query.text : '', filters: key === 'text' ? {} : { [key]: query.filters[key] }, exclude: [] }).length === 0),
  }));
  const nearMisses = rows.filter(row => row.failedConstraints.length)
    .sort((a, b) => a.failedConstraints.length - b.failedConstraints.length);
  // For an empty result, each eligible project needs every one of its
  // failed constraints removed. Group the shortest sets before truncation.
  const minimal = new Map();
  if (!matches.length) {
    for (const {id, failedConstraints} of nearMisses) {
      if (failedConstraints.length !== nearMisses[0].failedConstraints.length) break;
      const key = failedConstraints.join(',');
      if (!minimal.has(key)) minimal.set(key, { omittedConstraints: failedConstraints, projects: [] });
      minimal.get(key).projects.push(id);
    }
  }
  const relaxations = constraints.map(key => {
    const additionalProjects = nearMisses
      .filter(row => row.failedConstraints.length === 1 && row.failedConstraints[0] === key)
      .map(row => row.id);
    return { omittedConstraint: key, matchCount: matches.length + additionalProjects.length, additionalProjects };
  });
  return { assessedOn: catalog.assessedOn, query, matchingIds: matches.map(p => p.id), excludedCount: catalog.projects.length - eligible.length, nearMissCount: nearMisses.length, nearMisses: nearMisses.slice(0, 50), singleConstraintRelaxations: relaxations,
    minimalRelaxations: [...minimal.values()],
    ...(simplify ? { equivalentQueries: proposals(rows, query, constraints, matches.length) } : {}),
    ...(minimum !== undefined ? { target: { minimum, maximum: eligible.length,
      choices: proposals(rows, query, constraints, matches.length, minimum) } } : {}),
    ...(words ? { wordRepairs: matches.length ? [] : wordRepairs(catalog, query) } : {}),
    textSuggestions: textSuggestions(catalog, query),
    note: 'Diagnostic only: the query is unchanged. Exclusions are always preserved. Near misses are ordered by failed-constraint count, not quality; at most 50 are shown.' };
}
