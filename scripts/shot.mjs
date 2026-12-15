// Screenshot helper: node scripts/shot.mjs <path> <out.png> [width=1440] [height=900] [scrollY=0] ["js to run first"]
// Prints console errors. "full" as scrollY takes a full-page shot. REDUCED=1 emulates reduced motion.
import { chromium, webkit, devices } from 'playwright';
const [path, out, w = 1440, h = 900, y = 0, js] = process.argv.slice(2);
const b = await (process.env.SAFARI ? webkit : chromium).launch();
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference', colorScheme: process.env.THEME === 'dark' ? 'dark' : 'light', ...(process.env.TOUCH ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
const p = await ctx.newPage();
p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto(new URL(path, process.env.ORIGIN ?? 'http://localhost:4321').href, { waitUntil: 'load' });
await p.waitForTimeout(900);
if (js) { console.log('JS →', await p.evaluate(js)); await p.waitForTimeout(+(process.env.WAIT ?? 900)); }
if (y !== 'full' && +y) { await p.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), +y); await p.waitForTimeout(900); }
const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
if (over > 0) console.log('HORIZONTAL OVERFLOW', over, 'px');
await p.screenshot({ path: out, fullPage: y === 'full' });
await b.close();
