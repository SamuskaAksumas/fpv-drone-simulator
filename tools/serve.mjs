import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'game'),
  port = +process.env.PORT || 8137,
  M = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.css': 'text/css',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.bin': 'application/octet-stream',
    '.hdr': 'application/octet-stream',
  };
try {
  if (fs.statSync(path.join(root, 'assets', 'hall.bin')).size < 1024) {
    console.log('The map files are Git LFS placeholders. Run: git lfs install && git lfs pull');
    process.exit(1);
  }
} catch {
  console.log('game/assets/hall.bin is missing. Clone the repository with Git LFS installed.');
  process.exit(1);
}
http
  .createServer((q, r) => {
    let p;
    try {
      p = path.normalize(path.join(root, decodeURIComponent(q.url.split('?')[0])));
    } catch {
      r.writeHead(400);
      return r.end();
    }
    if (p !== root && !p.startsWith(root + path.sep)) {
      r.writeHead(403);
      return r.end();
    }
    if (p === root || p === root + path.sep) p = path.join(root, 'index.html');
    fs.stat(p, (e, s) => {
      if (e || !s.isFile()) {
        r.writeHead(404);
        return r.end('not found');
      }
      r.writeHead(200, {
        'Content-Type': M[path.extname(p)] || 'application/octet-stream',
        'Content-Length': s.size,
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(p).pipe(r);
    });
  })
  .listen(port, '127.0.0.1', () =>
    console.log('Werkhalle FPV is running: http://localhost:' + port + '  (close this window to stop it)'),
  )
  .on('error', (e) => {
    console.log(e.code === 'EADDRINUSE' ? 'Already running: open http://localhost:' + port : String(e));
    process.exit(e.code === 'EADDRINUSE' ? 0 : 1);
  });
