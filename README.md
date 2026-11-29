<div align="center">

# codemetro

### Your codebase, as a metro map.

Folders become lines, files become stations, and the files your folders share become interchanges.<br>
**One command gives you an interactive map, or an SVG poster for your README.**

```bash
npx github:ALevesqueDev/codemetro
```

[![CI](https://github.com/ALevesqueDev/codemetro/actions/workflows/ci.yml/badge.svg)](https://github.com/ALevesqueDev/codemetro/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-e4002b?labelColor=1b1d22)](LICENSE)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-0072ce?labelColor=1b1d22)
![Local only](https://img.shields.io/badge/code-stays%20local-00a650?labelColor=1b1d22)

<img src="docs/demo.svg" alt="Metro map of a demo online shop: ten colored lines (components, pages, API, hooks, store, utils, tests, a Python server) with interchanges where folders share files" width="100%">

<sub>The map of <code>codemetro --demo</code>, a made-up online shop with a React front end and a Python API.</sub>

</div>

## How to read the map

| On the map | In your code |
| --- | --- |
| **A line** (one color) | A folder |
| **A station** | A file |
| **An interchange** (black ring) | A file that several folders depend on |
| **A bigger station** | A file imported by many others |
| **Two lines side by side** | Two folders that rely on the same files |
| **An island** apart from the rest | Code that never imports the rest (a separate service, scripts) |

In one glance you see what a README cannot tell you: which folders are tangled together, which files everything goes through, and which parts stand alone.

## Quick start

You need [Node.js](https://nodejs.org/) **20.12 or newer** and [git](https://git-scm.com/). Run it inside any git repository with JavaScript, TypeScript or Python code:

```bash
cd my-project
npx github:ALevesqueDev/codemetro
```

Expected output:

```
  codemetro 1.0.0
  61 files · 10 lines · 61 stations · 15 interchanges · 118 connections (67 ms)
  Your map is ready at http://localhost:4848  (Ctrl+C to stop)
```

Your browser opens the interactive map:

- **Drag** to move, **scroll** to zoom, `0` to fit the whole map.
- **Hover** a station to light up what it imports and what imports it.
- **Click** a station to see **every file that depends on it**, directly or not: what a change there could break.
- **Search** a file with `/`, switch **light / dark**, download the map as **SVG** or **PNG**.

<img src="docs/impact.jpg" alt="Dark theme: the useCart station is selected and the 11 files that depend on it are highlighted, the rest of the map is dimmed" width="100%">

**No repository at hand?** `npx github:ALevesqueDev/codemetro --demo` maps a made-up online shop.

### A poster for your README

```bash
npx github:ALevesqueDev/codemetro --svg docs/metro.svg
```

Then add it to your README:

```markdown
![Metro map of this repository](docs/metro.svg)
```

Use `--theme dark` for the dark version:

<img src="docs/demo-dark.svg" alt="The same metro map on a dark background" width="100%">

### Options

| Option | What it does |
| --- | --- |
| `--svg <file>` | Write the map as an SVG poster and exit (no browser) |
| `--theme <name>` | `light` (default) or `dark`, for `--svg` |
| `--repo <folder>` | Map another repository (default: the current folder) |
| `--port <n>` | Port for the interactive map (default 4848; the next free one is used if busy) |
| `--no-open` | Don't open the browser |
| `--json` | Print the map data (lines, stations, positions, imports) as JSON |
| `--demo` | Map a made-up project |

## How it works

1. **Imports.** codemetro reads the files tracked by git and finds their imports: `import`, `export … from`, `require()` and `import()` for JavaScript and TypeScript; `import` and `from … import` for Python. Each import is resolved to a real file (extensions, `index` files, `@/` aliases, Python packages). Packages from `node_modules` or `pip` are not stations.
2. **Lines.** Each folder is a line. Tiny folders join their parent until there are at most 12 lines. A line also stops at the files of other folders it uses the most: those shared stations are the interchanges.
3. **Physics.** Every station pushes the others away while imports pull files together, like magnets and springs. Related code ends up close.
4. **Routes.** Each line finds the shortest path through its stations (nearest neighbor, then *2-opt*, which removes crossings), and a second simulation straightens the lines.
5. **Metro style.** Stations snap to a grid, and tracks use only **0°, 45° and 90° angles**, the convention of the London and Paris maps since 1931. Lines sharing a track run side by side, separate parts of the code are packed next to each other, and labels go where they overlap nothing.

The same repository always gives the same map, so a poster in your README changes only when your code does.

## Privacy and security

- **Your code never leaves your computer.** Everything runs locally; the map is served from `127.0.0.1` only, with no account, analytics or network request.
- **Read-only.** codemetro only reads the files git tracks. Generated and vendored folders (`node_modules`, `dist`, `build`, `vendor`…) are skipped.
- **Protected from other websites.** The local server rejects foreign `Host` headers (DNS rebinding) and cross-site requests (CSRF), and sends a strict Content Security Policy.
- **Safe SVG.** Every file name is escaped, so a file called `<script>.js` is drawn as text, never run.

## Development

```bash
git clone https://github.com/ALevesqueDev/codemetro.git
cd codemetro
npm start -- --demo
npm test
```

Expected `npm test` output (end of the report):

```
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

The tests check every import form, the line grouping, that **every track uses only 0°, 45° and 90° angles**, that no two stations share a cell, that the layout is deterministic, SVG escaping, a real temporary git repository, the command line and the server's security checks.

There is **no `.env` file** and nothing to configure. If you ever add one, never commit it (it is in `.gitignore`).

### Project structure

```
codemetro/
├── bin/codemetro.js    # The command: options, SVG output, opening the browser
├── src/
│   ├── imports.js      # Finds and resolves imports (JS, TS, Python)
│   ├── lines.js        # Folders into lines, shared files into interchanges
│   ├── layout.js       # Physics, path ordering, grid, octilinear routes
│   ├── svg.js          # The poster: tracks, stations, labels, legend
│   ├── metro.js        # Reads the repository and builds the map
│   ├── server.js       # Local server (127.0.0.1) with security checks
│   └── demo.js         # The made-up shop behind --demo
├── public/             # The interactive map
└── tests/              # node:test suites
```

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| "is not inside a git repository" | Run codemetro inside a repository, or pass `--repo /path/to/repo` |
| "No JavaScript, TypeScript or Python files were found" | codemetro reads those three languages. Other languages are not supported yet |
| A file is missing from the map | Only files tracked by git are read. In a big repository, the least connected files are left off (the command says how many) |
| An import is not drawn | Imports through custom build aliases (other than `@/` and `~/`) cannot be resolved |
| `SyntaxError` or `parseArgs` errors at start | Node.js is older than 20.12. Install a current version |

## Limits

- Imports are found with patterns, not a full parser: an import built from a variable (`require(name)`) is not seen.
- The map shows up to 260 stations, the most connected files, so it stays readable.
- Automatic metro layout is a hard problem: the map is clear and deterministic, but not as polished as one drawn by hand.

## More tools

Free and open source, like this one.

| Tool | What it does |
| --- | --- |
| [**hotspots**](https://github.com/ALevesqueDev/hotspots) | Find where the bugs of tomorrow live: a heat map of your code from its git history |
| [**rewind**](https://github.com/ALevesqueDev/rewind) | Watch any file in your git history write itself, then export it as a GIF |
| [**codegraveyard**](https://github.com/ALevesqueDev/codegraveyard) | Find the dead code in your JS/TS project and visit it in a graveyard |
| [**Repopolis**](https://github.com/ALevesqueDev/repopolis) | Fly through any GitHub repository as a 3D city at night |
| [**Unlocate**](https://github.com/ALevesqueDev/unlocate) | See what your photos reveal (GPS location, date, device), then remove it |

## License

[MIT](LICENSE) © André Levesque

If codemetro showed you something new about your code, a ⭐ helps other people find it.
