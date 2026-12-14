import './style.css';
import { LEVELS } from './levels.js';
import { SYSTEMS } from './chem/titration.js';
import { mountTitration } from './lab/titration/controller.js';
import { load, save } from './lab/store.js';
import { esc } from './ui/dom.js';

const MODULES = [
  { id: 'asam-basa', kind: 'titrasi', icon: '⚗️', desc: 'Kadar HCl, asam asetat (cuka), NaOH, dan amonia. Pilih indikator yang tepat dan lihat akibatnya.', tags: ['Volumetri', 'pH', 'Indikator'] },
  { id: 'redoks', kind: 'titrasi', icon: '🟣', desc: 'Kadar Fe²⁺ dengan KMnO₄ sebagai autoindikator, dengan kurva potensial redoks.', tags: ['Volumetri', 'Redoks'] },
  { id: 'kompleksometri', kind: 'titrasi', icon: '💧', desc: 'Kesadahan total air dengan EDTA dan indikator EBT pada pH 10.', tags: ['Volumetri', 'EDTA'] },
  { id: 'uvvis', title: 'Spektrofotometri UV-Vis', icon: '🌈', desc: 'Kurva kalibrasi, hukum Lambert-Beer, dan penentuan kadar sampel.', tags: ['Instrumen'], soon: true },
  { id: 'gravimetri', title: 'Gravimetri', icon: '⚖️', desc: 'Pengendapan, penyaringan, pemijaran, dan penimbangan sampai bobot tetap.', tags: ['Gravimetri'], soon: true },
  { id: 'kualitatif', title: 'Analisis Kualitatif', icon: '🧪', desc: 'Uji kation dan anion dengan pereaksi spesifik.', tags: ['Kualitatif'], soon: true },
];

const app = document.getElementById('app');
let current = null;
let level = load('level', 'smk');
let viewMode = load('viewMode', '2d');

function renderHome() {
  app.innerHTML = `
  <div class="home">
    <header class="hero">
      <img src="./icons/icon.svg" alt="" class="logo">
      <div><h1>Lab Kimia Analisis Virtual</h1>
      <p>Praktikum kimia analisis interaktif. Bisa dipasang di HP atau laptop dan tetap jalan tanpa internet.</p></div>
    </header>

    <section>
      <h2>1. Pilih tingkat</h2>
      <div class="levels">
        ${Object.values(LEVELS).map(l => `
          <label class="level ${l.id === level ? 'on' : ''}"><input type="radio" name="level" value="${l.id}" ${l.id === level ? 'checked' : ''}>
            <b>${esc(l.name)}</b><span>${esc(l.blurb)}</span></label>`).join('')}
      </div>
    </section>

    <section>
      <h2>2. Pilih tampilan</h2>
      <div class="seg big" id="modeSeg">
        <button data-m="2d" class="${viewMode === '2d' ? 'on' : ''}"><b>2D</b><span>Ringan, cocok untuk semua HP</span></button>
        <button data-m="3d" class="${viewMode === '3d' ? 'on' : ''}"><b>3D</b><span>Bisa diputar dan di-zoom, butuh perangkat lebih kuat</span></button>
      </div>
    </section>

    <section>
      <h2>3. Pilih praktikum</h2>
      <div class="modules">
        ${MODULES.map(m => {
          const title = m.title || SYSTEMS[m.id].title;
          return `<article class="module ${m.soon ? 'soon' : ''}">
            <div class="m-icon" aria-hidden="true">${m.icon}</div>
            <h3>${esc(title)}</h3><p>${esc(m.desc)}</p>
            <div class="tags">${m.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
            ${m.soon ? '<span class="btn btn-disabled">Segera hadir</span>' : `<a class="btn btn-primary" href="#/${m.kind}/${m.id}">Mulai praktikum</a>`}
          </article>`;
        }).join('')}
      </div>
    </section>
    <footer class="foot muted">Data praktikum tersimpan hanya di perangkat ini (penyimpanan browser). Tidak ada data yang dikirim ke server.</footer>
  </div>`;

  app.querySelectorAll('input[name=level]').forEach(r => (r.onchange = () => {
    level = r.value;
    save('level', level);
    app.querySelectorAll('.level').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
  }));
  app.querySelectorAll('#modeSeg button').forEach(b => (b.onclick = () => {
    viewMode = b.dataset.m;
    save('viewMode', viewMode);
    app.querySelectorAll('#modeSeg button').forEach(x => x.classList.toggle('on', x === b));
  }));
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
