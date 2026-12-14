// Equilibrium models for the titration modules.
// Concentrations in mol/L, volumes in mL. ctx = { C, Va, Cb, Vb }:
//   C  = analyte concentration (true value), Va = sample volume,
//   Cb = titrant concentration,              Vb = titrant volume added.
//
// Colours are modelled as *transmission* (r, g, b in 0..1, 1 = no absorption).
// Absorbances add (Beer–Lambert), so mixtures multiply: T = T1^x1 * T2^x2.

export const KW = 1e-14;
const log10 = Math.log10;
const WHITE = [1, 1, 1];

const powT = (T, e) => T.map(c => Math.pow(c, e));
const mulT = (a, b) => a.map((c, i) => c * b[i]);

/** Solve a charge balance for pH. `balance(h)` = (positive − negative charge); it decreases as pH rises. */
export function solvePH(balance) {
  let lo = -1, hi = 15;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (balance(10 ** -mid) > 0) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export const INDICATORS = {
  pp:  { id: 'pp',  name: 'Fenolftalein (PP)',      pK: 9.3, range: [8.2, 10.0], acidName: 'tak berwarna', baseName: 'merah muda',   acidT: [1, 1, 1],          baseT: [0.95, 0.22, 0.62] },
  mo:  { id: 'mo',  name: 'Metil jingga (MO)',      pK: 3.7, range: [3.1, 4.4],  acidName: 'merah',        baseName: 'kuning-jingga', acidT: [0.95, 0.22, 0.2],  baseT: [0.99, 0.78, 0.28] },
  mr:  { id: 'mr',  name: 'Metil merah (MM)',       pK: 5.0, range: [4.4, 6.2],  acidName: 'merah',        baseName: 'kuning',       acidT: [0.93, 0.18, 0.3],  baseT: [0.99, 0.9, 0.3] },
  btb: { id: 'btb', name: 'Bromtimol biru (BTB)',   pK: 7.1, range: [6.0, 7.6],  acidName: 'kuning',       baseName: 'biru',         acidT: [0.98, 0.9, 0.22],  baseT: [0.2, 0.42, 0.92] },
  // EBT: "acid" = bound to metal (MIn, wine red), "base" = free indicator at pH 10 (blue).
  // pK here is log K'(MgIn) at pH 10: the colour switches when pM passes it.
  ebt: { id: 'ebt', name: 'Eriokrom Hitam T (EBT)', pK: 5.4, range: [4.4, 6.4],  acidName: 'merah anggur', baseName: 'biru',         acidT: [0.72, 0.18, 0.42], baseT: [0.25, 0.42, 0.88] },
};

/** Transmission colour of an indicator when a fraction `fBase` is in its "base" form. */
export function indicatorT(ind, fBase) {
  return mulT(powT(ind.acidT, 1 - fBase), powT(ind.baseT, fBase));
}

/* ------------------------------------------------------------------ */
/* Acid–base                                                           */
/* ------------------------------------------------------------------ */
const AB_TITRANTS = {
  naoh: { formula: 'NaOH', name: 'Natrium hidroksida', conc: 0.1, T: WHITE },
  hcl:  { formula: 'HCl',  name: 'Asam klorida',       conc: 0.1, T: WHITE },
};

function acidBasePH(an, { C, Va, Cb, Vb }) {
  const Vt = Va + Vb;
  const ca = (C * Va) / Vt;  // analyte, total
  const ct = (Cb * Vb) / Vt; // titrant, total
  if (an.kind === 'acid') {
    // H+ + Na+ = OH- + A-
    return solvePH(h => h + ct - KW / h - (an.Ka === Infinity ? ca : (ca * an.Ka) / (an.Ka + h)));
  }
  // base analyte titrated with HCl:  H+ + BH+ (or Na+) = OH- + Cl-
  if (an.Kb === Infinity) return solvePH(h => h + ca - KW / h - ct);
  const KaBH = KW / an.Kb;
  return solvePH(h => h + (ca * h) / (h + KaBH) - KW / h - ct);
}

const acidBase = {
  id: 'asam-basa',
  title: 'Titrasi Asam-Basa',
  short: 'Alkalimetri & asidimetri',
  signal: { label: 'pH', meter: 'pH meter', unit: '', min: 0, max: 14, dec: 2 },
  analytes: [
    { id: 'hcl',     name: 'Asam klorida',         formula: 'HCl',      kind: 'acid', Ka: Infinity, titrant: 'naoh', range: [0.08, 0.12], Va: 25, M: 36.46, indicators: ['pp', 'mo', 'mr', 'btb'], def: 'pp' },
    { id: 'ch3cooh', name: 'Asam asetat (cuka)',   formula: 'CH₃COOH',  kind: 'acid', Ka: 1.75e-5,  titrant: 'naoh', range: [0.08, 0.12], Va: 25, M: 60.05, indicators: ['pp', 'mo', 'mr', 'btb'], def: 'pp' },
    { id: 'naoh',    name: 'Natrium hidroksida',   formula: 'NaOH',     kind: 'base', Kb: Infinity, titrant: 'hcl',  range: [0.08, 0.12], Va: 25, M: 40.0,  indicators: ['pp', 'mo', 'mr', 'btb'], def: 'mr' },
    { id: 'nh3',     name: 'Amonia',               formula: 'NH₃',      kind: 'base', Kb: 1.8e-5,   titrant: 'hcl',  range: [0.08, 0.12], Va: 25, M: 17.03, indicators: ['pp', 'mo', 'mr', 'btb'], def: 'mr' },
  ],
  titrant: an => AB_TITRANTS[an.titrant],
  ratio: () => 1,
  needsIndicator: true,
  signalAt: acidBasePH,
  colorAt(an, ctx, sig, indId) {
    if (!indId) return WHITE;
    const ind = INDICATORS[indId];
    return indicatorT(ind, 1 / (1 + 10 ** (ind.pK - sig)));
  },
  transition: (an, indId) => (indId ? INDICATORS[indId].pK : null),
  reaction(an) {
    const r = {
      hcl: 'HCl + NaOH → NaCl + H₂O',
      ch3cooh: 'CH₃COOH + NaOH → CH₃COONa + H₂O',
      naoh: 'NaOH + HCl → NaCl + H₂O',
      nh3: 'NH₃ + HCl → NH₄Cl',
    };
    return r[an.id];
  },
  endpointHint(an, indId) {
    if (!indId) return 'Tambahkan indikator terlebih dahulu.';
    const ind = INDICATORS[indId];
    const [from, to] = an.kind === 'acid' ? [ind.acidName, ind.baseName] : [ind.baseName, ind.acidName];
    return `Titik akhir: warna berubah dari ${from} menjadi ${to} dan bertahan ±30 detik.`;
  },
  report: (an, C) => `${fmtN(C * an.M, 3)} g/L ${an.formula}`,
  theory: an => `
    <p>Pada titrasi ${an.kind === 'acid' ? 'alkalimetri' : 'asidimetri'}, ${an.name.toLowerCase()} (${an.formula}) direaksikan dengan larutan baku
    ${an.kind === 'acid' ? 'NaOH' : 'HCl'}. Pada titik ekivalen, mol titran = mol analit.</p>
    <p>Indikator yang tepat adalah indikator yang trayek pH-nya memuat pH titik ekivalen.
    ${an.Ka !== Infinity && an.kind === 'acid' ? 'Asam lemah + basa kuat menghasilkan pH ekivalen > 7, sehingga dipakai fenolftalein.' : ''}
    ${an.Kb !== Infinity && an.kind === 'base' ? 'Basa lemah + asam kuat menghasilkan pH ekivalen < 7, sehingga dipakai metil merah.' : ''}</p>`,
};

/* ------------------------------------------------------------------ */
/* Redox: permanganometry of Fe(II)                                    */
/* MnO4- + 5 Fe2+ + 8 H+ → Mn2+ + 5 Fe3+ + 4 H2O   (in 1 M H2SO4)       */
/* ------------------------------------------------------------------ */
const E_FE = 0.68;  // formal potential Fe3+/Fe2+ in 1 M H2SO4 (V)
const E_MN = 1.51;  // MnO4-/Mn2+, [H+] = 1 M (V)
const E_EQ = (E_FE + 5 * E_MN) / 6;
const T_MNO4 = [0.82, 0.22, 0.62], C_REF_MNO4 = 5e-5;
const T_FE3 = [1, 0.97, 0.78], C_REF_FE3 = 0.05;

const redox = {
  id: 'redoks',
  title: 'Titrasi Redoks — Permanganometri',
  short: 'KMnO₄ sebagai autoindikator',
  signal: { label: 'E', meter: 'Potensiometer (vs SHE)', unit: 'V', min: 0.3, max: 1.6, dec: 3 },
  analytes: [
    { id: 'fe2', name: 'Besi(II) dalam garam Mohr', formula: 'Fe²⁺', range: [0.08, 0.12], Va: 25, M: 55.845, indicators: [], def: null },
  ],
  titrant: () => ({ formula: 'KMnO₄', name: 'Kalium permanganat', conc: 0.02, T: [0.24, 0.0, 0.2], opacity: 0.96 }),
  ratio: () => 5,
  needsIndicator: false,
  signalAt(an, { C, Va, Cb, Vb }) {
    const nFe = C * Va, nMn = Cb * Vb, x = 5 * nMn;
    if (x < nFe) {
      const fe3 = Math.max(x, nFe * 1e-6);
      return Math.min(E_EQ, E_FE + 0.05916 * log10(fe3 / (nFe - x)));
    }
    if (x > nFe) return Math.max(E_EQ, E_MN + (0.05916 / 5) * log10((nMn - nFe / 5) / (nFe / 5)));
    return E_EQ;
  },
  colorAt(an, { C, Va, Cb, Vb }) {
    const Vt = Va + Vb, nFe = C * Va, nMn = Cb * Vb;
    const mno4 = Math.max(0, nMn - nFe / 5) / Vt;
    const fe3 = Math.min(5 * nMn, nFe) / Vt;
    return mulT(powT(T_MNO4, Math.min(40, mno4 / C_REF_MNO4)), powT(T_FE3, fe3 / C_REF_FE3));
  },
  transition: () => null,
  reaction: () => 'MnO₄⁻ + 5 Fe²⁺ + 8 H⁺ → Mn²⁺ + 5 Fe³⁺ + 4 H₂O',
  endpointHint: () => 'Titik akhir: muncul warna merah muda seulas yang bertahan ±30 detik (kelebihan 1 tetes KMnO₄).',
  report: (an, C) => `${fmtN(C * an.M, 3)} g/L Fe`,
  theory: () => `
    <p>Fe²⁺ dioksidasi oleh KMnO₄ dalam suasana asam (H₂SO₄). Setiap 1 mol MnO₄⁻ mengoksidasi 5 mol Fe²⁺.</p>
    <p>KMnO₄ berwarna ungu pekat, sedangkan Mn²⁺ hampir tak berwarna. Selama masih ada Fe²⁺, warna ungu langsung hilang.
    Setelah titik ekivalen, kelebihan MnO₄⁻ memberi warna merah muda sehingga KMnO₄ bertindak sebagai <b>autoindikator</b>.</p>
    <p>Catatan: karena larutan KMnO₄ pekat, pembacaan buret dilakukan pada <b>bagian atas</b> meniskus.</p>`,
};

/* ------------------------------------------------------------------ */
/* Complexometry: total hardness with EDTA, EBT, pH 10                 */
/* ------------------------------------------------------------------ */
const LOG_KF_CAY = 10.69, ALPHA_Y4_PH10 = 0.35;
const KF_COND = 10 ** LOG_KF_CAY * ALPHA_Y4_PH10;

/** Free metal concentration for total metal cm and total EDTA cy (stable quadratic root). */
export function freeMetal(cm, cy, K = KF_COND) {
  // K m² + (K(cy − cm) + 1) m − cm = 0
  const b = K * (cy - cm) + 1;
  const disc = Math.sqrt(b * b + 4 * K * cm);
  return b >= 0 ? (2 * cm) / (b + disc) : (-b + disc) / (2 * K);
}

const complexo = {
  id: 'kompleksometri',
  title: 'Kompleksometri — Kesadahan Air',
  short: 'EDTA, indikator EBT, pH 10',
  signal: { label: 'pCa', meter: 'Elektroda ion selektif Ca²⁺', unit: '', min: 0, max: 12, dec: 2 },
  analytes: [
    { id: 'hard', name: 'Air sadah (kesadahan total)', formula: 'Ca²⁺', range: [0.002, 0.006], Va: 50, M: 100.09, indicators: ['ebt'], def: 'ebt' },
  ],
  titrant: () => ({ formula: 'Na₂EDTA', name: 'EDTA', conc: 0.01, T: WHITE }),
  ratio: () => 1,
  needsIndicator: true,
  indicatorLabel: 'Buffer pH 10 + EBT',
  signalAt(an, { C, Va, Cb, Vb }) {
    const Vt = Va + Vb;
    return -log10(freeMetal((C * Va) / Vt, (Cb * Vb) / Vt));
  },
  colorAt(an, ctx, pM, indId) {
    if (!indId) return WHITE;
    const ind = INDICATORS.ebt;
    // fraction of free (blue) indicator
    return indicatorT(ind, 1 / (1 + 10 ** (ind.pK - pM)));
  },
  transition: () => INDICATORS.ebt.pK,
  reaction: () => 'Ca²⁺ + H₂Y²⁻ → CaY²⁻ + 2 H⁺',
  endpointHint: () => 'Titik akhir: warna berubah dari merah anggur menjadi biru jernih (tanpa semburat ungu).',
  report: (an, C) => `${fmtN(C * an.M * 1000, 1)} mg/L CaCO₃`,
  theory: () => `
    <p>Ion Ca²⁺ dan Mg²⁺ membentuk kompleks 1:1 yang stabil dengan EDTA. Titrasi dilakukan pada pH 10 (buffer NH₃/NH₄Cl).</p>
    <p>Indikator EBT membentuk kompleks merah anggur dengan ion logam. Ketika semua ion logam telah terikat EDTA,
    indikator terlepas dan larutan menjadi <b>biru</b>.</p>
    <p>Kesadahan dinyatakan sebagai mg/L CaCO₃: kesadahan = M<sub>EDTA</sub> × V<sub>EDTA</sub> × 100,09 × 1000 / V<sub>sampel</sub>.</p>`,
};

export const SYSTEMS = { [acidBase.id]: acidBase, [redox.id]: redox, [complexo.id]: complexo };

/* ------------------------------------------------------------------ */
/* Helpers shared by the experiment                                    */
/* ------------------------------------------------------------------ */
export function equivalenceVolume(sys, an, C, Cb) {
  return (C * an.Va) / (sys.ratio(an) * Cb);
}

/** Volume at which the indicator visibly changes, and its error relative to the equivalence point. */
export function indicatorEndpoint(sys, an, indId, C, Cb) {
  const target = sys.transition(an, indId);
  const Veq = equivalenceVolume(sys, an, C, Cb);
  if (target == null) return { V: Veq, errPct: 0, Veq };
  const f = Vb => sys.signalAt(an, { C, Va: an.Va, Cb, Vb }) - target;
  let lo = 0, hi = Veq * 2;
  const rising = f(hi) > f(lo);
  if ((f(lo) > 0) === rising || (f(hi) > 0) !== rising) {
    // target never crossed in range: indicator already changed at start, or never changes
    const V = (f(lo) > 0) === rising ? 0 : hi;
    return { V, errPct: ((V - Veq) / Veq) * 100, Veq };
  }
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if ((f(mid) > 0) === rising) hi = mid; else lo = mid;
  }
  const V = 0.5 * (lo + hi);
  return { V, errPct: ((V - Veq) / Veq) * 100, Veq };
}

export function theoreticalCurve(sys, an, C, Cb, Vmax, n = 240) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const Vb = (Vmax * i) / n;
    pts.push([Vb, sys.signalAt(an, { C, Va: an.Va, Cb, Vb })]);
  }
  return pts;
}

/** Visual appearance of a liquid with transmission T over a faint water tint. */
export function liquidLook(T, base = [0.9, 0.95, 1]) {
  const minT = Math.min(...T);
  return { rgb: T.map((c, i) => c * base[i]), opacity: 0.3 + 0.55 * (1 - minT) };
}

export function fmtN(v, d = 2) {
  return Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—';
}
