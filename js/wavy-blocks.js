// Wavy blocks. The unit is a square whose four sides are each one full period
// of a sine wave, all four the same and running the same way round the tile.
// A full sine period is point-symmetric about its middle, so every side fits
// every other side: tiles fit in a square grid whichever way each one is
// turned. Plain slab: flat top and bottom, straight walls, no pins.
//
// The corners stay square (each side leaves and enters a corner at the same
// slope). `clearance` moves every wall in along its normal, so neighbours
// printed separately slide together.
export const WAVY_DEFAULTS = { side: 20, amplitude: 2.5, height: 10, clearance: 0.1, samples: 48 };
// Deepest wave, as a share of the side: deeper, the corners pinch thin (and the
// outline stops being star-shaped from the centre, which the caps rely on)
export const MAX_WAVE = 0.15;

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

// One wavy block: { id, positions, triangles, options }
export function buildWavyBlock(opts = {}) {
  const o = { ...WAVY_DEFAULTS, ...opts }, H = o.height;
  o.amplitude = Math.min(o.amplitude, MAX_WAVE * o.side);
  const outline = wavyOutline(o), N = outline.length;
  const positions = [...outline.map(([x, y]) => [x, y, 0]), ...outline.map(([x, y]) => [x, y, H]), [0, 0, 0], [0, 0, H]];
  const cb = 2 * N, ct = 2 * N + 1, triangles = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    triangles.push([i, j, j + N], [i, j + N, i + N]);   // wall (outline is counter-clockwise: faces out)
    triangles.push([cb, j, i]);                          // bottom, facing down (the outline is star-shaped from the centre)
    triangles.push([ct, i + N, j + N]);                  // top, facing up
  }
  const id = `wavy-block-${o.side}mm-${o.height}mm`;
  return { id, name: id, positions, triangles, flat: true, options: o };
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
