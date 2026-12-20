// Triangle block: right isosceles triangle (20 mm legs) stood up as a 20 mm pillar,
// with two pins on top and two sockets underneath, so blocks stack in line.
import * as THREE from 'three';
import { buildTriangleBlock, trianglePlate, TRI_DEFAULTS } from '../../js/triangle-blocks.js';
import { toOBJ, meshStats } from '../../js/printable.js';
import { setupScene, meshGeometry, download, playButton, barButton, barSep, barSpacer, sliders, PLA_DENSITY } from '../../js/demo-common.js';

const canvas = document.getElementById('canvas');
const bar = document.getElementById('bar');
const lblName = document.getElementById('lbl-name');
const lblInfo = document.getElementById('lbl-info');
const { camera, controls, zUp } = setupScene(canvas);

const opts = { ...TRI_DEFAULTS };
const dlBtn = barButton(bar, 'Download OBJ', { active: true });
const plateBtn = barButton(bar, 'Download plate of 8', { active: true });
barSep(bar);
const pinsBtn = barButton(bar, 'Stacking pins', { active: opts.pins });
const stackBtn = barButton(bar, 'Stack of 3');
const flipBtn = barButton(bar, 'Show underside');
barSpacer(bar);
const playBtn = Object.assign(document.createElement('button'), { className: 'play-btn' });
bar.appendChild(playBtn);
playButton(playBtn, controls);
sliders(document.getElementById('params'), [
  { key: 'leg', label: 'Legs', min: 15, max: 40, step: 1, unit: 'mm' },
  { key: 'height', label: 'Height', min: 5, max: 40, step: 1, unit: 'mm' },
], opts, () => rebuild());

const MAT = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.55, side: THREE.DoubleSide });
const holder = new THREE.Group();
zUp.add(holder);
const geo = new THREE.BufferGeometry();
const stack = [0, 1, 2].map(k => { const o = new THREE.Mesh(geo, MAT); holder.add(o); return o; });
let mesh = null;

function rebuild() {
  mesh = buildTriangleBlock(opts);
  meshGeometry(mesh, mesh.smoothTriangles ?? 0, geo);
  const st = meshStats(mesh);
  lblName.textContent = 'Triangle block';
  lblInfo.textContent = `${opts.leg} mm legs · ${opts.height} mm tall${opts.pins ? ' · 2 stacking pins ⌀2.4 mm' : ''} · ≈ ${(st.volume / 1000 * PLA_DENSITY).toFixed(1)} g PLA (solid)`;
  applyFlip();
}
function applyFlip() {
  const f = flipBtn.classList.contains('active'), n = stackBtn.classList.contains('active') ? 3 : 1;
  // a stack: each block lifted a little above the one below, so the pins show
  stack.forEach((o, k) => { o.visible = k < n; o.position.z = k * (opts.height + (n > 1 ? 4 : 0)); });
  holder.rotation.x = f ? Math.PI : 0;
  holder.position.z = f ? opts.height : 0;
  // centre the triangle (its right angle is at the origin)
  holder.position.x = -opts.leg / 3;
  holder.position.y = f ? opts.leg / 3 : -opts.leg / 3;
}

controls.target.set(0, opts.height / 2, 0);
camera.position.set(0, 60, 95);
pinsBtn.addEventListener('click', () => { opts.pins = !opts.pins; pinsBtn.classList.toggle('active', opts.pins); rebuild(); });
flipBtn.addEventListener('click', () => { flipBtn.classList.toggle('active'); applyFlip(); });
stackBtn.addEventListener('click', () => {
  const on = stackBtn.classList.toggle('active');
  // frame the whole stack (scene y is up)
  const h = on ? 3 * opts.height + 8 : opts.height, d = on ? 2.2 : 1;
  controls.target.set(0, h / 2, 0);
  camera.position.set(0, 60 * d * 0.8 + h / 2, 95 * d);
  controls.update();
  applyFlip();
});
dlBtn.addEventListener('click', () => download(`${mesh.id}.obj`, toOBJ([{ mesh }])));
plateBtn.addEventListener('click', () => {
  const plate = trianglePlate(opts);
  download(`${mesh.id}-plate-8.obj`, toOBJ(plate.map(m => ({ mesh: m }))));
});
rebuild();
