// Developer checks: ?dev=<name> loads game/dev/<name>.js and reports to tools/headless.mjs.
export async function run(g, name) {
  if (!/^[a-z]+$/.test(name)) return;
  const send = (path, body) => fetch(path, { method: 'POST', body }),
    log = (t) => send('/log', typeof t === 'string' ? t : JSON.stringify(t));
  addEventListener('error', (e) => log('ERR ' + e.message));
  addEventListener('unhandledrejection', (e) => log('ERR ' + (e.reason?.stack || e.reason)));
  const ce = console.error;
  console.error = (...a) => {
    ce(...a);
    log('CE ' + a.map(String).join(' ').slice(0, 900));
  };
  const png = async (f) => {
    g.tick(1 / 60);
    const b = await new Promise((r) => g.r.domElement.toBlob(r));
    await send('/png?f=' + f, b);
  };
  try {
    while (!g.map) await new Promise((r) => setTimeout(r, 100));
    const m = await import(`../dev/${name}.js`);
    g.manual = true;
    await m.default({ game: g, log, png, arg: new URLSearchParams(location.search).get('arg') || '' });
  } catch (e) {
    await log('FAIL ' + e.stack);
  }
  send('/done', 'done');
}
