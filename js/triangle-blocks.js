// Triangle blocks. The unit is a right isosceles triangle: two 15 mm legs at
// 90°, the other corners 45°, stood up as a pillar (15 mm tall by default).
// Bigger blocks are made of whole units, laid on the 15 mm grid that the units
// tile: a square of two, a triangle of four with 30 mm legs, and so on.
//
// Every unit carries one small pin on top, a quarter of the leg in from its
// right-angle corner, and a matching dimple underneath. The pins only help
// line blocks up when they are stacked; they don't hold. Because each unit's
// pin is at the same place in its own corner, every pin of every block falls
// on one lattice (a quarter of a grid square in from its corners: 3.75 mm,
// then every 7.5 mm), so blocks of any shape stack in line.
//
// Pin: a dome, ⌀3 mm, 1.5 mm tall. Dimple: ⌀3.4 mm (0.2 mm clearance), a dome
// up to 45° and then a 45° cone, so it prints from the bed with nothing to
// bridge.
import Delaunator from './vendor/delaunator.js';
import { transformMesh } from './landscape.js';

export const TRI_DEFAULTS = { leg: 15, height: 15, pins: true };
export const STACK_PIN = { radius: 1.5, clearance: 0.2, segments: 32, domeRings: 6 };

// Blocks, in grid units (1 = one leg). Each unit is [R, P, Q]: the right-angle
// corner, then the two other corners. Every outline is convex, CCW.
const U = (R, P, Q) => [R, P, Q];
export const BLOCKS = {
  unit:          { name: 'Unit',          units: [U([0, 0], [1, 0], [0, 1])] },
  square:        { name: 'Square',        units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0])] },
  parallelogram: { name: 'Parallelogram', units: [U([1, 0], [0, 0], [1, 1]), U([1, 1], [2, 1], [1, 0])] },
  'wide-triangle': { name: 'Wide triangle', units: [U([1, 0], [0, 0], [1, 1]), U([1, 0], [2, 0], [1, 1])] },
  rectangle:     { name: 'Rectangle',     units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0]), U([1, 0], [2, 0], [1, 1]), U([2, 1], [1, 1], [2, 0])] },
  'triangle-2':  { name: 'Triangle 3 × 3', units: [U([0, 0], [1, 0], [0, 1]), U([1, 1], [0, 1], [1, 0]), U([1, 0], [2, 0], [1, 1]), U([0, 1], [1, 1], [0, 2])] },
  'square-2':    { name: 'Square 3 × 3',  units: [0, 1].flatMap(i => [0, 1].flatMap(j => [U([i, j], [i + 1, j], [i, j + 1]), U([i + 1, j + 1], [i, j + 1], [i + 1, j])])) },
  // Peaked tops: each unit rises from its long side (height 0) to a point
  // over its right angle (full height). The units' right angles meet, so the
  // slopes join without a step: a corner wedge, a half pyramid, a pyramid.
  'peak-unit':     { name: 'Peak unit', top: 'peak', units: [U([0, 0], [1, 0], [0, 1])] },
  'peak-triangle': { name: 'Peak triangle', top: 'peak', units: [U([1, 0], [0, 0], [1, 1]), U([1, 0], [2, 0], [1, 1])] },
  'peak-square':   { name: 'Peak square', top: 'peak', units: [U([1, 1], [1, 0], [2, 1]), U([1, 1], [2, 1], [1, 2]), U([1, 1], [1, 2], [0, 1]), U([1, 1], [0, 1], [1, 0])] },
};
export const FLAT_KINDS = Object.keys(BLOCKS).filter(k => !BLOCKS[k].top);
export const PEAK_KINDS = Object.keys(BLOCKS).filter(k => BLOCKS[k].top === 'peak');

// A unit's pin, in the same coordinates as its corners
export const unitPin = ([R, P, Q]) => [R[0] + (P[0] + Q[0] - 2 * R[0]) / 4, R[1] + (P[1] + Q[1] - 2 * R[1]) / 4];

