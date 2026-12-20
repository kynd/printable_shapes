// Validate every solid: face count, closed/manifold mesh, positive volume,
// fits the sphere, sits on z = 0, and holes don't break into each other.
// Usage: node tools/check.mjs
import { SOLIDS } from '../js/polyhedra.js';
import { buildPrintable, meshStats } from '../js/printable.js';
import { buildBase, buildSloped, cairoPentagon, printPlate, testPair, slopeField, SLOPE_DEFAULTS } from '../js/landscape.js';
import { TERRAINS, buildTerrain, buildWater, terrainField, HOLE } from '../js/terrain.js';
import { PARTS, buildPart } from '../js/parts.js';
import { PIN_DEFAULTS, sideFeatures } from '../js/pins.js';

const v = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len: (a) => Math.hypot(...a),
};

// Closest distance between segments p0-p1 and q0-q1 (sampled; fine for a check)
function segDist(p0, p1, q0, q1) {
  let best = Infinity;
  const N = 40;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const a = p0.map((x, k) => x + (p1[k] - x) * i / N);
    const b = q0.map((x, k) => x + (q1[k] - x) * j / N);
    best = Math.min(best, v.len(v.sub(a, b)));
  }
  return best;
}

let fail = false;
const rows = [];
for (const def of SOLIDS) {
  const m = buildPrintable(def);
  const st = meshStats(m);
  const V = m.vertices;
  const R = Math.max(...V.map(p => v.len(v.sub(p, m.center))));
  const zmin = Math.min(...m.positions.map(p => p[2]));
  const o = m.options;

  // hole axes
  const holes = m.faceList.map(f => {
    const C = f.reduce((s, k) => s.map((x, i) => x + V[k][i]), [0, 0, 0]).map(x => x / f.length);
    const d = v.sub(C, m.center), dl = v.len(d), n = d.map(x => x / dl);
    return { C, n, B: C.map((x, i) => x - n[i] * o.holeDepth), dist: dl };
  });
  // hole-to-hole clearance (wall between neighbouring holes)
  let holeGap = Infinity;
  for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) {
    holeGap = Math.min(holeGap, segDist(holes[i].C, holes[i].B, holes[j].C, holes[j].B) - 2 * o.holeRadius);
  }
  // hole floor to opposite/other faces: material left under each hole floor
  let floorGap = Infinity;
  for (const h of holes) {
    for (const g of holes) {
      if (g === h) continue;
      // distance from hole floor rim to the plane of face g (inside is positive)
      const s = g.dist - v.dot(v.sub(h.B, m.center), g.n) - o.holeRadius;
      floorGap = Math.min(floorGap, s);
    }
  }

  const ok = m.faceList.length === def.faces && st.badEdges === 0 && st.volume > 0 &&
    R <= o.diameter / 2 + 1e-6 && Math.abs(zmin) < 1e-9 && m.minWall > 0 && holeGap > 0 && floorGap > 0;
  if (!ok) fail = true;
  rows.push({
    solid: def.name, faces: `${m.faceList.length}/${def.faces}`,
    edge_mm: m.edge.toFixed(2), height_mm: Math.max(...V.map(p => p[2])).toFixed(2),
    faceWall_mm: m.minWall.toFixed(2), holeGap_mm: holeGap.toFixed(2), floorGap_mm: floorGap.toFixed(2),
    badEdges: st.badEdges, vol_mm3: st.volume.toFixed(0), tris: st.triangles, ok: ok ? 'ok' : 'FAIL',
  });
}
console.table(rows);

// Base shapes: closed prism, 7 mm thick on z = 0, expected angles and edges
for (const [variant, angles, eq25] of [['equilateral', [131.41, 90, 114.30, 114.30, 90], 5]]) {
  const b = buildBase(), st = meshStats(b), pent = b.pentagon;
  const zs = b.positions.map(p => p[2]);
  const ok = st.badEdges === 0 && st.volume > 0 && Math.min(...zs) === 0 && Math.max(...zs) === 7 &&
    pent.angles.every((a, i) => Math.abs(a - angles[i]) < 0.01) &&
    pent.lengths.filter(e => Math.abs(e - 25) < 1e-6).length === eq25;
  console.log(`${b.name}: angles ${pent.angles.map(a => a.toFixed(2)).join('/')}, edges ${pent.lengths.map(e => e.toFixed(2)).join('/')} mm, ${ok ? 'ok' : 'FAIL'}`);
  if (!ok) fail = true;
}

