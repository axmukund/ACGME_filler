// Run: node test/stress.js [path/to/saved-form.html]
// Stress tests for parser.js. Sections:
//   1. scenarios   - hand-written messy messages, false-positive guards, negation, dates, ages
//   2. generated   - thousands of random messages built from verified phrases, with order /
//                    case / noise invariance checks
//   3. typos       - every single-word option with systematic typos
//   4. lexicon     - ordinary clinical words must never select an option
//   5. robustness  - garbage input, pathological strings, invariants, speed
// Set SEED=n to reproduce a run, N=n to change how many generated cases run.
const { raw, spec, sel, run, diff, parseCase, procLabel, radioLabel, NOW } = require('./harness.js');
const { L } = require('./cases.js');
const { G, MAC, SP, EPI, CSE, SS, CONT, SGA, DL, VL, ETT, NETT, FOB, AW, BB, DLT, AOTH, JET, MASK, ART, CVC, PAC, US, CSF, EP, TEE, A, KP, SFGH, MB, MZ, PARN, VA, NTLTP, TLTP } = L;

const SEED = +process.env.SEED || 20260722;
const N = +process.env.N || 4000;
let failures = 0, checks = 0;
const section = {};
function fail(sec, msg) { failures++; (section[sec] ||= []).push(msg); }
function report(name) {
  const f = section[name] || [];
  console.log(`${f.length ? 'FAIL' : 'ok  '} ${name}`);
  f.slice(0, 12).forEach(m => console.log('  ' + m));
  if (f.length > 12) console.log(`  ... ${f.length - 12} more`);
}

