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
};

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

export function buildTriangleBlock(opts = {}) {
  const o = { kind: 'unit', ...TRI_DEFAULTS, ...opts }, p = STACK_PIN;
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

// Print plate: one block of each kind (or `kinds`), in a row, `gap` apart.
export function blockSetPlate({ kinds = Object.keys(BLOCKS), gap = 5, ...opts } = {}) {
  let x = 0;
  return kinds.map(kind => {
    const m = buildTriangleBlock({ ...opts, kind });
    const xs = m.positions.map(p => p[0]), lo = Math.min(...xs), hi = Math.max(...xs);
    const placed = transformMesh(m, [1, 0, x - lo, 0], m.id);
    x += hi - lo + gap;
    return placed;
  });
}
