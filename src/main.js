import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-700.css';
import './style.css';
import { LEVELS } from './levels.js';
import { SYSTEMS, INDICATORS, fmtN } from './chem/titration.js';
import { mountTitration } from './lab/titration/controller.js';
import { load, save, entries } from './lab/store.js';
import { esc } from './ui/dom.js';
import { icon } from './ui/icons.js';

// Module tiles. Colours are start → end of each card's gradient.
const MODULES = [
  { id: 'asam-basa', kind: 'titrasi', icon: 'erlenmeyer', from: '#A98BD6', to: '#7656B8', lines: ['HCl · CH₃COOH', 'NaOH · NH₃'], meta: '4 indikator' },
  { id: 'redoks', kind: 'titrasi', icon: 'volflask', from: '#7B7FCB', to: '#3F3A8C', lines: ['Fe²⁺ dengan', 'KMnO₄ 0,02 M'], meta: 'autoindikator' },
  { id: 'kompleksometri', kind: 'titrasi', icon: 'beaker', from: '#8EA3D8', to: '#5A6FB4', lines: ['Kesadahan air', 'EDTA · EBT'], meta: 'pH 10' },
];
const SOON = [
  { title: 'Spektrofotometri UV-Vis', icon: 'hammer', text: 'Kurva kalibrasi dan hukum Lambert-Beer' },
  { title: 'Gravimetri', icon: 'hammer', text: 'Pengendapan, pemijaran, bobot tetap' },
  { title: 'Analisis Kualitatif', icon: 'hammer', text: 'Uji kation dan anion' },
];
const SHORT = { 'asam-basa': 'Asam-Basa', redoks: 'Redoks', kompleksometri: 'Kompleksometri' };

const app = document.getElementById('app');
let current = null;
let level = load('level', 'smk');
let viewMode = load('viewMode', '2d');

const today = () => new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
const target = lv => (lv === 'smk' ? 2 : 3);
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sd = a => (a.length < 2 ? NaN : Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1)));

/** Saved sessions, newest first: { sysId, lv, data }. */
function sessions() {
  return entries('titrasi:')
    .map(([k, data]) => { const [, lv, sysId] = k.split(':'); return { lv, sysId, data }; })
    .filter(s => SYSTEMS[s.sysId] && LEVELS[s.lv] && s.data)
    .sort((a, b) => (b.data.updated || 0) - (a.data.updated || 0));
}

function ring(value, max, label, sub) {
  const r = 52, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, max ? value / max : 0));
  return `<div class="ring">
    <svg viewBox="0 0 128 128" aria-hidden="true">
      <circle cx="64" cy="64" r="${r}" class="ring-track"/>
      <circle cx="64" cy="64" r="${r}" class="ring-val" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 64 64)"/>
    </svg>
    <div class="ring-text"><b>${label}</b><span>${sub}</span></div></div>`;
}

