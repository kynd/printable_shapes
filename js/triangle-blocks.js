// Triangle blocks: a right isosceles triangle (two 20 mm legs at 90°, the
// other corners 45°) stood up as a 20 mm tall pillar. Blocks stack: two pins
// on top and two sockets underneath, in the same places, so a block set on
// another lines up with it exactly. Two pins, not one, so it can't turn.
//
// Pin: ⌀2.4 mm, 2 mm straight + a hemispherical dome (3.2 mm tall), the same
// size as the landscape blocks' pins. Socket: ⌀2.8 mm (0.2 mm clearance),
// straight for 2.4 mm, then a 45° cone, so it prints from the bed up with
// nothing to bridge.
import Delaunator from './vendor/delaunator.js';
import { transformMesh } from './landscape.js';

export const TRI_DEFAULTS = { leg: 20, height: 20, pins: true };
export const STACK_PIN = { radius: 1.2, height: 2, clearance: 0.2, headroom: 0.2, segments: 32, domeRings: 6 };

// Corners counter-clockwise: right angle at the origin, legs along +x and +y.
export function rightTriangle(leg = 20) {
  return { points: [[0, 0], [leg, 0], [0, leg]] };
}
// Pin / socket centres: a mirror pair about the triangle's diagonal, on the
// legs' perpendicular bisectors, a quarter of the way in. Whichever diagonal a
// grid square is cut along, its two triangles put their four pins on the same
// four points (the square's centre lines, a quarter in from each side), so
// the pins of every tiling on the grid fall on one lattice, and layers cut in
// different ways still stack.
export const pinSpots = (leg) => [[leg / 4, leg / 2], [leg / 2, leg / 4]];

// A tile's pins in the plane, from its three corners (any order)
export function tilePins(corners, leg) {
  const k = corners.findIndex((r, i) => {
    const p = corners[(i + 1) % 3], q = corners[(i + 2) % 3];
    return Math.abs((p[0] - r[0]) * (q[0] - r[0]) + (p[1] - r[1]) * (q[1] - r[1])) < 1e-6 * leg * leg;   // right angle
  });
  const R = corners[k], P = corners[(k + 1) % 3], Q = corners[(k + 2) % 3];
  const u = [(P[0] - R[0]) / leg, (P[1] - R[1]) / leg], v = [(Q[0] - R[0]) / leg, (Q[1] - R[1]) / leg];
  // the spots are symmetric in x and y, so which leg is which doesn't matter
  return pinSpots(leg).map(([x, y]) => [R[0] + u[0] * x + v[0] * y, R[1] + u[1] * x + v[1] * y]);
}

export function buildTriangleBlock(opts = {}) {
  const o = { ...TRI_DEFAULTS, ...opts }, p = STACK_PIN;
  const tri = rightTriangle(o.leg), P = tri.points, H = o.height, S = p.segments;
  const spots = o.pins ? pinSpots(o.leg) : [];
  const positions = [], triangles = [];
  const add = (x, y, z) => (positions.push([x, y, z]), positions.length - 1);
  const ring = ([cx, cy], r, z) => [...Array(S)].map((_, i) => add(cx + r * Math.cos(2 * Math.PI * i / S), cy + r * Math.sin(2 * Math.PI * i / S), z));

  // A face: the outline minus the circles, facing up (top) or down (bottom)
  function face(outline, circles, up) {
    const ids = [...outline, ...circles.flat()];
    const owner = new Map(circles.flatMap((c, k) => c.map(i => [i, k])));
    const d = Delaunator.from(ids.map(i => positions[i]), q => q[0], q => q[1]);
    for (let t = 0; t < d.triangles.length; t += 3) {
      let tr = [ids[d.triangles[t]], ids[d.triangles[t + 1]], ids[d.triangles[t + 2]]];
      const k = owner.get(tr[0]);
      if (k !== undefined && owner.get(tr[1]) === k && owner.get(tr[2]) === k) continue;   // inside a circle
      const [a, b, c] = tr.map(i => positions[i]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-9) continue;
      if ((area > 0) !== up) tr = [tr[0], tr[2], tr[1]];
      triangles.push(tr);
    }
  }
  // Band between two rings; outward = facing away from the axis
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
  // side walls
  P.forEach((_, i) => { const j = (i + 1) % 3; triangles.push([bot[i], bot[j], top[j]], [bot[i], top[j], top[i]]); });

  // pins on top
  const pinBases = spots.map(c => {
    const base = ring(c, p.radius, H);
    let prev = ring(c, p.radius, H + p.height);
    band(base, prev, true);
    for (let k = 1; k < p.domeRings; k++) {
      const a = k / p.domeRings * Math.PI / 2;
      const next = ring(c, p.radius * Math.cos(a), H + p.height + p.radius * Math.sin(a));
      band(prev, next, true); prev = next;
    }
    cap(prev, add(c[0], c[1], H + p.height + p.radius), true);
    return base;
  });
  face(top, pinBases, true);

  // sockets underneath: straight, then a 45° cone
  const Rs = p.radius + p.clearance, Hs = p.height + p.clearance + p.headroom;
  const holes = spots.map(c => {
    const mouth = ring(c, Rs, 0);
    let prev = ring(c, Rs, Hs);
    band(mouth, prev, false);
    const K = 4;
    for (let k = 1; k < K; k++) { const next = ring(c, Rs * (1 - k / K), Hs + Rs * k / K); band(prev, next, false); prev = next; }
    cap(prev, add(c[0], c[1], Hs + Rs), false);
    return mouth;
  });
  face(bot, holes, false);

  const id = `triangle-${o.leg}mm-${o.height}mm${o.pins ? '-stacking' : ''}`;
  return { id, name: 'Triangle block', positions, triangles, smoothTriangles: 0, tri, options: o };
}

// Tilings of the plane by the triangle, edge to edge (legs meet legs,
// hypotenuses meet hypotenuses, so the pins always line up), all on a grid of
// leg-sized squares, each square cut along one diagonal. Each tile is
// returned as its three corners.
//   squares   every square cut the same way: parallel diagonal lines
//   chevrons  the cut flips from row to row: zigzag lines
//   diamonds  the cut flips from square to square: the long sides draw
//             diamonds, and four right angles meet at every other grid point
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
    if (flip) out.push([A, B, C], [A, C, D]);
    else out.push([A, B, D], [B, C, D]);
  }
  return out;
}

// Print plate: `pairs` squares of two triangles each (hypotenuses facing,
// `gap` apart), in a row-major grid. Returns placed meshes.
export function trianglePlate({ pairs = 4, gap = 3, cols = 4, ...opts } = {}) {
  const m = buildTriangleBlock(opts), L = m.options.leg;
  const step = L + gap * 2;
  const out = [];
  for (let k = 0; k < pairs; k++) {
    const ox = (k % cols) * step, oy = Math.floor(k / cols) * step;
    // second triangle: turned 180° about the square's centre, then pushed out along the diagonal
    const d = gap / Math.SQRT2;
    out.push(transformMesh(m, [1, 0, ox, oy], `${m.id}-${2 * k + 1}`));
    out.push(transformMesh(m, [-1, 0, ox + L + d, oy + L + d], `${m.id}-${2 * k + 2}`));
  }
  return out;
}
