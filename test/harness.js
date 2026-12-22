// Shared test setup: builds the option spec from a saved ADS Add Cases page
// (default ~/Downloads/ACGME ADS Form.html, or the path in ACGME_FORM / argv[2]).
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const { parseCase } = require('../parser.js');

const saved = process.argv[2] || process.env.ACGME_FORM || path.join(os.homedir(), 'Downloads', 'ACGME ADS Form.html');
const specFile = path.join(__dirname, 'spec.local.json');
if (!fs.existsSync(specFile) || process.argv[2] || process.env.ACGME_FORM)
  cp.execFileSync('node', [path.join(__dirname, 'extract-spec.js'), saved, specFile], { stdio: 'inherit' });
const raw = JSON.parse(fs.readFileSync(specFile, 'utf8'));

const spec = {
  selects: raw.selects.map(s => ({ key: s.id, options: s.options })),
  radios: raw.radios.map(r => ({ key: r.key, options: r.options })),
  procs: raw.procs.map(p => ({ key: p.id, label: p.label, area: p.area })),
};
const sel = id => raw.selects.find(s => s.id === id);
const labelOf = (id, value) => sel(id).options.find(o => o.value === value)?.label;
const procLabel = new Map(raw.procs.map(p => [p.id, p.label]));
const radioLabel = new Map(raw.radios.flatMap(r => r.options.map(o => [o.value, o.label])));

// Fixed clock so year-less dates are deterministic: "today" is 2026-12-21.
const NOW = new Date(2026, 11, 21);

// Parse and translate the result back to option labels. Absent fields are undefined/[].
function run(text, opts = {}) {
  const r = parseCase(text, spec, { now: NOW, ...opts });
  const pick = id => { const x = r.selects.find(s => s.key === id); return x ? labelOf(id, x.value) : undefined; };
  return {
    r, got: {
      d: r.date ?? undefined, id: r.caseId ?? undefined, s: pick('Institutions'), att: pick('Attendings'), a: pick('PatientTypes'),
      r: r.radios.map(x => radioLabel.get(x.value)).sort(),
      p: r.procs.map(k => procLabel.get(k)).sort(),
    },
  };
}

// Compare a result with an expectation {d,id,s,att,a,r,p}; returns a list of differences.
function diff(got, c) {
  const want = { d: c.d, id: c.id, s: c.s, att: c.att, a: c.a, r: [...(c.r || [])].sort(), p: [...(c.p || [])].sort() };
  if (c.att && got.att && c.att.toLowerCase() === got.att.toLowerCase()) got = { ...got, att: c.att };
  return Object.keys(want).filter(k => JSON.stringify(got[k]) !== JSON.stringify(want[k]))
    .map(k => `   ${k}: wanted ${JSON.stringify(want[k])}\n      got    ${JSON.stringify(got[k])}`);
}

module.exports = { raw, spec, sel, run, diff, parseCase, procLabel, radioLabel, labelOf, NOW };
