const path = require('path'), os = require('os');
const { start } = require('./env.js');
(async () => {
  const env = await start();
  try {
    const s = await env.session();
    console.log('initial:', JSON.stringify(s.initial));
    await s.say('09/11/2026 ASA 2 r tka mac spinal markley');
    console.log('status:', await s.pop.eval('document.querySelector("#status").textContent'));
    console.log('after :', JSON.stringify(await s.state()));
    console.log('layout:', JSON.stringify(await s.pop.eval('({h: document.body.scrollHeight, w: document.body.scrollWidth, pills: [...document.querySelectorAll(".pill")].map(p => p.textContent)})')));
    await s.pop.shot(path.join(__dirname, 'shots', 'popup-1.png'), { x: 0, y: 0, width: 560, height: 260 });
    await s.pop.eval('document.querySelector("#edit").open = true');
    console.log('open layout:', await s.pop.eval('document.body.scrollHeight'));
    await s.pop.shot(path.join(__dirname, 'shots', 'popup-2.png'), { x: 0, y: 0, width: 560, height: 640 });
    console.log('errors:', env.errors);
  } finally { await env.quit(); }
})().catch(e => { console.error(e); process.exit(1); });
