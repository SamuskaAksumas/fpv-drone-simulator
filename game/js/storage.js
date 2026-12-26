// localStorage that never throws: private windows and blocked cookies must not stop the game.
export const read = (key, fallback = null) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
export const write = (key, value) => {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};
export const readObject = (key) => {
  try {
    const o = JSON.parse(read(key, '{}'));
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
};
// stored values over defaults, but only where the type still matches
export const readSettings = (key, defaults) => {
  const o = readObject(key),
    s = { ...defaults };
  for (const k in defaults)
    if (typeof o[k] === typeof defaults[k] && (typeof o[k] !== 'number' || Number.isFinite(o[k])))
      s[k] = o[k];
  return s;
};
