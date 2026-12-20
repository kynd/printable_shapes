// Print sets: everything of one filament colour on one plate, ready to slice.
// Blocks are laid out like the print plate (interlocked as in the tiling);
// parts and water inserts go in rows beside them. All of it fits the
// 256 × 256 mm bed of a Bambu Lab P2S with room to spare.
import { cairoPentagon, printPlate, transformMesh } from './landscape.js';
import { buildTerrain, buildWater } from './terrain.js';
import { buildPart, PEG } from './parts.js';

export const BED = 256;          // mm, square
const MARGIN = 10;               // kept clear around the edge of the bed
const GAP = 5;                   // between the things on the plate

// Seeds: copy k of a block uses BLOCK_SEEDS[k], so the first copy is the
// shape the terrain pages show. The water in the blue set uses the same
// seeds as the bowls in the green set, so each insert fits its bowl.
const BLOCK_SEEDS = [3, 5, 7, 9];
// The blue and white sets' waves have their own seeds, so they differ from the yellow set's
const WAVE_SEEDS = { blue: [11, 13, 19, 21], white: [15, 17] };

// item: [what, id, count, seeds (optional), terrain options (optional)]
// The trees in a set: one of each, round and conic (pine), tall and short
const TREES = [['part', 'round-tree-tall', 1], ['part', 'round-tree-short', 1], ['part', 'pine-tall', 1], ['part', 'pine-short', 1]];
export const SETS = [
  { id: 'green', name: 'Green set', color: 0x5d9b4c,
    note: 'Grass-land blocks and their trees.',
    items: [['block', 'plane', 2], ['block', 'rounded-peak', 2], ['block', 'bowl', 2],
      ...TREES, ['part', 'grass', 2]] },
  { id: 'green-2', name: 'Green set 2', color: 0x5d9b4c,
    note: 'Green land with volcanoes.',
    // seeds 7 and 9, so these planes and hills differ from the first green set's
    items: [['block', 'plane', 2, [7, 9]], ['block', 'rounded-peak', 2, [7, 9]], ['block', 'crater-peak', 2, [7, 9]],
      ...TREES, ['part', 'grass', 4]] },
  { id: 'yellow', name: 'Yellow set', color: 0xe2bf45,
    note: 'Dry land and sand dunes.',
    items: [['block', 'plane', 2], ['block', 'rounded-peak', 2], ['block', 'waves', 2],
      ...TREES, ['part', 'grass', 2]] },
  { id: 'blue', name: 'Blue set', color: 0x4a86d0,
    note: 'Ocean waves, calm sea (plain bases), and the water inserts for the green set’s basins.',
    items: [['block', 'waves', 4, WAVE_SEEDS.blue], ['block', 'plane', 2, BLOCK_SEEDS, { holes: false }], ['water', 'bowl', 2]] },
  { id: 'white', name: 'White set', color: 0xf0f0f0,
    note: 'Snow plains, white-capped waves, snowy mountains, snowy trees (the round ones double as smoke) and rocks.',
    items: [['block', 'plane', 2], ['block', 'waves', 2, WAVE_SEEDS.white], ['block', 'pointed-peak', 2],
      ...TREES,
      ['part', 'rock-large', 2], ['part', 'rock-small', 2]] },
  { id: 'red', name: 'Red set', color: 0xcf4436,
    note: 'Volcanic land, with autumn trees and red rocks.',
    // rounded peaks, waves and bowl with their own seeds, so they differ from the other sets'
    items: [['block', 'crater-peak', 2], ['block', 'rounded-peak', 2, [11, 13]], ['block', 'waves', 1, [23]], ['block', 'bowl', 1, [11]],
      ...TREES,
      ['part', 'rock-large', 2], ['part', 'rock-small', 2]] },
];

const bbox = (positions) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of positions) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
};

// Runner: thin bars on the bed that tie the small parts together so they
// can't be knocked over while printing. The bars join the parts' pegs as a
// minimum spanning tree (the shortest total length that links them all),
// skipping any bar that would run through a third peg. Each bar narrows to a
// small gate where it meets a peg, so it snaps or cuts off cleanly.
export const RUNNER = { width: 1.2, height: 0.6, gateWidth: 0.6, gateHeight: 0.4, gateLength: 1.0 };

