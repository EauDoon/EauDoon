import { createHash } from 'node:crypto';

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

// Edition content stays in escaped HTML. The only executable bytes are this
// fixed filter script, whose hash is included in the document policy.
const filters = String.raw`const controls = document.getElementById('filters');
const keyword = document.getElementById('keyword');
const category = document.getElementById('category');
const status = document.getElementById('status');
const records = Array.from(document.querySelectorAll('article'));
function filter() {
  const terms = keyword.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let count = 0;
  for (const record of records) {
    const text = record.textContent.toLowerCase();
    const matches = (!category.value || category.value === record.dataset.category)
      && terms.every(term => text.includes(term));
    record.hidden = !matches;
    if (matches) count++;
  }
  status.textContent = count === 0
    ? 'No matching records. Clear the filters to see the whole edition.'
    : count + ' of ' + records.length + ' records shown.';
}
keyword.addEventListener('input', filter);
category.addEventListener('change', filter);
document.getElementById('clear').addEventListener('click', () => {
  keyword.value = '';
  category.value = '';
  filter();
  keyword.focus();
});
controls.hidden = false;
filter();`;

// Link only to the edition format's pinned owner README. Preserve the text
// of a record if this renderer receives a malformed source.
function sourceLink(record) {
  const { id, source } = record;
  const expected = `https://github.com/EauDoon/${id}/blob/${source.revision}/README.md`;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(id)
      || !/^[a-f0-9]{40}$/.test(source.revision) || source.url !== expected) return 'Unavailable';
  return `<a href="${escape(expected)}" rel="noreferrer">Pinned README <code>${escape(source.revision)}</code></a>`;
}

function recordHtml(record) {
  const claims = record.claims.map(claim => `<div><dt>${claim.kind === 'summary' ? 'Catalog summary' : 'Maintainer assessment'}</dt><dd>${escape(claim.text)}</dd></div>`).join('\n');
  return `<article data-category="${escape(record.category)}">
<h2>${escape(record.id)}</h2><p class="meta">${escape(record.category)} · Reviewed ${escape(record.reviewedOn)}</p>
<dl>${claims}
<div><dt>Tasks</dt><dd>${record.tasks.map(escape).join(' · ')}</dd></div>
<div><dt>Evidence</dt><dd>${sourceLink(record)}</dd></div></dl></article>`;
}

export function renderReader(edition) {
  const categories = [...new Set(edition.records.map(record => record.category))].sort();
  const options = categories.map(category => `<option value="${escape(category)}">${escape(category)}</option>`).join('\n');
  const digest = createHash('sha256').update(filters).digest('base64');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Evidence edition · EauDoon</title>
<style>
:root { color-scheme:light dark; --page:#f4f2eb; --ink:#172a23; --paper:#fffef8; --line:#aeb9af; --accent:#075743 }
* { box-sizing:border-box }
body { margin:0; color:var(--ink); background:var(--page); font:1rem/1.5 system-ui,sans-serif }
main { max-width:65rem; margin:auto; padding:clamp(1rem,4vw,3rem) }
header { padding-bottom:1rem; border-bottom:2px solid var(--ink) }
h1 { margin:0; font:normal clamp(2.5rem,7vw,4.25rem)/1.1 Georgia,serif }
h2 { margin:0; overflow-wrap:anywhere; font-size:1.4rem }
.meta { margin:.5rem 0; font:.9rem/1.4 ui-monospace,monospace }
#filters { display:flex; flex-wrap:wrap; align-items:end; gap:.8rem; margin:1.3rem 0 }
label { display:grid; gap:.2rem; font-weight:600 }
input, select, button { min-height:2.75rem; max-width:100%; padding:.4rem .6rem; color:inherit; background:var(--paper); border:1px solid var(--line); border-radius:.3rem; font:inherit }
button { cursor:pointer }
article { margin:1rem 0; padding:clamp(.9rem,2.5vw,1.6rem); background:var(--paper); border:1px solid var(--line); border-radius:.4rem }
dl { margin:.85rem 0 0 }
dl div { display:grid; grid-template-columns:5.5rem minmax(0,1fr); gap:.5rem; padding:.35rem 0 }
dt { font-weight:650 }
dd { margin:0; max-width:72ch; overflow-wrap:anywhere }
a { color:var(--accent) }
:focus-visible { outline:3px solid var(--accent); outline-offset:3px }
[hidden] { display:none!important }
@media(max-width:32rem) { dl div { display:block } }
@media(prefers-color-scheme:dark) { :root { --page:#15231e; --ink:#edf4ed; --paper:#202f28; --line:#667769; --accent:#9ee2bf } }
</style></head><body><main><header>
<h1>Evidence edition</h1>
<p class="meta">Edition ${escape(edition.asOf)} · Public inventory ${escape(edition.inventoryDate)}</p>
<p>Summaries describe the pinned project. Maintainer assessments explain limits and may include catalog interpretations. Source links open the assessed README on GitHub.</p>
</header>
<section id="filters" aria-label="Filter records" hidden>
<label for="keyword">Search records<input type="search" id="keyword" maxlength="200"></label>
<label for="category"><span id="category-label">Category</span><select id="category" aria-labelledby="category-label"><option value="">All categories</option>${options}</select></label>
<button type="button" id="clear">Clear filters</button></section>
<p role="status" id="status">${edition.records.length} records in this edition.</p>
${edition.records.map(recordHtml).join('\n')}
</main><script>${filters}</script></body></html>\n`;
}
