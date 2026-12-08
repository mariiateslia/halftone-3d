// Contact sheet of subjects: node scripts/sheet.mjs [base] [out.png]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://127.0.0.1:4871/playground/';
const out = process.argv[3] || 'sheet';
const subjects = (process.env.SUBJ || 'saturn,globe,moon,mountain,heart,rocket,apple,Hello').split(',');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const fs = await import('node:fs');
fs.mkdirSync(out, { recursive: true });
for (const s of subjects) {
  const p = await b.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${base}?w=${encodeURIComponent(s)}&draw=0&motion=still${process.env.DARK ? '&dark=1' : ''}`);
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.__fig && window.__fig.render());
  await p.locator('#figure').screenshot({ path: `${out}/${s}.png` });
  console.log(s, errs.length ? 'ERR ' + errs.join(' | ') : 'ok');
  await p.close();
}
await b.close();
