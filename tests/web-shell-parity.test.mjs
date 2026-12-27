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

test('shared Web helpers have a single canonical definition with no duplicated logic', async () => {
  const jsFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.js')) jsFiles.push(full);
    }
  };
  walk(path.resolve('web/js'));

  const helpers = ['formatLocalDayOffset', 'persianDedupeKey', 'isStrictGrammarPosTag', 'countDiacritics'];
  for (const name of helpers) {
    const defRe = new RegExp(`^\\s*(?:export\\s+)?function\\s+${name}\\b`, 'gm');
    const hits = [];
    for (const file of jsFiles) {
      const src = fs.readFileSync(file, 'utf-8');
      const matches = src.match(defRe);
      if (matches) hits.push(`${path.relative(process.cwd(), file)} (${matches.length})`);
    }
    assert.equal(hits.length, 1, `Expected single definition of ${name}, found: ${hits.join(', ')}`);
  }

  const textPrim = await import('../web/js/domain/textPrimitives.js');
  const cleaners = await import('../web/js/domain/vocabularyAuditCleaners.js');
  const fieldVal = await import('../web/js/domain/fieldValidation.js');
  assert.equal(cleaners.persianDedupeKey, textPrim.persianDedupeKey);
  assert.equal(cleaners.isStrictGrammarPosTag, fieldVal.isStrictGrammarPosTag);
  assert.equal(cleaners.persianDedupeKey('الآن'), cleaners.persianDedupeKey('الان'));
  assert.equal(cleaners.persianDedupeKey('إرسال'), cleaners.persianDedupeKey('ارسال'));
  assert.equal(cleaners.persianDedupeKey('مدرسة'), cleaners.persianDedupeKey('مدرسه'));
});

test('computeReviewSetupCounts lives in pure core module and mobile/desktop controls stay clean', async () => {
  const coreMod = await import('../web/js/core/reviewSetupCounts.js');
  const viewMod = await import('../web/js/ui/reviewViews.js');
  assert.equal(viewMod.computeReviewSetupCounts, coreMod.computeReviewSetupCounts);

  const css = fs.readFileSync(path.resolve('web/css/app.css'), 'utf-8');
  assert.equal(css.includes('.desktop-only-filters'), false);

  const homeJs = fs.readFileSync(path.resolve('web/js/ui/homeView.js'), 'utf-8');
  assert.match(homeJs, /buildAddPersonalWordButton\(/);
  assert.match(homeJs, /buildAdminPanelButton\(/);

  const libJs = fs.readFileSync(path.resolve('web/js/ui/libraryView.js'), 'utf-8');
  assert.match(libJs, /'data-lib-toolbar':\s*'mobile-chips'/);
});

