// Record a deterministic clip of the playground (serve the skill folder first):
//   SCRIPT='[[0,"saturn"],[4,"Hello"]]' DUR=8 FPS=60 W=1280 H=720 node scripts/record.mjs out.mp4
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const out = process.argv[2] || 'clip.mp4';
const FPS = Number(process.env.FPS || 30), W = Number(process.env.W || 1280), H = Number(process.env.H || 800);
// [seconds, subject]
const script = JSON.parse(process.env.SCRIPT || '[[0,"saturn"],[4,"globe"],[7.5,"Maria"]]');
const DUR = Number(process.env.DUR || 11.5);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5 });
await p.clock.install({ time: 0 });
await p.goto((process.env.BASE || 'http://127.0.0.1:4871/playground/') + '?w=' + encodeURIComponent(script[0][1]));
await p.addStyleTag({ content: '.bar{display:none!important} main{grid-template-rows:1fr!important}' });
await p.evaluate(() => window.__fig.replay());
const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-vf', 'scale=1920:-2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', out], { stdio: ['pipe', 'inherit', 'inherit'] });
let si = 1;
for (let f = 0; f < DUR * FPS; f++) {
  const t = f / FPS;
  if (si < script.length && t >= script[si][0]) { await p.evaluate(s => window.__fig.set(s), script[si][1]); si++; }
  await p.clock.runFor(1000 / FPS);
  const url = await p.evaluate(() => {
    const fig = window.__fig; fig.render();
    const c = fig.canvas, t = document.createElement('canvas');
    t.width = c.width; t.height = c.height;
    const g = t.getContext('2d');
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--ground');
    g.fillRect(0, 0, t.width, t.height); g.drawImage(c, 0, 0);
    return t.toDataURL('image/png');
  });
  ff.stdin.write(Buffer.from(url.split(',')[1], 'base64'));
}
ff.stdin.end();
await new Promise(r => ff.on('close', r));
await b.close();
console.log('wrote', out);