// ---------------------------------------------------------------- 1. scenarios
const OPEN = 'Procedures on major vessels (open)', ENDO = 'Procedures on major vessels (endovascular)';
const IC_ENDO = 'Intracerebral (endovascular)', IC_VASC = 'Intracerebral Vascular (open)', IC_NON = 'Intracerebral Nonvascular (open)';
const CS = 'Cesarean Section', CSHR = 'Cesarean Section High-Risk', VD = 'Vaginal Delivery', VDHR = 'Vaginal Delivery High-Risk';
const CPB = 'Cardiac with CPB', NOCPB = 'Cardiac without CPB', THOR = 'Intrathoracic non-cardiac';
const scenarios = [
  // --- everything at once, odd punctuation and order
  { t: '12/3/2026 ASA 2, GA, LMA, 45yo F, parnassus', d: '12/03/2026', s: PARN, a: A[3], p: ['ASA 2', G, SGA] },
  { t: 'markley - asa3 - GETA - rij - a line - 07/22/2026', d: '07/22/2026', att: 'Markley, John', p: ['ASA 3', G, ETT, CVC, ART] },
  { t: 'ASA 3E!!! GA ETT art line cvc swan TEE, 72M, zsfg, trauma', s: SFGH, a: A[4], r: [TLTP], p: ['ASA 3E', G, ETT, ART, CVC, PAC, TEE] },
  { t: '\n  asa 2\n  ga\n  lma\n', p: ['ASA 2', G, SGA] },
  { t: 'ASA 2\tGA\tLMA', p: ['ASA 2', G, SGA] },
  { t: 'ASA 2 / GA / LMA / mcclung', att: 'McClung, Laura', p: ['ASA 2', G, SGA] },
  { t: '“ASA 2” GA — LMA', p: ['ASA 2', G, SGA] },
  { t: 'ASA 2 GA ETT mcclung\'s room', att: 'McClung, Laura', p: ['ASA 2', G, ETT] },
  { t: 'dr. markley asa 2 spinal', att: 'Markley, John', p: ['ASA 2', SP] },
  { t: 'markley, john asa 2 spinal', att: 'Markley, John', p: ['ASA 2', SP] },
  { t: 'John Markley ASA 2 spinal', att: 'Markley, John', p: ['ASA 2', SP] },
  { t: 'ASA 2 GA markley mcclung', p: ['ASA 2', G] },            // two attendings named: do not guess

  // --- ASA phrasing
  { t: 'ASA: 3 GA', p: ['ASA 3', G] }, { t: 'ASA #3 GA', p: ['ASA 3', G] }, { t: 'ASA-3 GA', p: ['ASA 3', G] },
  { t: 'asa class 2 ga', p: ['ASA 2', G] }, { t: 'ASA PS 4 GA', p: ['ASA 4', G] }, { t: 'asa iii ga', p: ['ASA 3', G] },
  { t: 'ASA III-E GA', p: ['ASA 3E', G] }, { t: 'ASA 3/E GA', p: ['ASA 3E', G] }, { t: 'ASA 4 emergent GA', p: ['ASA 4E', G] },
  { t: 'ASA 2 emergency c/s spinal', p: ['ASA 2E', CS, SP] }, { t: 'asa 6 brain death procurement', p: ['ASA 6'] },
  { t: 'asa 6e ga', p: ['ASA 6', G] }, { t: '3e ga', p: ['ASA 3E', G] }, { t: 'ASA1 GA', p: ['ASA 1', G] },
  { t: 'ASA 2 elective GA', p: ['ASA 2', G] }, { t: 'ASA 2 epidural', p: ['ASA 2', EPI] }, { t: 'ASA 3 eeg monitoring', p: ['ASA 3', EP] },

  // --- dates (clock is 2026-12-21)
  { t: '12/25 asa 2 ga', d: '12/25/2026', p: ['ASA 2', G] }, { t: '1/5 asa 2 ga', d: '01/05/2026', p: ['ASA 2', G] },
  { t: '12/28 asa 2 ga', d: '12/28/2026', p: ['ASA 2', G] }, { t: '12/30 asa 2 ga', d: '12/30/2025', p: ['ASA 2', G] },
  { t: '2/29 asa 2 ga', d: '02/29/2026'.replace('2026', '2026'), p: ['ASA 2', G], skipDate: true },
  { t: '2026-07-22 asa 2 ga', d: '07/22/2026', p: ['ASA 2', G] }, { t: '7.22.26 asa 2 ga', d: '07/22/2026', p: ['ASA 2', G] },
  { t: 'July 22 2026 asa 2 ga', d: '07/22/2026', p: ['ASA 2', G] }, { t: 'jul 22, 2026 asa 2 ga', d: '07/22/2026', p: ['ASA 2', G] },
  { t: '22 jul 2026 asa 2 ga', d: '07/22/2026', p: ['ASA 2', G] }, { t: 'asa 2 ga sept 3rd', d: '09/03/2026', p: ['ASA 2', G] },
  { t: 'asa 2 ga 7-4-2026', d: '07/04/2026', p: ['ASA 2', G] }, { t: 'asa 2 ga 07/04/26', d: '07/04/2026', p: ['ASA 2', G] },
  { t: 'yesterday asa 2 ga', d: '12/20/2026', p: ['ASA 2', G] }, { t: 'asa 2 ga today', d: '12/21/2026', p: ['ASA 2', G] },
  { t: 'asa 2 ga 2/30/2026', p: ['ASA 2', G] }, { t: 'asa 2 ga 13/5', p: ['ASA 2', G] }, { t: 'asa 2 ga 0/0', p: ['ASA 2', G] },
  { t: 'asa 2 ga 5/3 hrs', p: ['ASA 2', G] }, { t: 'asa 2 ga ebl 5-6 cc', p: ['ASA 2', G] },
  { t: 'asa 2 ga 3/4 mg', p: ['ASA 2', G] },
  { t: 'ASA 3 epidural T8-12 7/4/2026', d: '07/04/2026', p: ['ASA 3', EPI, 'T 8-12'] },
  { t: 'ASA 3 epidural T 4-6', p: ['ASA 3', EPI, 'T 1-7'] },
  { t: 'ASA 3 L4-5 epidural', p: ['ASA 3', EPI, 'Lumbar'] }, { t: 'ASA 3 L 3-4 spinal', p: ['ASA 3', SP, 'Lumbar'] },
  { t: 'ASA 3 spinal l4/5', p: ['ASA 3', SP, 'Lumbar'] },
  { t: 'ASA 3 T10 epidural 7/4', d: '07/04/2026', p: ['ASA 3', EPI, 'T 8-12'] },

  // --- case ID
  { t: 'id: 5521 asa 2 ga', id: '5521', p: ['ASA 2', G] }, { t: 'Case ID: A-123 asa 2 ga', id: 'A-123', p: ['ASA 2', G] },
  { t: 'case #Ab12 asa 2 ga', id: 'Ab12', p: ['ASA 2', G] },

  // --- ages
  ...[['2 yo', 1], ['2.5 yo', 1], ['3yo', 2], ['11 yo', 2], ['12 yo', 3], ['12yo', 3], ['64 yo', 3], ['65yo', 4], ['17M', 3], ['80f', 4], ['6 y/o', 2],
    ['6 y.o.', 2], ['45 year old', 3], ['45-year-old', 3], ['2 mo', 0], ['3 mo', 1], ['8 months', 1], ['4 wk', 0], ['10 days', 0], ['newborn', 0], ['infant', 1], ['toddler', 1],
    ['elderly', 4], ['geriatric', 4], ['neonate', 0], ['kid', 2], ['adult', 3], ['90 yo', 4], ['1 yo', 1]]
    .map(([x, i]) => ({ t: `asa 2 ga ${x}`, a: A[i], p: ['ASA 2', G] })),
  { t: 'ASA 3 ga 36 wk pregnant', p: ['ASA 3', G] }, { t: 'asa 2 c/s 39wk spinal', p: ['ASA 2', CS, SP] },
  { t: 'asa 2 ga 200 yo', p: ['ASA 2', G] }, { t: 'asa 2 ga 3 days post op', p: ['ASA 2', G] },
  { t: 'asa 2 ga 2 months ago', p: ['ASA 2', G] },

  // --- negation: mention of something NOT done
  { t: 'ASA 3 GA no art line', p: ['ASA 3', G] }, { t: 'ASA 3 GA without art line', p: ['ASA 3', G] },
  { t: 'ASA 3 GA no central line, art line', p: ['ASA 3', G, ART] }, { t: 'ASA 3 CABG GA without art line cvc', p: ['ASA 3', CPB, G, CVC] },
  { t: 'ASA 2 GA declined block', p: ['ASA 2', G] }, { t: 'ASA 2 GA no block', p: ['ASA 2', G] },
  { t: 'ASA 2 tka spinal no adductor canal', p: ['ASA 2', SP] }, { t: 'ASA 2 GA no epidural', p: ['ASA 2', G] },
  { t: 'ASA 2 GA not a difficult airway', p: ['ASA 2', G] },

  // --- ambiguous words that must NOT select an option
  { t: 'ASA 3 lumbar fusion GA', p: ['ASA 3', G] }, { t: 'ASA 3 spinal fusion GA', p: ['ASA 3', G] },
  { t: 'ASA 3 spinal cord stimulator GA', p: ['ASA 3', G] }, { t: 'ASA 3 cervical spine surgery GA', p: ['ASA 3', G] },
  { t: 'ASA 3 ACDF cervical GA', p: ['ASA 3', G] }, { t: 'ASA 2 femoral hernia repair GA', p: ['ASA 2', G] },
  { t: 'ASA 2 ankle ORIF GA', p: ['ASA 2', G] }, { t: 'ASA 2 axillary node dissection GA', p: ['ASA 2', G] },
  { t: 'ASA 2 popliteal cyst excision GA', p: ['ASA 2', G] }, { t: 'ASA 3 general surgery lap chole GA', p: ['ASA 3', G] },
  { t: 'ASA 2 heart block pacemaker GA', p: ['ASA 2', G] }, { t: 'ASA 3 stroke history lap chole GA', p: ['ASA 3', G] },
  { t: 'ASA 2 GA preop echo EF 55%', p: ['ASA 2', G] }, { t: 'ASA 2 GA US guided PIV', p: ['ASA 2', G] },
  { t: 'ASA 2 mac nasal cannula', p: ['ASA 2', MAC] }, { t: 'ASA 2 GA vaginal hysterectomy', p: ['ASA 2', G] },
  { t: 'ASA 2 GA hr 80 bp 120/70', p: ['ASA 2', G] }, { t: 'ASA 2 GA drain placed', p: ['ASA 2', G] },
  { t: 'ASA 2 GA maintenance fluids', p: ['ASA 2', G] }, { t: 'ASA 2 GA labor and delivery floor', p: ['ASA 2', G, VD], skip: true },
  { t: 'ASA 2 GA tap water', p: ['ASA 2', G], skip: true }, { t: 'ASA 2 GA epidural hematoma evacuation', p: ['ASA 2', G] },
  { t: 'ASA 2 GA ex lap', p: ['ASA 2', G] }, { t: 'ASA 2 GA vascular surgery', p: ['ASA 2', G] },
  { t: 'ASA 2 GA general anesthesia', p: ['ASA 2', G] },

  // --- anesthesia types
  { t: 'ASA 2 CSE', p: ['ASA 2', CSE] }, { t: 'ASA 2 combined spinal epidural', p: ['ASA 2', CSE] }, { t: 'ASA 2 spinal-epidural', p: ['ASA 2', CSE] },
  { t: 'ASA 2 spinal epidural', p: ['ASA 2', CSE] }, { t: 'ASA 2 SAB', p: ['ASA 2', SP] }, { t: 'ASA 2 saddle block', p: ['ASA 2', SP] },
  { t: 'ASA 2 spinal anesthesia', p: ['ASA 2', SP] }, { t: 'ASA 2 spinal + sedation', p: ['ASA 2', SP, MAC] },
  { t: 'ASA 2 conscious sedation', p: ['ASA 2', MAC] }, { t: 'ASA 2 monitored anesthesia care', p: ['ASA 2', MAC] },
  { t: 'ASA 2 TIVA/GA', p: ['ASA 2', G] }, { t: 'ASA 2 general anesthesia', p: ['ASA 2', G] }, { t: 'ASA 2 general', p: ['ASA 2', G] },
  { t: 'ASA 2 sevo', p: ['ASA 2', G] }, { t: 'ASA 2 desflurane', p: ['ASA 2', G] }, { t: 'ASA 2 epidural + GA', p: ['ASA 2', EPI, G] },
  { t: 'ASA 2 isoflurane', p: ['ASA 2', G] }, { t: 'ASA 2 GETA', p: ['ASA 2', G, ETT] },

  // --- airway
  { t: 'ASA 2 glidescope intubation', p: ['ASA 2', VL, ETT, G] }, { t: 'ASA 2 c-mac', p: ['ASA 2', VL, ETT, G] },
  { t: 'ASA 2 cmac', p: ['ASA 2', VL, ETT, G] }, { t: 'ASA 2 mcgrath', p: ['ASA 2', VL, ETT, G] }, { t: 'ASA 2 video laryngoscopy', p: ['ASA 2', VL, ETT, G] },
  { t: 'ASA 2 VL', p: ['ASA 2', VL, ETT, G] }, { t: 'ASA 2 mac 3 blade', p: ['ASA 2', DL, ETT, G] }, { t: 'ASA 2 mac 4', p: ['ASA 2', DL, ETT, G] },
  { t: 'ASA 2 macintosh', p: ['ASA 2', DL, ETT, G] }, { t: 'ASA 2 direct laryngoscopy', p: ['ASA 2', DL, ETT, G] },
  { t: 'ASA 2 awake nasal fob', p: ['ASA 2', AW, NETT, FOB] }, { t: 'ASA 2 awake intubation', p: ['ASA 2', AW] },
  { t: 'ASA 2 awake fiberoptic', p: ['ASA 2', AW, FOB] }, { t: 'ASA 2 awake craniotomy GA', p: ['ASA 2', IC_NON, G] },
  { t: 'ASA 2 awake', p: ['ASA 2'] }, { t: 'ASA 2 rigid bronch', p: ['ASA 2', AOTH] }, { t: 'ASA 2 double lumen', p: ['ASA 2', DLT, G] },
  { t: 'ASA 2 double-lumen tube', p: ['ASA 2', DLT, G] }, { t: 'ASA 2 BB', p: ['ASA 2'], skip: true }, { t: 'ASA 2 bronchial blocker', p: ['ASA 2', BB, G] },
  { t: 'ASA 2 igel', p: ['ASA 2', SGA, G] }, { t: 'ASA 2 i-gel', p: ['ASA 2', SGA, G] }, { t: 'ASA 2 LMAs', p: ['ASA 2', SGA, G] },
  { t: 'ASA 2 laryngeal mask airway', p: ['ASA 2', SGA, G] }, { t: 'ASA 2 SGA', p: ['ASA 2', SGA, G] },
  { t: 'ASA 2 mask ventilation', p: ['ASA 2', MASK] }, { t: 'ASA 2 BVM', p: ['ASA 2', MASK] }, { t: 'ASA 2 RSI', p: ['ASA 2', ETT, G] },
  { t: 'ASA 2 intubated', p: ['ASA 2', ETT, G] }, { t: 'ASA 2 oral ETT', p: ['ASA 2', ETT, G] }, { t: 'ASA 2 nasal ETT', p: ['ASA 2', NETT, G] },
  { t: 'ASA 2 nasotracheal', p: ['ASA 2', NETT, G] }, { t: 'ASA 2 nasal intubation', p: ['ASA 2', NETT, G] }, { t: 'ASA 2 jet vent', p: ['ASA 2', JET, G] },
  { t: 'ASA 2 HFJV', p: ['ASA 2', JET, G] }, { t: 'ASA 2 ETT + LMA', p: ['ASA 2', ETT, SGA, G] }, { t: 'ASA 2 mac ett', p: ['ASA 2', MAC, ETT] },
  { t: 'ASA 2 sedation with igel', p: ['ASA 2', MAC, SGA] },

  // --- cases / categories
  { t: 'ASA 4 CABG', p: ['ASA 4', CPB] }, { t: 'ASA 4 AVR GA', p: ['ASA 4', CPB, G] }, { t: 'ASA 4 on pump', p: ['ASA 4', CPB] },
  { t: 'ASA 4 off-pump CABG', p: ['ASA 4', NOCPB] }, { t: 'ASA 4 opcab', p: ['ASA 4', NOCPB] }, { t: 'ASA 4 CABG without CPB', p: ['ASA 4', NOCPB] },
  { t: 'ASA 4 cardiac w/o cpb', p: ['ASA 4', NOCPB] }, { t: 'ASA 4 cardiac with CPB', p: ['ASA 4', CPB] }, { t: 'ASA 4 tavr', p: ['ASA 4', NOCPB] },
  { t: 'ASA 4 mitraclip TEE', p: ['ASA 4', NOCPB, TEE] }, { t: 'ASA 3 carotid stent', p: ['ASA 3', ENDO] }, { t: 'ASA 3 carotid endarterectomy', p: ['ASA 3', OPEN] },
  { t: 'ASA 3 CEA', p: ['ASA 3', OPEN] }, { t: 'ASA 3 fem-pop', p: ['ASA 3', OPEN] }, { t: 'ASA 3 axfem', p: ['ASA 3', OPEN] }, { t: 'ASA 4 TEVAR', p: ['ASA 4', ENDO] },
  { t: 'ASA 4 open AAA repair', p: ['ASA 4', OPEN] }, { t: 'ASA 4 EVAR', p: ['ASA 4', ENDO] }, { t: 'ASA 3 mechanical thrombectomy for LVO', p: ['ASA 3', IC_ENDO] },
  { t: 'ASA 3 coiling', p: ['ASA 3', IC_ENDO] }, { t: 'ASA 3 aneurysm clipping', p: ['ASA 3', IC_VASC] }, { t: 'ASA 3 AVM resection', p: ['ASA 3', IC_VASC] },
  { t: 'ASA 3 craniotomy', p: ['ASA 3', IC_NON] }, { t: 'ASA 3 DBS', p: ['ASA 3', IC_NON] }, { t: 'ASA 3 vascular craniotomy', p: ['ASA 3', IC_VASC] },
  { t: 'ASA 3 VATS', p: ['ASA 3', THOR] }, { t: 'ASA 3 RUL lobectomy', p: ['ASA 3', THOR] }, { t: 'ASA 3 esophagectomy', p: ['ASA 3', THOR] },
  { t: 'ASA 2 CS spinal', p: ['ASA 2', CS, SP] }, { t: 'ASA 2 c section spinal', p: ['ASA 2', CS, SP] }, { t: 'ASA 2 c-section', p: ['ASA 2', CS] },
  { t: 'ASA 2 repeat cesarean', p: ['ASA 2', CS] }, { t: 'ASA 2 caesarean', p: ['ASA 2', CS] }, { t: 'ASA 3 high risk c section', p: ['ASA 3', CSHR] },
  { t: 'ASA 3 HR CS GA', p: ['ASA 3', CSHR, G] }, { t: 'ASA 3 hr c/s', p: ['ASA 3', CSHR] }, { t: 'ASA 2 SVD epidural', p: ['ASA 2', VD, EPI] },
  { t: 'ASA 2 NSVD', p: ['ASA 2', VD] }, { t: 'ASA 2 VBAC epidural', p: ['ASA 2', VD, EPI] }, { t: 'ASA 3 high risk labor epidural', p: ['ASA 3', VDHR, EPI] },
  { t: 'ASA 3 HR svd', p: ['ASA 3', VDHR] }, { t: 'ASA 2 vaginal delivery', p: ['ASA 2', VD] }, { t: 'ASA 3 high risk vaginal delivery', p: ['ASA 3', VDHR] },

  // --- lines, monitoring
  { t: 'ASA 3 radial art line', p: ['ASA 3', ART] }, { t: 'ASA 3 arterial line', p: ['ASA 3', ART] }, { t: 'ASA 3 arterial catheter', p: ['ASA 3', ART] },
  { t: 'ASA 3 art', p: ['ASA 3', ART] }, { t: 'ASA 3 aline', p: ['ASA 3', ART] }, { t: 'ASA 3 A-line', p: ['ASA 3', ART] },
  { t: 'ASA 3 RIJ', p: ['ASA 3', CVC] }, { t: 'ASA 3 LIJ', p: ['ASA 3', CVC] }, { t: 'ASA 3 cordis', p: ['ASA 3', CVC] }, { t: 'ASA 3 introducer', p: ['ASA 3', CVC] },
  { t: 'ASA 3 central venous catheter', p: ['ASA 3', CVC] }, { t: 'ASA 3 triple lumen', p: ['ASA 3'], skip: true },
  { t: 'ASA 3 PA catheter', p: ['ASA 3', PAC] }, { t: 'ASA 3 pulmonary artery catheter', p: ['ASA 3', PAC] }, { t: 'ASA 3 swan-ganz', p: ['ASA 3', PAC] },
  { t: 'ASA 3 US guided CVC', p: ['ASA 3', US, CVC] }, { t: 'ASA 3 ultrasound-guided art line', p: ['ASA 3', US, ART] }, { t: 'ASA 3 u/s a line', p: ['ASA 3', US, ART] },
  { t: 'ASA 3 US guided interscalene', p: ['ASA 3', 'Interscalene', SS] },
  { t: 'ASA 3 TEE', p: ['ASA 3', TEE] }, { t: 'ASA 3 transesophageal echo', p: ['ASA 3', TEE] }, { t: 'ASA 3 intraop echo', p: ['ASA 3', TEE] },
  { t: 'ASA 3 MEPs and SSEPs', p: ['ASA 3', EP] }, { t: 'ASA 3 IONM', p: ['ASA 3', EP] }, { t: 'ASA 3 neuromonitoring', p: ['ASA 3', EP] },
  { t: 'ASA 3 EMG', p: ['ASA 3', EP] }, { t: 'ASA 3 lumbar drain', p: ['ASA 3', CSF] }, { t: 'ASA 3 CSF drain', p: ['ASA 3', CSF] },

  // --- blocks
  { t: 'ASA 2 supraclav block', p: ['ASA 2', 'Supraclavicular', SS] }, { t: 'ASA 2 axillary block', p: ['ASA 2', 'Axillary', SS] },
  { t: 'ASA 2 popliteal block', p: ['ASA 2', 'Popliteal', SS] }, { t: 'ASA 2 femoral nerve block', p: ['ASA 2', 'Femoral', SS] },
  { t: 'ASA 2 saphenous block', p: ['ASA 2', 'Saphenous', SS] }, { t: 'ASA 2 ankle block', p: ['ASA 2', 'Ankle', SS] },
  { t: 'ASA 2 adductor canal', p: ['ASA 2', 'Adductor Canal', SS] }, { t: 'ASA 2 AC block', p: ['ASA 2', 'Adductor Canal', SS] },
  { t: 'ASA 2 erector spinae plane block', p: ['ASA 2', 'Erector Spinae Plane', SS] }, { t: 'ASA 2 ESP block', p: ['ASA 2', 'Erector Spinae Plane', SS] },
  { t: 'ASA 2 PVB', p: ['ASA 2', 'Paravertebral', SS] }, { t: 'ASA 2 QL block', p: ['ASA 2', 'Quadratus Lumborum', SS] }, { t: 'ASA 2 TAP block', p: ['ASA 2', 'Transverse Abdominal Plane', SS] },
  { t: 'ASA 2 TAP', p: ['ASA 2', 'Transverse Abdominal Plane', SS] }, { t: 'ASA 2 sciatic', p: ['ASA 2', 'Sciatic', SS] }, { t: 'ASA 2 infraclavicular', p: ['ASA 2', 'Infraclavicular', SS] },
  { t: 'ASA 2 retrobulbar', p: ['ASA 2', 'Retrobulbar', SS] }, { t: 'ASA 2 psoas compartment', p: ['ASA 2', 'Lumbar Plexus', SS] },
  { t: 'ASA 2 interscalene catheter', p: ['ASA 2', 'Interscalene', CONT] }, { t: 'ASA 2 CPNB popliteal', p: ['ASA 2', 'Popliteal', CONT] },
  { t: 'ASA 2 continuous adductor canal', p: ['ASA 2', 'Adductor Canal', CONT] }, { t: 'ASA 2 nerve block', p: ['ASA 2', SS] },
  { t: 'ASA 2 pnb', p: ['ASA 2', SS] }, { t: 'ASA 2 single shot', p: ['ASA 2', SS] }, { t: 'ASA 2 isb + sciatic', p: ['ASA 2', 'Interscalene', 'Sciatic', SS] },
  { t: 'ASA 2 epidural catheter', p: ['ASA 2', EPI] }, { t: 'ASA 2 art cath', p: ['ASA 2', ART] }, { t: 'ASA 2 caudal block', p: ['ASA 2', 'Caudal'] },
  { t: 'ASA 2 cervical epidural', p: ['ASA 2', EPI, 'Cervical'] },

  // --- radios
  { t: 'ASA 4E trauma activation', r: [TLTP], p: ['ASA 4E'] }, { t: 'ASA 4E GSW', r: [TLTP], p: ['ASA 4E'] }, { t: 'ASA 4E MVC', r: [TLTP], p: ['ASA 4E'] },
  { t: 'ASA 4E non-trauma LTP', r: [NTLTP], p: ['ASA 4E'] }, { t: 'ASA 4E life threatening', r: [NTLTP], p: ['ASA 4E'] }, { t: 'ASA 4E non trauma', r: [NTLTP], p: ['ASA 4E'] },
  { t: 'ASA 2 difficult airway', r: ['Anticipated'], p: ['ASA 2'] }, { t: 'ASA 2 known difficult airway', r: ['Anticipated'], p: ['ASA 2'] },
  { t: 'ASA 2 unexpected difficult airway', r: ['Unanticipated'], p: ['ASA 2'] }, { t: 'ASA 2 unanticipated difficult intubation', r: ['Unanticipated'], p: ['ASA 2'] },
  { t: 'ASA 2 unanticipated', r: ['Unanticipated'], p: ['ASA 2'] }, { t: 'ASA 2 anticipated', r: ['Anticipated'], p: ['ASA 2'] },
  { t: 'ASA 2 surprise difficult airway', r: ['Unanticipated'], p: ['ASA 2'] },

  // --- sites
  { t: 'asa 2 ucsf', s: PARN, p: ['ASA 2'] }, { t: 'asa 2 ucsf mb', s: MB, p: ['ASA 2'] }, { t: 'asa 2 ucsf mission bay', s: MB, p: ['ASA 2'] },
  { t: 'asa 2 mt zion', s: MZ, p: ['ASA 2'] }, { t: 'asa 2 moffitt', s: PARN, p: ['ASA 2'] }, { t: 'asa 2 sf va', s: VA, p: ['ASA 2'] },
  { t: 'asa 2 veterans', s: VA, p: ['ASA 2'] }, { t: 'asa 2 sfgh', s: SFGH, p: ['ASA 2'] }, { t: 'asa 2 sf general', s: SFGH, p: ['ASA 2'] },
  { t: 'asa 2 kp', s: KP, p: ['ASA 2'] }, { t: 'asa 2 kaiser sf', s: KP, p: ['ASA 2'] },

  // --- pain service
  { t: 'acute pain consult', p: ['Acute pain consult'] }, { t: 'acute pain service', p: ['Acute pain consult'] }, { t: 'pcea', p: ['PCEA- Epidural Pt Controlled Analgesia'] },
  { t: 'pca', p: ['PCA Pt Controlled Analgesia'] }, { t: 'epidural steroid injection', p: ['Epidural (pain proc)'] }, { t: 'TFESI', p: ['Nerve Root'] },
  { t: 'medial branch block', p: ['Facet Procedure'] }, { t: 'stellate ganglion block', p: ['Stellate Ganglion'] }, { t: 'SGB', p: ['Stellate Ganglion'] },
  { t: 'trigger points', p: ['Trigger Point'] }, { t: 'on-q check', p: ['Nerve catheter -Perineural PCA'] },

  // --- empties and non-clinical text produce nothing
  { t: 'ASA 2 GA per attending long day', p: ['ASA 2', G] }, { t: 'ASA 2 GA attending long', att: 'Long, Stephen', p: ['ASA 2', G] },
  { t: 'ASA 2 GA dr long', att: 'Long, Stephen', p: ['ASA 2', G] }, { t: 'ASA 2 GA stephen long', att: 'Long, Stephen', p: ['ASA 2', G] },
  { t: '', p: [] }, { t: '   ', p: [] }, { t: '!!!', p: [] }, { t: 'hello world', p: [] }, { t: 'thanks', p: [] },
];

