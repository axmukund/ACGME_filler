// Extract option lists from a saved ADS "Add Cases" page into a spec JSON.
// Usage: node test/extract-spec.js "<saved.html>" [test/spec.local.json]
// Output holds account-specific names (sites, supervisors): keep it local.
const fs = require('fs');
const [src, dest = __dirname + '/spec.local.json'] = process.argv.slice(2);
const html = fs.readFileSync(src, 'utf8');
const dec = s => s.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const attr = (tag, n) => (tag.match(new RegExp(`\\b${n}="([^"]*)"`)) || [])[1];

const skip = ['Residents', 'ResidentProcedureCaseTemplateId', 'procedures'];
const selects = [...html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)]
  .map(m => ({ id: attr(m[1], 'id'), options: [...m[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g)].map(o => ({ value: attr(o[1], 'value') ?? '', label: dec(o[2]) })) }))
  .filter(s => s.id && !skip.includes(s.id));

const procs = [...html.matchAll(/<input\b[^>]*cbprocedureid[^>]*>/g)].map(m => ({
  id: attr(m[0], 'id'), area: dec(attr(m[0], 'data-area') || 'Procedures'), label: dec(attr(m[0], 'data-type') || ''),
}));

const block = html.split('id="RRCCaseTypes"')[1] || '';
const radios = block.split('list-group-item list-group-item-collapse').slice(1).map(chunk => {
  const label = dec((chunk.match(/clearRadioLabel[^>]*>([\s\S]*?)<\/label>/) || [])[1] || 'Case type');
  const options = [...chunk.matchAll(/<input\b([^>]*type="radio"[^>]*)>([^<]*)<\/label>/g)].map(o => ({ value: attr(o[1], 'id'), label: dec(o[2]) }));
  return { key: label, options };
}).filter(g => g.options.length);

fs.writeFileSync(dest, JSON.stringify({ selects, radios, procs }, null, 1));
console.log(`selects ${selects.length}, radios ${radios.length}, procs ${procs.length} -> ${dest}`);
