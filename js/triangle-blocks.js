// Triangle blocks: a right isosceles triangle (two 20 mm legs at 90°, the
// other corners 45°) stood up as a 20 mm tall pillar, with the same alignment
// pins and sockets as the landscape blocks (js/pins.js) on every side.
import { buildSloped, transformMesh } from './landscape.js';

export const TRI_DEFAULTS = { leg: 20, height: 20, pins: true, hollow: false };

// Corners counter-clockwise: right angle at the origin, legs along +x and +y.
export function rightTriangle(leg = 20) {
  return { points: [[0, 0], [leg, 0], [0, leg]] };
}

export function buildTriangleBlock(opts = {}) {
  const o = { ...TRI_DEFAULTS, ...opts };
  const tri = rightTriangle(o.leg);
  const mesh = buildSloped(tri, { thickness: o.height, edgeRise: 0, centerRise: 0, pins: o.pins, hollow: o.hollow, pillar: 0, rings: 4 });
  const id = `triangle-${o.leg}mm-${o.height}mm${o.pins ? '-pins' : ''}${o.hollow ? '-hollow' : ''}`;
  return { ...mesh, id, name: 'Triangle block', tri, options: o };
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
  const step = L + gap * 2 + 2;            // room for the pins that stand out of each side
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
