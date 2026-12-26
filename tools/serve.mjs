// Local web server of the game: npm start. With --open it also opens the browser once it is ready.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { GAME, serveStatic } from './static.mjs';

const port = +(process.env.PORT || 8137),
  url = `http://localhost:${port}`;

function openBrowser() {
  if (!process.argv.includes('--open')) return;
  const [cmd, ...args] = { win32: ['cmd', '/c', 'start', '', url], darwin: ['open', url] }[
    process.platform
  ] || ['xdg-open', url];
  spawn(cmd, args, { stdio: 'ignore', detached: process.platform !== 'win32' })
    .on('error', () => console.log(`Open ${url} in your browser.`))
    .unref();
}
function stop(text) {
  console.log(text);
  process.exitCode = 1;
}
function mapsReady() {
  for (const f of ['hall.bin', 'steel.bin', 'hall_env.hdr']) {
    let size = 0;
    try {
      size = fs.statSync(path.join(GAME, 'assets', f)).size;
    } catch {
      stop(`game/assets/${f} is missing. Clone the repository with Git LFS installed.`);
      return false;
    }
    if (size < 1024) {
      stop('The map files are Git LFS placeholders. Run: git lfs install, then: git lfs pull');
      return false;
    }
  }
  return true;
}
function portTaken() {
  // The same game in another window is fine, any other program is not.
  const other = () =>
    stop(
      `Port ${port} is used by another program. Close it, or choose another port with the PORT environment variable.`,
    );
  http
    .get({ host: '127.0.0.1', port, timeout: 3000 }, (r) => {
      let page = '';
      r.setEncoding('utf8');
      r.on('data', (d) => {
        if (page.length < 1e5) page += d;
      });
      r.on('end', () => {
        if (!page.includes('<title>Werkhalle FPV')) return other();
        console.log(`Already running: ${url}`);
        openBrowser();
      });
    })
    .on('timeout', function () {
      this.destroy(new Error('no answer'));
    })
    .on('error', other);
}

if (mapsReady())
  http
    .createServer((q, r) => serveStatic(q, r))
    .on('error', (e) => (e.code === 'EADDRINUSE' ? portTaken() : stop(String(e))))
    .listen(port, '127.0.0.1', () => {
      console.log(`Werkhalle FPV is running: ${url}  (close this window to stop it)`);
      openBrowser();
    });
