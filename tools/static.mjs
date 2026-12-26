// Serves the game folder; used by the local server and by the headless checks.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const GAME = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'game');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

function locate(root, url) {
  // file for an address, or null when it is broken or points outside the folder
  let name;
  try {
    name = decodeURIComponent(url.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  if (name.includes('\0')) return null;
  const file = path.join(root, name);
  if (file === root || file === root + path.sep) return path.join(root, 'index.html');
  return file.startsWith(root + path.sep) ? file : null;
}

export function serveStatic(req, res, root = GAME) {
  const end = (code, head = {}) => {
    res.writeHead(code, { 'X-Content-Type-Options': 'nosniff', ...head });
    res.end();
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, { Allow: 'GET, HEAD' });
  const file = locate(root, req.url);
  if (!file) return end(400);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return end(404);
    // The browser keeps the files and asks each time whether they changed, so a second start needs no download.
    const tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`,
      head = { 'Cache-Control': 'no-cache', ETag: tag };
    if (req.headers['if-none-match'] === tag) return end(304, head);
    head['Content-Type'] = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    head['Content-Length'] = st.size;
    if (req.method === 'HEAD') return end(200, head);
    const data = fs.createReadStream(file);
    data.on('open', () => res.writeHead(200, { 'X-Content-Type-Options': 'nosniff', ...head }));
    data.on('error', () => (res.headersSent ? res.destroy() : end(500)));
    res.on('close', () => data.destroy()); // the page was closed during a download
    data.pipe(res);
  });
}
