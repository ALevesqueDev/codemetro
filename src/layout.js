/**
 * Lay out the metro map: where each station goes, and how each line travels between them.
 *
 * 1. Physics, round one: every station pushes the others away; imports pull files together and
 *    each line's stations are drawn to their line's center. Related code ends up close.
 * 2. Each line picks the order of its stations: the shortest path through them (nearest
 *    neighbor, then "2-opt", which uncrosses the path).
 * 3. Physics, round two: consecutive stations of a line are tied by springs, and each station
 *    is pulled toward the middle of its two neighbors, which straightens the lines.
 * 4. Stations snap to a grid, and lines are drawn with 0°, 45° and 90° angles only, like
 *    the maps of Paris or London. Lines sharing a track run side by side.
 */

const SPACING = 0.17; // distance between parallel lines, in grid cells

/** Deterministic random numbers: the same repository always gives the same map. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {{ lines: object[], stations: Map<string, object>, edges: [string, string][] }} metro
 * @returns {{ positions: Map<string, {x: number, y: number}>, lines: object[] }}
 *   positions in grid cells; each line gets `order` (station paths) and `points` (its drawn track)
 */
export function layoutMetro({ lines, stations, edges }) {
  const ids = [...stations.keys()];
  const index = new Map(ids.map((path, i) => [path, i]));
  const n = ids.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const rand = random(n * 7919 + edges.length);

  // Start: each line around its own spot on a circle.
  const radius = Math.sqrt(n) * 1.5;
  for (const line of lines) {
    const angle = (2 * Math.PI * line.id) / lines.length;
    const cx = lines.length > 1 ? Math.cos(angle) * radius : 0;
    const cy = lines.length > 1 ? Math.sin(angle) * radius : 0;
    for (const path of line.own) {
      const i = index.get(path);
      x[i] = cx + (rand() - 0.5) * radius * 0.6;
      y[i] = cy + (rand() - 0.5) * radius * 0.6;
    }
  }

  const importSprings = edges.map(([a, b]) => [index.get(a), index.get(b)]);
  const groups = lines.map((line) => line.stations.map((path) => index.get(path)));

  // Round one: imports and line membership.
  simulate({ x, y, n, iterations: 350, springs: importSprings.map(([a, b]) => [a, b, 0.4]), groups, smooth: [] });

  // Each line chooses the order of its stations.
  for (const line of lines) line.order = orderStations(groups[line.id], x, y).map((i) => ids[i]);

  // Round two: straighten the lines.
  const pathSprings = [];
  const smooth = [];
  for (const line of lines) {
    const order = line.order.map((path) => index.get(path));
    for (let k = 1; k < order.length; k++) pathSprings.push([order[k - 1], order[k], 2]);
    if (order.length > 2) smooth.push(order);
  }
  simulate({ x, y, n, iterations: 400, springs: [...pathSprings, ...importSprings.map(([a, b]) => [a, b, 0.15])], groups: [], smooth });

  const positions = snapToGrid(ids, x, y, lines, stations);
  packIslands(positions, lines, edges);
  routeLines(lines, positions);
  return { positions, lines };
}

/**
 * A force-directed simulation (Fruchterman–Reingold, with a cooling "temperature" that limits
 * how far a station may move per step, so the layout settles instead of shaking forever).
 */
function simulate({ x, y, n, iterations, springs, groups, smooth }) {
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  let temperature = Math.sqrt(n) * 0.6 + 1;
  const cooling = Math.pow(0.02 / temperature, 1 / iterations);
  for (let step = 0; step < iterations; step++) {
    dx.fill(0);
    dy.fill(0);
    // Every station pushes every other one away (stronger when close).
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const ex = x[i] - x[j];
        const ey = y[i] - y[j];
        const force = 1 / (ex * ex + ey * ey + 0.01);
        dx[i] += ex * force;
        dy[i] += ey * force;
        dx[j] -= ex * force;
        dy[j] -= ey * force;
      }
    }
    // Springs pull connected stations together (stronger when far).
    for (const [a, b, weight] of springs) {
      const ex = x[a] - x[b];
      const ey = y[a] - y[b];
      const force = weight * Math.sqrt(ex * ex + ey * ey);
      dx[a] -= ex * force;
      dy[a] -= ey * force;
      dx[b] += ex * force;
      dy[b] += ey * force;
    }
    // A line's stations are drawn to the line's center.
    for (const group of groups) {
      let cx = 0;
      let cy = 0;
      for (const i of group) {
        cx += x[i];
        cy += y[i];
      }
      cx /= group.length;
      cy /= group.length;
      for (const i of group) {
        dx[i] += (cx - x[i]) * 0.15;
        dy[i] += (cy - y[i]) * 0.15;
      }
    }
    // Each middle station is pulled toward the midpoint of its neighbors: straighter lines.
    for (const order of smooth) {
      for (let k = 1; k < order.length - 1; k++) {
        const [a, b, c] = [order[k - 1], order[k], order[k + 1]];
        dx[b] += ((x[a] + x[c]) / 2 - x[b]) * 0.6;
        dy[b] += ((y[a] + y[c]) / 2 - y[b]) * 0.6;
      }
    }
    // A weak gravity keeps separate parts of the code from drifting apart.
    for (let i = 0; i < n; i++) {
      dx[i] -= x[i] * 0.01;
      dy[i] -= y[i] * 0.01;
      const length = Math.hypot(dx[i], dy[i]);
      if (length > 0) {
        const move = Math.min(length, temperature);
        x[i] += (dx[i] / length) * move;
        y[i] += (dy[i] / length) * move;
      }
    }
    temperature *= cooling;
  }
}

