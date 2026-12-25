// Run: node test/e2e/run.js
// Real-Chrome test of the extension popup against the saved ADS "Add Cases" page.
// Needs localhost sockets (a local server stands in for apps.acgme.org; Chrome's DevTools port).
// The page is served from site_download/; nothing is sent to the network and nothing is submitted.
const path = require('path');
const { start } = require('./env.js');
const { L } = require('../cases.js');
const { scenarios } = require('../stress.js');
const { G, MAC, SP, EPI, SGA, ETT, VL, ART, CVC, US, EP, A, MB, KP, PARN, TLTP } = L;

const SHOTS = path.join(__dirname, 'shots');
let pass = 0, fail = 0;
const failures = [];
const check = (name, ok, detail = '') => { ok ? pass++ : (fail++, failures.push(`${name}${detail ? '\n     ' + detail : ''}`)); return ok; };
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), `wanted ${JSON.stringify(want)}\n     got    ${JSON.stringify(got)}`);
const sorted = a => [...a].sort();
const pills = pop => pop.eval('[...document.querySelectorAll(".pill")].map(p => p.className.replace("pill ", "").trim() + ":" + p.textContent.replace(/×$/, ""))');

// What the ADS form should look like after a fill: the form's own starting values, overlaid
// with whatever the text set. (The saved page starts with site, attending, age and date filled.)
const overlay = (initial, c) => ({
  d: c.d ?? initial.d, id: c.id ?? initial.id, s: c.s ?? initial.s, att: c.att ?? initial.att, a: c.a ?? initial.a,
  r: sorted(c.r || []), p: sorted(c.p || []),
});
const view = st => ({ d: st.d, id: st.id, s: st.s, att: st.att, a: st.a, r: st.r, p: st.p });

