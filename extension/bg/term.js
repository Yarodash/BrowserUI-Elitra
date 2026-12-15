// WebSockets to the terminal host for the console's terminal.
// The Elitra console's terminal (browser/term.js) gets its session's output the moment the pty writes it through the terminal
// host's WebSocket (termhost, ws://127.0.0.1:8791/ws?session=<id>), which a page may not open itself. content.js connects a
// runtime port named elitra-term per terminal view (only pages that carry the console) and sends {op:'open', port, session,
// scrollback}, then {op:'send', raw}; we answer {ev:'open'}, {ev:'msg', raw} per host message, {ev:'close', reason}. The host takes
// only a chrome-extension:// Origin (or its own page). Closing either side closes the other.
// MV3: WebSocket traffic keeps the worker alive (Chrome 116+), so a quiet terminal sends {t:'ping'} every 20 s
// (developer.chrome.com/docs/extensions/how-to/web-platform/websockets).
const TERM_PORT = 8791;
export function connect(port) {
  const s = port.sender || {};
  if (!s.tab || s.frameId !== 0) { port.disconnect(); return; }
  let ws = null, keep = null, done = false;
  const say = (m) => { try { port.postMessage(m); } catch (_) { /* the page went away */ } };
  const end = (reason) => {
    if (done) return;
    done = true;
    clearInterval(keep);
    if (ws) { try { ws.close(); } catch (_) { /* closed */ } }
    say({ ev: 'close', reason });
    try { port.disconnect(); } catch (_) { /* gone */ }
  };
  port.onDisconnect.addListener(() => { done = true; clearInterval(keep); if (ws) { try { ws.close(); } catch (_) { /* closed */ } } });
  port.onMessage.addListener((m) => {
    if (!m || done) return;
    if (m.op === 'open' && !ws) {
      const p = Number(m.port) || TERM_PORT;
      const id = String(m.session || '');
      if (!Number.isInteger(p) || p <= 0 || p >= 65536 || !/^[0-9a-f]{8}$/.test(id)) return end('плохие параметры');
      const sb = Math.max(0, Math.min(10000, Math.floor(Number(m.scrollback) || 1000)));
      try { ws = new WebSocket(`ws://127.0.0.1:${p}/ws?session=${id}&scrollback=${sb}`); } catch (e) { return end(String(e.message || e)); }
      ws.onopen = () => {
        say({ ev: 'open' });
        keep = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('{"t":"ping"}'); }, 20000);
      };
      ws.onmessage = (e) => { if (typeof e.data === 'string') say({ ev: 'msg', raw: e.data }); };
      ws.onclose = (e) => end('сокет закрыт (' + e.code + ')');
    } else if (m.op === 'send' && ws && ws.readyState === WebSocket.OPEN && typeof m.raw === 'string') {
      ws.send(m.raw);
    }
  });
}