// Sloped tops: closed mesh at default, flat and extreme settings; flat equals the plain block
for (const variant of ['equilateral']) {
  const pent = cairoPentagon();
  for (const o of [{}, { edgeRise: 0, centerRise: 0 }, { thickness: 3, edgeRise: 10, centerRise: 0, edgeCurve: 6, centerCurve: 1 }]) {
    const m = buildSloped(pent, o), st = meshStats(m);
    const flatOk = o.edgeRise === 0 ? Math.abs(st.volume - meshStats(buildBase({ thickness: m.options.thickness })).volume) < 1e-6 : true;
    const ok = st.badEdges === 0 && st.volume > 0 && Math.min(...m.positions.map(p => p[2])) === 0 && flatOk;
    if (!ok) { fail = true; console.log(`Sloped ${variant} ${JSON.stringify(o)}: FAIL`); }
  }
  console.log(`Sloped ${variant}: ok`);
}
// Hollow undersides: closed meshes, roof and walls respected, lighter than solid
for (const variant of ['equilateral']) {
  const pent = cairoPentagon();
  const solid = meshStats(buildSloped(pent)).volume;
  for (const ceiling of ['follow', 'flat']) for (const pillar of [0, 3]) {
    const m = buildSloped(pent, { hollow: true, ceiling, pillar }), st = meshStats(m);
    const ok = st.badEdges === 0 && st.volume > 0 && st.volume < solid;
    if (!ok) fail = true;
    console.log(`Hollow ${variant} ${ceiling} pillar ${pillar}: ${((1 - st.volume / solid) * 100).toFixed(0)}% saved, bridge ${m.cavity.bridge.toFixed(1)} mm, ${ok ? 'ok' : 'FAIL'}`);
  }
}
// Print plate: 8 tiles, every pair at least the gap apart
for (const layout of ['nested', 'side']) {
  const p = printPlate({ gap: 3, layout });
  const ok = p.tiles.length === 8 && p.minGap >= 3 - 1e-6;
  if (!ok) fail = true;
  console.log(`Print plate (${layout}): ${p.tiles.length} tiles, ${p.size.map(v => v.toFixed(1)).join(' × ')} mm, min gap ${p.minGap.toFixed(2)} mm, ${ok ? 'ok' : 'FAIL'}`);
}
// Test pair: 2 tiles, the gap apart, laid along x
{
  const p = testPair({ gap: 3 });
  const ok = p.tiles.length === 2 && Math.abs(p.minGap - 3) < 0.05 && p.size[0] > p.size[1];
  if (!ok) fail = true;
  console.log(`Test pair: ${p.size.map(v => v.toFixed(1)).join(' × ')} mm, gap ${p.minGap.toFixed(2)} mm, ${ok ? 'ok' : 'FAIL'}`);
}
// Terrains: closed meshes; the surface meets every edge at the base's height
// with zero slope; sockets clear of the edges and of each other
for (const variant of ['equilateral']) {
  const pent = cairoPentagon();
  const P = pent.points;
  for (const kind of Object.keys(TERRAINS)) for (const seed of [1, 2]) for (const hollow of [false, true]) {
    const m = buildTerrain(pent, kind, { seed, hollow });
    const st = meshStats(m);
    const { height: hT, holes } = m.field;
    const base = slopeField(pent, SLOPE_DEFAULTS);
    const height = (x, y) => hT(x, y) - base(x, y);     // what the terrain adds to the base
    let edgeErr = 0;
    for (let e = 0; e < 5; e++) {
      const a = P[e], b = P[(e + 1) % 5], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      for (let k = 1; k < 10; k++) {
        const t = k / 10, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        // slope of the terrain's addition across the edge, from a 0.02 mm step inside: should be (almost) flat
        edgeErr = Math.max(edgeErr, Math.abs(height(p[0] + n[0] * 0.02, p[1] + n[1] * 0.02) - height(p[0], p[1])) / 0.02);
      }
    }
    let holeOk = true;
    for (const [i, c] of holes.entries()) {
      for (let e = 0; e < 5; e++) {
        const a = P[e], b = P[(e + 1) % 5], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (((c[0] - a[0]) * -(b[1] - a[1]) + (c[1] - a[1]) * (b[0] - a[0])) / L < HOLE.r + 2.5) holeOk = false;
      }
      for (const d of holes.slice(i + 1)) if (Math.hypot(c[0] - d[0], c[1] - d[1]) < 2 * HOLE.r + 3) holeOk = false;
    }
    if (m.sockets.some(s => s.floor < 1)) holeOk = false;
    for (let e = 0; e < 5; e++) edgeErr = Math.max(edgeErr, Math.abs(height(P[e][0], P[e][1])));   // and zero at the corners
    const ok = st.badEdges === 0 && st.volume > 0 && edgeErr < 0.05 && holeOk && Math.min(...m.positions.map(p => p[2])) >= 0;
    if (!ok) fail = true;
    if (seed === 1) console.log(`Terrain ${kind} ${variant}${hollow ? ' hollow' : ''}: ${m.height.toFixed(1)} mm, ${(st.volume / 1000).toFixed(2)} cm³, added slope at edges ${edgeErr.toFixed(4)}, ${holes.length} sockets, ${ok ? 'ok' : 'FAIL'}`);
    else if (!ok) console.log(`Terrain ${kind} ${variant} seed ${seed}: FAIL`);
  }
  // Water insert: closed, and never inside the bowl
  for (const seed of [1, 2]) {
    const w = buildWater(pent, { seed });
    const { height } = terrainField(pent, 'bowl', { seed });
    let clash = 0;
    for (const p of w.placed.positions) if (p[2] < w.level - 1e-6) clash = Math.min(clash, p[2] - height(p[0], p[1]));
    const ok = meshStats(w.placed).badEdges === 0 && meshStats(w.print).badEdges === 0 && meshStats(w.print).volume > 0 && clash > -0.01;
    if (!ok) fail = true;
    console.log(`Water ${variant} seed ${seed}: ${w.area.toFixed(0)} mm² at ${w.level} mm, ${ok ? 'ok' : 'FAIL'}`);
  }
}
// Parts: closed; support-free ones have no overhang steeper than 45° (grass blades start inside the mound)
for (const p of PARTS) for (const supportFree of [true, false]) for (const seed of p.id.startsWith('round-tree') ? [1, 2, 3] : [1]) {
  const m = buildPart(p.id, { seed, supportFree });
  const st = meshStats(m);
  let worst = 0;
  if (p.id !== 'grass') for (const [a, b, c] of m.triangles) {
    const A = m.positions[a], B = m.positions[b], C = m.positions[c];
    if (Math.min(A[2], B[2], C[2]) < 0.01) continue;
    const u = v.sub(B, A), w = v.sub(C, A);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const L = v.len(n);
    if (L > 1e-12 && n[2] < 0) worst = Math.max(worst, Math.asin(Math.min(1, -n[2] / L)) * 180 / Math.PI);
  }
  const ok = st.badEdges === 0 && st.volume > 0 && (!supportFree || worst <= 46);
  if (!ok) fail = true;
  console.log(`Part ${p.id}${seed > 1 ? ` (seed ${seed})` : ''}${supportFree ? '' : ' (with supports)'}: ${m.height.toFixed(1)} mm tall, worst overhang ${worst.toFixed(0)}°, ${ok ? 'ok' : 'FAIL'}`);
}
// Alignment pins: closed; volume changes by five half pins minus five half
// sockets; each socket's dome stays under the top surface
for (const variant of ['equilateral']) for (const hollow of [false, true]) for (const pins of [{}, { clearance: 0.1 }, { radius: 1, height: 1.2 }, { radius: 1.8, clearance: 0.25 }, { socketTop: 'flat' }, { socketTop: 'pointed' }, { socketTop: 'pointed', radius: 1.8, clearance: 0.25 }]) {
  const pent = cairoPentagon();
  const pin = { ...PIN_DEFAULTS, ...pins };
  const m = buildSloped(pent, { hollow, pins: pin });
  const st = meshStats(m);
  let ok = st.badEdges === 0 && st.volume > 0;
  if (!hollow) {
    const plain = meshStats(buildSloped(pent, {})).volume;
    // half a pin (cylinder, hemisphere) minus half a socket (cylinder, then a 45° cone,
    // a hemisphere, or a sphere segment up to 45°)
    const r = pin.radius, h = pin.height, Rs = r + pin.clearance, zd = sideFeatures(25, pin)[0].zd;
    const pinV = Math.PI * r * r * h + 2 / 3 * Math.PI * r ** 3;
    const hs = Rs * Math.SQRT1_2;
    const sockV = Math.PI * Rs * Rs * zd + (pin.socketTop === 'pointed' ? Math.PI * Rs ** 3 / 3
      : pin.socketTop === 'flat' ? Math.PI * (Rs * Rs * hs - hs ** 3 / 3) : 2 / 3 * Math.PI * Rs ** 3);
    const want = 5 * (pinV - sockV) / 2;
    if (Math.abs(st.volume - plain - want) > Math.abs(want) * 0.05 + 0.5) ok = false;
  }
  // roof over each socket
  const h = slopeField(pent, SLOPE_DEFAULTS);
  let roof = Infinity;
  pent.points.forEach((a, e) => {
    const b = pent.points[(e + 1) % 5], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const sk = sideFeatures(L, pin)[0], u = sk.uc / L;
    roof = Math.min(roof, h(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u) - sk.apex);
  });
  if (roof < 1) ok = false;
  // support-free: on the solid block nothing above the bed overhangs more than 45°, except the cap
  // of a round or flat socket top (above its 45° ring), a bridge no wider than 3.5 mm
  let worst = 0;
  const skf = sideFeatures(25, pin)[0], capZ = skf.bridge ? skf.zd + (pin.radius + pin.clearance) * Math.SQRT1_2 - 1e-6 : Infinity;
  if (skf.bridge > 3.5) ok = false;
  if (!hollow) for (const [a, b, c] of m.triangles) {
    const A = m.positions[a], B = m.positions[b], C = m.positions[c];
    if (Math.min(A[2], B[2], C[2]) < 0.01) continue;
    if (Math.min(A[2], B[2], C[2]) >= capZ) continue;
    const n = (() => { const u = v.sub(B, A), w = v.sub(C, A); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; })();
    const L = v.len(n);
    if (L > 1e-12 && n[2] < 0) worst = Math.max(worst, Math.asin(Math.min(1, -n[2] / L)) * 180 / Math.PI);
  }
  if (worst > 46) ok = false;
  if (!ok) fail = true;
  console.log(`Pins ${variant}${hollow ? ' hollow' : ''} ${JSON.stringify(pins)}: ${(st.volume / 1000).toFixed(2)} cm³, roof over socket ${roof.toFixed(2)} mm${hollow ? '' : `, worst overhang ${worst.toFixed(1)}°`}${skf.bridge ? `, socket cap bridge ${skf.bridge.toFixed(1)} mm` : ''}${m.cavity ? `, bridge ${m.cavity.bridge.toFixed(1)} mm` : ''}, ${ok ? 'ok' : 'FAIL'}`);
}
// Terrain sockets (holes) keep clear of the pin sockets
for (const variant of ['equilateral']) for (const kind of ['plane', 'rounded-peak']) for (const seed of [1, 2, 3]) {
  const pent = cairoPentagon();
  const { holes } = terrainField(pent, kind, { seed });
  let d = Infinity;
  pent.points.forEach((a, e) => {
    const b = pent.points[(e + 1) % 5], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const sk = sideFeatures(L, PIN_DEFAULTS)[0], u = sk.uc / L, c = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
    for (const q of holes) d = Math.min(d, Math.hypot(q[0] - c[0], q[1] - c[1]) - HOLE.r - sk.rings[0][0]);
  });
  const ok = d >= 1;
  if (!ok) { fail = true; console.log(`Holes vs pin sockets ${kind} ${variant} seed ${seed}: ${d.toFixed(2)} mm, FAIL`); }
}
console.log('Holes vs pin sockets: checked');

