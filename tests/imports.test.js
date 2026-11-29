import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importsOf, resolveImport, buildGraph } from '../src/imports.js';

test('JavaScript: every import form is found, comments are ignored', () => {
  const code = `
import React from 'react';
import { a, b } from './a.js';
import * as c from "../c";
import './side-effect';
export { d } from './d';
export * from './e';
import type { T } from './types';
const f = require('./f');
const g = await import('./g');
// import nope from './commented';
/* import nope2 from './block'; */
const url = 'http://example.com';
`;
  assert.deepEqual(importsOf('src/x.js', code).sort(), ['../c', './a.js', './d', './e', './f', './g', './side-effect', './types', 'react'].sort());
});

test('JavaScript: resolves extensions, index files, TypeScript ".js" imports and aliases', () => {
  const files = new Set(['src/util.ts', 'src/api/index.js', 'src/lib/date.tsx', 'src/main.ts', 'lib/x.mjs']);
  assert.equal(resolveImport('./util', 'src/main.ts', files), 'src/util.ts');
  assert.equal(resolveImport('./util.js', 'src/main.ts', files), 'src/util.ts');
  assert.equal(resolveImport('./api', 'src/main.ts', files), 'src/api/index.js');
  assert.equal(resolveImport('@/lib/date', 'src/main.ts', files), 'src/lib/date.tsx');
  assert.equal(resolveImport('../lib/x', 'src/main.ts', files), 'lib/x.mjs');
  assert.equal(resolveImport('react', 'src/main.ts', files), null);
  assert.equal(resolveImport('./missing', 'src/main.ts', files), null);
});

test('Python: relative, absolute, package and "from . import" forms', () => {
  const code = `
import os, app.config
from .models import User
from ..core import db
from . import utils, helpers as h
# from .commented import nope
`;
  assert.deepEqual(importsOf('app/api/views.py', code).sort(), ['.', '..core', '.helpers', '.models', '.utils', 'app.config', 'os'].sort());
  const files = new Set(['app/__init__.py', 'app/config.py', 'app/api/__init__.py', 'app/api/models.py', 'app/api/utils.py', 'app/core/__init__.py', 'app/api/views.py']);
  assert.equal(resolveImport('.models', 'app/api/views.py', files), 'app/api/models.py');
  assert.equal(resolveImport('..core', 'app/api/views.py', files), 'app/core/__init__.py');
  assert.equal(resolveImport('.utils', 'app/api/views.py', files), 'app/api/utils.py');
  assert.equal(resolveImport('app.config', 'app/api/views.py', files), 'app/config.py');
  assert.equal(resolveImport('os', 'app/api/views.py', files), null);
});

test('graph: one edge per imported file, no self-imports, line counts', () => {
  const graph = buildGraph(new Map([
    ['a.js', "import './b.js';\nimport { x } from './b';\nimport './a.js';"],
    ['b.js', 'export const x = 1;'],
  ]));
  assert.deepEqual(graph.edges, [['a.js', 'b.js']]);
  assert.deepEqual(graph.nodes, [{ path: 'a.js', lines: 3 }, { path: 'b.js', lines: 1 }]);
});
