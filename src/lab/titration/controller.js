// Titration experiment: state, simulation loop and side panel.
// The bench itself is drawn by a view (2D SVG or 3D Three.js) with this interface:
//   setTitrant(look) setLabels({...}) setBuret(reading|null) setValve(mode) setFlask(volume, look)
//   setStream(on) setSwirl(on) emitDrop(onLand) focus('all'|'buret'|'flask') frame(dt) flushDrops() dispose()
import { SYSTEMS, INDICATORS, equivalenceVolume, indicatorEndpoint, theoreticalCurve, liquidLook } from '../../chem/titration.js';
import { LEVELS } from '../../levels.js';
import { Chart } from '../../ui/chart.js';
import { h, $, $$, fmt, parseNum, esc, toast, modal } from '../../ui/dom.js';
import { createView2D } from './view2d.js';
import { icon } from '../../ui/icons.js';
import { load, save, download } from '../store.js';

const DROP_ML = 0.05;
const FLOWS = {
  closed: { label: 'Tutup' },
  drop: { label: 'Tetes', interval: 0.8 },
  slow: { label: 'Pelan', interval: 0.2 },
  fast: { label: 'Deras', rate: 0.9 }, // mL/s, continuous stream
};
const READ_TOL = 0.02; // mL: acceptable buret reading error
const round2 = v => Math.round(v * 100) / 100;
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const sd = a => (a.length < 2 ? NaN : Math.sqrt(a.reduce((s, x) => s + (x - mean(a)) ** 2, 0) / (a.length - 1)));

