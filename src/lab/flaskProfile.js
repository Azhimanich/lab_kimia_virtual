// Shared 250 mL Erlenmeyer geometry (cm) used by both the 2D and 3D views,
// so liquid height for a given volume is identical in each.

// Outer wall profile [radius, y] from the base up to the top of the neck.
export const FLASK_OUTER = [
  [3.9, 0], [4.2, 0.2], [4.32, 0.6], [4.3, 1.1], [1.55, 10.6], [1.38, 11.4], [1.38, 15.2],
];
export const FLASK_LIP = [[1.6, 15.35], [1.62, 15.6], [1.38, 15.7]];
export const FLASK_HEIGHT = 15.7;
export const WALL = 0.12;
export const FLOOR = 0.14;

export function outerRadius(y) {
  const P = FLASK_OUTER;
  if (y <= P[0][1]) return P[0][0];
  for (let i = 0; i < P.length - 1; i++) {
    const [r0, y0] = P[i], [r1, y1] = P[i + 1];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return P[P.length - 1][0];
}
export const innerRadius = y => Math.max(0, outerRadius(y) - WALL);

// Volume (mL = cm³) as a function of liquid height.
const DY = 0.01;
const heights = [FLOOR], volumes = [0];
for (let y = FLOOR, v = 0; y < 15; y += DY) {
  const r = innerRadius(y + DY / 2);
  v += Math.PI * r * r * DY;
  heights.push(y + DY);
  volumes.push(v);
}

/** Liquid surface height (cm above the outer base) for a volume in mL. */
export function heightForVolume(v) {
  if (v <= 0) return FLOOR;
  let lo = 0, hi = volumes.length - 1;
  if (v >= volumes[hi]) return heights[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (volumes[mid] < v) lo = mid; else hi = mid;
  }
  const t = (v - volumes[lo]) / (volumes[hi] - volumes[lo]);
  return heights[lo] + t * (heights[hi] - heights[lo]);
}

// Buret geometry (cm, local: tip at y = 0). Shared so both views read the same scale.
export const BURET = {
  capacity: 50,
  cmPerMl: 0.9,
  y50: 11,          // 50 mL mark
  y0: 11 + 50 * 0.9, // 0 mL mark (56)
  yTube: 9,         // bottom of the wide tube
  yTop: 62,
  radius: 0.62,
};
export const buretLevelY = reading => BURET.y0 - reading * BURET.cmPerMl;
