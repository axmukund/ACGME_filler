// Tired-resident test cases. Expected values are the exact option labels on the ADS form.
// Fields left out mean "nothing should be selected" (so over-matching fails the test).
//   d: date, s: site, att: attending, a: age band, r: case-type radios, p: chips
const G = 'General Maintenance', MAC = 'MAC &/or Sedation', SP = 'Spinal', EPI = 'Epidural';
const CSE = 'Combined Spinal-Epidural (CSE)', SS = 'Peripheral Nerve Block Single Shot', CONT = 'Peripheral Nerve Block Continuous';
const SGA = 'Supraglottic Airway', DL = 'Laryngoscope - Direct', VL = 'Laryngoscope - Indirect', ETT = 'Oral ETT', NETT = 'Nasal ETT';
const FOB = 'Flexible Bronchoscopic', AW = 'Awake Intubation', BB = 'Bronchial Blocker', DLT = 'DLT';
const AOTH = 'Airway Management - Other', JET = 'Jet Ventilation', MASK = 'Mask';
const ART = 'Arterial Catheter', CVC = 'Central Venous Catheter', PAC = 'Pulmonary Artery Catheter', US = 'Ultrasound used for line placement';
const CSF = 'CSF Drain', EP = 'Electrophysiologic monitoring (SSEP, MEP, EMG, EEG', TEE = 'Transesophageal Echo (TEE)';
const A = ['a. < 3 months', 'b. >= 3 mos. and < 3 yr.', 'c. >= 3 yr. and < 12 yr.', 'd. >= 12 yr. and < 65 yr.', 'e. >= 65 year'];
const KP = 'Kaiser Permanente Medical Center (San Francisco)', SFGH = 'San Francisco General Hospital Medical Center';
const MB = 'UCSF Health Mission Bay', MZ = 'UCSF Health Mount Zion', PARN = 'UCSF Health Parnassus';
const VA = 'Veterans Affairs Medical Center (San Francisco)';
const NTLTP = 'Non-Trauma Life-Threatening Pathology', TLTP = 'Trauma Life-Threatening Pathology';

