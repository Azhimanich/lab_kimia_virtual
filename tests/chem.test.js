// Checks the equilibrium models against textbook values. Run: npm test
import assert from 'node:assert/strict';
import { SYSTEMS, indicatorEndpoint, equivalenceVolume, freeMetal } from '../src/chem/titration.js';
import { heightForVolume } from '../src/lab/flaskProfile.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ± ${tol}`);
const AB = SYSTEMS['asam-basa'], RX = SYSTEMS.redoks, CX = SYSTEMS.kompleksometri;
const an = id => AB.analytes.find(a => a.id === id);
const pH = (id, Vb, C = 0.1) => AB.signalAt(an(id), { C, Va: 25, Cb: 0.1, Vb });

// Strong acid 0.1 M, 25 mL with 0.1 M NaOH
near(pH('hcl', 0), 1.0, 0.01, 'HCl start');
near(pH('hcl', 12.5), 1.477, 0.01, 'HCl half');
near(pH('hcl', 25), 7.0, 0.01, 'HCl equivalence');
near(pH('hcl', 26), 11.29, 0.02, 'HCl +1 mL');
// Weak acid (Ka 1.75e-5)
near(pH('ch3cooh', 0), 2.88, 0.02, 'HOAc start');
near(pH('ch3cooh', 12.5), 4.757, 0.01, 'HOAc half = pKa');
near(pH('ch3cooh', 25), 8.73, 0.03, 'HOAc equivalence');
// Bases
near(pH('naoh', 0), 13.0, 0.01, 'NaOH start');
near(pH('nh3', 0), 11.13, 0.02, 'NH3 start');
near(pH('nh3', 12.5), 9.255, 0.01, 'NH3 half = pKa(NH4+)');
near(pH('nh3', 25), 5.27, 0.03, 'NH3 equivalence');

// Indicator choice: good choices give tiny error, bad ones large
const err = (id, ind) => indicatorEndpoint(AB, an(id), ind, 0.1, 0.1).errPct;
assert.ok(Math.abs(err('hcl', 'pp')) < 0.1, 'PP fine for HCl');
assert.ok(Math.abs(err('ch3cooh', 'pp')) < 0.1, 'PP fine for acetic acid');
assert.ok(err('ch3cooh', 'mo') < -50, 'MO far too early for acetic acid');
assert.ok(Math.abs(err('nh3', 'mr')) < 0.2, 'MR fine for NH3');
assert.ok(err('nh3', 'pp') < -30, 'PP too early for NH3');

// Redox: Fe2+ 0.1 M, 25 mL, KMnO4 0.02 M → Veq 25 mL
const fe = RX.analytes[0];
near(equivalenceVolume(RX, fe, 0.1, 0.02), 25, 1e-9, 'redox Veq');
near(RX.signalAt(fe, { C: 0.1, Va: 25, Cb: 0.02, Vb: 12.5 }), 0.68, 0.001, 'E at half = E°Fe');
near(RX.signalAt(fe, { C: 0.1, Va: 25, Cb: 0.02, Vb: 25 }), 1.3717, 0.001, 'E at equivalence');
near(RX.signalAt(fe, { C: 0.1, Va: 25, Cb: 0.02, Vb: 50 }), 1.51, 0.001, 'E at 2×Veq = E°Mn');
const before = RX.colorAt(fe, { C: 0.1, Va: 25, Cb: 0.02, Vb: 24.9 });
const after = RX.colorAt(fe, { C: 0.1, Va: 25, Cb: 0.02, Vb: 25.05 });
assert.ok(after[1] < before[1] - 0.2, 'one drop past equivalence turns visibly pink');

// Complexometry
const hard = CX.analytes[0];
near(CX.signalAt(hard, { C: 0.004, Va: 50, Cb: 0.01, Vb: 0 }), 2.398, 0.01, 'pCa start');
const Veq = equivalenceVolume(CX, hard, 0.004, 0.01);
near(Veq, 20, 1e-9, 'EDTA Veq');
assert.ok(CX.signalAt(hard, { C: 0.004, Va: 50, Cb: 0.01, Vb: Veq }) > 5.5, 'pCa jumps at equivalence');
near(freeMetal(1e-3, 0, 1e10), 1e-3, 1e-12, 'no EDTA → all free');
assert.ok(Math.abs(indicatorEndpoint(CX, hard, 'ebt', 0.004, 0.01).errPct) < 0.5, 'EBT endpoint close');

// Flask geometry: 250 mL flask, 25 mL liquid sits low
const h25 = heightForVolume(25), h250 = heightForVolume(250);
assert.ok(h25 > 0.4 && h25 < 1.0, `25 mL height ${h25}`);
assert.ok(h250 > 6 && h250 < 11, `250 mL height ${h250}`);

console.log('Semua uji kimia lulus ✓');
