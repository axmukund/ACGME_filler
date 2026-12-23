// Local natural-language matcher: no network, no AI. Matches free text against
// the option labels found on the live ADS form.
//
// Pipeline (parseCase)
//  1. Normalise text (case, accents, punctuation) and pull out structured bits:
//     case ID, ASA, neuraxial levels, date, patient age.
//  2. Apply ALIASES in order: shorthand a resident would type -> the exact option(s) it means.
//     Matched text is masked so it cannot be matched twice. Negated mentions ("no art line")
//     are ignored.
//  3. Match the remaining words against every option label (suffix + typo tolerant).
//  4. Add options that are clinically implied (LMA => general, glidescope => ETT ...).
//
// Teach it new shorthand by adding a row to ALIASES (ORDER MATTERS: specific rules first):
//   { re: /\bregex\b/, to: ['start of option label'] [, unless: /re/] [, needs: /re/] [, eat: true] }
//  - `to` is compared with the option label (lower-case words) from its start;
//    end it with `$` to require the whole label (e.g. 'cesarean section$').
//  - `unless` / `needs` are tested against the whole message.
//  - `eat: true` removes the words (reported as "not matched") when `needs` fails, so an
//    ambiguous word such as "femoral hernia" is not mistaken for a block site.
(function (root) {
  'use strict';

  const CTX_BLOCK = /\b(?:blocks?|pnb|snb|ssnb|cpnb|nerves?|isb|inters\w+|interscalene|supraclav\w*|infraclav\w*|adductor|esp|erector|tap|qlb?|quadratus|pvb|paravertebral|plexus|sciatic|retrobulbar)\b/;
  const CTX_NEURAXIAL = /\b(?:epidurals?|epi|spinals?|cse|sab|saddle|neuraxial|labor)\b/;
  const CTX_LINE = /\b(?:art|arterial|a[- ]?line|aline|central|cvc|lines?|pac|swan|cordis|introducer|[rl]?ij|tlc|trialysis)\b/;
  const ENDO = /\b(?:evar|tevar|fevar|endovascular|stent\w*)\b/;
  const HIGH_RISK = /\b(?:high[- ]?risk|hr)\b/;
  const SPINAL_SURGERY = '(?!\\s+(?:fusion|surg\\w*|cord|stimulator|lami\\w*|instrumentation|deformity|stenosis|tumou?r|decompression|hardware|injury|pain|abscess|hematoma|dysraphism))';
  const UNIT_AFTER = '\\s*(?:%|(?:hrs?|hours?|h|mins?|minutes?|ml|cc|mg|mcg|kg|cm|l|x|units?|u)\\b)';

  const ALIASES = [
    // ---- sites ------------------------------------------------------------
    { re: /\b(?:mission bay|mb|mbh|benioff|ucsf mb)\b/, to: ['ucsf health mission bay'] },
    { re: /\b(?:mount zion|mt zion|mz)\b/, to: ['ucsf health mount zion'] },
    { re: /\b(?:parnassus|parn|moffitt|ppp)\b/, to: ['ucsf health parnassus'] },
    { re: /\b(?:zsfg|sfgh|zuckerberg|sf general|san francisco general|general hospital)\b/, to: ['san francisco general hospital'] },
    { re: /\b(?:va|vamc|vasf|veterans?(?: affairs)?|sfvamc)\b/, to: ['veterans affairs medical center'] },
    { re: /\b(?:kaiser|kp|kpsf)\b/, to: ['kaiser permanente'] },
    { re: /\bucsf\b/, to: ['ucsf health parnassus'], unless: /\b(?:mission bay|mb|mbh|mount zion|mt zion|mz|parnassus|parn|benioff|moffitt)\b/ },

    // ---- case-type radios -------------------------------------------------
    { re: /\bnon[- ]?trauma(?: life[- ]?threatening(?: pathology)?)?\b|\b(?:ltp|life[- ]?threatening)\b/, to: ['non trauma life threatening'], unless: /\b(?:trauma activation|gsw|stab|mvc|mva)\b/ },
    { re: /\b(?:trauma|polytrauma|gsw|stab(?:bing)?|mvc|mva)\b/, to: ['trauma life threatening'] },
    { re: /\bunanticipated\b(?:\s+difficult(?:\s+(?:airway|intubation))?)?|\b(?:unexpected|surprise)\s+difficult(?:\s+(?:airway|intubation))?/, to: ['unanticipated'] },
    { re: /\b(?:(?:known|expected|anticipated)\s+)?difficult\s+airway\b|\banticipated\b|\b(?:known|expected)\s+da\b/, to: ['anticipated'] },

    { re: /\bother (?:pnb|nerve block|block) site\b/, to: ['other peripheral nerve blockade site'] },

    // ---- pain service (before the generic "block" rule so their own "block" is eaten) ----
    { re: /\bperineural pca\b|\bnerve cath\w* (?:pca|check|eval\w*)\b|\bon[- ]?q\b/, to: ['nerve catheter perineural pca'] },
    { re: /\bacute pain(?: consult| service| svc)?\b/, to: ['acute pain consult'] },
    { re: /\bcancer pain(?: consult)?\b/, to: ['cancer pain consult'] },
    { re: /\bchronic pain(?: consult)?\b/, to: ['chronic pain consult'] },
    { re: /\bpcea\b/, to: ['pcea epidural'] },
    { re: /\bpca\b/, to: ['pca pt controlled'] },
    { re: /\bother (?:post[- ]?op )?pain eval\w*\b/, to: ['other post op pain'] },
    { re: /\b(?:esi|epidural steroid(?: injection)?|pain epidural|epidural blood patch|ebp)\b/, to: ['epidural pain proc'] },
    { re: /\bother pain proc\w*\b/, to: ['other pain procedures'] },
    { re: /\b(?:lateral femoral cutaneous(?: nerve)?(?: block)?|lfcn)\b/, to: ['lateral femoral cutaneous'] },
    { re: /\b(?:facets?(?: block| injection)?|medial branch(?: block)?|mbb)\b/, to: ['facet procedure'] },
    { re: /\bilioinguinal(?: nerve)?(?: block)?\b/, to: ['ilioinguinal'] },
    { re: /\biliohypogastric(?: nerve)?(?: block)?\b/, to: ['iliohypogastric'] },
    { re: /\bpudendal(?: nerve)?(?: block)?\b/, to: ['pudendal'] },
    { re: /\bintercostal(?: nerve)?(?: block)?\b/, to: ['intercostal'] },
    { re: /\bsuprascapular(?: nerve)?(?: block)?\b/, to: ['suprascapular'] },
    { re: /\bgenitofemor\w*(?: nerve)?(?: block)?\b/, to: ['genitofemorial'] },
    { re: /\b(?:stellate(?: ganglion)?(?: block)?|sgb)\b/, to: ['stellate ganglion'] },
    { re: /\b(?:trigger points?(?: injections?)?|tpi)\b/, to: ['trigger point'] },
    { re: /\b(?:nerve roots?|transforaminal|tfesi)\b/, to: ['nerve root'] },
    { re: /\b(?:lumbar sympathetic(?: block)?|lsb)\b/, to: ['lumbar sympathetic'] },

    // ---- monitoring -------------------------------------------------------
    { re: /\b(?:neuro ?monitor\w*|ionm|ssep|meps?|eeg|emg|electrophys\w*|nm)\b/, to: ['electrophysiologic monitoring'] },
    { re: /\b(?:tee|trans ?esophageal(?: echo\w*)?|intra[- ]?op(?:erative)? echo)\b/, to: ['transesophageal echo'] },
    { re: /\b(?:csf drain\w*|lumbar (?:csf )?drain\w*)\b/, to: ['csf drain'] },

    // ---- peripheral nerve block sites (before the generic "block" rule) ------
    { re: /\b(?:adductor(?: canal)?|acb)\b/, to: ['adductor canal'] },
    { re: /\bac block\b/, to: ['adductor canal', 'peripheral nerve block single shot'] },
    { re: /\b(?:esp|erector(?: spinae)?(?: plane)?)\b/, to: ['erector spinae plane'] },
    { re: /\b(?:isb|interscalene|scalene)\b/, to: ['interscalene'] },
    { re: /\b(?:supraclav\w*|sclav)\b/, to: ['supraclavicular'] },
    { re: /\b(?:infraclav\w*)\b/, to: ['infraclavicular'] },
    { re: /(?<!\b(?:spinal|lumbar) )\b(?:tap|transversus abdominis(?: plane)?|transverse abdominal(?: plane)?)\b/, to: ['transverse abdominal plane'] },
    { re: /\b(?:qlb?|quadratus(?: lumborum)?)\b/, to: ['quadratus lumborum'] },
    { re: /\b(?:pvb|paravertebral)\b/, to: ['paravertebral'] },
    { re: /\b(?:lumbar plexus|psoas)\b/, to: ['lumbar plexus'] },
    { re: /\bsciatic\b/, to: ['sciatic'] },
    { re: /\bretrobulbar\b/, to: ['retrobulbar'] },
    { re: /\bankle block\b/, to: ['ankle', 'peripheral nerve block single shot'] },
    // Anatomy words that are also surgical sites: only a block site when block context is present.
    { re: /\bfemoral\b/, to: ['femoral$'], needs: CTX_BLOCK, eat: true },
    { re: /\baxillary\b/, to: ['axillary'], needs: CTX_BLOCK, eat: true },
    { re: /\bpopliteal\b/, to: ['popliteal'], needs: CTX_BLOCK, eat: true },
    { re: /\bsaphenous\b/, to: ['saphenous'], needs: CTX_BLOCK, eat: true },
    { re: /\bankle\b/, to: ['ankle$'], needs: CTX_BLOCK, eat: true },

    // ---- neuraxial sites (need a neuraxial word, so "lumbar fusion" is ignored) ---
    { re: /\bcaudal(?: block| epidural)?\b/, to: ['caudal'] },
    { re: /\b(?:lumbar|l\s?[1-5](?:\s*[-\/]\s*[1-5])?)\b/, to: ['lumbar$'], needs: CTX_NEURAXIAL, eat: true },
    { re: /\bcervical\b/, to: ['cervical'], needs: CTX_NEURAXIAL, eat: true },

    // ---- laryngoscopes first: "c-mac" / "mac 3" must not be read as MAC sedation ----
    { re: /\b(?:glid\w*|c[- ]?mac|mcgrath|airtraq|king vision|storz|video(?: laryngoscop\w*| ?scope| l)?|vl|indirect(?: laryngoscop\w*)?|hyperangulated)\b/, to: ['laryngoscope indirect'] },
    { re: /\b(?:macintosh|mac blade|mac\s*[1-4]|dl|direct laryngoscop\w*|direct lary\w*)\b/, to: ['laryngoscope direct'] },

    // ---- anesthesia type --------------------------------------------------
    { re: /\bgeta\b/, to: ['general maintenance', 'oral ett'] },
    { re: /\b(?:cse|combined spinal[- ]epidural|spinal[- ]epidural|combined spinal)\b/, to: ['combined spinal epidural'] },
    { re: /\bepidural (?:cath(?:eter)?s?|infusion|catheter placement)\b/, to: ['epidural$'] },
    { re: /\b(?:ga|gas|inhal\w*|tiva|volatile|sevo\w*|des\w*flurane|iso\w*flurane)\b|\bgen(?:eral)?(?:\s+(?:anesth\w*|anes))?\b(?!\s+(?:surg\w*|medicine|ortho\w*|peds))/, to: ['general maintenance'] },
    { re: /\b(?:monitored anesthesia care|mac|(?:conscious |moderate )?sedation|sedate\w*)\b(?!\s*(?:blade|[1-4]\b))/, to: ['mac sedation'] },
    { re: new RegExp('\\b(?:sab|saddle(?: block)?|spinal(?: anesth\\w*| anes| block)?)\\b' + SPINAL_SURGERY), to: ['spinal'] },
    { re: /\bspinal\b/, to: [] },
    { re: /\bepidural (?:hematoma|abscess)\b/, to: [] },
    { re: /\b(?:cpnb|continuous (?:peripheral )?(?:nerve )?(?:block|catheter|pnb)|(?:nerve|pnb|block|perineural) cath(?:eter)?s?)\b/, to: ['peripheral nerve block continuous'] },
    { re: /\b(?:pnb|snb|ssnb|nerve blocks?|single[- ]shot(?: blocks?| pnb)?)\b|(?<!\b(?:spinal|epidural|bronchial|caudal|heart|av|bundle branch|saddle|branch) )\bblocks?\b/, to: ['peripheral nerve block single shot'] },

    // ---- airway -----------------------------------------------------------
    { re: /\b(?:lmas?|i[- ]?gels?|sga|supraglottic(?: airway)?|laryngeal mask(?: airway)?)\b/, to: ['supraglottic airway'] },
    { re: /\b(?:nett|nasotracheal|nasal (?:ett|intubation|tube|rae)|nasal(?!\s+(?:cannula|prongs|mask|surg\w*|polyp\w*|septum|fracture|cavity|packing|trumpet|congestion|spray)\b))\b/, to: ['nasal ett'] },
    { re: /\bawake intubation\b|\bawake\b(?=.{0,15}\b(?:fob|fiber\w*|intubat\w*|nasal|ett|video|glide\w*|vl|lma|trach\w*)\b)/, to: ['awake intubation'] },
    { re: /\bawake\b/, to: [] },
    { re: /\brigid bronch\w*\b/, to: ['airway management other'] },
    { re: /\b(?:fob|fiber[- ]?optic|flexible bronch\w*|bronchoscop\w*|bronch|ebus)\b/, to: ['flexible bronchoscopic'] },
    { re: /\b(?:bronchial block(?:ers?)?|blockers?)\b/, to: ['bronchial blocker'] },
    { re: /\b(?:dlt|double[- ]lumen(?: tube)?)\b/, to: ['dlt'] },
    { re: /\b(?:jet(?: vent\w*)?|hfjv)\b/, to: ['jet ventilation'] },
    { re: /\b(?:mask(?: vent\w*)?|bvm)\b/, to: ['mask'] },
    { re: /\b(?:other airway|airway other)\b/, to: ['airway management other'] },
    { re: /\b(?:oral (?:ett|intubation|tube)|orotracheal|rsi|ett)\b/, to: ['oral ett'] },
    { re: /\bintubat\w*\b/, to: ['oral ett'], unless: /\b(?:nett|nasal|nasotracheal|awake|dlt|double|lmas?|supraglottic|fob|fiber\w*|glid\w*|video|c[- ]?mac|vl|mcgrath|macintosh|mac\s*[1-4]|dl)\b/ },

    // ---- procedure category -----------------------------------------------
    { re: /\b(?:high[- ]?risk|hr)\s+(?:c[- ]?sec\w*|c(?:ae|e)sarean|c\/s|cs)\b/, to: ['cesarean section high risk'] },
    { re: /\b(?:c[- ]?sec\w*|c(?:ae|e)sarean|c\/s|cs)\b/, to: ['cesarean section$'], unless: HIGH_RISK },
    { re: /\b(?:high[- ]?risk|hr)\s+(?:svd|nsvd|vag\w* del\w*|delivery|vbac|labor)\b/, to: ['vaginal delivery high risk'] },
    { re: /\b(?:svd|nsvd|vbac|tolac|vag(?:inal)? (?:del\w*|birth)|normal delivery|delivery|labor)\b/, to: ['vaginal delivery$'], unless: HIGH_RISK },
    { re: /\b(?:off[- ]pump|opcab|tavr|tmvr|mitraclip|watchman|cardiac (?:without|w\/o|no) cpb|(?:without|no) cpb)\b/, to: ['cardiac without cpb'] },
    { re: /\b(?:cabg|avr|mvr|cpb|on[- ]pump|open heart|bentall)\b/, to: ['cardiac with cpb'] },
    { re: /\b(?:evar|tevar|fevar|endovascular aortic|carotid stent\w*)\b/, to: ['procedures on major vessels endovascular'] },
    { re: /\b(?:open aaa|aaa|aortic repair|carotid|cea|fem[- ]?pop|ax[- ]?fem|fem[- ]?fem|bypass graft|endarterectomy)\b/, to: ['procedures on major vessels open'], unless: ENDO },
    { re: /\b(?:(?:stroke|lvo|mca|neuro\w*|cerebral)\b.{0,20}\b(?:thrombectomy|coil\w*|embol\w*)|(?:thrombectomy|coil\w*|embol\w*)\b.{0,20}\b(?:stroke|lvo|mca|neuro\w*|cerebral)|neuro ?vascular|mechanical thrombectomy|coiling)\b/, to: ['intracerebral endovascular'] },
    { re: /\b(?:aneurysm clip\w*|clipping|avm|vascular crani\w*)\b/, to: ['intracerebral vascular open'] },
    { re: /\b(?:crani\w*|dbs|brain tumor)\b/, to: ['intracerebral nonvascular open'] },
    { re: /\b(?:thoracotomy|vats|lobectomy|pneumonectomy|esophagectomy|segmentectomy|decortication|thoracic (?:surgery|case)|rul|rml|rll|lll|lul)\b/, to: ['intrathoracic non cardiac'] },

    // ---- vascular access (ultrasound first: it needs the line words) --------
    { re: /\b(?:us|u\/s|ultrasound|us[- ]guided|ultrasound[- ]guided)\b/, to: ['ultrasound used for line'], needs: CTX_LINE },
    { re: /\b(?:art(?:erial)?(?:[- ]?(?:line|cath(?:eter)?))?|a[- ]?line|aline)\b/, to: ['arterial catheter'] },
    { re: /\b(?:cvc|central(?: venous)?(?: line| catheter| access)?|cordis|introducer|tlc|trialysis|[rl]?ij)\b/, to: ['central venous catheter'] },
    { re: /\b(?:pac|pa cath(?:eter)?|swan(?:[- ]ganz)?|pulmonary art\w* cath(?:eter)?)\b/, to: ['pulmonary artery catheter'] },

    // A bare "cath"/"catheter"/"continuous" next to a block word means a continuous nerve catheter.
    { re: /\b(?:cath(?:eter)?s?|continuous)\b/, to: ['peripheral nerve block continuous'], needs: CTX_BLOCK },
  ];

  const STOP = new Set(['a', 'an', 'and', 'the', 'of', 'with', 'w', 'for', 'under', 'to', 'in', 'on', 'plus', 'by', 'dr', 'or', 'used', 'pt', 'case', 'pls']);
  const SUFFIXES = ['s', 'es', 'ed', 'ing', 'er', 'ers'];
  const ROMAN = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6' };
  const EXCLUSIVE_AREA = /^(?:asa physical status|procedure category)/i;
  const MAX_INPUT = 2000;
  const MASK = '\u0001';
  // Surnames that are also everyday words: a bare mention needs "dr"/"attending" or a first name.
  const EVERYDAY = new Set(['long', 'bell', 'gray', 'grey', 'hill', 'king', 'lane', 'law', 'sun', 'west', 'wood', 'mark', 'pan', 'tan', 'baker', 'jordan', 'thomas', 'neil', 'taylor', 'moore', 'may', 'young', 'rose', 'bush', 'case', 'day', 'hall', 'park', 'ward', 'page', 'post', 'price', 'rich', 'sharp', 'short', 'small', 'strong', 'best', 'cook', 'fish', 'ford', 'lamb', 'reed', 'rice', 'ross', 'sand', 'shaw', 'stone', 'wells', 'wolf', 'wolfe', 'winter', 'bird', 'chase', 'drake', 'field', 'frank', 'hunt', 'hunter', 'love', 'mason', 'miller', 'noble', 'pierce', 'rock', 'star', 'swan', 'tang', 'wong', 'wen']);
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const NEGATOR = /\b(?:no|not|without|declined|refused|denies|denied|neg(?:ative)?|didn'?t need|cancell?ed)\b/g;
  const DETERMINERS = '(?:(?:a|an|any|the|need|for) )*';

  const clean = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = s => clean(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !STOP.has(w));
  const norm = s => words(s).join(' ');

  // Compile aliases once.
  const RULES = ALIASES.map(a => ({
    ...a,
    gre: new RegExp(a.re.source, 'g'),
    forced: a.to.map(t => (t.endsWith('$') ? norm(t.slice(0, -1)) + '$' : norm(t))),
  }));

  // ---- small string helpers ----------------------------------------------
  // Damerau-Levenshtein with early exit (an adjacent swap counts as one edit).
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const d = [];
    for (let i = 0; i <= a.length; i++) d[i] = [i];
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    return d[a.length][b.length];
  }

  // ---- dates -------------------------------------------------------------
  const pad = n => String(n).padStart(2, '0');
  const validDay = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();

  function parseDate(text, now) {
    const fmt = (y, m, d) => `${pad(m)}/${pad(d)}/${y}`;
    const pick = (m, y, mo, d, explicitYear) => {
      if (!explicitYear) {
        y = now.getFullYear();
        // "12/28" typed in early January means last December.
        if (validDay(y, mo, d) && new Date(y, mo - 1, d) - now > 7 * 864e5) y--;
      } else if (y < 100) y += 2000;
      if (y < 2000 || y > 2100 || !validDay(y, mo, d)) return null;
      return { value: fmt(y, mo, d), rest: text.replace(m[0], ' ') };
    };
    let m, re;
    re = /(?<![\w\/.-])(\d{4})-(\d{1,2})-(\d{1,2})(?![\w\/-])/g;
    while ((m = re.exec(text))) { const r = pick(m, +m[1], +m[2], +m[3], true); if (r) return r; }
    re = new RegExp('(?<![\\w\\/.-])(\\d{1,2})[\\/-](\\d{1,2})(?:[\\/-](\\d{4}|\\d{2}))?(?![\\w\\/-])', 'g');
    while ((m = re.exec(text))) {
      if (!m[3] && new RegExp('^' + UNIT_AFTER).test(text.slice(m.index + m[0].length))) continue;
      if (!m[3] && /\b[lt]\s*$/.test(text.slice(Math.max(0, m.index - 3), m.index))) continue;
      const r = pick(m, m[3] ? +m[3] : 0, +m[1], +m[2], !!m[3]);
      if (r) return r;
    }
    re = /(?<![\w\/.-])(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?![\w\/-])/g;
    while ((m = re.exec(text))) { const r = pick(m, +m[3], +m[1], +m[2], true); if (r) return r; }
    const mon = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
    re = new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'g');
    while ((m = re.exec(text))) { const r = pick(m, m[3] ? +m[3] : 0, MONTHS[m[1].slice(0, 3)], +m[2], !!m[3]); if (r) return r; }
    re = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${mon}(?:,?\\s*(\\d{4}))?\\b`, 'g');
    while ((m = re.exec(text))) { const r = pick(m, m[3] ? +m[3] : 0, MONTHS[m[2].slice(0, 3)], +m[1], !!m[3]); if (r) return r; }
    m = text.match(/\b(today|tonight|yesterday|yday)\b/);
    if (m) {
      const d = new Date(now);
      if (m[1] === 'yesterday' || m[1] === 'yday') d.setDate(d.getDate() - 1);
      return { value: fmt(d.getFullYear(), d.getMonth() + 1, d.getDate()), rest: text.replace(m[0], ' ') };
    }
    return { value: null, rest: text };
  }

  // ---- age bands (a-e) ---------------------------------------------------
  const OB = /\b(?:gest\w*|preg\w*|c(?:ae|e)sarean|section|c\/s|svd|nsvd|labor|deliver\w*|g\d\s?p\d|ob)\b/;
  const NOT_AGE = '(?!\\s*(?:post|s\\/p|ago|out|after|of|history|hx|pp|pregnant|status)\\b)';
  const yearsBand = n => (n < 3 ? 'b' : n < 12 ? 'c' : n < 65 ? 'd' : 'e');
  const AGE_RULES = [
    [new RegExp(`\\b(\\d{1,3})(?:\\.\\d+)?\\s*(?:wks?|weeks?|days?)\\b${NOT_AGE}`), (n, t) => (/day/.test(t) ? (n <= 90 ? 'a' : 'b') : (n <= 12 ? 'a' : 'b'))],
    [new RegExp(`\\b(\\d{1,3})(?:\\.\\d+)?\\s*(?:mos?|months?|m/o)\\b${NOT_AGE}`), n => (n < 3 ? 'a' : 'b')],
    [/\b(\d{1,3})(?:\.\d+)?\s*(?:y\/?o|yrs?|years?|y)(?:\s*old)?(?:\s*[mf])?\b/, n => yearsBand(n)],
    [/\b(\d{1,3})(?:\.\d+)?\s*-?\s*[mf]\b/, n => yearsBand(n)],
  ];
  const AGE_WORDS = [[/\b(?:neonate|newborn|nicu)\b/, 'a'], [/\binfant\b/, 'b'], [/\btoddler\b/, 'b'], [/\b(?:child|kid)\b/, 'c'],
    [/\badult\b/, 'd'], [/\b(?:elderly|geriatric)\b/, 'e']];

  function parseAge(text) {
    for (const [re, f] of AGE_RULES) {
      const m = text.match(re);
      if (!m) continue;
      const n = +m[1];
      if (n > 120) continue;
      let band = f(n, m[0]);
      if (/(?:wks?|weeks?)$/.test(m[0]) && n >= 24 && OB.test(text)) band = null; // gestational age
      return { band, rest: text.replace(m[0], ' ') };
    }
    for (const [re, band] of AGE_WORDS) {
      const m = text.match(re);
      if (m) return { band, rest: text.replace(m[0], ' ') };
    }
    return { band: null, rest: text };
  }

  function parseAsa(text) {
    const m = text.match(/\basa\s*(?:class|ps|status|physical status)?\s*[-:#]?\s*(vi|iv|v|iii|ii|i|[1-6])(?:\s*[-\/]?\s*(e|emerg\w*|stat))?\b/) ||
      text.match(/\b([1-5])(e)\b/);
    if (!m) return { rest: text };
    const n = ROMAN[m[1]] || m[1];
    return { forced: `asa ${n}${m[2] && n !== '6' ? 'e' : ''}`, rest: text.replace(m[0], ' ') };
  }

  // ---- spec index (built once per spec, reused for every parse) -----------
  const INDEX = new WeakMap();

  function makePool(entries, big, dfOf) {
    const inv = new Map();
    for (const e of entries) for (const w of new Set(e.lt)) (inv.get(w) || inv.set(w, []).get(w)).push(e);
    const vocab = big ? [] : [...inv.keys()].filter(w => w.length >= 5 && !/\d/.test(w));
    return { entries, big, inv, vocab, dfOf, cache: new Map() };
  }

  // For one typed word: which label words does it stand for? kind 0 exact, 1 typed has
  // a suffix, 2 label has a suffix, 3 typo (nearest vocabulary words only).
  function lookup(pool, x) {
    let r = pool.cache.get(x);
    if (r) return r;
    r = [];
    if (pool.inv.has(x)) r.push([x, 0]);
    for (const s of SUFFIXES) {
      if (x.length > s.length + 3 && x.endsWith(s)) {
        const stem = x.slice(0, -s.length);
        if (pool.inv.has(stem)) r.push([stem, 1]);
      }
      if (x.length >= 4 && pool.inv.has(x + s)) r.push([x + s, 2]);
    }
    if (!r.length && !pool.big && x.length >= 5 && !/\d/.test(x)) {
      let bestD = 3;
      const near = [];
      for (const w of pool.vocab) {
        const m = Math.min(w.length, x.length);
        if (w === x || m < 5) continue;
        const max = m >= 10 ? 2 : 1;
        const d = lev(x, w, max);
        if (d > max) continue;
        if (d < bestD) { bestD = d; near.length = 0; }
        if (d === bestD) near.push([w, 3]);
      }
      r.push(...near);
    }
    pool.cache.set(x, r);
    return r;
  }

  const buildDf = entries => {
    const df = new Map();
    for (const e of entries) for (const w of new Set(e.lt)) df.set(w, (df.get(w) || 0) + 1);
    return w => df.get(w) || 0;
  };

  function indexSpec(spec) {
    let idx = INDEX.get(spec);
    if (idx) return idx;
    const mk = (src, label, area, big) => {
      const lt = words(big ? label.replace(/\s*\(.*?\)/g, '') : label);
      return { src, label, lt, ls: lt.join(' '), area };
    };
    const groups = [];
    for (const [kind, list] of [['select', spec.selects || []], ['radio', spec.radios || []]]) {
      for (const g of list) {
        const options = g.options || [];
        const big = options.length > 50;
        const entries = options.filter(o => o.value !== '' && /[a-z]/i.test(o.label)).map(o => mk(o, o.label, '', big));
        const pool = makePool(entries, big, buildDf(entries));
        if (big) {
          const seen = new Set(), count = new Map();
          for (const e of entries) {
            e.sn = norm(e.label.split(',')[0]);
            const k = e.label.toLowerCase();
            if (!seen.has(k)) { seen.add(k); count.set(e.sn, (count.get(e.sn) || 0) + 1); }
          }
          for (const e of entries) { e.snUnique = e.sn.length >= 3 && count.get(e.sn) === 1; e.sw = e.sn.split(' '); }
        }
        groups.push({ kind, key: g.key, big, pool, options });
      }
    }
    const ageGroup = groups.find(g => g.kind === 'select' && g.options.some(o => /^[a-e]\.\s/.test(o.label)));
    const pe = (spec.procs || []).map(p => mk(p, p.label || '', p.area || '', false)).filter(e => e.lt.length);
    const byArea = new Map();
    for (const e of pe) (byArea.get(e.area) || byArea.set(e.area, []).get(e.area)).push(e);
    const areaDf = new Map([...byArea].map(([a, es]) => [a, buildDf(es)]));
    idx = { groups, ageGroup, procPool: makePool(pe, false, null), areaDf, procs: pe };
    INDEX.set(spec, idx);
    return idx;
  }

  // ---- parse ---------------------------------------------------------------
  function parseCase(input, spec, opts = {}) {
    const now = opts.now || new Date();
    const out = { date: null, caseId: null, selects: [], radios: [], procs: [], matched: [], unmatched: [] };
    if (!spec) return out;
    const idx = indexSpec(spec);

    const rawText = String(input ?? '').slice(0, MAX_INPUT);
    const bracketId = rawText.match(/^\s*\[([^\]]+)\]\s*/);
    const idRe = /\b(?:id|case)\s*[:#]\s*([\w.-]+)/i;
    const idRaw = rawText.match(idRe);
    if (bracketId) out.caseId = bracketId[1].trim();
    else if (idRaw) out.caseId = idRaw[1];
    const withoutId = bracketId ? rawText.replace(bracketId[0], ' ') : idRaw ? rawText.replace(idRe, ' ') : rawText;
    let text = ' ' + clean(withoutId)
      .replace(/w\/o/g, ' without ').replace(/w\//g, ' with ').replace(/&/g, ' and ')
      .replace(/\by\.\s?o\.?/g, 'yo').replace(/(\d)\s*-\s*(year|yr|month|mo|week|wk|day)s?\s*-?\s*old/g, '$1 $2')
      .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ') + ' ';
    const forced = [];
    const ignored = [];
    const titled = new Set([...text.matchAll(/(?<!\bper )\b(?:dr|doctor|attending|attg|att|md)\.?\s+([a-z]+)/g)].map(m => m[1]));

    // Neuraxial levels first, so "T8-12" / "L4-5" are not read as dates.
    const tl = text.match(/\bt\s?(\d{1,2})(?:\s*-\s*\d{1,2})?\b/);
    if (tl && /\b(?:epidurals?|epi|spinals?|cse|thoracic|neuraxial|block|tea)\b/.test(text)) {
      forced.push(+tl[1] <= 7 ? 't 1 7' : 't 8 12');
      text = text.replace(tl[0], ' ');
    }

    const asa = parseAsa(text);
    if (asa.forced) forced.push(asa.forced);
    text = asa.rest;
    const d = parseDate(text, now);
    out.date = d.value; text = d.rest;
    const age = parseAge(text);
    text = age.rest;

    // Negation: "no art line", "without block" negate only the next recognised item
    // (within 3 words, never across , ; + | or and/with/but).
    const spans = [];
    for (const a of RULES) for (const m of text.matchAll(a.gre)) spans.push([m.index, m.index + m[0].length]);
    const negSpans = [];
    for (const m of text.matchAll(NEGATOR)) {
      const start = m.index + m[0].length;
      if (/^\s+cpb\b/.test(text.slice(start))) continue;      // "without CPB" is a cardiac category
      let best = null;
      for (const sp of spans) {
        if (sp[0] < start) continue;
        const gap = text.slice(start, sp[0]);
        if (/[,;+|]|\b(?:and|with|but|then|plus|also)\b/.test(gap) || gap.trim().split(/\s+/).filter(Boolean).length > 3) continue;
        if (!best || sp[0] < best[0] || (sp[0] === best[0] && sp[1] > best[1])) best = sp;
      }
      if (best) negSpans.push(best);
    }
    const negated = at => negSpans.some(([a, b]) => at >= a && at < b);

    const orig = text;
    for (const a of RULES) {
      if (!a.re.test(text)) continue;
      const blocked = a.unless?.test(orig) || (a.needs && !a.needs.test(orig));
      if (blocked && !a.eat) continue;
      let positive = false;
      text = text.replace(a.gre, (m, ...rest) => {
        const off = rest.find(x => typeof x === 'number');
        if (blocked || negated(off)) ignored.push(m);
        else positive = true;
        return MASK.repeat(m.length);
      });
      if (positive) forced.push(...a.forced);
    }

    // A negator directly followed by a plain word negates that word ("no pudendal").
    text = text.replace(new RegExp(NEGATOR.source + ' ' + DETERMINERS + '([a-z0-9]+)', 'g'), (m, w) => { ignored.push(w); return ' '; })
      .replace(new RegExp(MASK, 'g'), ' ').replace(NEGATOR, ' ');
    const ws = words(text);
    const consumed = new Set();
    const forcedHit = ls => forced.some(f => (f.endsWith('$') ? ls === f.slice(0, -1) : ls === f || ls.startsWith(f + ' ')));

    // Which label words did the user type (and how)?
    const hitsFor = pool => {
      const map = new Map();
      ws.forEach((x, i) => {
        for (const [w, k] of lookup(pool, x)) {
          const cur = map.get(w);
          if (!cur || k < cur.k) map.set(w, { i, k });
        }
      });
      return map;
    };

    const score = (e, hm, pool, dfOf) => {
      if (!pool.big && forcedHit(e.ls)) return { cov: 1, n: e.lt.length, ex: e.lt.length, hit: [], ok: true };
      const hit = [];
      let ex = 0, distinct = false, rare = false;
      for (const w of e.lt) {
        const h = hm.get(w);
        if (!h) continue;
        hit.push(h.i);
        if (h.k === 0) ex++;
        if (dfOf(w) === 1) { distinct = true; if (pool.big && w.length >= 5 && h.k <= 1) rare = true; }
      }
      const cov = e.lt.length ? hit.length / e.lt.length : 0;
      return { cov, n: hit.length, ex, hit, ok: hit.length > 0 && (cov === 1 || (cov >= 2 / 3 && (distinct || pool.big)) || rare) };
    };
    const cmp = (a, b) => (a.cov - b.cov) || (a.ex - b.ex) || (a.n - b.n);
    const use = r => r.hit.forEach(i => consumed.add(i));

    // Candidates: entries sharing a typed label word, plus alias-forced entries.
    const candidates = (pool, hm) => {
      const set = new Set();
      for (const w of hm.keys()) for (const e of pool.inv.get(w)) set.add(e);
      if (!pool.big && forced.length) for (const e of pool.entries) if (forcedHit(e.ls)) set.add(e);
      return set;
    };

    // Age select: filled from the parsed age band.
    if (idx.ageGroup && age.band) {
      const o = idx.ageGroup.options.find(o => o.label.startsWith(age.band + '.'));
      if (o) { out.selects.push({ key: idx.ageGroup.key, value: o.value }); out.matched.push(o.label); }
    }

    for (const g of idx.groups) {
      if (g === idx.ageGroup) continue;
      const hm = hitsFor(g.pool);
      let best = null, tie = false;
      for (const e of candidates(g.pool, hm)) {
        let r = score(e, hm, g.pool, g.pool.dfOf);
        if (!r.ok && g.big && e.snUnique && e.sw.every(w => ws.includes(w)))
          r = { cov: 0.5, n: e.sw.length, ex: e.sw.length, hit: e.sw.map(w => ws.indexOf(w)), ok: true };
        if (!r.ok) continue;
        if (g.big && r.cov < 1 && e.lt.some(w => EVERYDAY.has(w) && ws.includes(w) && !titled.has(w))) continue;
        if (!best) best = { ...r, e };
        else {
          const c = cmp(r, best);
          if (c > 0) { best = { ...r, e }; tie = false; }
          else if (c === 0 && e.label.toLowerCase() !== best.e.label.toLowerCase()) tie = true;
        }
      }
      // Two different options matching equally well is a guess, so pick neither.
      if (best && !tie) {
        (g.kind === 'select' ? out.selects : out.radios).push({ key: g.key, value: best.e.src.value });
        out.matched.push(best.e.label);
        use(best);
      }
    }

    // Procedure chips: independent, except single-choice areas where only the best survives.
    const hm = hitsFor(idx.procPool);
    const hits = [];
    for (const e of candidates(idx.procPool, hm)) {
      const r = score(e, hm, idx.procPool, idx.areaDf.get(e.area));
      if (r.ok) hits.push({ e, r });
    }
    hits.sort((a, b) => idx.procs.indexOf(a.e) - idx.procs.indexOf(b.e));
    let keep = [];
    const bestPerArea = new Map();
    for (const h of hits) {
      if (!EXCLUSIVE_AREA.test(h.e.area)) { keep.push(h); continue; }
      const cur = bestPerArea.get(h.e.area);
      if (!cur || cmp(h.r, cur.r) > 0) bestPerArea.set(h.e.area, h);
    }
    keep.push(...bestPerArea.values());
    // A chip matched only by words that a longer chip also matched is redundant
    // ("epidural pain" selects the pain-procedure epidural, not also plain Epidural).
    keep = keep.filter(a => !(a.r.hit.length && keep.some(b => b !== a && b.r.hit.length > a.r.hit.length && a.r.hit.every(i => b.r.hit.includes(i)))));

    // Clinically implied options.
    const has = p => keep.some(h => h.e.ls === p || h.e.ls.startsWith(p + ' '));
    const add = p => { const e = idx.procs.find(e => e.ls === p || e.ls.startsWith(p + ' ')); if (e && !has(p)) keep.push({ e, r: { hit: [] } }); };
    const tubeOrSga = ['oral ett', 'nasal ett', 'dlt', 'supraglottic airway'].some(has);
    const laryngo = has('laryngoscope direct') || has('laryngoscope indirect');
    const airway = tubeOrSga || laryngo || has('bronchial blocker') || has('jet ventilation');
    if (laryngo && !tubeOrSga && !has('jet ventilation')) add('oral ett');
    if (airway && !has('mac sedation') && !has('awake intubation')) add('general maintenance');
    if (keep.some(h => /^peripheral nerve blockade site/i.test(h.e.area)) && !has('peripheral nerve block continuous')) add('peripheral nerve block single shot');

    for (const h of keep) { out.procs.push(h.e.src.key); out.matched.push(h.e.label); use(h.r); }
    out.unmatched = ws.filter((_, i) => !consumed.has(i)).concat(ignored.flatMap(w => words(w)));
    return out;
  }

  root.parseCase = parseCase;
  root.parseWords = words;
  root.ALIASES = ALIASES;
  root.EVERYDAY = EVERYDAY;
})(typeof module !== 'undefined' ? module.exports : globalThis);