function summaryCard() {
  const s = sessions().find(x => x.lv === level);
  if (!s) {
    return `<article class="card hero-card">
      <div class="hc-main">
        <div class="hc-rows">
          <div class="hc-row"><span class="bar" style="--c:#8C9EE0"></span><div><small>Praktikum terakhir</small><b>Belum ada</b></div></div>
          <div class="hc-row"><span class="bar" style="--c:#B39AD9"></span><div><small>Ulangan selesai</small><b>0</b></div></div>
        </div>
        ${ring(0, target(level), '0', `dari ${target(level)}<br>ulangan`)}
      </div>
      <div class="hc-foot"><p>Mulai dari titrasi asam-basa: isi buret, pipet sampel, teteskan indikator, lalu titrasi sampai warna berubah.</p>
      <a class="btn btn-primary" href="#/titrasi/asam-basa">Mulai praktikum</a></div>
    </article>`;
  }
  const sys = SYSTEMS[s.sysId];
  const an = sys.analytes.find(a => a.id === s.data.anId) || sys.analytes[0];
  const T = s.data.trials || [];
  const Cs = T.map(t => t.C);
  const m = Cs.length ? mean(Cs) : NaN, d = sd(Cs);
  const rsd = (d / m) * 100;
  const tg = target(s.lv);
  const ind = s.data.indId && sys.needsIndicator ? INDICATORS[s.data.indId] : null;
  return `<article class="card hero-card">
    <div class="hc-main">
      <div class="hc-rows">
        <div class="hc-row"><span class="bar" style="--c:#8C9EE0"></span><div><small>Praktikum terakhir</small><b>${esc(SHORT[s.sysId])}</b><em>${esc(an.name)} (${an.formula})</em></div></div>
        <div class="hc-row"><span class="bar" style="--c:#B39AD9"></span><div><small>Rata-rata konsentrasi</small><b>${Cs.length ? fmtN(m, 4) + ' M' : '—'}</b><em>${Cs.length ? esc(sys.report(an, m)) : 'belum ada ulangan'}</em></div></div>
      </div>
      ${ring(T.length, tg, `${T.length}`, `dari ${tg}<br>ulangan`)}
    </div>
    <div class="hc-stats">
      <div><small>Presisi</small><b>${Number.isFinite(rsd) ? fmtN(rsd, 2) + '%' : '—'}</b><span class="mini" style="--w:${Number.isFinite(rsd) ? Math.max(8, 100 - rsd * 40) : 0}%;--c:#8C9EE0"></span><em>%RSD</em></div>
      <div><small>Indikator</small><b>${ind ? esc(ind.name.match(/\((.+)\)/)?.[1] || ind.name) : sys.needsIndicator ? 'EBT' : 'Auto'}</b><span class="mini" style="--w:70%;--c:#B39AD9"></span><em>${ind ? `pH ${fmtN(ind.range[0], 1)}–${fmtN(ind.range[1], 1)}` : 'tanpa indikator'}</em></div>
      <div><small>Tingkat</small><b>${esc(LEVELS[s.lv].name.replace('Siswa ', ''))}</b><span class="mini" style="--w:${(T.length / tg) * 100}%;--c:#9FB4D6"></span><em>${Math.min(T.length, tg)}/${tg} target</em></div>
    </div>
    <div class="hc-foot"><span></span><a class="btn btn-primary" href="#/titrasi/${s.sysId}">Lanjutkan ${icon('back', 16).replace('class="ico"', 'class="ico flip"')}</a></div>
  </article>`;
}

function moduleTile(m) {
  const sys = SYSTEMS[m.id];
  const n = (load(`titrasi:${level}:${m.id}`, null)?.trials || []).length;
  return `<a class="tile" href="#/${m.kind}/${m.id}" style="--from:${m.from};--to:${m.to}">
    <span class="tile-bubble">${icon(m.icon, 32)}</span>
    <div class="tile-body">
      <h3>${esc(SHORT[m.id])}</h3>
      <p>${m.lines.map(esc).join('<br>')}</p>
      <div class="tile-meta"><b>${n}</b><span>ulangan</span></div>
    </div>
    <span class="tile-tag">${esc(m.meta)}</span>
    <span class="sr">${esc(sys.title)}</span>
  </a>`;
}

function homeTab() {
  return `
    <section class="sec">
      <div class="sec-head"><h2>Ringkasan</h2><span class="muted">${esc(LEVELS[level].name)}</span></div>
      ${summaryCard()}
    </section>
    <section class="sec">
      <div class="sec-head"><h2>Praktikum volumetri</h2><span class="muted">Titrasi</span></div>
      <div class="tiles">${MODULES.map(moduleTile).join('')}</div>
    </section>
    <section class="sec two">
      <div>
        <div class="sec-head"><h2>Tingkat pengguna</h2></div>
        <article class="card pad">
          <div class="chips" role="radiogroup" aria-label="Tingkat pengguna">
            ${Object.values(LEVELS).map(l => `<button class="chip ${l.id === level ? 'on' : ''}" role="radio" aria-checked="${l.id === level}" data-level="${l.id}">${esc(l.name)}</button>`).join('')}
          </div>
          <p class="muted lvl-blurb">${esc(LEVELS[level].blurb)}</p>
        </article>
      </div>
      <div>
        <div class="sec-head"><h2>Tampilan meja</h2></div>
        <article class="card pad">
          <div class="chips">
            <button class="chip ${viewMode === '2d' ? 'on' : ''}" data-view="2d">${icon('view2d', 16)} 2D</button>
            <button class="chip ${viewMode === '3d' ? 'on' : ''}" data-view="3d">${icon('view3d', 16)} 3D</button>
          </div>
          <p class="muted lvl-blurb">${viewMode === '2d' ? 'Ringan dan cocok untuk semua HP.' : 'Bisa diputar dan di-zoom. Butuh perangkat yang lebih kuat.'}</p>
        </article>
      </div>
    </section>
    <section class="sec">
      <div class="sec-head"><h2>Segera hadir</h2></div>
      <div class="soon">
        ${SOON.map(s => `<article class="card soon-card"><span class="soon-ic">${icon(s.icon, 22)}</span><div><b>${esc(s.title)}</b><p class="muted">${esc(s.text)}</p></div></article>`).join('')}
      </div>
    </section>`;
}