// Axis-aligned-in-its-own-frame box on the bed from point a to point b (2D), closed, outward-facing
function barMesh(a, b, width, height) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-t[1] * width / 2, t[0] * width / 2];
  const q = [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]];   // CCW
  const positions = [...q.map(([x, y]) => [x, y, 0]), ...q.map(([x, y]) => [x, y, height])];
  const triangles = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; triangles.push([i, j, j + 4], [i, j + 4, i + 4]); }
  return { positions, triangles };
}

// Support legs: the parts stand on a thin peg, so each also gets splayed
// legs, like a tripod: broad feet on the bed well outside the part, each leg
// leaning in to a small tip that just fuses with the underside of the canopy,
// so it snaps off cleanly, like a resin print's supports. The feet are tied
// to each other and to the peg by the runner.
//   width: leg (square); pad: foot pad side at the bed; padH, flareH: pad thickness, flare up to the leg
//   lean: most a leg leans from vertical (degrees); reach: how far past the part's outline the feet may go
export const SUPPORT = { width: 1.6, tip: 0.5, taper: 1.2, bite: 0.15, pad: 4, padH: 0.4, flareH: 1.6,
  lean: 35, reach: 4, minHeight: 2 };

// Lowest downward-facing surface of a mesh straight above (x, y), higher than zMin
function underside(m, x, y, zMin) {
  let best = Infinity;
  for (const t of m.triangles) {
    const a = m.positions[t[0]], b = m.positions[t[1]], c = m.positions[t[2]];
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
    const l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
    const z = l1 * a[2] + l2 * b[2] + (1 - l1 - l2) * c[2];
    if (z < zMin || z >= best) continue;
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) best = z;   // faces down
  }
  return best;
}

const partRadius = (mesh) => { let R = 0; for (const p of mesh.positions) R = Math.max(R, Math.hypot(p[0], p[1])); return R; };

// Where a part's support legs go, in the part's own frame (peg at the origin):
// each leg's tip (under the part) and foot (on the bed), and how far out the feet reach
export function partSupports(mesh, sp = SUPPORT) {
  const R = partRadius(mesh);
  const r = Math.min(4.5, Math.max(2.2, 0.65 * R)), count = R > 4 ? 4 : 3, out = [];
  // small parts get slimmer legs, so they keep clear of the peg
  const width = R > 4 ? sp.width : 1.2, h = width / 2;
  for (let k = 0; k < count; k++) {
    const a = Math.PI / 2 + k * 2 * Math.PI / count, c = Math.cos(a), s = Math.sin(a), x = r * c, y = r * s;
    const zTip = underside(mesh, x, y, 0.7);
    if (!isFinite(zTip) || zTip < sp.minHeight + sp.taper) continue;
    // the leg stops short of the part under all four corners of its top
    // (legs are square to the direction from the peg)
    const zCorner = Math.min(...[[-h, -h], [h, -h], [h, h], [-h, h]].map(([u, v]) => underside(mesh, x + u * c - v * s, y + u * s + v * c, 0.7)));
    const zCol = Math.min(zTip - sp.taper, zCorner - 0.3);
    const flare = Math.min(sp.flareH, zCol / 2);   // short parts get a steeper flare
    // the foot: out along the same direction, as far as the lean and the reach allow
    const out_ = Math.min(Math.tan(sp.lean * Math.PI / 180) * (zCol - flare), R + sp.reach - r);
    const rf = Math.max(r + Math.max(0, out_), PEG.r + 1 + width / 2 + 0.4);
    // the pad keeps 1 mm clear of the peg, so small parts get smaller pads
    const pad = Math.max(width + 0.8, Math.min(sp.pad, 2 * (rf - PEG.r - 1)));
    out.push({ x, y, zTip: zTip + sp.bite, zCol, flare, pad, width, angle: a, fx: rf * c, fy: rf * s });
  }
  const footR = Math.max(0, ...out.map(o => Math.hypot(o.fx, o.fy) + o.pad * Math.SQRT1_2));
  return { r, columns: out, footR };
}

// Closed mesh through horizontal squares [cx, cy, half width, z], bottom to top, turned by angle
function ringsMesh(rings, angle = 0) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const positions = rings.flatMap(([x, y, w, z]) => [[-w, -w], [w, -w], [w, w], [-w, w]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c, z]));
  const n = rings.length, top = 4 * (n - 1);
  const triangles = [[0, 2, 1], [0, 3, 2], [top, top + 1, top + 2], [top, top + 2, top + 3]];
  for (let r = 0; r < top; r += 4) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; triangles.push([r + i, r + j, r + j + 4], [r + i, r + j + 4, r + i + 4]); }
  return { positions, triangles };
}