// Convex outline (CCW) of a set of points
function hull(points) {
  const pts = [...new Map(points.map(p => [`${p[0]},${p[1]}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-12) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half([...pts].reverse())];
}

export function blockOutline(kind, leg) {
  const b = BLOCKS[kind];
  return { points: hull(b.units.flat()).map(([x, y]) => [x * leg, y * leg]), pins: b.units.map(u => unitPin(u).map(v => v * leg)) };
}

// Shared mesh helpers for one block
function meshKit(S) {
  const positions = [], triangles = [];
  const add = (x, y, z) => (positions.push([x, y, z]), positions.length - 1);
  const ring = ([cx, cy], r, z) => [...Array(S)].map((_, i) => add(cx + r * Math.cos(2 * Math.PI * i / S), cy + r * Math.sin(2 * Math.PI * i / S), z));
  // A face: a convex outline minus circles inside it, facing up or down. The
  // Delaunay triangulation of all the points has the outline's and every
  // circle's edges; the triangles inside the circles are dropped.
  function face(outline, circles, up) {
    const ids = [...outline, ...circles.flat()];
    const owner = new Map(circles.flatMap((c, k) => c.map(i => [i, k])));
    const d = Delaunator.from(ids.map(i => positions[i]), q => q[0], q => q[1]);
    for (let t = 0; t < d.triangles.length; t += 3) {
      let tr = [ids[d.triangles[t]], ids[d.triangles[t + 1]], ids[d.triangles[t + 2]]];
      const k = owner.get(tr[0]);
      if (k !== undefined && owner.get(tr[1]) === k && owner.get(tr[2]) === k) continue;
      const [a, b, c] = tr.map(i => positions[i]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) continue;
      if ((area > 0) !== up) tr = [tr[0], tr[2], tr[1]];
      triangles.push(tr);
    }
  }
  const band = (a, b, outward) => a.forEach((_, i) => {
    const j = (i + 1) % S;
    if (outward) triangles.push([a[i], a[j], b[j]], [a[i], b[j], b[i]]);
    else triangles.push([a[i], b[j], a[j]], [a[i], b[i], b[j]]);
  });
  const cap = (a, apex, outward) => a.forEach((_, i) => {
    const j = (i + 1) % S;
    triangles.push(outward ? [a[i], a[j], apex] : [a[i], apex, a[j]]);
  });
  // dimple underneath: a dome up to 45°, then a 45° cone; returns its mouth ring
  const dimple = (c, Rs) => {
    const mouth = ring(c, Rs, 0);
    let prev = mouth;
    const K = 3;
    for (let k = 1; k <= K; k++) {
      const a = k / K * Math.PI / 4;
      const next = ring(c, Rs * Math.cos(a), Rs * Math.sin(a));
      band(prev, next, false); prev = next;
    }
    cap(prev, add(c[0], c[1], Rs * Math.SQRT2), false);
    return mouth;
  };
  return { positions, triangles, add, ring, face, band, cap, dimple };
}

// A peaked block: every unit is a wedge, 0 along its long side, `height` over
// its right angle. Dimples underneath only (there's no flat top for a pin).
function buildPeakBlock(o) {
  const p = STACK_PIN, L = o.leg, H = o.height, b = BLOCKS[o.kind];
  const k = meshKit(p.segments), { positions, triangles, add } = k;
  const key = ([x, y]) => `${x},${y}`;
  const low = new Map(), high = new Map();
  const at = (m, q, z) => { if (!m.has(key(q))) m.set(key(q), add(q[0] * L, q[1] * L, z)); return m.get(key(q)); };
  const C = b.units.flat().reduce((s, q) => [s[0] + q[0], s[1] + q[1]], [0, 0]).map(v => v / (b.units.length * 3) * L);
  const orient = (tr, want) => {
    const [a, bb, c] = tr.map(i => positions[i]);
    const n = [(bb[1] - a[1]) * (c[2] - a[2]) - (bb[2] - a[2]) * (c[1] - a[1]), (bb[2] - a[2]) * (c[0] - a[0]) - (bb[0] - a[0]) * (c[2] - a[2]), (bb[0] - a[0]) * (c[1] - a[1]) - (bb[1] - a[1]) * (c[0] - a[0])];
    return n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0 ? tr : [tr[0], tr[2], tr[1]];
  };
  // a leg is on the outline if no other unit has it
  const legKey = (a, c) => [key(a), key(c)].sort().join('|');
  const legCount = new Map();
  b.units.forEach(([R, P, Q]) => [P, Q].forEach(X => legCount.set(legKey(R, X), (legCount.get(legKey(R, X)) || 0) + 1)));
  const pins = [];
  // the top is at half height over each dimple: leave them out unless at least 1 mm stays over them
  const Rs = p.radius + p.clearance, dimples = o.pins && H / 2 >= Rs * Math.SQRT2 + 1;
  b.units.forEach(([R, P, Q]) => {
    const r0 = at(low, R, 0), p0 = at(low, P, 0), q0 = at(low, Q, 0), rH = at(high, R, H);
    triangles.push(orient([rH, p0, q0], [0, 0, 1]));                       // sloped top
    for (const X of [P, Q]) if (legCount.get(legKey(R, X)) === 1) {        // wall under an outer leg
      const mid = [(R[0] + X[0]) / 2 * L - C[0], (R[1] + X[1]) / 2 * L - C[1], 0];
      triangles.push(orient([r0, at(low, X, 0), rH], mid));
    }
    const pin = unitPin([R, P, Q]).map(v => v * L);
    pins.push(pin);
    k.face([r0, p0, q0], dimples ? [k.dimple(pin, Rs)] : [], false);
  });
  const outline = hull(b.units.flat()).map(([x, y]) => [x * L, y * L]);
  const id = `triangle-block-${o.kind}-${o.leg}mm-${o.height}mm${dimples ? '-dimples' : ''}`;
  return { id, name: b.name, positions, triangles, smoothTriangles: 0, outline, pins, dimples, options: o };
}

export function buildTriangleBlock(opts = {}) {
  const o = { kind: 'unit', ...TRI_DEFAULTS, ...opts }, p = STACK_PIN;
  if (BLOCKS[o.kind].top === 'peak') return buildPeakBlock(o);
  const { points: P, pins } = blockOutline(o.kind, o.leg);
  const H = o.height, S = p.segments, n = P.length;
  const spots = o.pins ? pins : [];
  const positions = [], triangles = [];
  const add = (x, y, z) => (positions.push([x, y, z]), positions.length - 1);
  const ring = ([cx, cy], r, z) => [...Array(S)].map((_, i) => add(cx + r * Math.cos(2 * Math.PI * i / S), cy + r * Math.sin(2 * Math.PI * i / S), z));

  // A face: the outline minus the circles, facing up (top) or down (bottom).
  // The outline is convex and every circle lies inside it, so the Delaunay
  // triangulation of all the points has the outline and every circle's
  // edges; only the triangles inside the circles are dropped.
  function face(outline, circles, up) {
    const ids = [...outline, ...circles.flat()];
    const owner = new Map(circles.flatMap((c, k) => c.map(i => [i, k])));
    const d = Delaunator.from(ids.map(i => positions[i]), q => q[0], q => q[1]);
    for (let t = 0; t < d.triangles.length; t += 3) {
      let tr = [ids[d.triangles[t]], ids[d.triangles[t + 1]], ids[d.triangles[t + 2]]];
      const k = owner.get(tr[0]);
      if (k !== undefined && owner.get(tr[1]) === k && owner.get(tr[2]) === k) continue;
      const [a, b, c] = tr.map(i => positions[i]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) continue;
      if ((area > 0) !== up) tr = [tr[0], tr[2], tr[1]];
      triangles.push(tr);
    }
  }
  const band = (a, b, outward) => a.forEach((_, i) => {
    const j = (i + 1) % S;
    if (outward) triangles.push([a[i], a[j], b[j]], [a[i], b[j], b[i]]);
    else triangles.push([a[i], b[j], a[j]], [a[i], b[i], b[j]]);
  });
  const cap = (a, apex, outward) => a.forEach((_, i) => {
    const j = (i + 1) % S;
    triangles.push(outward ? [a[i], a[j], apex] : [a[i], apex, a[j]]);
  });

  const bot = P.map(([x, y]) => add(x, y, 0)), top = P.map(([x, y]) => add(x, y, H));
  P.forEach((_, i) => { const j = (i + 1) % n; triangles.push([bot[i], bot[j], top[j]], [bot[i], top[j], top[i]]); });

  // dome pins on top
  const pinBases = spots.map(c => {
    const base = ring(c, p.radius, H);
    let prev = base;
    for (let k = 1; k < p.domeRings; k++) {
      const a = k / p.domeRings * Math.PI / 2;
      const next = ring(c, p.radius * Math.cos(a), H + p.radius * Math.sin(a));
      band(prev, next, true); prev = next;
    }
    cap(prev, add(c[0], c[1], H + p.radius), true);
    return base;
  });
  face(top, pinBases, true);

  // dimples underneath: a dome up to 45°, then a 45° cone
  const Rs = p.radius + p.clearance;
  const holes = spots.map(c => {
    const mouth = ring(c, Rs, 0);
    let prev = mouth;
    const K = 3;
    for (let k = 1; k <= K; k++) {
      const a = k / K * Math.PI / 4;
      const next = ring(c, Rs * Math.cos(a), Rs * Math.sin(a));
      band(prev, next, false); prev = next;
    }
    cap(prev, add(c[0], c[1], Rs * Math.SQRT2), false);
    return mouth;
  });
  face(bot, holes, false);

  const id = `triangle-block-${o.kind}-${o.leg}mm-${o.height}mm${o.pins ? '-pins' : ''}`;
  return { id, name: BLOCKS[o.kind].name, positions, triangles, smoothTriangles: 0, outline: P, pins, options: o };
}

// Tilings of the plane by the unit, edge to edge, on a grid of leg-sized
// squares, each square cut along one diagonal. Each tile is [R, P, Q]
// (right-angle corner first), so unitPin gives its pin.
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
// Default: the flat blocks at full and at half height, then the peaked ones
// at both heights.
export function blockSetPlate({ rows, gap = 5, ...opts } = {}) {
  const H = opts.height ?? TRI_DEFAULTS.height;
  rows = rows || [[FLAT_KINDS, H], [FLAT_KINDS, H / 2], [[...PEAK_KINDS, ...PEAK_KINDS], null]];
  const out = [];
  let y = 0;
  for (const [kinds, height] of rows) {
    let x = 0, rowH = 0;
    kinds.forEach((kind, i) => {
      // a row of peaked blocks gives each kind at full height, then at half
      const h = height ?? (i < kinds.length / 2 ? H : H / 2);
      const m = buildTriangleBlock({ ...opts, kind, height: h });
      const xs = m.positions.map(p => p[0]), ys = m.positions.map(p => p[1]);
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
// tightly for one plate. Two plates: full height, and half height (`half`).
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

export function blockPrintSet({ half = false, per = PRINT_SET.per, gap = PRINT_SET.gap, maxWidth = PRINT_SET.maxWidth, ...opts } = {}) {
  const H = opts.height ?? TRI_DEFAULTS.height;
  const clusters = [];
  for (const height of [half ? H / 2 : H]) for (const kind of Object.keys(BLOCKS)) {
    const m = buildTriangleBlock({ ...opts, kind, height });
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