function historyTab() {
  const list = sessions().filter(s => (s.data.trials || []).length);
  if (!list.length) {
    return `<section class="sec"><article class="card pad empty">${icon('chart', 40)}<h3>Belum ada data</h3>
      <p class="muted">Hasil setiap titrasi yang dicatat akan muncul di sini. Data disimpan di browser perangkat ini.</p>
      <a class="btn btn-primary" href="#/titrasi/asam-basa">Mulai praktikum</a></article></section>`;
  }
  return `<section class="sec"><div class="sec-head"><h2>Riwayat praktikum</h2><span class="muted">tersimpan di perangkat ini</span></div>
    <div class="history">${list.map(s => {
      const sys = SYSTEMS[s.sysId];
      const an = sys.analytes.find(a => a.id === s.data.anId) || sys.analytes[0];
      const T = s.data.trials, Cs = T.map(t => t.C), m = mean(Cs), d = sd(Cs);
      const mod = MODULES.find(x => x.id === s.sysId);
      return `<article class="card hist">
        <header style="--from:${mod.from};--to:${mod.to}"><span>${icon(mod.icon, 20)}</span><div><b>${esc(sys.title)}</b><small>${esc(an.name)} · ${esc(LEVELS[s.lv].name)}</small></div></header>
        <table><thead><tr><th>#</th><th>V titran (mL)</th><th>C (M)</th></tr></thead>
        <tbody>${T.map(t => `<tr><td>${t.no}</td><td>${fmtN(t.dV)}</td><td>${fmtN(t.C, 4)}</td></tr>`).join('')}</tbody></table>
        <div class="hist-foot"><div><small>Rata-rata</small><b>${fmtN(m, 4)} M</b></div><div><small>%RSD</small><b>${T.length > 1 ? fmtN((d / m) * 100, 2) + '%' : '—'}</b></div>
        <a class="btn" href="#/titrasi/${s.sysId}" data-setlevel="${s.lv}">Buka</a></div>
      </article>`;
    }).join('')}</div></section>`;
}

function helpTab() {
  const steps = [
    ['fill', 'Isi buret', 'Klik botol titran atau tombol Isi buret. Buret terisi sampai dekat angka 0.'],
    ['pipette', 'Pipet sampel', 'Sampel dipipet ke erlenmeyer bersih, 25 mL atau 50 mL sesuai praktikum.'],
    ['indicator', 'Tambahkan indikator', 'Pilih indikator yang trayeknya memuat pH titik ekivalen. Indikator yang salah membuat hasil meleset.'],
    ['drop', 'Titrasi', 'Buka keran. Mendekati titik akhir, tambahkan titran tetes demi tetes sambil menggoyang labu.'],
    ['record', 'Catat titik akhir', 'Saat warna berubah permanen, catat volume akhir. Ulangi sampai duplo atau triplo.'],
  ];
  return `<section class="sec"><div class="sec-head"><h2>Cara praktikum</h2></div>
    <div class="howto">${steps.map(([ic, t, d], i) => `<article class="card how"><span class="how-n">${i + 1}</span><span class="how-ic">${icon(ic, 22)}</span><b>${t}</b><p class="muted">${d}</p></article>`).join('')}</div></section>
    <section class="sec"><div class="sec-head"><h2>Pintasan keyboard</h2></div>
    <article class="card pad"><table class="keys"><tbody>
      <tr><td><kbd>Spasi</kbd></td><td>Tambah 1 tetes</td></tr>
      <tr><td><kbd>0</kbd> <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></td><td>Keran: tutup, tetes, pelan, deras</td></tr>
      <tr><td>tahan <kbd>G</kbd></td><td>Goyang erlenmeyer</td></tr>
      <tr><td><kbd>B</kbd> / <kbd>V</kbd></td><td>Perbesar buret / tampilan umum</td></tr>
    </tbody></table></article></section>
    <section class="sec"><article class="card pad"><b>Tentang data</b>
    <p class="muted">LaVi adalah situs statis. Data praktikum hanya disimpan di browser perangkat ini dan tidak dikirim ke server. Unduh CSV dari dalam praktikum untuk arsip atau laporan.</p></article></section>`;
}

