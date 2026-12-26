import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

test('All web/js/*.js files pass strict ESM syntax check (prevents loading halts)', () => {
  const root = path.resolve('web/js');
  const files = [];

  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (p.endsWith('.js')) files.push(p);
    }
  }
  walk(root);

  assert.ok(files.length >= 70, `Expected at least 70 web/js modules, found ${files.length}`);

  const syntaxErrors = [];
  for (const f of files.sort()) {
    const code = fs.readFileSync(f);
    const res = spawnSync('node', ['--check', '--input-type=module'], {
      input: code,
      encoding: 'utf-8',
    });
    if (res.status !== 0) {
      syntaxErrors.push({ file: path.relative(process.cwd(), f), error: res.stderr.trim() });
    }
  }

  assert.deepEqual(syntaxErrors, [], `Found ESM syntax errors in web modules: ${JSON.stringify(syntaxErrors, null, 2)}`);
});