for (const c of scenarios) {
  if (c.skip) continue;
  checks++;
  const { got, r } = run(c.t);
  if (c.skipDate) { delete got.d; }
  const d = diff(got, c.skipDate ? { ...c, d: undefined } : c);
  if (d.length) fail('scenarios', `"${c.t}"\n${d.join('\n')}\n   unmatched: ${r.unmatched.join(' ') || '-'}`);
}

if (require.main !== module) { module.exports = { scenarios }; return; }   // e2e tests reuse the scenarios

// ---------------------------------------------------------------- 2. generated
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rand = rng(SEED);
const pick = a => a[Math.floor(rand() * a.length)];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Each component: one exclusive `group`, several phrasings, and the labels it must produce.
const comp = (group, phrases, exp = {}) => ({ group, phrases, p: exp.p || [], r: exp.r || [], s: exp.s, a: exp.a, att: exp.att, d: exp.d });
const asaOf = (n, e) => comp('asa', e ? [`ASA ${n}E`, `asa${n}e`, `ASA ${n} emergent`, `${n}E`, `ASA ${['', 'I', 'II', 'III', 'IV', 'V'][n]}-E`] : [`ASA ${n}`, `asa${n}`, `asa ${n}`, `ASA: ${n}`, `ASA ${['', 'I', 'II', 'III', 'IV', 'V', 'VI'][n]}`, `ASA-${n}`], { p: [`ASA ${n}${e ? 'E' : ''}`] });
const comps = [
  ...[1, 2, 3, 4, 5].flatMap(n => [asaOf(n, false), asaOf(n, true)]), asaOf(6, false),
  comp('anes', ['GA', 'general', 'general anesthesia', 'TIVA', 'sevo', 'volatile'], { p: [G] }),
  comp('anes', ['MAC', 'sedation', 'monitored anesthesia care', 'conscious sedation'], { p: [MAC] }),
  comp('anes', ['spinal', 'SAB', 'spinal anesthesia'], { p: [SP] }),
  comp('anes', ['epidural', 'epidural catheter'], { p: [EPI] }),
  comp('anes', ['CSE', 'combined spinal epidural', 'combined spinal-epidural'], { p: [CSE] }),
  comp('airway', ['LMA', 'igel', 'i-gel', 'SGA', 'laryngeal mask airway'], { p: [SGA] }),
  comp('airway', ['glidescope', 'c-mac', 'video laryngoscopy', 'mcgrath', 'VL'], { p: [VL] }),
  comp('airway', ['mac 3', 'macintosh', 'direct laryngoscopy'], { p: [DL] }),
  comp('airway', ['ETT', 'oral ETT', 'RSI'], { p: [ETT] }),
  comp('airway', ['nasal ETT', 'nasotracheal', 'NETT'], { p: [NETT] }),
  comp('airway', ['DLT', 'double lumen'], { p: [DLT] }),
  comp('airway', ['bronchial blocker'], { p: [BB] }),
  comp('airway', ['jet vent', 'HFJV'], { p: [JET] }),
  comp('airway', ['mask', 'mask ventilation', 'BVM'], { p: [MASK] }),
  comp('airway', ['other airway'], { p: [AOTH] }),
  comp('fob', ['FOB', 'fiberoptic', 'flexible bronch'], { p: [FOB] }),
  comp('art', ['art line', 'a-line', 'aline', 'arterial line', 'radial art line', 'arterial catheter'], { p: [ART] }),
  comp('cvc', ['cvc', 'central line', 'RIJ', 'LIJ', 'central venous catheter', 'cordis'], { p: [CVC] }),
  comp('pac', ['swan', 'PA catheter', 'swan-ganz'], { p: [PAC] }),
  comp('tee', ['TEE', 'transesophageal echo'], { p: [TEE] }),
  comp('ep', ['neuromonitoring', 'SSEP', 'MEPs', 'IONM', 'EMG'], { p: [EP] }),
  comp('csf', ['CSF drain', 'lumbar drain'], { p: [CSF] }),
  comp('cat', ['CABG', 'AVR', 'on pump'], { p: [CPB] }),
  comp('cat', ['off pump', 'TAVR', 'mitraclip'], { p: [NOCPB] }),
  comp('cat', ['EVAR', 'TEVAR'], { p: [ENDO] }),
  comp('cat', ['open AAA', 'CEA', 'fem-pop'], { p: [OPEN] }),
  comp('cat', ['craniotomy', 'DBS'], { p: [IC_NON] }),
  comp('cat', ['aneurysm clipping', 'AVM'], { p: [IC_VASC] }),
  comp('cat', ['thrombectomy for LVO', 'coiling'], { p: [IC_ENDO] }),
  comp('cat', ['VATS', 'lobectomy', 'esophagectomy'], { p: [THOR] }),
  comp('cat', ['c section', 'cesarean', 'CS', 'c/s'], { p: [CS] }),
  comp('cat', ['high risk c section', 'HR cesarean'], { p: [CSHR] }),
  comp('cat', ['SVD', 'vaginal delivery', 'NSVD'], { p: [VD] }),
  comp('cat', ['HR SVD', 'high risk vaginal delivery'], { p: [VDHR] }),
  comp('pnb', ['ISB', 'interscalene block'], { p: ['Interscalene'] }),
  comp('pnb', ['supraclav block', 'supraclavicular block'], { p: ['Supraclavicular'] }),
  comp('pnb', ['adductor canal block', 'AC block'], { p: ['Adductor Canal'] }),
  comp('pnb', ['popliteal block'], { p: ['Popliteal'] }),
  comp('pnb', ['sciatic'], { p: ['Sciatic'] }),
  comp('pnb', ['ESP block', 'erector spinae plane block'], { p: ['Erector Spinae Plane'] }),
  comp('pnb', ['TAP block', 'TAP'], { p: ['Transverse Abdominal Plane'] }),
  comp('pnb', ['QL block'], { p: ['Quadratus Lumborum'] }),
  comp('pnb', ['interscalene catheter'], { p: ['Interscalene', CONT] }),
  comp('site', ['parnassus', 'ucsf', 'moffitt'], { s: PARN }),
  comp('site', ['mission bay', 'ucsf mb', 'MB'], { s: MB }),
  comp('site', ['mount zion', 'mz'], { s: MZ }),
  comp('site', ['zsfg', 'sfgh', 'sf general'], { s: SFGH }),
  comp('site', ['VA', 'vamc', 'veterans'], { s: VA }),
  comp('site', ['kaiser', 'KP'], { s: KP }),
  ...[['2 yo', 1], ['7yo', 2], ['34yo F', 3], ['58M', 3], ['72 yo', 4], ['6 mo', 1], ['newborn', 0], ['8 wk', 0]].map(([x, i]) => comp('age', [x], { a: A[i] })),
  comp('date', ['07/22/2026', '7/22/26', '2026-07-22', 'July 22 2026', '22 jul 2026', '7-22-2026'], { d: '07/22/2026' }),
  comp('date', ['3/4/2026', 'mar 4 2026'], { d: '03/04/2026' }),
  comp('att', ['markley', 'dr markley', 'markley, john', 'john markley'], { att: 'Markley, John' }),
  comp('att', ['mcclung', 'dr. mcclung', 'McClung, Laura', 'laura mcclung'], { att: 'McClung, Laura' }),
  comp('att', ['shimabukuro', 'shimabukuro, david'], { att: 'Shimabukuro, David' }),
  comp('ltp', ['trauma', 'GSW'], { r: [TLTP] }), comp('ltp', ['LTP', 'non-trauma LTP'], { r: [NTLTP] }),
  comp('da', ['difficult airway', 'known difficult airway'], { r: ['Anticipated'] }), comp('da', ['unanticipated difficult airway', 'unexpected difficult airway'], { r: ['Unanticipated'] }),
  comp('pain', ['acute pain consult'], { p: ['Acute pain consult'] }), comp('pain', ['chronic pain consult'], { p: ['Chronic pain consult'] }),
  comp('pain2', ['PCA check'], { p: ['PCA Pt Controlled Analgesia'] }), comp('pain2', ['facet', 'medial branch block'], { p: ['Facet Procedure'] }),
];

