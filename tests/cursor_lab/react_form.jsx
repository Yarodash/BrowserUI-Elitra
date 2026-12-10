// A React-controlled job application form for the cursor lab (bundled by run.py with the repo's esbuild + react).
// Every field is a controlled input: React keeps the value in state and re-renders it, so a fill that only sets
// el.value (no native setter + input event) would be reverted. The state is mirrored into <pre id="state"> and
// window.__reactState, the onChange counts into window.__reactChanges (the lab checks both).
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';

window.__reactChanges = {};
function App() {
  const [s, set] = useState({ first: '', last: '', email: '', phone: '', linkedin: '', city: '', cover: '', exp: '', remote: false, source: '' });
  window.__reactState = s;
  const on = (k) => (e) => {
    window.__reactChanges[k] = (window.__reactChanges[k] || 0) + 1;
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    set((o) => ({ ...o, [k]: k === 'phone' ? v.replace(/[^\d+ ()-]/g, '') : v }));
  };
  const F = (k, label, type = 'text', ph = '') => (
    <label className="f" key={k}><span>{label}</span><input id={'r-' + k} name={k} type={type} placeholder={ph} value={s[k]} onChange={on(k)} /></label>
  );
  return (
    <form className="card" onSubmit={(e) => e.preventDefault()}>
      <h2>Apply: Senior Frontend Engineer</h2>
      <div className="grid2">{F('first', 'First name')}{F('last', 'Last name')}</div>
      {F('email', 'Email', 'email', 'you@example.com')}
      {F('phone', 'Phone', 'tel', '+48 …')}
      {F('linkedin', 'LinkedIn URL', 'url', 'https://linkedin.com/in/…')}
      {F('city', 'City')}
      <label className="f"><span>Years of experience</span>
        <select id="r-exp" value={s.exp} onChange={on('exp')}><option value="">—</option><option>1-3</option><option>3-5</option><option>5-8</option><option>8+</option></select></label>
      <label className="f"><span>Cover letter</span><textarea id="r-cover" rows="6" value={s.cover} onChange={on('cover')} /></label>
      <label className="row"><input id="r-remote" type="checkbox" checked={s.remote} onChange={on('remote')} /> Open to remote</label>
      <button type="submit" id="r-submit" className="btn">Submit application</button>
      <pre id="state">{JSON.stringify(s)}</pre>
    </form>
  );
}
createRoot(document.getElementById('react-root')).render(<App />);
