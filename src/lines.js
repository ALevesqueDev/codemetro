/**
 * Turn the import graph into metro lines.
 *
 * - A line is a folder. Tiny folders join their parent, until there are at most MAX_LINES lines.
 * - A line stops at its own files, plus the files of other folders it relies on the most:
 *   those shared stations are the interchanges.
 * - A big repository keeps its MAX_STATIONS most connected files, like a map that only shows
 *   the main stations.
 */
import { posix } from 'node:path';

export const MAX_LINES = 12;
export const MAX_STATIONS = 260;
const MAX_TRANSFERS = 5; // other-folder stations per line
export const COLORS = ['#e4002b', '#0072ce', '#00a650', '#ff8200', '#8a3ffc', '#e0b100', '#8c5a3c', '#ff4f9a', '#00a3a1', '#6aa832', '#1f3a93', '#8a8f98'];

/**
 * @param {{ nodes: { path: string, lines: number }[], edges: [string, string][] }} graph
 * @returns {{ lines: object[], stations: Map<string, object>, edges: [string, string][], hidden: number }}
 */
export function assignLines(graph) {
  // 1. Keep the most connected files.
  const degree = new Map(graph.nodes.map((n) => [n.path, 0]));
  const importers = new Map(graph.nodes.map((n) => [n.path, 0]));
  for (const [from, to] of graph.edges) {
    degree.set(from, degree.get(from) + 1);
    degree.set(to, degree.get(to) + 1);
    importers.set(to, importers.get(to) + 1);
  }
  const ranked = [...graph.nodes].sort((a, b) => degree.get(b.path) - degree.get(a.path) || b.lines - a.lines || a.path.localeCompare(b.path));
  const kept = new Set(ranked.slice(0, MAX_STATIONS).map((n) => n.path));
  const edges = graph.edges.filter(([from, to]) => kept.has(from) && kept.has(to));

  // 2. Group by folder, merging small folders into their parent.
  const folders = new Map();
  for (const path of kept) {
    const folder = posix.dirname(path);
    if (!folders.has(folder)) folders.set(folder, []);
    folders.get(folder).push(path);
  }
  for (;;) {
    const candidates = [...folders].filter(([folder]) => folder !== '.');
    if (!candidates.length) break;
    // The smallest folder (the deepest on a tie) is the first to merge.
    candidates.sort(([a, fa], [b, fb]) => fa.length - fb.length || b.split('/').length - a.split('/').length || a.localeCompare(b));
    const [folder, files] = candidates[0];
    if (folders.size <= MAX_LINES && files.length >= 2) break;
    const parent = posix.dirname(folder);
    folders.delete(folder);
    if (!folders.has(parent)) folders.set(parent, []);
    folders.get(parent).push(...files);
  }

  // 3. Lines, biggest first, each with its own color.
  const ownerOf = new Map();
  const lines = [...folders]
    .sort(([a, fa], [b, fb]) => fb.length - fa.length || a.localeCompare(b))
    .map(([folder, files], i) => {
      for (const path of files) ownerOf.set(path, i);
      return { id: i, name: folder === '.' ? '(root)' : folder, color: COLORS[i % COLORS.length], own: files.sort(), stations: [] };
    });

  // 4. Interchanges: the other-folder files a line imports most often.
  for (const line of lines) {
    const own = new Set(line.own);
    const uses = new Map();
    for (const [from, to] of edges) {
      if (own.has(from) && !own.has(to)) uses.set(to, (uses.get(to) ?? 0) + 1);
    }
    const transfers = [...uses]
      .filter(([path, count]) => count >= 2 || importers.get(path) >= 3)
      .sort(([a, ca], [b, cb]) => cb - ca || importers.get(b) - importers.get(a) || a.localeCompare(b))
      .slice(0, MAX_TRANSFERS)
      .map(([path]) => path);
    line.stations = [...line.own, ...transfers];
  }

  const stations = new Map();
  for (const path of kept) {
    stations.set(path, {
      path,
      name: posix.basename(path).replace(/\.[^.]+$/, ''),
      line: ownerOf.get(path),
      lines: lines.filter((l) => l.stations.includes(path)).map((l) => l.id),
      importers: edges.filter(([, to]) => to === path).length,
      imports: edges.filter(([from]) => from === path).length,
      size: graph.nodes.find((n) => n.path === path).lines,
    });
  }
  // Same file names in different folders (index, utils...) get their folder as a prefix.
  const byName = new Map();
  for (const station of stations.values()) byName.set(station.name, (byName.get(station.name) ?? 0) + 1);
  for (const station of stations.values()) {
    if (byName.get(station.name) > 1) station.name = `${posix.basename(posix.dirname(station.path))}/${station.name}`.replace(/^\.\//, '');
  }
  return { lines, stations, edges, hidden: graph.nodes.length - kept.size };
}
