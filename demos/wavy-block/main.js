// Wavy block: a square slab whose four sides are each one period of a sine
// wave, so every side fits every other. Optionally a 3 × 3 patch of them,
// each turned a random quarter turn (they look the same any way round).
//   ?tiled   start with the 3 × 3 patch
import * as THREE from 'three';
import { buildWavyBlock, WAVY_DEFAULTS } from '../../js/wavy-blocks.js';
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
const tileBtn = barButton(bar, '3 × 3', { active: params.has('tiled') });
barSpacer(bar);
const playBtn = Object.assign(document.createElement('button'), { className: 'play-btn' });
bar.appendChild(playBtn);
playButton(playBtn, controls);
sliders(document.getElementById('params'), [
  { key: 'side', label: 'Side', min: 12, max: 40, step: 1, unit: 'mm' },
  { key: 'amplitude', label: 'Wave', min: 0, max: 6, step: 0.25, unit: 'mm' },
  { key: 'height', label: 'Height', min: 2, max: 30, step: 1, unit: 'mm' },
], opts, () => rebuild());

const MAT = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.55, side: THREE.DoubleSide });
const holder = new THREE.Group();
zUp.add(holder);
let objs = [], block = null;

// For display: the walls get their own vertices with smooth normals, the top
// and bottom flat ones (the printed mesh shares them, so it stays closed)
function displayMesh(m) {
  const N = (m.positions.length - 2) / 2, P = m.positions, positions = [], triangles = [];
  for (let i = 0; i < 2 * N; i++) positions.push(P[i]);
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; triangles.push([i, j, j + N], [i, j + N, i + N]); }
  const smoothUpTo = triangles.length;
  const b = positions.length;
  for (let i = 0; i < 2 * N + 2; i++) positions.push(P[i]);
  const cb = b + 2 * N, ct = cb + 1;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; triangles.push([cb, b + j, b + i], [ct, b + i + N, b + j + N]); }
  return { mesh: { positions, triangles }, smoothUpTo };
}

function rebuild() {
  objs.forEach(o => { o.geometry.dispose(); holder.remove(o); });
  objs = [];
  block = buildWavyBlock(opts);
  const { mesh, smoothUpTo } = displayMesh(block);
  const geo = meshGeometry(mesh, smoothUpTo);
  const tiled = tileBtn.classList.contains('active');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = tiled ? 3 : 1;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const o = new THREE.Mesh(geo, MAT);
    o.position.set((c - (n - 1) / 2) * opts.side, (r - (n - 1) / 2) * opts.side, 0);
    o.rotation.z = tiled ? Math.floor(rnd() * 4) * Math.PI / 2 : 0;
    holder.add(o); objs.push(o);
  }
  const grams = meshStats(block).volume / 1000 * PLA_DENSITY;
  lblName.textContent = tiled ? 'Wavy blocks, 3 × 3' : 'Wavy block';
  lblInfo.textContent = `${opts.side} mm square · ${block.options.amplitude} mm wave${block.options.amplitude < opts.amplitude ? ' (deepest for this size)' : ''} · ${opts.height} mm tall · ${opts.clearance} mm clearance per side · ≈ ${grams.toFixed(1)} g PLA (solid)${tiled ? ' each' : ''}`;
  const d = (tiled ? 3 : 1.3) * opts.side / 20;
  controls.target.set(0, opts.height / 2, 0);
  camera.position.set(0, 48 * d + opts.height, 80 * d);
  controls.update();
}

tileBtn.addEventListener('click', () => { tileBtn.classList.toggle('active'); rebuild(); });
dlBtn.addEventListener('click', () => download(`${block.id}.obj`, toOBJ([{ mesh: block }])));
rebuild();