export function mountTitration(root, { level, systemId, viewMode = '2d', onExit, onViewModeChange }) {
  const sys = SYSTEMS[systemId];
  const L = LEVELS[level];
  const storeKey = `titrasi:${level}:${systemId}`;

  root.innerHTML = layout(sys, L);
  const vp = $('.viewport', root);
  const chart = new Chart($('#chart', root));

  /* ---------------- state ---------------- */
  const saved = load(storeKey, null);
  const S = {
    an: null, C: 0, tit: null, indId: null,
    buret: { filled: false, reading: 0, display: null, anim: null },
    sample: null, trials: [],
    flow: 'closed', dropTimer: 0, inflight: 0,
    meterOn: L.meterDefault, theoryOn: false,
    flash: 0, swirl: 0, holdSwirl: false,
    cache: null, hudT: 0, chartDirty: true,
  };
  let view = null, disposed = false;

  function newSession(anId, keep) {
    S.an = sys.analytes.find(a => a.id === anId) || sys.analytes[0];
    S.tit = sys.titrant(S.an);
    const [lo, hi] = S.an.range;
    S.C = keep?.C ?? Math.round((lo + Math.random() * (hi - lo)) * (lo < 0.01 ? 1e6 : 1e4)) / (lo < 0.01 ? 1e6 : 1e4);
    S.indId = keep?.indId ?? S.an.def;
    S.trials = keep?.trials ?? [];
    S.sample = null;
    S.buret = { filled: false, reading: 0, display: null, anim: null };
    S.flow = 'closed';
    S.inflight = 0;
    persist();
  }
  function persist() {
    save(storeKey, { anId: S.an.id, C: S.C, indId: S.indId, trials: S.trials, updated: Date.now() });
  }

  newSession(saved?.anId ?? sys.analytes[0].id, saved);

  /* ---------------- chemistry helpers ---------------- */
  const ctx = (Vb = S.sample?.Vb ?? 0) => ({ C: S.C, Va: S.an.Va, Cb: S.tit.conc, Vb });
  const indOn = () => (sys.needsIndicator ? (S.sample?.indicator ? S.indId : null) : null);

  function recompute() {
    const s = S.sample;
    if (!s) { S.cache = null; return; }
    const sig = sys.signalAt(S.an, ctx());
    const T = sys.colorAt(S.an, ctx(), sig, indOn());
    S.cache = { sig, T };
  }
  function localT() {
    // colour of the titrant-rich zone where a drop lands
    const Veq = equivalenceVolume(sys, S.an, S.C, S.tit.conc);
    const c = ctx(S.sample.Vb + Veq + 10);
    return sys.colorAt(S.an, c, sys.signalAt(S.an, c), indOn());
  }

  /* ---------------- view ---------------- */
  const handlers = {
    fill: () => fillBuret(),
    sample: () => pipetSample(),
    indicator: () => addIndicator(),
    valve: () => setFlow(S.flow === 'closed' ? 'drop' : 'closed'),
    swirl: () => { S.swirl = Math.max(S.swirl, 1.6); },
    focus: t => setFocus(t),
  };

  async function createView(mode) {
    if (view) { view.flushDrops(); view.dispose(); view = null; }
    vp.innerHTML = '';
    vp.classList.toggle('is3d', mode === '3d');
    if (mode === '3d') {
      vp.innerHTML = '<div class="loading">Memuat tampilan 3D…</div>';
      try {
        const { createView3D } = await import('./view3d.js');
        if (disposed) return;
        vp.innerHTML = '';
        view = createView3D(vp, handlers);
      } catch (e) {
        console.error(e);
        toast('Tampilan 3D tidak dapat dimuat di perangkat ini. Kembali ke 2D.', 'warn');
        return createView('2d');
      }
    } else {
      view = createView2D(vp, handlers);
    }
    $$('[data-mode]', root).forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    pushAll();
  }

  function pushAll() {
    if (!view) return;
    const titLook = { rgb: S.tit.T.map((c, i) => c * [0.9, 0.95, 1][i]), opacity: S.tit.opacity ?? 0.32 };
    view.setTitrant(titLook);
    const ind = sys.needsIndicator ? INDICATORS[S.indId] : null;
    view.setLabels({
      titrant: [`${S.tit.formula}`, `${fmt(S.tit.conc, 4)} M`],
      titrantColor: titLook.rgb,
      sample: ['Sampel', `${S.an.formula} · ? M`],
      indicator: ind ? (sys.indicatorLabel ? 'Buffer+EBT' : ind.name.match(/\((.+)\)/)?.[1] || ind.name) : null,
      indicatorColor: ind ? ind.acidT.map((c, i) => Math.min(c, ind.baseT[i]) * 0.9) : null,
    });
    view.setBuret(S.buret.filled ? (S.buret.display ?? S.buret.reading) : null);
    view.setValve(S.flow);
    updateFlask();
  }

  function updateFlask() {
    if (!view) return;
    if (!S.sample) { view.setFlask(0, liquidLook([1, 1, 1])); return; }
    const T = S.cache?.T ?? [1, 1, 1];
    const LT = S.sample.localT ?? T;
    const f = Math.min(1, S.flash);
    const mixed = T.map((c, i) => Math.pow(c, 1 - f) * Math.pow(LT[i], f));
    view.setFlask(S.sample.volume ?? S.an.Va + S.sample.Vb, liquidLook(mixed));
  }

  function setFocus(t) {
    view?.focus(t);
    $$('[data-cam]', root).forEach(b => b.classList.toggle('on', b.dataset.cam === t));
  }

  /* ---------------- actions ---------------- */
  const midTrial = () => S.sample && !S.sample.ended && S.sample.start != null;

  function fillBuret() {
    if (midTrial()) return toast('Buret tidak boleh diisi ulang di tengah titrasi. Selesaikan dan catat volume akhir dulu.', 'warn');
    if (S.flow !== 'closed') setFlow('closed');
    const target = L.randomStart ? round2(Math.random() * 0.6) : 0;
    const from = S.buret.filled ? S.buret.reading : 52;
    S.buret.filled = true;
    S.buret.reading = target;
    S.buret.anim = { from, to: target, t: 0, dur: 1.3 };
    toast(`Buret diisi ${S.tit.formula} ${fmt(S.tit.conc, 4)} M${L.randomStart ? ' — permukaan cairan sedikit di bawah angka 0' : ' sampai tanda 0,00 mL'}.`);
    if (S.sample && S.sample.start == null && L.autoRead) S.sample.start = S.sample.startTrue = target;
    refreshPanel();
  }

  function pipetSample() {
    if (S.sample && !S.sample.ended && S.sample.Vb > 0) {
      modal({
        title: 'Buang sampel ini?',
        body: '<p>Titrasi pada erlenmeyer ini belum dicatat. Jika diganti, data titrasi ini hilang.</p>',
        actions: [{ label: 'Batal' }, { label: 'Buang & pipet baru', primary: true, onClick: () => { S.sample = null; pipetSample(); } }],
      });
      return;
    }
    if (S.flow !== 'closed') setFlow('closed');
    S.sample = {
      Vb: 0, indicator: !sys.needsIndicator, start: null, startTrue: null, ended: false,
      curve: [], volume: 0, filling: { t: 0, dur: 1.1 }, localT: null,
    };
    S.flash = 0;
    if (S.buret.filled && L.autoRead) S.sample.start = S.sample.startTrue = S.buret.reading;
    recompute();
    S.sample.curve.push([0, S.cache.sig]);
    S.sample.localT = localT();
    S.chartDirty = true;
    toast(`${fmt(S.an.Va, 2)} mL sampel dipipet ke erlenmeyer bersih.`);
    refreshPanel();
  }

  function addIndicator() {
    if (!sys.needsIndicator) return toast('Permanganometri tidak memerlukan indikator: KMnO₄ adalah autoindikator.');
    if (!S.sample) return toast('Pipet sampel ke erlenmeyer terlebih dahulu.', 'warn');
    if (S.sample.indicator) return toast('Indikator sudah ditambahkan.');
    S.sample.indicator = true;
    recompute();
    S.sample.localT = localT();
    updateFlask();
    toast(`${sys.indicatorLabel || INDICATORS[S.indId].name} ditambahkan (3 tetes).`);
    refreshPanel();
  }

  function setFlow(mode) {
    if (mode !== 'closed') {
      if (!S.buret.filled) return toast('Buret masih kosong. Klik botol titran untuk mengisi buret.', 'warn');
      if (!S.sample) return toast('Belum ada sampel di erlenmeyer.', 'warn');
      if (S.sample.ended) return toast('Titrasi ini sudah dicatat. Pipet sampel baru untuk ulangan berikutnya.', 'warn');
      if (S.sample.filling) return toast('Tunggu, sampel sedang dipipet ke erlenmeyer.', 'info', 2000);
      if (S.sample.start == null) {
        if (L.autoRead) S.sample.start = S.sample.startTrue = S.buret.reading;
        else { toast('Catat dulu volume awal buret sebelum membuka keran.', 'warn'); return askReading('start'); }
      }
      if (sys.needsIndicator && !S.sample.indicator && !S.warnedNoInd) {
        S.warnedNoInd = true;
        toast('Indikator belum ditambahkan. Tanpa indikator, titik akhir tidak terlihat.', 'warn');
      }
    }
    S.flow = mode;
    S.dropTimer = mode === 'closed' ? 0 : FLOWS[mode].interval ?? 0;
    view?.setValve(mode);
    view?.setStream(mode === 'fast');
    $$('[data-flow]', root).forEach(b => {
      b.classList.toggle('on', b.dataset.flow === mode);
      b.setAttribute('aria-pressed', String(b.dataset.flow === mode));
    });
    refreshPanel();
  }

  function canDispense(v) {
    if (S.buret.reading + v > 50 + 1e-9) {
      setFlow('closed');
      toast('Titran di buret hampir habis. Catat volume akhir, lalu isi ulang buret.', 'warn');
      return false;
    }
    return true;
  }

  function releaseDrop(vol = DROP_ML) {
    if (!canDispense(vol)) return;
    S.buret.reading += vol;
    S.inflight += vol;
    view.emitDrop(() => { S.inflight -= vol; addTitrant(vol, 0.45); });
  }

  function halfDrop() {
    if (S.flow !== 'closed') setFlow('closed');
    if (!S.sample || S.sample.ended || S.sample.start == null || !S.buret.filled) return setFlow('drop');
    if (!canDispense(DROP_ML / 2)) return;
    S.buret.reading += DROP_ML / 2;
    addTitrant(DROP_ML / 2, 0.3);
    S.swirl = Math.max(S.swirl, 0.8);
    toast('½ tetes disentuhkan ke dinding labu dan dibilas akuades.', 'info', 2200);
  }

  function singleDrop() {
    if (S.flow !== 'closed') setFlow('closed');
    if (!S.sample || S.sample.ended || !S.buret.filled) return setFlow('drop'); // shows the right warning
    if (S.sample.start == null) {
      if (L.autoRead) S.sample.start = S.sample.startTrue = S.buret.reading;
      else return setFlow('drop');
    }
    releaseDrop();
  }

  function addTitrant(v, flashAdd) {
    const s = S.sample;
    if (!s) return;
    s.Vb += v;
    S.flash = Math.min(1, S.flash + flashAdd);
    recompute();
    const last = s.curve[s.curve.length - 1];
    if (!last || s.Vb - last[0] >= 0.045) s.curve.push([s.Vb, S.cache.sig]);
    S.chartDirty = true;
  }

  /* ---------------- buret reading ---------------- */
  function askReading(kind) {
    const s = S.sample;
    if (!s) return toast('Belum ada sampel.', 'warn');
    if (!S.buret.filled) return toast('Buret masih kosong.', 'warn');
    if (kind === 'end') {
      if (s.start == null) return toast('Volume awal belum dicatat.', 'warn');
      if (s.Vb + S.inflight <= 0) return toast('Belum ada titran yang ditambahkan.', 'warn');
      if (S.flow !== 'closed') setFlow('closed');
      view?.flushDrops();
    }
    const trueR = round2(S.buret.reading);
    const commit = value => {
      const diff = Math.abs(value - S.buret.reading);
      if (!L.autoRead && diff > READ_TOL + 1e-9) {
        toast(`Pembacaan ${fmt(value)} mL kurang tepat. Skala sebenarnya ${fmt(trueR)} mL. Baca bagian bawah meniskus dengan mata sejajar.`, 'warn', 7000);
      }
      if (kind === 'start') { s.start = value; s.startTrue = S.buret.reading; }
      else recordTrial(value);
      refreshPanel();
    };
    if (L.autoRead) return commit(trueR);

    setFocus('buret');
    const body = h(`<div>
      <p>Perhatikan lup di samping buret. Baca <b>bagian bawah meniskus</b> dengan mata sejajar,
      sampai 2 angka di belakang koma (ketelitian ±0,01 mL).</p>
      ${systemId === 'redoks' ? '<p class="muted">Pada praktikum nyata, larutan KMnO₄ yang pekat dibaca pada bagian atas meniskus. Di simulasi ini, pembacaan memakai bagian bawah.</p>' : ''}
      <label class="field"><span>Volume ${kind === 'start' ? 'awal' : 'akhir'} buret (mL)</span>
      <input type="text" inputmode="decimal" placeholder="contoh: 0,35" autocomplete="off"></label></div>`);
    const input = $('input', body);
    const m = modal({
      title: kind === 'start' ? 'Catat volume awal buret' : 'Catat volume akhir buret',
      body,
      actions: [
        { label: 'Batal' },
        {
          label: 'Simpan', primary: true, onClick: () => {
            const v = parseNum(input.value);
            if (!Number.isFinite(v) || v < 0 || v > 50) { input.classList.add('bad'); input.focus(); return false; }
            commit(round2(v));
          },
        },
      ],
    });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') $('.btn-primary', m.el).click(); });
  }

  function recordTrial(end) {
    const s = S.sample;
    const dV = round2(end - s.start);
    const ratio = sys.ratio(S.an);
    const ep = indicatorEndpoint(sys, S.an, sys.needsIndicator ? S.indId : null, S.C, S.tit.conc);
    const trial = {
      no: S.trials.length + 1,
      start: s.start, end, dV,
      C: (ratio * S.tit.conc * dV) / S.an.Va,
      VbTrue: s.Vb, Vend: ep.V, Veq: ep.Veq, indErr: ep.errPct,
      indId: sys.needsIndicator ? S.indId : null, indicatorAdded: s.indicator,
      userC: null, userOk: null,
    };
    S.trials.push(trial);
    s.ended = true;
    persist();
    S.chartDirty = true;
    if (L.immediateFeedback) toast(trialFeedback(trial, true), feedbackType(trial), 9000);
    else toast(`Ulangan ${trial.no} dicatat: V titran = ${fmt(dV)} mL.`, 'ok');
  }

  function trialFeedback(t, withCalc) {
    const notes = [];
    if (withCalc) notes.push(`V titran = ${fmt(t.dV)} mL → C = ${fmt(t.C, 4)} M.`);
    if (sys.needsIndicator && !t.indicatorAdded) notes.push('Indikator lupa ditambahkan, jadi titik akhir tidak dapat diamati.');
    const over = t.VbTrue - t.Vend;
    if (over > 0.15) notes.push(`Titrasi <b>kelewatan</b> sekitar ${fmt(over)} mL: warna terlalu pekat. Mendekati titik akhir, tambahkan titran tetes demi tetes.`);
    else if (over < -0.1) notes.push(`Titrasi <b>dihentikan terlalu cepat</b> (kurang ±${fmt(-over)} mL). Pastikan warna bertahan ±30 detik setelah digoyang.`);
    else notes.push('Titik akhir <b>tepat</b>.');
    if (t.indId && Math.abs(t.indErr) > 1) notes.push(`Catatan: indikator ${INDICATORS[t.indId].name} kurang sesuai untuk titrasi ini (galat indikator ${fmt(t.indErr, 1)}%).`);
    return notes.join(' ');
  }
  const feedbackType = t => (Math.abs(t.VbTrue - t.Vend) <= 0.15 && (!t.indId || Math.abs(t.indErr) <= 1) ? 'ok' : 'warn');

  /* ---------------- panel ---------------- */
  function steps() {
    const s = S.sample;
    const n = S.trials.length;
    const target = level === 'smk' ? 2 : 3;
    return [
      { done: S.buret.filled, text: `Isi buret dengan ${S.tit.formula} ${fmt(S.tit.conc, 4)} M`, act: ['fill', 'Isi buret'] },
      { done: !!s && !s.ended, text: `Pipet ${fmt(S.an.Va, 2)} mL sampel ke erlenmeyer`, act: ['sample', s?.ended ? 'Sampel baru' : 'Pipet sampel'] },
      sys.needsIndicator
        ? { done: !!s && s.indicator && !s.ended, text: `Tambahkan ${sys.indicatorLabel || 'indikator ' + INDICATORS[S.indId].name}`, act: ['indicator', 'Tambahkan'] }
        : { done: !!s && !s.ended, text: 'Tidak perlu indikator (KMnO₄ autoindikator)' },
      { done: !!s && s.start != null && !s.ended, text: 'Catat volume awal buret', act: L.autoRead ? null : ['start', 'Baca buret'] , auto: L.autoRead },
      { done: !!s && s.Vb > 0 && !s.ended, text: 'Titrasi sampai titik akhir (goyang labu terus)' },
      { done: !!s && s.ended, text: 'Catat volume akhir buret', act: ['end', 'Catat titik akhir'] },
      { done: n >= target, text: `Ulangi sampai ${target} kali (${level === 'smk' ? 'duplo' : 'triplo'}): ${n}/${target}` },
    ];
  }

  function refreshPanel() {
    const list = $('#steps', root);
    const st = steps();
    const cur = st.findIndex(x => !x.done);
    list.innerHTML = st.map((x, i) => `<li class="${x.done ? 'done' : i === cur ? 'cur' : ''}">
        <span class="chk">${x.done ? '✓' : i + 1}</span><span class="txt">${x.text}${x.auto ? ' <em class="muted">(otomatis)</em>' : ''}</span>
        ${x.act && (i === cur || (x.act[0] === 'end' && S.sample && !S.sample.ended && S.sample.Vb > 0) || (x.act[0] === 'sample' && S.sample?.ended))
          ? `<button class="btn btn-sm btn-primary" data-act="${x.act[0]}">${x.act[1]}</button>` : ''}
      </li>`).join('');

    // settings lock
    const locked = !!S.sample && !S.sample.ended && (S.sample.indicator && sys.needsIndicator);
    const indSel = $('#indSel', root);
    if (indSel) indSel.disabled = locked;
    $('#hint', root).innerHTML = sys.endpointHint(S.an, sys.needsIndicator ? S.indId : null);
    $('#theory', root).innerHTML = `<p class="rx">${sys.reaction(S.an)}</p>${sys.theory(S.an)}
      <p><b>Rumus:</b> C<sub>sampel</sub> = ${sys.ratio(S.an) !== 1 ? sys.ratio(S.an) + ' × ' : ''}M<sub>titran</sub> × V<sub>titran</sub> / V<sub>sampel</sub></p>`;
    renderData();
    S.chartDirty = true;
  }

  function renderData() {
    const T = S.trials;
    const tbl = $('#data', root);
    if (!T.length) { tbl.innerHTML = '<p class="muted">Belum ada data. Selesaikan satu titrasi lalu catat volume akhir.</p>'; return; }
    const showC = L.calc !== 'input';
    let html = `<div class="table-wrap"><table><thead><tr><th>#</th><th>V awal</th><th>V akhir</th><th>V titran</th><th>C sampel (M)</th></tr></thead><tbody>`;
    for (const [i, t] of T.entries()) {
      let cCell;
      if (showC) cCell = fmt(t.C, 4);
      else {
        const mark = t.userOk == null ? '' : t.userOk ? '<span class="ok">✓</span>' : '<span class="bad">✗</span>';
        cCell = `<span class="cin"><input data-cin="${i}" inputmode="decimal" placeholder="hitung…" value="${t.userC != null ? fmt(t.userC, 4) : ''}">${mark}</span>`;
      }
      html += `<tr><td>${t.no}</td><td>${fmt(t.start)}</td><td>${fmt(t.end)}</td><td><b>${fmt(t.dV)}</b></td><td>${cCell}</td></tr>`;
    }
    html += '</tbody></table></div>';
    if (L.calc === 'input') html += '<button class="btn btn-sm" data-act="checkC">Periksa perhitungan</button>';

    const Cs = L.calc === 'input' ? T.filter(t => t.userOk).map(t => t.userC) : T.map(t => t.C);
    if (Cs.length) {
      const m = mean(Cs), s = sd(Cs);
      html += `<div class="stats"><div><span>Rata-rata C</span><b>${fmt(m, 4)} M</b></div>`;
      html += `<div><span>Setara</span><b>${sys.report(S.an, m)}</b></div>`;
      if (Cs.length >= 2 && level !== 'smk') {
        html += `<div><span>SD</span><b>${fmt(s, 5)} M</b></div><div><span>%RSD</span><b>${fmt((s / m) * 100, 2)}%</b></div>`;
      }
      if (level === 'analis' && T.length >= 2) {
        const dVs = T.map(t => t.dV), range = Math.max(...dVs) - Math.min(...dVs);
        html += `<div><span>Rentang V titran</span><b class="${range <= 0.1 + 1e-9 ? 'ok' : 'bad'}">${fmt(range)} mL ${range <= 0.1 + 1e-9 ? '(≤ 0,10 ✓)' : '(> 0,10: ulangi)'}</b></div>`;
      }
      html += '</div>';
    }
    html += `<div class="row-btns"><button class="btn btn-primary" data-act="evaluate">Evaluasi hasil</button>
      <button class="btn" data-act="csv">Unduh CSV</button></div>`;
    tbl.innerHTML = html;
  }

  function checkCalc() {
    let any = false;
    for (const inp of $$('[data-cin]', root)) {
      const t = S.trials[+inp.dataset.cin];
      const v = parseNum(inp.value);
      if (!Number.isFinite(v)) continue;
      any = true;
      const expect = (sys.ratio(S.an) * S.tit.conc * t.dV) / S.an.Va;
      t.userC = v;
      t.userOk = Math.abs(v - expect) / expect <= 0.005;
    }
    if (!any) return toast('Isi dulu kolom C sampel dengan hasil perhitungan Anda.', 'warn');
    persist();
    renderData();
    const bad = S.trials.filter(t => t.userOk === false).length;
    toast(bad ? `${bad} perhitungan belum tepat. Ingat: C = ${sys.ratio(S.an) !== 1 ? sys.ratio(S.an) + ' × ' : ''}M titran × V titran / V sampel.` : 'Semua perhitungan benar ✓', bad ? 'warn' : 'ok', 7000);
  }

  function evaluate() {
    const T = S.trials;
    if (!T.length) return;
    const Cs = T.map(t => t.C);
    const m = mean(Cs), s = sd(Cs);
    const errPct = ((m - S.C) / S.C) * 100;
    const rows = T.map(t => `<tr><td>${t.no}</td><td>${fmt(t.dV)}</td><td>${fmt(t.Vend)}</td><td>${fmt(t.C, 4)}</td>
      <td class="${Math.abs((t.C - S.C) / S.C) <= 0.01 ? 'ok' : 'bad'}">${fmt(((t.C - S.C) / S.C) * 100, 2)}%</td></tr>`).join('');
    const grade = Math.abs(errPct) <= 0.5 ? ['Sangat baik', 'ok'] : Math.abs(errPct) <= 1.5 ? ['Baik', 'ok'] : Math.abs(errPct) <= 3 ? ['Cukup', 'warn'] : ['Perlu diulang', 'bad'];
    modal({
      title: 'Evaluasi hasil praktikum',
      body: `<div class="eval">
        <div class="stats">
          <div><span>Konsentrasi sebenarnya</span><b>${fmt(S.C, S.C < 0.01 ? 5 : 4)} M</b></div>
          <div><span>Hasil Anda (rata-rata)</span><b>${fmt(m, S.C < 0.01 ? 5 : 4)} M</b></div>
          <div><span>Akurasi (galat relatif)</span><b class="${grade[1]}">${fmt(errPct, 2)}% (${grade[0]})</b></div>
          ${T.length >= 2 ? `<div><span>Presisi (%RSD)</span><b>${fmt((s / m) * 100, 2)}%</b></div>` : ''}
          <div><span>Setara</span><b>${sys.report(S.an, m)}</b></div>
        </div>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>V titran</th><th>V titik akhir ideal</th><th>C (M)</th><th>Galat</th></tr></thead><tbody>${rows}</tbody></table></div>
        <h4>Catatan per ulangan</h4><ul>${T.map(t => `<li><b>#${t.no}</b>: ${trialFeedback(t, false)}</li>`).join('')}</ul>
      </div>`,
    });
  }

  function showHelp() {
    modal({
      title: 'Bantuan',
      body: `<table class="keys"><tbody>
        <tr><td><kbd>Spasi</kbd></td><td>Tambah 1 tetes titran</td></tr>
        <tr><td><kbd>0</kbd> <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></td><td>Keran: tutup, tetes, pelan, deras</td></tr>
        <tr><td>tahan <kbd>G</kbd></td><td>Goyang erlenmeyer</td></tr>
        <tr><td><kbd>B</kbd> / <kbd>V</kbd></td><td>Perbesar buret / tampilan umum</td></tr>
      </tbody></table>
      <p>Alat di meja bisa diklik langsung: botol titran untuk mengisi buret, botol sampel untuk memipet, botol indikator,
      keran buret, dan erlenmeyer untuk menggoyang. Di tampilan 3D, seret untuk memutar dan gulir untuk zoom.</p>
      <p class="muted">Data tersimpan di browser perangkat ini dan bisa diunduh sebagai CSV.</p>`,
    });
  }

  function exportCSV() {
    if (!S.trials.length) return toast('Belum ada data untuk diunduh.', 'warn');
    const head = ['ulangan', 'v_awal_mL', 'v_akhir_mL', 'v_titran_mL', 'C_sampel_M', 'C_input_M', 'indikator'];
    const lines = [
      `# ${sys.title} — ${S.an.name} (${S.an.formula}); titran ${S.tit.formula} ${S.tit.conc} M; V sampel ${S.an.Va} mL; tingkat ${L.name}`,
      head.join(';'),
      ...S.trials.map(t => [t.no, t.start, t.end, t.dV, t.C.toFixed(5), t.userC ?? '', t.indId ? INDICATORS[t.indId].name : '-'].join(';').replace(/\./g, ',')),
    ];
    download(`titrasi-${systemId}-${S.an.id}-${new Date().toISOString().slice(0, 10)}.csv`, lines.join('\n'));
  }

  function resetSession(anId = S.an.id) {
    const go = () => { setFlow('closed'); view?.flushDrops(); newSession(anId); S.cache = null; pushAll(); refreshPanel(); };
    if (!S.trials.length) return go();
    modal({
      title: 'Mulai sesi baru?',
      body: '<p>Data ulangan sesi ini akan dihapus dan sampel baru dengan konsentrasi berbeda disiapkan. Unduh CSV dulu jika perlu.</p>',
      actions: [{ label: 'Batal', onClick: () => { $('#anSel', root).value = S.an.id; } }, { label: 'Mulai baru', primary: true, onClick: go }],
    });
  }

  /* ---------------- panel wiring ---------------- */
  function buildSettings() {
    const box = $('#settings', root);
    box.innerHTML = `
      <label class="field"><span>Sampel</span><select id="anSel">${sys.analytes.map(a => `<option value="${a.id}">${a.name} (${a.formula})</option>`).join('')}</select></label>
      ${sys.needsIndicator && !sys.indicatorLabel ? `<label class="field"><span>Indikator</span><select id="indSel">${S.an.indicators.map(i => `<option value="${i}">${INDICATORS[i].name} (pH ${fmt(INDICATORS[i].range[0], 1)}–${fmt(INDICATORS[i].range[1], 1)})</option>`).join('')}</select></label>` : ''}
      <label class="switch"><input type="checkbox" id="meterTgl" ${S.meterOn ? 'checked' : ''}><span>${sys.signal.meter} &amp; grafik</span></label>
      ${L.theoryCurve ? `<label class="switch"><input type="checkbox" id="theoryTgl" ${S.theoryOn ? 'checked' : ''}><span>Tampilkan kurva teoritis</span></label>` : ''}`;
    $('#anSel', box).value = S.an.id;
    $('#anSel', box).onchange = e => resetSession(e.target.value);
    const indSel = $('#indSel', box);
    if (indSel) {
      indSel.value = S.indId;
      indSel.onchange = e => { S.indId = e.target.value; persist(); recompute(); if (S.sample) S.sample.localT = localT(); pushAll(); refreshPanel(); };
    }
    $('#meterTgl', box).onchange = e => { S.meterOn = e.target.checked; root.classList.toggle('meter-off', !S.meterOn); S.chartDirty = true; };
    const th = $('#theoryTgl', box);
    if (th) th.onchange = e => { S.theoryOn = e.target.checked; S.chartDirty = true; };
    root.classList.toggle('meter-off', !S.meterOn);
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('[data-act],[data-flow],[data-cam],[data-mode],[data-back]');
    if (!b) return;
    if (b.dataset.back != null) return onExit();
    if (b.dataset.flow) return setFlow(b.dataset.flow);
    if (b.dataset.cam) return setFocus(b.dataset.cam);
    if (b.dataset.mode) { onViewModeChange?.(b.dataset.mode); return createView(b.dataset.mode); }
    ({
      fill: fillBuret, sample: pipetSample, indicator: addIndicator,
      start: () => askReading('start'), end: () => askReading('end'),
      drop1: singleDrop, half: halfDrop, swirl: handlers.swirl,
      checkC: checkCalc, evaluate, csv: exportCSV, reset: () => resetSession(), help: showHelp,
    })[b.dataset.act]?.();
  });

  function onKey(e) {
    if (e.target.closest('input,select,textarea') || document.querySelector('.modal-backdrop')) return;
    const k = e.key.toLowerCase();
    if (e.type === 'keyup') { if (k === 'g') S.holdSwirl = false; return; }
    if (e.repeat && k !== 'g') return;
    if (k === ' ') { e.preventDefault(); singleDrop(); }
    else if (k === '0') setFlow('closed');
    else if (k === '1') setFlow('drop');
    else if (k === '2') setFlow('slow');
    else if (k === '3') setFlow('fast');
    else if (k === 'g') S.holdSwirl = true;
    else if (k === 'b') setFocus('buret');
    else if (k === 'v') setFocus('all');
  }
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKey);

  /* ---------------- loop ---------------- */
  let last = performance.now(), raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!view) return;
    step(dt);
    view.frame(dt);
  }

  function step(dt) {
    // buret fill animation
    const a = S.buret.anim;
    if (a) {
      a.t += dt / a.dur;
      const k = a.t >= 1 ? 1 : 1 - (1 - a.t) ** 3;
      S.buret.display = a.from + (a.to - a.from) * k;
      if (a.t >= 1) { S.buret.anim = null; S.buret.display = null; }
    }
    if (S.buret.filled) view.setBuret(S.buret.display ?? S.buret.reading);

    // sample pipetting animation
    const s = S.sample;
    if (s?.filling) {
      s.filling.t += dt / s.filling.dur;
      s.volume = S.an.Va * Math.min(1, s.filling.t);
      if (s.filling.t >= 1) { s.filling = null; s.volume = null; }
    }

    // flow
    if (S.flow === 'fast') {
      const dv = FLOWS.fast.rate * dt;
      if (canDispense(dv)) { S.buret.reading += dv; addTitrant(dv, 0); S.flash = Math.max(S.flash, 0.85); }
    } else if (S.flow !== 'closed') {
      S.dropTimer += dt;
      const iv = FLOWS[S.flow].interval;
      while (S.dropTimer >= iv && S.flow !== 'closed') { S.dropTimer -= iv; releaseDrop(); }
    }

    // mixing: local colour fades, slower near the end point and faster while swirling
    const swirling = S.holdSwirl || S.swirl > 0;
    if (S.swirl > 0) S.swirl = Math.max(0, S.swirl - dt);
    view.setSwirl(swirling);
    if (S.flash > 0.001 && s) {
      const ep = indicatorEndpoint(sys, S.an, sys.needsIndicator ? S.indId : null, S.C, S.tit.conc);
      const prox = Math.min(1, Math.abs(s.Vb - ep.V) / 1.5);
      const k = (swirling ? 4.5 : 0.7) * (0.12 + 0.88 * prox);
      S.flash *= Math.exp(-k * dt);
    } else S.flash = 0;
    updateFlask();

    // HUD (10 Hz)
    S.hudT += dt;
    if (S.hudT > 0.1) {
      S.hudT = 0;
      const vol = s ? s.Vb + S.inflight : 0;
      $('#hudVol', root).textContent = L.showVolume ? (s ? `${fmt(vol)} mL` : '—') : 'baca buret';
      const sig = sys.signal;
      $('#hudSig', root).textContent = s && S.cache ? `${fmt(S.cache.sig, sig.dec)}${sig.unit ? ' ' + sig.unit : ''}` : '—';
      if (S.chartDirty) { S.chartDirty = false; drawChart(); }
    }
  }

  function drawChart() {
    if (!S.meterOn) return;
    const s = S.sample;
    const Vb = s?.Vb ?? 0;
    const sig = sys.signal;
    let xMax = Math.min(50, Math.max(10, Math.ceil((Vb + 5) / 5) * 5));
    const series = [];
    const vlines = [];
    if (S.theoryOn) {
      const ep = indicatorEndpoint(sys, S.an, sys.needsIndicator ? S.indId : null, S.C, S.tit.conc);
      xMax = Math.min(50, Math.max(xMax, Math.ceil((ep.Veq * 1.5) / 5) * 5));
      series.push({ points: theoreticalCurve(sys, S.an, S.C, S.tit.conc, xMax), color: '#b9c6cd', width: 2, dash: [5, 4] });
      vlines.push({ x: ep.Veq, color: '#6b2fb3', label: 'TE' });
      if (sys.needsIndicator && Math.abs(ep.V - ep.Veq) > 0.05) vlines.push({ x: ep.V, color: '#b06a9c', label: 'TA' });
    }
    if (s) series.push({ points: s.curve, color: '#7656b8', width: 2.4, dot: true });
    chart.draw({ xMax, yMin: sig.min, yMax: sig.max, xLabel: `Volume ${S.tit.formula} (mL)`, yLabel: sig.label + (sig.unit ? ` (${sig.unit})` : ''), series, vlines });
  }

  /* ---------------- start ---------------- */
  buildSettings();
  $('#halfBtn', root).hidden = !L.halfDrop;
  createView(viewMode);
  refreshPanel();
  raf = requestAnimationFrame(frame);
  const ro = new ResizeObserver(() => { S.chartDirty = true; });
  ro.observe($('#chart', root));

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('keyup', onKey);
      view?.dispose();
      root.innerHTML = '';
    },
  };
}

