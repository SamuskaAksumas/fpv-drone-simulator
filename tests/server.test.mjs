import assert from 'assert';
import http from 'http';
import { serveStatic } from '../tools/static.mjs';

const ask = (port, path, options = {}) =>
  new Promise((ok, no) => {
    http
      .request({ host: '127.0.0.1', port, path, agent: false, ...options }, (r) => {
        const parts = [];
        r.on('data', (d) => parts.push(d));
        r.on('end', () => ok({ code: r.statusCode, head: r.headers, body: Buffer.concat(parts).toString() }));
      })
      .on('error', no)
      .end();
  });
async function withServer(run) {
  const s = http.createServer((q, r) => serveStatic(q, r));
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    await run((path, options) => ask(s.address().port, path, options));
  } finally {
    s.close();
  }
}
export const tests = {
  'serves the page and its scripts': () =>
    withServer(async (get) => {
      const page = await get('/');
      assert.strictEqual(page.code, 200);
      assert.match(page.body, /<title>Werkhalle FPV/);
      assert.match(page.head['content-type'], /text\/html/);
      const js = await get('/js/main.js?v=1');
      assert.strictEqual(js.code, 200);
      assert.match(js.head['content-type'], /javascript/);
      assert.strictEqual((await get('/nothing.js')).code, 404);
      assert.strictEqual((await get('/js')).code, 404);
    }),
  'does not send an unchanged file twice': () =>
    withServer(async (get) => {
      const a = await get('/js/main.js'),
        b = await get('/js/main.js', { headers: { 'If-None-Match': a.head.etag } });
      assert.strictEqual(b.code, 304);
      assert.strictEqual(b.body, '');
      assert.strictEqual((await get('/js/main.js', { headers: { 'If-None-Match': '"old"' } })).code, 200);
    }),
  'answers HEAD without a body and refuses other methods': () =>
    withServer(async (get) => {
      const r = await get('/js/main.js', { method: 'HEAD' });
      assert.strictEqual(r.code, 200);
      assert.ok(+r.head['content-length'] > 1000);
      assert.strictEqual(r.body, '');
      assert.strictEqual((await get('/', { method: 'POST' })).code, 405);
    }),
  'stays inside the game folder and survives broken addresses': () =>
    withServer(async (get) => {
      for (const p of [
        '/../package.json',
        '/%2e%2e/package.json',
        '/..%2fpackage.json',
        '/js/../../package.json',
      ])
        assert.notStrictEqual((await get(p)).code, 200, p);
      if (process.platform === 'win32') assert.notStrictEqual((await get('/..%5cpackage.json')).code, 200);
      assert.strictEqual((await get('/%00')).code, 400);
      assert.strictEqual((await get('/%zz')).code, 400);
      assert.strictEqual((await get('/')).code, 200);
    }),
};
