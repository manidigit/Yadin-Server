import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getLibraryToolbarActionSpecs } from '../web/js/ui/libraryView.js';

test('library toolbar actions come from one canonical spec across desktop and mobile', () => {
  const calls = [];
  const baseActions = {
    openBatchImportModal: () => calls.push('batch'),
    openCategoryManagerModal: () => calls.push('categories'),
    openPromotePersonalToGlobalModal: () => calls.push('promote'),
    openGlobalWordModal: () => calls.push('global'),
    openPersonalWordModal: () => calls.push('personal'),
  };

  const memberSpecs = getLibraryToolbarActionSpecs({ state: { user: { role: 'member' } }, actions: baseActions });
  assert.deepEqual(
    memberSpecs.map((s) => s.id),
    ['batch_import', 'category_manager', 'add_personal_word']
  );
  assert.deepEqual(
    memberSpecs.filter((s) => s.showOnMobileChip).map((s) => s.id),
    ['batch_import', 'category_manager']
  );

  const adminSpecs = getLibraryToolbarActionSpecs(
    { state: { user: { role: 'admin' } }, actions: baseActions },
    { personalActiveCount: 3 }
  );
  assert.deepEqual(
    adminSpecs.map((s) => s.id),
    ['batch_import', 'category_manager', 'promote_personal', 'add_global_word', 'add_personal_word']
  );
  assert.ok(adminSpecs.find((s) => s.id === 'promote_personal')?.label.includes('۳'));

  for (const s of adminSpecs) s.onClick();
  assert.deepEqual(calls, ['batch', 'categories', 'promote', 'global', 'personal']);
});

test('web shell uses recursive importmap cache-busting with sha256 CSP and IndexedDB block resilience', () => {
  const appPhp = fs.readFileSync(path.resolve('src/App.php'), 'utf-8');
  assert.match(appPhp, /RecursiveDirectoryIterator/);
  assert.match(appPhp, /__YADIN_IMPORT_MAP__/);
  assert.match(appPhp, /<script type="importmap">/);
  assert.match(appPhp, /sha256-/);
  assert.match(appPhp, /script-src 'self'/);

  const indexHtml = fs.readFileSync(path.resolve('web/index.html'), 'utf-8');
  assert.ok(indexHtml.includes('<!-- __YADIN_IMPORT_MAP__ -->'));

  const dbJs = fs.readFileSync(path.resolve('web/js/core/db.js'), 'utf-8');
  assert.match(dbJs, /req\.onblocked/);
  assert.match(dbJs, /onversionchange/);
  assert.match(dbJs, /this\._dbPromise\s*=\s*null/);
});
