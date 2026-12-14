import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import './style.css';
import { LEVELS } from './levels.js';
import { SYSTEMS } from './chem/titration.js';
import { mountTitration } from './lab/titration/controller.js';
import { load, save } from './lab/store.js';
import { esc } from './ui/dom.js';
import { icon } from './ui/icons.js';

const GROUPS = [
  {
    name: 'Volumetri',
    items: [
      { id: 'asam-basa', kind: 'titrasi', icon: 'titration', method: 'Alkalimetri / asidimetri', desc: 'HCl, asam asetat, NaOH, NH₃ · 4 indikator' },
      { id: 'redoks', kind: 'titrasi', icon: 'redox', method: 'Permanganometri', desc: 'Fe²⁺ dengan KMnO₄ (autoindikator)' },
      { id: 'kompleksometri', kind: 'titrasi', icon: 'complex', method: 'Kompleksometri', desc: 'Kesadahan total, EDTA–EBT, pH 10' },
    ],
  },
  {
    name: 'Instrumen & lainnya',
    items: [
      { id: 'uvvis', title: 'Spektrofotometri UV-Vis', icon: 'spectro', method: 'Spektrofotometri', desc: 'Kurva kalibrasi, hukum Lambert-Beer', soon: true },
      { id: 'gravimetri', title: 'Gravimetri', icon: 'balance', method: 'Gravimetri', desc: 'Pengendapan, pemijaran, bobot tetap', soon: true },
      { id: 'kualitatif', title: 'Analisis Kualitatif', icon: 'tube', method: 'Kualitatif', desc: 'Uji kation dan anion', soon: true },
    ],
  },
];

const app = document.getElementById('app');
let current = null;
let level = load('level', 'smk');
let viewMode = load('viewMode', '2d');

// Decorative titration illustration for the home header.
function heroArt() {
  const ticks = Array.from({ length: 21 }, (_, i) => {
    const y = 34 + i * 7.2, major = i % 5 === 0;
    return `<line x1="111" x2="${major ? 121 : 116}" y1="${y}" y2="${y}" stroke="#e9ddff" stroke-width="${major ? 1.2 : 0.7}" opacity=".8"/>`;
  }).join('');
  return `<svg class="hero-art" viewBox="0 0 240 260" aria-hidden="true">
    <defs>
      <radialGradient id="hGlow" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="#a77ee6" stop-opacity=".55"/><stop offset="1" stop-color="#a77ee6" stop-opacity="0"/></radialGradient>
      <linearGradient id="hGlass" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".4" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity=".3"/></linearGradient>
      <linearGradient id="hLiq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f06aa8"/><stop offset="1" stop-color="#c22a73"/></linearGradient>
    </defs>
    <circle cx="120" cy="150" r="118" fill="url(#hGlow)"/>
    <rect x="58" y="20" width="5" height="222" rx="2" fill="#8f86a3"/>
    <rect x="44" y="238" width="150" height="8" rx="3" fill="#2b2338"/>
    <rect x="60" y="40" width="44" height="4" rx="2" fill="#8f86a3"/><rect x="60" y="150" width="44" height="4" rx="2" fill="#8f86a3"/>
    <rect x="103" y="14" width="18" height="160" rx="3" fill="url(#hGlass)" stroke="#d8c8f5" stroke-width="1.2"/>
    <rect x="105" y="62" width="14" height="111" fill="#efe6ff" opacity=".35"/>
    ${ticks}
    <path d="M108 174h8l-2 16h-4z" fill="url(#hGlass)" stroke="#d8c8f5" stroke-width="1"/>
    <rect x="100" y="178" width="24" height="5" rx="2.5" fill="#8b5cf6"/>
    <ellipse cx="112" cy="201" rx="2.4" ry="3.2" fill="#f7b6d3"/>
    <path d="M100 196h24v12l30 30H70l30-30z" fill="url(#hGlass)" stroke="#d8c8f5" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M80 228h64l8 8H72z" fill="url(#hLiq)"/>
    <circle cx="102" cy="231" r="2" fill="#ffd0e6"/><circle cx="120" cy="233" r="1.4" fill="#ffd0e6"/>
  </svg>`;
}

