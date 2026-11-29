/**
 * The interactive map: pan and zoom, hover a station to see its connections, click it to see
 * every file that depends on it, search, switch theme, download SVG or PNG.
 */
const $ = (id) => document.getElementById(id);
const viewport = $('viewport');
const holder = $('map');

const state = { data: null, theme: 'light', view: { x: 0, y: 0, scale: 1 }, size: { width: 1, height: 1 }, selected: null };
const stationsByPath = new Map();
const importersOf = new Map(); // path → files that import it
const importsOf = new Map(); // path → files it imports

/** Create an element with a class and text (text is never parsed as HTML). */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function loadSvg() {
  const response = await fetch(`/api/map.svg?theme=${state.theme}`);
  if (!response.ok) throw new Error((await response.json()).error);
  // The SVG comes from our own server and escapes every file name; DOMParser builds it as SVG nodes.
  const doc = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
  const svg = document.importNode(doc.documentElement, true);
  holder.replaceChildren(svg);
  state.size = { width: Number(svg.getAttribute('width')), height: Number(svg.getAttribute('height')) };
  $('downloadSvg').href = `/api/map.svg?theme=${state.theme}`;
  $('downloadSvg').download = `${state.data.name}-metro${state.theme === 'dark' ? '-dark' : ''}.svg`;
  if (state.selected) select(state.selected);
}

// ---- Pan and zoom ------------------------------------------------------------------------------

function apply() {
  const { x, y, scale } = state.view;
  holder.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
}

function fit() {
  const top = 64;
  const width = viewport.clientWidth;
  const height = viewport.clientHeight - top - 30;
  const scale = Math.min(width / state.size.width, height / state.size.height) * 0.96;
  state.view = { scale, x: (width - state.size.width * scale) / 2, y: top + (height - state.size.height * scale) / 2 };
  apply();
}

/** Zoom by `factor`, keeping the point under (px, py) in place. */
function zoom(factor, px = viewport.clientWidth / 2, py = viewport.clientHeight / 2) {
  const { view } = state;
  const scale = Math.min(4, Math.max(0.05, view.scale * factor));
  view.x = px - ((px - view.x) * scale) / view.scale;
  view.y = py - ((py - view.y) * scale) / view.scale;
  view.scale = scale;
  apply();
}

/** Center the view on a station and zoom in. */
function focusOn(path) {
  const s = stationsByPath.get(path);
  const circle = holder.querySelector(`circle[data-path="${CSS.escape(path)}"]`);
  if (!s || !circle) return;
  state.view.scale = Math.max(state.view.scale, 0.9);
  state.view.x = viewport.clientWidth / 2 - Number(circle.getAttribute('cx')) * state.view.scale;
  state.view.y = viewport.clientHeight / 2 - Number(circle.getAttribute('cy')) * state.view.scale;
  apply();
}

viewport.addEventListener('wheel', (event) => {
  event.preventDefault();
  zoom(Math.exp(-event.deltaY * 0.0015), event.clientX, event.clientY);
}, { passive: false });

let drag = null;
viewport.addEventListener('pointerdown', (event) => {
  drag = { x: event.clientX, y: event.clientY, startX: state.view.x, startY: state.view.y, moved: 0 };
  viewport.setPointerCapture(event.pointerId);
});
viewport.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
  if (drag.moved > 4) viewport.classList.add('dragging');
  state.view.x = drag.startX + dx;
  state.view.y = drag.startY + dy;
  apply();
});
viewport.addEventListener('pointerup', (event) => {
  const wasClick = drag && drag.moved <= 4;
  drag = null;
  viewport.classList.remove('dragging');
  if (!wasClick) return;
  // A click (not a drag): select the station under the pointer, or clear the selection.
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-path]');
  if (target) select(target.dataset.path);
  else clearSelection();
});

// ---- Highlighting ------------------------------------------------------------------------------

/** Every file that depends on `path`, directly or through other files. */
function dependentsOf(path) {
  const seen = new Set();
  const queue = [path];
  while (queue.length) {
    for (const importer of importersOf.get(queue.shift()) ?? []) {
      if (!seen.has(importer) && importer !== path) {
        seen.add(importer);
        queue.push(importer);
      }
    }
  }
  return seen;
}

function highlight(paths, lineIds) {
  holder.classList.toggle('focus', paths.size > 0);
  for (const node of holder.querySelectorAll('[data-path]')) node.classList.toggle('on', paths.has(node.dataset.path));
  for (const node of holder.querySelectorAll('[data-line]')) node.classList.toggle('on', lineIds.has(Number(node.dataset.line)));
}

