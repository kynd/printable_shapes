// Top view of the wavy unit tiling a square grid, and the same tiles pulled
// apart. Black lines on white.
import { wavyTiling, WAVY_DEFAULTS } from '../../js/wavy-blocks.js';

const svg = document.getElementById('view');
const side = WAVY_DEFAULTS.side;
const VW = 300, VH = VW * 9 / 16;
svg.setAttribute('viewBox', `${-VW / 2} ${-VH / 2} ${VW} ${VH}`);

const W = 120, H = 120, GAP = 14;
const panels = [[0, 'Tiled'], [5, 'Pulled apart']];          // [space added between tiles (mm), label]
let html = '';
panels.forEach(([spread, label], k) => {
  const cx = (k - (panels.length - 1) / 2) * (W + GAP), cy = -10;
  const x0 = cx - W / 2, y0 = cy - H / 2, f = spread / side;
  html += `<clipPath id="clip-${k}"><rect x="${x0}" y="${y0}" width="${W}" height="${H}"/></clipPath>`;
  const tiles = wavyTiling({ side, cols: 8, rows: 8 });
  html += `<g clip-path="url(#clip-${k})">` + tiles.map(t => `<polygon points="${t.points
    .map(([x, y]) => `${(x + t.x * f + cx).toFixed(3)},${(-(y + t.y * f) + cy).toFixed(3)}`).join(' ')}"/>`).join('') + '</g>';
  html += `<rect class="frame" x="${x0}" y="${y0}" width="${W}" height="${H}"/>`;
  html += `<text x="${cx}" y="${y0 + H + 8}">${label}</text>`;
});
svg.innerHTML = html;
document.getElementById('lbl-info').textContent = `${side} mm squares · ${WAVY_DEFAULTS.amplitude} mm sine wave on every side · any side fits any side`;
