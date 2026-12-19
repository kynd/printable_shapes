// Triangle block: right isosceles triangle (20 mm legs) stood up as a 20 mm pillar,
// with alignment pins and sockets on every side.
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
const pinsBtn = barButton(bar, 'Alignment pins', { active: opts.pins });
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
const obj = new THREE.Mesh(new THREE.BufferGeometry(), MAT);
holder.add(obj);
let mesh = null;

function rebuild() {
  mesh = buildTriangleBlock(opts);
  meshGeometry(mesh, mesh.smoothTriangles ?? 0, obj.geometry);
  const st = meshStats(mesh);
  lblName.textContent = 'Triangle block';
  lblInfo.textContent = `${opts.leg} mm legs at 90° · ${opts.height} mm tall${opts.pins ? ' · ⌀2.4 mm pins, ⌀2.8 mm sockets' : ''} · ≈ ${(st.volume / 1000 * PLA_DENSITY).toFixed(1)} g of PLA (solid)`;
  applyFlip();
}
function applyFlip() {
  const f = flipBtn.classList.contains('active');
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
dlBtn.addEventListener('click', () => download(`${mesh.id}.obj`, toOBJ([{ mesh }])));
plateBtn.addEventListener('click', () => {
  const plate = trianglePlate(opts);
  download(`${mesh.id}-plate-8.obj`, toOBJ(plate.map(m => ({ mesh: m }))));
});
rebuild();
