/**
 * Find which files import which, for JavaScript/TypeScript and Python.
 * Regular expressions are enough here: we only need the import paths, not a full parser.
 */
import { posix } from 'node:path';

export const CODE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|py)$/i;
const JS_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte'];

/** Remove comments so a commented-out import is not counted (strings are kept: they hold the paths). */
function stripComments(code, python) {
  if (python) return code.replace(/^\s*#.*$/gm, '');
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/**
 * The import paths written in a file, exactly as written ("./util", "../lib/api.js", ".models").
 * @returns {string[]}
 */
export function importsOf(path, content) {
  const python = path.endsWith('.py');
  const code = stripComments(content, python);
  const found = new Set();
  if (python) {
    // The names stop at the end of the line, unless they are in parentheses (several lines).
    for (const [, from, names] of code.matchAll(/^[ \t]*from[ \t]+([.\w]+)[ \t]+import[ \t]+(\([^)]*\)|[^\n]*)/gm)) {
      found.add(from);
      // "from . import utils" imports the module utils itself.
      if (/^\.+$/.test(from)) {
        for (const name of names.replace(/[()]/g, '').split(',')) {
          const module = name.trim().split(/\s+/)[0];
          if (module && module !== '*') found.add(from + module);
        }
      }
    }
    for (const [, modules] of code.matchAll(/^[ \t]*import[ \t]+([\w., \t]+)/gm)) {
      for (const module of modules.split(',')) found.add(module.trim().split(/\s+/)[0]);
    }
  } else {
    const patterns = [
      /\bimport\s+(?:type\s+)?[\w*{}\s,$]*?\s*from\s*['"]([^'"]+)['"]/g, // import x from '...'
      /\bimport\s*['"]([^'"]+)['"]/g, // import '...'
      /\bexport\s+(?:type\s+)?[\w*{}\s,$]*?\s*from\s*['"]([^'"]+)['"]/g, // export { x } from '...'
      /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // require('...')
      /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // import('...')
    ];
    for (const pattern of patterns) for (const [, spec] of code.matchAll(pattern)) found.add(spec);
  }
  return [...found];
}

/**
 * Turn an import path into a file of the repository, or null for a package (react, os, ...).
 * @param {string} spec - as written in the code
 * @param {string} from - the importing file
 * @param {Set<string>} files - every file of the repository
 */
export function resolveImport(spec, from, files) {
  if (from.endsWith('.py')) return resolvePython(spec, from, files);
  let base;
  if (spec.startsWith('.')) base = posix.join(posix.dirname(from), spec);
  else if (/^[@~]\//.test(spec)) {
    // Common aliases: "@/x" and "~/x" usually point at src/ (or the root).
    const rest = spec.slice(2);
    return tryJs(`src/${rest}`, files) ?? tryJs(rest, files);
  } else if (spec.startsWith('/')) base = spec.slice(1);
  else return null; // a package from node_modules
  return tryJs(base, files);
}

/** "./util" may be util.ts, util/index.js...; TypeScript also writes "./util.js" for util.ts. */
function tryJs(base, files) {
  const clean = posix.normalize(base);
  if (files.has(clean)) return clean;
  const stem = clean.replace(/\.(m?[jt]sx?|cjs|cts)$/, '');
  for (const ext of JS_EXTENSIONS) if (files.has(stem + ext)) return stem + ext;
  for (const ext of JS_EXTENSIONS) if (files.has(`${clean}/index${ext}`)) return `${clean}/index${ext}`;
  return null;
}

function resolvePython(spec, from, files) {
  const tryModule = (dir, dotted) => {
    const path = posix.join(dir, ...dotted.split('.').filter(Boolean));
    if (files.has(`${path}.py`)) return `${path}.py`;
    if (files.has(`${path}/__init__.py`)) return `${path}/__init__.py`;
    return null;
  };
  const dots = spec.match(/^\.*/)[0].length;
  if (dots) {
    // ".x" is next to this file, "..x" one folder up.
    let dir = posix.dirname(from);
    for (let i = 1; i < dots; i++) dir = posix.dirname(dir);
    return tryModule(dir, spec.slice(dots)) ?? (spec.slice(dots) ? null : files.has(`${dir}/__init__.py`) ? `${dir}/__init__.py` : null);
  }
  // Absolute: from the root, or from a source folder such as src/.
  return tryModule('.', spec) ?? tryModule('src', spec) ?? tryModule(posix.dirname(from), spec);
}

/**
 * @param {Map<string, string>} sources - path → content, for code files only
 * @returns {{ nodes: { path: string, lines: number }[], edges: [string, string][] }}
 */
export function buildGraph(sources) {
  const files = new Set(sources.keys());
  const edges = [];
  for (const [path, content] of sources) {
    const targets = new Set();
    for (const spec of importsOf(path, content)) {
      const target = resolveImport(spec, path, files);
      if (target && target !== path) targets.add(target);
    }
    for (const target of targets) edges.push([path, target]);
  }
  const nodes = [...sources].map(([path, content]) => ({ path, lines: content.split('\n').length }));
  return { nodes, edges };
}
