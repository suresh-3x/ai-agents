// Usage: node render.js build/timeline.json out.mp4            -> full video (silent)
//        node render.js build/timeline.json stills 3.2 12 20    -> PNG stills at given seconds
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
(async () => {
  const [tlPath, out, ...times] = process.argv.slice(2);
  const tl = JSON.parse(fs.readFileSync(tlPath, 'utf8'));
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.goto('file://' + path.resolve(__dirname, 'scenes.html'));
  await page.evaluate(async () => { await document.fonts.load('700 66px PF'); await document.fonts.load('italic 400 46px PF'); await document.fonts.ready; });
  console.log('font ok:', await page.evaluate(() => document.fonts.check('700 66px PF')));
  await page.evaluate(tl => window.setup(tl), tl);
  if (out === 'stills') {
    fs.mkdirSync('stills', { recursive: true });
    for (const t of times) {
      await page.evaluate(t => window.render(t), +t);
      const b64 = (await page.evaluate(() => document.getElementById('c').toDataURL('image/png'))).split(',')[1];
      fs.writeFileSync(`stills/t${(+t).toFixed(1)}.png`, Buffer.from(b64, 'base64'));
    }
  } else {
    const fps = tl.fps, n = Math.ceil(tl.duration * fps);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let i = 0; i < n; i++) {
      const b64 = await page.evaluate(t => { window.render(t); return window.grab(.93); }, i / fps);
      if (!ff.stdin.write(Buffer.from(b64.split(',')[1], 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
      if (i % 150 === 0) console.log(`frame ${i}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
  }
  await browser.close();
})();
