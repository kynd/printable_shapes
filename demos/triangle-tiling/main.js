// Top view of three edge-to-edge tilings of the triangle unit, side by side:
// black lines on white, with the ridges (the pyramids' edges) in grey.
import { triangleTiling, TILINGS, TRI_DEFAULTS, RIDGES } from '../../js/triangle-blocks.js';

const svg = document.getElementById('view');
const leg = TRI_DEFAULTS.leg;

// Visible area in mm (16:9), centred on the origin; y flipped so +y is up
const VW = 300, VH = VW * 9 / 16;
svg.setAttribute('viewBox', `${-VW / 2} ${-VH / 2} ${VW} ${VH}`);

const W = 88, H = 100, GAP = 10;          // panel size and spacing, mm
const kinds = Object.keys(TILINGS);
let html = '';
kinds.forEach((kind, k) => {
  const cx = (k - (kinds.length - 1) / 2) * (W + GAP), cy = -16;
  const x0 = cx - W / 2, y0 = cy - H / 2;
  html += `<clipPath id="clip-${kind}"><rect x="${x0}" y="${y0}" width="${W}" height="${H}"/></clipPath>`;
  const tiles = triangleTiling(kind, leg, Math.hypot(W, H) / 2 + leg);
  // the ridges: every pyramid's base square and its two diagonals
  const c = leg / RIDGES.cells, n = Math.ceil(Math.max(W, H) / 2 / c) + 1;
  let ridges = '';
  for (let i = -n; i <= n; i++) {
    ridges += `<line x1="${cx + i * c}" y1="${cy - n * c}" x2="${cx + i * c}" y2="${cy + n * c}"/><line x1="${cx - n * c}" y1="${cy + i * c}" x2="${cx + n * c}" y2="${cy + i * c}"/>`;
    ridges += `<line x1="${cx - n * c}" y1="${cy - (i - n) * c}" x2="${cx + n * c}" y2="${cy - (i + n) * c}"/><line x1="${cx - n * c}" y1="${cy + (i - n) * c}" x2="${cx + n * c}" y2="${cy + (i + n) * c}"/>`;
  }
  html += `<g clip-path="url(#clip-${kind})"><g class="ridge">${ridges}</g>` + tiles.map(t => {
    const pts = t.map(([x, y]) => `${(x + cx).toFixed(3)},${(-y + cy).toFixed(3)}`);
    return `<polygon points="${pts.join(' ')}"/>`;
  }).join('') + '</g>';
  html += `<rect class="frame" x="${x0}" y="${y0}" width="${W}" height="${H}"/>`;
  html += `<text x="${cx}" y="${y0 + H + 8}">${TILINGS[kind]}</text>`;
});
svg.innerHTML = html;

document.getElementById('lbl-info').textContent =
  `${leg} mm legs · grey: the ridges, ${leg / RIDGES.cells} mm pyramids running on across every tile`;
