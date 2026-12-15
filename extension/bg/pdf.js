// Local PDFs open in Elitra's pdf.js viewer.
import { PORTS } from './net.js';
import { withTimeout } from './capture.js';

// Chrome's built-in PDF viewer is an extension page: no content script (so no badge, console, drawing)
// runs in it. A top-level navigation to a file:// *.pdf is therefore sent to the pdf.js viewer that the Elitra server
// hosts (http://127.0.0.1:8790/pdf/web/viewer.html), an ordinary page. Documented API only: webNavigation.onBeforeNavigate
// + tabs.update (declarativeNetRequest redirects apply to network requests, not to file: loads). file:// events reach
// an extension only when «Allow access to file URLs» is on for it. If the server (or its pdf.js) is not there, nothing
// happens and Chrome shows the PDF itself. Set chrome.storage.local {pdfViewer: false} to turn the redirect off.
function filePdfPath(url) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  if (u.protocol !== 'file:' || u.host) return null;  // not a local drive path (UNC file://server/share is refused too)
  let p;
  try { p = decodeURIComponent(u.pathname); } catch (e) { return null; }
  if (!/\.pdf$/i.test(p)) return null;
  p = p.replace(/^\/([A-Za-z]:)/, '$1');  // /C:/x/y.pdf -> C:/x/y.pdf
  return { path: p, hash: u.hash };
}
function pdfViewerUrl(info) {
  return `http://127.0.0.1:${PORTS.elitra}/pdf/web/viewer.html?file=` + encodeURIComponent('/pdf/file?path=' + encodeURIComponent(info.path)) + info.hash;
}
chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId !== 0) return;
  const info = filePdfPath(d.url);
  if (!info) return;
  const o = await chrome.storage.local.get('pdfViewer').catch(() => ({}));
  if (o.pdfViewer === false) return;
  try {
    const r = await withTimeout(fetch(`http://127.0.0.1:${PORTS.elitra}/pdf/ready`), 1500, 'сервер Elitra не отвечает');
    if (!r.ok) return;  // pdf.js not installed: keep Chrome's viewer
  } catch (e) { return; }
  chrome.tabs.update(d.tabId, { url: pdfViewerUrl(info) }).catch(() => {});
}, { url: [{ schemes: ['file'] }] });
