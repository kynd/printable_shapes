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
const stackBtn = barButton(bar, 'Stack of 3', { active: params.has('stack') });
const crossBtn = barButton(bar, 'Crossed top', { active: !params.has('parallel') });
barSpacer(bar);
const playBtn = Object.assign(document.createElement('button'), { className: 'play-btn' });
bar.appendChild(playBtn);
playButton(playBtn, controls);
sliders(document.getElementById('params'), [
  { key: 'side', label: 'Side', min: 12, max: 40, step: 1, unit: 'mm' },
  { key: 'amplitude', label: 'Wave', min: 0, max: 6, step: 0.25, unit: 'mm' },
  { key: 'height', label: 'Height', min: 4, max: 40, step: 1, unit: 'mm' },
  { key: 'topWave', label: 'Top wave', min: 0, max: 5, step: 0.25, unit: 'mm' },
], opts, () => rebuild());

const MAT = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.55, side: THREE.DoubleSide });
const holder = new THREE.Group();
zUp.add(holder);
let objs = [], block = null;

// For display: the walls get their own vertices with smooth normals, the top
// and bottom keep theirs, smooth too (the printed mesh shares the outline, so it stays closed)
function displayMesh(m) {
  const W = m.wallVerts, N = W / 2, P = m.positions, positions = [], triangles = [];
  for (let i = 0; i < W; i++) positions.push(P[i]);
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; triangles.push([i, j, j + N], [i, j + N, i + N]); }
  for (const p of P) positions.push(p);
  for (const t of m.triangles.slice(2 * N)) triangles.push(t.map(v => v + W));
  return { mesh: { positions, triangles }, smoothUpTo: triangles.length };
}

function rebuild() {
  objs.forEach(o => { o.geometry.dispose(); holder.remove(o); });
  objs = [];
  block = buildWavyBlock({ ...opts, cross: crossBtn.classList.contains('active') });
  const { mesh, smoothUpTo } = displayMesh(block);
  const geo = meshGeometry(mesh, smoothUpTo);
  const tiled = tileBtn.classList.contains('active');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const n = tiled ? 3 : 1, layers = stackBtn.classList.contains('active') ? 3 : 1, cross = block.options.cross;
  // each layer up: raised by the height, and a quarter turn round when the top crosses the bottom
  for (let k = 0; k < layers; k++) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const o = new THREE.Mesh(geo, MAT);
    o.position.set((c - (n - 1) / 2) * opts.side, (r - (n - 1) / 2) * opts.side, k * opts.height);
    o.rotation.z = (tiled ? Math.floor(rnd() * 2) * Math.PI : 0) + (cross ? k * Math.PI / 2 : 0);   // half turns keep the waves running on
    holder.add(o); objs.push(o);
  }
  const grams = meshStats(block).volume / 1000 * PLA_DENSITY;
  lblName.textContent = (tiled ? 'Wavy blocks, 3 × 3' : layers > 1 ? 'Wavy blocks' : 'Wavy block') + (layers > 1 ? ', stack of 3' : '');
  lblInfo.textContent = `${opts.side} mm square · ${block.options.amplitude} mm wave${block.options.amplitude < opts.amplitude ? ' (deepest for this size)' : ''} · ${opts.height} mm tall · ${opts.topWave} mm ${cross ? 'crossed ' : ''}top wave · ${opts.clearance} mm clearance · ≈ ${grams.toFixed(1)} g${tiled || layers > 1 ? ' each' : ''}`;
  const d = (tiled ? 3 : layers > 1 ? 2.2 : 1.3) * opts.side / 20, mid = layers * opts.height / 2 + opts.topWave;
  controls.target.set(0, mid, 0);
  camera.position.set(0, 48 * d + mid, 80 * d);
  controls.update();
}

tileBtn.addEventListener('click', () => { tileBtn.classList.toggle('active'); rebuild(); });
stackBtn.addEventListener('click', () => { stackBtn.classList.toggle('active'); rebuild(); });
crossBtn.addEventListener('click', () => { crossBtn.classList.toggle('active'); rebuild(); });
dlBtn.addEventListener('click', () => download(`${block.id}.obj`, toOBJ([{ mesh: block }])));
rebuild();
