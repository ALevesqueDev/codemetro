#!/usr/bin/env node
/**
 * codemetro — your codebase as a metro map.
 * Usage: npx github:ALevesqueDev/codemetro [--repo <folder>] [--svg map.svg] [--theme dark] [--port 4848]
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { buildMetro, mapRepository, toJson } from '../src/metro.js';
import { renderSvg } from '../src/svg.js';
import { createApp } from '../src/server.js';
import { demoSources } from '../src/demo.js';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const { values: args } = parseArgs({
  options: {
    repo: { type: 'string', default: '.' },
    svg: { type: 'string' },
    theme: { type: 'string', default: 'light' },
    port: { type: 'string', default: '4848' },
    'no-open': { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
    demo: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
    version: { type: 'boolean', short: 'v', default: false },
  },
});

if (args.help) {
  console.log(`codemetro ${version}

Your codebase as a metro map: folders are lines, files are stations, shared files are interchanges.

Options:
  --svg <file>      Write the map as an SVG poster and exit (no browser)
  --theme <name>    light (default) or dark, for --svg
  --repo <folder>   Repository to map (default: the current folder)
  --port <n>        Port for the interactive map (default 4848; the next free one is used if busy)
  --no-open         Don't open the browser
  --json            Print the map data as JSON and exit
  --demo            Map a made-up project (try codemetro anywhere)
  -v, --version     Print the version

Reads JavaScript, TypeScript and Python imports.`);
  process.exit(0);
}
if (args.version) {
  console.log(version);
  process.exit(0);
}
if (!['light', 'dark'].includes(args.theme)) {
  console.error('\n  --theme must be light or dark\n');
  process.exit(1);
}

function openBrowser(url) {
  const [command, params] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(command, params, { detached: true, stdio: 'ignore' }).on('error', () => console.log(`  Open ${url} in your browser.`)).unref();
}

/** "1 file", "2 files": the count with its word in the right number. */
const count = (n, word, plural = `${word}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? word : plural}`;

/** Build the map, and say how it went. */
async function load() {
  const started = Date.now();
  const map = args.demo ? buildMetro('demo-shop', demoSources()) : await mapRepository(resolve(args.repo));
  const { stats } = map;
  if (!args.json) {
    console.log(`  ${count(stats.files, 'file')} · ${count(stats.lines, 'line')} · ${count(stats.stations, 'station')} · ${count(stats.interchanges, 'interchange')} · ${count(stats.connections, 'connection')} (${Date.now() - started} ms)`);
    if (stats.hidden) console.log(`  The ${stats.hidden} least connected files are left off the map to keep it readable.`);
  }
  return map;
}

try {
  if (args.json) {
    console.log(JSON.stringify(toJson(await load()), null, 2));
  } else if (args.svg) {
    console.log(`\n  codemetro ${version}`);
    writeFileSync(args.svg, renderSvg(await load(), { theme: args.theme }));
    console.log(`  Map written to ${args.svg}\n`);
  } else {
    console.log(`\n  codemetro ${version}`);
    const { listen } = await createApp(load);
    const port = await listen(Number(args.port) || 4848);
    const url = `http://localhost:${port}`;
    console.log(`  Your map is ready at ${url}  (Ctrl+C to stop)\n`);
    if (!args['no-open']) openBrowser(url);
  }
} catch (error) {
  console.error(`\n  ${error.message}\n`);
  process.exit(1);
}
