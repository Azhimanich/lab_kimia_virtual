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
        <div class="home-hero"><h1>LaVi</h1><p>Lab Kimia Analisis Virtual: praktikum titrasi dan analisis kimia untuk SMK, mahasiswa, dan analis.</p></div>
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