/** The shortest path through a line's stations: nearest neighbor, then 2-opt to uncross it. */
export function orderStations(members, x, y) {
  if (members.length <= 2) return [...members];
  const distance = (a, b) => Math.hypot(x[a] - x[b], y[a] - y[b]);
  // Start from the station farthest from the line's center: an end of the line.
  const cx = members.reduce((s, i) => s + x[i], 0) / members.length;
  const cy = members.reduce((s, i) => s + y[i], 0) / members.length;
  let current = members.reduce((best, i) => (Math.hypot(x[i] - cx, y[i] - cy) > Math.hypot(x[best] - cx, y[best] - cy) ? i : best));
  const left = new Set(members);
  const order = [];
  while (left.size) {
    left.delete(current);
    order.push(current);
    let next = -1;
    for (const i of left) if (next < 0 || distance(current, i) < distance(current, next)) next = i;
    current = next;
  }
  // 2-opt: if swapping two links makes the path shorter, reverse the part between them.
  for (let pass = 0, improved = true; improved && pass < 40; pass++) {
    improved = false;
    for (let i = 0; i < order.length - 2; i++) {
      for (let j = i + 2; j < order.length - 1; j++) {
        const before = distance(order[i], order[i + 1]) + distance(order[j], order[j + 1]);
        const after = distance(order[i], order[j]) + distance(order[i + 1], order[j + 1]);
        if (after < before - 1e-9) {
          order.splice(i + 1, j - i, ...order.slice(i + 1, j + 1).reverse());
          improved = true;
        }
      }
    }
  }
  return order;
}

/** Scale so a typical hop between stations is 3 cells, then give each station its own cell. */
function snapToGrid(ids, x, y, lines, stations) {
  const index = new Map(ids.map((path, i) => [path, i]));
  const hops = [];
  for (const line of lines) {
    for (let k = 1; k < line.order.length; k++) {
      const a = index.get(line.order[k - 1]);
      const b = index.get(line.order[k]);
      hops.push(Math.hypot(x[a] - x[b], y[a] - y[b]));
    }
  }
  hops.sort((a, b) => a - b);
  const scale = 3 / (hops[Math.floor(hops.length / 2)] || 1);
  const minX = Math.min(...x);
  const minY = Math.min(...y);

  // The most connected stations choose their cell first.
  const byImportance = [...ids].sort((a, b) => stations.get(b).lines.length - stations.get(a).lines.length || stations.get(b).importers - stations.get(a).importers || a.localeCompare(b));
  const taken = new Set();
  const positions = new Map();
  for (const path of byImportance) {
    const i = index.get(path);
    const wantX = (x[i] - minX) * scale;
    const wantY = (y[i] - minY) * scale;
    let best = null;
    // Search rings of growing size around the wished position for the nearest free cell.
    for (let ring = 0; !best; ring++) {
      let bestDistance = Infinity;
      for (let gx = Math.round(wantX) - ring; gx <= Math.round(wantX) + ring; gx++) {
        for (let gy = Math.round(wantY) - ring; gy <= Math.round(wantY) + ring; gy++) {
          if (taken.has(`${gx},${gy}`)) continue;
          const d = Math.hypot(gx - wantX, gy - wantY);
          if (d < bestDistance) {
            bestDistance = d;
            best = { x: gx, y: gy };
          }
        }
      }
    }
    taken.add(`${best.x},${best.y}`);
    positions.set(path, best);
  }
  return positions;
}

/**
 * Code that never imports the rest (a Python API next to a React app) forms separate islands, and
 * the simulation pushes them far apart. Put the islands side by side in rows, like boxes in a drawer.
 */