function showCard(path, impact) {
  const s = stationsByPath.get(path);
  $('cardName').textContent = s.name;
  $('cardPath').textContent = s.path;
  $('cardImporters').textContent = s.importers;
  $('cardImports').textContent = s.imports;
  $('cardSize').textContent = s.size.toLocaleString('en-US');
  $('cardLines').replaceChildren(...s.lines.map((id) => {
    const line = state.data.lines[id];
    const badge = el('span', '', line.name);
    badge.style.background = line.color;
    return badge;
  }));
  const text = $('cardImpact');
  text.replaceChildren();
  if (impact) {
    if (impact.size) text.append('Changing this file can affect ', el('b', '', `${impact.size} file${impact.size === 1 ? '' : 's'}`), ' (in yellow).');
    else text.append('No other file depends on it: a safe place to change things.');
  } else text.append('Click to see everything that depends on it.');
  $('card').hidden = false;
}

function preview(path) {
  if (state.selected) return;
  const s = stationsByPath.get(path);
  const neighbors = new Set([path, ...(importersOf.get(path) ?? []), ...(importsOf.get(path) ?? [])]);
  highlight(neighbors, new Set(s.lines));
  showCard(path, null);
}

function select(path) {
  state.selected = path;
  const impact = dependentsOf(path);
  const paths = new Set([path, ...impact]);
  const lines = new Set([...paths].flatMap((p) => stationsByPath.get(p)?.lines ?? []));
  highlight(paths, lines);
  for (const node of holder.querySelectorAll('circle[data-path]')) {
    node.classList.toggle('source', node.dataset.path === path);
    node.classList.toggle('impact', impact.has(node.dataset.path));
  }
  showCard(path, impact);
}

function clearSelection() {
  state.selected = null;
  highlight(new Set(), new Set());
  for (const node of holder.querySelectorAll('.source, .impact')) node.classList.remove('source', 'impact');
  $('card').hidden = true;
}

holder.addEventListener('pointerover', (event) => {
  const target = event.target.closest('[data-path]');
  if (target) preview(target.dataset.path);
});
holder.addEventListener('pointerout', (event) => {
  if (!state.selected && event.target.closest('[data-path]')) {
    highlight(new Set(), new Set());
    $('card').hidden = true;
  }
});
$('closeCard').addEventListener('click', clearSelection);

// ---- Search, theme, downloads, keys -----------------------------------------------------------

$('find').addEventListener('change', () => {
  const query = $('find').value.trim().toLowerCase();
  const match = state.data.stations.find((s) => s.name.toLowerCase() === query || s.path.toLowerCase() === query)
    ?? state.data.stations.find((s) => s.path.toLowerCase().includes(query));
  if (!match) return;
  focusOn(match.path);
  select(match.path);
});

$('theme').addEventListener('click', async () => {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = state.theme;
  await loadSvg();
});

$('fit').addEventListener('click', fit);

$('downloadPng').addEventListener('click', async () => {
  // Draw the SVG into a canvas at up to 2x, then save the canvas as PNG.
  const svgText = await (await fetch(`/api/map.svg?theme=${state.theme}`)).text();
  const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
  const image = new Image();
  image.src = url;
  await image.decode();
  const scale = Math.min(2, 12000 / state.size.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(state.size.width * scale);
  canvas.height = Math.round(state.size.height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  canvas.toBlob((blob) => {
    const link = el('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${state.data.name}-metro.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }, 'image/png');
});

document.addEventListener('keydown', (event) => {
  if (event.target.matches('input')) return;
  if (event.key === '0') fit();
  else if (event.key === '+' || event.key === '=') zoom(1.25);
  else if (event.key === '-') zoom(0.8);
  else if (event.key === 'Escape') clearSelection();
  else if (event.key === '/') {
    event.preventDefault();
    $('find').focus();
  }
});
window.addEventListener('resize', fit);

// ---- Start -------------------------------------------------------------------------------------

try {
  const response = await fetch('/api/map');
  state.data = await response.json();
  if (!response.ok) throw new Error(state.data.error);
  for (const s of state.data.stations) {
    stationsByPath.set(s.path, s);
    importersOf.set(s.path, []);
    importsOf.set(s.path, []);
  }
  for (const [from, to] of state.data.edges) {
    importersOf.get(to)?.push(from);
    importsOf.get(from)?.push(to);
  }
  $('stationNames').replaceChildren(...state.data.stations.map((s) => new Option(s.path, s.name)));
  document.title = `${state.data.name} · codemetro`;
  await loadSvg();
  $('message').hidden = true;
  fit();
} catch (error) {
  $('message').textContent = error.message;
}
