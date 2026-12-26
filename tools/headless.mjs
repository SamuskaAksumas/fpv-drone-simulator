// node tools/headless.mjs <script in game/dev> [argument] [width,height]
// Runs a check in an invisible Chrome with a throwaway profile. Pictures go to tools/out, the exit code is 1 after a FAIL or ERR line.
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { GAME, serveStatic } from './static.mjs';

const LIMIT = 110, // seconds
  WIN = process.platform === 'win32',
  out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out'),
  [name = '', arg = '', size = '1280,720'] = process.argv.slice(2);
let chrome,
  profile,
  bad = false,
  ending = false;

function findChrome() {
  const list = WIN
    ? ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA']
        .filter((k) => process.env[k])
        .flatMap((k) =>
          ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map((f) =>
            path.join(process.env[k], f),
          ),
        )
        .sort((a, b) => a.endsWith('msedge.exe') - b.endsWith('msedge.exe'))
    : [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
      ];
  return process.env.CHROME || list.find((f) => fs.existsSync(f));
}
function end(code) {
  if (ending) return;
  ending = true;
  if (chrome && chrome.pid) {
    if (WIN) spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
    else
      try {
        process.kill(-chrome.pid, 'SIGKILL');
      } catch {}
  }
  if (profile)
    try {
      // Windows releases the files a moment after the process has ended
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch (e) {
      console.log(`Could not delete ${profile}: ${e.code}`);
    }
  process.exit(code);
}
function report(req, res) {
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    const data = Buffer.concat(parts),
      { pathname, searchParams } = new URL(req.url, 'http://x');
    res.end('ok');
    if (pathname === '/png')
      return fs.writeFileSync(path.join(out, path.basename(searchParams.get('f'))), data);
    const text = data.toString();
    if (/^(FAIL|ERR)/m.test(text)) bad = true;
    console.log(text);
    if (pathname === '/done') end(bad ? 1 : 0);
  });
}

const checks = fs
  .readdirSync(path.join(GAME, 'dev'))
  .filter((f) => /export default/.test(fs.readFileSync(path.join(GAME, 'dev', f), 'utf8')))
  .map((f) => f.replace('.js', ''));
if (!checks.includes(name)) {
  console.log(
    `Usage: node tools/headless.mjs <check> [argument] [width,height]\nChecks: ${checks.join(', ')}`,
  );
  process.exit(2);
}
const exe = findChrome();
if (!exe) {
  console.log('Chrome was not found. Set the CHROME environment variable to its path.');
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });
const server = http.createServer((q, r) => (q.method === 'POST' ? report(q, r) : serveStatic(q, r)));
server.listen(0, '127.0.0.1', () => {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'fpvtest-'));
  chrome = spawn(
    exe,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      ...(WIN ? ['--use-angle=d3d11'] : []),
      '--ignore-gpu-blocklist',
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      `--window-size=${size}`,
      `http://127.0.0.1:${server.address().port}/?dev=${name}&arg=${encodeURIComponent(arg)}`,
    ],
    { stdio: 'ignore', detached: !WIN },
  ).on('error', (e) => {
    console.log(`Chrome did not start: ${e.message}`);
    end(1);
  });
});
process.on('SIGINT', () => end(130));
setTimeout(() => {
  console.log(`TIMEOUT after ${LIMIT} s`);
  end(1);
}, LIMIT * 1000);