function renderHome() {
  app.innerHTML = `
  <div class="shell">
    <header class="tb-top">
      <img src="./icons/icon.svg" alt="" class="brand-logo">
      <div class="tb-title"><span class="brand">LaVi</span><span class="brand-sub">Lab Kimia Analisis Virtual</span></div>
      <div class="tb-group" role="group" aria-label="Mode tampilan">
        <button class="tbtn" data-m="2d" title="Tampilan 2D: ringan, untuk semua perangkat">${icon('view2d')}<span>2D</span></button>
        <button class="tbtn" data-m="3d" title="Tampilan 3D: bisa diputar dan di-zoom">${icon('view3d')}<span>3D</span></button>
      </div>
    </header>
    <div class="home-body">
      <aside class="home-side">
        <section class="psec"><header>Tingkat pengguna</header>
          <div class="psec-body radios">
            ${Object.values(LEVELS).map(l => `
              <label class="radio"><input type="radio" name="level" value="${l.id}" ${l.id === level ? 'checked' : ''}>
                <span><b>${esc(l.name)}</b><small>${esc(l.blurb)}</small></span></label>`).join('')}
          </div>
        </section>
        <section class="psec"><header>Penyimpanan</header>
          <div class="psec-body small muted">Data praktikum disimpan di browser perangkat ini dan tidak dikirim ke server.
          Unduh CSV dari dalam praktikum untuk arsip.</div>
        </section>
      </aside>
      <main class="home-main">
        <div class="home-hero">
          <div class="hero-text">
            <span class="eyebrow">Lab Kimia Analisis Virtual</span>
            <h1>LaVi</h1>
            <p>Praktikum titrasi dengan buret, indikator, dan perhitungan kesetimbangan yang sungguhan.
            Untuk siswa SMK, mahasiswa, dan analis kimia, di laptop maupun HP, bahkan tanpa internet.</p>
            <ul class="facts">
              <li><b>3</b><span>praktikum volumetri</span></li>
              <li><b>3</b><span>tingkat pengguna</span></li>
              <li><b>2D·3D</b><span>tampilan</span></li>
              <li><b>Offline</b><span>bisa diinstal</span></li>
            </ul>
          </div>
          ${heroArt()}
        </div>
        <table class="mod-table">
          <thead><tr><th></th><th>Praktikum</th><th>Metode</th><th>Cakupan</th><th></th></tr></thead>
          ${GROUPS.map(g => `
            <tbody>
              <tr class="grp"><td colspan="5">${esc(g.name)}</td></tr>
              ${g.items.map(m => `
                <tr class="${m.soon ? 'soon' : ''}">
                  <td class="ic">${icon(m.icon)}</td>
                  <td class="nm">${esc(m.title || SYSTEMS[m.id].title)}</td>
                  <td>${esc(m.method)}</td>
                  <td class="muted">${esc(m.desc)}</td>
                  <td class="go">${m.soon ? '<span class="muted">Dalam pengembangan</span>' : `<a class="btn btn-primary" href="#/${m.kind}/${m.id}">Buka</a>`}</td>
                </tr>`).join('')}
            </tbody>`).join('')}
        </table>
      </main>
    </div>
  </div>`;

  const markMode = () => app.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === viewMode));
  markMode();
  app.querySelectorAll('input[name=level]').forEach(r => (r.onchange = () => { level = r.value; save('level', level); }));
  app.querySelectorAll('[data-m]').forEach(b => (b.onclick = () => { viewMode = b.dataset.m; save('viewMode', viewMode); markMode(); }));
}

function route() {
  current?.dispose();
  current = null;
  window.scrollTo(0, 0);
  const [, kind, id] = location.hash.replace(/^#\/?/, '#/').split('/');
  if (kind === 'titrasi' && SYSTEMS[id]) {
    document.body.classList.add('in-lab');
    current = mountTitration(app, {
      level, systemId: id, viewMode,
      onExit: () => (location.hash = '#/'),
      onViewModeChange: m => { viewMode = m; save('viewMode', m); },
    });
  } else {
    document.body.classList.remove('in-lab');
    renderHome();
  }
}

window.addEventListener('hashchange', route);
route();
