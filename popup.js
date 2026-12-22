const $ = s => document.querySelector(s);
const message = $('#message'), main = $('main'), nl = $('#nl'), edit = $('#edit');
// The next two lines are the only environment-specific bits (the browser test swaps them).
const ADS_URL = /^https:\/\/apps\.acgme\.org\/ads\/CaseLogs\/CaseEntry\//;
const getTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

let tab, spec;
let procs = [], selects = [], segs = [], activeArea = null;
let dateEl = null, caseEl = null, commentsEl = null;
const SINGLE_CHOICE = /^(?:ASA Physical Status|Procedure category)/i;   // one chip at a time
const dirty = new Set();          // controls the user changed by hand: typing never overwrites them
const baseline = new Map();       // control -> value the ADS form had when the popup opened

// Runs in the page: read current form state.
function readForm() {
  const form = document.querySelector('form[action*="CaseEntry/Insert"]');
  if (!form) return null;
  const text = el => el?.textContent.trim() || '';
  const groups = {};
  for (const el of form.querySelectorAll('input.cbprocedureid')) {
    (groups[el.dataset.area || 'Procedures'] ??= []).push({
      id: el.id, label: el.dataset.type || text(el.parentElement), checked: el.checked,
    });
  }
  const skip = ['Residents', 'ResidentProcedureCaseTemplateId', 'procedures'];
  const selects = [...form.querySelectorAll('select')].filter(e => e.id && !skip.includes(e.id)).map(e => ({
    id: e.id,
    label: text(e.closest('.col-4, .col-6, .col-12')?.querySelector('label')) || e.id,
    value: e.value,
    options: [...e.options].map(o => ({ value: o.value, label: text(o) })),
  }));
  const val = el => el ? { id: el.id, value: el.value } : null;
  const caseLabel = [...form.querySelectorAll('label')].find(e => text(e).startsWith('Case ID'));
  const radios = [...form.querySelectorAll('#RRCCaseTypes .list-group-item')].map(g => ({
    label: text(g.querySelector('.clearRadioLabel')) || 'Case type',
    name: g.querySelector('input[type=radio]')?.name,
    options: [...g.querySelectorAll('input[type=radio]')].map(e => ({ id: e.id, label: text(e.parentElement), checked: e.checked })),
  })).filter(g => g.name);
  return {
    groups, selects, radios,
    comments: val(form.querySelector('#Comments')),
    date: val(form.querySelector('.ProcedureDate input')),
    caseId: val(caseLabel?.parentElement.querySelector('input[type=text]')),
  };
}

// Runs in the page's own JS world (so it can reach ADS's jQuery/select2): apply the chosen
// values, then read them back. Never submits.
function applyForm(values, checks, radios) {
  const form = document.querySelector('form[action*="CaseEntry/Insert"]');
  if (!form) return null;
  const fire = (el, ...types) => types.forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));
  const $ = window.jQuery;
  const failed = [];
  for (const v of values) {
    const el = document.getElementById(v.id);
    if (!el || !form.contains(el)) { failed.push(v.id); continue; }
    if (el.value !== v.value) {
      el.value = v.value;
      fire(el, 'input', 'change');
      // select2 only redraws its display on this namespaced event.
      if ($ && $(el).data('select2')) $(el).trigger('change.select2');
    }
    if (el.value !== v.value) failed.push(v.id);
  }
  for (const r of radios) {
    const opts = [...form.querySelectorAll('input[type=radio]')].filter(e => e.name === r.name);
    if (r.id) {
      const el = opts.find(e => e.id === r.id);
      if (el && !el.checked) el.click();
      if (!el?.checked) failed.push(r.id);
    } else {
      for (const el of opts) if (el.checked) { el.checked = false; fire(el, 'change'); }
    }
  }
  for (const c of checks) {
    const el = document.getElementById(c.id);
    if (!el || !form.contains(el)) { failed.push(c.id); continue; }
    if (el.checked !== c.checked) el.click();
    if (el.checked !== c.checked) failed.push(c.id);
  }
  return { failed };
}