const FLOW_ICON = { closed: 'closed', drop: 'drop', slow: 'slow', fast: 'fast' };
const FLOW_KEY = { closed: '0', drop: '1', slow: '2', fast: '3' };

function tool(attr, ic, label, title, extra = '') {
  return `<button class="tool" ${attr} title="${esc(title)}" ${extra}>${icon(ic)}<span>${esc(label)}</span></button>`;
}

function layout(sys, L) {
  const ind = sys.needsIndicator;
  return `
  <div class="exp">
    <header class="tb-top">
      <button class="tbtn" data-back title="Kembali ke daftar praktikum">${icon('back')}<span>Menu</span></button>
      <span class="tb-sep"></span>
      <div class="tb-title">${esc(sys.title)}<span class="tag">${esc(L.name)}</span></div>
      <div class="tb-group" role="group" aria-label="Mode tampilan">
        <button class="tbtn" data-mode="2d" title="Tampilan 2D">${icon('view2d')}<span>2D</span></button>
        <button class="tbtn" data-mode="3d" title="Tampilan 3D">${icon('view3d')}<span>3D</span></button>
      </div>
      <span class="tb-sep"></span>
      <div class="tb-group" role="group" aria-label="Fokus">
        <button class="tbtn on" data-cam="all" title="Tampilan umum (V)">${icon('scene')}<span>Umum</span></button>
        <button class="tbtn" data-cam="buret" title="Perbesar buret (B)">${icon('buret')}<span>Buret</span></button>
        <button class="tbtn" data-cam="flask" title="Perbesar erlenmeyer">${icon('flask')}<span>Labu</span></button>
      </div>
      <span class="tb-sep"></span>
      <button class="tbtn icon-only" data-act="csv" title="Unduh data (CSV)">${icon('download')}</button>
      <button class="tbtn icon-only" data-act="reset" title="Mulai sesi baru">${icon('reset')}</button>
      <button class="tbtn icon-only" data-act="help" title="Bantuan & pintasan">${icon('help')}</button>
    </header>
    <div class="exp-body">
      <nav class="tb-left" aria-label="Alat praktikum">
        ${tool('data-act="fill"', 'fill', 'Isi buret', 'Isi buret dengan titran')}
        ${tool('data-act="sample"', 'pipette', 'Pipet', 'Pipet sampel ke erlenmeyer')}
        ${ind ? tool('data-act="indicator"', 'indicator', 'Indikator', 'Tambahkan indikator') : ''}
        <span class="tl-sep"></span>
        ${Object.entries(FLOWS).map(([k, f]) => tool(`data-flow="${k}"`, FLOW_ICON[k], f.label, `Keran: ${f.label} (${FLOW_KEY[k]})`, k === 'closed' ? 'aria-pressed="true"' : '')).join('')}
        <span class="tl-sep"></span>
        ${tool('data-act="drop1"', 'one', '1 tetes', 'Tambah 1 tetes (Spasi)')}
        ${tool('data-act="half" id="halfBtn"', 'half', '½ tetes', 'Tambah ½ tetes (dibilas ke dinding labu)')}
        ${tool('data-act="swirl"', 'swirl', 'Goyang', 'Goyang erlenmeyer (tahan G)')}
        <span class="tl-sep"></span>
        ${L.autoRead ? '' : tool('data-act="start"', 'read', 'V awal', 'Baca dan catat volume awal buret')}
        ${tool('data-act="end"', 'record', 'V akhir', 'Catat titik akhir (volume akhir buret)')}
      </nav>
      <section class="stage">
        <div class="viewport"></div>
        <div class="readout">
          <div><span>Titran keluar</span><b id="hudVol">—</b></div>
          <div class="meter"><span>${esc(sys.signal.meter)}</span><b id="hudSig">—</b></div>
        </div>
        <div class="statusbar" id="hint"></div>
      </section>
      <aside class="panel">
        <section class="psec"><header>Pengaturan</header><div class="psec-body" id="settings"></div></section>
        <section class="psec"><header>Langkah kerja</header><div class="psec-body"><ol id="steps" class="steps"></ol></div></section>
        <section class="psec meter-card"><header>Kurva titrasi</header><div class="psec-body"><canvas id="chart"></canvas></div></section>
        <section class="psec"><header>Data pengamatan</header><div class="psec-body" id="data"></div></section>
        <details class="psec"><summary>Teori singkat</summary><div class="psec-body theory" id="theory"></div></details>
      </aside>
    </div>
  </div>`;
}
