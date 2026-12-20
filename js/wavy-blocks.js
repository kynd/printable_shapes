// Wavy blocks. The unit is a square whose four sides are each one full period
// of a sine wave, all four the same and running the same way round the tile.
// A full sine period is point-symmetric about its middle, so every side fits
// every other side: tiles fit in a square grid whichever way each one is
// turned. No pins.
//
// The top and bottom carry a 1D cosine wave across the tile (`topWave`), its
// crest through the middle and its troughs along two opposite sides, so tiles
// side by side (or turned half round) continue it. The bottom's runs along x.
// `cross` (default): the top's runs along y, crossing it, so the next block up
// sits on it turned a quarter turn and a stack crosses layer by layer; the
// block is `height` thick on average, ± 2 × topWave. Without it the top is the
// bottom raised by `height`, and blocks stack the same way round.
//
// The corners stay square (each side leaves and enters a corner at the same
// slope). `clearance` moves every wall in along its normal, so neighbours
// printed separately slide together.
export const WAVY_DEFAULTS = { side: 20, amplitude: 2.5, height: 20, topWave: 2.5, cross: true, clearance: 0.1, samples: 48, rings: 8 };
// Deepest wave, as a share of the side: deeper, the corners pinch thin (and the
// outline stops being star-shaped from the centre, which the caps rely on)
export const MAX_WAVE = 0.15;
// Crossed top: thinnest the block may get where the top's trough meets the bottom's crest
export const MIN_THICK = 4;

// The outline, counter-clockwise, centred on the origin: `samples` points per side
export function wavyOutline({ side = WAVY_DEFAULTS.side, amplitude = WAVY_DEFAULTS.amplitude,
  clearance = 0, samples = WAVY_DEFAULTS.samples } = {}) {
  const L = side, A = amplitude, w = 2 * Math.PI / L, pts = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]];    // along the side, and inward
    const c = [-L / 2 * (d[0] + n[0]), -L / 2 * (d[1] + n[1])];                        // the side's start corner
    for (let i = 0; i < samples; i++) {
      const t = i / samples * L, s = A * Math.sin(w * t), ds = A * w * Math.cos(w * t);
      const p = [c[0] + d[0] * t + n[0] * s, c[1] + d[1] * t + n[1] * s];
      // inward normal of the curve; at a corner, the mitre of both sides' normals
      const T = [d[0] + n[0] * ds, d[1] + n[1] * ds], TL = Math.hypot(T[0], T[1]);
      let m = [-T[1] / TL, T[0] / TL];
      if (i === 0) {
        const dp = [Math.cos(a - Math.PI / 2), Math.sin(a - Math.PI / 2)], np = [-dp[1], dp[0]];
        const Tp = [dp[0] + np[0] * A * w, dp[1] + np[1] * A * w], TpL = Math.hypot(Tp[0], Tp[1]);
        const mp = [-Tp[1] / TpL, Tp[0] / TpL], cos = m[0] * mp[0] + m[1] * mp[1];
        m = [(m[0] + mp[0]) / (1 + cos), (m[1] + mp[1]) / (1 + cos)];
      }
      pts.push([p[0] + m[0] * clearance, p[1] + m[1] * clearance]);
    }
  }
  return pts;
}

// The top and bottom wave's height at x (0 at the troughs, 2 × topWave at the crest)
export function topWaveAt(x, { side = WAVY_DEFAULTS.side, topWave = WAVY_DEFAULTS.topWave } = {}) {
  return topWave * (1 + Math.cos(2 * Math.PI * x / side));
}

// One wavy block: { id, positions, triangles, options }. Vertices: the outline
// at the bottom (0..N-1) and top (N..2N-1), then each cap's inner rings
// (shrunk towards the centre; the outline is star-shaped) and its centre.
export function buildWavyBlock(opts = {}) {
  const o = { ...WAVY_DEFAULTS, ...opts }, H = o.height, R = Math.max(1, o.rings);
  o.amplitude = Math.min(o.amplitude, MAX_WAVE * o.side);
  if (o.cross) o.topWave = Math.max(0, Math.min(o.topWave, (H - MIN_THICK) / 2));
  const outline = wavyOutline(o), N = outline.length;
  const zb = (x, y) => topWaveAt(x, o), zt = (x, y) => H + topWaveAt(o.cross ? y : x, o);
  const positions = [...outline.map(([x, y]) => [x, y, zb(x, y)]), ...outline.map(([x, y]) => [x, y, zt(x, y)])];
  const triangles = [];
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; triangles.push([i, j, j + N], [i, j + N, i + N]); }   // walls, facing out
  for (const top of [false, true]) {
    const ring = [Array.from({ length: N }, (_, i) => i + (top ? N : 0))];
    for (let k = 1; k < R; k++) {
      const f = 1 - k / R, start = positions.length;
      outline.forEach(([x, y]) => positions.push([x * f, y * f, (top ? zt : zb)(x * f, y * f)]));
      ring.push(Array.from({ length: N }, (_, i) => start + i));
    }
    const c = positions.length;
    positions.push([0, 0, (top ? zt : zb)(0, 0)]);
    const tri = (a, b, d) => triangles.push(top ? [a, b, d] : [a, d, b]);
    for (let k = 0; k < R; k++) for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, a = ring[k][i], b = ring[k][j];
      if (k === R - 1) { tri(a, b, c); continue; }
      const a2 = ring[k + 1][i], b2 = ring[k + 1][j];
      tri(a, b, b2); tri(a, b2, a2);
    }
  }
  const id = `wavy-block-${o.side}mm-${o.height}mm${o.topWave ? `-wave${o.topWave}${o.cross ? '-crossed' : ''}` : ''}`;
  return { id, name: id, positions, triangles, wallVerts: 2 * N, options: o };
}

// Tiles of a square grid: { x, y, turn } (turn: quarter turns), the outline
// placed at each. `turns`: 'same' (all alike) or 'random' (each turned at random).
export function wavyTiling({ side = WAVY_DEFAULTS.side, amplitude = WAVY_DEFAULTS.amplitude, cols = 5, rows = 5, turns = 'same', seed = 1 } = {}) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const base = wavyOutline({ side, amplitude, clearance: 0 }), tiles = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const turn = turns === 'random' ? Math.floor(rnd() * 4) : 0, a = turn * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
    const x = (c - (cols - 1) / 2) * side, y = (r - (rows - 1) / 2) * side;
    tiles.push({ x, y, turn, points: base.map(([px, py]) => [x + ca * px - sa * py, y + sa * px + ca * py]) });
  }
  return tiles;
}