function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
}
const pressed = b => b.getAttribute('aria-pressed') === 'true';

// ---- controls ------------------------------------------------------------
function textInput(label, item, kind) {
  if (!item) return null;
  const input = h('input', { type: 'text', value: item.value, placeholder: label });
  input.dataset.field = item.id;
  input.dataset.kind = kind;
  baseline.set(input, item.value);
  input.addEventListener('input', () => { dirty.add(input); renderSummary(); });
  if (kind === 'date') dateEl = input; else caseEl = input;
  return h('label', { className: 'f' }, label, input);
}

function select(item) {
  const sel = h('select', {}, ...item.options.map(o => h('option', { value: o.value, textContent: o.label })));
  sel.value = item.value;
  sel.dataset.field = item.id;
  sel._label = item.label;
  sel._required = item.options[0]?.value === '';
  baseline.set(sel, sel.value);
  sel.addEventListener('change', () => { dirty.add(sel); renderSummary(); });
  selects.push(sel);
  return h('label', { className: 'f' }, item.label, sel);
}

function setSeg(seg, id) {
  seg.dataset.value = id;
  seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', !!id && b.dataset.id === id));
}

function segmented(group) {
  const seg = h('div', { className: 'seg' });
  seg.dataset.radio = group.name;
  for (const o of group.options) {
    const b = h('button', { type: 'button', textContent: o.label });
    b.dataset.id = o.id;
    seg.append(b);
  }
  seg._label = group.label;
  setSeg(seg, group.options.find(o => o.checked)?.id || '');
  baseline.set(seg, seg.dataset.value);
  seg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    setSeg(seg, pressed(b) ? '' : b.dataset.id);
    dirty.add(seg);
    renderSummary();
  });
  segs.push(seg);
  return h('div', { className: 'seg-row' }, h('span', { textContent: group.label }), seg);
}

function renderProcedures(groups) {
  const tabs = $('#tabs'), chips = $('#chips');
  for (const [area, items] of Object.entries(groups)) {
    for (const item of items) {
      const b = h('button', { type: 'button', textContent: item.label });
      b.dataset.id = item.id;
      b.dataset.area = area;
      b.dataset.search = `${area} ${item.label}`.toLowerCase();
      b.setAttribute('aria-pressed', item.checked);
      baseline.set(b, item.checked);
      procs.push(b);
      chips.append(b);
    }
    const t = h('button', { type: 'button', textContent: area });
    t.dataset.area = area;
    tabs.append(t);
  }
  activeArea = Object.keys(groups)[0] ?? null;
  chips.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    b.setAttribute('aria-pressed', !pressed(b));
    dirty.add(b);
    refreshProcedures();
    renderSummary();
  });
  tabs.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    activeArea = b.dataset.area;
    $('#search').value = '';
    refreshProcedures();
  });
  $('#search').addEventListener('input', refreshProcedures);
  refreshProcedures();
}

function refreshProcedures() {
  const q = $('#search').value.toLowerCase().trim();
  for (const b of procs) b.hidden = q ? !b.dataset.search.includes(q) : b.dataset.area !== activeArea;
  for (const t of $('#tabs').children) {
    const n = procs.filter(b => b.dataset.area === t.dataset.area && pressed(b)).length;
    t.setAttribute('aria-selected', !q && t.dataset.area === activeArea);
    t.replaceChildren(t.dataset.area, ...(n ? [h('b', { textContent: n })] : []));
  }
}

// ---- summary pills ---------------------------------------------------------
function openEdit(el, area) {
  edit.open = true;
  if (area) { activeArea = area; $('#search').value = ''; refreshProcedures(); }
  if (el) {
    el.focus();
    const wrap = el.closest('label.f');
    wrap?.classList.add('flash');
    setTimeout(() => wrap?.classList.remove('flash'), 1200);
  }
}

