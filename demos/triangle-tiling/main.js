// Top view of three edge-to-edge tilings of the triangle unit, side by side:
// black lines on white, each unit's pin as a dot.
import { triangleTiling, unitPin, TILINGS, TRI_DEFAULTS, STACK_PIN } from '../../js/triangle-blocks.js';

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
  html += `<g clip-path="url(#clip-${kind})">` + tiles.map(t => {
    const pts = t.map(([x, y]) => `${(x + cx).toFixed(3)},${(-y + cy).toFixed(3)}`);
    return `<polygon points="${pts.join(' ')}"/>`;
  }).join('') + tiles.map(unitPin).map(([x, y]) =>
    `<circle cx="${(x + cx).toFixed(3)}" cy="${(-y + cy).toFixed(3)}" r="${STACK_PIN.radius}"/>`).join('') + '</g>';
  html += `<rect class="frame" x="${x0}" y="${y0}" width="${W}" height="${H}"/>`;
  html += `<text x="${cx}" y="${y0 + H + 8}">${TILINGS[kind]}</text>`;
});
svg.innerHTML = html;

document.getElementById('lbl-info').textContent =
  `${leg} mm legs · dots: pins, a quarter leg from each right angle, all on one ${leg / 2} mm lattice`;