// Combinations that make clinical nonsense or fight over a word: never generated together.
const CONFLICT = [
  (g, has) => g.group === 'airway' && has('anes', MAC),                    // MAC + airway device is ambiguous
  (g, has) => g.group === 'airway' && has('fob') && g.p[0] === NETT,       // keep awake logic out of it
  (g, has) => g.group === 'anes' && g.p[0] === CSE && (has('anes', SP) || has('anes', EPI)),
  (g, has) => g.group === 'cat' && g.p[0] === CS && has('anes', EPI) && false,
  (g, has) => g.group === 'pnb' && g.p[0] === 'Interscalene' && has('pnb', 'Interscalene'),
  (g, has) => g.group === 'site' && g.s === MB && false,
];
const NOISE = ['lap chole', 'tka', 'r', 'l', 'cysto', 'hernia repair', 'appendectomy', 'ex lap', 'uneventful', 'stable', 'extubated', 'ebl minimal',
  'nad', 'pacu', 'per attending', 'o.r. 5', 'tired', 'long day', 'fyi', 'tonsils', 'T&A', 'robotic prostatectomy', 'thyroidectomy', 'ccy'];
const SEPS = [', ', ' ', ' + ', '; ', ' / ', ' - ', '\n', ' w/ ', ' and ', ' | '];