function pill(text, cls, onClick, x) {
  const p = h('button', { type: 'button', className: 'pill ' + cls, title: x ? 'Click to remove' : 'Click to edit' }, text);
  if (x) p.append(h('span', { className: 'x', textContent: '×' }));
  // Removing/restoring a pill hands the keyboard back to the case box, so Enter still fills.
  p.addEventListener('click', () => { onClick(); if (cls === 'gone' || x) nl.focus(); });
  return p;
}

// Pills: highlighted = set by you or the text; muted = already on the ADS form;
// struck through = will be cleared by Fill (click to keep it).
const tidy = t => t.replace(/^[a-e]\.\s+/, '').replace(/>=/g, '≥').replace(/\s*\(.*?\)\s*$/, '');
function renderSummary() {
  const out = [];
  const changed = c => c.value !== baseline.get(c);
  const optText = s => s.options[s.selectedIndex]?.textContent.trim() || '';
  if (dateEl?.value) out.push(pill(dateEl.value, changed(dateEl) ? 'meta' : 'base', () => openEdit(dateEl)));
  else if (dateEl) out.push(pill('+ Date', 'need', () => openEdit(dateEl)));
  if (caseEl?.value) out.push(pill('ID ' + caseEl.value, 'meta', () => openEdit(caseEl)));
  for (const s of selects) {
    if (s.value === '') { if (s._required) out.push(pill('+ ' + s._label.replace(/\*$/, ''), 'need', () => openEdit(s))); continue; }
    const t = optText(s);
    if (/^\d+$/.test(t) && !changed(s)) continue;        // e.g. Case Year: only worth showing if altered
    out.push(pill(tidy(t), changed(s) ? 'meta' : 'base', () => openEdit(s)));
  }
  const asaArea = procs.find(b => /^ASA/i.test(b.dataset.area))?.dataset.area;
  if (!procs.some(b => pressed(b) && b.dataset.area === asaArea)) out.push(pill('+ ASA', 'need', () => openEdit(null, asaArea)));
  for (const b of procs) {
    const on = pressed(b), was = baseline.get(b) === true || baseline.get(b) === 'true';
    const asa = /^ASA/i.test(b.dataset.area);
    if (on) out.push(pill(b.textContent, !was ? (asa ? 'meta' : '') : 'base', () => { b.setAttribute('aria-pressed', false); dirty.add(b); refreshProcedures(); renderSummary(); }, true));
    else if (was) out.push(pill(b.textContent, 'gone', () => { b.setAttribute('aria-pressed', true); dirty.add(b); refreshProcedures(); renderSummary(); }));
  }
  for (const g of segs) {
    const b = g.querySelector('button[aria-pressed=true]');
    if (b) out.push(pill(b.textContent, g.dataset.value === baseline.get(g) ? 'base' : '', () => { setSeg(g, ''); dirty.add(g); renderSummary(); }, true));
    else if (baseline.get(g)) out.push(pill(g.querySelector(`[data-id="${baseline.get(g)}"]`).textContent, 'gone', () => { setSeg(g, baseline.get(g)); dirty.add(g); renderSummary(); }));
  }
  $('#sum').replaceChildren(...out);
}

// ---- live parsing ---------------------------------------------------------
function resetToBaseline() {
  for (const [c, v] of baseline) {
    if (dirty.has(c)) continue;
    if (c.tagName === 'SELECT' || c.tagName === 'INPUT' && c.dataset.kind) c.value = v;
    else if (c.dataset.radio !== undefined) setSeg(c, v);
    else c.setAttribute('aria-pressed', v);
  }
}