const TABS = [
  { id: '', label: 'Beranda', icon: 'home' },
  { id: 'riwayat', label: 'Riwayat', icon: 'chart' },
  { id: 'bantuan', label: 'Bantuan', icon: 'help' },
];

function renderHome(tab) {
  const body = tab === 'riwayat' ? historyTab() : tab === 'bantuan' ? helpTab() : homeTab();
  const last = sessions()[0];
  const fabHref = `#/titrasi/${last?.sysId || 'asam-basa'}`;
  app.innerHTML = `
  <div class="home">
    <div class="band">
      <header class="appbar">
        <img src="./icons/icon.svg" alt="" class="brand-logo">
        <div class="brand-text"><b>LaVi</b><span>Lab Kimia Analisis Virtual</span></div>
        <nav class="toptabs">${TABS.map(t => `<a href="#/${t.id}" class="${t.id === (tab || '') ? 'on' : ''}">${t.label}</a>`).join('')}</nav>
        <span class="date">${icon('scene', 16)} ${esc(today())}</span>
      </header>
      <div class="greet">
        <h1>${tab === 'riwayat' ? 'Riwayat' : tab === 'bantuan' ? 'Bantuan' : 'Selamat datang di LaVi'}</h1>
        <p>${tab === 'riwayat' ? 'Hasil titrasi yang sudah Anda catat.' : tab === 'bantuan' ? 'Langkah praktikum dan pintasan.' : 'Pilih praktikum, siapkan buret, dan mulai titrasi.'}</p>
      </div>
    </div>
    <main class="content">${body}</main>
    <footer class="buildinfo">LaVi · versi <b>${esc(__APP_COMMIT__)}</b> · dibangun ${esc(new Date(__APP_BUILT__).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }))}</footer>
    <nav class="bottombar" aria-label="Navigasi">
      ${TABS.slice(0, 2).map(t => `<a href="#/${t.id}" class="${t.id === (tab || '') ? 'on' : ''}">${icon(t.icon, 22)}<span>${t.label}</span></a>`).join('')}
      <a class="fab" href="${fabHref}" aria-label="Mulai praktikum">${icon('erlenmeyer', 26)}</a>
      <a href="#/bantuan" class="${tab === 'bantuan' ? 'on' : ''}">${icon('help', 22)}<span>Bantuan</span></a>
      <a href="${fabHref}">${icon('titration', 22)}<span>Lab</span></a>
    </nav>
  </div>`;

  app.querySelectorAll('[data-level]').forEach(b => (b.onclick = () => { level = b.dataset.level; save('level', level); renderHome(tab); }));
  app.querySelectorAll('[data-view]').forEach(b => (b.onclick = () => { viewMode = b.dataset.view; save('viewMode', viewMode); renderHome(tab); }));
  app.querySelectorAll('[data-setlevel]').forEach(a => a.addEventListener('click', () => { level = a.dataset.setlevel; save('level', level); }));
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
    renderHome(kind === 'riwayat' || kind === 'bantuan' ? kind : '');
  }
}

window.addEventListener('hashchange', route);
route();
