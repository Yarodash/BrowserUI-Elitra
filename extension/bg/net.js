// Requests to the local servers.
export const PORTS = { bridge: 8766, elitra: 8790 };  // tests/ext_harness.py puts its own into a copy of the extension

export async function http(url, { method = 'GET', headers, body, timeout = 15000 } = {}) {
  return fetch(url, { method, headers, body, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(timeout) });
}
// the bridge requires X-Claude-Bridge: a web page cannot send it there (no CORS preflight is ever answered)
export async function bridge(method, path, data, timeout) {
  const headers = { 'X-Claude-Bridge': '1' };
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  return http(`http://127.0.0.1:${PORTS.bridge}${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data), timeout });
}
export async function bridgeJson(method, path, data, timeout) {
  const r = await bridge(method, path, data, timeout);
  if (r.status !== 200 && r.status !== 409) throw new Error('мост: HTTP ' + r.status);
  return r.json();
}
export function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
