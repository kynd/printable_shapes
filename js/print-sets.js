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

// Support pillars: the parts stand on a thin peg, so each also gets three
// slim columns from the bed up to the underside of its canopy, tied to the
// runner at the foot. Each column narrows to a small tip that just fuses with
// the part, so it snaps off cleanly, like a resin print's supports.
export const SUPPORT = { width: 1.2, tip: 0.5, taper: 1.2, bite: 0.15, count: 3, minHeight: 2 };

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

// Where a part's support columns go, in the part's own frame (peg at the origin)
export function partSupports(mesh, sp = SUPPORT) {
  let R = 0;
  for (const p of mesh.positions) R = Math.max(R, Math.hypot(p[0], p[1]));
  const r = Math.min(4.5, Math.max(2.2, 0.65 * R)), out = [];
  for (let k = 0; k < sp.count; k++) {
    const a = Math.PI / 2 + k * 2 * Math.PI / sp.count, x = r * Math.cos(a), y = r * Math.sin(a);
    const zTip = underside(mesh, x, y, 0.7);
    // the column stops short of the part under all four corners of its top
    const h = sp.width / 2;
    const zCorner = Math.min(...[[-h, -h], [h, -h], [h, h], [-h, h]].map(([dx, dy]) => underside(mesh, x + dx, y + dy, 0.7)));
    if (!isFinite(zTip) || zTip < sp.minHeight + sp.taper) continue;
    out.push({ x, y, zTip: zTip + sp.bite, zCol: Math.min(zTip - sp.taper, zCorner - 0.3) });
  }
  return { r, columns: out };
}

// One support column: a square column, then a taper to the tip
function columnMesh({ x, y, zTip, zCol }, sp = SUPPORT) {
  const sq = (w, z) => [[-w, -w], [w, -w], [w, w], [-w, w]].map(([dx, dy]) => [x + dx, y + dy, z]);
  const positions = [...sq(sp.width / 2, 0), ...sq(sp.width / 2, zCol), ...sq(sp.tip / 2, zTip)];
  const triangles = [[0, 2, 1], [0, 3, 2], [8, 9, 10], [8, 10, 11]];
  for (const r of [0, 4]) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; triangles.push([r + i, r + j, r + j + 4], [r + i, r + j + 4, r + i + 4]); }
  return { positions, triangles };
}

export function buildSupports(part, at, rn = RUNNER) {
  const { r, columns } = partSupports(part);
  const meshes = [];
  const feet = columns.map(c => [c.x + at[0], c.y + at[1]]);
  columns.forEach((c, k) => {
    meshes.push(columnMesh({ ...c, x: feet[k][0], y: feet[k][1] }));
    // spoke from the foot towards the peg, with a gate at the peg
    const g = PEG.r + rn.gateLength, L = r, t = [(feet[k][0] - at[0]) / L, (feet[k][1] - at[1]) / L];
    const p = s => [at[0] + t[0] * s, at[1] + t[1] * s];
    if (L - g > 0.3) meshes.push(barMesh(p(g), feet[k], rn.width, rn.height));
    meshes.push(barMesh(at, p(Math.min(L, g + 0.3)), rn.gateWidth, rn.gateHeight));
  });
  // ring joining the feet, when it passes clear of the peg
  if (columns.length > 1 && r / 2 > PEG.r + rn.width) feet.forEach((f, k) => meshes.push(barMesh(f, feet[(k + 1) % feet.length], rn.width, rn.height)));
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
//   runner: tie the small parts together on the bed (default on)
export function buildSet(id, { runner = true } = {}) {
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
  loose.forEach(it => { it.b = bbox(it.mesh.positions); it.w = it.b[2] - it.b[0]; it.h = it.b[3] - it.b[1]; });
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