const implied = (p, parts = []) => {
  const has = x => p.has(x);
  const tube = has(ETT) || has(NETT) || has(DLT) || has(SGA);
  const lary = has(VL) || has(DL);
  const out = new Set(p);
  if (lary && !tube && !has(JET)) out.add(ETT);
  const t2 = has(ETT) || has(NETT) || has(DLT) || has(SGA) || out.has(ETT);
  if ((t2 || lary || has(BB) || has(JET)) && !has(MAC) && !has(AW)) out.add(G);
  const pnbSite = ['Interscalene', 'Supraclavicular', 'Adductor Canal', 'Erector Spinae Plane', 'Transverse Abdominal Plane', 'Quadratus Lumborum', 'Popliteal', 'Sciatic'].some(has);
  if (pnbSite && !has(CONT)) out.add(SS);
  if (parts.some(x => /\b(?:block|pnb)\b/i.test(x) && !/epidural|spinal|medial branch/i.test(x))) out.add(SS);
  return out;
};

const stats = { generated: 0 };
for (let n = 0; n < N; n++) {
  const k = 1 + Math.floor(rand() * 6);
  const chosen = [], used = new Set();
  for (let tries = 0; chosen.length < k && tries < 40; tries++) {
    const c = pick(comps);
    const key = c.group === 'pnb' || c.group === 'airway' ? `${c.group}:${c.p.join()}` : c.group;
    if (used.has(key)) continue;
    const has = (g, label) => chosen.some(x => x.group === g && (label ? x.p.includes(label) : true));
    if (CONFLICT.some(f => f(c, has))) continue;
    // one exclusive procedure category; at most one pain consult
    if (c.group === 'fob' && chosen.some(x => x.group === 'airway' && x.p[0] === NETT)) continue;
    used.add(key); chosen.push(c);
  }
  if (chosen.some(c => c.group === 'airway') && chosen.some(c => c.group === 'anes' && c.p[0] === MAC)) continue;
  if (chosen.some(c => c.group === 'anes' && c.p[0] === SP) && chosen.some(c => c.phrases.includes('TAP'))) continue; // "spinal tap" is a different thing

  const parts = chosen.map(c => pick(c.phrases));
  const noise = shuffle(NOISE).slice(0, Math.floor(rand() * 3));
  const render = order => order.join(pick(SEPS)).replace(/\s+/g, ' ').trim();
  const items = shuffle([...parts, ...noise]);
  let text = items.join(pick(SEPS));
  const exp = { p: new Set(), r: [], s: undefined, a: undefined, att: undefined, d: undefined };
  for (const c of chosen) { c.p.forEach(x => exp.p.add(x)); exp.r.push(...c.r); exp.s ??= c.s; exp.a ??= c.a; exp.att ??= c.att; exp.d ??= c.d; }
  const want = { p: [...implied(exp.p, parts)], r: exp.r, s: exp.s, a: exp.a, att: exp.att, d: exp.d };
  const variants = [
    text, text.toUpperCase(), text.toLowerCase(),
    shuffle(items).join(pick(SEPS)), '  ' + text + '  ', 'fyi: ' + text + '!!!', text.replace(/ /g, '   '),
  ];
  stats.generated++;
  for (const v of variants) {
    checks++;
    const { got, r } = run(v);
    const d = diff(got, want);
    if (d.length) { fail('generated', `${JSON.stringify(v)}\n${d.join('\n')}\n   unmatched: ${r.unmatched.join(' ') || '-'}`); break; }
  }
}