(async () => {
  const env = await start();
  const t0 = Date.now();
  try {
    // ---------------------------------------------------------------- 1. basics
    {
      const s = await env.session();
      check('popup opens on the ADS page', await s.pop.eval('!document.querySelector("main").hidden'));
      check('message hidden when form is read', await s.pop.eval('document.querySelector("#message").offsetHeight === 0'));
      check('case box is focused on open', await s.pop.eval('document.activeElement.id === "nl"'));
      eq('details start collapsed', await s.pop.eval('document.querySelector("#edit").open'), false);
      const h = await s.pop.eval('document.body.scrollHeight');
      check(`compact when closed (${h}px)`, h <= 200, 'popup should be short by default');
      eq('no horizontal overflow', await s.pop.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), true);
      const initial = s.initial;
      eq('every required field starts without a "+" pill except ASA', (await pills(s.pop)).filter(p => p.startsWith('need:')), ['need:+ ASA']);
      eq('form state untouched by opening the popup', view(await s.state()), view(initial));
      await s.pop.shot(path.join(SHOTS, '01-empty.png'), { x: 0, y: 0, width: 560, height: 200 });
      await s.close();
    }
    {
      // Popup on a page that is not the ADS form.
      const other = await env.b.newPage('about:blank', { width: 800, height: 600 });
      const tabId = await (await env.b.newPage(`chrome-extension://${env.id}/popup.html`, { width: 560, height: 600 })).eval('0');
      const pop = await env.b.newPage(`chrome-extension://${env.id}/popup.html`, { width: 560, height: 600 });
      const id = await pop.eval(`chrome.tabs.query({}).then(ts => ts.find(t => t.url === 'about:blank' || t.url === '' || !t.url).id)`);
      await pop.eval(`history.replaceState(null, '', '?tab=${id}'); location.reload()`).catch(() => {});
      await pop.waitFor('document.readyState === "complete"');
      await pop.waitFor('document.querySelector("#message").textContent.length > 0');
      eq('wrong page: friendly message', await pop.eval('document.querySelector("#message").textContent'), 'Open the ACGME Add Cases page, then open this extension.');
      check('wrong page: main hidden', await pop.eval('document.querySelector("main").hidden'));
      await pop.close(); await other.close();
    }

    // ---------------------------------------------------------------- 2. headline examples
    const examples = [
      { t: '09/11/2026 ASA 2 r tka mac spinal markley', d: '09/11/2026', att: 'Markley, John', p: ['ASA 2', MAC, SP] },
      { t: '08/20/2026 ASA 3 cysto LMA mcclung', d: '08/20/2026', att: 'McClung, Laura', p: ['ASA 3', SGA, G] },
      { t: 'ASA 3 GA art line with US, central line, glidescope, neuromonitoring, shimabukuro 07/22/2026', d: '07/22/2026', att: 'Shimabukuro, David', p: ['ASA 3', G, ART, US, CVC, VL, ETT, EP] },
    ];
    for (const ex of examples) {
      const s = await env.session();
      await s.say(ex.t, { fill: false });
      eq(`"${ex.t.slice(0, 40)}…" typing does not touch the form until Enter`, view(await s.state()), view(s.initial));
      await s.pop.key('Enter');
      await s.pop.waitFor('document.querySelector("#status").textContent !== ""');
      const st = await s.state();
      const exp = overlay(s.initial, ex);
      eq(`example: ${ex.t.slice(0, 50)}`, view(st), exp);
      eq('select2 display follows the select', st.attDisplay, st.att);
      eq('status says filled', await s.pop.eval('document.querySelector("#status").className'), 'ok');
      eq('never submitted', st.submits, 0);
      await s.pop.shot(path.join(SHOTS, `02-example-${examples.indexOf(ex) + 1}.png`), { x: 0, y: 0, width: 560, height: 230 });
      await s.close();
    }

    // ---------------------------------------------------------------- 3. parser scenarios, end to end
    {
      const all = scenarios.filter(c => !c.skip && !c.skipDate && c.t);
      const picks = all.filter((c, i) => i % 9 === 0 || c.att || c.id);   // a spread, kept small: each needs a fresh page
      let n = 0;
      for (const c of picks) {
        const s = await env.session();
        await s.say(c.t);
        const st = await s.state();
        const ok = JSON.stringify(view(st)) === JSON.stringify(overlay(s.initial, c)) && st.attDisplay === st.att;
        check(`e2e: ${c.t}`, ok, `wanted ${JSON.stringify(overlay(s.initial, c))}\n     got    ${JSON.stringify(view(st))}`);
        n++;
        await s.close();
      }
      console.log(`  ran ${n} parser scenarios end to end`);
    }

    // ---------------------------------------------------------------- 4. interaction
    {
      // Live preview, idempotent fill, Ctrl/Cmd+Enter, Fill button.
      const s = await env.session();
      await s.say('asa 3 ga lma', { fill: false });
      const live = await pills(s.pop);
      check('live preview shows ASA pill', live.some(p => p.endsWith(':ASA 3')), live.join(' | '));
      check('live preview shows GA + LMA', live.some(p => p.includes('General Maintenance')) && live.some(p => p.includes('Supraglottic')));
      eq('form untouched while typing', view(await s.state()), view(s.initial));
      await s.pop.key('Enter');
      await s.pop.waitFor('document.querySelector("#status").textContent !== ""');
      const first = view(await s.state());
      await s.pop.key('Enter'); await s.pop.key('Enter');
      await new Promise(r => setTimeout(r, 300));
      eq('Enter is idempotent (no chip toggling)', view(await s.state()), first);
      await s.pop.click('#fill');
      await new Promise(r => setTimeout(r, 300));
      eq('Fill button is idempotent', view(await s.state()), first);
      eq('Fill keeps the entered text available for reuse or editing', await s.pop.eval('document.querySelector("#nl").value'), 'asa 3 ga lma');
      await s.pop.eval(`(() => { const m = JSON.parse(localStorage.getItem('acgme-case-macros') || '{}'); m['e2e macro'] = { fields: [], checks: [], radios: [], text: 'asa 3 ga lma' }; localStorage.setItem('acgme-case-macros', JSON.stringify(m)); document.querySelector('#macros').append(new Option('e2e macro', 'e2e macro')); document.querySelector('#macros').value = 'e2e macro'; document.querySelector('#macros').dispatchEvent(new Event('change')); })()`);
      await s.pop.eval(`document.querySelector('#nl').value = 'asa 2 mac'; document.querySelector('#nl').dispatchEvent(new Event('input', { bubbles: true }))`);
      check('freetext can revise a loaded macro', (await pills(s.pop)).some(p => p.endsWith(':ASA 2')));
      eq('chips filled', first.p, sorted(['ASA 3', G, SGA]));
      // Ctrl+Enter from outside the text box.
      await s.pop.eval('document.querySelector("#edit").open = true; document.querySelector("#search").focus()');
      await s.ads.eval(`document.querySelectorAll('input.cbprocedureid:checked').forEach(e => e.click())`);
      await s.pop.key('Enter', { ctrl: true });
      await s.pop.waitFor(`document.querySelector('#status').textContent.startsWith('Filled')`);
      eq('Ctrl+Enter fills from anywhere', (await s.state()).p, first.p);
      await s.close();
    }
    {
      // Manual edits win over later typing; Reset restores the form's own values.
      const s = await env.session();
      await s.pop.click('#edit summary');
      await s.pop.eval(`(() => { const e = document.querySelector('[data-field="Institutions"]'); e.value = [...e.options].find(o => /Mission Bay/.test(o.textContent)).value; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await s.say('kaiser asa 2 ga', { fill: false });
      const pl = await pills(s.pop);
      check('manual site choice is kept over typed site', pl.some(p => p.includes('Mission Bay')) && !pl.some(p => p.includes('Kaiser')), pl.join(' | '));
      await s.pop.click('#reset');
      eq('Reset clears the text', await s.pop.eval('document.querySelector("#nl").value'), '');
      const pl2 = await pills(s.pop);
      check('Reset brings back the form values', pl2.some(p => p.includes('Parnassus')) && !pl2.some(p => p.includes('ASA 2')), pl2.join(' | '));
      eq('Reset refocuses the case box', await s.pop.eval('document.activeElement.id'), 'nl');
      await s.say('kaiser asa 2 ga');
      eq('after Reset typing works again', (await s.state()).s, KP);
      await s.close();
    }
    {
      // Pill interactions: remove a chip, then fill.
      const s = await env.session();
      await s.say('asa 2 ga lma art line', { fill: false });
      const before = (await pills(s.pop)).length;
      await s.pop.eval(`[...document.querySelectorAll('.pill')].find(p => p.textContent.startsWith('General Maintenance')).click()`);
      eq('focus returns to the case box after removing a pill', await s.pop.eval('document.activeElement.id'), 'nl');
      const after = (await pills(s.pop)).length;
      eq('clicking a chip pill removes it', after, before - 1);
      await s.pop.key('Enter');
      await s.pop.waitFor('document.querySelector("#status").textContent !== ""');
      eq('removed chip is not filled; the others are', (await s.state()).p, sorted(['ASA 2', SGA, ART]));
      await s.close();
    }
    {
      // Pre-filled ADS form: inherited values show muted; typing replaces single-choice ASA; clearing works.
      const s = await env.session({ before: `(() => { for (const label of ['ASA 3', 'Epidural']) { const e = [...document.querySelectorAll('input.cbprocedureid')].find(x => x.dataset.type === label); e.click(); } document.querySelector('#CaseTypes_149').click(); })()` });
      eq('pre-filled state read', [s.initial.p, s.initial.r], [sorted(['ASA 3', 'Epidural']), ['Unanticipated']]);
      const pl = await pills(s.pop);
      check('inherited chips are muted', pl.includes('base:ASA 3') && pl.includes('base:Epidural') && pl.includes('base:Unanticipated'), pl.join(' | '));
      await s.say('asa 2 mac', { fill: false });
      const pl2 = await pills(s.pop);
      check('typed ASA replaces the old one visually', pl2.some(p => p.endsWith(':ASA 2')) && pl2.some(p => p.startsWith('gone:ASA 3')), pl2.join(' | '));
      await s.pop.key('Enter');
      await s.pop.waitFor('document.querySelector("#status").textContent !== ""');
      const st = await s.state();
      eq('ASA swapped, other inherited chips kept', st.p, sorted(['ASA 2', 'Epidural', MAC]));
      eq('inherited radio kept', st.r, ['Unanticipated']);
      // remove an inherited chip and a radio, fill again
      await s.pop.eval(`[...document.querySelectorAll('.pill.base')].find(p => p.textContent.startsWith('Epidural')).click()`);
      await s.pop.eval(`[...document.querySelectorAll('.pill')].find(p => p.textContent.startsWith('Unanticipated')).click()`);
      await s.pop.key('Enter');
      await new Promise(r => setTimeout(r, 400));
      const st2 = await s.state();
      eq('removing inherited chip/radio clears them on the form', [st2.p, st2.r], [sorted(['ASA 2', MAC]), []]);
      await s.close();
    }
    {
      // Required field missing on the form.
      const s = await env.session({ before: `(() => { const e = document.getElementById('Institutions'); e.value = ''; })()` });
      const pl = await pills(s.pop);
      check('empty required site shows "+ Site"', pl.some(p => p === 'need:+ Site'), pl.join(' | '));
      await s.pop.click('.pill.need');
      eq('clicking a "+ Site" pill opens details and focuses the select', await s.pop.eval('[document.querySelector("#edit").open, document.activeElement.tagName, document.activeElement.dataset.field]'), [true, 'SELECT', 'Institutions']);
      await s.say('parnassus asa 1', { fill: false });
      const pl2 = await pills(s.pop);
      check('typing the site clears the "+ Site" prompt', !pl2.some(p => p.startsWith('need:+ Site')), pl2.join(' | '));
      await s.close();
    }
    {
      // Error handling: chip missing from page, page navigated away.
      const s = await env.session();
      await s.ads.eval(`document.querySelector('input.cbprocedureid[data-type="Spinal"]').remove()`);
      await s.say('asa 2 spinal');
      const msg = await s.pop.eval('document.querySelector("#status").textContent');
      check('failed chip is reported', /Could not set: .*Spinal/.test(msg) && (await s.pop.eval('document.querySelector("#status").className')) === 'err', msg);
      await s.ads.send('Page.navigate', { url: 'about:blank' });
      await new Promise(r => setTimeout(r, 500));
      await s.pop.focus('#nl'); await s.pop.key('Enter');
      await s.pop.waitFor('document.querySelector("#status").textContent !== ""');
      const msg2 = await s.pop.eval('document.querySelector("#status").textContent');
      check('navigated-away page is reported', /Could not fill|no longer available/.test(msg2), msg2);
      await s.pop.close(); await s.ads.close();
    }
    {
      // Unmatched words and empty text.
      const s = await env.session();
      await s.say('asa 2 ga zzxq frobnicate', { fill: false });
      eq('unmatched words are listed', await s.pop.eval('document.querySelector("#unm").textContent'), 'Not matched: zzxq  frobnicate');
      await s.pop.clear('#nl'); await s.pop.type('   '); await s.pop.eval('document.querySelector("#nl").dispatchEvent(new Event("input"))');
      check('blank text hides the unmatched list', await s.pop.eval('document.querySelector("#unm").hidden'));
      await s.pop.key('Enter');
      await s.pop.waitFor('document.querySelector("#status").textContent !== ""');
      eq('empty text fills the form with its own values (no-op)', view(await s.state()), view(s.initial));
      await s.close();
    }
    {
      // Edit-details panel: manual route works too, and the open popup still fits Chrome's 600px limit.
      const s = await env.session();
      await s.say('7/22 asa 3 ga art line cvc lma markley parnassus 45yo trauma difficult airway neuromonitoring', { fill: false });
      await s.pop.click('#edit summary');
      const hOpen = await s.pop.eval('document.body.scrollHeight');
      check(`details open fits 600px popup limit even with many pills (${hOpen}px)`, hOpen <= 600);
      await s.pop.click('#tabs button:nth-child(5)');   // another area tab
      await s.pop.eval(`document.querySelector('#chips button:not([hidden])').click()`);
      await s.pop.eval(`document.querySelector('#fill').click()`);
      await s.pop.waitFor('document.querySelector("#status").textContent !== ""');
      const st = await s.state();
      eq('manual chip toggle in details gets filled with the typed ones', st.p, sorted(['ASA 3', G, SGA, ART, CVC, EP, 'Acute pain consult']));
      await s.pop.shot(path.join(SHOTS, '03-details-open.png'), { x: 0, y: 0, width: 560, height: 600 });
      await s.close();
    }
    {
      // Search across areas in the details panel.
      const s = await env.session();
      await s.pop.click('#edit summary');
      await s.pop.focus('#search'); await s.pop.type('popliteal');
      const vis = await s.pop.eval('[...document.querySelectorAll("#chips button")].filter(b => !b.hidden).map(b => b.textContent)');
      eq('search finds options across areas', vis, ['Popliteal']);
      await s.close();
    }

    // ---------------------------------------------------------------- 5. speed
    {
      const s = await env.session();
      const ms = await s.pop.eval(`(() => { const nl = document.querySelector('#nl'); const t0 = performance.now(); for (let i = 0; i < 40; i++) { nl.value = '07/22 ASA 3 GA art line with US, central line, glidescope, neuromonitoring, shimabukuro ' + i; nl.dispatchEvent(new Event('input')); } return (performance.now() - t0) / 40; })()`);
      check(`live parse + render is fast (${ms.toFixed(1)} ms per keystroke)`, ms < 25);
      await s.close();
    }

    // ---------------------------------------------------------------- 6. global invariants
    const formPosts = env.hits.postUrls.filter(u => /CaseEntry\/Insert/i.test(u));
    check('the case form was never submitted', formPosts.length === 0 && env.hits.posts >= 0, `form posts: ${formPosts.length}`);
    console.log('  other POSTs made by the ADS page itself:', JSON.stringify([...new Set(env.hits.postUrls)]));
    const popupErrs = env.errors.filter(e => /chrome-extension|popup\.js|parser\.js/.test(e.text) || true).filter(e => e.sid && /popup|parser/.test(e.text));
    check('no errors in the popup', popupErrs.length === 0, popupErrs.map(e => e.text).slice(0, 3).join('\n'));
  } finally { await env.quit(); }

  console.log(`\n${pass} passed, ${fail} failed  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  failures.slice(0, 30).forEach(f => console.log('FAIL ' + f));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail} failed before the crash`); failures.slice(0, 30).forEach(f => console.log('FAIL ' + f)); process.exit(1); });
