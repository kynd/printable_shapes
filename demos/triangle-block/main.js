// Triangle blocks: the 15 mm unit (a right isosceles triangle stood up as a
// pillar) and blocks made of whole units, with pyramid ridges on top and the
// matching recesses underneath, so stacked blocks nest in line.
//   ?shape=<kind>|<type>|all|set|set-both   which block (type: flat, peak, pyramid or slope: that type's blocks at
//   both heights; all: one of each; set: the print set, 4 / units of each, packed; with ?half, the half-height plate)
import * as THREE from 'three';
import { buildTriangleBlock, blockSetPlate, blockPrintSet, layOnSide, BLOCKS, BLOCK_TYPES, TRI_DEFAULTS, RIDGES } from '../../js/triangle-blocks.js';
import { toOBJ, meshStats } from '../../js/printable.js';
import { setupScene, meshGeometry, download, playButton, barButton, barSep, barSpacer, sliders, PLA_DENSITY } from '../../js/demo-common.js';

const params = new URLSearchParams(location.search);
let shape = BLOCKS[params.get('shape')] || BLOCK_TYPES[params.get('shape')] || ['all', 'set', 'set-both'].includes(params.get('shape')) ? params.get('shape') : 'unit';
const canvas = document.getElementById('canvas');
const bar = document.getElementById('bar');
const lblName = document.getElementById('lbl-name');
const lblInfo = document.getElementById('lbl-info');
const { camera, controls, zUp } = setupScene(canvas);

const opts = { ...TRI_DEFAULTS };
const sel = Object.assign(document.createElement('select'), { className: 'bar-select' });
sel.setAttribute('aria-label', 'Block');
sel.innerHTML = [...Object.entries(BLOCKS).map(([k, b]) => [k, `${b.name} (${b.units.length})`]), ...Object.entries(BLOCK_TYPES).map(([k, t]) => [k, `${t.name}, both heights`]), ['all', 'All blocks'], ['set', 'Print set'], ['set-both', 'Print set, both heights']]
  .map(([k, n]) => `<option value="${k}"${k === shape ? ' selected' : ''}>${n}</option>`).join('');
bar.appendChild(sel);
barSep(bar);
const dlBtn = barButton(bar, 'Download OBJ', { active: true });
barSep(bar);
const pinsBtn = barButton(bar, 'Ridges', { active: opts.ridges });
const halfBtn = barButton(bar, 'Half height');
const stackBtn = barButton(bar, 'Stack of 3');
const flipBtn = barButton(bar, 'Show underside');
barSpacer(bar);
const playBtn = Object.assign(document.createElement('button'), { className: 'play-btn' });
bar.appendChild(playBtn);
playButton(playBtn, controls);
sliders(document.getElementById('params'), [
  { key: 'leg', label: 'Unit legs', min: 12, max: 30, step: 0.5, unit: 'mm' },
  { key: 'height', label: 'Height', min: 8, max: 40, step: 1, unit: 'mm' },
], opts, () => rebuild());

const MAT = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, roughness: 0.55, side: THREE.DoubleSide });
const holder = new THREE.Group();
zUp.add(holder);
let objs = [], meshes = [], centre = [0, 0];

function rebuild() {
  objs.forEach(o => { o.geometry.dispose(); holder.remove(o); });
  const set = shape === 'set' || shape === 'set-both', type = BLOCK_TYPES[shape] ? shape : null, all = shape === 'all' || set || !!type;
  const half = halfBtn.classList.contains('active'), h = half ? opts.height / 2 : opts.height;
  meshes = set ? blockPrintSet({ ...opts, half, both: shape === 'set-both' }) : all ? blockSetPlate({ ...opts, type, upright: true }) : [buildTriangleBlock({ ...opts, height: h, kind: shape })];
  const n = !all && stackBtn.classList.contains('active') ? 3 : 1;
  objs = [];
  for (const m of meshes) {
    const geo = meshGeometry(m, 0);
    for (let k = 0; k < n; k++) {
      const o = new THREE.Mesh(geo, MAT);
      o.position.z = k * (h + (n > 1 ? 4 : 0));     // a stack, lifted a little so the pins show
      holder.add(o); objs.push(o);
    }
  }
  // centre the footprint
  const xs = meshes.flatMap(m => m.positions.map(p => p[0])), ys = meshes.flatMap(m => m.positions.map(p => p[1]));
  centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const grams = meshes.reduce((s, m) => s + meshStats(m).volume, 0) / 1000 * PLA_DENSITY;
  const units = meshes.reduce((s, m) => s + BLOCKS[m.options.kind].units.length, 0);
  lblName.textContent = type ? BLOCK_TYPES[type].name : shape === 'set-both' ? 'Print set, both heights' : shape === 'set' ? `Print set, ${half ? 'half' : 'full'} height` : all ? 'All blocks' : BLOCKS[shape].name;
  const peak = type ? type !== 'flat' : !all && !!BLOCKS[shape].top;
  const pinText = !opts.ridges ? '' : peak ? ` · recesses underneath, on a ${meshes[0].plinth.toFixed(1)} mm plinth` : ` · 30° pyramid ridges, ${opts.leg / RIDGES.cells} mm`;
  lblInfo.textContent = `${all ? `${meshes.length} blocks` : `${units} unit${units > 1 ? 's' : ''}`} · ${opts.leg} mm legs · ${shape === 'all' || shape === 'set-both' || type ? `${opts.height} and ${opts.height / 2}` : h} mm tall${pinText} · ≈ ${grams.toFixed(1)} g PLA (solid)`;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  frame(type || shape === 'all' ? Math.max(1.6, span / 52) : shape === 'set-both' ? 2.8 : shape === 'set' ? 2.2 : all ? 3.2 : n > 1 ? 2.2 : 1.2, type || shape === 'all' ? opts.height : all ? 0 : n > 1 ? 3 * h + 8 : h);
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
  holder.position.z = f ? (halfBtn.classList.contains('active') && !['all', 'set', 'set-both'].includes(shape) ? opts.height / 2 : opts.height) : 0;
  holder.position.x = -centre[0];
  holder.position.y = f ? centre[1] : -centre[1];
}

sel.addEventListener('change', () => { shape = sel.value; rebuild(); });
pinsBtn.addEventListener('click', () => { opts.ridges = !opts.ridges; pinsBtn.classList.toggle('active', opts.ridges); rebuild(); });
flipBtn.addEventListener('click', () => { flipBtn.classList.toggle('active'); applyFlip(); });
stackBtn.addEventListener('click', () => { stackBtn.classList.toggle('active'); rebuild(); });
halfBtn.addEventListener('click', () => { halfBtn.classList.toggle('active'); rebuild(); });
dlBtn.addEventListener('click', () => download(BLOCK_TYPES[shape] ? `triangle-blocks-${shape}-${opts.leg}mm-${opts.height}mm.obj` : ['all', 'set', 'set-both'].includes(shape) ? `triangle-blocks-${shape === 'set-both' ? 'print-set-both' : shape === 'set' ? 'print-set' : 'all'}-${opts.leg}mm-${shape === 'set' && halfBtn.classList.contains('active') ? opts.height / 2 : opts.height}mm.obj` : `${meshes[0].id}.obj`,
  toOBJ((BLOCK_TYPES[shape] || shape === 'all' ? blockSetPlate({ ...opts, type: BLOCK_TYPES[shape] ? shape : undefined }) : meshes).map(m => ({ mesh: m.onSide ? m : layOnSide(m) })))));   // shown upright; every OBJ is laid on side walls for printing
if (params.has('half')) { halfBtn.classList.add('active'); }
rebuild();