// One leg: a broad pad on the bed, a flare up to the leg, the leg leaning in
// to the point under the part, then a short taper to the tip
function legMesh({ x, y, zTip, zCol, flare, pad, width, angle, fx, fy }, sp = SUPPORT) {
  return ringsMesh([
    [fx, fy, pad / 2, 0], [fx, fy, pad / 2, sp.padH],
    [fx, fy, width / 2, flare], [x, y, width / 2, zCol],
    [x, y, sp.tip / 2, zTip],
  ], angle);
}

export function buildSupports(part, at, rn = RUNNER) {
  const { columns } = partSupports(part);
  const meshes = [];
  const feet = columns.map(c => [c.fx + at[0], c.fy + at[1]]);
  columns.forEach((c, k) => {
    meshes.push(legMesh({ ...c, x: c.x + at[0], y: c.y + at[1], fx: feet[k][0], fy: feet[k][1] }));
    // spoke from the foot to the peg, with a gate at the peg
    const L = Math.hypot(c.fx, c.fy), g = PEG.r + rn.gateLength, t = [c.fx / L, c.fy / L];
    const p = s => [at[0] + t[0] * s, at[1] + t[1] * s];
    if (L - g > 0.3) meshes.push(barMesh(p(g), feet[k], rn.width, rn.height));
    meshes.push(barMesh(at, p(Math.min(L, g + 0.3)), rn.gateWidth, rn.gateHeight));
  });
  // ring joining the feet
  if (columns.length > 1) feet.forEach((f, k) => meshes.push(barMesh(f, feet[(k + 1) % feet.length], rn.width, rn.height)));
  return { meshes, columns: columns.length };
}

export function buildRunner(pegs, r = RUNNER) {
  const segDist = (p, a, b) => {
    const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] ** 2 + d[1] ** 2;
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2));
    return Math.hypot(a[0] + d[0] * u - p[0], a[1] + d[1] * u - p[1]);
  };
  const clear = (i, j) => pegs.every((p, k) => k === i || k === j || segDist(p, pegs[i], pegs[j]) > PEG.r + r.width);
  // Prim's algorithm
  const inTree = [0], edges = [];
  while (inTree.length < pegs.length) {
    let best = null;
    for (const i of inTree) pegs.forEach((p, j) => {
      if (inTree.includes(j) || !clear(i, j)) return;
      const d = Math.hypot(p[0] - pegs[i][0], p[1] - pegs[i][1]);
      if (!best || d < best.d) best = { i, j, d };
    });
    if (!best) break;                              // nothing reachable without crossing a peg
    edges.push([best.i, best.j]); inTree.push(best.j);
  }
  const parts = [];
  const g = PEG.r + r.gateLength;                  // the bar stops this far from each peg's centre
  for (const [i, j] of edges) {
    const a = pegs[i], b = pegs[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const at = (p, s) => [p[0] + t[0] * s, p[1] + t[1] * s];
    parts.push(barMesh(at(a, g), at(a, L - g), r.width, r.height));
    parts.push(barMesh(a, at(a, g + 0.3), r.gateWidth, r.gateHeight));          // gates overlap the bar a little
    parts.push(barMesh(b, at(a, L - g - 0.3), r.gateWidth, r.gateHeight));
  }
  return { mesh: mergeMeshes(parts.map(m => ({ mesh: m, offset: [0, 0, 0] })), 'runner'), linked: inTree.length, edges };
}

export function mergeMeshes(list, id) {
  const positions = [], triangles = [];
  for (const { mesh, offset } of list) {
    const base = positions.length;
    mesh.positions.forEach(p => positions.push([p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]]));
    mesh.triangles.forEach(t => triangles.push(t.map(v => v + base)));
  }
  return { id, name: id, positions, triangles, flat: true };
}

// The set's pieces as they go into the OBJ: the small parts and their runner
// become one object, so the slicer keeps them together.
export function exportItems(r) {
  const grouped = r.items.filter(it => it.group);
  const rest = r.items.filter(it => !it.group).map(it => ({ mesh: it.mesh, offset: it.offset }));
  if (!grouped.length) return rest;
  return [...rest, { mesh: mergeMeshes(grouped, `${r.set.id}-parts-on-runner`), offset: [0, 0, 0] }];
}