const cases = [
  // Examples from the request
  { t: 'ASA 3 GA art line with US, central line, glidescope, neuromonitoring, shimabukuro 07/22/2026', d: '07/22/2026', att: 'Shimabukuro, David', p: ['ASA 3', G, ART, US, CVC, VL, ETT, EP] },
  { t: '08/20/2026 ASA 3 cysto LMA mcclung', d: '08/20/2026', att: 'McClung, Laura', p: ['ASA 3', SGA, G] },
  { t: '09/11/2026 ASA 2 r tka mac spinal markley', d: '09/11/2026', att: 'Markley, John', p: ['ASA 2', MAC, SP] },

  // ASA classes, mixed shorthand
  { t: 'asa1 lap chole GA ett', p: ['ASA 1', G, ETT] },
  { t: 'ASA IV open AAA 66m GETA art line cvc', a: A[4], p: ['ASA 4', 'Procedures on major vessels (open)', G, ETT, ART, CVC] },
  { t: 'ASA 5 ruptured AAA GA ETT art cvc', p: ['ASA 5', 'Procedures on major vessels (open)', G, ETT, ART, CVC] },
  { t: 'asa 6 organ procurement GA', p: ['ASA 6', G] },
  { t: '1E appy ga rsi', p: ['ASA 1E', G, ETT] },
  { t: 'asa 2e ex lap ga ett', p: ['ASA 2E', G, ETT] },
  { t: 'ASA 3 E hip fx spinal', p: ['ASA 3E', SP] },
  { t: 'asa 4e perf bowel GA ETT art line', p: ['ASA 4E', G, ETT, ART] },
  { t: 'ASA 5E gsw ex lap GA ett art cvc', r: [TLTP], p: ['ASA 5E', G, ETT, ART, CVC] },
  { t: 'ASA 4E ruptured AAA LTP GA ett art', r: [NTLTP], p: ['ASA 4E', 'Procedures on major vessels (open)', G, ETT, ART] },

  // OB
  { t: 'ASA 2 CSE 32yo hr svd', a: A[3], p: ['ASA 2', CSE, 'Vaginal Delivery High-Risk'] },
  { t: 'ASA 2 labor epidural 28yo', a: A[3], p: ['ASA 2', EPI, 'Vaginal Delivery'] },
  { t: 'ASA 2 stat c/s 31yo spinal', a: A[3], p: ['ASA 2E', 'Cesarean Section', SP] },
  { t: 'ASA 3 HR cesarean severe pre-e GA ett', p: ['ASA 3', 'Cesarean Section High-Risk', G, ETT] },

  // Cardiac / vascular / neuro / thoracic
  { t: 'ASA 4 CABG GA art cvc swan TEE', p: ['ASA 4', 'Cardiac with CPB', G, ART, CVC, PAC, TEE] },
  { t: 'ASA 4 tavr mac TEE art', p: ['ASA 4', 'Cardiac without CPB', MAC, TEE, ART] },
  { t: 'ASA 3 EVAR GA art line', p: ['ASA 3', 'Procedures on major vessels (endovascular)', G, ART] },
  { t: 'ASA 4E stroke thrombectomy GA ett art', p: ['ASA 4E', 'Intracerebral (endovascular)', G, ETT, ART] },
  { t: 'ASA 3 aneurysm clipping GA art line ssep csf drain', p: ['ASA 3', 'Intracerebral Vascular (open)', G, ART, EP, CSF] },
  { t: 'ASA 3 crani tumor GA art line neuromonitoring', p: ['ASA 3', 'Intracerebral Nonvascular (open)', G, ART, EP] },
  { t: 'ASA 3 vats lobectomy GA DLT epidural T5 art line', p: ['ASA 3', 'Intrathoracic non-cardiac', G, DLT, EPI, 'T 1-7', ART] },

  // Neuraxial sites
  { t: 'ASA 1 3yo hernia caudal GA mask', a: A[2], p: ['ASA 1', 'Caudal', G, MASK] },
  { t: 'ASA 2 cervical epidural', p: ['ASA 2', EPI, 'Cervical'] },
  { t: 'ASA 2 lumbar spinal 70yo', a: A[4], p: ['ASA 2', SP, 'Lumbar'] },
  { t: 'ASA 3 open chole GA T10 epidural', p: ['ASA 3', G, EPI, 'T 8-12'] },

  // Airway
  { t: 'ASA 2 nasal ETT dental GA', p: ['ASA 2', NETT, G] },
  { t: 'ASA 4 awake fiberoptic ga tumor', p: ['ASA 4', AW, FOB, G] },
  { t: 'ASA 3 bronchial blocker lobectomy GA', p: ['ASA 3', BB, 'Intrathoracic non-cardiac', G] },
  { t: 'ASA 2 laryngeal surgery jet vent GA', p: ['ASA 2', JET, G] },
  { t: 'ASA 1 4yo myringotomy mask GA', a: A[2], p: ['ASA 1', MASK, G] },
  { t: 'ASA 3 trach other airway GA', p: ['ASA 3', AOTH, G] },
  { t: 'ASA 3 bronch EBUS MAC', p: ['ASA 3', FOB, MAC] },
  { t: 'ASA 2 DL ETT', p: ['ASA 2', DL, ETT, G] },
  { t: 'ASA 3 unanticipated difficult airway glidescope', r: ['Unanticipated'], p: ['ASA 3', VL, ETT, G] },
  { t: 'ASA 3 anticipated difficult airway awake fob', r: ['Anticipated'], p: ['ASA 3', AW, FOB] },

  // Peripheral nerve blocks
  { t: 'ASA 2 shoulder ISB GA', p: ['ASA 2', 'Interscalene', SS, G] },
  { t: 'ASA 2 tka spinal MAC adductor canal block sciatic', p: ['ASA 2', 'Adductor Canal', 'Sciatic', SS, SP, MAC] },
  { t: 'ASA 2 ankle ORIF popliteal saphenous ankle block GA', p: ['ASA 2', 'Popliteal', 'Saphenous', 'Ankle', SS, G] },
  { t: 'ASA 3 hip fx femoral block lumbar plexus', p: ['ASA 3', 'Femoral', 'Lumbar Plexus', SS] },
  { t: 'ASA 2 arm ORIF supraclavicular axillary infraclavicular GA', p: ['ASA 2', 'Supraclavicular', 'Axillary', 'Infraclavicular', SS, G] },
  { t: 'ASA 2 mastectomy GA ESP paravertebral', p: ['ASA 2', 'Erector Spinae Plane', 'Paravertebral', SS, G] },
  { t: 'ASA 3 lap chole GA QL TAP', p: ['ASA 3', 'Quadratus Lumborum', 'Transverse Abdominal Plane', SS, G] },
  { t: 'ASA 2 eye block retrobulbar MAC', p: ['ASA 2', 'Retrobulbar', SS, MAC] },
  { t: 'ASA 2 hand wrist block other pnb site MAC', p: ['ASA 2', 'Other - peripheral nerve blockade site', SS, MAC] },
  { t: 'ASA 2 shoulder interscaline catheter GA', p: ['ASA 2', 'Interscalene', CONT, G] },

  // Pain service
  { t: 'acute pain consult 55yo', a: A[3], p: ['Acute pain consult'] },
  { t: 'cancer pain 70f', a: A[4], p: ['Cancer pain consult'] },
  { t: 'chronic pain consult 45 yo facet esi', a: A[3], p: ['Chronic pain consult', 'Facet Procedure', 'Epidural (pain proc)'] },
  { t: 'pca check 60yo', a: A[3], p: ['PCA Pt Controlled Analgesia'] },
  { t: 'pcea check 28yo', a: A[3], p: ['PCEA- Epidural Pt Controlled Analgesia'] },
  { t: 'perineural pca check', p: ['Nerve catheter -Perineural PCA'] },
  { t: 'other post-op pain eval', p: ['Other - post op pain evaluation'] },
  { t: 'genitofemoral ilioinguinal iliohypogastric', p: ['Genitofemorial', 'Ilioinguinal', 'Iliohypogastric'] },
  { t: 'intercostal lfcn pudendal', p: ['Intercostal', 'Lateral Femoral Cutaneous', 'Pudendal'] },
  { t: 'stellate suprascapular trigger point', p: ['Stellate Ganglion', 'Suprascapular', 'Trigger Point'] },
  { t: 'lumbar sympathetic tfesi', p: ['Lumbar Sympathetic', 'Nerve Root'] },
  { t: 'other pain proc', p: ['Other - Pain Procedures'] },

  // Sites
  { t: 'ASA 2 GA kaiser', s: KP, p: ['ASA 2', G] },
  { t: 'ASA 2 GA zsfg', s: SFGH, p: ['ASA 2', G] },
  { t: 'ASA 2 GA mission bay', s: MB, p: ['ASA 2', G] },
  { t: 'ASA 2 GA mount zion', s: MZ, p: ['ASA 2', G] },
  { t: 'ASA 2 GA parnassus', s: PARN, p: ['ASA 2', G] },
  { t: 'asa 2 ga ucsf', s: PARN, p: ['ASA 2', G] },
  { t: 'ASA 2 GA vamc', s: VA, p: ['ASA 2', G] },
  { t: 'asa 2 ga other site', s: 'Other Site', p: ['ASA 2', G] },

  // Ages
  { t: 'ASA 3E 4 wk pyloric ga ett', a: A[0], p: ['ASA 3E', G, ETT] },
  { t: 'ASA 2 8mo hernia GA mask', a: A[1], p: ['ASA 2', MASK, G] },
  { t: 'ASA 2 78yo cataract MAC', a: A[4], p: ['ASA 2', MAC] },

  // Dates and messy typing
  { t: '7/22 ASA 2 GA', d: '07/22/2026', p: ['ASA 2', G] },
  { t: 'asa 2 ga 07-22-26', d: '07/22/2026', p: ['ASA 2', G] },
  { t: 'asa  iii   GA,,, art line;; US... glidscope', p: ['ASA 3', G, ART, US, VL, ETT] },
  { t: 'ASA3 TIVA ssep', p: ['ASA 3', G, EP] },
  { t: 'ASA 2 TIVA, a-line, rij introducer, us guided', p: ['ASA 2', G, ART, CVC, US] },
  { t: 'asa 2 mcclung ga', att: 'McClung, Laura', p: ['ASA 2', G] },
];

module.exports = { cases, L: { G, MAC, SP, EPI, CSE, SS, CONT, SGA, DL, VL, ETT, NETT, FOB, AW, BB, DLT, AOTH, JET, MASK, ART, CVC, PAC, US, CSF, EP, TEE, A, KP, SFGH, MB, MZ, PARN, VA, NTLTP, TLTP } };
