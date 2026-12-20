// Triangle blocks: the 15 mm unit (a right isosceles triangle stood up as a
// pillar) and blocks made of whole units, with one dome pin per unit on top
// and a matching dimple underneath.
//   ?shape=<kind>|all   which block (all: one of each, as a print plate)
import * as THREE from 'three';
import { buildTriangleBlock, blockSetPlate, BLOCKS, TRI_DEFAULTS } from '../../js/triangle-blocks.js';
import { toOBJ, meshStats } from '../../js/printable.js';
import { setupScene, meshGeometry, download, playButton, barButton, barSep, barSpacer, sliders, PLA_DENSITY } from '../../js/demo-common.js';

const params = new URLSearchParams(location.search);
let shape = BLOCKS[params.get('shape')] || params.get('shape') === 'all' ? params.get('shape') : 'unit';
const canvas = document.getElementById('canvas');
const bar = document.getElementById('bar');
const lblName = document.getElementById('lbl-name');
const lblInfo = document.getElementById('lbl-info');
const { camera, controls, zUp } = setupScene(canvas);

const opts = { ...TRI_DEFAULTS };
const sel = Object.assign(document.createElement('select'), { className: 'bar-select' });
sel.setAttribute('aria-label', 'Block');
sel.innerHTML = [...Object.entries(BLOCKS).map(([k, b]) => [k, `${b.name} (${b.units.length})`]), ['all', 'All blocks']]
  .map(([k, n]) => `<option value="${k}"${k === shape ? ' selected' : ''}>${n}</option>`).join('');
bar.appendChild(sel);
barSep(bar);
const dlBtn = barButton(bar, 'Download OBJ', { active: true });
barSep(bar);
const pinsBtn = barButton(bar, 'Pins', { active: opts.pins });
const stackBtn = barButton(bar, 'Stack of 3');
const flipBtn = barButton(bar, 'Show underside');
barSpacer(bar);
const playBtn = Object.assign(document.createElement('button'), { className: 'play-btn' });
bar.appendChild(playBtn);
playButton(playBtn, controls);
sliders(document.getElementById('params'), [
  { key: 'leg', label: 'Unit legs', min: 12, max: 30, step: 0.5, unit: 'mm' },
  { key: 'height', label: 'Height', min: 5, max: 40, step: 1, unit: 'mm' },
], opts, () => rebuild());

const MAT = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.55, side: THREE.DoubleSide });
const holder = new THREE.Group();
zUp.add(holder);
let objs = [], meshes = [], centre = [0, 0];

function rebuild() {
  objs.forEach(o => { o.geometry.dispose(); holder.remove(o); });
  const all = shape === 'all';
  meshes = all ? blockSetPlate(opts) : [buildTriangleBlock({ ...opts, kind: shape })];
  const n = !all && stackBtn.classList.contains('active') ? 3 : 1;
  objs = [];
  for (const m of meshes) {
    const geo = meshGeometry(m, 0);
    for (let k = 0; k < n; k++) {
      const o = new THREE.Mesh(geo, MAT);
      o.position.z = k * (opts.height + (n > 1 ? 4 : 0));     // a stack, lifted a little so the pins show
      holder.add(o); objs.push(o);
    }
  }
  // centre the footprint
  const xs = meshes.flatMap(m => m.positions.map(p => p[0])), ys = meshes.flatMap(m => m.positions.map(p => p[1]));
  centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const grams = meshes.reduce((s, m) => s + meshStats(m).volume, 0) / 1000 * PLA_DENSITY;
  const units = meshes.reduce((s, m) => s + BLOCKS[m.options.kind].units.length, 0);
  lblName.textContent = all ? 'All blocks' : BLOCKS[shape].name;
  lblInfo.textContent = `${units} unit${units > 1 ? 's' : ''} · ${opts.leg} mm legs · ${opts.height} mm tall${opts.pins ? ` · ${units} dome pin${units > 1 ? 's' : ''} ⌀3 mm` : ''} · ≈ ${grams.toFixed(1)} g PLA (solid)`;
  frame(all ? 2.6 : n > 1 ? 2.2 : 1.2, n > 1 ? 3 * opts.height + 8 : opts.height);
  applyFlip();
}
function frame(d, h) {
  controls.target.set(0, h / 2, 0);
  camera.position.set(0, 48 * d + h / 2, 80 * d);
  controls.update();
}
function applyFlip() {
  const f = flipBtn.classList.contains('active');
  holder.rotation.x = f ? Math.PI : 0;
  holder.position.z = f ? opts.height : 0;
  holder.position.x = -centre[0];
  holder.position.y = f ? centre[1] : -centre[1];
}

sel.addEventListener('change', () => { shape = sel.value; rebuild(); });
pinsBtn.addEventListener('click', () => { opts.pins = !opts.pins; pinsBtn.classList.toggle('active', opts.pins); rebuild(); });
flipBtn.addEventListener('click', () => { flipBtn.classList.toggle('active'); applyFlip(); });
stackBtn.addEventListener('click', () => { stackBtn.classList.toggle('active'); rebuild(); });
dlBtn.addEventListener('click', () => download(shape === 'all' ? `triangle-blocks-all-${opts.leg}mm-${opts.height}mm.obj` : `${meshes[0].id}.obj`,
  toOBJ(meshes.map(m => ({ mesh: m })))));
rebuild();
