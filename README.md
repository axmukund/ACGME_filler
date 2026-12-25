# Case Log Quick Fill

A Chrome extension for preparing case logs in ACGME ADS. It reads the current Add Cases form, lets you choose values in a compact popup, and fills the form for review. You submit the case yourself.

## Install and use

1. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**.
2. Select `~/Software/ACGME_filler`. Pin the extension if useful.
3. Sign in to ADS and open **Case Logs → Add**. Open the extension. The case box is already focused.
4. Type the case and press **Enter**. The summary pills under the box update as you type; the ADS form is not touched until you press Enter (or **Fill form**, or Ctrl/Cmd+Enter).
5. Check the ADS form and submit using ADS. The extension never submits.
6. After updates, click the extension's reload button in `chrome://extensions`.

Pills: highlighted = new from your text; muted = already on the ADS form; struck through = will be cleared by Fill (click to keep it); dashed `+ Site` / `+ ASA` = a required field still empty (click to jump to it). Click a chip pill to remove it. **Reset** clears the text and goes back to the form's own values. **Edit details** opens the dropdowns, case-type buttons and procedure chips for manual changes; anything you change by hand is never overwritten by later typing.

Case ID and comments must follow the instructions on the ADS form. Case data stays in the popup and active page; the extension makes no network requests. A freetext draft and named macros are saved in the extension's local browser storage. Macros capture the current selections for reuse; loading one previews its values and still requires **Fill form** to apply them to ADS.

## Typing a case

Examples: `09/11/2026 ASA 2 r tka mac spinal markley` or `ASA 3 GA art line with US, central line, glidescope, neuromonitoring shimabukuro 07/22/2026`. Parsing is local (`parser.js`, no AI or network, about 0.05 ms per case). It reads dates (`7/22`, `2026-07-22`, `July 22`, `yesterday`; impossible dates are ignored), ages (`45yo`, `8mo`, `70f`; gestational weeks are not an age), ASA (`asa3`, `IV`, `3E`, `stat`), sites, attendings (surname, or first + last when shared; a surname that is also an everyday word, like Long or Bell, needs `Dr` or a first name), and shorthand. It adds clinically implied options (LMA/ETT/glidescope imply general; a nerve-block site implies a single-shot block). It respects negation (`no art line`, `without block`), ignores look-alikes (`lumbar fusion`, `femoral hernia`, `spinal cord stimulator`), tolerates typos, and picks nothing when two options tie (for example two attendings named). Add shorthand to `ALIASES` in `parser.js`; order matters, so put specific rules before general ones.

Of note, it is possible to manually specify a case ID by placing it in brackets before the rest of the freetext, e.g. `[tka spinal] 09/11/2026 ASA2 R TKA mac spinal markley`. 

### Tests

All three suites build their option lists from a saved Add Cases page (default `~/Downloads/ACGME ADS Form.html`; set `ACGME_FORM` to override). `test/spec.local.json` holds account-specific names and is git-ignored.

- `node test/run.js`: regression suite. The tired-resident cases in `test/cases.js` plus one generated case per attending; fails if any option is never exercised.
- `node test/stress.js`: parser stress suite (`SEED=n N=n` to vary): hand-written scenarios, thousands of randomly generated messages, typos, a clinical-word vocabulary that must select nothing, robustness and speed.
- `node test/e2e/run.js`: real-Chrome test of the popup against the saved ADS page in `site_download/` (git-ignored; it contains account data). It uses Chrome for Testing from `~/.cache/puppeteer` (or `CHROME=/path`), a dependency-free DevTools client, and a local server standing in for apps.acgme.org, so it needs localhost sockets and sends nothing to the network. It checks the filled ADS form and its select2 display, live preview, keyboard flow, manual overrides, pre-filled forms, error handling, layout size, and that the case form is never submitted. Screenshots go to `test/e2e/shots/`.

## Release preparation

The unpacked extension is the repository root. For a Chrome Web Store upload, create a ZIP containing only `manifest.json`, `popup.html`, `popup.css`, `popup.js`, and `parser.js`; do not include tests, saved ADS pages, or account-specific test data. In Chrome, load the root folder through `chrome://extensions` with Developer mode enabled. Before upload, update `version` in `manifest.json` for each release and verify the extension against an ADS page. The extension currently has no icon assets or Chrome Web Store listing artwork; provide those as part of store listing setup if desired.

## Maintenance

The authoritative source is `~/Software/ACGME_filler`. `manifest.json` declares the Manifest V3 popup and active-tab scripting permissions. `popup.html` and `popup.css` define the UI. `popup.js` reads the live form with `chrome.scripting.executeScript`, builds fields from its options, and applies values by dispatching events or clicking controls. It never submits the form. Resident and ADS template controls are intentionally excluded, as is the procedure-group navigation selector.

The form uses opaque IDs for case ID and date, so they are located by their surrounding labels and markup. Procedure options use `.cbprocedureid` and `data-area`; case-type radio groups are read from `#RRCCaseTypes`. Site and supervisor values come from the user's current page, not hard-coded data. ADS changes can break these selectors or event handlers. Review changes against a saved form and a live account, including select2 display state and server validation. Do not commit saved ADS pages: they can contain account information and tokens.

## Verification status

The popup is tested end to end in real Chrome against the saved ADS page (see Tests). That caught a real bug: ADS's select2 widgets only redraw on a jQuery `change.select2` event, so Fill runs in the page's own JS context and triggers it. The saved page's server calls are unavailable and it is not the live site, so a pass against the live ADS page with a real account (without submitting) is still worth doing once after changes. Never submit a real case as part of a test without explicit authorization.
