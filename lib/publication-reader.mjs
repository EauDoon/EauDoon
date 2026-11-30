import { createHash } from 'node:crypto';

const escape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);

const labels = {
  summary: 'Catalog summary', boundary: 'Maintainer assessment',
  supported: 'Supported', partial: 'Partial support', uncited: 'Uncited',
  supports: 'Supporting passage', context: 'Context', limits: 'Limiting passage',
};

function pinnedUrl(project) {
  const {id, revision, sourceUrl} = project;
  const url = `https://github.com/EauDoon/${id}/blob/${revision}/README.md`;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(id) || !/^[a-f0-9]{40}$/.test(revision) || url !== sourceUrl) {
    throw new Error('Publication reader requires a pinned public README');
  }
  return url;
}

function citation(url, ref) {
  const {start, end, relation} = ref;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start
      || !['supports','context','limits'].includes(relation)) throw new Error('Invalid publication citation');
  const range = start === end ? `line ${start}` : `lines ${start}–${end}`;
  const hash = start === end ? `#L${start}` : `#L${start}-L${end}`;
  return `<li><a href="${escape(url + hash)}" rel="noreferrer">${labels[relation]} · ${range}</a></li>`;
}

function renderClaim(claim, url) {
  const basis = {summary:'catalog-summary', boundary:'maintainer-assessment'};
  if (!Object.hasOwn(basis, claim.kind) || basis[claim.kind] !== claim.basis) throw new Error('Invalid publication claim basis');
  const parts = claim.parts.map(part => {
    if (!['supported','partial','uncited'].includes(part.assessment)) throw new Error('Invalid publication assessment');
    const citations = part.citations.map(ref => citation(url, ref));
    return `<div class="part" data-assessment="${part.assessment}"><p class="assessment">${labels[part.assessment]}</p>
<p class="statement">${escape(part.text)}</p>
${citations.length ? '<ul aria-label="Source citations">' + citations.join('') + '</ul>' : ''}</div>`;
  });
  return `<section class="claim"><h3>${labels[claim.kind]}</h3>\n${parts.join('\n')}</section>`;
}

function identifiers(items) {
  return '<dl>' + items.map(([label, value]) => `<div><dt>${label}</dt><dd><code>${escape(value)}</code></dd></div>`).join('') + '</dl>';
}

function renderProject(project) {
  const url = pinnedUrl(project);
  const identity = identifiers([['Commit',project.revision],['Source SHA-256',project.sourceDigest],['Packet SHA-256',project.packetDigest]]);
  return `<article data-project="${escape(project.id)}"><h2>${escape(project.id)}</h2>
<p class="meta">Reviewed ${escape(project.reviewedOn)} · <a href="${escape(url)}" rel="noreferrer">Pinned README</a></p>
${project.claims.map(claim => renderClaim(claim, url)).join('\n')}
<details><summary>Source and packet identifiers</summary>${identity}</details></article>`;
}

// File contents are never interpolated into the script. Without JavaScript all
// statements, labels, identifiers, and citations remain available.
const filters = String.raw`const byId = id => document.getElementById(id);
const search = byId('search');
const assessment = byId('assessment');
const projects = Array.from(document.querySelectorAll('article'));
function update() {
  const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  let projectCount = 0;
  let partCount = 0;
  for (const project of projects) {
    let visible = false;
    for (const claim of project.querySelectorAll('.claim')) {
      let matching = false;
      for (const part of claim.querySelectorAll('.part')) {
        const text = (project.dataset.project + ' ' + part.querySelector('.statement').textContent).toLowerCase();
        const match = (!assessment.value || assessment.value === part.dataset.assessment) && words.every(word => text.includes(word));
        part.hidden = !match;
        if (match) {
          partCount++;
          matching = true;
        }
      }
      claim.hidden = !matching;
      if (matching) visible = true;
    }
    project.hidden = !visible;
    if (visible) projectCount++;
  }
  byId('result-count').textContent = projectCount
    ? projectCount + (projectCount === 1 ? ' project · ' : ' projects · ') + partCount + (partCount === 1 ? ' claim part' : ' claim parts')
    : 'No matching claim parts. Clear the filters to see the full publication.';
}
search.addEventListener('input', update);
assessment.addEventListener('change', update);
byId('clear').addEventListener('click', () => {
  search.value = '';
  assessment.value = '';
  update();
  search.focus();
});
byId('filters').hidden = false;
update();`;