// Builds a set: { items: [{ mesh, offset, kind, group? }], size: [w, h], fits }
//   runner: tie the small parts together on the bed, with support legs (default off)
export function buildSet(id, { runner = false } = {}) {
  const set = SETS.find(s => s.id === id);
  const pent = cairoPentagon();
  const blocks = [], loose = [];
  for (const [what, key, count, seeds = BLOCK_SEEDS, extra = {}] of set.items) for (let k = 0; k < count; k++) {
    if (what === 'block') {
      const seed = seeds[k];
      blocks.push(buildTerrain(pent, key, { seed, ...extra }));
    } else if (what === 'water') {
      loose.push({ mesh: buildWater(pent, { seed: BLOCK_SEEDS[k] }).print, kind: 'water' });
    } else {
      loose.push({ mesh: buildPart(key, { seed: k + 1 }), kind: 'part' });
    }
  }

  const items = [];
  // Blocks: the first n places of the 8-block print plate (interlocked, 4 mm apart)
  let top = 0, left = 0, width = 0;
  if (blocks.length) {
    const tiles = printPlate({ gap: 4 }).tiles.slice(0, blocks.length);
    const placed = blocks.map((m, i) => transformMesh(m, tiles[i].T));
    const b = bbox(placed.flatMap(m => m.positions));
    placed.forEach(m => items.push({ mesh: m, offset: [-b[0], -b[1], 0], kind: 'block' }));
    top = b[3] - b[1] + GAP; width = b[2] - b[0];
  }
  // Everything else in rows under the blocks, tallest footprint first
  const rowW = Math.max(width, 150);
  loose.forEach(it => {
    it.b = bbox(it.mesh.positions);
    // with the runner, a part also needs room for its support feet (peg at the origin)
    if (runner && it.kind === 'part') { const f = partSupports(it.mesh).footR; it.b = [Math.min(it.b[0], -f), Math.min(it.b[1], -f), Math.max(it.b[2], f), Math.max(it.b[3], f)]; }
    it.w = it.b[2] - it.b[0]; it.h = it.b[3] - it.b[1];
  });
  loose.sort((a, b) => b.h - a.h);
  let x = 0, y = top, rowH = 0;
  for (const it of loose) {
    if (x > 0 && x + it.w > rowW) { x = 0; y += rowH + GAP; rowH = 0; }
    items.push({ mesh: it.mesh, offset: [x - it.b[0], y - it.b[1], 0], kind: it.kind });
    x += it.w + GAP; rowH = Math.max(rowH, it.h); width = Math.max(width, x - GAP);
  }
  const height = loose.length ? y + rowH : top - GAP;
  // Centre on the bed's middle (the origin)
  items.forEach(it => { it.offset[0] -= width / 2; it.offset[1] -= height / 2; });
  // names in the OBJ: <set>-<n>-<piece>
  items.forEach((it, i) => { it.mesh = { ...it.mesh, id: `${set.id}-${String(i + 1).padStart(2, '0')}-${it.mesh.id}` }; });
  // Runner under the parts (each part's peg is at its own origin)
  let runnerInfo = null;
  const partItems = items.filter(it => it.kind === 'part');
  if (runner && partItems.length > 1) {
    const rn = buildRunner(partItems.map(it => [it.offset[0], it.offset[1]]));
    partItems.forEach(it => { it.group = 'runner'; });
    let columns = 0;
    const extra = partItems.flatMap(it => {
      const sup = buildSupports(it.mesh, [it.offset[0], it.offset[1]]);
      columns += sup.columns;
      return sup.meshes.map(m => ({ mesh: m, offset: [0, 0, 0] }));
    });
    const mesh = mergeMeshes([{ mesh: rn.mesh, offset: [0, 0, 0] }, ...extra], 'runner');
    items.push({ mesh, offset: [0, 0, 0], kind: 'runner', group: 'runner' });
    runnerInfo = { linked: rn.linked, of: partItems.length, bars: rn.edges.length, columns };
  }
  return { set, items, runner: runnerInfo, size: [width, height], fits: width <= BED - 2 * MARGIN && height <= BED - 2 * MARGIN };
}
