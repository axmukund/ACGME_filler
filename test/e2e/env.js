// Shared helpers for the browser tests.
const path = require('path'), os = require('os');
const { serve, buildExtension, launch } = require('./cdp.js');

// Read the ADS form's state in option-label terms (same shape the parser tests use).
const READ_FORM = `(() => {
  const f = document.querySelector('form[action*="CaseEntry/Insert"]');
  const sel = id => { const e = document.getElementById(id); const o = e && e.options[e.selectedIndex]; return o && o.value !== '' ? o.textContent.trim() : undefined; };
  const s2 = id => { const e = document.getElementById(id); const n = e && e.nextElementSibling; return n && n.classList.contains('select2') ? n.textContent.replace(/\\s+/g, ' ').trim() : null; };
  const date = f.querySelector('.ProcedureDate input');
  const caseLabel = [...f.querySelectorAll('label')].find(e => e.textContent.trim().startsWith('Case ID'));
  const idEl = caseLabel && caseLabel.parentElement.querySelector('input[type=text]');
  return {
    d: date && date.value || undefined, id: idEl && idEl.value || undefined,
    s: sel('Institutions'), att: sel('Attendings'), a: sel('PatientTypes'), year: sel('ProcedureYear'),
    attDisplay: s2('Attendings'),
    r: [...f.querySelectorAll('#RRCCaseTypes input[type=radio]:checked')].map(e => e.parentElement.textContent.trim()).sort(),
    p: [...f.querySelectorAll('input.cbprocedureid:checked')].map(e => e.dataset.type).sort(),
    comments: (f.querySelector('#Comments') || {}).value || '',
    submits: window.__submits,
  };
})()`;

async function start({ headless = true } = {}) {
  const { server, port, hits } = await serve();
  const extDir = path.join(os.tmpdir(), 'acgme-ext');
  const { id } = buildExtension(port, extDir);
  const b = await launch({ extDir });
  const adsUrl = `http://127.0.0.1:${port}/ads/CaseLogs/CaseEntry/Add`;
  const errors = [];
  b.br.on(m => {
    const rec = text => errors.push({ sid: m.sessionId, text });
    if (m.method === 'Runtime.exceptionThrown') rec(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') rec('console.error: ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  });
  const env = {
    b, port, hits, id, adsUrl, errors,
    // Fresh ADS page plus a popup pointed at it.
    async session({ before, width = 560, height = 600, query = '' } = {}) {
      const ads = await b.newPage(adsUrl, { width: 1280, height: 900 });
      await ads.waitFor('!!document.querySelector("form[action*=Insert]") && typeof window.jQuery !== "undefined"', 20000);
      if (before) await ads.eval(before);
      const initial = await ads.eval(READ_FORM);
      const pop = await b.newPage(`chrome-extension://${id}/popup.html`, { width, height }, { clock: '2026-12-21T12:00:00' });
      const tabId = await pop.eval(`chrome.tabs.query({}).then(ts => ts.find(t => t.url && t.url.includes('/CaseEntry/Add')).id)`);
      await pop.eval(`history.replaceState(null, '', '?tab=${tabId}${query}'); location.reload()`).catch(() => {});
      await pop.waitFor('document.readyState === "complete"');
      await pop.waitFor('!document.querySelector("main").hidden || document.querySelector("#message").textContent.length > 0');
      return {
        ads, pop, initial, tabId,
        state: () => ads.eval(READ_FORM),
        async say(text, { fill = true } = {}) {
          await pop.focus('#nl'); await pop.clear('#nl'); await pop.type(text);
          if (fill) { await pop.key('Enter'); await pop.waitFor(`document.querySelector('#status').textContent !== ''`); }
        },
        async close() { await pop.close(); await ads.close(); },
      };
    },
    popupErrors: pop => errors.filter(x => x.sid === pop.sessionId).map(x => x.text),
    async quit() { await b.quit(); server.close(); },
  };
  return env;
}

module.exports = { start, READ_FORM };
