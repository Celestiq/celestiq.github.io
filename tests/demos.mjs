// End-to-end check of every demo on a built site, in Chrome's and Safari's engines.
// npm run build && npx astro preview --port 4400   then   node tests/demos.mjs [origin]
// Each step taps a visible button and waits for the expected words. Any page error fails the run.
import { chromium, webkit } from 'playwright';
const O = process.argv[2] ?? 'http://localhost:4400', only = process.argv[3];
const runs = {
  'home': ['/', [['see', /I take an idea/], ['go', '#tethys'], ['see', /How do you let an AI/], ['go', '#schemes'], ['see', /Which government/], ['go', '#about'], ['see', /I started with robots/]]],
  'tethys hero': ['/tethys/', [['tap', /^Approve$/], ['see', /cannot see your coffee/], ['tap', /Clean up/], ['tap', /^Deny$/], ['see', /to 90/], ['tap', /^Approve$/], ['see', /coffee is safe/], ['tap', /Start again/], ['see', /to 180/]]],
  'tethys demo': ['/tethys/#demo', [['tap', /Turn the arm to 90/], ['see', /Allowed\./], ['tap', /Turn the arm to 270/], ['see', /Refused\. Your file/], ['tap', /Sweep the arm/], ['see', /On hold/], ['tapin', '#demo', /^Approve$/], ['tap', /Pull the plug/], ['see', /offline/], ['tap', /Change the record/], ['record'], ['see', /found the change/], ['tap', /Open all the controls/], ['tap', /Send the broken update/], ['see', /goes back to the old version/]]],
  'peerlink': ['/peerlink/', [['tap', /Go direct/], ['tap', /Use the cloud again/], ['go', '#demo'], ['tap', /^Connect$/], ['see', /path is open/i], ['tap', /Send a message/], ['see', /went straight across/], ['tap', /stricter router/], ['see', /uses a relay/], ['tap', /Open all the controls/], ['tap', /Unplug it/], ['see', /They keep talking/]]],
  'd-psgd': ['/d-psgd/', [['tap', /Connect them/], ['tap', /Scramble again/], ['go', '#demo'], ['tap', /ring/i], ['see', /worst test result/], ['tap', /Shuffle the neighbours/], ['see', /about 6/], ['tap', /Train it yourself/], ['tap', /Train 1,000 rounds/]]],
  'heddly': ['/heddly/', [['tap', /It was fine/], ['see', /What made it just fine/], ['tap', /nine days/], ['see', /answer you can use/], ['go', '#demo'], ['tap', /Start the interview/], ['tap', /senior backend/], ['tap', /^Stop here$/], ['drawer'], ['see', /Download as CSV/], ['drawer'], ['tap', /Save it/], ['see', /Each answer needs a quote/]]],
  'byteline': ['/byteline/', [['tap', /Change the number/], ['see', /The report says 34/], ['tap', /Put it back/], ['go', '#demo'], ['tap', /Change 34 to 43/], ['see', /Stopped\. The chart says 43/], ['tap', /Invent a quote/], ['see', /missing from the report/], ['tap', /misleading/], ['see', /gets through/], ['tap', /Open all the controls/], ['tap', /^Run it$/], ['tap', /Apply the fix/], ['see', /wait for both/]]],
  'schemes': ['/schemes/', [['tapin', '.hero', /Bihar/], ['tapin', '.hero', /Farmer/], ['tapin', '.hero', /loan/i], ['see', /fit best/], ['tap', /Start again/], ['go', '#demo'], ['tap', /widow in Haryana/], ['tap', /that is me/], ['answer'], ['see', /Final eligibility is decided/], ['see', /Widow/]]],
  'update page': ['/tethys/update/', [['see', /update goes wrong/]]],
  'tests page': ['/tethys/tests/', [['see', /23 ways/]]],
  'resume': ['/resume/', [['see', /AI Research Analyst/], ['see', /Scheme Finder/]]],
  'theme': ['/', [['theme']]],
};
let failed = 0;
for (const [eng, engine, w, h] of [['safari-phone', webkit, 390, 844], ['chrome-phone', chromium, 360, 740], ['chrome-desktop', chromium, 1440, 900], ['safari-desktop', webkit, 1280, 800]]) {
  const b = await engine.launch(); const touch = w < 700;
  for (const [name, [path, steps]] of Object.entries(runs)) {
    if (only && !name.startsWith(only)) continue;
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
    const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => !/ResizeObserver loop/.test(e.message) && errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    let at = 'load'; const t0 = Date.now();
    const tap = async (root, re) => { const l = root.getByRole('button', { name: re }).locator('visible=true').first(); await l.waitFor({ timeout: 20000 }); await l.click({ timeout: 20000 }); };
    try {
      await p.goto(O + path); 
      for (const s of steps) { at = s.join(' ');
        if (s[0] === 'tap') await tap(p, s[1]);
        else if (s[0] === 'tapin') await tap(p.locator(s[1]).locator('xpath=ancestor-or-self::section[1]'), s[2]);
        else if (s[0] === 'see') await p.getByText(s[1]).locator('visible=true').first().waitFor({ timeout: 25000 });
        else if (s[0] === 'go') { await p.evaluate((h) => { location.hash = h; }, s[1]); await p.waitForTimeout(900); }
        else if (s[0] === 'record') { const l = p.getByRole('button', { name: /The arm reached|You approved|board accepted/ }).locator('visible=true').first(); await l.click({ timeout: 20000 }); }
        else if (s[0] === 'answer') { const l = p.getByRole('button', { name: /^(No|Skip|Under|Yes)/ }).locator('visible=true').first(); if (await l.waitFor({ timeout: 8000 }).then(() => 1, () => 0)) await l.click(); }
        else if (s[0] === 'drawer') { await p.waitForTimeout(1500); const shut = p.getByRole('button', { name: /^Close$/ }).locator('visible=true').first(), open = p.getByRole('button', { name: /Your answers so far/ }).locator('visible=true').first(); const l = (await shut.isVisible().catch(() => false)) ? shut : open; if (touch && await l.isVisible().catch(() => false)) await l.click(); }
        else if (s[0] === 'theme') { const g = () => p.evaluate(() => document.documentElement.dataset.theme); const a = await g(); await p.locator('[data-lamp]').click(); if (await g() === a) throw new Error('theme did not change'); await p.reload(); if (await g() === a) throw new Error('theme was not remembered'); }
      }
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) throw new Error(`sideways scroll ${over}px`);
      if (errs.length) throw new Error('page error: ' + errs[0]);
      console.log(`ok    ${eng.padEnd(15)} ${name} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    } catch (e) { failed++; console.log(`FAIL  ${eng.padEnd(15)} ${name} at "${at}": ${e.message.split('\n')[0]}${errs.length ? ' | ' + errs[0] : ''}`); await p.screenshot({ path: `.shots/fail-${eng}-${name.replace(/\W/g, '_')}.png` }); }
    await c.close();
  }
  await b.close();
}
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
