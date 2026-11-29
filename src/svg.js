/**
 * Draw the metro map as an SVG string: works in Node (to write a poster file) and in the browser.
 * Only presentation attributes are used (no <style>), so the SVG renders the same everywhere,
 * including GitHub READMEs and pages with a strict Content Security Policy.
 */

export const CELL = 46; // pixels per grid cell
const FONT = "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif";
export const THEMES = {
  light: { bg: '#f7f4ec', text: '#1b1d22', muted: '#6b6f78', station: '#ffffff', ring: '#1b1d22', card: '#ffffff', border: '#e3ddd0' },
  dark: { bg: '#0f1218', text: '#eef1f6', muted: '#8b93a3', station: '#0f1218', ring: '#eef1f6', card: '#161a22', border: '#262c38' },
};

/** Text inside SVG must never be read as markup: a file can be called "<script>.js". */
export const escapeXml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** "1 file", "2 files": the count with its word in the right number. */
const count = (n, word, plural = `${word}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? word : plural}`;

/** Station radius in pixels: interchanges and much-imported files are bigger. */
export function radiusOf(station) {
  const base = station.lines.length > 1 ? 8 + 2.5 * (station.lines.length - 1) : 5.5;
  return base + Math.min(5, Math.sqrt(station.importers) * 0.9);
}

/** Round the corners of a polyline: straight runs, smooth curves at the bends (in pixels). */
function roundedPath(points, radius) {
  if (points.length < 2) return '';
  const fmt = (v) => Math.round(v * 10) / 10;
  let d = `M${fmt(points[0].x)},${fmt(points[0].y)}`;
  for (let k = 1; k < points.length - 1; k++) {
    const [a, b, c] = [points[k - 1], points[k], points[k + 1]];
    const r = Math.min(radius, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const inLength = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const outLength = Math.hypot(c.x - b.x, c.y - b.y) || 1;
    const p1 = { x: b.x - ((b.x - a.x) / inLength) * r, y: b.y - ((b.y - a.y) / inLength) * r };
    const p2 = { x: b.x + ((c.x - b.x) / outLength) * r, y: b.y + ((c.y - b.y) / outLength) * r };
    d += ` L${fmt(p1.x)},${fmt(p1.y)} Q${fmt(b.x)},${fmt(b.y)} ${fmt(p2.x)},${fmt(p2.y)}`;
  }
  const last = points.at(-1);
  return `${d} L${fmt(last.x)},${fmt(last.y)}`;
}

/**
 * Place each label next to its station where it overlaps nothing: right first, then left,
 * above, below and the diagonals. Important stations choose first.
 */
function placeLabels(stations, px, lines) {
  const boxes = [];
  const overlaps = (box) => boxes.some((b) => box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y);
  // Stations themselves are obstacles too.
  for (const s of stations) {
    const p = px(s.path);
    const r = radiusOf(s);
    boxes.push({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });
  }
  // So are line segments: sample points along every track.
  for (const line of lines) {
    for (let k = 1; k < line.pixels.length; k++) {
      const [a, b] = [line.pixels[k - 1], line.pixels[k]];
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8);
      for (let s = 1; s < steps; s++) boxes.push({ x: a.x + ((b.x - a.x) * s) / steps - 3, y: a.y + ((b.y - a.y) * s) / steps - 3, w: 6, h: 6 });
    }
  }
  const labels = new Map();
  const ordered = [...stations].sort((a, b) => b.lines.length - a.lines.length || b.importers - a.importers || a.path.localeCompare(b.path));
  for (const s of ordered) {
    const important = s.lines.length > 1 || s.importers >= 3;
    const size = important ? 12.5 : 11;
    const w = s.name.length * size * 0.56 + 4;
    const h = size + 4;
    const p = px(s.path);
    const r = radiusOf(s) + 5;
    const options = [
      { x: p.x + r, y: p.y - h / 2, anchor: 'start' },
      { x: p.x - r - w, y: p.y - h / 2, anchor: 'end' },
      { x: p.x - w / 2, y: p.y - r - h, anchor: 'middle' },
      { x: p.x - w / 2, y: p.y + r, anchor: 'middle' },
      { x: p.x + r * 0.7, y: p.y - r * 0.7 - h, anchor: 'start' },
      { x: p.x + r * 0.7, y: p.y + r * 0.7, anchor: 'start' },
      { x: p.x - r * 0.7 - w, y: p.y - r * 0.7 - h, anchor: 'end' },
      { x: p.x - r * 0.7 - w, y: p.y + r * 0.7, anchor: 'end' },
    ];
    const free = options.find((o) => !overlaps({ x: o.x, y: o.y, w, h }));
    // A minor station without room stays unlabeled (hover shows its name); a major one is labeled anyway.
    const chosen = free ?? (important ? options[0] : null);
    if (!chosen) continue;
    boxes.push({ x: chosen.x, y: chosen.y, w, h });
    const textX = chosen.anchor === 'start' ? chosen.x + 2 : chosen.anchor === 'end' ? chosen.x + w - 2 : chosen.x + w / 2;
    labels.set(s.path, { x: textX, y: chosen.y + h / 2, anchor: chosen.anchor, size, bold: important });
  }
  return labels;
}

/**
 * @param {object} map - from buildMetro(): { name, lines, stations, positions, stats }
 * @param {{ theme?: 'light'|'dark' }} options
 */
export function renderSvg(map, { theme = 'light' } = {}) {
  const t = THEMES[theme] ?? THEMES.light;
  const stations = [...map.stations.values()];
  const all = [...map.positions.values()];
  const minX = Math.min(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const maxX = Math.max(...all.map((p) => p.x));
  const maxY = Math.max(...all.map((p) => p.y));

  // Room around the map: the title on top, the legend below.
  const pad = CELL * 3;
  const legendRows = Math.ceil(map.lines.length / 3);
  const titleHeight = 150;
  const legendHeight = 60 + legendRows * 30;
  const mapWidth = (maxX - minX) * CELL;
  const width = Math.max(mapWidth + pad * 2, 900);
  const left = (width - mapWidth) / 2;
  const height = (maxY - minY) * CELL + pad * 2 + titleHeight + legendHeight;
  const toPx = (p) => ({ x: left + (p.x - minX) * CELL, y: titleHeight + pad + (p.y - minY) * CELL });
  const px = (path) => toPx(map.positions.get(path));
  for (const line of map.lines) line.pixels = line.points.map(toPx);
  const labels = placeLabels(stations, px, map.lines);

  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(width)} ${Math.round(height)}" width="${Math.round(width)}" height="${Math.round(height)}" font-family="${escapeXml(FONT)}">`);
  out.push(`<rect width="100%" height="100%" fill="${t.bg}"/>`);

  // Title block.
  out.push(`<text x="60" y="78" font-size="44" font-weight="800" fill="${t.text}" letter-spacing="-1">${escapeXml(map.name)}</text>`);
  out.push(`<text x="62" y="112" font-size="16" fill="${t.muted}">${escapeXml(`${count(map.stats.lines, 'line')} · ${count(map.stats.stations, 'station')} · ${count(map.stats.interchanges, 'interchange')} · ${count(map.stats.connections, 'connection')}`)}</text>`);
  out.push(`<rect x="60" y="126" width="64" height="5" rx="2.5" fill="${map.lines[0]?.color ?? t.text}"/>`);

  // Tracks: a wide casing in the background color under each line keeps crossings readable.
  out.push('<g class="tracks" fill="none" stroke-linecap="round" stroke-linejoin="round">');
  for (const line of map.lines) {
    const d = roundedPath(line.pixels, CELL * 0.45);
    if (!d) continue;
    out.push(`<path d="${d}" stroke="${t.bg}" stroke-width="13"/>`);
    out.push(`<path class="line" data-line="${line.id}" d="${d}" stroke="${line.color}" stroke-width="7"/>`);
  }
  out.push('</g>');

  // Stations: white dots ringed in their line's color; interchanges get a black ring.
  out.push('<g class="stations">');
  for (const s of stations) {
    const p = px(s.path);
    const interchange = s.lines.length > 1;
    const color = interchange ? t.ring : map.lines[s.line]?.color ?? t.ring;
    out.push(`<circle class="station" data-path="${escapeXml(s.path)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${radiusOf(s).toFixed(1)}" fill="${t.station}" stroke="${color}" stroke-width="${interchange ? 3.5 : 3}"/>`);
  }
  out.push('</g>');

  // Labels, with a halo in the background color so they stay readable over tracks.
  out.push(`<g class="labels" fill="${t.text}" stroke="${t.bg}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">`);
  for (const s of stations) {
    const label = labels.get(s.path);
    if (!label) continue;
    out.push(`<text data-path="${escapeXml(s.path)}" x="${label.x.toFixed(1)}" y="${label.y.toFixed(1)}" font-size="${label.size}" font-weight="${label.bold ? 700 : 500}" text-anchor="${label.anchor}" dominant-baseline="central">${escapeXml(s.name)}</text>`);
  }
  out.push('</g>');

  // Legend: one badge per line.
  const legendTop = height - legendHeight + 10;
  out.push(`<line x1="60" x2="${width - 60}" y1="${legendTop}" y2="${legendTop}" stroke="${t.border}"/>`);
  const columnWidth = (width - 120) / 3;
  map.lines.forEach((line, i) => {
    const lx = 60 + (i % 3) * columnWidth;
    const ly = legendTop + 34 + Math.floor(i / 3) * 30;
    out.push(`<g class="legend" data-line="${line.id}"><rect x="${lx}" y="${ly - 9}" width="34" height="18" rx="9" fill="${line.color}"/>`);
    out.push(`<text x="${lx + 17}" y="${ly + 1}" font-size="11" font-weight="800" fill="#ffffff" text-anchor="middle" dominant-baseline="central">${i + 1}</text>`);
    out.push(`<text x="${lx + 44}" y="${ly + 1}" font-size="14" font-weight="600" fill="${t.text}" dominant-baseline="central">${escapeXml(line.name)} <tspan fill="${t.muted}" font-weight="400">· ${count(line.own.length, 'station')}</tspan></text></g>`);
  });
  out.push(`<text x="${width - 60}" y="${height - 24}" font-size="12" fill="${t.muted}" text-anchor="end">made with codemetro · github.com/ALevesqueDev/codemetro</text>`);
  out.push('</svg>');
  return out.join('\n');
}