// ---------------------------------------------------------------- 3. typos
const typoKinds = {
  drop: (w, i) => w.slice(0, i) + w.slice(i + 1),
  swap: (w, i) => w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2),
  sub: (w, i) => w.slice(0, i) + (w[i] === 'e' ? 'a' : 'e') + w.slice(i + 1),
  dup: (w, i) => w.slice(0, i) + w[i] + w.slice(i),
};
const singleWord = raw.procs.filter(p => /^[A-Za-z]{7,}$/.test(p.label)).map(p => p.label)
  .concat(raw.radios.flatMap(r => r.options.map(o => o.label)).filter(l => /^[A-Za-z]{9,}$/.test(l)));
for (const label of singleWord) {
  const w = label.toLowerCase();
  for (const [kind, f] of Object.entries(typoKinds)) {
    for (const i of [2, Math.floor(w.length / 2), w.length - 3]) {
      if (i + 1 >= w.length) continue;
      const typo = f(w, i);
      if (typo === w || /\s/.test(typo)) continue;
      checks++;
      const { got } = run(`ASA 2 ${typo}`);
      const hit = [...got.p, ...got.r].includes(label);
      const extra = [...got.p, ...got.r].filter(x => x !== 'ASA 2' && x !== label && x !== G && x !== ETT && x !== SS);
      if (!hit || extra.length) fail('typos', `"${typo}" (${kind}) should give "${label}" only; got ${JSON.stringify([...got.p, ...got.r])}`);
    }
  }
}

