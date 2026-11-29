/**
 * From a repository's files to a finished metro map.
 */
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { buildGraph, CODE } from './imports.js';
import { assignLines } from './lines.js';
import { layoutMetro } from './layout.js';

const run = promisify(execFile);
const MAX_FILES = 5000;
const MAX_BYTES = 512 * 1024;

/** The top folder of the git repository that contains `dir`. */
export async function repoRoot(dir) {
  try {
    const { stdout } = await run('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { windowsHide: true });
    return stdout.trim();
  } catch {
    throw new Error(`${dir} is not inside a git repository. Run codemetro in a repository, or pass --repo <folder>.`);
  }
}

/**
 * Read the code files git tracks (generated and vendored files are skipped).
 * @returns {Promise<Map<string, string>>} path → content
 */
export async function readSources(root) {
  const { stdout } = await run('git', ['-C', root, 'ls-files', '-z'], { maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  const paths = stdout.split('\0').filter((p) => CODE.test(p) && !/(^|\/)(node_modules|vendor|dist|build|coverage|\.next|__pycache__)\//.test(p) && !/\.min\.js$|\.d\.ts$/.test(p));
  const sources = new Map();
  for (const path of paths.slice(0, MAX_FILES)) {
    const file = join(root, path);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile() || info.size > MAX_BYTES) continue; // deleted locally, or a huge generated file
    sources.set(path, await readFile(file, 'utf8'));
  }
  return sources;
}

/**
 * @param {string} name - shown in the title
 * @param {Map<string, string>} sources - path → content
 */
export function buildMetro(name, sources) {
  if (!sources.size) throw new Error('No JavaScript, TypeScript or Python files were found in this repository.');
  const graph = buildGraph(sources);
  const metro = assignLines(graph);
  const { positions, lines } = layoutMetro(metro);
  const stations = metro.stations;
  return {
    name,
    lines,
    stations,
    positions,
    edges: metro.edges,
    stats: {
      lines: lines.length,
      stations: stations.size,
      interchanges: [...stations.values()].filter((s) => s.lines.length > 1).length,
      connections: metro.edges.length,
      hidden: metro.hidden,
      files: sources.size,
    },
  };
}

/** Read a repository and build its map. */
export async function mapRepository(dir) {
  const root = await repoRoot(dir);
  return buildMetro(basename(root), await readSources(root));
}

/** The map as plain JSON for the browser (Maps become arrays). */
export function toJson(map) {
  return {
    name: map.name,
    stats: map.stats,
    lines: map.lines.map(({ id, name, color, own, order }) => ({ id, name, color, own, order })),
    stations: [...map.stations.values()].map((s) => ({ ...s, ...map.positions.get(s.path) })),
    edges: map.edges,
  };
}
