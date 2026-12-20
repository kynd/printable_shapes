// Wavy blocks. The unit is a cube whose six faces are all the same wavy
// surface, so any face fits any other face: cubes stack in a cubic grid
// whichever way each one is turned.
//
// The cube is bent by one displacement field over all of space,
//   D(x, y, z) = s · (H(y, z), H(z, x), H(x, y)),
//   H(a, b) = sin(ka) sin(kb) (cos ka − cos kb),   k = 2π / side,
// which repeats every `side` (so neighbours in the grid share their faces
// exactly) and turns with the cube (H is unchanged by a quarter turn of
// (a, b) and changes sign when a and b swap), so the cube looks the same after
// any of its 24 turns. That symmetry also fixes the rest: the edges stay
// straight and square-on, and each face is a pinwheel of four bumps and four
// dents, flat along its edges, centre lines and diagonals; the bump on one
// face meets the dent of the face it touches.
//
// `wave` is the deepest bump (mm). Up to 1.7 mm at 20 mm the side faces lean
// out no more than 45°; the face on the bed can't be flat, so it prints on
// supports. `clearance` sets every face in along its normal.
export const WAVY_DEFAULTS = { side: 20, wave: 1.5, clearance: 0.1, segments: 40 };
export const MAX_WAVE = 0.1;            // deepest wave, as a share of the side

const H_PEAK = 0.7698;                  // the largest |H|, so `wave` is in mm
const H = (k, a, b) => Math.sin(k * a) * Math.sin(k * b) * (Math.cos(k * a) - Math.cos(k * b));
export function wavyField({ side = WAVY_DEFAULTS.side, wave = WAVY_DEFAULTS.wave } = {}) {
  const k = 2 * Math.PI / side, s = wave / H_PEAK;
  return ([x, y, z]) => [s * H(k, y, z), s * H(k, z, x), s * H(k, x, y)];
}

// The six faces: outward axis, and the two in-face axes (u × v = outward)
const FACES = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
];

// One wavy cube, standing on a face (lowest point at z = 0):
// { id, positions, triangles, options, faces: [{ start, count }] (triangles of each face) }
//   centred: leave it centred on the origin instead (for the checks)
export function buildWavyBlock(opts = {}) {
  const o = { ...WAVY_DEFAULTS, ...opts };
  o.wave = Math.round(Math.min(o.wave, MAX_WAVE * o.side) * 100) / 100;
  const L = o.side, N = o.segments, D = wavyField(o);
  const positions = [], index = new Map(), triangles = [], faces = [];
  const vert = (g) => {
    const key = g.join(',');
    if (!index.has(key)) { index.set(key, positions.length); positions.push(g.map(c => -L / 2 + L * c / N)); }
    return index.get(key);
  };
  for (const f of FACES) {
    const start = triangles.length;
    // grid point (i, j) on this face, in integer cube coordinates 0..N
    const at = (i, j) => [0, 1, 2].map(a => (f.n[a] ? (f.n[a] > 0 ? N : 0) : 0) + f.u[a] * i + f.v[a] * j);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = vert(at(i, j)), b = vert(at(i + 1, j)), c = vert(at(i + 1, j + 1)), d = vert(at(i, j + 1));
      // split along the diagonal that follows the pinwheel's own diagonals
      if ((i < N / 2) === (j < N / 2)) triangles.push([a, b, c], [a, c, d]); else triangles.push([a, b, d], [b, c, d]);
    }
    faces.push({ start, count: triangles.length - start });
  }
  const bent = positions.map(p => { const d = D(p); return [p[0] + d[0], p[1] + d[1], p[2] + d[2]]; });
  // clearance: each face's own normal at the vertex; at edges and corners the
  // normals of all its faces add up (they meet near square), a mitre
  if (o.clearance) {
    const sums = bent.map(() => new Map());
    faces.forEach((f, fi) => {
      for (let t = f.start; t < f.start + f.count; t++) {
        const [a, b, c] = triangles[t].map(i => bent[i]);
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        for (const v of triangles[t]) { const s = sums[v].get(fi) || [0, 0, 0]; sums[v].set(fi, [s[0] + n[0], s[1] + n[1], s[2] + n[2]]); }
      }
    });
    sums.forEach((m, v) => {
      let off = [0, 0, 0];
      for (const n of m.values()) { const l = Math.hypot(...n); off = off.map((c, a) => c + n[a] / l); }
      bent[v] = bent[v].map((c, a) => c - o.clearance * off[a]);
    });
  }
  let out = bent;
  if (!opts.centred) { const zMin = Math.min(...bent.map(p => p[2])); out = bent.map(([x, y, z]) => [x, y, z - zMin]); }
  const id = `wavy-block-${o.side}mm-wave-${o.wave}mm`;
  return { id, name: id, positions: out, triangles, faces, options: o };
}

// The 24 turns of a cube, as 3 × 3 matrices (rows)
export function cubeTurns() {
  const perms = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]], out = [];
  for (const p of perms) for (let s = 0; s < 8; s++) {
    const sg = [s & 1 ? -1 : 1, s & 2 ? -1 : 1, s & 4 ? -1 : 1];
    const M = [0, 1, 2].map(r => [0, 1, 2].map(c => (c === p[r] ? sg[r] : 0)));
    const det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
    if (det > 0) out.push(M);
  }
  return out;
}
