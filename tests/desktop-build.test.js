import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = readFileSync(path.join(root, 'desktop', 'Build-Desktop.ps1'), 'utf8');
const listMatch = build.match(/\$sources\s*=\s*@\(([\s\S]*?)\)/);
const sources = new Set([...listMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]));

test('desktop build source list includes every frontend module imported by src', () => {
  const missing = [];
  for (const file of readdirSync(path.join(root, 'src')).filter(name => name.endsWith('.js'))) {
    const text = readFileSync(path.join(root, 'src', file), 'utf8');
    for (const match of text.matchAll(/(?:from|import)\s*\(?\s*['"]\.\/([^'"]+)['"]/g)) {
      if (!sources.has(match[1])) missing.push(`${file} -> ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('desktop build source list entries exist in src', () => {
  const missing = [...sources].filter(name => !existsSync(path.join(root, 'src', name)));
  assert.deepEqual(missing, []);
});

test('every loopback static route target ships in the desktop build', () => {
  const server = readFileSync(path.join(root, 'src', 'server.js'), 'utf8');
  const mapMatch = server.match(/const files = new Map\(\[([\s\S]*?)\]\);/);
  assert.ok(mapMatch, 'static file map not found');
  const missing = [];
  for (const entry of mapMatch[1].matchAll(/\[\s*'([^']+)',\s*\[\s*'([^']+)'/g)) {
    const target = entry[2];
    if (target.startsWith('data/')) continue;
    if (!sources.has(target)) missing.push(`${entry[1]} -> ${target}`);
  }
  assert.deepEqual(missing, []);
});