// Print sets: every set fits the bed, every piece is closed, and no two pieces
// come closer than 1.5 mm (vertex to vertex, seen from above)
{
  const { SETS, buildSet } = await import('../js/print-sets.js');
  for (const s of SETS) for (const runner of [false, true]) {
    const r = buildSet(s.id, { runner });
    const closed = r.items.every(it => meshStats(it.mesh).badEdges === 0);
    const cell = 2, grid = new Map();
    r.items.forEach((it, i) => {
      for (const p of it.mesh.positions) {
        const x = p[0] + it.offset[0], y = p[1] + it.offset[1], k = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push([x, y, it.group ?? i]);   // parts on one runner count as one piece
      }
    });
    let near = Infinity;
    for (const [k, pts] of grid) {
      const [cx, cy] = k.split(',').map(Number);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const other = grid.get(`${cx + dx},${cy + dy}`);
        if (other) for (const a of pts) for (const b of other) if (a[2] !== b[2]) near = Math.min(near, Math.hypot(a[0] - b[0], a[1] - b[1]));
      }
    }
    const linked = !r.runner || r.runner.linked === r.runner.of;
    const ok = r.fits && closed && near >= 1.5 && linked;
    if (!ok) fail = true;
    console.log(`Print set ${s.id}${runner ? ' (with runner)' : ''}: ${r.items.length} pieces${r.runner ? `, runner ties ${r.runner.linked}/${r.runner.of} parts` : ''}, ${r.size.map(v => v.toFixed(0)).join(' × ')} mm, closest pieces ${near === Infinity ? '> 4' : near.toFixed(1)} mm, ${ok ? 'ok' : 'FAIL'}`);
  }
}
// Flat hexagon: closed, every combination
{
  const { buildFlatHexagon } = await import('../js/landscape.js');
  for (const o of [{}, { hollow: true }, { pins: false }, { edge: 15, thickness: 4 }]) {
    const m = buildFlatHexagon(o), st = meshStats(m);
    const ok = st.badEdges === 0 && st.volume > 0;
    if (!ok) fail = true;
    console.log(`Flat hexagon ${m.id}: ${(st.volume / 1000).toFixed(2)} cm³, ${ok ? 'ok' : 'FAIL'}`);
  }
}
// Triangle blocks: every shape closed at default and extreme settings; every
// pin (blocks and tilings) on the quarter-leg lattice; the set plate fits the bed
{
  const { buildTriangleBlock, blockSetPlate, BLOCKS, triangleTiling, TILINGS, RIDGES } = await import('../js/triangle-blocks.js');
  for (const kind of Object.keys(BLOCKS)) for (const o of [{}, { height: 7.5 }, { ridges: false }, { leg: 12, height: 6 }, { leg: 30, height: 40 }]) {
    const m = buildTriangleBlock({ kind, ...o }), st = meshStats(m);
    // bottom and top come in pairs (2v, 2v + 1): the block is at least 1 mm thick everywhere (0 on a peak's
    // long side without ridges); with ridges, the top relief stacks into the recesses underneath
    let thin = Infinity;
    for (let v = 0; v < m.positions.length; v += 2) thin = Math.min(thin, m.positions[v + 1][2] - m.positions[v][2]);
    const minThin = BLOCKS[kind].top && !m.options.ridges ? 0 : Math.min(1, m.options.height / 2);
    const ok = st.badEdges === 0 && st.volume > 0 && Math.min(...m.positions.map(p => p[2])) === 0 && thin >= minThin - 1e-9;
    if (!ok) fail = true;
    if (!ok || !Object.keys(o).length) console.log(`Triangle block ${m.id}: ${(st.volume / 1000).toFixed(2)} cm³, thinnest ${thin.toFixed(2)} mm, ${ok ? 'ok' : 'FAIL'}`);
  }
  // Printing: every block lies on a wall (or a peak's slope) with at most 50 mm² steeper than 45°
  {
    const { layOnSide } = await import('../js/triangle-blocks.js');
    let worst = 0, which = '';
    for (const kind of Object.keys(BLOCKS)) for (const height of [15, 7.5]) {
      const m = layOnSide(buildTriangleBlock({ kind, height }));
      if (m.overhang > worst) { worst = m.overhang; which = `${kind} ${height} mm`; }
    }
    const sideOk = worst <= 50;
    if (!sideOk) fail = true;
    console.log(`Triangle blocks on their sides: most overhang ${worst.toFixed(0)} mm² (${which || 'none'}), ${sideOk ? 'ok' : 'FAIL'}`);
  }
  // Stacking: a block's top relief, minus the height, never rises into the recess of the same spot
  // underneath another block (the recess is the relief plus clearance at every point)
  {
    const a = buildTriangleBlock({ kind: 'square-2' }), H = a.options.height;
    let gap = Infinity;
    for (let v = 0; v < a.positions.length; v += 2) gap = Math.min(gap, a.positions[v][2] - (a.positions[v + 1][2] - H));
    const stackOk = gap >= -1e-9;
    if (!stackOk) fail = true;
    console.log(`Triangle ridges: recesses clear the ridges below by ${gap.toFixed(2)}–${RIDGES.clearance} mm, ${stackOk ? 'ok' : 'FAIL'}`);
  }
  const plate = blockSetPlate(), xs = plate.flatMap(m => m.positions.map(p => p[0]));
  const ys = plate.flatMap(m => m.positions.map(p => p[1]));
  const plateOk = plate.every(m => meshStats(m).badEdges === 0) && Math.max(...xs) - Math.min(...xs) <= 236 && Math.max(...ys) - Math.min(...ys) <= 236;
  if (!plateOk) fail = true;
  console.log(`Triangle block set plate: ${plate.length} blocks, ${(Math.max(...xs) - Math.min(...xs)).toFixed(0)} × ${(Math.max(...ys) - Math.min(...ys)).toFixed(0)} mm, ${plateOk ? 'ok' : 'FAIL'}`);
  // Print set: 4 / units of each block (at least one), one plate per height; footprints at least the gap apart
  const { blockPrintSet, printSetCount, PRINT_SET } = await import('../js/triangle-blocks.js');
  for (const [half, both] of [[false, false], [true, false], [false, true]]) {
  const set = blockPrintSet({ half, both }), want = (both ? 2 : 1) * Object.keys(BLOCKS).reduce((n, k) => n + printSetCount(k), 0);
  const hullOf = (m) => {
    const pts = m.positions.map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (l) => { const h = []; for (const p of l) { while (h.length >= 2 && cr(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop(); h.push(p); } h.pop(); return h; };
    return [...half(pts), ...half([...pts].reverse())];
  };
  const segD = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] ** 2 + d[1] ** 2, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)); return Math.hypot(a[0] + d[0] * u - p[0], a[1] + d[1] * u - p[1]); };
  const separated = (A, B) => [A, B].some(P => P.some((a, i) => { const b = P[(i + 1) % P.length], n = [b[1] - a[1], a[0] - b[0]];
    const pa = Math.max(...P.map(p => p[0] * n[0] + p[1] * n[1])), pb = Math.min(...(P === A ? B : A).map(p => p[0] * n[0] + p[1] * n[1])); return pb > pa; }));
  const dist = (A, B) => separated(A, B) ? Math.min(...A.map(p => Math.min(...B.map((b, i) => segD(p, b, B[(i + 1) % B.length])))), ...B.map(p => Math.min(...A.map((a, i) => segD(p, a, A[(i + 1) % A.length]))))) : 0;
  const hulls = set.map(hullOf);
  let nearest = Infinity;
  for (let i = 0; i < hulls.length; i++) for (let j = i + 1; j < hulls.length; j++) nearest = Math.min(nearest, dist(hulls[i], hulls[j]));
  const sx = set.flatMap(m => m.positions.map(p => p[0])), sy = set.flatMap(m => m.positions.map(p => p[1]));
  const sw = Math.max(...sx) - Math.min(...sx), sh = Math.max(...sy) - Math.min(...sy);
  const setOk = set.length === want && set.every(m => meshStats(m).badEdges === 0) && nearest >= PRINT_SET.gap - 1e-6 && sw <= 236 && sh <= 236;
  if (!setOk) fail = true;
  console.log(`Triangle block print set, ${both ? 'both heights' : half ? 'half height' : 'full height'}: ${set.length} blocks, ${sw.toFixed(0)} × ${sh.toFixed(0)} mm, closest ${nearest.toFixed(1)} mm apart, ${setOk ? 'ok' : 'FAIL'}`);
  }
}
// Wavy blocks: closed; outline star-shaped (the caps are fans from the centre);
// tiles turned at random share their sides exactly; the clearance sets the walls in by it
{
  const { buildWavyBlock, wavyOutline, wavyTiling, WAVY_DEFAULTS } = await import('../js/wavy-blocks.js');
  for (const o of [{}, { amplitude: 0, topWave: 0 }, { side: 12, amplitude: 5, height: 2, topWave: 5 }, { side: 40, amplitude: 5, height: 30 }]) {
    const m = buildWavyBlock(o), st = meshStats(m), out = wavyOutline(m.options);
    const star = out.every((a, i) => { const b = out[(i + 1) % out.length]; return a[0] * b[1] - a[1] * b[0] > 0; });
    const { side, height, topWave } = m.options, area = Math.abs(out.reduce((a, p, i) => { const q = out[(i + 1) % out.length]; return a + p[0] * q[1] - p[1] * q[0]; }, 0)) / 2;
    const N = out.length, thin = Math.min(...out.map((_, i) => m.positions[i + N][2] - m.positions[i][2]));
    const ok = st.badEdges === 0 && st.volume > 0 && star && Math.abs(st.volume - area * height) < 0.01 * area * height && thin >= Math.min(height, 4) - 1e-9;   // as thick as its height on average, nowhere thinner than 4 mm
    if (!ok) fail = true;
    console.log(`Wavy block ${m.id} (wave ${m.options.amplitude} mm, top ${m.options.topWave} mm, thinnest ${thin.toFixed(1)} mm): ${(st.volume / 1000).toFixed(2)} cm³, ${ok ? 'ok' : 'FAIL'}`);
  }
  const tiles = wavyTiling({ turns: 'random', cols: 4, rows: 4, seed: 5 }), L = WAVY_DEFAULTS.side;
  let worst = 0;
  for (const a of tiles) for (const p of a.points) {
    if (Math.abs(p[0] - a.x) > L / 2 - 1e-6 && Math.abs(p[1] - a.y) > L / 2 - 1e-6) continue;    // corners
    const nb = tiles.filter(b => b !== a && Math.hypot(b.x - a.x, b.y - a.y) < L + 1e-6);
    const dx = Math.abs(p[0] - a.x) > Math.abs(p[1] - a.y), side = dx ? Math.sign(p[0] - a.x) : Math.sign(p[1] - a.y);
    const b = nb.find(b => dx ? Math.abs(b.x - a.x - side * L) < 1e-6 && Math.abs(b.y - a.y) < 1e-6 : Math.abs(b.y - a.y - side * L) < 1e-6 && Math.abs(b.x - a.x) < 1e-6);
    if (b) worst = Math.max(worst, Math.min(...b.points.map(q => Math.hypot(q[0] - p[0], q[1] - p[1]))));
  }
  const nominal = wavyOutline(), inset = wavyOutline({ clearance: 0.1 });
  const segD = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], L2 = d[0] ** 2 + d[1] ** 2, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)); return Math.hypot(a[0] + d[0] * u - p[0], a[1] + d[1] * u - p[1]); };
  const gaps = inset.map(p => Math.min(...nominal.map((a, i) => segD(p, a, nominal[(i + 1) % nominal.length]))));
  const fitOk = worst < 1e-9 && Math.min(...gaps) > 0.095 && Math.max(...gaps) < 0.15;
  if (!fitOk) fail = true;
  console.log(`Wavy tiling: sides of randomly turned tiles meet within ${worst.toExponential(1)} mm; walls set in ${Math.min(...gaps).toFixed(3)}–${Math.max(...gaps).toFixed(3)} mm, ${fitOk ? 'ok' : 'FAIL'}`);
}
if (fail) { console.error('Some solids failed checks'); process.exit(1); }
