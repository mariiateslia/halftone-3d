#!/usr/bin/env node
// Capture a halftone-3d figure in place at desktop and phone widths.
//   node scripts/snap.mjs <url> [--select '#figure'] [--out snap] [--wait 3500]
// Fails (exit 1) on console errors, a missing element, or an empty canvas.
// Needs Playwright in the project or globally: npm i -D playwright && npx playwright install chromium

const args = process.argv.slice(2);
const url = args.find(a => !a.startsWith('--'));
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
if (!url) { console.error('usage: node scripts/snap.mjs <url> [--select css] [--out dir] [--wait ms]'); process.exit(2); }
const select = opt('select', 'canvas');
const out = opt('out', 'snap');
const wait = Number(opt('wait', 3500));

let chromium;
try { ({ chromium } = await import('playwright')); } catch {
  console.error('Playwright not found. Install it: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}
const { mkdirSync } = await import('node:fs');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
for (const [name, width, height, scale] of [['desktop', 1440, 900, 1], ['phone', 390, 844, 2]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  const errors = [];
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  const el = page.locator(select).first();
  if (!(await el.count())) { console.error(`[${name}] no element matches ${select}`); failed = true; await page.close(); continue; }
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(wait);
  // count inked pixels on the first canvas inside (or at) the element
  const inked = await el.evaluate(node => {
    const c = node.tagName === 'CANVAS' ? node : node.querySelector('canvas');
    if (!c) return -1;
    const t = document.createElement('canvas');
    t.width = 200; t.height = Math.max(1, Math.round(200 * c.height / c.width));
    const g = t.getContext('2d');
    g.drawImage(c, 0, 0, t.width, t.height);
    const d = g.getImageData(0, 0, t.width, t.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
    return n / (t.width * t.height);
  });
  await el.screenshot({ path: `${out}/${name}.png` });
  const problems = [];
  if (errors.length) problems.push(`console errors: ${errors.slice(0, 3).join(' | ')}`);
  if (inked < 0) problems.push('no canvas inside the element');
  else if (inked < 0.004) problems.push(`canvas looks empty (${(inked * 100).toFixed(2)}% inked)`);
  else if (inked > 0.6) problems.push(`canvas is mostly ink (${(inked * 100).toFixed(0)}%): lines too dense or a filled background?`);
  console.log(`[${name}] ${out}/${name}.png  ${problems.length ? 'FAIL: ' + problems.join('; ') : `ok (${(inked * 100).toFixed(1)}% inked)`}`);
  if (problems.length) failed = true;
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
