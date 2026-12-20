// Wavy block: a cube whose six faces are the same wavy surface, so any face
// fits any other. Optionally a 2 × 2 × 2 stack of them, each turned at random,
// pulled a little apart so the faces show.
//   ?stack   start with the stack
import * as THREE from 'three';
import { buildWavyBlock, cubeTurns, WAVY_DEFAULTS, MAX_WAVE } from '../../js/wavy-blocks.js';
import { toOBJ, meshStats } from '../../js/printable.js';
import { setupScene, meshGeometry, download, playButton, barButton, barSep, barSpacer, sliders, PLA_DENSITY } from '../../js/demo-common.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('canvas');
const bar = document.getElementById('bar');
const lblName = document.getElementById('lbl-name');
const lblInfo = document.getElementById('lbl-info');
const { camera, controls, zUp } = setupScene(canvas);

const opts = { ...WAVY_DEFAULTS };
const dlBtn = barButton(bar, 'Download OBJ', { active: true });
barSep(bar);
const stackBtn = barButton(bar, '2 × 2 × 2, pulled apart', { active: params.has('stack') });
barSpacer(bar);
const playBtn = Object.assign(document.createElement('button'), { className: 'play-btn' });
bar.appendChild(playBtn);
playButton(playBtn, controls);
sliders(document.getElementById('params'), [
  { key: 'side', label: 'Side', min: 12, max: 40, step: 1, unit: 'mm' },
  { key: 'wave', label: 'Wave', min: 0, max: 4, step: 0.25, unit: 'mm' },
], opts, () => rebuild());

const MAT = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.55, side: THREE.DoubleSide });
const holder = new THREE.Group();
zUp.add(holder);
let objs = [], block = null;

// For display: each face gets its own vertices (smooth within the face, sharp edges)
function displayMesh(m) {
  const positions = [], triangles = [];
  for (const f of m.faces) {
    const map = new Map();
    for (let t = f.start; t < f.start + f.count; t++) triangles.push(m.triangles[t].map(i => {
      if (!map.has(i)) { map.set(i, positions.length); positions.push(m.positions[i]); }
      return map.get(i);
    }));
  }
  return { positions, triangles };
}

function rebuild() {
  objs.forEach(o => { o.geometry.dispose(); holder.remove(o); });
  objs = [];
  block = buildWavyBlock(opts);
  const shown = buildWavyBlock({ ...opts, centred: true });
  const geo = meshGeometry(displayMesh(shown));
  const stack = stackBtn.classList.contains('active');
  const turns = cubeTurns(), L = opts.side, gap = stack ? 6 : 0;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = stack ? 2 : 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const o = new THREE.Mesh(geo, MAT);
    const M = stack ? turns[Math.floor(rnd() * 24)] : turns[0];
    o.matrixAutoUpdate = false;
    const c = (v) => (v - (n - 1) / 2) * (L + gap);
    o.matrix.set(M[0][0], M[0][1], M[0][2], c(i), M[1][0], M[1][1], M[1][2], c(j), M[2][0], M[2][1], M[2][2], c(k) + (n * L + (n - 1) * gap) / 2, 0, 0, 0, 1);
    holder.add(o); objs.push(o);
  }
  const w = block.options.wave, grams = meshStats(block).volume / 1000 * PLA_DENSITY;
  lblName.textContent = stack ? 'Wavy blocks, 2 × 2 × 2' : 'Wavy block';
  lblInfo.textContent = `${L} mm cube · ${w} mm wave${w < opts.wave ? ' (deepest for this size)' : ''} on all six faces · ${opts.clearance} mm clearance · ≈ ${grams.toFixed(1)} g PLA (solid)${stack ? ' each' : ''}`;
  const d = (stack ? 2.6 : 1.5) * L / 20, h = stack ? 2 * L + gap : L;
  controls.target.set(0, h / 2, 0);
  camera.position.set(40 * d, 40 * d + h / 2, 75 * d);
  controls.update();
}

stackBtn.addEventListener('click', () => { stackBtn.classList.toggle('active'); rebuild(); });
dlBtn.addEventListener('click', () => download(`${block.id}.obj`, toOBJ([{ mesh: block }])));
rebuild();