function parseText() {
  const text = nl.value.trim();
  resetToBaseline();
  const unm = $('#unm');
  if (!text) { unm.hidden = true; refreshProcedures(); renderSummary(); return; }
  const r = parseCase(text, spec);
  for (const x of r.selects) if (!dirty.has(x.key)) x.key.value = x.value;
  for (const x of r.radios) if (!dirty.has(x.key)) setSeg(x.key, x.value);
  for (const b of r.procs) {
    if (dirty.has(b)) continue;
    if (SINGLE_CHOICE.test(b.dataset.area))
      for (const o of procs) if (o !== b && o.dataset.area === b.dataset.area && !dirty.has(o)) o.setAttribute('aria-pressed', false);
    b.setAttribute('aria-pressed', true);
  }
  if (r.date && dateEl && !dirty.has(dateEl)) dateEl.value = r.date;
  if (r.caseId && caseEl && !dirty.has(caseEl)) caseEl.value = r.caseId;
  if (r.procs.length) activeArea = r.procs[0].dataset.area;
  refreshProcedures();
  renderSummary();
  const words = [...new Set(r.unmatched)].filter(w => w.length > 1 || /\d/.test(w));
  unm.hidden = !words.length;
  if (words.length) unm.replaceChildren('Not matched: ', h('b', { textContent: words.join('  ') }));
  setStatus('');
}

function setStatus(msg, cls = '') { const s = $('#status'); s.textContent = msg; s.className = cls; }

function reset() {
  dirty.clear();
  nl.value = '';
  $('#search').value = '';
  parseText();
  setStatus('');
  nl.focus();
}

// ---- init -----------------------------------------------------------------
async function init() {
  try {
    tab = await getTab();
    if (!tab?.url || !ADS_URL.test(tab.url))
      throw Error('Open the ACGME Add Cases page, then open this extension.');
    const [{ result: model }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readForm });
    if (!model) throw Error('Could not find the case entry form. Open Add Cases and try again.');

    const top = $('#top');
    top.append(...[textInput('Case ID', model.caseId, 'caseid'), textInput('Date (MM/DD/YYYY)', model.date, 'date'), ...model.selects.map(select)].filter(Boolean));
    $('#radios').append(...model.radios.map(segmented));
    renderProcedures(model.groups);
    if (model.comments) {
      commentsEl = $('#comments');
      commentsEl.value = model.comments.value;
      commentsEl.dataset.field = model.comments.id;
      commentsEl.hidden = false;
    }
    spec = {
      selects: selects.map(s => ({ key: s, options: [...s.options].map(o => ({ value: o.value, label: o.textContent })) })),
      radios: segs.map(s => ({ key: s, options: [...s.children].map(b => ({ value: b.dataset.id, label: b.textContent })) })),
      procs: procs.map(b => ({ key: b, label: b.textContent, area: b.dataset.area })),
    };
    message.textContent = '';
    main.hidden = false;
    renderSummary();
    nl.focus();
  } catch (e) {
    message.textContent = e.message;
  }
}

async function fill() {
  const values = [...document.querySelectorAll('[data-field]')].map(e => ({ id: e.dataset.field, value: e.value }));
  const checks = procs.map(b => ({ id: b.dataset.id, checked: pressed(b) }));
  const radios = segs.map(e => ({ name: e.dataset.radio, id: e.dataset.value }));
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, args: [values, checks, radios], func: applyForm, world: 'MAIN',
    });
    if (!result) return setStatus('The form is no longer available.', 'err');
    if (result.failed.length) {
      const name = id => document.querySelector(`[data-field="${id}"]`)?._label || procs.find(b => b.dataset.id === id)?.textContent || id;
      return setStatus('Could not set: ' + result.failed.map(name).join(', '), 'err');
    }
    setStatus('Filled. Review on ACGME, then submit.', 'ok');
  } catch (e) {
    setStatus('Could not fill the form: ' + e.message, 'err');
  }
}

nl.addEventListener('input', parseText);
nl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); fill(); } });
$('#fill').addEventListener('click', fill);
$('#reset').addEventListener('click', reset);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) fill(); });
init();
