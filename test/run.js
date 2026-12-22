// Run: node test/run.js [path/to/saved-form.html]
// Regression suite: tired-resident cases in cases.js plus one generated case per attending.
// Also checks that these cases exercise every option on the form.
const { raw, sel, run, diff } = require('./harness.js');
const { EVERYDAY } = require('../parser.js');
const { cases } = require('./cases.js');

let fail = 0, total = 0;
const covered = new Set();
for (const c of cases) {
  total++;
  const { got, r } = run(c.t);
  [c.s, c.a, ...(c.r || []), ...c.p].filter(Boolean).forEach(x => covered.add(x));
  const d = diff(got, c);
  if (d.length) { fail++; console.log(`FAIL: ${c.t}\n${d.join('\n')}\n   unmatched words: ${r.unmatched.join(' ') || '-'}`); }
}

// One generated case per attending, written the way people type names.
const atts = sel('Attendings').options.slice(1);
const surname = l => l.split(',')[0].trim().toLowerCase();
const count = new Map();
for (const o of new Map(atts.map(a => [a.label.toLowerCase(), a])).values()) count.set(surname(o.label), (count.get(surname(o.label)) || 0) + 1);
let attFail = 0;
for (const o of atts) {
  const first = o.label.split(',')[1].trim().replace(/\(.*?\)/g, '').trim().toLowerCase();
  const sn = surname(o.label).replace(/\(.*?\)/g, '').trim();
  const bare = count.get(surname(o.label)) === 1 && sn.length >= 3;
  // Surnames that are everyday words (Long, Bell, King ...) need a "Dr" or a first name.
  const forms = bare ? (EVERYDAY.has(sn) ? [`dr ${sn}`, `${first} ${sn}`] : [sn, `dr ${sn}`, `${first} ${sn}`]) : [`${first} ${sn}`];
  for (const f of forms) {
    total++;
    const { got } = run(`ASA 2 GA ${f}`);
    if (got.att?.toLowerCase() !== o.label.toLowerCase() || got.p.join('|') !== ['ASA 2', 'General Maintenance'].sort().join('|')) {
      fail++; attFail++;
      if (attFail <= 15) console.log(`FAIL attending: "ASA 2 GA ${f}" wanted ${o.label}, got ${got.att} / ${got.p}`);
    }
  }
}

const want = [
  ...raw.procs.map(p => p.label),
  ...raw.radios.flatMap(r => r.options.map(o => o.label)),
  ...sel('Institutions').options.slice(1).map(o => o.label),
  ...sel('PatientTypes').options.slice(1).map(o => o.label),
];
const missing = want.filter(w => !covered.has(w));
console.log(`\n${total - fail}/${total} passed (${atts.length} attendings generated; ProcedureYear is intentionally not parsed)`);
if (missing.length) { console.log('Options never exercised by cases.js:\n  ' + missing.join('\n  ')); fail++; }
else console.log(`Coverage: all ${want.length} procedure/case-type/site/age options exercised, plus all attendings.`);
process.exit(fail ? 1 : 0);