const styles = `:root{color-scheme:light dark;--page:#f4f2eb;--card:#fffef8;--ink:#172a23;--line:#aeb9af;--accent:#075743}
*{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--page);font:1rem/1.55 system-ui,sans-serif}
main{max-width:64rem;margin:auto;padding:clamp(1rem,4vw,3rem);overflow-wrap:anywhere}
header{padding-bottom:1rem;border-bottom:2px solid var(--ink)}h1{margin:0;font:normal clamp(2.4rem,7vw,4rem)/1.1 Georgia,serif}
h2{font-size:1.5rem;margin:0}h3{font-size:1.12rem;margin:1.25rem 0 .35rem}
.meta,.assessment{font:.88rem/1.45 ui-monospace,monospace}.meta{margin:.35rem 0}
article{margin:1.1rem 0;padding:clamp(.9rem,2.6vw,1.6rem);background:var(--card);border:1px solid var(--line);border-radius:.4rem}
.part{margin:.6rem 0 1rem;border-left:3px solid var(--line);padding-left:.9rem}
.part[data-assessment=supported]{border-left-color:var(--accent)}.assessment{margin:0;font-weight:650}.statement{margin:.2rem 0;max-width:74ch}
ul{margin:.35rem 0;padding-left:1.3rem}a{color:var(--accent);text-underline-offset:.12em}
details{margin:.9rem 0 .2rem}summary,button{cursor:pointer}dl{margin:.5rem 0}dl div{display:grid;grid-template-columns:9rem minmax(0,1fr);gap:.4rem}dd{margin:0}code{font:.86rem/1.5 ui-monospace,monospace}
#filters{display:flex;gap:.7rem;align-items:end;flex-wrap:wrap;margin:1.2rem 0 .3rem}label{display:grid;gap:.2rem;max-width:100%;font-weight:600}
input,button,select{font:inherit;max-width:100%;min-height:2.75rem;padding:.3rem .6rem;border:1px solid var(--line);border-radius:.3rem;background:var(--card);color:inherit}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}[hidden]{display:none!important}
@media(max-width:32rem){dl div{display:block;margin:.5rem 0}}
@media(prefers-color-scheme:dark){:root{--page:#15231e;--card:#202f28;--ink:#edf4ed;--line:#667769;--accent:#9ee2bf}}`;

const cspHash = text => createHash('sha256').update(text).digest('base64');

export function renderPublication(verified) {
  const editionPins = identifiers([['Edition SHA-256',verified.editionDigest],['Proposal SHA-256',verified.proposalDigest],['Inventory SHA-256',verified.inventoryDigest]]);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${cspHash(filters)}'; style-src 'sha256-${cspHash(styles)}'; base-uri 'none'; form-action 'none'">
<meta http-equiv="x-dns-prefetch-control" content="off"><meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Publication evidence · EauDoon</title>
<style>${styles}</style></head><body><main><header><h1>Publication evidence</h1>
<p class="meta">Edition ${escape(verified.editionDate)} · Inventory ${escape(verified.inventoryDate)}</p>
<p>Each claim part carries its recorded assessment. Citation links open the corresponding README lines on GitHub.</p>
<details><summary>Edition, proposal and inventory identifiers</summary>${editionPins}</details></header>
<section id="filters" aria-label="Filter claim parts" hidden>
<label>Search projects and claims<input id="search" type="search" maxlength="200"></label>
<label for="assessment"><span id="assessment-label">Assessment</span><select id="assessment" aria-labelledby="assessment-label">
<option value="">Any assessment</option><option value="supported">Supported</option><option value="partial">Partial support</option><option value="uncited">Uncited</option></select></label>
<button id="clear" type="button">Clear filters</button></section>
<p id="result-count" role="status">${verified.projects.length} projects in this publication.</p>
${verified.projects.map(renderProject).join('\n')}
</main><script>${filters}</script></body></html>\n`;
}
