// The folders the «new session» form offers: Elitra's projects (server.py GET /api/projects, else projects.json), the folders bound to
// the badge's «▸ Claude» (data/launchers.json of the bridge) and the folders of the host's own sessions.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/** GET http://127.0.0.1:<port><path> as JSON, or null (down, slow, not JSON). Never throws. */
export function getJson(port, p, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: p, timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => {
        body += d;
      });
      res.on('end', () => {
        try {
          resolve(res.statusCode === 200 ? JSON.parse(body) : null);
        } catch {
          resolve(null);
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * [{ path, label, source: project | launcher | recent, id? }] without duplicates (paths compared case-insensitively), in that order.
 * `root` is the Elitra folder (projects.json, data/launchers.json), `elitraPort` the console server's port, `recent` the host's own folders.
 */
export async function folderChoices({ root, elitraPort, recent = [] }) {
  const out = [];
  const seen = new Set();
  const add = (p, label, source, id) => {
    if (typeof p !== 'string' || !p) return;
    const key = path.resolve(p).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ path: path.resolve(p), label: label || path.basename(p) || p, source, ...(id ? { id } : {}) });
  };
  const live = await getJson(elitraPort, '/api/projects');
  const projects = Array.isArray(live?.projects) ? live.projects : readJson(path.join(root, 'projects.json'));
  for (const p of Array.isArray(projects) ? projects : []) add(p?.path, p?.label || p?.name, 'project', p?.id);
  const launchers = readJson(path.join(root, 'data', 'launchers.json'));
  for (const l of Array.isArray(launchers) ? launchers : []) add(l?.folder, l?.label, 'launcher');
  for (const f of recent) add(f, '', 'recent');
  return out;
}