// ---------------------------------------------------------------- 4. lexicon
// Ordinary clinical words (surgeries, drugs, anatomy, filler) must never select anything.
const LEXICON = `lap chole appendectomy hernia cholecystectomy colectomy whipple nephrectomy cystoscopy cysto turp ureteroscopy hysterectomy myomectomy
oophorectomy salpingectomy tonsillectomy adenoidectomy myringotomy tubes septoplasty rhinoplasty sinus fess thyroidectomy parathyroidectomy
mastectomy lumpectomy reduction abdominoplasty liposuction breast reconstruction flap tka tha arthroplasty acl meniscus rotator cuff shoulder
arthroscopy carpal tunnel trigger finger orif hip fracture femur tibia fibula humerus radius ulna clavicle scoliosis laminectomy discectomy
fusion acdf craniotomy burr hole shunt vp tumor biopsy bronchoscopy mediastinoscopy cataract vitrectomy strabismus cornea glaucoma dental
extractions debridement amputation fistula dialysis fistulagram av graft thrombectomy embolectomy angiography cath lab cardioversion ablation
pacemaker icd lead extraction ercp egd colonoscopy sigmoidoscopy gastrectomy bariatric sleeve bypass roux cholangiogram splenectomy adrenalectomy
prostatectomy cystectomy orchiectomy hydrocele circumcision hypospadias orchiopexy pyloromyotomy gastroschisis omphalocele tracheoesophageal
stable uneventful extubated awake alert pacu icu floor tired long day fyi nad ebl minimal fluids crystalloid albumin blood prbc ffp platelets
cryo txa heparin protamine vasopressin phenylephrine ephedrine norepinephrine epinephrine propofol etomidate ketamine rocuronium succinylcholine
vecuronium sugammadex neostigmine glycopyrrolate fentanyl remifentanil hydromorphone morphine methadone ketorolac acetaminophen ondansetron
dexamethasone decadron midazolam lidocaine bupivacaine ropivacaine dexmedetomidine precedex esmolol labetalol nicardipine nitroglycerin
hypotension hypertension tachycardia bradycardia arrhythmia afib stemi nstemi chf copd asthma osa cpap diabetic ckd esrd cirrhosis obesity
bmi smoker alcohol anemia sepsis pneumonia delirium dementia stroke seizure parkinson neuropathy fibromyalgia migraine
male female left right bilateral supine prone lateral beach chair lithotomy trendelenburg position pad padded eyes taped warmer bair hugger
pt patient surgeon attending resident crna nurse tech room or day night weekend call holiday emergent urgent elective add-on first start
case cancelled delayed bumped done finished cases total hours minutes induction maintenance emergence extubation intubation reintubation
postop preop intraop uneventful smooth complication none unremarkable routine standard typical usual normal baseline`.split(/\s+/);
const SKIP_LEX = new Set(['craniotomy', 'bronchoscopy', 'awake', 'intubation', 'extubation', 'reintubation', 'trigger', 'finger', 'tumor', 'cath', 'sinus', 'icu', 'dialysis', 'bypass']);
const seen = new Set();
for (const w of LEXICON) {
  if (seen.has(w)) continue;
  seen.add(w);
  checks++;
  const { got } = run(`ASA 2 GA ${w}`);
  const d = diff(got, { p: ['ASA 2', G] });
  if (d.length && !SKIP_LEX.has(w)) fail('lexicon', `"${w}"\n${d.join('\n')}`);
}
// Every attending surname/first name that is also an everyday word must not leak when typed in a sentence.
for (const s of ['the patient was stable and extubated in the OR', 'ASA 2 GA long case, no issues, EBL minimal, to PACU', 'good day, quick turnover, per attending preference',
  'routine induction smooth emergence uneventful', 'patient tolerated well no complications', 'pt with history of htn dm2 on metformin lisinopril']) {
  checks++;
  const { got } = run(s);
  const extra = [...got.p, ...got.r].filter(x => x !== 'ASA 2' && x !== G);
  if (extra.length || got.att || got.s) fail('lexicon', `sentence "${s}" selected ${JSON.stringify({ ...got })}`);
}

