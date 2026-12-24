// node tools/headless.mjs <script in game/dev> [args] : runs a dev script in invisible Chrome with a throwaway profile; images/logs go to tools/out
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)),
  root = path.join(here, '..', 'game'),
  out = path.join(here, 'out'),
  [name, arg = '', size = '1280,720'] = process.argv.slice(2);
const M = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};
let ch, prof;
const end = (c) => {
  if (ch) spawnSync('taskkill', ['/PID', String(ch.pid), '/T', '/F']);
  try {
    fs.rmdirSync(prof, { recursive: true });
  } catch {}
  process.exit(c);
};
const s = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (q.method === 'POST') {
    const b = [];
    q.on('data', (d) => b.push(d));
    q.on('end', () => {
      const d = Buffer.concat(b);
      r.end('ok');
      const n = u.searchParams.get('f');
      if (n) fs.writeFileSync(path.join(out, path.basename(n)), d);
      else console.log(d.toString());
      if (u.pathname === '/done') end(0);
    });
    return;
  }
  let p = path.normalize(path.join(root, decodeURIComponent(u.pathname)));
  if (u.pathname === '/') p = path.join(root, 'index.html');
  if (!p.startsWith(root) || !fs.existsSync(p) || !fs.statSync(p).isFile()) {
    r.writeHead(404);
    return r.end();
  }
  r.writeHead(200, {
    'Content-Type': M[path.extname(p)] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(p).pipe(r);
});
s.listen(0, '127.0.0.1', () => {
  const port = s.address().port;
  prof = fs.mkdtempSync(path.join(os.tmpdir(), 'fpvtest-'));
  ch = spawn(
    process.env.CHROME || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    [
      '--headless=new',
      `--user-data-dir=${prof}`,
      '--no-first-run',
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=' + size,
      `http://127.0.0.1:${port}/?dev=${name}&arg=${encodeURIComponent(arg)}`,
    ],
    { stdio: 'ignore' },
  );
});
setTimeout(() => {
  console.log('TIMEOUT');
  end(1);
}, 110000);
