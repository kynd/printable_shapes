// Triangle blocks. The unit is a right isosceles triangle: two 15 mm legs at
// 90°, the other corners 45°, stood up as a pillar (15 mm tall by default).
// Bigger blocks are made of whole units, laid on the 15 mm grid that the units
// tile: a square of two, a triangle of four with 30 mm legs, and so on.
//
// Instead of pins, the blocks carry ridges: picture a grid square with 2 × 2
// square pyramids on top (faces 30° from the horizontal) and the same shape
// cut into its bottom, then cut along its diagonal into two units. The
// pyramids' bases fill every grid square, so the relief runs on across every
// block; a diagonal cut runs along the pyramids' hips. Blocks of any shape
// stack, nested, in line on a 7.5 mm lattice. The ridges only line blocks up;
// they don't hold.
import { transformMesh } from './landscape.js';

export const TRI_DEFAULTS = { leg: 15, height: 15, ridges: true };
// Ridges: 2 × 2 pyramids per grid square (7.5 mm at 15 mm legs), faces 30° from
// the horizontal; the recesses underneath are `clearance` deeper at the tip.
// A peaked block stands on a plinth `minWall` thicker than the recesses.
export const RIDGES = { cells: 2, slope: 30, clearance: 0.3, minWall: 1 };

// Blocks, in grid units (1 = one leg). Each unit is [R, P, Q]: the right-angle
// corner, then the two other corners. Every outline is convex, CCW.
const U = (R, P, Q) => [R, P, Q];
export const BLOCKS = {
  unit:          { name: 'Unit',          units: [U([0, 0], [1, 0], [0, 1])] },
  square:        { name: 'Square',        units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0])] },
  parallelogram: { name: 'Parallelogram', units: [U([1, 0], [0, 0], [1, 1]), U([1, 1], [2, 1], [1, 0])] },
  'parallelogram-mirrored': { name: 'Parallelogram, mirrored', units: [U([1, 0], [2, 0], [1, 1]), U([1, 1], [0, 1], [1, 0])] },
  'wide-triangle': { name: 'Wide triangle', units: [U([1, 0], [0, 0], [1, 1]), U([1, 0], [2, 0], [1, 1])] },
  rectangle:     { name: 'Rectangle',     units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0]), U([1, 0], [2, 0], [1, 1]), U([2, 1], [1, 1], [2, 0])] },
  'triangle-2':  { name: 'Triangle 3 × 3', units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0]), U([1, 0], [2, 0], [1, 1]), U([0, 1], [1, 1], [0, 2])] },
  'square-2':    { name: 'Square 3 × 3',  units: [0, 1].flatMap(i => [0, 1].flatMap(j => [U([i, j], [i + 1, j], [i, j + 1]), U([i + 1, j + 1], [i, j + 1], [i + 1, j])])) },
  // Peaked tops: each unit rises from its long side (height 0) to a point
  // over its right angle (full height). The units' right angles meet, so the
  // slopes join without a step: a corner wedge, a half pyramid. (Two half
  // pyramids back to back make the four-unit pyramid, so it has no block.)
  'peak-unit':     { name: 'Peak unit', top: 'peak', units: [U([0, 0], [1, 0], [0, 1])] },
  'peak-triangle': { name: 'Peak triangle', top: 'peak', units: [U([1, 0], [0, 0], [1, 1]), U([1, 0], [2, 0], [1, 1])] },
  // More roofs on the two-unit square: a pyramid (four faces up to a point
  // over the middle) and a slope (one face, from one side up to the other)
  'pyramid-square': { name: 'Pyramid square', top: 'pyramid', units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0])] },
  'slope-square':   { name: 'Slope square', top: 'slope', units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0])] },
};
export const FLAT_KINDS = Object.keys(BLOCKS).filter(k => !BLOCKS[k].top);
// every block with a roof (peak, pyramid or slope)
export const PEAK_KINDS = Object.keys(BLOCKS).filter(k => BLOCKS[k].top);
// Block types, for showing each type's blocks together
export const BLOCK_TYPES = {
  flat:    { name: 'Flat blocks', kinds: FLAT_KINDS },
  peak:    { name: 'Peaks', kinds: Object.keys(BLOCKS).filter(k => BLOCKS[k].top === 'peak') },
  pyramid: { name: 'Pyramid square', kinds: ['pyramid-square'] },
  slope:   { name: 'Slope square', kinds: ['slope-square'] },
};