function packIslands(positions, lines, edges) {
  // Find the islands with union-find: stations joined by a line or an import share an island.
  const parent = new Map([...positions.keys()].map((p) => [p, p]));
  const find = (p) => (parent.get(p) === p ? p : parent.set(p, find(parent.get(p))).get(p));
  const join = (a, b) => parent.set(find(a), find(b));
  for (const line of lines) for (let k = 1; k < line.order.length; k++) join(line.order[k - 1], line.order[k]);
  for (const [a, b] of edges) if (positions.has(a) && positions.has(b)) join(a, b);
  const islands = new Map();
  for (const path of positions.keys()) {
    const root = find(path);
    if (!islands.has(root)) islands.set(root, []);
    islands.get(root).push(path);
  }
  if (islands.size < 2) return;

  const boxes = [...islands.values()].map((paths) => {
    const xs = paths.map((p) => positions.get(p).x);
    const ys = paths.map((p) => positions.get(p).y);
    return { paths, minX: Math.min(...xs), minY: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }).sort((a, b) => b.paths.length - a.paths.length);
  const gap = 4; // empty cells between islands, room for labels
  const area = boxes.reduce((sum, b) => sum + (b.width + gap) * (b.height + gap), 0);
  const rowWidth = Math.max(boxes[0].width, Math.sqrt(area) * 1.6);
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;
  for (const box of boxes) {
    if (cursorX > 0 && cursorX + box.width > rowWidth) {
      cursorX = 0;
      cursorY += rowHeight + gap;
      rowHeight = 0;
    }
    // Islands are moved by whole cells, so every station stays on the grid.
    for (const path of box.paths) {
      const p = positions.get(path);
      positions.set(path, { x: p.x - box.minX + cursorX, y: p.y - box.minY + cursorY });
    }
    cursorX += box.width + gap;
    rowHeight = Math.max(rowHeight, box.height);
  }
}

/**
 * The octilinear route between two cells: one straight leg and one 45° leg.
 * @param {boolean} diagonalFirst - which leg comes first
 */
export function route(a, b, diagonalFirst = false) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const diagonal = Math.min(Math.abs(dx), Math.abs(dy));
  const straight = Math.max(Math.abs(dx), Math.abs(dy)) - diagonal;
  if (diagonal === 0 || straight === 0) return [a, b];
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const corner = diagonalFirst
    ? { x: a.x + sx * diagonal, y: a.y + sy * diagonal }
    : Math.abs(dx) > Math.abs(dy) ? { x: a.x + sx * straight, y: a.y } : { x: a.x, y: a.y + sy * straight };
  return [a, corner, b];
}

/** Shift a polyline sideways by `offset` (positive = to its right), keeping corners joined. */
export function offsetPolyline(points, offset) {
  if (!offset) return points;
  const normals = [];
  for (let k = 1; k < points.length; k++) {
    const ex = points[k].x - points[k - 1].x;
    const ey = points[k].y - points[k - 1].y;
    const length = Math.hypot(ex, ey) || 1;
    normals.push({ x: -ey / length, y: ex / length });
  }
  return points.map((p, k) => {
    const before = normals[Math.max(0, k - 1)];
    const after = normals[Math.min(normals.length - 1, k)];
    // At a corner, move along the average normal, stretched so both legs stay `offset` away.
    const mx = before.x + after.x;
    const my = before.y + after.y;
    const dot = (mx * after.x + my * after.y) || 1;
    return { x: p.x + (mx / dot) * offset, y: p.y + (my / dot) * offset };
  });
}

/** Draw every line between its stations; lines sharing a track are placed side by side. */
function routeLines(lines, positions) {
  const shared = new Map(); // "a|b" → ids of the lines using that track
  const keyOf = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const line of lines) {
    for (let k = 1; k < line.order.length; k++) {
      const key = keyOf(line.order[k - 1], line.order[k]);
      if (!shared.has(key)) shared.set(key, []);
      shared.get(key).push(line.id);
    }
  }
  for (const line of lines) {
    const points = [];
    for (let k = 1; k < line.order.length; k++) {
      const from = line.order[k - 1];
      const to = line.order[k];
      const key = keyOf(from, to);
      const users = shared.get(key);
      // A shared track is computed once, in a fixed direction, so all its lines run parallel.
      const [first, second] = from < to ? [from, to] : [to, from];
      let track = route(positions.get(first), positions.get(second), false);
      track = offsetPolyline(track, (users.indexOf(line.id) - (users.length - 1) / 2) * SPACING);
      if (first !== from) track = track.reverse();
      for (const point of track) {
        const last = points.at(-1);
        if (!last || Math.hypot(last.x - point.x, last.y - point.y) > 1e-6) points.push(point);
      }
    }
    line.points = points;
  }
}