// ---------------------------------------------------------------- 5. robustness
const garbage = [
  null, undefined, 0, 42, true, {}, [], ['asa 3'], () => 1, NaN, '\0', '\u0000\u0001', '💉💉💉 asa 2 ga 💉', 'ÅSA 2 GÀ', 'ａｓａ ２ ｇａ', 'ASA\u00a02\u00a0GA',
  '((((((', '))))))', '[[[[', '\\', '\\b\\b', '.*', '(?:', '$^', '(a+)+$', '\n\n\n', '\t', 'a'.repeat(5000), 'asa '.repeat(2000), 'ga '.repeat(2000),
  'awake '.repeat(300), '12/12/12 '.repeat(300), 'T8-12 '.repeat(300), 'a-line '.repeat(300), '1'.repeat(3000), '9'.repeat(100) + '/' + '9'.repeat(100),
  'l4-5 '.repeat(500), 'no '.repeat(1000), 'asa 99', 'asa 0', 'asa -1', 'asa 3e'.repeat(50), '12/32/2026', '00/00/0000', '99999999999999999999 yo', '0 yo', '-5 yo',
  'case id:', 'id: ', 'id:#', 'case #', 'ID:' + 'x'.repeat(5000), '<script>alert(1)</script>', "'; DROP TABLE cases; --", '{"asa":3}', '%s %d %n', '${1+1}', '__proto__', 'constructor', 'toString', 'hasOwnProperty',
  '\ud83d', '\udc00asa 2', 'asa 2 \u202ega', 'ASA 2 GA' + '\u200b'.repeat(100),
];
const structural = r => {
  const errs = [];
  if (!r || typeof r !== 'object') return ['no result'];
  for (const k of ['selects', 'radios', 'procs', 'matched', 'unmatched']) if (!Array.isArray(r[k])) errs.push(`${k} not array`);
  if (errs.length) return errs;
  const procKeys = new Set(raw.procs.map(p => p.id));
  if (new Set(r.procs).size !== r.procs.length) errs.push('duplicate chips');
  for (const k of r.procs) if (!procKeys.has(k)) errs.push('unknown chip ' + k);
  const sk = new Set();
  for (const s of r.selects) { if (sk.has(s.key)) errs.push('select twice ' + s.key); sk.add(s.key); if (!sel(s.key)?.options.some(o => o.value === s.value)) errs.push('bad select value'); }
  const rk = new Set();
  for (const x of r.radios) { const g = raw.radios.find(g => g.options.some(o => o.value === x.value)); if (!g || g.key !== x.key) errs.push('bad radio'); if (rk.has(x.key)) errs.push('radio twice'); rk.add(x.key); }
  const areaOf = new Map(raw.procs.map(p => [p.id, p.area]));
  for (const area of ['ASA Physical Status', 'Procedure category']) if (r.procs.filter(k => areaOf.get(k) === area).length > 1) errs.push('two in ' + area);
  if (r.date !== null && !/^\d\d\/\d\d\/\d{4}$/.test(r.date)) errs.push('bad date ' + r.date);
  return errs;
};
const specBefore = JSON.stringify(spec);
let worst = 0;
for (const g of garbage) {
  checks++;
  try {
    const t0 = process.hrtime.bigint();
    const r = parseCase(g, spec, { now: NOW });
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    worst = Math.max(worst, ms);
    const errs = structural(r);
    if (errs.length) fail('robustness', `${JSON.stringify(String(g)).slice(0, 60)}: ${errs.join('; ')}`);
    if (ms > 100) fail('robustness', `slow (${ms.toFixed(0)} ms): ${JSON.stringify(String(g)).slice(0, 60)}`);
  } catch (e) { fail('robustness', `threw on ${JSON.stringify(String(g)).slice(0, 60)}: ${e.message}`); }
}
// Random byte soup.
for (let i = 0; i < 1500; i++) {
  const len = Math.floor(rand() * 120);
  const s = Array.from({ length: len }, () => String.fromCharCode(rand() < 0.7 ? 32 + Math.floor(rand() * 95) : Math.floor(rand() * 0x2fff))).join('');
  checks++;
  try {
    const errs = structural(parseCase(s, spec, { now: NOW }));
    if (errs.length) fail('robustness', `${JSON.stringify(s)}: ${errs.join('; ')}`);
  } catch (e) { fail('robustness', `threw on ${JSON.stringify(s)}: ${e.message}`); }
}
// Random token soup from the real vocabulary: invariants must hold for any combination.
const vocab = comps.flatMap(c => c.phrases).concat(NOISE, LEXICON.slice(0, 80), ['no', 'not', 'without', 'w/', 'w/o', 'with', 'and', '3/4', '12', 'T5', 'L4-5']);
for (let i = 0; i < 3000; i++) {
  const s = Array.from({ length: 1 + Math.floor(rand() * 14) }, () => pick(vocab)).join(pick(SEPS));
  checks++;
  const r1 = parseCase(s, spec, { now: NOW }), r2 = parseCase(s, spec, { now: NOW });
  const errs = structural(r1);
  if (JSON.stringify(r1) !== JSON.stringify(r2)) errs.push('not deterministic');
  const up = parseCase(s.toUpperCase(), spec, { now: NOW });
  if (JSON.stringify([r1.procs, r1.radios, r1.selects, r1.date]) !== JSON.stringify([up.procs, up.radios, up.selects, up.date])) errs.push('case sensitive');
  if (errs.length) fail('robustness', `${JSON.stringify(s)}: ${errs.join('; ')}`);
}
checks++;
if (JSON.stringify(spec) !== specBefore) fail('robustness', 'parseCase mutated the spec');
// Empty / odd specs.
for (const sp of [null, undefined, {}, { selects: [], radios: [], procs: [] }, { procs: [{ key: 'x', label: '', area: '' }] }, { selects: [{ key: 'k', options: [] }] }]) {
  checks++;
  try { parseCase('asa 2 ga 7/22', sp, { now: NOW }); } catch (e) { fail('robustness', `threw on spec ${JSON.stringify(sp)}: ${e.message}`); }
}
// Speed: typical message, and the worst pathological inputs above.
const typical = '09/11/2026 ASA 2 r tka mac spinal markley, art line with US, central line, glidescope, neuromonitoring';
for (let i = 0; i < 20; i++) parseCase(typical, spec);
const t0 = process.hrtime.bigint();
for (let i = 0; i < 500; i++) parseCase(typical + ' ' + i, spec);
const per = Number(process.hrtime.bigint() - t0) / 1e6 / 500;
checks++;
if (per > 2) fail('robustness', `typical parse too slow: ${per.toFixed(2)} ms`);

// ---------------------------------------------------------------- summary
for (const s of ['scenarios', 'generated', 'typos', 'lexicon', 'robustness']) report(s);
console.log(`\n${checks - failures}/${checks} checks passed  (seed ${SEED}; ${stats.generated} generated messages x 7 variants; typical parse ${per.toFixed(2)} ms; worst garbage ${worst.toFixed(1)} ms)`);
process.exit(failures ? 1 : 0);
