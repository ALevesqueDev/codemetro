import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMetro, toJson } from '../src/metro.js';
import { assignLines, MAX_LINES } from '../src/lines.js';
import { route, offsetPolyline, orderStations } from '../src/layout.js';
import { renderSvg, escapeXml } from '../src/svg.js';
import { demoSources } from '../src/demo.js';

const demo = buildMetro('demo-shop', demoSources());

test('lines: one per folder, small folders merged, interchanges shared between lines', () => {
  assert.ok(demo.lines.length <= MAX_LINES);
  assert.ok(demo.lines.some((l) => l.name === 'src/components'));
  assert.ok(demo.lines.some((l) => l.name === 'server'));
  // utils/money is used by api, store, pages, components and tests: an interchange.
  const money = demo.stations.get('src/utils/money.ts');
  assert.ok(money.lines.length >= 3, `money is on ${money.lines.length} lines`);
  assert.equal(money.importers, 8);
});

test('lines: tiny folders join their parent until each line has 2+ stations', () => {
  const graph = { nodes: ['a/x.js', 'a/b/only.js', 'c/one.js', 'c/two.js'].map((path) => ({ path, lines: 1 })), edges: [] };
  const { lines } = assignLines(graph);
  assert.deepEqual(lines.map((l) => [l.name, l.own.length]).sort(), [['a', 2], ['c', 2]]);
});

test('layout: every station has its own grid cell', () => {
  const cells = new Set([...demo.positions.values()].map((p) => `${p.x},${p.y}`));
  assert.equal(cells.size, demo.stations.size);
  for (const p of demo.positions.values()) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y));
});

test('layout: tracks only use 0°, 45° and 90° angles', () => {
  for (const line of demo.lines) {
    for (let k = 1; k < line.points.length; k++) {
      const dx = Math.abs(line.points[k].x - line.points[k - 1].x);
      const dy = Math.abs(line.points[k].y - line.points[k - 1].y);
      const ok = dx < 1e-6 || dy < 1e-6 || Math.abs(dx - dy) < 1e-6;
      assert.ok(ok, `${line.name}: segment ${dx.toFixed(3)} × ${dy.toFixed(3)}`);
    }
  }
});

test('layout: the same code always gives the same map', () => {
  const again = buildMetro('demo-shop', demoSources());
  assert.deepEqual([...again.positions], [...demo.positions]);
});

test('route: straight, diagonal, or one straight leg plus one 45° leg', () => {
  assert.deepEqual(route({ x: 0, y: 0 }, { x: 4, y: 0 }), [{ x: 0, y: 0 }, { x: 4, y: 0 }]);
  assert.deepEqual(route({ x: 0, y: 0 }, { x: 3, y: 3 }), [{ x: 0, y: 0 }, { x: 3, y: 3 }]);
  assert.deepEqual(route({ x: 0, y: 0 }, { x: 5, y: 2 }), [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 5, y: 2 }]);
  // Shifting a bent track keeps both legs parallel to the original, at the same distance.
  const shifted = offsetPolyline([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 6, y: 2 }], 0.5);
  assert.ok(Math.abs(shifted[0].y - 0.5) < 1e-9 && Math.abs(shifted[1].y - 0.5) < 1e-9);
  const distance = Math.abs(shifted[2].x - 6 - (shifted[2].y - 2)) / Math.SQRT2;
  assert.ok(Math.abs(distance - 0.5) < 1e-9);
});

test('ordering: 2-opt uncrosses a zig-zag line', () => {
  const x = new Float64Array([0, 3, 1, 2]);
  const y = new Float64Array([0, 0, 0, 0]);
  const order = orderStations([0, 1, 2, 3], x, y);
  const positions = order.map((i) => x[i]);
  assert.ok(positions.join() === '0,1,2,3' || positions.join() === '3,2,1,0', positions.join());
});

test('svg: file names are escaped, never read as markup', () => {
  assert.equal(escapeXml(`<img src=x onerror="alert('x')">&`), '&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;');
  const map = buildMetro('<b>repo</b>', new Map([
    ['src/<script>.js', "import './b';"],
    ['src/b.js', "import './<script>.js';"],
  ]));
  const svg = renderSvg(map);
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes('<b>repo'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(svg.startsWith('<svg') && svg.trim().endsWith('</svg>'));
});

test('svg: light and dark posters, with title, stats and legend', () => {
  const light = renderSvg(demo);
  const dark = renderSvg(demo, { theme: 'dark' });
  assert.ok(light.includes('#f7f4ec') && dark.includes('#0f1218'));
  assert.ok(light.includes('demo-shop'));
  assert.ok(light.includes(`${demo.stats.stations} stations`));
  assert.equal((light.match(/class="legend"/g) ?? []).length, demo.lines.length);
});

test('svg: counts of one are singular ("1 interchange", not "1 interchanges")', () => {
  const svg = renderSvg({ ...demo, stats: { ...demo.stats, interchanges: 1, connections: 1 } });
  assert.match(svg, /1 interchange · 1 connection</);
  assert.match(svg, /\d+ stations/); // more than one stays plural
  assert.doesNotMatch(svg, /\b1 (interchanges|stations|connections|lines)\b/);
});

test('json: everything the browser needs, as plain data', () => {
  const json = JSON.parse(JSON.stringify(toJson(demo)));
  assert.equal(json.stations.length, demo.stations.size);
  assert.ok(json.stations.every((s) => Number.isInteger(s.x) && Number.isInteger(s.y)));
  assert.equal(json.edges.length, demo.stats.connections);
});
