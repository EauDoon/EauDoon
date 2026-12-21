import { publishNewFile } from './publish-file.mjs';
import { markdown } from './discover.mjs';
import { queryReport } from './query.mjs';
import { fingerprint } from './identity.mjs';

export function csvCell(value) {
  let text = String(value);
  if (/^[\s]*[=+@-]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function renderSelection(catalog, query, format) {
  const report = queryReport(catalog, query);
  if (format === 'catalog') {
    if (!report.projects.length) throw new Error('A catalog needs at least one project. Choose a wider selection.');
    const content = JSON.stringify({ ...catalog, projects: report.projects }) + '\n';
    if (Buffer.byteLength(content, 'utf8') > 1024 * 1024) throw new Error('Selection exceeds the catalog reader limit');
    return content;
  }
  if (format === 'task-audit') {
    const tasks = new Map();
    for (const project of catalog.projects) {
      for (const task of project.tasks) {
        if (!tasks.has(task)) tasks.set(task, { total: 0, selected: [] });
        tasks.get(task).total++;
      }
    }
    for (const project of report.projects) {
      for (const task of project.tasks) tasks.get(task).selected.push(project.id);
    }
    const queryId = fingerprint(query);
    const rows = [['task', 'status', 'matched', 'catalog_total', 'selected_ids', 'assessed_on', 'query_sha256']];
    for (const task of [...tasks.keys()].sort()) {
      const { total, selected } = tasks.get(task);
      const status = selected.length === 0 ? 'missing' : selected.length === 1 ? 'single' : 'multiple';
      rows.push([task, status, selected.length, total, selected.join('; '), catalog.assessedOn, queryId]);
    }
    return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  if (format === 'json') return JSON.stringify(report, null, 2) + '\n';
  if (format === 'ndjson') {
    const { projects, ...metadata } = report;
    return [{ kind: 'selection', ...metadata }, ...projects.map(project => ({ kind: 'project', project }))].map(row => JSON.stringify(row)).join('\n') + '\n';
  }
  if (format === 'csv') {
    const queryId = fingerprint(query);
    const rows = [['id','summary','category','runtimes','privacy','boundary','assessed_source','assessed_on','query_sha256'], ...report.projects.map(p => [p.id,p.summary,p.category,p.runtimes.join('; '),p.privacy,p.boundary,p.source.url,catalog.assessedOn,queryId])];
    return rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  if (format === 'markdown') {
    const row = values => '| ' + values.map(markdown).join(' | ') + ' |';
    return ['# Project selection', '', `Static assessment: ${catalog.assessedOn}. ${markdown(catalog.assessment)}`, '', `Query: ${markdown(JSON.stringify(query))}`, '', row(['Project','Purpose','Limit','Assessed source']), row(['---','---','---','---']), ...report.projects.map(p => row([p.id,p.summary,p.boundary,p.source.url])), '', `${report.total} catalog matches. No project was executed.`, ''].join('\n');
  }
  throw new Error('Export format must be json, csv, markdown, ndjson, catalog or task-audit');
}
export function writeNewOutput(path, content) {
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > 4 * 1024 * 1024) throw new Error('Output exceeds 4 MiB limit');
  publishNewFile(path, content);
  return { bytes };
}
