// Пример компонента: карточки-ссылки с картинками на репозитории из списка «Top repositories» на дашборде GitHub.
// Компонент = файл в components/ с export default. Сохранил файл — сервер пересобрал, страница перезагрузилась.
import { useEffect, useState } from 'react';

const REPO = /^\/([\w.-]+)\/([\w.-]+)\/?$/;

function readRepos() {
  const seen = new Set();
  const out = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const path = a.getAttribute('href').replace(/^https:\/\/github\.com/, '');
    const m = REPO.exec(path);
    if (!m || !a.textContent.trim().includes('/') || seen.has(path)) continue;
    seen.add(path);
    out.push({ owner: m[1], name: m[2], href: 'https://github.com' + path });
    if (out.length >= 8) break;
  }
  return out;
}

export default function QuickLinks() {
  const [repos, setRepos] = useState([]);
  useEffect(() => {
    const update = () => setRepos(readRepos());
    update();
    const t = setInterval(update, 3000);  // GitHub fills the sidebar after load
    return () => clearInterval(t);
  }, []);
  if (!repos.length) return null;
  return (
    <div style={{ background: '#0d1117', border: '1px solid #30363d', borderRadius: 8, padding: '10px 12px',
      font: '12px/1.4 -apple-system,Segoe UI,sans-serif', color: '#c9d1d9' }}>
      <div style={{ fontWeight: 600, color: '#e6edf3', marginBottom: 8 }}>Быстрые ссылки</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8 }}>
        {repos.map((r) => (
          <a key={r.href} href={r.href} title={r.owner + '/' + r.name}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 6, borderRadius: 6,
              background: '#161b22', color: '#58a6ff', textDecoration: 'none', overflow: 'hidden' }}>
            <img src={'https://github.com/' + r.owner + '.png?size=64'} alt="" width={28} height={28}
              style={{ borderRadius: 6, flex: 'none' }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ color: '#8b949e' }}>{r.owner}/</span>{r.name}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
