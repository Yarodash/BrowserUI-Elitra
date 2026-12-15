// a page script of the top page drives the media player in this frame (panel.frame): only frames with a <video>
export function mediaOp(d) {
  const answer = (o) => { try { window.parent.postMessage(Object.assign({ cbBridge: 1, kind: 'media-r', key: d.key, rid: d.rid }, o), '*'); } catch (_) { /* ignore */ } };
  const vids = [...document.querySelectorAll('video')];
  if (!vids.length) return answer({ error: 'no video in this frame' });
  const v = vids.map((x) => [x, x.getBoundingClientRect()]).sort((a, b) => (b[1].width * b[1].height) - (a[1].width * a[1].height))[0][0];
  const vis = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const press = (x) => x.click();  // a plain click: extra synthetic mouse/pointer events close some players' menus first
  try {
    const a = d.arg;
    switch (d.op) {
      case 'state': return answer({ r: { t: v.currentTime, d: isFinite(v.duration) ? v.duration : 0, paused: v.paused, vol: v.volume, muted: v.muted, rate: v.playbackRate } });
      case 'play': v.play().then(() => answer({ r: true }), (err) => answer({ error: String(err && err.message || err) })); return;
      case 'pause': v.pause(); return answer({ r: true });
      case 'seek': v.currentTime = Math.max(0, Number(a) || 0); return answer({ r: true });
      case 'volume': v.volume = Math.min(1, Math.max(0, Number(a))); if (v.volume > 0) v.muted = false; return answer({ r: true });
      case 'rate': v.playbackRate = Number(a) || 1; return answer({ r: true });
      case 'ui': {  // arg true: hide the player's own controls (only the video, subtitles and ad / resume prompts stay)
        let st = document.getElementById('cb-elx-ui');
        if (!a) { if (st) st.remove(); clearInterval(mediaOp.keepT); return answer({ r: false }); }
        if (!st) { st = document.createElement('style'); st.id = 'cb-elx-ui'; (document.head || document.documentElement).appendChild(st); }
        st.textContent = 'body *{visibility:hidden !important}video,[data-cb-keep],[data-cb-keep] *{visibility:visible !important}';
        // kept: subtitle boxes (a class token like plyr__captions, subtitles_x1, pjs-subtitle — not a modifier like
        // player--captions-active on the player's root) and skip / resume / ad prompts
        const SUBS = /^(?:[\w-]*__)?(?:captions?|subtitles?|subs?)(?:[_-]?(?:text|line|cue|container|wrap|box|window)?)(?:_[\w]{2,8})?$/i;
        const keep = () => {
          for (const x of document.querySelectorAll('[class]')) {
            const cl = typeof x.className === 'string' ? x.className : '';
            if (cl && cl.split(/\s+/).some((t) => SUBS.test(t) && !/--/.test(t))) x.setAttribute('data-cb-keep', '');
          }
          for (const x of document.querySelectorAll('button,a,[role=button],div,span')) {
            if (x.children.length > 3) continue;
            if (/пропуст|skip|продолжить|реклам|continue/i.test(x.textContent || '') && (x.textContent || '').length < 60) (x.closest('button,a,[role=button]') || x).setAttribute('data-cb-keep', '');
          }
        };
        keep(); clearInterval(mediaOp.keepT); mediaOp.keepT = setInterval(keep, 1500);
        return answer({ r: true });
      }
      case 'subs': {  // the player's subtitle menu: the item «Откл / Отключить / Выкл / Off» and its siblings.
        // arg null: list them; a number: press that item
        const off = [...document.querySelectorAll('button,[role=menuitemradio],[role=menuitem],li,div,span')]
          .filter((x) => x.children.length <= 2 && /^(откл(ючить|ючены)?|выкл(ючить)?|off|нет|без субтитров)$/i.test((x.textContent || '').trim()));
        let items = [];
        for (const o of off) {
          const it = o.closest('button,[role=menuitemradio],[role=menuitem],li') || o;
          const sib = [...it.parentElement.children].filter((y) => (y.textContent || '').trim() && y.tagName === it.tagName);
          if (sib.length > items.length) items = sib;
        }
        if (a === null || a === undefined) {
          return answer({ r: items.map((y) => ({ text: (y.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
            on: y.getAttribute('aria-checked') === 'true' || /(^|[\s_-])(active|selected|checked|current|is-active)/i.test(String(y.className || '')) })) });
        }
        const y = items[Number(a)]; if (!y) return answer({ error: 'no such subtitle item' });
        y.click(); return answer({ r: true });
      }
      case 'color': {  // the mean colour of the current frame (0..1 sRGB) and its luma: scene lighting that follows the film
        const c = mediaOp.cv || (mediaOp.cv = document.createElement('canvas')); c.width = 32; c.height = 18;
        const g = mediaOp.cg || (mediaOp.cg = c.getContext('2d', { willReadFrequently: true }));
        if (!v.videoWidth) return answer({ r: null });
        g.drawImage(v, 0, 0, 32, 18);
        const px = g.getImageData(0, 0, 32, 18).data; let r = 0, gg = 0, b = 0, hi = 0;
        for (let i = 0; i < px.length; i += 4) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; hi = Math.max(hi, px[i] + px[i + 1] + px[i + 2]); }
        const n = px.length / 4 * 255;
        // a.grid: also the frame itself, 16x9 RGB bytes (2x2 means of the 32x18 sample) - a scene can show it in reflections
        let grid;
        if (a && a.grid) { grid = new Array(16 * 9 * 3);
          for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) for (let k = 0; k < 3; k++) {
            const at = (yy, xx) => px[(yy * 32 + xx) * 4 + k];
            grid[(y * 16 + x) * 3 + k] = (at(2 * y, 2 * x) + at(2 * y, 2 * x + 1) + at(2 * y + 1, 2 * x) + at(2 * y + 1, 2 * x + 1)) >> 2; } }
        return answer({ r: { rgb: [r / n, gg / n, b / n], luma: (0.2126 * r + 0.7152 * gg + 0.0722 * b) / n, peak: hi / 765, grid } });
      }
      case 'list': {  // arg: css, or {sel, group}: items matching sel, g = index of their closest `group` ancestor
        const q = typeof a === 'string' ? { sel: a } : (a || {});
        const groups = q.group ? [...document.querySelectorAll(String(q.group))] : [];
        return answer({ r: [...document.querySelectorAll(String(q.sel))].slice(0, 400).map((x) => ({
          text: (x.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
          cls: String(x.className && x.className.baseVal !== undefined ? x.className.baseVal : x.className || ''), vis: vis(x),
          on: x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true',
          g: q.group ? groups.indexOf(x.closest(String(q.group))) : -1 })) });
      }
      case 'click': {  // arg: {sel, i} or {sel, text}, optionally {group, g} to look only inside the g-th group
        const q = a || {};
        const scope = q.group ? [...document.querySelectorAll(String(q.group))][Number(q.g) || 0] : document;
        if (!scope) return answer({ error: 'no such group' });
        const all = [...scope.querySelectorAll(String(q.sel))];
        const x = q.text != null ? all.find((y) => (y.textContent || '').trim().replace(/\s+/g, ' ') === String(q.text)) : all[Number(q.i) || 0];
        if (!x) return answer({ error: 'nothing to click' });
        press(x); return answer({ r: true });
      }
      default: return answer({ error: 'unknown op ' + d.op });
    }
  } catch (err) { answer({ error: String(err && err.message || err) }); }
}