// Convex outline (CCW) of a set of points
function hull(points) {
  const pts = [...new Map(points.map(p => [`${p[0]},${p[1]}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-12) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half([...pts].reverse())];
}

export function blockOutline(kind, leg) {
  const b = BLOCKS[kind];
  return { points: hull(b.units.flat()).map(([x, y]) => [x * leg, y * leg]) };
}

// The ridge relief over the whole plane: every grid square holds cells×cells
// square pyramids, `slope` degrees, their bases filling it. Height above the
// base plane at (x, y); `extra` raises the apexes (the recesses underneath).
function ridgeHeight(x, y, cell, extra = 0) {
  const f = v => Math.abs(((v / cell) % 1 + 1) % 1 - 0.5);
  const m = Math.max(f(x), f(y));
  return (0.5 - m) * 2 * (cell / 2 * Math.tan(RIDGES.slope * Math.PI / 180) + extra);
}

// One block. The surface is built on the ridge cells: each cell is four
// triangles meeting at its centre (the pyramid's faces). The block's legs run
// along cell edges and its long sides along cell diagonals, so the outline
// takes whole and half cells, and both the ridges and a peaked top are exact.
export function buildTriangleBlock(opts = {}) {
  const o = { kind: 'unit', ...TRI_DEFAULTS, ...opts }, b = BLOCKS[o.kind];
  const L = o.leg, H = o.height, cell = L / RIDGES.cells, peak = !!b.top;
  const outline = hull(b.units.flat()).map(([x, y]) => [x * L, y * L]);
  const units = b.units.map(u => u.map(([x, y]) => [x * L, y * L]));
  const apex = cell / 2 * Math.tan(RIDGES.slope * Math.PI / 180), recess = apex + RIDGES.clearance;
  // a peaked top starts from a plinth, so the recesses fit under its eaves
  const plinth = peak && o.ridges ? recess + RIDGES.minWall : 0;
  const cross = (o_, a, c) => (a[0] - o_[0]) * (c[1] - o_[1]) - (a[1] - o_[1]) * (c[0] - o_[0]);
  const inside = (q, poly, eps) => poly.every((p, i) => cross(p, poly[(i + 1) % poly.length], q) >= -eps);
  const topZ = (x, y) => {
    if (!peak) return H + (o.ridges ? ridgeHeight(x, y, cell) : 0);
    // the two-unit square [0, L]²: a pyramid to its middle, or a slope rising along x
    if (b.top === 'pyramid') return plinth + (H - plinth) * (1 - 2 * Math.max(Math.abs(x - L / 2), Math.abs(y - L / 2)) / L);
    if (b.top === 'slope') return plinth + (H - plinth) * x / L;
    // the unit under (x, y): its height, H over the right angle R, falling to the plinth on its long side
    const u = units.find(t => { const sg = Math.sign(cross(...t)); return t.every((p, i) => sg * cross(p, t[(i + 1) % 3], [x, y]) >= -1e-6); });
    const [R, P, Q] = u, d = cross(R, P, Q);
    const wR = cross([x, y], P, Q) / d;
    return plinth + (H - plinth) * wR;
  };
  const botZ = (x, y) => (o.ridges ? ridgeHeight(x, y, cell, RIDGES.clearance) : 0);

  const positions = [], triangles = [], index = new Map();
  const vert = (x, y) => {
    const key = `${Math.round(x * 1e6)},${Math.round(y * 1e6)}`;
    if (!index.has(key)) { index.set(key, positions.length); positions.push([x, y, botZ(x, y)], [x, y, topZ(x, y)]); }
    return index.get(key);
  };
  const xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
  const cells = [];
  for (let i = Math.floor(Math.min(...xs) / cell); i < Math.ceil(Math.max(...xs) / cell); i++)
    for (let j = Math.floor(Math.min(...ys) / cell); j < Math.ceil(Math.max(...ys) / cell); j++) {
      const x0 = i * cell, y0 = j * cell, c = [x0 + cell / 2, y0 + cell / 2];
      const corners = [[x0, y0], [x0 + cell, y0], [x0 + cell, y0 + cell], [x0, y0 + cell]];
      corners.forEach((p, k) => {
        const q = corners[(k + 1) % 4], centroid = [(p[0] + q[0] + c[0]) / 3, (p[1] + q[1] + c[1]) / 3];
        if (inside(centroid, outline, -1e-6)) cells.push([vert(...p), vert(...q), vert(...c)]);   // counter-clockwise
      });
    }
  // top (up) and bottom (down) of each triangle; each vertex is a pair: bottom 2v, top 2v + 1
  const edgeUse = new Map();
  for (const [a, b2, c] of cells) {
    triangles.push([a + 1, b2 + 1, c + 1], [a, c, b2]);
    for (const [p, q] of [[a, b2], [b2, c], [c, a]]) edgeUse.set(`${p},${q}`, [p, q]);
  }
  // walls under the outline: the edges no other triangle shares (counter-clockwise, so outward on the right)
  for (const [k, [p, q]] of edgeUse) if (!edgeUse.has(`${q},${p}`)) triangles.push([p, q, q + 1], [p, q + 1, p + 1]);

  const id = `triangle-block-${o.kind}-${o.leg}mm-${o.height}mm${o.ridges ? '-ridges' : ''}`;
  return { id, name: b.name, positions, triangles, smoothTriangles: 0, outline, plinth, options: o };
}

// Laid on a side wall for printing: upright, the recesses underneath would
// touch the bed only along the lines between them, with 55° ceilings. On a
// wall, the bed gets a whole flat face and the ridges and recesses lean at
// most 30° from upright. Tries every wall (outline edge), and on a peaked
// block every sloped face, and takes the one with the least surface
// overhanging more than 45°, then the largest contact.
// Returns the mesh turned, its lowest point at z = 0, plus `overhang`
// (mm² steeper than 45°, besides the face on the bed).
export function layOnSide(m) {
  const P = m.outline, o = m.options, L = o.leg;
  // candidates: each wall's outward normal; on a peaked block also each sloped face's
  const normals = P.map((a, i) => {
    const b = P[(i + 1) % P.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len, 0];
  });
  // a roof's faces: the distinct sloped normals among the top triangles (top vertices are odd)
  if (BLOCKS[o.kind].top) for (const t of m.triangles) {
    if (!t.every(k => k % 2)) continue;
    const [a, b, c] = t.map(k => m.positions[k]);
    const e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n);
    if (l < 1e-9 || n[2] / l > 0.999) continue;
    const u = n.map(v => v / l);
    if (!normals.some(w => w[0] * u[0] + w[1] * u[1] + w[2] * u[2] > 0.9999)) normals.push(u);
  }
  let best = null;
  for (const n of normals) {
    // rows: x' ⟂ n, y' = z' × x', z' = −n
    const z = n.map(v => -v), h = Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let x = [h[1] * z[2] - h[2] * z[1], h[2] * z[0] - h[0] * z[2], h[0] * z[1] - h[1] * z[0]];
    const xl = Math.hypot(...x); x = x.map(v => v / xl);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const R = [x, y, z];
    const pos = m.positions.map(p => R.map(r => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]));
    const z0 = Math.min(...pos.map(p => p[2]));
    pos.forEach(p => { p[2] -= z0; });
    let bad = 0, contact = 0;
    for (const tr of m.triangles) {
      const [A, B, C] = tr.map(k => pos[k]);
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const area = Math.hypot(...nn) / 2;
      if (area < 1e-12) continue;
      if (Math.max(A[2], B[2], C[2]) < 1e-6) contact += area;
      else if (nn[2] / (2 * area) < -Math.SQRT1_2 - 1e-9) bad += area;
    }
    const score = bad * 100 - contact;
    if (!best || score < best.score - 1e-6) best = { score, positions: pos, overhang: bad, contact };
  }
  return { ...m, positions: best.positions, overhang: best.overhang, contact: best.contact, onSide: true };
}

// Tilings of the plane by the unit, edge to edge, on a grid of leg-sized
// squares, each square cut along one diagonal. Each tile is [R, P, Q]
// (right-angle corner first).
//   squares   every square cut the same way: parallel diagonal lines
//   chevrons  the cut flips from row to row: zigzag lines
//   diamonds  the cut flips from square to square
export const TILINGS = {
  squares: 'Parallel',
  chevrons: 'Chevrons',
  diamonds: 'Diamonds',
};
export function triangleTiling(kind, leg, range) {
  const L = leg, out = [];
  const n = Math.ceil(range / L) + 1;
  for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
    const x = i * L, y = j * L;
    const A = [x, y], B = [x + L, y], C = [x + L, y + L], D = [x, y + L];
    const flip = kind === 'diamonds' ? (i + j) % 2 !== 0 : kind === 'chevrons' ? j % 2 !== 0 : false;
    if (flip) out.push([B, C, A], [D, A, C]);     // right angles at B and D
    else out.push([A, B, D], [C, D, B]);          // right angles at A and C
  }
  return out;
}

// Print plate: rows of blocks, `gap` apart; each row is [kinds, height].
// Default: the flat blocks at full and at half height, then the roofed ones
// at full and at half height. `upright`: standing, for display (not laid on
// their sides; rows run back to front, so the short ones stand in front).
// `type`: one type's blocks (BLOCK_TYPES), at full height then half (a single
// kind: tall then short, side by side).
export function blockSetPlate({ rows, type, upright = false, gap = 5, maxWidth = PRINT_SET.maxWidth, ...opts } = {}) {
  const H = opts.height ?? TRI_DEFAULTS.height;
  const tk = type && BLOCK_TYPES[type].kinds;
  if (type) rows = tk.length > 1 ? [[tk, H], [tk, H / 2]] : [[[...tk, ...tk], null]];
  if (upright && rows) rows = [...rows].reverse();
  rows = rows || [[FLAT_KINDS, H], [FLAT_KINDS, H / 2], [PEAK_KINDS, H], [PEAK_KINDS, H / 2]];
  if (upright && !type) rows = [...rows].reverse();
  const out = [];
  let y = 0;
  for (const [kinds, height] of rows) {
    let x = 0, rowH = 0;
    kinds.forEach((kind, i) => {
      // a row of peaked blocks gives each kind at full height, then at half
      const h = height ?? (i < kinds.length / 2 ? H : H / 2);
      const b = buildTriangleBlock({ ...opts, kind, height: h }), m = upright ? b : layOnSide(b);
      const xs = m.positions.map(p => p[0]), ys = m.positions.map(p => p[1]);
      // on the plate, a row too long for the bed carries on in a new row
      if (!upright && x > 0 && x + Math.max(...xs) - Math.min(...xs) > maxWidth) { y += rowH + gap; x = 0; rowH = 0; }
      out.push(transformMesh(m, [1, 0, x - Math.min(...xs), y - Math.min(...ys)], m.id));
      x += Math.max(...xs) - Math.min(...xs) + gap;
      rowH = Math.max(rowH, Math.max(...ys) - Math.min(...ys));
    });
    y += rowH + gap;
  }
  return out;
}

// Print set: 4 / (units in the block) of each block, at least one (so 4 units,
// 2 two-unit blocks, one of each bigger block), all at one height, packed
// tightly for one plate. Plates: full height, half height (`half`), or both
// heights together (`both`).
export const PRINT_SET = { per: 4, gap: 4, maxWidth: 236 };
export const printSetCount = (kind, per = PRINT_SET.per) => Math.max(1, Math.round(per / BLOCKS[kind].units.length));

const turn = (m, a) => transformMesh(m, [Math.cos(a), Math.sin(a), 0, 0]);
const box = (pts) => {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const area = b => (b[2] - b[0]) * (b[3] - b[1]);

// The best way to lay one kind down: one block, or two nested (the second
// turned 180° against one side of the first, `gap` apart), each turned in
// 45° steps to the smallest box per block
function bestCluster(m, gap) {
  let best = null;
  const consider = (meshes, per) => {
    for (let k = 0; k < 8; k++) {
      const t = meshes.map(x => turn(x, k * Math.PI / 4));
      const b = box(t.flatMap(x => x.positions));
      const w = b[2] - b[0], h = b[3] - b[1];
      const score = area(b) / per;
      if (!best || score < best.score - 1e-6) best = { score, meshes: t, per, w, h };
    }
  };
  consider([m], 1);
  const H = hull(m.positions.map(p => [p[0], p[1]]));
  H.forEach((a, i) => {
    const b = H[(i + 1) % H.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L];     // outward (hull is counter-clockwise)
    const M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    consider([m, transformMesh(m, [-1, 0, 2 * M[0] + n[0] * gap, 2 * M[1] + n[1] * gap])], 2);
  });
  return best;
}

export function blockPrintSet({ half = false, both = false, per = PRINT_SET.per, gap = PRINT_SET.gap, maxWidth = PRINT_SET.maxWidth, ...opts } = {}) {
  const H = opts.height ?? TRI_DEFAULTS.height;
  const clusters = [];
  for (const height of both ? [H, H / 2] : [half ? H / 2 : H]) for (const kind of Object.keys(BLOCKS)) {
    const m = layOnSide(buildTriangleBlock({ ...opts, kind, height }));
    let n = printSetCount(kind, per);
    const pair = bestCluster(m, gap);
    // singles: the best one-block layout
    let one = null;
    for (let k = 0; k < 8; k++) {
      const t = turn(m, k * Math.PI / 4), b = box(t.positions);
      if (!one || area(b) < one.w * one.h - 1e-6) one = { meshes: [t], per: 1, w: b[2] - b[0], h: b[3] - b[1] };
    }
    while (n >= 2 && pair.per === 2) { clusters.push(pair); n -= 2; }
    while (n-- > 0) clusters.push(one);
  }
  // shelves: tallest first; try shelf widths for the squarest plate that fits
  const shelf = (W) => {
    const sorted = clusters.map(c => (c.w < c.h ? { ...c, rot: true, w: c.h, h: c.w } : { ...c, rot: false }))
      .sort((a, b) => b.h - a.h || b.w - a.w);
    const placed = [];
    let x = 0, y = 0, rowH = 0, width = 0;
    for (const c of sorted) {
      if (x > 0 && x + c.w > W) { x = 0; y += rowH + gap; rowH = 0; }
      placed.push({ c, x, y });
      x += c.w + gap; rowH = Math.max(rowH, c.h); width = Math.max(width, x - gap);
    }
    return { placed, width, height: y + rowH };
  };
  let best = null;
  for (let W = 80; W <= maxWidth; W += 2) {
    const s = shelf(W);
    if (s.height > maxWidth) continue;
    const score = Math.max(s.width, s.height);
    if (!best || score < best.score) best = { ...s, score };
  }
  const out = [];
  let i = 0;
  for (const { c, x, y } of best.placed) {
    const ms = c.rot ? c.meshes.map(m => turn(m, Math.PI / 2)) : c.meshes;
    const b = box(ms.flatMap(m => m.positions));
    for (const m of ms) out.push(transformMesh(m, [1, 0, x - b[0], y - b[1]], `${String(++i).padStart(2, '0')}-${m.id}`));
  }
  return out;
}
